/**
 * REMAINING RISKS:
 * - @google/generative-ai is not declared in APP/package.json;
 * - no live page calls it.
 */

'use strict';

const crypto = require('crypto');
const personaLoader = require('../chat_persona_loader');
const semanticCache = require('../chat_semantic_cache');
const rateLimiter = require('../chat_rate_limit');
const {
    validateChatInput,
    sanitizeAndValidateChatTurn,
    REMAINING_RISKS,
    validateOriginDomain,
    ALLOWED_WIDGET_ORIGINS,
    MAX_CTA_CLICK_DEPTH
} = require('../lib/chat_input');

module.exports = async (req, res) => {
    // Pass 5: two-domain split CORS (AIAgentAngel.com marketing vs AgentAngel.io product).
    // Reflect only an allowlisted origin instead of a wildcard so the widget's
    // cross-origin trust boundary matches the audited domain split.
    const requestOrigin = req.headers.origin || '';
    const originCheck = validateOriginDomain(requestOrigin);
    res.setHeader('Access-Control-Allow-Origin', originCheck.valid ? requestOrigin : ALLOWED_WIDGET_ORIGINS[0]);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-Chat-Session');

    if (req.method === 'OPTIONS') {
        return res.status(200).end();
    }

    if (req.method !== 'POST') {
        return res.status(405).json({ error: 'Method Not Allowed' });
    }

    // Step 1: Rate limiting check (per IP)
    const clientIp = (req.headers['x-forwarded-for'] || req.socket?.remoteAddress || '127.0.0.1').split(',')[0].trim();
    const limit = rateLimiter.check(clientIp);
    if (!limit.ok) {
        res.setHeader('Retry-After', String(limit.retryAfterSec));
        return res.status(429).json({
            error: 'rate_limit_exceeded',
            retryAfterSec: limit.retryAfterSec
        });
    }

    try {
        const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
        const { message, persona, history, lang, reset } = body;

        // Step 2: Input validation and size caps (OMNI-SEC-022)
        const validation = validateChatInput(body);
        if (!validation.valid) {
            return res.status(400).json({
                error: validation.error || 'invalid_input',
                message: validation.message
            });
        }

        // Step 3: Persona validation (AC-1, AC-3)
        const requestedPersona = (persona || '').toLowerCase().trim();
        if (!personaLoader.isRegistered(requestedPersona)) {
            return res.status(400).json({
                error: 'unknown_persona',
                persona: persona || null
            });
        }

        // Derive session identifier (opaque, non-PII)
        const sessionHeader = req.headers['x-chat-session'] || body.sessionId;
        const session = sessionHeader || crypto.createHash('sha256').update(clientIp + (req.headers['user-agent'] || '')).digest('hex').slice(0, 16);

        // Step 3b: Pass 4 adversarial multi-turn stress seam (Mirofish) — scrub roadside
        // ASR noise/fillers, resolve interrupted-speech/mid-sentence digit corrections, and
        // classify EN/ES code-switching + SMB price objections before the message reaches
        // the semantic cache / live intake engines, so corrected phone numbers and hostile
        // objections are never lost mid-conversation.
        const adversarialTurn = sanitizeAndValidateChatTurn(body);
        const queryMessage = (adversarialTurn.valid && adversarialTurn.repairedMessage) || message;
        const resolvedLang = lang
            || (adversarialTurn.valid && adversarialTurn.languageAnalysis && adversarialTurn.languageAnalysis.language === 'es' ? 'es' : null)
            || null;

        // Step 4: Cache / Live Engine / LLM query
        const result = await semanticCache.queryChatbot({
            persona: requestedPersona,
            message: queryMessage,
            history: history || [],
            session,
            lang: resolvedLang,
            reset: Boolean(reset)
        });

        return res.status(200).json({
            response: result.response,
            lang: result.lang || 'en',
            cached: result.cached,
            ms: result.ms,
            provider: result.provider,
            action: result.action || null,
            lossType: result.lossType || null,
            pendingSlot: result.pendingSlot || null,
            slots: result.slots || {},
            widgetDomain: originCheck.valid ? originCheck.domain : null,
            maxCtaClickDepth: MAX_CTA_CLICK_DEPTH,
            adversarialTurn: adversarialTurn.valid ? {
                isAdversarialPersona: adversarialTurn.turnMetadata.isAdversarialPersona,
                correctedPhone: adversarialTurn.digitCorrections.activePhone,
                correctedPolicyNumber: adversarialTurn.digitCorrections.activePolicyNumber,
                codeSwitch: adversarialTurn.languageAnalysis.isCodeSwitch,
                objectionTypes: adversarialTurn.buyerObjection.objectionTypes,
                objectionSentiment: adversarialTurn.buyerObjection.sentiment
            } : null
        });
    } catch (e) {
        const errLang = semanticCache.detectLanguage ? semanticCache.detectLanguage((req.body && req.body.message) || '', 'en') : 'en';
        return res.status(500).json({
            response: errLang === 'es'
                ? "Tuve un breve inconveniente técnico, pero sigo aquí para tomar su información de ingreso. ¿Cómo puedo ayudarle?"
                : "I encountered a quick hiccup, but I am still here to take your intake information. How can I help you?",
            lang: errLang,
            error: e.message
        });
    }
};
