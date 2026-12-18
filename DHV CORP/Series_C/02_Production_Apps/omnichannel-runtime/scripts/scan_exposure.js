#!/usr/bin/env node
'use strict';
/**
 * scan_exposure.js — OMNI-SEC-001
 * Writes docs/security/SECRETS_AND_WEBHOOKS_REPORT.md.
 *
 * (a) Secret-shaped literals: runs scanContent from the shared gate over
 *     git-tracked files. Reports path:line, variable name and pattern type only.
 *     Matched text and line content are never printed or written.
 * (b) HTTP webhook handlers: tracked JS/TS files matching a fixed pattern list,
 *     and whether a signature-check call appears in the same file.
 *
 * Pass 4 hardening (COS-FILE-AUDIT-SERIES-C-SCAN-EXPOSURE-04): the live
 * surface this scanner runs against is call-center/omnichannel content —
 * Mirofish multi-turn transcripts with interrupted speech, mid-sentence
 * digit corrections, EN/ES code-switching and noisy roadside audio get
 * dumped into tracked text files. None of that should ever crash the
 * scanner or produce an unhandled stack trace:
 *   - the cross-file require of _Shared/secret_scan_gate.js is now guarded;
 *     a missing/broken shared gate fails loud with a short, actionable
 *     message instead of a raw MODULE_NOT_FOUND stack (which can echo
 *     local filesystem paths).
 *   - adversarially large tracked files (e.g. a noisy transcript or base64
 *     audio blob accidentally committed as text) are skipped with a count
 *     in the report instead of being regex-scanned line by line.
 *   - non-ASCII / EN-ES code-switched content never throws: utf8 decoding
 *     and the assignment-name regex are byte/ASCII based and simply treat
 *     unmatched unicode as "no variable name", never as an error.
 *
 * Exit codes: 0 = report written, 1 = runtime error.
 */

const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const SHARED_GATE_REL = '../../../../_Shared/secret_scan_gate.js';

function loadScanContent() {
  try {
    return require(SHARED_GATE_REL).scanContent;
  } catch (err) {
    const resolved = path.resolve(__dirname, SHARED_GATE_REL);
    throw new Error(
      `scan_exposure: required shared gate not available at ${resolved} (${err.code || err.message}). ` +
      'This is a cross-file seam: scan_exposure.js cannot run without _Shared/secret_scan_gate.js.'
    );
  }
}

let scanContent;
try {
  scanContent = loadScanContent();
} catch (err) {
  if (require.main === module) {
    console.error(err.message);
    process.exit(1);
  }
  // Library consumers (e.g. the test suite) get the thrown error on require()
  // instead of a hard process.exit, so they can assert on it.
  throw err;
}

// Repo-relative roots to scan. Missing roots are recorded in the report.
const SCAN_ROOTS = [
  'DHV CORP/Series_C/02_Production_Apps',
  'DHV CORP/Governance',
  'api',
  'scripts'
];

// This tool's own files: they contain the pattern lists below, so they would
// report themselves as handlers.
const SELF_FILES = new Set([
  'DHV CORP/Series_C/02_Production_Apps/omnichannel-runtime/scripts/scan_exposure.js',
  'DHV CORP/Series_C/02_Production_Apps/omnichannel-runtime/test/scripts/scan_exposure.test.js'
]);

const WEBHOOK_PATTERNS = ['/webhook', '/sms', '/voice', 'twiml', 'stripe-signature'];

const SIGNATURE_CALL_RE = /\b(validateRequest|validateTwilioRequest|validateTwilioSignature|constructEvent|verifyWebhookSignature|verifySignature|verifyStripeSignature)\s*\(/;

const HANDLER_EXT_RE = /\.(c|m)?js$|\.ts$/;

const ASSIGN_RE = /([A-Za-z_$][\w$.-]*)\s*[:=]/;

const REPORT_REL = 'docs/security/SECRETS_AND_WEBHOOKS_REPORT.md';

// Adversarial-content guard: a Mirofish multi-turn transcript dump or a
// base64 audio blob accidentally committed as "text" can be tens of MB.
// Line-by-line regex scanning that is not worth doing for a single file;
// skip it and record the count instead of degrading scan latency for
// every other file in the same run.
const MAX_SCAN_BYTES = 5 * 1024 * 1024;

function listTrackedFiles(repoRoot, roots) {
  const existing = roots.filter((r) => fs.existsSync(path.join(repoRoot, r)));
  const missing = roots.filter((r) => !existing.includes(r));
  if (existing.length === 0) return { files: [], missing };
  let out;
  try {
    out = execFileSync('git', ['ls-files', '-z', '--', ...existing], {
      cwd: repoRoot,
      encoding: 'utf8',
      maxBuffer: 64 * 1024 * 1024
    });
  } catch (err) {
    throw new Error(`scan_exposure: git ls-files failed for roots [${existing.join(', ')}]: ${err.message}`);
  }
  const files = out.split('\0').filter(Boolean).map((f) => f.replace(/\\/g, '/'));
  return { files, missing };
}

// Returns a variable name for a finding. The name is only echoed if it is not
// itself secret-shaped; otherwise it is replaced with a placeholder.
function variableNameFor(lineContent) {
  const m = ASSIGN_RE.exec(lineContent);
  if (!m) return '(none)';
  if (scanContent(m[1], '').length) return '(redacted-name)';
  return m[1];
}

function scanFiles(repoRoot, relFiles) {
  const secrets = [];
  const webhooks = [];
  let scanned = 0;
  let skippedLarge = 0;

  for (const rel of relFiles) {
    if (SELF_FILES.has(rel)) continue;
    let buf;
    try {
      buf = fs.readFileSync(path.join(repoRoot, rel));
    } catch {
      continue;
    }
    if (buf.includes(0)) continue; // binary
    if (buf.length > MAX_SCAN_BYTES) {
      skippedLarge++;
      continue;
    }
    scanned++;
    const text = buf.toString('utf8');

    for (const f of scanContent(text, rel)) {
      secrets.push({
        file: rel,
        line: f.lineNum,
        name: variableNameFor(f.lineContent),
        type: f.patternId
      });
    }

    if (HANDLER_EXT_RE.test(rel)) {
      const lower = text.toLowerCase();
      const hits = WEBHOOK_PATTERNS.filter((p) => lower.includes(p));
      if (hits.length) {
        webhooks.push({
          file: rel,
          patterns: hits,
          signature: SIGNATURE_CALL_RE.test(text) ? 'present' : 'absent'
        });
      }
    }
  }

  return { secrets, webhooks, scanned, skippedLarge };
}

function runScan(repoRoot, roots = SCAN_ROOTS) {
  const { files, missing } = listTrackedFiles(repoRoot, roots);
  const { secrets, webhooks, scanned, skippedLarge } = scanFiles(repoRoot, files);
  return { roots, missing, secrets, webhooks, scanned, skippedLarge };
}

const esc = (s) => String(s).replace(/\|/g, '\\|');

function renderReport(result) {
  const lines = [];
  lines.push('# Secrets and Webhook Exposure Report');
  lines.push('');
  lines.push('Generated by `scripts/scan_exposure.js` (OMNI-SEC-001). Only location, variable name and type are recorded; no values.');
  lines.push('');
  lines.push('## Secret-shaped literals');
  lines.push('');
  if (result.secrets.length === 0) {
    lines.push('None found.');
  } else {
    lines.push('| Path | Line | Variable | Type |');
    lines.push('|---|---|---|---|');
    for (const s of result.secrets) {
      lines.push(`| ${esc(s.file)} | ${s.line} | ${esc(s.name)} | ${esc(s.type)} |`);
    }
  }
  lines.push('');
  lines.push('## Webhook handlers');
  lines.push('');
  if (result.webhooks.length === 0) {
    lines.push('None found.');
  } else {
    lines.push('| Path | Matched patterns | Signature check |');
    lines.push('|---|---|---|');
    for (const w of result.webhooks) {
      lines.push(`| ${esc(w.file)} | ${esc(w.patterns.join(', '))} | ${w.signature} |`);
    }
  }
  lines.push('');
  lines.push('## Scan scope');
  lines.push('');
  lines.push(`- Roots scanned: ${result.roots.filter((r) => !result.missing.includes(r)).join(', ') || 'none'}`);
  lines.push(`- Roots missing from repo: ${result.missing.join(', ') || 'none'}`);
  lines.push(`- Git-tracked text files scanned: ${result.scanned}`);
  lines.push(`- Oversized files skipped (> ${MAX_SCAN_BYTES} bytes): ${result.skippedLarge}`);
  lines.push(`- Secret rules: shared gate SECRET_PATTERNS (_Shared/secret_scan_gate.js)`);
  lines.push(`- Webhook patterns: ${WEBHOOK_PATTERNS.join(', ')}`);
  lines.push('');
  return lines.join('\n');
}

function writeReport(reportPath, markdown) {
  fs.mkdirSync(path.dirname(reportPath), { recursive: true });
  fs.writeFileSync(reportPath, markdown, 'utf8');
}

function main() {
  const repoRoot = execFileSync('git', ['rev-parse', '--show-toplevel'], {
    cwd: __dirname,
    encoding: 'utf8'
  }).trim();
  const result = runScan(repoRoot);
  const reportPath = path.join(__dirname, '..', REPORT_REL);
  writeReport(reportPath, renderReport(result));
  console.log(`secrets=${result.secrets.length} webhooks=${result.webhooks.length} report=${REPORT_REL}`);
}

if (require.main === module) {
  try {
    main();
  } catch (err) {
    console.error(`scan_exposure: ${err.message}`);
    process.exit(1);
  }
}

module.exports = {
  SCAN_ROOTS,
  WEBHOOK_PATTERNS,
  MAX_SCAN_BYTES,
  listTrackedFiles,
  variableNameFor,
  scanFiles,
  runScan,
  renderReport,
  writeReport
};
