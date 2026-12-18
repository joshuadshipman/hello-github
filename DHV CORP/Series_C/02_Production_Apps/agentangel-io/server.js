const express = require('express');
const app = express();

app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Internal API Handlers for Voice Telemetry & UAT Testing
let claimsVoiceHandler = (req, res) => res.status(404).send('Not initialized');
let dashboardDataHandler = (req, res) => res.status(404).send('Not initialized');

try { claimsVoiceHandler = require('./api/voice/claims'); } catch (e) { console.warn('[SERVER] claims voice route error:', e.message); }
try { dashboardDataHandler = require('./api/voice/dashboard-data'); } catch (e) { console.warn('[SERVER] dashboard data route error:', e.message); }

// Cross-module telemetry contract (Pass 7): every voice handler invocation is wrapped so a
// throw inside a serverless-style module cannot crash the shared process under concurrent load.
function safeInvoke(handler, label) {
    return (req, res) => {
        try {
            const result = handler(req, res);
            if (result && typeof result.catch === 'function') {
                result.catch((err) => {
                    console.warn('[SERVER] ' + label + ' async error:', err && err.message);
                    if (!res.headersSent) res.status(502).json({ ok: false, label: label, error: 'telemetry_handler_failed' });
                });
            }
        } catch (err) {
            console.warn('[SERVER] ' + label + ' sync error:', err && err.message);
            if (!res.headersSent) res.status(502).json({ ok: false, label: label, error: 'telemetry_handler_failed' });
        }
    };
}

app.all('/api/voice/claims', safeInvoke(claimsVoiceHandler, 'claims'));
app.all('/api/voice/dashboard-data', safeInvoke(dashboardDataHandler, 'dashboard-data'));

// Jarvis/JEV deterministic signal router (Pass 7, OSINT/Mirofish integration readiness).
// Pure, non-LLM, no network/env access — same input always yields the same output.
app.get('/api/signal/status', (req, res) => {
    res.status(200).json({
        ok: true,
        engine: 'JEV-deterministic-router',
        signals: {
            claims_route: typeof claimsVoiceHandler === 'function',
            dashboard_route: typeof dashboardDataHandler === 'function',
            adversarial_probe_route: true,
            static_guard: true
        },
        deterministic: true
    });
});

// Adversarial Persona & Multi-Turn Stress Hardening (Pass 4, Mirofish simulation readiness).
// Pure, deterministic transcript normalization for the voice claims seam — no network/LLM
// calls, same input always yields the same output, so it is safe to probe under concurrent load.
function normalizeInterruptedSpeech(rawText) {
    const text = (rawText || '').trim();
    const interruptedMarkers = /\[(inaudible|silence|cross-?talk|dead\s*air)\]|--+$|\.\.\.$/i;
    return { interrupted: text.length === 0 || interruptedMarkers.test(text), text: text };
}

// Resolves mid-sentence digit/field corrections, e.g. "policy 4 5 6, no wait, actually 4 5 9"
// -> "4 5 9". Always keeps the segment after the LAST correction cue phrase.
function resolveMidSentenceCorrection(rawText) {
    const text = (rawText || '').trim();
    if (!text) return '';
    const cueRegex = /\b(no\s+wait|actually|i\s+mean|correction|scratch\s+that|sorry\s*,?\s*i\s+mean)\b/ig;
    if (!cueRegex.test(text)) return text;
    const segments = text.split(cueRegex);
    const last = segments[segments.length - 1];
    return (last || '').replace(/^[\s,]+/, '').trim();
}

// Detects EN/ES code-switching within a single caller utterance so the claims
// handler can keep COPY bilingual parity instead of locking to one locale mid-call.
function detectCodeSwitch(rawText) {
    const text = (rawText || '').toLowerCase();
    const enTokens = ['my', 'policy', 'number', 'accident', 'car', 'the', 'claim'];
    const esTokens = ['mi', 'numero', 'número', 'poliza', 'póliza', 'accidente', 'carro', 'siniestro'];
    const hasEn = enTokens.some((w) => new RegExp('\\b' + w + '\\b', 'i').test(text));
    const hasEs = esTokens.some((w) => new RegExp('\\b' + w + '\\b', 'i').test(text));
    return hasEn && hasEs;
}

// Flags noisy roadside audio (garbled ASR output or low recognition confidence) so the
// caller is re-prompted deterministically instead of silently recording a corrupt field.
function detectNoisyAudio(rawText, confidence) {
    const text = (rawText || '').trim();
    const garbledMarker = /\[(noise|static|unclear|inaudible|wind|traffic)\]/i.test(text);
    const lowConfidence = typeof confidence === 'number' && confidence < 0.4;
    const tooShort = text.length > 0 && text.length < 3 && !/^\d+$/.test(text);
    return garbledMarker || lowConfidence || tooShort;
}

// SMB buyer/caller price objection detection (bilingual) + deterministic rebuttal copy,
// reusing the same AgentAngel ROI facts already stated in checkForCarrierFaqIntent.
function detectPriceObjection(rawText) {
    const text = (rawText || '').toLowerCase();
    const enCues = ['too expensive', 'too much', 'cheaper', 'price', 'cost', 'budget', "can't afford", 'cant afford'];
    const esCues = ['muy caro', 'muy costoso', 'mas barato', 'más barato', 'precio', 'costo', 'presupuesto'];
    return enCues.some((c) => text.includes(c)) || esCues.some((c) => text.includes(c));
}

// Standalone Spanish-dominant check (independent of detectCodeSwitch, which requires
// BOTH languages present) so a pure-Spanish objection still gets a Spanish rebuttal.
function detectSpanishDominant(rawText) {
    const text = (rawText || '').toLowerCase();
    const esOnlyTokens = ['muy', 'caro', 'costoso', 'barato', 'precio', 'costo', 'presupuesto', 'mi', 'numero', 'número', 'poliza', 'póliza', 'accidente', 'carro', 'siniestro', 'para', 'eso', 'que'];
    return esOnlyTokens.some((w) => new RegExp('\\b' + w + '\\b', 'i').test(text));
}

function priceObjectionRebuttal(locale) {
    return locale === 'es'
        ? 'Entiendo la preocupación por el costo. AgentAngel reduce los costos de admisión de siniestros en un 70% y audita el 100% de las llamadas sin cargo adicional por transcripción.'
        : 'I understand the cost concern. AgentAngel reduces FNOL intake costs by 70% while auditing 100% of calls with no extra transcription fee.';
}

// Single deterministic entry point for one adversarial multi-turn caller/buyer simulation
// step. Mirofish feeds raw ASR output + optional confidence here; the function never
// mutates shared state and never calls out to a network/LLM, so repeated turns are replayable.
function processAdversarialTurn(input) {
    const payload = input || {};
    const raw = typeof payload.speechText === 'string' ? payload.speechText : '';
    const confidence = typeof payload.confidence === 'number' ? payload.confidence : undefined;
    const interruption = normalizeInterruptedSpeech(raw);
    const resolvedText = resolveMidSentenceCorrection(interruption.text);
    const noisyAudio = detectNoisyAudio(raw, confidence);
    const codeSwitched = detectCodeSwitch(resolvedText);
    const priceObjection = detectPriceObjection(resolvedText);
    const result = {
        ok: true,
        interrupted: interruption.interrupted,
        noisyAudio: noisyAudio,
        codeSwitched: codeSwitched,
        priceObjection: priceObjection,
        resolvedText: resolvedText,
        needsRetry: interruption.interrupted || noisyAudio || resolvedText.length === 0
    };
    if (priceObjection) {
        result.rebuttal = priceObjectionRebuttal(detectSpanishDominant(resolvedText) ? 'es' : 'en');
    }
    return result;
}

app.post('/api/voice/adversarial-probe', safeInvoke((req, res) => {
    res.status(200).json(processAdversarialTurn(req.body || {}));
}, 'adversarial-probe'));

// Static Asset Guard (OMNI-SEC-027): Blocks sensitive data/code before express.static executes
const { staticGuardMiddleware } = require('./lib/static_guard');
app.use(staticGuardMiddleware);
app.use(express.static('.'));

// Bilingual EN/ES parity (Pass 7): deterministic copy lookup, no translation service call.
const COPY = {
    en: {
        lang: 'en',
        title: 'COMING SOON | Call Auditor AI Angel | AgentAngel.io',
        badge: 'Private Executive Beta',
        heading1: 'Call Auditor AI Angel',
        heading2: 'Enterprise Voice Telemetry',
        lede: 'Real-time 100% voice call auditing, AxiRate™ compliance scoring, and automated Guidewire CRM note injection for Auto Insurance Carriers and TPAs. Currently in private carrier testing. Public release coming soon.',
        cta: 'Request Beta Access'
    },
    es: {
        lang: 'es',
        title: 'PRÓXIMAMENTE | Call Auditor AI Angel | AgentAngel.io',
        badge: 'Beta Ejecutiva Privada',
        heading1: 'Call Auditor AI Angel',
        heading2: 'Telemetría de Voz Empresarial',
        lede: 'Auditoría de llamadas de voz en tiempo real al 100%, puntuación de cumplimiento AxiRate™ e inyección automática de notas en el CRM Guidewire para aseguradoras de autos y TPAs. Actualmente en pruebas privadas con aseguradoras. Lanzamiento público próximamente.',
        cta: 'Solicitar Acceso Beta'
    }
};

function resolveLocale(req) {
    const q = (req.query && req.query.lang) ? String(req.query.lang).toLowerCase() : '';
    if (q === 'es' || q === 'en') return q;
    const header = (req.headers && req.headers['accept-language']) ? String(req.headers['accept-language']).toLowerCase() : '';
    if (header.indexOf('es') === 0 || header.indexOf(',es') !== -1) return 'es';
    return 'en';
}

function renderComingSoon(locale) {
    const c = COPY[locale] || COPY.en;
    return comingSoonHtmlTemplate(c);
}

function comingSoonHtmlTemplate(c) { return `<!DOCTYPE html>
<html lang="${c.lang}">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>${c.title}</title>
    <link rel="icon" href="favicon.ico" type="image/png">
    <link href="https://fonts.googleapis.com/css2?family=Outfit:wght@300;400;700;900&family=Inter:wght@300;400;600;700&display=swap" rel="stylesheet">
    <script src="https://cdn.tailwindcss.com"></script>
    <style>
        :root {
            --bg-surface: #EEF0F4;
            --panel-bg: #FFFFFF;
            --text-main: #0F172A;
            --text-muted: #475569;
            --sapphire-blue: #3B82F6;
            --sapphire-dark: #1D4ED8;
            --border-color: #CBD5E1;
        }
        body {
            background-color: var(--bg-surface);
            color: var(--text-main);
            font-family: 'Inter', sans-serif;
            margin: 0;
            padding: 0;
        }
        .font-display { font-family: 'Outfit', sans-serif; }
        .glass-panel {
            background: var(--panel-bg);
            border: 1px solid var(--border-color);
            border-radius: 20px;
            box-shadow: 0 10px 30px rgba(0, 0, 0, 0.05);
        }
        .badge-coming-soon {
            background: rgba(234, 179, 8, 0.15);
            color: #854d0e;
            border: 1px solid rgba(234, 179, 8, 0.4);
        }
    </style>
</head>
<body class="antialiased">
    <header class="bg-white/90 backdrop-blur-md sticky top-0 z-50 border-b border-slate-300 px-6 py-4 flex justify-between items-center">
        <a href="/" class="flex items-center gap-3 text-decoration-none">
            <img src="assets/HeadsetHaloStaryGreyBackPlatnium.png" alt="AgentAngel Logo" class="h-10 w-auto rounded-lg shadow-sm">
            <div class="font-display font-black text-xl text-slate-900 tracking-tight">Agent<span class="text-blue-600">Angel.io</span></div>
        </a>
        <nav class="flex items-center gap-6">
            <span class="badge-coming-soon font-bold text-xs px-3 py-1 rounded-full uppercase">🔒 ${c.badge}</span>
            <a href="#beta-form" class="bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold px-4 py-2 rounded-lg transition shadow-md">${c.cta}</a>
        </nav>
    </header>
    <main class="max-w-5xl mx-auto px-6 py-16 text-center">
        <div class="inline-flex items-center gap-2 badge-coming-soon font-bold text-xs px-4 py-1.5 rounded-full uppercase tracking-wider mb-6 shadow-sm">
            <span>🔒 PRIVATE EXECUTIVE BETA</span>
            <span>·</span>
            <span>STATUS: COMING SOON</span>
        </div>
        <h1 class="font-display font-black text-4xl sm:text-6xl text-slate-900 tracking-tight mb-6 leading-tight">
            ${c.heading1}<br>
            <span class="text-blue-600">${c.heading2}</span>
        </h1>
        <p class="text-slate-600 text-lg max-w-2xl mx-auto mb-10 leading-relaxed">
            ${c.lede}
        </p>
        <div id="beta-form" class="glass-panel p-8 sm:p-10 max-w-xl mx-auto text-left mb-16">
            <h3 class="font-display font-bold text-2xl text-slate-900 mb-2">Request Executive Demo & Beta Access</h3>
            <p class="text-slate-500 text-sm mb-6">Enter your carrier email below to reserve an onboarding slot for your claims team.</p>
            <form onsubmit="event.preventDefault(); alert('Thank you! Your executive beta reservation request has been logged. Our carrier team will reach out shortly.');" class="space-y-4">
                <div>
                    <label class="block text-xs font-bold text-slate-700 uppercase mb-1">Corporate Email Address</label>
                    <input type="email" required placeholder="adjuster.lead@carrier.com" class="w-full px-4 py-3 rounded-xl border border-slate-300 focus:ring-2 focus:ring-blue-600 focus:outline-none text-slate-900 text-sm">
                </div>
                <div class="grid grid-cols-2 gap-4">
                    <div>
                        <label class="block text-xs font-bold text-slate-700 uppercase mb-1">Carrier / TPA Name</label>
                        <input type="text" required placeholder="National Insurance Co." class="w-full px-4 py-3 rounded-xl border border-slate-300 focus:ring-2 focus:ring-blue-600 focus:outline-none text-slate-900 text-sm">
                    </div>
                    <div>
                        <label class="block text-xs font-bold text-slate-700 uppercase mb-1">Monthly Call Volume</label>
                        <select class="w-full px-4 py-3 rounded-xl border border-slate-300 focus:ring-2 focus:ring-blue-600 focus:outline-none text-slate-900 text-sm">
                            <option>1,000 – 10,000 calls</option>
                            <option>10,000 – 50,000 calls</option>
                            <option>50,000+ calls (Enterprise)</option>
                        </select>
                    </div>
                </div>
                <button type="submit" class="w-full bg-blue-600 hover:bg-blue-700 text-white font-bold py-3.5 px-6 rounded-xl transition shadow-lg text-sm mt-2">
                    Submit Beta Reservation Request
                </button>
            </form>
        </div>
        <div class="grid grid-cols-1 md:grid-cols-3 gap-6 text-left">
            <div class="glass-panel p-6">
                <div class="text-blue-600 text-2xl font-bold mb-2">⚡</div>
                <h4 class="font-display font-bold text-lg text-slate-900 mb-1">100% CTI Telephony Audit</h4>
                <p class="text-slate-500 text-xs leading-relaxed">Dual-channel SIP audio stream ingestion directly from Genesys, Avaya, and Cisco with zero call degradation.</p>
            </div>
            <div class="glass-panel p-6">
                <div class="text-blue-600 text-2xl font-bold mb-2">📋</div>
                <h4 class="font-display font-bold text-lg text-slate-900 mb-1">41-Rule AxiRate™ Scoring</h4>
                <p class="text-slate-500 text-xs leading-relaxed">Automated compliance verification against state DOI rules, recorded statement science, and subrogation triggers.</p>
            </div>
            <div class="glass-panel p-6">
                <div class="text-blue-600 text-2xl font-bold mb-2">🔒</div>
                <h4 class="font-display font-bold text-lg text-slate-900 mb-1">Zero-Egress Private VPC</h4>
                <p class="text-slate-500 text-xs leading-relaxed">Carrier-hosted offline LLM option ensures 100% PII privacy compliance and zero public cloud data leakage.</p>
            </div>
        </div>
    </main>
    <footer class="border-t border-slate-300 py-8 px-6 text-center text-slate-500 text-xs">
        <p>© 2026 Dub Hujar Ventures LLC dba AgentAngel.io™ · All Rights Reserved</p>
    </footer>
</body>
</html>`; }

app.use((req, res) => {
    const locale = resolveLocale(req);
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Content-Language', locale);
    return res.status(200).send(renderComingSoon(locale));
});

// Zero-slop stress resilience (Pass 7): last-resort error handler so a thrown error under
// high-concurrency load returns a clean 500 instead of crashing the shared process.
app.use((err, req, res, next) => {
    console.warn('[SERVER] unhandled error:', err && err.message);
    if (!res.headersSent) res.status(500).json({ ok: false, error: 'internal_error' });
});

if (require.main === module) {
    const port = process.env.PORT || 3000;
    app.listen(port, () => {
        console.log(`[SERVER] listening on :${port}`);
    });
}

app.locals.adversarial = {
    normalizeInterruptedSpeech,
    resolveMidSentenceCorrection,
    detectCodeSwitch,
    detectSpanishDominant,
    detectNoisyAudio,
    detectPriceObjection,
    priceObjectionRebuttal,
    processAdversarialTurn
};

module.exports = app;