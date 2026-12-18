'use strict';
// tests/integration_builder.test.js — DoD functional test for
// candidatependingpromotion_build_series_c.js (BACKLOG-FAIL-CAND-MRRRDKEU-01).
// Run with: node tests/integration_builder.test.js

const fs = require('fs');
const path = require('path');
const assert = require('assert');
const { buildIntegration } = require('../candidatependingpromotion_build_series_c');

async function main() {
  const config = {
    integrationName: 'SampleIntegration',
    sourceSystem: 'CRM',
    targetSystem: 'ClaimsQueue',
    aiModel: 'local-stub',
  };

  const result = await buildIntegration(config);

  assert.strictEqual(result.status, 'success', 'status must be "success"');
  assert.ok(path.isAbsolute(result.outputPath), 'outputPath must be absolute');
  assert.ok(fs.existsSync(result.outputPath), 'output file must exist on disk');

  const written = fs.readFileSync(result.outputPath, 'utf8');
  assert.ok(
    written.includes('// Auto-generated integration for SampleIntegration'),
    'output file must contain the expected generated comment line'
  );

  // Adversarial vector 1 regression check: path traversal in integrationName must not escape output/.
  let blocked = false;
  try {
    await buildIntegration({ ...config, integrationName: '../../evil' });
  } catch (e) {
    blocked = true;
  }
  assert.ok(blocked, 'path-traversal integrationName must be rejected by validateConfig');

  console.log('TEST PASSED: buildIntegration returned expected result and output file exists.');
}

main().catch((err) => {
  console.error('TEST FAILED: ' + err.message);
  process.exit(1);
});
