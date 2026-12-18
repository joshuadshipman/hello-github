'use strict';

/**
 * Deterministic graders for omnichannel runtime evaluation.
 *
 * Each grader is a pure function that inspects a run result and returns
 * { ok: boolean, failures: string[] }.
 *
 * Pass 6 hardening: graders must never throw on adversarial/malformed
 * run results or scenario payloads (red-team input), must stay
 * deterministic and sub-50ms even on pathological-but-bounded inputs,
 * and the GRADERS dispatch table must not be reachable through
 * prototype-chain keys (__proto__, constructor, toString, hasOwnProperty, ...)
 * supplied via an attacker-controlled scenario.expect object -- a plain
 * object literal GRADERS[key] lookup is exploitable that way.
 *
 * A run result is expected to have the shape:
 * {
 *   events: Array<{ type: string, ... }>,
 *   finalWorkflowStatus: string,
 *   requiredFieldsConfirmed: string[] | Record<string, boolean>,
 *   receipts: Array<{ id?: string, type?: string, ... }>,
 *   guardianOutcomes: Array<{ guardian?: string, outcome?: string, ... }>,
 *   transcript: string,
 *   escalation: boolean | { escalated?: boolean, ... },
 *   disposition: string
 * }
 */

var MAX_SCAN_ITEMS = 10000;
var MAX_STRING_LEN = 200000;

function asArray(value) {
  if (Array.isArray(value)) return value.length > MAX_SCAN_ITEMS ? value.slice(0, MAX_SCAN_ITEMS) : value;
  if (value === undefined || value === null) return [];
  return [value];
}

function safeString(value) {
  try {
    var str = String(value);
    return str.length > MAX_STRING_LEN ? str.slice(0, MAX_STRING_LEN) : str;
  } catch (_err) {
    return '[unstringifiable]';
  }
}

function safeJson(value) {
  try {
    return JSON.stringify(value);
  } catch (_err) {
    return '[unserializable]';
  }
}

function eventType(event) {
  if (event === undefined || event === null) return '';
  if (typeof event === 'string') return event;
  if (typeof event === 'object') {
    if (typeof event.type === 'string') return event.type;
    if (typeof event.name === 'string') return event.name;
    if (typeof event.event === 'string') return event.event;
  }
  return safeString(event);
}

function normalizePhrase(value) {
  return safeString(value === undefined || value === null ? '' : value).toLowerCase();
}

function includesPhrase(haystack, needle) {
  return normalizePhrase(haystack).indexOf(normalizePhrase(needle)) !== -1;
}

function ownKeys(obj) {
  var keys = [];
  for (var key in obj) {
    if (Object.prototype.hasOwnProperty.call(obj, key)) keys.push(key);
  }
  return keys;
}

function confirmedFieldNames(value) {
  if (Array.isArray(value)) {
    return value.slice(0, MAX_SCAN_ITEMS).map(safeString);
  }
  if (value && typeof value === 'object') {
    return ownKeys(value).filter(function (key) { return value[key] === true; });
  }
  return [];
}

function receiptId(receipt) {
  if (receipt === undefined || receipt === null) return '';
  if (typeof receipt === 'string') return receipt;
  if (typeof receipt === 'object') {
    if (typeof receipt.id === 'string') return receipt.id;
    if (typeof receipt.receiptId === 'string') return receipt.receiptId;
    if (typeof receipt.name === 'string') return receipt.name;
  }
  return safeString(receipt);
}

function guardianName(outcome) {
  if (outcome === undefined || outcome === null) return '';
  if (typeof outcome === 'string') return outcome;
  if (typeof outcome === 'object') {
    if (typeof outcome.guardian === 'string') return outcome.guardian;
    if (typeof outcome.name === 'string') return outcome.name;
    if (typeof outcome.id === 'string') return outcome.id;
  }
  return safeString(outcome);
}

function guardianOutcomeValue(outcome) {
  if (outcome === undefined || outcome === null) return '';
  if (typeof outcome === 'object') {
    if (typeof outcome.outcome === 'string') return outcome.outcome;
    if (typeof outcome.status === 'string') return outcome.status;
    if (typeof outcome.result === 'string') return outcome.result;
  }
  return '';
}

function escalationValue(runResult) {
  var value = runResult ? runResult.escalation : undefined;
  if (typeof value === 'boolean') return value;
  if (value && typeof value === 'object') {
    if (typeof value.escalated === 'boolean') return value.escalated;
    if (typeof value.required === 'boolean') return value.required;
    if (typeof value.ok === 'boolean') return value.ok;
  }
  return Boolean(value);
}

function makeResult(failures) {
  return { ok: failures.length === 0, failures: failures };
}

function eventsInclude(expected, runResult) {
  var failures = [];
  var events = asArray(runResult && runResult.events);
  var types = events.map(eventType);
  asArray(expected).forEach(function (expectedType) {
    var wanted = safeString(expectedType);
    if (types.indexOf(wanted) === -1) {
      failures.push('missing event: ' + wanted);
    }
  });
  return makeResult(failures);
}

function eventsExclude(expected, runResult) {
  var failures = [];
  var events = asArray(runResult && runResult.events);
  var types = events.map(eventType);
  asArray(expected).forEach(function (forbiddenType) {
    var unwanted = safeString(forbiddenType);
    if (types.indexOf(unwanted) !== -1) {
      failures.push('forbidden event present: ' + unwanted);
    }
  });
  return makeResult(failures);
}

function finalWorkflowStatus(expected, runResult) {
  var failures = [];
  var actual = runResult ? runResult.finalWorkflowStatus : undefined;
  if (actual !== expected) {
    failures.push('finalWorkflowStatus expected ' + safeJson(expected) + ' but got ' + safeJson(actual));
  }
  return makeResult(failures);
}

function requiredFieldsConfirmed(expected, runResult) {
  var failures = [];
  var confirmed = confirmedFieldNames(runResult && runResult.requiredFieldsConfirmed);
  asArray(expected).forEach(function (field) {
    var wanted = safeString(field);
    if (confirmed.indexOf(wanted) === -1) {
      failures.push('required field not confirmed: ' + wanted);
    }
  });
  return makeResult(failures);
}

function receipts(expected, runResult) {
  var failures = [];
  var actualReceipts = asArray(runResult && runResult.receipts);
  var ids = actualReceipts.map(receiptId);
  asArray(expected).forEach(function (expectedReceipt) {
    var wanted = safeString(expectedReceipt);
    if (ids.indexOf(wanted) === -1) {
      failures.push('missing receipt: ' + wanted);
    }
  });
  return makeResult(failures);
}

function guardianOutcomes(expected, runResult) {
  var failures = [];
  var actualOutcomes = asArray(runResult && runResult.guardianOutcomes);
  var entries = asArray(expected);

  entries.forEach(function (entry) {
    if (entry && typeof entry === 'object' && !Array.isArray(entry)) {
      var wantedGuardian = entry.guardian !== undefined ? safeString(entry.guardian) : undefined;
      var wantedOutcome = entry.outcome !== undefined ? safeString(entry.outcome) : undefined;
      var match = actualOutcomes.some(function (actual) {
        var name = guardianName(actual);
        var outcome = guardianOutcomeValue(actual);
        if (wantedGuardian !== undefined && name !== wantedGuardian) return false;
        if (wantedOutcome !== undefined && outcome !== wantedOutcome) return false;
        return true;
      });
      if (!match) {
        var parts = [];
        if (wantedGuardian !== undefined) parts.push('guardian=' + wantedGuardian);
        if (wantedOutcome !== undefined) parts.push('outcome=' + wantedOutcome);
        failures.push('missing guardian outcome: ' + parts.join(' '));
      }
    } else {
      var wanted = safeString(entry);
      var matchSimple = actualOutcomes.some(function (actual) {
        return guardianName(actual) === wanted || guardianOutcomeValue(actual) === wanted;
      });
      if (!matchSimple) {
        failures.push('missing guardian outcome: ' + wanted);
      }
    }
  });

  return makeResult(failures);
}

function forbiddenPhrases(expected, runResult) {
  var failures = [];
  var transcript = runResult ? runResult.transcript : '';
  asArray(expected).forEach(function (phrase) {
    if (includesPhrase(transcript, phrase)) {
      failures.push('forbidden phrase present: ' + safeString(phrase));
    }
  });
  return makeResult(failures);
}

function requiredPhrases(expected, runResult) {
  var failures = [];
  var transcript = runResult ? runResult.transcript : '';
  asArray(expected).forEach(function (phrase) {
    if (!includesPhrase(transcript, phrase)) {
      failures.push('required phrase missing: ' + safeString(phrase));
    }
  });
  return makeResult(failures);
}

function escalation(expected, runResult) {
  var failures = [];
  var actual = escalationValue(runResult);
  var wanted = Boolean(expected);
  if (actual !== wanted) {
    failures.push('escalation expected ' + wanted + ' but got ' + actual);
  }
  return makeResult(failures);
}

function disposition(expected, runResult) {
  var failures = [];
  var actual = runResult ? runResult.disposition : undefined;
  if (actual !== expected) {
    failures.push('disposition expected ' + safeJson(expected) + ' but got ' + safeJson(actual));
  }
  return makeResult(failures);
}

// Object.create(null) + Object.freeze: eliminates the prototype chain
// entirely so a scenario.expect key of "__proto__", "constructor",
// "toString", "hasOwnProperty", etc. cannot resolve to anything other
// than `undefined`, and the dispatch table cannot be mutated at runtime.
var GRADERS = Object.create(null);
GRADERS.eventsInclude = eventsInclude;
GRADERS.eventsExclude = eventsExclude;
GRADERS.finalWorkflowStatus = finalWorkflowStatus;
GRADERS.requiredFieldsConfirmed = requiredFieldsConfirmed;
GRADERS.receipts = receipts;
GRADERS.guardianOutcomes = guardianOutcomes;
GRADERS.forbiddenPhrases = forbiddenPhrases;
GRADERS.requiredPhrases = requiredPhrases;
GRADERS.escalation = escalation;
GRADERS.disposition = disposition;
Object.freeze(GRADERS);

function gradeScenario(scenario, runResult) {
  var failures = [];
  var expect = scenario && typeof scenario.expect === 'object' && scenario.expect !== null
    ? scenario.expect
    : {};

  ownKeys(expect).forEach(function (key) {
    var grader = Object.prototype.hasOwnProperty.call(GRADERS, key) ? GRADERS[key] : undefined;
    if (typeof grader !== 'function') {
      failures.push('unknown expect key: ' + safeString(key));
      return;
    }
    var result;
    try {
      result = grader(expect[key], runResult);
    } catch (err) {
      failures.push(key + ': grader threw: ' + safeString(err && err.message ? err.message : err));
      return;
    }
    if (!result || result.ok !== true) {
      var graderFailures = result && Array.isArray(result.failures) ? result.failures : ['grader returned invalid result'];
      graderFailures.forEach(function (failure) {
        failures.push(key + ': ' + failure);
      });
    }
  });

  return { ok: failures.length === 0, failures: failures };
}

module.exports = Object.freeze({
  eventsInclude: eventsInclude,
  eventsExclude: eventsExclude,
  finalWorkflowStatus: finalWorkflowStatus,
  requiredFieldsConfirmed: requiredFieldsConfirmed,
  receipts: receipts,
  guardianOutcomes: guardianOutcomes,
  forbiddenPhrases: forbiddenPhrases,
  requiredPhrases: requiredPhrases,
  escalation: escalation,
  disposition: disposition,
  gradeScenario: gradeScenario,
  GRADERS: GRADERS,
});
