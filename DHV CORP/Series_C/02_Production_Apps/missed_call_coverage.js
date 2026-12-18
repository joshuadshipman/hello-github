'use strict';
/**
 * YTAPP-261101-932 — "Never miss a call" coverage policy for the angel voice agent.
 *
 * Pattern distilled from "I Built an AI Voice Agent That Never Misses a Call (No Code)"
 * (Ed Hill): every inbound call ends in exactly one of {answered by human, answered by AI
 * agent}, the AI agent captures a fixed lead card, emergencies escalate, and every AI-handled
 * call yields a callback task + summary. No-code tools (Vapi/Retell + Make/n8n) are replaced
 * here by a pure, local, deterministic policy so it can be unit-tested and wired into
 * server.js without any metered API. Nothing in this module sends anything outbound — it
 * only returns decisions/records for the caller to act on.
 */

const REQUIRED_LEAD_FIELDS = ['name', 'callback_number', 'service_needed'];
const EMERGENCY_TERMS = [
  'flood', 'flooding', 'burst pipe', 'gas leak', 'smell gas', 'no heat', 'sewage',
  'fire', 'smoke', 'carbon monoxide', 'water everywhere', 'emergency',
];

/** Parse "HH:MM" -> minutes since midnight. */
function toMinutes(hhmm) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(hhmm || ''));
  if (!m) throw new Error(`bad time "${hhmm}"`);
  return Number(m[1]) * 60 + Number(m[2]);
}

/**
 * Is `date` inside business hours? hours = { tz offset ignored; caller passes local Date },
 * shape: { days: [1..5], open: '08:00', close: '17:00' } (0=Sun).
 */
function isOpen(date, hours) {
  if (!hours) return false;
  if (!hours.days.includes(date.getDay())) return false;
  const mins = date.getHours() * 60 + date.getMinutes();
  return mins >= toMinutes(hours.open) && mins < toMinutes(hours.close);
}

/**
 * Decide who takes the call. Rule: the AI agent covers every call a human can't —
 * after hours, all staff busy, or ring timeout. Never returns "voicemail".
 */
function routeCall({ at, hours, staffAvailable = 0, ringTimeoutSec = 20, rangSec = 0 }) {
  if (!(at instanceof Date) || Number.isNaN(at.getTime())) throw new Error('routeCall: at must be a valid Date');
  if (!isOpen(at, hours)) return { handler: 'ai_agent', reason: 'after_hours' };
  if (staffAvailable <= 0) return { handler: 'ai_agent', reason: 'staff_busy' };
  if (rangSec >= ringTimeoutSec) return { handler: 'ai_agent', reason: 'ring_timeout' };
  return { handler: 'human', reason: 'staff_available' };
}

function detectEmergency(transcript) {
  const t = String(transcript || '').toLowerCase();
  const hits = EMERGENCY_TERMS.filter(term => t.includes(term));
  return { emergency: hits.length > 0, matched: hits };
}

/** Normalize a NANP-ish number to E.164; returns null when not plausible. */
function normalizePhone(raw) {
  const d = String(raw || '').replace(/\D/g, '');
  if (d.length === 10) return `+1${d}`;
  if (d.length === 11 && d[0] === '1') return `+${d}`;
  return null;
}

/**
 * Build the post-call record from slots the agent filled. Returns the lead card,
 * which fields are still missing (agent must re-ask before hanging up), and the
 * follow-up task the business owner sees. Caller ID backfills callback_number.
 */
function buildCallRecord({ callId, at, route, slots = {}, callerId, transcript = '' }) {
  if (!callId) throw new Error('buildCallRecord: callId required');
  const lead = {
    name: (slots.name || '').trim() || null,
    callback_number: normalizePhone(slots.callback_number) || normalizePhone(callerId),
    service_needed: (slots.service_needed || '').trim() || null,
    address: (slots.address || '').trim() || null,
    preferred_time: (slots.preferred_time || '').trim() || null,
  };
  const missing = REQUIRED_LEAD_FIELDS.filter(f => !lead[f]);
  const em = detectEmergency(`${transcript} ${lead.service_needed || ''}`);
  const priority = em.emergency ? 'P0' : (route && route.reason === 'after_hours' ? 'P2' : 'P1');
  const dueMinutes = { P0: 15, P1: 60, P2: 12 * 60 }[priority];
  const due = new Date(at.getTime() + dueMinutes * 60000);
  return {
    callId,
    at: at.toISOString(),
    handled_by: route ? route.handler : 'ai_agent',
    route_reason: route ? route.reason : null,
    lead,
    missing_fields: missing,
    complete: missing.length === 0,
    emergency: em.emergency,
    emergency_terms: em.matched,
    followup: {
      priority,
      action: em.emergency ? 'escalate_to_on_call' : 'callback',
      due_by: due.toISOString(),
      summary: `${lead.name || 'Unknown caller'} (${lead.callback_number || 'no number'}) — `
        + `${lead.service_needed || 'service not captured'}`
        + (em.emergency ? ` [EMERGENCY: ${em.matched.join(', ')}]` : ''),
    },
  };
}

module.exports = {
  REQUIRED_LEAD_FIELDS, EMERGENCY_TERMS,
  isOpen, routeCall, detectEmergency, normalizePhone, buildCallRecord,
};
