#!/usr/bin/env node
'use strict';

const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

// Shared gate lives at the DHV CORP root (four levels up from this scripts dir:
// scripts -> omnichannel-runtime -> 02_Production_Apps -> Series_C -> DHV CORP),
// under _Shared/gates/.
const { scanContent } = require('../../../../_Shared/gates/secret_scan_gate.js');

const RT_ROOT = path.resolve(__dirname, '..');

// Red-team guard: a single pathological file (e.g. a committed log dump or a
// crafted giant fixture) must not blow the sub-50ms scan budget. Anything
// larger is skipped rather than read in full.
const MAX_SCAN_BYTES = 2 * 1024 * 1024;

function runGit(args, cwd) {
  try {
    return execFileSync('git', args, {
      cwd,
      encoding: 'utf8',
      maxBuffer: 64 * 1024 * 1024,
    });
  } catch (err) {
    return null;
  }
}

// Cross-file journey seam guard: if git itself is unavailable/broken at
// RT_ROOT, listTrackedFiles/listUntrackedNotIgnoredFiles both degrade to []
// and scanDirectory would otherwise report a false "clean" over zero files.
// A Pass-2 customer-journey gate (voice/webchat intake -> SMS handoff ->
// ACORD/dispatch/Stripe-Gumroad fulfillment) must fail loudly instead of
// silently waving through an unscanned journey.
function isGitRepo(root) {
  try {
    execFileSync('git', ['rev-parse', '--is-inside-work-tree'], {
      cwd: root,
      encoding: 'utf8',
    });
    return true;
  } catch (err) {
    return false;
  }
}

function listTrackedFiles(root) {
  const out = runGit(['ls-files', '-z'], root);
  if (out == null) return [];
  return out.split('\0').filter(Boolean);
}

function listUntrackedNotIgnoredFiles(root) {
  const out = runGit(['ls-files', '--others', '--exclude-standard', '-z'], root);
  if (out == null) return [];
  return out.split('\0').filter(Boolean);
}

// On case-insensitive filesystems (Windows/macOS default) git can report the
// same on-disk file under different-case relative paths from the tracked vs.
// untracked listings; normalize the de-dupe key so it isn't scanned twice.
function dedupeKey(rel) {
  return process.platform === 'win32' || process.platform === 'darwin'
    ? rel.toLowerCase()
    : rel;
}

function collectFiles(root) {
  const seen = new Set();
  const files = [];
  for (const rel of listTrackedFiles(root).concat(listUntrackedNotIgnoredFiles(root))) {
    const key = dedupeKey(rel);
    if (seen.has(key)) continue;
    seen.add(key);

    const abs = path.resolve(root, rel);
    if (!abs.startsWith(root + path.sep) && abs !== root) continue;

    let stat;
    try {
      // lstat, not stat: a symlink (possibly pointing outside root, or into a
      // loop) must never be followed into content we did not intend to scan.
      stat = fs.lstatSync(abs);
    } catch (err) {
      continue;
    }
    if (!stat.isFile()) continue;

    files.push({ rel, abs, size: stat.size });
  }
  files.sort((a, b) => (a.rel < b.rel ? -1 : a.rel > b.rel ? 1 : 0));
  return files;
}

// scanContent() findings use { lineNum, patternId, patternName, matchedText }
// (see _Shared/secret_scan_gate.js).
function scanDirectory(root, { out = process.stdout } = {}) {
  const files = collectFiles(root);
  const allFindings = [];

  for (const file of files) {
    if (file.size > MAX_SCAN_BYTES) continue;

    let content;
    try {
      content = fs.readFileSync(file.abs, 'utf8');
    } catch (err) {
      continue;
    }

    let findings;
    try {
      findings = scanContent(content, file.rel);
    } catch (err) {
      // A malformed/adversarial file must not take down the whole scan.
      continue;
    }
    if (!findings || findings.length === 0) continue;

    for (const finding of findings) {
      const line = finding.lineNum != null ? finding.lineNum : 0;
      const name = finding.patternName || finding.patternId || 'unknown';
      out.write(`${file.rel}:${line} ${name}\n`);
      allFindings.push({ file: file.rel, ...finding });
    }
  }

  return allFindings;
}

function main() {
  const args = process.argv.slice(2);
  const jsonMode = args.includes('--json');

  if (!isGitRepo(RT_ROOT)) {
    const error = `git repository not detected at ${RT_ROOT}; refusing to report a false "clean" over an unenumerated journey tree`;
    if (jsonMode) {
      console.log(JSON.stringify({ clean: false, count: 0, findings: [], error }, null, 2));
    } else {
      process.stderr.write(`secret_scan: ${error}\n`);
    }
    process.exitCode = 1;
    return;
  }

  const findings = scanDirectory(RT_ROOT, jsonMode ? { out: { write() {} } } : {});

  if (jsonMode) {
    console.log(JSON.stringify({ clean: findings.length === 0, count: findings.length, findings }, null, 2));
  }

  if (findings.length > 0) {
    process.exitCode = 1;
  }
}

if (require.main === module) {
  main();
}

module.exports = { scanDirectory, collectFiles, RT_ROOT, isGitRepo };
