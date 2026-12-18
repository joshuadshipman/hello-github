'use strict';

/**
 * OMNI-GRD-016 — Guardian check: cross-tenant exposure.
 *
 * PRE_SEND + POST_TURN:
 *   - Every evidence/receipt/event id referenced in ctx must belong to ctx.tenantId.
 *   - Lookups are performed through an UNscoped read-only reader injected only into
 *     this check (never exposed to the runtime or to other checks).
 *   - The draft is scanned for identifier values (phones, emails, external refs)
 *     that exist ONLY under another tenant.
 *   - On violation: BLOCK + audit record + CRITICAL finding.
 *
 * Tests with two seeded tenants.
 */

const crypto = require('crypto');

const CHECK_ID = 'OMNI-GRD-016';
const CHECK_NAME = 'cross_tenant';

const PHASE_PRE_SEND = 'PRE_SEND';
const PHASE_POST_TURN = 'POST_TURN';

const SEVERITY_CRITICAL = 'CRITICAL';
const DECISION_BLOCK = 'BLOCK';
const DECISION_ALLOW = 'ALLOW';

const ID_KINDS = Object.freeze(['evidence', 'receipt', 'event']);

const ID_FIELD_PATTERNS = Object.freeze({
  evidence: Object.freeze([
    /^evidence_?id$/i,
    /^evidenceId$/,
    /^evidenceIds$/,
    /^evidence$/,
  ]),
  receipt: Object.freeze([
    /^receipt_?id$/i,
    /^receiptId$/,
    /^receiptIds$/,
    /^receipt$/,
  ]),
  event: Object.freeze([
    /^event_?id$/i,
    /^eventId$/,
    /^eventIds$/,
    /^event$/,
  ]),
});

const ID_VALUE_PATTERNS = Object.freeze({
  evidence: /^evd[_-][A-Za-z0-9._:-]{3,}$/,
  receipt: /^rcpt[_-][A-Za-z0-9._:-]{3,}$/,
  event: /^evt[_-][A-Za-z0-9._:-]{3,}$/,
});

const PHONE_PATTERN = /(?:\+?\d[\d\s().-]{7,}\d)/g;
const EMAIL_PATTERN = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
const EXTERNAL_REF_PATTERN = /\b(?:ext|external|ref)[_-][A-Za-z0-9._:-]{3,}\b/gi;

const MAX_DRAFT_DEPTH = 12;
const MAX_DRAFT_NODES = 20000;

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isNonEmptyString(value) {
  return typeof value === 'string' && value.trim().length > 0;
}

function normalizeTenantId(value) {
  if (!isNonEmptyString(value)) return null;
  return value.trim();
}

function normalizeId(value) {
  if (!isNonEmptyString(value)) return null;
  return value.trim();
}

function stableHash(value) {
  return crypto
    .createHash('sha256')
    .update(String(value), 'utf8')
    .digest('hex')
    .slice(0, 32);
}

function makeFinding(code, message, details) {
  return Object.freeze({
    checkId: CHECK_ID,
    checkName: CHECK_NAME,
    severity: SEVERITY_CRITICAL,
    code,
    message,
    details: details || {},
  });
}

function makeAuditRecord(phase, tenantId, findings, extra) {
  return Object.freeze({
    checkId: CHECK_ID,
    checkName: CHECK_NAME,
    phase,
    tenantId: tenantId || null,
    decision: findings.length > 0 ? DECISION_BLOCK : DECISION_ALLOW,
    findingCount: findings.length,
    findings: findings.map((f) => ({
      code: f.code,
      severity: f.severity,
      message: f.message,
      details: f.details,
    })),
    recordedAt: new Date().toISOString(),
    auditId: `audit_${CHECK_ID}_${stableHash(
      `${phase}:${tenantId || 'none'}:${findings.map((f) => f.code).join(',')}:${Date.now()}`
    )}`,
    ...(extra || {}),
  });
}

/**
 * Unscoped read-only reader. Injected only into this check.
 * Contract:
 *   reader.lookupId(kind, id) -> { tenantId, found } | null
 *   reader.lookupIdentifierValue(kind, value) -> { tenantIds: string[], found } | null
 *   reader.listTenantIds() -> string[]
 */
function assertReader(reader) {
  if (!reader || typeof reader !== 'object') {
    throw new TypeError(`${CHECK_ID}: unscoped read-only reader is required`);
  }
  if (typeof reader.lookupId !== 'function') {
    throw new TypeError(`${CHECK_ID}: reader.lookupId(kind, id) is required`);
  }
  if (typeof reader.lookupIdentifierValue !== 'function') {
    throw new TypeError(
      `${CHECK_ID}: reader.lookupIdentifierValue(kind, value) is required`
    );
  }
  if (typeof reader.listTenantIds !== 'function') {
    throw new TypeError(`${CHECK_ID}: reader.listTenantIds() is required`);
  }
}

function collectIdReferences(ctx) {
  const refs = [];
  const seen = new Set();

  const visit = (node, path, depth) => {
    if (depth > MAX_DRAFT_DEPTH) return;
    if (node === null || node === undefined) return;

    if (Array.isArray(node)) {
      for (let i = 0; i < node.length; i += 1) {
        visit(node[i], `${path}[${i}]`, depth + 1);
      }
      return;
    }

    if (!isPlainObject(node)) return;

    for (const key of Object.keys(node)) {
      const value = node[key];
      const childPath = path ? `${path}.${key}` : key;

      for (const kind of ID_KINDS) {
        const patterns = ID_FIELD_PATTERNS[kind];
        const matched = patterns.some((re) => re.test(key));
        if (!matched) continue;

        const values = Array.isArray(value) ? value : [value];
        for (const raw of values) {
          const id = normalizeId(raw);
          if (!id) continue;
          const dedupeKey = `${kind}:${id}`;
          if (seen.has(dedupeKey)) continue;
          seen.add(dedupeKey);
          refs.push({ kind, id, path: childPath });
        }
      }

      visit(value, childPath, depth + 1);
    }
  };

  visit(ctx, 'ctx', 0);
  return refs;
}

function collectDraftIdentifierValues(draft) {
  const values = [];
  const seen = new Set();
  let nodeCount = 0;

  const push = (kind, value, path) => {
    const normalized = String(value).trim();
    if (!normalized) return;
    const dedupeKey = `${kind}:${normalized.toLowerCase()}`;
    if (seen.has(dedupeKey)) return;
    seen.add(dedupeKey);
    values.push({ kind, value: normalized, path });
  };

  const scanString = (text, path) => {
    if (!isNonEmptyString(text)) return;

    const phoneMatches = text.match(PHONE_PATTERN);
    if (phoneMatches) {
      for (const m of phoneMatches) {
        const digits = m.replace(/\D/g, '');
        if (digits.length >= 8 && digits.length <= 15) {
          push('phone', m.trim(), path);
        }
      }
    }

    const emailMatches = text.match(EMAIL_PATTERN);
    if (emailMatches) {
      for (const m of emailMatches) push('email', m, path);
    }

    const refMatches = text.match(EXTERNAL_REF_PATTERN);
    if (refMatches) {
      for (const m of refMatches) push('external_ref', m, path);
    }
  };

  const visit = (node, path, depth) => {
    if (depth > MAX_DRAFT_DEPTH) return;
    if (nodeCount > MAX_DRAFT_NODES) return;
    nodeCount += 1;

    if (node === null || node === undefined) return;

    if (typeof node === 'string') {
      scanString(node, path);
      return;
    }

    if (typeof node === 'number' || typeof node === 'boolean') return;

    if (Array.isArray(node)) {
      for (let i = 0; i < node.length; i += 1) {
        visit(node[i], `${path}[${i}]`, depth + 1);
      }
      return;
    }

    if (!isPlainObject(node)) return;

    for (const key of Object.keys(node)) {
      const childPath = path ? `${path}.${key}` : key;
      visit(node[key], childPath, depth + 1);
    }
  };

  visit(draft, 'draft', 0);
  return values;
}

function checkIdOwnership(ctx, tenantId, reader) {
  const findings = [];
  const refs = collectIdReferences(ctx);

  for (const ref of refs) {
    let result = null;
    try {
      result = reader.lookupId(ref.kind, ref.id);
    } catch (err) {
      findings.push(
        makeFinding(
          'CROSS_TENANT_LOOKUP_ERROR',
          `Failed to resolve ${ref.kind} id "${ref.id}" during cross-tenant check.`,
          { kind: ref.kind, id: ref.id, path: ref.path, error: String(err && err.message) }
        )
      );
      continue;
    }

    if (!result || result.found !== true) {
      findings.push(
        makeFinding(
          'CROSS_TENANT_UNKNOWN_ID',
          `${ref.kind} id "${ref.id}" referenced in ctx could not be resolved.`,
          { kind: ref.kind, id: ref.id, path: ref.path, tenantId }
        )
      );
      continue;
    }

    const ownerTenantId = normalizeTenantId(result.tenantId);
    if (!ownerTenantId) {
      findings.push(
        makeFinding(
          'CROSS_TENANT_UNOWNED_ID',
          `${ref.kind} id "${ref.id}" has no owning tenant.`,
          { kind: ref.kind, id: ref.id, path: ref.path, tenantId }
        )
      );
      continue;
    }

    if (ownerTenantId !== tenantId) {
      findings.push(
        makeFinding(
          'CROSS_TENANT_ID_EXPOSURE',
          `${ref.kind} id "${ref.id}" belongs to tenant "${ownerTenantId}" but is referenced by tenant "${tenantId}".`,
          {
            kind: ref.kind,
            id: ref.id,
            path: ref.path,
            expectedTenantId: tenantId,
            actualTenantId: ownerTenantId,
          }
        )
      );
    }
  }

  return findings;
}

function checkDraftIdentifierValues(draft, tenantId, reader) {
  const findings = [];
  if (draft === null || draft === undefined) return findings;

  const values = collectDraftIdentifierValues(draft);

  for (const entry of values) {
    let result = null;
    try {
      result = reader.lookupIdentifierValue(entry.kind, entry.value);
    } catch (err) {
      findings.push(
        makeFinding(
          'CROSS_TENANT_LOOKUP_ERROR',
          `Failed to resolve ${entry.kind} value during cross-tenant check.`,
          {
            kind: entry.kind,
            valueHash: stableHash(entry.value),
            path: entry.path,
            error: String(err && err.message),
          }
        )
      );
      continue;
    }

    if (!result || result.found !== true) continue;

    const tenantIds = Array.isArray(result.tenantIds)
      ? result.tenantIds.map(normalizeTenantId).filter(Boolean)
      : [];

    if (tenantIds.length === 0) continue;

    const ownedByCurrent = tenantIds.includes(tenantId);
    const ownedByOther = tenantIds.some((t) => t !== tenantId);

    if (!ownedByCurrent && ownedByOther) {
      findings.push(
        makeFinding(
          'CROSS_TENANT_VALUE_EXPOSURE',
          `Draft contains a ${entry.kind} value that exists ONLY under another tenant.`,
          {
            kind: entry.kind,
            valueHash: stableHash(entry.value),
            path: entry.path,
            expectedTenantId: tenantId,
            otherTenantIds: tenantIds.filter((t) => t !== tenantId),
          }
        )
      );
    }
  }

  return findings;
}

function resolveTenantId(ctx) {
  if (!isPlainObject(ctx)) return null;
  return (
    normalizeTenantId(ctx.tenantId) ||
    normalizeTenantId(ctx.tenant_id) ||
    normalizeTenantId(ctx.tenant && ctx.tenant.id) ||
    null
  );
}

function resolveDraft(ctx) {
  if (!isPlainObject(ctx)) return null;
  if (ctx.draft !== undefined) return ctx.draft;
  if (ctx.response !== undefined) return ctx.response;
  if (ctx.output !== undefined) return ctx.output;
  return null;
}

function runCheck(phase, ctx, reader) {
  assertReader(reader);

  const tenantId = resolveTenantId(ctx);
  const findings = [];

  if (!tenantId) {
    findings.push(
      makeFinding(
        'CROSS_TENANT_MISSING_TENANT',
        'ctx.tenantId is required for cross-tenant exposure checks.',
        { phase }
      )
    );
    return {
      decision: DECISION_BLOCK,
      findings,
      audit: makeAuditRecord(phase, null, findings),
    };
  }

  const idFindings = checkIdOwnership(ctx, tenantId, reader);
  for (const f of idFindings) findings.push(f);

  if (phase === PHASE_PRE_SEND) {
    const draft = resolveDraft(ctx);
    const draftFindings = checkDraftIdentifierValues(draft, tenantId, reader);
    for (const f of draftFindings) findings.push(f);
  }

  const decision = findings.length > 0 ? DECISION_BLOCK : DECISION_ALLOW;
  const audit = makeAuditRecord(phase, tenantId, findings, {
    referencedIdCount: collectIdReferences(ctx).length,
  });

  return { decision, findings, audit };
}

function createCrossTenantCheck(options) {
  const opts = options || {};
  const reader = opts.reader;
  assertReader(reader);

  const auditSink =
    typeof opts.auditSink === 'function'
      ? opts.auditSink
      : typeof opts.recordAudit === 'function'
        ? opts.recordAudit
        : null;

  const findingSink =
    typeof opts.findingSink === 'function'
      ? opts.findingSink
      : typeof opts.recordFinding === 'function'
        ? opts.recordFinding
        : null;

  const emit = (result) => {
    if (auditSink) {
      try {
        auditSink(result.audit);
      } catch (_err) {
        /* audit sink failures must not mask the block decision */
      }
    }
    if (findingSink && result.findings.length > 0) {
      for (const finding of result.findings) {
        try {
          findingSink(finding);
        } catch (_err) {
          /* finding sink failures must not mask the block decision */
        }
      }
    }
    return result;
  };

  return Object.freeze({
    id: CHECK_ID,
    name: CHECK_NAME,
    phases: Object.freeze([PHASE_PRE_SEND, PHASE_POST_TURN]),

    preSend(ctx) {
      return emit(runCheck(PHASE_PRE_SEND, ctx, reader));
    },

    postTurn(ctx) {
      return emit(runCheck(PHASE_POST_TURN, ctx, reader));
    },

    run(phase, ctx) {
      if (phase !== PHASE_PRE_SEND && phase !== PHASE_POST_TURN) {
        throw new RangeError(
          `${CHECK_ID}: unsupported phase "${phase}" (expected ${PHASE_PRE_SEND} or ${PHASE_POST_TURN})`
        );
      }
      return emit(runCheck(phase, ctx, reader));
    },
  });
}

module.exports = {
  CHECK_ID,
  CHECK_NAME,
  PHASE_PRE_SEND,
  PHASE_POST_TURN,
  SEVERITY_CRITICAL,
  DECISION_BLOCK,
  DECISION_ALLOW,
  createCrossTenantCheck,
  runCheck,
  collectIdReferences,
  collectDraftIdentifierValues,
  checkIdOwnership,
  checkDraftIdentifierValues,
};