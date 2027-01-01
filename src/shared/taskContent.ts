export const TASK_CONTENT_KINDS = [
  'description',
  'proposal',
  'implementation',
  'resolution',
  'unit_tests',
  'integration_tests',
  'problems',
  'comment',
] as const;

export type TaskContentKind = (typeof TASK_CONTENT_KINDS)[number];

export type TaskBlockRequirement = 'required' | 'recommended' | 'optional';

export interface TaskBlockDefinition {
  kind: TaskContentKind;
  label: string;
  requirement: TaskBlockRequirement;
}

export const TASK_BLOCK_DEFINITIONS = [
  {
    kind: 'description',
    label: 'Description',
    requirement: 'required',
  },
  {
    kind: 'proposal',
    label: 'Proposal',
    requirement: 'optional',
  },
  {
    kind: 'implementation',
    label: 'Implementation',
    requirement: 'required',
  },
  {
    kind: 'resolution',
    label: 'Resolution',
    requirement: 'optional',
  },
  {
    kind: 'unit_tests',
    label: 'Unit Tests',
    requirement: 'recommended',
  },
  {
    kind: 'integration_tests',
    label: 'Integration Tests',
    requirement: 'required',
  },
  {
    kind: 'problems',
    label: 'Problems',
    requirement: 'optional',
  },
] as const satisfies readonly TaskBlockDefinition[];
