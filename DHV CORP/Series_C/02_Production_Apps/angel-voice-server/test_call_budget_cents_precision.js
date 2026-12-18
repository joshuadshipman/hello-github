// Regression test: CallBudgetManager / toCentsSafe must not let IEEE-754
// floating-point drift silently under-count a call's token/voice-minute
// spend. Math.round(dollars * 100) alone mis-rounds inputs like 0.145
// (0.145 * 100 === 14.499999999999998 in JS), which would let a call's
// tracked cost drift below its real cost every time a sub-cent per-token
// charge is applied -- defeating the budget's token-efficiency check.
const assert = require('assert');
const { toCentsSafe, CallBudgetManager } = require('./fnol_live_call_budget.js');

function run() {
  // 1. Direct precision check on the known-bad input.
  assert.strictEqual(0.145 * 100, 14.499999999999998, 'sanity: this input must still exhibit the raw FP epsilon in this JS engine');
  assert.strictEqual(Math.round(0.145 * 100), 14, 'sanity: naive rounding mis-rounds the epsilon down to 14');
  assert.strictEqual(toCentsSafe(0.145), 15, 'toCentsSafe must correct the epsilon and round 0.145 to 15 cents');
  console.log('[PASS] toCentsSafe(0.145) === 15 (naive Math.round(dollars*100) gives 14)');

  // 2. Before the fix, a single $0.145 per-token/per-second charge against a
  // $0.14 budget would have been silently under-counted to 14 cents by
  // Math.round(dollars * 100) and WRONGLY ALLOWED (14 <= 14). The hardened
  // CallBudgetManager must reject it, because the caller's true cost (15
  // cents) exceeds the budget.
  const mgr = new CallBudgetManager();
  mgr.startCall('CAtest-overbudget', 0.14);
  assert.throws(
    () => mgr.addCost('CAtest-overbudget', 0.145),
    /Budget exceeded/,
    'a true $0.145 charge against a $0.14 budget must be rejected, not silently rounded down to fit'
  );
  console.log('[PASS] $0.145 charge against $0.14 budget correctly rejected (no epsilon-granted overrun)');

  // 3. The same charge against an exactly-matching $0.15 budget must be
  // allowed (15 <= 15) -- confirms the fix rounds UP to the true cost
  // rather than just rejecting everything.
  mgr.startCall('CAtest-exact-budget', 0.15);
  mgr.addCost('CAtest-exact-budget', 0.145);
  const state = mgr.getCallState('CAtest-exact-budget');
  assert.strictEqual(state.cost, '0.15', 'a $0.145 charge must be tracked as exactly $0.15, got ' + state.cost);
  console.log('[PASS] $0.145 charge against exactly-matching $0.15 budget tracked and allowed correctly');

  console.log('ALL TESTS PASSED');
}

run();
