'use strict';

const { createHash } = require('crypto');

const DEFAULT_WINDOW_MS = 60 * 1000;
const DEFAULT_MAX = 20;
const DEFAULT_IP_WINDOW_MS = 60 * 1000;
const DEFAULT_IP_MAX = 60;
const DEFAULT_SESSION_WINDOW_MS = 60 * 60 * 1000;
const DEFAULT_SESSION_MAX = 10;
const ABUSE_TAG = 'ABUSE_SUSPECTED';
const ABUSE_THRESHOLD = 3;
const ABUSE_COOLDOWN_MS = 600 * 1000;

const FIXED_REPLY = {
  en: 'You have reached the message limit for this conversation. Please try again later.',
  es: 'Ha alcanzado el límite de mensajes para esta conversación. Inténtelo de nuevo más tarde.',
  fr: 'Vous avez atteint la limite de messages pour cette conversation. Veuillez réessayer plus tard.',
  de: 'Sie haben das Nachrichtenlimit für diese Unterhaltung erreicht. Bitte versuchen Sie es später erneut.',
  pt: 'Você atingiu o limite de mensagens para esta conversa. Tente novamente mais tarde.',
  it: 'Hai raggiunto il limite di messaggi per questa conversazione. Riprova più tardi.',
  ja: 'この会話のメッセージ上限に達しました。しばらくしてからもう一度お試しください。',
  ko: '이 대화의 메시지 한도에 도달했습니다. 나중에 다시 시도해 주세요.',
  zh: '您已达到此对话的消息上限。请稍后再试。',
};

function hashKey(value) {
  return createHash('sha256').update(String(value)).digest('hex');
}

function createLimiter(options = {}) {
  const clock = options.clock || (() => Date.now());
  const windowMs = options.windowMs || DEFAULT_WINDOW_MS;
  const max = options.max || DEFAULT_MAX;
  const ipWindowMs = options.ipWindowMs || DEFAULT_IP_WINDOW_MS;
  const ipMax = options.ipMax || DEFAULT_IP_MAX;
  const sessionWindowMs = options.sessionWindowMs || DEFAULT_SESSION_WINDOW_MS;
  const sessionMax = options.sessionMax || DEFAULT_SESSION_MAX;
  const abuseThreshold = options.abuseThreshold || ABUSE_THRESHOLD;
  const abuseCooldownMs = options.abuseCooldownMs || ABUSE_COOLDOWN_MS;

  const buckets = new Map();
  const ipBuckets = new Map();
  const sessionBuckets = new Map();
  const abuseState = new Map();

  function prune(map, key, now, ttl) {
    const entry = map.get(key);
    if (!entry) return null;
    if (now - entry.start >= ttl) {
      map.delete(key);
      return null;
    }
    return entry;
  }

  function checkBucket(map, key, now, ttl, limit) {
    let entry = prune(map, key, now, ttl);
    if (!entry) {
      entry = { start: now, count: 0 };
      map.set(key, entry);
    }
    entry.count += 1;
    if (entry.count > limit) {
      const retryAfterMs = Math.max(0, entry.start + ttl - now);
      return { allowed: false, retryAfterMs, remaining: 0 };
    }
    return { allowed: true, retryAfterMs: 0, remaining: limit - entry.count };
  }

  function checkConversation(conversationId, now) {
    const key = hashKey(conversationId);
    return checkBucket(buckets, key, now, windowMs, max);
  }

  function checkIp(ip, now) {
    const key = hashKey(ip);
    return checkBucket(ipBuckets, key, now, ipWindowMs, ipMax);
  }

  function checkSession(ip, now) {
    const key = hashKey(ip);
    return checkBucket(sessionBuckets, key, now, sessionWindowMs, sessionMax);
  }

  function recordAbuseHit(conversationId, now) {
    const key = hashKey(conversationId);
    let state = abuseState.get(key);
    if (!state) {
      state = { hits: 0, tagged: false, cooldownUntil: 0 };
      abuseState.set(key, state);
    }
    state.hits += 1;
    if (state.hits >= abuseThreshold && !state.tagged) {
      state.tagged = true;
      state.cooldownUntil = now + abuseCooldownMs;
      return { tag: true, cooldownUntil: state.cooldownUntil };
    }
    return { tag: false, cooldownUntil: state.cooldownUntil };
  }

  function resetAbuseHits(conversationId) {
    const key = hashKey(conversationId);
    const state = abuseState.get(key);
    if (!state) return;
    if (state.tagged && state.cooldownUntil > clock()) {
      return;
    }
    state.hits = 0;
    if (state.tagged && state.cooldownUntil <= clock()) {
      state.tagged = false;
      state.cooldownUntil = 0;
    }
  }

  function getAbuseState(conversationId, now) {
    const key = hashKey(conversationId);
    const state = abuseState.get(key);
    if (!state) return { tagged: false, cooldownUntil: 0 };
    if (state.tagged && state.cooldownUntil <= now) {
      state.tagged = false;
      state.cooldownUntil = 0;
      state.hits = 0;
    }
    return { tagged: state.tagged, cooldownUntil: state.cooldownUntil };
  }

  function fixedReply(locale) {
    const normalized = String(locale || 'en').toLowerCase().split('-')[0];
    return FIXED_REPLY[normalized] || FIXED_REPLY.en;
  }

  function gate(conversationId, locale, now) {
    const state = getAbuseState(conversationId, now);
    if (state.tagged && state.cooldownUntil > now) {
      return fixedReply(locale);
    }
    return null;
  }

  function checkMessage({ conversationId, ip, locale }) {
    const now = clock();
    const abuse = getAbuseState(conversationId, now);
    if (abuse.tagged && abuse.cooldownUntil > now) {
      return {
        allowed: false,
        status: 429,
        retryAfterMs: abuse.cooldownUntil - now,
        fixedReply: fixedReply(locale),
        abuse: true,
      };
    }

    const ipResult = checkIp(ip, now);
    if (!ipResult.allowed) {
      const abuseResult = recordAbuseHit(conversationId, now);
      return {
        allowed: false,
        status: 429,
        retryAfterMs: ipResult.retryAfterMs,
        fixedReply: null,
        abuse: abuseResult.tag,
      };
    }

    const convResult = checkConversation(conversationId, now);
    if (!convResult.allowed) {
      const abuseResult = recordAbuseHit(conversationId, now);
      return {
        allowed: false,
        status: 429,
        retryAfterMs: convResult.retryAfterMs,
        fixedReply: null,
        abuse: abuseResult.tag,
      };
    }

    resetAbuseHits(conversationId);
    return {
      allowed: true,
      status: 200,
      retryAfterMs: 0,
      fixedReply: null,
      abuse: false,
    };
  }

  function checkSessionCreate(ip) {
    const now = clock();
    const result = checkSession(ip, now);
    if (!result.allowed) {
      return {
        allowed: false,
        status: 429,
        retryAfterMs: result.retryAfterMs,
      };
    }
    return { allowed: true, status: 200, retryAfterMs: 0 };
  }

  return {
    checkMessage,
    checkSessionCreate,
    gate,
    fixedReply,
    getAbuseState,
    resetAbuseHits,
    recordAbuseHit,
    ABUSE_TAG,
    ABUSE_THRESHOLD,
    ABUSE_COOLDOWN_MS,
  };
}

module.exports = {
  createLimiter,
  ABUSE_TAG,
  ABUSE_THRESHOLD,
  ABUSE_COOLDOWN_MS,
  FIXED_REPLY,
  DEFAULT_WINDOW_MS,
  DEFAULT_MAX,
  DEFAULT_IP_WINDOW_MS,
  DEFAULT_IP_MAX,
  DEFAULT_SESSION_WINDOW_MS,
  DEFAULT_SESSION_MAX,
};