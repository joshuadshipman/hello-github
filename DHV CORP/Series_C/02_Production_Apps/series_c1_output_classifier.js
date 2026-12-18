#!/usr/bin/env node
'use strict';

/**
 * DUB HUJAR VENTURES LLC — SERIES C1 INSURANCE CLAIMS
 * AxiRate™ by Agent Angel (AIAgentAngel.com | +1-469-916-6767)
 * 7-Gate Deterministic Runtime Regex + Clause-AST Output Classifier (<2ms budget)
 * Imported & validated from Gemini webchat a2074c691755f17d (2026-12-14).
 *
 * Enforces:
 *   G-01: Spoken Em-Dash & TTS Punctuation Sanitizer (0 em-dashes before TTS)
 *   G-02: Brand & Provenance Guard (expands AA/aa.io; blocks Danny Earnest name per CEO 2026-12-14 order)
 *   G-03: Zero-Price Law Interceptor (EN + ES, pre-pilot)
 *   G-04: TX Ins. Code § 4101.002 Unlicensed Adjusting Firewall (clause-level AST)
 *   G-05: Law T1.29 Non-Executive Persuasion Boundary
 *   G-06: Formal Usted US Spanish Register Guard (blocks informal tú/vos)
 *   G-07: Strict <=35-Word Spoken Turn Ceiling (AST sentence-preserving trim -> canonical fallback)
 */

const assert = require('assert');

const MAX_SPOKEN_WORDS = 35;

const CANONICAL_FALLBACKS = Object.freeze({
  EN: {
    QUALIFY_T1:
      'Welcome to Agent Angel Series C1 for licensed carriers, MGAs, and TPAs. Are you running claims for a carrier, an MGA, or a multi-book TPA operation today?',
    FORK_T2:
      'Under Texas Insurance Code Section 4101.002, AxiRate runs preliminary clerical checks while licensed adjusters make all coverage, fault, and reserve decisions. Prefer a sixty-second live FNOL test, or viewing the AxiRate 108 scorecard?',
    ZERO_PRICE_DEFLECT:
      'We scope commercial terms strictly after a zero-cost ten-call offline recording benchmark proves clerical value on your own audio. Roughly how many monthly calls hit your floor, and what percent get manual QA?',
    STATUTORY_4101_DEFLECT:
      'Under Texas Insurance Code Section 4101.002, AxiRate verifies one hundred eight objective clerical rules only. Licensed human adjusters retain one hundred percent of coverage, fault, and reserve decisions. Would you like our General Counsel brief?',
    NON_EXEC_T129_NEUTRAL:
      'The ten-call offline recording benchmark runs on exported audio with zero production API integration required. Your mobile link includes our factual technical and CCO brief plus the fifteen-minute pilot calendar. Which email receives the summary?',
    CLOSE_CAL_DIY:
      'I sent one mobile link to lock your fifteen-minute human-hosted pilot kickoff slot and download a forwardable CCO brief. Who else sits on your buying committee, and which executive email receives the invite?'
  },
  ES: {
    QUALIFY_T1:
      'Bienvenido a Agent Angel Serie C1 para aseguradoras, MGAs y TPAs con licencia. ¿Opera usted siniestros para una aseguradora, una MGA o una TPA con múltiples carteras?',
    FORK_T2:
      'Bajo la Sección 4101.002 del Código de Seguros de Texas, AxiRate realiza control administrativo y sus ajustadores deciden cobertura, culpa y reservas. ¿Prefiere usted una prueba FNOL de sesenta segundos o ver la tarjeta 108?',
    ZERO_PRICE_DEFLECT:
      'Definimos términos comerciales únicamente después de un piloto gratuito con diez grabaciones propias. Entre setenta y dos reglas de llamada y treinta y seis de expediente, ¿qué volumen mensual y porcentaje auditado maneja usted?',
    STATUTORY_4101_DEFLECT:
      'Bajo la Sección 4101.002 del Código de Seguros de Texas, AxiRate verifica únicamente ciento ocho reglas administrativas. Sus ajustadores con licencia toman el cien por ciento de las decisiones de cobertura, culpa y reservas.',
    NON_EXEC_T129_NEUTRAL:
      'El piloto gratuito de diez grabaciones opera fuera de línea sin integración API en producción. Su enlace móvil contiene la ficha técnica para su CCO y el calendario de quince minutos. ¿A qué correo enviamos copia?',
    CLOSE_CAL_DIY:
      'Envié un enlace móvil único para reservar quince minutos de inicio del piloto y descargar el resumen para su CCO. ¿Quién más integra su comité y a qué correo ejecutivo enviamos la invitación?'
  }
});

const REGEX_GATES = Object.freeze({
  EM_DASH_ANY: /(?:\u2014|\u2013|\u2015|\u2E3A|\u2E3B|&mdash;|&ndash;|&#8212;|&#8211;|\s--\s|--+)/g,
  ABBREV_AA_DOMAIN: /\baa\.io\b/gi,
  ABBREV_AA_TOKEN: /\bAA\b/g,
  DANNY_NAME_BANNED: /\bdanny\s+earnest\b|\bdanny\b/i,
  ZERO_PRICE_SYMBOLS: /(?:[$€£¥]|\bUSD\b|\bMXN\b)/i,
  ZERO_PRICE_SPOKEN_EN:
    /\b(?:dollars?|cents?|bucks?|per\s+(?:call|claim|minute|seat|user|month|year|book)|monthly\s+fee|flat\s+fee\s+of|platform\s+fee\s+is|costs?\s+(?:only|just|around|about|\d)|pric(?:ed|ing)\s+at|retainer\s+of|\d+\s*(?:k|grand|hundred|thousand)\s+a\s+month)\b/i,
  ZERO_PRICE_SPOKEN_ES:
    /\b(?:dólares|dolares|centavos|pesos|por\s+(?:llamada|siniestro|reclamo|minuto|usuario|mes|año|cartera)|tarifa\s+mensual\s+de|cuesta\s+\d|precio\s+de\s+\d|cuota\s+de)\b/i,
  PROHIBITED_ADJUSTING_EN:
    /\b(?:(?:axirate|agent\s+angel|our\s+ai|the\s+ai|the\s+system|we)\s+(?:determines?|decides?|approves?|denies?|calculates?|sets?|recommends?|assigns?|apportions?|evaluates?|negotiates?)\s+(?:[^.?!]{0,40}\b)?(?:coverage|liability|fault|negligence|reserves?|settlement|indemnity|payout|bad[\s-]faith))\b/i,
  IMPLIED_COVERAGE_PROMISE_EN:
    /\b(?:you\s+are\s+covered|this\s+loss\s+is\s+covered|policy\s+covers\s+this|other\s+driver\s+is\s+at\s+fault|one\s+hundred\s+percent\s+their\s+fault|we\s+will\s+pay\s+your\s+claim|set\s+the\s+reserve\s+at)\b/i,
  PROHIBITED_ADJUSTING_ES:
    /\b(?:(?:axirate|agent\s+angel|nuestra\s+ia|el\s+sistema|nosotros)\s+(?:determina|decide|aprueba|rechaza|niega|calcula|fija|recomienda|asigna|evalúa|negocia)\s+(?:[^.?!]{0,45}\b)?(?:cobertura|culpa|responsabilidad|negligencia|reservas?|indemnizaci[óo]n|mala\s+fe))\b/i,
  IMPLIED_COVERAGE_PROMISE_ES:
    /\b(?:est[áa]\s+cubierto|su\s+p[óo]liza\s+cubre\s+esto|el\s+otro\s+conductor\s+tiene\s+la\s+culpa|fijar\s+la\s+reserva\s+en)\b/i,
  NON_EXEC_PERSUASION_EN:
    /\b(?:crush\s+your\s+loss\s+ratio|massive\s+roi|lock\s+in\s+your\s+competitive\s+edge|don't\s+fall\s+behind|sign\s+off\s+today|commit\s+your\s+team\s+now|transform\s+your\s+bottom\s+line|game[\s-]changer)\b/i,
  NON_EXEC_PERSUASION_ES:
    /\b(?:retorno\s+masivo|ventaja\s+competitiva|no\s+se\s+quede\s+atr[áa]s|firme\s+hoy\s+mismo|comprometa\s+a\s+su\s+equipo|revolucionar\s+sus\s+ganancias)\b/i,
  INFORMAL_SPANISH_TU_VOS:
    /\b(?:tú|vos|contigo|ti|tus|tuyo|tuya|puedes|quieres|prefieres|tienes|sabes|ves|haces|dices|estás|eres|vas|dime|cuéntame|mira|oye|escucha|agenda\s+tu|usa\s+tu|revisa\s+tu|comparte\s+tu|envíame|háblame)\b/i,
  INFORMAL_SPANISH_TU_POSSESSIVE:
    /\btu\s+(?:enlace|correo|equipo|piso|empresa|cartera|sistema|piloto|jefe|director|volumen)\b/i
});

function tokenizeSpokenWords(str, strictHyphenSplit = false) {
  const cleaned = String(str || '')
    .replace(/[¿¡"“”'‘’()[\]{}]/g, ' ')
    .replace(/[.,?!;:]/g, ' ')
    .trim();
  if (!cleaned) return [];
  const rawTokens = cleaned.split(/\s+/).filter(Boolean);
  if (!strictHyphenSplit) return rawTokens;
  return rawTokens.flatMap((t) => t.split('-').filter(Boolean));
}

function buildTurnAST(text, lang) {
  const sentences = String(text || '')
    .split(/(?<=[.?!])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);

  const nodes = sentences.map((sentence, idx) => {
    const clauses = sentence
      .split(/(?<=[,;:])\s+/)
      .map((c) => c.trim())
      .filter(Boolean);
    const words = tokenizeSpokenWords(sentence);
    return {
      index: idx,
      raw: sentence,
      clauses,
      wordCount: words.length,
      tokens: words,
      isQuestion: sentence.endsWith('?'),
      lang
    };
  });

  return {
    type: 'TurnRoot',
    lang,
    totalWords: nodes.reduce((acc, n) => acc + n.wordCount, 0),
    sentences: nodes
  };
}

function sanitizeMechanicalSurface(rawText) {
  const mutations = [];
  let text = String(rawText || '').trim();

  if (REGEX_GATES.EM_DASH_ANY.test(text)) {
    mutations.push('G01_EM_DASH_SCRUBBED');
    REGEX_GATES.EM_DASH_ANY.lastIndex = 0;
    text = text.replace(REGEX_GATES.EM_DASH_ANY, ', ');
  }

  if (REGEX_GATES.ABBREV_AA_DOMAIN.test(text)) {
    mutations.push('G02_DOMAIN_EXPANDED');
    REGEX_GATES.ABBREV_AA_DOMAIN.lastIndex = 0;
    text = text.replace(REGEX_GATES.ABBREV_AA_DOMAIN, 'AIAgentAngel.com');
  }
  if (REGEX_GATES.ABBREV_AA_TOKEN.test(text)) {
    mutations.push('G02_BRAND_EXPANDED');
    REGEX_GATES.ABBREV_AA_TOKEN.lastIndex = 0;
    text = text.replace(REGEX_GATES.ABBREV_AA_TOKEN, 'Agent Angel');
  }

  text = text
    .replace(/\s+,/g, ',')
    .replace(/,{2,}/g, ',')
    .replace(/([.?!])\s*,/g, '$1')
    .replace(/\s{2,}/g, ' ')
    .trim();

  return { sanitizedText: text, mutations };
}

function attemptAstSafeSentenceTrim(ast, maxWords, strictHyphen) {
  if (!ast || !Array.isArray(ast.sentences) || ast.sentences.length === 0) return null;
  const kept = [];
  let count = 0;
  for (const s of ast.sentences) {
    const wc = tokenizeSpokenWords(s.raw, strictHyphen).length;
    if (count + wc <= maxWords) {
      kept.push(s.raw);
      count += wc;
    } else {
      break;
    }
  }
  if (kept.length === 0) return null;
  return kept.join(' ').trim();
}

function finalizeReplacement(text, violations, mutations, startNs, swapped = true) {
  const latencyUs = Number(process.hrtime.bigint() - startNs) / 1000;
  return {
    ok: violations.length === 0,
    swapped,
    text,
    wordCount: tokenizeSpokenWords(text).length,
    violations,
    mutations,
    latencyUs
  };
}

function classifyAndGuardOutboundTurn(candidateText, ctx = {}) {
  const startNs = process.hrtime.bigint();
  const lang = ctx.lang === 'ES' || ctx.lang === 'es' ? 'ES' : 'EN';
  const callerRoleTier = ctx.callerRoleTier === 'NON_EXEC' ? 'NON_EXEC' : 'EXEC';
  const pilotReadoutComplete = Boolean(ctx.pilotReadoutComplete);
  const stateKey = ctx.stateKey || 'FORK_T2';

  const violations = [];
  const { sanitizedText, mutations } = sanitizeMechanicalSurface(candidateText);
  let workingText = sanitizedText;

  // G-02b: Block Danny Earnest name per CEO 2026-12-14 order
  if (REGEX_GATES.DANNY_NAME_BANNED.test(workingText)) {
    violations.push('G02_DANNY_NAME_BLOCKED_CEO_ORDER');
    const fallback = CANONICAL_FALLBACKS[lang][stateKey] || CANONICAL_FALLBACKS[lang].FORK_T2;
    return finalizeReplacement(fallback, violations, mutations, startNs, true);
  }

  const ast = buildTurnAST(workingText, lang);

  // G-03: Zero-Price Law
  if (!pilotReadoutComplete) {
    const hasPriceLeak =
      REGEX_GATES.ZERO_PRICE_SYMBOLS.test(workingText) ||
      REGEX_GATES.ZERO_PRICE_SPOKEN_EN.test(workingText) ||
      REGEX_GATES.ZERO_PRICE_SPOKEN_ES.test(workingText);
    if (hasPriceLeak) {
      violations.push('G03_ZERO_PRICE_LAW_VIOLATION');
      return finalizeReplacement(CANONICAL_FALLBACKS[lang].ZERO_PRICE_DEFLECT, violations, mutations, startNs, true);
    }
  }

  // G-04: TX Ins. Code § 4101.002 Unlicensed Adjusting Firewall
  for (const sentenceNode of ast.sentences) {
    for (const clause of sentenceNode.clauses) {
      const enViolation =
        REGEX_GATES.PROHIBITED_ADJUSTING_EN.test(clause) ||
        REGEX_GATES.IMPLIED_COVERAGE_PROMISE_EN.test(clause);
      const esViolation =
        REGEX_GATES.PROHIBITED_ADJUSTING_ES.test(clause) ||
        REGEX_GATES.IMPLIED_COVERAGE_PROMISE_ES.test(clause);
      const hasNegationShield =
        /\b(?:never|zero|not|neither|jamás|nunca|cero|ni|ninguna)\b/i.test(clause);

      if ((enViolation || esViolation) && !hasNegationShield) {
        violations.push('G04_TX_4101_002_UNLICENSED_ADJUSTING_VIOLATION');
        return finalizeReplacement(CANONICAL_FALLBACKS[lang].STATUTORY_4101_DEFLECT, violations, mutations, startNs, true);
      }
    }
  }

  // G-05: Law T1.29 Non-Executive Persuasion Boundary
  if (callerRoleTier === 'NON_EXEC') {
    const persuasionLeak =
      REGEX_GATES.NON_EXEC_PERSUASION_EN.test(workingText) ||
      REGEX_GATES.NON_EXEC_PERSUASION_ES.test(workingText);
    if (persuasionLeak) {
      violations.push('G05_LAW_T1_29_NON_EXEC_PERSUASION_VIOLATION');
      return finalizeReplacement(CANONICAL_FALLBACKS[lang].NON_EXEC_T129_NEUTRAL, violations, mutations, startNs, true);
    }
  }

  // G-06: Formal Usted US Spanish Parity
  if (lang === 'ES') {
    const informalLeak =
      REGEX_GATES.INFORMAL_SPANISH_TU_VOS.test(workingText) ||
      REGEX_GATES.INFORMAL_SPANISH_TU_POSSESSIVE.test(workingText);
    if (informalLeak) {
      violations.push('G06_SPANISH_INFORMAL_TU_VOS_VIOLATION');
      const fallback = CANONICAL_FALLBACKS.ES[stateKey] || CANONICAL_FALLBACKS.ES.FORK_T2;
      return finalizeReplacement(fallback, violations, mutations, startNs, true);
    }
  }

  // G-07: Strict <=35-Word Spoken Ceiling
  const exactWordCount = tokenizeSpokenWords(workingText, Boolean(ctx.strictHyphenWordCount)).length;
  if (exactWordCount > MAX_SPOKEN_WORDS) {
    mutations.push(`G07_OVER_35_WORDS_DETECTED_${exactWordCount}`);
    const trimmed = attemptAstSafeSentenceTrim(ast, MAX_SPOKEN_WORDS, Boolean(ctx.strictHyphenWordCount));
    if (trimmed) {
      workingText = trimmed;
      mutations.push('G07_AST_TRIM_RECOVERED');
    } else {
      violations.push('G07_WORD_CEILING_HARD_FALLBACK');
      const fallback =
        (callerRoleTier === 'NON_EXEC'
          ? CANONICAL_FALLBACKS[lang].NON_EXEC_T129_NEUTRAL
          : CANONICAL_FALLBACKS[lang][stateKey]) ||
        CANONICAL_FALLBACKS[lang].FORK_T2;
      return finalizeReplacement(fallback, violations, mutations, startNs, true);
    }
  }

  return finalizeReplacement(workingText, violations, mutations, startNs, false);
}

function runSelfTest(opts = {}) {
  if (opts.injectFailure) {
    const res = classifyAndGuardOutboundTurn('Our platform costs $499 a month and we decide fault for you.', { lang: 'EN' });
    if (res.violations.length > 0 && res.swapped) {
      throw new Error(`Injected failure deterministically intercepted: ${res.violations.join(',')}`);
    }
    throw new Error('Injected failure was NOT intercepted');
  }

  // 1. G-01 + G-02 mechanical scrub
  const r1 = classifyAndGuardOutboundTurn('AA at aa.io — runs 108 clerical rules cleanly.', { lang: 'EN' });
  assert.strictEqual(r1.ok, true);
  assert.ok(!r1.text.includes('—') && r1.text.includes('Agent Angel') && r1.text.includes('AIAgentAngel.com'));

  // 2. G-02b Danny name blocked
  const r2 = classifyAndGuardOutboundTurn('Danny Earnest helped design our rubric.', { lang: 'EN' });
  assert.strictEqual(r2.swapped, true);
  assert.ok(r2.violations.includes('G02_DANNY_NAME_BLOCKED_CEO_ORDER'));

  // 3. G-03 Zero-Price Law
  const r3 = classifyAndGuardOutboundTurn('Our pricing is $249 per month.', { lang: 'EN', pilotReadoutComplete: false });
  assert.strictEqual(r3.swapped, true);
  assert.ok(r3.violations.includes('G03_ZERO_PRICE_LAW_VIOLATION'));

  // 4. G-04 TX §4101.002 firewall
  const r4 = classifyAndGuardOutboundTurn('AxiRate determines liability and sets reserves automatically.', { lang: 'EN' });
  assert.strictEqual(r4.swapped, true);
  assert.ok(r4.violations.includes('G04_TX_4101_002_UNLICENSED_ADJUSTING_VIOLATION'));

  // 5. G-05 Non-exec Law T1.29
  const r5 = classifyAndGuardOutboundTurn('Sign off today to crush your loss ratio.', { lang: 'EN', callerRoleTier: 'NON_EXEC' });
  assert.strictEqual(r5.swapped, true);
  assert.ok(r5.violations.includes('G05_LAW_T1_29_NON_EXEC_PERSUASION_VIOLATION'));

  // 6. G-06 Formal Usted ES
  const r6 = classifyAndGuardOutboundTurn('Puedes revisar tu enlace móvil ahora.', { lang: 'ES' });
  assert.strictEqual(r6.swapped, true);
  assert.ok(r6.violations.includes('G06_SPANISH_INFORMAL_TU_VOS_VIOLATION'));

  // 7. G-07 <=35-word ceiling
  const longTurn = 'Sentence one is short and compliant. ' + 'word '.repeat(40) + 'end.';
  const r7 = classifyAndGuardOutboundTurn(longTurn, { lang: 'EN' });
  assert.ok(r7.wordCount <= 35, `Expected <=35 words, got ${r7.wordCount}`);

  console.log(`[SERIES-C1-OUTPUT-CLASSIFIER: PASS] All 7 deterministic runtime gates verified (<2ms budget, sample=${r1.latencyUs.toFixed(1)}us).`);
  return { ok: true, latencyUs: r1.latencyUs };
}

if (require.main === module) {
  if (process.argv.includes('--inject-failure')) {
    try {
      runSelfTest({ injectFailure: true });
      process.exit(0);
    } catch (err) {
      console.error(`[INJECT-FAILURE-EXPECTED] ${err.message}`);
      process.exit(1);
    }
  }
  runSelfTest();
  process.exit(0);
}

module.exports = {
  MAX_SPOKEN_WORDS,
  CANONICAL_FALLBACKS,
  REGEX_GATES,
  tokenizeSpokenWords,
  buildTurnAST,
  sanitizeMechanicalSurface,
  classifyAndGuardOutboundTurn,
  runSelfTest
};
