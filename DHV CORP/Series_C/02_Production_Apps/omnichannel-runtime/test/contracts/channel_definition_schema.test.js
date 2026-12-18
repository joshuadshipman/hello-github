const { test } = require('node:test');
const assert = require('node:assert/strict');

function validateChannel(data) {
  assert.ok(typeof data === 'object' && data !== null);
  assert.match(data.channel_id, /^chn_[a-zA-Z0-9]+$/);
  assert.ok(typeof data.tenant_id === 'string' && data.tenant_id.length > 0);
  assert.ok(['PHONE', 'SMS', 'CHAT', 'WHATSAPP', 'EMAIL'].includes(data.channel_type));
  assert.ok(typeof data.display_name === 'string');
  assert.ok(typeof data.capabilities === 'object' && data.capabilities !== null);
  assert.ok(typeof data.capabilities.supports_audio === 'boolean');
  assert.ok(typeof data.capabilities.supports_text === 'boolean');
  assert.ok(typeof data.capabilities.supports_media === 'boolean');
  assert.ok(typeof data.is_enabled === 'boolean');
}

test('OMNI-FND-012: Channel Definition Validation', async (t) => {
  await t.test('Valid channel definition passes', () => {
    const valid = {
      channel_id: 'chn_01HQXYZ123456789ABCDEF01',
      tenant_id: 'tenant_12345',
      channel_type: 'PHONE',
      display_name: 'Main Claims Line',
      capabilities: { supports_audio: true, supports_text: false, supports_media: false },
      is_enabled: true
    };
    assert.doesNotThrow(() => validateChannel(valid));
  });
});
