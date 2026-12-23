import { auth0Service } from '../../common/auth0.service';
import { Role } from '../../common/interfaces/user.interface';
import { getUserBy } from '../../data/users';
import { verifyToken } from '../../utils/auth';

export type Authorization = { adminId: string } | { status: 401 | 403 };

// The same sign-in and admin role the app requires, with a token issued for this server
export const authorizeAdmin = async (header: string | undefined, resource: string): Promise<Authorization> => {
  if (!header?.startsWith('Bearer ')) {
    return { status: 401 };
  }

  let adminId: string | undefined;
  try {
    adminId = (await verifyToken(header.slice('Bearer '.length), resource)).sub;
  } catch {
    return { status: 401 };
  }
  if (!adminId) {
    return { status: 401 };
  }

  const user = await getUserBy('auth0Id', adminId);
  if (!user?.roles?.includes(Role.ADMIN)) {
    return { status: 403 };
  }
  // unlike ID tokens, access tokens don't say whether the email is verified
  const { email_verified } = await auth0Service.getUserProfile(adminId);
  return email_verified ? { adminId } : { status: 403 };
};
