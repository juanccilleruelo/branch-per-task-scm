'use strict';

function statusBucket(status) {
  if (status === 'passed') {
    return 'passed';
  }

  if (status === 'failed') {
    return 'failed';
  }

  return 'skipped';
}

function getSummary(report) {
  const passed = Number(report?.numPassedTests ?? 0);
  const failed = Number(report?.numFailedTests ?? 0);
  const pending = Number(report?.numPendingTests ?? 0);
  const todo = Number(report?.numTodoTests ?? 0);
  const total = Number(
    report?.numTotalTests ?? passed + failed + pending + todo,
  );

  return {
    passed,
    failed,
    skipped: pending + todo,
    total,
  };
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

function getTestTitle(test) {
  if (typeof test.fullName === 'string' && test.fullName.length > 0) {
    return test.fullName;
  }

  const ancestors = Array.isArray(test.ancestorTitles)
    ? test.ancestorTitles
    : [];
  return [...ancestors, test.title ?? '(unnamed test)'].join(' > ');
}

function indent(text, prefix) {
  return String(text)
    .split(/\r?\n/)
    .map((line) => `${prefix}${line}`)
    .join('\n');
}

function formatCliReport(result) {
  const lines = ['BPT Test Runner', ''];

  if (result.engineError) {
    lines.push(`Run failed: ${result.engineError}`);
    for (const detail of [result.stdout, result.stderr]) {
      if (typeof detail === 'string' && detail.trim().length > 0) {
        lines.push('', detail.trimEnd());
      }
    }

    return `${lines.join('\n')}\n`;
  }

  const report = result.report;
  if (!report) {
    lines.push('Run failed: no test report was returned.');
    return `${lines.join('\n')}\n`;
  }

  const files = Array.isArray(report.testResults) ? report.testResults : [];
  if (files.length === 0) {
    lines.push('No tests were found.');
  }

  for (const file of files) {
    const tests = Array.isArray(file.assertionResults)
      ? file.assertionResults
      : [];
    const failed =
      file.status === 'failed' ||
      tests.some((test) => test.status === 'failed');
    const fileName = file.relativeName || file.name || '(unknown file)';
    const countLabel = tests.length === 1 ? '1 test' : `${tests.length} tests`;

    lines.push(`${failed ? 'FAIL' : 'PASS'} ${fileName} (${countLabel})`);

    if (typeof file.message === 'string' && file.message.trim().length > 0) {
      lines.push(indent(file.message.trim(), '  '));
    }

    for (const test of tests) {
      const bucket = statusBucket(test.status);
      const label =
        bucket === 'passed' ? 'PASS' : bucket === 'failed' ? 'FAIL' : 'SKIP';
      const duration = formatDuration(test.duration);
      const durationLabel = duration ? ` (${duration})` : '';

      lines.push(`  ${label} ${getTestTitle(test)}${durationLabel}`);

      for (const message of Array.isArray(test.failureMessages)
        ? test.failureMessages
        : []) {
        lines.push(indent(message, '    '));
      }
    }

    lines.push('');
  }

  const summary = getSummary(report);
  lines.push(
    `${result.success ? 'PASS' : 'FAIL'} - ${summary.passed} passed, ${summary.failed} failed, ${summary.skipped} skipped, ${summary.total} total in ${formatDuration(result.durationMs)}`,
  );

  return `${lines.join('\n')}\n`;
}

module.exports = {
  formatCliReport,
  formatDuration,
  getSummary,
  getTestTitle,
  indent,
  statusBucket,
};
