import { fetchAuthSession, signOut } from 'aws-amplify/auth';
import type { AuthClient } from './types';

const defaultClient: AuthClient = { fetchAuthSession, signOut };

export class AuthService {
  constructor(private client: AuthClient = defaultClient) {}

  async getCurrentUserId(): Promise<string> {
    const session = await this.client.fetchAuthSession();
    const userId = session.tokens?.accessToken?.payload?.sub;
    if (!userId) throw new Error('User not authenticated');
    return String(userId);
  }

  async signOut(): Promise<void> {
    await this.client.signOut();
  }
}

export const authService = new AuthService();

export default AuthService;
