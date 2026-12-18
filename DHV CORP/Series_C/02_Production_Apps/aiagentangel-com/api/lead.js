// api/lead.js — Vercel serverless lead capture for aiagentangel-com Claims page
// (GL-FORM-04: Claims site had no lead capture form, call-only).
//
// Adapted from aaio-trades-uat-deploy/api/lead.js (TRADES-LEADCAP-01 / GL-FORM-01/02/03
// pattern). DURABLE persistence: each valid lead is committed as a JSON file to the
// PRIVATE GitHub repo joshuadshipman/dhv-leads (path leads/claims/<utc-ts>-<rand>.json)
// via the GitHub contents API, authenticated with the LEADS_GITHUB_TOKEN project env var.
//
// LOCAL TEST MAILBOX: when LEADS_GITHUB_TOKEN is unset but LEADS_LOCAL_DIR is set (local
// dev / test harness only — never set in production), the lead is written to a JSON file
// under that directory instead of GitHub, so the end-to-end form→store→confirm path can
// be verified with zero network calls and $0 spend.
//
// FAIL-LOUD LAW: ok:true is returned ONLY after the lead is durably stored (GitHub 201,
// or the local file write above). If the durable store fails, a [LEAD-SALVAGE] line is
// still logged (ephemeral salvage, NOT persistence) and the client gets a 5xx so the form
// shows the honest error + phone fallback. No success message without a stored lead.
//
// $0: no paid services, no dependencies. CommonJS per static-project /api convention.

const fs = require('fs');
const path = require('path');

const REPO = 'joshuadshipman/dhv-leads';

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
    } catch (_e) { body = null; }
  } else if (typeof body === 'string') {
    try { body = JSON.parse(body); } catch (_e) { body = null; }
  }

  if (!body || typeof body !== 'object') {
    res.statusCode = 400;
    return res.end(JSON.stringify({ ok: false, error: 'invalid_json' }));
  }

  const email = String(body.email || '').trim().slice(0, 320);
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    res.statusCode = 400;
    return res.end(JSON.stringify({ ok: false, error: 'invalid_email' }));
  }

  const lead = {
    ts: new Date().toISOString(),
    form: String(body.form || 'claims-lead').slice(0, 64),
    name: String(body.name || '').slice(0, 256),
    company: String(body.company || '').slice(0, 256),
    page: String(body.page || '').slice(0, 256),
    email,
    phone: String(body.phone || '').slice(0, 64),
    call_volume: String(body.call_volume || '').slice(0, 128),
    message: String(body.message || '').slice(0, 2000),
    language: String(body.language || 'en').slice(0, 16),
    client_ts: String(body.ts || '').slice(0, 64),
    ip: String(req.headers['x-forwarded-for'] || '').split(',')[0].trim(),
    ua: String(req.headers['user-agent'] || '').slice(0, 256)
  };

  const fileName = lead.ts.replace(/[:.]/g, '-') + '-' + Math.random().toString(36).slice(2, 8) + '.json';

  const localDir = process.env.LEADS_LOCAL_DIR;
  if (localDir) {
    try {
      fs.mkdirSync(localDir, { recursive: true });
      fs.writeFileSync(path.join(localDir, fileName), JSON.stringify(lead, null, 2));
    } catch (e) {
      console.log('[LEAD-SALVAGE] local store failed ' + (e && e.message) + ' lead=' + JSON.stringify(lead));
      res.statusCode = 502;
      return res.end(JSON.stringify({ ok: false, error: 'store_failed' }));
    }
    console.log('[LEAD] stored local ' + fileName + ' ' + JSON.stringify(lead));
    res.statusCode = 200;
    return res.end(JSON.stringify({ ok: true, id: fileName }));
  }

  const token = process.env.LEADS_GITHUB_TOKEN;
  if (!token) {
    console.log('[LEAD-SALVAGE] no LEADS_GITHUB_TOKEN — durable store unconfigured: ' + JSON.stringify(lead));
    res.statusCode = 503;
    return res.end(JSON.stringify({ ok: false, error: 'store_unconfigured' }));
  }

  const ghPath = 'leads/claims/' + fileName;

  try {
    const gh = await fetch('https://api.github.com/repos/' + REPO + '/contents/' + ghPath, {
      method: 'PUT',
      headers: {
        'Authorization': 'Bearer ' + token,
        'Accept': 'application/vnd.github+json',
        'User-Agent': 'aiagentangel-com-claims-leadcap',
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        message: 'lead: ' + lead.form + ' ' + lead.email,
        content: Buffer.from(JSON.stringify(lead, null, 2), 'utf8').toString('base64')
      })
    });

    if (gh.status !== 201) {
      const detail = await gh.text().catch(() => '');
      console.log('[LEAD-SALVAGE] github store failed ' + gh.status + ' ' + detail.slice(0, 200) + ' lead=' + JSON.stringify(lead));
      res.statusCode = 502;
      return res.end(JSON.stringify({ ok: false, error: 'store_failed' }));
    }
  } catch (e) {
    console.log('[LEAD-SALVAGE] github store error ' + (e && e.message) + ' lead=' + JSON.stringify(lead));
    res.statusCode = 502;
    return res.end(JSON.stringify({ ok: false, error: 'store_failed' }));
  }

  console.log('[LEAD] stored ' + ghPath + ' ' + JSON.stringify(lead));
  res.statusCode = 200;
  return res.end(JSON.stringify({ ok: true, id: fileName }));
};
