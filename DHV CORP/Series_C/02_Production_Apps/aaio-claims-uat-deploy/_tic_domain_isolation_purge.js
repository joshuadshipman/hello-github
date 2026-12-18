/**
 * P0-SERIESC-DOM01 one-shot purge. Removes legacy Trades (agentangel-io)
 * directories and foreign cross-links from the Claims deploy bundle to
 * enforce Law T4.2 (Two-Website Split). Run once; safe to delete after.
 */
const fs = require('fs');
const path = require('path');

const ROOT = __dirname;

// 1. Delete legacy Trades directories that were copied into the Claims bundle.
for (const base of [ROOT, path.join(ROOT, 'es')]) {
  for (const trade of ['hvac', 'plumbing', 'roofing']) {
    const dir = path.join(base, trade);
    if (fs.existsSync(dir)) {
      fs.rmSync(dir, { recursive: true, force: true });
      console.log('removed ' + path.relative(ROOT, dir));
    }
  }
}

// 2. Strip the foreign Trades nav links from every remaining Claims page.
const NAV_LINK_LINE = /^[ \t]*<a href="\/(?:es\/)?(?:plumbing|hvac|roofing)\/" class="nav-a">[^<]*<\/a>\r?\n/gm;

function* walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) yield* walk(full);
    else if (entry.name.endsWith('.html')) yield full;
  }
}

let filesEdited = 0;
for (const file of walk(ROOT)) {
  let src = fs.readFileSync(file, 'utf8');
  const before = src;
  src = src.replace(NAV_LINK_LINE, '');
  if (src !== before) {
    fs.writeFileSync(file, src, 'utf8');
    filesEdited++;
    console.log('stripped trade nav links: ' + path.relative(ROOT, file));
  }
}

// 3. Remove the Trades "choose your specialist" promo block from the two
//    homepage variants (en + es); it only linked to the deleted directories.
for (const idx of [path.join(ROOT, 'index.html'), path.join(ROOT, 'es', 'index.html')]) {
  let src = fs.readFileSync(idx, 'utf8');
  const start = src.indexOf('<section class="pillars"');
  const end = src.indexOf('<div class="glass-panel" style="margin-top:44px');
  if (start !== -1 && end !== -1 && end > start) {
    src = src.slice(0, start) + src.slice(end);
    fs.writeFileSync(idx, src, 'utf8');
    console.log('removed Trades promo block: ' + path.relative(ROOT, idx));
  }
}

console.log('[PURGE] done. Files with stripped nav links: ' + filesEdited);
