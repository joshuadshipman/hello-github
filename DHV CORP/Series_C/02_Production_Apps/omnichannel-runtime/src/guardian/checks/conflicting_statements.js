'use strict';

/**
 * OMNI-GRD-004
 * Guardian check: conflicting customer statements.
 *
 * Detects a workflow field whose value changed between two customer events
 * without a later confirmation. While the workflow is open, the check emits a
 * REPAIR action asking the operator to confirm the value, citing both event
 * ids. After the workflow is closed, the check emits a REVIEW action.
 */

const CHECK_ID = 'OMNI-GRD-004';
const CHECK_NAME = 'conflicting_statements';

const CUSTOMER_EVENT_TYPES = new Set([
  'customer_message',
  'customer_email',
  'customer_call',
  'customer_chat',
  'customer_form',
  'customer_statement',
  'customer_update',
]);

const CONFIRMATION_EVENT_TYPES = new Set([
  'customer_confirmation',
  'customer_confirm',
  'confirmation',
  'confirm',
  'customer_verified',
  'verified',
]);

const CLOSED_STATUSES = new Set([
  'closed',
  'resolved',
  'cancelled',
  'canceled',
  'completed',
  'done',
  'archived',
]);

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function toArray(value) {
  if (value === undefined || value === null) {
    return [];
  }
  return Array.isArray(value) ? value : [value];
}

function normalizeString(value) {
  if (value === undefined || value === null) {
    return '';
  }
  return String(value).trim();
}

function normalizeEventType(event) {
  if (!isPlainObject(event)) {
    return '';
  }
  return normalizeString(
    event.type ||
      event.event_type ||
      event.eventType ||
      event.kind ||
      event.category
  ).toLowerCase();
}

function normalizeEventId(event, index) {
  if (!isPlainObject(event)) {
    return `event-${index}`;
  }
  const id =
    event.id ||
    event.event_id ||
    event.eventId ||
    event.message_id ||
    event.messageId ||
    event.uuid;
  const normalized = normalizeString(id);
  return normalized || `event-${index}`;
}

function normalizeTimestamp(event) {
  if (!isPlainObject(event)) {
    return null;
  }
  const raw =
    event.timestamp ||
    event.created_at ||
    event.createdAt ||
    event.occurred_at ||
    event.occurredAt ||
    event.time ||
    event.date;
  if (raw === undefined || raw === null || raw === '') {
    return null;
  }
  if (raw instanceof Date) {
    const time = raw.getTime();
    return Number.isFinite(time) ? time : null;
  }
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    return raw;
  }
  const parsed = Date.parse(String(raw));
  return Number.isFinite(parsed) ? parsed : null;
}

function isCustomerEvent(event) {
  const type = normalizeEventType(event);
  if (!type) {
    return false;
  }
  if (CUSTOMER_EVENT_TYPES.has(type)) {
    return true;
  }
  return type.startsWith('customer_');
}

function isConfirmationEvent(event) {
  const type = normalizeEventType(event);
  if (!type) {
    return false;
  }
  if (CONFIRMATION_EVENT_TYPES.has(type)) {
    return true;
  }
  return type.includes('confirm') || type.includes('verif');
}

function isClosedWorkflow(workflow) {
  if (!isPlainObject(workflow)) {
    return false;
  }
  const status = normalizeString(
    workflow.status || workflow.state || workflow.phase
  ).toLowerCase();
  if (CLOSED_STATUSES.has(status)) {
    return true;
  }
  if (workflow.closed === true || workflow.is_closed === true || workflow.isClosed === true) {
    return true;
  }
  if (workflow.resolved === true || workflow.is_resolved === true || workflow.isResolved === true) {
    return true;
  }
  return false;
}

function getWorkflowEvents(workflow) {
  if (!isPlainObject(workflow)) {
    return [];
  }
  const candidates = [
    workflow.events,
    workflow.timeline,
    workflow.history,
    workflow.activities,
    workflow.messages,
  ];
  for (const candidate of candidates) {
    if (Array.isArray(candidate)) {
      return candidate;
    }
  }
  return [];
}

function getWorkflowFields(workflow) {
  if (!isPlainObject(workflow)) {
    return {};
  }
  const candidates = [
    workflow.fields,
    workflow.data,
    workflow.values,
    workflow.attributes,
    workflow.details,
  ];
  for (const candidate of candidates) {
    if (isPlainObject(candidate)) {
      return candidate;
    }
  }
  return {};
}

function getEventFieldValue(event, fieldName) {
  if (!isPlainObject(event)) {
    return { present: false, value: undefined };
  }
  const containers = [
    event.fields,
    event.data,
    event.values,
    event.attributes,
    event.details,
    event.payload,
    event.changes,
  ];
  for (const container of containers) {
    if (isPlainObject(container) && Object.prototype.hasOwnProperty.call(container, fieldName)) {
      return { present: true, value: container[fieldName] };
    }
  }
  if (Object.prototype.hasOwnProperty.call(event, fieldName)) {
    return { present: true, value: event[fieldName] };
  }
  return { present: false, value: undefined };
}

function stableSerialize(value) {
  if (value === undefined) {
    return 'undefined';
  }
  if (value === null) {
    return 'null';
  }
  if (typeof value === 'number') {
    if (Number.isNaN(value)) {
      return 'NaN';
    }
    return String(value);
  }
  if (typeof value === 'boolean' || typeof value === 'bigint') {
    return String(value);
  }
  if (typeof value === 'string') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map(stableSerialize).join(',')}]`;
  }
  if (isPlainObject(value)) {
    const keys = Object.keys(value).sort();
    return `{${keys.map((key) => `${JSON.stringify(key)}:${stableSerialize(value[key])}`).join(',')}}`;
  }
  return String(value);
}

function valuesEqual(a, b) {
  return stableSerialize(a) === stableSerialize(b);
}

function formatValue(value) {
  if (value === undefined) {
    return 'undefined';
  }
  if (value === null) {
    return 'null';
  }
  if (typeof value === 'string') {
    return value;
  }
  if (typeof value === 'number' || typeof value === 'boolean' || typeof value === 'bigint') {
    return String(value);
  }
  try {
    return JSON.stringify(value);
  } catch (error) {
    return String(value);
  }
}

function buildFinding(workflow, fieldName, first, second, closed) {
  const workflowId = normalizeString(
    workflow && (workflow.id || workflow.workflow_id || workflow.workflowId || workflow.case_id || workflow.caseId)
  ) || 'unknown-workflow';

  const firstEventId = normalizeEventId(first.event, first.index);
  const secondEventId = normalizeEventId(second.event, second.index);

  const firstValue = formatValue(first.value);
  const secondValue = formatValue(second.value);

  const action = closed ? 'REVIEW' : 'REPAIR';

  const message = closed
    ? `Workflow field "${fieldName}" changed from "${firstValue}" (event ${firstEventId}) to "${secondValue}" (event ${secondEventId}) without a later confirmation. Workflow is closed; review the conflicting statements.`
    : `Workflow field "${fieldName}" changed from "${firstValue}" (event ${firstEventId}) to "${secondValue}" (event ${secondEventId}) without a later confirmation. Ask the customer to confirm the correct value.`;

  return {
    check_id: CHECK_ID,
    check: CHECK_NAME,
    severity: closed ? 'medium' : 'high',
    action,
    workflow_id: workflowId,
    field: fieldName,
    first_event_id: firstEventId,
    second_event_id: secondEventId,
    first_value: first.value,
    second_value: second.value,
    message,
    citations: [firstEventId, secondEventId],
  };
}

function analyzeWorkflow(workflow) {
  const findings = [];
  if (!isPlainObject(workflow)) {
    return findings;
  }

  const events = getWorkflowEvents(workflow);
  if (events.length === 0) {
    return findings;
  }

  const fields = getWorkflowFields(workflow);
  const fieldNames = Object.keys(fields);
  if (fieldNames.length === 0) {
    return findings;
  }

  const closed = isClosedWorkflow(workflow);

  const indexedEvents = events.map((event, index) => ({
    event,
    index,
    timestamp: normalizeTimestamp(event),
    customer: isCustomerEvent(event),
    confirmation: isConfirmationEvent(event),
  }));

  const orderedEvents = indexedEvents
    .map((entry, originalIndex) => ({ ...entry, originalIndex }))
    .sort((a, b) => {
      if (a.timestamp !== null && b.timestamp !== null && a.timestamp !== b.timestamp) {
        return a.timestamp - b.timestamp;
      }
      if (a.timestamp !== null && b.timestamp === null) {
        return -1;
      }
      if (a.timestamp === null && b.timestamp !== null) {
        return 1;
      }
      return a.originalIndex - b.originalIndex;
    });

  for (const fieldName of fieldNames) {
    let previous = null;
    let conflict = null;

    for (const entry of orderedEvents) {
      if (entry.confirmation) {
        previous = null;
        conflict = null;
        continue;
      }

      if (!entry.customer) {
        continue;
      }

      const extracted = getEventFieldValue(entry.event, fieldName);
      if (!extracted.present) {
        continue;
      }

      if (previous === null) {
        previous = {
          event: entry.event,
          index: entry.index,
          value: extracted.value,
        };
        continue;
      }

      if (!valuesEqual(previous.value, extracted.value)) {
        conflict = {
          first: previous,
          second: {
            event: entry.event,
            index: entry.index,
            value: extracted.value,
          },
        };
        previous = {
          event: entry.event,
          index: entry.index,
          value: extracted.value,
        };
        continue;
      }

      previous = {
        event: entry.event,
        index: entry.index,
        value: extracted.value,
      };
    }

    if (conflict) {
      findings.push(
        buildFinding(workflow, fieldName, conflict.first, conflict.second, closed)
      );
    }
  }

  return findings;
}

function run(input) {
  const workflows = [];
  if (Array.isArray(input)) {
    workflows.push(...input);
  } else if (isPlainObject(input)) {
    if (Array.isArray(input.workflows)) {
      workflows.push(...input.workflows);
    } else if (Array.isArray(input.cases)) {
      workflows.push(...input.cases);
    } else {
      workflows.push(input);
    }
  }

  const findings = [];
  for (const workflow of workflows) {
    findings.push(...analyzeWorkflow(workflow));
  }

  return {
    check_id: CHECK_ID,
    check: CHECK_NAME,
    ok: findings.length === 0,
    findings,
  };
}

module.exports = {
  CHECK_ID,
  CHECK_NAME,
  run,
  analyzeWorkflow,
  isCustomerEvent,
  isConfirmationEvent,
  isClosedWorkflow,
  valuesEqual,
};