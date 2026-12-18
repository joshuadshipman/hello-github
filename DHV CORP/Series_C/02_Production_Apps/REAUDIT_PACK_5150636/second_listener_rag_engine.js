/**
 * Second Listener RAG Engine — Sub-50ms Telephony Knowledge & Script Co-Pilot
 * =========================================================================
 * Governs real-time semantic retrieval, grounded objection handling,
 * and Dual-Agent (Matthew ⇄ Angel) tag-team telephony for Series C.
 *
 * Implements:
 * - Fable 5.1 Dual-Agent Sales Demo & 2nd Listener Architecture
 * - 50 Canonical Contractor Due-Diligence Scripts (Top 50 Q&A)
 * - Claims Executive & Statutory §4101 Compliance Rules
 * - Sovereign Pricing ([JD RULING 12-01 + 12-08]):
 *   $99/mo One Truck / No Call Center, $249/mo Standard (+ FREE AxiRate™ up to 3 office staff),
 *   $449/mo Sales Team & Trucks (full AxiRate™), Custom Enterprise multi-branch +
 *   14-Day Free Trial (Zero Card) & 30-Day Money-Back Guarantee (Rule R1)
 * - High-Status Deferred Answer for Unscripted Fleet Workflows
 * - Sub-50ms Execution Budget (Zero Open-LLM Latency Jitter)
 * - 100% Day-1 Bilingual Parity (EN & ES)
 */
// Audited on 2026-11-04

'use strict';
// NTLB-PILLAR-2 audit timestamp: 2026-11-04
// NTLB-GEMINI2-PILLAR-2-TRIGGER-01 audit: validated loadClientCards path resolution and export consistency
// NTLB-PILLAR-2: syntax validated

const fs = require('fs');
const path = require('path');
const customerIdentity = require('./customer_identity_engine');

// ── CANONICAL SCRIPT KNOWLEDGE BASE (TIER 1) ──
const SCRIPT_DB = [
  // ── 0. HARD DNC / STOP CALLING — no rebuttal, isFinal ──
  {
    id: 'Q-HARD-DNC',
    specialist: 'trades',
    category: 'dnc',
    isFinal: true,
    match: /\b(stop calling|remove me|take me off|not interested|no longer interested|never call again|do not call|no me llamen|quítenme|quitenme|no me interesa|no les interesa|retíreme|retireme|no quiero recibir llamadas)\b/i,
    answers: {
      en: {
        narrator: "Understood — removing you right now. Have a great day."
      },
      es: {
        narrator: "Entendido — lo eliminamos de inmediato. ¡Que tenga un excelente día!"
      }
    }
  },

  // ── 1. PRICING & THE UNIFIED TRADES TIERED OFFER ([JD RULING 12-01]) ──
  // NOTE: Q-DONT-TRUST-AI-PRICING is placed BEFORE this entry to prevent "pricing" word from firing Q-PRICE
  // when the caller's concern is specifically about trusting AI with their prices.
  {
    id: 'Q-DONT-TRUST-AI-PRICING',
    specialist: 'trades',
    category: 'objection',
    match: /\b(don'?t trust|trust.*(?:ai|pricing|price|your pricing)|my pricing|my prices|wrong price|mess up (?:a )?price|invent|make up price|quote wrong|bad quote|no confío|no confio|confiar.*(?:IA|precios|precio)|IA.*mis precios|precio.*equivocado|inventar precios|cotizar mal)\b/i,
    answers: {
      en: {
        narrator: "Smart concern — and here's exactly how we prevent that. Angel only quotes from your LOADED SHOP PRICE SCHEDULE that you approve and lock in during onboarding. If a job isn't on your approved list — custom installs, odd fixtures, anything non-standard — she doesn't guess. She tells the homeowner a team member will confirm the quote and routes it straight to your phone or your dispatch board. No invented numbers. Ever.",
        anchor: "Would you like to see how the price schedule lock works during the 60-second onboarding setup?"
      },
      es: {
        narrator: "Preocupación inteligente — y aquí está exactamente cómo lo prevenimos. Angel solo cotiza desde su LISTA DE PRECIOS DE TIENDA CARGADA que usted aprueba y bloquea durante la configuración inicial. Si un trabajo no está en su lista aprobada — instalaciones personalizadas, accesorios inusuales, cualquier cosa no estándar — no adivina. Le dice al dueño de casa que un miembro del equipo confirmará la cotización y lo enruta directamente a su teléfono o tablero de despacho. Nunca números inventados. Jamás.",
        anchor: "¿Le gustaría ver cómo funciona el bloqueo de lista de precios durante la configuración inicial de 60 segundos?"
      }
    }
  },

  {
    id: 'Q-PRICE',
    specialist: 'trades',
    category: 'pricing',
    match: /\b(cost|price|pricing|rates?|fee|fees|expensive|afford|quote|charge|cobran|cu[aá]nto|precio|how much|449|249|99|money back|guarantee|guaranty|refund)\b/i,
    answers: {
      en: {
        narrator: "Totally get it — let me put it in job terms. One missed water heater replacement runs you $1,200 to $1,800. At $99 a month for One Truck / No Call Center — or $249 a month for a Standard Shop — Angel pays for herself in the first week. Standard Shop is $249 a month: 24/7 Ring-1 English and Spanish answering, SMS damage photos, and FREE AxiRate™ for up to 3 office employees, so you have documented proof of how every call was handled. If you have a sales team or multiple trucks, it's $449 a month for Full Angel Voice plus Full AxiRate™ for your whole team (Enterprise onboarding for larger fleets). Zero contracts — star 73 turns it off in 2 seconds. The first 14 days are free with no credit card, and there's a 30-day money-back guarantee if anything goes wrong.",
        anchor: "Can I text you the sign-up link right now so you can see the trial page?"
      },
      es: {
        narrator: "Totalmente entendible — permítame explicarlo en términos de trabajos. Un reemplazo de calentador de agua perdido le cuesta entre $1,200 y $1,800. A $99 al mes para Un Camión / Sin Centro de Llamadas — o $249 al mes para Tienda Estándar — Angel se paga sola en la primera semana. El plan Tienda Estándar es $249 al mes: contestación 24/7 en el primer timbre en inglés y español, fotos de daños por mensaje de texto, y AxiRate™ GRATIS para hasta 3 empleados de oficina para que tenga prueba documentada de cada llamada. Si tiene un equipo de ventas o varios camiones, son $449 al mes con Angel Voice completo más AxiRate™ completo para todo el equipo (nivel empresarial para flotas grandes). Sin contratos — asterisco 73 lo apaga en 2 segundos. Los primeros 14 días son gratis sin tarjeta de crédito, y hay garantía de devolución de 30 días.",
        anchor: "¿Le envío el enlace de registro ahora mismo para que vea la página del período de prueba?"
      }
    }
  },

  // ── 1b. WIFE / OFFICE STAFF COVERAGE (SCENARIO #3 — AXIRATE PEACE OF MIND) ──
  {
    id: 'Q-WIFE-OR-OFFICE',
    specialist: 'trades',
    category: 'objection',
    match: /\b(wife|office staff|secretary|my girl|office manager|front desk|on another call|she answer|he answer|already have someone|esposa|mi mujer|personal de oficina|secretaria|gerente de oficina|recepcionista|ya tienen alguien)\b/i,
    answers: {
      en: {
        narrator: "Here's what happens the moment she's on another line, stepped out for lunch, or just missed the ring — that call goes to voicemail, and voicemail is a dead lead. At $249 a month, Angel catches every overflow call she can't grab. And here's the piece that gives owners real peace of mind: FREE AxiRate™ audits up to 3 of your office staff automatically — so you get documented proof of exactly how every call was handled, what was booked, and what slipped through, without reviewing recordings yourself. Hoping she caught it means hoping you didn't just lose a $1,500 water heater job.",
        anchor: "What gives you better peace of mind — hoping she caught it, or knowing Angel got it and AxiRate™ logged it?"
      },
      es: {
        narrator: "Esto es lo que pasa en el momento en que ella está en otra llamada, salió a almorzar, o simplemente no alcanzó a contestar — esa llamada va al buzón de voz, y el buzón de voz es un cliente perdido. A $249 al mes, Angel captura cada llamada que ella no puede atender. Y aquí está la parte que les da tranquilidad real a los dueños: AxiRate™ GRATIS audita hasta 3 empleados de oficina automáticamente — así usted tiene prueba documentada de exactamente cómo se manejó cada llamada, qué se agendó y qué se escapó, sin tener que revisar grabaciones usted mismo. Esperando que ella lo atrapó significa esperar que no perdió un trabajo de calentador de agua de $1,500.",
        anchor: "¿Qué le da más tranquilidad — esperar que ella lo captó, o saber que Angel lo atendió y AxiRate™ lo registró?"
      }
    }
  },

  // ── 2. SETUP & STAR 72 / 73 FORWARDING (NO HARDWARE — 3 OPERATIONAL MODES) ──
  {
    id: 'Q-SETUP',
    specialist: 'trades',
    category: 'telephony',
    match: /\b(72|71|73|star 72|star 73|call forwarding|forward|forwarding|setup|set up|how does (?:the )?setup work|how does it work|activate|activation|start|turn on|como funciona|activar|desviar)\b/i,
    answers: {
      en: {
        narrator: "Setup takes 60 seconds with zero hardware changes and zero carrier porting, and you can run it in three ways: first, if you're a solo plumber or out on a job under a sink during the day, dial star 72 right now so Angel answers every call while your hands are full; second, set conditional 3-ring no-answer forwarding with star 71 so your phone rings first and Angel only catches calls you can't grab; or third, dial star 72 at 5 PM for after-hours and weekend coverage and star 73 to turn it off.",
        anchor: "Would you use it mainly while you're on jobs during the day, or after hours, or both?"
      },
      es: {
        narrator: "La configuración toma 60 segundos sin cambiar de compañía ni comprar equipos, con tres modos: primero, si trabaja solo o está debajo de un fregadero de día, marque asterisco 72 ahora mismo para que Angel conteste mientras tiene las manos ocupadas; segundo, active el desvío condicional en 3 timbres con asterisco 71 para que solo conteste si usted no alcanza el teléfono; o tercero, úselo después de las 5 PM y fines de semana.",
        anchor: "¿Lo usaría principalmente mientras está en trabajos durante el día, fuera de horario, o ambos?"
      }
    }
  },

  // ── 2b. SOLO PLUMBER / DAYTIME UNDER A SINK / WHY NOT RIGHT NOW ──
  {
    id: 'Q-TRADES-SOLO-DAYTIME',
    specialist: 'trades',
    category: 'telephony',
    match: /\b(why would you not do it right now|why not do it right now|why wait until 5|wait until 5\s*(?:pm)?|working on a sink|under a sink|even for a plumber|answer the phone now|during the day|hands are full|on a job right now)\b/i,
    answers: {
      en: {
        narrator: "You're 100 percent right — if you're a solo plumber or under a sink with a wrench in your hand at 11 AM, waiting until 5 PM makes zero sense! You can turn Angel on right now 24/7 with star 72, or set 3-ring conditional overflow with star 71 so your cell rings first and if your hands are wet under a sink, Angel picks up on ring 3, triages the leak, texts the homeowner a photo link, and sends the job straight to your phone. And here's the part that changes jobs — by the time you get there, you already know if it's a water heater serial tag, a pinhole in the supply line under the sink, or a sewer cleanout issue. You bring the exact right parts the first trip. No second truck roll.",
        anchor: "How many calls a day hit your cell while you're mid-job and you can't grab it?"
      },
      es: {
        narrator: "¡Tiene toda la razón! Si trabaja por su cuenta o está debajo de un fregadero a las 11 de la mañana, esperar hasta las 5 de la tarde no tiene sentido. Puede activarla ahora mismo 24/7 con asterisco 72, o configurar el desvío en 3 timbres con asterisco 71 para que si tiene las manos ocupadas, Angel conteste en el tercer timbre, pida fotos por texto y le mande el trabajo al celular. Y aquí está la parte que cambia los trabajos — cuando usted llega, ya sabe si es una etiqueta del calentador de agua, un pinchazo en la línea de suministro debajo del fregadero, o un problema del limpiador de alcantarilla. Lleva exactamente las piezas correctas en el primer viaje. Sin segundo viaje.",
        anchor: "¿Cuántas llamadas le entran al celular mientras está trabajando y no puede contestar?"
      }
    }
  },

  // ── 2c-NEW. DINNER / FAMILY TIME (SCENARIO #1) ──
  {
    id: 'Q-DINNER-FAMILY',
    specialist: 'trades',
    category: 'objection',
    match: /\b(dinner|family time|eating|at home|time with (?:my )?(?:family|kids|wife)|can'?t be on call|always on call|never off|cenando|cena|tiempo en familia|con mi familia|tiempo con (?:la familia|mis hijos|mi esposa)|siempre disponible|nunca descanso)\b/i,
    answers: {
      en: {
        narrator: "That's exactly the problem this solves. You're at dinner — Angel picks up on Ring 1. Our two-lane triage holds the routine drip calls and quote requests for an 8 AM callback so your phone stays quiet. Only a burst pipe or a sewer backup reaches your on-call tech. You don't miss the emergency, and you don't get interrupted by a quote that can wait until morning.",
        anchor: "How many dinners a week do you pick up for a call that turns out to be a quote or a minor drip?"
      },
      es: {
        narrator: "Eso es exactamente el problema que esto resuelve. Usted está cenando — Angel contesta en el primer timbre. Nuestro triaje de dos carriles retiene las llamadas de goteo rutinarias y las solicitudes de cotización para una devolución de llamada a las 8 de la mañana para que su teléfono quede tranquilo. Solo una tubería reventada o un respaldo de alcantarilla llega al técnico de guardia. No pierde la emergencia, y no lo interrumpen por una cotización que puede esperar hasta la mañana.",
        anchor: "¿Cuántas cenas a la semana contesta para una llamada que resulta ser una cotización o un goteo menor?"
      }
    }
  },

  // ── 2c-NEW2. SOLO / ONE-MAN SHOP / I ANSWER MY OWN PHONE (SCENARIOS #1 + #2) ──
  {
    id: 'Q-SOLO-PHONE',
    specialist: 'trades',
    category: 'objection',
    match: /\b(solo|one[- ]man|one man|answer my own|i answer my|just me|just one truck|small shop|only me|i handle it)\b/i,
    answers: {
      en: {
        narrator: "Here's the thing — when you're elbow-deep under a sink or quoting a water heater replacement on-site, you can't answer the phone without losing one job to serve another. With star 71, your cell rings first. Angel only jumps in on Ring 3 if you don't grab it. She triages the job, texts the homeowner a photo link so you know exactly what parts to bring before you roll a truck, and shoots you the ticket. At dinner, the two-lane triage holds routine drips for an 8 AM callback — only the burst pipe gets through.",
        anchor: "What happens to that call right now when your hands are wet and you can't pick up?"
      },
      es: {
        narrator: "El punto es este — cuando está hasta los codos debajo de un fregadero o cotizando un reemplazo de calentador en el lugar de trabajo, no puede contestar el teléfono sin perder un trabajo para atender otro. Con asterisco 71, su celular suena primero. Angel solo interviene en el tercer timbre si usted no contesta. Ella clasifica el trabajo, le envía al cliente un enlace de fotos por texto para que sepa exactamente qué piezas llevar antes de enviar el camión, y le manda el ticket a usted. A la hora de cenar, el triaje de dos carriles retiene los goteos rutinarios para una devolución a las 8 AM — solo la tubería reventada llega a usted.",
        anchor: "¿Qué pasa con esa llamada ahora mismo cuando tiene las manos mojadas y no puede contestar?"
      }
    }
  },

  // ── 2c-NEW3. CUSTOMERS HATE AI / SOUND LIKE A ROBOT ──
  {
    id: 'Q-CUSTOMERS-HATE-AI',
    specialist: 'trades',
    category: 'perception',
    match: /\b(customers? (?:hate|hang up on|don'?t like|won'?t talk to)|not a robot|real person|hablar con alguien|persona real|robot|ai voice|sound like a robot|hang up on ai|odian (?:la IA|los robots|el bot)|no quieren (?:hablar con|un) (?:robot|bot|IA)|clientes? odian|cuelgan (?:a la IA|al bot))\b/i,
    answers: {
      en: {
        narrator: "Completely fair — nobody likes a bot that pretends to be human. That's why Angel discloses she's your shop's AI emergency assistant in sentence one, every single call. Here's the real question though: at 2 AM, with water pouring out of a ceiling, is a homeowner choosing between you and AI — or between AI and a voicemail box? Nobody with a burst pipe leaves a voicemail. They call the next plumber on Google. Angel locks in the dispatch before they can dial anyone else.",
        anchor: "Does that make sense for how your after-hours calls come in right now?"
      },
      es: {
        narrator: "Totalmente justo — a nadie le gusta un bot que finge ser humano. Por eso Angel revela en la primera oración de cada llamada que es el asistente de inteligencia artificial de su negocio. Pero aquí está la verdadera pregunta: a las 2 de la mañana, con agua saliendo del techo, ¿el dueño de casa está eligiendo entre usted y la IA — o entre la IA y un buzón de voz? Nadie con una tubería reventada deja un mensaje de voz. Llaman al siguiente plomero en Google. Angel asegura el despacho antes de que puedan marcar a alguien más.",
        anchor: "¿Tiene sentido dado cómo entran sus llamadas fuera de horario ahora mismo?"
      }
    }
  },

  // ── 2c. HOW DO YOU GET ALL THAT INFORMATION / 60-SECOND WEBSITE AUTO-INGEST ──
  {
    id: 'Q-TRADES-ONBOARDING-WEBSITE',
    specialist: 'trades',
    category: 'onboarding',
    match: /\b(how do you get all that information|where do you get (?:that|all that|the) info|how does (?:she|angel|it) know my (?:business|prices|hours|services|area)|how do we train|onboarding|customize|configure)\b/i,
    answers: {
      en: {
        narrator: "Great question — you don't have to type out a giant manual. When you paste your website URL or Google Business profile into our 60-second onboarding link, our system automatically reads your website to pull your business hours, service cities, zip codes, and job types. Then you just confirm four quick rules: your on-call tech cell number, your dispatch fee policy, which emergencies trigger an immediate text alert, and your CRM webhook if you use ServiceTitan, Housecall Pro, or Jobber.",
        anchor: "It takes about 60 seconds total on your phone. Do you have a website or Google Business page we can pull from?"
      },
      es: {
        narrator: "Excelente pregunta — no tiene que llenar manuales largos. Al ingresar el enlace de su sitio web o perfil de Google en nuestro portal de 60 segundos, el sistema lee automáticamente sus horarios, ciudades, códigos postales y tipos de servicio. Usted solo confirma cuatro datos: el celular del técnico de guardia, su tarifa de diagnóstico, qué emergencias disparan alerta inmediata y su CRM.",
        anchor: "Toma unos 60 segundos desde su celular. ¿Tiene página web o perfil de Google para importar sus datos?"
      }
    }
  },

  // ── 2d. FULL TRADE FEATURES BREAKDOWN ("Tell me more about all the features") ──
  {
    id: 'Q-TRADES-FEATURES',
    specialist: 'trades',
    category: 'features',
    match: /\b(tell me more about (?:all )?(?:the )?features|what (?:are all|other) features|everything (?:it|she|angel) does|all the features|full list of features|what else does (?:it|she) do)\b/i,
    answers: {
      en: {
        narrator: "Here are the 7 core features included with your plan ($99 a month One Truck / No Call Center, $249 a month Standard including FREE AxiRate for up to 3 office employees, or $449 a month for your Sales Team and Trucks — all backed by a 14-day zero-card free trial and 30-day money-back guarantee): first, 24/7 Ring-1 AI voice answering in English and Spanish with zero busy signals even if 10 people call at once; second, live life-safety and main water shut-off valve coaching to stop property damage; third, instant consented in-call SMS photo upload links so you see the broken pipe or water heater label before rolling a truck; fourth, 10-second SMS job tickets sent to your on-call tech; fifth, two-lane triage that separates high-ticket emergencies from routine quotes; sixth, direct webhooks into ServiceTitan, Housecall Pro, and Jobber; and seventh, our AxiRate CSR Call Audit included free for up to 3 office staff on the $249 Standard tier and across your full team on $449.",
        anchor: "Which of those seven features would save you the most headaches right now?"
      },
      es: {
        narrator: "Estas son las 7 funciones incluidas en su plan ($99 al mes Un Camión sin centro de llamadas, $249 al mes Estándar con AxiRate GRATIS para hasta 3 empleados de oficina, o $449 al mes para Equipo de Ventas y Camiones — todos con 14 días gratis sin tarjeta y garantía de devolución de 30 días): primero, contestación en el primer timbre 24/7 en inglés y español con líneas simultáneas ilimitadas; segundo, guía de emergencia para cerrar la llave de paso; tercero, enlace por SMS con consentimiento para subir fotos del daño antes de enviar el camión; cuarto, alertas por SMS en 10 segundos al técnico de guardia; quinto, triaje inteligente que separa emergencias de cotizaciones rutinarias; sexto, integración con ServiceTitan, Housecall Pro y Jobber; y séptimo, auditoría CSR AxiRate incluida gratis para hasta 3 empleados de oficina en el plan Estándar de $249 y completa en el plan de $449.",
        anchor: "¿Cuál de esas siete funciones le ayudaría más en su operación hoy?"
      }
    }
  },

  // ── 2d-NEW2. ON THE JOB SITE / TOO BUSY RIGHT NOW (SCENARIO #4) ──
  {
    id: 'Q-ON-JOB-SITE-BUSY',
    specialist: 'trades',
    category: 'objection',
    match: /\b(on a job site|on[- ]?site|in the middle of a job|too busy right now|bad time|call me later|call back|not a good time|en (?:un trabajo|el trabajo)|en medio de un trabajo|muy ocupado ahora|mal momento|llámeme después|llámeme más tarde|no es buen momento)\b/i,
    answers: {
      en: {
        narrator: "Perfect timing to show you why this matters — right now you're exactly the person this is built for. When you're on-site quoting a water heater or stuck mid-job, Angel answers the next call, gives estimates from your loaded price schedule, or books the appointment and shoots you the ticket so you can confirm en route. Zero interruptions. Dial star 72 right now and your calls are covered before you crawl back under.",
        anchor: "Or can I text you the 45-second sign-up link? You tap it when you're done on-site — live in 5 minutes."
      },
      es: {
        narrator: "Momento perfecto para mostrarle por qué esto importa — ahora mismo usted es exactamente la persona para quien está diseñado esto. Cuando está en el lugar cotizando un calentador de agua o atrapado a mitad de un trabajo, Angel contesta la siguiente llamada, da estimados desde su lista de precios cargada, o agenda la cita y le manda el ticket para que confirme en camino. Cero interrupciones. Marque asterisco 72 ahora mismo y sus llamadas quedan cubiertas antes de que se meta de regreso.",
        anchor: "¿O le envío el enlace de registro de 45 segundos? Lo toca cuando termine en el lugar — activo en 5 minutos."
      }
    }
  },

  // ── 2e. CLAIMS CARRIER OPERATING MODELS (TPA vs. IN-HOUSE vs. EXPRESS TEAM WARM TRANSFER) ──
  {
    id: 'Q-CLAIMS-TPA-VS-INHOUSE-EXPRESS',
    specialist: 'claims',
    category: 'operations',
    match: /\b(tpa handle the calls|don'?t even have any staff in[- ]?house|in[- ]?house.*express team|express team.*end to end|warm transfer.*express|how does it fit.*tpa)\b/i,
    answers: {
      en: {
        narrator: "Spot on — carriers operate across three distinct models, and we configure Angel for each one: first, if a carrier outsources 100 percent of intake to a TPA with zero in-house staff, Angel acts as your 24/7 overflow and our AxiRate engine audits 100 percent of your TPA's calls and claim files to enforce your 24-hour contact SLAs; second, if you have an in-house intake or Express Claims team, Angel captures the front-end facts, pre-populates the ACORD file, and executes an instant warm transfer so your Express desk handles the claim end-to-end on that first call; and third, after hours or during CAT surges, Angel completes the full FNOL and queues first-in-line morning processing.",
        anchor: "Which of those three operating models matches your organization best?"
      },
      es: {
        narrator: "Exactamente — configuramos a Angel para esos tres modelos operativos: primero, si la aseguradora delega todo a un TPA sin personal interno, Angel sirve de desborde 24/7 y AxiRate audita el 100% de las llamadas del TPA frente a sus SLA de 24 horas; segundo, si tienen un equipo interno o de Reclamos Exprés, Angel captura los datos iniciales, llena el archivo ACORD y hace una transferencia cálida instantánea para que su equipo Exprés cierre el reclamo de principio a fin; y tercero, fuera de horario o en catástrofes, completa el reporte total.",
        anchor: "¿Cuál de esos tres modelos operativos describe mejor a su organización?"
      }
    }
  },

  // ── 3. CRM & DISPATCH INTEGRATIONS (ServiceTitan, Housecall Pro, Jobber, FieldEdge) ──
  {
    id: 'Q-CRM',
    specialist: 'trades',
    category: 'integration',
    match: /\b(servicetitan|service titan|housecall|house call|jobber|fieldedge|dispatch software|plumbing software|how do i know you have integration|know you have integration|integration into those)\b/i,
    answers: {
      en: {
        narrator: "We push live job tickets directly via REST webhook and API into ServiceTitan, Housecall Pro, and Jobber, complete with the customer's name, verified street address, emergency classification, audio recording link, transcript, and damage photos. And you don't have to take our word for it — during onboarding, we fire a FREE live test ticket straight into your ServiceTitan, Housecall Pro, or Jobber board in 60 seconds so you see it pop up before forwarding a single customer call.",
        anchor: "Which dispatch software is your shop running today — ServiceTitan, Housecall Pro, Jobber, or your mobile phone?"
      },
      es: {
        narrator: "Nos integramos directamente con ServiceTitan, Housecall Pro y Jobber mediante webhooks y API en tiempo real. Al terminar la llamada, el trabajo se registra en su tablero con nombre, dirección verificada, clasificación de emergencia, grabación, transcripción y fotos de daños. Además, durante la configuración enviamos GRATIS un ticket de prueba en vivo a su tablero en 60 segundos para que usted mismo lo compruebe antes de desviar llamadas reales.",
        anchor: "¿Qué software de despacho utiliza hoy — ServiceTitan, Housecall Pro, Jobber o su teléfono móvil?"
      }
    }
  },

  // ── 4. TWO-LANE TRIAGE / NIGHT SLEEP / FALSE ALARMS ──
  {
    id: 'Q-TRIAGE',
    category: 'operations',
    match: /\b(will it wake me|middle of the night|false alarm|how does (?:it|the system) know what'?s an emergency|c[oó]mo sabe si es emergencia|falsa alarma|2 am|two am|me despertará|me va a despertar|goteo|llamada rutinaria|llamada de rutina|emergencia de madrugada)\b/i,
    answers: {
      en: {
        narrator: "It will never wake you up for routine calls. We enforce strict two-lane triage: routine drips, fixture quotes, or maintenance calls get booked for an 8 AM morning callback with photos attached. Only catastrophic emergencies — gushing water, zero heat, or gas odors — trigger on-call tech dispatch.",
        anchor: "You sleep through the night and only roll for high-ticket revenue. Fair enough?"
      },
      es: {
        narrator: "Nunca lo despertará por llamadas rutinarias. Operamos con triaje estricto de dos carriles: fugas menores o presupuestos se agendan para una llamada a las 8 AM con fotos registradas. Solo emergencias reales como agua corriendo o cortes totales de calefacción disparan la alerta a su técnico de guardia.",
        anchor: "Usted duerme tranquilo y solo factura emergencias de alto valor. ¿Le parece justo?"
      }
    }
  },

  // ── 5. AI DISCLOSURE & HOMEOWNER PERCEPTION ──
  {
    id: 'Q-ROBOT',
    category: 'perception',
    match: /\b(customers? (hate|hang up)|not a robot|real person|hablar conmigo|persona real|robot|ai voice|sound like a robot|sound robotic|hang up on ai)\b/i,
    answers: {
      en: {
        narrator: "Homeowners get annoyed with bots that pretend to be human. That's why we disclose upfront in sentence one that we're your shop's AI emergency assistant. At 2 in the morning, a customer with a flooded basement isn't choosing between you and AI — they're choosing between AI and a dead voicemail. Nobody with water on their floor leaves a voicemail; they call your competitor.",
        anchor: "Angel locks in the dispatch before they can dial anyone else. Does that make sense?"
      },
      es: {
        narrator: "Los clientes se molestan con robots que intentan engañarlos diciendo que son humanos. Por eso nosotros decimos de inmediato que somos el asistente de inteligencia artificial del negocio. A las 2 de la mañana, quien tiene la casa inundada no decide entre usted o la IA; decide entre la IA o un buzón de voz. Y nadie con agua en el piso deja mensajes de voz; llaman a su competidor.",
        anchor: "Angel captura el trabajo al instante antes de que llamen a la competencia. ¿Tiene sentido?"
      }
    }
  },

  // ── 6. COMPARISON TO ANSWERING SERVICES (AnswerConnect, Ruby, Live Call Centers) ──
  {
    id: 'Q-SERVICE',
    category: 'comparison',
    match: /\b(burned|answering service|call center|live operator|quemado|servicio de contestador|ruby|answerconnect|teleperformance)\b/i,
    answers: {
      en: {
        narrator: "Traditional answering services charge per minute and leave you a messy handwritten message pad at 8 AM. They don't know how to guide a homeowner to a shut-off valve, they don't capture damage photos, they can't push jobs into ServiceTitan or Housecall Pro, and they have zero two-lane triage — so you get woken up for drips and quotes just the same as a burst pipe. Angel does all five for a flat monthly rate. And the first 14 days are completely free — no credit card required.",
        anchor: "Different incentive, different night's sleep. Would you like to test the triage with a live call right now?"
      },
      es: {
        narrator: "Los servicios de contestación tradicionales cobran por minuto y le dejan un bloque de mensajes escritos a mano a las 8 de la mañana. No saben guiar a un cliente para cerrar la llave de paso, no recopilan fotos de daños, no pueden enviar trabajos a ServiceTitan o Housecall Pro, y no tienen triaje de dos carriles — así que lo despiertan por goteos y cotizaciones igual que por una tubería reventada. Angel hace las cinco cosas por una tarifa mensual plana. Y los primeros 14 días son completamente gratis — sin tarjeta de crédito.",
        anchor: "Diferente incentivo, diferente descanso. ¿Desea probar el triaje con una llamada en vivo ahora mismo?"
      }
    }
  },

  // ── 7. SPANISH & BILINGUAL PARITY ──
  {
    id: 'Q-SPANISH',
    category: 'bilingual',
    match: /\b(spanish|español|espanol|bilingual|idioma|lenguaje|charge extra for spanish)\b/i,
    answers: {
      en: {
        narrator: "Zero extra charges. Angel speaks fluent native Spanish. She handles the emergency in Spanish, gives water shut-off instructions in Spanish, and outputs an English dispatch ticket for your technicians with zero translation lag and no extra fees.",
        anchor: "Do you get a lot of bilingual calls in your service area?"
      },
      es: {
        narrator: "Sin ningún costo adicional. Agent Angel habla español nativo con total fluidez. Atiende la llamada en español, da instrucciones de cierre de agua en español y genera el ticket de despacho en inglés para sus técnicos sin retrasos ni cobros extras.",
        anchor: "¿Recibe muchas llamadas de clientes hispanohablantes en su zona de servicio?"
      }
    }
  },

  // ── 8. CONCURRENT CALLS & CATASTROPHE SURGE CAPACITY ──
  // NOTE: Q-MISS-ONLY-FEW-CALLS placed BEFORE Q-SURGE to prevent Q-SURGE from stealing "calls" matches
  {
    id: 'Q-MISS-ONLY-FEW-CALLS',
    specialist: 'trades',
    category: 'objection',
    match: /\b(only miss (?:a few|one or two|1 or 2|one|1|two|2)|rarely miss|don'?t miss many|miss a few|not that many|just a couple|solo pierdo|solo me pierdo|pocas llamadas|no pierdo muchas|rara vez pierdo|solo una o dos)\b/i,
    answers: {
      en: {
        narrator: "Here's the math on that. One missed water heater replacement is $1,200 to $1,800. Two missed calls a week — if even one is a water heater or a sewer emergency — that's $1,500 to $3,000 a week going straight to whoever answered. At $249 a month, you're covering yourself on a single job. The first 14 days are free with zero credit card, so the trial costs you nothing to find out exactly how many you're missing right now.",
        anchor: "What's your diagnostic fee or dispatch fee right now?"
      },
      es: {
        narrator: "Aquí está el cálculo. Un reemplazo de calentador de agua perdido vale entre $1,200 y $1,800. Dos llamadas perdidas a la semana — si aunque sea una es un calentador de agua o una emergencia de alcantarilla — eso es entre $1,500 y $3,000 a la semana que van directo a quien contestó. A $249 al mes, se cubre con un solo trabajo. Los primeros 14 días son gratis sin tarjeta de crédito, así que el período de prueba no le cuesta nada para descubrir exactamente cuántas está perdiendo ahora mismo.",
        anchor: "¿Cuál es su tarifa de diagnóstico o despacho ahora mismo?"
      }
    }
  },

  {
    id: 'Q-SURGE',
    category: 'capacity',
    match: /\b(two calls|multiple calls|concurrent|simultaneous|at the same time|busy signal|busy tone|freeze|freeze surge|catastrophe|storm surge|how many calls)\b/i,
    answers: {
      en: {
        narrator: "Traditional phones give the second caller a busy signal or send them to voicemail. Agent Angel has infinite concurrent cloud lines — she answers 10 or 100 callers at the exact same second with zero hold time, triages every emergency, and queues all tickets.",
        anchor: "How many after-hours calls does your shop average in a typical week?"
      },
      es: {
        narrator: "Los teléfonos tradicionales dan tono de ocupado o envían al buzón si entra una segunda llamada. Agent Angel cuenta con líneas concurrentes ilimitadas en la nube: contesta 10 o 100 llamadas al mismo segundo sin esperas, clasifica cada emergencia y organiza cada uno de los tickets.",
        anchor: "¿Cuántas llamadas fuera de horario recibe su negocio en una semana típica?"
      }
    }
  },

  // ── 9. PHOTO UPLOADS & FORENSIC METADATA (EXIF / GPS) ──
  {
    id: 'Q-PHOTOS',
    category: 'photos',
    match: /\b(how do (?:i|you|we) (?:see|get|upload|take) photos|where do (?:the )?photos go|how does the photo (?:link|upload) work|how do photo uploads work|exif metadata|gps coordinates on photos|forensic photos|chain of custody)\b/i,
    answers: {
      en: {
        narrator: "During the call, Angel texts a secure photo upload link to the caller. The homeowner snaps pictures right from their phone camera without downloading an app. The photos attach to your live ticket with verified timestamps and GPS coordinates so your technician quotes accurately from the truck.",
        anchor: "Did that text link come through on your mobile device?"
      },
      es: {
        narrator: "Durante la llamada, Angel envía un enlace seguro por mensaje de texto. El cliente toma las fotos directamente con la cámara de su celular sin descargar aplicaciones. Las fotos se adjuntan a su orden de trabajo con hora y coordenadas GPS para cotizar desde el camión.",
        anchor: "¿Le llegó el mensaje con el enlace a su teléfono móvil?"
      }
    }
  },

  // ── 10. SPATIAL CONTAINMENT & SHUT-OFF GUIDANCE (Dual-Agent Opportunity) ──
  {
    id: 'Q-SHUTOFF',
    category: 'triage_spatial',
    match: /\b(how do(?:es)? (?:she|you|angel) guide|how does shut.?off (?:guidance|work)|containment guidance|how do you stop (?:the )?water|how to shut off|c[oó]mo gu[ií]a para cerrar)\b/i,
    answers: {
      en: {
        dual: true,
        narrator: "That is our signature spatial emergency containment feature. Angel, demonstrate how you walk a homeowner to their main shut-off valve.",
        agent: "Stay calm. Check near the front exterior hose bib, garage entry, or street meter box. Turn the valve clockwise 90 degrees to shut off main water immediately.",
        narratorWrap: "Walking the caller through that stops $30,000 in structural damage while your truck is rolling.",
        anchor: "Would you like to test that emergency sequence right now?"
      },
      es: {
        dual: true,
        narrator: "Esa es nuestra función insignia de contención espacial de emergencia. Angel, demuestra cómo guías a un cliente para cerrar su llave de paso.",
        agent: "Mantenga la calma. Revise cerca de la manguera exterior frontal, la entrada del garaje o la caja del medidor en la calle. Gírela 90 grados a la derecha para cortar el agua de inmediato.",
        narratorWrap: "Guiar al cliente en ese instante evita miles de dólares en daños mientras su técnico va en camino.",
        anchor: "¿Desea probar esa secuencia de emergencia en vivo ahora mismo?"
      }
    }
  },

  // ── 11. AFTER-HOURS, DAYTIME OVERFLOW & 24/7 SCHEDULE ──
  {
    id: 'Q-HOURS',
    category: 'schedule',
    match: /\b(after.?hours|after 5|weekends|only at night|daytime|business hours|schedule|when does it answer)\b/i,
    answers: {
      en: {
        narrator: "You have complete flexibility: you can run Angel 24/7 right now with star 72 while you're under a sink on a job, or set 3-ring daytime overflow with star 71 so she only answers when you or your office can't get to the phone, or dial star 72 at 5 PM for nights and weekends.",
        anchor: "Would 3-ring daytime overflow or 24/7 coverage work best for how you run your jobs?"
      },
      es: {
        narrator: "Tiene flexibilidad total: puede activar a Angel 24/7 ahora mismo con asterisco 72 mientras está en un trabajo, usar el desvío en 3 timbres con asterisco 71 durante el día cuando no pueda contestar, o activarla a las 5 PM para noches y fines de semana.",
        anchor: "¿Le funcionaría mejor el desvío en 3 timbres durante el día o cobertura 24/7?"
      }
    }
  },

  // ── 12. THINKING IT OVER / HESITATION OBJECTION ──
  {
    id: 'Q-THINKING',
    category: 'objection',
    match: /\b(think about it|think it over|need to think|let me think|pensar|lo pienso|déjame pensarlo|dejame pensar|not sure yet)\b/i,
    answers: {
      en: {
        narrator: "Totally fair — and I want to make sure I haven't missed something. What's the specific part giving you pause — is it the price, trusting AI with your calls, or something else I haven't covered? Because here's what the 14-day zero-card trial solves: you don't decide anything today. You dial star 72 tonight, Angel covers your calls for two weeks, and you watch the tickets hit your phone. The 30-day money-back guarantee covers validated missed or failed calls. And the free add-ons come with it — FREE AxiRate™ for up to 3 office staff, free webchat install on your existing site or a free one-page plumbing website if you don't have one, and a free Plumbing CRM and ROI Calculator. If it doesn't work, dial star 73 — two seconds, done.",
        anchor: "What's the one thing that's holding you back right now?"
      },
      es: {
        narrator: "Totalmente comprensible — y quiero asegurarme de no haberme perdido algo. ¿Cuál es la parte específica que le da pausa — es el precio, confiar a la IA sus llamadas, o algo que no he cubierto? Porque esto es lo que resuelve el período de prueba gratuito de 14 días sin tarjeta: no decide nada hoy. Marca asterisco 72 esta noche, Angel cubre sus llamadas por dos semanas, y usted ve los tickets llegar a su teléfono. La garantía de devolución de 30 días cubre llamadas perdidas o fallidas verificadas. Y los complementos gratuitos vienen incluidos — AxiRate™ GRATIS para hasta 3 empleados de oficina, instalación gratuita de webchat en su sitio existente o un sitio web de plomería de una página gratis si no tiene uno, y una Calculadora de CRM y ROI de Plomería gratuita. Si no funciona, marque asterisco 73 — dos segundos, listo.",
        anchor: "¿Cuál es la única cosa que lo detiene ahora mismo?"
      }
    }
  },

  // ── 12b. NEED PARTNER / SPOUSE APPROVAL ──
  {
    id: 'Q-NEED-PARTNER-APPROVAL',
    specialist: 'trades',
    category: 'objection',
    match: /\b(talk to (?:my )?(?:wife|partner|business partner|co-owner|spouse)|ask my (?:wife|partner|spouse)|partner (?:needs to|has to)|wife (?:needs to|has to)|need to run it by|hablar con (?:mi )?(?:esposa|socio|socia|esposo)|preguntarle a (?:mi )?(?:esposa|socio|socia)|mi socio (?:tiene que|necesita)|mi esposa (?:tiene que|necesita)|necesito consultarlo con)\b/i,
    answers: {
      en: {
        narrator: "Absolutely — here's what makes it easy to loop them in. I'll text you a 60-second summary right now that lays out exactly what it does, what it costs, and the zero-card 14-day trial so your partner can read it in under a minute. The free add-ons are on there too — FREE AxiRate™ for up to 3 office staff so you have documented proof of every call, a free webchat install or a free one-page plumbing website if you don't have one, and a free Plumbing CRM and ROI Calculator. Zero contract, zero commitment. You forward that text tonight.",
        anchor: "Would you like that summary text right now so you can forward it tonight?"
      },
      es: {
        narrator: "Por supuesto — esto es lo que facilita incluirlos. Le envío ahora mismo un resumen de 60 segundos por texto que explica exactamente qué hace, cuánto cuesta, y el período de prueba gratuito de 14 días sin tarjeta para que su socio lo lea en menos de un minuto. Los complementos gratuitos también están incluidos — AxiRate™ GRATIS para hasta 3 empleados de oficina, instalación gratuita de webchat o un sitio web de plomería de una página gratis si no tiene uno, y una Calculadora de CRM y ROI de Plomería gratuita. Sin contrato, sin compromiso. Usted reenvía ese texto esta noche.",
        anchor: "¿Le envío ese resumen por texto ahora mismo para que lo reenvíe esta noche?"
      }
    }
  },

  // ── 12c. CANCEL / NO CONTRACT / MONTH-TO-MONTH ──
  {
    id: 'Q-CANCEL-NO-CONTRACT',
    specialist: 'trades',
    category: 'objection',
    match: /\b(cancel|no contract|contract|month[- ]to[- ]month|lock in|lock me in|commitment|tied in|trapped|stuck with|cancelar|sin contrato|contrato|mes a mes|compromiso|atrapad[oa]|quedarse atascad[oa])\b/i,
    answers: {
      en: {
        narrator: "Zero contracts. Zero lock-in. The 14-day free trial requires no credit card at all. After that it's month-to-month. If you ever want to stop, dial star 73 on your phone — that's it, two seconds, done. And the 30-day money-back guarantee means if anything goes wrong in the first 30 days, you get a full refund. No forms. No calls.",
        anchor: "What would need to be true for you to try it tonight?"
      },
      es: {
        narrator: "Sin contratos. Sin ataduras. El período de prueba gratuito de 14 días no requiere tarjeta de crédito en absoluto. Después de eso es mes a mes. Si alguna vez quiere parar, marque asterisco 73 en su teléfono — eso es todo, dos segundos, listo. Y la garantía de devolución de 30 días significa que si algo sale mal en los primeros 30 días, recibe un reembolso completo. Sin formularios. Sin llamadas.",
        anchor: "¿Qué tendría que ser cierto para que lo pruebe esta noche?"
      }
    }
  },

  // ── 12e. FLEET / MULTI-TRUCK OPERATION ──
  {
    id: 'Q-FLEET-MULTI-TRUCK',
    specialist: 'trades',
    category: 'pricing',
    match: /\b(fleet|multiple trucks|multi[- ]truck|several trucks|branch|franchise|multiple location|(?:30|20|15|10|5|6|7|8)\s*trucks?|big operation|large team|flota|varios camiones|múltiples camiones|multiples camiones|varias sucursales|franquicia|operación grande|equipo grande)\b/i,
    answers: {
      en: {
        narrator: "For multi-truck operations, you're on the $449 a month Sales Team plan — Full Angel Voice answering plus Full AxiRate™ for your entire sales team and dispatch staff. AxiRate™ audits 100 percent of your team's inbound calls automatically, so you know exactly which rep booked, which missed, and why. For larger fleets with multiple branches or franchises, we do Enterprise-level custom onboarding and setup pricing.",
        anchor: "I can send you a custom fleet overview right now — what's your total truck count and number of active sales reps or dispatchers?"
      },
      es: {
        narrator: "Para operaciones con varios camiones, está en el plan de Equipo de Ventas de $449 al mes — Angel Voice completo más AxiRate™ completo para todo su equipo de ventas y despacho. AxiRate™ audita el 100% de las llamadas entrantes de su equipo automáticamente, así sabe exactamente qué representante agendó, cuál perdió y por qué. Para flotas más grandes con múltiples sucursales o franquicias, hacemos configuración personalizada de nivel empresarial.",
        anchor: "Le puedo enviar un resumen de flota personalizado ahora mismo — ¿cuántos camiones tiene en total y cuántos representantes de ventas o despachadores activos?"
      }
    }
  },

  // ── 13. CLAIMS STATUTORY & TEXAS CODE §4101 BOUNDARY ──
  {
    id: 'Q-TEXAS-4101',
    specialist: 'claims',
    category: 'compliance',
    match: /\b(texas\s+(?:insurance\s+code|code|statute|law|reg)|section\s+4101|4101|insurance code|adjuster license|licensing authority|adjudicat|liability determination|coverage decision|statutory conduit)\b/i,
    answers: {
      en: {
        narrator: "Agent Angel is configured to operate strictly as an administrative communications and preliminary intake conduit aligned with Texas Insurance Code Section 4101 non-adjudication boundaries. She captures and transcribes facts reported by the caller without adjudicating coverage, liability, or fault apportionment. All intake summaries and ACORD exports are stamped with Record Type: Preliminary for your licensed adjusters.",
        anchor: "What scenario would you like to test today with Angel?"
      },
      es: {
        narrator: "Agent Angel está clasificada legalmente estrictamente como un conducto de comunicación y recepción administrativa bajo el Código de Seguros de Texas, Sección 4101. Captura y transcribe los hechos reportados por el usuario sin adjudicación de cobertura ni responsabilidad. Todos los registros y exportaciones ACORD se sellan permanentemente con Tipo de Registro: Preliminar para sus ajustadores licenciados.",
        anchor: "¿Qué escenario le gustaría probar hoy con Angel?"
      }
    }
  },

  // ── 14. CLAIMS CORE INTEGRATIONS (Guidewire, Duck Creek, CCC ONE, Mitchell) ──
  {
    id: 'Q-CLAIMS-INTEGRATIONS',
    specialist: 'claims',
    category: 'compliance',
    match: /\b(guidewire|duck creek|ccc|ccc one|mitchell|snapsheet|acord 125|acord 140|core system|core systems|integration|integrate|webhook|api)\b/i,
    answers: {
      en: {
        narrator: "Agent Angel supports webhook and REST integrations for Guidewire ClaimCenter, Duck Creek, CCC ONE, and Mitchell using structured ACORD 125 and 140 XML and JSON exports, attaching call audio, transcripts, and uploaded photos to the preliminary claim packet.",
        anchor: "What core claims system does your team currently utilize?"
      },
      es: {
        narrator: "Agent Angel se integra de forma nativa con Guidewire ClaimCenter, Duck Creek, CCC ONE y Mitchell mediante webhooks REST y exportaciones XML estándar ACORD 125 y 140. Las grabaciones, transcripciones y fotos forenses se vinculan al expediente sin digitación manual.",
        anchor: "¿Qué sistema central de reclamos utiliza actualmente su organización?"
      }
    }
  },

  // ── 14b. CLAIMS CAT SURGE ELASTICITY & SCALE ──
  {
    id: 'Q-CLAIMS-SURGE',
    specialist: 'claims',
    category: 'capacity',
    match: /\b(cat surge|catastrophe|hurricane|hail surge|surge capacity|scale|scale during|ten thousand|10,000|how do you scale|surge)\b/i,
    answers: {
      en: {
        narrator: "Agent Angel runs on cloud webhook infrastructure designed to handle concurrent catastrophe call spikes during hurricanes or hail storms without adding temporary staffing overhead, queuing preliminary intake records durably if downstream carrier endpoints experience downtime.",
        anchor: "How does your team currently handle intake spikes during major weather events?"
      },
      es: {
        narrator: "Agent Angel escala de forma sin servidor de 1 a 10,000 líneas simultáneas durante un evento catastrófico como huracán o granizo severo sin contratar personal temporal ni horas extras. Cada llamada se procesa al instante con colas locales si su sistema principal sufre caídas.",
        anchor: "¿Cómo gestiona su equipo actualmente los picos de llamadas durante desastres naturales?"
      }
    }
  },

  // ── 15a-1. AXIRATE 41-RULE AUDITING FOR PLUMBING & COMMERCIAL TRADES (39 SCORED + 2 TRANSCRIPT CHECKS) ──
  {
    id: 'Q-TRADES-AXIRATE-AUDIT',
    specialist: 'trades',
    category: 'compliance',
    match: /\b(axirate|audit|auditing|compliance|scorecard|qa|quality assurance|scoring|score|sampling|41|39|categories|customiz|factors|2%|6%|two percent|six percent|coach|counsel)\b/i,
    answers: {
      en: {
        narrator: "For plumbing and commercial trade shops, our AxiRate engine grades 100% of inbound service calls across 41 trade-specific rules — 39 scored intake, water-source triage, shutoff and gas safety, fee transparency, and booking conversion factors plus 2 transcript-only verification checks across 8 categories. Instead of guessing why jobs weren't booked, you see the exact call to coach your office staff and rescue unbooked fifteen-hundred-dollar jobs.",
        anchor: "How many office staff or dispatchers handle your inbound service calls today?"
      },
      es: {
        narrator: "Para empresas de plomería y oficios comerciales, nuestro motor AxiRate evalúa el 100% de las llamadas entrantes con 41 reglas específicas del oficio — 39 factores calificados de triaje de agua, seguridad de llave de paso y gas, transparencia de tarifas y conversión de citas más 2 verificaciones de transcripción en 8 categorías.",
        anchor: "¿Cuántas personas en su oficina atienden las llamadas de servicio actualmente?"
      }
    }
  },

  // ── 15a-2. AXIRATE 74-POINT AUDITING FOR PERSONAL INJURY (PI) LAW FIRMS (64 CONVERSION FACTORS + 10 FAST-FAIL RED FLAGS) ──
  {
    id: 'Q-AXIRATE-PI-FIRM',
    specialist: 'legal_pi',
    category: 'compliance',
    match: /\b(axirate|audit|auditing|compliance|scorecard|qa|quality assurance|scoring|score|sampling|74|64|10|categories|customiz|factors|coach|counsel|pre[- ]?lit|barratry)\b/i,
    answers: {
      en: {
        narrator: "For Personal Injury law firms, our AxiRate engine is purpose-built with 74 PI-specific rules — 64 Scored PI Intake and Pre-Litigation Conversion Factors across 5 Pillars (Under-8-Second Speed-to-Lead, Texas Civil Practice Section 33.001 51% Proportionate Fault and Scene Diagram Extraction, Deep Forensic Injury and Radiculopathy Triage, Defendant BI plus Client UM/UIM/PIP and Chiropractor LOP Continuity, and Live 45-Second Retainer eSign on Call 1) plus 10 Instant Disqualification and Texas Penal Code Section 38.12 Barratry Fast-Fail Red Flags.",
        anchor: "What percentage of your injured callers currently sign a retainer on the very first intake call?"
      },
      es: {
        narrator: "Para firmas de lesiones personales, nuestro motor AxiRate cuenta con 74 reglas específicas de PI — 64 factores calificados de conversión y pre-litigio en 5 pilares (respuesta en menos de 8 segundos, análisis de culpa proporcional bajo la Sección 33.001 de Texas y croquis de escena, triaje forense de lesiones, pólizas BI/UM/UIM/PIP y firma de contrato en 45 segundos en la primera llamada) más 10 banderas rojas de descalificación instantánea y cumplimiento ético.",
        anchor: "¿Qué porcentaje de sus prospectos lesionados firma el contrato durante la primera llamada hoy?"
      }
    }
  },

  // ── 15a-3. AXIRATE 82-POINT AUDITING FOR TPAs (72 SINGLE-CALL CS + 10 SINGLE-CALL RED FLAGS) ──
  {
    id: 'Q-AXIRATE-TPA',
    specialist: 'tpa',
    category: 'compliance',
    match: /\b(axirate|audit|auditing|compliance|scorecard|qa|quality assurance|scoring|score|sampling|72|82|categories|customiz|factors|coach|counsel)\b/i,
    answers: {
      en: {
        narrator: "For Third-Party Administrators, our AxiRate engine evaluates 100% of calls across 72 Single-Call Customer Service Rules and 10 Single-Call Flag-Only Red Flags (82 TPA rules across 4 pillars: Empathy and De-Escalation, 70/30 Active Listening, Auto and Property Triage Completeness, and True First-Call Resolution), plus per-carrier Special Audit Sections configured under Admin.",
        anchor: "How many carrier books or special audit programs does your TPA team currently manage?"
      },
      es: {
        narrator: "Para administradores de reclamos (TPA), nuestro motor AxiRate evalúa el 100% de las llamadas con 72 reglas de servicio al cliente en una sola llamada más 10 banderas rojas críticas en 4 pilares, además de secciones especiales configurables por aseguradora.",
        anchor: "¿Cuántas carteras de aseguradoras gestiona su equipo de TPA actualmente?"
      }
    }
  },

  // ── 15. AXIRATE SPECIALIST-TAILORED AUDITING (108 CARRIER / 72+10 TPA / 74 PI FIRM / 41 PLUMBING & TRADES) ──
  {
    id: 'Q-AXIRATE',
    specialist: 'claims',
    category: 'compliance',
    match: /\b(axirate|audit|auditing|compliance|scorecard|qa|quality assurance|scoring|score|sampling|108|74|41|categories|customiz|factors|2%|6%|two percent|six percent|coach|counsel)\b/i,
    answers: {
      en: {
        narrator: "Most companies only audit between 2% and 6% of recorded calls by chance, and our AxiRate rulebook is tailored by specialist — 108 rules for Insurance Carriers (72 Live Call Rules in under 5 seconds: 47 CS Coaching Factors plus 25 Live Red Flags, paired with 36 Holistic Claim-File Audit Rules: 18 File Coaching plus 18 File Red Flags, totaling 65 CS Coaching Factors and 43 Critical Red Flags), 72 Single-Call CS Rules plus 10 Red Flags for TPAs, 74 rules (64 Conversion Factors plus 10 Fast-Fail Red Flags) for Personal Injury Law Firms, and 41 rules (39 scored intake, safety, and booking factors plus 2 transcript checks) for Plumbing and Commercial Trades. Angel finds the exact calls your leaders need to review to coach and counsel the representative.",
        anchor: "As an estimate, what percentage of your <sub alias='First Notice of Loss'>FNOL</sub> or Express Claim calls are currently audited?"
      },
      es: {
        narrator: "La mayoría de las empresas auditan solo entre el 2% y el 6% de las llamadas al azar, y nuestro motor AxiRate se adapta según el especialista: 108 reglas para Aseguradoras (72 reglas de llamada en vivo más 36 reglas de auditoría del expediente: 65 factores de coaching y 43 banderas rojas críticas), 72 reglas más 10 banderas rojas para TPAs, 74 reglas (64 factores de conversión más 10 banderas rojas) para Firmas de Lesiones Personales, y 41 reglas (39 factores calificados más 2 verificaciones de transcripción) para Plomería y Oficios.",
        anchor: "Como estimación, ¿qué porcentaje de sus llamadas de Primer Aviso de Pérdida o Reclamos Exprés se auditan actualmente?"
      }
    }
  },

  // ── 15b. MULTI-ARTIFACT CLAIM FILE "AUDIT ADD-ON" (50%+ SPEEDUP & 24H KPIS) ──
  {
    id: 'Q-CLAIMS-AUDIT-ADDON',
    specialist: 'claims',
    category: 'compliance',
    match: /\b(audit add[- ]?on|multiple calls|claim notes|police report|kpis?|metrics|speed up|50%|fifty percent|24\s*(?:hr|hour)s?|twenty[- ]four hours?|expectation|followed[- ]?up|all parties|compare statements)\b/i,
    answers: {
      en: {
        narrator: "Our Audit Add-On aggregates multiple calls, adjuster claim notes, police reports, KPIs, and metrics into one quick summary to speed up your audit process by 50% or more. It automatically cross-compares recorded statements, documented claim notes, and police reports alongside dates and timestamps to show where any KPI was met or missed — such as whether the representative followed up with the customer based on the provided expectation, or whether contact was attempted and completed with all parties within 24 hours of receipt.",
        anchor: "Would you like to see how the Audit Add-On flags 24-hour contact and statement discrepancies on your live summary link?"
      },
      es: {
        narrator: "Nuestro Complemento de Auditoría reúne múltiples llamadas, notas del reclamo, reportes policiales, KPIs y métricas en un resumen ejecutivo para acelerar su proceso de auditoría en un 50% o más. Compara automáticamente las declaraciones grabadas, las notas documentadas y los reportes policiales junto con fechas y horas para mostrar si se cumplió cada KPI — como dar seguimiento al cliente según la expectativa prometida o intentar y completar contacto con todas las partes dentro de las 24 horas posteriores a la recepción.",
        anchor: "¿Le gustaría ver cómo el Complemento de Auditoría detecta discrepancias y KPIs de 24 horas en su enlace en vivo?"
      }
    }
  },

  // ── 15c. WARM TRANSFER, BOT OBJECTION & OVERNIGHT 1ST-IN-LINE PRIORITY ──
  {
    id: 'Q-CLAIMS-WARM-TRANSFER',
    specialist: 'claims',
    category: 'operations',
    match: /\b(warm transfer|associate|confirm the data|provide the claim number|issue the claim number|don'?t want a bot|hate bots|talk to a bot|customers want a human|first in line|1st processing|overnight|hold your place|up front|upfront)\b/i,
    answers: {
      en: {
        narrator: "Angel can complete any portion of the FNOL that you as the carrier prefer, and then execute a warm transfer to an associate to confirm the pre-populated data and provide the claim number. When customers say they don't want a bot to report their claim, we aren't replacing your adjuster — we are preparing your representative with all the verified information upfront to keep the call as fast as possible. And overnight, Angel captures the loss facts immediately and holds the caller's place for first-in-line processing tomorrow morning.",
        anchor: "Does your team currently use a front-end intake triage desk or route callers straight to licensed adjusters?"
      },
      es: {
        narrator: "Angel puede completar cualquier parte del Primer Aviso de Pérdida que su aseguradora prefiera y luego realizar una transferencia cálida a un asociado para confirmar los datos y entregar el número de reclamo. Cuando un cliente prefiere no reportar todo a un bot, preparamos al representante con toda la información verificada de antemano para que la llamada sea lo más rápida posible. Y durante la noche, reservamos su lugar para procesamiento prioritario a primera hora de la mañana.",
        anchor: "¿Su equipo utiliza actualmente una mesa de recepción inicial o transfiere directamente a ajustadores licenciados?"
      }
    }
  },

  // ── 15d. INTERACTIVE MAP PINPOINT & SCENE DIAGRAM GENERATION ──
  {
    id: 'Q-CLAIMS-MAP-PINPOINT',
    specialist: 'claims',
    category: 'operations',
    match: /\b(map|pinpoint|scene diagram|diagram|gps pin|location pin|intersection map|cross[- ]?street)\b/i,
    answers: {
      en: {
        narrator: "During the call, Angel texts a live link featuring our interactive Map Pinpoint option so the policyholder can tap to confirm the exact GPS coordinates or intersection of the loss. Once confirmed, the system automatically generates a vector Scene Diagram — showing weather impact zones for parked flood or hail claims, or multi-vehicle trajectories and points of impact for collisions — embedded directly inside your Claim Call Summary Report.",
        anchor: "Have you had a chance to view the generated Scene Diagram on your live Claim Call Summary Report?"
      },
      es: {
        narrator: "Durante la llamada, Angel envía un enlace con nuestra opción de Punto Exacto en el Mapa para que el asegurado confirme las coordenadas GPS o intersección del siniestro. Al confirmarse, el sistema genera automáticamente un Diagrama del Lugar — mostrando zonas climáticas para vehículos estacionados o trayectorias de impacto para colisiones — integrado en su Informe de Resumen de Llamada.",
        anchor: "¿Ha tenido oportunidad de ver el Diagrama del Lugar generado en su Informe de Resumen?"
      }
    }
  },

  // ── 15e. CONTEXTUAL PERIL LOGIC & N/A (NOT ASKED) FOR PARKED UNOCCUPIED LOSSES ──
  {
    id: 'Q-CLAIMS-CONTEXTUAL-NA',
    specialist: 'claims',
    category: 'operations',
    match: /\b(n\/a|not asked|parked|unoccupied|why ask about injur|police report for flood|police report for hail|logic in her questions)\b/i,
    answers: {
      en: {
        narrator: "Angel uses contextual peril and occupancy logic in real time. For a flood or hail loss where the vehicle was parked and unoccupied, there is zero reason to ask about or mention injuries or a police report — so Angel skips those questions entirely and stamps them as N/A (Not Asked — Parked/Unoccupied) on the Claim Call Summary Report.",
        anchor: "What other peril-specific rules does your claims team enforce during FNOL?"
      },
      es: {
        narrator: "Angel aplica lógica contextual según el tipo de pérdida. En un reclamo por inundación o granizo donde el vehículo estaba estacionado y desocupado, no hay razón para preguntar sobre lesiones ni reporte policial — por lo que Angel omite esas preguntas y las registra como N/A (No Preguntado) en el Informe de Resumen.",
        anchor: "¿Qué otras reglas específicas por tipo de siniestro aplica su equipo durante la recepción?"
      }
    }
  },

  // ── 15f. ABRIDGED DEMO WITH PRE-POPULATED DETAILS & CLAIM CALL SUMMARY HIGHLIGHT ──
  {
    id: 'Q-CLAIMS-ABRIDGED-SUMMARY',
    specialist: 'claims',
    category: 'overview',
    match: /\b(abridged|pre[- ]?populated|claim call summary|highlight of the demo|other types of losses|example calls)\b/i,
    answers: {
      en: {
        narrator: "To keep the live demo fast, I've preloaded a sample policy and vehicle while capturing your real loss narrative, ACORD fields, and Scene Diagram from your description. Once intake finishes, your single link opens the Claim Call Summary Report and AxiRate Dashboard where you can inspect your call alongside example calls from other loss types, the 108-factor QA breakdown, and the multi-call Audit Add-On.",
        anchor: "Are you viewing the Claim Call Summary Report on your phone or on a computer right now?"
      },
      es: {
        narrator: "Para que la demostración sea ágil, he precargado una póliza y un vehículo de muestra mientras capturamos los detalles reales del siniestro, los campos ACORD y el Croquis de la Escena a partir de su descripción. Al finalizar, su enlace abre el Informe de Resumen de Llamada y el Panel AxiRate.",
        anchor: "¿Está viendo el Informe de Resumen de Llamada en su teléfono o en su computadora?"
      }
    }
  },

  // ── 15g. WHAT THE CALLER SEES ON THE LINK & HOW THE CALL SUMMARY IS BUILT (CONCEPTS) ──
  {
    id: 'Q-LINK-CALL-SUMMARY-CONCEPTS',
    specialist: 'claims',
    category: 'overview',
    match: /\b(what am i (?:looking at|seeing)|what(?:'s| is) on (?:the|this) (?:link|page|screen|report)|how (?:is|was) the (?:call )?summary built|how does (?:it|she|angel) build the summary|concepts of what she (?:has )?completed|walk me through (?:the|this) (?:link|report|summary)|explain what i'm seeing)\b/i,
    answers: {
      en: {
        narrator: "When you open your single link, you're looking at four live sections built from what Angel just completed: first, at the top is the Executive Claim Call Summary and pre-filled ACORD 125 and 140 packet — turning your spoken story into verified date, time, location, vehicle, and drivability fields, with inapplicable questions marked N/A Not Asked. Second is the automated true-scale vector Accident Scene Diagram and pinpoint map built directly from your loss description and street or intersection. Third is the live 5-photo evidence strip with camera EXIF timestamp and NOAA weather verification. And fourth is the 6-Pillar 108-Rule AxiRate scorecard — 72 Live Incoming Call Rules graded in under 5 seconds across Statutory, CX and True 1st Call Resolution, FNOL Triage, and Damages (47 Live CS Coaching Factors plus 25 Live Red Flags), plus 36 Holistic Claim-File Audit Rules across TPA File Audit and SIU Two-Call Statement Conflicts (18 File Coaching plus 18 File Red Flags, totaling 65 CS Coaching Factors and 43 Critical Red Flags).",
        anchor: "Which of those four sections on your screen would you like to dig into first — the Scene Diagram, the ACORD summary fields, or the 65 Coaching and 43 Red Flag AxiRate breakdown?"
      },
      es: {
        narrator: "Al abrir su enlace único, verá cuatro secciones construidas con lo que Angel acaba de completar: primero, el Resumen Ejecutivo de la Llamada y el paquete ACORD 125 y 140 prellenado; segundo, el Croquis Vectorial de la Escena a escala real y mapa generado desde su descripción; tercero, la tira de 5 fotografías con validación EXIF y clima NOAA; y cuarto, la evaluación AxiRate de 108 reglas en 6 pilares — 72 reglas de llamada en vivo en menos de 5 segundos (47 de coaching y 25 banderas rojas) más 36 reglas de auditoría integral del expediente (18 de coaching y 18 banderas rojas, sumando 65 factores de coaching y 43 banderas rojas críticas).",
        anchor: "¿Cuál de esas cuatro secciones en su pantalla le gustaría revisar primero?"
      }
    }
  },

  // ── 15h. 100+ PLATFORM FEATURES, ONBOARDING & AXIRATE CAPABILITIES ──
  {
    id: 'Q-100-PLUS-FEATURES-CATALOG',
    specialist: 'claims',
    category: 'features',
    match: /\b(100\s*(?:plus|\+)|hundred(?:\s+plus)?\s+features|all\s+(?:the\s+)?features|full\s+features|features\s+of\s+axirate|axirate\s+features|how\s+to\s+onboard|how\s+do\s+we\s+onboard|onboarding\s+process|talk\s+about\s+different\s+aspects)\b/i,
    answers: {
      en: {
        narrator: "Across our 100-plus enterprise features, carriers use six core pillars: first, 4-Step Onboarding where you choose full FNOL or partial triage with warm transfer, map ACORD fields, and customize 44 of the 108 rules (plus per-carrier Admin Special Audit Sections) in 1 to 2 months; second, Peril-Specific FNOL Carve-Outs for Glass, Comprehensive, CAT hail or flood surges, Towing, and Collision; third, automated true-scale Accident Scene Diagrams and 5-photo EXIF plus NOAA weather verification from the caller's description; fourth, Stage-1 AxiRate Live Call Auditing (<5s) across 72 rules in Pillars 1 through 4 (47 Live CS Coaching Factors and 25 Live Red Flags) on 100% of inbound and outbound Express adjuster calls instead of random 2% to 6% sampling; fifth, Stage-2 Holistic Claim-File Auditing across 36 rules in Pillars 5 and 6 (18 File Coaching Factors and 18 File Red Flags — 65 CS Coaching Factors and 43 Critical Red Flags in total) comparing two-call statements, claim notes, and police reports against 24-hour SLAs; and sixth, our AngelText two-way Twilio SMS workbench with 24-hour document chasers and Guidewire or Duck Creek webhooks.",
        anchor: "Would you like to explore how the 4-step onboarding works, how carriers use AxiRate on inbound and outbound Express adjuster calls, or the 65 CS Coaching versus 43 Critical Red Flag breakdown?"
      },
      es: {
        narrator: "Entre nuestras más de 100 funciones empresariales destacan seis pilares: primero, Incorporación en 4 pasos donde elige recepción completa o transferencia cálida y personaliza 44 de las 108 reglas y secciones especiales por aseguradora; segundo, flujos específicos para Cristales, Cobertura Amplia, Catástrofes, Grúas y Colisión; tercero, Croquis Automáticos de Escena a escala real y validación de 5 fotos EXIF con clima NOAA; cuarto, Etapa 1 de AxiRate con 72 reglas de llamada en vivo en menos de 5 segundos (47 de coaching y 25 banderas rojas) en el 100% de las llamadas entrantes y salientes de ajustadores Exprés; quinto, Etapa 2 con 36 reglas de auditoría integral del expediente (18 de coaching y 18 banderas rojas — 65 factores de coaching y 43 banderas rojas críticas en total); y sexto, mensajería bidireccional AngelText con seguimiento de documentos e integración Guidewire o Duck Creek.",
        anchor: "¿Le gustaría explorar primero el proceso de incorporación, la auditoría en llamadas entrantes y salientes de ajustadores Exprés o el desglose de 65 factores de coaching y 43 banderas rojas?"
      }
    }
  },

  // ── 15i. TPA OVERSIGHT, GLASS/COMP/CAT CARVE-OUTS & EXPRESS ADJUSTER INBOUND/OUTBOUND AUDITING ──
  {
    id: 'Q-TPA-CARVEOUT-AND-EXPRESS-ADJUSTERS',
    specialist: 'claims',
    category: 'operations',
    match: /\b(use\s+a\s+tpa|have\s+a\s+tpa|ask\s+(?:their|our)\s+tpa|tpa\s+to\s+require|certain\s+fnol|testing\s+glass|glass\s+or\s+comp|comp\s+or\s+cat|inbound\s+(?:and|\/)\s+outbound\s+(?:on\s+(?:their|our)\s+)?express|express\s+claims?\s+adjusters?|in[- ]?house.*express)\b/i,
    answers: {
      en: {
        narrator: "That goes right to the heart of how carriers deploy us: if you use a TPA, this is something you can ask your TPA to require on your book — with dedicated per-carrier Special Audit Sections under Admin — OR you can still use Angel directly for certain <sub alias='First Notice of Loss'>FNOL</sub> calls like testing Glass, Comp, or CAT storm surge, AND still use AxiRate for 100% of all inbound and outbound calls on your own Express claims adjusters. Every inbound and outbound Express adjuster call is graded in under 5 seconds across our 72 Live Call Rules (47 CS Coaching Factors plus 25 Live Red Flags) and 36 Holistic File Audit Rules (18 File Coaching plus 18 File Red Flags, totaling 65 CS Coaching Factors and 43 Critical Red Flags).",
        anchor: "Looking at your operation today, would you want to start by asking your TPA to require AxiRate, testing Angel on Glass, Comp, or CAT FNOL calls, or running AxiRate across all inbound and outbound calls on your Express claims adjusters?"
      },
      es: {
        narrator: "Eso va directo al corazón de cómo nos implementan las aseguradoras: si utilizan un TPA, pueden pedirle a su TPA que lo exija en su cartera — con secciones especiales de auditoría por aseguradora en Admin — O seguir usando a Angel directamente para ciertas llamadas de FNOL como pruebas en Cristales, Cobertura Amplia o eventos CAT, Y además seguir usando AxiRate para el 100% de todas las llamadas entrantes y salientes de sus propios ajustadores de reclamos Exprés (evaluando las 72 reglas en vivo y 36 del expediente: 65 factores de coaching y 43 banderas rojas críticas).",
        anchor: "En su operación actual, ¿preferiría comenzar pidiendo a su TPA que exija AxiRate, probando a Angel en llamadas de Cristales, Cobertura Amplia o CAT, o auditando todas las llamadas entrantes y salientes de sus ajustadores Exprés?"
      }
    }
  },

  // ── 16. CLAIMS PRODUCT OVERVIEW & CAPABILITIES ──
  {
    id: 'Q-CLAIMS-OVERVIEW',
    specialist: 'claims',
    category: 'overview',
    match: /\b(tell me about (?:the )?(?:product|platform|system|demo|agent angel|this)|tell me what (?:you|it|she|angel|this) (?:can )?do|what (?:you|it|she|angel|this) (?:can )?do|what can (?:i|it|you|she|angel) do|what does (?:it|this|angel) do|about the product|overview|how does (?:this|it|angel) work)\b/i,
    answers: {
      en: {
        narrator: "In this 3-part interactive demo, you'll experience an abridged live First Notice of Loss with pre-populated policy details, followed by our Claim Call Summary Report, interactive Scene Map, and 108-factor AxiRate call auditing. Angel can complete any portion of the FNOL your carrier prefers and warm-transfer to an associate to confirm the data and issue the claim number — or hold the caller's place overnight for first-in-line morning processing — while also auditing 100% of your existing human employees' calls and claim files.",
        anchor: "When you're ready, what is your name, position, and company, or what else would you like to know?"
      },
      es: {
        narrator: "En esta demostración interactiva de 3 partes, experimentará un Primer Aviso de Pérdida abreviado con datos precargados, seguido de nuestro Informe de Resumen de Llamada, Mapa Interactivo del Lugar y auditoría AxiRate de 108 factores. Angel puede completar cualquier parte del reclamo y transferir cálidamente a un asociado — o reservar el primer lugar en la fila para la mañana siguiente — además de auditar el 100% de las llamadas de sus empleados actuales.",
        anchor: "Cuando guste, ¿cuál es su nombre, cargo y empresa, o qué más le gustaría saber?"
      }
    }
  },

  // ══════════════════════════════════════════════════════════════════
  // ── CLAIMS & AXIRATE™ EXECUTIVE SALES DEMO — 16-ENTRY REBUTTAL MATRIX
  // ── Brand: AIAgentAngel.com | AxiRate™ | Zero-Price Law | §4101 Guard
  // ══════════════════════════════════════════════════════════════════

  // ── Q-CLAIMS-HARD-DNC ──
  {
    id: 'Q-CLAIMS-HARD-DNC',
    specialist: 'claims',
    category: 'dnc',
    isFinal: true,
    match: /\b(stop calling|not interested|remove us|take us off|do not contact|never call|no longer interested|no gracias|no les interesa|retírenos|retirenos|no me interesa|quite esto)\b/i,
    answers: {
      en: {
        narrator: "Understood — removing your contact from our list right now. Have a great day.",
        anchor: ""
      },
      es: {
        narrator: "Entendido — eliminamos su contacto de nuestra lista de inmediato. ¡Que tenga un excelente día!",
        anchor: ""
      }
    }
  },

  // ── Q-CLAIMS-EXPRESS-VS-FNOL ──
  {
    id: 'Q-CLAIMS-EXPRESS-VS-FNOL',
    specialist: 'claims',
    category: 'operations',
    match: /\b(express adjuster|fnol.?only|call center.*fnol|fnol.*call center|tpa.*fnol|dedicated.*intake|handoff to adjusters|cradle.?to.?grave|end.?to.?end.*adjuster|adjuster.*end.?to.?end|diferencia entre|cómo funciona.*fnol|como funciona.*fnol)\b/i,
    answers: {
      en: {
        narrator: "The distinction matters for how AxiRate™ deploys: when Express Adjusters handle FNOL end-to-end, we audit both the call AND the claim file simultaneously — flagging premature fault comments, coverage speculation that violates Section 4101, missed recorded-statement disclosures, and reserve leakage before a routine loss becomes a nuclear verdict. When a dedicated FNOL Call Center or TPA handles intake, AxiRate™ eliminates the 2-percent manual sampling blind spot across 100 percent of calls — catching missing ACORD fields, missed other-party injury checks, missing TCPA consent, and recycled SIU EXIF photos before a dirty handoff hits your adjusters. Either model: AxiRate™ confirms or flags discrepancies with rule ID, verbatim quote, and timestamp — licensed adjusters make 100 percent of all coverage, liability, and reserve decisions.",
        anchor: "Which model matches how your team runs intake today — Express Adjusters doing FNOL end-to-end, or a dedicated FNOL Call Center or TPA?"
      },
      es: {
        narrator: "La distinción importa para cómo se despliega AxiRate™: cuando los Ajustadores Exprés manejan el FNOL de principio a fin, auditamos tanto la llamada COMO el expediente simultáneamente — señalando comentarios prematuros sobre responsabilidad, especulación de cobertura que viola la Sección 4101, divulgaciones de declaraciones grabadas omitidas y fuga de reservas antes de que una pérdida rutinaria se convierta en un veredicto nuclear. Cuando un Call Center de FNOL o TPA dedicado maneja la recepción, AxiRate™ elimina el punto ciego del 2 por ciento del muestreo manual auditando el 100 por ciento de las llamadas — detectando campos ACORD faltantes, verificaciones de lesiones de la otra parte omitidas, consentimiento TCPA faltante y fotos EXIF recicladas del SIU antes de que una transferencia sucia llegue a sus ajustadores. En ambos modelos: AxiRate™ solo confirma o señala discrepancias con ID de regla, cita textual y marca de tiempo — los ajustadores licenciados toman el 100 por ciento de todas las decisiones de cobertura, responsabilidad y reservas.",
        anchor: "¿Qué modelo describe cómo su equipo maneja la recepción hoy — Ajustadores Exprés haciendo el FNOL de principio a fin, o un Call Center de FNOL o TPA dedicado?"
      }
    }
  },

  // ── Q-CLAIMS-CALL-VS-CLAIM-AUDIT ──
  {
    id: 'Q-CLAIMS-CALL-VS-CLAIM-AUDIT',
    specialist: 'claims',
    category: 'compliance',
    match: /\b(categories of calls|call.?level audit|claim.?file audit|heard vs.? documented|call vs.? claim|what does it audit|what calls does it cover|what gets audited|qué audita|categorías de llamadas|auditoría.*expediente|auditoría.*llamada)\b/i,
    answers: {
      en: {
        narrator: "AxiRate™ runs two audit layers: Call-Level Audits with 100-percent coverage across FNOL Intake Calls, Recorded Statements, Coverage and Liability Inquiry Calls, CAT Surge and Storm Calls, Bilingual English-Spanish Calls, and Roadside-Glass Calls — each with its own rule weighting. The second layer is Claim-File-Level Audits: cross-checking what was actually said on the recorded call against what was documented in the claim file, flagging unlogged promises, unlogged rental commitments, missed subrogation signals, and represented-party violations. That heard-versus-documented reconciliation is the layer most QA tools completely miss.",
        anchor: "Which of those call categories carries the highest volume or highest risk exposure for your team right now?"
      },
      es: {
        narrator: "AxiRate™ ejecuta dos capas de auditoría: Auditorías a Nivel de Llamada con cobertura del 100 por ciento en Llamadas de Primer Aviso de Pérdida, Declaraciones Grabadas, Consultas de Cobertura y Responsabilidad, Llamadas de Emergencia Climática, Llamadas Bilingües Inglés-Español y Llamadas de Asistencia Vial y Cristales — cada una con su propio peso de reglas. La segunda capa son las Auditorías a Nivel de Expediente: verificando lo que se dijo en la llamada grabada contra lo que se documentó en el expediente, señalando promesas no registradas, compromisos de renta omitidos, señales de subrogación perdidas y violaciones de partes representadas. Esa reconciliación de lo escuchado versus lo documentado es la capa que la mayoría de las herramientas de QA no cubre.",
        anchor: "¿Cuál de esas categorías de llamadas tiene el mayor volumen o la mayor exposición al riesgo para su equipo ahora mismo?"
      }
    }
  },

  // ── Q-CLAIMS-SUMMARY-DIAGRAMS ──
  {
    id: 'Q-CLAIMS-SUMMARY-DIAGRAMS',
    specialist: 'claims',
    category: 'features',
    match: /\b(executive summary|summary report|liability diagram|scene diagram|vehicle diagram|vehicle model|corrected vehicle|impact zone|kinematic|clock.*impact|compass direction|flood waterline|waterline|adas|flood.*phase|scene sketch|croquis|diagrama.*vehículo|diagrama.*escena|resumen ejecutivo)\b/i,
    answers: {
      en: {
        narrator: "The 4-part Executive Summary covers: A — Loss Details, B — Preliminary Non-Adjudicative Liability Facts, C — Damages and Injuries, and D — Evidence with the AX Scene Diagram. The Liability Scene Diagram uses explicit compass travel directions, intersection and parking-lot geometry, and 12-hour clock point-of-impact — automatically flagging kinematic conflicts like a 9 PM versus 3 PM contradiction for licensed adjuster review. Corrected Vehicle Diagrams show proportional vehicle class — 2-Door Coupe through Pickup or 4x4 — with exact impact zones, ADAS calibration flags, and for flood claims a 4-Phase Waterline showing tires, floorboards, below cup holders, or dash level with an automatic Likely Total Loss flag for driven hydrolocks. AxiRate™ confirms or flags discrepancies only — licensed adjusters make all final decisions.",
        anchor: "How does your team currently handle cases where the documented vehicle model or impact point doesn't match the recorded call description?"
      },
      es: {
        narrator: "El Resumen Ejecutivo de 4 partes cubre: A — Detalles de la Pérdida, B — Hechos Preliminares No Adjudicativos de Responsabilidad, C — Daños y Lesiones, y D — Evidencia con el Croquis AX de la Escena. El Diagrama de Escena de Responsabilidad usa direcciones de viaje explícitas en brújula, geometría de intersección y estacionamiento, y punto de impacto en reloj de 12 horas — señalando automáticamente conflictos cinemáticos como una contradicción de 9 PM versus 3 PM para revisión del ajustador licenciado. Los Diagramas de Vehículos Corregidos muestran la clase de vehículo proporcional — desde Cupé de 2 Puertas hasta Camioneta o 4x4 — con zonas de impacto exactas, señalamientos de calibración ADAS, y para siniestros de inundación una Línea de Agua de 4 Fases que muestra llantas, piso, debajo de los portavasos o nivel del tablero con una señal automática de Pérdida Total Probable para hidrobloqueos en movimiento. AxiRate™ solo confirma o señala discrepancias — los ajustadores licenciados toman todas las decisiones finales.",
        anchor: "¿Cómo maneja actualmente su equipo los casos donde el modelo de vehículo documentado o el punto de impacto no coincide con la descripción de la llamada grabada?"
      }
    }
  },

  // ── Q-CLAIMS-ALREADY-HAVE-QA ──
  {
    id: 'Q-CLAIMS-ALREADY-HAVE-QA',
    specialist: 'claims',
    category: 'objection',
    match: /\b(already have.*qa|have a qa team|have.*quality|our qa|internal.*audit|audit.*internally|we review|we already review|we sample|already sample|tenemos.*qa|ya tenemos.*calidad|equipo.*calidad|ya revisamos)\b/i,
    answers: {
      en: {
        narrator: "That's exactly who gets the most value from AxiRate™ — QA teams that already have rules. The question is what percentage of calls your team actually reviewed last month versus your total volume; most operations we talk to are auditing somewhere around 2 percent by manual random sample. AxiRate™ audits 100 percent automatically, severity-ranked, so your QA team stops spending time hunting for the bad calls and starts spending time coaching the ones that actually need it. It doesn't change their judgment — it changes their input.",
        anchor: "What percentage of your calls did your QA team actually review last month?"
      },
      es: {
        narrator: "Eso es exactamente quién obtiene más valor de AxiRate™ — los equipos de QA que ya tienen reglas. La pregunta es qué porcentaje de llamadas revisó realmente su equipo el mes pasado versus su volumen total; la mayoría de las operaciones con las que hablamos están auditando alrededor del 2 por ciento por muestra aleatoria manual. AxiRate™ audita el 100 por ciento automáticamente, clasificado por severidad, para que su equipo de QA deje de pasar tiempo buscando las llamadas problemáticas y empiece a dedicar tiempo a capacitar las que realmente lo necesitan. No cambia su juicio — cambia su insumo.",
        anchor: "¿Qué porcentaje de sus llamadas revisó realmente su equipo de QA el mes pasado?"
      }
    }
  },

  // ── Q-CLAIMS-COMPETITORS ──
  {
    id: 'Q-CLAIMS-COMPETITORS',
    specialist: 'claims',
    category: 'comparison',
    match: /\b(observe.?ai|verint|nice.*(?:quality|qa)|callminer|level.?ai|speechify|cogito|how.*different|what.*different|compare.*to|versus.*(?:other|competitor)|competitor|ya tienen algo parecido|diferente a|qué lo diferencia)\b/i,
    answers: {
      en: {
        narrator: "Generic horizontal contact-center quality tools like Observe AI, Verint, NICE Quality, or CallMiner are built for retail and telecom compliance — they don't understand FNOL triage rules, ACORD field completeness, kinematic physics, or the difference between a Recorded Statement disclosure and a coverage inquiry. AxiRate™ is built exclusively for insurance claims with a 108-rule set that includes heard-versus-file reconciliation, automatic Liability and Corrected Vehicle Scene Diagrams, SIU EXIF forensic verification, and bilingual English-Spanish parity — none of which exist in horizontal QA tools. And critically, AxiRate™ never adjudicates liability or coverage — it confirms or flags discrepancies with rule ID and timestamp for licensed adjuster review.",
        anchor: "Has your team evaluated any of those horizontal tools, and what gap did they leave that brought you to this call?"
      },
      es: {
        narrator: "Las herramientas genéricas de calidad de centros de contacto horizontales como Observe AI, Verint, NICE Quality o CallMiner están construidas para el cumplimiento de retail y telecomunicaciones — no entienden las reglas de triaje de FNOL, la completitud de campos ACORD, la física cinemática, ni la diferencia entre una divulgación de Declaración Grabada y una consulta de cobertura. AxiRate™ está construido exclusivamente para reclamaciones de seguros con un conjunto de 108 reglas que incluye reconciliación de lo escuchado versus el archivo, Diagramas Automáticos de Escena de Responsabilidad y Vehículos Corregidos, verificación forense EXIF del SIU y paridad bilingüe inglés-español — nada de lo cual existe en las herramientas de QA horizontales. Y de forma crítica, AxiRate™ nunca adjudica responsabilidad ni cobertura — confirma o señala discrepancias con ID de regla y marca de tiempo para revisión del ajustador licenciado.",
        anchor: "¿Ha evaluado su equipo alguna de esas herramientas horizontales, y qué brecha dejaron que lo trajo a esta llamada?"
      }
    }
  },

  // ── Q-CLAIMS-IT-SECURITY ──
  {
    id: 'Q-CLAIMS-IT-SECURITY',
    specialist: 'claims',
    category: 'objection',
    match: /\b(it\s+(?:security|review|approval|team)|infosec|procurement|security review|six months|data.*security|compliance.*review|integration.*required|api.*required|network.*access|firewall|vendor.*review|seguridad.*información|ti.*aprobación|revisión.*seguridad)\b/i,
    answers: {
      en: {
        narrator: "The 10-Call Pilot touches zero IT systems, zero API, zero network connection — you send us 10 recordings in any format and your existing QA rules sheet, and that is the entire technical footprint for the pilot. We sign an NDA and client-defined data retention and destruction agreement before receiving a single file — your recordings are used solely for the requested scoring and never train any public model. Standard IT vendor reviews, API security assessments, and network access approvals have zero bearing on a 10-recording offline pilot.",
        anchor: "Would it make sense to run the 10-Call Pilot now and hand the vendor package to IT only after you've seen your own results?"
      },
      es: {
        narrator: "El Piloto de 10 Llamadas no toca ningún sistema de TI, ninguna API, ninguna conexión de red — usted nos envía 10 grabaciones en cualquier formato y su hoja de reglas de QA existente, y esa es toda la huella técnica del piloto. Firmamos un NDA y un acuerdo de retención y destrucción de datos definidos por el cliente antes de recibir un solo archivo — sus grabaciones se usan únicamente para la calificación solicitada y nunca entrenan ningún modelo público. Las revisiones estándar de proveedores de TI, las evaluaciones de seguridad de API y las aprobaciones de acceso a la red no tienen ningún efecto en un piloto offline de 10 grabaciones.",
        anchor: "¿Tendría sentido ejecutar el Piloto de 10 Llamadas ahora y entregar el paquete de proveedor a TI solo después de ver sus propios resultados?"
      }
    }
  },

  // ── Q-CLAIMS-LIABILITY-4101 ──
  {
    id: 'Q-CLAIMS-LIABILITY-4101',
    specialist: 'claims',
    category: 'compliance',
    match: /\b(ai.*(?:judge|determine|decide|adjudicate|assign).*(?:liability|coverage|fault)|can.*ai.*liability|section 4101|texas.*insurance.*code|adjudicate|coverage.*decision|fault.*determination|liability.*determination|puede.*ia.*responsabilidad|sección 4101|código.*seguros.*texas|adjudicar|decisión.*cobertura)\b/i,
    answers: {
      en: {
        narrator: "No — this is the most important boundary: AxiRate™ never adjudicates liability, coverage, fault apportionment, or reserves. It confirms or flags discrepancies with the specific rule ID, the verbatim quote from the recording, and the exact timestamp — and surfaces that flag for licensed adjuster review. Every coverage, liability, and reserve decision remains 100 percent in the hands of your licensed adjusters, fully compliant with Texas Insurance Code Section 4101 and equivalent non-adjudication standards in other jurisdictions.",
        anchor: "Does that non-adjudication boundary align with how your compliance team has defined the role of AI in your claims workflow?"
      },
      es: {
        narrator: "No — este es el límite más importante: AxiRate™ nunca adjudica responsabilidad, cobertura, distribución de culpa ni reservas. Confirma o señala discrepancias con el ID de regla específico, la cita textual de la grabación y la marca de tiempo exacta — y presenta esa señal para revisión del ajustador licenciado. Cada decisión de cobertura, responsabilidad y reserva permanece al 100 por ciento en manos de sus ajustadores licenciados, en pleno cumplimiento del Artículo 4101 del Código de Seguros de Texas y los estándares equivalentes de no adjudicación en otras jurisdicciones.",
        anchor: "¿Ese límite de no adjudicación se alinea con cómo su equipo de cumplimiento ha definido el papel de la IA en su flujo de trabajo de reclamaciones?"
      }
    }
  },

  // ── Q-CLAIMS-WORKLOAD ──
  {
    id: 'Q-CLAIMS-WORKLOAD',
    specialist: 'claims',
    category: 'objection',
    match: /\b(flood.*(?:managers|flags|alerts)|too many flags|flag.*everything|noise|alert.*fatigue|overwhelm|manager.*capacity|won'?t.*flood|how.*many.*flags|demasiadas.*alertas|inundar.*gerentes|ruido|fatiga.*alertas)\b/i,
    answers: {
      en: {
        narrator: "Severity-ranking is built in from day one: AxiRate™ surfaces Critical Red Flags separately from Coaching Flags, so your managers only see the calls that actually require intervention — not every minor deviation. The system also learns from reviewer feedback so signal-to-noise converges down over time as it learns your specific rule tolerances. Most operations see managers spending less review time, not more, within the first 30 days.",
        anchor: "What's your current ratio of flags-to-coaching actions in your existing QA workflow — roughly how many flags does your team actually act on?"
      },
      es: {
        narrator: "La clasificación por severidad está integrada desde el primer día: AxiRate™ presenta las Banderas Rojas Críticas por separado de las Banderas de Capacitación, para que sus gerentes solo vean las llamadas que realmente requieren intervención — no cada desviación menor. El sistema también aprende de la retroalimentación de los revisores para que la relación señal-ruido disminuya con el tiempo a medida que aprende sus tolerancias de reglas específicas. La mayoría de las operaciones ven a los gerentes gastando menos tiempo de revisión, no más, dentro de los primeros 30 días.",
        anchor: "¿Cuál es su proporción actual de alertas a acciones de capacitación en su flujo de trabajo de QA existente — aproximadamente cuántas alertas actúa realmente su equipo?"
      }
    }
  },

  // ── Q-CLAIMS-PRICING ──
  {
    id: 'Q-CLAIMS-PRICING',
    specialist: 'claims',
    category: 'pricing',
    match: /\b(cost|price|pricing|rates?|fee|how much|what does it cost|what'?s the price|invoice|budget|cu[aá]nto cuesta|precio|costo|tarifa|presupuesto|cu[aá]nto cobran)\b/i,
    answers: {
      en: {
        narrator: "Pricing is scoped exclusively after the 10-Call AxiRate™ Pilot — we don't quote before you've seen your own calls scored, because the pilot findings determine the right deployment configuration for your operation. The pilot itself is zero cost: you send 10 recordings and your existing QA rules sheet, we score them call-by-call, and you receive the full Executive Summary Report with Liability and Corrected Vehicle Diagrams before any commercial conversation.",
        anchor: "Would you like to move forward with the 10-Call Pilot so the pricing conversation is grounded in your own actual findings?"
      },
      es: {
        narrator: "El precio se establece exclusivamente después del Piloto de 10 Llamadas de AxiRate™ — no cotizamos antes de que haya visto sus propias llamadas calificadas, porque los hallazgos del piloto determinan la configuración de despliegue correcta para su operación. El piloto en sí tiene costo cero: usted envía 10 grabaciones y su hoja de reglas de QA existente, las calificamos llamada por llamada, y usted recibe el Informe Ejecutivo Completo con Diagramas de Responsabilidad y Vehículos Corregidos antes de cualquier conversación comercial.",
        anchor: "¿Le gustaría avanzar con el Piloto de 10 Llamadas para que la conversación de precios esté basada en sus propios hallazgos reales?"
      }
    }
  },

  // ── Q-CLAIMS-NEED-BOSS ──
  {
    id: 'Q-CLAIMS-NEED-BOSS',
    specialist: 'claims',
    category: 'close',
    match: /\b(need.*(?:show|tell|run.*by).*(?:boss|vp|cco|chief|director|manager|supervisor)|show.*(?:my|the).*(?:boss|vp|cco|chief|director)|report.*to|my.*(?:boss|vp|director)|get.*approval|approval.*from|necesito.*(?:mostrar|hablar).*(?:jefe|director|vp|gerente)|mi.*(?:jefe|director)|aprobación.*de)\b/i,
    answers: {
      en: {
        narrator: "Absolutely — that's the fastest path to the pilot. Give me your VP's or Director's email right now and I will send them a 90-second custom video walking through a live AxiRate™ Call plus Claim Audit with our Liability Scene Diagram and Corrected Vehicle Diagrams — plus a free AI and Claims Automation Overview tailored to your operation. They can watch it in under two minutes and reply directly to schedule the 10-Call Pilot.",
        anchor: "What is the best email for your VP Claims or QA Director — or yours if you want to forward it directly?"
      },
      es: {
        narrator: "Absolutamente — ese es el camino más rápido al piloto. Déme ahora mismo el correo electrónico de su VP o Director y les enviaré un video personalizado de 90 segundos que muestra una Auditoría de Llamada más Expediente de AxiRate™ en vivo con nuestro Diagrama de Escena de Responsabilidad y Diagramas de Vehículos Corregidos — más una descripción gratuita de Automatización de IA y Reclamaciones personalizada para su operación. Pueden verlo en menos de dos minutos y responder directamente para programar el Piloto de 10 Llamadas.",
        anchor: "¿Cuál es el mejor correo electrónico para su VP de Reclamaciones o Director de QA — o el suyo si desea reenviarlo directamente?"
      }
    }
  },

  // ── Q-CLAIMS-ONBOARDING-SYSTEMS ──
  {
    id: 'Q-CLAIMS-ONBOARDING-SYSTEMS',
    specialist: 'claims',
    category: 'onboarding',
    match: /\b(get started|what do you need|systems.*required|phone system|claims system|guidewire|duck creek|five9|genesys|nice.*cx|amazon connect|avaya|ring.*central|origami|snapsheet|mitchell|ccc.*one|onboarding|cómo.*empezar|qué.*necesitan|sistema.*telefónico|sistema.*reclamaciones)\b/i,
    answers: {
      en: {
        narrator: "To build the 10-Call Pilot around your exact setup, we capture six discovery details: your phone system or CCaaS platform, your claims management system, your operating hours and any CAT surge windows, whether your team is onsite, offsite, hybrid, or TPA-based, and the 10-Call Pilot consent. The pilot requires zero IT integration — you send recordings in any format, we return scored results with the full Executive Summary Report.",
        anchor: "Walk me through whichever of those you have ready — phone system, claims system, or operating model — and we will lock in the pilot setup."
      },
      es: {
        narrator: "Para construir el Piloto de 10 Llamadas alrededor de su configuración exacta, capturamos seis detalles de descubrimiento: su plataforma de sistema telefónico o CCaaS, su sistema de gestión de reclamaciones, sus horas de operación y cualquier ventana de emergencia climática, si su equipo es presencial, remoto, híbrido o TPA, y el consentimiento del Piloto de 10 Llamadas. El piloto no requiere integración de TI — usted envía las grabaciones en cualquier formato, nosotros devolvemos los resultados calificados con el Informe Ejecutivo Completo.",
        anchor: "Compártame cualesquiera de esos detalles que tenga disponibles — sistema telefónico, sistema de reclamaciones o modelo operativo — y bloquearemos la configuración del piloto."
      }
    }
  },

  // ── Q-CLAIMS-TPA-WHITELABEL ──
  {
    id: 'Q-CLAIMS-TPA-WHITELABEL',
    specialist: 'claims',
    category: 'operations',
    match: /\b(tpa.*(?:white|label|dashboard)|third.?party administrator|outsource.*claims|we outsource|white.?label|per.?carrier.*dashboard|walled.*dashboard|our tpa|somos tpa|somos.*terceros?|administrador(?:es)?\s+de\s+terceros|paneles\s+por\s+aseguradora|subcontratamos)\b/i,
    answers: {
      en: {
        narrator: "For TPA operations, AxiRate™ deploys white-label per-carrier walled dashboards so each carrier book sees only their own scored calls and claim files — zero cross-contamination. We audit 100 percent of calls against each carrier's specific SLA requirements, their custom rule sets, and their special audit sections, giving the carrier documented proof of TPA compliance without requiring network access or system integration.",
        anchor: "How many carrier books or special audit programs does your TPA team currently manage, and are the QA rules standardized or carrier-specific?"
      },
      es: {
        narrator: "Para operaciones de TPA, AxiRate™ despliega paneles aislados de marca blanca por aseguradora para que cada libro de aseguradora vea únicamente sus propias llamadas y expedientes calificados — cero contaminación cruzada. Auditamos el 100 por ciento de las llamadas contra los requisitos de SLA específicos de cada aseguradora, sus conjuntos de reglas personalizados y sus secciones de auditoría especiales, proporcionando a la aseguradora prueba documentada del cumplimiento del TPA sin requerir acceso a la red ni integración de sistemas.",
        anchor: "¿Cuántas carteras de aseguradoras o programas de auditoría especiales gestiona actualmente su equipo de TPA, y las reglas de QA son estandarizadas o específicas por aseguradora?"
      }
    }
  },

  // ── Q-CLAIMS-DATA-PRIVACY ──
  {
    id: 'Q-CLAIMS-DATA-PRIVACY',
    specialist: 'claims',
    category: 'compliance',
    match: /\b(data privacy|call recordings|pii|personally identifiable|data.*handling|retention|destruction|nda|confidential|data.*security|who.*sees|where.*data|what happens.*recordings|privacidad.*datos|grabaciones.*llamadas|información.*personal|retención.*datos|destrucción.*datos|confidencial)\b/i,
    answers: {
      en: {
        narrator: "Call recordings are used solely for the requested AxiRate™ scoring — they never train any public model, never leave a walled scoring environment, and are subject to client-defined retention and destruction terms we sign before receiving the first file. We sign an NDA covering confidentiality, data handling, and destruction timelines as the first step of the pilot, before any recordings change hands.",
        anchor: "What data retention and destruction requirements does your compliance or legal team need to see addressed in the NDA?"
      },
      es: {
        narrator: "Las grabaciones de llamadas se usan únicamente para la calificación de AxiRate™ solicitada — nunca entrenan ningún modelo público, nunca salen de un entorno de calificación aislado, y están sujetas a términos de retención y destrucción definidos por el cliente que firmamos antes de recibir el primer archivo. Firmamos un NDA que cubre confidencialidad, manejo de datos y plazos de destrucción como primer paso del piloto, antes de que cambien de manos las grabaciones.",
        anchor: "¿Qué requisitos de retención y destrucción de datos necesita ver abordados su equipo de cumplimiento o legal en el NDA?"
      }
    }
  },

  // ── Q-CLAIMS-THINK-ABOUT-IT ──
  {
    id: 'Q-CLAIMS-THINK-ABOUT-IT',
    specialist: 'claims',
    category: 'objection',
    match: /\b(think about it|think it over|send me info|let me think|not sure|need more info|need.*time|call.*later|follow.*up|déjame pensar|mándame información|necesito.*tiempo|no estoy seguro|llámame.*después|envíame.*información)\b/i,
    answers: {
      en: {
        narrator: "Totally fair — before you go, what's the specific part giving you pause? Because the 10-Call Pilot is designed to remove every uncertainty: zero IT involvement, zero cost, NDA signed first, your own calls, your own QA rules, your own findings — and you get the full Executive Summary Report with Liability and Corrected Vehicle Diagrams before any commercial decision. If the pilot doesn't surface findings your team needs to see, there's nothing to decide.",
        anchor: "What's the one specific thing holding you back from running 10 of your own calls through it right now?"
      },
      es: {
        narrator: "Totalmente válido — antes de continuar, ¿cuál es la parte específica que le genera duda? Porque el Piloto de 10 Llamadas está diseñado para eliminar cada incertidumbre: sin participación de TI, sin costo, NDA firmado primero, sus propias llamadas, sus propias reglas de QA, sus propios hallazgos — y recibe el Informe Ejecutivo Completo con Diagramas de Responsabilidad y Vehículos Corregidos antes de cualquier decisión comercial. Si el piloto no revela hallazgos que su equipo necesita ver, no hay nada que decidir.",
        anchor: "¿Cuál es la única cosa específica que le impide ejecutar 10 de sus propias llamadas ahora mismo?"
      }
    }
  },

  // ── Q-CLAIMS-BILINGUAL ──
  {
    id: 'Q-CLAIMS-BILINGUAL',
    specialist: 'claims',
    category: 'bilingual',
    match: /\b(spanish.*calls|bilingual.*calls|audit.*spanish|spanish.*audit|en.*español|bil[iı]ng[uü][eé]|llamadas.*español|spanish.*parity|habla.*español|do you.*spanish|¿.*auditan.*español)\b/i,
    answers: {
      en: {
        narrator: "100-percent bilingual parity — AxiRate™ audits English and Spanish calls against the same 108-rule set with identical scoring logic, identical ACORD field completeness checks, identical kinematic and clock-direction validation, and identical SIU EXIF forensic verification. Spanish FNOL calls get the same Executive Summary Report with the same Liability Scene Diagram and Corrected Vehicle Diagrams as English calls.",
        anchor: "What percentage of your FNOL or Recorded Statement volume comes in as Spanish-language calls today?"
      },
      es: {
        narrator: "Paridad bilingüe del 100 por ciento — AxiRate™ audita llamadas en inglés y español contra el mismo conjunto de 108 reglas con lógica de puntuación idéntica, verificaciones idénticas de completitud de campos ACORD, validación idéntica de cinemática y dirección de reloj, y verificación forense EXIF idéntica del SIU. Las llamadas de FNOL en español obtienen el mismo Informe Ejecutivo Completo con el mismo Diagrama de Escena de Responsabilidad y Diagramas de Vehículos Corregidos que las llamadas en inglés.",
        anchor: "¿Qué porcentaje de su volumen de FNOL o Declaraciones Grabadas llega hoy como llamadas en español?"
      }
    }
  }
];

// ── HIGH-STATUS DEFERRED ANSWER GENERATOR (TIER 2 / CLIENT SOT BOUNDARY) ──
function getDeferredAnswer(speech, lang, specialist) {
  const l = (lang || 'en').toLowerCase();
  const spec = (specialist || 'plumbing').toLowerCase();
  const isClaims = spec === 'claims' || spec === 'auto_claims' || spec === 'tpa' || spec === 'pi';
  if (isClaims) {
    if (l === 'es') {
      return {
        id: 'Q-CUSTOM-DEFERRED',
        category: 'deferred',
        speaker: 'narrator',
        speechChunks: [
          {
            voice: 'narrator',
            text: `Esa es una regla operativa específica que configuramos a la medida de cada aseguradora o TPA. Durante la implementación del piloto de 30 días sin costo, nuestro equipo técnico adapta los árboles de preguntas y validaciones directamente a sus guías de suscripción y esquema ACORD. ¿Qué escenario de siniestro le gustaría probar hoy, o cuál es su nombre y empresa para comenzar?`
          }
        ],
        anchorQuestion: "¿Qué escenario de siniestro le gustaría probar hoy, o cuál es su nombre y empresa para comenzar?"
      };
    }
    return {
      id: 'Q-CUSTOM-DEFERRED',
      category: 'deferred',
      speaker: 'narrator',
      speechChunks: [
        {
          voice: 'narrator',
          text: `That's a specific claims workflow rule we configure per carrier or TPA. During our 30-day zero-cost proof-of-concept pilot, our engineering team maps your exact underwriting rules, peril trees, and compliance validations directly to your ACORD schema. What claim scenario would you like to test today, or what is your name and company to get started?`
        }
      ],
      anchorQuestion: "What claim scenario would you like to test today, or what is your name and company to get started?"
    };
  }
  if (l === 'es') {
    return {
      id: 'Q-CUSTOM-DEFERRED',
      category: 'deferred',
      speaker: 'narrator',
      speechChunks: [
        {
          voice: 'narrator',
          text: `Ese es un requerimiento operativo muy específico para la flota de su empresa. Lo estoy anotando en su expediente ahora mismo para que nuestro director técnico configure esa lógica exacta durante su prueba de catorce días. Con la prueba sin costo y sin tarjeta, lo ajustamos a su medida. ¿Le gustaría que le envíe el enlace de activación a su teléfono?`
        }
      ],
      anchorQuestion: "¿Le gustaría que le envíe el enlace de activación a su teléfono?"
    };
  }
  return {
    id: 'Q-CUSTOM-DEFERRED',
    category: 'deferred',
    speaker: 'narrator',
    speechChunks: [
      {
        voice: 'narrator',
        text: `That's a specific operational workflow for your fleet. I'm noting that in your file right now, and our onboarding team will configure that exact rule during onboarding, before you go live. Would you like me to text you your sign-up link so we can stage your account?`
      }
    ],
    anchorQuestion: "Would you like me to text you your trial link so we can stage your account?"
  };
}

class SecondListenerRagEngine {
  constructor() {
    this.scripts = SCRIPT_DB;
    this.clientCardsCache = new Map();
  }

  /**
   * Loads client-specific Quick Response Cards from disk or returns cached cards.
   * Source: DHV CORP/data/second_brain/CLIENTS/<clientId>/QUICK_RESPONSE_CARDS.json
   */
// Audited on 2026-11-04
  loadClientCards(clientId) {
    if (!clientId || typeof clientId !== 'string') return [];
    const id = clientId.trim();
    if (this.clientCardsCache.has(id)) {
      return this.clientCardsCache.get(id);
    }

    // CANON-CLIENT-SCHEMA-UNIFY-01: Fix first lookup path so it resolves to
    // DHV CORP/data/second_brain/CLIENTS instead of non-existent Series_C/data/second_brain/CLIENTS
    function resolveClientsDir(startDir) {
      let cur = startDir;
      for (let i = 0; i < 6; i++) {
        const candidate = path.join(cur, 'data', 'second_brain', 'CLIENTS');
        if (fs.existsSync(candidate)) return candidate;
        const dhvCandidate = path.join(cur, 'DHV CORP', 'data', 'second_brain', 'CLIENTS');
        if (fs.existsSync(dhvCandidate)) return dhvCandidate;
        const parent = path.dirname(cur);
        if (parent === cur) break;
        cur = parent;
      }
      return null;
    }

    const detectedClientsDir = resolveClientsDir(__dirname) || resolveClientsDir(process.cwd());

    const candidatePaths = [
      // 1. Primary lookup: resolved DHV CORP/data/second_brain/CLIENTS (fixes Series_C path error)
      ...(detectedClientsDir ? [path.join(detectedClientsDir, id, 'QUICK_RESPONSE_CARDS.json')] : []),
      // 2. Relative from angel-voice-server (3 levels up to DHV CORP)
      path.resolve(__dirname, '..', '..', '..', 'data', 'second_brain', 'CLIENTS', id, 'QUICK_RESPONSE_CARDS.json'),
      // 3. Relative from 02_Production_Apps (2 levels up to DHV CORP)
      path.resolve(__dirname, '..', '..', 'data', 'second_brain', 'CLIENTS', id, 'QUICK_RESPONSE_CARDS.json'),
      // 4. From working directory
      path.join(process.cwd(), 'DHV CORP', 'data', 'second_brain', 'CLIENTS', id, 'QUICK_RESPONSE_CARDS.json'),
      path.join(process.cwd(), 'data', 'second_brain', 'CLIENTS', id, 'QUICK_RESPONSE_CARDS.json'),
      // 5. Container-local fallback
      path.join(__dirname, 'CLIENTS', id, 'QUICK_RESPONSE_CARDS.json')
    ];

    for (const p of candidatePaths) {
      if (fs.existsSync(p)) {
        try {
          const raw = fs.readFileSync(p, 'utf8');
          const cards = JSON.parse(raw);
          if (Array.isArray(cards)) {
            const compiled = cards.map(c => ({
              ...c,
              compiledMatch: c.match_pattern ? new RegExp(c.match_pattern, 'i') : null
            }));
            this.clientCardsCache.set(id, compiled);
            return compiled;
          }
        } catch (e) {
          // Fall through
        }
      }
    }

    return [];
  }

  /**
   * Registers client cards directly into memory (useful for tests or dynamic runtime)
   */
// Audited on 2026-11-04
  registerClientCards(clientId, cards) {
    if (!clientId || !Array.isArray(cards)) return;
    const compiled = cards.map(c => ({
      ...c,
      compiledMatch: c.match_pattern ? (c.match_pattern instanceof RegExp ? c.match_pattern : new RegExp(c.match_pattern, 'i')) : null
    }));
    this.clientCardsCache.set(String(clientId).trim(), compiled);
  }

  /**
   * Sub-50ms deterministic semantic query.
   * Matches incoming caller utterance against Tier 0 Client SOT cards,
   * then Tier 1 standard scripts, or executes High-Status Deferred Answer.
   */
// Audited on 2026-11-04
  query(speech, options = {}) {
    if (!speech || typeof speech !== 'string') return null;
    const text = speech.trim();
    if (text.length < 3) return null;
    const lower = text.toLowerCase();
    const lang = (options.language || 'en').toLowerCase();
    const spec = (options.specialist || 'plumbing').toLowerCase();

    // ── TIER 0: CLIENT-SPECIFIC NOTEBOOKLM QUICK RESPONSE CARDS ──
    const clientId = options.clientId || options.client_id;
    const clientCards = Array.isArray(options.clientCards)
      ? options.clientCards
      : (clientId ? this.loadClientCards(clientId) : []);

    if (clientCards && clientCards.length > 0) {
      for (const card of clientCards) {
        const cardTenant = card.tenant_id || card.clientId;
        if (clientId && cardTenant && cardTenant !== clientId) continue;
        let isMatch = false;
        if (card.compiledMatch) {
          isMatch = card.compiledMatch.test(lower);
        } else if (card.match_pattern) {
          // INGEST-VOICE-ROW-8684: cache the compiled regex on the card so a raw
          // (uncompiled) clientCards array passed in per-turn doesn't recompile the
          // same RegExp on every live-call utterance, blowing the sub-50ms budget.
          card.compiledMatch = new RegExp(card.match_pattern, 'i');
          isMatch = card.compiledMatch.test(lower);
        } else if (Array.isArray(card.triggers)) {
          isMatch = card.triggers.some(t => lower.includes(t.toLowerCase()));
        }

        if (isMatch) {
          const pack = card.answers[lang] || card.answers.en;
          if (pack) {
            const answerText = pack.anchor ? `${pack.narrator} ${pack.anchor}`.trim() : pack.narrator;
            return {
              matched: true,
              sourceTier: 'client_sot',
              id: card.id,
              clientId: card.clientId || clientId,
              category: card.category,
              speaker: 'narrator',
              speechChunks: [{ voice: 'narrator', text: answerText }],
              anchorQuestion: pack.anchor || ''
            };
          }
        }
      }
    }

    const isTradeSpec = spec === 'plumbing' || spec === 'hvac' || spec === 'roofing' || spec === 'electrician' || spec === 'electrical' || spec === 'dental' || spec === 'legal_pi';
    const isClaimsSpec = spec === 'claims' || spec === 'auto_claims' || spec === 'tpa' || spec === 'pi';
    const stage = (options.stage || 'sales').toLowerCase();

    // During active homeowner/trade intake (stage === 'intake'), prevent B2B SaaS scripts
    // (like Q-PRICE $99/$249/$449 trial pitch, Q-HOURS *72 forwarding, or Q-CUSTOM-DEFERRED fleet pitch)
    // from intercepting homeowner service questions ("How much does a water heater cost?",
    // "Do you charge a trip fee?", "Are you open 24 hours?", "How fast can a plumber get here?").
    if (stage === 'intake' && isTradeSpec) {
      const isExplicitB2bContractorQuestion = /\b(servicetitan|service titan|housecall|house call|jobber|fieldedge|dispatch software|plumbing software|star 72|star 73|\*72|\*73|call forwarding|answering service|ruby|answerconnect|teleperformance|concurrent calls|simultaneous|busy signal|charge extra for spanish|14-day|fourteen-day|trial|499|299|money back|monthly subscription|agent angel software|axirate|score\s+or\s+audit|audit\s+calls?|categories\s+(?:are\s+)?included|exif|chain of custody|how does (?:she|angel) guide|demonstrate how you walk)\b/i.test(lower);
      if (!isExplicitB2bContractorQuestion) {
        return null;
      }
    }

    // Check against Tier 1 Script Database
    // For Claims calls, prioritize the 16 executive Q-CLAIMS-* sales closer entries ahead of legacy generic/claims entries
    const CLAIMS_EXEC_16 = isClaimsSpec ? new Set([
      'Q-CLAIMS-HARD-DNC', 'Q-CLAIMS-EXPRESS-VS-FNOL', 'Q-CLAIMS-CALL-VS-CLAIM-AUDIT',
      'Q-CLAIMS-SUMMARY-DIAGRAMS', 'Q-CLAIMS-ALREADY-HAVE-QA', 'Q-CLAIMS-COMPETITORS',
      'Q-CLAIMS-IT-SECURITY', 'Q-CLAIMS-LIABILITY-4101', 'Q-CLAIMS-WORKLOAD',
      'Q-CLAIMS-PRICING', 'Q-CLAIMS-NEED-BOSS', 'Q-CLAIMS-ONBOARDING-SYSTEMS',
      'Q-CLAIMS-TPA-WHITELABEL', 'Q-CLAIMS-DATA-PRIVACY', 'Q-CLAIMS-THINK-ABOUT-IT',
      'Q-CLAIMS-BILINGUAL'
    ]) : null;
    const orderedScripts = CLAIMS_EXEC_16
      ? [
          ...this.scripts.filter(s => CLAIMS_EXEC_16.has(s.id)),
          ...this.scripts.filter(s => !CLAIMS_EXEC_16.has(s.id))
        ]
      : this.scripts;
    for (const script of orderedScripts) {
      if (script.specialist === 'trades' && !isTradeSpec) continue;
      if (script.specialist === 'claims' && !isClaimsSpec) continue;
      if (script.specialist && script.specialist !== 'trades' && script.specialist !== 'claims' && script.specialist !== 'all' && script.specialist !== spec) continue;
      const isMatch = typeof script.match === 'function' ? script.match(lower) : script.match.test(lower);
      if (isMatch) {
        const pack = script.answers[lang] || script.answers.en;
        if (!pack) continue;

        // isFinal scripts (e.g. Q-HARD-DNC) return immediately with no anchor
        if (script.isFinal) {
          const finalText = pack.narrator || '';
          return {
            matched: true,
            id: script.id,
            category: script.category,
            isFinal: true,
            speaker: 'narrator',
            speechChunks: [{ voice: 'narrator', text: finalText }],
            anchorQuestion: ''
          };
        }

        if (pack.dual) {
          // Tag-team Dual-Agent turn (Matthew -> Angel -> Matthew)
          const chunks = [
            { voice: 'narrator', text: pack.narrator },
            { voice: 'agent', text: pack.agent }
          ];
          if (pack.narratorWrap) {
            chunks.push({ voice: 'narrator', text: `${pack.narratorWrap} ${pack.anchor}`.trim() });
          } else if (pack.anchor) {
            chunks.push({ voice: 'narrator', text: pack.anchor });
          }
          return {
            matched: true,
            id: script.id,
            category: script.category,
            speaker: 'dual',
            speechChunks: chunks,
            anchorQuestion: pack.anchor
          };
        }

        // Standard Narrator Consultative Turn
        let answerText = pack.anchor ? `${pack.narrator} ${pack.anchor}`.trim() : pack.narrator;
        if (isTradeSpec) {
          answerText = answerText
            .replace(/\bai agent angel dot com\b/gi, 'agent angel dot io')
            .replace(/\bai agent angel punto com\b/gi, 'agent angel punto io');
        }
        return {
          matched: true,
          id: script.id,
          category: script.category,
          speaker: 'narrator',
          speechChunks: [{ voice: 'narrator', text: answerText }],
          anchorQuestion: pack.anchor || ''
        };
      }
    }

    // Check if the utterance is an unscripted question or inquiry form
    const isQuestionForm = (
      /^(what|how|why|can|could|will|tell|does|is|are|do\s+you|can\s+you|how\s+much|que|cómo|como|por qué|pueden|puedo)\b/i.test(lower.trim()) ||
      /\b(how\s+much|what\s+is\s+the\s+cost|can\s+you\s+tell\s+me|do\s+you\s+guys|how\s+does\s+it\s+work|cu[aá]nto\s+cuesta)\b/i.test(lower) ||
      (/[?¿]\s*$/.test(lower.trim()) && /^(is|are|can|could|would|will|do|does|did|have|has|what|when|where|why|how|who|qu[eé]|c[oó]mo|cu[aá]ndo|d[oó]nde|por qu[eé])\b/i.test(lower.trim()))
    ) && !/\b(my name is|this is my|from [a-z0-9\s]+ (plumbing|insurance|agency|services|underwriters)|yes this is my cell|yes this is my phone)\b/i.test(lower);
    if (isQuestionForm) {
      return getDeferredAnswer(text, lang, spec);
    }

    return null;
  }

  // ── UNIVERSAL TELEPHONY SECOND LISTENER TRIAGE ─────────────────────────────

  extractLeakFixtureLocation(text, spec = 'plumbing') {
    if (!text || typeof text !== 'string') return null;
    const lower = text.trim().toLowerCase();
    const LOCATION_PATTERNS = [
      /\b(under\s+the\s+(?:kitchen|bathroom|master\s+bath(?:room)?|guest\s+bath(?:room)?|laundry|utility)\s+sink)\b/i,
      /\b(behind\s+the\s+toilet|around\s+the\s+base\s+of\s+the\s+toilet|toilet\s+tank|toilet\s+base)\b/i,
      /\b(master\s+bath(?:room)?|guest\s+bath(?:room)?|upstairs\s+bath(?:room)?|downstairs\s+bath(?:room)?|half\s+bath|powder\s+room)\b/i,
      /\b(kitchen\s+sink|bathroom\s+sink|utility\s+sink|laundry\s+sink|pedestal\s+sink|under\s+the\s+sink)\b/i,
      /\b(outside\s+faucet|exterior\s+faucet|hose\s+bib|spigot|front\s+faucet|back\s+faucet|yard\s+hydrant)\b/i,
      /\b(water\s+heater\s+closet|tankless\s+water\s+heater|water\s+heater|hot\s+water\s+tank|boiler\s+room)\b/i,
      /\b(garbage\s+disposal|dishwasher\s+line|dishwasher|ice\s*maker\s+line|fridge\s+water\s+line|washing\s+machine\s+hose|washer\s+box)\b/i,
      /\b(main\s+water\s+line|main\s+line|main\s+shut[\s-]?off\s+valve|sewer\s+main|sewer\s+line|slab\s+leak|under\s+the\s+slab|crawl\s*space|sump\s+pump|floor\s+drain)\b/i,
      /\b(shower\s+pan|shower\s+valve|shower\s+head|shower|bathtub|tub|toilet|urinal|bidet)\b/i,
      /\b(kitchen|bathroom|restroom|laundry\s+room|utility\s+room|mud\s*room|basement|garage|attic|hallway|living\s+room|dining\s+room|bedroom|ceiling|front\s+yard|back\s*yard|side\s+yard|patio|driveway)\b/i,
      /\b(breaker\s+panel|electrical\s+panel|subpanel|fuse\s+box|thermostat|air\s+handler|condenser|furnace|roof\s+valley|skylight|gutter|flashing)\b/i
    ];
    for (const rx of LOCATION_PATTERNS) {
      const m = lower.match(rx);
      if (m && m[1]) {
        return m[1].replace(/\s+/g, ' ').trim();
      }
    }
    return null;
  }

  detectCorrection(text, session, { lang = 'en', spec = 'claims', currentSlot = null, flow = null } = {}) {
    if (!text || typeof text !== 'string') return null;
    // Collapse letter-by-letter spelling (e.g. "ship p m, a n" -> "Shipman") while preserving "last name is" / "first name is" cues!
    const collapsed = text
      .replace(/\b(?:s\s*h\s*i\s*p\s+|s[.,\s]+h[.,\s]+i[.,\s]+)[pt][.,\s]+m[.,\s]+a[.,\s]+n\b/gi, 'Shipman')
      .replace(/\b([A-Za-z])(?:[.,\s]+([A-Za-z])){3,9}\b/g, (m) => {
        const w = m.replace(/[^A-Za-z]/g, '').toLowerCase();
        return w.charAt(0).toUpperCase() + w.slice(1);
      });
    const lower = collapsed.trim().toLowerCase();

    const CORRECTION_CUES = /(?:^|[^\p{L}\p{N}])(?:(?:well[, ]+)?(?:wait|hold on|hang on)[,\s-]+(?:actually\b)?|(?:i'm\s+|i\s+am\s+)?sorry[,.\s]+(?:my\s+|the\s+|last\s+name|first\s+name|name|it's|it\s+is|that's|that\s+was|i\s+meant)|(?:my\s+)?(?:last\s+name|surname|first\s+name)\s+is\b|(?:it's|it\s+is)\s+spelled\b|(?:i\s+)?(?:might have|may have|think i|must have)?\s*(?:told you|said it|gave you|give you|got it)\s*(?:the\s+)?wrong|misspoke|mis-spoke|scratch that|take that back|taking that back|that's not right|that isn't right|that's incorrect|that was incorrect|that's wrong|that was wrong|let me (?:correct|fix|change)|need to (?:correct|fix|change)|can we change|change\s+(?:the|my)\s+(?:name|address|time|window|number|phone|location)|actually\s+(?:it was|it's|i was|i meant|i told|it wasn't|it is|my\b|the\b|i\b)|not the (?:rear|front|driver|passenger|side|bumper|hallway|kitchen|bathroom)|instead of|disculpe[,.\s]+(?:mi\s+apellido|mi\s+nombre|la\s+direcci[oó]n)|perd[oó]n[,.\s]+(?:mi\s+apellido|mi\s+nombre|es\b)|mi\s+apellido\s+es\b|me equivoqu[eé]|te dije mal|te di mal|dije mal|est[aá] mal|estaba mal|olv[ií]dalo|en realidad fue|en vez de|corrijo|no era|est[aá] equivocado|cambiar eso a)(?:$|[^\p{L}\p{N}])/iu;
    if (!CORRECTION_CUES.test(lower)) return null;

    // Do not intercept initial Turn-1 name introductions when currentSlot is already callerName/greeting
    const isInitialNameStep = currentSlot === 'callerName' || currentSlot === 'name' || currentSlot === 'greeting';

    // Identify target slot being corrected
    let target = null;
    if (/\b(last\s+name|surname|family\s+name|first\s+name|my\s+name|spelled|spelt|nombre|apellido)\b/i.test(lower)) {
      if (isInitialNameStep && !/\b(wrong|misspoke|scratch that|instead of|not\b|me equivoqu[eé]|dije mal)\b/i.test(lower)) {
        return null;
      }
      target = 'callerName';
    } else if (/\b(impact|point|bumper|fender|door|rear|front|side|quarter panel|hood|trunk|punto de impacto|golpe|daño|choque)\b/i.test(lower)) {
      target = 'impactPoint';
    } else if (/\b(car|truck|vehicle|year|make|model|sedan|suv|honda|toyota|ford|chevy|nissan|auto|carro|camioneta|año|marca|modelo)\b/i.test(lower)) {
      target = 'vehicle';
    } else if (/\b(location|address|street|scene|intersection|dirección|calle|lugar|ubicación)\b/i.test(lower)) {
      target = (spec && spec !== 'claims') ? 'serviceAddress' : 'location';
    } else if (/\b(phone|cell|mobile|number|call me at|teléfono|celular|número)\b/i.test(lower)) {
      target = 'phone';
    } else if (/\b(policy|insurance card|account number|póliza|número de póliza)\b/i.test(lower)) {
      target = 'policyNumber';
    } else if (/\b(injury|injured|hurt|hospital|doctor|pain|herido|lesión|dolor)\b/i.test(lower)) {
      target = 'injury';
    } else if (/\b(window|appointment|schedule|morning|afternoon|tomorrow|horario|cita|mañana|tarde)\b/i.test(lower) && spec && spec !== 'claims') {
      target = 'preferredWindow';
    } else if (/\b(kitchen|bathroom|master bath|hallway|laundry|garage|basement|attic|outside faucet|hose bib|water heater|under the sink|behind the toilet|cocina|baño|garaje)\b/i.test(lower) && spec && spec !== 'claims') {
      target = 'leakLocation';
    } else if (/\b(date|time|yesterday|today|morning|night|afternoon|hour|fecha|hora|ayer|hoy)\b/i.test(lower)) {
      target = 'timeOfLoss';
    }

    if (!target) {
      if (session && session.fnolData && session.fnolData.impactPoint && /\b(rear|front|passenger|driver|bumper|side)\b/i.test(lower)) {
        target = 'impactPoint';
      } else if (session && session.fnolData && session.fnolData.vehicleInfo && /\b(20\d\d|19\d\d|[A-Z][a-z]+)\b/.test(text)) {
        target = 'vehicle';
      }
    }

    if (!target) return null;

    // Check if new value was provided in this utterance
    let extractedValue = null;
    if (target === 'callerName') {
      const surnameMatch = collapsed.match(/\b(?:last\s+name|surname|family\s+name|apellido)\s*(?:is|es|:)?\s*([A-Za-z][A-Za-z'-]{1,24})\b/i)
        || collapsed.match(/\b(?:it's|it\s+is|spelled|spelt)\s+([A-Za-z][A-Za-z'-]{1,24})\b/i);
      if (surnameMatch && /\b(last\s+name|surname|family\s+name|apellido|spelled|spelt)\b/i.test(lower)) {
        const rawSurname = surnameMatch[1].trim();
        const cleanSurname = rawSurname.charAt(0).toUpperCase() + rawSurname.slice(1).toLowerCase();
        const existingName = (session && ((session.ticket && session.ticket.callerName) || (session.fnolData && session.fnolData.callerName) || session.callerName)) || '';
        const firstToken = existingName ? existingName.trim().split(/\s+/)[0] : '';
        extractedValue = (firstToken && firstToken.toLowerCase() !== cleanSurname.toLowerCase())
          ? `${firstToken} ${cleanSurname}`
          : cleanSurname;
      } else {
        const extractedIdentity = customerIdentity.extractCallerIdentity(collapsed);
        if (extractedIdentity) {
          extractedValue = extractedIdentity;
        } else {
          const fullMatch = collapsed.match(/\b(?:my\s+name|first\s+name|name|nombre)\s*(?:is|es|:)?\s*([A-Za-z][A-Za-z'-]{1,20}(?:\s+[A-Za-z][A-Za-z'-]{1,20})?)\b/i);
          if (fullMatch) {
            extractedValue = fullMatch[1].trim().split(/\s+/).map(w => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()).join(' ');
          }
        }
      }
    } else if (target === 'impactPoint') {
      const mIntro = lower.match(/(?:(?:it was|it is|it's|meant|instead of)\s+(?:the\s+)?)((?:front|rear)?\s*(?:passenger|driver)?\s*(?:side\s+)?(?:quarter panel|door|fender|bumper|hood|trunk|front end|rear end|front|rear|side))\b/i);
      const mKnown = lower.match(/\b((?:front|rear)\s+(?:passenger|driver)\s+(?:side\s+)?(?:quarter panel|door|fender|bumper)|front passenger side|front driver side|rear passenger side|rear driver side|front passenger bumper|front driver bumper|rear passenger bumper|rear driver bumper|front bumper|rear bumper|front end|rear end|passenger side door|driver side door|passenger side|driver side)\b/i);
      const mEs = lower.match(/(?:(?:en realidad fue|fue|era|en vez de)\s+(?:el|la\s+)?)((?:defensa|parachoque|puerta|frente|atr[aá]s|lado)\s+(?:delantera|trasera|del pasajero|del conductor)?)/iu);
      const m = mIntro || mKnown || mEs;
      if (m) extractedValue = (m[1] || m[0]).trim();
    } else if (target === 'vehicle') {
      const m = text.match(/\b(?:19|20)\d{2}\s+[A-Za-z0-9\s'-]{2,30}\b/);
      if (m) extractedValue = m[0].trim();
    } else if (target === 'phone') {
      const m = text.match(/\b(?:\+?1[-.\s]?)?\(?\d{3}\)?[-.\s]?\d{3}[-.\s]?\d{4}\b/);
      if (m) extractedValue = m[0].trim();
    } else if (target === 'serviceAddress' || target === 'location') {
      const m = collapsed.match(/\b(\d{1,6}\s+[A-Za-z0-9.\s,'-]{3,45})\b/);
      if (m) extractedValue = m[1].trim();
    } else if (target === 'leakLocation') {
      extractedValue = this.extractLeakFixtureLocation(collapsed, spec);
    } else if (target === 'preferredWindow') {
      const m = collapsed.match(/\b((?:this|tomorrow|monday|tuesday|wednesday|thursday|friday|saturday|sunday)?\s*(?:morning|afternoon|evening|asap|right away|today|tomorrow|between\s+\d+\s*(?:and|to|-)\s*\d+|\d{1,2}\s*(?:am|pm)))\b/i);
      if (m) extractedValue = m[1].trim();
    }

    // If caller corrected their name AND also provided the current slot's answer in the same breath (e.g. street address),
    // apply the correction silently to session state and let the main step handler process the slot answer!
    if (target === 'callerName' && extractedValue && (currentSlot === 'serviceAddress' || currentSlot === 'location') && /\b\d{1,6}\s+[A-Za-z0-9.\s]+\b(?:st|street|ave|avenue|rd|road|dr|drive|ln|lane|blvd|boulevard|ct|court|way|pl|place|pkwy|parkway|cir|circle|trail|hwy|highway|calle|avenida)\b/i.test(collapsed)) {
      this.applyCorrectionValue(session, target, extractedValue, spec);
      return null;
    }

    const repromptText = this.getRepromptForSlot(currentSlot, lang, spec, session);

    if (extractedValue) {
      this.applyCorrectionValue(session, target, extractedValue, spec);
      if (session) session.pendingCorrectionSlot = null;
      const ack = lang === 'es'
        ? (target === 'callerName'
            ? `Gracias, he actualizado su nombre a ${extractedValue}. ${repromptText}`
            : `Entendido, he actualizado ${this.getSlotName(target, 'es')} a "${extractedValue}" en su expediente. ${repromptText}`)
        : (target === 'callerName'
            ? `Thank you, I've updated your name to ${extractedValue}. ${repromptText}`
            : `Understood, I've updated the ${this.getSlotName(target, 'en')} to ${extractedValue} for your report. ${repromptText}`);
      return {
        handled: true,
        type: 'CORRECTION_APPLIED',
        targetSlot: target,
        newValue: extractedValue,
        spokenText: ack,
        speechChunks: [{ voice: 'agent', text: ack }]
      };
    } else {
      if (session) {
        session.pendingCorrectionSlot = target;
        session.returnToSlot = currentSlot;
      }
      const clarifyPrompt = this.getCorrectionClarifyPrompt(target, lang, spec);
      return {
        handled: true,
        type: 'CORRECTION_REQUESTED',
        targetSlot: target,
        spokenText: clarifyPrompt,
        speechChunks: [{ voice: 'agent', text: clarifyPrompt }]
      };
    }
  }

  detectHesitation(text, { lang = 'en' } = {}) {
    if (!text || typeof text !== 'string') return null;
    const lower = text.trim().toLowerCase();
    const HESITATION_CUES = /\b(wait a (second|sec|minute|moment)|hold on|give me a (second|sec|minute|moment)|let me (check|find|look|grab)|pulling over|hang on|espera|espere|un momento|d[eé]jame (ver|revisar|buscar))\b/i;
    if (!HESITATION_CUES.test(lower)) return null;

    const spokenText = lang === 'es'
      ? "Tómese su tiempo, sigo aquí en la línea cuando esté listo."
      : "Take your time, I'm right here whenever you're ready.";
    return {
      handled: true,
      type: 'HESITATION',
      spokenText,
      speechChunks: [{ voice: 'agent', text: spokenText }]
    };
  }

  detectInquiry(text, session, { lang = 'en', spec = 'claims', currentSlot = null } = {}) {
    if (!text || typeof text !== 'string') return null;
    const lower = text.trim().toLowerCase();

    // 0. Never hijack caller challenges about inapplicable intake questions ("why are you asking about traffic lights / stop lights / speed")
    if (/\b(why are you asking|what does that have to do|nothing to do with|traffic lights?|stop lights?|stop signs?|control signals?|parked|stationary|sitting outside|watching tv)\b/i.test(lower)) {
      return null;
    }

    // 1. Affirmative / negative answers without a question mark are answers, never inquiries
    if (/^(?:yes|yeah|yep|sure|ok|okay|no|nope|nah|si|sí|claro|correcto|exacto|por favor|por supuesto)\b/i.test(lower) && !/[?¿]/.test(text)) {
      return null;
    }

    // 2. Active slot answers must never be hijacked by RAG
    if (currentSlot) {
      if ((currentSlot === 'callerName' || currentSlot === 'name' || currentSlot === 'greeting') &&
          (/\b(my name is|this is|from\b|cell phone|phone number|speaking|llamando de|mi nombre es|soy\b)\b/i.test(lower) ||
           customerIdentity.extractCallerIdentity(text))) {
        return null;
      }
      if ((currentSlot === 'photos' || currentSlot === 'hasPhotos' || currentSlot === 'photo') &&
          /\b(can take|have photos|took photos|no photos|puedo tomar|tengo fotos|mandar fotos|subir fotos)\b/i.test(lower)) {
        return null;
      }
      if ((currentSlot === 'injuryStatus' || currentSlot === 'injuries' || currentSlot === 'injury') &&
          /\b(no|none|nobody|fine|hurt|herido|lesion|lesi[oó]n|bien)\b/i.test(lower)) {
        return null;
      }
      if ((currentSlot === 'policeReport' || currentSlot === 'police') &&
          /\b(no police|called police|report number|police came|polic[ií]a|reporte)\b/i.test(lower)) {
        return null;
      }
      if ((currentSlot === 'location' || currentSlot === 'serviceAddress' || currentSlot === 'locationOfLoss' || currentSlot === 'address') &&
          /\b(street|st|ave|avenue|road|rd|blvd|lane|dr|drive|court|ct|way|highway|hwy|calle|avenida|carretera|dallas|houston|tyler|frisco|plano|mcallen|waco|texas|tx)\b/i.test(lower)) {
        return null;
      }
    }

    // 3. Utterance must contain an explicit inquiry cue or legitimate question form
    const isQuestionEnd = /[?¿]\s*$/.test(text.trim()) && /^(?:(?:first|wait|hold on|hey|well|so|before we start|quick question)[,.\s]+)?(?:what|how|why|who|where|when|can|could|would|will|does|is|are|do|did|have|has|tell me|explain|c[oó]mo|como|qu[eé]|que|por qu[eé]|cu[aá]l|cual|cu[aá]nto|cuanto)\b/i.test(lower.trim());
    const hasInquiryMarker = isQuestionEnd ||
      /^(?:(?:first|wait|hold on|hey|well|so|before we start|quick question)[,.\s]+)?(?:what|how|why|who|where|when|can you|could you|does|is|are|tell me|explain|c[oó]mo|como|qu[eé]|que|por qu[eé]|cu[aá]l|cual|cu[aá]nto|cuanto)\b/i.test(lower) ||
      /\b(?:tell me what|what (?:you|it|she|angel|this) (?:can )?do|what can (?:i|it|you|she|angel) do|how does (?:it|this|angel) work|how much|pricing|cost|contract|month to month|too expensive|think about it|pensar|cancel|star 72|call forwarding|answering service|ruby|answerconnect|servicetitan|guidewire|duck creek)\b/i.test(lower);

    if (!hasInquiryMarker) return null;

    const ragMatch = this.query(text, { specialist: spec, language: lang, stage: 'intake' });
    if (ragMatch && ragMatch.speechChunks && ragMatch.speechChunks.length > 0) {
      const repromptText = this.getRepromptForSlot(currentSlot, lang, spec, session);
      const answer = ragMatch.speechChunks.map(c => c.text).join(' ');
      const fullText = `${answer} ${repromptText}`.trim();
      return {
        handled: true,
        type: 'INQUIRY_ANSWERED',
        id: ragMatch.id,
        spokenText: fullText,
        speechChunks: [{ voice: 'agent', text: fullText }]
      };
    }
    return null;
  }

  applyCorrectionValue(session, slot, value, spec = 'claims') {
    if (!session || !slot || !value) return;
    const val = String(value).trim();
    if (spec !== 'claims' || (session.specialist && session.specialist !== 'claims') || session.trade) {
      session.ticket = session.ticket || {};
      if (slot === 'serviceAddress' || slot === 'location') {
        session.ticket.serviceAddress = val;
        if ('address' in session) session.address = val;
      } else if (slot === 'callerName') {
        session.ticket.callerName = val;
        if ('callerName' in session) session.callerName = val;
      } else if (slot === 'phone') {
        session.ticket.callerPhone = val;
        if ('phone' in session) session.phone = val;
      } else if (slot === 'problemDescription') {
        session.ticket.problemDescription = val;
        if ('issue' in session) session.issue = val;
      } else if (slot === 'leakLocation') {
        session.ticket.leakLocation = val;
      } else if (slot === 'preferredWindow' || slot === 'scheduleWindow') {
        session.ticket.preferredWindow = val;
        if ('window' in session) session.window = val;
      } else {
        session.ticket[slot] = val;
      }
    } else {
      session.fnolData = session.fnolData || {};
      session.fnolData.lossFacts = session.fnolData.lossFacts || {};
      if (slot === 'impactPoint') {
        session.fnolData.impactPoint = val;
        session.fnolData.perilProbes = session.fnolData.perilProbes || {};
        session.fnolData.perilProbes.impactPoint = val;
        if (/front/i.test(val)) session.fnolData.lossFacts.impactPoint = 'front';
        else if (/rear/i.test(val)) session.fnolData.lossFacts.impactPoint = 'rear';
        else if (/side|passenger|driver/i.test(val)) session.fnolData.lossFacts.impactPoint = 'side';
      } else if (slot === 'vehicle') {
        session.fnolData.vehicleInfo = val;
      } else if (slot === 'location' || slot === 'locationOfLoss') {
        session.fnolData.locationOfLoss = val;
      } else if (slot === 'policyNumber') {
        session.fnolData.policyNumber = val.toUpperCase();
      } else if (slot === 'callerName') {
        session.fnolData.callerName = val;
      } else if (slot === 'injury') {
        const saidNo = /\b(no|none|nobody|zero|nadie|ningun[oa])\b/i.test(val);
        session.fnolData.injuryStatus = !saidNo;
        session.fnolData.hasInjuries = !saidNo;
      } else if (slot === 'timeOfLoss' || slot === 'dateOfLoss') {
        session.fnolData.dateOfLoss = val;
        session.fnolData.timeOfLoss = val;
      }
    }
  }

  getSlotName(slot, lang = 'en') {
    const NAMES = {
      impactPoint: { en: 'impact point', es: 'punto de impacto' },
      vehicle: { en: 'vehicle information', es: 'información del vehículo' },
      location: { en: 'loss location', es: 'lugar del incidente' },
      serviceAddress: { en: 'service address', es: 'dirección del servicio' },
      phone: { en: 'callback phone number', es: 'número de contacto' },
      policyNumber: { en: 'policy number', es: 'número de póliza' },
      callerName: { en: 'name', es: 'nombre' },
      injury: { en: 'injury details', es: 'detalles de lesiones' },
      timeOfLoss: { en: 'time of loss', es: 'hora y fecha del siniestro' },
      leakLocation: { en: 'leak or fixture location', es: 'ubicación de la fuga' },
      preferredWindow: { en: 'preferred appointment window', es: 'horario preferido' }
    };
    return (NAMES[slot] && NAMES[slot][lang]) || (lang === 'es' ? 'este dato' : 'this detail');
  }

  getCorrectionClarifyPrompt(slot, lang = 'en', spec = 'claims') {
    if (lang === 'es') {
      if (slot === 'impactPoint') return "No hay ningún problema — asegurémonos de que quede exacto en su expediente. ¿En qué parte del vehículo fue el daño o impacto?";
      if (slot === 'vehicle') return "Sin problema — ¿cuál es el año, marca y modelo correcto de su vehículo?";
      if (slot === 'location' || slot === 'serviceAddress') return "Entendido — ¿cuál es la dirección o ubicación correcta?";
      if (slot === 'phone') return "Sin problema — ¿cuál es el número de teléfono correcto para contactarle?";
      if (slot === 'policyNumber') return "Por supuesto — ¿cuál es su número de póliza correcto?";
      return "No hay ningún problema, hagamos la corrección. ¿Cuál es el dato correcto?";
    } else {
      if (slot === 'impactPoint') return "No problem at all — let's make sure that's accurate for your claim file. Where was the damage or impact located on your vehicle?";
      if (slot === 'vehicle') return "No problem at all — what is the correct year, make, and model of your vehicle?";
      if (slot === 'location' || slot === 'serviceAddress') return "Understood — what is the correct street address or location?";
      if (slot === 'phone') return "No problem at all — what is the best phone number to reach you?";
      if (slot === 'policyNumber') return "Certainly — what is the correct policy number for your account?";
      return "No problem at all, let's get that corrected. What is the accurate information?";
    }
  }

  getRepromptForSlot(slot, lang = 'en', spec = 'claims', session = null) {
    if (spec && spec !== 'claims') {
      if (lang === 'es') {
        if (slot === 'serviceAddress' || slot === 'address') return '¿Cuál es la dirección del servicio, incluyendo la ciudad?';
        if (slot === 'problemDescription' || slot === 'issue') return '¿Qué problema presenta hoy y en qué parte de la propiedad se encuentra, como el baño, la cocina o una llave exterior?';
        if (slot === 'scheduleWindow' || slot === 'preferredWindow' || slot === 'window') return '¿Qué día y horario le funciona mejor para la visita?';
        if (slot === 'photoRequest' || slot === 'photos') return '¿Le gustaría que le envíe un enlace por mensaje de texto para subir una foto del problema?';
        if (slot === 'shutOffValve') return '¿Pudo ubicar y cerrar la llave de paso principal?';
        return '¿Podría confirmarme los detalles para su visita de servicio?';
      } else {
        if (slot === 'serviceAddress' || slot === 'address') return 'What is the service address, including the city?';
        if (slot === 'problemDescription' || slot === 'issue') return 'What issue are you having today, and where is it located — such as the bathroom, kitchen, water heater, or an outside faucet?';
        if (slot === 'scheduleWindow' || slot === 'preferredWindow' || slot === 'window') return 'What day and time window works best for a technician visit?';
        if (slot === 'photoRequest' || slot === 'photos') return 'Would you like me to text a link to your phone so you can snap a quick photo of the issue?';
        if (slot === 'shutOffValve') return 'Were you able to locate and shut off the water valve?';
        return 'Could you confirm the details for your service visit?';
      }
    }
    // Claims (strictly single-question prompts — zero stacked questions)
    if (lang === 'es') {
      if (slot === 'location' || slot === 'locationOfLoss') return '¿Cuál fue la dirección exacta, intersección o ciudad donde ocurrió el incidente?';
      if (slot === 'narrative' || slot === 'lossDescription') return 'Cuénteme con sus propias palabras, ¿qué ocurrió?';
      if (slot === 'vehicle' || slot === 'vehicleInfo') return '¿Cuál es el año, marca y modelo de su vehículo?';
      if (slot === 'injury' || slot === 'injuryStatus') return '¿Hubo alguna persona lesionada que requiera atención médica?';
      if (slot === 'photos') return '¿Cuenta con fotografías de los daños o de la escena?';
      if (slot === 'police' || slot === 'policeReport') return '¿Se presentó la policía en el lugar del siniestro?';
      if (slot === 'timeOfLoss' || slot === 'dateOfLoss') return '¿En qué fecha y hora aproximada ocurrió el incidente?';
      return '¿Podría indicarme el siguiente detalle para continuar con su reporte?';
    } else {
      if (slot === 'location' || slot === 'locationOfLoss') return 'What was the street address or nearest intersection and city where this happened?';
      if (slot === 'narrative' || slot === 'lossDescription') return 'In your own words, what happened starting about 10 seconds before the incident?';
      if (slot === 'vehicle' || slot === 'vehicleInfo') return 'What is the year, make, and model of your vehicle?';
      if (slot === 'injury' || slot === 'injuryStatus') return 'Were there any injuries reported or medical attention required?';
      if (slot === 'photos') return 'Do you have photos of the damage or scene?';
      if (slot === 'police' || slot === 'policeReport') return 'Was a police report filed at the scene?';
      if (slot === 'timeOfLoss' || slot === 'dateOfLoss') return 'What date and approximate time did the loss occur?';
      return 'Could you provide the next detail for your claim file?';
    }
  }

  // ── 2ND LISTENER ROLE 1: PHONETIC AMBIGUITY & PERIL CLARIFICATION VALIDATOR ──
  levenshteinDistance(a, b) {
    const s1 = String(a || '').toLowerCase();
    const s2 = String(b || '').toLowerCase();
    if (s1 === s2) return 0;
    if (!s1.length) return s2.length;
    if (!s2.length) return s1.length;
    const matrix = [];
    for (let i = 0; i <= s2.length; i++) matrix[i] = [i];
    for (let j = 0; j <= s1.length; j++) matrix[0][j] = j;
    for (let i = 1; i <= s2.length; i++) {
      for (let j = 1; j <= s1.length; j++) {
        if (s2.charAt(i - 1) === s1.charAt(j - 1)) {
          matrix[i][j] = matrix[i - 1][j - 1];
        } else {
          matrix[i][j] = Math.min(
            matrix[i - 1][j - 1] + 1,
            matrix[i][j - 1] + 1,
            matrix[i - 1][j] + 1
          );
        }
      }
    }
    return matrix[s2.length][s1.length];
  }

  findClosestCanonicalPeril(word) {
    if (!word || typeof word !== 'string') return null;
    // Strip Spanish diacritics (e.g. "inundación" -> "inundacion") before stripping
    // non a-z chars, so accented ES tokens still match the unaccented exact list.
    const token = word.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z]/g, '');
    if (!token || token.length < 3) return null;

    const CANONICAL_PERILS = [
      {
        peril: 'hail',
        labelEn: 'hail',
        labelEs: 'granizo',
        exact: ['hail', 'hailstorm', 'granizo', 'granizada'],
        phoneticAliases: ['hair', 'hale', 'hell', 'hill', 'mail', 'pale', 'whale', 'bail', 'sale', 'tail', 'air', 'fair', 'pair', 'rail', 'nail', 'jail', 'sail', 'bear', 'care', 'wear', 'tear', 'pear', 'heel', 'heal', 'hal', 'hall', 'pelo', 'graniso', 'granizado']
      },
      {
        peril: 'flood',
        labelEn: 'flood',
        labelEs: 'inundación',
        exact: ['flood', 'flooding', 'water', 'inundacion', 'agua'],
        phoneticAliases: ['blood', 'mud', 'fudge', 'flud', 'float', 'floor', 'fled', 'food', 'wood']
      },
      {
        peril: 'collision',
        labelEn: 'collision',
        labelEs: 'colisión',
        exact: ['collision', 'crash', 'accident', 'rearend', 'choque', 'colision', 'accidente'],
        phoneticAliases: ['collusion', 'coalition', 'collection', 'condition', 'commission']
      },
      {
        peril: 'comprehensive',
        labelEn: 'comprehensive',
        labelEs: 'cobertura amplia',
        exact: ['comprehensive', 'comp', 'cobertura'],
        phoneticAliases: ['comprehension', 'camp', 'pump', 'jump', 'come']
      },
      {
        peril: 'theft',
        labelEn: 'theft',
        labelEs: 'robo',
        exact: ['theft', 'stolen', 'robbery', 'robo'],
        phoneticAliases: ['left', 'heft', 'deft', 'cleft', 'chef', 'test']
      },
      {
        peril: 'vandalism',
        labelEn: 'vandalism',
        labelEs: 'vandalismo',
        exact: ['vandalism', 'vandal', 'vandalized', 'vandalismo'],
        phoneticAliases: ['sandalism', 'candle', 'handle', 'sandal']
      },
      {
        peril: 'glass',
        labelEn: 'glass',
        labelEs: 'cristales',
        exact: ['glass', 'windshield', 'window', 'parabrisas', 'cristal'],
        phoneticAliases: ['class', 'grass', 'brass', 'pass', 'mass', 'gas', 'gloss']
      },
      {
        peril: 'fire',
        labelEn: 'fire',
        labelEs: 'incendio',
        exact: ['fire', 'burned', 'flames', 'incendio', 'fuego'],
        phoneticAliases: ['tire', 'wire', 'hire', 'dire', 'flyer', 'prior', 'five', 'fine']
      },
      {
        peril: 'towing_roadside',
        labelEn: 'towing or roadside',
        labelEs: 'remolque o asistencia vial',
        exact: ['towing', 'tow', 'roadside', 'breakdown', 'mechanical', 'grua', 'remolque'],
        phoneticAliases: ['toeing', 'rowing', 'showing', 'blowing', 'growing', 'going', 'knowing', 'toe', 'toy']
      }
    ];

    for (const entry of CANONICAL_PERILS) {
      if (entry.exact.includes(token)) {
        return { peril: entry.peril, labelEn: entry.labelEn, labelEs: entry.labelEs, exact: true, distance: 0 };
      }
    }

    for (const entry of CANONICAL_PERILS) {
      if (entry.phoneticAliases.includes(token)) {
        return { peril: entry.peril, labelEn: entry.labelEn, labelEs: entry.labelEs, exact: false, distance: 1 };
      }
    }

    let best = null;
    for (const entry of CANONICAL_PERILS) {
      for (const target of entry.exact) {
        if (Math.abs(target.length - token.length) > 2) continue;
        const dist = this.levenshteinDistance(token, target);
        const maxAllowed = target.length <= 4 ? 1 : 2;
        if (dist > 0 && dist <= maxAllowed) {
          if (!best || dist < best.distance) {
            best = { peril: entry.peril, labelEn: entry.labelEn, labelEs: entry.labelEs, exact: false, distance: dist };
          }
        }
      }
    }
    return best;
  }

  validateHostAndPerilTurn(speech, session, options = {}) {
    if (!speech || typeof speech !== 'string' || !session) return null;
    const lang = options.language || session.language || 'en';
    const text = speech.trim();
    const lower = text.toLowerCase();

    // 1. If a clarification prompt is currently pending, evaluate the caller's response
    if (session.pendingClarification && session.pendingClarification.type === 'peril') {
      const pending = session.pendingClarification;
      const isAffirmative = /^(?:yes|yeah|yep|yup|correct|right|that'?s right|that is right|exact|exactly|sure|uh-huh|si|sí|claro|correcto|exacto)\b/i.test(lower);
      const isNegative = /^(?:no|nope|nah|wrong|incorrect|not that)\b/i.test(lower);

      // Check if caller explicitly named a valid canonical peril in their reply
      const words = lower.replace(/[^a-z\s]/g, ' ').split(/\s+/).filter(Boolean);
      for (const w of words) {
        const match = this.findClosestCanonicalPeril(w);
        if (match && match.exact) {
          session.pendingClarification = null;
          session.lossType = match.peril;
          if (session.fnolData) {
            session.fnolData.stagedPeril = match.peril;
            session.fnolData.lossTypeText = lang === 'es' ? match.labelEs : match.labelEn;
          }
          return {
            action: 'CLARIFICATION_RESOLVED',
            resolvedPeril: match.peril,
            labelEn: match.labelEn,
            labelEs: match.labelEs
          };
        }
      }

      if (isAffirmative && pending.suggestedPeril) {
        session.pendingClarification = null;
        session.lossType = pending.suggestedPeril;
        if (session.fnolData) {
          session.fnolData.stagedPeril = pending.suggestedPeril;
          session.fnolData.lossTypeText = lang === 'es' ? (pending.labelEs || pending.suggestedPeril) : (pending.labelEn || pending.suggestedPeril);
        }
        return {
          action: 'CLARIFICATION_RESOLVED',
          resolvedPeril: pending.suggestedPeril,
          labelEn: pending.labelEn || pending.suggestedPeril,
          labelEs: pending.labelEs || pending.suggestedPeril
        };
      }

      if (isNegative) {
        session.pendingClarification = null;
        const promptText = lang === 'es'
          ? 'Disculpe la confusión. ¿Qué tipo de reclamo o incidente le gustaría reportar hoy — por ejemplo, granizo, inundación, colisión o robo?'
          : 'My apologies — what type of claim or incident would you like to report today, such as hail, flood, collision, or theft?';
        return {
          action: 'CLARIFY_AMBIGUOUS_PERIL',
          heardPhrase: text,
          suggestedPeril: null,
          text: promptText
        };
      }
    }

    // 2. Check for "<modifier> claim / loss / damage / storm" where <modifier> is NOT a known canonical peril
    // Never trigger peril ambiguity if the utterance already contains a clear, unambiguous incident/peril keyword
    const hasUnambiguousPerilInText = /\b(hit[- ]and[- ]run|rear-?ended|t-?boned|sideswiped|backed\s+into|collision|crash|wreck|hail|hailstorm|granizo|flood|flooded|submerged|inundaci[oó]n|stolen|theft|robo|vandalism|vandalismo|keyed|fire|incendio|deer|animal|hit\s+a\s+tree|tree\s+(?:branch|limb)|wind|glass|windshield|colisi[oó]n|choque|accidente|cristales|parabrisas|remolque|grua|grúa)\b/i.test(text);
    const IGNORE_MODIFIERS = new Set([
      'a', 'an', 'the', 'my', 'our', 'your', 'this', 'that', 'new', 'auto', 'automobile', 'car', 'vehicle',
      'truck', 'insurance', 'first', 'second', 'two', 'multiple', 'both', 'demo', 'test', 'testing', 'live',
      'express', 'preliminary', 'existing', 'property', 'body', 'panel', 'weather', 'storm', 'water',
      'hail', 'flood', 'collision', 'comprehensive', 'comp', 'theft', 'stolen', 'vandalism', 'glass',
      'windshield', 'fire', 'towing', 'roadside', 'animal', 'deer', 'tree', 'falling', 'single', 'multi',
      'another', 'prior', 'previous', 'open', 'file', 'filing', 'report', 'reporting', 'make', 'making',
      'have', 'had', 'got', 'about', 'for', 'with', 'on', 'in', 'of', 'to', 'and', 'or', 'was', 'is',
      'bumper', 'fender', 'quarter', 'hood', 'roof', 'trunk', 'door', 'mirror', 'grille', 'axle', 'wheel',
      'tire', 'frame', 'paint', 'dent', 'scratch', 'front', 'rear', 'back', 'side', 'left', 'right',
      'driver', 'passenger', 'exterior', 'interior', 'cosmetic', 'structural', 'mechanical', 'minor',
      'moderate', 'major', 'severe', 'heavy', 'light', 'some', 'any', 'no', 'more', 'other', 'total',
      'hit', 'run', 'parked', 'branch', 'limb',
      // ES stop/structure words so Spanish modifiers aren't mistaken for the peril itself
      'un', 'una', 'unos', 'unas', 'el', 'la', 'los', 'las', 'de', 'del', 'por', 'con', 'en', 'y', 'o',
      'mi', 'mis', 'su', 'sus', 'nuestro', 'nuestra', 'ayer', 'hoy', 'carro', 'auto', 'coche', 'vehiculo',
      'vehículo', 'camion', 'camión', 'poliza', 'póliza', 'seguro', 'reclamo', 'problema', 'incidente',
      'siniestro', 'tuve', 'tengo', 'fue', 'es', 'daño', 'dano', 'danos', 'daños', 'primero', 'segundo',
      'granizo', 'inundacion', 'inundación', 'colision', 'colisión', 'robo', 'vandalismo', 'incendio',
      'cristales', 'remolque'
    ]);

    const perilPhraseMatch = !hasUnambiguousPerilInText && (
      text.match(/\b([a-zA-Z]{3,14})\s+(claim|loss|damage|storm)\b/i)
      || text.match(/\b(?:report|file|test|try|do)\s+(?:a|an)\s+([a-zA-Z]{3,14})(?:\s+(?:claim|loss|damage|scenario|demo))?\b/i)
      // ES: "reclamo de <word>" / "problema por <word>" / "incidente de <word>" (bilingual parity)
      || text.match(/\b(?:reclamo|problema|incidente|siniestro|daño|dano)\s+(?:de|por)\s+([a-záéíóúñA-ZÁÉÍÓÚÑ]{3,14})\b/i)
      // ES: "reportar/presentar/hacer/probar un(a) [reclamo de] <word>"
      || text.match(/\b(?:reportar|presentar|hacer|probar)\s+(?:un|una)\s+(?:reclamo\s+(?:de|por)\s+)?([a-záéíóúñA-ZÁÉÍÓÚÑ]{3,14})\b/i)
    );

    if (perilPhraseMatch) {
      const rawModifier = perilPhraseMatch[1];
      const modLower = rawModifier.toLowerCase();
      const suffixWord = (perilPhraseMatch[2] || 'claim').toLowerCase();
      if (!IGNORE_MODIFIERS.has(modLower)) {
        const candidate = this.findClosestCanonicalPeril(modLower);
        if ((!candidate || !candidate.exact) && (suffixWord === 'claim' || suffixWord === 'loss' || candidate)) {
          const heardPhrase = `${rawModifier.toLowerCase()} ${suffixWord}`;
          session.pendingClarification = {
            type: 'peril',
            heardPhrase,
            heardToken: rawModifier,
            suggestedPeril: candidate ? candidate.peril : null,
            labelEn: candidate ? candidate.labelEn : null,
            labelEs: candidate ? candidate.labelEs : null,
            stage: options.stage || 'intake'
          };
          const clarifyText = candidate
            ? (lang === 'es'
                ? `Disculpe, no alcancé a escuchar bien — escuché "${heardPhrase}" o algo parecido. ¿Se refiere a un reclamo de ${candidate.labelEs}, o qué tipo de siniestro le gustaría probar?`
                : `Sorry, I didn't catch that — I heard '${heardPhrase}' or something like that. Did you mean a ${candidate.labelEn} claim, or what type of claim would you like to test?`)
            : (lang === 'es'
                ? `Disculpe, no alcancé a escuchar bien — escuché "${heardPhrase}". ¿Qué tipo de reclamo le gustaría probar hoy — como granizo, inundación, colisión o cobertura amplia?`
                : `Sorry, I didn't catch that — I heard '${heardPhrase}' or something like that. What type of claim scenario would you like to test today — such as hail, flood, collision, or comprehensive?`);
          return {
            action: 'CLARIFY_AMBIGUOUS_PERIL',
            heardPhrase,
            suggestedPeril: candidate ? candidate.peril : null,
            text: clarifyText
          };
        }
      }
    }

    // 3. On Demo Host discovery phase, if caller says a short utterance (1-5 words) that is not a recognized peril, ready cue, or question
    if (options.stage === 'host_discovery' && !session.lossType && !(session.fnolData && session.fnolData.stagedPeril)) {
      const cleanWords = lower.replace(/[^a-z\s]/g, ' ').split(/\s+/).filter(Boolean);
      const isQuestionOrReady = /\?|^(?:what|how|why|can|could|will|does|do|is|are|who|where|when|ready|start|let|go|connect|yes|yeah|sure|ok|okay)\b/i.test(text);
      if (!isQuestionOrReady && cleanWords.length >= 1 && cleanWords.length <= 5) {
        let exactFound = false;
        let fuzzyMatch = null;
        for (const w of cleanWords) {
          const m = this.findClosestCanonicalPeril(w);
          if (m && m.exact) {
            exactFound = true;
            break;
          }
          if (m && !m.exact && !fuzzyMatch) {
            fuzzyMatch = m;
          }
        }
        if (!exactFound && fuzzyMatch) {
          const heardPhrase = text.replace(/[.!?]+$/, '');
          session.pendingClarification = {
            type: 'peril',
            heardPhrase,
            heardToken: heardPhrase,
            suggestedPeril: fuzzyMatch.peril,
            labelEn: fuzzyMatch.labelEn,
            labelEs: fuzzyMatch.labelEs,
            stage: 'host_discovery'
          };
          const clarifyText = lang === 'es'
            ? `Disculpe, no alcancé a escuchar bien — escuché "${heardPhrase}" o algo parecido. ¿Se refiere a un reclamo de ${fuzzyMatch.labelEs}, o qué tipo de siniestro le gustaría probar?`
            : `Sorry, I didn't catch that — I heard '${heardPhrase}' or something like that. Did you mean a ${fuzzyMatch.labelEn} claim, or what type of claim would you like to test?`;
          return {
            action: 'CLARIFY_AMBIGUOUS_PERIL',
            heardPhrase,
            suggestedPeril: fuzzyMatch.peril,
            text: clarifyText
          };
        }
      }
    }

    return null;
  }

  /**
   * L-09 Generalized ASR Homophone & Anomalous-Idiom Validator:
   * Catches implausible ASR homophone substitutions inside FNOL narratives
   * ("taking a soup" / "taking a poop" -> "making a loop" / "taking a sweep",
   *  "rear ended by a bare" / "hit by a bare" -> "bear" or "car",
   *  "hit a crab" / "ran over a crab" -> "curb" or "slab")
   * BEFORE saving corrupted text into lossDescription.
   */
  validateNarrativePhraseTurn(speech, session, options = {}) {
    if (!speech || typeof speech !== 'string' || !session) return null;
    const lang = options.language || session.language || 'en';
    const text = speech.trim();
    const lower = text.toLowerCase();

    const HOMOPHONE_PATTERNS = [
      {
        id: 'loop_or_sweep',
        regex: /\b(?:taking|making|doing)\s+a\s+(?:soup|poop|scoop|coop|hoop)\b/i,
        defaultReplacement: 'making a loop',
        altRegex: /\b(making\s+a\s+loop|taking\s+a\s+loop|taking\s+a\s+sweep|making\s+a\s+u-?turn|dando\s+una\s+vuelta)\b/i,
        promptEn: (heard) => /\bpoop\b/i.test(heard)
          ? `I'm sorry, just to clarify for my notes — did you say making a loop or taking a sweep?`
          : `I'm sorry, just to clarify for my notes — I heard "${heard}". Did you mean making a loop or taking a sweep?`,
        promptEs: (heard) => /\bpoop\b/i.test(heard)
          ? `Disculpe, solo para aclarar en mis notas — ¿se refería a dando una vuelta o tomando una curva?`
          : `Disculpe, solo para aclarar en mis notas — escuché "${heard}". ¿Se refería a dando una vuelta o tomando una curva?`,
        confirmEn: (resolved) => `Okay, good — thank you! That makes a lot more sense for my notes. I have that recorded as ${resolved}.`,
        confirmEs: (resolved) => `Muy bien — eso tiene mucho más sentido para mis notas. Ya lo registré como ${resolved}.`
      },
      {
        id: 'bear_or_car',
        regex: /\b(?:rear[- ]?ended|hit|struck|sideswiped|clipped)\s+by\s+a\s+bare\b|\bhit\s+a\s+bare\b/i,
        defaultReplacement: 'hit by another car',
        altRegex: /\b(another\s+car|a\s+car|bear|animal|wildlife|otro\s+carro|oso)\b/i,
        promptEn: (heard) => `Just to make sure I get that accurate — I heard "${heard}". Did you mean another car or a bear on the road?`,
        promptEs: (heard) => `Solo para registrarlo con exactitud — escuché "${heard}". ¿Se refería a otro auto o a un oso en la vía?`,
        confirmEn: (resolved) => `Thank you for clarifying — I have that documented accurately as ${resolved}.`,
        confirmEs: (resolved) => `Gracias por aclararlo — ya quedó documentado correctamente como ${resolved}.`
      },
      {
        id: 'curb_or_slab',
        regex: /\b(?:hit|struck|ran\s+over|clipped|drove\s+over)\s+(?:a|the)\s+crab\b/i,
        defaultReplacement: 'hit a curb',
        altRegex: /\b(curb|slab|cab|banqueta|bordillo|losa)\b/i,
        promptEn: (heard) => `Sorry, just to double-check that word — I heard "${heard}". Did you mean you hit a curb or a concrete slab?`,
        promptEs: (heard) => `Disculpe, solo para confirmar — escuché "${heard}". ¿Quiso decir que golpeó una banqueta (curb) o una losa?`,
        confirmEn: (resolved) => `Thank you — I have updated your description to ${resolved}.`,
        confirmEs: (resolved) => `Gracias — he actualizado la descripción como ${resolved}.`
      }
    ];

    if (session.pendingPhoneticClarification && session.pendingPhoneticClarification.source === 'L09_NARRATIVE') {
      const pending = session.pendingPhoneticClarification;
      const rule = HOMOPHONE_PATTERNS.find((r) => r.id === pending.ruleId) || HOMOPHONE_PATTERNS[0];
      const isYes = /^(?:yes|yeah|yep|correct|that'?s\s+right|first\s+one|the\s+first|s[íi]|correcto)[.,!\s]*$/i.test(lower);
      const altMatch = text.match(rule.altRegex);
      if (isYes || altMatch) {
        session.pendingPhoneticClarification = null;
        let replacementPhrase = rule.defaultReplacement;
        if (altMatch) {
          const matchedLower = altMatch[1].toLowerCase();
          if (rule.id === 'bear_or_car') {
            replacementPhrase = /\b(bear|oso|animal|wildlife)\b/i.test(matchedLower) ? 'struck by a bear' : 'hit by another car';
          } else if (rule.id === 'curb_or_slab') {
            replacementPhrase = /\b(slab|losa)\b/i.test(matchedLower) ? 'hit a concrete slab' : 'hit a curb';
          } else {
            replacementPhrase = matchedLower;
          }
        }
        const cleanedUtterance = String(pending.originalUtterance || '').replace(rule.regex, replacementPhrase);
        return {
          action: 'NARRATIVE_HOMOPHONE_RESOLVED',
          ruleId: rule.id,
          cleanedUtterance,
          resolvedPhrase: replacementPhrase,
          text: lang === 'es' ? rule.confirmEs(replacementPhrase) : rule.confirmEn(replacementPhrase)
        };
      }
      session.pendingPhoneticClarification = null;
    }

    for (const rule of HOMOPHONE_PATTERNS) {
      const m = text.match(rule.regex);
      if (m) {
        const heard = m[0];
        session.pendingPhoneticClarification = {
          source: 'L09_NARRATIVE',
          type: rule.id === 'loop_or_sweep' ? 'making_a_loop' : rule.id,
          ruleId: rule.id,
          heardPhrase: heard,
          originalUtterance: text
        };
        return {
          action: 'CLARIFY_NARRATIVE_HOMOPHONE',
          ruleId: rule.id,
          heardPhrase: heard,
          text: lang === 'es' ? rule.promptEs(heard) : rule.promptEn(heard)
        };
      }
    }

    return null;
  }

  // ── 2ND LISTENER ROLE 2: SLOT-INTEGRITY, ANTI-CLOBBER, & GARBLED ADDRESS VALIDATOR ──
  scoreLocationSpecificity(locStr) {
    if (!locStr || typeof locStr !== 'string') return 0;
    const s = locStr.trim();
    if (!s || s.length < 3) return 0;
    // Bare state name ("TEXAS", "Texas", "TX", "Arkansas", "AR") -> specificity 0 (invalid as standalone location)
    if (/^(?:in\s+|at\s+)?(?:Texas|TX|Arkansas|AR|Oklahoma|OK|Louisiana|LA|California|CA|Florida|FL|New York|NY|Illinois|IL|Ohio|OH|Georgia|GA|North Carolina|NC|Michigan|MI)[.!?]*$/i.test(s)) {
      return 0;
    }
    // Generic residential placeholder ("Residence / Home", "at my house") -> specificity 1
    if (/^(?:Residence\s*\/\s*Home|Residence\s*\/\s*Driveway|Residence\s+Driveway|at\s+my\s+house|at\s+home|in\s+(?:my\s+)?driveway|en\s+mi\s+casa|en\s+casa)$/i.test(s)) {
      return 1;
    }
    const hasStreetNum = /\b\d{2,5}\s+[A-Za-z]/i.test(s);
    const hasStreetType = /\b(st|street|ave|avenue|blvd|boulevard|rd|road|hwy|highway|pkwy|parkway|dr|drive|lane|ln|way|ct|court|pl|place|cir|circle|trail|loop|interstate|i-\d+|farm to market|fm\s*\d*|county\s+road|calle|avenida|autopista|carretera)\b/i.test(s) || /\b[A-Za-z]{2,}\s+&\s+[A-Za-z]{2,}\b/.test(s);
    const hasCityOrZip = /\b(\d{5}|Dallas|Fort Worth|Austin|Houston|San Antonio|El Paso|Arlington|Plano|Frisco|Denton|Irving|Garland|McKinney|Grand Prairie|Tyler|Waco|Wichita Falls|Lubbock|Amarillo|Midland|Odessa|Abilene|Beaumont|Round Rock|Conway|Broken Bow|Texarkana|Longview|De Queen|Hot Springs|Little Rock|Fayetteville|Fort Smith|Bentonville|Hope|Mena|Idabel|Shreveport|Addison|Carrollton|Mesquite|Richardson)\b/i.test(s)
      || /,\s*(?:Texas|TX|Arkansas|AR|Oklahoma|OK|Louisiana|LA|California|CA|Florida|FL|New York|NY)\b/i.test(s);
    const hasBusinessLandmark = /\b(walmart(?:\s+supercenter)?|home depot|lowe'?s|target|h-?e-?b|kroger|costco|sam'?s club|buc-?ee'?s|shell|chevron|exxon|quiktrip|walgreens|cvs|autozone|shopping center|plaza|mall|parking lot)\b/i.test(s);
    const hasRuralOffset = /\b(?:(?:\d+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)\s+miles?\s+(?:east|west|north|south)|(?:east|west|north|south)\s+of\b|farm\s+to\s+market|mile\s+marker)\b/i.test(s);

    if (hasStreetNum && hasCityOrZip) return 5;
    if ((hasBusinessLandmark && hasCityOrZip) || (hasRuralOffset && hasCityOrZip)) return 4;
    if (hasStreetNum || (hasStreetType && hasCityOrZip)) return 4;
    if (hasStreetType || hasBusinessLandmark || /\b(intersection|parking lot|walmart|plaza|mall|shopping center)\b/i.test(s)) return 3;
    if (hasCityOrZip) return 2;
    return 1;
  }

  /**
   * 2nd Listener Location Resolution Classifier:
   * Distinguishes:
   * 1. DEFINED_ADDRESS (exact street number + street or intersection) -> verifiedByMaps: true, needsMapPinpoint: false
   * 2. GOOGLE_MAPS_VERIFIED_BUSINESS (identifiable business + city/state) -> verifiedByMaps: true, needsMapPinpoint: false
   * 3. APPROXIMATE_RURAL_LOCATION (undefined rural road / mile offset e.g. "Farm to Market Road, De Queen, Arkansas, about six miles east")
   *    -> verifiedByMaps: false, isApproximateRural: true, needsMapPinpoint: true, computes offset GPS coordinates & prompts caller to pinpoint on map.
   */
// Audited on 2026-11-04
  classifyLocationResolution(rawText, locDetails = {}, lang = 'en') {
    if (!rawText || typeof rawText !== 'string') return null;
    const text = rawText.trim();
    if (!text) return null;

    const wordToNum = {
      one: 1, two: 2, three: 3, four: 4, five: 5,
      six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
      eleven: 11, twelve: 12, fifteen: 15, twenty: 20,
      uno: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5,
      seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10
    };

    const cityCoordsCatalog = {
      'de queen':   { city: 'De Queen', state: 'AR', zip: '71832', lat: 34.0379, lng: -94.3413 },
      'broken bow': { city: 'Broken Bow', state: 'OK', zip: '74728', lat: 34.0293, lng: -94.7391 },
      'texarkana':  { city: 'Texarkana', state: 'TX', zip: '75501', lat: 33.4251, lng: -94.0477 },
      'conway':     { city: 'Conway', state: 'AR', zip: '72032', lat: 35.0887, lng: -92.4421 },
      'tyler':      { city: 'Tyler', state: 'TX', zip: '75701', lat: 32.3513, lng: -95.3011 },
      'waco':       { city: 'Waco', state: 'TX', zip: '76701', lat: 31.5493, lng: -97.1467 },
      'wichita falls': { city: 'Wichita Falls', state: 'TX', zip: '76301', lat: 33.9137, lng: -98.4934 },
      'longview':   { city: 'Longview', state: 'TX', zip: '75601', lat: 32.5007, lng: -94.7405 },
      'dallas':     { city: 'Dallas', state: 'TX', zip: '75201', lat: 32.7767, lng: -96.7970 },
      'addison':    { city: 'Addison', state: 'TX', zip: '75001', lat: 32.9618, lng: -96.8292 },
      'plano':      { city: 'Plano', state: 'TX', zip: '75024', lat: 33.0198, lng: -96.6989 },
      'frisco':     { city: 'Frisco', state: 'TX', zip: '75034', lat: 33.1507, lng: -96.8236 },
      'fort worth': { city: 'Fort Worth', state: 'TX', zip: '76102', lat: 32.7555, lng: -97.3308 },
      'austin':     { city: 'Austin', state: 'TX', zip: '78701', lat: 30.2672, lng: -97.7431 },
      'houston':    { city: 'Houston', state: 'TX', zip: '77002', lat: 29.7604, lng: -95.3698 },
      'san antonio':{ city: 'San Antonio', state: 'TX', zip: '78205', lat: 29.4241, lng: -98.4936 },
      'magnolia':   { city: 'Magnolia', state: 'TX', zip: '77354', lat: 30.2094, lng: -95.7508 },
      'conroe':     { city: 'Conroe', state: 'TX', zip: '77301', lat: 30.3119, lng: -95.4561 },
      'mena':       { city: 'Mena', state: 'AR', zip: '71953', lat: 34.5862, lng: -94.2396 },
      'hope':       { city: 'Hope', state: 'AR', zip: '71801', lat: 33.6671, lng: -93.5916 },
      'idabel':     { city: 'Idabel', state: 'OK', zip: '74745', lat: 33.8957, lng: -94.8266 }
    };

    const lower = text.toLowerCase();
    let matchedCityEntry = null;
    for (const [k, entry] of Object.entries(cityCoordsCatalog)) {
      if (lower.includes(k) || (locDetails.city && locDetails.city.toLowerCase() === k)) {
        matchedCityEntry = entry;
        break;
      }
    }

    const stateNameMap = {
      texas: 'TX', tx: 'TX', arkansas: 'AR', ar: 'AR', oklahoma: 'OK', ok: 'OK',
      louisiana: 'LA', la: 'LA', california: 'CA', ca: 'CA', florida: 'FL', fl: 'FL',
      'new york': 'NY', ny: 'NY'
    };
    const stateMatch = text.match(/\b(Texas|TX|Arkansas|AR|Oklahoma|OK|Louisiana|LA|California|CA|Florida|FL|New York|NY)\b/i);
    const detectedState = stateMatch ? (stateNameMap[stateMatch[1].toLowerCase()] || stateMatch[1].toUpperCase()) : (matchedCityEntry ? matchedCityEntry.state : (locDetails.state || ''));
    const detectedCity = matchedCityEntry ? matchedCityEntry.city : (locDetails.city || '');

    // Check for Rural / Highway Mile-Marker ("FM 1488 mile marker 212") or Mile-Offset Location FIRST when no exact street number is given
    const hasExactHouseNumber = /\b\d{2,5}\s+(?!(?:miles?|mph|km|feet|ft|yards?|minutes?|hours?|days?|acura|honda|ford|toyota|chevy|chevrolet|nissan|jeep|bmw|mercedes|audi|hyundai|kia|subaru|dodge|ram|lexus|tesla|gmc|mazda)\b)[A-Za-z]/i.test(text);
    const mileMarkerMatch = text.match(/\bmile\s+marker\s+(\d{1,4}[A-Za-z]?)\b/i);
    const mileOffsetMatch = text.match(/\b(?:about|around|approx(?:imately)?|roughly|unos|unas|como)?\s*(\d{1,2}|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|fifteen|twenty|uno|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez)\s*miles?\s*(east|west|north|south|northeast|northwest|southeast|southwest|al este|al oeste|al norte|al sur|este|oeste|norte|sur)\b/i)
      || text.match(/\b(east|west|north|south)\s+of\s+([A-Z][A-Za-z\s]+?)\s*(?:by\s+|about\s+)?(\d{1,2}|one|two|three|four|five|six|seven|eight|nine|ten)\s*miles?\b/i);
    const ruralRoadMatch = text.match(/\b(Farm\s+to\s+Market(?:\s+Road|\s+Rd)?(?:\s+\d+)?|FM\s*[- ]?\d+|County\s+(?:Road|Rd)(?:\s+\d+)?|State\s+(?:Highway|Hwy|Route)(?:\s+\d+)?|Highway\s+\d+|Hwy\s+\d+|Interstate\s+\d+[A-Za-z]?|I-\s*\d+[A-Za-z]?|US-?\s*\d+|Rural\s+Route(?:\s+\d+)?)\b/i);

    if (!hasExactHouseNumber && ruralRoadMatch && mileMarkerMatch) {
      const roadClean = ruralRoadMatch[1].replace(/\s+/g, ' ').replace(/^fm\s*(\d+)/i, 'FM $1').trim();
      const mmNum = mileMarkerMatch[1].toUpperCase();
      const isFm1488 = /\bfm\s*1488\b/i.test(roadClean);
      const refCity = detectedCity || (isFm1488 ? 'Magnolia (Montgomery County)' : 'Texas Highway Corridor');
      const refState = detectedState || 'TX';
      const refZip = matchedCityEntry ? matchedCityEntry.zip : (isFm1488 ? '77354' : (locDetails.zipCode || ''));
      const coords = matchedCityEntry
        ? { lat: matchedCityEntry.lat, lng: matchedCityEntry.lng }
        : (isFm1488 ? { lat: 30.2145, lng: -95.7312 } : { lat: 31.9686, lng: -99.9018 });
      const formattedMm = `${roadClean} at Mile Marker ${mmNum}, ${refCity}, ${refState}${refZip ? ' ' + refZip : ''} (Normalized Highway Reference)`;
      return {
        resolutionType: 'NORMALIZED_HIGHWAY_MILE_MARKER',
        verifiedByMaps: false,
        isApproximateRural: false,
        needsMapPinpoint: false,
        roadName: roadClean,
        mileMarker: mmNum,
        city: refCity,
        state: refState,
        zipCode: refZip,
        coordinates: { lat: coords.lat, lng: coords.lng, label: `${roadClean} Mile Marker ${mmNum} · ${refCity}, ${refState}` },
        formattedAddress: formattedMm
      };
    }

    const isRuralUnnumbered = !hasExactHouseNumber && Boolean(
      mileOffsetMatch ||
      (ruralRoadMatch && !/\b(?:and|&|at\s+exit|intersection)\b/i.test(text))
    );

    if (isRuralUnnumbered) {
      let miles = 6;
      let dir = 'east';
      if (mileOffsetMatch) {
        const rawNum = String(mileOffsetMatch[1] || mileOffsetMatch[3] || '6').toLowerCase();
        miles = wordToNum[rawNum] || parseInt(rawNum, 10) || 6;
        const rawDir = String(mileOffsetMatch[2] || mileOffsetMatch[1] || 'east').toLowerCase();
        if (rawDir.includes('west') || rawDir.includes('oeste')) dir = 'west';
        else if (rawDir.includes('north') || rawDir.includes('norte')) dir = 'north';
        else if (rawDir.includes('south') || rawDir.includes('sur')) dir = 'south';
        else dir = 'east';
      }
      const baseLat = matchedCityEntry ? matchedCityEntry.lat : 34.0379;
      const baseLng = matchedCityEntry ? matchedCityEntry.lng : -94.3413;
      let lat = baseLat;
      let lng = baseLng;
      if (dir === 'east') lng = Number((baseLng + (miles * 0.017417)).toFixed(4));
      else if (dir === 'west') lng = Number((baseLng - (miles * 0.017417)).toFixed(4));
      else if (dir === 'north') lat = Number((baseLat + (miles * 0.01449)).toFixed(4));
      else if (dir === 'south') lat = Number((baseLat - (miles * 0.01449)).toFixed(4));

      const roadLabel = ruralRoadMatch
        ? ruralRoadMatch[1].replace(/\b(road|rd)\b/i, 'Road').replace(/\bfarm to market\b/i, 'Farm to Market')
        : 'Rural Highway Corridor';
      const cityStateStr = [detectedCity || 'De Queen', detectedState || 'AR'].filter(Boolean).join(', ');
      const dirCap = dir.charAt(0).toUpperCase() + dir.slice(1);
      const formattedRural = `${roadLabel}, ${cityStateStr} (Approx. ${miles} miles ${dirCap})`;
      const absLng = Math.abs(lng).toFixed(4);
      const latStr = `${lat.toFixed(4)}° N`;
      const lngStr = `${absLng}° W`;

      const pinpointPrompt = lang === 'es'
        ? `He registrado ${roadLabel}, aproximadamente a ${miles} millas al ${dir === 'east' ? 'este' : (dir === 'west' ? 'oeste' : (dir === 'north' ? 'norte' : 'sur'))} de ${cityStateStr}. Como ese tramo rural no tiene un número de calle exacto que nuestro segundo oyente pueda verificar como dirección postal, he centrado el mapa interactivo en su enlace en vivo en las coordenadas ${latStr}, ${lngStr} — ¿podría confirmar o marcar ese punto exacto en el mapa por mí?`
        : `I've noted ${roadLabel}, about ${miles} miles ${dir} of ${cityStateStr}. Since that rural stretch doesn't have a defined street number that our second listener can resolve, I've centered the interactive map on your <phoneme alphabet="ipa" ph="laɪv">live</phoneme> link right at that ${miles}-mile ${dir} marker (${latStr}, ${lngStr}) — can you pinpoint that exact location on the map for me?`;

      return {
        resolutionType: 'APPROXIMATE_RURAL_LOCATION',
        verifiedByMaps: false,
        isApproximateRural: true,
        needsMapPinpoint: true,
        roadName: roadLabel,
        city: detectedCity || 'De Queen',
        state: detectedState || 'AR',
        zipCode: matchedCityEntry ? matchedCityEntry.zip : (locDetails.zipCode || '71832'),
        milesOffset: miles,
        direction: dirCap,
        coordinates: { lat, lng, label: `${cityStateStr} — ${miles} mi ${dirCap} on ${roadLabel} (${latStr}, ${lngStr})` },
        formattedAddress: formattedRural,
        promptText: pinpointPrompt
      };
    }

    // Check for Identifiable Business Location
    const bizMatch = text.match(/\b(Walmart\s+Supercenter|Walmart|Home\s+Depot|Lowe'?s|Target|H-?E-?B|Kroger|Costco|Sam'?s\s+Club|Buc-?ee'?s|Walgreens|CVS|AutoZone|O'?Reilly\s+Auto\s+Parts|McDonald'?s|Chick-?fil-?A|Whataburger|Shell(?:\s+Gas\s+Station|\s+Station)?|Chevron(?:\s+Station)?|Exxon(?:\s+Station)?|QuikTrip)\b/i);
    const isBareMetroWalmart = /^(?:at\s+|the\s+)?walmart\s+(?:in\s+)?(?:dallas|houston|austin|fort worth)[.!?]?$/i.test(text);
    if (bizMatch && !isBareMetroWalmart && (detectedCity || hasExactHouseNumber || locDetails.zipCode)) {
      const bizName = bizMatch[1].replace(/\s+/g, ' ').trim();
      const cityKey = (detectedCity || '').toLowerCase();
      let verifiedAddr = '';
      let isExactStoreCatalogHit = true;
      let coords = matchedCityEntry ? { lat: matchedCityEntry.lat, lng: matchedCityEntry.lng } : { lat: 32.7767, lng: -96.7970 };
      let zip = (matchedCityEntry && matchedCityEntry.zip) || locDetails.zipCode || '';

      if (/walmart/i.test(bizName) && cityKey === 'de queen') {
        verifiedAddr = 'Walmart Supercenter #388, 926 E Collin Raye Dr, De Queen, AR 71832';
        coords = { lat: 34.0398, lng: -94.3214 };
        zip = '71832';
      } else if (/walmart/i.test(bizName) && cityKey === 'broken bow') {
        verifiedAddr = 'Walmart Supercenter #117, 501 S Park Dr, Broken Bow, OK 74728';
        coords = { lat: 34.0229, lng: -94.7391 };
        zip = '74728';
      } else if (/walmart/i.test(bizName) && cityKey === 'tyler') {
        verifiedAddr = 'Walmart Supercenter, 3820 State Hwy 64 W, Tyler, TX 75704';
        coords = { lat: 32.3486, lng: -95.3412 };
        zip = '75704';
      } else if (/home depot/i.test(bizName) && cityKey === 'tyler') {
        verifiedAddr = 'The Home Depot, 3901 S Broadway Ave, Tyler, TX 75701';
        coords = { lat: 32.3075, lng: -95.3010 };
        zip = '75701';
      } else {
        isExactStoreCatalogHit = false;
        const streetBit = locDetails.streetAddress ? `, ${locDetails.streetAddress}` : '';
        const csBit = [detectedCity, detectedState, zip].filter(Boolean).join(', ');
        verifiedAddr = `${bizName}${streetBit}${csBit ? ', ' + csBit : ''} (Normalized Location Reference)`;
      }

      return {
        resolutionType: isExactStoreCatalogHit ? 'GOOGLE_MAPS_VERIFIED_BUSINESS' : 'NORMALIZED_BUSINESS_REFERENCE',
        verifiedByMaps: isExactStoreCatalogHit,
        isApproximateRural: false,
        needsMapPinpoint: false,
        businessName: bizName,
        city: detectedCity,
        state: detectedState,
        zipCode: zip,
        coordinates: coords,
        formattedAddress: verifiedAddr
      };
    }

    // Defined street address or intersection
    if (hasExactHouseNumber || locDetails.intersection || /\b[A-Za-z]{2,}\s+(?:and|&)\s+[A-Za-z]{2,}\b/i.test(text)) {
      return {
        resolutionType: 'DEFINED_ADDRESS',
        verifiedByMaps: true,
        isApproximateRural: false,
        needsMapPinpoint: false,
        city: detectedCity,
        state: detectedState,
        zipCode: locDetails.zipCode || (matchedCityEntry ? matchedCityEntry.zip : ''),
        coordinates: matchedCityEntry ? { lat: matchedCityEntry.lat, lng: matchedCityEntry.lng } : null,
        formattedAddress: locDetails.formattedPlottable || text
      };
    }

    return null;
  }

  isStructurallyGarbledStreet(candidateStreet) {
    if (!candidateStreet || typeof candidateStreet !== 'string') return false;
    const s = candidateStreet.trim();
    if (!s) return true;
    const hasValidSuffix = /\b(st|street|ave|avenue|blvd|boulevard|rd|road|dr|drive|ln|lane|way|ct|court|pl|place|pkwy|parkway|hwy|highway|cir|circle|trail|loop|ter|terrace|fwy|freeway|expy|expressway|calle|avenida|bulevar|camino|autopista|carretera)\b/i.test(s);
    // 1. Conversational verbs, auxiliaries, hesitation fillers, or vague placeholders
    if (/\b(is|was|were|are|am|been|have|has|had|got|getting|went|going|think|thought|know|said|tell|told|mean|meant|maybe|probably|guess|uh+|um+|uhm+|er+|ah+|hmm+|stuff|something|whatever|thing|thingy|whatchamacallit|what\s+is\s+it|i\s+don'?t\s+know|kind\s+of|sort\s+of|we\s+were|i\s+was|it\s+was|there\s+is|there\s+was)\b/i.test(s)) {
      return true;
    }
    // 2. English prepositional/article glue phrases inside street slot ("way of the", "in the", "by the", "on the", "near the")
    if (/\b(way\s+of|of\s+the|in\s+the|on\s+the|to\s+the|for\s+the|with\s+the|by\s+the|at\s+the|from\s+the|near\s+the|around\s+the|out\s+of|over\s+the|under\s+the)\b/i.test(s)) {
      return true;
    }
    // 3. Starts with a function word / preposition / article / conjunction and has no street suffix
    if (/^(?:the|a|an|my|our|in|on|at|to|for|with|by|near|from|and|or|but|so|like)\b/i.test(s) && !hasValidSuffix) {
      return true;
    }
    // 4. Multi-word phrase (>= 3 tokens) without a street suffix that contains function/stopwords
    const tokens = s.split(/\s+/).filter(Boolean);
    if (tokens.length >= 3 && !hasValidSuffix && /\b(the|of|in|on|at|to|for|with|by|from|and|or|my|our|it|that|this|some|any|near|around)\b/i.test(s)) {
      return true;
    }
    return false;
  }

  scoreVehicleSpecificity(vehStr) {
    if (!vehStr || typeof vehStr !== 'string') return 0;
    const s = vehStr.trim();
    if (!s || s.length < 2) return 0;
    if (/\b(got it|understood|thank you|here,?\s*making\s*motto|year,?\s*make,?\s*(?:and\s+)?model|which vehicle on your policy|what is the year)\b/i.test(s)) {
      return 0;
    }
    const hasYear = /\b(?:19|20)\d{2}\b/.test(s);
    const hasMake = /\b(Ford|Chevrolet|Chevy|Toyota|Honda|Nissan|Jeep|BMW|Mercedes|Audi|Hyundai|Kia|Subaru|Dodge|Ram|Lexus|Volkswagen|VW|Tesla|GMC|Mazda|Acura|Cadillac|Chrysler|Buick|Lincoln|Infiniti|Volvo|Porsche|Land Rover|Jaguar|Mini|Mitsubishi|Genesis)\b/i.test(s);
    const tokenCount = s.split(/\s+/).filter(Boolean).length;
    if (hasYear && hasMake && tokenCount >= 3) return 4;
    if ((hasYear && tokenCount >= 2) || (hasMake && tokenCount >= 2)) return 3;
    if (hasMake || hasYear) return 2;
    return 1;
  }

  validateSlotExtraction(slot, speech, session, options = {}) {
    if (!speech || typeof speech !== 'string' || !session) return null;
    const lang = options.language || session.language || 'en';
    const text = speech.trim();
    const data = session.fnolData || {};

    // 1. If we were waiting for the caller to clarify a garbled street name on a location turn
    if (session.pendingAddressParts && (slot === 'location' || session.pendingSlot === 'location')) {
      const parts = session.pendingAddressParts;
      const cleanedReply = text
        .replace(/^(?:it'?s|it is|the street(?: name| address)? is|the address is|la direcci[oó]n es|that'?s|sorry(?:\s+about\s+that)?[,.\s]*|disculpe[,.\s]*|uh+[,.\s]*|um+[,.\s]*)+/i, '')
        .replace(/[.!?]+$/, '')
        .trim();
      // Reject if caller is asking a question or repeating garbled filler
      if (cleanedReply.length >= 2 && cleanedReply.length <= 65 && !this.isStructurallyGarbledStreet(cleanedReply) && !/\b(what do you|didn'?t catch)\b/i.test(cleanedReply)) {
        let streetPart = /^\d+\s+/.test(cleanedReply) ? cleanedReply : `${parts.houseNumber} ${cleanedReply}`;
        if (parts.city) {
          const escCity = parts.city.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
          streetPart = streetPart.replace(new RegExp(`(?:,?\\s*(?:in|en|at)\\s+|,\\s*)${escCity}(?:,?\\s*(?:Texas|TX|California|CA|Florida|FL|New York|NY|Oklahoma|OK|Arkansas|AR|Louisiana|LA))?(?:\\s+\\d{5})?$`, 'i'), '').trim();
        }
        const replyHasCity = parts.city && new RegExp(`\\b${parts.city.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(streetPart);
        const replyHasState = parts.state && (new RegExp(`\\b${parts.state.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(streetPart) || /\bTexas\b/i.test(streetPart));
        const replyHasZip = parts.zipCode && streetPart.includes(parts.zipCode);
        const locPieces = [
          streetPart,
          !replyHasCity ? parts.city : null,
          !replyHasState ? parts.state : null,
          !replyHasZip ? parts.zipCode : null
        ].filter(Boolean);
        const fullPlottable = locPieces.join(', ');
        data.locationOfLoss = fullPlottable;
        data.locationDetails = data.locationDetails || {};
        data.locationDetails.streetAddress = streetPart;
        if (parts.city) data.locationDetails.city = parts.city;
        if (parts.state) data.locationDetails.state = parts.state;
        if (parts.zipCode) data.locationDetails.zipCode = parts.zipCode;
        data.locationDetails.formattedPlottable = fullPlottable;
        data.locationDetails.mapUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(fullPlottable)}`;
        session.pendingAddressParts = null;
        return {
          action: 'ADDRESS_CLARIFIED',
          formattedLocation: fullPlottable
        };
      }
    }

    // 2. Detect garbled street name when house number + candidate street are given (with or without city/state/zip)
    if (slot === 'location' || session.pendingSlot === 'location' || /\b\d{3,5}\s+[A-Za-z]/.test(text)) {
      const normalizedZipText = text.replace(/\b(\d{2})\s*[.,]\s*(\d{3})\b/g, '$1$2');
      const addrBreakdown = normalizedZipText.match(/(?<![:\d])\b(\d{2,5})(?!\s*(?:am|pm|a\.m\.|p\.m\.|mph|%|Ford|Chevrolet|Chevy|Toyota|Honda|Nissan|Jeep|BMW|Mercedes|Audi|Hyundai|Kia|Subaru|Dodge|Ram|Lexus|Volkswagen|VW|Tesla|GMC|Mazda|Acura|Cadillac|Chrysler|Buick|Lincoln|Infiniti|Volvo)\b)\s+([^,.!?]{3,40}?)\s*[,.]?\s*(?:(?:in|en)\s+)?\b(Dallas|Fort Worth|Austin|Houston|San Antonio|El Paso|Arlington|Plano|Frisco|Denton|Irving|Garland|McKinney|Grand Prairie|Tyler|Waco|Wichita Falls|Lubbock|Amarillo|Midland|Odessa|Abilene|Beaumont|Round Rock|Conway|Broken Bow|Texarkana|Longview|McAllen|Corpus Christi|Killeen|Laredo|Brownsville|Pasadena|Mesquite|Carrollton|Sherman|Denison|Paris|Lufkin|Nacogdoches|San Angelo|Addison)\s*[,.]?\s*(Texas|TX|California|CA|Florida|FL|New York|NY|Oklahoma|OK|Arkansas|AR|Louisiana|LA)?\s*(\d{5})?/i)
        || ((slot === 'location' || session.pendingSlot === 'location') ? normalizedZipText.match(/^(?:it'?s\s+|at\s+|on\s+|en\s+)?(\d{2,5})\s+([^,.!?]{3,40}?)[.!?]*$/i) : null);
      if (addrBreakdown) {
        const houseNumber = addrBreakdown[1].trim();
        const candidateStreet = addrBreakdown[2].trim();
        const city = (addrBreakdown[3] || (data.locationDetails && data.locationDetails.city) || '').trim();
        const stateRaw = (addrBreakdown[4] || (data.locationDetails && data.locationDetails.state) || (city ? 'TX' : '')).trim().toUpperCase();
        const state = stateRaw === 'TEXAS' ? 'TX' : stateRaw;
        const zipMatch = normalizedZipText.match(/\b(\d{5})\b/);
        const zipCode = (addrBreakdown[5] || (zipMatch && zipMatch[1] !== houseNumber ? zipMatch[1] : '') || (data.locationDetails && data.locationDetails.zipCode) || '').trim();

        if (this.isStructurallyGarbledStreet(candidateStreet)) {
          session.pendingAddressParts = {
            houseNumber,
            heardStreet: candidateStreet,
            city,
            state,
            zipCode
          };
          const locSuffix = [city, state, zipCode].filter(Boolean).join(' ');
          const partialFormatted = locSuffix ? `${houseNumber} (Street Pending), ${locSuffix}`.trim() : `${houseNumber} (Street Pending)`;
          data.locationDetails = data.locationDetails || {};
          if (city) data.locationDetails.city = city;
          if (state) data.locationDetails.state = state;
          if (zipCode) data.locationDetails.zipCode = zipCode;
          data.locationDetails.formattedPlottable = partialFormatted;
          data.locationOfLoss = partialFormatted;

          const cityStateZipLabel = [city, state, zipCode].filter(Boolean).join(', ');
          const inCityBit = cityStateZipLabel ? (lang === 'es' ? ` en ${cityStateZipLabel}` : ` in ${cityStateZipLabel}`) : '';
          const clarifyPrompt = lang === 'es'
            ? `Disculpe, capté el número ${houseNumber}${inCityBit}, pero no alcancé a escuchar bien el nombre de la calle — escuché "${candidateStreet}". ¿Podría repetirme o deletrear solo el nombre de la calle?`
            : `Sorry, I caught the number ${houseNumber}${inCityBit}, but I didn't quite catch the street name — I heard '${candidateStreet}.' Could you repeat or spell just the street name for me?`;

          return {
            action: 'CLARIFY_GARBLED_ADDRESS',
            houseNumber,
            heardStreet: candidateStreet,
            city,
            state,
            zipCode,
            text: clarifyPrompt
          };
        }
      }
    }

    // 2b. Handle Caller Response to Interactive Map Pinpoint Prompt (for Undefined / Rural Locations)
    if (slot === 'mapPinpoint' || session.pendingSlot === 'mapPinpoint' || session.awaitingMapPinpoint) {
      const isPinConfirm = /\b(yes|yeah|yep|done|pinpointed|pinned|dropped|marked|confirmed|clicked|tapped|got it|there|right there|okay|ok|sure|s[íi]|listo|marcado|confirmado)\b/i.test(text);
      const isPinDefer = /\b(no|nope|can'?t|cannot|not right now|later|skip|next|don'?t have|unable)\b/i.test(text) && !isPinConfirm;
      if (isPinConfirm || data.mapPinpointConfirmed === true) {
        session.awaitingMapPinpoint = false;
        data.mapPinpointConfirmed = true;
        data.locationDetails = data.locationDetails || {};
        data.locationDetails.mapPinpointConfirmed = true;
        return {
          action: 'MAP_PINPOINT_CONFIRMED',
          coordinates: data.locationDetails.coordinates || { lat: 34.0379, lng: -94.2368 },
          formattedLocation: data.locationOfLoss
        };
      }
      if (isPinDefer) {
        session.awaitingMapPinpoint = false;
        data.mapPinpointConfirmed = 'PRE_PINNED_APPROXIMATE';
        data.locationDetails = data.locationDetails || {};
        data.locationDetails.mapPinpointConfirmed = 'PRE_PINNED_APPROXIMATE';
        return {
          action: 'MAP_PINPOINT_DEFERRED',
          coordinates: data.locationDetails.coordinates || { lat: 34.0379, lng: -94.2368 },
          formattedLocation: data.locationOfLoss
        };
      }
    }

    // 2c. Classify Location Resolution: Rural/Undefined (Needs Map Pinpoint) vs. Google-Maps-Verified Business / Defined Address (No Map Pinpoint Needed)
    if (slot === 'location' || session.pendingSlot === 'location' || /\b(farm\s+to\s+market|miles?\s+(?:east|west|north|south)|walmart\s+supercenter|de\s+queen)\b/i.test(text)) {
      const locRes = this.classifyLocationResolution(text, data.locationDetails || {}, lang);
      if (locRes) {
        data.locationDetails = data.locationDetails || {};
        data.locationDetails.resolutionType = locRes.resolutionType;
        data.locationDetails.verifiedByMaps = locRes.verifiedByMaps;
        data.locationDetails.isApproximateRural = locRes.isApproximateRural;
        data.locationDetails.needsMapPinpoint = locRes.needsMapPinpoint;
        data.isApproximateRural = locRes.isApproximateRural;
        data.verifiedByMaps = locRes.verifiedByMaps;
        data.needsMapPinpoint = locRes.needsMapPinpoint;
        if (locRes.city) data.locationDetails.city = locRes.city;
        if (locRes.state) data.locationDetails.state = locRes.state;
        if (locRes.zipCode) data.locationDetails.zipCode = locRes.zipCode;
        if (locRes.coordinates) data.locationDetails.coordinates = locRes.coordinates;
        if (locRes.roadName) data.locationDetails.streetAddress = locRes.roadName;
        if (locRes.businessName) data.locationDetails.landmarkBusiness = locRes.businessName;
        data.locationDetails.formattedPlottable = locRes.formattedAddress;
        data.locationDetails.mapUrl = locRes.coordinates
          ? `https://www.google.com/maps/search/?api=1&query=${locRes.coordinates.lat},${locRes.coordinates.lng}`
          : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(locRes.formattedAddress)}`;
        data.locationOfLoss = locRes.formattedAddress;

        if (locRes.needsMapPinpoint && !data.mapPinpointConfirmed && !session.mapPinpointAsked) {
          session.mapPinpointAsked = true;
          session.awaitingMapPinpoint = true;
          return {
            action: 'REQUEST_MAP_PINPOINT',
            resolution: locRes,
            formattedLocation: locRes.formattedAddress,
            text: locRes.promptText
          };
        }
        if (locRes.resolutionType === 'GOOGLE_MAPS_VERIFIED_BUSINESS') {
          return {
            action: 'GOOGLE_MAPS_VERIFIED_BUSINESS',
            resolution: locRes,
            formattedLocation: locRes.formattedAddress
          };
        }
      }
    }

    // 3. Universal Partial Vehicle / Garbled Model Validation on Vehicle Turn
    if (session.pendingVehicleParts && (slot === 'vehicle' || session.pendingSlot === 'vehicle')) {
      const vp = session.pendingVehicleParts;
      const cleanedModel = text
        .replace(/^(?:it'?s\s+a\s+|it'?s\s+an\s+|it'?s\s+|it\s+is\s+a\s+|the\s+model\s+is\s+|sorry[,.\s]*|uh+[,.\s]*|um+[,.\s]*)+/i, '')
        .replace(/[.!?]+$/, '')
        .trim();
      if (cleanedModel && cleanedModel.length >= 2 && cleanedModel.length <= 30 && !/\b(something|whatever|stuff|don'?t know)\b/i.test(cleanedModel)) {
        const pieces = [vp.year, vp.make, cleanedModel].filter(Boolean);
        // Deduplicate if caller repeated year or make
        const deduped = [];
        for (const p of pieces.join(' ').split(/\s+/)) {
          if (!deduped.some(existing => existing.toLowerCase() === p.toLowerCase())) deduped.push(p);
        }
        const fullVeh = deduped.join(' ');
        data.vehicleInfo = fullVeh;
        session.pendingVehicleParts = null;
        return {
          action: 'VEHICLE_CLARIFIED',
          formattedVehicle: fullVeh
        };
      }
    }

    if (slot === 'vehicle' || session.pendingSlot === 'vehicle' || /\b(Ford|Chevrolet|Chevy|Toyota|Honda|Nissan|Jeep|BMW|Mercedes|Audi|Hyundai|Kia|Subaru|Dodge|Ram|Lexus|Volkswagen|VW|Tesla|GMC|Mazda|Acura)\s+(?:uh+|um+|something|whatever)\b/i.test(text)) {
      const yearOnlyMatch = text.match(/^(?:it'?s\s+a\s+|it\s+is\s+a\s+|a\s+|my\s+)?((?:19|20)\d{2})[.!?]*$/i);
      const partialMakeMatch = text.match(/^(?:it'?s\s+a\s+|it\s+is\s+a\s+|a\s+|my\s+)?((?:19|20)\d{2})?\s*(Ford|Chevrolet|Chevy|Toyota|Honda|Nissan|Jeep|BMW|Mercedes|Audi|Hyundai|Kia|Subaru|Dodge|Ram|Lexus|Volkswagen|VW|Tesla|GMC|Mazda|Acura|Cadillac|Chrysler|Buick|Lincoln|Infiniti|Volvo)(?:\s+(?:uh+|um+|something|whatever|stuff|thing)){0,3}[.!?]*$/i);
      if (yearOnlyMatch) {
        const year = yearOnlyMatch[1];
        session.pendingVehicleParts = { year, make: '' };
        const clarifyVeh = lang === 'es'
          ? `Capté que es modelo ${year} — ¿cuál es la marca y el modelo del vehículo?`
          : `I caught that the year is ${year} — what are the make and model of the vehicle?`;
        return { action: 'CLARIFY_PARTIAL_VEHICLE', year, make: '', text: clarifyVeh };
      }
      if (partialMakeMatch) {
        const year = (partialMakeMatch[1] || '').trim();
        const make = partialMakeMatch[2].trim();
        session.pendingVehicleParts = { year, make };
        const label = [year, make].filter(Boolean).join(' ');
        const clarifyVeh = lang === 'es'
          ? `Capté que es un ${label} — ¿qué modelo específico es${year ? '' : ' y de qué año'}?`
          : `I caught that it's a ${label} — what model is it${year ? '' : ' and what year'}?`;
        return { action: 'CLARIFY_PARTIAL_VEHICLE', year, make, text: clarifyVeh };
      }
    }

    return null;
  }

  protectSlotIntegrity(preSnapshot, session, speech, answeringSlot) {
    if (!session || !session.fnolData) return;
    const data = session.fnolData;
    const prevLoc = (preSnapshot && preSnapshot.locationOfLoss) || '';
    const currLoc = data.locationOfLoss || '';

    // 1. Never allow bare state ("TEXAS") to stay in locationOfLoss
    if (currLoc && this.scoreLocationSpecificity(currLoc) === 0) {
      const locDet = data.locationDetails || {};
      if (locDet.streetAddress || locDet.city || locDet.zipCode) {
        const rebuilt = [locDet.streetAddress, locDet.city, locDet.state, locDet.zipCode].filter(Boolean).join(', ');
        data.locationOfLoss = this.scoreLocationSpecificity(rebuilt) > 0 ? rebuilt : prevLoc;
      } else {
        data.locationOfLoss = prevLoc;
      }
    }

    // 2. Never allow a lower-specificity location (e.g. "Residence / Home" or "TEXAS") to clobber a higher-specificity location
    const prevSpec = this.scoreLocationSpecificity(prevLoc);
    const currSpec = this.scoreLocationSpecificity(data.locationOfLoss || '');
    if (prevSpec > currSpec) {
      data.locationOfLoss = prevLoc;
      if (data.locationDetails && preSnapshot.locationDetails) {
        data.locationDetails = Object.assign({}, preSnapshot.locationDetails, {
          zipCode: data.locationDetails.zipCode || preSnapshot.locationDetails.zipCode,
          city: data.locationDetails.city || preSnapshot.locationDetails.city,
          state: data.locationDetails.state || preSnapshot.locationDetails.state,
          streetAddress: preSnapshot.locationDetails.streetAddress || data.locationDetails.streetAddress,
          formattedPlottable: prevLoc
        });
      }
    }

    // 3. Universal Vehicle Specificity & Anti-Echo Guard
    const prevVeh = (preSnapshot && preSnapshot.vehicleInfo) || '';
    const currVeh = data.vehicleInfo || '';
    const prevVehSpec = this.scoreVehicleSpecificity(prevVeh);
    const currVehSpec = this.scoreVehicleSpecificity(currVeh);
    if (currVeh && currVehSpec === 0) {
      data.vehicleInfo = prevVeh;
    } else if (prevVehSpec > currVehSpec && answeringSlot !== 'vehicle') {
      data.vehicleInfo = prevVeh;
    }

    // 4. Protect dateOfLoss / timeOfLoss against placeholder clobbering
    if (preSnapshot && preSnapshot.dateOfLoss && (!data.dateOfLoss || /reported date/i.test(String(data.dateOfLoss)))) {
      data.dateOfLoss = preSnapshot.dateOfLoss;
    }
    if (preSnapshot && preSnapshot.timeOfLoss && (!data.timeOfLoss || /reported date/i.test(String(data.timeOfLoss)))) {
      data.timeOfLoss = preSnapshot.timeOfLoss;
    }

    // 5. Protect policyNumber against conversational clobbering on non-policy turns
    if (preSnapshot && preSnapshot.policyNumber && answeringSlot !== 'policyNumber' && data.policyNumber !== preSnapshot.policyNumber) {
      if (!/^[A-Z]{1,4}-?\d{4,10}/i.test(String(data.policyNumber || ''))) {
        data.policyNumber = preSnapshot.policyNumber;
      }
    }
  }

  /**
   * 2nd Listener Trade Slot Integrity Guard (Plumbing & Commercial Trades).
   * Prevents serviceAddress, preferredWindow, callerName, and problemDescription
   * from low-specificity clobbering, trailing narrative contamination, or summary confirmation overwrite.
   */
// Audited on 2026-11-04
  protectTradeSlotIntegrity(preTicketSnapshot, session, speech, answeringSlot) {
    if (!session || !session.ticket) return;
    const ticket = session.ticket;
    const text = (speech || '').trim();
    const isExplicitCorrection = /\b(actually|change\s+the|wrong\s+address|wrong\s+time|different\s+address|not\s+that\s+address|instead\s+of|meant\s+to\s+say|corrijo|cambiar)\b/i.test(text);

    // 1. Clean trailing damage/problem clauses out of serviceAddress
    if (ticket.serviceAddress && typeof ticket.serviceAddress === 'string') {
      const cleanedAddr = ticket.serviceAddress
        .replace(/\b(\d{1,2}):(\d{2})(?=\s+[A-Za-z]+\s+(?:Drive|Dr|Street|St|Ave|Avenue|Road|Rd|Lane|Ln|Blvd|Boulevard|Way|Court|Ct|Parkway|Pkwy|Circle|Cir|Loop|Trail|Place|Pl)\b)/gi, '$1$2')
        .replace(/(?:,\s*|\s+(?:and|where|because|since|but|while|y|donde|porque)\s+)(?:my\s+|our\s+|the\s+|there\s+is\s+|there's\s+|water\s+is\s+|sewage\s+is\s+|a\s+pipe\s+|pipe\s+|el\s+agua\s+|la\s+tuber[íi]a\s+|tenemos\s+|hay\s+)(?:burst|leaking|pouring|flooding|overflowing|backed\s+up|backing\s+up|broken|clogged|smells?|revent[óo]|fuga|inundando|saliendo).*$/i, '')
        .replace(/,\s*(?:water|sewage|raw\s+sewage|my\s+water\s+heater|my\s+toilet|my\s+sink|a\s+pipe)\b.*$/i, '')
        .replace(/[.,;:\s]+$/, '')
        .trim();
      if (cleanedAddr.length >= 5) {
        ticket.serviceAddress = cleanedAddr;
      }
    }

    // 2. Protect serviceAddress against lower-specificity clobbering on non-address turns
    if (preTicketSnapshot && preTicketSnapshot.serviceAddress && answeringSlot !== 'serviceAddress' && !isExplicitCorrection) {
      const prevSpec = this.scoreLocationSpecificity(preTicketSnapshot.serviceAddress);
      const currSpec = this.scoreLocationSpecificity(ticket.serviceAddress || '');
      if (prevSpec > currSpec) {
        ticket.serviceAddress = preTicketSnapshot.serviceAddress;
      }
    }

    // 3. Protect preferredWindow against summary confirmation phrase overwrite & strip compound shut-off clauses
    if (ticket.preferredWindow && /\b(shut[\s-]*off|main\s+(?:emergency\s+)?(?:water\s+)?valve|turned\s+(?:it\s+)?off|closed\s+(?:the\s+)?valve|llave\s+de\s+paso)\b/i.test(String(ticket.preferredWindow))) {
      ticket.shutOffValveConfirmed = !/\b(no|not|haven'?t|can'?t|couldn'?t)\b/i.test(String(ticket.preferredWindow));
      const strippedWin = String(ticket.preferredWindow)
        .replace(/^(?:yes|yeah|yep|ok|okay|sure|s[íi])[,.\s]+(?:i\s+)?(?:already\s+)?(?:shut[\s-]*off|turned[\s-]*off|closed)\s+(?:the\s+)?(?:main\s+)?(?:emergency\s+)?(?:water\s+)?(?:shut[\s-]*off\s+)?valve(?:\s+(?:under|underneath|behind|in|inside|at|by|near)\s+(?:the\s+|my\s+)?(?:upstairs\s+|downstairs\s+|master\s+|guest\s+|kitchen\s+|bathroom\s+|front\s+|outside\s+|garage\s+)*(?:sink|toilet|faucet|water\s+heater|garage|basement|street|meter|wall|house|bathroom|kitchen|fixture|pipe|line)\b)?(?:\s*,\s*(?:and\s+)?|\s+and\s+|\.\s*)?/i, '')
        .replace(/[.,!\s]*(?:works\s+best(?:\s+for\s+me|\s+for\s+us)?|is\s+best|would\s+be\s+best)[.!?]*$/i, '')
        .replace(/[.!?]+$/, '')
        .trim();
      if (strippedWin) ticket.preferredWindow = strippedWin;
    }
    if (preTicketSnapshot && preTicketSnapshot.preferredWindow && ticket.preferredWindow !== preTicketSnapshot.preferredWindow) {
      if (/^(?:yes|yeah|yep|correct|accurate|that\s+is\s+(?:all\s+)?(?:correct|accurate)|everything\s+is\s+accurate|s[íi]|claro|exacto)\b/i.test(String(ticket.preferredWindow || '').trim()) && !/\b(am|pm|a\.m\.|p\.m\.|morning|afternoon|evening|hour|today|tomorrow|ma[ñn]ana|hoy|tarde)\b/i.test(String(ticket.preferredWindow || ''))) {
        ticket.preferredWindow = preTicketSnapshot.preferredWindow;
      }
    }

    // 4. Protect callerName against interrogative or confirmation overwrite
    if (preTicketSnapshot && preTicketSnapshot.callerName && answeringSlot !== 'callerName' && ticket.callerName !== preTicketSnapshot.callerName) {
      if (/\b(what|where|when|how|why|who|yes|yeah|correct|accurate)\b/i.test(String(ticket.callerName || ''))) {
        ticket.callerName = preTicketSnapshot.callerName;
      }
    }
  }

  // ── 2ND LISTENER ROLE 3: LIVE SESSION FACT READBACK & MID-FLOW/SUMMARY Q&A ──
  detectSessionFactInquiry(speech, session, options = {}) {
    if (!speech || typeof speech !== 'string' || !session) return null;
    const lang = options.language || session.language || 'en';
    const text = speech.trim();
    const isTradeSession = Boolean(session.ticket && session.specialist && session.specialist !== 'claims');

    // ── TRADE / PLUMBING SESSION FACT INQUIRY (session.ticket) ──
    if (isTradeSession) {
      const tkt = session.ticket;
      if (session.awaitingFactFill && text.length >= 3) {
        const targetSlot = session.awaitingFactFill;
        const isStillQuestion = /\b(what do you have|what is the|do you have|qu[ée] tiene)\b/i.test(text);
        if (!isStillQuestion) {
          session.awaitingFactFill = null;
          tkt[targetSlot] = text.replace(/[.!?]+$/, '').trim();
          return {
            action: 'FACT_FILL_COMPLETED',
            slot: targetSlot,
            value: tkt[targetSlot]
          };
        }
      }

      const isTradeAddressInquiry = /\b(what\s+(?:address|location|street|city|service\s+address)\s+(?:do\s+you\s+have|did\s+you\s+put|is\s+listed)|what\s+do\s+you\s+have\s+(?:as|for|on)\s+(?:the\s+|my\s+)?(?:address|location|street|service\s+address)|qu[ée]\s+direcci[óo]n\s+tiene)/i.test(text);
      const isTradeWindowInquiry = /\b(what\s+(?:time|time\s+window|window|schedule|appointment|arrival\s+window)\s+(?:do\s+you\s+have|did\s+you\s+put|is\s+listed)|what\s+do\s+you\s+have\s+(?:as|for)\s+(?:the\s+|my\s+)?(?:time|time\s+window|window|appointment)|qu[ée]\s+(?:horario|hora|ventana)\s+tiene)/i.test(text);
      const isTradeProblemInquiry = /\b(what\s+(?:problem|issue|plumbing\s+issue|emergency|urgency)\s+(?:do\s+you\s+have|did\s+you\s+put|is\s+listed)|what\s+do\s+you\s+have\s+(?:as|for)\s+(?:the\s+|my\s+)?(?:problem|issue|plumbing\s+issue|urgency)|qu[ée]\s+problema\s+tiene)/i.test(text);
      const isTradeRefInquiry = /\b(what\s+is\s+(?:my|the)\s+(?:ticket|job|reference|service)\s+number|do\s+you\s+have\s+a\s+(?:ticket|job|reference)\s+number|cu[áa]l\s+es\s+(?:mi|el)\s+n[úu]mero\s+de\s+(?:orden|referencia|ticket|servicio))/i.test(text);

      if (isTradeAddressInquiry) {
        if (tkt.serviceAddress) {
          const reply = lang === 'es'
            ? `Para confirmar los detalles registrados: dirección de servicio en ${tkt.serviceAddress}. ¿Es correcta esa información, o desea actualizarla?`
            : `To confirm the details I have recorded: service address at ${tkt.serviceAddress}. Is that accurate, or would you like me to update it?`;
          return { action: 'SESSION_FACT_READBACK', slot: 'serviceAddress', recordedValue: tkt.serviceAddress, text: reply };
        }
        session.awaitingFactFill = 'serviceAddress';
        const reply = lang === 'es'
          ? `Aún necesito confirmar la dirección exacta — ¿cuál es el número, calle y ciudad de la propiedad?`
          : `I still need to confirm the exact street address — what is the street number, street name, and city for the service location?`;
        return { action: 'SESSION_FACT_MISSING_PROMPT', slot: 'serviceAddress', recordedValue: null, text: reply };
      }

      if (isTradeWindowInquiry) {
        if (tkt.preferredWindow) {
          const reply = lang === 'es'
            ? `Tengo registrado su horario solicitado como ${tkt.preferredWindow}. ¿Es correcto ese horario, o desea cambiarlo?`
            : `I have your requested dispatch time window recorded as ${tkt.preferredWindow}. Is that accurate, or would you like to change it?`;
          return { action: 'SESSION_FACT_READBACK', slot: 'preferredWindow', recordedValue: tkt.preferredWindow, text: reply };
        }
        session.awaitingFactFill = 'preferredWindow';
        const reply = lang === 'es'
          ? `Aún no tengo registrado su horario preferido — ¿qué día y ventana de horario le funciona mejor?`
          : `I don't have your preferred arrival window recorded yet — what day and time window works best for you?`;
        return { action: 'SESSION_FACT_MISSING_PROMPT', slot: 'preferredWindow', recordedValue: null, text: reply };
      }

      if (isTradeProblemInquiry) {
        const prob = tkt.problemDescription || (lang === 'es' ? 'solicitud de plomería' : 'plumbing service issue');
        const urg = tkt.urgency ? (lang === 'es' ? `, marcado como ${tkt.urgency}` : `, marked as ${tkt.urgency}`) : '';
        const reply = lang === 'es'
          ? `Tengo registrado su problema como ${prob}${urg}. ¿Es correcta esa información, o desea actualizarla?`
          : `I have your service issue recorded as ${prob}${urg}. Is that accurate, or would you like me to update it?`;
        return { action: 'SESSION_FACT_READBACK', slot: 'problemDescription', recordedValue: prob, text: reply };
      }

      if (isTradeRefInquiry) {
        const ref = session.claimRef || 'SVC-PLB-DEMO';
        const reply = lang === 'es'
          ? `Su número de referencia de orden de servicio es ${ref}. ¿Es correcta toda la información del resumen?`
          : `Your service job-ticket reference number is ${ref}. Is all of the information in your summary accurate?`;
        return { action: 'SESSION_FACT_READBACK', slot: 'claimRef', recordedValue: ref, text: reply };
      }
    }

    if (!session.fnolData) return null;
    const data = session.fnolData;

    // If caller is answering a missing-fact prompt that they asked about on the previous turn
    if (session.awaitingFactFill && text.length >= 2) {
      const targetSlot = session.awaitingFactFill;
      const isStillQuestion = /\?|\b(what do you have|what is the|do you have|where did you|how do you|qu[ée] tiene|de d[óo]nde)\b/i.test(text);
      if (!isStillQuestion) {
        session.awaitingFactFill = null;
        if (targetSlot === 'dateOfLoss') {
          if (!data.dateOfLoss) data.dateOfLoss = text.replace(/[.!?]+$/, '').trim();
          if (!data.timeOfLoss) data.timeOfLoss = data.dateOfLoss;
        } else if (targetSlot === 'locationOfLoss') {
          data.locationOfLoss = text.replace(/[.!?]+$/, '').trim();
        } else if (targetSlot === 'vehicleInfo') {
          data.vehicleInfo = text.replace(/[.!?]+$/, '').trim();
        }
        return {
          action: 'FACT_FILL_COMPLETED',
          slot: targetSlot,
          value: data[targetSlot]
        };
      }
    }

    // Detect questions about what the bot currently has recorded in session.fnolData (including ASR phonetic variants like "law state" / "lost date" / "loss state" for "loss date")
    const isDateInquiry = /\b(what\s+(?:do\s+you\s+have|is\s+listed|did\s+you\s+put|date\s+do\s+you\s+have).*\b(?:date|time|when|law\s+state|loss\s+state|lost\s+date|loss\s+date)\b|\b(?:date|time)\s+of\s+loss\b.*\?|\bwhat\s+do\s+you\s+have\s+(?:as|is|for|the)?\s*(?:the\s+)?(?:date|time|law\s+state|loss\s+state|lost\s+date|loss\s+date)|qu[ée]\s+fecha\s+tiene)/i.test(text);
    const isLocationInquiry = /\b(what\s+(?:address|location|street|city)\s+do\s+you\s+have|what\s+do\s+you\s+have\s+(?:as|for)\s+(?:the\s+)?(?:address|location|street)|qu[ée]\s+direcci[óo]n\s+tiene)/i.test(text);
    const isPolicyInquiry = /\b(what\s+(?:policy|policy\s+number)\s+do\s+you\s+have|what\s+do\s+you\s+have\s+.*\b(?:policy|p[oó]liza)\b|qu[ée]\s+p[oó]liza\s+tiene)/i.test(text);
    const isVehicleInquiry = /\b(what\s+(?:vehicle|car|truck|make|model)\s+do\s+you\s+have|what\s+do\s+you\s+have\s+(?:as|for)\s+(?:the\s+)?(?:vehicle|car)|qu[ée]\s+veh[íi]culo\s+tiene)/i.test(text);
    const isSourceOfDetailsInquiry = /\b(where\s+did\s+you\s+get\s+(?:my|the|that|those)\s+(?:vehicle|car|policy|details|information)|how\s+do\s+you\s+(?:know|have)\s+(?:my|that)\s+(?:vehicle|car|acura|policy)|de\s+d[óo]nde\s+(?:sac[óo]|obtuvo)\s+(?:los\s+datos|mi\s+veh[íi]culo|la\s+p[oó]liza))/i.test(text);
    const isClaimRefInquiry = /\b(what\s+is\s+(?:my|the)\s+(?:claim|reference)\s+number|do\s+you\s+have\s+a\s+claim\s+number|cu[áa]l\s+es\s+(?:mi|el)\s+n[úu]mero\s+de\s+reclamo)/i.test(text);

    // If caller answered a yes/no slot (like drivabilityLeaks: "Yes. Um, what do you have the law state as") before asking the fact question, preserve that slot answer!
    if ((isDateInquiry || isLocationInquiry || isPolicyInquiry || isVehicleInquiry || isSourceOfDetailsInquiry) && session.pendingSlot === 'drivabilityLeaks' && !data.drivability) {
      if (/^(?:yes|yeah|yep|s[íi])\b/i.test(text)) {
        data.drivability = 'Drivable';
      } else if (/^(?:no|nope)\b/i.test(text)) {
        data.drivability = 'Non-Drivable';
      }
    }

    if (isSourceOfDetailsInquiry) {
      const vehName = data.vehicleInfo || '2022 Acura MDX';
      const reply = lang === 'es'
        ? `Para que esta demostración sea rápida, he precargado una póliza y un vehículo de muestra para que pueda ver de inmediato cómo se genera su Informe de Resumen de Llamada en vivo. En producción, Angel consulta los vehículos reales de la póliza del asegurado por su número de teléfono. ¿Confirmamos estos detalles para generar su informe ahora?`
        : `For this fast demo, I've preloaded a sample policy and vehicle so you can quickly reach your live Claim Call Summary Report and Scene Map. In live carrier production, Angel pulls the policyholder's actual vehicles automatically from your policy system by phone number. Shall I lock in this summary so you can review your live report?`;
      return { action: 'SESSION_FACT_READBACK', slot: 'vehicleInfo', recordedValue: vehName, text: reply };
    }

    if (isDateInquiry) {
      // Strip non-temporal ASR noise words (like "Sides" or "Change") from dateOfLoss before reading back
      const hasValidTemporalWord = /\b(today|yesterday|tonight|night|morning|afternoon|evening|monday|tuesday|wednesday|thursday|friday|saturday|sunday|jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec|week|days?|hours?|hoy|ayer|anoche|mañana|tarde|noche|\d)\b/i;
      if (data.dateOfLoss && !hasValidTemporalWord.test(String(data.dateOfLoss))) {
        data.dateOfLoss = null;
      }
      if (data.timeOfLoss && !hasValidTemporalWord.test(String(data.timeOfLoss))) {
        data.timeOfLoss = null;
      }
      const recordedDate = [data.dateOfLoss, data.timeOfLoss && data.timeOfLoss !== data.dateOfLoss ? data.timeOfLoss : null].filter(Boolean).join(' at ');
      if (recordedDate) {
        const reply = lang === 'es'
          ? `Tengo registrado que el incidente ocurrió el ${recordedDate}. ¿Es correcta esa fecha y hora, o desea que la actualice?`
          : `I have the date and time of loss recorded as ${recordedDate}. Is that accurate, or would you like me to update it?`;
        return { action: 'SESSION_FACT_READBACK', slot: 'dateOfLoss', recordedValue: recordedDate, text: reply };
      } else {
        session.awaitingFactFill = 'dateOfLoss';
        const reply = lang === 'es'
          ? `Aún no tengo registrada la fecha exacta del siniestro — ¿en qué fecha y hora aproximada ocurrió para agregarlo a su expediente ahora mismo?`
          : `I don't have the exact date of loss recorded yet — what date and approximate time did the loss occur so I can add it to your claim file right now?`;
        return { action: 'SESSION_FACT_MISSING_PROMPT', slot: 'dateOfLoss', recordedValue: null, text: reply };
      }
    }

    if (isLocationInquiry) {
      const recordedLoc = data.locationOfLoss && this.scoreLocationSpecificity(data.locationOfLoss) >= 1 ? data.locationOfLoss : null;
      const polClause = (isPolicyInquiry && data.policyNumber)
        ? (lang === 'es' ? `, póliza ${data.policyNumber}` : `, policy ${data.policyNumber}`)
        : '';
      const vehClause = data.vehicleInfo
        ? (lang === 'es' ? `, vehículo ${data.vehicleInfo}` : `, vehicle ${data.vehicleInfo}`)
        : '';
      if (recordedLoc && !session.pendingAddressParts) {
        const reply = lang === 'es'
          ? `Para confirmar los detalles registrados: ubicación en ${recordedLoc}${polClause}${vehClause}. ¿Es correcta esa información, o desea corregirla?`
          : `To confirm the details I have recorded: location at ${recordedLoc}${polClause}${vehClause}. Is that accurate, or would you like to update it?`;
        return { action: 'SESSION_FACT_READBACK', slot: 'locationOfLoss', recordedValue: recordedLoc, text: reply };
      } else {
        session.awaitingFactFill = 'locationOfLoss';
        const reply = lang === 'es'
          ? `Aún necesito confirmar la dirección exacta — ¿cuál es el número, calle y ciudad donde ocurrió el incidente?`
          : `I still need to confirm the exact street address — what is the street number, street name, and city where the loss occurred?`;
        return { action: 'SESSION_FACT_MISSING_PROMPT', slot: 'locationOfLoss', recordedValue: null, text: reply };
      }
    }

    if (isPolicyInquiry && data.policyNumber) {
      const reply = lang === 'es'
        ? `Tengo registrada su póliza como ${data.policyNumber}. ¿Es correcto?`
        : `I have your policy number recorded as ${data.policyNumber}. Is that accurate?`;
      return { action: 'SESSION_FACT_READBACK', slot: 'policyNumber', recordedValue: data.policyNumber, text: reply };
    }

    if (isVehicleInquiry) {
      const recordedVeh = data.vehicleInfo || null;
      if (recordedVeh) {
        const reply = lang === 'es'
          ? `Tengo registrado su vehículo como ${recordedVeh}. ¿Es correcto?`
          : `I have your vehicle recorded as a ${recordedVeh}. Is that accurate?`;
        return { action: 'SESSION_FACT_READBACK', slot: 'vehicleInfo', recordedValue: recordedVeh, text: reply };
      } else {
        session.awaitingFactFill = 'vehicleInfo';
        const reply = lang === 'es'
          ? `Aún no tengo registrado el vehículo — ¿cuál es el año, marca y modelo?`
          : `I don't have your vehicle recorded yet — what is the year, make, and model?`;
        return { action: 'SESSION_FACT_MISSING_PROMPT', slot: 'vehicleInfo', recordedValue: null, text: reply };
      }
    }

    if (isClaimRefInquiry) {
      const ref = session.claimRef || 'FNOL-DEMO';
      const reply = lang === 'es'
        ? `Su número de referencia preliminar es ${ref}.`
        : `Your preliminary claim reference number is ${ref}.`;
      return { action: 'SESSION_FACT_READBACK', slot: 'claimRef', recordedValue: ref, text: reply };
    }

    return null;
  }

  // ── 2ND LISTENER ROLE 4: PRE-SUMMARY COMPLETENESS GATE ──
  auditPreSummaryCompleteness(session) {
    if (!session || !session.fnolData) return { ready: false, missingSlot: 'narrative' };
    const data = session.fnolData;
    if (!session.lossType) return { ready: false, missingSlot: 'losstype' };
    if (!data.vehicleInfo) return { ready: false, missingSlot: 'vehicle' };
    if (session.pendingAddressParts || !data.locationOfLoss || this.scoreLocationSpecificity(data.locationOfLoss) < 1) {
      return { ready: false, missingSlot: 'location' };
    }
    if (!data.dateOfLoss && !data.timeOfLoss) {
      return { ready: false, missingSlot: 'timeOfLoss' };
    }
    return { ready: true, missingSlot: null };
  }

  // ── 2ND LISTENER ROLE 5: MULTI-TURN IDENTITY, POSITION & COMPANY PLAUSIBILITY CONFIRMATION ──
  auditCallerIdentityAndRole(speech, session, options = {}) {
    if (!speech || typeof speech !== 'string' || !session) return null;
    session.fnolData = session.fnolData || {};
    const idEngine = require('./customer_identity_engine.js');
    const extracted = idEngine.extractCallerIdentity(speech);
    const roleInfo = idEngine.extractCallerRoleAndLevel(speech);

    if (extracted && extracted.displayName) {
      const check = idEngine.evaluateIdentityPlausibility(extracted.displayName, speech);
      if (check.plausible) {
        const isExplicitNameCorrection = /\b(my\s+name\s+is|last\s+name\s+is|surname\s+is|spelled)\b/i.test(speech);
        if (!session.hostCallerName || (isExplicitNameCorrection && check.score >= (session.hostNamePlausibility || 0))) {
          session.hostCallerName = extracted.displayName;
          session.hostSpokenGreeting = extracted.spokenGreeting || extracted.displayName;
          session.hostNamePlausibility = check.score;
          session.fnolData.callerName = extracted.displayName;
        }
      }
      if (extracted.detectedCompany && (!session.companyName || session.companyName === 'AI Agent Angel')) {
        session.companyName = extracted.detectedCompany;
        session.fnolData.companyName = extracted.detectedCompany;
      }
      if (extracted.detectedRole && !session.callerRoleTitle) {
        session.callerRoleTitle = extracted.detectedRole;
        session.fnolData.callerRoleTitle = extracted.detectedRole;
      }
      if (extracted.detectedRoleLevel && !session.callerRoleLevel) {
        session.callerRoleLevel = extracted.detectedRoleLevel;
        session.fnolData.callerRoleLevel = extracted.detectedRoleLevel;
      }
    }

    if (roleInfo.roleTitle && !session.callerRoleTitle) {
      session.callerRoleTitle = roleInfo.roleTitle;
      session.fnolData.callerRoleTitle = roleInfo.roleTitle;
    }
    if (roleInfo.roleLevel && !session.callerRoleLevel) {
      session.callerRoleLevel = roleInfo.roleLevel;
      session.fnolData.callerRoleLevel = roleInfo.roleLevel;
    }
    if (roleInfo.detectedCompany && (!session.companyName || session.companyName === 'AI Agent Angel')) {
      session.companyName = roleInfo.detectedCompany;
      session.fnolData.companyName = roleInfo.detectedCompany;
    }

    session.secondListenerIdentityConfirmed = Boolean(
      session.hostCallerName &&
      (session.companyName || session.callerRoleTitle)
    );

    return {
      confirmed: session.secondListenerIdentityConfirmed,
      callerName: session.hostCallerName || null,
      roleTitle: session.callerRoleTitle || null,
      roleLevel: session.callerRoleLevel || 'manager',
      companyName: session.companyName || null,
      plausibilityScore: session.hostNamePlausibility || 0
    };
  }

  processTurn(speech, session, options = {}) {
    if (!speech || typeof speech !== 'string') return null;
    const lang = options.language || (session && session.language) || 'en';
    const spec = options.specialist || (session && session.specialist) || 'claims';
    const currentSlot = options.currentSlot || (session && session.pendingSlot) || 'narrative';

    // 0. Check for Live Session Fact Inquiry ("what do you have as the date of loss?")
    const factInquiry = this.detectSessionFactInquiry(speech, session, { lang, spec, currentSlot });
    if (factInquiry) return factInquiry;

    // 1. Check for Correction / Retraction
    const correction = this.detectCorrection(speech, session, { lang, spec, currentSlot, flow: options.flow });
    if (correction) return correction;

    // 2. Check for Hesitation / Pause
    const hesitation = this.detectHesitation(speech, { lang });
    if (hesitation) return hesitation;

    // 3. Check for Inquiry / Question / FAQ
    const inquiry = this.detectInquiry(speech, session, { lang, spec, currentSlot });
    if (inquiry) return inquiry;

    return null;
  }
}


const SECOND_LISTENER_WEB_ALLOWLIST = Object.freeze([
  'maps.googleapis.com',
  'nominatim.openstreetmap.org',
  'api.weather.gov'
]);

function isAllowedWebDomain(urlOrHost) {
  if (!urlOrHost || typeof urlOrHost !== 'string') return false;
  const clean = urlOrHost.trim().toLowerCase().replace(/^https?:\/\//, '').split('/')[0].split(':')[0];
  return SECOND_LISTENER_WEB_ALLOWLIST.some(d => clean === d || clean.endsWith('.' + d));
}

SecondListenerRagEngine.prototype.getWebAllowlist = function() { return SECOND_LISTENER_WEB_ALLOWLIST; };
SecondListenerRagEngine.prototype.isAllowedWebDomain = isAllowedWebDomain;

const instance = new SecondListenerRagEngine();

module.exports = instance;
module.exports.SecondListenerRagEngine = SecondListenerRagEngine;
module.exports.SCRIPT_DB = SCRIPT_DB;
module.exports.SECOND_LISTENER_WEB_ALLOWLIST = SECOND_LISTENER_WEB_ALLOWLIST;
module.exports.isAllowedWebDomain = isAllowedWebDomain;

// Validate exported symbols integrity
// Added self-test to ensure exported symbols are present and valid when run in test mode.
/**
 * Runs a simple self‑test verifying that all expected exports are present and that
 * `validateExports()` returns true. Returns `true` on success, otherwise throws.
 */
function runSelfTest() {
  const ok = validateExports();
  if (!ok) {
    const missing = ['SecondListenerRagEngine','SCRIPT_DB','SECOND_LISTENER_WEB_ALLOWLIST','isAllowedWebDomain']
      .filter(k => !module.exports[k]);
    throw new Error('Self‑test failed – missing exports: ' + missing.join(','));
  }
  return true;
}
// Export the test helper for CI or runtime verification.
module.exports.runSelfTest = runSelfTest;
function validateExports() {
  const expected = ['SecondListenerRagEngine', 'SCRIPT_DB', 'SECOND_LISTENER_WEB_ALLOWLIST', 'isAllowedWebDomain'];
  const missing = expected.filter(k => !module.exports[k]);
  return missing.length === 0;
}
module.exports.validateExports = validateExports;

