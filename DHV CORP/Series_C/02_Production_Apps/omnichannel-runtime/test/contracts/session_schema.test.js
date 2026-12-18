const { test } = require('node:test');
const assert = require('node:assert/strict');

function validateSession(data) {
  assert.ok(typeof data === 'object' && data !== null);
  assert.match(data.session_id, /^ses_[a-zA-Z0-9]+$/);
  assert.match(data.conversation_id, /^conv_[a-zA-Z0-9]+$/);
  assert.ok(['ACTIVE', 'IDLE', 'TERMINATED', 'TIMED_OUT'].includes(data.state));
  assert.ok(!isNaN(Date.parse(data.started_at)));
  assert.ok(!isNaN(Date.parse(data.expires_at)));
}

test('OMNI-FND-013: Session Schema Validation', async (t) => {
  await t.test('Valid session definition passes', () => {
    const valid = {
      session_id: 'ses_01HQXYZ123456789ABCDEF01',
      conversation_id: 'conv_01HQXYZ123456789ABCDEF01',
      state: 'ACTIVE',
      started_at: '2026-10-01T12:00:00.000Z',
      expires_at: '2026-10-01T13:00:00.000Z'
    };
    assert.doesNotThrow(() => validateSession(valid));
  });
});
