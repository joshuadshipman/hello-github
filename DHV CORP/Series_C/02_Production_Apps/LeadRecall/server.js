// @sot-exempt
const path = require('path');
const fs = require('fs');
let envPath = path.join(__dirname, '.env');
if (!fs.existsSync(envPath)) envPath = path.join(__dirname, '../../../../.env');
if (!fs.existsSync(envPath)) envPath = path.join(__dirname, '../../../.env');
require('dotenv').config({ path: envPath });

const express = require('express');
const sqlite3 = require('sqlite3').verbose();
const twilio = require('twilio');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const winston = require('winston');
const morgan = require('morgan');
const stripeManager = require('./stripe');
const crypto = require('crypto');
const tcpa = require('./tcpa');

// ==========================================
// ENTERPRISE LOGGING (WINSTON)
// ==========================================
const logger = winston.createLogger({
    level: 'info',
    format: winston.format.combine(
        winston.format.timestamp(),
        winston.format.json()
    ),
    transports: [
        new winston.transports.Console({
            format: winston.format.combine(
                winston.format.colorize(),
                winston.format.simple()
            )
        }),
        new winston.transports.File({ filename: path.join(__dirname, 'logs', 'error.log'), level: 'error' }),
        new winston.transports.File({ filename: path.join(__dirname, 'logs', 'combined.log') })
    ]
});

// ==========================================
// APP INIT & SECURITY MIDDLEWARE
// ==========================================
const app = express();
app.set('trust proxy', 1);
app.use(helmet({
    contentSecurityPolicy: false // Allow external CDN fonts/styles for UI
}));
app.use(express.json({
    verify: (req, res, buf) => {
        req.rawBody = buf.toString(); // Store raw body for Stripe signature verification
    }
}));
app.use(express.urlencoded({ extended: true }));

// Serve static frontend files from 'public' folder
app.use(express.static(path.join(__dirname, 'public')));

// HTTP request logging
app.use(morgan('combined', { stream: { write: message => logger.info(message.trim()) } }));
// Rate Limiting (Prevent abuse on public endpoints)
const apiLimiter = rateLimit({
    windowMs: 15 * 60 * 1000, // 15 minutes
    max: 100, // limit each IP to 100 requests per windowMs
    message: { error: 'Too many requests from this IP, please try again later.' }
});
app.use('/api/', apiLimiter);

// ==========================================
// DATABASE INIT
// ==========================================
const dbPath = path.join(__dirname, 'leads.sqlite');
const db = new sqlite3.Database(dbPath, (err) => {
    if (err) {
        logger.error(`Database connection failed: ${err.message}`);
        process.exit(1);
    }
    // Prevent SQLite lockups under concurrent transactions
    db.configure("busyTimeout", 10000);
    // Ensure table exists
    db.run(`CREATE TABLE IF NOT EXISTS leads (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        phone_number TEXT NOT NULL UNIQUE,
        name TEXT,
        status TEXT DEFAULT 'uncontacted', -- 'uncontacted', 'contacted', 'replied'
        last_contacted DATETIME
    )`, (schemaErr) => {
        if (schemaErr) {
            logger.error(`Database schema creation failed: ${schemaErr.message}`);
        } else {
            logger.info('Database schema verified/initialized.');
            
            // Initialize Stripe Payments schema
            db.run(`CREATE TABLE IF NOT EXISTS payments (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                session_id TEXT NOT NULL UNIQUE,
                customer_email TEXT,
                amount_total INTEGER,
                currency TEXT,
                payment_status TEXT,
                created_at DATETIME DEFAULT CURRENT_TIMESTAMP
            )`, (payErr) => {
                if (payErr) {
                    logger.error(`Failed to initialize payments schema: ${payErr.message}`);
                } else {
                    logger.info('Payments schema verified/initialized.');
                }
            });

            // Analytics event ledger: every send/failure/reply/click lands here so the
            // dashboard computes CTR and opt-in rates from recorded events, never estimates.
            db.run(`CREATE TABLE IF NOT EXISTS sms_events (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                lead_id INTEGER,
                phone_number TEXT,
                event_type TEXT NOT NULL, -- 'sent' | 'sent_dry' | 'failed' | 'reply' | 'click'
                detail TEXT,
                created_at DATETIME DEFAULT CURRENT_TIMESTAMP
            )`, (evErr) => {
                if (evErr) logger.error(`Failed to initialize sms_events schema: ${evErr.message}`);
                else logger.info('sms_events schema verified/initialized.');
            });

            // Booked appointments (populated by the booking bot / manual API hook).
            db.run(`CREATE TABLE IF NOT EXISTS appointments (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                lead_id INTEGER,
                phone_number TEXT,
                source TEXT DEFAULT 'api',
                scheduled_for TEXT,
                created_at DATETIME DEFAULT CURRENT_TIMESTAMP
            )`, (apErr) => {
                if (apErr) logger.error(`Failed to initialize appointments schema: ${apErr.message}`);
                else logger.info('appointments schema verified/initialized.');
            });

            // Per-lead click-tracking token used by the /r/:token redirect.
            db.run(`ALTER TABLE leads ADD COLUMN tracking_token TEXT`, (altErr) => {
                if (altErr && !/duplicate column/i.test(altErr.message)) {
                    logger.error(`Failed to add tracking_token column: ${altErr.message}`);
                }
            });

            // TCPA: opt-out flag — a lead who texted STOP is never messaged again.
            db.run(`ALTER TABLE leads ADD COLUMN opted_out INTEGER DEFAULT 0`, (ooErr) => {
                if (ooErr && !/duplicate column/i.test(ooErr.message)) {
                    logger.error(`Failed to add opted_out column: ${ooErr.message}`);
                }
            });

            // TCPA: standalone suppression list. A STOP from a number that is not
            // (or not yet) in the leads table must still persist — the leads-column
            // flag alone silently drops those opt-outs.
            db.run(`CREATE TABLE IF NOT EXISTS suppression (
                phone_number TEXT PRIMARY KEY,
                reason TEXT,
                created_at DATETIME DEFAULT CURRENT_TIMESTAMP
            )`, (supErr) => {
                if (supErr) logger.error(`Failed to initialize suppression schema: ${supErr.message}`);
                else logger.info('suppression schema verified/initialized.');
            });
        }
    });
});

// ==========================================
// AUTHENTICATION MIDDLEWARE
// ==========================================
const requireApiKey = (req, res, next) => {
    const apiKey = req.header('X-API-KEY');
    const agentAngelApiKey = process.env.AGENTANGEL_API_KEY;
    if (!agentAngelApiKey) {
        logger.error('Fatal: AGENTANGEL_API_KEY is not configured in the environment.');
        return res.status(500).json({ error: 'Internal Server Error: API Key configuration missing' });
    }
    if (!apiKey || apiKey !== agentAngelApiKey) {
        logger.warn(`Unauthorized API access attempt from IP: ${req.ip}`);
        return res.status(401).json({ error: 'Unauthorized: Invalid API Key' });
    }
    next();
};

// ==========================================
// ANALYTICS EVENT RECORDER
// ==========================================
// Fire-and-forget: analytics must never block or fail a dispatch.
const recordEvent = (leadId, phoneNumber, eventType, detail) => {
    db.run(
        "INSERT INTO sms_events (lead_id, phone_number, event_type, detail) VALUES (?, ?, ?, ?)",
        [leadId || null, phoneNumber || null, eventType, detail || null],
        (err) => { if (err) logger.error(`Failed to record sms_event '${eventType}': ${err.message}`); }
    );
};

// Opt-out state lookup. Fails CLOSED: if consent state can't be verified, don't send.
// Checks BOTH the standalone suppression list and the per-lead flag.
const isOptedOut = (phoneNumber) => new Promise((resolve) => {
    db.get(
        `SELECT 1 AS hit FROM suppression WHERE phone_number = ?
         UNION ALL
         SELECT 1 FROM leads WHERE phone_number = ? AND opted_out = 1
         LIMIT 1`,
        [phoneNumber, phoneNumber],
        (err, row) => {
            if (err) {
                logger.error(`Opt-out lookup failed for ${phoneNumber}: ${err.message}`);
                return resolve(true);
            }
            resolve(!!row);
        }
    );
});

// ==========================================
// TWILIO INIT
// ==========================================
const twilioAccountSid = process.env.TWILIO_ACCOUNT_SID;
const twilioAuthToken = process.env.TWILIO_AUTH_TOKEN;
const twilioPhoneNumber = process.env.TWILIO_PHONE_NUMBER;

logger.info(`Env Check: TWILIO_ACCOUNT_SID=${twilioAccountSid ? 'PRESENT' : 'MISSING'}, TWILIO_AUTH_TOKEN=${twilioAuthToken ? 'PRESENT' : 'MISSING'}, TWILIO_PHONE_NUMBER=${twilioPhoneNumber ? 'PRESENT' : 'MISSING'}, STRIPE_SECRET_KEY=${process.env.STRIPE_SECRET_KEY ? 'PRESENT' : 'MISSING'}`);

if (!twilioAccountSid || !twilioAuthToken) {
    logger.warn('Twilio credentials missing. SMS dispatches will run in DRY-RUN mode.');
}

// Production boot guard: a deployed service must never silently fake sends.
// Set REQUIRE_LIVE_SMS=1 in the service env to make DRY-RUN a fatal misconfig.
if (process.env.REQUIRE_LIVE_SMS === '1' && (!twilioAccountSid || !twilioAuthToken || !twilioPhoneNumber)) {
    logger.error('REQUIRE_LIVE_SMS=1 but Twilio credentials are missing — refusing to boot in DRY-RUN mode.');
    process.exit(1);
}

const twilioClient = (twilioAccountSid && twilioAuthToken) 
    ? twilio(twilioAccountSid, twilioAuthToken) 
    : null;

// ==========================================
// ENDPOINT: Ingest Dead Leads
// ==========================================
app.post('/api/leads', requireApiKey, (req, res) => {
    const { leads } = req.body;
    
    if (!leads || !Array.isArray(leads)) {
        return res.status(400).json({ error: 'Expected an array of leads' });
    }

    if (leads.length === 0) {
        return res.json({ message: 'No leads provided for ingestion.' });
    }

    // SQLite parameter limits require chunking. Max parameters = 999.
    const chunkSize = 200;
    const chunks = [];
    for (let i = 0; i < leads.length; i += chunkSize) {
        chunks.push(leads.slice(i, i + chunkSize));
    }

    let processed = 0;
    let errors = 0;

    const processNextChunk = (index) => {
        if (index >= chunks.length) {
            logger.info(`Lead ingestion completed. Processed: ${processed}, Errors: ${errors}`);
            return res.json({ message: `Successfully processed ${processed} lead ingestion records.` });
        }

        const chunk = chunks[index];
        const placeholders = chunk.map(() => '(?, ?, ?, ?)').join(', ');
        const sql = `INSERT OR IGNORE INTO leads (phone_number, name, status, last_contacted) VALUES ${placeholders}`;
        const params = [];
        chunk.forEach(lead => {
            params.push(lead.phone_number, lead.name, 'uncontacted', null);
        });

        db.run(sql, params, function(err) {
            if (err) {
                logger.error(`Database chunk insert failed: ${err.message}`);
                errors += chunk.length;
            } else {
                processed += this.changes;
            }
            processNextChunk(index + 1);
        });
    };

    processNextChunk(0);
});

// ==========================================
// ENDPOINT: Trigger SMS Campaign
// ==========================================
app.post('/api/campaign/start', requireApiKey, (req, res) => {
    const { messageTemplate } = req.body;
    if (!messageTemplate) {
        return res.status(400).json({ error: 'messageTemplate is required' });
    }

    // TCPA quiet hours: campaigns cannot start inside the 9pm–8am window.
    if (tcpa.isQuietHours()) {
        recordEvent(null, null, 'suppressed_quiet_hours', 'campaign start blocked by quiet-hours gate');
        return res.status(409).json({
            error: `Quiet hours: campaign sends are blocked ${tcpa.QUIET_START}:00–${tcpa.QUIET_END}:00 ${tcpa.QUIET_TZ}. TCPA safe window is 8am–9pm. Try again after ${tcpa.QUIET_END}:00.`
        });
    }

    // Base URL for tracked {{link}} placeholders; env override wins for tunneled deployments.
    const baseUrl = process.env.PUBLIC_BASE_URL || `${req.protocol}://${req.get('host')}`;
    const wantsLink = messageTemplate.includes('{{link}}');

    db.all(`SELECT id, phone_number, name, tracking_token FROM leads
            WHERE status = 'uncontacted' AND (opted_out IS NULL OR opted_out = 0)
            AND phone_number NOT IN (SELECT phone_number FROM suppression)`, [], (err, rows) => {
        if (err) {
            logger.error(`Fetch leads failed: ${err.message}`);
            return res.status(500).json({ error: 'Failed to fetch leads' });
        }

        if (rows.length === 0) {
            return res.json({ message: 'No uncontacted leads found.', sentCount: 0 });
        }

        // Return immediate accepted response to prevent HTTP timeouts
        res.json({
            message: 'Campaign sequence initiated in background.',
            totalLeads: rows.length
        });

        const ensureTrackingToken = (lead) => new Promise((resolve) => {
            if (lead.tracking_token) return resolve(lead.tracking_token);
            const token = crypto.randomBytes(9).toString('base64url');
            db.run("UPDATE leads SET tracking_token = ? WHERE id = ?", [token, lead.id], (tokenErr) => {
                if (tokenErr) {
                    logger.error(`Failed to persist tracking token for lead ${lead.id}: ${tokenErr.message}`);
                    return resolve(null); // send without a tracked link rather than dropping the SMS
                }
                resolve(token);
            });
        });

        // Run sequential dispatch asynchronously in background
        (async () => {
            let sentCount = 0;   // real Twilio sends ONLY — never conflate with dry-runs
            let dryCount = 0;    // dry-run "would send" count
            let failedCount = 0;
            let skippedCount = 0; // opted out mid-run, caught by the live re-check below

            for (const lead of rows) {
                // A long campaign can run into 9pm: stop dispatching the moment quiet hours start.
                if (tcpa.isQuietHours()) {
                    logger.warn(`Campaign halted at quiet hours; ${rows.length - sentCount - dryCount - failedCount - skippedCount} leads left uncontacted for the next run.`);
                    recordEvent(lead.id, lead.phone_number, 'suppressed_quiet_hours', 'campaign crossed into quiet hours');
                    break;
                }
                // Cross-system seam: a lead can text STOP and hit /webhook/sms
                // mid-campaign, long after this lead list was loaded from the DB.
                // Re-check live opt-out/suppression state right before every send
                // rather than trusting the snapshot taken when the loop started.
                if (await isOptedOut(lead.phone_number)) {
                    logger.info(`[Campaign] ${lead.phone_number} opted out mid-run — skipping.`);
                    recordEvent(lead.id, lead.phone_number, 'suppressed_opt_out', 'opted out during campaign run');
                    skippedCount++;
                    continue;
                }

                let personalizedMessage = messageTemplate.replace('{{name}}', lead.name || 'there');
                if (wantsLink) {
                    const token = await ensureTrackingToken(lead);
                    personalizedMessage = personalizedMessage.replace('{{link}}', token ? `${baseUrl}/r/${token}` : baseUrl);
                }

                try {
                    if (twilioClient && twilioPhoneNumber) {
                        await twilioClient.messages.create({
                            body: personalizedMessage,
                            from: twilioPhoneNumber,
                            to: lead.phone_number
                        });

                        await new Promise((resolve, reject) => {
                            db.run("UPDATE leads SET status = 'contacted', last_contacted = CURRENT_TIMESTAMP WHERE id = ?", [lead.id], (dbErr) => {
                                if (dbErr) {
                                    logger.error(`Failed to update lead status: ${dbErr.message}`);
                                    reject(dbErr);
                                } else {
                                    resolve();
                                }
                            });
                        });
                        recordEvent(lead.id, lead.phone_number, 'sent', 'campaign');
                        sentCount++;
                    } else {
                        logger.info(`[DRY RUN] Would send to ${lead.phone_number}: ${personalizedMessage}`);
                        recordEvent(lead.id, lead.phone_number, 'sent_dry', 'campaign dry-run (no Twilio creds)');
                        dryCount++;
                    }
                } catch (smsError) {
                    logger.error(`Campaign send failed to ${lead.phone_number}: ${smsError.message}`);
                    recordEvent(lead.id, lead.phone_number, 'failed', smsError.message);
                    failedCount++;
                }
            }
            logger.info(`Background campaign finished. Sent: ${sentCount}, Dry-run: ${dryCount}, Failed: ${failedCount}, Skipped (opted out mid-run): ${skippedCount}`);
        })();
    });
});

// ==========================================
// ENDPOINT: Twilio Webhook for Replies (Secure)
// ==========================================
// The twilio.webhook() middleware ensures the request actually came from Twilio
const webhookAuth = twilioAuthToken 
    ? twilio.webhook({ validate: true }) 
    : (req, res, next) => {
        logger.error('Webhook signature validation failed: TWILIO_AUTH_TOKEN is not configured.');
        return res.status(401).send('Webhook Configuration Error');
    };

app.post('/webhook/sms', webhookAuth, (req, res) => {
    const fromNumber = req.body.From;
    const incomingMsg = req.body.Body || '';

    logger.info(`[Webhook] SMS received from ${fromNumber}: ${incomingMsg}`);

    const twiml = new twilio.twiml.MessagingResponse();

    // TCPA keyword handling comes BEFORE any marketing auto-reply.
    if (tcpa.isOptOut(incomingMsg)) {
        db.run("UPDATE leads SET opted_out = 1 WHERE phone_number = ?", [fromNumber], (err) => {
            if (err) logger.error(`Failed to set opt-out for ${fromNumber}: ${err.message}`);
        });
        // Standalone suppression row: persists even when the number has no leads row.
        db.run("INSERT OR REPLACE INTO suppression (phone_number, reason) VALUES (?, ?)",
            [fromNumber, `sms:${tcpa.normalizeKeyword(incomingMsg)}`], (err) => {
                if (err) logger.error(`Failed to add suppression row for ${fromNumber}: ${err.message}`);
            });
        recordEvent(null, fromNumber, 'opt_out', tcpa.normalizeKeyword(incomingMsg));
        // Empty TwiML on purpose: Twilio Advanced Opt-Out sends the carrier-compliant
        // confirmation; replying here would double-message a STOP.
        res.type('text/xml');
        return res.send(twiml.toString());
    }
    if (tcpa.isOptIn(incomingMsg)) {
        db.run("UPDATE leads SET opted_out = 0 WHERE phone_number = ?", [fromNumber], (err) => {
            if (err) logger.error(`Failed to clear opt-out for ${fromNumber}: ${err.message}`);
        });
        db.run("DELETE FROM suppression WHERE phone_number = ?", [fromNumber], (err) => {
            if (err) logger.error(`Failed to clear suppression row for ${fromNumber}: ${err.message}`);
        });
        recordEvent(null, fromNumber, 'opt_in', tcpa.normalizeKeyword(incomingMsg));
        res.type('text/xml');
        return res.send(twiml.toString());
    }
    if (tcpa.isHelp(incomingMsg)) {
        recordEvent(null, fromNumber, 'help', null);
        twiml.message(process.env.HELP_MESSAGE || 'This number sends appointment follow-ups on behalf of the business you contacted. Msg&data rates may apply. Reply STOP to opt out.');
        res.type('text/xml');
        return res.send(twiml.toString());
    }

    // Update lead status to 'replied'
    db.run("UPDATE leads SET status = 'replied' WHERE phone_number = ?", [fromNumber], function(err) {
        if (err) {
            logger.error(`Failed to update lead status on reply: ${err.message}`);
        }
    });
    recordEvent(null, fromNumber, 'reply', (incomingMsg || '').slice(0, 160));

    // Neutral, highly-converting response for any local service biz
    twiml.message('Thanks for getting back to us! A member of our team will call you shortly to get you scheduled.');

    res.type('text/xml');
    res.send(twiml.toString());
});

// ==========================================
// MISSED-CALL TEXT-BACK (the core LeadRecall trigger)
// ==========================================
// TCPA basis: the caller just dialed the business themselves (established business
// relationship, number provided by them). Opt-out and quiet hours remain hard gates.
const handleMissedCall = async (callerNumber, reason) => {
    if (!callerNumber) return;
    try {
        recordEvent(null, callerNumber, 'missed_call', reason);
        if (await isOptedOut(callerNumber)) {
            logger.info(`[MissedCall] ${callerNumber} is opted out — no text-back.`);
            recordEvent(null, callerNumber, 'suppressed_opt_out', 'missed-call text-back');
            return;
        }
        await new Promise((resolve) => db.run(
            "INSERT OR IGNORE INTO leads (phone_number, name, status, last_contacted) VALUES (?, NULL, 'uncontacted', NULL)",
            [callerNumber], () => resolve()
        ));
        if (tcpa.isQuietHours()) {
            logger.info(`[MissedCall] Quiet hours — text-back to ${callerNumber} suppressed.`);
            recordEvent(null, callerNumber, 'suppressed_quiet_hours', 'missed-call text-back');
            return;
        }
        // First-contact message must carry the STOP disclosure.
        const template = process.env.MISSED_CALL_TEMPLATE ||
            "Sorry we missed your call! This is {{business}} — reply here and we'll get you scheduled, or call back any time. Reply STOP to opt out.";
        const message = template.replace('{{business}}', process.env.BUSINESS_NAME || 'our team');
        if (twilioClient && twilioPhoneNumber) {
            await twilioClient.messages.create({ body: message, from: twilioPhoneNumber, to: callerNumber });
            db.run("UPDATE leads SET status = 'contacted', last_contacted = CURRENT_TIMESTAMP WHERE phone_number = ?", [callerNumber], () => {});
            recordEvent(null, callerNumber, 'sent', `missed-call text-back (${reason})`);
            logger.info(`[MissedCall] Text-back sent to ${callerNumber}`);
        } else {
            recordEvent(null, callerNumber, 'sent_dry', `missed-call text-back dry-run (${reason})`);
            logger.info(`[DRY RUN] Missed-call text-back to ${callerNumber}: ${message}`);
        }
    } catch (err) {
        logger.error(`[MissedCall] text-back failed for ${callerNumber}: ${err.message}`);
        recordEvent(null, callerNumber, 'failed', `missed-call text-back: ${err.message}`);
    }
};

// Point the Twilio number's VOICE webhook here. With FORWARD_TO_NUMBER set, the
// call rings the owner's real phone and the dial action reports the outcome to
// /webhook/voice-status. Without it (demo mode), the caller hears a short message
// and the text-back fires immediately.
app.post('/webhook/voice', webhookAuth, (req, res) => {
    const twiml = new twilio.twiml.VoiceResponse();
    const forwardTo = process.env.FORWARD_TO_NUMBER;
    if (forwardTo) {
        const dial = twiml.dial({
            timeout: parseInt(process.env.FORWARD_TIMEOUT_SECONDS || '20', 10),
            action: '/webhook/voice-status',
            method: 'POST'
        });
        dial.number(forwardTo);
    } else {
        twiml.say('Thanks for calling. We are helping other customers right now — we are texting you as we speak to get you scheduled.');
        handleMissedCall(req.body.From, 'demo-no-forward');
    }
    res.type('text/xml');
    res.send(twiml.toString());
});

// Dial-action / status callback: fires after the forwarded call attempt finishes.
// Also usable directly as a number-level status callback (CallStatus fallback).
app.post('/webhook/voice-status', webhookAuth, (req, res) => {
    const dialStatus = req.body.DialCallStatus || req.body.CallStatus;
    const caller = req.body.From;
    logger.info(`[Voice] Call from ${caller} finished with status: ${dialStatus}`);

    const missed = ['no-answer', 'busy', 'failed', 'canceled'].includes(dialStatus);
    if (missed) handleMissedCall(caller, dialStatus);

    const twiml = new twilio.twiml.VoiceResponse();
    if (missed) {
        twiml.say('Sorry we missed you. We are texting you right now.');
    }
    res.type('text/xml');
    res.send(twiml.toString());
});

// ==========================================
// ENDPOINT: Get Lead Status List
// ==========================================
app.get('/api/leads/status', requireApiKey, (req, res) => {
    db.all("SELECT id, phone_number, name, status, last_contacted FROM leads ORDER BY id DESC", [], (err, rows) => {
        if (err) {
            logger.error(`Failed to fetch status list: ${err.message}`);
            return res.status(500).json({ error: 'Failed to fetch status list' });
        }
        res.json({ leads: rows });
    });
});

// ==========================================
// ENDPOINT: Tracked-Link Click Redirect
// ==========================================
// Campaign templates using {{link}} resolve to /r/<token>; each hit is a real
// recorded click, then the visitor lands on the configured booking page.
app.get('/r/:token', (req, res) => {
    const token = req.params.token;
    if (!/^[A-Za-z0-9_-]{6,32}$/.test(token)) {
        return res.status(400).send('Invalid link');
    }
    db.get("SELECT id, phone_number FROM leads WHERE tracking_token = ?", [token], (err, row) => {
        if (err) logger.error(`Click lookup failed: ${err.message}`);
        if (row) recordEvent(row.id, row.phone_number, 'click', 'tracked link');
        const dest = process.env.BOOKING_REDIRECT_URL || '/index.html';
        res.redirect(302, dest);
    });
});

// ==========================================
// ENDPOINT: Campaign Analytics Stats
// ==========================================
app.get('/api/stats', requireApiKey, (req, res) => {
    const stats = {};
    db.all("SELECT status, COUNT(*) AS n FROM leads GROUP BY status", [], (err, statusRows) => {
        if (err) {
            logger.error(`Stats query failed (leads): ${err.message}`);
            return res.status(500).json({ error: 'Failed to compute stats' });
        }
        stats.funnel = { uncontacted: 0, contacted: 0, replied: 0 };
        statusRows.forEach(r => { stats.funnel[r.status] = r.n; });
        stats.totalLeads = statusRows.reduce((acc, r) => acc + r.n, 0);

        db.all("SELECT event_type, COUNT(*) AS n FROM sms_events GROUP BY event_type", [], (evErr, evRows) => {
            if (evErr) {
                logger.error(`Stats query failed (events): ${evErr.message}`);
                return res.status(500).json({ error: 'Failed to compute stats' });
            }
            stats.events = { sent: 0, sent_dry: 0, failed: 0, reply: 0, click: 0 };
            evRows.forEach(r => { stats.events[r.event_type] = r.n; });

            const reached = stats.funnel.contacted + stats.funnel.replied;
            stats.rates = {
                // CTR and opt-in are computed over REAL sends only; dry-run sends are excluded.
                ctrPct: stats.events.sent > 0 ? Math.round(1000 * stats.events.click / stats.events.sent) / 10 : null,
                optInPct: reached > 0 ? Math.round(1000 * stats.funnel.replied / reached) / 10 : null
            };

            db.all("SELECT strftime('%Y-%m-%d', created_at) AS day, event_type, COUNT(*) AS n FROM sms_events GROUP BY day, event_type ORDER BY day", [], (dayErr, dayRows) => {
                if (dayErr) {
                    logger.error(`Stats query failed (events by day): ${dayErr.message}`);
                    return res.status(500).json({ error: 'Failed to compute stats' });
                }
                stats.eventsByDay = dayRows;

                db.get("SELECT COUNT(*) AS n FROM appointments", [], (apErr, apRow) => {
                    if (apErr) {
                        logger.error(`Stats query failed (appointments): ${apErr.message}`);
                        return res.status(500).json({ error: 'Failed to compute stats' });
                    }
                    stats.appointments = apRow.n;
                    stats.generatedAt = new Date().toISOString();
                    res.json(stats);
                });
            });
        });
    });
});

// ==========================================
// ENDPOINT: Record Booked Appointment
// ==========================================
// Integration hook for the booking bot (or manual ops) — appointments shown on
// the dashboard only ever come from rows recorded here.
app.post('/api/appointments', requireApiKey, (req, res) => {
    const { phone_number, scheduled_for, source } = req.body || {};
    if (!phone_number) {
        return res.status(400).json({ error: 'phone_number is required' });
    }
    db.get("SELECT id FROM leads WHERE phone_number = ?", [phone_number], (err, lead) => {
        if (err) {
            logger.error(`Appointment lead lookup failed: ${err.message}`);
            return res.status(500).json({ error: 'Failed to record appointment' });
        }
        db.run(
            "INSERT INTO appointments (lead_id, phone_number, source, scheduled_for) VALUES (?, ?, ?, ?)",
            [lead ? lead.id : null, phone_number, source || 'api', scheduled_for || null],
            function (insErr) {
                if (insErr) {
                    logger.error(`Failed to record appointment: ${insErr.message}`);
                    return res.status(500).json({ error: 'Failed to record appointment' });
                }
                logger.info(`Appointment recorded (id ${this.lastID}) for ${phone_number}`);
                res.json({ ok: true, id: this.lastID });
            }
        );
    });
});

// ==========================================
// ENDPOINT: Stripe Checkout Session
// ==========================================
app.get('/api/checkout', async (req, res) => {
    try {
        const host = `${req.protocol}://${req.get('host')}`;
        const email = req.query.email;
        const clientId = req.query.client_id;

        if (!email) {
            return res.status(400).json({ error: 'Missing required query parameter: email' });
        }
        if (!clientId) {
            return res.status(400).json({ error: 'Missing required query parameter: client_id' });
        }

        // Strict validation
        const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
        if (!emailRegex.test(email)) {
            return res.status(400).json({ error: 'Invalid email parameter format' });
        }
        const clientRegex = /^[a-zA-Z0-9_-]+$/;
        if (!clientRegex.test(clientId)) {
            return res.status(400).json({ error: 'Invalid client_id parameter format' });
        }

        const session = await stripeManager.createCheckoutSession({
            customerEmail: email,
            priceId: process.env.STRIPE_PRICE_ID || undefined,
            successUrl: `${host}/index.html?payment=success&session_id={CHECKOUT_SESSION_ID}`,
            cancelUrl: `${host}/index.html?payment=cancelled`,
            mode: 'payment',
            clientReferenceId: clientId
        });
        res.json({ url: session.url });
    } catch (err) {
        logger.error(`Failed to create Stripe Checkout session: ${err.message}`);
        res.status(500).json({ error: err.message });
    }
});

// ==========================================
// ENDPOINT: Stripe Webhook Listener (Secure)
// ==========================================
app.post('/webhook/stripe', async (req, res) => {
    const sig = req.headers['stripe-signature'];
    const payload = req.rawBody || req.body;
    const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;

    try {
        const event = stripeManager.verifyWebhook(payload, sig, webhookSecret);
        
        if (event.type === 'checkout.session.completed') {
            const session = event.data.object;
            await stripeManager.processCompletedSession(session, async (sess) => {
                return new Promise((resolve, reject) => {
                    const stmt = db.prepare(`
                        INSERT INTO payments (session_id, customer_email, amount_total, currency, payment_status)
                        VALUES (?, ?, ?, ?, ?)
                        ON CONFLICT(session_id) DO UPDATE SET payment_status=excluded.payment_status
                    `);
                    stmt.run([
                        sess.id,
                        sess.customer_email || (sess.customer_details && sess.customer_details.email) || 'unknown',
                        sess.amount_total,
                        sess.currency,
                        sess.payment_status
                    ], function(dbErr) {
                        stmt.finalize();
                        if (dbErr) {
                            logger.error(`Failed to save payment: ${dbErr.message}`);
                            reject(dbErr);
                        } else {
                            logger.info(`Successfully recorded payment with row ID: ${this.lastID}`);
                            resolve(true);
                        }
                    });
                });
            });
        }
        res.json({ received: true, type: event.type });
    } catch (err) {
        logger.error(`Stripe Webhook handler failed: ${err.message}`);
        res.status(400).send(`Webhook Error: ${err.message}`);
    }
});

// ==========================================
// MODEL CONTEXT PROTOCOL (MCP) OVER SSE
// ==========================================
const mcpSessions = new Map();

// SSE Connection Endpoint
app.get('/mcp/sse', (req, res) => {
    res.writeHead(200, {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache',
        'Connection': 'keep-alive'
    });

    const clientId = Math.random().toString(36).substring(2, 15) + Date.now().toString(36);
    mcpSessions.set(clientId, res);

    logger.info(`[MCP] Client connected. Session ID: ${clientId}`);

    // Send endpoint event to the client
    res.write(`event: endpoint\n`);
    res.write(`data: /mcp/message?client_id=${clientId}\n\n`);

    req.on('close', () => {
        mcpSessions.delete(clientId);
        logger.info(`[MCP] Client disconnected. Session ID: ${clientId}`);
    });
});

// JSON-RPC Message Endpoint
app.post('/mcp/message', (req, res) => {
    const clientId = req.query.client_id;
    if (!clientId || !mcpSessions.has(clientId)) {
        return res.status(400).json({ error: 'Invalid or missing client_id session' });
    }

    const request = req.body;
    const sessionStream = mcpSessions.get(clientId);

    const sendResponse = (id, result, error) => {
        const responsePayload = { jsonrpc: '2.0', id };
        if (error) {
            responsePayload.error = error;
        } else {
            responsePayload.result = result;
        }
        
        sessionStream.write(`event: message\n`);
        sessionStream.write(`data: ${JSON.stringify(responsePayload)}\n\n`);
    };

    // Handle JSON-RPC method
    const { method, params, id } = request;
    logger.info(`[MCP] Received request: ${method} from client ${clientId}`);

    if (method === 'initialize') {
        res.status(200).json({ status: 'accepted' });
        return sendResponse(id, {
            protocolVersion: '2024-11-05',
            capabilities: {
                tools: {}
            },
            serverInfo: {
                name: 'dhv-leadrecall-mcp',
                version: '1.0'
            }
        });
    }

    if (method === 'tools/list') {
        res.status(200).json({ status: 'accepted' });
        return sendResponse(id, {
            tools: [
                {
                    name: 'get_lead_status',
                    description: 'Get status, name, and last contacted timestamp of a lead by phone number from LeadRecall database.',
                    inputSchema: {
                        type: 'object',
                        properties: {
                            phone_number: {
                                type: 'string',
                                description: 'The phone number of the lead (e.g., +14699166767).'
                            }
                        },
                        required: ['phone_number']
                    }
                },
                {
                    name: 'trigger_single_sms',
                    description: 'Trigger a single SMS dispatch to a lead.',
                    inputSchema: {
                        type: 'object',
                        properties: {
                            phone_number: {
                                type: 'string',
                                description: 'The recipient phone number.'
                            },
                            message: {
                                type: 'string',
                                description: 'The message body content.'
                            }
                        },
                        required: ['phone_number', 'message']
                    }
                },
                {
                    name: 'add_new_lead',
                    description: 'Add a new lead to the database.',
                    inputSchema: {
                        type: 'object',
                        properties: {
                            phone_number: {
                                type: 'string',
                                description: 'The phone number of the lead.'
                            },
                            name: {
                                type: 'string',
                                description: 'Name of the lead.'
                            }
                        },
                        required: ['phone_number', 'name']
                    }
                }
            ]
        });
    }

    if (method === 'tools/call') {
        res.status(200).json({ status: 'accepted' });
        const toolName = params.name;
        const args = params.arguments || {};

        if (toolName === 'get_lead_status') {
            const phone = args.phone_number;
            db.get("SELECT name, status, last_contacted FROM leads WHERE phone_number = ?", [phone], (err, row) => {
                if (err) {
                    return sendResponse(id, null, { code: -32603, message: `Database error: ${err.message}` });
                }
                if (!row) {
                    return sendResponse(id, {
                        content: [{ type: 'text', text: `No lead found for phone number: ${phone}` }]
                    });
                }
                return sendResponse(id, {
                    content: [{
                        type: 'text',
                        text: `Lead found. Name: ${row.name || 'Unknown'}, Status: ${row.status}, Last Contacted: ${row.last_contacted || 'Never'}`
                    }]
                });
            });
        } else if (toolName === 'trigger_single_sms') {
            const phone = args.phone_number;
            const msg = args.message;

            (async () => {
                try {
                    if (await isOptedOut(phone)) {
                        return sendResponse(id, null, { code: -32602, message: `Recipient ${phone} has opted out (TCPA) — send blocked.` });
                    }
                    if (tcpa.isQuietHours()) {
                        return sendResponse(id, null, { code: -32602, message: `Quiet hours (${tcpa.QUIET_START}:00–${tcpa.QUIET_END}:00 ${tcpa.QUIET_TZ}) — send blocked (TCPA).` });
                    }
                    if (twilioClient && twilioPhoneNumber) {
                        await twilioClient.messages.create({
                            body: msg,
                            from: twilioPhoneNumber,
                            to: phone
                        });

                        db.run("UPDATE leads SET status = 'contacted', last_contacted = CURRENT_TIMESTAMP WHERE phone_number = ?", [phone], (dbErr) => {
                            if (dbErr) {
                                logger.error(`Failed to update status on single SMS: ${dbErr.message}`);
                            }
                        });

                        return sendResponse(id, {
                            content: [{ type: 'text', text: `Successfully sent SMS to ${phone}.` }]
                        });
                    } else {
                        logger.info(`[MCP DRY RUN] SMS to ${phone}: ${msg}`);
                        return sendResponse(id, {
                            content: [{ type: 'text', text: `[DRY RUN] SMS to ${phone} logged successfully: "${msg}"` }]
                        });
                    }
                } catch (smsError) {
                    return sendResponse(id, null, { code: -32603, message: `Twilio send failed: ${smsError.message}` });
                }
            })();
        } else if (toolName === 'add_new_lead') {
            const phone = args.phone_number;
            const name = args.name;

            db.run("INSERT OR IGNORE INTO leads (phone_number, name, status, last_contacted) VALUES (?, ?, ?, ?)", [phone, name, 'uncontacted', null], function(err) {
                if (err) {
                    return sendResponse(id, null, { code: -32603, message: `Database insert failed: ${err.message}` });
                }
                const resultText = this.changes > 0
                    ? `Successfully added lead: ${name} (${phone})`
                    : `Lead with phone number ${phone} already exists.`;
                return sendResponse(id, {
                    content: [{ type: 'text', text: resultText }]
                });
            });
        } else {
            return sendResponse(id, null, { code: -32601, message: `Method not found: tool ${toolName}` });
        }
        return;
    }

    // Default response for notifications/initialized or unsupported methods
    res.status(200).json({ status: 'accepted' });
});

// ==========================================
// SERVER START
// ==========================================
const PORT = process.env.PORT || 3010; // Default to 3010 for local desktop microservice
app.listen(PORT, () => {
    logger.info(`AgentAngel.io DHV CORP Production Server running on port ${PORT}`);
});

// Graceful shutdown
process.on('SIGTERM', () => {
    logger.info('SIGTERM signal received: closing HTTP server');
    db.close();
    process.exit(0);
});
