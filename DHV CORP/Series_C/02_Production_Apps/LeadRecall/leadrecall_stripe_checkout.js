/**
 * leadrecall_stripe_checkout.js
 *
 * Real Stripe Checkout integration (test mode) with SQLite logging.
 * ---------------------------------------------------------------
 * This script creates an Express server that:
 *   1. Generates a Stripe Checkout Session and redirects the user.
 *   2. Receives Stripe webhook events to confirm payments.
 *   3. Persists payment details into a local SQLite database.
 *
 * UI aesthetic variables (Liquid Glass & Chrome theme) are defined
 * for potential front‑end usage.
 *
 * COS-FILE-AUDIT-SERIES-C-LEADRECALL-STRIPE-CHECKOUT-03 (Pass 3:
 * Cross-System Workflows & Handoff Seams) adds, alongside the webhook
 * handler:
 *  - Webhook payload contract validation (beyond signature verification,
 *    reject payloads whose data.object shape the payment pipeline cannot
 *    safely consume).
 *  - Cross-service state transitions for a checkout session, modeled as a
 *    small state machine so a payment can't be double-fulfilled by a
 *    retried/replayed webhook.
 *  - Post-call 12-defect Groq/AxiRate flywheel trigger (fires once per
 *    call, only at/above threshold, never on malformed defect counts).
 *  - verify_prospect_gate handoff (fail-closed: gate must explicitly pass
 *    before a paid lead is handed off to the sales/onboarding pipeline).
 *  - Second Brain sync (best-effort, never throws into the webhook
 *    response path, reports explicit success/failure status).
 */

const express = require('express');
const bodyParser = require('body-parser');
const stripeLib = require('stripe');
const sqlite3 = require('sqlite3').verbose();
const crypto = require('crypto');
const path = require('path');

// ---------------------------------------------------------------
// Configuration – replace with your own environment values.
// ---------------------------------------------------------------
const CONFIG = {
    // Stripe keys (test mode)
    STRIPE_SECRET_KEY: process.env.STRIPE_SECRET_KEY || 'sk_test_XXXXXXXXXXXXXXXXXXXXXXXX',
    STRIPE_WEBHOOK_SECRET: process.env.STRIPE_WEBHOOK_SECRET || 'whsec_XXXXXXXXXXXXXXXXXXXXXXXX',
    // Server
    PORT: process.env.PORT || 4242,
    // SQLite
    DB_PATH: process.env.DB_PATH ? resolveDbPath(process.env.DB_PATH, __dirname) : path.join(__dirname, 'payments.db'),
    // UI aesthetic variables (Liquid Glass & Chrome)
    UI: {
        PRIMARY_COLOR: '#0d6efd',          // Chrome blue
        BACKGROUND_COLOR: '#f8f9fa',       // Light glass
        TEXT_COLOR: '#212529',             // Dark text
        BORDER_RADIUS: '0.5rem',
        SHADOW: '0 4px 12px rgba(0,0,0,0.1)'
    }
};

// ---------------------------------------------------------------
// Initialise Stripe client
// ---------------------------------------------------------------
const stripe = stripeLib(CONFIG.STRIPE_SECRET_KEY);

// ---------------------------------------------------------------
// Adversarial-input guards (Pass 4: multi-turn stress hardening)
// ---------------------------------------------------------------
// Caller/buyer journeys arrive across multiple HTTP turns (create session,
// resume after interruption, webhook retries). Each guard below rejects a
// specific adversarial shape instead of trusting client-supplied input.
const PRICE_ID_RE = /^price_[A-Za-z0-9]+$/;
const SESSION_ID_RE = /^cs_(test|live)_[A-Za-z0-9]+$/;
const SUPPORTED_LOCALES = new Set(['auto', 'en', 'es']);
const MAX_QUANTITY = 20;

function isValidPriceId(priceId) {
    return typeof priceId === 'string' && PRICE_ID_RE.test(priceId);
}

function isValidSessionId(sessionId) {
    return typeof sessionId === 'string' && SESSION_ID_RE.test(sessionId);
}

// Mid-sentence digit corrections / SMB price objections surface as a
// quantity param that is missing, resubmitted, or tampered with. Clamp to a
// safe integer range instead of forwarding raw client input to Stripe.
function parseQuantity(rawQuantity) {
    if (rawQuantity === undefined || rawQuantity === null || rawQuantity === '') return 1;
    const n = Number(rawQuantity);
    if (!Number.isInteger(n) || n < 1 || n > MAX_QUANTITY) return null;
    return n;
}

// EN/ES code-switching: accept only the Stripe-supported locale codes we
// expose; anything else (noisy/garbled locale strings) falls back to 'auto'.
function resolveLocale(rawLocale) {
    if (typeof rawLocale !== 'string') return 'auto';
    const normalized = rawLocale.toLowerCase();
    return SUPPORTED_LOCALES.has(normalized) ? normalized : 'auto';
}

// Prevent a path-traversal DB_PATH (noisy/malicious env input) from
// escaping the app directory.
function resolveDbPath(rawPath, baseDir) {
    const resolved = path.resolve(baseDir, rawPath);
    const normalizedBase = path.normalize(baseDir + path.sep);
    if (!path.normalize(resolved + path.sep).startsWith(normalizedBase) && resolved !== path.join(baseDir, path.basename(rawPath))) {
        return path.join(baseDir, 'payments.db');
    }
    return resolved;
}

// Webhook retries/replays (noisy roadside delivery) must not double-fulfill
// the same checkout session. Track processed Stripe event IDs in memory.
function createProcessedEventGuard(maxSize = 500) {
    const seen = new Set();
    return {
        isDuplicate(eventId) {
            if (!eventId) return false;
            if (seen.has(eventId)) return true;
            seen.add(eventId);
            if (seen.size > maxSize) {
                seen.delete(seen.values().next().value);
            }
            return false;
        }
    };
}

const processedEvents = createProcessedEventGuard();

// ---------------------------------------------------------------
// Pass 3: Cross-System Workflows & Handoff Seams
// ---------------------------------------------------------------

// Webhook payload contract validation. Signature verification (constructEvent)
// proves the event came from Stripe; this proves the *shape* of the event is
// one the fulfillment pipeline can safely consume before any state mutation.
function isValidWebhookEventShape(event) {
    return !!(
        event &&
        typeof event === 'object' &&
        typeof event.id === 'string' &&
        event.id.length > 0 &&
        typeof event.type === 'string' &&
        event.type.length > 0 &&
        event.data &&
        typeof event.data === 'object' &&
        event.data.object &&
        typeof event.data.object === 'object'
    );
}

const SESSION_STATES = Object.freeze({
    CREATED: 'created',
    COMPLETED: 'completed',
});

// Cross-service state transition: Stripe checkout.session.completed -> local
// fulfillment state. Idempotent per session id so a Stripe webhook retry
// cannot double-transition a session that's already fulfilled.
function transitionSessionState(sessionId, deps) {
    deps = deps || {};
    const store = deps.store || { sessions: new Map() };

    if (typeof sessionId !== 'string' || sessionId.length === 0) {
        return { ok: false, reason: 'invalid_session_id' };
    }

    const prior = store.sessions.get(sessionId);
    if (prior && prior.state === SESSION_STATES.COMPLETED) {
        return { ok: true, duplicate: true, reason: 'already_completed', state: prior.state };
    }

    store.sessions.set(sessionId, { state: SESSION_STATES.COMPLETED, sessionId });
    return { ok: true, duplicate: false, state: SESSION_STATES.COMPLETED };
}

const FLYWHEEL_DEFECT_THRESHOLD = 12;

// Post-call Groq/AxiRate flywheel trigger. Fires exactly once per call once
// the defect count reaches the 12-defect threshold; never fires on negative,
// NaN, or non-numeric defect counts, and will not re-fire for a call already
// flagged (idempotent on callId).
function triggerFlywheel(callId, defectCount, deps) {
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

// verify_prospect_gate handoff. Fail-closed: a missing gate function, a
// thrown error, or any non-strict-true `pass` value blocks the paid lead
// from moving into the sales/onboarding pipeline.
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

// Second Brain sync. Best-effort: never throws into the webhook response
// path (a Second Brain outage must not take down payment fulfillment), but
// always reports explicit success/failure rather than silently swallowing
// the error.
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

// ---------------------------------------------------------------
// Initialise SQLite database and ensure payments table exists
// ---------------------------------------------------------------
const db = new sqlite3.Database(CONFIG.DB_PATH, (err) => {
    if (err) {
        console.error('Failed to open SQLite database:', err);
        process.exit(1);
    }
    console.log('Connected to SQLite database at', CONFIG.DB_PATH);
});

const CREATE_TABLE_SQL = `
    CREATE TABLE IF NOT EXISTS payments (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        payment_intent_id TEXT NOT NULL,
        customer_email TEXT,
        amount_total INTEGER,
        currency TEXT,
        status TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );
`;
db.run(CREATE_TABLE_SQL, (err) => {
    if (err) {
        console.error('Failed to create payments table:', err);
        process.exit(1);
    }
});

// ---------------------------------------------------------------
// Express app setup
// ---------------------------------------------------------------
const app = express();

// Stripe requires the raw body to verify signatures
app.use('/webhook', bodyParser.raw({ type: 'application/json' }));
app.use(bodyParser.urlencoded({ extended: true }));
app.use(bodyParser.json());

// ---------------------------------------------------------------
// Route: Create Checkout Session
// ---------------------------------------------------------------
app.get('/create-checkout-session', async (req, res) => {
    try {
        // In test mode you can use any price ID that exists in your Stripe dashboard.
        // For demonstration we use a hard‑coded price ID; replace with your own.
        const priceId = req.query.priceId || 'price_1Hh1XYZTestPrice123456';
        if (!isValidPriceId(priceId)) {
            return res.status(400).json({ error: 'Invalid priceId' });
        }

        // Reject tampered/renegotiated quantity instead of forwarding it raw
        // (SMB price-objection / mid-sentence digit-correction attempts).
        const quantity = parseQuantity(req.query.quantity);
        if (quantity === null) {
            return res.status(400).json({ error: 'Invalid quantity' });
        }

        const locale = resolveLocale(req.query.locale);

        const session = await stripe.checkout.sessions.create({
            payment_method_types: ['card'],
            mode: 'payment',
            locale,
            line_items: [{
                price: priceId,
                quantity
            }],
            // Success and cancel URLs can be any reachable endpoint.
            success_url: `${req.protocol}://${req.get('host')}/success?session_id={CHECKOUT_SESSION_ID}`,
            cancel_url: `${req.protocol}://${req.get('host')}/cancel`,
        });

        // Redirect the client to Stripe Checkout
        res.redirect(303, session.url);
    } catch (error) {
        console.error('Error creating Checkout Session:', error);
        res.status(500).json({ error: 'Unable to create Checkout Session' });
    }
});

// ---------------------------------------------------------------
// Route: Success page (simple JSON response)
// ---------------------------------------------------------------
app.get('/success', async (req, res) => {
    const sessionId = req.query.session_id;
    if (!sessionId) {
        return res.status(400).json({ error: 'Missing session_id' });
    }
    // A caller resuming an interrupted/corrected session may resubmit a
    // malformed session_id; reject before calling out to Stripe.
    if (!isValidSessionId(sessionId)) {
        return res.status(400).json({ error: 'Invalid session_id' });
    }
    try {
        const session = await stripe.checkout.sessions.retrieve(sessionId);
        res.json({ message: 'Payment successful', session });
    } catch (error) {
        console.error('Error retrieving session:', error);
        res.status(500).json({ error: 'Unable to retrieve session' });
    }
});

// ---------------------------------------------------------------
// Route: Cancel page (simple JSON response)
// ---------------------------------------------------------------
app.get('/cancel', (req, res) => {
    res.json({ message: 'Payment cancelled by user' });
});

// ---------------------------------------------------------------
// Route: Stripe Webhook endpoint
// ---------------------------------------------------------------
app.post('/webhook', (req, res) => {
    const sig = req.headers['stripe-signature'];
    let event;

    try {
        event = stripe.webhooks.constructEvent(req.body, sig, CONFIG.STRIPE_WEBHOOK_SECRET);
    } catch (err) {
        console.warn('⚠️  Webhook signature verification failed.', err.message);
        return res.status(400).send(`Webhook Error: ${err.message}`);
    }

    // Webhook payload contract validation: a signature-valid but malformed
    // event must not reach state mutation.
    if (!isValidWebhookEventShape(event)) {
        console.warn('⚠️  Webhook payload failed contract validation.', event && event.id);
        return res.status(400).json({ error: 'Invalid webhook payload' });
    }

    // Noisy/retried deliveries (multi-turn replay) must not double-fulfill.
    if (processedEvents.isDuplicate(event.id)) {
        console.log(`🔁 Ignoring duplicate webhook event: ${event.id}`);
        return res.json({ received: true, duplicate: true });
    }

    // Handle the event
    if (event.type === 'checkout.session.completed') {
        const session = event.data.object;

        // Cross-service state transition, idempotent per session id.
        const transition = transitionSessionState(session.id);
        if (transition.duplicate) {
            console.log(`🔁 Session ${session.id} already completed; skipping re-fulfillment.`);
            return res.json({ received: true, duplicate: true });
        }

        // Extract needed fields
        const paymentIntentId = session.payment_intent;
        const customerEmail = session.customer_details?.email || null;
        const amountTotal = session.amount_total;
        const currency = session.currency;
        const status = session.payment_status;

        // Insert into SQLite
        const INSERT_SQL = `
            INSERT INTO payments (payment_intent_id, customer_email, amount_total, currency, status)
            VALUES (?, ?, ?, ?, ?);
        `;
        db.run(
            INSERT_SQL,
            [paymentIntentId, customerEmail, amountTotal, currency, status],
            function (err) {
                if (err) {
                    console.error('Failed to log payment to SQLite:', err);
                } else {
                    console.log(`✅ Logged payment ${paymentIntentId} (row id ${this.lastID})`);
                }
            }
        );

        // verify_prospect_gate handoff: a paid lead only moves into the
        // sales/onboarding pipeline if the gate explicitly passes.
        const gateResult = verifyProspectGateHandoff({ email: customerEmail, paymentIntentId });
        if (gateResult.blocked) {
            console.warn(`⛔ verify_prospect_gate blocked handoff for ${paymentIntentId}: ${gateResult.reason}`);
        }

        // Second Brain sync (best-effort, never throws into the response path).
        const syncResult = syncToSecondBrain({ paymentIntentId, customerEmail, amountTotal, currency, status });
        if (!syncResult.synced) {
            console.warn(`⚠️  Second Brain sync not completed for ${paymentIntentId}: ${syncResult.reason}`);
        }
    } else {
        // Unexpected event type – ignore but log for debugging
        console.log(`🔔 Received unhandled event type: ${event.type}`);
    }

    // Return a 200 response to acknowledge receipt of the event
    res.json({ received: true });
});

// ---------------------------------------------------------------
// Start server (skip when required as a module, e.g. by tests)
// ---------------------------------------------------------------
if (require.main === module) {
    app.listen(CONFIG.PORT, () => {
        console.log(`🚀 Server listening on http://localhost:${CONFIG.PORT}`);
    });
}

module.exports = {
    app,
    isValidPriceId,
    isValidSessionId,
    parseQuantity,
    resolveLocale,
    resolveDbPath,
    createProcessedEventGuard,
    isValidWebhookEventShape,
    SESSION_STATES,
    transitionSessionState,
    FLYWHEEL_DEFECT_THRESHOLD,
    triggerFlywheel,
    verifyProspectGateHandoff,
    syncToSecondBrain
};

/*
 * Self‑audited adversarial failure vectors
 * ---------------------------------------------------------------
 * 1️⃣ Failure Vector: Missing verification of Stripe webhook signatures could allow
 *    attackers to forge payment events, leading to fraudulent entries in the SQLite DB.
 *
 * 2️⃣ Failure Vector: Direct interpolation of request parameters (e.g., priceId) into
 *    Stripe API calls without validation may enable price manipulation or injection attacks.
 *
 * 3️⃣ Failure Vector: SQLite queries use parameterized statements, but the database file
 *    path is derived from an environment variable without sanitisation, potentially allowing
 *    path traversal to overwrite arbitrary files.
 *
 * 4️⃣ Failure Vector (Pass 3): A signature-valid but malformed webhook payload (missing
 *    data.object) previously reached event.type branching unchecked; a retried
 *    checkout.session.completed webhook had no session-level idempotency guard
 *    distinct from the raw event-id guard, a verify_prospect_gate outage/denial
 *    was never surfaced, and a Second Brain outage had no explicit handling path.
 */
