import { auth0Service } from '../../common/auth0.service';
import { sendEmailVerification } from '../../email/emails';
import type { ApiHandler, AuthUser } from '../../types';
import { error, success } from '../../utils/response';

export const handler: ApiHandler<void, AuthUser> = async (_event, context) => {
  try {
    const { auth0Id } = context.user;
    // unverified users may not have a record of their own yet
    const { email, nickname: name } = await auth0Service.getUserProfile(auth0Id);
    const { ticket } = await auth0Service.createVerificationEmailTicket(auth0Id);
    await sendEmailVerification({
      name,
      email,
      link: ticket,
    });

    return success({ data: { message: 'Verification email sent successfully' } });
  } catch (e) {
    console.error('Error sending verification email:', e);
    return error('Error sending verification email', 500);
  }
}