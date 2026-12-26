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
