import { spawn } from 'node:child_process';
import { rmSync, writeFileSync } from 'node:fs';
import { createConnection } from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { DEBUG_PID_FILE } from './debug-pid-file.mjs';
import { prepareElectronRuntime } from './electron-runtime.mjs';

const projectRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '..',
);

const forgeCli = path.join(
  projectRoot,
  'node_modules',
  '@electron-forge',
  'cli',
  'dist',
  'electron-forge.js',
);

const debug = process.argv.includes('--debug');
const runMode = process.argv.includes('--run');
const recordProcessId = debug || runMode;
const electronRuntimePath =
  process.env.ELECTRON_OVERRIDE_DIST_PATH ||
  prepareElectronRuntime(projectRoot);

const forgeArgs = [forgeCli, 'start'];

if (debug) {
  forgeArgs.push('--inspect-brk-electron');
}

if (process.platform === 'win32') {
  // On Windows the Electron dev runtime crashes with the Chromium sandbox
  // enabled on the development machine. Packaged builds keep the sandbox.
  forgeArgs.push('--', '--no-sandbox');
}

if (recordProcessId) {
  rmSync(DEBUG_PID_FILE, { force: true });
  writeFileSync(DEBUG_PID_FILE, String(process.pid));
}

if (debug) {
  process.stdout.write('BPT_DEBUG_BUILD\n');
}

const child = spawn(process.execPath, forgeArgs, {
  cwd: projectRoot,
  env: electronRuntimePath
    ? { ...process.env, ELECTRON_OVERRIDE_DIST_PATH: electronRuntimePath }
    : process.env,
  stdio: debug ? ['ignore', 'pipe', 'pipe'] : 'inherit',
  detached: recordProcessId && process.platform !== 'win32',
});

if (recordProcessId && process.platform !== 'win32') {
  const stop = () => {
    try {
      process.kill(-child.pid, 'SIGTERM');
    } catch {
      // The child process group is already gone.
    }

    process.exit(0);
  };

  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
}

let inspectorPoll = null;

if (debug) {
  let readyStarted = false;
  let recentOutput = '';
  const readyPattern =
    /Debugger listening on ws:\/\/(?:127\.0\.0\.1|\[::1\]):9229\//;

  const signalReady = () => {
    if (readyStarted) {
      return;
    }

    readyStarted = true;
    process.stdout.write('BPT_DEBUG_READY\n');

    if (inspectorPoll) {
      clearInterval(inspectorPoll);
      inspectorPoll = null;
    }
  };

  const forwardOutput = (chunk, output) => {
    output.write(chunk);

    if (readyStarted) {
      return;
    }

    recentOutput = (recentOutput + chunk.toString()).slice(-500);

    if (readyPattern.test(recentOutput)) {
      signalReady();
    }
  };

  child.stdout?.on('data', (chunk) => forwardOutput(chunk, process.stdout));
  child.stderr?.on('data', (chunk) => forwardOutput(chunk, process.stderr));

  const pollInspector = () => {
    const socket = createConnection({ host: '127.0.0.1', port: 9229 });

    socket.once('connect', () => {
      socket.destroy();
      signalReady();
    });
    socket.once('error', () => {
      socket.destroy();
    });
    socket.setTimeout(500, () => {
      socket.destroy();
    });
  };

  inspectorPoll = setInterval(pollInspector, 250);
  pollInspector();
}

child.on('error', (error) => {
  console.error(error);
  process.exitCode = 1;
});

child.on('exit', (code, signal) => {
  if (inspectorPoll) {
    clearInterval(inspectorPoll);
    inspectorPoll = null;
  }

  if (recordProcessId) {
    rmSync(DEBUG_PID_FILE, { force: true });
  }

  if (signal) {
    console.error(`electron-forge start was terminated by ${signal}.`);
    process.exitCode = 1;
    return;
  }

  process.exitCode = code ?? 0;
});
