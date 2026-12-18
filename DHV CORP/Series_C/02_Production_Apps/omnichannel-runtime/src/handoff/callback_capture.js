'use strict';

/**
 * Callback capture for handoff packages when no human is available.
 *
 * When routing is closed or the queue wait exceeds a threshold, this module
 * collects and confirms a callback number and a preferred time window inside
 * the next business hours, persists them on the handoff package under
 * `callback`, requests a follow-up task through an injected `createTask`
 * function, and tells the customer the next open time.
 */

const CALLBACK_STRINGS = {
  en: {
    CAPTURED_WITH_TASK:
      'Thanks — I have your callback number and preferred time. A teammate will call you back during the next business hours.',
    CAPTURED_NO_TASK:
      'Thanks — I have your callback number and preferred time. We could not schedule the follow-up automatically, but a teammate will call you back during the next business hours.',
    ASK_NUMBER: 'What is the best phone number to reach you?',
    ASK_TIME: 'What time works best for a callback during business hours?',
    CONFIRM: 'Let me confirm: {number} at {preferred_time}. Is that correct?',
    NEXT_OPEN: 'Our next open time is {next_open}.',
  },
  es: {
    CAPTURED_WITH_TASK:
      'Gracias — tengo su número de devolución de llamada y la hora preferida. Un compañero le devolverá la llamada durante el próximo horario de atención.',
    CAPTURED_NO_TASK:
      'Gracias — tengo su número de devolución de llamada y la hora preferida. No pudimos programar el seguimiento automáticamente, pero un compañero le devolverá la llamada durante el próximo horario de atención.',
    ASK_NUMBER: '¿Cuál es el mejor número de teléfono para contactarle?',
    ASK_TIME:
      '¿Qué hora le viene mejor para una devolución de llamada dentro del horario de atención?',
    CONFIRM: 'Permítame confirmar: {number} a las {preferred_time}. ¿Es correcto?',
    NEXT_OPEN: 'Nuestro próximo horario de atención es {next_open}.',
  },
};

const DEFAULT_WAIT_THRESHOLD_MS = 5 * 60 * 1000;

const BUSINESS_HOURS = {
  // 0 = Sunday ... 6 = Saturday
  open: 9,
  close: 17,
  days: [1, 2, 3, 4, 5],
};

function pad2(n) {
  return String(n).padStart(2, '0');
}

function formatLocal(date) {
  return (
    date.getFullYear() +
    '-' +
    pad2(date.getMonth() + 1) +
    '-' +
    pad2(date.getDate()) +
    ' ' +
    pad2(date.getHours()) +
    ':' +
    pad2(date.getMinutes())
  );
}

function isBusinessDay(date) {
  return BUSINESS_HOURS.days.indexOf(date.getDay()) !== -1;
}

function isWithinBusinessHours(date) {
  if (!isBusinessDay(date)) return false;
  const hour = date.getHours();
  return hour >= BUSINESS_HOURS.open && hour < BUSINESS_HOURS.close;
}

/**
 * Compute the next business-hours opening time at or after `from`.
 */
function nextBusinessOpen(from) {
  const base = from instanceof Date ? new Date(from.getTime()) : new Date();
  const candidate = new Date(base.getTime());

  if (isWithinBusinessHours(candidate)) {
    return candidate;
  }

  // Advance to the next opening boundary.
  for (let i = 0; i < 14; i += 1) {
    if (isBusinessDay(candidate)) {
      const hour = candidate.getHours();
      if (hour < BUSINESS_HOURS.open) {
        candidate.setHours(BUSINESS_HOURS.open, 0, 0, 0);
        return candidate;
      }
    }
    candidate.setDate(candidate.getDate() + 1);
    candidate.setHours(BUSINESS_HOURS.open, 0, 0, 0);
    if (isBusinessDay(candidate)) {
      return candidate;
    }
  }

  return candidate;
}

/**
 * Normalize a preferred time into the next business hours window.
 */
function normalizePreferredTime(preferredTime, now) {
  const base = now instanceof Date ? now : new Date();
  let parsed = null;

  if (preferredTime instanceof Date) {
    parsed = new Date(preferredTime.getTime());
  } else if (typeof preferredTime === 'string' && preferredTime.trim() !== '') {
    const attempt = new Date(preferredTime);
    if (!Number.isNaN(attempt.getTime())) {
      parsed = attempt;
    }
  }

  if (!parsed || Number.isNaN(parsed.getTime())) {
    parsed = nextBusinessOpen(base);
  }

  if (parsed.getTime() < base.getTime()) {
    parsed = nextBusinessOpen(base);
  }

  if (!isWithinBusinessHours(parsed)) {
    parsed = nextBusinessOpen(parsed);
  }

  return parsed;
}

function normalizeNumber(number) {
  if (typeof number !== 'string') return '';
  return number.trim();
}

function isValidNumber(number) {
  const normalized = normalizeNumber(number);
  if (normalized === '') return false;
  const digits = normalized.replace(/[^0-9]/g, '');
  return digits.length >= 7;
}

function render(template, values) {
  return String(template).replace(/\{(\w+)\}/g, function (match, key) {
    if (Object.prototype.hasOwnProperty.call(values, key)) {
      return String(values[key]);
    }
    return match;
  });
}

function pickStrings(locale) {
  if (locale && Object.prototype.hasOwnProperty.call(CALLBACK_STRINGS, locale)) {
    return CALLBACK_STRINGS[locale];
  }
  return CALLBACK_STRINGS.en;
}

/**
 * Determine whether callback capture should be triggered.
 */
function shouldCapture(options) {
  const opts = options || {};
  const routing = opts.routing || {};
  const waitMs =
    typeof opts.queueWaitMs === 'number'
      ? opts.queueWaitMs
      : typeof opts.waitMs === 'number'
        ? opts.waitMs
        : 0;
  const threshold =
    typeof opts.waitThresholdMs === 'number'
      ? opts.waitThresholdMs
      : DEFAULT_WAIT_THRESHOLD_MS;

  if (routing.open === false) return true;
  if (waitMs > threshold) return true;
  return false;
}

/**
 * Capture callback details and persist them on the handoff package.
 *
 * @param {Object} params
 * @param {Object} params.repos - repository accessors, must expose handoffs.get
 * @param {string} params.tenantId
 * @param {string} params.handoffId
 * @param {Object} [params.routing]
 * @param {number} [params.queueWaitMs]
 * @param {number} [params.waitThresholdMs]
 * @param {string} [params.locale]
 * @param {string} [params.number]
 * @param {string|Date} [params.preferredTime]
 * @param {Function} [params.createTask]
 * @param {Function} [params.say]
 * @param {Date} [params.now]
 * @returns {Promise<Object>} result describing the capture
 */
async function captureCallback(params) {
  const opts = params || {};
  const repos = opts.repos || {};
  const tenantId = opts.tenantId;
  const handoffId = opts.handoffId;
  const strings = pickStrings(opts.locale);
  const now = opts.now instanceof Date ? opts.now : new Date();
  const say = typeof opts.say === 'function' ? opts.say : function () {};

  const result = {
    captured: false,
    callback: null,
    task: null,
    nextOpen: null,
    say: null,
  };

  if (!shouldCapture(opts)) {
    return result;
  }

  const number = normalizeNumber(opts.number);
  if (!isValidNumber(number)) {
    say(strings.ASK_NUMBER);
    result.say = strings.ASK_NUMBER;
    return result;
  }

  const preferred = normalizePreferredTime(opts.preferredTime, now);
  const preferredTime = formatLocal(preferred);
  const nextOpen = formatLocal(nextBusinessOpen(now));

  const callback = {
    number: number,
    preferred_time: preferredTime,
  };

  // Persist on the handoff package.
  let handoff = null;
  if (repos.handoffs && typeof repos.handoffs.get === 'function') {
    handoff = await repos.handoffs.get(tenantId, handoffId);
  }

  if (handoff && typeof handoff === 'object') {
    handoff.callback = callback;
    if (repos.handoffs && typeof repos.handoffs.update === 'function') {
      await repos.handoffs.update(tenantId, handoffId, handoff);
    } else if (repos.handoffs && typeof repos.handoffs.save === 'function') {
      await repos.handoffs.save(tenantId, handoffId, handoff);
    }
  }

  result.captured = true;
  result.callback = callback;
  result.nextOpen = nextOpen;

  // Request a follow-up task through the injected createTask function.
  let taskOk = false;
  let taskResult = null;
  if (typeof opts.createTask === 'function') {
    try {
      taskResult = await opts.createTask({
        tenantId: tenantId,
        handoffId: handoffId,
        callback: callback,
        preferred_time: preferredTime,
        next_open: nextOpen,
      });
      if (taskResult && taskResult.ok === true) {
        taskOk = true;
      }
    } catch (err) {
      taskOk = false;
      taskResult = { ok: false, receipt_id: null, error: err };
    }
  }

  result.task = taskResult;

  let message;
  if (taskOk) {
    message = render(strings.CAPTURED_WITH_TASK, {
      number: number,
      preferred_time: preferredTime,
      next_open: nextOpen,
    });
  } else {
    message = render(strings.CAPTURED_NO_TASK, {
      number: number,
      preferred_time: preferredTime,
      next_open: nextOpen,
    });
  }

  say(message);
  result.say = message;

  return result;
}

module.exports = {
  CALLBACK_STRINGS,
  DEFAULT_WAIT_THRESHOLD_MS,
  BUSINESS_HOURS,
  captureCallback,
  shouldCapture,
  nextBusinessOpen,
  normalizePreferredTime,
  isValidNumber,
  formatLocal,
};