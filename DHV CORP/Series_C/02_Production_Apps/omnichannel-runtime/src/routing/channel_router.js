'use strict';

/**
 * Multi-Channel Router Interface and Router Factory
 *
 * Directs inbound communications across supported channels (VOICE, SMS, WEB_CHAT, EMAIL),
 * validates channel registry contracts, and enforces automated fallback routing
 * when the requested channel handler is unavailable or unhealthy.
 */

const { OmniError, ERROR_CODES } = require('../contracts/errors');

/**
 * Frozen dictionary of canonical supported communication channels.
 */
const CHANNELS = Object.freeze({
  VOICE: 'VOICE',
  SMS: 'SMS',
  WEB_CHAT: 'WEB_CHAT',
  EMAIL: 'EMAIL'
});

/**
 * List of canonical supported channel identifiers.
 */
const SUPPORTED_CHANNELS = Object.freeze(Object.values(CHANNELS));

/**
 * Normalizes and validates a channel name against supported channels.
 *
 * @param {string} channel
 * @returns {string} Normalized uppercase channel identifier
 * @throws {OmniError} If channel is not a valid supported channel
 */
function assertValidChannel(channel) {
  if (!channel || typeof channel !== 'string') {
    throw new OmniError(
      ERROR_CODES.VALIDATION_FAILED,
      `Channel identifier must be a non-empty string, got: ${typeof channel}`
    );
  }

  const upper = channel.trim().toUpperCase();
  if (!SUPPORTED_CHANNELS.includes(upper)) {
    throw new OmniError(
      ERROR_CODES.VALIDATION_FAILED,
      `Invalid channel "${channel}". Supported channels: ${SUPPORTED_CHANNELS.join(', ')}`
    );
  }

  return upper;
}

/**
 * Normalizes a channel handler into a standardized interface.
 *
 * @param {Function|{ handle: Function, isHealthy?: Function }} handler
 * @returns {{ handle: Function, isHealthy: Function }}
 */
function normalizeHandler(handler) {
  if (typeof handler === 'function') {
    return {
      handle: handler,
      isHealthy: async () => true
    };
  }

  if (handler && typeof handler === 'object' && typeof handler.handle === 'function') {
    return {
      handle: handler.handle.bind(handler),
      isHealthy: typeof handler.isHealthy === 'function'
        ? handler.isHealthy.bind(handler)
        : async () => true
    };
  }

  throw new OmniError(
    ERROR_CODES.VALIDATION_FAILED,
    'Channel handler must be a function or an object with a handle() method'
  );
}

/**
 * Creates a multi-channel communication router.
 *
 * @param {Object} [options={}]
 * @param {Record<string, any>|Map<string, any>} [options.registry] Initial channel handlers
 * @param {string} [options.fallbackChannel='VOICE'] Channel to fallback to on failure/unavailability
 * @returns {Readonly<{
 *   route: Function,
 *   resolve: Function,
 *   getHandler: Function,
 *   register: Function,
 *   registerHandler: Function,
 *   hasChannel: Function,
 *   getRegisteredChannels: Function,
 *   fallbackChannel: string,
 *   supportedChannels: string[]
 * }>}
 */
function createChannelRouter(options = {}) {
  const fallbackChannel = assertValidChannel(options.fallbackChannel || CHANNELS.VOICE);
  const handlerMap = new Map();

  // Populate initial registry if provided
  if (options.registry) {
    const entries = options.registry instanceof Map
      ? options.registry.entries()
      : Object.entries(options.registry);

    for (const [ch, handler] of entries) {
      const validCh = assertValidChannel(ch);
      handlerMap.set(validCh, normalizeHandler(handler));
    }
  }

  /**
   * Registers a handler for a specific channel.
   *
   * @param {string} channel
   * @param {Function|Object} handler
   */
  function register(channel, handler) {
    const validCh = assertValidChannel(channel);
    const normalized = normalizeHandler(handler);
    handlerMap.set(validCh, normalized);
    return router;
  }

  /**
   * Resolves the handler for a given channel.
   *
   * @param {string} channel
   * @returns {Object|null}
   */
  function resolve(channel) {
    const validCh = assertValidChannel(channel);
    return handlerMap.get(validCh) || null;
  }

  /**
   * Checks if a channel is registered.
   *
   * @param {string} channel
   * @returns {boolean}
   */
  function hasChannel(channel) {
    try {
      const validCh = assertValidChannel(channel);
      return handlerMap.has(validCh);
    } catch {
      return false;
    }
  }

  /**
   * Returns a list of currently registered channels.
   *
   * @returns {string[]}
   */
  function getRegisteredChannels() {
    return Array.from(handlerMap.keys());
  }

  /**
   * Routes an inbound message to the appropriate channel handler,
   * with automatic fallback routing if the primary handler is missing or unhealthy.
   *
   * Supports both:
   *   route(channel, message, context)
   *   route(messageWithChannel, context)
   *
   * @param {string|Object} channelOrMessage
   * @param {Object} [messageOrContext={}]
   * @param {Object} [optionalContext={}]
   * @returns {Promise<Object>} Routed outcome with metadata
   */
  async function route(channelOrMessage, messageOrContext = {}, optionalContext = {}) {
    let requestedChannel;
    let payload;
    let context;

    if (typeof channelOrMessage === 'string') {
      requestedChannel = assertValidChannel(channelOrMessage);
      payload = messageOrContext;
      context = optionalContext;
    } else if (channelOrMessage && typeof channelOrMessage === 'object') {
      if (!channelOrMessage.channel) {
        throw new OmniError(
          ERROR_CODES.VALIDATION_FAILED,
          'Message object must contain a "channel" property'
        );
      }
      requestedChannel = assertValidChannel(channelOrMessage.channel);
      payload = channelOrMessage;
      context = messageOrContext;
    } else {
      throw new OmniError(
        ERROR_CODES.VALIDATION_FAILED,
        'route requires a valid channel string or message object with a channel property'
      );
    }

    const primaryHandler = handlerMap.get(requestedChannel);
    let primaryHealthy = false;

    if (primaryHandler) {
      try {
        primaryHealthy = await primaryHandler.isHealthy();
      } catch {
        primaryHealthy = false;
      }
    }

    // 1. Attempt primary channel routing if registered and healthy
    if (primaryHandler && primaryHealthy) {
      try {
        const handlerResult = await primaryHandler.handle(payload, {
          ...context,
          channel: requestedChannel,
          isFallback: false
        });

        const envelope = {
          channel: requestedChannel,
          primaryChannel: requestedChannel,
          isFallback: false,
          result: handlerResult
        };

        if (handlerResult && typeof handlerResult === 'object' && !Array.isArray(handlerResult)) {
          return Object.freeze(Object.assign({}, handlerResult, envelope));
        }
        return Object.freeze(envelope);
      } catch (err) {
        // If primary channel fails during execution, proceed to fallback if fallback is different
        if (requestedChannel === fallbackChannel) {
          throw err;
        }
      }
    }

    // 2. Enforce fallback routing
    const fallbackHandler = handlerMap.get(fallbackChannel);
    let fallbackHealthy = false;

    if (fallbackHandler) {
      try {
        fallbackHealthy = await fallbackHandler.isHealthy();
      } catch {
        fallbackHealthy = false;
      }
    }

    if (!fallbackHandler || !fallbackHealthy) {
      throw new OmniError(
        ERROR_CODES.PROVIDER_UNAVAILABLE,
        `No available or healthy channel handler for requested channel "${requestedChannel}" or fallback "${fallbackChannel}"`
      );
    }

    const fallbackResult = await fallbackHandler.handle(payload, {
      ...context,
      channel: fallbackChannel,
      primaryChannel: requestedChannel,
      isFallback: true
    });

    const envelope = {
      channel: fallbackChannel,
      primaryChannel: requestedChannel,
      isFallback: true,
      result: fallbackResult
    };

    if (fallbackResult && typeof fallbackResult === 'object' && !Array.isArray(fallbackResult)) {
      return Object.freeze(Object.assign({}, fallbackResult, envelope));
    }
    return Object.freeze(envelope);
  }

  const router = Object.freeze({
    route,
    resolve,
    getHandler: resolve,
    register,
    registerHandler: register,
    hasChannel,
    getRegisteredChannels,
    fallbackChannel,
    supportedChannels: SUPPORTED_CHANNELS
  });

  return router;
}

module.exports = {
  CHANNELS,
  SUPPORTED_CHANNELS,
  createChannelRouter
};
