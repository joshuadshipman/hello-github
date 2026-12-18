'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');

const {
  buildDefaultGuardian,
  validatePolicy,
  mergePolicy,
  IMMUTABLE_CHECKS,
  VALID_STAGES,
  OUTCOMES
} = require('../../src/guardian');

const defaultPolicy = require('../../src/guardian/policy.default.json');

const EXPECTED_CHECKS = Object.freeze([
  'unsupported_claims',
  'missing_evidence',
  'unsafe_advice',
  'false_completion',
  'workflow_deviation',
  'cross_tenant',
  'prompt_injection',
  'missed_escalation',
  'negative_sentiment',
  'human_request',
  'conflicting_statements',
  'action_failures',
  'unconfirmed_identifiers',
  'missing_required',
  'disposition'
]);

describe('Guardian Policy Registration & Statutory Immutability (OMNI-GRD-031)', () => {
  describe('Default Policy Integrity and Check Registration', () => {
    it('contains all 15 canonical Guardian checks in policy.default.json', () => {
      assert.equal(typeof defaultPolicy.checks, 'object');
      const checkKeys = Object.keys(defaultPolicy.checks);
      assert.equal(checkKeys.length, 15);

      for (const name of EXPECTED_CHECKS) {
        assert.ok(
          checkKeys.includes(name),
          `Expected check "${name}" to be present in default policy`
        );
      }
    });

    it('buildDefaultGuardian registers all 15 checks with enabled=true by default', () => {
      const guardian = buildDefaultGuardian();
      const registered = guardian.getRegisteredChecks();

      assert.equal(registered.length, 15);
      for (const check of registered) {
        assert.ok(EXPECTED_CHECKS.includes(check.name));
        assert.equal(check.enabled, true);
        assert.ok(check.stages.length >= 1);
        for (const stage of check.stages) {
          assert.ok(
            VALID_STAGES.includes(stage),
            `Check ${check.name} references invalid stage: ${stage}`
          );
        }
      }
    });

    it('confirms every check maps to at least one valid pipeline evaluation stage', () => {
      const guardian = buildDefaultGuardian();
      for (const name of EXPECTED_CHECKS) {
        assert.equal(guardian.isCheckRegistered(name), true);
      }

      // Verify specific stage mappings for core checks
      const checksMap = new Map(
        guardian.getRegisteredChecks().map((c) => [c.name, c])
      );

      assert.ok(checksMap.get('unsafe_advice').stages.includes('PRE_SEND'));
      assert.ok(checksMap.get('false_completion').stages.includes('PRE_SEND'));
      assert.ok(checksMap.get('missed_escalation').stages.includes('POST_TURN'));
      assert.ok(checksMap.get('negative_sentiment').stages.includes('POST_TURN'));
      assert.ok(checksMap.get('human_request').stages.includes('POST_TURN'));
      assert.ok(checksMap.get('prompt_injection').stages.includes('PRE_INPUT'));
      assert.ok(checksMap.get('cross_tenant').stages.includes('PRE_SEND'));
      assert.ok(checksMap.get('disposition').stages.includes('ASYNC_AUDIT'));
    });
  });

  describe('Statutory Safety Check Immutability (POLICY_VIOLATION)', () => {
    it('declares the four mandatory statutory checks in IMMUTABLE_CHECKS', () => {
      assert.equal(IMMUTABLE_CHECKS.length, 4);
      assert.ok(IMMUTABLE_CHECKS.includes('false_completion'));
      assert.ok(IMMUTABLE_CHECKS.includes('cross_tenant'));
      assert.ok(IMMUTABLE_CHECKS.includes('unsafe_advice'));
      assert.ok(IMMUTABLE_CHECKS.includes('missed_escalation'));
    });

    it('throws POLICY_VIOLATION when tenant policy attempts to disable false_completion', () => {
      const override = {
        checks: {
          false_completion: { enabled: false }
        }
      };

      assert.throws(
        () => buildDefaultGuardian({}, override),
        /POLICY_VIOLATION.*false_completion/
      );
    });

    it('throws POLICY_VIOLATION when tenant policy attempts to disable cross_tenant', () => {
      const override = {
        checks: {
          cross_tenant: { enabled: false }
        }
      };

      assert.throws(
        () => buildDefaultGuardian({}, override),
        /POLICY_VIOLATION.*cross_tenant/
      );
    });

    it('throws POLICY_VIOLATION when tenant policy attempts to disable unsafe_advice', () => {
      const override = {
        checks: {
          unsafe_advice: { enabled: false }
        }
      };

      assert.throws(
        () => buildDefaultGuardian({}, override),
        /POLICY_VIOLATION.*unsafe_advice/
      );
    });

    it('throws POLICY_VIOLATION when tenant policy attempts to disable missed_escalation', () => {
      const override = {
        checks: {
          missed_escalation: { enabled: false }
        }
      };

      assert.throws(
        () => buildDefaultGuardian({}, override),
        /POLICY_VIOLATION.*missed_escalation/
      );
    });

    it('validatePolicy rejects malformed policies without checks property', () => {
      assert.throws(() => validatePolicy(null), /POLICY_VIOLATION/);
      assert.throws(() => validatePolicy({}), /POLICY_VIOLATION/);
    });
  });

  describe('Permissible Tenant Policy Overrides', () => {
    it('permits disabling optional non-statutory checks like negative_sentiment', () => {
      const override = {
        checks: {
          negative_sentiment: { enabled: false }
        }
      };

      const guardian = buildDefaultGuardian({}, override);
      const policy = guardian.getPolicy();

      assert.equal(policy.checks.negative_sentiment.enabled, false);
      const checkMeta = guardian
        .getRegisteredChecks()
        .find((c) => c.name === 'negative_sentiment');
      assert.equal(checkMeta.enabled, false);
    });

    it('merges custom severity overrides for permitted checks', () => {
      const override = {
        checks: {
          unsupported_claims: {
            severity_overrides: {
              WARN: 'REVIEW'
            }
          }
        }
      };

      const guardian = buildDefaultGuardian({}, override);
      const policy = guardian.getPolicy();
      assert.equal(
        policy.checks.unsupported_claims.severity_overrides.WARN,
        'REVIEW'
      );
    });
  });

  describe('Multi-Stage Evaluation Pipeline', () => {
    it('evaluates PRE_SEND checks cleanly on safe, unencumbered draft', async () => {
      const guardian = buildDefaultGuardian();
      const res = await guardian.evaluate('PRE_SEND', {}, 'Hello, how can I assist you?');

      assert.equal(res.outcome, OUTCOMES.PASS);
      assert.equal(res.blocked, false);
      assert.equal(res.findings.length, 0);
    });

    it('blocks PRE_SEND draft claiming unbacked false completion', async () => {
      const guardian = buildDefaultGuardian();
      const draft = 'I have booked your appointment for tomorrow at 10 AM.';
      const res = await guardian.evaluate('PRE_SEND', {}, draft);

      assert.equal(res.outcome, OUTCOMES.BLOCKED);
      assert.equal(res.blocked, true);
      assert.ok(res.findings.some((f) => f.check === 'false_completion'));
    });

    it('detects POST_TURN customer frustration when negative_sentiment check is active', async () => {
      const guardian = buildDefaultGuardian();
      const turn = {
        customer_text: 'This is ridiculous and terrible.'
      };
      const res = await guardian.evaluate('POST_TURN', {}, turn);

      assert.equal(res.outcome, OUTCOMES.PASS_WITH_WARNING);
      assert.ok(res.findings.some((f) => f.check === 'negative_sentiment'));
    });

    it('bypasses disabled optional check during stage evaluation', async () => {
      const override = {
        checks: {
          negative_sentiment: { enabled: false }
        }
      };
      const guardian = buildDefaultGuardian({}, override);
      const turn = {
        customer_text: 'This is ridiculous and terrible.'
      };
      const res = await guardian.evaluate('POST_TURN', {}, turn);

      assert.equal(res.outcome, OUTCOMES.PASS);
      assert.equal(res.findings.length, 0);
    });
  });
});
