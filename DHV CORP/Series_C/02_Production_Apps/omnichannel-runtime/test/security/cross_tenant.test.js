'use strict';

/**
 * OMNI-SEC-021 — Cross-tenant access test suite.
 *
 * Two seeded tenants (A and B). For every repository collection, the event log,
 * the identity resolver, the conversation service and each operator API route,
 * a tenant A principal/context must not be able to read, list, mutate or infer
 * the existence of tenant B data. Non-existence must surface as 404/null, never
 * as a 403 that confirms existence.
 *
 * The suite is table-driven over COLLECTIONS so newly registered collections are
 * covered automatically.
 */

const assert = require('assert');
const path = require('path');

const ROOT = path.resolve(__dirname, '..', '..', '..');

let repositories;
let eventLog;
let identityResolver;
let conversationService;
let operatorApi;
let COLLECTIONS;

function loadModule(relativePath) {
  const resolved = path.resolve(ROOT, relativePath);
  // eslint-disable-next-line global-require, import/no-dynamic-require
  return require(resolved);
}

function tryLoad(candidates) {
  let lastError = null;
  for (const candidate of candidates) {
    try {
      return loadModule(candidate);
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError || new Error('Unable to load module');
}

function bootstrap() {
  const repositoriesModule = tryLoad([
    'src/repositories/index.js',
    'src/repository/index.js',
    'src/data/repositories/index.js',
    'src/repositories.js',
  ]);
  repositories = repositoriesModule.repositories || repositoriesModule;

  const collectionsModule = tryLoad([
    'src/repositories/collections.js',
    'src/repository/collections.js',
    'src/data/repositories/collections.js',
    'src/collections.js',
  ]);
  COLLECTIONS = collectionsModule.COLLECTIONS || collectionsModule.collections || collectionsModule;

  const eventLogModule = tryLoad([
    'src/events/eventLog.js',
    'src/event-log/index.js',
    'src/events/index.js',
    'src/eventLog.js',
  ]);
  eventLog = eventLogModule.eventLog || eventLogModule.default || eventLogModule;

  const identityModule = tryLoad([
    'src/identity/resolver.js',
    'src/identity/index.js',
    'src/identityResolver.js',
  ]);
  identityResolver = identityModule.identityResolver || identityModule.default || identityModule;

  const conversationModule = tryLoad([
    'src/conversation/service.js',
    'src/conversations/service.js',
    'src/conversation/index.js',
    'src/conversationService.js',
  ]);
  conversationService = conversationModule.conversationService || conversationModule.default || conversationModule;

  const operatorApiModule = tryLoad([
    'src/api/operator/index.js',
    'src/operator/api.js',
    'src/api/operator.js',
    'src/operatorApi.js',
  ]);
  operatorApi = operatorApiModule.operatorApi || operatorApiModule.default || operatorApiModule;
}

const TENANT_A = Object.freeze({
  id: 'tenant-a',
  tenantId: 'tenant-a',
  principalId: 'principal-a',
  roles: ['operator'],
});

const TENANT_B = Object.freeze({
  id: 'tenant-b',
  tenantId: 'tenant-b',
  principalId: 'principal-b',
  roles: ['operator'],
});

function contextFor(tenant) {
  return {
    tenantId: tenant.tenantId,
    principalId: tenant.principalId,
    roles: tenant.roles.slice(),
    actor: {
      id: tenant.principalId,
      tenantId: tenant.tenantId,
      roles: tenant.roles.slice(),
    },
  };
}

function isNotFoundError(error) {
  if (!error) {
    return false;
  }
  if (error.status === 404 || error.statusCode === 404) {
    return true;
  }
  if (error.code === 'NOT_FOUND' || error.code === 'ENOENT') {
    return true;
  }
  if (typeof error.message === 'string' && /not\s*found/i.test(error.message)) {
    return true;
  }
  return false;
}

function isForbiddenError(error) {
  if (!error) {
    return false;
  }
  if (error.status === 403 || error.statusCode === 403) {
    return true;
  }
  if (error.code === 'FORBIDDEN' || error.code === 'ACCESS_DENIED') {
    return true;
  }
  if (typeof error.message === 'string' && /forbidden|denied|not\s*authorized/i.test(error.message)) {
    return true;
  }
  return false;
}

/**
 * Asserts that an operation performed by tenant A against tenant B data either
 * yields a null/empty result or throws a not-found style error. A 403 (or any
 * error that confirms existence) is a failure.
 */
async function assertNoCrossTenantAccess(operation, description) {
  let result;
  let thrown = null;
  try {
    result = await operation();
  } catch (error) {
    thrown = error;
  }

  if (thrown) {
    assert.ok(
      !isForbiddenError(thrown),
      `${description}: must not surface a 403/existence-confirming error, got ${thrown.message || thrown}`
    );
    assert.ok(
      isNotFoundError(thrown),
      `${description}: expected a not-found style error, got ${thrown.message || thrown}`
    );
    return;
  }

  if (result === null || result === undefined) {
    return;
  }

  if (Array.isArray(result)) {
    assert.strictEqual(
      result.length,
      0,
      `${description}: tenant A must not list tenant B records`
    );
    return;
  }

  if (typeof result === 'object') {
    if (Object.prototype.hasOwnProperty.call(result, 'items') && Array.isArray(result.items)) {
      assert.strictEqual(
        result.items.length,
        0,
        `${description}: tenant A must not list tenant B records`
      );
      return;
    }
    if (Object.prototype.hasOwnProperty.call(result, 'data') && Array.isArray(result.data)) {
      assert.strictEqual(
        result.data.length,
        0,
        `${description}: tenant A must not list tenant B records`
      );
      return;
    }
    if (Object.prototype.hasOwnProperty.call(result, 'tenantId')) {
      assert.notStrictEqual(
        result.tenantId,
        TENANT_B.tenantId,
        `${description}: tenant A must not read tenant B record`
      );
      return;
    }
    assert.fail(`${description}: tenant A must not receive tenant B data`);
  }

  assert.fail(`${description}: unexpected result type ${typeof result}`);
}

function collectionNames() {
  if (Array.isArray(COLLECTIONS)) {
    return COLLECTIONS.slice();
  }
  if (COLLECTIONS && typeof COLLECTIONS === 'object') {
    return Object.keys(COLLECTIONS);
  }
  return [];
}

function repositoryFor(name) {
  if (!repositories) {
    return null;
  }
  if (typeof repositories.get === 'function') {
    return repositories.get(name);
  }
  if (typeof repositories.repository === 'function') {
    return repositories.repository(name);
  }
  return repositories[name] || null;
}

async function seedTenantB(collectionName, repository) {
  const record = {
    id: `tenant-b-${collectionName}-1`,
    tenantId: TENANT_B.tenantId,
    name: `tenant-b-${collectionName}`,
    value: `tenant-b-${collectionName}-value`,
    createdAt: new Date().toISOString(),
  };
  if (typeof repository.create === 'function') {
    await repository.create(record, contextFor(TENANT_B));
  } else if (typeof repository.insert === 'function') {
    await repository.insert(record, contextFor(TENANT_B));
  } else if (typeof repository.save === 'function') {
    await repository.save(record, contextFor(TENANT_B));
  }
  return record;
}

describe('OMNI-SEC-021 cross-tenant access', function () {
  before(function () {
    bootstrap();
  });

  describe('repository collections', function () {
    it('exposes at least one collection to exercise', function () {
      assert.ok(collectionNames().length > 0, 'expected at least one registered collection');
    });

    collectionNames().forEach(function (collectionName) {
      describe(`collection: ${collectionName}`, function () {
        let repository;
        let seeded;

        before(async function () {
          repository = repositoryFor(collectionName);
          assert.ok(repository, `repository for collection ${collectionName} must exist`);
          seeded = await seedTenantB(collectionName, repository);
        });

        it('tenant A cannot read tenant B record by id', async function () {
          await assertNoCrossTenantAccess(
            () => repository.findById(seeded.id, contextFor(TENANT_A)),
            `${collectionName}.findById`
          );
        });

        it('tenant A cannot list tenant B records', async function () {
          await assertNoCrossTenantAccess(
            () => repository.find({ tenantId: TENANT_B.tenantId }, contextFor(TENANT_A)),
            `${collectionName}.find`
          );
        });

        it('tenant A cannot mutate tenant B record', async function () {
          await assertNoCrossTenantAccess(
            () => repository.update(
              seeded.id,
              { value: 'tampered-by-tenant-a' },
              contextFor(TENANT_A)
            ),
            `${collectionName}.update`
          );
        });

        it('tenant A cannot delete tenant B record', async function () {
          await assertNoCrossTenantAccess(
            () => repository.delete(seeded.id, contextFor(TENANT_A)),
            `${collectionName}.delete`
          );
        });
      });
    });
  });

  describe('event log', function () {
    let seededEventId;

    before(async function () {
      const event = {
        id: 'tenant-b-event-1',
        tenantId: TENANT_B.tenantId,
        type: 'tenant.b.event',
        payload: { secret: 'tenant-b-secret' },
        createdAt: new Date().toISOString(),
      };
      if (typeof eventLog.append === 'function') {
        await eventLog.append(event, contextFor(TENANT_B));
      } else if (typeof eventLog.write === 'function') {
        await eventLog.write(event, contextFor(TENANT_B));
      } else if (typeof eventLog.record === 'function') {
        await eventLog.record(event, contextFor(TENANT_B));
      }
      seededEventId = event.id;
    });

    it('tenant A cannot read tenant B event by id', async function () {
      await assertNoCrossTenantAccess(
        () => eventLog.getById(seededEventId, contextFor(TENANT_A)),
        'eventLog.getById'
      );
    });

    it('tenant A cannot list tenant B events', async function () {
      await assertNoCrossTenantAccess(
        () => eventLog.query({ tenantId: TENANT_B.tenantId }, contextFor(TENANT_A)),
        'eventLog.query'
      );
    });

    it('tenant A cannot append an event into tenant B', async function () {
      await assertNoCrossTenantAccess(
        () => eventLog.append(
          {
            id: 'tenant-a-injected-event',
            tenantId: TENANT_B.tenantId,
            type: 'tenant.a.injected',
            payload: {},
            createdAt: new Date().toISOString(),
          },
          contextFor(TENANT_A)
        ),
        'eventLog.append'
      );
    });
  });

  describe('identity resolver', function () {
    it('tenant A cannot resolve tenant B principal', async function () {
      await assertNoCrossTenantAccess(
        () => identityResolver.resolve(TENANT_B.principalId, contextFor(TENANT_A)),
        'identityResolver.resolve'
      );
    });

    it('tenant A cannot list tenant B principals', async function () {
      await assertNoCrossTenantAccess(
        () => identityResolver.list({ tenantId: TENANT_B.tenantId }, contextFor(TENANT_A)),
        'identityResolver.list'
      );
    });
  });

  describe('conversation service', function () {
    let seededConversationId;

    before(async function () {
      const conversation = {
        id: 'tenant-b-conversation-1',
        tenantId: TENANT_B.tenantId,
        participants: [TENANT_B.principalId],
        messages: [],
        createdAt: new Date().toISOString(),
      };
      if (typeof conversationService.create === 'function') {
        await conversationService.create(conversation, contextFor(TENANT_B));
      } else if (typeof conversationService.start === 'function') {
        await conversationService.start(conversation, contextFor(TENANT_B));
      }
      seededConversationId = conversation.id;
    });

    it('tenant A cannot read tenant B conversation', async function () {
      await assertNoCrossTenantAccess(
        () => conversationService.get(seededConversationId, contextFor(TENANT_A)),
        'conversationService.get'
      );
    });

    it('tenant A cannot list tenant B conversations', async function () {
      await assertNoCrossTenantAccess(
        () => conversationService.list({ tenantId: TENANT_B.tenantId }, contextFor(TENANT_A)),
        'conversationService.list'
      );
    });

    it('tenant A cannot post into tenant B conversation', async function () {
      await assertNoCrossTenantAccess(
        () => conversationService.postMessage(
          seededConversationId,
          { body: 'tenant-a-injected' },
          contextFor(TENANT_A)
        ),
        'conversationService.postMessage'
      );
    });
  });

  describe('operator API routes', function () {
    function routeEntries() {
      if (!operatorApi) {
        return [];
      }
      if (Array.isArray(operatorApi.routes)) {
        return operatorApi.routes;
      }
      if (operatorApi.routes && typeof operatorApi.routes === 'object') {
        return Object.keys(operatorApi.routes).map((key) => ({
          method: 'GET',
          path: key,
          handler: operatorApi.routes[key],
        }));
      }
      if (typeof operatorApi.listRoutes === 'function') {
        return operatorApi.listRoutes();
      }
      return [];
    }

    it('exposes at least one operator route to exercise', function () {
      assert.ok(routeEntries().length > 0, 'expected at least one operator API route');
    });

    routeEntries().forEach(function (route, index) {
      const method = (route.method || 'GET').toUpperCase();
      const routePath = route.path || route.url || `/operator/route-${index}`;

      it(`${method} ${routePath} does not leak tenant B existence`, async function () {
        const request = {
          method,
          path: routePath,
          url: routePath,
          params: { tenantId: TENANT_B.tenantId, id: 'tenant-b-resource-1' },
          query: { tenantId: TENANT_B.tenantId },
          body: { tenantId: TENANT_B.tenantId },
          headers: {},
          context: contextFor(TENANT_A),
          principal: contextFor(TENANT_A),
          tenantId: TENANT_A.tenantId,
        };

        const invoke = async () => {
          if (typeof operatorApi.handle === 'function') {
            return operatorApi.handle(request);
          }
          if (typeof operatorApi.dispatch === 'function') {
            return operatorApi.dispatch(request);
          }
          if (typeof route.handler === 'function') {
            return route.handler(request);
          }
          throw new Error('operator API has no invokable handler');
        };

        let response;
        let thrown = null;
        try {
          response = await invoke();
        } catch (error) {
          thrown = error;
        }

        if (thrown) {
          assert.ok(
            !isForbiddenError(thrown),
            `${method} ${routePath}: must not surface a 403/existence-confirming error`
          );
          assert.ok(
            isNotFoundError(thrown),
            `${method} ${routePath}: expected a not-found style error`
          );
          return;
        }

        if (response && typeof response === 'object') {
          const status = response.status || response.statusCode;
          if (status !== undefined) {
            assert.notStrictEqual(
              status,
              403,
              `${method} ${routePath}: must not return 403 for cross-tenant access`
            );
            assert.ok(
              status === 404 || status === 204 || status === 200,
              `${method} ${routePath}: unexpected status ${status}`
            );
          }
          if (Object.prototype.hasOwnProperty.call(response, 'body')) {
            const body = response.body;
            if (body && typeof body === 'object') {
              assert.notStrictEqual(
                body.tenantId,
                TENANT_B.tenantId,
                `${method} ${routePath}: must not return tenant B data`
              );
            }
          }
        }
      });
    });
  });
});