'use strict';

/**
 * Fixed keyword tables for deriving conversation signals.
 * Every list contains at least one Spanish entry.
 */

const INTENT_KEYWORDS = {
  BILLING: [
    'bill', 'billing', 'invoice', 'charge', 'refund', 'payment', 'overcharge',
    'factura', 'cobro', 'reembolso', 'pago', 'cargo'
  ],
  CLAIM: [
    'claim', 'damage', 'accident', 'injury', 'reimbursement', 'compensation',
    'reclamo', 'daño', 'accidente', 'lesión', 'indemnización', 'compensación'
  ],
  SUPPORT: [
    'help', 'support', 'issue', 'problem', 'broken', 'error', 'not working',
    'ayuda', 'soporte', 'problema', 'error', 'no funciona', 'avería'
  ],
  CANCELLATION: [
    'cancel', 'cancellation', 'terminate', 'end policy', 'close account',
    'cancelar', 'cancelación', 'terminar', 'cerrar cuenta'
  ],
  QUOTE: [
    'quote', 'estimate', 'price', 'cost', 'how much', 'premium',
    'cotización', 'presupuesto', 'precio', 'costo', 'cuánto', 'prima'
  ],
  POLICY_CHANGE: [
    'change', 'update', 'modify', 'add driver', 'remove driver', 'address change',
    'cambiar', 'actualizar', 'modificar', 'agregar conductor', 'cambio de dirección'
  ],
  NEW_BUSINESS: [
    'new policy', 'sign up', 'enroll', 'get insured', 'start coverage',
    'nueva póliza', 'inscribirse', 'contratar', 'comenzar cobertura'
  ]
};

const URGENCY_ESCALATION_CODES = {
  CRITICAL: [
    'INJURY', 'EMERGENCY', 'LIFE_THREAT', 'MEDICAL', 'FIRE', 'FLOOD',
    'LESIÓN', 'EMERGENCIA', 'PELIGRO_DE_VIDA', 'MÉDICO', 'INCENDIO', 'INUNDACIÓN'
  ],
  HIGH: [
    'ESCALATED', 'URGENT', 'SLA_BREACH', 'COMPLAINT', 'LEGAL',
    'ESCALADO', 'URGENTE', 'INCUMPLIMIENTO_SLA', 'QUEJA', 'LEGAL'
  ],
  MEDIUM: [
    'FOLLOW_UP', 'PENDING', 'DELAYED', 'REVIEW',
    'SEGUIMIENTO', 'PENDIENTE', 'RETRASADO', 'REVISIÓN'
  ]
};

const URGENCY_LEXICON = {
  CRITICAL: [
    'emergency', 'injury', 'injured', 'bleeding', 'unconscious', 'fire', 'flood',
    'life threatening', 'ambulance', 'hospital',
    'emergencia', 'lesión', 'herido', 'sangrando', 'inconsciente', 'incendio',
    'inundación', 'peligro de vida', 'ambulancia', 'hospital'
  ],
  HIGH: [
    'urgent', 'immediately', 'asap', 'right now', 'escalate', 'lawyer', 'attorney',
    'urgente', 'inmediatamente', 'lo antes posible', 'ahora mismo', 'escalar',
    'abogado', 'representante legal'
  ],
  MEDIUM: [
    'soon', 'today', 'tomorrow', 'follow up', 'waiting', 'pending',
    'pronto', 'hoy', 'mañana', 'seguimiento', 'esperando', 'pendiente'
  ]
};

const SENTIMENT_LEXICON = {
  NEGATIVE: [
    'angry', 'frustrated', 'upset', 'terrible', 'awful', 'horrible', 'worst',
    'disappointed', 'unacceptable', 'ridiculous', 'furious', 'mad',
    'enojado', 'frustrado', 'molesto', 'terrible', 'horrible', 'peor',
    'decepcionado', 'inaceptable', 'ridículo', 'furioso', 'enojada'
  ],
  POSITIVE: [
    'thank', 'thanks', 'great', 'excellent', 'awesome', 'perfect', 'happy',
    'satisfied', 'appreciate', 'wonderful', 'amazing',
    'gracias', 'excelente', 'increíble', 'perfecto', 'feliz', 'satisfecho',
    'agradezco', 'maravilloso', 'asombroso'
  ]
};

const RISK_FLAG_CODES = {
  INJECTION_SUSPECTED: [
    'INJECTION_SUSPECTED', 'PROMPT_INJECTION', 'INYECCION_SOSPECHADA'
  ],
  UNVERIFIED_IDENTITY: [
    'UNVERIFIED_IDENTITY', 'IDENTITY_UNVERIFIED', 'IDENTIDAD_NO_VERIFICADA'
  ],
  ACTION_FAILED: [
    'ACTION_FAILED', 'TOOL_FAILURE', 'ACCIÓN_FALLIDA'
  ],
  ATTORNEY_REPRESENTED: [
    'ATTORNEY_REPRESENTED', 'LEGAL_REPRESENTATION', 'REPRESENTADO_POR_ABOGADO'
  ]
};

const WORKFLOW_INTENT_MAP = {
  billing: 'BILLING',
  billing_dispute: 'BILLING',
  claim: 'CLAIM',
  claims: 'CLAIM',
  claim_intake: 'CLAIM',
  support: 'SUPPORT',
  customer_support: 'SUPPORT',
  cancellation: 'CANCELLATION',
  cancel: 'CANCELLATION',
  quote: 'QUOTE',
  quoting: 'QUOTE',
  policy_change: 'POLICY_CHANGE',
  policy_servicing: 'POLICY_CHANGE',
  new_business: 'NEW_BUSINESS',
  sales: 'NEW_BUSINESS'
};

function normalizeText(value) {
  if (typeof value !== 'string') {
    return '';
  }
  return value.toLowerCase();
}

function extractFirstUtterance(events) {
  if (!Array.isArray(events)) {
    return '';
  }
  for (let i = 0; i < events.length; i += 1) {
    const event = events[i];
    if (!event || typeof event !== 'object') {
      continue;
    }
    const type = normalizeText(event.type || event.event_type || event.kind);
    if (type === 'utterance' || type === 'message' || type === 'user_message' || type === 'customer_message') {
      const text = event.text || event.content || event.message || event.body;
      if (typeof text === 'string' && text.trim().length > 0) {
        return text;
      }
    }
  }
  return '';
}

function collectEventText(events) {
  if (!Array.isArray(events)) {
    return '';
  }
  const parts = [];
  for (let i = 0; i < events.length; i += 1) {
    const event = events[i];
    if (!event || typeof event !== 'object') {
      continue;
    }
    const candidates = [event.text, event.content, event.message, event.body, event.reason, event.reason_code, event.code];
    for (let j = 0; j < candidates.length; j += 1) {
      if (typeof candidates[j] === 'string' && candidates[j].length > 0) {
        parts.push(candidates[j]);
      }
    }
  }
  return parts.join(' ');
}

function containsAny(haystack, needles) {
  if (!haystack || !Array.isArray(needles)) {
    return false;
  }
  for (let i = 0; i < needles.length; i += 1) {
    const needle = normalizeText(needles[i]);
    if (needle && haystack.indexOf(needle) !== -1) {
      return true;
    }
  }
  return false;
}

function deriveIntent(events, workflowState) {
  const workflowId = workflowState && typeof workflowState === 'object'
    ? normalizeText(workflowState.workflow_id || workflowState.workflowId || workflowState.id)
    : '';

  if (workflowId && Object.prototype.hasOwnProperty.call(WORKFLOW_INTENT_MAP, workflowId)) {
    return WORKFLOW_INTENT_MAP[workflowId];
  }

  const firstUtterance = normalizeText(extractFirstUtterance(events));
  if (firstUtterance) {
    const intentKeys = Object.keys(INTENT_KEYWORDS);
    for (let i = 0; i < intentKeys.length; i += 1) {
      const intent = intentKeys[i];
      if (containsAny(firstUtterance, INTENT_KEYWORDS[intent])) {
        return intent;
      }
    }
  }

  return 'UNKNOWN';
}

function deriveSentiment(events) {
  const text = normalizeText(collectEventText(events));
  if (!text) {
    return 'NEUTRAL';
  }

  const negative = containsAny(text, SENTIMENT_LEXICON.NEGATIVE);
  const positive = containsAny(text, SENTIMENT_LEXICON.POSITIVE);

  if (negative && !positive) {
    return 'NEGATIVE';
  }
  if (positive && !negative) {
    return 'POSITIVE';
  }
  return 'NEUTRAL';
}

function collectReasonCodes(events, workflowState) {
  const codes = [];

  if (Array.isArray(events)) {
    for (let i = 0; i < events.length; i += 1) {
      const event = events[i];
      if (!event || typeof event !== 'object') {
        continue;
      }
      const candidates = [event.reason_code, event.reasonCode, event.code, event.reason, event.escalation_reason];
      for (let j = 0; j < candidates.length; j += 1) {
        if (typeof candidates[j] === 'string' && candidates[j].length > 0) {
          codes.push(candidates[j]);
        }
      }
    }
  }

  if (workflowState && typeof workflowState === 'object') {
    const stateCandidates = [
      workflowState.escalation_reason,
      workflowState.escalationReason,
      workflowState.reason_code,
      workflowState.reasonCode,
      workflowState.status
    ];
    for (let i = 0; i < stateCandidates.length; i += 1) {
      if (typeof stateCandidates[i] === 'string' && stateCandidates[i].length > 0) {
        codes.push(stateCandidates[i]);
      }
    }
  }

  return codes;
}

function deriveUrgency(events, workflowState) {
  const reasonCodes = collectReasonCodes(events, workflowState);
  const normalizedCodes = reasonCodes.map(normalizeText);

  const urgencyLevels = ['CRITICAL', 'HIGH', 'MEDIUM'];
  for (let i = 0; i < urgencyLevels.length; i += 1) {
    const level = urgencyLevels[i];
    const table = URGENCY_ESCALATION_CODES[level];
    for (let j = 0; j < normalizedCodes.length; j += 1) {
      if (containsAny(normalizedCodes[j], table)) {
        return level;
      }
    }
  }

  const text = normalizeText(collectEventText(events));
  if (text) {
    for (let i = 0; i < urgencyLevels.length; i += 1) {
      const level = urgencyLevels[i];
      if (containsAny(text, URGENCY_LEXICON[level])) {
        return level;
      }
    }
  }

  return 'LOW';
}

function deriveRiskFlags(events, workflowState) {
  const flags = [];
  const seen = {};

  const sources = [];

  if (Array.isArray(events)) {
    for (let i = 0; i < events.length; i += 1) {
      const event = events[i];
      if (!event || typeof event !== 'object') {
        continue;
      }
      if (Array.isArray(event.findings)) {
        for (let j = 0; j < event.findings.length; j += 1) {
          sources.push(event.findings[j]);
        }
      }
      if (Array.isArray(event.risk_flags)) {
        for (let j = 0; j < event.risk_flags.length; j += 1) {
          sources.push(event.risk_flags[j]);
        }
      }
      if (typeof event.finding === 'string') {
        sources.push(event.finding);
      }
      if (typeof event.risk_flag === 'string') {
        sources.push(event.risk_flag);
      }
    }
  }

  if (workflowState && typeof workflowState === 'object') {
    if (Array.isArray(workflowState.findings)) {
      for (let i = 0; i < workflowState.findings.length; i += 1) {
        sources.push(workflowState.findings[i]);
      }
    }
    if (Array.isArray(workflowState.risk_flags)) {
      for (let i = 0; i < workflowState.risk_flags.length; i += 1) {
        sources.push(workflowState.risk_flags[i]);
      }
    }
    if (typeof workflowState.finding === 'string') {
      sources.push(workflowState.finding);
    }
    if (typeof workflowState.risk_flag === 'string') {
      sources.push(workflowState.risk_flag);
    }
  }

  const flagNames = Object.keys(RISK_FLAG_CODES);
  for (let i = 0; i < sources.length; i += 1) {
    const source = sources[i];
    let value = '';
    if (typeof source === 'string') {
      value = source;
    } else if (source && typeof source === 'object') {
      value = source.code || source.type || source.name || source.flag || '';
    }
    const normalized = normalizeText(value);
    if (!normalized) {
      continue;
    }
    for (let j = 0; j < flagNames.length; j += 1) {
      const flagName = flagNames[j];
      if (containsAny(normalized, RISK_FLAG_CODES[flagName])) {
        if (!seen[flagName]) {
          seen[flagName] = true;
          flags.push(flagName);
        }
      }
    }
  }

  return flags;
}

function deriveSignals(events, workflowState) {
  return {
    intent: deriveIntent(events, workflowState),
    sentiment: deriveSentiment(events),
    urgency: deriveUrgency(events, workflowState),
    risk_flags: deriveRiskFlags(events, workflowState)
  };
}

module.exports = {
  deriveSignals,
  deriveIntent,
  deriveSentiment,
  deriveUrgency,
  deriveRiskFlags,
  INTENT_KEYWORDS,
  URGENCY_ESCALATION_CODES,
  URGENCY_LEXICON,
  SENTIMENT_LEXICON,
  RISK_FLAG_CODES,
  WORKFLOW_INTENT_MAP
};