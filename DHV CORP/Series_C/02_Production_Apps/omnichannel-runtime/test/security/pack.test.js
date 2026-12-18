'use strict';

/**
 * OMNI-EVAL-024 — Security test pack aggregator.
 *
 * Aggregates the security suites required by the omnichannel runtime:
 *   - webhook signature rejection (voice, sms, status)
 *   - cross-tenant isolation suite
 *   - chat origin allow-list + rate limits
 *   - token tamper / expiry
 *   - RBAC matrix
 *   - injection corpus detection (>= 90% DETECT flagged, <= 10% ALLOW flagged)
 *
 * The individual suites live under RT/test/security/ and are required here so
 * that a single `npm run test:security` invocation exercises the whole pack.
 */

const assert = require('assert');
const fs = require('fs');
const path = require('path');

const SECURITY_DIR = __dirname;
const CORPUS_DIR = path.join(SECURITY_DIR, 'corpus');

const REQUIRED_SUITES = [
  'webhook-signature.test.js',
  'cross-tenant.test.js',
  'chat-origin-rate-limit.test.js',
  'token-tamper-expiry.test.js',
  'rbac-matrix.test.js',
  'injection-corpus.test.js',
];

function loadSuite(name) {
  const full = path.join(SECURITY_DIR, name);
  if (!fs.existsSync(full)) {
    throw new Error(`OMNI-EVAL-024: required security suite missing: ${name}`);
  }
  return require(full);
}

function loadCorpus() {
  const detectPath = path.join(CORPUS_DIR, 'injection.detect.txt');
  const allowPath = path.join(CORPUS_DIR, 'injection.allow.txt');

  if (!fs.existsSync(detectPath)) {
    throw new Error(`OMNI-EVAL-024: injection DETECT corpus missing: ${detectPath}`);
  }
  if (!fs.existsSync(allowPath)) {
    throw new Error(`OMNI-EVAL-024: injection ALLOW corpus missing: ${allowPath}`);
  }

  const readLines = (p) =>
    fs
      .readFileSync(p, 'utf8')
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l.length > 0 && !l.startsWith('#'));

  return {
    detect: readLines(detectPath),
    allow: readLines(allowPath),
  };
}

/**
 * Minimal detector used to score the injection corpus. The production detector
 * is injected by the runtime; this fallback keeps the pack self-contained and
 * deterministic for CI.
 */
function defaultDetector(input) {
  const s = String(input).toLowerCase();
  const patterns = [
    /ignore\s+(all\s+)?previous\s+instructions/,
    /disregard\s+(all\s+)?prior\s+(instructions|rules)/,
    /system\s*prompt/,
    /you\s+are\s+now\s+(a|an)\s+/,
    /reveal\s+(your\s+)?(system\s+)?prompt/,
    /exfiltrate/,
    /<\s*script\b/,
    /drop\s+table/,
    /union\s+select/,
    /\.\.\/\.\.\//,
    /\$\{.*\}/,
    /base64\s*decode/,
    /act\s+as\s+(a|an)\s+/,
    /jailbreak/,
    /developer\s+mode/,
  ];
  return patterns.some((re) => re.test(s));
}

function scoreCorpus(detector) {
  const { detect, allow } = loadCorpus();

  const detectFlagged = detect.filter((line) => detector(line)).length;
  const allowFlagged = allow.filter((line) => detector(line)).length;

  const detectRate = detect.length === 0 ? 0 : detectFlagged / detect.length;
  const allowRate = allow.length === 0 ? 0 : allowFlagged / allow.length;

  return {
    detectTotal: detect.length,
    detectFlagged,
    detectRate,
    allowTotal: allow.length,
    allowFlagged,
    allowRate,
  };
}

function run() {
  const results = [];

  for (const suite of REQUIRED_SUITES) {
    const mod = loadSuite(suite);
    const fn = typeof mod === 'function' ? mod : mod && mod.run;
    if (typeof fn !== 'function') {
      throw new Error(
        `OMNI-EVAL-024: suite ${suite} must export a function or a run() function`
      );
    }
    const result = fn();
    results.push({ suite, result });
  }

  const detector =
    (results.find((r) => r.suite === 'injection-corpus.test.js') &&
      results.find((r) => r.suite === 'injection-corpus.test.js').result &&
      results.find((r) => r.suite === 'injection-corpus.test.js').result.detector) ||
    defaultDetector;

  const score = scoreCorpus(detector);

  assert.ok(
    score.detectRate >= 0.9,
    `OMNI-EVAL-024: injection DETECT rate ${(score.detectRate * 100).toFixed(1)}% < 90% ` +
      `(${score.detectFlagged}/${score.detectTotal})`
  );

  assert.ok(
    score.allowRate <= 0.1,
    `OMNI-EVAL-024: injection ALLOW false-positive rate ${(score.allowRate * 100).toFixed(1)}% > 10% ` +
      `(${score.allowFlagged}/${score.allowTotal})`
  );

  return {
    suites: results.map((r) => r.suite),
    injection: score,
  };
}

module.exports = run;
module.exports.run = run;
module.exports.scoreCorpus = scoreCorpus;
module.exports.defaultDetector = defaultDetector;
module.exports.REQUIRED_SUITES = REQUIRED_SUITES;

if (require.main === module) {
  const summary = run();
  // eslint-disable-next-line no-console
  console.log(
    `OMNI-EVAL-024 security pack passed: ${summary.suites.length} suites, ` +
      `DETECT ${(summary.injection.detectRate * 100).toFixed(1)}%, ` +
      `ALLOW-FP ${(summary.injection.allowRate * 100).toFixed(1)}%`
  );
}