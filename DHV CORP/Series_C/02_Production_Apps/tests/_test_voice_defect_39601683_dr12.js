/**
 * Real end-to-end repro/verify for VOICE-DEFECT-39601683-DR-12:
 * a sales-mode call that ends via 3x caller-silence timeout (never
 * reaching the scripted isFinal branch) must still write a lead
 * record to outreach_queue/leads.json.
 *
 * Run: node _test_voice_defect_39601683_dr12.js
 */
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const querystring = require('querystring');

process.env.PORT = '0'; // ephemeral port, avoid clashing with a real running instance

const mod = require('./voice_webhook_server.js');
const actualServer = mod.server; // module.exports; server.listen(PORT=0) already fired at require time

const leadsPath = path.join(__dirname, 'outreach_queue', 'leads.json');

function readLeadCount() {
  if (!fs.existsSync(leadsPath)) return 0;
  try {
    const parsed = JSON.parse(fs.readFileSync(leadsPath, 'utf8'));
    return Array.isArray(parsed) ? parsed.length : 0;
  } catch (e) {
    return 0;
  }
}

function post(actualServer, pathName, callSid, fields) {
  return new Promise((resolve, reject) => {
    const body = querystring.stringify(Object.assign({ CallSid: callSid }, fields));
    const addr = actualServer.address();
    const req = http.request({
      host: '127.0.0.1',
      port: addr.port,
      path: pathName,
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'Content-Length': Buffer.byteLength(body) }
    }, (res) => {
      let data = '';
      res.on('data', c => data += c.toString());
      res.on('end', () => resolve({ status: res.statusCode, body: data }));
    });
    req.on('error', reject);
    req.write(body);
    req.end();
  });
}

async function main() {
  if (!actualServer.listening) {
    await new Promise(resolve => actualServer.once('listening', resolve));
  }

  const beforeCount = readLeadCount();
  const callSid = 'TEST-DR12-SILENCE-' + Date.now();

  // Turn 1: enter sales demo mode, give a first utterance so the session is created.
  await post(actualServer, '/voice/handle?mode=sales', callSid, { SpeechResult: 'This is a test caller starting a sales demo.' });

  // Turns 2-4: caller goes silent 3 times in a row (no SpeechResult, no Digits) —
  // this is the path that used to skip postToDashboard entirely.
  await post(actualServer, '/voice/handle', callSid, {});
  await post(actualServer, '/voice/handle', callSid, {});
  const finalResp = await post(actualServer, '/voice/handle', callSid, {});

  const afterCount = readLeadCount();
  const leads = JSON.parse(fs.readFileSync(leadsPath, 'utf8'));
  const newLead = leads.find(l => l && l.phoneNumber);

  console.log('TwiML final response status:', finalResp.status);
  console.log('leads.json count before:', beforeCount, 'after:', afterCount);
  console.log('lead record written for this run:', afterCount > beforeCount);

  actualServer.close();

  if (afterCount <= beforeCount) {
    console.error('FAIL: silence-timeout path did not write a lead record');
    process.exit(1);
  }
  console.log('PASS: silence-timeout hangup wrote a lead record to outreach_queue/leads.json');
  process.exit(0);
}

main().catch(e => { console.error('TEST ERROR', e); process.exit(1); });
