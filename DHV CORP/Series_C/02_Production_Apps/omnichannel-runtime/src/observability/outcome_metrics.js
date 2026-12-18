'use strict';

const METRIC_NAMES = Object.freeze({
  TASK_COMPLETION: 'task_completion',
  CONTAINMENT: 'containment',
  TRANSFER_RATE: 'transfer_rate',
  TRANSFER_SUCCESS: 'transfer_success',
  ABANDONMENT: 'abandonment',
});

const WORKFLOW_COMPLETED = 'COMPLETED';
const HANDOFF_REQUESTED = 'handoff.requested';
const HANDOFF_ACCEPTED = 'handoff.accepted';
const HANDOFF_COMPLETED = 'handoff.completed';
const CONVERSATION_CLOSED = 'conversation.closed';

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function toArray(value) {
  if (Array.isArray(value)) {
    return value;
  }
  if (value === undefined || value === null) {
    return [];
  }
  return [value];
}

function normalizeEventName(event) {
  if (typeof event === 'string') {
    return event;
  }
  if (isPlainObject(event)) {
    if (typeof event.type === 'string') {
      return event.type;
    }
    if (typeof event.name === 'string') {
      return event.name;
    }
    if (typeof event.event === 'string') {
      return event.event;
    }
  }
  return null;
}

function eventTimestamp(event) {
  if (!isPlainObject(event)) {
    return null;
  }
  const candidates = [event.timestamp, event.occurredAt, event.occurred_at, event.ts];
  for (const candidate of candidates) {
    if (candidate === undefined || candidate === null) {
      continue;
    }
    if (candidate instanceof Date) {
      const time = candidate.getTime();
      if (Number.isFinite(time)) {
        return time;
      }
      continue;
    }
    if (typeof candidate === 'number' && Number.isFinite(candidate)) {
      return candidate;
    }
    if (typeof candidate === 'string') {
      const parsed = Date.parse(candidate);
      if (!Number.isNaN(parsed)) {
        return parsed;
      }
    }
  }
  return null;
}

function sortByTimestamp(events) {
  return events
    .map((event, index) => ({ event, index, ts: eventTimestamp(event) }))
    .sort((a, b) => {
      if (a.ts === null && b.ts === null) {
        return a.index - b.index;
      }
      if (a.ts === null) {
        return 1;
      }
      if (b.ts === null) {
        return -1;
      }
      if (a.ts === b.ts) {
        return a.index - b.index;
      }
      return a.ts - b.ts;
    })
    .map((entry) => entry.event);
}

function extractConversationId(event) {
  if (!isPlainObject(event)) {
    return null;
  }
  const candidates = [
    event.conversationId,
    event.conversation_id,
    event.conversation && event.conversation.id,
    event.payload && event.payload.conversationId,
    event.payload && event.payload.conversation_id,
    event.data && event.data.conversationId,
    event.data && event.data.conversation_id,
  ];
  for (const candidate of candidates) {
    if (typeof candidate === 'string' && candidate.length > 0) {
      return candidate;
    }
  }
  return null;
}

function extractWorkflowStatus(event) {
  if (!isPlainObject(event)) {
    return null;
  }
  const candidates = [
    event.status,
    event.workflowStatus,
    event.workflow_status,
    event.payload && event.payload.status,
    event.payload && event.payload.workflowStatus,
    event.payload && event.payload.workflow_status,
    event.data && event.data.status,
    event.data && event.data.workflowStatus,
    event.data && event.data.workflow_status,
  ];
  for (const candidate of candidates) {
    if (typeof candidate === 'string' && candidate.length > 0) {
      return candidate;
    }
  }
  return null;
}

function extractReceiptType(event) {
  if (!isPlainObject(event)) {
    return null;
  }
  const candidates = [
    event.receiptType,
    event.receipt_type,
    event.type,
    event.payload && event.payload.receiptType,
    event.payload && event.payload.receipt_type,
    event.data && event.data.receiptType,
    event.data && event.data.receipt_type,
  ];
  for (const candidate of candidates) {
    if (typeof candidate === 'string' && candidate.length > 0) {
      return candidate;
    }
  }
  return null;
}

function isCompletionReceipt(event) {
  const receiptType = extractReceiptType(event);
  if (receiptType === null) {
    return false;
  }
  const normalized = receiptType.toLowerCase();
  return (
    normalized === 'completion' ||
    normalized === 'completion_receipt' ||
    normalized === 'completion.receipt' ||
    normalized === 'workflow.completed' ||
    normalized === 'workflow_completed'
  );
}

function isWorkflowCompleted(event) {
  const status = extractWorkflowStatus(event);
  if (status === null) {
    return false;
  }
  return status.toUpperCase() === WORKFLOW_COMPLETED;
}

function isHandoffRequested(event) {
  return normalizeEventName(event) === HANDOFF_REQUESTED;
}

function isHandoffAccepted(event) {
  return normalizeEventName(event) === HANDOFF_ACCEPTED;
}

function isHandoffCompleted(event) {
  return normalizeEventName(event) === HANDOFF_COMPLETED;
}

function isConversationClosed(event) {
  return normalizeEventName(event) === CONVERSATION_CLOSED;
}

function createConversationState(conversationId) {
  return {
    conversationId,
    workflowCompleted: false,
    completionReceipt: false,
    handoffRequested: false,
    handoffAccepted: false,
    handoffCompleted: false,
    closed: false,
    closedAt: null,
    lastEventAt: null,
    finalized: false,
  };
}

function updateConversationState(state, event) {
  const ts = eventTimestamp(event);
  if (ts !== null) {
    state.lastEventAt = ts;
  }

  if (isWorkflowCompleted(event)) {
    state.workflowCompleted = true;
  }

  if (isCompletionReceipt(event)) {
    state.completionReceipt = true;
  }

  if (isHandoffRequested(event)) {
    state.handoffRequested = true;
  }

  if (isHandoffAccepted(event)) {
    state.handoffAccepted = true;
  }

  if (isHandoffCompleted(event)) {
    state.handoffCompleted = true;
  }

  if (isConversationClosed(event)) {
    state.closed = true;
    state.closedAt = ts !== null ? ts : state.closedAt;
  }
}

function computeOutcomeForConversation(state) {
  const taskCompletion = state.workflowCompleted && state.completionReceipt ? 1 : 0;
  const containment = state.closed && !state.handoffAccepted ? 1 : 0;
  const transferRequested = state.handoffRequested ? 1 : 0;
  const transferCompleted = state.handoffCompleted ? 1 : 0;
  const transferRate = transferRequested;
  const transferSuccess = transferRequested === 1 && transferCompleted === 1 ? 1 : 0;
  const abandonment =
    state.closed && !state.workflowCompleted && !state.handoffRequested ? 1 : 0;

  return {
    conversationId: state.conversationId,
    task_completion: taskCompletion,
    containment,
    transfer_rate: transferRate,
    transfer_success: transferSuccess,
    abandonment,
  };
}

function emptyTotals() {
  return {
    conversations: 0,
    task_completion: 0,
    containment: 0,
    transfer_rate: 0,
    transfer_success: 0,
    abandonment: 0,
  };
}

function accumulateTotals(totals, outcome) {
  totals.conversations += 1;
  totals.task_completion += outcome.task_completion;
  totals.containment += outcome.containment;
  totals.transfer_rate += outcome.transfer_rate;
  totals.transfer_success += outcome.transfer_success;
  totals.abandonment += outcome.abandonment;
  return totals;
}

function safeDivide(numerator, denominator) {
  if (denominator === 0) {
    return 0;
  }
  return numerator / denominator;
}

function computeRates(totals) {
  const conversations = totals.conversations;
  return {
    conversations,
    task_completion: {
      numerator: totals.task_completion,
      denominator: conversations,
      rate: safeDivide(totals.task_completion, conversations),
    },
    containment: {
      numerator: totals.containment,
      denominator: conversations,
      rate: safeDivide(totals.containment, conversations),
    },
    transfer_rate: {
      numerator: totals.transfer_rate,
      denominator: conversations,
      rate: safeDivide(totals.transfer_rate, conversations),
    },
    transfer_success: {
      numerator: totals.transfer_success,
      denominator: totals.transfer_rate,
      rate: safeDivide(totals.transfer_success, totals.transfer_rate),
    },
    abandonment: {
      numerator: totals.abandonment,
      denominator: conversations,
      rate: safeDivide(totals.abandonment, conversations),
    },
  };
}

function groupEventsByConversation(events) {
  const groups = new Map();
  const ordered = sortByTimestamp(events);
  for (const event of ordered) {
    const conversationId = extractConversationId(event);
    if (conversationId === null) {
      continue;
    }
    if (!groups.has(conversationId)) {
      groups.set(conversationId, []);
    }
    groups.get(conversationId).push(event);
  }
  return groups;
}

function computeOutcomeMetrics(events) {
  const list = toArray(events);
  const groups = groupEventsByConversation(list);
  const totals = emptyTotals();
  const outcomes = [];

  for (const [conversationId, conversationEvents] of groups.entries()) {
    const state = createConversationState(conversationId);
    for (const event of conversationEvents) {
      updateConversationState(state, event);
    }
    if (!state.closed) {
      continue;
    }
    const outcome = computeOutcomeForConversation(state);
    outcomes.push(outcome);
    accumulateTotals(totals, outcome);
  }

  return {
    totals,
    rates: computeRates(totals),
    outcomes,
  };
}

function createOutcomeMetricsRecorder(options) {
  const opts = isPlainObject(options) ? options : {};
  const onMetric = typeof opts.onMetric === 'function' ? opts.onMetric : null;
  const states = new Map();
  const totals = emptyTotals();

  function getState(conversationId) {
    if (!states.has(conversationId)) {
      states.set(conversationId, createConversationState(conversationId));
    }
    return states.get(conversationId);
  }

  function record(event) {
    const conversationId = extractConversationId(event);
    if (conversationId === null) {
      return null;
    }
    const state = getState(conversationId);
    updateConversationState(state, event);
    if (!isConversationClosed(event) || state.finalized) {
      return null;
    }
    state.finalized = true;
    const outcome = computeOutcomeForConversation(state);
    accumulateTotals(totals, outcome);
    if (onMetric !== null) {
      onMetric(outcome);
    }
    return outcome;
  }

  function snapshot() {
    return {
      totals: Object.assign({}, totals),
      rates: computeRates(totals),
    };
  }

  function reset() {
    states.clear();
    const fresh = emptyTotals();
    for (const key of Object.keys(fresh)) {
      totals[key] = fresh[key];
    }
  }

  return {
    record,
    snapshot,
    reset,
  };
}

module.exports = {
  METRIC_NAMES,
  computeOutcomeMetrics,
  createOutcomeMetricsRecorder,
};