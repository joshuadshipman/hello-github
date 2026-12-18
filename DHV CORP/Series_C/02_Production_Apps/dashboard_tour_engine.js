/**
 * VOICE-DEFECT-82089321-DR-09 — Sequenced Dashboard Tour (DEMO-TOUR-01)
 * =======================================================================
 * Ticket: call CA-DUMMY-1789282089321 — the Demo Host script VERBALLY
 * promises a dashboard walk-through ("afterward we'll walk through the
 * Angel dashboard and AxiRate, the adjuster call review dashboard" —
 * HOST_COPY.onboard1 in voice_webhook_server.js) but nothing in the call
 * flow ever builds or shows one. The call ends with that promise unfulfilled.
 *
 * Fix: a real, sequenced tour artifact triggered from the bot's own flow at
 * the exact moment it makes the promise (see voice_webhook_server.js
 * evaluateHostTurn, hostPhase 'role' branch), persisted so it survives past
 * the call, and viewable at GET /tour/:ref — a self-contained page (zero
 * deps, matches post_call_dashboard.js's zero-npm-dependency pattern) that
 * steps through the exact dashboards named in the promise, in order.
 *
 * Zero npm dependencies. No outbound send lives here — this module only
 * builds and serves local artifacts; delivering the link stays on the
 * pre-existing post-call link sender, unchanged by this ticket.
 */

const fs = require('fs');
const path = require('path');

const TOUR_DIR = 'dashboard_tours';
const VALID_REF = /^[A-Za-z0-9-]{3,80}$/;

// Sequence mirrors HOST_COPY.onboard1 / onboard2 / closePayloop verbatim —
// the tour shows exactly what the bot said it would show, in the order the
// bot described it, not a generic feature list.
const TOUR_STEPS = [
  {
    id: 'angel_dashboard',
    titleEn: 'Angel Dashboard — Live FNOL Record',
    titleEs: 'Panel de Angel — Registro FNOL en vivo',
    narrationEn: 'This is your Angel dashboard — the FNOL record building in real time from the call you are on right now.',
    narrationEs: 'Este es su panel de Angel — el registro FNOL que se construye en tiempo real durante esta misma llamada.',
  },
  {
    id: 'axirate_audit',
    titleEn: 'AxiRate — Adjuster Call Review',
    titleEs: 'AxiRate — Revisión de llamadas del ajustador',
    narrationEn: 'This is AxiRate, the adjuster call review dashboard. It judges one hundred percent of calls — versus the two percent most teams sample — against one hundred twenty-two customizable requirements.',
    narrationEs: 'Este es AxiRate, el panel de revisión de llamadas del ajustador. Evalúa el cien por ciento de las llamadas — frente al dos por ciento que la mayoría de los equipos muestrea — contra ciento veintidós requisitos personalizables.',
  },
  {
    id: 'compliance_flags',
    titleEn: 'Compliance Flags & Discrepancies',
    titleEs: 'Señales de cumplimiento y discrepancias',
    narrationEn: 'AxiRate never adjusts or makes claim decisions — it collects, validates, and flags discrepancies against your requirements.',
    narrationEs: 'AxiRate nunca ajusta ni toma decisiones de reclamos — recopila, valida y señala discrepancias con sus requisitos.',
  },
  {
    id: 'payout_loop',
    titleEn: 'Payout Loop — Closed by Text',
    titleEs: 'Ciclo de pago — cerrado por mensaje de texto',
    narrationEn: 'And when your team approves a reimbursement, Angel closes the loop by text — payment issued, or a secure link to log in for payment details.',
    narrationEs: 'Y cuando su equipo aprueba un reembolso, Angel cierra el proceso mediante un mensaje de texto — pago emitido, o un enlace seguro para ver los detalles del pago.',
  },
];

function sanitizeRef(ref) {
  return String(ref || '').replace(/[^A-Za-z0-9-]/g, '_');
}

/**
 * Build and persist the sequenced tour state for this call, keyed to the
 * claim ref (falls back to callSid). Idempotent — a call that revisits the
 * trigger point (e.g. a retry) does not re-order or duplicate the sequence.
 */
function triggerTour(session, opts = {}) {
  if (session.dashboardTourTriggered && session.dashboardTourState) {
    return session.dashboardTourState;
  }
  const lang = session.language === 'es' ? 'es' : 'en';
  const ref = session.claimRef || session.callSid || 'TOUR-' + Date.now();
  const state = {
    ref: String(ref),
    callSid: session.callSid || null,
    language: lang,
    triggeredAt: new Date().toISOString(),
    steps: TOUR_STEPS.map((s, i) => ({
      order: i + 1,
      id: s.id,
      title: lang === 'es' ? s.titleEs : s.titleEn,
      narration: lang === 'es' ? s.narrationEs : s.narrationEn,
    })),
  };

  const transcriptDir = opts.transcriptDir || '.';
  const dir = path.join(transcriptDir, TOUR_DIR);
  const filePath = path.join(dir, sanitizeRef(state.ref) + '.json');
  try {
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(filePath, JSON.stringify(state, null, 2), 'utf8');
  } catch (e) {
    console.error('[DASHBOARD TOUR ERROR] write failed for ' + state.ref + ': ' + e.message);
  }

  const base = (opts.publicUrl || process.env.PUBLIC_URL || '').replace(/\/+$/, '');
  const url = base + '/tour/' + encodeURIComponent(state.ref);

  session.dashboardTourTriggered = true;
  session.dashboardTourState = state;
  session.dashboardTourUrl = url;
  return state;
}

/** Load a previously triggered tour state. Returns null when not found. */
function loadTourState(ref, transcriptDir) {
  if (!VALID_REF.test(String(ref || ''))) return null;
  const filePath = path.join(transcriptDir || '.', TOUR_DIR, sanitizeRef(ref) + '.json');
  try {
    if (fs.existsSync(filePath)) {
      const state = JSON.parse(fs.readFileSync(filePath, 'utf8'));
      // A truncated/foreign file without a steps array is not a tour.
      if (state && Array.isArray(state.steps)) return state;
      console.error('[DASHBOARD TOUR WARNING] malformed tour state for ' + ref + ': no steps array');
    }
  } catch (e) {
    console.error('[DASHBOARD TOUR WARNING] corrupt tour state for ' + ref + ': ' + e.message);
  }
  return null;
}

function esc(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

const SVG_DOT = '<svg width="10" height="10" viewBox="0 0 10 10" fill="currentColor" aria-hidden="true" focusable="false"><circle cx="5" cy="5" r="4"/></svg>';

const PAGE_STRINGS = {
  en: { title: 'Dashboard Tour', brand: 'Agent Angel Auto Claims', sub: 'The walk-through promised on your call', stepOf: 'Step', of: 'of', prev: 'Back', next: 'Next', footer: 'This page is private to this call. Do not share the link.' },
  es: { title: 'Recorrido del panel', brand: 'Agent Angel Auto Claims', sub: 'El recorrido prometido durante su llamada', stepOf: 'Paso', of: 'de', prev: 'Atrás', next: 'Siguiente', footer: 'Esta página es privada para esta llamada. No comparta el enlace.' },
};

/**
 * Render the sequenced tour page. Steps are ordered exactly as triggered;
 * client-side JS (inline, no remote script origin) walks through them with
 * Prev/Next controls and a 6s auto-advance, matching the call's language.
 * Brand law: light surface, sapphire/navy accents, no neon/glow, inline SVG
 * only — no literal arrow/check glyphs.
 */
function renderTourPage(state, lang) {
  const pageLang = lang === 'es' ? 'es' : 'en';
  const T = PAGE_STRINGS[pageLang];
  const steps = state.steps || [];

  const stepsJson = JSON.stringify(steps.map(s => ({ title: s.title, narration: s.narration })));

  return '<!doctype html>\n<html lang="' + pageLang + '">\n<head>\n<meta charset="utf-8">\n' +
    '<meta name="viewport" content="width=device-width, initial-scale=1">\n' +
    '<meta name="robots" content="noindex, nofollow">\n' +
    '<title>' + esc(T.title) + ' · ' + esc(T.brand) + '</title>\n' +
    '<style>\n' +
    ':root{--bg:#EEF0F4;--panel:#FFFFFF;--ink:#0F172A;--ink70:#3F4A5F;--ink45:#6B7489;--sap:#3b82f6;--sap-d:#2563EB;--navy:#172554;--sap-l:#EAF1FE;--line:#DCE0E8;--display:Barlow,Arial,sans-serif;--sans:"Public Sans",Arial,sans-serif}\n' +
    '*{box-sizing:border-box;margin:0;padding:0}\n' +
    'body{background:var(--bg);color:var(--ink);font-family:var(--sans);line-height:1.55;padding:24px 16px}\n' +
    '.wrap{max-width:640px;margin:0 auto}\n' +
    '.brand{font-family:var(--display);font-weight:700;color:var(--navy);font-size:15px;letter-spacing:.04em;text-transform:uppercase}\n' +
    'h1{font-family:var(--display);font-weight:700;font-size:26px;margin-top:4px}\n' +
    '.sub{color:var(--ink70);font-size:14px;margin-top:2px;margin-bottom:18px}\n' +
    '.panel{background:var(--panel);border:1px solid var(--line);border-radius:12px;padding:22px}\n' +
    '.counter{color:var(--ink45);font-size:13px;font-weight:600;margin-bottom:8px}\n' +
    '.stitle{font-family:var(--display);font-weight:600;font-size:19px;color:var(--navy);margin-bottom:10px}\n' +
    '.snarr{font-size:15px;color:var(--ink70)}\n' +
    '.dots{display:flex;gap:6px;margin:18px 0;color:var(--line)}\n' +
    '.dots .on{color:var(--sap)}\n' +
    '.controls{display:flex;justify-content:space-between;gap:10px;margin-top:20px}\n' +
    'button{font-family:var(--sans);font-weight:600;font-size:14px;border-radius:8px;padding:10px 16px;border:1px solid var(--line);background:var(--panel);color:var(--navy);cursor:pointer}\n' +
    'button.primary{background:var(--sap);color:#fff;border-color:var(--sap)}\n' +
    'button:disabled{opacity:.45;cursor:default}\n' +
    'footer{color:var(--ink45);font-size:12px;text-align:center;margin-top:20px}\n' +
    '</style>\n</head>\n<body>\n<div class="wrap">\n' +
    '<div class="brand">' + esc(T.brand) + '</div>\n' +
    '<h1>' + esc(T.title) + '</h1>\n' +
    '<div class="sub">' + esc(T.sub) + '</div>\n' +
    '<div class="panel">\n' +
    '<div class="counter" id="counter"></div>\n' +
    '<div class="stitle" id="stitle"></div>\n' +
    '<div class="snarr" id="snarr"></div>\n' +
    '<div class="dots" id="dots"></div>\n' +
    '<div class="controls">\n' +
    '<button id="prevBtn">' + esc(T.prev) + '</button>\n' +
    '<button id="nextBtn" class="primary">' + esc(T.next) + '</button>\n' +
    '</div>\n</div>\n' +
    '<footer>' + esc(T.footer) + '</footer>\n</div>\n' +
    '<script>\n' +
    '(function(){\n' +
    'var steps = ' + stepsJson + ';\n' +
    'var i = 0;\n' +
    'var counterEl = document.getElementById("counter");\n' +
    'var titleEl = document.getElementById("stitle");\n' +
    'var narrEl = document.getElementById("snarr");\n' +
    'var dotsEl = document.getElementById("dots");\n' +
    'var prevBtn = document.getElementById("prevBtn");\n' +
    'var nextBtn = document.getElementById("nextBtn");\n' +
    'function render(){\n' +
    '  counterEl.textContent = ' + JSON.stringify(T.stepOf) + ' + " " + (i+1) + " " + ' + JSON.stringify(T.of) + ' + " " + steps.length;\n' +
    '  titleEl.textContent = steps[i].title;\n' +
    '  narrEl.textContent = steps[i].narration;\n' +
    '  dotsEl.innerHTML = steps.map(function(_, idx){ return idx === i ? \'<span class="on">' + SVG_DOT + '</span>\' : \'<span>' + SVG_DOT + '</span>\'; }).join("");\n' +
    '  prevBtn.disabled = i === 0;\n' +
    '  nextBtn.textContent = (i === steps.length - 1) ? "–" : ' + JSON.stringify(T.next) + ';\n' +
    '  nextBtn.disabled = i === steps.length - 1;\n' +
    '}\n' +
    'prevBtn.addEventListener("click", function(){ if (i > 0) { i--; render(); } });\n' +
    'nextBtn.addEventListener("click", function(){ if (i < steps.length - 1) { i++; render(); } });\n' +
    'var timer = setInterval(function(){ if (i < steps.length - 1) { i++; render(); } else { clearInterval(timer); } }, 6000);\n' +
    'render();\n' +
    '})();\n' +
    '</script>\n</body>\n</html>';
}

const TOUR_PATH = /^\/tour\/([^/]+)\/?$/;

/**
 * Handle GET /tour/:ref[?lang=en|es]. Returns true when the request was
 * handled (response ended), false otherwise — same contract as
 * post_call_dashboard.js's handleDashboardRequest.
 */
function handleTourRequest(req, res, parsedUrl, ctx = {}) {
  const m = TOUR_PATH.exec(parsedUrl.pathname || '');
  if (!m || req.method !== 'GET') return false;
  // Malformed percent-encoding (e.g. /tour/%E0%A4%A) makes decodeURIComponent
  // throw URIError — answer 400 instead of letting it escape the handler.
  let ref;
  try {
    ref = decodeURIComponent(m[1]);
  } catch (e) {
    res.writeHead(400, { 'Content-Type': 'text/plain' });
    res.end('Bad Request');
    return true;
  }
  const state = loadTourState(ref, ctx.transcriptDir);
  if (!state) {
    res.writeHead(404, { 'Content-Type': 'text/plain' });
    res.end('Not Found');
    return true;
  }
  const langOverride = (parsedUrl.query && parsedUrl.query.lang) || '';
  const lang = (langOverride === 'en' || langOverride === 'es') ? langOverride : state.language;
  res.writeHead(200, {
    'Content-Type': 'text/html; charset=utf-8',
    'Cache-Control': 'private, no-store',
    'Referrer-Policy': 'no-referrer',
    'X-Robots-Tag': 'noindex, nofollow',
  });
  res.end(renderTourPage(state, lang));
  return true;
}

module.exports = {
  TOUR_STEPS,
  triggerTour,
  loadTourState,
  renderTourPage,
  handleTourRequest,
};
