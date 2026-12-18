'use strict';

const { EventEmitter } = require('events');

const DEFAULT_ACTION = 'unknown';
const DEFAULT_OUTCOME = 'unknown';

function normalizeLabel(value, fallback) {
  if (value === undefined || value === null) {
    return fallback;
  }
  const str = String(value).trim();
  return str.length > 0 ? str : fallback;
}

function normalizeOutcome(value) {
  const outcome = normalizeLabel(value, DEFAULT_OUTCOME).toLowerCase();
  if (outcome === 'success' || outcome === 'succeeded' || outcome === 'ok') {
    return 'success';
  }
  if (outcome === 'failure' || outcome === 'failed' || outcome === 'error') {
    return 'failure';
  }
  return outcome;
}

class Counter {
  constructor() {
    this.values = new Map();
  }

  inc(labels, amount) {
    const key = JSON.stringify(labels);
    const current = this.values.get(key) || { labels, value: 0 };
    current.value += amount;
    this.values.set(key, current);
  }

  snapshot() {
    return Array.from(this.values.values()).map((entry) => ({
      labels: Object.assign({}, entry.labels),
      value: entry.value,
    }));
  }

  reset() {
    this.values.clear();
  }
}

class Histogram {
  constructor(buckets) {
    this.buckets = buckets.slice().sort((a, b) => a - b);
    this.values = new Map();
  }

  observe(labels, value) {
    const key = JSON.stringify(labels);
    let entry = this.values.get(key);
    if (!entry) {
      entry = {
        labels,
        count: 0,
        sum: 0,
        buckets: this.buckets.map((bound) => ({ bound, count: 0 })),
      };
      this.values.set(key, entry);
    }
    entry.count += 1;
    entry.sum += value;
    for (const bucket of entry.buckets) {
      if (value <= bucket.bound) {
        bucket.count += 1;
      }
    }
  }

  snapshot() {
    return Array.from(this.values.values()).map((entry) => ({
      labels: Object.assign({}, entry.labels),
      count: entry.count,
      sum: entry.sum,
      buckets: entry.buckets.map((bucket) => ({
        bound: bucket.bound,
        count: bucket.count,
      })),
    }));
  }

  reset() {
    this.values.clear();
  }
}

class ActionMetrics {
  constructor(options) {
    const opts = options || {};
    this.source = opts.source || null;
    this.logger = opts.logger || null;
    this.now = typeof opts.now === 'function' ? opts.now : () => Date.now();
    this.latencyBuckets = Array.isArray(opts.latencyBuckets) && opts.latencyBuckets.length > 0
      ? opts.latencyBuckets
      : [5, 10, 25, 50, 100, 250, 500, 1000, 2500, 5000, 10000, 30000, 60000];

    this.toolLatencyMs = new Histogram(this.latencyBuckets);
    this.actionTotal = new Counter();
    this.actionRetryTotal = new Counter();
    this.actionDeadLetterTotal = new Counter();

    this._startedAt = new Map();
    this._listeners = [];
    this._subscribed = false;
  }

  subscribe(source) {
    const target = source || this.source;
    if (!target) {
      throw new Error('ActionMetrics.subscribe requires an event source');
    }
    if (this._subscribed && target === this.source) {
      return this;
    }
    if (this._subscribed) {
      this.unsubscribe();
    }
    this.source = target;

    const bind = (event, handler) => {
      if (typeof target.on === 'function') {
        target.on(event, handler);
        this._listeners.push({ event, handler, target });
      } else if (typeof target.addEventListener === 'function') {
        target.addEventListener(event, handler);
        this._listeners.push({ event, handler, target });
      } else {
        throw new Error('Event source does not support subscription');
      }
    };

    bind('action.started', (event) => this.handleStarted(event));
    bind('action.completed', (event) => this.handleCompleted(event));
    bind('action.failed', (event) => this.handleFailed(event));
    bind('action.retry', (event) => this.handleRetry(event));
    bind('action.dead_letter', (event) => this.handleDeadLetter(event));

    this._subscribed = true;
    return this;
  }

  unsubscribe() {
    for (const listener of this._listeners) {
      const { target, event, handler } = listener;
      if (typeof target.off === 'function') {
        target.off(event, handler);
      } else if (typeof target.removeListener === 'function') {
        target.removeListener(event, handler);
      } else if (typeof target.removeEventListener === 'function') {
        target.removeEventListener(event, handler);
      }
    }
    this._listeners = [];
    this._subscribed = false;
    return this;
  }

  _actionName(event) {
    if (!event || typeof event !== 'object') {
      return DEFAULT_ACTION;
    }
    return normalizeLabel(
      event.action !== undefined ? event.action : event.actionName,
      DEFAULT_ACTION
    );
  }

  _actionKey(event) {
    if (!event || typeof event !== 'object') {
      return null;
    }
    if (event.actionId !== undefined && event.actionId !== null) {
      return String(event.actionId);
    }
    if (event.id !== undefined && event.id !== null) {
      return String(event.id);
    }
    if (event.correlationId !== undefined && event.correlationId !== null) {
      return String(event.correlationId);
    }
    return null;
  }

  _latencyFromEvent(event) {
    if (!event || typeof event !== 'object') {
      return null;
    }
    const candidates = [
      event.latencyMs,
      event.latency_ms,
      event.durationMs,
      event.duration_ms,
      event.duration,
    ];
    for (const candidate of candidates) {
      if (typeof candidate === 'number' && Number.isFinite(candidate) && candidate >= 0) {
        return candidate;
      }
    }
    return null;
  }

  handleStarted(event) {
    const key = this._actionKey(event);
    if (key !== null) {
      this._startedAt.set(key, this.now());
    }
    return this;
  }

  handleCompleted(event) {
    const action = this._actionName(event);
    const outcome = normalizeOutcome(
      event && event.outcome !== undefined ? event.outcome : 'success'
    );
    this.actionTotal.inc({ action, outcome }, 1);
    this._recordLatency(event, action);
    this._clearStarted(event);
    return this;
  }

  handleFailed(event) {
    const action = this._actionName(event);
    const outcome = normalizeOutcome(
      event && event.outcome !== undefined ? event.outcome : 'failure'
    );
    this.actionTotal.inc({ action, outcome }, 1);
    this._recordLatency(event, action);
    this._clearStarted(event);
    return this;
  }

  handleRetry(event) {
    const action = this._actionName(event);
    this.actionRetryTotal.inc({ action }, 1);
    return this;
  }

  handleDeadLetter(event) {
    const action = this._actionName(event);
    this.actionDeadLetterTotal.inc({ action }, 1);
    return this;
  }

  _recordLatency(event, action) {
    let latency = this._latencyFromEvent(event);
    if (latency === null) {
      const key = this._actionKey(event);
      if (key !== null && this._startedAt.has(key)) {
        latency = Math.max(0, this.now() - this._startedAt.get(key));
      }
    }
    if (latency !== null) {
      this.toolLatencyMs.observe({ action }, latency);
    }
  }

  _clearStarted(event) {
    const key = this._actionKey(event);
    if (key !== null) {
      this._startedAt.delete(key);
    }
  }

  snapshot() {
    return {
      tool_latency_ms: this.toolLatencyMs.snapshot(),
      action_total: this.actionTotal.snapshot(),
      action_retry_total: this.actionRetryTotal.snapshot(),
      action_dead_letter_total: this.actionDeadLetterTotal.snapshot(),
    };
  }

  reset() {
    this.toolLatencyMs.reset();
    this.actionTotal.reset();
    this.actionRetryTotal.reset();
    this.actionDeadLetterTotal.reset();
    this._startedAt.clear();
    return this;
  }
}

function createActionMetrics(options) {
  return new ActionMetrics(options);
}

module.exports = {
  ActionMetrics,
  Counter,
  Histogram,
  createActionMetrics,
  normalizeOutcome,
};