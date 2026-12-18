#!/usr/bin/env node
// verify_sd5x03_storefront.js — SD-5X-03-DEV-STOREFRONT-FREE-AI-ANALYSIS-AND-CREDIT100-SINK
// $0, local-only, no outbound: Chatwoot :3020 is replaced by an in-process mock on an
// ephemeral 127.0.0.1 port (CHATWOOT_LEAD_WEBHOOK), and the JSONL sink goes to a temp file.
//
// Static: AIRLOCK-SURF-03 clean marker + hygiene, >=65% vector (SVG) media lock, Mode A
//   Headset+Halo hero slot, Mode B Wordmark-Only cards, Free 60s AI Analysis form with a
//   required consent box, 30s live preview modal, CREDIT100 voucher bridge, 6-zone SVG spec.
// Runtime: boots dev/lead_server.js, then EXECUTES the page's own inline submit/modal JS in a
//   vm sandbox (stub DOM, real fetch) so a consented lead travels
//   index.html -> POST /dev/lead_sink -> lead_sink.js (fsync JSONL) -> Chatwoot mock.
// Usage: node verify_sd5x03_storefront.js   (exit 0 = all checks pass)
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const vm = require('vm');

const DEV = __dirname;
const HTML = path.join(DEV, 'index.html');
const SVG_SPEC = path.resolve(DEV, '..', '..', '..', '..', 'Governance', 'Architecture_Diagrams',
  'SERIES_D_5X_RESALE_REUSE_AND_10PCT_GROWTH_6ZONE_2026-12-16.svg');

const results = [];
const check = (name, ok, detail = '') => { results.push({ name, ok: !!ok, detail }); };
const count = (s, re) => (s.match(re) || []).length;

function staticChecks(html) {
  check('airlock_marker', /data-airlock="AIRLOCK-SURF-03-CLEAN"/.test(html));
  // AIRLOCK-SURF-03 hygiene: no redirects, no placeholder slop, no unapproved prod-domain links.
  check('airlock_no_meta_refresh', !/http-equiv=["']?refresh/i.test(html));
  check('airlock_no_placeholder_slop', !/lorem ipsum|\bTODO\b|\bFIXME\b|placeholder\.com/i.test(html));
  const prodLinks = html.match(/href="https?:\/\/(www\.)?(agentangel\.io|aiagentangel\.com)[^"]*"/gi) || [];
  check('airlock_no_prod_domain_links', prodLinks.length === 0, `${prodLinks.length} prod links`);

  const svg = count(html, /<svg\b/gi);
  const raster = count(html, /<img\b/gi) + count(html, /<picture\b/gi) + count(html, /<video\b/gi);
  const share = svg + raster === 0 ? 0 : svg / (svg + raster);
  check('svg_lock_declared', /data-svg-lock="&gt;=65%"|data-svg-lock=">=65%"/.test(html));
  check('svg_lock_ratio_ge_65pct', share >= 0.65, `svg=${svg} raster=${raster} share=${(share * 100).toFixed(1)}%`);

  const heroIdx = html.indexOf('data-brand-media-mode="mode-a-headset-halo"');
  const heroSlice = heroIdx >= 0 ? html.slice(heroIdx, heroIdx + 2500) : '';
  check('mode_a_headset_halo_hero', heroIdx >= 0 && /<svg[^>]*aria-label="[^"]*Headset[^"]*Halo/i.test(heroSlice)
    && /<ellipse/.test(heroSlice) && html.indexOf('class="hero"') < heroIdx);
  const catalogCards = count(html, /class="bento-card catalog-item"/g);
  const modeBCards = count(html, /class="bento-card catalog-item" data-brand-media-mode="mode-b-wordmark-only"/g);
  check('mode_b_wordmark_only_cards', catalogCards > 0 && modeBCards === catalogCards, `${modeBCards}/${catalogCards}`);
  // Wordmark-only = no headset/halo art inside catalog cards (single Mode A instance on page).
  check('mode_a_single_instance', count(html, /mode-a-headset-halo/g) === 1);

  check('free_60s_form', /<form id="free-ai-analysis-form"[^>]*submitFreeAiAnalysis/.test(html)
    && /id="analysis-email" required/.test(html));
  check('consent_checkbox_required', /<input type="checkbox" id="analysis-consent" required>/.test(html));
  check('live_preview_modal_30s', /id="live-preview-modal"[^>]*role="dialog"/.test(html)
    && /id="live-preview-timer"[^>]*>00:30</.test(html));
  check('credit100_bridge', count(html, /CREDIT100/g) >= 3 && /100% <code>CREDIT100<\/code>/.test(html));
  check('form_posts_to_dev_lead_sink', /fetch\('\/dev\/lead_sink'/.test(html));

  const spec = fs.existsSync(SVG_SPEC) ? fs.readFileSync(SVG_SPEC, 'utf8') : '';
  check('svg_spec_6zone_present', spec.length >= 500 && /<svg[\s>]/.test(spec) && /<\/svg>\s*$/.test(spec)
    && count(spec, /class="zone"/g) >= 6, `bytes=${spec.length} zones=${count(spec, /class="zone"/g)}`);
}

function listen(server) {
  return new Promise((r) => server.listen(0, '127.0.0.1', () => r(server.address().port)));
}

function makeSandbox(base, fields) {
  const els = {};
  const el = (id, extra = {}) => (els[id] = Object.assign({ id, value: '', checked: false, textContent: '', style: {} }, extra));
  el('analysis-email', { value: fields.email });
  el('analysis-phone', { value: fields.phone });
  el('analysis-company', { value: fields.company });
  el('analysis-volume', { value: fields.volume });
  el('analysis-consent', { checked: fields.consent });
  el('analysis-status'); el('live-preview-modal', { style: { display: 'none' } }); el('live-preview-timer');
  const intervals = [];
  return {
    els, intervals,
    ctx: {
      document: { getElementById: (id) => els[id] || null },
      window: { location: { pathname: '/dev/index.html' } },
      fetch: (u, o) => fetch(new URL(u, base), o),
      setInterval: (fn, ms) => { intervals.push(fn); return intervals.length; },
      clearInterval: () => {},
      Date, JSON, Boolean, console
    }
  };
}

async function runPageSubmit(html, base, fields) {
  const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
  const src = scripts.find((s) => s.includes('function submitFreeAiAnalysis'));
  if (!src) throw new Error('submitFreeAiAnalysis script block not found');
  const sb = makeSandbox(base, fields);
  vm.createContext(sb.ctx);
  vm.runInContext(src, sb.ctx);
  const ret = sb.ctx.submitFreeAiAnalysis({ preventDefault() {} });
  const status = sb.els['analysis-status'];
  for (let i = 0; i < 100 && /^Submitting/.test(status.textContent); i++) await new Promise((r) => setTimeout(r, 30));
  return { ret, status: status.textContent, sb };
}

async function runtimeChecks(html) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sd5x03-'));
  const sinkFile = path.join(tmp, 'leads.jsonl');
  const received = [];
  const chatwoot = http.createServer((req, res) => {
    let b = ''; req.on('data', (c) => (b += c));
    req.on('end', () => { received.push({ url: req.url, body: JSON.parse(b || '{}') }); res.statusCode = 200; res.end('{"ok":true}'); });
  });
  const cwPort = await listen(chatwoot);
  process.env.AAIO_LEAD_SINK = sinkFile;
  process.env.CHATWOOT_LEAD_WEBHOOK = `http://127.0.0.1:${cwPort}/api/v1/leads`;
  delete require.cache[require.resolve('./lead_sink')];
  delete require.cache[require.resolve('./lead_server')];
  const { createServer } = require('./lead_server');
  const { CHATWOOT_DEFAULT_URL } = require('./lead_sink');
  const srv = createServer();
  const port = await listen(srv);
  const base = `http://127.0.0.1:${port}`;
  try {
    check('chatwoot_default_is_3020', /^http:\/\/127\.0\.0\.1:3020\//.test(CHATWOOT_DEFAULT_URL), CHATWOOT_DEFAULT_URL);
    const page = await fetch(base + '/index.html');
    check('server_serves_index', page.status === 200);

    const consented = await runPageSubmit(html, base, { email: 'ops@example-plumbing.test', phone: '(254) 555-0142', company: 'Waco Plumbing LLC', volume: '600', consent: true });
    check('page_submit_returns_false', consented.ret === false);
    check('consented_lead_ok_in_ui', /^Submitted! Consented lead bound/.test(consented.status), consented.status);
    const leads = fs.existsSync(sinkFile) ? fs.readFileSync(sinkFile, 'utf8').split('\n').filter(Boolean).map(JSON.parse) : [];
    const l0 = leads[0] || {};
    check('consented_lead_fsynced_to_jsonl', leads.length === 1 && l0.form === 'free_60s_ai_analysis' && l0.sms_consent === true && l0.signal === 'high', JSON.stringify(l0).slice(0, 160));
    check('consented_lead_forwarded_to_chatwoot', received.length === 1 && received[0].url === '/api/v1/leads'
      && received[0].body.channel === 'chatwoot_3020' && received[0].body.lead.email === 'ops@example-plumbing.test');

    const noConsent = await runPageSubmit(html, base, { email: 'nc@example.test', phone: '', company: '', volume: '', consent: false });
    check('nonconsented_stored_not_forwarded', /^Submitted!/.test(noConsent.status) && received.length === 1, `chatwoot_hits=${received.length}`);

    const bad = await runPageSubmit(html, base, { email: 'not-an-email', phone: '', company: '', volume: '', consent: true });
    check('invalid_email_fails_loud', bad.status === 'NOT submitted: invalid_email', bad.status);

    const r404 = await fetch(base + '/lead_sink.js');
    check('sink_source_not_served', r404.status === 404);

    // 30s modal: open -> display flex, 30 ticks -> complete text, close -> hidden.
    const m = consented.sb; vm.runInContext('openLivePreviewModal()', m.ctx);
    const opened = m.els['live-preview-modal'].style.display === 'flex' && m.els['live-preview-timer'].textContent === '00:30';
    const tick = m.intervals[m.intervals.length - 1]; for (let i = 0; i < 30; i++) tick();
    const done = m.els['live-preview-timer'].textContent === 'Preview Complete — CREDIT100 Ready';
    vm.runInContext('closeLivePreviewModal()', m.ctx);
    check('live_preview_modal_runs_30s', opened && done && m.els['live-preview-modal'].style.display === 'none');
  } finally {
    srv.close(); chatwoot.close();
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

(async () => {
  const html = fs.readFileSync(HTML, 'utf8');
  staticChecks(html);
  try { await runtimeChecks(html); } catch (e) { check('runtime_harness', false, e.message); }
  for (const r of results) console.log(`${r.ok ? 'PASS' : 'FAIL'} ${r.name}${r.detail ? ' — ' + r.detail : ''}`);
  const failed = results.filter((r) => !r.ok).length;
  console.log(`SD-5X-03 verify: ${results.length - failed}/${results.length} pass`);
  process.exit(failed ? 1 : 0);
})();
