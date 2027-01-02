const TASK_NUMBER_DIGITS = 4;
const TASK_TITLE_PREFIX_PATTERN = /^(?:#\d{4,}\s*·\s*)+/;

export const TASK_TITLE_SEPARATOR = ' · ';

export function formatTaskNumber(issueNumber: number): string {
  return `#${String(issueNumber).padStart(TASK_NUMBER_DIGITS, '0')}`;
}

export function stripTaskTitlePrefix(title: string): string {
  return title.replace(TASK_TITLE_PREFIX_PATTERN, '').trim();
}

export function formatTaskTitle(issueNumber: number, title: string): string {
  const baseTitle = stripTaskTitlePrefix(title);
  return baseTitle.length > 0
    ? `${formatTaskNumber(issueNumber)}${TASK_TITLE_SEPARATOR}${baseTitle}`
    : formatTaskNumber(issueNumber);
}
