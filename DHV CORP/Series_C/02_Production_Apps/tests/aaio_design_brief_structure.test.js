#!/usr/bin/env node
// Structural gate for AGENTANGEL_FABLE_5_1_DESIGN_PROGRAM.md (P0-AAIO-DESIGN-001).
// Fails if the brief loses its evidence sections, cites a source hash that no longer matches disk,
// or drops the explicit "not done" / blocking-decision disclosure.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT = path.resolve(__dirname, '..', '..', '..');
const BRIEF = path.join(ROOT, 'DHV CORP', 'Series_C', '01_Strategy_Docs', 'AGENTANGEL_FABLE_5_1_DESIGN_PROGRAM.md');
const md = fs.readFileSync(BRIEF, 'utf8');
const errs = [];

const required = [
  '## 1. Authoritative sources found', '## 2. Rules extracted', '## 3. Route / media inventory',
  '## 4. Validator baseline', '## 5. Design-debt findings', '## 6. Blocking decisions',
  '## 7. Not done in this slice', '## 8. Prohibited-mutation check',
];
for (const h of required) if (!md.includes(h)) errs.push(`missing section: ${h}`);

for (const d of ['/dev', 'light-surface', 'flagship-hero', 'refund', 'LinkedIn', 'pilot route']) {
  if (!md.includes(d)) errs.push(`blocking decision not named: ${d}`);
}

// every "| path | sha256 |" row must match the file on disk
const rowRe = /^\|\s*([^|]+?)\s*\|\s*([0-9a-f]{64})\s*\|$/gm;
let m, n = 0;
while ((m = rowRe.exec(md))) {
  const rel = m[1].replace(/\s*\(.*\)\s*$/, '');
  const file = path.join(ROOT, rel);
  n++;
  if (!fs.existsSync(file)) { errs.push(`hashed source missing: ${rel}`); continue; }
  const h = crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
  if (h !== m[2]) errs.push(`hash drift: ${rel}`);
}
if (n < 4) errs.push(`expected >=4 hashed sources, found ${n}`);

if (errs.length) { console.error('FAIL\n - ' + errs.join('\n - ')); process.exit(1); }
console.log(`PASS aaio_design_brief_structure (${required.length} sections, ${n} hashed sources verified)`);
