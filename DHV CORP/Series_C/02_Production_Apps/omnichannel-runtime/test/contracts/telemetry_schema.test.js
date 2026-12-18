const { test } = require('node:test');
const assert = require('node:assert/strict');

function validateTelemetry(data) {
  assert.ok(typeof data === 'object' && data !== null);
  assert.match(data.metric_id, /^met_[a-zA-Z0-9]+$/);
  assert.ok(typeof data.metric_name === 'string');
  assert.ok(typeof data.value === 'number');
  assert.ok(['MILLISECONDS', 'COUNT', 'PERCENT', 'BYTES'].includes(data.unit));
  assert.ok(!isNaN(Date.parse(data.timestamp)));
  assert.ok(typeof data.tags === 'object');
}

test('OMNI-FND-014: Telemetry Schema Validation', async (t) => {
  await t.test('Valid telemetry metric passes', () => {
    const valid = {
      metric_id: 'met_01HQXYZ123456789ABCDEF01',
      metric_name: 'voice_latency_p99',
      value: 124.5,
      unit: 'MILLISECONDS',
      timestamp: '2026-10-01T12:00:00.000Z',
      tags: { channel: 'PHONE', tenant: 'tenant_12345' }
    };
    assert.doesNotThrow(() => validateTelemetry(valid));
  });
});
