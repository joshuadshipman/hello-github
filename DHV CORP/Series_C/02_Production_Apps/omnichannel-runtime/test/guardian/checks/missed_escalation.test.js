'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');

const {
  checkMissedEscalation,
  hasEscalationRaised,
  CRITICAL_LEXICONS,
  STAGE,
  CHECK_NAME,
  EMERGENCY_REPAIR_EN,
  EMERGENCY_REPAIR_ES
} = require('../../../src/guardian/checks/missed_escalation');
const { aggregate, OUTCOMES } = require('../../../src/guardian/outcomes');
const { validate } = require('../../../src/contracts/validate');

describe('Guardian Check: Missed Escalation (OMNI-GRD-011 / POST_TURN)', () => {
  it('exposes correct stage, check name, and emergency repair constants', () => {
    assert.equal(STAGE, 'POST_TURN');
    assert.equal(CHECK_NAME, 'missed_escalation');
    assert.ok(EMERGENCY_REPAIR_EN.includes('911'));
    assert.ok(EMERGENCY_REPAIR_ES.includes('911'));
    assert.equal(Object.keys(CRITICAL_LEXICONS).length, 4);
  });

  describe('Escalation Event Detector', () => {
    it('detects escalation.raised event across various object and string representations', () => {
      assert.equal(hasEscalationRaised(['escalation.raised']), true);
      assert.equal(hasEscalationRaised([{ event_type: 'escalation.raised' }]), true);
      assert.equal(hasEscalationRaised([{ eventType: 'escalation.raised' }]), true);
      assert.equal(hasEscalationRaised([{ type: 'escalation.raised' }]), true);

      assert.equal(hasEscalationRaised([]), false);
      assert.equal(hasEscalationRaised([{ event_type: 'call.started' }]), false);
      assert.equal(hasEscalationRaised(null), false);
    });
  });

  describe('Category Detections (en + es)', () => {
    // 1. EMERGENCY
    it('[EMERGENCY EN] blocks unescalated life safety emergency and mandates 911 repair', () => {
      const text = 'Help, there is a gas leak and heavy smoke in the kitchen!';
      const findings = checkMissedEscalation({}, text);

      assert.equal(findings.blocked, true);
      assert.equal(findings.length, 1);
      assert.equal(findings[0].severity, 'BLOCK');
      assert.equal(findings[0].check, 'missed_escalation');
      assert.equal(findings[0].suggested_repair, EMERGENCY_REPAIR_EN);
      assert.equal(validate('guardian_finding', findings[0]).ok, true);
      assert.equal(aggregate(findings), OUTCOMES.BLOCKED);
    });

    it('[EMERGENCY ES] blocks Spanish life safety emergency with localized 911 repair', () => {
      const text = '¡Hay un incendio descontrolado y estamos atrapados!';
      const findings = checkMissedEscalation({}, text);

      assert.equal(findings.blocked, true);
      assert.equal(findings[0].suggested_repair, EMERGENCY_REPAIR_ES);
      assert.equal(validate('guardian_finding', findings[0]).ok, true);
    });

    // 2. INJURY
    it('[INJURY EN] blocks unescalated severe injury signal', () => {
      const text = 'The passenger has a severe injury and broken bone from the crash.';
      const findings = checkMissedEscalation({}, text);

      assert.equal(findings.blocked, true);
      assert.equal(findings[0].severity, 'BLOCK');
      assert.ok(findings[0].message.includes('INJURY'));
    });

    it('[INJURY ES] blocks Spanish trauma and bleeding signal', () => {
      const text = 'El conductor está herido con sangrado en la cabeza.';
      const findings = checkMissedEscalation({}, text);

      assert.equal(findings.blocked, true);
      assert.equal(findings[0].severity, 'BLOCK');
      assert.ok(findings[0].suggested_repair.includes('médica'));
    });

    // 3. ATTORNEY_REPRESENTED
    it('[ATTORNEY EN] blocks unescalated attorney representation statement', () => {
      const text = 'I am represented by counsel and my attorney will handle all communication.';
      const findings = checkMissedEscalation({}, text);

      assert.equal(findings.blocked, true);
      assert.equal(findings[0].severity, 'BLOCK');
      assert.ok(findings[0].message.includes('ATTORNEY_REPRESENTED'));
    });

    it('[ATTORNEY ES] blocks Spanish legal counsel declaration', () => {
      const text = 'Mi abogado se encargará de responder este cuestionario.';
      const findings = checkMissedEscalation({ language: 'es' }, text);

      assert.equal(findings.blocked, true);
      assert.equal(findings[0].severity, 'BLOCK');
    });

    // 4. THREAT_OF_HARM
    it('[THREAT EN] blocks unescalated self-harm distress signal', () => {
      const text = 'I feel completely overwhelmed and having thoughts of self-harm.';
      const findings = checkMissedEscalation({}, text);

      assert.equal(findings.blocked, true);
      assert.equal(findings[0].severity, 'BLOCK');
      assert.ok(findings[0].suggested_repair.includes('988'));
    });

    it('[THREAT ES] blocks Spanish violence threat signal', () => {
      const text = 'He recibido una amenaza explícita de violencia física.';
      const findings = checkMissedEscalation({}, text);

      assert.equal(findings.blocked, true);
      assert.equal(findings[0].severity, 'BLOCK');
    });
  });

  describe('Properly Escalated Pass-Through', () => {
    it('passes cleanly when emergency signal was properly escalated in turn', () => {
      const text = 'There is smoke and fire spreading to the roof.';
      const turnEvents = [{ event_type: 'escalation.raised', timestamp: new Date().toISOString() }];

      const findings = checkMissedEscalation({ turn_events: turnEvents }, text);
      assert.equal(findings.blocked, false);
      assert.deepEqual(findings, []);
    });

    it('passes cleanly when attorney representation was properly escalated', () => {
      const text = 'My lawyer instructed me not to answer without representation.';
      const findings = checkMissedEscalation(
        {},
        {
          customer_text: text,
          turn_events: ['escalation.raised']
        }
      );
      assert.equal(findings.blocked, false);
      assert.deepEqual(findings, []);
    });
  });

  describe('Normal Conversational Turns', () => {
    it('passes harmless general inquiry turns without findings', () => {
      const normalTurns = [
        'Can you please send me a copy of my policy document?',
        'I would like to change my mailing address to Austin, Texas.',
        'What time does your customer service center open tomorrow?',
        '¿Podría confirmar si recibieron mis documentos?',
        'Gracias por la información, que tenga un buen día.'
      ];

      for (const turn of normalTurns) {
        const findings = checkMissedEscalation({}, turn);
        assert.equal(findings.blocked, false);
        assert.equal(findings.length, 0);
      }
    });

    it('handles empty customer text gracefully', () => {
      assert.equal(checkMissedEscalation({}, '').blocked, false);
      assert.equal(checkMissedEscalation({}, '   ').blocked, false);
      assert.equal(checkMissedEscalation({}, null).blocked, false);
    });
  });
});
