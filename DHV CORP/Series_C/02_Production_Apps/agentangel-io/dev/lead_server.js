// lead_server.js — local dev/review server: serves agentangel-io/ statically and routes
// POST /api/lead to the local JSONL sink (lead_sink.js). Binds 127.0.0.1 only. $0, no outbound.
// Usage: node agentangel-io/lead_server.js [port]   (default 8787)
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const { handleLead } = require('./lead_sink');

const ROOT = __dirname;
const LEAD_ROUTES = new Set(['/api/lead', '/dev/lead_sink', '/lead_sink']);
const TYPES = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.png': 'image/png', '.svg': 'image/svg+xml', '.json': 'application/json' };

function createServer() {
  return http.createServer((req, res) => {
    // FAIL-LOUD-NOT-CRASH: a malformed request (bad %-encoding, bad URL) must
    // get a 400, never an uncaught throw/rejection that takes the whole
    // server down under stress/fuzzing (Pass 7 zero-slop stress verification).
    try {
      let url;
      try {
        url = new URL(req.url, 'http://localhost');
      } catch (_e) {
        res.statusCode = 400;
        return res.end('bad request');
      }
      // SD-5X-03: dev/index.html Free 60s AI Analysis form POSTs to /dev/lead_sink
      // (and /lead_sink when served from dev/ root). Route all three to the sink so
      // consented leads actually reach lead_sink.js -> Chatwoot :3020 instead of 404.
      if (LEAD_ROUTES.has(url.pathname)) {
        return Promise.resolve(handleLead(req, res)).catch(() => {
          if (!res.headersSent) res.statusCode = 500;
          res.end(JSON.stringify({ ok: false, error: 'internal_error' }));
        });
      }
      let rel;
      try {
        rel = url.pathname === '/' ? 'index.html' : decodeURIComponent(url.pathname).replace(/^\/+/, '');
      } catch (_e) {
        res.statusCode = 400;
        return res.end('bad request');
      }
      const file = path.resolve(ROOT, rel);
      const served = path.relative(ROOT, file);
      if (served.startsWith('..') || path.isAbsolute(served) || /^(api|lead_)/.test(served) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
        res.statusCode = 404;
        return res.end('not found');
      }
      res.setHeader('Content-Type', TYPES[path.extname(file)] || 'application/octet-stream');
      const stream = fs.createReadStream(file);
      stream.on('error', () => {
        if (!res.headersSent) res.statusCode = 500;
        res.end();
      });
      stream.pipe(res);
    } catch (_e) {
      if (!res.headersSent) res.statusCode = 500;
      res.end('internal error');
    }
  });
}

if (require.main === module) {
  const port = Number(process.argv[2]) || 8787;
  createServer().listen(port, '127.0.0.1', () => console.log('agentangel-io local server http://127.0.0.1:' + port));
}
module.exports = { createServer, LEAD_ROUTES };
