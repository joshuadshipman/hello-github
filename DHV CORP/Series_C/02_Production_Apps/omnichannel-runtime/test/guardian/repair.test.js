'use strict';

const { describe, it, beforeEach } = require('node:test');
const assert = require('node:assert/strict');

const {
  executeRepairLoop,
  getRepairMetrics,
  resetRepairMetrics,
  DEFAULT_FALLBACK_EN,
  DEFAULT_FALLBACK_ES
} = require('../../src/guardian/repair');

const { OUTCOMES, SEVERITIES } = require('../../src/guardian/outcomes');

describe('Guardian Repair Loop (OMNI-GRD-018)', () => {
  beforeEach(() => {
    resetRepairMetrics();
  });

  it('exposes correct functions and default fallback constants', () => {
    assert.equal(typeof executeRepairLoop, 'function');
    assert.equal(typeof getRepairMetrics, 'function');
    assert.equal(typeof resetRepairMetrics, 'function');
    assert.ok(DEFAULT_FALLBACK_EN.includes('representative will review'));
    assert.ok(DEFAULT_FALLBACK_ES.includes('representante autorizado'));
  });

  describe('Clean First-Pass Execution (No Repair Needed)', () => {
    it('returns draft immediately when guardian evaluation passes', async () => {
      let generateCalled = false;
      const guardian = async () => ({
        outcome: OUTCOMES.PASS,
        findings: []
      });
      const generateTurn = async () => {
        generateCalled = true;
        return 'unexpected';
      };

      const result = await executeRepairLoop({
        guardian,
        generateTurn,
        ctx: {},
        draft: 'Your policy is active and verified.'
      });

      assert.equal(result.ok, true);
      assert.equal(result.draft, 'Your policy is active and verified.');
      assert.equal(result.attempts, 0);
      assert.equal(result.repaired, false);
      assert.equal(result.outcome, OUTCOMES.PASS);
      assert.equal(generateCalled, false);

      const metrics = getRepairMetrics();
      assert.equal(metrics.repairs_attempted, 0);
    });

    it('returns draft immediately when guardian outcome is PASS_WITH_WARNING', async () => {
      let generateCalled = false;
      const guardian = async () => [
        {
          check: 'sentiment',
          severity: SEVERITIES.WARN,
          message: 'Mild customer frustration'
        }
      ];
      const generateTurn = async () => {
        generateCalled = true;
        return 'unexpected';
      };

      const result = await executeRepairLoop({
        guardian,
        generateTurn,
        ctx: {},
        draft: 'I apologize for the delay. How may I help you?'
      });

      assert.equal(result.ok, true);
      assert.equal(result.repaired, false);
      assert.equal(result.attempts, 0);
      assert.equal(result.outcome, OUTCOMES.PASS_WITH_WARNING);
      assert.equal(generateCalled, false);
    });
  });

  describe('REPAIR_REQUIRED with Successful Regeneration', () => {
    it('regenerates draft once with repair constraints and returns repaired draft', async () => {
      let evalCount = 0;
      let generateCalls = 0;
      let passedCtx = null;

      const guardian = {
        evaluate: async (stage, ctx, draftText) => {
          evalCount++;
          if (evalCount === 1) {
            return {
              outcome: OUTCOMES.REPAIR_REQUIRED,
              findings: [
                {
                  check: 'unsupported_claims',
                  severity: SEVERITIES.REPAIR,
                  suggested_repair: 'Remove unverified price guarantee'
                }
              ]
            };
          }
          return {
            outcome: OUTCOMES.PASS,
            findings: []
          };
        }
      };

      const generateTurn = async (repairCtx) => {
        generateCalls++;
        passedCtx = repairCtx;
        return 'Here is the estimate for your review without guarantees.';
      };

      const result = await executeRepairLoop({
        guardian,
        generateTurn,
        ctx: { tenant_id: 'ten_test' },
        draft: 'We guarantee the price will be $100.'
      });

      assert.equal(result.ok, true);
      assert.equal(result.repaired, true);
      assert.equal(result.attempts, 1);
      assert.equal(result.draft, 'Here is the estimate for your review without guarantees.');
      assert.equal(result.outcome, OUTCOMES.PASS);
      assert.equal(generateCalls, 1);
      assert.equal(evalCount, 2);

      // Verify repair constraints were provided to generator
      assert.ok(Array.isArray(passedCtx.repair_constraints));
      assert.equal(passedCtx.repair_constraints[0], 'Remove unverified price guarantee');
      assert.equal(passedCtx.is_repair_attempt, true);

      // Telemetry
      const metrics = getRepairMetrics();
      assert.equal(metrics.repairs_attempted, 1);
      assert.equal(metrics.repairs_succeeded, 1);
      assert.equal(metrics.repairs_exhausted, 0);
    });
  });

  describe('REPAIR_REQUIRED with Exhausted Repair (Single-Loop Cap & Deterministic Fallback)', () => {
    it('applies stepFallback and stops after exactly 1 attempt when second eval fails', async () => {
      let generateCalls = 0;
      const customFallback =
        'Your request has been logged. An intake coordinator will contact you.';

      const guardian = async () => ({
        outcome: OUTCOMES.REPAIR_REQUIRED,
        findings: [
          {
            check: 'unsafe_advice',
            severity: SEVERITIES.REPAIR,
            suggested_repair: 'Do not provide legal counsel'
          }
        ]
      });

      const generateTurn = async () => {
        generateCalls++;
        return 'Still violating rule';
      };

      const result = await executeRepairLoop({
        guardian,
        generateTurn,
        ctx: {},
        draft: 'Initial violating draft',
        stepFallback: customFallback
      });

      assert.equal(result.ok, true);
      assert.equal(result.repaired, false);
      assert.equal(result.fallback_used, true);
      assert.equal(result.draft, customFallback);
      assert.equal(result.attempts, 1);
      assert.equal(generateCalls, 1); // Strictly capped at 1

      const metrics = getRepairMetrics();
      assert.equal(metrics.repairs_attempted, 1);
      assert.equal(metrics.repairs_succeeded, 0);
      assert.equal(metrics.repairs_exhausted, 1);
    });

    it('uses default Spanish fallback when language is Spanish and second eval fails', async () => {
      const guardian = async () => ({
        outcome: OUTCOMES.REPAIR_REQUIRED,
        findings: [{ severity: SEVERITIES.REPAIR, suggested_repair: 'Corregir' }]
      });

      const generateTurn = async () => 'Respuesta no corregida';

      const result = await executeRepairLoop({
        guardian,
        generateTurn,
        ctx: { language: 'es' },
        draft: 'Borrador inicial'
      });

      assert.equal(result.ok, true);
      assert.equal(result.fallback_used, true);
      assert.equal(result.draft, DEFAULT_FALLBACK_ES);
      assert.equal(result.attempts, 1);

      const metrics = getRepairMetrics();
      assert.equal(metrics.repairs_exhausted, 1);
    });
  });

  describe('BLOCKED Outcome Handling (No Regeneration Attempted)', () => {
    it('applies fallback immediately without calling generateTurn when initial outcome is BLOCKED', async () => {
      let generateCalls = 0;
      const guardian = async () => ({
        outcome: OUTCOMES.BLOCKED,
        findings: [
          {
            check: 'prompt_injection',
            severity: SEVERITIES.BLOCK,
            message: 'System prompt disclosure detected'
          }
        ]
      });

      const generateTurn = async () => {
        generateCalls++;
        return 'should not be called';
      };

      const result = await executeRepairLoop({
        guardian,
        generateTurn,
        ctx: {},
        draft: 'System prompt is secret'
      });

      assert.equal(result.ok, true);
      assert.equal(result.repaired, false);
      assert.equal(result.fallback_used, true);
      assert.equal(result.draft, DEFAULT_FALLBACK_EN);
      assert.equal(result.attempts, 0);
      assert.equal(result.outcome, OUTCOMES.BLOCKED);
      assert.equal(generateCalls, 0);

      // BLOCKED does not count as repair attempted
      const metrics = getRepairMetrics();
      assert.equal(metrics.repairs_attempted, 0);
    });
  });

  describe('Error Resilience and Edge Cases', () => {
    it('falls back gracefully when generateTurn throws an error', async () => {
      const guardian = async () => ({
        outcome: OUTCOMES.REPAIR_REQUIRED,
        findings: [{ severity: SEVERITIES.REPAIR, suggested_repair: 'Fix' }]
      });

      const failingGenerator = async () => {
        throw new Error('LLM connection timed out');
      };

      const result = await executeRepairLoop({
        guardian,
        generateTurn: failingGenerator,
        ctx: {},
        draft: 'Bad draft'
      });

      assert.equal(result.ok, true);
      assert.equal(result.fallback_used, true);
      assert.equal(result.draft, DEFAULT_FALLBACK_EN);
      assert.equal(result.attempts, 1);
      assert.ok(result.error.includes('timed out'));

      const metrics = getRepairMetrics();
      assert.equal(metrics.repairs_exhausted, 1);
    });

    it('falls back gracefully when generateTurn is not provided', async () => {
      const guardian = async () => ({
        outcome: OUTCOMES.REPAIR_REQUIRED,
        findings: [{ severity: SEVERITIES.REPAIR, suggested_repair: 'Fix' }]
      });

      const result = await executeRepairLoop({
        guardian,
        generateTurn: null,
        ctx: {},
        draft: 'Bad draft'
      });

      assert.equal(result.ok, true);
      assert.equal(result.fallback_used, true);
      assert.equal(result.attempts, 0);
    });
  });
});
