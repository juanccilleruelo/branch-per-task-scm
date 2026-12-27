import { Octokit } from '@octokit/rest';

import type { GitHubUser } from '../../shared/githubAuth';
import { GitHubAuthError } from './authError';

export interface GitHubProfileClient {
  getAuthenticatedUser(accessToken: string): Promise<GitHubUser>;
}

function getStatusCode(error: unknown): number | undefined {
  if (typeof error !== 'object' || error === null || !('status' in error)) {
    return undefined;
  }

  const status = (error as { status?: unknown }).status;
  return typeof status === 'number' ? status : undefined;
}

export class OctokitProfileClient implements GitHubProfileClient {
  async getAuthenticatedUser(accessToken: string): Promise<GitHubUser> {
    try {
      const octokit = new Octokit({ auth: accessToken });
      const { data } = await octokit.rest.users.getAuthenticated();

      return {
        login: data.login,
        name: data.name,
        avatarUrl: data.avatar_url,
      };
    } catch (error) {
      if (getStatusCode(error) === 401) {
        throw new GitHubAuthError(
          'unauthorized',
          'GitHub rejected the access token. Sign in again.',
        );
      }

      throw new GitHubAuthError(
        'profile_unavailable',
        'Could not read your GitHub profile. Check your network connection and try again.',
      );
    }
  }
}
