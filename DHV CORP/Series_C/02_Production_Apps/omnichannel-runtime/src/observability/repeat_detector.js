'use strict';

const DEFAULT_SIMILARITY_THRESHOLD = 0.8;
const DEFAULT_WINDOW_TURNS = 6;

function normalizeText(text) {
  if (typeof text !== 'string') {
    return '';
  }
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function tokenize(text) {
  const normalized = normalizeText(text);
  if (normalized.length === 0) {
    return [];
  }
  return normalized.split(' ').filter((token) => token.length > 0);
}

function jaccardSimilarity(tokensA, tokensB) {
  if (!Array.isArray(tokensA) || !Array.isArray(tokensB)) {
    return 0;
  }
  if (tokensA.length === 0 && tokensB.length === 0) {
    return 1;
  }
  if (tokensA.length === 0 || tokensB.length === 0) {
    return 0;
  }
  const setA = new Set(tokensA);
  const setB = new Set(tokensB);
  let intersection = 0;
  for (const token of setA) {
    if (setB.has(token)) {
      intersection += 1;
    }
  }
  const union = setA.size + setB.size - intersection;
  if (union === 0) {
    return 0;
  }
  return intersection / union;
}

function isAgentMessage(message) {
  if (!message || typeof message !== 'object') {
    return false;
  }
  const role = message.role || message.sender || message.author || message.type;
  if (typeof role !== 'string') {
    return false;
  }
  const normalizedRole = role.toLowerCase();
  return normalizedRole === 'agent' || normalizedRole === 'assistant' || normalizedRole === 'ai';
}

function extractText(message) {
  if (!message || typeof message !== 'object') {
    return '';
  }
  if (typeof message.text === 'string') {
    return message.text;
  }
  if (typeof message.content === 'string') {
    return message.content;
  }
  if (Array.isArray(message.content)) {
    return message.content
      .map((part) => {
        if (typeof part === 'string') {
          return part;
        }
        if (part && typeof part === 'object' && typeof part.text === 'string') {
          return part.text;
        }
        return '';
      })
      .join(' ');
  }
  if (typeof message.message === 'string') {
    return message.message;
  }
  return '';
}

function resolveSimilarityThreshold(rawThreshold) {
  if (typeof rawThreshold !== 'number' || Number.isNaN(rawThreshold)) {
    return DEFAULT_SIMILARITY_THRESHOLD;
  }
  if (rawThreshold < 0) {
    return 0;
  }
  if (rawThreshold > 1) {
    return 1;
  }
  return rawThreshold;
}

function resolveWindowTurns(rawWindowTurns) {
  if (
    typeof rawWindowTurns !== 'number' ||
    Number.isNaN(rawWindowTurns) ||
    rawWindowTurns <= 0
  ) {
    return DEFAULT_WINDOW_TURNS;
  }
  return rawWindowTurns;
}

function detectRepeatedQuestions(messages, options) {
  const opts = options || {};
  const similarityThreshold = resolveSimilarityThreshold(opts.similarityThreshold);
  const windowTurns = resolveWindowTurns(opts.windowTurns);

  const result = {
    repeatedQuestionTotal: 0,
    repeatedQuestions: [],
  };

  if (!Array.isArray(messages) || messages.length === 0) {
    return result;
  }

  const agentMessages = [];
  for (let i = 0; i < messages.length; i += 1) {
    const message = messages[i];
    if (!isAgentMessage(message)) {
      continue;
    }
    const text = extractText(message);
    const tokens = tokenize(text);
    if (tokens.length === 0) {
      continue;
    }
    agentMessages.push({
      index: i,
      text,
      tokens,
    });
  }

  if (agentMessages.length < 2) {
    return result;
  }

  const repeatedIndexes = new Set();

  for (let i = 0; i < agentMessages.length; i += 1) {
    const current = agentMessages[i];
    for (let j = i + 1; j < agentMessages.length; j += 1) {
      const candidate = agentMessages[j];
      const turnDistance = j - i;
      if (turnDistance > windowTurns) {
        break;
      }
      const similarity = jaccardSimilarity(current.tokens, candidate.tokens);
      if (similarity >= similarityThreshold) {
        repeatedIndexes.add(i);
        repeatedIndexes.add(j);
        result.repeatedQuestions.push({
          firstIndex: current.index,
          secondIndex: candidate.index,
          similarity,
          firstText: current.text,
          secondText: candidate.text,
        });
      }
    }
  }

  result.repeatedQuestionTotal = repeatedIndexes.size;
  return result;
}

function createRepeatDetector(options) {
  const opts = options || {};
  return {
    detect(messages) {
      return detectRepeatedQuestions(messages, opts);
    },
    observe(messages, metrics) {
      const detection = detectRepeatedQuestions(messages, opts);
      if (metrics && typeof metrics.increment === 'function') {
        metrics.increment('repeated_question_total', detection.repeatedQuestionTotal, {
          workflow: opts.workflow || 'unknown',
        });
      }
      return detection;
    },
  };
}

module.exports = {
  DEFAULT_SIMILARITY_THRESHOLD,
  DEFAULT_WINDOW_TURNS,
  normalizeText,
  tokenize,
  jaccardSimilarity,
  isAgentMessage,
  extractText,
  detectRepeatedQuestions,
  createRepeatDetector,
};
