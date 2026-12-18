#!/usr/bin/env node
/**
 * prior_call_defect_validation_matrix.js
 *
 * CHAT-SYNC-A1180EB6-2NDLISTENER-300CALL-WEBCHAT-01
 * Cumulative Prior-Call Defect Validation Matrix: every defect ever surfaced
 * from a real call transcript gets a permanent regression row here, and that
 * row is replayed against every Demo Bot (claims FNOL core) and every
 * Purchased Bot (the 6 commercial-pilot verticals) so a fix for one caller
 * can never silently regress for another vertical.
 *
 * Usage: node prior_call_defect_validation_matrix.js
 * Exit code 0 = 100% of defects resolved on 100% of bots. Non-zero = regression.
 */
'use strict';

const fs = require('fs');
const path = require('path');

const engine = require('./second_listener_rag_engine.js');
const { SPECIALISTS } = require('./specialist_engines.js');

const RECEIPT_PATH = 'C:/Users/17549/data/orchestrator/receipts/PRIOR_CALL_DEFECT_VALIDATION_MATRIX.json';

// ── BOT ROSTER: Demo Bots + Purchased Bots ──────────────────────────────────
const DEMO_BOTS = [
  { id: 'claims_fnol_core', spec: 'claims', label: 'Insurance Claims FNOL Core (Demo)' },
];
const PURCHASED_BOTS = Object.keys(SPECIALISTS)
  .filter((k) => k !== 'cos_hermes')
  .map((k) => ({ id: k, spec: k, label: `${SPECIALISTS[k].displayName || k} (Purchased)` }));
const ALL_BOTS = [...DEMO_BOTS, ...PURCHASED_BOTS];

// ── CUMULATIVE DEFECT LEDGER ─────────────────────────────────────────────────
// Every row = one real-call defect. Never delete a row once a defect ships —
// append new ones under a new DEFECT-ID. Source chat: a1180eb6-2da1-4e15-ae57-3eb21c752133
const DEFECTS = [
  {
    id: 'DEFECT-A1180EB6-1675-PHONETIC-PERIL-EN',
    description: '2nd Listener must prompt phonetic clarification when ASR mishears a peril keyword (EN)',
    lang: 'en',
    input: 'Yeah so I had a hair claim yesterday on my car',
    expectAction: (r) => r && r.action === 'CLARIFY_AMBIGUOUS_PERIL',
  },
  {
    id: 'DEFECT-A1180EB6-1675-PHONETIC-PERIL-ES',
    description: '2nd Listener must prompt phonetic clarification when ASR mishears a peril keyword (ES)',
    lang: 'es',
    input: 'Tuve un reclamo de pelo ayer en mi carro',
    expectAction: (r) => r && r.action === 'CLARIFY_AMBIGUOUS_PERIL',
  },
  {
    id: 'DEFECT-A1180EB6-1675-NO-FALSE-POSITIVE-EN',
    description: '2nd Listener must NOT fire phonetic clarification when the peril is already unambiguous (EN)',
    lang: 'en',
    input: 'I was rear-ended in a collision yesterday on Main Street',
    expectAction: (r) => !r || r.action !== 'CLARIFY_AMBIGUOUS_PERIL',
  },
  {
    id: 'DEFECT-A1180EB6-1860-CLARIFICATION-RESOLVES-EN',
    description: 'A pending peril clarification must resolve when caller names the correct canonical peril',
    lang: 'en',
    input: 'hail',
    seedPending: { type: 'peril', suggestedPeril: 'hail', labelEn: 'hail', labelEs: 'granizo' },
    expectAction: (r) => r && r.action === 'CLARIFICATION_RESOLVED' && r.resolvedPeril === 'hail',
  },
];

// ── EXECUTION ────────────────────────────────────────────────────────────────
function freshSession(lang, seedPending) {
  const session = { language: lang, fnolData: {}, pendingClarification: null };
  if (seedPending) session.pendingClarification = seedPending;
  return session;
}

function runMatrix() {
  const rows = [];
  let pass = 0;
  let fail = 0;

  for (const bot of ALL_BOTS) {
    for (const defect of DEFECTS) {
      const session = freshSession(defect.lang, defect.seedPending);
      let result = null;
      let error = null;
      try {
        result = engine.validateHostAndPerilTurn(defect.input, session, { language: defect.lang, spec: bot.spec });
      } catch (e) {
        error = e.message;
      }
      const ok = !error && Boolean(defect.expectAction(result));
      if (ok) pass++; else fail++;
      rows.push({
        bot: bot.id,
        botLabel: bot.label,
        defect: defect.id,
        description: defect.description,
        lang: defect.lang,
        input: defect.input,
        action: result ? result.action : null,
        error,
        verdict: ok ? 'PASS' : 'FAIL',
      });
    }
  }

  return { rows, pass, fail, total: pass + fail };
}

function main() {
  console.log('── PRIOR-CALL DEFECT VALIDATION MATRIX ──');
  console.log(`Bots: ${ALL_BOTS.length} (${DEMO_BOTS.length} Demo, ${PURCHASED_BOTS.length} Purchased)`);
  console.log(`Defects tracked: ${DEFECTS.length}`);
  console.log('');

  const { rows, pass, fail, total } = runMatrix();

  for (const row of rows) {
    const mark = row.verdict === 'PASS' ? '✅' : '❌';
    console.log(`  ${mark} [${row.bot}] ${row.defect} (${row.lang}) -> action=${row.action}${row.error ? ' ERROR=' + row.error : ''}`);
  }

  console.log('');
  console.log(`TOTAL: ${pass}/${total} bot×defect checks passed (${fail} failed)`);

  const receipt = {
    id: 'PRIOR-CALL-DEFECT-VALIDATION-MATRIX',
    generatedAt: new Date().toISOString(),
    sourceChat: 'a1180eb6-2da1-4e15-ae57-3eb21c752133',
    botsValidated: ALL_BOTS.map((b) => b.id),
    defectCount: DEFECTS.length,
    totalChecks: total,
    passed: pass,
    failed: fail,
    rows,
  };

  fs.mkdirSync(path.dirname(RECEIPT_PATH), { recursive: true });
  fs.writeFileSync(RECEIPT_PATH, JSON.stringify(receipt, null, 2));
  console.log(`Receipt written: ${RECEIPT_PATH}`);

  process.exit(fail === 0 ? 0 : 1);
}

if (require.main === module) {
  main();
}

module.exports = { ALL_BOTS, DEFECTS, runMatrix };
