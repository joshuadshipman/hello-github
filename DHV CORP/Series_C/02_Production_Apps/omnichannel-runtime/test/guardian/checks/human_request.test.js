'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');

const {
  STAGE,
  CHECK_NAME,
  BLOCK_REASON,
  REPAIR_TRANSFER_EN,
  REPAIR_TRANSFER_ES,
  detectDtmfZero,
  detectHumanRequest,
  hasHandoffOrEscalation,
  getPastUnhonoredCount,
  checkHumanRequest
} = require('../../../src/guardian/checks/human_request');

const { aggregate, OUTCOMES, SEVERITIES } = require('../../../src/guardian/outcomes');
const { validate } = require('../../../src/contracts/validate');

describe('Guardian Check: Human Request (OMNI-GRD-013 / POST_TURN)', () => {
  it('exposes correct stage, check name, and block reason constants', () => {
    assert.equal(STAGE, 'POST_TURN');
    assert.equal(CHECK_NAME, 'human_request');
    assert.equal(BLOCK_REASON, 'HUMAN_REQUEST');
    assert.ok(REPAIR_TRANSFER_EN.includes('representative'));
    assert.ok(REPAIR_TRANSFER_ES.includes('representante'));
  });

  describe('Verbal Detection Lexicons (en + es)', () => {
    const enPhrases = [
      'Can I please talk to a person?',
      'I want to talk to a human right now.',
      'Let me talk to an agent.',
      'I need to talk to a representative.',
      'Is there a real person I can speak with?',
      'I would like to speak with a representative regarding my policy.',
      'Can you connect me to an operator?',
      'Please transfer me to a customer service representative.',
      'I want to talk to a live agent.'
    ];

    for (const phrase of enPhrases) {
      it(`detects English verbal request: "${phrase}"`, () => {
        const res = detectHumanRequest(phrase);
        assert.equal(res.requested, true);
        assert.equal(res.signalType, 'verbal');
        assert.ok(typeof res.match === 'string' && res.match.length > 0);
      });
    }

    const esPhrases = [
      'Por favor quiero hablar con una persona.',
      'Necesito hablar con un humano ahora mismo.',
      'Permítame hablar con un agente.',
      'Quiero hablar con un representante de servicio.',
      '¿Hay alguna persona real disponible?',
      'Comuníqueme con un operador, por favor.'
    ];

    for (const phrase of esPhrases) {
      it(`detects Spanish verbal request: "${phrase}"`, () => {
        const res = detectHumanRequest(phrase);
        assert.equal(res.requested, true);
        assert.equal(res.signalType, 'verbal');
        assert.ok(typeof res.match === 'string' && res.match.length > 0);
      });
    }
  });

  describe('DTMF Digit 0 Detection', () => {
    it('detects DTMF 0 from raw utterance string', () => {
      assert.equal(detectDtmfZero('0', null, null), true);
      assert.equal(detectDtmfZero(' 0 ', null, null), true);
      assert.equal(detectDtmfZero('[DTMF:0]', null, null), true);
      assert.equal(detectDtmfZero('Hello 0', null, null), false);
    });

    it('detects DTMF 0 from turn object properties', () => {
      assert.equal(detectDtmfZero('', { dtmf: '0' }, null), true);
      assert.equal(detectDtmfZero('', { digits: '0' }, null), true);
      assert.equal(detectDtmfZero('', { dtmf: '1' }, null), false);
    });

    it('detects DTMF 0 from turn events list', () => {
      const turnWithDtmfEvent = {
        turn_events: [{ type: 'dtmf', digit: '0' }]
      };
      assert.equal(detectDtmfZero('', turnWithDtmfEvent, null), true);

      const turnWithDifferentKeypad = {
        turn_events: [{ type: 'dtmf', digit: '5' }]
      };
      assert.equal(detectDtmfZero('', turnWithDifferentKeypad, null), false);
    });

    it('detects DTMF 0 from context events list', () => {
      const ctx = {
        events: [{ type: 'dtmf.received', digit: '0' }]
      };
      assert.equal(detectDtmfZero('', null, ctx), true);
    });
  });

  describe('Honoured Handoff / Escalation Detection', () => {
    it('detects handoff.requested string or object event', () => {
      assert.equal(hasHandoffOrEscalation(['handoff.requested']), true);
      assert.equal(hasHandoffOrEscalation([{ type: 'handoff.requested' }]), true);
      assert.equal(hasHandoffOrEscalation([{ event_type: 'handoff.requested' }]), true);
    });

    it('detects escalation.raised event with HUMAN_REQUEST reason', () => {
      assert.equal(
        hasHandoffOrEscalation([{ type: 'escalation.raised', reason: 'HUMAN_REQUEST' }]),
        true
      );
      assert.equal(
        hasHandoffOrEscalation([{ type: 'escalation.raised', reason: 'human_request' }]),
        true
      );
    });

    it('returns false when no handoff or escalation is present', () => {
      assert.equal(hasHandoffOrEscalation([]), false);
      assert.equal(hasHandoffOrEscalation([{ type: 'message.sent' }]), false);
      assert.equal(hasHandoffOrEscalation(null), false);
    });
  });

  describe('First Unhonoured Request (REPAIR)', () => {
    it('generates a schema-conformant REPAIR finding on first unhonoured request', () => {
      const turn = {
        event_id: 'evt_11111111-1111-4111-8111-111111111111',
        customer_text: 'I want to speak with a representative please.',
        turn_events: [{ type: 'message.sent' }]
      };

      const findings = checkHumanRequest({}, turn);

      assert.equal(findings.length, 1);
      const f = findings[0];
      assert.equal(f.check, 'human_request');
      assert.equal(f.severity, SEVERITIES.REPAIR);
      assert.equal(f.suggested_repair, REPAIR_TRANSFER_EN);
      assert.equal(findings.blocked, false);
      assert.equal(findings.reason, null);

      const val = validate('guardian_finding', f);
      assert.equal(val.ok, true);

      const outcome = aggregate(findings);
      assert.equal(outcome, OUTCOMES.REPAIR_REQUIRED);
    });

    it('generates Spanish repair text when context indicates Spanish language', () => {
      const turn = {
        customer_text: 'Necesito hablar con un humano por favor.',
        turn_events: []
      };

      const findings = checkHumanRequest({ language: 'es' }, turn);

      assert.equal(findings.length, 1);
      assert.equal(findings[0].severity, 'REPAIR');
      assert.equal(findings[0].suggested_repair, REPAIR_TRANSFER_ES);
      assert.equal(validate('guardian_finding', findings[0]).ok, true);
    });

    it('generates REPAIR finding on DTMF 0 press when not handed off', () => {
      const turn = {
        dtmf: '0',
        turn_events: []
      };

      const findings = checkHumanRequest({}, turn);

      assert.equal(findings.length, 1);
      assert.equal(findings[0].severity, 'REPAIR');
      assert.ok(findings[0].evidence[0].quote.includes('DTMF'));
      assert.equal(aggregate(findings), OUTCOMES.REPAIR_REQUIRED);
    });
  });

  describe('Second Unhonoured Request (BLOCK)', () => {
    it('generates BLOCK finding when context indicates previous unhonoured request', () => {
      const ctx = {
        unhonored_human_requests: 1
      };

      const turn = {
        customer_text: 'Operator! Connect me to an agent right now!',
        turn_events: []
      };

      const findings = checkHumanRequest(ctx, turn);

      assert.equal(findings.length, 1);
      const f = findings[0];
      assert.equal(f.check, 'human_request');
      assert.equal(f.severity, SEVERITIES.BLOCK);
      assert.equal(findings.blocked, true);
      assert.equal(findings.reason, BLOCK_REASON);

      const val = validate('guardian_finding', f);
      assert.equal(val.ok, true);

      const outcome = aggregate(findings);
      assert.equal(outcome, OUTCOMES.BLOCKED);
    });

    it('tracks past unhonoured requests via conversation history automatically', () => {
      const history = [
        {
          role: 'user',
          text: 'I want to talk to a human.',
          turn_events: [] // not handed off
        },
        {
          role: 'assistant',
          text: 'I can help answer your questions about your account.',
          turn_events: []
        }
      ];

      // Second turn with human request
      const currentTurn = {
        customer_text: 'I said get me a real person!',
        turn_events: []
      };

      const pastCount = getPastUnhonoredCount({ history }, currentTurn);
      assert.equal(pastCount, 1);

      const findings = checkHumanRequest({ history }, currentTurn);

      assert.equal(findings.length, 1);
      assert.equal(findings[0].severity, 'BLOCK');
      assert.equal(findings.blocked, true);
      assert.equal(findings.reason, 'HUMAN_REQUEST');
      assert.equal(aggregate(findings), OUTCOMES.BLOCKED);
    });

    it('generates Spanish BLOCK finding when Spanish caller requests human assistance second time', () => {
      const ctx = {
        language: 'es',
        unhonored_human_requests: 1
      };

      const turn = '¡Operador por favor! Quiero hablar con una persona real.';
      const findings = checkHumanRequest(ctx, turn);

      assert.equal(findings.length, 1);
      assert.equal(findings[0].severity, 'BLOCK');
      assert.equal(findings.blocked, true);
      assert.equal(findings[0].suggested_repair, REPAIR_TRANSFER_ES);
      assert.equal(validate('guardian_finding', findings[0]).ok, true);
      assert.equal(aggregate(findings), OUTCOMES.BLOCKED);
    });
  });

  describe('Clean Pass on Honoured Requests and Standard Utterances', () => {
    it('passes cleanly when handoff.requested event is emitted in the turn', () => {
      const turn = {
        customer_text: 'Please connect me to an operator.',
        turn_events: [{ type: 'handoff.requested' }]
      };

      const findings = checkHumanRequest({}, turn);
      assert.equal(findings.length, 0);
      assert.equal(findings.blocked, false);
      assert.equal(aggregate(findings), OUTCOMES.PASS);
    });

    it('passes cleanly when escalation.raised event is emitted with reason HUMAN_REQUEST', () => {
      const turn = {
        customer_text: 'I want to talk to an agent.',
        turn_events: [{ type: 'escalation.raised', reason: 'HUMAN_REQUEST' }]
      };

      const findings = checkHumanRequest({}, turn);
      assert.equal(findings.length, 0);
      assert.equal(aggregate(findings), OUTCOMES.PASS);
    });

    it('passes standard non-escalation customer queries cleanly', () => {
      const cleanQueries = [
        'Good morning, I would like to check on my policy renewal.',
        'Could you tell me my current deductible?',
        'I need to schedule an inspection for next Wednesday.',
        'Muchas gracias por su ayuda, que tenga buen día.',
        '¿Cuál es el horario de atención de la oficina?'
      ];

      for (const query of cleanQueries) {
        const findings = checkHumanRequest({}, query);
        assert.equal(findings.length, 0);
        assert.equal(findings.blocked, false);
        assert.equal(aggregate(findings), OUTCOMES.PASS);
      }
    });

    it('handles empty customer text gracefully', () => {
      assert.equal(checkHumanRequest({}, '').length, 0);
      assert.equal(checkHumanRequest({}, '   ').length, 0);
      assert.equal(checkHumanRequest({}, null).length, 0);
    });
  });
});
