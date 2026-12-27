import { describe, expect, it, vi } from 'vitest';

import { GitHubDeviceFlowClient } from '../../src/main/github/deviceFlowClient';
import type { DeviceAuthorizationPrompt } from '../../src/shared/githubAuth';

interface FetchCall {
  url: string;
  body: Record<string, unknown>;
}

function jsonResponse(body: Record<string, unknown>, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

function readBody(init?: RequestInit): Record<string, unknown> {
  return JSON.parse(String(init?.body)) as Record<string, unknown>;
}

describe('GitHub device flow client', () => {
  it('requests a device code, polls until authorized, and preserves refresh data', async () => {
    const now = Date.parse('2026-12-27T10:00:00.000Z');
    const calls: FetchCall[] = [];
    const sleeps: number[] = [];
    const prompts: DeviceAuthorizationPrompt[] = [];
    let tokenAttempts = 0;

    const fetchMock = vi.fn(
      async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        const body = readBody(init);
        calls.push({ url, body });

        if (url === 'https://github.com/login/device/code') {
          return jsonResponse({
            device_code: 'device-code',
            user_code: 'ABCD-1234',
            verification_uri: 'https://github.com/login/device',
            expires_in: 900,
            interval: 5,
          });
        }

        if (url === 'https://github.com/login/oauth/access_token') {
          tokenAttempts += 1;

          if (tokenAttempts === 1) {
            return jsonResponse({ error: 'authorization_pending' });
          }

          return jsonResponse({
            access_token: 'access-token',
            token_type: 'bearer',
            scope: 'repo',
            refresh_token: 'refresh-token',
            expires_in: 28_800,
            refresh_token_expires_in: 15_552_000,
          });
        }

        throw new Error(`Unexpected URL: ${url}`);
      },
    );

    const client = new GitHubDeviceFlowClient({
      clientId: 'client-id',
      fetch: fetchMock,
      now: () => now,
      sleep: async (milliseconds) => {
        sleeps.push(milliseconds);
      },
    });

    const tokens = await client.startDeviceFlow({
      scopes: ['repo'],
      onVerification: (prompt) => {
        prompts.push(prompt);
      },
    });

    expect(prompts).toEqual([
      {
        userCode: 'ABCD-1234',
        verificationUri: 'https://github.com/login/device',
        expiresAt: new Date(now + 900_000).toISOString(),
      },
    ]);
    expect(sleeps).toEqual([5000, 5000]);
    expect(tokens).toEqual({
      accessToken: 'access-token',
      refreshToken: 'refresh-token',
      accessTokenExpiresAt: new Date(now + 28_800_000).toISOString(),
      refreshTokenExpiresAt: new Date(now + 15_552_000_000).toISOString(),
      scopes: ['repo'],
      tokenType: 'bearer',
    });
    expect(calls).toEqual([
      {
        url: 'https://github.com/login/device/code',
        body: { client_id: 'client-id', scope: 'repo' },
      },
      {
        url: 'https://github.com/login/oauth/access_token',
        body: {
          client_id: 'client-id',
          device_code: 'device-code',
          grant_type: 'urn:ietf:params:oauth:grant-type:device_code',
        },
      },
      {
        url: 'https://github.com/login/oauth/access_token',
        body: {
          client_id: 'client-id',
          device_code: 'device-code',
          grant_type: 'urn:ietf:params:oauth:grant-type:device_code',
        },
      },
    ]);
    expect(calls.every((call) => !('client_secret' in call.body))).toBe(true);
  });

  it('honors the slower poll interval requested by GitHub', async () => {
    const sleeps: number[] = [];
    let tokenAttempts = 0;

    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);

      if (url === 'https://github.com/login/device/code') {
        return jsonResponse({
          device_code: 'device-code',
          user_code: 'ABCD-1234',
          verification_uri: 'https://github.com/login/device',
          expires_in: 900,
          interval: 5,
        });
      }

      tokenAttempts += 1;
      if (tokenAttempts === 1) {
        return jsonResponse({ error: 'slow_down', interval: 10 });
      }

      return jsonResponse({
        access_token: 'access-token',
        token_type: 'bearer',
        scope: 'repo',
      });
    });

    const client = new GitHubDeviceFlowClient({
      clientId: 'client-id',
      fetch: fetchMock,
      now: () => 1_000,
      sleep: async (milliseconds) => {
        sleeps.push(milliseconds);
      },
    });

    const tokens = await client.startDeviceFlow({
      scopes: ['repo'],
      onVerification: () => undefined,
    });

    expect(sleeps).toEqual([5000, 10_000]);
    expect(tokens.scopes).toEqual(['repo']);
  });

  it('reports authorization denial with a clear error', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      if (String(input) === 'https://github.com/login/device/code') {
        return jsonResponse({
          device_code: 'device-code',
          user_code: 'ABCD-1234',
          verification_uri: 'https://github.com/login/device',
          expires_in: 900,
          interval: 5,
        });
      }

      return jsonResponse({
        error: 'access_denied',
        error_description: 'The user denied access.',
      });
    });

    const client = new GitHubDeviceFlowClient({
      clientId: 'client-id',
      fetch: fetchMock,
      now: () => 1_000,
      sleep: async () => undefined,
    });

    await expect(
      client.startDeviceFlow({
        scopes: ['repo'],
        onVerification: () => undefined,
      }),
    ).rejects.toMatchObject({
      code: 'access_denied',
      message: 'GitHub sign-in was cancelled.',
    });
  });

  it('refreshes a token without a client secret and returns rotated refresh data', async () => {
    const now = Date.parse('2026-12-27T10:00:00.000Z');
    const fetchMock = vi.fn(
      async (input: RequestInfo | URL, init?: RequestInit) => {
        expect(String(input)).toBe(
          'https://github.com/login/oauth/access_token',
        );
        expect(readBody(init)).toEqual({
          client_id: 'client-id',
          grant_type: 'refresh_token',
          refresh_token: 'refresh-token',
        });

        return jsonResponse({
          access_token: 'access-token-2',
          token_type: 'bearer',
          scope: 'repo',
          refresh_token: 'refresh-token-2',
          expires_in: 28_800,
          refresh_token_expires_in: 15_552_000,
        });
      },
    );

    const client = new GitHubDeviceFlowClient({
      clientId: 'client-id',
      fetch: fetchMock,
      now: () => now,
    });

    const tokens = await client.refreshAccessToken('refresh-token');

    expect(tokens.accessToken).toBe('access-token-2');
    expect(tokens.refreshToken).toBe('refresh-token-2');
    expect(tokens.accessTokenExpiresAt).toBe(
      new Date(now + 28_800_000).toISOString(),
    );
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
