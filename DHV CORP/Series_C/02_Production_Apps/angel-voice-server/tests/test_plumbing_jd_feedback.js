'use strict';
// JD plumbing-call feedback regression tests (2026-12-03). Local only; drives specialist_engines.evaluateTurn.
// Output: PLUMBING_JD_OUT=<dir>/jd_feedback_results.json. Items: 1 repetition, 2 second-listener low confidence, 3 Turn-1 containment, 4 754 demo framing.
process.env.UAT_SIDE_EFFECTS = 'off'; process.env.SKIP_ARCHIVE_DISK_IO = 'true';
const assert = require('assert'), fs = require('fs'), os = require('os'), path = require('path');
const m = require(path.join(process.env.SPEC_DIR ? path.resolve(process.env.SPEC_DIR) : path.join(__dirname, '..'), 'specialist_engines'));
const sp = r => (r.speechChunks || []).map(c => c.text).join(' ');
const mk = () => { const s = m.createSession('plumbing', 'CA_JD_' + Math.random(), '+17545551234', {}); const g = sp(m.evaluateTurn(s, '', { language: 'en' })); return { s, g }; };
const results = {};
function item(id, quote, fn) {
  try { fn(); results[id] = { quote, test_file: 'angel-voice-server/tests/test_plumbing_jd_feedback.js', pass: true }; console.log('PASS ' + id); }
  catch (e) { results[id] = { quote, test_file: 'angel-voice-server/tests/test_plumbing_jd_feedback.js', pass: false, detail: e.message }; console.log('FAIL ' + id + ' :: ' + e.message); }
}
const norm = q => q.toLowerCase().replace(/[^a-z ]/g, ' ').replace(/\b(thank you|sorry|and|the|a|to)\b/g, ' ').replace(/\s+/g, ' ').trim();
const jacc = (a, b) => { const A = new Set(a.split(' ')), B = new Set(b.split(' ')); let i = 0; for (const x of A) if (B.has(x)) i++; return i / (A.size + B.size - i || 1); };

item('1_repetition_wrong_flow', 'Things are still not in conversation. Things are still just being repeated. It\'s not the right flow.', () => {
  const answers = [
    [/first and last name/, 'Dana Whitfield, yes you can text me'], [/service address/, '42 Oak Lane, Plano, Texas'],
    [/what plumbing issue/, 'my water heater is not heating'], [/gas or electric/, 'it is gas, a tank unit'],
    [/leaking from the unit|not getting hot water/, 'no hot water at all since last night'], [/emergency that needs|schedule a visit/, 'schedule it for tomorrow morning'],
    [/what day and time|time window/, 'tomorrow between 9 and 11'], [/link right now|upload photos/, 'yes please text me the link'],
    [/accurate|confirm/, 'yes that is correct'],
  ];
  const { s, g } = mk(); const bot = [g]; let last = g;
  for (let i = 0; i < 14; i++) {
    const hit = answers.find(([re]) => re.test(last.toLowerCase())); const say = hit ? hit[1] : 'yes';
    const r = m.evaluateTurn(s, say, { language: 'en' }); last = sp(r); bot.push(last); if (r.isFinal) break;
  }
  const qs = []; for (const b of bot) for (const q of (b.match(/[^.?!]*\?/g) || [])) { const k = norm(q); if (k.split(' ').length >= 4) qs.push(k); }
  for (let i = 0; i < qs.length; i++) for (let j = i + 1; j < qs.length; j++) assert.ok(jacc(qs[i], qs[j]) < 0.8, 'repeated prompt: "' + qs[i] + '" ~ "' + qs[j] + '"');
  for (let i = 1; i < bot.length; i++) assert.notStrictEqual(bot[i], bot[i - 1], 'identical consecutive assistant turns');
  assert.ok(bot.length >= 6, 'call too short to prove flow: ' + bot.length);
});

item('2_second_listener_targeted_verification', 'if the 2nd listener was not sure ... it needs to push matthew or polly to ask the correct verification question.', () => {
  const slots = [['name', /name/i, null], ['address', /address/i, 'Dana Whitfield yes text me']];
  for (const [slot, re, pre] of slots) {
    const { s } = mk(); if (pre) m.evaluateTurn(s, pre, { language: 'en' });
    const seen = [];
    for (let n = 0; n < 2; n++) {
      const t = sp(m.evaluateTurn(s, 'uh str four', { language: 'en', isLowConfidence: true }));
      assert.ok(re.test(t), slot + ' low-confidence turn does not target the ' + slot + ' slot: ' + t);
      assert.strictEqual((t.match(/\?/g) || []).length, 1, slot + ' low-confidence turn must ask exactly ONE question: ' + t);
      assert.ok(!seen.includes(t), 'identical low-confidence turn repeated (loop): ' + t); seen.push(t);
    }
    const pivot = sp(m.evaluateTurn(s, 'uh str four', { language: 'en', isLowConfidence: true }));
    assert.ok(/text you a secure link|call you back/i.test(pivot), 'ladder must exit the loop after 2 re-asks (turn 3)');
  }
});

item('3_turn1_containment_before_address', 'Fix the Series C plumbing emergency Turn-1 water valve shut-off containment before asking street address.', () => {
  const cases = [['en', 'my pipe burst and water is everywhere', /shut-?\s?off|valve/i, /service address|street address/i],
    ['es', 'se rompió un tubo y hay agua por todos lados', /llave de paso|llave|válvula/i, /dirección del servicio|direcci[oó]n/i],
    ['en', 'water is leaking from a pipe under my sink', /shut-?\s?off|valve/i, /service address|street address/i]];
  for (const [lang, u, contRe, addrRe] of cases) {
    const { s } = mk(); if (lang === 'es') m.evaluateTurn(s, '', { language: 'es', digits: '2' });
    const t = sp(m.evaluateTurn(s, u, { language: lang }));
    assert.ok(contRe.test(t), lang + ' first response lacks shut-off guidance: ' + t.slice(0, 160));
    assert.ok(!addrRe.test(t), lang + ' first response asks for the address before containment: ' + t.slice(0, 200));
  }
  // life-safety: gas smell in ES must evacuate guidance on the first response
  const { s } = mk(); m.evaluateTurn(s, '', { language: 'es', digits: '2' });
  const g = sp(m.evaluateTurn(s, 'huelo a gas cerca de mi calentador de agua', { language: 'es' }));
  assert.ok(/evacue|911|compañía de gas/i.test(g), 'ES gas smell must escalate: ' + g.slice(0, 160));
});

item('4_754_demo_framing', '754 is a SALES DEMO bot (+1-754-334-2877); customers get their own local number; persona must not claim to be a specific plumbing business.', () => {
  const web = fs.readFileSync(path.join(__dirname, '..', 'voice_webhook_server.js'), 'utf8');
  assert.ok(/'\+17543342877': Object\.freeze\(\{[^}]*demoOnly: true/.test(web), '754 DID_MAP entry is not demoOnly');
  const { g } = mk();
  assert.ok(/demo/i.test(g), 'greeting is not demo-framed: ' + g.slice(0, 160));
  assert.ok(!/\b(plumbing|plumbers?)\s+(co\b|company|inc|llc|services?\s+of)\b/i.test(g), 'greeting names a specific plumbing business');
  assert.ok(/AI assistant/i.test(g) && /recorded/i.test(g), 'AI + recording disclosure must remain');
});

const passed = Object.values(results).filter(r => r.pass).length;
const out = path.join(process.env.PLUMBING_JD_OUT || os.tmpdir(), 'jd_feedback_results.json');
fs.mkdirSync(path.dirname(out), { recursive: true }); fs.writeFileSync(out, JSON.stringify(results, null, 2));
console.log('\n' + passed + '/' + Object.keys(results).length + ' JD feedback items pass. ' + out);
process.exit(passed === Object.keys(results).length ? 0 : 1);
