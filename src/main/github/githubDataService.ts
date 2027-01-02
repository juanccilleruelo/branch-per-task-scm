import type { TaskCache } from '../cache/taskCache';
import type {
  GitHubComment,
  GitHubDataResult,
  GitHubIssue,
  GitHubIssueFieldValueInput,
  GitHubIssueStatus,
  GitHubRepository,
  GitHubRepositoryCapabilities,
  GitHubRepositoryOverview,
  GitHubTaskCreateInput,
  GitHubTaskCreationResult,
  GitHubTaskComment,
  GitHubTaskMetadataInput,
} from '../../shared/githubRepository';
import type { TaskContentKind } from '../../shared/taskContent';
import { formatTaskTitle, stripTaskTitlePrefix } from '../../shared/taskTitle';
import {
  TASK_EFFORT_FIELD_NAME,
  TASK_PRIORITY_FIELD_NAME,
  getMissingRequiredBlocks,
  getTaskCapabilitiesProblem,
  isClosingIssueStatus,
  requiresClosingBlockCheck,
  requiresDuplicateIssueTarget,
  resolveIssueStatus,
  resolveTaskFieldValue,
  resolveTaskIssueType,
} from '../../shared/taskMetadata';
import {
  TASK_COMMENT_MARKER_KINDS,
  classifyTaskCommentMarkers,
  formatTaskCommentBody,
  type TaskCommentMarkerKind,
} from '../../shared/taskContentMarkers';
import { GitHubApiError, errorMessage } from './apiError';
import type { GitHubRepositoryGateway } from './repositoryGateway';

export interface GitHubRepositoryDataSource {
  listRepositories(): Promise<GitHubDataResult<GitHubRepository[]>>;
  loadRepository(
    owner: string,
    name: string,
  ): Promise<GitHubDataResult<GitHubRepositoryOverview>>;
  listComments(
    owner: string,
    name: string,
    issueNumber: number,
  ): Promise<GitHubDataResult<GitHubTaskComment[]>>;
  saveIssueDescription(
    owner: string,
    name: string,
    issueNumber: number,
    body: string,
  ): Promise<GitHubDataResult<GitHubRepositoryOverview>>;
  saveTaskComment(
    owner: string,
    name: string,
    issueNumber: number,
    commentId: number | null,
    kind: TaskContentKind,
    content: string,
  ): Promise<GitHubDataResult<GitHubTaskComment[]>>;
  createTask(
    owner: string,
    name: string,
    input: GitHubTaskCreateInput,
  ): Promise<GitHubDataResult<GitHubTaskCreationResult>>;
  saveTaskMetadata(
    owner: string,
    name: string,
    issueNumber: number,
    input: GitHubTaskMetadataInput,
  ): Promise<GitHubDataResult<GitHubRepositoryOverview>>;
}

export interface GitHubDataServiceOptions {
  cache: TaskCache;
  gateway: Pick<
    GitHubRepositoryGateway,
    | 'listRepositories'
    | 'loadRepository'
    | 'listComments'
    | 'updateIssueBody'
    | 'createComment'
    | 'updateComment'
    | 'createIssue'
    | 'updateIssueMetadata'
    | 'updateIssueTitle'
  >;
}

function isNetworkError(error: unknown): boolean {
  return error instanceof GitHubApiError && error.code === 'network';
}

function classifyGitHubComments(
  comments: GitHubComment[],
): GitHubTaskComment[] {
  const classifications = classifyTaskCommentMarkers(
    comments.map((comment) => comment.body),
  );

  return comments.map((comment, index) => ({
    ...comment,
    ...classifications[index],
  }));
}

function isTaskCommentKind(
  kind: TaskContentKind,
): kind is TaskContentKind & ('comment' | TaskCommentMarkerKind) {
  return (
    kind === 'comment' ||
    (TASK_COMMENT_MARKER_KINDS as readonly string[]).includes(kind)
  );
}

interface ResolvedTaskMetadata {
  fieldValues: GitHubIssueFieldValueInput[];
  status: GitHubIssueStatus;
  title: string;
  type: string;
}

function resolveTaskMetadataInput(
  capabilities: GitHubRepositoryCapabilities,
  input: Pick<
    GitHubTaskCreateInput,
    'effort' | 'priority' | 'status' | 'title' | 'type'
  >,
  mode: 'create' | 'edit',
): ResolvedTaskMetadata | { error: string } {
  const title = stripTaskTitlePrefix(input.title);
  if (title.length === 0) {
    return { error: 'A Task title is required.' };
  }

  const type = resolveTaskIssueType(capabilities, input.type);
  if (!type) {
    return {
      error: 'Select an issue type that is available in this repository.',
    };
  }

  const effort = resolveTaskFieldValue(
    capabilities,
    TASK_EFFORT_FIELD_NAME,
    input.effort,
  );
  if (!effort) {
    return {
      error:
        'Select a valid Effort value from the GitHub issue fields for this repository.',
    };
  }

  const priority = resolveTaskFieldValue(
    capabilities,
    TASK_PRIORITY_FIELD_NAME,
    input.priority,
  );
  if (!priority) {
    return {
      error:
        'Select a valid Priority value from the GitHub issue fields for this repository.',
    };
  }

  const status = resolveIssueStatus(capabilities, input.status);
  if (!status) {
    return {
      error:
        'Select a GitHub issue status that is available in this repository.',
    };
  }

  if (mode === 'create' && isClosingIssueStatus(status)) {
    return { error: 'A new Task must start in an open status.' };
  }

  return {
    fieldValues: [effort, priority],
    status,
    title,
    type: type.name,
  };
}

function sortIssuesByUpdatedAt(issues: GitHubIssue[]): GitHubIssue[] {
  return [...issues].sort((left, right) =>
    right.updatedAt.localeCompare(left.updatedAt),
  );
}

function upsertIssue(
  issues: GitHubIssue[],
  updated: GitHubIssue,
): GitHubIssue[] {
  const exists = issues.some((issue) => issue.number === updated.number);
  return sortIssuesByUpdatedAt(
    exists
      ? issues.map((issue) =>
          issue.number === updated.number ? updated : issue,
        )
      : [...issues, updated],
  );
}

export class GitHubDataService implements GitHubRepositoryDataSource {
  constructor(private readonly options: GitHubDataServiceOptions) {}

  async listRepositories(): Promise<GitHubDataResult<GitHubRepository[]>> {
    try {
      const repositories = await this.options.gateway.listRepositories();
      this.writeCache('Could not cache the repository list.', () =>
        this.options.cache.writeRepositories(repositories),
      );
      return { status: 'ok', data: repositories, source: 'live' };
    } catch (error) {
      if (isNetworkError(error)) {
        const cached = this.readCache(
          'Could not read the cached repository list.',
          () => this.options.cache.readRepositories(),
        );
        if (cached && cached.length > 0) {
          return { status: 'ok', data: cached, source: 'cache' };
        }
      }

      return { status: 'error', error: errorMessage(error) };
    }
  }

  async loadRepository(
    owner: string,
    name: string,
  ): Promise<GitHubDataResult<GitHubRepositoryOverview>> {
    try {
      const loadedOverview = await this.options.gateway.loadRepository(
        owner,
        name,
      );
      const overview = await this.normalizeTaskTitles(
        owner,
        name,
        loadedOverview,
      );
      this.writeCache('Could not cache the repository overview.', () => {
        this.options.cache.writeRepositoryOverview(owner, name, overview);
      });
      return { status: 'ok', data: overview, source: 'live' };
    } catch (error) {
      if (isNetworkError(error)) {
        const cached = this.readCache(
          'Could not read the cached repository overview.',
          () => this.options.cache.readRepositoryOverview(owner, name),
        );
        if (cached) {
          return { status: 'ok', data: cached, source: 'cache' };
        }
      }

      return { status: 'error', error: errorMessage(error) };
    }
  }

  async listComments(
    owner: string,
    name: string,
    issueNumber: number,
  ): Promise<GitHubDataResult<GitHubTaskComment[]>> {
    try {
      const comments = await this.options.gateway.listComments(
        owner,
        name,
        issueNumber,
      );
      this.writeCache('Could not cache the issue comments.', () => {
        this.options.cache.writeComments(owner, name, issueNumber, comments);
      });
      return {
        status: 'ok',
        data: classifyGitHubComments(comments),
        source: 'live',
      };
    } catch (error) {
      if (isNetworkError(error)) {
        const cached = this.readCache(
          'Could not read the cached issue comments.',
          () => this.options.cache.readComments(owner, name, issueNumber),
        );
        if (cached !== null) {
          return { status: 'ok', data: cached, source: 'cache' };
        }
      }

      return { status: 'error', error: errorMessage(error) };
    }
  }

  async saveIssueDescription(
    owner: string,
    name: string,
    issueNumber: number,
    body: string,
  ): Promise<GitHubDataResult<GitHubRepositoryOverview>> {
    try {
      await this.options.gateway.updateIssueBody(
        owner,
        name,
        issueNumber,
        body,
      );
      const overview = await this.options.gateway.loadRepository(owner, name);
      this.writeCache(
        'Could not cache the repository overview after editing the description.',
        () => {
          this.options.cache.writeRepositoryOverview(owner, name, overview);
        },
      );
      return { status: 'ok', data: overview, source: 'live' };
    } catch (error) {
      return { status: 'error', error: errorMessage(error) };
    }
  }

  async saveTaskComment(
    owner: string,
    name: string,
    issueNumber: number,
    commentId: number | null,
    kind: TaskContentKind,
    content: string,
  ): Promise<GitHubDataResult<GitHubTaskComment[]>> {
    if (!isTaskCommentKind(kind)) {
      return {
        status: 'error',
        error: 'A valid comment type is required.',
      };
    }

    if (content.trim().length === 0) {
      return { status: 'error', error: 'A comment cannot be empty.' };
    }

    const body =
      kind === 'comment'
        ? content.trimEnd()
        : formatTaskCommentBody(kind, content);

    try {
      if (commentId === null) {
        await this.options.gateway.createComment(
          owner,
          name,
          issueNumber,
          body,
        );
      } else {
        await this.options.gateway.updateComment(owner, name, commentId, body);
      }

      const comments = await this.options.gateway.listComments(
        owner,
        name,
        issueNumber,
      );
      this.writeCache(
        'Could not cache the issue comments after saving.',
        () => {
          this.options.cache.writeComments(owner, name, issueNumber, comments);
        },
      );
      return {
        status: 'ok',
        data: classifyGitHubComments(comments),
        source: 'live',
      };
    } catch (error) {
      return { status: 'error', error: errorMessage(error) };
    }
  }

  async createTask(
    owner: string,
    name: string,
    input: GitHubTaskCreateInput,
  ): Promise<GitHubDataResult<GitHubTaskCreationResult>> {
    try {
      const overview = await this.options.gateway.loadRepository(owner, name);
      const capabilitiesProblem = getTaskCapabilitiesProblem(
        overview.capabilities,
      );
      if (capabilitiesProblem) {
        return { status: 'error', error: capabilitiesProblem };
      }

      const resolved = resolveTaskMetadataInput(
        overview.capabilities,
        input,
        'create',
      );
      if ('error' in resolved) {
        return { status: 'error', error: resolved.error };
      }

      const createdIssue = await this.options.gateway.createIssue(owner, name, {
        body: input.description,
        issueFieldValues: resolved.fieldValues,
        status: resolved.status.name,
        title: resolved.title,
        type: resolved.type,
      });
      let titledIssue = createdIssue;
      try {
        titledIssue = await this.options.gateway.updateIssueTitle(
          owner,
          name,
          createdIssue.number,
          formatTaskTitle(createdIssue.number, createdIssue.title),
        );
      } catch (error) {
        console.error(
          `Could not apply the Task number prefix to issue #${createdIssue.number}.`,
          error,
        );
      }
      const nextOverview: GitHubRepositoryOverview = {
        capabilities: overview.capabilities,
        issues: upsertIssue(overview.issues, titledIssue),
      };

      this.writeCache(
        'Could not cache the repository overview after creating the Task.',
        () => {
          this.options.cache.writeRepositoryOverview(owner, name, nextOverview);
        },
      );
      return {
        status: 'ok',
        data: {
          issueNumber: createdIssue.number,
          overview: nextOverview,
        },
        source: 'live',
      };
    } catch (error) {
      return { status: 'error', error: errorMessage(error) };
    }
  }

  async saveTaskMetadata(
    owner: string,
    name: string,
    issueNumber: number,
    input: GitHubTaskMetadataInput,
  ): Promise<GitHubDataResult<GitHubRepositoryOverview>> {
    try {
      const overview = await this.options.gateway.loadRepository(owner, name);
      const capabilitiesProblem = getTaskCapabilitiesProblem(
        overview.capabilities,
      );
      if (capabilitiesProblem) {
        return { status: 'error', error: capabilitiesProblem };
      }

      const currentIssue = overview.issues.find(
        (issue) => issue.number === issueNumber,
      );
      if (!currentIssue) {
        return {
          status: 'error',
          error:
            'The Task was not found in this repository. Reload the repository and try again.',
        };
      }

      const resolved = resolveTaskMetadataInput(
        overview.capabilities,
        input,
        'edit',
      );
      if ('error' in resolved) {
        return { status: 'error', error: resolved.error };
      }

      const statusChanged = currentIssue.status?.name !== resolved.status.name;
      let fetchedComments: GitHubComment[] | null = null;

      if (requiresClosingBlockCheck(currentIssue, resolved.status)) {
        fetchedComments = await this.options.gateway.listComments(
          owner,
          name,
          issueNumber,
        );
        const missingBlocks = getMissingRequiredBlocks(
          currentIssue.body,
          fetchedComments,
        );
        if (missingBlocks.length > 0) {
          return {
            status: 'error',
            error: `This Task cannot be closed yet. Missing required blocks: ${missingBlocks.join(', ')}.`,
          };
        }
      }

      let duplicateIssueId: number | null = null;
      if (requiresDuplicateIssueTarget(currentIssue, resolved.status)) {
        const targetId = input.duplicateIssueId ?? null;
        if (targetId === null) {
          return {
            status: 'error',
            error:
              'Select the duplicate Task before changing the status to Duplicate.',
          };
        }

        const duplicateTarget = overview.issues.find(
          (issue) => issue.id === targetId,
        );
        if (!duplicateTarget || duplicateTarget.id === currentIssue.id) {
          return {
            status: 'error',
            error: 'Select another Task from this repository as the duplicate.',
          };
        }

        duplicateIssueId = targetId;
      }

      const updatedIssue = await this.options.gateway.updateIssueMetadata(
        owner,
        name,
        issueNumber,
        {
          issueFieldValues: resolved.fieldValues,
          title: formatTaskTitle(issueNumber, resolved.title),
          type: resolved.type,
          ...(statusChanged ? { status: resolved.status.name } : {}),
          ...(duplicateIssueId !== null ? { duplicateIssueId } : {}),
        },
      );
      const nextOverview: GitHubRepositoryOverview = {
        capabilities: overview.capabilities,
        issues: upsertIssue(overview.issues, updatedIssue),
      };

      this.writeCache(
        'Could not cache the repository overview after updating the Task metadata.',
        () => {
          this.options.cache.writeRepositoryOverview(owner, name, nextOverview);
        },
      );
      if (fetchedComments) {
        this.writeCache(
          'Could not cache the issue comments after checking the Task.',
          () => {
            this.options.cache.writeComments(
              owner,
              name,
              issueNumber,
              fetchedComments,
            );
          },
        );
      }

      return { status: 'ok', data: nextOverview, source: 'live' };
    } catch (error) {
      return { status: 'error', error: errorMessage(error) };
    }
  }

  private async normalizeTaskTitles(
    owner: string,
    name: string,
    overview: GitHubRepositoryOverview,
  ): Promise<GitHubRepositoryOverview> {
    let changed = false;
    const issues = [...overview.issues];

    for (let index = 0; index < issues.length; index += 1) {
      const issue = issues[index];
      const expectedTitle = formatTaskTitle(issue.number, issue.title);
      if (expectedTitle === issue.title) {
        continue;
      }

      try {
        issues[index] = await this.options.gateway.updateIssueTitle(
          owner,
          name,
          issue.number,
          expectedTitle,
        );
        changed = true;
      } catch (error) {
        console.error(
          `Could not apply the Task number prefix to issue #${issue.number}.`,
          error,
        );
      }
    }

    return changed
      ? {
          capabilities: overview.capabilities,
          issues: sortIssuesByUpdatedAt(issues),
        }
      : overview;
  }

  private writeCache(context: string, operation: () => void): void {
    try {
      operation();
    } catch (error) {
      console.error(context, error);
    }
  }

  private readCache<T>(context: string, operation: () => T): T | null {
    try {
      return operation();
    } catch (error) {
      console.error(context, error);
      return null;
    }
  }
}
