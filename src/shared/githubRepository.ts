import type { TaskContentKind } from './taskContent';
import type { TaskCommentMarkerStatus } from './taskContentMarkers';

export interface GitHubRepository {
  id: number;
  owner: string;
  name: string;
  fullName: string;
  isPrivate: boolean;
  hasIssues: boolean;
  htmlUrl: string;
  defaultBranch: string;
  updatedAt: string;
}

export interface GitHubIssueType {
  id: number;
  nodeId: string | null;
  name: string;
  description: string | null;
  color: string | null;
  isEnabled: boolean;
}

export interface GitHubIssueStatus {
  id: number;
  name: string;
  category: string | null;
}

export interface GitHubIssueFieldOption {
  id: string;
  name: string;
  description: string | null;
  color: string | null;
  priority: number | null;
}

export interface GitHubIssueField {
  nodeId: string;
  databaseId: number | null;
  name: string;
  description: string | null;
  dataType: string | null;
  visibility: string | null;
  options: GitHubIssueFieldOption[];
}

export interface GitHubIssueFieldValue {
  fieldId: number;
  fieldName: string | null;
  dataType: string;
  displayValue: string;
}

export interface GitHubIssue {
  id: number;
  number: number;
  title: string;
  state: string;
  stateReason: string | null;
  status: GitHubIssueStatus | null;
  issueType: GitHubIssueType | null;
  authorLogin: string | null;
  body: string;
  commentsCount: number;
  fieldValues: GitHubIssueFieldValue[];
  createdAt: string;
  updatedAt: string;
  htmlUrl: string;
}

export interface GitHubComment {
  id: number;
  authorLogin: string | null;
  body: string;
  createdAt: string;
  updatedAt: string;
  htmlUrl: string;
}

export interface GitHubTaskComment extends GitHubComment {
  isCanonical: boolean;
  kind: TaskContentKind;
  markerStatus: TaskCommentMarkerStatus;
}

export type GitHubCapabilityResult<T> =
  | { status: 'available'; items: T[] }
  | { status: 'unavailable'; message: string };

export interface GitHubRepositoryCapabilities {
  issueTypes: GitHubCapabilityResult<GitHubIssueType>;
  issueFields: GitHubCapabilityResult<GitHubIssueField>;
  issueStatuses: GitHubCapabilityResult<GitHubIssueStatus>;
}

export interface GitHubRepositoryOverview {
  capabilities: GitHubRepositoryCapabilities;
  issues: GitHubIssue[];
}

export type GitHubDataSource = 'live' | 'cache';

export type GitHubDataResult<T> =
  | { status: 'ok'; data: T; source?: GitHubDataSource }
  | { status: 'error'; error: string };

export interface GitHubIssueFieldValueInput {
  fieldId: number;
  value: string | number | string[];
}

export interface GitHubIssueCreatePayload {
  body: string;
  issueFieldValues: GitHubIssueFieldValueInput[];
  status: string;
  title: string;
  type: string;
}

export interface GitHubIssueMetadataPayload {
  duplicateIssueId?: number | null;
  issueFieldValues: GitHubIssueFieldValueInput[];
  status?: string;
  title: string;
  type: string;
}

export interface GitHubTaskCreateInput {
  description: string;
  effort: string;
  priority: string;
  status: string;
  title: string;
  type: string;
}

export interface GitHubTaskMetadataInput {
  duplicateIssueId?: number | null;
  effort: string;
  priority: string;
  status: string;
  title: string;
  type: string;
}

export interface GitHubTaskCreationResult {
  issueNumber: number;
  overview: GitHubRepositoryOverview;
}

export interface GitHubDataBridge {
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
