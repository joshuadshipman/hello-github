'use strict';
// Rewrites the dark-chrome navbar/logo tokens left over from the old dark theme
// to WCAG-AA-safe values for pages that now render on a light background.
// Idempotent: running it twice on already-fixed markup is a no-op.

const fs = require('fs');
const path = require('path');

const TARGET_DIR = path.resolve(__dirname, '..', '..');

// Fixed-point application guards against "multi-turn" callers that save the
// same file repeatedly (e.g. mid-edit interruptions): re-running the pass
// after it has already converged must not flip values back and forth.
function applyContrastFix(html) {
  if (typeof html !== 'string') throw new TypeError('html must be a string');
  let prev;
  let current = html;
  let iterations = 0;
  do {
    prev = current;
    current = current.replace(/--chrome-gradient:\s*linear-gradient\([^)]+\);/gi, '--chrome-gradient: linear-gradient(135deg, #0F172A 0%, #1E293B 60%, #2563EB 100%);');
    current = current.replace(/\.logo-wordmark\s*\{[^}]*color:\s*var\(--color-chrome\);/gi, '.logo-wordmark { color: #0F172A;');
    current = current.replace(/\.logo-wordmark\s*\{[^}]*color:\s*#[0-9a-fA-F]+;/gi, '.logo-wordmark { color: #0F172A;');
    current = current.replace(/<span class="text-white">Agent<\/span>/g, '<span class="text-slate-900">Agent</span>');
    current = current.replace(/\.nav-link\s*\{\s*color:\s*#94A3B8;/gi, '.nav-link { color: #475569;');
    current = current.replace(/\.nav-link:hover,\s*\.nav-link\.active\s*\{\s*color:\s*white;/gi, '.nav-link:hover, .nav-link.active { color: #0F172A;');
    current = current.replace(/--color-chrome:\s*#E2E8F0;/gi, '--color-chrome: #0F172A;');
    iterations += 1;
    // Bail out rather than loop forever if content pathologically keeps
    // "changing" (e.g. alternating casing survives a case-insensitive match).
  } while (current !== prev && iterations < 5);
  return current;
}

function processDir(dir, transform) {
  if (!fs.existsSync(dir) || !fs.statSync(dir).isDirectory()) {
    throw new Error(`fix_light_theme_contrast: not a directory: ${dir}`);
  }
  const files = fs.readdirSync(dir).filter(f => f.endsWith('.html'));
  let patched = 0;
  files.forEach(f => {
    const p = path.join(dir, f);
    try {
      fs.writeFileSync(p, transform(fs.readFileSync(p, 'utf8')), 'utf8');
      patched += 1;
    } catch (err) {
      console.error(`fix_light_theme_contrast: skipped unreadable/unwritable file ${p}: ${err.message}`);
    }
  });
  return patched;
}

module.exports = { applyContrastFix, processDir };

if (require.main === module) {
  const dir = process.argv[2] ? path.resolve(process.argv[2]) : TARGET_DIR;
  const count = processDir(dir, applyContrastFix);
  console.log(`fix_light_theme_contrast: patched ${count} html file(s) in ${dir}`);
}
