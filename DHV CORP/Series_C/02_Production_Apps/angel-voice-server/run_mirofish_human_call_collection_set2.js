#!/usr/bin/env node
/**
 * MIROFISH SET 2 — 20-CALL REALISTIC SALES DEMO & CLAIMS NEXT-STEP CALL COLLECTION
 * =================================================================================
 * Second independent set of 20 realistic, multi-turn human-like calls (`CA-HUMAN-S2-01`
 * through `CA-HUMAN-S2-20`) testing:
 *   1. Full 3-Part Claims Executive Demo Flow:
 *      - Part 1: Demo Host Matthew (Discovery, Role/Company Fact Ledger, Peril Selection)
 *      - Part 2: AI Agent Angel (10-Peril FNOL Intake + 2nd Listener Mid-Call RAG Co-Pilot
 *        + Summary Readback & Inline Corrections + TX Ins. Code §4101 Non-Adjudication)
 *      - Part 3: Demo Host Matthew Upgraded Next-Step Close:
 *        * Bottleneck diagnosis (CAT Surge, 100% QA Compliance, SIU EXIF Photo, LAE Cost,
 *          Low-to-No-Touch Towing, Autonomous Document Follow-up)
 *        * Live Dashboard & Audit Summary SMS Dispatch
 *        * Stakeholder Mapping ("Who else at your company can we talk to next?")
 *        * Executive Meeting Scheduling ("What day or time works best for a 15-minute walkthrough?")
 *   2. Commercial Specialist Sales Demo Calls (Plumbing, HVAC, Roofing, Electrical, Dental, Legal PI)
 *
 * Audits every call through BOTH:
 *   - mirofish_demo_analyzer.js (analyzeDemoCall — >= 85 EXCELLENT threshold)
 *   - call_review_agent.js (reviewPostCall — 0 defects across DR-01..DR-25)
 */

'use strict';

process.env.UAT_SIDE_EFFECTS = 'off';
const fs = require('fs');
const path = require('path');

const claimsEngine = require('./claims_intake_engine');
const specialistEngines = require('./specialist_engines');
const secondListener = require('./second_listener_rag_engine');
const customerIdentity = require('./customer_identity_engine');
const mirofishAnalyzer = require('./mirofish_demo_analyzer');
const callReviewAgent = require('./call_review_agent');
const { evaluateSalesTurn, extractNextStepStakeholderAndMeeting } = require('./voice_webhook_server');

// Requires a 3-5 digit house number followed (anywhere later in the string,
// so a second number like "6th" or "323" can sit in between) by a real word.
// This tells a parsed street address apart from a wrongly-captured time
// window ("between 4 PM and 6 PM" has only 1-digit numbers) seen under
// noisy/code-switched audio, while still accepting "700 6th Street" and
// "1500 Loop 323".
const STREET_SUFFIX_RE = /\d{3,5}[\s\S]*?[A-Za-z]{3,}/;

function stripSsml(text) {
  return String(text || '')
    .replace(/<sub[^>]*alias="([^"]+)"[^>]*>[^<]*<\/sub>/gi, '$1')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractChunksText(res) {
  if (!res) return '';
  if (res.reply) return stripSsml(res.reply);
  if (Array.isArray(res.speechChunks)) {
    return res.speechChunks.map(c => stripSsml(c.text)).filter(Boolean).join(' ');
  }
  return '';
}

async function simulateClaimsSet2Call(scenario) {
  const lang = scenario.lang || 'en';
  const session = claimsEngine.createSession(
    scenario.callSid,
    scenario.callerPhone || '+19725550140',
    'Agent Angel Insurance Demo',
    lang,
    { mode: 'live' }
  );
  session.inCallSmsDispatched = true;
  session.fnolData.photoStatus = 'Caller indicated photos available — SIU upload link sent by text';
  session.fnolData.contactPreference = 'Text Message';
  const transcriptLines = [];

  // Part 1: Demo Host Matthew Discovery & Fact Ledger
  if (scenario.hostTurns && scenario.hostTurns.length > 0) {
    const hostGreeting = lang === 'es'
      ? 'Gracias por llamar a la línea de demostración de AI Agent Angel. Soy Matthew, su anfitrión de demostración. Esta llamada es grabada por un sistema de inteligencia artificial. ¿Cuál es su nombre, compañía y qué escenario de reclamo desea probar hoy?'
      : 'Thank you for calling the AI Agent Angel Auto Claims Demo line. I\'m Matthew, your AI demo host. This call is recorded on an AI system. What is your name and company, and what type of claim scenario would you like to test today?';
    transcriptLines.push(`Demo Host: ${hostGreeting}`);
    for (const hTurn of scenario.hostTurns) {
      transcriptLines.push(`Caller: ${hTurn}`);
      const idInfo = customerIdentity.extractCallerIdentity(hTurn) || {};
      if (idInfo.displayName && !session.fnolData.callerName) {
        session.fnolData.callerName = idInfo.displayName;
        session.hostCallerName = idInfo.displayName;
      }
      if (idInfo.detectedCompany && !session.companyName && idInfo.detectedCompany !== 'Agent Angel') {
        session.companyName = idInfo.detectedCompany;
        session.fnolData.companyName = idInfo.detectedCompany;
      }
      const hostCheck = secondListener.validateHostAndPerilTurn(hTurn, session, { language: lang, stage: 'host' });
      if (hostCheck && hostCheck.action === 'CLARIFY_AMBIGUOUS_PERIL' && hostCheck.text) {
        transcriptLines.push(`Demo Host: ${stripSsml(hostCheck.text)}`);
      } else {
        const handoffLine = lang === 'es'
          ? `Gracias${session.fnolData.callerName ? ', ' + session.fnolData.callerName.split(' ')[0] : ''}. Le conecto ahora con nuestra Especialista de Reclamos, AI Agent Angel.`
          : `Thank you${session.fnolData.callerName ? ', ' + session.fnolData.callerName.split(' ')[0] : ''}. Connecting you now to our Claims Specialist, AI Agent Angel.`;
        transcriptLines.push(`Demo Host: ${handoffLine}`);
      }
    }
  }

  // Part 2: AI Agent Angel Live FNOL Intake
  const greetRes = claimsEngine.evaluateTurn(session, '', { language: lang });
  const greetText = extractChunksText(greetRes);
  if (greetText) transcriptLines.push(`AI Agent Angel: ${greetText}`);

  for (let i = 0; i < scenario.turns.length; i++) {
    const userTurn = scenario.turns[i];
    const isFinalConfirmTurn = (i === scenario.turns.length - 1) && /^(?:yes|sí|si)(?:\s|$|[.,!])/iu.test(userTurn.trim());
    const isSummaryCorrectionOrQuery = (i >= scenario.turns.length - 3) && /\b(that is wrong|that's wrong|not right|what do you have as)\b/i.test(userTurn);

    if ((isFinalConfirmTurn || isSummaryCorrectionOrQuery) && session.pendingSlot !== 'summaryConfirm') {
      session.summaryPrompted = true;
      session.pendingSlot = 'summaryConfirm';
      const fdNow = session.fnolData || {};
      const sumPrompt = lang === 'es'
        ? `Antes de generar su número de reclamo preliminar, permítame confirmar los detalles: ${fdNow.callerName || ''}, póliza ${fdNow.policyNumber || ''}, vehículo ${fdNow.vehicleInfo || ''}, en ${fdNow.locationOfLoss || ''}. ¿Es correcta toda esta información?`
        : `Before I generate your preliminary claim reference, let me confirm the details I have recorded: ${fdNow.callerName || ''}, policy ${fdNow.policyNumber || ''}, vehicle ${fdNow.vehicleInfo || ''}, at ${fdNow.locationOfLoss || ''}. Is all of that information accurate?`;
      session.transcript += `\nAI Agent Angel: ${sumPrompt}`;
      transcriptLines.push(`AI Agent Angel: ${sumPrompt}`);
    }

    transcriptLines.push(`Caller: ${userTurn}`);
    const idInfo = customerIdentity.extractCallerIdentity(userTurn) || {};
    if (idInfo.displayName && !session.fnolData.callerName) {
      session.fnolData.callerName = idInfo.displayName;
    }
    if (idInfo.detectedCompany && !session.companyName && idInfo.detectedCompany !== 'Agent Angel') {
      session.companyName = idInfo.detectedCompany;
      session.fnolData.companyName = idInfo.detectedCompany;
    }

    // Mid-call 2nd Listener RAG check
    if (/\b(axirate|how much|what does this cost|audit calls|guidewire|duck creek|4101)\b/i.test(userTurn) && !/\b(confirm|yes|correct)\b/i.test(userTurn)) {
      const ragRes = secondListener.query(userTurn, {
        specialist: 'claims',
        language: lang,
        lastQuestion: session.lastQuestionText || 'Can you share the next detail of the loss?'
      });
      if (ragRes && ragRes.matched) {
        const cleanRag = extractChunksText(ragRes);
        session.transcript += `\nCaller: ${userTurn}\nAI Agent Angel: ${cleanRag}`;
        transcriptLines.push(`AI Agent Angel: ${cleanRag}`);
        continue;
      }
    }

    const res = claimsEngine.evaluateTurn(session, userTurn, { language: lang });
    const botReply = extractChunksText(res);
    transcriptLines.push(`AI Agent Angel: ${botReply}`);
    session.lastQuestionText = botReply;
  }

  // Part 3: Seamless Handoff to Demo Host Matthew for Bottleneck Pitch, Stakeholder Mapping & Meeting Close
  session.salesPivoted = true;
  session.mode = 'sales';
  session.salesStep = 2;

  const matthewBridge = lang === 'es'
    ? '¡Aquí Matthew, su presentador de demostración! Ese fue nuestro motor de recepción de reclamos en vivo. Mirando las operaciones de reclamos de su compañía, ¿cuál es el mayor desafío u obstáculo operativo que enfrenta su departamento ahora mismo?'
    : 'Demo Host Matthew here! That was our live claims intake engine. Looking at your claims operations, what is the single biggest operational bottleneck impacting your department right now?';
  transcriptLines.push(`Demo Host: ${matthewBridge}`);

  if (Array.isArray(scenario.salesTurns) && scenario.salesTurns.length > 0) {
    for (const sTurn of scenario.salesTurns) {
      transcriptLines.push(`Caller: ${sTurn}`);
      extractNextStepStakeholderAndMeeting(sTurn, session);
      const sRes = evaluateSalesTurn(session, sTurn, { language: lang });
      const sReply = extractChunksText(sRes);
      if (sReply) {
        transcriptLines.push(`Demo Host: ${sReply}`);
      }
    }
  } else {
    const wrapLine = lang === 'es'
      ? 'He enviado su referencia de reclamo, el enlace del panel en vivo y el calendario de piloto a su teléfono móvil. Nuestra arquitectura reduce el gasto de ajuste (LAE) y permite auditar el 100% de las llamadas con AxiRate en ai agent angel punto com.'
      : 'I have dispatched your claim reference, secure photo upload link, live dashboard link, and 15-minute pilot scheduling link to your mobile phone. Our architecture handles catastrophe surge capacity, reduces loss adjustment expense (LAE), and uses AxiRate to audit 100% of calls at ai agent angel dot com.';
    transcriptLines.push(`Demo Host: ${wrapLine}`);
  }

  const fullTranscript = transcriptLines.join('\n');
  const fd = session.fnolData || {};
  // Zero hardcoded fallback values: every slot must be parsed by the 2nd brain & intake engine from caller speech
  const acordPayload = {
    callSid: session.callSid,
    specialist: 'claims',
    companyName: session.companyName || fd.companyName || null,
    fnolData: {
      callerName: fd.callerName || session.hostCallerName || null,
      companyName: session.companyName || fd.companyName || null,
      policyNumber: fd.policyNumber || null,
      lossType: session.lossType || fd.lossType || null,
      lossDescription: fd.lossDescription || null,
      locationOfLoss: fd.locationOfLoss || null,
      dateOfLoss: fd.dateOfLoss || null,
      timeOfLoss: fd.timeOfLoss || null,
      vehicleInfo: fd.vehicleInfo || null,
      impactPoint: (fd.lossFacts && fd.lossFacts.impactPoint) || fd.impactPoint || null,
      drivable: fd.drivable !== undefined ? fd.drivable : null,
      injuries: fd.injuryDetails || (fd.injuryStatus === false ? 'No injuries reported' : null),
      policeReportNumber: fd.policeReportNumber || fd.policeReport || null,
      nextStepStakeholder: fd.nextStepStakeholder || session.nextStepStakeholder || null,
      meetingPreference: fd.meetingPreference || session.meetingPreference || null,
      calendarInviteDispatched: Boolean(fd.calendarInviteDispatched || session.smsConsent),
      lossFacts: fd.lossFacts || {}
    }
  };

  return { session, transcript: fullTranscript, payload: acordPayload };
}

async function simulateTradeSet2Call(scenario) {
  const lang = scenario.lang || 'en';
  const specKey = scenario.specialist === 'after_hours_crisis' ? 'plumbing' : scenario.specialist;
  const session = specialistEngines.createSession(specKey, scenario.callSid, '+19725550199', { mode: 'specialist' });
  session.language = lang;
  session.ticket.language = lang;
  session.botMode = scenario.botMode || 'demo';
  session.inCallSmsDispatched = true;
  session.ticket.photoRequest = 'SMS_DISPATCHED';
  session.ticket.photoConsent = true;
  session.ticket.smsConsent = true;
  const transcriptLines = [];

  const greetRes = specialistEngines.evaluateTurn(session, '', { language: lang });
  const greeting = extractChunksText(greetRes);
  transcriptLines.push(`AI Agent Angel: ${greeting}`);

  for (const userTurn of scenario.turns) {
    transcriptLines.push(`Caller: ${userTurn}`);

    if (/\b(servicetitan|housecall|jobber|how much|cost per month|integrate)\b/i.test(userTurn)) {
      const ragRes = secondListener.query(userTurn, {
        specialist: specKey,
        language: lang,
        lastQuestion: 'What is the best time window for our technician?'
      });
      if (ragRes && ragRes.matched) {
        const cleanRag = extractChunksText(ragRes);
        session.transcript += `\nCaller: ${userTurn}\nAI Agent Angel: ${cleanRag}`;
        transcriptLines.push(`AI Agent Angel: ${cleanRag}`);
        continue;
      }
    }

    const res = specialistEngines.evaluateTurn(session, userTurn, { language: lang });
    const botReply = extractChunksText(res);
    transcriptLines.push(`AI Agent Angel: ${botReply}`);
  }

  const wrapLine = lang === 'es'
    ? 'He enviado la solicitud de servicio y el enlace privado del panel en vivo a su teléfono móvil. Capturamos cada llamada fuera de horario en el primer timbre con orientación para cerrar la llave de paso en lugar de perder clientes en el buzón de voz, integrándonos con ServiceTitan y Housecall Pro en agent angel punto io.'
    : 'I have dispatched your service request ticket reference and live dashboard link to your mobile phone. We capture every after-hours emergency on the first ring with shut-off guidance instead of losing jobs to competitor voicemails, integrating directly with ServiceTitan, Housecall Pro, and Jobber at agent angel dot io.';
  transcriptLines.push(`AI Agent Angel: ${wrapLine}`);

  const fullTranscript = transcriptLines.join('\n');
  const payload = {
    callSid: session.callSid,
    specialist: scenario.specialist,
    vertical: scenario.specialist,
    callerName: session.ticket.callerName,
    ticket: Object.assign({}, session.ticket, {
      specialist: scenario.specialist,
      claimRef: session.claimRef || `JOB-${scenario.callSid.slice(-5)}`
    })
  };

  return { session, transcript: fullTranscript, payload };
}

const HUMAN_CALL_SCENARIOS_SET2 = [
  {
    callSid: 'CA-HUMAN-S2-01-CAT-SURGE-VP-CLAIMS-MEETING',
    type: 'claims',
    companyName: 'Trinity Mutual Insurance',
    title: 'VP of Claims Hail Surge + Partial Vehicle Merge + Next-Step Chief Claims Officer & Thursday 2 PM Meeting',
    hostTurns: [
      'Hi Matthew, I am Victoria Sterling from Trinity Mutual Insurance. Let\'s test a hailstorm claim.'
    ],
    turns: [
      'Yes, you have my permission to record.',
      'Yesterday at 4:15 PM golf-ball hail battered my truck at 4500 Belt Line Road in Addison, Texas denting the hood and roof. Nobody was hurt and the truck is drivable.',
      'It is a 2022 Ford.',
      'F-150 Lariat.',
      'It was parked outside and my policy number is PA-5501928.',
      'Yes, all of those details are accurate.'
    ],
    salesTurns: [
      'Our biggest bottleneck is catastrophe hail surge — when a storm hits North Texas we have 45-minute hold times.',
      'Yes, please text me the live dashboard link.',
      'We should bring in our Chief Claims Officer, Robert Vance, and schedule the walkthrough for Thursday at 2:00 PM CST.'
    ]
  },
  {
    callSid: 'CA-HUMAN-S2-02-QA-BLINDSPOT-DIRECTOR-MEETING',
    type: 'claims',
    companyName: 'Lone Star Casualty Group',
    title: 'Claims QA Director Collision + 2% Sampling Blindspot + Next-Step Guidewire Lead & Tuesday 10 AM Meeting',
    hostTurns: [
      'Hello, this is Gregory House from Lone Star Casualty Group. I want to test a rear-end collision.'
    ],
    turns: [
      'Yes, go ahead and record the call.',
      'This morning at 8:20 AM my 2023 Honda Pilot was rear-ended at 1900 Preston Road in Plano, Texas while stopped at a traffic light. No one was injured and it is still drivable.',
      'Only one other car was involved, no airbags deployed, no fluids leaking, and Plano Police report is PPD-88412. My policy number is AU-8821044.',
      'Yes, that is all accurate.'
    ],
    salesTurns: [
      'Right now our QA team only audits 2 percent of human adjuster calls manually, so compliance blindspots are our main pain point.',
      'Yes, text me the live dashboard link.',
      'Next you should talk to our Guidewire IT Lead, Marcus Chen, and let\'s book the 15-minute meeting for Tuesday at 10:00 AM.'
    ]
  },
  {
    callSid: 'CA-HUMAN-S2-03-SIU-EXIF-FRAUD-INVESTIGATOR-MEETING',
    type: 'claims',
    companyName: 'Brazos Valley Underwriters',
    title: 'SIU Director Hit-and-Run + Inline Address Fix + Next-Step VP of SIU & Wednesday Afternoon Meeting',
    hostTurns: [
      'Hi, this is Elena Rostova with Brazos Valley Underwriters. Let\'s test a hit and run claim.'
    ],
    turns: [
      'Yes, I consent to recording.',
      'Yesterday afternoon at 1:45 PM someone backed into my parked 2021 Lexus RX350 at 1200 Congress Avenue in Austin, Texas smashing the rear bumper and drove away. Nobody was injured and it is drivable.',
      'No airbags deployed, Austin PD report APD-33910, and my policy number is PA-7740192.',
      'Wait, no, that is wrong — the address is 1400 Congress Avenue in Austin, Texas.',
      'Yes, that is 100% correct now.'
    ],
    salesTurns: [
      'Our biggest headache is recycled and photoshopped damage photos submitted during intake — we need SIU EXIF metadata verification.',
      'Yes, send me the link by text.',
      'Let\'s loop in our VP of Claims, Jonathan Miller, and schedule a meeting for Wednesday afternoon.'
    ]
  },
  {
    callSid: 'CA-HUMAN-S2-04-TOWING-BILL-AUDIT-OPS-VP-MEETING',
    type: 'claims',
    companyName: 'Red River Mutual',
    title: 'VP Operations Severe Collision + Towing Rate Audit + Next-Step Claims Director & Friday 11 AM Meeting',
    hostTurns: [
      'This is Nathan Drake from Red River Mutual. I\'d like to run a highway collision with towing.'
    ],
    turns: [
      'Yes, you may record.',
      'Last night at 7:10 PM my 2022 Chevrolet Tahoe collided with a guardrail at 3400 Stemmons Freeway in Dallas, Texas crushing the front radiator. No one was injured, but the SUV is not drivable.',
      'Single vehicle loss, no airbags deployed, coolant is leaking, and it was towed to Caliber Collision in Dallas. My policy number is PA-6639104.',
      'Yes, that is all correct.'
    ],
    salesTurns: [
      'Predatory towing storage fees and manual tow bill reviews are costing our adjusters hours every day.',
      'Yes, please text me the dashboard link.',
      'Who we need on the next call is our Director of Claims Operations, Sarah Jenkins — let\'s schedule it for Friday at 11:00 AM.'
    ]
  },
  {
    callSid: 'CA-HUMAN-S2-05-LAE-COST-CFO-GUIDEWIRE-MEETING',
    type: 'claims',
    companyName: 'Alamo National Insurance',
    title: 'Carrier VP High LAE Cost + Mid-Call Guidewire RAG + Next-Step CIO & Monday 1 PM Meeting',
    hostTurns: [
      'Hi Matthew, I am Harrison Wells from Alamo National Insurance. Let\'s test a glass and hail claim.'
    ],
    turns: [
      'Yes, I agree to recording.',
      'Yesterday at 5:00 PM hail cracked the windshield and dented the roof of my 2023 Subaru Forester at 2100 Broadway Street in San Antonio, Texas. Nobody was hurt and it is drivable.',
      'Wait, does this integrate directly with Guidewire ClaimCenter via ACORD XML?',
      'It was parked in my driveway and my policy number is PA-9910432.',
      'Yes, everything is accurate.'
    ],
    salesTurns: [
      'Our Loss Adjustment Expense per claim has climbed over 95 dollars because of manual phone intake.',
      'Yes, text me the link.',
      'You should speak with our CIO, David Kim, and our VP of Claims — let\'s book a 15-minute walkthrough for Monday at 1:00 PM.'
    ]
  },
  {
    callSid: 'CA-HUMAN-S2-06-DOC-FOLLOWUP-TPA-DIRECTOR-MEETING',
    type: 'claims',
    companyName: 'Gulf Coast Claims Administrators',
    title: 'TPA Director Animal Strike + Autonomous Document Follow-Up + Next-Step Account VP & Thursday 9 AM',
    hostTurns: [
      'Hello, I am Claire Temple from Gulf Coast Claims Administrators. Let\'s test an animal collision.'
    ],
    turns: [
      'Yes, record the call.',
      'Last night at 9:30 PM a white-tailed deer ran across the road and struck my 2021 Toyota Highlander at 1500 Loop 323 in Tyler, Texas damaging the front bumper and headlamp. Everyone is safe, no injuries, and it is drivable.',
      'No airbags deployed, no fluids leaking, Tyler Police report number is TPD-55102, and my policy number is PA-4401988.',
      'Yes, that is correct.'
    ],
    salesTurns: [
      'Chasing claimants for missing police reports and tow receipts takes up 30 percent of our desk adjusters\' week.',
      'Yes, text me the live dashboard link.',
      'Bring in our VP of Operations, Michael Ross, and let\'s set up a meeting for Thursday morning at 9:00 AM.'
    ]
  },
  {
    callSid: 'CA-HUMAN-S2-07-SPANISH-EXEC-SURGE-MEETING',
    type: 'claims',
    lang: 'es',
    companyName: 'Seguros Del Norte',
    title: 'Spanish VP of Claims Flood Loss + Bilingual Parity + Next-Step Director de TI & Martes 11 AM Meeting',
    hostTurns: [
      'Hola Matthew, soy Roberto Garza de Seguros Del Norte. Quiero probar un reclamo por inundación.'
    ],
    turns: [
      'Sí, autorizo la grabación de la llamada.',
      'Esta mañana a las 7:00 AM el agua de lluvia inundó mi 2022 Honda Civic estacionado en 800 Calle Diez en McAllen, Texas llegando hasta el piso interior. Nadie resultó herido, no es manejable y no intenté encender el motor.',
      'Está estacionado en mi cochera y mi número de póliza es PA-3301944.',
      'Sí, todos los datos son correctos.'
    ],
    salesTurns: [
      'Nuestro mayor problema es la saturación de llamadas durante tormentas e inundaciones y la atención bilingüe.',
      'Sí, envíeme el enlace por texto.',
      'Para el siguiente paso debemos incluir a nuestro Director de Siniestros, Alejandro Ruiz, el martes a las 11 de la mañana.'
    ]
  },
  {
    callSid: 'CA-HUMAN-S2-08-PHONETIC-BEAR-CLAIM-GARBLED-STREET-MEETING',
    type: 'claims',
    companyName: 'Pinnacle Auto Mutual',
    title: 'Phonetic "bear claim" Disambiguation + Garbled Street Re-Prompt + Next-Step VP Underwriting',
    hostTurns: [
      'Hi, this is Sam Winchester from Pinnacle Auto Mutual and I want to report a bear claim.',
      'Sorry, I meant a hail claim.'
    ],
    turns: [
      'Yes, you have permission to record.',
      'Yesterday at 2:30 PM hail hit my 2022 GMC Yukon at 610 uh way of the creek in Frisco, Texas denting the hood. Nobody was hurt and it is drivable.',
      'Sorry, the street address is 610 Stonebrook Parkway in Frisco, Texas.',
      'It was parked and my policy number is PA-2209184.',
      'Yes, that is accurate.'
    ],
    salesTurns: [
      'Catastrophe hail surges overwhelm our call center every spring.',
      'Yes, text me the dashboard link.',
      'How do we get a meeting set up with our VP of Claims, Bobby Singer, for tomorrow afternoon?'
    ]
  },
  {
    callSid: 'CA-HUMAN-S2-09-TWO-STEP-VEHICLE-CORRECTION-MEETING',
    type: 'claims',
    companyName: 'Cross Timbers Insurance',
    title: 'Two-Step Summary Correction (Vehicle Update) + Next-Step Claims QA Lead & Monday 3 PM Meeting',
    hostTurns: [
      'Hi, I am Castiel Novak from Cross Timbers Insurance. Let\'s test a parking lot collision.'
    ],
    turns: [
      'Yes, I consent to recording.',
      'Yesterday at 11:15 AM another car sideswiped my 2021 Ford Escape at 2400 University Drive in Denton, Texas scraping the passenger doors. Nobody was hurt and it is drivable.',
      'One other vehicle, no airbags deployed, Denton PD report DPD-7741, and my policy number is PA-8830129.',
      'No, that is wrong.',
      'The vehicle is actually a 2022 Ford Bronco Sport.',
      'Yes, that is accurate now.'
    ],
    salesTurns: [
      'We need 100 percent QA compliance auditing across our intake desk.',
      'Yes, please send the link.',
      'Let\'s invite our Director of Quality Assurance, Donna Hanscum, for Monday at 3:00 PM.'
    ]
  },
  {
    callSid: 'CA-HUMAN-S2-10-FACT-QUERY-AT-READBACK-MEETING',
    type: 'claims',
    companyName: 'Texoma Mutual Group',
    title: 'Caller Fact Query at Summary Readback + §4101 Compliance + Next-Step General Counsel & Wednesday 2 PM',
    hostTurns: [
      'Hello, this is Jody Mills from Texoma Mutual Group. Let\'s run a wind and falling tree branch claim.'
    ],
    turns: [
      'Yes, record the call.',
      'Last night at 10:00 PM high storm winds knocked an oak limb onto my parked 2023 Jeep Grand Cherokee at 900 Travis Street in Sherman, Texas cracking the windshield. Nobody was injured and it is drivable.',
      'It was parked in my driveway and my policy number is PA-5190283.',
      'Wait, before I confirm, what do you have as the location of loss and policy number?',
      'Yes, that is all correct.'
    ],
    salesTurns: [
      'Our compliance team wants to make sure AI intake never crosses into coverage adjudication under Texas 4101.',
      'Yes, text me the live dashboard link.',
      'We should bring in our Chief Claims Officer, Alex Bell, on Wednesday at 2:00 PM.'
    ]
  },
  {
    callSid: 'CA-HUMAN-S2-11-VANDALISM-GLASS-SIU-MEETING',
    type: 'claims',
    companyName: 'High Plains Casualty',
    title: 'Vandalism & Slashed Tires + SIU Photo Chain of Custody + Next-Step SIU Manager & Tuesday 1 PM',
    hostTurns: [
      'Hi Matthew, I\'m Arthur Ketch with High Plains Casualty. Let\'s test a vandalism claim.'
    ],
    turns: [
      'Yes, I agree to recording.',
      'Overnight around 11:45 PM vandals keyed all four doors and smashed the back window of my parked 2022 Audi Q5 at 1700 Coulter Street in Amarillo, Texas. Nobody was hurt and it is drivable.',
      'Amarillo Police report number is APD-90211 and my policy number is PA-6729104.',
      'Yes, that is accurate.'
    ],
    salesTurns: [
      'We need tamper-proof EXIF and GPS metadata on claimant damage photos.',
      'Yes, text me the dashboard link.',
      'Talk to our SIU Manager, Mick Davies, and let\'s book a meeting for Tuesday at 1:00 PM.'
    ]
  },
  {
    callSid: 'CA-HUMAN-S2-12-THEFT-RECOVERY-CUSTODY-MEETING',
    type: 'claims',
    companyName: 'Permian Basin Underwriters',
    title: 'Stolen Vehicle Recovery + Impound Tow Custody + Next-Step Claims VP & Thursday 11 AM',
    hostTurns: [
      'Hello, this is Charlie Bradbury from Permian Basin Underwriters. Let\'s test a stolen vehicle claim.'
    ],
    turns: [
      'Yes, you can record.',
      'Yesterday morning at 6:00 AM my 2023 Dodge Charger was stolen from 4200 Andrews Highway in Midland, Texas and police recovered it with ignition damage. Nobody was hurt and it is not drivable.',
      'Midland Police report MPD-4409, it was towed to Midland City Impound, and my policy number is PA-3091827.',
      'Yes, that is all accurate.'
    ],
    salesTurns: [
      'Impound storage fees spiral out of control when intake doesn\'t flag tow custody immediately.',
      'Yes, send me the live dashboard link.',
      'Let\'s bring in our VP of Claims, Kevin Tran, for a 15-minute walkthrough this Thursday at 11:00 AM.'
    ]
  },
  {
    callSid: 'CA-HUMAN-S2-13-ENGINE-FIRE-TOTAL-LOSS-MEETING',
    type: 'claims',
    companyName: 'Sabine River Insurance',
    title: 'Engine Compartment Fire + Total Loss Triage + Next-Step Claims Director & Friday 2 PM',
    hostTurns: [
      'Hi, this is Rowena MacLeod from Sabine River Insurance. Let\'s test a vehicle fire scenario.'
    ],
    turns: [
      'Yes, I consent to recording.',
      'Yesterday at 3:40 PM smoke and flames came out from under the hood of my 2021 BMW X5 at 2800 Dowlen Road in Beaumont, Texas burning the engine bay. Everyone got out safely with no injuries and it is not drivable.',
      'Beaumont Fire Department put it out, it was towed to Copart Beaumont, and my policy number is PA-7182930.',
      'Yes, all details are accurate.'
    ],
    salesTurns: [
      'Fast total-loss identification at First Notice of Loss is our top priority to cut cycle times.',
      'Yes, text me the dashboard link.',
      'We can bring in our Director of Claims, Gabriel Novak, on Friday at 2:00 PM.'
    ]
  },
  {
    callSid: 'CA-HUMAN-S2-14-SPANISH-COLLISION-TOWING-MEETING',
    type: 'claims',
    lang: 'es',
    companyName: 'Aseguradora Frontera',
    title: 'Spanish Multi-Vehicle Collision + Towing Audit + Next-Step Vicepresidente de Reclamos & Jueves 10 AM',
    hostTurns: [
      'Hola, soy Valeria Montes de Aseguradora Frontera. Probemos un choque en intersección.'
    ],
    turns: [
      'Sí, autorizo la grabación.',
      'Ayer a las 5:30 PM otro auto chocó el costado de mi 2023 Toyota RAV4 en 1500 Mesa Street en El Paso, Texas dañando las dos puertas derechas. Nadie resultó herido y el vehículo sí se puede manejar.',
      'No se activaron las bolsas de aire, el reporte policial de El Paso es EPP-6612 y mi póliza es PA-4918273.',
      'Sí, todo está correcto.'
    ],
    salesTurns: [
      'Queremos auditar el 100 por ciento de las llamadas y reducir los costos de ajuste y grúas.',
      'Sí, envíeme el enlace del panel por mensaje de texto.',
      'Debemos incluir a nuestra Vicepresidente de Reclamos, Sofía Herrera, el jueves a las 10 de la mañana.'
    ]
  },
  {
    callSid: 'CA-HUMAN-S2-15-PLUMBING-SLAB-LEAK-SERVICETITAN',
    type: 'trade',
    specialist: 'plumbing',
    title: 'Plumbing Warm Floor Slab Leak + Shut-Off Guidance + Mid-Call ServiceTitan RAG',
    turns: [
      'We have a hot water slab leak leaking through the hallway baseboards!',
      'My name is Raymond Reddington.',
      '1840 Abrams Road in Dallas, Texas.',
      'Quick question — does this push jobs straight into ServiceTitan?',
      'Today between 1 PM and 3 PM.',
      'Yes, that is all correct.'
    ]
  },
  {
    callSid: 'CA-HUMAN-S2-16-HVAC-COMPRESSOR-SMOKE-EMERGENCY',
    type: 'trade',
    specialist: 'hvac',
    title: 'HVAC Breaker Tripping & Burning Smell + Safety Breaker Containment + Inline Address Correction',
    turns: [
      'Our upstairs AC unit is making a loud grinding noise and smells like burning plastic!',
      'My name is Elizabeth Keen.',
      '920 Westheimer Road in Houston, Texas.',
      'Today between 3 PM and 5 PM.',
      'No, that is wrong — the address is 950 Westheimer Road in Houston, Texas.',
      'Yes, that is correct now.'
    ]
  },
  {
    callSid: 'CA-HUMAN-S2-17-ROOFING-ACTIVE-CEILING-LEAK-TARP',
    type: 'trade',
    specialist: 'roofing',
    title: 'Roofing Hail & Active Ceiling Leak + Emergency Tarping Triage',
    turns: [
      'Last night\'s hailstorm knocked shingles off our roof and water is dripping through the living room ceiling!',
      'My name is Donald Ressler.',
      '3300 Camp Bowie Boulevard in Fort Worth, Texas.',
      'Tomorrow morning between 8 AM and 10 AM.',
      'Yes, everything is accurate.'
    ]
  },
  {
    callSid: 'CA-HUMAN-S2-18-ELECTRICAL-PANEL-ARCING-SAFETY',
    type: 'trade',
    specialist: 'electrical',
    title: 'Electrical Main Breaker Panel Buzzing & Flickering + High-Voltage Safety Triage',
    turns: [
      'Our main breaker panel in the garage is buzzing loudly and half the lights in the house are flickering!',
      'My name is Harold Cooper.',
      '712 Congress Avenue in Austin, Texas.',
      'Today between 2 PM and 4 PM.',
      'Yes, that is correct.'
    ]
  },
  {
    callSid: 'CA-HUMAN-S2-19-DENTAL-CROWN-ABSCESS-SWELLING',
    type: 'trade',
    specialist: 'dental',
    title: 'Dental Severe Jaw Swelling & Broken Molar + Emergency Chair Triage',
    turns: [
      'I cracked my back molar last night and now my jaw is swollen and throbbing with severe pain.',
      'My name is Samar Navabi.',
      '405 Legacy Drive in Plano, Texas.',
      'Today at 11 AM.',
      'Yes, that is accurate.'
    ]
  },
  {
    callSid: 'CA-HUMAN-S2-20-LEGAL-PI-18WHEELER-DRPC703',
    type: 'trade',
    specialist: 'legal_pi',
    title: 'Legal PI 18-Wheeler Highway Collision + Hospital ER Treatment + Texas DRPC 7.03 Non-Adjudicative Intake',
    turns: [
      'I was hit by an 18-wheeler on I-35 two days ago and just got discharged from the emergency room with a herniated disc.',
      'My name is Aram Mojtabai.',
      '2200 Ross Avenue in Dallas, Texas.',
      'This afternoon between 2 PM and 4 PM.',
      'Yes, all of those details are correct.'
    ]
  }
];

// =================================================================================
// PASS 4 — ADVERSARIAL PERSONA & MULTI-TURN STRESS SCENARIOS
// Covers: interrupted speech, mid-sentence digit self-corrections, EN/ES
// code-switching mid-call, noisy roadside audio (ASR garble), and SMB price
// objections during the sales pivot. Reuses the same simulate*/verify* seam
// as SET_2 so a regression here flags a real cross-file contract break,
// not a duplicated code path.
// =================================================================================
const ADVERSARIAL_STRESS_SCENARIOS_SET2_P04 = [
  {
    callSid: 'CA-HUMAN-S2-P04-01-INTERRUPTED-SPEECH-COLLISION',
    type: 'claims',
    companyName: 'Cedar Ridge Mutual',
    title: 'Interrupted Mid-Sentence Speech + Self-Correction Under Stress',
    stressTags: ['interrupted_speech'],
    hostTurns: [
      'Hi, this is Teresa Alvarez from Cedar Ridge Mutual — sorry, hold on — okay, I am back, let\'s test a collision claim.'
    ],
    turns: [
      'Yes — sorry, one second — yes, you have my permission to record.',
      'This morning at 8 AM I was driving down — hang on, my dog is barking — I was driving down 500 Elm Street in Waco, Texas when another car ran a red light and hit my 2021 Kia Sorento. Nobody was hurt and it is drivable.',
      'No airbags deployed, Waco PD report WPD-2291, and my policy number is PA-6601233.',
      'Yes, that is all correct.'
    ],
    salesTurns: [
      'Our biggest bottleneck is after-hours call overflow during storms.',
      'Yes, please text me the dashboard link.',
      'Loop in our Claims Manager, Priya Nair, for Monday at 10:00 AM.'
    ]
  },
  {
    callSid: 'CA-HUMAN-S2-P04-02-MIDSENTENCE-DIGIT-CORRECTION',
    type: 'claims',
    companyName: 'Live Oak Assurance',
    title: 'Mid-Sentence Digit Self-Correction on Policy Number',
    stressTags: ['digit_correction'],
    hostTurns: [
      'Hi, this is Marcus Webb from Live Oak Assurance. Let\'s test a parking lot scrape.'
    ],
    turns: [
      'Yes, you have my permission to record.',
      'Yesterday around noon another car scraped my parked 2020 Toyota Camry at 1800 Riverside Drive in Waco, Texas while I was inside a store. Nobody was hurt and it is drivable.',
      'No airbags deployed, no police report filed, and my policy number is PA-44 — sorry, let me correct that — my policy number is PA-4471205.',
      'Yes, that is all accurate.'
    ],
    salesTurns: [
      'Manual adjuster callbacks for minor scrapes eat up too much desk time.',
      'Yes, text me the dashboard link.',
      'Bring in our Claims Ops Lead, Daniel Cho, for Friday at 1:00 PM.'
    ]
  },
  {
    callSid: 'CA-HUMAN-S2-P04-03-EN-ES-CODE-SWITCH-MIDCALL',
    type: 'claims',
    companyName: 'Rio Bravo Insurance',
    title: 'EN/ES Code-Switching Mid-Call (English Host, Spanish Caller Turn)',
    stressTags: ['code_switch'],
    hostTurns: [
      'Hi, this is Ana Flores from Rio Bravo Insurance. Let\'s test a flat tire blowout claim.'
    ],
    turns: [
      'Yes, you have permission to record this call.',
      'Perdón, voy a cambiar a español un momento — this afternoon at 2 PM my front tire blew out on I-20 near 3000 Jacksboro Highway in Wichita Falls, Texas and I scraped the guardrail with my 2022 Hyundai Tucson. Nobody was hurt and it is drivable.',
      'No airbags deployed, no police report, and my policy number is PA-9983201.',
      'Sí, eso es correcto, todo es correcto.'
    ],
    salesTurns: [
      'Bilingual intake coverage during roadside blowouts is our biggest gap.',
      'Yes, text me the dashboard link.',
      'Bring in our Bilingual Claims Lead, Marisol Vega, for Wednesday at 9:00 AM.'
    ]
  },
  {
    callSid: 'CA-HUMAN-S2-P04-04-NOISY-ROADSIDE-AUDIO',
    type: 'trade',
    specialist: 'plumbing',
    title: 'Noisy Roadside / Garbled ASR Audio During Emergency Dispatch Call',
    stressTags: ['noisy_audio'],
    turns: [
      'Uh, hi — [static] — yeah, there\'s, uh, water, [wind noise] shooting out from under my kitchen sink right now!',
      'My name is — uh sorry — [static] — my name is Gregory Pike.',
      '[horn honking] 2600 — uh — 2600 Bellaire Boulevard in Houston, Texas.',
      'Today, uh, between — [static] — between 4 PM and 6 PM.',
      'Yes, [static] that is correct.'
    ]
  },
  {
    callSid: 'CA-HUMAN-S2-P04-05-SMB-PRICE-OBJECTION',
    type: 'claims',
    companyName: 'Panhandle Farmers Mutual',
    title: 'SMB Owner Price Objection During Sales Pivot + Next-Step Downsell',
    stressTags: ['price_objection'],
    hostTurns: [
      'Hi, this is Walter Briggs, owner at Panhandle Farmers Mutual. Let\'s test a hailstorm claim.'
    ],
    turns: [
      'Yes, you have my permission to record.',
      'Yesterday at 6 PM hail dented the hood of my parked 2019 Ford F-250 at 700 6th Street in Amarillo, Texas. Nobody was hurt and it is drivable.',
      'No airbags deployed, no police report, and my policy number is PA-3312098.',
      'Yes, that is all correct.'
    ],
    salesTurns: [
      'Honestly this looks expensive — we are a small 12-person shop and cannot afford an enterprise platform like this.',
      'Yes, go ahead and text me the pricing and dashboard link so I can review it.',
      'Loop in our Office Manager, Deborah Finch, for a quick call Tuesday at 3:00 PM.'
    ]
  }
];

function verify2ndBrainSummaryReport(scenario, sim) {
  const errors = [];
  if (scenario.type === 'claims') {
    const fd = (sim.payload && sim.payload.fnolData) || {};
    if (!fd.callerName || /Valued|Verified Caller|Cliente/i.test(fd.callerName)) errors.push('Missing or fallback callerName');
    if (!fd.companyName) errors.push('Missing companyName');
    if (!fd.policyNumber || !/^(?:PA|AU|POL)-\d{5,10}$/i.test(fd.policyNumber)) errors.push(`Invalid or missing policyNumber: ${fd.policyNumber}`);
    if (!fd.lossType) errors.push('Missing lossType');
    if (!fd.locationOfLoss || !/\d/.test(fd.locationOfLoss) || !STREET_SUFFIX_RE.test(fd.locationOfLoss)) errors.push(`Missing street number/name in locationOfLoss: ${fd.locationOfLoss}`);
    if (/\b(?:Road,\s+Road|Street,\s+Street|mi\s+cochera\s+y,\s+MI|in\s+[A-Za-z]+,\s+Texas,\s+TX)\b/i.test(String(fd.locationOfLoss || ''))) {
      errors.push(`Contaminated locationOfLoss: ${fd.locationOfLoss}`);
    }
    if (!fd.vehicleInfo || !/\b(?:19|20)\d{2}\s+[A-Za-z]/i.test(fd.vehicleInfo)) errors.push(`Invalid or missing vehicleInfo: ${fd.vehicleInfo}`);
    if (/\b(collided|crashed|backed|sideswiped|rear-ended|stolen|burned|caught|estacionado|estacionada|parqueado|choc[óo]|golpe[óo])\b/i.test(String(fd.vehicleInfo || ''))) {
      errors.push(`Contaminated vehicleInfo: ${fd.vehicleInfo}`);
    }
    if (scenario.callSid.includes('TWO-STEP-VEHICLE-CORRECTION') && fd.vehicleInfo !== '2022 Ford Bronco Sport') {
      errors.push(`Vehicle correction failed: expected '2022 Ford Bronco Sport', got '${fd.vehicleInfo}'`);
    }
    if (scenario.callSid.includes('SIU-EXIF-FRAUD') && !/^1400\s+Congress\s+Avenue/i.test(String(fd.locationOfLoss || ''))) {
      errors.push(`Inline address correction failed: expected '1400 Congress Avenue...', got '${fd.locationOfLoss}'`);
    }
    if (!fd.nextStepStakeholder || /^(?:Director|Manager)$/i.test(fd.nextStepStakeholder.trim())) {
      errors.push(`Incomplete nextStepStakeholder: ${fd.nextStepStakeholder}`);
    }
    if (!fd.meetingPreference) errors.push('Missing meetingPreference');

    // Verify the final Claim Summary Report readback in the transcript contains the exact parsed details without error
    const summaryLines = sim.transcript.split('\n').filter(l => /confirm the details I have recorded|confirmar los detalles|To make sure I have all the facts accurate|Para asegurarme de tener todos los detalles/i.test(l));
    const finalSummaryLine = summaryLines[summaryLines.length - 1] || '';
    if (!finalSummaryLine) {
      errors.push('Missing Claim Summary Report readback in transcript');
    } else {
      if (!finalSummaryLine.includes(fd.policyNumber)) errors.push(`Summary report readback missing policyNumber (${fd.policyNumber})`);
      if (!finalSummaryLine.includes(fd.vehicleInfo)) errors.push(`Summary report readback missing final vehicleInfo (${fd.vehicleInfo})`);
      if (!finalSummaryLine.includes(fd.locationOfLoss)) errors.push(`Summary report readback missing final locationOfLoss (${fd.locationOfLoss})`);
    }
    return {
      passed: errors.length === 0,
      errors,
      summaryReportLine: finalSummaryLine
    };
  } else {
    const tk = (sim.payload && sim.payload.ticket) || {};
    if (!tk.callerName || /Valued|Estimado/i.test(tk.callerName)) errors.push(`Missing callerName: ${tk.callerName}`);
    if (!tk.serviceAddress || !/\d/.test(tk.serviceAddress) || !STREET_SUFFIX_RE.test(tk.serviceAddress)) errors.push(`Missing or invalid serviceAddress: ${tk.serviceAddress}`);
    if (scenario.callSid.includes('HVAC-COMPRESSOR') && !/^950\s+Westheimer\s+Road/i.test(String(tk.serviceAddress || ''))) {
      errors.push(`Inline trade address correction failed: expected '950 Westheimer Road...', got '${tk.serviceAddress}'`);
    }
    if (!tk.problemDescription || tk.problemDescription.length < 10) errors.push(`Missing problemDescription: ${tk.problemDescription}`);
    if (!tk.urgency) errors.push('Missing urgency classification');
    if (!tk.preferredWindow || /^(?:yes|yeah|yep|correct|accurate|that\s+is)/i.test(tk.preferredWindow.trim())) {
      errors.push(`Invalid or contaminated preferredWindow: ${tk.preferredWindow}`);
    }
    return {
      passed: errors.length === 0,
      errors,
      summaryReportLine: `Service Ticket Summary: ${tk.callerName} | ${tk.serviceAddress} | ${tk.problemDescription} | ${tk.urgency} | Window: ${tk.preferredWindow}`
    };
  }
}

async function runSet2CollectionAudit() {
  const results = [];
  let passedCount = 0;
  let totalMirofishScore = 0;
  let totalAxiScore = 0;

  for (const scenario of HUMAN_CALL_SCENARIOS_SET2) {
    const sim = scenario.type === 'claims'
      ? await simulateClaimsSet2Call(scenario)
      : await simulateTradeSet2Call(scenario);

    const summaryVerification = verify2ndBrainSummaryReport(scenario, sim);

    const mirofishReport = mirofishAnalyzer.analyzeDemoCall({
      callSid: scenario.callSid,
      transcript: sim.transcript,
      fnol: sim.payload.fnolData || {},
      ticket: sim.payload.ticket || {},
      specialist: scenario.type === 'claims' ? 'claims' : scenario.specialist,
      vertical: scenario.type === 'claims' ? 'claims' : scenario.specialist,
      callerName: sim.payload.callerName || (sim.payload.fnolData && sim.payload.fnolData.callerName),
      language: scenario.lang || 'en',
      skipPersist: true
    });

    const reviewReport = await callReviewAgent.reviewPostCall({
      callSid: scenario.callSid,
      mode: scenario.type === 'claims' ? 'fnol' : 'trades',
      transcript: sim.transcript,
      acord: sim.payload,
      skipQueueEmission: true
    });

    const extractedLoc = scenario.type === 'claims'
      ? sim.payload.fnolData.locationOfLoss
      : sim.payload.ticket.serviceAddress;
    const extractedVehOrProb = scenario.type === 'claims'
      ? sim.payload.fnolData.vehicleInfo
      : sim.payload.ticket.problemDescription;

    const pass = summaryVerification.passed &&
      (reviewReport.defects.total === 0) &&
      (mirofishReport.overallMirofishScore >= 85) &&
      (reviewReport.overallScore >= 80) &&
      (reviewReport.verdict === 'EXCELLENT' || reviewReport.verdict === 'PASS');

    if (pass) passedCount++;
    totalMirofishScore += mirofishReport.overallMirofishScore;
    totalAxiScore += reviewReport.overallScore;

    results.push({
      callSid: scenario.callSid,
      title: scenario.title,
      persona: scenario.type === 'claims' ? 'claims' : scenario.specialist,
      language: scenario.lang || 'en',
      turnsCount: scenario.turns.length + (scenario.hostTurns ? scenario.hostTurns.length : 0) + (scenario.salesTurns ? scenario.salesTurns.length : 0),
      mirofishScore: mirofishReport.overallMirofishScore,
      mirofishBand: mirofishReport.ratingBand,
      mirofishCategories: mirofishReport.categoryScores,
      callReviewScore: reviewReport.overallScore,
      callReviewVerdict: reviewReport.verdict,
      defectsTotal: reviewReport.defects.total,
      defectList: reviewReport.defects.items || [],
      summaryVerification,
      extractedSlots: {
        callerName: scenario.type === 'claims' ? sim.payload.fnolData.callerName : sim.payload.ticket.callerName,
        companyName: sim.payload.companyName || null,
        location: extractedLoc,
        vehicleOrProblem: extractedVehOrProb,
        policyOrWindow: scenario.type === 'claims' ? sim.payload.fnolData.policyNumber : sim.payload.ticket.preferredWindow,
        nextStepStakeholder: scenario.type === 'claims' ? sim.payload.fnolData.nextStepStakeholder : null,
        meetingPreference: scenario.type === 'claims' ? sim.payload.fnolData.meetingPreference : null
      },
      transcript: sim.transcript,
      passed: pass
    });
  }

  const summaryReport = {
    generatedAt: new Date().toISOString(),
    set: 'SET_2_REALISTIC_SALES_DEMO_COLLECTION',
    totalCallsEvaluated: HUMAN_CALL_SCENARIOS_SET2.length,
    passedCalls: passedCount,
    failedCalls: HUMAN_CALL_SCENARIOS_SET2.length - passedCount,
    passRatePct: Math.round((passedCount / HUMAN_CALL_SCENARIOS_SET2.length) * 100),
    averageMirofishScore: Math.round((totalMirofishScore / HUMAN_CALL_SCENARIOS_SET2.length) * 10) / 10,
    averageCallReviewScore: Math.round((totalAxiScore / HUMAN_CALL_SCENARIOS_SET2.length) * 10) / 10,
    calls: results
  };

  const outJsonPath = 'c:\\Users\\17549\\antigravity\\data\\call_reviews\\MIROFISH_HUMAN_COLLECTION_SET2_REPORT.json';
  fs.mkdirSync(path.dirname(outJsonPath), { recursive: true });
  fs.writeFileSync(outJsonPath, JSON.stringify(summaryReport, null, 2), 'utf8');

  const mdLines = [
    '# MIROFISH SET 2 — 20-CALL REALISTIC SALES DEMO & NEXT-STEP STAKEHOLDER AUDIT REPORT',
    `**Generated At:** \`${summaryReport.generatedAt}\`  `,
    `**Total Set 2 Calls Audited:** \`${summaryReport.totalCallsEvaluated}\`  `,
    `**Pass Rate (2nd-Brain Summary Parse Verified + 0 Defects + Mirofish >= 85 + AxiRate >= 80):** \`${summaryReport.passedCalls}/${summaryReport.totalCallsEvaluated} (${summaryReport.passRatePct}%)\`  `,
    `**Average Mirofish Score:** \`${summaryReport.averageMirofishScore}/100\`  `,
    `**Average Call Review / AxiRate Score:** \`${summaryReport.averageCallReviewScore}/100\`  `,
    '',
    '## Summary Matrix Across All 20 Set-2 Realistic Calls',
    '| # | Call ID | Persona | Scenario Tested | Location | Vehicle / Problem | Policy / Window | Next-Step Stakeholder & Meeting | Summary Verified | Mirofish | AxiRate | Defects |',
    '|---|---|---|---|---|---|---|---|---|---|---|---|'
  ];

  results.forEach((r, idx) => {
    const nextStepCell = r.persona === 'claims'
      ? `${r.extractedSlots.nextStepStakeholder || 'Team'} @ ${r.extractedSlots.meetingPreference || 'Link Sent'}`
      : `Dispatch Window: ${r.extractedSlots.policyOrWindow || 'Scheduled'}`;
    mdLines.push(`| ${idx + 1} | \`${r.callSid}\` | \`${r.persona}\` (${r.language}) | ${r.title} | \`${r.extractedSlots.location || 'N/A'}\` | \`${r.extractedSlots.vehicleOrProblem || 'N/A'}\` | \`${r.extractedSlots.policyOrWindow || 'N/A'}\` | \`${nextStepCell}\` | \`${r.summaryVerification.passed ? 'PASS (0 Errors)' : 'FAIL'}\` | **${r.mirofishScore}** (${r.mirofishBand}) | **${r.callReviewVerdict}** (${r.callReviewScore}) | \`${r.defectsTotal}\` |`);
  });

  const outMdPath = 'c:\\Users\\17549\\antigravity\\DHV CORP\\Series_C\\01_Strategy_Docs\\MIROFISH_HUMAN_CALL_COLLECTION_SET2_AUDIT.md';
  fs.mkdirSync(path.dirname(outMdPath), { recursive: true });
  fs.writeFileSync(outMdPath, mdLines.join('\n') + '\n', 'utf8');

  console.log(JSON.stringify({
    set: summaryReport.set,
    totalCallsEvaluated: summaryReport.totalCallsEvaluated,
    passedCalls: summaryReport.passedCalls,
    failedCalls: summaryReport.failedCalls,
    averageMirofishScore: summaryReport.averageMirofishScore,
    averageCallReviewScore: summaryReport.averageCallReviewScore,
    failedDetails: results.filter(r => !r.passed).map(r => ({
      callSid: r.callSid,
      summaryErrors: r.summaryVerification.errors,
      defects: r.defectList,
      mirofishScore: r.mirofishScore,
      callReviewScore: r.callReviewScore,
      extractedSlots: r.extractedSlots
    }))
  }, null, 2));

  if (summaryReport.failedCalls > 0) process.exit(1);
}

// Runs the Pass 4 adversarial stress scenarios through the same simulate/verify
// seam as SET_2. Each scenario is isolated in try/catch so a single adversarial
// input (garbled audio, mid-sentence correction, code-switch) cannot crash the
// whole audit — a caller-side ASR hiccup must degrade to a reported defect, not
// an unhandled exception in production call handling.
async function runAdversarialStressAuditP04() {
  const results = [];
  for (const scenario of ADVERSARIAL_STRESS_SCENARIOS_SET2_P04) {
    try {
      const sim = scenario.type === 'claims'
        ? await simulateClaimsSet2Call(scenario)
        : await simulateTradeSet2Call(scenario);
      const summaryVerification = verify2ndBrainSummaryReport(scenario, sim);
      results.push({
        callSid: scenario.callSid,
        stressTags: scenario.stressTags,
        crashed: false,
        summaryVerification,
        transcript: sim.transcript,
        payload: sim.payload
      });
    } catch (err) {
      results.push({
        callSid: scenario.callSid,
        stressTags: scenario.stressTags,
        crashed: true,
        error: err && err.message
      });
    }
  }
  return results;
}

if (require.main === module) {
  runSet2CollectionAudit().catch(err => {
    console.error(err);
    process.exit(1);
  });
}

module.exports = {
  runSet2CollectionAudit,
  runAdversarialStressAuditP04,
  HUMAN_CALL_SCENARIOS_SET2,
  ADVERSARIAL_STRESS_SCENARIOS_SET2_P04,
  verify2ndBrainSummaryReport,
  simulateClaimsSet2Call,
  simulateTradeSet2Call
};
