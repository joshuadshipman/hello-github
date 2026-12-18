'use strict';

/**
 * Unit Test Suite for Number Provisioning Service (OMNI-SEC-023)
 * ==============================================================
 * Tests number provisioning security hardening:
 * - Throws error when Twilio credentials are absent and dry run is disabled.
 * - Returns clean { status: 'dry_run', phoneNumber: null } when dry run is enabled.
 * - Never invents or fabricates fake phone numbers or SIDs.
 * - Zero network dependencies.
 */

const { describe, it, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const { provisionAgentNumber } = require('../provision_number');

const SOURCE_PATH = path.resolve(__dirname, '../provision_number.js');

describe('Number Provisioning Security (OMNI-SEC-023)', () => {
  let originalSid;
  let originalToken;
  let originalDryRun;

  beforeEach(() => {
    originalSid = process.env.TWILIO_ACCOUNT_SID;
    originalToken = process.env.TWILIO_AUTH_TOKEN;
    originalDryRun = process.env.PROVISION_DRY_RUN;

    delete process.env.TWILIO_ACCOUNT_SID;
    delete process.env.TWILIO_AUTH_TOKEN;
    delete process.env.PROVISION_DRY_RUN;
  });

  afterEach(() => {
    if (originalSid !== undefined) process.env.TWILIO_ACCOUNT_SID = originalSid;
    else delete process.env.TWILIO_ACCOUNT_SID;

    if (originalToken !== undefined) process.env.TWILIO_AUTH_TOKEN = originalToken;
    else delete process.env.TWILIO_AUTH_TOKEN;

    if (originalDryRun !== undefined) process.env.PROVISION_DRY_RUN = originalDryRun;
    else delete process.env.PROVISION_DRY_RUN;
  });

  it('throws descriptive error when credentials absent and dry run disabled', async () => {
    await assert.rejects(
      async () => {
        await provisionAgentNumber('469', 'Legal', 'https://api.agentangel.io/webhook');
      },
      {
        name: 'Error',
        message: 'TWILIO credentials not configured — provisioning unavailable'
      }
    );
  });

  it('returns dry_run status with null phoneNumber when opts.dryRun is true', async () => {
    const res = await provisionAgentNumber('469', 'Legal', 'https://api.agentangel.io/webhook', {
      dryRun: true
    });

    assert.equal(res.status, 'dry_run');
    assert.equal(res.phoneNumber, null);
    assert.equal(res.sid, undefined);
  });

  it('returns dry_run status when process.env.PROVISION_DRY_RUN is set to 1', async () => {
    process.env.PROVISION_DRY_RUN = '1';

    const res = await provisionAgentNumber('469', 'Trades', 'https://api.agentangel.io/webhook');

    assert.equal(res.status, 'dry_run');
    assert.equal(res.phoneNumber, null);
    assert.equal(res.sid, undefined);
  });

  it('provisions live number when credentials and mock client are injected', async () => {
    process.env.TWILIO_ACCOUNT_SID = 'AC_test_account_sid_valid_1234';
    process.env.TWILIO_AUTH_TOKEN = 'test_auth_token_secret_5678';

    const fakeClient = {
      availablePhoneNumbers: () => ({
        local: {
          list: async () => [{ phoneNumber: '+14695550199' }]
        }
      }),
      incomingPhoneNumbers: {
        create: async (params) => ({
          sid: 'PN_test_sid_001',
          phoneNumber: params.phoneNumber,
          friendlyName: params.friendlyName
        })
      }
    };

    const res = await provisionAgentNumber('469', 'Legal', 'https://api.agentangel.io/webhook', {
      client: fakeClient
    });

    assert.equal(res.status, 'provisioned_live');
    assert.equal(res.phoneNumber, '+14695550199');
    assert.equal(res.sid, 'PN_test_sid_001');
    assert.equal(res.friendlyName, 'AgentAngel - Legal Line');
  });

  it('asserts source file does not contain mock number fabrication or banned tokens', () => {
    const source = fs.readFileSync(SOURCE_PATH, 'utf8');

    assert.equal(source.includes('provisioned_mock'), false, 'provisioned_mock must be removed');
    assert.equal(source.includes('AC_mock_sid'), false, 'AC_mock_sid must be removed');
    assert.equal(source.includes('mock_token'), false, 'mock_token must be removed');
    assert.equal(/\/\/\s*\.\.\./.test(source), false, 'Must not contain ellipsis tokens');
  });
});
