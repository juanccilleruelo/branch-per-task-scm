import { ipcMain } from 'electron';

import type { GitHubDataResult } from '../../shared/githubRepository';
import { errorMessage } from './apiError';
import type { GitHubRepositoryGateway } from './repositoryGateway';

type JsonObject = Record<string, unknown>;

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

function parseCommentArgs(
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

async function respond<T>(
  load: () => Promise<T>,
): Promise<GitHubDataResult<T>> {
  try {
    return { status: 'ok', data: await load() };
  } catch (error) {
    return { status: 'error', error: errorMessage(error) };
  }
}

export function registerRepositoryIpc(gateway: GitHubRepositoryGateway): void {
  ipcMain.handle('github-data:list-repositories', () =>
    respond(() => gateway.listRepositories()),
  );

  ipcMain.handle('github-data:load-repository', (_event, rawArgs) => {
    const args = parseRepositoryArgs(rawArgs);
    if (!args) {
      return {
        status: 'error',
        error: 'A valid repository is required.',
      } satisfies GitHubDataResult<never>;
    }

    return respond(() => gateway.loadRepository(args.owner, args.name));
  });

  ipcMain.handle('github-data:list-comments', (_event, rawArgs) => {
    const args = parseCommentArgs(rawArgs);
    if (!args) {
      return {
        status: 'error',
        error: 'A valid repository and issue number are required.',
      } satisfies GitHubDataResult<never>;
    }

    return respond(() =>
      gateway.listComments(args.owner, args.name, args.issueNumber),
    );
  });
}
