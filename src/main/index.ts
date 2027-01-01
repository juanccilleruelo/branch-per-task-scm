import path from 'node:path';

import { app, BrowserWindow, dialog, safeStorage } from 'electron';
import started from 'electron-squirrel-startup';

import { APP_NAME } from '../shared/appInfo';
import type { ActiveRepositoryReference } from '../shared/appShell';
import { registerAppShellIpc } from './appShellIpc';
import { registerApplicationMenu } from './applicationMenu';
import { GitHubAuthService } from './auth/githubAuthService';
import { registerAuthIpc } from './auth/registerAuthIpc';
import { EncryptedFileSessionStore } from './auth/sessionStore';
import { SqliteTaskCache } from './cache/taskCache';
import { GITHUB_OAUTH_CLIENT_ID, GITHUB_OAUTH_SCOPES } from './github/config';
import { GitHubDeviceFlowClient } from './github/deviceFlowClient';
import { GitHubDataService } from './github/githubDataService';
import { OctokitProfileClient } from './github/profileClient';
import { OctokitRequestClient } from './github/octokitRequestClient';
import { registerRepositoryIpc } from './github/registerRepositoryIpc';
import { GitHubRepositoryGateway } from './github/repositoryGateway';
import { registerSettingsIpc } from './settings/registerSettingsIpc';
import { FileUiSettingsStore } from './settings/settingsStore';

let mainWindow: BrowserWindow | null = null;
let metadataWindow: BrowserWindow | null = null;

if (started) {
  app.quit();
}

const createWindow = (): void => {
  mainWindow = new BrowserWindow({
    width: 1180,
    height: 760,
    minWidth: 960,
    minHeight: 600,
    show: false,
    backgroundColor: '#f6f8fa',
    title: APP_NAME,
    webPreferences: {
      preload: MAIN_WINDOW_PRELOAD_WEBPACK_ENTRY,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      devTools: !app.isPackaged,
    },
  });

  mainWindow.once('ready-to-show', () => {
    mainWindow?.show();
    mainWindow?.focus();
    mainWindow?.moveTop();
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  mainWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  void mainWindow.loadURL(MAIN_WINDOW_WEBPACK_ENTRY);
};

const buildMetadataWindowUrl = (
  repository: ActiveRepositoryReference,
): string => {
  const url = new URL(MAIN_WINDOW_WEBPACK_ENTRY);
  url.searchParams.set('view', 'metadata');
  url.searchParams.set('owner', repository.owner);
  url.searchParams.set('name', repository.name);
  return url.toString();
};

const openMetadataWindow = (repository: ActiveRepositoryReference): void => {
  const metadataUrl = buildMetadataWindowUrl(repository);

  if (metadataWindow && !metadataWindow.isDestroyed()) {
    void metadataWindow.loadURL(metadataUrl);
    if (metadataWindow.isMinimized()) {
      metadataWindow.restore();
    }
    metadataWindow.show();
    metadataWindow.focus();
    return;
  }

  metadataWindow = new BrowserWindow({
    width: 1000,
    height: 720,
    minWidth: 720,
    minHeight: 480,
    show: false,
    autoHideMenuBar: true,
    backgroundColor: '#f6f8fa',
    title: 'Native metadata probe',
    webPreferences: {
      preload: MAIN_WINDOW_PRELOAD_WEBPACK_ENTRY,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      devTools: !app.isPackaged,
    },
  });

  metadataWindow.once('ready-to-show', () => {
    metadataWindow?.show();
    metadataWindow?.focus();
  });

  metadataWindow.on('closed', () => {
    metadataWindow = null;
  });

  metadataWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  void metadataWindow.loadURL(metadataUrl);
};

void app.whenReady().then(() => {
  const sessionStore = new EncryptedFileSessionStore(
    path.join(app.getPath('userData'), 'github-session.bin'),
    {
      isAvailable: () => safeStorage.isEncryptionAvailable(),
      encryptString: (value) => safeStorage.encryptString(value),
      decryptString: (value) => safeStorage.decryptString(value),
    },
  );
  const authService = new GitHubAuthService({
    scopes: GITHUB_OAUTH_SCOPES,
    requiredScopes: GITHUB_OAUTH_SCOPES,
    oauthClient: new GitHubDeviceFlowClient({
      clientId: GITHUB_OAUTH_CLIENT_ID,
    }),
    profileClient: new OctokitProfileClient(),
    sessionStore,
  });

  authService.restoreSession();
  const repositoryGateway = new GitHubRepositoryGateway({
    getAccessToken: () => authService.getAccessToken(),
    client: new OctokitRequestClient(),
  });
  const taskCache = new SqliteTaskCache(
    path.join(app.getPath('userData'), 'bpt-cache.db'),
  );
  try {
    taskCache.initialize();
  } catch (error) {
    console.error('Could not initialize the local cache.', error);
  }
  app.once('will-quit', () => {
    taskCache.close();
  });
  const repositoryData = new GitHubDataService({
    gateway: repositoryGateway,
    cache: taskCache,
  });
  const settingsStore = new FileUiSettingsStore(
    path.join(app.getPath('userData'), 'settings.json'),
  );
  registerAuthIpc(authService);
  registerRepositoryIpc(repositoryData);
  registerSettingsIpc(settingsStore);
  registerAppShellIpc();
  const clearLocalCache = async (): Promise<void> => {
    const parent = BrowserWindow.getFocusedWindow() ?? mainWindow;
    const confirmation = await (parent
      ? dialog.showMessageBox(parent, {
          type: 'warning',
          buttons: ['Cancel', 'Clear cache'],
          defaultId: 0,
          cancelId: 0,
          title: 'Clear local cache',
          message: 'Clear the local cache?',
          detail:
            'Cached repositories, issues, metadata, and comments will be removed. They will be downloaded from GitHub again. This does not sign you out or change anything on GitHub.',
        })
      : dialog.showMessageBox({
          type: 'warning',
          buttons: ['Cancel', 'Clear cache'],
          defaultId: 0,
          cancelId: 0,
          title: 'Clear local cache',
          message: 'Clear the local cache?',
          detail:
            'Cached repositories, issues, metadata, and comments will be removed. They will be downloaded from GitHub again. This does not sign you out or change anything on GitHub.',
        }));

    if (confirmation.response !== 1) {
      return;
    }

    try {
      taskCache.clear();
    } catch (error) {
      dialog.showErrorBox(
        'Could not clear the local cache',
        error instanceof Error ? error.message : String(error),
      );
      return;
    }

    const cleared = {
      type: 'info' as const,
      buttons: ['OK'],
      title: 'Local cache cleared',
      message: 'The local cache has been cleared.',
      detail:
        'Data will be downloaded from GitHub again on the next synchronization.',
    };
    await (parent
      ? dialog.showMessageBox(parent, cleared)
      : dialog.showMessageBox(cleared));
  };
  authService.subscribe((state) => {
    if (
      state.status !== 'signedIn' &&
      metadataWindow &&
      !metadataWindow.isDestroyed()
    ) {
      metadataWindow.close();
    }
  });
  registerApplicationMenu({
    authService,
    clearCache: () => {
      void clearLocalCache();
    },
    getMainWindow: () => mainWindow,
    openMetadataWindow,
  });
  app.setAppUserModelId('com.juanccilleruelo.branch-per-task-scm');
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
