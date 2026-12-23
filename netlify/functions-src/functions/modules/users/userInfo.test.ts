import { ObjectId } from 'mongodb';
import { updateUserInfoHandler } from './userInfo';
import { getUserBy, upsertUser } from '../../data/users';

jest.mock('../../data/users');

describe('updateUserInfoHandler', () => {
  it("updates only the caller's own record and profile fields", async () => {
    const ownId = new ObjectId();
    (getUserBy as jest.Mock).mockResolvedValue({ _id: ownId });
    const event: any = {
      parsedBody: { _id: new ObjectId(), auth0Id: 'me', roles: ['Admin'], name: 'New' },
    };

    await updateUserInfoHandler(event, { user: { auth0Id: 'me' } } as any);

    expect(upsertUser).toHaveBeenCalledWith({ _id: ownId, name: 'New' });
  });
});
