'use strict';
// Local ticket store: JSON file per ticket, JSONL ledger, JSONL stub SMS outbox. No network.
const fs = require('fs'), path = require('path');
const REF_RE = /^[A-Za-z0-9_-]{1,64}$/;
const safeRef = (ref) => { if (!REF_RE.test(String(ref))) throw new Error('bad ref'); return String(ref); };

function createStore(dir) {
  const root = path.resolve(dir);
  for (const d of ['tickets', 'photos', 'ics']) fs.mkdirSync(path.join(root, d), { recursive: true });
  const ledgerFile = path.join(root, 'ledger.jsonl');
  const outboxFile = path.join(root, 'sms_outbox.jsonl');
  const tokensFile = path.join(root, 'tokens.json');
  // Skip blank/whitespace-only and malformed lines instead of throwing: a crash mid-append
  // can leave a truncated last line, and one bad line must not take down the whole ledger/outbox read.
  const readJsonl = (f) => {
    if (!fs.existsSync(f)) return [];
    const out = [];
    for (const l of fs.readFileSync(f, 'utf8').split('\n')) {
      const line = l.trim();
      if (!line) continue;
      try { out.push(JSON.parse(line)); } catch (e) { /* skip malformed line */ }
    }
    return out;
  };
  const ticketFile = (ref) => path.join(root, 'tickets', safeRef(ref) + '.json');

  const store = {
    dir: root,
    tokensFile,
    ticketDir(ref) { return path.join(root, 'photos', safeRef(ref)); },
    getTicket(ref) { try { return JSON.parse(fs.readFileSync(ticketFile(ref), 'utf8')); } catch (e) { return null; } },
    saveTicket(t) {
      const prev = store.getTicket(t.ref) || {};
      const merged = Object.assign({}, prev, t, { updatedAt: new Date().toISOString() });
      if (!merged.createdAt) merged.createdAt = merged.updatedAt;
      fs.writeFileSync(ticketFile(t.ref), JSON.stringify(merged, null, 1));
      return merged;
    },
    listTickets() {
      const out = [];
      for (const f of fs.readdirSync(path.join(root, 'tickets')).filter(f => f.endsWith('.json'))) {
        try { out.push(JSON.parse(fs.readFileSync(path.join(root, 'tickets', f), 'utf8'))); }
        catch (e) { /* skip a corrupt/partially-written ticket file rather than failing the whole list */ }
      }
      return out.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
    },
    attachPhoto(ref, photo) {
      const t = store.getTicket(ref); if (!t) throw new Error('no such ticket');
      t.photos = (t.photos || []).concat([Object.assign({ at: new Date().toISOString() }, photo)]);
      return store.saveTicket(t);
    },
    appendLedger(entry) { fs.appendFileSync(ledgerFile, JSON.stringify(Object.assign({ at: new Date().toISOString() }, entry)) + '\n'); },
    readLedger() { return readJsonl(ledgerFile); },
    recordMissedCall(m) { store.appendLedger({ event: 'missed_call', from: m.from, did: m.did || null, reason: m.reason || 'no_answer' }); },
    // missed = explicit missed_call events + calls that started but never completed (abandoned)
    missedCalls() {
      const led = store.readLedger();
      const done = new Set(led.filter(e => e.event === 'call_completed').map(e => e.callId));
      const out = [];
      for (const e of led) {
        if (e.event === 'missed_call') out.push({ from: e.from, at: e.at, reason: e.reason });
        else if (e.event === 'call_started' && !done.has(e.callId)) out.push({ from: e.from, at: e.at, reason: 'abandoned_before_ticket', callId: e.callId });
      }
      return out.reverse();
    },
    queueSms(m) {
      const row = { id: 'sms-' + Date.now() + '-' + Math.random().toString(36).slice(2, 8), at: new Date().toISOString(), provider: 'stub-file', transmitted: false, status: 'queued', to: m.to, ref: m.ref, body: m.body };
      fs.appendFileSync(outboxFile, JSON.stringify(row) + '\n');
      return row;
    },
    readOutbox() { return readJsonl(outboxFile); },
  };
  return store;
}
module.exports = { createStore, safeRef, REF_RE };
