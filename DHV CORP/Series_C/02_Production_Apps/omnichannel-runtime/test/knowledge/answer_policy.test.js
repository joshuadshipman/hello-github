'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');

const {
  DECISIONS,
  UNABLE_TO_VERIFY_TEXT,
  getUnableToVerifyText,
  decide
} = require('../../src/knowledge/answer_policy');
const {
  detectStructuredConflict,
  detectUnstructuredConflict
} = require('../../src/knowledge/conflict');

describe('Answer Policy & Confidence Threshold (OMNI-GRD-026)', () => {
  describe('Constants and Text Helpers', () => {
    it('exports required decision constants', () => {
      assert.equal(DECISIONS.ANSWER, 'ANSWER');
      assert.equal(DECISIONS.UNABLE_TO_VERIFY, 'UNABLE_TO_VERIFY');
      assert.equal(DECISIONS.NEEDS_HUMAN, 'NEEDS_HUMAN');
    });

    it('exports canonical unable-to-verify messages for en and es', () => {
      assert.equal(
        UNABLE_TO_VERIFY_TEXT.en,
        'I am not able to verify that. I can have a team member follow up.'
      );
      assert.equal(
        UNABLE_TO_VERIFY_TEXT.es,
        'No puedo verificar esa información en este momento. Puedo pedirle a un miembro de nuestro equipo que le dé seguimiento.'
      );
    });

    it('returns language-specific text and defaults to English for unknown languages', () => {
      assert.equal(getUnableToVerifyText('en'), UNABLE_TO_VERIFY_TEXT.en);
      assert.equal(getUnableToVerifyText('es'), UNABLE_TO_VERIFY_TEXT.es);
      assert.equal(getUnableToVerifyText('ES'), UNABLE_TO_VERIFY_TEXT.es);
      assert.equal(getUnableToVerifyText('fr'), UNABLE_TO_VERIFY_TEXT.en);
      assert.equal(getUnableToVerifyText(null), UNABLE_TO_VERIFY_TEXT.en);
    });
  });

  describe('Empty Evidence Evaluation', () => {
    it('returns UNABLE_TO_VERIFY when evidence array is empty', () => {
      const result = decide({ evidence: [] });
      assert.equal(result.decision, DECISIONS.UNABLE_TO_VERIFY);
      assert.equal(result.text, UNABLE_TO_VERIFY_TEXT.en);
      assert.ok(result.reason.includes('Empty retrieval evidence'));
    });

    it('returns UNABLE_TO_VERIFY with Spanish text when language is es and evidence is empty', () => {
      const result = decide({ evidence: [] }, { language: 'es' });
      assert.equal(result.decision, DECISIONS.UNABLE_TO_VERIFY);
      assert.equal(result.text, UNABLE_TO_VERIFY_TEXT.es);
    });

    it('returns UNABLE_TO_VERIFY when input is omitted completely', () => {
      const result = decide();
      assert.equal(result.decision, DECISIONS.UNABLE_TO_VERIFY);
    });
  });

  describe('Confidence Score Threshold Evaluation', () => {
    it('returns UNABLE_TO_VERIFY when all evidence scores fall below default minScore (0.5)', () => {
      const weakEvidence = [
        { item_id: 'ev1', score: 0.35, quote: 'Vague mention of services' },
        { item_id: 'ev2', score: 0.20, quote: 'Tangential reference' }
      ];

      const result = decide({ evidence: weakEvidence });
      assert.equal(result.decision, DECISIONS.UNABLE_TO_VERIFY);
      assert.equal(result.score, 0.35);
      assert.equal(result.minScore, 0.5);
      assert.equal(result.text, UNABLE_TO_VERIFY_TEXT.en);
      assert.ok(result.reason.includes('below required minimum threshold'));
    });

    it('respects custom minScore option', () => {
      const evidence = [{ item_id: 'ev1', score: 0.65, quote: 'Good evidence' }];

      // Default minScore (0.5) -> ANSWER
      const defaultPass = decide({ evidence });
      assert.equal(defaultPass.decision, DECISIONS.ANSWER);

      // Stricter minScore (0.8) -> UNABLE_TO_VERIFY
      const strictFail = decide({ evidence }, { minScore: 0.8 });
      assert.equal(strictFail.decision, DECISIONS.UNABLE_TO_VERIFY);
      assert.equal(strictFail.score, 0.65);
      assert.equal(strictFail.minScore, 0.8);
    });

    it('allows answer when score is exactly equal to minScore boundary', () => {
      const boundaryEvidence = [{ item_id: 'ev1', score: 0.5, quote: 'Boundary citation' }];
      const result = decide({ evidence: boundaryEvidence }, { minScore: 0.5 });
      assert.equal(result.decision, DECISIONS.ANSWER);
      assert.equal(result.score, 0.5);
    });
  });

  describe('Grounded Answer Decisions', () => {
    it('approves ANSWER when high-confidence evidence is provided', () => {
      const strongEvidence = [
        { item_id: 'ev1', score: 0.92, quote: 'Emergency fee is $99 flat.' },
        { item_id: 'ev2', score: 0.40, quote: 'Low relevance snippet.' }
      ];

      const result = decide({ evidence: strongEvidence });
      assert.equal(result.decision, DECISIONS.ANSWER);
      assert.equal(result.score, 0.92);
      assert.equal(result.topEvidence.item_id, 'ev1');
      assert.equal(result.evidence.length, 1); // Only items meeting minScore are retained
      assert.equal(result.evidence[0].item_id, 'ev1');
    });

    it('retains multiple evidence items meeting the confidence threshold in score-descending order', () => {
      const multiEvidence = [
        { item_id: 'ev_mid', score: 0.70, quote: 'Mid citation' },
        { item_id: 'ev_high', score: 0.95, quote: 'Top citation' },
        { item_id: 'ev_low', score: 0.30, quote: 'Sub-threshold citation' }
      ];

      const result = decide({ evidence: multiEvidence });
      assert.equal(result.decision, DECISIONS.ANSWER);
      assert.equal(result.evidence.length, 2);
      assert.equal(result.evidence[0].item_id, 'ev_high');
      assert.equal(result.evidence[1].item_id, 'ev_mid');
    });
  });

  describe('Conflict Escalation (NEEDS_HUMAN)', () => {
    it('escalates to NEEDS_HUMAN when conflicts are detected, even if evidence confidence is high', () => {
      const highEvidence = [{ item_id: 'ev1', score: 0.99, quote: 'Authoritative quote' }];
      const conflictRecord = {
        hasConflict: true,
        conflictType: 'STRUCTURED',
        status: 'CONFLICT',
        key: 'pricing.service'
      };

      const result = decide({ evidence: highEvidence, conflicts: [conflictRecord] });
      assert.equal(result.decision, DECISIONS.NEEDS_HUMAN);
      assert.equal(result.conflict, conflictRecord);
      assert.ok(result.reason.includes('Knowledge conflict detected'));
    });

    it('accepts single conflict object instead of array', () => {
      const conflictObj = {
        hasConflict: true,
        conflictType: 'UNSTRUCTURED_POSSIBLE',
        status: 'POSSIBLE_CONFLICT'
      };

      const result = decide({ conflicts: conflictObj });
      assert.equal(result.decision, DECISIONS.NEEDS_HUMAN);
      assert.equal(result.conflict, conflictObj);
    });

    it('does not escalate when conflict object has hasConflict: false', () => {
      const nonConflict = { hasConflict: false, status: 'NO_CONFLICT' };
      const evidence = [{ item_id: 'ev1', score: 0.85, quote: 'Clean data' }];

      const result = decide({ evidence, conflicts: [nonConflict] });
      assert.equal(result.decision, DECISIONS.ANSWER);
    });
  });

  describe('End-to-End Integration with conflict module', () => {
    it('escalates to NEEDS_HUMAN when detectStructuredConflict finds equal-priority collision', () => {
      const candidate1 = { key: 'labor.rate', value: '$85', priority: 50 };
      const candidate2 = { key: 'labor.rate', value: '$120', priority: 50 };
      const conflictFinding = detectStructuredConflict([candidate1, candidate2]);

      assert.equal(conflictFinding.hasConflict, true);

      const decision = decide({
        evidence: [{ item_id: 'ev1', score: 0.95, quote: 'Labor is $85' }],
        conflicts: [conflictFinding]
      });

      assert.equal(decision.decision, DECISIONS.NEEDS_HUMAN);
      assert.equal(decision.conflict.conflictType, 'STRUCTURED');
    });

    it('approves ANSWER when detectStructuredConflict resolves cleanly via priority hierarchy', () => {
      const lower = { key: 'labor.rate', value: '$85', priority: 10 };
      const higher = { key: 'labor.rate', value: '$120', priority: 90 };
      const conflictFinding = detectStructuredConflict([lower, higher]);

      assert.equal(conflictFinding.hasConflict, false);

      const decision = decide({
        evidence: [{ item_id: 'ev_win', score: 0.90, quote: 'Priority winner' }],
        conflicts: [conflictFinding]
      });

      assert.equal(decision.decision, DECISIONS.ANSWER);
      assert.equal(decision.evidence[0].item_id, 'ev_win');
    });

    it('escalates to NEEDS_HUMAN when detectUnstructuredConflict finds diverging numbers', () => {
      const chunkA = { source_id: 's1', quote: 'Fee is $50' };
      const chunkB = { source_id: 's2', quote: 'Fee is $100' };
      const unstructuredConflict = detectUnstructuredConflict([chunkA, chunkB], 'fee query');

      assert.equal(unstructuredConflict.hasConflict, true);

      const decision = decide({
        evidence: [{ item_id: 'chunkA', score: 0.88, quote: 'Fee is $50' }],
        conflicts: [unstructuredConflict]
      });

      assert.equal(decision.decision, DECISIONS.NEEDS_HUMAN);
      assert.equal(decision.conflict.conflictType, 'UNSTRUCTURED_POSSIBLE');
    });
  });
});
