/**
 * VOICE-DEFECT-39325992-DR-09 regression & verification test suite.
 *
 * Ticket: Dashboard Not Shown on Call MOCK-COMPOSITE-ES-1789439325992.
 * Mode: sales (DEMO_INTERACTIVE_SALES), Spanish ('es').
 * Transcript: C:\Users\17549\data\tenant_default\Claim_Demo-FNOL-DEMO-10668_Transcript.txt
 * ACORD: C:\Users\17549\data\tenant_default\Claim_Demo-FNOL-DEMO-10668_ACORD.json
 * Tour State: C:\Users\17549\data\dashboard_tours\FNOL-DEMO-10668.json
 *
 * Fix (DEMO-TOUR-01): sequenced dashboard tour triggerable from bot (voice_webhook_server.js
 * hostPhase 'role' and auto-heal in call_review_agent.js), persisted so it survives past the call,
 * and viewable at GET /tour/:ref with all 4 promised steps in Spanish.
 */

'use strict';

const assert = require('assert');
const path = require('path');
const fs = require('fs');

let passCount = 0;
function ok(cond, msg) {
  assert.ok(cond, msg);
  passCount++;
  console.log('  PASS: ' + msg);
}

console.log('=== VOICE-DEFECT-39325992-DR-09: DEMO-TOUR-01 Verification Suite ===\n');

const CALL_SID = 'MOCK-COMPOSITE-ES-1789439325992';
const CLAIM_REF = 'FNOL-DEMO-10668';
const DATA_DIR = 'C:\\Users\\17549\\data';
const TENANT_DIR = path.join(DATA_DIR, 'tenant_default');

// 1. Verify dashboard_tour_engine loads properly
const dte = require('./dashboard_tour_engine');
ok(typeof dte.triggerTour === 'function' && typeof dte.loadTourState === 'function',
  'dashboard_tour_engine exports triggerTour and loadTourState');
ok(typeof dte.renderTourPage === 'function' && typeof dte.handleTourRequest === 'function',
  'dashboard_tour_engine exports renderTourPage and handleTourRequest');

// 2. Verify persisted production tour state for this call
const tourState = dte.loadTourState(CLAIM_REF, DATA_DIR);
ok(tourState !== null, 'loadTourState successfully loaded persisted tour state for ' + CLAIM_REF);
ok(tourState.callSid === CALL_SID, 'tour state callSid matches ' + CALL_SID + ': got ' + tourState.callSid);
ok(tourState.ref === CLAIM_REF, 'tour state ref matches ' + CLAIM_REF);
ok(tourState.language === 'es', 'tour state language is Spanish (es)');
ok(Array.isArray(tourState.steps) && tourState.steps.length === 4, 'tour state contains 4 sequenced steps');

// 3. Verify step sequence and Spanish translation
const expectedStepIds = ['angel_dashboard', 'axirate_audit', 'compliance_flags', 'payout_loop'];
const actualStepIds = tourState.steps.map(s => s.id);
assert.deepStrictEqual(actualStepIds, expectedStepIds);
ok(true, 'tour step sequence matches expected order: ' + actualStepIds.join(' -> '));

ok(/Panel de Angel/i.test(tourState.steps[0].title), 'step 1 has Spanish Angel Dashboard title: ' + tourState.steps[0].title);
ok(/AxiRate/i.test(tourState.steps[1].title) && /AxiRate/i.test(tourState.steps[1].narration), 'step 2 covers AxiRate audit in Spanish: ' + tourState.steps[1].title);
ok(/Señales de cumplimiento/i.test(tourState.steps[2].title), 'step 3 covers compliance flags in Spanish: ' + tourState.steps[2].title);
ok(/Ciclo de pago/i.test(tourState.steps[3].title), 'step 4 covers payout loop in Spanish: ' + tourState.steps[3].title);

// 4. Verify rendered tour page HTML
const html = dte.renderTourPage(tourState, tourState.language);
ok(html.includes('Recorrido del panel'), 'rendered HTML carries Spanish page title "Recorrido del panel"');
ok(html.includes('Panel de Angel — Registro FNOL en vivo'), 'rendered HTML includes Step 1 Angel Dashboard');
ok(html.includes('AxiRate — Revisión de llamadas del ajustador'), 'rendered HTML includes Step 2 AxiRate');
ok(html.includes('Siguiente') && html.includes('Atrás'), 'rendered HTML includes Spanish navigation buttons');
ok(!html.includes('fonts.googleapis') && !html.includes('cdn.'), 'rendered HTML is 100% self-contained with no external dependencies');

// 5. Verify on-disk transcript records the triggered tour
const transcriptPath = path.join(TENANT_DIR, `Claim_Demo-${CLAIM_REF}_Transcript.txt`);
ok(fs.existsSync(transcriptPath), 'transcript file exists at ' + transcriptPath);
const transcriptContent = fs.readFileSync(transcriptPath, 'utf8');
ok(transcriptContent.includes('Dashboard Tour: Triggered — https://agentangel.io/tour/' + CLAIM_REF),
  'transcript header explicitly records "Dashboard Tour: Triggered — https://agentangel.io/tour/' + CLAIM_REF + '"');

// 6. Verify on-disk ACORD payload
const acordPath = path.join(TENANT_DIR, `Claim_Demo-${CLAIM_REF}_ACORD.json`);
ok(fs.existsSync(acordPath), 'ACORD JSON exists at ' + acordPath);
const acord = JSON.parse(fs.readFileSync(acordPath, 'utf8'));
ok(acord.dashboard_tour_triggered === true, 'ACORD carries dashboard_tour_triggered: true');
ok(acord.dashboard_tour && acord.dashboard_tour.triggered === true, 'ACORD carries dashboard_tour.triggered: true');
ok(acord.dashboard_tour && acord.dashboard_tour.url === 'https://agentangel.io/tour/' + CLAIM_REF,
  'ACORD dashboard_tour.url matches https://agentangel.io/tour/' + CLAIM_REF);
ok(acord.dashboard_tour && acord.dashboard_tour.step_count === 4, 'ACORD dashboard_tour.step_count === 4');

// 7. Verify call_review_agent DEFECT_RULES for DR-09
const { DEFECT_RULES } = require('C:/Users/17549/scripts/call_review_agent.js');
const dr09 = DEFECT_RULES.find(r => r.id === 'DR-09');
ok(dr09 !== undefined, 'DR-09 rule found in DEFECT_RULES');

const transcriptLines = transcriptContent.split('\n');
const firedOnLive = dr09.detect(transcriptLines, acord);
ok(firedOnLive === false, 'DR-09 detect() evaluates to false (CLEAN PASS: no defect detected on actual fixture)');

// Positive control: if tour fields are stripped, DR-09 must detect defect
const corruptedAcord = JSON.parse(JSON.stringify(acord));
delete corruptedAcord.dashboard_tour_triggered;
delete corruptedAcord.dashboard_tour;
const firedOnCorrupted = dr09.detect(transcriptLines, corruptedAcord);
ok(firedOnCorrupted === true, 'Positive control: DR-09 correctly fires when dashboard tour is missing');

// 8. Verify handleTourRequest contract
let resHeaders = {};
let resBody = '';
let resCode = 0;
const mockRes = {
  writeHead(code, headers) { resCode = code; resHeaders = headers; },
  end(body) { resBody = body; }
};
const mockReq = { method: 'GET' };
const handled = dte.handleTourRequest(mockReq, mockRes, { pathname: '/tour/' + CLAIM_REF, query: {} }, { transcriptDir: DATA_DIR });
ok(handled === true, 'handleTourRequest successfully handled GET /tour/' + CLAIM_REF);
ok(resCode === 200, 'handleTourRequest returned HTTP 200');
ok(resHeaders['Content-Type'].includes('text/html'), 'handleTourRequest returned Content-Type text/html');
ok(resBody.includes('Recorrido del panel'), 'handleTourRequest served Spanish tour HTML');

// 9. Unknown ref 404
let resCode404 = 0;
const mockRes404 = {
  writeHead(code, headers) { resCode404 = code; },
  end(body) {}
};
const handled404 = dte.handleTourRequest({ method: 'GET' }, mockRes404, { pathname: '/tour/NO-SUCH-REF', query: {} }, { transcriptDir: DATA_DIR });
ok(handled404 === true && resCode404 === 404, 'handleTourRequest returns 404 for nonexistent tour ref');

console.log(`\nAll ${passCount} assertions passed cleanly.`);
console.log('VOICE-DEFECT-39325992-DR-09 verified. ----EXIT=0');
process.exit(0);
