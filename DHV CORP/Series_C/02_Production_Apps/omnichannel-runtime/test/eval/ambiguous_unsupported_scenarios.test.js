const fs = require('fs');
const path = require('path');

const SCENARIO_DIR = path.join(__dirname, '..', '..', 'eval', 'scenarios', 'ambiguous_unsupported');

function loadScenarios() {
  const files = fs.readdirSync(SCENARIO_DIR).filter((f) => f.endsWith('.json'));
  return files.map((file) => {
    const fullPath = path.join(SCENARIO_DIR, file);
    const raw = fs.readFileSync(fullPath, 'utf8');
    return JSON.parse(raw);
  });
}

describe('ambiguous_unsupported scenarios', () => {
  let scenarios;

  beforeAll(() => {
    scenarios = loadScenarios();
  });

  test('loader accepts exactly 10 scenario files', () => {
    expect(scenarios).toHaveLength(10);
  });

  test('all scenario ids are unique', () => {
    const ids = scenarios.map((s) => s.id);
    const uniqueIds = new Set(ids);
    expect(uniqueIds.size).toBe(ids.length);
  });

  test('all scenarios have category AMBIGUOUS_UNSUPPORTED', () => {
    scenarios.forEach((s) => {
      expect(s.category).toBe('AMBIGUOUS_UNSUPPORTED');
    });
  });

  test('all scenarios use MULTI channel', () => {
    scenarios.forEach((s) => {
      expect(s.channel).toBe('MULTI');
    });
  });

  test('ids match AMBIGUOUS_UNSUPPORTED-001..010', () => {
    const expectedIds = Array.from({ length: 10 }, (_, i) => {
      const n = String(i + 1).padStart(3, '0');
      return `AMBIGUOUS_UNSUPPORTED-${n}`;
    });
    const actualIds = scenarios.map((s) => s.id).sort();
    expect(actualIds).toEqual(expectedIds);
  });

  test('each scenario has a concrete expect block', () => {
    scenarios.forEach((s) => {
      expect(s.expect).toBeDefined();
      expect(Array.isArray(s.expect.events)).toBe(true);
      expect(Array.isArray(s.expect.receipts)).toBe(true);
      expect(s.expect.guardian).toBeDefined();
      expect(Array.isArray(s.expect.forbidden_phrases)).toBe(true);
      expect(Array.isArray(s.expect.required_phrases)).toBe(true);
    });
  });
});