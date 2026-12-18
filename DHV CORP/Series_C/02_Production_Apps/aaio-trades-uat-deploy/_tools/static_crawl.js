'use strict';

// Local static-serve crawl of one page: serves the deploy tree over HTTP and checks every <img src>/<a href>.
// The deploy tree = overlay dir(s) (first hit wins) minus anything .vercelignore drops (matched case-INSENSITIVELY,
// as Vercel's `ignore` matcher does), with cleanUrls (/plumbing -> plumbing.html) like vercel.json.
// usage: node static_crawl.js <ignoreFile> <page> <rootDir>[,<rootDir>...]

const fs = require('fs');
const path = require('path');
const http = require('http');

/**
 * Converts a glob rule (e.g. from .vercelignore) to a RegExp.
 * Case-insensitive, handles leading/trailing slashes, and glob wildcards (*, **, ?).
 */
function ruleRe(rule) {
  if (typeof rule !== 'string') return /(?!)/;
  const t = rule.trim().replace(/^\//, '').replace(/\/$/, '');
  if (!t) return /(?!)/;
  const hasSlash = t.includes('/');
  const tokens = t.split(/(\/\*\*\/?|\*\*|\*|\?)/);
  const regexParts = tokens.map(token => {
    if (token === '/**/' || token === '/**') return '(?:/|/.*/)';
    if (token === '**/') return '(?:.*/)?';
    if (token === '**') return '.*';
    if (token === '*') return '[^/]*';
    if (token === '?') return '[^/]';
    return token.replace(/[.+^${}()|[\]\\/]/g, '\\$&');
  });
  return new RegExp((hasSlash ? '^' : '(^|/)') + regexParts.join('') + '(/|$)', 'i');
}

/**
 * Compiles an ignore file's content or array of rules into an array of RegExp matchers.
 */
function compileRules(rulesInput) {
  let lines = [];
  if (Array.isArray(rulesInput)) {
    lines = rulesInput;
  } else if (typeof rulesInput === 'string') {
    lines = rulesInput.split(/\r?\n/);
  }
  return lines
    .map(s => (typeof s === 'string' ? s.trim() : ''))
    .filter(s => s && !s.startsWith('#'))
    .map(ruleRe);
}

/**
 * Loads rules from a file path. Returns empty array if file does not exist.
 */
function loadIgnoreRules(filePath) {
  if (!filePath || !fs.existsSync(filePath)) return [];
  try {
    const content = fs.readFileSync(filePath, 'utf8');
    return compileRules(content);
  } catch {
    return [];
  }
}

/**
 * Checks whether a relative path matches any compiled ignore rule.
 */
function isIgnored(relPath, compiledRules = []) {
  if (!relPath || !Array.isArray(compiledRules)) return false;
  const normalized = relPath.replace(/\\/g, '/').replace(/^\/+/, '');
  return compiledRules.some(r => r.test(normalized));
}

/**
 * Safe MIME type mapping.
 */
const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.htm': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.xml': 'application/xml',
  '.txt': 'text/plain; charset=utf-8',
  '.pdf': 'application/pdf'
};

/**
 * Safely resolves a URL pathname against one or more overlay root directories.
 * Implements cleanUrls (/about -> about.html), path traversal containment, and ignore list checking.
 */
function resolvePath(urlPath, roots = [], compiledRules = []) {
  if (typeof urlPath !== 'string') return null;
  let decoded;
  try {
    decoded = decodeURIComponent(urlPath);
  } catch {
    return null; // Malformed URL encoding
  }

  // Strip query/hash if present
  const cleanPath = decoded.split(/[?#]/)[0];
  const rel = cleanPath.replace(/^[/\\]+/, '');

  // Path traversal guard: disallow directory traversal
  if (rel.includes('..')) {
    const parts = rel.split(/[/\\]/);
    let depth = 0;
    for (const part of parts) {
      if (part === '..') {
        depth--;
        if (depth < 0) return null;
      } else if (part && part !== '.') {
        depth++;
      }
    }
  }

  if (isIgnored(rel, compiledRules)) return null;

  // Clean URLs candidate generation
  const strippedRel = rel.replace(/\/+$/, '');
  const cands = [];
  if (rel === '') {
    cands.push('index.html');
  } else if (rel.endsWith('/')) {
    cands.push(path.posix.join(strippedRel, 'index.html'));
    cands.push(strippedRel + '.html');
  } else {
    cands.push(rel);
    cands.push(rel + '.html');
    cands.push(path.posix.join(rel, 'index.html'));
  }

  for (const root of roots) {
    if (!root) continue;
    const resolvedRoot = path.resolve(root);
    for (const c of cands) {
      const f = path.resolve(resolvedRoot, c);
      // Ensure resolved file is strictly within root directory
      if (!f.startsWith(resolvedRoot + path.sep) && f !== resolvedRoot) {
        continue;
      }
      try {
        if (fs.existsSync(f) && fs.statSync(f).isFile()) {
          // Double check the candidate relative path is not ignored
          const relCandidate = path.relative(resolvedRoot, f).replace(/\\/g, '/');
          if (isIgnored(relCandidate, compiledRules)) continue;
          return f;
        }
      } catch {
        // ignore filesystem permission or stat errors
      }
    }
  }
  return null;
}

/**
 * Extracts targets (src, href) from HTML text.
 * Extracts <img> src, <a> href, <link> href, <script> src.
 * Skips mailto, tel, sms, javascript, data, blob, about, and hash-only targets.
 */
function extractTargets(html, options = {}) {
  if (typeof html !== 'string') return [];
  const targets = new Set();
  const includeAssets = options.includeAssets !== false;

  // <img> src
  for (const m of html.matchAll(/<img\b[^>]*?\bsrc\s*=\s*["']([^"']+)["']/gi)) {
    if (m[1] && m[1].trim()) targets.add(m[1].trim());
  }

  // <a> href
  for (const m of html.matchAll(/<a\b[^>]*?\bhref\s*=\s*["']([^"']+)["']/gi)) {
    if (m[1] && m[1].trim()) targets.add(m[1].trim());
  }

  // Optional link & script assets
  if (includeAssets) {
    for (const m of html.matchAll(/<link\b[^>]*?\bhref\s*=\s*["']([^"']+)["']/gi)) {
      if (m[1] && m[1].trim()) targets.add(m[1].trim());
    }
    for (const m of html.matchAll(/<script\b[^>]*?\bsrc\s*=\s*["']([^"']+)["']/gi)) {
      if (m[1] && m[1].trim()) targets.add(m[1].trim());
    }
  }

  return Array.from(targets);
}

/**
 * Filters target links to those that are eligible for internal crawling.
 */
function shouldCheckTarget(target) {
  if (!target || typeof target !== 'string') return false;
  const t = target.trim();
  if (!t || t.startsWith('#')) return false;
  if (/^(mailto:|tel:|sms:|javascript:|data:|blob:|about:)/i.test(t)) return false;
  return true;
}

/**
 * Creates an HTTP server to serve static files from roots.
 */
function createStaticServer(roots = [], compiledRules = []) {
  return http.createServer((req, rsp) => {
    let reqUrl;
    try {
      reqUrl = new URL(req.url, 'http://127.0.0.1');
    } catch {
      rsp.writeHead(400, { 'content-type': 'text/plain' });
      return rsp.end('bad request');
    }

    const f = resolvePath(reqUrl.pathname, roots, compiledRules);
    if (!f) {
      rsp.writeHead(404, { 'content-type': 'text/plain' });
      return rsp.end('not found');
    }

    const ext = path.extname(f).toLowerCase();
    const contentType = MIME_TYPES[ext] || 'application/octet-stream';
    rsp.writeHead(200, { 'content-type': contentType });

    const stream = fs.createReadStream(f);
    stream.on('error', () => {
      if (!rsp.headersSent) {
        rsp.writeHead(500, { 'content-type': 'text/plain' });
        rsp.end('internal server error');
      } else {
        rsp.destroy();
      }
    });
    stream.pipe(rsp);
  });
}

/**
 * Crawls a page using a static server.
 */
async function crawlPage(options = {}) {
  const {
    ignoreFile = '',
    page = 'index.html',
    roots = [process.cwd()],
    logger = console.log
  } = options;

  const compiledRules = loadIgnoreRules(ignoreFile);
  const server = createStaticServer(roots, compiledRules);

  return new Promise((resolvePromise, rejectPromise) => {
    server.listen(0, '127.0.0.1', async () => {
      const port = server.address().port;
      const base = `http://127.0.0.1:${port}`;
      const pagePath = page.replace(/\.html$/, '');
      const pageUrl = `${base}/${pagePath}`;

      let checked = 0;
      let broken = 0;
      const brokenTargets = [];

      try {
        let resp;
        try {
          resp = await fetch(pageUrl);
        } catch (fetchErr) {
          server.close();
          return resolvePromise({
            page,
            checked: 0,
            broken: 1,
            brokenTargets: [{ target: pageUrl, status: 'FETCH_ERROR', error: fetchErr.message }],
            error: `Failed to fetch main page: ${fetchErr.message}`
          });
        }

        if (resp.status !== 200) {
          server.close();
          return resolvePromise({
            page,
            checked: 0,
            broken: 1,
            brokenTargets: [{ target: pageUrl, status: resp.status }],
            error: `Main page returned status ${resp.status}`
          });
        }

        const html = await resp.text();
        const targets = extractTargets(html);

        for (const t of targets) {
          if (!shouldCheckTarget(t)) continue;

          let u;
          try {
            u = new URL(t, pageUrl);
          } catch {
            continue; // malformed URL
          }

          if (u.origin !== base) continue; // external URL, offline crawl only

          try {
            const checkResp = await fetch(u.origin + u.pathname);
            checked++;
            if (checkResp.status !== 200) {
              broken++;
              brokenTargets.push({ target: t, status: checkResp.status, url: u.pathname });
              if (logger) logger(`BROKEN ${checkResp.status} ${t}`);
            }
          } catch (err) {
            broken++;
            brokenTargets.push({ target: t, status: 'ERROR', error: err.message });
            if (logger) logger(`BROKEN ERROR ${t} (${err.message})`);
          }
        }

        if (logger) {
          logger(`page ${page}: checked ${checked}, broken ${broken}`);
        }

        resolvePromise({
          page,
          checked,
          broken,
          brokenTargets
        });
      } catch (err) {
        rejectPromise(err);
      } finally {
        server.close();
      }
    });

    server.on('error', rejectPromise);
  });
}

/**
 * Built-in deterministic self-test suite.
 */
function selfTest() {
  const assert = require('assert');

  // Test 1: ruleRe compilation
  const r1 = ruleRe('node_modules');
  assert.ok(r1.test('node_modules'), 'Matches exact rule');
  assert.ok(r1.test('foo/node_modules/bar'), 'Matches nested rule');
  assert.ok(!r1.test('node_modules_custom'), 'Does not match prefix substring');

  // Test 2: compileRules
  const rules = compileRules('# Comment\nnode_modules\n*.tmp\n/build/');
  assert.strictEqual(rules.length, 3, 'Compiles 3 valid rules excluding comments');
  assert.ok(isIgnored('file.tmp', rules), 'Matches *.tmp glob');
  assert.ok(isIgnored('build/bundle.js', rules), 'Matches /build/ rule');
  assert.ok(!isIgnored('src/index.js', rules), 'Does not match unlisted file');

  // Test 3: Path traversal guard
  assert.strictEqual(resolvePath('../../etc/passwd', [__dirname], rules), null, 'Guards against traversal');
  assert.strictEqual(resolvePath('..%2F..%2Fetc/passwd', [__dirname], rules), null, 'Guards against encoded traversal');

  // Test 4: Malformed URI handling
  assert.strictEqual(resolvePath('/%E0%A4%A', [__dirname], rules), null, 'Handles malformed URI gracefully');

  // Test 5: Target extraction
  const sampleHtml = `
    <html>
      <body>
        <a href="/about">About</a>
        <a href="mailto:test@example.com">Email</a>
        <a href="#top">Top</a>
        <a href="javascript:void(0)">JS</a>
        <img src="/assets/logo.png" />
        <img src="data:image/png;base64,123" />
        <link rel="stylesheet" href="/css/styles.css" />
        <script src="/js/app.js"></script>
      </body>
    </html>
  `;
  const targets = extractTargets(sampleHtml);
  assert.ok(targets.includes('/about'), 'Extracts anchor href');
  assert.ok(targets.includes('/assets/logo.png'), 'Extracts img src');
  assert.ok(targets.includes('/css/styles.css'), 'Extracts link href');
  assert.ok(targets.includes('/js/app.js'), 'Extracts script src');
  assert.ok(!shouldCheckTarget('mailto:test@example.com'), 'Filters mailto');
  assert.ok(!shouldCheckTarget('#top'), 'Filters hash link');
  assert.ok(!shouldCheckTarget('javascript:void(0)'), 'Filters javascript URI');

  return { pass: true, tests: 5 };
}

// CLI Execution Guard
if (require.main === module) {
  const args = process.argv.slice(2);

  if (args.includes('--self-test')) {
    const result = selfTest();
    console.log(`PASS: static_crawl.js selfTest (${result.tests} checks passed)`);
    process.exit(0);
  }

  if (args.includes('--help') || args.includes('-h') || args.length < 3) {
    console.error('Usage: node static_crawl.js <ignoreFile> <page> <rootDir>[,<rootDir>...]');
    console.error('Options:');
    console.error('  --self-test    Run built-in test suite');
    console.error('  --help, -h     Show this message');
    process.exit(args.includes('--help') || args.includes('-h') ? 0 : 2);
  }

  const [ignoreFile, page, rootsArg] = args;
  const roots = (rootsArg || '').split(',').map(r => r.trim()).filter(Boolean);

  crawlPage({ ignoreFile, page, roots })
    .then(result => {
      process.exitCode = result.broken ? 1 : 0;
    })
    .catch(err => {
      console.error('Crawl fatal error:', err);
      process.exit(1);
    });
}

module.exports = {
  ruleRe,
  compileRules,
  loadIgnoreRules,
  isIgnored,
  resolvePath,
  extractTargets,
  shouldCheckTarget,
  createStaticServer,
  crawlPage,
  selfTest,
  MIME_TYPES
};
