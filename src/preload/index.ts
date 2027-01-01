import { contextBridge, ipcRenderer } from 'electron';

import { APP_NAME, APP_SHORT_NAME } from '../shared/appInfo';
import type {
  ActiveRepositoryReference,
  AppMenuCommand,
} from '../shared/appShell';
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
  data: {
    listRepositories: () => ipcRenderer.invoke('github-data:list-repositories'),
    loadRepository: (owner: string, name: string) =>
      ipcRenderer.invoke('github-data:load-repository', { owner, name }),
    listComments: (owner: string, name: string, issueNumber: number) =>
      ipcRenderer.invoke('github-data:list-comments', {
        owner,
        name,
        issueNumber,
      }),
  },
  settings: {
    get: () => ipcRenderer.invoke('ui-settings:get'),
    setLastRepository: (fullName: string) =>
      ipcRenderer.invoke('ui-settings:set-last-repository', fullName),
  },
  app: {
    setActiveRepository: (repository: ActiveRepositoryReference | null) =>
      ipcRenderer.invoke('app-shell:set-active-repository', repository),
    onMenuCommand: (listener: (command: AppMenuCommand) => void) => {
      const handler = (
        _event: Electron.IpcRendererEvent,
        command: AppMenuCommand,
      ) => {
        listener(command);
      };

      ipcRenderer.on('app-menu:command', handler);

      return () => {
        ipcRenderer.removeListener('app-menu:command', handler);
      };
    },
  },
});

contextBridge.exposeInMainWorld('bpt', bptBridge);
