// GL-AIQ-20 self-test: public Claims pages must show no $ pricing figures / "starting at",
// and must carry the TIC 4101 preliminary-record disclosure (EN + ES).
const fs = require('fs');
const path = require('path');

const PAGES = ['claims.html', 'claims-intake.html', 'es/claims.html', 'es/claims-intake.html'];
const dir = __dirname;

let failures = [];

for (const page of PAGES) {
  const full = path.join(dir, page);
  const html = fs.readFileSync(full, 'utf8');

  if (!/tic4101-disclosure/.test(html)) {
    failures.push(`${page}: missing TIC 4101 disclosure banner`);
  }
  if (!/4101/.test(html)) {
    failures.push(`${page}: missing reference to Tex. Ins. Code 4101`);
  }
  if (/\$[0-9]/.test(html)) {
    failures.push(`${page}: contains a dollar-figure pricing string`);
  }
  if (/starting at/i.test(html)) {
    failures.push(`${page}: contains "starting at" pricing language`);
  }
}

if (failures.length) {
  console.error('FAIL');
  for (const f of failures) console.error(' - ' + f);
  process.exit(1);
}

console.log('PASS: all 4 public claims pages are free of $ pricing copy and carry the TIC 4101 disclosure');
process.exit(0);
