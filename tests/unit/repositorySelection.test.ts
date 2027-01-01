import { describe, expect, it } from 'vitest';

import {
  findRepositoryByFullName,
  resolveInitialRepository,
} from '../../src/renderer/repositorySelection';
import type { GitHubRepository } from '../../src/shared/githubRepository';

const ALPHA: GitHubRepository = {
  id: 1,
  owner: 'octo',
  name: 'alpha',
  fullName: 'octo/alpha',
  isPrivate: false,
  hasIssues: true,
  htmlUrl: 'https://github.com/octo/alpha',
  defaultBranch: 'main',
  updatedAt: '2026-12-27T10:00:00.000Z',
};

const BETA: GitHubRepository = {
  ...ALPHA,
  id: 2,
  name: 'beta',
  fullName: 'octo/beta',
  isPrivate: true,
};

describe('repository selection', () => {
  it('finds a saved repository by full name, ignoring case', () => {
    expect(findRepositoryByFullName([ALPHA, BETA], 'OCTO/BETA')).toBe(BETA);
    expect(findRepositoryByFullName([ALPHA, BETA], 'octo/missing')).toBeNull();
  });

  it('opens the saved repository when it is available', () => {
    expect(resolveInitialRepository([ALPHA, BETA], 'octo/beta')).toBe(BETA);
  });

  it('does not choose a repository when there is no matching saved one', () => {
    expect(resolveInitialRepository([ALPHA, BETA], 'octo/missing')).toBeNull();
    expect(resolveInitialRepository([ALPHA, BETA], null)).toBeNull();
    expect(resolveInitialRepository([], 'octo/alpha')).toBeNull();
  });
});
