import { contextBridge } from 'electron';

import { APP_NAME, APP_SHORT_NAME } from '../shared/appInfo';
import type { BptBridge } from '../shared/bridge';

const bptBridge: BptBridge = Object.freeze({
  appName: APP_NAME,
  appShortName: APP_SHORT_NAME,
  platform: process.platform,
});

contextBridge.exposeInMainWorld('bpt', bptBridge);
