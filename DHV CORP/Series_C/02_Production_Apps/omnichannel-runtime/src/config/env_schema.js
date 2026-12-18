'use strict';

/**
 * Canonical environment variable inventory and schema for the omnichannel runtime.
 * Defines required profiles, secrecy categorization, and descriptions.
 */
const ENV_SCHEMA = [
  Object.freeze({
    name: 'OMNI_PROFILE',
    required_in: Object.freeze([]),
    secret: false,
    description: 'Runtime environment profile (dev, test, staging, production)'
  }),
  Object.freeze({
    name: 'PORT',
    required_in: Object.freeze([]),
    secret: false,
    description: 'HTTP server listening port'
  }),
  Object.freeze({
    name: 'PUBLIC_BASE_URL',
    required_in: Object.freeze(['staging', 'production']),
    secret: false,
    description: 'Public canonical base URL for webhooks and redirects'
  }),
  Object.freeze({
    name: 'TWILIO_ACCOUNT_SID',
    required_in: Object.freeze(['staging', 'production']),
    secret: true,
    description: 'Twilio Account SID for telephony and SMS'
  }),
  Object.freeze({
    name: 'TWILIO_AUTH_TOKEN',
    required_in: Object.freeze(['staging', 'production']),
    secret: true,
    description: 'Twilio Auth Token for webhook authentication and REST API'
  }),
  Object.freeze({
    name: 'STREAM_TOKEN_SECRET',
    required_in: Object.freeze(['staging', 'production']),
    secret: true,
    description: 'Secret key used to sign and verify audio stream tokens'
  }),
  Object.freeze({
    name: 'CHAT_TOKEN_SECRET',
    required_in: Object.freeze(['staging', 'production']),
    secret: true,
    description: 'Secret key used to sign and verify customer chat session tokens'
  }),
  Object.freeze({
    name: 'WIDGET_CONFIG_SECRET',
    required_in: Object.freeze(['staging', 'production']),
    secret: true,
    description: 'Secret key used to sign and verify embeddable widget configurations'
  }),
  Object.freeze({
    name: 'GEMINI_API_KEY',
    required_in: Object.freeze([]),
    secret: true,
    description: 'Google Gemini API key for multimodal reasoning and LLM fallback'
  }),
  Object.freeze({
    name: 'CARTESIA_API_KEY',
    required_in: Object.freeze([]),
    secret: true,
    description: 'Cartesia API key for ultra-low-latency voice synthesis'
  }),
  Object.freeze({
    name: 'CARTESIA_VOICE_ID',
    required_in: Object.freeze([]),
    secret: false,
    description: 'Cartesia voice model identifier for TTS audio output'
  }),
  Object.freeze({
    name: 'GOOGLE_APPLICATION_CREDENTIALS',
    required_in: Object.freeze([]),
    secret: false,
    description: 'Path to Google Cloud service account credentials JSON file'
  }),
  Object.freeze({
    name: 'FIELD_KEY_B64',
    required_in: Object.freeze([]),
    secret: true,
    description: 'Base64-encoded 256-bit AES encryption key for field-level data protection'
  }),
  Object.freeze({
    name: 'DATA_DIR',
    required_in: Object.freeze([]),
    secret: false,
    description: 'Filesystem directory for local data persistence and JSONL event logs'
  }),
  Object.freeze({
    name: 'ALLOW_LIVE_IN_DEV',
    required_in: Object.freeze([]),
    secret: false,
    description: 'Safety gate flag allowing real telephony provider calls in dev environment'
  }),
  Object.freeze({
    name: 'TRUST_PROXY',
    required_in: Object.freeze([]),
    secret: false,
    description: 'Enable trusting reverse proxy X-Forwarded-* headers (boolean or hop count)'
  })
];

// Attach named reference before freeze to support both require patterns
ENV_SCHEMA.ENV_SCHEMA = ENV_SCHEMA;
Object.freeze(ENV_SCHEMA);

module.exports = ENV_SCHEMA;

