'use strict';
const assert = require('assert');
const path = require('path');
const fs = require('fs');
const {
  GoalOrchestrator,
  GOAL_STATUS,
  MINI_GOAL_STATUS,
  isKnownVertical,
  TARGET_VERTICALS,
} = require('./agentic_goal_multiturn_clarification.js');

const tmpPersist = path.join(__dirname, '_selftest_goal_state.tmp.json');
if (fs.existsSync(tmpPersist)) fs.unlinkSync(tmpPersist);

(async () => {
  assert.strictEqual(TARGET_VERTICALS.length, 25, 'must define exactly 25 verticals');
  assert.strictEqual(isKnownVertical('roofing'), true);
  assert.strictEqual(isKnownVertical('spacefaring_widgets'), false);

  const orch = new GoalOrchestrator({ persistPath: tmpPersist });
  const { goal, nextQuestion } = orch.startGoal('Ship a working roofing lead intake flow');
  assert.strictEqual(goal.status, GOAL_STATUS.DRAFT);
  assert.ok(nextQuestion.includes('outcome'));

  let r = orch.answerClarificationStep(goal.id, 'x'); // too short -> rejected
  assert.strictEqual(r.accepted, false);

  r = orch.answerClarificationStep(goal.id, 'Launch a live roofing lead intake form');
  assert.strictEqual(r.accepted, true);
  r = orch.answerClarificationStep(goal.id, 'not_a_real_vertical'); // invalid vertical
  assert.strictEqual(r.accepted, false);
  r = orch.answerClarificationStep(goal.id, 'roofing');
  assert.strictEqual(r.accepted, true);
  r = orch.answerClarificationStep(goal.id, ['budget:$0', 'no outbound sends']);
  assert.strictEqual(r.accepted, true);
  r = orch.answerClarificationStep(goal.id, '10 leads captured with valid phone numbers');
  assert.strictEqual(r.accepted, true);
  r = orch.answerClarificationStep(goal.id, ['Handoff: prepare human checkpoint summary']);
  assert.strictEqual(r.accepted, true);
  assert.strictEqual(r.initiated, true);
  assert.ok(r.miniGoals.length >= 4);

  const g2 = orch.getGoal(goal.id);
  assert.strictEqual(g2.status, GOAL_STATUS.INITIATED);

  // Drive mini-goals to completion until the declared checkpoint stops us.
  let guard = 0;
  let last;
  do {
    last = await orch.advanceGoal(goal.id, async () => true);
    guard += 1;
  } while (!last.done && !last.handshake && guard < 20);

  assert.ok(last.handshake, 'expected a human handshake at the declared checkpoint');
  assert.strictEqual(orch.getGoal(goal.id).status, GOAL_STATUS.AWAITING_HUMAN);

  orch.resolveHandshake(goal.id, 'approve');
  guard = 0;
  do {
    last = await orch.advanceGoal(goal.id, async () => true);
    guard += 1;
  } while (!last.done && guard < 20);

  assert.strictEqual(orch.getGoal(goal.id).status, GOAL_STATUS.COMPLETE);
  assert.ok(fs.existsSync(tmpPersist), 'expected persisted state file on disk');

  // Two-strike escalation path
  const g3 = orch.startGoal('Reduce claims call handle time meaningfully');
  orch.answerClarificationStep(g3.goal.id, 'Cut average call handle time');
  orch.answerClarificationStep(g3.goal.id, 'auto_insurance');
  orch.answerClarificationStep(g3.goal.id, ['no new vendor spend']);
  orch.answerClarificationStep(g3.goal.id, 'handle time drops by 10%');
  const initRes = orch.answerClarificationStep(g3.goal.id, []);
  assert.strictEqual(initRes.initiated, true);

  const fail1 = await orch.advanceGoal(g3.goal.id, async () => false);
  assert.strictEqual(fail1.done, false);
  const fail2 = await orch.advanceGoal(g3.goal.id, async () => false);
  assert.ok(fail2.handshake, 'expected escalation handshake after two failures');
  assert.strictEqual(orch.getGoal(g3.goal.id).status, GOAL_STATUS.AWAITING_HUMAN);

  fs.unlinkSync(tmpPersist);
  console.log('SELFTEST_PASS: all lifecycle assertions passed');
  process.exit(0);
})().catch((err) => {
  console.error('SELFTEST_FAIL:', err);
  process.exit(1);
});
