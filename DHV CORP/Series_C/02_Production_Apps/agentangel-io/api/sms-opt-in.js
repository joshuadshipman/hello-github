// api/sms-opt-in.js — SMS opt-in & TCPA consent capture for AgentAngel.io
// (AAIO-APEX-SMS-OPT-IN-FAKE-SUBMIT-01).
//
// Sink: append-only JSONL file stored locally under data/ (sms_opt_in_consents.jsonl).
// Configurable via process.env.SMS_OPT_IN_SINK_PATH.
//
// FAIL-LOUD: ok:true is returned ONLY after the local sink append write succeeds on disk.
// On write failure, returns HTTP 502 { ok: false, error: 'sink_write_failed' } so the client
// form displays the honest error fallback and the public phone lines (+1 754-334-2877 / +1 754-334-2877).
//
// Strict $0, zero third-party service dependencies, zero outbound network requests.
// CommonJS export per static/Vercel serverless /api convention.

const fs = require('fs');
const path = require('path');

// Canonical, legally-registered A2P consent disclosure. Pass 4 adversarial audit
// (COS-FILE-AUDIT-SERIES-C-SMS-OPT-IN-04) found the old code trusted a
// client-supplied body.consent_text verbatim, letting a direct-POST caller
// (bypassing the real form) overwrite the compliance record with arbitrary
// text while still flagging tcpa_consent:true. Always persist this canonical
// string server-side; never accept a client override.
const CANONICAL_CONSENT_TEXT = 'By providing your phone number and checking this box, you agree to receive conversational text messages from AgentAngel.io operated by Joshua David Shipman regarding your inquiry or demonstration request. Message frequency varies. Message and data rates may apply. Reply STOP to cancel, HELP for help. Consent is not a condition of purchase.';

// Truncates a string to at most maxLen UTF-16 code units without splitting a
// surrogate pair in half (EN/ES accented names and emoji use astral code
// points that are 2 code units wide; a naive .slice() can leave a lone
// surrogate that corrupts the JSONL record on write).
function safeTruncate(str, maxLen) {
  if (str.length <= maxLen) return str;
  let cut = maxLen;
  if (cut > 0 && cut < str.length) {
    const code = str.charCodeAt(cut - 1);
    if (code >= 0xd800 && code <= 0xdbff) cut -= 1;
  }
  return str.slice(0, cut);
}

// Rejects non-scalar input (arrays/objects) instead of letting String()
// silently coerce it (e.g. a buggy multi-turn client resubmitting a
// mid-correction phone number as ["555", "123-4567"] would otherwise become
// the literal string "555,123-4567").
function asScalarString(value) {
  if (value == null) return '';
  if (typeof value === 'object') return null;
  return String(value);
}

function resolveSinkPath() {
  if (process.env.SMS_OPT_IN_SINK_PATH) {
    return path.resolve(process.env.SMS_OPT_IN_SINK_PATH);
  }
  const candidateDirs = [
    path.resolve(process.cwd(), 'data'),
    'C:\\Users\\17549\\data',
    path.resolve(__dirname, '../../../../data'),
    path.resolve(__dirname, '../../../../../data'),
    path.resolve(__dirname, '../data')
  ];
  for (const dir of candidateDirs) {
    if (fs.existsSync(dir)) {
      return path.join(dir, 'sms_opt_in_consents.jsonl');
    }
  }
  const fallbackDir = path.resolve(process.cwd(), 'data');
  return path.join(fallbackDir, 'sms_opt_in_consents.jsonl');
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
    try {
      for await (const chunk of req) raw += chunk;
      body = JSON.parse(raw);
    } catch (_e) {
      body = null;
    }
  } else if (typeof body === 'string') {
    try {
      body = JSON.parse(body);
    } catch (_e) {
      body = null;
    }
  }

  if (!body || typeof body !== 'object') {
    res.statusCode = 400;
    return res.end(JSON.stringify({ ok: false, error: 'invalid_json' }));
  }

  const nameScalar = asScalarString(body.name);
  if (nameScalar === null) {
    res.statusCode = 400;
    return res.end(JSON.stringify({ ok: false, error: 'invalid_name' }));
  }
  // Strip non-printable/control characters AND the U+FFFD replacement
  // character (the marker noisy-roadside-audio STT engines emit for a
  // garbled token) while preserving EN/ES accented letters and other
  // unicode (Pass 4 adversarial audio audit).
  const name = safeTruncate(nameScalar.replace(/[\x00-\x1f\x7f�]/g, '').trim(), 256);
  if (!name) {
    res.statusCode = 400;
    return res.end(JSON.stringify({ ok: false, error: 'invalid_name' }));
  }
  // Pass 4 adversarial audit: a multi-turn caller mid-sentence digit
  // correction ("my number is... wait, actually it's...") can desync the
  // voice/chat journey and land the spoken phone number in the name slot
  // instead of the phone slot. A majority-digit "name" is that cross-file
  // seam failure, not a real name; reject it instead of persisting a
  // corrupted compliance record.
  const nameDigitCount = (name.match(/\d/g) || []).length;
  if (nameDigitCount / name.length > 0.5) {
    res.statusCode = 400;
    return res.end(JSON.stringify({ ok: false, error: 'invalid_name' }));
  }

  const phoneScalar = asScalarString(body.phone);
  if (phoneScalar === null) {
    res.statusCode = 400;
    return res.end(JSON.stringify({ ok: false, error: 'invalid_phone' }));
  }
  const phoneRaw = phoneScalar.trim().slice(0, 64);
  const digits = phoneRaw.replace(/\D/g, '');
  if (!digits || digits.length < 10 || digits.length > 15) {
    res.statusCode = 400;
    return res.end(JSON.stringify({ ok: false, error: 'invalid_phone' }));
  }

  const tcpaConsent = body.tcpa_consent === true || body.tcpa_consent === 'true' || body.tcpa_consent === 'yes' || body.tcpa_consent === 'on';
  if (!tcpaConsent) {
    res.statusCode = 400;
    return res.end(JSON.stringify({ ok: false, error: 'consent_required' }));
  }

  const consentId = 'optin-' + Date.now() + '-' + Math.random().toString(36).slice(2, 8);
  const record = {
    id: consentId,
    ts: new Date().toISOString(),
    form: String(body.form || 'sms-opt-in').slice(0, 64),
    page: String(body.page || '/sms-opt-in').slice(0, 256),
    name,
    phone: phoneRaw,
    phone_normalized: digits.length === 10 ? `+1${digits}` : (digits.startsWith('1') && digits.length === 11 ? `+${digits}` : `+${digits}`),
    tcpa_consent: true,
    consent_text: CANONICAL_CONSENT_TEXT,
    confirmation_sms_status: 'pending_authorization',
    client_ts: String(body.ts || '').slice(0, 64),
    ip: String((req.headers && req.headers['x-forwarded-for']) || (req.socket && req.socket.remoteAddress) || '').split(',')[0].trim(),
    ua: String((req.headers && req.headers['user-agent']) || '').slice(0, 256)
  };

  const sinkPath = resolveSinkPath();

  try {
    const parentDir = path.dirname(sinkPath);
    if (!fs.existsSync(parentDir)) {
      fs.mkdirSync(parentDir, { recursive: true });
    }
    const line = JSON.stringify(record) + '\n';
    fs.appendFileSync(sinkPath, line, 'utf8');
  } catch (err) {
    console.error('[SMS-OPTIN-SINK-FAILED]', err && err.message, 'id=' + consentId);
    res.statusCode = 502;
    return res.end(JSON.stringify({ ok: false, error: 'sink_write_failed', id: consentId }));
  }

  res.statusCode = 200;
  return res.end(JSON.stringify({
    ok: true,
    id: consentId,
    sink: sinkPath,
    message: 'Consent recorded successfully. Confirmation queued.'
  }));
};
