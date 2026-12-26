import { spawnSync } from 'node:child_process';
import { readFileSync, rmSync } from 'node:fs';

import { DEBUG_PID_FILE } from './debug-pid-file.mjs';

let processId = Number.NaN;

try {
  processId = Number.parseInt(readFileSync(DEBUG_PID_FILE, 'utf8').trim(), 10);
} catch {
  // No development process was recorded.
}

if (Number.isInteger(processId) && processId > 0) {
  if (process.platform === 'win32') {
    spawnSync('taskkill', ['/PID', String(processId), '/T', '/F'], {
      stdio: 'ignore',
    });
  } else {
    try {
      process.kill(processId, 'SIGTERM');
    } catch {
      // The process is already gone.
    }
  }
}

rmSync(DEBUG_PID_FILE, { force: true });
