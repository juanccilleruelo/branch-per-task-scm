import {
  cpSync,
  existsSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
} from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';

const RUNTIME_MARKER = '.bpt-runtime-ready';

function readElectronVersion(electronPackageDirectory) {
  const packageJson = JSON.parse(
    readFileSync(path.join(electronPackageDirectory, 'package.json'), 'utf8'),
  );

  return typeof packageJson.version === 'string' ? packageJson.version : null;
}

export function prepareElectronRuntime(projectRoot) {
  if (process.platform !== 'win32') {
    return null;
  }

  const electronPackageDirectory = path.join(
    projectRoot,
    'node_modules',
    'electron',
  );
  const sourceDirectory = path.join(electronPackageDirectory, 'dist');
  const version = readElectronVersion(electronPackageDirectory);
  if (!version) {
    return null;
  }

  const localAppData =
    process.env.LOCALAPPDATA ?? path.join(homedir(), 'AppData', 'Local');
  const destination = path.join(
    localAppData,
    'branch-per-task-scm',
    'electron-runtime',
    version,
  );
  const markerPath = path.join(destination, RUNTIME_MARKER);
  const expectedMarker = `${version}\n`;

  if (
    existsSync(path.join(destination, 'electron.exe')) &&
    existsSync(markerPath) &&
    readFileSync(markerPath, 'utf8') === expectedMarker
  ) {
    return destination;
  }

  process.stdout.write(
    `Preparing the Windows Electron development runtime in ${destination}...\n`,
  );
  mkdirSync(destination, { recursive: true });
  cpSync(sourceDirectory, destination, { recursive: true, force: true });
  writeFileSync(markerPath, expectedMarker, 'utf8');
  return destination;
}
