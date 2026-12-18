const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

// Simple schema validator for draft 2020-12 structure
function validateMessage(data) {
  assert.ok(typeof data === 'object' && data !== null, 'Data must be an object');
  assert.match(data.message_id, /^msg_[a-zA-Z0-9]+$/, 'Invalid message_id format');
  assert.match(data.conversation_id, /^conv_[a-zA-Z0-9]+$/, 'Invalid conversation_id format');
  assert.ok(typeof data.sender_id === 'string' && data.sender_id.length > 0, 'Invalid sender_id');
  assert.ok(['CUSTOMER', 'AGENT', 'SYSTEM', 'BOT'].includes(data.sender_type), 'Invalid sender_type');
  assert.ok(['TEXT', 'MEDIA', 'LOCATION', 'STRUCTURED', 'AUDIO'].includes(data.content_type), 'Invalid content_type');
  assert.ok(typeof data.content === 'string', 'content must be string');
  assert.ok(['INBOUND', 'OUTBOUND'].includes(data.direction), 'Invalid direction');
  assert.ok(typeof data.created_at === 'string' && !isNaN(Date.parse(data.created_at)), 'Invalid created_at');
  const allowed = ['message_id', 'conversation_id', 'sender_id', 'sender_type', 'content_type', 'content', 'direction', 'metadata', 'created_at'];
  for (const k of Object.keys(data)) {
    assert.ok(allowed.includes(k), 'Unexpected property: ' + k);
  }
}

test('OMNI-FND-010: Message Contract Validation', async (t) => {
  await t.test('Valid message passes validation', () => {
    const valid = {
      message_id: 'msg_01HQXYZ123456789ABCDEF01',
      conversation_id: 'conv_01HQXYZ123456789ABCDEF01',
      sender_id: 'cus_01HQXYZ123456789ABCDEF01',
      sender_type: 'CUSTOMER',
      content_type: 'TEXT',
      content: 'Hello, need assistance with claims.',
      direction: 'INBOUND',
      created_at: '2026-10-01T12:00:00.000Z'
    };
    assert.doesNotThrow(() => validateMessage(valid));
  });

  await t.test('Invalid message_id format throws', () => {
    const invalid = {
      message_id: 'bad_id_123',
      conversation_id: 'conv_01HQXYZ123456789ABCDEF01',
      sender_id: 'cus_01HQXYZ123456789ABCDEF01',
      sender_type: 'CUSTOMER',
      content_type: 'TEXT',
      content: 'Hello',
      direction: 'INBOUND',
      created_at: '2026-10-01T12:00:00.000Z'
    };
    assert.throws(() => validateMessage(invalid));
  });

  await t.test('Extra property throws on additionalProperties: false', () => {
    const invalid = {
      message_id: 'msg_01HQXYZ123456789ABCDEF01',
      conversation_id: 'conv_01HQXYZ123456789ABCDEF01',
      sender_id: 'cus_01HQXYZ123456789ABCDEF01',
      sender_type: 'CUSTOMER',
      content_type: 'TEXT',
      content: 'Hello',
      direction: 'INBOUND',
      created_at: '2026-10-01T12:00:00.000Z',
      unknown_field: 123
    };
    assert.throws(() => validateMessage(invalid));
  });
});
