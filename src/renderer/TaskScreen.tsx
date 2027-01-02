import type {
  GitHubDataResult,
  GitHubIssue,
  GitHubTaskComment,
} from '../shared/githubRepository';
import {
  TASK_BLOCK_DEFINITIONS,
  type TaskBlockDefinition,
  type TaskContentKind,
} from '../shared/taskContent';
import {
  extractTaskCommentContent,
  type TaskCommentMarkerKind,
} from '../shared/taskContentMarkers';
import { getMissingRequiredMetadata } from '../shared/taskMetadata';
import { formatTaskNumber, stripTaskTitlePrefix } from '../shared/taskTitle';
import { FlashMessage } from './FlashMessage';
import { MarkdownPreview } from './MarkdownPreview';
import { formatDate, titleCase } from './formatting';

interface TaskScreenProps {
  commentsLoading: boolean;
  commentsResult: GitHubDataResult<GitHubTaskComment[]> | null;
  editingDisabled: boolean;
  issue: GitHubIssue;
  onAddComment: () => void;
  onEditBlock: (
    kind: TaskCommentMarkerKind,
    comment: GitHubTaskComment | null,
  ) => void;
  onEditComment: (comment: GitHubTaskComment) => void;
  onEditDescription: () => void;
  onEditMetadata: () => void;
  onRetryComments: () => void;
}

const DESCRIPTION_BLOCK = TASK_BLOCK_DEFINITIONS[0];
const TYPED_BLOCKS = TASK_BLOCK_DEFINITIONS.slice(1);

function blockLabel(kind: TaskContentKind): string {
  return (
    TASK_BLOCK_DEFINITIONS.find((block) => block.kind === kind)?.label ??
    titleCase(kind.replaceAll('_', ' '))
  );
}

function requirementLabel(requirement: TaskBlockDefinition['requirement']) {
  return titleCase(requirement);
}

export function TaskScreen({
  commentsLoading,
  commentsResult,
  editingDisabled,
  issue,
  onAddComment,
  onEditBlock,
  onEditComment,
  onEditDescription,
  onEditMetadata,
  onRetryComments,
}: TaskScreenProps) {
  const comments =
    !commentsLoading && commentsResult?.status === 'ok'
      ? commentsResult.data
      : [];
  const commentsPending = commentsLoading || commentsResult === null;
  const commentsLoaded = !commentsLoading && commentsResult?.status === 'ok';
  const kindCounts = new Map<TaskContentKind, number>();
  const missingMetadata = getMissingRequiredMetadata(issue);

  for (const comment of comments) {
    if (comment.markerStatus === 'valid') {
      kindCounts.set(comment.kind, (kindCounts.get(comment.kind) ?? 0) + 1);
    }
  }

  const visibleComments = comments.filter((comment) => {
    if (comment.markerStatus !== 'valid' || comment.kind === 'comment') {
      return true;
    }

    return (kindCounts.get(comment.kind) ?? 0) > 1;
  });

  return (
    <article className="panel issue-detail-panel">
      <header className="issue-detail-header">
        <div className="issue-title-row">
          <span className="issue-number">{formatTaskNumber(issue.number)}</span>
          <h2>{stripTaskTitlePrefix(issue.title)}</h2>
        </div>
        <div className="task-header-actions">
          <div className="issue-badges">
            <span className="badge">State: {titleCase(issue.state)}</span>
            <span className="badge">
              Type: {issue.issueType?.name ?? 'None'}
            </span>
            <span className="badge">
              Status: {issue.status?.name ?? 'None'}
            </span>
          </div>
          <button
            className="button button-secondary task-action-button"
            disabled={editingDisabled}
            onClick={onEditMetadata}
            type="button"
          >
            Edit metadata
          </button>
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

      {missingMetadata.length > 0 ? (
        <div className="task-metadata-warning">
          <FlashMessage
            action={
              <button
                className="button button-secondary"
                disabled={editingDisabled}
                onClick={onEditMetadata}
                type="button"
              >
                Edit metadata
              </button>
            }
            tone="warning"
          >
            This Task is incomplete. Missing required metadata:{' '}
            {missingMetadata.join(', ')}.
          </FlashMessage>
        </div>
      ) : null}

      <section className="issue-section">
        <div className="section-header">
          <div className="task-block-heading">
            <h3 className="section-label">{DESCRIPTION_BLOCK.label}</h3>
            <span
              className={`block-requirement block-requirement-${DESCRIPTION_BLOCK.requirement}`}
            >
              {requirementLabel(DESCRIPTION_BLOCK.requirement)}
            </span>
          </div>
          <button
            className="button button-secondary task-action-button"
            disabled={editingDisabled}
            onClick={onEditDescription}
            type="button"
          >
            {issue.body.trim().length > 0 ? 'Edit' : 'Add'}
          </button>
        </div>
        {issue.body.trim().length > 0 ? (
          <MarkdownPreview markdown={issue.body} />
        ) : (
          <p className="task-block-empty">No description.</p>
        )}
      </section>

      {commentsPending ? (
        <p className="task-content-status" role="status">
          Loading task blocks and comments…
        </p>
      ) : null}

      {!commentsPending && commentsResult?.status === 'error' ? (
        <div className="task-content-error">
          <FlashMessage
            action={
              <button
                className="button button-secondary"
                onClick={onRetryComments}
                type="button"
              >
                Try again
              </button>
            }
          >
            {commentsResult.error}
          </FlashMessage>
        </div>
      ) : null}

      {commentsLoaded ? (
        <>
          <div className="task-blocks">
            {TYPED_BLOCKS.map((block) => {
              const kind = block.kind as TaskCommentMarkerKind;
              const candidates = comments.filter(
                (comment) =>
                  comment.markerStatus === 'valid' && comment.kind === kind,
              );
              const canonical = candidates.length === 1 ? candidates[0] : null;
              const ambiguous = candidates.length > 1;

              return (
                <section className="issue-section" key={kind}>
                  <div className="section-header">
                    <div className="task-block-heading">
                      <h3 className="section-label">{block.label}</h3>
                      <span
                        className={`block-requirement block-requirement-${block.requirement}`}
                      >
                        {requirementLabel(block.requirement)}
                      </span>
                    </div>
                    {canonical ? (
                      <button
                        className="button button-secondary task-action-button"
                        disabled={editingDisabled}
                        onClick={() => onEditBlock(kind, canonical)}
                        type="button"
                      >
                        Edit
                      </button>
                    ) : ambiguous ? null : (
                      <button
                        className="button button-secondary task-action-button"
                        disabled={editingDisabled}
                        onClick={() => onEditBlock(kind, null)}
                        type="button"
                      >
                        Add
                      </button>
                    )}
                  </div>

                  {canonical ? (
                    <MarkdownPreview
                      markdown={extractTaskCommentContent(canonical.body)}
                    />
                  ) : ambiguous ? (
                    <FlashMessage tone="warning">
                      Several comments carry the {block.label} marker. Resolve
                      them on GitHub before editing this block.
                    </FlashMessage>
                  ) : (
                    <p className="task-block-empty">Not provided.</p>
                  )}
                </section>
              );
            })}
          </div>

          <section className="issue-section">
            <div className="section-header">
              <h3 className="section-label">
                Comments ({visibleComments.length})
              </h3>
              <button
                className="button button-secondary task-action-button"
                disabled={editingDisabled}
                onClick={onAddComment}
                type="button"
              >
                Add comment
              </button>
            </div>

            {issue.commentsCount > comments.length ? (
              <p className="muted">
                GitHub returned {comments.length} of {issue.commentsCount}{' '}
                comments.
              </p>
            ) : null}

            {visibleComments.length === 0 ? (
              <p className="muted">No comments.</p>
            ) : (
              <div className="comment-list">
                {visibleComments.map((comment) => {
                  const ambiguous =
                    comment.markerStatus === 'valid' &&
                    comment.kind !== 'comment' &&
                    (kindCounts.get(comment.kind) ?? 0) > 1;
                  const canEdit =
                    comment.markerStatus === 'none' &&
                    comment.kind === 'comment';
                  const commentContent =
                    comment.markerStatus === 'valid' &&
                    comment.kind !== 'comment'
                      ? extractTaskCommentContent(comment.body)
                      : comment.body;

                  return (
                    <article key={comment.id} className="comment">
                      <header className="comment-header">
                        <strong>
                          {comment.authorLogin
                            ? `@${comment.authorLogin}`
                            : 'Unknown account'}
                        </strong>
                        <div className="comment-header-actions">
                          <span>{formatDate(comment.createdAt)}</span>
                          {canEdit ? (
                            <button
                              className="task-inline-button"
                              disabled={editingDisabled}
                              onClick={() => onEditComment(comment)}
                              type="button"
                            >
                              Edit
                            </button>
                          ) : null}
                        </div>
                      </header>

                      {comment.markerStatus === 'invalid' ? (
                        <p className="task-marker-warning">
                          This comment has an unrecognized or malformed Task
                          marker and will not be edited automatically.
                        </p>
                      ) : ambiguous ? (
                        <p className="task-marker-warning">
                          This comment shares its {blockLabel(comment.kind)}{' '}
                          marker with another comment. Resolve the duplicate on
                          GitHub before editing.
                        </p>
                      ) : null}

                      {commentContent.trim().length > 0 ? (
                        <MarkdownPreview markdown={commentContent} />
                      ) : (
                        <p className="muted">No comment text.</p>
                      )}
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        </>
      ) : null}
    </article>
  );
}
