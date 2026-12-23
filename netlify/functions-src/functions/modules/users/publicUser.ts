// an allowlist, so a new field on the record stays private until it's added here
const PUBLIC_FIELDS = [
  '_id',
  'name',
  'avatar',
  'title',
  'description',
  'country',
  'tags',
  'spokenLanguages',
  'channels',
  'available',
  'createdAt',
  'roles',
];

export const toPublicUser = <T extends object>(user: T) =>
  Object.fromEntries(
    Object.entries(user).filter(([key]) => PUBLIC_FIELDS.includes(key))
  ) as Partial<T>;
