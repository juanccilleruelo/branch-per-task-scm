import { describe, expect, it } from 'vitest';

import {
  formatTaskNumber,
  formatTaskTitle,
  stripTaskTitlePrefix,
} from '../../src/shared/taskTitle';

describe('Task titles', () => {
  it('formats task numbers with at least four digits', () => {
    expect(formatTaskNumber(1)).toBe('#0001');
    expect(formatTaskNumber(42)).toBe('#0042');
    expect(formatTaskNumber(9999)).toBe('#9999');
    expect(formatTaskNumber(10000)).toBe('#10000');
  });

  it('strips the managed title prefix without changing the rest of the title', () => {
    expect(stripTaskTitlePrefix('#0002 · The second task')).toBe(
      'The second task',
    );
    expect(stripTaskTitlePrefix('The second task')).toBe('The second task');
    expect(stripTaskTitlePrefix('#10000 · The next task')).toBe(
      'The next task',
    );
    expect(stripTaskTitlePrefix('#0002 · #0003 · Nested prefix')).toBe(
      'Nested prefix',
    );
  });

  it('formats and normalizes GitHub issue titles idempotently', () => {
    expect(formatTaskTitle(2, 'The second task')).toBe(
      '#0002 · The second task',
    );
    expect(formatTaskTitle(2, '#0002 · The second task')).toBe(
      '#0002 · The second task',
    );
    expect(formatTaskTitle(3, '#9999 · The third task')).toBe(
      '#0003 · The third task',
    );
  });
});
