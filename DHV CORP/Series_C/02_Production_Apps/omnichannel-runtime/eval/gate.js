#!/usr/bin/env node
'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT = path.resolve(__dirname, '..', '..');
const EVAL_DIR = path.join(ROOT, 'eval');
const OUT_DIR = path.join(EVAL_DIR, 'out');
const LATEST_PATH = path.join(OUT_DIR, 'latest.json');
const GATES_PATH = path.join(EVAL_DIR, 'gates.json');

const DEFAULT_GATES = {
  min_pass_rate_overall: 1.0,
  must_pass_categories: [],
  max_skipped: 0,
};

function readJson(filePath) {
  const raw = fs.readFileSync(filePath, 'utf8');
  return JSON.parse(raw);
}

function loadGates() {
  if (!fs.existsSync(GATES_PATH)) {
    return { gates: { ...DEFAULT_GATES }, pending: true };
  }
  const parsed = readJson(GATES_PATH);
  const gates = {
    min_pass_rate_overall:
      typeof parsed.min_pass_rate_overall === 'number'
        ? parsed.min_pass_rate_overall
        : DEFAULT_GATES.min_pass_rate_overall,
    must_pass_categories: Array.isArray(parsed.must_pass_categories)
      ? parsed.must_pass_categories.slice()
      : DEFAULT_GATES.must_pass_categories.slice(),
    max_skipped:
      typeof parsed.max_skipped === 'number'
        ? parsed.max_skipped
        : DEFAULT_GATES.max_skipped,
  };
  const pending = parsed.pending === true || parsed.pending === 'PENDING DEC-010';
  return { gates, pending };
}

function normalizeLatest(latest) {
  const categories = new Map();
  let total = 0;
  let passed = 0;
  let failed = 0;
  let skipped = 0;

  const rawCategories = latest && latest.categories ? latest.categories : {};
  const entries = Array.isArray(rawCategories)
    ? rawCategories.map((c) => [c.name || c.category || 'uncategorized', c])
    : Object.entries(rawCategories);

  for (const [name, cat] of entries) {
    const c = cat || {};
    const cTotal = Number(c.total || 0);
    const cPassed = Number(c.passed || 0);
    const cFailed = Number(c.failed || 0);
    const cSkipped = Number(c.skipped || 0);
    const passRate = cTotal > 0 ? cPassed / cTotal : 0;
    categories.set(name, {
      name,
      total: cTotal,
      passed: cPassed,
      failed: cFailed,
      skipped: cSkipped,
      pass_rate: passRate,
    });
    total += cTotal;
    passed += cPassed;
    failed += cFailed;
    skipped += cSkipped;
  }

  if (total === 0 && latest) {
    total = Number(latest.total || 0);
    passed = Number(latest.passed || 0);
    failed = Number(latest.failed || 0);
    skipped = Number(latest.skipped || 0);
  }

  const overallPassRate = total > 0 ? passed / total : 0;

  return {
    categories,
    total,
    passed,
    failed,
    skipped,
    overall_pass_rate: overallPassRate,
  };
}

function evaluate(normalized, gates) {
  const failures = [];

  if (normalized.overall_pass_rate < gates.min_pass_rate_overall) {
    failures.push(
      `overall pass rate ${(normalized.overall_pass_rate * 100).toFixed(2)}% < required ${(gates.min_pass_rate_overall * 100).toFixed(2)}%`
    );
  }

  if (normalized.skipped > gates.max_skipped) {
    failures.push(
      `skipped ${normalized.skipped} > max_skipped ${gates.max_skipped}`
    );
  }

  for (const name of gates.must_pass_categories) {
    const cat = normalized.categories.get(name);
    if (!cat) {
      failures.push(`must-pass category "${name}" missing from results`);
      continue;
    }
    if (cat.pass_rate < 1) {
      failures.push(
        `must-pass category "${name}" pass rate ${(cat.pass_rate * 100).toFixed(2)}% < 100%`
      );
    }
  }

  return failures;
}

function sha256(text) {
  return crypto.createHash('sha256').update(text).digest('hex');
}

function formatTable(normalized, gates) {
  const lines = [];
  const header = ['category', 'total', 'passed', 'failed', 'skipped', 'pass_rate', 'must_pass'];
  const rows = [header];

  const names = Array.from(normalized.categories.keys()).sort();
  for (const name of names) {
    const c = normalized.categories.get(name);
    rows.push([
      c.name,
      String(c.total),
      String(c.passed),
      String(c.failed),
      String(c.skipped),
      `${(c.pass_rate * 100).toFixed(2)}%`,
      gates.must_pass_categories.includes(name) ? 'yes' : 'no',
    ]);
  }

  rows.push([
    'TOTAL',
    String(normalized.total),
    String(normalized.passed),
    String(normalized.failed),
    String(normalized.skipped),
    `${(normalized.overall_pass_rate * 100).toFixed(2)}%`,
    '',
  ]);

  const widths = header.map((_, i) =>
    rows.reduce((max, row) => Math.max(max, String(row[i]).length), 0)
  );

  for (const row of rows) {
    lines.push(
      row
        .map((cell, i) => String(cell).padEnd(widths[i], ' '))
        .join(' | ')
    );
  }

  return lines.join('\n');
}

function main() {
  if (!fs.existsSync(LATEST_PATH)) {
    process.stderr.write(`gate: missing ${LATEST_PATH}\n`);
    process.exit(2);
  }

  const latestRaw = fs.readFileSync(LATEST_PATH, 'utf8');
  const latest = JSON.parse(latestRaw);
  const { gates, pending } = loadGates();
  const normalized = normalizeLatest(latest);
  const failures = evaluate(normalized, gates);

  const sha = sha256(latestRaw).slice(0, 12);
  const runDoc = {
    schema: 'evaluation_run/v1',
    sha,
    generated_at: new Date().toISOString(),
    source: path.relative(ROOT, LATEST_PATH).split(path.sep).join('/'),
    gates,
    gates_pending: pending,
    summary: {
      total: normalized.total,
      passed: normalized.passed,
      failed: normalized.failed,
      skipped: normalized.skipped,
      overall_pass_rate: normalized.overall_pass_rate,
    },
    categories: Array.from(normalized.categories.values()),
    failures,
    passed: failures.length === 0,
  };

  if (!fs.existsSync(OUT_DIR)) {
    fs.mkdirSync(OUT_DIR, { recursive: true });
  }
  const runPath = path.join(OUT_DIR, `run_${sha}.json`);
  fs.writeFileSync(runPath, JSON.stringify(runDoc, null, 2) + '\n', 'utf8');

  process.stdout.write(formatTable(normalized, gates) + '\n');
  if (pending) {
    process.stdout.write('gate: thresholds PENDING DEC-010, using strict defaults\n');
  }
  if (failures.length > 0) {
    for (const f of failures) {
      process.stdout.write(`gate: FAIL ${f}\n`);
    }
    process.stdout.write(`gate: wrote ${path.relative(ROOT, runPath).split(path.sep).join('/')}\n`);
    process.exit(1);
  }

  process.stdout.write(`gate: PASS wrote ${path.relative(ROOT, runPath).split(path.sep).join('/')}\n`);
  process.exit(0);
}

if (require.main === module) {
  main();
}

module.exports = {
  DEFAULT_GATES,
  loadGates,
  normalizeLatest,
  evaluate,
  formatTable,
  main,
};