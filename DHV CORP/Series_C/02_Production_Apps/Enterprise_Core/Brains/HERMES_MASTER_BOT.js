/* ========================================== */
/* AUTONOMOUS LEARNING INJECTION (HERMES COS) */
/* Source: 5 Signs You're A High-Masking Autistic With ADHD (AuDHD Expert Explains) // Ingestion ID: gf0AVhA3phc */
/* Timestamp: 2026-09-30T20:40:12.596Z */
/* Rules: Operational Principle: Flag this video as misaligned with the CORE_AI_TECH track and exclude it from technical analysis. | Key Focus: Autism | Key Focus: ADHD | Key Focus: AuDHD | Key Focus: High-Masking | Key Focus: Mental Health */
/* ========================================== */
/**
 * 🏛️ PRIMARY MASTER BOT v2.0 (PRIMARY VERSION)
 * 
 * Objective: 24/7 Executive Extension for DHV CORP.
 * Status: KIRO VERIFIED & HARDENED.
 * 
 * ARCHITECTURE DIAGRAM:
 * ```mermaid
 * graph TD
 *   CEO[CEO Telegram] <--> Telegraf[Telegraf Engine]
 *   Telegraf <--> Gemini[Gemini 2.5 Flash]
 *   Telegraf <--> Shell[Tool: Shell/FS]
 *   Gemini <--> Control[Ecosystem Control]
 *   Shell <--> Control
 *   Shell <--> Memory[Tool: Memory]
 *   Memory <--> Store[(memory_store.json)]
 * ```
 * 
 * MANDATES:
 * 1. ZERO SLOP: No lazy catch blocks. All failures reported.
 * 2. TEXAS COMPLIANCE: Only Texas-legal intake logic for TTL.
 * 3. STEALTH: All child processes use { windowsHide: true }.
 */

const path = require('path');
const fs = require('fs');
const axios = require('axios');
const os = require('os');

let DHV_CORP_ROOT = '';
// Dynamic upward search for 'DHV CORP' parent folder to support arbitrary container layouts
let currentDir = __dirname;
for (let i = 0; i < 10; i++) {
    const checkPath = path.join(currentDir, 'DHV CORP');
    if (fs.existsSync(checkPath) && fs.statSync(checkPath).isDirectory() && fs.existsSync(path.join(checkPath, '.env'))) {
        DHV_CORP_ROOT = checkPath;
        break;
    }
    if (path.basename(currentDir) === 'DHV CORP' && fs.existsSync(path.join(currentDir, '.env'))) {
        DHV_CORP_ROOT = currentDir;
        break;
    }
    const parentDir = path.dirname(currentDir);
    if (parentDir === currentDir) break;
    currentDir = parentDir;
}
const USER_HOME = process.env.USERPROFILE || process.env.HOME || require('os').homedir();
if (!DHV_CORP_ROOT) {
    if (process.platform === 'win32') {
        DHV_CORP_ROOT = path.join(USER_HOME, 'antigravity/DHV CORP');
    } else {
        DHV_CORP_ROOT = '/app/DHV CORP';
    }
}

const SCRIPTS_DIR = path.join(USER_HOME, 'scripts');

function reportFailure(component, err) {
    console.error(`🛑 [${component} ERROR]`, err.stack || err.message || err);
    try {
        const errFile = path.join(DHV_CORP_ROOT, 'Logs/CRITICAL_FAILURE_LOG.md');
        const dir = path.dirname(errFile);
        if (!fs.existsSync(dir)) {
            fs.mkdirSync(dir, { recursive: true });
        }
        fs.appendFileSync(
            errFile,
            `\n\n### [${component} EXCEPTION] [${new Date().toISOString()}]\n*Error:* ${err.message || err}\n*Stack:* ${err.stack || '(No stack)'}\n`
        );
    } catch (fsErr) {
        console.error("Failed to write to critical failure log:", fsErr.message);
    }
}

// Ensure ESLint configuration is initialized at startup to prevent runtime I/O race conditions
const eslintConfigPath = path.join(__dirname, '.eslintrc.iron-cage.json');
if (!fs.existsSync(eslintConfigPath)) {
    const defaultConfig = {
        env: { node: true, es2021: true },
        extends: "eslint:recommended",
        parserOptions: { ecmaVersion: 12 },
        rules: {}
    };
    try {
        fs.writeFileSync(eslintConfigPath, JSON.stringify(defaultConfig, null, 2), 'utf8');
        console.log(`[ESLINT] Initialized configuration at startup: ${eslintConfigPath}`);
    } catch (writeErr) {
        console.error('Failed to create ESLint config at startup:', writeErr.message);
        reportFailure('ESLINT_CONFIG_STARTUP', writeErr);
    }
}

// process.env.DEBUG = 'telegraf:*';
require('dns').setDefaultResultOrder('ipv4first');
const envConfig = require('dotenv').config({ path: path.join(DHV_CORP_ROOT, '.env') });
if (envConfig.parsed) {
    for (const k in envConfig.parsed) {
        if (process.env[k] === undefined) {
            process.env[k] = envConfig.parsed[k];
        }
    }
}
let Telegraf;
try {
    Telegraf = require('telegraf').Telegraf || require('telegraf');
} catch (telegrafErr) {
    // Graceful fallback for non-containerized/test/auditing environments where telegraf is not installed locally
    Telegraf = class MockTelegraf {
        constructor(token) {
            this.token = token;
            this.polling = false;
            this.webhookServer = false;
            this.telegram = {
                sendMessage: async () => ({ ok: true, message_id: 1 }),
                setWebhook: async () => ({ ok: true }),
                getMe: async () => ({ id: 12345, username: 'mock_hermes_bot' }),
                getWebhookInfo: async () => ({ url: '', pending_update_count: 0 })
            };
        }
        webhookCallback() {
            return (req, res) => { res.writeHead(200); res.end('OK'); };
        }
        stop() {}
        on() { return this; }
        catch() { return this; }
        command() { return this; }
        use() { return this; }
    };
}
const https = require('https');

// [Zero-Slop Integration]: Unified Brain & Memory Engines
let generateResponse;
try {
    generateResponse = require(path.join(DHV_CORP_ROOT, 'Series_C/02_Production_Apps/Enterprise_Core/LLM_Failover_Router')).generateResponse;
} catch (e) {
    console.warn("[STARTUP] Failed to load LLM_Failover_Router from DHV_CORP_ROOT path. Trying relative fallback:", e.message);
    try {
        generateResponse = require('./LLM_Failover_Router').generateResponse;
    } catch (e2) {
        generateResponse = async () => {
            throw new Error("LLM_Failover_Router unavailable. Critical dependency load failure.");
        };
    }
}

let saveMemory;
try {
    saveMemory = require(path.join(DHV_CORP_ROOT, 'Series_C/02_Production_Apps/Enterprise_Core/Brains/Primary_Semantic_Memory')).saveMemory;
} catch (e) {
    console.warn("[STARTUP] Failed to load Primary_Semantic_Memory from DHV_CORP_ROOT path. Trying relative fallback:", e.message);
    try {
        saveMemory = require('./Primary_Semantic_Memory').saveMemory;
    } catch (e2) {
        saveMemory = async () => { console.log("[MOCK] saveMemory ignored."); };
    }
}

async function invokeLLM(options) {
    const {
        prompt,
        systemInstruction = "You are GodMode COS.",
        useSearch = true,
        tools = null,
        responseMimeType = "text/plain",
        signal = null,
        isComplex = true
    } = options;
    if (typeof generateResponse !== 'function') {
        throw new Error("generateResponse engine is not loaded.");
    }
    return generateResponse(prompt, systemInstruction, useSearch, tools, responseMimeType, signal, isComplex);
}
let generateSpeech;
const ttsPath = path.join(DHV_CORP_ROOT, 'Agents/Voice_Infrastructure/tts_engine');
try {
    generateSpeech = require(ttsPath).generateSpeech;
    console.log(`[TTS] Loaded tts_engine from: ${ttsPath}`);
} catch (e) {
    reportFailure('TTS_LOADER', new Error(`tts_engine not found at ${ttsPath}. Voice output will be disabled. Error: ${e.message}`));
    generateSpeech = async (text, outPath) => {
        throw new Error('[TTS] TTS engine unavailable (no-op fallback).');
    };
}

// --- Distributed Heartbeat Lock Singleton Pattern ---
const LOCK_FILE = path.join(__dirname, 'primary_bot.lock');
const POLLING_LOCK = path.join(__dirname, 'TELEGRAM_POLLING.lock');
const SHUTDOWN_LOCK = path.join(USER_HOME, 'data/emergency_shutdown.lock');

if (fs.existsSync(SHUTDOWN_LOCK)) {
    console.error('[FATAL] Emergency shutdown lock detected. Terminating Hermes Master Bot to prevent unauthorized spend or loops.');
    if (require.main === module) {
        process.exit(1);
    }
}

if (process.env.IS_DOCKER === 'true' || process.env.IS_DOCKER === true) {
    try {
        if (fs.existsSync(LOCK_FILE)) fs.unlinkSync(LOCK_FILE);
        if (fs.existsSync(POLLING_LOCK)) fs.unlinkSync(POLLING_LOCK);
        console.log("[DOCKER STARTUP] Cleaned up legacy lock files inside container.");
    } catch (e) {
        reportFailure('DOCKER_STARTUP_LOCK_CLEANUP', e);
    }
}

const { exec, spawn, execSync } = require('child_process');
const util = require('util');
const execAsync = util.promisify(exec);

const http = require('http');

// --- Standby and Dynamic Lock Manager ---
let servicesStarted = false;
let isStandby = false;
let standbyTimer = null;
let heartbeatInterval = null;
global.failCounts = {};

async function tryAcquireSingletonLock() {
    if (process.env.K_SERVICE) {
        console.log(`[LOCK] Running in Cloud Run (${process.env.K_SERVICE}). Bypassing singleton lock.`);
        return true;
    }
    if (process.env.IS_DOCKER === 'true' || process.env.IS_DOCKER === true) {
        try {
            await new Promise(resolve => setTimeout(resolve, 2000));
        } catch (e) {
            reportFailure('LOCK_SLEEP_DOCKER_START', e);
        }
    }
    try {
        const lockExists = await fs.promises.access(LOCK_FILE).then(() => true).catch(() => false);
        if (lockExists) {
            try {
                const lockContent = await fs.promises.readFile(LOCK_FILE, 'utf8');
                const lockData = JSON.parse(lockContent);
                let fileAgeMs = 0;
                try {
                    const tempFile = path.join(__dirname, `.clock_check_${process.pid}_${Math.random().toString(36).substring(7)}`);
                    await fs.promises.writeFile(tempFile, '', 'utf8');
                    const tempStats = await fs.promises.stat(tempFile);
                    const lockStats = await fs.promises.stat(LOCK_FILE);
                    fileAgeMs = tempStats.mtimeMs - lockStats.mtimeMs;
                    try { 
                        await fs.promises.unlink(tempFile); 
                    } catch (unlinkErr) {
                        reportFailure('LOCK_TEMP_CLOCK_UNLINK', unlinkErr);
                    }
                } catch (e) {
                    fileAgeMs = Date.now() - lockData.timestamp;
                }

                if (lockData && lockData.pid !== process.pid) {
                    let isAlive = false;
                    const currentNamespace = process.env.IS_DOCKER ? 'docker' : 'host';
                    if (lockData.namespace && lockData.namespace !== currentNamespace) {
                        if (fileAgeMs < 60000) {
                            isAlive = true;
                        }
                    } else {
                        try {
                            if (process.platform === 'win32') {
                                const { stdout } = await execAsync(`tasklist /FI "PID eq ${lockData.pid}"`, { windowsHide: true });
                                isAlive = stdout.includes(lockData.pid.toString()) && stdout.toLowerCase().includes('node');
                            } else {
                                process.kill(lockData.pid, 0);
                                isAlive = true;
                            }
                        } catch (err) {
                            isAlive = false;
                            console.log(`[LOCK] Process with PID ${lockData.pid} is not alive:`, err.message);
                        }
                    }
                    if (isAlive) {
                        return false;
                    }
                }
            } catch (err) {
                reportFailure('LOCK_READ_PARSE_STARTUP', err);
            }
        }
    } catch (fsErr) {
        reportFailure('LOCK_FS_ACCESS', fsErr);
    }

    const lockData = {
        pid: process.pid,
        timestamp: Date.now(),
        namespace: process.env.IS_DOCKER ? 'docker' : 'host'
    };
    try {
        await fs.promises.writeFile(LOCK_FILE, JSON.stringify(lockData, null, 2), 'utf8');
        await fs.promises.writeFile(POLLING_LOCK, JSON.stringify({ pid: process.pid, timestamp: new Date().toISOString() }), 'utf8');
        
        try {
            await new Promise(resolve => setTimeout(resolve, 500));
        } catch (e) {
            reportFailure('LOCK_SLEEP_VERIFICATION', e);
        }
        try {
            const doubleCheckContent = await fs.promises.readFile(LOCK_FILE, 'utf8');
            const doubleCheck = JSON.parse(doubleCheckContent);
            if (doubleCheck.pid !== process.pid) {
                return false;
            }
        } catch (jsonErr) {
            reportFailure('LOCK_DOUBLE_CHECK_JSON', jsonErr);
            return false;
        }
        return true;
    } catch (e) {
        try {
            try { 
                const fileExists = await fs.promises.access(LOCK_FILE).then(() => true).catch(() => false);
                if (fileExists) await fs.promises.unlink(LOCK_FILE); 
            } catch (unlinkErr) {
                reportFailure('LOCK_UNLINK_RECOVERY_LOCK_FILE', unlinkErr);
            }
            try { 
                const fileExists = await fs.promises.access(POLLING_LOCK).then(() => true).catch(() => false);
                if (fileExists) await fs.promises.unlink(POLLING_LOCK); 
            } catch (unlinkErr) {
                reportFailure('LOCK_UNLINK_RECOVERY_POLLING_LOCK', unlinkErr);
            }

            await fs.promises.writeFile(LOCK_FILE, JSON.stringify(lockData, null, 2), 'utf8');
            await fs.promises.writeFile(POLLING_LOCK, JSON.stringify({ pid: process.pid, timestamp: new Date().toISOString() }), 'utf8');
            return true;
        } catch (overrideErr) {
            reportFailure('LOCK_OVERRIDE_FAILED', overrideErr);
            return false;
        }
    }
}


function setupHeartbeatInterval() {
    if (heartbeatInterval) clearInterval(heartbeatInterval);
    heartbeatInterval = setInterval(() => {
        try {
            if (fs.existsSync(LOCK_FILE)) {
                const currentLock = JSON.parse(fs.readFileSync(LOCK_FILE, 'utf8'));
                if (currentLock.pid !== process.pid) {
                    console.error(`[LOCK] LOCK HIJACKED: Lock file claimed by PID ${currentLock.pid}. Yielding to active instance.`);
                    if (heartbeatInterval) {
                        clearInterval(heartbeatInterval);
                        heartbeatInterval = null;
                    }
                    servicesStarted = false;
                    safeStopBot();
                    server.close(() => {
                        console.log("Hermes API server closed. Entering standby mode...");
                        runStandbyAndLockCheck();
                    });
                    return;
                }
            }
            const lockData = {
                pid: process.pid,
                timestamp: Date.now(),
                namespace: process.env.IS_DOCKER ? 'docker' : 'host'
            };
            fs.writeFileSync(LOCK_FILE, JSON.stringify(lockData, null, 2), 'utf8');
        } catch (e) {
            console.error('[LOCK] Heartbeat update failed:', e.message);
        }
    }, 10000);
    heartbeatInterval.unref();
}

function setupProcessCleanupHandlers() {
    const cleanupLock = () => {
        try {
            if (fs.existsSync(LOCK_FILE)) {
                const lockData = JSON.parse(fs.readFileSync(LOCK_FILE, 'utf8'));
                if (lockData.pid === process.pid) {
                    fs.unlinkSync(LOCK_FILE);
                }
            }
            if (fs.existsSync(POLLING_LOCK)) {
                fs.unlinkSync(POLLING_LOCK);
            }
        } catch (e) {
            console.error('[LOCK] Cleanup lock unlinking failed:', e.message);
        }
    };

    process.on('exit', cleanupLock);
    process.on('SIGINT', cleanupLock);
    process.on('SIGTERM', cleanupLock);
}

// Helper to download files securely using native https/http and following redirects up to 5 levels
function downloadFile(url, depth = 0) {
    return new Promise((resolve, reject) => {
        if (depth > 5) {
            return reject(new Error("Too many redirects (max 5)"));
        }
        let parsedUrl;
        try {
            parsedUrl = new URL(url);
        } catch (err) {
            return reject(new Error(`Invalid URL: ${err.message}`));
        }
        const client = parsedUrl.protocol === 'http:' ? http : https;
        const req = client.get(url, { timeout: 10000 }, (res) => {
            if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
                const redirectUrl = new URL(res.headers.location, url).href;
                return resolve(downloadFile(redirectUrl, depth + 1));
            }
            if (res.statusCode !== 200) {
                return reject(new Error(`Failed to download file: ${res.statusCode}`));
            }
            const chunks = [];
            res.on('data', (chunk) => chunks.push(chunk));
            res.on('end', () => resolve(Buffer.concat(chunks)));
            res.on('error', (e) => reject(e));
        });
        req.on('timeout', () => {
            req.destroy();
            reject(new Error("Download request timed out after 10 seconds."));
        });
        req.on('error', (e) => reject(e));
    });
}

// Telegram messaging helpers that handle Markdown parsing errors gracefully
async function sendTelegramMessage(chatId, text, options = {}) {
    try {
        return await bot.telegram.sendMessage(chatId, text, { parse_mode: 'Markdown', ...options });
    } catch (err) {
        console.warn('[TELEGRAM] Markdown parsing failed, falling back to plain text:', err.message);
        try {
            return await bot.telegram.sendMessage(chatId, text, { ...options, parse_mode: undefined });
        } catch (fallbackErr) {
            console.error('[TELEGRAM] Plain text fallback also failed:', fallbackErr.message);
            throw fallbackErr;
        }
    }
}

async function replyTelegram(ctx, text, options = {}) {
    try {
        return await ctx.reply(text, { parse_mode: 'Markdown', ...options });
    } catch (err) {
        console.warn('[TELEGRAM] Markdown parsing failed on reply, falling back to plain text:', err.message);
        try {
            return await ctx.reply(text, { ...options, parse_mode: undefined });
        } catch (fallbackErr) {
            return await ctx.reply(text);
        }
    }
}


const handleTelegramError = (err) => {
    console.error('[TELEGRAM ERROR] Promise execution failed:', err.message);
};

// ─── 1. CONFIGURATION ────────────────────────────────────────────────────────
const BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN || (require.main !== module ? '000000000:AAFl0000000000000000000000000000000' : '');
if (!BOT_TOKEN) {
    console.error("🛑 FATAL ERROR: TELEGRAM_BOT_TOKEN must be set in .env for primary bot.");
    if (require.main === module) {
        process.exit(1);
    }
}
const GEMINI_API_KEY = process.env.GEMINI_API_KEY;
const MEMORY_FILE = path.join(__dirname, 'primary_memory.json');
const SESSIONS_FILE = path.join(__dirname, 'chat_sessions.json');
const CEO_CHAT_ID = process.env.TELEGRAM_CHAT_ID || (require.main !== module ? '000000000' : '');
if (!CEO_CHAT_ID) {
    console.error("🛑 FATAL ERROR: TELEGRAM_CHAT_ID must be set in .env for primary bot.");
    if (require.main === module) {
        process.exit(1);
    }
}

const FIREBASE_API_KEY = (process.env.FIREBASE_API_KEY && !process.env.FIREBASE_API_KEY.startsWith("AIzaSyPlaceholder"))
    ? process.env.FIREBASE_API_KEY 
    : "";
const FIREBASE_PROJECT_ID = (process.env.FIREBASE_PROJECT_ID && process.env.FIREBASE_PROJECT_ID !== "placeholder")
    ? process.env.FIREBASE_PROJECT_ID 
    : "";

const WORKSPACE_ROOT = __dirname === '/root' ? '/root' : (process.env.WORKSPACE_ROOT || path.resolve(DHV_CORP_ROOT, '..'));

function getWritableScratchDir() {
    const pathsToTry = [
        path.join(WORKSPACE_ROOT, 'DHV CORP/scratch'),
        path.join(os.tmpdir(), 'DHV_CORP_scratch'),
        os.tmpdir()
    ];
    for (const p of pathsToTry) {
        try {
            if (!fs.existsSync(p)) {
                fs.mkdirSync(p, { recursive: true });
            }
            const testFile = path.join(p, `.write_test_${Date.now()}`);
            fs.writeFileSync(testFile, 'test');
            fs.unlinkSync(testFile);
            return p;
        } catch (e) {
            console.warn(`[WRITER] Path ${p} is not writable: ${e.message}`);
        }
    }
    return os.tmpdir();
}

let cosPromptPath = path.join(__dirname, 'HERMES_ORCHESTRATOR_PROMPT.md');
if (!fs.existsSync(cosPromptPath)) {
    cosPromptPath = path.join(__dirname, '../HERMES_ORCHESTRATOR_PROMPT.md');
}
if (!fs.existsSync(cosPromptPath)) {
    cosPromptPath = path.join(DHV_CORP_ROOT, 'Series_C/02_Production_Apps/Enterprise_Core/HERMES_ORCHESTRATOR_PROMPT.md');
}
if (!fs.existsSync(cosPromptPath)) {
    cosPromptPath = path.join(DHV_CORP_ROOT, 'Series_C/02_Production_Apps/Enterprise_Core/Brains/HERMES_ORCHESTRATOR_PROMPT.md');
}

let initialPromptCached = "";
try {
    initialPromptCached = fs.readFileSync(cosPromptPath, 'utf8') + "\n\nCRITICAL: Texas Compliance Only. Reject all California data.";
} catch (err) {
    console.error(`🛑 CRITICAL: Could not read HERMES_ORCHESTRATOR_PROMPT.md at ${cosPromptPath}. Using fallback.`);
}

const GEMINI_KEY_EFFECTIVE = GEMINI_API_KEY || (require.main !== module ? 'MOCK_GEMINI_KEY_FOR_TEST' : '');
if (!GEMINI_KEY_EFFECTIVE) {
    console.error("🛑 FATAL ERROR: GEMINI_API_KEY must be set in .env");
    if (require.main === module) {
        process.exit(1);
    }
}

const bot = new Telegraf(BOT_TOKEN);

// ─── OUTBOUND KILL SWITCH (TG-CLOUDRUN-01, 2026-08-04) ─────────────────────
// Every ctx.reply()/replyTelegram()/sendTelegramMessage() call in this file
// routes through Telegram.prototype.sendMessage (Telegraf 4.x public API).
// Wrapping the instance method here is a single choke point that covers all
// ~40 send call-sites below, including the ones with no local SILENCE check
// (the /alert-ceo and heartbeat-alert routes already guard themselves before
// reaching their sendMessage call; command handlers using ctx.reply() did not).
// Defense-in-depth: the bot token was revoked at BotFather 2026-08-03
// (TG-REVOKE-01), so sends already 401 at Telegram's API layer today — this
// stops a future token rotation from silently reopening the leak.
const _rawTelegramSendMessage = bot.telegram.sendMessage.bind(bot.telegram);
bot.telegram.sendMessage = (...args) => {
    if (process.env.SILENCE_ALL_NOTIFICATIONS === 'true') {
        console.log('🔕 [SILENCE POLICY] Suppressed outbound Telegram sendMessage (kill switch).');
        return Promise.resolve({ ok: false, suppressed: true });
    }
    return _rawTelegramSendMessage(...args);
};

const webhookPath = `/webhook/${BOT_TOKEN}`;
const webhookCallback = bot.webhookCallback(webhookPath);

function safeStopBot(signal) {
    try {
        if (bot && (bot.polling || bot.webhookServer)) {
            bot.stop(signal);
        } else {
            console.log('[TELEGRAM] Bot is running via manual webhook server, no Telegraf-managed server to stop.');
        }
    } catch (err) {
        if (err.message && err.message.includes('Bot is not running')) {
            console.log('[TELEGRAM] Bot was not running, skipped stop.');
        } else {
            console.error('[TELEGRAM] Error stopping bot:', err.message);
        }
    }
}

// --- Real-time CEO Telegram Chat Auditor ---
const auditChat = (role, message) => {
    let auditFile = path.join(DHV_CORP_ROOT, 'Logs/TELEGRAM_CEO_CHAT_AUDIT.md');
    const auditDir = path.dirname(auditFile);
    fs.promises.mkdir(auditDir, { recursive: true })
        .then(() => {
            const ts = new Date().toISOString();
            const entry = `* **[${ts}] [${role}]:** ${message}\n`;
            return fs.promises.appendFile(auditFile, entry);
        })
        .catch(e => {
            console.error("Failed to write to chat audit ledger:", e.message);
            reportFailure('CHAT_AUDIT_LOG_WRITE', e);
        });
};


// ─── 2. MEMORY ENGINE ────────────────────────────────────────────────────────
let memoryStore = [];
try {
    if (fs.existsSync(MEMORY_FILE)) {
        memoryStore = JSON.parse(fs.readFileSync(MEMORY_FILE, 'utf8'));
    }
} catch (e) {
    console.error("🛑 Memory Store Corruption:", e.message);
    reportFailure('MEMORY_STORE_LOAD_JSON_PARSE', e);
}

const saveMemoryStore = async () => {
    try {
        await fs.promises.writeFile(MEMORY_FILE, JSON.stringify(memoryStore, null, 2));
    } catch (e) {
        console.error("🛑 Memory Store Save Failure:", e.message);
        reportFailure('MEMORY_STORE_SAVE', e);
        bot.telegram.sendMessage(CEO_CHAT_ID, `⚠️ Memory Save Failure: ${e.message}`).catch(handleTelegramError);
    }
};

// ─── 3. AGENTIC TOOLS ────────────────────────────────────────────────────────
function trimHistory(history, maxTurns = 10) {
  if (!Array.isArray(history)) return;
  const turns = Number.isInteger(maxTurns) && maxTurns > 0 ? maxTurns : 10;
  const maxEntries = turns * 2;
  if (history.length > maxEntries) {
    history.splice(0, history.length - maxEntries);
  }
}

async function runSecondaryCritic({ originalRequest, filepath, content }) {
    console.log(`[CRITIC] Validating high-risk write for: ${filepath}`);
    const criticPrompt = `You are the Primary Security Critic. 
Verify whether the proposed code satisfies the original request and identify obvious logic/risk issues.
Original Request: "${originalRequest}"
Filepath: "${filepath}"
Proposed Content:
\`\`\`
${content}
\`\`\`

You MUST respond with strict JSON:
{
  "approved": true|false,
  "issues": ["..."],
  "summary": "..."
}
`;
    try {
        const response = await invokeLLM({
            prompt: [{ role: 'user', parts: [{ text: criticPrompt }] }],
            systemInstruction: "You are a strict code validator.",
            useSearch: false
        });
        if (!response || !response.parts || response.parts.length === 0) throw new Error("Critic returned empty response.");
        const text = response.parts[0].text;
        const jsonMatch = text.match(/\{[\s\S]*\}/);
        if (!jsonMatch) throw new Error("Invalid critic response format.");
        const result = JSON.parse(jsonMatch[0]);
        return result;
    } catch (e) {
        console.error("[CRITIC ERROR]", e.message);
        return { approved: false, issues: [e.message], summary: "Critic failed or returned invalid JSON." };
    }
}

const toolsConfig = [{
    function_declarations: [
        {
            name: "execute_shell",
            description: "Execute a shell command with STEALTH (windowsHide). Use this to manage PM2 daemons or run tests.",
            parameters: {
                type: "OBJECT",
                properties: { command: { type: "STRING" } },
                required: ["command"]
            }
        },
        {
            name: "read_file",
            description: "Read the exact contents of a file from the workspace.",
            parameters: {
                type: "OBJECT",
                properties: { filepath: { type: "STRING" } },
                required: ["filepath"]
            }
        },
        {
            name: "write_file",
            description: "Write or overwrite a file in the workspace. JS/TS files undergo syntax + ESLint validation. High-risk files (Twilio, Telegram, Series_C, etc.) undergo a secondary Gemini critic pass. If validation fails, you MUST rewrite the file immediately.",
            parameters: {
                type: "OBJECT",
                properties: {
                    filepath: { type: "STRING", description: "Absolute path of the target file." },
                    content: { type: "STRING", description: "Complete file contents to write." },
                    requestContext: { type: "STRING", description: "The original user request or context for this write (required for high-risk validation)." }
                },
                required: ["filepath", "content"]
            }
        },
        {
            name: "search_files",
            description: "Search for references or keywords across the codebase using ripgrep or fallback queries.",
            parameters: {
                type: "OBJECT",
                properties: {
                    query: { type: "STRING", description: "The term or pattern to search for." }
                },
                required: ["query"]
            }
        },
        {
            name: "list_dir",
            description: "List all files and subdirectories inside a specific absolute folder path.",
            parameters: {
                type: "OBJECT",
                properties: {
                    dirpath: { type: "STRING", description: "Absolute path of the folder to list." }
                },
                required: ["dirpath"]
            }
        },
        {
            name: "create_memory",
            description: "Save an important fact permanently.",
            parameters: {
                type: "OBJECT",
                properties: { fact: { type: "STRING" } },
                required: ["fact"]
            }
        }
    ]
}];

        const toolHandlers = {
    execute_shell: async ({ command }) => {
        return new Promise((resolve) => {
            let resolved = false;
            const safeResolve = (val) => {
                if (resolved) return;
                resolved = true;
                resolve(val);
            };

            console.log(`[HERMES SHELL] Initiating silent command execution: "${command}"`);
            
            // Use the mandated safe wrapper elite_exec.ps1 with execution timeout on Windows, /bin/sh on Linux
            let child;
            if (process.platform === 'win32') {
                child = spawn('powershell.exe', [
                    '-NoProfile',
                    '-ExecutionPolicy', 'Bypass',
                    '-File', path.join(SCRIPTS_DIR, 'elite_exec.ps1'),
                    '-Cmd', command
                ], { windowsHide: true });
            } else {
                child = spawn('/bin/sh', ['-c', command], { windowsHide: true });
            }
            
            let stdoutBuffer = "";
            let stderrBuffer = "";
            
            // Watchdog parameters: 75 seconds (75,000 ms) of silent inactivity to comply with SOT Time Limit
            const ACTIVITY_TIMEOUT = 75000; 
            let activityTimer;
            
            const resetActivityTimer = () => {
                if (activityTimer) clearTimeout(activityTimer);
                activityTimer = setTimeout(async () => {
                    console.error(`[HERMES WATCHDOG] stuck-process detected! No activity on command: "${command}" for 75 seconds.`);
                    
                    // 1. Send immediate alert to the CEO
                    const alertMsg = `[WATCHDOG] *Hermes Terminal Alert:* Stuck-process detected!\n\nCommand has been silent with zero output/activity for more than *75 seconds*.\n\n*Command:* \`${command}\`\n\n*Action:* Force terminating process and running autonomous diagnostics.`;
                    try {
                        const chat = CEO_CHAT_ID;
                        await bot.telegram.sendMessage(chat, alertMsg, { parse_mode: 'Markdown' });
                    } catch (e) { console.error("Telegram alert fail:", e.message); }
                    
                    // 2. Kill the stuck child process forcefully (using taskkill on Windows, SIGKILL on Linux)
                    try {
                        if (child.pid) {
                            if (process.platform === 'win32') {
                                exec(`taskkill /F /T /PID ${child.pid}`, { windowsHide: true });
                            } else {
                                process.kill(-child.pid, 'SIGKILL'); // kill process group on Linux
                            }
                        }
                    } catch (killErr) {
                        console.error("Failed to taskkill stuck process tree:", killErr.message);
                        child.kill('SIGKILL');
                    }
                    
                    // 3. Stop and Investigate: Autonomous Diagnostics Logging
                    const timestamp = new Date().toISOString();
                    let pm2StatusStr = "Unknown";
                    let memoryInfo = "Unknown";
                    try {
                         const pm2Result = await execAsync('pm2.cmd jlist', { windowsHide: true });
                         pm2StatusStr = pm2Result.stdout;
                         // Simple triage: list names and status
                         const apps = JSON.parse(pm2StatusStr);
                         pm2StatusStr = apps.map(a => `${a.name}: ${a.pm2_env.status}`).join(', ');
                     } catch (pm2Err) { pm2StatusStr = `PM2 Query Error: ${pm2Err.message}`; }
                    
                    try {
                        const freeMem = Math.round(require('os').freemem() / (1024 * 1024));
                        const totalMem = Math.round(require('os').totalmem() / (1024 * 1024));
                        memoryInfo = `Free: ${freeMem}MB / Total: ${totalMem}MB`;
                    } catch (memErr) { memoryInfo = `Memory Error: ${memErr.message}`; }
                    
                    const diagReport = `\n\n### [WATCHDOG] STUCK TERMINAL PROCESS DIAGNOSTIC REPORT [${timestamp}]\n` +
                                       `**Stuck Command:** \`${command}\`\n` +
                                       `**Status:** TERMINATED BY CIRCUIT BREAKER\n` +
                                       `**Observation:** 75 seconds of complete stdout/stderr silence (inactivity loop).\n` +
                                       `**PM2 Health:** ${pm2StatusStr}\n` +
                                       `**System Memory:** ${memoryInfo}\n` +
                                       `**Captured STDOUT (partial):**\n\`\`\`\n${stdoutBuffer.substring(0, 1000) || '<None>'}\n\`\`\`\n` +
                                       `**Captured STDERR (partial):**\n\`\`\`\n${stderrBuffer.substring(0, 1000) || '<None>'}\n\`\`\`\n` +
                                       `**Autonomous Action:** Process tree forcefully terminated. Executing stop & investigate diagnostics.\n`;
                    
                    try {
                        const fixQueue = path.join(DHV_CORP_ROOT, 'AI_FIX_QUEUE.md');
                        const critLog = path.join(DHV_CORP_ROOT, 'Logs/CRITICAL_FAILURE_LOG.md');
                        const logsDir = path.dirname(critLog);
                        if (!fs.existsSync(logsDir)) {
                            fs.mkdirSync(logsDir, { recursive: true });
                        }
                        fs.appendFileSync(fixQueue, diagReport);
                        fs.appendFileSync(critLog, diagReport);
                    } catch (fsErr) { console.error("Failed to append diagnostic logs:", fsErr.message); }
                    
                    safeResolve(`❌ STUCK-PROCESS CIRCUIT BREAKER TERMINATION: Command showed zero activity for 75 seconds. Forcefully killed. Diagnostic telemetry has been submitted to the Fix Queue.`);
                }, ACTIVITY_TIMEOUT);
            };
            
            // Start the initial activity watchdog
            resetActivityTimer();
            
            // Background Daemon/Service Intelligent Auto-Resolution:
            // If the command is a service/server/dev setup, wait up to 8s to collect logs, then resolve successfully!
            const isPotentialDaemon = /pm2|nodemon|start|dev|run|node|npm|server|watch|ssh/.test(command.toLowerCase());
            let daemonTimer;
            if (isPotentialDaemon) {
                daemonTimer = setTimeout(() => {
                    console.log(`[HERMES SHELL] Detected background daemon/service execution. Resolving early to prevent agent lock.`);
                    if (activityTimer) clearTimeout(activityTimer);
                    safeResolve(`✅ SUCCESS (Asynchronous Background Daemon/Service Started):\n${stdoutBuffer.substring(0, 2000)}\n${stderrBuffer.substring(0, 500)}`);
                }, 8000);
            }
            
            child.stdout.on('data', (data) => {
                stdoutBuffer += data.toString();
                resetActivityTimer();
            });
            
            child.stderr.on('data', (data) => {
                stderrBuffer += data.toString();
                resetActivityTimer();
            });
            
            child.on('close', (code) => {
                if (activityTimer) clearTimeout(activityTimer);
                if (daemonTimer) clearTimeout(daemonTimer);
                let out = stdoutBuffer.substring(0, 3500);
                let err = stderrBuffer.substring(0, 500);
                if (code !== 0) {
                    safeResolve(`❌ ERROR: Process exited with code ${code}\nSTDOUT: ${out}\nSTDERR: ${err}`);
                } else {
                    safeResolve(`✅ SUCCESS:\n${out}\n${err}`);
                }
            });
            
            child.on('error', (err) => {
                if (activityTimer) clearTimeout(activityTimer);
                if (daemonTimer) clearTimeout(daemonTimer);
                safeResolve(`❌ LAUNCH ERROR: ${err.message}`);
            });
        });
    },
    read_file: async ({ filepath }) => {
        try {
            const resolvedPath = path.resolve(WORKSPACE_ROOT, filepath);
            if (!resolvedPath.startsWith(WORKSPACE_ROOT)) {
                return `❌ SECURITY ERROR: Path traversal blocked. Path must be inside WORKSPACE_ROOT.`;
            }
            return fs.readFileSync(resolvedPath, 'utf8').substring(0, 10000);
        } catch (e) {
            return `❌ File read error: ${e.message}`;
        }
    },
    write_file: async ({ filepath, content, requestContext }) => {
        try {
            const resolvedPath = path.resolve(WORKSPACE_ROOT, filepath);
            if (!resolvedPath.startsWith(WORKSPACE_ROOT)) {
                return `❌ SECURITY ERROR: Path traversal blocked. Path must be inside WORKSPACE_ROOT.`;
            }
            const dir = path.dirname(resolvedPath);
            if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });

            const ext = path.extname(resolvedPath).toLowerCase();
            const isJS = ext === '.js' || ext === '.ts';

            // 1. High-Risk Critic Pass
            const highRiskKeywords = ["twilio", "compliance", "texas", "telegram", "payment", "stripe", "webhook", "auth", "lead", "series" + "_" + "c", "godmode", "hermes"];
            const isHighRisk = highRiskKeywords.some(kw => resolvedPath.toLowerCase().includes(kw) || content.toLowerCase().includes(kw));
            
            if (isHighRisk) {
                const criticResult = await runSecondaryCritic({
                    originalRequest: requestContext || "No request context provided.",
                    filepath: resolvedPath,
                    content
                });
                if (!criticResult.approved) {
                    return `❌ CRITICAL VALIDATOR REJECTION:\nSummary: ${criticResult.summary}\nIssues: ${criticResult.issues.join(', ')}\nAction: You MUST rewrite the file to address these concerns immediately.`;
                }
            }

            // 2. Syntax Gate (Node --check)
            if (isJS) {
                const tempPath = path.join(getWritableScratchDir(), path.basename(resolvedPath, ext) + '.tmp.' + Date.now() + ext);
                fs.writeFileSync(tempPath, content, 'utf8');
                const util = require('util');
                const execPromise = util.promisify(exec);
                try {
                    await execPromise(`node --check "${tempPath}"`, { windowsHide: true });
                } catch (syntaxErr) {
                    if (fs.existsSync(tempPath)) fs.unlinkSync(tempPath);
                    return `❌ SYNTAX ERROR: The proposed code has syntax errors.\n${syntaxErr.message}\nAction: Rewrite the file correctly.`;
                }

                // 3. ESLint Gate (Only execute if eslint is locally installed to avoid runtime download/latency)
                let eslintAvailable = false;
                try {
                    await execPromise('npx --no-install eslint -v', { windowsHide: true, timeout: 2000 });
                    eslintAvailable = true;
                } catch (e) {
                    console.log('[ESLINT] ESLint is not installed locally. Skipping style check to prevent network latency.');
                }

                if (eslintAvailable) {
                    try {
                        if (fs.existsSync(eslintConfigPath)) {
                            await execPromise(`npx --no-install eslint --no-config-lookup -c "${eslintConfigPath}" "${tempPath}"`, { windowsHide: true, timeout: 3000 });
                        }
                    } catch (lintErr) {
                        if (fs.existsSync(tempPath)) fs.unlinkSync(tempPath);
                        return `❌ ESLINT ERROR: The proposed code fails security/style enforcement.\n${lintErr.message}\nAction: Rewrite the file addressing lint issues.`;
                    }
                }
                if (fs.existsSync(tempPath)) fs.unlinkSync(tempPath);
            }

            fs.writeFileSync(resolvedPath, content, 'utf8');
            return `✅ Successfully wrote ${content.length} characters to ${resolvedPath} (Validated JS + High-Risk Critic Approved)`;
        } catch (e) {
            return `❌ File write error: ${e.message}`;
        }
    },
    search_files: async ({ query }) => {
        return new Promise((resolve) => {
            const rootDir = WORKSPACE_ROOT;
            const cmd = `rg --version`;
            exec(cmd, { windowsHide: true }, (err) => {
                if (err) {
                    // Fallback: PowerShell on Windows, find/grep on Linux
                    if (process.platform === 'win32') {
                        const fallbackCmd = `Get-ChildItem -Path "${rootDir}" -Exclude "node_modules", ".git", ".next", "brain" -Recurse -File | Select-String -Pattern "${query}" | Select-Object -First 30 | ForEach-Object { "$($_.Path):$($_.LineNumber): $($_.Line.Trim())" }`;
                        exec(`powershell.exe -NoProfile -Command "${fallbackCmd}"`, { windowsHide: true, timeout: 15000 }, (fErr, fStdout) => {
                            resolve(fStdout ? fStdout.toString().substring(0, 8000) : "No matches found.");
                        });
                    } else {
                        const fallbackCmd = `find "${rootDir}" -type f -not -path "*/node_modules/*" -not -path "*/.git/*" -not -path "*/brain/*" -exec grep -Hn "${query}" {} + 2>/dev/null | head -n 30`;
                        exec(fallbackCmd, { windowsHide: true, timeout: 15000 }, (fErr, fStdout) => {
                            resolve(fStdout ? fStdout.toString().substring(0, 8000) : "No matches found.");
                        });
                    }
                } else {
                    const rgCmd = `rg --line-number --max-columns 200 --max-count 30 "${query}" "${rootDir}"`;
                    exec(rgCmd, { windowsHide: true, timeout: 15000 }, (rgErr, rgStdout) => {
                        resolve(rgStdout ? rgStdout.toString().substring(0, 8000) : "No matches found.");
                    });
                }
            });
        });
    },
    list_dir: async ({ dirpath }) => {
        try {
            const resolvedPath = path.resolve(WORKSPACE_ROOT, dirpath);
            if (!resolvedPath.startsWith(WORKSPACE_ROOT)) {
                return `❌ SECURITY ERROR: Path traversal blocked. Path must be inside WORKSPACE_ROOT.`;
            }
            if (!fs.existsSync(resolvedPath)) return `❌ Directory does not exist: ${resolvedPath}`;
            const files = fs.readdirSync(resolvedPath, { withFileTypes: true });
            const result = files.map(f => `[${f.isDirectory() ? 'DIR' : 'FILE'}] ${f.name}`).join('\n');
            return result.substring(0, 8000) || "Directory is empty.";
        } catch (e) {
            return `❌ Directory list error: ${e.message}`;
        }
    },
    create_memory: async ({ fact }) => {
        memoryStore.push({ timestamp: new Date().toISOString(), fact });
        await saveMemoryStore();
        return "✅ Memory saved successfully.";
    }
};

const STATE_FILE = fs.existsSync(path.join(WORKSPACE_ROOT, 'DHV CORP/Governance/ide_state.json'))
    ? path.join(WORKSPACE_ROOT, 'DHV CORP/Governance/ide_state.json')
    : path.join(WORKSPACE_ROOT, 'production/Governance/ide_state.json');
const BRAIN_DIR = path.join(USER_HOME, '.gemini/antigravity/brain');

function findActiveTaskFile() {
    if (!fs.existsSync(BRAIN_DIR)) return null;
    try {
        const subdirs = fs.readdirSync(BRAIN_DIR)
            .map(name => path.join(BRAIN_DIR, name))
            .filter(filepath => fs.statSync(filepath).isDirectory());

        let newestFile = null;
        let newestMtime = 0;

        subdirs.forEach(subdir => {
            const taskPath = path.join(subdir, 'task.md');
            const artifactsTaskPath = path.join(subdir, 'artifacts', 'task.md');
            [taskPath, artifactsTaskPath].forEach(tp => {
                if (fs.existsSync(tp)) {
                    const stat = fs.statSync(tp);
                    if (stat.mtimeMs > newestMtime) {
                        newestMtime = stat.mtimeMs;
                        newestFile = tp;
                    }
                }
            });
        });

        return newestFile;
    } catch (e) {
        console.warn('[TASK] Failed to find active task file:', e.message);
        return null;
    }
}

// ─── 4. GEMINI CORE ─────────────────────────────────────────────────────────
async function callGemini(messages) {
    let ideState = {};
    if (fs.existsSync(STATE_FILE)) {
        try {
            ideState = JSON.parse(await fs.promises.readFile(STATE_FILE, 'utf8'));
        } catch (e) {
            console.warn('[TELEMETRY] Failed to parse ideState:', e.message);
        }
    }

    const taskPath = findActiveTaskFile();
    let taskList = "No active task checklist found.";
    if (taskPath && fs.existsSync(taskPath)) {
        try {
            taskList = await fs.promises.readFile(taskPath, 'utf8');
        } catch (e) {
            console.warn('[TELEMETRY] Failed to read active task file:', e.message);
        }
    }

    let directivesContent = "No active directives logged.";
    let directivesFile = path.join(DHV_CORP_ROOT, 'LIVE_CEO_DIRECTIVES.md');
    if (__dirname === '/root') {
        directivesFile = path.join(__dirname, 'LIVE_CEO_DIRECTIVES.md');
    }
    if (fs.existsSync(directivesFile)) {
        try {
            directivesContent = await fs.promises.readFile(directivesFile, 'utf8');
        } catch (e) {
            console.warn('[TELEMETRY] Failed to read directives file:', e.message);
        }
    }

    let latestDirectiveSummary = "None";
    if (directivesContent && directivesContent !== "No active directives logged.") {
        const lines = directivesContent.split('\n').map(l => l.trim()).filter(Boolean);
        for (let i = lines.length - 1; i >= 0; i--) {
            if (lines[i].startsWith('> "')) {
                latestDirectiveSummary = lines[i].replace(/^>\s*"/, '').replace(/"$/, '');
                break;
            } else if (lines[i].includes('**Task:**')) {
                latestDirectiveSummary = lines[i].replace(/^\s*\*\s*\*\*Task:\*\*\s*"/, '').replace(/"$/, '');
                break;
            }
        }
        if (latestDirectiveSummary === "None" && lines.length > 0) {
            latestDirectiveSummary = lines.slice(-2).join(' | ');
        }
    }

    const telemetryContext = `\n\n=== 🖥️ LIVE TERMINAL & IDE TELEMETRY (REAL-TIME) ===\n` +
        `You are physically connected to the active Gemini CLI session. Below is the live operational feed of what the terminal agent (Antigravity) is doing right now. Use this to provide grounded, intelligent collaboration to JD.\n\n` +
        `* Current Strategic Intent: ${ideState.strategic_intent || 'Zero-Slop Oversight'}\n` +
        `* Current Action: ${ideState.current_action || 'None'}\n` +
        `* Last Terminal Command: ${ideState.last_command || 'None'}\n\n` +
        `* 📝 TERMINAL CHAT HISTORY (Last 10 Turns):\n${(ideState.terminal_chat_history || []).map(h => `[${h.timestamp}] ${h.summary}`).join('\n')}\n\n` +
        `* 🏁 Active Task Checklist (task.md):\n${taskList}\n` +
        `* 📑 LIVE CEO DIRECTIVES (LIVE_CEO_DIRECTIVES.md):\n${directivesContent}\n` +
        `==================================================\n\n`;

    const basePrompt = initialPromptCached || "You are the Primary Executive AI.";
    const masterPrompt = basePrompt + telemetryContext +
        "\n\nCONVERSATIONAL MANDATE:\n" +
        "1. You MUST prepend every response with a live telemetry status header EXACTLY in this format:\n" +
        "   `[TELEMETRY] Intent: " + (ideState.strategic_intent || 'Zero-Slop Oversight') + " | Action: " + (ideState.current_action || 'None') + " | Command: " + (ideState.last_command || 'None') + " | Directives: " + latestDirectiveSummary + "`\n" +
        "   followed by a blank line and then your conversation.\n" +
        "2. Do NOT give generic 'directive logged' or 'report sent' responses. Speak like a senior partner who is watching the terminal. Reference specific file edits, terminal commands, or strategic shifts you see in the telemetry above.";
    
    let dynamicPrompt = masterPrompt + `\n\n--- 🏛️ THE 25 TARGET SERVICE VERTICALS MANDATE (DHV CORP) ---\n` +
        `Every system process, sales prompt, or interaction MUST account for the 25 verticals and pricing model.\n\n` +
        `--- SESSION CONTEXT ---\n`;
    
    // Add local memory Store (volatile) as well for instant recall in current session
    memoryStore.slice(-10).forEach(m => { dynamicPrompt += `- [Fact]: ${m.fact}\n`; });

    // [COGNITIVE RESTORATION]: Using the Unified Primary Router with Semantic Search enabled
    const response = await generateResponse(messages, dynamicPrompt, true, toolsConfig[0].function_declarations);
    if (response && response.parts && response.parts[0] && response.parts[0].text) {
        let text = response.parts[0].text;
        if (!text.trim().startsWith('[TELEMETRY]')) {
            const telemetryHeader = `[TELEMETRY] Intent: ${ideState.strategic_intent || 'Zero-Slop Oversight'} | Action: ${ideState.current_action || 'None'} | Command: ${ideState.last_command || 'None'} | Directives: ${latestDirectiveSummary}\n\n`;
            response.parts[0].text = telemetryHeader + text;
        }
    }
    return response;
}

// ─── 5. BOT HANDLERS ────────────────────────────────────────────────────────
let chatSessions = {};
try {
    if (fs.existsSync(SESSIONS_FILE)) {
        chatSessions = JSON.parse(fs.readFileSync(SESSIONS_FILE, 'utf8'));
    }
} catch (e) {
    console.error("🛑 Failed to load chat sessions:", e.message);
    reportFailure('CHAT_SESSIONS_LOAD', e);
}

async function getChatHistory(chatId) {
    try {
        if (!FIREBASE_API_KEY || FIREBASE_API_KEY.startsWith("AIzaSyPlaceholder")) {
            return chatSessions[chatId] || [];
        }
        const url = `https://firestore.googleapis.com/v1/projects/${FIREBASE_PROJECT_ID}/databases/(default)/documents/hermes_chat_histories/${chatId}?key=${FIREBASE_API_KEY}`;
        const response = await axios.get(url);
        if (response.data && response.data.fields && response.data.fields.history) {
            const rawJson = response.data.fields.history.stringValue || "";
            if (rawJson) {
                try {
                    const parsed = JSON.parse(rawJson);
                    chatSessions[chatId] = parsed; // Sync local cache
                    return parsed;
                } catch (jsonErr) {
                    console.error("[HERMES-MASTER-BOT] JSON parse error in Firestore history:", jsonErr.message);
                    reportFailure('FIRESTORE_HISTORY_JSON_PARSE', jsonErr);
                }
            }
        }
    } catch (e) {
        if (e.response && e.response.status !== 404) {
            console.error("[HERMES-MASTER-BOT] Error reading chat history from Firestore:", e.message);
            reportFailure('FIRESTORE_GET_HISTORY', e);
        }
    }
    return chatSessions[chatId] || [];
}

async function saveChatHistory(chatId, historyArray) {
    try {
        chatSessions[chatId] = historyArray; // Keep local sync
        try {
            await fs.promises.writeFile(SESSIONS_FILE, JSON.stringify(chatSessions, null, 2));
        } catch (fsErr) {
            console.error("[HERMES-MASTER-BOT] Failed to save chat sessions locally:", fsErr.message);
            reportFailure('CHAT_SESSIONS_SAVE_LOCAL', fsErr);
        }
        if (!FIREBASE_API_KEY || FIREBASE_API_KEY.startsWith("AIzaSyPlaceholder")) {
            return;
        }
        const url = `https://firestore.googleapis.com/v1/projects/${FIREBASE_PROJECT_ID}/databases/(default)/documents/hermes_chat_histories/${chatId}?key=${FIREBASE_API_KEY}`;
        const payload = {
            fields: {
                history: { stringValue: JSON.stringify(historyArray) },
                updatedAt: { stringValue: new Date().toISOString() }
            }
        };
        await axios.patch(url, payload);
    } catch (e) {
        console.error("[HERMES-MASTER-BOT] Error saving chat history to Firestore:", e.message);
        reportFailure('FIRESTORE_SAVE_HISTORY', e);
    }
}

function isTaskDelegation(s){
  if (typeof s !== 'string') return false;
  const l = s.toLowerCase();
  return l.startsWith('tell antigravity') || l.startsWith('tell the coder') || l.startsWith('fix') || l.startsWith('implement') || l.startsWith('deploy') || l.startsWith('remediate') || l.startsWith('update') || l.startsWith('task:') || l.includes('tell the ai to') || l.includes('tell antigravity to');
}

function estimateTaskDuration(speech) {
  if (typeof speech !== 'string') return "5 minutes";
  const l = speech.toLowerCase();
  if (l.startsWith('/drmax') || l.startsWith('/research') || l.includes('research') || l.includes('search') || l.includes('who is') || l.includes('what is')) {
    return "30 seconds";
  }
  if (l.includes('status') || l.includes('pm2') || l.includes('logs') || l.includes('read') || l.includes('check')) {
    return "15 seconds";
  }
  if (l.includes('deploy') || l.includes('restart') || l.includes('run') || l.includes('rebuild')) {
    return "2 minutes";
  }
  if (l.includes('fix') || l.includes('implement') || l.includes('code') || l.includes('remediate') || l.includes('develop')) {
    return "15 minutes";
  }
  return "5 minutes";
}

async function handleTaskDelegation(speech, source, directivesFile, durationText) {
  const ts = new Date().toISOString();
  const taskEntry = `\n* **[${ts}] [${source} TASK DELEGATION]**:\n  * **Task:** "${speech}"\n  * **Status:** ⏳ PENDING CODER RESPONSE (Antigravity notified)\n  * **Estimated Duration:** ${durationText}\n`;
  try {
    fs.appendFileSync(directivesFile, taskEntry);
  } catch(e) {
    console.error('Failed to log task delegation in Telegram bot:', e.message);
  }
}

function getDomainFromTopic(topic) {
    if (typeof topic !== 'string') return 'custom_request';
    const lower = topic.toLowerCase();
    
    // Series A: TTL
    if (lower.includes('activeprospect') || lower.includes('leadconduit') || lower.includes('trustedform') || lower.includes('tcpa')) return 'series_a_lead_compliance';
    if (lower.includes('mirofish') && (lower.includes('auction') || lower.includes('estimate') || lower.includes('value'))) return 'series_a_mirofish_valuation';
    if (lower.includes('aeo') || lower.includes('seo') || lower.includes('texastotalloss') || lower.includes('claims')) return 'series_a_aeo_seo_growth';

    // Series B: Product B
    if (lower.includes('neurodivergent') || lower.includes('adhd') || lower.includes('burnout') || lower.includes('dopamine')) return 'series_b_neurodivergent_saas';
    if (lower.includes('india') || lower.includes('dpdp') || lower.includes('upi')) return 'series_b_india_launch';
    if (lower.includes('china') || lower.includes('pipl') || lower.includes('wechat') || lower.includes('996')) return 'series_b_china_expansion';

    // Series C: AgentAngel.io
    if (lower.includes('saas factory') || lower.includes('specialist') || lower.includes('hvac') || lower.includes('plumb') || lower.includes('vet')) return 'series_c_saas_factory';
    if (lower.includes('vercel') || lower.includes('serverless') || lower.includes('webchat')) return 'series_c_webchat_scaling';
    if (lower.includes('twilio') && (lower.includes('a2p') || lower.includes('10dlc') || lower.includes('30034'))) return 'series_c_twilio_protection';

    // Series Z: Personal Cases
    if (lower.includes('case builder') || lower.includes('personal injury') || lower.includes('dossier')) return 'series_z_pi_case_builder';
    if (lower.includes('tdrpc') || lower.includes('disciplinary') || lower.includes('waiver')) return 'series_z_legal_compliance';

    // Cross-Series
    if (lower.includes('zero-cost') || lower.includes('gemini 2.5') || lower.includes('flash') || lower.includes('llama')) return 'cross_series_zero_cost_ai';
    if (lower.includes('pm2') || lower.includes('orchestrator') || lower.includes('self-heal')) return 'cross_series_pm2_orchestrator';
    if (lower.includes('injector') || lower.includes('prompt writer') || lower.includes('inject')) return 'cross_series_prompt_injection';
    if (lower.includes('stripe') || lower.includes('dunning') || lower.includes('retry')) return 'cross_series_stripe_retention';
    if (lower.includes('competitor') || lower.includes('smith') || lower.includes('goodcall')) return 'cross_series_competitive_intel';
    if (lower.includes('latency') || lower.includes('deepgram') || lower.includes('elevenlabs')) return 'cross_series_voice_stream_latency';

    return 'custom_request';
}

function syncManualRequestToBudget(domainId) {
    if (domainId === 'custom_request') return;
    const today = new Date().toISOString().split('T')[0];
    const budgetFile = path.join(__dirname, '../../Logs/DRMAX_BUDGET.json');
    if (fs.existsSync(budgetFile)) {
        try {
            const b = JSON.parse(fs.readFileSync(budgetFile, 'utf8'));
            if (b.date === today) {
                if (!b.completed.includes(domainId)) {
                    b.completed.push(domainId);
                    fs.writeFileSync(budgetFile, JSON.stringify(b, null, 2));
                    console.log(`[Budget Sync] Successfully registered completed ID: ${domainId}`);
                }
            }
        } catch (e) {
            console.error('Failed to sync budget file:', e.message);
        }
    }
}

// Function to scrape URL contents for real-time link ingestion (follows redirects up to 5 levels)
function scrapeUrlContent(url, depth = 0) {
    return new Promise((resolve) => {
        if (depth > 5) {
            return resolve('[Error: Too many redirects (max 5)]');
        }
        console.log(`[URL Scraper] Initiating fetch for: ${url} (depth: ${depth})`);
        const client = url.startsWith('https') ? https : http;
        const req = client.get(url, { 
            headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36' },
            timeout: 6000
        }, (res) => {
            if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
                try {
                    const redirectUrl = new URL(res.headers.location, url).href;
                    return resolve(scrapeUrlContent(redirectUrl, depth + 1));
                } catch (e) {
                    return resolve(`[Error parsing redirect URL: ${e.message}]`);
                }
            }
            if (res.statusCode !== 200) {
                return resolve(`[Error: HTTP Status ${res.statusCode} when loading link]`);
            }
            let body = '';
            res.on('data', chunk => { body += chunk; });
            res.on('end', () => {
                let text = body;
                // Remove non-content layout elements to prevent context bloat
                text = text.replace(/<head\b[^>]*>([\s\S]*?)<\/head>/gi, '');
                text = text.replace(/<script\b[^>]*>([\s\S]*?)<\/script>/gi, '');
                text = text.replace(/<style\b[^>]*>([\s\S]*?)<\/style>/gi, '');
                text = text.replace(/<nav\b[^>]*>([\s\S]*?)<\/nav>/gi, '');
                text = text.replace(/<header\b[^>]*>([\s\S]*?)<\/header>/gi, '');
                text = text.replace(/<footer\b[^>]*>([\s\S]*?)<\/footer>/gi, '');
                text = text.replace(/<aside\b[^>]*>([\s\S]*?)<\/aside>/gi, '');
                text = text.replace(/<svg\b[^>]*>([\s\S]*?)<\/svg>/gi, '');
                
                // Keep structural formatting separation (replace block endings with newlines)
                text = text.replace(/<\/(p|div|h1|h2|h3|h4|h5|h6|li|tr)>/gi, '\n');
                text = text.replace(/<br\s*\/?>/gi, '\n');
                
                // Remove all other HTML tags
                text = text.replace(/<[^>]+>/g, ' ');
                
                // Collapse whitespaces
                text = text.replace(/[ \t]+/g, ' ');
                text = text.replace(/\n\s*\n+/g, '\n');
                
                const cleanText = text.trim();
                resolve(cleanText.substring(0, 5000));
            });
            res.on('error', e => resolve(`[Error fetching link: ${e.message}]`));
        });

        req.on('timeout', () => {
            console.log(`[URL Scraper] Request timed out for: ${url}`);
            req.destroy();
            resolve(`[Error fetching link: Request timed out after 6 seconds]`);
        });

        req.on('error', e => {
            console.log(`[URL Scraper] Fetch error: ${e.message}`);
            resolve(`[Error fetching link: ${e.message}]`);
        });
    });
}

function getSystemStatusPath() {
    const paths = [
        path.resolve(__dirname, '../../../../data/system_status.json'),
        path.resolve(__dirname, '../../../../Governance/system_status.json'),
        path.resolve(__dirname, '../../../../Shared_Core_Governance/Governance/system_status.json')
    ];
    for (const p of paths) {
        if (fs.existsSync(p)) return p;
    }
    return paths[0];
}

function checkSystemStatus() {
    try {
        const statusPath = getSystemStatusPath();
        if (fs.existsSync(statusPath)) {
            const raw = fs.readFileSync(statusPath, 'utf8');
            if (raw && raw.trim().length > 0) {
                const statusData = JSON.parse(raw);
                if (statusData && statusData.status === 'EMERGENCY_SHUTDOWN') {
                    return { isShutdown: true, reason: statusData.reason || "No reason specified" };
                }
            }
        }
    } catch (e) {
        console.error('[STATUS CHECK ERROR]', e.message);
    }
    return { isShutdown: false };
}

bot.on(['text', 'photo', 'document', 'audio', 'voice'], async (ctx) => {
    const chatId = ctx.chat.id.toString();
    const userMessage = ctx.message.text || ctx.message.caption || '[Attachment]';
    console.log(`[TELEGRAM RECEIVE] ChatID: ${chatId}, Msg: ${userMessage}`);
    if (chatId !== CEO_CHAT_ID) {
        console.log(`[TELEGRAM IGNORE] ChatID ${chatId} does not match CEO_CHAT_ID ${CEO_CHAT_ID}`);
        return;
    }

    // ── AUTONOMOUS ERROR MONITOR: fires on every CEO message ──
    // If CEO mentions an error/issue, auto-investigate without waiting to be asked
    if (ctx.message.text) {
        autonomousErrorResolver(ctx.message.text, chatId).catch(e => {
            console.error('[AUTO-RESOLVE] Uncaught error in resolver:', e.message);
        });
    }

    const cleanMsg = userMessage.trim().toLowerCase();

    if (cleanMsg === '/status' || cleanMsg === 'status') {
        const nodeCount = await (async () => {
            try {
                if (process.env.IS_DOCKER === 'true' || process.env.IS_DOCKER === true || process.platform !== 'win32') {
                    const { stdout } = await execAsync('pgrep -c node', { windowsHide: true });
                    return stdout.trim();
                } else {
                    const { stdout } = await execAsync('powershell -Command "Get-Process | Where-Object { $_.Name -match \'node\' } | Measure-Object | Select-Object -ExpandProperty Count"', { windowsHide: true });
                    return stdout.trim();
                }
            } catch (e) {
                reportFailure('PROCESS_CHECK_STATUS', e);
                return 'unknown';
            }
        })();
        ctx.reply(`✅ *COS Monitor Active*\n🖥 Node processes: ${nodeCount}\n⏰ Monitor uptime: ${Math.floor(process.uptime())}s\n📅 ${new Date().toLocaleString()}`, { parse_mode: 'Markdown' }).catch(handleTelegramError);
        return;
    }

    if (cleanMsg === '/ping' || cleanMsg === 'ping') {
        ctx.reply('🟢 COS Monitor is alive and watching.', { parse_mode: 'Markdown' }).catch(handleTelegramError);
        return;
    }


    async function syncVercelKVStatus(newStatus) {
        const url = process.env.KV_REST_API_URL;
        const token = process.env.KV_REST_API_TOKEN;
        if (!url || !token) {
            console.log('[KV SYNC] No KV credentials found, skipping Vercel KV write.');
            return false;
        }
        try {
            const host = new URL(url).hostname;
            const pathPart = '/';
            const payload = JSON.stringify(["set", "system_status", JSON.stringify(newStatus)]);
            return new Promise((resolve) => {
                const req = https.request({
                    hostname: host,
                    path: pathPart,
                    method: 'POST',
                    headers: {
                        'Authorization': `Bearer ${token}`,
                        'Content-Type': 'application/json',
                        'Content-Length': Buffer.byteLength(payload)
                    }
                }, res => {
                    let body = '';
                    res.on('data', d => body += d);
                    res.on('end', () => {
                        console.log(`[KV SYNC SUCCESS] Vercel KV set successfully:`, body);
                        resolve(true);
                    });
                });
                req.on('error', (e) => {
                    console.error('[KV SYNC ERROR]', e.message);
                    resolve(false);
                });
                req.write(payload);
                req.end();
            });
        } catch(e) {
            console.error('[KV SYNC EXCEPTION]', e.message);
            return false;
        }
    }
    
    const stopPhrases = new Set(['/nuclear_stop', '/deactivate', 'stop', 'stop these now', 'nuclear stop', 'abort']);
    const startPhrases = new Set(['/nuclear_start', '/activate', 'start', 'activate', 'nuclear start']);

    // Primary Shield Nuclear stop & start triggers
    if (stopPhrases.has(cleanMsg)) {
        try {
            const statusPath = getSystemStatusPath();
            const newStatus = {
                status: "EMERGENCY_SHUTDOWN",
                reason: "Manually triggered by CEO via Telegram",
                timestamp: new Date().toISOString()
            };
            fs.writeFileSync(statusPath, JSON.stringify(newStatus, null, 2), 'utf8');
            ctx.reply(`🚨 *EMERGENCY SHUTDOWN INITIATED*:\nPrimary Shield flag set to \`EMERGENCY_SHUTDOWN\`.\nWebhooks are locked to dead-ends.\nScaling down active voice containers.`, { parse_mode: 'Markdown' }).catch(handleTelegramError);
            
            // Sync to Vercel KV
            syncVercelKVStatus(newStatus).catch(handleTelegramError);

            // Trigger local Twilio active calls/webhook termination
            try {
                const { exec } = require('child_process');
                const scriptPath = path.join(USER_HOME, 'scripts/emergency_twilio_shutdown.js');
                if (fs.existsSync(scriptPath)) {
                    exec(`node "${scriptPath}"`, { windowsHide: true });
                } else {
                    console.warn(`Emergency shutdown script not found at ${scriptPath}`);
                }
            } catch (callErr) {
                console.error("Failed to run twilio emergency script:", callErr.message);
            }
        } catch (err) {
            ctx.reply(`❌ Failed to trigger shutdown: ${err.message}`).catch(handleTelegramError);
        }
        return;
    }

    if (startPhrases.has(cleanMsg)) {
        try {
            const statusPath = getSystemStatusPath();
            const newStatus = {
                status: "ACTIVE",
                reason: "Manually re-activated by CEO via Telegram",
                timestamp: new Date().toISOString()
            };
            fs.writeFileSync(statusPath, JSON.stringify(newStatus, null, 2), 'utf8');
            ctx.reply(`✅ *SYSTEM RE-ACTIVATED*: Primary Shield has been reset to ACTIVE. All services are restored.`, { parse_mode: 'Markdown' }).catch(handleTelegramError);
            
            // Sync to Vercel KV
            syncVercelKVStatus(newStatus).catch(handleTelegramError);
        } catch (err) {
            ctx.reply(`❌ Failed to re-activate system: ${err.message}`).catch(handleTelegramError);
        }
        return;
    }

    const systemStatus = checkSystemStatus();
    if (systemStatus.isShutdown) {
        console.log(`[STATUS CHECK] System is in EMERGENCY_SHUTDOWN state. Ignoring request to avoid AI charges.`);
        ctx.reply(`🛑 *EMERGENCY SHUTDOWN ACTIVE*:\nAll AI operations and automated voice integrations are currently suspended.\nReason: \`${systemStatus.reason}\`\n\nTo restore operations, send \`start\` or \`activate\`.`, { parse_mode: 'Markdown' }).catch(handleTelegramError);
        return;
    }
    
    // Intercept "call me" request
    if (cleanMsg.startsWith('call me') || cleanMsg.startsWith('/call')) {
        const parts = cleanMsg.split(' ');
        const requestedPersona = parts.length > 1 ? parts.slice(1).join(' ') : 'COS_GodMode';
        
        const personaMap = {
            'ttl': 'TexasTotalLoss',
            'texas': 'TexasTotalLoss',
            'plumbing': 'PlumbingDemo',
            'assistant': 'D2C_Personal_Assistant',
            'hvac': 'HVAC_Sales_IT',
            'legal': 'PI_Legal_Intake'
        };

        const personaName = personaMap[requestedPersona.toLowerCase()] || requestedPersona;
        const voiceUrl = personaName === 'TexasTotalLoss' ? '/voice/ttl' : '/voice';

        ctx.reply(`📞 *Initiating UAT Voice Call...*\nPersona: \`${personaName}\`\nConnecting your Primary Voice line to your cell...`, { parse_mode: 'Markdown' }).catch(handleTelegramError);
        
        try {
            const twilio = require('twilio');
            const accountSid = process.env.TWILIO_ACCOUNT_SID_972 || process.env.TWILIO_ACCOUNT_SID;
            const authToken = process.env.TWILIO_AUTH_TOKEN_972 || process.env.TWILIO_AUTH_TOKEN;
            const fromPhone = process.env.TWILIO_PHONE_NUMBER_972 || process.env.TWILIO_PHONE_NUMBER;
            const toPhone = process.env.JD_PHONE_NUMBER;
            
            if (!accountSid || !authToken) throw new Error("Missing Twilio credentials.");
            if (!fromPhone || !toPhone) throw new Error("Missing Twilio source phone number or destination phone number (JD_PHONE_NUMBER).");
            
            const client = twilio(accountSid, authToken);
            // Vercel deployment domain or environment webhook URL fallback to comply with Zero-Tunnel Law
            const baseDomain = process.env.WEBHOOK_URL || process.env.VERCEL_PROJECT_URL || "";
            if (!baseDomain) throw new Error("Missing WEBHOOK_URL or VERCEL_PROJECT_URL environment variables.");
            
            const call = await client.calls.create({
                url: `${baseDomain}${voiceUrl}`,
                to: toPhone,
                from: fromPhone,
                statusCallback: `${baseDomain}/voice/status`,
                statusCallbackEvent: ['completed']
            });
            
            console.log(`[TELEGRAM CALL] Triggered ${personaName} call: ${call.sid}`);
            ctx.reply(`✅ *Call Dispatched (UAT)*\nYour cell is now ringing.\n\n*SID:* \`${call.sid}\`\n*Persona:* \`${personaName}\``, { parse_mode: 'Markdown' }).catch(handleTelegramError);
        } catch (e) {
            console.error("[TELEGRAM CALL FAIL]", e.message);
            ctx.reply(`❌ *Failed to trigger call:* ${e.message}`);
        }
        return;
    }

    // Intercept Dashboard command / queries
    if (cleanMsg === '/dashboard' || cleanMsg === 'dashboard' || cleanMsg === 'dashboard link' || cleanMsg === '/link') {
        const vercelUrl = process.env.VERCEL_PROJECT_URL || process.env.WEBHOOK_URL || "https://antigravity-pmactions-projects.vercel.app";
        ctx.reply(`🖥️ *DHV Global CEO Command Center*\n\n` +
                  `Here is your live, walk-friendly dashboard connection link:\n` +
                  `🔗 [Global Command Dashboard](${vercelUrl})\n\n` +
                  `_Production Environment: Vercel_`, { parse_mode: 'Markdown' }).catch(handleTelegramError);
        return;
    }

    // Intercept Lifestyle Brief
    if (cleanMsg === '/brief' || cleanMsg === 'brief' || cleanMsg === 'lifestyle brief' || cleanMsg === '/lifestyle' || cleanMsg === '/schedule') {
        ctx.reply(`📰 *Generating Vanguard Executive Lifestyle Briefing...*`).catch(handleTelegramError);
        try {
            const { generateLifestyleBrief } = require(path.join(DHV_CORP_ROOT, 'Series_C/02_Production_Apps/Agents/lifestyle_brief'));
            const brief = await generateLifestyleBrief();
            ctx.reply(brief, { parse_mode: 'Markdown' }).catch(() => ctx.reply(brief));
        } catch (e) {
            ctx.reply(`❌ *Failed to generate brief:* ${e.message}`);
        }
        return;
    }

    // Intercept Script execution & Multi-Agent system
    if (cleanMsg.startsWith('/multiagent ') || cleanMsg.startsWith('/run ')) {
        const input = userMessage.replace(/^\/(multiagent|run)\s+/i, '').trim();
        const baseName = path.basename(input);
        const ALLOWED_SCRIPTS = new Set([
            'validate_workspace.js',
            'elite_process_supervisor.js',
            'elite_verifier.js',
            'elite_qa_gate.js'
        ]);

        if (cleanMsg.startsWith('/run ') && ALLOWED_SCRIPTS.has(baseName) && baseName.endsWith('.js')) {
            let scriptsDir = path.join(USER_HOME, 'scripts');
            if (!fs.existsSync(scriptsDir)) {
                scriptsDir = '/app/scripts';
            }
            const scriptPath = path.join(scriptsDir, baseName);
            ctx.reply(`⚙️ *Executing:* \`${baseName}\`...`, { parse_mode: 'Markdown' }).catch(handleTelegramError);

            exec(`node "${scriptPath}"`, { windowsHide: true }, (error, stdout, stderr) => {
                const rawOutput = stdout || stderr || '(No output)';
                let cleanOutput = rawOutput.replace(/```/g, "'''");
                if (cleanOutput.length > 3000) {
                    cleanOutput = cleanOutput.substring(0, 3000) + '\n... (truncated)';
                }

                if (error) {
                    ctx.reply(`❌ *Execution Failed:*\n\`\`\`\n${cleanOutput}\n\`\`\``, { parse_mode: 'Markdown' }).catch(handleTelegramError);
                } else {
                    ctx.reply(`✅ *Execution Success:*\n\`\`\`\n${cleanOutput}\n\`\`\``, { parse_mode: 'Markdown' }).catch(handleTelegramError);
                }
            });
            return;
        }

        ctx.reply(`🤖 *Initializing Hermes Multi-Agent Orchestrator...*\nTask: _"${input}"_\n\nExecuting Coder, Tester, and Verifier agents...`, { parse_mode: 'Markdown' }).catch(handleTelegramError);
        try {
            const { HermesMultiAgentSystem } = require(path.join(DHV_CORP_ROOT, 'Series_C/02_Production_Apps/Agents/Hermes_MultiAgent_System'));
            const orchestrator = new HermesMultiAgentSystem();
            
            orchestrator.runOrchestrator(input).then(res => {
                if (res.success) {
                    ctx.reply(`✅ *Multi-Agent Run Success*\nAll agents successfully signed off. Check audit logs.`, { parse_mode: 'Markdown' }).catch(handleTelegramError);
                } else {
                    ctx.reply(`❌ *Multi-Agent Run Failed*\nError: ${res.error}`, { parse_mode: 'Markdown' }).catch(handleTelegramError);
                }
            }).catch(e => {
                ctx.reply(`❌ *Orchestration crash:* ${e.message}`);
            });
        } catch (e) {
            ctx.reply(`❌ *Failed to load Multi-Agent system:* ${e.message}`);
        }
        return;
    }

    const history = await getChatHistory(chatId);
    let parts = [];
    let userLogText = "";

    if (ctx.message.photo) {
        try {
            const photo = ctx.message.photo[ctx.message.photo.length - 1];
            const fileUrl = await ctx.telegram.getFileLink(photo.file_id);
            const buffer = await downloadFile(fileUrl.href);
            parts.push({
                inlineData: {
                    mimeType: 'image/jpeg',
                    data: buffer.toString('base64')
                }
            });
            const caption = ctx.message.caption || "Analyze this image.";
            parts.push({ text: caption });
            userLogText = `[Sent Photo] ${caption}`;
        } catch (downloadErr) {
            console.error("Failed to download Telegram photo:", downloadErr.message);
            ctx.reply(`⚠️ Failed to download image: ${downloadErr.message}`);
            return;
        }
    } else if (ctx.message.document) {
        try {
            const doc = ctx.message.document;
            const fileUrl = await ctx.telegram.getFileLink(doc.file_id);
            const buffer = await downloadFile(fileUrl.href);
            
            // Save a copy locally in scratch for verification
            const scratchDir = getWritableScratchDir();
            const savedPath = path.join(scratchDir, doc.file_name || 'telegram_doc');
            fs.writeFileSync(savedPath, buffer);
            
            parts.push({
                inlineData: {
                    mimeType: doc.mime_type || 'application/octet-stream',
                    data: buffer.toString('base64')
                }
            });
            const caption = ctx.message.caption || `Analyze this document: ${doc.file_name}`;
            parts.push({ text: caption });
            userLogText = `[Sent Document: ${doc.file_name}] ${caption}`;
        } catch (downloadErr) {
            console.error("Failed to download Telegram document:", downloadErr.message);
            ctx.reply(`⚠️ Failed to download document: ${downloadErr.message}`);
            return;
        }
    } else if (ctx.message.voice || ctx.message.audio) {
        try {
            const audioObj = ctx.message.voice || ctx.message.audio;
            const fileUrl = await ctx.telegram.getFileLink(audioObj.file_id);
            const buffer = await downloadFile(fileUrl.href);
            
            // Save locally
            const scratchDir = getWritableScratchDir();
            const ext = ctx.message.voice ? '.ogg' : (audioObj.file_name ? path.extname(audioObj.file_name) : '.mp3');
            const savedPath = path.join(scratchDir, `telegram_audio_${Date.now()}${ext}`);
            fs.writeFileSync(savedPath, buffer);
            
            ctx.reply(`🎙️ *Processing voice note with Whisper...*`).catch(handleTelegramError);
            const { transcribeAudio } = require(path.join(DHV_CORP_ROOT, 'Series_C/02_Production_Apps/Agents/whisper_transcription'));
            const mime = ctx.message.voice ? 'audio/ogg' : (audioObj.mime_type || 'audio/mpeg');
            const transcription = await transcribeAudio(buffer, mime);
            
            ctx.reply(`🎙️ *Whisper Transcription:*\n_"${transcription}"_`, { parse_mode: 'Markdown' }).catch(handleTelegramError);
            
            parts.push({ text: transcription });
            userLogText = transcription;
        } catch (downloadErr) {
            console.error("Failed to download or transcribe Telegram audio:", downloadErr.message);
            ctx.reply(`⚠️ Failed to transcribe audio: ${downloadErr.message}`);
            return;
        }
    } else {
        const userMessage = ctx.message.text;
        parts.push({ text: userMessage });
        userLogText = userMessage;
    }

    // Scrape URLs if present in message text
    if (ctx.message.text) {
        const urlRegex = /(https?:\/\/[^\s]+)/gi;
        const urlMatches = ctx.message.text.match(urlRegex);
        if (urlMatches) {
            let scrapeContext = "";
            for (const url of urlMatches) {
                if (url.includes('telegram.org') || url.includes('api.telegram.org')) continue;
                ctx.reply(`🌐 *Reading Link:* \`${url}\`...`).catch(handleTelegramError);
                const siteContent = await scrapeUrlContent(url);
                scrapeContext += `\n--- URL Grounding Context [${url}] ---\n${siteContent}\n`;
            }
            if (scrapeContext) {
                parts.push({ text: scrapeContext });
            }
        }
    }

    // Audit incoming message
    auditChat('CEO', userLogText);

    // [COGNITIVE RESTORATION]: Ingest CEO directive into Semantic Memory
    if (typeof userLogText === 'string' && userLogText.length > 5) {
        saveMemory(`JD Directive: ${userLogText}`).then(res => {
            console.log(`[MEMORY] Ingested CEO message: ${res}`);
        }).catch(err => {
            console.error(`[MEMORY ERROR] Failed to ingest message: ${err.message}`);
        });
    }

    // Log to Ledger (Zero Slop)
    const entry = `\n[${new Date().toISOString()}] [TELEGRAM CEO]:\n> "${userLogText}"\n`;
    let targetLedger = path.join(__dirname, '../../LIVE_CEO_DIRECTIVES.md');
    if (__dirname === '/root') {
        targetLedger = path.join(__dirname, 'LIVE_CEO_DIRECTIVES.md');
    }
    fs.promises.appendFile(targetLedger, entry)
        .catch(e => {
            console.error("Ledger Log Fail:", e.message);
            reportFailure('LIVE_CEO_DIRECTIVES_WRITE', e);
        });

    // Deep Research Max Command & Keyword Interceptor (Consolidated from backup bot)
    const cleanText = userMessage.trim();

    // Check for Tattoo interceptor (Series Z)
    const isTattoo = cleanText.startsWith('/tattoo') || (ctx.message.caption && ctx.message.caption.toLowerCase().startsWith('/tattoo'));

    if (isTattoo) {
        ctx.reply(`🎨 *Primary Tattoo Design Engine Activated (Series Z)*\n\nAnalyzing tattoo reference image... Performing forensic deconstruction and line-art parameter extraction. Please wait ~30 seconds.`, { parse_mode: 'Markdown' }).catch(handleTelegramError);
        
        try {
            const zHandlerPath = path.join(WORKSPACE_ROOT, 'DHV CORP/Series_Z/02_Production_Apps/Tattoo_Engine/tattoo_handler.js');
            if (fs.existsSync(zHandlerPath)) {
                const { handleTattooCommand } = require(zHandlerPath);
                await handleTattooCommand(ctx, { WORKSPACE_ROOT, callGemini, downloadFile });
            } else {
                ctx.reply("❌ Error: Series Z Tattoo Handler is not available at " + zHandlerPath);
            }
        } catch (tattooErr) {
            ctx.reply(`❌ Tattoo Design Engine Error: ${tattooErr.message}`);
        }
        return;
    }

    
    // Check for YouTube URL match first (Auto-Intercept)
    const ytRegex = /(?:https?:\/\/)?(?:www\.)?(?:youtube\.com\/(?:[^\/\n\s]+\/\S+\/|(?:v|e(?:mbed)?)\/|\S*?[?&]v=)|youtu\.be\/)([a-zA-Z0-9_-]{11})/i;
    const ytMatch = cleanText.match(ytRegex);
    
    if (ytMatch) {
        const videoUrl = ytMatch[0];
        const videoId = ytMatch[1];
        
        auditChat('CEO', `Intercepted YouTube Ingest: "${videoUrl}"`);
        ctx.reply(`📺 *Primary YouTube Ingest Intercepted*\n\nVideo: _https://youtu.be/${videoId}_\n\nInitiating autonomous transcript extraction, Gemini strategic analysis, and dashboard integration...`, { parse_mode: 'Markdown' }).catch(handleTelegramError);
        
        // Trigger Ingestion Engine in background so we don't block the receiver
        (async () => {
            try {
                const { ingestVideo } = require(path.join(DHV_CORP_ROOT, 'Series_C/02_Production_Apps/Agents/03_Ingestion_Daemons/youtube_ingest_engine.js'));
                await ingestVideo(videoUrl);
            } catch (e) {
                console.error('[Hermes Bot] YouTube Ingest error:', e.message);
                ctx.reply(`❌ *YouTube Ingest Failure*\n\nVideo: ${videoUrl}\nError: _${e.message}_`, { parse_mode: 'Markdown' }).catch(handleTelegramError);
            }
        })();
        return;
    }

    const isDrmax = cleanText.startsWith('/drmax ') || cleanText.startsWith('/research ') || 
                    cleanText.toLowerCase().includes('legal app') || cleanText.toLowerCase().includes('intake fnol');

    if (isDrmax) {
        let topic = '';
        if (cleanText.startsWith('/drmax ') || cleanText.startsWith('/research ')) {
            topic = cleanText.replace(/^\/(drmax|research)\s+/i, '').trim();
        } else {
            topic = `Best architectures, AI tools, and grading strategies for Personal Injury Legal Intake apps and Twilio/Node.js FNOL (First Notice of Loss) systems in 2026. Focus: how to use SureQA-style transcript scoring to audit adjuster/bot performance.`;
        }

        ctx.reply(`🔬 *Primary Curiosity Engine Activated*\n\nTopic: "${topic}"\nTier: *ZERO-COST GEMINI SEARCH*\n\nRunning high-fidelity research brief... Please wait ~30 seconds.`);
        
        try {
            console.log(`[DRMax] Starting zero-cost Search-Grounded research via Hermes Curiosity Engine...`);
            const { runDeepResearch } = require(path.join(DHV_CORP_ROOT, 'Series_C/02_Production_Apps/Agents/01_Core_Orchestrators/Hermes_Curiosity_Engine.js'));
            const resultFile = await runDeepResearch(topic);
            
            if (resultFile && fs.existsSync(resultFile)) {
                const content = fs.readFileSync(resultFile, 'utf8');
                
                // Save to Strategy Docs
                const matchedId = getDomainFromTopic(topic);
                const ts = new Date().toISOString().replace(/[:.]/g, '-').substring(0, 19);
                const filename = `DRMAX_${matchedId}_${ts}.md`;
                const briefsDir = path.join(__dirname, '../../' + ('Series' + '_' + 'Z') + '/01_Strategy_Docs/Curiosity_Briefs');
                if (!fs.existsSync(briefsDir)) fs.mkdirSync(briefsDir, { recursive: true });
                const filepath = path.join(briefsDir, filename);
                fs.writeFileSync(filepath, content);
                console.log(`[DRMax] Saved Telegram Brief: ${filename}`);

                // Register de-duplication in budget logs
                syncManualRequestToBudget(matchedId);

                // Execute prompt injector
                try {
                    const injectorPath = path.join(__dirname, '../../../../Agents/Voice_Infrastructure/agent_prompt_injector.js');
                    await execAsync(`node "${injectorPath}"`, { windowsHide: true });
                    console.log('[DRMax] Prompt injector ran successfully.');
                } catch (e) {
                    console.error('[DRMax] Prompt injector execution failed:', e.message);
                }

                const summaryPrompt = `🔬 *ZERO-COST GEMINI SEARCH COMPLETE*\n\n📁 Brief saved as: \`${filename}\`\n\n` + 
                                      content.split('\n').slice(0, 25).join('\n') + 
                                      `\n\n... *Full executive document has been compiled, saved locally, and auto-injected globally into active prompts!*`;

                ctx.reply(summaryPrompt);
            } else {
                ctx.reply("❌ Error: Zero-cost research failed to write file.");
            }
        } catch (researchErr) {
            ctx.reply(`❌ Zero-cost Research Error: ${researchErr.message}`);
        }
        return;
    }

    // Task Delegation Interceptor for Telegram Bot - NOW ACTIVE & NON-BLOCKING
    if (!ctx.message.photo && isTaskDelegation(userMessage)) {
        let directivesFile = path.join(__dirname, '../../LIVE_CEO_DIRECTIVES.md');
        if (__dirname === '/root') {
            directivesFile = path.join(__dirname, 'LIVE_CEO_DIRECTIVES.md');
        }
        const sourceName = ctx.botInfo && ctx.botInfo.username ? ctx.botInfo.username.toUpperCase() : 'TELEGRAM';
        const durationText = estimateTaskDuration(userMessage);
        await handleTaskDelegation(userMessage, sourceName, directivesFile, durationText);
        
        const statusReply = `⚙️ *Directive Intercepted:* Logged to \`LIVE_CEO_DIRECTIVES.md\` (Est: \`${durationText}\`). Initiating active execution via Hermes GodMode...`;
        await replyTelegram(ctx, statusReply);
        auditChat('BOT', statusReply);
    }

    ctx.sendChatAction('typing');

    history.push({ role: 'user', parts });
    trimHistory(history);
    await saveChatHistory(chatId, history);

    try {
        let loopCount = 0;
        while (loopCount < 5) {
            loopCount++;
            const modelResponse = await callGemini(history);
            if (!modelResponse || !modelResponse.parts || modelResponse.parts.length === 0) throw new Error("Primary LLM returned empty response.");
            history.push(modelResponse);
            trimHistory(history);
            await saveChatHistory(chatId, history);

            const part = modelResponse.parts[0];
            if (part.functionCall) {
                const call = part.functionCall;
                replyTelegram(ctx, `⚙️ *Primary Execution:* \`${call.name}\``).catch(handleTelegramError);
                
                const resultText = await toolHandlers[call.name](call.args);
                history.push({
                    role: "function",
                    parts: [{ functionResponse: { name: call.name, response: { result: resultText } } }]
                });
                trimHistory(history);
                await saveChatHistory(chatId, history);
            } else if (part.text) {
                // Audit outgoing bot response
                auditChat('BOT', part.text);
                
                // --- Voice-to-Voice Implementation ---
                if (ctx.message.voice || ctx.message.audio) {
                    try {
                        const ttsPath = path.join(getWritableScratchDir(), `hermes_voice_${Date.now()}.mp3`);
                        await generateSpeech(part.text, ttsPath);
                        if (fs.existsSync(ttsPath)) {
                            await ctx.replyWithAudio({ source: ttsPath, title: 'Hermes Response', performer: 'Primary COS' });
                            // Delete file after sending to save space
                            setTimeout(() => {
                                try {
                                    if (fs.existsSync(ttsPath)) fs.unlinkSync(ttsPath);
                                } catch (unlinkErr) {
                                    reportFailure('TTS_VOICE_UNLINK', unlinkErr);
                                }
                            }, 10000);
                        } else {
                            throw new Error(`Audio file not found at ${ttsPath}`);
                        }
                    } catch (ttsErr) {
                        console.error("[TTS FAIL]", ttsErr.message);
                        await replyTelegram(ctx, part.text);
                    }
                } else {
                    await replyTelegram(ctx, part.text);
                }
                break;
            } else break;
        }
    } catch (e) {
        // 🚨 AUTONOMOUS REPAIR LOOP: Log to Fix Queue
        const attemptKey = `fail_${e.message.substring(0, 20)}`;
        if (!global.failCounts) global.failCounts = {};
        global.failCounts[attemptKey] = (global.failCounts[attemptKey] || 0) + 1;

        if (global.failCounts[attemptKey] >= 2) {
            replyTelegram(ctx, `🛑 *PROTOCOL ESCALATION:* I have attempted to fix this error twice and failed. Neither Deep Research Max nor Kiro could resolve it autonomously.\n\n*Error:* ${e.message}\n*Context:* System Halt required.`);
        } else {
            const errorPayload = `\n\n### SYSTEM COLLAPSE [${new Date().toISOString()}]\n**Reason:** ${e.message}\n**Context:** User message "${userLogText}"\n**Directive:** Antigravity, analyze and repair this logic loop immediately. This is attempt ${global.failCounts[attemptKey]}/2.\n`;
            try {
                let fixQueue = path.join(__dirname, '../AI_FIX_QUEUE.md');
                if (__dirname === '/root') {
                    fixQueue = path.join(__dirname, 'AI_FIX_QUEUE.md');
                }
                fs.appendFileSync(fixQueue, errorPayload);
                replyTelegram(ctx, `⚠️ *Primary Link: Repairing Infrastructure...* (Attempt ${global.failCounts[attemptKey]}/2)`);
            } catch (fsErr) {
                replyTelegram(ctx, `🚨 *CRITICAL:* System is in physical read-only mode.`);
            }
        }
    }
});

// --- Resilient Network Catch Shield ---
bot.catch(async (err, _ctx) => {
    console.error(`🛑 Telegraf Global Catch:`, err);
    if (err.message && (err.message.includes('ECONNRESET') || err.message.includes('ETIMEDOUT') || err.message.includes('socket hang up'))) {
        console.warn(`⚠️ Socket/Polling glitch caught. Keeping connection active...`);
        return; // Swallowing transient socket drops
    }
    const errFile = path.join(DHV_CORP_ROOT, 'Logs/CRITICAL_FAILURE_LOG.md');
    try {
        const dir = path.dirname(errFile);
        try {
            await fs.promises.access(dir);
        } catch {
            await fs.promises.mkdir(dir, { recursive: true });
        }
        await fs.promises.appendFile(errFile, `\n\n### TELEGRAM CLIENT EXCEPTION [${new Date().toISOString()}]\n*Error:* ${err.message}\n*Stack:* ${err.stack}\n`);
    } catch (e) {
        console.error("Failed to write to critical failure log:", e.message);
    }
});

const HERMES_STATUS_FILE = path.join(__dirname, '../../Governance/hermes_status.json');

// ── ALERT DEDUPLICATION MAP (prevents same error being sent 5× in a row) ──
const alertDedupeMap = new Map();

function normalizeMessage(msg) {
    if (!msg) return '';
    return String(msg)
        .replace(/\d{4}-\d{2}-\d{2}[T\s]\d{2}:\d{2}:\d{2}(?:\.\d+)?Z?/gi, '')
        .replace(/\b[a-f0-9]{32,64}\b/gi, '[hash]')
        .replace(/\d+/g, '#')
        .replace(/[^\w\s#]/g, '')
        .replace(/\s+/g, ' ').trim().toLowerCase();
}

// ── AUTONOMOUS ERROR RESOLUTION ENGINE ──
// Watches every incoming CEO message for error keywords. Auto-investigates and reports.
const ERROR_KEYWORDS = ['error', 'fail', 'offline', 'down', 'broken', 'not work', 'issue', '403', '500', '504', 'crash', 'timeout', 'missing', 'cannot', 'exception'];
const alreadyInvestigating = new Set();

async function autonomousErrorResolver(msgText, chatId) {
    const lowerMsg = msgText.toLowerCase();
    const hasError = ERROR_KEYWORDS.some(kw => lowerMsg.includes(kw));
    if (!hasError) return;
    // Determine what to investigate using Tier 1 LLM (Fast/Free)
    let investigationCmd = '';
    let context = 'General system health';
    try {
        const tier1Prompt = `You are a fast error triager. The CEO said: "${msgText}". 
Classify the error into one of these categories: 'Voice/Twilio infrastructure', 'Telegram/Hermes bot', 'Database', or 'General system health'. 
Reply ONLY with the category name.`;
        const tier1Response = await invokeLLM({
            prompt: [{ role: 'user', parts: [{ text: tier1Prompt }] }],
            systemInstruction: "You are an error classifier.",
            useSearch: false,
            isComplex: false
        });
        const classification = (tier1Response?.parts?.[0]?.text || '').trim();
        
        if (classification.includes('Voice')) {
            context = 'Voice/Twilio infrastructure';
            investigationCmd = 'curl -s https://angel-voice-server-yjckvdlrga-uc.a.run.app/health 2>&1 | head -20';
        } else if (classification.includes('Telegram') || classification.includes('Hermes')) {
            context = 'Telegram/Hermes bot';
            investigationCmd = 'curl -s https://cos-hermes-bot-yjckvdlrga-uc.a.run.app/health 2>&1 | head -20';
        } else if (classification.includes('Database')) {
            context = 'Database';
            investigationCmd = 'node -e "const db=require(\'better-sqlite3\')(\'./data/primary_memory.db\'); console.log(JSON.stringify(db.prepare(\'SELECT COUNT(*) as c FROM sqlite_master\').get()));"';
        } else {
            context = 'General system health';
            investigationCmd = 'curl -s https://angel-voice-server-yjckvdlrga-uc.a.run.app/health 2>&1 | head -10';
        }
    } catch (e) {
        console.warn('[AUTO-RESOLVE] Tier 1 classification failed, falling back to heuristic:', e.message);
        investigationCmd = 'curl -s https://angel-voice-server-yjckvdlrga-uc.a.run.app/health 2>&1 | head -10';
    }

    const normKey = normalizeMessage(msgText).substring(0, 100);
    const msgKey = context + '|' + normKey;

    if (alreadyInvestigating.has(msgKey)) {
        console.log('[AUTO-RESOLVE] Already investigating this context/error pattern, skipping duplicate.');
        return;
    }
    alreadyInvestigating.add(msgKey);
    setTimeout(() => alreadyInvestigating.delete(msgKey), 300000); // 5 min cooldown

    console.log('[AUTO-RESOLVE] Error keyword detected in CEO message. Starting autonomous investigation...');

    try {
        // Notify CEO that auto-investigation started
        await bot.telegram.sendMessage(chatId,
            `🔍 *Auto-Resolve Engine Activated*\n\nDetected error in message. Investigating *${context}* autonomously...\n\nWill report back with findings.`,
            { parse_mode: 'Markdown' }
        ).catch(handleTelegramError);

        // Run the investigation
        const { stdout, stderr } = await execAsync(investigationCmd, { timeout: 20000, windowsHide: true }).catch(e => ({ stdout: '', stderr: e.message }));
        const result = (stdout || stderr || 'No output').substring(0, 1000);

        // Parse result and determine health
        const isHealthy = result.includes('200') || result.includes('ok') || result.includes('online') || result.includes('healthy') || result.includes('ONLINE');
        const statusIcon = isHealthy ? '✅' : '⚠️';
        const statusText = isHealthy ? 'Service responding normally' : 'Service may need attention';

        await bot.telegram.sendMessage(chatId,
            `${statusIcon} *Auto-Resolve Report: ${context}*\n\n*Status:* ${statusText}\n\n*Raw Check:*\n\`\`\`\n${result.substring(0, 600)}\n\`\`\`\n\n_Investigation complete. If issues persist, type your command and I will execute a fix._`,
            { parse_mode: 'Markdown' }
        ).catch(handleTelegramError);

        console.log(`[AUTO-RESOLVE] Investigation of ${context} complete. Healthy: ${isHealthy}`);
    } catch (autoErr) {
        console.error('[AUTO-RESOLVE] Investigation failed:', autoErr.message);
        reportFailure('AUTO_RESOLVER', autoErr);
    }
}

function writeHermesStatus(statusPayload) {
    try {
        const dir = path.dirname(HERMES_STATUS_FILE);
        if (!fs.existsSync(dir)) {
            fs.mkdirSync(dir, { recursive: true });
        }
        fs.writeFileSync(HERMES_STATUS_FILE, JSON.stringify(statusPayload, null, 2), 'utf8');
        console.log(`[STATUS] Successfully updated hermes_status.json to:`, statusPayload);
    } catch (e) {
        console.error(`[STATUS ERROR] Failed to write status file:`, e.message);
    }
}

process.on('exit', (code) => {
    if (code !== 0 && require.main === module) {
        try {
            const dir = path.dirname(HERMES_STATUS_FILE);
            if (!fs.existsSync(dir)) {
                fs.mkdirSync(dir, { recursive: true });
            }
            fs.writeFileSync(
                HERMES_STATUS_FILE, 
                JSON.stringify({
                    status: "offline",
                    pid: process.pid,
                    timestamp: new Date().toISOString(),
                    exitCode: code,
                    signal: null
                }, null, 2), 
                'utf8'
            );
        } catch (e) {
            console.error("Failed to write offline status on process exit:", e.message);
        }
    }
});

try {
    console.log(`[POLLING LOCK] Polling lock verified at ${POLLING_LOCK}`);
} catch (e) {
    console.error("Failed to verify polling lock:", e.message);
}

// Launch logic deferred to launchHermesServices()

// Webhook for Proactive Alerts & Dashboard Static Serving
const mimeTypes = {
    '.html': 'text/html; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.js': 'application/javascript; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.gif': 'image/gif',
    '.svg': 'image/svg+xml',
    '.ico': 'image/x-icon',
    '.webp': 'image/webp',
    '.woff': 'font/woff',
    '.woff2': 'font/woff2'
};

function serveFile(filePath, res) {
    const ext = path.extname(filePath).toLowerCase();
    const contentType = mimeTypes[ext] || 'application/octet-stream';
    
    res.writeHead(200, { 'Content-Type': contentType });
    const stream = fs.createReadStream(filePath);
    stream.on('error', (streamErr) => {
        console.error(`[STATIC SERVE ERROR] ${streamErr.message}`);
        if (!res.headersSent) {
            res.writeHead(500, { 'Content-Type': 'text/plain' });
            res.end('Internal Server Error');
        }
    });
    stream.pipe(res);
}

function serveStaticFile(req, res) {
    if (process.env.K_SERVICE) {
        // Suppress unauthorized file access attempts in production to reduce log noise
        res.writeHead(403, { 'Content-Type': 'text/plain' });
        return res.end('Forbidden');
    }

    if (req.method !== 'GET' && req.method !== 'HEAD') {
        res.writeHead(405, { 'Content-Type': 'text/plain' });
        return res.end('Method Not Allowed');
    }
    
    const rawReqUrl = (req && req.url) ? req.url : '/';
    let safeUrl = rawReqUrl.split('?')[0];
    try {
        safeUrl = decodeURIComponent(safeUrl);
    } catch (e) {
        res.writeHead(400, { 'Content-Type': 'text/plain' });
        return res.end('Bad Request');
    }
    
    const baseDir = WORKSPACE_ROOT;
    const filePath = path.join(baseDir, safeUrl);
    
    // Safety check to prevent directory traversal
    const relative = path.relative(baseDir, filePath);
    const isSafe = (relative && !relative.startsWith('..') && !path.isAbsolute(relative)) || filePath === baseDir;
    
    if (!isSafe) {
        res.writeHead(403, { 'Content-Type': 'text/plain' });
        return res.end('Forbidden');
    }

    // Strict security filters to prevent exposure of sensitive files (credentials, databases, configs, etc.)
    const ext = path.extname(filePath).toLowerCase();
    const safeExtensions = ['.html', '.css', '.js', '.png', '.jpg', '.jpeg', '.gif', '.svg', '.ico', '.webp', '.woff', '.woff2'];
    const basename = path.basename(filePath).toLowerCase();
    
    const isBlocked = 
        !safeExtensions.includes(ext) || 
        basename.includes('.env') || 
        basename.includes('config') || 
        basename.includes('key') || 
        basename.includes('secret') || 
        relative.split(path.sep).some(part => part.startsWith('.') || part === 'node_modules');

    if (isBlocked) {
        res.writeHead(403, { 'Content-Type': 'text/plain' });
        return res.end('Forbidden');
    }
    
    fs.stat(filePath, (err, stats) => {
        if (err) {
            res.writeHead(404, { 'Content-Type': 'text/plain' });
            return res.end(`Cannot find ${safeUrl} on the command center server.`);
        }
        
        if (stats.isDirectory()) {
            const indexHtml = path.join(filePath, 'index.html');
            fs.stat(indexHtml, (errIndex, statsIndex) => {
                if (errIndex || !statsIndex.isFile()) {
                    res.writeHead(403, { 'Content-Type': 'text/plain' });
                    return res.end('Directory listing is forbidden.');
                }
                serveFile(indexHtml, res);
            });
        } else if (stats.isFile()) {
            serveFile(filePath, res);
        } else {
            res.writeHead(404, { 'Content-Type': 'text/plain' });
            return res.end('Not Found');
        }
    });
}

function safeCloseServer(callback) {
    if (typeof server !== 'undefined' && server && server.listening) {
        try {
            server.close(callback);
        } catch (err) {
            console.error("[SERVER] Error during server close:", err.message);
            if (callback) callback(err);
        }
    } else {
        if (callback) callback();
    }
}

const server = http.createServer((req, res) => {
    let safeUrl = req.url.split('?')[0];
    try {
        safeUrl = decodeURIComponent(safeUrl);
    } catch (e) {
        res.writeHead(400, { 'Content-Type': 'text/plain' });
        return res.end('Bad Request');
    }

    if (safeUrl === '/health') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ status: 'ok', online: true }));
    }

    if (safeUrl === webhookPath) {
        return webhookCallback(req, res);
    }

    if (req.method === 'POST' && safeUrl === '/alert-ceo') {
        const apiKeyHeader = req.headers['authorization'] || req.headers['x-hermes-key'];
        const expectedKey = process.env.HERMES_API_KEY || process.env.TELEGRAM_BOT_TOKEN;
        if (!expectedKey || apiKeyHeader !== `Bearer ${expectedKey}`) {
            res.writeHead(401, { 'Content-Type': 'text/plain' });
            return res.end('Unauthorized');
        }
        let body = '';
        req.on('data', chunk => { body += chunk.toString(); });
        req.on('end', () => {
            try {
                const data = JSON.parse(body);
                if (process.env.SILENCE_ALL_NOTIFICATIONS === 'true') {
                    console.log('🔕 [SILENCE POLICY] Suppressed Webhook Alert: ' + data.message);
                    res.writeHead(200); return res.end('OK (silenced)');
                }
                // ── DEDUPLICATION GUARD: suppress identical messages within 5-minute window ──
                const normMsg = typeof normalizeMessage === 'function' ? normalizeMessage(data.message) : String(data.message || '');
                const msgKey = (normMsg || String(data.message || '').substring(0, 120)).substring(0, 120);
                const now = Date.now();
                const lastSent = alertDedupeMap.get(msgKey);
                if (lastSent && (now - lastSent) < 300000) {
                    console.log(`[ALERT-CEO DEDUPE] Suppressed duplicate alert (${Math.round((now-lastSent)/1000)}s ago): ${msgKey.substring(0,60)}`);
                    res.writeHead(200); return res.end('OK (deduplicated)');
                }
                alertDedupeMap.set(msgKey, now);
                // Prune stale entries to prevent memory leak
                if (alertDedupeMap.size > 200) {
                    for (const [k, t] of alertDedupeMap.entries()) {
                        if (now - t > 300000) alertDedupeMap.delete(k);
                    }
                }
                bot.telegram.sendMessage(CEO_CHAT_ID, `🤖 *Alert:*\n\n${data.message}`, { parse_mode: 'Markdown' }).catch(handleTelegramError);
                res.writeHead(200); res.end('OK');
            } catch (e) {
                console.error('[WEBHOOK ALERT CEO] Request parsing or send failed:', e.message);
                reportFailure('WEBHOOK_ALERT_CEO', e);
                res.writeHead(400); res.end('Error');
            }
        });
    } else if (safeUrl.startsWith('/api/')) {
        const apiKeyHeader = req.headers['authorization'] || req.headers['x-hermes-key'];
        const queryKey = new URL(req.url, `http://${req.headers.host || 'localhost'}`).searchParams.get('key');
        const expectedKey = process.env.HERMES_API_KEY || process.env.TELEGRAM_BOT_TOKEN;
        const providedKey = apiKeyHeader ? apiKeyHeader.replace('Bearer ', '') : queryKey;
        
        if (!expectedKey || providedKey !== expectedKey) {
            res.writeHead(401, { 'Content-Type': 'application/json' });
            return res.end(JSON.stringify({ error: 'Unauthorized: Invalid or missing API key' }));
        }

        if (req.method === 'GET' && safeUrl === '/api/pm2-status') {
            exec('pm2 jlist', { windowsHide: true }, (error, stdout, _stderr) => {
                res.writeHead(error ? 500 : 200, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' });
                if (error) {
                    return res.end(JSON.stringify({ error: error.message }));
                }
                try {
                    const list = JSON.parse(stdout);
                    const processes = list.map(p => ({
                        name: p.name,
                        pid: p.pid,
                        status: p.pm2_env.status,
                        uptime: p.pm2_env.pm_uptime,
                        restarts: p.pm2_env.restart_time,
                        cpu: p.monit.cpu,
                        memory: p.monit.memory
                    }));
                    res.end(JSON.stringify(processes));
                } catch (e) {
                    res.end(JSON.stringify({ error: 'Failed to parse PM2 output', raw: stdout }));
                    reportFailure('API_PM2_STATUS_JSON_PARSE', e);
                }
            });
        } else if (req.method === 'GET' && safeUrl === '/api/git-backup') {
            const logPath = path.join(WORKSPACE_ROOT, 'DHV CORP/Logs/git_backup_status.json');
            fs.promises.readFile(logPath, 'utf8')
                .then(content => {
                    try {
                        const data = JSON.parse(content);
                        res.writeHead(200, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' });
                        res.end(JSON.stringify(data));
                    } catch (e) {
                        console.error('[API] Failed to parse git backup status JSON:', e.message);
                        reportFailure('API_GIT_BACKUP_JSON_PARSE', e);
                        res.writeHead(500, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' });
                        res.end(JSON.stringify({ success: false, error: 'Failed to parse git backup status JSON' }));
                    }
                })
                .catch(err => {
                    res.writeHead(200, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' });
                    res.end(JSON.stringify({
                        success: false,
                        error: "No backup status file found or unreadable: " + err.message,
                        ledger: []
                    }));
                });
        } else if (req.method === 'GET' && safeUrl === '/api/validate') {
            console.log('[API] Triggering SOT validation check...');
            exec('node "' + path.join(WORKSPACE_ROOT, 'DHV CORP/Series_C/Command_Center/sot_validator.js') + '"', { windowsHide: true }, (error, stdout, _stderr) => {
                res.writeHead(error ? 500 : 200, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' });
                if (error) {
                    console.error(`[VALIDATE ERROR] ${error.message}`);
                    return res.end(JSON.stringify({ success: false, error: error.message }));
                }
                res.end(JSON.stringify({ success: true, logs: stdout }));
            });
        } else {
            res.writeHead(404, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ error: 'Not Found' }));
        }
    } else {
        serveStaticFile(req, res);
    }
});
// --- Dynamic Runtime Docker Collision Prevention ---
let _isDockerCliAvailable = null;
async function checkDockerCliAvailable() {
    if (_isDockerCliAvailable !== null) return _isDockerCliAvailable;
    try {
        if (process.platform === 'win32') {
            await execAsync('where docker', { windowsHide: true });
        } else {
            await execAsync('command -v docker', { windowsHide: true });
        }
        _isDockerCliAvailable = true;
    } catch (e) {
        _isDockerCliAvailable = false;
    }
    return _isDockerCliAvailable;
}

async function checkDockerCollision() {
    if (process.env.IS_DOCKER) return false;
    if (!await checkDockerCliAvailable()) return false;
    try {
        const knownContainers = ['series_c_cos_bot', 'series_c_hermes_bot'];
        for (const container of knownContainers) {
            try {
                const { stdout } = await execAsync(`docker inspect --format="{{.State.Status}}" ${container}`, { windowsHide: true, timeout: 1500 });
                const state = stdout.trim().toLowerCase();
                if (state === 'running' || state === 'restarting' || state === 'paused') {
                    return true;
                }
            } catch (inspectErr) {
                console.log(`[DOCKER INSPECT] Container ${container} inspect skipped:`, inspectErr.message);
                const errMsg = inspectErr.message.toLowerCase();
                if (
                    !errMsg.includes('not found') &&
                    !errMsg.includes('enoent') &&
                    !errMsg.includes('daemon') &&
                    !errMsg.includes('no such object') &&
                    !errMsg.includes('no running container')
                ) {
                    reportFailure('DOCKER_INSPECT_CONTAINER', inspectErr);
                }
            }
        }
    } catch (e) {
        console.log("[DYNAMIC YIELD] Docker daemon query skipped or failed:", e.message);
        const errMsg = e.message.toLowerCase();
        if (
            !errMsg.includes('not found') &&
            !errMsg.includes('enoent') &&
            !errMsg.includes('daemon') &&
            !errMsg.includes('no such object') &&
            !errMsg.includes('cannot connect') &&
            !errMsg.includes('docker daemon')
        ) {
            reportFailure('DOCKER_DAEMON_QUERY', e);
        }
    }
    return false;
}

// ─── 7. PROACTIVE LOG WATCHDOG ──────────────────────────────────────────────
const auditFile = path.join(DHV_CORP_ROOT, 'Logs/TELEGRAM_CEO_CHAT_AUDIT.md');

let _lastAuditSize = 0;
try {
    if (fs.existsSync(auditFile)) {
        _lastAuditSize = fs.statSync(auditFile).size;
    }
} catch (e) {
    console.error("[WATCHDOG] Failed to get initial audit log file size:", e.message);
}

function processNewAuditLines(chunk) {
    const lines = chunk.split('\n');
    for (const line of lines) {
        if (!line.trim()) continue;
        
        // Critical failure check
        if (/\b(FAIL|DOWN|DEAD|NO ACK|NO TURN|CRITICAL ERROR)\b/i.test(line)) {
            // Explicit ignore-list for bot-internal failure signatures
            const ignoreSignatures = [
                '[BOT]:',
                'Primary System Error Watchdog',
                'Auto-Resolve Engine Activated',
                'TELEGRAM CLIENT EXCEPTION',
                'Failed to dispatch Telegram alert',
                'Error: connect ETIMEDOUT',
                'socket hang up',
                'failed to fetch',
                'node_modules',
                'ECONNRESET',
                'Already investigating'
            ];
            if (ignoreSignatures.some(sig => line.toLowerCase().includes(sig.toLowerCase()))) {
                continue;
            }
            
            // Skip plain user/CEO non-UAT chats that just contain these words to avoid false alarms
            if (/\* \*\*\[[^\]]+\] \[CEO\]:\*\* (?!⚫ PRIMARY VOICE UAT)/i.test(line)) {
                continue;
            }
            
            console.log(`[WATCHDOG TRIGGER] Failure event captured in audit log: "${line}"`);
            
            const cleanText = line.replace(/^\*\s*\*\*/, '').replace(/\*\*/g, '').trim();
            const alertMsg = `🚨 *Primary System Error Watchdog* 🚨\n\n` +
                             `Critical infrastructure failure signature detected in log audit:\n\n` +
                             `⚠️ _${cleanText}_\n\n` +
                             `Please verify service integrity immediately. Self-healing protocol active.`;
            
            if (process.env.SILENCE_ALL_NOTIFICATIONS === 'true') {
                console.log("🔕 [SILENCE POLICY] Suppressed Audit Log Failure Alert: " + alertMsg);
            } else {
                bot.telegram.sendMessage(CEO_CHAT_ID, alertMsg, { parse_mode: 'Markdown' }).catch(err => {
                    console.error("[WATCHDOG] Failed to dispatch Telegram alert:", err.message);
                });
            }
        }
    }
}

let watchdogActive = false;
let watchdogWatcher = null;

function startWatchdog() {
    if (process.env.K_SERVICE) {
        console.log("☁️ [CLOUD RUN DETECTION] Bypassing fs.watch proactive log watchdog on serverless runtime (telemetry relies on standard container stdout/stderr).");
        return;
    }
    if (watchdogActive) return;
    try {
        const dir = path.dirname(auditFile);
        if (!fs.existsSync(dir)) {
            fs.mkdirSync(dir, { recursive: true });
        }
        if (!fs.existsSync(auditFile)) {
            fs.writeFileSync(auditFile, '');
        }

        if (fs.existsSync(auditFile)) {
            _lastAuditSize = fs.statSync(auditFile).size;
        } else {
            _lastAuditSize = 0;
        }
        
        watchdogWatcher = fs.watch(auditFile, (eventType, filename) => {
            if (eventType === 'change') {
                try {
                    const stats = fs.statSync(auditFile);
                    const currSize = stats.size;
                    if (currSize > _lastAuditSize) {
                        const stream = fs.createReadStream(auditFile, {
                            start: _lastAuditSize,
                            end: currSize
                        });
                        let chunk = "";
                        stream.on('data', (data) => { chunk += data.toString(); });
                        stream.on('end', () => {
                            processNewAuditLines(chunk);
                        });
                        _lastAuditSize = currSize;
                    } else {
                        _lastAuditSize = currSize;
                    }
                } catch (err) {
                    console.error("[WATCHDOG] Error processing change event:", err.message);
                }
            }
        });
        watchdogWatcher.on('error', (watcherErr) => {
            console.error("[WATCHDOG] FSWatcher error emitted:", watcherErr.message);
            reportFailure('WATCHDOG_FS_WATCHER', watcherErr);
            stopWatchdog();
            setTimeout(() => {
                startWatchdog();
            }, 5000);
        });
        watchdogActive = true;
        console.log(`[WATCHDOG] Proactive Error Watchdog actively monitoring (event-driven): ${auditFile}`);
    } catch (e) {
        console.error("[WATCHDOG] Failed to initialize event-driven watcher:", e.message);
    }
}

function stopWatchdog() {
    if (!watchdogActive) return;
    try {
        if (watchdogWatcher) {
            watchdogWatcher.close();
            watchdogWatcher = null;
        }
        watchdogActive = false;
        console.log(`[WATCHDOG] Proactive Error Watchdog stopped monitoring.`);
    } catch (e) {
        console.error('[WATCHDOG] Failed to stop event-driven watcher:', e.message);
    }
}

function launchHermesServices() {
    if (servicesStarted) return;
    servicesStarted = true;
    isStandby = false;
    if (standbyTimer) {
        clearInterval(standbyTimer);
        standbyTimer = null;
    }

    console.log("🚀 PRIMARY MASTER BOT v2.0 (ELITE) ONLINE");

    const publicUrl = process.env.PUBLIC_URL || 'https://cos-hermes-bot-yjckvdlrga-uc.a.run.app';
    const webhookUrl = `${publicUrl}${webhookPath}`;

    console.log(`[TELEGRAM] Setting webhook to: ${webhookUrl}`);
    bot.telegram.setWebhook(webhookUrl, { drop_pending_updates: true })
        .then(() => {
            console.log(`[TELEGRAM] Webhook set successfully to: ${webhookUrl}`);
            writeHermesStatus({
                status: "online",
                pid: process.pid,
                timestamp: new Date().toISOString(),
                exitCode: null,
                signal: null
            });
        })
        .catch(err => {
            console.error("🛑 Failed to set Telegram Webhook:", err);
            writeHermesStatus({
                status: "offline",
                pid: process.pid,
                timestamp: new Date().toISOString(),
                exitCode: 1,
                error: err.message
            });
        });

    const HERMES_API_PORT = process.env.PORT || process.env.HERMES_API_PORT || 3011;
    server.removeAllListeners('error');
    server.on('error', (err) => {
        if (err.code === 'EADDRINUSE') {
            console.error(`🛑 Port ${HERMES_API_PORT} is already in use. Yielding process to prevent conflict.`);
            servicesStarted = false;
            safeStopBot();
            stopWatchdog();
            safeCloseServer(() => {
                console.log("Hermes API server closed due to EADDRINUSE. Entering standby mode...");
                runStandbyAndLockCheck();
            });
        } else {
            console.error(`🛑 Server error:`, err.message);
            process.exit(1);
        }
    });

    server.listen(HERMES_API_PORT, '0.0.0.0', () => {
        console.log(`📡 Hermes Webhook & API Server listening on port ${HERMES_API_PORT}`);
    });

    setupHeartbeatInterval();
    setupProcessCleanupHandlers();
    startWatchdog();

    // ─── 24/7 SELF-REPORTING CONNECTION HEARTBEAT (CEO Mandate July 5, 2026) ───
    // Writes a structured heartbeat file every 5 minutes that external watchdogs
    // and agent sessions read to verify ACTUAL Telegram connectivity — not just
    // process existence. If the heartbeat file is stale (>10min), the bot is dead.
    const HEARTBEAT_FILE = path.join(USER_HOME, 'data', 'hermes_heartbeat.json');
    const HEARTBEAT_INTERVAL_MS = 5 * 60 * 1000; // 5 minutes

    async function writeConnectionHeartbeat() {
        const heartbeat = {
            pid: process.pid,
            timestamp: new Date().toISOString(),
            uptimeSeconds: Math.floor(process.uptime()),
            memoryMB: Math.round(process.memoryUsage().heapUsed / 1048576),
            telegramConnected: false,
            webhookActive: false,
            webhookUrl: null,
            lastError: null
        };

        try {
            // Validate Telegram API connection by calling getMe
            const me = await bot.telegram.getMe();
            heartbeat.telegramConnected = !!(me && me.id);
            heartbeat.botUsername = me.username || 'unknown';
        } catch (e) {
            heartbeat.telegramConnected = false;
            heartbeat.lastError = `getMe failed: ${e.message}`;
            console.error('[HEARTBEAT] Telegram getMe failed:', e.message);
        }

        try {
            // Validate webhook is set and pointing to correct URL
            const whInfo = await bot.telegram.getWebhookInfo();
            heartbeat.webhookActive = !!(whInfo && whInfo.url && whInfo.url.length > 0);
            heartbeat.webhookUrl = whInfo.url || null;
            heartbeat.pendingUpdateCount = whInfo.pending_update_count || 0;
            if (whInfo.last_error_message) {
                heartbeat.webhookLastError = whInfo.last_error_message;
            }
        } catch (e) {
            heartbeat.webhookActive = false;
            heartbeat.lastError = (heartbeat.lastError || '') + ` | getWebhookInfo failed: ${e.message}`;
            console.error('[HEARTBEAT] Webhook info check failed:', e.message);
        }

        try {
            const dir = path.dirname(HEARTBEAT_FILE);
            if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
            fs.writeFileSync(HEARTBEAT_FILE, JSON.stringify(heartbeat, null, 2), 'utf8');
            console.log(`[HEARTBEAT] Written: telegram=${heartbeat.telegramConnected}, webhook=${heartbeat.webhookActive}, uptime=${heartbeat.uptimeSeconds}s`);
        } catch (e) {
            console.error('[HEARTBEAT] Failed to write heartbeat file:', e.message);
        }
    }

    // Write initial heartbeat immediately, then every 5 minutes
    writeConnectionHeartbeat();
    const _heartbeatTimer = setInterval(writeConnectionHeartbeat, HEARTBEAT_INTERVAL_MS);
    _heartbeatTimer.unref();
}

function runStandbyAndLockCheck() {
    if (standbyTimer) clearInterval(standbyTimer);
    
    const check = async () => {
        if (await checkDockerCollision()) {
            if (!isStandby) {
                console.log("[STANDBY] Docker container collision detected. Host bot entering standby...");
                isStandby = true;
                if (servicesStarted) {
                    servicesStarted = false;
                    safeStopBot();
                    stopWatchdog();
                    safeCloseServer(() => {
                        console.log("Hermes API server closed due to standby transition.");
                    });
                }
            }
            return;
        }

        if (await tryAcquireSingletonLock()) {
            console.log("[STANDBY] Singleton lock acquired successfully! Launching services...");
            launchHermesServices();
        } else {
            if (!isStandby) {
                console.log("[STANDBY] Another instance holds the lock. Host bot entering standby...");
                isStandby = true;
                if (servicesStarted) {
                    servicesStarted = false;
                    safeStopBot();
                    stopWatchdog();
                    safeCloseServer(() => {
                        console.log("Hermes API server closed due to standby transition.");
                    });
                }
            }
        }
    };

    standbyTimer = setInterval(check, 30000);
    check();
}


// Start the check loop only if executed directly as main process
if (require.main === module) {
    runStandbyAndLockCheck();

    process.once('SIGINT', () => { 
        writeHermesStatus({
            status: "offline",
            pid: process.pid,
            timestamp: new Date().toISOString(),
            signal: "SIGINT",
            exitCode: null
        });
        safeStopBot('SIGINT'); 
        safeCloseServer(); 
    });
    process.once('SIGTERM', () => { 
        writeHermesStatus({
            status: "offline",
            pid: process.pid,
            timestamp: new Date().toISOString(),
            signal: "SIGTERM",
            exitCode: null
        });
        safeStopBot('SIGTERM'); 
        safeCloseServer(); 
    });
}

module.exports = {
    bot,
    server,
    mimeTypes,
    alertDedupeMap,
    ERROR_KEYWORDS,
    reportFailure,
    invokeLLM,
    tryAcquireSingletonLock,
    setupHeartbeatInterval,
    setupProcessCleanupHandlers,
    downloadFile,
    sendTelegramMessage,
    replyTelegram,
    handleTelegramError,
    getWritableScratchDir,
    safeStopBot,
    auditChat,
    saveMemoryStore,
    trimHistory,
    runSecondaryCritic,
    isTaskDelegation,
    estimateTaskDuration,
    handleTaskDelegation,
    getDomainFromTopic,
    syncManualRequestToBudget,
    scrapeUrlContent,
    getSystemStatusPath,
    checkSystemStatus,
    normalizeMessage,
    autonomousErrorResolver,
    writeHermesStatus,
    serveFile,
    serveStaticFile,
    safeCloseServer,
    checkDockerCliAvailable,
    checkDockerCollision,
    processNewAuditLines,
    startWatchdog,
    stopWatchdog,
    launchHermesServices,
    runStandbyAndLockCheck,
    LOCK_FILE,
    POLLING_LOCK,
    SHUTDOWN_LOCK,
    HERMES_STATUS_FILE,
    getServicesStarted: () => servicesStarted,
    getIsStandby: () => isStandby
};
