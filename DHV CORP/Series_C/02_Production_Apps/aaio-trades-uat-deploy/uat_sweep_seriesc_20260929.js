#!/usr/bin/env node
// TAIL-UAT-SERIESC-20260929-C2: mechanical UAT sweep for every page under
// Series_C/02_Production_Apps/agentangel-io/. Re-runs the same checks the
// backlog row asked for and prints a per-page pass/fail table with exit codes.
// Run from DHV CORP/: node Series_C/02_Production_Apps/agentangel-io/uat_sweep_seriesc_20260929.js
'use strict';
const path = require('path');
const fs = require('fs');
const { execFileSync } = require('child_process');

const DHV_ROOT = path.resolve(__dirname, '..', '..', '..');
const APP_DIR = path.resolve(__dirname);
const APP_REL = path.relative(DHV_ROOT, APP_DIR).split(path.sep).join('/');

const PAGES = fs.readdirSync(APP_DIR).filter(f => f.endsWith('.html'));

function run(cmd, args) {
  try {
    const out = execFileSync(cmd, args, { cwd: DHV_ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
    return { exit: 0, out };
  } catch (e) {
    return { exit: typeof e.status === 'number' ? e.status : 1, out: (e.stdout || '') + (e.stderr || '') };
  }
}

function checkDollarFigures(file) {
  const text = fs.readFileSync(file, 'utf8');
  const m = text.match(/\$[0-9][\d,]*/g);
  return m ? { exit: 1, out: `PRICE_FIGURE_FOUND: ${m.join(', ')}` } : { exit: 0, out: 'no $ figures' };
}

function checkOrbitron(file) {
  const text = fs.readFileSync(file, 'utf8');
  return /orbitron/i.test(text) ? { exit: 1, out: 'ORBITRON_FOUND' } : { exit: 0, out: 'no Orbitron' };
}

const results = [];
for (const page of PAGES) {
  const rel = `${APP_REL}/${page}`;
  const abs = path.join(APP_DIR, page);
  const row = { page, checks: {} };

  row.checks.console = run('node', ['_Shared/validators/page_console_check.js', '--root', APP_REL, '--page', page]);
  row.checks.image_mandate = run('node', ['_Shared/gates/image_mandate_gate.js', '--page', rel]);
  row.checks.brand_law_flagship = run('node', ['_Shared/gates/brand_law_gate.js', '--file', rel, '--tier', 'flagship']);
  row.checks.brand_law_tm = run('node', ['_Shared/gates/brand_law_gate.js', '--tm', rel]);
  row.checks.no_orbitron = checkOrbitron(abs);
  row.checks.no_price = checkDollarFigures(abs);

  results.push(row);
}

let anyFail = false;
console.log(`UAT SWEEP — ${APP_REL} — ${PAGES.length} page(s)\n`);
for (const row of results) {
  console.log(`== ${row.page} ==`);
  for (const [name, r] of Object.entries(row.checks)) {
    const ok = r.exit === 0;
    if (!ok) anyFail = true;
    console.log(`  [${ok ? 'PASS' : 'FAIL'}] ${name} (exit=${r.exit})`);
  }
}
console.log(`\nOVERALL: ${anyFail ? 'FAIL (see AI_FIX_QUEUE.md rows prefixed UATSWEEP-AASWEEP-*)' : 'PASS'}`);
process.exit(anyFail ? 1 : 0);
