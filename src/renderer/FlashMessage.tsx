import type { ReactNode } from 'react';

interface FlashMessageProps {
  action?: ReactNode;
  children: ReactNode;
  tone?: 'error' | 'warning';
}

export function FlashMessage({
  action,
  children,
  tone = 'error',
}: FlashMessageProps) {
  return (
    <div
      className={`flash flash-${tone}`}
      role={tone === 'error' ? 'alert' : 'status'}
    >
      <svg
        aria-hidden="true"
        className="flash-icon"
        focusable="false"
        viewBox="0 0 16 16"
      >
        <circle
          cx="8"
          cy="8"
          fill="none"
          r="6.25"
          stroke="currentColor"
          strokeWidth="1.5"
        />
        <path
          d="M8 4.5v4.3"
          fill="none"
          stroke="currentColor"
          strokeLinecap="round"
          strokeWidth="1.5"
        />
        <circle cx="8" cy="11.3" fill="currentColor" r="0.8" />
      </svg>
      <div className="flash-content">{children}</div>
      {action ? <div className="flash-action">{action}</div> : null}
    </div>
  );
}
