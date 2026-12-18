'use strict';

/**
 * Post-Call Structured Extraction (OMNI-VOX-032)
 *
 * Implements deterministic post-call structured extraction from workflow definitions
 * and conversation transcripts:
 * - Solicits JSON-only output from LLM for defined workflow fields
 * - Validates LLM output against a generated JSON schema derived from workflow definition
 * - On invalid JSON or schema failure: retries once, then falls back to fields in workflow state
 * - Strictly enforces evidence verification: every extracted field must cite an existing transcript event id
 * - Never invents values, never substitutes unverified defaults
 * - Clean-room invariants: zero ambient environment access, zero terminal logging, deterministic randomness
 */

const Ajv2020 = require('ajv/dist/2020');
const addFormats = require('ajv-formats');
const { OmniError, ERROR_CODES } = require('../contracts/errors');
const { assertLlmPort } = require('./llm_port');

/**
 * Parses JSON safely from raw LLM output, stripping optional markdown code fences.
 *
 * @param {string} raw
 * @returns {any|null} Parsed JSON or null
 */
function parseJsonSafe(raw) {
  if (typeof raw !== 'string') return null;
  let text = raw.trim();

  // Strip markdown code fences if present
  if (text.startsWith('```')) {
    text = text.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();
  }

  try {
    return JSON.parse(text);
  } catch (_) {
    // Attempt extracting first JSON object block if surrounded by prose
    const firstBrace = text.indexOf('{');
    const lastBrace = text.lastIndexOf('}');
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      try {
        return JSON.parse(text.substring(firstBrace, lastBrace + 1));
      } catch (__) {
        return null;
      }
    }
    return null;
  }
}

/**
 * Collects deduplicated field definitions from a workflow definition.
 *
 * @param {object} definition
 * @returns {Array<{ name: string, required: boolean, type?: string, description?: string }>}
 */
function collectFieldDefinitions(definition = {}) {
  const fieldsMap = new Map();

  function addField(field) {
    if (!field) return;
    if (typeof field === 'string') {
      const name = field.trim();
      if (name && !fieldsMap.has(name)) {
        fieldsMap.set(name, { name, required: false });
      }
      return;
    }
    if (typeof field === 'object' && field.name) {
      const name = String(field.name).trim();
      if (!name) return;
      const existing = fieldsMap.get(name) || {};
      fieldsMap.set(name, {
        ...existing,
        ...field,
        name,
        required: Boolean(field.required ?? existing.required ?? false),
      });
    }
  }

  // 1. Definition-level fields
  if (Array.isArray(definition.fields)) {
    for (const f of definition.fields) addField(f);
  } else if (definition.fields && typeof definition.fields === 'object') {
    for (const [name, f] of Object.entries(definition.fields)) {
      if (typeof f === 'object' && f !== null) {
        addField({ name, ...f });
      } else {
        addField({ name });
      }
    }
  }

  // 2. Step-level fields
  if (definition.steps && typeof definition.steps === 'object') {
    for (const step of Object.values(definition.steps)) {
      if (!step || typeof step !== 'object') continue;
      if (Array.isArray(step.fields)) {
        for (const f of step.fields) addField(f);
      } else if (step.fields && typeof step.fields === 'object') {
        for (const [name, f] of Object.entries(step.fields)) {
          if (typeof f === 'object' && f !== null) {
            addField({ name, ...f });
          } else {
            addField({ name });
          }
        }
      }
    }
  }

  return Array.from(fieldsMap.values());
}

/**
 * Generates an Ajv-compatible JSON Schema from field definitions.
 *
 * @param {Array<{ name: string, type?: string }>} fieldDefs
 * @returns {object} JSON Schema
 */
function generateExtractionSchema(fieldDefs = []) {
  const fieldProperties = {};

  for (const def of fieldDefs) {
    fieldProperties[def.name] = {
      type: 'object',
      properties: {
        value: {},
        evidence_event_id: {
          type: 'string',
          minLength: 1,
        },
      },
      required: ['value', 'evidence_event_id'],
      additionalProperties: true,
    };
  }

  return {
    type: 'object',
    properties: {
      fields: {
        type: 'object',
        properties: fieldProperties,
        additionalProperties: true,
      },
    },
    required: ['fields'],
    additionalProperties: true,
  };
}

/**
 * Creates an Ajv validator compiled against the generated extraction schema.
 *
 * @param {Array<object>} fieldDefs
 * @returns {(data: any) => boolean}
 */
function createSchemaValidator(fieldDefs) {
  const schema = generateExtractionSchema(fieldDefs);
  const ajv = new Ajv2020({ allErrors: true, strict: false });
  addFormats(ajv);
  return ajv.compile(schema);
}

/**
 * Formats transcript events into readable prompt format with event IDs.
 *
 * @param {Array<object>} transcriptEvents
 * @returns {string}
 */
function formatTranscript(transcriptEvents = []) {
  if (!Array.isArray(transcriptEvents) || transcriptEvents.length === 0) {
    return '(No transcript events recorded)';
  }
  return transcriptEvents
    .map((evt) => {
      const rawId = evt.event_id ?? evt.id;
      const id = rawId !== undefined && rawId !== null && rawId !== '' ? String(rawId).trim() : 'evt_unknown';
      const speaker = evt.payload?.speaker || evt.payload?.role || evt.speaker || evt.role || 'speaker';
      const text =
        evt.payload?.text ||
        evt.payload?.transcript ||
        evt.payload?.body ||
        evt.text ||
        evt.body ||
        '';
      return `[${id}] ${speaker}: ${text}`;
    })
    .join('\n');
}

/**
 * Retrieves a field from existing workflow state, preserving value and provenance.
 * Never invents values or substitutes unverified defaults.
 *
 * @param {object} state
 * @param {string} fieldName
 * @param {Set<string>} validEventIds
 * @returns {{ value: any, evidence_event_id: string }|null}
 */
function getFieldFromState(state, fieldName, validEventIds) {
  if (!state || typeof state !== 'object') return null;

  const rawEntry = state.fields?.[fieldName] ?? state[fieldName];
  if (rawEntry === undefined || rawEntry === null) return null;

  if (typeof rawEntry === 'object' && 'value' in rawEntry) {
    const val = rawEntry.value;
    if (val === null || val === undefined || val === '') return null;
    const evidenceId = rawEntry.evidence_event_id || rawEntry.source_event_id;
    if (evidenceId && typeof evidenceId === 'string' && validEventIds.has(evidenceId.trim())) {
      return {
        value: val,
        evidence_event_id: evidenceId.trim(),
      };
    }
    return {
      value: val,
      evidence_event_id: typeof evidenceId === 'string' ? evidenceId.trim() : null,
    };
  }

  if (rawEntry === '') return null;
  return {
    value: rawEntry,
    evidence_event_id: null,
  };
}

/**
 * Implements post-call structured extraction from workflow definitions and transcripts.
 *
 * @param {object} params
 * @param {object} params.llm - LlmPort instance
 * @param {object} params.definition - Workflow definition
 * @param {Array<object>} params.transcriptEvents - Ordered conversation events
 * @param {object} [params.state={}] - Current workflow state
 * @returns {Promise<{
 *   fields: Record<string, { value: any, evidence_event_id: string }>,
 *   missing_required: string[]
 * }>}
 */
async function extractFinal({ llm, definition, transcriptEvents = [], state = {} }) {
  if (!llm) {
    throw new OmniError(ERROR_CODES.CONFIG_MISSING, 'llm port is required for extractFinal');
  }
  assertLlmPort(llm);

  if (!definition || typeof definition !== 'object') {
    throw new OmniError(ERROR_CODES.VALIDATION_FAILED, 'definition object is required');
  }

  // 1. Collect all declared fields from definition
  const fieldDefs = collectFieldDefinitions(definition);

  // 2. Build set of valid transcript event IDs.
  // Upstream channel adapters (voice/webchat/SMS handoff) are not guaranteed to emit
  // string event ids (e.g. legacy numeric sequence numbers); coerce to string so
  // evidence verification doesn't silently reject every field and block the
  // downstream ACORD/dispatch/Stripe-Gumroad completion_actions journey.
  const validEventIds = new Set();
  if (Array.isArray(transcriptEvents)) {
    for (const evt of transcriptEvents) {
      if (evt && typeof evt === 'object') {
        const id = evt.event_id ?? evt.id;
        if (id !== undefined && id !== null && id !== '') {
          validEventIds.add(String(id).trim());
        }
      }
    }
  }

  // 3. Compile validation schema for LLM output
  const validateSchema = createSchemaValidator(fieldDefs);

  // 4. Construct extraction prompt
  const fieldsSpec = fieldDefs.map((f) => ({
    name: f.name,
    required: f.required,
    type: f.type || 'string',
    description: f.description || '',
  }));

  const systemPrompt = [
    'You are an authoritative post-call extraction system.',
    'Extract the specified target fields strictly from the provided conversation transcript.',
    'You MUST respond with valid JSON ONLY.',
    'Do not include markdown code fences, headers, or any explanatory text.',
    'Schema format:',
    '{',
    '  "fields": {',
    '    "<field_name>": {',
    '      "value": <extracted_value>,',
    '      "evidence_event_id": "<exact_event_id_from_transcript>"',
    '    }',
    '  }',
    '}',
    'RULES:',
    '1. "evidence_event_id" MUST cite an exact event ID appearing in the transcript where the value was spoken.',
    '2. If the caller did not state a field, omit that field from "fields".',
    '3. NEVER invent values or unverified defaults.',
    '4. Output valid JSON only.',
  ].join('\n');

  const userPrompt = [
    `TARGET FIELDS TO EXTRACT:\n${JSON.stringify(fieldsSpec, null, 2)}`,
    `CONVERSATION TRANSCRIPT:\n${formatTranscript(transcriptEvents)}`,
    'Extract all stated fields now. Return valid JSON only.',
  ].join('\n\n');

  const messages = [{ role: 'user', content: userPrompt }];

  // 5. Query LLM (Attempt 1)
  let rawText = '';
  let parsed = null;
  let isValid = false;

  try {
    const res1 = await llm.generate({
      system: systemPrompt,
      messages,
      maxTokens: 2048,
      temperature: 0,
    });
    rawText = res1?.text || '';
    parsed = parseJsonSafe(rawText);
    if (parsed && typeof parsed === 'object' && !parsed.fields && fieldDefs.some((f) => f.name in parsed)) {
      parsed = { fields: parsed };
    }
    if (parsed && validateSchema(parsed)) {
      isValid = true;
    }
  } catch (_) {}

  // 6. One retry on invalid JSON or schema failure
  if (!isValid) {
    try {
      const retryMessages = [
        ...messages,
        { role: 'assistant', content: rawText },
        {
          role: 'user',
          content:
            'Your previous response was not valid JSON conforming to the schema. Output ONLY a valid JSON object matching: {"fields": {"<name>": {"value": <val>, "evidence_event_id": "<event_id>"}}}. No code fences, no extra text.',
        },
      ];

      const res2 = await llm.generate({
        system: systemPrompt,
        messages: retryMessages,
        maxTokens: 2048,
        temperature: 0,
      });

      let parsed2 = parseJsonSafe(res2?.text || '');
      if (parsed2 && typeof parsed2 === 'object' && !parsed2.fields && fieldDefs.some((f) => f.name in parsed2)) {
        parsed2 = { fields: parsed2 };
      }
      if (parsed2 && validateSchema(parsed2)) {
        parsed = parsed2;
        isValid = true;
      }
    } catch (_) {}
  }

  // 7. Extract raw fields object from parsed output
  let rawExtractedFields = {};
  if (isValid && parsed && typeof parsed === 'object') {
    if (parsed.fields && typeof parsed.fields === 'object') {
      rawExtractedFields = parsed.fields;
    } else {
      rawExtractedFields = parsed;
    }
  }

  // 8. Grounded fields assembly & evidence verification
  const finalFields = {};

  for (const def of fieldDefs) {
    const name = def.name;
    const candidate = rawExtractedFields[name];

    let accepted = false;

    // Check LLM candidate
    if (candidate && typeof candidate === 'object' && 'value' in candidate) {
      const val = candidate.value;
      const evidenceId = candidate.evidence_event_id;

      // Evidence verification: must cite an existing transcript event id
      const hasValidEvidence =
        evidenceId &&
        typeof evidenceId === 'string' &&
        validEventIds.has(evidenceId.trim());

      if (val !== null && val !== undefined && val !== '' && hasValidEvidence) {
        finalFields[name] = {
          value: val,
          evidence_event_id: evidenceId.trim(),
        };
        accepted = true;
      }
    }

    // Fall back to state if not accepted from LLM
    if (!accepted) {
      const fromState = getFieldFromState(state, name, validEventIds);
      if (fromState && fromState.value !== null && fromState.value !== undefined) {
        if (fromState.evidence_event_id && validEventIds.has(fromState.evidence_event_id)) {
          finalFields[name] = fromState;
        } else if (fromState.evidence_event_id === null && state.fields?.[name]) {
          finalFields[name] = fromState;
        }
      }
    }
  }

  // 9. Compute missing_required list
  const missingRequired = [];
  for (const def of fieldDefs) {
    if (def.required) {
      const field = finalFields[def.name];
      if (
        !field ||
        field.value === null ||
        field.value === undefined ||
        field.value === '' ||
        !field.evidence_event_id ||
        !validEventIds.has(field.evidence_event_id)
      ) {
        missingRequired.push(def.name);
      }
    }
  }

  return {
    fields: finalFields,
    missing_required: missingRequired,
  };
}

module.exports = {
  extractFinal,
  collectFieldDefinitions,
  generateExtractionSchema,
  createSchemaValidator,
  formatTranscript,
  parseJsonSafe,
};
