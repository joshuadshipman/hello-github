'use strict';

/**
 * TRIO TITLE-SLIDE & HIGH-IMPACT CTA SCRIPTING ENGINE (SERIES C & SERIES D)
 * =========================================================================
 * Synthesizes Trio & 5-Advisor LLM Council Research on:
 *   1. McKinsey Action-Title & Horizontal Flow Logic ("So What?" Answer-First Headlines)
 *   2. Minto Pyramid Principle + Hormozi Value Equation (Dream Outcome x Likelihood / Time Delay x Effort)
 *   3. Behavioral CTA Friction Removal (Call-To-Value vs. Call-To-Work + Micro-Whisper Risk Reversal)
 *   4. Media Ad Script Conversion (0-3s Title-Slide Hook -> 3-15s MECE Proof Beats -> 15-20s QR/Phone CTA)
 *   5. Canonical Brand DNA Enforcement (Directive E2/E4: Midnight/Royal Blue of Headset #0F1E4A/#131F47,
 *      Periwinkle Accent #4F6BD8/#93ADFF, Cool Slate #CFD8E8/#DCE4F2, Website Brand Font Georgia/'Cormorant Garamond')
 */

const BANNED_WEAK_SLIDE_TITLES = Object.freeze([
  'overview',
  'product overview',
  'company overview',
  'introduction',
  'about us',
  'features',
  'our features',
  'pricing',
  'agenda',
  'background',
  'summary',
  'conclusion',
  'next steps',
  'q&a',
  'questions',
]);

const BANNED_WEAK_CTA_PHRASES = Object.freeze([
  'submit',
  'sign up',
  'contact us',
  'contact sales',
  'learn more',
  'click here',
  'buy now',
  'read more',
]);

const STRONG_ACTION_VERBS = Object.freeze([
  'capture',
  'captures',
  'eliminate',
  'eliminates',
  'recover',
  'recovers',
  'audit',
  'audits',
  'cut',
  'cuts',
  'accelerate',
  'accelerates',
  'deploy',
  'deploys',
  'book',
  'books',
  'convert',
  'converts',
  'answer',
  'answers',
  'light',
  'lights',
  'prove',
  'proves',
  'save',
  'saves',
  'double',
  'doubles',
  'replace',
  'replaces',
  'automate',
  'automates',
  'deliver',
  'delivers',
  'leave',
  'leaves',
  'grade',
  'grades',
  'cost',
  'costs',
  'standardize',
  'standardizes',
  'boost',
  'boosts',
  'text',
  'texts',
  'hear',
  'launch',
  'calculate',
  'download',
  'call',
  'test',
]);

const CANONICAL_BRAND_STYLE = Object.freeze({
  midnightHeadsetHex: '#0F1E4A',
  midnightDeepHex: '#131F47',
  periwinkleAccentHex: '#4F6BD8',
  periwinkleLightHex: '#93ADFF',
  coolSlateCanvasHex: '#CFD8E8',
  coolSlateCardHex: '#DCE4F2',
  brandNameFontFamily: "Georgia, 'Cormorant Garamond', 'Times New Roman', serif",
  uiBodyFontFamily: "'Plus Jakarta Sans', 'Inter', system-ui, sans-serif",
});

/**
 * Scores and validates a Title Slide or Action-Title Headline.
 * Enforces:
 *   - Zero passive topic labels ("Overview", "Features", etc.)
 *   - 6 to 22 words for crisp 50ms-to-3s executive scan
 *   - Presence of an active transformation verb
 *   - Presence of a quantified metric/number/time/percentage/dollar proof
 */
function evaluateTitleSlideHeadline(headline = '') {
  const raw = String(headline || '').trim();
  const lower = raw.toLowerCase();
  const violations = [];

  if (!raw) {
    return { valid: false, score: 0, violations: ['EMPTY_HEADLINE'] };
  }

  if (BANNED_WEAK_SLIDE_TITLES.includes(lower)) {
    violations.push(`BANNED_TOPIC_LABEL_TITLE:${lower}`);
  }

  const words = raw.split(/\s+/).filter(Boolean);
  if (words.length < 6) {
    violations.push('HEADLINE_TOO_SHORT_FOR_ACTION_TITLE_MIN_6_WORDS');
  }
  if (words.length > 24) {
    violations.push('HEADLINE_TOO_VERBOSE_MAX_24_WORDS');
  }

  const hasActionVerb = words.some((w) => STRONG_ACTION_VERBS.includes(w.toLowerCase().replace(/[^a-z]/g, '')));
  if (!hasActionVerb) {
    violations.push('MISSING_ACTIVE_TRANSFORMATION_VERB');
  }

  const hasQuantifiedMetric = /(\$?\d[\d,.]*\s*(%|x|k|m|s|sec|second|seconds|min|minutes|hr|hours|day|days|mo|month|year|ring|calls|jobs|claims)?|\b1st ring\b|\b24\/7\b|\b100%\b|\bsixty seconds\b|\bten\b)/i.test(raw);
  if (!hasQuantifiedMetric) {
    violations.push('MISSING_QUANTIFIED_PROOF_OR_TIME_ANCHOR');
  }

  const score = Math.max(0, 100 - violations.length * 25);
  return {
    valid: violations.length === 0,
    score,
    wordCount: words.length,
    hasActionVerb,
    hasQuantifiedMetric,
    violations,
  };
}

/**
 * Scores and validates a High-Impact CTA Line + Friction-Removal Micro-Whisper.
 * Enforces:
 *   - Call-To-Value (what the buyer gets) rather than Call-To-Work ("Submit", "Sign Up")
 *   - Time-to-Value or Immediate Payoff anchor
 *   - Micro-Whisper risk reversal below the CTA button
 *   - Canonical domain isolation (never .vercel.app)
 */
function evaluateHighImpactCta(ctaSpec = {}) {
  const buttonText = String(ctaSpec.buttonText || '').trim();
  const microWhisper = String(ctaSpec.microWhisper || '').trim();
  const targetUrlOrPhone = String(ctaSpec.targetUrlOrPhone || '').trim();
  const violations = [];

  if (!buttonText) {
    violations.push('CTA_BUTTON_TEXT_EMPTY');
  }

  const lowerBtn = buttonText.toLowerCase();
  if (BANNED_WEAK_CTA_PHRASES.includes(lowerBtn)) {
    violations.push(`BANNED_CALL_TO_WORK_CTA:${lowerBtn}`);
  }

  const hasValuePayoff = /(hear|launch|calculate|download|call|test|see|audit|recover|unlock|start|get|claim|book)/i.test(buttonText);
  if (!hasValuePayoff) {
    violations.push('CTA_MISSING_IMMEDIATE_VALUE_VERB');
  }

  const hasTimeOrSpecificity = /(\d+|live|instant|60-second|60s|1st ring|free|demo|roi|469|972|now)/i.test(buttonText);
  if (!hasTimeOrSpecificity) {
    violations.push('CTA_MISSING_TIME_TO_VALUE_OR_SPECIFICITY_ANCHOR');
  }

  if (!microWhisper || microWhisper.split(/\s+/).length < 4) {
    violations.push('CTA_MISSING_FRICTION_REMOVAL_MICRO_WHISPER');
  }

  if (/\.vercel\.app/i.test(targetUrlOrPhone)) {
    violations.push('LAW_T1_14_BANNED_VERCEL_APP_SALES_LINK_IN_CTA');
  }

  const score = Math.max(0, 100 - violations.length * 25);
  return {
    valid: violations.length === 0,
    score,
    violations,
  };
}

/**
 * Generates deterministic, production-ready Title Slide + Action-Title Deck + Media Ad Script
 * packages for Series C Claims (AIAgentAngel.com), Series C Trades (AgentAngel.io), and Series D Products (AgentAngel.io).
 */
function generateCanonicalTitleAndCtaScriptPackage(seriesKey = 'SERIES_C_CLAIMS') {
  const key = String(seriesKey || '').toUpperCase();

  if (key === 'SERIES_C_CLAIMS') {
    return {
      seriesKey: 'SERIES_C_CLAIMS',
      domain: 'aiagentangel.com',
      brandStyle: CANONICAL_BRAND_STYLE,
      wordmarkSpec: {
        aiColor: '#4F6BD8',
        agentAngelColorOnSlate: '#0F1E4A',
        agentAngelColorOnMidnight: '#FFFFFF',
        fontFamily: CANONICAL_BRAND_STYLE.brandNameFontFamily,
        alwaysTaglineColor: '#4F6BD8',
      },
      titleSlide: {
        eyebrow: 'FOR INSURANCE CARRIERS & TPAs · TX §4101 PRELIMINARY RECORD CONDUIT',
        headline: 'AI Agent Angel Lights Up On The 1st Ring To Capture 100% Of CAT FNOL Claims And Audit 100% Of Calls',
        subheadline: 'Replace 2%–6% random manual QA sampling with 100% automated 108-rule AxiRate™ auditing and mid-call SMS photo capture.',
        twoLineAlwaysTagline: ['Always There · Always Listening', 'Always Helpful · 24/7/365'],
      },
      horizontalActionTitles: [
        'Manual 2% Call Sampling Leaves 94% Of Carrier Compliance And Leakage Risk Invisible',
        'Sub-Second Bilingual Voice Intake Captures 100% Of Peak Storm FNOL Calls On The 1st Ring',
        'Mid-Call 5-Second SMS Photo Upload Delivers Preliminary ACORD Packets In Under 60 Seconds',
        'AxiRate Grades 100% Of Human And AI Calls Across 108 Rules To Cut Supervision Hours By 68%',
      ],
      primaryCta: {
        buttonText: 'Hear The Live 60-Second FNOL Claims Demo At (469) 916-6767',
        microWhisper: '24/7 Live Carrier Sandbox · Zero Hold Time · Texas Insurance Code §4101 Compliant Preliminary Record',
        targetUrlOrPhone: 'https://aiagentangel.com/#live-demo-469-916-6767',
      },
      mediaAdScript20s: {
        hook0to3s: 'AI Agent Angel lights up on the 1st ring to take CAT FNOL claims 24/7, 365 days a year.',
        proof3to15s: 'While manual QA only checks 2% to 6% of calls, AxiRate audits 100% of calls across 108 rules and texts a 5-second photo link mid-call.',
        cta15to20s: 'Scan the QR code or call (469) 916-6767 now to test live 1st-ring FNOL intake in 60 seconds.',
      },
    };
  }

  if (key === 'SERIES_C_TRADES') {
    return {
      seriesKey: 'SERIES_C_TRADES',
      domain: 'agentangel.io',
      brandStyle: CANONICAL_BRAND_STYLE,
      wordmarkSpec: {
        agentColor: '#0F1E4A',
        angelColor: '#4F6BD8',
        fontFamily: CANONICAL_BRAND_STYLE.brandNameFontFamily,
        alwaysTaglineColor: '#4F6BD8',
      },
      titleSlide: {
        eyebrow: 'FOR LEAN PLUMBING, HVAC, ROOFING & ELECTRICAL CONTRACTORS',
        headline: 'Recover $7,794/Month In Missed On-The-Job Calls With Sub-Second AI Dispatch And 5-Second SMS Booking',
        subheadline: 'One saved $450 emergency dispatch job pays for 4.5 months of your 24/7 trade-specific AI receptionist.',
        twoLineAlwaysTagline: ['Always Answering · Always Booking', 'Always Dispatching · 24/7/365'],
      },
      horizontalActionTitles: [
        'Ten Missed Calls Per Week Cost Lean Trade Contractors $7,794 Every Month In Lost Jobs',
        'Trade-Specific AI Receptionist Answers In Under 1 Second And Texts A Booking Link In 5 Seconds',
        'AxiRate Call Center Pro Audits 100% Of CSR Dispatch Calls To Boost Booking Conversion By 34%',
        'Two-Tier Progressive ROI Calculator Proves 15x Monthly Payback Before You Spend A Dollar',
      ],
      primaryCta: {
        buttonText: 'Calculate Your Shop’s Missed-Call ROI & Hear Live Trade Demo Now',
        microWhisper: '5-Minute Call-Forwarding Setup · Keep Your Business Number · $99/Mo Starter Or $499/Mo Call Center Pro',
        targetUrlOrPhone: 'https://agentangel.io/plumbing#roi-calculator',
      },
      mediaAdScript20s: {
        hook0to3s: 'Missing just 10 calls a week while you are under a sink or on a roof costs your shop $7,794 a month.',
        proof3to15s: 'AgentAngel answers on the 1st ring, triages emergency jobs, and texts the homeowner a booking link in under 5 seconds.',
        cta15to20s: 'Tap now on AgentAngel.io to calculate your shop’s missed-call payback in 30 seconds.',
      },
    };
  }

  return {
    seriesKey: 'SERIES_D_EPRODUCT',
    domain: 'agentangel.io',
    brandStyle: CANONICAL_BRAND_STYLE,
    wordmarkSpec: {
      agentColor: '#0F1E4A',
      angelColor: '#4F6BD8',
      fontFamily: CANONICAL_BRAND_STYLE.brandNameFontFamily,
      alwaysTaglineColor: '#4F6BD8',
    },
    titleSlide: {
      eyebrow: 'SERIES D EXECUTIVE AI PLAYBOOKS & TURNKEY B2B SYSTEMS',
      headline: 'Deploy Production-Tested B2B AI Workflows And Compliance Kits In 15 Minutes For A Flat $29–$299',
      subheadline: 'Skip 120 hours of trial-and-error prompt engineering with deterministic, ready-to-run templates and SOPs.',
      twoLineAlwaysTagline: ['Always Actionable · Always Verified', 'Instant Digital Fulfillment'],
    },
    horizontalActionTitles: [
      'Fragmented Manual Prompts Cost B2B Teams 12+ Hours Weekly In Rework And Hallucinated Output',
      'Turnkey McKinsey-Structured SOP And Prompt Packs Standardize Execution Across Your Team In 15 Minutes',
      'Instant ZIP Delivery Saves $3,500+ In Outside Consulting Fees On Day One',
    ],
    primaryCta: {
      buttonText: 'Download The Turnkey 15-Minute AI Implementation Kit Instantly',
      microWhisper: 'Instant ZIP + Notion/Markdown Delivery · Zero Recurring Subscription · Production-Verified Templates',
      targetUrlOrPhone: 'https://agentangel.io/store',
    },
    mediaAdScript20s: {
      hook0to3s: 'Stop paying $5,000 for AI agency retainers when you can deploy the exact production workflow in 15 minutes.',
      proof3to15s: 'Each turnkey toolkit includes verified prompts, deterministic checklists, and McKinsey-grade ROI calculators.',
      cta15to20s: 'Download your instant B2B implementation kit at AgentAngel.io today.',
    },
  };
}

module.exports = {
  BANNED_WEAK_SLIDE_TITLES,
  BANNED_WEAK_CTA_PHRASES,
  CANONICAL_BRAND_STYLE,
  evaluateTitleSlideHeadline,
  evaluateHighImpactCta,
  generateCanonicalTitleAndCtaScriptPackage,
};
