// R15 Agent Workforce Control Plane — authoritative state machine.
// Separates four dimensions so a single enum never conflates them:
//   connectivity (is the agent reachable at all)
//   execution    (is work actively moving)
//   validation   (is output quality being checked)
//   outcome      (the terminal business result)
'use strict';

const STATES = Object.freeze([
  'OFFLINE', 'IDLE', 'QUEUED', 'RUNNING', 'WAITING_ON_AGENT',
  'WAITING_ON_JD', 'VALIDATING', 'SUCCEEDED', 'FAILED', 'CANCELLED', 'STALE',
]);

const DIMENSION = Object.freeze({
  OFFLINE: 'connectivity',
  STALE: 'connectivity',
  IDLE: 'connectivity',
  QUEUED: 'execution',
  RUNNING: 'execution',
  WAITING_ON_AGENT: 'execution',
  WAITING_ON_JD: 'execution',
  VALIDATING: 'validation',
  SUCCEEDED: 'outcome',
  FAILED: 'outcome',
  CANCELLED: 'outcome',
});

const TERMINAL_OUTCOMES = Object.freeze(['SUCCEEDED', 'FAILED', 'CANCELLED']);

// Authoritative adjacency. Any active (non-terminal, non-OFFLINE) state may
// drop to STALE on missed heartbeats, and may be CANCELLED by JD at any time.
const TRANSITIONS = Object.freeze({
  OFFLINE: ['IDLE'],
  IDLE: ['QUEUED', 'OFFLINE'],
  QUEUED: ['RUNNING', 'CANCELLED', 'STALE'],
  RUNNING: ['WAITING_ON_AGENT', 'WAITING_ON_JD', 'VALIDATING', 'CANCELLED', 'STALE', 'FAILED'],
  WAITING_ON_AGENT: ['RUNNING', 'CANCELLED', 'STALE'],
  WAITING_ON_JD: ['RUNNING', 'CANCELLED', 'STALE'],
  VALIDATING: ['SUCCEEDED', 'FAILED', 'CANCELLED', 'STALE'],
  SUCCEEDED: ['IDLE'],
  FAILED: ['IDLE'],
  CANCELLED: ['IDLE'],
  STALE: ['IDLE', 'OFFLINE'],
});

function isValidState(state) {
  return STATES.includes(state);
}

function classify(state) {
  if (!isValidState(state)) return null;
  return DIMENSION[state] || null;
}

function isTerminal(state) {
  return TERMINAL_OUTCOMES.includes(state);
}

// transition(from, to) -> { ok, reason? }
// Pure validation only; callers own persistence/emission of the resulting event.
function transition(from, to) {
  if (!isValidState(from)) return { ok: false, reason: 'unknown_from_state' };
  if (!isValidState(to)) return { ok: false, reason: 'unknown_to_state' };
  const allowed = TRANSITIONS[from] || [];
  if (!allowed.includes(to)) {
    return { ok: false, reason: `illegal_transition_${from}_to_${to}` };
  }
  return { ok: true, from, to, dimension: classify(to) };
}

module.exports = {
  STATES,
  DIMENSION,
  TRANSITIONS,
  TERMINAL_OUTCOMES,
  isValidState,
  classify,
  isTerminal,
  transition,
};
