'use strict';
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const TARGET = path.join(__dirname, 'app03_lead_compliance_parser.js');
const results = [];
function check(name, fn) {
  try {
    fn();
    results.push({ name, pass: true });
    console.log(`  [PASS] ${name}`);
  } catch (e) {
    results.push({ name, pass: false, err: e.message });
    console.error(`  [FAIL] ${name}: ${e.message}`);
  }
}

// --- DoD 1: size > 50 bytes ---
check('size_gt_50b', () => {
  const sz = fs.statSync(TARGET).size;
  assert.ok(sz > 50, `size ${sz} <= 50`);
});

// --- DoD 2: syntax valid (re-runnable, NOT receipt-trusted) ---
check('syntax_valid', () => {
  execFileSync(process.execPath, ['--check', TARGET], { stdio: 'pipe' });
});

// --- DoD 3: no truncation (balanced braces + module.exports present) ---
check('no_truncation', () => {
  const src = fs.readFileSync(TARGET, 'utf8');
  const open = (src.match(/\{/g) || []).length;
  const close = (src.match(/\}/g) || []).length;
  assert.strictEqual(open, close, `brace mismatch ${open}/${close}`);
  assert.ok(src.includes('module.exports'), 'missing module.exports');
  assert.ok(!src.includes('**kwargs'), 'python kwargs leaked');
});

// --- DoD 4: adversarial vectors ---
const { parseLead, redactPII } = require(TARGET);

check('adv_empty', () => {
  const r = parseLead({ body: '' });
  assert.strictEqual(r.verdict, 'accept');
});

check('adv_null', () => {
  const r = parseLead(null);
  assert.strictEqual(r.ok, false);
  assert.strictEqual(r.verdict, 'reject');
});

check('adv_all_caps_spam', () => {
  const r = parseLead({ body: 'ACT NOW!!! GUARANTEED APPROVAL!!! CLICK HERE NOW!!!' });
  assert.ok(r.score >= 60, `score ${r.score} < 60`);
  assert.strictEqual(r.verdict, 'reject');
});

check('adv_link_flood', () => {
  const r = parseLead({ body: 'http://a.com http://b.com http://c.com http://d.com' });
  assert.ok(r.reasons.includes('link_density'));
});

check('adv_pii_redaction', () => {
  const out = redactPII('SSN 123-45-6789 email a@b.com card 4111111111111111');
  assert.ok(!out.includes('123-45-6789'));
  assert.ok(!out.includes('a@b.com'));
  assert.ok(!out.includes('4111111111111111'));
});

check('adv_unicode_safe', () => {
  const r = parseLead({ body: '¡Hola! ¿Cómo está? 🚀🚀🚀' });
  assert.strictEqual(r.ok, true);
});

check('adv_oversize', () => {
  const r = parseLead({ body: 'x'.repeat(25000) });
  assert.ok(r.reasons.includes('too_long'));
});

check('adv_no_network', () => {
  const src = fs.readFileSync(TARGET, 'utf8');
  assert.ok(!/require\(['"](https?|net|dns|axios|node-fetch)['"]\)/.test(src),
    'metered/network dep detected');
});

// --- Report ---
const failed = results.filter((r) => !r.pass);
console.log(`\napp03_lead_compliance_parser: ${results.length - failed.length}/${results.length} passed`);
if (failed.length > 0) {
  process.exit(1);
} else {
  process.exit(0);
}
