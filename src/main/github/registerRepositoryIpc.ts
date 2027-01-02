import { ipcMain } from 'electron';

import type { GitHubDataResult } from '../../shared/githubRepository';
import type { TaskContentKind } from '../../shared/taskContent';
import { TASK_COMMENT_MARKER_KINDS } from '../../shared/taskContentMarkers';
import { errorMessage } from './apiError';
import type { GitHubRepositoryDataSource } from './githubDataService';

type JsonObject = Record<string, unknown>;

const MAX_TEXT_LENGTH = 65_536;

function isRecord(value: unknown): value is JsonObject {
  return typeof value === 'object' && value !== null;
}

function readRepositoryPart(value: unknown): string | null {
  return typeof value === 'string' &&
    value.trim().length > 0 &&
    value.length <= 100 &&
    !value.includes('/')
    ? value
    : null;
}

function parseRepositoryArgs(
  value: unknown,
): { owner: string; name: string } | null {
  if (!isRecord(value)) {
    return null;
  }

  const owner = readRepositoryPart(value.owner);
  const name = readRepositoryPart(value.name);
  return owner && name ? { owner, name } : null;
}

function parseIssueArgs(
  value: unknown,
): { owner: string; name: string; issueNumber: number } | null {
  const repository = parseRepositoryArgs(value);
  if (!repository || !isRecord(value)) {
    return null;
  }

  const issueNumber = value.issueNumber;
  return typeof issueNumber === 'number' &&
    Number.isSafeInteger(issueNumber) &&
    issueNumber > 0
    ? { ...repository, issueNumber }
    : null;
}

function parseText(value: unknown): string | null {
  return typeof value === 'string' && value.length <= MAX_TEXT_LENGTH
    ? value
    : null;
}

function parseNonEmptyText(value: unknown): string | null {
  return typeof value === 'string' &&
    value.trim().length > 0 &&
    value.length <= MAX_TEXT_LENGTH
    ? value
    : null;
}

function parseTaskMetadataFields(value: unknown): {
  effort: string;
  priority: string;
  status: string;
  title: string;
  type: string;
} | null {
  if (!isRecord(value)) {
    return null;
  }

  const title = parseNonEmptyText(value.title);
  const type = parseNonEmptyText(value.type);
  const priority = parseNonEmptyText(value.priority);
  const effort = parseNonEmptyText(value.effort);
  const status = parseNonEmptyText(value.status);

  return title && type && priority && effort && status
    ? { effort, priority, status, title, type }
    : null;
}

function parseIssueBodyArgs(
  value: unknown,
): { owner: string; name: string; issueNumber: number; body: string } | null {
  const issue = parseIssueArgs(value);
  if (!issue || !isRecord(value)) {
    return null;
  }

  const body = parseText(value.body);
  return body === null ? null : { ...issue, body };
}

function parseCommentKind(value: unknown): TaskContentKind | null {
  if (value === 'comment') {
    return 'comment';
  }

  return typeof value === 'string' &&
    (TASK_COMMENT_MARKER_KINDS as readonly string[]).includes(value)
    ? (value as TaskContentKind)
    : null;
}

function parseTaskCommentArgs(value: unknown): {
  commentId: number | null;
  content: string;
  issueNumber: number;
  kind: TaskContentKind;
  name: string;
  owner: string;
} | null {
  const issue = parseIssueArgs(value);
  if (!issue || !isRecord(value)) {
    return null;
  }

  const commentId = value.commentId;
  const kind = parseCommentKind(value.kind);
  const content = parseText(value.content);
  if (
    kind === null ||
    content === null ||
    (commentId !== null &&
      !(
        typeof commentId === 'number' &&
        Number.isSafeInteger(commentId) &&
        commentId > 0
      ))
  ) {
    return null;
  }

  return {
    ...issue,
    commentId: commentId as number | null,
    content,
    kind,
  };
}

function parseTaskCreateArgs(value: unknown): {
  description: string;
  effort: string;
  name: string;
  owner: string;
  priority: string;
  status: string;
  title: string;
  type: string;
} | null {
  const repository = parseRepositoryArgs(value);
  const fields = parseTaskMetadataFields(value);
  if (!repository || !fields || !isRecord(value)) {
    return null;
  }

  const description = parseText(value.description);
  return description === null
    ? null
    : { ...repository, ...fields, description };
}

function parseTaskMetadataArgs(value: unknown): {
  duplicateIssueId: number | null;
  effort: string;
  issueNumber: number;
  name: string;
  owner: string;
  priority: string;
  status: string;
  title: string;
  type: string;
} | null {
  const issue = parseIssueArgs(value);
  const fields = parseTaskMetadataFields(value);
  if (!issue || !fields || !isRecord(value)) {
    return null;
  }

  const duplicateIssueId = value.duplicateIssueId;
  if (
    duplicateIssueId !== undefined &&
    duplicateIssueId !== null &&
    !(
      typeof duplicateIssueId === 'number' &&
      Number.isSafeInteger(duplicateIssueId) &&
      duplicateIssueId > 0
    )
  ) {
    return null;
  }

  return {
    ...issue,
    ...fields,
    duplicateIssueId:
      duplicateIssueId === undefined || duplicateIssueId === null
        ? null
        : duplicateIssueId,
  };
}

async function guard<T>(
  load: () => Promise<GitHubDataResult<T>>,
): Promise<GitHubDataResult<T>> {
  try {
    return await load();
  } catch (error) {
    return { status: 'error', error: errorMessage(error) };
  }
}

export function registerRepositoryIpc(data: GitHubRepositoryDataSource): void {
  ipcMain.handle('github-data:list-repositories', () =>
    guard(() => data.listRepositories()),
  );

  ipcMain.handle('github-data:load-repository', (_event, rawArgs) => {
    const args = parseRepositoryArgs(rawArgs);
    if (!args) {
      return {
        status: 'error',
        error: 'A valid repository is required.',
      } satisfies GitHubDataResult<never>;
    }

    return guard(() => data.loadRepository(args.owner, args.name));
  });

  ipcMain.handle('github-data:list-comments', (_event, rawArgs) => {
    const args = parseIssueArgs(rawArgs);
    if (!args) {
      return {
        status: 'error',
        error: 'A valid repository and issue number are required.',
      } satisfies GitHubDataResult<never>;
    }

    return guard(() =>
      data.listComments(args.owner, args.name, args.issueNumber),
    );
  });

  ipcMain.handle('github-data:save-issue-description', (_event, rawArgs) => {
    const args = parseIssueBodyArgs(rawArgs);
    if (!args) {
      return {
        status: 'error',
        error:
          'A valid repository, issue number, and description are required.',
      } satisfies GitHubDataResult<never>;
    }

    return guard(() =>
      data.saveIssueDescription(
        args.owner,
        args.name,
        args.issueNumber,
        args.body,
      ),
    );
  });

  ipcMain.handle('github-data:save-task-comment', (_event, rawArgs) => {
    const args = parseTaskCommentArgs(rawArgs);
    if (!args) {
      return {
        status: 'error',
        error:
          'A valid repository, issue number, comment target, comment type, and content are required.',
      } satisfies GitHubDataResult<never>;
    }

    return guard(() =>
      data.saveTaskComment(
        args.owner,
        args.name,
        args.issueNumber,
        args.commentId,
        args.kind,
        args.content,
      ),
    );
  });

  ipcMain.handle('github-data:create-task', (_event, rawArgs) => {
    const args = parseTaskCreateArgs(rawArgs);
    if (!args) {
      return {
        status: 'error',
        error:
          'A valid repository, title, issue type, effort, priority, status, and description are required.',
      } satisfies GitHubDataResult<never>;
    }

    return guard(() =>
      data.createTask(args.owner, args.name, {
        description: args.description,
        effort: args.effort,
        priority: args.priority,
        status: args.status,
        title: args.title,
        type: args.type,
      }),
    );
  });

  ipcMain.handle('github-data:save-task-metadata', (_event, rawArgs) => {
    const args = parseTaskMetadataArgs(rawArgs);
    if (!args) {
      return {
        status: 'error',
        error:
          'A valid repository, issue number, title, issue type, effort, priority, and status are required.',
      } satisfies GitHubDataResult<never>;
    }

    return guard(() =>
      data.saveTaskMetadata(args.owner, args.name, args.issueNumber, {
        duplicateIssueId: args.duplicateIssueId,
        effort: args.effort,
        priority: args.priority,
        status: args.status,
        title: args.title,
        type: args.type,
      }),
    );
  });
}
