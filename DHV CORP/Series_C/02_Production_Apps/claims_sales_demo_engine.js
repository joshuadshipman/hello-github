/**
 * claims_sales_demo_engine.js
 * AIAgentAngel.com | AxiRate(tm)
 *
 * Production-grade orchestrator for the 5-Act AIAgentAngel.com Claims & AxiRate(tm) Sales Demo.
 * Audience: Carriers, TPAs, VP Claims, QA Directors, Express Claims Leaders.
 *
 * Brand laws enforced:
 *   - AIAgentAngel.com and AxiRate(tm) ONLY — no plumbing, no trade verticals, no AgentAngel.io on output surfaces.
 *   - Zero-Price Law: no dollar figures in any speech or response text.
 *   - Section 4101 Non-Adjudication Firewall: AxiRate(tm) confirms/flags only — licensed adjusters decide.
 *
 * (c) 2026 Dub Hujar Ventures LLC dba AIAgentAngel.com
 */

'use strict';

// ---------------------------------------------------------------------------
// CONSTANTS
// ---------------------------------------------------------------------------

const BRAND_NAME         = 'AIAgentAngel.com';
const PRODUCT_NAME       = 'AxiRate\u2122';  // AxiRate™

/**
 * Intake model detection patterns used in Act 1 and throughout onboarding capture.
 */
const INTAKE_MODEL_PATTERNS = {
  express_adjusters_fnol: /\b(express|adjuster|adjuster.*fnol|fnol.*adjuster|end.?to.?end|cradle.?to.?grave|full.*call)\b/i,
  fnol_only_call_center:  /\b(fnol.?only|call center|tpa|outsource|third.?party|handoff|hand.?off|intake.?only|transfer)\b/i
};

/** Hard Do-Not-Call patterns — instant exit, no rebuttal. */
const DNC_PATTERN = /\b(stop calling|not interested|remove us|take us off|do not contact|no gracias|no les interesa)\b/i;

/** Affirmative detection for pilot consent. */
const AFFIRMATIVE_PATTERN = /\b(yes|yeah|sure|absolutely|agreed|agree|sounds good|sounds great|let's do it|get started|si|claro|de acuerdo|por supuesto|adelante)\b/i;

/** Email detection (permissive — catches full user@domain.tld and "user at domain dot com" speech-to-text variants). */
const EMAIL_PATTERN = /[\w.+-]+@[\w.-]+\.\w+|[\w.+-]+\s+at\s+[\w.-]+\s+dot\s+\w+/i;

// ---------------------------------------------------------------------------
// Slot detection patterns for onboarding discovery (Act 5)
// ---------------------------------------------------------------------------

const SLOT_PATTERNS = {
  phoneSystem: /\b(five9|five\s*9|genesys|nice\s*cx|nice\s*cxone|cxone|amazon\s*connect|connect|avaya|ringcentral|ring\s*central|twilio|cisco|zoom\s*phone|zoom)\b/i,
  claimsSystem: /\b(guidewire|duck\s*creek|origami|origami\s*risk|snapsheet|mitchell|ccc\s*one|ccc|proprietary|home.?grown|in.?house)\b/i,
  operatingHours: /\b(hours|a\.?m\.?|p\.?m\.?|shift|24\/7|twenty.?four|weekend|monday|tuesday|wednesday|thursday|friday|saturday|sunday|monday\s+through\s+friday)\b/i,
  catSurgeCoverage: /\b(cat\b|surge|catastrophe|hurricane|storm|overflow|weather\s*event|major\s*loss)\b/i,
  workforceLocation: /\b(onsite|on.?site|remote|offsite|off.?site|hybrid|work\s*from\s*home|wfh|tpa)\b/i,
  tenCallPilotAgreed: /\b(10\s*calls?|ten\s*calls?|pilot|recordings?)\b/i,
  bossEmail: EMAIL_PATTERN
};

// Brand-violation detection (used in integrity validator)
const PRICE_PATTERN    = /\$\s*\d+|\d+\s*dollars?|\bprice[sd]?\b.*\$|per\s*month|\/mo\b|\bprice\s*is\b|\bcost[s]?\s+\d/i;
const BRAND_LEAK_PATTERN = /\bplumbing\b|\bplumber\b|\btrades?\b|\b249\b|\b449\b|\b99\b|\bAgentAngel\.io\b/i;
const ADJUDICATION_PATTERN = /\bfault\s+is\s+\d+%|\bliable\b|\bcoverage\s+(denied|approved|confirmed)\b|\breserve\s+(set|at)\b/i;

// ---------------------------------------------------------------------------
// SESSION FACTORY
// ---------------------------------------------------------------------------

/**
 * Creates a fresh claims sales demo session.
 *
 * @param {string} callSid   - Twilio CallSid or equivalent.
 * @param {string} fromNum   - Caller E.164 phone number.
 * @param {object} [options]
 * @param {string} [options.language='en']     - 'en' | 'es'
 * @param {string} [options.companyName]
 * @param {string} [options.callerTitle]
 * @param {string} [options.callerName]
 * @returns {ClaimsSession}
 */
function createClaimsSession(callSid, fromNum, options) {
  if (options === undefined) { options = {}; }

  var refId = 'CLAIMS-DEMO-' + Date.now().toString().slice(-6);

  return {
    callSid:    callSid,
    fromNum:    fromNum,
    refId:      refId,
    mode:       'claims_sales_demo',

    // 5-Act flow state
    // act1_discovery -> act2_call_audits -> act3_summary_report -> act4_close -> act5_onboarding_capture
    salesPhase: 'act1_discovery',

    language:  options.language || 'en',
    startTime: Date.now(),
    turns:     [],
    transcript: '',

    prospectData: {
      // Rebuttal state machine
      rebuttalCount:              0,
      softObjectionCount:         0,
      aiAutomationOverviewAgreed: false,
      bossEmailAgreed:            false,
      tenCallPilotAgreed:         false,

      // Intake model determined in Act 1
      // 'express_adjusters_fnol' | 'fnol_only_call_center' | 'hybrid_tpa'
      intakeModel: null,

      // Onboarding Discovery (Act 5)
      onboardingDiscovery: {
        bossName:            null,
        bossTitle:           null,
        bossEmail:           null,
        quickVideoAgreed:    false,
        phoneSystem:         null,
        claimsSystem:        null,
        operatingHours:      null,
        catSurgeCoverage:    null,
        workforceLocation:   null,
        intakeModel:         null,
        tenCallPilotAgreed:  false
      },

      callerObjections: [],
      companyName:      options.companyName  || null,
      callerTitle:      options.callerTitle  || null,
      callerName:       options.callerName   || null
    }
  };
}

// ---------------------------------------------------------------------------
// ACT 1 — OPENING GREETING
// ---------------------------------------------------------------------------

/**
 * Returns the opening greeting for Act 1 (Operating Model Discovery).
 * The greeting is tailored to language and sets the stage for intake model detection.
 *
 * @param {ClaimsSession} session
 * @returns {{ speech: string, isFinal: false }}
 */
function buildClaimsOpeningGreeting(session) {
  var lang   = session.language || 'en';
  var speech = '';

  if (lang === 'es') {
    speech =
      'Bienvenido a la demostraci\u00f3n en vivo de Auditor\u00edas de Reclamaciones AxiRate\u2122 de AIAgentAngel.com. ' +
      'Soy su conductor ejecutivo de demostraci\u00f3n \u2014 dise\u00f1ado para Vicepresidentes de Reclamaciones, Directores de QA y L\u00edderes de Reclamos Expr\u00e9s. ' +
      'Pregunta r\u00e1pida para personalizar esta demostraci\u00f3n: ' +
      '\u00bfSus Ajustadores Expr\u00e9s manejan el FNOL completo de principio a fin en esa primera llamada, ' +
      'o tienen un Call Center o TPA dedicado solo al FNOL que luego transfiere a los ajustadores?';
  } else {
    speech =
      'Welcome to the live AIAgentAngel.com AxiRate\u2122 Claims Audit demo. ' +
      'I\'m your executive demo host \u2014 this is a fully live walkthrough built for Claims VPs, QA Directors, and Express Claims Leaders. ' +
      'Quick question to tailor this demo: ' +
      'do your Express Adjusters handle the full FNOL end-to-end on that first call, ' +
      'or do you run a dedicated FNOL-Only Call Center or TPA that hands off to adjusters?';
  }

  _appendTurn(session, 'narrator', speech);

  return { speech: speech, isFinal: false };
}

// ---------------------------------------------------------------------------
// INTAKE MODEL DETECTION (internal)
// ---------------------------------------------------------------------------

/**
 * Attempts to detect the caller's intake model from free-form speech.
 * Sets session.prospectData.intakeModel if detectable.
 *
 * @param {ClaimsSession} session
 * @param {string}        callerSpeech
 * @returns {'express_adjusters_fnol'|'fnol_only_call_center'|'hybrid_tpa'|null}
 */
function _detectIntakeModel(session, callerSpeech) {
  if (INTAKE_MODEL_PATTERNS.express_adjusters_fnol.test(callerSpeech)) {
    session.prospectData.intakeModel = 'express_adjusters_fnol';
    if (session.prospectData.onboardingDiscovery) {
      session.prospectData.onboardingDiscovery.intakeModel = 'express_adjusters_fnol';
    }
    return 'express_adjusters_fnol';
  }

  if (INTAKE_MODEL_PATTERNS.fnol_only_call_center.test(callerSpeech)) {
    session.prospectData.intakeModel = 'fnol_only_call_center';
    if (session.prospectData.onboardingDiscovery) {
      session.prospectData.onboardingDiscovery.intakeModel = 'fnol_only_call_center';
    }
    return 'fnol_only_call_center';
  }

  // Ambiguous — set hybrid, return null so caller gets a clarifying follow-up
  session.prospectData.intakeModel = 'hybrid_tpa';
  if (session.prospectData.onboardingDiscovery) {
    session.prospectData.onboardingDiscovery.intakeModel = 'hybrid_tpa';
  }
  return null;
}

// ---------------------------------------------------------------------------
// ACT 1 → ACT 2 BRIDGE (internal)
// ---------------------------------------------------------------------------

/**
 * Builds the tailored Act 1 → Act 2 bridge speech based on detected intake model.
 *
 * @param {string} intakeModel
 * @param {string} lang
 * @returns {string}
 */
function _buildAct1Bridge(intakeModel, lang) {
  if (intakeModel === 'express_adjusters_fnol') {
    if (lang === 'es') {
      return (
        'Perfecto \u2014 cuando los Ajustadores Expr\u00e9s manejan el FNOL completo, ' +
        'AxiRate\u2122 audita tanto la llamada COMO el expediente del siniestro simult\u00e1neamente. ' +
        'Se\u00f1alamos comentarios prematuros sobre responsabilidad, especulaci\u00f3n de cobertura que viola la Secci\u00f3n 4101, ' +
        'divulgaciones de declaraciones grabadas omitidas, se\u00f1ales de lesiones o representaci\u00f3n perdidas, y fuga de reservas \u2014 ' +
        'antes de que una p\u00e9rdida rutinaria escale a un veredicto nuclear. ' +
        'Perm\u00edtame mostrarle exactamente c\u00f3mo se ve eso en una llamada en vivo.'
      );
    }
    return (
      'Perfect \u2014 when Express Adjusters handle the full FNOL, ' +
      'AxiRate\u2122 audits both the call AND the claim file simultaneously. ' +
      'We flag premature fault or liability comments, coverage speculation that violates Section 4101, ' +
      'missed recorded-statement disclosures, missed injury or representation flags, and reserve leakage \u2014 ' +
      'before a routine loss escalates into a nuclear verdict. ' +
      'Let me show you exactly how that looks on a live call.'
    );
  }

  if (intakeModel === 'fnol_only_call_center') {
    if (lang === 'es') {
      return (
        'Entendido \u2014 cuando un Call Center de FNOL o TPA dedicado maneja la recepci\u00f3n, ' +
        'AxiRate\u2122 elimina el punto ciego del 2% de muestreo manual auditando el 100% de las llamadas autom\u00e1ticamente. ' +
        'Detectamos campos ACORD faltantes, verificaciones de lesiones de la otra parte omitidas, consentimiento TCPA faltante, ' +
        'contradicciones cinem\u00e1ticas y fotos EXIF recicladas del SIU \u2014 ' +
        'antes de que una transferencia sucia llegue a sus ajustadores. ' +
        'Perm\u00edtame guiarle por c\u00f3mo se ve esa auditor\u00eda en una llamada real.'
      );
    }
    return (
      'Got it \u2014 when a dedicated FNOL Call Center or TPA handles intake, ' +
      'AxiRate\u2122 eliminates the 2% manual sampling blind spot by auditing 100% of calls automatically. ' +
      'We catch missing ACORD fields, missed other-party injury checks, missing TCPA consent, ' +
      'kinematic contradictions, and recycled SIU EXIF photos \u2014 ' +
      'before a dirty handoff hits your adjusters. ' +
      'Let me walk you through how that audit looks on a real call.'
    );
  }

  // hybrid_tpa — clarifying follow-up
  if (lang === 'es') {
    return (
      'Gracias \u2014 para personalizar mejor la demostraci\u00f3n: ' +
      '\u00bfsu equipo de FNOL es principalmente interno o trabajan con un TPA o proveedor externo de recepci\u00f3n? ' +
      'Eso me ayuda a enfocar las reglas de auditor\u00eda correctas para su configuraci\u00f3n.'
    );
  }
  return (
    'Thanks \u2014 to sharpen the demo: ' +
    'is your FNOL intake team primarily in-house, or are you working with a TPA or outsourced intake vendor? ' +
    'That helps me focus the right audit rule set for your setup.'
  );
}

// ---------------------------------------------------------------------------
// ACT 2 — CALL AUDITS & CATEGORIES
// ---------------------------------------------------------------------------

/**
 * Builds Act 2 turns covering call categories and claim-file vs. call-level audits.
 *
 * @param {ClaimsSession} session
 * @returns {{ speech: string, isFinal: false }}
 */
function _buildAct2CallAudits(session) {
  var lang = session.language || 'en';
  var parts = [];

  if (lang === 'es') {
    parts.push(
      'AxiRate\u2122 audita el 100% de cobertura en seis Categor\u00edas de Llamadas: ' +
      'Llamadas de Primer Aviso de P\u00e9rdida, Declaraciones Grabadas, ' +
      'Consultas de Cobertura y Responsabilidad, Llamadas de Emergencia Clim\u00e1tica, ' +
      'Llamadas Biling\u00fces Ingl\u00e9s-Espa\u00f1ol, y Llamadas de Asistencia Vial y Cristales. ' +
      'Cada categor\u00eda tiene su propio peso de reglas \u2014 una Declaraci\u00f3n Grabada tiene diferentes disparadores de cumplimiento que una recepci\u00f3n de emergencia clim\u00e1tica. ' +
      '\u00bfCu\u00e1l de estas categor\u00edas de llamadas tiene el mayor volumen para su equipo en este momento?'
    );
    parts.push(
      'M\u00e1s all\u00e1 de la llamada, tambi\u00e9n realizamos Auditor\u00edas a Nivel de Expediente \u2014 ' +
      'verificando lo que se dijo en la llamada grabada contra lo que se document\u00f3 en el expediente. ' +
      'Se\u00f1alamos brechas entre el archivo y lo escuchado: promesas no registradas, compromisos de renta omitidos, ' +
      'se\u00f1ales de subrogaci\u00f3n y recuperaci\u00f3n perdidas, y violaciones de partes representadas. ' +
      'Esa es la capa que la mayor\u00eda de las herramientas de QA no cubre.'
    );
  } else {
    parts.push(
      'AxiRate\u2122 audits 100% coverage across six Call Categories: ' +
      'FNOL Intake Calls, Recorded Statements, Coverage and Liability Inquiry Calls, ' +
      'CAT Surge and Storm Calls, Bilingual English-Spanish Calls, and Roadside-Glass Calls. ' +
      'Each category gets its own rule weighting \u2014 a Recorded Statement has different compliance triggers than a CAT surge intake. ' +
      'Which of these call categories carries the highest volume for your team right now?'
    );
    parts.push(
      'Beyond the call, we also do Claim-File-Level Audits \u2014 ' +
      'cross-checking what was actually said on the recorded call against what was documented in the claim file. ' +
      'We flag file-versus-heard gaps: unlogged promises, unlogged rental commitments, ' +
      'missed subrogation and recovery signals, and represented-party violations. ' +
      'That\'s the layer most QA tools completely miss.'
    );
  }

  var speech = parts.join('\n\n');
  _appendTurn(session, 'narrator', speech);
  return { speech: speech, isFinal: false };
}

// ---------------------------------------------------------------------------
// ACT 3 — EXECUTIVE SUMMARY REPORT
// ---------------------------------------------------------------------------

/**
 * Builds Act 3 turns covering the 4-part Executive Summary Report and vehicle diagrams.
 *
 * @param {ClaimsSession} session
 * @returns {{ speech: string, isFinal: false }}
 */
function _buildAct3SummaryReport(session) {
  var lang = session.language || 'en';
  var parts = [];

  if (lang === 'es') {
    parts.push(
      'Cada llamada auditada genera un Resumen Ejecutivo Est\u00e1ndar de 4 partes: ' +
      'A \u2014 Detalles de la P\u00e9rdida, B \u2014 Hechos Preliminares No Adjudicativos de Responsabilidad, ' +
      'C \u2014 Da\u00f1os y Lesiones, y D \u2014 Evidencia y Croquis AX con el Diagrama de la Escena. ' +
      'El Diagrama de Escena de Responsabilidad usa direcciones de viaje expl\u00edcitas en br\u00fajula \u2014 ' +
      'Norte, Sur, Este, Oeste \u2014 geometr\u00eda de intersecci\u00f3n y estacionamiento, ' +
      'y punto de impacto en reloj de 12 horas, se\u00f1alando autom\u00e1ticamente conflictos cinem\u00e1ticos ' +
      'como una contradicci\u00f3n de 9 PM versus 3 PM para revisi\u00f3n del ajustador licenciado. ' +
      'Importante: AxiRate\u2122 solo confirma o se\u00f1ala discrepancias \u2014 ' +
      'los ajustadores licenciados toman el 100% de todas las decisiones de responsabilidad, cobertura y reservas.'
    );
    parts.push(
      'Adem\u00e1s del Diagrama de Escena, generamos Diagramas de Veh\u00edculos Corregidos ' +
      'que muestran la clase de veh\u00edculo proporcional exacta \u2014 Coup\u00e9 de 2 Puertas, Sed\u00e1n de 4 Puertas, ' +
      'SUV Compacto, SUV Grande, Camioneta o 4x4 \u2014 con la zona de impacto exacta ' +
      'y banderas de calibraci\u00f3n ADAS corregidas contra lo que el llamante realmente describi\u00f3 en audio ' +
      'versus lo que fue mal registrado en el expediente. ' +
      'Para reclamaciones de inundaci\u00f3n, renderizamos una L\u00ednea de Agua de Inundaci\u00f3n de 4 Fases ' +
      'que muestra si el agua alcanz\u00f3 las llantas, el piso, por debajo de los portavasos, o el nivel del tablero, ' +
      'con una bandera autom\u00e1tica de P\u00e9rdida Total Probable si el motor fue conducido al agua alta y se hidrobic\u00f3. ' +
      '\u00bfC\u00f3mo maneja su equipo actualmente los expedientes donde el modelo del veh\u00edculo documentado ' +
      'o el punto de impacto no coincide con la descripci\u00f3n grabada?'
    );
  } else {
    parts.push(
      'Every audited call generates a 4-part Standardized Executive Summary: ' +
      'A \u2014 Loss Details, B \u2014 Preliminary Non-Adjudicative Liability Facts, ' +
      'C \u2014 Damages and Injuries, and D \u2014 Evidence and AX Sketch with the Scene Diagram. ' +
      'The Liability Scene Diagram uses explicit compass travel directions \u2014 ' +
      'Northbound, Southbound, Eastbound, Westbound \u2014 intersection and parking-lot geometry, ' +
      'and 12-hour clock point-of-impact, automatically flagging kinematic conflicts ' +
      'like a 9 PM versus 3 PM contradiction for licensed adjuster review. ' +
      'Important: AxiRate\u2122 confirms or flags discrepancies only \u2014 ' +
      'licensed adjusters make 100% of all liability, coverage, and reserve decisions.'
    );
    parts.push(
      'On top of the Scene Diagram, we generate Corrected Vehicle Diagrams ' +
      'showing exact proportional vehicle class \u2014 2-Door Coupe, 4-Door Sedan, Compact SUV, Large SUV, Pickup or 4x4 \u2014 ' +
      'with the exact impact zone and ADAS calibration flags corrected against what the caller actually described on audio ' +
      'versus what was mis-logged in the claim file. ' +
      'For flood claims, we render a 4-Phase Flood Waterline showing whether water reached the tires, floorboards, ' +
      'below the cup holders, or the dash level, with an automatic Likely Total Loss flag ' +
      'if the engine was driven into high water and hydrolocked. ' +
      'How does your team currently handle claim files where the documented vehicle model or impact point ' +
      'doesn\'t match the recorded description?'
    );
  }

  var speech = parts.join('\n\n');
  _appendTurn(session, 'narrator', speech);
  return { speech: speech, isFinal: false };
}

// ---------------------------------------------------------------------------
// ACT 4 — REBUTTAL PERSISTENCE STATE MACHINE
// ---------------------------------------------------------------------------

/**
 * Builds the appropriate rebuttal response based on rebuttalCount.
 * Returns isFinal: true only on a hard DNC.
 *
 * @param {ClaimsSession} session
 * @param {string}        callerSpeech
 * @returns {{ speech: string, isFinal: boolean }}
 */
function _buildRebuttal(session, callerSpeech) {
  var lang = session.language || 'en';

  // Hard DNC — instant exit
  if (DNC_PATTERN.test(callerSpeech)) {
    var dncSpeech = lang === 'es'
      ? 'Entendido \u2014 le removemos de inmediato. Que tenga un excelente d\u00eda.'
      : 'Understood \u2014 we will remove you immediately. Have a great day.';
    _appendTurn(session, 'narrator', dncSpeech);
    return { speech: dncSpeech, isFinal: true };
  }

  session.prospectData.rebuttalCount += 1;
  session.prospectData.softObjectionCount += 1;

  var speech = '';

  if (session.prospectData.rebuttalCount === 1) {
    // Rebuttal #1 — NEPQ Self-Discovery
    if (lang === 'es') {
      speech =
        'Pregunta v\u00e1lida \u2014 antes de decidir, \u00bfpuedo preguntarle: ' +
        'qu\u00e9 porcentaje de las llamadas de su equipo revis\u00f3 realmente su equipo de QA el mes pasado? ' +
        'La mayor\u00eda de las operaciones con las que hablamos est\u00e1n alrededor del 2%. ' +
        'AxiRate\u2122 audita el 100% autom\u00e1ticamente, clasificado por severidad, ' +
        'para que sus gerentes solo revisen las llamadas que importan \u2014 ' +
        'sin integraci\u00f3n de TI, sin acceso a la red, NDA firmado primero. ' +
        '\u00bfTendr\u00eda sentido ejecutar solo 10 de sus propias llamadas grabadas para ver sus propios hallazgos?';
    } else {
      speech =
        'Fair question \u2014 before you decide, can I ask: ' +
        'what percentage of your team\'s calls did your QA team actually review last month? ' +
        'Most operations we talk to are somewhere around 2%. ' +
        'AxiRate\u2122 audits 100% automatically, severity-ranked, ' +
        'so your managers only review the calls that matter \u2014 ' +
        'no IT integration, no network touch, NDA signed first. ' +
        'Would it make sense to run just 10 of your own recorded calls through it so you can see your own findings?';
    }

  } else if (session.prospectData.rebuttalCount === 2) {
    // Rebuttal #2 — Zero-Friction Value Stack
    if (lang === 'es') {
      speech =
        'Aqu\u00ed est\u00e1 lo que significa cero fricci\u00f3n de nuestra parte: ' +
        'sin participaci\u00f3n de TI, sin API, sin conexi\u00f3n de red \u2014 ' +
        'nos env\u00eda 10 grabaciones y su hoja de reglas de QA existente, ' +
        'las calificamos llamada por llamada con el mismo conjunto de reglas que su equipo ya usa, ' +
        'y recibe un Informe Ejecutivo Completo con Diagramas de Responsabilidad y Diagramas de Veh\u00edculos Corregidos ' +
        'antes de cualquier conversaci\u00f3n sobre pr\u00f3ximos pasos. ' +
        'Sin pago, sin compromiso hasta que vea sus propias 10 llamadas calificadas. ' +
        '\u00bfCu\u00e1l es su mayor duda en este momento?';
    } else {
      speech =
        'Here\'s what zero friction looks like on our end: ' +
        'no IT involvement, no API, no network connection \u2014 ' +
        'you send us 10 recordings and your existing QA rules sheet, ' +
        'we score them call-by-call with the exact same rule set your team already uses, ' +
        'and you get back a full Executive Summary Report with Liability Diagrams and Corrected Vehicle Diagrams ' +
        'before any conversation about next steps. ' +
        'No payment, no commitment until you see your own 10 calls scored. ' +
        'What\'s your biggest hesitation at this point?';
    }

  } else {
    // Fallback Micro-Yes Close (rebuttalCount >= 3)
    if (lang === 'es') {
      speech =
        'Entendido \u2014 antes de colgar, \u00bfqui\u00e9n es el Vicepresidente o Director de Reclamaciones o QA al que le reporta? ' +
        'D\u00e9me su correo electr\u00f3nico, o el suyo, y le enviar\u00e9 un video personalizado de 90 segundos ' +
        'que muestra una Auditor\u00eda de Llamada m\u00e1s Expediente de AxiRate\u2122 con nuestros Diagramas de Responsabilidad ' +
        'y Veh\u00edculos Corregidos \u2014 m\u00e1s una descripci\u00f3n gratuita de Automatizaci\u00f3n de IA y Reclamaciones ' +
        'personalizada para su operaci\u00f3n. ' +
        'Sin presentaci\u00f3n de ventas, solo el producto mostr\u00e1ndose en llamadas reales.';
    } else {
      speech =
        'Fair enough \u2014 before we hang up, ' +
        'who is the VP or Director over Claims or QA that you report to? ' +
        'Give me their email, or yours, and I will send a 90-second custom video ' +
        'walking through an AxiRate\u2122 Call plus Claim Audit with our Liability and Corrected Vehicle Diagrams \u2014 ' +
        'plus a free AI and Claims Automation Overview tailored to your operation. ' +
        'No pitch, just the product walking itself through real calls.';
    }
    session.prospectData.aiAutomationOverviewAgreed = true;
    session.prospectData.bossEmailAgreed            = true;
  }

  _appendTurn(session, 'narrator', speech);
  return { speech: speech, isFinal: false };
}

// ---------------------------------------------------------------------------
// ACT 5 — ONBOARDING DISCOVERY CAPTURE
// ---------------------------------------------------------------------------

/**
 * Builds the Act 5 onboarding capture transition speech.
 *
 * @param {ClaimsSession} session
 * @returns {{ speech: string, isFinal: false }}
 */
function _buildAct5Transition(session) {
  var lang = session.language || 'en';
  var speech = '';

  if (lang === 'es') {
    speech =
      'Registremos los detalles de descubrimiento para que podamos construir el piloto alrededor de su configuraci\u00f3n exacta. ' +
      'Quiero capturar: su plataforma de sistema telef\u00f3nico o CCaaS, su sistema de gesti\u00f3n de reclamaciones, ' +
      'sus horas de operaci\u00f3n y cualquier ventana de emergencia clim\u00e1tica, ' +
      'si su equipo es presencial, remoto, h\u00edbrido o TPA, y confirmar el consentimiento del Piloto de 10 Llamadas. ' +
      'Comp\u00e1rtame eso en cualquier orden.';
  } else {
    speech =
      'Let\'s lock in the discovery details so we can build the pilot around your exact setup. ' +
      'I want to capture: your phone system or CCaaS platform, your claims management system, ' +
      'your operating hours and any CAT surge windows, ' +
      'whether your team is onsite, offsite, hybrid, or TPA-based, ' +
      'and confirm the 10-Call Pilot consent. ' +
      'Walk me through those in any order.';
  }

  _appendTurn(session, 'narrator', speech);
  return { speech: speech, isFinal: false };
}

/**
 * Extracts onboarding discovery slots from caller speech and merges into session.
 * Returns the confirmed speech once a sufficient number of slots are captured.
 *
 * @param {ClaimsSession} session
 * @param {string}        callerSpeech
 * @returns {{ speech: string, isFinal: boolean, slotsUpdated: string[] }}
 */
function _extractOnboardingSlots(session, callerSpeech) {
  var od   = session.prospectData.onboardingDiscovery;
  var lang = session.language || 'en';
  var updated = [];

  if (!od.phoneSystem && SLOT_PATTERNS.phoneSystem.test(callerSpeech)) {
    var pMatch = callerSpeech.match(SLOT_PATTERNS.phoneSystem);
    if (pMatch) { od.phoneSystem = pMatch[0].trim(); updated.push('phoneSystem'); }
  }

  if (!od.claimsSystem && SLOT_PATTERNS.claimsSystem.test(callerSpeech)) {
    var cMatch = callerSpeech.match(SLOT_PATTERNS.claimsSystem);
    if (cMatch) { od.claimsSystem = cMatch[0].trim(); updated.push('claimsSystem'); }
  }

  if (!od.operatingHours && SLOT_PATTERNS.operatingHours.test(callerSpeech)) {
    // Store the caller's raw description — cleaner than a partial regex extraction
    od.operatingHours = callerSpeech.slice(0, 120);
    updated.push('operatingHours');
  }

  if (!od.catSurgeCoverage && SLOT_PATTERNS.catSurgeCoverage.test(callerSpeech)) {
    od.catSurgeCoverage = callerSpeech.slice(0, 120);
    updated.push('catSurgeCoverage');
  }

  if (!od.workforceLocation && SLOT_PATTERNS.workforceLocation.test(callerSpeech)) {
    var wMatch = callerSpeech.match(SLOT_PATTERNS.workforceLocation);
    if (wMatch) { od.workforceLocation = wMatch[0].toLowerCase().trim(); updated.push('workforceLocation'); }
  }

  if (!od.tenCallPilotAgreed &&
      SLOT_PATTERNS.tenCallPilotAgreed.test(callerSpeech) &&
      (AFFIRMATIVE_PATTERN.test(callerSpeech) || /\b(send\s+(?:you|over)\s+(?:10|ten)|agree\s+to\s+send)\b/i.test(callerSpeech))) {
    od.tenCallPilotAgreed                       = true;
    session.prospectData.tenCallPilotAgreed     = true;
    updated.push('tenCallPilotAgreed');
  }

  if (!od.bossEmail) {
    var eMatch = callerSpeech.match(SLOT_PATTERNS.bossEmail);
    if (eMatch) {
      od.bossEmail                              = eMatch[0].trim();
      od.quickVideoAgreed                       = true;
      session.prospectData.bossEmailAgreed      = true;
      updated.push('bossEmail');
      updated.push('quickVideoAgreed');
    }
  }
  if (!od.quickVideoAgreed && /\b(video|send\s+(?:the\s+)?video|send\s+it\s+to\s+my\s+(?:vp|boss|director))\b/i.test(callerSpeech)) {
    od.quickVideoAgreed = true;
    updated.push('quickVideoAgreed');
  }

  // Determine if we have enough to deliver confirmation
  var coreSlots   = ['phoneSystem', 'claimsSystem', 'workforceLocation'];
  var filledCore  = coreSlots.filter(function(s) { return od[s] !== null; }).length;
  var hasPilot    = od.tenCallPilotAgreed || session.prospectData.tenCallPilotAgreed;

  var speech = '';
  var isFinal = false;

  if (filledCore >= 2 && hasPilot) {
    // Enough to confirm — deliver onboarding confirmation
    if (lang === 'es') {
      speech =
        'Perfecto \u2014 he registrado sus detalles de descubrimiento y marcado su Piloto de 10 Llamadas para configuraci\u00f3n. ' +
        'Recibir\u00e1 una invitaci\u00f3n de calendario para el inicio del Piloto de 30 minutos ' +
        'y un enlace de portal de carga seguro por SMS para las 10 grabaciones y su hoja de reglas de QA. ' +
        'Ejecutamos el piloto bajo NDA con t\u00e9rminos de retenci\u00f3n y destrucci\u00f3n de datos definidos por el cliente \u2014 ' +
        'sus grabaciones de llamadas se usan \u00fanicamente para la calificaci\u00f3n solicitada y nunca entrenan ning\u00fan modelo p\u00fablico.';
    } else {
      speech =
        'Perfect \u2014 I\'ve locked in your discovery details and flagged your 10-Call Pilot for setup. ' +
        'You will receive a calendar invite to the 30-minute Pilot Kick-off ' +
        'and a secure upload portal link via SMS for the 10 recordings and your QA rules sheet. ' +
        'We execute the pilot under NDA with client-defined data retention and destruction terms \u2014 ' +
        'your call recordings are used solely for the requested scoring and never train any public model.';
    }
    session.salesPhase = 'act5_onboarding_capture';
    isFinal = true;
  } else {
    // Prompt for remaining slots
    var missing = [];
    if (!od.phoneSystem)      { missing.push(lang === 'es' ? 'su plataforma telef\u00f3nica' : 'your phone system'); }
    if (!od.claimsSystem)     { missing.push(lang === 'es' ? 'su sistema de reclamaciones' : 'your claims management system'); }
    if (!od.workforceLocation){ missing.push(lang === 'es' ? 'ubicaci\u00f3n del equipo' : 'your team\'s work location'); }
    if (!hasPilot)            { missing.push(lang === 'es' ? 'confirmaci\u00f3n del piloto de 10 llamadas' : '10-Call Pilot confirmation'); }

    if (lang === 'es') {
      speech = 'Anotado. A\u00fan necesito: ' + missing.join(', ') + '. \u00bfPuede compartir esos detalles?';
    } else {
      speech = 'Got that. Still need: ' + missing.join(', ') + '. Can you share those?';
    }
  }

  _appendTurn(session, 'narrator', speech);
  return { speech: speech, isFinal: isFinal, slotsUpdated: updated };
}

// ---------------------------------------------------------------------------
// MAIN TURN EVALUATOR
// ---------------------------------------------------------------------------

/**
 * Evaluates a caller speech turn and advances the session through the 5-Act flow.
 * This is the primary entry point for each caller utterance.
 *
 * @param {ClaimsSession} session
 * @param {string}        callerSpeech  - Raw STT transcript from caller.
 * @returns {{
 *   speech:        string,
 *   isFinal:       boolean,
 *   salesPhase:    string,
 *   intakeModel:   string|null,
 *   slotsUpdated:  string[]|undefined
 * }}
 */
function evaluateClaimsSalesTurn(session, callerSpeech) {
  if (!callerSpeech || typeof callerSpeech !== 'string') {
    callerSpeech = '';
  }

  _appendTurn(session, 'caller', callerSpeech);

  // Global Hard DNC check — instant 1-sentence polite exit in ANY act, zero pushback, rebuttalCount untouched
  if (DNC_PATTERN.test(callerSpeech)) {
    var globalDnc = _buildRebuttal(session, callerSpeech);
    return {
      speech:      globalDnc.speech,
      isFinal:     true,
      salesPhase:  session.salesPhase,
      intakeModel: session.prospectData.intakeModel
    };
  }

  var result = null;

  switch (session.salesPhase) {

    case 'act1_discovery': {
      var detectedModel = _detectIntakeModel(session, callerSpeech);

      if (detectedModel === null) {
        // Ambiguous — stay in act1, request clarification
        var bridge = _buildAct1Bridge('hybrid_tpa', session.language || 'en');
        _appendTurn(session, 'narrator', bridge);
        result = { speech: bridge, isFinal: false, salesPhase: session.salesPhase, intakeModel: session.prospectData.intakeModel };
      } else {
        // Deliver tailored Act 1 bridge and advance cleanly to Act 2
        var bridgeSpeech = _buildAct1Bridge(detectedModel, session.language || 'en');
        session.salesPhase = 'act2_call_audits';
        _appendTurn(session, 'narrator', bridgeSpeech);
        result = {
          speech:      bridgeSpeech,
          isFinal:     false,
          salesPhase:  session.salesPhase,
          intakeModel: session.prospectData.intakeModel
        };
      }
      break;
    }

    case 'act2_call_audits': {
      // Deliver Act 2 (6 Call Categories + Claim-File Heard-vs-Documented audits), then advance to Act 3
      var act2 = _buildAct2CallAudits(session);
      session.salesPhase = 'act3_summary_report';
      result = { speech: act2.speech, isFinal: false, salesPhase: session.salesPhase, intakeModel: session.prospectData.intakeModel };
      break;
    }

    case 'act3_summary_report': {
      // Deliver Act 3 (4-Part Executive Summary + Liability Diagram + Corrected Vehicle Diagrams + §4101), then advance to Act 4
      var act3 = _buildAct3SummaryReport(session);
      session.salesPhase = 'act4_close';
      result = { speech: act3.speech, isFinal: false, salesPhase: session.salesPhase, intakeModel: session.prospectData.intakeModel };
      break;
    }

    case 'act4_close': {
      // Check for pilot agreement, onboarding readiness, or direct discovery slots first
      var wantsOnboarding = /\b(get\s+started|how\s+do\s+we\s+start|sounds\s+great|move\s+forward|kick\s+off|let'?s\s+start|sign\s+up|start\s+the\s+pilot)\b/i.test(callerSpeech);
      var hasDiscoverySlot = SLOT_PATTERNS.phoneSystem.test(callerSpeech) || SLOT_PATTERNS.claimsSystem.test(callerSpeech) || SLOT_PATTERNS.bossEmail.test(callerSpeech);
      if (wantsOnboarding || hasDiscoverySlot || (AFFIRMATIVE_PATTERN.test(callerSpeech) && SLOT_PATTERNS.tenCallPilotAgreed.test(callerSpeech))) {
        if (AFFIRMATIVE_PATTERN.test(callerSpeech) && SLOT_PATTERNS.tenCallPilotAgreed.test(callerSpeech)) {
          session.prospectData.tenCallPilotAgreed = true;
          if (session.prospectData.onboardingDiscovery) session.prospectData.onboardingDiscovery.tenCallPilotAgreed = true;
        }
        session.salesPhase = 'act5_onboarding_capture';
        if (hasDiscoverySlot) {
          var preSlot = _extractOnboardingSlots(session, callerSpeech);
          result = { speech: preSlot.speech, isFinal: preSlot.isFinal, salesPhase: session.salesPhase, intakeModel: session.prospectData.intakeModel, slotsUpdated: preSlot.slotsUpdated };
        } else {
          var act5 = _buildAct5Transition(session);
          result = { speech: act5.speech, isFinal: false, salesPhase: session.salesPhase, intakeModel: session.prospectData.intakeModel };
        }
      } else {
        // Soft objection — deliver next rebuttal (1 -> 2 -> 3+ Fallback Micro-Yes)
        var rebuttalResult = _buildRebuttal(session, callerSpeech);
        result = { speech: rebuttalResult.speech, isFinal: rebuttalResult.isFinal, salesPhase: session.salesPhase, intakeModel: session.prospectData.intakeModel };
      }
      break;
    }

    case 'act5_onboarding_capture': {
      var slotResult = _extractOnboardingSlots(session, callerSpeech);
      result = {
        speech:       slotResult.speech,
        isFinal:      slotResult.isFinal,
        salesPhase:   session.salesPhase,
        intakeModel:  session.prospectData.intakeModel,
        slotsUpdated: slotResult.slotsUpdated
      };
      break;
    }

    default: {
      var fallback = session.language === 'es'
        ? 'Perd\u00f3n, no pude procesar esa respuesta. \u00bfPuede repetirlo?'
        : 'I did not catch that. Could you repeat that?';
      _appendTurn(session, 'narrator', fallback);
      result = { speech: fallback, isFinal: false, salesPhase: session.salesPhase, intakeModel: session.prospectData.intakeModel };
    }
  }

  return result;
}

// ---------------------------------------------------------------------------
// OBJECTION & QA HANDLER
// ---------------------------------------------------------------------------

/**
 * Handles explicit objection categories and Section 4101 guardrail questions.
 * Returns a targeted response without consuming a rebuttal slot unless it is a
 * true buying objection.
 *
 * Recognized objection categories:
 *   - 'budget'       - cost / pricing concern
 *   - 'it_security'  - IT integration, data security, network access
 *   - 'gdpr_data'    - data privacy, HIPAA, PII
 *   - 'adjudication' - questions about whether AxiRate(tm) makes coverage/liability decisions
 *   - 'timing'       - "not right now", "maybe next quarter"
 *   - 'unknown'      - catch-all
 *
 * @param {ClaimsSession} session
 * @param {string}        callerSpeech
 * @returns {{ speech: string, objectionCategory: string, isFinal: boolean }}
 */
function handleClaimsObjectionsAndQA(session, callerSpeech) {
  if (!callerSpeech || typeof callerSpeech !== 'string') {
    callerSpeech = '';
  }

  var lang     = session.language || 'en';
  var speech   = '';
  var category = 'unknown';
  var isFinal  = false;

  // Hard DNC check first
  if (DNC_PATTERN.test(callerSpeech)) {
    speech   = lang === 'es'
      ? 'Entendido \u2014 le removemos de inmediato. Que tenga un excelente d\u00eda.'
      : 'Understood \u2014 we will remove you immediately. Have a great day.';
    category = 'dnc';
    isFinal  = true;
    _appendTurn(session, 'narrator', speech);
    if (!Array.isArray(session.prospectData.callerObjections)) {
      session.prospectData.callerObjections = [];
    }
    session.prospectData.callerObjections.push({ category: category, speech: callerSpeech.slice(0, 200), ts: Date.now() });
    return { speech: speech, objectionCategory: category, isFinal: isFinal };
  }

  // Section 4101 / adjudication guardrail
  if (/\b(adjudicat|liabilit|fault|reserves?|coverage\s+decision|who\s+is\s+at\s+fault|determine\s+fault|cover\s+or\s+not)\b/i.test(callerSpeech)) {
    category = 'adjudication';
    if (lang === 'es') {
      speech =
        'Pregunta excelente y cr\u00edtica \u2014 AxiRate\u2122 NO adjudica responsabilidad, cobertura ni reservas. ' +
        'AxiRate\u2122 confirma o se\u00f1ala discrepancias con el ID de regla, la cita textual y la marca de tiempo, ' +
        'y los ajustadores licenciados retienen el 100% de la autoridad de decisi\u00f3n. ' +
        'Esto protege a su operaci\u00f3n del alcance no autorizado de pr\u00e1ctica bajo la Secci\u00f3n 4101.';
    } else {
      speech =
        'Critical question \u2014 AxiRate\u2122 does NOT adjudicate liability, coverage, or reserves. ' +
        'AxiRate\u2122 confirms or flags discrepancies with rule ID, verbatim quote, and timestamp, ' +
        'and licensed adjusters retain 100% of all decision-making authority. ' +
        'This keeps your operation clear of unauthorized practice exposure under Section 4101.';
    }
  }

  // IT security / integration concern
  else if (/\b(it\s+security|integration|api|network|access|firewall|vpn|data\s+security|infosec|soc\s*2|iso\s*27001)\b/i.test(callerSpeech)) {
    category = 'it_security';
    if (lang === 'es') {
      speech =
        'Sin integraci\u00f3n de TI en absoluto \u2014 AxiRate\u2122 opera completamente fuera de su red. ' +
        'Usted nos env\u00eda grabaciones a trav\u00e9s de un portal de carga seguro, y recibe los informes de vuelta, ' +
        'sin acceso API, sin conexi\u00f3n de red, sin credenciales compartidas, todo bajo NDA con destrucci\u00f3n de datos definida por el cliente.';
    } else {
      speech =
        'Zero IT integration required \u2014 AxiRate\u2122 operates completely outside your network. ' +
        'You send recordings through a secure upload portal and receive reports back, ' +
        'no API access, no network connection, no shared credentials, all under NDA with client-defined data destruction terms.';
    }
  }

  // Data privacy / GDPR / HIPAA concern
  else if (/\b(privacy|gdpr|hipaa|pii|personal\s+data|data\s+retention|delete|destroy|recordings?\s+stored)\b/i.test(callerSpeech)) {
    category = 'gdpr_data';
    if (lang === 'es') {
      speech =
        'Sus grabaciones se usan \u00fanicamente para la puntuaci\u00f3n solicitada y nunca entrenan ning\u00fan modelo p\u00fablico. ' +
        'Los t\u00e9rminos de retenci\u00f3n y destrucci\u00f3n son definidos por el cliente y se documentan en el NDA previo al piloto. ' +
        'No retenemos datos despu\u00e9s de la entrega del informe a menos que usted nos instruya expl\u00edcitamente lo contrario.';
    } else {
      speech =
        'Your recordings are used solely for the requested scoring and never train any public model. ' +
        'Retention and destruction terms are client-defined and documented in the pre-pilot NDA. ' +
        'We do not retain data after report delivery unless you explicitly instruct otherwise.';
    }
  }

  // Budget / pricing concern
  else if (/\b(budget|cost|price|pricing|expensive|afford|how\s+much|what\s+does\s+it\s+cost|investment)\b/i.test(callerSpeech)) {
    category = 'budget';
    // Zero-Price Law — never quote figures
    if (lang === 'es') {
      speech =
        'El precio se estructura despu\u00e9s del Piloto de 10 Llamadas, no antes \u2014 ' +
        'para que usted vea sus propios hallazgos con sus propias grabaciones primero. ' +
        'El piloto en s\u00ed es sin compromiso y sin cargo hasta que decida avanzar.';
    } else {
      speech =
        'Pricing is scoped after the 10-Call AxiRate\u2122 Pilot, not before \u2014 ' +
        'so you see your own findings with your own recordings first. ' +
        'The pilot itself is no-commitment and no-charge until you decide to move forward.';
    }
  }

  // Timing / "not right now" objection
  else if (/\b(not\s+right\s+now|later|next\s+quarter|next\s+year|maybe\s+later|too\s+busy|busy\s+season|not\s+a\s+good\s+time)\b/i.test(callerSpeech)) {
    category = 'timing';
    if (lang === 'es') {
      speech =
        'Entendido \u2014 el piloto toma menos de una hora de su tiempo y lo ejecutamos completamente fuera de sus sistemas. ' +
        '\u00bfTendr\u00eda sentido al menos capturar la informaci\u00f3n del piloto hoy para que podamos iniciarlo cuando tenga ventana? ' +
        'El jefe de su equipo de QA recibir\u00e1 el resumen completo sin ninguna acci\u00f3n de TI de su parte.';
    } else {
      speech =
        'Understood \u2014 the pilot takes less than an hour of your time and we run it entirely outside your systems. ' +
        'Would it make sense to at least lock in the pilot details today so we can kick it off when your window opens? ' +
        'Your QA team lead gets the full summary with zero IT action on your end.';
    }
  }

  // Generic / unknown objection
  else {
    category = 'unknown';
    if (lang === 'es') {
      speech =
        'Gracias por compartir eso \u2014 \u00bfpuede decirme cu\u00e1l es su principal preocupaci\u00f3n en este momento? ' +
        'Queremos asegurarnos de que el piloto est\u00e9 estructurado exactamente alrededor de su configuraci\u00f3n y prioridades.';
    } else {
      speech =
        'Thanks for sharing that \u2014 can you tell me what your primary concern is right now? ' +
        'We want to make sure the pilot is structured exactly around your setup and priorities.';
    }
  }

  _appendTurn(session, 'narrator', speech);

  if (!Array.isArray(session.prospectData.callerObjections)) {
    session.prospectData.callerObjections = [];
  }
  session.prospectData.callerObjections.push({ category: category, speech: callerSpeech.slice(0, 200), ts: Date.now() });

  return { speech: speech, objectionCategory: category, isFinal: isFinal };
}

// ---------------------------------------------------------------------------
// SESSION INTEGRITY VALIDATOR
// ---------------------------------------------------------------------------

/**
 * Validates a session against all brand, compliance, and structural laws.
 * Scans all narrator turns for violations.
 *
 * @param {ClaimsSession} session
 * @returns {{
 *   ok: boolean,
 *   checks: {
 *     zeroPriceLaw:               boolean,
 *     zeroBrandLeakage:           boolean,
 *     nonAdjudicationGuard:       boolean,
 *     rebuttalPersistenceOk:      boolean,
 *     bossEmailCaptureAttempted:  boolean,
 *     intakeModelDetected:        boolean
 *   }
 * }}
 */
function validateClaimsSessionIntegrity(session) {
  var narratorText = '';

  if (Array.isArray(session.turns)) {
    session.turns.forEach(function(turn) {
      if (turn.role === 'narrator' || turn.speaker === 'narrator') {
        narratorText += ' ' + (turn.content || turn.text || '');
      }
    });
  }

  var zeroPriceLaw          = !PRICE_PATTERN.test(narratorText);
  var zeroBrandLeakage      = !BRAND_LEAK_PATTERN.test(narratorText);
  var nonAdjudicationGuard  = !ADJUDICATION_PATTERN.test(narratorText);
  var rebuttalPersistenceOk = (
    session.prospectData &&
    typeof session.prospectData.rebuttalCount === 'number' &&
    session.prospectData.rebuttalCount >= 0
  );
  var bossEmailCaptureAttempted = (
    session.prospectData &&
    (session.prospectData.bossEmailAgreed === true ||
     (session.prospectData.onboardingDiscovery &&
      session.prospectData.onboardingDiscovery.bossEmail !== null))
  );
  var intakeModelDetected = (
    session.prospectData &&
    session.prospectData.intakeModel !== null
  );

  var ok = (
    zeroPriceLaw &&
    zeroBrandLeakage &&
    nonAdjudicationGuard &&
    rebuttalPersistenceOk &&
    bossEmailCaptureAttempted &&
    intakeModelDetected
  );

  return {
    ok: ok,
    checks: {
      zeroPriceLaw:              zeroPriceLaw,
      zeroBrandLeakage:          zeroBrandLeakage,
      nonAdjudicationGuard:      nonAdjudicationGuard,
      rebuttalPersistenceOk:     rebuttalPersistenceOk,
      bossEmailCaptureAttempted: bossEmailCaptureAttempted,
      intakeModelDetected:       intakeModelDetected
    }
  };
}

// ---------------------------------------------------------------------------
// INTERNAL HELPERS
// ---------------------------------------------------------------------------

/**
 * Appends a turn to session.turns and updates session.transcript.
 *
 * @param {ClaimsSession} session
 * @param {'caller'|'narrator'} role
 * @param {string}              content
 */
function _appendTurn(session, role, content) {
  if (!Array.isArray(session.turns)) { session.turns = []; }
  session.turns.push({ role: role, content: content, ts: Date.now() });
  session.transcript += (session.transcript ? '\n' : '') + role.toUpperCase() + ': ' + content;
}

// ---------------------------------------------------------------------------
// EXPORTS
// ---------------------------------------------------------------------------

module.exports = {
  createClaimsSession,
  buildClaimsOpeningGreeting,
  evaluateClaimsSalesTurn,
  handleClaimsObjectionsAndQA,
  validateClaimsSessionIntegrity,
  INTAKE_MODEL_PATTERNS
};
