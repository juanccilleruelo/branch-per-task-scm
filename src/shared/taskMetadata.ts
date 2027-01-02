import type {
  GitHubComment,
  GitHubIssue,
  GitHubIssueField,
  GitHubIssueFieldValueInput,
  GitHubIssueStatus,
  GitHubIssueType,
  GitHubRepositoryCapabilities,
} from './githubRepository';
import { classifyTaskCommentMarkers } from './taskContentMarkers';

export const TASK_PRIORITY_FIELD_NAME = 'Priority';
export const TASK_EFFORT_FIELD_NAME = 'Effort';

const CLOSING_STATUS_CATEGORIES = new Set([
  'completed',
  'not_planned',
  'duplicate',
]);
const DUPLICATE_STATUS_CATEGORY = 'duplicate';

export interface TaskFieldDefinition {
  field: GitHubIssueField;
  fieldId: number;
}

function normalized(value: string | null | undefined): string {
  return value?.trim().toLowerCase() ?? '';
}

export function isClosingIssueStatus(status: GitHubIssueStatus): boolean {
  return CLOSING_STATUS_CATEGORIES.has(normalized(status.category));
}

export function isDuplicateIssueStatus(status: GitHubIssueStatus): boolean {
  return normalized(status.category) === DUPLICATE_STATUS_CATEGORY;
}

export function getAvailableIssueTypes(
  capabilities: GitHubRepositoryCapabilities,
): GitHubIssueType[] {
  return capabilities.issueTypes.status === 'available'
    ? capabilities.issueTypes.items.filter((type) => type.isEnabled)
    : [];
}

export function getAvailableIssueStatuses(
  capabilities: GitHubRepositoryCapabilities,
): GitHubIssueStatus[] {
  return capabilities.issueStatuses.status === 'available'
    ? capabilities.issueStatuses.items
    : [];
}

export function getTaskCapabilitiesProblem(
  capabilities: GitHubRepositoryCapabilities,
): string | null {
  if (capabilities.issueTypes.status !== 'available') {
    return capabilities.issueTypes.message;
  }

  if (capabilities.issueFields.status !== 'available') {
    return capabilities.issueFields.message;
  }

  if (capabilities.issueStatuses.status !== 'available') {
    return capabilities.issueStatuses.message;
  }

  return null;
}

export function getCreationIssueStatuses(
  capabilities: GitHubRepositoryCapabilities,
): GitHubIssueStatus[] {
  return getAvailableIssueStatuses(capabilities).filter(
    (status) => !isClosingIssueStatus(status),
  );
}

export function getTaskFieldDefinition(
  capabilities: GitHubRepositoryCapabilities,
  name: string,
): TaskFieldDefinition | null {
  if (capabilities.issueFields.status !== 'available') {
    return null;
  }

  const field = capabilities.issueFields.items.find(
    (candidate) =>
      normalized(candidate.name) === normalized(name) &&
      candidate.databaseId !== null,
  );

  return field && field.databaseId !== null
    ? { field, fieldId: field.databaseId }
    : null;
}

export function getIssueFieldValue(
  issue: GitHubIssue,
  fieldName: string,
): string {
  return (
    issue.fieldValues.find(
      (value) => normalized(value.fieldName) === normalized(fieldName),
    )?.displayValue ?? ''
  );
}

export function resolveTaskFieldValue(
  capabilities: GitHubRepositoryCapabilities,
  name: string,
  value: string,
): GitHubIssueFieldValueInput | null {
  const definition = getTaskFieldDefinition(capabilities, name);
  const option = definition?.field.options.find(
    (candidate) => candidate.name === value,
  );

  return option && definition
    ? { fieldId: definition.fieldId, value: option.name }
    : null;
}

export function resolveTaskIssueType(
  capabilities: GitHubRepositoryCapabilities,
  name: string,
): GitHubIssueType | null {
  return (
    getAvailableIssueTypes(capabilities).find((type) => type.name === name) ??
    null
  );
}

export function resolveIssueStatus(
  capabilities: GitHubRepositoryCapabilities,
  name: string,
): GitHubIssueStatus | null {
  return (
    getAvailableIssueStatuses(capabilities).find(
      (status) => status.name === name,
    ) ?? null
  );
}

export function getMissingRequiredMetadata(issue: GitHubIssue): string[] {
  const missing: string[] = [];

  if (!issue.issueType || issue.issueType.name.trim().length === 0) {
    missing.push('Type');
  }

  if (getIssueFieldValue(issue, TASK_EFFORT_FIELD_NAME).trim().length === 0) {
    missing.push('Effort');
  }

  if (getIssueFieldValue(issue, TASK_PRIORITY_FIELD_NAME).trim().length === 0) {
    missing.push('Priority');
  }

  if (!issue.status) {
    missing.push('Status');
  }

  return missing;
}

export function getMissingRequiredBlocks(
  description: string,
  comments: readonly GitHubComment[],
): string[] {
  const missing: string[] = [];

  if (description.trim().length === 0) {
    missing.push('Description');
  }

  const classifications = classifyTaskCommentMarkers(
    comments.map((comment) => comment.body),
  );
  const canonicalKinds = new Set(
    classifications
      .filter((classification) => classification.isCanonical)
      .map((classification) => classification.kind),
  );

  if (!canonicalKinds.has('implementation')) {
    missing.push('Implementation');
  }

  if (!canonicalKinds.has('integration_tests')) {
    missing.push('Integration Tests');
  }

  return missing;
}

export function requiresClosingBlockCheck(
  issue: GitHubIssue,
  targetStatus: GitHubIssueStatus,
): boolean {
  return (
    issue.state.toLowerCase() === 'open' &&
    issue.status?.name !== targetStatus.name &&
    isClosingIssueStatus(targetStatus)
  );
}

export function requiresDuplicateIssueTarget(
  issue: GitHubIssue,
  targetStatus: GitHubIssueStatus,
): boolean {
  return (
    issue.status?.name !== targetStatus.name &&
    isDuplicateIssueStatus(targetStatus)
  );
}
