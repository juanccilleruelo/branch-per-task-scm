import { GitHubAuthError } from './authError';

export class GitHubApiError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = 'GitHubApiError';
    this.code = code;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

export function getStatusCode(error: unknown): number | undefined {
  if (!isRecord(error)) {
    return undefined;
  }

  if (typeof error.status === 'number') {
    return error.status;
  }

  if (isRecord(error.response) && typeof error.response.status === 'number') {
    return error.response.status;
  }

  return undefined;
}

function getGraphQLErrorMessages(error: unknown): string[] {
  if (!isRecord(error) || !Array.isArray(error.errors)) {
    return [];
  }

  return error.errors.flatMap((entry) => {
    if (isRecord(entry) && typeof entry.message === 'string') {
      const message = entry.message.trim();
      return message.length > 0 ? [message] : [];
    }

    return [];
  });
}

function firstLine(value: string): string {
  const line = value.split(/\r?\n/).find((part) => part.trim().length > 0);
  const trimmed = (line ?? value).trim();
  return trimmed.length > 300 ? `${trimmed.slice(0, 297)}...` : trimmed;
}

export function toGitHubApiError(
  error: unknown,
  context: string,
): GitHubApiError {
  if (error instanceof GitHubApiError) {
    return error;
  }

  const status = getStatusCode(error);
  if (status === 401) {
    return new GitHubApiError(
      'unauthorized',
      `${context} GitHub rejected the saved session. Sign out and sign in again.`,
    );
  }

  if (status === 403) {
    return new GitHubApiError(
      'forbidden',
      `${context} GitHub denied the request. Check repository access and OAuth scopes.`,
    );
  }

  if (status === 404) {
    return new GitHubApiError(
      'not_found',
      `${context} GitHub reported that the resource was not found. The feature may not be available for this repository.`,
    );
  }

  if (status === 429) {
    return new GitHubApiError(
      'rate_limited',
      `${context} GitHub rate limit reached. Try again later.`,
    );
  }

  if (status !== undefined) {
    return new GitHubApiError(
      'http_error',
      `${context} GitHub returned HTTP ${status}.`,
    );
  }

  const graphQLErrors = getGraphQLErrorMessages(error);
  if (graphQLErrors.length > 0) {
    return new GitHubApiError(
      'graphql_error',
      `${context} ${graphQLErrors.map(firstLine).join(' ')}`,
    );
  }

  if (error instanceof Error) {
    const message = firstLine(error.message);
    if (
      /fetch failed|network|ENOTFOUND|ETIMEDOUT|ECONNRESET|ECONNREFUSED|EHOSTUNREACH/i.test(
        message,
      )
    ) {
      return new GitHubApiError(
        'network',
        `${context} Could not reach GitHub. Check your network connection and try again.`,
      );
    }

    if (message.length > 0) {
      return new GitHubApiError('github_api_error', `${context} ${message}`);
    }
  }

  return new GitHubApiError(
    'github_api_error',
    `${context} GitHub returned an unexpected error.`,
  );
}

export function errorMessage(error: unknown): string {
  if (error instanceof GitHubAuthError || error instanceof GitHubApiError) {
    return error.message;
  }

  return 'The GitHub request failed. Try again.';
}
