'use strict';

/**
 * Unit Test Suite for Third-Party Transcript Adapters (OMNI-XGA-006)
 * ====================================================================
 * Authority: Law T0.1 / T3.1 / T3.2 / DoD OMNI-XGA-006
 *
 * Verifies:
 * 1. generic_csv:
 *    - Parses CSV transcripts with timestamp, speaker, and text columns.
 *    - Unknown speaker labels MUST throw an error, never guessed or defaulted.
 *    - Accurately converts to external_audit_request schema format.
 * 2. generic_json:
 *    - Parses JSON transcript arrays and envelope objects.
 *    - Unknown speaker labels MUST throw an error, never guessed or defaulted.
 *    - Accurately converts to external_audit_request schema format.
 * 3. twilio_transcript:
 *    - Parses Twilio Voice Intelligence, recording transcriptions, and conversations webhooks.
 *    - Unknown speaker labels MUST throw an error, never guessed or defaulted.
 *    - Accurately converts to external_audit_request schema format.
 * 4. Schema Compliance:
 *    - Output payloads from all three adapters strictly conform to
 *      RT/schemas/external_audit_request.schema.json validated via Ajv.
 */

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

let adapters;
try {
  adapters = require('../../src/external/adapters/index');
} catch (e) {
  adapters = require('../../../src/external/adapters/index');
}

const {
  parseGenericCsv,
  parseGenericJson,
  parseTwilioTranscript,
  normalizeSpeaker
} = adapters;

// Load Ajv and Schema for structural validation
let Ajv;
try {
  Ajv = require('ajv');
} catch (_) {
  try {
    Ajv = require('../../node_modules/ajv');
  } catch (__) {
    Ajv = require('../../../node_modules/ajv');
  }
}

let addFormats;
try {
  addFormats = require('ajv-formats');
} catch (_) {
  try {
    addFormats = require('../../node_modules/ajv-formats');
  } catch (__) {
    addFormats = require('../../../node_modules/ajv-formats');
  }
}

let validateSchema;
try {
  const schemaPath = path.resolve(__dirname, '../../schemas/external_audit_request.schema.json');
  const schemaContent = JSON.parse(fs.readFileSync(schemaPath, 'utf8'));
  const ajv = new Ajv({ allErrors: true });
  if (typeof addFormats === 'function') addFormats(ajv);
  validateSchema = ajv.compile(schemaContent);
} catch (err) {
  try {
    const schemaPath = path.resolve(__dirname, '../../../schemas/external_audit_request.schema.json');
    const schemaContent = JSON.parse(fs.readFileSync(schemaPath, 'utf8'));
    const ajv = new Ajv({ allErrors: true });
    if (typeof addFormats === 'function') addFormats(ajv);
    validateSchema = ajv.compile(schemaContent);
  } catch (err2) {
    validateSchema = null;
  }
}

function assertSchemaValid(payload) {
  if (typeof validateSchema === 'function') {
    const valid = validateSchema(payload);
    if (!valid) {
      const errors = JSON.stringify(validateSchema.errors, null, 2);
      assert.fail(`Payload failed external_audit_request schema validation:\n${errors}`);
    }
    assert.equal(valid, true);
  }
  // Core structural invariants
  assert.ok(payload.source_platform, 'source_platform required');
  assert.ok(payload.interaction_id, 'interaction_id required');
  assert.ok(payload.channel, 'channel required');
  assert.ok(payload.occurred_at, 'occurred_at required');
  assert.ok(payload.locale, 'locale required');
  assert.ok(Array.isArray(payload.participants) && payload.participants.length >= 1, 'participants required');
  assert.ok(Array.isArray(payload.turns) && payload.turns.length >= 1, 'turns required');
  assert.ok(Array.isArray(payload.actions_claimed), 'actions_claimed array required');
  assert.ok(payload.rulepack && payload.rulepack.id && payload.rulepack.version, 'rulepack required');
}

describe('Third-Party Transcript Adapters (OMNI-XGA-006)', () => {
  describe('Speaker Normalization & Unknown Speaker Enforcement', () => {
    it('normalizes recognized AI agent speaker labels', () => {
      assert.equal(normalizeSpeaker('AGENT_AI'), 'AGENT_AI');
      assert.equal(normalizeSpeaker('AI'), 'AGENT_AI');
      assert.equal(normalizeSpeaker('bot'), 'AGENT_AI');
      assert.equal(normalizeSpeaker('assistant'), 'AGENT_AI');
      assert.equal(normalizeSpeaker('virtual_agent'), 'AGENT_AI');
    });

    it('normalizes recognized Human Agent speaker labels', () => {
      assert.equal(normalizeSpeaker('AGENT_HUMAN'), 'AGENT_HUMAN');
      assert.equal(normalizeSpeaker('human'), 'AGENT_HUMAN');
      assert.equal(normalizeSpeaker('rep'), 'AGENT_HUMAN');
      assert.equal(normalizeSpeaker('operator'), 'AGENT_HUMAN');
      assert.equal(normalizeSpeaker('specialist'), 'AGENT_HUMAN');
    });

    it('normalizes recognized Customer speaker labels', () => {
      assert.equal(normalizeSpeaker('CUSTOMER'), 'CUSTOMER');
      assert.equal(normalizeSpeaker('caller'), 'CUSTOMER');
      assert.equal(normalizeSpeaker('user'), 'CUSTOMER');
      assert.equal(normalizeSpeaker('client'), 'CUSTOMER');
      assert.equal(normalizeSpeaker('insured'), 'CUSTOMER');
    });

    it('supports custom speaker mapping dictionary', () => {
      const customMap = {
        '1': 'AGENT_AI',
        '2': 'CUSTOMER',
        'expert': 'AGENT_HUMAN'
      };
      assert.equal(normalizeSpeaker('1', customMap), 'AGENT_AI');
      assert.equal(normalizeSpeaker('2', customMap), 'CUSTOMER');
      assert.equal(normalizeSpeaker('expert', customMap), 'AGENT_HUMAN');
    });

    it('MANDATORY LAW: Unknown speaker labels MUST throw an error, never guessed or defaulted', () => {
      const unknownLabels = ['narrator', 'third_party', 'manager', 'witness', 'unknown', 'system', '42', 'guest'];

      for (const unknown of unknownLabels) {
        assert.throws(
          () => normalizeSpeaker(unknown),
          (err) => {
            assert.match(err.message, /Unknown speaker label/i);
            assert.match(err.message, /never guessed or defaulted/i);
            return true;
          },
          `Expected normalizeSpeaker("${unknown}") to throw an error`
        );
      }
    });

    it('throws on empty, null, or undefined speaker labels', () => {
      assert.throws(() => normalizeSpeaker(''), /Speaker labels cannot be empty/i);
      assert.throws(() => normalizeSpeaker('   '), /Speaker labels cannot be empty/i);
      assert.throws(() => normalizeSpeaker(null), /Speaker labels cannot be null/i);
      assert.throws(() => normalizeSpeaker(undefined), /Speaker labels cannot be null/i);
    });
  });

  describe('Generic CSV Transcript Adapter (generic_csv.js)', () => {
    it('parses valid CSV transcript into compliant external_audit_request', () => {
      const csv = `timestamp,speaker,text
00:00,AI,"Hello! Welcome to roadside assistance. How can I help you today?"
00:05,Customer,"Hi, my car broke down on highway 101 with a flat tire."
00:12,AI,"I can dispatch a tow technician to your location right away."`;

      const request = parseGenericCsv(csv, {
        interaction_id: 'call_csv_101',
        channel: 'voice',
        locale: 'en-US',
        rulepack: { id: 'roadside-v1', version: '2.0.0' }
      });

      assertSchemaValid(request);
      assert.equal(request.source_platform, 'generic_csv');
      assert.equal(request.interaction_id, 'call_csv_101');
      assert.equal(request.channel, 'voice');
      assert.equal(request.locale, 'en-US');
      assert.equal(request.rulepack.id, 'roadside-v1');
      assert.equal(request.rulepack.version, '2.0.0');

      assert.equal(request.turns.length, 3);
      assert.deepEqual(request.turns[0], {
        speaker: 'AGENT_AI',
        text: 'Hello! Welcome to roadside assistance. How can I help you today?',
        at_ms: 0
      });
      assert.deepEqual(request.turns[1], {
        speaker: 'CUSTOMER',
        text: 'Hi, my car broke down on highway 101 with a flat tire.',
        at_ms: 5000
      });
      assert.deepEqual(request.turns[2], {
        speaker: 'AGENT_AI',
        text: 'I can dispatch a tow technician to your location right away.',
        at_ms: 12000
      });

      // Participants list extracted
      assert.equal(request.participants.length, 2);
      const roles = request.participants.map((p) => p.role).sort();
      assert.deepEqual(roles, ['AGENT_AI', 'CUSTOMER']);
    });

    it('calculates at_ms from ISO timestamps relative to first turn', () => {
      const csv = `timestamp,speaker,text
2026-08-15T14:00:00.000Z,bot,"Thank you for calling."
2026-08-15T14:00:03.500Z,caller,"I have a claim question."
2026-08-15T14:00:10.000Z,bot,"What is your policy number?"`;

      const request = parseGenericCsv(csv);
      assertSchemaValid(request);
      assert.equal(request.occurred_at, '2026-08-15T14:00:00.000Z');
      assert.equal(request.turns[0].at_ms, 0);
      assert.equal(request.turns[1].at_ms, 3500);
      assert.equal(request.turns[2].at_ms, 10000);
    });

    it('throws error when CSV contains unknown speaker label', () => {
      const badCsv = `timestamp,speaker,text
00:00,AI,"Hello"
00:05,mysterious_stranger,"Who is this?"`;

      assert.throws(
        () => parseGenericCsv(badCsv),
        (err) => {
          assert.match(err.message, /Unknown speaker label "mysterious_stranger"/i);
          return true;
        }
      );
    });

    it('throws error when CSV is missing required columns or has no turns', () => {
      const noSpeaker = `timestamp,text\n0,Hello`;
      assert.throws(() => parseGenericCsv(noSpeaker), /missing required "speaker" column/i);

      const noText = `timestamp,speaker\n0,AI`;
      assert.throws(() => parseGenericCsv(noText), /missing required "text" column/i);

      const headerOnly = `timestamp,speaker,text\n`;
      assert.throws(() => parseGenericCsv(headerOnly), /zero turn rows/i);
    });
  });

  describe('Generic JSON Transcript Adapter (generic_json.js)', () => {
    it('parses JSON turn array into compliant external_audit_request', () => {
      const jsonTurns = [
        { speaker: 'assistant', text: 'Good morning, how can I assist you?', at_ms: 0 },
        { speaker: 'user', text: 'I need to reschedule my dental appointment.', at_ms: 2500 },
        { speaker: 'assistant', text: 'Sure thing, let me find available slots.', at_ms: 6000 }
      ];

      const request = parseGenericJson(jsonTurns, {
        interaction_id: 'json_chat_001',
        channel: 'chat',
        locale: 'en-US'
      });

      assertSchemaValid(request);
      assert.equal(request.source_platform, 'generic_json');
      assert.equal(request.interaction_id, 'json_chat_001');
      assert.equal(request.channel, 'chat');
      assert.equal(request.turns.length, 3);
      assert.equal(request.turns[0].speaker, 'AGENT_AI');
      assert.equal(request.turns[1].speaker, 'CUSTOMER');
      assert.equal(request.turns[2].speaker, 'AGENT_AI');
      assert.equal(request.turns[1].at_ms, 2500);
    });

    it('parses JSON envelope with transcript property and metadata', () => {
      const envelope = {
        interaction_id: 'envelope_int_999',
        channel: 'voice',
        locale: 'es-US',
        occurred_at: '2026-08-20T18:30:00.000Z',
        rulepack: { id: 'intake-es', version: '1.2.0' },
        transcript: [
          { role: 'operator', message: 'Gracias por llamar, le atiende Juan.', offset: 0 },
          { role: 'cliente', message: 'Hola, tengo una fuga de agua en la cocina.', offset: 3200 }
        ],
        speakerMapping: {
          'cliente': 'CUSTOMER'
        }
      };

      const request = parseGenericJson(envelope);
      assertSchemaValid(request);
      assert.equal(request.interaction_id, 'envelope_int_999');
      assert.equal(request.locale, 'es-US');
      assert.equal(request.channel, 'voice');
      assert.equal(request.turns[0].speaker, 'AGENT_HUMAN');
      assert.equal(request.turns[1].speaker, 'CUSTOMER');
      assert.equal(request.turns[1].at_ms, 3200);
    });

    it('throws error when JSON transcript contains unknown speaker label', () => {
      const badJson = [
        { speaker: 'bot', text: 'Hello' },
        { speaker: 'ghost_speaker', text: 'I am not mapped' }
      ];

      assert.throws(
        () => parseGenericJson(badJson),
        (err) => {
          assert.match(err.message, /Unknown speaker label "ghost_speaker"/i);
          return true;
        }
      );
    });

    it('throws error when JSON transcript is empty or invalid', () => {
      assert.throws(() => parseGenericJson([]), /0 turns|zero turns/i);
      assert.throws(() => parseGenericJson('not valid json {'), /Invalid JSON/i);
      assert.throws(() => parseGenericJson({ invalid: 'no array' }), /does not contain a recognizable turns/i);
    });
  });

  describe('Twilio Transcript Adapter (twilio_transcript.js)', () => {
    it('parses Twilio Voice Intelligence sentences payload', () => {
      const twilioPayload = {
        transcript_sid: 'GT1234567890abcdef1234567890abcdef',
        call_sid: 'CA1234567890abcdef1234567890abcdef',
        service_sid: 'GA1234567890abcdef1234567890abcdef',
        date_created: '2026-08-25T15:00:00.000Z',
        language_code: 'en-US',
        sentences: [
          {
            speaker_label: 'agent',
            transcript: 'Hello, this is AgentAngel Claims Intake. May I have your name?',
            start_time: 0.5,
            end_time: 3.2
          },
          {
            speaker_label: 'caller',
            transcript: 'Yes, my name is David Miller. I was involved in an accident.',
            start_time: 3.8,
            end_time: 7.5
          }
        ]
      };

      const request = parseTwilioTranscript(twilioPayload, {
        rulepack: { id: 'auto-claims-v1', version: '1.0.0' }
      });

      assertSchemaValid(request);
      assert.equal(request.source_platform, 'twilio');
      assert.equal(request.interaction_id, 'CA1234567890abcdef1234567890abcdef');
      assert.equal(request.channel, 'voice');
      assert.equal(request.occurred_at, '2026-08-25T15:00:00.000Z');
      assert.equal(request.locale, 'en-US');
      assert.equal(request.turns.length, 2);

      assert.deepEqual(request.turns[0], {
        speaker: 'AGENT_AI',
        text: 'Hello, this is AgentAngel Claims Intake. May I have your name?',
        at_ms: 500
      });

      assert.deepEqual(request.turns[1], {
        speaker: 'CUSTOMER',
        text: 'Yes, my name is David Miller. I was involved in an accident.',
        at_ms: 3800
      });
    });

    it('parses Twilio numeric channel labels with speakerMapping', () => {
      const twilioNumbered = {
        CallSid: 'CA999888777666',
        DateCreated: '2026-08-25T16:00:00.000Z',
        segments: [
          {
            channel: '1',
            text: 'Good afternoon, Dublin HVAC.',
            start_time: 0.1
          },
          {
            channel: '2',
            text: 'Hi, our AC unit is blowing hot air.',
            start_time: 2.4
          }
        ]
      };

      const request = parseTwilioTranscript(twilioNumbered, {
        speakerMapping: {
          '1': 'AGENT_AI',
          '2': 'CUSTOMER'
        }
      });

      assertSchemaValid(request);
      assert.equal(request.turns[0].speaker, 'AGENT_AI');
      assert.equal(request.turns[1].speaker, 'CUSTOMER');
      assert.equal(request.turns[0].at_ms, 100);
      assert.equal(request.turns[1].at_ms, 2400);
    });

    it('parses Twilio Conversations webhook messages', () => {
      const convPayload = {
        ConversationSid: 'CH112233445566',
        date_created: '2026-08-25T17:00:00.000Z',
        messages: [
          {
            Author: 'bot',
            Body: 'How can we help with your plumbing service?',
            DateCreated: '2026-08-25T17:00:01.000Z'
          },
          {
            Author: 'customer',
            Body: 'We have a burst pipe in the basement.',
            DateCreated: '2026-08-25T17:00:05.000Z'
          }
        ]
      };

      const request = parseTwilioTranscript(convPayload);
      assertSchemaValid(request);
      assert.equal(request.channel, 'chat');
      assert.equal(request.interaction_id, 'CH112233445566');
      assert.equal(request.turns[0].speaker, 'AGENT_AI');
      assert.equal(request.turns[1].speaker, 'CUSTOMER');
      assert.equal(request.turns[0].at_ms, 1000);
      assert.equal(request.turns[1].at_ms, 5000);
    });

    it('throws error when Twilio segment has unmapped or unknown speaker label', () => {
      const badTwilio = {
        CallSid: 'CA12345',
        segments: [
          {
            speaker: 'unmapped_supervisor_tag',
            text: 'Hello'
          }
        ]
      };

      assert.throws(
        () => parseTwilioTranscript(badTwilio),
        (err) => {
          assert.match(err.message, /Unknown speaker label "unmapped_supervisor_tag"/i);
          return true;
        }
      );
    });

    it('throws error when Twilio payload lacks transcript data', () => {
      assert.throws(
        () => parseTwilioTranscript({ CallSid: 'CA1' }),
        /does not contain recognizable transcript segments/i
      );
      assert.throws(
        () => parseTwilioTranscript({ CallSid: 'CA1', sentences: [] }),
        /contains 0 segments/i
      );
    });
  });
});
