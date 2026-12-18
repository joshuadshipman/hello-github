'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const fs = require('fs');

const {
  createDeadLetterManager,
  listDeadLetters,
  replayAction
} = require('../../src/actions/dead_letter');
const {
  createActionExecutor,
  createInMemoryActionRecordsRepo
} = require('../../src/actions/executor');
const { createActionRegistry } = require('../../src/actions/registry');
const { fixedClock } = require('../../src/contracts/clock');
const { OmniError, ERROR_CODES } = require('../../src/contracts/errors');
const { runCli, parseArgs } = require('../../scripts/dlq');

const baseValidDef = JSON.parse(
  fs.readFileSync(path.resolve(__dirname, '../fixtures/action_definition.valid.json'), 'utf8')
);

function createMockEventBus() {
  const events = [];
  return {
    events,
    emit(name, payload) {
      events.push({ name, payload });
    }
  };
}

describe('Dead Letter Queue & Replay (OMNI-ACT-008)', () => {
  const tenantCtxAlpha = {
    tenantId: 'ten_company_alpha',
    roles: ['admin']
  };

  const tenantCtxBeta = {
    tenantId: 'ten_company_beta',
    roles: ['admin']
  };

  describe('Exhausted Retries & onDeadLetter Callback', () => {
    it('automatically transitions action to DEAD_LETTERED and triggers onDeadLetter on exhausted retries', async () => {
      const registry = createActionRegistry();
      const eventBus = createMockEventBus();
      let deadLetterRecord = null;

      const retryDef = {
        ...baseValidDef,
        name: 'external_sync_action',
        retry: {
          max_attempts: 2,
          backoff_ms: [5, 5],
          retry_on: ['TRANSIENT_FAILURE']
        }
      };

      let attemptCalls = 0;
      registry.register(retryDef, async () => {
        attemptCalls++;
        const err = new Error(`Connection timeout on attempt ${attemptCalls}`);
        err.code = 'TRANSIENT_FAILURE';
        throw err;
      });

      const executor = createActionExecutor({
        registry,
        events: eventBus,
        onDeadLetter: (record) => {
          deadLetterRecord = record;
        }
      });

      const result = await executor.execute(tenantCtxAlpha, {
        name: 'external_sync_action',
        input: { customer_id: 'cust_dlq_1', slot_time: '2026-10-02T16:00:00Z' },
        confirmed: true
      });

      assert.equal(attemptCalls, 3);
      assert.equal(result.ok, false);
      assert.equal(result.status, 'DEAD_LETTERED');
      assert.equal(result.actionRecord.status, 'DEAD_LETTERED');
      assert.equal(result.actionRecord.attempts, 3);
      assert.equal(result.actionRecord.receipt_ids.length, 3);

      assert.ok(deadLetterRecord);
      assert.equal(deadLetterRecord.action_id, result.actionRecord.action_id);
      assert.equal(deadLetterRecord.status, 'DEAD_LETTERED');

      const deadLetterEvents = eventBus.events.filter((e) => e.name === 'action.dead_lettered');
      assert.equal(deadLetterEvents.length, 1);
      assert.equal(deadLetterEvents[0].payload.action_id, result.actionRecord.action_id);
      assert.equal(deadLetterEvents[0].payload.attempts, 3);
    });

    it('allows marking an action as DEAD_LETTERED directly via DeadLetterManager', () => {
      const eventBus = createMockEventBus();
      let callbackInvoked = false;

      const manager = createDeadLetterManager({
        events: eventBus,
        onDeadLetter: () => {
          callbackInvoked = true;
        }
      });

      const initialRecord = {
        action_id: 'act_manual_dlq_001',
        tenant_id: 'ten_company_alpha',
        conversation_id: 'cnv_manual_001',
        name: 'book_appointment',
        version: '1.0.0',
        input: { customer_id: 'cust_manual' },
        status: 'FAILED',
        idempotency_key: 'idemp_manual_dlq_001',
        attempts: 1,
        requested_by: { kind: 'AGENT_AI', id: null },
        requested_at: '2026-10-02T12:00:00.000Z',
        completed_at: null,
        receipt_ids: []
      };

      const updated = manager.markDeadLetter(initialRecord, { reason: 'manual_intervention' });
      assert.equal(updated.status, 'DEAD_LETTERED');
      assert.equal(callbackInvoked, true);

      const events = eventBus.events.filter((e) => e.name === 'action.dead_lettered');
      assert.equal(events.length, 1);
      assert.equal(events[0].payload.action_id, 'act_manual_dlq_001');
    });
  });

  describe('Listing Dead-Lettered Actions & Multi-Tenant Isolation', () => {
    it('lists only DEAD_LETTERED actions for the specified tenant and isolates cross-tenant data', () => {
      const repo = createInMemoryActionRecordsRepo();
      const manager = createDeadLetterManager({ actionRecordsRepo: repo });

      repo.put({
        action_id: 'act_alpha_dead_1',
        tenant_id: 'ten_company_alpha',
        conversation_id: 'cnv_1',
        name: 'book_appointment',
        version: '1.0.0',
        input: {},
        status: 'DEAD_LETTERED',
        idempotency_key: 'idemp_a1',
        attempts: 3,
        requested_by: { kind: 'SYSTEM' },
        requested_at: '2026-10-02T10:00:00.000Z',
        receipt_ids: []
      });

      repo.put({
        action_id: 'act_alpha_success',
        tenant_id: 'ten_company_alpha',
        conversation_id: 'cnv_2',
        name: 'book_appointment',
        version: '1.0.0',
        input: {},
        status: 'SUCCEEDED',
        idempotency_key: 'idemp_a2',
        attempts: 1,
        requested_by: { kind: 'SYSTEM' },
        requested_at: '2026-10-02T10:30:00.000Z',
        receipt_ids: []
      });

      repo.put({
        action_id: 'act_beta_dead_1',
        tenant_id: 'ten_company_beta',
        conversation_id: 'cnv_3',
        name: 'update_contact',
        version: '1.0.0',
        input: {},
        status: 'DEAD_LETTERED',
        idempotency_key: 'idemp_b1',
        attempts: 2,
        requested_by: { kind: 'SYSTEM' },
        requested_at: '2026-10-02T11:00:00.000Z',
        receipt_ids: []
      });

      const alphaDead = manager.list('ten_company_alpha');
      assert.equal(alphaDead.length, 1);
      assert.equal(alphaDead[0].action_id, 'act_alpha_dead_1');

      const betaDead = manager.list('ten_company_beta');
      assert.equal(betaDead.length, 1);
      assert.equal(betaDead[0].action_id, 'act_beta_dead_1');

      // Standalone helper
      const helperList = listDeadLetters(manager, 'ten_company_alpha');
      assert.equal(helperList.length, 1);
      assert.equal(helperList[0].action_id, 'act_alpha_dead_1');
    });

    it('supports filtering by name, timestamp since, and pagination limit/offset', () => {
      const repo = createInMemoryActionRecordsRepo();
      const manager = createDeadLetterManager({ actionRecordsRepo: repo });

      for (let i = 1; i <= 5; i++) {
        repo.put({
          action_id: `act_page_${i}`,
          tenant_id: 'ten_company_alpha',
          conversation_id: `cnv_page_${i}`,
          name: i % 2 === 0 ? 'send_notification' : 'book_appointment',
          version: '1.0.0',
          input: {},
          status: 'DEAD_LETTERED',
          idempotency_key: `idemp_page_${i}`,
          attempts: 2,
          requested_by: { kind: 'SYSTEM' },
          requested_at: `2026-10-02T1${i}:00:00.000Z`,
          completed_at: `2026-10-02T1${i}:05:00.000Z`,
          receipt_ids: []
        });
      }

      const filteredByName = manager.list('ten_company_alpha', { name: 'send_notification' });
      assert.equal(filteredByName.length, 2);

      const filteredSince = manager.list('ten_company_alpha', { since: '2026-10-02T13:00:00.000Z' });
      assert.equal(filteredSince.length, 3);

      const paginated = manager.list('ten_company_alpha', { limit: 2, offset: 1 });
      assert.equal(paginated.length, 2);
      assert.equal(paginated[0].action_id, 'act_page_2');
    });
  });

  describe('Replay with Same Idempotency Key, New Attempt & New Receipt', () => {
    it('re-executes dead-lettered action with SAME idempotency key, continuous attempt count, and new receipt', async () => {
      const registry = createActionRegistry();
      const repo = createInMemoryActionRecordsRepo();
      let handlerAttempts = 0;

      registry.register(baseValidDef, async (input, ctx) => {
        handlerAttempts++;
        if (ctx.attempt <= 2) {
          const err = new Error('Database temporarily unavailable');
          err.code = 'TRANSIENT_DB_ERR';
          throw err;
        }
        return { booking_id: 'bk_replayed_success_99', status: 'CONFIRMED' };
      });

      const executor = createActionExecutor({
        registry,
        actionRecordsRepo: repo
      });

      const manager = createDeadLetterManager({
        executor,
        actionRecordsRepo: repo
      });

      // Seed initial dead-lettered action that had 2 attempts previously
      const deadLetterAction = {
        action_id: 'act_dead_to_replay_100',
        tenant_id: 'ten_company_alpha',
        conversation_id: 'cnv_replay_100',
        name: 'book_appointment',
        version: '1.0.0',
        input: { customer_id: 'cust_replay_100', slot_time: '2026-10-02T17:00:00Z' },
        status: 'DEAD_LETTERED',
        idempotency_key: 'idemp_fixed_immutable_key_99',
        attempts: 2,
        requested_by: { kind: 'AGENT_AI', id: null },
        requested_at: '2026-10-02T10:00:00.000Z',
        completed_at: '2026-10-02T10:01:00.000Z',
        receipt_ids: ['rcp_old_failure_1', 'rcp_old_failure_2']
      };
      repo.put(deadLetterAction);

      // Replay the action
      const replayResult = await manager.replay(tenantCtxAlpha, 'act_dead_to_replay_100');

      assert.equal(replayResult.ok, true);
      assert.equal(replayResult.status, 'SUCCEEDED');
      assert.equal(replayResult.output.booking_id, 'bk_replayed_success_99');

      // Verify attempts continued from 2 -> attempt 3
      assert.equal(replayResult.attempts, 3);
      assert.equal(replayResult.actionRecord.attempts, 3);

      // Verify SAME idempotency key preserved
      assert.equal(replayResult.actionRecord.idempotency_key, 'idemp_fixed_immutable_key_99');

      // Verify NEW receipt was generated and appended to previous receipts
      assert.ok(replayResult.receipt);
      assert.equal(replayResult.receipt.outcome, 'SUCCESS');
      assert.equal(replayResult.receipt.attempt, 3);
      assert.equal(replayResult.receipt.external_ref, 'bk_replayed_success_99');
      assert.deepEqual(replayResult.actionRecord.receipt_ids, [
        'rcp_old_failure_1',
        'rcp_old_failure_2',
        replayResult.receipt.receipt_id
      ]);

      // Verify standalone helper works identically
      const repoRec = repo.get('ten_company_alpha', 'act_dead_to_replay_100');
      assert.equal(repoRec.status, 'SUCCEEDED');
    });

    it('rejects replay if action belongs to another tenant (TENANT_SCOPE_VIOLATION)', async () => {
      const repo = createInMemoryActionRecordsRepo();
      const manager = createDeadLetterManager({ actionRecordsRepo: repo, executor: { execute: async () => {} } });

      repo.put({
        action_id: 'act_other_tenant',
        tenant_id: 'ten_company_beta',
        conversation_id: 'cnv_beta',
        name: 'book_appointment',
        version: '1.0.0',
        input: {},
        status: 'DEAD_LETTERED',
        idempotency_key: 'idemp_beta',
        attempts: 1,
        requested_by: { kind: 'SYSTEM' },
        requested_at: '2026-10-02T10:00:00.000Z',
        receipt_ids: []
      });

      await assert.rejects(async () => {
        await manager.replay('ten_company_alpha', 'act_other_tenant');
      }, (err) => err instanceof OmniError && (err.code === ERROR_CODES.TENANT_SCOPE_VIOLATION || err.code === ERROR_CODES.NOT_FOUND));
    });

    it('rejects replay if action is not in DEAD_LETTERED or FAILED status unless forced', async () => {
      const repo = createInMemoryActionRecordsRepo();
      const manager = createDeadLetterManager({ actionRecordsRepo: repo, executor: { execute: async () => {} } });

      repo.put({
        action_id: 'act_already_succeeded',
        tenant_id: 'ten_company_alpha',
        conversation_id: 'cnv_alpha',
        name: 'book_appointment',
        version: '1.0.0',
        input: {},
        status: 'SUCCEEDED',
        idempotency_key: 'idemp_succ',
        attempts: 1,
        requested_by: { kind: 'SYSTEM' },
        requested_at: '2026-10-02T10:00:00.000Z',
        receipt_ids: []
      });

      await assert.rejects(async () => {
        await manager.replay('ten_company_alpha', 'act_already_succeeded');
      }, (err) => err instanceof OmniError && err.code === ERROR_CODES.VALIDATION_FAILED);
    });
  });

  describe('DLQ CLI Tool (scripts/dlq.js)', () => {
    it('parses flags correctly', () => {
      const args1 = parseArgs(['--list', '--tenant', 'ten_test_alpha', '--json']);
      assert.equal(args1.list, true);
      assert.equal(args1.tenantId, 'ten_test_alpha');
      assert.equal(args1.json, true);

      const args2 = parseArgs(['--replay', 'act_123', '--tenant', 'ten_test_beta']);
      assert.equal(args2.replayId, 'act_123');
      assert.equal(args2.tenantId, 'ten_test_beta');
    });

    it('returns error when tenant is missing or no command is supplied', async () => {
      const res1 = await runCli(['--list']);
      assert.equal(res1.exitCode, 1);
      assert.equal(res1.error, 'missing_tenant');

      const res2 = await runCli(['--tenant', 'ten_alpha']);
      assert.equal(res2.exitCode, 1);
      assert.equal(res2.error, 'missing_command');
    });

    it('successfully executes --list and --replay via CLI runner with injected repo', async () => {
      const repo = createInMemoryActionRecordsRepo();
      const registry = createActionRegistry();
      registry.register(baseValidDef, async () => ({ booking_id: 'bk_cli_ok', status: 'CONFIRMED' }));

      const executor = createActionExecutor({ registry, actionRecordsRepo: repo });
      const dlqManager = createDeadLetterManager({ executor, actionRecordsRepo: repo });

      repo.put({
        action_id: 'act_cli_dlq_01',
        tenant_id: 'ten_cli_tenant',
        conversation_id: 'cnv_cli_1',
        name: 'book_appointment',
        version: '1.0.0',
        input: { customer_id: 'cust_cli_user', slot_time: '2026-10-02T18:00:00Z' },
        status: 'DEAD_LETTERED',
        idempotency_key: 'idemp_cli_01',
        attempts: 2,
        requested_by: { kind: 'SYSTEM' },
        requested_at: '2026-10-02T12:00:00.000Z',
        receipt_ids: []
      });

      // Test CLI --list
      const listRes = await runCli(['--list', '--tenant', 'ten_cli_tenant', '--json'], {
        actionRecordsRepo: repo,
        dlqManager
      });
      assert.equal(listRes.exitCode, 0);
      assert.equal(listRes.output.length, 1);
      assert.equal(listRes.output[0].action_id, 'act_cli_dlq_01');

      // Test CLI --replay
      const replayRes = await runCli(['--replay', 'act_cli_dlq_01', '--tenant', 'ten_cli_tenant', '--json'], {
        actionRecordsRepo: repo,
        executor,
        dlqManager
      });
      assert.equal(replayRes.exitCode, 0);
      assert.equal(replayRes.output.ok, true);
      assert.equal(replayRes.output.status, 'SUCCEEDED');
    });
  });
});
