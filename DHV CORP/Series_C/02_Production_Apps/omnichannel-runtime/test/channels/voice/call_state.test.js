'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const { createCallState, normalizeCallArgs } = require('../../../src/channels/voice/call_state');
const { createMemoryRepos } = require('../../../src/persistence/memory');
const { createVoiceAdapter } = require('../../../src/channels/voice/voice_adapter');

test('normalizeCallArgs handles string pairs, single strings, and objects', () => {
  assert.deepEqual(normalizeCallArgs('tenant_1', 'CA_123'), {
    tenantId: 'tenant_1',
    callSid: 'CA_123'
  });

  assert.deepEqual(normalizeCallArgs('CA_123'), {
    tenantId: 'default',
    callSid: 'CA_123'
  });

  assert.deepEqual(normalizeCallArgs({ tenantId: 't2', callSid: 'CA_456' }), {
    tenantId: 't2',
    callSid: 'CA_456'
  });

  assert.deepEqual(normalizeCallArgs({ tenant_id: 't3', call_sid: 'CA_789' }), {
    tenantId: 't3',
    callSid: 'CA_789'
  });
});

test('snapshotTurn records { call_sid, conversation_id, turn_id, last_prompt_key, updated_at } in metadata', async () => {
  const repos = createMemoryRepos();
  const clock = {
    iso: () => '2026-10-05T14:30:00.000Z'
  };

  const callState = createCallState({
    repos,
    clock
  });

  const tenantId = 'tenant_test';
  const callSid = 'CA_snap_001';

  const snapshot = await callState.snapshotTurn({
    tenantId,
    callSid,
    conversationId: 'conv_snap_001',
    turnId: 1,
    lastPromptKey: 'ask_caller_name',
    lastPromptText: 'May I have your name?'
  });

  assert.equal(snapshot.call_sid, callSid);
  assert.equal(snapshot.conversation_id, 'conv_snap_001');
  assert.equal(snapshot.turn_id, 1);
  assert.equal(snapshot.last_prompt_key, 'ask_caller_name');
  assert.equal(snapshot.updated_at, '2026-10-05T14:30:00.000Z');

  // Verify persistence in channel_sessions repository
  const session = await repos.channel_sessions.get(tenantId, `ses_${callSid}`);
  assert.ok(session);
  assert.equal(session.status, 'ACTIVE');
  assert.equal(session.provider_session_ref, callSid);
  assert.equal(session.conversation_id, 'conv_snap_001');
  assert.equal(session.metadata.call_sid, callSid);
  assert.equal(session.metadata.conversation_id, 'conv_snap_001');
  assert.equal(session.metadata.turn_id, 1);
  assert.equal(session.metadata.last_prompt_key, 'ask_caller_name');
  assert.equal(session.metadata.last_prompt_text, 'May I have your name?');
  assert.equal(session.metadata.updated_at, '2026-10-05T14:30:00.000Z');
  assert.deepEqual(session.metadata.snapshot, snapshot);
});

test('a second createCallState instance built over the same repos returns RESUME for a call snapshotted by the first instance', async () => {
  const repos = createMemoryRepos();

  const callState1 = createCallState({ repos });
  await callState1.snapshotTurn({
    tenantId: 'tenant_002',
    callSid: 'CA_multi_instance_456',
    conversationId: 'conv_456',
    turnId: 2,
    lastPromptKey: 'ask_claim_number',
    lastPromptText: 'Please state your claim number.'
  });

  // Second instance built over the exact same repos
  const callState2 = createCallState({ repos });

  // Test callable instance
  const directResult = await callState2('tenant_002', 'CA_multi_instance_456');
  assert.equal(directResult, 'RESUME');

  // Test method calls
  assert.equal(await callState2.inspectCall('tenant_002', 'CA_multi_instance_456'), 'RESUME');
  assert.equal(await callState2.checkResume('tenant_002', 'CA_multi_instance_456'), 'RESUME');
  assert.equal(await callState2.getStreamAction('tenant_002', 'CA_multi_instance_456'), 'RESUME');
  assert.equal(await callState2.getState('tenant_002', 'CA_multi_instance_456'), 'RESUME');
  assert.equal(await callState2.getCallState('tenant_002', 'CA_multi_instance_456'), 'RESUME');

  // Test getResumeState details
  const resumeState = await callState2.getResumeState('tenant_002', 'CA_multi_instance_456');
  assert.ok(resumeState);
  assert.equal(resumeState.status, 'RESUME');
  assert.equal(resumeState.call_sid, 'CA_multi_instance_456');
  assert.equal(resumeState.conversation_id, 'conv_456');
  assert.equal(resumeState.turn_id, 2);
  assert.equal(resumeState.last_prompt_key, 'ask_claim_number');
  assert.equal(resumeState.last_prompt_text, 'Please state your claim number.');

  // Test un-snapshotted call returns NEW
  assert.equal(await callState2('tenant_002', 'CA_unknown_999'), 'NEW');
  assert.equal(await callState2.inspectCall('tenant_002', 'CA_unknown_999'), 'NEW');
});

test('in reconnect test, greeting is spoken exactly once across both streams, second stream begins with re-asked question, same conversation_id', async () => {
  const repos = createMemoryRepos();
  const prompts = {
    ask_policy_number: 'What is your policy number?',
    ask_damage_desc: 'Could you describe the damage to your vehicle?'
  };

  const callState = createCallState({
    repos,
    prompts
  });

  const callSid = 'CA_reconnect_test_789';
  const tenantId = 'tenant_claims_01';

  // --- STREAM 1: Initial call starts ---
  const spokenStream1 = [];
  const session1 = {
    callSid,
    tenantId,
    conversationId: 'conv_voice_789',
    locale: 'en',
    greeting: 'Thank you for calling Agent Angel claims. How can I help you today?',
    recording: true,
    speak: async (text) => {
      spokenStream1.push(text);
    }
  };

  await callState.startSession(session1);

  // Verify Stream 1 initial speech: disclosure, then greeting
  assert.equal(spokenStream1.length, 2);
  assert.match(spokenStream1[0], /A I assistant/);
  assert.equal(spokenStream1[1], 'Thank you for calling Agent Angel claims. How can I help you today?');

  // Turn 1 completes: bot asks for policy number
  await callState.snapshotTurn({
    tenantId,
    callSid,
    conversationId: session1.conversationId,
    turnId: 1,
    lastPromptKey: 'ask_policy_number'
  });

  // Verify snapshot in channel_sessions repo
  const storedSession = await repos.channel_sessions.get(tenantId, session1.sessionId || `ses_${callSid}`);
  assert.ok(storedSession);
  assert.equal(storedSession.status, 'ACTIVE');
  assert.equal(storedSession.metadata.call_sid, callSid);
  assert.equal(storedSession.metadata.conversation_id, 'conv_voice_789');
  assert.equal(storedSession.metadata.turn_id, 1);
  assert.equal(storedSession.metadata.last_prompt_key, 'ask_policy_number');
  assert.ok(storedSession.metadata.updated_at);

  // --- STREAM 1 DROPS (e.g. WebSocket connection severed) ---
  session1.finalized = true;

  // --- STREAM 2: WebSocket reconnects for same CallSid ---
  const spokenStream2 = [];
  const session2 = {
    callSid,
    tenantId,
    conversationId: null, // Will be restored from active session snapshot
    locale: 'en',
    greeting: 'Thank you for calling Agent Angel claims. How can I help you today?',
    recording: true,
    speak: async (text) => {
      spokenStream2.push(text);
    }
  };

  await callState.startSession(session2);

  // Assertion 1: Same conversation_id preserved across streams
  assert.equal(session2.conversationId, 'conv_voice_789');

  // Assertion 2: Greeting is spoken exactly once across both streams!
  const allSpokenGreetings = [...spokenStream1, ...spokenStream2].filter(
    (txt) => txt === 'Thank you for calling Agent Angel claims. How can I help you today?'
  );
  assert.equal(allSpokenGreetings.length, 1);

  // Assertion 3: Second stream begins with re-asked question (after disclosure)!
  assert.equal(spokenStream2.length, 2);
  assert.match(spokenStream2[0], /A I assistant/);
  assert.equal(spokenStream2[1], 'What is your policy number?');
});

test('wrapAdapter attaches callState seamlessly onto voice adapter', async () => {
  const repos = createMemoryRepos();
  const prompts = {
    confirm_address: 'Is your current address 123 Main Street?'
  };

  const callState = createCallState({ repos, prompts });
  const baseAdapter = createVoiceAdapter({
    greeting: 'Hello from claims.'
  });

  const wrappedAdapter = callState.wrapAdapter(baseAdapter);
  assert.equal(wrappedAdapter.channel, 'VOICE');
  assert.equal(typeof wrappedAdapter.startSession, 'function');
  assert.equal(typeof wrappedAdapter.snapshotTurn, 'function');

  const spoken = [];
  const session = {
    callSid: 'CA_wrap_001',
    tenantId: 'default',
    locale: 'en',
    greeting: 'Hello from claims.',
    recording: false,
    speak: async (t) => spoken.push(t)
  };

  await wrappedAdapter.startSession(session);
  assert.equal(spoken.length, 2);
  assert.match(spoken[0], /A I assistant/);
  assert.equal(spoken[1], 'Hello from claims.');

  await wrappedAdapter.snapshotTurn({
    callSid: 'CA_wrap_001',
    lastPromptKey: 'confirm_address'
  });

  // Second stream reconnect
  const spoken2 = [];
  const session2 = {
    callSid: 'CA_wrap_001',
    tenantId: 'default',
    locale: 'en',
    greeting: 'Hello from claims.',
    recording: false,
    speak: async (t) => spoken2.push(t)
  };

  await wrappedAdapter.startSession(session2);
  assert.equal(spoken2.length, 2);
  assert.match(spoken2[0], /A I assistant/);
  assert.equal(spoken2[1], 'Is your current address 123 Main Street?');
});

test('clean room invariants: no new Map, no module-scope let/var, no process.env, no console.*', () => {
  const srcPath = path.resolve(__dirname, '../../../src/channels/voice/call_state.js');
  const code = fs.readFileSync(srcPath, 'utf8');

  // Zero new Map(
  const mapMatches = (code.match(/new\s+Map/g) || []).length;
  assert.equal(mapMatches, 0, 'Must have zero new Map( occurrences');

  // Zero process.env
  const envMatches = (code.match(/\bprocess\.env\b/g) || []).length;
  assert.equal(envMatches, 0, 'Must have zero process.env occurrences');

  // Zero console.*
  const consoleMatches = (code.match(/\bconsole\.(log|error|warn|info|debug)\b/g) || []).length;
  assert.equal(consoleMatches, 0, 'Must have zero console.* occurrences');

  // Zero module-scope let/var
  const lines = code.split('\n');
  for (const line of lines) {
    if (line.startsWith('let ') || line.startsWith('var ')) {
      assert.fail(`Found forbidden module-scope mutable variable: "${line.trim()}"`);
    }
  }
});
