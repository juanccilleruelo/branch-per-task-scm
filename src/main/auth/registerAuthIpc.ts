import { BrowserWindow, ipcMain, shell } from 'electron';

import type { AuthState } from '../../shared/githubAuth';
import type { GitHubAuthService } from './githubAuthService';

export function registerAuthIpc(service: GitHubAuthService): void {
  service.subscribe((state: AuthState) => {
    for (const window of BrowserWindow.getAllWindows()) {
      if (!window.isDestroyed()) {
        window.webContents.send('github-auth:state', state);
      }
    }
  });

  ipcMain.handle('github-auth:get-state', () => service.getState());
  ipcMain.handle('github-auth:sign-in', () => service.signIn());
  ipcMain.handle('github-auth:sign-out', () => service.signOut());
  ipcMain.handle('github-auth:open-verification', async () => {
    const state = service.getState();

    if (state.status !== 'awaitingAuthorization') {
      return;
    }

    const url = new URL(state.prompt.verificationUri);
    if (url.protocol !== 'https:' || url.hostname !== 'github.com') {
      throw new Error('Unsupported GitHub verification URL.');
    }

    await shell.openExternal(url.toString());
  });
}
