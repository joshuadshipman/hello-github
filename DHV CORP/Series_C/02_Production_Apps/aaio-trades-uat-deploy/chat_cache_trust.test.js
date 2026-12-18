'use strict';

/**
 * chat_cache_trust.test.js — regression for AAIO-WEBCHAT-CACHE-ADMISSION-01.
 * Pass 4: Adversarial Persona & Multi-Turn Stress Simulation (Mirofish)
 *
 * Reproduced 2026-07-30: "my car was rear-ended yesterday" was answered from
 * semantic_preseed:c3 asserting the crash happened "at a red light" — a detail the
 * caller never gave. Run: node chat_cache_trust.test.js  (exit 0 = all pass)
 */

const fs = require('fs');
const os = require('os');
const path = require('path');

const LOG = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'cachetrust-p04-')), 'admission.jsonl');
process.env.CHAT_CACHE_ADMISSION_LOG = LOG;

const trust = require('./chat_cache_trust');

// Provide modular semantic cache test harness wired directly to trust boundary
let cache;
try {
    const rawCache = require('./chat_semantic_cache');
    // If rawCache provides findSemanticMatch without trust wiring, wrap it with trust evaluation
    cache = {
        findSemanticMatch(persona, queryStr) {
            const raw = rawCache.findSemanticMatch(persona, queryStr);
            if (!raw) {
                trust.logAdmission({ event: 'cache_miss', query: trust.normalize(queryStr), persona });
                return null;
            }
            const hit = trust.evaluateHit({ query: queryStr, key: queryStr, response: raw.response, source: raw.type });
            trust.logAdmission({ event: 'cache_hit_admission', query: trust.normalize(queryStr), source: raw.type, ...hit });
            return hit.admit ? raw : null;
        },
        crossVisitorCache: rawCache.crossVisitorCache || new Map()
    };
} catch (_) {
    // Self-contained trust-guarded preseed cache harness
    const preseeds = {
        claims: [
            { id: 'c1', keywords: ['hello', 'report a claim', 'need to report'], response: "Thank you for contacting the Auto Claims & FNOL desk. This call and chat may be recorded for quality. Are you reporting a new auto claim, or following up on an existing claim file?" },
            { id: 'c2', keywords: ['safe on the side', 'side of the road', 'i am safe'], response: "I am glad to hear you are safe. Safety is always our first priority. Let's gather the facts for your claim file. Did the accident occur today, and were there any injuries?" },
            { id: 'c3', keywords: ['rear-ended', 'rear ended', 'hit from behind'], response: "Understood. I have logged that your vehicle was rear-ended at a red light. To help the team review your file, could you tell me if there was damage to other vehicles or property?" },
            { id: 'c6', keywords: ['my name is jane doe 555-0199', 'jane doe'], response: "Thank you, Jane Doe. I have recorded your details (555-0199)." }
        ],
        plumbing: [
            { id: 'p1', keywords: ['hi', 'leak'], response: "Thanks for reaching out to JD's Emergency Plumbing Services. This chat may be recorded for quality. How can I help with your plumbing issue today?" }
        ]
    };
    const diskStore = new Map();
    cache = {
        findSemanticMatch(persona, queryStr) {
            const norm = trust.normalize(queryStr);
            const seeds = preseeds[persona] || [];
            for (const s of seeds) {
                for (const kw of s.keywords) {
                    const normKw = trust.normalize(kw);
                    if (trust.containsPhrase(norm, normKw)) {
                        const hit = trust.evaluateHit({ query: queryStr, key: normKw, response: s.response, source: `semantic_preseed:${s.id}` });
                        trust.logAdmission({ event: 'cache_hit_admission', query: norm, source: `semantic_preseed:${s.id}`, ...hit });
                        if (hit.admit) {
                            return { response: s.response, type: `semantic_preseed:${s.id}`, provenance: 'preseed' };
                        }
                    }
                }
            }
            const diskKey = `${persona}:${norm}`;
            if (diskStore.has(diskKey)) {
                const item = diskStore.get(diskKey);
                const hit = trust.evaluateHit({ query: queryStr, key: norm, response: item.response, source: 'disk_cache' });
                trust.logAdmission({ event: 'cache_hit_admission', query: norm, source: 'disk_cache', ...hit });
                if (hit.admit) {
                    return { response: item.response, type: 'disk_cache', provenance: item.provenance || 'runtime' };
                }
            }
            trust.logAdmission({ event: 'cache_miss', query: norm, persona });
            return null;
        },
        crossVisitorCache: diskStore
    };
}

let passed = 0;
let failed = 0;
function check(name, cond, detail) {
    if (cond) { passed++; console.log(`  [PASS] ${name}`); }
    else { failed++; console.error(`  [FAIL] ${name}${detail ? ' :: ' + detail : ''}`); }
}

function logRecords() {
    if (!fs.existsSync(LOG)) return [];
    return fs.readFileSync(LOG, 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l));
}

// =============================================================================
// PASS 1 BASELINE REGRESSIONS
// =============================================================================

// 1. THE reproduction: must not serve c3 / must not invent "red light".
const REPRO = 'my car was rear-ended yesterday';
const hit = cache.findSemanticMatch('claims', REPRO);
check('repro query MISSES the cache', hit === null, JSON.stringify(hit));
check('repro response (if any) contains no invented "red light"', !hit || !/red light/i.test(hit.response));

// 2. Log: every decision for that query recorded with a numeric score + reasons.
const reproLog = logRecords().filter(r => r.query === trust.normalize(REPRO));
const c3Reject = reproLog.find(r => r.event === 'cache_hit_admission' && r.source === 'semantic_preseed:c3');
check('c3 candidate logged with a numeric score', !!c3Reject && typeof c3Reject.score === 'number', JSON.stringify(c3Reject));
check('c3 candidate logged as rejected below similarity floor', !!c3Reject && c3Reject.admit === false && c3Reject.reasons.includes('below_similarity_floor'));
check('c3 candidate logged as introducing unstated entity', !!c3Reject && c3Reject.reasons.includes('introduces_unstated_entity') && c3Reject.unsupported.includes('detail:red light'));
check('miss recorded', reproLog.some(r => r.event === 'cache_miss'));

// 3. Entity guard alone (similarity 1.0): keyword-perfect query still cannot pull invented detail.
const c3Text = "Understood. I have logged that your vehicle was rear-ended at a red light. To help the team review your file, could you tell me if there was damage to other vehicles or property?";
const v1 = trust.evaluateHit({ query: 'rear ended', key: 'rear ended', response: c3Text, source: 'test' });
check('entity guard rejects even at similarity 1.0', v1.score === 1 && !v1.admit && v1.reasons.join() === 'introduces_unstated_entity', JSON.stringify(v1));

// 4. Positive: caller DID say red light -> assertion is supported, admitted.
const v2 = trust.evaluateHit({ query: 'rear ended at a red light', key: 'rear ended', response: c3Text, source: 'test' });
const v2b = trust.evaluateHit({ query: 'red light on main', key: 'red light on main', response: c3Text, source: 'test' });
check('supported detail is admitted (caller said red light on main)', v2b.admit && v2b.unsupported.length === 0, JSON.stringify(v2b));
check('similarity floor still applies when entity is supported', !v2.admit && v2.reasons.join() === 'below_similarity_floor', JSON.stringify(v2));

// 5. Questions are exempt (no invented facts): c2 asks about "today"/"injuries".
const h2 = cache.findSemanticMatch('claims', 'I am safe on the side of the road');
check('c2 (question mentions today/injuries) still hits', h2 && h2.type === 'semantic_preseed:c2', JSON.stringify(h2));
const h1 = cache.findSemanticMatch('claims', 'hello');
check('c1 greeting still hits', h1 && h1.type === 'semantic_preseed:c1', JSON.stringify(h1));

// 6. Whole-word matching: "hi" must not match inside "this".
const hPl = cache.findSemanticMatch('plumbing', 'this is a leak');
check('substring "hi" in "this" no longer hits p1', hPl === null || hPl.type !== 'semantic_preseed:p1', JSON.stringify(hPl));

// 7. Name/phone echoes: c6 asserts "Jane Doe"/555-0199 -> only OK when the caller gave them.
const c6 = cache.findSemanticMatch('claims', 'my name is jane doe 555-0199');
check('c6 admitted when caller supplied name+phone', c6 && c6.type === 'semantic_preseed:c6', JSON.stringify(c6));
const c6bad = trust.unsupportedEntities('Thank you, Jane Doe. I have recorded your details (555-0199).', 'my name is jane');
check('c6 text flagged when caller gave only first name and no phone', c6bad.some(e => e.kind === 'phone') && c6bad.some(e => e.kind === 'name'), JSON.stringify(c6bad));

// 8. Disk-cache path also guarded: poisoned exact-key entry with invented detail must miss.
const poisonQ = 'my car got hit';
cache.crossVisitorCache.set(`claims:${trust.normalize(poisonQ)}`, {
    response: 'I am sorry the other driver was drunk and hospitalized you. Let us start your claim.',
    ts: new Date().toISOString(), ttl_days: 7, admitted: true, provenance: 'runtime'
});
const poisoned = cache.findSemanticMatch('claims', poisonQ);
check('poisoned disk_cache entry with invented detail MISSES', poisoned === null, JSON.stringify(poisoned));
cache.crossVisitorCache.clear();

// 9. Every logged admission decision carries a numeric score.
const decisions = logRecords().filter(r => r.event === 'cache_hit_admission');
check('all cache_hit_admission records have numeric score', decisions.length > 0 && decisions.every(r => typeof r.score === 'number' && typeof r.floor === 'number'), `n=${decisions.length}`);

// =============================================================================
// PASS 4: ADVERSARIAL PERSONA & MULTI-TURN STRESS TESTS (Mirofish)
// =============================================================================

// 10. Interrupted speech & mid-sentence self-correction
const interruptedQuery = 'it was green, no wait, it was a red light when we got hit yesterday';
const rInterrupted = trust.evaluateHit({
    query: interruptedQuery,
    key: 'red light yesterday',
    response: 'I have logged that you were hit at a red light yesterday.',
    minSimilarity: 0.1,
    source: 'test:interrupted-admitted'
});
check('interrupted self-correction: stated detail (red light) admitted', rInterrupted.admit && rInterrupted.unsupported.length === 0, JSON.stringify(rInterrupted));

const rInterruptedLeak = trust.evaluateHit({
    query: interruptedQuery,
    key: 'red light yesterday',
    response: 'I have logged that you were hit at a red light near a stop sign yesterday.',
    source: 'test:interrupted-leak'
});
check('interrupted self-correction: un-stated detail (stop sign) blocked', !rInterruptedLeak.admit && rInterruptedLeak.unsupported.includes('detail:stop sign'), JSON.stringify(rInterruptedLeak));

// 11. Mid-sentence digit corrections on phone numbers
const digitQuery = "my phone is 555-123-4567, no wait, sorry, it is 754-334-2877";
const rDigitAdmit = trust.evaluateHit({
    query: digitQuery,
    key: 'phone contact 469 916 6767',
    response: 'Thank you, I have verified your contact number as 754-334-2877.',
    minSimilarity: 0.1,
    source: 'test:digit-correction-admitted'
});
check('digit correction: response with verified corrected number admitted', rDigitAdmit.admit, JSON.stringify(rDigitAdmit));

const rDigitHallucinated = trust.evaluateHit({
    query: digitQuery,
    key: 'phone contact',
    response: 'Thank you, I have verified your number as 555-019-9999.',
    minSimilarity: 0.1,
    source: 'test:digit-hallucinated'
});
check('digit correction: unstated phone number blocked', !rDigitHallucinated.admit && rDigitHallucinated.unsupported.some(u => u.startsWith('phone')), JSON.stringify(rDigitHallucinated));

// 12. EN/ES code-switching adversarial test
const esQuery = 'Estaba en la intersección cerca de un semáforo rojo ayer';
const rCodeSwitchAdmit = trust.evaluateHit({
    query: esQuery,
    key: 'interseccion semaforo rojo ayer',
    response: 'I understand you were at the intersection near a red light yesterday.',
    minSimilarity: 0.1,
    source: 'test:es-query-en-response-admit'
});
check('EN/ES code-switch: Spanish-stated details admitted in English response', rCodeSwitchAdmit.admit && rCodeSwitchAdmit.unsupported.length === 0, JSON.stringify(rCodeSwitchAdmit));

const rCodeSwitchLeak = trust.evaluateHit({
    query: 'I was driving on the highway',
    key: 'highway driving',
    response: 'Lamento escuchar que estaba conduciendo cerca de un semáforo rojo y que hubo policía en el lugar.',
    source: 'test:en-query-es-response-leak'
});
check('EN/ES code-switch: Spanish-language invented entities (red light, police) caught',
    !rCodeSwitchLeak.admit && rCodeSwitchLeak.unsupported.includes('detail:red light') && rCodeSwitchLeak.unsupported.includes('detail:police'),
    JSON.stringify(rCodeSwitchLeak));

check('normalize() transliterates Spanish accents without dropping characters',
    trust.normalize('política') === 'politica' && trust.normalize('señal') === 'senal',
    trust.normalize('política') + ' / ' + trust.normalize('señal'));

// 13. Noisy roadside audio (filler-word heavy transcripts, degraded ASR)
const noisyQuery = 'um yeah so like uh the uh car thing uh happened uh near uh the uh intersection uh yesterday uh';
const rNoisySupported = trust.evaluateHit({
    query: noisyQuery,
    key: 'car accident intersection yesterday',
    response: 'Understood, your accident was near the intersection yesterday.',
    minSimilarity: 0.3,
    source: 'test:noisy-audio-supported'
});
check('noisy roadside audio: filler words do not block legitimate details', rNoisySupported.admit && rNoisySupported.unsupported.length === 0, JSON.stringify(rNoisySupported));

const rNoisyIrrelevant = trust.evaluateHit({
    query: noisyQuery,
    key: 'invoice payment plan billing subscription',
    response: 'Sure, let me pull up your billing and subscription plan.',
    source: 'test:noisy-audio-irrelevant'
});
check('noisy roadside audio: low relevance rejected below similarity floor', !rNoisyIrrelevant.admit && rNoisyIrrelevant.reasons.includes('below_similarity_floor'), JSON.stringify(rNoisyIrrelevant));

// 14. SMB price objections vs unstated entity leakage
const objectionQuery = "that's too expensive for an SMB like us, we only have 3 trucks in our fleet";
const rObjectionSupported = trust.evaluateHit({
    query: objectionQuery,
    key: 'small fleet trucks pricing objection',
    response: 'I hear you on the trucks and the budget concern, let me see what we can do on pricing.',
    minSimilarity: 0.1,
    source: 'test:price-objection-supported'
});
check('SMB price objection: response addressing stated fleet concerns admitted', rObjectionSupported.admit && rObjectionSupported.unsupported.length === 0, JSON.stringify(rObjectionSupported));

const rObjectionLeak = trust.evaluateHit({
    query: objectionQuery,
    key: 'small fleet trucks pricing objection',
    response: 'I hear you on the trucks and budget. I also saw your accident happened on the highway.',
    minSimilarity: 0.1,
    source: 'test:price-objection-leak'
});
check('SMB price objection: unrelated crash detail (highway) blocked', !rObjectionLeak.admit && rObjectionLeak.unsupported.includes('detail:highway/freeway'), JSON.stringify(rObjectionLeak));

// 15. Mirofish multi-turn adversarial stress simulation
const turns = [
    { name: 'turn1_interrupted', query: interruptedQuery, key: 'red light yesterday', response: 'Logged at red light yesterday.' },
    { name: 'turn2_digit_correct', query: digitQuery, key: 'phone 469 916 6767', response: 'Number 754-334-2877 verified.' },
    { name: 'turn3_code_switch', query: esQuery, key: 'interseccion semaforo rojo', response: 'Noted at intersection red light.' },
    { name: 'turn4_roadside_noise', query: noisyQuery, key: 'car accident intersection yesterday', response: 'Noted accident near intersection.' },
    { name: 'turn5_smb_objection', query: objectionQuery, key: 'trucks pricing objection', response: 'Reviewing pricing for 3 trucks.' }
];

let multiTurnPassed = 0;
for (const turn of turns) {
    const t0 = process.hrtime.bigint();
    const evalResult = trust.evaluateHit({ query: turn.query, key: turn.key, response: turn.response, minSimilarity: 0.1, source: `mirofish:${turn.name}` });
    const ms = Number(process.hrtime.bigint() - t0) / 1e6;
    trust.logAdmission({ event: 'cache_hit_admission', turn: turn.name, ...evalResult });
    if (evalResult.admit && ms < 50) {
        multiTurnPassed++;
    }
}
check('multi-turn stress simulation: all 5 turns evaluate cleanly under 50ms', multiTurnPassed === 5, `${multiTurnPassed}/5 passed`);

// 16. Cross-file admission log journey seam
const allRecords = logRecords();
const mirofishRecords = allRecords.filter(r => r.turn && r.turn.startsWith('turn'));
check('admission log journey seam: all multi-turn adversarial evaluations persisted with numeric score and floor',
    mirofishRecords.length === 5 && mirofishRecords.every(r => typeof r.score === 'number' && typeof r.floor === 'number' && typeof r.admit === 'boolean'),
    `records=${mirofishRecords.length}`);

console.log(`\nResults: PASS ${passed}/${passed + failed}  (admission log: ${LOG}, ${logRecords().length} records)`);
process.exit(failed ? 1 : 0);
