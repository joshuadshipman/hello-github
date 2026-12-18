'use strict';
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const {
  LLM_HARD_DEADLINE_MS,
  getHardDeadlineFallbackReply,
  runWithHardDeadline,
  evaluateVoiceJevInCallTurn,
  systemOneDecider
} = require('./voice_webhook_server');
const voiceTurnHardening = require('./voice_turn_hardening');

async function main() {
  // 0. Static guard: LLM_HARD_DEADLINE_MS === 480 and zero bare Promise.race left in voice_webhook_server.js
  assert.strictEqual(LLM_HARD_DEADLINE_MS, 480, 'LLM_HARD_DEADLINE_MS must be 480ms');
  assert.strictEqual(voiceTurnHardening.DEFAULT_LATENCY_BUDGET_MS.llm, 480, 'voice_turn_hardening llm budget must be 480ms');
  const serverSrc = fs.readFileSync(path.join(__dirname, 'voice_webhook_server.js'), 'utf8');
  assert.strictEqual(/Promise\.race\s*\(/.test(serverSrc), false, 'voice_webhook_server.js must have zero raw Promise.race calls');

  // 1. Fast reply (< 480ms) succeeds, speaks real reply once, and never aborts
  const fastSpoken = [];
  const fastRes = await runWithHardDeadline(
    async (signal) => {
      assert.strictEqual(signal.aborted, false);
      await new Promise((r) => setTimeout(r, 30));
      return 'fast-reply';
    },
    {
      fallbackValue: 'fallback-reply',
      speakFn: (text) => fastSpoken.push(text)
    }
  );
  assert.strictEqual(fastRes.timedOut, false);
  assert.strictEqual(fastRes.aborted, false);
  assert.strictEqual(fastRes.value, 'fast-reply');
  assert.deepStrictEqual(fastSpoken, ['fast-reply'], 'fast path must speak real reply once');

  // 2. Slow reply (> 480ms) aborts at 480ms, speaks fallback ONCE, and drops late reply
  let signalAbortedObserved = false;
  let lateReplyValue = null;
  const spokenReplies = [];

  const slowStart = Date.now();
  const slowRes = await runWithHardDeadline(
    (signal) => new Promise((resolve) => {
      signal.addEventListener('abort', () => {
        signalAbortedObserved = true;
      });
      setTimeout(() => {
        resolve('stale-late-reply');
      }, 650);
    }),
    {
      deadlineMs: LLM_HARD_DEADLINE_MS,
      fallbackValue: getHardDeadlineFallbackReply('en'),
      speakFn: (text) => spokenReplies.push(text),
      onLateReply: (lateVal) => {
        lateReplyValue = lateVal;
      }
    }
  );
  const slowElapsed = Date.now() - slowStart;

  assert.strictEqual(slowRes.timedOut, true, 'slow call must time out at 480ms');
  assert.strictEqual(slowRes.aborted, true, 'slow call must trigger AbortController');
  assert.strictEqual(slowRes.fallbackSpoken, true, 'fallback reply must be marked spoken');
  assert.strictEqual(signalAbortedObserved, true, 'AbortSignal must be aborted');
  assert.ok(slowElapsed >= 440 && slowElapsed < 620, `deadline elapsed must be ~480ms, got ${slowElapsed}ms`);
  assert.deepStrictEqual(spokenReplies, [getHardDeadlineFallbackReply('en')], 'only fallback reply may be spoken');

  // Wait past 650ms to verify stale reply arrives, is dropped, and is NEVER spoken
  await new Promise((r) => setTimeout(r, 260));
  assert.strictEqual(slowRes.staleDropped, true, 'outcome.staleDropped must flip true when late reply settles');
  assert.strictEqual(lateReplyValue, 'stale-late-reply', 'late reply must be captured as dropped via onLateReply');
  assert.deepStrictEqual(spokenReplies, [getHardDeadlineFallbackReply('en')], 'stale reply must NEVER be spoken');

  // 3. End-to-end evaluateVoiceJevInCallTurn with slow remote SystemOne decider
  const origDecide = systemOneDecider.decideSystemOne;
  const turnSpoken = [];
  let turnAbortObserved = false;
  const session = { specialist: 'claims', language: 'en' };
  try {
    systemOneDecider.decideSystemOne = ({ signal }) => new Promise((resolve) => {
      if (signal && typeof signal.addEventListener === 'function') {
        signal.addEventListener('abort', () => { turnAbortObserved = true; });
      }
      setTimeout(() => {
        resolve({
          _engine: 'mock_slow_llm',
          choices: { turn_route: { choice: 'human_escalation', confidence: 0.99 } },
          scores: { urgency: { label: 'urgent', confidence: 0.95 } },
          nouls: { immediate_transfer: { value: true, confidence: 0.95 } }
        });
      }, 650);
    });

    const decision = await evaluateVoiceJevInCallTurn(session, 'I had a fender bender yesterday on Main Street', {
      enableSystemOneRemote: true,
      language: 'en',
      speakFallback: (text) => turnSpoken.push(text)
    });

    assert.strictEqual(decision.timedOut, true, 'evaluateVoiceJevInCallTurn must report timedOut=true');
    assert.strictEqual(decision.aborted, true, 'evaluateVoiceJevInCallTurn must report aborted=true');
    assert.strictEqual(decision.deadlineMs, 480, 'evaluateVoiceJevInCallTurn must enforce 480ms deadline');
    assert.strictEqual(decision.fallbackUsed, true, 'fallbackUsed must be true on timeout');
    assert.strictEqual(decision.engine, 'hard_deadline_fallback', 'engine must report hard_deadline_fallback');
    assert.strictEqual(decision.routeChoice, 'standard_intake_turn', 'late human_escalation must NOT override fallback route');
    assert.strictEqual(turnAbortObserved, true, 'SystemOne AbortSignal must be aborted at 480ms');
    assert.deepStrictEqual(turnSpoken, [getHardDeadlineFallbackReply('en')], 'turn fallback must be spoken once');

    await new Promise((r) => setTimeout(r, 260));
    assert.strictEqual(session.staleLlmRepliesDropped, 1, 'session must record 1 dropped stale LLM reply');
    assert.deepStrictEqual(turnSpoken, [getHardDeadlineFallbackReply('en')], 'stale turn reply must never be spoken');
  } finally {
    systemOneDecider.decideSystemOne = origDecide;
  }

  // 4. system_one_decider honors AbortSignal before any network call ($0, zero network)
  const preAborted = new AbortController();
  preAborted.abort();
  let abortCaught = null;
  try {
    await systemOneDecider.decideSystemOne({
      signal: preAborted.signal,
      state: { speech: 'hello' },
      questions: { q: systemOneDecider.Noul('test') }
    });
  } catch (err) {
    abortCaught = err;
  }
  assert.ok(abortCaught && abortCaught.name === 'AbortError', 'decideSystemOne must immediately reject with AbortError when signal aborted');

  // 5. voice_turn_hardening.withDeadline also aborts and drops late reply
  let vthAborted = false;
  let vthLateDropped = false;
  const vthRes = await voiceTurnHardening.withDeadline(
    (signal) => new Promise((resolve) => {
      signal.addEventListener('abort', () => { vthAborted = true; });
      setTimeout(() => resolve('late-vth'), 250);
    }),
    60,
    'fallback-vth',
    { onLateReply: () => { vthLateDropped = true; } }
  );
  assert.strictEqual(vthRes.timedOut, true);
  assert.strictEqual(vthRes.aborted, true);
  assert.strictEqual(vthAborted, true);
  await new Promise((r) => setTimeout(r, 230));
  assert.strictEqual(vthRes.staleDropped, true);
  assert.strictEqual(vthLateDropped, true);

  console.log('PASS: VOICE-LATENCY-HARD-DEADLINE-02 (480ms hard deadline, AbortController wired end-to-end, fallback spoken once, stale late replies dropped, zero raw Promise.race)');
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('FAIL:', err);
    process.exit(1);
  });
