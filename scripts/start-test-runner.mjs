import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const electronPath = require('electron');
const projectRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '..',
);
const runnerDirectory = path.join(projectRoot, 'tests', 'runner');
const args = [runnerDirectory];

if (process.platform === 'win32') {
  // On Windows the Electron dev runtime crashes with the Chromium sandbox
  // enabled on the development machine. Packaged builds keep the sandbox.
  args.push('--no-sandbox');
}

args.push(...process.argv.slice(2));

const child = spawn(electronPath, args, {
  cwd: projectRoot,
  stdio: 'inherit',
});

child.on('error', (error) => {
  console.error(error);
  process.exitCode = 1;
});

child.on('exit', (code, signal) => {
  if (signal) {
    console.error(`The test runner was terminated by ${signal}.`);
    process.exitCode = 1;
    return;
  }

  process.exitCode = code ?? 0;
});
