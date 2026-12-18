#!/usr/bin/env node
// P0-SERIESC-LEG01: one-shot injector for the Tex. Ins. Code Section 4101
// preliminary-intake non-adjudication disclosure banner across public claims
// routes. Run once, then delete.
'use strict';
const fs = require('fs');
const path = require('path');

const BANNER = '<div class="tic4101-disclosure" role="note" aria-label="Texas Insurance Code Section 4101 Notice" style="background:#FEF3C7;color:#78350F;border-bottom:1px solid #F59E0B;padding:10px 20px;font-size:.78rem;line-height:1.5;text-align:center">Notice (Tex. Ins. Code &sect; 4101): This page performs preliminary First Notice of Loss (FNOL) intake only. It is not an insurance adjustment, evaluation, or determination of coverage or liability, and no claim decision is made here. A licensed adjuster will review your claim and contact you with any coverage determination.</div>';

const files = [
  'claims.html',
  'claims-intake.html',
  'claims_demo.html',
  'claims_webchat_demo.html',
  path.join('auto-claims', 'index.html'),
  path.join('es', 'auto-claims', 'index.html'),
];

for (const rel of files) {
  const p = path.join(__dirname, rel);
  let src = fs.readFileSync(p, 'utf8');
  if (src.includes('tic4101-disclosure')) {
    console.log(`SKIP (already present): ${rel}`);
    continue;
  }
  let out;
  if (/<body[^>]*>/i.test(src)) {
    out = src.replace(/<body[^>]*>/i, (m) => m + '\n' + BANNER);
  } else if (/<\/head>/i.test(src)) {
    out = src.replace(/<\/head>/i, (m) => m + '\n' + BANNER);
  } else {
    throw new Error(`No <body> or </head> anchor found in ${rel}`);
  }
  fs.writeFileSync(p, out, 'utf8');
  console.log(`INJECTED: ${rel}`);
}
