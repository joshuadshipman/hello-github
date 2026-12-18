'use strict';

/**
 * Origin guard middleware for chat requests.
 *
 * Admits a chat request only when its Origin header exactly equals one of the
 * tenant's allowed origins (scheme + host + port). No wildcards, no substring
 * or suffix matching. On success it sets Access-Control-Allow-Origin to the
 * exact matched origin and adds Vary: Origin. Missing or unknown origins are
 * rejected with 403.
 */

function normalizeAllowedOrigins(widgetConfig) {
  if (!widgetConfig || typeof widgetConfig !== 'object') {
    return [];
  }
  const raw = widgetConfig.allowed_origins;
  if (!Array.isArray(raw)) {
    return [];
  }
  const result = [];
  for (const entry of raw) {
    if (typeof entry !== 'string') {
      continue;
    }
    const trimmed = entry.trim();
    if (trimmed.length === 0) {
      continue;
    }
    // Reject any wildcard entries outright; they must never admit an origin.
    if (trimmed.includes('*')) {
      continue;
    }
    result.push(trimmed);
  }
  return result;
}

function getTenantWidgetConfig(req) {
  if (req && req.tenant && req.tenant.widget_config) {
    return req.tenant.widget_config;
  }
  if (req && req.widget_config) {
    return req.widget_config;
  }
  if (req && req.tenantConfig && req.tenantConfig.widget_config) {
    return req.tenantConfig.widget_config;
  }
  return null;
}

function getOriginHeader(req) {
  if (!req || !req.headers) {
    return undefined;
  }
  const headers = req.headers;
  let value;
  if (typeof headers.get === 'function') {
    value = headers.get('origin');
  } else {
    value = headers.origin;
    if (value === undefined) {
      value = headers.Origin;
    }
  }
  if (Array.isArray(value)) {
    value = value.length > 0 ? value[0] : undefined;
  }
  return value;
}

function setHeader(res, name, value) {
  if (!res) {
    return;
  }
  if (typeof res.setHeader === 'function') {
    res.setHeader(name, value);
    return;
  }
  if (typeof res.set === 'function') {
    res.set(name, value);
    return;
  }
  if (!res.headers) {
    res.headers = {};
  }
  res.headers[name] = value;
}

function sendForbidden(res) {
  if (!res) {
    return;
  }
  if (typeof res.status === 'function') {
    res.status(403);
  } else {
    res.statusCode = 403;
  }
  if (typeof res.json === 'function') {
    res.json({ error: 'forbidden_origin' });
    return;
  }
  if (typeof res.send === 'function') {
    res.send('forbidden_origin');
    return;
  }
  if (typeof res.end === 'function') {
    res.end('forbidden_origin');
  }
}

function originGuard(options) {
  const opts = options || {};

  return function originGuardMiddleware(req, res, next) {
    const widgetConfig = getTenantWidgetConfig(req);
    const allowedOrigins = normalizeAllowedOrigins(widgetConfig);
    const origin = getOriginHeader(req);

    if (typeof origin !== 'string' || origin.length === 0) {
      sendForbidden(res);
      return;
    }

    let matched = null;
    for (const allowed of allowedOrigins) {
      if (allowed === origin) {
        matched = allowed;
        break;
      }
    }

    if (matched === null) {
      sendForbidden(res);
      return;
    }

    setHeader(res, 'Access-Control-Allow-Origin', matched);
    setHeader(res, 'Vary', 'Origin');

    if (typeof next === 'function') {
      next();
    }
  };
}

module.exports = originGuard;
module.exports.originGuard = originGuard;
module.exports.normalizeAllowedOrigins = normalizeAllowedOrigins;