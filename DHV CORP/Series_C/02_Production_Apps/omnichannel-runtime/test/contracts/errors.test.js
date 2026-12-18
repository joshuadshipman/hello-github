'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { ERROR_CODES, OmniError } = require('../../src/contracts/errors');

describe('Contracts: Errors', () => {
  it('ERROR_CODES is frozen and contains exactly 11 canonical codes', () => {
    assert.equal(Object.isFrozen(ERROR_CODES), true);

    const keys = Object.keys(ERROR_CODES);
    assert.equal(keys.length, 11);

    const expectedCodes = [
      'VALIDATION_FAILED',
      'NOT_FOUND',
      'TENANT_SCOPE_VIOLATION',
      'IDEMPOTENCY_CONFLICT',
      'PERMISSION_DENIED',
      'CONSENT_REQUIRED',
      'RATE_LIMITED',
      'PROVIDER_UNAVAILABLE',
      'TIMEOUT',
      'CONFIG_MISSING',
      'UNSUPPORTED'
    ];

    assert.deepEqual(keys.sort(), [...expectedCodes].sort());
    for (const code of expectedCodes) {
      assert.equal(ERROR_CODES[code], code);
    }

    assert.throws(() => {
      // @ts-ignore
      ERROR_CODES.NEW_CODE = 'NEW_CODE';
    }, TypeError);
  });

  it('OmniError sets name, code, message, details and inherits from Error', () => {
    const err = new OmniError(
      ERROR_CODES.VALIDATION_FAILED,
      'Invalid payload provided',
      { field: 'phone', reason: 'E.164 required' }
    );

    assert.equal(err instanceof Error, true);
    assert.equal(err instanceof OmniError, true);
    assert.equal(err.name, 'OmniError');
    assert.equal(err.code, ERROR_CODES.VALIDATION_FAILED);
    assert.equal(err.message, 'Invalid payload provided');
    assert.deepEqual(err.details, { field: 'phone', reason: 'E.164 required' });
    assert.equal(typeof err.stack, 'string');
    assert.equal(err.stack.includes('OmniError'), true);
  });

  it('OmniError defaults message and details when omitted', () => {
    const err = new OmniError(ERROR_CODES.NOT_FOUND);
    assert.equal(err.name, 'OmniError');
    assert.equal(err.code, 'NOT_FOUND');
    assert.equal(err.message, 'NOT_FOUND');
    assert.deepEqual(err.details, {});
  });
});
