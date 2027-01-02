import { describe, expect, it, vi } from 'vitest';

import type { GitHubRequestClient } from '../../src/main/github/octokitRequestClient';
import { GitHubRepositoryGateway } from '../../src/main/github/repositoryGateway';

const REPOSITORY = {
  id: 10,
  name: 'repo',
  full_name: 'octo/repo',
  owner: { login: 'octo' },
  private: false,
  has_issues: true,
  html_url: 'https://github.com/octo/repo',
  default_branch: 'main',
  updated_at: '2026-12-27T10:00:00.000Z',
};

const ISSUE_TYPE = {
  id: 1,
  node_id: 'IT_1',
  name: 'Task',
  description: 'A unit of work',
  color: 'blue',
  is_enabled: true,
};

const ISSUE = {
  id: 1001,
  number: 42,
  title: 'Fix the thing',
  state: 'open',
  state_reason: null,
  status: { id: 2, name: 'In progress', category: 'started' },
  type: ISSUE_TYPE,
  user: { login: 'alice' },
  body: 'The description.',
  comments: 2,
  issue_field_values: [
    {
      issue_field_id: 7,
      issue_field_name: 'Priority',
      data_type: 'single_select',
      value: 'High',
      single_select_option: { id: 1, name: 'High', color: 'red' },
      multi_select_options: null,
    },
  ],
  created_at: '2026-12-26T10:00:00.000Z',
  updated_at: '2026-12-27T10:00:00.000Z',
  html_url: 'https://github.com/octo/repo/issues/42',
};

const ISSUE_FIELDS_RESPONSE = {
  repository: {
    issueFields: {
      nodes: [
        {
          __typename: 'IssueFieldSingleSelect',
          id: 'IFSS_7',
          fullDatabaseId: '7',
          name: 'Priority',
          description: 'Importance of the Task',
          dataType: 'single_select',
          visibility: 'all',
          options: [
            {
              id: 'OPT_HIGH',
              name: 'High',
              description: 'High priority',
              color: 'red',
              priority: 1,
            },
          ],
        },
        {
          __typename: 'IssueFieldText',
          id: 'IFT_8',
          fullDatabaseId: '8',
          name: 'Notes',
          description: null,
          dataType: 'text',
          visibility: 'restricted',
        },
      ],
    },
  },
};

const EXISTING_FIELD_VALUES = [
  {
    issue_field_id: 8,
    issue_field_name: 'Priority',
    node_id: 'IFV_8',
    data_type: 'single_select',
    value: 'High',
    single_select_option: { id: 1, name: 'High', color: 'red' },
    multi_select_options: null,
  },
  {
    issue_field_id: 7,
    issue_field_name: 'Effort',
    node_id: 'IFV_7',
    data_type: 'single_select',
    value: 'Medium',
    single_select_option: { id: 2, name: 'Medium', color: 'yellow' },
    multi_select_options: null,
  },
  {
    issue_field_id: 9,
    issue_field_name: 'Start date',
    node_id: 'IFV_9',
    data_type: 'date',
    value: '2026-12-30',
    single_select_option: null,
    multi_select_options: null,
  },
  {
    issue_field_id: 10,
    issue_field_name: 'Tags',
    node_id: 'IFV_10',
    data_type: 'multi_select',
    value: '',
    single_select_option: null,
    multi_select_options: [
      { id: 11, name: 'Backend', color: 'blue' },
      { id: 12, name: 'UI', color: 'green' },
    ],
  },
  {
    issue_field_id: 11,
    issue_field_name: 'Points',
    node_id: 'IFV_11',
    data_type: 'number',
    value: 5,
    single_select_option: null,
    multi_select_options: null,
  },
  {
    issue_field_id: 12,
    issue_field_name: 'Notes',
    node_id: 'IFV_12',
    data_type: 'text',
    value: 'Keep this note',
    single_select_option: null,
    multi_select_options: null,
  },
];

function createMetadataRequest(
  patchResponse: unknown,
  existingFieldValues: unknown[] = [],
) {
  return vi.fn(async (_token: string, route: string) => {
    if (
      route ===
      'GET /repos/{owner}/{repo}/issues/{issue_number}/issue-field-values'
    ) {
      return existingFieldValues;
    }

    if (route === 'PATCH /repos/{owner}/{repo}/issues/{issue_number}') {
      return patchResponse;
    }

    throw new Error(`Unexpected route: ${route}`);
  });
}

function createClient(
  request: GitHubRequestClient['request'],
  graphql: GitHubRequestClient['graphql'] = vi.fn(async () => ({})),
): GitHubRequestClient {
  return { request, graphql };
}

function httpError(status: number): Error {
  return Object.assign(new Error(`HTTP ${status}`), { status });
}

describe('GitHub repository gateway', () => {
  it('lists repositories and keeps only those with Issues enabled', async () => {
    const request = vi.fn(async () => [
      REPOSITORY,
      {
        ...REPOSITORY,
        id: 11,
        name: 'no-issues',
        full_name: 'octo/no-issues',
        has_issues: false,
      },
    ]);
    const client = createClient(request);
    const getAccessToken = vi.fn(async () => 'token');
    const gateway = new GitHubRepositoryGateway({
      getAccessToken,
      client,
    });

    const repositories = await gateway.listRepositories();

    expect(repositories).toHaveLength(1);
    expect(repositories[0]).toMatchObject({
      fullName: 'octo/repo',
      hasIssues: true,
    });
    expect(getAccessToken).toHaveBeenCalledTimes(1);
    expect(request).toHaveBeenCalledWith('token', 'GET /user/repos', {
      affiliation: 'owner,collaborator,organization_member',
      per_page: 100,
      sort: 'updated',
      direction: 'desc',
    });
  });

  it('loads issues and probes native issue types, fields, and statuses', async () => {
    const request = vi.fn(async (_token: string, route: string) => {
      switch (route) {
        case 'GET /repos/{owner}/{repo}/issues':
          return [
            ISSUE,
            {
              ...ISSUE,
              id: 1002,
              number: 43,
              pull_request: {},
            },
          ];
        case 'GET /repos/{owner}/{repo}/issue-types':
          return [ISSUE_TYPE];
        case 'GET /repos/{owner}/{repo}/planning-statuses':
          return [
            { id: 1, name: 'Backlog', category: 'backlog' },
            { id: 8, name: 'Done', category: 'done' },
          ];
        default:
          throw new Error(`Unexpected route: ${route}`);
      }
    });
    const graphql = vi.fn(async () => ISSUE_FIELDS_RESPONSE);
    const getAccessToken = vi.fn(async () => 'token');
    const gateway = new GitHubRepositoryGateway({
      getAccessToken,
      client: createClient(request, graphql),
    });

    const overview = await gateway.loadRepository('octo', 'repo');

    expect(getAccessToken).toHaveBeenCalledTimes(1);
    expect(overview.issues).toHaveLength(1);
    expect(overview.issues[0]).toMatchObject({
      number: 42,
      title: 'Fix the thing',
      status: { name: 'In progress' },
      issueType: { name: 'Task' },
      fieldValues: [
        {
          fieldId: 7,
          fieldName: 'Priority',
          displayValue: 'High',
        },
      ],
    });
    expect(overview.capabilities.issueTypes).toEqual({
      status: 'available',
      items: [
        {
          id: 1,
          nodeId: 'IT_1',
          name: 'Task',
          description: 'A unit of work',
          color: 'blue',
          isEnabled: true,
        },
      ],
    });
    expect(overview.capabilities.issueFields).toEqual({
      status: 'available',
      items: [
        {
          nodeId: 'IFSS_7',
          databaseId: 7,
          name: 'Priority',
          description: 'Importance of the Task',
          dataType: 'single_select',
          visibility: 'all',
          options: [
            {
              id: 'OPT_HIGH',
              name: 'High',
              description: 'High priority',
              color: 'red',
              priority: 1,
            },
          ],
        },
        {
          nodeId: 'IFT_8',
          databaseId: 8,
          name: 'Notes',
          description: null,
          dataType: 'text',
          visibility: 'restricted',
          options: [],
        },
      ],
    });
    expect(overview.capabilities.issueStatuses).toEqual({
      status: 'available',
      items: [
        { id: 1, name: 'Backlog', category: 'backlog' },
        { id: 8, name: 'Done', category: 'done' },
      ],
    });
    expect(request).toHaveBeenCalledWith(
      'token',
      'GET /repos/{owner}/{repo}/issues',
      {
        owner: 'octo',
        repo: 'repo',
        state: 'all',
        sort: 'updated',
        direction: 'desc',
        per_page: 100,
      },
    );
    expect(graphql).toHaveBeenCalledWith(
      'token',
      expect.stringContaining('issueFields'),
      { owner: 'octo', name: 'repo' },
      { 'graphql-features': 'issue_fields, repo_issue_fields' },
    );
  });

  it('reports unavailable probes without failing the issue list', async () => {
    const request = vi.fn(async (_token: string, route: string) => {
      if (route === 'GET /repos/{owner}/{repo}/issues') {
        return [ISSUE];
      }

      if (route === 'GET /repos/{owner}/{repo}/issue-types') {
        throw httpError(403);
      }

      if (route === 'GET /repos/{owner}/{repo}/planning-statuses') {
        throw httpError(404);
      }

      throw new Error(`Unexpected route: ${route}`);
    });
    const graphql = vi.fn(async () => {
      throw Object.assign(new Error('Field issueFields is unavailable'), {
        status: 403,
      });
    });
    const gateway = new GitHubRepositoryGateway({
      getAccessToken: vi.fn(async () => 'token'),
      client: createClient(request, graphql),
    });

    const overview = await gateway.loadRepository('octo', 'repo');

    expect(overview.issues).toHaveLength(1);
    expect(overview.capabilities.issueTypes.status).toBe('unavailable');
    expect(overview.capabilities.issueFields.status).toBe('unavailable');
    expect(overview.capabilities.issueStatuses.status).toBe('unavailable');
    if (overview.capabilities.issueFields.status === 'unavailable') {
      expect(overview.capabilities.issueFields.message).toContain(
        'Could not read issue fields for this repository.',
      );
      expect(overview.capabilities.issueFields.message).toContain(
        'GitHub denied the request.',
      );
    }
    if (overview.capabilities.issueStatuses.status === 'unavailable') {
      expect(overview.capabilities.issueStatuses.message).toContain(
        'Could not read issue statuses for this repository.',
      );
      expect(overview.capabilities.issueStatuses.message).toContain(
        'was not found',
      );
    }
  });

  it('loads and maps comments for an issue', async () => {
    const request = vi.fn(async () => [
      {
        id: 9001,
        body: 'First comment',
        user: { login: 'bob' },
        created_at: '2026-12-27T11:00:00.000Z',
        updated_at: '2026-12-27T11:05:00.000Z',
        html_url: 'https://github.com/octo/repo/issues/42#issuecomment-9001',
      },
    ]);
    const gateway = new GitHubRepositoryGateway({
      getAccessToken: vi.fn(async () => 'token'),
      client: createClient(request),
    });

    const comments = await gateway.listComments('octo', 'repo', 42);

    expect(comments).toEqual([
      {
        id: 9001,
        authorLogin: 'bob',
        body: 'First comment',
        createdAt: '2026-12-27T11:00:00.000Z',
        updatedAt: '2026-12-27T11:05:00.000Z',
        htmlUrl: 'https://github.com/octo/repo/issues/42#issuecomment-9001',
      },
    ]);
    expect(request).toHaveBeenCalledWith(
      'token',
      'GET /repos/{owner}/{repo}/issues/{issue_number}/comments',
      {
        owner: 'octo',
        repo: 'repo',
        issue_number: 42,
        per_page: 100,
      },
    );
  });

  it('updates the issue body through the GitHub API', async () => {
    const request = vi.fn(async () => ({}));
    const gateway = new GitHubRepositoryGateway({
      getAccessToken: vi.fn(async () => 'token'),
      client: createClient(request),
    });

    await gateway.updateIssueBody('octo', 'repo', 42, 'Updated body');

    expect(request).toHaveBeenCalledWith(
      'token',
      'PATCH /repos/{owner}/{repo}/issues/{issue_number}',
      {
        owner: 'octo',
        repo: 'repo',
        issue_number: 42,
        body: 'Updated body',
      },
    );
  });

  it('creates and updates comments through the GitHub API', async () => {
    const request = vi.fn(async () => ({}));
    const gateway = new GitHubRepositoryGateway({
      getAccessToken: vi.fn(async () => 'token'),
      client: createClient(request),
    });

    await gateway.createComment('octo', 'repo', 42, 'New comment');
    await gateway.updateComment('octo', 'repo', 9001, 'Updated comment');

    expect(request).toHaveBeenNthCalledWith(
      1,
      'token',
      'POST /repos/{owner}/{repo}/issues/{issue_number}/comments',
      {
        owner: 'octo',
        repo: 'repo',
        issue_number: 42,
        body: 'New comment',
      },
    );
    expect(request).toHaveBeenNthCalledWith(
      2,
      'token',
      'PATCH /repos/{owner}/{repo}/issues/comments/{comment_id}',
      {
        owner: 'octo',
        repo: 'repo',
        comment_id: 9001,
        body: 'Updated comment',
      },
    );
  });

  it('creates a Task with native type, status, and issue field values', async () => {
    const request = vi.fn(async () => ({
      ...ISSUE,
      id: 1002,
      number: 43,
      title: 'New Task',
      body: 'The new description.',
    }));
    const gateway = new GitHubRepositoryGateway({
      getAccessToken: vi.fn(async () => 'token'),
      client: createClient(request),
    });

    const issue = await gateway.createIssue('octo', 'repo', {
      body: 'The new description.',
      issueFieldValues: [
        { fieldId: 7, value: 'High' },
        { fieldId: 8, value: 'Medium' },
      ],
      status: 'Backlog',
      title: 'New Task',
      type: 'Task',
    });

    expect(issue.number).toBe(43);
    expect(issue.title).toBe('New Task');
    expect(request).toHaveBeenCalledWith(
      'token',
      'POST /repos/{owner}/{repo}/issues',
      {
        owner: 'octo',
        repo: 'repo',
        title: 'New Task',
        body: 'The new description.',
        type: 'Task',
        status: 'Backlog',
        issue_field_values: [
          { field_id: 7, value: 'High' },
          { field_id: 8, value: 'Medium' },
        ],
      },
    );
  });

  it('updates Task metadata while preserving other native field values', async () => {
    const patchResponse = {
      ...ISSUE,
      title: 'Updated Task',
      status: { id: 5, name: 'Done', category: 'completed' },
      state: 'closed',
      state_reason: 'completed',
    };
    const request = createMetadataRequest(patchResponse, EXISTING_FIELD_VALUES);
    const gateway = new GitHubRepositoryGateway({
      getAccessToken: vi.fn(async () => 'token'),
      client: createClient(request),
    });

    const issue = await gateway.updateIssueMetadata('octo', 'repo', 42, {
      duplicateIssueId: null,
      issueFieldValues: [
        { fieldId: 7, value: 'High' },
        { fieldId: 8, value: 'Low' },
      ],
      status: 'Done',
      title: 'Updated Task',
      type: 'Task',
    });

    expect(issue.title).toBe('Updated Task');
    expect(issue.status?.name).toBe('Done');
    expect(request).toHaveBeenCalledWith(
      'token',
      'GET /repos/{owner}/{repo}/issues/{issue_number}/issue-field-values',
      {
        owner: 'octo',
        repo: 'repo',
        issue_number: 42,
        per_page: 100,
      },
    );
    expect(request).toHaveBeenCalledWith(
      'token',
      'PATCH /repos/{owner}/{repo}/issues/{issue_number}',
      {
        owner: 'octo',
        repo: 'repo',
        issue_number: 42,
        title: 'Updated Task',
        type: 'Task',
        status: 'Done',
        issue_field_values: [
          { field_id: 7, value: 'High' },
          { field_id: 8, value: 'Low' },
          { field_id: 9, value: '2026-12-30' },
          { field_id: 10, value: ['Backend', 'UI'] },
          { field_id: 11, value: 5 },
          { field_id: 12, value: 'Keep this note' },
        ],
      },
    );
  });

  it('sends the duplicate target when marking a Task as Duplicate', async () => {
    const patchResponse = {
      ...ISSUE,
      status: { id: 7, name: 'Duplicate', category: 'duplicate' },
      state: 'closed',
      state_reason: 'duplicate',
    };
    const request = createMetadataRequest(patchResponse);
    const gateway = new GitHubRepositoryGateway({
      getAccessToken: vi.fn(async () => 'token'),
      client: createClient(request),
    });

    await gateway.updateIssueMetadata('octo', 'repo', 42, {
      duplicateIssueId: 1002,
      issueFieldValues: [{ fieldId: 7, value: 'High' }],
      status: 'Duplicate',
      title: 'Fix the thing',
      type: 'Task',
    });

    expect(request).toHaveBeenCalledWith(
      'token',
      'PATCH /repos/{owner}/{repo}/issues/{issue_number}',
      {
        owner: 'octo',
        repo: 'repo',
        issue_number: 42,
        title: 'Fix the thing',
        type: 'Task',
        status: 'Duplicate',
        duplicate_issue_id: 1002,
        issue_field_values: [{ field_id: 7, value: 'High' }],
      },
    );
  });

  it('updates only the issue title when applying the Task number prefix', async () => {
    const request = vi.fn(async () => ({
      ...ISSUE,
      title: '#0042 · Fix the thing',
    }));
    const gateway = new GitHubRepositoryGateway({
      getAccessToken: vi.fn(async () => 'token'),
      client: createClient(request),
    });

    const issue = await gateway.updateIssueTitle(
      'octo',
      'repo',
      42,
      '#0042 · Fix the thing',
    );

    expect(issue.title).toBe('#0042 · Fix the thing');
    expect(request).toHaveBeenCalledWith(
      'token',
      'PATCH /repos/{owner}/{repo}/issues/{issue_number}',
      {
        owner: 'octo',
        repo: 'repo',
        issue_number: 42,
        title: '#0042 · Fix the thing',
      },
    );
  });

  it('maps an HTTP 403 on the repository list to a clear error', async () => {
    const gateway = new GitHubRepositoryGateway({
      getAccessToken: vi.fn(async () => 'token'),
      client: createClient(
        vi.fn(async () => {
          throw httpError(403);
        }),
      ),
    });

    await expect(gateway.listRepositories()).rejects.toMatchObject({
      code: 'forbidden',
      message:
        'Could not load your GitHub repositories. GitHub denied the request. Check repository access and OAuth scopes.',
    });
  });
});
