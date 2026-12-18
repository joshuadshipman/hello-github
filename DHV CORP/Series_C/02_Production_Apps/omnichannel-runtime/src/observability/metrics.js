'use strict';

const DEFAULT_MAX_SERIES = 50;
const FORBIDDEN_LABEL_NAMES = new Set([
  'customer_id',
  'customerid',
  'conversation_id',
  'conversationid',
  'session_id',
  'sessionid',
  'user_id',
  'userid',
  'email',
  'phone',
  'ssn',
  'credit_card',
  'creditcard',
]);

function normalizeLabelName(name) {
  return String(name).trim().toLowerCase().replace(/[^a-z0-9_]/g, '');
}

function assertValidName(name, kind) {
  if (typeof name !== 'string' || name.trim().length === 0) {
    throw new TypeError(`${kind} name must be a non-empty string`);
  }
  if (!/^[a-zA-Z_:][a-zA-Z0-9_:]*$/.test(name)) {
    throw new TypeError(
      `${kind} name "${name}" is invalid; must match /^[a-zA-Z_:][a-zA-Z0-9_:]*$/`
    );
  }
}

function assertValidLabelNames(labelNames) {
  if (labelNames === undefined || labelNames === null) {
    return [];
  }
  if (!Array.isArray(labelNames)) {
    throw new TypeError('labelNames must be an array of strings');
  }
  const seen = new Set();
  const out = [];
  for (const raw of labelNames) {
    if (typeof raw !== 'string' || raw.trim().length === 0) {
      throw new TypeError('labelNames entries must be non-empty strings');
    }
    const normalized = normalizeLabelName(raw);
    if (FORBIDDEN_LABEL_NAMES.has(normalized)) {
      throw new Error(
        `label "${raw}" is forbidden: high-cardinality or PII label names are not allowed`
      );
    }
    if (seen.has(raw)) {
      throw new Error(`duplicate label name "${raw}"`);
    }
    seen.add(raw);
    out.push(raw);
  }
  return out;
}

function assertValidBuckets(buckets) {
  if (!Array.isArray(buckets) || buckets.length === 0) {
    throw new TypeError('buckets must be a non-empty array of numbers');
  }
  let prev = -Infinity;
  for (const b of buckets) {
    if (typeof b !== 'number' || !Number.isFinite(b)) {
      throw new TypeError('bucket boundaries must be finite numbers');
    }
    if (b <= prev) {
      throw new Error('bucket boundaries must be strictly increasing');
    }
    prev = b;
  }
  return buckets.slice();
}

function labelKey(labelNames, labelValues) {
  if (labelNames.length === 0) {
    return '';
  }
  const parts = new Array(labelNames.length);
  for (let i = 0; i < labelNames.length; i += 1) {
    const v = labelValues[i];
    parts[i] = v === undefined || v === null ? '' : String(v);
  }
  return parts.join('\u0001');
}

function estimateQuantileFromBuckets(bucketCounts, bucketBounds, totalCount, q) {
  if (totalCount <= 0) {
    return null;
  }
  const rank = q * totalCount;
  let cumulative = 0;
  let lowerBound = 0;
  for (let i = 0; i < bucketBounds.length; i += 1) {
    const upperBound = bucketBounds[i];
    const count = bucketCounts[i];
    if (cumulative + count >= rank) {
      if (count === 0) {
        return upperBound;
      }
      const fraction = (rank - cumulative) / count;
      return lowerBound + fraction * (upperBound - lowerBound);
    }
    cumulative += count;
    lowerBound = upperBound;
  }
  return bucketBounds[bucketBounds.length - 1];
}

function createMetrics(options) {
  const opts = options || {};
  const maxSeriesPerMetric =
    typeof opts.maxSeriesPerMetric === 'number' && opts.maxSeriesPerMetric > 0
      ? Math.floor(opts.maxSeriesPerMetric)
      : DEFAULT_MAX_SERIES;

  const counters = new Map();
  const histograms = new Map();

  function counter(name, help, labelNames) {
    assertValidName(name, 'counter');
    const labels = assertValidLabelNames(labelNames);
    if (counters.has(name)) {
      throw new Error(`counter "${name}" already registered`);
    }
    const series = new Map();
    const metric = {
      type: 'counter',
      name,
      help: typeof help === 'string' ? help : '',
      labelNames: labels,
      series,
      maxSeries: maxSeriesPerMetric,
    };
    counters.set(name, metric);

    return {
      name,
      labelNames: labels.slice(),
      inc(labelValues, amount) {
        const values = labelValues || [];
        if (!Array.isArray(values)) {
          throw new TypeError('labelValues must be an array');
        }
        if (values.length !== labels.length) {
          throw new Error(
            `counter "${name}" expects ${labels.length} label value(s), got ${values.length}`
          );
        }
        const key = labelKey(labels, values);
        let entry = series.get(key);
        if (!entry) {
          if (series.size >= metric.maxSeries) {
            throw new Error(
              `cardinality limit exceeded for counter "${name}": max ${metric.maxSeries} series`
            );
          }
          entry = { labels: values.slice(), value: 0 };
          series.set(key, entry);
        }
        const delta = amount === undefined ? 1 : amount;
        if (typeof delta !== 'number' || !Number.isFinite(delta)) {
          throw new TypeError('counter increment amount must be a finite number');
        }
        entry.value += delta;
        return entry.value;
      },
      get(labelValues) {
        const values = labelValues || [];
        const key = labelKey(labels, values);
        const entry = series.get(key);
        return entry ? entry.value : 0;
      },
    };
  }

  function histogram(name, help, buckets, labelNames) {
    assertValidName(name, 'histogram');
    const bounds = assertValidBuckets(buckets);
    const labels = assertValidLabelNames(labelNames);
    if (histograms.has(name)) {
      throw new Error(`histogram "${name}" already registered`);
    }
    const series = new Map();
    const metric = {
      type: 'histogram',
      name,
      help: typeof help === 'string' ? help : '',
      labelNames: labels,
      buckets: bounds,
      series,
      maxSeries: maxSeriesPerMetric,
    };
    histograms.set(name, metric);

    return {
      name,
      labelNames: labels.slice(),
      buckets: bounds.slice(),
      observe(labelValues, value) {
        const values = labelValues || [];
        if (!Array.isArray(values)) {
          throw new TypeError('labelValues must be an array');
        }
        if (values.length !== labels.length) {
          throw new Error(
            `histogram "${name}" expects ${labels.length} label value(s), got ${values.length}`
          );
        }
        if (typeof value !== 'number' || !Number.isFinite(value)) {
          throw new TypeError('histogram observation must be a finite number');
        }
        const key = labelKey(labels, values);
        let entry = series.get(key);
        if (!entry) {
          if (series.size >= metric.maxSeries) {
            throw new Error(
              `cardinality limit exceeded for histogram "${name}": max ${metric.maxSeries} series`
            );
          }
          entry = {
            labels: values.slice(),
            counts: new Array(bounds.length).fill(0),
            sum: 0,
            count: 0,
          };
          series.set(key, entry);
        }
        entry.sum += value;
        entry.count += 1;
        for (let i = 0; i < bounds.length; i += 1) {
          if (value <= bounds[i]) {
            entry.counts[i] += 1;
          }
        }
        return entry;
      },
      get(labelValues) {
        const values = labelValues || [];
        const key = labelKey(labels, values);
        return series.get(key) || null;
      },
    };
  }

  function snapshot() {
    const out = {
      counters: {},
      histograms: {},
    };

    for (const [name, metric] of counters) {
      const seriesOut = [];
      for (const entry of metric.series.values()) {
        const labels = {};
        for (let i = 0; i < metric.labelNames.length; i += 1) {
          labels[metric.labelNames[i]] = entry.labels[i];
        }
        seriesOut.push({ labels, value: entry.value });
      }
      out.counters[name] = {
        type: 'counter',
        name,
        help: metric.help,
        labelNames: metric.labelNames.slice(),
        series: seriesOut,
      };
    }

    for (const [name, metric] of histograms) {
      const seriesOut = [];
      for (const entry of metric.series.values()) {
        const labels = {};
        for (let i = 0; i < metric.labelNames.length; i += 1) {
          labels[metric.labelNames[i]] = entry.labels[i];
        }
        const cumulative = new Array(metric.buckets.length);
        let running = 0;
        for (let i = 0; i < metric.buckets.length; i += 1) {
          running += entry.counts[i];
          cumulative[i] = running;
        }
        const p50 = estimateQuantileFromBuckets(
          entry.counts,
          metric.buckets,
          entry.count,
          0.5
        );
        const p95 = estimateQuantileFromBuckets(
          entry.counts,
          metric.buckets,
          entry.count,
          0.95
        );
        const p99 = estimateQuantileFromBuckets(
          entry.counts,
          metric.buckets,
          entry.count,
          0.99
        );
        seriesOut.push({
          labels,
          count: entry.count,
          sum: entry.sum,
          buckets: metric.buckets.map((bound, i) => ({
            le: bound,
            count: cumulative[i],
          })),
          quantiles: { p50, p95, p99 },
        });
      }
      out.histograms[name] = {
        type: 'histogram',
        name,
        help: metric.help,
        labelNames: metric.labelNames.slice(),
        buckets: metric.buckets.slice(),
        series: seriesOut,
      };
    }

    return out;
  }

  return {
    counter,
    histogram,
    snapshot,
    maxSeriesPerMetric,
  };
}

module.exports = {
  createMetrics,
  DEFAULT_MAX_SERIES,
  FORBIDDEN_LABEL_NAMES,
};