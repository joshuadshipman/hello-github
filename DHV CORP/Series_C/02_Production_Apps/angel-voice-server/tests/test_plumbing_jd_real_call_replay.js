'use strict';
// Replay of JD's real plumbing call CA279ad8f75581b035e5f9550e9054587b (2026-09-14, verdict 22/100; C:/Users/17549/data/AUDIT_CALL_2_PLUMBING_CA279ad8.md).
// Local only. Output: PLUMBING_REPLAY_OUT=<dir>/jd_real_call_replay.json
process.env.UAT_SIDE_EFFECTS = 'off'; process.env.SKIP_ARCHIVE_DISK_IO = 'true';
const assert = require('assert'), fs = require('fs'), os = require('os'), path = require('path');
const m = require(path.join(process.env.SPEC_DIR ? path.resolve(process.env.SPEC_DIR) : path.join(__dirname, '..'), 'specialist_engines'));
const sp = r => (r.speechChunks || []).map(c => c.text).join(' ');
const results = {};
function t(id, desc, fn) { try { fn(); results[id] = { defect: desc, pass: true }; console.log('PASS ' + id); } catch (e) { results[id] = { defect: desc, pass: false, detail: e.message }; console.log('FAIL ' + id + ' :: ' + e.message); } }

function replay(lang) {
  const es = lang === 'es';
  const s = m.createSession('plumbing', 'CA279ad8_replay_' + lang, '+17549990710', {});
  const bot = [sp(m.evaluateTurn(s, '', { language: 'en' }))];
  if (es) bot.push(sp(m.evaluateTurn(s, '', { language: 'es', digits: '2' })));
  const turns = es
    ? ['', '55.', '55.', 'Calle Buena Vista 3955. Dallas Texas.', 'Tiene una llave rota. Está mojando todo.', 'Es posible hoy.', 'Amigo hoy.', 'Sí.']
    : ['', '55.', '55.', '3955 Buena Vista. Dallas Texas.', "Has a broken faucet. That's being watered.", "It's possible today.", 'Dude today.', 'Yes.'];
  for (const u of turns) bot.push(sp(m.evaluateTurn(s, u, { language: lang, isSilenceTimeout: u === '' })));
  return { s, bot, all: bot.join(' \n ') };
}

for (const lang of ['en', 'es']) {
  const { s, bot, all } = replay(lang); const tk = s.ticket;
  t('D1_numeric_name_rejected_' + lang, 'Name "55" accepted', () => {
    assert.ok(!/\b55\b/.test(String(tk.callerName || '')), 'callerName=' + tk.callerName);
    assert.ok(!/\b55\b/.test(all.replace(/3955/g, '')), 'bot read back 55');
    const reasks = bot.filter(b => /name|nombre/i.test(b) && /\?|¿/.test(b));
    assert.ok(reasks.length >= 2 && new Set(reasks).size === reasks.length, 'name re-ask must exist and use different wording');
  });
  t('D2_address_prompt_not_repeated_' + lang, 'Address prompt repeated verbatim 3x', () => {
    const addr = bot.filter(b => /service address|direcci[oó]n del servicio/i.test(b));
    assert.ok(new Set(addr).size === addr.length, 'verbatim repeat of the address prompt');
    // low-confidence ladder: varied wording, pivot to text/callback after 2 re-asks
    const s2 = m.createSession('plumbing', 'CA_D2_' + lang, '+17549990710', {}); m.evaluateTurn(s2, '', { language: 'en' });
    if (lang === 'es') m.evaluateTurn(s2, '', { language: 'es', digits: '2' });
    m.evaluateTurn(s2, lang === 'es' ? 'María López' : 'Dana Whitfield', { language: lang });
    const o = []; for (let i = 0; i < 3; i++) o.push(sp(m.evaluateTurn(s2, '55', { language: lang, isLowConfidence: true })));
    assert.ok(new Set(o).size === o.length, 'identical low-confidence prompts');
    assert.ok(/text you a secure link|call you back|enlace seguro|devolver la llamada|llamarle/i.test(o[2]), 'no fallback after 2 re-asks: ' + o[2].slice(0, 120));
  });
  t('D3_address_punctuation_clean_' + lang, 'Trailing/internal periods in stored + read-back address', () => {
    assert.ok(!/\.\s|\.$|\s{2,}/.test(tk.serviceAddress || ''), 'stored address: ' + tk.serviceAddress);
    assert.ok(!/\.\s+Dallas|Texas\.|\.,|\.\./.test(all), 'read-back has stray periods');
  });
  t('D4_possible_today_is_same_day_' + lang, '"It\'s possible today." stored as time window', () => {
    assert.ok(tk.emergency === true || /today|hoy/i.test(tk.preferredWindow || ''), 'not treated as same-day: ' + tk.preferredWindow);
    assert.ok(!/possible|posible/i.test(tk.preferredWindow || ''), 'raw filler stored as window: ' + tk.preferredWindow);
  });
  t('D5_dude_today_normalized_' + lang, '"Dude today." stored as time window', () => {
    assert.ok(!/dude|amigo/i.test(tk.preferredWindow || ''), 'window=' + tk.preferredWindow);
    assert.ok(/today|hoy|as soon as possible|lo antes posible/i.test(tk.preferredWindow || ''), 'window not normalized: ' + tk.preferredWindow);
  });
  t('D6_summary_natural_clean_' + lang, 'Verbatim raw-slot confirmation read-back', () => {
    const sum = bot.find(b => /let me confirm|permítame confirmar/i.test(b)) || '';
    assert.ok(sum, 'no summary turn');
    assert.ok(!/Dude|Amigo|possible today|Has a broken|That's being watered|Tiene una llave rota\./.test(sum), 'raw slot text in summary: ' + sum);
    assert.ok(!/\.\s*,|\.\.|\s{2}/.test(sum), 'punctuation artifacts: ' + sum);
  });
  t('D7_no_claims_fields_' + lang, 'Auto-claims fields in plumbing payload', () => {
    const keys = Object.keys(tk).concat(Object.keys(s.fnolData || {}));
    assert.deepStrictEqual(keys.filter(k => /policy|lienholder|deductible|coverageType|otherParties|vehicle/i.test(k)), []);
  });
}
t('D7_routing_uses_dialed_number', 'Routing used From instead of To', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'voice_webhook_server.js'), 'utf8');
  assert.ok(/'\+17543342877': Object\.freeze\(\{ specialist: 'plumbing'/.test(src), '754 plumbing DID missing from DID_MAP');
  assert.ok(/toOrCalled\s*=[^;]*(data\.To|\.To)/.test(src) || /const route = resolveSpecialist\(toOrCalled/.test(src), 'route resolves from To/Called');
  assert.ok(!/resolveSpecialist\(\s*(data\.From|fromNumber|session\.fromNumber)/.test(src), 'resolveSpecialist called with the caller number');
});

const passed = Object.values(results).filter(r => r.pass).length;
const out = path.join(process.env.PLUMBING_REPLAY_OUT || os.tmpdir(), 'jd_real_call_replay.json');
fs.mkdirSync(path.dirname(out), { recursive: true }); fs.writeFileSync(out, JSON.stringify(results, null, 2));
console.log('\n' + passed + '/' + Object.keys(results).length + ' replay checks pass. ' + out);
process.exit(passed === Object.keys(results).length ? 0 : 1);
