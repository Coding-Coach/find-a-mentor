import Config from '../config';
import { auth0Service } from '../common/auth0.service';

const auth0Domain = Config.auth0.backend.DOMAIN;

export const deleteUser = async (userId: string): Promise<void> => {
  const { access_token: accessToken } = await auth0Service.getAdminAccessToken();
  if (!accessToken) {
    throw new Error('Failed to get access token');
  }

  const response = await fetch(`https://${auth0Domain}/api/v2/users/${userId}`, {
    method: 'DELETE',
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });

  if (!response.ok) {
    throw new Error(`Failed to delete user: ${response.statusText}`);
  }
}