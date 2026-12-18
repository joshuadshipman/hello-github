#!/usr/bin/env node
'use strict';
/**
 * axirate_service.js — Cloud Run entry for the AxiRate dashboard (service `axirate-portal`, NOT the 469 voice
 * service `angel-voice-server`).
 *
 *   PORT=8080 AXIRATE_SESSION_SECRET=... AXIRATE_ACCESS_CODE=... node axirate_service.js
 *
 * Mounts only axirate_portal_backend.js (/api/axirate/*) and serves ../aiagentangel-com as static files with
 * cleanUrls (same as vercel.json), so the dashboard's same-origin AXIRATE_API_BASE='' path is the live path.
 * Packaged and deployed by scripts/deploy_axirate_portal.js.
 */
const http = require('http');
const fs = require('fs');
const path = require('path');
const { createAxiratePortalRouter } = require('./axirate_portal_backend');

const SITE = path.resolve(__dirname, '..', 'aiagentangel-com');
const PORT = Number(process.env.PORT || 8080);
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp',
  '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.mp4': 'video/mp4', '.mp3': 'audio/mpeg', '.ico': 'image/x-icon', '.txt': 'text/plain' };
const BASE_HEADERS = { 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'strict-origin-when-cross-origin', 'X-Frame-Options': 'SAMEORIGIN' };

if (!process.env.AXIRATE_SESSION_SECRET && process.env.K_SERVICE) {
  // On Cloud Run without a secret the backend would fall back to self-declared roles — refuse to start.
  console.error('AXIRATE_SESSION_SECRET is not set; refusing to serve the portal with spoofable roles.');
  process.exit(1);
}

function serveStatic(req, res) {
  let rel;
  try { rel = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch (_) { res.writeHead(400); return res.end(); }
  const base = path.resolve(SITE, '.' + rel);
  if (base !== SITE && !base.startsWith(SITE + path.sep)) { res.writeHead(403); return res.end(); }
  const file = [base, base + '.html', path.join(base, 'index.html')].find((p) => fs.existsSync(p) && fs.statSync(p).isFile());
  if (!file) { res.writeHead(404, Object.assign({ 'Content-Type': 'text/plain' }, BASE_HEADERS)); return res.end('404 ' + rel); }
  const ext = path.extname(file).toLowerCase();
  res.writeHead(200, Object.assign({
    'Content-Type': TYPES[ext] || 'application/octet-stream',
    'Content-Length': fs.statSync(file).size,
    'Cache-Control': ext === '.html' ? 'no-cache' : 'public, max-age=3600'
  }, BASE_HEADERS));
  if (req.method === 'HEAD') return res.end();
  fs.createReadStream(file).pipe(res);
}

const axirate = createAxiratePortalRouter();
http.createServer(async (req, res) => {
  try {
    if (req.url.startsWith('/api/axirate') && (await axirate(req, res))) return;
    if (req.url.startsWith('/api/')) { res.writeHead(404, { 'Content-Type': 'application/json' }); return res.end('{"ok":false,"error":"not found"}'); }
    if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405); return res.end(); }
    serveStatic(req, res);
  } catch (e) {
    if (!res.headersSent) res.writeHead(500, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: false, error: 'internal' }));
  }
}).listen(PORT, () => console.log(`axirate-portal on :${PORT} (site ${SITE}, auth ${process.env.AXIRATE_SESSION_SECRET ? 'SIGNED_SESSION' : 'DEV_HEADERS'})`));
