import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const indexPath = path.join(__dirname, 'public', 'index.html');

const GLYPH_MAP = [
  ['⚡', '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="display:inline-block;vertical-align:middle;margin:0 2px;"><path d="M13 2L3 14h9l-1 8 10-12h-9l1-8z"/></svg>'],
  ['→', '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="display:inline-block;vertical-align:middle;margin:0 2px;"><path d="M5 12h14M12 5l7 7-7 7"/></svg>'],
  ['✓', '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="display:inline-block;vertical-align:middle;margin:0 2px;"><path d="M20 6L9 17l-5-5"/></svg>'],
  ['⚠', '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="display:inline-block;vertical-align:middle;margin:0 2px;"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0zM12 9v4M12 17h.01"/></svg>'],
  ['▶', '<svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" style="display:inline-block;vertical-align:middle;margin:0 2px;"><polygon points="5 3 19 12 5 21 5 3"/></svg>'],
  ['●', '<svg width="8" height="8" viewBox="0 0 24 24" fill="currentColor" style="display:inline-block;vertical-align:middle;margin:0 2px;"><circle cx="12" cy="12" r="10"/></svg>'],
];

export function purgeGlyphs(html) {
  let replaced = 0;
  for (const [glyph, svg] of GLYPH_MAP) {
    const count = (html.match(new RegExp(glyph, 'g')) || []).length;
    if (count > 0) {
      html = html.split(glyph).join(svg);
      replaced += count;
    }
  }
  return { html, replaced };
}

export function run(targetPath = indexPath) {
  if (!fs.existsSync(targetPath)) {
    throw new Error(`_purge_glyphs: target file not found: ${targetPath}`);
  }

  const original = fs.readFileSync(targetPath, 'utf8');
  const { html, replaced } = purgeGlyphs(original);

  if (replaced === 0) {
    console.log('Zero glyph purge: no raw glyphs found, nothing to do');
    return { replaced, wrote: false };
  }

  fs.writeFileSync(targetPath, html, 'utf8');
  console.log(`Zero glyph purge complete: replaced ${replaced} glyph instance(s)`);
  return { replaced, wrote: true };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  try {
    run();
  } catch (err) {
    console.error(err.message);
    process.exit(1);
  }
}
