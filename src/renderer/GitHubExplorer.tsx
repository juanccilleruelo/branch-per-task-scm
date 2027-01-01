import { useEffect, useState } from 'react';

import type {
  GitHubComment,
  GitHubDataResult,
  GitHubIssue,
  GitHubRepository,
  GitHubRepositoryOverview,
} from '../shared/githubRepository';
import { FlashMessage } from './FlashMessage';
import { RepositoryPickerDialog } from './RepositoryPickerDialog';
import { resolveInitialRepository } from './repositorySelection';

interface GitHubExplorerProps {
  onCloseRepositoryPicker: () => void;
  onRepositoryChange: (repository: GitHubRepository | null) => void;
  repositoryPickerOpen: boolean;
}

interface IssueListProps {
  issues: GitHubIssue[];
  selectedIssueNumber: number | null;
  onSelectIssue: (issueNumber: number) => void;
}

interface IssueDetailProps {
  issue: GitHubIssue;
  commentsResult: GitHubDataResult<GitHubComment[]> | null;
  commentsLoading: boolean;
  onRetryComments: () => void;
}

const dateFormatter = new Intl.DateTimeFormat('en', {
  dateStyle: 'medium',
  timeStyle: 'short',
});

function formatDate(value: string): string {
  const timestamp = Date.parse(value);
  return Number.isFinite(timestamp)
    ? dateFormatter.format(new Date(timestamp))
    : value;
}

function titleCase(value: string): string {
  return value.length > 0
    ? `${value[0]?.toUpperCase() ?? ''}${value.slice(1)}`
    : value;
}

function requestFailure(error: unknown): string {
  return error instanceof Error && error.message.length > 0
    ? error.message
    : 'The GitHub request failed. Try again.';
}

function IssueList({
  issues,
  selectedIssueNumber,
  onSelectIssue,
}: IssueListProps) {
  return (
    <section className="panel issue-list-panel" aria-label="Issues">
      <header className="panel-header">
        <h2>Issues</h2>
        <span className="muted">{issues.length}</span>
      </header>
      {issues.length === 0 ? (
        <p className="empty-copy">
          No issues were returned for this repository.
        </p>
      ) : (
        <div className="issue-list">
          {issues.map((issue) => {
            const selected = issue.number === selectedIssueNumber;

            return (
              <button
                key={issue.id}
                className={`issue-row${selected ? ' is-selected' : ''}`}
                type="button"
                aria-pressed={selected}
                title={issue.title}
                onClick={() => onSelectIssue(issue.number)}
              >
                <span className="issue-row-top">
                  <span className="issue-number">#{issue.number}</span>
                  <span className="issue-row-state">
                    {titleCase(issue.state)}
                  </span>
                </span>
                <span className="issue-row-title">{issue.title}</span>
                <span className="issue-row-meta">
                  {issue.issueType?.name ?? 'No type'}
                  {' · '}
                  {issue.status?.name ?? 'No status'}
                </span>
              </button>
            );
          })}
        </div>
      )}
    </section>
  );
}

function IssueDetail({
  issue,
  commentsResult,
  commentsLoading,
  onRetryComments,
}: IssueDetailProps) {
  const comments = commentsResult?.status === 'ok' ? commentsResult.data : [];
  const commentsPending = commentsLoading || commentsResult === null;
  const commentsLabel = commentsPending
    ? 'Comments'
    : issue.commentsCount > comments.length
      ? `Comments (${comments.length} of ${issue.commentsCount})`
      : `Comments (${comments.length})`;

  return (
    <article className="panel issue-detail-panel">
      <header className="issue-detail-header">
        <div className="issue-title-row">
          <span className="issue-number">#{issue.number}</span>
          <h2>{issue.title}</h2>
        </div>
        <div className="issue-badges">
          <span className="badge">State: {titleCase(issue.state)}</span>
          <span className="badge">Type: {issue.issueType?.name ?? 'None'}</span>
          <span className="badge">Status: {issue.status?.name ?? 'None'}</span>
        </div>
        <p className="issue-byline">
          {issue.authorLogin
            ? `By @${issue.authorLogin}`
            : 'By an unknown account'}
          {' · '}
          Updated {formatDate(issue.updatedAt)}
        </p>
      </header>

      {issue.fieldValues.length > 0 ? (
        <dl className="issue-field-values">
          {issue.fieldValues.map((fieldValue) => (
            <div key={fieldValue.fieldId}>
              <dt>{fieldValue.fieldName ?? `Field ${fieldValue.fieldId}`}</dt>
              <dd>{fieldValue.displayValue || 'No value'}</dd>
            </div>
          ))}
        </dl>
      ) : null}

      <section className="issue-section">
        <h3 className="section-label">Description</h3>
        <pre className="body-text">
          {issue.body.length > 0 ? issue.body : 'No description.'}
        </pre>
      </section>

      <section className="issue-section">
        <h3 className="section-label">{commentsLabel}</h3>
        {commentsPending ? (
          <p className="muted">Loading comments…</p>
        ) : commentsResult?.status === 'error' ? (
          <FlashMessage
            action={
              <button
                className="button button-secondary"
                type="button"
                onClick={onRetryComments}
              >
                Try again
              </button>
            }
          >
            {commentsResult.error}
          </FlashMessage>
        ) : comments.length === 0 ? (
          <p className="muted">No comments.</p>
        ) : (
          <>
            {issue.commentsCount > comments.length ? (
              <p className="muted">
                Showing {comments.length} of {issue.commentsCount} comments.
              </p>
            ) : null}
            <div className="comment-list">
              {comments.map((comment) => (
                <article key={comment.id} className="comment">
                  <header className="comment-header">
                    <strong>
                      {comment.authorLogin
                        ? `@${comment.authorLogin}`
                        : 'Unknown account'}
                    </strong>
                    <span>{formatDate(comment.createdAt)}</span>
                  </header>
                  <pre className="body-text comment-body">
                    {comment.body.length > 0
                      ? comment.body
                      : 'No comment text.'}
                  </pre>
                </article>
              ))}
            </div>
          </>
        )}
      </section>
    </article>
  );
}

export function GitHubExplorer({
  onCloseRepositoryPicker,
  onRepositoryChange,
  repositoryPickerOpen,
}: GitHubExplorerProps) {
  const [repositoriesResult, setRepositoriesResult] = useState<GitHubDataResult<
    GitHubRepository[]
  > | null>(null);
  const [repositoriesLoading, setRepositoriesLoading] = useState(true);
  const [repositoriesRequest, setRepositoriesRequest] = useState(0);
  const [lastRepository, setLastRepository] = useState<string | null>(null);
  const [preferencesLoaded, setPreferencesLoaded] = useState(false);
  const [settingsError, setSettingsError] = useState<string | null>(null);
  const [selectedRepository, setSelectedRepository] =
    useState<GitHubRepository | null>(null);
  const [overviewResult, setOverviewResult] =
    useState<GitHubDataResult<GitHubRepositoryOverview> | null>(null);
  const [overviewLoading, setOverviewLoading] = useState(false);
  const [overviewRequest, setOverviewRequest] = useState(0);
  const [selectedIssueNumber, setSelectedIssueNumber] = useState<number | null>(
    null,
  );
  const [commentsResult, setCommentsResult] = useState<GitHubDataResult<
    GitHubComment[]
  > | null>(null);
  const [commentsLoading, setCommentsLoading] = useState(false);
  const [commentsRequest, setCommentsRequest] = useState(0);

  const repositories =
    repositoriesResult?.status === 'ok' ? repositoriesResult.data : [];
  const overview = overviewResult?.status === 'ok' ? overviewResult.data : null;
  const selectedIssue =
    overview && selectedIssueNumber !== null
      ? (overview.issues.find(
          (issue) => issue.number === selectedIssueNumber,
        ) ?? null)
      : null;

  useEffect(() => {
    let active = true;
    setRepositoriesLoading(true);
    setRepositoriesResult(null);

    void window.bpt.data
      .listRepositories()
      .then((result) => {
        if (active) {
          setRepositoriesResult(result);
        }
      })
      .catch((error: unknown) => {
        if (active) {
          setRepositoriesResult({
            status: 'error',
            error: requestFailure(error),
          });
        }
      })
      .finally(() => {
        if (active) {
          setRepositoriesLoading(false);
        }
      });

    return () => {
      active = false;
    };
  }, [repositoriesRequest]);

  useEffect(() => {
    let active = true;

    void window.bpt.settings
      .get()
      .then((settings) => {
        if (active) {
          setLastRepository(settings.lastRepository);
        }
      })
      .catch((error: unknown) => {
        if (active) {
          console.error('Could not load the last repository setting.', error);
          setSettingsError('Could not load the last repository setting.');
        }
      })
      .finally(() => {
        if (active) {
          setPreferencesLoaded(true);
        }
      });

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (repositoriesResult?.status !== 'ok' || !selectedRepository) {
      return;
    }

    if (
      !repositoriesResult.data.some(
        (repository) => repository.fullName === selectedRepository.fullName,
      )
    ) {
      setSelectedRepository(null);
      setSelectedIssueNumber(null);
    }
  }, [repositoriesResult, selectedRepository]);

  useEffect(() => {
    if (
      !preferencesLoaded ||
      selectedRepository !== null ||
      repositoriesResult?.status !== 'ok'
    ) {
      return;
    }

    const initialRepository = resolveInitialRepository(
      repositoriesResult.data,
      lastRepository,
    );

    if (initialRepository) {
      setSelectedRepository(initialRepository);
      setSelectedIssueNumber(null);
    }
  }, [
    lastRepository,
    preferencesLoaded,
    repositoriesResult,
    selectedRepository,
  ]);

  useEffect(() => {
    if (!selectedRepository) {
      setOverviewResult(null);
      setOverviewLoading(false);
      return;
    }

    let active = true;
    setOverviewResult(null);
    setOverviewLoading(true);

    void window.bpt.data
      .loadRepository(selectedRepository.owner, selectedRepository.name)
      .then((result) => {
        if (active) {
          setOverviewResult(result);
        }
      })
      .catch((error: unknown) => {
        if (active) {
          setOverviewResult({
            status: 'error',
            error: requestFailure(error),
          });
        }
      })
      .finally(() => {
        if (active) {
          setOverviewLoading(false);
        }
      });

    return () => {
      active = false;
    };
  }, [selectedRepository, overviewRequest]);

  useEffect(() => {
    if (overviewResult?.status !== 'ok' || selectedIssueNumber !== null) {
      return;
    }

    const firstIssue = overviewResult.data.issues[0];
    if (firstIssue) {
      setSelectedIssueNumber(firstIssue.number);
    }
  }, [overviewResult, selectedIssueNumber]);

  useEffect(() => {
    if (!selectedRepository || selectedIssueNumber === null) {
      setCommentsResult(null);
      setCommentsLoading(false);
      return;
    }

    let active = true;
    setCommentsResult(null);
    setCommentsLoading(true);

    void window.bpt.data
      .listComments(
        selectedRepository.owner,
        selectedRepository.name,
        selectedIssueNumber,
      )
      .then((result) => {
        if (active) {
          setCommentsResult(result);
        }
      })
      .catch((error: unknown) => {
        if (active) {
          setCommentsResult({
            status: 'error',
            error: requestFailure(error),
          });
        }
      })
      .finally(() => {
        if (active) {
          setCommentsLoading(false);
        }
      });

    return () => {
      active = false;
    };
  }, [selectedRepository, selectedIssueNumber, commentsRequest]);

  useEffect(() => {
    onRepositoryChange(selectedRepository);
  }, [onRepositoryChange, selectedRepository]);

  const handleSelectRepository = (repository: GitHubRepository) => {
    setSelectedRepository(repository);
    setSelectedIssueNumber(null);
    setOverviewResult(null);
    setOverviewLoading(true);
    setCommentsResult(null);
    setLastRepository(repository.fullName);
    setSettingsError(null);
    onCloseRepositoryPicker();

    void window.bpt.settings
      .setLastRepository(repository.fullName)
      .then((settings) => {
        setLastRepository(settings.lastRepository);
      })
      .catch((error: unknown) => {
        console.error('Could not save the last repository.', error);
        setSettingsError('Could not save the last repository.');
      });
  };

  const handleReloadRepository = () => {
    setSelectedIssueNumber(null);
    setCommentsResult(null);
    setOverviewResult(null);
    setOverviewLoading(true);
    setOverviewRequest((current) => current + 1);
  };

  const handleRetryRepositories = () => {
    setRepositoriesRequest((current) => current + 1);
  };

  const handleRetryComments = () => {
    setCommentsRequest((current) => current + 1);
  };

  const repositoriesError =
    repositoriesResult?.status === 'error' ? repositoriesResult.error : null;
  const overviewError =
    overviewResult?.status === 'error' ? overviewResult.error : null;

  return (
    <div className="explorer">
      {settingsError ? <FlashMessage>{settingsError}</FlashMessage> : null}

      {repositoriesError ? (
        <FlashMessage
          action={
            <button
              className="button button-secondary"
              type="button"
              onClick={handleRetryRepositories}
            >
              Try again
            </button>
          }
        >
          {repositoriesError}
        </FlashMessage>
      ) : null}

      {!selectedRepository && repositoriesLoading ? (
        <section className="panel explorer-message" aria-live="polite">
          <h2>Loading repositories…</h2>
          <p>Reading the repositories available to your GitHub account.</p>
        </section>
      ) : null}

      {!selectedRepository &&
      preferencesLoaded &&
      !repositoriesLoading &&
      repositoriesResult?.status === 'ok' &&
      repositories.length > 0 ? (
        <section className="panel explorer-message">
          <h2>Select a repository</h2>
          <p>
            Use the repository selector in the top bar to load issues and
            comments for a repository.
          </p>
        </section>
      ) : null}

      {!selectedRepository &&
      !repositoriesLoading &&
      repositoriesResult?.status === 'ok' &&
      repositories.length === 0 ? (
        <section className="panel explorer-message">
          <h2>No repositories available</h2>
          <p>No repositories with Issues enabled were found.</p>
        </section>
      ) : null}

      {selectedRepository && overviewLoading ? (
        <section className="panel explorer-message" aria-live="polite">
          <h2>{selectedRepository.fullName}</h2>
          <p>Loading issues…</p>
        </section>
      ) : null}

      {selectedRepository && overviewError ? (
        <FlashMessage
          action={
            <button
              className="button button-secondary"
              type="button"
              onClick={handleReloadRepository}
            >
              Try again
            </button>
          }
        >
          {overviewError}
        </FlashMessage>
      ) : null}

      {overview ? (
        <>
          <div className="explorer-grid">
            <IssueList
              issues={overview.issues}
              selectedIssueNumber={selectedIssueNumber}
              onSelectIssue={setSelectedIssueNumber}
            />
            {selectedIssue ? (
              <IssueDetail
                issue={selectedIssue}
                commentsResult={commentsResult}
                commentsLoading={commentsLoading}
                onRetryComments={handleRetryComments}
              />
            ) : (
              <section className="panel issue-detail-panel explorer-detail-empty">
                <p className="muted">
                  Select an issue to view its description and comments.
                </p>
              </section>
            )}
          </div>
        </>
      ) : null}

      {repositoryPickerOpen ? (
        <RepositoryPickerDialog
          onClose={onCloseRepositoryPicker}
          onRetryRepositories={handleRetryRepositories}
          onSelectRepository={handleSelectRepository}
          repositories={repositories}
          repositoriesError={repositoriesError}
          repositoriesLoading={repositoriesLoading}
          selectedRepository={selectedRepository}
          settingsError={settingsError}
        />
      ) : null}
    </div>
  );
}
