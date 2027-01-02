import { useEffect, useState } from 'react';

import type {
  GitHubDataResult,
  GitHubIssue,
  GitHubRepository,
  GitHubRepositoryOverview,
  GitHubTaskCreateInput,
  GitHubTaskComment,
  GitHubTaskMetadataInput,
} from '../shared/githubRepository';
import { TASK_BLOCK_DEFINITIONS } from '../shared/taskContent';
import { formatTaskNumber, stripTaskTitlePrefix } from '../shared/taskTitle';
import {
  extractTaskCommentContent,
  type TaskCommentMarkerKind,
} from '../shared/taskContentMarkers';
import { FlashMessage } from './FlashMessage';
import { RepositoryPickerDialog } from './RepositoryPickerDialog';
import { TaskEditorDialog } from './TaskEditorDialog';
import { TaskFormDialog, type TaskFormValues } from './TaskFormDialog';
import { TaskScreen } from './TaskScreen';
import { titleCase } from './formatting';
import { resolveInitialRepository } from './repositorySelection';

interface GitHubExplorerProps {
  onCloseRepositoryPicker: () => void;
  onRepositoryChange: (repository: GitHubRepository | null) => void;
  repositoryPickerOpen: boolean;
}

interface IssueListProps {
  createDisabled: boolean;
  issues: GitHubIssue[];
  onCreateTask: () => void;
  selectedIssueNumber: number | null;
  onSelectIssue: (issueNumber: number) => void;
}

type TaskEditorTarget =
  | { type: 'description' }
  | {
      type: 'typed-block';
      kind: TaskCommentMarkerKind;
      commentId: number | null;
    }
  | { type: 'comment'; commentId: number | null };

interface TaskEditorState {
  initialContent: string;
  target: TaskEditorTarget;
  title: string;
}

function taskBlockLabel(kind: TaskCommentMarkerKind): string {
  return (
    TASK_BLOCK_DEFINITIONS.find((block) => block.kind === kind)?.label ??
    titleCase(kind.replaceAll('_', ' '))
  );
}

function requestFailure(error: unknown): string {
  return error instanceof Error && error.message.length > 0
    ? error.message
    : 'The GitHub request failed. Try again.';
}

function IssueList({
  createDisabled,
  issues,
  onCreateTask,
  selectedIssueNumber,
  onSelectIssue,
}: IssueListProps) {
  const [query, setQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const typeValues = Array.from(
    new Set(issues.map((issue) => issue.issueType?.name ?? '')),
  ).sort((left, right) => left.localeCompare(right));
  const statusValues = Array.from(
    new Set(issues.map((issue) => issue.status?.name ?? '')),
  ).sort((left, right) => left.localeCompare(right));
  const normalizedQuery = query.trim().toLowerCase();
  const filteredIssues = issues.filter((issue) => {
    const displayTitle = stripTaskTitlePrefix(issue.title);
    const taskNumber = formatTaskNumber(issue.number);
    const matchesQuery =
      normalizedQuery.length === 0 ||
      [
        taskNumber,
        `#${issue.number}`,
        displayTitle,
        issue.title,
        issue.issueType?.name ?? '',
        issue.status?.name ?? '',
      ].some((value) => value.toLowerCase().includes(normalizedQuery));
    const matchesType =
      typeFilter === 'all' || (issue.issueType?.name ?? '') === typeFilter;
    const matchesStatus =
      statusFilter === 'all' || (issue.status?.name ?? '') === statusFilter;

    return matchesQuery && matchesType && matchesStatus;
  });

  return (
    <section className="panel issue-list-panel" aria-label="Tasks">
      <header className="panel-header">
        <h2>Tasks</h2>
        <span className="muted">
          {filteredIssues.length === issues.length
            ? issues.length
            : `${filteredIssues.length} of ${issues.length}`}
        </span>
      </header>

      <div className="task-list-actions">
        <button
          className="button button-primary task-create-button"
          disabled={createDisabled}
          onClick={onCreateTask}
          type="button"
        >
          New Task
        </button>
      </div>

      {issues.length > 0 ? (
        <div className="task-filters">
          <input
            aria-label="Search Tasks"
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search Tasks"
            type="search"
            value={query}
          />
          <select
            aria-label="Filter by type"
            onChange={(event) => setTypeFilter(event.target.value)}
            value={typeFilter}
          >
            <option value="all">All types</option>
            {typeValues.map((value) => (
              <option key={value || '__none__'} value={value}>
                {value || 'No type'}
              </option>
            ))}
          </select>
          <select
            aria-label="Filter by status"
            onChange={(event) => setStatusFilter(event.target.value)}
            value={statusFilter}
          >
            <option value="all">All statuses</option>
            {statusValues.map((value) => (
              <option key={value || '__none__'} value={value}>
                {value || 'No status'}
              </option>
            ))}
          </select>
        </div>
      ) : null}

      {issues.length === 0 ? (
        <p className="empty-copy">
          No Tasks were returned for this repository.
        </p>
      ) : filteredIssues.length === 0 ? (
        <p className="empty-copy">No Tasks match these filters.</p>
      ) : (
        <div className="issue-list">
          {filteredIssues.map((issue) => {
            const selected = issue.number === selectedIssueNumber;
            const displayTitle = stripTaskTitlePrefix(issue.title);

            return (
              <button
                key={issue.id}
                className={`issue-row${selected ? ' is-selected' : ''}`}
                type="button"
                aria-pressed={selected}
                title={displayTitle}
                onClick={() => onSelectIssue(issue.number)}
              >
                <span className="issue-row-top">
                  <span className="issue-number">
                    {formatTaskNumber(issue.number)}
                  </span>
                  <span className="issue-row-state">
                    {titleCase(issue.state)}
                  </span>
                </span>
                <span className="issue-row-title">{displayTitle}</span>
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
    GitHubTaskComment[]
  > | null>(null);
  const [commentsLoading, setCommentsLoading] = useState(false);
  const [commentsRequest, setCommentsRequest] = useState(0);
  const [editor, setEditor] = useState<TaskEditorState | null>(null);
  const [taskFormMode, setTaskFormMode] = useState<'create' | 'edit' | null>(
    null,
  );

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
      setTaskFormMode(null);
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
    setEditor(null);
    setTaskFormMode(null);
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
    setEditor(null);
    setTaskFormMode(null);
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

  const openDescriptionEditor = () => {
    if (!selectedIssue) {
      return;
    }

    setEditor({
      initialContent: selectedIssue.body,
      target: { type: 'description' },
      title:
        selectedIssue.body.trim().length > 0
          ? 'Edit Description'
          : 'Add Description',
    });
  };

  const openBlockEditor = (
    kind: TaskCommentMarkerKind,
    comment: GitHubTaskComment | null,
  ) => {
    setEditor({
      initialContent: comment ? extractTaskCommentContent(comment.body) : '',
      target: {
        type: 'typed-block',
        kind,
        commentId: comment?.id ?? null,
      },
      title: `${comment ? 'Edit' : 'Add'} ${taskBlockLabel(kind)}`,
    });
  };

  const openCommentEditor = (comment: GitHubTaskComment | null) => {
    setEditor({
      initialContent: comment?.body ?? '',
      target: { type: 'comment', commentId: comment?.id ?? null },
      title: comment ? 'Edit comment' : 'Add comment',
    });
  };

  const handleEditorSave = async (content: string): Promise<string | null> => {
    if (!selectedRepository || !selectedIssue || !editor) {
      return 'No Task is selected.';
    }

    if (content.trim().length === 0) {
      return 'Content cannot be empty.';
    }

    if (editor.target.type === 'description') {
      const result = await window.bpt.data.saveIssueDescription(
        selectedRepository.owner,
        selectedRepository.name,
        selectedIssue.number,
        content,
      );
      if (result.status === 'error') {
        return result.error;
      }

      setOverviewResult(result);
      return null;
    }

    const target = editor.target;
    const result = await window.bpt.data.saveTaskComment(
      selectedRepository.owner,
      selectedRepository.name,
      selectedIssue.number,
      target.commentId,
      target.type === 'typed-block' ? target.kind : 'comment',
      content,
    );
    if (result.status === 'error') {
      return result.error;
    }

    setCommentsResult(result);
    return null;
  };

  const handleTaskFormSubmit = async (
    values: TaskFormValues,
  ): Promise<string | null> => {
    if (!selectedRepository) {
      return 'No repository is selected.';
    }

    if (taskFormMode === 'create') {
      const input: GitHubTaskCreateInput = {
        description: values.description,
        effort: values.effort,
        priority: values.priority,
        status: values.status,
        title: values.title,
        type: values.type,
      };
      const result = await window.bpt.data.createTask(
        selectedRepository.owner,
        selectedRepository.name,
        input,
      );
      if (result.status === 'error') {
        return result.error;
      }

      setOverviewResult({
        status: 'ok',
        data: result.data.overview,
        source: result.source,
      });
      setSelectedIssueNumber(result.data.issueNumber);
      setCommentsResult(null);
      return null;
    }

    if (taskFormMode === 'edit') {
      if (!selectedIssue) {
        return 'No Task is selected.';
      }

      const input: GitHubTaskMetadataInput = {
        duplicateIssueId: values.duplicateIssueId,
        effort: values.effort,
        priority: values.priority,
        status: values.status,
        title: values.title,
        type: values.type,
      };
      const result = await window.bpt.data.saveTaskMetadata(
        selectedRepository.owner,
        selectedRepository.name,
        selectedIssue.number,
        input,
      );
      if (result.status === 'error') {
        return result.error;
      }

      setOverviewResult(result);
      return null;
    }

    return 'No Task form is open.';
  };

  const repositoriesError =
    repositoriesResult?.status === 'error' ? repositoriesResult.error : null;
  const overviewError =
    overviewResult?.status === 'error' ? overviewResult.error : null;
  const usingCachedData =
    (repositoriesResult?.status === 'ok' &&
      repositoriesResult.source === 'cache') ||
    (overviewResult?.status === 'ok' && overviewResult.source === 'cache') ||
    (commentsResult?.status === 'ok' && commentsResult.source === 'cache');
  const metadataComments =
    !commentsLoading && commentsResult?.status === 'ok'
      ? commentsResult.data
      : null;
  const metadataCommentsUnavailableMessage = metadataComments
    ? null
    : commentsLoading
      ? 'Task blocks are still loading. Wait for them to load before moving this Task to a closing status.'
      : commentsResult?.status === 'error'
        ? 'Task blocks could not be loaded, so this Task cannot be moved to a closing status yet.'
        : 'Task blocks are not available, so this Task cannot be moved to a closing status yet.';

  return (
    <div className="explorer">
      {usingCachedData ? (
        <FlashMessage tone="warning">
          GitHub could not be reached. Some data is being shown from the local
          cache.
        </FlashMessage>
      ) : null}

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
          <p>Loading Tasks…</p>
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
              createDisabled={usingCachedData}
              issues={overview.issues}
              onCreateTask={() => {
                setTaskFormMode('create');
              }}
              selectedIssueNumber={selectedIssueNumber}
              onSelectIssue={setSelectedIssueNumber}
            />
            {selectedIssue ? (
              <TaskScreen
                commentsLoading={commentsLoading}
                commentsResult={commentsResult}
                editingDisabled={usingCachedData}
                issue={selectedIssue}
                onAddComment={() => {
                  openCommentEditor(null);
                }}
                onEditBlock={openBlockEditor}
                onEditComment={openCommentEditor}
                onEditDescription={openDescriptionEditor}
                onEditMetadata={() => {
                  setTaskFormMode('edit');
                }}
                onRetryComments={handleRetryComments}
              />
            ) : (
              <section className="panel issue-detail-panel explorer-detail-empty">
                <p className="muted">
                  Select a Task to view its description, blocks, and comments.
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

      {editor ? (
        <TaskEditorDialog
          initialContent={editor.initialContent}
          onClose={() => {
            setEditor(null);
          }}
          onSave={handleEditorSave}
          title={editor.title}
        />
      ) : null}

      {overview && taskFormMode === 'create' ? (
        <TaskFormDialog
          capabilities={overview.capabilities}
          comments={null}
          commentsUnavailableMessage={null}
          issue={null}
          issues={overview.issues}
          mode="create"
          onClose={() => {
            setTaskFormMode(null);
          }}
          onSubmit={handleTaskFormSubmit}
        />
      ) : null}

      {overview && taskFormMode === 'edit' && selectedIssue ? (
        <TaskFormDialog
          capabilities={overview.capabilities}
          comments={metadataComments}
          commentsUnavailableMessage={metadataCommentsUnavailableMessage}
          issue={selectedIssue}
          issues={overview.issues}
          mode="edit"
          onClose={() => {
            setTaskFormMode(null);
          }}
          onSubmit={handleTaskFormSubmit}
        />
      ) : null}
    </div>
  );
}
