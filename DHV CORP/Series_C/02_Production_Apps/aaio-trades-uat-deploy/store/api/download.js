'use strict';
/*
 * GET /api/download?t=<token>
 *
 * Streams the archive for a token minted by /api/fulfill. No token, no bytes — the archives live
 * under _products/, outside the public root, so this endpoint is the only way to reach them.
 */

const fs = require('fs');
const path = require('path');
const F = require('../lib/fulfillment');

const PRODUCTS_DIR = path.join(__dirname, '..', '_products');

module.exports = function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');

  // Only GET/HEAD fetch bytes. Everything else (POST replay floods, PUT/DELETE probes from an
  // adversarial multi-turn caller script) is rejected before it ever touches the token or disk.
  const method = req.method || 'GET';
  if (method !== 'GET' && method !== 'HEAD') {
    res.statusCode = 405;
    res.setHeader('Allow', 'GET, HEAD');
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    return res.end(JSON.stringify({ error: 'method_not_allowed' }));
  }

  const secret = process.env.FULFILLMENT_SECRET;
  if (!secret) {
    res.statusCode = 500;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    return res.end(JSON.stringify({ error: 'fulfillment_unconfigured' }));
  }

  // Pass 4 (adversarial multi-turn stress): a malformed/garbled req.url from a noisy or
  // misbehaving client must not throw. An uncaught throw here would crash the whole process,
  // dropping every other in-flight caller/buyer session, not just this one request.
  let url;
  try {
    url = new URL(req.url, 'https://placeholder.local');
  } catch {
    res.statusCode = 400;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    return res.end(JSON.stringify({ error: 'bad_request' }));
  }
  const token = url.searchParams.get('t');

  const v = F.verifyToken(token, secret, Math.floor(Date.now() / 1000));
  if (!v.ok) {
    res.statusCode = v.reason === 'expired' ? 410 : 403;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    return res.end(JSON.stringify({ error: v.reason }));
  }

  const manifest = F.loadManifest();
  const art = F.resolveArtifact(manifest, v.sku, PRODUCTS_DIR);
  if (!art.ok) {
    res.statusCode = art.reason === 'held' ? 403 : 404;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    return res.end(JSON.stringify({ error: art.reason }));
  }

  let stat;
  try {
    stat = fs.statSync(art.file);
  } catch {
    // The manifest promised a file that is not in the bundle. Say so instead of serving a 0-byte
    // archive that looks like a delivered product.
    res.statusCode = 500;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    return res.end(JSON.stringify({ error: 'artifact_missing', sku: v.sku }));
  }
  if (!stat.isFile()) {
    // A directory (or socket/fifo) at the manifest path is still "promised but undeliverable" —
    // streaming it would hang or throw instead of ever producing an archive.
    res.statusCode = 500;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    return res.end(JSON.stringify({ error: 'artifact_missing', sku: v.sku }));
  }

  res.statusCode = 200;
  res.setHeader('Content-Type', 'application/zip');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Content-Length', String(stat.size));
  res.setHeader('Content-Disposition', 'attachment; filename="' + path.basename(art.file) + '"');

  // Mobile UX/CRO: a HEAD probe (link pre-check before the user taps "Download" on a 390px
  // screen) must get the real headers without paying to stream the full archive body.
  if (method === 'HEAD') {
    return res.end();
  }

  const src = fs.createReadStream(art.file);
  src.on('error', () => {
    // The file vanished (or became unreadable) between stat() and open() — a race under
    // multi-turn adversarial retry load. Fail closed instead of leaving the request hanging or
    // crashing the process on an unhandled stream error.
    if (!res.headersSent) {
      res.statusCode = 500;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.end(JSON.stringify({ error: 'stream_failed' }));
    } else {
      res.destroy();
    }
  });
  src.pipe(res);
};
