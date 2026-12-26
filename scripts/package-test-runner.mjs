import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { defaultSanitizePackageJson, packager } from '@electron/packager';

const require = createRequire(import.meta.url);
const electronVersion = require('electron/package.json').version;
const projectRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '..',
);

const outputPaths = await packager({
  dir: projectRoot,
  out: path.join(projectRoot, 'out', 'test-runner'),
  overwrite: true,
  platform: process.platform,
  arch: process.arch,
  electronVersion,
  name: 'BPT Test Runner',
  executableName: 'BPT-TestRunner',
  appBundleId: 'com.juanccilleruelo.branch-per-task-scm.test-runner',
  asar: false,
  prune: false,
  ignore: [
    /^\/\.git($|\/)/,
    /^\/\.vitest($|\/)/,
    /^\/\.webpack($|\/)/,
    /^\/out($|\/)/,
    /^\/node_modules\/electron($|\/)/,
  ],
  sanitizePackageJson: [
    defaultSanitizePackageJson,
    (packageJson) => ({
      ...packageJson,
      name: 'bpt-test-runner',
      productName: 'BPT Test Runner',
      main: 'tests/runner/main.cjs',
    }),
  ],
});

for (const outputPath of outputPaths) {
  console.log(`Packaged test runner: ${outputPath}`);
}
