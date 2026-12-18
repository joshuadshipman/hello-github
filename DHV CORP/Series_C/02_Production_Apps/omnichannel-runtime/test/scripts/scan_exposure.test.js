'use strict';
// OMNI-SEC-001 — tests run on synthetic fixtures under os.tmpdir().
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const { scanContent } = require('../../../../../_Shared/secret_scan_gate.js');
const scan = require('../../scripts/scan_exposure.js');

// Secret-shaped value assembled at runtime so this source file holds no literal.
const FAKE_STRIPE = ['sk', 'live', ''].join('_') + 'X'.repeat(24);

function makeFixtureRepo() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'scan-exposure-'));
  execFileSync('git', ['init', '-q'], { cwd: root });
  const write = (rel, text) => {
    const abs = path.join(root, rel);
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, text, 'utf8');
  };
  const svc = 'DHV CORP/Series_C/02_Production_Apps/svc';
  write(`${svc}/creds.js`, `const stripeKey = "${FAKE_STRIPE}";\n`);
  write(`${svc}/hook.js`, "app.post('/webhook', (req, res) => {\n  stripe.webhooks.constructEvent(req.body, sig, secret);\n});\n");
  write(`${svc}/sms.js`, "app.post('/sms', (req, res) => res.send('ok'));\n");
  // Outside the scan roots: must be ignored.
  write('other/leak.js', `const stripeKey = "${FAKE_STRIPE}";\n`);
  // Tracked only if git-added; left untracked on purpose.
  write('DHV CORP/Governance/untracked.js', `const stripeKey = "${FAKE_STRIPE}";\n`);
  execFileSync('git', ['add', `${svc}`, 'other'], { cwd: root });
  execFileSync('git', ['add', 'DHV CORP/Series_C/02_Production_Apps/svc'], { cwd: root });
  return root;
}

test('variableNameFor returns the identifier and never a secret-shaped name', () => {
  assert.equal(scan.variableNameFor(`const apiKey = "${FAKE_STRIPE}";`), 'apiKey');
  assert.equal(scan.variableNameFor('no assignment here'), '(none)');
  assert.equal(scan.variableNameFor(`${FAKE_STRIPE} = 1`), '(redacted-name)');
});

test('runScan reports tracked secrets and webhook handlers only', () => {
  const root = makeFixtureRepo();
  try {
    const result = scan.runScan(root, ['DHV CORP/Series_C/02_Production_Apps', 'api']);
    assert.deepEqual(result.missing, ['api']);
    assert.equal(result.secrets.length, 1);
    assert.deepEqual(
      { file: result.secrets[0].file, line: result.secrets[0].line, name: result.secrets[0].name, type: result.secrets[0].type },
      { file: 'DHV CORP/Series_C/02_Production_Apps/svc/creds.js', line: 1, name: 'stripeKey', type: 'STRIPE_LIVE_KEY' }
    );
    const byFile = Object.fromEntries(result.webhooks.map((w) => [path.basename(w.file), w]));
    assert.equal(byFile['hook.js'].signature, 'present');
    assert.equal(byFile['sms.js'].signature, 'absent');
    assert.ok(byFile['sms.js'].patterns.includes('/sms'));
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('rendered report has exactly three "## " sections, no values, and passes scanContent', () => {
  const root = makeFixtureRepo();
  try {
    const result = scan.runScan(root, ['DHV CORP/Series_C/02_Production_Apps']);
    const md = scan.renderReport(result);
    assert.equal(md.split('\n').filter((l) => l.startsWith('## ')).length, 3);
    assert.ok(!md.includes('X'.repeat(24)));
    assert.ok(!md.includes(FAKE_STRIPE));
    assert.ok(md.includes('stripeKey'));

    const reportPath = path.join(root, 'docs', 'security', 'SECRETS_AND_WEBHOOKS_REPORT.md');
    scan.writeReport(reportPath, md);
    assert.equal(scanContent(fs.readFileSync(reportPath, 'utf8'), reportPath).length, 0);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
