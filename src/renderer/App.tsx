import { useEffect, useState } from 'react';

import type { AuthState } from '../shared/githubAuth';
import type { GitHubRepository } from '../shared/githubRepository';
import { GitHubExplorer } from './GitHubExplorer';
import { RepositoryVisibilityIcon } from './RepositoryVisibilityIcon';

const PLATFORM_LABELS: Record<string, string> = {
  win32: 'Windows',
  darwin: 'macOS',
  linux: 'Linux',
};

type AuthPanelState = Exclude<AuthState, { status: 'signedIn' }>;

interface AuthPanelProps {
  auth: AuthPanelState | null;
  appShortName: string;
  platform: string;
  verificationError: string | null;
  onSignIn: () => void;
  onOpenVerification: () => void;
}

function getErrorMessage(error: unknown): string {
  return error instanceof Error && error.message.length > 0
    ? error.message
    : 'Something went wrong. Try again.';
}

function AuthPanel({
  auth,
  appShortName,
  platform,
  verificationError,
  onSignIn,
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
  const [activeRepository, setActiveRepository] =
    useState<GitHubRepository | null>(null);
  const [repositoryPickerOpen, setRepositoryPickerOpen] = useState(false);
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

  useEffect(() => {
    if (auth?.status !== 'signedIn') {
      setActiveRepository(null);
      setRepositoryPickerOpen(false);
    }
  }, [auth?.status]);

  useEffect(() => {
    void window.bpt.app
      .setActiveRepository(
        activeRepository
          ? { owner: activeRepository.owner, name: activeRepository.name }
          : null,
      )
      .catch(() => {
        // The native menu is optional; keep the explorer usable if it fails.
      });
  }, [activeRepository]);

  useEffect(() => {
    if (auth?.status !== 'signedIn') {
      return;
    }

    return window.bpt.app.onMenuCommand((command) => {
      if (command === 'choose-repository') {
        setRepositoryPickerOpen(true);
      }
    });
  }, [auth?.status]);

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
      .then((state) => {
        setAuth(state);
        setActiveRepository(null);
        setRepositoryPickerOpen(false);
      })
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

  const handleCloseRepositoryPicker = () => {
    setRepositoryPickerOpen(false);
  };

  const signedIn = auth?.status === 'signedIn';
  const authPanelState: AuthPanelState | null =
    auth?.status === 'signedIn' ? null : auth;
  const repositoryButtonLabel = activeRepository
    ? `Current repository: ${activeRepository.fullName}, ${activeRepository.isPrivate ? 'private' : 'public'}. Change repository.`
    : 'Current repository: no repository selected. Change repository.';

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand">
          <BrandMark />
          <span className="brand-name">{bridge.appName}</span>
        </div>
        <div className="repository-context">
          {signedIn ? (
            <button
              aria-expanded={repositoryPickerOpen}
              aria-haspopup="dialog"
              aria-label={repositoryButtonLabel}
              className="repository-context-button"
              onClick={() => setRepositoryPickerOpen(true)}
              title={
                activeRepository
                  ? `${activeRepository.isPrivate ? 'Private' : 'Public'} repository · Change repository`
                  : 'Change repository'
              }
              type="button"
            >
              {activeRepository ? (
                <RepositoryVisibilityIcon
                  isPrivate={activeRepository.isPrivate}
                />
              ) : null}
              <span className="repository-context-text">
                <span className="repository-context-label">
                  Current repository
                </span>
                <span className="repository-context-name">
                  {activeRepository?.name ?? 'No repository selected'}
                </span>
              </span>
              <svg
                aria-hidden="true"
                className="repository-context-chevron"
                focusable="false"
                viewBox="0 0 16 16"
              >
                <path
                  d="m4 6 4 4 4-4"
                  fill="none"
                  stroke="currentColor"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth="1.5"
                />
              </svg>
            </button>
          ) : (
            <div className="repository-context-static">
              <span className="repository-context-text">
                <span className="repository-context-label">
                  Current repository
                </span>
                <span className="repository-context-name">Not signed in</span>
              </span>
            </div>
          )}
        </div>
        <div className="phase-chip">
          {signedIn ? 'Phase 1 · GitHub probe' : 'Phase 1 · GitHub sign-in'}
        </div>
        {auth?.status === 'signedIn' ? (
          <div className="topbar-account">
            <span className="topbar-login">@{auth.user.login}</span>
            <button
              className="button button-secondary topbar-button"
              type="button"
              onClick={handleSignOut}
            >
              Sign out
            </button>
          </div>
        ) : null}
      </header>

      {signedIn ? (
        <main className="content content-explorer">
          <GitHubExplorer
            onCloseRepositoryPicker={handleCloseRepositoryPicker}
            onRepositoryChange={setActiveRepository}
            repositoryPickerOpen={repositoryPickerOpen}
          />
        </main>
      ) : (
        <div className="workspace">
          <aside className="sidebar" aria-label="Task list">
            <h2 className="sidebar-title">Tasks</h2>
            <div className="sidebar-empty">
              <p>Not signed in</p>
              <span>Sign in with GitHub to load Tasks.</span>
            </div>
          </aside>

          <main className="content">
            <AuthPanel
              auth={authPanelState}
              appShortName={bridge.appShortName}
              platform={platform}
              verificationError={verificationError}
              onSignIn={handleSignIn}
              onOpenVerification={handleOpenVerification}
            />
          </main>
        </div>
      )}
    </div>
  );
}
