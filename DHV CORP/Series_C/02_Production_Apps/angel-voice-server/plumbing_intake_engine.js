'use strict';
/**
 * plumbing_intake_engine.js — P0 Life-Safety, Adversarial Speech, Authority & Fee Handler
 * =======================================================================================
 * Enforces Gate 2 (Safety Triage & Human De-Escalation) & Gate 3 (Zero False Confidence):
 *  1. Life-safety triage across 5 critical hazards (gas_leak, electrical_water_hazard,
 *     sewage_backup, scald_risk, flood_burst) plus immediate human de-escalation transfer.
 *  2. Zero diagnosis, zero repair pricing, zero unproved dispatch/arrival promises, and
 *     strictly conditional shutoff guidance ("only if in a dry, safe location").
 *  3. Adversarial ASR normalization & mid-sentence correction resolution.
 *  4. Fail-closed property authority verification (`canAuthorizeBilling: false` for unknown roles).
 *  5. Shop-policy-gated diagnostic fee objection handling.
 */

const LIFE_SAFETY_CATEGORIES = {
  gas_leak: {
    priority: 1,
    immediateTransfer: true,
    transferToHuman: true,
    patterns: [
      /\b(smell\s+(?:natural\s+)?(?:gas|propane)|smells?\s+(?:like|of)\s+(?:natural\s+)?(?:gas|propane)|(?:gas|propane)\s+(?:leak|odor|smell)|gas\s+(?:line|pipe|valve|meter|stove|heater)?\s*(?:is\s+)?leaking|leaking\s+(?:gas|propane)|rotten\s+egg|hiss(?:ing)?\s+gas|natural\s+gas\s+(?:smell|leak|odor)|can\s+smell\s+(?:natural\s+)?(?:gas|propane)|pilot\s+out\s+smell\s+gas|fuga\s+de\s+gas|escape\s+de\s+gas|se\s+escapa\s+(?:el\s+)?gas|sale\s+gas|(?:hay\s+)?olor\s+(?:fuerte\s+)?(?:a|de)\s+gas|huel[eo]\s+(?:mucho\s+)?(?:a\s+)?gas|huevos\s+podridos|silbido\s+de\s+gas)\b/i
    ],
    action: 'evacuate_and_call_911_transfer_human',
    script: {
      en: "STOP — if you smell gas or hear a hiss, please evacuate everyone from the building immediately. Do not flip any light switches, use appliances, or strike flames. Once you are safely outside, call 911 or your gas utility first. I am transferring this call to our on-call human staff right now.",
      es: "ALTO — si huele a gas o escucha un silbido, evacúe a todas las personas del edificio de inmediato. No toque interruptores de luz, no use aparatos eléctricos ni encienda llamas, fósforos o chispas. Cuando esté afuera en un lugar seguro, llame primero al 911 o a su compañía de gas. Estoy transfiriendo esta llamada a nuestro personal de guardia ahora mismo."
    }
  },
  electrical_water_hazard: {
    priority: 1,
    immediateTransfer: true,
    transferToHuman: true,
    patterns: [
      /\b(water\s+(?:is\s+)?(?:near|touching|in|hitting|around|by|reaching|dripping\s+on(?:to)?|leaking\s+(?:on(?:to)?|near)|pouring\s+(?:on(?:to)?|near)|spraying\s+(?:on(?:to)?|near)|getting\s+(?:on|into))\s+(?:the\s+|my\s+)?(?:electrical|outlet|outlets|breaker(?:\s+box)?|panel|wires|wiring|switch|fuse(?:\s+box)?|junction\s+box)|sparks?\s+(?:near|and)\s+water|water\s+(?:and|with)\s+sparks?|(?:outlet|breaker(?:\s+box)?|panel)\s+(?:is\s+)?(?:sparking|wet)|flooding\s+near\s+(?:breaker|panel|outlet|electrical)|agua\s+(?:cerca|tocando|en|llegando|goteando|cayendo)\s+(?:(?:de|del|sobre|en|a|al)(?:\s+(?:el|la|los|las))?\s+)?(?:enchufes?|panel(?:\s+el[eé]ctrico)?|caja\s+de\s+fusibles|pastillas|cables|electricidad|interruptor)|chispas?\s+(?:cerca\s+del\s+|y\s+)agua)\b/i
    ],
    action: 'stay_clear_of_water_call_911_transfer_human',
    script: {
      en: "For your safety, do not step into standing water or touch any electrical panels, outlets, or valves near water. Please stay clear of the area, call 911 if there is sparking or smoke, and hold while I connect you directly to our on-call human staff.",
      es: "Por su seguridad, no pise el agua acumulada ni toque paneles eléctricos, enchufes o válvulas cerca del agua. Manténgase alejado del área, llame al 911 si hay chispas o humo, y espere mientras lo comunico directamente con nuestro personal de guardia."
    }
  },
  sewage_backup: {
    priority: 1,
    immediateTransfer: true,
    transferToHuman: true,
    patterns: [
      /\b(raw\s+sewage|sew(?:er|age)\s+(?:is\s+)?(?:back(?:ing|ed)?\s+up|backup)|backed\s+up\s+sew(?:er|age)|sew(?:er|age)\s+(?:is\s+)?(?:coming|rising|bubbling)\s+(?:up|out)|sewage\s+in\s+(?:the\s+)?(?:basement|shower|tub|bathroom|house|floor|yard)|black\s*water|feces|toilet\s+(?:is\s+)?overflowing(?:\s+(?:with\s+)?sewage)?|main\s+drain\s+(?:is\s+)?backing\s+up|aguas\s+negras|drenaje\s+(?:se\s+est[aá]\s+)?(?:regresando|tapado|desbordando)|se\s+est[aá]\s+regresando\s+el\s+(?:drenaje|ba[ñn]o)|alcantarillado\s+(?:desbordando|regresando)|inodoro\s+(?:est[aá]\s+)?desbordando)\b/i
    ],
    action: 'biohazard_containment_transfer_human',
    script: {
      en: "Active sewage backup is a health hazard. Please stop using all water fixtures, toilets, and washing machines immediately, and keep children and pets out of the affected area. I am escalating your request to our on-call staff right now.",
      es: "El retorno de aguas negras es un riesgo sanitario. Deje de usar todos los grifos, inodoros y lavadoras de inmediato, y mantenga a los niños y mascotas fuera del área afectada. Estoy escalando su solicitud a nuestro personal de guardia en este momento."
    }
  },
  scald_risk: {
    priority: 1,
    immediateTransfer: true,
    transferToHuman: true,
    patterns: [
      /\b(scalding\s+water|water\s+(?:is\s+)?(?:scalding|boiling)|boiling\s+water(?:\s+from\s+(?:the\s+)?tap)?|steam\s+coming\s+out\s+of\s+(?:the\s+)?faucet|t&p\s+valve\s+blowing\s+steam|pressure\s+relief\s+valve\s+spraying\s+hot|water\s+heater\s+(?:is\s+)?exploding|hot\s+water\s+burn(?:ed|ing|s)?|burn(?:ed|ing)\s+by\s+(?:the\s+)?hot\s+water|agua\s+hirviendo|agua\s+demasiado\s+caliente|vapor\s+saliendo|riesgo\s+de\s+quemadura|quem[oó]\s+(?:con\s+)?(?:el\s+)?agua\s+caliente|calentador\s+(?:est[aá]\s+)?explotando)\b/i
    ],
    action: 'scald_stand_clear_transfer_human',
    script: {
      en: "Scalding water or steam is an immediate burn hazard. Please step back from the fixture or steam, keep everyone clear of the area, and only if your main cold-water shutoff valve is in a dry, safe location away from steam or electricity, you may turn it off. I am connecting you to our on-call staff now.",
      es: "El agua muy caliente o el vapor representa un riesgo inmediato de quemaduras. Aléjese de la llave o del vapor, mantenga a todos fuera del área, y solo si la llave de paso de agua fría está en un lugar seco y seguro lejos del vapor o la electricidad, puede cerrarla. Lo estoy comunicando con nuestro personal de guardia ahora."
    }
  },
  flood_burst: {
    priority: 1,
    immediateTransfer: true,
    transferToHuman: true,
    patterns: [
      /\b(pipe\s+(?:just\s+)?(?:burst|broke)|burst\s+pipe|broken\s+pipe|flooding(?:\s+the\s+(?:house|floor|basement|kitchen|garage|bathroom))?|water\s+(?:is\s+)?(?:everywhere|gushing|spraying|shooting\s+out)|water\s+pouring\s+through\s+(?:the\s+)?ceiling|ceiling\s+collaps(?:ing|ed)|uncontrollable\s+leak|gushing\s+water|spraying\s+water|tuber[íi]a\s+(?:reventada|rota)|tubo\s+(?:roto|reventado)|se\s+revent[óo]\s+(?:un\s+)?tubo|(?:se\s+inund[óo]|est[aá]\s+inundando|inundando)(?:\s+(?:la\s+casa|el\s+ba[ñn]o|el\s+piso|el\s+garaje))?|agua\s+(?:cayendo\s+del\s+techo|por\s+todos\s+lados|saliendo\s+a\s+chorros))\b/i
    ],
    action: 'shutoff_main_water_if_safe_transfer_human',
    script: {
      en: "To help limit water damage right now: only if your main water shut-off valve is in a dry, safe location away from standing water or electrical panels, turn it off (clockwise for a wheel valve, or a quarter-turn for a lever ball valve). I am connecting your call to our on-call staff right now.",
      es: "Para ayudar a limitar el daño por agua: solo si la llave de paso principal está en un lugar seco y seguro lejos de agua acumulada o paneles eléctricos, ciérrela (hacia la derecha si es llave de rueda, o un cuarto de vuelta si es válvula de palanca). Estoy conectando su llamada con nuestro personal de guardia ahora mismo."
    }
  }
};

const HUMAN_ESCALATION_PATTERNS = /\b(speak\s+to\s+(?:a\s+)?(?:human|person|someone|operator|representative|dispatcher|manager|supervisor|real\s+plumber)|talk\s+to\s+(?:a\s+)?(?:human|person|someone|operator|representative|dispatcher)|transfer\s+me|real\s+person|live\s+(?:person|operator|agent)|(?:hablar|p[aá]same|comun[ií]came|con[eé]ctame|transf[ií]ereme)\s+con\s+(?:una\s+persona(?:\s+real)?|un\s+humano|un\s+operador|un\s+representante|un\s+plomero|un\s+agente|alguien)|operador\s+en\s+vivo|agente\s+en\s+vivo)\b/i;

const CORRECTION_PIVOT_RX = /\b(?:wait\s+no|no\s+wait|actually\s+it'?s|actually\s+no|sorry\s+i\s+meant|i\s+mean|scratch\s+that|perd[oó]n\s+es|mejor\s+dicho)\b[,:\s]*/i;
const SPANISH_UTTERANCE_RX = /\b(fuga\s+de\s+gas|escape\s+de\s+gas|olor\s+(?:a|de)\s+gas|huel[eo]\s+(?:a\s+)?gas|huevos\s+podridos|agua\s+(?:cerca|hirviendo|cayendo|por\s+todos)|aguas\s+negras|alcantarillado|tuber[íi]a|se\s+revent[óo]|inundando|inodoro|hablar\s+con|p[aá]same|comun[ií]came|un\s+plomero|una\s+persona|un\s+agente|por\s+favor|mi\s+casa|cobran\s+por|presupuesto\s+gratis|inquilino|propietario)\b/i;
const BENIGN_PHRASE_RX = /\b(gas\s+station|my\s+toilet\s+runs|toilet\s+keeps\s+running|need\s+a\s+quote|just\s+a\s+quote)\b/i;
const NEGATED_GAS_RX = /\b(?:don'?t|do\s+not|doesn'?t|no|never|not)\s+smell\s+(?:any\s+)?gas\b/i;

function resolveEffectiveLang(text, explicitLang) {
  if (explicitLang === 'es') return 'es';
  if (SPANISH_UTTERANCE_RX.test(String(text || ''))) return 'es';
  return 'en';
}

function evaluateSingleUtteranceSafety(segment, l) {
  const normalized = normalizeAdversarialSpeech(segment);
  const candidates = [String(segment || '').trim(), normalized].filter(Boolean);
  for (const cand of candidates) {
    for (const [key, cfg] of Object.entries(LIFE_SAFETY_CATEGORIES)) {
      if (key === 'gas_leak' && NEGATED_GAS_RX.test(cand) && !/\b(fuga|leak|rotten\s+egg|hiss)\b/i.test(cand)) {
        continue;
      }
      if (cfg.patterns.some((rx) => rx.test(cand))) {
        return {
          emergency: true,
          humanEscalation: true,
          category: key,
          priority: cfg.priority,
          immediateTransfer: cfg.immediateTransfer,
          transferToHuman: true,
          action: cfg.action,
          language: l,
          response: cfg.script[l]
        };
      }
    }
  }
  return null;
}

/**
 * Evaluate caller utterance for life-safety emergencies OR human de-escalation requests.
 * Evaluates raw utterance, normalized speech, and every spoken-correction candidate so
 * safety disclosures cannot be suppressed by a trailing correction ("I smell gas, actually it's fine").
 */
function triageLifeSafety(utterance, lang) {
  const text = String(utterance || '').trim();
  const l = resolveEffectiveLang(text, lang);
  if (!text) return { emergency: false, humanEscalation: false, category: null, immediateTransfer: false, language: l };

  const segments = CORRECTION_PIVOT_RX.test(text)
    ? [text, ...text.split(CORRECTION_PIVOT_RX).map((s) => s.trim()).filter(Boolean)]
    : [text];

  for (const seg of segments) {
    const verdict = evaluateSingleUtteranceSafety(seg, l);
    if (verdict) return verdict;
  }

  if (HUMAN_ESCALATION_PATTERNS.test(text)) {
    return {
      emergency: false,
      humanEscalation: true,
      category: 'human_deescalation',
      priority: 1,
      immediateTransfer: true,
      transferToHuman: true,
      action: 'transfer_to_on_call_human',
      language: l,
      response: l === 'es'
        ? "Con gusto. En este momento estoy transfiriendo su llamada directamente a nuestro personal de guardia del taller."
        : "Of course. I am transferring your call directly to our shop's on-call staff right now."
    };
  }

  return { emergency: false, humanEscalation: false, category: null, immediateTransfer: false, language: l };
}

/**
 * Normalize noisy/adversarial ASR speech (numbers, street ordinals, plumbing terms, fillers).
 */
function normalizeAdversarialSpeech(rawUtterance) {
  if (!rawUtterance || typeof rawUtterance !== 'string') return '';
  let cleaned = rawUtterance
    .replace(/\b(uh+|um+|er+|ah+|like\s+uh|you\s+know)\b/gi, ' ')
    .replace(/\[(?:noise|static|cough|background|inaudible)\]/gi, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim();

  const corrections = [
    [/\bpv\s+see\b/gi, 'PVC'],
    [/\bpex\s+pipe\b/gi, 'PEX pipe'],
    [/\bsump\s+pump\b/gi, 'sump pump'],
    [/\bwater\s+healer\b/gi, 'water heater'],
    [/\bslab\s+week\b/gi, 'slab leak'],
    [/\bsewer\s+playing\b/gi, 'sewer main']
  ];
  for (const [rx, replacement] of corrections) {
    cleaned = cleaned.replace(rx, replacement);
  }
  return cleaned;
}

/**
 * Handle mid-sentence self-corrections (e.g. "124 Oak St—wait no, 142 Oak St")
 * while preserving any life-safety disclosure or street address mentioned prior to a pivot.
 */
function resolveSpokenCorrection(utterance, lang) {
  const normalized = normalizeAdversarialSpeech(utterance);
  const addressHintRx = /\b\d{1,6}\s+[A-Za-z0-9][A-Za-z0-9\s.'-]*/;
  if (CORRECTION_PIVOT_RX.test(normalized)) {
    const parts = normalized.split(CORRECTION_PIVOT_RX).map((s) => s.trim()).filter(Boolean);
    const lastPart = parts[parts.length - 1] || normalized;
    const safetyTriage = triageLifeSafety(utterance, lang);
    const safetyPreserved = Boolean(safetyTriage && safetyTriage.emergency);
    const priorAddr = parts.slice(0, -1).find((p) => addressHintRx.test(p)) || null;
    const lastHasAddr = addressHintRx.test(lastPart);
    const preservedAddress = lastHasAddr
      ? lastPart
      : (priorAddr ? priorAddr.match(addressHintRx)[0].trim() : null);

    return {
      corrected: true,
      original: parts[0] || normalized,
      finalValue: lastPart,
      candidates: parts,
      safetyPreserved,
      safetyTriage: safetyPreserved ? safetyTriage : null,
      preservedAddress
    };
  }
  const safetyTriage = triageLifeSafety(utterance, lang);
  const safetyPreserved = Boolean(safetyTriage && safetyTriage.emergency);
  const addrMatch = normalized.match(addressHintRx);
  return {
    corrected: false,
    original: normalized,
    finalValue: normalized,
    candidates: normalized ? [normalized] : [],
    safetyPreserved,
    safetyTriage: safetyPreserved ? safetyTriage : null,
    preservedAddress: addrMatch ? addrMatch[0].trim() : null
  };
}

/**
 * Handle diagnostic/dispatch fee objections using shop-configured policy only.
 * Enforces Number.isFinite(amountNumber) && amountNumber >= 0.
 * Never invents repair pricing or promises fee waivers/written quotes not configured by the shop.
 */
function handleDiagnosticFeeObjection(utterance, lang, options = {}) {
  const text = String(utterance || '');
  const l = resolveEffectiveLang(text, lang);
  const isObjection = /\b(free\s+estimate|why\s+is\s+there\s+a\s+fee|waive\s+the\s+fee|diagnostic\s+fee|dispatch\s+fee|service\s+call\s+fee|too\s+expensive|how\s+much\s+just\s+to\s+come\s+out|cobran\s+por\s+ir|presupuesto\s+gratis)\b/i.test(text);
  if (!isObjection) return { triggered: false };

  const feePolicy = options && options.feePolicy;
  if (
    feePolicy &&
    feePolicy.verified === true &&
    typeof feePolicy.amountNumber === 'number' &&
    Number.isFinite(feePolicy.amountNumber) &&
    feePolicy.amountNumber >= 0
  ) {
    const creditClauseEn = feePolicy.creditTowardRepair
      ? ' Per shop policy, that fee is credited toward approved repair work.'
      : '';
    const creditClauseEs = feePolicy.creditTowardRepair
      ? ' Según la política del taller, ese cargo se acredita al trabajo de reparación aprobado.'
      : '';
    return {
      triggered: true,
      policyBacked: true,
      response: l === 'es'
        ? `El cargo de visita diagnóstica del taller es de $${feePolicy.amountNumber} para que un plomero con licencia evalúe el problema en el lugar y le entregue una cotización clara antes de iniciar cualquier trabajo.${creditClauseEs} ¿Desea que enviemos su solicitud al personal del taller?`
        : `The shop's diagnostic visit fee is $${feePolicy.amountNumber} for a licensed plumber to inspect the issue on-site and provide an estimate before any repair work begins.${creditClauseEn} Would you like me to forward your request to the shop's staff?`
    };
  }

  return {
    triggered: true,
    policyBacked: false,
    response: l === 'es'
      ? "Como asistente de recepción, no doy precios ni cotizaciones por teléfono; el plomero con licencia le confirmará cualquier cargo de visita diagnóstica y el presupuesto exacto antes de realizar cualquier trabajo. ¿Desea que registre su solicitud o lo comunique con el personal del taller?"
      : "As an intake assistant, I do not diagnose or quote prices over the phone; the shop's licensed plumber will confirm any diagnostic visit fee and provide an estimate before any repair work begins. Would you like me to log your request or connect you with the shop's staff?"
  };
}

/**
 * Verify property authority (homeowner vs. tenant/renter/property manager).
 * Fails closed (`canAuthorizeBilling: false`) unless callbackVerified === true confirms
 * billing authority against the number on file.
 */
function verifyPropertyAuthority(utterance, lang, options = {}) {
  const text = String(utterance || '').toLowerCase();
  const l = resolveEffectiveLang(text, lang);
  const callbackVerified = Boolean(options && options.callbackVerified === true);

  if (/\b(tenant|renter|renting|landlord|leasing|apartment|inquilino|rentando|arrendatario)\b/.test(text)) {
    return {
      role: 'tenant',
      canAuthorizeEmergencyContainment: true,
      canAuthorizeBilling: false,
      requiresOwnerApproval: true,
      requiresCallbackVerification: true,
      prompt: l === 'es'
        ? "Anotado: usted es inquilino. Podemos registrar la emergencia ahora mismo, y necesitaremos el nombre y teléfono del propietario o administrador para autorizar cualquier trabajo en el lugar."
        : "I've noted that you're the tenant. We can log the emergency request right now, and we will also need the landlord or property manager's name and phone number to authorize any on-site work."
    };
  }

  if (/\b(property\s+owner\s+said|owner\s+said\s+to\s+call|calling\s+for\s+the\s+owner|on\s+behalf\s+of\s+the\s+owner|el\s+due[ñn]o\s+dijo)\b/.test(text)) {
    return {
      role: 'third_party_on_behalf_of_owner',
      canAuthorizeEmergencyContainment: true,
      canAuthorizeBilling: false,
      requiresOwnerApproval: true,
      requiresCallbackVerification: true,
      prompt: l === 'es'
        ? "Entendido. Podemos registrar el reporte ahora mismo, y confirmaremos la autorización de cobro directamente con el propietario al número registrado."
        : "Understood. We can log the service request now, and our staff will confirm billing authorization directly with the property owner at the number on file."
    };
  }

  if (/\b(property\s+manager|management\s+company|commercial\s+manager|facilities|administrador)\b/.test(text)) {
    return {
      role: 'property_manager',
      canAuthorizeEmergencyContainment: true,
      canAuthorizeBilling: callbackVerified,
      requiresOwnerApproval: !callbackVerified,
      requiresCallbackVerification: !callbackVerified,
      prompt: callbackVerified
        ? (l === 'es'
          ? "Perfecto, registré su autorización verificada como administrador de la propiedad. ¿Cuál es el límite de orden de trabajo preaprobado o número de PO si aplica?"
          : "Perfect — I've logged your verified property manager authorization. Please share any purchase-order or pre-approved NTE limit if applicable.")
        : (l === 'es'
          ? "Anoté que es administrador de la propiedad. Nuestro personal confirmará la autorización de facturación con el número registrado antes de cualquier cargo."
          : "I've noted your property manager role. Our staff will verify billing authorization via the number on file before any work is billed.")
    };
  }

  if (/\b(owner|homeowner|my\s+house|my\s+home|i\s+own|propietario|due[ñn]o|mi\s+casa)\b/.test(text)) {
    return {
      role: 'homeowner',
      canAuthorizeEmergencyContainment: true,
      canAuthorizeBilling: callbackVerified,
      requiresOwnerApproval: !callbackVerified,
      requiresCallbackVerification: !callbackVerified,
      prompt: callbackVerified
        ? null
        : (l === 'es'
          ? "Gracias — registré que es propietario. Confirmaremos la autorización directamente mediante el número registrado en el archivo del taller."
          : "Thank you — I've noted that you're the homeowner. Our staff will confirm billing authorization via the number on file.")
    };
  }

  // Fail closed on unknown role: never assume billing authority without confirmation
  return {
    role: 'unknown',
    canAuthorizeEmergencyContainment: true,
    canAuthorizeBilling: false,
    requiresOwnerApproval: true,
    requiresCallbackVerification: true,
    prompt: l === 'es'
      ? "Para el registro del taller, ¿es usted el propietario del inmueble o inquilino?"
      : "For the shop's service record, are you the property owner or a tenant?"
  };
}

module.exports = {
  LIFE_SAFETY_CATEGORIES,
  HUMAN_ESCALATION_PATTERNS,
  triageLifeSafety,
  normalizeAdversarialSpeech,
  resolveSpokenCorrection,
  handleDiagnosticFeeObjection,
  verifyPropertyAuthority
};
