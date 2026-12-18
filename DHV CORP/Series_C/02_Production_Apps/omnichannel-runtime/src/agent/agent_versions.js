'use strict';

/**
 * RT/src/agent/agent_versions.js
 *
 * Agent version publish and rollback service.
 *
 * Responsibilities:
 *   - createDraft(tenantCtx, agentId, spec) -> new DRAFT version
 *   - publish(tenantCtx, agentId, version) -> exactly one PUBLISHED per agent;
 *       the previously published version transitions to HISTORY.
 *   - rollback(tenantCtx, agentId) -> republish the prior published version.
 *   - resolveActive(tenantId, agentId) -> the currently PUBLISHED version.
 *   - conversations pin agent_ref at open (pinAgentRef).
 *   - all mutations are audited.
 *   - permission: agents.publish
 */

const crypto = require('crypto');

const VERSION_STATE = Object.freeze({
  DRAFT: 'DRAFT',
  PUBLISHED: 'PUBLISHED',
  HISTORY: 'HISTORY',
});

const PERMISSION_PUBLISH = 'agents.publish';

class AgentVersionError extends Error {
  constructor(code, message, details) {
    super(message);
    this.name = 'AgentVersionError';
    this.code = code;
    this.details = details || null;
  }
}

function nowIso() {
  return new Date().toISOString();
}

function newId(prefix) {
  return `${prefix}_${crypto.randomBytes(12).toString('hex')}`;
}

function assertTenantCtx(tenantCtx) {
  if (!tenantCtx || typeof tenantCtx !== 'object') {
    throw new AgentVersionError('INVALID_TENANT_CTX', 'tenantCtx is required');
  }
  if (!tenantCtx.tenantId || typeof tenantCtx.tenantId !== 'string') {
    throw new AgentVersionError('INVALID_TENANT_CTX', 'tenantCtx.tenantId is required');
  }
  if (!tenantCtx.actorId || typeof tenantCtx.actorId !== 'string') {
    throw new AgentVersionError('INVALID_TENANT_CTX', 'tenantCtx.actorId is required');
  }
}

function assertPermission(tenantCtx, permission) {
  const perms = tenantCtx && tenantCtx.permissions;
  if (!Array.isArray(perms) || !perms.includes(permission)) {
    throw new AgentVersionError(
      'FORBIDDEN',
      `Missing required permission: ${permission}`,
      { required: permission }
    );
  }
}

function assertAgentId(agentId) {
  if (!agentId || typeof agentId !== 'string') {
    throw new AgentVersionError('INVALID_AGENT_ID', 'agentId is required');
  }
}

function assertVersion(version) {
  if (!version || typeof version !== 'string') {
    throw new AgentVersionError('INVALID_VERSION', 'version is required');
  }
}

/**
 * Storage abstraction. The service is storage-agnostic; callers inject a store
 * implementing the methods below. A default in-memory store is provided for
 * tests and local development.
 */
class InMemoryAgentVersionStore {
  constructor() {
    this.agents = new Map(); // agentId -> { agentId, tenantId, createdAt }
    this.versions = new Map(); // versionId -> version record
    this.byAgent = new Map(); // agentId -> [versionId]
    this.audit = [];
    this.conversations = new Map(); // conversationId -> { conversationId, tenantId, agentId, agentRef, openedAt }
  }

  async getAgent(tenantId, agentId) {
    const agent = this.agents.get(agentId);
    if (!agent || agent.tenantId !== tenantId) return null;
    return agent;
  }

  async createAgent(tenantId, agentId) {
    const agent = { agentId, tenantId, createdAt: nowIso() };
    this.agents.set(agentId, agent);
    this.byAgent.set(agentId, []);
    return agent;
  }

  async listVersions(tenantId, agentId) {
    const ids = this.byAgent.get(agentId) || [];
    const out = [];
    for (const id of ids) {
      const v = this.versions.get(id);
      if (v && v.tenantId === tenantId) out.push(v);
    }
    return out;
  }

  async getVersion(tenantId, agentId, version) {
    const ids = this.byAgent.get(agentId) || [];
    for (const id of ids) {
      const v = this.versions.get(id);
      if (v && v.tenantId === tenantId && v.version === version) return v;
    }
    return null;
  }

  async getVersionById(versionId) {
    return this.versions.get(versionId) || null;
  }

  async putVersion(record) {
    this.versions.set(record.versionId, record);
    if (!this.byAgent.has(record.agentId)) this.byAgent.set(record.agentId, []);
    const ids = this.byAgent.get(record.agentId);
    if (!ids.includes(record.versionId)) ids.push(record.versionId);
    return record;
  }

  async appendAudit(entry) {
    this.audit.push(entry);
    return entry;
  }

  async getConversation(conversationId) {
    return this.conversations.get(conversationId) || null;
  }

  async putConversation(record) {
    this.conversations.set(record.conversationId, record);
    return record;
  }
}

class AgentVersionService {
  constructor(options) {
    const opts = options || {};
    this.store = opts.store || new InMemoryAgentVersionStore();
    this.clock = opts.clock || nowIso;
    this.idFactory = opts.idFactory || newId;
  }

  _now() {
    return this.clock();
  }

  async _audit(tenantCtx, action, target, metadata) {
    const entry = {
      auditId: this.idFactory('aud'),
      tenantId: tenantCtx.tenantId,
      actorId: tenantCtx.actorId,
      action,
      target,
      metadata: metadata || {},
      at: this._now(),
    };
    await this.store.appendAudit(entry);
    return entry;
  }

  async _ensureAgent(tenantCtx, agentId) {
    let agent = await this.store.getAgent(tenantCtx.tenantId, agentId);
    if (!agent) {
      agent = await this.store.createAgent(tenantCtx.tenantId, agentId);
    }
    return agent;
  }

  /**
   * Create a new DRAFT version for an agent.
   */
  async createDraft(tenantCtx, agentId, spec) {
    assertTenantCtx(tenantCtx);
    assertAgentId(agentId);
    if (spec === undefined || spec === null || typeof spec !== 'object') {
      throw new AgentVersionError('INVALID_SPEC', 'spec object is required');
    }

    await this._ensureAgent(tenantCtx, agentId);

    const existing = await this.store.listVersions(tenantCtx.tenantId, agentId);
    const versionNumber = existing.length + 1;
    const version = `v${versionNumber}`;

    const record = {
      versionId: this.idFactory('ver'),
      tenantId: tenantCtx.tenantId,
      agentId,
      version,
      state: VERSION_STATE.DRAFT,
      spec: JSON.parse(JSON.stringify(spec)),
      createdAt: this._now(),
      createdBy: tenantCtx.actorId,
      publishedAt: null,
      publishedBy: null,
      historyAt: null,
      historyBy: null,
      rollbackOf: null,
    };

    await this.store.putVersion(record);
    await this._audit(tenantCtx, 'agent.version.createDraft', {
      agentId,
      version,
      versionId: record.versionId,
    }, { state: VERSION_STATE.DRAFT });

    return record;
  }

  /**
   * Publish a version. Exactly one PUBLISHED version per agent; the previously
   * published version becomes HISTORY.
   */
  async publish(tenantCtx, agentId, version) {
    assertTenantCtx(tenantCtx);
    assertAgentId(agentId);
    assertVersion(version);
    assertPermission(tenantCtx, PERMISSION_PUBLISH);

    await this._ensureAgent(tenantCtx, agentId);

    const target = await this.store.getVersion(tenantCtx.tenantId, agentId, version);
    if (!target) {
      throw new AgentVersionError('VERSION_NOT_FOUND', `Version not found: ${version}`, {
        agentId,
        version,
      });
    }

    const all = await this.store.listVersions(tenantCtx.tenantId, agentId);
    const currentlyPublished = all.filter((v) => v.state === VERSION_STATE.PUBLISHED);

    const at = this._now();

    for (const prev of currentlyPublished) {
      if (prev.versionId === target.versionId) continue;
      prev.state = VERSION_STATE.HISTORY;
      prev.historyAt = at;
      prev.historyBy = tenantCtx.actorId;
      await this.store.putVersion(prev);
      await this._audit(tenantCtx, 'agent.version.history', {
        agentId,
        version: prev.version,
        versionId: prev.versionId,
      }, { previousState: VERSION_STATE.PUBLISHED });
    }

    target.state = VERSION_STATE.PUBLISHED;
    target.publishedAt = at;
    target.publishedBy = tenantCtx.actorId;
    target.historyAt = null;
    target.historyBy = null;
    await this.store.putVersion(target);

    await this._audit(tenantCtx, 'agent.version.publish', {
      agentId,
      version: target.version,
      versionId: target.versionId,
    }, {
      state: VERSION_STATE.PUBLISHED,
      superseded: currentlyPublished
        .filter((v) => v.versionId !== target.versionId)
        .map((v) => v.version),
    });

    return target;
  }

  /**
   * Roll back to the prior published version. The current PUBLISHED version
   * becomes HISTORY and the most recent prior published version is republished.
   */
  async rollback(tenantCtx, agentId) {
    assertTenantCtx(tenantCtx);
    assertAgentId(agentId);
    assertPermission(tenantCtx, PERMISSION_PUBLISH);

    await this._ensureAgent(tenantCtx, agentId);

    const all = await this.store.listVersions(tenantCtx.tenantId, agentId);
    const published = all.filter((v) => v.state === VERSION_STATE.PUBLISHED);

    if (published.length === 0) {
      throw new AgentVersionError('NO_PUBLISHED_VERSION', 'No published version to roll back from', {
        agentId,
      });
    }

    const current = published[0];

    const history = all
      .filter((v) => v.state === VERSION_STATE.HISTORY && v.publishedAt)
      .sort((a, b) => {
        const ta = Date.parse(a.publishedAt);
        const tb = Date.parse(b.publishedAt);
        if (tb !== ta) return tb - ta;
        return String(b.versionId).localeCompare(String(a.versionId));
      });

    if (history.length === 0) {
      throw new AgentVersionError('NO_PRIOR_VERSION', 'No prior published version to roll back to', {
        agentId,
      });
    }

    const prior = history[0];
    const at = this._now();

    current.state = VERSION_STATE.HISTORY;
    current.historyAt = at;
    current.historyBy = tenantCtx.actorId;
    await this.store.putVersion(current);

    prior.state = VERSION_STATE.PUBLISHED;
    prior.publishedAt = at;
    prior.publishedBy = tenantCtx.actorId;
    prior.historyAt = null;
    prior.historyBy = null;
    prior.rollbackOf = current.version;
    await this.store.putVersion(prior);

    await this._audit(tenantCtx, 'agent.version.rollback', {
      agentId,
      version: prior.version,
      versionId: prior.versionId,
    }, {
      rolledBackFrom: current.version,
      rolledBackTo: prior.version,
    });

    return prior;
  }

  /**
   * Resolve the currently active (PUBLISHED) version for a tenant/agent.
   */
  async resolveActive(tenantId, agentId) {
    if (!tenantId || typeof tenantId !== 'string') {
      throw new AgentVersionError('INVALID_TENANT_ID', 'tenantId is required');
    }
    assertAgentId(agentId);

    const all = await this.store.listVersions(tenantId, agentId);
    const published = all.filter((v) => v.state === VERSION_STATE.PUBLISHED);
    if (published.length === 0) return null;
    return published[0];
  }

  /**
   * Pin the active agent_ref onto a conversation at open time. The pinned
   * reference is immutable for the lifetime of the conversation.
   */
  async pinAgentRef(tenantCtx, conversationId, agentId) {
    assertTenantCtx(tenantCtx);
    if (!conversationId || typeof conversationId !== 'string') {
      throw new AgentVersionError('INVALID_CONVERSATION_ID', 'conversationId is required');
    }
    assertAgentId(agentId);

    const existing = await this.store.getConversation(conversationId);
    if (existing) {
      if (existing.tenantId !== tenantCtx.tenantId) {
        throw new AgentVersionError('CONVERSATION_TENANT_MISMATCH', 'Conversation belongs to another tenant');
      }
      if (existing.agentId !== agentId) {
        throw new AgentVersionError('CONVERSATION_AGENT_MISMATCH', 'Conversation already pinned to another agent');
      }
      return existing;
    }

    const active = await this.resolveActive(tenantCtx.tenantId, agentId);
    if (!active) {
      throw new AgentVersionError('NO_ACTIVE_VERSION', 'No published version to pin', { agentId });
    }

    const record = {
      conversationId,
      tenantId: tenantCtx.tenantId,
      agentId,
      agentRef: {
        agentId,
        version: active.version,
        versionId: active.versionId,
      },
      openedAt: this._now(),
      openedBy: tenantCtx.actorId,
    };

    await this.store.putConversation(record);
    await this._audit(tenantCtx, 'conversation.agentRef.pin', {
      conversationId,
      agentId,
      version: active.version,
      versionId: active.versionId,
    }, { agentRef: record.agentRef });

    return record;
  }
}

module.exports = {
  AgentVersionService,
  InMemoryAgentVersionStore,
  AgentVersionError,
  VERSION_STATE,
  PERMISSION_PUBLISH,
};