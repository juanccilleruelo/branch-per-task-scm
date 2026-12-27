import type { AuthState, GitHubUser } from '../../shared/githubAuth';
import { GitHubAuthError } from '../github/authError';
import type {
  GitHubOAuthClient,
  OAuthTokenSet,
} from '../github/deviceFlowClient';
import type { GitHubProfileClient } from '../github/profileClient';
import type { SessionStore, StoredSession } from './sessionStore';

export interface GitHubAuthServiceOptions {
  scopes: readonly string[];
  requiredScopes: readonly string[];
  oauthClient: GitHubOAuthClient;
  profileClient: GitHubProfileClient;
  sessionStore: SessionStore;
  now?: () => number;
}

type AuthStateListener = (state: AuthState) => void;

const ACCESS_TOKEN_REFRESH_SKEW_MS = 60_000;

function authErrorMessage(error: unknown): string {
  if (error instanceof GitHubAuthError) {
    return error.message;
  }

  if (error instanceof Error && error.message.length > 0) {
    return error.message;
  }

  return 'GitHub sign-in failed. Try again.';
}

function isExpired(
  expiresAt: string | undefined,
  now: number,
  skewMilliseconds: number,
): boolean {
  if (!expiresAt) {
    return false;
  }

  const timestamp = Date.parse(expiresAt);
  return !Number.isFinite(timestamp) || timestamp <= now + skewMilliseconds;
}

function isRefreshTokenUsable(tokens: OAuthTokenSet, now: number): boolean {
  return (
    typeof tokens.refreshToken === 'string' &&
    tokens.refreshToken.length > 0 &&
    !isExpired(tokens.refreshTokenExpiresAt, now, 0)
  );
}

function isSessionUsable(session: StoredSession, now: number): boolean {
  return (
    !isExpired(
      session.tokens.accessTokenExpiresAt,
      now,
      ACCESS_TOKEN_REFRESH_SKEW_MS,
    ) || isRefreshTokenUsable(session.tokens, now)
  );
}

function mergeTokenSets(
  previous: OAuthTokenSet,
  refreshed: OAuthTokenSet,
): OAuthTokenSet {
  return {
    accessToken: refreshed.accessToken,
    refreshToken: refreshed.refreshToken ?? previous.refreshToken,
    accessTokenExpiresAt: refreshed.accessTokenExpiresAt,
    refreshTokenExpiresAt:
      refreshed.refreshTokenExpiresAt ?? previous.refreshTokenExpiresAt,
    scopes: refreshed.scopes.length > 0 ? refreshed.scopes : previous.scopes,
    tokenType: refreshed.tokenType,
  };
}

function storageUnavailableError(): GitHubAuthError {
  return new GitHubAuthError(
    'storage_unavailable',
    'Secure storage is not available. GitHub sign-in requires OS-backed encryption.',
  );
}

export class GitHubAuthService {
  private state: AuthState = { status: 'signedOut' };
  private session: StoredSession | null = null;
  private readonly listeners = new Set<AuthStateListener>();
  private signInPromise: Promise<AuthState> | null = null;
  private readonly now: () => number;

  constructor(private readonly options: GitHubAuthServiceOptions) {
    this.now = options.now ?? Date.now;
  }

  getState(): AuthState {
    return this.state;
  }

  subscribe(listener: AuthStateListener): () => void {
    this.listeners.add(listener);

    return () => {
      this.listeners.delete(listener);
    };
  }

  restoreSession(): void {
    try {
      const stored = this.options.sessionStore.load();

      if (!stored) {
        this.setState({ status: 'signedOut' });
        return;
      }

      if (!isSessionUsable(stored, this.now())) {
        this.clearSession();
        return;
      }

      this.session = stored;
      this.setState({ status: 'signedIn', user: stored.user });
    } catch (error) {
      this.setState({ status: 'error', error: authErrorMessage(error) });
    }
  }

  signIn(): Promise<AuthState> {
    if (this.session) {
      return Promise.resolve({ status: 'signedIn', user: this.session.user });
    }

    if (this.signInPromise) {
      return this.signInPromise;
    }

    this.signInPromise = this.performSignIn().finally(() => {
      this.signInPromise = null;
    });

    return this.signInPromise;
  }

  async signOut(): Promise<AuthState> {
    try {
      this.options.sessionStore.clear();
      this.session = null;
      const next: AuthState = { status: 'signedOut' };
      this.setState(next);
      return next;
    } catch (error) {
      return this.fail(error);
    }
  }

  async getAccessToken(): Promise<string> {
    if (!this.session) {
      throw new GitHubAuthError('not_signed_in', 'Sign in with GitHub first.');
    }

    const tokens = this.session.tokens;
    if (
      !isExpired(
        tokens.accessTokenExpiresAt,
        this.now(),
        ACCESS_TOKEN_REFRESH_SKEW_MS,
      )
    ) {
      return tokens.accessToken;
    }

    if (!isRefreshTokenUsable(tokens, this.now())) {
      this.clearSession();
      throw new GitHubAuthError(
        'session_expired',
        'Your GitHub session expired. Sign in again.',
      );
    }

    try {
      const refreshed = await this.options.oauthClient.refreshAccessToken(
        tokens.refreshToken as string,
      );
      const nextSession: StoredSession = {
        ...this.session,
        tokens: mergeTokenSets(tokens, refreshed),
      };
      this.options.sessionStore.save(nextSession);
      this.session = nextSession;
      return nextSession.tokens.accessToken;
    } catch (error) {
      if (
        error instanceof GitHubAuthError &&
        error.code === 'bad_refresh_token'
      ) {
        this.clearSession();
        throw new GitHubAuthError(
          'session_expired',
          'Your GitHub session expired. Sign in again.',
        );
      }

      throw error;
    }
  }

  private async performSignIn(): Promise<AuthState> {
    if (!this.options.sessionStore.isAvailable()) {
      return this.fail(storageUnavailableError());
    }

    this.setState({ status: 'signingIn' });

    try {
      const tokens = await this.options.oauthClient.startDeviceFlow({
        scopes: this.options.scopes,
        onVerification: (prompt) => {
          this.setState({ status: 'awaitingAuthorization', prompt });
        },
      });

      this.requireScopes(tokens.scopes);

      const user: GitHubUser =
        await this.options.profileClient.getAuthenticatedUser(
          tokens.accessToken,
        );
      const session: StoredSession = {
        version: 1,
        user,
        tokens,
      };

      this.options.sessionStore.save(session);
      this.session = session;
      const next: AuthState = { status: 'signedIn', user };
      this.setState(next);
      return next;
    } catch (error) {
      return this.fail(error);
    }
  }

  private requireScopes(scopes: readonly string[]): void {
    for (const requiredScope of this.options.requiredScopes) {
      if (!scopes.includes(requiredScope)) {
        throw new GitHubAuthError(
          'insufficient_scope',
          `GitHub did not grant the required ${requiredScope} scope. Try signing in again and approve the repository access.`,
        );
      }
    }
  }

  private clearSession(): void {
    try {
      this.options.sessionStore.clear();
      this.session = null;
      this.setState({ status: 'signedOut' });
    } catch (error) {
      this.session = null;
      this.setState({ status: 'error', error: authErrorMessage(error) });
    }
  }

  private fail(error: unknown): AuthState {
    const next: AuthState = {
      status: 'error',
      error: authErrorMessage(error),
    };
    this.setState(next);
    return next;
  }

  private setState(state: AuthState): void {
    this.state = state;

    for (const listener of this.listeners) {
      listener(state);
    }
  }
}
