import type { DeviceAuthorizationPrompt } from '../../shared/githubAuth';
import { GitHubAuthError } from './authError';
import { GITHUB_ACCESS_TOKEN_URL, GITHUB_DEVICE_CODE_URL } from './config';

export interface OAuthTokenSet {
  accessToken: string;
  refreshToken?: string;
  accessTokenExpiresAt?: string;
  refreshTokenExpiresAt?: string;
  scopes: string[];
  tokenType: string;
}

export interface StartDeviceFlowOptions {
  scopes: readonly string[];
  onVerification: (prompt: DeviceAuthorizationPrompt) => void | Promise<void>;
}

export interface GitHubOAuthClient {
  startDeviceFlow(options: StartDeviceFlowOptions): Promise<OAuthTokenSet>;
  refreshAccessToken(refreshToken: string): Promise<OAuthTokenSet>;
}

export interface GitHubDeviceFlowClientOptions {
  clientId: string;
  fetch?: typeof fetch;
  now?: () => number;
  sleep?: (milliseconds: number) => Promise<void>;
}

type JsonObject = Record<string, unknown>;

const DEVICE_GRANT_TYPE = 'urn:ietf:params:oauth:grant-type:device_code';

function isJsonObject(value: unknown): value is JsonObject {
  return typeof value === 'object' && value !== null;
}

function requireString(
  data: JsonObject,
  property: string,
  responseName: string,
): string {
  const value = data[property];
  if (typeof value !== 'string' || value.length === 0) {
    throw new GitHubAuthError(
      'invalid_response',
      `GitHub returned an invalid ${responseName} response.`,
    );
  }

  return value;
}

function requirePositiveNumber(
  data: JsonObject,
  property: string,
  responseName: string,
): number {
  const value = data[property];
  const parsed =
    typeof value === 'number'
      ? value
      : typeof value === 'string'
        ? Number(value)
        : Number.NaN;

  if (!Number.isFinite(parsed) || parsed <= 0) {
    throw new GitHubAuthError(
      'invalid_response',
      `GitHub returned an invalid ${responseName} response.`,
    );
  }

  return parsed;
}

function readOptionalNumber(
  data: JsonObject,
  property: string,
): number | undefined {
  const value = data[property];
  if (value === undefined || value === null) {
    return undefined;
  }

  const parsed =
    typeof value === 'number'
      ? value
      : typeof value === 'string'
        ? Number(value)
        : Number.NaN;

  if (!Number.isFinite(parsed) || parsed < 0) {
    throw new GitHubAuthError(
      'invalid_response',
      'GitHub returned an invalid OAuth token response.',
    );
  }

  return parsed;
}

function parseScopes(value: unknown): string[] {
  return typeof value === 'string'
    ? value.split(/[\s,]+/).filter((scope) => scope.length > 0)
    : [];
}

function mapOAuthError(data: JsonObject): GitHubAuthError {
  const code = typeof data.error === 'string' ? data.error : 'oauth_error';
  const description =
    typeof data.error_description === 'string' ? data.error_description : '';

  switch (code) {
    case 'access_denied':
      return new GitHubAuthError(code, 'GitHub sign-in was cancelled.');
    case 'device_flow_disabled':
      return new GitHubAuthError(
        code,
        'Device Flow is not enabled for this GitHub OAuth App.',
      );
    case 'expired_token':
      return new GitHubAuthError(
        code,
        'The GitHub device code expired. Start sign-in again.',
      );
    case 'incorrect_client_credentials':
      return new GitHubAuthError(
        code,
        'The GitHub OAuth App client ID is not valid.',
      );
    case 'bad_refresh_token':
      return new GitHubAuthError(
        code,
        'Your GitHub session expired. Sign in again.',
      );
    default:
      return new GitHubAuthError(
        code,
        `GitHub authentication failed${description ? `: ${description}` : '.'}`,
      );
  }
}

export class GitHubDeviceFlowClient implements GitHubOAuthClient {
  private readonly fetchImpl: typeof fetch;
  private readonly now: () => number;
  private readonly sleep: (milliseconds: number) => Promise<void>;

  constructor(private readonly options: GitHubDeviceFlowClientOptions) {
    this.fetchImpl =
      options.fetch ?? ((input, init) => globalThis.fetch(input, init));
    this.now = options.now ?? Date.now;
    this.sleep =
      options.sleep ??
      ((milliseconds) =>
        new Promise((resolve) => {
          setTimeout(resolve, milliseconds);
        }));
  }

  async startDeviceFlow({
    scopes,
    onVerification,
  }: StartDeviceFlowOptions): Promise<OAuthTokenSet> {
    const data = await this.post(GITHUB_DEVICE_CODE_URL, {
      client_id: this.options.clientId,
      scope: scopes.join(' '),
    });

    if (typeof data.error === 'string') {
      throw mapOAuthError(data);
    }

    const deviceCode = requireString(data, 'device_code', 'device-code');
    const userCode = requireString(data, 'user_code', 'device-code');
    const verificationUri = requireString(
      data,
      'verification_uri',
      'device-code',
    );
    const expiresIn = requirePositiveNumber(data, 'expires_in', 'device-code');
    const intervalSeconds = requirePositiveNumber(
      data,
      'interval',
      'device-code',
    );
    const expiresAt = this.toIsoDate(expiresIn);

    await onVerification({
      userCode,
      verificationUri,
      expiresAt,
    });

    return this.pollForAccessToken(
      deviceCode,
      intervalSeconds,
      Date.parse(expiresAt),
    );
  }

  async refreshAccessToken(refreshToken: string): Promise<OAuthTokenSet> {
    const data = await this.post(GITHUB_ACCESS_TOKEN_URL, {
      client_id: this.options.clientId,
      grant_type: 'refresh_token',
      refresh_token: refreshToken,
    });

    if (typeof data.access_token === 'string') {
      return this.parseTokenSet(data);
    }

    if (typeof data.error === 'string') {
      throw mapOAuthError(data);
    }

    throw new GitHubAuthError(
      'invalid_response',
      'GitHub returned an invalid OAuth token response.',
    );
  }

  private async pollForAccessToken(
    deviceCode: string,
    initialIntervalSeconds: number,
    deadline: number,
  ): Promise<OAuthTokenSet> {
    let intervalSeconds = initialIntervalSeconds;

    while (true) {
      await this.sleep(intervalSeconds * 1000);

      if (this.now() >= deadline) {
        throw new GitHubAuthError(
          'expired_token',
          'The GitHub device code expired. Start sign-in again.',
        );
      }

      const data = await this.post(GITHUB_ACCESS_TOKEN_URL, {
        client_id: this.options.clientId,
        device_code: deviceCode,
        grant_type: DEVICE_GRANT_TYPE,
      });

      if (typeof data.access_token === 'string') {
        return this.parseTokenSet(data);
      }

      const code = typeof data.error === 'string' ? data.error : null;
      if (code === 'authorization_pending') {
        continue;
      }

      if (code === 'slow_down') {
        const nextInterval = readOptionalNumber(data, 'interval');
        intervalSeconds =
          nextInterval !== undefined && nextInterval > 0
            ? nextInterval
            : intervalSeconds + 5;
        continue;
      }

      if (code === null) {
        throw new GitHubAuthError(
          'invalid_response',
          'GitHub returned an invalid OAuth token response.',
        );
      }

      throw mapOAuthError(data);
    }
  }

  private parseTokenSet(data: JsonObject): OAuthTokenSet {
    const accessToken = requireString(data, 'access_token', 'OAuth token');
    const refreshTokenValue = data.refresh_token;
    const refreshToken =
      typeof refreshTokenValue === 'string' && refreshTokenValue.length > 0
        ? refreshTokenValue
        : undefined;
    const expiresIn = readOptionalNumber(data, 'expires_in');
    const refreshTokenExpiresIn = readOptionalNumber(
      data,
      'refresh_token_expires_in',
    );
    const tokenType =
      typeof data.token_type === 'string' && data.token_type.length > 0
        ? data.token_type
        : 'bearer';

    return {
      accessToken,
      refreshToken,
      accessTokenExpiresAt:
        expiresIn === undefined ? undefined : this.toIsoDate(expiresIn),
      refreshTokenExpiresAt:
        refreshTokenExpiresIn === undefined
          ? undefined
          : this.toIsoDate(refreshTokenExpiresIn),
      scopes: parseScopes(data.scope),
      tokenType,
    };
  }

  private toIsoDate(expiresInSeconds: number): string {
    return new Date(this.now() + expiresInSeconds * 1000).toISOString();
  }

  private async post(url: string, body: JsonObject): Promise<JsonObject> {
    let response: Response;

    try {
      response = await this.fetchImpl(url, {
        method: 'POST',
        headers: {
          accept: 'application/json',
          'content-type': 'application/json',
        },
        body: JSON.stringify(body),
      });
    } catch {
      throw new GitHubAuthError(
        'network',
        'Could not reach GitHub. Check your network connection and try again.',
      );
    }

    let payload: unknown;
    try {
      payload = await response.json();
    } catch {
      throw new GitHubAuthError(
        'invalid_response',
        'GitHub returned an unreadable authentication response.',
      );
    }

    if (!isJsonObject(payload)) {
      throw new GitHubAuthError(
        'invalid_response',
        'GitHub returned an unreadable authentication response.',
      );
    }

    if (!response.ok && typeof payload.error !== 'string') {
      throw new GitHubAuthError(
        'http_error',
        `GitHub authentication failed with HTTP ${response.status}.`,
      );
    }

    return payload;
  }
}
