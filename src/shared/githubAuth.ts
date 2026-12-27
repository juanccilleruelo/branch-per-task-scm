export interface GitHubUser {
  login: string;
  name: string | null;
  avatarUrl: string | null;
}

export interface DeviceAuthorizationPrompt {
  userCode: string;
  verificationUri: string;
  expiresAt: string;
}

export type AuthState =
  | { status: 'signedOut' }
  | { status: 'signingIn' }
  | { status: 'awaitingAuthorization'; prompt: DeviceAuthorizationPrompt }
  | { status: 'signedIn'; user: GitHubUser }
  | { status: 'error'; error: string };

export interface AuthBridge {
  getState(): Promise<AuthState>;
  signIn(): Promise<AuthState>;
  signOut(): Promise<AuthState>;
  openVerificationPage(): Promise<void>;
  onStateChanged(listener: (state: AuthState) => void): () => void;
}
