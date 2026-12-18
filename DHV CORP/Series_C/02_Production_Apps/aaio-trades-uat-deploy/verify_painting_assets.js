// Regression guard for AAIO-UAT-C6-PAINT-ASSETS-01: painting.html must keep resolving
// its favicon.svg and assets/fonts/dhv-type.css links, or every page load throws
// net::ERR_FILE_NOT_FOUND and the font-law gate fails open to browser-default fonts.
const fs = require('fs');
const path = require('path');

const dir = __dirname;
const required = ['favicon.svg', path.join('assets', 'fonts', 'dhv-type.css')];

let failed = false;
for (const rel of required) {
  const abs = path.join(dir, rel);
  if (!fs.existsSync(abs)) {
    console.error(`MISSING: ${rel}`);
    failed = true;
  } else {
    console.log(`OK: ${rel}`);
  }
}

process.exit(failed ? 1 : 0);
