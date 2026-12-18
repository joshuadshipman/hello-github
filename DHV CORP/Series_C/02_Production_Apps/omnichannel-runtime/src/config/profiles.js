'use strict';

const { OmniError, ERROR_CODES } = require('../contracts/errors');

const CONFIG_INVALID = 'CONFIG_INVALID';

/**
 * Asserts profile safety invariants across environments.
 *
 * @param {Record<string, any>} config - Runtime configuration object
 * @returns {boolean} Returns true if configuration satisfies all safety invariants
 * @throws {OmniError} Throws CONFIG_INVALID or CONFIG_MISSING when invariants are violated
 */
function assertProfileSafety(config) {
  if (!config || typeof config !== 'object') {
    throw new OmniError(CONFIG_INVALID, 'Config must be an object');
  }

  const rawEnv = config.env || config.profile || 'development';
  const env = (rawEnv === 'prod' ? 'production' : rawEnv === 'dev' ? 'development' : rawEnv).toLowerCase();

  // 1. Production invariants
  if (env === 'production') {
    // a. Refuses missing publicBaseUrl
    const url = config.publicBaseUrl;
    if (!url || typeof url !== 'string' || url.trim() === '') {
      throw new OmniError(
        ERROR_CODES.CONFIG_MISSING,
        'Production profile requires non-empty publicBaseUrl',
        { missing: ['publicBaseUrl'] }
      );
    }

    // b. Refuses DRY/scripted providers
    const isDryOrScripted = (val) => typeof val === 'string' && ['dry', 'scripted'].includes(val.toLowerCase());
    const providerFields = [
      'provider',
      'voiceProvider',
      'smsProvider',
      'chatProvider',
      'llmProvider',
      'sttProvider',
      'ttsProvider',
      'mode'
    ];

    for (const field of providerFields) {
      if (isDryOrScripted(config[field])) {
        throw new OmniError(
          CONFIG_INVALID,
          `Production refuses DRY or scripted provider in "${field}": "${config[field]}"`,
          { field, value: config[field] }
        );
      }
    }

    if (config.dryRun === true || config.dry === true || config.scripted === true) {
      throw new OmniError(
        CONFIG_INVALID,
        'Production profile refuses dryRun or scripted mode flags',
        { field: 'dryRun' }
      );
    }

    // c. Refuses allowUnsigned webhooks
    const allowUnsigned = config.allowUnsigned === true ||
      config.allowUnsignedWebhooks === true ||
      (config.webhooks && config.webhooks.allowUnsigned === true);

    if (allowUnsigned) {
      throw new OmniError(
        CONFIG_INVALID,
        'Production profile refuses allowUnsigned webhooks',
        { field: 'allowUnsigned' }
      );
    }

    // d. Refuses the env key provider
    const keyProvider = config.keyProvider || config.secretProvider;
    if (typeof keyProvider === 'string' && keyProvider.toLowerCase() === 'env') {
      throw new OmniError(
        CONFIG_INVALID,
        'Production profile refuses the env key provider (requires secure secret manager)',
        { field: 'keyProvider', value: keyProvider }
      );
    }

    // e. Refuses memory or JSONL persistence
    const isEphemeralPersistence = (val) => typeof val === 'string' && ['memory', 'jsonl'].includes(val.toLowerCase());
    const persistenceFields = ['persistence', 'datastore', 'storage', 'persistenceType'];

    for (const field of persistenceFields) {
      if (isEphemeralPersistence(config[field])) {
        throw new OmniError(
          CONFIG_INVALID,
          `Production profile refuses ephemeral persistence in "${field}": "${config[field]}"`,
          { field, value: config[field] }
        );
      }
    }
  }

  // 2. Development and Test invariants
  if (env === 'development' || env === 'test') {
    const allowLiveInDev = process.env.ALLOW_LIVE_IN_DEV === '1' ||
      process.env.ALLOW_LIVE_IN_DEV === 'true' ||
      config.allowLiveInDev === true;

    if (!allowLiveInDev) {
      // Check for presence of live keys
      const liveKeyFlags = [
        config.liveKeys === true,
        config.hasLiveKeys === true,
        config.useLiveProviders === true
      ];

      const liveKeyFields = [
        'geminiApiKey',
        'cartesiaApiKey',
        'liveApiKey',
        'liveSecret'
      ];

      const hasLiveKeyField = liveKeyFields.some((field) => {
        const val = config[field];
        return typeof val === 'string' && val.trim().length > 0 && !val.startsWith('mock') && !val.startsWith('test');
      });

      // Special check for Twilio auth token
      const twilioToken = config.twilioAuthToken;
      const hasLiveTwilio = typeof twilioToken === 'string' &&
        twilioToken.trim().length > 0 &&
        !twilioToken.startsWith('mock') &&
        !twilioToken.startsWith('test') &&
        twilioToken !== 'authtoken1234567890';

      if (liveKeyFlags.some(Boolean) || hasLiveKeyField || hasLiveTwilio) {
        throw new OmniError(
          CONFIG_INVALID,
          'Development and test profiles refuse live provider keys unless ALLOW_LIVE_IN_DEV=1 is set',
          { field: 'liveProviderKeys', env }
        );
      }
    }
  }

  // 3. Staging invariants
  if (env === 'staging') {
    const stagingNamespace = config.datastoreNamespace ||
      config.namespace ||
      config.database ||
      config.dbName ||
      config.databaseName;

    const prodNamespace = config.productionNamespace || 'production';

    if (stagingNamespace) {
      if (stagingNamespace === prodNamespace || stagingNamespace === 'production' || stagingNamespace === 'prod') {
        throw new OmniError(
          CONFIG_INVALID,
          `Staging datastore namespace ("${stagingNamespace}") must be strictly distinct from production`,
          { namespace: stagingNamespace, productionNamespace: prodNamespace }
        );
      }
    }
  }

  return true;
}

module.exports = {
  assertProfileSafety,
  CONFIG_INVALID
};
