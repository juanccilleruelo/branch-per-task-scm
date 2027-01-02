import { describe, expect, it } from 'vitest';

import type {
  GitHubComment,
  GitHubIssue,
  GitHubIssueField,
  GitHubIssueStatus,
  GitHubIssueType,
  GitHubRepositoryCapabilities,
} from '../../src/shared/githubRepository';
import {
  getAvailableIssueStatuses,
  getAvailableIssueTypes,
  getCreationIssueStatuses,
  getIssueFieldValue,
  getMissingRequiredBlocks,
  getMissingRequiredMetadata,
  getTaskFieldDefinition,
  isClosingIssueStatus,
  isDuplicateIssueStatus,
  requiresClosingBlockCheck,
  requiresDuplicateIssueTarget,
  resolveIssueStatus,
  resolveTaskFieldValue,
  resolveTaskIssueType,
} from '../../src/shared/taskMetadata';
import { formatTaskCommentBody } from '../../src/shared/taskContentMarkers';

const ISSUE_TYPES: GitHubIssueType[] = [
  {
    id: 1,
    nodeId: 'IT_1',
    name: 'Task',
    description: null,
    color: null,
    isEnabled: true,
  },
  {
    id: 2,
    nodeId: 'IT_2',
    name: 'Bug',
    description: null,
    color: null,
    isEnabled: true,
  },
  {
    id: 3,
    nodeId: 'IT_3',
    name: 'Retired',
    description: null,
    color: null,
    isEnabled: false,
  },
];

const STATUSES: GitHubIssueStatus[] = [
  { id: 0, name: 'Draft', category: 'backlog' },
  { id: 2, name: 'Backlog', category: 'backlog' },
  { id: 4, name: 'In progress', category: 'started' },
  { id: 5, name: 'Done', category: 'completed' },
  { id: 6, name: 'Not planned', category: 'not_planned' },
  { id: 7, name: 'Duplicate', category: 'duplicate' },
];

const FIELDS: GitHubIssueField[] = [
  {
    nodeId: 'IFSS_EFFORT',
    databaseId: 7,
    name: 'Effort',
    description: null,
    dataType: 'single_select',
    visibility: 'all',
    options: [
      {
        id: 'EFFORT_LOW',
        name: 'Low',
        description: null,
        color: 'green',
        priority: 3,
      },
      {
        id: 'EFFORT_MEDIUM',
        name: 'Medium',
        description: null,
        color: 'yellow',
        priority: 2,
      },
    ],
  },
  {
    nodeId: 'IFSS_PRIORITY',
    databaseId: 8,
    name: 'Priority',
    description: null,
    dataType: 'single_select',
    visibility: 'all',
    options: [
      {
        id: 'PRIORITY_HIGH',
        name: 'High',
        description: null,
        color: 'red',
        priority: 1,
      },
      {
        id: 'PRIORITY_LOW',
        name: 'Low',
        description: null,
        color: 'gray',
        priority: 2,
      },
    ],
  },
  {
    nodeId: 'IFT_NO_ID',
    databaseId: null,
    name: 'Unavailable',
    description: null,
    dataType: 'text',
    visibility: 'all',
    options: [],
  },
];

const CAPABILITIES: GitHubRepositoryCapabilities = {
  issueTypes: { status: 'available', items: ISSUE_TYPES },
  issueFields: { status: 'available', items: FIELDS },
  issueStatuses: { status: 'available', items: STATUSES },
};

const ISSUE: GitHubIssue = {
  id: 1001,
  number: 42,
  title: 'Fix the thing',
  state: 'open',
  stateReason: null,
  status: STATUSES[1],
  issueType: ISSUE_TYPES[0],
  authorLogin: 'alice',
  body: 'The description.',
  commentsCount: 0,
  fieldValues: [
    {
      fieldId: 7,
      fieldName: 'Effort',
      dataType: 'single_select',
      displayValue: 'Medium',
    },
    {
      fieldId: 8,
      fieldName: 'Priority',
      dataType: 'single_select',
      displayValue: 'High',
    },
  ],
  createdAt: '2026-12-26T10:00:00.000Z',
  updatedAt: '2026-12-27T10:00:00.000Z',
  htmlUrl: 'https://github.com/octo/repo/issues/42',
};

function comment(id: number, body: string): GitHubComment {
  return {
    id,
    authorLogin: 'alice',
    body,
    createdAt: '2026-12-27T10:00:00.000Z',
    updatedAt: '2026-12-27T10:00:00.000Z',
    htmlUrl: `https://github.com/octo/repo/issues/42#issuecomment-${id}`,
  };
}

describe('Task metadata rules', () => {
  it('classifies closing and duplicate statuses from GitHub categories', () => {
    expect(isClosingIssueStatus(STATUSES[3])).toBe(true);
    expect(isClosingIssueStatus(STATUSES[4])).toBe(true);
    expect(isClosingIssueStatus(STATUSES[5])).toBe(true);
    expect(isClosingIssueStatus(STATUSES[2])).toBe(false);
    expect(isDuplicateIssueStatus(STATUSES[5])).toBe(true);
    expect(isDuplicateIssueStatus(STATUSES[3])).toBe(false);
  });

  it('uses only enabled issue types and non-closing statuses at creation', () => {
    expect(
      getAvailableIssueTypes(CAPABILITIES).map((type) => type.name),
    ).toEqual(['Task', 'Bug']);
    expect(
      getCreationIssueStatuses(CAPABILITIES).map((status) => status.name),
    ).toEqual(['Draft', 'Backlog', 'In progress']);
    expect(getAvailableIssueStatuses(CAPABILITIES)).toHaveLength(6);
  });

  it('returns no capabilities when GitHub did not provide them', () => {
    const unavailable: GitHubRepositoryCapabilities = {
      issueTypes: { status: 'unavailable', message: 'No issue types' },
      issueFields: { status: 'unavailable', message: 'No issue fields' },
      issueStatuses: { status: 'unavailable', message: 'No issue statuses' },
    };

    expect(getAvailableIssueTypes(unavailable)).toEqual([]);
    expect(getAvailableIssueStatuses(unavailable)).toEqual([]);
    expect(getCreationIssueStatuses(unavailable)).toEqual([]);
    expect(getTaskFieldDefinition(unavailable, 'Priority')).toBeNull();
    expect(resolveTaskIssueType(unavailable, 'Task')).toBeNull();
    expect(resolveIssueStatus(unavailable, 'Backlog')).toBeNull();
  });

  it('resolves field values against GitHub field definitions and options', () => {
    expect(getTaskFieldDefinition(CAPABILITIES, 'priority')?.fieldId).toBe(8);
    expect(getTaskFieldDefinition(CAPABILITIES, 'Unavailable')).toBeNull();
    expect(resolveTaskFieldValue(CAPABILITIES, 'Priority', 'High')).toEqual({
      fieldId: 8,
      value: 'High',
    });
    expect(
      resolveTaskFieldValue(CAPABILITIES, 'Priority', 'Urgent'),
    ).toBeNull();
    expect(resolveTaskIssueType(CAPABILITIES, 'Task')?.id).toBe(1);
    expect(resolveTaskIssueType(CAPABILITIES, 'Retired')).toBeNull();
    expect(resolveIssueStatus(CAPABILITIES, 'Done')?.id).toBe(5);
    expect(getIssueFieldValue(ISSUE, 'priority')).toBe('High');
  });

  it('reports missing required metadata', () => {
    expect(getMissingRequiredMetadata(ISSUE)).toEqual([]);
    expect(
      getMissingRequiredMetadata({
        ...ISSUE,
        issueType: null,
        status: null,
        fieldValues: [],
      }),
    ).toEqual(['Type', 'Effort', 'Priority', 'Status']);
  });

  it('reports missing required blocks using canonical typed comments only', () => {
    expect(getMissingRequiredBlocks('', [])).toEqual([
      'Description',
      'Implementation',
      'Integration Tests',
    ]);
    expect(
      getMissingRequiredBlocks('Description', [
        comment(
          1,
          formatTaskCommentBody('implementation', 'Implementation text'),
        ),
        comment(
          2,
          formatTaskCommentBody('integration_tests', 'Integration text'),
        ),
      ]),
    ).toEqual([]);
    expect(
      getMissingRequiredBlocks('Description', [
        comment(1, formatTaskCommentBody('implementation', 'First')),
        comment(2, formatTaskCommentBody('implementation', 'Second')),
      ]),
    ).toEqual(['Implementation', 'Integration Tests']);
  });

  it('checks required blocks only when moving an open Task to a closing status', () => {
    expect(requiresClosingBlockCheck(ISSUE, STATUSES[3])).toBe(true);
    expect(requiresClosingBlockCheck(ISSUE, STATUSES[5])).toBe(true);
    expect(requiresClosingBlockCheck(ISSUE, STATUSES[2])).toBe(false);
    expect(
      requiresClosingBlockCheck(
        { ...ISSUE, state: 'closed', status: STATUSES[3] },
        STATUSES[4],
      ),
    ).toBe(false);
  });

  it('requires a duplicate target only when changing to Duplicate', () => {
    expect(requiresDuplicateIssueTarget(ISSUE, STATUSES[5])).toBe(true);
    expect(
      requiresDuplicateIssueTarget(
        { ...ISSUE, status: STATUSES[5] },
        STATUSES[5],
      ),
    ).toBe(false);
    expect(requiresDuplicateIssueTarget(ISSUE, STATUSES[3])).toBe(false);
  });
});
