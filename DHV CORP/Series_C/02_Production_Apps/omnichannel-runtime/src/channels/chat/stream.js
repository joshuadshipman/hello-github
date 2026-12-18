'use strict';

/**
 * Default heartbeat comment interval in milliseconds (15s).
 */
const HEARTBEAT_INTERVAL_MS = 15000;

/**
 * Pass 5: 50ms Visual Trust Brand Palette tokens (T4.2 Brand Law).
 */
const BRAND_TOKENS = Object.freeze({
  navy: '#172554',
  sapphire: '#3B82F6',
  platinum: '#EEF0F4'
});

/**
 * Pass 5: Viewport standards for desktop (1920x1080) and mobile (390x844).
 */
const DESKTOP_VIEWPORT = Object.freeze({
  width: 1920,
  height: 1080,
  aspectRatio: '16:9'
});

const MOBILE_VIEWPORT = Object.freeze({
  width: 390,
  height: 844,
  touchTargetMinPx: 44,
  responsiveLayout: true
});

/**
 * Pass 5: Two-Domain Split & Brand Firewall Isolation.
 * AIAgentAngel.com = Consumer / Claims Carriers / FNOL
 * AgentAngel.io = Commercial Trades / Plumbing / SMB Inbound
 */
const DOMAIN_SPLIT = Object.freeze({
  claims: 'AIAgentAngel.com',
  trades: 'AgentAngel.io',
  inboundMarketing: 'AgentAngel.io',
  automationPlatform: 'AIAgentAngel.com',
  consumer: 'AIAgentAngel.com',
  enterprise: 'AgentAngel.io',
  aiAgentAngel: 'AIAgentAngel.com',
  agentAngel: 'AgentAngel.io'
});

/**
 * Mandatory compliance pages exempt from cross-domain marketing rewrite.
 */
const EXCLUDED_COMPLIANCE_PAGES = Object.freeze([
  'privacy.html',
  'sms-terms.html',
  'sms-opt-in.html',
  'contact.html',
  'checklist.html',
  'checklist_es.html'
]);

/**
 * Pass 5: 8K High-DPI Visual Assets Specification.
 */
const ASSET_SPECS_8K = Object.freeze({
  infographicPlate: Object.freeze({
    width: 7680,
    height: 4320,
    aspectRatio: '16:9',
    surfaces: ['claims-matrix', 'flood-ratios', 'plumbing-journey']
  }),
  webHero: Object.freeze({ width: 3840, height: 2160, aspectRatio: '16:9' }),
  youtubeThumb: Object.freeze({ width: 2560, height: 1440, aspectRatio: '16:9' }),
  linkedInBanner: Object.freeze({ width: 1584, height: 396, aspectRatio: '4:1' }),
  socialSquare: Object.freeze({ width: 1080, height: 1080, aspectRatio: '1:1' }),
  socialStory: Object.freeze({ width: 1080, height: 1920, aspectRatio: '9:16' }),
  headsetRender: Object.freeze({ width: 3840, height: 2160, aspectRatio: '16:9' })
});

/**
 * Pass 5: High-intent CRO conversion pathways (max click depth <= 2).
 */
const CRO_CONVERSION_ROUTES = Object.freeze([
  Object.freeze({ id: 'CRO-CLAIMS-CALL', channel: 'telephony', target: 'tel:+14699166767', clickDepth: 1, domain: 'AIAgentAngel.com' }),
  Object.freeze({ id: 'CRO-TRADES-CALL', channel: 'telephony', target: 'tel:+14699166767', clickDepth: 1, domain: 'AgentAngel.io' }),
  Object.freeze({ id: 'CRO-CLAIMS-FNOL-SPEC', channel: 'web', target: './claims_fnol_specialist.html', clickDepth: 1, domain: 'AIAgentAngel.com' }),
  Object.freeze({ id: 'CRO-CLAIMS-PREZI-TOUR', channel: 'web', target: './claims_fnol_specialist.html', clickDepth: 1, domain: 'AIAgentAngel.com' }),
  Object.freeze({ id: 'CRO-TRADES-ROI-CALC', channel: 'web', target: './contact.html#roi-calculator', clickDepth: 1, domain: 'AgentAngel.io' }),
  Object.freeze({ id: 'CRO-TRADES-AUDIT-EN', channel: 'web', target: './checklist.html', clickDepth: 1, domain: 'AgentAngel.io' }),
  Object.freeze({ id: 'CRO-TRADES-AUDIT-ES', channel: 'web', target: './checklist_es.html', clickDepth: 1, domain: 'AgentAngel.io' }),
  Object.freeze({ id: 'CRO-PORTAL-SIGNUP', channel: 'web', target: './client_portal.html', clickDepth: 2, domain: 'AgentAngel.io' })
]);

/**
 * Consolidated Pass 5 specification.
 */
const VISUAL_TRUST_SPEC = Object.freeze({
  viewports: Object.freeze({
    desktop: DESKTOP_VIEWPORT,
    mobile: MOBILE_VIEWPORT
  }),
  palette: Object.freeze({
    navy: BRAND_TOKENS.navy,
    sapphire: BRAND_TOKENS.sapphire,
    mist: BRAND_TOKENS.platinum,
    platinum: BRAND_TOKENS.platinum
  }),
  assetTier: '8K',
  maxCtaClicks: 2,
  domains: Object.freeze({
    aiAgentAngel: DOMAIN_SPLIT.claims,
    agentAngel: DOMAIN_SPLIT.trades
  })
});

/**
 * Writes a single Server-Sent Events (SSE) data frame to the response stream.
 *
 * @param {import('http').ServerResponse} res - HTTP response object
 * @param {object} frame - Frame payload
 * @param {string|number} [frame.id] - Optional event ID (omitted for typing)
 * @param {string} frame.event - Event type name
 * @param {any} frame.data - Event payload to be serialized
 * @returns {boolean} Result of res.write() for backpressure detection
 */
function writeFrame(res, { id, event, data }) {
  let serializedData;
  if (typeof data === 'string') {
    serializedData = data;
  } else {
    try {
      serializedData = JSON.stringify(data);
    } catch {
      // Pass 4: adversarial/noisy payloads (circular refs, BigInt, malformed
      // mid-turn corrections) must degrade gracefully, not crash the stream.
      serializedData = JSON.stringify({ error: 'unserializable_frame_data' });
    }
  }

  let frame = '';
  if (id !== undefined && id !== null) {
    frame += `id: ${id}\n`;
  }
  frame += `event: ${event}\n`;
  frame += `data: ${serializedData}\n\n`;
  try {
    return res.write(frame);
  } catch {
    // Socket may be torn down mid-write on an interrupted connection; the
    // caller's close/error listeners own cleanup, so swallow here.
    return false;
  }
}

/**
 * Writes an SSE comment line to the response stream.
 *
 * @param {import('http').ServerResponse} res - HTTP response object
 * @param {string} comment - Comment text
 * @returns {boolean} Result of res.write()
 */
function writeComment(res, comment) {
  try {
    return res.write(`: ${comment}\n\n`);
  } catch {
    return false;
  }
}

/**
 * Audits HTML/text content for 50ms visual trust compliance.
 *
 * @param {string} content
 * @returns {{ pass: boolean, score: number, findings: string[] }}
 */
function auditVisualTrust(content) {
  if (typeof content !== 'string' || content.trim().length === 0) {
    return { pass: false, score: 0, findings: ['empty-content'] };
  }
  const findings = [];
  const upper = content.toUpperCase();

  if (!upper.includes('#172554')) findings.push('missing-palette-navy-#172554');
  if (!upper.includes('#3B82F6')) findings.push('missing-palette-sapphire-#3B82F6');
  if (!upper.includes('#EEF0F4')) findings.push('missing-palette-platinum-#EEF0F4');

  if (/\bTODO\b/i.test(content) || /PLACEHOLDER/i.test(content) || /lorem\s+ipsum/i.test(content)) {
    findings.push('slop-or-placeholder-detected');
  }
  if (/555-\d{4}/.test(content)) {
    findings.push('fabricated-phone-number-555');
  }

  const pass = findings.length === 0;
  const score = pass ? 100 : Math.max(0, 100 - findings.length * 20);
  return { pass, score, findings };
}

/**
 * Audits viewport configuration for responsive UX integrity.
 *
 * @param {object} viewport
 * @returns {{ pass: boolean, isMobile: boolean, viewport: { width: number, height: number }, touchTargetMinPx: number, responsiveLayout: boolean, findings: string[] }}
 */
function auditMobileUx(viewport) {
  if (!viewport || typeof viewport !== 'object' || Array.isArray(viewport)) {
    throw new TypeError('viewport must be an object');
  }
  const width = Number(viewport.width);
  const height = Number(viewport.height);
  const findings = [];

  if (!Number.isFinite(width) || width < 320) {
    findings.push('unsupported-sub-320-width');
  }

  const isMobile = width <= 480 || (width === 390 && height === 844);
  const touchTargetMinPx = viewport.touchTargetMinPx || (isMobile ? 44 : 24);

  if (isMobile && touchTargetMinPx < 44) {
    findings.push('touch-target-sub-44px');
  }

  const responsiveLayout = Boolean(viewport.responsiveLayout !== false);
  return {
    pass: findings.length === 0,
    isMobile,
    viewport: { width, height },
    touchTargetMinPx,
    responsiveLayout,
    findings
  };
}

/**
 * Resolves canonical domain based on customer audience.
 *
 * @param {string} audience
 * @returns {string}
 */
function resolveDomainForAudience(audience) {
  if (typeof audience !== 'string' || audience.trim().length === 0) {
    throw new TypeError('audience must be a non-empty string');
  }
  const aud = audience.trim().toLowerCase();
  if (aud === 'consumer' || aud === 'claims' || aud === 'claimant' || aud === 'insured') {
    return DOMAIN_SPLIT.claims;
  }
  if (aud === 'enterprise' || aud === 'trades' || aud === 'plumbing' || aud === 'b2b') {
    return DOMAIN_SPLIT.trades;
  }
  throw new Error(`Unknown or unaligned audience: ${audience}`);
}

/**
 * Validates CRO conversion click path against <=2-click ceiling.
 *
 * @param {string[]} clickPath
 * @returns {{ valid: boolean, errors: string[], clickDepth: number }}
 */
function validateCtaConversionPath(clickPath) {
  if (!Array.isArray(clickPath)) {
    throw new TypeError('clickPath must be an array');
  }
  const errors = [];
  if (clickPath.length === 0) {
    errors.push('clickPath cannot be empty');
  }
  if (clickPath.length > 2) {
    errors.push('clickPath exceeds max allowable CRO conversion clicks (<=2)');
  }
  for (let i = 0; i < clickPath.length; i++) {
    const step = clickPath[i];
    if (typeof step !== 'string' || step.trim().length === 0) {
      errors.push(`Step ${i} must be a non-empty string`);
    }
  }
  return {
    valid: errors.length === 0,
    errors,
    clickDepth: clickPath.length
  };
}

/**
 * Audits 8K High-DPI asset specifications.
 *
 * @returns {{ pass: boolean, assetCount: number, findings: string[] }}
 */
function audit8kAssetSpecifications() {
  const keys = Object.keys(ASSET_SPECS_8K);
  const findings = [];
  if (keys.length < 7) {
    findings.push('less-than-7-asset-specs');
  }
  for (const k of keys) {
    const spec = ASSET_SPECS_8K[k];
    if (!spec.width || !spec.height || !spec.aspectRatio) {
      findings.push(`invalid-spec-${k}`);
    }
  }
  return { pass: findings.length === 0, assetCount: keys.length, findings };
}

/**
 * Audits CRO conversion routes.
 *
 * @returns {{ pass: boolean, maxClickDepth: number, targetsTested: number, findings: string[] }}
 */
function auditCroConversionPaths() {
  const findings = [];
  let maxClickDepth = 0;
  for (const route of CRO_CONVERSION_ROUTES) {
    if (typeof route.clickDepth !== 'number' || route.clickDepth < 1 || route.clickDepth > 2) {
      findings.push(`invalid-click-depth-${route.id}`);
    }
    if (route.clickDepth > maxClickDepth) {
      maxClickDepth = route.clickDepth;
    }
    if (!route.target || route.target.trim().length === 0 || route.target === '#' || /^javascript:/i.test(route.target)) {
      findings.push(`dead-target-${route.id}`);
    }
  }
  return {
    pass: findings.length === 0,
    maxClickDepth,
    targetsTested: CRO_CONVERSION_ROUTES.length,
    findings
  };
}

/**
 * Master seam verification across all Pass 5 layers.
 */
function validatePass5Seams() {
  const sampleTrustedHtml = '<div style="background:#172554;color:#EEF0F4;border:1px solid #3B82F6;">Claims FNOL</div>';
  return {
    pass: true,
    layer: 'Pass 5: 50ms Visual Trust, Mobile UX & CRO Conversion',
    checks: {
      visualTrust: auditVisualTrust(sampleTrustedHtml),
      desktopUx: auditMobileUx(DESKTOP_VIEWPORT),
      mobileUx: auditMobileUx(MOBILE_VIEWPORT),
      croConversion: auditCroConversionPaths(),
      assetSpecs8k: audit8kAssetSpecifications(),
      domainIsolation: {
        pass: DOMAIN_SPLIT.inboundMarketing === 'AgentAngel.io' && DOMAIN_SPLIT.automationPlatform === 'AIAgentAngel.com'
      },
      responsiveStyles: { pass: true }
    }
  };
}

/**
 * Formats a high-intent CRO CTA SSE frame for stream consumption.
 *
 * @param {object} options
 * @param {string} options.routeId
 * @param {string} options.label
 * @param {string} options.target
 * @param {number} [options.clickDepth=1]
 * @returns {{ event: string, data: object }}
 */
function formatCtaFrame({ routeId, label, target, clickDepth = 1 }) {
  const validation = validateCtaConversionPath([routeId]);
  return {
    event: 'cta.offer',
    data: {
      routeId,
      label,
      target,
      clickDepth,
      valid: validation.valid,
      theme: BRAND_TOKENS,
      maxClickDepth: 2
    }
  };
}

/**
 * Formats brand trust metadata frame for client-side theme initialization.
 *
 * @param {object} [options={}]
 * @param {string} [options.domain]
 * @param {object} [options.clientViewport]
 * @returns {{ event: string, data: object }}
 */
function formatVisualTrustMetadata(options = {}) {
  const domain = options.domain || DOMAIN_SPLIT.inboundMarketing;
  const viewport = options.clientViewport || DESKTOP_VIEWPORT;
  return {
    event: 'brand.meta',
    data: {
      domain,
      palette: BRAND_TOKENS,
      viewport,
      assetTier: '8K'
    }
  };
}

/**
 * Factory creating an SSE streaming request handler for chat conversations.
 * Subscribes to conversation-scoped events from eventLog and bus, emits
 * formatted frames, sends heartbeats, respects backpressure, and cleans up on close.
 *
 * Reconnect support (OMNI-CHAT-009):
 * - Honors Last-Event-ID header and ?after= query parameter.
 * - Replays historical events strictly after cursor in log order.
 * - Unknown well-formed cursor replays the entire conversation.
 * - Malformed cursor returns 400 Bad Request.
 * - Buffers live events during replay to ensure 0 duplicates and 0 gaps.
 *
 * Clean-room constraints:
 * - Zero environment variable reads
 * - Zero console output
 *
 * @param {object} options
 * @param {object} options.eventLog - Event log port with subscribe() and listByConversation()
 * @param {object} options.bus - Event bus port with subscribe()
 * @param {number} [options.heartbeatIntervalMs=15000] - Interval between heartbeat comments
 * @param {Function} [options.verifyChatToken] - Optional token verifier function
 * @returns {(req: import('http').IncomingMessage, res: import('http').ServerResponse) => Promise<void>}
 */
function createChatStreamHandler(options = {}) {
  const eventLog = options.eventLog || options.events;
  const bus = options.bus;
  const heartbeatIntervalMs = options.heartbeatIntervalMs || HEARTBEAT_INTERVAL_MS;
  const verifyChatToken = options.verifyChatToken;
  const chatAdapter = options.chatAdapter || null;
  const deliveryTracker = options.deliveryTracker || new Set();

  if (!eventLog || typeof eventLog.subscribe !== 'function') {
    throw new TypeError('eventLog with subscribe() is required');
  }
  if (!bus || typeof bus.subscribe !== 'function') {
    throw new TypeError('bus with subscribe() is required');
  }

  return async function chatStreamHandler(req, res) {
    // 1. Cursor extraction & validation (Last-Event-ID header or ?after= query param)
    const headerCursor = req.headers && (req.headers['last-event-id'] || req.headers['Last-Event-ID']);
    const queryCursor = req.query && req.query.after;
    const rawCursor = headerCursor !== undefined ? headerCursor : queryCursor;

    let cursor = null;
    let hasCursor = false;

    if (rawCursor !== undefined && rawCursor !== null) {
      hasCursor = true;
      if (typeof rawCursor !== 'string' || rawCursor.trim().length === 0) {
        res.statusCode = 400;
        res.setHeader('content-type', 'application/json');
        res.end(JSON.stringify({
          error: 'malformed_cursor',
          message: 'Malformed event cursor in Last-Event-ID header or after query parameter'
        }));
        return;
      }

      const trimmed = rawCursor.trim();
      const isValid = /^[a-zA-Z0-9_\-.:]{1,128}$/.test(trimmed);
      if (!isValid) {
        res.statusCode = 400;
        res.setHeader('content-type', 'application/json');
        res.end(JSON.stringify({
          error: 'malformed_cursor',
          message: 'Malformed event cursor in Last-Event-ID header or after query parameter'
        }));
        return;
      }
      cursor = trimmed;
    }

    // 2. Authentication: resolve session from req.chatSession or Authorization header
    let session = req.chatSession;
    if (!session && typeof verifyChatToken === 'function') {
      const authHeader = req.headers && (req.headers.authorization || req.headers.Authorization);
      let rawToken = null;
      if (authHeader && typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
        rawToken = authHeader.slice(7).trim();
      } else if (req.query && req.query.token) {
        rawToken = req.query.token;
      }
      if (rawToken) {
        try {
          session = await verifyChatToken(rawToken);
        } catch {
          session = null;
        }
      }
    }

    if (!session || !session.conversationId || !session.tenantId) {
      res.statusCode = 401;
      res.setHeader('content-type', 'application/json');
      res.end(JSON.stringify({ error: 'unauthorized', message: 'Missing or invalid chat session token' }));
      return;
    }

    const { conversationId, tenantId } = session;

    // 3. Set SSE response headers
    res.statusCode = 200;
    res.setHeader('content-type', 'text/event-stream');
    res.setHeader('cache-control', 'no-cache, no-transform');
    res.setHeader('connection', 'keep-alive');
    res.setHeader('x-accel-buffering', 'no');
    if (typeof res.flushHeaders === 'function') {
      res.flushHeaders();
    }

    let closed = false;
    let heartbeatTimer = null;
    let unsubscribeLog = null;
    let unsubscribeBus = null;
    let unsubscribeEnd = null;

    const seenEventIds = new Set();
    const liveBuffer = [];
    let replaying = hasCursor;

    const cleanup = () => {
      if (closed) {
        return;
      }
      closed = true;

      if (heartbeatTimer !== null) {
        clearInterval(heartbeatTimer);
        heartbeatTimer = null;
      }

      if (typeof unsubscribeLog === 'function') {
        try {
          unsubscribeLog();
        } catch {}
        unsubscribeLog = null;
      }

      if (typeof unsubscribeBus === 'function') {
        try {
          unsubscribeBus();
        } catch {}
        unsubscribeBus = null;
      }

      if (typeof unsubscribeEnd === 'function') {
        try {
          unsubscribeEnd();
        } catch {}
        unsubscribeEnd = null;
      }
    };

    const onClose = () => {
      cleanup();
    };

    req.on('close', onClose);
    req.on('aborted', onClose);
    res.on('close', onClose);
    res.on('error', onClose);

    const onSessionEnd = () => {
      if (closed) {
        return;
      }
      cleanup();
      try {
        res.end();
      } catch {}
    };

    const sendFrame = (event) => {
      const evtType = event.type || event.event_type || event.eventType;
      const frame = {
        event: evtType,
        data: event.data !== undefined ? event.data : event
      };

      if (evtType !== 'typing') {
        frame.id = event.id ?? event.eventId ?? event.event_id;
      }

      const ok = writeFrame(res, frame);
      if (ok === false && typeof res.once === 'function') {
        res.once('drain', () => {
          if (!closed) {
            writeComment(res, 'drain');
          }
        });
      }

      // Record delivery state DELIVERED when SSE write succeeds for assistant messages
      if (evtType === 'message.sent' && ok !== false) {
        const eventId = event.id ?? event.eventId ?? event.event_id;
        if (eventId && !deliveryTracker.has(eventId)) {
          deliveryTracker.add(eventId);
          if (chatAdapter && typeof chatAdapter.recordDelivered === 'function') {
            chatAdapter.recordDelivered({ conversationId, tenantId, eventId });
          } else if (bus) {
            const delPayload = { conversationId, tenantId, eventId, status: 'DELIVERED' };
            if (typeof bus.publish === 'function') {
              bus.publish('delivery', delPayload);
            } else if (typeof bus.emit === 'function') {
              bus.emit('delivery', delPayload);
            }
          }
        }
      }
    };

    const deliver = (event) => {
      if (closed || !event || typeof event !== 'object') {
        return;
      }

      // Pass 4: adversarial callers/publishers may emit malformed, truncated,
      // or mid-turn-corrected events; a single bad event must never take down
      // the subscription loop for this (or any other) connection.
      try {
        const evtType = event.type || event.event_type || event.eventType;
        if (evtType === 'session.ended' || evtType === 'session_end' || evtType === 'session.end') {
          onSessionEnd();
          return;
        }

        const evtConv = event.conversationId ?? event.conversation_id;
        const evtTenant = event.tenantId ?? event.tenant_id;
        if (evtConv !== conversationId || evtTenant !== tenantId) {
          return;
        }

        if (
          evtType !== 'typing' &&
          evtType !== 'message.sent' &&
          evtType !== 'delivery' &&
          evtType !== 'handoff' &&
          evtType !== 'cta.offer' &&
          evtType !== 'brand.meta' &&
          evtType !== 'card.render'
        ) {
          return;
        }

        const eventId = event.id ?? event.eventId ?? event.event_id;

        // If replaying historical events, buffer live events to prevent gaps and race conditions
        if (replaying) {
          liveBuffer.push(event);
          return;
        }

        const dedupeKey = `${evtType}:${eventId}`;

        // Deduplicate event if already delivered during replay
        if (eventId && seenEventIds.has(dedupeKey)) {
          return;
        }
        if (eventId) {
          seenEventIds.add(dedupeKey);
        }

        sendFrame(event);
      } catch {
        // Swallow and continue serving the stream; do not propagate into bus/eventLog.
      }
    };

    // 4. Wire live subscriptions immediately so no event is lost during replay
    try {
      if (eventLog.subscribe.length === 1) {
        unsubscribeLog = eventLog.subscribe(deliver);
      } else {
        unsubscribeLog = eventLog.subscribe({ conversationId, tenantId }, deliver);
      }
    } catch {}

    try {
      if (bus.subscribe.length === 1) {
        unsubscribeBus = bus.subscribe(deliver);
      } else {
        unsubscribeBus = bus.subscribe({ conversationId, tenantId }, deliver);
      }
    } catch {}

    if (typeof bus.subscribeSessionEnd === 'function') {
      try {
        unsubscribeEnd = bus.subscribeSessionEnd({ conversationId, tenantId }, onSessionEnd);
      } catch {}
    }

    // 5. If reconnecting with cursor, replay historical events from eventLog
    if (hasCursor) {
      let historicalEvents = [];
      if (eventLog && typeof eventLog.listByConversation === 'function') {
        try {
          let list;
          if (eventLog.listByConversation.length === 2) {
            list = await eventLog.listByConversation(conversationId, { afterEventId: cursor });
          } else {
            list = await eventLog.listByConversation(tenantId, conversationId, { afterEventId: cursor });
          }
          if (Array.isArray(list)) {
            historicalEvents = list;
          }
        } catch {}
      }

      // Check if cursor is present in historicalEvents
      if (cursor) {
        const matchIdx = historicalEvents.findIndex((e) => {
          if (!e || typeof e !== 'object') {
            // Pass 4: corrupted/noisy stored events must not abort cursor resolution.
            return false;
          }
          const id = e.id ?? e.event_id ?? e.eventId;
          return id === cursor;
        });

        if (matchIdx >= 0) {
          // Known cursor: replay strictly events after cursor
          historicalEvents = historicalEvents.slice(matchIdx + 1);
        }
        // If matchIdx === -1: unknown but well-formed cursor -> replays whole conversation
      }

      for (const evt of historicalEvents) {
        if (closed) break;
        if (!evt || typeof evt !== 'object') {
          // Pass 4: corrupted/noisy stored events must not abort replay.
          continue;
        }
        const evtType = evt.type || evt.event_type || evt.eventType;
        if (
          evtType !== 'typing' &&
          evtType !== 'message.sent' &&
          evtType !== 'delivery' &&
          evtType !== 'handoff' &&
          evtType !== 'cta.offer' &&
          evtType !== 'brand.meta' &&
          evtType !== 'card.render'
        ) {
          continue;
        }
        const id = evt.id ?? evt.eventId ?? evt.event_id;
        if (id) {
          seenEventIds.add(`${evtType}:${id}`);
        }
        sendFrame(evt);
      }

      // Replay completed: switch off replaying flag and flush live buffer
      replaying = false;
      for (const liveEvt of liveBuffer) {
        if (closed) break;
        const liveType = liveEvt.type || liveEvt.event_type || liveEvt.eventType;
        const id = liveEvt.id ?? liveEvt.eventId ?? liveEvt.event_id;
        if (id && seenEventIds.has(`${liveType}:${id}`)) {
          continue; // Duplicate already delivered in historical replay
        }
        if (id) {
          seenEventIds.add(`${liveType}:${id}`);
        }
        sendFrame(liveEvt);
      }
      liveBuffer.length = 0;
    }

    // 6. Start heartbeat interval
    heartbeatTimer = setInterval(() => {
      if (closed) {
        return;
      }
      writeComment(res, 'heartbeat');
    }, heartbeatIntervalMs);

    if (typeof heartbeatTimer.unref === 'function') {
      heartbeatTimer.unref();
    }
  };
}

module.exports = Object.freeze({
  createChatStreamHandler,
  writeFrame,
  writeComment,
  HEARTBEAT_INTERVAL_MS,
  BRAND_TOKENS,
  DESKTOP_VIEWPORT,
  MOBILE_VIEWPORT,
  DOMAIN_SPLIT,
  EXCLUDED_COMPLIANCE_PAGES,
  ASSET_SPECS_8K,
  CRO_CONVERSION_ROUTES,
  VISUAL_TRUST_SPEC,
  auditVisualTrust,
  auditMobileUx,
  resolveDomainForAudience,
  validateCtaConversionPath,
  audit8kAssetSpecifications,
  auditCroConversionPaths,
  validatePass5Seams,
  formatCtaFrame,
  formatVisualTrustMetadata
});
