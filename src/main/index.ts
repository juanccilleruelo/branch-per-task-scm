import path from 'node:path';

import { app, BrowserWindow, safeStorage } from 'electron';
import started from 'electron-squirrel-startup';

import { APP_NAME } from '../shared/appInfo';
import { GitHubAuthService } from './auth/githubAuthService';
import { registerAuthIpc } from './auth/registerAuthIpc';
import { EncryptedFileSessionStore } from './auth/sessionStore';
import { GITHUB_OAUTH_CLIENT_ID, GITHUB_OAUTH_SCOPES } from './github/config';
import { GitHubDeviceFlowClient } from './github/deviceFlowClient';
import { OctokitProfileClient } from './github/profileClient';

let mainWindow: BrowserWindow | null = null;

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
    autoHideMenuBar: true,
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
  registerAuthIpc(authService);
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
