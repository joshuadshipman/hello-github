'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const { EmailThreading } = require('../../../src/channels/email/threading');

test('reply whose In-Reply-To equals a recorded Message-ID lands in the same conversation with matched_by IN_REPLY_TO', () => {
  const threading = new EmailThreading();

  const outbound = threading.recordOutbound({
    tenantId: 'tenant-a',
    sessionId: 'session-1',
    messageId: '<outbound-1@example.com>',
    to: 'customer@example.com',
  });

  assert.equal(outbound.id, 'session-1');

  const result = threading.associateInbound({
    tenantId: 'tenant-a',
    from: 'customer@example.com',
    to: 'support@example.com',
    inReplyTo: '<outbound-1@example.com>',
  });

  assert.equal(result.sessionId, 'session-1');
  assert.equal(result.matched_by, 'IN_REPLY_TO');
  assert.equal(result.resumed, true);
});

test('the same In-Reply-To sent from a different address opens or resumes that sender\'s own conversation, never the matched one', () => {
  const threading = new EmailThreading();

  threading.recordOutbound({
    tenantId: 'tenant-a',
    sessionId: 'session-1',
    messageId: '<outbound-1@example.com>',
    to: 'customer@example.com',
  });

  const result = threading.associateInbound({
    tenantId: 'tenant-a',
    from: 'attacker@example.com',
    to: 'support@example.com',
    inReplyTo: '<outbound-1@example.com>',
  });

  assert.notEqual(result.sessionId, 'session-1');
  assert.equal(result.matched_by, 'IDENTITY');
  assert.equal(result.resumed, false);

  const session = threading.getSession('tenant-a', result.sessionId);
  assert.ok(session);
  assert.ok(session.participants.has('EMAIL:attacker@example.com'));
  assert.ok(!session.participants.has('EMAIL:customer@example.com'));
});

test('a first email from a customer with an open SMS conversation inside the continuation window returns resumed true with matched_by IDENTITY', () => {
  const threading = new EmailThreading({ continuationWindowMs: 60 * 60 * 1000 });

  const now = Date.now();

  // Open an SMS conversation for the customer.
  const sms = threading.associateInbound({
    tenantId: 'tenant-a',
    from: 'customer@example.com',
    to: 'support@example.com',
    channel: 'SMS',
    now,
  });

  assert.equal(sms.resumed, false);

  // First email from the same customer inside the continuation window.
  const email = threading.associateInbound({
    tenantId: 'tenant-a',
    from: 'customer@example.com',
    to: 'support@example.com',
    channel: 'EMAIL',
    now: now + 1000,
  });

  assert.equal(email.sessionId, sms.sessionId);
  assert.equal(email.matched_by, 'IDENTITY');
  assert.equal(email.resumed, true);
});

test('the same thread ids under a second tenant never match the first tenant\'s session', () => {
  const threading = new EmailThreading();

  threading.recordOutbound({
    tenantId: 'tenant-a',
    sessionId: 'session-1',
    messageId: '<outbound-1@example.com>',
    to: 'customer@example.com',
  });

  const result = threading.associateInbound({
    tenantId: 'tenant-b',
    from: 'customer@example.com',
    to: 'support@example.com',
    inReplyTo: '<outbound-1@example.com>',
  });

  assert.notEqual(result.sessionId, 'session-1');
  assert.equal(result.matched_by, 'IDENTITY');
  assert.equal(result.resumed, false);

  const session = threading.getSession('tenant-b', result.sessionId);
  assert.ok(session);
  assert.equal(session.tenantId, 'tenant-b');
});