import { fetchAuthSession, signOut } from 'aws-amplify/auth';

export interface AuthClient {
  fetchAuthSession: typeof fetchAuthSession;
  signOut: typeof signOut;
}
