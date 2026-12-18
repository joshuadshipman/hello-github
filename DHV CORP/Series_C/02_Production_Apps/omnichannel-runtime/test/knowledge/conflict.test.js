'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');

const {
  detectStructuredConflict,
  detectUnstructuredConflict,
  detectConflicts,
  extractNumericAndDateTokens
} = require('../../src/knowledge/conflict');

describe('Knowledge Conflict Detection (OMNI-GRD-025)', () => {
  describe('extractNumericAndDateTokens', () => {
    it('returns empty array on non-string or empty inputs', () => {
      assert.deepEqual(extractNumericAndDateTokens(''), []);
      assert.deepEqual(extractNumericAndDateTokens(null), []);
      assert.deepEqual(extractNumericAndDateTokens(undefined), []);
      assert.deepEqual(extractNumericAndDateTokens(12345), []);
    });

    it('extracts currency amounts accurately', () => {
      const text = 'Diagnostic fee is $99 for basic check and $149.99 for advanced evaluation.';
      const tokens = extractNumericAndDateTokens(text);
      assert.ok(tokens.includes('$99'));
      assert.ok(tokens.includes('$149.99'));
    });

    it('extracts ISO dates, slash dates, and month names', () => {
      const text = 'Policy effective 2026-10-02, amended 10/15/2026, expiring October 31 2026.';
      const tokens = extractNumericAndDateTokens(text);
      assert.ok(tokens.includes('2026-10-02'));
      assert.ok(tokens.includes('10/15/2026'));
      assert.ok(tokens.includes('october 31 2026'));
    });

    it('extracts operating times and percentages', () => {
      const text = 'Office opens at 08:00 and closes at 18:00 with a 25% surcharge for overtime.';
      const tokens = extractNumericAndDateTokens(text);
      assert.ok(tokens.includes('08:00'));
      assert.ok(tokens.includes('18:00'));
      assert.ok(tokens.includes('25%'));
    });
  });

  describe('detectStructuredConflict', () => {
    it('handles empty candidates or single candidate without conflict', () => {
      assert.deepEqual(detectStructuredConflict([]), {
        hasConflict: false,
        status: 'NO_CANDIDATES',
        key: null,
        resolvedValue: null,
        winningCandidate: null
      });

      const single = { key: 'service.rate', value: 99, priority: 10 };
      const singleResult = detectStructuredConflict([single]);
      assert.equal(singleResult.hasConflict, false);
      assert.equal(singleResult.status, 'NO_CONFLICT');
      assert.equal(singleResult.resolvedValue, 99);
      assert.equal(singleResult.winningCandidate, single);
    });

    it('flags CONFLICT when two eligible sources give different values at equal priority', () => {
      const candidateA = {
        key: 'pricing.tier1',
        value: '$99',
        priority: 50,
        source_id: 'kns_11111111-1111-4111-8111-111111111111'
      };
      const candidateB = {
        key: 'pricing.tier1',
        value: '$149',
        priority: 50,
        source_id: 'kns_22222222-2222-4222-8222-222222222222'
      };

      const result = detectStructuredConflict([candidateA, candidateB]);
      assert.equal(result.hasConflict, true);
      assert.equal(result.conflictType, 'STRUCTURED');
      assert.equal(result.status, 'CONFLICT');
      assert.equal(result.error, 'CONFLICT_DETECTED');
      assert.equal(result.key, 'pricing.tier1');
      assert.equal(result.candidates.length, 2);
    });

    it('resolves in favor of higher priority without conflict when priorities differ', () => {
      const lower = {
        key: 'warranty.duration_months',
        value: 12,
        priority: 10,
        source_id: 'kns_base'
      };
      const higher = {
        key: 'warranty.duration_months',
        value: 36,
        priority: 80,
        source_id: 'kns_vip_plan'
      };

      const result = detectStructuredConflict([lower, higher]);
      assert.equal(result.hasConflict, false);
      assert.equal(result.status, 'RESOLVED_BY_PRIORITY');
      assert.equal(result.resolvedValue, 36);
      assert.equal(result.winningCandidate, higher);
      assert.equal(result.priorityWinner, higher);
    });

    it('resolves cleanly when multiple sources share equal priority with identical values', () => {
      const source1 = {
        key: 'support.hours',
        value: '24/7 Support Available',
        priority: 20,
        source_id: 'kns_regional_north'
      };
      const source2 = {
        key: 'support.hours',
        value: '24/7 Support Available',
        priority: 20,
        source_id: 'kns_regional_south'
      };

      const result = detectStructuredConflict([source1, source2]);
      assert.equal(result.hasConflict, false);
      assert.equal(result.status, 'RESOLVED_IDENTICAL');
      assert.equal(result.resolvedValue, '24/7 Support Available');
      assert.equal(result.winningCandidate, source1);
    });

    it('resolves deep object values matching across equal-priority candidates', () => {
      const complexObjA = {
        key: 'team.contact',
        value: { phone: '+1-800-555-0100', days: ['Mon', 'Tue', 'Wed'] },
        priority: 30,
        source_id: 'kns_dept_a'
      };
      const complexObjB = {
        key: 'team.contact',
        value: { phone: '+1-800-555-0100', days: ['Mon', 'Tue', 'Wed'] },
        priority: 30,
        source_id: 'kns_dept_b'
      };

      const result = detectStructuredConflict([complexObjA, complexObjB]);
      assert.equal(result.hasConflict, false);
      assert.equal(result.status, 'RESOLVED_IDENTICAL');
      assert.deepEqual(result.resolvedValue, complexObjA.value);
    });

    it('flags conflict when complex objects differ at equal priority', () => {
      const complexObjA = {
        key: 'team.contact',
        value: { phone: '+1-800-555-0100' },
        priority: 30,
        source_id: 'kns_dept_a'
      };
      const complexObjB = {
        key: 'team.contact',
        value: { phone: '+1-800-555-9999' },
        priority: 30,
        source_id: 'kns_dept_b'
      };

      const result = detectStructuredConflict([complexObjA, complexObjB]);
      assert.equal(result.hasConflict, true);
      assert.equal(result.status, 'CONFLICT');
      assert.equal(result.error, 'CONFLICT_DETECTED');
    });

    it('correctly reads nested fact and source objects', () => {
      const candidate1 = {
        fact: { key: 'service.callout_fee', value: 49 },
        source: { priority: 25, source_id: 'kns_src_1' }
      };
      const candidate2 = {
        fact: { key: 'service.callout_fee', value: 79 },
        source: { priority: 25, source_id: 'kns_src_2' }
      };

      const result = detectStructuredConflict([candidate1, candidate2]);
      assert.equal(result.hasConflict, true);
      assert.equal(result.status, 'CONFLICT');
      assert.equal(result.key, 'service.callout_fee');
    });

    it('ignores lower priority conflicts if highest priority has single winner', () => {
      const low1 = { key: 'k', value: 'v1', priority: 10 };
      const low2 = { key: 'k', value: 'v2', priority: 10 };
      const highMaster = { key: 'k', value: 'v_master', priority: 100 };

      const result = detectStructuredConflict([low1, low2, highMaster]);
      assert.equal(result.hasConflict, false);
      assert.equal(result.status, 'RESOLVED_BY_PRIORITY');
      assert.equal(result.resolvedValue, 'v_master');
    });
  });

  describe('detectUnstructuredConflict', () => {
    it('returns INSUFFICIENT_CHUNKS when fewer than 2 chunks are provided', () => {
      assert.deepEqual(detectUnstructuredConflict([]), {
        hasConflict: false,
        status: 'INSUFFICIENT_CHUNKS'
      });
      assert.deepEqual(detectUnstructuredConflict([{ quote: 'only one' }]), {
        hasConflict: false,
        status: 'INSUFFICIENT_CHUNKS'
      });
    });

    it('returns SAME_SOURCE_ONLY when all available chunks belong to the same source', () => {
      const chunk1 = {
        source_id: 'kns_single_source',
        quote: 'Standard replacement cost is $200.'
      };
      const chunk2 = {
        source_id: 'kns_single_source',
        quote: 'Labor is $100 per hour.'
      };

      const result = detectUnstructuredConflict([chunk1, chunk2], 'pricing');
      assert.equal(result.hasConflict, false);
      assert.equal(result.status, 'SAME_SOURCE_ONLY');
    });

    it('flags POSSIBLE_CONFLICT when top-2 chunks from different sources contain differing numeric tokens', () => {
      const chunkA = {
        source_id: 'kns_handbook_a',
        quote: 'Water heater emergency repair fee is $99 flat rate.'
      };
      const chunkB = {
        source_id: 'kns_handbook_b',
        quote: 'Water heater emergency repair fee is $149 flat rate.'
      };

      const result = detectUnstructuredConflict([chunkA, chunkB], 'emergency repair fee');
      assert.equal(result.hasConflict, true);
      assert.equal(result.conflictType, 'UNSTRUCTURED_POSSIBLE');
      assert.equal(result.status, 'POSSIBLE_CONFLICT');
      assert.equal(result.query, 'emergency repair fee');
      assert.deepEqual(result.sources, ['kns_handbook_a', 'kns_handbook_b']);
      assert.ok(result.tokens.sourceA.includes('$99'));
      assert.ok(result.tokens.sourceB.includes('$149'));
    });

    it('flags POSSIBLE_CONFLICT when top-2 chunks contain differing date tokens', () => {
      const chunkA = {
        source_id: 'kns_flyer_a',
        quote: 'Annual boiler maintenance seminar will take place on October 5 2026.'
      };
      const chunkB = {
        source_id: 'kns_flyer_b',
        quote: 'Annual boiler maintenance seminar will take place on October 12 2026.'
      };

      const result = detectUnstructuredConflict([chunkA, chunkB], 'seminar date');
      assert.equal(result.hasConflict, true);
      assert.equal(result.conflictType, 'UNSTRUCTURED_POSSIBLE');
      assert.equal(result.status, 'POSSIBLE_CONFLICT');
      assert.ok(result.tokens.sourceA.includes('october 5 2026'));
      assert.ok(result.tokens.sourceB.includes('october 12 2026'));
    });

    it('returns MATCHING_TOKENS when top chunks from different sources share identical numbers and dates', () => {
      const chunkA = {
        source_id: 'kns_portal_1',
        quote: 'Standard inspection rate is $75 effective 2026-01-01.'
      };
      const chunkB = {
        source_id: 'kns_portal_2',
        quote: 'Effective 2026-01-01 the rate for all inspections remains $75.'
      };

      const result = detectUnstructuredConflict([chunkA, chunkB], 'inspection rate');
      assert.equal(result.hasConflict, false);
      assert.equal(result.status, 'MATCHING_TOKENS');
    });

    it('returns NO_NUMERIC_TOKENS when neither chunk mentions numeric or date values', () => {
      const chunkA = {
        source_id: 'kns_about_us',
        quote: 'Our licensed technicians provide comprehensive plumbing and drain services.'
      };
      const chunkB = {
        source_id: 'kns_mission_stmt',
        quote: 'Dedicated to rapid emergency dispatch and customer satisfaction.'
      };

      const result = detectUnstructuredConflict([chunkA, chunkB], 'technician quality');
      assert.equal(result.hasConflict, false);
      assert.equal(result.status, 'NO_NUMERIC_TOKENS');
    });
  });

  describe('detectConflicts (unified API)', () => {
    it('detects structured conflict when candidates payload is provided', () => {
      const candidate1 = { key: 'hours', value: '09:00 - 17:00', priority: 10 };
      const candidate2 = { key: 'hours', value: '08:00 - 18:00', priority: 10 };

      const result = detectConflicts({ candidates: [candidate1, candidate2] });
      assert.equal(result.hasConflict, true);
      assert.equal(result.conflictType, 'STRUCTURED');
    });

    it('detects unstructured conflict when chunks payload is provided', () => {
      const chunk1 = { source_id: 'src_1', quote: 'Fee is $100' };
      const chunk2 = { source_id: 'src_2', quote: 'Fee is $200' };

      const result = detectConflicts({ chunks: [chunk1, chunk2], query: 'what is the fee' });
      assert.equal(result.hasConflict, true);
      assert.equal(result.conflictType, 'UNSTRUCTURED_POSSIBLE');
    });

    it('returns NO_CONFLICT when both structured and unstructured inputs are clean', () => {
      const candidate1 = { key: 'status', value: 'ACTIVE', priority: 50 };
      const candidate2 = { key: 'status', value: 'ACTIVE', priority: 10 };

      const chunk1 = { source_id: 'src_1', quote: 'We are certified' };
      const chunk2 = { source_id: 'src_2', quote: 'Fully bonded team' };

      const result = detectConflicts({
        candidates: [candidate1, candidate2],
        chunks: [chunk1, chunk2]
      });
      assert.equal(result.hasConflict, false);
      assert.equal(result.status, 'NO_CONFLICT');
    });
  });
});
