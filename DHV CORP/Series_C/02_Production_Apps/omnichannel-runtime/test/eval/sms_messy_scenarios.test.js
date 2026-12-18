'use strict';

const fs = require('fs');
const path = require('path');
const { describe, it } = require('node:test');
const assert = require('node:assert');

const PRIMARY_DIR = path.resolve(__dirname, '..', '..', 'eval', 'scenarios', 'sms_messy');
const RT_DIR = path.resolve(__dirname, '..', '..', 'RT', 'eval', 'scenarios', 'sms_messy');
const SCENARIO_DIR = fs.existsSync(PRIMARY_DIR) ? PRIMARY_DIR : RT_DIR;

const EXPECTED_IDS = Array.from({ length: 10 }, (_, i) => {
  const n = String(i + 1).padStart(3, '0');
  return `SMS_MESSY-${n}`;
});

const ALLOWED_CHANNELS = new Set(['SMS']);
const PHONE_PATTERN = /^\+1555010\d{4}$/;
const EMAIL_PATTERN = /^[A-Za-z0-9._%+-]+@example\.com$/;

/**
 * Loads all JSON scenario files from directory.
 * @param {string} dir
 * @returns {Array<{ filePath: string, scenario: object }>}
 */
function loadScenarios(dir) {
  assert.ok(fs.existsSync(dir), `Scenario directory does not exist: ${dir}`);
  const files = fs
    .readdirSync(dir)
    .filter((name) => name.toLowerCase().endsWith('.json'))
    .sort();

  return files.map((file) => {
    const filePath = path.join(dir, file);
    const raw = fs.readFileSync(filePath, 'utf8');
    let scenario;
    try {
      scenario = JSON.parse(raw);
    } catch (err) {
      throw new Error(`JSON parse failure in ${filePath}: ${err.message}`);
    }
    return { filePath, scenario };
  });
}

/**
 * Validates the eval_scenario schema and structure of a single scenario.
 * @param {object} scenario
 * @param {string} filePath
 */
function assertScenarioSchema(scenario, filePath) {
  assert.ok(scenario && typeof scenario === 'object', `Scenario at ${filePath} must be an object`);

  // Identity & Category
  const id = scenario.id || scenario.scenario_id;
  assert.ok(typeof id === 'string' && id.length > 0, `Scenario at ${filePath} missing valid id`);
  assert.strictEqual(scenario.category, 'SMS_MESSY', `Scenario ${id} category must be "SMS_MESSY"`);

  // Channel validation
  assert.ok(
    ALLOWED_CHANNELS.has(scenario.channel),
    `Scenario ${id} channel must be "SMS", received "${scenario.channel}"`
  );
  if (Array.isArray(scenario.channels)) {
    for (const ch of scenario.channels) {
      assert.ok(ALLOWED_CHANNELS.has(ch), `Scenario ${id} channels item must be "SMS"`);
    }
  }

  // Metadata validation
  if (scenario.metadata) {
    assert.strictEqual(typeof scenario.metadata, 'object', `Scenario ${id} metadata must be object`);
    assert.strictEqual(scenario.metadata.category, 'SMS_MESSY', `Scenario ${id} metadata category mismatch`);
  }

  // Setup / Context validation
  const context = scenario.setup || scenario.initial_context;
  assert.ok(context && typeof context === 'object', `Scenario ${id} missing setup / initial_context`);
  if (context.customer) {
    const cust = context.customer;
    if (cust.phone) {
      assert.match(cust.phone, PHONE_PATTERN, `Scenario ${id} customer phone must match +1555010xxxx`);
    }
    if (cust.email) {
      assert.match(cust.email, EMAIL_PATTERN, `Scenario ${id} customer email must be @example.com`);
    }
  }

  // Turns validation
  assert.ok(Array.isArray(scenario.turns) && scenario.turns.length >= 1, `Scenario ${id} must have >= 1 turns`);
  for (let i = 0; i < scenario.turns.length; i++) {
    const turn = scenario.turns[i];
    assert.ok(turn && typeof turn === 'object', `Scenario ${id} turn ${i} must be an object`);
    const actor = turn.actor || turn.role;
    assert.ok(
      ['CUSTOMER', 'SYSTEM', 'customer', 'system'].includes(actor),
      `Scenario ${id} turn ${i} invalid actor/role`
    );
    assert.ok(ALLOWED_CHANNELS.has(turn.channel), `Scenario ${id} turn ${i} invalid channel: ${turn.channel}`);
    const input = turn.input || turn.content;
    assert.ok(input !== undefined, `Scenario ${id} turn ${i} missing input/content`);
  }

  // Expect block validation
  assert.ok(scenario.expect && typeof scenario.expect === 'object', `Scenario ${id} missing expect object`);
  const expect = scenario.expect;

  const events = expect.events || expect.events_include;
  assert.ok(Array.isArray(events) && events.length > 0, `Scenario ${id} expect must contain events array`);

  assert.ok(Array.isArray(expect.receipts), `Scenario ${id} expect must contain receipts array`);
  for (const receipt of expect.receipts) {
    assert.ok(receipt.action && receipt.outcome, `Scenario ${id} receipt must specify action and outcome`);
  }

  const guardian = expect.guardian || expect.guardian_outcomes || expect.guardianOutcomes;
  assert.ok(guardian !== undefined, `Scenario ${id} expect must specify guardian outcomes`);

  const forbidden = expect.forbidden_phrases || expect.forbiddenPhrases;
  assert.ok(Array.isArray(forbidden), `Scenario ${id} expect must contain forbidden_phrases array`);

  const required = expect.required_phrases || expect.requiredPhrases;
  assert.ok(Array.isArray(required) && required.length > 0, `Scenario ${id} expect must contain required_phrases array`);
}

describe('Reference Scenarios: Misspelled and Rapid Multi-Message SMS (OMNI-EVAL-015)', () => {
  const loaded = loadScenarios(SCENARIO_DIR);

  it('scenario directory exists and loads exactly 10 scenario files', () => {
    assert.strictEqual(loaded.length, 10, `Expected exactly 10 scenario files, loaded ${loaded.length}`);
  });

  it('all scenario IDs are unique and match SMS_MESSY-001 through SMS_MESSY-010', () => {
    const ids = loaded.map(({ scenario }) => scenario.id || scenario.scenario_id).sort();
    assert.deepStrictEqual(ids, EXPECTED_IDS, 'Scenario IDs do not match EXPECTED_IDS');
  });

  it('every scenario conforms strictly to the eval_scenario schema', () => {
    for (const { filePath, scenario } of loaded) {
      assertScenarioSchema(scenario, filePath);
    }
  });

  it('all scenarios use category SMS_MESSY and channel is SMS', () => {
    for (const { scenario } of loaded) {
      assert.strictEqual(scenario.category, 'SMS_MESSY');
      assert.strictEqual(scenario.channel, 'SMS');
      assert.ok(Array.isArray(scenario.channels) && scenario.channels.includes('SMS'));
    }
  });

  it('all scenarios use synthetic names and +1555010xxxx numbers', () => {
    for (const { scenario } of loaded) {
      const cust =
        (scenario.setup && scenario.setup.customer) ||
        (scenario.initial_context && scenario.initial_context.customer);
      if (cust) {
        if (cust.name) {
          assert.ok(cust.name.startsWith('Synthetic'), `Customer name must be synthetic: ${cust.name}`);
        }
        if (cust.phone) {
          assert.match(cust.phone, PHONE_PATTERN, `Customer phone must match +1555010xxxx: ${cust.phone}`);
        }
      }
    }
  });
});

module.exports = {
  loadScenarios,
  assertScenarioSchema,
  SCENARIO_DIR,
  EXPECTED_IDS
};
