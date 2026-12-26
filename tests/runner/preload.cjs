'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('bptTestRunner', {
  runTests: () => ipcRenderer.invoke('runner:run-tests'),
  onRunRequested: (callback) => {
    const listener = () => callback();
    ipcRenderer.on('runner:run-requested', listener);

    return () => {
      ipcRenderer.removeListener('runner:run-requested', listener);
    };
  },
});
