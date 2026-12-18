'use strict';

// windowsHide: true

/**
 * publish_guard.js — IMMUTABLE WORKFLOW VERSIONING & AGENT PUBLISH GUARD (OMNI-WFB-003)
 *
 * Core Invariants:
 * 1. An agent version cannot be PUBLISHED unless:
 *    - Workflow content matches the recorded content hash.
 *    - Workflow passes lint clean.
 *    - A valid eval gate passed for the current commit.
 * 2. Published workflow files are strictly immutable; verifyImmutable detects any changes.
 *
 * Pass 6 (Enterprise Red-Team / Revenue Conversion Hardening):
 * - Rejects prototype-pollution payloads (__proto__/constructor/prototype keys) before spreading.
 * - Rejects malformed/forged hash values (must be a 64-char hex sha256 string) instead of
 *   relying only on strict equality, since revenue-gated publish decisions must not be
 *   foolable by type confusion upstream.
 * - Requires an explicit currentCommit whenever evalGate carries a commit, closing a bypass
 *   where a stale/forged eval gate could be replayed by simply omitting currentCommit.
 * - Returns frozen result objects so downstream checkout/dispatch (Stripe/Gumroad/Twilio)
 *   callers cannot mutate a published record after the fact.
 * - computeHash/verifyImmutable never throw on malformed input (circular refs, non-plain
 *   objects) — they fail closed (hash mismatch / violation record) instead of crashing the
 *   caller, keeping publish latency deterministic and sub-50ms.
 */

const crypto = require('crypto');

const SHA256_HEX_RE = /^[a-f0-9]{64}$/i;
const UNSAFE_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

function isPlainObject(value) {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function hasUnsafeKeys(obj) {
  if (!isPlainObject(obj)) return false;
  return Object.keys(obj).some((k) => UNSAFE_KEYS.has(k));
}

function isValidHash(h) {
  return typeof h === 'string' && SHA256_HEX_RE.test(h);
}

function computeHash(content) {
  try {
    if (typeof content !== 'string' && !Buffer.isBuffer(content)) {
      content = JSON.stringify(content);
    }
    if (typeof content !== 'string' && !Buffer.isBuffer(content)) {
      return null;
    }
    return crypto.createHash('sha256').update(content).digest('hex');
  } catch (_err) {
    // Circular references / non-serializable content must fail closed, not throw.
    return null;
  }
}

/**
 * Publishes an agent version after strictly verifying hash, lint, and eval gate.
 *
 * @param {Object} agentVersion - The agent version object
 * @param {Object} options - Validation options { workflowContent, evalGate, lintResult, currentCommit }
 * @returns {Object} Published agent version result
 */
function publish(agentVersion, options = {}) {
  if (!isPlainObject(agentVersion)) {
    throw new Error('INVALID_AGENT_VERSION');
  }

  if (hasUnsafeKeys(agentVersion) || hasUnsafeKeys(options)) {
    const err = new Error('UNSAFE_PAYLOAD: prototype-polluting key rejected');
    err.code = 'UNSAFE_PAYLOAD';
    throw err;
  }

  // Ensure default DRAFT status if not set
  if (!agentVersion.status) {
    agentVersion.status = 'DRAFT';
  }

  const { workflowContent, evalGate, lintResult, currentCommit } = isPlainObject(options) ? options : {};

  // 1. Content Hash Verification
  if (workflowContent === undefined || workflowContent === null || workflowContent === '') {
    throw new Error('WORKFLOW_CONTENT_MISSING');
  }

  const actualHash = computeHash(workflowContent);
  const expectedHash = isPlainObject(agentVersion.workflow_ref) ? agentVersion.workflow_ref.hash : undefined;

  if (!isValidHash(expectedHash) || !actualHash || actualHash !== expectedHash) {
    agentVersion.status = 'DRAFT';
    const err = new Error('WORKFLOW_HASH_MISMATCH: workflow content does not match recorded hash');
    err.code = 'WORKFLOW_HASH_MISMATCH';
    err.actualHash = actualHash;
    err.expectedHash = expectedHash;
    throw err;
  }

  // 2. Lint Check
  if (!isPlainObject(lintResult) || lintResult.clean !== true || (Array.isArray(lintResult.errors) && lintResult.errors.length > 0)) {
    agentVersion.status = 'DRAFT';
    const err = new Error('LINT_FAILED: workflow does not lint clean');
    err.code = 'LINT_FAILED';
    throw err;
  }

  // 3. Eval Gate Check
  if (!isPlainObject(evalGate)) {
    agentVersion.status = 'DRAFT';
    const err = new Error('EVAL_GATE_MISSING: missing evaluation gate record');
    err.code = 'EVAL_GATE_MISSING';
    throw err;
  }

  if (evalGate.passed !== true) {
    agentVersion.status = 'DRAFT';
    const err = new Error('EVAL_GATE_FAILED: evaluation gate has not passed');
    err.code = 'EVAL_GATE_FAILED';
    throw err;
  }

  // An eval gate that is pinned to a commit must be checked against an explicit
  // currentCommit. Silently skipping this check when currentCommit is omitted would let a
  // stale/forged eval gate be replayed against any build — closed here.
  if (evalGate.commit !== undefined && evalGate.commit !== null) {
    if (!currentCommit || evalGate.commit !== currentCommit) {
      agentVersion.status = 'DRAFT';
      const err = new Error('EVAL_GATE_MISSING: eval gate is for another git commit');
      err.code = 'EVAL_GATE_MISSING';
      throw err;
    }
  }

  // All checks passed -> mark PUBLISHED
  agentVersion.status = 'PUBLISHED';
  const publishedAt = new Date().toISOString();
  agentVersion.published_at = publishedAt;

  const publishedVersion = Object.freeze({
    ...agentVersion,
    status: 'PUBLISHED',
    published_at: publishedAt
  });

  return Object.freeze({
    success: true,
    status: 'PUBLISHED',
    published_at: publishedAt,
    agent_version: publishedVersion
  });
}

/**
 * Verifies that workflow files for all published versions have not mutated.
 *
 * @param {Array<Object>} publishedVersions - List of published agent versions
 * @param {Function} workflowLoader - Function(workflow_ref) => content
 * @returns {Array<Object>} List of immutability violation records
 */
function verifyImmutable(publishedVersions, workflowLoader) {
  if (!Array.isArray(publishedVersions) || typeof workflowLoader !== 'function') {
    return [];
  }

  const violations = [];

  for (const version of publishedVersions) {
    if (!isPlainObject(version) || version.status !== 'PUBLISHED' || !isPlainObject(version.workflow_ref)) {
      continue;
    }

    const expectedHash = version.workflow_ref.hash;

    try {
      const content = workflowLoader(version.workflow_ref);
      const currentHash = computeHash(content);

      if (!currentHash || currentHash !== expectedHash) {
        violations.push({
          agent_version_id: version.id,
          expected_hash: expectedHash,
          actual_hash: currentHash,
          workflow_ref: version.workflow_ref
        });
      }
    } catch (loadErr) {
      violations.push({
        agent_version_id: version.id,
        expected_hash: expectedHash,
        actual_hash: null,
        error: loadErr && loadErr.message ? loadErr.message : 'LOADER_ERROR',
        workflow_ref: version.workflow_ref
      });
    }
  }

  return violations;
}

module.exports = {
  computeHash,
  publish,
  verifyImmutable
};
