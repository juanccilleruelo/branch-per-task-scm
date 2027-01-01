import {
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import path from 'node:path';

import type { UiSettings } from '../../shared/uiSettings';

interface StoredUiSettings {
  version: 1;
  lastRepository: string | null;
}

export interface UiSettingsStore {
  get(): UiSettings;
  setLastRepository(fullName: string): UiSettings;
}

const DEFAULT_SETTINGS: UiSettings = {
  lastRepository: null,
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

export function isValidRepositoryFullName(value: unknown): value is string {
  if (typeof value !== 'string' || value.length === 0 || value.length > 200) {
    return false;
  }

  const parts = value.split('/');
  return (
    parts.length === 2 &&
    parts.every((part) => part.length > 0 && /^[A-Za-z0-9._-]+$/.test(part))
  );
}

function parseStoredSettings(value: unknown): UiSettings | null {
  if (
    !isRecord(value) ||
    value.version !== 1 ||
    (value.lastRepository !== null &&
      !isValidRepositoryFullName(value.lastRepository))
  ) {
    return null;
  }

  return {
    lastRepository: value.lastRepository,
  };
}

export class FileUiSettingsStore implements UiSettingsStore {
  constructor(private readonly filePath: string) {}

  get(): UiSettings {
    if (!existsSync(this.filePath)) {
      return { ...DEFAULT_SETTINGS };
    }

    try {
      const parsed: unknown = JSON.parse(readFileSync(this.filePath, 'utf8'));
      return parseStoredSettings(parsed) ?? { ...DEFAULT_SETTINGS };
    } catch {
      return { ...DEFAULT_SETTINGS };
    }
  }

  setLastRepository(fullName: string): UiSettings {
    if (!isValidRepositoryFullName(fullName)) {
      throw new Error('A valid repository is required.');
    }

    const tempPath = `${this.filePath}.${process.pid}.tmp`;

    try {
      mkdirSync(path.dirname(this.filePath), { recursive: true });
      const stored: StoredUiSettings = {
        version: 1,
        lastRepository: fullName,
      };
      writeFileSync(tempPath, `${JSON.stringify(stored, null, 2)}\n`, {
        encoding: 'utf8',
        mode: 0o600,
      });
      renameSync(tempPath, this.filePath);
      return { lastRepository: fullName };
    } catch {
      rmSync(tempPath, { force: true });
      throw new Error('Could not save the application settings.');
    }
  }
}
