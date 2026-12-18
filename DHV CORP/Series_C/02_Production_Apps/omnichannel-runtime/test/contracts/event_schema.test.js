'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const { EVENT_TYPES, isEventType } = require('../../src/contracts/event_types');
const eventsModule = require('../../src/contracts/events');
const { loadSchema, validate } = require('../../src/contracts/validate');
const { loadFixture } = require('../helpers/fixtures');

test('Conversation Event Envelope Schema & Type Registry (OMNI-FND-010)', async (suite) => {
  await suite.test('Module structure and invariants', async (t) => {
    await t.test('event_types.js and events.js contain zero process.env occurrences', () => {
      const p1 = path.join(__dirname, '../../src/contracts/event_types.js');
      const p2 = path.join(__dirname, '../../src/contracts/events.js');
      const c1 = fs.readFileSync(p1, 'utf8');
      const c2 = fs.readFileSync(p2, 'utf8');
      assert.equal(c1.match(/process\.env/g), null);
      assert.equal(c2.match(/process\.env/g), null);
    });

    await t.test('events.js re-exports EVENT_TYPES and isEventType identically', () => {
      assert.equal(eventsModule.EVENT_TYPES, EVENT_TYPES);
      assert.equal(eventsModule.isEventType, isEventType);
    });

    await t.test('EVENT_TYPES is frozen', () => {
      assert.ok(Object.isFrozen(EVENT_TYPES), 'EVENT_TYPES must be deep/shallow frozen');
      assert.throws(() => {
        // @ts-ignore
        EVENT_TYPES.push('forbidden.type');
      }, TypeError);
    });

    await t.test('EVENT_TYPES has exactly 25 entries', () => {
      assert.equal(EVENT_TYPES.length, 25);
    });

    await t.test('EVENT_TYPES has zero duplicates', () => {
      const set = new Set(EVENT_TYPES);
      assert.equal(set.size, 25, 'Duplicate event type detected in EVENT_TYPES');
    });

    await t.test('loadSchema("event").properties.type.enum deep-equals EVENT_TYPES', () => {
      const schema = loadSchema('event');
      assert.ok(schema && schema.properties && schema.properties.type);
      const schemaEnum = schema.properties.type.enum;
      assert.deepEqual(schemaEnum, EVENT_TYPES);
    });
  });

  await suite.test('isEventType helper', async (t) => {
    await t.test('returns true for all 25 canonical event types', () => {
      for (const type of EVENT_TYPES) {
        assert.equal(isEventType(type), true, `Expected isEventType to be true for ${type}`);
      }
    });

    await t.test('returns false for unrecognized strings or non-string inputs', () => {
      assert.equal(isEventType('invalid.event'), false);
      assert.equal(isEventType('CONVERSATION.OPENED'), false);
      assert.equal(isEventType(''), false);
      assert.equal(isEventType(null), false);
      assert.equal(isEventType(undefined), false);
      assert.equal(isEventType(123), false);
      assert.equal(isEventType({}), false);
    });
  });

  await suite.test('Schema fixture validation (DoD Requirements)', async (t) => {
    await t.test('validate("event", loadFixture("event.valid")) returns { ok: true }', () => {
      const fixture = loadFixture('event.valid');
      const res = validate('event', fixture);
      assert.deepEqual(res, { ok: true });
    });

    await t.test('validate("event", loadFixture("event.invalid_missing_id")) returns { ok: false }', () => {
      const fixture = loadFixture('event.invalid_missing_id');
      const res = validate('event', fixture);
      assert.equal(res.ok, false);
      assert.ok(res.errors.some((e) => e.message.includes("must have required property 'event_id'")));
    });

    await t.test('validate("event", loadFixture("event.invalid_bad_type")) returns { ok: false }', () => {
      const fixture = loadFixture('event.invalid_bad_type');
      const res = validate('event', fixture);
      assert.equal(res.ok, false);
      assert.ok(res.errors.some((e) => e.path === '/type' && e.message.includes('must be equal to one of the allowed values')));
    });

    await t.test('validate("event", loadFixture("event.invalid_bad_version")) returns { ok: false }', () => {
      const fixture = loadFixture('event.invalid_bad_version');
      const res = validate('event', fixture);
      assert.equal(res.ok, false);
      assert.ok(res.errors.some((e) => e.path === '/schema_version'));
    });
  });

  await suite.test('Envelope schema edge cases and field validations', async (t) => {
    const validBase = () => loadFixture('event.valid');

    await t.test('rejects event with invalid event_id prefix or format', () => {
      const bad1 = { ...validBase(), event_id: 'usr_12345' };
      const res1 = validate('event', bad1);
      assert.equal(res1.ok, false);

      const bad2 = { ...validBase(), event_id: '' };
      const res2 = validate('event', bad2);
      assert.equal(res2.ok, false);
    });

    await t.test('rejects event with invalid recorded_at timestamp format', () => {
      const bad = { ...validBase(), recorded_at: 'not-a-valid-iso-date' };
      const res = validate('event', bad);
      assert.equal(res.ok, false);
      assert.ok(res.errors.some((e) => e.path === '/recorded_at'));
    });

    await t.test('rejects event with extra unapproved property', () => {
      const bad = { ...validBase(), unauthorized_field: 'leak' };
      const res = validate('event', bad);
      assert.equal(res.ok, false);
      assert.ok(res.errors.some((e) => e.path === '/unauthorized_field' || e.message.includes('additional')));
    });

    await t.test('accepts valid nullable fields when null', () => {
      const doc = {
        ...validBase(),
        session_id: null,
        channel_session_id: null,
        correlation_id: null,
        causation_id: null
      };
      const res = validate('event', doc);
      assert.deepEqual(res, { ok: true });
    });

    await t.test('rejects non-object payload', () => {
      const bad = { ...validBase(), payload: 'string_payload' };
      const res = validate('event', bad);
      assert.equal(res.ok, false);
      assert.ok(res.errors.some((e) => e.path === '/payload'));
    });
  });
});
