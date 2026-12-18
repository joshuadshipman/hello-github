'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const { createConsentService, PURPOSES, CHANNELS } = require('../../src/consent/consent_service');
const { createMemoryRepos } = require('../../src/persistence/memory');
const { validate } = require('../../src/contracts/validate');
const { OmniError, ERROR_CODES } = require('../../src/contracts/errors');

test('Consent Service with Evidence (OMNI-SMS-004)', async (suite) => {
  const TENANT_ID = 'ten_test_trades_01';
  const PHONE = '+15551234567';

  await suite.test('Module structure and invariants: zero process.env and zero delete(', () => {
    const srcPath = path.resolve(__dirname, '../../src/consent/consent_service.js');
    const content = fs.readFileSync(srcPath, 'utf8');

    // DoD: grep -c "process.env" returns 0
    const envMatches = content.match(/process\.env/g) || [];
    assert.equal(envMatches.length, 0, 'consent_service.js must contain zero process.env');

    // DoD: grep -c "delete(" returns 0 (append-only enforcement)
    const deleteMatches = content.match(/delete\(/g) || [];
    assert.equal(deleteMatches.length, 0, 'consent_service.js must contain zero delete( calls');

    assert.equal(typeof createConsentService, 'function');
  });

  await suite.test('DoD: Grant without evidence.text or evidence.text_version leaves repos.consent_records empty', async () => {
    const repos = createMemoryRepos();
    const service = createConsentService({ repos });

    // 1. Missing evidence entirely
    await assert.rejects(
      () => service.grant(TENANT_ID, {
        identifier: PHONE,
        channel: 'SMS',
        purpose: 'TRANSACTIONAL'
      }),
      (err) => err instanceof OmniError && err.code === ERROR_CODES.VALIDATION_FAILED
    );

    // 2. Missing evidence.text
    await assert.rejects(
      () => service.grant(TENANT_ID, {
        identifier: PHONE,
        channel: 'SMS',
        purpose: 'TRANSACTIONAL',
        evidence: {
          text_version: 'v1.0'
        }
      }),
      (err) => err instanceof OmniError && err.code === ERROR_CODES.VALIDATION_FAILED
    );

    // 3. Empty string evidence.text
    await assert.rejects(
      () => service.grant(TENANT_ID, {
        identifier: PHONE,
        channel: 'SMS',
        purpose: 'TRANSACTIONAL',
        evidence: {
          text: '   ',
          text_version: 'v1.0'
        }
      }),
      (err) => err instanceof OmniError && err.code === ERROR_CODES.VALIDATION_FAILED
    );

    // 4. Missing evidence.text_version
    await assert.rejects(
      () => service.grant(TENANT_ID, {
        identifier: PHONE,
        channel: 'SMS',
        purpose: 'TRANSACTIONAL',
        evidence: {
          text: 'START'
        }
      }),
      (err) => err instanceof OmniError && err.code === ERROR_CODES.VALIDATION_FAILED
    );

    // 5. Empty string evidence.text_version
    await assert.rejects(
      () => service.grant(TENANT_ID, {
        identifier: PHONE,
        channel: 'SMS',
        purpose: 'TRANSACTIONAL',
        evidence: {
          text: 'START',
          text_version: '  '
        }
      }),
      (err) => err instanceof OmniError && err.code === ERROR_CODES.VALIDATION_FAILED
    );

    // Invariant: Verify repos.consent_records remains completely empty
    const allRecords = await repos.consent_records.query(TENANT_ID);
    assert.equal(allRecords.length, 0, 'repos.consent_records must remain completely empty after rejected grants');
  });

  await suite.test('Valid grant creates schema-valid record and sets state to GRANTED', async () => {
    const repos = createMemoryRepos();
    const emittedEvents = [];
    const events = {
      append: async (tenantId, event) => {
        emittedEvents.push({ tenantId, event });
      }
    };

    const service = createConsentService({ repos, events });

    const grantResult = await service.grant(TENANT_ID, {
      identifier: PHONE,
      channel: 'SMS',
      purpose: 'TRANSACTIONAL',
      evidence: {
        source: 'INBOUND_KEYWORD',
        text: 'START',
        text_version: 'v1.0',
        provider_message_ref: 'SM_GRANT_01'
      },
      conversationId: 'cnv_test_01'
    });

    assert.equal(grantResult.state, 'GRANTED');
    assert.equal(grantResult.purpose, 'TRANSACTIONAL');
    assert.equal(grantResult.channel, 'SMS');
    assert.equal(grantResult.identifier_value, PHONE);
    assert.equal(grantResult.identifier_kind, 'PHONE_E164');
    assert.equal(grantResult.supersedes, null);

    // Schema validation assertion
    const schemaValidation = validate('consent_record', grantResult);
    assert.equal(schemaValidation.ok, true, `Consent record must conform to JSON schema: ${JSON.stringify(schemaValidation.errors)}`);

    // State query checks
    const transactionalState = await service.state(TENANT_ID, PHONE, 'SMS', 'TRANSACTIONAL');
    assert.equal(transactionalState, 'GRANTED');

    const marketingState = await service.state(TENANT_ID, PHONE, 'SMS', 'MARKETING');
    assert.equal(marketingState, 'UNKNOWN', 'Marketing state must remain UNKNOWN when only transactional was granted');

    // Event emission check
    assert.equal(emittedEvents.length, 1);
    assert.equal(emittedEvents[0].tenantId, TENANT_ID);
    assert.equal(emittedEvents[0].event.type, 'consent.granted');
    assert.equal(emittedEvents[0].event.conversation_id, 'cnv_test_01');
    assert.equal(emittedEvents[0].event.payload.consent_id, grantResult.consent_id);
  });

  await suite.test('DoD: After revoke, state is REVOKED for TRANSACTIONAL and for MARKETING', async () => {
    const repos = createMemoryRepos();
    const emittedEvents = [];
    const events = {
      append: async (tenantId, event) => {
        emittedEvents.push({ tenantId, event });
      }
    };

    const service = createConsentService({ repos, events });

    // 1. Initial state before any grants
    assert.equal(await service.state(TENANT_ID, PHONE, 'SMS', 'TRANSACTIONAL'), 'UNKNOWN');
    assert.equal(await service.state(TENANT_ID, PHONE, 'SMS', 'MARKETING'), 'UNKNOWN');

    // 2. Grant TRANSACTIONAL consent
    await service.grant(TENANT_ID, {
      identifier: PHONE,
      channel: 'SMS',
      purpose: 'TRANSACTIONAL',
      evidence: {
        text: 'I agree to notifications',
        text_version: 'v2.1'
      }
    });

    assert.equal(await service.state(TENANT_ID, PHONE, 'SMS', 'TRANSACTIONAL'), 'GRANTED');
    assert.equal(await service.state(TENANT_ID, PHONE, 'SMS', 'MARKETING'), 'UNKNOWN');

    // 3. Execute revoke() across the channel
    const revokeResults = await service.revoke(TENANT_ID, {
      identifier: PHONE,
      channel: 'SMS',
      evidence: {
        source: 'INBOUND_KEYWORD',
        text: 'STOP',
        text_version: 'v1.0',
        provider_message_ref: 'SM_REVOKE_01'
      },
      conversationId: 'cnv_test_revoke_02'
    });

    assert.equal(revokeResults.length, 2, 'Revoke must produce records for both TRANSACTIONAL and MARKETING');

    // 4. DoD Assertion: state is 'REVOKED' for TRANSACTIONAL and for MARKETING
    const stateTransactional = await service.state(TENANT_ID, PHONE, 'SMS', 'TRANSACTIONAL');
    const stateMarketing = await service.state(TENANT_ID, PHONE, 'SMS', 'MARKETING');

    assert.equal(stateTransactional, 'REVOKED', 'Transactional consent must be REVOKED');
    assert.equal(stateMarketing, 'REVOKED', 'Marketing consent must be REVOKED');

    // Validate both revoked records against JSON Schema
    for (const record of revokeResults) {
      const check = validate('consent_record', record);
      assert.equal(check.ok, true, `Revoked record must conform to schema: ${JSON.stringify(check.errors)}`);
      assert.equal(record.state, 'REVOKED');
    }

    // Verify events emitted
    const revokeEvents = emittedEvents.filter((e) => e.event.type === 'consent.revoked');
    assert.ok(revokeEvents.length >= 1, 'Must emit consent.revoked event');
  });

  await suite.test('Append-only lineage: supersedes chaining across Grant -> Revoke -> Re-Grant', async () => {
    const repos = createMemoryRepos();
    const service = createConsentService({ repos });

    // Step 1: Grant
    const rec1 = await service.grant(TENANT_ID, {
      identifier: PHONE,
      channel: 'SMS',
      purpose: 'TRANSACTIONAL',
      evidence: { text: 'START', text_version: 'v1' }
    });
    assert.equal(rec1.supersedes, null, 'First record must have supersedes === null');
    assert.equal(await service.state(TENANT_ID, PHONE, 'SMS', 'TRANSACTIONAL'), 'GRANTED');

    // Step 2: Revoke
    const [rec2Transactional] = await service.revoke(TENANT_ID, {
      identifier: PHONE,
      channel: 'SMS',
      evidence: { text: 'STOP', text_version: 'v1' }
    });
    assert.equal(rec2Transactional.supersedes, rec1.consent_id, 'Revocation must supersede first grant');
    assert.equal(await service.state(TENANT_ID, PHONE, 'SMS', 'TRANSACTIONAL'), 'REVOKED');

    // Step 3: Re-Grant
    const rec3 = await service.grant(TENANT_ID, {
      identifier: PHONE,
      channel: 'SMS',
      purpose: 'TRANSACTIONAL',
      evidence: { text: 'UNSTOP', text_version: 'v2' }
    });
    assert.equal(rec3.supersedes, rec2Transactional.consent_id, 'Re-grant must supersede revocation');
    assert.equal(await service.state(TENANT_ID, PHONE, 'SMS', 'TRANSACTIONAL'), 'GRANTED');

    // Step 4: Audit history
    const history = await service.history(TENANT_ID, {
      identifier: PHONE,
      channel: 'SMS',
      purpose: 'TRANSACTIONAL'
    });

    assert.equal(history.length, 3, 'Audit history must contain exactly 3 immutable records');
    assert.equal(history[0].consent_id, rec3.consent_id);
    assert.equal(history[1].consent_id, rec2Transactional.consent_id);
    assert.equal(history[2].consent_id, rec1.consent_id);
  });

  await suite.test('Email channel normalization and validation', async () => {
    const repos = createMemoryRepos();
    const service = createConsentService({ repos });
    const email = 'Customer.Support@Example.COM';

    const grantRecord = await service.grant(TENANT_ID, {
      identifier: email,
      channel: 'EMAIL',
      purpose: 'MARKETING',
      evidence: {
        source: 'WEB_FORM',
        text: 'Newsletter subscription checkbox',
        text_version: 'v1.0'
      }
    });

    assert.equal(grantRecord.identifier_value, 'customer.support@example.com');
    assert.equal(grantRecord.identifier_kind, 'EMAIL');
    assert.equal(grantRecord.channel, 'EMAIL');
    assert.equal(grantRecord.purpose, 'MARKETING');

    const check = validate('consent_record', grantRecord);
    assert.equal(check.ok, true);

    const emailState = await service.state(TENANT_ID, email, 'EMAIL', 'MARKETING');
    assert.equal(emailState, 'GRANTED');
  });
});
