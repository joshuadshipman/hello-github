#!/usr/bin/env node
/**
 * AA-003 / AA-STANDARDS-MOBILE-VIEWPORT-01
 * Mobile Viewport Above-The-Fold QA gate for agentangel-io landing pages at <= 390px.
 *
 * Real headless Chrome (local puppeteer, $0). Measures the live DOM, not a heuristic.
 *
 * ADVERSARIAL FAILURE VECTORS ENFORCED (all three must pass):
 *   V1 HORIZONTAL OVERFLOW  - documentElement.scrollWidth > viewport width, or any visible
 *                             element whose border box extends past the right edge. This is the
 *                             defect that produces the side-scroll / letterboxed page on a 390px
 *                             iPhone and it is invisible to desktop QA.
 *   V2 ABOVE-THE-FOLD BREACH- the primary CTA (or, absent one, the hero block) does not fit
 *                             inside the first 100vh. Content that pushes the CTA below the fold
 *                             is the CRO defect AA-003 is written against.
 *   V3 VISUAL COLLISION     - two non-nested, not-deliberately-layered visible elements whose
 *                             border boxes intersect by more than COLLISION_TOL px in BOTH axes.
 *                             This catches text-over-text and button-over-text stacking failures
 *                             that only appear once flex/grid reflows under 390px.
 *
 * Usage:  node mobile_viewport_qa.js <path-to-html> [--css <stylesheet>] [--width 390] [--json]
 * Exit:   0 = gate PASS (0 collisions, 0 overflow, CTA above fold), 1 = gate FAIL, 2 = harness error.
 */
'use strict';

const path = require('path');
const fs = require('fs');
const { pathToFileURL } = require('url');

const PUPPETEER = 'C:/Users/17549/node_modules/puppeteer';
const COLLISION_TOL = 2;      // px of intersection we forgive (subpixel / border rounding)
const EDGE_TOL = 1;           // px past the right edge we forgive
const VIEWPORTS = [           // every viewport the AA-003 standard calls "<= 390px"
  { w: 390, h: 844, name: 'iPhone 14 / 390x844' },
  { w: 375, h: 812, name: 'iPhone X  / 375x812' },
  { w: 360, h: 800, name: 'Android   / 360x800' },
  { w: 320, h: 568, name: 'iPhone SE / 320x568' },
];

function parseArgs(argv) {
  const a = { html: null, css: null, json: false, only: null };
  for (let i = 2; i < argv.length; i++) {
    const t = argv[i];
    if (t === '--css') a.css = argv[++i];
    else if (t === '--width') a.only = parseInt(argv[++i], 10);
    else if (t === '--json') a.json = true;
    else if (!a.html) a.html = t;
  }
  return a;
}

/* Runs INSIDE the page. Returns the three vectors measured off real layout boxes. */
function probe(tol) {
  const COLLISION_TOL = tol.COLLISION_TOL;
  const EDGE_TOL = tol.EDGE_TOL;
  const vw = window.innerWidth;
  const vh = window.innerHeight;

  const visible = function (el) {
    const s = getComputedStyle(el);
    if (s.display === 'none' || s.visibility === 'hidden' || parseFloat(s.opacity) === 0) return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  };
  const label = function (el) {
    const id = el.id ? '#' + el.id : '';
    const cls = (el.className && typeof el.className === 'string')
      ? '.' + el.className.trim().split(/\s+/).slice(0, 2).join('.') : '';
    return el.tagName.toLowerCase() + id + cls;
  };

  const all = Array.prototype.slice.call(document.body.querySelectorAll('*')).filter(visible);

  // ---- V1 horizontal overflow -------------------------------------------------
  const docOverflow = document.documentElement.scrollWidth - vw;
  const bleeders = [];
  for (const el of all) {
    const r = el.getBoundingClientRect();
    const over = r.right - vw;
    if (over > EDGE_TOL || r.left < -EDGE_TOL) {
      const s = getComputedStyle(el);
      bleeders.push({
        el: label(el), left: +r.left.toFixed(1), right: +r.right.toFixed(1),
        over: +over.toFixed(1), position: s.position,
      });
    }
  }

  // ---- V2 above-the-fold ------------------------------------------------------
  // The sticky nav is NOT the hero. Pick the first in-flow content CTA below the nav,
  // otherwise the gate measures a 155px sticky bar and passes everything (false PASS).
  const nav = document.querySelector('header, nav');
  const navBottom = (nav && visible(nav)) ? nav.getBoundingClientRect().bottom : 0;
  const ctaSel = 'a.cta, .cta, .btn-primary, .btn-cta, main a[class*="bg-"], main button, main a[href*="demo"], main a[href*="contact"], main a[href*="start"], main a[href*="pricing"]';
  const ctas = Array.prototype.slice.call(document.querySelectorAll(ctaSel))
    .filter(visible)
    .filter(function (el) { return !(nav && nav.contains(el)); })
    .filter(function (el) { return el.getBoundingClientRect().top >= navBottom - 1; });
  const cta = ctas.length ? ctas[0] : null;
  // hero priority: explicit .hero > <main> first section > <main> > first <section>. Never the nav.
  let hero = null;
  const heroOrder = ['main h1', 'h1', '.hero h2', 'main h2'];
  for (const sel of heroOrder) {
    const c = document.querySelector(sel);
    if (c && visible(c) && !(nav && nav.contains(c))) { hero = c; break; }
  }
  const fold = { vh: vh };
  if (cta) {
    const r = cta.getBoundingClientRect();
    fold.target = label(cta); fold.kind = 'cta';
    fold.top = +r.top.toFixed(1); fold.bottom = +r.bottom.toFixed(1);
    fold.aboveFold = r.bottom <= vh;
  } else if (hero && visible(hero)) {
    const r = hero.getBoundingClientRect();
    fold.target = label(hero); fold.kind = 'hero';
    fold.top = +r.top.toFixed(1); fold.bottom = +r.bottom.toFixed(1);
    fold.aboveFold = r.bottom <= vh;
  } else {
    fold.target = null; fold.kind = 'none'; fold.aboveFold = true;
  }

  // ---- V3 collisions ----------------------------------------------------------
  // Only leaf content boxes in normal flow. Nested/ancestor pairs and elements that are
  // deliberately layered (absolute/fixed/sticky, or transformed overlays) are excluded,
  // otherwise every wrapper "collides" with its own child and the gate is meaningless.
  const CONTENT = { P: 1, H1: 1, H2: 1, H3: 1, H4: 1, H5: 1, H6: 1, A: 1, BUTTON: 1, SPAN: 1, LI: 1, IMG: 1, LABEL: 1, INPUT: 1, STRONG: 1, EM: 1, SMALL: 1 };
  const boxes = all.filter(function (el) {
    if (!CONTENT[el.tagName]) return false;
    const s = getComputedStyle(el);
    if (s.position === 'absolute' || s.position === 'fixed' || s.position === 'sticky') return false;
    if (s.transform !== 'none') return false;
    for (const c of el.children) if (CONTENT[c.tagName]) return false; // measure the leaves
    const r = el.getBoundingClientRect();
    return r.top < vh * 3; // only the region a mobile user actually lands on
  });

  const collisions = [];
  for (let i = 0; i < boxes.length; i++) {
    for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i], b = boxes[j];
      if (a.contains(b) || b.contains(a)) continue;
      const ra = a.getBoundingClientRect(), rb = b.getBoundingClientRect();
      const ox = Math.min(ra.right, rb.right) - Math.max(ra.left, rb.left);
      const oy = Math.min(ra.bottom, rb.bottom) - Math.max(ra.top, rb.top);
      if (ox > COLLISION_TOL && oy > COLLISION_TOL) {
        collisions.push({ a: label(a), b: label(b), overlapX: +ox.toFixed(1), overlapY: +oy.toFixed(1) });
      }
    }
  }

  return {
    vw: vw, vh: vh,
    docScrollWidth: document.documentElement.scrollWidth,
    docOverflow: +docOverflow.toFixed(1),
    bleeders: bleeders.sort(function (x, y) { return y.over - x.over; }).slice(0, 12),
    bleederCount: bleeders.length,
    fold: fold,
    collisions: collisions.sort(function (x, y) { return (y.overlapX * y.overlapY) - (x.overlapX * x.overlapY); }).slice(0, 12),
    collisionCount: collisions.length,
    measured: boxes.length,
  };
}

(async function main() {
  const args = parseArgs(process.argv);
  if (!args.html) { console.error('usage: mobile_viewport_qa.js <html> [--css file] [--width N] [--json]'); process.exit(2); }
  if (!fs.existsSync(args.html)) { console.error('FATAL: html not found: ' + args.html); process.exit(2); }
  if (args.css && !fs.existsSync(args.css)) { console.error('FATAL: css not found: ' + args.css); process.exit(2); }

  let puppeteer;
  try { puppeteer = require(PUPPETEER); }
  catch (e) { console.error('FATAL: local puppeteer unavailable at ' + PUPPETEER + ': ' + e.message); process.exit(2); }

  const css = args.css ? fs.readFileSync(args.css, 'utf8') : null;
  const url = pathToFileURL(path.resolve(args.html)).href;
  const targets = args.only ? VIEWPORTS.filter(function (v) { return v.w === args.only; }) : VIEWPORTS;
  if (!targets.length) { console.error('FATAL: no viewport matching --width ' + args.only); process.exit(2); }

  const browser = await puppeteer.launch({ headless: 'new', args: ['--no-sandbox', '--allow-file-access-from-files'] });
  const results = [];
  let failed = 0;

  try {
    for (const v of targets) {
      const page = await browser.newPage();
      await page.setViewport({ width: v.w, height: v.h, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
      await page.goto(url, { waitUntil: 'networkidle2', timeout: 60000 });
      // These pages are styled ENTIRELY by the Tailwind CDN JIT, which injects its sheet
      // AFTER load. Measuring before it lands reports an unstyled page as "0 collisions" -
      // a false PASS. Block until the sheet is actually applied, then fail loudly if it
      // never arrives rather than emitting a green gate on an unstyled document.
      const styled = await page.evaluate(function () {
        return new Promise(function (resolve) {
          const deadline = Date.now() + 15000;
          (function poll() {
            const injected = Array.prototype.some.call(document.styleSheets, function (s) {
              try { return s.cssRules && s.cssRules.length > 50; } catch (e) { return true; }
            });
            const navEl = document.querySelector('header, nav');
            const applied = injected || (navEl && getComputedStyle(navEl).display === 'flex');
            if (applied) return requestAnimationFrame(function () { resolve(true); });
            if (Date.now() > deadline) return resolve(false);
            setTimeout(poll, 150);
          })();
        });
      });
      if (!styled) {
        await browser.close();
        console.error('FATAL: page stylesheets never applied (Tailwind CDN unreachable?). Refusing to report a gate result on an unstyled page.');
        process.exit(2);
      }
      await new Promise(function (r) { setTimeout(r, 500); });
      if (css) { await page.addStyleTag({ content: css }); await new Promise(function (r) { setTimeout(r, 500); }); }
      const r = await page.evaluate(probe, { COLLISION_TOL: COLLISION_TOL, EDGE_TOL: EDGE_TOL });
      r.viewport = v.name;
      r.pass = r.docOverflow <= EDGE_TOL && r.bleederCount === 0 && r.collisionCount === 0 && r.fold.aboveFold;
      if (!r.pass) failed++;
      results.push(r);
      await page.close();
    }
  } finally {
    await browser.close();
  }

  if (args.json) {
    console.log(JSON.stringify({ css: args.css || null, results: results }, null, 2));
  } else {
    console.log('AA-003 MOBILE VIEWPORT QA GATE  page=' + path.basename(args.html) + '  css=' + (args.css ? path.basename(args.css) : '(none/baseline)'));
    for (const r of results) {
      console.log('\n--- ' + r.viewport + ' ---');
      console.log('  V1 horizontal overflow : scrollWidth=' + r.docScrollWidth + ' (vw=' + r.vw + ', over=' + r.docOverflow + 'px), bleeding elements=' + r.bleederCount);
      for (const b of r.bleeders.slice(0, 5)) console.log('       ! ' + b.el + '  right=' + b.right + ' over=' + b.over + 'px pos=' + b.position);
      console.log('  V2 above-the-fold      : ' + (r.fold.target || '(no cta/hero)') + ' [' + r.fold.kind + '] bottom=' + r.fold.bottom + ' fold=' + r.vh + ' -> ' + (r.fold.aboveFold ? 'ABOVE FOLD' : 'BELOW FOLD'));
      console.log('  V3 visual collisions   : ' + r.collisionCount + ' (of ' + r.measured + ' content boxes measured)');
      for (const c of r.collisions.slice(0, 5)) console.log('       ! ' + c.a + '  X  ' + c.b + '  overlap ' + c.overlapX + 'x' + c.overlapY + 'px');
      console.log('  RESULT: ' + (r.pass ? 'PASS' : 'FAIL'));
    }
    console.log('\nGATE: ' + (failed === 0 ? 'PASS (' + results.length + '/' + results.length + ' viewports clean)' : 'FAIL (' + failed + '/' + results.length + ' viewports failing)'));
  }
  process.exit(failed === 0 ? 0 : 1);
})().catch(function (e) { console.error('FATAL: ' + ((e && e.stack) || e)); process.exit(2); });
