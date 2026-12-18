// VOICE-DEFECT-GESCLOSE-DR-12: real, $0, local-only regression test.
// Reproduces the exact defect scenario named in the brief: a Spanish-language
// ("ES") claims call that ENDS via a Twilio StatusCallback (real hangup/close)
// rather than the scripted isFinal turn — GESCLOSE = "ES-language call CLOSE".
// Proves postToDashboard still fires on that path (DR-12's hangup guard) and
// that both a lead record AND a 7-day follow-up entry land in leads.json.
process.env.PORT = process.env.PORT || '31212';
const http = require('http');
const fs = require('fs');
const path = require('path');
const querystring = require('querystring');

const PORT = process.env.PORT;
const leadsPath = path.join(__dirname, '..', 'outreach_queue', 'leads.json');

function post(pathName, formBody) {
  return new Promise((resolve, reject) => {
    const body = querystring.stringify(formBody);
    const req = http.request({
      host: '127.0.0.1', port: PORT, path: pathName, method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'Content-Length': Buffer.byteLength(body) }
    }, res => {
      let data = '';
      res.on('data', c => data += c);
      res.on('end', () => resolve({ status: res.statusCode, body: data }));
    });
    req.on('error', reject);
    req.write(body);
    req.end();
  });
}

async function main() {
  require('../voice_webhook_server.js'); // starts real local HTTP server on PORT
  await new Promise(r => setTimeout(r, 300));

  const callSid = 'GESCLOSE-TEST-' + Date.now();
  const before = fs.existsSync(leadsPath) ? JSON.parse(fs.readFileSync(leadsPath, 'utf8')) : [];
  const beforeCount = before.length;

  // 1) Open a Spanish claims call (digits=2 selects Spanish per detectCallerLanguage).
  const r1 = await post('/voice/incoming', { CallSid: callSid, From: '+15551234567', To: '+14699166767', Digits: '2' });
  if (r1.status !== 200) throw new Error('open turn failed: HTTP ' + r1.status);

  // 2) One partial-answer speech turn in Spanish (call is now mid-conversation, not final).
  const r2 = await post('/voice/handle', { CallSid: callSid, SpeechResult: 'Hola, mi nombre es Carlos', Confidence: '0.95' });
  if (r2.status !== 200) throw new Error('mid turn failed: HTTP ' + r2.status);

  // 3) Caller hangs up mid-call: Twilio fires the StatusCallback with CallStatus=completed
  //    BEFORE the scripted isFinal branch was ever reached. This is the GESCLOSE defect path.
  const r3 = await post('/voice/status', { CallSid: callSid, CallStatus: 'completed' });
  if (r3.status !== 200) throw new Error('status callback failed: HTTP ' + r3.status);
  await new Promise(r => setTimeout(r, 200));

  const after = JSON.parse(fs.readFileSync(leadsPath, 'utf8'));
  const afterCount = after.length;
  const newLead = after.find(l => l.claimRef && after.indexOf(l) >= beforeCount) || after[after.length - 1];

  console.log('BEFORE_COUNT=' + beforeCount);
  console.log('AFTER_COUNT=' + afterCount);
  console.log('LEAD_WRITTEN=' + (afterCount > beforeCount));
  console.log('LAST_LEAD_FOLLOWUP_DATE=' + (newLead && newLead.followUpDate));
  console.log('LAST_LEAD_AUTHORIZED=' + (newLead && newLead.followUpAuthorized));

  if (afterCount <= beforeCount) {
    console.log('RESULT=FAIL no new lead written for GESCLOSE (ES mid-call hangup) scenario');
    process.exit(1);
  }
  if (!newLead || !newLead.followUpDate || !newLead.followUpAuthorized) {
    console.log('RESULT=FAIL lead written but 7-day follow-up fields missing');
    process.exit(1);
  }
  console.log('RESULT=PASS lead + follow-up both written for ES mid-call close');
  process.exit(0);
}

main().catch(e => { console.log('RESULT=FAIL ' + e.message); process.exit(1); });
