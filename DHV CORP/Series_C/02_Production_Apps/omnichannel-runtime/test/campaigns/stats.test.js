'use strict';

const GOAL_ACTIONS = new Set(['lead.create']);

function toArray(value) {
  if (Array.isArray(value)) return value;
  if (value && typeof value === 'object') return Object.values(value);
  return [];
}

function normalizeId(value) {
  if (value === null || value === undefined) return null;
  return String(value);
}

function getCampaignId(campaign) {
  if (!campaign || typeof campaign !== 'object') return null;
  return normalizeId(campaign.id ?? campaign.campaign_id ?? campaign.campaignId);
}

function getTenantId(record) {
  if (!record || typeof record !== 'object') return null;
  return normalizeId(record.tenant_id ?? record.tenantId ?? record.tenant);
}

function getRecipientId(record) {
  if (!record || typeof record !== 'object') return null;
  return normalizeId(
    record.recipient_id ??
      record.recipientId ??
      record.recipient ??
      record.contact_id ??
      record.contactId
  );
}

function getCampaignRef(record) {
  if (!record || typeof record !== 'object') return null;
  return normalizeId(
    record.campaign_id ?? record.campaignId ?? record.campaign
  );
}

function getAttemptStatus(attempt) {
  if (!attempt || typeof attempt !== 'object') return null;
  const status = attempt.status ?? attempt.disposition ?? attempt.result;
  if (status === null || status === undefined) return null;
  return String(status).toUpperCase();
}

function getEventType(event) {
  if (!event || typeof event !== 'object') return null;
  const type = event.type ?? event.event_type ?? event.eventType ?? event.name;
  if (type === null || type === undefined) return null;
  return String(type);
}

function getEventName(event) {
  if (!event || typeof event !== 'object') return null;
  const name = event.name ?? event.action ?? event.action_name ?? event.actionName;
  if (name === null || name === undefined) return null;
  return String(name);
}

function getReceiptStatus(receipt) {
  if (!receipt || typeof receipt !== 'object') return null;
  const status = receipt.status ?? receipt.state ?? receipt.result;
  if (status === null || status === undefined) return null;
  return String(status).toUpperCase();
}

function getReceiptType(receipt) {
  if (!receipt || typeof receipt !== 'object') return null;
  const type = receipt.type ?? receipt.receipt_type ?? receipt.receiptType;
  if (type === null || type === undefined) return null;
  return String(type);
}

function isDeliveredReceipt(receipt) {
  const status = getReceiptStatus(receipt);
  if (status === 'DELIVERED' || status === 'SENT' || status === 'COMPLETED') {
    return true;
  }
  const type = getReceiptType(receipt);
  if (type && /deliver/i.test(type)) return true;
  return false;
}

function isRepliedEvent(event) {
  const type = getEventType(event);
  if (!type) return false;
  return /reply|replied|response|responded/i.test(type);
}

function isOptedOutEvent(event) {
  const type = getEventType(event);
  if (!type) return false;
  return /opt[_-]?out|unsubscribe|do[_-]?not[_-]?contact/i.test(type);
}

function isGoalCompletedEvent(event) {
  const type = getEventType(event);
  if (!type) return false;
  if (type !== 'action.succeeded') return false;
  const name = getEventName(event);
  if (!name) return false;
  return GOAL_ACTIONS.has(name);
}

function isDeniedAttempt(attempt) {
  const status = getAttemptStatus(attempt);
  if (!status) return false;
  return status === 'DENIED' || status === 'REJECTED' || status === 'BLOCKED';
}

function isConnectedAttempt(attempt) {
  const status = getAttemptStatus(attempt);
  if (!status) return false;
  return status === 'CONNECTED' || status === 'ANSWERED' || status === 'COMPLETED';
}

function isVoicemailAttempt(attempt) {
  const status = getAttemptStatus(attempt);
  if (!status) return false;
  return status === 'VOICEMAIL' || status === 'VOICE_MAIL' || status === 'MACHINE';
}

function isAttemptedAttempt(attempt) {
  if (!attempt || typeof attempt !== 'object') return false;
  if (isDeniedAttempt(attempt)) return false;
  const status = getAttemptStatus(attempt);
  if (!status) return false;
  return true;
}

function findCampaign(store, campaignId, tenantId) {
  const campaigns = toArray(store && (store.campaigns ?? store.campaign));
  for (const campaign of campaigns) {
    if (getCampaignId(campaign) !== campaignId) continue;
    const campaignTenant = getTenantId(campaign);
    if (tenantId !== null && campaignTenant !== null && campaignTenant !== tenantId) {
      continue;
    }
    return campaign;
  }
  return null;
}

function campaignExistsAnyTenant(store, campaignId) {
  const campaigns = toArray(store && (store.campaigns ?? store.campaign));
  for (const campaign of campaigns) {
    if (getCampaignId(campaign) === campaignId) return true;
  }
  return false;
}

function collectRecords(store, keys) {
  const out = [];
  for (const key of keys) {
    const value = store && store[key];
    for (const record of toArray(value)) {
      out.push(record);
    }
  }
  return out;
}

function computeCampaignStats(store, campaignId, tenantId) {
  const normalizedCampaignId = normalizeId(campaignId);
  const normalizedTenantId = tenantId === undefined ? null : normalizeId(tenantId);

  const campaign = findCampaign(store, normalizedCampaignId, normalizedTenantId);
  if (!campaign) {
    if (campaignExistsAnyTenant(store, normalizedCampaignId)) {
      const err = new Error('Campaign not found');
      err.statusCode = 404;
      err.code = 'CAMPAIGN_NOT_FOUND';
      throw err;
    }
    const err = new Error('Campaign not found');
    err.statusCode = 404;
    err.code = 'CAMPAIGN_NOT_FOUND';
    throw err;
  }

  const attempts = collectRecords(store, ['attempts', 'attempt', 'call_attempts', 'callAttempts']);
  const events = collectRecords(store, ['events', 'event']);
  const receipts = collectRecords(store, ['receipts', 'receipt', 'delivery_receipts', 'deliveryReceipts']);

  const campaignAttempts = attempts.filter(
    (attempt) => getCampaignRef(attempt) === normalizedCampaignId
  );
  const campaignEvents = events.filter(
    (event) => getCampaignRef(event) === normalizedCampaignId
  );
  const campaignReceipts = receipts.filter(
    (receipt) => getCampaignRef(receipt) === normalizedCampaignId
  );

  const attemptedRecipients = new Set();
  const connectedRecipients = new Set();
  const voicemailRecipients = new Set();
  const deliveredRecipients = new Set();
  const repliedRecipients = new Set();
  const optedOutRecipients = new Set();
  const goalCompletedRecipients = new Set();

  for (const attempt of campaignAttempts) {
    const recipientId = getRecipientId(attempt);
    if (recipientId === null) continue;
    if (isAttemptedAttempt(attempt)) attemptedRecipients.add(recipientId);
    if (isConnectedAttempt(attempt)) connectedRecipients.add(recipientId);
    if (isVoicemailAttempt(attempt)) voicemailRecipients.add(recipientId);
  }

  for (const receipt of campaignReceipts) {
    const recipientId = getRecipientId(receipt);
    if (recipientId === null) continue;
    if (isDeliveredReceipt(receipt)) deliveredRecipients.add(recipientId);
  }

  for (const event of campaignEvents) {
    const recipientId = getRecipientId(event);
    if (recipientId === null) continue;
    if (isRepliedEvent(event)) repliedRecipients.add(recipientId);
    if (isOptedOutEvent(event)) optedOutRecipients.add(recipientId);
    if (isGoalCompletedEvent(event)) goalCompletedRecipients.add(recipientId);
  }

  return {
    campaign_id: normalizedCampaignId,
    attempted: attemptedRecipients.size,
    connected: connectedRecipients.size,
    voicemail: voicemailRecipients.size,
    delivered: deliveredRecipients.size,
    replied: repliedRecipients.size,
    opted_out: optedOutRecipients.size,
    goal_completed: goalCompletedRecipients.size,
    computed_at: new Date().toISOString(),
  };
}

function createCampaignStatsHandler(options) {
  const opts = options || {};
  const store = opts.store || opts.repository || opts.repo || {};

  return function campaignStatsHandler(req, res) {
    const params = (req && req.params) || {};
    const campaignId = params.id ?? params.campaignId ?? params.campaign_id;
    const tenantId =
      (req && (req.tenantId ?? req.tenant_id ?? (req.tenant && req.tenant.id))) ??
      opts.tenantId ??
      null;

    try {
      const result = computeCampaignStats(store, campaignId, tenantId);
      if (res && typeof res.status === 'function' && typeof res.json === 'function') {
        res.status(200).json(result);
        return result;
      }
      return result;
    } catch (err) {
      const statusCode = err && err.statusCode ? err.statusCode : 500;
      if (res && typeof res.status === 'function' && typeof res.json === 'function') {
        res.status(statusCode).json({ error: err.message, code: err.code || 'ERROR' });
        return undefined;
      }
      throw err;
    }
  };
}

module.exports = {
  computeCampaignStats,
  createCampaignStatsHandler,
  GOAL_ACTIONS,
};