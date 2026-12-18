/**
 * DEMO-DOD-06 (D8) — Post-call link sender
 * =========================================
 * At call end, delivers the caller their private dashboard link
 * (/call/:callSid?t=<token>, built by post_call_dashboard.recordCallArtifacts).
 *
 * Channel truth (2026-08-20, stated honestly):
 *   - SMS: the 469 line's A2P campaign is IN_PROGRESS, not approved — outbound
 *     SMS does NOT deliver yet. The SMS path is coded but DISABLED by default
 *     (POSTCALL_SMS_ENABLED=true to arm once A2P approves). Any failure or
 *     skip logs LOUD and is recorded as NOT sent — this module never claims
 *     an SMS was sent unless Twilio's API accepted it (2xx + a MessageSid),
 *     and even then reports ACCEPTED_BY_TWILIO, not DELIVERED.
 *   - EMAIL: the working path. Uses nodemailer (gmail transport, same
 *     EMAIL_USER/EMAIL_APP_PASSWORD pattern as E_Commerce_Daemon) WHEN the
 *     package is resolvable and creds exist. On the Cloud Run voice container
 *     nodemailer is NOT installed and voice calls capture no email address —
 *     so absent a transport or recipient the send is queued to a local OUTBOX
 *     (TRANSCRIPT_DIR/outbox/outbox.jsonl) with status QUEUED_NO_TRANSPORT /
 *     QUEUED_NO_RECIPIENT, exposed read-only at GET /outbox?t=<OUTBOX_TOKEN>.
 *     That is a QUEUE, not a send, and is reported as such.
 *
 * Bilingual per the call's language field (SPANISH PARITY law).
 * Zero hard npm dependencies; nodemailer is loaded lazily and optionally.
 */

const https = require('https');
const tls = require('tls');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const OUTBOX_DIR = 'outbox';
const OUTBOX_FILE = 'outbox.jsonl';

// An AggregateError (dual-stack ECONNREFUSED) has an EMPTY .message — a loud
// failure log must never print nothing.
function errText(e) {
  if (!e) return 'unknown error';
  if (e.message) return e.message;
  if (e.errors && e.errors.length) return e.errors.map(x => x.message || x.code || String(x)).join('; ');
  return e.code || String(e);
}

const SPECIALIST_BRAND_MAP = {
  claims: {
    specialist: 'claims',
    brandEn: 'Agent Angel Auto Claims',
    brandEs: 'Agent Angel Auto Claims',
    isClaims: true,
    refLabelEn: 'claim',
    refLabelEs: 'reclamo',
    portalUrl: 'https://aaio-claims-uat.vercel.app'
  },
  plumbing: {
    specialist: 'plumbing',
    brandEn: 'AgentAngel Plumbing',
    brandEs: 'AgentAngel Plomería',
    isClaims: false,
    refLabelEn: 'job',
    refLabelEs: 'servicio',
    portalUrl: 'https://agentangel.io/plumbing'
  },
  hvac: {
    specialist: 'hvac',
    brandEn: 'AgentAngel HVAC',
    brandEs: 'AgentAngel HVAC',
    isClaims: false,
    refLabelEn: 'job',
    refLabelEs: 'servicio',
    portalUrl: 'https://agentangel.io/hvac'
  },
  electrical: {
    specialist: 'electrical',
    brandEn: 'AgentAngel Electrical',
    brandEs: 'AgentAngel Electricidad',
    isClaims: false,
    refLabelEn: 'job',
    refLabelEs: 'servicio',
    portalUrl: 'https://agentangel.io/electrical'
  },
  roofing: {
    specialist: 'roofing',
    brandEn: 'AgentAngel Roofing',
    brandEs: 'AgentAngel Techos',
    isClaims: false,
    refLabelEn: 'job',
    refLabelEs: 'servicio',
    portalUrl: 'https://agentangel.io/roofing'
  },
  support: {
    specialist: 'support',
    brandEn: 'AgentAngel Support',
    brandEs: 'AgentAngel Soporte',
    isClaims: false,
    refLabelEn: 'ticket',
    refLabelEs: 'caso',
    portalUrl: 'https://agentangel.io'
  }
};

function resolveSpecialistBrand(record = {}, fromNumber = '') {
  const lang = record && record.language === 'es' ? 'es' : 'en';
  const rawSpec = String((record && (record.specialist || record.trade || record.vertical)) || '').trim().toLowerCase();
  const didRaw = String((record && (record.to || record.calledNumber || record.did)) || fromNumber || '').replace(/\D+/g, '');

  let key = null;
  if (rawSpec) {
    if (rawSpec === 'plumber' || rawSpec === 'plumbing' || rawSpec === 'plomeria') key = 'plumbing';
    else if (rawSpec === 'auto_claims' || rawSpec === 'claims' || rawSpec === 'fnol') key = 'claims';
    else if (rawSpec === 'hermes' || rawSpec === 'cos' || rawSpec === 'support') key = 'support';
    else if (SPECIALIST_BRAND_MAP[rawSpec]) key = rawSpec;
    else {
      const title = rawSpec.replace(/[_-]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
      return {
        specialist: rawSpec,
        brandLabel: `AgentAngel ${title}`,
        brandEn: `AgentAngel ${title}`,
        brandEs: `AgentAngel ${title}`,
        isClaims: false,
        refLabelEn: 'job',
        refLabelEs: 'servicio',
        portalUrl: 'https://agentangel.io'
      };
    }
  } else if (didRaw.endsWith('7543342877')) {
    key = 'plumbing';
  } else if (didRaw.endsWith('7542917994')) {
    key = 'hvac';
  } else if (didRaw.endsWith('9723099156')) {
    key = 'support';
  } else if (didRaw.endsWith('8444166167')) {
    key = 'roofing';
  } else {
    key = 'claims';
  }

  const entry = SPECIALIST_BRAND_MAP[key] || SPECIALIST_BRAND_MAP.claims;
  return Object.assign({}, entry, {
    brandLabel: lang === 'es' ? entry.brandEs : entry.brandEn
  });
}

function buildProspectLink(record = {}, brandInput = null) {
  /* ZZ15_ZERO_URL_PII_PROSPECT_LINK */
  const brand = brandInput || resolveSpecialistBrand(record);
  const rawToken = String(record.token || '');
  const token = rawToken.startsWith('EXEC-')
    ? rawToken
    : ('EXEC-' + (rawToken ? rawToken.slice(0, 12).toUpperCase() : crypto.randomBytes(6).toString('hex').toUpperCase()));
  if (!brand.isClaims) {
    let base = process.env.TRADES_PROSPECT_PORTAL_URL || brand.portalUrl || 'https://agentangel.io/plumbing';
    base = base.replace(new RegExp('/+$'), '');
    const jobRef = encodeURIComponent(record.jobRef || record.ref || 'JOB-101');
    return {
      token,
      url: `${base}?token=${encodeURIComponent(token)}&specialist=${encodeURIComponent(brand.specialist)}&ref=${jobRef}`
    };
  }
  const callSidEnc = encodeURIComponent(record.callSid || record.claimRef || 'CALL');
  let base = process.env.PROSPECT_PORTAL_URL || 'https://aiaa-claims-preview-2026.vercel.app';
  base = base.replace(new RegExp('/+$'), '');
  return {
    token,
    url: `${base}/call/${callSidEnc}?t=${encodeURIComponent(token)}`
  };
}

// ---- Message copy (EN/ES) ----------------------------------------------------
// TCPA COMPLIANCE NOTE: Intake & service summary SMS must remain strictly informational / transactional.
// Bundling promotional, marketing, or upsell copy (e.g. executive portals, price cards) transforms
// the communication into marketing and triggers prior express written consent requirements.
const MESSAGES = {
  en: {
    smsBody: (ref, link, brand = SPECIALIST_BRAND_MAP.claims) =>
      brand.isClaims
        ? 'Agent Angel Auto Claims: Your intake summary is ready at ' + link + '. Reply STOP to unsubscribe.'
        : brand.brandEn + ': Your call summary is ready at ' + link + '. Reply STOP to unsubscribe.',
    emailSubject: (ref, brand = SPECIALIST_BRAND_MAP.claims) =>
      brand.isClaims
        ? 'Your Agent Angel call summary' + (ref ? ' — claim ' + ref : '')
        : 'Your ' + brand.brandEn + ' call summary' + (ref ? ' — ' + brand.refLabelEn + ' ' + ref : ''),
    emailBody: (ref, link, prospect, includePromo = false, brand = SPECIALIST_BRAND_MAP.claims) =>
      brand.isClaims
        ? 'Thank you for your call to Agent Angel Auto Claims.\n\nYour complete preliminary call summary' + (ref ? ' for claim ' + ref : '') + ' is ready at:\n' + link + (includePromo && prospect ? ('\n\nExecutive Onboarding & LAE ROI Calculator (Access Code ' + prospect.token + '):\n' + prospect.url) : '') + '\n\nAgent Angel Auto Claims'
        : 'Thank you for your call to ' + brand.brandEn + '.\n\nYour complete call summary' + (ref ? ' for ' + brand.refLabelEn + ' ' + ref : '') + ' is ready at:\n' + link + (includePromo && prospect ? ('\n\nOwner Dispatch & Call Summary Portal (Access Code ' + prospect.token + '):\n' + prospect.url) : '') + '\n\n' + brand.brandEn,
  },
  es: {
    smsBody: (ref, link, brand = SPECIALIST_BRAND_MAP.claims) =>
      brand.isClaims
        ? 'Agent Angel Auto Claims: Su resumen de reclamo está disponible en ' + link + '. Responda STOP para cancelar.'
        : brand.brandEs + ': Su resumen de llamada está disponible en ' + link + '. Responda STOP para cancelar.',
    emailSubject: (ref, brand = SPECIALIST_BRAND_MAP.claims) =>
      brand.isClaims
        ? 'Resumen de su llamada con Agent Angel' + (ref ? ' — reclamo ' + ref : '')
        : 'Resumen de su llamada con ' + brand.brandEs + (ref ? ' — ' + brand.refLabelEs + ' ' + ref : ''),
    emailBody: (ref, link, prospect, includePromo = false, brand = SPECIALIST_BRAND_MAP.claims) =>
      brand.isClaims
        ? 'Gracias por su llamada a Agent Angel Auto Claims.\n\nEl resumen preliminar completo de su llamada' + (ref ? ' para el reclamo ' + ref : '') + ' está listo en:\n' + link + (includePromo && prospect ? ('\n\nPortal Ejecutivo y Calculadora ROI (Código ' + prospect.token + '):\n' + prospect.url) : '') + '\n\nAgent Angel Auto Claims'
        : 'Gracias por su llamada a ' + brand.brandEs + '.\n\nEl resumen completo de su llamada' + (ref ? ' para el ' + brand.refLabelEs + ' ' + ref : '') + ' está listo en:\n' + link + (includePromo && prospect ? ('\n\nPortal de Despacho y Resumen (Código ' + prospect.token + '):\n' + prospect.url) : '') + '\n\n' + brand.brandEs,
  },
};

function buildMessages(record = {}, link, fromNumber = '') {
  const lang = record.language === 'es' ? 'es' : 'en';
  const brand = resolveSpecialistBrand(record, fromNumber);
  const M = MESSAGES[lang];
  const ref = brand.isClaims ? (record.claimRef || '') : (record.jobRef || record.ref || '');
  const includePromo = Boolean(record.mode === 'demo' || record.mode === 'sales' || record.mode === 'composite' || record.includeMarketingLink === true);
  const prospect = includePromo ? buildProspectLink(record, brand) : null;
  return {
    specialist: brand.specialist,
    brandLabel: brand.brandLabel,
    language: lang,
    prospect,
    sms: M.smsBody(ref, link, brand),
    emailSubject: M.emailSubject(ref, brand),
    emailBody: M.emailBody(ref, link, prospect, includePromo, brand),
  };
}

// ---- SMS via Twilio REST (zero-dep). DISABLED until A2P approves. ------------
function sendSmsViaTwilioSingle({ to, from, messagingServiceSid, body }) {
  return new Promise((resolve, reject) => {
    let sid = process.env.TWILIO_ACCOUNT_SID;
    let token = process.env.TWILIO_AUTH_TOKEN;
    if (from && (from.includes('9723099156') || from === process.env.TWILIO_PHONE_NUMBER_972)) {
      if (process.env.TWILIO_ACCOUNT_SID_972 && process.env.TWILIO_AUTH_TOKEN_972) {
        sid = process.env.TWILIO_ACCOUNT_SID_972;
        token = process.env.TWILIO_AUTH_TOKEN_972;
      }
    }
    if (!sid || !token) return reject(new Error('TWILIO creds missing'));
    const payload = { To: to, Body: body };
    if (messagingServiceSid) {
      payload.MessagingServiceSid = messagingServiceSid;
    }
    if (from) {
      payload.From = from;
    }
    const form = new URLSearchParams(payload).toString();
    const req = https.request({
      hostname: process.env.TWILIO_API_HOST || 'api.twilio.com',
      port: process.env.TWILIO_API_PORT || 443,
      path: '/2010-04-01/Accounts/' + sid + '/Messages.json',
      method: 'POST',
      headers: {
        Authorization: 'Basic ' + Buffer.from(sid + ':' + token).toString('base64'),
        'Content-Type': 'application/x-www-form-urlencoded',
        'Content-Length': Buffer.byteLength(form),
      },
    }, (res) => {
      let b = '';
      res.on('data', d => b += d);
      res.on('end', () => {
        if (res.statusCode >= 200 && res.statusCode < 300) {
          try { resolve(JSON.parse(b)); } catch (e) { reject(new Error('Twilio response parse: ' + e.message)); }
        } else {
          reject(new Error('Twilio HTTP ' + res.statusCode + ': ' + b.slice(0, 300)));
        }
      });
    });
    req.setTimeout(15000, () => req.destroy(new Error('Twilio API timeout')));
    req.on('error', reject);
    req.write(form);
    req.end();
  });
}

function fetchTwilioMessageStatus(msgSid, from) {
  return new Promise((resolve) => {
    let sid = process.env.TWILIO_ACCOUNT_SID;
    let token = process.env.TWILIO_AUTH_TOKEN;
    if (from && (from.includes('9723099156') || from === process.env.TWILIO_PHONE_NUMBER_972)) {
      if (process.env.TWILIO_ACCOUNT_SID_972 && process.env.TWILIO_AUTH_TOKEN_972) {
        sid = process.env.TWILIO_ACCOUNT_SID_972;
        token = process.env.TWILIO_AUTH_TOKEN_972;
      }
    }
    if (!sid || !token || !msgSid) return resolve(null);
    const req = https.request({
      hostname: process.env.TWILIO_API_HOST || 'api.twilio.com',
      port: process.env.TWILIO_API_PORT || 443,
      path: '/2010-04-01/Accounts/' + sid + '/Messages/' + encodeURIComponent(msgSid) + '.json',
      method: 'GET',
      headers: {
        Authorization: 'Basic ' + Buffer.from(sid + ':' + token).toString('base64'),
      },
    }, (res) => {
      let b = '';
      res.on('data', d => b += d);
      res.on('end', () => {
        try { resolve(JSON.parse(b)); } catch (_) { resolve(null); }
      });
    });
    req.setTimeout(5000, () => { req.destroy(); resolve(null); });
    req.on('error', () => resolve(null));
    req.end();
  });
}

function checkSmsComplianceGate(to, opts = {}) {
  try {
    const smsInbound = require('./sms_inbound_engine');
    const dir = opts.transcriptDir || process.env.TRANSCRIPT_DIR || '';
    if (smsInbound && typeof smsInbound.isOptedOut === 'function' && smsInbound.isOptedOut(dir, to)) {
      return { allowed: false, reason: 'OPTED_OUT_STOP_LEDGER' };
    }
  } catch (e) {
    return { allowed: false, reason: 'CONSENT_LEDGER_ERROR' };
  }
  try {
    const smsOutbound = require('./sms_outbound_sender');
    if (smsOutbound && typeof smsOutbound.checkQuietHours === 'function' && opts.enforceQuietHours !== false) {
      const qh = smsOutbound.checkQuietHours({
        now: opts.now,
        recipientTimezone: opts.recipientTimezone || opts.timezone || 'America/Chicago'
      });
      if (qh && (qh.isQuietHours === true || qh.allowed === false)) {
        return { allowed: false, reason: qh.reason || 'QUIET_HOURS_SUPPRESSED' };
      }
    }
  } catch (_) {}
  return { allowed: true, reason: 'COMPLIANT' };
}

async function sendSmsViaTwilio({ to, from, body, transcriptDir, enforceQuietHours = true, allowCrossDidCascade = false }) {
  const preCheck = checkSmsComplianceGate(to, { transcriptDir, enforceQuietHours });
  if (!preCheck.allowed) {
    throw new Error(`[SMS COMPLIANCE BLOCKED] ${preCheck.reason} for ${to}`);
  }
  // If mock/test host is active, send direct single request
  if (process.env.TWILIO_API_HOST && process.env.TWILIO_API_HOST !== 'api.twilio.com') {
    return sendSmsViaTwilioSingle({ to, from, body });
  }
  const mgSid = process.env.TWILIO_MESSAGING_SERVICE_SID || 'MGeeada416b6c3508af11c43abce49ca72';
  const a2pSenders = ['+14699166767', '+17543342877', '+17542917994', '+18326647397', '+17375207260', '+14304432269'];
  const primaryFrom = (from && !from.includes('8444166167') && !from.includes('9723099156')) ? from : '+14699166767';
  const candidates = allowCrossDidCascade
    ? Array.from(new Set([primaryFrom, ...a2pSenders])).filter(num => num && num !== to)
    : [primaryFrom].filter(num => num && num !== to);

  let lastErr = null;
  for (let i = 0; i < candidates.length; i++) {
    const candidateFrom = candidates[i];
    const isPrimaryA2p = a2pSenders.includes(candidateFrom);
    try {
      const tw = await sendSmsViaTwilioSingle({
        to,
        from: candidateFrom,
        messagingServiceSid: isPrimaryA2p ? mgSid : undefined,
        body
      });
      if (tw && tw.sid && i < candidates.length - 1) {
        // Wait 1.2s to catch immediate carrier/TCR 30034/30032 rejections synchronously before returning
        await new Promise(r => setTimeout(r, 1200));
        const st = await fetchTwilioMessageStatus(tw.sid, candidateFrom);
        if (st && (st.status === 'undelivered' || st.status === 'failed' || st.error_code === 30034 || st.error_code === 30032)) {
          console.warn(`[SMS SYNC 30034 CASCADE] Msg ${tw.sid} from ${candidateFrom} failed (${st.status} / ${st.error_code}); trying next A2P pool sender...`);
          continue;
        }
        // Also arm a 2.5s async fallback across remaining pool numbers in case 30034 arrives slightly later
        const remaining = candidates.slice(i + 1);
        const t = setTimeout(async () => {
          try {
            const st2 = await fetchTwilioMessageStatus(tw.sid, candidateFrom);
            if (st2 && (st2.status === 'undelivered' || st2.status === 'failed' || st2.error_code === 30034 || st2.error_code === 30032)) {
              for (const nextFrom of remaining) {
                const retryCompliance = checkSmsComplianceGate(to, { transcriptDir, enforceQuietHours });
                if (!retryCompliance.allowed) {
                  console.warn(`[SMS ASYNC CASCADE ABORTED] ${retryCompliance.reason} for ${to}`);
                  break;
                }
                console.warn(`[SMS ASYNC 30034 CASCADE] Msg ${tw.sid} from ${candidateFrom} status=${st2.status} err=${st2.error_code}; retrying via ${nextFrom}`);
                const retryTw = await sendSmsViaTwilioSingle({
                  to,
                  from: nextFrom,
                  messagingServiceSid: a2pSenders.includes(nextFrom) ? mgSid : undefined,
                  body
                }).catch(() => null);
                if (retryTw && retryTw.sid) {
                  await new Promise(r => setTimeout(r, 1500));
                  const stRetry = await fetchTwilioMessageStatus(retryTw.sid, nextFrom);
                  if (!stRetry || (stRetry.status !== 'undelivered' && stRetry.status !== 'failed' && stRetry.error_code !== 30034)) {
                    break;
                  }
                }
              }
            }
          } catch (_) {}
        }, 2000);
        if (t && typeof t.unref === 'function') t.unref();
      }
      return tw;
    } catch (err) {
      lastErr = err;
    }
  }
  if (lastErr) throw lastErr;
  return sendSmsViaTwilioSingle({ to, from: primaryFrom, body });
}

// ---- Email via nodemailer (optional, lazy) -----------------------------------
function resolveNodemailer() {
  const candidates = [
    'nodemailer',
    'C:/Users/17549/node_modules/nodemailer',
    path.join(__dirname, 'E_Commerce_Daemon', 'node_modules', 'nodemailer'),
  ];
  for (const c of candidates) {
    try { return require(c); } catch (e) { /* keep looking */ }
  }
  return null;
}

function sendEmailViaNodemailer(nodemailer, { to, subject, body }) {
  const transporter = nodemailer.createTransport({
    service: 'gmail',
    auth: { user: process.env.EMAIL_USER, pass: process.env.EMAIL_APP_PASSWORD },
  });
  return transporter.sendMail({ from: process.env.EMAIL_USER, to, subject, text: body });
}

// ---- Pure Node TLS SMTP (zero external npm dependencies, works in alpine containers) ----
function sendEmailViaTlsSmtp({ to, subject, body }) {
  const user = process.env.EMAIL_USER || process.env.GMAIL_USER || '';
  const pass = process.env.EMAIL_APP_PASSWORD || process.env.GOOGLE_APP_PASSWORD;
  if (!user || !pass) {
    return Promise.reject(new Error('EMAIL_USER or EMAIL_APP_PASSWORD missing'));
  }
  return new Promise((resolve, reject) => {
    let resolved = false;
    const socket = tls.connect(465, 'smtp.gmail.com', () => {});
    let step = 0;
    socket.setEncoding('utf8');
    socket.setTimeout(15000, () => {
      socket.destroy();
      if (!resolved) {
        resolved = true;
        reject(new Error('SMTP connection timed out'));
      }
    });
    socket.on('data', (data) => {
      const code = parseInt(data.slice(0, 3));
      if (step === 0 && code === 220) {
        step = 1;
        socket.write('EHLO localhost\r\n');
      } else if (step === 1 && code === 250) {
        step = 2;
        socket.write('AUTH LOGIN\r\n');
      } else if (step === 2 && code === 334) {
        step = 3;
        socket.write(Buffer.from(user).toString('base64') + '\r\n');
      } else if (step === 3 && code === 334) {
        step = 4;
        socket.write(Buffer.from(pass).toString('base64') + '\r\n');
      } else if (step === 4 && code === 235) {
        step = 5;
        socket.write('MAIL FROM:<' + user + '>\r\n');
      } else if (step === 5 && code === 250) {
        step = 6;
        socket.write('RCPT TO:<' + to + '>\r\n');
      } else if (step === 6 && code === 250) {
        step = 7;
        socket.write('DATA\r\n');
      } else if (step === 7 && code === 354) {
        step = 8;
        const msg = 'From: Agent Angel <' + user + '>\r\n' +
          'To: <' + to + '>\r\n' +
          'Subject: ' + subject + '\r\n' +
          'Content-Type: text/plain; charset=utf-8\r\n\r\n' +
          body + '\r\n.\r\n';
        socket.write(msg);
      } else if (step === 8 && code === 250) {
        step = 9;
        socket.write('QUIT\r\n');
        if (!resolved) {
          resolved = true;
          resolve({ success: true, messageId: 'TLS-SMTP-' + Date.now() });
        }
      } else if (code >= 400) {
        if (!resolved) {
          resolved = true;
          reject(new Error('SMTP Error ' + data.trim()));
        }
      }
    });
    socket.on('error', (err) => {
      if (!resolved) {
        resolved = true;
        reject(err);
      }
    });
  });
}

// ---- Outbox (the honest fallback: a queue, never claimed as a send) ----------
function resolveBaseDir(dir) {
  return dir || process.env.TRANSCRIPT_DIR || (process.env.TRANSCRIPT_DIR || require('path').join(require('os').tmpdir(), 'angel_voice_data'));
}

function outboxPath(transcriptDir) {
  return path.join(resolveBaseDir(transcriptDir), OUTBOX_DIR, OUTBOX_FILE);
}

function enqueueOutbox(transcriptDir, entry) {
  const p = outboxPath(transcriptDir);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  const row = Object.assign({ id: 'OB-' + Date.now() + '-' + crypto.randomBytes(3).toString('hex'), ts: new Date().toISOString() }, entry);
  fs.appendFileSync(p, JSON.stringify(row) + '\n', 'utf8');
  return row;
}

function readOutbox(transcriptDir) {
  const p = outboxPath(transcriptDir);
  if (!fs.existsSync(p)) return [];
  return fs.readFileSync(p, 'utf8').split('\n').filter(Boolean).map((l) => {
    try { return JSON.parse(l); } catch (e) { return { corrupt: l }; }
  });
}

/**
 * Read-only outbox surface: GET /outbox?t=<OUTBOX_TOKEN>. 404 unless the
 * OUTBOX_TOKEN env is set AND matches — no open index, ever.
 * Returns true when handled.
 */
function handleOutboxRequest(req, res, parsedUrl, ctx = {}) {
  if (req.method !== 'GET' || parsedUrl.pathname !== '/outbox') return false;
  const expected = process.env.OUTBOX_TOKEN || '';
  const presented = (parsedUrl.query && parsedUrl.query.t) || '';
  const a = Buffer.from(expected), b = Buffer.from(String(presented));
  const ok = expected.length > 0 && a.length === b.length && crypto.timingSafeEqual(a, b);
  if (!ok) {
    res.writeHead(404, { 'Content-Type': 'text/plain' });
    res.end('Not Found');
    return true;
  }
  res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(readOutbox(ctx.transcriptDir || '.'), null, 2));
  return true;
}

// ---- Main entry ---------------------------------------------------------------
/**
 * Send (or honestly queue) the post-call dashboard link at call end.
 * Never throws — the call-end path must never break the call. Every channel
 * reports exactly what happened; nothing is reported sent that was not.
 *
 * @param {object} args { record, link, transcriptDir, fromNumber }
 *   record = post_call_dashboard record ({callSid, claimRef, language, from, ...})
 * @returns {Promise<object>} { link, language, sms:{status,...}, email:{status,...} }
 */
async function sendPostCallLink({ record, link, transcriptDir, fromNumber } = {}) {
  const result = { callSid: record && record.callSid, link, language: null, sms: null, email: null, preReleaseValidation: null };
  try {
    try {
      const pcd = require('./post_call_dashboard');
      if (pcd && typeof pcd.validateAndSanitizeCallReportBeforeRelease === 'function' && record) {
        const htmlPreview = typeof pcd.renderCallPage === 'function' ? pcd.renderCallPage(record, { lang: record.language || 'en', token: record.token }) : null;
        result.preReleaseValidation = pcd.validateAndSanitizeCallReportBeforeRelease(record, htmlPreview);
      }
    } catch (gateErr) {
      console.error('[PRE-RELEASE VALIDATION GATE WARNING]', errText(gateErr));
    }
    const brand = resolveSpecialistBrand(record, fromNumber);
    const msgs = buildMessages(record, link, fromNumber);
    result.specialist = msgs.specialist;
    result.brandLabel = msgs.brandLabel;
    result.language = msgs.language;
    result.prospect = msgs.prospect;

    // ---- SMS channel ----------------------------------------------------------
    // TCPA CONSENT GATE: Default disabled. Requires explicit environment arming
    // AND verifiable affirmative consent recorded from the caller during the call.
    const hasConsent = !!(record && (record.smsConsent === true || record.optInSms === true || record.hasAffirmativeConsent === true));
    /* ZZ15_ENFORCE_GATE_IN_SEND_POST_CALL */
    const gateDecision = checkSmsComplianceGate({
      to: record && record.from,
      hasAffirmativeConsent: hasConsent,
      transcriptDir,
      recipientTimezone: (record && record.timezone) || 'America/Chicago'
    });
    const smsArmed = process.env.POSTCALL_SMS_ENABLED === 'true' && hasConsent && gateDecision.allowed === true;
    const smsTo = record.from || null;

    // Consent Ledger Entry (audit and defense exhibit)
    try {
      const ledgerDir = transcriptDir || (process.env.TRANSCRIPT_DIR || require('path').join(require('os').tmpdir(), 'angel_voice_data'));
      const ledgerPath = path.join(ledgerDir, 'consent_ledger.jsonl');
      fs.mkdirSync(path.dirname(ledgerPath), { recursive: true });
      const ledgerEntry = {
        timestamp: new Date().toISOString(),
        callSid: result.callSid,
        specialist: msgs.specialist,
        to: smsTo,
        messageType: brand.isClaims ? 'TRANSACTIONAL_FNOL_SUMMARY' : 'TRANSACTIONAL_SERVICE_SUMMARY',
        hasAffirmativeConsent: hasConsent,
        smsArmed,
        postcallSmsEnabledEnv: process.env.POSTCALL_SMS_ENABLED === 'true',
        disclosureSpoken: `${msgs.brandLabel} summary link opt-in`,
      };
      fs.appendFileSync(ledgerPath, JSON.stringify(ledgerEntry) + '\n', 'utf8');
    } catch (err) {
      console.error('[CONSENT LEDGER ERROR] ' + errText(err));
    }

    if (!smsArmed) {
      const skipReason = !gateDecision.allowed
        ? gateDecision.reason
        : (!hasConsent ? 'SUPPRESSED_NO_AFFIRMATIVE_CONSENT' : 'POSTCALL_SMS_ENABLED_FALSE');
      result.sms = { status: 'SKIPPED_CONFIG', sent: false, reason: skipReason };
      console.warn('[POSTCALL SMS SKIPPED] ' + result.callSid + ': ' + skipReason);
    } else if (!smsTo) {
      result.sms = { status: 'FAILED', sent: false, reason: 'no destination number on record' };
      console.error('[POSTCALL SMS FAILED] ' + result.callSid + ': no caller number to text.');
    } else {
      try {
        let sendingNum = fromNumber || process.env.POSTCALL_SMS_FROM || process.env.TWILIO_PHONE_NUMBER || '+14699166767';
        // Twilio Error 21266 Guard: To and From cannot be identical; route via A2P-verified 754 sender.
        if (smsTo && (smsTo === sendingNum || smsTo.endsWith('9166767'))) {
          sendingNum = process.env.TWILIO_PHONE_NUMBER_754 || '+17543342877';
        }
        const tw = await sendSmsViaTwilio({ to: smsTo, from: sendingNum, body: msgs.sms, transcriptDir, enforceQuietHours: true, allowCrossDidCascade: true });
        if (!tw || !tw.sid) {
          result.sms = { status: 'FAILED_NO_MESSAGE_SID', sent: false, messageSid: null };
        } else {
          result.sms = { status: 'ACCEPTED_BY_TWILIO', sent: true, messageSid: tw.sid, note: 'accepted by API; delivery still depends on carrier/A2P' };
        }
        console.log('[POSTCALL SMS DISPATCH RESULT] ' + result.callSid + ' -> ' + smsTo + ' (msg ' + (tw.sid || '?') + ')');
      } catch (e) {
        result.sms = { status: 'FAILED', sent: false, error: errText(e) };
        console.error('[POSTCALL SMS FAILED] ' + result.callSid + ' -> ' + smsTo + ': ' + errText(e) + ' — SMS was NOT sent.');
      }
    }

    // ---- Email channel --------------------------------------------------------
    let emailTo = (record.email || process.env.POSTCALL_EMAIL_TO || '').trim();
    const nodemailer = resolveNodemailer();
    const haveCreds = !!((process.env.EMAIL_USER || process.env.GMAIL_USER) && (process.env.EMAIL_APP_PASSWORD || process.env.GOOGLE_APP_PASSWORD));
    if (!emailTo) {
      const row = enqueueOutbox(transcriptDir, {
        channel: 'email', status: 'QUEUED_NO_RECIPIENT', callSid: result.callSid,
        claimRef: record.claimRef || null, language: msgs.language, link,
        subject: msgs.emailSubject, body: msgs.emailBody,
        reason: 'voice flow captured no email address; queued for manual/agent delivery',
      });
      result.email = { status: 'QUEUED_NO_RECIPIENT', sent: false, outboxId: row.id };
      console.error('[POSTCALL EMAIL QUEUED] ' + result.callSid + ': no recipient email — queued to outbox (' + row.id + '), NOT sent.');
    } else if (!haveCreds) {
      const row = enqueueOutbox(transcriptDir, {
        channel: 'email', status: 'QUEUED_NO_TRANSPORT', callSid: result.callSid,
        claimRef: record.claimRef || null, language: msgs.language, to: emailTo, link,
        subject: msgs.emailSubject, body: msgs.emailBody,
        reason: 'EMAIL_USER/EMAIL_APP_PASSWORD not configured',
      });
      result.email = { status: 'QUEUED_NO_TRANSPORT', sent: false, outboxId: row.id };
      console.error('[POSTCALL EMAIL QUEUED] ' + result.callSid + ' -> ' + emailTo + ': no transport (' + row.reason + ') — queued to outbox (' + row.id + '), NOT sent.');
    } else {
      try {
        const info = nodemailer
          ? await sendEmailViaNodemailer(nodemailer, { to: emailTo, subject: msgs.emailSubject, body: msgs.emailBody })
          : await sendEmailViaTlsSmtp({ to: emailTo, subject: msgs.emailSubject, body: msgs.emailBody });
        result.email = { status: 'SENT', sent: true, messageId: (info && info.messageId) || null };
        console.log('[POSTCALL EMAIL SENT] ' + result.callSid + ' -> ' + emailTo);
      } catch (e) {
        const row = enqueueOutbox(transcriptDir, {
          channel: 'email', status: 'QUEUED_SEND_FAILED', callSid: result.callSid,
          claimRef: record.claimRef || null, language: msgs.language, to: emailTo, link,
          subject: msgs.emailSubject, body: msgs.emailBody, error: e.message,
        });
        result.email = { status: 'FAILED_QUEUED', sent: false, error: e.message, outboxId: row.id };
        console.error('[POSTCALL EMAIL FAILED] ' + result.callSid + ' -> ' + emailTo + ': ' + e.message + ' — queued to outbox (' + row.id + '), NOT sent.');
      }
    }
  } catch (e) {
    // Absolute backstop: never let the sender take down the call-end path.
    console.error('[POSTCALL SENDER ERROR] ' + (result.callSid || '?') + ': ' + e.message);
    result.error = e.message;
  }
  return result;
}


/* ZZ15_SHARED_SMS_COMPLIANCE_GATE */
function checkSmsComplianceGate({ to, hasAffirmativeConsent, transcriptDir, recipientTimezone, nowOverride } = {}) {
  try {
    const smsOutbound = require('./sms_outbound_sender');
    const smsIn = require('./sms_inbound_engine');
    if (!to || String(to).replace(/[^0-9]/g, '').length < 10) {
      return { allowed: false, reason: 'SUPPRESSED_INVALID_RECIPIENT' };
    }
    const dir = transcriptDir || process.env.TRANSCRIPT_DIR || path.join(require('os').tmpdir(), 'angel_voice_data');
    if (smsIn && typeof smsIn.isOptedOut === 'function' && smsIn.isOptedOut(dir, to)) {
      return { allowed: false, reason: 'SUPPRESSED_OPT_OUT_STOP_LEDGER' };
    }
    if (hasAffirmativeConsent !== true) {
      return { allowed: false, reason: 'SUPPRESSED_NO_AFFIRMATIVE_CONSENT' };
    }
    const isProd = process.env.NODE_ENV === 'production' || Boolean(process.env.K_SERVICE);
    const effectiveNow = (!isProd && nowOverride) ? new Date(nowOverride) : (nowOverride instanceof Date ? nowOverride : new Date());
    const qh = smsOutbound.checkQuietHours({
      recipientTimezone: recipientTimezone || 'America/Chicago',
      now: effectiveNow
    });
    if (!qh || qh.allowed !== true) {
      return { allowed: false, reason: (qh && qh.reason) || 'SUPPRESSED_QUIET_HOURS_2000_0800' };
    }
    return { allowed: true, reason: 'COMPLIANCE_GATE_CLEARED' };
  } catch (gateErr) {
    return { allowed: false, reason: 'SUPPRESSED_FAIL_CLOSED_GATE_ERROR:' + (gateErr && gateErr.message ? gateErr.message : 'unknown') };
  }
}

module.exports = {
  checkSmsComplianceGate,
  sendPostCallLink,
  sendSmsViaTwilio,
  resolveNodemailer,
  sendEmailViaNodemailer,
  sendEmailViaTlsSmtp,
  resolveSpecialistBrand,
  buildProspectLink,
  buildMessages,
  enqueueOutbox,
  readOutbox,
  handleOutboxRequest,
  MESSAGES,
};
