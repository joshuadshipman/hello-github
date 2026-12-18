/**
 * VOICE-DEFECT-25833962-DR-09 regression test (DEMO-TOUR-01 hardening).
 *
 * handleTourRequest must not throw on a malformed percent-encoded ref
 * (decodeURIComponent URIError) — it answers 400. loadTourState must reject
 * a persisted file that has no steps array instead of handing it to the
 * renderer. Also bounds render latency so the tour page stays cheap to serve
 * mid-call. Pure local, zero network, zero spend.
 */
const assert = require('assert');
const path = require('path');
const os = require('os');
const fs = require('fs');
const engine = require('./dashboard_tour_engine');

let pass = 0;
function ok(cond, msg) { assert.ok(cond, msg); pass++; console.log('  PASS: ' + msg); }

function fakeRes() {
  return { status: 0, body: '', writeHead(c) { this.status = c; }, end(b) { this.body = b || ''; } };
}

const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'dr09-25833962-'));

// 1. Malformed percent-encoding -> 400, no throw.
{
  const res = fakeRes();
  let threw = null;
  let handled;
  try {
    handled = engine.handleTourRequest({ method: 'GET' }, res, { pathname: '/tour/%E0%A4%A', query: {} }, { transcriptDir: DIR });
  } catch (e) { threw = e; }
  ok(threw === null, 'malformed %-encoding does not throw out of handleTourRequest');
  ok(handled === true && res.status === 400, 'malformed %-encoding answers 400: got ' + res.status);
}

// 2. File without steps array -> treated as not found (404), not rendered.
{
  fs.mkdirSync(path.join(DIR, 'dashboard_tours'), { recursive: true });
  fs.writeFileSync(path.join(DIR, 'dashboard_tours', 'FNOL-BAD-1.json'), JSON.stringify({ ref: 'FNOL-BAD-1' }));
  ok(engine.loadTourState('FNOL-BAD-1', DIR) === null, 'loadTourState rejects state with no steps array');
  const res = fakeRes();
  engine.handleTourRequest({ method: 'GET' }, res, { pathname: '/tour/FNOL-BAD-1', query: {} }, { transcriptDir: DIR });
  ok(res.status === 404, 'malformed persisted state 404s: got ' + res.status);
}

// 3. Happy path still works + render latency budget.
{
  const session = { claimRef: 'FNOL-OK-25833962', callSid: 'CA-1', language: 'en' };
  engine.triggerTour(session, { transcriptDir: DIR });
  const res = fakeRes();
  const t0 = process.hrtime.bigint();
  for (let i = 0; i < 200; i++) {
    engine.handleTourRequest({ method: 'GET' }, res, { pathname: '/tour/FNOL-OK-25833962', query: {} }, { transcriptDir: DIR });
  }
  const perMs = Number(process.hrtime.bigint() - t0) / 1e6 / 200;
  ok(res.status === 200 && res.body.includes('AxiRate'), 'valid ref still serves the tour (200)');
  ok(perMs < 20, 'tour serve latency under 20ms/request: ' + perMs.toFixed(3) + 'ms');
}

fs.rmSync(DIR, { recursive: true, force: true });
console.log('\n' + pass + ' assertions passed. exit=0');
