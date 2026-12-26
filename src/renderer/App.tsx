const PLATFORM_LABELS: Record<string, string> = {
  win32: 'Windows',
  darwin: 'macOS',
  linux: 'Linux',
};

function BrandMark() {
  return (
    <svg
      aria-hidden="true"
      className="brand-mark"
      viewBox="0 0 24 24"
      fill="none"
    >
      <path
        className="brand-mark-stem"
        d="M7 5v14"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <path
        className="brand-mark-branch"
        d="M7 13c0-4 9-3 9-8"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <circle cx="7" cy="5" r="2.2" fill="currentColor" />
      <circle cx="16" cy="5" r="2.2" className="brand-mark-node" />
    </svg>
  );
}

export function App() {
  const bridge = window.bpt;
  const platform = PLATFORM_LABELS[bridge.platform] ?? bridge.platform;

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand">
          <BrandMark />
          <span className="brand-name">{bridge.appName}</span>
        </div>
        <div className="repository-context">
          <span className="repository-label">No repository connected</span>
        </div>
        <div className="phase-chip">Phase 0 · Skeleton</div>
      </header>

      <div className="workspace">
        <aside className="sidebar" aria-label="Task list">
          <h2 className="sidebar-title">Tasks</h2>
          <div className="sidebar-empty">
            <p>No Tasks loaded</p>
            <span>GitHub issues will appear here after sign-in.</span>
          </div>
        </aside>

        <main className="content">
          <section className="welcome">
            <p className="eyebrow">Foundation</p>
            <h1>The shell is ready.</h1>
            <p className="welcome-copy">
              This is the Phase 0 skeleton of {bridge.appName}. GitHub sign-in,
              Tasks, and typed comments arrive in the next phases.
            </p>
            <dl className="facts">
              <div>
                <dt>Product</dt>
                <dd>{bridge.appShortName}</dd>
              </div>
              <div>
                <dt>Platform</dt>
                <dd>{platform}</dd>
              </div>
              <div>
                <dt>Scope</dt>
                <dd>Comments and Tasks, no repository changes</dd>
              </div>
            </dl>
          </section>
        </main>
      </div>
    </div>
  );
}
