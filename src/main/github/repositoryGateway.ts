import type {
  GitHubCapabilityResult,
  GitHubComment,
  GitHubIssue,
  GitHubIssueCreatePayload,
  GitHubIssueField,
  GitHubIssueFieldValueInput,
  GitHubIssueMetadataPayload,
  GitHubIssueStatus,
  GitHubIssueType,
  GitHubRepository,
  GitHubRepositoryCapabilities,
  GitHubRepositoryOverview,
} from '../../shared/githubRepository';
import { GitHubApiError, toGitHubApiError } from './apiError';
import type { GitHubRequestClient } from './octokitRequestClient';
import {
  mapComments,
  mapIssueFields,
  mapIssues,
  mapIssueFieldValueInputs,
  mapIssueStatuses,
  mapIssueTypes,
  mapRepositories,
} from './repositoryMappers';

export interface GitHubRepositoryGatewayOptions {
  getAccessToken: () => Promise<string>;
  client: GitHubRequestClient;
}

const ISSUE_FIELDS_QUERY = `
  query RepositoryIssueFields($owner: String!, $name: String!) {
    repository(owner: $owner, name: $name) {
      issueFields(first: 100) {
        nodes {
          __typename
          ... on IssueFieldText {
            id
            fullDatabaseId
            name
            description
            dataType
            visibility
          }
          ... on IssueFieldNumber {
            id
            fullDatabaseId
            name
            description
            dataType
            visibility
          }
          ... on IssueFieldDate {
            id
            fullDatabaseId
            name
            description
            dataType
            visibility
          }
          ... on IssueFieldSingleSelect {
            id
            fullDatabaseId
            name
            description
            dataType
            visibility
            options {
              id
              name
              description
              color
              priority
            }
          }
        }
      }
    }
  }
`;

function parseIssueResponse(data: unknown, errorMessage: string): GitHubIssue {
  const issues = mapIssues([data]);
  const issue = issues[0];
  if (!issue) {
    throw new GitHubApiError('invalid_response', errorMessage);
  }

  return issue;
}

export class GitHubRepositoryGateway {
  constructor(private readonly options: GitHubRepositoryGatewayOptions) {}

  async listRepositories(): Promise<GitHubRepository[]> {
    const accessToken = await this.options.getAccessToken();

    try {
      const data = await this.options.client.request(
        accessToken,
        'GET /user/repos',
        {
          affiliation: 'owner,collaborator,organization_member',
          per_page: 100,
          sort: 'updated',
          direction: 'desc',
        },
      );

      return mapRepositories(data).filter((repository) => repository.hasIssues);
    } catch (error) {
      throw toGitHubApiError(error, 'Could not load your GitHub repositories.');
    }
  }

  async loadRepository(
    owner: string,
    name: string,
  ): Promise<GitHubRepositoryOverview> {
    const accessToken = await this.options.getAccessToken();
    const [issues, capabilities] = await Promise.all([
      this.loadIssues(accessToken, owner, name),
      this.probeCapabilities(accessToken, owner, name),
    ]);

    return { capabilities, issues };
  }

  async listComments(
    owner: string,
    name: string,
    issueNumber: number,
  ): Promise<GitHubComment[]> {
    const accessToken = await this.options.getAccessToken();

    try {
      const data = await this.options.client.request(
        accessToken,
        'GET /repos/{owner}/{repo}/issues/{issue_number}/comments',
        {
          owner,
          repo: name,
          issue_number: issueNumber,
          per_page: 100,
        },
      );

      return mapComments(data);
    } catch (error) {
      throw toGitHubApiError(error, 'Could not load comments for this issue.');
    }
  }

  async createIssue(
    owner: string,
    name: string,
    payload: GitHubIssueCreatePayload,
  ): Promise<GitHubIssue> {
    const accessToken = await this.options.getAccessToken();

    try {
      const data = await this.options.client.request(
        accessToken,
        'POST /repos/{owner}/{repo}/issues',
        {
          owner,
          repo: name,
          title: payload.title,
          body: payload.body,
          type: payload.type,
          status: payload.status,
          issue_field_values: payload.issueFieldValues.map((fieldValue) => ({
            field_id: fieldValue.fieldId,
            value: fieldValue.value,
          })),
        },
      );

      return parseIssueResponse(
        data,
        'GitHub did not return the created Task.',
      );
    } catch (error) {
      throw toGitHubApiError(error, 'Could not create the Task.');
    }
  }

  async updateIssueMetadata(
    owner: string,
    name: string,
    issueNumber: number,
    payload: GitHubIssueMetadataPayload,
  ): Promise<GitHubIssue> {
    const accessToken = await this.options.getAccessToken();

    try {
      const existingFields = await this.loadIssueFieldValues(
        accessToken,
        owner,
        name,
        issueNumber,
      );
      const mergedFields = new Map<number, GitHubIssueFieldValueInput['value']>(
        existingFields.map((fieldValue) => [
          fieldValue.fieldId,
          fieldValue.value,
        ]),
      );
      for (const fieldValue of payload.issueFieldValues) {
        mergedFields.set(fieldValue.fieldId, fieldValue.value);
      }

      const parameters: Record<string, unknown> = {
        owner,
        repo: name,
        issue_number: issueNumber,
        title: payload.title,
        type: payload.type,
        issue_field_values: [...mergedFields.entries()]
          .sort(([left], [right]) => left - right)
          .map(([fieldId, value]) => ({
            field_id: fieldId,
            value,
          })),
      };

      if (payload.status !== undefined) {
        parameters.status = payload.status;
      }

      if (
        payload.duplicateIssueId !== undefined &&
        payload.duplicateIssueId !== null
      ) {
        parameters.duplicate_issue_id = payload.duplicateIssueId;
      }

      const data = await this.options.client.request(
        accessToken,
        'PATCH /repos/{owner}/{repo}/issues/{issue_number}',
        parameters,
      );

      return parseIssueResponse(
        data,
        'GitHub did not return the updated Task.',
      );
    } catch (error) {
      throw toGitHubApiError(error, 'Could not update the Task metadata.');
    }
  }

  async updateIssueTitle(
    owner: string,
    name: string,
    issueNumber: number,
    title: string,
  ): Promise<GitHubIssue> {
    const accessToken = await this.options.getAccessToken();

    try {
      const data = await this.options.client.request(
        accessToken,
        'PATCH /repos/{owner}/{repo}/issues/{issue_number}',
        {
          owner,
          repo: name,
          issue_number: issueNumber,
          title,
        },
      );

      return parseIssueResponse(
        data,
        'GitHub did not return the updated Task title.',
      );
    } catch (error) {
      throw toGitHubApiError(error, 'Could not update the Task title.');
    }
  }

  private async loadIssueFieldValues(
    accessToken: string,
    owner: string,
    name: string,
    issueNumber: number,
  ): Promise<GitHubIssueFieldValueInput[]> {
    const data = await this.options.client.request(
      accessToken,
      'GET /repos/{owner}/{repo}/issues/{issue_number}/issue-field-values',
      {
        owner,
        repo: name,
        issue_number: issueNumber,
        per_page: 100,
      },
    );

    return mapIssueFieldValueInputs(data);
  }

  async updateIssueBody(
    owner: string,
    name: string,
    issueNumber: number,
    body: string,
  ): Promise<void> {
    const accessToken = await this.options.getAccessToken();

    try {
      await this.options.client.request(
        accessToken,
        'PATCH /repos/{owner}/{repo}/issues/{issue_number}',
        {
          owner,
          repo: name,
          issue_number: issueNumber,
          body,
        },
      );
    } catch (error) {
      throw toGitHubApiError(error, 'Could not update the Task description.');
    }
  }

  async createComment(
    owner: string,
    name: string,
    issueNumber: number,
    body: string,
  ): Promise<void> {
    const accessToken = await this.options.getAccessToken();

    try {
      await this.options.client.request(
        accessToken,
        'POST /repos/{owner}/{repo}/issues/{issue_number}/comments',
        {
          owner,
          repo: name,
          issue_number: issueNumber,
          body,
        },
      );
    } catch (error) {
      throw toGitHubApiError(error, 'Could not create the Task comment.');
    }
  }

  async updateComment(
    owner: string,
    name: string,
    commentId: number,
    body: string,
  ): Promise<void> {
    const accessToken = await this.options.getAccessToken();

    try {
      await this.options.client.request(
        accessToken,
        'PATCH /repos/{owner}/{repo}/issues/comments/{comment_id}',
        {
          owner,
          repo: name,
          comment_id: commentId,
          body,
        },
      );
    } catch (error) {
      throw toGitHubApiError(error, 'Could not update the Task comment.');
    }
  }

  private async loadIssues(
    accessToken: string,
    owner: string,
    name: string,
  ): Promise<GitHubIssue[]> {
    try {
      const data = await this.options.client.request(
        accessToken,
        'GET /repos/{owner}/{repo}/issues',
        {
          owner,
          repo: name,
          state: 'all',
          sort: 'updated',
          direction: 'desc',
          per_page: 100,
        },
      );

      return mapIssues(data);
    } catch (error) {
      throw toGitHubApiError(
        error,
        'Could not load issues for this repository.',
      );
    }
  }

  private async probeCapabilities(
    accessToken: string,
    owner: string,
    name: string,
  ): Promise<GitHubRepositoryCapabilities> {
    const [issueTypes, issueFields, issueStatuses] = await Promise.all([
      this.captureCapability(
        'Could not read issue types for this repository.',
        () => this.loadIssueTypes(accessToken, owner, name),
      ),
      this.captureCapability(
        'Could not read issue fields for this repository.',
        () => this.loadIssueFields(accessToken, owner, name),
      ),
      this.captureCapability(
        'Could not read issue statuses for this repository.',
        () => this.loadIssueStatuses(accessToken, owner, name),
      ),
    ]);

    return { issueTypes, issueFields, issueStatuses };
  }

  private async captureCapability<T>(
    context: string,
    load: () => Promise<T[]>,
  ): Promise<GitHubCapabilityResult<T>> {
    try {
      return { status: 'available', items: await load() };
    } catch (error) {
      return {
        status: 'unavailable',
        message: toGitHubApiError(error, context).message,
      };
    }
  }

  private async loadIssueTypes(
    accessToken: string,
    owner: string,
    name: string,
  ): Promise<GitHubIssueType[]> {
    const data = await this.options.client.request(
      accessToken,
      'GET /repos/{owner}/{repo}/issue-types',
      { owner, repo: name },
    );

    return mapIssueTypes(data);
  }

  private async loadIssueFields(
    accessToken: string,
    owner: string,
    name: string,
  ): Promise<GitHubIssueField[]> {
    const data = await this.options.client.graphql(
      accessToken,
      ISSUE_FIELDS_QUERY,
      { owner, name },
      { 'graphql-features': 'issue_fields, repo_issue_fields' },
    );

    return mapIssueFields(data);
  }

  private async loadIssueStatuses(
    accessToken: string,
    owner: string,
    name: string,
  ): Promise<GitHubIssueStatus[]> {
    const data = await this.options.client.request(
      accessToken,
      'GET /repos/{owner}/{repo}/planning-statuses',
      { owner, repo: name },
    );

    return mapIssueStatuses(data);
  }
}
