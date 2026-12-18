'use strict';
// Item 1 (JD real call CA712d52): the demo host (Matthew) re-asked name and company after the caller said "JD. Shipman's Plumbing."
// Rule: a captured slot is never re-asked. Local only; drives evaluateHostTurn directly.
process.env.UAT_SIDE_EFFECTS = 'off'; process.env.SKIP_ARCHIVE_DISK_IO = 'true';
const assert = require('assert');
const E = require('./_plumb_env');
const { ck, done } = E.runner('host_no_reask');
const queueUntouched = E.guardQueue();
const srv = require(E.path.join(E.APP_DIR, 'voice_webhook_server.js'));
const tpg = require(E.path.join(E.SPEC_DIR, 'trade_parity_guards.js'));
const ASK_RX = /(what\s+is|may\s+i\s+(?:have|get)|can\s+i\s+(?:have|get)|what'?s)\s+your\s+(?:full\s+)?name|your\s+name\s+and\s+(?:your\s+)?(?:plumbing\s+)?(?:company|business)|name\s+and\s+company|company\s+name|cu[aá]l\s+es\s+su\s+nombre|nombre\s+y\s+(?:el\s+nombre\s+de\s+)?su\s+empresa/i;
const mkHost = (lang) => ({ callSid: 'CA_HOST_' + Math.random().toString(36).slice(2), specialist: 'plumbing', language: lang || 'en', transcript: '', fnolData: {} });

ck('unit: stripCapturedSlotAsks removes a name+company ask once both are held', () => {
  assert.strictEqual(typeof tpg.stripCapturedSlotAsks, 'function', 'stripCapturedSlotAsks missing');
  const r = tpg.stripCapturedSlotAsks('Thanks. What is your name and your plumbing company? What scenario would you like to test?', { name: 'JD', company: "Shipman's Plumbing", lang: 'en' });
  assert.ok(r.changed, 'ask not stripped');
  assert.ok(!ASK_RX.test(r.text), 'ask survived: ' + r.text);
  assert.ok(/scenario/.test(r.text), 'non-ask content must survive: ' + r.text);
});
ck('unit: extractTradeCompany finds the company in "JD. Shipman\'s Plumbing."', () => {
  assert.strictEqual(typeof tpg.extractTradeCompany, 'function', 'extractTradeCompany missing');
  assert.strictEqual(tpg.extractTradeCompany("JD. Shipman's Plumbing."), "Shipman's Plumbing");
});
ck('host: answer to the opening name+company question is never followed by another name/company ask', () => {
  const s = mkHost();
  const open = E.sp(srv.evaluateHostTurn(s, '', {}));
  assert.ok(ASK_RX.test(open), 'sanity: opening should ask for name and company: ' + open);
  const t1 = E.sp(srv.evaluateHostTurn(s, "JD. Shipman's Plumbing.", {}));
  assert.ok(!ASK_RX.test(t1), 'host re-asked name/company after caller gave both: ' + t1);
});
ck('host: company captured from the caller turn (not lost)', () => {
  const s = mkHost();
  srv.evaluateHostTurn(s, '', {}); srv.evaluateHostTurn(s, "JD. Shipman's Plumbing.", {});
  assert.ok(/Shipman/i.test(s.companyName || ''), 'companyName not captured: ' + s.companyName);
});
ck('host: "I already gave you my name and company" is acknowledged and answered without another ask', () => {
  const s = mkHost();
  srv.evaluateHostTurn(s, '', {}); srv.evaluateHostTurn(s, "JD. Shipman's Plumbing.", {});
  const t = E.sp(srv.evaluateHostTurn(s, 'I already gave you my name and company.', {}));
  assert.ok(/sorry|right|disculp|raz[oó]n/i.test(t), 'no acknowledgement: ' + t);
  assert.ok(/Shipman/i.test(t), 'does not repeat back what was captured: ' + t);
  assert.ok(!ASK_RX.test(t), 'asks again: ' + t);
});
ck('host (ES): captured slots are not re-asked in Spanish', () => {
  const s = mkHost('es');
  srv.evaluateHostTurn(s, '', { language: 'es' });
  srv.evaluateHostTurn(s, 'Me llamo Carlos. Plomería Ramírez.', { language: 'es' });
  const t = E.sp(srv.evaluateHostTurn(s, 'Ya le di mi nombre y mi empresa.', { language: 'es' }));
  assert.ok(!ASK_RX.test(t), 'ES re-ask: ' + t);
});
ck('server source: host wrapper + strip are wired into the non-claims turn path', () => {
  const src = E.fs.readFileSync(E.path.join(E.APP_DIR, 'voice_webhook_server.js'), 'utf8');
  assert.ok(/stripHostSlotAsks\(session, turnResult, callLang\)/.test(src), 'stripHostSlotAsks not applied to turnResult');
});
ck('no queue rows written by the test run', () => assert.ok(queueUntouched(), 'AI_FIX_QUEUE.md changed'));
done(); process.exit(process.exitCode || 0);
