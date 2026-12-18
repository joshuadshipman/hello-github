#!/usr/bin/env node
'use strict';
/*
 * stripe_link_status_gate.js — WKND-02
 *
 * Proves that what the storefront SELLS and what Stripe will actually TAKE MONEY FOR are the
 * same set. Born 2026-08-18 after a $29 "Buy and download" button sat live on the page for five
 * days pointing at a payment link Stripe had deactivated on 08-13.
 *
 * WHY THIS TALKS TO THE STRIPE API AND NOT TO buy.stripe.com:
 *   Fetching https://buy.stripe.com/<id> is USELESS as a liveness check. Every payment link —
 *   live or dead — returns HTTP 200 and the same 544,327-byte JS shell; all five of our links
 *   returned md5 c944684c1ecae7040cac410849e003a4 on 2026-08-18. The string "resource_missing"
 *   is baked into Stripe's own JS bundle, so grepping the HTML for it reports EVERY link as
 *   broken, and checking for HTTP 200 reports every link as fine. Both are false-signal
 *   generators. Only GET /v1/payment_links tells the truth.
 *
 * Read-only. GET only. It never creates, patches or deactivates anything, and never spends.
 *
 * Checks, in order:
 *   L1  every SKU in stripe_links.json resolves to a payment link that EXISTS in the account
 *   L2  ... whose active flag is true
 *   L3  ... whose price is active and whose unit_amount equals the price_usd we advertise
 *   L4  ... whose product is active
 *   L5  every buy.stripe.com href on public/index.html belongs to a SKU that passed L1-L4
 *   L6  every SKU marked released:true in fulfillment_manifest.json passed L1-L4
 *   L7  every released SKU appears on the page, and no held SKU does
 *
 * Usage:
 *   node stripe_link_status_gate.js              # live check, writes stripe_link_status.json, exit 0/1
 *   node stripe_link_status_gate.js --offline    # skip the API, re-judge from the last snapshot
 *   node stripe_link_status_gate.js --self-test  # prove the judging logic on fixtures, no network
 */

const fs = require('fs');
const os = require('os');
const path = require('path');
const https = require('https');

const HERE = __dirname;
const LINKS_FILE = path.join(HERE, 'stripe_links.json');
const MANIFEST_FILE = path.join(HERE, 'fulfillment_manifest.json');
const PAGE_FILE = path.join(HERE, 'public', 'index.html');
const SNAPSHOT_FILE = path.join(HERE, 'stripe_link_status.json');
const ENV_FILE = path.join(os.homedir(), 'worktrees', '_lanes', 'foreman-claude', 'DHV CORP', '.env');

const OFFLINE = process.argv.includes('--offline');
const SELFTEST = process.argv.includes('--self-test');

function apiKey() {
  const m = /^STRIPE_SECRET_KEY=(.+)$/m.exec(fs.readFileSync(ENV_FILE, 'utf8'));
  if (!m) { console.error('FATAL: STRIPE_SECRET_KEY not found in ' + ENV_FILE); process.exit(2); }
  return m[1].trim();
}

function get(p, k) {
  return new Promise((resolve) => {
    const r = https.request({ host: 'api.stripe.com', path: p, method: 'GET', headers: { Authorization: 'Bearer ' + k } }, (res) => {
      let b = '';
      res.on('data', (d) => { b += d; });
      res.on('end', () => { try { resolve({ code: res.statusCode, body: JSON.parse(b) }); } catch { resolve({ code: res.statusCode, body: {} }); } });
    });
    r.on('error', (e) => resolve({ code: 0, body: {}, err: String(e) }));
    r.end();
  });
}

async function listAllPaymentLinks(k) {
  const out = [];
  let after = null;
  for (;;) {
    const r = await get('/v1/payment_links?limit=100' + (after ? '&starting_after=' + after : ''), k);
    if (r.code !== 200) throw new Error('payment_links list failed: ' + r.code + ' ' + JSON.stringify(r.body).slice(0, 200));
    out.push(...r.body.data);
    if (!r.body.has_more || r.body.data.length === 0) break;
    after = r.body.data[r.body.data.length - 1].id;
  }
  return out;
}

/* Live Stripe state for every SKU in stripe_links.json. Pure I/O; no judging here. */
async function fetchStatus(links) {
  const k = apiKey();
  const all = await listAllPaymentLinks(k);
  const byUrl = new Map(all.map((l) => [l.url, l]));
  const skus = {};
  for (const [sku, v] of Object.entries(links)) {
    const link = byUrl.get(v.url) || null;
    const price = await get('/v1/prices/' + v.price_id, k);
    const product = await get('/v1/products/' + v.product_id, k);
    skus[sku] = {
      url: v.url,
      advertised_usd: v.price_usd,
      link_id: link ? link.id : null,
      link_exists: !!link,
      link_active: link ? link.active === true : false,
      // L8: where Stripe sends the payer AFTER the money moves. A link left on Stripe's default
      // `hosted_confirmation` shows a generic thank-you page and never touches success.html, so
      // /api/fulfill is never called and the buyer receives NOTHING. Verified live 2026-08-19:
      // all 5 links were hosted_confirmation — the delivery code was correct and unreachable.
      after_completion_type: link ? ((link.after_completion || {}).type || null) : null,
      redirect_url: link ? (((link.after_completion || {}).redirect || {}).url || null) : null,
      price_active: price.code === 200 ? price.body.active === true : false,
      price_usd: price.code === 200 ? price.body.unit_amount / 100 : null,
      price_error: price.code === 200 ? null : ((price.body.error || {}).code || ('http_' + price.code)),
      product_active: product.code === 200 ? product.body.active === true : false,
      product_name: product.code === 200 ? product.body.name : null,
      product_error: product.code === 200 ? null : ((product.body.error || {}).code || ('http_' + product.code)),
    };
  }
  return {
    checked_at: new Date().toISOString(),
    account_links_total: all.length,
    account_links_active: all.filter((l) => l.active).length,
    skus,
  };
}

/*
 * L8 — a payable link must also DELIVER. The redirect has to land on our success page AND carry
 * the {CHECKOUT_SESSION_ID} template, because success.html asks Stripe about that session id;
 * a redirect without it produces a success page that cannot name what was bought.
 */
const SUCCESS_URL_PREFIX = 'https://whitelabelstore.vercel.app/success.html';

function isDeliveringRedirect(s) {
  return s.after_completion_type === 'redirect'
    && typeof s.redirect_url === 'string'
    && s.redirect_url.startsWith(SUCCESS_URL_PREFIX)
    && s.redirect_url.includes('{CHECKOUT_SESSION_ID}');
}

/* Every buy.stripe.com URL the storefront actually offers. */
function pageLinks(html) {
  return [...new Set((html.match(/https:\/\/buy\.stripe\.com\/[A-Za-z0-9]+/g) || []))];
}

/*
 * The whole judgement, as a pure function, so --self-test can exercise it on fixtures.
 */
function judge(status, links, manifest, html) {
  const findings = [];
  const onPage = pageLinks(html);
  const urlToSku = new Map(Object.entries(links).map(([sku, v]) => [v.url, sku]));

  /*
   * Pass 1 — payability, recorded but NOT yet reported. A SKU that is deliberately held and
   * off the page is ALLOWED to have a dead link: that is the correct resting state after a
   * purge, and reporting it would leave the gate permanently red, which is how a gate stops
   * being read. Only pass 2 decides whether an unpayable SKU is actually a defect.
   */
  const status_ = {};
  for (const [sku, s] of Object.entries(status.skus)) {
    if (!s.link_exists) status_[sku] = { law: 'L1', why: 'payment link ' + s.url + ' does not exist in the Stripe account' };
    else if (!s.link_active) status_[sku] = { law: 'L2', why: 'Stripe payment link ' + s.link_id + ' is active=false — it cannot take money' };
    else if (!s.price_active) status_[sku] = { law: 'L3', why: 'the Stripe price is not active' + (s.price_error ? ' (' + s.price_error + ')' : '') };
    else if (s.price_usd !== s.advertised_usd) status_[sku] = { law: 'L3', why: 'we advertise $' + s.advertised_usd + ' but Stripe charges $' + s.price_usd };
    else if (!s.product_active) status_[sku] = { law: 'L4', why: 'the Stripe product is not active' + (s.product_error ? ' (' + s.product_error + ')' : '') };
    else if (!isDeliveringRedirect(s)) {
      status_[sku] = {
        law: 'L8',
        why: 'the link takes money but after_completion is "' + (s.after_completion_type || 'unset')
           + '" instead of a redirect to ' + SUCCESS_URL_PREFIX
           + ' — the payer never reaches success.html, /api/fulfill is never called, and they receive NOTHING',
      };
    } else status_[sku] = null;
  }
  const payable = Object.keys(status_).filter((k) => status_[k] === null);

  /* Pass 2a — anything the page actually SELLS must be payable. */
  for (const url of onPage) {
    const sku = urlToSku.get(url);
    if (!sku) { findings.push({ law: 'L5', sku: '(unknown)', detail: 'the page sells ' + url + ', which belongs to no SKU definition' }); continue; }
    const bad = status_[sku];
    if (bad === undefined) { findings.push({ law: 'L5', sku, detail: 'the page sells this SKU but no Stripe status was recorded for it' }); continue; }
    if (bad) findings.push({ law: bad.law, sku, detail: 'DEAD BUY BUTTON — the page sells this SKU but ' + bad.why });
  }

  /* Pass 2b — anything the manifest calls released must be payable, and must be findable. */
  const skusM = (manifest && manifest.skus) || {};
  for (const [sku, m] of Object.entries(skusM)) {
    const listed = onPage.includes((links[sku] || {}).url);
    const bad = status_[sku];
    if (m.released && bad) findings.push({ law: 'L6', sku, detail: 'manifest says released:true but ' + bad.why });
    if (m.released && !listed) findings.push({ law: 'L7', sku, detail: 'released in the manifest but absent from public/index.html — a SKU nobody can find' });
    if (!m.released && listed) findings.push({ law: 'L7', sku, detail: 'held in the manifest but still on public/index.html' });
  }

  return { findings, payable, onPage };
}

/* ---- self-test: fixtures only, no network, no disk writes ---- */
function selfTest() {
  const L = {
    good: { name: 'Good', price_usd: 29, url: 'https://buy.stripe.com/GOOD', product_id: 'prod_g', price_id: 'price_g' },
    dead: { name: 'Dead', price_usd: 39, url: 'https://buy.stripe.com/DEAD', product_id: 'prod_d', price_id: 'price_d' },
  };
  const DELIVERS = { after_completion_type: 'redirect', redirect_url: SUCCESS_URL_PREFIX + '?session_id={CHECKOUT_SESSION_ID}' };
  const ok = { url: L.good.url, advertised_usd: 29, link_id: 'plink_g', link_exists: true, link_active: true, price_active: true, price_usd: 29, product_active: true, ...DELIVERS };
  const dead = { url: L.dead.url, advertised_usd: 39, link_id: 'plink_d', link_exists: true, link_active: false, price_active: true, price_usd: 39, product_active: true, ...DELIVERS };
  const page = (urls) => urls.map((u) => '<a href="' + u + '" class="btn">Buy</a>').join('\n');
  let pass = 0; let fail = 0;
  const t = (name, cond) => { if (cond) { pass++; console.log('  ok   ' + name); } else { fail++; console.log('  FAIL ' + name); } };

  let r = judge({ skus: { good: ok } }, { good: L.good }, { skus: { good: { released: true } } }, page([L.good.url]));
  t('clean catalog produces no findings', r.findings.length === 0 && r.payable.join() === 'good');

  r = judge({ skus: { good: ok, dead } }, L, { skus: { good: { released: true }, dead: { released: true } } }, page([L.good.url, L.dead.url]));
  t('dead link on the page is caught as a dead buy button', r.findings.some((f) => f.law === 'L2' && f.sku === 'dead' && /DEAD BUY BUTTON/.test(f.detail)));
  t('dead link released in manifest is caught by L6', r.findings.some((f) => f.law === 'L6' && f.sku === 'dead'));
  t('dead link is not payable', !r.payable.includes('dead'));

  r = judge({ skus: { good: ok, dead } }, L, { skus: { good: { released: true }, dead: { released: false } } }, page([L.good.url]));
  t('purged + held dead SKU is clean', r.findings.length === 0);

  r = judge({ skus: { good: ok, dead } }, L, { skus: { good: { released: true }, dead: { released: false } } }, page([L.good.url, L.dead.url]));
  t('held SKU still on the page is caught by L7', r.findings.some((f) => f.law === 'L7' && f.sku === 'dead'));

  r = judge({ skus: { good: ok } }, { good: L.good }, { skus: { good: { released: true } } }, page([]));
  t('released SKU missing from the page is caught by L7', r.findings.some((f) => f.law === 'L7'));

  r = judge({ skus: { good: { ...ok, link_exists: false, link_active: false } } }, { good: L.good }, { skus: {} }, page([L.good.url]));
  t('link absent from the account is caught by L1', r.findings.some((f) => f.law === 'L1'));

  r = judge({ skus: { good: { ...ok, price_usd: 19 } } }, { good: L.good }, { skus: {} }, page([L.good.url]));
  t('price mismatch page-vs-Stripe is caught by L3', r.findings.some((f) => f.law === 'L3' && f.detail.includes('$29') && f.detail.includes('$19')));

  r = judge({ skus: { good: { ...ok, product_active: false } } }, { good: L.good }, { skus: {} }, page([L.good.url]));
  t('archived product is caught by L4', r.findings.some((f) => f.law === 'L4'));

  r = judge({ skus: {} }, {}, { skus: {} }, page(['https://buy.stripe.com/ORPHAN']));
  t('orphan link on the page is caught by L5', r.findings.some((f) => f.law === 'L5'));

  // L8 — the 2026-08-19 defect: a perfectly payable link that delivers nothing.
  r = judge({ skus: { good: { ...ok, after_completion_type: 'hosted_confirmation', redirect_url: null } } },
    { good: L.good }, { skus: { good: { released: true } } }, page([L.good.url]));
  t('hosted_confirmation link is caught by L8', r.findings.some((f) => f.law === 'L8' && /receive NOTHING/.test(f.detail)));
  t('hosted_confirmation link is not counted payable', !r.payable.includes('good'));

  r = judge({ skus: { good: { ...ok, redirect_url: 'https://evil.example.com/thanks?session_id={CHECKOUT_SESSION_ID}' } } },
    { good: L.good }, { skus: { good: { released: true } } }, page([L.good.url]));
  t('redirect to a foreign host is caught by L8', r.findings.some((f) => f.law === 'L8'));

  r = judge({ skus: { good: { ...ok, redirect_url: SUCCESS_URL_PREFIX } } },
    { good: L.good }, { skus: { good: { released: true } } }, page([L.good.url]));
  t('redirect without {CHECKOUT_SESSION_ID} is caught by L8', r.findings.some((f) => f.law === 'L8'));

  t('HTML with no buy links yields no page links', pageLinks('<p>nothing here</p>').length === 0);

  console.log('\n' + pass + '/' + (pass + fail) + ' self-test assertions passed.');
  process.exit(fail ? 1 : 0);
}

async function main() {
  if (SELFTEST) return selfTest();

  const links = JSON.parse(fs.readFileSync(LINKS_FILE, 'utf8'));
  const html = fs.readFileSync(PAGE_FILE, 'utf8');
  const manifest = fs.existsSync(MANIFEST_FILE) ? JSON.parse(fs.readFileSync(MANIFEST_FILE, 'utf8')) : { skus: {} };

  let status;
  if (OFFLINE) {
    if (!fs.existsSync(SNAPSHOT_FILE)) { console.error('FATAL: --offline but no ' + path.basename(SNAPSHOT_FILE) + ' on disk. Run once online first.'); process.exit(2); }
    status = JSON.parse(fs.readFileSync(SNAPSHOT_FILE, 'utf8'));
    console.log('=== stripe_link_status_gate (OFFLINE, snapshot ' + status.checked_at + ') ===\n');
  } else {
    status = await fetchStatus(links);
    fs.writeFileSync(SNAPSHOT_FILE, JSON.stringify(status, null, 2) + '\n');
    console.log('=== stripe_link_status_gate — ' + status.checked_at + ' ===');
    console.log('Stripe account: ' + status.account_links_total + ' payment links, ' + status.account_links_active + ' active.\n');
  }

  const { findings, payable, onPage } = judge(status, links, manifest, html);

  console.log('| SKU | link | active | price | product | on page | released |');
  console.log('|---|---|---|---|---|---|---|');
  for (const [sku, s] of Object.entries(status.skus)) {
    const listed = onPage.includes(s.url) ? 'YES' : 'no';
    const rel = (manifest.skus[sku] || {}).released === true ? 'YES' : 'held';
    console.log('| ' + sku + ' | ' + (s.link_id || 'MISSING') + ' | ' + s.link_active + ' | $' + s.price_usd + '/' + s.price_active + ' | ' + s.product_active + ' | ' + listed + ' | ' + rel + ' |');
  }

  console.log('\nPAYABLE AT STRIPE (' + payable.length + '): ' + (payable.join(', ') || 'none'));

  if (!findings.length) { console.log('\nPASS — every button on the page is payable, and every payable released SKU is on the page.'); return; }
  console.log('\nFAIL — ' + findings.length + ' finding(s):');
  for (const f of findings) console.log('  [' + f.law + '] ' + f.sku + ': ' + f.detail);
  process.exit(1);
}

main().catch((e) => { console.error('FATAL: ' + e.message); process.exit(2); });
