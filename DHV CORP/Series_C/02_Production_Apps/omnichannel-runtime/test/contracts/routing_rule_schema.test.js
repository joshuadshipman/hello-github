const { test } = require('node:test');
const assert = require('node:assert/strict');

function validateRule(data) {
  assert.ok(typeof data === 'object' && data !== null);
  assert.match(data.rule_id, /^rule_[a-zA-Z0-9]+$/);
  assert.ok(typeof data.tenant_id === 'string' && data.tenant_id.length > 0);
  assert.ok(typeof data.name === 'string' && data.name.length > 0);
  assert.ok(Number.isInteger(data.priority) && data.priority >= 1 && data.priority <= 1000);
  assert.ok(Array.isArray(data.conditions));
  assert.ok(typeof data.target_queue === 'string' && data.target_queue.length > 0);
  assert.ok(typeof data.is_active === 'boolean');
}

test('OMNI-FND-011: Routing Rule Validation', async (t) => {
  await t.test('Valid routing rule passes', () => {
    const valid = {
      rule_id: 'rule_01HQXYZ123456789ABCDEF01',
      tenant_id: 'tenant_12345',
      name: 'Emergency After-Hours Routing',
      priority: 10,
      conditions: [{ field: 'channel', op: 'EQUALS', val: 'PHONE' }],
      target_queue: 'queue_urgent',
      is_active: true
    };
    assert.doesNotThrow(() => validateRule(valid));
  });

  await t.test('Invalid priority throws', () => {
    const invalid = {
      rule_id: 'rule_01HQXYZ123456789ABCDEF01',
      tenant_id: 'tenant_12345',
      name: 'Emergency',
      priority: 9999, // out of bounds
      conditions: [],
      target_queue: 'queue_urgent',
      is_active: true
    };
    assert.throws(() => validateRule(invalid));
  });
});
