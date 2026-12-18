'use strict';
// Item 8: review / lead / live-call records must reach durable storage (Firestore REST, which the server already uses), not only the
// Cloud Run ephemeral disk. A MOCKED client stands in for Firestore: no network, no cloud resources, no queue writes. Local fallback proven.
process.env.UAT_SIDE_EFFECTS = 'off'; // keeps the REST client OFF; the mock is injected explicitly
const assert = require('assert'), os = require('os');
const E = require('./_plumb_env');
const { ckAsync, ck, done } = E.runner('durable_store');
const queueUntouched = E.guardQueue();
const scratch = E.fs.mkdtempSync(E.path.join(os.tmpdir(), 'durable-'));
process.env.DURABLE_LOCAL_DIR = E.path.join(scratch, 'fallback');
process.env.CALL_REVIEW_OUT_DIR = E.path.join(scratch, 'reviews');
process.env.LEADS_STORE_PATH = E.path.join(scratch, 'outreach_queue', 'leads.json');
process.env.LIVE_CALLS_STORE_PATH = E.path.join(scratch, 'live_calls_store.json');
delete process.env.SKIP_ARCHIVE_DISK_IO;
const mock = () => { const writes = []; return { writes, setDoc: async (collection, docId, rec) => { writes.push({ collection, docId, rec }); return true; } }; };

(async () => {
  let store = null;
  ck('durable_record_store module exists and exposes persist/setClient', () => {
    store = require(E.path.join(E.SPEC_DIR, 'durable_record_store.js'));
    assert.strictEqual(typeof store.persist, 'function'); assert.strictEqual(typeof store.setClient, 'function');
  });
  if (!store) { done(); process.exit(1); }
  await ckAsync('persist() writes each record kind to Firestore (mock) under voice_<kind>/<id>', async () => {
    const c = mock();
    for (const kind of ['call_reviews', 'call_leads', 'live_calls', 'call_records']) {
      const r = await store.persist(kind, 'CA_X_' + kind, { callSid: 'CA_X', n: 1 }, { client: c });
      assert.ok(r.ok && r.durable && r.sink === 'firestore', kind + ' => ' + JSON.stringify(r));
    }
    assert.deepStrictEqual(c.writes.map(w => w.collection), ['voice_call_reviews', 'voice_call_leads', 'voice_live_calls', 'voice_call_records']);
    assert.ok(c.writes.every(w => w.rec._persistedAt && w.rec.callSid === 'CA_X'));
  });
  await ckAsync('Firestore failure -> local fallback file is written (nothing silently dropped)', async () => {
    const bad = { setDoc: async () => { throw new Error('PERMISSION_DENIED'); } };
    const r = await store.persist('call_reviews', 'REVIEW-CA_FAIL', { callSid: 'CA_FAIL' }, { client: bad });
    assert.ok(r.ok && r.sink === 'local' && !r.durable, JSON.stringify(r));
    const j = JSON.parse(E.fs.readFileSync(r.path, 'utf8'));
    assert.strictEqual(j.callSid, 'CA_FAIL'); assert.ok(/PERMISSION_DENIED/.test(j._firestoreError));
  });
  await ckAsync('unknown kind and empty record are refused, not written', async () => {
    assert.strictEqual((await store.persist('nope', 'x', { a: 1 }, { client: mock() })).ok, false);
    assert.strictEqual((await store.persist('call_reviews', 'x', null, { client: mock() })).ok, false);
  });
  await ckAsync('review agent persists the review through the client (call_reviews/REVIEW-<sid>)', async () => {
    const agent = require(E.path.join(E.APP_DIR, 'call_review_agent.js'));
    const c = mock(); const sid = 'CA_REV_' + Date.now();
    const tr = 'Agent Angel Plumbing Specialist: May I start with your first and last name?\nCaller: Dana Whitfield\nAgent Angel Plumbing Specialist: What is the service address?\nCaller: 42 Oak Lane, Plano';
    await agent.reviewPostCall({ callSid: sid, mode: 'plumbing', transcript: tr, acord: { specialist: 'plumbing', ticket: { callerName: 'Dana Whitfield' } }, durableClient: c, durationSec: 120 });
    const w = c.writes.find(x => x.collection === 'voice_call_reviews');
    assert.ok(w, 'review never reached the durable sink; writes=' + c.writes.map(x => x.collection).join(','));
    assert.strictEqual(w.docId, 'REVIEW-' + sid);
    assert.ok(w.rec.coverage && w.rec.coverage.transcript_chars > 0, 'review has no whole-call coverage evidence');
  });
  ck('archiveCall wires durable persistence for leads, live calls and call records', () => {
    const src = E.fs.readFileSync(E.path.join(E.SPEC_DIR, '..', 'specialist_engines.js'), 'utf8');
    assert.ok(/durableStore\.persistAsync\('call_leads'/.test(src), 'call_leads not persisted');
    assert.ok(/durableStore\.persistAsync\('live_calls'/.test(src), 'live_calls not persisted');
    assert.ok(/durableStore\.persistAsync\('call_records'/.test(src), 'call_records not persisted');
  });
  await ckAsync('archiveCall with an injected client sends lead + live call + call record to the durable sink', async () => {
    const c = mock(); store.setClient(c);
    const m = E.engines();
    const sid = 'CA_DUR_' + Date.now();
    m.archiveCall({ callSid: sid, fromNumber: '+15005550006', specialist: 'plumbing', claimRef: 'SVC-PLB-DUR01', language: 'en', step: 9, isComplete: true,
      fnolData: { callerName: 'Dana Whitfield' },
      ticket: { specialist: 'plumbing', callerName: 'Dana Whitfield', serviceAddress: '42 Oak Lane, Plano', problemDescription: 'water heater not heating', plumbingCategory: 'WATER_HEATER_REPAIR_REPLACE', smsConsent: false, urgency: 'Standard', preferredWindow: 'tomorrow morning' },
      transcript: 'Agent Angel Plumbing Specialist: Hi\nCaller: Dana Whitfield\nCaller: 42 Oak Lane, Plano' }, scratch);
    await new Promise(r => setTimeout(r, 400));
    store.setClient(null);
    const cols = c.writes.map(w => w.collection);
    for (const need of ['voice_call_leads', 'voice_live_calls', 'voice_call_records']) assert.ok(cols.includes(need), need + ' missing; got ' + cols.join(','));
  });
  ck('no queue rows written by the test run', () => assert.ok(queueUntouched(), 'AI_FIX_QUEUE.md changed'));
  done(); process.exit(process.exitCode || 0);
})();
