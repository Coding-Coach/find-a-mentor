import type { ApiHandler } from '../../types';
import { error, success } from '../../utils/response';
import { getUserById, getUserBy, upsertUser } from '../../data/users';
import { pickProfileFields } from './profileFields';
import { toPublicUser } from './publicUser';
import { Role, User } from '../../common/interfaces/user.interface';

const isAdmin = async (auth0Id?: string) => {
  if (!auth0Id) {
    return false;
  }
  const viewer = await getUserBy('auth0Id', auth0Id);
  return !!viewer?.roles?.includes(Role.ADMIN);
};

export const handler: ApiHandler = async (event, context) => {
  const userId = event.queryStringParameters?.userId;
  const currentUserAuth0Id = context.user?.auth0Id;

  if (!userId) {
    return {
      statusCode: 400,
      body: 'userId is required',
    };
  }
  const user = await getUserById(userId, currentUserAuth0Id);

  if (!user) {
    console.error(`User id: ${userId} not found`);
    return error('User not found', 404);
  }

  // admins need the contact details to manage accounts
  return success({
    data: (await isAdmin(currentUserAuth0Id)) ? user : toPublicUser(user),
  });
}

export const updateUserInfoHandler: ApiHandler<User> = async (event, context) => {
  try {
    const user = event.parsedBody;
    if (!user) {
      return error('Invalid request body', 400);
    }

    if (user.auth0Id !== context.user?.auth0Id) {
      return error('Unauthorized', 401);
    }

    // the record to update comes from the token, never from the request body
    const currentUser = await getUserBy('auth0Id', context.user.auth0Id);
    if (!currentUser) {
      return error('User not found', 404);
    }

    const upsertedUser = await upsertUser({
      ...pickProfileFields(user),
      _id: currentUser._id,
    });
    return success({
      data: upsertedUser,
    });
  } catch (e) {
    return error((e as Error).message, 400);
  }
}
