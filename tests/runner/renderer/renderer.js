'use strict';

const api = window.bptTestRunner;

const runButton = document.getElementById('run-button');
const runState = document.getElementById('run-state');
const results = document.getElementById('results');
const lastRun = document.getElementById('last-run');
const errorPanel = document.getElementById('error-panel');
const errorMessage = document.getElementById('error-message');
const engineOutput = document.getElementById('engine-output');
const engineStdout = document.getElementById('engine-stdout');
const engineStderr = document.getElementById('engine-stderr');
const summary = {
  passed: document.getElementById('summary-passed'),
  failed: document.getElementById('summary-failed'),
  skipped: document.getElementById('summary-skipped'),
  total: document.getElementById('summary-total'),
  duration: document.getElementById('summary-duration'),
};

let isRunning = false;

function createElement(tagName, className, text) {
  const element = document.createElement(tagName);
  if (className) {
    element.className = className;
  }
  if (text !== undefined) {
    element.textContent = text;
  }
  return element;
}

function formatDuration(durationMs) {
  if (!Number.isFinite(durationMs)) {
    return '';
  }

  if (durationMs < 1000) {
    return `${Math.round(durationMs * 10) / 10} ms`;
  }

  return `${(durationMs / 1000).toFixed(2)} s`;
}

function statusBucket(status) {
  if (status === 'passed') {
    return 'passed';
  }

  if (status === 'failed') {
    return 'failed';
  }

  return 'skipped';
}

function statusLabel(bucket) {
  if (bucket === 'passed') {
    return 'PASS';
  }

  if (bucket === 'failed') {
    return 'FAIL';
  }

  return 'SKIP';
}

function getTestTitle(test) {
  if (typeof test.fullName === 'string' && test.fullName.length > 0) {
    return test.fullName;
  }

  const ancestors = Array.isArray(test.ancestorTitles)
    ? test.ancestorTitles
    : [];
  return [...ancestors, test.title ?? '(unnamed test)'].join(' › ');
}

function setSummary(report, durationMs) {
  if (!report) {
    for (const element of Object.values(summary)) {
      element.textContent = '—';
    }
    return;
  }

  summary.passed.textContent = String(report.numPassedTests ?? 0);
  summary.failed.textContent = String(report.numFailedTests ?? 0);
  summary.skipped.textContent = String(
    (report.numPendingTests ?? 0) + (report.numTodoTests ?? 0),
  );
  summary.total.textContent = String(report.numTotalTests ?? 0);
  summary.duration.textContent = formatDuration(durationMs) || '—';
}

function setRunState(label, variant) {
  runState.textContent = label;
  runState.className = `state state--${variant}`;
}

function createBadge(label, variant) {
  return createElement('span', `badge badge--${variant}`, label);
}

function renderFile(file) {
  const tests = Array.isArray(file.assertionResults)
    ? file.assertionResults
    : [];
  const failed =
    file.status === 'failed' || tests.some((test) => test.status === 'failed');
  const suite = createElement('details', 'suite');
  suite.open = true;

  const fileSummary = createElement('summary', 'suite-summary');
  fileSummary.append(
    createBadge(failed ? 'FAIL' : 'PASS', failed ? 'failed' : 'passed'),
    createElement(
      'span',
      'suite-name',
      file.relativeName || file.name || '(unknown file)',
    ),
    createElement(
      'span',
      'suite-meta',
      tests.length === 1 ? '1 test' : `${tests.length} tests`,
    ),
  );
  suite.append(fileSummary);

  if (typeof file.message === 'string' && file.message.trim().length > 0) {
    suite.append(createElement('pre', 'failure-message', file.message.trim()));
  }

  const testList = createElement('div', 'test-list');
  for (const test of tests) {
    const bucket = statusBucket(test.status);
    const testRow = createElement('div', `test-row test-row--${bucket}`);
    const testMain = createElement('div', 'test-main');
    const duration = formatDuration(test.duration);

    testMain.append(
      createBadge(statusLabel(bucket), bucket),
      createElement('span', 'test-name', getTestTitle(test)),
      createElement('span', 'test-duration', duration ? `(${duration})` : ''),
    );
    testRow.append(testMain);

    for (const message of Array.isArray(test.failureMessages)
      ? test.failureMessages
      : []) {
      testRow.append(createElement('pre', 'failure-message', message));
    }

    testList.append(testRow);
  }

  if (tests.length > 0) {
    suite.append(testList);
  }

  return suite;
}

function renderResults(report) {
  results.replaceChildren();

  if (!report) {
    results.append(
      createElement(
        'div',
        'empty-state',
        'The test run failed before a result report was produced.',
      ),
    );
    return;
  }

  const files = Array.isArray(report.testResults) ? report.testResults : [];
  if (files.length === 0) {
    results.append(createElement('div', 'empty-state', 'No tests were found.'));
    return;
  }

  for (const file of files) {
    results.append(renderFile(file));
  }
}

function renderEngineOutput(result) {
  const hasOutput =
    (typeof result.stdout === 'string' && result.stdout.trim().length > 0) ||
    (typeof result.stderr === 'string' && result.stderr.trim().length > 0);

  engineOutput.hidden = !hasOutput;
  engineStdout.textContent = hasOutput ? (result.stdout || '').trim() : '';
  engineStderr.textContent = hasOutput ? (result.stderr || '').trim() : '';
}

function renderResult(result) {
  setSummary(result.report, result.durationMs);
  renderResults(result.report);

  const hasEngineError = Boolean(result.engineError);
  errorPanel.hidden = !hasEngineError;
  errorMessage.textContent = hasEngineError ? result.engineError : '';

  renderEngineOutput(result);
  lastRun.textContent = `Last run at ${new Date().toLocaleTimeString()}`;

  if (hasEngineError) {
    setRunState('ERROR', 'failed');
    return;
  }

  setRunState(
    result.success ? 'PASS' : 'FAIL',
    result.success ? 'passed' : 'failed',
  );
}

function setRunning() {
  runButton.disabled = true;
  setRunState('Running', 'running');
  lastRun.textContent = 'Running…';
  errorPanel.hidden = true;
  engineOutput.hidden = true;
  for (const element of Object.values(summary)) {
    element.textContent = '—';
  }
  results.replaceChildren(
    createElement('div', 'empty-state', 'Running unit tests…'),
  );
}

async function runTests() {
  if (isRunning) {
    return;
  }

  isRunning = true;
  setRunning();

  try {
    if (!api) {
      throw new Error('The test runner bridge is unavailable.');
    }

    const result = await api.runTests();
    renderResult(result);
  } catch (error) {
    renderResult({
      success: false,
      engineError: error instanceof Error ? error.message : String(error),
      report: null,
      durationMs: 0,
      stdout: '',
      stderr: '',
    });
  } finally {
    isRunning = false;
    runButton.disabled = false;
  }
}

runButton.addEventListener('click', () => {
  void runTests();
});

window.addEventListener('keydown', (event) => {
  if (event.key === 'F5') {
    event.preventDefault();
    void runTests();
  }
});

api?.onRunRequested(() => {
  void runTests();
});
