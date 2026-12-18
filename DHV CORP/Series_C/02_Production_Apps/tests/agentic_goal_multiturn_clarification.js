'use strict';

/**
 * agentic_goal_multiturn_clarification.js
 *
 * Implements deterministic multi-turn goal clarification, vertical gating,
 * structured decomposition into mini-goals, and human-in-the-loop checkpoints
 * with two-strike escalation safety.
 */

const fs = require('fs');
const path = require('path');

const TARGET_VERTICALS = Object.freeze([
  'roofing',
  'plumbing',
  'hvac',
  'electrical',
  'auto_insurance',
  'landscaping',
  'construction',
  'legal_family',
  'legal_pi',
  'medspa',
  'dental',
  'veterinary',
  'accountant',
  'general_contractor',
  'restoration',
  'pest_control',
  'solar',
  'painting',
  'flooring',
  'locksmith',
  'garage_door',
  'pool_service',
  'cleaning',
  'tree_service',
  'appliance_repair',
]);

const KNOWN_VERTICALS_SET = new Set(TARGET_VERTICALS);

function isKnownVertical(v) {
  if (typeof v !== 'string') return false;
  return KNOWN_VERTICALS_SET.has(v.trim().toLowerCase());
}

const GOAL_STATUS = Object.freeze({
  DRAFT: 'DRAFT',
  INITIATED: 'INITIATED',
  AWAITING_HUMAN: 'AWAITING_HUMAN',
  COMPLETE: 'COMPLETE',
});

const MINI_GOAL_STATUS = Object.freeze({
  PENDING: 'PENDING',
  IN_PROGRESS: 'IN_PROGRESS',
  COMPLETE: 'COMPLETE',
  FAILED: 'FAILED',
});

class GoalOrchestrator {
  constructor(options = {}) {
    this.persistPath = options.persistPath || null;
    this.goals = new Map();
    this._load();
  }

  _load() {
    if (!this.persistPath) return;
    try {
      if (fs.existsSync(this.persistPath)) {
        const raw = fs.readFileSync(this.persistPath, 'utf8');
        const list = JSON.parse(raw);
        if (Array.isArray(list)) {
          for (const g of list) {
            if (g && g.id) this.goals.set(g.id, g);
          }
        }
      }
    } catch (_) {}
  }

  _persist() {
    if (!this.persistPath) return;
    try {
      const dir = path.dirname(this.persistPath);
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
      const list = Array.from(this.goals.values());
      fs.writeFileSync(this.persistPath, JSON.stringify(list, null, 2), 'utf8');
    } catch (_) {}
  }

  startGoal(title) {
    const id = 'goal-' + Date.now() + '-' + Math.random().toString(36).slice(2, 8);
    const goal = {
      id,
      title: String(title || '').trim(),
      status: GOAL_STATUS.DRAFT,
      step: 0,
      answers: {
        outcome: null,
        vertical: null,
        constraints: [],
        metrics: null,
        checkpoints: [],
      },
      miniGoals: [],
      strikes: 0,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    this.goals.set(id, goal);
    this._persist();
    return {
      goal,
      nextQuestion: 'What is the desired primary outcome of this goal?',
    };
  }

  getGoal(goalId) {
    return this.goals.get(goalId) || null;
  }

  answerClarificationStep(goalId, answer) {
    const goal = this.goals.get(goalId);
    if (!goal) {
      return { accepted: false, error: 'Goal not found' };
    }

    goal.updatedAt = new Date().toISOString();

    switch (goal.step) {
      case 0: {
        // Step 0: Outcome verification (must be >= 10 chars)
        if (typeof answer !== 'string' || answer.trim().length < 10) {
          return {
            accepted: false,
            step: 0,
            reason: 'Outcome description is too brief (must be >= 10 characters)',
          };
        }
        goal.answers.outcome = answer.trim();
        goal.step = 1;
        this._persist();
        return {
          accepted: true,
          step: 0,
          nextQuestion: 'Which target vertical does this goal belong to?',
        };
      }

      case 1: {
        // Step 1: Vertical gating (must be one of 25 TARGET_VERTICALS)
        if (!isKnownVertical(answer)) {
          return {
            accepted: false,
            step: 1,
            reason: `Vertical "${answer}" is not recognized among the 25 supported verticals`,
          };
        }
        goal.answers.vertical = String(answer).trim().toLowerCase();
        goal.step = 2;
        this._persist();
        return {
          accepted: true,
          step: 1,
          nextQuestion: 'What constraints or guardrails apply to execution (e.g. $0 spend)?',
        };
      }

      case 2: {
        // Step 2: Constraints / guardrails
        const constraints = Array.isArray(answer)
          ? answer
          : [String(answer || '').trim()].filter(Boolean);
        goal.answers.constraints = constraints;
        goal.step = 3;
        this._persist();
        return {
          accepted: true,
          step: 2,
          nextQuestion: 'What quantifiable metrics or acceptance criteria define success?',
        };
      }

      case 3: {
        // Step 3: Metrics / success criteria
        goal.answers.metrics = answer;
        goal.step = 4;
        this._persist();
        return {
          accepted: true,
          step: 3,
          nextQuestion: 'What human checkpoints or handoffs are required prior to final delivery?',
        };
      }

      case 4: {
        // Step 4: Checkpoints & Handoffs -> initiates goal decomposition
        const checkpoints = Array.isArray(answer)
          ? answer
          : [String(answer || '').trim()].filter(Boolean);
        goal.answers.checkpoints = checkpoints;
        goal.step = 5;
        goal.status = GOAL_STATUS.INITIATED;

        const hasDeclaredCheckpoint = checkpoints.some(c =>
          /checkpoint|handoff|human|review|approval/i.test(String(c))
        );

        goal.miniGoals = [
          {
            id: `${goal.id}-mg-1`,
            title: `Configure vertical schema and constraints for [${goal.answers.vertical}]`,
            status: MINI_GOAL_STATUS.PENDING,
            isCheckpoint: false,
            checkpointApproved: false,
          },
          {
            id: `${goal.id}-mg-2`,
            title: `Implement core intake & processing logic for [${goal.answers.outcome}]`,
            status: MINI_GOAL_STATUS.PENDING,
            isCheckpoint: false,
            checkpointApproved: false,
          },
          {
            id: `${goal.id}-mg-3`,
            title: 'Human checkpoint & compliance review',
            status: MINI_GOAL_STATUS.PENDING,
            isCheckpoint: hasDeclaredCheckpoint,
            checkpointApproved: false,
          },
          {
            id: `${goal.id}-mg-4`,
            title: 'Execute end-to-end regression validation and finalize release',
            status: MINI_GOAL_STATUS.PENDING,
            isCheckpoint: false,
            checkpointApproved: false,
          },
        ];

        this._persist();
        return {
          accepted: true,
          initiated: true,
          step: 4,
          miniGoals: goal.miniGoals,
        };
      }

      default: {
        return {
          accepted: false,
          error: 'Clarification steps already completed',
          initiated: true,
          miniGoals: goal.miniGoals,
        };
      }
    }
  }

  async advanceGoal(goalId, handler) {
    const goal = this.goals.get(goalId);
    if (!goal) throw new Error('Goal not found: ' + goalId);

    if (goal.status === GOAL_STATUS.COMPLETE) {
      return { done: true, handshake: false };
    }

    const current = goal.miniGoals.find(
      mg => mg.status === MINI_GOAL_STATUS.PENDING || mg.status === MINI_GOAL_STATUS.IN_PROGRESS
    );

    if (!current) {
      goal.status = GOAL_STATUS.COMPLETE;
      this._persist();
      return { done: true, handshake: false };
    }

    // Checkpoint gate: requires human resolution
    if (current.isCheckpoint && !current.checkpointApproved) {
      goal.status = GOAL_STATUS.AWAITING_HUMAN;
      this._persist();
      return {
        done: false,
        handshake: true,
        checkpoint: true,
        miniGoal: current,
      };
    }

    current.status = MINI_GOAL_STATUS.IN_PROGRESS;
    this._persist();

    let success = false;
    try {
      success = await handler(current);
    } catch (_) {
      success = false;
    }

    if (success) {
      current.status = MINI_GOAL_STATUS.COMPLETE;
      goal.strikes = 0;
      const remaining = goal.miniGoals.filter(mg => mg.status !== MINI_GOAL_STATUS.COMPLETE);
      if (remaining.length === 0) {
        goal.status = GOAL_STATUS.COMPLETE;
        this._persist();
        return { done: true, handshake: false, miniGoal: current };
      }
      this._persist();
      return { done: false, handshake: false, miniGoal: current };
    } else {
      current.status = MINI_GOAL_STATUS.FAILED;
      goal.strikes = (goal.strikes || 0) + 1;
      if (goal.strikes >= 2) {
        goal.status = GOAL_STATUS.AWAITING_HUMAN;
        this._persist();
        return {
          done: false,
          handshake: true,
          escalated: true,
          strikes: goal.strikes,
          miniGoal: current,
        };
      }
      this._persist();
      return {
        done: false,
        handshake: false,
        failed: true,
        strikes: goal.strikes,
        miniGoal: current,
      };
    }
  }

  resolveHandshake(goalId, resolution) {
    const goal = this.goals.get(goalId);
    if (!goal) throw new Error('Goal not found: ' + goalId);

    if (resolution === 'approve') {
      const cp = goal.miniGoals.find(
        mg => mg.isCheckpoint && !mg.checkpointApproved && mg.status !== MINI_GOAL_STATUS.COMPLETE
      );
      if (cp) {
        cp.checkpointApproved = true;
        cp.status = MINI_GOAL_STATUS.COMPLETE;
      }
      goal.status = GOAL_STATUS.INITIATED;
      goal.strikes = 0;
      this._persist();
      return { ok: true, status: goal.status };
    }

    return { ok: false, status: goal.status };
  }
}

module.exports = {
  GoalOrchestrator,
  GOAL_STATUS,
  MINI_GOAL_STATUS,
  isKnownVertical,
  TARGET_VERTICALS,
};
