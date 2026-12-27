import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import {
  EncryptedFileSessionStore,
  type EncryptionProvider,
  type StoredSession,
} from '../../src/main/auth/sessionStore';

const SESSION: StoredSession = {
  version: 1,
  user: {
    login: 'octocat',
    name: 'The Octocat',
    avatarUrl: null,
  },
  tokens: {
    accessToken: 'secret-access-token',
    refreshToken: 'secret-refresh-token',
    accessTokenExpiresAt: '2026-12-28T10:00:00.000Z',
    refreshTokenExpiresAt: '2027-06-27T10:00:00.000Z',
    scopes: ['repo'],
    tokenType: 'bearer',
  },
};

describe('encrypted file session store', () => {
  let directory: string;
  let filePath: string;
  let encryptionAvailable: boolean;
  const encryption: EncryptionProvider = {
    isAvailable: () => encryptionAvailable,
    encryptString: (value) =>
      Buffer.from(Buffer.from(value, 'utf8').toString('base64'), 'utf8'),
    decryptString: (value) =>
      Buffer.from(value.toString('utf8'), 'base64').toString('utf8'),
  };

  beforeEach(() => {
    encryptionAvailable = true;
    directory = mkdtempSync(path.join(tmpdir(), 'bpt-session-'));
    filePath = path.join(directory, 'github-session.bin');
  });

  afterEach(() => {
    rmSync(directory, { recursive: true, force: true });
  });

  it('returns no session when nothing is stored', () => {
    const store = new EncryptedFileSessionStore(filePath, encryption);

    expect(store.load()).toBeNull();
  });

  it('round-trips a session without writing token plaintext', () => {
    const store = new EncryptedFileSessionStore(filePath, encryption);

    store.save(SESSION);

    expect(store.load()).toEqual(SESSION);
    const storedFile = readFileSync(filePath, 'utf8');
    expect(storedFile).not.toContain('secret-access-token');
    expect(storedFile).not.toContain('secret-refresh-token');
  });

  it('refuses to save when OS-backed encryption is unavailable', () => {
    encryptionAvailable = false;
    const store = new EncryptedFileSessionStore(filePath, encryption);

    expect(() => store.save(SESSION)).toThrowError(
      'Secure storage is not available. GitHub sign-in requires OS-backed encryption.',
    );
    expect(store.isAvailable()).toBe(false);
  });

  it('reports an invalid stored session', () => {
    writeFileSync(filePath, 'not a valid encrypted session');
    const store = new EncryptedFileSessionStore(filePath, encryption);

    expect(() => store.load()).toThrowError(
      'The saved GitHub session could not be read.',
    );
  });
});
