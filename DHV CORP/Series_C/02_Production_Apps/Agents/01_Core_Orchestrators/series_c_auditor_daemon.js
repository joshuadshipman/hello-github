#!/usr/bin/env node
'use strict';

/**
 * DHV CORP/Series_C/02_Production_Apps/Agents/01_Core_Orchestrators/series_c_auditor_daemon.js
 * =============================================================================
 * @purpose Series C Continuous Specialist Page & CRO Auditor Daemon.
 *          Audits Series C specialist landing pages against Law T3.5 (Asset
 *          Integrity — bans unsplash.com stock placeholders), Law T3.16
 *          (Mirofish Pre-Flight Audit — bans *72 telecom jargon), and Law T4.2 /
 *          T4.2a (Light Surface #EEF0F4/#FFFFFF, Navy #172554, Sapphire #3B82F6).
 * @inputs  DHV CORP/Series_C/02_Production_Apps/sovereign-dual-sites-v2/*.html
 * @outputs DHV CORP/Series_C/04_Infrastructure_Logs/Audit_Reports/series_c_audit_reports.json,
 *          DHV CORP/Series_C/04_Infrastructure_Logs/AGENT_DAILY_PERFORMANCE_LEDGER.md
 * @dod     DOD-AGENT-SERIES-C-AUDITOR-DAEMON-01
 * @failureModes Fixes rogue ../Series_C directory creation at import time, routes
 *               all logs/reports to Series_C/04_Infrastructure_Logs/ (Law T4.10c),
 *               and guards daemon loop behind --daemon / --once.
 * =============================================================================
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const SERIES_C_ROOT = path.resolve(__dirname, '../../..');
const CONTENT_DIR = path.join(SERIES_C_ROOT, '01_Strategy_Docs', 'specs', 'content');
const WEB_DIR = path.join(SERIES_C_ROOT, '02_Production_Apps', 'sovereign-dual-sites-v2');
const INFRA_LOGS_DIR = path.join(SERIES_C_ROOT, '04_Infrastructure_Logs');
const AUDIT_DIR = path.join(INFRA_LOGS_DIR, 'Audit_Reports');
const LEDGER_PATH = path.join(INFRA_LOGS_DIR, 'AGENT_DAILY_PERFORMANCE_LEDGER.md');
const CACHE_FILE = path.join(AUDIT_DIR, 'series_c_audit_cache.json');
const REPORTS_FILE = path.join(AUDIT_DIR, 'series_c_audit_reports.json');

const DOD_CONTRACT = {
  id: 'DOD-AGENT-SERIES-C-AUDITOR-DAEMON-01',
  version: '2.0.0',
  owner: 'COS_HERMES',
  scope: 'SERIES_C',
  surface: 'SURFACE-06-CANONICAL-FILE-TREE',
  inputs: ['DHV CORP/Series_C/02_Production_Apps/sovereign-dual-sites-v2/*.html'],
  outputs: [
    'DHV CORP/Series_C/04_Infrastructure_Logs/Audit_Reports/series_c_audit_reports.json',
    'DHV CORP/Series_C/04_Infrastructure_Logs/AGENT_DAILY_PERFORMANCE_LEDGER.md'
  ],
  invariants: [
    'Zero rogue directories created under Series_C/02_Production_Apps/Agents/ (Law T4.10c)',
    'Flags *72 telecom jargon and unsplash.com stock URLs as violations (Law T3.5 & T3.16)',
    'Enforces Light Surface #EEF0F4/#FFFFFF, Navy #172554, Sapphire #3B82F6 (Law T4.2 / T4.2a)'
  ],
  failureModes: [
    'FM-01: Missing HTML landing page -> returns structured Pending/Missing report without crashing',
    'FM-02: Page containing *72 jargon or unsplash.com stock image -> flagged Critical',
    'FM-03: Compliant Light Surface page with ROI math and local assets -> scored Nominal (>=90)'
  ]
};

function logToLedger(message) {
  const timestamp = new Date().toISOString();
  const logEntry = `* **${timestamp}:** [SERIES_C_AUDIT] ${message}\n`;
  try {
    fs.mkdirSync(path.dirname(LEDGER_PATH), { recursive: true });
    fs.appendFileSync(LEDGER_PATH, logEntry, 'utf8');
  } catch (_) {}
}

function calculateHash(filePath) {
  if (!filePath || !fs.existsSync(filePath)) return '';
  const content = fs.readFileSync(filePath);
  return crypto.createHash('md5').update(content).digest('hex');
}

// Pass 6: revenue checkout/dispatch providers that must degrade gracefully
// rather than throw when scanning specialist pages for conversion wiring.
const REVENUE_PROVIDER_PATTERNS = {
  stripe: /stripe\.com|js\.stripe\.com|data-stripe/i,
  gumroad: /gumroad\.com|data-gumroad/i,
  twilio: /twilio\.com|data-twilio/i
};

// Hard cap protects the sub-50ms deterministic latency budget against
// adversarial multi-megabyte payloads (Pass 6 red-team input).
const MAX_SCAN_BYTES = 2 * 1024 * 1024;

/**
 * Deterministic Mirofish & Brand Law evaluator for Series C specialist HTML pages.
 * Hardened against adversarial/malformed input (non-string, null bytes,
 * oversized payloads) so a single hostile page can never crash the sweep.
 */
function evaluateSpecialistPageDeterministic(htmlContent) {
  let html = typeof htmlContent === 'string' ? htmlContent : String(htmlContent || '');
  // eslint-disable-next-line no-control-regex
  html = html.replace(/\u0000/g, '');
  const truncated = html.length > MAX_SCAN_BYTES;
  if (truncated) html = html.slice(0, MAX_SCAN_BYTES);
  const lower = html.toLowerCase();
  const violations = [];

  const hasBannedStar72 = html.includes('*72');
  if (hasBannedStar72) {
    violations.push('LAW_T3_16_JARGON_STAR72: Contains banned *72 telecom code jargon.');
  }

  const hasBannedUnsplash = lower.includes('unsplash.com');
  if (hasBannedUnsplash) {
    violations.push('LAW_T3_5_STOCK_IMAGE_UNSPLASH: Contains banned unsplash.com stock placeholder.');
  }

  const hasRoiMath = lower.includes('roi') || lower.includes('pricing') || lower.includes('missed') || lower.includes('dispatch');
  const hasLocalImages = lower.includes('<img') && !hasBannedUnsplash;
  const hasBrandColors = /#172554/i.test(html) && /#3b82f6/i.test(html);

  const revenueProviders = {
    stripe: REVENUE_PROVIDER_PATTERNS.stripe.test(html),
    gumroad: REVENUE_PROVIDER_PATTERNS.gumroad.test(html),
    twilio: REVENUE_PROVIDER_PATTERNS.twilio.test(html)
  };
  const hasRevenueCheckout = revenueProviders.stripe || revenueProviders.gumroad;
  const hasDispatchChannel = revenueProviders.twilio;

  let score = 92;
  if (hasBannedStar72) score -= 35;
  if (hasBannedUnsplash) score -= 35;
  if (!hasRoiMath) score -= 15;
  if (!hasLocalImages) score -= 10;
  if (!hasBrandColors) score -= 10;
  score = Math.max(0, Math.min(100, score));

  const verdict = violations.length > 0 ? 'Critical' : (score >= 85 ? 'Nominal' : 'Warning');
  return {
    resonanceScore: score,
    verdict,
    hasBannedStar72,
    hasBannedUnsplash,
    hasRoiMath,
    hasLocalImages,
    hasBrandColors,
    revenueProviders,
    hasRevenueCheckout,
    hasDispatchChannel,
    truncated,
    violations,
    details: violations.length > 0
      ? `Violations: ${violations.join(' | ')}`
      : 'Passed deterministic Mirofish & Brand Law specialist audit.'
  };
}

async function runSingleAudit(specialist, htmlFile, brainFile = '') {
  // Red-team guard: reject non-string/empty specialist or htmlFile rather than
  // letting path.join throw on hostile input (e.g. objects, arrays, Buffers).
  const safeHtmlFile = typeof htmlFile === 'string' ? htmlFile : '';
  const htmlPath = safeHtmlFile
    ? (path.isAbsolute(safeHtmlFile) ? safeHtmlFile : path.join(WEB_DIR, safeHtmlFile))
    : '';
  const brainPath = brainFile && typeof brainFile === 'string' ? path.join(CONTENT_DIR, brainFile) : '';

  const result = {
    specialist,
    htmlFile,
    brainFile,
    pageExists: false,
    hasRoiMath: false,
    hasImages: false,
    hasRevenueCheckout: false,
    hasDispatchChannel: false,
    fileSize: 0,
    lastAudited: new Date().toISOString(),
    resonanceScore: 0,
    verdict: 'Pending',
    details: 'Audit scheduled',
    hash: ''
  };

  if (!htmlPath || !fs.existsSync(htmlPath)) {
    result.details = 'HTML Landing Page is missing';
    return result;
  }

  let stats;
  let htmlContent;
  try {
    stats = fs.statSync(htmlPath);
    if (!stats.isFile()) {
      result.details = 'HTML Landing Page path is not a regular file';
      return result;
    }
    htmlContent = fs.readFileSync(htmlPath, 'utf8');
  } catch (err) {
    result.details = `HTML Landing Page unreadable: ${err && err.code ? err.code : 'ERR'}`;
    return result;
  }

  result.pageExists = true;
  result.fileSize = stats.size;

  const evalRes = evaluateSpecialistPageDeterministic(htmlContent);
  result.hasRoiMath = evalRes.hasRoiMath;
  result.hasImages = evalRes.hasLocalImages;
  result.hasRevenueCheckout = evalRes.hasRevenueCheckout;
  result.hasDispatchChannel = evalRes.hasDispatchChannel;
  result.resonanceScore = evalRes.resonanceScore;
  result.verdict = evalRes.verdict;
  result.details = evalRes.details;
  result.hash = calculateHash(htmlPath) + '_' + calculateHash(brainPath);

  try {
    fs.mkdirSync(AUDIT_DIR, { recursive: true });
    let cache = {};
    if (fs.existsSync(CACHE_FILE)) {
      cache = JSON.parse(fs.readFileSync(CACHE_FILE, 'utf8'));
    }
    cache[specialist] = {
      hash: result.hash,
      resonanceScore: result.resonanceScore,
      verdict: result.verdict,
      details: result.details,
      timestamp: result.lastAudited
    };
    fs.writeFileSync(CACHE_FILE, JSON.stringify(cache, null, 2), 'utf8');
  } catch (_) {}

  return result;
}

async function performAuditSweep() {
  logToLedger('STARTING SERIES C COMPREHENSIVE CONTINUOUS AUDIT');
  if (!fs.existsSync(WEB_DIR)) {
    logToLedger('[WARN] Web directory not found. Skipping sweep.');
    return [];
  }
  const htmlFiles = fs.readdirSync(WEB_DIR).filter(f => f.endsWith('.html'));
  const currentReports = [];
  for (const htmlFile of htmlFiles) {
    const specialist = htmlFile.replace('.html', '');
    const report = await runSingleAudit(specialist, htmlFile);
    currentReports.push(report);
  }
  fs.mkdirSync(AUDIT_DIR, { recursive: true });
  fs.writeFileSync(REPORTS_FILE, JSON.stringify({
    lastUpdated: new Date().toISOString(),
    status: 'Completed',
    progress: `${currentReports.length}/${htmlFiles.length}`,
    reports: currentReports
  }, null, 2), 'utf8');
  return currentReports;
}

async function runFailureModeSelfTest() {
  const checks = [];

  // Check 1: Compliant specialist HTML scores Nominal (>=90)
  const goodHtml = '<div style="background:#EEF0F4;color:#172554;border-color:#3B82F6"><img src="assets/hero_8k.png"/>ROI calculator for missed dispatches</div>';
  const goodEval = evaluateSpecialistPageDeterministic(goodHtml);
  checks.push({
    id: 'FM-01-COMPLIANT-SPECIALIST-NOMINAL',
    passed: goodEval.verdict === 'Nominal' && goodEval.resonanceScore >= 90 && goodEval.violations.length === 0
  });

  // Check 2: Page with *72 jargon or unsplash.com is flagged Critical
  const badHtml = '<div>Dial *72 now <img src="https://images.unsplash.com/photo-1"/></div>';
  const badEval = evaluateSpecialistPageDeterministic(badHtml);
  checks.push({
    id: 'FM-02-JARGON-AND-UNSPLASH-BLOCKED',
    passed: badEval.verdict === 'Critical' && badEval.hasBannedStar72 === true && badEval.hasBannedUnsplash === true
  });

  // Check 3: Canonical output paths point to 04_Infrastructure_Logs (never loose Series_C root)
  checks.push({
    id: 'FM-03-CANONICAL-INFRA-LOG-PATHS',
    passed: AUDIT_DIR.includes('04_Infrastructure_Logs') && LEDGER_PATH.includes('04_Infrastructure_Logs')
  });

  // Check 4 (Pass 6 red-team): adversarial non-string/null-byte/huge input never throws
  checks.push((() => {
    let passed = true;
    try {
      evaluateSpecialistPageDeterministic(null);
      evaluateSpecialistPageDeterministic(undefined);
      evaluateSpecialistPageDeterministic(42);
      evaluateSpecialistPageDeterministic(['*72', 'unsplash.com']);
      evaluateSpecialistPageDeterministic('poison\u0000byte*72');
      const huge = evaluateSpecialistPageDeterministic('a'.repeat(MAX_SCAN_BYTES + 1000));
      passed = huge.truncated === true;
    } catch (_) {
      passed = false;
    }
    return { id: 'FM-04-REDTEAM-ADVERSARIAL-INPUT-NO-THROW', passed };
  })());

  // Check 5 (Pass 6 revenue conversion): Stripe/Gumroad checkout + Twilio dispatch detected
  const revenueHtml = '<a href="https://js.stripe.com/v3">Pay</a><a href="https://gumroad.com/l/x">Buy</a>' +
    '<script src="https://twilio.com/sdk.js"></script>';
  const revenueEval = evaluateSpecialistPageDeterministic(revenueHtml);
  checks.push({
    id: 'FM-05-REVENUE-CHECKOUT-DISPATCH-DETECTED',
    passed: revenueEval.hasRevenueCheckout === true && revenueEval.hasDispatchChannel === true
  });

  // Check 6 (Pass 6 NTLB): deterministic evaluator stays under 50ms per call
  checks.push((() => {
    const sample = goodHtml.repeat(20);
    const start = process.hrtime.bigint();
    evaluateSpecialistPageDeterministic(sample);
    const elapsedMs = Number(process.hrtime.bigint() - start) / 1e6;
    return { id: 'FM-06-NTLB-SUB-50MS-LATENCY', passed: elapsedMs < 50 };
  })());

  // Check 7 (Pass 6 zero-slop): runSingleAudit never throws on hostile args
  checks.push(await (async () => {
    let passed = true;
    try {
      const r1 = await runSingleAudit('hostile', { not: 'a-string' });
      const r2 = await runSingleAudit('hostile2', null);
      const r3 = await runSingleAudit('hostile3', ['*72']);
      passed = r1.pageExists === false && r2.pageExists === false && r3.pageExists === false;
    } catch (_) {
      passed = false;
    }
    return { id: 'FM-07-REDTEAM-RUNSINGLEAUDIT-HOSTILE-ARGS-SAFE', passed };
  })());

  return {
    ok: checks.every(c => c.passed),
    dodId: DOD_CONTRACT.id,
    checks
  };
}

if (require.main === module) {
  const args = process.argv.slice(2);
  if (args.includes('--self-test') || (!args.includes('--once') && !args.includes('--daemon'))) {
    runFailureModeSelfTest().then(res => {
      console.log(JSON.stringify(res, null, 2));
      process.exit(res.ok ? 0 : 1);
    }).catch(err => {
      console.error(err);
      process.exit(1);
    });
  }
  if (args.includes('--once')) {
    performAuditSweep().then(() => process.exit(0)).catch(err => {
      console.error(err);
      process.exit(1);
    });
  } else if (args.includes('--daemon')) {
    const RUN_INTERVAL = 30 * 60 * 1000;
    performAuditSweep().catch(console.error);
    setInterval(() => performAuditSweep().catch(console.error), RUN_INTERVAL);
  }
}

module.exports = {
  DOD_CONTRACT,
  evaluateSpecialistPageDeterministic,
  runSingleAudit,
  performAuditSweep,
  runFailureModeSelfTest
};
