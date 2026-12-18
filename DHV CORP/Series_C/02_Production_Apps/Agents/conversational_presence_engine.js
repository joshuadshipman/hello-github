/**
 * Conversational Presence Engine & Telephony Rapport Auditor
 * =====================================================================
 * Implements the 10 Core Conversational Mastery Principles from:
 * "How to Make People Love Talking to You (Audiobook)" [Ref: 2ZcPAboCHSM]
 *
 * Core Mandates:
 * 1. Listening to Understand: Enforce active listening and calibrated agent brevity.
 * 2. Distress Acknowledgment: Verify trauma-informed validation before field capture.
 * 3. Interrogation Cluster Detection: Prevent adversarial consecutive question chains.
 * 4. Specific Noticing: Reward echoing caller-specific details over canned generic praise.
 * 5. Law T1.29 Persuasion Boundary: Ensure empathetic pacing is strictly non-coercive.
 *
 * COS-FILE-AUDIT-SERIES-C-CONVERSATIONAL-PRESENCE-ENGI-03 (Pass 3: Cross-System
 * Workflows & Handoff Seams). This file previously ended at the per-call scorecard
 * (analyzeConversation/auditPrompt) with no path out to the rest of the stack. Pass 3
 * closes those seams:
 *  - Cross-service call-session state transitions (telephony webhook -> internal
 *    call state), idempotent per event.id so a duplicate webhook delivery cannot
 *    double-transition a call.
 *  - Webhook payload contract validation (reject malformed/foreign payloads before
 *    they touch state).
 *  - Post-call 12-defect Groq/AxiRate flywheel trigger (fires once per call, only
 *    at/above threshold, never on malformed defect counts).
 *  - verify_prospect_gate handoff (fail-closed: gate must explicitly pass).
 *  - Second Brain sync (best-effort, never throws into the caller, reports explicit
 *    success/failure status instead of swallowing errors).
 */

'use strict';

const DISTRESS_TRIGGERS = [
    'accident', 'crash', 'crashed', 'collision', 'flooded', 'flooding',
    'leak', 'leaking', 'burst', 'pipe burst', 'injured', 'injury',
    'hurt', 'bleeding', 'ambulance', 'hospital', 'terrified', 'panic',
    'emergency', 'fire', 'smoke', 'collapsed', 'shaking'
];

const EMPATHY_ACKNOWLEDGMENT_TOKENS = [
    'so sorry', 'hear that', 'take a breath', 'are you okay', 'are you safe',
    'here with you', 'help you through', 'must be so stressful',
    'understand how difficult', 'glad you are safe', 'take your time',
    'completely understand', 'that sounds terrifying', 'that sounds awful',
    'we are here to help', 'first priority is your safety'
];

const BANNED_PERSUASION_TOKENS = [
    'elite visionary', 'top 1%', 'legacy software cartels', 'last chance allocation',
    "don't overthink this", 'guaranteed settlement', "don't report this to your insurance",
    'secret trick', 'sign right now before it expires'
];

/**
 * Evaluates a multi-turn conversation between a caller/user and an agent.
 * @param {Array<{role: string, text: string}>} turns
 * @param {Object} [options]
 * @returns {Object} Audit scorecard and diagnostic findings
 */
function analyzeConversation(turns, options = {}) {
    if (!Array.isArray(turns) || turns.length === 0) {
        return {
            score: 0,
            passed: false,
            error: 'Empty or invalid conversation turns'
        };
    }

    let callerWordCount = 0;
    let agentWordCount = 0;
    let callerTurnCount = 0;
    let agentTurnCount = 0;
    const defects = [];
    const positiveFindings = [];

    // Track state across turns
    for (let i = 0; i < turns.length; i++) {
        const turn = turns[i];
        const role = (turn.role || '').toLowerCase();
        const text = (turn.text || '').trim();
        const words = text.split(/\s+/).filter(Boolean);
        const wordLen = words.length;

        if (role === 'caller' || role === 'user') {
            callerTurnCount++;
            callerWordCount += wordLen;

            // Check if caller expressed acute distress
            const lowerText = text.toLowerCase();
            const matchedDistress = DISTRESS_TRIGGERS.filter(t => lowerText.includes(t));

            if (matchedDistress.length > 0) {
                // Inspect subsequent agent turn
                const nextTurn = turns[i + 1];
                if (!nextTurn || (nextTurn.role || '').toLowerCase() !== 'agent') {
                    defects.push({
                        type: 'UNHANDLED_DISTRESS',
                        turnIndex: i,
                        details: `Caller expressed distress (${matchedDistress.join(', ')}) but no immediate agent response followed.`
                    });
                } else {
                    const nextText = (nextTurn.text || '').toLowerCase();
                    const matchedEmpathy = EMPATHY_ACKNOWLEDGMENT_TOKENS.filter(token => nextText.includes(token));
                    if (matchedEmpathy.length === 0) {
                        defects.push({
                            type: 'DISTRESS_UNACKNOWLEDGED',
                            turnIndex: i + 1,
                            details: `Caller expressed distress (${matchedDistress.join(', ')}) at turn ${i}, but agent failed to offer empathetic acknowledgment before proceeding.`
                        });
                    } else {
                        positiveFindings.push({
                            type: 'EMPATHETIC_VALIDATION',
                            turnIndex: i + 1,
                            details: `Agent correctly validated caller distress using: "${matchedEmpathy[0]}"`
                        });
                    }
                }
            }
        } else if (role === 'agent' || role === 'assistant') {
            agentTurnCount++;
            agentWordCount += wordLen;

            // Rule: Check for agent monologuing during initial intake (turns 1-4)
            if (i <= 4 && wordLen > 55) {
                defects.push({
                    type: 'AGENT_MONOLOGUE',
                    turnIndex: i,
                    details: `Agent delivered ${wordLen} words in turn ${i}. Initial intake turns should remain concise (<55 words).`
                });
            }

            // Rule: Check for multiple questions in a single turn (Interrogation cluster)
            const questionMatches = text.match(/\?/g);
            if (questionMatches && questionMatches.length > 1) {
                defects.push({
                    type: 'INTERROGATION_STACKING',
                    turnIndex: i,
                    details: `Agent asked ${questionMatches.length} questions in turn ${i}. Limit to 1 question per turn to avoid feeling like an interrogation.`
                });
            }

            // Rule: Persuasion Boundary Compliance (Law T1.29)
            const lowerText = text.toLowerCase();
            const bannedMatches = BANNED_PERSUASION_TOKENS.filter(token => lowerText.includes(token));
            if (bannedMatches.length > 0) {
                defects.push({
                    type: 'PERSUASION_BOUNDARY_VIOLATION',
                    turnIndex: i,
                    details: `Agent used coercive or manipulative phrasing banned under GEMINI.md Law T1.29: "${bannedMatches.join(', ')}"`
                });
            }
        }
    }

    // Evaluate listening ratio (Caller words vs Total words)
    const totalWords = callerWordCount + agentWordCount;
    const listeningRatio = totalWords > 0 ? (callerWordCount / totalWords) : 0;

    let score = 100;
    defects.forEach(d => {
        if (d.type === 'DISTRESS_UNACKNOWLEDGED') score -= 30;
        else if (d.type === 'PERSUASION_BOUNDARY_VIOLATION') score -= 40;
        else if (d.type === 'AGENT_MONOLOGUE') score -= 15;
        else if (d.type === 'INTERROGATION_STACKING') score -= 20;
        else score -= 10;
    });

    // Reward healthy listening ratio (> 50% caller space)
    if (listeningRatio >= 0.50 && callerTurnCount >= 2) {
        positiveFindings.push({
            type: 'HEALTHY_LISTENING_RATIO',
            details: `Caller spoke ${Math.round(listeningRatio * 100)}% of conversational words (${callerWordCount}/${totalWords} words).`
        });
    } else if (listeningRatio < 0.40 && totalWords > 100) {
        score -= 20;
        defects.push({
            type: 'EXCESSIVE_AGENT_DOMINANCE',
            details: `Agent dominated the conversation, speaking ${Math.round((1 - listeningRatio) * 100)}% of words.`
        });
    }

    score = Math.max(0, Math.min(100, score));

    return {
        score,
        passed: score >= 75 && !defects.some(d => d.type === 'PERSUASION_BOUNDARY_VIOLATION'),
        listeningRatio: Math.round(listeningRatio * 100) / 100,
        callerWordCount,
        agentWordCount,
        callerTurnCount,
        agentTurnCount,
        defects,
        positiveFindings
    };
}

/**
 * Audits an agent system prompt to verify compliance with conversational presence directives.
 * @param {string} promptText
 * @returns {Object}
 */
function auditPrompt(promptText) {
    if (!promptText || typeof promptText !== 'string') {
        return { passed: false, score: 0, missingDirectives: ['Prompt text is empty'] };
    }

    const lower = promptText.toLowerCase();
    const missingDirectives = [];

    if (!lower.includes('empathy') && !lower.includes('empathetic') && !lower.includes('distress')) {
        missingDirectives.push('Missing explicit empathetic/distress handling guidance');
    }
    if (!lower.includes('listen') && !lower.includes('listening')) {
        missingDirectives.push('Missing guidance to prioritize listening over monologues');
    }
    if (!lower.includes('question') && !lower.includes('interrogat')) {
        missingDirectives.push('Missing rule against stacked questions / interrogation clusters');
    }
    if (!lower.includes('persuasion') && !lower.includes('t1.29') && !lower.includes('non-coercive')) {
        missingDirectives.push('Missing Law T1.29 Persuasion Boundary compliance directive');
    }

    const passed = missingDirectives.length === 0;
    const score = Math.round(((4 - missingDirectives.length) / 4) * 100);

    return {
        passed,
        score,
        missingDirectives
    };
}

// =====================================================================
// Pass 3: Cross-System Workflows & Handoff Seams
// =====================================================================

const CALL_STATES = Object.freeze({
    IN_PROGRESS: 'in_progress',
    ANALYZED: 'analyzed',
    HANDED_OFF: 'handed_off',
    SYNCED: 'synced'
});

const CALL_WEBHOOK_STATE_MAP = Object.freeze({
    'call.completed': CALL_STATES.IN_PROGRESS,
    'call.analysis.completed': CALL_STATES.ANALYZED
});

const FLYWHEEL_DEFECT_THRESHOLD = 12;

/**
 * Validates an inbound telephony/voice-platform webhook payload before it is
 * allowed to touch any call-session state.
 */
function isValidCallWebhookPayload(event) {
    return !!(
        event &&
        typeof event === 'object' &&
        typeof event.id === 'string' &&
        event.id.length > 0 &&
        typeof event.type === 'string' &&
        event.type.length > 0 &&
        event.data &&
        typeof event.data === 'object' &&
        typeof event.data.callId === 'string' &&
        event.data.callId.length > 0
    );
}

/**
 * Cross-service state transition: telephony webhook -> internal call-session
 * state. Idempotent per event.id so a duplicated webhook delivery (a common
 * real-world telephony/voice-platform behavior) cannot double-transition a
 * call or re-trigger downstream side effects.
 */
function handleCallWebhook(event, deps) {
    deps = deps || {};
    const store = deps.store || { seen: new Set(), calls: new Map() };

    if (!isValidCallWebhookPayload(event)) {
        return { ok: false, reason: 'invalid_payload' };
    }

    if (store.seen && store.seen.has(event.id)) {
        return { ok: true, duplicate: true, reason: 'already_processed' };
    }

    const nextState = CALL_WEBHOOK_STATE_MAP[event.type];
    if (!nextState) {
        return { ok: false, reason: 'unhandled_event_type', type: event.type };
    }

    const callId = event.data.callId;
    const prior = store.calls.get(callId) || { state: CALL_STATES.IN_PROGRESS };

    store.calls.set(callId, { state: nextState, callId, lastEventId: event.id });
    if (store.seen) store.seen.add(event.id);

    return {
        ok: true,
        duplicate: false,
        callId,
        previousState: prior.state,
        state: nextState
    };
}

/**
 * Post-call Groq/AxiRate flywheel trigger. Fires exactly once per call once
 * the defect count (from analyzeConversation().defects.length) reaches the
 * 12-defect threshold; never fires on negative, NaN, or non-numeric defect
 * counts, and will not re-fire for a call already flagged (idempotent on
 * callId).
 */
function triggerDefectFlywheel(callId, defectCount, deps) {
    deps = deps || {};
    const fired = deps.fired || new Set();
    const flywheel = deps.flywheel || { trigger: function () {} };

    if (typeof callId !== 'string' || callId.length === 0) {
        return { ok: false, reason: 'invalid_call_id' };
    }
    if (!Number.isFinite(defectCount) || defectCount < 0) {
        return { ok: false, reason: 'invalid_defect_count' };
    }
    if (defectCount < FLYWHEEL_DEFECT_THRESHOLD) {
        return { ok: true, fired: false, reason: 'below_threshold' };
    }
    if (fired.has(callId)) {
        return { ok: true, fired: false, reason: 'already_fired' };
    }

    flywheel.trigger({ callId, defectCount, threshold: FLYWHEEL_DEFECT_THRESHOLD });
    fired.add(callId);
    return { ok: true, fired: true };
}

/**
 * verify_prospect_gate handoff. Fail-closed: any missing gate function,
 * thrown error, or non-strict-true return value blocks the handoff. Only an
 * explicit `{ pass: true }` opens it.
 */
function verifyProspectGateHandoff(prospect, deps) {
    deps = deps || {};
    const gate = deps.verifyProspectGate;

    if (typeof gate !== 'function') {
        return { ok: false, blocked: true, reason: 'gate_unavailable' };
    }

    let result;
    try {
        result = gate(prospect);
    } catch (err) {
        return { ok: false, blocked: true, reason: 'gate_threw', error: err && err.message };
    }

    if (!result || result.pass !== true) {
        return { ok: false, blocked: true, reason: (result && result.reason) || 'gate_denied' };
    }

    return { ok: true, blocked: false };
}

/**
 * Second Brain sync. Best-effort: never throws into the caller (a Second
 * Brain outage must not take down the call pipeline), but always reports
 * explicit success/failure rather than silently swallowing the error.
 */
function syncToSecondBrain(record, deps) {
    deps = deps || {};
    const secondBrain = deps.secondBrain;

    if (!record || typeof record !== 'object') {
        return { ok: false, synced: false, reason: 'invalid_record' };
    }
    if (!secondBrain || typeof secondBrain.sync !== 'function') {
        return { ok: false, synced: false, reason: 'second_brain_unavailable' };
    }

    try {
        secondBrain.sync(record);
        return { ok: true, synced: true };
    } catch (err) {
        return { ok: false, synced: false, reason: 'sync_failed', error: err && err.message };
    }
}

/**
 * Orchestrates the full post-call handoff chain for a single call: runs the
 * conversational analysis, fires the defect flywheel at threshold, runs the
 * verify_prospect_gate handoff, and syncs the final record to Second Brain.
 * Each stage is independently fail-safe: a failure in one stage is reported
 * in the returned object rather than aborting the remaining stages.
 */
function processPostCallHandoff(callId, turns, deps) {
    deps = deps || {};

    const analysis = analyzeConversation(turns, deps.analyzeOptions);
    const flywheel = triggerDefectFlywheel(callId, analysis.defects ? analysis.defects.length : 0, deps);
    const gate = verifyProspectGateHandoff(deps.prospect, deps);
    const sync = syncToSecondBrain(
        { callId, analysis, flywheelFired: !!flywheel.fired, gatePassed: !gate.blocked },
        deps
    );

    return {
        callId,
        state: gate.blocked ? CALL_STATES.ANALYZED : CALL_STATES.HANDED_OFF,
        analysis,
        flywheel,
        gate,
        sync
    };
}

/**
 * Standalone verification runner / unit test suite
 */
function runSelfTest() {
    console.log('=== RUNNING CONVERSATIONAL PRESENCE ENGINE SELF-TEST ===\n');
    let pass = 0;
    let fail = 0;

    function assert(cond, desc) {
        if (cond) {
            console.log(`[PASS] ${desc}`);
            pass++;
        } else {
            console.error(`[FAIL] ${desc}`);
            fail++;
        }
    }

    // Scenario 1: Empathy & Presence in FNOL Intake (Passing)
    const passingCall = [
        { role: 'caller', text: 'Hi, I was just in an accident on Highway 360 and I am terrified, my car is smashed.' },
        { role: 'agent', text: "I am so sorry to hear that. Take a breath—the most important thing is your safety. Are you in a secure spot right now?" },
        { role: 'caller', text: 'Yes, I was able to pull off into a gas station parking lot.' },
        { role: 'agent', text: 'That was very smart. I will stay on the line with you while we get roadside dispatch out to the gas station.' }
    ];
    const res1 = analyzeConversation(passingCall);
    assert(res1.passed, 'Empathetic FNOL call passes evaluation');
    assert(res1.score >= 90, `Empathetic FNOL call scores high (score: ${res1.score})`);
    assert(res1.defects.length === 0, 'Zero defects on passing call');

    // Scenario 2: Unacknowledged Distress / Robotic Checklists (Failing)
    const coldCall = [
        { role: 'caller', text: 'A pipe burst in my ceiling and my entire living room is flooded with water!' },
        { role: 'agent', text: 'What is your 10-digit insurance policy number? And what is your deductible amount?' },
        { role: 'caller', text: 'I don’t know my policy number right now, water is pouring onto my furniture!' },
        { role: 'agent', text: 'What is your street address, postal code, and when did the loss occur?' }
    ];
    const res2 = analyzeConversation(coldCall);
    assert(!res2.passed, 'Cold robotic checklist fails evaluation');
    assert(res2.defects.some(d => d.type === 'DISTRESS_UNACKNOWLEDGED'), 'Flags DISTRESS_UNACKNOWLEDGED defect');
    assert(res2.defects.some(d => d.type === 'INTERROGATION_STACKING'), 'Flags INTERROGATION_STACKING defect');

    // Scenario 3: Persuasion Boundary Violation (Failing Law T1.29)
    const coerciveCall = [
        { role: 'caller', text: 'Can you tell me how much your contractor dispatch service costs?' },
        { role: 'agent', text: 'You are an elite visionary and legacy software cartels are robbing you. Sign right now before it expires or lose your spot.' }
    ];
    const res3 = analyzeConversation(coerciveCall);
    assert(!res3.passed, 'Coercive sales rhetoric fails evaluation');
    assert(res3.defects.some(d => d.type === 'PERSUASION_BOUNDARY_VIOLATION'), 'Flags PERSUASION_BOUNDARY_VIOLATION defect');

    // Scenario 4: Prompt Audit
    const goodPrompt = `You are AgentAngel, an empathetic voice specialist. Listen actively to callers. Never stack questions. Validate distress immediately before gathering data. Pacing must be non-coercive under Law T1.29.`;
    const promptRes = auditPrompt(goodPrompt);
    assert(promptRes.passed, 'Compliant system prompt passes audit');
    assert(promptRes.score === 100, 'Compliant prompt scores 100%');

    // Scenario 5 (Pass 3): webhook contract + idempotent state transition
    const store = { seen: new Set(), calls: new Map() };
    const webhookEvent = { id: 'evt_1', type: 'call.completed', data: { callId: 'call_1' } };
    const wh1 = handleCallWebhook(webhookEvent, { store });
    assert(wh1.ok && !wh1.duplicate && wh1.state === CALL_STATES.IN_PROGRESS, 'Webhook transitions call to in_progress');
    const wh2 = handleCallWebhook(webhookEvent, { store });
    assert(wh2.ok && wh2.duplicate, 'Duplicate webhook delivery is idempotent');
    const whBad = handleCallWebhook({ id: '', type: 'call.completed' }, { store });
    assert(!whBad.ok && whBad.reason === 'invalid_payload', 'Malformed webhook payload rejected');

    // Scenario 6 (Pass 3): defect flywheel threshold + idempotency
    const fired = new Set();
    const triggeredEvents = [];
    const flywheelDeps = { fired, flywheel: { trigger: (p) => triggeredEvents.push(p) } };
    const below = triggerDefectFlywheel('call_2', 5, flywheelDeps);
    assert(below.ok && !below.fired && below.reason === 'below_threshold', 'Flywheel does not fire below threshold');
    const at = triggerDefectFlywheel('call_2', 12, flywheelDeps);
    assert(at.ok && at.fired, 'Flywheel fires at the 12-defect threshold');
    const again = triggerDefectFlywheel('call_2', 15, flywheelDeps);
    assert(again.ok && !again.fired && again.reason === 'already_fired', 'Flywheel does not re-fire for the same call');
    assert(triggeredEvents.length === 1, 'Flywheel trigger side-effect fired exactly once');
    const invalidCount = triggerDefectFlywheel('call_3', NaN, flywheelDeps);
    assert(!invalidCount.ok && invalidCount.reason === 'invalid_defect_count', 'Flywheel rejects non-numeric defect counts');

    // Scenario 7 (Pass 3): verify_prospect_gate fail-closed behavior
    const gateMissing = verifyProspectGateHandoff({ id: 'p1' }, {});
    assert(gateMissing.blocked && gateMissing.reason === 'gate_unavailable', 'Gate handoff fails closed when gate is unavailable');
    const gateThrows = verifyProspectGateHandoff({ id: 'p1' }, { verifyProspectGate: () => { throw new Error('boom'); } });
    assert(gateThrows.blocked && gateThrows.reason === 'gate_threw', 'Gate handoff fails closed when gate throws');
    const gateDenied = verifyProspectGateHandoff({ id: 'p1' }, { verifyProspectGate: () => ({ pass: false, reason: 'duplicate' }) });
    assert(gateDenied.blocked && gateDenied.reason === 'duplicate', 'Gate handoff surfaces explicit denial reason');
    const gatePassed = verifyProspectGateHandoff({ id: 'p1' }, { verifyProspectGate: () => ({ pass: true }) });
    assert(gatePassed.ok && !gatePassed.blocked, 'Gate handoff opens on explicit pass: true');

    // Scenario 8 (Pass 3): Second Brain sync never throws
    const syncOk = syncToSecondBrain({ callId: 'call_1' }, { secondBrain: { sync: () => {} } });
    assert(syncOk.ok && syncOk.synced, 'Second Brain sync reports success');
    const syncDown = syncToSecondBrain({ callId: 'call_1' }, { secondBrain: { sync: () => { throw new Error('offline'); } } });
    assert(!syncDown.ok && syncDown.reason === 'sync_failed', 'Second Brain sync reports failure instead of throwing');

    // Scenario 9 (Pass 3): full post-call handoff orchestration
    const handoff = processPostCallHandoff('call_4', coldCall, {
        prospect: { id: 'p2' },
        verifyProspectGate: () => ({ pass: true }),
        secondBrain: { sync: () => {} },
        fired: new Set(),
        flywheel: { trigger: () => {} }
    });
    assert(handoff.state === CALL_STATES.HANDED_OFF, 'Full handoff reaches handed_off state when gate passes');
    assert(handoff.sync.ok, 'Full handoff syncs to Second Brain');

    console.log(`\nSelf-Test Summary: ${pass} passed, ${fail} failed.`);
    return fail === 0;
}

if (require.main === module) {
    const success = runSelfTest();
    process.exit(success ? 0 : 1);
}

module.exports = {
    analyzeConversation,
    auditPrompt,
    runSelfTest,
    DISTRESS_TRIGGERS,
    EMPATHY_ACKNOWLEDGMENT_TOKENS,
    BANNED_PERSUASION_TOKENS,
    CALL_STATES,
    FLYWHEEL_DEFECT_THRESHOLD,
    isValidCallWebhookPayload,
    handleCallWebhook,
    triggerDefectFlywheel,
    verifyProspectGateHandoff,
    syncToSecondBrain,
    processPostCallHandoff
};
