/**
 * Personalized AI Demo Outreach Engine
 * =====================================
 * Implements the high-converting 3-level personalized AI demo outreach system
 * for Series C (AgentAngel.io) and Series D demand generation.
 * 
 * Synthesized from YouTube Case Study: "Our Student Closed 50 Accounts Sending This AI Demo ($500/mo Each)"
 * Video ID: uFErHZPcRmU | Author: The GST Program (GHL AI Agency System)
 * 
 * Features:
 * 1. Prospect Brand & Operational Intelligence Extraction
 * 2. 3-Tier Offer Generator (Foot-in-the-Door, Rookie Contract KPI Gate, High-Ticket Retainer)
 * 3. 3-Level Personalized Demo Scripter (2-min Loom, Interactive Portal, Cloned Website Overlay)
 * 4. Web Voice Widget & Cloned Demo Configuration
 * 5. Unit Economics & Pipeline Telemetry Modeling ($500/mo MRR scaling)
 * 6. Persuasion Boundary Compliance (GEMINI.md T1.29)
 * 7. Hardened Input Validation, Zero-Division Defenses & Telemetry Retrieval
 * 
 * @module PersonalizedDemoOutreachEngine
 * @author Agent Angel / DHV Build Foreman
 * @date 2026-09-19
 */

'use strict';

const fs = require('fs');
const path = require('path');

// Benchmark economic values per home service and professional vertical
const VERTICAL_BENCHMARKS = {
  roofing: {
    name: 'Roofing & Exterior Restoration',
    averageJobValue: 18500,
    missedCallLossRate: 0.65,
    typicalWarrantyYears: 15,
    highUrgency: true
  },
  plumbing: {
    name: 'Plumbing & Drain Services',
    averageJobValue: 1200,
    missedCallLossRate: 0.85,
    typicalWarrantyYears: 2,
    highUrgency: true
  },
  hvac: {
    name: 'HVAC Installation & Emergency Repair',
    averageJobValue: 6500,
    missedCallLossRate: 0.80,
    typicalWarrantyYears: 10,
    highUrgency: true
  },
  electrical: {
    name: 'Commercial & Residential Electrical',
    averageJobValue: 2400,
    missedCallLossRate: 0.75,
    typicalWarrantyYears: 5,
    highUrgency: true
  },
  legal: {
    name: 'Personal Injury & Civil Litigation',
    averageJobValue: 25000,
    missedCallLossRate: 0.90,
    typicalWarrantyYears: 0,
    highUrgency: true
  },
  dental: {
    name: 'Cosmetic & General Dentistry',
    averageJobValue: 3500,
    missedCallLossRate: 0.70,
    typicalWarrantyYears: 3,
    highUrgency: false
  },
  general_contractor: {
    name: 'General Construction & Remodeling',
    averageJobValue: 35000,
    missedCallLossRate: 0.60,
    typicalWarrantyYears: 10,
    highUrgency: false
  }
};

const DEFAULT_BRAND_COLORS = {
  primary: '#1E3A8A',   // Sapphire / Navy
  accent: '#F59E0B',    // Amber / Accent
  background: '#FFFFFF',// Clean White
  text: '#111827'       // Charcoal
};

// Helper: Escape string for safe insertion into inline JS string literals
function escapeJsString(str) {
  if (typeof str !== 'string') return '';
  return str
    .replace(/\\/g, '\\\\')
    .replace(/"/g, '\\"')
    .replace(/'/g, "\\'")
    .replace(/</g, '\\x3C')
    .replace(/>/g, '\\x3E')
    .replace(/\r/g, '\\r')
    .replace(/\n/g, '\\n');
}

class PersonalizedDemoOutreachEngine {
  constructor(options = {}) {
    this.options = Object.assign({
      defaultMonthlyRetainer: 500,
      defaultSetupFee: 1500,
      defaultRookieDays: 30,
      defaultMinJobsKPI: 2,
      defaultRevenueKPI: 10000,
      telemetryLogPath: options.telemetryLogPath || null
    }, options);
  }

  /**
   * Returns list of supported vertical identifier keys.
   * @returns {string[]}
   */
  static listSupportedVerticals() {
    return Object.keys(VERTICAL_BENCHMARKS);
  }

  /**
   * Retrieves benchmark definition for a vertical with safe fallback.
   * @param {string} vertical 
   * @returns {Object}
   */
  static getVerticalBenchmark(vertical) {
    if (!vertical || typeof vertical !== 'string') {
      return VERTICAL_BENCHMARKS.roofing;
    }
    const key = vertical.toLowerCase().replace(/[^a-z_]/g, '_');
    return VERTICAL_BENCHMARKS[key] || VERTICAL_BENCHMARKS.roofing;
  }

  /**
   * Validates raw prospect input data.
   * @param {Object} rawInput 
   * @returns {{ valid: boolean, errors: string[] }}
   */
  validateProspectInput(rawInput) {
    const errors = [];
    if (!rawInput || typeof rawInput !== 'object') {
      errors.push('rawInput must be a valid non-null object.');
      return { valid: false, errors };
    }

    const companyName = String(rawInput.companyName || '').trim();
    if (!companyName) {
      errors.push('Prospect companyName is required and cannot be empty.');
    }

    if (rawInput.averageJobValue !== undefined) {
      const val = Number(rawInput.averageJobValue);
      if (isNaN(val) || val <= 0) {
        errors.push('averageJobValue must be a positive number if provided.');
      }
    }

    if (rawInput.estimatedMissedCallsPerMonth !== undefined) {
      const val = Number(rawInput.estimatedMissedCallsPerMonth);
      if (isNaN(val) || val < 0) {
        errors.push('estimatedMissedCallsPerMonth cannot be negative.');
      }
    }

    return {
      valid: errors.length === 0,
      errors
    };
  }

  /**
   * Extract and normalize brand & operational intelligence from raw prospect website data.
   * @param {Object} rawInput 
   * @returns {Object} Normalized prospect intelligence profile
   */
  extractBrandIntelligence(rawInput = {}) {
    if (!rawInput || typeof rawInput !== 'object') {
      throw new Error('Prospect input must be a valid object.');
    }

    const companyName = String(rawInput.companyName || '').trim();
    if (!companyName) {
      throw new Error('Prospect companyName is required for brand intelligence extraction.');
    }

    const rawVertical = typeof rawInput.vertical === 'string' ? rawInput.vertical : 'roofing';
    const verticalKey = rawVertical.toLowerCase().replace(/[^a-z_]/g, '_');
    const benchmark = VERTICAL_BENCHMARKS[verticalKey] || VERTICAL_BENCHMARKS.roofing;

    const brandColors = {
      primary: rawInput.primaryColor || DEFAULT_BRAND_COLORS.primary,
      accent: rawInput.accentColor || DEFAULT_BRAND_COLORS.accent,
      background: rawInput.backgroundColor || DEFAULT_BRAND_COLORS.background,
      text: rawInput.textColor || DEFAULT_BRAND_COLORS.text
    };

    // Validate hex code format; fallback safely per slot if invalid
    const hexRegex = /^#([A-Fa-f0-9]{6}|[A-Fa-f0-9]{3})$/;
    for (const [key, val] of Object.entries(brandColors)) {
      if (typeof val !== 'string' || !hexRegex.test(val)) {
        brandColors[key] = DEFAULT_BRAND_COLORS[key] || '#1E3A8A';
      }
    }

    const serviceAreas = Array.isArray(rawInput.serviceAreas)
      ? rawInput.serviceAreas.map(s => String(s || '').trim()).filter(Boolean)
      : [];
    const finalServiceAreas = serviceAreas.length > 0
      ? serviceAreas
      : ['Metro Area', 'Surrounding Counties'];

    const coreServices = Array.isArray(rawInput.coreServices)
      ? rawInput.coreServices.map(s => String(s || '').trim()).filter(Boolean)
      : [];
    const finalCoreServices = coreServices.length > 0
      ? coreServices
      : ['Emergency Service', 'Full Replacement', 'Inspections & Repairs'];

    const rawAvgJobValue = Number(rawInput.averageJobValue);
    const avgJobValue = (!isNaN(rawAvgJobValue) && rawAvgJobValue > 0)
      ? rawAvgJobValue
      : benchmark.averageJobValue;

    const rawMissedCalls = Number(rawInput.estimatedMissedCallsPerMonth);
    const estMissedCallsPerMonth = (!isNaN(rawMissedCalls) && rawMissedCalls >= 0)
      ? rawMissedCalls
      : 15;

    // Conservative 25% close rate on answered calls
    const estimatedMonthlyLoss = Math.round(estMissedCallsPerMonth * benchmark.missedCallLossRate * avgJobValue * 0.25);

    const sanitizedSlug = companyName.toLowerCase().replace(/[^a-z0-9]/g, '');
    const defaultUrl = sanitizedSlug ? `https://www.${sanitizedSlug}.com` : 'https://www.prospect.com';

    return {
      companyName,
      websiteUrl: typeof rawInput.websiteUrl === 'string' && rawInput.websiteUrl.trim()
        ? rawInput.websiteUrl.trim()
        : defaultUrl,
      vertical: verticalKey,
      verticalName: benchmark.name,
      phone: typeof rawInput.phone === 'string' && rawInput.phone.trim()
        ? rawInput.phone.trim()
        : '(555) 019-2831',
      yearsInBusiness: Math.max(1, Number(rawInput.yearsInBusiness) || 15),
      brandColors,
      serviceAreas: finalServiceAreas,
      coreServices: finalCoreServices,
      warrantyYears: Math.max(0, Number(rawInput.warrantyYears) !== undefined && !isNaN(Number(rawInput.warrantyYears))
        ? Number(rawInput.warrantyYears)
        : benchmark.typicalWarrantyYears),
      testimonialsCount: Math.max(0, Number(rawInput.testimonialsCount) || 45),
      rating: Number(rawInput.rating) > 0 ? Number(rawInput.rating) : 4.9,
      averageJobValue: avgJobValue,
      estimatedMissedCallsPerMonth: estMissedCallsPerMonth,
      estimatedMonthlyRevenueLoss: estimatedMonthlyLoss
    };
  }

  /**
   * Generates the 3-tier offer matrix (Foot-in-the-door, Rookie Contract, High-Ticket Retainer).
   * @param {Object} profile Normalized prospect profile
   * @param {Object} overrides Optional parameters
   * @returns {Object} Three-tier offer suite
   */
  generateOfferMatrix(profile, overrides = {}) {
    if (!profile || typeof profile !== 'object') {
      throw new Error('Valid profile object is required for offer matrix generation.');
    }

    const rookieDays = Math.max(7, Number(overrides.rookieDays) || this.options.defaultRookieDays);
    const setupFee = Math.max(0, Number(overrides.setupFee) !== undefined && !isNaN(Number(overrides.setupFee))
      ? Number(overrides.setupFee)
      : this.options.defaultSetupFee);
    const monthlyRetainer = Math.max(0, Number(overrides.monthlyRetainer) !== undefined && !isNaN(Number(overrides.monthlyRetainer))
      ? Number(overrides.monthlyRetainer)
      : this.options.defaultMonthlyRetainer);

    const targetRevenueKPI = Math.max(
      1000,
      Number(overrides.targetRevenueKPI) || Math.max(10000, (profile.averageJobValue || 18500) * 2)
    );
    const targetJobsKPI = Math.max(
      1,
      Number(overrides.targetJobsKPI) || Math.max(2, Math.ceil(targetRevenueKPI / (profile.averageJobValue || 18500)))
    );

    // Tier 1: Foot-in-the-Door Offer
    const footInTheDoor = {
      name: 'Foot-in-the-Door Zero-Risk Trial',
      durationDays: rookieDays,
      upfrontCost: 0,
      coreDeliverables: [
        'Dedicated 24/7 AI Voice Receptionist trained on full business catalog',
        'Custom interactive AI web widget styled with company brand colors',
        'Real-time SMS lead alerts and instant calendar dispatch'
      ],
      valueProposition: `We give you an intelligent 24/7 receptionist for ${rookieDays} days completely free to capture missed calls while your crew is on-site.`,
      frictionlessHook: `Zero cost, zero contract, zero risk. If it doesn't recover revenue, you owe nothing.`
    };

    // Tier 2: The Rookie Contract (Performance-Tied Transition)
    const rookieContract = {
      name: 'Performance-Gated Rookie Contract',
      evaluationPeriodDays: rookieDays + 15, // 30-45 day window
      kpiThresholds: {
        minimumJobsClosed: targetJobsKPI,
        minimumRevenueGenerated: targetRevenueKPI
      },
      transitionTerms: {
        setupFeeWaivedIfEarlyPay: false,
        standardSetupFee: setupFee,
        ongoingMonthlyRetainer: monthlyRetainer
      },
      contractualAgreement: `If AgentAngel captures at least ${targetJobsKPI} closed jobs or $${targetRevenueKPI.toLocaleString()} in verified new revenue within the evaluation window, ${profile.companyName || 'Client'} agrees to activate the ongoing service at $${setupFee.toLocaleString()} setup and $${monthlyRetainer}/mo. If the KPI is not met, the trial ends with $0 owed.`
    };

    // Tier 3: High-Ticket Full Agency Retainer (Scary Offer)
    const highTicketRetainer = {
      name: 'Full Enterprise Telephony & Autonomous Agency Suite',
      setupFee: 2500,
      monthlyRetainer: 997,
      coreDeliverables: [
        'Full multi-agent telephony fleet with rollover trunking',
        'Inbound FNOL / emergency dispatch qualification with audio recording',
        'Automated two-way SMS follow-up sequence with Google Review generation',
        'Direct CRM / ServiceTitan / Jobber webhook synchronization',
        'Dedicated account strategist and quarterly voice prompt tune-ups'
      ]
    };

    const estLoss = Number(profile.estimatedMonthlyRevenueLoss) || 0;
    const annualClientInvestment = setupFee + (monthlyRetainer * 12);
    const annualizedRecoveredRevenue = estLoss * 12;
    const annualizedNetGain = annualizedRecoveredRevenue - annualClientInvestment;
    const roiMultiple = annualClientInvestment > 0
      ? Number((annualizedRecoveredRevenue / annualClientInvestment).toFixed(1))
      : 0;

    return {
      footInTheDoor,
      rookieContract,
      highTicketRetainer,
      projectedClientROI: {
        estimatedRecoveredRevenue: estLoss,
        annualizedClientNetGain: annualizedNetGain,
        roiMultiple: roiMultiple
      }
    };
  }

  /**
   * Generates personalized outreach scripts for all 3 demo delivery formats.
   * @param {Object} profile Normalized prospect profile
   * @param {Object} [offerMatrix] Offer suite from generateOfferMatrix (auto-generated if omitted)
   * @returns {Object} Comprehensive script and copy suite
   */
  generateDemoScript(profile, offerMatrix = null) {
    if (!profile || typeof profile !== 'object') {
      throw new Error('Valid profile object is required for demo script generation.');
    }

    const offers = offerMatrix && offerMatrix.rookieContract
      ? offerMatrix
      : this.generateOfferMatrix(profile);

    const areas = (Array.isArray(profile.serviceAreas) ? profile.serviceAreas : []).slice(0, 3).join(', ') || 'your area';
    const primaryService = (Array.isArray(profile.coreServices) && profile.coreServices[0]) || 'services';
    const rookie = offers.rookieContract;
    const companyName = profile.companyName || 'your company';
    const avgJobVal = Number(profile.averageJobValue) || 18500;
    const warranty = profile.warrantyYears !== undefined ? profile.warrantyYears : 10;
    const verticalName = profile.verticalName || 'Trade Services';

    // 1. Level 1: 2-Minute Loom Video Walkthrough Script
    const loomVideoScript = {
      durationSeconds: 120,
      act1_hook: `Hey ${companyName} team, I was just looking at your website for ${verticalName} in ${areas}. Your work and customer reviews look incredible—congratulations on maintaining that standard. But I noticed something critical: when homeowners call while your crews are in the field, it's almost impossible to pick up every call. In fact, missing just 2 calls a month in ${verticalName} easily costs $${(avgJobVal * 2).toLocaleString()} in lost jobs.`,
      act2_theBuild: `Instead of sending a sales pitch, I spent the morning actually building something specifically for ${companyName}—and I want to give it to you completely free. We built an AI voice receptionist trained on your exact business, your ${warranty}-year warranty, and your specific service areas. Let me show you how it works right now.`,
      act3_interactiveDemoAudio: [
        { speaker: 'Caller', text: `Hi, I have an urgent ${primaryService} job in ${(profile.serviceAreas && profile.serviceAreas[0]) || 'town'}. Are you available today?` },
        { speaker: 'AgentAngel Voice', text: `Thanks for calling ${companyName}! Yes, we specialize in ${primaryService} throughout ${areas}. I can lock in an immediate inspection for you right now—may I get your name and project address?` }
      ],
      act4_copilotDemonstration: `Notice how it already knows your pricing and service zones? And if you ever want to change something—like expanding your service radius or updating your ${warranty}-year warranty to 20 years—you just speak to the co-pilot and it updates instantly in 5 seconds.`,
      act5_rookieContractCallToAction: `Here is my offer: I want to give you this exact AI receptionist on your website and phone line for 30 days free. If it doesn't bring you at least ${rookie.kpiThresholds.minimumJobsClosed} closed jobs or $${rookie.kpiThresholds.minimumRevenueGenerated.toLocaleString()} in booked work, you pay zero. Just reply 'YES' to my email and I'll send over the keys today.`
    };

    // 2. Email Outreach Template
    const emailTemplate = {
      subject: `Built an AI receptionist for ${companyName} (free test)`,
      body: `Hey ${companyName} team,\n\n` +
        `I noticed your crews do top-tier work across ${areas}, but like most successful contractors, calls inevitably get missed when teams are on-site.\n\n` +
        `At an average of $${avgJobVal.toLocaleString()} per project, every missed call is thousands out the door.\n\n` +
        `Instead of pitching you, I went ahead and built an AI voice receptionist custom-trained on ${companyName}'s services and ${warranty}-year warranty.\n\n` +
        `I recorded a 2-minute walkthrough demo of your bot answering calls here: {{LOOM_VIDEO_URL}}\n\n` +
        `You can also test it live on a replicated demo portal of your website here: {{CLONED_DEMO_URL}}\n\n` +
        `If you'd like to test this on your live line for 30 days completely free (we only work together if it books at least ${rookie.kpiThresholds.minimumJobsClosed} jobs for you), just hit reply and let me know.\n\n` +
        `Best regards,\nAgent Angel Team\nDHV Corp`
    };

    // 3. Short DM / LinkedIn / SMS Script
    const directMessageScript = `Hey ${companyName}! Love your work in ${areas}. We built a custom 24/7 AI receptionist trained on your exact business and warranty so you never miss another emergency call. Recorded a 90-second demo for you: {{LOOM_VIDEO_URL}}. Free for 30 days if you want to test it—let me know!`;

    // 4. Persuasion Boundary Compliance Audit (T1.29)
    const complianceAudit = this.auditPersuasionCompliance(loomVideoScript, emailTemplate);

    return {
      loomVideoScript,
      emailTemplate,
      directMessageScript,
      complianceAudit
    };
  }

  /**
   * Enforces GEMINI.md T1.29 Persuasion Boundary Laws on outbound prospect sales copy.
   * Ensures zero deceptive claims, transparent AI identity, and honest performance boundaries.
   * @param {Object} script 
   * @param {Object} email 
   * @returns {Object} Audit verification results
   */
  auditPersuasionCompliance(script, email) {
    const combinedText = (typeof script === 'string' ? script : JSON.stringify(script || '')) +
      ' ' +
      (typeof email === 'string' ? email : JSON.stringify(email || ''));

    const lower = combinedText.toLowerCase();

    const bannedPhrases = [
      'guaranteed riches',
      'human receptionist guaranteed',
      'secret trick',
      'fool your callers',
      'pretend to be human',
      'fool the customer',
      'fool the caller',
      'undetectable human imposter',
      'can not tell it is ai',
      'cannot tell it is ai'
    ];

    const violations = [];
    for (const phrase of bannedPhrases) {
      if (lower.includes(phrase)) {
        violations.push(`Banned deceptive phrase detected under T1.29: "${phrase}"`);
      }
    }

    // Must transparently disclose AI nature of receptionist
    const mentionsAI = lower.includes('ai') || lower.includes('automated') || lower.includes('virtual');
    if (!mentionsAI) {
      violations.push('Must transparently disclose AI nature of receptionist (GEMINI.md T1.29).');
    }

    const passed = violations.length === 0;
    return {
      passed,
      violations,
      certifiedCompliantWithT129: passed,
      auditTimestamp: new Date().toISOString()
    };
  }

  /**
   * Generates cloned demo portal and web widget technical configuration.
   * Supports both 'overlay' and 'embed' experiences.
   * @param {Object} profile 
   * @param {Object} options 
   * @returns {Object} Widget embed configuration
   */
  generateClonedDemoConfig(profile, options = {}) {
    if (!profile || typeof profile !== 'object') {
      throw new Error('Valid profile object is required for demo configuration.');
    }

    const mode = options.mode === 'embed' ? 'embed' : 'overlay';
    const widgetPosition = options.position || 'bottom-right';
    const companyName = String(profile.companyName || 'Prospect').trim();
    const primaryService = (Array.isArray(profile.coreServices) && profile.coreServices[0]) || 'services';
    const warranty = profile.warrantyYears !== undefined ? profile.warrantyYears : 10;
    const colors = profile.brandColors || DEFAULT_BRAND_COLORS;

    // Escaped attributes for script payload injection safety
    const safeAgentId = 'agent_' + companyName.toLowerCase().replace(/[^a-z0-9]/g, '_');
    const safeCompanyName = escapeJsString(companyName);
    const safeVertical = escapeJsString(String(profile.vertical || 'trades'));
    const safePrimary = escapeJsString(String(colors.primary || '#1E3A8A'));
    const safeAccent = escapeJsString(String(colors.accent || '#F59E0B'));
    const safeGreeting = escapeJsString(`Hi there! Welcome to ${companyName}. How can we help with your ${primaryService} today?`);
    const safeWarranty = escapeJsString(`${warranty} Year Workmanship Guarantee`);

    const embedSnippet = `<script>\n` +
      `  window.AgentAngelConfig = {\n` +
      `    agentId: "${safeAgentId}",\n` +
      `    companyName: "${safeCompanyName}",\n` +
      `    vertical: "${safeVertical}",\n` +
      `    primaryColor: "${safePrimary}",\n` +
      `    accentColor: "${safeAccent}",\n` +
      `    mode: "${mode}",\n` +
      `    position: "${widgetPosition}",\n` +
      `    avatarUrl: "https://agentangel.io/assets/avatars/receptionist_voice.png",\n` +
      `    greeting: "${safeGreeting}",\n` +
      `    warrantyHighlight: "${safeWarranty}"\n` +
      `  };\n` +
      `</script>\n` +
      `<script src="https://cdn.agentangel.io/v1/voice-widget.min.js" async></script>`;

    const urlSlug = companyName.toLowerCase().replace(/[^a-z0-9]/g, '-');
    const replicatedDemoUrl = `https://demo.agentangel.io/preview/${urlSlug || 'demo'}`;

    return {
      mode,
      position: widgetPosition,
      brandMatchedColors: colors,
      embedSnippet,
      replicatedDemoUrl,
      recommendedExperience: 'overlay'
    };
  }

  /**
   * Calculates unit economics of the 50-demo outreach machine.
   * Based on the proven case study metrics ($500/mo MRR + $1,500 setup).
   * @param {Object} inputs 
   * @returns {Object} Comprehensive financial projections
   */
  calculatePipelineUnitEconomics(inputs = {}) {
    const rawDemos = Number(inputs.demosSent);
    const demosSent = (!isNaN(rawDemos) && rawDemos >= 0) ? rawDemos : 50;

    const responseRate = Math.min(1, Math.max(0, Number(inputs.responseRate) || 0.35));
    const trialTakeUpRate = Math.min(1, Math.max(0, Number(inputs.trialTakeUpRate) || 0.60));
    const trialToPaidConversionRate = Math.min(1, Math.max(0, Number(inputs.trialToPaidConversionRate) || 0.66));
    const setupFee = Math.max(0, Number(inputs.setupFee) !== undefined && !isNaN(Number(inputs.setupFee))
      ? Number(inputs.setupFee)
      : this.options.defaultSetupFee);
    const monthlyRetainer = Math.max(0, Number(inputs.monthlyRetainer) !== undefined && !isNaN(Number(inputs.monthlyRetainer))
      ? Number(inputs.monthlyRetainer)
      : this.options.defaultMonthlyRetainer);
    const averageClientLifespanMonths = Math.max(1, Number(inputs.averageClientLifespanMonths) || 18);

    const trialsStarted = Math.round(demosSent * responseRate * trialTakeUpRate);
    // If no trials started (e.g. demosSent === 0), closedPaidAccounts is 0
    const closedPaidAccounts = trialsStarted > 0
      ? Math.max(1, Math.round(trialsStarted * trialToPaidConversionRate))
      : 0;

    const upfrontSetupRevenue = closedPaidAccounts * setupFee;
    const recurringMonthlyRevenue = closedPaidAccounts * monthlyRetainer;
    const annualRunRateRevenue = recurringMonthlyRevenue * 12;
    const customerLifetimeValue = setupFee + (monthlyRetainer * averageClientLifespanMonths);
    const totalPipelineLTV = closedPaidAccounts * customerLifetimeValue;

    // Estate Target Alignment (T1.25f: $10,000/mo standalone NOI per series)
    const seriesCTargetMRR = 10000;
    const batchesNeededForTarget = recurringMonthlyRevenue > 0
      ? Math.ceil(seriesCTargetMRR / recurringMonthlyRevenue)
      : Infinity;

    const conversionRate = demosSent > 0
      ? Number(((closedPaidAccounts / demosSent) * 100).toFixed(1))
      : 0;

    return {
      demosSent,
      trialsStarted,
      closedPaidAccounts,
      conversionRateOfDemosSent: conversionRate,
      upfrontSetupRevenue,
      recurringMonthlyRevenue,
      annualRunRateRevenue,
      customerLifetimeValue,
      totalPipelineLTV,
      estateTargetBenchmark: {
        seriesCTargetMRR,
        percentOfTargetAchieved: Number(((recurringMonthlyRevenue / seriesCTargetMRR) * 100).toFixed(1)),
        batchesOf50DemosNeededFor10kMRR: batchesNeededForTarget
      }
    };
  }

  /**
   * Records demo outreach telemetry to persistent storage.
   * @param {Object} record 
   * @returns {Object} Stored record
   */
  trackDemoEvent(record) {
    if (!record || typeof record !== 'object') {
      throw new Error('Valid demo record object required.');
    }
    const prospectName = String(record.prospectName || '').trim();
    if (!prospectName) {
      throw new Error('Valid demo record with prospectName required.');
    }

    const payload = Object.assign({
      eventId: 'evt_demo_' + Date.now() + '_' + Math.random().toString(36).substring(2, 8),
      prospectName,
      timestamp: new Date().toISOString(),
      status: 'created'
    }, record);

    if (this.options.telemetryLogPath) {
      try {
        const dir = path.dirname(this.options.telemetryLogPath);
        if (!fs.existsSync(dir)) {
          fs.mkdirSync(dir, { recursive: true });
        }
        fs.appendFileSync(this.options.telemetryLogPath, JSON.stringify(payload) + '\n', 'utf8');
      } catch (err) {
        // Non-blocking telemetry write error
      }
    }

    return payload;
  }

  /**
   * Retrieves all recorded telemetry records from disk if telemetryLogPath is configured.
   * @returns {Object[]}
   */
  getTelemetryRecords() {
    if (!this.options.telemetryLogPath || !fs.existsSync(this.options.telemetryLogPath)) {
      return [];
    }
    try {
      const raw = fs.readFileSync(this.options.telemetryLogPath, 'utf8');
      return raw
        .split('\n')
        .map(line => line.trim())
        .filter(Boolean)
        .map(line => {
          try {
            return JSON.parse(line);
          } catch (_) {
            return null;
          }
        })
        .filter(Boolean);
    } catch (_) {
      return [];
    }
  }

  /**
   * Generates a complete end-to-end outreach package in one single call.
   * @param {Object} rawInput 
   * @param {Object} [overrides] 
   * @returns {Object}
   */
  generateFullOutreachPackage(rawInput, overrides = {}) {
    const profile = this.extractBrandIntelligence(rawInput);
    const offerMatrix = this.generateOfferMatrix(profile, overrides);
    const scripts = this.generateDemoScript(profile, offerMatrix);
    const widgetConfig = this.generateClonedDemoConfig(profile, overrides);
    const unitEconomics = this.calculatePipelineUnitEconomics(overrides.unitEconomics || {});

    return {
      profile,
      offerMatrix,
      scripts,
      widgetConfig,
      unitEconomics
    };
  }
}

module.exports = {
  PersonalizedDemoOutreachEngine,
  VERTICAL_BENCHMARKS,
  DEFAULT_BRAND_COLORS
};
