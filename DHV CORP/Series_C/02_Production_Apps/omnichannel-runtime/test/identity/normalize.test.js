'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const {
  normalizePhoneE164,
  normalizeEmail,
  maskPhone,
  maskEmail
} = require('../../src/identity/normalize');

/**
 * Table of phone normalization test cases.
 * DoD Requirement: "The test file passes with node --test and its phone table has at least 20 rows."
 */
const PHONE_TEST_CASES = [
  // 1. Canonical US DoD vector 1: formatted with parentheses and hyphen
  { input: '(555) 010-0123', expected: '+15550100123', desc: '10-digit US with parens, space, and hyphen' },
  // 2. Canonical US DoD vector 2: 11-digit with leading 1
  { input: '15550100123', expected: '+15550100123', desc: '11-digit US with leading 1 unformatted' },
  // 3. Canonical US DoD vector 3: leading +1 with spaces
  { input: '+1 555 010 0123', expected: '+15550100123', desc: 'US with leading +1 and space separators' },
  // 4. Standard 10-digit raw US
  { input: '5550100123', expected: '+15550100123', desc: 'Raw 10 digits US' },
  // 5. Standard US dotted format
  { input: '555.010.0123', expected: '+15550100123', desc: '10-digit US with dots' },
  // 6. Standard US hyphenated format
  { input: '555-010-0123', expected: '+15550100123', desc: '10-digit US with hyphens' },
  // 7. 11-digit hyphenated with country code
  { input: '1-555-010-0123', expected: '+15550100123', desc: '11-digit US with hyphens and leading 1' },
  // 8. 11-digit dotted with country code
  { input: '1.555.010.0123', expected: '+15550100123', desc: '11-digit US with dots and leading 1' },
  // 9. Leading +1 with parentheses
  { input: '+1 (555) 010-0123', expected: '+15550100123', desc: 'Leading +1 with parens and hyphen' },
  // 10. Already canonical E.164 US
  { input: '+15550100123', expected: '+15550100123', desc: 'Already canonical +1 E.164' },
  // 11. Numeric input (number type)
  { input: 15550100123, expected: '+15550100123', desc: 'Numeric literal 11 digits' },
  // 12. UK international number (+44)
  { input: '+44 20 7946 0991', expected: '+442079460991', desc: 'UK London number with spaces' },
  // 13. France international number (+33)
  { input: '+33 1 42 68 55 55', expected: '+33142685555', desc: 'France Paris number with spaces' },
  // 14. Germany international number (+49)
  { input: '+49 30 1234567', expected: '+49301234567', desc: 'Germany Berlin number' },
  // 15. Japan international number (+81)
  { input: '+81-3-1234-5678', expected: '+81312345678', desc: 'Japan Tokyo number with hyphens' },
  // 16. Australia international number (+61)
  { input: '+61 2 9876 5432', expected: '+61298765432', desc: 'Australia Sydney number' },
  // 17. Minimum length E.164 (8 digits)
  { input: '+12345678', expected: '+12345678', desc: '8-digit minimum length E.164' },
  // 18. Maximum length E.164 (15 digits)
  { input: '+123456789012345', expected: '+123456789012345', desc: '15-digit maximum length E.164' },
  // 19. Reject: Alphabetic characters (1-800-FLOWERS)
  { input: '1-800-FLOWERS', expected: null, desc: 'Rejects alphanumeric vanity phone numbers' },
  // 20. Reject: Plain word string ('garbage')
  { input: 'garbage', expected: null, desc: 'Rejects arbitrary words' },
  // 21. Reject: Short 3-digit emergency number (911)
  { input: '911', expected: null, desc: 'Rejects short codes' },
  // 22. Reject: 7-digit local number without area code
  { input: '555-1212', expected: null, desc: 'Rejects 7-digit local numbers' },
  // 23. Reject: Too short E.164 (< 8 digits)
  { input: '+1234567', expected: null, desc: 'Rejects < 8 digits E.164' },
  // 24. Reject: Too long E.164 (> 15 digits)
  { input: '+1234567890123456', expected: null, desc: 'Rejects > 15 digits E.164' },
  // 25. Reject: 11-digit non-US starting with 2 without plus
  { input: '25550100123', expected: null, desc: 'Rejects 11-digit non-US without leading +' },
  // 26. Reject: Multiple plus symbols
  { input: '++15550100123', expected: null, desc: 'Rejects multiple plus symbols' },
  // 27. Reject: Plus symbol in middle of number
  { input: '1555+0100123', expected: null, desc: 'Rejects misplaced plus symbol' },
  // 28. Reject: Empty string
  { input: '', expected: null, desc: 'Rejects empty string' },
  // 29. Reject: Whitespace only
  { input: '    ', expected: null, desc: 'Rejects whitespace only' },
  // 30. Reject: Null input
  { input: null, expected: null, desc: 'Rejects null input' },
  // 31. Reject: Undefined input
  { input: undefined, expected: null, desc: 'Rejects undefined input' }
];

test('Identity Normalization & Privacy Masking (OMNI-FND-028)', async (suite) => {
  await suite.test('Module structure and invariants', async (t) => {
    await t.test('normalize.js contains zero process.env occurrences', () => {
      const filePath = path.join(__dirname, '../../src/identity/normalize.js');
      const content = fs.readFileSync(filePath, 'utf8');
      const matches = content.match(/process\.env/g);
      assert.equal(matches, null, 'Expected zero occurrences of process.env');
    });

    await t.test('PHONE_TEST_CASES table has at least 20 rows (DoD Requirement)', () => {
      assert.ok(
        PHONE_TEST_CASES.length >= 20,
        `Expected at least 20 test cases, found ${PHONE_TEST_CASES.length}`
      );
    });
  });

  await suite.test('normalizePhoneE164 table-driven tests', async (t) => {
    for (const { input, expected, desc } of PHONE_TEST_CASES) {
      await t.test(`${desc} -> ${expected}`, () => {
        const actual = normalizePhoneE164(input);
        assert.equal(actual, expected);
      });
    }
  });

  await suite.test('normalizePhoneE164 explicit DoD requirements', async (t) => {
    await t.test("normalizePhoneE164('(555) 010-0123') returns '+15550100123'", () => {
      assert.equal(normalizePhoneE164('(555) 010-0123'), '+15550100123');
    });

    await t.test("normalizePhoneE164('15550100123') returns '+15550100123'", () => {
      assert.equal(normalizePhoneE164('15550100123'), '+15550100123');
    });

    await t.test("normalizePhoneE164('+1 555 010 0123') returns '+15550100123'", () => {
      assert.equal(normalizePhoneE164('+1 555 010 0123'), '+15550100123');
    });
  });

  await suite.test('maskPhone explicit DoD requirements and edge cases', async (t) => {
    await t.test("maskPhone('+15550100123') returns '+1******0123'", () => {
      assert.equal(maskPhone('+15550100123'), '+1******0123');
    });

    await t.test("maskPhone('garbage') returns '***'", () => {
      assert.equal(maskPhone('garbage'), '***');
    });

    await t.test('maskPhone handles raw unnormalized US phone inputs', () => {
      assert.equal(maskPhone('(555) 010-0123'), '+1******0123');
      assert.equal(maskPhone('15550100123'), '+1******0123');
      assert.equal(maskPhone('+1 555 010 0123'), '+1******0123');
    });

    await t.test('maskPhone handles international numbers', () => {
      assert.equal(maskPhone('+442079460991'), '+44******0991');
      assert.equal(maskPhone('+33142685555'), '+33*****5555');
    });

    await t.test('maskPhone returns *** for empty, null, or invalid inputs', () => {
      assert.equal(maskPhone(''), '***');
      assert.equal(maskPhone('   '), '***');
      assert.equal(maskPhone(null), '***');
      assert.equal(maskPhone(undefined), '***');
      assert.equal(maskPhone(911), '***');
    });
  });

  await suite.test('normalizeEmail explicit DoD requirements and validation', async (t) => {
    await t.test("normalizeEmail(' Jane.Doe@Example.COM ') returns 'jane.doe@example.com'", () => {
      assert.equal(normalizeEmail(' Jane.Doe@Example.COM '), 'jane.doe@example.com');
    });

    await t.test("normalizeEmail('jane@example') returns null", () => {
      assert.equal(normalizeEmail('jane@example'), null);
    });

    await t.test('normalizes complex valid emails', () => {
      assert.equal(normalizeEmail('user+tag@domain.co.uk'), 'user+tag@domain.co.uk');
      assert.equal(normalizeEmail('FIRST.LAST@SUB.EXAMPLE.ORG'), 'first.last@sub.example.org');
      assert.equal(normalizeEmail('customer_123@claims.agentangel.io'), 'customer_123@claims.agentangel.io');
    });

    await t.test('rejects malformed email addresses', () => {
      assert.equal(normalizeEmail('plainaddress'), null);
      assert.equal(normalizeEmail('@missinglocal.com'), null);
      assert.equal(normalizeEmail('missingdomain@'), null);
      assert.equal(normalizeEmail('two@@at.com'), null);
      assert.equal(normalizeEmail('spaces in@address.com'), null);
      assert.equal(normalizeEmail('.leadingdot@domain.com'), null);
      assert.equal(normalizeEmail('trailingdot.@domain.com'), null);
      assert.equal(normalizeEmail('double..dot@domain.com'), null);
      assert.equal(normalizeEmail('user@domain..com'), null);
      assert.equal(normalizeEmail('user@.com'), null);
      assert.equal(normalizeEmail('user@domain.c'), null); // TLD must be >= 2 chars
      assert.equal(normalizeEmail(''), null);
      assert.equal(normalizeEmail('   '), null);
      assert.equal(normalizeEmail(null), null);
      assert.equal(normalizeEmail(undefined), null);
      assert.equal(normalizeEmail(12345), null);
      assert.equal(normalizeEmail({}), null);
    });
  });

  await suite.test('maskEmail explicit requirements and edge cases', async (t) => {
    await t.test('masks standard email preserving first character and domain', () => {
      assert.equal(maskEmail('jane.doe@example.com'), 'j***@example.com');
      assert.equal(maskEmail(' Jane.Doe@Example.COM '), 'j***@example.com');
      assert.equal(maskEmail('alex@agentangel.io'), 'a***@agentangel.io');
    });

    await t.test('masks single-character local parts', () => {
      assert.equal(maskEmail('j@example.com'), 'j***@example.com');
    });

    await t.test('returns *** for invalid or missing email addresses', () => {
      assert.equal(maskEmail('garbage'), '***');
      assert.equal(maskEmail('jane@example'), '***');
      assert.equal(maskEmail(''), '***');
      assert.equal(maskEmail(null), '***');
      assert.equal(maskEmail(undefined), '***');
      assert.equal(maskEmail(12345), '***');
    });
  });
});
