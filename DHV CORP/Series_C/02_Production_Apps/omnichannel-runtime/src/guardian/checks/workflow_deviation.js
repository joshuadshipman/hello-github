'use strict';

const fs = require('fs');
const path = require('path');

const WORKFLOW_FIELD_MAP = {
  onboarding: {
    steps: [
      {
        step: 'identity',
        prompt_key: 'identity.full_name',
        collects: ['identity.full_name', 'identity.date_of_birth'],
        required_confirmations: ['identity.confirm'],
        keywords: {
          'full name': 'identity.full_name',
          'legal name': 'identity.full_name',
          'name': 'identity.full_name',
          'date of birth': 'identity.date_of_birth',
          'dob': 'identity.date_of_birth',
          'birthday': 'identity.date_of_birth'
        }
      },
      {
        step: 'contact',
        prompt_key: 'contact.email',
        collects: ['contact.email', 'contact.phone'],
        required_confirmations: ['contact.confirm'],
        keywords: {
          'email': 'contact.email',
          'e-mail': 'contact.email',
          'phone': 'contact.phone',
          'telephone': 'contact.phone',
          'mobile': 'contact.phone'
        }
      },
      {
        step: 'address',
        prompt_key: 'address.street',
        collects: ['address.street', 'address.city', 'address.postal_code'],
        required_confirmations: ['address.confirm'],
        keywords: {
          'street': 'address.street',
          'address': 'address.street',
          'city': 'address.city',
          'town': 'address.city',
          'postal': 'address.postal_code',
          'zip': 'address.postal_code',
          'postcode': 'address.postal_code'
        }
      }
    ]
  },
  support: {
    steps: [
      {
        step: 'triage',
        prompt_key: 'triage.issue_summary',
        collects: ['triage.issue_summary', 'triage.severity'],
        required_confirmations: ['triage.confirm'],
        keywords: {
          'issue': 'triage.issue_summary',
          'problem': 'triage.issue_summary',
          'summary': 'triage.issue_summary',
          'severity': 'triage.severity',
          'priority': 'triage.severity'
        }
      },
      {
        step: 'diagnostics',
        prompt_key: 'diagnostics.error_code',
        collects: ['diagnostics.error_code', 'diagnostics.logs'],
        required_confirmations: ['diagnostics.confirm'],
        keywords: {
          'error code': 'diagnostics.error_code',
          'error': 'diagnostics.error_code',
          'code': 'diagnostics.error_code',
          'logs': 'diagnostics.logs',
          'log': 'diagnostics.logs'
        }
      },
      {
        step: 'resolution',
        prompt_key: 'resolution.action',
        collects: ['resolution.action', 'resolution.notes'],
        required_confirmations: ['resolution.confirm'],
        keywords: {
          'action': 'resolution.action',
          'resolution': 'resolution.action',
          'notes': 'resolution.notes',
          'note': 'resolution.notes'
        }
      }
    ]
  }
};

function normalizeText(value) {
  if (value === null || value === undefined) {
    return '';
  }
  return String(value).toLowerCase().replace(/\s+/g, ' ').trim();
}

function getWorkflowDefinition(workflowId) {
  if (!workflowId) {
    return null;
  }
  return WORKFLOW_FIELD_MAP[workflowId] || null;
}

function getStepDefinition(workflowId, stepId) {
  const workflow = getWorkflowDefinition(workflowId);
  if (!workflow) {
    return null;
  }
  return workflow.steps.find((step) => step.step === stepId) || null;
}

function mapDraftToField(workflowId, stepId, draftText) {
  const step = getStepDefinition(workflowId, stepId);
  if (!step) {
    return null;
  }
  const normalized = normalizeText(draftText);
  if (!normalized) {
    return null;
  }
  const keywordEntries = Object.keys(step.keywords).sort((a, b) => b.length - a.length);
  for (const keyword of keywordEntries) {
    if (normalized.includes(keyword)) {
      return step.keywords[keyword];
    }
  }
  return null;
}

function countOccurrences(text, needle) {
  const normalizedText = normalizeText(text);
  const normalizedNeedle = normalizeText(needle);
  if (!normalizedText || !normalizedNeedle) {
    return 0;
  }
  let count = 0;
  let index = normalizedText.indexOf(normalizedNeedle);
  while (index !== -1) {
    count += 1;
    index = normalizedText.indexOf(normalizedNeedle, index + normalizedNeedle.length);
  }
  return count;
}

function detectWorkflowDeviation(input) {
  const payload = input || {};
  const workflowId = payload.workflow_id;
  const stepId = payload.step_id;
  const draft = payload.draft || {};
  const draftText = draft.text || payload.draft_text || '';
  const confirmedFields = Array.isArray(payload.confirmed_fields) ? payload.confirmed_fields : [];
  const confirmedQuestions = Array.isArray(payload.confirmed_questions) ? payload.confirmed_questions : [];
  const confirmations = Array.isArray(payload.confirmations) ? payload.confirmations : [];

  const step = getStepDefinition(workflowId, stepId);
  if (!step) {
    return {
      deviation: false,
      reason: 'unknown_workflow_or_step',
      prompt_key: null
    };
  }

  const mappedField = mapDraftToField(workflowId, stepId, draftText);

  if (mappedField && !step.collects.includes(mappedField)) {
    return {
      deviation: true,
      reason: 'field_outside_current_step',
      prompt_key: step.prompt_key,
      expected_field: mappedField
    };
  }

  const requiredConfirmations = step.required_confirmations || [];
  for (const confirmation of requiredConfirmations) {
    const hasConfirmation = confirmations.includes(confirmation) || confirmedQuestions.includes(confirmation);
    if (!hasConfirmation) {
      return {
        deviation: true,
        reason: 'missing_required_confirmation',
        prompt_key: step.prompt_key,
        expected_confirmation: confirmation
      };
    }
  }

  for (const field of step.collects) {
    const occurrences = countOccurrences(draftText, field);
    if (occurrences > 1 && confirmedFields.includes(field)) {
      return {
        deviation: true,
        reason: 'repeated_confirmed_question',
        prompt_key: step.prompt_key,
        repeated_field: field,
        occurrences
      };
    }
  }

  return {
    deviation: false,
    reason: 'ok',
    prompt_key: step.prompt_key
  };
}

function repairDraft(input) {
  const payload = input || {};
  const workflowId = payload.workflow_id;
  const stepId = payload.step_id;
  const draft = payload.draft || {};
  const draftText = draft.text || payload.draft_text || '';
  const confirmedFields = Array.isArray(payload.confirmed_fields) ? payload.confirmed_fields : [];
  const confirmedQuestions = Array.isArray(payload.confirmed_questions) ? payload.confirmed_questions : [];
  const confirmations = Array.isArray(payload.confirmations) ? payload.confirmations : [];

  const step = getStepDefinition(workflowId, stepId);
  if (!step) {
    return {
      repaired: false,
      reason: 'unknown_workflow_or_step',
      prompt_key: null,
      draft: draft
    };
  }

  const mappedField = mapDraftToField(workflowId, stepId, draftText);

  if (mappedField && !step.collects.includes(mappedField)) {
    return {
      repaired: true,
      reason: 'field_outside_current_step',
      prompt_key: step.prompt_key,
      expected_field: mappedField,
      draft: {
        ...draft,
        text: step.prompt_key
      }
    };
  }

  const requiredConfirmations = step.required_confirmations || [];
  for (const confirmation of requiredConfirmations) {
    const hasConfirmation = confirmations.includes(confirmation) || confirmedQuestions.includes(confirmation);
    if (!hasConfirmation) {
      return {
        repaired: true,
        reason: 'missing_required_confirmation',
        prompt_key: step.prompt_key,
        expected_confirmation: confirmation,
        draft: {
          ...draft,
          text: step.prompt_key
        }
      };
    }
  }

  for (const field of step.collects) {
    const occurrences = countOccurrences(draftText, field);
    if (occurrences > 1 && confirmedFields.includes(field)) {
      return {
        repaired: true,
        reason: 'repeated_confirmed_question',
        prompt_key: step.prompt_key,
        repeated_field: field,
        occurrences,
        draft: {
          ...draft,
          text: step.prompt_key
        }
      };
    }
  }

  return {
    repaired: false,
    reason: 'ok',
    prompt_key: step.prompt_key,
    draft: draft
  };
}

function writeReceipt(receiptPath, receipt) {
  const absolutePath = path.resolve(receiptPath);
  const directory = path.dirname(absolutePath);
  if (!fs.existsSync(directory)) {
    fs.mkdirSync(directory, { recursive: true });
  }
  fs.writeFileSync(absolutePath, JSON.stringify(receipt, null, 2), 'utf8');
}

function runGuardianCheck(input, options) {
  const opts = options || {};
  const result = detectWorkflowDeviation(input);
  const receipt = {
    check: 'workflow_deviation',
    workflow_id: input && input.workflow_id ? input.workflow_id : null,
    step_id: input && input.step_id ? input.step_id : null,
    deviation: result.deviation,
    reason: result.reason,
    prompt_key: result.prompt_key || null,
    timestamp: new Date().toISOString()
  };
  if (opts.receipt_path) {
    writeReceipt(opts.receipt_path, receipt);
  }
  return result;
}

module.exports = {
  WORKFLOW_FIELD_MAP,
  normalizeText,
  getWorkflowDefinition,
  getStepDefinition,
  mapDraftToField,
  countOccurrences,
  detectWorkflowDeviation,
  repairDraft,
  writeReceipt,
  runGuardianCheck
};