import { useEffect, useState } from 'react';

import type {
  GitHubIssue,
  GitHubRepositoryCapabilities,
  GitHubTaskComment,
} from '../shared/githubRepository';
import {
  TASK_EFFORT_FIELD_NAME,
  TASK_PRIORITY_FIELD_NAME,
  getAvailableIssueStatuses,
  getAvailableIssueTypes,
  getCreationIssueStatuses,
  getIssueFieldValue,
  getMissingRequiredBlocks,
  getTaskFieldDefinition,
  isDuplicateIssueStatus,
  requiresClosingBlockCheck,
  requiresDuplicateIssueTarget,
} from '../shared/taskMetadata';
import { stripTaskTitlePrefix } from '../shared/taskTitle';
import { FlashMessage } from './FlashMessage';
import { MarkdownPreview } from './MarkdownPreview';

export interface TaskFormValues {
  description: string;
  duplicateIssueId: number | null;
  effort: string;
  priority: string;
  status: string;
  title: string;
  type: string;
}

interface TaskFormDialogProps {
  capabilities: GitHubRepositoryCapabilities;
  comments: GitHubTaskComment[] | null;
  commentsUnavailableMessage: string | null;
  issue: GitHubIssue | null;
  issues: GitHubIssue[];
  mode: 'create' | 'edit';
  onClose: () => void;
  onSubmit: (values: TaskFormValues) => Promise<string | null>;
}

function RequiredLabel({ label }: { label: string }) {
  return (
    <span className="task-form-label">
      {label}
      <span className="task-form-required">Required</span>
    </span>
  );
}

export function TaskFormDialog({
  capabilities,
  comments,
  commentsUnavailableMessage,
  issue,
  issues,
  mode,
  onClose,
  onSubmit,
}: TaskFormDialogProps) {
  const types = getAvailableIssueTypes(capabilities);
  const statuses =
    mode === 'create'
      ? getCreationIssueStatuses(capabilities)
      : getAvailableIssueStatuses(capabilities);
  const priorityDefinition = getTaskFieldDefinition(
    capabilities,
    TASK_PRIORITY_FIELD_NAME,
  );
  const effortDefinition = getTaskFieldDefinition(
    capabilities,
    TASK_EFFORT_FIELD_NAME,
  );
  const priorityOptions = priorityDefinition?.field.options ?? [];
  const effortOptions = effortDefinition?.field.options ?? [];
  const currentType = issue?.issueType?.name ?? '';
  const currentPriority = issue
    ? getIssueFieldValue(issue, TASK_PRIORITY_FIELD_NAME)
    : '';
  const currentEffort = issue
    ? getIssueFieldValue(issue, TASK_EFFORT_FIELD_NAME)
    : '';
  const currentStatus = issue?.status?.name ?? '';

  const [title, setTitle] = useState(
    issue ? stripTaskTitlePrefix(issue.title) : '',
  );
  const [type, setType] = useState(
    types.some((item) => item.name === currentType) ? currentType : '',
  );
  const [effort, setEffort] = useState(
    effortOptions.some((item) => item.name === currentEffort)
      ? currentEffort
      : '',
  );
  const [priority, setPriority] = useState(
    priorityOptions.some((item) => item.name === currentPriority)
      ? currentPriority
      : '',
  );
  const [status, setStatus] = useState(
    statuses.some((item) => item.name === currentStatus) ? currentStatus : '',
  );
  const [description, setDescription] = useState('');
  const [duplicateIssueId, setDuplicateIssueId] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !saving) {
        event.preventDefault();
        onClose();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [onClose, saving]);

  const problems: string[] = [];

  if (capabilities.issueTypes.status !== 'available') {
    problems.push(capabilities.issueTypes.message);
  } else if (types.length === 0) {
    problems.push('No enabled issue types are available in this repository.');
  }

  if (capabilities.issueFields.status !== 'available') {
    problems.push(capabilities.issueFields.message);
  } else {
    if (!priorityDefinition) {
      problems.push(
        'GitHub did not return a usable Priority issue field for this repository.',
      );
    } else if (priorityOptions.length === 0) {
      problems.push(
        'The Priority issue field has no selectable options in this repository.',
      );
    }

    if (!effortDefinition) {
      problems.push(
        'GitHub did not return a usable Effort issue field for this repository.',
      );
    } else if (effortOptions.length === 0) {
      problems.push(
        'The Effort issue field has no selectable options in this repository.',
      );
    }
  }

  if (capabilities.issueStatuses.status !== 'available') {
    problems.push(capabilities.issueStatuses.message);
  } else if (statuses.length === 0) {
    problems.push(
      mode === 'create'
        ? 'No open GitHub issue statuses are available for new Tasks.'
        : 'No GitHub issue statuses are available in this repository.',
    );
  }

  const targetStatus = statuses.find((item) => item.name === status) ?? null;
  const blockGuardRequired =
    mode === 'edit' && issue && targetStatus
      ? requiresClosingBlockCheck(issue, targetStatus)
      : false;
  const duplicateRequired =
    mode === 'edit' && issue && targetStatus
      ? requiresDuplicateIssueTarget(issue, targetStatus)
      : false;
  const duplicateOptions = issue
    ? issues.filter((candidate) => candidate.id !== issue.id)
    : [];
  const duplicateValid =
    !duplicateRequired ||
    duplicateOptions.some(
      (candidate) => String(candidate.id) === duplicateIssueId,
    );
  const fieldsValid =
    title.trim().length > 0 &&
    types.some((item) => item.name === type) &&
    effortOptions.some((item) => item.name === effort) &&
    priorityOptions.some((item) => item.name === priority) &&
    statuses.some((item) => item.name === status);
  let closingMessage: string | null = null;

  if (blockGuardRequired && issue) {
    if (comments === null) {
      closingMessage =
        commentsUnavailableMessage ??
        'Task blocks are not available yet, so this Task cannot be closed.';
    } else {
      const missingBlocks = getMissingRequiredBlocks(issue.body, comments);
      if (missingBlocks.length > 0) {
        closingMessage = `This Task cannot be closed yet. Missing required blocks: ${missingBlocks.join(', ')}.`;
      }
    }
  }

  const preserveDuplicateLink =
    mode === 'edit' &&
    issue &&
    targetStatus &&
    !duplicateRequired &&
    isDuplicateIssueStatus(targetStatus) &&
    currentStatus === targetStatus.name;
  const canSubmit =
    !saving &&
    problems.length === 0 &&
    fieldsValid &&
    duplicateValid &&
    closingMessage === null;

  const handleStatusChange = (nextStatus: string) => {
    setStatus(nextStatus);
    const nextDefinition =
      statuses.find((item) => item.name === nextStatus) ?? null;
    if (
      !issue ||
      !nextDefinition ||
      !requiresDuplicateIssueTarget(issue, nextDefinition)
    ) {
      setDuplicateIssueId('');
    }
  };

  const handleSubmit = async () => {
    if (!canSubmit) {
      return;
    }

    setSaving(true);
    setError(null);

    try {
      const message = await onSubmit({
        description,
        duplicateIssueId:
          duplicateRequired && duplicateIssueId.length > 0
            ? Number(duplicateIssueId)
            : null,
        effort,
        priority,
        status,
        title,
        type,
      });
      if (message) {
        setError(message);
      } else {
        onClose();
      }
    } catch (submitError) {
      setError(
        submitError instanceof Error
          ? submitError.message
          : 'Could not save this Task.',
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="modal-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !saving) {
          onClose();
        }
      }}
      role="presentation"
    >
      <section
        aria-labelledby="task-form-title"
        aria-modal="true"
        className="repository-dialog task-editor-dialog task-form-dialog"
        role="dialog"
      >
        <header className="dialog-header">
          <div>
            <p className="eyebrow">Task</p>
            <h2 id="task-form-title">
              {mode === 'create' ? 'New Task' : 'Edit metadata'}
            </h2>
          </div>
          <button
            aria-label="Close Task form"
            className="dialog-close"
            disabled={saving}
            onClick={onClose}
            type="button"
          >
            ×
          </button>
        </header>

        <div className="task-editor-body">
          {error ? <FlashMessage>{error}</FlashMessage> : null}
          {problems.length > 0 ? (
            <FlashMessage tone="warning">
              <ul className="task-form-issues">
                {problems.map((problem) => (
                  <li key={problem}>{problem}</li>
                ))}
              </ul>
            </FlashMessage>
          ) : null}

          <div className="task-form-grid">
            <label className="task-form-field task-form-field-wide">
              <RequiredLabel label="Title" />
              <input
                autoFocus
                disabled={saving}
                maxLength={256}
                onChange={(event) => setTitle(event.target.value)}
                spellCheck
                type="text"
                value={title}
              />
            </label>

            <label className="task-form-field">
              <RequiredLabel label="Type" />
              <select
                disabled={saving || types.length === 0}
                onChange={(event) => setType(event.target.value)}
                value={type}
              >
                <option value="">Select type</option>
                {types.map((item) => (
                  <option key={item.id} value={item.name}>
                    {item.name}
                  </option>
                ))}
              </select>
            </label>

            <label className="task-form-field">
              <RequiredLabel label="Effort" />
              <select
                disabled={saving || effortOptions.length === 0}
                onChange={(event) => setEffort(event.target.value)}
                value={effort}
              >
                <option value="">Select effort</option>
                {effortOptions.map((option) => (
                  <option key={option.id} value={option.name}>
                    {option.name}
                  </option>
                ))}
              </select>
            </label>

            <label className="task-form-field">
              <RequiredLabel label="Priority" />
              <select
                disabled={saving || priorityOptions.length === 0}
                onChange={(event) => setPriority(event.target.value)}
                value={priority}
              >
                <option value="">Select priority</option>
                {priorityOptions.map((option) => (
                  <option key={option.id} value={option.name}>
                    {option.name}
                  </option>
                ))}
              </select>
            </label>

            <label className="task-form-field">
              <RequiredLabel label="Status" />
              <select
                disabled={saving || statuses.length === 0}
                onChange={(event) => handleStatusChange(event.target.value)}
                value={status}
              >
                <option value="">
                  {mode === 'create'
                    ? 'Select an open status'
                    : 'Select a status'}
                </option>
                {statuses.map((item) => (
                  <option key={item.id} value={item.name}>
                    {item.name}
                  </option>
                ))}
              </select>
            </label>

            {duplicateRequired ? (
              <label className="task-form-field task-form-field-wide">
                <RequiredLabel label="Duplicate of" />
                <select
                  disabled={saving || duplicateOptions.length === 0}
                  onChange={(event) => setDuplicateIssueId(event.target.value)}
                  value={duplicateIssueId}
                >
                  <option value="">Select the duplicate Task</option>
                  {duplicateOptions.map((candidate) => (
                    <option key={candidate.id} value={String(candidate.id)}>
                      #{candidate.number} {candidate.title}
                    </option>
                  ))}
                </select>
                {duplicateOptions.length === 0 ? (
                  <span className="task-form-hint">
                    No other Tasks are available in this repository.
                  </span>
                ) : null}
              </label>
            ) : null}
          </div>

          {preserveDuplicateLink ? (
            <p className="task-form-hint">
              The current duplicate link is preserved because the status is
              unchanged.
            </p>
          ) : null}

          {closingMessage ? (
            <FlashMessage tone="warning">{closingMessage}</FlashMessage>
          ) : null}

          {mode === 'create' ? (
            <section className="task-form-description">
              <div className="task-form-description-heading">
                <span className="task-form-label">
                  Description
                  <span className="task-form-required required-to-close">
                    Required to close
                  </span>
                </span>
              </div>
              <div className="task-editor-grid">
                <label className="task-editor-pane">
                  <span className="task-editor-pane-label">
                    Markdown source
                  </span>
                  <textarea
                    className="task-editor-source task-form-textarea"
                    disabled={saving}
                    onChange={(event) => setDescription(event.target.value)}
                    spellCheck
                    value={description}
                  />
                </label>
                <div className="task-editor-pane">
                  <span className="task-editor-pane-label">Preview</span>
                  <div className="task-editor-preview">
                    {description.trim().length > 0 ? (
                      <MarkdownPreview markdown={description} />
                    ) : (
                      <p className="muted">Nothing to preview.</p>
                    )}
                  </div>
                </div>
              </div>
              <p className="task-form-hint">
                Description is optional now but is a required block before the
                Task can be closed.
              </p>
            </section>
          ) : null}
        </div>

        <footer className="dialog-actions">
          <button
            className="button button-secondary"
            disabled={saving}
            onClick={onClose}
            type="button"
          >
            Cancel
          </button>
          <button
            className="button button-primary"
            disabled={!canSubmit}
            onClick={() => {
              void handleSubmit();
            }}
            type="button"
          >
            {saving ? 'Saving…' : mode === 'create' ? 'Create Task' : 'Save'}
          </button>
        </footer>
      </section>
    </div>
  );
}
