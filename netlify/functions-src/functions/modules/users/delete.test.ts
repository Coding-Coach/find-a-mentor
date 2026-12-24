import { ObjectId } from 'mongodb';
import { adminDeleteHandler, deleteLoginOnlyAccount, handler as selfDeleteHandler } from './delete';
import { deleteUser, getUserBy } from '../../data/users';
import { deleteUser as deleteUserFromAuth0 } from '../../admin/delete';
import { sendAccountDeleted } from '../../email/emails';
import { auth0Service } from '../../common/auth0.service';

jest.mock('../../data/users');
jest.mock('../../admin/delete');
jest.mock('../../email/emails');
jest.mock('../../common/auth0.service', () => ({
  auth0Service: { getUserProfile: jest.fn() },
}));

describe('adminDeleteHandler', () => {
  const _id = new ObjectId();
  const event: any = { queryStringParameters: { userId: _id.toString() } };
  const context: any = { user: {} };
  const run = () => adminDeleteHandler(event, context);
  const givenUser = (auth0Id?: string) =>
    (getUserBy as jest.Mock).mockResolvedValue({ _id, auth0Id });

  beforeEach(() => {
    jest.resetAllMocks();
    (deleteUser as jest.Mock).mockResolvedValue(true);
    (auth0Service.getUserProfile as jest.Mock).mockResolvedValue({
      email: 'verified@b.com',
      email_verified: true,
    });
  });

  const account = { _id, auth0Id: 'auth0|1', email: 'a@b.com', name: 'Ann' };

  it.each([
    ['admin', () => run()],
    ['self', () => selfDeleteHandler(event, { user: account } as any)],
  ])('emails the user after a delete by %s', async (deletedBy, remove) => {
    (getUserBy as jest.Mock).mockResolvedValue(account);

    await remove();

    expect(sendAccountDeleted).toHaveBeenCalledWith({ email: 'verified@b.com', name: 'Ann', deletedBy });
  });

  it('sends no email if the Auth0 address is unverified', async () => {
    (getUserBy as jest.Mock).mockResolvedValue(account);
    (auth0Service.getUserProfile as jest.Mock).mockResolvedValue({ email: 'x@b.com' });

    await run();

    expect(deleteUser).toHaveBeenCalled();
    expect(sendAccountDeleted).not.toHaveBeenCalled();
  });

  it('succeeds even if the email fails', async () => {
    (getUserBy as jest.Mock).mockResolvedValue(account);
    (sendAccountDeleted as jest.Mock).mockRejectedValue(new Error('mail down'));

    expect((await run())?.statusCode).toBe(200);
  });

  it('sends no email if the deletion fails', async () => {
    (getUserBy as jest.Mock).mockResolvedValue(account);
    (deleteUserFromAuth0 as jest.Mock).mockRejectedValue(new Error('Auth0 down'));

    await expect(run()).rejects.toThrow('Auth0 down');
    expect(sendAccountDeleted).not.toHaveBeenCalled();
  });

  it('waits for Auth0 before deleting from the DB', async () => {
    givenUser('auth0|1');
    let finishAuth0: () => void = () => {};
    (deleteUserFromAuth0 as jest.Mock).mockReturnValue(
      new Promise<void>((resolve) => (finishAuth0 = resolve))
    );

    const response = run();
    await new Promise((resolve) => setImmediate(resolve));
    expect(deleteUser).not.toHaveBeenCalled();

    finishAuth0();
    expect((await response)?.statusCode).toBe(200);
    expect(deleteUser).toHaveBeenCalledWith(_id);
  });

  it('keeps the user if the Auth0 deletion fails', async () => {
    givenUser('auth0|1');
    (deleteUserFromAuth0 as jest.Mock).mockRejectedValue(new Error('Auth0 down'));

    await expect(run()).rejects.toThrow('Auth0 down');
    expect(deleteUser).not.toHaveBeenCalled();
  });

  it('skips Auth0 for a user without an Auth0 account', async () => {
    givenUser(undefined);

    await run();
    expect(deleteUserFromAuth0).not.toHaveBeenCalled();
    expect(deleteUser).toHaveBeenCalledWith(_id);
  });
});

describe('deleting a login with no record', () => {
  const login = { user_id: 'auth0|1', email: 'a@b.com', name: 'a@b.com', nickname: 'ann', email_verified: true };

  beforeEach(() => jest.resetAllMocks());

  it('greets by nickname when the name is just the email', async () => {
    expect(await deleteLoginOnlyAccount(login, 'admin')).toBe(true);
    expect(sendAccountDeleted).toHaveBeenCalledWith({ email: 'a@b.com', name: 'ann', deletedBy: 'admin' });
  });

  it('reports that no email went out', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => {});
    (sendAccountDeleted as jest.Mock).mockRejectedValue(new Error('down'));

    expect(await deleteLoginOnlyAccount(login, 'admin')).toBe(false);
    expect(await deleteLoginOnlyAccount({ ...login, email_verified: false }, 'admin')).toBe(false);
  });
});
