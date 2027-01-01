import { describe, expect, it } from 'vitest';

import { APP_NAME, APP_SHORT_NAME } from '../../src/shared/appInfo';
import {
  TASK_BLOCK_DEFINITIONS,
  TASK_CONTENT_KINDS,
} from '../../src/shared/taskContent';

describe('application identity', () => {
  it('uses the product name and short name agreed for the project', () => {
    expect(APP_NAME).toBe('Branch per Task SCM');
    expect(APP_SHORT_NAME).toBe('BPT');
  });
});

describe('task content order', () => {
  it('matches the fixed order defined in the README', () => {
    expect(TASK_CONTENT_KINDS).toEqual([
      'description',
      'proposal',
      'implementation',
      'resolution',
      'unit_tests',
      'integration_tests',
      'problems',
      'comment',
    ]);
  });

  it('contains no duplicate kinds', () => {
    expect(new Set(TASK_CONTENT_KINDS).size).toBe(TASK_CONTENT_KINDS.length);
  });

  it('defines the Task blocks in the README order with their requirements', () => {
    expect(
      TASK_BLOCK_DEFINITIONS.map((block) => ({
        kind: block.kind,
        requirement: block.requirement,
      })),
    ).toEqual([
      { kind: 'description', requirement: 'required' },
      { kind: 'proposal', requirement: 'optional' },
      { kind: 'implementation', requirement: 'required' },
      { kind: 'resolution', requirement: 'optional' },
      { kind: 'unit_tests', requirement: 'recommended' },
      { kind: 'integration_tests', requirement: 'required' },
      { kind: 'problems', requirement: 'optional' },
    ]);
  });
});
