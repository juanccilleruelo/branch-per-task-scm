import { useEffect, useState } from 'react';

import type { AuthState, GitHubUser } from '../shared/githubAuth';

const PLATFORM_LABELS: Record<string, string> = {
  win32: 'Windows',
  darwin: 'macOS',
  linux: 'Linux',
};

interface AuthPanelProps {
  auth: AuthState | null;
  appShortName: string;
  platform: string;
  verificationError: string | null;
  onSignIn: () => void;
  onSignOut: () => void;
  onOpenVerification: () => void;
}

function getErrorMessage(error: unknown): string {
  return error instanceof Error && error.message.length > 0
    ? error.message
    : 'Something went wrong. Try again.';
}

function getUserInitials(user: GitHubUser): string {
  const label = user.name?.trim() || user.login;
  const parts = label.split(/\s+/).filter(Boolean);

  if (parts.length > 1) {
    return `${parts[0][0] ?? ''}${parts[1][0] ?? ''}`.toUpperCase();
  }

  return label.slice(0, 2).toUpperCase();
}

function AuthPanel({
  auth,
  appShortName,
  platform,
  verificationError,
  onSignIn,
  onSignOut,
  onOpenVerification,
}: AuthPanelProps) {
  if (!auth) {
    return (
      <section className="welcome" aria-live="polite">
        <p className="eyebrow">GitHub</p>
        <h1>Checking your GitHub session…</h1>
        <p className="welcome-copy">
          Reading the saved connection for this application.
        </p>
      </section>
    );
  }

  if (auth.status === 'signedOut') {
    return (
      <section className="welcome">
        <p className="eyebrow">Phase 1 · Authentication</p>
        <h1>Sign in with GitHub</h1>
        <p className="welcome-copy">
          Connect your GitHub account to manage issues and comments. GitHub will
          give you a short code to enter in your browser, then this application
          will continue automatically.
        </p>
        <div className="auth-actions">
          <button
            className="button button-primary"
            type="button"
            onClick={onSignIn}
          >
            Sign in with GitHub
          </button>
        </div>
        <dl className="facts">
          <div>
            <dt>Product</dt>
            <dd>{appShortName}</dd>
          </div>
          <div>
            <dt>Platform</dt>
            <dd>{platform}</dd>
          </div>
          <div>
            <dt>Access</dt>
            <dd>Issues and comments, including private repositories</dd>
          </div>
        </dl>
      </section>
    );
  }

  if (auth.status === 'signingIn') {
    return (
      <section className="welcome" aria-live="polite">
        <p className="eyebrow">GitHub</p>
        <h1>Requesting a device code…</h1>
        <p className="welcome-copy">
          Contacting GitHub to start the sign-in flow.
        </p>
      </section>
    );
  }

  if (auth.status === 'awaitingAuthorization') {
    return (
      <section className="welcome" aria-live="polite">
        <p className="eyebrow">GitHub device flow</p>
        <h1>Enter this code on GitHub</h1>
        <p className="welcome-copy">
          Open GitHub in your browser, enter the code below, and approve the
          repository access. This window will update when authorization
          finishes.
        </p>
        <div
          className="device-code"
          aria-label={`GitHub device code ${auth.prompt.userCode}`}
        >
          {auth.prompt.userCode}
        </div>
        <div className="auth-actions">
          <button
            className="button button-primary"
            type="button"
            onClick={onOpenVerification}
          >
            Open GitHub
          </button>
        </div>
        {verificationError ? (
          <p className="auth-error">{verificationError}</p>
        ) : null}
        <p className="device-note">Waiting for authorization…</p>
      </section>
    );
  }

  if (auth.status === 'signedIn') {
    const user = auth.user;
    const displayName = user.name?.trim() || user.login;

    return (
      <section className="welcome">
        <p className="eyebrow">GitHub connected</p>
        <h1>Signed in with GitHub</h1>
        <p className="welcome-copy">
          Your GitHub session is active. Repository selection and native issue
          metadata come next.
        </p>
        <div className="auth-user">
          <span className="avatar" aria-hidden="true">
            {getUserInitials(user)}
          </span>
          <span className="auth-user-details">
            <strong>{displayName}</strong>
            <span>@{user.login}</span>
          </span>
          <span className="connected-badge">Connected</span>
        </div>
        <div className="auth-actions">
          <button
            className="button button-secondary"
            type="button"
            onClick={onSignOut}
          >
            Sign out
          </button>
        </div>
      </section>
    );
  }

  return (
    <section className="welcome">
      <p className="eyebrow">GitHub sign-in</p>
      <h1>GitHub sign-in did not finish</h1>
      <p className="welcome-copy auth-error">{auth.error}</p>
      <div className="auth-actions">
        <button
          className="button button-primary"
          type="button"
          onClick={onSignIn}
        >
          Try again
        </button>
      </div>
    </section>
  );
}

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
  const [auth, setAuth] = useState<AuthState | null>(null);
  const [verificationError, setVerificationError] = useState<string | null>(
    null,
  );

  useEffect(() => {
    let active = true;
    const unsubscribe = window.bpt.auth.onStateChanged((next) => {
      if (active) {
        setAuth(next);
      }
    });

    void window.bpt.auth
      .getState()
      .then((initial) => {
        if (active) {
          setAuth(initial);
        }
      })
      .catch((error: unknown) => {
        if (active) {
          setAuth({ status: 'error', error: getErrorMessage(error) });
        }
      });

    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  const handleSignIn = () => {
    setVerificationError(null);
    void window.bpt.auth
      .signIn()
      .then((state) => setAuth(state))
      .catch((error: unknown) => {
        setAuth({ status: 'error', error: getErrorMessage(error) });
      });
  };

  const handleSignOut = () => {
    setVerificationError(null);
    void window.bpt.auth
      .signOut()
      .then((state) => setAuth(state))
      .catch((error: unknown) => {
        setAuth({ status: 'error', error: getErrorMessage(error) });
      });
  };

  const handleOpenVerification = () => {
    setVerificationError(null);
    void window.bpt.auth.openVerificationPage().catch((error: unknown) => {
      setVerificationError(
        `Could not open GitHub automatically: ${getErrorMessage(error)}. Open https://github.com/login/device manually.`,
      );
    });
  };

  const signedIn = auth?.status === 'signedIn';
  const repositoryLabel = signedIn
    ? 'No repository connected'
    : 'Not signed in';

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand">
          <BrandMark />
          <span className="brand-name">{bridge.appName}</span>
        </div>
        <div className="repository-context">
          <span className="repository-label">{repositoryLabel}</span>
        </div>
        <div className="phase-chip">Phase 1 · GitHub sign-in</div>
      </header>

      <div className="workspace">
        <aside className="sidebar" aria-label="Task list">
          <h2 className="sidebar-title">Tasks</h2>
          <div className="sidebar-empty">
            {signedIn ? (
              <>
                <p>No Tasks loaded</p>
                <span>
                  GitHub issues will appear here after repository selection.
                </span>
              </>
            ) : (
              <>
                <p>Not signed in</p>
                <span>Sign in with GitHub to load Tasks.</span>
              </>
            )}
          </div>
        </aside>

        <main className="content">
          <AuthPanel
            auth={auth}
            appShortName={bridge.appShortName}
            platform={platform}
            verificationError={verificationError}
            onSignIn={handleSignIn}
            onSignOut={handleSignOut}
            onOpenVerification={handleOpenVerification}
          />
        </main>
      </div>
    </div>
  );
}
