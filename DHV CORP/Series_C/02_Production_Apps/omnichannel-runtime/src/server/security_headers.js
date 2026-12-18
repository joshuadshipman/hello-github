'use strict';

/**
 * Security headers and CORS policy for the runtime server.
 *
 * Applies:
 *   - X-Content-Type-Options: nosniff
 *   - Referrer-Policy: no-referrer
 *   - Cache-Control: no-store on API responses
 *   - Strict-Transport-Security when config.profile is staging|production
 *   - x-powered-by disabled
 *   - No CORS headers at all on non-chat routes
 */

const CHAT_ROUTE_PREFIXES = ['/chat', '/api/chat', '/v1/chat'];

const API_ROUTE_PREFIXES = ['/api', '/v1'];

const HSTS_VALUE = 'max-age=31536000; includeSubDomains';

function isChatRoute(pathname) {
  if (typeof pathname !== 'string' || pathname.length === 0) {
    return false;
  }
  return CHAT_ROUTE_PREFIXES.some((prefix) => {
    return pathname === prefix || pathname.startsWith(prefix + '/');
  });
}

function isApiRoute(pathname) {
  if (typeof pathname !== 'string' || pathname.length === 0) {
    return false;
  }
  return API_ROUTE_PREFIXES.some((prefix) => {
    return pathname === prefix || pathname.startsWith(prefix + '/');
  });
}

function shouldEnableHsts(config) {
  if (!config || typeof config !== 'object') {
    return false;
  }
  const profile = config.profile;
  return profile === 'staging' || profile === 'production';
}

function getRequestPathname(req) {
  if (!req) {
    return '/';
  }
  if (typeof req.path === 'string' && req.path.length > 0) {
    return req.path;
  }
  if (typeof req.url === 'string' && req.url.length > 0) {
    const queryIndex = req.url.indexOf('?');
    return queryIndex === -1 ? req.url : req.url.slice(0, queryIndex);
  }
  return '/';
}

function applySecurityHeaders(res, options) {
  const opts = options || {};
  const pathname = typeof opts.pathname === 'string' ? opts.pathname : '/';
  const config = opts.config || {};

  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');

  if (isApiRoute(pathname)) {
    res.setHeader('Cache-Control', 'no-store');
  }

  if (shouldEnableHsts(config)) {
    res.setHeader('Strict-Transport-Security', HSTS_VALUE);
  }

  res.removeHeader('X-Powered-By');
}

function applyCorsPolicy(res, options) {
  const opts = options || {};
  const pathname = typeof opts.pathname === 'string' ? opts.pathname : '/';

  if (isChatRoute(pathname)) {
    return;
  }

  res.removeHeader('Access-Control-Allow-Origin');
  res.removeHeader('Access-Control-Allow-Methods');
  res.removeHeader('Access-Control-Allow-Headers');
  res.removeHeader('Access-Control-Allow-Credentials');
  res.removeHeader('Access-Control-Expose-Headers');
  res.removeHeader('Access-Control-Max-Age');
}

function securityHeadersMiddleware(config) {
  const cfg = config || {};
  return function securityHeaders(req, res, next) {
    const pathname = getRequestPathname(req);

    applySecurityHeaders(res, { pathname, config: cfg });
    applyCorsPolicy(res, { pathname });

    if (typeof next === 'function') {
      next();
    }
  };
}

module.exports = {
  CHAT_ROUTE_PREFIXES,
  API_ROUTE_PREFIXES,
  HSTS_VALUE,
  isChatRoute,
  isApiRoute,
  shouldEnableHsts,
  getRequestPathname,
  applySecurityHeaders,
  applyCorsPolicy,
  securityHeadersMiddleware,
};