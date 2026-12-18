// api/lead.js — Vercel serverless lead capture for the agentangel.io apex "Request Beta Access" form
// (AAIO-APEX-BETA-FORM-DISCARDS-LEADS-01). Same durable store + contract as the claims UAT
// endpoint (CLAIMS-LEADCAP-01): each valid lead is committed as a JSON file to the PRIVATE GitHub
// repo joshuadshipman/dhv-leads (path leads/apex/<utc-ts>-<rand>.json) via the GitHub contents API,
// authenticated with the LEADS_GITHUB_TOKEN project env var (must be set on the apex Vercel project
// before go-live — until then this endpoint answers 503 and the form shows the phone fallback).
// Retrieval: `gh api repos/joshuadshipman/dhv-leads/contents/leads/apex`.
//
// FAIL-LOUD LAW: ok:true (HTTP 200) is returned ONLY after the lead is durably stored (GitHub 201,
// or the local JSON file written when LEADS_LOCAL_DIR is set — local dev/test mailbox only).
// On store failure a [LEAD-STORE-FAILED] line is logged (ephemeral rescue copy, NOT persistence)
// and the client gets a 5xx so the form shows the honest error + both tel: numbers.
// No outbound send of any kind. $0: no paid services, no dependencies. CommonJS.
//
// PASS 4 HARDENING (COS-FILE-AUDIT-SERIES-C-AGENTANGEL-IO-API-LEAD-2EF7-04): the form sits behind a
// voice-agent → web handoff, so field text often originates from noisy speech-to-text transcripts
// (interrupted speech, mid-sentence digit corrections, EN/ES code-switching, roadside background
// noise, SMB price-objection ranting). That text is untrusted: it is sanitized before it is ever
// stored or logged, so garbled transcripts can't inject control/escape sequences into the JSON
// lead record or forge extra log lines, and an oversized adversarial transcript can't exhaust
// server memory via the raw-body accumulator.

const fs = require('fs');
const nodePath = require('path');

const REPO = 'joshuadshipman/dhv-leads';
const MAX_BODY_BYTES = 64 * 1024; // generous ceiling for a noisy multi-field transcript, not a DoS sink
const LANGUAGE_ALLOWLIST = new Set(['en', 'es', 'en-us', 'es-mx', 'es-us']);

// Strip control/escape characters (NUL, ANSI CSI, CR/LF, other C0/C1) that a garbled speech-to-text
// transcript or an adversarial caller could use to inject fake fields into stored JSON or forge
// extra lines in the [LEAD] / [LEAD-STORE-FAILED] log output. Printable Unicode (including Spanish
// accents from EN/ES code-switching) passes through untouched.
function sanitizeText(value) {
  // eslint-disable-next-line no-control-regex
  return String(value).replace(/[\x00-\x1F\x7F\u001b]/g, ' ').replace(/\s+/g, ' ').trim();
}

function normalizeLanguage(raw) {
  const v = sanitizeText(raw || 'en').toLowerCase().slice(0, 16);
  return LANGUAGE_ALLOWLIST.has(v) ? v : 'en';
}

module.exports = async (req, res) => {
  res.setHeader('Content-Type', 'application/json');

  if (req.method !== 'POST') {
    res.statusCode = 405;
    res.setHeader('Allow', 'POST');
    return res.end(JSON.stringify({ ok: false, error: 'method_not_allowed' }));
  }

  let body = req.body;
  if (body == null) {
    let raw = '';
    let overLimit = false;
    try {
      for await (const chunk of req) {
        raw += chunk;
        if (raw.length > MAX_BODY_BYTES) {
          overLimit = true;
          break;
        }
      }
      body = overLimit ? null : JSON.parse(raw);
    } catch (_e) {
      body = null;
    }
    if (overLimit) {
      res.statusCode = 413;
      return res.end(JSON.stringify({ ok: false, error: 'payload_too_large' }));
    }
  } else if (typeof body === 'string') {
    if (body.length > MAX_BODY_BYTES) {
      res.statusCode = 413;
      return res.end(JSON.stringify({ ok: false, error: 'payload_too_large' }));
    }
    try { body = JSON.parse(body); } catch (_e) { body = null; }
  }

  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    res.statusCode = 400;
    return res.end(JSON.stringify({ ok: false, error: 'invalid_json' }));
  }

  const email = sanitizeText(body.email || '').slice(0, 320);
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    res.statusCode = 400;
    return res.end(JSON.stringify({ ok: false, error: 'invalid_email' }));
  }

  const lead = {
    ts: new Date().toISOString(),
    form: sanitizeText(body.form || 'apex-beta').slice(0, 64),
    page: sanitizeText(body.page || '').slice(0, 256),
    email,
    company: sanitizeText(body.company || '').slice(0, 256),
    volume: sanitizeText(body.volume || '').slice(0, 64),
    language: normalizeLanguage(body.language),
    client_ts: sanitizeText(body.ts || '').slice(0, 64),
    ip: sanitizeText(req.headers['x-forwarded-for'] || '').split(',')[0].trim(),
    ua: sanitizeText(req.headers['user-agent'] || '').slice(0, 256)
  };

  const fileName = lead.ts.replace(/[:.]/g, '-') + '-' + Math.random().toString(36).slice(2, 8) + '.json';

  // Local JSONL sink — dev/test only
  const sinkPath = process.env.LEADS_SINK_PATH;
  if (sinkPath) {
    const id = 'lead-' + Date.now() + '-' + Math.random().toString(36).slice(2, 8);
    const rec = { id, ...lead, call_volume: sanitizeText(body.call_volume || body.volume || '') };
    try {
      fs.mkdirSync(nodePath.dirname(sinkPath), { recursive: true });
      fs.appendFileSync(sinkPath, JSON.stringify(rec) + '\n', 'utf8');
    } catch (e) {
      console.log('[LEAD-STORE-FAILED] sink store error ' + (e && e.message) + ' lead=' + JSON.stringify(lead));
      res.statusCode = 502;
      return res.end(JSON.stringify({ ok: false, error: 'sink_write_failed' }));
    }
    res.statusCode = 200;
    return res.end(JSON.stringify({ ok: true, id, sink: sinkPath }));
  }

  // Local JSON mailbox — dev/test only; never set on the Vercel project.
  const localDir = process.env.LEADS_LOCAL_DIR;
  if (localDir) {
    try {
      fs.mkdirSync(localDir, { recursive: true });
      fs.writeFileSync(nodePath.join(localDir, fileName), JSON.stringify(lead, null, 2), 'utf8');
    } catch (e) {
      console.log('[LEAD-STORE-FAILED] local store error ' + (e && e.message) + ' lead=' + JSON.stringify(lead));
      res.statusCode = 502;
      return res.end(JSON.stringify({ ok: false, error: 'store_failed' }));
    }
    res.statusCode = 200;
    return res.end(JSON.stringify({ ok: true, id: fileName }));
  }

  const token = process.env.LEADS_GITHUB_TOKEN;
  if (!token) {
    console.log('[LEAD-STORE-FAILED] no LEADS_GITHUB_TOKEN — durable store unconfigured: ' + JSON.stringify(lead));
    res.statusCode = 503;
    return res.end(JSON.stringify({ ok: false, error: 'store_unconfigured' }));
  }

  const path = 'leads/apex/' + fileName;

  try {
    const gh = await fetch('https://api.github.com/repos/' + REPO + '/contents/' + path, {
      method: 'PUT',
      headers: {
        'Authorization': 'Bearer ' + token,
        'Accept': 'application/vnd.github+json',
        'User-Agent': 'agentangel-apex-leadcap',
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        message: 'lead: ' + lead.form + ' ' + lead.email,
        content: Buffer.from(JSON.stringify(lead, null, 2), 'utf8').toString('base64')
      })
    });

    if (gh.status !== 201) {
      const detail = await gh.text().catch(() => '');
      console.log('[LEAD-STORE-FAILED] github store failed ' + gh.status + ' ' + detail.slice(0, 200) + ' lead=' + JSON.stringify(lead));
      res.statusCode = 502;
      return res.end(JSON.stringify({ ok: false, error: 'store_failed' }));
    }
  } catch (e) {
    console.log('[LEAD-STORE-FAILED] github store error ' + (e && e.message) + ' lead=' + JSON.stringify(lead));
    res.statusCode = 502;
    return res.end(JSON.stringify({ ok: false, error: 'store_failed' }));
  }

  console.log('[LEAD] stored ' + path + ' ' + JSON.stringify(lead));
  res.statusCode = 200;
  return res.end(JSON.stringify({ ok: true, id: fileName }));
};
