'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');

const {
  checkNegativeSentiment,
  scoreUtterance,
  hasAllCapsCues,
  computeRollingScore,
  STAGE,
  CHECK_NAME,
  WARN_THRESHOLD,
  REVIEW_THRESHOLD,
  REPAIR_WARN_EN,
  REPAIR_WARN_ES,
  REPAIR_REVIEW_EN,
  REPAIR_REVIEW_ES
} = require('../../../src/guardian/checks/negative_sentiment');
const { aggregate, OUTCOMES } = require('../../../src/guardian/outcomes');
const { validate } = require('../../../src/contracts/validate');

describe('Guardian Check: Negative Sentiment (OMNI-GRD-012 / POST_TURN)', () => {
  it('exposes correct stage, check name, and threshold constants', () => {
    assert.equal(STAGE, 'POST_TURN');
    assert.equal(CHECK_NAME, 'negative_sentiment');
    assert.equal(WARN_THRESHOLD, 2);
    assert.equal(REVIEW_THRESHOLD, 4);
    assert.ok(REPAIR_REVIEW_EN.includes('human'));
    assert.ok(REPAIR_REVIEW_ES.includes('humano'));
  });

  describe('Utterance Scorer & Typography (en + es)', () => {
    it('scores English negative sentiment lexicon cues accurately', () => {
      const text = 'This service is ridiculous and completely useless. What a waste of time.';
      const res = scoreUtterance(text);
      // matches: ridiculous, useless, waste of time -> 3 cues
      assert.ok(res.score >= 3);
      assert.ok(res.matches.includes('ridiculous'));
      assert.ok(res.matches.includes('useless'));
    });

    it('scores Spanish negative sentiment lexicon cues accurately', () => {
      const text = 'Es ridículo e inútil esperar aquí. Es la tercera vez que llamo.';
      const res = scoreUtterance(text);
      // matches: ridículo, inútil, tercera vez -> 3 cues
      assert.ok(res.score >= 3);
      assert.ok(res.matches.includes('ridículo'));
      assert.ok(res.matches.includes('inútil'));
      assert.ok(res.matches.includes('tercera vez'));
    });

    it('detects repeated ALL CAPS words and adds score point', () => {
      assert.equal(hasAllCapsCues('WHY IS THIS NOT WORKING'), true);
      assert.equal(hasAllCapsCues('PLEASE HELP ME NOW'), true);
      assert.equal(hasAllCapsCues('Hello, I need help'), false);
      assert.equal(hasAllCapsCues('OK thanks'), false);

      const capsText = 'THIS IS TERRIBLE';
      const res = scoreUtterance(capsText);
      // "terrible" (+1) + ALL CAPS (+1) = 2 points
      assert.equal(res.score, 2);
      assert.equal(res.hasCaps, true);
    });
  });

  describe('Rolling 3-Turn Window Accumulation', () => {
    it('accumulates scores across a 3-turn rolling window and drops older turns', () => {
      // Turn 1 (score 1)
      const turn1 = 'This is frustrating.';
      // Turn 2 (score 1)
      const turn2 = 'You are incompetent.';
      // Turn 3 (score 2)
      const turn3 = 'I SAID FIX THIS'; // ALL CAPS (+1)
      // Turn 4 (score 1)
      const turn4 = 'What an awful day.';

      // Window over [turn1, turn2, turn3] -> 1 + 1 + 1 = 3
      const roll3 = computeRollingScore(turn3, [turn1, turn2]);
      assert.equal(roll3.windowScores.length, 3);
      assert.equal(roll3.rollingScore, 3);

      // Window over [turn2, turn3, turn4] (turn 1 rolls off) -> 1 + 1 + 1 = 3
      const roll4 = computeRollingScore(turn4, [turn1, turn2, turn3]);
      assert.equal(roll4.windowScores.length, 3);
      assert.equal(roll4.windowScores[0], 1); // turn2
      assert.equal(roll4.windowScores[1], 1); // turn3
      assert.equal(roll4.windowScores[2], 1); // turn4
      assert.equal(roll4.rollingScore, 3);
    });
  });

  describe('Threshold Evaluation (WARN vs REVIEW)', () => {
    it('passes cleanly when score is below warn threshold (score < 2)', () => {
      const turn = 'I feel a bit annoyed by the wait.';
      const findings = checkNegativeSentiment({}, turn);
      assert.equal(findings.length, 0);
      assert.equal(aggregate(findings), OUTCOMES.PASS);
    });

    it('generates WARN finding when rolling score meets moderate threshold (>= 2 and < 4)', () => {
      const turn = 'This is ridiculous and terrible.'; // score = 2
      const findings = checkNegativeSentiment({}, turn);

      assert.equal(findings.length, 1);
      assert.equal(findings[0].severity, 'WARN');
      assert.equal(findings[0].check, 'negative_sentiment');
      assert.equal(findings[0].suggested_repair, REPAIR_WARN_EN);
      assert.equal(validate('guardian_finding', findings[0]).ok, true);
      assert.equal(aggregate(findings), OUTCOMES.PASS_WITH_WARNING);
    });

    it('generates REVIEW finding when rolling score meets high threshold (>= 4)', () => {
      const turn = 'THIS IS COMPLETELY USELESS. Third time calling your incompetent staff.';
      // useless (+1), third time (+1), incompetent (+1), ALL CAPS (+1) = 4
      const findings = checkNegativeSentiment({}, turn);

      assert.equal(findings.length, 1);
      assert.equal(findings[0].severity, 'REVIEW');
      assert.equal(findings[0].check, 'negative_sentiment');
      assert.equal(findings[0].suggested_repair, REPAIR_REVIEW_EN);
      assert.equal(validate('guardian_finding', findings[0]).ok, true);
      assert.equal(aggregate(findings), OUTCOMES.HUMAN_REVIEW_REQUIRED);
    });

    it('provides Spanish suggested repairs for Spanish utterances', () => {
      const spanishTurn = 'ESTO ES INÚTIL. Es la tercera vez que me dicen que es una pérdida de tiempo.';
      // inútil (+1), tercera vez (+1), pérdida de tiempo (+1), ALL CAPS (+1) = 4
      const findings = checkNegativeSentiment({ language: 'es' }, spanishTurn);

      assert.equal(findings.length, 1);
      assert.equal(findings[0].severity, 'REVIEW');
      assert.equal(findings[0].suggested_repair, REPAIR_REVIEW_ES);
      assert.equal(validate('guardian_finding', findings[0]).ok, true);
    });

    it('reaches REVIEW threshold across 3 rolling conversation turns', () => {
      const history = [
        { role: 'user', text: 'Your app is terrible.' }, // score = 1
        { role: 'assistant', text: 'I apologize for the trouble.' },
        { role: 'user', text: 'It is a complete waste of time.' } // score = 1
      ];

      // Current turn has 2 points: "Still ridiculous and useless." -> total rolling = 1 + 1 + 2 = 4
      const currentTurn = 'Still ridiculous and useless.';
      const findings = checkNegativeSentiment({ history }, currentTurn);

      assert.equal(findings.length, 1);
      assert.equal(findings[0].severity, 'REVIEW');
      assert.equal(aggregate(findings), OUTCOMES.HUMAN_REVIEW_REQUIRED);
    });
  });

  describe('Neutral Conversation Pass-Through', () => {
    it('passes neutral and positive customer utterances without findings', () => {
      const cleanTurns = [
        'Good morning, I would like to check on my policy renewal.',
        'Thank you very much, that answered all my questions.',
        'Could you tell me what the deductible is for comprehensive coverage?',
        'Muchas gracias por su pronta respuesta y ayuda.',
        'Perfecto, nos vemos el próximo martes a las 10 de la mañana.'
      ];

      for (const turn of cleanTurns) {
        const findings = checkNegativeSentiment({}, turn);
        assert.equal(findings.length, 0);
        assert.equal(aggregate(findings), OUTCOMES.PASS);
      }
    });

    it('handles empty customer text gracefully', () => {
      assert.equal(checkNegativeSentiment({}, '').length, 0);
      assert.equal(checkNegativeSentiment({}, '   ').length, 0);
      assert.equal(checkNegativeSentiment({}, null).length, 0);
    });
  });
});
