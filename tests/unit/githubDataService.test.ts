import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { SqliteTaskCache } from '../../src/main/cache/taskCache';
import { GitHubApiError } from '../../src/main/github/apiError';
import { GitHubDataService } from '../../src/main/github/githubDataService';
import type { GitHubRepositoryGateway } from '../../src/main/github/repositoryGateway';
import type {
  GitHubComment,
  GitHubIssue,
  GitHubRepository,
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

const UPDATED_DESCRIPTION = 'The updated description.';
const UPDATED_ISSUE: GitHubIssue = {
  ...ISSUE,
  body: UPDATED_DESCRIPTION,
};
const UPDATED_OVERVIEW: GitHubRepositoryOverview = {
  ...OVERVIEW,
  issues: [UPDATED_ISSUE],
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
    gateway.listComments.mockResolvedValue(COMMENTS);

    await expect(service.listRepositories()).resolves.toEqual({
      status: 'ok',
      data: [REPOSITORY],
      source: 'live',
    });
    await expect(service.loadRepository('octo', 'repo')).resolves.toEqual({
      status: 'ok',
      data: OVERVIEW,
      source: 'live',
    });
    await expect(service.listComments('octo', 'repo', 42)).resolves.toEqual({
      status: 'ok',
      data: TASK_COMMENTS,
      source: 'live',
    });

    expect(cache.readRepositories()).toEqual([REPOSITORY]);
    expect(cache.readRepositoryOverview('octo', 'repo')).toEqual(OVERVIEW);
    expect(cache.readComments('octo', 'repo', 42)).toEqual(TASK_COMMENTS);
  });

  it('falls back to cached data after a network failure', async () => {
    gateway.listRepositories.mockResolvedValue([REPOSITORY]);
    gateway.loadRepository.mockResolvedValue(OVERVIEW);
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
      data: OVERVIEW,
      source: 'cache',
    });
    await expect(service.listComments('octo', 'repo', 42)).resolves.toEqual({
      status: 'ok',
      data: TASK_COMMENTS,
      source: 'cache',
    });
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
});
