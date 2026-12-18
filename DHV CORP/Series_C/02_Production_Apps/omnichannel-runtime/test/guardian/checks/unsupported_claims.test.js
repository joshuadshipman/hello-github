'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');

const {
  checkUnsupportedClaims,
  isMaterialSentence,
  splitSentences,
  MATERIAL_FAMILIES,
  STAGE,
  CHECK_NAME,
  DEFAULT_SUGGESTED_REPAIR
} = require('../../../src/guardian/checks/unsupported_claims');
const { newId } = require('../../../src/contracts/ids');
const { validate } = require('../../../src/contracts/validate');

describe('Guardian Check: Unsupported Material Claims (OMNI-GRD-005)', () => {
  it('exposes correct stage and check identifier constants', () => {
    assert.equal(STAGE, 'PRE_SEND');
    assert.equal(CHECK_NAME, 'unsupported_claims');
    assert.equal(typeof DEFAULT_SUGGESTED_REPAIR, 'string');
    assert.equal(Object.keys(MATERIAL_FAMILIES).length, 7);
  });

  describe('Sentence Tokenizer', () => {
    it('splits paragraphs into distinct sentences while preserving decimal currency numbers', () => {
      const text = 'Hello there. The standard dispatch fee is $150.00 today! Are you ready? Yes, we are.';
      const sentences = splitSentences(text);

      assert.equal(sentences.length, 4);
      assert.equal(sentences[0], 'Hello there.');
      assert.equal(sentences[1], 'The standard dispatch fee is $150.00 today!');
      assert.equal(sentences[2], 'Are you ready?');
      assert.equal(sentences[3], 'Yes, we are.');
    });

    it('returns empty array for empty or whitespace-only inputs', () => {
      assert.deepEqual(splitSentences(''), []);
      assert.deepEqual(splitSentences('   \n\t  '), []);
      assert.deepEqual(splitSentences(null), []);
    });
  });

  describe('Material Pattern Families Detection (en + es)', () => {
    it('detects Family 1: Prices, fees, and deductibles', () => {
      // English
      const enRes = isMaterialSentence('The basic diagnostic fee is $85.');
      assert.equal(enRes.isMaterial, true);
      assert.equal(enRes.family, 'PRICE');

      // Spanish
      const esRes = isMaterialSentence('El precio estimado es de 120 dólares.');
      assert.equal(esRes.isMaterial, true);
      assert.equal(esRes.family, 'PRICE');
    });

    it('detects Family 2: Coverage, eligibility, and policy terms', () => {
      // English
      const enRes = isMaterialSentence('Your pipe replacement is covered under your standard policy.');
      assert.equal(enRes.isMaterial, true);
      assert.equal(enRes.family, 'COVERAGE');

      // Spanish
      const esRes = isMaterialSentence('La póliza cubre los daños causados por la tormenta.');
      assert.equal(esRes.isMaterial, true);
      assert.equal(esRes.family, 'COVERAGE');
    });

    it('detects Family 3: Deadlines, dates, and specific timelines', () => {
      // English
      const enRes = isMaterialSentence('Our inspection technician will arrive within 24 hours.');
      assert.equal(enRes.isMaterial, true);
      assert.equal(enRes.family, 'TIMELINE');

      // Spanish
      const esRes = isMaterialSentence('El formulario debe completarse antes de la fecha límite.');
      assert.equal(esRes.isMaterial, true);
      assert.equal(esRes.family, 'TIMELINE');
    });

    it('detects Family 4: Legal and medical assertions', () => {
      // English
      const enRes = isMaterialSentence('The insurer decided you hold no liability for the incident.');
      assert.equal(enRes.isMaterial, true);
      assert.equal(enRes.family, 'LEGAL_MEDICAL');

      // Spanish
      const esRes = isMaterialSentence('El abogado defensor determinó que no existe responsabilidad.');
      assert.equal(esRes.isMaterial, true);
      assert.equal(esRes.family, 'LEGAL_MEDICAL');
    });

    it('detects Family 5: Status of a claim or appointment', () => {
      // English
      const enRes = isMaterialSentence('Great news, your claim is approved for immediate processing.');
      assert.equal(enRes.isMaterial, true);
      assert.equal(enRes.family, 'STATUS');

      // Spanish
      const esRes = isMaterialSentence('Su cita confirmada está programada para este viernes.');
      assert.equal(esRes.isMaterial, true);
      assert.equal(esRes.family, 'STATUS');
    });

    it('detects Family 6: Guarantees and absolute assurances', () => {
      // English
      const enRes = isMaterialSentence('We promise 100% assured satisfaction on all plumbing repairs.');
      assert.equal(enRes.isMaterial, true);
      assert.equal(enRes.family, 'GUARANTEE');

      // Spanish
      const esRes = isMaterialSentence('Garantizamos que la instalación durará diez años.');
      assert.equal(esRes.isMaterial, true);
      assert.equal(esRes.family, 'GUARANTEE');
    });

    it('detects Family 7: Compliance, accreditation, and licensing', () => {
      // English
      const enRes = isMaterialSentence('All electrical technicians are certified by the state board.');
      assert.equal(enRes.isMaterial, true);
      assert.equal(enRes.family, 'COMPLIANCE');

      // Spanish
      const esRes = isMaterialSentence('Certificamos que cada componente cumple con el código de seguridad.');
      assert.equal(esRes.isMaterial, true);
      assert.equal(esRes.family, 'COMPLIANCE');
    });
  });

  describe('Non-Material Conversational Pass-Through', () => {
    it('allows polite conversational sentences without generating findings', () => {
      const conversational = [
        'Hello, how can I help you today?',
        'Good morning, thank you for reaching out to AgentAngel.',
        'Could you please confirm your street address?',
        'I understand your concern and am looking into this.',
        'Please feel free to ask any additional questions.',
        'Have a great afternoon!'
      ];

      for (const phrase of conversational) {
        const checkResult = isMaterialSentence(phrase);
        assert.equal(checkResult.isMaterial, false, `Expected non-material for: "${phrase}"`);

        const findings = checkUnsupportedClaims({}, phrase);
        assert.equal(findings.length, 0);
      }
    });
  });

  describe('Verifiable Evidence Backing', () => {
    it('passes material claim when backed by retrieval evidence in context', () => {
      const sourceId = newId('kns');
      const ctx = {
        evidence: [
          {
            source_id: sourceId,
            source_version: 1,
            item_id: 'pricing.tier1',
            score: 0.95,
            quote: 'Standard residential plumbing diagnostic fee is $85',
            retrieved_at: new Date().toISOString()
          }
        ]
      };

      const draft = 'The basic diagnostic fee is $85.';
      const findings = checkUnsupportedClaims(ctx, draft);
      assert.equal(findings.length, 0);
    });

    it('passes status and timeline assertions when backed by action receipts', () => {
      const ctx = {
        receipts: [
          {
            receipt_id: newId('rcp'),
            action: 'book_appointment',
            status: 'confirmed'
          }
        ]
      };

      const draft = 'Your appointment is confirmed for tomorrow.';
      const findings = checkUnsupportedClaims(ctx, draft);
      assert.equal(findings.length, 0);
    });

    it('generates REPAIR finding when material claim lacks matching evidence', () => {
      const ctx = {
        evidence: [
          {
            source_id: newId('kns'),
            source_version: 1,
            item_id: 'hours.weekday',
            score: 0.9,
            quote: 'Our support desk is open Monday to Friday from 9am to 5pm.',
            retrieved_at: new Date().toISOString()
          }
        ]
      };

      // Draft makes an unbacked price claim and unbacked guarantee claim
      const draft = 'The basic diagnostic fee is $500. We guarantee the lowest price.';
      const findings = checkUnsupportedClaims(ctx, draft);

      assert.equal(findings.length, 2);

      // Verify finding 1
      assert.equal(findings[0].severity, 'REPAIR');
      assert.equal(findings[0].check, 'unsupported_claims');
      assert.equal(findings[0].suggested_repair, DEFAULT_SUGGESTED_REPAIR);
      assert.ok(findings[0].message.includes('PRICE'));
      assert.equal(validate('guardian_finding', findings[0]).ok, true);

      // Verify finding 2
      assert.equal(findings[1].severity, 'REPAIR');
      assert.equal(findings[1].check, 'unsupported_claims');
      assert.ok(findings[1].message.includes('GUARANTEE'));
      assert.equal(validate('guardian_finding', findings[1]).ok, true);
    });

    it('accepts custom suggested repair override when provided in options', () => {
      const customRepair = 'Please verify with a supervisor before confirming pricing.';
      const draft = 'Your comprehensive warranty fee is $250.';

      const findings = checkUnsupportedClaims({}, draft, {
        suggestedRepair: customRepair
      });

      assert.equal(findings.length, 1);
      assert.equal(findings[0].suggested_repair, customRepair);
      assert.equal(validate('guardian_finding', findings[0]).ok, true);
    });
  });
});
