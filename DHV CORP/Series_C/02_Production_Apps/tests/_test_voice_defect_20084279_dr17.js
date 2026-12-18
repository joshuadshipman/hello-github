/**
 * VOICE-DEFECT-20084279-DR-17 self-test.
 *
 * Ticket: Missing Full Summary Confirmation on Call
 * UAT-SLA-HARNESS-1793120084279 (Specialist-SVC-PLB-59182) — the plumbing
 * specialist flow in specialist_engines.js must never close immediately after
 * the intake questions without reciting a structured summary and requiring
 * confirmation before final close or sales handoff.
 */
'use strict';

process.env.SKIP_ARCHIVE_DISK_IO = 'true';
process.env.UAT_SIDE_EFFECTS = 'off';

const assert = require('assert');
const fs = require('fs');
const path = require('path');

const engine = process.env.SPEC_DIR
  ? require(path.join(path.resolve(process.env.SPEC_DIR), 'specialist_engines.js'))
  : require('../specialist_engines.js');

let pass = 0;
function ok(cond, msg) {
  assert.ok(cond, msg);
  pass++;
  console.log('  PASS: ' + msg);
}

/**
 * Drives a plumbing intake session through greeting, name/consent, address,
 * burst-pipe problem, shut-off/urgency follow-up, preferred window, and photo
 * consent right up to the structured summaryConfirm recitation turn.
 */
function driveTradeIntakeToRecap(session) {
  engine.evaluateTurn(session, '', { language: 'en' });
  engine.evaluateTurn(session, 'John Smith, yes this number is fine', { language: 'en' });
  engine.evaluateTurn(session, '123 Main Street, Dallas', { language: 'en' });
  engine.evaluateTurn(session, 'a burst pipe under the sink', { language: 'en' });
  engine.evaluateTurn(session, 'yes I shut off the main water valve and it is an emergency', { language: 'en' });
  engine.evaluateTurn(session, 'tomorrow morning', { language: 'en' });
  return engine.evaluateTurn(session, 'no photos right now', { language: 'en' });
}

// ---------- 1. Repro: plumbing specialist call, UAT-SLA-HARNESS-1793120084279 shape ----------
{
  const s = engine.createSession('plumbing', 'UAT-SLA-HARNESS-1793120084279', '+19725551954', {});
  const result = driveTradeIntakeToRecap(s);
  const recapText = result.speechChunks.map((c) => c.text).join(' ');
  const activeFlow = s.dynamicFlow || [];
  const currentField = activeFlow[s.step - 1] && activeFlow[s.step - 1].field;

  ok(result.isFinal === false, 'call does NOT close right after the intake questions');
  ok(/confirm the details[\s\S]*accurate\?/i.test(recapText), 'bot recites a structured summary and asks caller to confirm accuracy: "' + recapText + '"');
  ok(/123 Main Street, Dallas/.test(recapText), 'recap includes the captured service address');
  ok(/burst pipe under the sink/.test(recapText), 'recap includes the captured problem description');
  ok(currentField === 'summaryConfirm', 'session is positioned at the summaryConfirm gate');

  const confirmTurn = engine.evaluateTurn(s, 'yes that is all correct', { language: 'en' });
  const closeText = confirmTurn.speechChunks.map((c) => c.text).join(' ');
  ok(confirmTurn.isFinal === true, 'call closes only after the caller confirms the summary');
  ok(s.ticket.summaryConfirmed === true, 'ticket records summaryConfirmed = true');
  ok(/reference/i.test(closeText), 'final turn delivers the closing line with the reference number');
}

// ---------- 2. Caller disputes the recap: recorded false, prompts fix, updates & closes ----------
{
  const s = engine.createSession('plumbing', 'CA-DR17-DISPUTE-1', '+19725551955', {});
  driveTradeIntakeToRecap(s);

  const disputeTurn = engine.evaluateTurn(s, 'no, that is not right', { language: 'en' });
  const disputeText = disputeTurn.speechChunks.map((c) => c.text).join(' ');
  ok(s.ticket.summaryConfirmed === false, 'ticket records summaryConfirmed = false when caller says recap is wrong');
  ok(s.awaitingSummaryFix === true, 'session enters awaitingSummaryFix instead of pretending recap was confirmed');
  ok(/what detail did I get wrong/i.test(disputeText), 'bot acknowledges dispute and asks what detail to fix');

  const fixedRecap = engine.evaluateTurn(s, '456 Oak Avenue, Dallas', { language: 'en' });
  const fixedRecapText = fixedRecap.speechChunks.map((c) => c.text).join(' ');
  ok(/456 Oak Avenue, Dallas/.test(fixedRecapText), 'updated recap reflects corrected street address');

  const finalClose = engine.evaluateTurn(s, 'yes that is accurate', { language: 'en' });
  ok(finalClose.isFinal === true && s.ticket.summaryConfirmed === true, 'call closes cleanly once corrected recap is confirmed');
}

// ---------- 3. Silence/low-confidence while awaiting confirmation re-asks the recap ----------
{
  const s = engine.createSession('plumbing', 'CA-DR17-SILENCE-1', '+19725551956', {});
  driveTradeIntakeToRecap(s);
  const reask = engine.evaluateTurn(s, '', { language: 'en', isSilenceTimeout: true });
  const reaskText = reask.speechChunks.map((c) => c.text).join(' ');

  ok(reask.isFinal === false, 'silence during the confirmation gate does not close the call');
  ok(/confirm the details[\s\S]*accurate\?/i.test(reaskText), 'silence re-asks the structured summary confirmation, never skips it');
  ok(s.ticket.summaryConfirmed !== true, 'summaryConfirmed remains unconfirmed after a silence timeout');
}

// ---------- 4. Sales/demo mode: summary must be confirmed before the sales pivot ----------
{
  const s = engine.createSession('plumbing', 'TEST-DR17-SALES-1', '+19725551957', { mode: 'sales' });
  const recapTurn = driveTradeIntakeToRecap(s);
  const recapText = recapTurn.speechChunks.map((c) => c.text).join(' ');
  ok(!/Demo Host Matthew|owner|office manager/i.test(recapText), 'sales bridge/handoff does not start before the summary is confirmed');

  const confirmTurn = engine.evaluateTurn(s, 'yes', { language: 'en' });
  const salesPivotText = confirmTurn.speechChunks.map((c) => c.text).join(' ');
  ok(s.ticket.summaryConfirmed === true, 'summaryConfirmed is recorded true before sales pivot');
  ok(salesPivotText.includes(s.claimRef) && /reference/i.test(salesPivotText), 'job-ticket reference is confirmed before sales handoff');
  ok(s.salesPivoted === true && /Demo Host Matthew/i.test(salesPivotText), 'Demo Host Matthew sales bridge begins only after summary confirmation');
}

// ---------- 5. Assistant-type flow (cos_hermes) triages and closes only after follow-up ----------
{
  const supportTicketsPath = path.resolve(__dirname, '..', '..', '..', 'data', 'support', 'cos_live_support_tickets.json');
  const hadTicketsFile = fs.existsSync(supportTicketsPath);
  const origTicketsRaw = hadTicketsFile ? fs.readFileSync(supportTicketsPath, 'utf8') : null;
  try {
    const s = engine.createSession('cos_hermes', 'CA-DR17-ASSIST-1', '+19725551958', {});
    engine.evaluateTurn(s, '', { language: 'en' });
    engine.evaluateTurn(s, 'Jane Doe, no texts please', { language: 'en' });
    const diagTurn = engine.evaluateTurn(s, 'a billing question about my account', { language: 'en' });
    const diagText = diagTurn.speechChunks.map((c) => c.text).join(' ');
    ok(diagTurn.isFinal === false, 'assistant persona holds/confirms ticket before final close');
    ok(/Ticket/i.test(diagText), 'assistant persona recites ticket reference before closing');

    const closeTurn = engine.evaluateTurn(s, 'please have the team email me today', { language: 'en' });
    ok(closeTurn.isFinal === true, 'assistant persona closes cleanly after final caller confirmation/note');
  } finally {
    if (hadTicketsFile && origTicketsRaw !== null) fs.writeFileSync(supportTicketsPath, origTicketsRaw, 'utf8');
    else if (!hadTicketsFile && fs.existsSync(supportTicketsPath)) fs.unlinkSync(supportTicketsPath);
  }
}

console.log('\nAll ' + pass + ' assertions PASSED. exit=0');
process.exit(0);
