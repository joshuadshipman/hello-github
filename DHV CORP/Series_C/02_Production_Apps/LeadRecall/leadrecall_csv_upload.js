/**
 * LeadRecall CSV Upload Service
 * --------------------------------
 * This script creates an Express server that:
 *   1. Serves the static UI from `public/`.
 *   2. Accepts CSV file uploads via `/upload`.
 *   3. Parses the CSV (expects a header row).
 *   4. Inserts each lead into a SQLite database (`leads.sqlite`).
 *   5. Returns JSON responses that the front‑end can render as visual
 *      success or error states (styled with the Liquid‑Glass & Chrome
 *      aesthetic variables).
 *
 * CSV parsing is implemented in-house (see `parseCsv` below) instead of via
 * the `csv-parse` package: that dependency was required by this file but
 * never declared/installed, so every upload crashed with MODULE_NOT_FOUND.
 * The in-house parser also lets the pure logic (`parseCsv`, `normalizeLead`,
 * `validateLead`) be unit-tested without booting Express/Multer/SQLite.
 */

const path = require('path');

// ---------------------------------------------------------------------------
// Configuration & Aesthetic Variables (Liquid Glass & Chrome)
// ---------------------------------------------------------------------------
const UI_VARS = {
    '--lg-bg':        'rgba(255,255,255,0.85)',   // Liquid‑Glass translucent background
    '--lg-shadow':    '0 4px 12px rgba(0,0,0,0.15)', // Soft shadow
    '--chrome-primary': '#4285F4',               // Google Chrome blue
    '--chrome-error':   '#EA4335',               // Chrome error red
    '--chrome-success': '#34A853'                // Chrome success green
};

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// ---------------------------------------------------------------------------
// Pure helpers (no I/O) — exported for direct unit testing.
// ---------------------------------------------------------------------------

/**
 * Minimal RFC4180-ish CSV parser: handles quoted fields (with embedded
 * commas/newlines/escaped "" quotes), CRLF or LF line endings, a header row,
 * and skips blank lines. Returns an array of row objects keyed by header.
 */
function parseCsv(input) {
    const text = Buffer.isBuffer(input) ? input.toString('utf8') : String(input || '');

    const rows = [];
    let row = [];
    let field = '';
    let inQuotes = false;

    const pushField = () => { row.push(field); field = ''; };
    const pushRow = () => { pushField(); rows.push(row); row = []; };

    for (let i = 0; i < text.length; i++) {
        const c = text[i];

        if (inQuotes) {
            if (c === '"') {
                if (text[i + 1] === '"') { field += '"'; i++; }
                else { inQuotes = false; }
            } else {
                field += c;
            }
            continue;
        }

        if (c === '"') { inQuotes = true; continue; }
        if (c === ',') { pushField(); continue; }
        if (c === '\r') { continue; }
        if (c === '\n') { pushRow(); continue; }
        field += c;
    }
    // Flush trailing field/row if the input didn't end with a newline.
    if (field.length > 0 || row.length > 0) pushRow();

    // Drop fully blank lines (single empty field).
    const nonEmpty = rows.filter((r) => !(r.length === 1 && r[0] === ''));
    if (nonEmpty.length === 0) return [];

    const header = nonEmpty[0].map((h) => h.trim());
    return nonEmpty.slice(1).map((cols) => {
        const obj = {};
        header.forEach((key, idx) => { obj[key] = (cols[idx] !== undefined ? cols[idx] : '').trim(); });
        return obj;
    });
}

/** Normalises a raw CSV row into the lead shape, tolerant of header casing. */
function normalizeLead(row) {
    row = row || {};
    return {
        name:    String(row.name    ?? row.Name    ?? '').trim(),
        email:   String(row.email   ?? row.Email    ?? '').trim().toLowerCase(),
        phone:   String(row.phone   ?? row.Phone    ?? '').trim(),
        company: String(row.company ?? row.Company  ?? '').trim()
    };
}

/** Returns `{ ok: true }` or `{ ok: false, reason }` for a normalised lead. */
function validateLead(lead) {
    if (!lead || !lead.name) return { ok: false, reason: 'missing name' };
    if (!lead.email) return { ok: false, reason: 'missing email' };
    if (!EMAIL_RE.test(lead.email)) return { ok: false, reason: 'invalid email format' };
    return { ok: true };
}

module.exports = { UI_VARS, parseCsv, normalizeLead, validateLead };

// ---------------------------------------------------------------------------
// Server bootstrap — only runs when this file is executed directly, never on
// `require()`. Keeps the pure helpers above testable without Express/Multer/
// SQLite installed or a port bound.
// ---------------------------------------------------------------------------
if (require.main === module) {
    const express = require('express');
    const multer  = require('multer');
    const sqlite3 = require('sqlite3').verbose();

    const DB_PATH = path.join(__dirname, 'leads.sqlite');
    const db = new sqlite3.Database(DB_PATH, (err) => {
        if (err) {
            console.error('Failed to open SQLite DB:', err.message);
            process.exit(1);
        }
        console.log('SQLite DB opened at', DB_PATH);
    });

    const CREATE_TABLE_SQL = `
CREATE TABLE IF NOT EXISTS leads (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    name        TEXT NOT NULL,
    email       TEXT NOT NULL UNIQUE,
    phone       TEXT,
    company     TEXT,
    created_at  TEXT DEFAULT (datetime('now'))
);
`;
    db.run(CREATE_TABLE_SQL, (err) => {
        if (err) {
            console.error('Failed to create leads table:', err.message);
            process.exit(1);
        }
        console.log('Leads table ready');
    });

    const app = express();
    const PORT = process.env.PORT || 3000;

    app.use(express.static(path.join(__dirname, 'public')));

    const upload = multer({
        storage: multer.memoryStorage(),
        limits: { fileSize: 5 * 1024 * 1024 } // 5 MiB limit
    });

    function insertLead(lead) {
        return new Promise((resolve, reject) => {
            const sql = `
                INSERT INTO leads (name, email, phone, company)
                VALUES (?, ?, ?, ?);
            `;
            db.run(sql, [lead.name, lead.email, lead.phone, lead.company], function (err) {
                if (err) reject(err);
                else resolve(this.lastID);
            });
        });
    }

    app.post('/upload', upload.single('csvfile'), async (req, res) => {
        if (!req.file) {
            return res.status(400).json({
                status: 'error',
                message: 'No CSV file was uploaded.',
                ui: { color: UI_VARS['--chrome-error'] }
            });
        }

        let records;
        try {
            records = parseCsv(req.file.buffer);
        } catch (parseErr) {
            return res.status(400).json({
                status: 'error',
                message: `CSV parsing error: ${parseErr.message}`,
                ui: { color: UI_VARS['--chrome-error'] }
            });
        }

        if (!Array.isArray(records) || records.length === 0) {
            return res.status(400).json({
                status: 'error',
                message: 'CSV file contains no data rows.',
                ui: { color: UI_VARS['--chrome-error'] }
            });
        }

        const insertedIds = [];
        const skipped = [];
        for (const row of records) {
            const lead = normalizeLead(row);
            const verdict = validateLead(lead);
            if (!verdict.ok) {
                skipped.push({ row, reason: verdict.reason });
                continue;
            }
            try {
                const id = await insertLead(lead);
                insertedIds.push(id);
            } catch (dbErr) {
                skipped.push({ row, reason: dbErr.message });
            }
        }

        if (insertedIds.length === 0) {
            return res.status(400).json({
                status: 'error',
                message: 'No valid leads were imported.',
                skipped,
                ui: { color: UI_VARS['--chrome-error'] }
            });
        }

        res.json({
            status: 'success',
            message: `${insertedIds.length} lead(s) successfully imported.`,
            insertedIds,
            skipped,
            ui: { color: UI_VARS['--chrome-success'] }
        });
    });

    app.use((err, req, res, next) => {
        console.error('Unexpected error:', err);
        res.status(500).json({
            status: 'error',
            message: 'An unexpected server error occurred.',
            ui: { color: UI_VARS['--chrome-error'] }
        });
    });

    app.listen(PORT, () => {
        console.log(`LeadRecall CSV upload service listening on http://localhost:${PORT}`);
    });
}
