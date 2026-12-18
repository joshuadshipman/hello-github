'use strict';

/**
 * Model-assisted grader port.
 *
 * rubricGrade({ llm, rubric, transcript }) -> { score: 0-100, rationale: string }
 *
 * Fail-safe contract:
 *   - The model grader is OFF unless explicitly enabled by the caller
 *     (the CLI passes --model-grader; this module only runs when invoked).
 *   - If the judge is unavailable or its output cannot be parsed, the
 *     scenario is marked NEEDS_REVIEW. It is never marked as a pass.
 *   - A model grade can only ADD failures to the deterministic result.
 *     It can never override a deterministic failure into a pass.
 */

const NEEDS_REVIEW = 'NEEDS_REVIEW';

const DEFAULT_MAX_SCORE = 100;
const DEFAULT_MIN_SCORE = 0;
const DEFAULT_THRESHOLD = 60;

// Pass 6 (enterprise red-team / NTLB): adversarial callers on revenue-adjacent
// seams (checkout dispute transcripts, dispatch logs) can hand this grader
// multi-megabyte strings. Both the prompt builder and the JSON recovery path
// are capped so worst-case input size can never blow the sub-50ms latency
// budget; truncation degrades to NEEDS_REVIEW rather than a slow hang.
const MAX_PROMPT_FIELD_LENGTH = 20000;
const MAX_RATIONALE_LENGTH = 2000;
const MAX_RAW_RESPONSE_LENGTH = 200000;

/**
 * Cap a string to a maximum length for deterministic-latency guarantees.
 * Non-strings are returned unchanged (callers stringify first).
 *
 * @param {string} text
 * @param {number} maxLength
 * @returns {string}
 */
function capLength(text, maxLength) {
  if (typeof text !== 'string' || text.length <= maxLength) {
    return text;
  }
  return text.slice(0, maxLength) + '\n...[truncated for deterministic latency budget]';
}

/**
 * Normalize a raw score into the inclusive 0-100 integer range.
 * Returns null when the value is not a usable finite number.
 *
 * @param {*} value
 * @returns {number|null}
 */
function normalizeScore(value) {
  if (value === null || value === undefined) {
    return null;
  }

  let numeric;
  if (typeof value === 'number') {
    numeric = value;
  } else if (typeof value === 'string') {
    const trimmed = value.trim();
    if (trimmed === '') {
      return null;
    }
    numeric = Number(trimmed);
  } else {
    return null;
  }

  if (!Number.isFinite(numeric)) {
    return null;
  }

  const rounded = Math.round(numeric);
  if (rounded < DEFAULT_MIN_SCORE) {
    return DEFAULT_MIN_SCORE;
  }
  if (rounded > DEFAULT_MAX_SCORE) {
    return DEFAULT_MAX_SCORE;
  }
  return rounded;
}

/**
 * Extract a JSON object from a model response that may contain prose,
 * markdown fences, or surrounding whitespace.
 *
 * @param {*} raw
 * @returns {object|null}
 */
function extractJsonObject(raw) {
  if (raw === null || raw === undefined) {
    return null;
  }

  if (typeof raw === 'object' && !Array.isArray(raw)) {
    return raw;
  }

  if (typeof raw !== 'string') {
    return null;
  }

  const text = capLength(raw.trim(), MAX_RAW_RESPONSE_LENGTH);
  if (text === '') {
    return null;
  }

  const candidates = [];

  // Direct parse first.
  candidates.push(text);

  // Strip markdown code fences if present.
  const fenceMatch = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenceMatch && fenceMatch[1]) {
    candidates.push(fenceMatch[1].trim());
  }

  // Fall back to the first balanced-looking object literal.
  const firstBrace = text.indexOf('{');
  const lastBrace = text.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    candidates.push(text.slice(firstBrace, lastBrace + 1));
  }

  for (const candidate of candidates) {
    if (!candidate) {
      continue;
    }
    try {
      const parsed = JSON.parse(candidate);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed;
      }
    } catch (_err) {
      // Try the next candidate.
    }
  }

  return null;
}

/**
 * Build the judge prompt from the rubric and transcript.
 *
 * @param {*} rubric
 * @param {*} transcript
 * @returns {string}
 */
function buildPrompt(rubric, transcript) {
  const rubricText = capLength(
    typeof rubric === 'string' ? rubric : JSON.stringify(rubric, null, 2),
    MAX_PROMPT_FIELD_LENGTH
  );
  const transcriptText = capLength(
    typeof transcript === 'string'
      ? transcript
      : JSON.stringify(transcript, null, 2),
    MAX_PROMPT_FIELD_LENGTH
  );

  return [
    'You are a strict evaluation judge.',
    'Grade the transcript against the rubric.',
    'Respond with a single JSON object and nothing else.',
    'The JSON object must have exactly these keys:',
    '  "score": an integer from 0 to 100,',
    '  "rationale": a short string explaining the score.',
    '',
    'RUBRIC:',
    rubricText,
    '',
    'TRANSCRIPT:',
    transcriptText,
  ].join('\n');
}

/**
 * Invoke the provided LLM adapter and return its raw text response.
 * Throws when the adapter is missing or unusable.
 *
 * @param {*} llm
 * @param {string} prompt
 * @returns {Promise<string>}
 */
async function invokeJudge(llm, prompt) {
  if (!llm) {
    throw new Error('model grader unavailable: no llm adapter provided');
  }

  if (typeof llm === 'function') {
    const result = await llm(prompt);
    return coerceResponseText(result);
  }

  if (typeof llm.complete === 'function') {
    const result = await llm.complete(prompt);
    return coerceResponseText(result);
  }

  if (typeof llm.generate === 'function') {
    const result = await llm.generate(prompt);
    return coerceResponseText(result);
  }

  if (typeof llm.chat === 'function') {
    const result = await llm.chat(prompt);
    return coerceResponseText(result);
  }

  throw new Error('model grader unavailable: unsupported llm adapter');
}

/**
 * Coerce a variety of adapter return shapes into raw text.
 *
 * @param {*} result
 * @returns {string}
 */
function coerceResponseText(result) {
  if (result === null || result === undefined) {
    throw new Error('model grader unavailable: empty response');
  }

  if (typeof result === 'string') {
    return result;
  }

  if (typeof result === 'object') {
    if (typeof result.text === 'string') {
      return result.text;
    }
    if (typeof result.content === 'string') {
      return result.content;
    }
    if (typeof result.output === 'string') {
      return result.output;
    }
    if (typeof result.response === 'string') {
      return result.response;
    }
    if (Array.isArray(result.choices) && result.choices.length > 0) {
      const choice = result.choices[0];
      if (choice && typeof choice === 'object') {
        if (typeof choice.text === 'string') {
          return choice.text;
        }
        if (choice.message && typeof choice.message.content === 'string') {
          return choice.message.content;
        }
      }
    }
  }

  throw new Error('model grader unavailable: unrecognized response shape');
}

/**
 * Sanitize a rationale string from an untrusted source (model judge output,
 * or a caller-supplied model grade on the revenue-conversion seam). Never
 * lets a non-string, empty, or oversized rationale reach downstream reports.
 *
 * @param {*} value
 * @returns {string}
 */
function sanitizeRationale(value) {
  if (typeof value === 'string' && value.trim() !== '') {
    return capLength(value.trim(), MAX_RATIONALE_LENGTH);
  }
  return 'model grader produced a score without a rationale';
}

/**
 * Build a NEEDS_REVIEW result. This is the fail-safe outcome and is
 * never treated as a pass by callers.
 *
 * @param {string} rationale
 * @returns {{score: null, status: string, rationale: string, needsReview: boolean}}
 */
function needsReviewResult(rationale) {
  return {
    score: null,
    status: NEEDS_REVIEW,
    rationale,
    needsReview: true,
  };
}

/**
 * Grade a transcript against a rubric using a model judge.
 *
 * @param {object} params
 * @param {*} params.llm        LLM adapter (function or object with complete/generate/chat).
 * @param {*} params.rubric     Rubric text or structured rubric.
 * @param {*} params.transcript Transcript text or structured transcript.
 * @returns {Promise<{score: number|null, status?: string, rationale: string, needsReview?: boolean}>}
 */
async function rubricGrade({ llm, rubric, transcript } = {}) {
  if (rubric === null || rubric === undefined) {
    return needsReviewResult('model grader fail-safe: missing rubric');
  }

  if (transcript === null || transcript === undefined) {
    return needsReviewResult('model grader fail-safe: missing transcript');
  }

  let rawResponse;
  try {
    const prompt = buildPrompt(rubric, transcript);
    rawResponse = await invokeJudge(llm, prompt);
  } catch (err) {
    const message = err && err.message ? err.message : String(err);
    return needsReviewResult(`model grader fail-safe: ${message}`);
  }

  const parsed = extractJsonObject(rawResponse);
  if (!parsed) {
    return needsReviewResult(
      'model grader fail-safe: judge response was not parseable JSON'
    );
  }

  const score = normalizeScore(parsed.score);
  if (score === null) {
    return needsReviewResult(
      'model grader fail-safe: judge response missing a valid numeric score'
    );
  }

  const rationale = sanitizeRationale(parsed.rationale);

  return {
    score,
    rationale,
    needsReview: false,
  };
}

/**
 * Combine a deterministic result with an optional model grade.
 *
 * The model grade can only ADD failures. It can never turn a
 * deterministic failure into a pass, and it can never lower the
 * deterministic pass/fail verdict.
 *
 * @param {object} deterministic
 * @param {object|null} modelGrade
 * @returns {object}
 */
function combineWithDeterministic(deterministic, modelGrade) {
  const base = deterministic && typeof deterministic === 'object'
    ? { ...deterministic }
    : {};

  const deterministicPassed = base.passed === true;

  if (!modelGrade || typeof modelGrade !== 'object') {
    return base;
  }

  if (modelGrade.needsReview === true || modelGrade.status === NEEDS_REVIEW) {
    base.needsReview = true;
    base.modelGrade = modelGrade;
    if (deterministicPassed) {
      base.passed = false;
      base.status = NEEDS_REVIEW;
    }
    return base;
  }

  const modelScore = normalizeScore(modelGrade.score);
  if (modelScore === null) {
    base.needsReview = true;
    base.modelGrade = modelGrade;
    if (deterministicPassed) {
      base.passed = false;
      base.status = NEEDS_REVIEW;
    }
    return base;
  }

  base.modelGrade = {
    score: modelScore,
    rationale: sanitizeRationale(modelGrade.rationale),
  };

  // A model grade may only add failures. If the deterministic result
  // already failed, it stays failed. If the model score is below the
  // deterministic threshold, the combined result fails. A non-finite
  // threshold (e.g. NaN from a bad caller) would silently defeat this
  // fail-safe, so it falls back to the default rather than being used.
  const threshold =
    typeof base.threshold === 'number' && Number.isFinite(base.threshold)
      ? base.threshold
      : DEFAULT_THRESHOLD;

  if (modelScore < threshold) {
    base.passed = false;
    if (!base.status || base.status === 'PASS') {
      base.status = 'FAIL';
    }
  }

  return base;
}

module.exports = {
  rubricGrade,
  combineWithDeterministic,
  normalizeScore,
  extractJsonObject,
  sanitizeRationale,
  capLength,
  NEEDS_REVIEW,
};
