import type { User } from '../../common/interfaces/user.interface';

// The only fields users may change on their own profile
const PROFILE_FIELDS = [
  'name',
  'email',
  'title',
  'description',
  'country',
  'tags',
  'spokenLanguages',
  'channels',
  'available',
  'avatar',
];

export const pickProfileFields = (input: object): Partial<User> =>
  Object.fromEntries(
    Object.entries(input).filter(([key]) => PROFILE_FIELDS.includes(key))
  );
