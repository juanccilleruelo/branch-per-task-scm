import { afterEach, describe, expect, it, vi } from 'vitest';

import { OctokitRequestClient } from '../../src/main/github/octokitRequestClient';

function headerValue(
  headers: HeadersInit | undefined,
  name: string,
): string | null {
  if (!headers) {
    return null;
  }

  if (headers instanceof Headers) {
    return headers.get(name);
  }

  if (Array.isArray(headers)) {
    const entry = headers.find(
      ([key]) => key.toLowerCase() === name.toLowerCase(),
    );
    return entry ? entry[1] : null;
  }

  const entry = Object.entries(headers).find(
    ([key]) => key.toLowerCase() === name.toLowerCase(),
  );
  return entry ? String(entry[1]) : null;
}

function jsonResponse(body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { 'content-type': 'application/json' },
  });
}

describe('Octokit request client', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('sends the REST API version and OAuth token on each request', async () => {
    const fetchMock = vi.fn(
      async (_input: RequestInfo | URL, _init?: RequestInit) =>
        jsonResponse([]),
    );
    vi.stubGlobal('fetch', fetchMock);
    const client = new OctokitRequestClient();

    const data = await client.request('oauth-token', 'GET /user/repos', {
      per_page: 7,
    });

    expect(data).toEqual([]);
    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(String(url)).toBe('https://api.github.com/user/repos?per_page=7');
    expect(headerValue(init?.headers, 'x-github-api-version')).toBe(
      '2026-03-10',
    );
    expect(headerValue(init?.headers, 'authorization')).toContain(
      'oauth-token',
    );
  });

  it('sends GraphQL authentication and feature headers', async () => {
    const fetchMock = vi.fn(
      async (_input: RequestInfo | URL, _init?: RequestInit) =>
        jsonResponse({ data: { ok: true } }),
    );
    vi.stubGlobal('fetch', fetchMock);
    const client = new OctokitRequestClient();

    const data = await client.graphql(
      'oauth-token',
      'query RepositoryIssueFields { viewer { login } }',
      { owner: 'octo' },
      { 'graphql-features': 'issue_fields, repo_issue_fields' },
    );

    expect(data).toEqual({ ok: true });
    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(String(url)).toBe('https://api.github.com/graphql');
    expect(headerValue(init?.headers, 'authorization')).toContain(
      'oauth-token',
    );
    expect(headerValue(init?.headers, 'graphql-features')).toBe(
      'issue_fields, repo_issue_fields',
    );
    expect(String(init?.body)).toContain('RepositoryIssueFields');
  });
});
