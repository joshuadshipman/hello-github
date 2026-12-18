'use strict';
/**
 * Unit tests for OPP-SC-026 Website Health AI Chatbot (Series C / AgentAngel.io)
 * Run: node opp_sc_026_tool_test.js (exit 0 = pass)
 */
const assert = require('assert');
const path = require('path');
const fs = require('fs');
const os = require('os');
const { execFileSync, spawnSync } = require('child_process');

const tool = require('../tools/opp_sc_026_tool.js');
const toolPath = path.join(__dirname, '..', 'tools', 'opp_sc_026_tool.js');

// 1. Embedded self-tests
assert.strictEqual(tool.selfTest(), 10, 'all 10 embedded self-tests must pass');

// 2. CLI contract: --demo exits 0 and outputs Markdown report
const demoMd = execFileSync(process.execPath, [toolPath, '--demo']).toString();
assert.ok(demoMd.includes('# Website Health Audit:'));
assert.ok(demoMd.includes('## Category Breakdown'));
assert.ok(demoMd.includes('SEO & Discovery'));
assert.ok(demoMd.includes('Security & Headers'));

// 3. CLI contract: --demo --html exits 0 and outputs HTML dashboard
const demoHtml = execFileSync(process.execPath, [toolPath, '--demo', '--html', '--tenant', 'Acme Plumbing']).toString();
assert.ok(demoHtml.includes('<!DOCTYPE html>'));
assert.ok(demoHtml.includes('Website Health Dashboard'));
assert.ok(demoHtml.includes('Acme Plumbing'));
assert.ok(!demoHtml.includes('<script>alert'));

// 4. CLI contract: --audit <file> on a temporary custom HTML file
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'opp026t-'));
try {
  const customHtmlFile = path.join(tmp, 'test_site.html');
  fs.writeFileSync(
    customHtmlFile,
    `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>Custom Client Test Website</title>
  <meta name="description" content="A custom client website for comprehensive health validation.">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <link rel="canonical" href="https://custom.example.com/">
  <meta property="og:title" content="Custom Client">
  <meta property="og:description" content="Custom site description">
</head>
<body>
  <header><h1>Custom Client</h1><nav><a href="/">Home</a></nav></header>
  <main><p>Content goes here.</p><img src="/img.png" alt="Clean image"></main>
</body>
</html>`
  );

  const auditOut = execFileSync(process.execPath, [toolPath, '--audit', customHtmlFile, '--tenant', 'Test Corp']).toString();
  assert.ok(auditOut.includes('# Website Health Audit:'));
  assert.ok(auditOut.includes('Test Corp'));

  // 5. CLI contract: --ask "<question>" with --audit <file>
  const askSec = execFileSync(
    process.execPath,
    [toolPath, '--ask', 'What are my security vulnerabilities?', '--audit', customHtmlFile]
  ).toString();
  assert.ok(askSec.includes('Security & Headers Score:'));
  assert.ok(askSec.includes('Remediation Prompt for Coding Agent'));

  const askSeo = execFileSync(
    process.execPath,
    [toolPath, '--ask', 'How is my SEO and title tag?', '--audit', customHtmlFile]
  ).toString();
  assert.ok(askSeo.includes('SEO & Discovery Score:'));

  const askFix = execFileSync(
    process.execPath,
    [toolPath, '--ask', 'Give me code fixes for this website', '--audit', customHtmlFile]
  ).toString();
  assert.ok(askFix.includes('Remediation Prompt for Coding Agent'));

  // 6. Failure contract: missing file / empty input exits with code 1, clean error
  const emptyFile = path.join(tmp, 'empty.html');
  fs.writeFileSync(emptyFile, '   \n');
  const failRes = spawnSync(process.execPath, [toolPath, '--audit', emptyFile], { encoding: 'utf8' });
  assert.strictEqual(failRes.status, 1);
  assert.ok(failRes.stderr.startsWith('FAIL:'));

  const missingRes = spawnSync(process.execPath, [toolPath, '--audit', path.join(tmp, 'nonexistent.html')], { encoding: 'utf8' });
  assert.strictEqual(missingRes.status, 1);
  assert.ok(missingRes.stderr.startsWith('FAIL:'));

  // 7. Build contract: artifact creation and standalone module execution
  const artOut = path.join(tmp, 'artifact_dist');
  const buildOutput = JSON.parse(
    execFileSync(
      process.execPath,
      [toolPath, '--build', '--tenant', 'Staats Enterprise Health', '--out', artOut],
      { env: { ...process.env, AGENTANGEL_PAYMENT_LINK: '' } }
    ).toString()
  );

  assert.strictEqual(buildOutput.outreach_status, 'STAGED_PENDING_GATE_3_APPROVAL');
  assert.strictEqual(buildOutput.written.length, 8); // 6 artifact files + manifest + staged outreach

  const stagedOutreach = JSON.parse(
    fs.readFileSync(path.join(artOut, 'staats-enterprise-health-OUTREACH_STAGED_GATE3.json'), 'utf8')
  );
  assert.strictEqual(stagedOutreach.sent, false);
  assert.strictEqual(stagedOutreach.channel, 'hackernews');
  assert.strictEqual(stagedOutreach.payment_link_status, 'PAYMENT_LINK_PENDING');

  // Verify standalone module in artifact runs correctly
  const standaloneScript = path.join(artOut, 'staats-enterprise-health-website-health-chatbot.js');
  const sampleInput = path.join(artOut, 'staats-enterprise-health-sample-input.html');
  const standaloneRes = spawnSync(
    process.execPath,
    [standaloneScript, sampleInput, '--ask', 'How is my website health?'],
    { encoding: 'utf8' }
  );
  assert.strictEqual(standaloneRes.status, 0, standaloneRes.stderr);
  assert.ok(standaloneRes.stdout.includes('Website Health Overall Score'));

} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}

// 8. Gate-3 outbound protection guarantee
const outreachCheck = tool.stageOutreach({ tenantName: 'Staats Check' });
assert.strictEqual(outreachCheck.sent, false);
assert.strictEqual(outreachCheck.status, 'STAGED_PENDING_GATE_3_APPROVAL');
assert.strictEqual(outreachCheck.channel, 'hackernews');

console.log('opp_sc_026_tool_test: PASS');
