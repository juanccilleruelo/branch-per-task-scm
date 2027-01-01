import type { TaskCache } from '../cache/taskCache';
import type {
  GitHubComment,
  GitHubDataResult,
  GitHubRepository,
  GitHubRepositoryOverview,
  GitHubTaskComment,
} from '../../shared/githubRepository';
import type { TaskContentKind } from '../../shared/taskContent';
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
      const overview = await this.options.gateway.loadRepository(owner, name);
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
