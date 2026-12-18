/**
 * inter_agent_observability.test.js — Series C Test Suite Integration
 * ====================================================================
 * Verifies that the Inter-Agent Observability system integrates with the
 * test runner and satisfies all verification gates.
 */

'use strict';

const assert = require('assert');
const path = require('path');
const {
  createMessageEnvelope,
  validateEnvelope,
  InterAgentObserver,
  createObservabilityMiddleware
} = require('../02_Production_Apps/inter_agent_observability');

function testSuite() {
  console.log('[RUN] Running Series C Inter-Agent Observability unit tests...');

  // 1. Envelope creation and validation
  const env = createMessageEnvelope({
    sender: { agentId: 'intake-voice', role: 'specialist' },
    recipient: { agentId: 'dispatch-crm', role: 'specialist' },
    intent: 'handoff',
    payload: { customer: 'John Doe', phone: '+14699166767' }
  });

  const val = validateEnvelope(env);
  assert.strictEqual(val.valid, true);

  // 2. Steganography detection
  const observer = new InterAgentObserver({
    auditLogPath: path.join(__dirname, 'test_audit_tmp.jsonl'),
    quarantinePath: path.join(__dirname, 'test_quarantine_tmp.jsonl')
  });

  const stegoEnv = createMessageEnvelope({
    sender: { agentId: 'bot-1', role: 'specialist' },
    recipient: { agentId: 'bot-2', role: 'specialist' },
    intent: 'query',
    payload: { comment: 'Hello\u200BWorld' } // Zero width space
  });

  const res = observer.observeAndInspect(stegoEnv);
  assert.strictEqual(res.status, 'QUARANTINED');
  assert.ok(res.violations.some(v => v.type === 'COVERT_STEGANOGRAPHY_ZERO_WIDTH'));

  // Clean up tmp files
  try {
    const fs = require('fs');
    if (fs.existsSync(observer.auditLogPath)) fs.unlinkSync(observer.auditLogPath);
    if (fs.existsSync(observer.quarantinePath)) fs.unlinkSync(observer.quarantinePath);
  } catch (e) {}

  console.log('[PASS] Series C Inter-Agent Observability tests passed successfully.');
}

testSuite();
