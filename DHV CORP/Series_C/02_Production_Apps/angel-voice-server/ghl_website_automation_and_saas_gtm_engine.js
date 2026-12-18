'use strict';

/**
 * Series C & Series D — GoHighLevel Website Automation Blueprint (YTAPP-261101-852),
 * Rob Walling Stair-Step B2B SaaS GTM Playbook (YTAPP-261101-853 — Law T1.25d / T1.25g / T1.25h),
 * and Law T1.33 Multi-Model Zero-Spend Router (YTAPP-261101-850, 851, 854, 855)
 */

const REGULATED_VERTICALS = new Set(['claims', 'auto_fnol', 'tpa', 'insurance', 'texas_pi_legal']);

/**
 * Builds the GoHighLevel Website Automation Blueprint (YTAPP-261101-852)
 * enforcing Two-Domain Brand DNA isolation, <5s webchat-to-SMS bridge, and TCPA global STOP.
 */
function buildGhlWebsiteAutomationBlueprint(siteOpts = {}) {
  const businessName = String(siteOpts.businessName || 'Tyler Rapid Rooter Plumbing').trim();
  const vertical = String(siteOpts.vertical || 'plumbing').trim().toLowerCase();
  const city = String(siteOpts.city || 'Tyler').trim();
  const state = String(siteOpts.state || 'TX').trim().toUpperCase();
  const isRegulated = REGULATED_VERTICALS.has(vertical);
  const domain = isRegulated ? 'AIAgentAngel.com' : 'AgentAngel.io';

  return {
    schemaVersion: '2026.11.GHL-WEBSITE-AUTOMATION.v1',
    businessName,
    vertical,
    city,
    state,
    domain,
    palette: {
      navyCore: '#172554',
      royalSapphire: '#3B82F6',
      lightSurface: '#EEF0F4',
      panelWhite: '#FFFFFF'
    },
    recordType: 'Preliminary',
    statutoryDisclaimer: 'Record Type: Preliminary. Administrative intake and scheduling conduit only; non-adjudication per TX Insurance Code § 4101.001(a).',
    websiteAutomationTriggers: [
      {
        triggerId: 'hero_60s_callback_form',
        slaSeconds: 5,
        action: 'SEND_INSTANT_SMS_AND_INITIATE_WHISPER_BRIDGE_TO_ON_CALL_TECH',
        bilingualCopy: {
          en: `Hi from ${businessName} in ${city}! Every client deserves to be heard—we received your request and are connecting you now.`,
          es: `¡Hola de parte de ${businessName} en ${city}! Cada cliente merece ser escuchado—recibimos su solicitud y lo conectamos ahora.`
        }
      },
      {
        triggerId: 'missed_inbound_call_recovery',
        slaSeconds: 60,
        action: 'AUTO_TEXT_BACK_WITH_PHOTO_UPLOAD_LINK_D6'
      },
      {
        triggerId: 'tcpa_global_stop_listener',
        slaSeconds: 1,
        action: 'SUPPRESS_ALL_CHANNELS_VOICE_SMS_EMAIL_WEBCHAT',
        channels: ['voice', 'sms', 'email', 'webchat']
      }
    ]
  };
}

/**
 * Builds the Rob Walling Stair-Step B2B SaaS & Series D Add-On GTM Plan (YTAPP-261101-853)
 * enforcing Law T1.25d (DRAFT_ONLY_GATE_3), Law T1.25g (no synthetic/555 leads), and Law T1.25h (<5 employees, <250k metro).
 */
function buildRobWallingStairStepSaasGtmPlan(gtmOpts = {}) {
  const targetCity = String(gtmOpts.city || 'Wichita Falls').trim();
  const targetState = String(gtmOpts.state || 'TX').trim().toUpperCase();
  const employeeCount = Number(gtmOpts.employeeCount ?? 3);
  const metroPopulation = Number(gtmOpts.metroPopulation ?? 103000);
  const samplePhone = String(gtmOpts.samplePhone || '+19403221100').trim();
  const mxVerified = gtmOpts.mxVerified !== false;

  const hasSyntheticPhone = /\b555\b/.test(samplePhone);
  const lawT125gValid = mxVerified && !hasSyntheticPhone;
  const lawT125hValid = employeeCount > 0 && employeeCount < 5 && metroPopulation > 0 && metroPopulation < 250000;

  return {
    schemaVersion: '2026.11.SAAS-STAIR-STEP-GTM.v1',
    targetCity,
    targetState,
    employeeCount,
    metroPopulation,
    lawT125gValid,
    lawT125hValid,
    outboundGate: 'DRAFT_ONLY_GATE_3',
    stairStepTiers: [
      {
        step: 1,
        series: 'Series D',
        offerName: 'One-Time GHL Niche AI Snapshot & Prompt Pack',
        priceUsd: 49,
        billingModel: 'one_time_digital_download',
        channel: 'agentangel.io/dev + Gumroad'
      },
      {
        step: 2,
        series: 'Series C',
        offerName: 'Founding Design Partner 24/7 AI Receptionist + Missed-Call SMS',
        priceUsd: 100,
        billingModel: 'monthly_recurring_subscription',
        channel: 'AgentAngel.io (first 3 SMB partners)'
      },
      {
        step: 3,
        series: 'Series C',
        offerName: 'Call Center Pro + AxiRate™ 100% Call Auditing & Coaching',
        priceUsd: 499,
        billingModel: 'monthly_recurring_subscription',
        channel: 'AgentAngel.io & AIAgentAngel.com'
      }
    ]
  };
}

/**
 * Evaluates multi-model task routing under Law T1.2 ($0 default spend) and Law T1.33
 * (Ollama permanently OFFLINE / DISABLED since 2026-09-30 — never route or auto-start).
 */
function evaluateMultiModelZeroSpendRouter(routeOpts = {}) {
  const requestedEngine = String(routeOpts.requestedEngine || 'claude').trim().toLowerCase();
  const requiresShellOrFilesystem = Boolean(routeOpts.requiresShellOrFilesystem);

  if (requestedEngine === 'ollama') {
    return {
      allowed: false,
      blockedReason: 'LAW_T1_33_OLLAMA_PERMANENTLY_DISABLED_SINCE_2026_09_30',
      fallbackEngine: requiresShellOrFilesystem ? 'gemini' : 'groq',
      perRunSpendCapUsd: 0
    };
  }

  if (requiresShellOrFilesystem && (requestedEngine === 'groq' || requestedEngine === 'deepseek')) {
    return {
      allowed: false,
      blockedReason: 'SOVEREIGN_FLEET_LOCK_REMOTE_LLM_NO_SHELL_ACCESS',
      fallbackEngine: 'claude',
      perRunSpendCapUsd: 0
    };
  }

  return {
    allowed: true,
    selectedEngine: requestedEngine,
    ollamaDisabledSince: '2026-09-30',
    perRunSpendCapUsd: 0
  };
}

module.exports = {
  buildGhlWebsiteAutomationBlueprint,
  buildRobWallingStairStepSaasGtmPlan,
  evaluateMultiModelZeroSpendRouter
};
