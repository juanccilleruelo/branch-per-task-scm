import {
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import path from 'node:path';

import type { GitHubUser } from '../../shared/githubAuth';
import { GitHubAuthError } from '../github/authError';
import type { OAuthTokenSet } from '../github/deviceFlowClient';

export interface StoredSession {
  version: 1;
  user: GitHubUser;
  tokens: OAuthTokenSet;
}

export interface EncryptionProvider {
  isAvailable(): boolean;
  encryptString(value: string): Buffer;
  decryptString(value: Buffer): string;
}

export interface SessionStore {
  isAvailable(): boolean;
  load(): StoredSession | null;
  save(session: StoredSession): void;
  clear(): void;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function isOptionalString(value: unknown): value is string | undefined {
  return value === undefined || typeof value === 'string';
}

function isGitHubUser(value: unknown): value is GitHubUser {
  return (
    isRecord(value) &&
    typeof value.login === 'string' &&
    (value.name === null || typeof value.name === 'string') &&
    (value.avatarUrl === null || typeof value.avatarUrl === 'string')
  );
}

function isTokenSet(value: unknown): value is OAuthTokenSet {
  return (
    isRecord(value) &&
    typeof value.accessToken === 'string' &&
    typeof value.tokenType === 'string' &&
    Array.isArray(value.scopes) &&
    value.scopes.every((scope) => typeof scope === 'string') &&
    isOptionalString(value.refreshToken) &&
    isOptionalString(value.accessTokenExpiresAt) &&
    isOptionalString(value.refreshTokenExpiresAt)
  );
}

function isStoredSession(value: unknown): value is StoredSession {
  return (
    isRecord(value) &&
    value.version === 1 &&
    isGitHubUser(value.user) &&
    isTokenSet(value.tokens)
  );
}

function storageUnavailableError(): GitHubAuthError {
  return new GitHubAuthError(
    'storage_unavailable',
    'Secure storage is not available. GitHub sign-in requires OS-backed encryption.',
  );
}

export class EncryptedFileSessionStore implements SessionStore {
  constructor(
    private readonly filePath: string,
    private readonly encryption: EncryptionProvider,
  ) {}

  isAvailable(): boolean {
    return this.encryption.isAvailable();
  }

  load(): StoredSession | null {
    if (!existsSync(this.filePath)) {
      return null;
    }

    if (!this.encryption.isAvailable()) {
      throw storageUnavailableError();
    }

    try {
      const encrypted = readFileSync(this.filePath);
      const parsed: unknown = JSON.parse(
        this.encryption.decryptString(encrypted),
      );

      if (!isStoredSession(parsed)) {
        throw new Error('Invalid stored session.');
      }

      return parsed;
    } catch {
      throw new GitHubAuthError(
        'invalid_session',
        'The saved GitHub session could not be read.',
      );
    }
  }

  save(session: StoredSession): void {
    if (!this.encryption.isAvailable()) {
      throw storageUnavailableError();
    }

    try {
      const encrypted = this.encryption.encryptString(JSON.stringify(session));
      mkdirSync(path.dirname(this.filePath), { recursive: true });
      writeFileSync(this.filePath, encrypted, { mode: 0o600 });
    } catch {
      throw new GitHubAuthError(
        'storage_write_failed',
        'Could not save the GitHub session securely.',
      );
    }
  }

  clear(): void {
    if (!existsSync(this.filePath)) {
      return;
    }

    try {
      rmSync(this.filePath, { force: true });
    } catch {
      throw new GitHubAuthError(
        'storage_clear_failed',
        'Could not remove the saved GitHub session.',
      );
    }
  }
}
