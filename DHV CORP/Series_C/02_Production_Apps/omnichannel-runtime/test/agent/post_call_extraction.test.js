'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const {
  extractFinal,
  collectFieldDefinitions,
  generateExtractionSchema,
  createSchemaValidator,
  formatTranscript,
  parseJsonSafe,
} = require('../../src/agent/post_call_extraction');
const { createFakeLlm } = require('../../src/agent/fake_llm');
const { OmniError } = require('../../src/contracts/errors');

test('Post-Call Structured Extraction (OMNI-VOX-032)', async (suite) => {
  await suite.test('Module structure and clean-room invariants', () => {
    const srcPath = path.resolve(__dirname, '../../src/agent/post_call_extraction.js');
    const content = fs.readFileSync(srcPath, 'utf8');
    assert.equal(content.includes('process.env'), false, 'post_call_extraction.js must not contain process.env');
    assert.equal(/console\./.test(content), false, 'post_call_extraction.js must not contain console.*');
    assert.equal(content.includes('Math.random'), false, 'post_call_extraction.js must not contain Math.random');
    assert.equal(typeof extractFinal, 'function');
    assert.equal(typeof collectFieldDefinitions, 'function');
    assert.equal(typeof generateExtractionSchema, 'function');
    assert.equal(typeof createSchemaValidator, 'function');
  });

  await suite.test('DoD: Valid extraction case with fake LLM and verified evidence event IDs', async () => {
    const definition = {
      workflow_id: 'wf_property_intake',
      steps: {
        collect_info: {
          name: 'collect_info',
          fields: [
            { name: 'caller_name', required: true, type: 'string' },
            { name: 'claim_number', required: true, type: 'string' },
            { name: 'damage_type', required: false, type: 'string' },
          ],
        },
      },
    };

    const transcriptEvents = [
      {
        event_id: 'evt_101',
        type: 'speech.transcript_final',
        payload: { speaker: 'caller', text: 'Hello, my name is John Doe.' },
      },
      {
        event_id: 'evt_102',
        type: 'speech.transcript_final',
        payload: { speaker: 'agent', text: 'Thank you John. Could you give me your claim number?' },
      },
      {
        event_id: 'evt_103',
        type: 'speech.transcript_final',
        payload: { speaker: 'caller', text: 'Yes, it is CLM-998877.' },
      },
      {
        event_id: 'evt_104',
        type: 'speech.transcript_final',
        payload: { speaker: 'caller', text: 'We had a major water leak in the kitchen.' },
      },
    ];

    const llmOutput = JSON.stringify({
      fields: {
        caller_name: { value: 'John Doe', evidence_event_id: 'evt_101' },
        claim_number: { value: 'CLM-998877', evidence_event_id: 'evt_103' },
        damage_type: { value: 'water leak', evidence_event_id: 'evt_104' },
      },
    });

    const llm = createFakeLlm({ script: [llmOutput] });

    const result = await extractFinal({
      llm,
      definition,
      transcriptEvents,
      state: {},
    });

    assert.equal(llm.calls.length, 1, 'Valid JSON must succeed on first LLM call');
    assert.deepEqual(result.missing_required, []);
    assert.deepEqual(result.fields, {
      caller_name: { value: 'John Doe', evidence_event_id: 'evt_101' },
      claim_number: { value: 'CLM-998877', evidence_event_id: 'evt_103' },
      damage_type: { value: 'water leak', evidence_event_id: 'evt_104' },
    });
  });

  await suite.test('DoD: Invalid JSON triggers exactly one retry before succeeding', async () => {
    const definition = {
      workflow_id: 'wf_claims',
      fields: [
        { name: 'caller_name', required: true },
        { name: 'zip_code', required: true },
      ],
    };

    const transcriptEvents = [
      {
        event_id: 'evt_201',
        payload: { text: 'My name is Alice and zip code is 75001.' },
      },
    ];

    const invalidResponse = 'Here is the extracted information:\n{ broken json missing closing';
    const validRetryResponse = JSON.stringify({
      fields: {
        caller_name: { value: 'Alice', evidence_event_id: 'evt_201' },
        zip_code: { value: '75001', evidence_event_id: 'evt_201' },
      },
    });

    const llm = createFakeLlm({
      script: [invalidResponse, validRetryResponse],
    });

    const result = await extractFinal({
      llm,
      definition,
      transcriptEvents,
    });

    assert.equal(llm.calls.length, 2, 'Must retry once after invalid JSON');
    assert.deepEqual(result.missing_required, []);
    assert.equal(result.fields.caller_name.value, 'Alice');
    assert.equal(result.fields.zip_code.value, '75001');
  });

  await suite.test('DoD: Double invalid JSON failure falls back to fields already in workflow state', async () => {
    const definition = {
      workflow_id: 'wf_claims',
      fields: [
        { name: 'caller_name', required: true },
        { name: 'policy_id', required: true },
      ],
    };

    const transcriptEvents = [
      { event_id: 'evt_301', payload: { text: 'I am Bob.' } },
    ];

    const state = {
      fields: {
        caller_name: { value: 'Bob', evidence_event_id: 'evt_301' },
      },
    };

    const llm = createFakeLlm({
      script: ['NOT JSON AT ALL', 'STILL NOT VALID JSON'],
    });

    const result = await extractFinal({
      llm,
      definition,
      transcriptEvents,
      state,
    });

    assert.equal(llm.calls.length, 2, 'Must have attempted initial query and one retry');
    // caller_name was recovered from workflow state
    assert.deepEqual(result.fields.caller_name, { value: 'Bob', evidence_event_id: 'evt_301' });
    // policy_id was never invented, so it is missing
    assert.equal(result.fields.policy_id, undefined);
    assert.deepEqual(result.missing_required, ['policy_id']);
  });

  await suite.test('DoD: Hallucinated evidence event IDs are rejected and marked missing_required', async () => {
    const definition = {
      workflow_id: 'wf_claims',
      fields: [
        { name: 'caller_name', required: true },
        { name: 'incident_date', required: true },
      ],
    };

    const transcriptEvents = [
      { event_id: 'evt_401', payload: { text: 'My name is Charlie.' } },
    ];

    // LLM returns caller_name with valid evt_401, but hallucinated evt_999 for incident_date
    const llmOutput = JSON.stringify({
      fields: {
        caller_name: { value: 'Charlie', evidence_event_id: 'evt_401' },
        incident_date: { value: '2026-10-01', evidence_event_id: 'evt_hallucinated_999' },
      },
    });

    const llm = createFakeLlm({ script: [llmOutput] });

    const result = await extractFinal({
      llm,
      definition,
      transcriptEvents,
      state: {},
    });

    // Valid evidence accepted
    assert.deepEqual(result.fields.caller_name, { value: 'Charlie', evidence_event_id: 'evt_401' });
    // Hallucinated evidence rejected (not in fields)
    assert.equal(result.fields.incident_date, undefined);
    // Required field with hallucinated evidence must be reported in missing_required
    assert.deepEqual(result.missing_required, ['incident_date']);
  });

  await suite.test('Never invents values or unverified defaults', async () => {
    const definition = {
      workflow_id: 'wf_claims',
      fields: [
        { name: 'optional_field', required: false },
        { name: 'required_field', required: true },
      ],
    };

    // Caller never mentioned either field
    const transcriptEvents = [
      { event_id: 'evt_501', payload: { text: 'Just calling to say hello.' } },
    ];

    const llmOutput = JSON.stringify({
      fields: {},
    });

    const llm = createFakeLlm({ script: [llmOutput] });

    const result = await extractFinal({
      llm,
      definition,
      transcriptEvents,
      state: {},
    });

    assert.deepEqual(result.fields, {});
    assert.deepEqual(result.missing_required, ['required_field']);
  });

  await suite.test('Throws appropriate OmniError when required parameters are missing', async () => {
    assert.rejects(
      async () => extractFinal({}),
      (err) => err instanceof OmniError && err.code === 'CONFIG_MISSING'
    );

    const fakeLlm = createFakeLlm({ script: ['{}'] });
    assert.rejects(
      async () => extractFinal({ llm: fakeLlm }),
      (err) => err instanceof OmniError && err.code === 'VALIDATION_FAILED'
    );
  });
});
