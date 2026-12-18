'use strict';
// Scripted local demo call for one shop. Usage: node demo_shop.js <rivera|lonestar|harbor> [accept|decline]
// Writes a ticket to the same local store the dashboard reads. No network, SMS is a stub file.
const os = require('os'), path = require('path');
const { createStore } = require('./store.js'), PR = require('./shop_profile.js'), SP = require('./shop_call.js');

const SCRIPT = [null, 'My name is John Smith', '123 Elm Street, Dallas Texas',
  'I have a burst pipe and water is actively leaking under the sink', 'It is an emergency, I need someone out today',
  'As soon as possible please', 'the second one', 'SMS_CHOICE', 'Yes that is correct'];

function randomCallerPhone() { return '+12145550' + String(100 + Math.floor(Math.random() * 899)); }

// Loose E.164 check: `opts.from` can reach the ticket store and the dashboard it feeds, so a
// crafted/malformed caller id (wrong type, injected newline, oversized string) must fall back to
// a synthetic number rather than flow through to cross-file journey seams untouched.
const E164_RE = /^\+[1-9]\d{6,14}$/;
function sanitizeFrom(from) { return typeof from === 'string' && E164_RE.test(from) ? from : randomCallerPhone(); }

// Scripted demo runs must not land in the same store a real prospect's call would, or the
// post-call defect flywheel / verify_prospect_gate / Second Brain sync would ingest a
// synthetic "John Smith" ticket as a live lead. Default to an isolated, non-production
// directory unless the caller (or an operator via TRADES_DATA_DIR) opts into a specific store.
function defaultDemoDataDir() { return path.join(os.tmpdir(), 'trades_local_demo_store'); }

// Runs the scripted demo call for `shopId` and returns { lines, ref, store, complete } instead of
// printing directly, so callers (CLI entrypoint or tests) control I/O and the data dir.
function runDemo(shopId, smsChoice, opts = {}) {
  shopId = shopId || 'rivera';
  const dataDir = opts.dataDir || process.env.TRADES_DATA_DIR || defaultDemoDataDir();
  const store = opts.store || createStore(dataDir);
  let profile;
  try { profile = PR.load(shopId); }
  catch (e) { throw new Error('Unknown shop "' + shopId + '". Valid shops: ' + PR.loadAll().map(p => p.shopId).join(', ')); }
  const sms = smsChoice === 'decline' ? 'No thanks, I would rather not get a text' : 'Sure, you can text me the link';
  const call = SP.createShopCall(store, { profile, from: opts.from || randomCallerPhone() });
  const lines = [];
  let complete = false;
  for (const x of SCRIPT) {
    const speech = x === 'SMS_CHOICE' ? sms : x;
    const r = SP.turn(call, speech || '');
    lines.push((speech ? 'CALLER: ' + speech + '\n' : '') + 'BOT: ' + r.text + '\n');
    complete = !!r.complete;
    if (r.complete) break;
  }
  const ref = call.session.claimRef || null;
  // Cross-system handoff seam: tag demo-generated tickets so the post-call defect flywheel,
  // verify_prospect_gate, and Second Brain sync can filter a scripted rehearsal call out of
  // real prospect data instead of treating it as a live lead.
  if (ref) {
    const existing = store.getTicket(ref);
    if (existing && existing.demo !== true) store.saveTicket(Object.assign({}, existing, { demo: true, synthetic: true }));
  }
  return { lines, ref, store, complete };
}

if (require.main === module) {
  const shop = process.argv[2] || 'rivera';
  try {
    const { lines, ref, complete } = runDemo(shop, process.argv[3]);
    for (const l of lines) console.log(l);
    if (complete && ref) console.log('Ticket ' + ref + ' saved. Open http://127.0.0.1:8787/dashboard');
    else console.log('Demo call did not reach completion (no ticket saved).');
  } catch (e) {
    console.error(e.message);
    process.exit(1);
  }
}

module.exports = { runDemo, defaultDemoDataDir };
