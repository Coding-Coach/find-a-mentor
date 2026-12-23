import { ObjectId } from 'mongodb';
import { adminDeleteHandler } from './delete';
import { deleteUser, getUserBy } from '../../data/users';
import { deleteUser as deleteUserFromAuth0 } from '../../admin/delete';

jest.mock('../../data/users');
jest.mock('../../admin/delete');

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
