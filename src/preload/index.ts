import { contextBridge, ipcRenderer } from 'electron';

import { APP_NAME, APP_SHORT_NAME } from '../shared/appInfo';
import type { BptBridge } from '../shared/bridge';
import type { AuthState } from '../shared/githubAuth';

const bptBridge: BptBridge = Object.freeze({
  appName: APP_NAME,
  appShortName: APP_SHORT_NAME,
  platform: process.platform,
  auth: {
    getState: () => ipcRenderer.invoke('github-auth:get-state'),
    signIn: () => ipcRenderer.invoke('github-auth:sign-in'),
    signOut: () => ipcRenderer.invoke('github-auth:sign-out'),
    openVerificationPage: () =>
      ipcRenderer.invoke('github-auth:open-verification'),
    onStateChanged: (listener: (state: AuthState) => void) => {
      const handler = (_event: Electron.IpcRendererEvent, state: AuthState) => {
        listener(state);
      };

      ipcRenderer.on('github-auth:state', handler);

      return () => {
        ipcRenderer.removeListener('github-auth:state', handler);
      };
    },
  },
});

contextBridge.exposeInMainWorld('bpt', bptBridge);
