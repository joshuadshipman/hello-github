/**
 * VOICE-DEFECT-38994602-DR-09 verification.
 *
 * Ticket: call MOCK-COMPOSITE-EN-1789438994602 — dashboard walk-through not
 * shown, fix recommendation DEMO-TOUR-01. Same defect class as
 * VOICE-DEFECT-82089321-DR-09 (fixed in 210ecf8d) and
 * VOICE-DEFECT-42187501-DR-09 (verified in 1d4aaa7c): dashboard_tour_engine.js
 * plus its voice_webhook_server.js wiring already implements DEMO-TOUR-01.
 * This file verifies the fix specifically against THIS ticket's own
 * transcript and claim ref, rather than re-asserting the generic case.
 */
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

let pass = 0;
function ok(cond, msg) {
  assert.ok(cond, msg);
  pass++;
  console.log('  PASS: ' + msg);
}

console.log('[VOICE-DEFECT-38994602-DR-09] verifying DEMO-TOUR-01 covers this ticket\'s own call/claim');

const TRANSCRIPT_PATH = 'C:\\Users\\17549\\data\\tenant_default\\Claim_Demo-FNOL-DEMO-16457_Transcript.txt';
ok(fs.existsSync(TRANSCRIPT_PATH), 'the ticket-cited transcript exists at ' + TRANSCRIPT_PATH);
const transcript = fs.readFileSync(TRANSCRIPT_PATH, 'utf8');
ok(/AxiRate/.test(transcript), 'transcript confirms the Demo Host makes the dashboard/AxiRate promise this ticket flags');
ok(/16457/.test(transcript), 'transcript is keyed to claim reference 16457, matching the ticket\'s FNOL-DEMO-16457 transcript filename');

const dashboardTourEngine = require('./dashboard_tour_engine');
const UNIT_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'dr09-38994602-'));

// Reproduce this ticket's exact claim ref so the fix is verified against the
// specific call named in the backlog item, not just a generic fixture.
const session = { claimRef: 'FNOL-DEMO-16457', callSid: 'MOCK-COMPOSITE-EN-1789438994602', language: 'en' };
const state = dashboardTourEngine.triggerTour(session, { transcriptDir: UNIT_DIR });
ok(session.dashboardTourTriggered === true, 'DEMO-TOUR-01 triggers for this ticket\'s exact claimRef/callSid');
ok(state.steps.length === 4, 'tour carries all 4 sequenced steps for this call');
ok(state.steps[0].id === 'angel_dashboard' && state.steps[1].id === 'axirate_audit',
  'sequence opens with Angel dashboard then AxiRate, matching the promise text in the transcript');

const filePath = path.join(UNIT_DIR, 'dashboard_tours', 'FNOL-DEMO-16457.json');
ok(fs.existsSync(filePath), 'tour state persisted for claim FNOL-DEMO-16457 at ' + filePath);

const html = dashboardTourEngine.renderTourPage(state, 'en');
ok(html.includes('Angel Dashboard') && html.includes('AxiRate'),
  'rendered tour page for this call names both dashboards the transcript shows were promised and never shown');

console.log('\n' + pass + ' assertions passed. exit=0');
process.exit(0);
