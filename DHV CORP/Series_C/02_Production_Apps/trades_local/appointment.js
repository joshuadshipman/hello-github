'use strict';
// Structured appointment windows + ICS writer. Shop timezone default America/Chicago (Dallas).
const fs = require('fs'), path = require('path');
const { safeRef } = require('./store.js');
const TZ = 'America/Chicago';
const parts = (ts) => { const o = {}; for (const p of new Intl.DateTimeFormat('en-US', { timeZone: TZ, hour12: false, weekday: 'short', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).formatToParts(new Date(ts))) o[p.type] = p.value; if (o.hour === '24') o.hour = '00'; return o; };
const fmt = (ts) => new Intl.DateTimeFormat('en-US', { timeZone: TZ, weekday: 'long', hour: 'numeric', minute: '2-digit' }).format(new Date(ts));
const HALF = 30 * 60000, HOUR = 3600000;

function mkWindow(start, lenMs) {
  const end = start + lenMs;
  const e = new Intl.DateTimeFormat('en-US', { timeZone: TZ, hour: 'numeric', minute: '2-digit' }).format(new Date(end));
  return { start, end, label: fmt(start) + ' to ' + e };
}
// emergency: soonest half-hour >= now+60min, and 3h after that. Otherwise: next two business-day slots at 9:00 and 13:00 shop time.
function offerWindows(now, opts = {}) {
  if (opts.emergency) {
    const s1 = Math.ceil((now + HOUR) / HALF) * HALF;
    return [mkWindow(s1, 2 * HOUR), mkWindow(s1 + 3 * HOUR, 2 * HOUR)];
  }
  const slots = []; const today = parts(now);
  for (let t = Math.ceil((now + HOUR) / HALF) * HALF; slots.length < 2 && t < now + 10 * 24 * HOUR; t += HALF) {
    const p = parts(t);
    if (p.weekday === 'Sat' || p.weekday === 'Sun') continue;
    const sameDay = p.month === today.month && p.day === today.day;
    if (sameDay && !opts.sameDay) continue;
    if (p.minute === '00' && (p.hour === '09' || p.hour === '13') && (slots.length === 0 || t > slots[0] + HOUR)) slots.push(t);
  }
  return slots.map(s => mkWindow(s, 2 * HOUR));
}
function parseChoice(text, offers) {
  const s = String(text || '').toLowerCase();
  if (/\b(2|two|second|later|latter|last)\b/.test(s)) return 1;
  if (/\b(1|first|earlier|sooner|earliest)\b/.test(s)) return 0;
  return null;
}
const icsDate = (ts) => new Date(ts).toISOString().replace(/[-:]|\.\d{3}/g, '');
const esc = (v) => String(v == null ? '' : v).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
function writeIcs(store, ticket) {
  const a = ticket.appointment; if (!a) return null;
  // Adversarial multi-turn callers can corrupt ticket.ref via mid-sentence digit corrections
  // or mis-transcribed code-switching; validate before it reaches a filesystem path.
  const ref = safeRef(ticket.ref);
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Agent Angel//Trades Local//EN', 'METHOD:PUBLISH', 'BEGIN:VEVENT',
    'UID:' + ref + '@trades-local.invalid', 'DTSTAMP:' + icsDate(Date.now()),
    'DTSTART:' + icsDate(Date.parse(a.start)), 'DTEND:' + icsDate(Date.parse(a.end)),
    'SUMMARY:' + esc('Plumbing ' + (ticket.incidentClassification || 'service') + ' - ' + (ticket.callerName || 'caller')),
    'LOCATION:' + esc(ticket.serviceAddress), 'DESCRIPTION:' + esc('Ref ' + ref + '; phone ' + (ticket.from || '') + '; priority ' + (ticket.dispatchPriority || '') + '; ' + (ticket.problemDescription || '')),
    'END:VEVENT', 'END:VCALENDAR'];
  const f = path.join(store.dir, 'ics', ref + '.ics');
  fs.writeFileSync(f, lines.join('\r\n') + '\r\n');
  return f;
}
module.exports = { offerWindows, parseChoice, writeIcs, icsDate };
