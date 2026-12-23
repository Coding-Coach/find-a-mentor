import { withAuth } from './auth';
import { Role } from '../common/interfaces/user.interface';

jest.mock('../data/users');
jest.mock('../modules/users/current', () => ({ getCurrentUser: jest.fn() }));
jest.mock('jwks-rsa', () => () => ({}));

describe('withAuth without a token', () => {
  const inner = jest.fn().mockResolvedValue({ statusCode: 200 });
  const event: any = { headers: {} };
  const run = (options?: Parameters<typeof withAuth>[1]) =>
    withAuth(inner, options)(event, {} as any);

  beforeEach(() => inner.mockClear());

  it.each([
    ['no options', undefined],
    ['a role', { role: Role.ADMIN }],
    ['includeFullUser', { includeFullUser: true }],
  ])('rejects a route with %s', async (_name, options) => {
    expect((await run(options)).statusCode).toBe(401);
    expect(inner).not.toHaveBeenCalled();
  });

  it('allows a route that opts out', async () => {
    expect((await run({ authRequired: false })).statusCode).toBe(200);
  });
});
