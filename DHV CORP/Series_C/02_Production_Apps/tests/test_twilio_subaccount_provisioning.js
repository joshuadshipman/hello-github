'use strict';
/**
 * DHV CORP — Series C Canonical SOT Tests
 * FABLE51-ARCH-01-TWILIO-SUBACCOUNTS
 *
 * Verifies Twilio ISV Subaccount provisioning, DID association, and A2P
 * 10DLC trust-bundle isolation from the master trunk / across customers.
 *
 * Uses a certified $0 in-memory mock Twilio client -- no real network call
 * is ever made by this suite.
 */

const assert = require('assert');
const {
  TwilioSubaccountProvisioner,
  SubaccountIsolationError,
} = require('../twilio_subaccount_provisioning');

console.log('=== Running test_twilio_subaccount_provisioning (FABLE51-ARCH-01-TWILIO-SUBACCOUNTS) ===');

const MASTER_ACCOUNT_SID = 'AC_MASTER_TRUNK_0000000000000000';

/**
 * $0 certified in-memory test Twilio REST client. Never places a real network call.
 * Mirrors the real SDK shape: api.v2010.accounts is callable (scopes to a
 * subaccount) and also exposes .create() (provisions a new subaccount).
 */
function makeClient() {
  let seq = 0;
  const nextSid = (prefix) => `${prefix}_TEST_${Date.now()}_${seq++}`;

  function scopedAccount(accountSid) {
    return {
      incomingPhoneNumbers: {
        create: async ({ phoneNumber }) => ({ sid: nextSid('PN'), phoneNumber, accountSid }),
      },
      messaging: {
        v1: {
          brandRegistrations: {
            create: async ({ brandName }) => ({
              sid: nextSid('BN'), brandName, status: 'APPROVED', accountSid,
            }),
          },
          a2pCampaigns: {
            create: async ({ brandRegistrationSid, campaignUseCase }) => ({
              sid: nextSid('CMP'), brandRegistrationSid, campaignUseCase, status: 'APPROVED', accountSid,
            }),
          },
        },
      },
    };
  }

  const accountsFn = (accountSid) => scopedAccount(accountSid);
  accountsFn.create = async ({ friendlyName }) => ({
    sid: nextSid('AC'),
    friendlyName,
    authToken: nextSid('TOKEN'),
    status: 'active',
  });

  return { api: { v2010: { accounts: accountsFn } } };
}

async function run() {
  let passed = 0;
  const fail = (msg) => { throw new Error('FAIL: ' + msg); };

  // Test 1: provision a subaccount per customer, distinct from master trunk
  {
    const client = makeClient();
    const provisioner = new TwilioSubaccountProvisioner(client, MASTER_ACCOUNT_SID);
    const sub = await provisioner.provisionSubaccount('cust-001', { friendlyName: 'Acme Co' });
    assert.ok(sub.sid, 'subaccount must have an AccountSid');
    assert.notStrictEqual(sub.sid, MASTER_ACCOUNT_SID, 'subaccount sid must differ from master trunk');
    console.log('  [1/6] subaccount provisioned, isolated from master trunk: OK (' + sub.sid + ')');
    passed++;
  }

  // Test 2: provisioning is idempotent per customer (same sid returned)
  {
    const client = makeClient();
    const provisioner = new TwilioSubaccountProvisioner(client, MASTER_ACCOUNT_SID);
    const a = await provisioner.provisionSubaccount('cust-002', {});
    const b = await provisioner.provisionSubaccount('cust-002', {});
    assert.strictEqual(a.sid, b.sid, 'repeat provisioning must be idempotent');
    console.log('  [2/6] idempotent provisioning per customer: OK');
    passed++;
  }

  // Test 3: DID association is scoped to the customer subaccount
  {
    const client = makeClient();
    const provisioner = new TwilioSubaccountProvisioner(client, MASTER_ACCOUNT_SID);
    const sub = await provisioner.provisionSubaccount('cust-003', {});
    const did = await provisioner.associateDID('cust-003', '+15555550123');
    assert.strictEqual(did.accountSid, sub.sid, 'DID must be scoped to the customer subaccount');
    assert.strictEqual(did.phoneNumber, '+15555550123');
    console.log('  [3/6] dedicated DID associated to subaccount: OK');
    passed++;
  }

  // Test 4: A2P 10DLC trust bundle (brand + campaign) isolated to subaccount, not master
  {
    const client = makeClient();
    const provisioner = new TwilioSubaccountProvisioner(client, MASTER_ACCOUNT_SID);
    const sub = await provisioner.provisionSubaccount('cust-004', {});
    const bundle = await provisioner.isolateA2PTrustBundle('cust-004', {
      brandName: 'Acme Co', campaignUseCase: 'MIXED',
    });
    assert.strictEqual(bundle.brand.accountSid, sub.sid, 'brand must be scoped to subaccount');
    assert.strictEqual(bundle.campaign.accountSid, sub.sid, 'campaign must be scoped to subaccount');
    assert.notStrictEqual(bundle.brand.accountSid, MASTER_ACCOUNT_SID, 'brand must not be on master trunk');
    console.log('  [4/6] A2P 10DLC trust bundle isolated from master trunk: OK');
    passed++;
  }

  // Test 5: full provisionCustomer flow + cross-customer isolation assertion
  {
    const client = makeClient();
    const provisioner = new TwilioSubaccountProvisioner(client, MASTER_ACCOUNT_SID);
    await provisioner.provisionCustomer({
      customerId: 'cust-005',
      friendlyName: 'Acme Co',
      phoneNumbers: ['+15555550001', '+15555550002'],
      brandName: 'Acme Co',
      campaignUseCase: 'MIXED',
    });
    await provisioner.provisionCustomer({
      customerId: 'cust-006',
      friendlyName: 'Beta Inc',
      phoneNumbers: ['+15555550003'],
      brandName: 'Beta Inc',
      campaignUseCase: 'MIXED',
    });
    const r5 = provisioner.getRecord('cust-005');
    const r6 = provisioner.getRecord('cust-006');
    assert.strictEqual(r5.dids.length, 2, 'cust-005 should have 2 DIDs');
    assert.strictEqual(r6.dids.length, 1, 'cust-006 should have 1 DID');
    assert.notStrictEqual(r5.subaccount.sid, r6.subaccount.sid, 'customers must not share an AccountSid');
    assert.notStrictEqual(
      r5.trustBundle.brand.sid, r6.trustBundle.brand.sid,
      'customers must not share an A2P brand registration'
    );
    assert.ok(provisioner.assertRegistryIsolated(), 'full registry must be isolated');
    console.log('  [5/6] end-to-end provisionCustomer flow + cross-customer isolation: OK');
    passed++;
  }

  // Test 6: provisioner refuses a subaccount sid that collides with master trunk
  {
    const badClient = makeClient();
    badClient.api.v2010.accounts.create = async () => ({ sid: MASTER_ACCOUNT_SID, authToken: 'x', status: 'active' });
    const provisioner = new TwilioSubaccountProvisioner(badClient, MASTER_ACCOUNT_SID);
    let threw = false;
    try {
      await provisioner.provisionSubaccount('cust-007', {});
    } catch (err) {
      threw = err instanceof SubaccountIsolationError;
    }
    assert.ok(threw, 'provisioner must reject an AccountSid that matches the master trunk');
    console.log('  [6/6] master-trunk collision is rejected: OK');
    passed++;
  }

  console.log(`\n${passed}/6 tests passed.`);
  console.log('=== test_twilio_subaccount_provisioning: ALL TESTS PASSED ===');
}

run().catch((err) => {
  console.error('TEST SUITE FAILED:', err && err.stack ? err.stack : err);
  process.exit(1);
});
