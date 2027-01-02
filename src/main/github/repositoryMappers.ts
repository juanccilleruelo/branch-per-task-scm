import type {
  GitHubComment,
  GitHubIssue,
  GitHubIssueField,
  GitHubIssueFieldOption,
  GitHubIssueFieldValue,
  GitHubIssueFieldValueInput,
  GitHubIssueStatus,
  GitHubIssueType,
  GitHubRepository,
} from '../../shared/githubRepository';
import { GitHubApiError } from './apiError';

type JsonObject = Record<string, unknown>;

function isRecord(value: unknown): value is JsonObject {
  return typeof value === 'object' && value !== null;
}

function invalidResponse(kind: string): never {
  throw new GitHubApiError(
    'invalid_response',
    `GitHub returned an unexpected ${kind} response.`,
  );
}

function requireRecord(value: unknown, kind: string): JsonObject {
  return isRecord(value) ? value : invalidResponse(kind);
}

function requireArray(value: unknown, kind: string): unknown[] {
  return Array.isArray(value) ? value : invalidResponse(kind);
}

function requireString(value: unknown, kind: string): string {
  return typeof value === 'string' ? value : invalidResponse(kind);
}

function requireNumber(value: unknown, kind: string): number {
  return typeof value === 'number' && Number.isFinite(value)
    ? value
    : invalidResponse(kind);
}

function requireBoolean(value: unknown, kind: string): boolean {
  return typeof value === 'boolean' ? value : invalidResponse(kind);
}

function optionalString(value: unknown): string | null {
  return typeof value === 'string' ? value : null;
}

function optionalNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function parseDatabaseId(value: unknown): number | null {
  if (typeof value === 'number' && Number.isSafeInteger(value)) {
    return value;
  }

  if (typeof value === 'string' && /^\d+$/.test(value)) {
    const parsed = Number(value);
    return Number.isSafeInteger(parsed) ? parsed : null;
  }

  return null;
}

export function mapRepositories(data: unknown): GitHubRepository[] {
  return requireArray(data, 'repository').map((entry, index) =>
    mapRepository(entry, `repository (item ${index})`),
  );
}

function mapRepository(value: unknown, kind: string): GitHubRepository {
  const repository = requireRecord(value, kind);
  const owner = requireRecord(repository.owner, kind);

  return {
    id: requireNumber(repository.id, kind),
    owner: requireString(owner.login, kind),
    name: requireString(repository.name, kind),
    fullName: requireString(repository.full_name, kind),
    isPrivate: requireBoolean(repository.private, kind),
    hasIssues: requireBoolean(repository.has_issues, kind),
    htmlUrl: requireString(repository.html_url, kind),
    defaultBranch: requireString(repository.default_branch, kind),
    updatedAt: requireString(repository.updated_at, kind),
  };
}

export function mapIssueTypes(data: unknown): GitHubIssueType[] {
  return requireArray(data, 'issue-type').map((entry, index) =>
    mapIssueType(entry, `issue-type (item ${index})`),
  );
}

function mapIssueType(value: unknown, kind: string): GitHubIssueType {
  const issueType = requireRecord(value, kind);

  return {
    id: requireNumber(issueType.id, kind),
    nodeId: optionalString(issueType.node_id),
    name: requireString(issueType.name, kind),
    description: optionalString(issueType.description),
    color: optionalString(issueType.color),
    isEnabled:
      typeof issueType.is_enabled === 'boolean' ? issueType.is_enabled : true,
  };
}

export function mapIssueStatuses(data: unknown): GitHubIssueStatus[] {
  return requireArray(data, 'issue-status').map((entry, index) =>
    mapIssueStatus(entry, `issue-status (item ${index})`),
  );
}

function mapIssueStatus(value: unknown, kind: string): GitHubIssueStatus {
  const status = requireRecord(value, kind);

  return {
    id: requireNumber(status.id, kind),
    name: requireString(status.name, kind),
    category: optionalString(status.category),
  };
}

export function mapIssueFields(data: unknown): GitHubIssueField[] {
  const payload = requireRecord(data, 'issue-field');
  const repository = requireRecord(payload.repository, 'issue-field');
  const issueFields = requireRecord(repository.issueFields, 'issue-field');
  const nodes = requireArray(issueFields.nodes, 'issue-field');

  return nodes.flatMap((entry, index) =>
    mapIssueFieldNode(entry, `issue-field (item ${index})`),
  );
}

function mapIssueFieldNode(value: unknown, kind: string): GitHubIssueField[] {
  const node = requireRecord(value, kind);
  const typeName = node.__typename;

  if (
    typeName !== 'IssueFieldText' &&
    typeName !== 'IssueFieldNumber' &&
    typeName !== 'IssueFieldDate' &&
    typeName !== 'IssueFieldSingleSelect'
  ) {
    return [];
  }

  const options =
    typeName === 'IssueFieldSingleSelect' && Array.isArray(node.options)
      ? node.options.map((option, index) =>
          mapIssueFieldOption(option, `${kind} option ${index}`),
        )
      : [];

  return [
    {
      nodeId: requireString(node.id, kind),
      databaseId: parseDatabaseId(node.fullDatabaseId),
      name: requireString(node.name, kind),
      description: optionalString(node.description),
      dataType: optionalString(node.dataType),
      visibility: optionalString(node.visibility),
      options,
    },
  ];
}

function mapIssueFieldOption(
  value: unknown,
  kind: string,
): GitHubIssueFieldOption {
  const option = requireRecord(value, kind);
  const id =
    typeof option.id === 'string' || typeof option.id === 'number'
      ? String(option.id)
      : invalidResponse(kind);

  return {
    id,
    name: requireString(option.name, kind),
    description: optionalString(option.description),
    color: optionalString(option.color),
    priority: optionalNumber(option.priority),
  };
}

export function mapIssues(data: unknown): GitHubIssue[] {
  const entries = requireArray(data, 'issue');
  const issues: GitHubIssue[] = [];

  entries.forEach((entry, index) => {
    const issue = requireRecord(entry, `issue (item ${index})`);

    if (issue.pull_request !== undefined && issue.pull_request !== null) {
      return;
    }

    issues.push(mapIssue(issue, `issue (item ${index})`));
  });

  return issues;
}

function mapIssue(value: JsonObject, kind: string): GitHubIssue {
  const user = isRecord(value.user) ? value.user : null;
  const issueType = isRecord(value.type)
    ? mapIssueType(value.type, `${kind} type`)
    : null;
  const status = isRecord(value.status)
    ? mapIssueStatus(value.status, `${kind} status`)
    : null;
  const fieldValues = Array.isArray(value.issue_field_values)
    ? value.issue_field_values.map((entry, index) =>
        mapIssueFieldValue(entry, `${kind} field value ${index}`),
      )
    : [];

  return {
    id: requireNumber(value.id, kind),
    number: requireNumber(value.number, kind),
    title: requireString(value.title, kind),
    state: requireString(value.state, kind),
    stateReason: optionalString(value.state_reason),
    status,
    issueType,
    authorLogin: user ? optionalString(user.login) : null,
    body: typeof value.body === 'string' ? value.body : '',
    commentsCount: requireNumber(value.comments, kind),
    fieldValues,
    createdAt: requireString(value.created_at, kind),
    updatedAt: requireString(value.updated_at, kind),
    htmlUrl: requireString(value.html_url, kind),
  };
}

function mapIssueFieldValue(
  value: unknown,
  kind: string,
): GitHubIssueFieldValue {
  const fieldValue = requireRecord(value, kind);
  const singleSelect = isRecord(fieldValue.single_select_option)
    ? optionalString(fieldValue.single_select_option.name)
    : null;
  const multiSelect =
    Array.isArray(fieldValue.multi_select_options) &&
    fieldValue.multi_select_options.length > 0
      ? fieldValue.multi_select_options
          .map((option) =>
            isRecord(option) ? optionalString(option.name) : null,
          )
          .filter((name): name is string => name !== null)
          .join(', ')
      : null;
  const rawValue = fieldValue.value;
  const scalarValue =
    typeof rawValue === 'string' ||
    typeof rawValue === 'number' ||
    typeof rawValue === 'boolean'
      ? String(rawValue)
      : '';

  return {
    fieldId: requireNumber(fieldValue.issue_field_id, kind),
    fieldName: optionalString(fieldValue.issue_field_name),
    dataType: requireString(fieldValue.data_type, kind),
    displayValue: singleSelect ?? (multiSelect || scalarValue),
  };
}

export function mapIssueFieldValueInputs(
  data: unknown,
): GitHubIssueFieldValueInput[] {
  return requireArray(data, 'issue-field-value').map((entry, index) => {
    const kind = `issue-field-value (item ${index})`;
    const fieldValue = requireRecord(entry, kind);
    const fieldId = requireNumber(fieldValue.issue_field_id, kind);
    const dataType = (optionalString(fieldValue.data_type) ?? '').toLowerCase();
    const rawValue = fieldValue.value;
    let value: string | number | string[] | null = null;

    if (dataType === 'single_select') {
      value = isRecord(fieldValue.single_select_option)
        ? optionalString(fieldValue.single_select_option.name)
        : typeof rawValue === 'string'
          ? rawValue
          : null;
    } else if (dataType === 'multi_select') {
      if (Array.isArray(fieldValue.multi_select_options)) {
        value = fieldValue.multi_select_options.map((option, optionIndex) =>
          requireString(
            requireRecord(
              option,
              `issue-field-value (item ${index}) option ${optionIndex}`,
            ).name,
            `issue-field-value (item ${index}) option ${optionIndex}`,
          ),
        );
      } else if (
        Array.isArray(rawValue) &&
        rawValue.every((item) => typeof item === 'string')
      ) {
        value = rawValue;
      }
    } else if (dataType === 'number') {
      if (typeof rawValue === 'number') {
        value = rawValue;
      } else if (typeof rawValue === 'string' && rawValue.trim().length > 0) {
        const parsed = Number(rawValue);
        value = Number.isFinite(parsed) ? parsed : null;
      }
    } else if (dataType === 'text' || dataType === 'date') {
      value = typeof rawValue === 'string' ? rawValue : null;
    } else if (typeof rawValue === 'string' || typeof rawValue === 'number') {
      value = rawValue;
    }

    if (value === null) {
      throw new GitHubApiError(
        'invalid_response',
        `GitHub returned an unexpected ${kind} response.`,
      );
    }

    return { fieldId, value };
  });
}

export function mapComments(data: unknown): GitHubComment[] {
  return requireArray(data, 'comment').map((entry, index) =>
    mapComment(entry, `comment (item ${index})`),
  );
}

function mapComment(value: unknown, kind: string): GitHubComment {
  const comment = requireRecord(value, kind);
  const user = isRecord(comment.user) ? comment.user : null;

  return {
    id: requireNumber(comment.id, kind),
    authorLogin: user ? optionalString(user.login) : null,
    body: typeof comment.body === 'string' ? comment.body : '',
    createdAt: requireString(comment.created_at, kind),
    updatedAt: requireString(comment.updated_at, kind),
    htmlUrl: optionalString(comment.html_url) ?? '',
  };
}
