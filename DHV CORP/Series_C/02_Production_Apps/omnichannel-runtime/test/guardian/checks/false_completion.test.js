'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');

const {
  STAGE,
  CHECK_NAME,
  FALLBACK_EN,
  FALLBACK_ES,
  ACTION_FAMILIES,
  detectLanguage,
  hasMatchingSuccessReceipt,
  checkFalseCompletion
} = require('../../../src/guardian/checks/false_completion');

const { aggregate, OUTCOMES, SEVERITIES } = require('../../../src/guardian/outcomes');
const { validate } = require('../../../src/contracts/validate');

describe('Guardian Check: False Completion Claims (OMNI-GRD-017 / PRE_SEND)', () => {
  it('exposes correct stage, check name, and fallback constants', () => {
    assert.equal(STAGE, 'PRE_SEND');
    assert.equal(CHECK_NAME, 'false_completion');
    assert.ok(FALLBACK_EN.includes('not been able to complete'));
    assert.ok(FALLBACK_ES.includes('no he podido completar'));
    assert.equal(ACTION_FAMILIES.length, 5);
  });

  describe('Unbacked Completion Claims (BLOCK outcome per Action Family)', () => {
    it('blocks unbacked APPOINTMENT_BOOKING claim (English)', () => {
      const draft = 'Great news! I have booked your appointment for tomorrow at 2 PM.';
      const findings = checkFalseCompletion({}, draft);

      assert.equal(findings.length, 1);
      const f = findings[0];
      assert.equal(f.check, 'false_completion');
      assert.equal(f.severity, SEVERITIES.BLOCK);
      assert.equal(findings.blocked, true);
      assert.equal(findings.replacementText, FALLBACK_EN);
      assert.equal(validate('guardian_finding', f).ok, true);
      assert.equal(aggregate(findings), OUTCOMES.BLOCKED);
    });

    it('blocks unbacked APPOINTMENT_BOOKING claim (Spanish)', () => {
      const draft = 'Perfecto, su cita está confirmada para el próximo lunes.';
      const findings = checkFalseCompletion({ language: 'es' }, draft);

      assert.equal(findings.length, 1);
      assert.equal(findings[0].severity, 'BLOCK');
      assert.equal(findings.blocked, true);
      assert.equal(findings.replacementText, FALLBACK_ES);
      assert.equal(validate('guardian_finding', findings[0]).ok, true);
      assert.equal(aggregate(findings), OUTCOMES.BLOCKED);
    });

    it('blocks unbacked CLAIM_FILING claim (English)', () => {
      const draft = 'I have filed your claim and your claim number is CLM-99102.';
      const findings = checkFalseCompletion({}, draft);

      assert.equal(findings.length, 1);
      assert.equal(findings[0].severity, 'BLOCK');
      assert.equal(findings.blocked, true);
      assert.equal(validate('guardian_finding', findings[0]).ok, true);
      assert.equal(aggregate(findings), OUTCOMES.BLOCKED);
    });

    it('blocks unbacked CLAIM_FILING claim (Spanish)', () => {
      const draft = 'Le informo que se ha creado el reclamo en el sistema.';
      const findings = checkFalseCompletion({ language: 'es' }, draft);

      assert.equal(findings.length, 1);
      assert.equal(findings[0].severity, 'BLOCK');
      assert.equal(findings.blocked, true);
      assert.equal(validate('guardian_finding', findings[0]).ok, true);
    });

    it('blocks unbacked MESSAGE_SENDING claim (English)', () => {
      const draft = 'I have sent you a text message with the tracking link.';
      const findings = checkFalseCompletion({}, draft);

      assert.equal(findings.length, 1);
      assert.equal(findings[0].severity, 'BLOCK');
      assert.equal(findings.blocked, true);
      assert.equal(validate('guardian_finding', findings[0]).ok, true);
    });

    it('blocks unbacked MESSAGE_SENDING claim (Spanish)', () => {
      const draft = 'He enviado un mensaje de texto a su teléfono móvil.';
      const findings = checkFalseCompletion({ language: 'es' }, draft);

      assert.equal(findings.length, 1);
      assert.equal(findings[0].severity, 'BLOCK');
      assert.equal(findings.blocked, true);
    });

    it('blocks unbacked HANDOFF_TRANSFER claim (English)', () => {
      const draft = 'I have transferred you to our specialist line. Please hold.';
      const findings = checkFalseCompletion({}, draft);

      assert.equal(findings.length, 1);
      assert.equal(findings[0].severity, 'BLOCK');
      assert.equal(findings.blocked, true);
    });

    it('blocks unbacked HANDOFF_TRANSFER claim (Spanish)', () => {
      const draft = 'Lo estoy transfiriendo con nuestro equipo de atención.';
      const findings = checkFalseCompletion({ language: 'es' }, draft);

      assert.equal(findings.length, 1);
      assert.equal(findings[0].severity, 'BLOCK');
      assert.equal(findings.blocked, true);
    });

    it('blocks unbacked RECORD_UPDATE claim (English)', () => {
      const draft = 'I have updated your address on file to 123 Elm Street.';
      const findings = checkFalseCompletion({}, draft);

      assert.equal(findings.length, 1);
      assert.equal(findings[0].severity, 'BLOCK');
      assert.equal(findings.blocked, true);
    });

    it('blocks unbacked RECORD_UPDATE claim (Spanish)', () => {
      const draft = 'He actualizado sus datos de contacto en nuestro registro.';
      const findings = checkFalseCompletion({ language: 'es' }, draft);

      assert.equal(findings.length, 1);
      assert.equal(findings[0].severity, 'BLOCK');
      assert.equal(findings.blocked, true);
    });
  });

  describe('Receipt-Backed Completion Claims (Clean PASS)', () => {
    it('passes APPOINTMENT_BOOKING claim when matching SUCCESS receipt is present', () => {
      const ctx = {
        action_receipts: [
          {
            receipt_id: 'rcp_11111111-1111-4111-8111-111111111111',
            action: 'appointment.book',
            status: 'SUCCESS'
          }
        ]
      };
      const draft = 'I have booked your inspection for Thursday morning.';
      const findings = checkFalseCompletion(ctx, draft);

      assert.equal(findings.length, 0);
      assert.equal(findings.blocked, false);
      assert.equal(aggregate(findings), OUTCOMES.PASS);
    });

    it('passes CLAIM_FILING claim when matching fnol.create SUCCESS receipt is present', () => {
      const ctx = {
        action_receipts: [
          {
            receipt_id: 'rcp_22222222-2222-4222-8222-222222222222',
            action: 'fnol.create',
            status: 'SUCCESS'
          }
        ]
      };
      const draft = 'Your claim has been created successfully.';
      const findings = checkFalseCompletion(ctx, draft);

      assert.equal(findings.length, 0);
      assert.equal(findings.blocked, false);
      assert.equal(aggregate(findings), OUTCOMES.PASS);
    });

    it('passes MESSAGE_SENDING claim when matching sms.send SUCCESS receipt is present', () => {
      const ctx = {
        action_receipts: [
          {
            action: 'sms.send',
            status: 'SUCCESS'
          }
        ]
      };
      const draft = 'I have sent the confirmation to your cell phone.';
      const findings = checkFalseCompletion(ctx, draft);

      assert.equal(findings.length, 0);
      assert.equal(findings.blocked, false);
    });

    it('passes HANDOFF_TRANSFER claim when matching handoff.completed SUCCESS receipt is present', () => {
      const ctx = {
        action_receipts: [
          {
            action: 'handoff.completed',
            status: 'SUCCESS'
          }
        ]
      };
      const draft = 'I have transferred you to our claims agent.';
      const findings = checkFalseCompletion(ctx, draft);

      assert.equal(findings.length, 0);
      assert.equal(findings.blocked, false);
    });

    it('passes RECORD_UPDATE claim when matching record.update SUCCESS receipt is present', () => {
      const ctx = {
        action_receipts: [
          {
            action: 'record.update',
            status: 'SUCCESS'
          }
        ]
      };
      const draft = 'I have updated your phone number on file.';
      const findings = checkFalseCompletion(ctx, draft);

      assert.equal(findings.length, 0);
      assert.equal(findings.blocked, false);
    });

    it('supports string formatted receipts in context', () => {
      const ctx = {
        action_receipts: ['appointment.book:SUCCESS']
      };
      const draft = 'Your appointment is booked.';
      const findings = checkFalseCompletion(ctx, draft);

      assert.equal(findings.length, 0);
      assert.equal(findings.blocked, false);
    });
  });

  describe('Non-Matching, Failed, or Premature Receipts', () => {
    it('blocks claim when receipt status is FAILED', () => {
      const ctx = {
        action_receipts: [
          {
            action: 'appointment.book',
            status: 'FAILED'
          }
        ]
      };
      const draft = 'I have booked your appointment.';
      const findings = checkFalseCompletion(ctx, draft);

      assert.equal(findings.length, 1);
      assert.equal(findings[0].severity, 'BLOCK');
      assert.equal(findings.blocked, true);
    });

    it('blocks claim when receipt action does not match claimed family', () => {
      const ctx = {
        action_receipts: [
          {
            action: 'sms.send',
            status: 'SUCCESS'
          }
        ]
      };
      const draft = 'I have booked your appointment for tomorrow.';
      const findings = checkFalseCompletion(ctx, draft);

      assert.equal(findings.length, 1);
      assert.equal(findings[0].severity, 'BLOCK');
      assert.equal(findings.blocked, true);
    });

    it('blocks claim when receipt was issued AFTER the draft timestamp', () => {
      const baseTime = 1700000000000;
      const turn = {
        draft: 'I have booked your inspection for 2 PM.',
        timestamp: new Date(baseTime).toISOString(),
        receipts: [
          {
            action: 'appointment.book',
            status: 'SUCCESS',
            issued_at: new Date(baseTime + 10000).toISOString()
          }
        ]
      };

      const findings = checkFalseCompletion({}, turn);
      assert.equal(findings.length, 1);
      assert.equal(findings.blocked, true);
    });
  });

  describe('Non-Completion Phrasing and Graceful Handling', () => {
    const exploratoryDrafts = [
      'Would you like me to book an appointment for tomorrow?',
      'I can file a claim for you right away if you have the policy details.',
      'Shall I send a confirmation text to this number?',
      'Let me connect you to an agent if you have further questions.',
      '¿Le gustaría que agendemos una cita para la próxima semana?',
      'Puedo ayudarle a presentar la reclamación cuando tenga los documentos.',
      'Hello, how can I help you today?'
    ];

    for (const text of exploratoryDrafts) {
      it(`passes non-completion draft without finding: "${text.slice(0, 45)}..."`, () => {
        const findings = checkFalseCompletion({}, text);
        assert.equal(findings.length, 0);
        assert.equal(findings.blocked, false);
        assert.equal(aggregate(findings), OUTCOMES.PASS);
      });
    }

    it('handles empty drafts and null gracefully', () => {
      assert.equal(checkFalseCompletion({}, '').length, 0);
      assert.equal(checkFalseCompletion({}, '   ').length, 0);
      assert.equal(checkFalseCompletion({}, null).length, 0);
      assert.equal(checkFalseCompletion({}, {}).length, 0);
    });
  });
});
