import { handler } from './get';
import { getCollection } from '../../utils/db';

jest.mock('../../utils/db');
jest.mock('../../utils/auth', () => ({ withAuth: (inner: unknown) => inner }));

it('lists mentors with public fields only', async () => {
  (getCollection as jest.Mock).mockReturnValue({
    aggregate: () => ({
      toArray: async () => [
        { _id: '1', name: 'Ann', email: 'a@b.com', auth0Id: 'auth0|1', currentUser: [] },
      ],
    }),
  });

  const response: any = await handler({} as any, {} as any, () => {});

  expect(JSON.parse(response.body).data).toEqual([{ _id: '1', name: 'Ann' }]);
});
