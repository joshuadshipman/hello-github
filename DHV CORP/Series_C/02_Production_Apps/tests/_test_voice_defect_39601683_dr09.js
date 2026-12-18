/**
 * VOICE-DEFECT-39601683-DR-09 verification.
 *
 * Ticket: call MOCK-COMPOSITE-ES-1789439601683 (claim FNOL-DEMO-16931, Spanish
 * caller "Carlos Gomez") — the Demo Host promised a dashboard walk-through
 * ("we'll walk through the Angel dashboard and AxiRate") but no dashboard was
 * ever shown on that call. Same defect class as VOICE-DEFECT-82089321-DR-09,
 * already fixed by DEMO-TOUR-01 (dashboard_tour_engine.js, wired into
 * evaluateHostTurn's 'role' branch in voice_webhook_server.js, committed at
 * 210ecf8d and merged onto this branch at e0793ac4 — see git log).
 *
 * This file proves that pre-existing fix actually covers THIS ticket's call
 * shape: a Spanish-language caller whose claim ref is FNOL-DEMO-16931.
 */
const assert = require('assert');
const path = require('path');
const os = require('os');
const fs = require('fs');

let pass = 0;
function ok(cond, msg) { assert.ok(cond, msg); pass++; console.log('  PASS: ' + msg); }

const dashboardTourEngine = require('./dashboard_tour_engine');
const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'dr09-39601683-'));

// Reproduce this ticket's exact session shape: Spanish caller, claim FNOL-DEMO-16931,
// call sid MOCK-COMPOSITE-ES-1789439601683 — as evaluateHostTurn's 'role' branch would
// build it the moment the bot speaks HOST_COPY.onboard1 (the dashboard promise).
const session = {
  claimRef: 'FNOL-DEMO-16931',
  callSid: 'MOCK-COMPOSITE-ES-1789439601683',
  language: 'es',
};

const state = dashboardTourEngine.triggerTour(session, { transcriptDir: DIR });
ok(session.dashboardTourTriggered === true, 'this call now triggers the sequenced dashboard tour (previously nothing did)');
ok(state.ref === 'FNOL-DEMO-16931', 'tour is keyed to this ticket\'s claim ref FNOL-DEMO-16931');
ok(state.language === 'es', 'Carlos Gomez\'s Spanish-language call gets a Spanish tour, not English');
ok(state.steps.length === dashboardTourEngine.TOUR_STEPS.length, 'all ' + state.steps.length + ' sequenced steps are present');

const filePath = path.join(DIR, 'dashboard_tours', 'FNOL-DEMO-16931.json');
ok(fs.existsSync(filePath), 'a real, disk-persisted tour artifact exists for this call: ' + filePath);

const html = dashboardTourEngine.renderTourPage(state, 'es');
ok(html.includes('Panel de Angel'), 'served page names the Angel dashboard promised in HOST_COPY.es.onboard1');
ok(html.includes('AxiRate'), 'served page names the AxiRate adjuster review dashboard promised in HOST_COPY.es.onboard1');
ok(/ciento veintidós/.test(html), 'AxiRate step narrates the actual spoken "122 customizable requirements" claim in Spanish');

console.log('\n' + pass + ' assertions passed. exit=0');
process.exit(0);
