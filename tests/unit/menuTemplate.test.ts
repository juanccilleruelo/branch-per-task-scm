import type { MenuItemConstructorOptions } from 'electron';
import { describe, expect, it, vi } from 'vitest';

import { buildApplicationMenuTemplate } from '../../src/main/menuTemplate';
import type { AuthState } from '../../src/shared/githubAuth';

const SIGNED_OUT: AuthState = { status: 'signedOut' };
const SIGNED_IN: AuthState = {
  status: 'signedIn',
  user: { login: 'octocat', name: null, avatarUrl: null },
};

function getGitHubItems(
  template: MenuItemConstructorOptions[],
): MenuItemConstructorOptions[] {
  const menu = template.find((item) => item.label === 'GitHub');
  expect(menu).toBeDefined();
  return menu?.submenu as MenuItemConstructorOptions[];
}

function getMenuItem(
  items: MenuItemConstructorOptions[],
  label: string,
): MenuItemConstructorOptions {
  const item = items.find((candidate) => candidate.label === label);
  expect(item).toBeDefined();
  return item as MenuItemConstructorOptions;
}

function createActions() {
  return {
    signIn: vi.fn(),
    signOut: vi.fn(),
    chooseRepository: vi.fn(),
    openMetadataProbe: vi.fn(),
    clearLocalCache: vi.fn(),
  };
}

describe('application menu template', () => {
  it('enables sign-in while signed out and keeps repository actions disabled', () => {
    const items = getGitHubItems(
      buildApplicationMenuTemplate('win32', SIGNED_OUT, null, createActions()),
    );

    expect(getMenuItem(items, 'Sign in with GitHub…').enabled).toBe(true);
    expect(getMenuItem(items, 'Sign out').enabled).toBe(false);
    expect(getMenuItem(items, 'Choose repository…').enabled).toBe(false);
    expect(getMenuItem(items, 'Native metadata probe').enabled).toBe(false);
  });

  it('enables repository actions after sign-in and metadata after selection', () => {
    const withoutRepository = getGitHubItems(
      buildApplicationMenuTemplate('win32', SIGNED_IN, null, createActions()),
    );
    const withRepository = getGitHubItems(
      buildApplicationMenuTemplate(
        'win32',
        SIGNED_IN,
        { owner: 'octo', name: 'alpha' },
        createActions(),
      ),
    );

    expect(getMenuItem(withoutRepository, 'Sign in with GitHub…').enabled).toBe(
      false,
    );
    expect(getMenuItem(withoutRepository, 'Sign out').enabled).toBe(true);
    expect(getMenuItem(withoutRepository, 'Choose repository…').enabled).toBe(
      true,
    );
    expect(
      getMenuItem(withoutRepository, 'Native metadata probe').enabled,
    ).toBe(false);
    expect(getMenuItem(withRepository, 'Native metadata probe').enabled).toBe(
      true,
    );
  });

  it('allows retrying sign-in after an authentication error', () => {
    const items = getGitHubItems(
      buildApplicationMenuTemplate(
        'win32',
        { status: 'error', error: 'Sign-in failed.' },
        null,
        createActions(),
      ),
    );

    expect(getMenuItem(items, 'Sign in with GitHub…').enabled).toBe(true);
  });

  it('includes the platform application menu on macOS', () => {
    const template = buildApplicationMenuTemplate(
      'darwin',
      SIGNED_OUT,
      null,
      createActions(),
    );

    expect(template[0]?.role).toBe('appMenu');
    expect(template.some((item) => item.role === 'fileMenu')).toBe(true);
  });

  it('exposes cache clearing from the GitHub menu', () => {
    const actions = createActions();
    const items = getGitHubItems(
      buildApplicationMenuTemplate('win32', SIGNED_OUT, null, actions),
    );
    const clearCache = getMenuItem(items, 'Clear local cache…');

    (clearCache.click as (() => void) | undefined)?.();
    expect(actions.clearLocalCache).toHaveBeenCalled();
  });
});
