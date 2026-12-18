#!/usr/bin/env node
'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT = path.resolve(__dirname, '..', '..');
const EVAL_DIR = path.join(ROOT, 'eval');
const BASELINE_PATH = path.join(EVAL_DIR, 'baseline.json');
const LATEST_PATH = path.join(EVAL_DIR, 'latest.json');

function readJson(filePath) {
  const raw = fs.readFileSync(filePath, 'utf8');
  return JSON.parse(raw);
}

function writeJson(filePath, data) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, JSON.stringify(data, null, 2) + '\n', 'utf8');
}

function hashEventTypes(eventTypes) {
  const normalized = Array.isArray(eventTypes)
    ? eventTypes.map((t) => String(t)).sort()
    : [];
  return crypto
    .createHash('sha256')
    .update(JSON.stringify(normalized))
    .digest('hex');
}

function normalizeScenario(scenario) {
  const status = scenario && scenario.status ? String(scenario.status) : 'UNKNOWN';
  const eventTypes = scenario && Array.isArray(scenario.event_types)
    ? scenario.event_types
    : [];
  return {
    status,
    event_types_hash: hashEventTypes(eventTypes),
  };
}

function normalizeReport(report) {
  const out = {};
  if (!report || typeof report !== 'object') {
    return out;
  }
  const scenarios = report.scenarios || report.results || report;
  if (!scenarios || typeof scenarios !== 'object') {
    return out;
  }
  for (const [scenarioId, scenario] of Object.entries(scenarios)) {
    if (scenarioId === 'summary' || scenarioId === 'meta') {
      continue;
    }
    out[scenarioId] = normalizeScenario(scenario);
  }
  return out;
}

function loadLatest() {
  if (!fs.existsSync(LATEST_PATH)) {
    throw new Error(`Latest eval report not found at ${LATEST_PATH}`);
  }
  return normalizeReport(readJson(LATEST_PATH));
}

function loadBaseline() {
  if (!fs.existsSync(BASELINE_PATH)) {
    return null;
  }
  return normalizeReport(readJson(BASELINE_PATH));
}

function saveBaseline() {
  const latest = loadLatest();
  writeJson(BASELINE_PATH, latest);
  process.stdout.write(
    `Saved baseline with ${Object.keys(latest).length} scenario(s) to ${BASELINE_PATH}\n`
  );
  return 0;
}

function diffBaseline() {
  const baseline = loadBaseline();
  if (!baseline) {
    process.stderr.write(
      `Baseline not found at ${BASELINE_PATH}. Run with --save first.\n`
    );
    return 2;
  }
  const latest = loadLatest();

  const newlyFailing = [];
  const newlyPassing = [];
  const behaviourChanged = [];

  const allIds = new Set([
    ...Object.keys(baseline),
    ...Object.keys(latest),
  ]);

  for (const id of Array.from(allIds).sort()) {
    const base = baseline[id];
    const curr = latest[id];

    if (!base && curr) {
      if (curr.status === 'FAIL' || curr.status === 'FAILED') {
        newlyFailing.push(id);
      } else {
        behaviourChanged.push(id);
      }
      continue;
    }

    if (base && !curr) {
      behaviourChanged.push(id);
      continue;
    }

    const baseFailing = base.status === 'FAIL' || base.status === 'FAILED';
    const currFailing = curr.status === 'FAIL' || curr.status === 'FAILED';

    if (!baseFailing && currFailing) {
      newlyFailing.push(id);
    } else if (baseFailing && !currFailing) {
      newlyPassing.push(id);
    } else if (base.event_types_hash !== curr.event_types_hash) {
      behaviourChanged.push(id);
    }
  }

  const result = {
    newly_failing: newlyFailing,
    newly_passing: newlyPassing,
    behaviour_changed: behaviourChanged,
  };

  process.stdout.write(JSON.stringify(result, null, 2) + '\n');

  return newlyFailing.length > 0 ? 1 : 0;
}

function main(argv) {
  const args = argv.slice(2);
  const hasSave = args.includes('--save');
  const hasDiff = args.includes('--diff');

  if (hasSave && hasDiff) {
    process.stderr.write('Cannot use --save and --diff together.\n');
    return 2;
  }

  if (hasSave) {
    return saveBaseline();
  }

  if (hasDiff) {
    return diffBaseline();
  }

  process.stderr.write('Usage: baseline.js --save | --diff\n');
  return 2;
}

if (require.main === module) {
  process.exitCode = main(process.argv);
}

module.exports = {
  hashEventTypes,
  normalizeReport,
  normalizeScenario,
  saveBaseline,
  diffBaseline,
  main,
  BASELINE_PATH,
  LATEST_PATH,
};