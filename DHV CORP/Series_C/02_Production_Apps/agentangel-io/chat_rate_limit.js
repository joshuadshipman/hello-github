'use strict';

/**
 * chat_rate_limit.js — In-Memory Token Bucket Rate Limiter (CHATTRUST-01)
 * Per-IP rate limiting with token bucket + periodic sweep. $0, no external dependencies.
 */

const BUCKET_CAPACITY = 10; // Max burst requests
const REFILL_RATE_PER_SEC = 0.2; // Refill 1 token every 5 seconds (12 requests/min)
const BUCKETS = new Map();

function check(ip) {
  const cleanIp = String(ip || '127.0.0.1').trim();
  const now = Date.now();

  let bucket = BUCKETS.get(cleanIp);
  if (!bucket) {
    bucket = { tokens: BUCKET_CAPACITY, lastRefill: now };
    BUCKETS.set(cleanIp, bucket);
  }

  // Refill tokens based on elapsed time
  const elapsedSec = (now - bucket.lastRefill) / 1000;
  bucket.tokens = Math.min(BUCKET_CAPACITY, bucket.tokens + elapsedSec * REFILL_RATE_PER_SEC);
  bucket.lastRefill = now;

  if (bucket.tokens >= 1) {
    bucket.tokens -= 1;
    return { ok: true, retryAfterSec: 0 };
  } else {
    const needed = 1 - bucket.tokens;
    const retryAfterSec = Math.ceil(needed / REFILL_RATE_PER_SEC);
    return { ok: false, retryAfterSec };
  }
}

// Cleanup inactive buckets every 10 minutes
setInterval(() => {
  const now = Date.now();
  for (const [ip, bucket] of BUCKETS.entries()) {
    if (now - bucket.lastRefill > 10 * 60 * 1000) {
      BUCKETS.delete(ip);
    }
  }
}, 10 * 60 * 1000).unref();

function reset() {
  BUCKETS.clear();
}

module.exports = {
  check,
  reset,
  BUCKET_CAPACITY
};
