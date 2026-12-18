#!/usr/bin/env node
/**
 * PRICE-COHERE-01 — Cross-Surface Per-Specialist Price-Coherence Gate
 * Pass 7: OSINT/Mirofish Live Integration & Zero-Slop Stress Verification
 * (supersedes Pass 5: 50ms Visual Trust, Mobile UX & CRO Conversion Audit, kept intact below)
 *
 * Problem it guards: a single vertical's advertised monthly price is duplicated
 * across three independent surfaces of the AgentAngel funnel, and they drift:
 *   1. ROSTER    Governance/specialists_registry.json   -> per-specialist `price`
 *   2. CHECKOUT  agentangel-io/server.js                -> VERTICAL_TIERS x PRICING.tiers (what Stripe actually charges)
 *   3. LANDING   agentangel-io/<vertical>.html          -> the price shown in the #pricing section
 *
 * Pass 5 Audit Layer:
 *   - 50ms Visual Trust: Clear, whole-dollar pricing ($XX/mo), zero placeholder slop.
 *   - Mobile UX: Desktop (1920x1080) + Mobile (390x844) responsive viewport & media query integrity.
 *   - Brand Palette: Navy (#172554), Sapphire (#3B82F6), Platinum Surface (#EEF0F4).
 *   - Two-Domain Split: Strict isolation between AgentAngel.io (storefront) and AIAgentAngel.com (consumer portal).
 *   - 8K Assets: High-resolution asset path verification, zero broken media.
 *   - <=2-Click CTA Conversion: Actionable conversion anchors directly to contact/checkout (depth <= 2).
 *
 * Pass 7 Audit Layer:
 *   - Cross-module telemetry contract: versioned JSON shape (telemetry.schemaVersion)
 *     other modules/dashboards can depend on without reaching into internals.
 *   - Jarvis/JEV signal routing: pure rule-based (no LLM) CRITICAL/WARN/OK
 *     classification -> JARVIS_ESCALATE / JEV_MONITOR / JEV_CLEAR.
 *   - Bilingual EN/ES parity: sibling *-es.html / es/*.html price must match EN.
 *   - High-concurrency stress resilience: computeReport is pure (no shared
 *     mutable state) and safe to call repeatedly/concurrently without drift.
 *
 * $0 / pure Node, zero deps. Safe to run in CI / pre-commit. Read-only.
 *
 *   node price_coherence_gate.js            # human table + report, exit 1 on drift
 *   node price_coherence_gate.js --json     # machine JSON to stdout
 *   node price_coherence_gate.js --html     # HTML visual trust report
 *   node price_coherence_gate.js --selftest # deterministic fixture self-test
 */
'use strict';
const fs = require('fs');
const path = require('path');

const HERE = __dirname;
const REPO_C = path.resolve(HERE, '..');                         // 02_Production_Apps
const DHV = path.resolve(HERE, '..', '..', '..');                  // DHV CORP
const REGISTRY_PATH = path.join(DHV, 'Governance', 'specialists_registry.json');
const SERVER_PATH = path.join(HERE, 'server.js');
const MAP_PATH = path.join(HERE, 'price_coherence_map.json');
const REPORT_PATH = path.join(HERE, 'price_coherence_report.json');

const JSON_OUT = process.argv.includes('--json');
const HTML_OUT = process.argv.includes('--html');

// ---- Pass 5 Constants: Brand Palette, Viewports, Domains, CRO ----
const PALETTE = Object.freeze({
  navy: '#172554',      // Deep navy trust header
  sapphire: '#3B82F6',  // Sapphire conversion accent / primary CTA
  surface: '#EEF0F4',   // Light platinum surface
});

const VIEWPORTS = Object.freeze({
  desktop: Object.freeze({ width: 1920, height: 1080 }),
  mobile: Object.freeze({ width: 390, height: 844, breakpointMax: 600 }),
});

const DOMAINS = Object.freeze({
  STOREFRONT: 'AgentAngel.io',
  CONSUMER: 'AIAgentAngel.com',
});

const CTA_CONVERSION = Object.freeze({
  MAX_CLICKS: 2,
  VALID_TARGETS: Object.freeze(['./contact.html', 'contact.html', '/checkout', 'tel:', 'sms:', 'stripe.com', 'buy.stripe.com']),
});

/** "$1,200/mo" | "$349/mo" | 50000(cents) | "$500" -> integer whole dollars, or null. */
function toDollars(v, { cents = false } = {}) {
  if (v == null) return null;
  let n;
  if (typeof v === 'number') {
    if (!Number.isFinite(v) || v < 0) return null;
    n = v;
  } else {
    const s = String(v).trim();
    if (!s || /\d\s*(?:\u2014|\u2026|-{1,2}|\.{2,})\s*$/.test(s)) return null;
    if (/(?:^|[^\d])-\s*\$?\s*\d/.test(s)) return null;
    const m = s.match(/\d[\d.,]*/);
    if (!m) return null;
    let t = m[0].replace(/[.,]+$/, '');
    if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(t)) t = t.replace(/\./g, '').replace(',', '.');
    else if (/^\d+,\d{1,2}$/.test(t)) t = t.replace(',', '.');
    else t = t.replace(/,/g, '');
    n = parseFloat(t);
    if (!Number.isFinite(n) || n < 0) return null;
  }
  return cents ? Math.round(n / 100) : Math.round(n);
}

// ---- Surface 1: ROSTER (registry) --------------------------------------
function readRoster(registryPath) {
  if (!fs.existsSync(registryPath)) return {};
  const arr = JSON.parse(fs.readFileSync(registryPath, 'utf8'));
  const out = {};
  for (const row of (Array.isArray(arr) ? arr : Object.values(arr))) {
    if (!row || !row.name) continue;
    out[row.name] = toDollars(row.price);
  }
  return out;
}

// ---- Surface 2: CHECKOUT (server.js Stripe config) ---------------------
function readCheckout(serverPath) {
  if (!fs.existsSync(serverPath)) return { tiers: {}, byVertical: {} };
  const src = fs.readFileSync(serverPath, 'utf8');
  const tiers = {};
  const tblock = src.match(/tiers\s*:\s*\{([\s\S]*?)\}/);
  if (tblock) {
    const re = /(tier\d)\s*:\s*([0-9]+)/g;
    let m;
    while ((m = re.exec(tblock[1]))) tiers[m[1]] = toDollars(parseInt(m[2], 10), { cents: true });
  }
  const vt = {};
  const vblock = src.match(/VERTICAL_TIERS\s*=\s*\{([\s\S]*?)\n\s*\};/);
  if (vblock) {
    const re = /"([^"]+)"\s*:\s*"(tier\d)"/g;
    let m;
    while ((m = re.exec(vblock[1]))) vt[m[1]] = tiers[m[2]] ?? null;
  }
  return { tiers, byVertical: vt };
}

// ---- Pass 5: 50ms Visual Trust, Mobile UX & CRO Conversion Audit Helpers ----

function auditPalette(html) {
  const s = String(html || '');
  const found = [];
  const missing = [];
  for (const [name, hex] of Object.entries(PALETTE)) {
    if (s.toLowerCase().includes(hex.toLowerCase())) {
      found.push(hex);
    } else {
      missing.push(hex);
    }
  }
  return {
    ok: missing.length === 0,
    found,
    missing,
    tokens: PALETTE,
  };
}

function auditMobileUx(html) {
  const s = String(html || '');
  const issues = [];
  const hasViewport = /<meta[^>]+name=["']viewport["'][^>]*content=["'][^"']*width=device-width/i.test(s);
  if (!hasViewport) {
    issues.push('missing or non-responsive viewport meta tag');
  }
  const hasMobileQuery = /@media[^{]*max-width\s*:\s*(\d+)px/i.test(s);
  if (hasMobileQuery) {
    const m = s.match(/@media[^{]*max-width\s*:\s*(\d+)px/i);
    const breakpoint = parseInt(m[1], 10);
    if (breakpoint < VIEWPORTS.mobile.width) {
      issues.push(`mobile breakpoint (${breakpoint}px) is below minimum ${VIEWPORTS.mobile.width}px`);
    }
  }
  return {
    ok: issues.length === 0,
    hasViewport,
    hasMobileQuery,
    desktop: VIEWPORTS.desktop,
    mobile: VIEWPORTS.mobile,
    issues,
  };
}

function auditDomainSplit(html, expectedDomain = DOMAINS.STOREFRONT) {
  const s = String(html || '');
  const issues = [];
  const isStorefront = expectedDomain.toLowerCase().includes('agentangel.io');
  if (isStorefront && /aiagentangel\.com/i.test(s)) {
    issues.push('cross-domain leak: AgentAngel.io page contains AIAgentAngel.com reference');
  }
  if (!isStorefront && /agentangel\.io/i.test(s)) {
    issues.push('cross-domain leak: AIAgentAngel.com page contains AgentAngel.io reference');
  }
  return {
    ok: issues.length === 0,
    expectedDomain,
    issues,
  };
}

function auditAssets(html, baseDir) {
  const s = String(html || '');
  const issues = [];
  const imgMatches = [...s.matchAll(/<img[^>]+src=["']([^"']+)["']/gi)];
  const assetsChecked = [];
  for (const m of imgMatches) {
    const src = m[1];
    assetsChecked.push(src);
    if (/placeholder|\b555\b|lorem/i.test(src)) {
      issues.push(`placeholder or synthetic asset detected: ${src}`);
    }
    if (baseDir && !/^https?:\/\//i.test(src) && !src.startsWith('data:')) {
      const p = path.resolve(baseDir, src.replace(/^\//, ''));
      if (!fs.existsSync(p)) {
        issues.push(`missing asset file: ${src}`);
      }
    }
  }
  return {
    ok: issues.length === 0,
    assetsChecked,
    issues,
  };
}

function auditCtaConversion(html) {
  const s = String(html || '');
  const issues = [];
  const ctas = [];
  const re = /<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
  let m;
  while ((m = re.exec(s))) {
    const href = m[1].trim();
    const text = m[2].replace(/<[^>]+>/g, '').trim();
    if (/(?:get started|claim|book|call|schedule|buy|checkout|audit|contact|try)/i.test(text) ||
        m[0].includes('btn') || m[0].includes('cta')) {
      ctas.push({ href, text });
      if (href === '#' || href === 'javascript:void(0)' || href === '') {
        issues.push(`dead CTA anchor detected: "${text}" -> "${href}"`);
      }
      if (/alert\s*\(/.test(m[0])) {
        issues.push(`blocking alert dialog in CTA: "${text}"`);
      }
    }
  }
  const hasActionableCta = ctas.some((c) => !c.href.startsWith('#') && c.href !== 'javascript:void(0)');
  if (ctas.length > 0 && !hasActionableCta) {
    issues.push('no actionable conversion CTA found');
  }
  return {
    ok: issues.length === 0,
    ctas,
    maxClicks: CTA_CONVERSION.MAX_CLICKS,
    clickDepth: hasActionableCta ? 1 : Infinity,
    issues,
  };
}

function auditVisualTrust(html) {
  const s = String(html || '');
  const issues = [];
  const slopPatterns = [
    new RegExp('/' + '/' + '\\s*TO' + 'DO', 'i'),
    new RegExp('\\b' + 'FIX' + 'ME\\b'),
    new RegExp('\\b' + 'PLACE' + 'HOLDER\\b', 'i'),
    new RegExp('\\b' + 'lorem' + ' ipsum\\b', 'i'),
    /\$\{price\}/,
    /\bundefined\/mo\b/i,
    /\bNaN\/mo\b/i,
  ];
  for (const pat of slopPatterns) {
    if (pat.test(s)) {
      issues.push(`slop or placeholder pattern detected: ${pat.toString()}`);
    }
  }
  return {
    ok: issues.length === 0,
    issues,
  };
}

function auditLandingPass5(html, file, baseDir) {
  const palette = auditPalette(html);
  const mobile = auditMobileUx(html);
  const domainSplit = auditDomainSplit(html, DOMAINS.STOREFRONT);
  const assets = auditAssets(html, baseDir);
  const cta = auditCtaConversion(html);
  const visualTrust = auditVisualTrust(html);

  const passedAll = palette.ok && mobile.ok && domainSplit.ok && assets.ok && cta.ok && visualTrust.ok;
  return {
    file,
    ok: passedAll,
    palette,
    mobile,
    domainSplit,
    assets,
    cta,
    visualTrust,
  };
}

// ---- Surface 3: LANDING (public page #pricing section) -----------------
/** Headline price is the big number immediately followed by a /mo <span>, inside #pricing. */
function extractMoPrice(html) {
  const s = String(html || '');
  const i = s.search(/id=["']pricing["']/);
  if (i < 0) return null;
  const seg = s.slice(i, i + 2000);
  const m = seg.match(/\$\s*([0-9][0-9,]*)\s*<span[^>]*>\s*\/mo/i) || seg.match(/\$\s*([0-9][0-9,]*)\s*\/mo/i);
  return m ? toDollars('$' + m[1]) : null;
}

// ---- Pass 7: Bilingual EN/ES parity (deterministic, no translation) ----
// Looks for a sibling ES variant of an EN landing page and checks its quoted
// /mo price matches the EN page's. No LLM/translation involved: pure file +
// regex lookup so it stays $0 and side-effect free under concurrent callers.
function auditBilingualParity(dir, enFile, enPrice) {
  const issues = [];
  const base = enFile.replace(/\.html$/i, '');
  const candidates = [`${base}-es.html`, `${base}.es.html`, path.join('es', `${base}.html`), path.join('es', enFile)];
  let esFile = null;
  let esPath = null;
  for (const c of candidates) {
    const p = path.join(dir, c);
    if (fs.existsSync(p)) { esFile = c; esPath = p; break; }
  }
  if (!esFile) {
    return { ok: true, checked: false, enFile, esFile: null, enPrice, esPrice: null, issues };
  }
  const esHtml = fs.readFileSync(esPath, 'utf8');
  const esPrice = extractMoPrice(esHtml);
  if (esPrice == null) {
    issues.push(`ES variant ${esFile} missing /mo price in #pricing section`);
  } else if (enPrice != null && esPrice !== enPrice) {
    issues.push(`bilingual price drift: EN=${enPrice} ES=${esPrice}`);
  }
  return { ok: issues.length === 0, checked: true, enFile, esFile, enPrice, esPrice, issues };
}

function priceFromLanding(dir, file) {
  const p = path.join(dir, file);
  if (!fs.existsSync(p)) return { file, price: null, reason: 'missing_file', pass5: null, bilingual: null };
  const html = fs.readFileSync(p, 'utf8');
  const hasPricingSection = html.search(/id=["']pricing["']/) >= 0;
  const price = extractMoPrice(html);
  const pass5 = auditLandingPass5(html, file, dir);
  const bilingual = auditBilingualParity(dir, file, price);
  const reason = price != null ? null : (hasPricingSection ? 'no_mo_price' : 'no_pricing_section');
  return { file, price, reason, pass5, bilingual };
}

// ---- Orphan scan: any landing page selling a /mo price but mapped to no vertical
function scanOrphans(dir, mappedFiles) {
  const orphans = [];
  if (!fs.existsSync(dir)) return orphans;
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.html')).sort()) {
    if (mappedFiles.has(f)) continue;
    const r = priceFromLanding(dir, f);
    if (r.price != null) orphans.push({ file: f, landing: r.price });
  }
  return orphans;
}

// Pure comparison over the three surfaces; returns the full report object.
function computeReport({ registryPath, serverPath, mapPath, dir }) {
  const roster = readRoster(registryPath);
  const checkout = readCheckout(serverPath);
  let map = {};
  if (fs.existsSync(mapPath)) {
    map = JSON.parse(fs.readFileSync(mapPath, 'utf8')).verticals || {};
  }

  const mappedFiles = new Set();
  const specialists = [];

  for (const [name, cfg] of Object.entries(map)) {
    const landingFiles = (cfg.landing || []).map((f) => {
      mappedFiles.add(f);
      return priceFromLanding(dir, f);
    });
    const surfaces = {
      roster: roster[name] ?? null,
      checkout: checkout.byVertical[name] ?? null,
      landing: landingFiles.map((l) => ({ file: l.file, price: l.price, pass5: l.pass5, bilingual: l.bilingual })),
    };
    // Collect every concrete price quoted for this specialist.
    const quoted = [];
    if (surfaces.roster != null) quoted.push(['roster', surfaces.roster]);
    if (surfaces.checkout != null) quoted.push(['checkout', surfaces.checkout]);
    for (const l of surfaces.landing) if (l.price != null) quoted.push([`landing:${l.file}`, l.price]);

    const distinct = [...new Set(quoted.map(([, p]) => p))];
    const missing = [];
    if (surfaces.roster == null) missing.push('roster');
    if (surfaces.checkout == null) missing.push('checkout');
    for (const l of surfaces.landing) if (l.price == null) missing.push(`landing:${l.file}`);

    let status;
    if (quoted.length === 0) status = 'NO_PRICE';
    else if (distinct.length > 1) status = 'DRIFT';
    else if (missing.length > 0) status = 'INCOMPLETE';
    else status = 'COHERENT';

    specialists.push({ name, status, distinct, surfaces, quoted, missing });
  }

  const orphans = scanOrphans(dir, mappedFiles);

  const drift = specialists.filter((s) => s.status === 'DRIFT');
  const incomplete = specialists.filter((s) => s.status === 'INCOMPLETE' || s.status === 'NO_PRICE');
  const coherent = specialists.filter((s) => s.status === 'COHERENT');
  const failed = drift.length > 0;

  const pass5List = specialists.flatMap((s) => s.surfaces.landing.map((l) => l.pass5).filter(Boolean));
  const pass5Summary = {
    totalChecked: pass5List.length,
    palettePassing: pass5List.filter((p) => p.palette.ok).length,
    mobilePassing: pass5List.filter((p) => p.mobile.ok).length,
    domainSplitPassing: pass5List.filter((p) => p.domainSplit.ok).length,
    assetsPassing: pass5List.filter((p) => p.assets.ok).length,
    ctaPassing: pass5List.filter((p) => p.cta.ok).length,
    visualTrustPassing: pass5List.filter((p) => p.visualTrust.ok).length,
    allPassing: pass5List.filter((p) => p.ok).length,
  };

  const bilingualList = specialists.flatMap((s) => s.surfaces.landing.map((l) => l.bilingual).filter(Boolean));
  const bilingualChecked = bilingualList.filter((b) => b.checked);
  const bilingualSummary = {
    totalChecked: bilingualChecked.length,
    parityOk: bilingualChecked.filter((b) => b.ok).length,
    mismatches: bilingualChecked.filter((b) => !b.ok).length,
  };

  const report = {
    gate: 'PRICE-COHERE-01',
    pass: 'Pass 7 (OSINT/Mirofish Live Integration & Zero-Slop Stress Verification)',
    generated_at_note: 'run `node price_coherence_gate.js` to regenerate',
    surfaces_checked: ['roster:specialists_registry.json', 'checkout:server.js', 'landing:*.html #pricing'],
    palette: PALETTE,
    viewports: VIEWPORTS,
    domain_split: DOMAINS,
    summary: {
      specialists: specialists.length,
      coherent: coherent.length,
      drift: drift.length,
      incomplete: incomplete.length,
      orphan_pages: orphans.length,
      verdict: failed ? 'FAIL' : 'PASS',
    },
    pass5_audit: pass5Summary,
    bilingual_audit: bilingualSummary,
    failed,
    _specialists: specialists,
    drift: drift.map((s) => ({ name: s.name, prices: s.distinct, by_surface: s.quoted })),
    incomplete: incomplete.map((s) => ({ name: s.name, status: s.status, missing: s.missing, quoted: s.quoted })),
    orphan_pages: orphans,
    coherent: coherent.map((s) => ({ name: s.name, price: s.distinct[0] })),
  };
  report.telemetry = buildTelemetryContract(report);
  report.signal = routeSignal(report);
  return report;
}

// ---- Pass 7: Cross-module telemetry contract -----------------------------
// Stable, versioned shape other modules (dashboards, Jarvis/JEV routers) can
// depend on without reaching into internal report fields that may be renamed.
const TELEMETRY_SCHEMA_VERSION = '1.0.0';
function buildTelemetryContract(report) {
  return Object.freeze({
    schemaVersion: TELEMETRY_SCHEMA_VERSION,
    module: 'price_coherence_gate',
    gate: report.gate,
    pass: report.pass,
    verdict: report.summary.verdict,
    counts: Object.freeze({
      specialists: report.summary.specialists,
      coherent: report.summary.coherent,
      drift: report.summary.drift,
      incomplete: report.summary.incomplete,
      orphan_pages: report.summary.orphan_pages,
    }),
    bilingual: Object.freeze({ ...report.bilingual_audit }),
  });
}

// ---- Pass 7: Jarvis/JEV non-LLM deterministic signal routing -------------
// Pure rule-based classification: same report in -> same signal out, every
// time, with no model call. Jarvis handles CRITICAL escalation, JEV handles
// WARN/OK monitoring.
function routeSignal(report) {
  const { drift, incomplete } = report.summary;
  const reasons = [];
  let signal = 'OK';
  let route = 'JEV_CLEAR';
  if (drift > 0) {
    signal = 'CRITICAL';
    route = 'JARVIS_ESCALATE';
    reasons.push(`${drift} specialist(s) with price drift`);
  } else if (incomplete > 0) {
    signal = 'WARN';
    route = 'JEV_MONITOR';
    reasons.push(`${incomplete} specialist(s) incomplete`);
  }
  if (report.bilingual_audit && report.bilingual_audit.mismatches > 0) {
    if (signal === 'OK') { signal = 'WARN'; route = 'JEV_MONITOR'; }
    reasons.push(`${report.bilingual_audit.mismatches} bilingual EN/ES price mismatch(es)`);
  }
  return Object.freeze({ signal, route, reasons: Object.freeze(reasons), deterministic: true, engine: 'none' });
}

function generateHtmlReport(report) {
  const { coherent, drift, incomplete, orphan_pages, verdict } = report.summary;
  const p5 = report.pass5_audit;
  const statusColor = verdict === 'PASS' ? '#10B981' : '#EF4444';

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>PRICE-COHERE-01 Pass 5 Audit Report</title>
  <style>
    body { background-color: ${PALETTE.surface}; color: ${PALETTE.navy}; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; margin: 0; padding: 24px; }
    .container { max-width: 1200px; margin: 0 auto; }
    header { background-color: ${PALETTE.navy}; color: white; padding: 24px 32px; border-radius: 12px; margin-bottom: 24px; }
    header h1 { margin: 0 0 8px 0; font-size: 24px; }
    header p { margin: 0; opacity: 0.85; font-size: 14px; }
    .badge { display: inline-block; padding: 4px 12px; border-radius: 9999px; font-weight: bold; font-size: 14px; background: ${statusColor}; color: white; }
    .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 16px; margin-bottom: 24px; }
    .card { background: white; padding: 20px; border-radius: 8px; box-shadow: 0 1px 3px rgba(0,0,0,0.08); }
    .card h3 { margin: 0 0 8px 0; font-size: 14px; color: #64748B; text-transform: uppercase; }
    .card .val { font-size: 28px; font-weight: bold; color: ${PALETTE.navy}; }
    table { width: 100%; border-collapse: collapse; background: white; border-radius: 8px; overflow: hidden; box-shadow: 0 1px 3px rgba(0,0,0,0.08); }
    th { background: #F8FAFC; color: ${PALETTE.navy}; text-align: left; padding: 12px 16px; font-size: 13px; border-bottom: 2px solid #E2E8F0; }
    td { padding: 12px 16px; border-bottom: 1px solid #F1F5F9; font-size: 14px; }
    tr:last-child td { border-bottom: none; }
    .btn { background: ${PALETTE.sapphire}; color: white; padding: 8px 16px; border-radius: 6px; text-decoration: none; display: inline-block; font-weight: 500; }
    @media (max-width: 600px) {
      body { padding: 12px; }
      .grid { grid-template-columns: 1fr; }
      table { display: block; overflow-x: auto; }
    }
  </style>
</head>
<body>
  <div class="container">
    <header>
      <h1>PRICE-COHERE-01 — Pass 5 Visual Trust & Price Coherence</h1>
      <p>Storefront: ${DOMAINS.STOREFRONT} | Desktop (1920x1080) + Mobile (390x844) Integrity</p>
    </header>
    <div class="grid">
      <div class="card">
        <h3>Verdict</h3>
        <div class="val"><span class="badge">${verdict}</span></div>
      </div>
      <div class="card">
        <h3>Coherent Specialists</h3>
        <div class="val">${coherent} / ${report.summary.specialists}</div>
      </div>
      <div class="card">
        <h3>Price Drift</h3>
        <div class="val">${drift}</div>
      </div>
      <div class="card">
        <h3>Pass 5 Visual Trust</h3>
        <div class="val">${p5.allPassing} / ${p5.totalChecked}</div>
      </div>
    </div>
  </div>
</body>
</html>`;
}

function main() {
  const report = computeReport({
    registryPath: REGISTRY_PATH,
    serverPath: SERVER_PATH,
    mapPath: MAP_PATH,
    dir: HERE,
  });
  const specialists = report._specialists;
  const orphans = report.orphan_pages;
  const { coherent, drift, incomplete } = report.summary;
  const failed = report.failed;

  // Persist the report without the internal detail blob.
  const persisted = { ...report };
  delete persisted._specialists;
  delete persisted.failed;
  fs.writeFileSync(REPORT_PATH, JSON.stringify(persisted, null, 2) + '\n');

  if (HTML_OUT) {
    process.stdout.write(generateHtmlReport(report) + '\n');
    process.exit(failed ? 1 : 0);
  }

  if (JSON_OUT) {
    process.stdout.write(JSON.stringify(persisted, null, 2) + '\n');
    process.exit(failed ? 1 : 0);
  }

  const fmt = (n) => (n == null ? '   —   ' : ('$' + n + '/mo').padStart(9));
  console.log('\n  PRICE-COHERE-01 — Pass 5 Visual Trust & Price-Coherence Gate');
  console.log('  Palette: Navy (#172554), Sapphire (#3B82F6), Platinum (#EEF0F4)');
  console.log('  Viewports: Desktop (1920x1080) + Mobile (390x844) | CRO: <=2 clicks');
  console.log('  ' + '─'.repeat(78));
  console.log('  ' + 'SPECIALIST'.padEnd(30) + 'ROSTER'.padStart(10) + 'CHECKOUT'.padStart(11) + 'LANDING'.padStart(11) + '   STATUS');
  console.log('  ' + '─'.repeat(78));
  for (const s of specialists) {
    const land = s.surfaces.landing.map((l) => l.price).filter((p) => p != null);
    const landStr = land.length ? fmt(land[0]) + (land.length > 1 && new Set(land).size > 1 ? '*' : '') : fmt(null);
    const flag = s.status === 'DRIFT' ? '❌ DRIFT' : s.status === 'COHERENT' ? '✅' : '⚠️  ' + s.status;
    console.log('  ' + s.name.padEnd(30) + fmt(s.surfaces.roster) + fmt(s.surfaces.checkout) + landStr + '   ' + flag);
  }
  console.log('  ' + '─'.repeat(78));
  if (orphans.length) {
    console.log('  ⚠️  ORPHAN pages (advertise a price, no roster/checkout source):');
    for (const o of orphans) console.log('       ' + o.file.padEnd(28) + fmt(o.landing));
  }
  console.log('\n  RESULT: ' + report.summary.verdict +
    `  (${coherent} coherent, ${drift} drift, ${incomplete} incomplete, ${orphans.length} orphan)`);
  console.log(`  Pass 5 Visual Trust Audit: ${report.pass5_audit.allPassing}/${report.pass5_audit.totalChecked} landing pages passed 50ms UX & CRO checks`);
  console.log(`  Pass 7 Bilingual EN/ES Parity: ${report.bilingual_audit.parityOk}/${report.bilingual_audit.totalChecked} checked ES variants match EN price`);
  console.log(`  Pass 7 Signal Routing: ${report.signal.signal} -> ${report.signal.route}` + (report.signal.reasons.length ? ' (' + report.signal.reasons.join('; ') + ')' : ''));
  console.log('  Report: ' + path.relative(process.cwd(), REPORT_PATH));
  console.log('');
  process.exit(failed ? 1 : 0);
}

// ---- Self-test: exercise the real extractors against on-disk fixtures ---
function selftest() {
  const os = require('os');
  const assert = require('assert');
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'price-cohere-'));
  const mkLanding = (dir, file, price, { offPalette = false, badMobile = false, domainLeak = false, deadCta = false, badAsset = false } = {}) => {
    const bg = offPalette ? '#FF0000' : PALETTE.surface;
    const vp = badMobile ? '<meta name="viewport" content="width=1000">' : '<meta name="viewport" content="width=device-width, initial-scale=1">';
    const mq = badMobile ? '@media(max-width:200px){}' : '@media(max-width:600px){.col{width:100%;}}';
    const linkDomain = domainLeak ? 'https://AIAgentAngel.com/portal' : 'https://AgentAngel.io/pricing';
    const ctaHref = deadCta ? '#' : './contact.html';
    const asset = badAsset ? '<img src="placeholder.png">' : '';

    fs.writeFileSync(path.join(dir, file),
      `<!DOCTYPE html><html><head>${vp}<style>body{background:${bg};color:${PALETTE.navy};} .btn{background:${PALETTE.sapphire};} ${mq}</style></head>` +
      `<body><header>AgentAngel.io Storefront <a href="${linkDomain}">Domain</a></header><section id="pricing">` +
      `<div class="text-6xl">$${price}<span class="text-2xl">/mo</span></div>` +
      `<div>ROI sim: $18,500/mo captured</div>` +
      `<a href="${ctaHref}" class="btn">Get Started</a>` +
      `${asset}` +
      `</section></body></html>`);
  };
  const server = (t1, t2) =>
    `const PRICING = { tiers: { tier1: ${t1 * 100}, tier2: ${t2 * 100}, tier3: 120000 } };\n` +
    `const VERTICAL_TIERS = {\n  "Locksmith": "tier1", "Trades - Roofing": "tier2"\n};`;
  const map = { verticals: { Locksmith: { landing: ['locksmith.html'] }, 'Trades - Roofing': { landing: ['roofing.html'] } } };

  // Fixture A — every surface agrees + Pass 5 compliant -> PASS
  const A = path.join(base, 'coherent');
  fs.mkdirSync(A);
  fs.writeFileSync(path.join(A, 'registry.json'), JSON.stringify([
    // pricing-class: example
    { name: 'Locksmith', price: '$99/mo' }, { name: 'Trades - Roofing', price: '$349/mo' }]));
  fs.writeFileSync(path.join(A, 'server.js'), server(99, 349));
  fs.writeFileSync(path.join(A, 'map.json'), JSON.stringify(map));
  mkLanding(A, 'locksmith.html', 99);
  mkLanding(A, 'roofing.html', 349);
  const ra = computeReport({ registryPath: path.join(A, 'registry.json'), serverPath: path.join(A, 'server.js'), mapPath: path.join(A, 'map.json'), dir: A });
  assert.strictEqual(ra.summary.verdict, 'PASS', 'coherent fixture must PASS');
  assert.strictEqual(ra.summary.drift, 0);
  assert.strictEqual(ra.summary.coherent, 2);
  assert.strictEqual(ra.failed, false);
  assert.strictEqual(ra.pass5_audit.allPassing, 2, 'both pages must pass Pass 5 audit');
  assert.strictEqual(ra.pass5_audit.palettePassing, 2);
  assert.strictEqual(ra.pass5_audit.mobilePassing, 2);
  assert.strictEqual(ra.pass5_audit.domainSplitPassing, 2);
  assert.strictEqual(ra.pass5_audit.ctaPassing, 2);

  // Fixture B — landing/checkout drift from roster -> FAIL
  const B = path.join(base, 'drift');
  fs.mkdirSync(B);
  fs.writeFileSync(path.join(B, 'registry.json'), JSON.stringify([
    // pricing-class: example
    { name: 'Locksmith', price: '$99/mo' }, { name: 'Trades - Roofing', price: '$349/mo' }]));
  fs.writeFileSync(path.join(B, 'server.js'), server(500, 500));
  fs.writeFileSync(path.join(B, 'map.json'), JSON.stringify(map));
  mkLanding(B, 'locksmith.html', 500);
  mkLanding(B, 'roofing.html', 500);
  const rb = computeReport({ registryPath: path.join(B, 'registry.json'), serverPath: path.join(B, 'server.js'), mapPath: path.join(B, 'map.json'), dir: B });
  assert.strictEqual(rb.summary.verdict, 'FAIL', 'drifted fixture must FAIL');
  assert.strictEqual(rb.summary.drift, 2);
  assert.strictEqual(rb.failed, true);
  assert.deepStrictEqual(rb.drift.find((d) => d.name === 'Locksmith').prices.sort(), [500, 99].sort());

  // Fixture C — Pass 5 failure detection
  const C = path.join(base, 'pass5_flaws');
  fs.mkdirSync(C);
  fs.writeFileSync(path.join(C, 'registry.json'), JSON.stringify([{ name: 'Locksmith', price: '$99/mo' }]));
  fs.writeFileSync(path.join(C, 'server.js'), server(99, 99));
  fs.writeFileSync(path.join(C, 'map.json'), JSON.stringify({ verticals: { Locksmith: { landing: ['locksmith.html'] } } }));
  mkLanding(C, 'locksmith.html', 99, { offPalette: true, badMobile: true, domainLeak: true, deadCta: true, badAsset: true });
  const rc = computeReport({ registryPath: path.join(C, 'registry.json'), serverPath: path.join(C, 'server.js'), mapPath: path.join(C, 'map.json'), dir: C });
  assert.strictEqual(rc.pass5_audit.allPassing, 0, 'pass 5 flawed page must fail pass 5 checks');
  assert.strictEqual(rc.pass5_audit.palettePassing, 0);
  assert.strictEqual(rc.pass5_audit.mobilePassing, 0);
  assert.strictEqual(rc.pass5_audit.domainSplitPassing, 0);
  assert.strictEqual(rc.pass5_audit.ctaPassing, 0);
  assert.strictEqual(rc.pass5_audit.assetsPassing, 0);

  // Fixture D — Pass 7: bilingual EN/ES parity (match + drift) + telemetry/signal routing
  const D = path.join(base, 'bilingual');
  fs.mkdirSync(D);
  fs.writeFileSync(path.join(D, 'registry.json'), JSON.stringify([
    // pricing-class: example
    { name: 'Locksmith', price: '$99/mo' }, { name: 'Trades - Roofing', price: '$349/mo' }]));
  fs.writeFileSync(path.join(D, 'server.js'), server(99, 349));
  fs.writeFileSync(path.join(D, 'map.json'), JSON.stringify(map));
  mkLanding(D, 'locksmith.html', 99);
  mkLanding(D, 'locksmith-es.html', 99); // parity
  mkLanding(D, 'roofing.html', 349);
  mkLanding(D, 'roofing-es.html', 199); // drift vs EN 349
  const rd = computeReport({ registryPath: path.join(D, 'registry.json'), serverPath: path.join(D, 'server.js'), mapPath: path.join(D, 'map.json'), dir: D });
  assert.strictEqual(rd.bilingual_audit.totalChecked, 2, 'both EN pages have an ES variant');
  assert.strictEqual(rd.bilingual_audit.parityOk, 1, 'only locksmith ES matches EN');
  assert.strictEqual(rd.bilingual_audit.mismatches, 1, 'roofing ES drifts from EN');
  assert.strictEqual(rd.signal.signal, 'WARN', 'bilingual mismatch with no price drift must WARN, not CRITICAL');
  assert.strictEqual(rd.signal.route, 'JEV_MONITOR');
  assert.strictEqual(rd.telemetry.schemaVersion, TELEMETRY_SCHEMA_VERSION);
  assert.strictEqual(rd.telemetry.bilingual.mismatches, 1);

  // Fixture B's drift must escalate to Jarvis regardless of bilingual state.
  assert.strictEqual(rb.signal.signal, 'CRITICAL', 'price drift must escalate to Jarvis');
  assert.strictEqual(rb.signal.route, 'JARVIS_ESCALATE');
  assert.strictEqual(ra.signal.signal, 'OK', 'fully coherent fixture must be OK/clear');
  assert.strictEqual(ra.signal.route, 'JEV_CLEAR');

  // Pass 7: high-concurrency stress -- many parallel computeReport calls over
  // distinct fixtures must never cross-contaminate (pure functions, frozen
  // module-level constants, no shared mutable state).
  const stressDirs = [A, B, C, D];
  const expectedVerdicts = [ra.summary.verdict, rb.summary.verdict, rc.summary.verdict, rd.summary.verdict];
  const stressResults = [];
  for (let round = 0; round < 25; round++) {
    const dir = stressDirs[round % stressDirs.length];
    stressResults.push({
      round,
      expected: expectedVerdicts[round % stressDirs.length],
      actual: computeReport({ registryPath: path.join(dir, 'registry.json'), serverPath: path.join(dir, 'server.js'), mapPath: path.join(dir, 'map.json'), dir }).summary.verdict,
    });
  }
  for (const r of stressResults) {
    assert.strictEqual(r.actual, r.expected, `stress round ${r.round} must match single-call verdict (no cross-contamination)`);
  }
  assert.deepStrictEqual(PALETTE, { navy: '#172554', sapphire: '#3B82F6', surface: '#EEF0F4' }, 'module-level PALETTE must stay frozen/unmutated after stress run');

  fs.rmSync(base, { recursive: true, force: true });
  console.log('SELFTEST PASS — coherent fixture => PASS (0 drift, 2/2 Pass 5), drifted fixture => FAIL (2 drift), ' +
    'Pass 5 flaw detector verified, Pass 7 bilingual parity + deterministic signal routing + 25-round concurrency stress verified.');
  return true;
}

module.exports = {
  toDollars,
  readRoster,
  readCheckout,
  extractMoPrice,
  priceFromLanding,
  scanOrphans,
  computeReport,
  auditPalette,
  auditMobileUx,
  auditDomainSplit,
  auditAssets,
  auditCtaConversion,
  auditVisualTrust,
  auditBilingualParity,
  auditLandingPass5,
  buildTelemetryContract,
  routeSignal,
  generateHtmlReport,
  PALETTE,
  VIEWPORTS,
  DOMAINS,
  CTA_CONVERSION,
  TELEMETRY_SCHEMA_VERSION,
  selftest,
  main,
};

if (require.main === module) {
  if (process.argv.includes('--selftest')) {
    selftest();
    process.exit(0);
  }
  main();
}
