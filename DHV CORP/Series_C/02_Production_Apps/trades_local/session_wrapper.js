'use strict';
// Wraps the real specialist_engines.js evaluateTurn WITHOUT editing it. Adds: in-call photo link + stub SMS,
// structured appointment offer/choice, ticket persistence, ICS, ledger events.
process.env.NODE_ENV = process.env.NODE_ENV || 'test'; process.env.DRY_RUN = 'true'; process.env.UAT_SIDE_EFFECTS = 'off';
// Cross-system seam: without this, every scripted/demo call still synced into the REAL
// production live_calls_store.json (read by the /axirate/calls dashboard, the post-call
// flywheel and Second Brain sync) and wrote real transcript/ticket archive files, because
// specialist_engines.js only gates those on SKIP_ARCHIVE_DISK_IO, not DRY_RUN/UAT_SIDE_EFFECTS.
process.env.SKIP_ARCHIVE_DISK_IO = 'true';
const path = require('path');
const E = require(path.join(__dirname, '..', 'specialist_engines.js'));
const P = require('./photo_link.js'), A = require('./appointment.js');

function createCall(store, opts = {}) {
  const session = E.createSession(opts.trade || 'plumbing', opts.callSid || 'CALL-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6), opts.from, { mode: 'specialist' });
  return { store, session, from: opts.from, did: opts.did || null, baseUrl: opts.baseUrl || 'http://127.0.0.1:8787', now: opts.now || Date.now,
    offers: null, awaiting: false, tries: 0, held: '', started: false, persisted: false, linkQueued: false, completedLogged: false };
}
function persist(call) {
  const s = call.session, t = s.ticket;
  if (!s.claimRef) return null;
  const rec = { ref: s.claimRef, callSid: s.callSid, from: call.from, did: call.did, trade: t.tradeClassification || t.specialist || 'plumbing',
    callerName: t.callerName, urgency: t.urgency, emergency: !!t.emergency, dispatchPriority: t.dispatchPriority, incidentClassification: t.incidentClassification,
    serviceAddress: t.serviceAddress, problemDescription: t.problemDescription, preferredWindow: t.preferredWindow, smsConsent: t.smsConsent === true, photoConsent: t.photoConsent === true };
  if (call.appointment) rec.appointment = call.appointment;
  call.persisted = true;
  return call.store.saveTicket(rec);
}
function turn(call, speech) {
  const { store, session: s } = call;
  if (!call.started) { call.started = true; store.appendLedger({ event: 'call_started', callId: s.callSid, from: call.from, did: call.did }); }
  // appointment choice consumes the turn so the engine's photo question is not answered by "the first one"
  if (call.awaiting) {
    const idx = A.parseChoice(speech, call.offers); call.tries++;
    if (idx === null && call.tries < 2) return { text: 'Sorry, which works better: ' + call.offers[0].label + ', or ' + call.offers[1].label + '?', complete: false };
    const i = idx === null ? 0 : idx, w = call.offers[i];
    call.appointment = { start: new Date(w.start).toISOString(), end: new Date(w.end).toISOString(), label: w.label, chosenIndex: i, defaulted: idx === null };
    s.ticket.appointment = call.appointment; s.ticket.preferredWindow = w.label; call.awaiting = false;
    return { text: 'Great, I have you down for ' + w.label + '. ' + call.held, complete: false };
  }
  const hadWindow = !!s.ticket.preferredWindow;
  const r = E.evaluateTurn(s, speech || '', { language: 'en' });
  let text = (r.speechChunks || []).map(c => c.text).join(' ');
  // once the appointment slot is confirmed, pin preferredWindow to the chosen label so later noisy/garbled
  // turns (interrupted speech, roadside static) can't clobber the readback or the persisted ticket
  if (call.appointment) s.ticket.preferredWindow = call.appointment.label;
  if (!hadWindow && s.ticket.preferredWindow && !call.offers && !s.isComplete) {
    call.offers = A.offerWindows(call.now(), { emergency: !!s.ticket.emergency });
    call.held = text; call.awaiting = true; call.tries = 0;
    text = 'I can have a technician there ' + call.offers[0].label + ', or ' + call.offers[1].label + '. Which works better, the first or the second?';
  }
  if (s.ticket.photoConsent === true && s.ticket.smsConsent === true && s.claimRef && !call.linkQueued) {
    persist(call);
    P.queuePhotoSms(store, { to: call.from, ref: s.claimRef, baseUrl: call.baseUrl, now: call.now() });
    call.linkQueued = true; s.inCallSmsDispatched = true;
  }
  if (s.isComplete && !call.completedLogged) {
    call.completedLogged = true;
    const t = persist(call);
    if (t) { A.writeIcs(store, t); store.appendLedger({ event: 'call_completed', callId: s.callSid, ref: t.ref, from: call.from }); }
  }
  return { text, complete: !!s.isComplete, ref: s.claimRef };
}
module.exports = { createCall, turn };
