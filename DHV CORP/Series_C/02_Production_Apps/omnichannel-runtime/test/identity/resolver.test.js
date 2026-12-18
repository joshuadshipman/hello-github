'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const { createIdentityResolver, normalizeIdentifier } = require('../../src/identity/resolver');
const { createMemoryRepos } = require('../../src/persistence/memory');
const { OmniError, ERROR_CODES } = require('../../src/contracts/errors');

test('Identity Resolver for Channel Identifiers (OMNI-FND-029)', async (suite) => {
  await suite.test('Module structure and invariants', () => {
    const modPath = path.resolve(__dirname, '../../src/identity/resolver.js');
    const content = fs.readFileSync(modPath, 'utf8');
    assert.equal(content.match(/process\.env/g), null, 'resolver.js must contain zero process.env occurrences');

    assert.equal(typeof createIdentityResolver, 'function');
    assert.equal(typeof normalizeIdentifier, 'function');
  });

  await suite.test('DoD: Resolving +15550100123 in tenant A and tenant B yields distinct customers', async () => {
    const repos = createMemoryRepos();
    const resolver = createIdentityResolver({ repos });

    const phone = '+15550100123';
    const resA = await resolver.resolveOrCreate('tenant_alpha', {
      kind: 'PHONE_E164',
      value: phone
    });

    const resB = await resolver.resolveOrCreate('tenant_beta', {
      kind: 'PHONE_E164',
      value: phone
    });

    assert.ok(resA.customer.customer_id);
    assert.ok(resB.customer.customer_id);
    assert.notEqual(resA.customer.customer_id, resB.customer.customer_id, 'Tenants must receive different customer_ids');
    assert.equal(resA.created, true);
    assert.equal(resB.created, true);

    // findCustomer in tenant B must never return tenant A's customer
    const foundInB = await resolver.findCustomer('tenant_beta', { kind: 'PHONE_E164', value: phone });
    assert.ok(foundInB);
    assert.equal(foundInB.customer_id, resB.customer.customer_id);
    assert.notEqual(foundInB.customer_id, resA.customer.customer_id);

    const foundInA = await resolver.findCustomer('tenant_alpha', { kind: 'PHONE_E164', value: phone });
    assert.ok(foundInA);
    assert.equal(foundInA.customer_id, resA.customer.customer_id);
  });

  await suite.test('DoD: link of an identifier owned by another customer returns conflict with zero mutation', async () => {
    const repos = createMemoryRepos();
    const resolver = createIdentityResolver({ repos });

    // Customer 1 has phone
    const res1 = await resolver.resolveOrCreate('tenant_main', {
      kind: 'PHONE_E164',
      value: '+15550100111'
    });
    const customer1Id = res1.customer.customer_id;

    // Customer 2 has email
    const res2 = await resolver.resolveOrCreate('tenant_main', {
      kind: 'EMAIL',
      value: 'cust2@example.com'
    });
    const customer2Id = res2.customer.customer_id;

    // Take snapshots of both collections before attempting conflicting link
    const customersBefore = await repos.customers.query('tenant_main');
    const identifiersBefore = await repos.customer_identifiers.query('tenant_main');

    // Customer 2 attempts to link Customer 1's phone
    const linkResult = await resolver.link('tenant_main', customer2Id, {
      kind: 'PHONE_E164',
      value: '+15550100111'
    });

    // Must return conflict object with existing_customer_id
    assert.deepEqual(linkResult, {
      conflict: {
        existing_customer_id: customer1Id
      }
    });

    // Take snapshots after and verify zero mutation
    const customersAfter = await repos.customers.query('tenant_main');
    const identifiersAfter = await repos.customer_identifiers.query('tenant_main');

    assert.deepEqual(customersAfter, customersBefore, 'Customers collection must not mutate on conflict');
    assert.deepEqual(identifiersAfter, identifiersBefore, 'Customer identifiers collection must not mutate on conflict');
  });

  await suite.test('DoD: Five concurrent resolveOrCreate calls for one new phone return same customer_id (exactly one created: true)', async () => {
    const repos = createMemoryRepos();
    const resolver = createIdentityResolver({ repos });

    const phone = '+15550100999';
    const calls = [1, 2, 3, 4, 5].map(() =>
      resolver.resolveOrCreate('tenant_concurrent', {
        kind: 'PHONE',
        value: phone
      })
    );

    const results = await Promise.all(calls);
    assert.equal(results.length, 5);

    const firstCustomerId = results[0].customer.customer_id;
    for (const r of results) {
      assert.equal(r.customer.customer_id, firstCustomerId, 'All concurrent calls must return same customer_id');
    }

    const createdFlags = results.map((r) => r.created);
    const trueCount = createdFlags.filter(Boolean).length;
    assert.equal(trueCount, 1, 'Exactly one concurrent call must return created: true');

    // Stored records verification
    const allCustomers = await repos.customers.query('tenant_concurrent');
    assert.equal(allCustomers.length, 1);
    const allIds = await repos.customer_identifiers.query('tenant_concurrent');
    assert.equal(allIds.length, 1);
  });

  await suite.test('Security rule: CHAT_ANON_ID never links to PHONE/EMAIL without verified: true', async () => {
    const repos = createMemoryRepos();
    const resolver = createIdentityResolver({ repos });

    const anonRes = await resolver.resolveOrCreate('tenant_sec', {
      kind: 'CHAT_ANON_ID',
      value: 'anon_visitor_session_12345'
    });
    const anonCustomerId = anonRes.customer.customer_id;

    // Unverified phone link must be rejected
    await assert.rejects(
      resolver.link('tenant_sec', anonCustomerId, {
        kind: 'PHONE_E164',
        value: '+15550100222',
        verified: false
      }),
      (err) => {
        return err instanceof OmniError && err.code === ERROR_CODES.PERMISSION_DENIED;
      }
    );

    // Unverified email link must be rejected
    await assert.rejects(
      resolver.link('tenant_sec', anonCustomerId, {
        kind: 'EMAIL',
        value: 'unverified@example.com',
        verified: false
      }),
      (err) => {
        return err instanceof OmniError && err.code === ERROR_CODES.PERMISSION_DENIED;
      }
    );

    // Verified phone link succeeds
    const verifiedLink = await resolver.link('tenant_sec', anonCustomerId, {
      kind: 'PHONE_E164',
      value: '+15550100222',
      verified: true
    });
    assert.equal(verifiedLink.linked, true);
  });

  await suite.test('Normalization: formats phone and email values to standard representations', async () => {
    const repos = createMemoryRepos();
    const resolver = createIdentityResolver({ repos });

    // Resolving with national formatted phone
    const res1 = await resolver.resolveOrCreate('tenant_norm', {
      kind: 'PHONE',
      value: '(555) 010-0333'
    });
    assert.equal(res1.identifierRecord.value, '+15550100333');
    assert.equal(res1.identifierRecord.kind, 'PHONE_E164');

    // Resolving again with different formatting points to same customer
    const res2 = await resolver.resolveOrCreate('tenant_norm', {
      kind: 'PHONE_E164',
      value: '+1 555 010 0333'
    });
    assert.equal(res2.created, false);
    assert.equal(res2.customer.customer_id, res1.customer.customer_id);

    // Email casing and whitespace trimming
    const emailRes = await resolver.resolveOrCreate('tenant_norm', {
      kind: 'EMAIL',
      value: '  User.Test@Domain.COM  '
    });
    assert.equal(emailRes.identifierRecord.value, 'user.test@domain.com');
  });

  await suite.test('Deep immutability: returned customer and identifier records are frozen', async () => {
    const repos = createMemoryRepos();
    const resolver = createIdentityResolver({ repos });

    const res = await resolver.resolveOrCreate('tenant_freeze', {
      kind: 'EMAIL',
      value: 'frozen@example.com'
    });

    assert.ok(Object.isFrozen(res.customer));
    assert.ok(Object.isFrozen(res.identifierRecord));

    assert.throws(() => {
      res.customer.status = 'INACTIVE';
    }, TypeError);

    assert.throws(() => {
      res.identifierRecord.verified = true;
    }, TypeError);
  });
});
