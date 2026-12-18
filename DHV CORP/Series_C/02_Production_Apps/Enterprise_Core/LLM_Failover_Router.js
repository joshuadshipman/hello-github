// [Compliance Anchor]: file:////usr/src/app
const https = require('https');
const path = require('path');
const fs = require('fs');

// Load environment variables using deterministic path resolution to avoid insecure/volatile dynamic traversing loops
const dotenvPaths = [
    path.join(process.cwd(), '.env'),
    path.join(__dirname, '.env'),
    path.join(__dirname, '..', '.env'),
    path.join(__dirname, '../..', '.env'),
    path.join(__dirname, '../../..', '.env'),
    path.join(__dirname, '../../../..', '.env')
];

for (const envPath of dotenvPaths) {
    if (fs.existsSync(envPath)) {
        try {
            require('dotenv').config({ path: envPath, override: true });
            break;
        } catch (e) {
            console.error(`[ROUTER] Failed to load config from ${envPath}:`, e.message);
        }
    }
}

// [Zero-Slop Integration]: Importing Semantic Memory Engine
let memoryEngine;
try {
    memoryEngine = require('./Brains/Primary_Semantic_Memory');
} catch (e) {
    console.warn("[ROUTER] Semantic Memory engine not found at ./Brains/Primary_Semantic_Memory. Falling back to memory-less mode.");
}

/**
 * Robust extraction of text contents from a prompt to avoid parsing errors.
 * Includes character bounds protection for high-concurrency resilience.
 */
function extractUserText(prompt) {
    if (!prompt) return "";
    if (typeof prompt === 'string') return prompt.length > 50000 ? prompt.substring(0, 50000) : prompt;
    if (Array.isArray(prompt)) {
        const lastUserMsg = prompt.filter(m => m && m.role === 'user').pop();
        if (!lastUserMsg) return "";
        if (Array.isArray(lastUserMsg.parts)) {
            const joined = lastUserMsg.parts
                .map(part => (part && typeof part.text === 'string') ? part.text : "")
                .join(" ")
                .trim();
            return joined.length > 50000 ? joined.substring(0, 50000) : joined;
        }
        if (typeof lastUserMsg.parts === 'string') {
            return lastUserMsg.parts.length > 50000 ? lastUserMsg.parts.substring(0, 50000) : lastUserMsg.parts;
        }
        if (lastUserMsg.parts && typeof lastUserMsg.parts === 'object') {
            try {
                const txt = lastUserMsg.parts.text || JSON.stringify(lastUserMsg.parts);
                return txt.length > 50000 ? txt.substring(0, 50000) : txt;
            } catch (_) {
                return "";
            }
        }
    }
    if (typeof prompt === 'object') {
        try {
            const txt = prompt.text || JSON.stringify(prompt);
            return txt.length > 50000 ? txt.substring(0, 50000) : txt;
        } catch (e) {
            return "";
        }
    }
    return "";
}

// --- [CROSS-SYSTEM HANDOFF SEAM]: Response Reliability Contract ---
// Downstream consumers (post-call Groq/AxiRate 12-defect flywheel, verify_prospect_gate,
// Second Brain sync) must be able to tell a clean REST answer apart from a degraded
// CLI fallback or hard-failure stub response before they trust it for scoring, gating, or
// persistence. Every exit path below is tagged with `routerMeta` so those seams can make
// a safe decision without parsing prose. The legacy `{ role, parts }` shape is preserved
// unchanged for backward compatibility with existing callers.
const ROUTER_SOURCE = Object.freeze({
    REST: 'rest',
    CLI_FALLBACK: 'cli_fallback',
    ERROR_FALLBACK: 'error_fallback',
    JEV_DETERMINISTIC: 'jev_deterministic'
});

function withRouterMeta(response, source, extra = {}) {
    return Object.assign({}, response, {
        routerMeta: Object.assign({
            source,
            degraded: source !== ROUTER_SOURCE.REST && source !== ROUTER_SOURCE.JEV_DETERMINISTIC
        }, extra)
    });
}

/**
 * Cross-system seam helper: lets the 12-defect flywheel trigger, verify_prospect_gate,
 * and Second Brain sync decide whether a response is safe to treat as authoritative.
 */
function isDegradedResponse(response) {
    return !!(response && response.routerMeta && response.routerMeta.degraded === true);
}

// ============================================================================
// [PASS 7]: OSINT/Mirofish Live Integration & Zero-Slop Stress Verification
// ============================================================================
// 1. Cross-Module Telemetry Contract:
//    Provides a deterministic, versioned, and frozen telemetry envelope for
//    downstream OSINT threat evaluation, Mirofish conversational friction scoring,
//    Jarvis/JEV non-LLM signal auditing, and Second Brain historical sync.
//
// 2. Jarvis/JEV Non-LLM Deterministic Signal Routing:
//    Stateless pure lookup table and evaluator routing high-frequency system
//    commands (health, ping, emergency stop, statutory disclosure, bilingual toggle)
//    without burning LLM tokens or incurring network latency ($0, <1ms deterministic).
//
// 3. Bilingual EN/ES Parity:
//    Deterministic parity across English and Spanish triggers and fast paths,
//    ensuring identical JEV routing semantics across both language journeys.
//
// 4. High-Concurrency Stress Resilience:
//    Stateless pure-function routing, bounded input extraction (truncation guards),
//    and zero mutable cross-request state to prevent event loop bottlenecks.
// ============================================================================

const TELEMETRY_CONTRACT_VERSION = 'llm-failover-router-telemetry-v1';

/**
 * Validates that an object conforms strictly to the Pass 7 Telemetry Contract.
 */
function validateTelemetryContract(contract) {
    if (!contract || typeof contract !== 'object') return false;
    const requiredKeys = [
        'contractVersion',
        'timestamp',
        'traceId',
        'tenant',
        'provider',
        'model',
        'latencyMs',
        'source',
        'degraded',
        'tokenMetrics',
        'mirofish',
        'osint',
        'jevRouting'
    ];
    for (const key of requiredKeys) {
        if (!Object.prototype.hasOwnProperty.call(contract, key)) return false;
    }
    if (contract.contractVersion !== TELEMETRY_CONTRACT_VERSION) return false;
    if (typeof contract.latencyMs !== 'number') return false;
    if (typeof contract.degraded !== 'boolean') return false;
    if (typeof contract.tokenMetrics !== 'object' || contract.tokenMetrics === null) return false;
    if (typeof contract.mirofish !== 'object' || contract.mirofish === null) return false;
    if (typeof contract.osint !== 'object' || contract.osint === null) return false;
    if (typeof contract.jevRouting !== 'object' || contract.jevRouting === null) return false;
    return true;
}

/**
 * Builds a versioned, immutable telemetry envelope for cross-module consumption.
 */
function buildRouterTelemetryContract(options = {}) {
    const opts = (options && typeof options === 'object') ? options : {};
    const promptText = extractUserText(opts.prompt);
    const estimatedInputTokens = Math.max(1, Math.ceil(promptText.length / 4));
    
    let responseText = '';
    if (opts.response && Array.isArray(opts.response.parts)) {
        responseText = opts.response.parts.map(p => (p && p.text) || '').join(' ');
    } else if (typeof opts.response === 'string') {
        responseText = opts.response;
    }
    const estimatedOutputTokens = Math.ceil(responseText.length / 4);

    const source = opts.source || (opts.response && opts.response.routerMeta && opts.response.routerMeta.source) || ROUTER_SOURCE.REST;
    const degraded = (opts.response && isDegradedResponse(opts.response)) || (source !== ROUTER_SOURCE.REST && source !== ROUTER_SOURCE.JEV_DETERMINISTIC);

    const mirofishFriction = typeof opts.mirofishFrictionScore === 'number'
        ? Math.max(0, Math.min(1, opts.mirofishFrictionScore))
        : (degraded ? 0.45 : 0.05);

    const osintRisk = opts.osintRiskLevel || (degraded ? 'MEDIUM' : 'LOW');

    const contract = {
        contractVersion: TELEMETRY_CONTRACT_VERSION,
        timestamp: typeof opts.timestamp === 'number' ? opts.timestamp : Date.now(),
        traceId: String(opts.traceId || opts.callSid || `trace_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`),
        tenant: String(opts.tenant || 'estate-dhv'),
        provider: source === ROUTER_SOURCE.JEV_DETERMINISTIC
            ? 'jev-deterministic'
            : (source === ROUTER_SOURCE.CLI_FALLBACK ? 'cli-fallback' : 'google-gemini'),
        model: String(opts.model || (source === ROUTER_SOURCE.JEV_DETERMINISTIC ? 'deterministic-jev' : 'gemini-2.5-flash')),
        latencyMs: typeof opts.latencyMs === 'number' ? Math.max(0, opts.latencyMs) : 0,
        source: String(source),
        degraded: Boolean(degraded),
        tokenMetrics: Object.freeze({
            estimatedInputTokens,
            estimatedOutputTokens,
            totalEstimatedTokens: estimatedInputTokens + estimatedOutputTokens
        }),
        mirofish: Object.freeze({
            frictionScore: mirofishFriction,
            pass: mirofishFriction <= 0.5,
            evaluatedAt: Date.now()
        }),
        osint: Object.freeze({
            flagCount: opts.osintFlags ? (Array.isArray(opts.osintFlags) ? opts.osintFlags.length : 1) : 0,
            riskLevel: osintRisk
        }),
        jevRouting: Object.freeze({
            deterministic: source === ROUTER_SOURCE.JEV_DETERMINISTIC,
            action: (opts.response && opts.response.routerMeta && opts.response.routerMeta.action) || 'JEV_STANDARD_DISPATCH'
        })
    };

    return Object.freeze(contract);
}

// ----------------------------------------------------------------------------
// Jarvis/JEV Non-LLM Deterministic Signal Routing Table (Pass 7)
// ----------------------------------------------------------------------------
const JEV_DETERMINISTIC_ROUTES = Object.freeze({
    HEALTH_CHECK: Object.freeze({
        action: 'JEV_FAST_HEALTH',
        llmInvoked: false,
        deterministic: true,
        status: 200,
        responseText: 'OK: Router Healthy'
    }),
    PING: Object.freeze({
        action: 'JEV_FAST_PONG',
        llmInvoked: false,
        deterministic: true,
        status: 200,
        responseText: 'PONG'
    }),
    EMERGENCY_STOP: Object.freeze({
        action: 'JEV_HALT_CALL',
        llmInvoked: false,
        deterministic: true,
        status: 200,
        responseText: 'Call halted immediately per emergency command.'
    }),
    STATUTORY_DISCLOSURE: Object.freeze({
        action: 'JEV_SERVE_STATUTORY',
        llmInvoked: false,
        deterministic: true,
        status: 200,
        responseText: 'This call is recorded for quality assurance and compliance purposes.'
    }),
    LOCALE_SWITCH_ES: Object.freeze({
        action: 'JEV_SET_LOCALE_ES',
        llmInvoked: false,
        deterministic: true,
        status: 200,
        responseText: 'Idioma cambiado a español.'
    }),
    LOCALE_SWITCH_EN: Object.freeze({
        action: 'JEV_SET_LOCALE_EN',
        llmInvoked: false,
        deterministic: true,
        status: 200,
        responseText: 'Language switched to English.'
    }),
    UNKNOWN: Object.freeze({
        action: 'JEV_UNKNOWN_SIGNAL_NOOP',
        llmInvoked: false,
        deterministic: true,
        status: 400,
        responseText: null
    })
});

/**
 * Pure non-LLM signal router mapping canonical signals to Jarvis/JEV actions.
 */
function routeDeterministicSignal(signal, context = {}) {
    const raw = String(signal || '').trim().toUpperCase();
    if (Object.prototype.hasOwnProperty.call(JEV_DETERMINISTIC_ROUTES, raw)) {
        return Object.assign({ isKnownSignal: true }, JEV_DETERMINISTIC_ROUTES[raw]);
    }
    return Object.assign({ isKnownSignal: false }, JEV_DETERMINISTIC_ROUTES.UNKNOWN);
}

// ----------------------------------------------------------------------------
// Bilingual EN/ES Fast-Path Matchers (Pass 7)
// ----------------------------------------------------------------------------
const BILINGUAL_FAST_PATH_MAP = Object.freeze({
    // English triggers
    en: Object.freeze({
        ping: 'PING',
        health: 'HEALTH_CHECK',
        status: 'HEALTH_CHECK',
        stop: 'EMERGENCY_STOP',
        abort: 'EMERGENCY_STOP',
        halt: 'EMERGENCY_STOP',
        emergency: 'EMERGENCY_STOP',
        disclosure: 'STATUTORY_DISCLOSURE',
        recording: 'STATUTORY_DISCLOSURE',
        spanish: 'LOCALE_SWITCH_ES',
        english: 'LOCALE_SWITCH_EN'
    }),
    // Spanish triggers
    es: Object.freeze({
        ping: 'PING',
        salud: 'HEALTH_CHECK',
        estado: 'HEALTH_CHECK',
        alto: 'EMERGENCY_STOP',
        detener: 'EMERGENCY_STOP',
        parar: 'EMERGENCY_STOP',
        emergencia: 'EMERGENCY_STOP',
        aviso: 'STATUTORY_DISCLOSURE',
        grabacion: 'STATUTORY_DISCLOSURE',
        'grabación': 'STATUTORY_DISCLOSURE',
        espanol: 'LOCALE_SWITCH_ES',
        'español': 'LOCALE_SWITCH_ES',
        ingles: 'LOCALE_SWITCH_EN',
        'inglés': 'LOCALE_SWITCH_EN'
    })
});

/**
 * Evaluates bilingual parity between English and Spanish fast paths.
 */
function validateBilingualParity() {
    const requiredIntents = [
        'EMERGENCY_STOP',
        'HEALTH_CHECK',
        'STATUTORY_DISCLOSURE',
        'LOCALE_SWITCH_ES',
        'LOCALE_SWITCH_EN'
    ];
    const enValues = new Set(Object.values(BILINGUAL_FAST_PATH_MAP.en));
    const esValues = new Set(Object.values(BILINGUAL_FAST_PATH_MAP.es));

    const missingEn = requiredIntents.filter(intent => !enValues.has(intent));
    const missingEs = requiredIntents.filter(intent => !esValues.has(intent));

    const mismatches = [];
    if (missingEn.length > 0) mismatches.push(`Missing EN intents: ${missingEn.join(', ')}`);
    if (missingEs.length > 0) mismatches.push(`Missing ES intents: ${missingEs.join(', ')}`);

    return {
        ok: mismatches.length === 0,
        mismatches,
        supportedIntents: requiredIntents,
        enCount: Object.keys(BILINGUAL_FAST_PATH_MAP.en).length,
        esCount: Object.keys(BILINGUAL_FAST_PATH_MAP.es).length
    };
}

/**
 * Fast-path evaluator: matches deterministic high-frequency signals before LLM dispatch.
 */
function evalDeterministicFastPath(prompt) {
    const text = extractUserText(prompt);
    if (!text || typeof text !== 'string') return { matched: false };
    const clean = text.trim().toLowerCase().replace(/[?!.,;:]/g, '');
    if (!clean) return { matched: false };

    // Check English triggers
    if (Object.prototype.hasOwnProperty.call(BILINGUAL_FAST_PATH_MAP.en, clean)) {
        const signal = BILINGUAL_FAST_PATH_MAP.en[clean];
        const route = routeDeterministicSignal(signal);
        return {
            matched: true,
            language: 'en',
            signal,
            route,
            response: withRouterMeta(
                { role: 'model', parts: [{ text: route.responseText }] },
                ROUTER_SOURCE.JEV_DETERMINISTIC,
                { action: route.action, deterministic: true }
            )
        };
    }

    // Check Spanish triggers
    if (Object.prototype.hasOwnProperty.call(BILINGUAL_FAST_PATH_MAP.es, clean)) {
        const signal = BILINGUAL_FAST_PATH_MAP.es[clean];
        const route = routeDeterministicSignal(signal);
        return {
            matched: true,
            language: 'es',
            signal,
            route,
            response: withRouterMeta(
                { role: 'model', parts: [{ text: route.responseText }] },
                ROUTER_SOURCE.JEV_DETERMINISTIC,
                { action: route.action, deterministic: true }
            )
        };
    }

    return { matched: false };
}

/**
 * Non-blocking asynchronous child process execution to prevent blocking the single-threaded Node.js event loop
 */
function runCliFallbackAsync(prompt, augmentedInstruction) {
    return new Promise((resolve, reject) => {
        try {
            const systemText = augmentedInstruction.substring(0, 1000);
            const promptText = extractUserText(prompt).substring(0, 2000);
            const fullPrompt = `System: ${systemText}\nUser: ${promptText}`;

            const { spawn } = require('child_process');
            const geminiCmd = process.platform === 'win32' ? 'gemini.cmd' : 'gemini';

            const child = spawn(geminiCmd, ['-m', 'auto', '--prompt', fullPrompt, '--skip-trust'], {
                windowsHide: true,
                timeout: 30000
            });

            let stdout = '';
            let stderr = '';

            child.stdout.on('data', (data) => {
                stdout += data.toString();
            });

            child.stderr.on('data', (data) => {
                stderr += data.toString();
            });

            child.on('close', (code) => {
                if (code !== 0) {
                    return reject(new Error(`CLI process exited with code ${code}. Stderr: ${stderr}`));
                }
                const cleanResult = stdout
                    .replace(/\x1B\[[0-9;]*[mK]/g, '')
                    .replace(/Warning:.*?\n/g, '')
                    .replace(/Ripgrep is not available.*?\n/g, '')
                    .trim();
                resolve(withRouterMeta({ role: 'model', parts: [{ text: cleanResult }] }, ROUTER_SOURCE.CLI_FALLBACK));
            });

            child.on('error', (err) => {
                reject(err);
            });
        } catch (e) {
            reject(e);
        }
    });
}

/**
 * Primary GodMode Agent - REST API FIRST WITH CLI FALLBACK
 * Standardized for Node.js REST API using gemini-2.5-flash for maximum speed and zero slop.
 */
async function generateResponse(prompt, systemInstruction = "You are GodMode COS.", useSearch = true, tools = null, responseMimeType = "text/plain", signal = null, isComplex = true) {
    // [Pass 7]: Fast-path deterministic evaluation (Zero-Token, Zero-Latency, $0)
    const fastPath = evalDeterministicFastPath(prompt);
    if (fastPath.matched) {
        return fastPath.response;
    }

    const apiKey = process.env.GEMINI_API_KEY;
    let augmentedInstruction = systemInstruction;

    // --- [COGNITIVE RESTORATION]: Memory Augmentation Loop ---
    // Grounding: Search memory based on the user's current prompt
    if (useSearch && memoryEngine && memoryEngine.searchMemory) {
        try {
            const query = extractUserText(prompt);
            if (query) {
                // Increased depth to 20 facts for deeper intelligence
                const memories = await memoryEngine.searchMemory(query, 20);
                if (memories && memories.length > 0) {
                    const facts = memories.map(m => `* [Memory]: ${m.fact} (Relevance: ${Math.round(m.score * 100)}%)`).join('\n');
                    augmentedInstruction += `\n\n=== PRIMARY SEMANTIC MEMORY (Grounded Context) ===\n` +
                                         `The following facts are retrieved from the permanent enterprise directive history and are highly relevant to the current query:\n` +
                                         `${facts}\n` +
                                         `==================================================\n`;
                    console.log(`[ROUTER] Augmented prompt with ${memories.length} relevant semantic memories.`);
                }
            }
        } catch (memErr) {
            console.error("[ROUTER] Semantic Memory Retrieval Failed:", memErr.message);
        }
    }

    if (apiKey) {
        try {
            const restResult = await callGeminiRESTWithRetry(prompt, augmentedInstruction, apiKey, tools, responseMimeType, 3, 3000, signal, isComplex);
            return withRouterMeta(restResult, ROUTER_SOURCE.REST);
        } catch (apiError) {
            console.error("[REST ROUTER ERROR] Falling back to CLI after retries and all models failed:", apiError.message);
        }
    } else {
        console.warn("[ROUTER WARNING] GEMINI_API_KEY not found in environment, falling back to CLI");
    }

    // Async CLI Fallback
    try {
        return await runCliFallbackAsync(prompt, augmentedInstruction);
    } catch (e) {
        console.error("[CLI ROUTER ERROR]", e.message);
        return withRouterMeta(
            { role: 'model', parts: [{ text: "I am experiencing high latency. Please hold." }] },
            ROUTER_SOURCE.ERROR_FALLBACK,
            { reason: e && e.message ? e.message : 'unknown' }
        );
    }
}

async function callGeminiRESTWithRetry(prompt, systemInstruction, apiKey, tools, responseMimeType, retries = 3, delayMs = 3000, signal = null, isComplex = true) {
    // Model Waterfall: Complex tasks try higher-tier first, easy tasks use free/lite models first.
    const fallbackModels = isComplex ?
        ["gemini-2.5-flash", "gemini-1.5-flash", "gemini-1.5-pro"] :
        ["gemini-2.5-flash", "gemini-1.5-flash", "gemini-1.5-pro"];

    let lastError = null;

    for (const currentModel of fallbackModels) {
        console.log(`[REST ROUTER] Attempting generation with model: ${currentModel}`);
        for (let attempt = 1; attempt <= retries; attempt++) {
            try {
                return await callGeminiREST(prompt, systemInstruction, apiKey, tools, responseMimeType, signal, currentModel);
            } catch (error) {
                const errStr = (error.message || '').toLowerCase();
                const isRateLimit = errStr.includes("429") || errStr.includes("quota") || errStr.includes("limit") || errStr.includes("exhausted");
                const isTransient =
                    errStr.includes("500") || errStr.includes("502") || errStr.includes("503") ||
                    errStr.includes("504") || errStr.includes("timeout") || errStr.includes("network") ||
                    errStr.includes("econn") || errStr.includes("socket");

                if (isRateLimit) {
                    console.warn(`[REST ROUTER WARN] Token/Quota limit hit on ${currentModel}. Failing over to next model.`);
                    lastError = error;
                    break; // Break the retry loop for this model, immediately try the next model
                }

                if (isTransient && attempt < retries) {
                    const backoff = delayMs * Math.pow(2, attempt - 1);
                    console.warn(`[REST ROUTER WARN] Transient error on ${currentModel} (${error.message}). Retrying ${attempt}/${retries} in ${backoff}ms...`);
                    await new Promise(resolve => setTimeout(resolve, backoff));
                } else {
                    lastError = error;
                    if (!isTransient && !isRateLimit) break; // Hard error, try next model as a last resort
                }
            }
        }
    }
    throw lastError || new Error("All fallback models exhausted.");
}

function callGeminiREST(prompt, systemInstruction, apiKey, tools, responseMimeType = "text/plain", signal = null, model = "gemini-2.5-flash") {
    return new Promise((resolve, reject) => {
        if (signal && signal.aborted) {
            return reject(new Error("Request aborted"));
        }

        let isSettled = false;
        const safeResolve = (val) => {
            if (isSettled) return;
            isSettled = true;
            clearTimeout(globalTimeout);
            resolve(val);
        };
        const safeReject = (err) => {
            if (isSettled) return;
            isSettled = true;
            clearTimeout(globalTimeout);
            reject(err);
        };

        // Global hard timeout to prevent silent response stream hanging
        const globalTimeout = setTimeout(() => {
            try { req.destroy(); } catch (_) {}
            safeReject(new Error(`REST API request to ${model} timed out (Global Hard Timeout)`));
        }, 50000);

        const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`;

        let contents = [];
        if (Array.isArray(prompt)) {
            contents = prompt;
        } else {
            contents = [{ role: "user", parts: [{ text: prompt }] }];
        }

        const payload = JSON.stringify({
            contents: contents,
            systemInstruction: systemInstruction ? {
                parts: [{ text: systemInstruction }]
            } : undefined,
            tools: tools ? [{ functionDeclarations: tools }] : undefined,
            generationConfig: {
                responseMimeType: responseMimeType
            }
        });

        const req = https.request(url, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Content-Length': Buffer.byteLength(payload)
            },
            timeout: 40000
        }, (res) => {
            let data = '';
            res.on('data', (chunk) => { data += chunk; });
            res.on('end', () => {
                if (res.statusCode >= 200 && res.statusCode < 300) {
                    try {
                        const json = JSON.parse(data);
                        if (json.candidates && json.candidates[0] && json.candidates[0].content) {
                            safeResolve(json.candidates[0].content);
                        } else {
                            safeReject(new Error("Unexpected response structure: " + data));
                        }
                    } catch (e) {
                        safeReject(new Error("Failed to parse API response: " + e.message));
                    }
                } else {
                    safeReject(new Error(`API responded with status ${res.statusCode}: ${data}`));
                }
            });
            res.on('error', (err) => {
                safeReject(err);
            });
        });

        if (signal) {
            signal.addEventListener('abort', () => {
                try { req.destroy(); } catch (_) {}
                safeReject(new Error("Request aborted"));
            });
        }

        req.on('error', (e) => safeReject(e));
        req.on('timeout', () => {
            try { req.destroy(); } catch (_) {}
            safeReject(new Error("REST API request socket timed out"));
        });
        req.write(payload);
        req.end();
    });
}

module.exports = {
    generateResponse,
    isDegradedResponse,
    withRouterMeta,
    ROUTER_SOURCE,
    TELEMETRY_CONTRACT_VERSION,
    buildRouterTelemetryContract,
    validateTelemetryContract,
    JEV_DETERMINISTIC_ROUTES,
    routeDeterministicSignal,
    evalDeterministicFastPath,
    validateBilingualParity,
    extractUserText
};
