import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

import type {
  GitHubCapabilityResult,
  GitHubComment,
  GitHubIssue,
  GitHubIssueField,
  GitHubIssueFieldValue,
  GitHubIssueStatus,
  GitHubIssueType,
  GitHubRepository,
  GitHubTaskComment,
  GitHubRepositoryOverview,
} from '../../shared/githubRepository';
import type { TaskContentKind } from '../../shared/taskContent';
import type { TaskCommentMarkerStatus } from '../../shared/taskContentMarkers';
import { classifyTaskCommentMarkers } from '../../shared/taskContentMarkers';
import { CACHE_MIGRATIONS } from './migrations';

export interface TaskCache {
  initialize(): void;
  readRepositories(): GitHubRepository[];
  writeRepositories(repositories: GitHubRepository[]): void;
  writeRepositoryOverview(
    owner: string,
    name: string,
    overview: GitHubRepositoryOverview,
  ): void;
  readRepositoryOverview(
    owner: string,
    name: string,
  ): GitHubRepositoryOverview | null;
  writeComments(
    owner: string,
    name: string,
    issueNumber: number,
    comments: GitHubComment[],
  ): void;
  readComments(
    owner: string,
    name: string,
    issueNumber: number,
  ): GitHubTaskComment[] | null;
  clear(): void;
  getSetting(key: string): string | null;
  setSetting(key: string, value: string): void;
  close(): void;
}

interface RepositoryRow {
  id: number;
  github_id: number;
  owner: string;
  name: string;
  full_name: string;
  is_private: number;
  has_issues: number;
  html_url: string;
  default_branch: string;
  updated_at_utc: string;
  is_active: number;
  last_synced_at_utc: string | null;
}

interface RepositoryCapabilitiesRow {
  repository_id: number;
  issue_types_json: string;
  issue_fields_json: string;
  issue_statuses_json: string;
  synced_at_utc: string;
}

interface TaskRow {
  id: number;
  repository_id: number;
  issue_number: number;
  github_issue_id: number;
  title: string;
  body: string;
  github_state: string;
  state_reason: string | null;
  author_login: string | null;
  comments_count: number;
  html_url: string;
  created_at_utc: string;
  updated_at_utc: string;
  synced_at_utc: string;
  comments_synced_at_utc: string | null;
}

interface TaskMetadataRow {
  task_id: number;
  issue_type_id: number | null;
  issue_type_name: string | null;
  issue_type_json: string | null;
  status_id: number | null;
  status_name: string | null;
  status_category: string | null;
  status_json: string | null;
  effort: string | null;
  priority: string | null;
  field_values_json: string;
  updated_at_utc: string;
}

interface TaskCommentRow {
  id: number;
  task_id: number;
  github_comment_id: number;
  author_login: string | null;
  body: string;
  kind: string;
  marker_status: string;
  is_canonical: number;
  github_created_at_utc: string;
  github_updated_at_utc: string;
  html_url: string;
  synced_at_utc: string;
}

interface TaskLookupRow {
  id: number;
  comments_synced_at_utc: string | null;
}

function parseJson<T>(value: string | null, fallback: T): T {
  if (value === null) {
    return fallback;
  }

  try {
    return JSON.parse(value) as T;
  } catch {
    return fallback;
  }
}

function fieldValue(
  values: readonly GitHubIssueFieldValue[],
  fieldName: string,
): string | null {
  return (
    values.find(
      (value) => value.fieldName?.toLowerCase() === fieldName.toLowerCase(),
    )?.displayValue ?? null
  );
}

export class SqliteTaskCache implements TaskCache {
  private database: DatabaseSync | null = null;
  private readonly now: () => Date;

  constructor(
    private readonly filePath: string,
    options: { now?: () => Date } = {},
  ) {
    this.now = options.now ?? (() => new Date());
  }

  initialize(): void {
    if (this.database) {
      return;
    }

    if (this.filePath !== ':memory:') {
      mkdirSync(path.dirname(this.filePath), { recursive: true });
    }

    const database = new DatabaseSync(this.filePath);
    this.database = database;

    try {
      database.exec(`
        PRAGMA journal_mode = WAL;
        PRAGMA foreign_keys = ON;
        PRAGMA busy_timeout = 5000;
      `);
      database.exec(`
        CREATE TABLE IF NOT EXISTS schema_migrations (
          version INTEGER PRIMARY KEY,
          applied_at_utc TEXT NOT NULL
        );
      `);

      const appliedRows = database
        .prepare('SELECT version FROM schema_migrations')
        .all() as unknown as Array<{ version: number }>;
      const applied = new Set(appliedRows.map((row) => Number(row.version)));

      for (const migration of CACHE_MIGRATIONS) {
        if (applied.has(migration.version)) {
          continue;
        }

        database.exec('BEGIN IMMEDIATE');
        try {
          database.exec(migration.sql);
          database
            .prepare(
              'INSERT INTO schema_migrations (version, applied_at_utc) VALUES (?, ?)',
            )
            .run(migration.version, this.now().toISOString());
          database.exec('COMMIT');
        } catch (error) {
          database.exec('ROLLBACK');
          throw error;
        }
      }
    } catch (error) {
      database.close();
      this.database = null;
      throw error;
    }
  }

  readRepositories(): GitHubRepository[] {
    const rows = this.requireDatabase()
      .prepare(
        `
          SELECT * FROM repositories
          ORDER BY updated_at_utc DESC, full_name ASC
        `,
      )
      .all() as unknown as RepositoryRow[];

    return rows.map((row) => ({
      id: Number(row.github_id),
      owner: row.owner,
      name: row.name,
      fullName: row.full_name,
      isPrivate: Boolean(row.is_private),
      hasIssues: Boolean(row.has_issues),
      htmlUrl: row.html_url,
      defaultBranch: row.default_branch,
      updatedAt: row.updated_at_utc,
    }));
  }

  writeRepositories(repositories: GitHubRepository[]): void {
    if (repositories.length === 0) {
      return;
    }

    const statement = this.requireDatabase().prepare(`
      INSERT INTO repositories (
        github_id, owner, name, full_name, is_private, has_issues,
        html_url, default_branch, updated_at_utc
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT (github_id) DO UPDATE SET
        owner = excluded.owner,
        name = excluded.name,
        full_name = excluded.full_name,
        is_private = excluded.is_private,
        has_issues = excluded.has_issues,
        html_url = excluded.html_url,
        default_branch = excluded.default_branch,
        updated_at_utc = excluded.updated_at_utc
    `);

    this.transaction(() => {
      for (const repository of repositories) {
        statement.run(
          repository.id,
          repository.owner,
          repository.name,
          repository.fullName,
          repository.isPrivate ? 1 : 0,
          repository.hasIssues ? 1 : 0,
          repository.htmlUrl,
          repository.defaultBranch,
          repository.updatedAt,
        );
      }
    });
  }

  writeRepositoryOverview(
    owner: string,
    name: string,
    overview: GitHubRepositoryOverview,
  ): void {
    const database = this.requireDatabase();
    const repositoryId = this.findRepositoryId(owner, name);
    if (repositoryId === null) {
      throw new Error('Repository is not cached.');
    }

    const syncedAt = this.now().toISOString();
    const updateActive = database.prepare(
      'UPDATE repositories SET is_active = ? WHERE id = ?',
    );
    const updateSynced = database.prepare(
      'UPDATE repositories SET last_synced_at_utc = ? WHERE id = ?',
    );
    const capabilities = database.prepare(`
      INSERT INTO repository_capabilities (
        repository_id, issue_types_json, issue_fields_json, issue_statuses_json,
        synced_at_utc
      ) VALUES (?, ?, ?, ?, ?)
      ON CONFLICT (repository_id) DO UPDATE SET
        issue_types_json = excluded.issue_types_json,
        issue_fields_json = excluded.issue_fields_json,
        issue_statuses_json = excluded.issue_statuses_json,
        synced_at_utc = excluded.synced_at_utc
    `);
    const taskUpsert = database.prepare(`
      INSERT INTO tasks (
        repository_id, issue_number, github_issue_id, title, body, github_state,
        state_reason, author_login, comments_count, html_url, created_at_utc,
        updated_at_utc, synced_at_utc
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT (repository_id, issue_number) DO UPDATE SET
        github_issue_id = excluded.github_issue_id,
        title = excluded.title,
        body = excluded.body,
        github_state = excluded.github_state,
        state_reason = excluded.state_reason,
        author_login = excluded.author_login,
        comments_count = excluded.comments_count,
        html_url = excluded.html_url,
        created_at_utc = excluded.created_at_utc,
        updated_at_utc = excluded.updated_at_utc,
        synced_at_utc = excluded.synced_at_utc
    `);
    const taskIdStatement = database.prepare(
      'SELECT id FROM tasks WHERE repository_id = ? AND issue_number = ?',
    );
    const metadataUpsert = database.prepare(`
      INSERT INTO task_metadata (
        task_id, issue_type_id, issue_type_name, issue_type_json, status_id,
        status_name, status_category, status_json, effort, priority,
        field_values_json, updated_at_utc
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT (task_id) DO UPDATE SET
        issue_type_id = excluded.issue_type_id,
        issue_type_name = excluded.issue_type_name,
        issue_type_json = excluded.issue_type_json,
        status_id = excluded.status_id,
        status_name = excluded.status_name,
        status_category = excluded.status_category,
        status_json = excluded.status_json,
        effort = excluded.effort,
        priority = excluded.priority,
        field_values_json = excluded.field_values_json,
        updated_at_utc = excluded.updated_at_utc
    `);

    this.transaction(() => {
      updateActive.run(0, repositoryId);
      updateActive.run(1, repositoryId);
      updateSynced.run(syncedAt, repositoryId);
      capabilities.run(
        repositoryId,
        JSON.stringify(overview.capabilities.issueTypes),
        JSON.stringify(overview.capabilities.issueFields),
        JSON.stringify(overview.capabilities.issueStatuses),
        syncedAt,
      );

      for (const issue of overview.issues) {
        taskUpsert.run(
          repositoryId,
          issue.number,
          issue.id,
          issue.title,
          issue.body,
          issue.state,
          issue.stateReason,
          issue.authorLogin,
          issue.commentsCount,
          issue.htmlUrl,
          issue.createdAt,
          issue.updatedAt,
          syncedAt,
        );

        const taskRow = taskIdStatement.get(
          repositoryId,
          issue.number,
        ) as unknown as { id: number } | undefined;
        if (!taskRow) {
          throw new Error('Task could not be cached.');
        }

        metadataUpsert.run(
          taskRow.id,
          issue.issueType?.id ?? null,
          issue.issueType?.name ?? null,
          issue.issueType ? JSON.stringify(issue.issueType) : null,
          issue.status?.id ?? null,
          issue.status?.name ?? null,
          issue.status?.category ?? null,
          issue.status ? JSON.stringify(issue.status) : null,
          fieldValue(issue.fieldValues, 'Effort'),
          fieldValue(issue.fieldValues, 'Priority'),
          JSON.stringify(issue.fieldValues),
          issue.updatedAt,
        );
      }

      if (overview.issues.length === 0) {
        database
          .prepare('DELETE FROM tasks WHERE repository_id = ?')
          .run(repositoryId);
      } else {
        const placeholders = overview.issues.map(() => '?').join(', ');
        database
          .prepare(
            `DELETE FROM tasks
             WHERE repository_id = ? AND issue_number NOT IN (${placeholders})`,
          )
          .run(repositoryId, ...overview.issues.map((issue) => issue.number));
      }
    });
  }

  readRepositoryOverview(
    owner: string,
    name: string,
  ): GitHubRepositoryOverview | null {
    const database = this.requireDatabase();
    const repositoryId = this.findRepositoryId(owner, name);
    if (repositoryId === null) {
      return null;
    }

    const capabilitiesRow = database
      .prepare('SELECT * FROM repository_capabilities WHERE repository_id = ?')
      .get(repositoryId) as unknown as RepositoryCapabilitiesRow | undefined;
    if (!capabilitiesRow) {
      return null;
    }

    const taskRows = database
      .prepare(
        `
          SELECT * FROM tasks
          WHERE repository_id = ?
          ORDER BY updated_at_utc DESC, issue_number DESC
        `,
      )
      .all(repositoryId) as unknown as TaskRow[];
    const issues: GitHubIssue[] = taskRows.map((row) => {
      const metadata = database
        .prepare('SELECT * FROM task_metadata WHERE task_id = ?')
        .get(row.id) as unknown as TaskMetadataRow | undefined;
      const issueType = parseJson<GitHubIssueType | null>(
        metadata?.issue_type_json ?? null,
        null,
      );
      const status = parseJson<GitHubIssueStatus | null>(
        metadata?.status_json ?? null,
        null,
      );
      const fieldValues = parseJson<GitHubIssueFieldValue[]>(
        metadata?.field_values_json ?? null,
        [],
      );

      return {
        id: Number(row.github_issue_id),
        number: Number(row.issue_number),
        title: row.title,
        state: row.github_state,
        stateReason: row.state_reason,
        status,
        issueType,
        authorLogin: row.author_login,
        body: row.body,
        commentsCount: Number(row.comments_count),
        fieldValues,
        createdAt: row.created_at_utc,
        updatedAt: row.updated_at_utc,
        htmlUrl: row.html_url,
      };
    });

    return {
      capabilities: {
        issueTypes: parseJson<GitHubCapabilityResult<GitHubIssueType>>(
          capabilitiesRow.issue_types_json,
          {
            status: 'unavailable',
            message: 'Cached issue types are unavailable.',
          },
        ),
        issueFields: parseJson<GitHubCapabilityResult<GitHubIssueField>>(
          capabilitiesRow.issue_fields_json,
          {
            status: 'unavailable',
            message: 'Cached issue fields are unavailable.',
          },
        ),
        issueStatuses: parseJson<GitHubCapabilityResult<GitHubIssueStatus>>(
          capabilitiesRow.issue_statuses_json,
          {
            status: 'unavailable',
            message: 'Cached issue statuses are unavailable.',
          },
        ),
      },
      issues,
    };
  }

  writeComments(
    owner: string,
    name: string,
    issueNumber: number,
    comments: GitHubComment[],
  ): void {
    const database = this.requireDatabase();
    const taskRow = this.findTask(owner, name, issueNumber);
    if (!taskRow) {
      throw new Error('Task is not cached.');
    }

    const classifications = classifyTaskCommentMarkers(
      comments.map((comment) => comment.body),
    );
    const syncedAt = this.now().toISOString();
    const deleteStatement = database.prepare(
      'DELETE FROM task_comments WHERE task_id = ?',
    );
    const insertStatement = database.prepare(`
      INSERT INTO task_comments (
        task_id, github_comment_id, author_login, body, kind, marker_status,
        is_canonical, github_created_at_utc, github_updated_at_utc, html_url,
        synced_at_utc
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const markSynced = database.prepare(
      'UPDATE tasks SET comments_synced_at_utc = ? WHERE id = ?',
    );

    this.transaction(() => {
      deleteStatement.run(taskRow.id);

      for (let index = 0; index < comments.length; index += 1) {
        const comment = comments[index];
        const classification = classifications[index];
        insertStatement.run(
          taskRow.id,
          comment.id,
          comment.authorLogin,
          comment.body,
          classification.kind,
          classification.markerStatus,
          classification.isCanonical ? 1 : 0,
          comment.createdAt,
          comment.updatedAt,
          comment.htmlUrl,
          syncedAt,
        );
      }

      markSynced.run(syncedAt, taskRow.id);
    });
  }

  readComments(
    owner: string,
    name: string,
    issueNumber: number,
  ): GitHubTaskComment[] | null {
    const database = this.requireDatabase();
    const taskRow = this.findTask(owner, name, issueNumber);
    if (!taskRow || !taskRow.comments_synced_at_utc) {
      return null;
    }

    const rows = database
      .prepare(
        `
          SELECT * FROM task_comments
          WHERE task_id = ?
          ORDER BY github_created_at_utc ASC, id ASC
        `,
      )
      .all(taskRow.id) as unknown as TaskCommentRow[];

    return rows.map((row) => ({
      id: Number(row.github_comment_id),
      authorLogin: row.author_login,
      body: row.body,
      isCanonical: Boolean(row.is_canonical),
      kind: row.kind as TaskContentKind,
      markerStatus: row.marker_status as TaskCommentMarkerStatus,
      createdAt: row.github_created_at_utc,
      updatedAt: row.github_updated_at_utc,
      htmlUrl: row.html_url,
    }));
  }

  clear(): void {
    this.transaction(() => {
      const database = this.requireDatabase();
      database.exec('DELETE FROM repositories; DELETE FROM settings;');
    });
  }

  getSetting(key: string): string | null {
    const row = this.requireDatabase()
      .prepare('SELECT value FROM settings WHERE key = ?')
      .get(key) as unknown as { value: string } | undefined;
    return row ? row.value : null;
  }

  setSetting(key: string, value: string): void {
    this.requireDatabase()
      .prepare(
        `
          INSERT INTO settings (key, value) VALUES (?, ?)
          ON CONFLICT (key) DO UPDATE SET value = excluded.value
        `,
      )
      .run(key, value);
  }

  close(): void {
    if (!this.database) {
      return;
    }

    this.database.close();
    this.database = null;
  }

  private findRepositoryId(owner: string, name: string): number | null {
    const row = this.requireDatabase()
      .prepare('SELECT id FROM repositories WHERE lower(full_name) = lower(?)')
      .get(`${owner}/${name}`) as unknown as { id: number } | undefined;
    return row ? Number(row.id) : null;
  }

  private findTask(
    owner: string,
    name: string,
    issueNumber: number,
  ): TaskLookupRow | null {
    const row = this.requireDatabase()
      .prepare(
        `
          SELECT tasks.id, tasks.comments_synced_at_utc
          FROM tasks
          INNER JOIN repositories ON repositories.id = tasks.repository_id
          WHERE lower(repositories.full_name) = lower(?)
            AND tasks.issue_number = ?
        `,
      )
      .get(`${owner}/${name}`, issueNumber) as unknown as
      | TaskLookupRow
      | undefined;

    return row ?? null;
  }

  private requireDatabase(): DatabaseSync {
    if (!this.database) {
      throw new Error('The local cache has not been initialized.');
    }

    return this.database;
  }

  private transaction<T>(operation: () => T): T {
    const database = this.requireDatabase();
    database.exec('BEGIN IMMEDIATE');
    try {
      const result = operation();
      database.exec('COMMIT');
      return result;
    } catch (error) {
      database.exec('ROLLBACK');
      throw error;
    }
  }
}
