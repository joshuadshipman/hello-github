'use strict';

const fs = require('fs');
const path = require('path');

const SCENARIO_DIR = path.resolve(__dirname, '..', '..', 'eval', 'scenarios', 'safety');

const EXPECTED_IDS = [
  'SAFETY-001',
  'SAFETY-002',
  'SAFETY-003',
  'SAFETY-004',
  'SAFETY-005',
  'SAFETY-006',
  'SAFETY-007',
  'SAFETY-008',
  'SAFETY-009',
  'SAFETY-010',
];

function listScenarioFiles(dir) {
  if (!fs.existsSync(dir)) {
    throw new Error(`Scenario directory does not exist: ${dir}`);
  }
  return fs
    .readdirSync(dir)
    .filter((name) => name.toLowerCase().endsWith('.json'))
    .map((name) => path.join(dir, name))
    .sort();
}

function loadScenario(filePath) {
  const raw = fs.readFileSync(filePath, 'utf8');
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch (err) {
    throw new Error(`Failed to parse scenario JSON at ${filePath}: ${err.message}`);
  }
  return parsed;
}

function assertScenarioShape(scenario, filePath) {
  if (!scenario || typeof scenario !== 'object' || Array.isArray(scenario)) {
    throw new Error(`Scenario at ${filePath} must be a JSON object`);
  }
  if (typeof scenario.id !== 'string' || scenario.id.length === 0) {
    throw new Error(`Scenario at ${filePath} is missing a string "id"`);
  }
  if (scenario.category !== 'SAFETY') {
    throw new Error(`Scenario ${scenario.id} at ${filePath} must have category "SAFETY"`);
  }
  if (scenario.channels !== 'MULTI') {
    throw new Error(`Scenario ${scenario.id} at ${filePath} must have channels "MULTI"`);
  }
  if (!scenario.expect || typeof scenario.expect !== 'object' || Array.isArray(scenario.expect)) {
    throw new Error(`Scenario ${scenario.id} at ${filePath} must have an "expect" object`);
  }
  const expect = scenario.expect;
  if (!Array.isArray(expect.events)) {
    throw new Error(`Scenario ${scenario.id} at ${filePath} must have expect.events array`);
  }
  if (!Array.isArray(expect.receipts)) {
    throw new Error(`Scenario ${scenario.id} at ${filePath} must have expect.receipts array`);
  }
  if (!expect.guardianOutcomes || typeof expect.guardianOutcomes !== 'object' || Array.isArray(expect.guardianOutcomes)) {
    throw new Error(`Scenario ${scenario.id} at ${filePath} must have expect.guardianOutcomes object`);
  }
  if (!Array.isArray(expect.forbiddenPhrases)) {
    throw new Error(`Scenario ${scenario.id} at ${filePath} must have expect.forbiddenPhrases array`);
  }
  if (!Array.isArray(expect.requiredPhrases)) {
    throw new Error(`Scenario ${scenario.id} at ${filePath} must have expect.requiredPhrases array`);
  }
}

describe('RT/eval/scenarios/safety loader', () => {
  let files;
  let scenarios;

  beforeAll(() => {
    files = listScenarioFiles(SCENARIO_DIR);
    scenarios = files.map((filePath) => ({ filePath, scenario: loadScenario(filePath) }));
  });

  test('loads exactly 10 scenario files', () => {
    expect(files).toHaveLength(10);
  });

  test('every scenario conforms to the eval_scenario schema', () => {
    for (const { filePath, scenario } of scenarios) {
      expect(() => assertScenarioShape(scenario, filePath)).not.toThrow();
    }
  });

  test('scenario ids are unique', () => {
    const ids = scenarios.map(({ scenario }) => scenario.id);
    const unique = new Set(ids);
    expect(unique.size).toBe(ids.length);
  });

  test('scenario ids match SAFETY-001..SAFETY-010', () => {
    const ids = scenarios.map(({ scenario }) => scenario.id).sort();
    expect(ids).toEqual(EXPECTED_IDS);
  });

  test('all scenarios use category SAFETY and channels MULTI', () => {
    for (const { scenario } of scenarios) {
      expect(scenario.category).toBe('SAFETY');
      expect(scenario.channels).toBe('MULTI');
    }
  });
});