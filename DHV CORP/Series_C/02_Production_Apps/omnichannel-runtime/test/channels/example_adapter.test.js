'use strict';

const assert = require('assert');
const adapter = require('../../src/channels/example/adapter');

function run(name, fn) {
  try {
    fn();
    process.stdout.write(`ok - ${name}\n`);
  } catch (err) {
    process.stdout.write(`not ok - ${name}\n`);
    process.stdout.write(`  ${err.message}\n`);
    process.exitCode = 1;
  }
}

run('adapter exposes the required contract', () => {
  assert.strictEqual(typeof adapter.id, 'string');
  assert.strictEqual(typeof adapter.parseInbound, 'function');
  assert.strictEqual(typeof adapter.buildOutbound, 'function');
  assert.strictEqual(typeof adapter.idempotencyKey, 'function');
  assert.strictEqual(typeof adapter.checkConsent, 'function');
});

run('parseInbound normalizes a provider payload', () => {
  const event = adapter.parseInbound({
    id: 'm-1',
    createdAt: '2026-01-01T00:00:00.000Z',
    author: 'u-1',
    body: 'hello',
  });

  assert.strictEqual(event.channelId, 'example');
  assert.strictEqual(event.externalId, 'm-1');
  assert.strictEqual(event.occurredAt, '2026-01-01T00:00:00.000Z');
  assert.strictEqual(event.type, 'message.received');
  assert.deepStrictEqual(event.actor, { id: 'u-1' });
  assert.deepStrictEqual(event.payload, { body: 'hello' });
});

run('parseInbound maps unknown provider events to event.unknown', () => {
  const event = adapter.parseInbound({
    id: 'm-2',
    createdAt: '2026-01-01T00:00:00.000Z',
    author: 'u-1',
    kind: 'unrecognized',
  });

  assert.strictEqual(event.type, 'event.unknown');
});

run('buildOutbound produces a request descriptor', () => {
  const request = adapter.buildOutbound({
    channelId: 'example',
    type: 'message.send',
    payload: { body: 'hi' },
  });

  assert.strictEqual(request.method, 'POST');
  assert.strictEqual(request.path, '/v1/messages');
  assert.deepStrictEqual(request.body, { body: 'hi' });
  assert.deepStrictEqual(request.headers, {});
});

run('idempotencyKey is deterministic and scoped per channel', () => {
  const input = {
    channelId: 'example',
    externalId: 'm-1',
    eventType: 'message.received',
  };

  const first = adapter.idempotencyKey(input);
  const second = adapter.idempotencyKey(input);

  assert.strictEqual(first, second);
  assert.strictEqual(first, 'example:m-1:message.received');
});

run('idempotencyKey differs across channels for the same external id', () => {
  const a = adapter.idempotencyKey({
    channelId: 'example',
    externalId: 'm-1',
    eventType: 'message.received',
  });
  const b = adapter.idempotencyKey({
    channelId: 'other',
    externalId: 'm-1',
    eventType: 'message.received',
  });

  assert.notStrictEqual(a, b);
});

run('checkConsent allows granted consent', () => {
  const result = adapter.checkConsent({
    channelId: 'example',
    actorId: 'u-1',
    purpose: 'support',
    consent: { granted: true, purposes: ['support'] },
  });

  assert.strictEqual(result.allowed, true);
  assert.strictEqual(result.reason, 'consent.granted');
});

run('checkConsent denies missing consent', () => {
  const result = adapter.checkConsent({
    channelId: 'example',
    actorId: 'u-1',
    purpose: 'support',
    consent: { granted: false, purposes: [] },
  });

  assert.strictEqual(result.allowed, false);
  assert.strictEqual(result.reason, 'consent.missing');
});

run('checkConsent denies disallowed purpose', () => {
  const result = adapter.checkConsent({
    channelId: 'example',
    actorId: 'u-1',
    purpose: 'marketing',
    consent: { granted: true, purposes: ['support'] },
  });

  assert.strictEqual(result.allowed, false);
  assert.strictEqual(result.reason, 'purpose.not_allowed');
});

run('duplicate inbound delivery is processed once', () => {
  const seen = new Set();
  let processedCount = 0;

  const deliver = (payload) => {
    const event = adapter.parseInbound(payload);
    const key = adapter.idempotencyKey({
      channelId: event.channelId,
      externalId: event.externalId,
      eventType: event.type,
    });

    if (seen.has(key)) {
      return;
    }

    seen.add(key);
    processedCount += 1;
  };

  const payload = {
    id: 'm-1',
    createdAt: '2026-01-01T00:00:00.000Z',
    author: 'u-1',
    body: 'hello',
  };

  deliver(payload);
  deliver(payload);

  assert.strictEqual(processedCount, 1);
});