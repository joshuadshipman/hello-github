#!/usr/bin/env node
// SC-PLUMB-AUDIT-P0-04: automated pricing & link consistency check for Plumbing surfaces.
// Exits 0 only if every published price on every surface matches pricing_tiers.json and
// there are zero dead `#demo`/`#pricing`-style anchors on pricing CTAs.
const fs = require('fs');
const path = require('path');

const ROOT = __dirname;
const pricing = JSON.parse(fs.readFileSync(path.join(ROOT, 'pricing_tiers.json'), 'utf8'));
const canonicalPrices = pricing.tiers.map(t => t.priceMonthly);

const surfaces = [
  path.join(ROOT, 'plumbing.html'),
  path.join(ROOT, '..', 'agentangel-io', 'index.html'),
  path.join(ROOT, '..', 'google_search_plumbing_lander.html')
];

let failures = 0;
let checkedCount = 0;

for (const file of surfaces) {
  const rel = path.relative(ROOT, file);
  if (!fs.existsSync(file)) {
    console.log(`SKIP (not present in this worktree): ${rel}`);
    continue;
  }
  checkedCount++;
  const html = fs.readFileSync(file, 'utf8');

  const dollarMatches = [...html.matchAll(/\$(\d{2,4})(?:\/mo|\/month)/g)].map(m => Number(m[1]));
  const badPrices = dollarMatches.filter(p => !canonicalPrices.includes(p) && p !== pricing.foundingContractorPilot.lockedRatePriceMonthly);
  if (badPrices.length > 0) {
    console.log(`FAIL ${rel}: found non-canonical /mo price(s): ${badPrices.join(', ')} (canonical: ${canonicalPrices.join(', ')})`);
    failures++;
  }

  const anchorMatches = [...html.matchAll(/href="(#[a-zA-Z0-9_-]+)"/g)].map(m => m[1]);
  for (const anchor of anchorMatches) {
    const id = anchor.slice(1);
    const idExists = new RegExp(`id=["']${id}["']`).test(html);
    if (!idExists) {
      console.log(`FAIL ${rel}: dead anchor link ${anchor} (no element with id="${id}")`);
      failures++;
    }
  }

  console.log(`OK ${rel}: prices=[${dollarMatches.join(', ') || 'none'}] anchors=[${anchorMatches.join(', ') || 'none'}]`);
}

if (checkedCount === 0) {
  console.log('FAIL: no Plumbing surfaces found to check.');
  process.exit(1);
}

if (failures > 0) {
  console.log(`\n${failures} consistency failure(s).`);
  process.exit(1);
}

console.log(`\nAll ${checkedCount} present Plumbing surface(s) consistent. 0 dead pricing links.`);
process.exit(0);
