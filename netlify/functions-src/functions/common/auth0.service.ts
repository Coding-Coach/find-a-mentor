import axios, { type AxiosResponse } from 'axios'
import Config from '../config'

export interface Auth0User {
  user_id: string
  email: string
  email_verified?: boolean
  name: string
  last_login?: string
}

// an Axios error carries the whole request, secret and token included, so never log it as is
const describeError = (error: unknown) => {
  const { message, response } = error as { message?: string, response?: { status?: number } }
  return { message, status: response?.status }
}

class Auth0Service {
  private readonly auth0Domain = Config.auth0.backend.DOMAIN
  private readonly clientId = Config.auth0.backend.CLIENT_ID
  private readonly clientSecret = Config.auth0.backend.CLIENT_SECRET
  private readonly audience = Config.auth0.backend.AUDIENCE

  private token?: { access_token: string, expiresAt: number }

  async getAdminAccessToken(): Promise<AxiosResponse<{ access_token: string }>['data']> {
    // reused until a minute before it expires, to spare the token quota
    if (this.token && Date.now() < this.token.expiresAt) {
      return this.token
    }
    try {
      const response = await axios.post(`https://${this.auth0Domain}/oauth/token`, {
        client_id: this.clientId,
        client_secret: this.clientSecret,
        audience: this.audience,
        grant_type: 'client_credentials',
      })
      const { access_token, expires_in = 0 } = response.data
      this.token = { access_token, expiresAt: Date.now() + (expires_in - 60) * 1000 }
      return response.data
    } catch (error) {
      console.error('getAdminAccessToken, Error:', describeError(error))
      throw new Error('Error getting access token')
    }
  }

  async getUserProfile(auth0Id: string): Promise<AxiosResponse<{ email: string, email_verified?: boolean, nickname: string, picture: string }>['data']> {
    try {
      const { access_token } = await this.getAdminAccessToken();
      const response = await axios.get(`https://${this.auth0Domain}/api/v2/users/${auth0Id}`, {
        headers: {
          Authorization: `Bearer ${access_token}`,
        },
      })
      return response.data
    } catch (error) {
      console.error('getUserProfile, Error:', describeError(error))
      throw new Error('Error getting user profile')
    }
  }

  // needs the read:users scope
  async getUsersByEmail(email: string): Promise<Auth0User[]> {
    try {
      const { access_token } = await this.getAdminAccessToken();
      // the lookup is case-sensitive: database logins are lower case, social ones keep the provider's
      const variants = Array.from(new Set([email, email.toLowerCase()]))
      const responses = await Promise.all(variants.map((variant) =>
        axios.get<Auth0User[]>(`https://${this.auth0Domain}/api/v2/users-by-email`, {
          params: { email: variant },
          headers: {
            Authorization: `Bearer ${access_token}`,
          },
        })
      ))
      const users = responses.flatMap(({ data }) => data)
      return Array.from(new Map(users.map((user) => [user.user_id, user])).values())
    } catch (error) {
      console.error('getUsersByEmail, Error:', describeError(error))
      throw new Error('Error searching Auth0 users')
    }
  }

  async deleteUser(accessToken: string, userId: string): Promise<void> {
    await axios.delete(`https://${this.auth0Domain}/api/v2/users/${userId}`, {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    })
  }

  async createVerificationEmailTicket(
    auth0UserId: string,
  ) {
    try {
      const { access_token: accessToken } = await this.getAdminAccessToken();
      const [provider, userId] = auth0UserId.split('|');
      const payload = {
        result_url: Config.urls.CLIENT_BASE_URL,
        user_id: auth0UserId,
        identity: { user_id: userId, provider },
      };

      const response = await axios.post(
        `https://${Config.auth0.backend.DOMAIN}/api/v2/tickets/email-verification`,
        payload,
        {
          headers: {
            Authorization: `Bearer ${accessToken}`,
            'content-type': 'application/json',
          },
        },
      );

      return response.data;
    } catch (error) {
      console.error('createVerificationEmailTicket, Error:', describeError(error))
      throw new Error('Error creating verification email ticket');
    }
  }
}

export const auth0Service = new Auth0Service();