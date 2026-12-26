'use strict';

const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const projectRoot = path.resolve(__dirname, '..', '..');
const vitestEntry = path.join(
  projectRoot,
  'node_modules',
  'vitest',
  'vitest.mjs',
);
const maxCapturedOutput = 200_000;

function stripAnsi(value) {
  if (typeof value !== 'string') {
    return value;
  }

  // ANSI escape sequences intentionally match a control character.
  // eslint-disable-next-line no-control-regex
  return value.replace(/\u001B\[[0-?]*[ -/]*[@-~]/g, '');
}

function findWritableReportFile() {
  const candidates = [
    path.join(os.tmpdir(), 'bpt-test-runner', 'vitest-report.json'),
    path.join(projectRoot, '.vitest', 'json', 'test-runner-report.json'),
  ];

  for (const candidate of candidates) {
    try {
      fs.mkdirSync(path.dirname(candidate), { recursive: true });
      const probe = `${candidate}.probe`;
      fs.writeFileSync(probe, '');
      fs.rmSync(probe, { force: true });
      return candidate;
    } catch {
      // Try the next candidate.
    }
  }

  return null;
}

function normalizeReport(report) {
  const testResults = Array.isArray(report.testResults)
    ? report.testResults
    : [];

  return {
    ...report,
    testResults: testResults
      .map((file) => ({
        ...file,
        relativeName: path
          .relative(projectRoot, file.name || '')
          .split(path.sep)
          .join('/'),
        message: stripAnsi(file.message || ''),
        assertionResults: (Array.isArray(file.assertionResults)
          ? file.assertionResults
          : []
        ).map((test) => ({
          ...test,
          failureMessages: (Array.isArray(test.failureMessages)
            ? test.failureMessages
            : []
          ).map(stripAnsi),
        })),
      }))
      .sort((left, right) =>
        left.relativeName.localeCompare(right.relativeName),
      ),
  };
}

function createErrorResult(message, extra = {}) {
  return {
    success: false,
    engineError: message,
    report: null,
    durationMs: 0,
    exitCode: 2,
    stdout: '',
    stderr: '',
    reportFile: null,
    ...extra,
  };
}

async function runVitestTests() {
  const startedAt = Date.now();

  if (!fs.existsSync(vitestEntry)) {
    return createErrorResult(`Vitest was not found at ${vitestEntry}.`);
  }

  const reportFile = findWritableReportFile();
  if (!reportFile) {
    return createErrorResult(
      'No writable location was found for the Vitest JSON report.',
    );
  }

  try {
    fs.rmSync(reportFile, { force: true });
  } catch {
    // Vitest will report any remaining file-system problem.
  }

  const args = [
    vitestEntry,
    'run',
    '--reporter=json',
    `--outputFile=${reportFile}`,
  ];

  return await new Promise((resolve) => {
    let finished = false;
    let stdout = '';
    let stderr = '';

    const finish = (result) => {
      if (finished) {
        return;
      }

      finished = true;
      resolve(result);
    };

    const child = spawn(process.execPath, args, {
      cwd: projectRoot,
      env: { ...process.env, ELECTRON_RUN_AS_NODE: '1', FORCE_COLOR: '0' },
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
    });

    const collect = (current, chunk) =>
      (current + chunk.toString()).slice(-maxCapturedOutput);

    child.stdout?.on('data', (chunk) => {
      stdout = collect(stdout, chunk);
    });
    child.stderr?.on('data', (chunk) => {
      stderr = collect(stderr, chunk);
    });

    child.once('error', (error) => {
      finish(
        createErrorResult(`Could not start Vitest: ${error.message}`, {
          stdout,
          stderr,
          reportFile,
        }),
      );
    });

    child.once('close', (code, signal) => {
      const durationMs = Date.now() - startedAt;
      let report = null;
      let engineError = null;

      try {
        if (!fs.existsSync(reportFile)) {
          throw new Error(
            `Vitest exited before writing its report${signal ? ` (signal ${signal})` : ''}.`,
          );
        }

        report = JSON.parse(fs.readFileSync(reportFile, 'utf8'));
      } catch (error) {
        engineError = error instanceof Error ? error.message : String(error);
      }

      if (engineError || !report) {
        finish(
          createErrorResult(engineError ?? 'Vitest returned an empty report.', {
            durationMs,
            exitCode: code ?? 2,
            stdout,
            stderr,
            reportFile,
          }),
        );
        return;
      }

      const normalizedReport = normalizeReport(report);
      const success = normalizedReport.success === true && code === 0;

      finish({
        success,
        engineError: null,
        report: normalizedReport,
        durationMs,
        exitCode: code ?? (success ? 0 : 1),
        stdout,
        stderr,
        reportFile,
      });
    });
  });
}

module.exports = {
  projectRoot,
  runVitestTests,
  stripAnsi,
};
