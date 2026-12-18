#!/usr/bin/env node
'use strict';
// Replays .vercelignore (gitignore semantics, as Vercel CLI applies them) over a directory
// listing and reports which non-asset source files would still be deployed.
// Usage: node _tools/check_deploy_exposure.js [--dir <app dir>] [--ignore <.vercelignore>]
const fs = require('fs');
const path = require('path');

const arg = (n, d) => { const i = process.argv.indexOf(n); return i > -1 ? process.argv[i + 1] : d; };
const HERE = path.resolve(__dirname, '..');
const IGNORE_FILE = path.resolve(arg('--ignore', path.join(HERE, '.vercelignore')));
// The lane worktree only holds tracked files; the full app dir lives in the main checkout (read-only here).
const FALLBACK = 'C:/Users/17549/antigravity/DHV CORP/Series_C/02_Production_Apps/agentangel-io';
const ROOT = path.resolve(arg('--dir', fs.existsSync(path.join(HERE, 'compose.yaml')) ? HERE : FALLBACK));

// ---- gitignore matcher (subset: * ? ** / leading / trailing / ! #) ----
function globToRe(g) {
  let r = '';
  for (let i = 0; i < g.length; i++) {
    const c = g[i];
    if (c === '*') {
      if (g[i + 1] === '*') {
        if (g[i + 2] === '/') { r += '(?:.*/)?'; i += 2; } else { r += '.*'; i += 1; }
      } else r += '[^/]*';
    } else if (c === '?') r += '[^/]';
    else r += c.replace(/[.+^${}()|[\]\\]/g, '\\$&');
  }
  return r;
}
function parseRules(text) {
  const rules = [];
  for (let line of text.split(/\r?\n/)) {
    line = line.replace(/\s+$/, '');
    if (!line || line.startsWith('#')) continue;
    let neg = false;
    if (line.startsWith('!')) { neg = true; line = line.slice(1); }
    let dirOnly = false;
    if (line.endsWith('/')) { dirOnly = true; line = line.slice(0, -1); }
    const anchored = line.includes('/');
    line = line.replace(/^\//, '');
    rules.push({ neg, dirOnly, re: new RegExp('^' + (anchored ? '' : '(?:.*/)?') + globToRe(line) + '$') });
  }
  return rules;
}
function matchOne(rules, p, isDir) {
  let ig = false;
  for (const r of rules) if ((!r.dirOnly || isDir) && r.re.test(p)) ig = !r.neg;
  return ig;
}
function isIgnored(rules, p, isDir) {
  const parts = p.split('/');
  for (let i = 1; i < parts.length; i++) if (matchOne(rules, parts.slice(0, i).join('/'), true)) return true;
  return matchOne(rules, p, isDir);
}

const rules = parseRules(fs.readFileSync(IGNORE_FILE, 'utf8'));
const deploy = [];
(function walk(rel) {
  for (const e of fs.readdirSync(path.join(ROOT, rel), { withFileTypes: true })) {
    const p = rel ? rel + '/' + e.name : e.name;
    if (isIgnored(rules, p, e.isDirectory())) continue;
    if (e.isDirectory()) walk(p); else deploy.push(p);
  }
})('');

// ---- allowlist A: .js referenced by a shipped HTML <script src>, computed not asserted ----
const referenced = new Map();
for (const f of deploy.filter(f => /\.html$/i.test(f))) {
  const html = fs.readFileSync(path.join(ROOT, f), 'utf8');
  for (const m of html.matchAll(/<script\b[^>]*\bsrc\s*=\s*["']([^"']+)["']/gi)) {
    const s = m[1].split(/[?#]/)[0];
    if (/^(https?:)?\/\//i.test(s) || !/\.js$/i.test(s)) continue;
    const abs = s.startsWith('/') ? s.slice(1) : path.posix.normalize(path.posix.join(path.posix.dirname(f), s));
    if (!referenced.has(abs)) referenced.set(abs, f);
  }
}
// ---- allowlist B: runtime deps that cannot be hidden without breaking a function/page ----
const RUNTIME = new Map([
  ['chat_persona_loader.js', 'require() of api/chat.js'],
  ['chat_semantic_cache.js', 'require() of api/chat.js'],
  ['chat_rate_limit.js', 'require() of api/chat.js'],
  ['chat_cache_admission.js', 'require() of chat_semantic_cache.js'],
  ['chat_persona_registry.json', 'fs.readFileSync in chat_persona_loader.js (still publicly served: residual)'],
  ['claims_summary_sw.js', 'navigator.serviceWorker.register in claims_summary_call_report.html'],
]);

const EXT = /\.(js|py|mjs|ps1|md|yaml|yml)$|\.bak/i;
const isFn = f => f.startsWith('api/');
const offenders = deploy.filter(f => EXT.test(f) && !isFn(f) && !RUNTIME.has(f) && !(/\.js$/i.test(f) && referenced.has(f)));

console.log(`root: ${ROOT}\nignore file: ${IGNORE_FILE}\nrules: ${rules.length}   deployable files total: ${deploy.length}`);
console.log(`\nallowlist A - .js referenced by a shipped HTML <script src> (${referenced.size}):`);
for (const [k, v] of referenced) console.log(`  ${deploy.includes(k) ? 'ships ' : 'absent'} ${k}   <- ${v}`);
console.log('\nallowlist B - runtime deps / serverless:');
for (const [k, v] of RUNTIME) console.log(`  ${deploy.includes(k) ? 'ships ' : 'absent'} ${k}   (${v})`);
console.log(`  api/** ships as Vercel functions: ${deploy.filter(isFn).length} file(s)`);
const broken = [...referenced.keys()].filter(k => fs.existsSync(path.join(ROOT, k)) && !deploy.includes(k));
console.log(`\nreferenced .js on disk that would NOT ship (breaks a page): ${broken.length}`);
broken.forEach(f => console.log('  ' + f));
console.log('\ndeployable non-asset files by extension (excluding allowlists A+B):');
for (const x of ['.js', '.py', '.mjs', '.ps1', '.md', '.yaml', '.yml', '.bak*']) {
  const n = offenders.filter(f => x === '.bak*' ? /\.bak/i.test(f) : f.toLowerCase().endsWith(x)).length;
  console.log(`  ${x.padEnd(6)} ${n}`);
}
offenders.forEach(f => console.log('  EXPOSED ' + f));

const NAMED = ['compose.yaml', 'test_stripe_webhook.js', 'provision_number.js', 'local_dev_server.js', 'FABLE5_HOLISTIC_ARCHITECTURE.md',
  'PRICE_COHERENCE_GATE.md', 'audit_report_prod.json', 'price_coherence_map.json', 'price_coherence_report.json', 'chat_persona_registry.json',
  'claims_auditor_ai.html.bak_2026-09-17', 'index.html.bak_2026-09-20_P0DESIGN-DFLdvi', 'index.html.bak_pre_fold_refactor.html'];
console.log('\nnamed URLs from the work order (would ship?):');
for (const n of NAMED) console.log(`  ${deploy.includes(n) ? 'SHIPS  ' : 'blocked'} /${n}${fs.existsSync(path.join(ROOT, n)) ? '' : '  (not on disk)'}`);
const pages = fs.readdirSync(ROOT).filter(f => /\.html$/.test(f));
const lost = pages.filter(f => !deploy.includes(f));
console.log(`\nroot .html pages on disk: ${pages.length}, would ship: ${pages.length - lost.length}, dropped: ${lost.length}${lost.length ? ' -> ' + lost.join(', ') : ''}`);
console.log(`\ndeployable non-asset files: ${offenders.length}`);
process.exit(offenders.length || broken.length ? 1 : 0);
