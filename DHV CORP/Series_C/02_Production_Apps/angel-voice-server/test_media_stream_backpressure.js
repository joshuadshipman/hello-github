// Regression test: MediaStreamSession.outboundQueue must stay bounded under
// WS backpressure (slow/stalled consumer) so bot audio playback latency
// cannot grow unbounded, while compliance-locked (regulatory/emergency)
// chunks already queued are never silently dropped.
const assert = require('assert');
const path = require('path');
const Module = require('module');

// voice_webhook_server.js requires several sibling modules (Stripe ROSCA
// billing, IVR consent/diversion, SMS outbound) that are unrelated to media
// streaming and missing from this checkout; redirect those requires to
// no-op stubs so this stream-focused test can load the server file without
// needing unrelated modules (none are called at module load time).
const unrelatedModules = ['./stripe_rosca_webhook_handler', './ivr_consent_and_diversion_verifier', './sms_outbound_sender'];
const noopStub = new Proxy({}, { get: () => (() => false) });
const originalResolveFilename = Module._resolveFilename;
Module._resolveFilename = function (request, ...rest) {
  if (unrelatedModules.includes(request)) {
    const stubPath = path.join(__dirname, '__stub_' + request.slice(2) + '.js');
    if (!require.cache[stubPath]) {
      require.cache[stubPath] = { id: stubPath, filename: stubPath, loaded: true, exports: noopStub };
    }
    return stubPath;
  }
  return originalResolveFilename.call(this, request, ...rest);
};

const { MediaStreamSession } = require('./voice_webhook_server.js');
Module._resolveFilename = originalResolveFilename;

function fakeStalledWs() {
  // readyState !== 1 simulates a stalled/slow WS consumer: pumpQueue() can't
  // drain, so queueAudio() calls alone must not let the backlog grow forever.
  return { readyState: 0, send: () => {} };
}

function run() {
  const session = new MediaStreamSession('MZtest', 'CAtest', fakeStalledWs(), { maxOutboundQueue: 50 });

  for (let i = 0; i < 500; i++) {
    session.queueAudio([Buffer.from('chunk' + i)], { trackId: 'trk_' + i });
  }

  assert.ok(
    session.outboundQueue.length <= session.maxOutboundQueue,
    'outboundQueue must stay bounded under stall: got ' + session.outboundQueue.length
  );
  assert.ok(session.audioChunksDropped > 0, 'expected backpressure trimming to have dropped chunks');
  console.log('[PASS] outboundQueue bounded at ' + session.outboundQueue.length + ' (dropped ' + session.audioChunksDropped + ' of ~1000 queued) -- latency cannot grow unbounded');

  const lockedSession = new MediaStreamSession('MZlock', 'CAlock', fakeStalledWs(), { maxOutboundQueue: 10 });
  lockedSession.queueAudio([Buffer.from('disclosure')], { isRegulatoryDisclosure: true, trackId: 'trk_lock' });
  for (let i = 0; i < 100; i++) {
    lockedSession.queueAudio([Buffer.from('filler' + i)], { trackId: 'trk_filler_' + i });
  }
  const lockedRemaining = lockedSession.outboundQueue.filter(item => item.bargeInLock);
  assert.ok(lockedRemaining.length > 0, 'compliance-locked chunks must never be dropped by backpressure trimming');
  console.log('[PASS] ' + lockedRemaining.length + ' compliance-locked item(s) survived trimming untouched');

  // Regression: a stalled WS during a LONG locked disclosure (every queued
  // chunk tagged bargeInLock) must not let outboundQueue grow unboundedly --
  // trimOutboundQueue()'s unlocked-only drop loop can't shrink an all-locked
  // queue, so the hard cap must force the lock open and bound the backlog.
  const stuckLockedSession = new MediaStreamSession('MZstuck', 'CAstuck', fakeStalledWs(), { maxOutboundQueue: 10 });
  stuckLockedSession.queueAudio([Buffer.from('disclosure_start')], { isRegulatoryDisclosure: true, trackId: 'trk_stuck_0' });
  for (let i = 0; i < 2000; i++) {
    stuckLockedSession.queueAudio([Buffer.from('disclosure_chunk' + i)], { trackId: 'trk_stuck_' + i });
  }
  assert.ok(
    stuckLockedSession.outboundQueue.length <= stuckLockedSession.maxOutboundQueueHardCap,
    'outboundQueue must stay bounded even while entirely locked: got ' + stuckLockedSession.outboundQueue.length
  );
  assert.strictEqual(
    stuckLockedSession.bargeInLocked, false,
    'hard cap must force-unlock a stuck lock rather than growing the queue forever'
  );
  console.log('[PASS] all-locked outboundQueue hard-capped at ' + stuckLockedSession.outboundQueue.length + ' (of ~2000 queued) and lock force-released -- latency cannot grow unbounded even under a stuck lock');

  console.log('ALL TESTS PASSED');
}

run();
