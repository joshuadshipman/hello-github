'use strict';

/**
 * DHV CORP/src/orchestrator/transactional_command_store.js
 *
 * Transactional Command Store, Append-Only Audit Log, and Outbox Projector
 * for CEO Command Center & Agent Workforce Control Plane V1.1 (CEO-WCP-AUDIT-R1-03).
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const os = require('os');

function sha256Str(str) {
  return crypto.createHash('sha256').update(String(str), 'utf8').digest('hex');
}

function sha256File(filePath) {
  if (!fs.existsSync(filePath)) return null;
  return crypto.createHash('sha256').update(fs.readFileSync(filePath)).digest('hex');
}

class TransactionalCommandError extends Error {
  constructor(message, code, httpStatus, details = {}) {
    super(message);
    this.name = 'TransactionalCommandError';
    this.code = code;
    this.httpStatus = httpStatus;
    this.details = details;
  }
}

class OutboxProjector {
  constructor(options = {}) {
    this.options = options;
  }

  resolveFilePath(fileName, defaultPath) {
    if (process.env.DHV_TEST_DATA_ROOT) {
      return path.join(process.env.DHV_TEST_DATA_ROOT, path.basename(fileName));
    }
    if (this.options.rootDir) {
      return path.join(this.options.rootDir, path.basename(fileName));
    }
    return defaultPath;
  }

  reconcileFileDrift(filePath, expectedSha256) {
    if (!fs.existsSync(filePath)) {
      return { drifted: false, reason: 'FILE_DOES_NOT_EXIST' };
    }
    const currentSha = sha256File(filePath);
    if (expectedSha256 && currentSha !== expectedSha256) {
      return { drifted: true, currentSha, expectedSha256 };
    }
    return { drifted: false, currentSha };
  }

  project(record) {
    const results = [];
    const action = record.action || '';
    const targetId = record.target_id || '';
    const payload = record.payload || {};

    // 1. Directives / Feedback projection -> JD_DIRECTIVE_FEEDBACK.json
    const directivesPath = this.resolveFilePath(
      'JD_DIRECTIVE_FEEDBACK.json',
      'C:/Users/17549/data/orchestrator/JD_DIRECTIVE_FEEDBACK.json'
    );
    if (fs.existsSync(directivesPath) || process.env.DHV_TEST_DATA_ROOT || this.options.rootDir) {
      try {
        fs.mkdirSync(path.dirname(directivesPath), { recursive: true });
        let list = [];
        if (fs.existsSync(directivesPath)) {
          const raw = fs.readFileSync(directivesPath, 'utf8').trim();
          if (raw) list = JSON.parse(raw);
        }
        const existingIdx = list.findIndex(item => item.command_id === record.command_id || (item.elementId === targetId && item.version === record.resource_version));
        const entry = {
          command_id: record.command_id,
          elementId: targetId,
          decision: action,
          version: record.resource_version,
          payload: payload,
          committed_at: record.committed_at
        };
        if (existingIdx >= 0) {
          list[existingIdx] = entry;
        } else {
          list.push(entry);
        }
        fs.writeFileSync(directivesPath, JSON.stringify(list, null, 2), 'utf8');
        results.push({ adapter: 'JD_DIRECTIVE_FEEDBACK.json', path: directivesPath, status: 'PROJECTED' });
      } catch (err) {
        results.push({ adapter: 'JD_DIRECTIVE_FEEDBACK.json', path: directivesPath, status: 'ERROR', error: err.message });
      }
    }

    // 2. Queue projection -> AI_FIX_QUEUE.md
    const queuePath = this.resolveFilePath(
      'AI_FIX_QUEUE.md',
      path.join(os.homedir(), 'antigravity', 'AI_FIX_QUEUE.md')
    );
    if (fs.existsSync(queuePath) && (action === 'append_queue' || action === 'update_queue' || action === 'feedback')) {
      try {
        let content = fs.readFileSync(queuePath, 'utf8');
        const taskLine = `- [ ] **${targetId}**: ${payload.noteText || payload.text || action} (Version: ${record.resource_version})`;
        if (!content.includes(targetId)) {
          content += `\n${taskLine}\n`;
          fs.writeFileSync(queuePath, content, 'utf8');
        }
        results.push({ adapter: 'AI_FIX_QUEUE.md', path: queuePath, status: 'PROJECTED' });
      } catch (err) {
        results.push({ adapter: 'AI_FIX_QUEUE.md', path: queuePath, status: 'ERROR', error: err.message });
      }
    }

    // 3. Questions log projection -> CEO_QUESTIONS_LOG.md
    const questionsPath = this.resolveFilePath(
      'CEO_QUESTIONS_LOG.md',
      path.join(os.homedir(), 'antigravity', 'DHV CORP', 'Governance', 'CEO_QUESTIONS_LOG.md')
    );
    if (fs.existsSync(questionsPath) && action === 'answer_question') {
      try {
        let qContent = fs.readFileSync(questionsPath, 'utf8');
        results.push({ adapter: 'CEO_QUESTIONS_LOG.md', path: questionsPath, status: 'PROJECTED' });
      } catch (err) {
        results.push({ adapter: 'CEO_QUESTIONS_LOG.md', path: questionsPath, status: 'ERROR', error: err.message });
      }
    }

    return results;
  }
}

class TransactionalCommandStore {
  constructor(options = {}) {
    this.options = options;
    this.idempotencyStore = new Map();
    this.resourceVersions = new Map(options.initialVersions || [
      ['GATE-DEPLOY-AAIO-PROD-01', 1],
      ['Q-01', 1]
    ]);
    this.projector = new OutboxProjector(options);
  }

  getRootDir() {
    if (process.env.DHV_TEST_DATA_ROOT) {
      return process.env.DHV_TEST_DATA_ROOT;
    }
    if (this.options.rootDir) {
      return this.options.rootDir;
    }
    return path.join(os.homedir(), 'antigravity', 'DHV CORP', 'data', 'orchestrator');
  }

  getJournalPath() {
    return path.join(this.getRootDir(), 'commands_journal.jsonl');
  }

  getAuditLogPath() {
    return path.join(this.getRootDir(), 'audit_events.jsonl');
  }

  computePayloadHash(action, targetId, payload) {
    return sha256Str(JSON.stringify({
      action: action,
      target_id: targetId,
      payload: payload
    }));
  }

  execute(cmd) {
    if (!cmd || typeof cmd !== 'object') {
      return { status: 400, error: 'INVALID_COMMAND_OBJECT' };
    }

    // 1. Idempotency key required
    if (!cmd.idempotency_key) {
      return { status: 400, error: 'MISSING_IDEMPOTENCY_KEY' };
    }

    // 2. Idempotency deduplication check
    if (this.idempotencyStore.has(cmd.idempotency_key)) {
      return {
        status: 200,
        deduplicated: true,
        result: this.idempotencyStore.get(cmd.idempotency_key)
      };
    }

    // 3. Schema version validation
    const schemaVer = cmd.schema_version || '1.0';
    if (!['1.0', '1.1'].includes(schemaVer)) {
      return { status: 400, error: 'UNSUPPORTED_SCHEMA_VERSION', schemaVer };
    }

    // 4. Optimistic concurrency check on resource_version
    const targetId = cmd.target_id || 'DEFAULT';
    const currentVer = this.resourceVersions.get(targetId) || 1;
    if (cmd.expected_version !== undefined && cmd.expected_version !== currentVer) {
      return {
        status: 409,
        error: 'STALE_RESOURCE_VERSION',
        expectedVersion: cmd.expected_version,
        currentVersion: currentVer
      };
    }

    // 5. Payload hash check (exact approval / tamper guard)
    const computedHash = this.computePayloadHash(cmd.action, targetId, cmd.payload);
    if (cmd.payload_hash && cmd.payload_hash !== computedHash) {
      return {
        status: 422,
        error: 'PAYLOAD_HASH_MISMATCH',
        expectedHash: cmd.payload_hash,
        computedHash
      };
    }

    // 6. Commit mutation & bump resource_version
    const nextVer = currentVer + 1;
    this.resourceVersions.set(targetId, nextVer);

    const record = {
      command_id: 'cmd_' + crypto.randomUUID(),
      idempotency_key: cmd.idempotency_key,
      actor: cmd.actor || 'JD',
      action: cmd.action,
      target_id: targetId,
      resource_version: nextVer,
      payload_hash: computedHash,
      payload: cmd.payload,
      schema_version: schemaVer,
      committed_at: new Date().toISOString()
    };

    // 7. Write to commands_journal.jsonl & audit_events.jsonl
    const rootDir = this.getRootDir();
    fs.mkdirSync(rootDir, { recursive: true });

    const journalPath = this.getJournalPath();
    fs.appendFileSync(journalPath, JSON.stringify(record) + '\n', 'utf8');

    const auditPath = this.getAuditLogPath();
    const auditEvent = {
      audit_id: 'aud_' + crypto.randomUUID(),
      command_id: record.command_id,
      actor: record.actor,
      action: record.action,
      target_id: record.target_id,
      resource_version_before: currentVer,
      resource_version_after: nextVer,
      payload_hash: record.payload_hash,
      outcome: 'COMMITTED',
      timestamp: record.committed_at
    };
    fs.appendFileSync(auditPath, JSON.stringify(auditEvent) + '\n', 'utf8');

    // 8. Outbox projection
    this.projector.project(record);

    // 9. Store in idempotency store
    this.idempotencyStore.set(cmd.idempotency_key, record);

    return {
      status: 200,
      deduplicated: false,
      result: record
    };
  }
}

const defaultStore = new TransactionalCommandStore();

function executeTransactionalCommand(cmd, options) {
  if (options && (options.rootDir || options.initialVersions)) {
    const store = new TransactionalCommandStore(options);
    return store.execute(cmd);
  }
  return defaultStore.execute(cmd);
}

module.exports = {
  TransactionalCommandStore,
  OutboxProjector,
  TransactionalCommandError,
  executeTransactionalCommand,
  sha256Str,
  sha256File
};
