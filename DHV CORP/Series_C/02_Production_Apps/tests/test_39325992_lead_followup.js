'use strict';
/**
 * VOICE-DEFECT-39325992-DR-12 verification.
 * Replays the exact caller turns from call MOCK-COMPOSITE-ES-1789439325992
 * (transcript: Claim_Demo-FNOL-DEMO-10668_Transcript.txt) through the real
 * voice_webhook_server HTTP endpoints, then checks whether a lead record +
 * follow-up campaign was written to outreach_queue/leads.json.
 */
process.env.PORT = process.env.PORT || '3919';
const http = require('http');
const fs = require('fs');
const path = require('path');

const LEADS_PATH = path.join(__dirname, '..', 'outreach_queue', 'leads.json');
const CALL_SID = 'TEST-39325992-' + Date.now();

function readLeadCount() {
  if (!fs.existsSync(LEADS_PATH)) return { count: 0, leads: [] };
  const leads = JSON.parse(fs.readFileSync(LEADS_PATH, 'utf8'));
  return { count: leads.length, leads };
}

function post(pathName, form) {
  return new Promise((resolve, reject) => {
    const body = new URLSearchParams(form).toString();
    const req = http.request({
      host: '127.0.0.1', port: process.env.PORT, path: pathName, method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'Content-Length': Buffer.byteLength(body) }
    }, (res) => {
      let data = '';
      res.on('data', c => data += c);
      res.on('end', () => resolve(data));
    });
    req.on('error', reject);
    req.write(body);
    req.end();
  });
}

// Caller turns exactly as they appear in the historical transcript, in order,
// routed to the claims specialist number so the intake -> sales pivot path
// used in production is exercised for real (not mocked).
const TURNS = [
  { path: '/voice', form: { CallSid: CALL_SID, To: '+14699166767', SpeechResult: 'Mi nombre es Carlos Gomez, director de reclamos en Seguros Azteca.' } },
  { path: '/voice/handle', form: { CallSid: CALL_SID, SpeechResult: 'Todos estan a salvo, nadie esta lesionado.' } },
  { path: '/voice/handle', form: { CallSid: CALL_SID, SpeechResult: 'Ocurrio hoy por la tarde en la calle Principal y avenida Elm, sin otro vehiculo involucrado, conducia a 30 mph, sin policia.' } },
  { path: '/voice/handle', form: { CallSid: CALL_SID, SpeechResult: 'Mi numero de poliza es POL 88392.' } },
  { path: '/voice/handle', form: { CallSid: CALL_SID, SpeechResult: 'Sin otros detalles, prefiero mensaje de texto.' } },
  { path: '/voice/handle', form: { CallSid: CALL_SID, SpeechResult: 'No tengo fotos ahora.' } },
];

async function main() {
  require('../voice_webhook_server.js');
  await new Promise(r => setTimeout(r, 300));

  const before = readLeadCount();
  console.log('BEFORE_COUNT=' + before.count);

  for (const t of TURNS) {
    await post(t.path, t.form);
  }
  // Give the intake a chance to reach isFinal/summaryConfirm/photos and pivot to sales,
  // then simulate the caller hanging up (Twilio StatusCallback), same as production.
  await post('/voice/status', { CallSid: CALL_SID, CallStatus: 'completed' });
  await new Promise(r => setTimeout(r, 300));

  const after = readLeadCount();
  console.log('AFTER_COUNT=' + after.count);
  const lead = after.leads.find(l => l.phoneNumber || l.claimRef);
  const newLead = after.leads.slice(0, after.count - before.count);
  console.log('NEW_LEADS_WRITTEN=' + newLead.length);
  if (newLead.length > 0) {
    console.log('LEAD_SAMPLE=' + JSON.stringify(newLead[0]));
  }
  const pass = after.count > before.count;
  console.log(pass ? 'RESULT=PASS lead + follow-up written for replayed call MOCK-COMPOSITE-ES-1789439325992 scenario' : 'RESULT=FAIL no lead written');
  process.exit(pass ? 0 : 1);
}

main().catch(e => { console.error('ERROR', e); process.exit(1); });
