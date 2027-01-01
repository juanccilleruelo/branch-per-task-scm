import { useEffect, useRef, useState } from 'react';

import type { GitHubRepository } from '../shared/githubRepository';
import { RepositoryVisibilityIcon } from './RepositoryVisibilityIcon';

interface RepositoryPickerDialogProps {
  repositories: GitHubRepository[];
  repositoriesLoading: boolean;
  repositoriesError: string | null;
  selectedRepository: GitHubRepository | null;
  settingsError: string | null;
  onSelectRepository: (repository: GitHubRepository) => void;
  onRetryRepositories: () => void;
  onClose: () => void;
}

export function RepositoryPickerDialog({
  repositories,
  repositoriesLoading,
  repositoriesError,
  selectedRepository,
  settingsError,
  onSelectRepository,
  onRetryRepositories,
  onClose,
}: RepositoryPickerDialogProps) {
  const [filter, setFilter] = useState('');
  const filterInput = useRef<HTMLInputElement>(null);
  const normalizedFilter = filter.trim().toLowerCase();
  const visibleRepositories = repositories.filter((repository) =>
    repository.fullName.toLowerCase().includes(normalizedFilter),
  );

  useEffect(() => {
    filterInput.current?.focus();
  }, []);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [onClose]);

  return (
    <div
      className="modal-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <section
        aria-labelledby="repository-picker-title"
        aria-modal="true"
        className="repository-dialog"
        role="dialog"
      >
        <header className="dialog-header">
          <div>
            <p className="eyebrow">Repositories</p>
            <h2 id="repository-picker-title">Choose a repository</h2>
          </div>
          <button
            aria-label="Close repository picker"
            className="dialog-close"
            onClick={onClose}
            type="button"
          >
            ×
          </button>
        </header>

        <p className="dialog-copy">
          Only repositories with Issues enabled are listed. The selected
          repository opens automatically on the next launch.
        </p>

        <div className="dialog-search">
          <input
            aria-label="Filter repositories"
            onChange={(event) => setFilter(event.target.value)}
            placeholder="Filter repositories"
            ref={filterInput}
            type="search"
            value={filter}
          />
        </div>

        <div className="dialog-body">
          {repositoriesLoading ? (
            <p className="dialog-status" aria-live="polite">
              Loading repositories…
            </p>
          ) : repositoriesError ? (
            <div className="dialog-error">
              <p className="auth-error">{repositoriesError}</p>
              <button
                className="button button-secondary"
                onClick={onRetryRepositories}
                type="button"
              >
                Retry repositories
              </button>
            </div>
          ) : repositories.length === 0 ? (
            <p className="dialog-status">
              No repositories with Issues enabled were found.
            </p>
          ) : visibleRepositories.length === 0 ? (
            <p className="dialog-status">No repositories match this filter.</p>
          ) : (
            <div className="repository-options">
              {visibleRepositories.map((repository) => {
                const selected =
                  repository.fullName === selectedRepository?.fullName;

                return (
                  <button
                    aria-label={`${repository.fullName}, ${repository.isPrivate ? 'private' : 'public'} repository${selected ? ', current repository' : ''}`}
                    className={`repository-option${selected ? ' is-selected' : ''}`}
                    key={repository.id}
                    onClick={() => onSelectRepository(repository)}
                    type="button"
                  >
                    <RepositoryVisibilityIcon
                      isPrivate={repository.isPrivate}
                    />
                    <span className="repository-option-main">
                      <span className="repository-option-name">
                        {repository.fullName}
                      </span>
                      <span className="repository-option-meta">
                        {repository.isPrivate ? 'Private' : 'Public'} repository
                      </span>
                    </span>
                    {selected ? (
                      <span className="repository-option-current">Current</span>
                    ) : null}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {settingsError ? (
          <p className="auth-error dialog-settings-error">{settingsError}</p>
        ) : null}
      </section>
    </div>
  );
}
