import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { SqliteTaskCache } from '../../src/main/cache/taskCache';
import type {
  GitHubComment,
  GitHubIssue,
  GitHubIssueField,
  GitHubRepository,
  GitHubRepositoryOverview,
  GitHubTaskComment,
} from '../../src/shared/githubRepository';
import { TASK_COMMENT_MARKER_NOTICE } from '../../src/shared/taskContentMarkers';

const NOW = new Date('2027-01-01T12:00:00.000Z');
const MARKER = `<!-- bpt:comment {"schema":1,"kind":"implementation"}\n${TASK_COMMENT_MARKER_NOTICE} -->`;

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

const ISSUE_TYPE = {
  id: 1,
  nodeId: 'IT_1',
  name: 'Task',
  description: 'A unit of work',
  color: 'blue',
  isEnabled: true,
};

const ISSUE_STATUS = {
  id: 2,
  name: 'In progress',
  category: 'started',
};

const ISSUE_FIELD: GitHubIssueField = {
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
};

const ISSUE: GitHubIssue = {
  id: 1001,
  number: 42,
  title: 'Fix the thing',
  state: 'open',
  stateReason: null,
  status: ISSUE_STATUS,
  issueType: ISSUE_TYPE,
  authorLogin: 'alice',
  body: 'The description.',
  commentsCount: 3,
  fieldValues: [
    {
      fieldId: 7,
      fieldName: 'Priority',
      dataType: 'single_select',
      displayValue: 'High',
    },
    {
      fieldId: 8,
      fieldName: 'Effort',
      dataType: 'single_select',
      displayValue: 'M',
    },
  ],
  createdAt: '2026-12-26T10:00:00.000Z',
  updatedAt: '2026-12-27T10:00:00.000Z',
  htmlUrl: 'https://github.com/octo/repo/issues/42',
};

const OVERVIEW: GitHubRepositoryOverview = {
  capabilities: {
    issueTypes: { status: 'available', items: [ISSUE_TYPE] },
    issueFields: { status: 'available', items: [ISSUE_FIELD] },
    issueStatuses: { status: 'available', items: [ISSUE_STATUS] },
  },
  issues: [ISSUE],
};

const COMMENTS: GitHubComment[] = [
  {
    id: 2001,
    authorLogin: 'alice',
    body: 'A plain comment.',
    createdAt: '2026-12-27T10:01:00.000Z',
    updatedAt: '2026-12-27T10:01:00.000Z',
    htmlUrl: 'https://github.com/octo/repo/issues/42#issuecomment-2001',
  },
  {
    id: 2002,
    authorLogin: 'bob',
    body: `Implementation notes.\n\n${MARKER}`,
    createdAt: '2026-12-27T10:02:00.000Z',
    updatedAt: '2026-12-27T10:02:00.000Z',
    htmlUrl: 'https://github.com/octo/repo/issues/42#issuecomment-2002',
  },
  {
    id: 2003,
    authorLogin: 'carol',
    body: 'Unit tests.\n\n<!-- bpt:comment {"schema":1,"kind":"unit_tests"} -->',
    createdAt: '2026-12-27T10:03:00.000Z',
    updatedAt: '2026-12-27T10:03:00.000Z',
    htmlUrl: 'https://github.com/octo/repo/issues/42#issuecomment-2003',
  },
];

const TASK_COMMENTS: GitHubTaskComment[] = [
  {
    ...COMMENTS[0],
    isCanonical: false,
    kind: 'comment',
    markerStatus: 'none',
  },
  {
    ...COMMENTS[1],
    isCanonical: true,
    kind: 'implementation',
    markerStatus: 'valid',
  },
  {
    ...COMMENTS[2],
    isCanonical: true,
    kind: 'unit_tests',
    markerStatus: 'valid',
  },
];

describe('SQLite task cache', () => {
  let directory: string;
  let databasePath: string;
  let cache: SqliteTaskCache | null;

  beforeEach(() => {
    directory = mkdtempSync(path.join(tmpdir(), 'bpt-cache-'));
    databasePath = path.join(directory, 'bpt-cache.db');
    cache = null;
  });

  afterEach(() => {
    cache?.close();
    rmSync(directory, { recursive: true, force: true });
  });

  function openCache(): SqliteTaskCache {
    const next = new SqliteTaskCache(databasePath, { now: () => NOW });
    next.initialize();
    cache = next;
    return next;
  }

  function populate(next: SqliteTaskCache): void {
    next.writeRepositories([REPOSITORY]);
    next.writeRepositoryOverview('octo', 'repo', OVERVIEW);
    next.writeComments('octo', 'repo', 42, COMMENTS);
  }

  it('persists repositories, issues, metadata, and comments across restarts', () => {
    const first = openCache();
    populate(first);

    expect(first.readRepositories()).toEqual([REPOSITORY]);
    expect(first.readRepositoryOverview('octo', 'repo')).toEqual(OVERVIEW);
    expect(first.readComments('octo', 'repo', 42)).toEqual(TASK_COMMENTS);

    first.close();
    const reopened = openCache();
    expect(reopened.readRepositories()).toEqual([REPOSITORY]);
    expect(reopened.readRepositoryOverview('octo', 'repo')).toEqual(OVERVIEW);
    expect(reopened.readComments('octo', 'repo', 42)).toEqual(TASK_COMMENTS);
  });

  it('stores task metadata fields and comment classification', () => {
    const first = openCache();
    populate(first);
    first.close();
    cache = null;

    const database = new DatabaseSync(databasePath);
    try {
      const metadata = database
        .prepare(
          'SELECT issue_type_name, status_name, effort, priority FROM task_metadata',
        )
        .get();
      expect(metadata).toEqual({
        issue_type_name: 'Task',
        status_name: 'In progress',
        effort: 'M',
        priority: 'High',
      });

      const comments = database
        .prepare(
          'SELECT github_comment_id, kind, marker_status, is_canonical FROM task_comments ORDER BY github_comment_id',
        )
        .all();
      expect(comments).toEqual([
        {
          github_comment_id: 2001,
          kind: 'comment',
          marker_status: 'none',
          is_canonical: 0,
        },
        {
          github_comment_id: 2002,
          kind: 'implementation',
          marker_status: 'valid',
          is_canonical: 1,
        },
        {
          github_comment_id: 2003,
          kind: 'unit_tests',
          marker_status: 'valid',
          is_canonical: 1,
        },
      ]);
      expect(database.prepare('PRAGMA journal_mode').get()).toEqual({
        journal_mode: 'wal',
      });
    } finally {
      database.close();
    }
  });

  it('keeps comments when the repository overview is refreshed', () => {
    const first = openCache();
    populate(first);

    first.writeRepositoryOverview('octo', 'repo', OVERVIEW);

    expect(first.readComments('octo', 'repo', 42)).toEqual(TASK_COMMENTS);
    first.writeRepositoryOverview('octo', 'repo', {
      capabilities: OVERVIEW.capabilities,
      issues: [],
    });
    expect(first.readComments('octo', 'repo', 42)).toBeNull();
  });

  it('distinguishes an unsynced comment list from an empty one', () => {
    const first = openCache();
    first.writeRepositories([REPOSITORY]);
    first.writeRepositoryOverview('octo', 'repo', OVERVIEW);

    expect(first.readComments('octo', 'repo', 42)).toBeNull();
    first.writeComments('octo', 'repo', 42, []);
    expect(first.readComments('octo', 'repo', 42)).toEqual([]);
  });

  it('clears cached content safely and can be recreated from scratch', () => {
    const first = openCache();
    populate(first);
    first.setSetting('lastSync', '2027-01-01T12:00:00.000Z');
    expect(first.getSetting('lastSync')).toBe('2027-01-01T12:00:00.000Z');

    first.clear();
    expect(first.readRepositories()).toEqual([]);
    expect(first.readRepositoryOverview('octo', 'repo')).toBeNull();
    expect(first.readComments('octo', 'repo', 42)).toBeNull();
    expect(first.getSetting('lastSync')).toBeNull();

    first.close();
    cache = null;
    rmSync(databasePath, { force: true });
    const recreated = openCache();
    expect(recreated.readRepositories()).toEqual([]);

    populate(recreated);
    expect(recreated.readRepositoryOverview('octo', 'repo')).toEqual(OVERVIEW);
  });

  it('never defines token or secret columns in the cache schema', () => {
    const first = openCache();
    populate(first);
    first.close();
    cache = null;

    const database = new DatabaseSync(databasePath);
    try {
      const tables = database
        .prepare(
          "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'",
        )
        .all() as Array<{ name: string }>;
      const columns = tables.flatMap((table) =>
        (
          database.prepare(`PRAGMA table_info(${table.name})`).all() as Array<{
            name: string;
          }>
        ).map((column) => column.name),
      );

      expect(
        columns.filter((column) =>
          /token|secret|password|credential/i.test(column),
        ),
      ).toEqual([]);
      const migrations = database
        .prepare('SELECT version FROM schema_migrations ORDER BY version')
        .all();
      expect(migrations).toEqual([{ version: 1 }]);
    } finally {
      database.close();
    }
  });

  it('requires a cached repository before caching an overview', () => {
    const first = openCache();

    expect(() =>
      first.writeRepositoryOverview('octo', 'repo', OVERVIEW),
    ).toThrowError('Repository is not cached.');
  });
});
