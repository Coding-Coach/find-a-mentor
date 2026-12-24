import { Role, User } from '../../common/interfaces/user.interface';

export type PublicUser = Pick<
  User,
  | '_id'
  | 'name'
  | 'avatar'
  | 'title'
  | 'description'
  | 'country'
  | 'tags'
  | 'spokenLanguages'
  | 'channels'
  | 'available'
  | 'createdAt'
  | 'roles'
>;

// a Record, so the compiler rejects a field that's missing here or not in the type
const PUBLIC_FIELDS: Record<keyof PublicUser, true> = {
  _id: true,
  name: true,
  avatar: true,
  title: true,
  description: true,
  country: true,
  tags: true,
  spokenLanguages: true,
  channels: true,
  available: true,
  createdAt: true,
  roles: true,
};

export const toPublicUser = (user: object) => {
  const publicUser = Object.fromEntries(
    Object.entries(user).filter(([key]) => Object.prototype.hasOwnProperty.call(PUBLIC_FIELDS, key))
  ) as PublicUser;

  // who is an admin is nobody else's business
  return publicUser.roles
    ? { ...publicUser, roles: publicUser.roles.filter((role) => role !== Role.ADMIN) }
    : publicUser;
};
