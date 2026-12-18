'use strict';
// Self-test for niche_lead_scraper_cold_email_writer.js — OPP-SC-043
// Run: node niche_lead_scraper_cold_email_writer.selftest.js  (exits 0 on pass, 1 on fail)

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { parseHtmlDirectory, scoreLeads, draftColdEmail, run } = require('./niche_lead_scraper_cold_email_writer');

let passed = 0;
function test(name, fn) {
  try {
    fn();
    passed++;
    console.log('PASS - ' + name);
  } catch (err) {
    console.error('FAIL - ' + name);
    console.error(err);
    process.exitCode = 1;
  }
}

const html = fs.readFileSync(path.join(__dirname, 'samples', 'niche_lead_directory_sample.html'), 'utf8');

test('parseHtmlDirectory extracts all leads with emails and pain points', () => {
  const leads = parseHtmlDirectory(html);
  assert.strictEqual(leads.length, 3);
  assert.strictEqual(leads[0].name, 'Summit Roofing Co');
  assert.strictEqual(leads[0].email, 'info@summitroofing.example.com');
  assert.strictEqual(leads[2].email, null);
});

test('scoreLeads ranks niche match + email + pain point above partial matches', () => {
  const leads = parseHtmlDirectory(html);
  const scored = scoreLeads(leads, 'roofing');
  assert.strictEqual(scored[0].name, 'Summit Roofing Co');
  assert.strictEqual(scored[0].score, 100);
  const noEmailLead = scored.find((l) => l.name === 'No Email Plumbing');
  assert.strictEqual(noEmailLead.score, 70);
  const hvacLead = scored.find((l) => l.name === 'Blue Ridge HVAC');
  assert.strictEqual(hvacLead.score, 50);
});

test('draftColdEmail never sends, only returns draft text referencing the pain point', () => {
  const leads = parseHtmlDirectory(html);
  const draft = draftColdEmail(leads[0], 'Jordan');
  assert.ok(draft.body.includes('DRAFT ONLY'));
  assert.ok(draft.body.includes('missing calls during storm season'));
  assert.ok(draft.body.includes('Jordan'));
  assert.strictEqual(draft.email, 'info@summitroofing.example.com');
});

test('run() end-to-end writes scored_leads.json and one draft file per lead to disk', () => {
  const tmpOut = fs.mkdtempSync(path.join(os.tmpdir(), 'lead-scraper-test-'));
  const result = run({
    inputPath: path.join(__dirname, 'samples', 'niche_lead_directory_sample.html'),
    niche: 'roofing',
    outDir: tmpOut,
    senderName: 'Test Sender',
  });
  assert.strictEqual(result.leadCount, 3);
  assert.strictEqual(result.draftCount, 3);
  const files = fs.readdirSync(tmpOut);
  assert.ok(files.includes('scored_leads.json'));
  assert.strictEqual(files.filter((f) => f.startsWith('draft_')).length, 3);
  const scoredJson = JSON.parse(fs.readFileSync(path.join(tmpOut, 'scored_leads.json'), 'utf8'));
  assert.strictEqual(scoredJson[0].name, 'Summit Roofing Co');
  fs.rmSync(tmpOut, { recursive: true, force: true });
});

if (process.exitCode === 1) {
  console.error(`\n${passed} passed, failures present.`);
  process.exit(1);
} else {
  console.log(`\nAll ${passed} tests passed.`);
  process.exit(0);
}
