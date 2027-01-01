import { describe, expect, it } from 'vitest';

import {
  TASK_COMMENT_MARKER_NOTICE,
  classifyTaskCommentMarkers,
  extractTaskCommentContent,
  formatTaskCommentBody,
  parseTaskCommentMarker,
} from '../../src/shared/taskContentMarkers';

function marker(kind: string): string {
  return `<!-- bpt:comment {"schema":1,"kind":"${kind}"}\n${TASK_COMMENT_MARKER_NOTICE} -->`;
}

function legacyMarker(kind: string): string {
  return `<!-- bpt:comment {"schema":1,"kind":"${kind}"} -->`;
}

describe('task comment markers', () => {
  it('recognizes a valid typed comment marker', () => {
    expect(
      parseTaskCommentMarker(
        `Implementation notes.\n\n${marker('implementation')}`,
      ),
    ).toEqual({ kind: 'implementation', status: 'valid' });
  });

  it('accepts markers from earlier BPT versions without the notice', () => {
    expect(
      parseTaskCommentMarker(
        `Implementation notes.\n\n${legacyMarker('implementation')}`,
      ),
    ).toEqual({ kind: 'implementation', status: 'valid' });
  });

  it('treats unmarked comments as plain comments', () => {
    expect(parseTaskCommentMarker('A normal comment.')).toEqual({
      kind: null,
      status: 'none',
    });
  });

  it('rejects unknown kinds and malformed markers', () => {
    expect(parseTaskCommentMarker(marker('unknown'))).toEqual({
      kind: null,
      status: 'invalid',
    });
    expect(parseTaskCommentMarker('<!-- bpt:comment {"schema":1} -->')).toEqual(
      { kind: null, status: 'invalid' },
    );
    expect(
      parseTaskCommentMarker('<!-- bpt:comment {"schema":1,"kind": -->'),
    ).toEqual({ kind: null, status: 'invalid' });
  });

  it('rejects duplicate markers in one comment', () => {
    expect(
      parseTaskCommentMarker(
        `${marker('implementation')}\n${marker('implementation')}`,
      ),
    ).toEqual({ kind: null, status: 'invalid' });
  });

  it('ignores markers inside fenced code blocks', () => {
    expect(
      parseTaskCommentMarker(
        `Example:\n\n\`\`\`markdown\n${marker('implementation')}\n\`\`\``,
      ),
    ).toEqual({ kind: null, status: 'none' });
  });

  it('marks a type as canonical only when exactly one marker exists', () => {
    expect(
      classifyTaskCommentMarkers([
        'Plain comment',
        `Implementation.\n${marker('implementation')}`,
        `Tests.\n${marker('unit_tests')}`,
      ]),
    ).toEqual([
      { isCanonical: false, kind: 'comment', markerStatus: 'none' },
      { isCanonical: true, kind: 'implementation', markerStatus: 'valid' },
      { isCanonical: true, kind: 'unit_tests', markerStatus: 'valid' },
    ]);
  });

  it('reports a duplicated type as ambiguous instead of canonical', () => {
    const classification = classifyTaskCommentMarkers([
      `First.\n${marker('implementation')}`,
      `Second.\n${marker('implementation')}`,
    ]);

    expect(classification.every((item) => !item.isCanonical)).toBe(true);
    expect(classification.map((item) => item.kind)).toEqual([
      'implementation',
      'implementation',
    ]);
  });

  it('formats and extracts canonical comment content', () => {
    const body = formatTaskCommentBody(
      'implementation',
      'Implementation notes.  ',
    );

    expect(body).toBe(
      `### Implementation\n\n${marker('implementation')}\n\nImplementation notes.`,
    );
    expect(body).toContain(TASK_COMMENT_MARKER_NOTICE);
    expect(parseTaskCommentMarker(body)).toEqual({
      kind: 'implementation',
      status: 'valid',
    });
    expect(extractTaskCommentContent(body)).toBe('Implementation notes.');
  });

  it('places the block heading and hidden marker at the beginning', () => {
    const body = formatTaskCommentBody('unit_tests', 'Tests.');

    expect(body.startsWith('### Unit Tests\n\n<!-- bpt:comment ')).toBe(true);
    expect(body.endsWith('\n\nTests.')).toBe(true);
  });

  it('preserves a Markdown heading inside the block content', () => {
    const content = '### Notes\n\nDetails.';

    expect(
      extractTaskCommentContent(formatTaskCommentBody('proposal', content)),
    ).toBe(content);
  });

  it('extracts content from an older marker placed at the end', () => {
    expect(
      extractTaskCommentContent(`Old content.\n\n${marker('proposal')}`),
    ).toBe('Old content.');
  });

  it('keeps a legacy block heading when it is the only content', () => {
    const body = `### Implementation\n\n${legacyMarker('implementation')}`;

    expect(extractTaskCommentContent(body)).toBe('### Implementation');
  });

  it('rejects a marker whose hidden-comment notice was altered', () => {
    expect(
      parseTaskCommentMarker(
        `Implementation notes.\n\n<!-- bpt:comment {"schema":1,"kind":"implementation"}\nEdited manually. -->`,
      ),
    ).toEqual({ kind: null, status: 'invalid' });
  });

  it('preserves leading indentation when round-tripping a Markdown block', () => {
    const code = '    const answer = 42;';
    const body = formatTaskCommentBody('implementation', code);

    expect(extractTaskCommentContent(body)).toBe(code);
  });

  it('labels generated markers as hidden BPT comments that must not be edited manually', () => {
    const body = formatTaskCommentBody('implementation', 'Notes');

    expect(body).toContain('hidden comment');
    expect(body).toContain('BPT (branch-per-task-scm)');
    expect(body).toContain('Do not edit this comment manually.');
  });

  it('extracts content when the marker appears before the text', () => {
    expect(
      extractTaskCommentContent(`${marker('proposal')}\n\nProposal text.`),
    ).toBe('Proposal text.');
  });
});
