'use strict';

/**
 * Shared rate-limiting middleware.
 *
 * Provides an in-memory token-bucket rate limiter factory and an Express-style
 * middleware. The clock is injectable so tests can use a fixed clock.
 */

const DEFAULT_CAPACITY = 60;
const DEFAULT_REFILL_PER_SEC = 1;

function createRateLimiter({ clock } = {}) {
  const now = typeof clock === 'function' ? clock : () => Date.now();
  const buckets = new Map();

  function getBucket(key, capacity, refillPerSec) {
    let bucket = buckets.get(key);
    if (!bucket) {
      bucket = {
        tokens: capacity,
        lastRefill: now(),
      };
      buckets.set(key, bucket);
    }
    return bucket;
  }

  function refill(bucket, capacity, refillPerSec) {
    const current = now();
    const elapsedMs = current - bucket.lastRefill;
    if (elapsedMs > 0) {
      const refillAmount = (elapsedMs / 1000) * refillPerSec;
      bucket.tokens = Math.min(capacity, bucket.tokens + refillAmount);
      bucket.lastRefill = current;
    }
  }

  function consume(key, capacity, refillPerSec) {
    const bucket = getBucket(key, capacity, refillPerSec);
    refill(bucket, capacity, refillPerSec);

    if (bucket.tokens >= 1) {
      bucket.tokens -= 1;
      return {
        allowed: true,
        remaining: Math.floor(bucket.tokens),
        retryAfter: 0,
      };
    }

    const deficit = 1 - bucket.tokens;
    const retryAfter = refillPerSec > 0 ? Math.ceil(deficit / refillPerSec) : 1;
    return {
      allowed: false,
      remaining: 0,
      retryAfter,
    };
  }

  function reset(key) {
    if (key === undefined) {
      buckets.clear();
    } else {
      buckets.delete(key);
    }
  }

  return { consume, reset, buckets };
}

function rateLimit({ key, capacity = DEFAULT_CAPACITY, refillPerSec = DEFAULT_REFILL_PER_SEC, clock } = {}) {
  if (typeof key !== 'function') {
    throw new TypeError('rateLimit requires a key(req) function');
  }

  const limiter = createRateLimiter({ clock });

  return function rateLimitMiddleware(req, res, next) {
    let bucketKey;
    try {
      bucketKey = key(req);
    } catch (err) {
      return next(err);
    }

    if (bucketKey === undefined || bucketKey === null) {
      return next();
    }

    const result = limiter.consume(String(bucketKey), capacity, refillPerSec);

    if (res && typeof res.set === 'function') {
      res.set('X-RateLimit-Limit', String(capacity));
      res.set('X-RateLimit-Remaining', String(result.remaining));
    }

    if (result.allowed) {
      return next();
    }

    if (res && typeof res.set === 'function') {
      res.set('Retry-After', String(result.retryAfter));
    }

    if (res && typeof res.status === 'function' && typeof res.json === 'function') {
      return res.status(429).json({
        error: {
          code: 'RATE_LIMITED',
        },
      });
    }

    const error = new Error('Rate limit exceeded');
    error.status = 429;
    error.code = 'RATE_LIMITED';
    error.retryAfter = result.retryAfter;
    return next(error);
  };
}

function byIp(config = {}) {
  const trustProxy = Boolean(config.trustProxy);
  return function ipKey(req) {
    if (trustProxy) {
      const forwarded = req && req.headers ? req.headers['x-forwarded-for'] : undefined;
      if (forwarded) {
        const first = String(forwarded).split(',')[0].trim();
        if (first) {
          return first;
        }
      }
    }
    if (req && req.ip) {
      return req.ip;
    }
    if (req && req.socket && req.socket.remoteAddress) {
      return req.socket.remoteAddress;
    }
    if (req && req.connection && req.connection.remoteAddress) {
      return req.connection.remoteAddress;
    }
    return 'unknown';
  };
}

function byPrincipal(req) {
  if (!req) {
    return 'anonymous';
  }
  if (req.principal && req.principal.id !== undefined && req.principal.id !== null) {
    return `principal:${req.principal.id}`;
  }
  if (req.user && req.user.id !== undefined && req.user.id !== null) {
    return `principal:${req.user.id}`;
  }
  if (req.auth && req.auth.principalId !== undefined && req.auth.principalId !== null) {
    return `principal:${req.auth.principalId}`;
  }
  return 'anonymous';
}

function byToken(req) {
  if (!req) {
    return 'anonymous';
  }
  let token;
  if (req.token) {
    token = req.token;
  } else if (req.auth && req.auth.token) {
    token = req.auth.token;
  } else if (req.headers) {
    const authHeader = req.headers.authorization || req.headers.Authorization;
    if (authHeader && typeof authHeader === 'string') {
      const match = authHeader.match(/^Bearer\s+(.+)$/i);
      if (match) {
        token = match[1];
      }
    }
    if (!token && req.headers['x-api-key']) {
      token = req.headers['x-api-key'];
    }
  }
  if (!token) {
    return 'anonymous';
  }
  return `token:${token}`;
}

module.exports = {
  createRateLimiter,
  rateLimit,
  byIp,
  byPrincipal,
  byToken,
};