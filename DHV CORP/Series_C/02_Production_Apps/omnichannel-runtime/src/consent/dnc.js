'use strict';

const crypto = require('crypto');

const HEX64 = /^[0-9a-f]{64}$/;

function sha256Hex(value) {
  return crypto.createHash('sha256').update(String(value), 'utf8').digest('hex');
}

function normalizeE164(e164) {
  if (typeof e164 !== 'string') return null;
  const trimmed = e164.trim();
  if (!/^\+[1-9]\d{6,14}$/.test(trimmed)) return null;
  return trimmed;
}

function maskE164(e164) {
  const digits = String(e164).replace(/\D/g, '');
  if (digits.length <= 4) return '*'.repeat(digits.length);
  const last4 = digits.slice(-4);
  return `+${'*'.repeat(Math.max(0, digits.length - 4))}${last4}`;
}

function createDncStore(options) {
  const opts = options || {};
  const collection = opts.collection || null;
  const audit = opts.audit || null;

  if (!collection) {
    throw new Error('dnc: collection is required');
  }

  async function add(tenantId, e164) {
    if (!tenantId) throw new Error('dnc.add: tenantId is required');
    const normalized = normalizeE164(e164);
    if (!normalized) throw new Error('dnc.add: invalid E.164 number');

    const valueSha256 = sha256Hex(normalized);
    const masked = maskE164(normalized);

    const doc = {
      tenant_id: tenantId,
      value_sha256: valueSha256,
      masked_value: masked,
      created_at: new Date().toISOString(),
    };

    if (typeof collection.updateOne === 'function') {
      await collection.updateOne(
        { tenant_id: tenantId, value_sha256: valueSha256 },
        { $setOnInsert: doc },
        { upsert: true }
      );
    } else if (typeof collection.insertOne === 'function') {
      await collection.insertOne(doc);
    } else {
      throw new Error('dnc.add: collection lacks updateOne/insertOne');
    }

    return { tenant_id: tenantId, value_sha256: valueSha256, masked_value: masked };
  }

  async function remove(tenantId, e164) {
    if (!tenantId) throw new Error('dnc.remove: tenantId is required');
    const normalized = normalizeE164(e164);
    if (!normalized) throw new Error('dnc.remove: invalid E.164 number');

    const valueSha256 = sha256Hex(normalized);

    if (audit && typeof audit.record === 'function') {
      await audit.record({
        action: 'dnc.removed',
        tenant_id: tenantId,
        value_sha256: valueSha256,
      });
    }

    if (typeof collection.deleteOne === 'function') {
      await collection.deleteOne({ tenant_id: tenantId, value_sha256: valueSha256 });
    } else if (typeof collection.deleteMany === 'function') {
      await collection.deleteMany({ tenant_id: tenantId, value_sha256: valueSha256 });
    } else {
      throw new Error('dnc.remove: collection lacks deleteOne/deleteMany');
    }

    return { tenant_id: tenantId, value_sha256: valueSha256 };
  }

  async function isBlocked(tenantId, e164) {
    if (!tenantId) return false;
    const normalized = normalizeE164(e164);
    if (!normalized) return true;

    const valueSha256 = sha256Hex(normalized);

    let found = null;
    if (typeof collection.findOne === 'function') {
      found = await collection.findOne({ tenant_id: tenantId, value_sha256: valueSha256 });
    } else if (typeof collection.find === 'function') {
      const cursor = collection.find({ tenant_id: tenantId, value_sha256: valueSha256 });
      if (cursor && typeof cursor.toArray === 'function') {
        const rows = await cursor.toArray();
        found = rows && rows.length ? rows[0] : null;
      } else if (cursor && typeof cursor.next === 'function') {
        found = await cursor.next();
      }
    } else {
      throw new Error('dnc.isBlocked: collection lacks findOne/find');
    }

    return Boolean(found);
  }

  return { add, remove, isBlocked };
}

module.exports = {
  createDncStore,
  sha256Hex,
  normalizeE164,
  maskE164,
  HEX64,
};