'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { assertProfileSafety, CONFIG_INVALID } = require('../../src/config/profiles');
const { OmniError, ERROR_CODES } = require('../../src/contracts/errors');

test('Environment Separation Profiles (OMNI-SEC-020)', async (t) => {
  await t.test('throws CONFIG_INVALID for invalid config argument', () => {
    assert.throws(() => {
      // @ts-ignore
      assertProfileSafety(null);
    }, (err) => {
      assert.equal(err instanceof OmniError, true);
      assert.equal(err.code, CONFIG_INVALID);
      return true;
    });
  });

  await t.test('Production profile rules', async (prodTest) => {
    const baseValidProd = {
      env: 'production',
      publicBaseUrl: 'https://api.agentangel.io',
      provider: 'live',
      persistence: 'postgres',
      keyProvider: 'gcp-kms',
      allowUnsigned: false
    };

    await prodTest.test('valid production configuration passes cleanly', () => {
      const res = assertProfileSafety(baseValidProd);
      assert.equal(res, true);
    });

    await prodTest.test('refuses missing publicBaseUrl', () => {
      const invalid = { ...baseValidProd, publicBaseUrl: '' };
      assert.throws(() => {
        assertProfileSafety(invalid);
      }, (err) => {
        assert.equal(err instanceof OmniError, true);
        assert.equal(err.code, ERROR_CODES.CONFIG_MISSING);
        assert.ok(err.details.missing.includes('publicBaseUrl'));
        return true;
      });
    });

    await prodTest.test('refuses DRY provider', () => {
      const invalid = { ...baseValidProd, voiceProvider: 'dry' };
      assert.throws(() => {
        assertProfileSafety(invalid);
      }, (err) => {
        assert.equal(err instanceof OmniError, true);
        assert.equal(err.code, CONFIG_INVALID);
        assert.equal(err.details.field, 'voiceProvider');
        return true;
      });
    });

    await prodTest.test('refuses scripted provider', () => {
      const invalid = { ...baseValidProd, provider: 'scripted' };
      assert.throws(() => {
        assertProfileSafety(invalid);
      }, (err) => {
        assert.equal(err instanceof OmniError, true);
        assert.equal(err.code, CONFIG_INVALID);
        assert.equal(err.details.field, 'provider');
        return true;
      });
    });

    await prodTest.test('refuses dryRun flag', () => {
      const invalid = { ...baseValidProd, dryRun: true };
      assert.throws(() => {
        assertProfileSafety(invalid);
      }, (err) => {
        assert.equal(err instanceof OmniError, true);
        assert.equal(err.code, CONFIG_INVALID);
        assert.equal(err.details.field, 'dryRun');
        return true;
      });
    });

    await prodTest.test('refuses allowUnsigned webhooks', () => {
      const invalid = { ...baseValidProd, allowUnsigned: true };
      assert.throws(() => {
        assertProfileSafety(invalid);
      }, (err) => {
        assert.equal(err instanceof OmniError, true);
        assert.equal(err.code, CONFIG_INVALID);
        assert.equal(err.details.field, 'allowUnsigned');
        return true;
      });
    });

    await prodTest.test('refuses env key provider', () => {
      const invalid = { ...baseValidProd, keyProvider: 'env' };
      assert.throws(() => {
        assertProfileSafety(invalid);
      }, (err) => {
        assert.equal(err instanceof OmniError, true);
        assert.equal(err.code, CONFIG_INVALID);
        assert.equal(err.details.field, 'keyProvider');
        return true;
      });
    });

    await prodTest.test('refuses memory persistence', () => {
      const invalid = { ...baseValidProd, persistence: 'memory' };
      assert.throws(() => {
        assertProfileSafety(invalid);
      }, (err) => {
        assert.equal(err instanceof OmniError, true);
        assert.equal(err.code, CONFIG_INVALID);
        assert.equal(err.details.field, 'persistence');
        return true;
      });
    });

    await prodTest.test('refuses JSONL persistence', () => {
      const invalid = { ...baseValidProd, datastore: 'jsonl' };
      assert.throws(() => {
        assertProfileSafety(invalid);
      }, (err) => {
        assert.equal(err instanceof OmniError, true);
        assert.equal(err.code, CONFIG_INVALID);
        assert.equal(err.details.field, 'datastore');
        return true;
      });
    });
  });

  await t.test('Development and Test profile rules', async (devTest) => {
    const origEnv = process.env.ALLOW_LIVE_IN_DEV;

    devTest.afterEach(() => {
      if (origEnv !== undefined) {
        process.env.ALLOW_LIVE_IN_DEV = origEnv;
      } else {
        delete process.env.ALLOW_LIVE_IN_DEV;
      }
    });

    await devTest.test('valid dev config with mock credentials passes', () => {
      delete process.env.ALLOW_LIVE_IN_DEV;
      const devConfig = {
        env: 'development',
        geminiApiKey: 'mock-gemini-key',
        twilioAuthToken: 'mock-twilio-token'
      };
      assert.equal(assertProfileSafety(devConfig), true);
    });

    await devTest.test('refuses live provider keys when ALLOW_LIVE_IN_DEV is not set', () => {
      delete process.env.ALLOW_LIVE_IN_DEV;
      const devConfig = {
        env: 'development',
        geminiApiKey: 'AIzaSyLiveProductionKey12345'
      };
      assert.throws(() => {
        assertProfileSafety(devConfig);
      }, (err) => {
        assert.equal(err instanceof OmniError, true);
        assert.equal(err.code, CONFIG_INVALID);
        assert.equal(err.details.field, 'liveProviderKeys');
        return true;
      });
    });

    await devTest.test('refuses live keys in test profile', () => {
      delete process.env.ALLOW_LIVE_IN_DEV;
      const testConfig = {
        profile: 'test',
        liveKeys: true
      };
      assert.throws(() => {
        assertProfileSafety(testConfig);
      }, (err) => {
        assert.equal(err instanceof OmniError, true);
        assert.equal(err.code, CONFIG_INVALID);
        return true;
      });
    });

    await devTest.test('allows live keys when ALLOW_LIVE_IN_DEV=1 is set in environment', () => {
      process.env.ALLOW_LIVE_IN_DEV = '1';
      const devConfig = {
        env: 'development',
        geminiApiKey: 'AIzaSyLiveProductionKey12345'
      };
      assert.equal(assertProfileSafety(devConfig), true);
    });

    await devTest.test('allows live keys when allowLiveInDev flag is true on config', () => {
      delete process.env.ALLOW_LIVE_IN_DEV;
      const devConfig = {
        env: 'development',
        allowLiveInDev: true,
        geminiApiKey: 'AIzaSyLiveProductionKey12345'
      };
      assert.equal(assertProfileSafety(devConfig), true);
    });
  });

  await t.test('Staging profile rules', async (stageTest) => {
    await stageTest.test('valid staging config with distinct namespace passes', () => {
      const stageConfig = {
        env: 'staging',
        datastoreNamespace: 'staging-omnichannel',
        database: 'omnichannel_staging'
      };
      assert.equal(assertProfileSafety(stageConfig), true);
    });

    await stageTest.test('refuses staging namespace matching production', () => {
      const invalidStage = {
        env: 'staging',
        datastoreNamespace: 'production'
      };
      assert.throws(() => {
        assertProfileSafety(invalidStage);
      }, (err) => {
        assert.equal(err instanceof OmniError, true);
        assert.equal(err.code, CONFIG_INVALID);
        assert.equal(err.details.namespace, 'production');
        return true;
      });
    });

    await stageTest.test('refuses staging namespace matching custom productionNamespace', () => {
      const invalidStage = {
        env: 'staging',
        productionNamespace: 'corp_prod_db',
        database: 'corp_prod_db'
      };
      assert.throws(() => {
        assertProfileSafety(invalidStage);
      }, (err) => {
        assert.equal(err instanceof OmniError, true);
        assert.equal(err.code, CONFIG_INVALID);
        return true;
      });
    });
  });
});
