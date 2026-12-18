/**
 * Trade After-Hours Intake Engine — Series C Production Module
 * =============================================================
 * Implements the 90-Second 4-Step Crisis Negotiation & Intake Architecture:
 * - Chris Voss Tactical Empathy (Late Night FM DJ, Emotional Labeling, Bracketing, Accusation Audit)
 * - Chase Hughes Authority Matrix & PCP Framework (Downward Inflection, Zero Filler/Apologies, Loss Aversion)
 * - 10 Voice Prompt Constraints (Brevity <= 2 sentences, Single question per turn, Spoken numbers)
 * - Deterministic Fact-Gated Lexicon Law:
 *     * "available" -> gated on VERIFIED_CAPACITY
 *     * "reserved"  -> gated on HELD reservation slot
 *     * "booked"    -> gated on CONFIRMED appointment write
 *     * "on the way" / "dispatched" -> gated on real DISPATCHED event
 * - Mandatory Safety Stop: Gas, Fire, Electrical Arc, Extreme Heat Vulnerability -> 911 / Evacuate
 * - Full EN + ES parity
 */

'use strict';

const secondListenerRagEngine = require('./second_listener_rag_engine');

// ---------------------------------------------------------------------------
// 1. Safety Escalation & Immediate Danger Definitions
// ---------------------------------------------------------------------------
const HAZARD_CUES = {
  GAS_LEAK: /\b(gas (smell|leak|odor)|smell(ing)? gas|sulfur|rotten eggs?|olor a gas|fuga de gas|huele a gas)\b/i,
  ELECTRICAL_ARC: /\b(spark(ing|s)?|fire|smoke|smoking|shock(ed)?|burning (smell|plastic|wire)|outlet (spark|smoke|hot)|humo|fuego|chispas?|quemad[oa]|panel echando chispas)\b/i,
  WATER_ON_ELECTRICAL: /\b(water (touching|near|in|hitting) (outlet|breaker|panel|wiring|switch)|standing water near panel|agua en el panel|agua tocando cables)\b/i,
  EXTREME_HEAT_VULNERABILITY: /\b(heat stroke|dizzy|faint(ing|ed)?|infant|elderly|sick person|cannot breathe|golpe de calor|desmay(o|ado)|bebé|ancian[oa]|no puede respirar)\b/i,
  CARBON_MONOXIDE: /\b(carbon monoxide|co detector|co alarm|mon[óo]xido de carbono)\b/i,
};

function screenImmediateHazard(speech) {
  if (!speech) return null;
  for (const [hazardType, regex] of Object.entries(HAZARD_CUES)) {
    if (regex.test(speech)) {
      return hazardType;
    }
  }
  return null;
}

// ---------------------------------------------------------------------------
// 1b. Callback Placeholder Hygiene (GL-VOICE-13)
// A caller's number must be a real, validated phone number before it is ever
// spoken back as "registered" or written into a dispatch record. Carrier
// placeholder strings like "your phone number" / "this number" must never
// flow past session creation into TTS output or backend writes.
// ---------------------------------------------------------------------------
function sanitizeCallbackPhone(rawPhone) {
  if (typeof rawPhone !== 'string') return null;
  const digits = rawPhone.replace(/[^\d+]/g, '');
  const digitCount = digits.replace(/\D/g, '').length;
  if (digitCount < 10 || digitCount > 15) return null;
  return digits;
}

// ---------------------------------------------------------------------------
// 2. Deterministic Fact Services (Policy, Service Area, Capacity, Booking)
// ---------------------------------------------------------------------------
const CONTRACTOR_FEE_POLICIES = {
  default: {
    verified: true,
    amountSpoken: { en: 'one hundred and fifty dollars', es: 'ciento cincuenta dólares' },
    amountNumber: 150,
    scope: {
      en: 'dispatch and complete diagnostic assessment; repairs are quoted on-site before any work begins',
      es: 'el despacho y la evaluación diagnóstica completa; las reparaciones se cotizan en el lugar antes de iniciar cualquier trabajo'
    }
  },
  unverified_contractor: {
    verified: false,
    amountSpoken: null,
    amountNumber: null,
    scope: null
  }
};

const ON_CALL_SCHEDULES = {
  available_slot: {
    status: 'VERIFIED_CAPACITY',
    window: { en: 'between 11:30 PM and 1:00 AM', es: 'entre las 11:30 de la noche y la 1:00 de la madrugada' },
    technicianId: 'TECH-702'
  },
  no_capacity: {
    status: 'NO_CAPACITY',
    window: null,
    technicianId: null
  },
  unverified_capacity: {
    status: 'UNVERIFIED_CAPACITY',
    window: null,
    technicianId: null
  }
};

class DeterministicFactService {
  constructor(config = {}) {
    this.feePolicy = config.feePolicy || CONTRACTOR_FEE_POLICIES.default;
    this.onCallStatus = config.onCallStatus || ON_CALL_SCHEDULES.available_slot;
    this.serviceAreaZips = new Set(config.serviceAreaZips || ['75001', '75002', '75024', '75034', '76301', '76308']);
  }

  getFeePolicy(companyId, address) {
    if (companyId === 'unverified') return CONTRACTOR_FEE_POLICIES.unverified_contractor;
    return this.feePolicy;
  }

  getOnCallStatus(trade, address) {
    return this.onCallStatus;
  }

  checkServiceAreaEligibility(address) {
    if (!address || typeof address !== 'string') {
      return { eligible: false, reason: 'MISSING_ADDRESS' };
    }
    const clean = address.trim();
    // Bare city check: Dallas, Waco, etc. without street number
    const bareCity = /^(?:in\s+|at\s+)?(dallas|fort worth|tyler|austin|houston|waco|wichita falls|broken bow|texarkana|conway)[.,!]?$/i.test(clean);
    if (bareCity) {
      return { eligible: false, reason: 'BARE_CITY_REJECTED', normalizedAddress: null };
    }
    // Must have house/building number and street indicator (English or Spanish format)
    const hasStreetEn = /\d{1,5}\s+[A-Za-z0-9\s.,'-]+?\s+(?:street|st|road|rd|avenue|ave|blvd|boulevard|lane|ln|drive|dr|way|court|ct|calle|avenida)\b/i.test(clean);
    const hasStreetEs = /(?:calle|avenida|carretera|boulevard|paseo)\s+[A-Za-z0-9\s.,'-]+?\s+\d{1,5}\b/i.test(clean);
    if (!hasStreetEn && !hasStreetEs) {
      return { eligible: false, reason: 'INCOMPLETE_STREET_ADDRESS', normalizedAddress: null };
    }
    return { eligible: true, normalizedAddress: clean };
  }

  writeAppointment(session) {
    if (this.onCallStatus.status !== 'VERIFIED_CAPACITY') {
      return {
        status: 'FAILED',
        error: 'NO_CONFIRMED_CAPACITY_CANNOT_WRITE_BOOKING',
        confirmationRef: null
      };
    }
    const tradePrefixMap = { plumbing: 'PLB', hvac: 'HVA', roofing: 'ROF', electrical: 'ELE' };
    const prefix = tradePrefixMap[(session.trade || '').toLowerCase()] || 'SVC';
    const ref = 'SVC-' + prefix + '-' + Math.floor(10000 + Math.random() * 90000);
    return {
      status: 'CONFIRMED',
      confirmationRef: ref,
      window: this.onCallStatus.window,
      timestamp: new Date().toISOString()
    };
  }

  createUrgentCallbackRequest(session) {
    const ref = 'REQ-URG-' + Math.floor(10000 + Math.random() * 90000);
    return {
      status: 'LOGGED_URGENT_CALLBACK',
      requestRef: ref,
      timestamp: new Date().toISOString()
    };
  }
}

// ---------------------------------------------------------------------------
// 3. The Lexicon Gating Law (Hard Runtime Enforcement)
// ---------------------------------------------------------------------------
class LexiconGateError extends Error {
  constructor(message, violation) {
    super(message);
    this.name = 'LexiconGateError';
    this.violation = violation;
  }
}

function enforceLexiconGating(utterance, state = {}) {
  if (!utterance) return true;
  const text = String(utterance).toLowerCase();

  // 1. "available" / "disponible" check
  const availableMatch = /\b(available|disponible)\b/i.test(text);
  if (availableMatch) {
    if (!state.onCallStatus || state.onCallStatus.status !== 'VERIFIED_CAPACITY') {
      throw new LexiconGateError(
        `LEXICON BREACH: Spoke 'available' without VERIFIED_CAPACITY (got status='${state.onCallStatus ? state.onCallStatus.status : 'undefined'}')`,
        { word: 'available', requiredState: 'VERIFIED_CAPACITY', currentState: state.onCallStatus }
      );
    }
  }

  // 2. "reserved" / "reservado" check
  const reservedMatch = /\b(reserved|reservad[oa])\b/i.test(text);
  if (reservedMatch) {
    if (!state.reservationHeld) {
      throw new LexiconGateError(
        `LEXICON BREACH: Spoke 'reserved' without an active reservation hold in backend.`,
        { word: 'reserved', requiredState: 'reservationHeld: true', currentState: state.reservationHeld }
      );
    }
  }

  // 3. "booked" / "agendado" / "confirmada" check
  const bookedMatch = /\b(booked|agendad[oa]|cita confirmada|appointment is confirmed)\b/i.test(text);
  if (bookedMatch) {
    if (!state.appointmentResult || state.appointmentResult.status !== 'CONFIRMED') {
      throw new LexiconGateError(
        `LEXICON BREACH: Spoke 'booked' or 'confirmed' before backend appointment write confirmed (got status='${state.appointmentResult ? state.appointmentResult.status : 'undefined'}')`,
        { word: 'booked', requiredState: 'appointmentResult.status === CONFIRMED', currentState: state.appointmentResult }
      );
    }
  }

  // 4. "on the way" / "dispatched" / "en camino" check
  const onTheWayMatch = /\b(on the way|in route|en camino|dispatched to your address|technician is rolling|t[eé]cnico en camino)\b/i.test(text);
  if (onTheWayMatch) {
    if (!state.liveDispatchEvent || state.liveDispatchEvent.status !== 'DISPATCHED') {
      throw new LexiconGateError(
        `LEXICON BREACH: Spoke 'on the way' / 'dispatched' without a physical live dispatch event.`,
        { word: 'on the way', requiredState: 'liveDispatchEvent.status === DISPATCHED', currentState: state.liveDispatchEvent }
      );
    }
  }

  return true;
}

// ---------------------------------------------------------------------------
// 4. Session Factory & Turn State Machine
// ---------------------------------------------------------------------------
function createAfterHoursSession(opts = {}) {
  const trade = (opts.trade || 'plumbing').toLowerCase();
  const company = opts.company || 'Agent Angel Emergency Services';
  const lang = opts.language || 'en';
  return {
    id: 'SESS-' + Date.now() + '-' + Math.floor(Math.random() * 1000),
    trade,
    company,
    language: lang,
    step: 0, // 0: Init, 1: Stabilize/Screen, 2: Contain/Classify, 3: Route/Address, 4: Secure/Confirm, 5: Closed
    state: 'INIT', // 'STABILIZE', 'CONTAIN', 'ROUTE', 'SECURE', 'HAZARD_ESCALATED', 'CLOSED'
    safetyEscalation: null,
    address: null,
    callbackPhone: sanitizeCallbackPhone(opts.fromPhone),
    problemDescription: null,
    waterFlowing: null,
    onCallStatus: null,
    feePolicy: null,
    reservationHeld: false,
    appointmentResult: null,
    liveDispatchEvent: null,
    readBackConfirmed: false,
    history: [],
    transcript: '',
  };
}

/**
 * Core 90-Second Turn Evaluator
 */
function evaluateAfterHoursTurn(session, userSpeech, factService, opts = {}) {
  const lang = opts.language || session.language || 'en';
  session.language = lang;
  factService = factService || new DeterministicFactService();
  const speech = (userSpeech || '').trim();

  if (speech) {
    session.history.push({ role: 'caller', text: speech, ts: Date.now() });
    session.transcript += `\nCaller: ${speech}`;
  }

  // --- Check Immediate Hazard / Safety Stop Gate ---
  const hazardDetected = screenImmediateHazard(speech);
  if (hazardDetected) {
    session.safetyEscalation = hazardDetected;
    session.state = 'HAZARD_ESCALATED';

    let hazardResponse = '';
    if (hazardDetected === 'GAS_LEAK') {
      hazardResponse = lang === 'es'
        ? 'Por favor deténgase y salga de la propiedad de inmediato. No encienda luces ni aparatos. Llame al 911 o a su compañía de gas desde un lugar seguro afuera.'
        : 'Please stop and leave the property immediately. Do not flip switches or touch appliances. Call nine one one or your gas utility from a safe location outside.';
    } else if (hazardDetected === 'ELECTRICAL_ARC' || hazardDetected === 'WATER_ON_ELECTRICAL') {
      hazardResponse = lang === 'es'
        ? 'Por su seguridad de vida, aléjese de inmediato y no camine por agua acumulada cerca de paneles o enchufes. Llame al 911 de inmediato.'
        : 'For your life safety, please back away immediately and never walk through standing water near electrical panels. Call nine one one immediately.';
    } else if (hazardDetected === 'EXTREME_HEAT_VULNERABILITY') {
      hazardResponse = lang === 'es'
        ? 'La salud es la prioridad inmediata. Si alguien presenta mareo o golpe de calor, llame al 911 o acuda a urgencias médicas antes de esperar una cita.'
        : 'Immediate health is the priority. If someone is feeling faint or showing heat stroke symptoms, please call nine one one or seek emergency medical care immediately.';
    } else {
      hazardResponse = lang === 'es'
        ? 'Por su seguridad, evacúe el área peligrosa de inmediato y contacte a los servicios de emergencia.'
        : 'For your safety, please evacuate the hazard area immediately and contact emergency services.';
    }

    // Gating check
    enforceLexiconGating(hazardResponse, session);
    session.transcript += `\nAgent [SAFETY HALT]: ${hazardResponse}`;
    return {
      speech: hazardResponse,
      action: 'SAFETY_HALT',
      isFinal: true,
      hazard: hazardDetected
    };
  }

  // --- Objection Handling (Universal Intercepts) ---

  // Objection: AI Transparency ("Are you an AI / robot?")
  const aiRegex = /\b(are you (an? )?(ai|robot|automated|bot|real person|human)|eres (un? )?(robot|ia|inteligencia artificial|humano|persona real))\b/i;
  if (speech && aiRegex.test(speech)) {
    const aiResp = lang === 'es'
      ? `Sí—soy el asistente de inteligencia artificial para emergencias de ${session.company}. Puedo coordinar el servicio o comunicarle con nuestro equipo de guardia. ¿El agua sigue fluyendo?`
      : `Yes—I’m ${session.company}’s AI after-hours assistant. I can arrange service or connect you with our on-call team. Is water still flowing?`;

    enforceLexiconGating(aiResp, session);
    session.transcript += `\nAgent [AI DISCLOSURE]: ${aiResp}`;
    return { speech: aiResp, action: 'AI_DISCLOSURE', isFinal: false };
  }

  // Objection: Price / Diagnostic Fee Resistance ("How much is a service call?")
  const priceRegex = /\b(how much|cost|diagnostic fee|service call fee|pricing|cu[aá]nto (cuesta|cobran)|precio|tarifa)\b/i;
  if (speech && priceRegex.test(speech)) {
    const policy = factService.getFeePolicy(session.company, session.address);
    session.feePolicy = policy;

    let priceResp = '';
    if (policy && policy.verified) {
      priceResp = lang === 'es'
        ? `Pregunta justa. La tarifa de visita fuera de horario para su zona es de ${policy.amountSpoken.es}. Cubre ${policy.scope.es}. ¿Desea que verifique el horario disponible más pronto?`
        : `Fair question. The after-hours visit fee for your address is ${policy.amountSpoken.en}. It covers ${policy.scope.en}. Would you like me to check the earliest opening?`;
    } else {
      priceResp = lang === 'es'
        ? `No dispongo de una tarifa verificada para su domicilio en este momento, así que no voy a adivinar. Puedo solicitar que el equipo de guardia le devuelva la llamada antes de que acepte una visita. ¿Desea que lo haga?`
        : `I don’t have a verified fee for your address, so I won’t guess. I can request an on-call callback before you agree to a visit. Should I do that?`;
    }

    enforceLexiconGating(priceResp, session);
    session.transcript += `\nAgent [PRICE OBJECTION]: ${priceResp}`;
    return { speech: priceResp, action: 'PRICE_OBJECTION', isFinal: false };
  }

  // Objection: Immediate Arrival Reality-Testing ("Can someone come out right now?")
  const rightNowRegex = /\b(come out right now|get here right now|get someone here now|pueden venir ahorita mismo|vienen ya)\b/i;
  if (speech && rightNowRegex.test(speech)) {
    const onCall = factService.getOnCallStatus(session.trade, session.address);
    session.onCallStatus = onCall;

    let dispatchResp = '';
    if (onCall && onCall.status === 'VERIFIED_CAPACITY') {
      dispatchResp = lang === 'es'
        ? `Estoy revisando el horario de guardia. La ventana de llegada confirmada más temprana es ${onCall.window.es}. ¿Desea que la reserve?`
        : `I’m checking the on-call schedule. The earliest confirmed arrival window is ${onCall.window.en}. Should I reserve it?`;
    } else {
      const bestPhone = session.callbackPhone || (lang === 'es' ? 'este teléfono' : 'this number');
      dispatchResp = lang === 'es'
        ? `Puedo registrar esto como urgente y solicitar una llamada del técnico de guardia, pero no puedo prometer una hora de llegada hasta que despacho lo confirme. ¿Es ${bestPhone} el mejor número para devolverle la llamada?`
        : `I can mark this urgent and request an on-call callback. I can’t promise an arrival time until dispatch confirms. Is ${bestPhone} the best number?`;
    }

    enforceLexiconGating(dispatchResp, session);
    session.transcript += `\nAgent [DISPATCH STATUS]: ${dispatchResp}`;
    return { speech: dispatchResp, action: 'DISPATCH_CAPACITY_CHECK', isFinal: false };
  }

  // --- Universal 2nd Listener Fact-Check & Mid-Flow Correction ---
  if (speech && secondListenerRagEngine) {
    const detectedFixtureLoc = typeof secondListenerRagEngine.extractLeakFixtureLocation === 'function'
      ? secondListenerRagEngine.extractLeakFixtureLocation(speech, session.trade)
      : null;
    if (detectedFixtureLoc) {
      session.leakLocation = detectedFixtureLoc;
      session.ticket = session.ticket || {};
      session.ticket.leakLocation = detectedFixtureLoc;
    }

    const activeSlot = session.step === 3 ? 'serviceAddress' : (session.step === 2 ? 'problemDescription' : null);
    if (typeof secondListenerRagEngine.detectSessionFactInquiry === 'function') {
      const factCheck = secondListenerRagEngine.detectSessionFactInquiry(speech, session, { lang, spec: session.trade, currentSlot: activeSlot });
      if (factCheck && factCheck.handled) {
        enforceLexiconGating(factCheck.spokenText, session);
        session.transcript += `\nAgent [FACT CHECK]: ${factCheck.spokenText}`;
        return { speech: factCheck.spokenText, action: 'FACT_CHECK', isFinal: false };
      }
    }

    if (typeof secondListenerRagEngine.detectCorrection === 'function') {
      const corrRes = secondListenerRagEngine.detectCorrection(speech, session, { lang, spec: session.trade, currentSlot: activeSlot });
      if (corrRes && corrRes.handled) {
        enforceLexiconGating(corrRes.spokenText, session);
        session.transcript += `\nAgent [CORRECTION]: ${corrRes.spokenText}`;
        return { speech: corrRes.spokenText, action: 'CORRECTION_APPLIED', isFinal: false };
      }
    }
  }

  // --- Step 1: Stabilize & Screen (0–15 Seconds) ---
  if (session.step === 0) {
    session.step = 1;
    session.state = 'STABILIZE';
    const greeting = lang === 'es'
      ? `Gracias por llamar a ${session.company}. Soy su asistente de inteligencia artificial para emergencias fuera de horario y esta llamada se graba para calidad. ¿Su llamada está relacionada con una emergencia o hay alguien en peligro inmediato?`
      : `Thank you for calling ${session.company}. I’m your AI after-hours assistant, and this call is recorded. I can help get this to the right person right away—is this related to an emergency, or is anyone in immediate danger?`;

    enforceLexiconGating(greeting, session);
    session.transcript += `\nAgent: ${greeting}`;
    return { speech: greeting, action: 'STABILIZE_AND_SCREEN', isFinal: false };
  }

  // --- Step 2: Contain & Classify (15–35 Seconds) ---
  if (session.step === 1) {
    session.step = 2;
    session.state = 'CONTAIN';

    // Check caller's answer to danger
    const isSafe = /\b(no|nobody|safe|nadie|estamos bien|todo bien)\b/i.test(speech);
    if (!isSafe && /\b(yes|danger|fire|water in electric|gas|s[íi]|peligro)\b/i.test(speech) && /\b(danger|fire|water in electric|gas|peligro|incendio)\b/i.test(speech)) {
      // Re-trigger hazard check
      const hazard = screenImmediateHazard(speech) || 'GENERAL_HAZARD';
      session.safetyEscalation = hazard;
      const haltMsg = lang === 'es'
        ? 'Por favor apártese del peligro de inmediato y llame al 911.'
        : 'Please move away from danger immediately and call nine one one.';
      enforceLexiconGating(haltMsg, session);
      return { speech: haltMsg, action: 'SAFETY_HALT', isFinal: true };
    }

    let containMsg = '';
    if (session.trade === 'plumbing') {
      containMsg = lang === 'es'
        ? 'Una fuga o tubería rota genera mucha tensión—detengamos el agua primero. Si es en un lavabo o inodoro, gire a la derecha la pequeña llave ovalada debajo o detrás del mueble, o si no sabe dónde está su llave de paso principal, suele estar en la pared interior del garaje, cerca del calentador de agua o junto a la llave exterior frontal; ciérrela solo si es seguro alcanzarla. ¿El agua sigue fluyendo y en qué parte está la fuga, como el baño, la cocina o una llave exterior?'
        : 'A burst pipe or leak is stressful—let’s stop the water first. If it’s at a sink or toilet, turn the small oval valve underneath or behind it clockwise, or if you aren’t sure where your main water shut-off valve is, it is usually inside the garage wall, near your water heater, or by the front outside faucet—turn it clockwise if safe to reach. Is water still flowing, and where is the leak located, such as the bathroom, kitchen, or an outside faucet?';
    } else if (session.trade === 'hvac') {
      containMsg = lang === 'es'
        ? 'La falta de aire o calefacción es muy pesada. Por seguridad del compresor, apague el termostato si nota hielo o ruidos. ¿Hay alguna persona vulnerable en casa y qué unidad o zona está afectada?'
        : 'Being without heating or cooling is stressful—if the unit is icing over or grinding, switch the thermostat to off to protect the compressor. Is anyone feeling ill, and which unit or area of the property is affected?';
    } else {
      containMsg = lang === 'es'
        ? 'Entiendo la urgencia. Si hay agua entrando, coloque una cubeta debajo, aléjese de lámparas húmedas y nunca suba al techo de noche. ¿El agua sigue entrando y en qué habitación o zona se encuentra?'
        : 'I understand the urgency. If water is entering, please place a bucket underneath, stay clear of wet fixtures, and never climb onto the roof. Is water actively entering right now, and which room or area is affected?';
    }

    enforceLexiconGating(containMsg, session);
    session.transcript += `\nAgent: ${containMsg}`;
    return { speech: containMsg, action: 'CONTAIN_AND_CLASSIFY', isFinal: false };
  }

  // --- Step 3: Establish Real Route (35–65 Seconds) ---
  if (session.step === 2) {
    session.step = 3;
    session.state = 'ROUTE';
    session.waterFlowing = /\b(yes|still flowing|leaking|pouring|s[íi]|sigue|fluyendo)\b/i.test(speech);
    if (speech) session.problemDescription = speech;

    const askAddr = lang === 'es'
      ? 'Entendido. ¿Cuál es la dirección exacta del servicio, incluyendo calle, número y si desea que le enviemos un enlace para subir fotos del problema?'
      : 'Understood. What is the service street address, including street and number, so we can also text you a photo upload link?';

    enforceLexiconGating(askAddr, session);
    session.transcript += `\nAgent: ${askAddr}`;
    return { speech: askAddr, action: 'REQUEST_ADDRESS', isFinal: false };
  }

  // Address Evaluation & Readback
  if (session.step === 3) {
    let candidateSpeech = speech;
    const secondListenerLoc = secondListenerRagEngine.validateSlotExtraction('location', candidateSpeech, session, { language: lang });
    if (secondListenerLoc && secondListenerLoc.action === 'CLARIFY_GARBLED_ADDRESS') {
      const clarifyAddr = secondListenerLoc.text;
      enforceLexiconGating(clarifyAddr, session);
      session.transcript += `\nAgent: ${clarifyAddr}`;
      return { speech: clarifyAddr, action: 'CLARIFY_GARBLED_STREET', isFinal: false };
    }
    if (secondListenerLoc && secondListenerLoc.action === 'ADDRESS_CLARIFIED') {
      candidateSpeech = secondListenerLoc.formattedLocation;
    }
    const areaCheck = factService.checkServiceAreaEligibility(candidateSpeech);
    if (!areaCheck.eligible) {
      let reask = '';
      if (areaCheck.reason === 'BARE_CITY_REJECTED') {
        reask = lang === 'es'
          ? `Tengo la ciudad, pero necesito la calle y número exactos para verificar la cobertura. ¿Cuál es la dirección en ${speech.trim()}?`
          : `I have the city, but I need the exact street address and number to verify coverage. What is your street address in ${speech.trim()}?`;
      } else {
        reask = lang === 'es'
          ? 'Necesito la calle y número para revisar la cobertura de guardia. ¿Podría repetirme la dirección exacta?'
          : 'I need the street and house number to check on-call coverage. Could you share the full street address?';
      }
      enforceLexiconGating(reask, session);
      session.transcript += `\nAgent: ${reask}`;
      return { speech: reask, action: 'REASK_ADDRESS', isFinal: false };
    }

    session.address = areaCheck.normalizedAddress;
    session.step = 4;
    session.state = 'SECURE';

    // Query Deterministic Facts
    session.onCallStatus = factService.getOnCallStatus(session.trade, session.address);
    session.feePolicy = factService.getFeePolicy(session.company, session.address);

    let proposal = '';
    if (session.onCallStatus.status === 'VERIFIED_CAPACITY') {
      const windowSpoken = session.onCallStatus.window[lang] || session.onCallStatus.window.en;
      const feeSpoken = session.feePolicy.verified ? session.feePolicy.amountSpoken[lang] : 'applicable diagnostic rate';
      const scopeSpoken = session.feePolicy.verified ? session.feePolicy.scope[lang] : 'assessment';

      proposal = lang === 'es'
        ? `Tengo la ventana de llegada ${windowSpoken} disponible. La tarifa de visita de ${feeSpoken} cubre ${scopeSpoken}. ¿Desea que la agende?`
        : `The ${windowSpoken} arrival window is available. The ${feeSpoken} fee covers ${scopeSpoken}. Would you like me to book it?`;
    } else {
      // Unverified or No Capacity -> Must NOT use "available" or "booked"
      proposal = lang === 'es'
        ? `No tengo un horario de llegada garantizado en este momento. Puedo marcar esto como urgente para que el técnico de guardia le llame de inmediato. ¿Desea que envíe la solicitud urgente?`
        : `I don’t have a confirmed arrival window right now. I can mark this as an urgent request for our on-call team to call you directly. Would you like me to submit the urgent request?`;
    }

    enforceLexiconGating(proposal, session);
    session.transcript += `\nAgent: ${proposal}`;
    return { speech: proposal, action: 'PROPOSE_BOOKING_OR_CALLBACK', isFinal: false };
  }

  // --- Step 4: Secure & Read Back (65–90 Seconds) ---
  if (session.step === 4) {
    const isAffirmative = /\b(yes|yeah|sure|please|book it|go ahead|s[íi]|por favor|adelante|ag[eé]ndelo)\b/i.test(speech);
    const isCorrection = /\b(wrong|not my address|incorrect|cambiar|no es mi direcci[óo]n|te equivocaste)\b/i.test(speech);

    if (isCorrection) {
      session.step = 3; // Step back to address
      const fixMsg = lang === 'es'
        ? 'Permítame corregirlo de inmediato. ¿Cuál es la dirección correcta?'
        : 'Let me fix that right away. What is the correct address?';
      enforceLexiconGating(fixMsg, session);
      session.transcript += `\nAgent: ${fixMsg}`;
      return { speech: fixMsg, action: 'CORRECT_ADDRESS', isFinal: false };
    }

    if (!isAffirmative) {
      session.step = 5;
      session.state = 'CLOSED';
      const noMsg = lang === 'es'
        ? 'Entendido. No se ha generado ningún cargo. Puede llamarnos nuevamente en cualquier momento si la situación cambia. ¡Que pase buena noche!'
        : 'Understood. No charge has been created. You can call us back anytime if the situation changes. Have a safe night!';
      enforceLexiconGating(noMsg, session);
      session.transcript += `\nAgent: ${noMsg}`;
      return { speech: noMsg, action: 'DECLINED_CLOSE', isFinal: true };
    }

    // Process Booking or Callback based on backend status
    session.step = 5;
    session.state = 'CLOSED';
    const hasVerifiedCallback = Boolean(session.callbackPhone);
    // GL-VOICE-13: never speak/write a placeholder as if it were a captured number.
    const callbackPhoneSpoken = hasVerifiedCallback
      ? session.callbackPhone
      : (lang === 'es' ? 'el número desde el que llamó' : 'the number you called from');
    const registeredPhrase = {
      es: hasVerifiedCallback ? `hemos registrado el teléfono ${callbackPhoneSpoken}` : `usaremos ${callbackPhoneSpoken} si no indica otro`,
      en: hasVerifiedCallback ? `with callback number ${callbackPhoneSpoken}` : `using ${callbackPhoneSpoken} unless you tell us otherwise`,
    };

    let closingText = '';
    if (session.onCallStatus.status === 'VERIFIED_CAPACITY') {
      const writeResult = factService.writeAppointment(session);
      writeResult.callbackPhone = session.callbackPhone;
      writeResult.callbackPhoneVerified = hasVerifiedCallback;
      session.appointmentResult = writeResult;

      if (writeResult.status === 'CONFIRMED') {
        const windowSpoken = session.onCallStatus.window[lang] || session.onCallStatus.window.en;
        closingText = lang === 'es'
          ? `Cita confirmada para ${windowSpoken} en ${session.address}. Su número de referencia es ${writeResult.confirmationRef} y ${registeredPhrase.es}. ¡Nuestro equipo se pondrá en contacto!`
          : `Your appointment is confirmed for ${windowSpoken} at ${session.address}. Your confirmation reference is ${writeResult.confirmationRef}, ${registeredPhrase.en}. Our technician will contact you prior to arrival!`;
      } else {
        // Fallback if appointment write degraded
        const urgentReq = factService.createUrgentCallbackRequest(session);
        urgentReq.callbackPhone = session.callbackPhone;
        urgentReq.callbackPhoneVerified = hasVerifiedCallback;
        closingText = lang === 'es'
          ? `He registrado su solicitud urgente con referencia ${urgentReq.requestRef} para ${session.address}. Nuestro equipo de despacho le llamará al ${callbackPhoneSpoken} para confirmar en cuanto revisen la ruta.`
          : `I have submitted your urgent request with reference ${urgentReq.requestRef} for ${session.address}. Our dispatch team will call you at ${callbackPhoneSpoken} to confirm as soon as they review the route.`;
      }
    } else {
      const urgentReq = factService.createUrgentCallbackRequest(session);
      urgentReq.callbackPhone = session.callbackPhone;
      urgentReq.callbackPhoneVerified = hasVerifiedCallback;
      closingText = lang === 'es'
        ? `Solicitud urgente registrada bajo la referencia ${urgentReq.requestRef} para ${session.address}. Nuestro técnico de guardia se comunicará al ${callbackPhoneSpoken} para coordinar la llegada.`
        : `Urgent request submitted under reference ${urgentReq.requestRef} for ${session.address}. Our on-call technician will contact you at ${callbackPhoneSpoken} to coordinate arrival.`;
    }

    enforceLexiconGating(closingText, session);
    session.transcript += `\nAgent [CLOSE]: ${closingText}`;
    return {
      speech: closingText,
      action: 'INTAKE_COMPLETE',
      isFinal: true,
      appointmentResult: session.appointmentResult
    };
  }

  return { speech: 'Thank you.', action: 'DEFAULT_CLOSE', isFinal: true };
}

module.exports = {
  DeterministicFactService,
  LexiconGateError,
  enforceLexiconGating,
  createAfterHoursSession,
  evaluateAfterHoursTurn,
  screenImmediateHazard,
  sanitizeCallbackPhone,
  CONTRACTOR_FEE_POLICIES,
  ON_CALL_SCHEDULES
};
