import { ObjectId } from 'mongodb';
import { canSetStatus, canViewRequests } from './permissions';
import { Role } from '../../common/interfaces/user.interface';
import { Status } from '../../interfaces/mentorship';

const mentor = new ObjectId();
const mentee = new ObjectId();
const mentorship = { mentor, mentee };
const user = (_id = new ObjectId(), roles = [Role.MEMBER]) => ({ _id, roles });

describe('mentorship permissions', () => {
  it('lets users see only their own requests, and admins any', () => {
    expect(canViewRequests(user(mentee), mentee.toString())).toBe(true);
    expect(canViewRequests(user(), mentee.toString())).toBe(false);
    expect(canViewRequests(user(undefined, [Role.ADMIN]), mentee.toString())).toBe(true);
  });

  it('limits status changes by role in the mentorship', () => {
    expect(canSetStatus(user(mentor), mentorship, Status.APPROVED)).toBe(true);
    expect(canSetStatus(user(mentee), mentorship, Status.APPROVED)).toBe(false);
    expect(canSetStatus(user(mentee), mentorship, Status.CANCELLED)).toBe(true);
    expect(canSetStatus(user(), mentorship, Status.CANCELLED)).toBe(false);
    expect(canSetStatus(user(undefined, [Role.ADMIN]), mentorship, Status.APPROVED)).toBe(true);
  });
});
