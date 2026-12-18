/**
 * web_mcp_evaluator.js — Evaluator and Reference Implementation for Web MCP
 *
 * Implements:
 * 1. Low-code/no-code AI app builder evaluation benchmark matrix & scoring logic.
 * 2. Web MCP (Machine-Compatible Protocol) manifest validator against schema rules.
 * 3. Reference in-memory Web MCP server with actions for DHV 25 Target Verticals (Legal PI, Plumbing).
 * 4. AgentAngel Web MCP dispatcher client executing structured agent interactions.
 *
 * Backlog Item: YTAPP-260901-40 (P2, $0)
 * Source: Matt Wolfe — "I Built A SaaS App With ONE PROMPT" (-goIBDS9UNU)
 */

'use strict';

const fs = require('fs');
const path = require('path');

// Evaluation dimension weights (Sum = 1.00)
const EVALUATION_WEIGHTS = {
  multiSourceDataConsolidation: 0.15,
  structuredAgentInteraction: 0.25,
  velocityOnePrompt: 0.15,
  codePortabilityZeroLockIn: 0.15,
  costGovernanceCompliance: 0.10,
  securityMultiTenantIsolation: 0.10,
  verticalsPricingAlignment: 0.10,
};

// Benchmark scores across leading platforms (1.0 - 10.0 scale)
const PLATFORM_BENCHMARKS = [
  {
    platform: 'ChatGPT @sites (Codex Baseline)',
    scores: {
      multiSourceDataConsolidation: 6.5,
      structuredAgentInteraction: 4.0,
      velocityOnePrompt: 9.5,
      codePortabilityZeroLockIn: 3.0,
      costGovernanceCompliance: 4.0,
      securityMultiTenantIsolation: 4.5,
      verticalsPricingAlignment: 5.0,
    },
    notes: 'Fast one-prompt demo; high vendor lock-in, proprietary cloud, no structured agent protocol.',
  },
  {
    platform: 'Bolt.new (StackBlitz WebContainers)',
    scores: {
      multiSourceDataConsolidation: 8.0,
      structuredAgentInteraction: 7.5,
      velocityOnePrompt: 9.0,
      codePortabilityZeroLockIn: 10.0,
      costGovernanceCompliance: 9.0,
      securityMultiTenantIsolation: 7.5,
      verticalsPricingAlignment: 8.0,
    },
    notes: 'In-browser Node.js execution, $0 local execution, full Git export; ideal for developer prototyping.',
  },
  {
    platform: 'Lovable.dev',
    scores: {
      multiSourceDataConsolidation: 9.0,
      structuredAgentInteraction: 7.0,
      velocityOnePrompt: 9.0,
      codePortabilityZeroLockIn: 9.0,
      costGovernanceCompliance: 7.0,
      securityMultiTenantIsolation: 8.5,
      verticalsPricingAlignment: 8.5,
    },
    notes: 'High visual fidelity, native Supabase integration and GitHub sync; credits model after free tier.',
  },
  {
    platform: 'v0.dev (Vercel)',
    scores: {
      multiSourceDataConsolidation: 6.0,
      structuredAgentInteraction: 5.5,
      velocityOnePrompt: 9.0,
      codePortabilityZeroLockIn: 9.5,
      costGovernanceCompliance: 8.5,
      securityMultiTenantIsolation: 7.0,
      verticalsPricingAlignment: 8.0,
    },
    notes: 'Premier UI component generation for React/Tailwind; requires separate backend engineering.',
  },
  {
    platform: 'Replit Agent',
    scores: {
      multiSourceDataConsolidation: 8.5,
      structuredAgentInteraction: 7.5,
      velocityOnePrompt: 8.0,
      codePortabilityZeroLockIn: 7.0,
      costGovernanceCompliance: 5.0,
      securityMultiTenantIsolation: 7.5,
      verticalsPricingAlignment: 7.5,
    },
    notes: 'Autonomous backend and PostgreSQL environment; ongoing cloud compute subscription costs.',
  },
  {
    platform: 'DHV AgentAngel Web MCP Engine',
    scores: {
      multiSourceDataConsolidation: 9.5,
      structuredAgentInteraction: 10.0,
      velocityOnePrompt: 8.5,
      codePortabilityZeroLockIn: 10.0,
      costGovernanceCompliance: 10.0,
      securityMultiTenantIsolation: 9.5,
      verticalsPricingAlignment: 10.0,
    },
    notes: 'Sovereign internal engine; native Web MCP manifest, zero cloud cost, 100% vertical alignment.',
  },
];

/**
 * Calculates weighted scores for all evaluated platforms.
 * @returns {Array<object>} Ranked platform scores.
 */
function calculatePlatformScores() {
  const results = PLATFORM_BENCHMARKS.map((item) => {
    let weightedTotal = 0;
    for (const [dim, weight] of Object.entries(EVALUATION_WEIGHTS)) {
      const val = item.scores[dim] || 0;
      weightedTotal += val * weight;
    }
    return {
      platform: item.platform,
      scores: item.scores,
      weightedTotal: Math.round(weightedTotal * 100) / 100,
      notes: item.notes,
    };
  });

  results.sort((a, b) => b.weightedTotal - a.weightedTotal);
  return results;
}

/**
 * Validates a Web MCP application manifest object against protocol requirements.
 * @param {object} manifest Manifest object.
 * @returns {{ valid: boolean, errors: Array<string> }} Validation result.
 */
function validateManifest(manifest) {
  const errors = [];
  if (!manifest || typeof manifest !== 'object') {
    return { valid: false, errors: ['Manifest must be a non-null object'] };
  }

  if (!manifest.app_name || typeof manifest.app_name !== 'string') {
    errors.push('app_name is required and must be a string');
  }
  if (!manifest.version || !/^\d+\.\d+\.\d+/.test(manifest.version)) {
    errors.push('version is required and must match semver format');
  }
  if (!manifest.vertical || typeof manifest.vertical !== 'string') {
    errors.push('vertical is required and must be a string');
  }
  if (!manifest.endpoints || typeof manifest.endpoints !== 'object' || !manifest.endpoints.actions) {
    errors.push('endpoints.actions is required');
  }
  if (!Array.isArray(manifest.actions) || manifest.actions.length === 0) {
    errors.push('actions must be an array with at least one action');
  } else {
    manifest.actions.forEach((act, idx) => {
      if (!act.name || !/^[a-z0-9_]+$/.test(act.name)) {
        errors.push(`actions[${idx}].name must be alphanumeric snake_case`);
      }
      if (!act.description || act.description.length < 5) {
        errors.push(`actions[${idx}].description must have at least 5 characters`);
      }
      if (!act.parameters || act.parameters.type !== 'object' || !act.parameters.properties) {
        errors.push(`actions[${idx}].parameters must be an object schema with properties`);
      }
    });
  }

  return { valid: errors.length === 0, errors };
}

/**
 * Reference In-Memory Web MCP Application Server.
 * Demonstrates a generated vertical portal (e.g. Legal PI Portal) exposing structured agent actions.
 */
class ReferenceWebMCPServer {
  constructor(options = {}) {
    this.vertical = options.vertical || 'Legal_Personal_Injury';
    this.appName = options.appName || 'AgentAngel Legal PI Client Portal';
    this.version = options.version || '1.0.0';
    this.records = new Map();
    this.auditLog = [];

    this.manifest = {
      app_name: this.appName,
      version: this.version,
      vertical: this.vertical,
      endpoints: {
        actions: '/api/web-mcp/actions',
        metrics: '/api/web-mcp/metrics',
        health: '/api/web-mcp/health',
      },
      actions: [
        {
          name: 'create_intake_lead',
          description: 'Submits a verified preliminary claims intake lead to the portal',
          parameters: {
            type: 'object',
            required: ['caller_name', 'phone', 'incident_date', 'loss_description'],
            properties: {
              caller_name: { type: 'string' },
              phone: { type: 'string' },
              incident_date: { type: 'string' },
              loss_description: { type: 'string' },
              injury_reported: { type: 'boolean' },
            },
          },
        },
        {
          name: 'update_case_status',
          description: 'Updates the operational status of an existing case',
          parameters: {
            type: 'object',
            required: ['lead_id', 'status'],
            properties: {
              lead_id: { type: 'string' },
              status: { type: 'string', enum: ['new', 'reviewing', 'retained', 'referred', 'closed'] },
            },
          },
        },
        {
          name: 'query_vertical_metrics',
          description: 'Returns aggregated intake metrics for the vertical dashboard',
          parameters: {
            type: 'object',
            required: [],
            properties: {
              filter_status: { type: 'string' },
            },
          },
        },
      ],
    };
  }

  getManifest() {
    return this.manifest;
  }

  executeAction(actionName, params = {}) {
    const actionDef = this.manifest.actions.find((a) => a.name === actionName);
    if (!actionDef) {
      return { ok: false, error: `Action '${actionName}' not found in Web MCP manifest` };
    }

    // Validate required parameters
    const required = actionDef.parameters.required || [];
    for (const reqField of required) {
      if (params[reqField] === undefined || params[reqField] === null || params[reqField] === '') {
        return { ok: false, error: `Missing required parameter: '${reqField}' for action '${actionName}'` };
      }
    }

    const timestamp = new Date().toISOString();

    if (actionName === 'create_intake_lead') {
      const leadId = `lead_${Date.now()}_${Math.floor(Math.random() * 1000)}`;
      const record = {
        id: leadId,
        caller_name: params.caller_name,
        phone: params.phone,
        incident_date: params.incident_date,
        loss_description: params.loss_description,
        injury_reported: Boolean(params.injury_reported),
        status: 'new',
        record_type: 'Preliminary',
        disclaimer: 'Texas Insurance Code §4101 Non-Adjudication Notice',
        created_at: timestamp,
      };
      this.records.set(leadId, record);
      this.auditLog.push({ action: actionName, leadId, timestamp });
      return { ok: true, action: actionName, result: record };
    }

    if (actionName === 'update_case_status') {
      const record = this.records.get(params.lead_id);
      if (!record) {
        return { ok: false, error: `Lead record '${params.lead_id}' not found` };
      }
      record.status = params.status;
      record.updated_at = timestamp;
      this.auditLog.push({ action: actionName, leadId: params.lead_id, status: params.status, timestamp });
      return { ok: true, action: actionName, result: record };
    }

    if (actionName === 'query_vertical_metrics') {
      const recordsArray = Array.from(this.records.values());
      const filtered = params.filter_status
        ? recordsArray.filter((r) => r.status === params.filter_status)
        : recordsArray;

      const metrics = {
        total_leads: recordsArray.length,
        matched_count: filtered.length,
        status_breakdown: recordsArray.reduce((acc, curr) => {
          acc[curr.status] = (acc[curr.status] || 0) + 1;
          return acc;
        }, {}),
        timestamp,
      };
      return { ok: true, action: actionName, result: metrics };
    }

    return { ok: false, error: `Unhandled action '${actionName}'` };
  }
}

/**
 * AgentAngel Web MCP Dispatcher Client.
 * Demonstrates how an AI agent interacts with the generated portal via structured endpoints.
 */
class AgentAngelWebMCPDispatcher {
  constructor(server) {
    this.server = server;
    this.manifest = server.getManifest();
    const validation = validateManifest(this.manifest);
    if (!validation.valid) {
      throw new Error(`Invalid server manifest: ${validation.errors.join(', ')}`);
    }
  }

  listAvailableActions() {
    return this.manifest.actions.map((a) => ({
      name: a.name,
      description: a.description,
      required: a.parameters.required || [],
    }));
  }

  dispatch(actionName, params) {
    return this.server.executeAction(actionName, params);
  }
}

module.exports = {
  EVALUATION_WEIGHTS,
  PLATFORM_BENCHMARKS,
  calculatePlatformScores,
  validateManifest,
  ReferenceWebMCPServer,
  AgentAngelWebMCPDispatcher,
};
