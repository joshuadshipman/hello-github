'use strict';

/**
 * Static Asset Guard (OMNI-SEC-027)
 * =================================
 * Prevents express.static from leaking sensitive data, server-side code,
 * configuration, internal libraries, test files, and dotfiles.
 *
 * Rules:
 * - Decodes URL encoding (multi-pass) and Unicode-normalizes against
 *   adversarial multi-turn re-encoding and homoglyph/fullwidth evasion.
 * - Normalizes path against directory traversal.
 * - Blocks:
 *   * /data/**
 *   * /api/**
 *   * /lib/**
 *   * /tests/**
 *   * /node_modules/**
 *   * /assets/archive_migration/**
 *   * Any dotfile segment (e.g. /.env, /.git)
 *   * Extensions: *.jsonl, *.md, *.ps1, *.mjs, *.map
 *   * Specific files: server.js, package.json, package-lock.json, Dockerfile, compose.yaml
 *   * Root-level *.js and *.json files
 *   * Any nested "test"/"tests" directory segment (e.g. /widget/gen_ui/test/**),
 *     not just the top-level /tests prefix -- QA fixtures living under a
 *     feature's own subtree must never leak into the public journey/CTA path
 *   * Null bytes, raw control characters, and NTFS alternate-data-stream
 *     markers (e.g. "server.js::$DATA") used to evade filename checks
 *   * Filenames disguised with trailing dots/spaces (Windows strips these,
 *     so "server.js." / "server.js " must resolve to the same block)
 * - Allows public assets (/index.html, /, /assets/js/lead-capture.js, /widget/demo_widget.js, etc.)
 * - Clean-room compliant: zero environment access, zero logging, Object.freeze on exports.
 */

const path = require('path');

const BLOCKED_DIR_PREFIXES = Object.freeze([
  '/data',
  '/api',
  '/lib',
  '/tests',
  '/node_modules',
  '/assets/archive_migration'
]);

const BLOCKED_EXTENSIONS = Object.freeze(new Set([
  '.jsonl',
  '.md',
  '.ps1',
  '.mjs',
  '.map'
]));

const BLOCKED_NESTED_DIR_SEGMENTS = Object.freeze(new Set([
  'test',
  'tests'
]));

const BLOCKED_FILENAMES = Object.freeze(new Set([
  'server.js',
  'package.json',
  'package-lock.json',
  'dockerfile',
  'compose.yaml'
]));

// eslint-disable-next-line no-control-regex
const CONTROL_CHAR_RE = /[\x00-\x1f]/;

/**
 * Decodes and normalizes a raw URL path to defend against traversal attacks,
 * multi-turn re-encoding, and Unicode homoglyph/fullwidth evasion.
 * @param {string} rawPath
 * @returns {string}
 */
function sanitizeUrlPath(rawPath) {
  if (typeof rawPath !== 'string') return '/';

  let current = rawPath;
  // Multi-pass decode: an adversary may submit a path that was corrected or
  // re-encoded across several turns (e.g. encode -> re-encode -> fix typo),
  // stacking multiple layers of percent-encoding before it reaches us.
  for (let i = 0; i < 5; i++) {
    try {
      const decoded = decodeURIComponent(current);
      if (decoded === current) break;
      current = decoded;
    } catch (_) {
      break;
    }
  }

  // Collapse Unicode compatibility variants (fullwidth dots/slashes, etc.)
  // down to their ASCII equivalents so a code-switched/homoglyph path like
  // "／．．／lib" cannot slip past traversal/prefix checks.
  try {
    current = current.normalize('NFKC');
  } catch (_) {
    // normalize() can only throw on invalid arguments; current is always a string here.
  }

  current = current.replace(/\\/g, '/');
  current = current.split('?')[0].split('#')[0].split(';')[0];

  let normalized = path.posix.normalize(current);
  if (!normalized.startsWith('/')) {
    normalized = '/' + normalized;
  }

  return normalized;
}

/**
 * Strips a trailing NTFS alternate-data-stream marker (":$DATA" etc.) and
 * trailing dots/spaces, which Windows silently ignores when resolving a
 * filename on disk, from a single path segment.
 * @param {string} segment
 * @returns {string}
 */
function stripWindowsFilenameEvasion(segment) {
  let s = segment.split(':')[0];
  s = s.replace(/[. ]+$/, '');
  return s;
}

/**
 * Evaluates whether a URL path targets a blocked server-side asset.
 * @param {string} urlPath - Raw or decoded request path
 * @returns {boolean} True if the path must be blocked with 404
 */
function isBlockedPath(urlPath) {
  if (typeof urlPath === 'string' && (urlPath.includes('\0') || CONTROL_CHAR_RE.test(urlPath))) {
    return true;
  }

  const normalized = sanitizeUrlPath(urlPath);
  const lower = normalized.toLowerCase();

  // 1. Blocked directory prefixes
  for (const prefix of BLOCKED_DIR_PREFIXES) {
    if (lower === prefix || lower.startsWith(prefix + '/')) {
      return true;
    }
  }

  const rawSegments = normalized.split('/').filter(Boolean);
  const segments = rawSegments.map(stripWindowsFilenameEvasion);

  // 2. Any dotfile segment
  for (const seg of segments) {
    if (seg.startsWith('.')) {
      return true;
    }
  }

  // 2b. Any nested "test"/"tests" directory segment, anywhere in the path --
  // not just a top-level /tests prefix. QA fixtures that live inside a
  // feature's own subtree (e.g. /widget/gen_ui/test/fixtures/*.json) must
  // never be reachable from the public journey.
  for (const seg of segments) {
    if (BLOCKED_NESTED_DIR_SEGMENTS.has(seg.toLowerCase())) {
      return true;
    }
  }

  const cleanedPath = '/' + segments.join('/');
  const ext = path.posix.extname(cleanedPath).toLowerCase();
  const filename = path.posix.basename(cleanedPath).toLowerCase();

  // 3. Blocked file extensions
  if (BLOCKED_EXTENSIONS.has(ext)) {
    return true;
  }

  // 4. Specific protected filenames
  if (BLOCKED_FILENAMES.has(filename)) {
    return true;
  }

  // 5. Root-level *.js and *.json files
  if (segments.length === 1 && (ext === '.js' || ext === '.json')) {
    return true;
  }

  return false;
}

/**
 * Express middleware that rejects blocked static paths before express.static executes.
 * @param {import('express').Request} req
 * @param {import('express').Response} res
 * @param {import('express').NextFunction} next
 */
function staticGuardMiddleware(req, res, next) {
  const targetPath = req.path || req.url || '';
  if (isBlockedPath(targetPath)) {
    return res.status(404).send('Not Found');
  }
  return next();
}

module.exports = Object.freeze({
  isBlockedPath,
  staticGuardMiddleware
});
