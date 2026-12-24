import { ObjectId } from 'mongodb';
import type { User } from '../../common/interfaces/user.interface';
import type { ApiHandler } from '../../types';
import { deleteUser, getUserBy } from '../../data/users';
import { DataError } from '../../data/errors';
import { deleteUser as deleteUserFromAuth0 } from '../../admin/delete';
import { success } from '../../utils/response';
import { sendAccountDeleted } from '../../email/emails';
import { auth0Service, type Auth0User } from '../../common/auth0.service';
import type { DeletedBy } from '../../email/interfaces/email.interface';

type DeletableUser = Pick<User, '_id' | 'auth0Id' | 'email' | 'name'>;

// Profile emails are editable and unverified, so prefer the verified Auth0 address.
// Must run before the Auth0 account is deleted.
const getNoticeEmail = async ({ _id, auth0Id, email }: DeletableUser) => {
  if (!auth0Id) {
    return email;
  }
  try {
    const profile = await auth0Service.getUserProfile(auth0Id);
    return profile.email_verified ? profile.email : undefined;
  } catch (error) {
    console.error('Error getting the address for the account deleted email:', { userId: _id.toString(), error });
  }
};

// A failed email must not fail a deletion that already happened
const notifyAccountDeleted = async (userId: string, name: string, email: string, deletedBy: DeletedBy) => {
  try {
    await sendAccountDeleted({ email, name, deletedBy });
    return true;
  } catch (error) {
    console.error('Error sending account deleted email:', { userId, error });
    return false;
  }
};

// Auth0 goes first: if it fails, the user is still in the DB and the delete can be retried
export const deleteUserAccount = async (user: DeletableUser, deletedBy: DeletedBy) => {
  const { _id, auth0Id } = user;
  const noticeEmail = await getNoticeEmail(user);
  // imported users who never logged in have no Auth0 account
  if (auth0Id) {
    console.log('Deleting user from Auth0:', { userId: _id.toString(), auth0Id });
    await deleteUserFromAuth0(auth0Id);
  }
  console.log('Deleting user from DB:', { userId: _id.toString() });
  const result = await deleteUser(_id);
  console.log('User deleted from DB:', { userId: _id.toString(), result });
  if (noticeEmail) {
    await notifyAccountDeleted(_id.toString(), user.name, noticeEmail, deletedBy);
  }
  return result;
};

// A login that never got a database record. Resolves to whether an email was sent
export const deleteLoginOnlyAccount = async (
  { user_id, email, email_verified, name, nickname }: Auth0User,
  deletedBy: DeletedBy,
  { notify = true } = {}
) => {
  console.log('Deleting user from Auth0:', { auth0Id: user_id });
  await deleteUserFromAuth0(user_id);
  if (!notify || !email_verified) {
    return false;
  }
  // Auth0 uses the email as the name of password signups
  return notifyAccountDeleted(user_id, name === email ? nickname || 'there' : name, email, deletedBy);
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
