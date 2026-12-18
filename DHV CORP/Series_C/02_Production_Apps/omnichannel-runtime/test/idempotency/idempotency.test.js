'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const { createIdempotency, buildKey } = require('../../src/idempotency/idempotency');
const { createMemoryRepos } = require('../../src/persistence/memory');
const { fixedClock } = require('../../src/contracts/clock');
const { OmniError, ERROR_CODES } = require('../../src/contracts/errors');

test('Idempotency Store & withIdempotency Helper (OMNI-FND-024)', async (suite) => {
  await suite.test('Module structure and invariants', async (t) => {
    await t.test('idempotency.js contains zero process.env occurrences', () => {
      const modPath = path.resolve(__dirname, '../../src/idempotency/idempotency.js');
      const content = fs.readFileSync(modPath, 'utf8');
      assert.equal(content.match(/process\.env/g), null);
    });

    await t.test('createIdempotency validates repos argument', () => {
      assert.throws(() => createIdempotency({}), (err) => {
        return err instanceof OmniError && err.code === ERROR_CODES.VALIDATION_FAILED;
      });

      assert.throws(() => createIdempotency({ repos: {} }), (err) => {
        return err instanceof OmniError && err.code === ERROR_CODES.VALIDATION_FAILED;
      });
    });

    await t.test('buildKey generates deterministic SHA-256 hex digest', () => {
      const key1 = buildKey('sms', '12345', 'inbound');
      const key2 = buildKey('sms', '12345', 'inbound');
      assert.equal(key1, key2);
      assert.match(key1, /^[0-9a-f]{64}$/);

      const keyWithObj1 = buildKey('action', { foo: 'bar', n: 1 });
      const keyWithObj2 = buildKey('action', { foo: 'bar', n: 1 });
      assert.equal(keyWithObj1, keyWithObj2);

      const diffKey = buildKey('sms', '12346', 'inbound');
      assert.notEqual(key1, diffKey);

      assert.throws(() => buildKey(), /at least one part/);
    });
  });

  await suite.test('Basic execution and result caching within TTL', async (t) => {
    await t.test('first call executes fn and stores DONE record in repos.idempotency_keys', async () => {
      const repos = createMemoryRepos();
      const clock = fixedClock('2026-10-02T12:00:00.000Z');
      const idempotency = createIdempotency({ repos, clock });

      let callCount = 0;
      const result = await idempotency.withIdempotency('tenant_a', 'key_1', async () => {
        callCount++;
        return { data: 'test_result_1' };
      });

      assert.equal(callCount, 1);
      assert.deepEqual(result, { data: 'test_result_1' });

      // Verify stored record in repository
      const record = await repos.idempotency_keys.get('tenant_a', 'key_1');
      assert.ok(record);
      assert.equal(record.key, 'key_1');
      assert.equal(record.status, 'DONE');
      assert.deepEqual(record.result, { data: 'test_result_1' });
      assert.equal(record.tenant_id, 'tenant_a');
      assert.equal(record.expires_at, clock.now().getTime() + 86400000);
    });

    await t.test('subsequent calls within TTL return cached result without invoking fn', async () => {
      const repos = createMemoryRepos();
      const clock = fixedClock('2026-10-02T12:00:00.000Z');
      const idempotency = createIdempotency({ repos, clock });

      let callCount = 0;
      const fn = async () => {
        callCount++;
        return { count: callCount };
      };

      const res1 = await idempotency.withIdempotency('tenant_a', 'key_repeat', fn);
      assert.equal(res1.count, 1);
      assert.equal(callCount, 1);

      // Repeat call 1 hour later
      clock.advance(3600000);
      const res2 = await idempotency.withIdempotency('tenant_a', 'key_repeat', fn);
      assert.equal(res2.count, 1);
      assert.equal(callCount, 1); // Not called again!

      // Repeat call 23 hours later (total 24 hours minus 1 ms)
      clock.advance(82800000 - 1);
      const res3 = await idempotency.withIdempotency('tenant_a', 'key_repeat', fn);
      assert.equal(res3.count, 1);
      assert.equal(callCount, 1);
    });

    await t.test('tenant isolation: different tenant with same key executes independently', async () => {
      const repos = createMemoryRepos();
      const clock = fixedClock('2026-10-02T12:00:00.000Z');
      const idempotency = createIdempotency({ repos, clock });

      let countA = 0;
      let countB = 0;

      const resA = await idempotency.withIdempotency('tenant_A', 'shared_key', async () => {
        countA++;
        return 'res_A';
      });

      const resB = await idempotency.withIdempotency('tenant_B', 'shared_key', async () => {
        countB++;
        return 'res_B';
      });

      assert.equal(resA, 'res_A');
      assert.equal(resB, 'res_B');
      assert.equal(countA, 1);
      assert.equal(countB, 1);
    });
  });

  await suite.test('Concurrency and in-flight collision handling', async (t) => {
    await t.test('concurrent calls for a new key result in one success and one IDEMPOTENCY_CONFLICT', async () => {
      const repos = createMemoryRepos();
      const clock = fixedClock('2026-10-02T12:00:00.000Z');
      const idempotency = createIdempotency({ repos, clock });

      let executionCount = 0;
      const slowFn = async () => {
        executionCount++;
        await new Promise((resolve) => setTimeout(resolve, 50));
        return { computed: 42 };
      };

      const results = await Promise.allSettled([
        idempotency.withIdempotency('tenant_a', 'concurrent_key', slowFn),
        idempotency.withIdempotency('tenant_a', 'concurrent_key', slowFn)
      ]);

      assert.equal(executionCount, 1);

      const fulfilled = results.filter((r) => r.status === 'fulfilled');
      const rejected = results.filter((r) => r.status === 'rejected');

      assert.equal(fulfilled.length, 1);
      assert.equal(rejected.length, 1);

      assert.deepEqual(fulfilled[0].value, { computed: 42 });
      assert.ok(rejected[0].reason instanceof OmniError);
      assert.equal(rejected[0].reason.code, ERROR_CODES.IDEMPOTENCY_CONFLICT);
    });

    await t.test('concurrent calls for an already completed key both return cached result', async () => {
      const repos = createMemoryRepos();
      const clock = fixedClock('2026-10-02T12:00:00.000Z');
      const idempotency = createIdempotency({ repos, clock });

      // Pre-complete the key
      await idempotency.withIdempotency('tenant_a', 'cached_key', async () => ({ value: 'done' }));

      // Run concurrent requests on the cached key
      const [res1, res2] = await Promise.all([
        idempotency.withIdempotency('tenant_a', 'cached_key', async () => ({ value: 'should_not_run' })),
        idempotency.withIdempotency('tenant_a', 'cached_key', async () => ({ value: 'should_not_run' }))
      ]);

      assert.deepEqual(res1, { value: 'done' });
      assert.deepEqual(res2, { value: 'done' });
    });
  });

  await suite.test('TTL Expiration and re-execution', async (t) => {
    await t.test('expired keys re-run fn and update stored record', async () => {
      const repos = createMemoryRepos();
      const clock = fixedClock('2026-10-02T12:00:00.000Z');
      const idempotency = createIdempotency({ repos, clock });

      let runCount = 0;
      const fn = async () => {
        runCount++;
        return `run_${runCount}`;
      };

      // 1. Initial run with 10 second TTL
      const res1 = await idempotency.withIdempotency('tenant_a', 'expiring_key', fn, { ttlMs: 10000 });
      assert.equal(res1, 'run_1');
      assert.equal(runCount, 1);

      // 2. Advance clock 5 seconds (not expired yet)
      clock.advance(5000);
      const res2 = await idempotency.withIdempotency('tenant_a', 'expiring_key', fn, { ttlMs: 10000 });
      assert.equal(res2, 'run_1');
      assert.equal(runCount, 1);

      // 3. Advance clock past expiration (e.g. 6 more seconds, total 11s)
      clock.advance(6000);
      const res3 = await idempotency.withIdempotency('tenant_a', 'expiring_key', fn, { ttlMs: 10000 });
      assert.equal(res3, 'run_2');
      assert.equal(runCount, 2);

      // Verify repository updated with new result and expiry
      const record = await repos.idempotency_keys.get('tenant_a', 'expiring_key');
      assert.equal(record.result, 'run_2');
      assert.equal(record.expires_at, clock.now().getTime() + 10000);
    });
  });

  await suite.test('Error handling and failure recovery', async (t) => {
    await t.test('rejected fn does not cache a result and allows subsequent clean retry', async () => {
      const repos = createMemoryRepos();
      const clock = fixedClock('2026-10-02T12:00:00.000Z');
      const idempotency = createIdempotency({ repos, clock });

      let attempts = 0;
      const failingFn = async () => {
        attempts++;
        if (attempts === 1) {
          throw new Error('transient downstream error');
        }
        return 'success_on_retry';
      };

      // Attempt 1 fails
      await assert.rejects(
        () => idempotency.withIdempotency('tenant_a', 'fail_retry_key', failingFn),
        /transient downstream error/
      );

      // Verify nothing is persisted in repos
      const record = await repos.idempotency_keys.get('tenant_a', 'fail_retry_key');
      assert.equal(record, null);

      // Attempt 2 succeeds
      const retryRes = await idempotency.withIdempotency('tenant_a', 'fail_retry_key', failingFn);
      assert.equal(retryRes, 'success_on_retry');
      assert.equal(attempts, 2);

      // Verify record is now stored
      const savedRecord = await repos.idempotency_keys.get('tenant_a', 'fail_retry_key');
      assert.ok(savedRecord);
      assert.equal(savedRecord.result, 'success_on_retry');
    });

    await t.test('validates inputs to withIdempotency', async () => {
      const repos = createMemoryRepos();
      const idempotency = createIdempotency({ repos });

      await assert.rejects(
        () => idempotency.withIdempotency('', 'key', async () => 1),
        (err) => err instanceof OmniError && err.code === ERROR_CODES.VALIDATION_FAILED
      );

      await assert.rejects(
        () => idempotency.withIdempotency('tenant', '', async () => 1),
        (err) => err instanceof OmniError && err.code === ERROR_CODES.VALIDATION_FAILED
      );

      await assert.rejects(
        () => idempotency.withIdempotency('tenant', 'key', 'not_a_func'),
        (err) => err instanceof OmniError && err.code === ERROR_CODES.VALIDATION_FAILED
      );
    });
  });
});
