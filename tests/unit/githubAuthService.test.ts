import { describe, expect, it, vi } from 'vitest';

import { GitHubAuthService } from '../../src/main/auth/githubAuthService';
import type {
  SessionStore,
  StoredSession,
} from '../../src/main/auth/sessionStore';
import { GitHubAuthError } from '../../src/main/github/authError';
import type {
  GitHubOAuthClient,
  OAuthTokenSet,
  StartDeviceFlowOptions,
} from '../../src/main/github/deviceFlowClient';
import type { GitHubProfileClient } from '../../src/main/github/profileClient';
import type {
  AuthState,
  DeviceAuthorizationPrompt,
  GitHubUser,
} from '../../src/shared/githubAuth';

const NOW = Date.parse('2026-12-27T10:00:00.000Z');
const USER: GitHubUser = {
  login: 'octocat',
  name: 'The Octocat',
  avatarUrl: null,
};
const PROMPT: DeviceAuthorizationPrompt = {
  userCode: 'ABCD-1234',
  verificationUri: 'https://github.com/login/device',
  expiresAt: new Date(NOW + 900_000).toISOString(),
};

function tokenSet(overrides: Partial<OAuthTokenSet> = {}): OAuthTokenSet {
  return {
    accessToken: 'access-1',
    refreshToken: 'refresh-1',
    accessTokenExpiresAt: new Date(NOW + 28_800_000).toISOString(),
    refreshTokenExpiresAt: new Date(NOW + 15_552_000_000).toISOString(),
    scopes: ['repo'],
    tokenType: 'bearer',
    ...overrides,
  };
}

class MemorySessionStore implements SessionStore {
  session: StoredSession | null = null;
  available = true;

  isAvailable(): boolean {
    return this.available;
  }

  load(): StoredSession | null {
    return this.session ? structuredClone(this.session) : null;
  }

  save(session: StoredSession): void {
    this.session = structuredClone(session);
  }

  clear(): void {
    this.session = null;
  }
}

function createUnusedProfileClient(): GitHubProfileClient {
  return {
    getAuthenticatedUser: vi.fn(async () => USER),
  };
}

describe('GitHub authentication service', () => {
  it('restores a saved session without contacting GitHub', () => {
    const store = new MemorySessionStore();
    store.session = {
      version: 1,
      user: USER,
      tokens: tokenSet(),
    };
    const oauthClient: GitHubOAuthClient = {
      startDeviceFlow: vi.fn(async () => tokenSet()),
      refreshAccessToken: vi.fn(async () => tokenSet()),
    };
    const profileClient = createUnusedProfileClient();
    const service = new GitHubAuthService({
      scopes: ['repo'],
      requiredScopes: ['repo'],
      oauthClient,
      profileClient,
      sessionStore: store,
      now: () => NOW,
    });

    service.restoreSession();

    expect(service.getState()).toEqual({ status: 'signedIn', user: USER });
    expect(oauthClient.startDeviceFlow).not.toHaveBeenCalled();
    expect(profileClient.getAuthenticatedUser).not.toHaveBeenCalled();
  });

  it('completes device sign-in, resolves the profile, and stores the session', async () => {
    const store = new MemorySessionStore();
    const prompts: DeviceAuthorizationPrompt[] = [];
    const oauthClient: GitHubOAuthClient = {
      startDeviceFlow: vi.fn(
        async ({
          scopes,
          onVerification,
        }: StartDeviceFlowOptions): Promise<OAuthTokenSet> => {
          expect(scopes).toEqual(['repo']);
          prompts.push(PROMPT);
          await onVerification(PROMPT);
          return tokenSet();
        },
      ),
      refreshAccessToken: vi.fn(async () => tokenSet()),
    };
    const profileClient: GitHubProfileClient = {
      getAuthenticatedUser: vi.fn(async () => USER),
    };
    const service = new GitHubAuthService({
      scopes: ['repo'],
      requiredScopes: ['repo'],
      oauthClient,
      profileClient,
      sessionStore: store,
      now: () => NOW,
    });
    const states: AuthState[] = [];
    service.subscribe((state) => {
      states.push(state);
    });

    const result = await service.signIn();

    expect(result).toEqual({ status: 'signedIn', user: USER });
    expect(states.map((state) => state.status)).toEqual([
      'signingIn',
      'awaitingAuthorization',
      'signedIn',
    ]);
    expect(states[1]).toEqual({
      status: 'awaitingAuthorization',
      prompt: PROMPT,
    });
    expect(prompts).toEqual([PROMPT]);
    expect(profileClient.getAuthenticatedUser).toHaveBeenCalledWith('access-1');
    expect(store.session).toEqual({
      version: 1,
      user: USER,
      tokens: tokenSet(),
    });
  });

  it('reports a denied sign-in without storing a session', async () => {
    const store = new MemorySessionStore();
    const oauthClient: GitHubOAuthClient = {
      startDeviceFlow: vi.fn(async () => {
        throw new GitHubAuthError(
          'access_denied',
          'GitHub sign-in was cancelled.',
        );
      }),
      refreshAccessToken: vi.fn(async () => tokenSet()),
    };
    const service = new GitHubAuthService({
      scopes: ['repo'],
      requiredScopes: ['repo'],
      oauthClient,
      profileClient: createUnusedProfileClient(),
      sessionStore: store,
      now: () => NOW,
    });

    const result = await service.signIn();

    expect(result).toEqual({
      status: 'error',
      error: 'GitHub sign-in was cancelled.',
    });
    expect(store.session).toBeNull();
  });

  it('refuses to start when secure storage is unavailable', async () => {
    const store = new MemorySessionStore();
    store.available = false;
    const oauthClient: GitHubOAuthClient = {
      startDeviceFlow: vi.fn(async () => tokenSet()),
      refreshAccessToken: vi.fn(async () => tokenSet()),
    };
    const service = new GitHubAuthService({
      scopes: ['repo'],
      requiredScopes: ['repo'],
      oauthClient,
      profileClient: createUnusedProfileClient(),
      sessionStore: store,
      now: () => NOW,
    });

    const result = await service.signIn();

    expect(result).toEqual({
      status: 'error',
      error:
        'Secure storage is not available. GitHub sign-in requires OS-backed encryption.',
    });
    expect(oauthClient.startDeviceFlow).not.toHaveBeenCalled();
  });

  it('requires the repository scope before storing the session', async () => {
    const store = new MemorySessionStore();
    const oauthClient: GitHubOAuthClient = {
      startDeviceFlow: vi.fn(async () => tokenSet({ scopes: ['public_repo'] })),
      refreshAccessToken: vi.fn(async () => tokenSet()),
    };
    const profileClient = createUnusedProfileClient();
    const service = new GitHubAuthService({
      scopes: ['repo'],
      requiredScopes: ['repo'],
      oauthClient,
      profileClient,
      sessionStore: store,
      now: () => NOW,
    });

    const result = await service.signIn();

    expect(result).toMatchObject({ status: 'error' });
    expect(profileClient.getAuthenticatedUser).not.toHaveBeenCalled();
    expect(store.session).toBeNull();
  });

  it('refreshes an expired access token and rotates the saved tokens', async () => {
    const store = new MemorySessionStore();
    store.session = {
      version: 1,
      user: USER,
      tokens: tokenSet({
        accessTokenExpiresAt: new Date(NOW - 1_000).toISOString(),
      }),
    };
    const refreshed = tokenSet({
      accessToken: 'access-2',
      refreshToken: 'refresh-2',
      accessTokenExpiresAt: new Date(NOW + 3_600_000).toISOString(),
      refreshTokenExpiresAt: new Date(NOW + 604_800_000).toISOString(),
    });
    const oauthClient: GitHubOAuthClient = {
      startDeviceFlow: vi.fn(async () => tokenSet()),
      refreshAccessToken: vi.fn(async () => refreshed),
    };
    const service = new GitHubAuthService({
      scopes: ['repo'],
      requiredScopes: ['repo'],
      oauthClient,
      profileClient: createUnusedProfileClient(),
      sessionStore: store,
      now: () => NOW,
    });
    service.restoreSession();

    const accessToken = await service.getAccessToken();

    expect(accessToken).toBe('access-2');
    expect(oauthClient.refreshAccessToken).toHaveBeenCalledWith('refresh-1');
    expect(store.session?.tokens).toEqual(refreshed);
    expect(store.session?.user).toEqual(USER);
    expect(service.getState()).toEqual({ status: 'signedIn', user: USER });
  });

  it('clears the session on sign-out', async () => {
    const store = new MemorySessionStore();
    store.session = {
      version: 1,
      user: USER,
      tokens: tokenSet(),
    };
    const service = new GitHubAuthService({
      scopes: ['repo'],
      requiredScopes: ['repo'],
      oauthClient: {
        startDeviceFlow: vi.fn(async () => tokenSet()),
        refreshAccessToken: vi.fn(async () => tokenSet()),
      },
      profileClient: createUnusedProfileClient(),
      sessionStore: store,
      now: () => NOW,
    });
    service.restoreSession();

    const state = await service.signOut();

    expect(state).toEqual({ status: 'signedOut' });
    expect(store.session).toBeNull();
  });
});
