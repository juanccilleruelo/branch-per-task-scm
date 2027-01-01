import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { FileUiSettingsStore } from '../../src/main/settings/settingsStore';

describe('file UI settings store', () => {
  let directory: string;
  let filePath: string;

  beforeEach(() => {
    directory = mkdtempSync(path.join(tmpdir(), 'bpt-settings-'));
    filePath = path.join(directory, 'settings.json');
  });

  afterEach(() => {
    rmSync(directory, { recursive: true, force: true });
  });

  it('returns defaults when no settings file exists', () => {
    const store = new FileUiSettingsStore(filePath);

    expect(store.get()).toEqual({ lastRepository: null });
  });

  it('persists the last repository across store instances', () => {
    const store = new FileUiSettingsStore(filePath);

    expect(store.setLastRepository('octo/alpha')).toEqual({
      lastRepository: 'octo/alpha',
    });
    expect(new FileUiSettingsStore(filePath).get()).toEqual({
      lastRepository: 'octo/alpha',
    });
    expect(JSON.parse(readFileSync(filePath, 'utf8'))).toEqual({
      version: 1,
      lastRepository: 'octo/alpha',
    });
  });

  it('falls back to defaults when stored settings are invalid', () => {
    writeFileSync(filePath, '{not valid json');

    expect(new FileUiSettingsStore(filePath).get()).toEqual({
      lastRepository: null,
    });
  });

  it('rejects repository names that are not owner/name', () => {
    const store = new FileUiSettingsStore(filePath);

    expect(() => store.setLastRepository('octo')).toThrowError(
      'A valid repository is required.',
    );
    expect(() => store.setLastRepository('octo/alpha/beta')).toThrowError(
      'A valid repository is required.',
    );
    expect(() => store.setLastRepository('octo/alpha beta')).toThrowError(
      'A valid repository is required.',
    );
  });
});
