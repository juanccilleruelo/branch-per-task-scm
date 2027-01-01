import { ipcMain, shell } from 'electron';

function readExternalUrl(value: unknown): string | null {
  if (typeof value !== 'string') {
    return null;
  }

  try {
    const url = new URL(value);
    return url.protocol === 'https:' || url.protocol === 'http:'
      ? url.toString()
      : null;
  } catch {
    return null;
  }
}

export function registerAppShellIpc(): void {
  ipcMain.handle('app-shell:open-external', async (_event, rawUrl) => {
    const url = readExternalUrl(rawUrl);
    if (!url) {
      throw new Error('Only HTTP and HTTPS links can be opened.');
    }

    await shell.openExternal(url);
  });
}
