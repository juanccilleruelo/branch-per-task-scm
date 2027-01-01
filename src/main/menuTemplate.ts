import type { MenuItemConstructorOptions } from 'electron';

import type { ActiveRepositoryReference } from '../shared/appShell';
import type { AuthState } from '../shared/githubAuth';

export interface ApplicationMenuActions {
  signIn(): void;
  signOut(): void;
  chooseRepository(): void;
  openMetadataProbe(): void;
  clearLocalCache(): void;
}

export function buildApplicationMenuTemplate(
  platform: NodeJS.Platform,
  authState: AuthState,
  activeRepository: ActiveRepositoryReference | null,
  actions: ApplicationMenuActions,
): MenuItemConstructorOptions[] {
  const signedIn = authState.status === 'signedIn';
  const canSignIn =
    authState.status === 'signedOut' || authState.status === 'error';
  const githubMenu: MenuItemConstructorOptions = {
    label: 'GitHub',
    submenu: [
      {
        label: 'Sign in with GitHub…',
        enabled: canSignIn,
        click: () => actions.signIn(),
      },
      {
        label: 'Sign out',
        enabled: signedIn,
        click: () => actions.signOut(),
      },
      { type: 'separator' },
      {
        label: 'Choose repository…',
        enabled: signedIn,
        click: () => actions.chooseRepository(),
      },
      {
        label: 'Native metadata probe',
        enabled: signedIn && activeRepository !== null,
        click: () => actions.openMetadataProbe(),
      },
      { type: 'separator' },
      {
        label: 'Clear local cache…',
        click: () => actions.clearLocalCache(),
      },
    ],
  };

  return [
    ...(platform === 'darwin'
      ? [{ role: 'appMenu' } satisfies MenuItemConstructorOptions]
      : []),
    { role: 'fileMenu' },
    githubMenu,
    { role: 'editMenu' },
    { role: 'viewMenu' },
    { role: 'windowMenu' },
  ];
}
