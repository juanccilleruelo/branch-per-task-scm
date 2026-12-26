'use strict';

const { runVitestTests } = require('./core.cjs');
const { formatCliReport } = require('./report.cjs');

async function main() {
  const result = await runVitestTests();
  const exitCode = result.success ? 0 : result.engineError ? 2 : 1;

  process.stdout.write(formatCliReport(result));
  process.exitCode = exitCode;
}

main().catch((error) => {
  const message = error instanceof Error ? error.message : String(error);
  process.stderr.write(`BPT Test Runner failed: ${message}\n`);
  process.exitCode = 2;
});
