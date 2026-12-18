'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { loadConfig, VALID_PROFILES } = require('../../src/config/load_config');
const ENV_SCHEMA = require('../../src/config/env_schema');
const { OmniError, ERROR_CODES } = require('../../src/contracts/errors');

describe('Config: loadConfig and ENV_SCHEMA', () => {
  it('loadConfig({}, "production") throws OmniError CONFIG_MISSING with exactly six required names in ENV_SCHEMA order', () => {
    assert.throws(
      () => {
        loadConfig({}, 'production');
      },
      (err) => {
        assert.equal(err instanceof OmniError, true);
        assert.equal(err.name, 'OmniError');
        assert.equal(err.code, ERROR_CODES.CONFIG_MISSING);
        assert.equal(Array.isArray(err.details.missing), true);
        assert.equal(err.details.missing.length, 6);

        const expectedMissing = [
          'PUBLIC_BASE_URL',
          'TWILIO_ACCOUNT_SID',
          'TWILIO_AUTH_TOKEN',
          'STREAM_TOKEN_SECRET',
          'CHAT_TOKEN_SECRET',
          'WIDGET_CONFIG_SECRET'
        ];
        assert.deepEqual(err.details.missing, expectedMissing);
        return true;
      }
    );
  });

  it('loadConfig({}, "dev") returns a frozen object with expected default values', () => {
    const config = loadConfig({}, 'dev');

    assert.equal(Object.isFrozen(config), true);
    assert.equal(config.port, 8080);
    assert.equal(config.profile, 'dev');
    assert.equal(config.allowLiveInDev, false);
    assert.equal(config.publicBaseUrl, null);
    assert.equal(config.trustProxy, false);
  });

  it('loadConfig({}, "test") succeeds without requiring external secrets', () => {
    const config = loadConfig({}, 'test');

    assert.equal(Object.isFrozen(config), true);
    assert.equal(config.profile, 'test');
    assert.equal(config.port, 8080);
  });

  it('loadConfig succeeds in production when all six required variables are provided', () => {
    const prodEnv = {
      PUBLIC_BASE_URL: 'https://api.agentangel.io',
      TWILIO_ACCOUNT_SID: 'ACxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx',
      TWILIO_AUTH_TOKEN: 'authtoken1234567890',
      STREAM_TOKEN_SECRET: 'streamsecret123456',
      CHAT_TOKEN_SECRET: 'chatsecret123456',
      WIDGET_CONFIG_SECRET: 'widgetsecret123456',
      PORT: '3000',
      ALLOW_LIVE_IN_DEV: 'false',
      TRUST_PROXY: '1'
    };

    const config = loadConfig(prodEnv, 'production');
    assert.equal(Object.isFrozen(config), true);
    assert.equal(config.profile, 'production');
    assert.equal(config.port, 3000);
    assert.equal(config.publicBaseUrl, 'https://api.agentangel.io');
    assert.equal(config.twilioAccountSid, 'ACxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx');
    assert.equal(config.twilioAuthToken, 'authtoken1234567890');
    assert.equal(config.streamTokenSecret, 'streamsecret123456');
    assert.equal(config.chatTokenSecret, 'chatsecret123456');
    assert.equal(config.widgetConfigSecret, 'widgetsecret123456');
    assert.equal(config.trustProxy, true);
    assert.equal(config.allowLiveInDev, false);
  });

  it('throws VALIDATION_FAILED when profile is invalid', () => {
    assert.throws(
      () => {
        // @ts-ignore
        loadConfig({}, 'unsupported-profile');
      },
      (err) => {
        assert.equal(err instanceof OmniError, true);
        assert.equal(err.code, ERROR_CODES.VALIDATION_FAILED);
        return true;
      }
    );
  });

  it('parses ALLOW_LIVE_IN_DEV and custom PORT correctly in dev', () => {
    const devEnv = {
      PORT: '8888',
      ALLOW_LIVE_IN_DEV: 'true'
    };

    const config = loadConfig(devEnv, 'dev');
    assert.equal(config.port, 8888);
    assert.equal(config.allowLiveInDev, true);
  });

  it('ENV_SCHEMA is frozen and has exactly 16 definitions matching .env.example order', () => {
    assert.equal(Object.isFrozen(ENV_SCHEMA), true);
    assert.equal(ENV_SCHEMA.length, 16);

    const envExamplePath = path.resolve(__dirname, '../../.env.example');
    assert.equal(fs.existsSync(envExamplePath), true);

    const content = fs.readFileSync(envExamplePath, 'utf8');
    const lines = content.split('\n');

    const envNames = [];
    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line || line.startsWith('#')) {
        continue;
      }
      assert.equal(line.endsWith('='), true);
      const name = line.slice(0, -1);
      envNames.push(name);
    }

    assert.equal(envNames.length, 16);
    const schemaNames = ENV_SCHEMA.map((item) => item.name);
    assert.deepEqual(envNames, schemaNames);
  });
});
