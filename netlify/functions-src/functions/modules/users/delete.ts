import { ObjectId } from 'mongodb';
import type { User } from '../../common/interfaces/user.interface';
import type { ApiHandler } from '../../types';
import { deleteUser, getUserBy } from '../../data/users';
import { DataError } from '../../data/errors';
import { deleteUser as deleteUserFromAuth0 } from '../../admin/delete';
import { success } from '../../utils/response';
import { sendAccountDeleted } from '../../email/emails';
import type { DeletedBy } from '../../email/interfaces/email.interface';

type DeletableUser = Pick<User, '_id' | 'auth0Id' | 'email' | 'name'>;

// A failed email must not fail a deletion that already happened
const notifyAccountDeleted = async ({ _id, email, name }: DeletableUser, deletedBy: DeletedBy) => {
  try {
    await sendAccountDeleted({ email, name, deletedBy });
  } catch (error) {
    console.error('Error sending account deleted email:', { userId: _id.toString(), error });
  }
};

// Auth0 goes first: if it fails, the user is still in the DB and the delete can be retried
const deleteUserAccount = async (user: DeletableUser, deletedBy: DeletedBy) => {
  const { _id, auth0Id } = user;
  // imported users who never logged in have no Auth0 account
  if (auth0Id) {
    console.log('Deleting user from Auth0:', { userId: _id.toString(), auth0Id });
    await deleteUserFromAuth0(auth0Id);
  }
  console.log('Deleting user from DB:', { userId: _id.toString() });
  const result = await deleteUser(_id);
  console.log('User deleted from DB:', { userId: _id.toString(), result });
  await notifyAccountDeleted(user, deletedBy);
  return result;
};

// A user deleting their own account
export const handler: ApiHandler<unknown, User> = async (event, context) => {
  console.log('Self delete requested:', { userId: context.user._id.toString() });
  const result = await deleteUserAccount(context.user, 'self');
  return success({ data: result });
};

// An admin deleting any user's account. Must be wrapped with `withAuth(..., { role: Role.ADMIN })`
export const adminDeleteHandler: ApiHandler<unknown, User> = async (event, context) => {
  const { userId } = event.queryStringParameters ?? {};
  console.log('Admin delete requested:', { adminId: context.user?.auth0Id, userId });

  if (!userId || !ObjectId.isValid(userId)) {
    console.error('Admin delete rejected: invalid user id', { userId });
    throw new DataError(400, 'Invalid user id');
  }

  const user = await getUserBy('_id', new ObjectId(userId));
  if (!user) {
    console.error('Admin delete failed: user not found', { userId });
    throw new DataError(404, 'User not found');
  }

  const result = await deleteUserAccount(user, 'admin');
  console.log('Admin delete completed:', { adminId: context.user?.auth0Id, userId });
  return success({ data: result });
};
