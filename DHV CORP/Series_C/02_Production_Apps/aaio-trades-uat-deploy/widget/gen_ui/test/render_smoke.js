/*
 * render_smoke.js — headless render proof for the Generative UI card layer.
 *
 *   node widget/gen_ui/test/render_smoke.js [--port 3106] [--keep]
 *
 * Boots the real server.js (express.static) from the app root, drives the page with
 * Puppeteer from the HOME node_modules, renders every fixture, clicks a slot button,
 * exercises the no-scripted-data degradation path, and screenshots the panel.
 * Exit 0 only if every assertion holds and the console is clean.
 *
 * $0: local Chrome + local node. No network, no paid API.
 *
 * PORT NOTE: defaults to 3106, not 3006. Port 3006 is JD's live aa.io homepage server
 * running out of the SHARED checkout — pointing this test at 3006 could silently test
 * someone else's files and manufacture a false green. This test always boots its own
 * server from this worktree.
 */
'use strict';

const path = require('path');
const fs = require('fs');
const net = require('net');
const { spawn } = require('child_process');
const puppeteer = require(String.raw`C:\Users\17549\node_modules\puppeteer`);

const CHROME = String.raw`C:\Program Files\Google\Chrome\Application\chrome.exe`;
const APP_ROOT = path.resolve(__dirname, '..', '..', '..');          // agentangel-io/
const FIXTURES = path.join(__dirname, 'fixtures');
const OUT_DIR = path.join(__dirname, 'out');
const OUT_PNG = path.join(OUT_DIR, 'gen_ui_smoke.png');

const argv = process.argv.slice(2);
const PORT = Number(argv[argv.indexOf('--port') + 1]) || 3106;
const HOST = '127.0.0.1';
const ORIGIN = 'http' + '://' + HOST + ':' + PORT;

const results = [];
function check(name, ok, extra) {
    results.push({ name, ok: !!ok, extra: extra || '' });
    console.log((ok ? 'PASS  ' : 'FAIL  ') + name + (extra ? '  — ' + extra : ''));
}

function waitForPort(port, timeoutMs) {
    const deadline = Date.now() + timeoutMs;
    return new Promise((resolve, reject) => {
        (function attempt() {
            const s = net.connect(port, HOST);
            s.once('connect', () => { s.destroy(); resolve(); });
            s.once('error', () => {
                s.destroy();
                if (Date.now() > deadline) return reject(new Error('server never opened port ' + port));
                setTimeout(attempt, 200);
            });
        })();
    });
}

(async function main() {
    if (!fs.existsSync(CHROME)) { console.error('Chrome not found at ' + CHROME); process.exit(2); }
    fs.mkdirSync(OUT_DIR, { recursive: true });
    if (fs.existsSync(OUT_PNG)) fs.unlinkSync(OUT_PNG);

    const fixtureFiles = fs.readdirSync(FIXTURES)
        .filter(f => /\.json$/.test(f) && !/^bad_/.test(f)).sort();
    const payloads = fixtureFiles.map(f => JSON.parse(fs.readFileSync(path.join(FIXTURES, f), 'utf8')));

    console.log('app root : ' + APP_ROOT);
    console.log('fixtures : ' + fixtureFiles.join(', '));
    console.log('origin   : ' + ORIGIN);
    console.log('');

    const server = spawn(process.execPath, ['server.js'], {
        cwd: APP_ROOT,
        env: Object.assign({}, process.env, { PORT: String(PORT) }),
        stdio: ['ignore', 'pipe', 'pipe']
    });
    let serverLog = '';
    server.stdout.on('data', d => { serverLog += d; });
    server.stderr.on('data', d => { serverLog += d; });

    let browser;
    const shutdown = () => {
        try { if (browser) browser.close(); } catch (e) { /* noop */ }
        try { server.kill(); } catch (e) { /* noop */ }
    };

    try {
        await waitForPort(PORT, 20000);
        check('server.js is serving on port ' + PORT, true);

        browser = await puppeteer.launch({
            headless: 'new',
            executablePath: CHROME,
            args: ['--no-sandbox', '--disable-dev-shm-usage']
        });

        /* ---------- main page: index.html ---------- */
        const page = await browser.newPage();
        await page.setViewport({ width: 1440, height: 1000 });
        /* Error accounting.
           In-scope  = anything this layer can cause: JS errors, and any 4xx/5xx for a
                       URL under /widget/.
           Pre-existing = 4xx for unrelated static assets that were already missing on
                       this site before INT-01 (favicon.ico, a hero image). These are
                       NOT swallowed — they are printed with their URLs and filed to
                       AI_FIX_QUEUE.md. They just do not gate this build. */
        const errors = [];
        const preexisting = [];
        const badUrls = [];
        page.on('response', r => {
            if (r.status() >= 400) {
                badUrls.push(r.status() + ' ' + r.url());
                if (/\/widget\//.test(r.url())) errors.push('[http ' + r.status() + '] ' + r.url());
                else preexisting.push(r.status() + ' ' + r.url());
            }
        });
        page.on('console', m => {
            if (m.type() !== 'error') return;
            const t = m.text();
            // Chrome logs a generic "Failed to load resource" line per 4xx; the response
            // listener above already classified it by URL, so don't double-count.
            if (/Failed to load resource/.test(t)) return;
            errors.push('[console] ' + t);
        });
        page.on('pageerror', e => errors.push('[pageerror] ' + e.message));
        page.on('requestfailed', r => errors.push('[requestfailed] ' + r.url() + ' ' + (r.failure() && r.failure().errorText)));

        await page.goto(ORIGIN + '/index.html', { waitUntil: 'networkidle2', timeout: 45000 });

        // R1 — the registry must exist before the widget's own init flag is read.
        const boot = await page.evaluate(() => ({
            hasRegistry: !!(window.AAGenUI && typeof window.AAGenUI.renderCard === 'function'),
            types: window.AAGenUI ? window.AAGenUI.listCardTypes().sort() : [],
            hasGate: !!(window.AAGenUIGate && typeof window.AAGenUIGate.validate === 'function'),
            hasSchema: !!window.AA_GEN_UI_SCHEMA,
            widgetReady: !!window.AgentAngelDemoWidgetInitialized,
            cssLoaded: !!document.querySelector('link[href*="gen_ui.css"]')
        }));
        check('window.AAGenUI.renderCard is a function', boot.hasRegistry);
        check('gate + schema present in browser', boot.hasGate && boot.hasSchema);
        check('gen_ui.css linked', boot.cssLoaded);
        check('widget initialised after registry', boot.widgetReady);
        check('6 card types registered in browser', boot.types.length === 6, boot.types.join(','));

        // Open the panel through the widget's own export (the index.html shim is dead — D1).
        await page.evaluate(() => window.AgentAngelDemoWidget.setSpecialist('plumbing'));
        await new Promise(r => setTimeout(r, 1200));

        // Render every fixture inline in the chat stream.
        const rendered = await page.evaluate((pls) => {
            const body = document.getElementById('aa-demo-body');
            let ok = 0;
            const painted = [];
            pls.forEach(p => {
                const el = window.AAGenUI.renderCard(p, body);
                if (el) { ok++; painted.push(el.getAttribute('data-aa-card')); }
            });
            return { ok, painted, total: pls.length };
        }, payloads);
        check('CARDS RENDERED: ' + rendered.ok + '/' + rendered.total,
            rendered.ok === rendered.total, rendered.painted.join(','));

        // R3 / IA-01 — the SAMPLE badge is in the card header, not a footnote.
        const badge = await page.evaluate(() => {
            const card = document.querySelector('[data-aa-card="telemetry_dashboard"]');
            if (!card) return null;
            const b = card.querySelector('.aa-genui-head .aa-genui-badge');
            return b ? b.textContent.trim() : null;
        });
        check('IA-01: telemetry card header carries the SAMPLE badge', badge === 'SAMPLE', 'badge=' + badge);

        // R2 — no payload string reached the DOM as markup.
        const xss = await page.evaluate(() => {
            const probe = {
                card: 'intake_summary', version: 1, data_source: 'sample', title: 'XSS probe',
                fields: [{ label: 'Injected', value: '<img src=x onerror="window.__aaPwned=1">' }]
            };
            const host = document.createElement('div');
            document.getElementById('aa-demo-body').appendChild(host);
            const el = window.AAGenUI.renderCard(probe, host);
            return {
                painted: !!el,
                imgCount: host.querySelectorAll('img').length,
                text: el ? el.textContent.indexOf('onerror') !== -1 : false,
                pwned: !!window.__aaPwned
            };
        });
        check('R2: payload markup is escaped, not parsed',
            xss.painted && xss.imgCount === 0 && xss.text && !xss.pwned, JSON.stringify(xss));

        // T5 / R4 — a real click fires aa-genui-action with the expected detail.
        const clicked = await page.evaluate(async () => {
            const card = document.querySelector('[data-aa-card="appointment_slots"]');
            if (!card) return { fired: false, reason: 'no appointment_slots card' };
            const got = [];
            card.addEventListener('aa-genui-action', e => got.push(e.detail));
            const btn = card.querySelector('[data-slot-id="slot_1"]');
            if (!btn) return { fired: false, reason: 'no slot_1 button' };
            btn.click();
            await new Promise(r => setTimeout(r, 50));
            return { fired: got.length === 1, detail: got[0] || null };
        });
        check('T5: aa-genui-action fired once with detail.action === "slot_1"',
            clicked.fired && clicked.detail && clicked.detail.action === 'slot_1',
            JSON.stringify(clicked.detail || clicked.reason));

        // T9 / AC-6 — the dashboard drawer now paints via the card, not the deleted blobs.
        const drawer = await page.evaluate(async () => {
            document.getElementById('aa-btn-dashboard').click();
            await new Promise(r => setTimeout(r, 200));
            const c = document.getElementById('aa-dashboard-mockup-container');
            return {
                usesCard: !!c.querySelector('[data-aa-card="telemetry_dashboard"]'),
                hasLegacy: !!c.querySelector('.aa-mockup-laptop, .aa-mockup-mobile'),
                rawPayload: (document.getElementById('aa-demo-raw-payload').textContent || '').length > 20
            };
        });
        check('AC-6: dashboard drawer renders the telemetry_dashboard card',
            drawer.usesCard && !drawer.hasLegacy && drawer.rawPayload, JSON.stringify(drawer));

        // Mobile viewport variant of the same card.
        const mobile = await page.evaluate(async () => {
            document.getElementById('aa-device-mobile-tab').click();
            await new Promise(r => setTimeout(r, 200));
            const c = document.getElementById('aa-dashboard-mockup-container');
            const card = c.querySelector('[data-aa-card="telemetry_dashboard"]');
            return card ? card.className.indexOf('aa-genui-vp-mobile') !== -1 : false;
        });
        check('telemetry card honours payload.viewport (mobile variant)', mobile);

        // AC-9 / T7 / D3 — a vertical with no VERTICAL_DATA entry must degrade, not throw.
        const degrade = await page.evaluate(async () => {
            window.AgentAngelDemoWidget.setSpecialist('pool_service');
            await new Promise(r => setTimeout(r, 300));
            document.getElementById('aa-btn-dashboard').click();
            await new Promise(r => setTimeout(r, 300));
            const c = document.getElementById('aa-dashboard-mockup-container');
            const card = c.querySelector('[data-aa-card="telemetry_dashboard"]');
            const built = window.AAGenUI.builders.telemetry_dashboard(undefined, { viewport: 'laptop' });
            const v = window.AAGenUI.validate(built);
            return {
                painted: !!card,
                text: card ? card.textContent.slice(0, 120) : '',
                emptyBuildValid: v.ok,
                emptyBuildErrors: v.errors
            };
        });
        check('AC-9: unscripted vertical (pool_service) paints with fallback copy, no throw',
            degrade.painted && degrade.emptyBuildValid,
            degrade.emptyBuildValid ? degrade.text.replace(/\s+/g, ' ') : JSON.stringify(degrade.emptyBuildErrors));

        // Gate rejection path must be a warn + text fallback, never an uncaught error.
        const rejected = await page.evaluate(() => {
            const host = document.createElement('div');
            document.body.appendChild(host);
            const bad = window.AAGenUI.renderCard({ card: 'weather_widget', version: 1, title: 'nope' }, host);
            return { returnedNull: bad === null, childCount: host.children.length };
        });
        check('invalid payload → renderCard returns null, paints nothing',
            rejected.returnedNull && rejected.childCount === 0);

        /* ---------- screenshot ---------- */
        await page.evaluate(() => {
            window.AgentAngelDemoWidget.setSpecialist('plumbing');
            document.getElementById('aa-demo-drawer').classList.remove('aa-drawer-open');
        });
        await new Promise(r => setTimeout(r, 900));
        await page.evaluate((pls) => {
            const body = document.getElementById('aa-demo-body');
            body.innerHTML = '';
            pls.forEach(p => window.AAGenUI.renderCard(p, body));
            const panel = document.getElementById('aa-demo-panel');
            panel.style.height = 'auto';
            panel.style.maxHeight = 'none';
            panel.style.bottom = 'auto';
            panel.style.top = '0';
            body.style.overflow = 'visible';
            body.style.maxHeight = 'none';
            document.getElementById('aa-demo-actions').style.display = 'none';
        }, payloads);
        await new Promise(r => setTimeout(r, 400));
        const panelEl = await page.$('#aa-demo-panel');
        await panelEl.screenshot({ path: OUT_PNG });
        const bytes = fs.existsSync(OUT_PNG) ? fs.statSync(OUT_PNG).size : 0;
        check('screenshot written > 20 KB', bytes > 20480, OUT_PNG + ' (' + bytes + ' bytes)');

        /* ---------- T6 / R5 regression: other pages that embed the widget ---------- */
        const regressionPages = ['claims.html', 'construction.html', 'plumbing.html'];
        for (const p of regressionPages) {
            const rp = await browser.newPage();
            const rerr = [];
            rp.on('response', r => {
                if (r.status() >= 400) {
                    if (/\/widget\//.test(r.url())) rerr.push('http ' + r.status() + ' ' + r.url());
                    else preexisting.push(p + ': ' + r.status() + ' ' + r.url());
                }
            });
            rp.on('console', m => {
                if (m.type() !== 'error') return;
                if (/Failed to load resource/.test(m.text())) return;
                rerr.push(m.text());
            });
            rp.on('pageerror', e => rerr.push(e.message));
            await rp.goto(ORIGIN + '/' + p, { waitUntil: 'networkidle2', timeout: 45000 });
            await new Promise(r => setTimeout(r, 600));
            const state = await rp.evaluate(() => ({
                widget: !!document.getElementById('aa-demo-panel'),
                registry: !!window.AAGenUI
            }));
            check('T6: ' + p + ' boots with 0 console errors (gen_ui absent: ' + !state.registry + ')',
                rerr.length === 0, rerr.slice(0, 2).join(' | '));
            await rp.close();
        }

        /* ---------- verdict ---------- */
        console.log('');
        errors.forEach(e => console.log('CONSOLE: ' + e));
        if (preexisting.length) {
            console.log('PRE-EXISTING SITE DEFECTS (not caused by INT-01, filed to AI_FIX_QUEUE.md):');
            preexisting.forEach(e => console.log('  ! ' + e));
        }
        console.log('CONSOLE ERRORS: ' + errors.length);
        console.log('CARDS RENDERED: ' + rendered.ok + '/' + rendered.total);
        const failed = results.filter(r => !r.ok).length;
        console.log('CHECKS: ' + (results.length - failed) + '/' + results.length + ' passed');
        if (serverLog.trim()) console.log('--- server log ---\n' + serverLog.trim());
        shutdown();
        if (failed || errors.length) {
            console.log('SMOKE FAIL');
            process.exit(1);
        }
        console.log('SMOKE PASS');
        process.exit(0);
    } catch (e) {
        console.error('SMOKE ERROR: ' + (e && e.stack ? e.stack : e));
        if (serverLog.trim()) console.error('--- server log ---\n' + serverLog.trim());
        shutdown();
        process.exit(1);
    }
})();
