import { handler } from '../../mcp';
import { getUnclaimedUserByEmail, getUserBy, searchUsers } from '../../data/users';
import { auth0Service } from '../../common/auth0.service';
import { verifyToken } from '../../utils/auth';
import { deleteLoginOnlyAccount, deleteUserAccount } from '../users/delete';

jest.mock('../../hof/withDB', () => ({ withDB: (inner: unknown) => inner }));
jest.mock('../../data/users');
jest.mock('../users/delete');
jest.mock('../../utils/auth', () => ({ verifyToken: jest.fn() }));
jest.mock('../../config', () => ({ auth0: { backend: { DOMAIN: 'd' } } }));
jest.mock('../../common/auth0.service', () => ({ auth0Service: { getUsersByEmail: jest.fn(), getUserProfile: jest.fn() } }));

const RESOURCE = 'https://site/.netlify/functions/mcp';
const ADMIN = { _id: 'admin', roles: ['Admin'] };
const id = '507f1f77bcf86cd799439011';

const request = (event: object) => handler(event as any, {} as any, () => {}) as Promise<any>;

const post = (message: object, authorization = 'Bearer t') =>
  request({ httpMethod: 'POST', headers: { authorization }, body: JSON.stringify(message) });

// the first record read is the caller's, the next ones are the target's
const givenRecords = (...targets: unknown[]) => {
  const reads = (getUserBy as jest.Mock).mockReset();
  targets.forEach((target) => reads.mockResolvedValueOnce(ADMIN).mockResolvedValueOnce(target));
};

const call = async (name: string, args: object) => {
  const response = await post({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } });
  return JSON.parse(response.body).result;
};

describe('admin MCP server', () => {
  beforeEach(() => {
    jest.resetAllMocks();
    jest.spyOn(console, 'log').mockImplementation(() => {});
    jest.spyOn(console, 'error').mockImplementation(() => {});
    process.env.MCP_RESOURCE_URL = RESOURCE;
    (verifyToken as jest.Mock).mockResolvedValue({ sub: 'auth0|admin' });
    (getUserBy as jest.Mock).mockResolvedValue(ADMIN);
    (auth0Service.getUserProfile as jest.Mock).mockResolvedValue({ email_verified: true });
  });

  it('is off until its URL is configured', async () => {
    delete process.env.MCP_RESOURCE_URL;

    expect((await post({})).statusCode).toBe(404);
  });

  it('tells an anonymous client where to sign in', async () => {
    const challenge = await post({}, '');
    const metadata = await request({ httpMethod: 'GET', headers: {}, queryStringParameters: { metadata: '' } });

    expect(challenge.statusCode).toBe(401);
    expect(challenge.headers['WWW-Authenticate']).toContain(`${RESOURCE}?metadata`);
    expect(JSON.parse(metadata.body)).toEqual({ resource: RESOURCE, authorization_servers: ['https://d/'] });
  });

  it('accepts only tokens issued for this server', async () => {
    (verifyToken as jest.Mock).mockRejectedValue(new Error('Invalid token'));

    expect((await post({})).statusCode).toBe(401);
    expect(verifyToken).toHaveBeenCalledWith('t', RESOURCE);
  });

  it.each([
    ['a member', { roles: ['Member'] }, true],
    ['an unverified admin', ADMIN, false],
  ])('rejects %s', async (_name, user, email_verified) => {
    (getUserBy as jest.Mock).mockResolvedValue(user);
    (auth0Service.getUserProfile as jest.Mock).mockResolvedValue({ email_verified });

    expect((await post({})).statusCode).toBe(403);
  });

  it('finds a login that has no database record', async () => {
    (searchUsers as jest.Mock).mockResolvedValue([]);
    (auth0Service.getUsersByEmail as jest.Mock).mockResolvedValue([{ user_id: 'auth0|1', email: 'a@b.com' }]);

    const result = await call('find_user', { query: 'a@b.com' });

    expect(JSON.parse(result.content[0].text).logins[0].auth0Id).toBe('auth0|1');
  });

  it('searches Auth0 for complete emails only', async () => {
    (searchUsers as jest.Mock).mockResolvedValue([]);

    const result = await call('find_user', { query: '@acme.com' });

    expect(result.isError).toBe(false);
    expect(auth0Service.getUsersByEmail).not.toHaveBeenCalled();
  });

  it('says when there are more accounts, and links them to logins', async () => {
    (searchUsers as jest.Mock).mockResolvedValue(Array.from({ length: 11 }, (_, i) => ({ _id: i })));
    (getUserBy as jest.Mock).mockResolvedValue({ ...ADMIN, auth0Id: 'auth0|9' });

    const found = JSON.parse((await call('find_user', { query: 'john' })).content[0].text);

    expect(found.truncated).toBe(true);
    expect(found.accounts).toHaveLength(10);
    expect(found.accounts[0].auth0Id).toBe('auth0|9');
  });

  it.each([
    ['another login has one', [{ _id: id }], null],
    ['nobody has signed into it yet', [null], { _id: id }],
  ])('sends no notice for an old login when an account remains: %s', async (_case, otherRecords, unclaimed) => {
    (auth0Service.getUsersByEmail as jest.Mock).mockResolvedValue([{ user_id: 'auth0|1' }, { user_id: 'github|2' }]);
    (getUnclaimedUserByEmail as jest.Mock).mockResolvedValue(unclaimed);
    givenRecords(null);
    otherRecords.forEach((record) => (getUserBy as jest.Mock).mockResolvedValueOnce(record));

    await call('delete_user', { auth0Id: 'auth0|1', email: 'a@b.com' });

    expect(deleteLoginOnlyAccount).toHaveBeenCalledWith(expect.anything(), 'admin', { notify: false });
  });

  it('reports whether an email was actually sent', async () => {
    (auth0Service.getUsersByEmail as jest.Mock).mockResolvedValue([{ user_id: 'auth0|1' }]);
    (deleteLoginOnlyAccount as jest.Mock).mockResolvedValue(false);
    givenRecords(null);

    const result = await call('delete_user', { auth0Id: 'auth0|1', email: 'a@b.com' });

    expect(JSON.parse(result.content[0].text).notified).toBe(false);
  });

  it('notifies when no account remains', async () => {
    (auth0Service.getUsersByEmail as jest.Mock).mockResolvedValue([{ user_id: 'auth0|1' }]);
    givenRecords(null);

    await call('delete_user', { auth0Id: 'auth0|1', email: 'a@b.com' });

    expect(deleteLoginOnlyAccount).toHaveBeenCalledWith(expect.anything(), 'admin', { notify: true });
  });

  it('still returns accounts when Auth0 fails', async () => {
    (searchUsers as jest.Mock).mockResolvedValue([{ _id: id }]);
    (auth0Service.getUsersByEmail as jest.Mock).mockRejectedValue(new Error('Error searching Auth0 users'));

    const found = JSON.parse((await call('find_user', { query: 'a@b.com' })).content[0].text);

    expect(found.accounts).toHaveLength(1);
    expect(found.loginsError).toBe('Error searching Auth0 users');
  });

  it('marks which tool is destructive', async () => {
    const response = await post({ jsonrpc: '2.0', id: 1, method: 'tools/list' });

    expect(JSON.parse(response.body).result.tools.map(({ annotations }: any) => annotations)).toEqual([
      { readOnlyHint: true },
      { destructiveHint: true },
    ]);
  });

  it('answers a batch with an error', async () => {
    const response = await post([{ jsonrpc: '2.0', id: 1, method: 'ping' }]);

    expect(JSON.parse(response.body).error.code).toBe(-32600);
  });

  it('hides the details of an outage', async () => {
    (auth0Service.getUserProfile as jest.Mock).mockRejectedValue(new Error('boom'));

    const response = await post({});

    expect(response.statusCode).toBe(500);
    expect(response.body).not.toContain('boom');
  });

  it('deletes a record only when the email matches', async () => {
    givenRecords({ _id: id, email: 'a@b.com' }, { _id: id, email: 'a@b.com' });

    expect((await call('delete_user', { userId: id, email: 'other@b.com' })).isError).toBe(true);
    expect(deleteUserAccount).not.toHaveBeenCalled();
    expect((await call('delete_user', { userId: id, email: 'A@b.com' })).isError).toBe(false);
    expect(deleteUserAccount).toHaveBeenCalled();
  });

  it('deletes a login only when it has no record', async () => {
    (auth0Service.getUsersByEmail as jest.Mock).mockResolvedValue([{ user_id: 'auth0|1', email: 'a@b.com' }]);
    givenRecords({ _id: id }, null);

    expect((await call('delete_user', { auth0Id: 'auth0|1', email: 'a@b.com' })).isError).toBe(true);
    expect(deleteLoginOnlyAccount).not.toHaveBeenCalled();
    expect((await call('delete_user', { auth0Id: 'auth0|1', email: 'a@b.com' })).isError).toBe(false);
    expect(deleteLoginOnlyAccount).toHaveBeenCalled();
  });
});
