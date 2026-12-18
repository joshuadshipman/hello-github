'use strict';
/**
 * call_set_report_parser.js — hardened parser for Mirofish call-set holdout reports
 * (e.g. data/call_reviews/MIROFISH_HUMAN_COLLECTION_SET2_REPORT.json).
 *
 * Work order: INGEST-VOICE-CHAT-SYNC-11CA6633-2ND-CALL-SET-PARSING-01
 *
 * Defects found in the real SET2 report (2026-11-08) and handled here:
 *   1. passRatePct recorded as 0 while passedCalls == totalCallsEvaluated == 20
 *      -> header stats are recomputed from the calls array, never trusted.
 *   2. Summary read-back line "at 4:15 PMunder policy" (template concatenation
 *      dropped a space) -> detectSummaryGlitches / repairSummaryLine.
 *   3. DR-19 "Unexpanded Telephony Acronym (FNOL)" — TTS reads FNOL as a word
 *      -> expandAcronymsForSsml wraps acronyms in <sub alias> idempotently,
 *      XML-escaping the surrounding text so TTS never receives broken SSML.
 *   4. Review payloads shipped full transcripts + long defect prose to the LLM
 *      reviewer -> compactCallForReview keeps only scoring-relevant fields
 *      (token efficiency), with an estimateTokens helper for budgeting.
 *
 * Pure functions only: no network, no LLM, no spend. Never throws on bad input;
 * all problems are returned in `errors` so one malformed call cannot sink a set.
 */

const ACRONYM_ALIASES = Object.freeze({
  FNOL: 'First Notice of Loss',
  ACV: 'Actual Cash Value',
  TPA: 'Third Party Administrator',
  SIU: 'Special Investigations Unit',
  VIN: 'Vehicle Identification Number',
  ACORD: 'Accord',
});

function stripBom(text) {
  return typeof text === 'string' && text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
}

/** Rough, deterministic token estimate (~4 chars/token, the usual BPE heuristic). */
function estimateTokens(value) {
  if (value == null) return 0;
  const s = typeof value === 'string' ? value : JSON.stringify(value);
  return Math.ceil(s.length / 4);
}

function escapeXml(s) {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&apos;');
}

/**
 * Convert plain bot text into SSML-safe text with acronyms expanded via <sub alias>.
 * Idempotent: running it on its own output returns the same string.
 */
function expandAcronymsForSsml(text, aliases = ACRONYM_ALIASES) {
  if (typeof text !== 'string' || text.length === 0) return '';
  const keys = Object.keys(aliases).sort((a, b) => b.length - a.length);
  if (keys.length === 0) return escapeXml(text);
  // Split around any existing <sub ...>...</sub> so already-expanded spans are left intact.
  const parts = text.split(/(<sub\s+alias="[^"]*">[^<]*<\/sub>)/g);
  const re = new RegExp('\\b(' + keys.join('|') + ')\\b', 'g');
  return parts.map((part, i) => {
    if (i % 2 === 1) return part; // existing sub tag
    // Unescape first so already-escaped input is not double-escaped (idempotency).
    const plain = part.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"')
      .replace(/&apos;/g, "'").replace(/&amp;/g, '&');
    return escapeXml(plain).replace(re, (m) => '<sub alias="' + escapeXml(aliases[m]) + '">' + m + '</sub>');
  }).join('');
}

const TIME_GLUE_RE = /\b(\d{1,2}:\d{2}\s?[AP]M)([a-z])/g;
const DOUBLE_SPACE_RE = / {2,}/g;

function detectSummaryGlitches(line) {
  const glitches = [];
  if (typeof line !== 'string') return ['summary line missing'];
  let m;
  TIME_GLUE_RE.lastIndex = 0;
  while ((m = TIME_GLUE_RE.exec(line)) !== null) glitches.push('time-word concatenation: "' + m[0] + '"');
  if (DOUBLE_SPACE_RE.test(line)) glitches.push('double space');
  DOUBLE_SPACE_RE.lastIndex = 0;
  return glitches;
}

function repairSummaryLine(line) {
  if (typeof line !== 'string') return '';
  return line.replace(TIME_GLUE_RE, '$1 $2').replace(DOUBLE_SPACE_RE, ' ');
}

/** Minimal payload for an LLM call reviewer: drops transcript and defect prose. */
function compactCallForReview(call) {
  if (!call || typeof call !== 'object') return null;
  return {
    sid: call.callSid,
    persona: call.persona,
    lang: call.language,
    turns: call.turnsCount,
    mf: call.mirofishScore,
    cr: call.callReviewScore,
    defects: Array.isArray(call.defectList) ? call.defectList.map((d) => d && d.defect_id).filter(Boolean) : [],
    slots: call.extractedSlots || {},
    summaryOk: !!(call.summaryVerification && call.summaryVerification.passed),
  };
}

function round1(n) { return Math.round(n * 10) / 10; }

/**
 * Parse a call-set report from a JSON string or an already-parsed object.
 * Returns { ok, errors, warnings, stats, calls } and never throws.
 */
function parseCallSetReport(input) {
  const errors = [];
  const warnings = [];
  let report = input;
  let rawLength = null;
  if (typeof input === 'string' || Buffer.isBuffer(input)) {
    try {
      const raw = stripBom(String(input));
      rawLength = raw.length;
      report = JSON.parse(raw);
    } catch (e) {
      return { ok: false, errors: ['invalid JSON: ' + e.message], warnings, stats: null, calls: [] };
    }
  }
  if (!report || typeof report !== 'object' || Array.isArray(report)) {
    return { ok: false, errors: ['report must be a JSON object'], warnings, stats: null, calls: [] };
  }
  if (!Array.isArray(report.calls)) {
    return { ok: false, errors: ['report.calls must be an array'], warnings, stats: null, calls: [] };
  }

  const seen = new Set();
  const calls = [];
  let passed = 0;
  let defects = 0;
  let mfSum = 0;
  let crSum = 0;
  let scored = 0;
  let fullTokens = 0;
  let compactTokens = 0;

  report.calls.forEach((call, idx) => {
    if (!call || typeof call !== 'object') { errors.push('calls[' + idx + '] is not an object'); return; }
    const sid = typeof call.callSid === 'string' ? call.callSid.trim() : '';
    if (!sid) { errors.push('calls[' + idx + '] missing callSid'); return; }
    if (seen.has(sid)) { errors.push('duplicate callSid (slot corruption): ' + sid); return; }
    seen.add(sid);

    const sv = call.summaryVerification && typeof call.summaryVerification === 'object' ? call.summaryVerification : null;
    const svErrors = sv && Array.isArray(sv.errors) ? sv.errors : null;
    const summaryPassed = !!(sv && sv.passed === true && svErrors && svErrors.length === 0);
    if (!sv) errors.push(sid + ': missing summaryVerification');
    else if (!svErrors) errors.push(sid + ': summaryVerification.errors must be an array');
    if (summaryPassed) passed++;

    const line = sv ? sv.summaryReportLine : undefined;
    const glitches = typeof line === 'string' ? detectSummaryGlitches(line) : [];
    glitches.forEach((g) => warnings.push(sid + ': ' + g));

    const defectList = Array.isArray(call.defectList) ? call.defectList : [];
    const declared = Number(call.defectsTotal);
    if (Number.isFinite(declared) && declared !== defectList.length) {
      warnings.push(sid + ': defectsTotal ' + declared + ' != defectList.length ' + defectList.length);
    }
    defects += defectList.length;

    if (Number.isFinite(call.mirofishScore) && Number.isFinite(call.callReviewScore)) {
      mfSum += call.mirofishScore; crSum += call.callReviewScore; scored++;
    }

    const compact = compactCallForReview(call);
    // Only re-serialize full calls when we were handed an object; for raw JSON input the
    // full-payload size is taken from the raw text once (avoids an O(n) second stringify).
    if (rawLength == null) fullTokens += estimateTokens(call);
    compactTokens += estimateTokens(compact);

    calls.push({
      callSid: sid,
      summaryPassed,
      summaryGlitches: glitches,
      repairedSummaryLine: glitches.length ? repairSummaryLine(line) : line,
      defectIds: compact.defects,
      ttsNeedsAcronymExpansion: defectList.some((d) => d && d.defect_id === 'DR-19'),
      compact,
    });
  });

  if (rawLength != null) fullTokens = Math.ceil(rawLength / 4);
  const total = calls.length;
  const stats = {
    set: typeof report.set === 'string' ? report.set : null,
    totalCalls: total,
    passedCalls: passed,
    failedCalls: total - passed,
    passRatePct: total ? round1((passed / total) * 100) : 0,
    averageMirofishScore: scored ? round1(mfSum / scored) : null,
    averageCallReviewScore: scored ? round1(crSum / scored) : null,
    totalDefects: defects,
    reviewTokensFull: fullTokens,
    reviewTokensCompact: compactTokens,
    tokenReductionPct: fullTokens ? round1((1 - compactTokens / fullTokens) * 100) : 0,
  };

  // Cross-check declared header stats against recomputed truth.
  if (Number.isFinite(report.totalCallsEvaluated) && report.totalCallsEvaluated !== report.calls.length) {
    warnings.push('header totalCallsEvaluated ' + report.totalCallsEvaluated + ' != calls.length ' + report.calls.length);
  }
  if (Number.isFinite(report.passRatePct) && Math.abs(report.passRatePct - stats.passRatePct) > 0.1) {
    warnings.push('header passRatePct ' + report.passRatePct + ' != recomputed ' + stats.passRatePct);
  }

  return { ok: errors.length === 0, errors, warnings, stats, calls };
}

module.exports = {
  ACRONYM_ALIASES,
  parseCallSetReport,
  expandAcronymsForSsml,
  detectSummaryGlitches,
  repairSummaryLine,
  compactCallForReview,
  estimateTokens,
};
