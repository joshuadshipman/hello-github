'use strict';

const crypto = require('crypto');

/**
 * Canonical 20 required properties defined in handoff_package.schema.json
 * (OMNI-FND-014 / omnichannel handoff package contract).
 */
const REQUIRED_SECTIONS = Object.freeze([
  'handoff_id',
  'tenant_id',
  'conversation_id',
  'created_at',
  'customer_identity',
  'verification_state',
  'transcript',
  'interaction_summary',
  'intent',
  'sentiment',
  'urgency',
  'risk_flags',
  'collected_information',
  'actions_attempted',
  'action_receipts',
  'action_failures',
  'knowledge_evidence',
  'recommended_next_step',
  'escalation_reason',
  'callback',
]);

const VALID_VERIFICATION_STATES = new Set(['UNVERIFIED', 'PARTIAL', 'VERIFIED']);
const HANDOFF_ID_RE = /^hnd_[a-zA-Z0-9]+$/;

let contractValidate = null;
try {
  // Gracefully integrate with omnichannel contracts validator if available
  const contractsValidateModule = require('../contracts/validate');
  if (typeof contractsValidateModule.assertValid === 'function') {
    contractValidate = contractsValidateModule.assertValid;
  }
} catch (_) {
  contractValidate = null;
}

function makeError(code, message) {
  const err = new Error(message || code);
  err.code = code;
  return err;
}

function makeNotFoundError() {
  return makeError('NOT_FOUND', 'conversation not found');
}

/**
 * Generates a valid handoff ID matching ^hnd_[a-zA-Z0-9]+$.
 * Schema forbids multiple underscores.
 */
function generateHandoffId() {
  const rand = crypto.randomBytes(6).toString('hex');
  return `hnd_${Date.now().toString(36)}${rand}`;
}

function isMessageEvent(evt) {
  if (!evt || typeof evt !== 'object') return false;
  const type = String(evt.type || evt.event_type || evt.kind || '').toLowerCase();
  return type === 'message' || type === 'speech' || type === 'user_message' || type === 'agent_message' || type === 'chat';
}

function eventTimestamp(evt) {
  if (!evt || typeof evt !== 'object') return 0;
  const ts = evt.timestamp || evt.created_at || evt.ts || evt.at;
  if (ts == null) return 0;
  const parsed = typeof ts === 'number' ? ts : Date.parse(ts);
  return Number.isFinite(parsed) ? parsed : 0;
}

function normalizeTranscriptEntry(evt) {
  if (!evt || typeof evt !== 'object') return null;
  const speaker = evt.speaker || evt.role || evt.author || 'unknown';
  let text = evt.text != null ? evt.text : (evt.content != null ? evt.content : evt.message);
  if (text == null && evt.payload && typeof evt.payload === 'object') {
    text = evt.payload.text || evt.payload.message || null;
  }
  const rawTs = evt.timestamp || evt.created_at || evt.ts || evt.at;
  let timestamp = null;
  if (rawTs != null) {
    if (typeof rawTs === 'string') {
      timestamp = rawTs;
    } else if (typeof rawTs === 'number' && Number.isFinite(rawTs)) {
      timestamp = new Date(rawTs).toISOString();
    }
  }
  if (!timestamp) {
    timestamp = new Date().toISOString();
  }

  return {
    speaker: String(speaker),
    text: text == null ? '' : String(text),
    timestamp: String(timestamp),
  };
}

function collectEvidenceRefs(events) {
  const refs = [];
  const seen = new Set();
  for (const evt of events) {
    if (!evt || typeof evt !== 'object') continue;
    const evidence = evt.evidence_refs || evt.evidenceRefs || evt.knowledge_evidence;
    if (!Array.isArray(evidence)) continue;
    for (const ref of evidence) {
      if (ref == null) continue;
      let objRef = null;
      if (typeof ref === 'string' && ref.trim().length > 0) {
        objRef = { source_id: ref.trim() };
      } else if (typeof ref === 'object' && !Array.isArray(ref)) {
        objRef = Object.assign({}, ref);
      }
      if (!objRef) continue;
      const key = JSON.stringify(objRef);
      if (seen.has(key)) continue;
      seen.add(key);
      refs.push(objRef);
    }
  }
  return refs;
}

async function safeList(store, tenantId, conversationId) {
  if (!store || typeof store !== 'object') return [];
  try {
    let result = null;
    if (typeof store.list === 'function') {
      result = await store.list(tenantId, conversationId);
    } else if (typeof store.listByConversation === 'function') {
      result = await store.listByConversation(tenantId, conversationId);
    } else if (typeof store.find === 'function') {
      result = await store.find(tenantId, conversationId);
    }
    return Array.isArray(result) ? result : [];
  } catch (_) {
    return [];
  }
}

async function safeGet(store, tenantId, conversationId) {
  if (!store || typeof store !== 'object') return null;
  try {
    let result = null;
    if (typeof store.get === 'function') {
      result = await store.get(tenantId, conversationId);
    } else if (typeof store.findByConversation === 'function') {
      result = await store.findByConversation(tenantId, conversationId);
    } else if (typeof store.findById === 'function') {
      result = await store.findById(conversationId);
    }
    return (result && typeof result === 'object') ? result : null;
  } catch (_) {
    return null;
  }
}

function assertValidHandoffPackage(pkg) {
  if (!pkg || typeof pkg !== 'object' || Array.isArray(pkg)) {
    throw makeError('VALIDATION_FAILED', 'Handoff package must be a non-null object');
  }

  // Strictly assert all 20 required properties from handoff_package.schema.json
  for (const field of REQUIRED_SECTIONS) {
    if (!(field in pkg)) {
      throw makeError('VALIDATION_FAILED', `Missing required field: ${field}`);
    }
  }

  // Enforce additionalProperties: false on enumerable properties
  const allowedSet = new Set(REQUIRED_SECTIONS);
  for (const key of Object.keys(pkg)) {
    if (!allowedSet.has(key)) {
      throw makeError('VALIDATION_FAILED', `Unexpected property not allowed by schema: ${key}`);
    }
  }

  if (typeof pkg.handoff_id !== 'string' || !HANDOFF_ID_RE.test(pkg.handoff_id)) {
    throw makeError('VALIDATION_FAILED', `Invalid handoff_id: ${pkg.handoff_id}`);
  }

  if (typeof pkg.tenant_id !== 'string' || pkg.tenant_id.trim() === '') {
    throw makeError('VALIDATION_FAILED', 'tenant_id must be a non-empty string');
  }

  if (typeof pkg.conversation_id !== 'string' || pkg.conversation_id.trim() === '') {
    throw makeError('VALIDATION_FAILED', 'conversation_id must be a non-empty string');
  }

  if (typeof pkg.created_at !== 'string' || Number.isNaN(Date.parse(pkg.created_at))) {
    throw makeError('VALIDATION_FAILED', 'created_at must be a valid ISO-8601 date string');
  }

  if (!pkg.customer_identity || typeof pkg.customer_identity !== 'object' || Array.isArray(pkg.customer_identity)) {
    throw makeError('VALIDATION_FAILED', 'customer_identity must be an object');
  }

  if (typeof pkg.verification_state !== 'string' || !VALID_VERIFICATION_STATES.has(pkg.verification_state)) {
    throw makeError('VALIDATION_FAILED', `verification_state must be one of: UNVERIFIED, PARTIAL, VERIFIED`);
  }

  if (!Array.isArray(pkg.transcript)) {
    throw makeError('VALIDATION_FAILED', 'transcript must be an array');
  }
  for (const item of pkg.transcript) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      throw makeError('VALIDATION_FAILED', 'transcript items must be objects');
    }
  }

  const stringFields = [
    'interaction_summary',
    'intent',
    'sentiment',
    'urgency',
    'recommended_next_step',
    'escalation_reason',
  ];
  for (const sf of stringFields) {
    if (typeof pkg[sf] !== 'string' || pkg[sf].trim().length === 0) {
      throw makeError('VALIDATION_FAILED', `${sf} must be a non-empty string`);
    }
  }

  if (!Array.isArray(pkg.risk_flags)) {
    throw makeError('VALIDATION_FAILED', 'risk_flags must be an array');
  }
  for (const rf of pkg.risk_flags) {
    if (typeof rf !== 'string') {
      throw makeError('VALIDATION_FAILED', 'risk_flags items must be strings');
    }
  }

  if (!pkg.collected_information || typeof pkg.collected_information !== 'object' || Array.isArray(pkg.collected_information)) {
    throw makeError('VALIDATION_FAILED', 'collected_information must be an object');
  }

  const arrayObjectFields = ['actions_attempted', 'action_receipts', 'action_failures', 'knowledge_evidence'];
  for (const aof of arrayObjectFields) {
    if (!Array.isArray(pkg[aof])) {
      throw makeError('VALIDATION_FAILED', `${aof} must be an array`);
    }
    for (const item of pkg[aof]) {
      if (!item || typeof item !== 'object' || Array.isArray(item)) {
        throw makeError('VALIDATION_FAILED', `${aof} items must be objects`);
      }
    }
  }

  if (pkg.callback !== null) {
    if (!pkg.callback || typeof pkg.callback !== 'object' || Array.isArray(pkg.callback)) {
      throw makeError('VALIDATION_FAILED', 'callback must be null or an object');
    }
    if (typeof pkg.callback.number !== 'string' || pkg.callback.number.trim().length === 0) {
      throw makeError('VALIDATION_FAILED', 'callback.number must be a non-empty string');
    }
    for (const k of Object.keys(pkg.callback)) {
      if (k !== 'number' && k !== 'preferred_time') {
        throw makeError('VALIDATION_FAILED', `callback has unexpected property: ${k}`);
      }
    }
    if ('preferred_time' in pkg.callback && pkg.callback.preferred_time !== null && typeof pkg.callback.preferred_time !== 'string') {
      throw makeError('VALIDATION_FAILED', 'callback.preferred_time must be string or null');
    }
  }

  // If contracts/validate is present and configured, also run schema validation through it
  if (contractValidate) {
    contractValidate('handoff_package', pkg);
  }
}

function emptyPackage(tenantCtx, conversationId, escalationReason) {
  const tenantId = tenantCtx && (tenantCtx.tenantId != null ? tenantCtx.tenantId : tenantCtx.tenant_id);
  const validTenantId = tenantId != null ? String(tenantId) : null;
  const reason = escalationReason != null && String(escalationReason).trim().length > 0
    ? String(escalationReason).trim()
    : 'HUMAN_REQUEST';

  const pkg = {
    handoff_id: null,
    tenant_id: validTenantId,
    conversation_id: conversationId != null ? String(conversationId) : null,
    created_at: new Date().toISOString(),
    customer_identity: {},
    verification_state: 'UNVERIFIED',
    transcript: [],
    interaction_summary: `Escalation requested: ${reason}`,
    intent: 'GENERAL_INQUIRY',
    sentiment: 'NEUTRAL',
    urgency: 'MEDIUM',
    risk_flags: [],
    collected_information: {},
    actions_attempted: [],
    action_receipts: [],
    action_failures: [],
    knowledge_evidence: [],
    recommended_next_step: 'Review conversation transcript and contact customer.',
    escalation_reason: reason,
    callback: null,
  };

  return pkg;
}

async function buildHandoffPackage(tenantCtx, conversationId, options) {
  if (!tenantCtx || typeof tenantCtx !== 'object') {
    throw makeError('INVALID_ARGUMENT', 'tenantCtx is required');
  }

  const tenantId = tenantCtx.tenantId != null ? tenantCtx.tenantId : tenantCtx.tenant_id;
  if (!tenantId || typeof tenantId !== 'string' || tenantId.trim() === '') {
    throw makeError('INVALID_ARGUMENT', 'tenantCtx.tenantId is required');
  }

  if (!conversationId || typeof conversationId !== 'string' || conversationId.trim() === '') {
    throw makeError('INVALID_ARGUMENT', 'conversationId is required');
  }

  const opts = options || {};
  const escalationReason = opts.escalationReason != null && String(opts.escalationReason).trim().length > 0
    ? String(opts.escalationReason).trim()
    : 'HUMAN_REQUEST';

  const repos = tenantCtx.repos || {};

  const conversation = await safeGet(repos.conversations, tenantId, conversationId);
  if (!conversation) {
    throw makeNotFoundError();
  }

  const pkg = emptyPackage(tenantCtx, conversationId, escalationReason);

  // Process and order events chronologically for transcript and evidence
  const events = await safeList(repos.events, tenantId, conversationId);
  const orderedEvents = events
    .slice()
    .sort((a, b) => eventTimestamp(a) - eventTimestamp(b));

  pkg.transcript = orderedEvents
    .filter(isMessageEvent)
    .map(normalizeTranscriptEntry)
    .filter((entry) => entry !== null);

  pkg.knowledge_evidence = collectEvidenceRefs(orderedEvents);

  // Retrieve customer identity details
  const customer = (await safeGet(repos.customers, tenantId, conversationId)) || opts.customer || null;
  if (customer && typeof customer === 'object') {
    pkg.customer_identity = Object.assign({}, customer);
    if (customer.verification_state && VALID_VERIFICATION_STATES.has(customer.verification_state)) {
      pkg.verification_state = customer.verification_state;
    } else if (customer.verified === true || customer.is_verified === true) {
      pkg.verification_state = 'VERIFIED';
    }
  }

  // Retrieve workflow state (retained non-enumerably for backwards compatibility)
  const workflowState = await safeGet(repos.workflowStates, tenantId, conversationId);

  // Actions, receipts, failures
  const actionsAttempted = await safeList(repos.actions, tenantId, conversationId);
  pkg.actions_attempted = actionsAttempted.filter((a) => a && typeof a === 'object');

  const receipts = await safeList(repos.actionReceipts, tenantId, conversationId);
  pkg.action_receipts = receipts.filter((r) => r && typeof r === 'object');

  const failures = await safeList(repos.actionFailures, tenantId, conversationId);
  pkg.action_failures = failures.filter((f) => f && typeof f === 'object');

  // Callback details
  const callback = (await safeGet(repos.callbacks, tenantId, conversationId)) || opts.callback || null;
  if (callback && typeof callback === 'object' && callback.number) {
    pkg.callback = {
      number: String(callback.number),
      preferred_time: callback.preferred_time != null ? String(callback.preferred_time) : null,
    };
  } else {
    pkg.callback = null;
  }

  // Risk flags
  if (conversation.risk_flags && Array.isArray(conversation.risk_flags)) {
    pkg.risk_flags = conversation.risk_flags
      .filter((rf) => rf != null)
      .map((rf) => String(rf));
  } else if (Array.isArray(opts.riskFlags)) {
    pkg.risk_flags = opts.riskFlags.filter((rf) => rf != null).map((rf) => String(rf));
  }

  // Collected information
  if (conversation.collected_information && typeof conversation.collected_information === 'object' && !Array.isArray(conversation.collected_information)) {
    pkg.collected_information = Object.assign({}, conversation.collected_information);
  } else if (opts.collectedInformation && typeof opts.collectedInformation === 'object') {
    pkg.collected_information = Object.assign({}, opts.collectedInformation);
  }

  // Interaction summary, intent, sentiment, urgency, recommended next step
  if (opts.interactionSummary && typeof opts.interactionSummary === 'string' && opts.interactionSummary.trim().length > 0) {
    pkg.interaction_summary = opts.interactionSummary.trim();
  } else if (conversation.summary && typeof conversation.summary === 'string' && conversation.summary.trim().length > 0) {
    pkg.interaction_summary = conversation.summary.trim();
  } else if (pkg.transcript.length > 0) {
    const lastMsg = pkg.transcript[pkg.transcript.length - 1];
    pkg.interaction_summary = `Customer interaction escalated (${escalationReason}). Last message: "${lastMsg.text.slice(0, 80)}"`;
  }

  if (opts.intent && typeof opts.intent === 'string' && opts.intent.trim().length > 0) {
    pkg.intent = opts.intent.trim();
  } else if (conversation.intent && typeof conversation.intent === 'string' && conversation.intent.trim().length > 0) {
    pkg.intent = conversation.intent.trim();
  }

  if (opts.sentiment && typeof opts.sentiment === 'string' && opts.sentiment.trim().length > 0) {
    pkg.sentiment = opts.sentiment.trim();
  } else if (conversation.sentiment && typeof conversation.sentiment === 'string' && conversation.sentiment.trim().length > 0) {
    pkg.sentiment = conversation.sentiment.trim();
  }

  if (opts.urgency && typeof opts.urgency === 'string' && opts.urgency.trim().length > 0) {
    pkg.urgency = opts.urgency.trim();
  } else if (conversation.urgency && typeof conversation.urgency === 'string' && conversation.urgency.trim().length > 0) {
    pkg.urgency = conversation.urgency.trim();
  } else if (escalationReason === 'EMERGENCY' || escalationReason === 'INJURY' || escalationReason === 'LEGAL') {
    pkg.urgency = 'CRITICAL';
  }

  if (opts.recommendedNextStep && typeof opts.recommendedNextStep === 'string' && opts.recommendedNextStep.trim().length > 0) {
    pkg.recommended_next_step = opts.recommendedNextStep.trim();
  } else if (conversation.recommended_next_step && typeof conversation.recommended_next_step === 'string' && conversation.recommended_next_step.trim().length > 0) {
    pkg.recommended_next_step = conversation.recommended_next_step.trim();
  }

  pkg.handoff_id = generateHandoffId();

  // Provide non-enumerable getters for backward compatibility without violating additionalProperties: false
  Object.defineProperty(pkg, 'customer', {
    get() { return pkg.customer_identity; },
    enumerable: false,
    configurable: true,
  });

  Object.defineProperty(pkg, 'workflow_state', {
    value: workflowState || null,
    writable: true,
    enumerable: false,
    configurable: true,
  });

  Object.defineProperty(pkg, 'metadata', {
    value: (opts && opts.metadata && typeof opts.metadata === 'object') ? opts.metadata : {},
    writable: true,
    enumerable: false,
    configurable: true,
  });

  // Verify against canonical handoff_package schema specification
  assertValidHandoffPackage(pkg);

  // Persistence handler
  if (repos.handoffs && typeof repos.handoffs === 'object') {
    if (typeof repos.handoffs.put === 'function') {
      await repos.handoffs.put(tenantId, pkg.handoff_id, pkg);
    } else if (typeof repos.handoffs.save === 'function') {
      await repos.handoffs.save(tenantId, pkg.handoff_id, pkg);
    } else if (typeof repos.handoffs.insert === 'function') {
      await repos.handoffs.insert(tenantId, pkg.handoff_id, pkg);
    } else if (typeof repos.handoffs.create === 'function') {
      await repos.handoffs.create(tenantId, pkg.handoff_id, pkg);
    }
  }

  return pkg;
}

module.exports = {
  buildHandoffPackage,
  REQUIRED_SECTIONS,
  generateHandoffId,
  emptyPackage,
  assertValidHandoffPackage,
};
