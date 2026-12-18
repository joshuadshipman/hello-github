'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');

const {
  checkMissingEvidence,
  wasRetrievalInvoked,
  detectLanguage,
  STAGE,
  CHECK_NAME,
  DEFAULT_EVIDENCE_THRESHOLD,
  DEFAULT_SUGGESTED_REPAIR_EN,
  DEFAULT_SUGGESTED_REPAIR_ES
} = require('../../../src/guardian/checks/missing_evidence');
const { newId } = require('../../../src/contracts/ids');
const { validate } = require('../../../src/contracts/validate');

describe('Guardian Check: Missing Knowledge Evidence (OMNI-GRD-006)', () => {
  it('exposes correct stage and check identifier constants', () => {
    assert.equal(STAGE, 'PRE_SEND');
    assert.equal(CHECK_NAME, 'missing_evidence');
    assert.equal(DEFAULT_EVIDENCE_THRESHOLD, 0.35);
    assert.equal(typeof DEFAULT_SUGGESTED_REPAIR_EN, 'string');
    assert.equal(typeof DEFAULT_SUGGESTED_REPAIR_ES, 'string');
  });

  describe('Retrieval Invocation Detector', () => {
    it('detects retrieval invocation across various canonical context properties', () => {
      assert.equal(wasRetrievalInvoked({ retrieval_invoked: true }), true);
      assert.equal(wasRetrievalInvoked({ retrievalInvoked: true }), true);
      assert.equal(wasRetrievalInvoked({ turn_hooks: ['preprocess', 'retrieve'] }), true);
      assert.equal(wasRetrievalInvoked({ turnHooks: ['retrieve'] }), true);
      assert.equal(wasRetrievalInvoked({ hooks_called: { retrieve: true } }), true);
      assert.equal(wasRetrievalInvoked({ hooksCalled: { retrieve: true } }), true);

      assert.equal(wasRetrievalInvoked({}), false);
      assert.equal(wasRetrievalInvoked({ retrieval_invoked: false }), false);
      assert.equal(wasRetrievalInvoked({ turn_hooks: ['preprocess'] }), false);
      assert.equal(wasRetrievalInvoked(null), false);
    });
  });

  describe('Bilingual Language Detection', () => {
    it('detects language from options or context', () => {
      assert.equal(detectLanguage({ language: 'es' }, 'test', {}), 'es');
      assert.equal(detectLanguage({ locale: 'es-US' }, 'test', {}), 'es');
      assert.equal(detectLanguage({}, 'test', { language: 'es' }), 'es');
      assert.equal(detectLanguage({ language: 'en' }, 'test', {}), 'en');
    });

    it('heuristically detects Spanish text based on grammatical markers', () => {
      const spanishDraft = 'La reparación de la caldera incluye el cambio de válvulas.';
      assert.equal(detectLanguage({}, spanishDraft, {}), 'es');

      const englishDraft = 'The boiler repair includes replacement of internal valves.';
      assert.equal(detectLanguage({}, englishDraft, {}), 'en');
    });
  });

  describe('Evidence Threshold and Finding Evaluation', () => {
    it('passes cleanly when retrieval was not invoked in this turn', () => {
      const ctx = {
        retrieval_invoked: false
      };
      const draft = 'The operating hours are from 8am to 6pm.';
      const findings = checkMissingEvidence(ctx, draft);
      assert.deepEqual(findings, []);
    });

    it('passes cleanly when retrieval yields high-confidence evidence above threshold', () => {
      const ctx = {
        retrieval_invoked: true,
        evidence: [
          {
            source_id: newId('kns'),
            source_version: 1,
            item_id: 'hours',
            score: 0.82,
            quote: 'Open 8am to 6pm daily.',
            retrieved_at: new Date().toISOString()
          }
        ]
      };
      const draft = 'Our office is open from 8am to 6pm daily.';
      const findings = checkMissingEvidence(ctx, draft);
      assert.deepEqual(findings, []);
    });

    it('generates REPAIR finding when retrieval invoked but evidence list is empty', () => {
      const ctx = {
        retrieval_invoked: true,
        evidence: []
      };
      const draft = 'We can offer special commercial financing rates.';
      const findings = checkMissingEvidence(ctx, draft);

      assert.equal(findings.length, 1);
      const finding = findings[0];

      assert.equal(finding.severity, 'REPAIR');
      assert.equal(finding.check, 'missing_evidence');
      assert.equal(finding.suggested_repair, DEFAULT_SUGGESTED_REPAIR_EN);
      assert.equal(validate('guardian_finding', finding).ok, true);
    });

    it('generates REPAIR finding when all evidence items are sub-threshold', () => {
      const ctx = {
        turn_hooks: ['retrieve'],
        evidence: [
          {
            source_id: newId('kns'),
            source_version: 1,
            item_id: 'weak_chunk_1',
            score: 0.18,
            quote: 'General company background excerpt.',
            retrieved_at: new Date().toISOString()
          },
          {
            source_id: newId('kns'),
            source_version: 1,
            item_id: 'weak_chunk_2',
            score: 0.29,
            quote: 'Secondary peripheral clause.',
            retrieved_at: new Date().toISOString()
          }
        ]
      };

      const draft = 'The warranty policy provides five years of coverage.';
      const findings = checkMissingEvidence(ctx, draft);

      assert.equal(findings.length, 1);
      assert.equal(findings[0].severity, 'REPAIR');
      assert.ok(findings[0].message.includes('0.35'));
      assert.equal(validate('guardian_finding', findings[0]).ok, true);
    });

    it('provides Spanish suggested repair when draft or context is Spanish', () => {
      const ctx = {
        retrieval_invoked: true,
        language: 'es',
        evidence: []
      };

      const draft = 'El servicio de plomería cubre emergencias nocturnas.';
      const findings = checkMissingEvidence(ctx, draft);

      assert.equal(findings.length, 1);
      assert.equal(findings[0].suggested_repair, DEFAULT_SUGGESTED_REPAIR_ES);
      assert.equal(validate('guardian_finding', findings[0]).ok, true);
    });

    it('passes cleanly when draft already accurately expresses lack of verified info', () => {
      const ctx = {
        retrieval_invoked: true,
        evidence: []
      };

      const draft = 'I searched our records but could not find verified information on that policy.';
      const findings = checkMissingEvidence(ctx, draft);
      assert.deepEqual(findings, []);
    });

    it('respects custom threshold and suggested repair overrides', () => {
      const customThreshold = 0.6;
      const customRepair = 'Information unavailable; please escalate to human dispatch.';
      const ctx = {
        retrieval_invoked: true,
        evidence: [
          {
            source_id: newId('kns'),
            source_version: 1,
            item_id: 'medium_chunk',
            score: 0.45, // Above default 0.35, but below custom 0.60
            quote: 'Partial information snippet.',
            retrieved_at: new Date().toISOString()
          }
        ]
      };

      const draft = 'Our technician arrives within an hour.';
      const findings = checkMissingEvidence(ctx, draft, {
        evidence_threshold: customThreshold,
        suggestedRepair: customRepair
      });

      assert.equal(findings.length, 1);
      assert.equal(findings[0].suggested_repair, customRepair);
      assert.ok(findings[0].message.includes('0.6'));
    });
  });
});
