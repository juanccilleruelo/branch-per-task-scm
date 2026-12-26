import { spawn } from 'node:child_process';
import { rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { DEBUG_PID_FILE } from './debug-pid-file.mjs';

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

if (debug) {
  let readyStarted = false;
  let recentOutput = '';
  const readyPattern =
    /Debugger listening on ws:\/\/(?:127\.0\.0\.1|\[::1\]):9229\//;

  const forwardOutput = (chunk, output) => {
    output.write(chunk);

    if (readyStarted) {
      return;
    }

    recentOutput = (recentOutput + chunk.toString()).slice(-500);

    if (readyPattern.test(recentOutput)) {
      readyStarted = true;
      process.stdout.write('BPT_DEBUG_READY\n');
    }
  };

  child.stdout?.on('data', (chunk) => forwardOutput(chunk, process.stdout));
  child.stderr?.on('data', (chunk) => forwardOutput(chunk, process.stderr));
}

child.on('error', (error) => {
  console.error(error);
  process.exitCode = 1;
});

child.on('exit', (code, signal) => {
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
