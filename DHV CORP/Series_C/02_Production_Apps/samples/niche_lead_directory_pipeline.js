'use strict';

/**
 * niche_lead_directory_pipeline.js
 * ============================================================================
 * Cross-system workflow seam for DHV CORP/Series_C/02_Production_Apps/samples/
 * niche_lead_directory_sample.html.
 *
 * This module is the handoff boundary between the static niche lead
 * directory (scraped/curated HTML) and the downstream outreach systems:
 *   - webhook payload contract consumed by the outbound-call dispatcher
 *   - verify_prospect_gate (gates a lead for live outreach)
 *   - post-call 12-defect Groq/AxiRate flywheel trigger
 *   - Second Brain sync (deduped knowledge-base ingestion)
 * ============================================================================
 */

const NICHE_KEYWORDS = {
  roofing: ['roof'],
  hvac: ['hvac', 'heating', 'cooling', 'air condition'],
  plumbing: ['plumb'],
};

function parseLeadDirectory(html) {
  if (typeof html !== 'string') {
    throw new TypeError('parseLeadDirectory requires an HTML string');
  }
  const leads = [];
  const blockRe = /<div class="biz"([^>]*)>([\s\S]*?)<\/div>/g;
  let block;
  while ((block = blockRe.exec(html)) !== null) {
    const chunk = block[2];
    const name = (chunk.match(/<h2>([\s\S]*?)<\/h2>/) || [, ''])[1].trim();
    const website = (chunk.match(/<a href="([^"]*)">/) || [, ''])[1].trim();
    const niche = (chunk.match(/data-niche="([^"]*)"/) || [, ''])[1].trim();
    const pain = (chunk.match(/<p class="pain">([\s\S]*?)<\/p>/) || [, ''])[1].trim();
    const contactMatch = chunk.match(/contact:\s*([^<\s][^<]*)/);
    const contact = contactMatch ? contactMatch[1].trim() : null;
    const leadId = (block[0].match(/data-lead-id="([^"]*)"/) || [, null])[1];
    const webhookEvent = (block[0].match(/data-webhook-event="([^"]*)"/) || [, null])[1];
    const flywheelDefect = (block[0].match(/data-flywheel-defect="([^"]*)"/) || [, null])[1];
    const declaredGate = (block[0].match(/data-verify-prospect-gate="([^"]*)"/) || [, null])[1];
    const declaredSync = (block[0].match(/data-second-brain-sync="([^"]*)"/) || [, null])[1];
    leads.push({
      name, website, niche, pain, contact,
      leadId, webhookEvent, flywheelDefect, declaredGate, declaredSync,
    });
  }
  return leads;
}

/**
 * Cross-service state transition contract: a lead may only declare
 * data-second-brain-sync="synced" once its data-verify-prospect-gate has
 * declared "passed". Catches a producer that writes an out-of-order state
 * transition into the shared fixture/control-plane before it ever reaches
 * the live dispatcher.
 */
function validateDeclaredStateTransitions(leads) {
  const violations = [];
  for (const lead of leads) {
    if (lead.declaredSync === 'synced' && lead.declaredGate !== 'passed') {
      violations.push({ leadId: lead.leadId, reason: 'synced_before_gate_passed' });
    }
    const computed = verifyProspectGate(lead);
    const expectedGate = computed.status === 'verified' ? 'passed' : 'blocked';
    if (lead.declaredGate && lead.declaredGate !== expectedGate) {
      violations.push({ leadId: lead.leadId, reason: 'declared_gate_mismatch', expectedGate, declaredGate: lead.declaredGate });
    }
  }
  return violations;
}

function nicheMatchesName(lead) {
  const keywords = NICHE_KEYWORDS[lead.niche];
  if (!keywords) return false;
  const haystack = lead.name.toLowerCase();
  return keywords.some((kw) => haystack.includes(kw));
}

/**
 * verify_prospect_gate handoff: decides whether a lead may proceed to live
 * outreach. Never throws -- a bad/incomplete lead must degrade to a gated
 * status rather than crash the batch handoff to the dispatcher.
 */
function verifyProspectGate(lead) {
  if (!lead || !lead.name || !lead.website) {
    return { status: 'rejected', reason: 'missing_core_identity' };
  }
  if (!lead.niche || !nicheMatchesName(lead)) {
    return { status: 'rejected', reason: 'niche_mismatch' };
  }
  if (!lead.contact) {
    return { status: 'needs_contact_lookup', reason: 'no_contact_on_file' };
  }
  return { status: 'verified', reason: null };
}

/**
 * Webhook payload contract handed to the outbound-call dispatcher. Only
 * gate-verified leads are included; every lead (verified or not) is
 * reported in `gated` for observability so silently-dropped leads can be
 * audited rather than disappearing at the seam.
 */
function toWebhookPayload(leads) {
  const gated = leads.map((lead) => ({ lead, gate: verifyProspectGate(lead) }));
  return {
    event: 'niche_lead_directory.sync',
    leads: gated
      .filter((g) => g.gate.status === 'verified')
      .map((g) => ({
        name: g.lead.name,
        website: g.lead.website,
        niche: g.lead.niche,
        pain: g.lead.pain,
        contact: g.lead.contact,
      })),
    gated,
  };
}

/**
 * Post-call 12-defect Groq/AxiRate flywheel trigger: once a prospect's
 * scored call-defect count reaches the 12-defect threshold, the flywheel
 * must fire exactly once. Defensive against non-numeric/negative input so a
 * corrupt score from an upstream scorer never silently suppresses or
 * double-fires the flywheel.
 */
function flywheelDefectTrigger(defectCount) {
  const n = Number(defectCount);
  if (!Number.isFinite(n) || n < 0) {
    return { fired: false, reason: 'invalid_defect_count' };
  }
  return { fired: n >= 12, reason: null };
}

/**
 * Second Brain sync: dedupe by website domain so re-running the sync on an
 * overlapping directory snapshot never creates duplicate knowledge-base
 * entries.
 */
function secondBrainSync(leads) {
  const seen = new Set();
  const synced = [];
  for (const lead of leads) {
    let domain = null;
    try {
      domain = new URL(lead.website).hostname;
    } catch {
      continue; // unresolvable website can't be synced to Second Brain
    }
    if (seen.has(domain)) continue;
    seen.add(domain);
    synced.push({ domain, name: lead.name, niche: lead.niche });
  }
  return synced;
}

module.exports = {
  parseLeadDirectory,
  verifyProspectGate,
  validateDeclaredStateTransitions,
  toWebhookPayload,
  flywheelDefectTrigger,
  secondBrainSync,
};
