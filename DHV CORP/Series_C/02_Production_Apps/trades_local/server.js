'use strict';
// Local-only server (binds 127.0.0.1): /upload-photo, /dashboard, /dashboard/missed, JSON APIs. No external services, no auth (local demo only).
const http = require('http'), fs = require('fs'), path = require('path'), crypto = require('crypto');
const { createStore, REF_RE } = require('./store.js'); const P = require('./photo_link.js');
const esc = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function sniff(b) {
  if (b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'jpg';
  if (b.length > 8 && b.slice(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
  if (b.length > 4 && b.slice(0, 4).toString('latin1') === 'GIF8') return 'gif';
  if (b.length > 12 && b.slice(0, 4).toString('latin1') === 'RIFF' && b.slice(8, 12).toString('latin1') === 'WEBP') return 'webp';
  return null;
}
function parseMultipart(buf, ctype) {
  const m = /boundary=(?:"([^"]+)"|([^;]+))/i.exec(ctype || ''); if (!m) return null;
  const delim = Buffer.from('--' + (m[1] || m[2]));
  const files = []; let pos = buf.indexOf(delim);
  while (pos !== -1) {
    const next = buf.indexOf(delim, pos + delim.length); if (next === -1) break;
    const part = buf.slice(pos + delim.length + 2, next - 2); // strip CRLF around
    const he = part.indexOf('\r\n\r\n');
    if (he !== -1) { const head = part.slice(0, he).toString('latin1'); const fn = /filename="([^"]*)"/i.exec(head); if (fn) files.push({ filename: fn[1], data: part.slice(he + 4) }); }
    pos = next;
  }
  return files;
}
const page = (title, body) => '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>' + esc(title) + '</title><style>body{font:16px system-ui,sans-serif;margin:16px;background:#fff;color:#111}table{border-collapse:collapse;width:100%}th,td{border:1px solid #ccc;padding:6px;text-align:left;font-size:14px;vertical-align:top}th{background:#f2f2f2}a{color:#0b5cab}.p0{color:#b00020;font-weight:700}</style></head><body>' + body + '</body></html>';

function dashboardHtml(store) {
  const tickets = store.listTickets(), outbox = store.readOutbox(), missed = store.missedCalls();
  const rows = tickets.map(t => {
    const sms = outbox.filter(o => o.ref === t.ref).map(o => esc(o.status) + (o.transmitted ? '' : ' (stub, not transmitted)')).join('; ') || 'none';
    const ph = t.photos || [];
    const links = ph.map(p => '<a href="/photos/' + esc(t.ref) + '/' + esc(p.file) + '">' + esc(p.file) + '</a>').join(' ');
    const ap = t.appointment ? esc(t.appointment.start) + '<br>' + esc(t.appointment.label) : (esc(t.preferredWindow) || 'none');
    return '<tr><td>' + esc(t.ref) + '</td><td>' + esc(t.callerName) + '<br>' + esc(t.from) + '</td><td>' + esc(t.trade) + ' ' + esc(t.incidentClassification) + '</td><td class="' + (t.emergency ? 'p0' : '') + '">' + esc(t.dispatchPriority || t.urgency) + '</td><td>' + esc(t.serviceAddress) + '</td><td>' + ph.length + ' photo' + (ph.length === 1 ? '' : 's') + '<br>' + links + '</td><td>' + ap + '</td><td>' + sms + '</td></tr>';
  }).join('');
  return page('Tickets', '<h1>Tickets</h1><p><a href="/dashboard/missed">Missed calls (' + missed.length + ')</a></p><table><tr><th>Ref</th><th>Caller</th><th>Trade</th><th>Urgency</th><th>Address</th><th>Photos</th><th>Appointment</th><th>SMS status</th></tr>' + rows + '</table>');
}
function missedHtml(store) {
  const rows = store.missedCalls().map(m => '<tr><td>' + esc(m.from) + '</td><td>' + esc(m.at) + '</td><td>' + esc(m.reason) + '</td></tr>').join('');
  return page('Missed calls', '<h1>Missed calls</h1><p><a href="/dashboard">Tickets</a></p><table><tr><th>Caller</th><th>When</th><th>Reason</th></tr>' + rows + '</table>');
}
const send = (res, code, type, body) => { res.writeHead(code, { 'content-type': type, 'x-content-type-options': 'nosniff' }); res.end(body); };

function createServer(store, opts = {}) {
  const maxBytes = opts.maxBytes || 8 * 1024 * 1024;
  return http.createServer((req, res) => {
    const u = new URL(req.url, 'http://local'); const p = u.pathname;
    if (req.method === 'GET' && p === '/upload-photo') {
      const t = u.searchParams.get('t') || '', ok = P.checkToken(store, t);
      if (!ok) return send(res, 403, 'text/html', page('Link expired', '<h1>This link is invalid or already used.</h1>'));
      return send(res, 200, 'text/html', page('Upload photos', '<h1>Upload photos for ticket ' + esc(ok.ref) + '</h1><form method="post" enctype="multipart/form-data" action="/upload-photo?t=' + encodeURIComponent(t) + '"><input type="file" name="photo" accept="image/jpeg,image/png,image/webp,image/gif" multiple required><p>JPEG, PNG, WebP or GIF, up to ' + Math.floor(maxBytes / 1048576) + ' MB each.</p><button>Send</button></form>'));
    }
    if (req.method === 'POST' && p === '/upload-photo') {
      const t = u.searchParams.get('t') || ''; const chunks = []; let n = 0, over = false;
      req.on('data', c => { n += c.length; if (n > maxBytes + 4096) { over = true; if (n > 64 * 1024 * 1024) req.destroy(); } else chunks.push(c); });
      req.on('end', () => {
        const ok = P.checkToken(store, t);
        if (!ok) return send(res, 403, 'text/plain', 'invalid or used link');
        if (over) return send(res, 413, 'text/plain', 'file too large');
        const files = parseMultipart(Buffer.concat(chunks), req.headers['content-type']);
        if (!files || !files.length || files.length > 5) return send(res, 400, 'text/plain', 'expected 1-5 files');
        for (const f of files) { if (f.data.length > maxBytes) return send(res, 413, 'text/plain', 'file too large'); if (!sniff(f.data)) return send(res, 415, 'text/plain', 'unsupported file type'); }
        if (!store.getTicket(ok.ref)) return send(res, 404, 'text/plain', 'ticket not found');
        const dir = store.ticketDir(ok.ref); fs.mkdirSync(dir, { recursive: true });
        for (const f of files) {
          const name = 'photo-' + Date.now() + '-' + crypto.randomBytes(3).toString('hex') + '.' + sniff(f.data);
          fs.writeFileSync(path.join(dir, name), f.data);
          store.attachPhoto(ok.ref, { file: name, bytes: f.data.length, original: path.basename(f.filename).slice(0, 80) });
        }
        P.consumeToken(store, t); store.appendLedger({ event: 'photos_uploaded', ref: ok.ref, count: files.length });
        return send(res, 200, 'text/html', page('Thanks', '<h1>Thank you. ' + files.length + ' photo(s) received for ticket ' + esc(ok.ref) + '.</h1>'));
      });
      return;
    }
    if (req.method !== 'GET') return send(res, 405, 'text/plain', 'method not allowed');
    if (p === '/dashboard' || p === '/') return send(res, 200, 'text/html', dashboardHtml(store));
    if (p === '/dashboard/missed') return send(res, 200, 'text/html', missedHtml(store));
    if (p === '/api/tickets') return send(res, 200, 'application/json', JSON.stringify(store.listTickets()));
    if (p === '/api/missed-calls') return send(res, 200, 'application/json', JSON.stringify(store.missedCalls()));
    const m = /^\/photos\/([^/]+)\/([^/]+)$/.exec(p);
    if (m) {
      let ref, file; try { ref = decodeURIComponent(m[1]); file = decodeURIComponent(m[2]); } catch (e) { return send(res, 404, 'text/plain', 'not found'); }
      if (!REF_RE.test(ref) || !/^[A-Za-z0-9._-]+\.(jpg|png|gif|webp)$/.test(file)) return send(res, 404, 'text/plain', 'not found');
      const f = path.join(store.ticketDir(ref), file);
      if (!fs.existsSync(f)) return send(res, 404, 'text/plain', 'not found');
      return send(res, 200, { jpg: 'image/jpeg', png: 'image/png', gif: 'image/gif', webp: 'image/webp' }[file.split('.').pop()], fs.readFileSync(f));
    }
    send(res, 404, 'text/plain', 'not found');
  });
}
if (require.main === module) {
  const store = createStore(process.env.TRADES_DATA_DIR || 'C:/Users/17549/data/contractor/rev2/store');
  const parsedPort = Number(process.env.PORT);
  const port = Number.isInteger(parsedPort) && parsedPort > 0 && parsedPort < 65536 ? parsedPort : 8787;
  createServer(store).listen(port, '127.0.0.1', () => console.log('trades_local on http://127.0.0.1:' + port + '/dashboard'));
}
module.exports = { createServer, sniff, parseMultipart };
