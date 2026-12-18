'use strict';

const STATES = Object.freeze([
  'Backlog',
  'Ready',
  'In Progress',
  'Blocked',
  'Awaiting Approval',
  'Validation',
  'Done',
]);

const ALLOWED_TRANSITIONS = Object.freeze({
  Backlog: ['Ready'],
  Ready: ['In Progress', 'Backlog'],
  'In Progress': ['Blocked', 'Awaiting Approval'],
  Blocked: ['In Progress'],
  'Awaiting Approval': ['Validation', 'In Progress'],
  Validation: ['Done', 'In Progress'],
  Done: [],
});

class KanbanTransitionError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'KanbanTransitionError';
    this.code = code;
  }
}

class VersionConflictError extends KanbanTransitionError {
  constructor(expected, actual) {
    super(
      'VERSION_CONFLICT',
      `resource_version mismatch: expected ${expected}, task is at ${actual}`
    );
    this.expected = expected;
    this.actual = actual;
  }
}

function isValidState(state) {
  return STATES.includes(state);
}

function canTransition(fromState, toState) {
  if (!isValidState(fromState) || !isValidState(toState)) return false;
  return (ALLOWED_TRANSITIONS[fromState] || []).includes(toState);
}

/**
 * Server-enforced Kanban transition.
 * Requires optimistic resource_version match. Blocks self-graded Done
 * transitions: Done requires an independent validator, a dod_cmd exit 0,
 * and an unexpired approval.
 *
 * @param {object} task - { id, state, resource_version, accountable_agent_id,
 *   dod_cmd_exit_code, approval_expires_at }
 * @param {string} toState - target Kanban state
 * @param {object} actor - { agent_id, expected_resource_version, validator_agent_id, now }
 */
function transition(task, toState, actor) {
  if (!task || typeof task !== 'object') {
    throw new KanbanTransitionError('INVALID_TASK', 'task is required');
  }
  if (!isValidState(task.state)) {
    throw new KanbanTransitionError('INVALID_STATE', `unknown current state: ${task.state}`);
  }
  if (!isValidState(toState)) {
    throw new KanbanTransitionError('INVALID_STATE', `unknown target state: ${toState}`);
  }

  if (actor.expected_resource_version !== task.resource_version) {
    throw new VersionConflictError(actor.expected_resource_version, task.resource_version);
  }

  if (!canTransition(task.state, toState)) {
    throw new KanbanTransitionError(
      'ILLEGAL_TRANSITION',
      `cannot move from "${task.state}" to "${toState}"`
    );
  }

  if (toState === 'Done') {
    const now = actor.now instanceof Date ? actor.now : new Date();
    const validatorId = actor.validator_agent_id;

    if (!validatorId) {
      throw new KanbanTransitionError(
        'VALIDATOR_REQUIRED',
        'Done requires validator_agent_id'
      );
    }
    if (validatorId === task.accountable_agent_id) {
      throw new KanbanTransitionError(
        'SELF_GRADED_DONE_BLOCKED',
        'validator_agent_id must differ from accountable_agent_id (no self-grading)'
      );
    }
    if (task.dod_cmd_exit_code !== 0) {
      throw new KanbanTransitionError(
        'DOD_CMD_NOT_PASSING',
        `dod_cmd exit code was ${task.dod_cmd_exit_code}, expected 0`
      );
    }
    if (!task.approval_expires_at) {
      throw new KanbanTransitionError('APPROVAL_MISSING', 'no approval on record');
    }
    const expiresAt = new Date(task.approval_expires_at);
    if (Number.isNaN(expiresAt.getTime()) || expiresAt.getTime() <= now.getTime()) {
      throw new KanbanTransitionError('APPROVAL_EXPIRED', 'approval has expired');
    }
  }

  const previousState = task.state;
  const nextTask = Object.assign({}, task, {
    state: toState,
    resource_version: task.resource_version + 1,
  });
  nextTask.history = Array.isArray(task.history) ? task.history.slice() : [];
  nextTask.history.push({
    from: previousState,
    to: toState,
    actor_agent_id: actor.agent_id,
    validator_agent_id: actor.validator_agent_id || null,
    at: (actor.now instanceof Date ? actor.now : new Date()).toISOString(),
  });

  return nextTask;
}

module.exports = {
  STATES,
  ALLOWED_TRANSITIONS,
  KanbanTransitionError,
  VersionConflictError,
  isValidState,
  canTransition,
  transition,
};
