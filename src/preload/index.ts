import { contextBridge, ipcRenderer } from 'electron';

import { APP_NAME, APP_SHORT_NAME } from '../shared/appInfo';
import type {
  ActiveRepositoryReference,
  AppMenuCommand,
} from '../shared/appShell';
import type { BptBridge } from '../shared/bridge';
import type { AuthState } from '../shared/githubAuth';
import type {
  GitHubTaskCreateInput,
  GitHubTaskMetadataInput,
} from '../shared/githubRepository';
import type { TaskContentKind } from '../shared/taskContent';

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
    saveIssueDescription: (
      owner: string,
      name: string,
      issueNumber: number,
      body: string,
    ) =>
      ipcRenderer.invoke('github-data:save-issue-description', {
        body,
        name,
        issueNumber,
        owner,
      }),
    saveTaskComment: (
      owner: string,
      name: string,
      issueNumber: number,
      commentId: number | null,
      kind: TaskContentKind,
      content: string,
    ) =>
      ipcRenderer.invoke('github-data:save-task-comment', {
        commentId,
        content,
        issueNumber,
        kind,
        name,
        owner,
      }),
    createTask: (owner: string, name: string, input: GitHubTaskCreateInput) =>
      ipcRenderer.invoke('github-data:create-task', {
        owner,
        name,
        ...input,
      }),
    saveTaskMetadata: (
      owner: string,
      name: string,
      issueNumber: number,
      input: GitHubTaskMetadataInput,
    ) =>
      ipcRenderer.invoke('github-data:save-task-metadata', {
        owner,
        name,
        issueNumber,
        ...input,
      }),
  },
  settings: {
    get: () => ipcRenderer.invoke('ui-settings:get'),
    setLastRepository: (fullName: string) =>
      ipcRenderer.invoke('ui-settings:set-last-repository', fullName),
  },
  app: {
    openExternal: (url: string) =>
      ipcRenderer.invoke('app-shell:open-external', url),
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
