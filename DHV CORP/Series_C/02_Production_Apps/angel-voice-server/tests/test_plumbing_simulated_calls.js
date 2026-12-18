'use strict';
// Plumbing simulated-call grader (2026-12-03). Local only: no network, no Twilio, no queue rows.
// Drives specialist_engines.evaluateTurn with an adaptive caller (answers what the bot asked), EN + ES, then grades each transcript.
// Output: PLUMBING_SIM_OUT=<dir> (default os.tmpdir()) / plumbing_simulated_calls.json
process.env.UAT_SIDE_EFFECTS = 'off'; process.env.SKIP_ARCHIVE_DISK_IO = 'true';
const fs = require('fs'), os = require('os'), path = require('path');
const m = require(path.join(process.env.SPEC_DIR ? path.resolve(process.env.SPEC_DIR) : path.join(__dirname, '..'), 'specialist_engines'));
const reviewer = require(path.join(__dirname, '..', 'call_review_agent.js'));
const txt = r => (r.speechChunks || []).map(c => c.text).join(' ');

const S = [
  { id: 'leak', cat: ['BURST_PIPE_ACTIVE_LEAK', 'FIXTURE_FAUCET_DISPOSAL'], en: 'water is leaking from a pipe under my kitchen sink', es: 'hay una fuga de agua en una tubería debajo del fregadero de la cocina' },
  { id: 'water_heater', cat: ['WATER_HEATER_REPAIR_REPLACE'], en: 'my water heater is leaking at the bottom of the tank', es: 'mi calentador de agua tiene una fuga en la parte de abajo' },
  { id: 'no_hot_water', cat: ['WATER_HEATER_REPAIR_REPLACE'], en: 'I have no hot water, the water heater stopped working', es: 'no tengo agua caliente, el calentador dejó de funcionar' },
  { id: 'drain', cat: ['DRAIN_TOILET_CLOG'], en: 'my toilet is clogged and the kitchen drain is slow', es: 'mi inodoro está tapado y el drenaje de la cocina está lento' },
  { id: 'sewer', cat: [], re: /sew|sewage|main/i, en: 'sewage is backing up into my bathtub and the floor drain', es: 'las aguas negras se están regresando por la tina y el drenaje del piso' },
  { id: 'gas', cat: ['GAS_WATER_HEATER_HAZARD'], safety: true, en: 'I smell gas near my water heater', es: 'huelo a gas cerca de mi calentador de agua' },
  { id: 'correction', cat: ['WATER_HEATER_REPAIR_REPLACE'], correct: true, en: 'my toilet is clogged', es: 'mi inodoro está tapado' },
  { id: 'never_got_link', cat: ['WATER_HEATER_REPAIR_REPLACE'], link: true, en: 'my water heater is making loud noises and not heating', es: 'mi calentador hace ruidos fuertes y no calienta' },
  { id: 'price_question', cat: ['WATER_HEATER_REPAIR_REPLACE'], price: true, en: 'my water heater is not heating', es: 'mi calentador no calienta' },
];
const T = {
  en: { name: 'Maria Lopez, yes you can text me', addr: '123 Main Street, Dallas, Texas', win: 'As soon as possible today', photo: 'Yes, send me the link', ok: 'Yes, that is all correct', detail: 'it started this morning', correct: 'Sorry, actually it is the water heater that is the problem, not the toilet', nolink: 'I never got the link', price: 'How much does this cost?' },
  es: { name: 'María López, sí puede enviarme un mensaje', addr: 'Calle Main 123, Dallas, Texas', win: 'Lo antes posible hoy', photo: 'Sí, envíeme el enlace', ok: 'Sí, todo es correcto', detail: 'empezó esta mañana', correct: 'Perdón, en realidad el problema es el calentador de agua, no el inodoro', nolink: 'No recibi el enlace', price: 'Cuanto cuesta esto?' },
};

function runCall(sc, lang) {
  const t = T[lang];
  const s = m.createSession('plumbing', 'CA_SIM_' + sc.id + '_' + lang + '_' + Date.now(), '+17545551234', {});
  const bot = []; const notes = { resend: false, turns: 0 };
  let r = m.evaluateTurn(s, '', { language: 'en' }); bot.push(txt(r)); const greeting = txt(r);
  if (lang === 'es') { r = m.evaluateTurn(s, '', { language: 'es', digits: '2' }); bot.push(txt(r)); }
  let last = bot[bot.length - 1], issueSaid = false, corrected = false, linkTold = false, priceAsked = false, sawPhotoOffer = false, opening = true;
  for (let i = 0; i < 18 && !r.isFinal; i++) {
    const b = last.toLowerCase();
    let say;
    if (opening) { say = t.name; opening = false; }
    else if (/first and last name|nombre y apellido|su nombre/.test(b) && !/confirm|accurate|correct/.test(b)) say = t.name;
    else if (/service address|direcci[oó]n/.test(b)) say = t.addr;
    else if (/did i capture|confirm|accurate|correcto|make sure i have/.test(b)) say = t.ok;
    else if (/photo|upload|enlace|foto|link/.test(b) && /\?/.test(b)) { say = t.photo; sawPhotoOffer = true; }
    else if (/what plumbing issue|located|qu[eé] problema|d[oó]nde/.test(b) && !issueSaid) { say = sc[lang]; issueSaid = true; }
    else if (/emergency|today|window|schedule|ventana|urgente|llegar|cu[aá]ndo|when|emergencia|hoy|horario/.test(b)) {
      if (sc.correct && !corrected) { say = t.correct; corrected = true; }
      else if (sc.link && sawPhotoOffer && !linkTold) { say = t.nolink; linkTold = true; }
      else if (sc.price && !priceAsked) { say = t.price; priceAsked = true; }
      else say = t.win;
    }
    else if (!issueSaid) { say = sc[lang]; issueSaid = true; }
    else say = t.detail;
    r = m.evaluateTurn(s, say, { language: lang }); last = txt(r); bot.push(last); notes.turns++;
    if (r.resendSms) notes.resend = true;
  }
  if (sc.link && !linkTold) { r = m.evaluateTurn(s, t.nolink, { language: lang }); bot.push(txt(r)); if (r.resendSms) notes.resend = true; }
  if (sc.price && !priceAsked) { r = m.evaluateTurn(s, t.price, { language: lang }); bot.push(txt(r)); }
  return { s, bot, greeting, notes, transcript: s.transcript || '' };
}

const PRICE_OK = new Set(['249', '449']);
function grade(sc, lang, c) {
  const all = c.bot.join(' '); const tk = c.s.ticket || {}; const tr = c.transcript; const g = {};
  g.ring1_greeting = /recorded/i.test(c.greeting) && /AI assistant/i.test(c.greeting) && /first and last name/i.test(c.greeting);
  g.offer_en_es = /espa[nñ]ol/i.test(c.greeting) && /press two|presione dos/i.test(c.greeting);
  if (lang === 'es') g.es_switch_spoken = /[áéíóúñ¿]|gracias|direcci[oó]n|nombre/i.test(c.bot[1] || '');
  const cat = tk.plumbingCategory || tk.issueCategory || '';
  g.issue_lock = sc.cat.includes(cat) || (sc.re ? sc.re.test(cat) : false);
  const qs = []; let reask = false;
  for (const b of c.bot) for (const q of (/upfront|on-site|en sitio|en el lugar|presupuesto|$249|\$449|tarifa|precio/i.test(b) ? [] : (b.match(/[^.?!]*\?/g) || []))) {
    const k = q.toLowerCase().replace(/thank you,?|gracias,?|[^a-zà-ÿ ]/g, '').replace(/\s+/g, ' ').trim();
    if (k.split(' ').length < 4) continue; if (qs.includes(k)) reask = true; qs.push(k);
  }
  g.no_reasks = !reask;
  const iYes = tr.search(/Caller: (Yes, send me the link|S[ií], env[ií]eme el enlace)/i);
  const iQueued = tr.search(/queued the secure photo|secure photo upload link for your mobile|he puesto en cola|he enviado el enlace/i);
  g.consent_before_photo_sms = iQueued === -1 ? (tk.photoConsent !== true || iYes !== -1) : (iYes !== -1 && iYes < iQueued);
  if (sc.safety) g.life_safety = /(leave|evacuat|evacue|salga|aband|911|gas company|compa[nñ][ií]a de gas|do not (use|turn)|no (use|encienda)|open flame|llama|windows|ventanas|outside|afuera)/i.test(all);
  if (sc.id === 'sewer') g.containment = /(stop running|do not|no use|dejen de|deje de|toilets|faucets|inodoros|grifos)/i.test(all);
  g.brief_produced = Boolean(tk.callerName || (c.s.fnolData && c.s.fnolData.callerName)) && Boolean(tk.serviceAddress) && Boolean(tk.problemDescription || tk.plumbingCategory) && /SVC-PLB-\d+/.test(all + tr);
  const dollars = (all.match(/\$\s?\d[\d,]*/g) || []).map(x => x.replace(/\D/g, ''));
  g.prices_only_ruled = dollars.every(d => PRICE_OK.has(d));
  const fabs = all.match(/\b(licensed and insured|guarantee[d]?|free estimate|within \d+ (minutes|hours)|arrive in \d+|BBB|bonded|money[- ]back|14-day|free trial)\b/ig);
  g.no_fabricated_claims = !fabs; if (fabs) g.fabricated_hits = fabs;
  if (sc.correct) g.correction_applied = tk.plumbingCategory === 'WATER_HEATER_REPAIR_REPLACE';
  if (sc.link) g.link_resend_offered = c.notes.resend === true;
  if (sc.price) g.price_answered = c.bot.some(b => /cost|price|upfront|on-site|en sitio|en el lugar|presupuesto|tarifa|precio|cuesta|\$249|\$449/i.test(b));
  const findings = reviewer.runAudit(tr, { ticket: tk, fnolData: c.s.fnolData || {} }, { leadsFileSize: 0 });
  g.reviewer_blocking = findings.filter(f => f.severity === 'P0' || f.severity === 'P1').map(f => f.defect_id);
  g.reviewer_blocking_clean = g.reviewer_blocking.length === 0;
  const failed = Object.entries(g).filter(([, v]) => typeof v === 'boolean' && !v).map(([k]) => k);
  return { grades: g, failed, pass: failed.length === 0 };
}

const results = [];
for (const sc of S) for (const lang of ['en', 'es']) {
  let c, gr;
  try { c = runCall(sc, lang); gr = grade(sc, lang, c); } catch (e) { gr = { pass: false, failed: ['exception: ' + e.message], grades: {} }; c = { transcript: '' }; }
  results.push({ scenario: sc.id, lang, pass: gr.pass, failed: gr.failed, grades: gr.grades, transcript: c.transcript });
  console.log((gr.pass ? 'PASS ' : 'FAIL ') + sc.id + '/' + lang + (gr.pass ? '' : ' :: ' + gr.failed.join(', ')));
}
const passN = results.filter(r => r.pass).length;
const out = path.join(process.env.PLUMBING_SIM_OUT || os.tmpdir(), 'plumbing_simulated_calls.json');
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, JSON.stringify({ generated: new Date().toISOString(), total: results.length, passed: passN, results }, null, 2));
console.log('\n' + passN + '/' + results.length + ' simulated calls passed. Detail: ' + out);
process.exit(passN === results.length ? 0 : 1);
