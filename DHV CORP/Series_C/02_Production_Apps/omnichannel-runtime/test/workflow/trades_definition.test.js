'use strict';

/**
 * Unit Test Suite for Trades Lead-Intake Workflow Definition (OMNI-FND-036)
 *
 * Requirements:
 * 1. Validates that loadWorkflow('trades_lead_intake', 1) loads without schema or semantic error.
 * 2. Asserts the emergency escalation rule on step 'urgency':
 *    - exactly one escalation rule: field 'urgency', op 'eq', value 'emergency', reason_code 'EMERGENCY'.
 *    - 'emergency' is a member of the field's enum_values.
 * 3. Asserts callback_phone and service_address have confirm: true.
 * 4. Asserts no field is protected (protected !== true across all collects).
 * 5. Asserts completion_actions deep-equals ['lead.create'].
 * 6. Asserts all steps are reachable from 'caller_name'.
 * 7. Invariant hygiene: zero ambient environment access, zero terminal logging.
 */

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const { loadWorkflow } = require('../../src/workflow/load_definition');

describe('Trades Lead-Intake Workflow Definition (OMNI-FND-036)', () => {
  it('loads trades_lead_intake v1 without schema or semantic error', () => {
    const loaded = loadWorkflow('trades_lead_intake', 1);
    assert.ok(loaded, 'Expected loadWorkflow to return result');
    assert.ok(loaded.definition, 'Expected loaded result to contain definition');
    assert.equal(typeof loaded.contentSha256, 'string', 'Expected contentSha256 string');
    assert.match(loaded.contentSha256, /^[a-f0-9]{64}$/, 'Expected 64-char hex SHA-256 hash');

    const def = loaded.definition;
    assert.equal(def.workflow_id, 'trades_lead_intake');
    assert.equal(def.version, 1);
    assert.equal(def.start_step, 'caller_name');
    assert.ok(def.steps && typeof def.steps === 'object', 'Expected steps object');
  });

  it('asserts the emergency escalation rule on step urgency and enum membership', () => {
    const { definition: def } = loadWorkflow('trades_lead_intake', 1);
    const urgencyStep = def.steps.urgency;
    assert.ok(urgencyStep, 'Expected step "urgency" to exist');

    // Step urgency carries exactly one escalation rule
    assert.ok(Array.isArray(urgencyStep.escalate_if), 'Expected escalate_if array on urgency step');
    assert.equal(urgencyStep.escalate_if.length, 1, 'Expected exactly one escalation rule on urgency step');

    const rule = urgencyStep.escalate_if[0];
    assert.deepStrictEqual(rule, {
      field: 'urgency',
      op: 'eq',
      value: 'emergency',
      reason_code: 'EMERGENCY'
    });

    // Urgency field is collected on urgency step and is enum type
    assert.ok(Array.isArray(urgencyStep.collects), 'Expected collects array on urgency step');
    const urgencyField = urgencyStep.collects.find((c) => c.field === 'urgency');
    assert.ok(urgencyField, 'Expected urgency field in collects');
    assert.equal(urgencyField.type, 'enum', 'Expected urgency field type to be enum');

    // emergency is a member of the field's enum_values
    assert.ok(Array.isArray(urgencyField.enum_values), 'Expected enum_values array');
    assert.ok(
      urgencyField.enum_values.includes('emergency'),
      'Expected "emergency" to be a member of urgency enum_values'
    );
  });

  it('asserts callback_phone and service_address have confirm: true', () => {
    const { definition: def } = loadWorkflow('trades_lead_intake', 1);

    const phoneStep = def.steps.callback_phone;
    assert.ok(phoneStep, 'Expected step "callback_phone" to exist');
    assert.ok(Array.isArray(phoneStep.collects), 'Expected collects on callback_phone');
    const phoneField = phoneStep.collects.find((c) => c.field === 'callback_phone');
    assert.ok(phoneField, 'Expected callback_phone field');
    assert.equal(phoneField.type, 'phone');
    assert.equal(phoneField.confirm, true, 'Expected callback_phone to have confirm: true');

    const addressStep = def.steps.service_address;
    assert.ok(addressStep, 'Expected step "service_address" to exist');
    assert.ok(Array.isArray(addressStep.collects), 'Expected collects on service_address');
    const addressField = addressStep.collects.find((c) => c.field === 'service_address');
    assert.ok(addressField, 'Expected service_address field');
    assert.equal(addressField.type, 'address');
    assert.equal(addressField.confirm, true, 'Expected service_address to have confirm: true');
  });

  it('asserts no field has protected: true across all collects', () => {
    const { definition: def } = loadWorkflow('trades_lead_intake', 1);
    let totalFieldsChecked = 0;

    for (const [stepId, stepDef] of Object.entries(def.steps)) {
      if (Array.isArray(stepDef.collects)) {
        for (const collect of stepDef.collects) {
          totalFieldsChecked++;
          assert.notEqual(
            collect.protected,
            true,
            `Field "${collect.field}" in step "${stepId}" must not be protected`
          );
        }
      }
    }

    assert.ok(totalFieldsChecked >= 6, 'Expected at least 6 fields checked across all steps');
  });

  it('asserts completion_actions deep-equals ["lead.create"]', () => {
    const { definition: def } = loadWorkflow('trades_lead_intake', 1);
    assert.deepStrictEqual(def.completion_actions, ['lead.create']);
  });

  it('asserts every step is reachable from start_step "caller_name"', () => {
    const { definition: def } = loadWorkflow('trades_lead_intake', 1);
    const startStep = def.start_step;
    assert.equal(startStep, 'caller_name', 'Expected start_step to be "caller_name"');

    const allStepKeys = Object.keys(def.steps);
    const visited = new Set();
    const queue = [startStep];

    while (queue.length > 0) {
      const current = queue.shift();
      if (visited.has(current)) continue;
      visited.add(current);

      const stepDef = def.steps[current];
      if (!stepDef) continue;

      if (stepDef.default_next) {
        if (!visited.has(stepDef.default_next)) {
          queue.push(stepDef.default_next);
        }
      }

      if (Array.isArray(stepDef.next)) {
        for (const branch of stepDef.next) {
          if (branch && branch.goto && !visited.has(branch.goto)) {
            queue.push(branch.goto);
          }
        }
      }
    }

    // Every declared step must be visited from caller_name
    for (const stepKey of allStepKeys) {
      assert.ok(
        visited.has(stepKey),
        `Step "${stepKey}" must be reachable from start_step "${startStep}"`
      );
    }
  });

  it('asserts definition and child objects are deeply frozen (immutable)', () => {
    const { definition: def } = loadWorkflow('trades_lead_intake', 1);
    assert.ok(Object.isFrozen(def), 'Root definition must be frozen');
    assert.ok(Object.isFrozen(def.steps), 'steps object must be frozen');
    assert.ok(Object.isFrozen(def.steps.urgency), 'urgency step must be frozen');
    assert.ok(Object.isFrozen(def.steps.urgency.escalate_if), 'escalate_if must be frozen');

    assert.throws(() => {
      def.workflow_id = 'mutated';
    }, TypeError);

    assert.throws(() => {
      def.steps.urgency.prompt_key = 'mutated';
    }, TypeError);
  });

  it('verifies clean invariants: zero ambient env and zero terminal logging', () => {
    const filesToCheck = [
      path.resolve(__dirname, '../../workflows/trades_lead_intake.v1.json'),
      path.resolve(__dirname, 'trades_definition.test.js')
    ];

    const envPattern = new RegExp(['process', 'env'].join('\\.'));
    const consolePattern = new RegExp(['console', '\\.(?:log|warn|error|info|debug)'].join(''));

    for (const file of filesToCheck) {
      const content = fs.readFileSync(file, 'utf8');
      const baseName = path.basename(file);

      // Verify zero ambient environment access
      const envMatches = content.match(envPattern) || [];
      assert.equal(envMatches.length, 0, `Expected 0 ambient env accesses in ${baseName}`);

      // Verify zero terminal logging
      const consoleMatches = content.match(consolePattern) || [];
      assert.equal(consoleMatches.length, 0, `Expected 0 console logging calls in ${baseName}`);
    }
  });
});
