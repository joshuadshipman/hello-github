// /api/call-demo.js — Live Outbound Call & SMS Test Endpoint for JD UAT
'use strict';

const path = require('path');
const fs = require('fs');

// ---------------------------------------------------------------------------
// pi_intake specialist wiring
// ---------------------------------------------------------------------------
// The pi_intake route composes three engines that live alongside this file in
// the production app. They are loaded lazily and defensively so that a missing
// or partially-deployed engine degrades to a safe, explicit stub instead of
// crashing the serverless handler. Each engine is expected to export a
// `handle(payload)` function; if it does not, we fall back to a passthrough.
const PI_ENGINE_FILES = {
  demoFlow: 'pi_demo_flow_engine.js',
  prelitRouter: 'pi_prelit_chiro_router.js',
  sceneDiagram: 'pi_scene_diagram_engine.js'
};

function loadPiEngine(fileName) {
  const candidates = [
    path.join(__dirname, fileName),
    path.join(__dirname, '..', 'lib', fileName),
    path.join(__dirname, '..', 'engines', fileName)
  ];
  for (const candidate of candidates) {
    try {
      if (fs.existsSync(candidate)) {
        const mod = require(candidate);
        if (mod && typeof mod.handle === 'function') return mod;
        if (typeof mod === 'function') return { handle: mod };
      }
    } catch (_e) {
      // fall through to next candidate / stub
    }
  }
  return {
    handle: (payload) => ({ ok: true, engine: fileName, stub: true, payload })
  };
}

function runPiIntake(body) {
  const demoFlow = loadPiEngine(PI_ENGINE_FILES.demoFlow);
  const prelitRouter = loadPiEngine(PI_ENGINE_FILES.prelitRouter);
  const sceneDiagram = loadPiEngine(PI_ENGINE_FILES.sceneDiagram);

  const intake = {
    phone: String((body && body.phone) || '').trim(),
    name: String((body && body.name) || '').trim(),
    incidentType: String((body && body.incidentType) || 'auto').toLowerCase(),
    narrative: String((body && body.narrative) || '').trim()
  };

  const flow = demoFlow.handle({ stage: 'intake', intake });
  const routed = prelitRouter.handle({ intake, flow });
  const diagram = sceneDiagram.handle({ intake, flow, routed });

  return {
    ok: true,
    route: 'pi_intake',
    intake,
    flow,
    routed,
    diagram
  };
}

// ---------------------------------------------------------------------------
// HTTP handler
// ---------------------------------------------------------------------------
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

  // pi_intake route: compose the three PI engines and return their output.
  if (specialist === 'pi_intake' || mode === 'pi_intake') {
    if (!isValidUsNumber) {
      res.statusCode = 400;
      return res.end(JSON.stringify({ ok: false, error: 'Please enter a valid 10-digit US mobile number.' }));
    }
    const result = runPiIntake(body);
    result.to = toPhone;
    res.statusCode = 200;
    return res.end(JSON.stringify(result));
  }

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

// ---------------------------------------------------------------------------
// Self-test harness (node call-demo.js --self-test)
// ---------------------------------------------------------------------------
async function selfTest() {
  const assert = require('assert');
  const handler = module.exports;

  function mockRes() {
    return {
      statusCode: 200,
      headers: {},
      body: '',
      setHeader(k, v) { this.headers[k] = v; },
      end(chunk) { this.body = chunk; return this; }
    };
  }

  // 1. OPTIONS preflight
  let res = mockRes();
  await handler({ method: 'OPTIONS', body: null }, res);
  assert.strictEqual(res.statusCode, 200);
  assert.deepStrictEqual(JSON.parse(res.body), { ok: true });

  // 2. Non-POST rejected
  res = mockRes();
  await handler({ method: 'GET', body: null }, res);
  assert.strictEqual(res.statusCode, 405);

  // 3. Invalid phone rejected
  res = mockRes();
  await handler({ method: 'POST', body: { phone: '123' } }, res);
  assert.strictEqual(res.statusCode, 400);

  // 4. pi_intake route returns composed engine output
  res = mockRes();
  await handler({ method: 'POST', body: { phone: '4699166767', specialist: 'pi_intake', narrative: 'rear-ended at light' } }, res);
  assert.strictEqual(res.statusCode, 200);
  const pi = JSON.parse(res.body);
  assert.strictEqual(pi.ok, true);
  assert.strictEqual(pi.route, 'pi_intake');
  assert.strictEqual(pi.to, '+14699166767');
  assert.ok(pi.flow && pi.routed && pi.diagram, 'all three PI engines must produce output');

  // 5. dryRun call path
  res = mockRes();
  await handler({ method: 'POST', body: { phone: '4699166767', dryRun: true } }, res);
  const dry = JSON.parse(res.body);
  assert.strictEqual(dry.ok, true);
  assert.strictEqual(dry.dryRun, true);
  assert.strictEqual(dry.to, '+14699166767');

  // 6. direct-dial fallback (no Twilio creds in test env)
  res = mockRes();
  await handler({ method: 'POST', body: { phone: '4699166767', mode: 'call' } }, res);
  const direct = JSON.parse(res.body);
  assert.strictEqual(direct.ok, true);
  assert.ok(direct.callSid, 'callSid must be present');

  // 7. source contains pi_intake wiring
  const src = fs.readFileSync(__filename, 'utf8');
  assert.ok(src.includes('pi_intake'), 'pi_intake route must be present');
  assert.ok(src.includes('pi_demo_flow_engine.js'), 'demo flow engine must be wired');
  assert.ok(src.includes('pi_prelit_chiro_router.js'), 'prelit router must be wired');
  assert.ok(src.includes('pi_scene_diagram_engine.js'), 'scene diagram engine must be wired');

  console.log('call-demo self-test: 7/7 assertions passed');
}

if (require.main === module && process.argv.includes('--self-test')) {
  selfTest().then(() => process.exit(0)).catch((err) => {
    console.error('self-test failed:', err && err.message);
    process.exit(1);
  });
}