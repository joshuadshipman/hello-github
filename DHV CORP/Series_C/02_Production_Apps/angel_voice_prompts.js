/**
 * angel_voice_prompts.js
 *
 * QA audit and auto-improvement utility for AgentAngel.io voice specialist prompts.
 * Supports HVAC (AgentAngel.io-SPEC-HVAC-01), Plumbing (AgentAngel.io-SPEC-PLUMB-01),
 * Veterinary (AgentAngel.io-SPEC-VET-01), and General specialist vertical prompts.
 * Implements a heuristic scoring system and a deterministic improvement routine
 * when the score falls below the 75% threshold.
 *
 * UI aesthetic variables follow the "Liquid Glass & Chrome" design language.
 * All modules use CommonJS syntax for compatibility with the existing codebase.
 */

const fs = require('fs');
const path = require('path');

/**
 * UI aesthetic configuration – Liquid Glass & Chrome theme.
 * Consumed by front-end components for visual consistency.
 */
const UI_THEME = {
  // Base surface – semi-transparent glass effect
  surfaceColor: 'rgba(255, 255, 255, 0.85)',
  // Chrome-like highlight
  accentColor: '#00bcd4',
  // Electric Sapphire brand accent
  primarySapphire: '#3b82f6',
  deepNavy: '#172554',
  platinumBorder: '#e5e7eb',
  // Subtle blur for the glass effect
  blurAmount: '12px',
  // Rounded corners for a sleek look
  borderRadius: '8px',
  // Soft shadow to lift the element off the background
  boxShadow: '0 4px 12px rgba(0, 0, 0, 0.15)',
  // Font settings
  fontFamily: `'Inter', 'Roboto', 'Helvetica Neue', Arial, sans-serif`,
  fontSize: '14px',
  // Transition for interactive elements
  transition: 'all 0.2s ease-in-out'
};

/**
 * Vertical-specific configuration and dictionary mapping.
 */
const VERTICAL_CONFIGS = {
  hvac: {
    name: 'HVAC Specialist',
    rosterKey: 'AgentAngel.io-SPEC-HVAC-01',
    terms: ['hvac', 'air conditioning', 'heating', 'ventilation', 'furnace', 'thermostat', 'duct', 'cooling', 'heat pump', 'compressor', 'filter'],
    requiredTerms: ['hvac', 'heating', 'cooling', 'service'],
    assistMessage: 'Our certified HVAC technicians are ready to assist with heating and cooling emergency service.',
    filler: 'We prioritize your home comfort, energy efficiency, and indoor air quality.'
  },
  plumbing: {
    name: 'Plumbing Specialist',
    rosterKey: 'AgentAngel.io-SPEC-PLUMB-01',
    terms: ['plumbing', 'pipe', 'leak', 'drain', 'clog', 'water heater', 'faucet', 'toilet', 'sewer', 'valve', 'fixture'],
    requiredTerms: ['plumbing', 'technician', 'service'],
    assistMessage: 'Our licensed plumbing specialists are dispatched and ready to assist with repairs.',
    filler: 'We prioritize rapid emergency response and lasting professional repairs.'
  },
  claims: {
    name: 'Auto Claims Specialist',
    rosterKey: 'AgentAngel.io-SPEC-CLAIMS-01',
    terms: ['claim', 'loss', 'vehicle', 'collision', 'adjuster', 'acord', 'damage', 'photos', 'summary', 'police', 'coverage', 'intake'],
    requiredTerms: ['claim', 'loss', 'adjuster', 'summary'],
    assistMessage: 'AI Agent Angel is recording reported facts of loss for express carrier review under Texas Insurance Code Section 4101.',
    filler: 'We capture verified incident facts and dispatch real-time forensic photo links.',
    canonicalPrompts: {
      // D1 compliant: <10s host greeting with separate language option
      openGreeting: "Thank you for calling the Agent Angel Claims Demo line. I'm Matthew, your AI demo host. This call is recorded on an AI system. Say Spanish or press 2 for español. What is your name and company?",
      // DR-09 / DEMO-TOUR-01 compliant: sequenced dashboard tour triggerable from bot
      demoTour: "On your live dashboard, you will see three real-time streams: First, your ACORD 125 claim packet parsing live. Second, the AxiRate 108-point compliance scorecard checking plain language and fraud indicators. Third, our instant forensic photo upload verification.",
      // DR-17 compliant: summaryConfirm slot across all flows
      summaryConfirm: "To make sure I have all the facts accurate for your adjuster: you are reporting an incident that occurred in {LOCATION}. Your {VEHICLE} is currently {MOBILITY} at {VEHICLE_LOC}, with no injuries reported, and {POLICE_STATUS}. Did I capture all of those details accurately for your claim file?",
      // DR-15 compliant: single vehicle bypass inquiry
      otherVehicleAsk: "Was another vehicle involved in the collision?",
      // DR-16 compliant: direct vehicle location ask (no laundry list)
      vehicleLocationAsk: "Where is the vehicle located right now?",
      // DR-19 compliant: SSML FNOL pronunciation
      fnolSsml: '<sub alias="First Notice of Loss">FNOL</sub>'
    }
  },
  veterinary: {
    name: 'Veterinary Specialist',
    rosterKey: 'AgentAngel.io-SPEC-VET-01',
    terms: ['animal', 'pet', 'veterinarian', 'clinic', 'diagnosis', 'treatment', 'symptom', 'vaccination', 'health', 'well-being'],
    requiredTerms: ['veterinarian', 'clinic', 'treatment'],
    assistMessage: 'Our veterinarians and clinic staff are ready to assist with compassionate care.',
    filler: 'We prioritize your pet’s health, comfort, and well-being.'
  },
  general: {
    name: 'Specialist Voice Core',
    rosterKey: 'AgentAngel.io-SPEC-CORE-01',
    terms: ['appointment', 'service', 'schedule', 'technician', 'intake', 'emergency', 'dispatch', 'support', 'specialist', 'quote'],
    requiredTerms: ['service', 'technician', 'schedule'],
    assistMessage: 'Our intake specialists are standing by 24/7 to dispatch assistance.',
    filler: 'We ensure prompt communication and professional service delivery.'
  }
};

/**
 * Spanish term equivalents per vertical, used to keep scorePrompt/resolveVertical
 * from penalizing a caller mid-code-switch (e.g. "necesito un tecnico de plomeria").
 */
const ES_TERMS = {
  hvac: ['aire acondicionado', 'calefaccion', 'calefacción', 'ventilacion', 'ventilación', 'horno', 'termostato', 'ducto', 'enfriamiento', 'compresor', 'filtro'],
  plumbing: ['plomeria', 'plomería', 'tuberia', 'tubería', 'fuga', 'desague', 'desagüe', 'calentador de agua', 'grifo', 'inodoro', 'valvula', 'válvula'],
  claims: ['reclamo', 'perdida', 'pérdida', 'vehiculo', 'vehículo', 'choque', 'ajustador', 'daño', 'fotos', 'resumen', 'policia', 'policía', 'cobertura'],
  veterinary: ['animal', 'mascota', 'veterinario', 'clinica', 'clínica', 'diagnostico', 'diagnóstico', 'tratamiento', 'sintoma', 'síntoma', 'vacuna', 'salud'],
  general: ['cita', 'servicio', 'horario', 'tecnico', 'técnico', 'emergencia', 'despacho', 'soporte', 'especialista', 'cotizacion', 'cotización']
};

/** Common Spanish function words/phrases used to flag EN/ES code-switching. */
const ES_SIGNAL_WORDS = ['hola', 'gracias', 'si', 'sí', 'por favor', 'español', 'necesito', 'ayuda', 'buenos dias', 'buenas tardes', 'perdon', 'perdón', 'disculpe', 'numero', 'número', 'quiero', 'gusta', 'puedo', 'esta', 'está'];

/** Disfluency/noise tokens stripped when normalizing interrupted or noisy-roadside speech. */
const DISFLUENCY_PATTERN = /\b(uh+|um+|erm+|uhh+|umm+|like|you know|i mean)\b/gi;
const NOISE_TAG_PATTERN = /\[(inaudible|noise|static|crosstalk|unintelligible|background noise|car horn|wind)\]/gi;
const CORRECTION_MARKER_PATTERN = /\b(no wait|sorry|i mean|actually|correction|let me correct that|scratch that|my bad)\b/gi;

/** SMB price-objection phrases a buyer/caller may raise mid-call. */
const PRICE_OBJECTION_PHRASES = [
  'too expensive', "that's too much", 'too much money', 'cheaper', 'competitor', 'quote elsewhere',
  'can you do better', 'out of budget', 'lower price', 'better deal', 'price is high', "can't afford"
];

/**
 * Strip disfluencies, filler words, stutters, and bracketed noise tags from a
 * raw caller utterance so downstream scoring sees clean text. Handles
 * interrupted speech and noisy roadside audio transcripts.
 *
 * @param {string} utterance
 * @returns {string}
 */
function sanitizeInterruptedSpeech(utterance) {
  if (!utterance || typeof utterance !== 'string') return '';
  let clean = utterance
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]+/g, ' ')
    .replace(NOISE_TAG_PATTERN, ' ')
    .replace(DISFLUENCY_PATTERN, ' ')
    // collapse immediate word stutters like "I I I need" -> "I need"
    .replace(/\b(\w+)([\s,-]+\1\b){1,}/gi, '$1')
    .replace(/[-—]{1,2}/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return clean;
}

/**
 * Resolve the intended digit sequence from an utterance containing mid-sentence
 * self-corrections (e.g. "five five five, no wait, five five six"). Caller
 * corrections are spoken in order, so the digit group following the last
 * correction marker wins; if no marker is present, the last digit group wins.
 *
 * @param {string} utterance
 * @returns {string} The resolved digit string (digits only), or '' if none found.
 */
function resolveCorrectedDigits(utterance) {
  if (!utterance || typeof utterance !== 'string') return '';
  const markerIndex = (() => {
    let lastIndex = -1;
    let match;
    const re = new RegExp(CORRECTION_MARKER_PATTERN.source, 'gi');
    while ((match = re.exec(utterance)) !== null) lastIndex = match.index + match[0].length;
    return lastIndex;
  })();

  const searchText = markerIndex >= 0 ? utterance.slice(markerIndex) : utterance;
  const digitGroups = searchText.match(/\d[\d\s.-]*\d|\d/g) || [];
  if (digitGroups.length === 0) {
    const fallbackGroups = utterance.match(/\d[\d\s.-]*\d|\d/g) || [];
    if (fallbackGroups.length === 0) return '';
    return fallbackGroups[fallbackGroups.length - 1].replace(/[\s.-]/g, '');
  }
  return digitGroups[digitGroups.length - 1].replace(/[\s.-]/g, '');
}

/**
 * Detect EN/ES code-switching within a single utterance.
 *
 * @param {string} utterance
 * @returns {{isCodeSwitched: boolean, matchedSpanish: string[]}}
 */
function detectCodeSwitch(utterance) {
  if (!utterance || typeof utterance !== 'string') return { isCodeSwitched: false, matchedSpanish: [] };
  const lower = utterance.toLowerCase();
  const matchedSpanish = ES_SIGNAL_WORDS.filter(word => lower.includes(word));
  const hasEnglish = /[a-z]/i.test(utterance.replace(new RegExp(ES_SIGNAL_WORDS.join('|'), 'gi'), ''));
  return { isCodeSwitched: matchedSpanish.length > 0 && hasEnglish, matchedSpanish };
}

/**
 * Detect an SMB price objection raised mid-call (e.g. buyer pushing back on
 * cost before booking).
 *
 * @param {string} utterance
 * @returns {{isObjection: boolean, matchedPhrase: string|null}}
 */
function detectPriceObjection(utterance) {
  if (!utterance || typeof utterance !== 'string') return { isObjection: false, matchedPhrase: null };
  const lower = utterance.toLowerCase();
  const matchedPhrase = PRICE_OBJECTION_PHRASES.find(phrase => lower.includes(phrase)) || null;
  return { isObjection: Boolean(matchedPhrase), matchedPhrase };
}

/**
 * Resolve vertical key from hint (rosterKey or vertical string) or prompt content.
 *
 * @param {string} prompt - The raw voice prompt text.
 * @param {string} [hint] - Optional rosterKey or vertical identifier.
 * @returns {string} Vertical key ('claims', 'hvac', 'plumbing', 'veterinary', or 'general').
 */
function resolveVertical(prompt, hint) {
  if (hint && typeof hint === 'string') {
    const lowerHint = hint.toLowerCase();
    if (lowerHint.includes('claim') || lowerHint.includes('fnol') || lowerHint.includes('acord')) return 'claims';
    if (lowerHint.includes('hvac')) return 'hvac';
    if (lowerHint.includes('plumb')) return 'plumbing';
    if (lowerHint.includes('vet') || lowerHint.includes('pet') || lowerHint.includes('animal')) return 'veterinary';
    if (VERTICAL_CONFIGS[lowerHint]) return lowerHint;
  }
  if (!prompt || typeof prompt !== 'string') return 'general';
  const lower = prompt.toLowerCase();
  if (/claim|fnol|acord|adjuster|deductible/i.test(lower)) return 'claims';
  if (/hvac|air condition|heating|furnace|thermostat|cooling/i.test(lower)) return 'hvac';
  if (/plumb|pipe|leak|drain|water heater|faucet|sewer/i.test(lower)) return 'plumbing';
  if (/vet|pet|animal|clinic|vaccin/i.test(lower)) return 'veterinary';
  return 'general';
}

/**
 * Heuristic scoring function for a specialist voice prompt.
 * Returns a score between 0 and 100.
 *
 * Scoring criteria (weighted):
 *   - Presence of key vertical domain terms (30 pts)
 *   - Prompt length (ideal 80-150 characters) (20 pts)
 *   - Readability (simple sentence structure, avg words <= 12) (20 pts)
 *   - Tone appropriateness (friendly, polite, professional) (30 pts)
 *
 * @param {string} prompt - The raw voice prompt text.
 * @param {string} [verticalHint] - Optional vertical key or rosterKey.
 * @returns {number} Score in the range [0, 100].
 */
function scorePrompt(prompt, verticalHint) {
  if (!prompt || typeof prompt !== 'string') return 0;

  const lower = prompt.toLowerCase();
  const vertKey = resolveVertical(prompt, verticalHint);
  const config = VERTICAL_CONFIGS[vertKey] || VERTICAL_CONFIGS.general;

  // 1. Vertical domain terms (English + Spanish, so code-switched callers aren't penalized)
  const terms = config.terms;
  const esTerms = ES_TERMS[vertKey] || ES_TERMS.general;
  const termMatches = terms.filter(term => lower.includes(term)).length
    + esTerms.filter(term => lower.includes(term)).length;
  const termScore = Math.min((termMatches / Math.max(3, terms.length * 0.4)) * 30, 30);

  // 2. Length (ideal 80-150 characters)
  const length = prompt.length;
  let lengthScore = 0;
  if (length >= 80 && length <= 150) {
    lengthScore = 20;
  } else if (length < 80) {
    lengthScore = (length / 80) * 20;
  } else {
    lengthScore = Math.max(0, 20 - ((length - 150) / 150) * 20);
  }

  // 3. Readability – simple sentence count
  const sentences = prompt.split(/[.!?]/).filter(s => s.trim().length > 0);
  const avgWords = sentences.reduce((sum, s) => sum + s.trim().split(/\s+/).length, 0) / (sentences.length || 1);
  const readabilityScore = avgWords <= 12 ? 20 : Math.max(0, 20 - (avgWords - 12) * 2);

  // 4. Tone – presence of friendly words
  const friendlyWords = ['please', 'thank you', 'help', 'support', 'care', 'assist', 'welcome'];
  const friendlyMatches = friendlyWords.filter(word => lower.includes(word)).length;
  const toneScore = Math.min((friendlyMatches / 2) * 30, 30);

  // Total score
  const total = termScore + lengthScore + readabilityScore + toneScore;
  return Math.round(Math.min(total, 100));
}

/**
 * Deterministic improvement routine.
 * Adds missing vertical terms, ensures appropriate length, and injects a
 * polite closing if needed.
 *
 * @param {string} prompt - Original prompt.
 * @param {string} [verticalHint] - Optional vertical key or rosterKey.
 * @returns {string} Improved prompt.
 */
function improvePrompt(prompt, verticalHint) {
  let improved = (prompt || '').trim();
  const vertKey = resolveVertical(improved, verticalHint);
  const config = VERTICAL_CONFIGS[vertKey] || VERTICAL_CONFIGS.general;

  // Ensure polite closing
  if (!/please|thank you|assist/i.test(improved)) {
    improved = `${improved} Please let us know how we can assist you today.`;
  }

  // Append missing required vertical terms
  const requiredTerms = config.requiredTerms;
  const lower = improved.toLowerCase();
  const missing = requiredTerms.filter(term => !lower.includes(term));
  if (missing.length > 0) {
    const addition = ` ${config.assistMessage}`;
    if (!improved.includes(config.assistMessage)) {
      improved = `${improved} ${addition}`;
    }
  }

  // Normalize spaces
  improved = improved.replace(/\s+/g, ' ').trim();

  // Adjust length
  if (improved.length > 150) {
    improved = improved.slice(0, 147) + '...';
  } else if (improved.length < 80) {
    improved = `${improved} ${config.filler}`;
    if (improved.length > 150) {
      improved = improved.slice(0, 147) + '...';
    }
  }

  // Capitalize first letter
  improved = improved.charAt(0).toUpperCase() + improved.slice(1);

  return improved;
}

/**
 * Main audit function.
 * Returns an object containing the original prompt, its score, and the
 * improved prompt (if applicable).
 *
 * @param {string} prompt - The voice specialist prompt.
 * @param {string} [verticalHint] - Optional vertical key or rosterKey.
 * @returns {{original:string, score:number, improved:string|null, newScore?:number, vertical:string}}
 */
function auditAndImprovePrompt(prompt, verticalHint) {
  // Pass 4 hardening: strip disfluencies/noise tags from adversarial multi-turn
  // transcripts before scoring, so interrupted/noisy caller speech doesn't
  // tank the heuristic score; the raw input is still returned as `original`.
  const sanitized = sanitizeInterruptedSpeech(prompt);
  const vertKey = resolveVertical(sanitized, verticalHint);
  const score = scorePrompt(sanitized, vertKey);
  if (score >= 75) {
    return { original: prompt, score, improved: null, vertical: vertKey };
  }
  const improved = improvePrompt(sanitized, vertKey);
  const newScore = scorePrompt(improved, vertKey);
  return { original: prompt, score, improved, newScore, vertical: vertKey };
}

/**
 * Convenience CLI execution.
 * Allows the script to be run directly with a file path argument.
 *
 * Example:
 *   node angel_voice_prompts.js ./my_prompt.txt [hvac|plumbing|veterinary]
 */
if (require.main === module) {
  const [, , inputPath, verticalArg] = process.argv;
  if (!inputPath) {
    console.error('Usage: node angel_voice_prompts.js <prompt_file_or_text> [vertical]');
    process.exit(1);
  }

  let rawPrompt = '';
  const absolutePath = path.resolve(inputPath);
  if (fs.existsSync(absolutePath)) {
    rawPrompt = fs.readFileSync(absolutePath, 'utf8');
  } else {
    rawPrompt = inputPath;
  }

  const result = auditAndImprovePrompt(rawPrompt, verticalArg);
  console.log('--- QA Audit Result ---');
  console.log(`Vertical: ${result.vertical}`);
  console.log(`Original Score: ${result.score}`);
  if (result.improved) {
    console.log(`Improved Score: ${result.newScore}`);
    console.log('Improved Prompt:');
    console.log(result.improved);
  } else {
    console.log('Prompt meets quality standards – no improvement needed.');
  }
}

/**
 * Exported API for other modules.
 */
module.exports = {
  UI_THEME,
  VERTICAL_CONFIGS,
  ES_TERMS,
  resolveVertical,
  scorePrompt,
  improvePrompt,
  auditAndImprovePrompt,
  sanitizeInterruptedSpeech,
  resolveCorrectedDigits,
  detectCodeSwitch,
  detectPriceObjection
};

// Adversarial failure vectors:
// 1. Score manipulation — an attacker could craft prompts that contain the required vertical keywords but remain nonsensical, inflating the score without improving actual quality.
// 2. Length truncation — the improvement routine may truncate essential information when the prompt exceeds 150 characters, potentially losing critical emergency dispatch advice.
// 3. Tone injection — appending generic friendly phrases could be abused to mask malicious content, leading callers to trust harmful instructions.
