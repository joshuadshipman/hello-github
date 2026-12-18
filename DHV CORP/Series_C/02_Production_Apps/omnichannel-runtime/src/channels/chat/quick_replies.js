'use strict';

/**
 * Derives workflow quick replies from a step definition.
 *
 * Rules:
 * - Max 6 items
 * - Each item label <= 40 characters
 * - If > 6 items, or any label > 40 characters: returns null (no quick replies)
 * - Format: [{ id: `qr_${field}_${idx}`, label }]
 *
 * @param {object} step
 * @returns {Array<{ id: string, label: string }>|null}
 */
function deriveQuickReplies(step) {
  if (!step || typeof step !== 'object') {
    return null;
  }

  let field = null;
  let enumValues = null;

  // 1. Inspect step.collects
  if (Array.isArray(step.collects) && step.collects.length > 0) {
    const enumItem = step.collects.find(
      (c) => c && (c.type === 'enum' || Array.isArray(c.enum_values))
    );
    if (enumItem && typeof enumItem === 'object') {
      field = enumItem.field || enumItem.name;
      enumValues = enumItem.enum_values;
    } else if (typeof step.collects[0] === 'string') {
      field = step.collects[0];
    }
  } else if (step.collects && typeof step.collects === 'object') {
    field = step.collects.field || step.collects.name;
    enumValues = step.collects.enum_values;
  } else if (typeof step.collects === 'string') {
    field = step.collects;
  }

  // 2. Direct enum_values on step
  if (!enumValues && Array.isArray(step.enum_values)) {
    enumValues = step.enum_values;
  }

  if (!field) {
    field = step.field || step.name || 'choice';
  }

  if (!Array.isArray(enumValues) || enumValues.length === 0) {
    return null;
  }

  // Rule: max 6 enum values
  if (enumValues.length > 6) {
    return null;
  }

  // Rule: each label <= 40 characters
  for (const val of enumValues) {
    if (val === null || val === undefined) {
      return null;
    }
    const str = String(val).trim();
    if (str.length === 0 || str.length > 40) {
      return null;
    }
  }

  return enumValues.map((val, idx) => ({
    id: `qr_${field}_${idx}`,
    label: String(val).trim()
  }));
}

/**
 * Factory for creating an in-memory QuickReplyRegistry.
 */
function createQuickReplyRegistry() {
  const store = new Map();

  function register(conversationId, quickReplies) {
    if (!conversationId || !Array.isArray(quickReplies)) {
      return;
    }
    let convMap = store.get(conversationId);
    if (!convMap) {
      convMap = new Map();
      store.set(conversationId, convMap);
    }
    for (const qr of quickReplies) {
      if (qr && qr.id && qr.label) {
        convMap.set(qr.id, qr.label);
      }
    }
  }

  function resolve(conversationId, quickReplyId, fallbackStep = null) {
    if (!quickReplyId || typeof quickReplyId !== 'string') {
      return null;
    }
    const cleanId = quickReplyId.trim();

    // 1. Check conversation store
    if (conversationId && store.has(conversationId)) {
      const convMap = store.get(conversationId);
      if (convMap.has(cleanId)) {
        return convMap.get(cleanId);
      }
    }

    // 2. Derive from fallbackStep if provided
    if (fallbackStep) {
      const derived = deriveQuickReplies(fallbackStep);
      if (Array.isArray(derived)) {
        const match = derived.find((qr) => qr.id === cleanId);
        if (match) {
          if (conversationId) {
            register(conversationId, derived);
          }
          return match.label;
        }
      }
    }

    return null;
  }

  function clear(conversationId) {
    if (conversationId) {
      store.delete(conversationId);
    } else {
      store.clear();
    }
  }

  return {
    register,
    resolve,
    clear,
    deriveQuickReplies
  };
}

module.exports = {
  deriveQuickReplies,
  createQuickReplyRegistry
};
