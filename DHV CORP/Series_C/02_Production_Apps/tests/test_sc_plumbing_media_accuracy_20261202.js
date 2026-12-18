#!/usr/bin/env node
/*
 * test_sc_plumbing_media_accuracy_20261202.js
 *
 * Audits every media reference (img, audio, source, link icon, CSS url())
 * on the plumbing pages (EN + ES) of the Series C trades sites.
 *
 * Statuses:
 *   PASS  - checked and correct
 *   FAIL  - objective defect (missing file, zero bytes, wrong dimensions,
 *           unpinned headset image, banned/unknown headset file, bad audio
 *           header, alt text contradicting the image rule)
 *   FLAG  - needs a human/JD judgement (provenance label, EN/ES parity,
 *           cross-brand asset, claims-vertical scene on a plumbing page)
 *
 * Exit code 0 only when:
 *   (a) the self-test detects every planted-bad fixture defect, AND
 *   (b) the real pages have zero FAIL records.
 *
 * Usage: node test_sc_plumbing_media_accuracy_20261202.js [--no-report]
 */
'use strict';
const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');

const SERIES_C = 'C:/Users/17549/antigravity/DHV CORP/Series_C';
const PROD = path.join(SERIES_C, '02_Production_Apps');
const PIN_LOCK = 'C:/Users/17549/antigravity/DHV CORP/Governance/APPROVED_VISUAL_PIN_LOCK.json';
const DHV_ROOT = 'C:/Users/17549/antigravity/DHV CORP';
const REPORT = path.join(SERIES_C, '04_Infrastructure_Logs', 'PLUMBING_MEDIA_AUDIT_2026-12-02.json');

const REAL_PAGES = [
  'aaio-trades-uat-deploy/index.html',
  'aaio-trades-uat-deploy/plumbing.html',
  'aaio-trades-uat-deploy/plumbing-team.html',
  'aaio-trades-uat-deploy/es/plumbing.html',
  'aaio-trades-uat-deploy/es/plumbing/index.html',
  'agentangel-io/index.html',
  'agentangel-io/plumbing.html',
  'agentangel-io/plumbing-team.html',
  'agentangel-io/es/index.html',
  'agentangel-io/es/plumbing/index.html',
  'agentangel-io/verticals/plumbing.html',
];

// EN page -> ES counterpart(s) for parity checks
const PARITY_PAIRS = [
  ['aaio-trades-uat-deploy/plumbing.html', 'aaio-trades-uat-deploy/es/plumbing/index.html'],
  ['agentangel-io/plumbing.html', 'agentangel-io/es/plumbing/index.html'],
  ['agentangel-io/index.html', 'agentangel-io/es/index.html'],
];

// Files that show the AgentAngel headset (+ halo). Each must hash to a pinned master.
const HEADSET_FILE_RE = /HEADSET|HERO_DESK|missed_call_lead|INFOGRAPHIC_TRADES|INFOGRAPHIC_PLUMBING_MISSED|SOLO_VS_FLEET|4WINDOW/i;

// Claims-vertical scenes that must not appear on plumbing pages (FLAG: wrong vertical).
const WRONG_VERTICAL_RE = /HERO_DESK_WORKING_CALL_STACK_2026|HERO_DESK_10S/i;

// Alt-text rules per image file: { must: regex, mustNot: regex }
const ALT_RULES = [
  { file: /plumbing_hero\.png$/i, must: /van|furgon|plumb|plomer|fontaner/i, mustNot: /claim|accident|siniestro|auto/i },
  { file: /plumber_truck_rural\.png$/i, must: /truck|cami[oó]n/i, mustNot: /claim|accident/i },
  { file: /CARD_TRADES_WATER_HEATER_MMS/i, must: /water|heater|calentador/i, mustNot: /claim|accident/i },
  { file: /MASTER_HEADSET_FRONT_MIDNIGHT/i, must: /headset|aud[ií]fono/i, mustNot: /answering|shop line|ring ?1/i },
  { file: /HERO_DESK_WORKING_CALL_STACK/i, must: /monitor|escritorio|desk/i, mustNot: /fontanero|plumber|plomer|due[nñ]o|homeowner|house ?owner|dormido|asleep|2 ?am|mesa de noche|nightstand/i },
  { file: /plumber_missed_call_lead/i, must: /headset|aud[ií]fono/i, mustNot: /claim|accident/i },
  { file: /BANNER_HEADSET/i, must: /headset|aud[ií]fono|mark|medall|icon|logo|AgentAngel/i, mustNot: /claim|accident/i },
  { file: /INFOGRAPHIC_TRADES_SOLO/i, must: /solo|fleet|flota|shop|truck|despacho|dispatch|arquitectura/i, mustNot: /claim|accident/i },
  { file: /INFOGRAPHIC_(TRADES_4WINDOW|PLUMBING_MISSED)/i, must: /sms|roi|window|ventana|photo|foto|infograph|infograf|fleet|flota|motor|captura|capture|matrix|matriz/i, mustNot: /claim|accident/i },
];

// Hand-recorded fixes applied in this pass (documented in the report).
const FIXES_APPLIED = [
  'Headset icon width/height attributes 52->512 (real pixel size) on 6 EN pages; CSS .brand-headset-cutout still sets 52px, so layout unchanged',
  'Inline dispatch icon attributes 56->512 with style width/height 56px on aaio and agentangel plumbing.html; layout unchanged',
  'plumber_truck_rural.png width/height attributes 1408x960 -> 1264x848 (real size) on index.html both trees',
  'plumber_truck_rural.png alt rewritten to describe the image (EN index x2, EN plumbing x2, ES plumbing/index x2)',
  'MASTER_HEADSET_FRONT_MIDNIGHT alt rewritten (no shop line / ring-1 claim shown in image) on both EN plumbing.html',
  'agentangel-io/verticals/plumbing.html headset banner img alt (described a fleet arrival) rewritten to describe the headset cutout',
  'aaio es/plumbing.html favicon link type image/svg+xml -> image/png (file is PNG)',
  'aaio es/plumbing.html HERO_DESK alts (two) rewritten: previous text described a homeowner/plumber scene not shown in the image',
];

// ---------- helpers ----------
function sha256(buf) { return crypto.createHash('sha256').update(buf).digest('hex'); }

function imageDims(buf) {
  if (buf.length >= 24 && buf.slice(0, 8).toString('hex') === '89504e470d0a1a0a') {
    return { type: 'png', w: buf.readUInt32BE(16), h: buf.readUInt32BE(20) };
  }
  if (buf.length > 4 && buf[0] === 0xff && buf[1] === 0xd8) {
    let i = 2;
    while (i + 9 < buf.length) {
      if (buf[i] !== 0xff) { i++; continue; }
      const m = buf[i + 1];
      if (m === 0xd8 || m === 0x01 || (m >= 0xd0 && m <= 0xd7)) { i += 2; continue; }
      const len = buf.readUInt16BE(i + 2);
      if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) {
        return { type: 'jpg', h: buf.readUInt16BE(i + 5), w: buf.readUInt16BE(i + 7) };
      }
      i += 2 + len;
    }
    return { type: 'jpg', w: null, h: null };
  }
  if (buf.length >= 4 && buf[0] === 0 && buf[1] === 0 && buf[2] === 1 && buf[3] === 0) return { type: 'ico', w: null, h: null };
  return { type: 'unknown', w: null, h: null };
}

function audioHeaderOk(buf, file) {
  if (/\.mp3$/i.test(file)) {
    if (buf.slice(0, 3).toString() === 'ID3') return { ok: true, kind: 'mp3+id3' };
    if (buf.length > 2 && buf[0] === 0xff && (buf[1] & 0xe0) === 0xe0) return { ok: true, kind: 'mp3' };
    return { ok: false, kind: 'bad-mp3-header' };
  }
  if (/\.wav$/i.test(file)) {
    const ok = buf.slice(0, 4).toString() === 'RIFF' && buf.slice(8, 12).toString() === 'WAVE';
    return { ok, kind: ok ? 'wav' : 'bad-wav-header' };
  }
  return { ok: false, kind: 'unknown-audio-type' };
}

function extractRefs(html) {
  const refs = [];
  const tagRe = /<(img|audio|video|source|link)\b[^>]*>/gi;
  let m;
  while ((m = tagRe.exec(html))) {
    const tag = m[0];
    const kind = m[1].toLowerCase();
    const attr = (n) => { const r = new RegExp('\\b' + n + '\\s*=\\s*["\']([^"\']*)["\']', 'i').exec(tag); return r ? r[1] : null; };
    if (kind === 'link') {
      if (!/rel\s*=\s*["'][^"']*icon/i.test(tag)) continue;
      const href = attr('href');
      if (href && /\.(png|jpe?g|webp|svg|ico)(\?|$)/i.test(href)) refs.push({ kind: 'link-icon', ref: href, alt: null, width: null, height: null, style: attr('style'), cls: null, tag, declaredType: attr('type') });
      continue;
    }
    const src = attr('src');
    if (!src) continue;
    refs.push({ kind: kind === 'img' ? 'img' : 'audio', ref: src, alt: attr('alt'), width: attr('width'), height: attr('height'), style: attr('style'), cls: attr('class'), tag, declaredType: null });
  }
  const urlRe = /url\(\s*['"]?([^'")]+\.(?:png|jpe?g|webp|svg|gif|mp3|wav|ico))['"]?\s*\)/gi;
  while ((m = urlRe.exec(html))) refs.push({ kind: 'css-url', ref: m[1], alt: null, width: null, height: null, style: null, cls: null, tag: m[0], declaredType: null });
  return refs;
}

function auditPage(pageRel, root, pinned, quarantined, out) {
  const full = path.join(root, pageRel);
  const lang = /(^|\/)es\//.test(pageRel) ? 'ES' : 'EN';
  const html = fs.readFileSync(full, 'utf8');
  const refs = extractRefs(html);
  const recs = [];
  for (const r of refs) {
    const clean = r.ref.split('?')[0];
    const abs = path.resolve(path.dirname(full), clean);
    const rec = { page: pageRel, lang, kind: r.kind, ref: r.ref, status: 'PASS', messages: [] };
    const fail = (msg) => { rec.status = 'FAIL'; rec.messages.push(msg); };
    const flag = (msg) => { if (rec.status !== 'FAIL') rec.status = 'FLAG'; rec.messages.push(msg); };
    if (/^https?:|^data:|^\/\//i.test(r.ref)) { rec.messages.push('external/data ref, not audited'); recs.push(rec); continue; }
    if (!fs.existsSync(abs)) { fail('missing file: ' + clean); recs.push(rec); continue; }
    const buf = fs.readFileSync(abs);
    rec.resolved = abs; rec.bytes = buf.length; rec.sha256 = sha256(buf);
    if (buf.length === 0) { fail('zero-byte file'); recs.push(rec); continue; }
    if (WRONG_VERTICAL_RE.test(clean)) flag('claims-vertical scene (auto FNOL/AxiRate desk) used on a plumbing page');
    if (/aiagentangel-com\//i.test(clean)) flag('cross-brand asset from aiagentangel-com folder used on a trades page');
    if (/BANNED|LEGACY_EMBLEM/i.test(clean)) fail('banned legacy asset reference');
    if (quarantined.has(rec.sha256)) fail('sha256 is in quarantinedBannedSha256');

    if (r.kind === 'audio') {
      const h = audioHeaderOk(buf, clean);
      rec.audioKind = h.kind;
      if (!h.ok) fail('audio header invalid (' + h.kind + ')');
      const prov = abs.replace(/\.(mp3|wav)$/i, '.provenance.json');
      if (!fs.existsSync(prov)) flag('no provenance sidecar (' + path.basename(prov) + ')');
      else {
        const p = JSON.parse(fs.readFileSync(prov, 'utf8'));
        rec.provenance = { source_receipt: p.source_receipt, duration_seconds: p.duration_seconds, verified_date: p.verified_date };
        if (p.sha256 !== rec.sha256) fail('provenance sha256 does not match file');
        else rec.messages.push('provenance sha256 matches');
        const receipt = path.join(DHV_ROOT, p.source_receipt || '');
        if (!p.source_receipt || !fs.existsSync(receipt)) flag('cited source receipt not found on disk: ' + p.source_receipt);
        if (/polly/i.test(p.genuineness || '')) flag('provenance says caller leg is Amazon Polly test voice; page label "REAL CALL AUDIO" needs JD/legal wording review');
      }
      recs.push(rec); continue;
    }
    if (r.kind === 'link-icon') {
      const h = imageDims(buf);
      if (/\.ico$/i.test(clean) ? h.type !== 'ico' : h.type !== 'png' && h.type !== 'jpg') fail('icon header does not match extension (' + h.type + ')');
      if (r.declaredType && /svg/i.test(r.declaredType) && !/\.svg$/i.test(clean)) fail('declared type ' + r.declaredType + ' but file is ' + h.type);
      recs.push(rec); continue;
    }
    const dims = imageDims(buf);
    rec.dims = { w: dims.w, h: dims.h, type: dims.type };
    if (dims.type === 'unknown') fail('unrecognized image format');
    if (dims.w && dims.h) {
      if (r.width !== null && r.height !== null && (+r.width !== dims.w || +r.height !== dims.h)) {
        fail(`width/height attrs ${r.width}x${r.height} != real ${dims.w}x${dims.h}`);
      }
    }
    if (HEADSET_FILE_RE.test(clean) && !pinned.has(rec.sha256)) {
      fail('headset image not in APPROVED_VISUAL_PIN_LOCK sha256 set (unpinned; do not replace with AI art, needs Blender-master provenance)');
    }
    if (r.alt !== null) {
      for (const rule of ALT_RULES) {
        if (!rule.file.test(clean)) continue;
        if (!rule.must.test(r.alt)) fail('alt does not describe image: "' + r.alt + '"');
        if (rule.mustNot.test(r.alt)) fail('alt contradicts image: "' + r.alt + '"');
      }
    }
    recs.push(rec);
  }
  // audio label: a Polly-voiced caller leg must never be labeled REAL; the page must disclose synthetic voice
  const audioRec = recs.find((x) => x.kind === 'audio');
  if (audioRec) {
    if (/REAL CALL AUDIO|Hear a Real Dispatch Call/.test(html)) {
      audioRec.status = 'FAIL'; audioRec.messages.push('page labels audio as REAL call; caller leg is synthetic (Amazon Polly)');
    }
    if (!/sint[eé]tic|synthetic/i.test(html)) {
      audioRec.status = 'FAIL'; audioRec.messages.push('page does not disclose synthetic caller voice');
    }
  }
  const en = /id === 'en_greet'[^}]*?audio\.src = '([^']+)'/s.exec(html);
  const es = /else \{\s*audio\.src = '([^']+)'/s.exec(html);
  if (en && es && en[1] === es[1]) {
    recs.push({ page: pageRel, lang, kind: 'audio-track-map', ref: es[1], status: 'FLAG', messages: ['ES "Spanish Caller Flow" track loads the same file as EN "Ring-1 Greeting"; language of WAV not verified (no ffprobe/speech tool)'] });
  }
  out.push(...recs);
  return recs;
}

function parityChecks(out, root) {
  const mediaSet = (recs) => new Set(recs.filter((r) => r.kind !== 'link-icon' && r.kind !== 'audio-track-map' && !/fonts\/|BANNER_HEADSET_2C_MIDNIGHT_GLOW|BANNER_HEADSET_WHITE/i.test(r.ref)).map((r) => path.basename(r.ref.split('?')[0])));
  for (const [enP, esP] of PARITY_PAIRS) {
    const enRecs = out.filter((r) => r.page === enP);
    const esRecs = out.filter((r) => r.page === esP);
    if (!enRecs.length || !esRecs.length) continue;
    const a = mediaSet(enRecs), b = mediaSet(esRecs);
    const onlyEN = [...a].filter((x) => !b.has(x));
    const onlyES = [...b].filter((x) => !a.has(x));
    if (onlyEN.length || onlyES.length) {
      out.push({ page: enP + ' <-> ' + esP, lang: 'PAIR', kind: 'parity', ref: '', status: 'FLAG',
        messages: [`EN-only media: [${onlyEN.join(', ')}]`, `ES-only media: [${onlyES.join(', ')}]`] });
    }
  }
}

function summarize(out) {
  const c = { checked: 0, pass: 0, fail: 0, flag: 0 };
  for (const r of out) {
    if (r.kind === 'parity' || r.kind === 'audio-track-map') { if (r.status === 'FLAG') c.flag++; continue; }
    c.checked++;
    if (r.status === 'PASS') c.pass++; else if (r.status === 'FAIL') c.fail++; else c.flag++;
  }
  return c;
}

// ---------- self-test with planted-bad fixtures ----------
function makePng(w, h) {
  const b = Buffer.alloc(33);
  Buffer.from('89504e470d0a1a0a', 'hex').copy(b, 0);
  b.writeUInt32BE(13, 8); b.write('IHDR', 12); b.writeUInt32BE(w, 16); b.writeUInt32BE(h, 20);
  b[24] = 8; b[25] = 6;
  return b;
}

function selfTest(pinned, quarantined) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'plumb-media-selftest-'));
  const assets = path.join(tmp, 'assets');
  fs.mkdirSync(path.join(assets, 'images'), { recursive: true });
  fs.mkdirSync(path.join(tmp, 'es'), { recursive: true });
  // good assets
  fs.writeFileSync(path.join(assets, 'images', 'plumbing_hero.png'), makePng(1024, 1024));
  fs.writeFileSync(path.join(assets, 'images', 'bad_dims.png'), makePng(100, 50));
  fs.writeFileSync(path.join(assets, 'images', 'BANNER_HEADSET_PLANTED_UNPINNED.png'), makePng(512, 512));
  fs.writeFileSync(path.join(assets, 'images', 'plumber_truck_rural.png'), makePng(1264, 848));
  fs.writeFileSync(path.join(assets, 'bad.mp3'), Buffer.from('this is not audio at all'));
  fs.writeFileSync(path.join(assets, 'noprov.mp3'), Buffer.concat([Buffer.from([0xff, 0xfb, 0x90, 0x64]), Buffer.alloc(200)]));
  const pagePath = path.join(tmp, 'plumbing.html');
  fs.writeFileSync(pagePath, `<!doctype html><html><body>
<img src="assets/images/plumbing_hero.png" width="1024" height="1024" alt="Auto claims adjuster at an accident scene">
<img src="assets/images/bad_dims.png" width="200" height="100" alt="Truck">
<img src="assets/images/missing_planted.png" alt="x">
<img src="assets/images/BANNER_HEADSET_PLANTED_UNPINNED.png" width="512" height="512" alt="AgentAngel headset">
<img src="assets/images/plumber_truck_rural.png" width="1408" height="960" alt="Truck">
<img src="assets/images/plumbing_hero.png" width="1024" height="1024" alt="Plumbing van and plumber at a front door">
<audio src="assets/bad.mp3"></audio>
<audio src="assets/noprov.mp3"></audio>
</body></html>`);
  const planted = {
    'dimension mismatch': (r) => /width\/height attrs 200x100/.test(r.messages.join(' ')),
    'missing file': (r) => /missing file/.test(r.messages.join(' ')),
    'unpinned headset': (r) => /unpinned/.test(r.messages.join(' ')),
    'alt contradicts image': (r) => /alt contradicts image/.test(r.messages.join(' ')),
    'dims attr mismatch on truck': (r) => /1408x960/.test(r.messages.join(' ')),
    'bad audio header': (r) => /audio header invalid/.test(r.messages.join(' ')),
    'missing provenance flagged': (r) => /no provenance sidecar/.test(r.messages.join(' ')),
  };
  const out = [];
  auditPage('plumbing.html', tmp, pinned, quarantined, out);
  // map records back to fixture refs
  const results = {};
  const find = (needle) => out.find((r) => r.ref.includes(needle));
  results['dimension mismatch'] = planted['dimension mismatch'](find('bad_dims'));
  results['missing file'] = planted['missing file'](find('missing_planted'));
  results['unpinned headset'] = planted['unpinned headset'](find('PLANTED_UNPINNED'));
  results['alt contradicts image'] = planted['alt contradicts image'](out.find((r) => r.ref.includes('plumbing_hero') && /Auto claims/.test(r.messages.join(' '))) || { messages: [] });
  results['dims attr mismatch on truck'] = planted['dims attr mismatch on truck'](find('plumber_truck_rural'));
  results['bad audio header'] = planted['bad audio header'](find('bad.mp3'));
  results['missing provenance flagged'] = planted['missing provenance flagged'](find('noprov.mp3'));
  fs.rmSync(tmp, { recursive: true, force: true });
  const ok = Object.values(results).every(Boolean);
  return { ok, results, planted_count: Object.keys(planted).length };
}

// ---------- main ----------
function main() {
  const lock = JSON.parse(fs.readFileSync(PIN_LOCK, 'utf8'));
  const pinned = new Set(Object.values(lock.pinnedApprovedAssets).map((v) => v.sha256));
  const quarantined = new Set(lock.quarantinedBannedSha256 || []);

  const st = selfTest(pinned, quarantined);
  console.log('SELF-TEST planted defects detected:', JSON.stringify(st.results));
  console.log('SELF-TEST ' + (st.ok ? 'PASS' : 'FAIL'));

  const out = [];
  for (const p of REAL_PAGES) {
    if (!fs.existsSync(path.join(PROD, p))) { out.push({ page: p, kind: 'page', status: 'FAIL', messages: ['page missing'] }); continue; }
    auditPage(p, PROD, pinned, quarantined, out);
  }
  parityChecks(out, PROD);
  const counts = summarize(out);
  const realFails = out.filter((r) => r.status === 'FAIL');
  for (const r of out) {
    if (r.status !== 'PASS') console.log(`${r.status} ${r.page} [${r.kind}] ${r.ref} :: ${r.messages.join(' | ')}`);
  }
  console.log('COUNTS', JSON.stringify(counts), 'real FAIL records:', realFails.length);

  const report = {
    generated: new Date().toISOString(),
    scope: REAL_PAGES,
    pin_lock: PIN_LOCK,
    self_test: st,
    counts,
    fixes_applied: FIXES_APPLIED,
    records: out,
    open_flags_for_jd: out.filter((r) => r.status === 'FLAG').map((r) => `${r.page} :: ${r.ref || r.kind} :: ${r.messages.join(' | ')}`),
    open_fails: realFails.map((r) => `${r.page} :: ${r.ref} :: ${r.messages.join(' | ')}`),
  };
  if (!process.argv.includes('--no-report')) {
    fs.mkdirSync(path.dirname(REPORT), { recursive: true });
    fs.writeFileSync(REPORT, JSON.stringify(report, null, 2));
    console.log('REPORT', REPORT);
  }
  const exit = st.ok && realFails.length === 0 ? 0 : 1;
  console.log('EXIT', exit);
  process.exitCode = exit;
}

main();
