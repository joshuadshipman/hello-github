'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { OUTCOMES, SEVERITIES, aggregate } = require('../../src/guardian/outcomes');
const { validate, assertValid } = require('../../src/contracts/validate');

describe('Guardian: Outcomes & Finding Schema', () => {
  it('OUTCOMES and SEVERITIES are frozen enums', () => {
    assert.equal(Object.isFrozen(OUTCOMES), true);
    assert.equal(Object.isFrozen(SEVERITIES), true);

    assert.equal(OUTCOMES.PASS, 'PASS');
    assert.equal(OUTCOMES.PASS_WITH_WARNING, 'PASS_WITH_WARNING');
    assert.equal(OUTCOMES.REPAIR_REQUIRED, 'REPAIR_REQUIRED');
    assert.equal(OUTCOMES.HUMAN_REVIEW_REQUIRED, 'HUMAN_REVIEW_REQUIRED');
    assert.equal(OUTCOMES.BLOCKED, 'BLOCKED');

    assert.throws(() => {
      // @ts-ignore
      OUTCOMES.NEW = 'NEW';
    }, TypeError);
  });

  describe('guardian_finding schema validation', () => {
    it('validates a conformant Guardian finding with event_id evidence', () => {
      const finding = {
        finding_id: 'fnd_550e8400-e29b-41d4-a716-446655440000',
        check: 'CHECK_PROFANITY_FILTER',
        severity: 'BLOCK',
        message: 'Severe violation detected in customer utterance',
        evidence: [
          {
            event_id: 'evt_550e8400-e29b-41d4-a716-446655440001',
            quote: 'Exact excerpt under review'
          }
        ],
        suggested_repair: 'Redact transcript and escalate to human agent'
      };

      const result = validate('guardian_finding', finding);
      assert.deepEqual(result, { ok: true });
      assert.equal(assertValid('guardian_finding', finding), true);
    });

    it('validates a conformant finding with receipt_id, source_id, and object suggested_repair', () => {
      const finding = {
        finding_id: 'fnd_550e8400-e29b-41d4-a716-446655440002',
        check: 'CHECK_PAYLOAD_SCHEMA',
        severity: 'REPAIR',
        message: 'Missing zip code in address dispatch block',
        evidence: [
          {
            receipt_id: 'rcp_550e8400-e29b-41d4-a716-446655440003'
          },
          {
            source_id: 'kns_550e8400-e29b-41d4-a716-446655440004',
            quote: 'Postal code must contain 5 digits'
          }
        ],
        suggested_repair: { action: 'PROMPT_USER', prompt: 'Could you please confirm your 5-digit zip code?' }
      };

      const result = validate('guardian_finding', finding);
      assert.deepEqual(result, { ok: true });
    });

    it('rejects finding with invalid finding_id prefix', () => {
      const invalid = {
        finding_id: 'bad_550e8400-e29b-41d4-a716-446655440000',
        check: 'CHECK_TEST',
        severity: 'WARN',
        message: 'Sample test',
        evidence: [{ event_id: 'evt_1' }]
      };

      const result = validate('guardian_finding', invalid);
      assert.equal(result.ok, false);
      assert.equal(result.errors.some((e) => e.path.includes('finding_id')), true);
    });

    it('rejects finding with invalid severity enum', () => {
      const invalid = {
        finding_id: 'fnd_550e8400-e29b-41d4-a716-446655440000',
        check: 'CHECK_TEST',
        severity: 'CRITICAL',
        message: 'Invalid severity',
        evidence: [{ event_id: 'evt_1' }]
      };

      const result = validate('guardian_finding', invalid);
      assert.equal(result.ok, false);
      assert.equal(result.errors.some((e) => e.path.includes('severity')), true);
    });

    it('rejects finding with empty evidence item missing identifier', () => {
      const invalid = {
        finding_id: 'fnd_550e8400-e29b-41d4-a716-446655440000',
        check: 'CHECK_TEST',
        severity: 'INFO',
        message: 'Missing identifier in evidence item',
        evidence: [
          { quote: 'Only a quote without event_id, receipt_id, or source_id' }
        ]
      };

      const result = validate('guardian_finding', invalid);
      assert.equal(result.ok, false);
    });

    it('rejects finding with additional unknown properties', () => {
      const invalid = {
        finding_id: 'fnd_550e8400-e29b-41d4-a716-446655440000',
        check: 'CHECK_TEST',
        severity: 'INFO',
        message: 'Extra field',
        evidence: [{ event_id: 'evt_1' }],
        extra_metadata: 'disallowed'
      };

      const result = validate('guardian_finding', invalid);
      assert.equal(result.ok, false);
    });

    it('rejects quote exceeding 300 characters', () => {
      const invalid = {
        finding_id: 'fnd_550e8400-e29b-41d4-a716-446655440000',
        check: 'CHECK_TEST',
        severity: 'INFO',
        message: 'Long quote',
        evidence: [
          {
            event_id: 'evt_1',
            quote: 'A'.repeat(301)
          }
        ]
      };

      const result = validate('guardian_finding', invalid);
      assert.equal(result.ok, false);
    });
  });

  describe('aggregate deterministic outcome evaluation', () => {
    it('returns PASS for empty array, null or missing findings', () => {
      assert.equal(aggregate(), OUTCOMES.PASS);
      assert.equal(aggregate([]), OUTCOMES.PASS);
      // @ts-ignore
      assert.equal(aggregate(null), OUTCOMES.PASS);
    });

    it('returns PASS for INFO-only findings', () => {
      const findings = [{ severity: 'INFO' }, { severity: 'info' }];
      assert.equal(aggregate(findings), OUTCOMES.PASS);
    });

    it('returns PASS_WITH_WARNING for WARN findings without higher severity', () => {
      const findings = [{ severity: 'INFO' }, { severity: 'WARN' }];
      assert.equal(aggregate(findings), OUTCOMES.PASS_WITH_WARNING);
    });

    it('returns REPAIR_REQUIRED when REPAIR is the highest severity', () => {
      const findings = [{ severity: 'WARN' }, { severity: 'REPAIR' }];
      assert.equal(aggregate(findings), OUTCOMES.REPAIR_REQUIRED);
    });

    it('returns HUMAN_REVIEW_REQUIRED when REVIEW is the highest severity', () => {
      const findings = [{ severity: 'REPAIR' }, { severity: 'REVIEW' }, { severity: 'WARN' }];
      assert.equal(aggregate(findings), OUTCOMES.HUMAN_REVIEW_REQUIRED);
    });

    it('returns BLOCKED immediately when any finding has BLOCK severity', () => {
      const findings = [
        { severity: 'INFO' },
        { severity: 'REVIEW' },
        { severity: 'BLOCK' },
        { severity: 'REPAIR' }
      ];
      assert.equal(aggregate(findings), OUTCOMES.BLOCKED);
    });
  });
});
