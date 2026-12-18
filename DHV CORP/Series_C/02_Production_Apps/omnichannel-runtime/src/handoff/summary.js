'use strict';

/**
 * Interaction summary generator.
 *
 * Produces a deterministic, fact-preserving summary of at most 600 characters
 * from an event log and workflow state. Every fact in the summary originates
 * from a deterministic template. An optional LLM polish step may rewrite the
 * prose, but it can never drop a templated fact: if any field value or action
 * receipt outcome is missing from the polished text, the template is returned.
 *
 * This module intentionally performs no I/O: it does not require any
 * repository, clock, or network module.
 *
 * Pass 6 (enterprise red-team / NTLB / revenue conversion hardening):
 * - Bounded scan caps keep sub-50ms latency deterministic against adversarial
 *   event logs / field maps of unbounded size (NTLB-style amplification).
 * - Outcome extraction understands Stripe/Gumroad checkout and Twilio
 *   dispatch receipt shapes (error/result.ok fields), not just outcome/status,
 *   so a declined charge or failed send surfaces instead of collapsing to
 *   "unknown".
 * - Forbidden key filtering on collectedFields prevents __proto__/constructor
 *   style keys from being read back out as summary facts.
 * - truncate() never splits a UTF-16 surrogate pair, so emoji/astral-plane
 *   input can't corrupt the summary with a lone surrogate.
 */

const MAX_SUMMARY_LENGTH = 600;

const DEFAULT_OPEN_ITEM = 'none';

// Pass 6: bounds that keep processing deterministic and sub-50ms even when
// an adversary (or a buggy upstream channel) hands us an unbounded event log,
// field map, or open-items list.
const MAX_EVENTS_SCANNED = 500;
const MAX_FIELDS = 50;
const MAX_ACTIONS = 50;
const MAX_OPEN_ITEMS = 50;
const MAX_FIELD_VALUE_LENGTH = 200;

const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

function isObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function asArray(value) {
  if (Array.isArray(value)) {
    return value;
  }
  if (value === undefined || value === null) {
    return [];
  }
  return [value];
}

function toText(value) {
  if (value === undefined || value === null) {
    return '';
  }
  if (typeof value === 'string') {
    return value;
  }
  if (typeof value === 'number' || typeof value === 'boolean' || typeof value === 'bigint') {
    return String(value);
  }
  if (value instanceof Date) {
    return value.toISOString();
  }
  try {
    return JSON.stringify(value);
  } catch (err) {
    return String(value);
  }
}

function normalizeWhitespace(text) {
  return String(text).replace(/\s+/g, ' ').trim();
}

function isHighSurrogate(code) {
  return typeof code === 'number' && code >= 0xd800 && code <= 0xdbff;
}

function truncate(text, limit) {
  const normalized = normalizeWhitespace(text);
  if (normalized.length <= limit) {
    return normalized;
  }
  if (limit <= 1) {
    return normalized.slice(0, limit);
  }
  let cut = limit - 1;
  // Pass 6 red-team: never slice between a UTF-16 surrogate pair (e.g. an
  // emoji), which would otherwise leave a lone, invalid surrogate in output.
  if (cut > 0 && isHighSurrogate(normalized.charCodeAt(cut - 1))) {
    cut -= 1;
  }
  return normalized.slice(0, cut).trimEnd() + '…';
}

function readFieldValue(field) {
  if (isObject(field)) {
    if (Object.prototype.hasOwnProperty.call(field, 'value')) {
      return field.value;
    }
    if (Object.prototype.hasOwnProperty.call(field, 'text')) {
      return field.text;
    }
    if (Object.prototype.hasOwnProperty.call(field, 'label')) {
      return field.label;
    }
  }
  return field;
}

function readFieldName(field, index) {
  if (isObject(field)) {
    if (typeof field.name === 'string' && field.name.length > 0 && !FORBIDDEN_KEYS.has(field.name)) {
      return field.name;
    }
    if (typeof field.key === 'string' && field.key.length > 0 && !FORBIDDEN_KEYS.has(field.key)) {
      return field.key;
    }
    if (typeof field.label === 'string' && field.label.length > 0) {
      return field.label;
    }
  }
  return `field_${index + 1}`;
}

function collectFields(workflowState) {
  const state = isObject(workflowState) ? workflowState : {};
  const rawFields = state.collectedFields !== undefined
    ? state.collectedFields
    : state.fields !== undefined
      ? state.fields
      : state.collected;

  const fields = [];
  if (Array.isArray(rawFields)) {
    for (let index = 0; index < rawFields.length && fields.length < MAX_FIELDS; index++) {
      const field = rawFields[index];
      const value = readFieldValue(field);
      if (value === undefined || value === null || value === '') {
        continue;
      }
      fields.push({ name: readFieldName(field, index), value: truncate(toText(value), MAX_FIELD_VALUE_LENGTH) });
    }
  } else if (isObject(rawFields)) {
    const keys = Object.keys(rawFields);
    for (let i = 0; i < keys.length && fields.length < MAX_FIELDS; i++) {
      const key = keys[i];
      // Pass 6 red-team: never read back a prototype-pollution-style key as a fact.
      if (FORBIDDEN_KEYS.has(key)) {
        continue;
      }
      const value = rawFields[key];
      if (value === undefined || value === null || value === '') {
        continue;
      }
      fields.push({ name: key, value: truncate(toText(value), MAX_FIELD_VALUE_LENGTH) });
    }
  }
  return fields;
}

// Pass 6: recognizes Stripe/Gumroad checkout and Twilio dispatch receipt
// shapes so a declined charge, bounced sale, or failed send is reported as
// its real outcome instead of collapsing to "unknown".
function extractOutcome(event) {
  if (event.outcome !== undefined && event.outcome !== null && event.outcome !== '') {
    return event.outcome;
  }
  if (isObject(event.receipt)) {
    if (event.receipt.outcome !== undefined) {
      return event.receipt.outcome;
    }
    if (event.receipt.status !== undefined) {
      return event.receipt.status;
    }
    if (event.receipt.error !== undefined) {
      return event.receipt.error;
    }
  }
  if (event.status !== undefined && event.status !== null && event.status !== '') {
    return event.status;
  }
  if (event.error !== undefined && event.error !== null && event.error !== '') {
    return event.error;
  }
  if (isObject(event.result)) {
    if (event.result.status !== undefined) {
      return event.result.status;
    }
    if (event.result.ok === false) {
      return 'failed';
    }
    if (event.result.ok === true) {
      return 'success';
    }
  }
  return undefined;
}

function collectActions(events) {
  const actions = [];
  const list = asArray(events).slice(0, MAX_EVENTS_SCANNED);
  for (const event of list) {
    if (actions.length >= MAX_ACTIONS) {
      break;
    }
    if (!isObject(event)) {
      continue;
    }
    const type = typeof event.type === 'string' ? event.type.toLowerCase() : '';
    const isAction = type === 'action' || type === 'action_result' || type === 'receipt' ||
      event.action !== undefined || event.receipt !== undefined || event.outcome !== undefined ||
      event.result !== undefined;
    if (!isAction) {
      continue;
    }

    const actionName = event.action !== undefined
      ? event.action
      : event.name !== undefined
        ? event.name
        : event.type !== undefined
          ? event.type
          : 'action';

    let outcome = extractOutcome(event);
    if (outcome === undefined) {
      outcome = 'unknown';
    }

    actions.push({ action: toText(actionName), outcome: toText(outcome) });
  }
  return actions;
}

function collectOpenItems(workflowState) {
  const state = isObject(workflowState) ? workflowState : {};
  const raw = state.openItems !== undefined
    ? state.openItems
    : state.open_items !== undefined
      ? state.open_items
      : state.pending;

  const items = [];
  for (const item of asArray(raw)) {
    if (items.length >= MAX_OPEN_ITEMS) {
      break;
    }
    if (item === undefined || item === null || item === '') {
      continue;
    }
    if (isObject(item)) {
      const label = item.label !== undefined
        ? item.label
        : item.name !== undefined
          ? item.name
          : item.title !== undefined
            ? item.title
            : item.id;
      if (label !== undefined && label !== null && label !== '') {
        items.push(toText(label));
      }
      continue;
    }
    items.push(toText(item));
  }
  return items;
}

function collectWho(workflowState, events) {
  const state = isObject(workflowState) ? workflowState : {};
  const candidates = [
    state.who,
    state.actor,
    state.owner,
    state.assignee,
    state.user,
    state.customer,
  ];
  for (const candidate of candidates) {
    if (candidate !== undefined && candidate !== null && candidate !== '') {
      return toText(candidate);
    }
  }
  for (const event of asArray(events).slice(0, MAX_EVENTS_SCANNED)) {
    if (isObject(event) && event.actor !== undefined && event.actor !== null && event.actor !== '') {
      return toText(event.actor);
    }
  }
  return 'unknown';
}

function collectWhy(workflowState, events) {
  const state = isObject(workflowState) ? workflowState : {};
  const candidates = [
    state.why,
    state.reason,
    state.intent,
    state.purpose,
    state.goal,
  ];
  for (const candidate of candidates) {
    if (candidate !== undefined && candidate !== null && candidate !== '') {
      return toText(candidate);
    }
  }
  for (const event of asArray(events).slice(0, MAX_EVENTS_SCANNED)) {
    if (isObject(event) && event.reason !== undefined && event.reason !== null && event.reason !== '') {
      return toText(event.reason);
    }
  }
  return 'unspecified';
}

function computeSourceEventRange(events) {
  const list = asArray(events);
  if (list.length === 0) {
    return { start: null, end: null };
  }
  const first = list[0];
  const last = list[list.length - 1];
  const start = isObject(first) && first.id !== undefined ? first.id : 0;
  const end = isObject(last) && last.id !== undefined ? last.id : list.length - 1;
  return { start, end };
}

function buildTemplate(events, workflowState) {
  const who = collectWho(workflowState, events);
  const why = collectWhy(workflowState, events);
  const fields = collectFields(workflowState);
  const actions = collectActions(events);
  const openItems = collectOpenItems(workflowState);

  const parts = [];
  parts.push(`Who: ${who}.`);
  parts.push(`Why: ${why}.`);

  if (fields.length > 0) {
    parts.push(`Collected: ${fields.map((f) => `${f.name}=${f.value}`).join('; ')}.`);
  } else {
    parts.push('Collected: none.');
  }

  if (actions.length > 0) {
    parts.push(`Actions: ${actions.map((a) => `${a.action} -> ${a.outcome}`).join('; ')}.`);
  } else {
    parts.push('Actions: none.');
  }

  if (openItems.length > 0) {
    parts.push(`Open: ${openItems.join('; ')}.`);
  } else {
    parts.push(`Open: ${DEFAULT_OPEN_ITEM}.`);
  }

  return {
    text: truncate(parts.join(' '), MAX_SUMMARY_LENGTH),
    facts: {
      who,
      why,
      fields,
      actions,
      openItems,
    },
  };
}

function factPresent(text, fact) {
  if (fact === undefined || fact === null || fact === '') {
    return true;
  }
  return text.includes(String(fact));
}

function polishPreservesFacts(polished, facts) {
  if (typeof polished !== 'string' || polished.length === 0) {
    return false;
  }
  if (!factPresent(polished, facts.who)) {
    return false;
  }
  if (!factPresent(polished, facts.why)) {
    return false;
  }
  for (const field of facts.fields) {
    if (!factPresent(polished, field.value)) {
      return false;
    }
  }
  for (const action of facts.actions) {
    if (!factPresent(polished, action.outcome)) {
      return false;
    }
  }
  for (const item of facts.openItems) {
    if (!factPresent(polished, item)) {
      return false;
    }
  }
  return true;
}

function summarize(events, workflowState, options) {
  const opts = isObject(options) ? options : {};
  const template = buildTemplate(events, workflowState);
  const sourceEventRange = computeSourceEventRange(events);

  let text = template.text;

  if (typeof opts.llm === 'function') {
    let polished;
    try {
      polished = opts.llm(template.text, {
        events: asArray(events),
        workflowState: isObject(workflowState) ? workflowState : {},
        facts: template.facts,
      });
    } catch (err) {
      polished = undefined;
    }

    if (typeof polished === 'string' && polishPreservesFacts(polished, template.facts)) {
      text = truncate(polished, MAX_SUMMARY_LENGTH);
    }
  }

  return { text, source_event_range: sourceEventRange };
}

module.exports = {
  summarize,
  MAX_SUMMARY_LENGTH,
  MAX_EVENTS_SCANNED,
  MAX_FIELDS,
  MAX_ACTIONS,
  MAX_OPEN_ITEMS,
};
