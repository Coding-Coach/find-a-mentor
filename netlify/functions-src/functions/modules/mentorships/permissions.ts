import type { ObjectId } from 'mongodb';
import { Role, type User } from '../../common/interfaces/user.interface';
import { Status, type Mentorship } from '../../interfaces/mentorship';

type Requester = Pick<User, '_id' | 'roles'>;

const isSameId = (a: ObjectId, b: ObjectId | string) => a.toString() === b.toString();

export const canViewRequests = (user: Requester, userId: string) =>
  user.roles.includes(Role.ADMIN) || isSameId(user._id, userId);

export const canSetStatus = (
  user: Requester,
  { mentor, mentee }: Pick<Mentorship, 'mentor' | 'mentee'>,
  status: Status
) => {
  if (user.roles.includes(Role.ADMIN)) {
    return true;
  }
  if (isSameId(user._id, mentor)) {
    return [Status.VIEWED, Status.APPROVED, Status.REJECTED].includes(status);
  }
  return isSameId(user._id, mentee) && status === Status.CANCELLED;
};
