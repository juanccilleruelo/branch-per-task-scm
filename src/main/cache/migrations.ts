export interface CacheMigration {
  sql: string;
  version: number;
}

export const CACHE_MIGRATIONS: readonly CacheMigration[] = [
  {
    version: 1,
    sql: `
      CREATE TABLE repositories (
        id INTEGER PRIMARY KEY,
        github_id INTEGER NOT NULL UNIQUE,
        owner TEXT NOT NULL,
        name TEXT NOT NULL,
        full_name TEXT NOT NULL UNIQUE,
        is_private INTEGER NOT NULL CHECK (is_private IN (0, 1)),
        has_issues INTEGER NOT NULL CHECK (has_issues IN (0, 1)),
        html_url TEXT NOT NULL,
        default_branch TEXT NOT NULL,
        updated_at_utc TEXT NOT NULL,
        is_active INTEGER NOT NULL DEFAULT 0 CHECK (is_active IN (0, 1)),
        last_synced_at_utc TEXT
      );

      CREATE TABLE repository_capabilities (
        repository_id INTEGER PRIMARY KEY
          REFERENCES repositories(id) ON DELETE CASCADE,
        issue_types_json TEXT NOT NULL,
        issue_fields_json TEXT NOT NULL,
        issue_statuses_json TEXT NOT NULL,
        synced_at_utc TEXT NOT NULL
      );

      CREATE TABLE tasks (
        id INTEGER PRIMARY KEY,
        repository_id INTEGER NOT NULL
          REFERENCES repositories(id) ON DELETE CASCADE,
        issue_number INTEGER NOT NULL,
        github_issue_id INTEGER NOT NULL UNIQUE,
        title TEXT NOT NULL,
        body TEXT NOT NULL,
        github_state TEXT NOT NULL,
        state_reason TEXT,
        author_login TEXT,
        comments_count INTEGER NOT NULL,
        html_url TEXT NOT NULL,
        created_at_utc TEXT NOT NULL,
        updated_at_utc TEXT NOT NULL,
        synced_at_utc TEXT NOT NULL,
        comments_synced_at_utc TEXT,
        UNIQUE (repository_id, issue_number)
      );

      CREATE TABLE task_metadata (
        task_id INTEGER PRIMARY KEY REFERENCES tasks(id) ON DELETE CASCADE,
        issue_type_id INTEGER,
        issue_type_name TEXT,
        issue_type_json TEXT,
        status_id INTEGER,
        status_name TEXT,
        status_category TEXT,
        status_json TEXT,
        effort TEXT,
        priority TEXT,
        field_values_json TEXT NOT NULL,
        updated_at_utc TEXT NOT NULL
      );

      CREATE TABLE task_comments (
        id INTEGER PRIMARY KEY,
        task_id INTEGER NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
        github_comment_id INTEGER NOT NULL UNIQUE,
        author_login TEXT,
        body TEXT NOT NULL,
        kind TEXT NOT NULL,
        marker_status TEXT NOT NULL
          CHECK (marker_status IN ('none', 'valid', 'invalid')),
        is_canonical INTEGER NOT NULL CHECK (is_canonical IN (0, 1)),
        github_created_at_utc TEXT NOT NULL,
        github_updated_at_utc TEXT NOT NULL,
        html_url TEXT NOT NULL,
        synced_at_utc TEXT NOT NULL
      );

      CREATE TABLE settings (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );

      CREATE INDEX idx_tasks_repository_updated
        ON tasks (repository_id, updated_at_utc DESC);
      CREATE INDEX idx_comments_task_created
        ON task_comments (task_id, github_created_at_utc);
    `,
  },
];
