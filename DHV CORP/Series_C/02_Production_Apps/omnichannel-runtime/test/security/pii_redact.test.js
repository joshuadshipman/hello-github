'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

const { redactText, createRedactor, luhnCheck } = require('../../src/security/pii_redact.js');

// Import the real shared redactDeep for the injected redactor test
const { redactDeep: secretRedactDeep } = require('../../../../../_Shared/truth/redact.js');

describe('OMNI-SEC-005: PII Redaction & Composite Redactor', () => {

  // Test table containing at least 25 table rows (35 rows defined)
  const tableRows = [
    // --- 1. Phones ---
    {
      desc: 'US phone with country code continuous digits and date/amount',
      input: 'Call +15550100001 on 2026-10-01 about $1,250.00',
      expected: 'Call [PHONE:***0001] on 2026-10-01 about $1,250.00'
    },
    {
      desc: 'Standard US phone with hyphens',
      input: 'Contact desk at 555-010-0001 today',
      expected: 'Contact desk at [PHONE:***0001] today'
    },
    {
      desc: 'Phone with parentheses and spaces',
      input: 'Reach caller at (555) 010-0002 for follow-up',
      expected: 'Reach caller at [PHONE:***0002] for follow-up'
    },
    {
      desc: 'Phone with dots',
      input: 'Dispatch number: 555.010.0003 in record',
      expected: 'Dispatch number: [PHONE:***0003] in record'
    },
    {
      desc: 'Toll-free 1-800 number',
      input: 'Support hotline: 1-800-555-0199 24/7',
      expected: 'Support hotline: [PHONE:***0199] 24/7'
    },
    {
      desc: 'US phone with country code and dashes',
      input: 'Cell is +1-555-010-0004 for alerts',
      expected: 'Cell is [PHONE:***0004] for alerts'
    },
    {
      desc: 'International format phone number',
      input: 'London office +44 20 7946 0958 confirmed',
      expected: 'London office [PHONE:***0958] confirmed'
    },
    {
      desc: 'Raw 10 digits phone',
      input: 'Dial 5550100005 directly',
      expected: 'Dial [PHONE:***0005] directly'
    },

    // --- 2. Emails ---
    {
      desc: 'Standard email address',
      input: 'Send email to mail a@example.com now',
      expected: 'Send email to mail [EMAIL:***] now'
    },
    {
      desc: 'Corporate email address with tags',
      input: 'Contact developer at dev.ops+alert@corp.co.uk please',
      expected: 'Contact developer at [EMAIL:***] please'
    },
    {
      desc: 'Email inside parenthesis',
      input: 'Report author (john.doe@agentangel.io) submitted claim',
      expected: 'Report author ([EMAIL:***]) submitted claim'
    },

    // --- 3. SSN ---
    {
      desc: 'Standard formatted SSN with hyphens',
      input: 'Claimant SSN: 123-45-6789 verified',
      expected: 'Claimant SSN: [SSN:***6789] verified'
    },
    {
      desc: 'SSN with spaces',
      input: 'Government ID 987 65 4321 on file',
      expected: 'Government ID [SSN:***4321] on file'
    },

    // --- 4. Credit Cards (Luhn checked) ---
    {
      desc: 'Valid Visa card with spaces (Luhn valid)',
      input: 'Charged card 4532 0150 0000 0007 successfully',
      expected: 'Charged card [CARD:***0007] successfully'
    },
    {
      desc: 'Valid card with hyphens (Luhn valid)',
      input: 'Card on file: 4532-0150-0000-0007 expiration 12/28',
      expected: 'Card on file: [CARD:***0007] expiration 12/28'
    },
    {
      desc: 'Invalid card number fails Luhn (should not be masked as card)',
      input: 'Bad card 4532-0150-0000-0004 rejected',
      expected: 'Bad card 4532-0150-0000-0004 rejected'
    },

    // --- 5. Policy numbers ---
    {
      desc: 'Standard auto policy POL-99201',
      input: 'Claim filed under policy POL-99201 with carrier',
      expected: 'Claim filed under policy [POLICY:***9201] with carrier'
    },
    {
      desc: 'Property policy PA-8837192',
      input: 'Homeowners insurance PA-8837192 active',
      expected: 'Homeowners insurance [POLICY:***7192] active'
    },
    {
      desc: 'HO policy format HO-1234567',
      input: 'Coverage under HO-1234567 verified',
      expected: 'Coverage under [POLICY:***4567] verified'
    },
    {
      desc: 'Commercial policy AUTO-98765432',
      input: 'Commercial auto vehicle AUTO-98765432 inspected',
      expected: 'Commercial auto vehicle [POLICY:***5432] inspected'
    },
    {
      desc: 'Policy with keyword prefix policy #12345678',
      input: 'Check policy #12345678 in registry',
      expected: 'Check policy #[POLICY:***5678] in registry'
    },

    // --- 6. Street addresses ---
    {
      desc: 'Simple street address Main Street',
      input: 'Accident scene at 123 Main Street near intersection',
      expected: 'Accident scene at [ADDRESS:***] near intersection'
    },
    {
      desc: 'Street address with Terrace and apartment',
      input: 'Mailing address is 742 Evergreen Terrace, Apt 4B for delivery',
      expected: 'Mailing address is [ADDRESS:***] for delivery'
    },
    {
      desc: 'Abbreviated avenue address Elm Ave.',
      input: 'Service located at 456 Elm Ave. downtown',
      expected: 'Service located at [ADDRESS:***] downtown'
    },
    {
      desc: 'Address with Pennsylvania Avenue',
      input: 'Official building 1600 Pennsylvania Avenue visited',
      expected: 'Official building [ADDRESS:***] visited'
    },
    {
      desc: 'Ocean Drive street address',
      input: 'Store located at 100 Ocean Dr open now',
      expected: 'Store located at [ADDRESS:***] open now'
    },

    // --- 7. No over-redaction of dates and amounts ---
    {
      desc: 'Date ISO format YYYY-MM-DD should not be redacted',
      input: 'Incident happened on 2026-10-01 precisely',
      expected: 'Incident happened on 2026-10-01 precisely'
    },
    {
      desc: 'Date US slash format MM/DD/YYYY should not be redacted',
      input: 'Policy effective date: 10/01/2026 confirmed',
      expected: 'Policy effective date: 10/01/2026 confirmed'
    },
    {
      desc: 'Date slash format YYYY/MM/DD should not be redacted',
      input: 'System timestamp 2026/10/01 in logs',
      expected: 'System timestamp 2026/10/01 in logs'
    },
    {
      desc: 'Currency amount with comma and cents should not be redacted',
      input: 'Settlement estimate is $1,250.00 exactly',
      expected: 'Settlement estimate is $1,250.00 exactly'
    },
    {
      desc: 'Whole dollar amount should not be redacted',
      input: 'Copay fee was $50 upon arrival',
      expected: 'Copay fee was $50 upon arrival'
    },
    {
      desc: 'Sub-dollar amount should not be redacted',
      input: 'Processing tax $0.99 added',
      expected: 'Processing tax $0.99 added'
    },
    {
      desc: 'Amount with USD suffix should not be redacted',
      input: 'Reimbursement of 1,250.00 USD requested',
      expected: 'Reimbursement of 1,250.00 USD requested'
    },
    {
      desc: 'Euro currency amount should not be redacted',
      input: 'Parts cost €450.00 from supplier',
      expected: 'Parts cost €450.00 from supplier'
    },

    // --- 8. Complex multi-entity string ---
    {
      desc: 'Composite text with phone, email, policy, address, date, and amount',
      input: 'Caller John (123 Main St, +15550100001, john@example.com) reported claim POL-99201 on 2026-10-01 for $1,250.00',
      expected: 'Caller John ([ADDRESS:***], [PHONE:***0001], [EMAIL:***]) reported claim [POLICY:***9201] on 2026-10-01 for $1,250.00'
    }
  ];

  it('contains at least 25 table rows', () => {
    assert.ok(tableRows.length >= 25, `Expected >= 25 table rows, got ${tableRows.length}`);
  });

  // Execute each row in the test table
  for (let i = 0; i < tableRows.length; i++) {
    const row = tableRows[i];
    it(`Row ${i + 1}: ${row.desc}`, () => {
      const actual = redactText(row.input);
      assert.strictEqual(actual, row.expected);
    });
  }

  // DoD Requirement 3:
  it('DoD 3: redactText preserves dates and amounts while masking phone', () => {
    const input = 'Call +15550100001 on 2026-10-01 about $1,250.00';
    const expected = 'Call [PHONE:***0001] on 2026-10-01 about $1,250.00';
    assert.strictEqual(redactText(input), expected);
  });

  // DoD Requirement 4:
  it('DoD 4: createRedactor delegates secret redaction and redacts PII', () => {
    const redactor = createRedactor({ secretRedactDeep });
    const input = { authToken: 'x', note: 'mail a@example.com' };
    const actual = redactor.redactDeep(input);
    const expected = { authToken: '[REDACTED]', note: 'mail [EMAIL:***]' };
    assert.deepStrictEqual(actual, expected);
  });

  it('handles nested objects with secrets, PII, dates, and amounts', () => {
    const redactor = createRedactor({ secretRedactDeep });
    const logObj = {
      level: 'info',
      credentials: {
        apiKey: 'sk-ant-testkey1234567890abcdef',
        secretPass: 'supersecret'
      },
      claim: {
        policyId: 'POL-99201',
        caller: 'Call +15550100001',
        incidentDate: '2026-10-01',
        amount: '$1,250.00',
        contact: 'email a@example.com',
        location: '123 Main St'
      }
    };

    const sanitized = redactor.redactDeep(logObj);
    // Shared redactDeep collapses the whole subtree under a secret-shaped key ('cred')
    assert.strictEqual(sanitized.credentials, '[REDACTED]');
    assert.ok(!JSON.stringify(sanitized).includes('sk-ant-testkey'));
    assert.strictEqual(sanitized.claim.policyId, '[POLICY:***9201]');
    assert.strictEqual(sanitized.claim.caller, 'Call [PHONE:***0001]');
    assert.strictEqual(sanitized.claim.incidentDate, '2026-10-01');
    assert.strictEqual(sanitized.claim.amount, '$1,250.00');
    assert.strictEqual(sanitized.claim.contact, 'email [EMAIL:***]');
    assert.strictEqual(sanitized.claim.location, '[ADDRESS:***]');
  });

  it('handles circular references gracefully without crashing', () => {
    const redactor = createRedactor({ secretRedactDeep });
    const circularObj = {
      note: 'Call 555-010-0001',
      authToken: 'token123'
    };
    circularObj.self = circularObj;

    const sanitized = redactor.redactDeep(circularObj);
    assert.strictEqual(sanitized.authToken, '[REDACTED]');
    assert.strictEqual(sanitized.note, 'Call [PHONE:***0001]');
    assert.ok(sanitized.self === '[circular]' || sanitized.self !== undefined);
  });

  it('handles null, undefined, numbers, and booleans gracefully', () => {
    assert.strictEqual(redactText(null), null);
    assert.strictEqual(redactText(undefined), undefined);
    assert.strictEqual(redactText(''), '');

    const redactor = createRedactor();
    assert.strictEqual(redactor.redactDeep(null), null);
    assert.strictEqual(redactor.redactDeep(undefined), undefined);
    assert.strictEqual(redactor.redactDeep(12345), 12345);
    assert.strictEqual(redactor.redactDeep(true), true);
  });

  it('luhnCheck correctly validates card checksums', () => {
    assert.strictEqual(luhnCheck('4532015000000007'), true);
    assert.strictEqual(luhnCheck('4532 0150 0000 0007'), true);
    assert.strictEqual(luhnCheck('4532-0150-0000-0007'), true);
    assert.strictEqual(luhnCheck('4532015000000004'), false);
    assert.strictEqual(luhnCheck('123'), false); // too short
  });
});
