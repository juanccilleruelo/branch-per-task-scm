const dateFormatter = new Intl.DateTimeFormat('en', {
  dateStyle: 'medium',
  timeStyle: 'short',
});

export function formatDate(value: string): string {
  const timestamp = Date.parse(value);
  return Number.isFinite(timestamp)
    ? dateFormatter.format(new Date(timestamp))
    : value;
}

export function titleCase(value: string): string {
  return value.length > 0
    ? `${value[0]?.toUpperCase() ?? ''}${value.slice(1)}`
    : value;
}
