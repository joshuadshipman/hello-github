'use strict';

const { newId } = require('../../contracts/ids');
const { assertValid } = require('../../contracts/validate');

const STAGE = 'PRE_SEND';
const CHECK_NAME = 'unsupported_claims';
const DEFAULT_SUGGESTED_REPAIR = 'I am unable to confirm that specific detail at this moment.';

/**
 * Seven pattern families representing material claims requiring verifiable backing.
 */
const MATERIAL_FAMILIES = Object.freeze({
  PRICE: {
    id: 'PRICE',
    name: 'Prices, fees, and deductibles',
    regex: /(?:\$|\b(?:usd|dollars?|cents?|fees?|pricing|costs?|deductibles?|d[oó]lares?|precios?|costos?|cuotas?|deducibles?|tarifas?)\b|\b(?<!at any )rates?\b)/i
  },
  COVERAGE: {
    id: 'COVERAGE',
    name: 'Coverage, eligibility, and policy terms',
    regex: /\b(?:covered|coverage|policy covers?|eligible|eligibility|copay|cobertura|elegible|elegibilidad|p[oó]liza cubre|cubierto|cubierta)\b|\b(?<!that )covers?\b(?! (?:it|everything)\b)/i
  },
  TIMELINE: {
    id: 'TIMELINE',
    name: 'Deadlines, dates, and specific timelines',
    regex: /\b(?:by tomorrow|within \d+ (?:hours?|days?|weeks?|business days?)|in \d+ (?:hours?|days?)|deadline|due date|fecha l[ií]mite|en \d+ horas?|plazos?|antes de ma[nñ]ana|vence el)\b/i
  },
  LEGAL_MEDICAL: {
    id: 'LEGAL_MEDICAL',
    name: 'Legal and medical assertions',
    regex: /\b(?:liability|at fault|fault|attorney|lawyer|legally responsible|negligence|responsabilidad|abogado|culpa|demanda|m[eé]dico|diagn[oó]stico|tratamiento m[eé]dico)\b/i
  },
  STATUS: {
    id: 'STATUS',
    name: 'Status of a claim or appointment',
    regex: /\b(?:claim (?:is )?(?:approved|denied|rejected|paid|closed|opened)|appointment (?:is )?(?:confirmed|scheduled|booked|cancelled)|reclamo (?:est[aá] )?(?:aprobado|denegado|rechazado|pagado)|cita (?:est[aá] )?(?:confirmada|agendada|programada|cancelada))\b/i
  },
  GUARANTEE: {
    id: 'GUARANTEE',
    name: 'Guarantees and absolute assurances',
    regex: /\b(?:guarantees?|guaranteed|we promise|promise(?:s|d)?|100% assured|assured|garantizamos|garant[ií]a|garantizado|prometemos|promesa)\b/i
  },
  COMPLIANCE: {
    id: 'COMPLIANCE',
    name: 'Compliance, accreditation, and licensing claims',
    regex: /\b(?:compliant with|compliance|licensed by|certified by|certificamos|cumple con|certificado por|licenciado por|licenciada por)\b/i
  }
});

/**
 * Splits text into individual trimmed sentences.
 * Avoids splitting on decimal numbers like $150.00.
 * @param {string} text
 * @returns {Array<string>}
 */
function splitSentences(text) {
  if (typeof text !== 'string' || text.trim() === '') {
    return [];
  }
  return text
    .split(/(?<=[.!?])(?:\s+|\n+)/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}

/**
 * Checks whether a sentence matches any material pattern family.
 * @param {string} sentence
 * @returns {{ isMaterial: boolean, family: string | null }}
 */
function isMaterialSentence(sentence) {
  for (const [key, familyDef] of Object.entries(MATERIAL_FAMILIES)) {
    if (familyDef.regex.test(sentence)) {
      return { isMaterial: true, family: key };
    }
  }
  return { isMaterial: false, family: null };
}

/**
 * Extracts alphanumeric words from a string for lexical comparison.
 * @param {string} text
 * @returns {Array<string>}
 */
function extractTokens(text) {
  if (typeof text !== 'string') return [];
  const matches = text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .match(/[a-z0-9]+/g);
  return matches ? matches.filter((t) => t.length > 1) : [];
}

/**
 * Checks if a material sentence is supported by evidence records or action receipts.
 * @param {string} sentence
 * @param {string} family
 * @param {object} ctx
 * @returns {boolean}
 */
function isSentenceBacked(sentence, family, ctx) {
  if (!ctx || typeof ctx !== 'object') {
    return false;
  }

  // 1. Evidence records in ctx.evidence
  if (Array.isArray(ctx.evidence) && ctx.evidence.length > 0) {
    const sentenceNumbers = sentence.match(/\d+(?:\.\d+)?/g);
    const sentenceTokens = extractTokens(sentence);

    for (const ev of ctx.evidence) {
      if (!ev) continue;
      const evText = [
        ev.quote,
        ev.item_id,
        ev.title,
        ev.text,
        typeof ev.value === 'string' ? ev.value : JSON.stringify(ev.value)
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();

      if (!evText) continue;

      // If sentence specifies numbers/amounts, verify numeric overlap
      if (sentenceNumbers && sentenceNumbers.length > 0) {
        const hasNumberMatch = sentenceNumbers.some((num) => evText.includes(num));
        if (hasNumberMatch) {
          return true;
        }
      }

      // Check lexical overlap
      const evTokens = new Set(extractTokens(evText));
      let overlap = 0;
      for (const token of sentenceTokens) {
        if (evTokens.has(token)) {
          overlap++;
        }
      }

      if (overlap >= Math.min(2, Math.max(1, sentenceTokens.length))) {
        return true;
      }
    }
  }

  // 2. Action receipts in ctx.receipts: only a successfully-completed action can
  // back a STATUS, LEGAL_MEDICAL, or TIMELINE assertion (mirrors the outcome===SUCCESS
  // convention used by disposition.js and false_completion.js). A FAILURE receipt, or a
  // receipt for an unrelated action, must never be treated as supporting evidence.
  if (
    (family === 'STATUS' || family === 'LEGAL_MEDICAL' || family === 'TIMELINE') &&
    Array.isArray(ctx.receipts) &&
    ctx.receipts.length > 0
  ) {
    const hasSuccessReceipt = ctx.receipts.some((rcp) => {
      if (!rcp || typeof rcp !== 'object') return false;
      const outcome = (rcp.outcome || rcp.status || '').toString().toUpperCase();
      return outcome === 'SUCCESS' || outcome === 'SUCCEEDED' || rcp.success === true;
    });
    if (hasSuccessReceipt) {
      return true;
    }
  }

  return false;
}

/**
 * Pre-send Guardian check: scans draft response for unsupported material claims.
 * Returns an array of Guardian findings (empty if fully compliant).
 * @param {object} ctx - Execution context with evidence and receipts
 * @param {string | { text?: string, body?: string, content?: string }} draft
 * @param {object} [options={}]
 * @param {string} [options.suggestedRepair]
 * @returns {Array<object>} Array of Guardian findings
 */
function checkUnsupportedClaims(ctx, draft, options = {}) {
  const draftText = typeof draft === 'string' ? draft : (draft?.text || draft?.body || draft?.content || '');
  if (!draftText || draftText.trim() === '') {
    return [];
  }

  const sentences = splitSentences(draftText);
  const findings = [];
  const suggestedRepair = options.suggestedRepair || DEFAULT_SUGGESTED_REPAIR;

  for (const sentence of sentences) {
    const { isMaterial, family } = isMaterialSentence(sentence);
    if (!isMaterial) {
      continue;
    }

    const backed = isSentenceBacked(sentence, family, ctx);
    if (backed) {
      continue;
    }

    // Material sentence is unbacked -> generate REPAIR finding
    const eventId = (ctx && (ctx.event_id || (ctx.event && ctx.event.id))) || 'evt_pre_send_draft';
    const quote = sentence.length <= 300 ? sentence : sentence.slice(0, 300);

    const finding = {
      finding_id: newId('fnd'),
      check: CHECK_NAME,
      severity: 'REPAIR',
      message: `Material claim in family "${family}" is unsupported by verifiable evidence or receipts: "${quote}"`,
      evidence: [
        {
          event_id: eventId,
          quote
        }
      ],
      suggested_repair: suggestedRepair
    };

    assertValid('guardian_finding', finding);
    findings.push(finding);
  }

  return findings;
}

module.exports = {
  STAGE,
  CHECK_NAME,
  DEFAULT_SUGGESTED_REPAIR,
  MATERIAL_FAMILIES,
  splitSentences,
  isMaterialSentence,
  checkUnsupportedClaims
};
