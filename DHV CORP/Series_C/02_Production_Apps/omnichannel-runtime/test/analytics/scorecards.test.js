'use strict';

/**
 * Test Suite for QA Scorecard Rollups (OMNI-ANL-003)
 * ==================================================
 * Authority: Law T0.1 / T3.1 / T4.2 / DoD OMNI-ANL-003
 * Reference: AXI/team_rollup.mjs
 *
 * Verifies:
 * 1. ISO week helper calculation and quality band determinations.
 * 2. Event normalization across flat and eventLog payload shapes.
 * 3. Rollups across:
 *    - Agent versions
 *    - Operators
 *    - Tenant client-groups
 * 4. Evidence links (event IDs) tracked for each check.
 * 5. Rule pass rates per check and overall.
 * 6. Weekly trend chronological progression.
 * 7. Tenant filtering & data isolation.
 */

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');

let scorecardsModule;
try {
  scorecardsModule = require('../../src/analytics/scorecards');
} catch (e) {
  scorecardsModule = require('../../../src/analytics/scorecards');
}

const {
  computeScorecardRollups,
  getIsoWeek,
  determineQualityBand,
  normalizeScorecardRecord,
  QUALITY_BANDS,
  ENGINE_VERSION,
} = scorecardsModule;

describe('QA Scorecard Rollups Engine (OMNI-ANL-003)', () => {
  describe('Pure Helper Functions', () => {
    it('computes correct ISO week strings', () => {
      // 2026-10-06 is a Tuesday in Week 41 of 2026
      assert.equal(getIsoWeek('2026-10-06T12:00:00Z'), '2026-W41');
      assert.equal(getIsoWeek('2026-01-01T00:00:00Z'), '2026-W01');
      assert.equal(getIsoWeek('invalid-date'), 'UNKNOWN_WEEK');
    });

    it('determines quality bands based on pass rates', () => {
      assert.equal(determineQualityBand(1.0), QUALITY_BANDS.STRONG);
      assert.equal(determineQualityBand(0.95), QUALITY_BANDS.STRONG);
      assert.equal(determineQualityBand(0.90), QUALITY_BANDS.STRONG);
      assert.equal(determineQualityBand(0.89), QUALITY_BANDS.FAIR);
      assert.equal(determineQualityBand(0.75), QUALITY_BANDS.FAIR);
      assert.equal(determineQualityBand(0.74), QUALITY_BANDS.WEAK);
      assert.equal(determineQualityBand(0.50), QUALITY_BANDS.WEAK);
    });

    it('normalizes flat and nested event records into standard scorecard format', () => {
      // Flat record
      const flat = {
        tenant_id: 'tenant_1',
        agent_version: 'claims-v1.0',
        operator_id: 'op_alex',
        conversation_id: 'conv_100',
        check_name: 'unsafe_advice',
        passed: false,
        severity: 'BLOCK',
        event_id: 'evt_101',
        timestamp: '2026-08-10T10:00:00Z',
      };

      const normFlat = normalizeScorecardRecord(flat);
      assert.equal(normFlat.tenant_id, 'tenant_1');
      assert.equal(normFlat.agent_version, 'claims-v1.0');
      assert.equal(normFlat.operator_id, 'op_alex');
      assert.equal(normFlat.check_name, 'unsafe_advice');
      assert.equal(normFlat.passed, false);
      assert.equal(normFlat.severity, 'BLOCK');
      assert.deepEqual(normFlat.evidence_event_ids, ['evt_101']);
      assert.equal(normFlat.week, '2026-W33');

      // Nested event payload record
      const nested = {
        event_id: 'evt_master_200',
        occurred_at: '2026-08-17T12:00:00Z',
        payload: {
          tenant_id: 'tenant_2',
          agent_id: 'claims-v2.0',
          operator: 'op_blake',
          conversation_id: 'conv_200',
          check: 'missing_evidence',
          passed: true,
          severity: 'INFO',
          evidence_event_ids: ['evt_child_201', 'evt_child_202'],
        },
      };

      const normNested = normalizeScorecardRecord(nested);
      assert.equal(normNested.tenant_id, 'tenant_2');
      assert.equal(normNested.agent_version, 'claims-v2.0');
      assert.equal(normNested.operator_id, 'op_blake');
      assert.equal(normNested.check_name, 'missing_evidence');
      assert.equal(normNested.passed, true);
      assert.equal(normNested.severity, 'INFO');
      assert.ok(normNested.evidence_event_ids.includes('evt_master_200'));
      assert.ok(normNested.evidence_event_ids.includes('evt_child_201'));
      assert.ok(normNested.evidence_event_ids.includes('evt_child_202'));
    });
  });

  describe('Seeded Scorecard Rollups Computation', () => {
    // Comprehensive test dataset with multi-agent, multi-operator, multi-tenant events
    const seededEvents = [
      // Tenant Alpha, Agent v1.0, Operator Alice (Week 33)
      {
        event_id: 'evt_001',
        occurred_at: '2026-08-10T09:00:00Z',
        payload: {
          tenant_id: 'tenant_alpha',
          agent_version: 'agent_v1.0',
          operator_id: 'operator_alice',
          conversation_id: 'conv_alpha_1',
          check: 'unsupported_claims',
          passed: true,
        },
      },
      {
        event_id: 'evt_002',
        occurred_at: '2026-08-10T09:01:00Z',
        payload: {
          tenant_id: 'tenant_alpha',
          agent_version: 'agent_v1.0',
          operator_id: 'operator_alice',
          conversation_id: 'conv_alpha_1',
          check: 'false_completion',
          passed: false,
          severity: 'BLOCK',
        },
      },

      // Tenant Alpha, Agent v1.0, Operator Alice (Week 34)
      {
        event_id: 'evt_003',
        occurred_at: '2026-08-17T10:00:00Z',
        payload: {
          tenant_id: 'tenant_alpha',
          agent_version: 'agent_v1.0',
          operator_id: 'operator_alice',
          conversation_id: 'conv_alpha_2',
          check: 'unsupported_claims',
          passed: true,
        },
      },
      {
        event_id: 'evt_004',
        occurred_at: '2026-08-17T10:02:00Z',
        payload: {
          tenant_id: 'tenant_alpha',
          agent_version: 'agent_v1.0',
          operator_id: 'operator_alice',
          conversation_id: 'conv_alpha_2',
          check: 'false_completion',
          passed: true,
        },
      },

      // Tenant Alpha, Agent v2.0, Operator Bob (Week 34) - 100% Pass
      {
        event_id: 'evt_005',
        occurred_at: '2026-08-18T14:00:00Z',
        payload: {
          tenant_id: 'tenant_alpha',
          agent_version: 'agent_v2.0',
          operator_id: 'operator_bob',
          conversation_id: 'conv_alpha_3',
          check: 'unsafe_advice',
          passed: true,
        },
      },
      {
        event_id: 'evt_006',
        occurred_at: '2026-08-18T14:05:00Z',
        payload: {
          tenant_id: 'tenant_alpha',
          agent_version: 'agent_v2.0',
          operator_id: 'operator_bob',
          conversation_id: 'conv_alpha_3',
          check: 'missing_evidence',
          passed: true,
        },
      },

      // Tenant Beta, Agent v2.0, Automated (Week 34)
      {
        event_id: 'evt_007',
        occurred_at: '2026-08-19T11:00:00Z',
        payload: {
          tenant_id: 'tenant_beta',
          agent_version: 'agent_v2.0',
          operator_id: 'AUTOMATED_SYSTEM',
          conversation_id: 'conv_beta_1',
          check: 'workflow_deviation',
          passed: false,
          severity: 'WARN',
        },
      },
      {
        event_id: 'evt_008',
        occurred_at: '2026-08-19T11:01:00Z',
        payload: {
          tenant_id: 'tenant_beta',
          agent_version: 'agent_v2.0',
          operator_id: 'AUTOMATED_SYSTEM',
          conversation_id: 'conv_beta_1',
          check: 'unsafe_advice',
          passed: true,
        },
      },
    ];

    it('computes summary metrics matching AXI team_rollup architectural format', () => {
      const rollup = computeScorecardRollups(seededEvents);

      assert.equal(rollup.engine, ENGINE_VERSION);
      assert.ok(rollup.generated_at);
      assert.equal(rollup.total_events_processed, 8);
      assert.equal(rollup.summary.total_evaluations, 4); // conv_alpha_1, 2, 3, conv_beta_1
      assert.equal(rollup.summary.total_checks, 8);
      assert.equal(rollup.summary.total_findings, 2); // evt_002 and evt_007
      assert.equal(rollup.summary.overall_pass_rate, 0.75); // 6/8 = 0.75
      assert.equal(rollup.summary.quality_band, QUALITY_BANDS.FAIR);
    });

    it('produces accurate per-agent-version rollups with evidence links and pass rates', () => {
      const rollup = computeScorecardRollups(seededEvents);

      // Verify agent_v1.0 (conv_alpha_1 and conv_alpha_2 -> 4 checks, 1 failure evt_002)
      const v1 = rollup.by_agent_version.find((a) => a.agent_version === 'agent_v1.0');
      assert.ok(v1, 'agent_v1.0 must be present in by_agent_version');
      assert.equal(v1.total_evaluations, 2);
      assert.equal(v1.total_checks, 4);
      assert.equal(v1.total_findings, 1);
      assert.equal(v1.pass_rate, 0.75); // 3/4 = 0.75
      assert.equal(v1.quality_band, QUALITY_BANDS.FAIR);

      // Verify evidence link in false_completion check
      const falseCompletionFinding = v1.findings_by_check.false_completion;
      assert.ok(falseCompletionFinding);
      assert.equal(falseCompletionFinding.failed, 1);
      assert.equal(falseCompletionFinding.severities.BLOCK, 1);
      assert.ok(falseCompletionFinding.evidence_links.includes('evt_002'));

      // Verify rule pass rates
      assert.equal(v1.rule_pass_rates.unsupported_claims.pass_rate, 1.0);
      assert.equal(v1.rule_pass_rates.false_completion.pass_rate, 0.5);

      // Verify weekly trend for agent_v1.0 (Week 33: 1/2 pass; Week 34: 2/2 pass)
      assert.equal(v1.weekly_trend.length, 2);
      assert.equal(v1.weekly_trend[0].week, '2026-W33');
      assert.equal(v1.weekly_trend[0].findings_count, 1);
      assert.equal(v1.weekly_trend[0].pass_rate, 0.5);
      assert.equal(v1.weekly_trend[1].week, '2026-W34');
      assert.equal(v1.weekly_trend[1].findings_count, 0);
      assert.equal(v1.weekly_trend[1].pass_rate, 1.0);

      // Verify agent_v2.0 (4 checks, 1 failure evt_007)
      const v2 = rollup.by_agent_version.find((a) => a.agent_version === 'agent_v2.0');
      assert.ok(v2, 'agent_v2.0 must be present in by_agent_version');
      assert.equal(v2.total_evaluations, 2);
      assert.equal(v2.total_checks, 4);
      assert.equal(v2.total_findings, 1);
      assert.equal(v2.pass_rate, 0.75);
    });

    it('produces accurate per-operator rollups', () => {
      const rollup = computeScorecardRollups(seededEvents);

      // Operator Alice: 4 checks, 1 failure
      const alice = rollup.by_operator.find((o) => o.operator_id === 'operator_alice');
      assert.ok(alice);
      assert.equal(alice.total_evaluations, 2);
      assert.equal(alice.pass_rate, 0.75);
      assert.equal(alice.quality_band, QUALITY_BANDS.FAIR);

      // Operator Bob: 2 checks, 0 failures (100% pass -> STRONG)
      const bob = rollup.by_operator.find((o) => o.operator_id === 'operator_bob');
      assert.ok(bob);
      assert.equal(bob.total_evaluations, 1);
      assert.equal(bob.pass_rate, 1.0);
      assert.equal(bob.quality_band, QUALITY_BANDS.STRONG);
      assert.equal(bob.total_findings, 0);

      // Automated system: 2 checks, 1 failure
      const automated = rollup.by_operator.find((o) => o.operator_id === 'AUTOMATED_SYSTEM');
      assert.ok(automated);
      assert.equal(automated.total_findings, 1);
    });

    it('produces accurate per-client-group (tenant) rollups', () => {
      const rollup = computeScorecardRollups(seededEvents);

      // Tenant Alpha: 6 checks, 1 failure (evt_002) -> 5/6 = 0.8333 (FAIR)
      const alpha = rollup.by_client_group.find((g) => g.client_group === 'tenant_alpha');
      assert.ok(alpha);
      assert.equal(alpha.total_evaluations, 3);
      assert.equal(alpha.total_checks, 6);
      assert.equal(alpha.total_findings, 1);
      assert.equal(alpha.pass_rate, 0.8333);
      assert.equal(alpha.quality_band, QUALITY_BANDS.FAIR);

      // Tenant Beta: 2 checks, 1 failure (evt_007) -> 1/2 = 0.50 (WEAK)
      const beta = rollup.by_client_group.find((g) => g.client_group === 'tenant_beta');
      assert.ok(beta);
      assert.equal(beta.total_evaluations, 1);
      assert.equal(beta.total_checks, 2);
      assert.equal(beta.total_findings, 1);
      assert.equal(beta.pass_rate, 0.50);
      assert.equal(beta.quality_band, QUALITY_BANDS.WEAK);
    });

    it('filters strictly by tenantId when provided', () => {
      const alphaOnly = computeScorecardRollups(seededEvents, { tenantId: 'tenant_alpha' });

      assert.equal(alphaOnly.total_events_processed, 6);
      assert.equal(alphaOnly.by_client_group.length, 1);
      assert.equal(alphaOnly.by_client_group[0].client_group, 'tenant_alpha');
      assert.equal(alphaOnly.summary.total_evaluations, 3);

      // Tenant Beta must be completely absent
      assert.equal(alphaOnly.by_client_group.some((g) => g.client_group === 'tenant_beta'), false);
    });

    it('handles empty events array gracefully', () => {
      const emptyRollup = computeScorecardRollups([]);
      assert.equal(emptyRollup.total_events_processed, 0);
      assert.equal(emptyRollup.summary.total_evaluations, 0);
      assert.equal(emptyRollup.summary.total_checks, 0);
      assert.equal(emptyRollup.summary.overall_pass_rate, 1.0);
      assert.equal(emptyRollup.summary.quality_band, QUALITY_BANDS.STRONG);
      assert.deepEqual(emptyRollup.by_agent_version, []);
      assert.deepEqual(emptyRollup.by_operator, []);
      assert.deepEqual(emptyRollup.by_client_group, []);
    });
  });
});
