import { handler } from './userInfo';
import { getUserById, getUserBy } from '../../data/users';

jest.mock('../../data/users');

const record = {
  _id: '1',
  name: 'Ann',
  channels: [],
  roles: ['Mentor', 'Admin'],
  email: 'a@b.com',
  auth0Id: 'auth0|1',
  email_verified: true,
};
const publicRecord = { _id: '1', name: 'Ann', channels: [], roles: ['Mentor'] };

const viewProfile = async (auth0Id?: string) => {
  const response: any = await handler(
    { queryStringParameters: { userId: '1' } } as any,
    { user: auth0Id && { auth0Id } } as any,
    () => {}
  );
  return JSON.parse(response.body).data;
};

describe('viewing a user', () => {
  beforeEach(() => {
    jest.resetAllMocks();
    (getUserById as jest.Mock).mockResolvedValue(record);
  });

  it('gives an anonymous caller the public fields only', async () => {
    expect(await viewProfile()).toEqual(publicRecord);
  });

  it('gives a member the public fields only', async () => {
    (getUserBy as jest.Mock).mockResolvedValue({ roles: ['Member'] });

    expect(await viewProfile('auth0|2')).toEqual(publicRecord);
  });

  it('gives an admin the full record', async () => {
    (getUserBy as jest.Mock).mockResolvedValue({ roles: ['Admin'] });

    expect(await viewProfile('auth0|3')).toEqual(record);
  });
});
