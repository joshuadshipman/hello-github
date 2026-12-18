#!/usr/bin/env node
/**
 * verify_yt_series_c_01e8b10b.js - self-test for YT-SERIES-C-01E8B10B
 * Validates the Second Brain brief for Tejas AI "HOW TO Master AI in 2026" (MtETAoDeZjg).
 * Run: node verify_yt_series_c_01e8b10b.js   (exit 0 = pass, 1 = fail)
 */
'use strict';

const fs = require('fs');
const path = require('path');

const FILE = path.join(__dirname, '..', '01_Strategy_Docs', 'brain', 'YT_SERIES_C_MtETAoDeZjg.md');
const checks = [];
const check = (name, pass, detail) => checks.push({ name, pass: !!pass, detail });

const exists = fs.existsSync(FILE);
check('deliverable exists', exists, FILE);
const txt = exists ? fs.readFileSync(FILE, 'utf8') : '';
check('not a stub (>3000 bytes)', txt.length > 3000, `${txt.length} bytes`);
check('metadata tags', /^status:\s*active/m.test(txt) && /Tejas AI/.test(txt) && /series_c/.test(txt) && /MtETAoDeZjg/.test(txt));
for (const n of [1, 2, 3, 4, 5]) check(`section ${n} present`, new RegExp(`^## ${n}\\. `, 'm').test(txt));
for (const p of ['Phase 1', 'Phase 2', 'Phase 3', 'Phase 4', 'Phase 5']) check(`covers ${p}`, txt.includes(p));
check('evidence basis disclosed honestly', /could not be retrieved/.test(txt) && /description/.test(txt));
check('no placeholders', !/TODO|TBD|lorem|\/path\/to\//i.test(txt));

let failed = 0;
for (const c of checks) {
  if (!c.pass) failed++;
  console.log(`${c.pass ? 'PASS' : 'FAIL'}  ${c.name}${c.detail ? '  - ' + c.detail : ''}`);
}
console.log(failed ? `RESULT: FAIL (${failed})` : `RESULT: PASS (${checks.length}/${checks.length})`);
process.exit(failed ? 1 : 0);
