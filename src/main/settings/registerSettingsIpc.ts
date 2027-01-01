import { ipcMain } from 'electron';

import {
  isValidRepositoryFullName,
  type UiSettingsStore,
} from './settingsStore';

export function registerSettingsIpc(store: UiSettingsStore): void {
  ipcMain.handle('ui-settings:get', () => store.get());
  ipcMain.handle(
    'ui-settings:set-last-repository',
    (_event, fullName: unknown) => {
      if (!isValidRepositoryFullName(fullName)) {
        throw new Error('A valid repository is required.');
      }

      return store.setLastRepository(fullName);
    },
  );
}
