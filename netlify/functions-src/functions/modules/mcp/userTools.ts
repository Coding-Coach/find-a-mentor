import { ObjectId } from 'mongodb';
import type { Tool } from './protocol';
import { getUserBy, searchUsers } from '../../data/users';
import { auth0Service } from '../../common/auth0.service';
import { deleteLoginOnlyAccount, deleteUserAccount } from '../users/delete';

const isSameEmail = (a?: string, b?: string) => !!a && a.toLowerCase() === b?.toLowerCase();

const MAX_ACCOUNTS = 10;
const FULL_EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

// auth0Id and roles let the caller match accounts to logins
const findAccounts = async (query: string) => {
  const matches = await searchUsers(query, MAX_ACCOUNTS + 1);
  const accounts = await Promise.all(
    matches.slice(0, MAX_ACCOUNTS).map(async (match) => {
      const user = await getUserBy('_id', match._id);
      return { ...match, auth0Id: user?.auth0Id, roles: user?.roles };
    })
  );
  return { accounts, truncated: matches.length > MAX_ACCOUNTS };
};

const hasAccount = async (email: string) =>
  (await searchUsers(email)).some((user) => isSameEmail(user.email, email));

const requireString = (value: unknown, name: string) => {
  if (typeof value !== 'string' || !value.trim()) {
    throw new Error(`${name} is required`);
  }
  return value.trim();
};

const findUser: Tool = {
  name: 'find_user',
  description:
    'Find users by email or name. `accounts` are app database records, at most 10; `truncated` means there are more. `logins` are Auth0 accounts, searched only for a complete email, and may have no database record.',
  inputSchema: {
    type: 'object',
    properties: { query: { type: 'string', description: 'Email, or part of a name or email' } },
    required: ['query'],
  },
  run: async (args) => {
    const query = requireString(args.query, 'query');
    if (query.length < 2) {
      throw new Error('query must be at least 2 characters');
    }
    const [found, logins] = await Promise.all([
      findAccounts(query),
      FULL_EMAIL.test(query) ? auth0Service.getUsersByEmail(query) : [],
    ]);
    return {
      ...found,
      logins: logins.map(({ user_id, email, email_verified, last_login }) => ({
        auth0Id: user_id,
        email,
        email_verified,
        last_login,
      })),
    };
  },
};

const deleteUser: Tool = {
  name: 'delete_user',
  description:
    'Permanently delete a user. Pass `userId` for a database record, or `auth0Id` for a login that has none. `email` must match, as a safety check. Confirm with the person before calling.',
  inputSchema: {
    type: 'object',
    properties: { userId: { type: 'string' }, auth0Id: { type: 'string' }, email: { type: 'string' } },
    required: ['email'],
  },
  run: async (args) => {
    const email = requireString(args.email, 'email');

    if (args.userId) {
      const userId = requireString(args.userId, 'userId');
      const user = ObjectId.isValid(userId) ? await getUserBy('_id', new ObjectId(userId)) : null;
      if (!user || !isSameEmail(user.email, email)) {
        throw new Error('No user matches this userId and email');
      }
      await deleteUserAccount(user, 'admin');
      return { deleted: userId };
    }

    const auth0Id = requireString(args.auth0Id, 'userId or auth0Id');
    if (await getUserBy('auth0Id', auth0Id)) {
      throw new Error('This login has a database record. Delete it by userId');
    }
    const login = (await auth0Service.getUsersByEmail(email)).find(({ user_id }) => user_id === auth0Id);
    if (!login) {
      throw new Error('No login matches this auth0Id and email');
    }
    // an old login of someone who still has an account: don't tell them it was deleted
    const notify = !(await hasAccount(email));
    await deleteLoginOnlyAccount(login, 'admin', { notify });
    return { deleted: auth0Id, notified: notify };
  },
};

export const userTools = [findUser, deleteUser];
