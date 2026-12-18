'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const {
  createAuditLog,
  createAuditLogger,
  verifyChain,
  canonicalJson,
  computeHash,
  GENESIS_HASH
} = require('../../src/security/audit_log');
const { createMemoryRepos } = require('../../src/persistence/memory');
const { fixedClock } = require('../../src/contracts/clock');

test('Hash-Chained Audit Event Writer (OMNI-FND-026)', async (suite) => {
  await suite.test('Module structure, exports and process.env invariants', () => {
    const modPath = path.resolve(__dirname, '../../src/security/audit_log.js');
    const content = fs.readFileSync(modPath, 'utf8');
    assert.equal(content.match(/process\.env/g), null, 'audit_log.js must contain zero process.env occurrences');

    assert.equal(typeof createAuditLog, 'function');
    assert.equal(typeof createAuditLogger, 'function');
    assert.equal(typeof verifyChain, 'function');
    assert.equal(typeof canonicalJson, 'function');
    assert.equal(typeof computeHash, 'function');
    assert.equal(GENESIS_HASH, '0'.repeat(64));
  });

  await suite.test('canonicalJson deterministic key sorting', () => {
    const unordered = { z: 1, a: { y: 2, b: 3 }, m: [5, 4] };
    const serialized = canonicalJson(unordered);
    assert.equal(serialized, '{"a":{"b":3,"y":2},"m":[5,4],"z":1}');
  });

  await suite.test('DoD: Three records written sequentially form a valid hash chain', async () => {
    const repos = createMemoryRepos();
    const clock = fixedClock('2026-10-02T12:00:00.000Z');
    const logger = createAuditLog({ repos, clock });

    const r1 = await logger.record({
      tenantId: 'ten_tenant1',
      actor: { kind: 'SYSTEM', id: 'sys_1' },
      action: 'item.created',
      target: { type: 'item', id: 'itm_1' },
      details: { key: 'val1' }
    });

    clock.advance(1000);
    const r2 = await logger.record({
      tenantId: 'ten_tenant1',
      actor: { kind: 'AGENT_AI', id: 'agent_1' },
      action: 'item.updated',
      target: { type: 'item', id: 'itm_1' },
      details: { key: 'val2' }
    });

    clock.advance(1000);
    const r3 = await logger.record({
      tenantId: 'ten_tenant1',
      actor: { kind: 'CUSTOMER', id: 'cus_1' },
      action: 'item.approved',
      target: { type: 'item', id: 'itm_1' },
      details: { key: 'val3' }
    });

    // DoD Assertion 1: r1.prev_hash is 64 zeros
    assert.equal(r1.prev_hash, GENESIS_HASH);

    // DoD Assertion 2: r2.prev_hash === r1.hash
    assert.equal(r2.prev_hash, r1.hash);

    // DoD Assertion 3: r3.prev_hash === r2.hash
    assert.equal(r3.prev_hash, r2.hash);

    // DoD Assertion 4: recomputing SHA-256 over prev_hash + canonicalJson(record without hash) reproduces each hash
    for (const r of [r1, r2, r3]) {
      const { hash, ...recordWithoutHash } = r;
      const expected = crypto.createHash('sha256')
        .update(r.prev_hash + canonicalJson(recordWithoutHash))
        .digest('hex');
      assert.equal(r.hash, expected);
    }

    // Chain verification
    const chain = await logger.getChain('ten_tenant1');
    assert.equal(chain.length, 3);
    const verification = verifyChain(chain);
    assert.deepEqual(verification, { valid: true, brokenIndex: null });
  });

  await suite.test('DoD: Five concurrent record calls with Promise.all form a single linear chain', async () => {
    const repos = createMemoryRepos();
    const logger = createAuditLog({ repos });

    const promises = [1, 2, 3, 4, 5].map((i) =>
      logger.record({
        tenantId: 'ten_concurrent',
        actor: { kind: 'SYSTEM', id: `sys_${i}` },
        action: `event.step_${i}`,
        target: { type: 'batch', id: 'bat_100' },
        details: { step: i }
      })
    );

    const records = await Promise.all(promises);
    assert.equal(records.length, 5);

    // DoD Assertion: Five distinct prev_hash values, exactly one of them the genesis hash
    const prevHashes = records.map((r) => r.prev_hash);
    const distinctPrevHashes = new Set(prevHashes);
    assert.equal(distinctPrevHashes.size, 5);

    const genesisCount = prevHashes.filter((h) => h === GENESIS_HASH).length;
    assert.equal(genesisCount, 1);

    const chain = await logger.getChain('ten_concurrent');
    assert.equal(chain.length, 5);
    const verification = verifyChain(chain);
    assert.deepEqual(verification, { valid: true, brokenIndex: null });
  });

  await suite.test('DoD: Redaction callback replaces sensitive data in stored document and hash', async () => {
    const repos = createMemoryRepos();
    const redact = (details) => {
      const cloned = { ...details };
      if (cloned.phone) cloned.phone = '[REDACTED]';
      return cloned;
    };

    const logger = createAuditLog({ repos, redact });
    const originalPhone = '+15550100123';

    const record = await logger.record({
      tenantId: 'ten_redact',
      actor: { kind: 'CUSTOMER', id: 'cus_99' },
      action: 'identity.phone_submitted',
      target: { type: 'customer', id: 'cus_99' },
      details: { phone: originalPhone, note: 'confidential' }
    });

    assert.equal(record.details.phone, '[REDACTED]');
    assert.equal(record.details.note, 'confidential');

    const jsonString = JSON.stringify(record);
    assert.equal(jsonString.includes(originalPhone), false);

    const canon = canonicalJson(record);
    assert.equal(canon.includes(originalPhone), false);

    // Check stored document in repository
    const stored = await repos.audit_events.get('ten_redact', record.audit_id);
    assert.ok(stored);
    assert.equal(stored.details.phone, '[REDACTED]');
    assert.equal(JSON.stringify(stored).includes(originalPhone), false);
  });

  await suite.test('Tamper detection: modifying any field breaks verifyChain', async () => {
    const logger = createAuditLog();
    const r1 = await logger.record({
      tenantId: 'ten_tamper',
      actor: { kind: 'SYSTEM', id: 's1' },
      action: 'action_1',
      target: { type: 't', id: '1' },
      details: { score: 10 }
    });
    const r2 = await logger.record({
      tenantId: 'ten_tamper',
      actor: { kind: 'SYSTEM', id: 's2' },
      action: 'action_2',
      target: { type: 't', id: '2' },
      details: { score: 20 }
    });
    const r3 = await logger.record({
      tenantId: 'ten_tamper',
      actor: { kind: 'SYSTEM', id: 's3' },
      action: 'action_3',
      target: { type: 't', id: '3' },
      details: { score: 30 }
    });

    const chain = [r1, r2, r3];
    assert.deepEqual(verifyChain(chain), { valid: true, brokenIndex: null });

    // Tamper with action on index 1
    const tampered1 = chain.map((e) => ({ ...e }));
    tampered1[1].action = 'tampered.action';
    assert.deepEqual(verifyChain(tampered1), { valid: false, brokenIndex: 1 });

    // Tamper with details on index 0
    const tampered0 = chain.map((e) => ({ ...e }));
    tampered0[0].details = { score: 999 };
    assert.deepEqual(verifyChain(tampered0), { valid: false, brokenIndex: 0 });

    // Tamper with actor on index 2
    const tampered2 = chain.map((e) => ({ ...e }));
    tampered2[2].actor = { kind: 'AGENT_HUMAN', id: 'hacker' };
    assert.deepEqual(verifyChain(tampered2), { valid: false, brokenIndex: 2 });
  });

  await suite.test('Tamper detection: missing or reordered entries break verifyChain', async () => {
    const logger = createAuditLog();
    const r1 = await logger.record({
      tenantId: 'ten_order',
      actor: { kind: 'SYSTEM', id: 's1' },
      action: 'a1',
      target: { type: 't', id: '1' },
      details: {}
    });
    const r2 = await logger.record({
      tenantId: 'ten_order',
      actor: { kind: 'SYSTEM', id: 's2' },
      action: 'a2',
      target: { type: 't', id: '2' },
      details: {}
    });
    const r3 = await logger.record({
      tenantId: 'ten_order',
      actor: { kind: 'SYSTEM', id: 's3' },
      action: 'a3',
      target: { type: 't', id: '3' },
      details: {}
    });

    // Reordered entries [r2, r1, r3]
    const reordered = [r2, r1, r3];
    const resReordered = verifyChain(reordered);
    assert.equal(resReordered.valid, false);
    assert.equal(resReordered.brokenIndex, 0);

    // Missing middle entry [r1, r3]
    const missing = [r1, r3];
    const resMissing = verifyChain(missing);
    assert.equal(resMissing.valid, false);
    assert.equal(resMissing.brokenIndex, 1);
  });

  await suite.test('Deep immutability: returned records cannot be mutated', async () => {
    const logger = createAuditLog();
    const record = await logger.record({
      tenantId: 'ten_frozen',
      actor: { kind: 'SYSTEM', id: 'sys_1' },
      action: 'freeze.test',
      target: { type: 't', id: '1' },
      details: { nested: { count: 42 } }
    });

    assert.ok(Object.isFrozen(record));
    assert.ok(Object.isFrozen(record.actor));
    assert.ok(Object.isFrozen(record.target));
    assert.ok(Object.isFrozen(record.details));
    assert.ok(Object.isFrozen(record.details.nested));

    assert.throws(() => {
      record.action = 'mutation';
    }, TypeError);

    assert.throws(() => {
      record.details.nested.count = 999;
    }, TypeError);
  });

  await suite.test('Compatibility accessors and aliases', async () => {
    const logger = createAuditLogger();
    const entry = await logger.append({
      tenant_id: 'ten_alias',
      actor: { kind: 'SYSTEM', id: 'sys_alias' },
      action: 'alias.test',
      target: { type: 'target', id: 'tgt_1' },
      payload: { greeting: 'hello' }
    });

    assert.equal(entry.entry_id, entry.audit_id);
    assert.equal(entry.timestamp, entry.occurred_at);
    assert.equal(entry.current_hash, entry.hash);
    assert.equal(typeof entry.payload_hash, 'string');
    assert.equal(entry.payload_hash.length, 64);

    const chain = await logger.getChain('ten_alias');
    assert.equal(chain.length, 1);
    const valid = await logger.verify('ten_alias');
    assert.deepEqual(valid, { valid: true, brokenIndex: null });
  });

  await suite.test('Tenant isolation: multiple tenants maintain distinct hash chains', async () => {
    const logger = createAuditLog();
    const t1_r1 = await logger.record({
      tenantId: 'tenant_alpha',
      actor: { kind: 'SYSTEM', id: 'sys_1' },
      action: 'alpha.event',
      target: { type: 't', id: '1' },
      details: {}
    });
    const t2_r1 = await logger.record({
      tenantId: 'tenant_beta',
      actor: { kind: 'SYSTEM', id: 'sys_1' },
      action: 'beta.event',
      target: { type: 't', id: '1' },
      details: {}
    });

    assert.equal(t1_r1.prev_hash, GENESIS_HASH);
    assert.equal(t2_r1.prev_hash, GENESIS_HASH);
    assert.notEqual(t1_r1.hash, t2_r1.hash);

    const alphaChain = await logger.getChain('tenant_alpha');
    const betaChain = await logger.getChain('tenant_beta');

    assert.equal(alphaChain.length, 1);
    assert.equal(betaChain.length, 1);
    assert.deepEqual(verifyChain(alphaChain), { valid: true, brokenIndex: null });
    assert.deepEqual(verifyChain(betaChain), { valid: true, brokenIndex: null });
  });
});
