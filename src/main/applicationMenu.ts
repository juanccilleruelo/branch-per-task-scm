import { ipcMain, Menu } from 'electron';
import type { BrowserWindow } from 'electron';

import type { ActiveRepositoryReference } from '../shared/appShell';
import type { GitHubAuthService } from './auth/githubAuthService';
import {
  buildApplicationMenuTemplate,
  type ApplicationMenuActions,
} from './menuTemplate';

export interface RegisterApplicationMenuOptions {
  authService: GitHubAuthService;
  clearCache: () => void;
  getMainWindow: () => BrowserWindow | null;
  openMetadataWindow: (repository: ActiveRepositoryReference) => void;
}

function readRepositoryPart(value: unknown): string | null {
  return typeof value === 'string' &&
    value.length > 0 &&
    value.length <= 100 &&
    !value.includes('/')
    ? value
    : null;
}

function parseActiveRepository(
  value: unknown,
): ActiveRepositoryReference | null {
  if (typeof value !== 'object' || value === null) {
    return null;
  }

  const record = value as Record<string, unknown>;
  const owner = readRepositoryPart(record.owner);
  const name = readRepositoryPart(record.name);
  return owner && name ? { owner, name } : null;
}

export function registerApplicationMenu(
  options: RegisterApplicationMenuOptions,
): void {
  let activeRepository: ActiveRepositoryReference | null = null;

  const actions: ApplicationMenuActions = {
    signIn: () => {
      void options.authService.signIn().catch((error: unknown) => {
        console.error('Could not start GitHub sign-in from the menu.', error);
      });
    },
    signOut: () => {
      void options.authService.signOut().catch((error: unknown) => {
        console.error('Could not sign out from the menu.', error);
      });
    },
    chooseRepository: () => {
      const window = options.getMainWindow();
      if (!window || window.isDestroyed()) {
        return;
      }

      window.show();
      window.focus();
      window.webContents.send('app-menu:command', 'choose-repository');
    },
    openMetadataProbe: () => {
      if (activeRepository) {
        options.openMetadataWindow(activeRepository);
      }
    },
    clearLocalCache: options.clearCache,
  };

  const updateMenu = () => {
    Menu.setApplicationMenu(
      Menu.buildFromTemplate(
        buildApplicationMenuTemplate(
          process.platform,
          options.authService.getState(),
          activeRepository,
          actions,
        ),
      ),
    );
  };

  options.authService.subscribe((state) => {
    if (state.status !== 'signedIn') {
      activeRepository = null;
    }

    updateMenu();
  });

  ipcMain.handle('app-shell:set-active-repository', (_event, rawValue) => {
    activeRepository = parseActiveRepository(rawValue);
    updateMenu();
  });

  updateMenu();
}
