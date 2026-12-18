'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { loadSchema, validate, assertValid, clearSchemaCache } = require('../../src/contracts/validate');
const { OmniError, ERROR_CODES } = require('../../src/contracts/errors');

describe('Contracts: JSON Schema Validate Helper', () => {
  it('validate("_example", <valid object>) returns { ok: true }', () => {
    const valid = {
      id: 'ex_12345',
      name: 'Test Entity',
      email: 'test@example.com',
      created_at: '2026-01-01T00:00:00.000Z'
    };

    const result = validate('_example', valid);
    assert.deepEqual(result, { ok: true });
    assert.equal(assertValid('_example', valid), true);
  });

  it('validate with optional fields omitted returns { ok: true }', () => {
    const minimal = {
      id: 'ex_min_1',
      name: 'Minimal Entity'
    };
    const result = validate('_example', minimal);
    assert.deepEqual(result, { ok: true });
    assert.equal(assertValid('_example', minimal), true);
  });

  it('validate rejects object with extra property returning ok: false with error details', () => {
    const withExtra = {
      id: 'ex_12345',
      name: 'Test Entity',
      unexpectedField: 'forbidden'
    };

    const result = validate('_example', withExtra);
    assert.equal(result.ok, false);
    assert.equal(Array.isArray(result.errors), true);
    assert.equal(result.errors.length > 0, true);
    assert.equal(result.errors[0].path, '/unexpectedField');
    assert.equal(typeof result.errors[0].message, 'string');
  });

  it('assertValid("_example", {}) throws OmniError with code VALIDATION_FAILED and non-empty details.errors', () => {
    assert.throws(
      () => {
        assertValid('_example', {});
      },
      (err) => {
        assert.equal(err instanceof OmniError, true);
        assert.equal(err.code, ERROR_CODES.VALIDATION_FAILED);
        assert.equal(Array.isArray(err.details.errors), true);
        assert.equal(err.details.errors.length >= 2, true);
        const paths = err.details.errors.map((e) => e.path);
        assert.ok(paths.every((p) => typeof p === 'string'));
        return true;
      }
    );
  });

  it('loadSchema("../package") throws OmniError with code VALIDATION_FAILED for path traversal', () => {
    assert.throws(
      () => {
        loadSchema('../package');
      },
      (err) => {
        assert.equal(err instanceof OmniError, true);
        assert.equal(err.code, ERROR_CODES.VALIDATION_FAILED);
        assert.match(err.message, /Path traversal or separators not allowed/);
        return true;
      }
    );
  });

  it('loadSchema rejects separators and traversal variants (slash, backslash, dots)', () => {
    const badNames = ['foo/bar', 'foo\\bar', '..\\secret', 'sub/../schema'];
    for (const name of badNames) {
      assert.throws(
        () => {
          loadSchema(name);
        },
        (err) => {
          assert.equal(err instanceof OmniError, true);
          assert.equal(err.code, ERROR_CODES.VALIDATION_FAILED);
          assert.match(err.message, /Path traversal or separators not allowed/);
          return true;
        }
      );
    }
  });

  it('loadSchema rejects empty, non-string, and whitespace-only schema names', () => {
    const invalidInputs = ['', '   ', null, undefined, 123, {}];
    for (const input of invalidInputs) {
      assert.throws(
        () => {
          loadSchema(input);
        },
        (err) => {
          assert.equal(err instanceof OmniError, true);
          assert.equal(err.code, ERROR_CODES.VALIDATION_FAILED);
          return true;
        }
      );
    }
  });

  it('loadSchema("nope") throws OmniError with code NOT_FOUND for nonexistent schema', () => {
    assert.throws(
      () => {
        loadSchema('nope');
      },
      (err) => {
        assert.equal(err instanceof OmniError, true);
        assert.equal(err.code, ERROR_CODES.NOT_FOUND);
        assert.match(err.message, /Schema "nope" not found/);
        return true;
      }
    );
  });

  it('validates formats: rejects invalid email and date-time', () => {
    const invalidEmail = {
      id: 'ex_1',
      name: 'Alice',
      email: 'not-an-email'
    };
    const resEmail = validate('_example', invalidEmail);
    assert.equal(resEmail.ok, false);
    assert.equal(resEmail.errors[0].path, '/email');

    const invalidDate = {
      id: 'ex_2',
      name: 'Bob',
      created_at: 'not-a-date'
    };
    const resDate = validate('_example', invalidDate);
    assert.equal(resDate.ok, false);
    assert.equal(resDate.errors[0].path, '/created_at');
  });

  it('validates formats: accepts valid email and RFC3339 date-time formats', () => {
    const validFormatted = {
      id: 'ex_valid_fmt',
      name: 'Charlie',
      email: 'charlie.brown+dev@sub.company.org',
      created_at: '2026-10-19T18:45:00.123Z'
    };
    const res = validate('_example', validFormatted);
    assert.deepEqual(res, { ok: true });
  });

  it('validates root primitive and null/undefined values gracefully', () => {
    const badRoots = [null, undefined, 'string-val', 12345, true, [1, 2, 3]];
    for (const val of badRoots) {
      const res = validate('_example', val);
      assert.equal(res.ok, false);
      assert.equal(Array.isArray(res.errors), true);
      assert.equal(res.errors.length > 0, true);
      assert.equal(res.errors[0].path, '/');
    }
  });

  it('validates type mismatch on properties (numeric id)', () => {
    const badType = {
      id: 99999,
      name: 'Mismatched'
    };
    const res = validate('_example', badType);
    assert.equal(res.ok, false);
    assert.equal(res.errors[0].path, '/id');
  });

  it('loadSchema returns cached instance on subsequent calls', () => {
    clearSchemaCache();
    const s1 = loadSchema('_example');
    const s2 = loadSchema('_example');
    assert.strictEqual(s1, s2, 'Repeated loadSchema should return same reference from cache');
  });

  it('clearSchemaCache empties cache and allows reloading', () => {
    loadSchema('_example');
    clearSchemaCache();
    const result = validate('_example', { id: 'ex_1', name: 'Fresh' });
    assert.deepEqual(result, { ok: true });
  });
});
