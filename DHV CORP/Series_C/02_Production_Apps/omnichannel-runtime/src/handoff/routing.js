'use strict';

/**
 * Supervisor routing rules and business hours evaluation.
 *
 * route(tenant, { reason_code, channel, now }) -> {
 *   open: boolean,
 *   queue: string,
 *   next_open_at: string|null,
 *   transfer_number: string|null
 * }
 *
 * Business hours are evaluated in the tenant's IANA timezone using
 * Intl.DateTimeFormat only (no external dependencies).
 */

const CRITICAL_REASONS = new Set([
  'EMERGENCY',
  'CRITICAL',
  'URGENT',
  'SAFETY',
  'MEDICAL',
]);

const DEFAULT_QUEUE = 'general';
const AFTER_HOURS_QUEUE = 'after_hours';

/**
 * Parse "HH:MM" into minutes since midnight.
 * @param {string} value
 * @returns {number}
 */
function parseTimeToMinutes(value) {
  if (typeof value !== 'string') {
    throw new TypeError('business hours time must be a string in HH:MM format');
  }
  const match = /^(\d{1,2}):(\d{2})$/.exec(value.trim());
  if (!match) {
    throw new TypeError(`invalid business hours time: ${value}`);
  }
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours < 0 || hours > 23 || minutes < 0 || minutes > 59) {
    throw new RangeError(`invalid business hours time: ${value}`);
  }
  return hours * 60 + minutes;
}

/**
 * Extract timezone-local calendar fields for a given instant.
 * @param {Date} date
 * @param {string} timeZone
 * @returns {{year:number, month:number, day:number, weekday:number, hour:number, minute:number}}
 */
function getZonedParts(date, timeZone) {
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hour12: false,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    weekday: 'short',
  });

  const parts = formatter.formatToParts(date);
  const map = {};
  for (const part of parts) {
    if (part.type !== 'literal') {
      map[part.type] = part.value;
    }
  }

  const weekdayNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  let weekday = weekdayNames.indexOf(map.weekday);
  if (weekday === -1) {
    weekday = new Date(Date.UTC(Number(map.year), Number(map.month) - 1, Number(map.day))).getUTCDay();
  }

  let hour = Number(map.hour);
  // Intl may emit "24" for midnight in some environments.
  if (hour === 24) {
    hour = 0;
  }

  return {
    year: Number(map.year),
    month: Number(map.month),
    day: Number(map.day),
    weekday,
    hour,
    minute: Number(map.minute),
  };
}

/**
 * Compute the UTC offset (in minutes) of a timezone at a given instant.
 * Positive values are east of UTC.
 * @param {Date} date
 * @param {string} timeZone
 * @returns {number}
 */
function getTimeZoneOffsetMinutes(date, timeZone) {
  const parts = getZonedParts(date, timeZone);
  const asUTC = Date.UTC(
    parts.year,
    parts.month - 1,
    parts.day,
    parts.hour,
    parts.minute,
    date.getUTCSeconds(),
    date.getUTCMilliseconds()
  );
  return Math.round((asUTC - date.getTime()) / 60000);
}

/**
 * Build a UTC Date corresponding to a wall-clock time in a timezone.
 * Handles DST transitions by iterating on the offset.
 * @param {number} year
 * @param {number} month 1-12
 * @param {number} day
 * @param {number} hour
 * @param {number} minute
 * @param {string} timeZone
 * @returns {Date}
 */
function zonedTimeToUtc(year, month, day, hour, minute, timeZone) {
  const naiveUTC = Date.UTC(year, month - 1, day, hour, minute, 0, 0);
  let offset = getTimeZoneOffsetMinutes(new Date(naiveUTC), timeZone);
  let candidate = new Date(naiveUTC - offset * 60000);
  const adjustedOffset = getTimeZoneOffsetMinutes(candidate, timeZone);
  if (adjustedOffset !== offset) {
    offset = adjustedOffset;
    candidate = new Date(naiveUTC - offset * 60000);
  }
  return candidate;
}

/**
 * Normalize tenant business hours into a per-weekday schedule.
 * @param {object} tenant
 * @returns {{days: Map<number, {open:number, close:number}>, timeZone: string}}
 */
function normalizeBusinessHours(tenant) {
  const timeZone = tenant && tenant.timezone ? tenant.timezone : 'UTC';
  const raw = (tenant && tenant.business_hours) || {};
  const days = new Map();

  const dayKeys = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];

  for (let weekday = 0; weekday <= 6; weekday += 1) {
    const key = dayKeys[weekday];
    const entry = raw[key] || raw[weekday] || raw[String(weekday)];
    if (!entry) {
      continue;
    }
    if (entry === false || entry === null) {
      continue;
    }
    if (typeof entry === 'string') {
      const [openStr, closeStr] = entry.split('-');
      if (openStr && closeStr) {
        days.set(weekday, {
          open: parseTimeToMinutes(openStr),
          close: parseTimeToMinutes(closeStr),
        });
      }
      continue;
    }
    if (typeof entry === 'object') {
      const openStr = entry.open || entry.start;
      const closeStr = entry.close || entry.end;
      if (openStr && closeStr) {
        days.set(weekday, {
          open: parseTimeToMinutes(openStr),
          close: parseTimeToMinutes(closeStr),
        });
      }
    }
  }

  return { days, timeZone };
}

/**
 * Determine whether the tenant is open at the given instant.
 * @param {object} tenant
 * @param {Date} now
 * @returns {{open: boolean, schedule: Map<number, {open:number, close:number}>, timeZone: string}}
 */
function evaluateBusinessHours(tenant, now) {
  const { days, timeZone } = normalizeBusinessHours(tenant);
  const parts = getZonedParts(now, timeZone);
  const minutes = parts.hour * 60 + parts.minute;
  const today = days.get(parts.weekday);

  let open = false;
  if (today && minutes >= today.open && minutes < today.close) {
    open = true;
  }

  return { open, schedule: days, timeZone };
}

/**
 * Find the next opening instant strictly after `now`.
 * @param {Map<number, {open:number, close:number}>} schedule
 * @param {string} timeZone
 * @param {Date} now
 * @returns {Date|null}
 */
function findNextOpen(schedule, timeZone, now) {
  if (!schedule || schedule.size === 0) {
    return null;
  }

  const startParts = getZonedParts(now, timeZone);
  const startMinutes = startParts.hour * 60 + startParts.minute;

  for (let dayOffset = 0; dayOffset <= 14; dayOffset += 1) {
    const weekday = (startParts.weekday + dayOffset) % 7;
    const entry = schedule.get(weekday);
    if (!entry) {
      continue;
    }

    if (dayOffset === 0) {
      if (startMinutes < entry.open) {
        return zonedTimeToUtc(
          startParts.year,
          startParts.month,
          startParts.day,
          Math.floor(entry.open / 60),
          entry.open % 60,
          timeZone
        );
      }
      continue;
    }

    // Compute the calendar date for the target day by advancing from the
    // current zoned date using a UTC anchor (safe for date arithmetic).
    const anchor = new Date(Date.UTC(startParts.year, startParts.month - 1, startParts.day));
    anchor.setUTCDate(anchor.getUTCDate() + dayOffset);
    const targetYear = anchor.getUTCFullYear();
    const targetMonth = anchor.getUTCMonth() + 1;
    const targetDay = anchor.getUTCDate();

    return zonedTimeToUtc(
      targetYear,
      targetMonth,
      targetDay,
      Math.floor(entry.open / 60),
      entry.open % 60,
      timeZone
    );
  }

  return null;
}

/**
 * Route a handoff request for a tenant.
 * @param {object} tenant
 * @param {{reason_code?: string, channel?: string, now?: Date}} options
 * @returns {{open: boolean, queue: string, next_open_at: string|null, transfer_number: string|null}}
 */
function route(tenant, options) {
  const opts = options || {};
  const reasonCode = opts.reason_code || 'HUMAN_REQUEST';
  const now = opts.now instanceof Date ? opts.now : new Date();

  const { open, schedule, timeZone } = evaluateBusinessHours(tenant, now);
  const isCritical = CRITICAL_REASONS.has(String(reasonCode).toUpperCase());

  const afterHoursContact =
    (tenant && (tenant.after_hours_contact || tenant.after_hours_number)) || null;
  const transferNumber =
    (tenant && (tenant.transfer_number || tenant.phone_number)) || null;

  if (open) {
    return {
      open: true,
      queue: (tenant && tenant.queue) || DEFAULT_QUEUE,
      next_open_at: null,
      transfer_number: transferNumber,
    };
  }

  const nextOpen = findNextOpen(schedule, timeZone, now);

  if (isCritical) {
    return {
      open: false,
      queue: AFTER_HOURS_QUEUE,
      next_open_at: nextOpen ? nextOpen.toISOString() : null,
      transfer_number: afterHoursContact,
    };
  }

  return {
    open: false,
    queue: AFTER_HOURS_QUEUE,
    next_open_at: nextOpen ? nextOpen.toISOString() : null,
    transfer_number: null,
  };
}

module.exports = {
  route,
  evaluateBusinessHours,
  findNextOpen,
  getZonedParts,
  getTimeZoneOffsetMinutes,
  zonedTimeToUtc,
  parseTimeToMinutes,
  CRITICAL_REASONS,
  DEFAULT_QUEUE,
  AFTER_HOURS_QUEUE,
};