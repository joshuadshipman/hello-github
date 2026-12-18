'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');

const correlation = require('../../src/contracts/correlation');
const {
  CORRELATION_ID_PATTERN,
  newCorrelation,
  childOf,
  fromHeaders
} = correlation;
const { OmniError, ERROR_CODES } = require('../../src/contracts/errors');

test('Correlation Context Contract Suite (OMNI-FND-025)', async (suite) => {
  await suite.test('Exports completeness and invariants', () => {
    const expectedExports = ['CORRELATION_ID_PATTERN', 'newCorrelation', 'childOf', 'fromHeaders'];
    const actualExports = Object.keys(correlation);

    for (const exp of expectedExports) {
      assert.ok(actualExports.includes(exp), `Expected export "${exp}" to be present`);
    }

    assert.ok(CORRELATION_ID_PATTERN instanceof RegExp, 'CORRELATION_ID_PATTERN must be a RegExp');
    assert.equal(
      CORRELATION_ID_PATTERN.source,
      '^[A-Za-z0-9_-]{8,64}$',
      'Pattern must match ^[A-Za-z0-9_-]{8,64}$'
    );

    const sourceFile = fs.readFileSync(
      path.join(__dirname, '../../src/contracts/correlation.js'),
      'utf8'
    );
    assert.equal(sourceFile.includes('process.env'), false, 'Module must contain zero process.env');
  });

  await suite.test('newCorrelation generates valid, unique, cryptographically random identifiers', () => {
    const c1 = newCorrelation();
    const c2 = newCorrelation();

    assert.ok(c1 && typeof c1.correlation_id === 'string', 'c1 must have correlation_id string');
    assert.ok(c2 && typeof c2.correlation_id === 'string', 'c2 must have correlation_id string');

    assert.ok(
      CORRELATION_ID_PATTERN.test(c1.correlation_id),
      `c1 "${c1.correlation_id}" must match pattern ${CORRELATION_ID_PATTERN}`
    );
    assert.ok(
      CORRELATION_ID_PATTERN.test(c2.correlation_id),
      `c2 "${c2.correlation_id}" must match pattern ${CORRELATION_ID_PATTERN}`
    );

    assert.notEqual(
      c1.correlation_id,
      c2.correlation_id,
      'Consecutive calls to newCorrelation must yield distinct identifiers'
    );
  });

  await suite.test('fromHeaders parses valid headers with case-insensitivity', () => {
    const validId = 'abc_DEF-12345';

    // Exact Mixed-Case
    const res1 = fromHeaders({ 'X-Correlation-Id': validId });
    assert.deepEqual(res1, { correlation_id: validId });

    // Lowercase
    const res2 = fromHeaders({ 'x-correlation-id': validId });
    assert.deepEqual(res2, { correlation_id: validId });

    // Uppercase
    const res3 = fromHeaders({ 'X-CORRELATION-ID': validId });
    assert.deepEqual(res3, { correlation_id: validId });

    // Array header format (e.g., Node.js duplicate header representation)
    const res4 = fromHeaders({ 'x-correlation-id': [validId, 'secondary_id'] });
    assert.deepEqual(res4, { correlation_id: validId });

    // Fetch API Headers object simulation
    const mockHeaders = {
      get(name) {
        if (name.toLowerCase() === 'x-correlation-id') return validId;
        return null;
      }
    };
    const res5 = fromHeaders(mockHeaders);
    assert.deepEqual(res5, { correlation_id: validId });
  });

  await suite.test('fromHeaders falls back to fresh correlation for invalid or missing inputs', () => {
    // Missing headers
    const fb1 = fromHeaders();
    assert.ok(CORRELATION_ID_PATTERN.test(fb1.correlation_id));

    const fb2 = fromHeaders(null);
    assert.ok(CORRELATION_ID_PATTERN.test(fb2.correlation_id));

    const fb3 = fromHeaders({});
    assert.ok(CORRELATION_ID_PATTERN.test(fb3.correlation_id));

    // Too short (< 8 chars)
    const fbShort = fromHeaders({ 'x-correlation-id': 'short' });
    assert.notEqual(fbShort.correlation_id, 'short');
    assert.ok(CORRELATION_ID_PATTERN.test(fbShort.correlation_id));

    // Too long (> 64 chars)
    const tooLong = 'a'.repeat(65);
    const fbLong = fromHeaders({ 'x-correlation-id': tooLong });
    assert.notEqual(fbLong.correlation_id, tooLong);
    assert.ok(CORRELATION_ID_PATTERN.test(fbLong.correlation_id));

    // Spaces
    const fbSpaces = fromHeaders({ 'x-correlation-id': 'has space in id' });
    assert.notEqual(fbSpaces.correlation_id, 'has space in id');
    assert.ok(CORRELATION_ID_PATTERN.test(fbSpaces.correlation_id));

    // Line breaks
    const fbNewline = fromHeaders({ 'x-correlation-id': 'id_with\nnewline' });
    assert.notEqual(fbNewline.correlation_id, 'id_with\nnewline');
    assert.ok(CORRELATION_ID_PATTERN.test(fbNewline.correlation_id));

    // Special characters outside allowed set
    const fbSpecial = fromHeaders({ 'x-correlation-id': 'crl_special!@#$' });
    assert.notEqual(fbSpecial.correlation_id, 'crl_special!@#$');
    assert.ok(CORRELATION_ID_PATTERN.test(fbSpecial.correlation_id));
  });

  await suite.test('childOf derives causation context correctly', () => {
    const event = {
      event_id: 'evt_1',
      correlation_id: 'abcdefgh'
    };

    const child = childOf(event);
    assert.deepEqual(child, {
      correlation_id: 'abcdefgh',
      causation_id: 'evt_1'
    });
  });

  await suite.test('childOf input validation errors', () => {
    // Null / non-object event
    assert.throws(
      () => childOf(null),
      (err) => err instanceof OmniError && err.code === ERROR_CODES.VALIDATION_FAILED
    );
    assert.throws(
      () => childOf('not-an-event'),
      (err) => err instanceof OmniError && err.code === ERROR_CODES.VALIDATION_FAILED
    );

    // Missing correlation_id
    assert.throws(
      () => childOf({ event_id: 'evt_100' }),
      (err) => err instanceof OmniError && err.code === ERROR_CODES.VALIDATION_FAILED
    );

    // Malformed correlation_id (too short)
    assert.throws(
      () => childOf({ event_id: 'evt_100', correlation_id: 'short' }),
      (err) => err instanceof OmniError && err.code === ERROR_CODES.VALIDATION_FAILED
    );

    // Missing or empty event_id
    assert.throws(
      () => childOf({ correlation_id: 'abcdefgh', event_id: '' }),
      (err) => err instanceof OmniError && err.code === ERROR_CODES.VALIDATION_FAILED
    );
    assert.throws(
      () => childOf({ correlation_id: 'abcdefgh' }),
      (err) => err instanceof OmniError && err.code === ERROR_CODES.VALIDATION_FAILED
    );
  });
});
