import axios from 'axios';
import { auth0Service } from './auth0.service';

jest.mock('axios', () => ({ __esModule: true, default: { get: jest.fn(), post: jest.fn() } }));
jest.mock('../config', () => ({ auth0: { backend: { DOMAIN: 'd', CLIENT_SECRET: 's' } } }));

const post = axios.post as jest.Mock;
const get = axios.get as jest.Mock;

// one test, as the token is cached for the life of the service
it('keeps secrets out of logs, reuses the token and searches by quoted email', async () => {
  const log = jest.spyOn(console, 'error').mockImplementation(() => {});
  post.mockRejectedValueOnce({ message: 'failed', config: { data: 'client_secret=s' }, response: { status: 429 } });
  await expect(auth0Service.getUsersByEmail('A@b.com')).rejects.toThrow();
  expect(JSON.stringify(log.mock.calls)).not.toContain('client_secret');

  post.mockResolvedValue({ data: { access_token: 't', expires_in: 3600 } });
  get.mockResolvedValue({ data: [{ user_id: '1' }] });
  post.mockClear();

  expect(await auth0Service.getUsersByEmail('A@b.com')).toEqual([{ user_id: '1' }]);
  await auth0Service.getUsersByEmail('a@b.com');

  expect(post).toHaveBeenCalledTimes(1);
  await auth0Service.getUsersByEmail('a" OR email:*@b.com');

  expect(get.mock.calls[0][1].params).toEqual({ q: 'email:"A@b.com"', search_engine: 'v3' });
  expect(get.mock.calls[2][1].params.q).toBe('email:"a\\" OR email:*@b.com"');
});
