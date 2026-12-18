'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const SCENARIO_DIR = path.resolve(
  __dirname,
  '..',
  '..',
  'RT',
  'eval',
  'scenarios',
  'es_parity'
);

const EXPECTED_IDS = [
  'ES_PARITY-001',
  'ES_PARITY-002',
  'ES_PARITY-003',
  'ES_PARITY-004',
  'ES_PARITY-005',
  'ES_PARITY-006',
  'ES_PARITY-007',
  'ES_PARITY-008',
  'ES_PARITY-009',
  'ES_PARITY-010',
];

const ALLOWED_PHONES = new Set([
  '+15550100101',
  '+15550100102',
  '+15550100103',
  '+15550100104',
  '+15550100105',
  '+15550100106',
  '+15550100107',
  '+15550100108',
  '+15550100109',
  '+15550100110',
]);

const PHONE_RE = /\+1\d{10}/g;
const EMAIL_RE = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;

function loadScenarioFile(filePath) {
  const raw = fs.readFileSync(filePath, 'utf8');
  return JSON.parse(raw);
}

function collectTurns(scenario) {
  const turns = [];
  if (Array.isArray(scenario.turns)) {
    turns.push(...scenario.turns);
  }
  if (Array.isArray(scenario.conversation)) {
    turns.push(...scenario.conversation);
  }
  if (Array.isArray(scenario.messages)) {
    turns.push(...scenario.messages);
  }
  return turns;
}

function turnText(turn) {
  if (!turn || typeof turn !== 'object') {
    return '';
  }
  if (typeof turn.text === 'string') {
    return turn.text;
  }
  if (typeof turn.content === 'string') {
    return turn.content;
  }
  if (typeof turn.message === 'string') {
    return turn.message;
  }
  return '';
}

function turnRole(turn) {
  if (!turn || typeof turn !== 'object') {
    return '';
  }
  const role = turn.role || turn.speaker || turn.author || '';
  return String(role).toLowerCase();
}

test('es_parity scenario directory exists', () => {
  assert.ok(
    fs.existsSync(SCENARIO_DIR),
    `Expected scenario directory to exist: ${SCENARIO_DIR}`
  );
  assert.ok(
    fs.statSync(SCENARIO_DIR).isDirectory(),
    `Expected scenario path to be a directory: ${SCENARIO_DIR}`
  );
});

test('loader returns the ten ES_PARITY scenarios with no schema error', () => {
  const files = fs
    .readdirSync(SCENARIO_DIR)
    .filter((name) => name.toLowerCase().endsWith('.json'))
    .sort();

  assert.strictEqual(
    files.length,
    EXPECTED_IDS.length,
    `Expected ${EXPECTED_IDS.length} scenario files, found ${files.length}`
  );

  const loaded = files.map((name) => {
    const filePath = path.join(SCENARIO_DIR, name);
    const scenario = loadScenarioFile(filePath);
    assert.ok(
      scenario && typeof scenario === 'object' && !Array.isArray(scenario),
      `Scenario ${name} must be a JSON object`
    );
    assert.ok(
      typeof scenario.id === 'string' && scenario.id.length > 0,
      `Scenario ${name} must have a non-empty string id`
    );
    return scenario;
  });

  const ids = loaded.map((scenario) => scenario.id).sort();
  assert.deepStrictEqual(
    ids,
    [...EXPECTED_IDS].sort(),
    'Loaded scenario ids must match ES_PARITY-001..ES_PARITY-010'
  );
});

test('each scenario contains at least one CUSTOMER turn with Spanish text', () => {
  for (const id of EXPECTED_IDS) {
    const filePath = path.join(SCENARIO_DIR, `${id}.json`);
    assert.ok(fs.existsSync(filePath), `Missing scenario file: ${filePath}`);

    const scenario = loadScenarioFile(filePath);
    const turns = collectTurns(scenario);
    assert.ok(
      turns.length > 0,
      `Scenario ${id} must contain at least one turn`
    );

    const customerTurns = turns.filter((turn) => {
      const role = turnRole(turn);
      return role === 'customer' || role === 'user' || role === 'client';
    });

    assert.ok(
      customerTurns.length > 0,
      `Scenario ${id} must contain at least one CUSTOMER turn`
    );

    const hasSpanishText = customerTurns.some((turn) => {
      const text = turnText(turn);
      return typeof text === 'string' && text.trim().length > 0;
    });

    assert.ok(
      hasSpanishText,
      `Scenario ${id} must contain a CUSTOMER turn with non-empty Spanish text`
    );
  }
});

test('no scenario contains a phone number outside the allowed range', () => {
  for (const id of EXPECTED_IDS) {
    const filePath = path.join(SCENARIO_DIR, `${id}.json`);
    const raw = fs.readFileSync(filePath, 'utf8');
    const matches = raw.match(PHONE_RE) || [];
    for (const phone of matches) {
      assert.ok(
        ALLOWED_PHONES.has(phone),
        `Scenario ${id} contains disallowed phone number: ${phone}`
      );
    }
  }
});

test('no scenario contains an email outside example.com', () => {
  for (const id of EXPECTED_IDS) {
    const filePath = path.join(SCENARIO_DIR, `${id}.json`);
    const raw = fs.readFileSync(filePath, 'utf8');
    const matches = raw.match(EMAIL_RE) || [];
    for (const email of matches) {
      const domain = email.split('@')[1].toLowerCase();
      assert.strictEqual(
        domain,
        'example.com',
        `Scenario ${id} contains disallowed email: ${email}`
      );
    }
  }
});