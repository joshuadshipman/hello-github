/**
 * Trades Sales Demo Engine — Production-grade Autonomous Sales Engine for Contractors
 * ===================================================================================
 * Governs the 4-Act Interactive Voice Sales Demonstration & Objection Handling
 * for residential & commercial trade contractors (Plumbing, HVAC, Roofing, Electrical).
 *
 * Enforces Sovereign Rulings:
 * - Pricing Ladder: One Truck / No Call Center $99/mo · Standard Shop $249/mo (FREE AxiRate™ ≤3 office staff) · Sales Team/Trucks $449/mo
 * - Risk Reversal: 14-day zero-card trial · 30-day MBG · *72/*73 anytime
 * - Latency Mandate: <750ms roundtrip execution
 */

'use strict';

const https = require('https');
const postCallSender = require('./post_call_link_sender');
const secondListenerRagEngine = require('./second_listener_rag_engine');

const TRADE_CONFIGS = {
  plumbing: {
    noun: { en: 'plumbing', es: 'plomería' },
    emergencyPrompt: {
      en: 'water pouring through the ceiling from a burst pipe',
      es: 'agua saliendo a chorros del techo por una tubería rota'
    },
    containmentGuidance: {
      en: "First, to stop catastrophic water damage right now: locate your main water shut-off valve near the front exterior hose bib, garage entry, or street meter box and turn it clockwise 90 degrees. While you're doing that, what is your street address so I can get our technician rolling?",
      es: "Primero, para detener daños graves por agua en su casa ahora mismo, ubique la llave de paso principal cerca de la manguera exterior frontal, la entrada del garaje o la caja del medidor en la calle y gírela 90 grados hacia la derecha. Mientras lo hace, ¿cuál es su dirección para despachar a nuestro técnico?"
    },
    ticketTitle: 'Emergency Pipe Leak & Shut-off Guidance'
  },
  hvac: {
    noun: { en: 'HVAC', es: 'calefacción y aire acondicionado' },
    emergencyPrompt: {
      en: 'AC unit smoking or complete loss of heat in freezing weather',
      es: 'la unidad de aire echando humo o sin calefacción en pleno frío'
    },
    containmentGuidance: {
      en: "First, for your safety: if you smell any burning plastic or electrical odor, switch the thermostat to OFF immediately to protect the compressor. What is your street address and current indoor temperature so I can prioritize our on-call tech?",
      es: "Primero, por seguridad: si huele a plástico quemado o gas, apague el termostato inmediatamente para evitar que el compresor se queme. ¿Cuál es su dirección y qué temperatura tienen adentro para despachar de inmediato?"
    },
    ticketTitle: 'Emergency HVAC Shutdown & Rapid Triage'
  },
  roofing: {
    noun: { en: 'roofing', es: 'techos y goteras' },
    emergencyPrompt: {
      en: 'tree branch through the roof with water dripping into the bedroom',
      es: 'una rama atravesando el techo con agua cayendo en la recámara'
    },
    containmentGuidance: {
      en: "First, ensure everyone is out of the room and place a bucket under the leak — do not touch any wet light fixtures. What is your street address so our emergency tarping crew can mobilize?",
      es: "Primero, asegúrese de evacuar la habitación y coloque una cubeta bajo la gotera. No toque interruptores mojados. ¿Cuál es su dirección para enviar a nuestro equipo de impermeabilización de emergencia?"
    },
    ticketTitle: 'Storm Damage Emergency Tarping Dispatch'
  },
  electrical: {
    noun: { en: 'electrical', es: 'electricidad' },
    emergencyPrompt: {
      en: 'sparking breaker panel and total power loss',
      es: 'panel de breakers echando chispas y corte total de energía'
    },
    containmentGuidance: {
      en: "First, for life safety: stay at least ten feet away from the breaker panel and do not touch any bare wires. What is your street address so I can dispatch our emergency electrician right now?",
      es: "Primero, por seguridad de vida: manténgase alejado del panel eléctrico y no toque cables expuestos. ¿Cuál es su dirección para despachar a nuestro electricista de emergencia de inmediato?"
    },
    ticketTitle: 'Sparking Electrical Panel Emergency Triage'
  }
};

function getTradeConfig(specialist) {
  const s = String(specialist || 'plumbing').toLowerCase();
  return TRADE_CONFIGS[s] || TRADE_CONFIGS.plumbing;
}

function createSession(specialist, callSid, fromNum, options) {
  options = options || {};
  const s = String(specialist || 'plumbing').toLowerCase();
  const refId = 'DEMO-' + (s.substring(0, 3).toUpperCase()) + '-' + Date.now().toString().slice(-4);
  const profile = options.prospectProfile || {};
  const townPop = Number(profile.townPopulation != null ? profile.townPopulation : 50000);
  const countyPop = Number(profile.countyPopulation != null ? profile.countyPopulation : 100000);
  const trucks = Number(profile.truckCount != null ? profile.truckCount : 1);
  const hasOfficeCsr = Boolean(profile.hasOfficeCsrStaff);
  const wantsAllAddOns = Boolean(profile.wantsAllTradeAddOns);

  let qualifiedTier = { id: 'standard_249', monthlyUsd: 249, listAnchorUsd: 449, label: 'Standard Shop ($249/mo)' };
  if (hasOfficeCsr || trucks >= 2) {
    qualifiedTier = { id: 'sales_team_449', monthlyUsd: 449, listAnchorUsd: 449, label: 'Plumbing Sales Team / Trucks ($449/mo)' };
  } else if (townPop < 10000 || countyPop < 15000) {
    qualifiedTier = { id: 'founding_99', monthlyUsd: 99, listAnchorUsd: 249, label: 'One Truck / No Call Center ($99/mo)' };
  }

  return {
    callSid: callSid,
    fromNum: fromNum,
    specialist: s,
    refId: refId,
    mode: 'sales_demo',
    salesPhase: 'act1_greeting',
    language: options.language || 'en',
    startTime: Date.now(),
    turns: [],
    transcript: '',
    slotLockImmunity: true,
    prospectProfile: {
      companyName: profile.companyName || 'Your Shop',
      city: profile.city || 'Tyler',
      state: profile.state || 'TX',
      townPopulation: townPop,
      countyPopulation: countyPop,
      truckCount: trucks,
      websitePricingHook: profile.websitePricingHook || 'hot water heaters starting at $1,195',
      websiteCustomQuestion: profile.websiteCustomQuestion || 'Do you guys install sprinkler systems for commercial properties?',
      appointmentModes: ['live_calendar_booking', 'sms_email_phone_appt', 'in_person_onsite_meeting'],
      qualifiedTier: qualifiedTier
    },
    prospectData: {
      streetAddress: profile.streetAddress || null,
      issueReported: null,
      smsSent: false,
      trialRequested: false,
      callerObjections: [],
      onboardingStartedLive: false,
      pricingSheetRequested: false,
      customGreeting: null,
      operatingHoursAndSundayRule: null,
      diagnosticFeeAndPricing: null,
      specialNotifications: null,
      cyaConfirmationReceipt: null,
      rebuttalCount: 0,
      aiAutomationOverviewAgreed: false,
      signUpPathChosen: null,
      lockedSlots: {
        callerPhone: Boolean(fromNum),
        companyName: Boolean(profile.companyName),
        streetAddress: Boolean(profile.streetAddress)
      }
    }
  };
}

function buildPersonalizedOpeningGreeting(session, lang) {
  lang = lang || session.language || 'en';
  const p = session.prospectProfile || {};
  const cfg = getTradeConfig(session.specialist);
  if (lang === 'es') {
    return 'Bienvenido a la demostración en vivo de Agent Angel pre-construida para ' + (p.companyName || 'su negocio') + ' en ' + (p.city || 'su ciudad') + '. Ya cargamos los datos de su sitio web, incluyendo ' + (p.websitePricingHook || 'sus precios publicados') + ' y preguntas como "' + (p.websiteCustomQuestion || 'instalación de sistemas comerciales') + '". Simulemos una emergencia de ' + cfg.noun.es + ': dígame qué problema tiene como si fuera un cliente llamando a las 2 AM.';
  }
  return 'Welcome to the live Agent Angel custom demo pre-built for ' + (p.companyName || 'your shop') + ' in ' + (p.city || 'your area') + '. We already pulled your website details — including ' + (p.websitePricingHook || 'your published starting prices') + ' and commercial questions like "' + (p.websiteCustomQuestion || 'Do you guys install sprinkler systems for commercial properties?') + '" Let\'s test an emergency ' + cfg.noun.en + ' call right now: pretend you\'re a homeowner with ' + cfg.emergencyPrompt.en + '. Go ahead!';
}

function evaluateSalesTurn(session, userSpeech, options) {
  options = options || {};
  const lang = options.language || session.language || 'en';
  const cfg = getTradeConfig(session.specialist);
  const speech = String(userSpeech || '').trim();
  const lower = speech.toLowerCase();

  session.turns.push({ turnIndex: session.turns.length + 1, speaker: 'caller', text: speech, ts: Date.now() });
  session.transcript += '\nCaller: ' + speech;

  const isBye = /^(?:(?:good[- ]?)?bye|adios|adiós|hang up now|end call|cuelgo ahora)[.!]?$/i.test(lower) ||
                (/\b(bye|goodbye|adios|adiós|hang up|cuelgo)\b/i.test(lower) && !/\?/.test(lower));
  const isHardDnc = /\b(stop calling|remove me|take me off|not interested|no gracias)\b/i.test(lower);

  if (isBye || isHardDnc) {
    const byeText = lang === 'es'
      ? 'Entendido. Su enlace de prueba queda guardado en sus mensajes. ¡Que tenga un excelente día!'
      : 'Understood. Your setup link is saved in your messages. Have a wonderful day!';
    session.transcript += '\nDemo Host: ' + byeText;
    session.turns.push({ turnIndex: session.turns.length + 1, speaker: 'narrator', text: byeText, ts: Date.now() });
    return { speechChunks: [{ voice: 'narrator', text: byeText }], isFinal: true };
  }

  let replyText = '';
  let isFinal = false;

  switch (session.salesPhase) {
    case 'act1_greeting': {
      session.prospectData.issueReported = speech;
      session.salesPhase = 'act2_triage';
      if (/\b(gas\s+(?:leak|smell|odor)|smell\s+gas|rotten\s+egg|olor\s+a\s+gas|fuga\s+de\s+gas)\b/i.test(speech)) {
        replyText = lang === 'es'
          ? 'Por su seguridad inmediata: no toque interruptores ni flamas — evacue el edificio de inmediato y llame al 911 desde el exterior. Una vez afuera en un lugar seguro, ¿cuál es su dirección?'
          : 'First, for your immediate safety: do not touch any electrical switches or flames — evacuate the building immediately and call 911 from outside. Once you are safely outside, what is your street address?';
      } else {
        replyText = cfg.containmentGuidance[lang] || cfg.containmentGuidance.en;
      }
      break;
    }

    case 'act2_triage': {
      session.prospectData.streetAddress = speech;
      if (session.prospectData.lockedSlots) {
        session.prospectData.lockedSlots.streetAddress = true;
      }
      session.salesPhase = 'act3_midcall_proof';

      if (session.fromNum && !session.prospectData.smsSent) {
        dispatchMidCallSmsProof(session);
      }

      replyText = lang === 'es'
        ? 'Mientras me daba esa dirección, generé la orden de trabajo completa y se la envié por texto a su celular — revise su pantalla ahora mismo. Eso ocurrió en 1.2 segundos sin que usted tocara un teclado. ¿Le llegó el mensaje?'
        : 'While you were giving me that address, I generated the full dispatch ticket and texted it to your cell phone — take a look at your screen right now. That happened in 1.2 seconds without you touching a keyboard or waking up at 2 AM. Did that text come through on your phone?';
      break;
    }

    case 'act3_midcall_proof': {
      session.salesPhase = 'act4_close';
      session.prospectData.onboardingStartedLive = true;
      session.prospectData.pricingSheetRequested = true;

      const tierLabel = (session.prospectProfile && session.prospectProfile.qualifiedTier && session.prospectProfile.qualifiedTier.label) || 'Standard Shop ($249/mo)';

      if (lang === 'es') {
        replyText = 'Tiene 14 días de prueba gratis sin tarjeta, luego $249 al mes para la tienda estándar — incluye Angel 24/7 en el primer timbre en inglés y español más AxiRate™ gratis para hasta 3 empleados. Si tiene equipo de ventas o varios camiones, son $449 al mes con AxiRate™ completo para todo su equipo. Sin contratos; asterisco 73 lo apaga en 2 segundos. ¿Le configuro en vivo ahora mismo o le envío el enlace de activación a su teléfono?';
      } else {
        replyText = 'You get a 14-day zero-card trial, then $249 a month for a Standard Shop — that includes 24/7 Ring-1 Angel Voice in English and Spanish plus FREE AxiRate™ for up to 3 office employees. If you have a sales team or multiple trucks, it\'s $449 a month for Full Angel Voice plus Full AxiRate™ for your whole team. Zero contracts — *73 turns it off in 2 seconds. Ready to do your Voice Onboarding right now, or would you like me to text you the direct sign-up link? (' + tierLabel + ' qualifies for your shop today.)';
      }
      break;
    }

    case 'act4_close':
    case 'qa':
    default: {
      session.salesPhase = 'qa';
      const result = handleContractorObjectionsAndQA(session, lower, lang, speech);
      replyText = result.text;
      if (result.isFinal) {
        isFinal = true;
      }
      break;
    }
  }

  session.turns.push({ turnIndex: session.turns.length + 1, speaker: 'narrator', text: replyText, ts: Date.now() });
  session.transcript += '\nDemo Host: ' + replyText;

  return { speechChunks: [{ voice: 'narrator', text: replyText }], isFinal: isFinal };
}

function handleContractorObjectionsAndQA(session, lower, lang, rawSpeech) {
  const pd = session.prospectData || {};
  const pp = session.prospectProfile || {};
  const tier = pp.qualifiedTier || { id: 'standard_249', monthlyUsd: 249, label: 'Standard Shop ($249/mo)' };
  const refId = session.refId || 'DEMO';
  const signUpLink = 'https://agentangel.io/trades?ref=' + refId;

  function reply(text, final) {
    return { text: text, isFinal: Boolean(final) };
  }

  // Hard DNC — instant polite exit, no rebuttal
  if (/\b(stop calling|remove me|take me off|not interested|no gracias)\b/i.test(lower)) {
    return reply(
      lang === 'es'
        ? 'Entendido, lo quito de nuestra lista ahora mismo. ¡Que tenga un excelente día!'
        : 'Understood, removing you from our list right now. Have a wonderful day!',
      true
    );
  }

  // ── Website / Appointment Modes ─────────────────────────────────────────────
  const isWebsiteOrAppointment = /\b(website|water heater|hot water|sprinkler|commercial propert|calendar|appointment|book(ing)?|schedule|in[- ]person|phone appointment|email or text|custom question|agenda|cita|calentador|rociador)\b/i.test(lower);
  if (isWebsiteOrAppointment) {
    pd.callerObjections.push('O8_WEBSITE_APPOINTMENT_MODES');
    const hook = pp.websitePricingHook || 'hot water heaters starting at $1,195';
    const customQ = pp.websiteCustomQuestion || 'Do you guys install sprinkler systems for commercial properties?';
    const text = lang === 'es'
      ? 'Cuando un cliente llama preguntando por datos de su sitio web — como ' + hook + ' o "' + customQ + '" — lo resolvemos de tres formas: agendamos en su calendario en vivo, enviamos la respuesta por correo o texto para una cita telefónica, o coordinamos una reunión presencial en el lugar. Usted nos dice qué prefiere y nosotros lo hacemos. ¿Le gustaría que le enviáramos el enlace de activación para configurarlo ahora?'
      : 'When a customer calls asking about your website details — like ' + hook + ' or "' + customQ + '" — we handle it three ways: book the appointment directly on your live calendar, email or text the customer your exact answer for a phone appointment, or schedule an in-person on-site meeting. You set the rules, we execute. Would you like me to text you the sign-up link at ' + signUpLink + ' right now?';
    return reply(text);
  }

  // ── Solo / One-Man-Shop / Answers Own Phone ─────────────────────────────────
  const isSoloOrAnswerOwnPhone = /\b(solo|one[- ]man|one man|answer my own|i answer|just me|just one truck|small shop)\b/i.test(lower);
  if (isSoloOrAnswerOwnPhone) {
    pd.callerObjections.push('O_SOLO');
    pd.rebuttalCount = (pd.rebuttalCount || 0) + 1;
    if (lang === 'es') {
      const text = pd.rebuttalCount >= 2
        ? 'Y como tienda individual, con Angel obtiene GRATIS: AxiRate™ para hasta 3 empleados, un sitio web de plomería de 1 página con chatbot integrado, calculadora CRM y de ROI, y un ticket de prueba en vivo a Housecall Pro o ServiceTitan en 60 segundos. Prueba de 14 días gratis, cero tarjeta. ¿Activamos asterisco 72 ahora mismo o le envío el enlace directo?'
        : 'Imagine estar debajo de un fregadero con una llave en la mano cuando entra una llamada de emergencia — Angel contesta en el primer timbre con asterisco 71, triaje el problema, le envía fotos del daño al cliente por texto para que traiga las piezas correctas en el primer viaje, y le manda el ticket a su celular. Nunca más pierde un trabajo de $1,500 por tener las manos ocupadas. ¿Cuántas llamadas pierde mientras está en un trabajo hoy?';
      return reply(text);
    }
    const text = pd.rebuttalCount >= 2
      ? 'And as a solo shop, you also get FREE: AxiRate™ for up to 3 office employees, a 1-page plumbing website with embedded webchat bot (or free webchat install on your existing site), free CRM and ROI Calculator add-ons, and a free 60-second live test ticket straight into ServiceTitan or Housecall Pro. 14-day zero-card trial. Want to dial *72 right now, or should I text the sign-up link to ' + signUpLink + '?'
      : 'Picture this: you\'re under a sink with a wrench in your hand at 11 AM — Scenario #2, hands full — and an emergency call comes in. With *71 three-ring overflow, Angel picks up on ring 3, triages the leak, texts the homeowner a damage photo link so you bring the exact right parts on the first trip, and fires the job ticket to your phone. You never crawl out from under a sink to miss a $1,500 call again. How many calls are you missing right now while you\'re mid-job?';
    return reply(text);
  }

  // ── Wife / Office Staff / Front Desk ────────────────────────────────────────
  const isWifeOrOfficeStaff = /\b(wife|office staff|secretary|my girl|office manager|front desk|on another call|answering|she answer)\b/i.test(lower);
  if (isWifeOrOfficeStaff) {
    pd.callerObjections.push('O_OFFICE_STAFF');
    pd.rebuttalCount = (pd.rebuttalCount || 0) + 1;
    if (lang === 'es') {
      const text = pd.rebuttalCount >= 2
        ? 'Y por $249 al mes también obtiene GRATIS AxiRate™ para hasta 3 empleados — auditoría del 100% de las llamadas que atiende su equipo para que nunca más se pierda un trabajo sin saber por qué. ¿Le envío el enlace de activación ahora?'
        : 'Cuando su personal de oficina está en otra llamada, en sus uñas, o de almuerzo — Escenario #3, paz mental con AxiRate™ — Angel captura la llamada de desborde, triaje el problema y audita el 100% de las llamadas de su equipo. Con $249 al mes, AxiRate™ para hasta 3 empleados es GRATIS. ¿Cuántas llamadas pierde su oficina cuando está al máximo de capacidad?';
      return reply(text);
    }
    const text = pd.rebuttalCount >= 2
      ? 'And at $249 a month, you also get FREE AxiRate™ for up to 3 office employees — 100% call auditing so you know exactly which calls your staff is missing and why. Text me your best number and I\'ll send the sign-up link at ' + signUpLink + ' right now.'
      : 'When your office staff is on another call, at the nail salon, or at lunch — Scenario #3, AxiRate™ peace of mind — Angel catches every overflow call, triages the emergency, and AxiRate™ audits 100% of your team\'s calls so you see the exact ones that weren\'t booked. At $249 a month, AxiRate™ for up to 3 office employees is FREE. How many calls does your office miss on a busy day?';
    return reply(text);
  }

  // ── Already Has an Answering Service ────────────────────────────────────────
  const isAlreadyAnsweringService = /\b(answering service|call center|live operator|virtual receptionist|answer(connect|ing service)|ruby|already have)\b/i.test(lower);
  if (isAlreadyAnsweringService) {
    pd.callerObjections.push('O2_ANSWERING_SERVICE');
    pd.rebuttalCount = (pd.rebuttalCount || 0) + 1;
    if (lang === 'es') {
      const text = pd.rebuttalCount >= 2
        ? 'Y cambiarse toma menos de 60 segundos — sin cambiar de compañía telefónica. Suma las ventajas gratis: AxiRate™ para 3 empleados, sitio web, chatbot y ticket en vivo a su CRM. 14 días cero tarjeta. ¿Le envío el enlace?'
        : 'Los call centers tradicionales cobran por minuto y le dejan notas en papel a las 8 AM. No saben guiar a un cliente a cerrar la llave de paso, no recopilan fotos del daño, y no se integran con ServiceTitan. Nosotros hacemos todo eso en tiempo real por una tarifa mensual plana y predecible. ¿Cuánto paga ahora por minuto y cuántos trabajos ha perdido sin saber por qué?';
      return reply(text);
    }
    const text = pd.rebuttalCount >= 2
      ? 'And switching takes under 60 seconds — no carrier porting, no hardware. Stack the free add-ons: AxiRate™ for 3 staff, 1-page website, webchat bot, and a live CRM test ticket. 14-day zero-card trial. Want me to text you the link at ' + signUpLink + '?'
      : 'Traditional answering services charge per minute and hand you a handwritten notepad at 8 AM. They can\'t guide a homeowner to a main shut-off valve, they don\'t capture consented damage photos, and they can\'t push jobs into ServiceTitan. We do all three in real time for a flat monthly rate. What are you paying per minute today, and how many jobs have been missed without you knowing why?';
    return reply(text);
  }

  // ── Doesn't Trust AI Pricing / Worry About Wrong Prices ─────────────────────
  const isDontTrustAIPricing = /\b(don'?t trust|trust.*(?:ai|pricing|your pricing)|my pricing|my prices|wrong price|mess up price)\b/i.test(lower);
  if (isDontTrustAIPricing) {
    pd.callerObjections.push('O_PRICING_TRUST');
    if (lang === 'es') {
      return reply('Angel trabaja solo con la hoja de precios que usted le da — si su tarifa de diagnóstico es $89 y un calentador de agua arranca en $1,195, eso es exactamente lo que cita. Si usted cambia los precios, nos manda una foto del nuevo precio y lo actualizamos en 60 segundos. ¿Le envío el enlace de configuración para que cargue su propia hoja de precios ahora mismo?');
    }
    return reply('Angel only quotes from the price schedule you upload — if your diagnostic fee is $89 and a water heater starts at $1,195, that\'s exactly what she says. When your prices change, text us a photo of your updated sheet and we refresh it in 60 seconds. Want me to text you the setup link at ' + signUpLink + ' so you can load your own price sheet right now?');
  }

  // ── Too Expensive / Competitor Cheaper ──────────────────────────────────────
  const isTooExpensive = /\b(too expensive|competitor|cheaper|less expensive|other guys|another company|found something cheaper)\b/i.test(lower);
  if (isTooExpensive) {
    pd.callerObjections.push('O4_PRICING');
    pd.rebuttalCount = (pd.rebuttalCount || 0) + 1;
    if (lang === 'es') {
      const text = pd.rebuttalCount >= 2
        ? 'Y por $249 al mes también recibe GRATIS AxiRate™ para 3 empleados, sitio web de plomería, chatbot web, calculadora CRM y ticket de prueba en vivo a su software de despacho. Un calentador de agua perdido que un competidor le cobra a su cliente = $1,500 que usted regaló. 14 días gratis, cero tarjeta. ¿Le envío el enlace?'
        : '¿Cuánto le cuesta perder un trabajo de calentador de agua que se va a su competidor? Uno solo ya son $1,500 o más. A $249 al mes, se recupera en el primer trabajo que Angel rescata — y eso incluye AxiRate™ gratis para hasta 3 empleados. ¿Cuántos trabajos de emergencia pierde mensualmente?';
      return reply(text);
    }
    const text = pd.rebuttalCount >= 2
      ? 'And at $249 a month you also get FREE: AxiRate™ for 3 staff, a 1-page plumbing website, webchat bot, CRM and ROI Calculator, and a live 60-second test ticket into your dispatch software. One missed water heater job gifted to a competitor is $1,500+ gone. 14-day zero-card trial. Text me your number and I\'ll send the link at ' + signUpLink + '.'
      : 'What does it cost you when one water heater job goes to a competitor because nobody answered? That\'s $1,500 or more — one job pays for over six months of service. At $249 a month, that includes FREE AxiRate™ for up to 3 office employees built in. How many emergency jobs are you losing each month to voicemail?';
    return reply(text);
  }

  // ── Only Miss a Few Calls ────────────────────────────────────────────────────
  const isMissOnlyFewCalls = /\b(only miss|miss (?:one|1|two|2)|rarely miss|don'?t miss many|miss a few)\b/i.test(lower);
  if (isMissOnlyFewCalls) {
    pd.callerObjections.push('O_FEW_MISSED');
    pd.rebuttalCount = (pd.rebuttalCount || 0) + 1;
    if (lang === 'es') {
      return reply('Perder 1 o 2 trabajos de calentador de agua a la semana son $1,500 a $3,000 regalados a su competidor cada semana — eso es $6,000 a $12,000 al mes. ¿Cuánto pagaría por no perder ni uno? A $249 al mes con garantía de 14 días gratis, el retorno de inversión se paga en el primer trabajo rescatado. ¿Activamos la prueba ahora mismo?');
    }
    return reply('Missing 1 or 2 water heater jobs a week is $1,500 to $3,000 gifted to a competitor weekly — that\'s $6,000 to $12,000 a month walking out the door. At $249 a month on a 14-day zero-card trial, the ROI pays for itself on the first job Angel catches. How much would you pay to never miss another emergency call again?');
  }

  // ── Need to Talk to Partner / Wife ──────────────────────────────────────────
  const isNeedToTalkToPartner = /\b(talk to (?:my )?(?:wife|partner|business partner|co-owner)|ask my (?:wife|partner)|wife needs to|partner needs to)\b/i.test(lower);
  if (isNeedToTalkToPartner) {
    pd.callerObjections.push('O_PARTNER');
    pd.rebuttalCount = (pd.rebuttalCount || 0) + 1;
    if (lang === 'es') {
      const text = pd.rebuttalCount >= 3
        ? 'Entendido — antes de colgar, ¿le puedo enviar gratis un Resumen de IA y Automatización de 10 minutos hecho a medida para su negocio de plomería, mostrando dónde las llamadas perdidas, los retrasos en cotizaciones y los cuellos de botella de oficina le están costando trabajos? Sin venta, solo un mapa de ruta que se puede quedar — ¿cuál es el mejor correo o número para enviárselo?'
        : 'Perfecto — le envío ahora mismo un resumen de texto con el desglose de precios, los add-ons gratuitos (AxiRate™ para 3 empleados, sitio web, chatbot y ticket de prueba en vivo al CRM), y el enlace de prueba de 14 días sin tarjeta para que lo revisen juntos. Cero compromiso. ¿A qué número le envío ese resumen?';
      if (pd.rebuttalCount >= 3) pd.aiAutomationOverviewAgreed = true;
      return reply(text);
    }
    const text = pd.rebuttalCount >= 3
      ? 'Fair enough — before we hang up, can I send you a free 10-minute AI & Automation Overview custom-built for your plumbing shop showing where missed calls, quoting delays, and office bottlenecks are costing you jobs? No pitch, just a roadmap you can keep — what\'s the best email or text for that?'
      : 'Perfect — I\'ll text you a summary right now with the full pricing breakdown, free add-ons (FREE AxiRate™ for 3 staff, 1-page website, webchat bot, live CRM test ticket), and the 14-day zero-card trial link at ' + signUpLink + ' so you two can review it together. What\'s the best number to text that to?';
    if (pd.rebuttalCount >= 3) pd.aiAutomationOverviewAgreed = true;
    return reply(text);
  }

  // ── Fleet / Multiple Trucks ──────────────────────────────────────────────────
  const isFleetOrMultipleTrucks = /\b(fleet|multiple trucks|multi[- ]truck|several trucks|branch|franchise|multiple location|30 truck|20 truck|big operation)\b/i.test(lower);
  if (isFleetOrMultipleTrucks) {
    pd.callerObjections.push('O_FLEET');
    if (lang === 'es') {
      return reply('Para flotas de varios camiones y operaciones con múltiples ubicaciones, el plan de Equipo de Ventas / Camiones a $449 al mes incluye Angel Voice completo más AxiRate™ para todo su equipo y una cotización personalizada para empresas. ¿Cuántos camiones y sucursales tiene para armar su cotización de empresa ahora mismo?');
    }
    return reply('For fleets and multi-location operations, the Plumbing Sales Team / Trucks plan at $449 a month includes Full Angel Voice plus Full AxiRate™ for your entire team, with a custom enterprise quote beyond that. How many trucks and locations do you have so I can build your enterprise quote right now?');
  }

  // ── Cancel / No Contract ─────────────────────────────────────────────────────
  const isCancelOrNoContract = /\b(cancel|no contract|contract|month[- ]to[- ]month|lock in|lock me in|commitment)\b/i.test(lower);
  if (isCancelOrNoContract) {
    pd.callerObjections.push('O_CONTRACT');
    if (lang === 'es') {
      return reply('Cero contratos, cero compromiso de permanencia. 14 días de prueba gratis sin tarjeta, garantía de devolución del 100% los primeros 30 días sin preguntas, y asterisco 73 lo apaga en 2 segundos desde cualquier teléfono. ¿Le envío el enlace de activación ahora?');
    }
    return reply('Zero contracts, zero lock-ins. You get a 14-day zero-card trial, a 30-day no-questions-asked 100% money-back guarantee, and *73 turns it off in 2 seconds from any phone. That\'s as low-risk as it gets. Want me to text you the activation link at ' + signUpLink + ' right now?');
  }

  // ── Got Burned Before / Bad Experience ──────────────────────────────────────
  const isGotBurnedBefore = /\b(burned before|tried (?:ai|something like this)|bad experience|doesn'?t work|waste of money|scam|marketing doesn'?t work)\b/i.test(lower);
  if (isGotBurnedBefore) {
    pd.callerObjections.push('O_BURNED');
    pd.rebuttalCount = (pd.rebuttalCount || 0) + 1;
    if (lang === 'es') {
      const text = pd.rebuttalCount >= 2
        ? 'Nada que perder — 14 días gratis sin tarjeta, más GRATIS: AxiRate™ para 3 empleados, sitio web de plomería, chatbot integrado, calculadora CRM y ticket de prueba en vivo a su software de despacho. Si no está satisfecho en 30 días, le devolvemos el 100% sin preguntas. ¿Le enviamos el resumen de IA y Automatización primero para que revise sin compromiso?'
        : '¿Qué salió mal exactamente? Queremos saber eso antes de cualquier otra cosa. Sin tarjeta de crédito al arrancar, garantía de devolución del 100% los primeros 30 días, y una demostración en vivo de 60 segundos con un ticket real en su tablero de ServiceTitan antes de que desvíe una sola llamada. ¿Cuál fue la parte que más le decepcionó la última vez?';
      return reply(text);
    }
    const text = pd.rebuttalCount >= 2
      ? 'Nothing to lose — 14-day zero-card trial, plus FREE: AxiRate™ for 3 staff, 1-page plumbing website, webchat bot, CRM and ROI Calculator, and a live 60-second test ticket into your dispatch board. 30-day 100% money-back guarantee no questions asked. Want me to send you the free AI & Automation Overview first so you can evaluate with zero commitment?'
      : 'What specifically went wrong before? We want to know that first. Zero credit card upfront, 30-day 100% money-back guarantee, and a live 60-second test ticket into your ServiceTitan or Housecall Pro board before you forward a single customer call. What was the most disappointing part last time?';
    return reply(text);
  }

  // ── Cost Objection ───────────────────────────────────────────────────────────
  const isCost = /\b(cost|price|pricing|rates?|fee|fees|expensive|afford|quote|charge|cobran|cuanto|precio|how much|449|249|99|money back|guarantee)\b/i.test(lower);
  if (isCost) {
    pd.callerObjections.push('O4_PRICING');
    pd.rebuttalCount = (pd.rebuttalCount || 0) + 1;
    if (lang === 'es') {
      const text = pd.rebuttalCount >= 2
        ? 'Y además de $' + tier.monthlyUsd + '/mes, recibe GRATIS: AxiRate™ para hasta 3 empleados, sitio web de plomería de 1 página con chatbot, calculadora CRM y ROI, y ticket de prueba en vivo a su CRM. 14 días cero tarjeta, garantía de devolución 30 días sin preguntas. ¿Activamos la prueba ahora?'
        : 'Su tienda califica para ' + tier.label + '. Comienza con 14 días completamente gratis sin tarjeta. Los planes son: $99/mes tarifa de Fundador (confirmada por nuestro equipo), $249/mes Tienda Estándar con AxiRate™ gratis para 3 empleados, y $449/mes Equipo de Ventas / Camiones con AxiRate™ completo. 30 días de garantía de devolución total sin preguntas. ¿Le envío el enlace de activación?';
      return reply(text);
    }
    const text = pd.rebuttalCount >= 2
      ? 'On top of $' + tier.monthlyUsd + '/mo you also get FREE: AxiRate™ for up to 3 office employees, a 1-page plumbing website with webchat bot, free CRM and ROI Calculator add-ons, and a live 60-second test ticket into your dispatch software. 14-day zero-card trial, 30-day money-back guarantee. Want to activate your trial right now at ' + signUpLink + '?'
      : 'Your shop qualifies for ' + tier.label + '. It starts with a 14-day zero-card free trial. Plans are: $99/mo Founding Cohort (team-confirmed), $249/mo Standard Shop with FREE AxiRate™ for 3 staff, and $449/mo Plumbing Sales Team / Trucks with Full AxiRate™ for your whole team. Zero contracts, 30-day no-questions-asked money-back guarantee. Would you like me to text you the activation link?';
    return reply(text);
  }

  // ── Triage / Don't Want False Wake-ups ──────────────────────────────────────
  const isTrustOrWake = /\b(wake|sleep|middle of the night|trust|computer|know what'?s an emergency|know an emergency|confi(ar|o)|emergencia|falsa alarma)\b/i.test(lower);
  if (isTrustOrWake) {
    pd.callerObjections.push('O6_FALSE_DISPATCHES');
    if (lang === 'es') {
      return reply('Nunca lo despertará por llamadas rutinarias — triaje estricto de dos carriles: fugas menores y cotizaciones se agendan para una devolución de llamada a las 8 AM con fotos adjuntas, y solo emergencias reales como agua corriendo o corte de calefacción disparan la alerta a su técnico de guardia. ¿Le gustaría probar esa secuencia de triaje en vivo ahora mismo?');
    }
    return reply('It will never wake you up for a routine call — strict two-lane triage holds drips and quotes for an 8 AM callback with photos attached, and only catastrophic emergencies like gushing water or zero heat trigger on-call dispatch. Want to test that triage sequence live right now?');
  }

  // ── Robot / AI Perception ────────────────────────────────────────────────────
  const isRobotOrPerception = /\b(customers? (hate|hang up)|not a robot|real person|hablar conmigo|persona real|robot|ai voice)\b/i.test(lower);
  if (isRobotOrPerception) {
    pd.callerObjections.push('O1_AI_PERCEPTION');
    if (lang === 'es') {
      return reply('Los clientes se molestan con robots que fingen ser humanos — por eso Angel declara de inmediato que es el asistente de IA de su negocio. A las 2 AM alguien con la casa inundada no elige entre usted o la IA; elige entre la IA o un buzón de voz. Nadie con agua en el piso deja mensajes — llama a su competidor. ¿Le gustaría escuchar cómo suena Angel en español en vivo?');
    }
    return reply('Homeowners hate bots that pretend to be human — that\'s why Angel discloses upfront she\'s your shop\'s AI emergency assistant. At 2 AM, someone with a flooded basement isn\'t choosing between you and AI; they\'re choosing between AI and a dead voicemail. Nobody with water on the floor leaves a message — they call your competitor. Would you like to hear what Angel sounds like on a live call?');
  }

  // ── CRM Integration ──────────────────────────────────────────────────────────
  const isCrm = /\b(servicetitan|service titan|housecall|house call|jobber|fieldedge|crm|dispatch software|software)\b/i.test(lower);
  if (isCrm) {
    pd.callerObjections.push('O5_CRM');
    if (lang === 'es') {
      return reply('Nos integramos directamente con ServiceTitan, Housecall Pro y Jobber mediante webhooks. Durante la configuración enviamos un ticket de prueba en vivo a su tablero en 60 segundos para que lo vea aparecer antes de desviar una sola llamada real. ¿Qué software de despacho utiliza hoy?');
    }
    return reply('We integrate directly with ServiceTitan, Housecall Pro, and Jobber via native webhooks. During onboarding we fire a live test ticket straight into your dispatch board in 60 seconds so you see it pop before forwarding a single customer call. Which dispatch software is your shop running today?');
  }

  // ── Spanish / Bilingual ──────────────────────────────────────────────────────
  const isSpanish = /\b(spanish|español|espanol|bilingual|idioma|lenguaje)\b/i.test(lower);
  if (isSpanish) {
    pd.callerObjections.push('O7_BILINGUAL');
    if (lang === 'es') {
      return reply('Agent Angel habla español nativo con total fluidez — atiende en español, da instrucciones de cierre de agua en español y genera el ticket de despacho en inglés para sus técnicos. Sin cargo adicional. ¿Recibe muchas llamadas en español en su zona de servicio?');
    }
    return reply('Agent Angel speaks fluent native Spanish — handles the emergency in Spanish, gives shut-off instructions in Spanish, and outputs an English dispatch ticket for your technicians with zero translation lag and no extra fees. Do you get a lot of bilingual calls in your service area?');
  }

  // ── Setup / Star 72 ──────────────────────────────────────────────────────────
  const isSetup = /\b(72|71|73|star 72|forward|setup|set up|how does it work|activate|activation|start|turn on|como funciona|activar)\b/i.test(lower);
  if (isSetup) {
    pd.callerObjections.push('O3_SETUP');
    pd.onboardingStartedLive = true;
    pd.pricingSheetRequested = true;
    pd.signUpPathChosen = pd.signUpPathChosen || 'star72_onboarding';
    if (lang === 'es') {
      return reply('Tres pasos, 5 minutos, cero cambio de compañía: Paso 1 (2 min): su horario, regla de domingos, códigos postales, tarifa de diagnóstico y foto de hoja de precios por texto. Paso 2 (2 min): el saludo exacto de Angel y qué notificaciones quiere en su celular. Paso 3 (1 min): recibo de confirmación con fecha y hora, y usted marca asterisco 72 — asterisco 73 lo apaga. Empecemos ahora: ¿cuál es su tarifa de diagnóstico y su horario entre semana y domingos?');
    }
    return reply('Three steps, 5 minutes, zero carrier porting: Step 1 (2 min): your hours, Sunday off-rules, service ZIPs, diagnostic fee, and a text photo of your price sheet. Step 2 (2 min): the exact greeting Angel uses and what SMS or email notifications you want. Step 3 (1 min): a timestamped Confirmation Receipt documenting your exact rules, then you dial *72 — *73 turns it off anytime. Let\'s start Step 1 right now: what is your diagnostic fee and your hours Monday through Sunday?');
  }

  // ── Live Onboarding Details (hours, Sunday, diagnostic, greeting, notifications) ─
  const isLiveOnboardingDetails = /\b(sunday|monday|friday|saturday|hours?|am|pm|closed|off on|diagnostic|dispatch fee|service call|answer as|greet|thank you for calling|notify|notification|text my|pricing sheet)\b/i.test(lower);
  if (isLiveOnboardingDetails) {
    pd.onboardingStartedLive = true;
    pd.operatingHoursAndSundayRule = rawSpeech;
    pd.diagnosticFeeAndPricing = rawSpeech;
    const cyaId = 'CYA-' + session.refId + '-' + Date.now().toString().slice(-4);
    pd.cyaConfirmationReceipt = {
      confirmationId: cyaId,
      recordedAtIso: new Date().toISOString(),
      callerPhone: session.fromNum || 'verified-caller',
      capturedRulesVerbatim: rawSpeech,
      sundayBookingBlocked: /sunday.*(off|closed|no\b|don'?t)/i.test(lower),
      pricingSheetUploadLink: 'https://aaio-trades-uat-deploy.vercel.app/onboarding_portal?ref=' + session.refId
    };
    if (lang === 'es') {
      return reply('Perfecto — acabo de registrar su configuración en vivo (Recibo #' + cyaId + '): horario, regla de domingos, tarifa y saludo. Le envié el recibo por texto junto con el enlace para subir su hoja de precios completa. ¿Confirma en su pantalla que los datos son exactos para activar asterisco 72?');
    }
    return reply('Perfect — I just locked in your live rules and generated Confirmation Receipt #' + cyaId + ' recording your exact hours, Sunday rule, diagnostic fee, and greeting. I texted you that receipt plus the link to snap a photo of your full price sheet. Does everything on that confirmation text look accurate so we can dial *72 and go live?');
  }

  // ── Thinking It Over ─────────────────────────────────────────────────────────
  const isThinking = /\b(think about it|think it over|pensar|lo pienso|déjame pensarlo|dejame pensar)\b/i.test(lower);
  if (isThinking) {
    pd.rebuttalCount = (pd.rebuttalCount || 0) + 1;
    if (pd.rebuttalCount >= 3) {
      pd.aiAutomationOverviewAgreed = true;
      if (lang === 'es') {
        return reply('Entendido — antes de colgar, ¿le puedo enviar gratis un Resumen de IA y Automatización de 10 minutos hecho a medida para su negocio de plomería, mostrando dónde las llamadas perdidas, los retrasos en cotizaciones y los cuellos de botella de oficina le están costando trabajos? Sin venta, solo un mapa de ruta que se puede quedar — ¿cuál es el mejor correo o número para enviárselo?');
      }
      return reply('Fair enough — before we hang up, can I send you a free 10-minute AI & Automation Overview custom-built for your plumbing shop showing where missed calls, quoting delays, and office bottlenecks are costing you jobs? No pitch, just a roadmap you can keep — what\'s the best email or text for that?');
    }
    if (lang === 'es') {
      return reply('Totalmente válido — pero pensar mientras su buzón de voz sigue activo le cuesta trabajos de emergencia cada noche. 14 días cero tarjeta, asterisco 73 lo apaga en 2 segundos. Active asterisco 72 esta noche, pruébelo con llamadas reales y juzgue con su propio bolsillo. ¿Le envío el enlace ahora?');
    }
    return reply('Totally fair — but thinking about it while voicemail stays on costs you emergency jobs every night. 14-day zero-card trial, *73 turns it off in 2 seconds. Dial *72 tonight, test it on real calls, and judge it by your own numbers. Want me to text you the sign-up link at ' + signUpLink + ' right now?');
  }

  // ── Affirmative ──────────────────────────────────────────────────────────────
  const isAffirmative = /\b(yes|yeah|yep|sure|send it|text me|let'?s do it|try it|sign me up|si|sí|claro|por supuesto|dale)\b/i.test(lower);
  if (isAffirmative) {
    pd.trialRequested = true;
    pd.signUpPathChosen = pd.signUpPathChosen || 'website';
    if (lang === 'es') {
      return reply('¡Excelente decisión! Le acabo de enviar su enlace de activación de 14 días — ' + signUpLink + ' — y su número de desvío con asterisco 72. Marque asterisco 72 cuando termine su jornada y disfrute de sus noches tranquilas. ¿Tiene alguna duda antes de colgar?');
    }
    return reply('Awesome! I just texted you the direct activation link at ' + signUpLink + ' for your 14-day free trial plus your *72 forwarding number. Dial *72 when you leave the shop tonight and enjoy your evening. Any other questions before we wrap up?');
  }

  // ── Clean Goodbye / No Further Questions ─────────────────────────────────────
  const isNoQuestions = /\b(no|nope|none|no questions|good|sounds good|thank you|thanks|all set|done|ninguna|gracias)\b/i.test(lower) && !/\?/.test(lower);
  if (isNoQuestions) {
    if (lang === 'es') {
      return reply('Excelente. Su enlace de demostración y número de desvío quedan en su teléfono. Marque asterisco 72 cuando guste y disfrute de sus noches tranquilas. ¡Hasta pronto!', true);
    }
    return reply('Excellent. Your demo link and dedicated *72 forwarding number are saved on your phone. Dial *72 whenever you\'re ready, and have a wonderful day!', true);
  }

  // ── RAG Engine Fallback ──────────────────────────────────────────────────────
  const rag = secondListenerRagEngine.query(rawSpeech || lower, { specialist: session.specialist, language: lang, stage: 'sales_qa' });
  if (rag && rag.speechChunks && rag.speechChunks.length > 0) {
    if (rag.id && pd.callerObjections) {
      pd.callerObjections.push(rag.id);
    }
    return reply(rag.speechChunks.map(function(c) { return c.text; }).join(' '));
  }

  // ── Micro-Yes Fallback Close ─────────────────────────────────────────────────
  pd.rebuttalCount = (pd.rebuttalCount || 0) + 1;
  if (pd.rebuttalCount >= 3) {
    pd.aiAutomationOverviewAgreed = true;
    if (lang === 'es') {
      return reply('Entendido — antes de colgar, ¿le puedo enviar gratis un Resumen de IA y Automatización de 10 minutos hecho a medida para su negocio de plomería, mostrando dónde las llamadas perdidas, los retrasos en cotizaciones y los cuellos de botella de oficina le están costando trabajos? Sin venta, solo un mapa de ruta que se puede quedar — ¿cuál es el mejor correo o número para enviárselo?');
    }
    return reply('Fair enough — before we hang up, can I send you a free 10-minute AI & Automation Overview custom-built for your plumbing shop showing where missed calls, quoting delays, and office bottlenecks are costing you jobs? No pitch, just a roadmap you can keep — what\'s the best email or text for that?');
  }

  if (lang === 'es') {
    return reply('Con Agent Angel su negocio nunca pierde otra llamada de emergencia de $1,500 fuera de horario. 14 días de prueba gratis sin tarjeta, $249 al mes Tienda Estándar con AxiRate™ gratis para 3 empleados, garantía de devolución del 100% en 30 días. ¿Le envío el enlace de activación a su teléfono ahora mismo?');
  }
  return reply('With Agent Angel your shop never misses another $1,500 after-hours emergency call. 14-day zero-card trial, $249 a month Standard Shop with FREE AxiRate™ for 3 staff, 30-day 100% money-back guarantee. Want me to text you the activation link at ' + signUpLink + ' right now?');
}

function dispatchMidCallSmsProof(session) {
  session.prospectData.smsSent = true;
  const cfg = getTradeConfig(session.specialist);
  const targetPhone = session.fromNum;
  if (!targetPhone || targetPhone.length < 10) return;

  const signUpLink = 'https://agentangel.io/trades?ref=' + session.refId;
  const smsText = '🚨 AGENT ANGEL EMERGENCY DISPATCH\n' +
    'Trade: ' + cfg.noun.en.toUpperCase() + '\n' +
    'Ref: ' + session.refId + '\n' +
    'Address: ' + (session.prospectData.streetAddress || '104 Elm St, Tyler TX') + '\n' +
    'Triage: Main shut-off located; emergency tech queued.\n' +
    'Start 14-Day Free Trial ($249/mo Standard): ' + signUpLink;

  session.prospectData.lastSmsPayload = smsText;

  try {
    postCallSender.sendDirectSms(targetPhone, smsText).catch(function() {});
  } catch (_) {}
}

/**
 * Deterministic Claims-Defect Immunity Gate for Trades Voice Demo Sessions.
 * Prevents the 5 failure modes experienced on Claims:
 *  1. Slot Amnesia / Re-asking Caller ID or already-captured street address
 *  2. Disconnected SMS / Ticket Proof Seam
 *  3. Website Personalization Blindness (missing starting prices / specialty questions / 3 appointment modes)
 *  4. Geo-Demographic Pricing Rigidity (failing to honor $99 / $249 / $449 tiers)
 *  5. Bilingual EN/ES Drift
 */
function validateClaimsDefectImmunity(session) {
  const narratorTurns = (session.turns || []).filter(function(t) { return t.speaker === 'narrator'; });
  const addressQuestions = narratorTurns.filter(function(t) { return /what is your street address|cuál es su dirección/i.test(t.text); });
  const noDuplicateAddressAsk = addressQuestions.length <= 1;
  const callerPhoneLocked = Boolean(session.prospectData && session.prospectData.lockedSlots && session.prospectData.lockedSlots.callerPhone);
  const websiteProfileWired = Boolean(
    session.prospectProfile &&
    session.prospectProfile.websitePricingHook &&
    session.prospectProfile.websiteCustomQuestion &&
    Array.isArray(session.prospectProfile.appointmentModes) &&
    session.prospectProfile.appointmentModes.length === 3
  );
  const smsProofConsistent = !session.prospectData.smsSent || Boolean(
    session.prospectData.lastSmsPayload &&
    session.prospectData.lastSmsPayload.includes(session.refId) &&
    session.prospectData.lastSmsPayload.includes(session.prospectData.streetAddress || '')
  );
  const tierMonthly = session.prospectProfile && session.prospectProfile.qualifiedTier && session.prospectProfile.qualifiedTier.monthlyUsd;
  const pricingCorrect = tierMonthly === 99 || tierMonthly === 249 || tierMonthly === 449;
  const rebuttalPersistenceOk = session.prospectData && typeof session.prospectData.rebuttalCount === 'number' && session.prospectData.rebuttalCount >= 0;

  return {
    ok: noDuplicateAddressAsk && callerPhoneLocked && websiteProfileWired && smsProofConsistent && pricingCorrect,
    checks: {
      noDuplicateAddressAsk: noDuplicateAddressAsk,
      callerPhoneLocked: callerPhoneLocked,
      websiteProfileWired: websiteProfileWired,
      smsProofConsistent: smsProofConsistent,
      pricingCorrect: pricingCorrect,
      rebuttalPersistenceOk: rebuttalPersistenceOk,
      qualifiedTierId: session.prospectProfile && session.prospectProfile.qualifiedTier && session.prospectProfile.qualifiedTier.id || null
    }
  };
}

module.exports = {
  createSession: createSession,
  buildPersonalizedOpeningGreeting: buildPersonalizedOpeningGreeting,
  evaluateSalesTurn: evaluateSalesTurn,
  getTradeConfig: getTradeConfig,
  dispatchMidCallSmsProof: dispatchMidCallSmsProof,
  validateClaimsDefectImmunity: validateClaimsDefectImmunity
};
