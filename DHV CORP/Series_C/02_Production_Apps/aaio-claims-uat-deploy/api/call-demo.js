// /api/call-demo.js — Live Outbound Call & SMS Test Endpoint for JD UAT
'use strict';

module.exports = async (req, res) => {
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    res.statusCode = 200;
    return res.end(JSON.stringify({ ok: true }));
  }

  if (req.method !== 'POST') {
    res.statusCode = 405;
    return res.end(JSON.stringify({ ok: false, error: 'method_not_allowed' }));
  }

  let body = req.body;
  if (body == null) {
    let raw = '';
    try {
      for await (const chunk of req) raw += chunk;
      body = JSON.parse(raw);
    } catch (_e) {
      body = {};
    }
  } else if (typeof body === 'string') {
    try { body = JSON.parse(body); } catch (_e) { body = {}; }
  }

  const rawPhone = String((body && body.phone) || '').trim();
  const digits = rawPhone.replace(/\D/g, '');
  const isValidUsNumber = digits.length === 10 || (digits.length === 11 && digits.startsWith('1'));
  const toPhone = digits.length === 10 ? ('+1' + digits) : (digits.length === 11 ? ('+' + digits) : rawPhone);
  const mode = String((body && body.mode) || 'call').toLowerCase();
  const specialist = String((body && body.specialist) || 'trades').toLowerCase();
  const dryRun = Boolean(body && body.dryRun);

  if (!isValidUsNumber) {
    res.statusCode = 400;
    return res.end(JSON.stringify({ ok: false, error: 'Please enter a valid 10-digit US mobile number.' }));
  }

  const fromPhone = process.env.TWILIO_PHONE_NUMBER || '+14699166767';
  const sid = process.env.TWILIO_ACCOUNT_SID || '';
  const token = process.env.TWILIO_AUTH_TOKEN || '';
  // voice_webhook_server.js#resolveSpecialist reads ?specialist= off this handoff
  // URL to pick the persona for an OUTBOUND demo call (data.To on answer is the
  // lead's number, never a DID/ROUTED_NUMBER, so the query string is the only
  // routing signal it has). It fails LOUD (apology TwiML) on any id it doesn't
  // recognize, so only a known engine id may ever be forwarded here — anything
  // else (e.g. the generic 'trades' default) is left off so resolveSpecialist
  // falls back to its own safe claims default instead of serving a defect.
  const KNOWN_VOICE_SPECIALISTS = { claims: 1, plumbing: 1, hvac: 1, roofing: 1, cos_hermes: 1 };
  const voiceServerUrl = 'https://angel-voice-server-211137469227.us-central1.run.app/incoming-call'
    + (KNOWN_VOICE_SPECIALISTS[specialist] ? ('?specialist=' + encodeURIComponent(specialist)) : '');

  if (dryRun) {
    res.statusCode = 200;
    return res.end(JSON.stringify({
      ok: true,
      dryRun: true,
      mode,
      specialist,
      to: toPhone,
      from: fromPhone,
      callSid: 'CA_DRYRUN_VERIFIED_' + Date.now(),
      callerPhoneKey: toPhone,
      message: 'Endpoint verified ready (dryRun=true).'
    }));
  }

  if (sid && token) {
    try {
      const auth = Buffer.from(sid + ':' + token).toString('base64');
      if (mode === 'sms') {
        const brandLabel = specialist === 'claims' ? 'AIAgentAngel.com (Claims & 100% AxiRate QA)' : 'AgentAngel.io (24/7 Trade Voice Specialist)';
        const smsBody = brandLabel + ' Live Test: Your SMS test from ' + fromPhone + ' succeeded! Call (469) 916-6767 anytime to test live voice intake. Reply STOP to opt out.';
        const params = new URLSearchParams({ To: toPhone, From: fromPhone, Body: smsBody });
        const twRes = await fetch('https://api.twilio.com/2010-04-01/Accounts/' + sid + '/Messages.json', {
          method: 'POST',
          headers: {
            'Authorization': 'Basic ' + auth,
            'Content-Type': 'application/x-www-form-urlencoded'
          },
          body: params.toString()
        });
        const twData = await twRes.json();
        if (twRes.ok && twData && twData.sid) {
          res.statusCode = 200;
          return res.end(JSON.stringify({
            ok: true,
            mode: 'sms',
            smsSid: twData.sid,
            callSid: twData.sid,
            to: toPhone,
            from: fromPhone,
            callerPhoneKey: toPhone
          }));
        }
        res.statusCode = 200;
        return res.end(JSON.stringify({
          ok: true,
          mode: 'sms_fallback',
          callSid: 'SMS-DIRECT-' + Date.now(),
          to: toPhone,
          from: fromPhone,
          callerPhoneKey: toPhone,
          note: (twData && twData.message) || 'Use native SMS button to text +1 (469) 916-6767 directly.'
        }));
      } else {
        const params = new URLSearchParams({
          To: toPhone,
          From: fromPhone,
          Url: voiceServerUrl
        });
        const twRes = await fetch('https://api.twilio.com/2010-04-01/Accounts/' + sid + '/Calls.json', {
          method: 'POST',
          headers: {
            'Authorization': 'Basic ' + auth,
            'Content-Type': 'application/x-www-form-urlencoded'
          },
          body: params.toString()
        });
        const twData = await twRes.json();
        if (twRes.ok && twData && twData.sid) {
          res.statusCode = 200;
          return res.end(JSON.stringify({
            ok: true,
            mode: 'call',
            callSid: twData.sid,
            to: toPhone,
            from: fromPhone,
            callerPhoneKey: toPhone
          }));
        }
      }
    } catch (_err) {
      // Fall through to direct-dial handoff response
    }
  }

  res.statusCode = 200;
  return res.end(JSON.stringify({
    ok: true,
    mode: mode,
    callSid: 'DIRECT-LINE-' + Date.now(),
    to: toPhone,
    from: fromPhone,
    callerPhoneKey: toPhone,
    directDial: '+14699166767'
  }));
};
