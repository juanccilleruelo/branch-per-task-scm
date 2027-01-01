import path from 'node:path';

import { app, BrowserWindow, safeStorage } from 'electron';
import started from 'electron-squirrel-startup';

import { APP_NAME } from '../shared/appInfo';
import type { ActiveRepositoryReference } from '../shared/appShell';
import { registerApplicationMenu } from './applicationMenu';
import { GitHubAuthService } from './auth/githubAuthService';
import { registerAuthIpc } from './auth/registerAuthIpc';
import { EncryptedFileSessionStore } from './auth/sessionStore';
import { GITHUB_OAUTH_CLIENT_ID, GITHUB_OAUTH_SCOPES } from './github/config';
import { GitHubDeviceFlowClient } from './github/deviceFlowClient';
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
  const settingsStore = new FileUiSettingsStore(
    path.join(app.getPath('userData'), 'settings.json'),
  );
  registerAuthIpc(authService);
  registerRepositoryIpc(repositoryGateway);
  registerSettingsIpc(settingsStore);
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
