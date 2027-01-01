import { graphql } from '@octokit/graphql';
import { Octokit } from '@octokit/rest';

import { GITHUB_API_VERSION } from './config';

export interface GitHubRequestClient {
  request(
    accessToken: string,
    route: string,
    parameters?: Record<string, unknown>,
  ): Promise<unknown>;
  graphql(
    accessToken: string,
    query: string,
    variables: Record<string, unknown>,
    headers?: Record<string, string>,
  ): Promise<unknown>;
}

export class OctokitRequestClient implements GitHubRequestClient {
  async request(
    accessToken: string,
    route: string,
    parameters: Record<string, unknown> = {},
  ): Promise<unknown> {
    const octokit = new Octokit({ auth: accessToken });
    const existingHeaders = parameters.headers;
    const headers: Record<string, string> = {
      ...(typeof existingHeaders === 'object' && existingHeaders !== null
        ? (existingHeaders as Record<string, string>)
        : {}),
      'x-github-api-version': GITHUB_API_VERSION,
    };
    const response = await octokit.request(route, {
      ...parameters,
      headers,
    });

    return response.data;
  }

  async graphql(
    accessToken: string,
    query: string,
    variables: Record<string, unknown>,
    headers?: Record<string, string>,
  ): Promise<unknown> {
    return graphql(query, {
      ...variables,
      headers: {
        authorization: `token ${accessToken}`,
        ...headers,
      },
    });
  }
}
