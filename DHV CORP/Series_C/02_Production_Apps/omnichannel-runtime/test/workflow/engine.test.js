'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const {
  createWorkflowEngine,
  MAX_LOOP_TRANSITIONS
} = require('../../src/workflow/engine');
const { OmniError, ERROR_CODES } = require('../../src/contracts/errors');
const { fixedClock } = require('../../src/contracts/clock');

test('Deterministic Workflow Step Engine (OMNI-FND-034)', async (suite) => {
  await suite.test('Module structure, exports, and zero process.env invariant', () => {
    const modPath = path.resolve(__dirname, '../../src/workflow/engine.js');
    const content = fs.readFileSync(modPath, 'utf8');
    assert.equal(
      content.match(/process\.env/g),
      null,
      'engine.js must contain zero process.env occurrences'
    );

    assert.equal(typeof createWorkflowEngine, 'function');
    assert.equal(MAX_LOOP_TRANSITIONS, 50);
  });

  await suite.test(
    'DoD: Pure deterministic decision - evaluates escalate_if FIRST before branches or fields',
    () => {
      const engine = createWorkflowEngine();

      const definition = {
        workflow_id: 'wf_intake',
        initial_step: 'step_one',
        steps: {
          step_one: {
            name: 'step_one',
            fields: [
              { name: 'caller_name', required: true }
            ],
            escalate_if: [
              {
                condition: { field: 'caller_hostile', equals: true },
                reason: 'HOSTILE_CALLER',
                target: 'crisis_supervisor'
              }
            ],
            branches: [
              { condition: { field: 'is_vip', equals: true }, next_step: 'vip_queue' }
            ],
            default_next: 'step_two'
          },
          vip_queue: { name: 'vip_queue', complete: true },
          step_two: { name: 'step_two', complete: true }
        }
      };

      // State has hostile caller flag = true, even though caller_name is missing
      const state = {
        current_step: 'step_one',
        fields: {
          caller_hostile: { value: true, confirmed: true }
        }
      };

      const result = engine.next(definition, state);

      assert.equal(result.complete, false);
      assert.ok(result.escalation);
      assert.equal(result.escalation.reason, 'HOSTILE_CALLER');
      assert.equal(result.escalation.target, 'crisis_supervisor');
      assert.equal(result.step.name, 'step_one');
      assert.deepEqual(result.missing_required, []);
    }
  );

  await suite.test(
    'DoD: Never skips a required confirm: true field that is unconfirmed',
    () => {
      const engine = createWorkflowEngine();

      const definition = {
        workflow_id: 'wf_claims',
        initial_step: 'verify_contact',
        steps: {
          verify_contact: {
            name: 'verify_contact',
            fields: [
              { name: 'phone', required: true, confirm: true },
              { name: 'email', required: false, confirm: true }
            ],
            default_next: 'record_incident'
          },
          record_incident: {
            name: 'record_incident',
            complete: true
          }
        }
      };

      // Case 1: Phone is present but NOT confirmed
      const unconfirmedState = {
        current_step: 'verify_contact',
        fields: {
          phone: { value: '+15551234567', confirmed: false }
        }
      };

      const res1 = engine.next(definition, unconfirmedState);
      assert.equal(res1.complete, false);
      assert.equal(res1.step.name, 'verify_contact', 'Must remain on verify_contact');
      assert.deepEqual(res1.missing_required, []);
      assert.deepEqual(res1.unconfirmed, ['phone']);

      // Case 2: Phone is missing entirely
      const missingState = {
        current_step: 'verify_contact',
        fields: {}
      };

      const res2 = engine.next(definition, missingState);
      assert.equal(res2.step.name, 'verify_contact');
      assert.deepEqual(res2.missing_required, ['phone']);

      // Case 3: Phone is present AND confirmed
      const confirmedState = {
        current_step: 'verify_contact',
        fields: {
          phone: { value: '+15551234567', confirmed: true }
        }
      };

      const res3 = engine.next(definition, confirmedState);
      assert.equal(res3.step.name, 'record_incident', 'Must advance to record_incident');
      assert.equal(res3.complete, true);
      assert.deepEqual(res3.unconfirmed, []);
      assert.deepEqual(res3.missing_required, []);
    }
  );

  await suite.test(
    'DoD: Evaluates branch conditions in exact order, falling back to default_next',
    () => {
      const engine = createWorkflowEngine();

      const definition = {
        workflow_id: 'wf_triage',
        initial_step: 'triage',
        steps: {
          triage: {
            name: 'triage',
            fields: [],
            branches: [
              { condition: { field: 'severity', equals: 'CRITICAL' }, next_step: 'immediate_dispatch' },
              { condition: { field: 'severity', equals: 'HIGH' }, next_step: 'priority_dispatch' },
              { condition: { field: 'severity', equals: 'MEDIUM' }, next_step: 'standard_dispatch' }
            ],
            default_next: 'low_dispatch'
          },
          immediate_dispatch: { name: 'immediate_dispatch', complete: true },
          priority_dispatch: { name: 'priority_dispatch', complete: true },
          standard_dispatch: { name: 'standard_dispatch', complete: true },
          low_dispatch: { name: 'low_dispatch', complete: true }
        }
      };

      // Branch 1 match
      const state1 = { current_step: 'triage', fields: { severity: { value: 'CRITICAL' } } };
      assert.equal(engine.next(definition, state1).step.name, 'immediate_dispatch');

      // Branch 2 match
      const state2 = { current_step: 'triage', fields: { severity: { value: 'HIGH' } } };
      assert.equal(engine.next(definition, state2).step.name, 'priority_dispatch');

      // Branch 3 match
      const state3 = { current_step: 'triage', fields: { severity: { value: 'MEDIUM' } } };
      assert.equal(engine.next(definition, state3).step.name, 'standard_dispatch');

      // Default next fallback
      const stateDefault = { current_step: 'triage', fields: { severity: { value: 'UNKNOWN' } } };
      assert.equal(engine.next(definition, stateDefault).step.name, 'low_dispatch');
    }
  );

  await suite.test(
    'DoD: Loop Guard throws VALIDATION_FAILED with details.reason === LOOP_GUARD on runaway cycles (> 50)',
    () => {
      const engine = createWorkflowEngine();

      // Infinite cycle: step_a -> step_b -> step_a with no inputs required
      const cyclicDef = {
        workflow_id: 'wf_infinite_loop',
        initial_step: 'step_a',
        steps: {
          step_a: {
            name: 'step_a',
            fields: [],
            default_next: 'step_b'
          },
          step_b: {
            name: 'step_b',
            fields: [],
            default_next: 'step_a'
          }
        }
      };

      const state = { current_step: 'step_a', fields: {} };

      assert.throws(
        () => engine.next(cyclicDef, state),
        (err) => {
          assert.ok(err instanceof OmniError, 'Must throw OmniError');
          assert.equal(err.code, ERROR_CODES.VALIDATION_FAILED);
          assert.equal(err.details.reason, 'LOOP_GUARD');
          assert.ok(err.details.transitions > 50);
          return true;
        }
      );
    }
  );

  await suite.test(
    'DoD: applyExtraction merges fields, tracks causation event, deterministically advances step, and persists',
    async () => {
      const persistedDocs = new Map();
      const mockStateStore = {
        async put(tenantId, doc) {
          persistedDocs.set(`${tenantId}:${doc.workflow_state_id}`, structuredClone(doc));
          return doc;
        },
        async get(tenantId, id) {
          const found = persistedDocs.get(`${tenantId}:${id}`);
          return found ? structuredClone(found) : null;
        }
      };

      const clock = fixedClock('2026-10-02T15:00:00.000Z');
      const engine = createWorkflowEngine({ stateStore: mockStateStore, clock });

      const definition = {
        workflow_id: 'wf_intake_01',
        initial_step: 'step_name',
        steps: {
          step_name: {
            name: 'step_name',
            fields: [{ name: 'caller_name', required: true }],
            default_next: 'step_phone'
          },
          step_phone: {
            name: 'step_phone',
            fields: [{ name: 'phone', required: true, confirm: true }],
            default_next: 'step_finish'
          },
          step_finish: {
            name: 'step_finish',
            complete: true
          }
        }
      };

      const tenantId = 'ten_apex';
      const initialState = {
        workflow_state_id: 'wfs_9001',
        current_step: 'step_name',
        status: 'IN_PROGRESS',
        fields: {}
      };

      // 1. Extract caller_name
      const stateAfterName = await engine.applyExtraction(
        tenantId,
        definition,
        initialState,
        { caller_name: 'Alex Johnson' },
        'evt_msg_101'
      );

      assert.equal(stateAfterName.fields.caller_name.value, 'Alex Johnson');
      assert.equal(stateAfterName.fields.caller_name.source_event_id, 'evt_msg_101');
      assert.equal(stateAfterName.current_step, 'step_phone', 'Must advance to step_phone');
      assert.equal(stateAfterName.status, 'IN_PROGRESS');

      // 2. Extract phone unconfirmed
      const stateAfterPhoneUnconfirmed = await engine.applyExtraction(
        tenantId,
        definition,
        stateAfterName,
        { phone: { value: '+15559876543', confirmed: false } },
        'evt_msg_102'
      );

      assert.equal(stateAfterPhoneUnconfirmed.current_step, 'step_phone', 'Must remain on step_phone until confirmed');
      assert.equal(stateAfterPhoneUnconfirmed.fields.phone.confirmed, false);

      // 3. Confirm phone
      const stateAfterPhoneConfirmed = await engine.applyExtraction(
        tenantId,
        definition,
        stateAfterPhoneUnconfirmed,
        { phone: { value: '+15559876543', confirmed: true } },
        'evt_confirm_103'
      );

      assert.equal(stateAfterPhoneConfirmed.current_step, 'step_finish');
      assert.equal(stateAfterPhoneConfirmed.status, 'COMPLETED');
      assert.ok(stateAfterPhoneConfirmed.completed_at);

      // Verify persistence in stateStore
      const stored = await mockStateStore.get(tenantId, 'wfs_9001');
      assert.ok(stored);
      assert.equal(stored.status, 'COMPLETED');
      assert.equal(stored.current_step, 'step_finish');
    }
  );

  await suite.test('Input validation checks', async () => {
    const engine = createWorkflowEngine();

    assert.throws(
      () => engine.next(null, {}),
      (err) => err instanceof OmniError && err.code === ERROR_CODES.VALIDATION_FAILED
    );

    assert.throws(
      () => engine.next({}, null),
      (err) => err instanceof OmniError && err.code === ERROR_CODES.VALIDATION_FAILED
    );

    await assert.rejects(
      () => engine.applyExtraction('', {}, {}, {}),
      (err) => err instanceof OmniError && err.code === ERROR_CODES.VALIDATION_FAILED
    );
  });
});
