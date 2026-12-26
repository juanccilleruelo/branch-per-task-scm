'use strict';

const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('node:path');

const { runVitestTests } = require('./core.cjs');
const { formatCliReport } = require('./report.cjs');

const cliMode = process.argv.includes('--cli');
const autoRun = process.argv.includes('--autorun');

app.setName('BPT Test Runner');

let mainWindow = null;
let currentRun = null;

function runTestsOnce() {
  if (!currentRun) {
    currentRun = runVitestTests().finally(() => {
      currentRun = null;
    });
  }

  return currentRun;
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1080,
    height: 760,
    minWidth: 760,
    minHeight: 520,
    show: false,
    autoHideMenuBar: true,
    backgroundColor: '#f6f8fa',
    title: 'BPT Test Runner',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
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

  mainWindow.webContents.on('before-input-event', (event, input) => {
    if (input.type === 'keyDown' && input.key === 'F5' && !input.isAutoRepeat) {
      event.preventDefault();
      mainWindow?.webContents.send('runner:run-requested');
    }
  });

  mainWindow.webContents.once('did-finish-load', () => {
    if (autoRun) {
      mainWindow?.webContents.send('runner:run-requested');
    }
  });

  void mainWindow.loadFile(path.join(__dirname, 'renderer', 'index.html'));
}

async function writeAndExit(text, exitCode) {
  await new Promise((resolve) => {
    process.stdout.write(text, resolve);
  });
  app.exit(exitCode);
}

if (cliMode) {
  app.whenReady().then(async () => {
    const result = await runTestsOnce();
    const exitCode = result.success ? 0 : result.engineError ? 2 : 1;

    await writeAndExit(formatCliReport(result), exitCode);
  });
} else {
  ipcMain.handle('runner:run-tests', () => runTestsOnce());

  app.whenReady().then(() => {
    app.setAppUserModelId(
      'com.juanccilleruelo.branch-per-task-scm.test-runner',
    );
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
}
