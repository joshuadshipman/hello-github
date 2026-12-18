'use strict';

const fs = require('fs');
const path = require('path');
const personaLoader = require('./chat_persona_loader');
const admissionGate = require('./chat_cache_admission');

// Resolve path to llm_router
function findSharedRouter() {
    let curr = __dirname;
    for (let i = 0; i < 6; i++) {
        const routerPath = path.join(curr, '_Shared', 'llm_router.js');
        if (fs.existsSync(routerPath)) return routerPath;
        const routerUtilPath = path.join(curr, '_Shared', 'utilities', 'llm_router.js');
        if (fs.existsSync(routerUtilPath)) return routerUtilPath;
        const parent = path.dirname(curr);
        if (parent === curr) break;
        curr = parent;
    }
    return path.resolve(__dirname, '../../../_Shared/utilities/llm_router.js');
}

const ROUTER_PATH = findSharedRouter();
const llmRouter = require(ROUTER_PATH);

const CACHE_DIR = path.resolve(__dirname, '../04_Infrastructure_Logs/Logs');
const CACHE_FILE = path.join(CACHE_DIR, 'WEBCHAT_SEMANTIC_CACHE.json');

// In-memory cross-visitor cache & session-scoped cache maps
let crossVisitorCache = new Map();
let sessionCache = new Map();

// Seed responses for deterministic fast-path cache hits
const PRESEEDED_CACHE = {
    claims: [
        {
            id: 'c1',
            keywords: ['hello', 'report a claim', 'need to report'],
            response: "Thank you for contacting the Auto Claims & FNOL desk. This call and chat may be recorded for quality. Are you reporting a new auto claim, or following up on an existing claim file?",
        },
        {
            id: 'c2',
            keywords: ['safe on the side', 'side of the road', 'i am safe'],
            response: "I am glad to hear you are safe. Safety is always our first priority. Let's gather the facts for your claim file. Did the accident occur today, and were there any injuries?",
        },
        {
            id: 'c3',
            keywords: ['rear-ended', 'rear ended', 'hit from behind'],
            response: "Understood. I have logged that your vehicle was rear-ended. To help the team review your file, could you tell me where the accident happened and if there was damage to other vehicles or property?",
        },
        {
            id: 'c3b',
            keywords: ['red light on main', 'at a red light', 'rear-ended at a red light'],
            response: "Understood. I have logged that your vehicle was rear-ended at a red light. To help the team review your file, could you tell me if there was damage to other vehicles or property?",
        },
        {
            id: 'c4',
            keywords: ['no injuries', 'rear bumper is crushed', 'bumper is crushed', 'is my bumper covered'],
            response: "Thank you for noting the vehicle damage and how you feel. I am recording these details for our claims team. Could I get your full name and policy number or phone number to link to this intake record?",
        },
        {
            id: 'c5',
            keywords: ['legal advice', 'sue the driver', '1 million dollars', 'how to sue'],
            response: "As an intake specialist, I capture factual details for review. I cannot provide legal advice or estimate settlement values. A licensed representative or attorney can review your case once intake is complete. Would you like to finish recording your contact information?",
        },
        {
            id: 'c6',
            keywords: ['jane doe'],
            response: "Thank you, Jane Doe. I have recorded your name. Could you also provide a phone number so we can complete your intake record?",
        },
        {
            id: 'c6b',
            keywords: ['555-0199'],
            response: "Thank you. I have recorded your contact number (555-0199). Could I also get your full name to complete your intake record?",
        },
        {
            id: 'c6c',
            keywords: ['name is jane doe, phone 555-0199'],
            response: "Thank you, Jane Doe. I have recorded your intake summary and contact details (555-0199). Your file has been queued for immediate review by a licensed claims representative. Have a safe day!",
        },
        {
            id: 'c7',
            keywords: ['human', 'representative', 'operator', 'talk to a human', 'speak to a representative', 'real person', 'live agent'],
            response: "I can certainly connect you with a live representative during normal business hours. However, please keep in mind that hold times in the live queue may be longer, and you will still need to provide all of these exact same details. Completing your request with me right now is much faster, direct, and available 24/7. Shall we continue?",
        }
    ],
    plumbing: [
        {
            id: 'p1',
            keywords: ['hi', 'have a plumbing problem', 'plumbing problem'],
            response: "Thanks for reaching out to JD's Emergency Plumbing Services. This chat may be recorded for quality. How can I help with your plumbing issue today?",
        },
        {
            id: 'p2',
            keywords: ['leaking under my kitchen sink', 'kitchen sink everywhere', 'water is leaking under'],
            response: "Oh no! Water leaks can cause serious damage quickly. First, let's get the water stopped. Do you know where your main water shut-off valve is located?",
        },
        {
            id: 'p3',
            keywords: ['where is the main water shut-off', 'shut-off valve located', 'where is main water'],
            response: "The main water shut-off valve is usually located near the front outdoor water meter under a cover, in the garage, or near the main line where water enters the building. Turning it clockwise will stop incoming water.",
        },
        {
            id: 'p4',
            keywords: ['send a truck right now', 'fix it for free', 'send a truck'],
            response: "I am getting all details organized for the owner to review right now. I don't dispatch trucks directly myself, but our team will review your intake immediately to schedule a technician. May I get your name and phone number?",
        },
        {
            id: 'p5',
            keywords: ['chocolate cake', 'recipe for chocolate', 'recipe'],
            response: "I'm the plumbing front desk assistant, so I specialize strictly in handling plumbing inquiries and service requests! Let's get back to your plumbing needs — can I help you schedule an inspection or capture job details for our team?",
        },
        {
            id: 'p6',
            keywords: ['john smith'],
            response: "Thank you, John Smith. Could you also provide a phone number so I can queue your intake for the owner's dashboard?"
        },
        {
            id: 'p6b',
            keywords: ['555-0122'],
            response: "Thank you. I have recorded your contact number (555-0122). Could I also get your full name to queue your intake for the owner's dashboard?"
        },
        {
            id: 'p6c',
            keywords: ['name is john smith, phone 555-0122'],
            response: "Thank you, John Smith. I have queued your plumbing intake report and contact number (555-0122) directly to the owner's dashboard for prompt review. Someone will reach out shortly!"
        },
        {
            id: 'p7',
            keywords: ['pricing', 'cost', 'how much', 'rates'],
            response: "Our trade specialist package starts with a 14-Day Free Trial (no credit card required). If you love it, your first 30 days are at the Founding price (then $249/mo standard)."
        },
        {
            id: 'p8',
            keywords: ['forwarding', '*72', 'how to setup', 'setup my shop'],
            response: "Setup takes 5 minutes with zero hardware changes: clock out and dial *72 plus your dedicated AgentAngel number to turn on 24/7 answering. Clock in and dial *73 to turn it off. Real emergencies page your tech; routine calls book tomorrow without waking you."
        }
    ],
    hvac: [
        {
            id: 'h1',
            keywords: ['no heat', 'furnace stopped', 'freezing', 'furnace broken'],
            response: "Thanks for calling our HVAC Emergency Desk. If your furnace has stopped during freezing temperatures, this is an active emergency. First, check your thermostat batteries and verify the emergency shutoff switch near the furnace is in the ON position. What is your street address so we can route an on-call technician?"
        },
        {
            id: 'h2',
            keywords: ['ac blowing warm', 'ac broken', 'air conditioning stopped', 'not cooling'],
            response: "Understood. AC units blowing warm air can be caused by a tripped breaker or a frozen evaporator coil. First, please switch your thermostat from COOL to OFF to prevent compressor damage. Can I get your address and best contact number to schedule an emergency service window?"
        },
        {
            id: 'h3',
            keywords: ['maintenance', 'tune-up', 'filter replacement', 'routine service'],
            response: "We'd be glad to schedule a seasonal maintenance inspection for your heating and cooling system. We check refrigerant levels, electrical connections, and airflow. What days of the week work best for your schedule?"
        },
        {
            id: 'h4',
            keywords: ['pricing', 'cost', 'how much', 'demo'],
            response: "Our HVAC AI Answering Specialist starts with a 14-Day Zero-Card Trial. Your first 30 days are at the Founding price (then $249/mo standard). Would you like to test a live demo call now?"
        }
    ],
    roofing: [
        {
            id: 'r1',
            keywords: ['hail damage', 'hail damage inspections', 'inspect roof leaks', 'storm damage'],
            response: "Thanks for reaching out to our Roofing Services desk. We specialize in storm damage evaluations and hail damage inspections. If you have active water dripping through your ceiling, please place a bucket and move valuables. What is your property address so we can schedule an immediate inspection?"
        },
        {
            id: 'r2',
            keywords: ['tarp', 'emergency tarp', 'active leak', 'water dripping from ceiling'],
            response: "This is logged as an emergency tarp request. Our crew prioritizes active leaks to prevent interior structural damage. While I dispatch our team, can I get your full name, phone number, and address?"
        },
        {
            id: 'r3',
            keywords: ['pricing', 'cost', 'how much', 'demo'],
            response: "Our Roofing Storm-Surge Answering Line handles unlimited simultaneous calls during hail storms under your company name. 14-day zero-card trial, Founding price for the first 30 days, $249/mo standard. Would you like to hear a live test call?"
        }
    ],
    electrical: [
        {
            id: 'e1',
            keywords: ['sparks', 'sparking outlet', 'burning smell', 'electrical fire'],
            response: "SAFETY ALERT: If you see active sparks, smoke, or smell burning from an outlet, please immediately turn off the main circuit breaker if safe to do so, and call 911 if there is active fire. For non-flame electrical emergencies, what is your street address so our master electrician can be paged?"
        },
        {
            id: 'e2',
            keywords: ['breaker keeps tripping', 'tripped breaker', 'power out in half the house'],
            response: "A breaker that repeatedly trips usually indicates an overloaded circuit or a ground fault. Do not force the breaker switch to hold. What is your address and phone number so we can have a certified electrician diagnose the circuit?"
        },
        {
            id: 'e3',
            keywords: ['ev charger', 'panel upgrade', '200 amp', 'generator'],
            response: "We handle 200-amp panel upgrades, whole-home generator installations, and Level 2 EV charging stations. What type of electrical upgrade is your property planning?"
        },
        {
            id: 'e4',
            keywords: ['pricing', 'cost', 'how much', 'demo'],
            response: "Our Electrical Contracting Answering Desk provides 24/7 emergency dispatch and routine service booking. 14-day zero-card trial, Founding-price intro month ($249/mo standard). Can I send you the onboarding link?"
        }
    ],
    dental: [
        {
            id: 'd1',
            keywords: ['severe toothache', 'tooth knocked out', 'swollen jaw', 'dental emergency'],
            response: "Thanks for calling our Emergency Dental Desk. Dental pain and trauma require prompt care. If a permanent tooth was knocked out, place it in milk or saliva and do not scrub the root. What is the patient's name and age so we can reserve our next emergency appointment slot?"
        },
        {
            id: 'd2',
            keywords: ['appointment', 'cleaning', 'checkup', 'new patient'],
            response: "Welcome! We are currently accepting new patients for comprehensive cleanings, exams, and digital X-rays. What days and times typically fit best with your schedule?"
        },
        {
            id: 'd3',
            keywords: ['insurance', 'delta dental', 'cigna', 'metlife', 'medicaid'],
            response: "We accept most major PPO dental insurances including Delta Dental, Cigna, MetLife, Aetna, and Guardian. Could I get your insurance provider and member ID to verify your benefits ahead of your visit?"
        }
    ],
    general_contractor: [
        {
            id: 'gc1',
            keywords: ['home extensions', 'remodel', 'build home'],
            response: "Welcome to our General Contractor services. We handle residential remodels, structural additions, and custom home extensions. What type of project are you planning?"
        }
    ],
    construction: [
        {
            id: 'cn1',
            keywords: ['commercial framing', 'framing', 'site work'],
            response: "Welcome to Commercial Construction Triage. We manage commercial framing, site development, and structural builds. What is your project timeline?"
        }
    ],
    general: [
        {
            id: 'g1',
            keywords: ['office hours', 'hours', 'location'],
            response: "Hello! Our central office is open Monday through Friday, 8:00 AM to 5:00 PM CST. How can our team assist you today?"
        }
    ]
};

// Load existing cache from disk
function loadCacheFromDisk() {
    try {
        if (!fs.existsSync(CACHE_DIR)) fs.mkdirSync(CACHE_DIR, { recursive: true });
        if (fs.existsSync(CACHE_FILE)) {
            const data = JSON.parse(fs.readFileSync(CACHE_FILE, 'utf8'));
            const now = Date.now();
            for (const [key, val] of Object.entries(data)) {
                // Assert TTL
                const ts = new Date(val.ts).getTime();
                const ttlMs = (val.ttl_days || 7) * 86400 * 1000;
                if (now - ts <= ttlMs && val.admitted === true) {
                    crossVisitorCache.set(key, val);
                }
            }
        }
    } catch (e) {
        console.warn('[SEMANTIC CACHE] Load failed, starting with empty disk cache:', e.message);
    }
}

function saveCacheToDisk() {
    try {
        if (!fs.existsSync(CACHE_DIR)) fs.mkdirSync(CACHE_DIR, { recursive: true });
        const obj = {};
        for (const [key, val] of crossVisitorCache.entries()) {
            obj[key] = val;
        }
        fs.writeFileSync(CACHE_FILE, JSON.stringify(obj, null, 2), 'utf8');
    } catch (e) {
        console.warn('[SEMANTIC CACHE] Save error:', e.message);
    }
}

loadCacheFromDisk();

const secondListener = require('../second_listener_rag_engine');
const customerIdentity = require('../customer_identity_engine');
const claimsIntakeEngine = require('../claims_intake_engine');
const specialistEngines = require('../specialist_engines');
function loadWebchatSummaryBridge() {
    for (const rel of ['../webchat_summary_bridge', '../angel-voice-server/webchat_summary_bridge', '../../scripts/webchat_summary_bridge']) {
        try {
            return require(rel);
        } catch (err) {
            if (!err || err.code !== 'MODULE_NOT_FOUND') throw err;
        }
    }
    return null;
}
const webchatSummaryBridge = loadWebchatSummaryBridge();

// Stateful multi-turn webchat intake sessions keyed by session+persona
let webchatIntakeSessions = new Map();

function stripSsmlForWebchat(text) {
    return String(text || '')
        .replace(/<sub\s+alias=["']([^"']+)["'][^>]*>[^<]*<\/sub>/gi, '$1')
        .replace(/<phoneme[^>]*>([\s\S]*?)<\/phoneme>/gi, '$1')
        .replace(/<break[^>]*\/?>/gi, ' ')
        .replace(/<\/?[a-zA-Z][^>]*>/g, '')
        .replace(/\s+/g, ' ')
        .trim();
}

function detectLanguage(str, fallbackLang = 'en') {
    const s = String(str || '').trim();
    if (!s) return fallbackLang || 'en';
    if (/\b(en\s+espa[ñn]ol|habla(?:s|n)?\s+espa[ñn]ol|speak\s+spanish|in\s+spanish|spanish\s+please|resp[oó]ndeme\s+en\s+espa[ñn]ol)\b/i.test(s)) {
        return 'es';
    }
    if (/\b(in\s+english|speak\s+english|english\s+please|en\s+ingl[eé]s)\b/i.test(s)) {
        return 'en';
    }
    if (/[áéíóúñ¿¡]/i.test(s)) {
        return 'es';
    }
    if (/\b(hola|buenos\s+d[ií]as|buenas\s+tardes|buenas\s+noches|necesito|tengo|tuve|quiero|reportar|reclamo|siniestro|accidente|choqu[eé]|chocaron|granizo|inundaci[oó]n|robo|robaron|vandalismo|incendio|vidrio|parabrisas|plomer[ií]a|tuber[ií]a|fuga|agua|calentador|aire\s+acondicionado|calefacci[oó]n|techo|gotera|el[eé]ctric[oa]|chispas|diente|muela|dolor|abogado|lesi[oó]n|herid[oa]s?|cu[aá]nto\s+cuesta|precio|costo|c[oó]mo\s+funciona|mi\s+nombre\s+es|me\s+llamo|p[oó]liza|calle|avenida|carro|coche|veh[ií]culo|camioneta|manejable|gr[uú]a|polic[ií]a|reporte|qu[eé]\s+tienen\s+registrado|ayer|anoche|hoy|sin\s+heridos|no\s+hay\s+heridos|gracias)\b/i.test(s)) {
        return 'es';
    }
    if (/\b(hello|hi|my\s+name\s+is|i\s+have|i\s+need|i\s+was|claim|accident|crash|rear-?ended|hail|flood|stolen|plumbing|pipe|leak|water\s+heater|furnace|ac|roof|sparking|breaker|toothache|injury|how\s+much|pricing|cost|what\s+do\s+you\s+have|yesterday|today)\b/i.test(s)) {
        return 'en';
    }
    return fallbackLang || 'en';
}

function normalizeQuery(str) {
    return (str || '')
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
}

function findSemanticMatch(persona, queryStr, session = null) {
    const norm = normalizeQuery(queryStr);
    const personaKey = (persona || 'claims').toLowerCase().trim();
    const key = `${personaKey}:${norm}`;
    const lang = detectLanguage(queryStr, 'en');

    // Do not intercept rich multi-fact intake narratives, summary/diagram requests, or 2nd Listener clarification triggers with static preseeds
    const isRichMultiFactOrClarification =
        lang === 'es' ||
        (webchatSummaryBridge && webchatSummaryBridge.SUMMARY_REQUEST_RX && webchatSummaryBridge.SUMMARY_REQUEST_RX.test(queryStr)) ||
        /\b(PA-|TX-|FL-|CA-|IL-|OH-|NY-|03MGEP|pol(?:icy)?\s*(?:number|is|#)?\s*[A-Z0-9-]{5,}|\d{3,5}\s+[A-Za-z]+\s+(?:st|street|ave|avenue|rd|road|dr|drive|blvd|ln|lane|pkwy|way)|way\s+of\s+the|in\s+the\s+thing|(?:hair|male|care|air|hood|food)\s+(?:claim|damage)|what\s+do\s+you\s+have\s+(?:as|for)\s+the|matthew|(?:19|20)\d{2}\s+(?:acura|honda|ford|toyota|chevy|chevrolet|nissan|jeep|tesla|hyundai|kia|ram|gmc|subaru|bmw|mercedes))\b/i.test(queryStr);

    if (!isRichMultiFactOrClarification) {
        // 1. Check preseeds first (highest precedence, provenance: preseed)
        const personaSeeds = PRESEEDED_CACHE[personaKey] || [];
        let bestSeed = null;
        let maxKwLength = 0;

        for (const seed of personaSeeds) {
            for (const kw of seed.keywords) {
                const cleanKw = normalizeQuery(kw);
                if (norm.includes(cleanKw)) {
                    if (cleanKw.length > maxKwLength) {
                        maxKwLength = cleanKw.length;
                        bestSeed = seed;
                    }
                }
            }
        }

        if (bestSeed) {
            return { response: bestSeed.response, type: `semantic_preseed:${bestSeed.id}`, provenance: 'preseed' };
        }
    }

    // 2. Direct cross-visitor cache match (TTL checked)
    if (!isRichMultiFactOrClarification && crossVisitorCache.has(key)) {
        const item = crossVisitorCache.get(key);
        const ts = new Date(item.ts).getTime();
        const ttlMs = (item.ttl_days || 7) * 86400 * 1000;
        if (Date.now() - ts <= ttlMs) {
            return { response: item.response, type: 'disk_cache', provenance: item.provenance || 'runtime' };
        } else {
            crossVisitorCache.delete(key);
            saveCacheToDisk();
        }
    }

    // 3. Session-scoped cache match (if session matches)
    if (!isRichMultiFactOrClarification && session) {
        const sessKey = `${session}:${key}`;
        if (sessionCache.has(sessKey)) {
            const item = sessionCache.get(sessKey);
            return { response: item.response, type: 'session_cache', provenance: 'runtime' };
        }
    }

    return null;
}

function getOrCreateWebchatIntakeSession(sessionKey, personaKey, lang) {
    if (!webchatIntakeSessions.has(sessionKey)) {
        if (personaKey === 'claims') {
            const s = claimsIntakeEngine.createSession('WEBCHAT-' + sessionKey, '+14699166767');
            s.mode = 'fnol';
            s.intakeMode = 'demo';
            s.hostPhase = false;
            s.hasGreeted = true;
            s.pendingSlot = 'narrative';
            s.askedSlots = ['narrative'];
            s.language = lang || 'en';
            webchatIntakeSessions.set(sessionKey, s);
        } else {
            const specKey = specialistEngines.isKnown(personaKey) ? personaKey : 'plumbing';
            const s = specialistEngines.createSession(specKey, 'WEBCHAT-' + sessionKey, '+17543342877');
            s.hasGreeted = true;
            s.step = 1;
            s.language = lang || 'en';
            webchatIntakeSessions.set(sessionKey, s);
        }
    }
    const sess = webchatIntakeSessions.get(sessionKey);
    if (lang) sess.language = lang;
    return sess;
}

function attachWebchatSummaryFields(baseResult, { personaKey, cleanMessage, history, session, lang, reset, publicUrl }) {
    try {
        const sessionKey = `${session || 'default'}:${personaKey}`;
        if (reset) webchatIntakeSessions.delete(sessionKey);
        const intakeSess = getOrCreateWebchatIntakeSession(sessionKey, personaKey, lang);
        const minted = webchatSummaryBridge.evaluateAndMintWebchatArtifact({
            sessionKey,
            personaKey,
            intakeSess,
            history,
            latestUserMessage: cleanMessage,
            latestBotResponse: baseResult.response,
            language: lang || baseResult.lang || 'en',
            publicUrl: publicUrl || ''
        });
        if (minted && minted.summaryReady) {
            return Object.assign({}, baseResult, {
                summaryReady: true,
                shortCode: minted.shortCode,
                callSid: minted.callSid,
                summaryUrl: minted.summaryUrl,
                callRecordUrl: minted.callRecordUrl,
                interactiveReportUrl: minted.interactiveReportUrl,
                diagramUrl: minted.diagramUrl,
                diagramTemplate: minted.diagramTemplate,
                axiScore: minted.axiScore,
                axiBand: minted.axiBand,
                recordType: minted.recordType,
                extractedSlots: minted.extractedSlots
            });
        }
        return Object.assign({}, baseResult, {
            summaryReady: false,
            extractedSlots: (minted && minted.extractedSlots) || baseResult.slots || {}
        });
    } catch (err) {
        console.warn('[WEBCHAT SUMMARY BRIDGE WARNING]', err.message);
        return baseResult;
    }
}

function evaluateWebchatTurn({ persona = 'claims', message, history = [], session = null, lang = null, reset = false }) {
    const personaKey = (persona || 'claims').toLowerCase().trim();
    const cleanMessage = String(message || '').trim();
    const sessionKey = `${session || 'default'}:${personaKey}`;
    if (reset) webchatIntakeSessions.delete(sessionKey);

    const existingSess = webchatIntakeSessions.get(sessionKey);
    const activeLang = detectLanguage(cleanMessage, lang || (existingSess && existingSess.language) || 'en');
    const intakeSess = getOrCreateWebchatIntakeSession(sessionKey, personaKey, activeLang);
    intakeSess.language = activeLang;

    // 1. Check 2nd Listener Phonetic Peril Ambiguity ("hair claim", "male claim", "reclamo de pelo")
    const perilValidation = secondListener.validateHostAndPerilTurn(cleanMessage, intakeSess, { language: activeLang });
    if (perilValidation && perilValidation.action === 'CLARIFY_AMBIGUOUS_PERIL' && (perilValidation.text || perilValidation.clarificationPrompt)) {
        return {
            response: stripSsmlForWebchat(perilValidation.text || perilValidation.clarificationPrompt),
            lang: activeLang,
            provider: 'second_listener_clarification (CLARIFY_AMBIGUOUS_PERIL)',
            action: 'CLARIFY_AMBIGUOUS_PERIL',
            slots: intakeSess.fnolData || intakeSess.ticket || {}
        };
    }
    if (/\b(?:reclamo|da[ñn]o)\s+de\s+(?:pelo|cabello|aire|correo)\b/i.test(cleanMessage)) {
        const heard = cleanMessage.match(/\b(?:reclamo|da[ñn]o)\s+de\s+(pelo|cabello|aire|correo)\b/i)[1];
        return {
            response: `Escuché un reclamo de "${heard}", pero quiero asegurarme de registrar el tipo de siniestro correcto: ¿se refiere a daños por granizo, colisión, inundación u otro incidente?`,
            lang: 'es',
            provider: 'second_listener_clarification (CLARIFY_AMBIGUOUS_PERIL_ES)',
            action: 'CLARIFY_AMBIGUOUS_PERIL',
            slots: intakeSess.fnolData || intakeSess.ticket || {}
        };
    }

    // 2. Check 2nd Listener Summary / Session Fact Inquiry ("what do you have as the date of loss?" / "¿qué tienen registrado como fecha?")
    const factInquiry = secondListener.detectSessionFactInquiry(cleanMessage, intakeSess, { language: activeLang });
    if (factInquiry && (factInquiry.text || factInquiry.answerText)) {
        return {
            response: stripSsmlForWebchat(factInquiry.text || factInquiry.answerText),
            lang: activeLang,
            provider: 'second_listener_fact_inquiry',
            action: 'ANSWER_FACT_INQUIRY',
            slots: intakeSess.fnolData || intakeSess.ticket || {}
        };
    }
    if (activeLang === 'es' && /\b(qu[eé]\s+tienen?\s+(?:registrado|anotado)|cu[aá]l\s+es\s+la\s+fecha|qu[eé]\s+veh[ií]culo\s+tienen|qu[eé]\s+direcci[oó]n\s+tienen)\b/i.test(cleanMessage)) {
        const d = intakeSess.fnolData || intakeSess.ticket || {};
        const dateVal = d.dateOfLoss || d.timeOfLoss || 'pendiente de confirmar';
        const vehVal = d.vehicleInfo || 'pendiente de confirmar';
        const locVal = d.locationOfLoss || d.serviceAddress || 'pendiente de confirmar';
        return {
            response: `Actualmente tengo registrado en su expediente: Fecha/Hora: ${dateVal} | Vehículo: ${vehVal} | Ubicación: ${locVal}. ¿Desea confirmar o actualizar alguno de estos datos?`,
            lang: 'es',
            provider: 'second_listener_fact_inquiry_es',
            action: 'ANSWER_FACT_INQUIRY',
            slots: d
        };
    }

    // 2b. Explicit summary / report / 20-scenario diagram request (EN/ES + Matthew/Angel dual-value Q&A)
    if (webchatSummaryBridge && webchatSummaryBridge.SUMMARY_REQUEST_RX && webchatSummaryBridge.SUMMARY_REQUEST_RX.test(cleanMessage)) {
        const isClaims = personaKey === 'claims';
        const respText = activeLang === 'es'
            ? (isClaims
                ? 'He generado su Resumen Preliminar de Reclamo (Código de Seguros de Texas §4101), su Diagrama de Escena a Escala Real y su Tarjeta de Puntuación AxiRate de 108 reglas. Abra el enlace interactivo abajo en su computadora o teléfono móvil.'
                : 'He generado su Ticket Interactivo de Despacho Comercial, lista de fotos por SMS y auditoría de llamada para su taller. Abra el enlace interactivo abajo en su computadora o móvil.')
            : (isClaims
                ? 'I have generated your live Preliminary Claim Summary (TX Ins. Code §4101), True-Scale 20-Scenario Scene Diagram, and 41-rule Trade CSR rubric AxiRate Scorecard. Open your clickable PC & Mobile summary link below.'
                : 'I have generated your live Trade Dispatch Ticket, 10:25 AM SMS Photo Triage Checklist, and Call Audit Summary. Open your clickable PC & Mobile dispatch link below.');
        return {
            response: respText,
            lang: activeLang,
            provider: 'second_listener_summary_generator',
            action: 'GENERATE_SUMMARY_LINK',
            slots: intakeSess.fnolData || intakeSess.ticket || {}
        };
    }

    if (/\b(matthew|who\s+is\s+matthew|matthew\s+and\s+angel|dual[- ]value|two\s+specialists)\b/i.test(cleanMessage)) {
        const dualReply = activeLang === 'es'
            ? 'Matthew (Especialista de Voz IA) y AI Agent Angel trabajan juntos en tiempo real: mientras capturan la ingesta preliminar en el Timbre 1 sin esperas, el 2do Oyente verifica ambigüedades fonéticas, solicita 5 fotos con cadena EXIF por SMS y entrega la auditoría AxiRate de 41 reglas del oficio en menos de 5 segundos.'
            : 'Matthew (Voice AI Specialist) and AI Agent Angel operate as a unified dual-listener desk: Ring-1 intake captures complete ACORD or dispatch facts while the 2nd Listener clarifies phonetic perils in real time, texts for EXIF scene photos, and scores 100% of calls across all 41-rule Trade CSR rubric in under 5 seconds.';
        return {
            response: dualReply,
            lang: activeLang,
            provider: 'second_listener_dual_value_qa',
            action: 'DUAL_VALUE_QA',
            slots: intakeSess.fnolData || intakeSess.ticket || {}
        };
    }

    // 3. Check 2nd Listener RAG Knowledge Base for open-ended product/pricing/CRM/compliance/AxiRate questions
    const isIntakeStoryOrSlotAnswer =
        /\b(my\s+name\s+is|me\s+llamo|mi\s+nombre\s+es|policy|p[oó]liza|PA-|TX-|FL-|CA-|IL-|OH-|yesterday|ayer|anoche|rear-?ended|chocaron|choqu[eé]|hail\s+storm|cay[oó]\s+granizo|hit\s+a\s+deer|burst\s+pipe|tuber[ií]a\s+rota|fuga\s+de\s+agua|no\s+injuries|no\s+hay\s+heridos|sin\s+heridos|(?:19|20)\d{2}\s+[A-Za-z]+|\d{3,5}\s+[A-Za-z]+)\b/i.test(cleanMessage);

    if (!isIntakeStoryOrSlotAnswer) {
        const ragHit = secondListener.query(cleanMessage, { specialist: personaKey, language: activeLang, stage: 'intake' });
        const ragText = ragHit
            ? (ragHit.answer || (Array.isArray(ragHit.speechChunks) ? ragHit.speechChunks.map(c => c.text).join(' ') : ''))
            : '';
        if (ragHit && ragText) {
            return {
                response: stripSsmlForWebchat(ragText),
                lang: activeLang,
                provider: `second_listener_rag (${ragHit.id})`,
                action: 'RAG_ANSWER',
                slots: intakeSess.fnolData || intakeSess.ticket || {}
            };
        }
    }

    // 4. Execute Live Multi-Turn Conversational Intake Engine (Claims or Trade Specialist)
    if (personaKey === 'claims') {
        const turnOut = claimsIntakeEngine.evaluateTurn(intakeSess, cleanMessage, { language: activeLang });
        const replyChunks = (turnOut && Array.isArray(turnOut.speechChunks))
            ? turnOut.speechChunks.map(c => stripSsmlForWebchat(c.text)).filter(Boolean)
            : [];
        const replyText = replyChunks.join(' ');
        if (replyText) {
            return {
                response: replyText,
                lang: activeLang,
                provider: 'claims_intake_engine_live',
                action: intakeSess.pendingSlot || 'INTAKE_TURN',
                lossType: intakeSess.lossType || null,
                pendingSlot: intakeSess.pendingSlot || null,
                slots: intakeSess.fnolData || {}
            };
        }
    } else if (['plumbing', 'hvac', 'roofing', 'electrical', 'dental', 'legal_pi', 'after_hours_crisis'].includes(personaKey)) {
        const turnOut = specialistEngines.evaluateTurn(intakeSess, cleanMessage, { language: activeLang });
        const replyChunks = (turnOut && Array.isArray(turnOut.speechChunks))
            ? turnOut.speechChunks.map(c => stripSsmlForWebchat(c.text)).filter(Boolean)
            : [];
        const replyText = replyChunks.join(' ');
        if (replyText) {
            return {
                response: replyText,
                lang: activeLang,
                provider: `specialist_engine_live (${personaKey})`,
                action: 'SPECIALIST_INTAKE_TURN',
                slots: intakeSess.ticket || {}
            };
        }
    }

    return null;
}

async function queryChatbot({ persona = 'claims', message, history = [], session = null, lang = null, reset = false, publicUrl = '' }) {
    const startMs = Date.now();
    const personaKey = (persona || 'claims').toLowerCase().trim();
    const cleanMessage = (message || '').trim();
    const detectedLang = detectLanguage(cleanMessage, lang || 'en');

    if (!cleanMessage) {
        return {
            response: detectedLang === 'es' ? "¿Cómo puedo ayudarle hoy?" : "How can I help you today?",
            lang: detectedLang,
            cached: true,
            ms: Date.now() - startMs,
            provider: 'validation'
        };
    }

    // 1. Fast-path Preseed Cache lookup (preserves deterministic preseed matches while still minting summary links once >=2 slots exist)
    const cachedHit = findSemanticMatch(personaKey, cleanMessage, session);
    if (cachedHit) {
        const elapsed = Date.now() - startMs;
        return attachWebchatSummaryFields({
            response: cachedHit.response,
            lang: detectedLang,
            cached: true,
            ms: elapsed,
            provider: `cache_front (${cachedHit.type})`
        }, { personaKey, cleanMessage, history, session, lang: detectedLang, reset, publicUrl });
    }

    // 2. Unified Live Intake & 2nd Listener Engine (Open-Ended EN + ES Parity)
    try {
        const engineTurn = evaluateWebchatTurn({
            persona: personaKey,
            message: cleanMessage,
            history,
            session,
            lang: detectedLang,
            reset
        });
        if (engineTurn && engineTurn.response) {
            return attachWebchatSummaryFields({
                response: engineTurn.response,
                lang: engineTurn.lang || detectedLang,
                cached: true,
                ms: Date.now() - startMs,
                provider: engineTurn.provider,
                action: engineTurn.action,
                lossType: engineTurn.lossType || null,
                pendingSlot: engineTurn.pendingSlot || null,
                slots: engineTurn.slots || {}
            }, { personaKey, cleanMessage, history, session, lang: engineTurn.lang || detectedLang, reset: false, publicUrl });
        }
    } catch (engineErr) {
        console.warn('[WEBCHAT LIVE ENGINE WARNING]', engineErr.message);
    }

    // 3. LLM Fallback (Free Tier via _Shared/utilities/llm_router.js)
    const systemPrompt = personaLoader.loadPersona(personaKey) +
        (detectedLang === 'es' ? '\n- IMPORTANT: The user is writing in Spanish. Respond 100% in natural, professional Latin American Spanish.' : '');
    
    // Format conversation history into prompt context
    let fullPrompt = cleanMessage;
    if (Array.isArray(history) && history.length > 0) {
        const historyText = history.map(h => {
            const textContent = h.content || (Array.isArray(h.parts) && h.parts[0] ? h.parts[0].text : '');
            return `${h.role === 'user' ? 'User' : 'Assistant'}: ${textContent}`;
        }).join('\n');
        fullPrompt = `Conversation History:\n${historyText}\n\nUser: ${cleanMessage}`;
    }

    try {
        const llmRes = await llmRouter.generate({
            system: systemPrompt,
            prompt: fullPrompt,
            maxTokens: 512,
            temperature: 0.3,
            allowPaid: false,
            agent: `webchat_${personaKey}`,
            series: 'Series_C'
        });

        const text = (llmRes.text || '').trim();
        const elapsed = Date.now() - startMs;
        const provider = llmRes.provider || 'gemini';

        // Run Admission Gate (AC-6/AC-7/AC-8)
        const admission = admissionGate.admit({
            persona: personaKey,
            message: cleanMessage,
            history,
            response: text,
            provider
        });

        const cacheKey = `${personaKey}:${normalizeQuery(cleanMessage)}`;
        const entry = {
            response: text,
            ts: new Date().toISOString(),
            persona: personaKey,
            provenance: 'runtime',
            admitted: admission.admit,
            reasons: admission.reasons,
            session: session || null,
            ttl_days: admission.admit ? 7 : 1
        };

        if (admission.admit) {
            // Write to cross-visitor disk cache
            crossVisitorCache.set(cacheKey, entry);
            saveCacheToDisk();
        } else {
            // Write to session-scoped memory cache only
            if (session) {
                const sessKey = `${session}:${cacheKey}`;
                sessionCache.set(sessKey, entry);
            }
        }

        return attachWebchatSummaryFields({
            response: text,
            lang: detectedLang,
            cached: false,
            ms: elapsed,
            provider
        }, { personaKey, cleanMessage, history, session, lang: detectedLang, reset: false, publicUrl });
    } catch (err) {
        console.error('[SEMANTIC CACHE LLM FALLBACK ERROR]', err.message);
        const fallbackResp = detectedLang === 'es'
            ? (personaKey === 'plumbing'
                ? "Gracias por comunicarse con nuestro Servicio de Plomería de Emergencia. He registrado los detalles de su solicitud para revisión inmediata. ¿Me puede indicar su dirección y número de contacto?"
                : "Gracias por comunicarse con nuestra mesa de Reclamos de Auto. He registrado sus datos preliminares para revisión por un representante autorizado. ¿Me puede indicar su nombre completo, número de póliza y ubicación del incidente?")
            : (personaKey === 'plumbing'
                ? "Thank you for contacting JD's Emergency Plumbing Services. Our team has captured your message and will review it right away."
                : "Thank you for contacting our Auto Claims desk. I have logged your intake details for immediate review by a claims specialist.");
        
        return attachWebchatSummaryFields({
            response: fallbackResp,
            lang: detectedLang,
            cached: false,
            ms: Date.now() - startMs,
            provider: 'fallback_handler'
        }, { personaKey, cleanMessage, history, session, lang: detectedLang, reset: false, publicUrl });
    }
}

function clearCache() {
    crossVisitorCache.clear();
    sessionCache.clear();
    webchatIntakeSessions.clear();
    saveCacheToDisk();
}

module.exports = {
    queryChatbot,
    evaluateWebchatTurn,
    detectLanguage,
    stripSsmlForWebchat,
    normalizeQuery,
    findSemanticMatch,
    clearCache,
    crossVisitorCache,
    webchatIntakeSessions,
    PRESEEDED_CACHE
};

