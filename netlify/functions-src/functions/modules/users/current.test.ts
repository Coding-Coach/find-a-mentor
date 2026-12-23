import { getCurrentUser } from './current';
import { getUserBy, upsertUser } from '../../data/users';
import { auth0Service } from '../../common/auth0.service';

jest.mock('../../data/users');
jest.mock('../../common/auth0.service', () => ({
  auth0Service: { getUserProfile: jest.fn() },
}));
jest.mock('../../utils/auth', () => ({ withAuth: jest.fn() }));

describe('getCurrentUser with an email that has an account', () => {
  beforeEach(() => {
    jest.resetAllMocks();
    (auth0Service.getUserProfile as jest.Mock).mockResolvedValue({ email: 'a@b.com' });
    (getUserBy as jest.Mock).mockImplementation(async (prop) =>
      prop === 'email' ? { _id: 'existing' } : null
    );
  });

  it('does not link or expose the account to an unverified login', async () => {
    const user = await getCurrentUser('auth0|1', false);

    expect(user._id).toBeUndefined();
    expect(upsertUser).not.toHaveBeenCalled();
  });

  it('links it to a verified login', async () => {
    const user = await getCurrentUser('auth0|1', true);

    expect(user._id).toBe('existing');
    expect(upsertUser).toHaveBeenCalledWith(expect.objectContaining({ auth0Id: 'auth0|1' }));
  });
});
