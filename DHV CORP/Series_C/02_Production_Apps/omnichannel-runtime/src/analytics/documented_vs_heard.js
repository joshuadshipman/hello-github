// RT/src/analytics/documented_vs_heard.js
'use strict';

const fs = require('fs');
const path = require('path');

const NOT_SCORED = 'NOT_SCORED';
const MATCH = 'MATCH';
const MISMATCH = 'MISMATCH';

/**
 * Normalize a scalar value for comparison.
 * Only performs mechanical normalization (trim, case-fold, whitespace collapse).
 * Meaning-level judgement is never performed here.
 */
function normalizeScalar(value) {
  if (value === null || value === undefined) {
    return '';
  }
  if (typeof value === 'string') {
    return value.trim().replace(/\s+/g, ' ').toLowerCase();
  }
  if (typeof value === 'number' || typeof value === 'boolean') {
    return String(value).toLowerCase();
  }
  return null;
}

/**
 * Determine whether a value requires meaning-level judgement.
 * Objects, arrays, and free-form narrative fields cannot be mechanically compared.
 */
function requiresMeaningLevelJudgement(value) {
  if (value === null || value === undefined) {
    return false;
  }
  if (typeof value === 'object') {
    return true;
  }
  return false;
}

/**
 * Compare a single field between heard and documented values.
 * Returns a row object with match status and evidence.
 */
function compareField(field, heardValue, documentedValue, evidenceEventId) {
  const heardNeedsJudgement = requiresMeaningLevelJudgement(heardValue);
  const documentedNeedsJudgement = requiresMeaningLevelJudgement(documentedValue);

  if (heardNeedsJudgement || documentedNeedsJudgement) {
    return {
      field,
      heard: heardValue,
      documented: documentedValue,
      match: NOT_SCORED,
      evidence_event_id: evidenceEventId || null,
    };
  }

  const normalizedHeard = normalizeScalar(heardValue);
  const normalizedDocumented = normalizeScalar(documentedValue);

  if (normalizedHeard === null || normalizedDocumented === null) {
    return {
      field,
      heard: heardValue,
      documented: documentedValue,
      match: NOT_SCORED,
      evidence_event_id: evidenceEventId || null,
    };
  }

  const match = normalizedHeard === normalizedDocumented ? MATCH : MISMATCH;

  return {
    field,
    heard: heardValue,
    documented: documentedValue,
    match,
    evidence_event_id: evidenceEventId || null,
  };
}

/**
 * Extract confirmed workflow fields from an intake record.
 * Confirmed workflow fields are those explicitly confirmed by the operator.
 */
function extractConfirmedWorkflowFields(intake) {
  const confirmed = {};
  if (!intake || typeof intake !== 'object') {
    return confirmed;
  }

  const workflow = intake.confirmed_workflow_fields || intake.confirmedWorkflowFields;
  if (workflow && typeof workflow === 'object') {
    for (const key of Object.keys(workflow)) {
      confirmed[key] = workflow[key];
    }
  }

  return confirmed;
}

/**
 * Extract transcript evidence event ids keyed by field name.
 */
function extractTranscriptEvidence(intake) {
  const evidence = {};
  if (!intake || typeof intake !== 'object') {
    return evidence;
  }

  const transcriptEvidence = intake.transcript_evidence || intake.transcriptEvidence;
  if (Array.isArray(transcriptEvidence)) {
    for (const entry of transcriptEvidence) {
      if (entry && typeof entry === 'object' && entry.field) {
        evidence[entry.field] = entry.event_id || entry.eventId || null;
      }
    }
  } else if (transcriptEvidence && typeof transcriptEvidence === 'object') {
    for (const key of Object.keys(transcriptEvidence)) {
      const value = transcriptEvidence[key];
      if (value && typeof value === 'object') {
        evidence[key] = value.event_id || value.eventId || null;
      } else {
        evidence[key] = value || null;
      }
    }
  }

  return evidence;
}

/**
 * Extract documented fields from the system of record action record.
 */
function extractDocumentedFields(actionRecord) {
  const documented = {};
  if (!actionRecord || typeof actionRecord !== 'object') {
    return documented;
  }

  const input = actionRecord.input;
  if (input && typeof input === 'object') {
    for (const key of Object.keys(input)) {
      documented[key] = input[key];
    }
  }

  return documented;
}

/**
 * Build the documented-vs-heard comparison report for a single completed intake.
 *
 * @param {Object} intake - completed intake record
 * @param {Object} actionRecord - system of record action record (contains .input)
 * @returns {Array<Object>} rows of {field, heard, documented, match, evidence_event_id}
 */
function buildComparisonReport(intake, actionRecord) {
  const confirmedFields = extractConfirmedWorkflowFields(intake);
  const transcriptEvidence = extractTranscriptEvidence(intake);
  const documentedFields = extractDocumentedFields(actionRecord);

  const allFields = new Set([
    ...Object.keys(confirmedFields),
    ...Object.keys(documentedFields),
  ]);

  const rows = [];
  for (const field of allFields) {
    const heardValue = Object.prototype.hasOwnProperty.call(confirmedFields, field)
      ? confirmedFields[field]
      : null;
    const documentedValue = Object.prototype.hasOwnProperty.call(documentedFields, field)
      ? documentedFields[field]
      : null;
    const evidenceEventId = Object.prototype.hasOwnProperty.call(transcriptEvidence, field)
      ? transcriptEvidence[field]
      : null;

    rows.push(compareField(field, heardValue, documentedValue, evidenceEventId));
  }

  return rows;
}

/**
 * Build comparison reports for a collection of completed intakes.
 *
 * @param {Array<Object>} intakes - completed intake records
 * @param {Object|Function} actionRecordSource - map of intake id -> action record, or resolver function
 * @returns {Object} map of intake id -> rows
 */
function buildComparisonReports(intakes, actionRecordSource) {
  const reports = {};
  if (!Array.isArray(intakes)) {
    return reports;
  }

  for (const intake of intakes) {
    if (!intake || typeof intake !== 'object') {
      continue;
    }
    const intakeId = intake.id || intake.intake_id || intake.intakeId;
    if (!intakeId) {
      continue;
    }

    let actionRecord = null;
    if (typeof actionRecordSource === 'function') {
      actionRecord = actionRecordSource(intake);
    } else if (actionRecordSource && typeof actionRecordSource === 'object') {
      actionRecord = actionRecordSource[intakeId] || null;
    }

    reports[intakeId] = buildComparisonReport(intake, actionRecord);
  }

  return reports;
}

/**
 * Load the read-only rule reference from AXI/dv_audit.mjs.
 * The rule reference is read-only and must not be mutated.
 */
function loadRuleReference(baseDir) {
  const rulePath = path.join(baseDir || process.cwd(), 'AXI', 'dv_audit.mjs');
  try {
    const content = fs.readFileSync(rulePath, 'utf8');
    return { path: rulePath, content, loaded: true };
  } catch (err) {
    return { path: rulePath, content: null, loaded: false, error: err.message };
  }
}

module.exports = {
  NOT_SCORED,
  MATCH,
  MISMATCH,
  normalizeScalar,
  requiresMeaningLevelJudgement,
  compareField,
  extractConfirmedWorkflowFields,
  extractTranscriptEvidence,
  extractDocumentedFields,
  buildComparisonReport,
  buildComparisonReports,
  loadRuleReference,
};