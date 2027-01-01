import type { GitHubRepository } from '../shared/githubRepository';

export function findRepositoryByFullName(
  repositories: GitHubRepository[],
  fullName: string | null,
): GitHubRepository | null {
  if (!fullName) {
    return null;
  }

  const normalized = fullName.toLowerCase();
  return (
    repositories.find(
      (repository) => repository.fullName.toLowerCase() === normalized,
    ) ?? null
  );
}

export function resolveInitialRepository(
  repositories: GitHubRepository[],
  lastRepository: string | null,
): GitHubRepository | null {
  return findRepositoryByFullName(repositories, lastRepository);
}
