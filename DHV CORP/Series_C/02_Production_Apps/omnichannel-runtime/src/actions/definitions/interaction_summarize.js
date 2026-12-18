'use strict';

const crypto = require('crypto');

/**
 * Action: interaction.summarize
 *
 * Calls the HND-002 summary generator, stores the resulting summary on the
 * conversation, and emits receipt evidence containing the summary sha256 and
 * the source event id range.
 *
 * Depends on: OMNI-ACT-002 (action runtime), OMNI-HND-002 (summary generator).
 */

const ACTION_NAME = 'interaction.summarize';

function sha256Hex(value) {
  const input = typeof value === 'string' ? value : JSON.stringify(value);
  return crypto.createHash('sha256').update(input, 'utf8').digest('hex');
}

function normalizeEventId(eventId) {
  if (eventId === null || eventId === undefined) {
    return null;
  }
  return String(eventId);
}

function resolveEventIdRange(events) {
  if (!Array.isArray(events) || events.length === 0) {
    return { start: null, end: null, count: 0 };
  }

  const ids = events
    .map((event) => normalizeEventId(event && event.id))
    .filter((id) => id !== null);

  if (ids.length === 0) {
    return { start: null, end: null, count: 0 };
  }

  return {
    start: ids[0],
    end: ids[ids.length - 1],
    count: ids.length,
  };
}

function resolveSummaryGenerator(context) {
  const generator =
    (context && context.summaryGenerator) ||
    (context && context.hnd002 && context.hnd002.summarize) ||
    (context && context.services && context.services.hnd002 && context.services.hnd002.summarize) ||
    (context && context.handlers && context.handlers.hnd002 && context.handlers.hnd002.summarize);

  if (typeof generator !== 'function') {
    throw new Error(
      'interaction.summarize: HND-002 summary generator is not available on the action context'
    );
  }

  return generator;
}

function resolveConversation(context, input) {
  const conversation =
    (input && input.conversation) ||
    (context && context.conversation) ||
    (context && context.state && context.state.conversation);

  if (!conversation || typeof conversation !== 'object') {
    throw new Error('interaction.summarize: conversation is required');
  }

  return conversation;
}

function resolveEvents(context, input) {
  const events =
    (input && input.events) ||
    (context && context.events) ||
    (context && context.state && context.state.events) ||
    (context && context.conversation && context.conversation.events);

  if (!Array.isArray(events)) {
    throw new Error('interaction.summarize: events array is required');
  }

  return events;
}

async function interactionSummarize(input, context) {
  const ctx = context || {};
  const payload = input || {};

  const conversation = resolveConversation(ctx, payload);
  const events = resolveEvents(ctx, payload);
  const summaryGenerator = resolveSummaryGenerator(ctx);

  const eventIdRange = resolveEventIdRange(events);

  const summary = await summaryGenerator({
    conversation,
    events,
    eventIdRange,
    options: payload.options || {},
    context: ctx,
  });

  if (summary === null || summary === undefined) {
    throw new Error('interaction.summarize: HND-002 summary generator returned no summary');
  }

  const summaryText = typeof summary === 'string' ? summary : JSON.stringify(summary);
  const summarySha256 = sha256Hex(summaryText);

  conversation.summary = summary;
  conversation.summarySha256 = summarySha256;
  conversation.summaryEventIdRange = eventIdRange;
  conversation.summaryUpdatedAt = new Date().toISOString();

  const evidence = {
    action: ACTION_NAME,
    summarySha256,
    sourceEventIdRange: eventIdRange,
  };

  return {
    ok: true,
    action: ACTION_NAME,
    summary,
    summarySha256,
    sourceEventIdRange: eventIdRange,
    conversation,
    evidence,
  };
}

module.exports = {
  name: ACTION_NAME,
  action: ACTION_NAME,
  handler: interactionSummarize,
  run: interactionSummarize,
  execute: interactionSummarize,
  interactionSummarize,
  sha256Hex,
  resolveEventIdRange,
};