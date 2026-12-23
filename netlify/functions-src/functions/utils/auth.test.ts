import * as jwt from 'jsonwebtoken';
import { withAuth } from './auth';
import { Role } from '../common/interfaces/user.interface';

jest.mock('../data/users');
jest.mock('../modules/users/current', () => ({ getCurrentUser: jest.fn() }));
jest.mock('jwks-rsa', () => () => ({}));
jest.mock('jsonwebtoken', () => ({ verify: jest.fn() }));
jest.mock('../config', () => ({
  auth0: { backend: { DOMAIN: 'd' }, frontend: { CLIENT_ID: 'c' } },
}));

describe('withAuth without a token', () => {
  const inner = jest.fn().mockResolvedValue({ statusCode: 200 });
  const event: any = { headers: {} };
  const run = (options?: Parameters<typeof withAuth>[1]) =>
    withAuth(inner, options)(event, {} as any);

  beforeEach(() => inner.mockClear());

  it.each([
    ['no options', undefined],
    ['a role', { role: Role.ADMIN }],
    ['includeFullUser', { includeFullUser: true }],
  ])('rejects a route with %s', async (_name, options) => {
    expect((await run(options)).statusCode).toBe(401);
    expect(inner).not.toHaveBeenCalled();
  });

  it('allows a route that opts out', async () => {
    expect((await run({ authRequired: false })).statusCode).toBe(200);
  });
});

describe('withAuth with an unverified email', () => {
  const inner = jest.fn().mockResolvedValue({ statusCode: 200 });
  const event: any = { headers: { authorization: 'Bearer t' } };

  beforeEach(() => {
    inner.mockClear();
    (jwt.verify as jest.Mock).mockImplementation((_token, _key, _options, done) =>
      done(null, { sub: 'auth0|1', aud: 'c', iss: 'https://d/', email_verified: false })
    );
  });

  it.each([
    ['no options', undefined],
    ['a role', { role: Role.ADMIN }],
    ['includeFullUser', { includeFullUser: true }],
  ])('rejects a route with %s', async (_name, options) => {
    expect((await withAuth(inner, options)(event, {} as any)).statusCode).toBe(403);
    expect(inner).not.toHaveBeenCalled();
  });

  it('serves a public route as anonymous', async () => {
    const context: any = {};
    await withAuth(inner, { authRequired: false })(event, context);
    expect(inner).toHaveBeenCalledWith(event, context);
    expect(context.user).toBeUndefined();
  });

  it('allows a route that opts out', async () => {
    const response = await withAuth(inner, { emailVerificationRequired: false })(event, {} as any);
    expect(response.statusCode).toBe(200);
  });
});

describe('withAuth with an expired token', () => {
  const inner = jest.fn().mockResolvedValue({ statusCode: 200 });
  const event: any = { headers: { authorization: 'Bearer t' } };

  beforeEach(() => {
    jest.spyOn(console, 'error').mockImplementation(() => {});
    (jwt.verify as jest.Mock).mockImplementation((_token, _key, _options, done) =>
      done(new Error('jwt expired'))
    );
  });

  it('serves a public route as anonymous', async () => {
    const response = await withAuth(inner, { authRequired: false })(event, {} as any);
    expect(response.statusCode).toBe(200);
  });

  it('rejects a protected route with 401', async () => {
    expect((await withAuth(inner)(event, {} as any)).statusCode).toBe(401);
  });
});
