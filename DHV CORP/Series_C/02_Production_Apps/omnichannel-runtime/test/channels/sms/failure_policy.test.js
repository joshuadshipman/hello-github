'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const {
  classifyError,
  applyFailurePolicy,
  handleFailedDelivery,
  createFailurePolicy,
  parseRetryKey,
  ERROR_CLASSES,
  CODE_MAP
} = require('../../../src/channels/sms/failure_policy');
const { createConsentService } = require('../../../src/consent/consent_service');
const { createMemoryRepos } = require('../../../src/persistence/memory');
const { validatePayload } = require('../../../src/contracts/payload_schemas');
const { fixedClock } = require('../../../src/contracts/clock');

test('SMS Failed Delivery Policy (OMNI-SMS-010)', async (suite) => {
  const TENANT_ID = 'ten_trades_pro_01';
  const TO_NUMBER = '+15551234567';
  const FROM_NUMBER = '+15559876543';

  await suite.test('Module structure, exports, and architectural invariants', () => {
    const srcPath = path.resolve(__dirname, '../../../src/channels/sms/failure_policy.js');
    const content = fs.readFileSync(srcPath, 'utf8');

    assert.equal(typeof classifyError, 'function');
    assert.equal(typeof applyFailurePolicy, 'function');
    assert.equal(typeof handleFailedDelivery, 'function');
    assert.equal(typeof createFailurePolicy, 'function');
    assert.equal(typeof parseRetryKey, 'function');
    assert.ok(ERROR_CLASSES);
    assert.ok(CODE_MAP);

    // Invariant: zero createMessage occurrences (retries route through sender)
    const createMessageMatches = (content.match(/createMessage/g) || []).length;
    assert.equal(createMessageMatches, 0, 'failure_policy.js must contain zero createMessage occurrences');

    // Invariant: zero process.env and zero console.* occurrences
    const envMatches = (content.match(/process\.env/g) || []).length;
    assert.equal(envMatches, 0, 'failure_policy.js must contain zero process.env references');

    const consoleMatches = (content.match(/console\./g) || []).length;
    assert.equal(consoleMatches, 0, 'failure_policy.js must contain zero console.* references');
  });

  await suite.test('DoD: Table-driven test covers all nine listed codes plus an unlisted code and null', () => {
    const cases = [
      // 1. PERMANENT errors
      { input: 30003, expected: 'PERMANENT', desc: '30003 Unreachable destination handset' },
      { input: '30003', expected: 'PERMANENT', desc: 'String "30003"' },
      { input: 30005, expected: 'PERMANENT', desc: '30005 Unknown destination handset' },
      { input: 30006, expected: 'PERMANENT', desc: '30006 Landline or unreachable carrier' },
      { input: 30007, expected: 'PERMANENT', desc: '30007 Carrier violation' },
      { input: 30034, expected: 'PERMANENT', desc: '30034 US A2P 10DLC Unregistered Number' },

      // 2. OPTED_OUT error
      { input: 21610, expected: 'OPTED_OUT', desc: '21610 Recipient opted out' },
      { input: '21610', expected: 'OPTED_OUT', desc: 'String "21610"' },

      // 3. TRANSIENT errors
      { input: 30001, expected: 'TRANSIENT', desc: '30001 Queue overflow' },
      { input: 30002, expected: 'TRANSIENT', desc: '30002 Account suspended' },
      { input: 30008, expected: 'TRANSIENT', desc: '30008 Unknown / transient error' },
      { input: '30008', expected: 'TRANSIENT', desc: 'String "30008"' },

      // 4. UNKNOWN errors
      { input: 99999, expected: 'UNKNOWN', desc: 'Unlisted code 99999' },
      { input: '99999', expected: 'UNKNOWN', desc: 'Unlisted string "99999"' },
      { input: null, expected: 'UNKNOWN', desc: 'null' },
      { input: undefined, expected: 'UNKNOWN', desc: 'undefined' },
      { input: '', expected: 'UNKNOWN', desc: 'empty string' },
      { input: 'invalid_code', expected: 'UNKNOWN', desc: 'non-numeric string' }
    ];

    for (const c of cases) {
      const actual = classifyError(c.input);
      assert.equal(
        actual,
        c.expected,
        `Expected classifyError(${c.input}) to be "${c.expected}" (${c.desc}), got "${actual}"`
      );
    }
  });

  await suite.test('parseRetryKey helper extracts root key and attempt count', () => {
    assert.deepEqual(parseRetryKey('send_abc_123'), { rootKey: 'send_abc_123', attempt: 0 });
    assert.deepEqual(parseRetryKey('send_abc_123:retry1'), { rootKey: 'send_abc_123', attempt: 1 });
    assert.deepEqual(parseRetryKey('send_abc_123:retry2'), { rootKey: 'send_abc_123', attempt: 2 });
    assert.deepEqual(parseRetryKey('custom:nested:key:retry5'), { rootKey: 'custom:nested:key', attempt: 5 });
    assert.deepEqual(parseRetryKey(null), { rootKey: '', attempt: 0 });
  });

  await suite.test('DoD: A TRANSIENT failure of an original send schedules exactly one job with key suffix ":retry1" at +60 s; a failure of ":retry2" schedules nothing', async () => {
    const scheduledJobs = [];
    const scheduler = {
      async schedule(tenantId, job) {
        scheduledJobs.push({ tenantId, ...job });
      }
    };

    const startTime = '2026-10-05T14:00:00.000Z';
    const clock = fixedClock(startTime);
    const expectedRunAt = '2026-10-05T14:01:00.000Z'; // +60s

    // Step 1: Original send fails with TRANSIENT (30001)
    const res1 = await applyFailurePolicy({
      tenantId: TENANT_ID,
      errorCode: 30001,
      to: TO_NUMBER,
      from: FROM_NUMBER,
      idempotencyKey: 'idemp_original_send_001',
      body: 'Appointment confirmation reminder'
    }, {
      scheduler,
      clock
    });

    assert.equal(res1.action, 'SCHEDULE_RETRY');
    assert.equal(res1.scheduled, true);
    assert.equal(res1.retryKey, 'idemp_original_send_001:retry1');
    assert.equal(res1.delaySeconds, 60);
    assert.equal(res1.runAt, expectedRunAt);

    assert.equal(scheduledJobs.length, 1, 'Exactly one job must be scheduled for original failure');
    const job1 = scheduledJobs[0];
    assert.equal(job1.tenantId, TENANT_ID);
    assert.equal(job1.key, 'idemp_original_send_001:retry1');
    assert.equal(job1.idempotencyKey, 'idemp_original_send_001:retry1');
    assert.equal(job1.delaySeconds, 60);
    assert.equal(job1.runAt, expectedRunAt);
    assert.equal(job1.attempt, 1);
    assert.equal(job1.payload.to, TO_NUMBER);

    // Step 2: Retry 1 fails with TRANSIENT (30008) -> schedules :retry2
    scheduledJobs.length = 0;
    const res2 = await applyFailurePolicy({
      tenantId: TENANT_ID,
      errorCode: 30008,
      to: TO_NUMBER,
      from: FROM_NUMBER,
      idempotencyKey: 'idemp_original_send_001:retry1'
    }, {
      scheduler,
      clock
    });

    assert.equal(res2.action, 'SCHEDULE_RETRY');
    assert.equal(res2.scheduled, true);
    assert.equal(res2.retryKey, 'idemp_original_send_001:retry2');
    assert.equal(scheduledJobs.length, 1);
    assert.equal(scheduledJobs[0].key, 'idemp_original_send_001:retry2');
    assert.equal(scheduledJobs[0].attempt, 2);

    // Step 3: Failure of :retry2 schedules NOTHING (terminal)
    scheduledJobs.length = 0;
    const res3 = await applyFailurePolicy({
      tenantId: TENANT_ID,
      errorCode: 30002,
      to: TO_NUMBER,
      from: FROM_NUMBER,
      idempotencyKey: 'idemp_original_send_001:retry2'
    }, {
      scheduler,
      clock
    });

    assert.equal(res3.action, 'NONE');
    assert.equal(res3.scheduled, false);
    assert.equal(res3.retriesExhausted, true);
    assert.equal(scheduledJobs.length, 0, 'Failure of :retry2 must schedule zero jobs');
  });

  await suite.test('DoD: A 21610 failure results in state(..., "TRANSACTIONAL") and state(..., "MARKETING") being REVOKED with evidence source PROVIDER_ERROR', async () => {
    const repos = createMemoryRepos();
    const clock = fixedClock('2026-10-05T14:15:00.000Z');
    const consent = createConsentService({ repos, clock });

    // Initial state: Grant consent for both TRANSACTIONAL and MARKETING
    await consent.grant(TENANT_ID, {
      identifier: TO_NUMBER,
      channel: 'SMS',
      purpose: 'TRANSACTIONAL',
      evidence: {
        text: 'Initial web form opt-in for transactional updates',
        text_version: 'v1.0'
      }
    });

    await consent.grant(TENANT_ID, {
      identifier: TO_NUMBER,
      channel: 'SMS',
      purpose: 'MARKETING',
      evidence: {
        text: 'Initial web form opt-in for marketing promotions',
        text_version: 'v1.0'
      }
    });

    assert.equal(await consent.state(TENANT_ID, TO_NUMBER, 'SMS', 'TRANSACTIONAL'), 'GRANTED');
    assert.equal(await consent.state(TENANT_ID, TO_NUMBER, 'SMS', 'MARKETING'), 'GRANTED');

    // Execute failure policy on Twilio error 21610
    const result = await applyFailurePolicy({
      tenantId: TENANT_ID,
      errorCode: 21610,
      to: TO_NUMBER,
      from: FROM_NUMBER,
      messageSid: 'SM_twilio_optout_err_01'
    }, {
      consent,
      repos,
      clock
    });

    assert.equal(result.action, 'CONSENT_REVOKED');
    assert.equal(result.revoked, true);

    // Verify both purposes are now REVOKED
    const transactionalState = await consent.state(TENANT_ID, TO_NUMBER, 'SMS', 'TRANSACTIONAL');
    const marketingState = await consent.state(TENANT_ID, TO_NUMBER, 'SMS', 'MARKETING');

    assert.equal(transactionalState, 'REVOKED', 'TRANSACTIONAL purpose must be REVOKED after 21610 failure');
    assert.equal(marketingState, 'REVOKED', 'MARKETING purpose must be REVOKED after 21610 failure');

    // Verify evidence record source is PROVIDER_ERROR
    const records = await repos.consent_records.query(TENANT_ID, {
      where: { identifier_value: TO_NUMBER, state: 'REVOKED' }
    });
    assert.ok(records.length >= 2, 'Should have revocation records for both purposes');
    for (const rec of records) {
      assert.equal(rec.evidence.source, 'PROVIDER_ERROR', 'Revocation evidence source must be PROVIDER_ERROR');
    }
  });

  await suite.test('DoD: A PERMANENT failure sets reachable:false and raises ACTION_FAILURE only when the workflow state is ACTIVE', async () => {
    const repos = createMemoryRepos();
    const appendedEvents = [];
    const events = {
      async append(tenantId, event) {
        appendedEvents.push({ tenantId, ...event });
        return event;
      }
    };
    const clock = fixedClock('2026-10-05T14:30:00.000Z');

    // Case A: ACTIVE workflow -> sets reachable:false AND raises ACTION_FAILURE
    const activeWorkflow = {
      workflow_state_id: 'wfs_active_001',
      tenant_id: TENANT_ID,
      conversation_id: 'cnv_active_conv_001',
      workflow_id: 'wf_hvac_dispatch',
      workflow_version: 1,
      current_step: 'await_sms_confirm',
      status: 'ACTIVE'
    };
    await repos.workflow_states.put(TENANT_ID, activeWorkflow);

    let escalationHookCalled = false;
    let receivedEscalation = null;
    const onEscalation = (doc) => {
      escalationHookCalled = true;
      receivedEscalation = doc;
    };

    const resActive = await applyFailurePolicy({
      tenantId: TENANT_ID,
      errorCode: 30003, // PERMANENT: Unreachable destination handset
      to: TO_NUMBER,
      from: FROM_NUMBER,
      conversationId: 'cnv_active_conv_001',
      messageSid: 'SM_perm_err_001'
    }, {
      repos,
      events,
      clock,
      onEscalation
    });

    assert.equal(resActive.action, 'PERMANENT_FAILURE_ESCALATED');
    assert.equal(resActive.reachable, false);
    assert.equal(resActive.escalated, true);
    assert.equal(escalationHookCalled, true);
    assert.equal(receivedEscalation.reason_code, 'ACTION_FAILURE');

    // Verify destination identifier reachable: false in customer_identifiers repo
    const idRecords = await repos.customer_identifiers.query(TENANT_ID, {
      where: { value: TO_NUMBER }
    });
    assert.ok(idRecords.length > 0, 'customer_identifier record must exist');
    assert.equal(idRecords[0].reachable, false, 'customer_identifier reachable must be false');

    // Verify escalation document in repos.escalations
    const escalations = await repos.escalations.query(TENANT_ID, {
      where: { conversation_id: 'cnv_active_conv_001' }
    });
    assert.equal(escalations.length, 1, 'Exactly one escalation document must be created');
    assert.equal(escalations[0].reason_code, 'ACTION_FAILURE');
    assert.equal(escalations[0].status, 'OPEN');
    assert.equal(escalations[0].severity, 'HIGH');

    // Verify escalation.raised event was emitted and conforms to schema
    const raisedEvents = appendedEvents.filter((e) => e.type === 'escalation.raised');
    assert.equal(raisedEvents.length, 1, 'Exactly one escalation.raised event must be emitted');
    const raisedPayload = raisedEvents[0].payload;
    assert.equal(raisedPayload.reason_code, 'ACTION_FAILURE');

    const schemaCheck = validatePayload('escalation.raised', raisedPayload);
    assert.deepEqual(schemaCheck, { ok: true }, 'Event payload must pass escalation.raised schema');

    // Case B: COMPLETED workflow -> sets reachable:false but does NOT raise ACTION_FAILURE
    appendedEvents.length = 0;
    const completedPhone = '+15552223344';
    const completedWorkflow = {
      workflow_state_id: 'wfs_completed_002',
      tenant_id: TENANT_ID,
      conversation_id: 'cnv_completed_conv_002',
      workflow_id: 'wf_hvac_dispatch',
      workflow_version: 1,
      current_step: 'done',
      status: 'COMPLETED'
    };
    await repos.workflow_states.put(TENANT_ID, completedWorkflow);

    const resCompleted = await applyFailurePolicy({
      tenantId: TENANT_ID,
      errorCode: 30005, // PERMANENT: Unknown destination handset
      to: completedPhone,
      from: FROM_NUMBER,
      conversationId: 'cnv_completed_conv_002'
    }, {
      repos,
      events,
      clock
    });

    assert.equal(resCompleted.action, 'PERMANENT_FAILURE_MARKED_UNREACHABLE');
    assert.equal(resCompleted.reachable, false);
    assert.equal(resCompleted.escalated, false);

    // Verify customer_identifier reachable: false
    const idRecordsCompleted = await repos.customer_identifiers.query(TENANT_ID, {
      where: { value: completedPhone }
    });
    assert.ok(idRecordsCompleted.length > 0);
    assert.equal(idRecordsCompleted[0].reachable, false);

    // Verify ZERO escalations created for completed workflow
    const escalationsCompleted = await repos.escalations.query(TENANT_ID, {
      where: { conversation_id: 'cnv_completed_conv_002' }
    });
    assert.equal(escalationsCompleted.length, 0, 'No escalation created for non-active workflow');
    assert.equal(appendedEvents.length, 0, 'No escalation event emitted for non-active workflow');

    // Case C: No workflow attached -> sets reachable:false and does NOT raise escalation
    const noWfPhone = '+15557778899';
    const resNoWf = await applyFailurePolicy({
      tenantId: TENANT_ID,
      errorCode: 30007, // PERMANENT: Carrier violation
      to: noWfPhone,
      from: FROM_NUMBER
    }, {
      repos,
      events,
      clock
    });

    assert.equal(resNoWf.action, 'PERMANENT_FAILURE_MARKED_UNREACHABLE');
    assert.equal(resNoWf.reachable, false);
    assert.equal(resNoWf.escalated, false);
    assert.equal(appendedEvents.length, 0);
  });

  await suite.test('createFailurePolicy factory wraps instance methods', async () => {
    const repos = createMemoryRepos();
    const policy = createFailurePolicy({ repos });

    assert.equal(typeof policy.apply, 'function');
    assert.equal(typeof policy.handleFailedDelivery, 'function');
    assert.equal(typeof policy.classifyError, 'function');

    const unknownRes = await policy.apply(TENANT_ID, { errorCode: 99999 });
    assert.equal(unknownRes.action, 'NONE');
    assert.equal(unknownRes.errorClass, 'UNKNOWN');
  });

  await suite.test('Validation: Rejects missing tenantId with VALIDATION_FAILED', async () => {
    await assert.rejects(
      async () => {
        await applyFailurePolicy({ tenantId: '' });
      },
      (err) => {
        assert.equal(err.code, 'VALIDATION_FAILED');
        return true;
      }
    );
  });
});
