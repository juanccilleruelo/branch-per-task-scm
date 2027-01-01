interface RepositoryVisibilityIconProps {
  isPrivate: boolean;
}

export function RepositoryVisibilityIcon({
  isPrivate,
}: RepositoryVisibilityIconProps) {
  const shacklePath = isPrivate
    ? 'M5 7V5a3 3 0 0 1 6 0v2'
    : 'M5 7V5a3 3 0 0 1 5.6-1.6';

  return (
    <svg
      aria-hidden="true"
      className="repository-visibility-icon"
      focusable="false"
      viewBox="0 0 16 16"
    >
      <path
        d={shacklePath}
        fill="none"
        stroke="currentColor"
        strokeLinecap="round"
        strokeWidth="1.5"
      />
      <rect
        x="3.25"
        y="7"
        width="9.5"
        height="6.5"
        rx="1.4"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
      />
      <path
        d="M8 9.7v1.5"
        fill="none"
        stroke="currentColor"
        strokeLinecap="round"
        strokeWidth="1.5"
      />
    </svg>
  );
}
