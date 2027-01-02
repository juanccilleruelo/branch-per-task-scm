import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { SqliteTaskCache } from '../../src/main/cache/taskCache';
import { GitHubApiError } from '../../src/main/github/apiError';
import { GitHubDataService } from '../../src/main/github/githubDataService';
import type { GitHubRepositoryGateway } from '../../src/main/github/repositoryGateway';
import type {
  GitHubComment,
  GitHubIssue,
  GitHubIssueField,
  GitHubIssueStatus,
  GitHubIssueType,
  GitHubRepository,
  GitHubRepositoryCapabilities,
  GitHubRepositoryOverview,
  GitHubTaskComment,
} from '../../src/shared/githubRepository';
import { formatTaskCommentBody } from '../../src/shared/taskContentMarkers';

const REPOSITORY: GitHubRepository = {
  id: 10,
  owner: 'octo',
  name: 'repo',
  fullName: 'octo/repo',
  isPrivate: false,
  hasIssues: true,
  htmlUrl: 'https://github.com/octo/repo',
  defaultBranch: 'main',
  updatedAt: '2026-12-27T10:00:00.000Z',
};

const ISSUE: GitHubIssue = {
  id: 1001,
  number: 42,
  title: 'Fix the thing',
  state: 'open',
  stateReason: null,
  status: { id: 2, name: 'In progress', category: 'started' },
  issueType: {
    id: 1,
    nodeId: 'IT_1',
    name: 'Task',
    description: null,
    color: null,
    isEnabled: true,
  },
  authorLogin: 'alice',
  body: 'The description.',
  commentsCount: 1,
  fieldValues: [],
  createdAt: '2026-12-26T10:00:00.000Z',
  updatedAt: '2026-12-27T10:00:00.000Z',
  htmlUrl: 'https://github.com/octo/repo/issues/42',
};

const OVERVIEW: GitHubRepositoryOverview = {
  capabilities: {
    issueTypes: { status: 'available', items: [] },
    issueFields: { status: 'available', items: [] },
    issueStatuses: { status: 'available', items: [] },
  },
  issues: [ISSUE],
};

const COMMENTS: GitHubComment[] = [
  {
    id: 2001,
    authorLogin: 'alice',
    body: 'A comment.',
    createdAt: '2026-12-27T10:01:00.000Z',
    updatedAt: '2026-12-27T10:01:00.000Z',
    htmlUrl: 'https://github.com/octo/repo/issues/42#issuecomment-2001',
  },
];

const TASK_COMMENTS: GitHubTaskComment[] = [
  {
    ...COMMENTS[0],
    isCanonical: false,
    kind: 'comment',
    markerStatus: 'none',
  },
];

const TASK_TYPE: GitHubIssueType = {
  id: 1,
  nodeId: 'IT_1',
  name: 'Task',
  description: null,
  color: null,
  isEnabled: true,
};

const STATUS_BACKLOG: GitHubIssueStatus = {
  id: 2,
  name: 'Backlog',
  category: 'backlog',
};
const STATUS_IN_PROGRESS: GitHubIssueStatus = {
  id: 4,
  name: 'In progress',
  category: 'started',
};
const STATUS_DONE: GitHubIssueStatus = {
  id: 5,
  name: 'Done',
  category: 'completed',
};
const STATUS_NOT_PLANNED: GitHubIssueStatus = {
  id: 6,
  name: 'Not planned',
  category: 'not_planned',
};
const STATUS_DUPLICATE: GitHubIssueStatus = {
  id: 7,
  name: 'Duplicate',
  category: 'duplicate',
};

const EFFORT_FIELD: GitHubIssueField = {
  nodeId: 'IFSS_EFFORT',
  databaseId: 7,
  name: 'Effort',
  description: null,
  dataType: 'single_select',
  visibility: 'all',
  options: [
    {
      id: 'EFFORT_MEDIUM',
      name: 'Medium',
      description: null,
      color: 'yellow',
      priority: 2,
    },
    {
      id: 'EFFORT_LOW',
      name: 'Low',
      description: null,
      color: 'green',
      priority: 3,
    },
  ],
};

const PRIORITY_FIELD: GitHubIssueField = {
  nodeId: 'IFSS_PRIORITY',
  databaseId: 8,
  name: 'Priority',
  description: null,
  dataType: 'single_select',
  visibility: 'all',
  options: [
    {
      id: 'PRIORITY_HIGH',
      name: 'High',
      description: null,
      color: 'red',
      priority: 1,
    },
    {
      id: 'PRIORITY_LOW',
      name: 'Low',
      description: null,
      color: 'gray',
      priority: 2,
    },
  ],
};

const RICH_CAPABILITIES: GitHubRepositoryCapabilities = {
  issueTypes: { status: 'available', items: [TASK_TYPE] },
  issueFields: {
    status: 'available',
    items: [EFFORT_FIELD, PRIORITY_FIELD],
  },
  issueStatuses: {
    status: 'available',
    items: [
      STATUS_BACKLOG,
      STATUS_IN_PROGRESS,
      STATUS_DONE,
      STATUS_NOT_PLANNED,
      STATUS_DUPLICATE,
    ],
  },
};

const RICH_ISSUE: GitHubIssue = {
  ...ISSUE,
  status: STATUS_BACKLOG,
  issueType: TASK_TYPE,
  commentsCount: 0,
  fieldValues: [
    {
      fieldId: 7,
      fieldName: 'Effort',
      dataType: 'single_select',
      displayValue: 'Medium',
    },
    {
      fieldId: 8,
      fieldName: 'Priority',
      dataType: 'single_select',
      displayValue: 'High',
    },
  ],
};

const RICH_OVERVIEW: GitHubRepositoryOverview = {
  capabilities: RICH_CAPABILITIES,
  issues: [RICH_ISSUE],
};

const DUPLICATE_TARGET: GitHubIssue = {
  ...RICH_ISSUE,
  id: 1002,
  number: 43,
  title: 'Existing Task',
  fieldValues: [],
};

function rawComment(id: number, body: string): GitHubComment {
  return {
    id,
    authorLogin: 'alice',
    body,
    createdAt: '2026-12-28T10:00:00.000Z',
    updatedAt: '2026-12-28T10:00:00.000Z',
    htmlUrl: `https://github.com/octo/repo/issues/42#issuecomment-${id}`,
  };
}

const READY_COMMENTS: GitHubComment[] = [
  rawComment(
    3001,
    formatTaskCommentBody('implementation', 'Implementation notes.'),
  ),
  rawComment(
    3002,
    formatTaskCommentBody('integration_tests', 'Integration notes.'),
  ),
];

const UPDATED_DESCRIPTION = 'The updated description.';
const UPDATED_ISSUE: GitHubIssue = {
  ...ISSUE,
  body: UPDATED_DESCRIPTION,
};
const UPDATED_OVERVIEW: GitHubRepositoryOverview = {
  ...OVERVIEW,
  issues: [UPDATED_ISSUE],
};

const NORMALIZED_ISSUE: GitHubIssue = {
  ...ISSUE,
  title: '#0042 · Fix the thing',
};
const NORMALIZED_OVERVIEW: GitHubRepositoryOverview = {
  ...OVERVIEW,
  issues: [NORMALIZED_ISSUE],
};

const NEW_COMMENT_CONTENT = 'Implementation notes.';
const NEW_COMMENT: GitHubComment = {
  id: 2002,
  authorLogin: 'bob',
  body: formatTaskCommentBody('implementation', NEW_COMMENT_CONTENT),
  createdAt: '2026-12-27T10:02:00.000Z',
  updatedAt: '2026-12-27T10:02:00.000Z',
  htmlUrl: 'https://github.com/octo/repo/issues/42#issuecomment-2002',
};

const NEW_TASK_COMMENT: GitHubTaskComment = {
  ...NEW_COMMENT,
  isCanonical: true,
  kind: 'implementation',
  markerStatus: 'valid',
};

function networkError(): GitHubApiError {
  return new GitHubApiError(
    'network',
    'Could not reach GitHub. Check your network connection and try again.',
  );
}

function createGateway() {
  return {
    listRepositories: vi.fn<GitHubRepositoryGateway['listRepositories']>(),
    loadRepository: vi.fn<GitHubRepositoryGateway['loadRepository']>(),
    listComments: vi.fn<GitHubRepositoryGateway['listComments']>(),
    updateIssueBody: vi.fn<GitHubRepositoryGateway['updateIssueBody']>(),
    createComment: vi.fn<GitHubRepositoryGateway['createComment']>(),
    updateComment: vi.fn<GitHubRepositoryGateway['updateComment']>(),
    createIssue: vi.fn<GitHubRepositoryGateway['createIssue']>(),
    updateIssueMetadata:
      vi.fn<GitHubRepositoryGateway['updateIssueMetadata']>(),
    updateIssueTitle: vi.fn<GitHubRepositoryGateway['updateIssueTitle']>(),
  };
}

describe('GitHub data service', () => {
  let cache: SqliteTaskCache;
  let gateway: ReturnType<typeof createGateway>;
  let service: GitHubDataService;

  beforeEach(() => {
    cache = new SqliteTaskCache(':memory:');
    cache.initialize();
    gateway = createGateway();
    service = new GitHubDataService({ cache, gateway });
  });

  afterEach(() => {
    cache.close();
  });

  it('returns live data and fills the local cache', async () => {
    gateway.listRepositories.mockResolvedValue([REPOSITORY]);
    gateway.loadRepository.mockResolvedValue(OVERVIEW);
    gateway.updateIssueTitle.mockResolvedValue(NORMALIZED_ISSUE);
    gateway.listComments.mockResolvedValue(COMMENTS);

    await expect(service.listRepositories()).resolves.toEqual({
      status: 'ok',
      data: [REPOSITORY],
      source: 'live',
    });
    await expect(service.loadRepository('octo', 'repo')).resolves.toEqual({
      status: 'ok',
      data: NORMALIZED_OVERVIEW,
      source: 'live',
    });
    await expect(service.listComments('octo', 'repo', 42)).resolves.toEqual({
      status: 'ok',
      data: TASK_COMMENTS,
      source: 'live',
    });

    expect(cache.readRepositories()).toEqual([REPOSITORY]);
    expect(cache.readRepositoryOverview('octo', 'repo')).toEqual(
      NORMALIZED_OVERVIEW,
    );
    expect(cache.readComments('octo', 'repo', 42)).toEqual(TASK_COMMENTS);
    expect(gateway.updateIssueTitle).toHaveBeenCalledWith(
      'octo',
      'repo',
      42,
      '#0042 · Fix the thing',
    );
  });

  it('falls back to cached data after a network failure', async () => {
    gateway.listRepositories.mockResolvedValue([REPOSITORY]);
    gateway.loadRepository.mockResolvedValue(OVERVIEW);
    gateway.updateIssueTitle.mockResolvedValue(NORMALIZED_ISSUE);
    gateway.listComments.mockResolvedValue(COMMENTS);
    await service.listRepositories();
    await service.loadRepository('octo', 'repo');
    await service.listComments('octo', 'repo', 42);

    gateway.listRepositories.mockRejectedValue(networkError());
    gateway.loadRepository.mockRejectedValue(networkError());
    gateway.listComments.mockRejectedValue(networkError());

    await expect(service.listRepositories()).resolves.toEqual({
      status: 'ok',
      data: [REPOSITORY],
      source: 'cache',
    });
    await expect(service.loadRepository('octo', 'repo')).resolves.toEqual({
      status: 'ok',
      data: NORMALIZED_OVERVIEW,
      source: 'cache',
    });
    await expect(service.listComments('octo', 'repo', 42)).resolves.toEqual({
      status: 'ok',
      data: TASK_COMMENTS,
      source: 'cache',
    });
  });

  it('normalizes Task titles on load and leaves correctly formatted titles alone', async () => {
    const alreadyFormatted: GitHubIssue = {
      ...RICH_ISSUE,
      id: 1002,
      number: 43,
      title: '#0043 · Already formatted',
    };
    const needsPrefix: GitHubIssue = {
      ...RICH_ISSUE,
      id: 1003,
      number: 44,
      title: 'Needs a prefix',
    };
    const loadedOverview: GitHubRepositoryOverview = {
      capabilities: RICH_CAPABILITIES,
      issues: [RICH_ISSUE, alreadyFormatted, needsPrefix],
    };
    cache.writeRepositories([REPOSITORY]);
    gateway.loadRepository.mockResolvedValue(loadedOverview);
    gateway.updateIssueTitle.mockImplementation(
      async (_owner, _name, issueNumber, title) => {
        const issue = loadedOverview.issues.find(
          (candidate) => candidate.number === issueNumber,
        );
        if (!issue) {
          throw new Error('Missing test issue.');
        }

        return { ...issue, title };
      },
    );

    const result = await service.loadRepository('octo', 'repo');

    expect(gateway.updateIssueTitle).toHaveBeenCalledTimes(2);
    expect(gateway.updateIssueTitle).toHaveBeenCalledWith(
      'octo',
      'repo',
      42,
      '#0042 · Fix the thing',
    );
    expect(gateway.updateIssueTitle).toHaveBeenCalledWith(
      'octo',
      'repo',
      44,
      '#0044 · Needs a prefix',
    );
    if (result.status !== 'ok') {
      throw new Error('Expected a live repository overview.');
    }

    expect(
      result.data.issues.map((issue) => ({
        number: issue.number,
        title: issue.title,
      })),
    ).toEqual([
      { number: 42, title: '#0042 · Fix the thing' },
      { number: 43, title: '#0043 · Already formatted' },
      { number: 44, title: '#0044 · Needs a prefix' },
    ]);
    expect(
      cache
        .readRepositoryOverview('octo', 'repo')
        ?.issues.map((issue) => ({
          number: issue.number,
          title: issue.title,
        }))
        .sort((left, right) => left.number - right.number),
    ).toEqual([
      { number: 42, title: '#0042 · Fix the thing' },
      { number: 43, title: '#0043 · Already formatted' },
      { number: 44, title: '#0044 · Needs a prefix' },
    ]);
  });

  it('does not hide non-network errors behind the cache', async () => {
    gateway.listRepositories.mockResolvedValue([REPOSITORY]);
    await service.listRepositories();
    gateway.listRepositories.mockRejectedValue(
      new GitHubApiError(
        'unauthorized',
        'GitHub rejected the saved session. Sign out and sign in again.',
      ),
    );

    await expect(service.listRepositories()).resolves.toEqual({
      status: 'error',
      error: 'GitHub rejected the saved session. Sign out and sign in again.',
    });
  });

  it('returns an error when the network fails and no cache exists', async () => {
    gateway.listRepositories.mockRejectedValue(networkError());
    gateway.loadRepository.mockRejectedValue(networkError());
    gateway.listComments.mockRejectedValue(networkError());

    await expect(service.listRepositories()).resolves.toEqual({
      status: 'error',
      error:
        'Could not reach GitHub. Check your network connection and try again.',
    });
    await expect(service.loadRepository('octo', 'repo')).resolves.toEqual({
      status: 'error',
      error:
        'Could not reach GitHub. Check your network connection and try again.',
    });
    await expect(service.listComments('octo', 'repo', 42)).resolves.toEqual({
      status: 'error',
      error:
        'Could not reach GitHub. Check your network connection and try again.',
    });
  });

  it('keeps live data available when a cache write fails', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    cache.writeRepositories = () => {
      throw new Error('Disk is full.');
    };
    gateway.listRepositories.mockResolvedValue([REPOSITORY]);

    await expect(service.listRepositories()).resolves.toEqual({
      status: 'ok',
      data: [REPOSITORY],
      source: 'live',
    });
    expect(errorSpy).toHaveBeenCalledWith(
      'Could not cache the repository list.',
      expect.any(Error),
    );
    errorSpy.mockRestore();
  });

  it('saves and refreshes the issue description', async () => {
    cache.writeRepositories([REPOSITORY]);
    cache.writeRepositoryOverview('octo', 'repo', OVERVIEW);
    gateway.updateIssueBody.mockResolvedValue(undefined);
    gateway.loadRepository.mockResolvedValue(UPDATED_OVERVIEW);

    await expect(
      service.saveIssueDescription('octo', 'repo', 42, UPDATED_DESCRIPTION),
    ).resolves.toEqual({
      status: 'ok',
      data: UPDATED_OVERVIEW,
      source: 'live',
    });
    expect(gateway.updateIssueBody).toHaveBeenCalledWith(
      'octo',
      'repo',
      42,
      UPDATED_DESCRIPTION,
    );
    expect(cache.readRepositoryOverview('octo', 'repo')?.issues[0]?.body).toBe(
      UPDATED_DESCRIPTION,
    );
  });

  it('formats, creates, caches, and classifies a typed comment', async () => {
    cache.writeRepositories([REPOSITORY]);
    cache.writeRepositoryOverview('octo', 'repo', OVERVIEW);
    gateway.createComment.mockResolvedValue(undefined);
    gateway.listComments.mockResolvedValue([NEW_COMMENT]);

    await expect(
      service.saveTaskComment(
        'octo',
        'repo',
        42,
        null,
        'implementation',
        NEW_COMMENT_CONTENT,
      ),
    ).resolves.toEqual({
      status: 'ok',
      data: [NEW_TASK_COMMENT],
      source: 'live',
    });
    expect(gateway.createComment).toHaveBeenCalledWith(
      'octo',
      'repo',
      42,
      formatTaskCommentBody('implementation', NEW_COMMENT_CONTENT),
    );
    expect(cache.readComments('octo', 'repo', 42)).toEqual([NEW_TASK_COMMENT]);
  });

  it('updates an existing comment through the GitHub API', async () => {
    cache.writeRepositories([REPOSITORY]);
    cache.writeRepositoryOverview('octo', 'repo', OVERVIEW);
    gateway.updateComment.mockResolvedValue(undefined);
    gateway.listComments.mockResolvedValue([NEW_COMMENT]);

    await expect(
      service.saveTaskComment(
        'octo',
        'repo',
        42,
        2001,
        'implementation',
        NEW_COMMENT_CONTENT,
      ),
    ).resolves.toEqual({
      status: 'ok',
      data: [NEW_TASK_COMMENT],
      source: 'live',
    });
    expect(gateway.updateComment).toHaveBeenCalledWith(
      'octo',
      'repo',
      2001,
      formatTaskCommentBody('implementation', NEW_COMMENT_CONTENT),
    );
  });

  it('does not fall back to the cache when a write fails', async () => {
    cache.writeRepositories([REPOSITORY]);
    cache.writeRepositoryOverview('octo', 'repo', OVERVIEW);
    gateway.updateIssueBody.mockRejectedValue(networkError());

    await expect(
      service.saveIssueDescription('octo', 'repo', 42, UPDATED_DESCRIPTION),
    ).resolves.toEqual({
      status: 'error',
      error:
        'Could not reach GitHub. Check your network connection and try again.',
    });
    expect(gateway.loadRepository).not.toHaveBeenCalled();
  });

  it('creates a Task and merges it into the live overview and cache', async () => {
    const createdIssue: GitHubIssue = {
      ...RICH_ISSUE,
      id: 1003,
      number: 44,
      title: 'New Task',
      body: 'New body.',
      commentsCount: 0,
      updatedAt: '2026-12-28T11:00:00.000Z',
      htmlUrl: 'https://github.com/octo/repo/issues/44',
    };
    const titledCreatedIssue: GitHubIssue = {
      ...createdIssue,
      title: '#0044 · New Task',
    };
    cache.writeRepositories([REPOSITORY]);
    cache.writeRepositoryOverview('octo', 'repo', RICH_OVERVIEW);
    gateway.loadRepository.mockResolvedValue(RICH_OVERVIEW);
    gateway.createIssue.mockResolvedValue(createdIssue);
    gateway.updateIssueTitle.mockResolvedValue(titledCreatedIssue);

    await expect(
      service.createTask('octo', 'repo', {
        description: 'New body.',
        effort: 'Medium',
        priority: 'High',
        status: 'Backlog',
        title: 'New Task',
        type: 'Task',
      }),
    ).resolves.toEqual({
      status: 'ok',
      data: {
        issueNumber: 44,
        overview: {
          capabilities: RICH_CAPABILITIES,
          issues: [titledCreatedIssue, RICH_ISSUE],
        },
      },
      source: 'live',
    });
    expect(gateway.createIssue).toHaveBeenCalledWith('octo', 'repo', {
      body: 'New body.',
      issueFieldValues: [
        { fieldId: 7, value: 'Medium' },
        { fieldId: 8, value: 'High' },
      ],
      status: 'Backlog',
      title: 'New Task',
      type: 'Task',
    });
    expect(gateway.updateIssueTitle).toHaveBeenCalledWith(
      'octo',
      'repo',
      44,
      '#0044 · New Task',
    );
    expect(cache.readRepositoryOverview('octo', 'repo')?.issues).toEqual([
      titledCreatedIssue,
      RICH_ISSUE,
    ]);
  });

  it('refuses to create a Task with a closing status or invalid metadata', async () => {
    gateway.loadRepository.mockResolvedValue(RICH_OVERVIEW);
    const input = {
      description: 'New body.',
      effort: 'Medium',
      priority: 'High',
      status: 'Backlog',
      title: 'New Task',
      type: 'Task',
    };

    await expect(
      service.createTask('octo', 'repo', { ...input, status: 'Done' }),
    ).resolves.toEqual({
      status: 'error',
      error: 'A new Task must start in an open status.',
    });
    await expect(
      service.createTask('octo', 'repo', { ...input, priority: 'Urgent' }),
    ).resolves.toEqual({
      status: 'error',
      error:
        'Select a valid Priority value from the GitHub issue fields for this repository.',
    });
    await expect(
      service.createTask('octo', 'repo', { ...input, effort: 'Extreme' }),
    ).resolves.toEqual({
      status: 'error',
      error:
        'Select a valid Effort value from the GitHub issue fields for this repository.',
    });
    await expect(
      service.createTask('octo', 'repo', { ...input, type: 'Unknown' }),
    ).resolves.toEqual({
      status: 'error',
      error: 'Select an issue type that is available in this repository.',
    });
    await expect(
      service.createTask('octo', 'repo', { ...input, title: '   ' }),
    ).resolves.toEqual({
      status: 'error',
      error: 'A Task title is required.',
    });
    expect(gateway.createIssue).not.toHaveBeenCalled();
  });

  it('does not add a Task to the cache when GitHub creation fails', async () => {
    cache.writeRepositories([REPOSITORY]);
    cache.writeRepositoryOverview('octo', 'repo', RICH_OVERVIEW);
    gateway.loadRepository.mockResolvedValue(RICH_OVERVIEW);
    gateway.createIssue.mockRejectedValue(networkError());

    await expect(
      service.createTask('octo', 'repo', {
        description: 'New body.',
        effort: 'Medium',
        priority: 'High',
        status: 'Backlog',
        title: 'New Task',
        type: 'Task',
      }),
    ).resolves.toEqual({
      status: 'error',
      error:
        'Could not reach GitHub. Check your network connection and try again.',
    });
    expect(gateway.createIssue).toHaveBeenCalledTimes(1);
    expect(cache.readRepositoryOverview('octo', 'repo')).toEqual(RICH_OVERVIEW);
  });

  it('refuses metadata writes when native GitHub definitions are unavailable', async () => {
    gateway.loadRepository.mockResolvedValue({
      ...RICH_OVERVIEW,
      capabilities: {
        ...RICH_CAPABILITIES,
        issueStatuses: {
          status: 'unavailable',
          message: 'Issue statuses are unavailable.',
        },
      },
    });

    await expect(
      service.createTask('octo', 'repo', {
        description: 'New body.',
        effort: 'Medium',
        priority: 'High',
        status: 'Backlog',
        title: 'New Task',
        type: 'Task',
      }),
    ).resolves.toEqual({
      status: 'error',
      error: 'Issue statuses are unavailable.',
    });
    await expect(
      service.saveTaskMetadata('octo', 'repo', 42, {
        effort: 'Medium',
        priority: 'High',
        status: 'Backlog',
        title: 'Fix the thing',
        type: 'Task',
      }),
    ).resolves.toEqual({
      status: 'error',
      error: 'Issue statuses are unavailable.',
    });
    expect(gateway.createIssue).not.toHaveBeenCalled();
    expect(gateway.updateIssueMetadata).not.toHaveBeenCalled();
  });

  it('updates Task metadata and status through GitHub and refreshes the overview', async () => {
    const updatedIssue: GitHubIssue = {
      ...RICH_ISSUE,
      title: '#0042 · Updated Task',
      status: STATUS_IN_PROGRESS,
      fieldValues: [
        {
          fieldId: 7,
          fieldName: 'Effort',
          dataType: 'single_select',
          displayValue: 'Low',
        },
        {
          fieldId: 8,
          fieldName: 'Priority',
          dataType: 'single_select',
          displayValue: 'High',
        },
      ],
      updatedAt: '2026-12-28T11:00:00.000Z',
    };
    cache.writeRepositories([REPOSITORY]);
    cache.writeRepositoryOverview('octo', 'repo', RICH_OVERVIEW);
    gateway.loadRepository.mockResolvedValue(RICH_OVERVIEW);
    gateway.updateIssueMetadata.mockResolvedValue(updatedIssue);

    await expect(
      service.saveTaskMetadata('octo', 'repo', 42, {
        effort: 'Low',
        priority: 'High',
        status: 'In progress',
        title: 'Updated Task',
        type: 'Task',
      }),
    ).resolves.toEqual({
      status: 'ok',
      data: {
        capabilities: RICH_CAPABILITIES,
        issues: [updatedIssue],
      },
      source: 'live',
    });
    expect(gateway.updateIssueMetadata).toHaveBeenCalledWith(
      'octo',
      'repo',
      42,
      {
        issueFieldValues: [
          { fieldId: 7, value: 'Low' },
          { fieldId: 8, value: 'High' },
        ],
        status: 'In progress',
        title: '#0042 · Updated Task',
        type: 'Task',
      },
    );
    expect(cache.readRepositoryOverview('octo', 'repo')?.issues).toEqual([
      updatedIssue,
    ]);
  });

  it('blocks moving an open Task to a closing status until required blocks exist', async () => {
    cache.writeRepositories([REPOSITORY]);
    cache.writeRepositoryOverview('octo', 'repo', RICH_OVERVIEW);
    gateway.loadRepository.mockResolvedValue(RICH_OVERVIEW);
    gateway.listComments.mockResolvedValue([]);

    await expect(
      service.saveTaskMetadata('octo', 'repo', 42, {
        effort: 'Medium',
        priority: 'High',
        status: 'Done',
        title: 'Fix the thing',
        type: 'Task',
      }),
    ).resolves.toEqual({
      status: 'error',
      error:
        'This Task cannot be closed yet. Missing required blocks: Implementation, Integration Tests.',
    });
    expect(gateway.listComments).toHaveBeenCalledWith('octo', 'repo', 42);
    expect(gateway.updateIssueMetadata).not.toHaveBeenCalled();
    expect(cache.readRepositoryOverview('octo', 'repo')).toEqual(RICH_OVERVIEW);
  });

  it('moves an open Task to a closing status when required blocks are present', async () => {
    const closedIssue: GitHubIssue = {
      ...RICH_ISSUE,
      state: 'closed',
      stateReason: 'not_planned',
      status: STATUS_NOT_PLANNED,
      title: '#0042 · Fix the thing',
      updatedAt: '2026-12-28T11:00:00.000Z',
    };
    cache.writeRepositories([REPOSITORY]);
    cache.writeRepositoryOverview('octo', 'repo', RICH_OVERVIEW);
    gateway.loadRepository.mockResolvedValue(RICH_OVERVIEW);
    gateway.listComments.mockResolvedValue(READY_COMMENTS);
    gateway.updateIssueMetadata.mockResolvedValue(closedIssue);

    await expect(
      service.saveTaskMetadata('octo', 'repo', 42, {
        effort: 'Medium',
        priority: 'High',
        status: 'Not planned',
        title: 'Fix the thing',
        type: 'Task',
      }),
    ).resolves.toEqual({
      status: 'ok',
      data: {
        capabilities: RICH_CAPABILITIES,
        issues: [closedIssue],
      },
      source: 'live',
    });
    expect(gateway.updateIssueMetadata).toHaveBeenCalledWith(
      'octo',
      'repo',
      42,
      {
        issueFieldValues: [
          { fieldId: 7, value: 'Medium' },
          { fieldId: 8, value: 'High' },
        ],
        status: 'Not planned',
        title: '#0042 · Fix the thing',
        type: 'Task',
      },
    );
    expect(cache.readComments('octo', 'repo', 42)).toHaveLength(2);
  });

  it('requires a duplicate target when changing a Task to Duplicate', async () => {
    const duplicateIssue: GitHubIssue = {
      ...RICH_ISSUE,
      state: 'closed',
      stateReason: 'duplicate',
      status: STATUS_DUPLICATE,
      title: '#0042 · Fix the thing',
      updatedAt: '2026-12-28T11:00:00.000Z',
    };
    const overviewWithTarget: GitHubRepositoryOverview = {
      ...RICH_OVERVIEW,
      issues: [RICH_ISSUE, DUPLICATE_TARGET],
    };
    cache.writeRepositories([REPOSITORY]);
    cache.writeRepositoryOverview('octo', 'repo', overviewWithTarget);
    gateway.loadRepository.mockResolvedValue(overviewWithTarget);
    gateway.listComments.mockResolvedValue(READY_COMMENTS);
    gateway.updateIssueMetadata.mockResolvedValue(duplicateIssue);
    const input = {
      effort: 'Medium',
      priority: 'High',
      status: 'Duplicate',
      title: 'Fix the thing',
      type: 'Task',
    };

    await expect(
      service.saveTaskMetadata('octo', 'repo', 42, input),
    ).resolves.toEqual({
      status: 'error',
      error:
        'Select the duplicate Task before changing the status to Duplicate.',
    });
    expect(gateway.updateIssueMetadata).not.toHaveBeenCalled();

    await expect(
      service.saveTaskMetadata('octo', 'repo', 42, {
        ...input,
        duplicateIssueId: DUPLICATE_TARGET.id,
      }),
    ).resolves.toEqual({
      status: 'ok',
      data: {
        capabilities: RICH_CAPABILITIES,
        issues: [duplicateIssue, DUPLICATE_TARGET],
      },
      source: 'live',
    });
    expect(gateway.updateIssueMetadata).toHaveBeenCalledWith(
      'octo',
      'repo',
      42,
      {
        duplicateIssueId: DUPLICATE_TARGET.id,
        issueFieldValues: [
          { fieldId: 7, value: 'Medium' },
          { fieldId: 8, value: 'High' },
        ],
        status: 'Duplicate',
        title: '#0042 · Fix the thing',
        type: 'Task',
      },
    );
  });

  it('allows metadata edits on an already closed Task without a new closing check', async () => {
    const closedIssue: GitHubIssue = {
      ...RICH_ISSUE,
      state: 'closed',
      stateReason: 'completed',
      status: STATUS_DONE,
      body: '',
    };
    const renamedIssue: GitHubIssue = {
      ...closedIssue,
      title: '#0042 · Renamed closed Task',
    };
    cache.writeRepositories([REPOSITORY]);
    cache.writeRepositoryOverview('octo', 'repo', {
      ...RICH_OVERVIEW,
      issues: [closedIssue],
    });
    gateway.loadRepository.mockResolvedValue({
      ...RICH_OVERVIEW,
      issues: [closedIssue],
    });
    gateway.updateIssueMetadata.mockResolvedValue(renamedIssue);

    await expect(
      service.saveTaskMetadata('octo', 'repo', 42, {
        effort: 'Medium',
        priority: 'High',
        status: 'Done',
        title: 'Renamed closed Task',
        type: 'Task',
      }),
    ).resolves.toEqual({
      status: 'ok',
      data: {
        capabilities: RICH_CAPABILITIES,
        issues: [renamedIssue],
      },
      source: 'live',
    });
    expect(gateway.listComments).not.toHaveBeenCalled();
    expect(gateway.updateIssueMetadata).toHaveBeenCalledWith(
      'octo',
      'repo',
      42,
      {
        issueFieldValues: [
          { fieldId: 7, value: 'Medium' },
          { fieldId: 8, value: 'High' },
        ],
        title: '#0042 · Renamed closed Task',
        type: 'Task',
      },
    );
  });
});
