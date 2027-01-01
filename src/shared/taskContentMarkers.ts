import { TASK_BLOCK_DEFINITIONS, type TaskContentKind } from './taskContent';

export const TASK_COMMENT_MARKER_KINDS = [
  'proposal',
  'implementation',
  'resolution',
  'unit_tests',
  'integration_tests',
  'problems',
] as const;

export type TaskCommentMarkerKind = (typeof TASK_COMMENT_MARKER_KINDS)[number];

export const TASK_COMMENT_MARKER_NOTICE =
  'This hidden comment is a BPT (branch-per-task-scm) block marker. Do not edit this comment manually.';

export type TaskCommentMarkerStatus = 'none' | 'valid' | 'invalid';

export interface TaskCommentMarkerParseResult {
  kind: TaskCommentMarkerKind | null;
  status: TaskCommentMarkerStatus;
}

export interface TaskCommentClassification {
  isCanonical: boolean;
  kind: TaskContentKind;
  markerStatus: TaskCommentMarkerStatus;
}

const allowedMarkerKinds = new Set<string>(TASK_COMMENT_MARKER_KINDS);

interface MarkerMatch {
  end: number;
  payload: string;
  start: number;
}

function maskFencedCodeBlocks(markdown: string): string {
  const tokens = markdown.split(/(\r\n|\n|\r)/);
  let fence: { character: string; length: number } | null = null;

  for (let index = 0; index < tokens.length; index += 2) {
    const line = tokens[index];
    if (fence) {
      const closing = /^ {0,3}(`{3,}|~{3,})\s*$/.exec(line);
      if (
        closing &&
        closing[1][0] === fence.character &&
        closing[1].length >= fence.length
      ) {
        fence = null;
      }

      tokens[index] = ' '.repeat(line.length);
      continue;
    }

    const opening = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(line);
    if (opening) {
      fence = {
        character: opening[1][0],
        length: opening[1].length,
      };
      tokens[index] = ' '.repeat(line.length);
    }
  }

  return tokens.join('');
}

function findMarkerMatches(markdown: string): MarkerMatch[] {
  const searchable = maskFencedCodeBlocks(markdown);
  const commentPattern = /<!--([\s\S]*?)-->/g;
  const markers: MarkerMatch[] = [];

  for (const match of searchable.matchAll(commentPattern)) {
    const content = match[1].trim();
    if (!content.startsWith('bpt:comment')) {
      continue;
    }

    const payload = content.slice('bpt:comment'.length);
    if (payload.length > 0 && !/^\s/.test(payload)) {
      continue;
    }

    markers.push({
      end: (match.index ?? 0) + match[0].length,
      payload: payload.trim(),
      start: match.index ?? 0,
    });
  }

  return markers;
}

function readMarkerJson(
  payload: string,
): { json: string; trailing: string } | null {
  let start = 0;
  while (start < payload.length && /\s/.test(payload[start])) {
    start += 1;
  }

  if (payload[start] !== '{') {
    return null;
  }

  let depth = 0;
  let escaped = false;
  let inString = false;

  for (let index = start; index < payload.length; index += 1) {
    const character = payload[index];

    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (character === '\\') {
        escaped = true;
      } else if (character === '"') {
        inString = false;
      }
      continue;
    }

    if (character === '"') {
      inString = true;
    } else if (character === '{') {
      depth += 1;
    } else if (character === '}') {
      depth -= 1;
      if (depth === 0) {
        return {
          json: payload.slice(start, index + 1),
          trailing: payload.slice(index + 1),
        };
      }
    }
  }

  return null;
}

function parseMarkerPayload(payload: string): TaskCommentMarkerKind | null {
  const parts = readMarkerJson(payload);
  if (!parts) {
    return null;
  }

  const trailing = parts.trailing.trim();
  if (trailing.length > 0 && trailing !== TASK_COMMENT_MARKER_NOTICE) {
    return null;
  }

  let parsed: unknown;

  try {
    parsed = JSON.parse(parts.json);
  } catch {
    return null;
  }

  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    return null;
  }

  const record = parsed as Record<string, unknown>;
  if (record.schema !== 1 || typeof record.kind !== 'string') {
    return null;
  }

  return allowedMarkerKinds.has(record.kind)
    ? (record.kind as TaskCommentMarkerKind)
    : null;
}

function taskBlockHeading(kind: TaskCommentMarkerKind): string {
  const label =
    TASK_BLOCK_DEFINITIONS.find((block) => block.kind === kind)?.label ?? kind;

  return `### ${label}`;
}

export function parseTaskCommentMarker(
  body: string,
): TaskCommentMarkerParseResult {
  const markers = findMarkerMatches(body);

  if (markers.length === 0) {
    return { kind: null, status: 'none' };
  }

  if (markers.length > 1) {
    return { kind: null, status: 'invalid' };
  }

  const kind = parseMarkerPayload(markers[0].payload);
  return kind ? { kind, status: 'valid' } : { kind: null, status: 'invalid' };
}

export function classifyTaskCommentMarkers(
  bodies: readonly string[],
): TaskCommentClassification[] {
  const parsed = bodies.map(parseTaskCommentMarker);
  const counts = new Map<TaskCommentMarkerKind, number>();

  for (const result of parsed) {
    if (result.status === 'valid' && result.kind) {
      counts.set(result.kind, (counts.get(result.kind) ?? 0) + 1);
    }
  }

  return parsed.map((result) => {
    if (result.status === 'valid' && result.kind) {
      return {
        isCanonical: counts.get(result.kind) === 1,
        kind: result.kind,
        markerStatus: 'valid',
      };
    }

    return {
      isCanonical: false,
      kind: 'comment',
      markerStatus: result.status,
    };
  });
}

export function formatTaskCommentBody(
  kind: TaskCommentMarkerKind,
  content: string,
): string {
  const marker = `<!-- bpt:comment ${JSON.stringify({ schema: 1, kind })}\n${TASK_COMMENT_MARKER_NOTICE} -->`;
  const trimmedContent = content.trimEnd();
  const header = `${taskBlockHeading(kind)}\n\n${marker}`;

  return trimmedContent.length > 0 ? `${header}\n\n${trimmedContent}` : header;
}

export function extractTaskCommentContent(body: string): string {
  const markers = findMarkerMatches(body);
  if (markers.length !== 1) {
    return body.trim();
  }

  const marker = markers[0];
  const kind = parseMarkerPayload(marker.payload);
  const before = body.slice(0, marker.start);
  const after = body.slice(marker.end);
  const beforeHeading = before.trim();
  const expectedHeading = kind ? taskBlockHeading(kind) : null;
  const hasGeneratedHeading =
    expectedHeading !== null && beforeHeading === expectedHeading;
  const hasContentAfter = after.trim().length > 0;

  if (hasContentAfter && (hasGeneratedHeading || beforeHeading.length === 0)) {
    return after.replace(/^(?:\r?\n){1,2}/, '').trimEnd();
  }

  return `${before}${after}`.trimEnd();
}
