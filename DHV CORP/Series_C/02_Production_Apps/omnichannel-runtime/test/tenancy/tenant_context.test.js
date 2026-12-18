'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');

const {
  createTenantContext,
  RESERVED_TENANT_IDS,
  scopeRepos
} = require('../../src/tenancy');
const { createMemoryRepos } = require('../../src/persistence/memory');
const { OmniError, ERROR_CODES } = require('../../src/contracts/errors');

test('Tenant Context Invariants & Validation (OMNI-FND-023)', async (suite) => {
  await suite.test('tenant_context.js and scope_guard.js contain zero process.env', () => {
    const contextFile = fs.readFileSync(path.join(__dirname, '../../src/tenancy/tenant_context.js'), 'utf8');
    const guardFile = fs.readFileSync(path.join(__dirname, '../../src/tenancy/scope_guard.js'), 'utf8');
    assert.equal(contextFile.includes('process.env'), false, 'tenant_context must not use process.env');
    assert.equal(guardFile.includes('process.env'), false, 'scope_guard must not use process.env');
  });

  await suite.test('createTenantContext rejects missing, empty, or non-string tenantId', () => {
    assert.throws(
      () => createTenantContext(),
      (err) => err instanceof OmniError && err.code === 'INVALID_TENANT_ID'
    );
    assert.throws(
      () => createTenantContext({}),
      (err) => err instanceof OmniError && err.code === 'INVALID_TENANT_ID'
    );
    assert.throws(
      () => createTenantContext({ tenantId: '' }),
      (err) => err instanceof OmniError && err.code === 'INVALID_TENANT_ID'
    );
    assert.throws(
      () => createTenantContext({ tenantId: '   ' }),
      (err) => err instanceof OmniError && err.code === 'INVALID_TENANT_ID'
    );
    assert.throws(
      () => createTenantContext({ tenantId: 12345 }),
      (err) => err instanceof OmniError && err.code === 'INVALID_TENANT_ID'
    );
  });

  await suite.test('createTenantContext rejects all reserved tenant IDs (case-insensitive)', () => {
    const reserved = ['*', 'all', 'default', 'global', 'admin', 'root', 'test', 'none', 'null', 'undefined'];

    for (const r of reserved) {
      assert.throws(
        () => createTenantContext({ tenantId: r }),
        (err) => err instanceof OmniError && err.code === 'INVALID_TENANT_ID'
      );
      assert.throws(
        () => createTenantContext({ tenantId: r.toUpperCase() }),
        (err) => err instanceof OmniError && err.code === 'INVALID_TENANT_ID'
      );
      assert.throws(
        () => createTenantContext({ tenantId: `  ${r}  ` }),
        (err) => err instanceof OmniError && err.code === 'INVALID_TENANT_ID'
      );
    }
  });

  await suite.test('createTenantContext returns frozen object with defaults', () => {
    const ctx = createTenantContext({ tenantId: 'ten_valid_123' });
    assert.equal(ctx.tenantId, 'ten_valid_123');
    assert.equal(ctx.actor, null);
    assert.equal(ctx.correlationId, null);
    assert.ok(Object.isFrozen(ctx), 'Context must be frozen');

    // Attempt mutation
    assert.throws(() => {
      ctx.tenantId = 'ten_mutated';
    }, TypeError);
  });

  await suite.test('createTenantContext preserves provided actor and correlationId', () => {
    const ctx = createTenantContext({
      tenantId: 'ten_hujar_corp',
      actor: { user_id: 'usr_admin_1', role: 'OPERATOR' },
      correlationId: 'req_corr_999'
    });
    assert.equal(ctx.tenantId, 'ten_hujar_corp');
    assert.equal(ctx.actor.user_id, 'usr_admin_1');
    assert.equal(ctx.correlationId, 'req_corr_999');
  });
});

test('Repository Scope Guard Contract & Invariants (OMNI-FND-023)', async (suite) => {
  await suite.test('scopeRepos input validation', () => {
    assert.throws(
      () => scopeRepos(null, { tenantId: 'ten_a' }),
      (err) => err instanceof OmniError && err.code === ERROR_CODES.VALIDATION_FAILED
    );
    assert.throws(
      () => scopeRepos({}, null),
      (err) => err instanceof OmniError && err.code === ERROR_CODES.VALIDATION_FAILED
    );
    assert.throws(
      () => scopeRepos({}, { tenantId: '' }),
      (err) => err instanceof OmniError && err.code === ERROR_CODES.VALIDATION_FAILED
    );
  });

  await suite.test('scopeRepos provides methods without tenantId parameter', async () => {
    const memory = createMemoryRepos();
    const ctx = createTenantContext({ tenantId: 'ten_auto_scope' });
    const scoped = scopeRepos(memory, ctx);

    // 1. put without tenantId argument
    const created = await scoped.messages.put({
      message_id: 'msg_scoped_01',
      body: 'Hello scoped world',
      channel: 'SMS'
    });
    assert.equal(created.message_id, 'msg_scoped_01');
    assert.equal(created.tenant_id, 'ten_auto_scope', 'Must automatically stamp tenant_id');

    // 2. get without tenantId argument
    const fetched = await scoped.messages.get('msg_scoped_01');
    assert.ok(fetched);
    assert.equal(fetched.body, 'Hello scoped world');
    assert.equal(fetched.tenant_id, 'ten_auto_scope');

    // 3. query without tenantId argument
    const queryResults = await scoped.messages.query({ where: { channel: 'SMS' } });
    assert.equal(queryResults.length, 1);
    assert.equal(queryResults[0].message_id, 'msg_scoped_01');

    // 4. delete without tenantId argument
    const deleted = await scoped.messages.delete('msg_scoped_01');
    assert.equal(deleted, true);

    const afterDelete = await scoped.messages.get('msg_scoped_01');
    assert.equal(afterDelete, null);
  });

  await suite.test('Cross-tenant put rejection & onViolation callback invocation', async () => {
    const memory = createMemoryRepos();
    const ctx = createTenantContext({ tenantId: 'ten_tenant_alpha' });
    const violations = [];

    const scoped = scopeRepos(memory, ctx, {
      onViolation: (v) => violations.push(v)
    });

    // Deliberate cross-tenant put attempt
    await assert.rejects(
      async () => {
        await scoped.messages.put({
          message_id: 'msg_cross_tenant_01',
          tenant_id: 'ten_tenant_beta', // MISMATCH!
          body: 'Attempted cross-tenant leak'
        });
      },
      (err) => {
        assert.ok(err instanceof OmniError);
        assert.equal(err.code, ERROR_CODES.TENANT_SCOPE_VIOLATION);
        return true;
      }
    );

    // Verify onViolation callback fired with exact expected payload
    assert.equal(violations.length, 1);
    assert.deepEqual(violations[0], {
      type: 'CROSS_TENANT_PUT',
      tenantId: 'ten_tenant_alpha',
      docTenantId: 'ten_tenant_beta'
    });

    // Verify document was NOT stored in underlying repo under either tenant
    assert.equal(await memory.messages.get('ten_tenant_alpha', 'msg_cross_tenant_01'), null);
    assert.equal(await memory.messages.get('ten_tenant_beta', 'msg_cross_tenant_01'), null);
  });

  await suite.test('Cross-tenant isolation across separate scoped handles', async () => {
    const memory = createMemoryRepos();
    const ctxA = createTenantContext({ tenantId: 'ten_tenant_a' });
    const ctxB = createTenantContext({ tenantId: 'ten_tenant_b' });

    const scopedA = scopeRepos(memory, ctxA);
    const scopedB = scopeRepos(memory, ctxB);

    const sharedId = 'msg_collision_id';

    // Tenant A creates document
    await scopedA.messages.put({
      message_id: sharedId,
      body: 'Tenant A Confidential Data'
    });

    // Tenant B cannot get Tenant A document
    const bAttempt = await scopedB.messages.get(sharedId);
    assert.equal(bAttempt, null, 'Tenant B must receive null when requesting Tenant A document');

    // Tenant B creates document with same ID
    await scopedB.messages.put({
      message_id: sharedId,
      body: 'Tenant B Isolated Data'
    });

    // Both retrieve their respective scoped data
    const docA = await scopedA.messages.get(sharedId);
    const docB = await scopedB.messages.get(sharedId);
    assert.equal(docA.body, 'Tenant A Confidential Data');
    assert.equal(docB.body, 'Tenant B Isolated Data');

    // Query scoping
    const queryA = await scopedA.messages.query();
    assert.equal(queryA.length, 1);
    assert.equal(queryA[0].body, 'Tenant A Confidential Data');

    // Tenant B deletes their document; Tenant A remains intact
    const deletedB = await scopedB.messages.delete(sharedId);
    assert.equal(deletedB, true);
    assert.equal(await scopedB.messages.get(sharedId), null);
    assert.ok(await scopedA.messages.get(sharedId), 'Tenant A document must not be affected by Tenant B deletion');
  });

  await suite.test('EventLog port scoping and cross-tenant append rejection', async () => {
    const memory = createMemoryRepos();
    const ctx = createTenantContext({ tenantId: 'ten_events_scoped' });
    const violations = [];

    const scoped = scopeRepos(memory, ctx, {
      onViolation: (v) => violations.push(v)
    });

    // 1. Append valid event (auto-stamps tenant_id)
    const evt1 = await scoped.events.append({
      event_id: 'evt_scope_1',
      conversation_id: 'cnv_scope_1',
      type: 'message.sent',
      idempotency_key: 'idem_scope_1'
    });
    assert.equal(evt1.tenant_id, 'ten_events_scoped');

    // 2. Reject cross-tenant event append
    await assert.rejects(
      async () => {
        await scoped.events.append({
          event_id: 'evt_cross_tenant_event',
          conversation_id: 'cnv_scope_1',
          tenant_id: 'ten_foreign_tenant', // MISMATCH!
          type: 'message.tampered'
        });
      },
      (err) => err instanceof OmniError && err.code === ERROR_CODES.TENANT_SCOPE_VIOLATION
    );

    assert.equal(violations.length, 1);
    assert.deepEqual(violations[0], {
      type: 'CROSS_TENANT_EVENT_APPEND',
      tenantId: 'ten_events_scoped',
      eventTenantId: 'ten_foreign_tenant'
    });

    // 3. listByConversation scoped automatically
    const list = await scoped.events.listByConversation('cnv_scope_1');
    assert.equal(list.length, 1);
    assert.equal(list[0].event_id, 'evt_scope_1');

    // 4. findByIdempotencyKey scoped automatically
    const found = await scoped.events.findByIdempotencyKey('idem_scope_1');
    assert.ok(found);
    assert.equal(found.event_id, 'evt_scope_1');

    const missing = await scoped.events.findByIdempotencyKey('nonexistent');
    assert.equal(missing, null);
  });
});
