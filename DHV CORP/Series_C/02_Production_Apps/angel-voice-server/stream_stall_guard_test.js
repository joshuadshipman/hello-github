'use strict';
/**
 * stream_stall_guard_test.js - regression test for readJsonBody() stream hardening.
 * Verifies the request-body stream reader bounds latency (stall timeout) and
 * memory (max byte cap) instead of hanging/growing unbounded on a slow or
 * oversized Twilio Media Stream / API body.
 *
 *   node stream_stall_guard_test.js   -> exit 0 on pass, exit 1 on fail
 */
const { EventEmitter } = require('events');
const { readJsonBody } = require('./axirate_portal_backend');

function fakeReq() {
  const req = new EventEmitter();
  req.destroyed = false;
  req.destroy = () => { req.destroyed = true; };
  return req;
}

async function run() {
  const results = [];

  // 1) Normal small body resolves fine.
  {
    const req = fakeReq();
    const p = readJsonBody(req, 1024, 500);
    req.emit('data', Buffer.from(JSON.stringify({ ok: true })));
    req.emit('end');
    const body = await p;
    results.push(['parses well-formed body', body.ok === true]);
  }

  // 2) Oversized body is rejected quickly and stream is destroyed (bounded memory).
  {
    const req = fakeReq();
    const started = Date.now();
    let err = null;
    const p = readJsonBody(req, 10, 2000).catch((e) => { err = e; });
    req.emit('data', Buffer.from('x'.repeat(100)));
    await p;
    results.push(['rejects oversized body', err && err.message === 'ERR_BODY_TOO_LARGE']);
    results.push(['destroys stream on oversize', req.destroyed === true]);
    results.push(['oversize rejection is fast (<200ms)', Date.now() - started < 200]);
  }

  // 3) Stalled stream (never ends) is bounded by latency timeout, not left hanging forever.
  {
    const req = fakeReq();
    const started = Date.now();
    let err = null;
    try {
      await readJsonBody(req, 1024, 150);
    } catch (e) {
      err = e;
    }
    const elapsed = Date.now() - started;
    results.push(['stalled stream times out', err && err.message === 'ERR_BODY_STREAM_STALLED']);
    results.push(['stalled stream destroyed', req.destroyed === true]);
    results.push(['stall timeout respected (~150ms, measured ' + elapsed + 'ms)', elapsed >= 150 && elapsed < 1000]);
  }

  // 4) Listeners are cleaned up after settle (no leak across many requests).
  {
    const req = fakeReq();
    const p = readJsonBody(req, 1024, 500);
    req.emit('data', Buffer.from(JSON.stringify({ a: 1 })));
    req.emit('end');
    await p;
    results.push(['listeners removed after resolve', req.listenerCount('data') === 0 && req.listenerCount('end') === 0]);
  }

  let pass = 0;
  for (const [name, ok] of results) {
    console.log((ok ? 'PASS' : 'FAIL') + ' - ' + name);
    if (ok) pass++;
  }
  console.log(`\n${pass}/${results.length} passed`);
  process.exit(pass === results.length ? 0 : 1);
}

run().catch((e) => { console.error('FATAL', e); process.exit(1); });
