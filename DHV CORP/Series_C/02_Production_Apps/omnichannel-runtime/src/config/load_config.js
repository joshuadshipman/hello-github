'use strict';

const { OmniError, ERROR_CODES } = require('../contracts/errors');
const ENV_SCHEMA = require('./env_schema');

const VALID_PROFILES = Object.freeze(['dev', 'test', 'staging', 'production']);

/**
 * Loads, validates, and freezes the runtime configuration for a specific profile.
 * Only this module is authorized to read process.env across the package src directory.
 *
 * @param {Record<string, string | undefined>} [env] - Environment variables object (defaults to process.env)
 * @param {'dev' | 'test' | 'staging' | 'production'} [profile] - Environment profile
 * @returns {Readonly<Record<string, any>>} Frozen configuration object
 */
function loadConfig(env, profile) {
  const rawEnv = env !== undefined ? env : process.env;
  const resolvedProfile = profile || rawEnv.OMNI_PROFILE || 'dev';

  if (!VALID_PROFILES.includes(resolvedProfile)) {
    throw new OmniError(
      ERROR_CODES.VALIDATION_FAILED,
      `Invalid environment profile: "${resolvedProfile}". Allowed profiles: ${VALID_PROFILES.join(', ')}`,
      { profile: resolvedProfile, allowed: VALID_PROFILES }
    );
  }

  // Identify any missing required variables in canonical ENV_SCHEMA order
  const missing = [];
  for (const item of ENV_SCHEMA) {
    if (item.required_in && item.required_in.includes(resolvedProfile)) {
      const value = rawEnv[item.name];
      if (value === undefined || value === null || (typeof value === 'string' && value.trim() === '')) {
        missing.push(item.name);
      }
    }
  }

  if (missing.length > 0) {
    throw new OmniError(
      ERROR_CODES.CONFIG_MISSING,
      `Missing required environment variables for profile "${resolvedProfile}": ${missing.join(', ')}`,
      { missing }
    );
  }

  // Parse port with fallback to 8080
  let port = 8080;
  if (rawEnv.PORT) {
    const parsed = parseInt(rawEnv.PORT, 10);
    if (!Number.isNaN(parsed) && parsed > 0) {
      port = parsed;
    }
  }

  const allowLiveInDev = rawEnv.ALLOW_LIVE_IN_DEV === 'true' || rawEnv.ALLOW_LIVE_IN_DEV === '1';
  const trustProxy = rawEnv.TRUST_PROXY === 'true' || rawEnv.TRUST_PROXY === '1';

  const config = {
    profile: resolvedProfile,
    port,
    publicBaseUrl: rawEnv.PUBLIC_BASE_URL || null,
    twilioAccountSid: rawEnv.TWILIO_ACCOUNT_SID || null,
    twilioAuthToken: rawEnv.TWILIO_AUTH_TOKEN || null,
    streamTokenSecret: rawEnv.STREAM_TOKEN_SECRET || null,
    chatTokenSecret: rawEnv.CHAT_TOKEN_SECRET || null,
    widgetConfigSecret: rawEnv.WIDGET_CONFIG_SECRET || null,
    geminiApiKey: rawEnv.GEMINI_API_KEY || null,
    cartesiaApiKey: rawEnv.CARTESIA_API_KEY || null,
    cartesiaVoiceId: rawEnv.CARTESIA_VOICE_ID || null,
    googleApplicationCredentials: rawEnv.GOOGLE_APPLICATION_CREDENTIALS || null,
    fieldKeyB64: rawEnv.FIELD_KEY_B64 || null,
    dataDir: rawEnv.DATA_DIR || null,
    allowLiveInDev,
    trustProxy
  };

  return Object.freeze(config);
}

module.exports = {
  loadConfig,
  VALID_PROFILES
};
