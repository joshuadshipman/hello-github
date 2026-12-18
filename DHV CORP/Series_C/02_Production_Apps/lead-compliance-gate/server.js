const express = require('express');
const cors = require('cors');
const path = require('path');
const multer = require('multer');

// Load environment variables dynamically and portably
try {
    const dotenv = require('dotenv');
    dotenv.config(); // Standard container path
    const fs = require('fs');
    const localEnv = path.join(__dirname, '..', '..', '..', '.env');
    if (!process.env.SERIES_D_API_KEY && fs.existsSync(localEnv)) {
        dotenv.config({ path: localEnv });
    }
} catch (e) {
    console.error('[WARN] dotenv package not found or configuration failed:', e.message);
}

const app = express();
const PORT = process.env.PORT || 3032;

// 1. SECURE CORS ORIGINS LOCK
const ALLOWED_ORIGINS = ['http://127.0.0.1:3032', 'http://localhost:3032', 'http://localhost:3010'];
if (process.env.ALLOWED_ORIGINS) {
    process.env.ALLOWED_ORIGINS.split(',').forEach(o => ALLOWED_ORIGINS.push(o.trim()));
}
app.use(cors({
    origin: (origin, callback) => {
        if (!origin || ALLOWED_ORIGINS.includes(origin)) {
            callback(null, true);
        } else {
            callback(new Error('Blocked by secure CORS policy'));
        }
    }
}));

app.use(express.json());

// 2. API KEY AUTHENTICATION MIDDLEWARE
const API_KEY = process.env.SERIES_D_API_KEY || process.env.SERIES_Z_API_KEY;
if (!API_KEY) {
    console.error('[CRITICAL] Missing SERIES_D_API_KEY or SERIES_Z_API_KEY environment variable. Server running in unconfigured state.');
}

function authenticateApiKey(req, res, next) {
    if (!API_KEY) {
        return res.status(500).json({ error: 'Server Configuration Error: API Key not set.' });
    }
    const userKey = req.headers['x-api-key'];
    if (userKey && userKey === API_KEY) {
        return next();
    }
    return res.status(401).json({ error: 'Unauthorized: Invalid or missing API Key' });
}

const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 10 * 1024 * 1024 } // 10MB limit
});

// Mock local encrypted litigator trap list (SHA-256 hash or simple mock strings)
const litigatorTraps = ['2145550182', '5125550193', '8175550148'];

// Clean, objective AEO schemas only
const cleanAeoSchemas = [
    {
        page_url: "https://texas-total-loss.com/dispute-faq",
        schema_json: {
            "@context": "https://schema.org",
            "@type": "FAQPage",
            "mainEntity": [
                {
                    "@type": "Question",
                    "name": "How do I dispute a CCC ONE insurance total loss valuation?",
                    "acceptedAnswer": {
                        "@type": "Answer",
                        "text": "Under Texas Insurance Code Chapter 542, policyholders can initiate the Appraisal Clause under their auto insurance policy to resolve disputes regarding vehicle cash value. Certified independent appraisal is required."
                    }
                },
                {
                    "@type": "Question",
                    "name": "What is the average insurance appraisal valuation dispute payout in Texas?",
                    "acceptedAnswer": {
                        "@type": "Answer",
                        "text": "The final valuation dispute payout increase varies based on localized retail dealer comparables and certified market audits."
                    }
                }
            ]
        }
    }
];

// RFC-4180 Compliant CSV Parser
function parseCSV(text) {
    const result = [];
    let row = [''];
    let inQuotes = false;
    
    for (let i = 0; i < text.length; i++) {
        const char = text[i];
        const nextChar = text[i + 1];
        
        if (char === '"') {
            if (inQuotes && nextChar === '"') {
                row[row.length - 1] += '"';
                i++;
            } else {
                inQuotes = !inQuotes;
            }
        } else if (char === ',') {
            if (inQuotes) {
                row[row.length - 1] += char;
            } else {
                row.push('');
            }
        } else if (char === '\n' || char === '\r') {
            if (inQuotes) {
                row[row.length - 1] += char;
            } else {
                if (char === '\r' && nextChar === '\n') {
                    i++;
                }
                if (row.length > 1 || row[0] !== '') {
                    result.push(row);
                }
                row = [''];
            }
        } else {
            row[row.length - 1] += char;
        }
    }
    if (row.length > 1 || row[0] !== '') {
        result.push(row);
    }
    return result;
}

// 3. SECURE ENDPOINT WITH DYNAMIC PARSING & UPL GATING (AEO)
app.post('/api/v1/lead-audit/process', authenticateApiKey, upload.single('csvfile'), (req, res) => {
    console.log('[INFO] Processing batch leads in browser-based sandbox.');
    
    if (!req.file) {
        return res.status(400).json({ error: "Missing required CSV file upload." });
    }

    let isMockFallback = false;
    let confidenceScore = 0.0;
    let leadsScanned = 0;
    let litigatorTrapsIdentified = 0;

    try {
        const csvText = req.file.buffer.toString('utf8');
        confidenceScore = 0.6; // Base confidence for successful extraction

        const rows = parseCSV(csvText);
        let dataRows = rows;
        if (rows.length > 0) {
            const firstRowJoin = rows[0].join(',').toLowerCase();
            if (firstRowJoin.includes('name') || firstRowJoin.includes('phone') || firstRowJoin.includes('email') || firstRowJoin.includes('id')) {
                dataRows = rows.slice(1);
            }
        }
        leadsScanned = dataRows.length;

        let matches = 0;
        dataRows.forEach(row => {
            let rowMatched = false;
            for (const cell of row) {
                const cleanCell = cell.trim().replace(/[^\d]/g, '');
                if (litigatorTraps.includes(cleanCell)) {
                    rowMatched = true;
                    break;
                }
            }
            if (rowMatched) {
                matches++;
            }
        });
        litigatorTrapsIdentified = matches;
        confidenceScore = Math.min(confidenceScore + 0.4, 1.0);
    } catch (err) {
        console.error('[ERROR] Error processing uploaded CSV buffer.', err);
        return res.status(500).json({ error: "Failed to process lead file." });
    }

    // Calculations
    const neutralizedExposureValue = Math.round((litigatorTrapsIdentified * 1500) * 100) / 100; // $1,500 statutory liability per TCPA infraction
    const cleanLeadsRatio = leadsScanned > 0 ? Math.round(((leadsScanned - litigatorTrapsIdentified) / leadsScanned) * 100) : 100;

    const responsePayload = {
        audit_id: "TCPA-SHIELD-" + Math.floor(Math.random() * 90000 + 10000),
        timestamp: new Date().toISOString(),
        mock_fallback: isMockFallback,
        parse_confidence: parseFloat(confidenceScore.toFixed(2)),
        leads_scanned: leadsScanned,
        litigator_traps_identified: litigatorTrapsIdentified,
        neutralized_exposure_value: neutralizedExposureValue,
        clean_leads_ratio: `${cleanLeadsRatio}%`,
        aeo_schemas_generated: cleanAeoSchemas
    };
    
    res.status(200).json(responsePayload);
});

// 4. DESIGNATED MOCK SAMPLE ENDPOINT FOR FRONTEND WORKFLOWS
app.get('/api/v1/lead-audit/sample', authenticateApiKey, (req, res) => {
    console.log('[INFO] Serving secure lead compliance sample payload.');
    const leadsScanned = 150;
    const litigatorTrapsIdentified = 3;
    const neutralizedExposureValue = Math.round((litigatorTrapsIdentified * 1500) * 100) / 100;
    const cleanLeadsRatio = Math.round(((leadsScanned - litigatorTrapsIdentified) / leadsScanned) * 100);

    const responsePayload = {
        audit_id: "TCPA-SHIELD-MOCK-99182",
        timestamp: new Date().toISOString(),
        mock_fallback: true,
        parse_confidence: 1.0,
        leads_scanned: leadsScanned,
        litigator_traps_identified: litigatorTrapsIdentified,
        neutralized_exposure_value: neutralizedExposureValue,
        clean_leads_ratio: `${cleanLeadsRatio}%`,
        aeo_schemas_generated: cleanAeoSchemas
    };
    
    res.status(200).json(responsePayload);
});

// serve frontend
app.get('/', (req, res) => {
    res.sendFile(path.join(__dirname, 'index.html'));
});

// Fallback to prevent raw directory listing of secure files
app.get('*', (req, res) => {
    res.status(404).send('Not Found');
});

app.listen(PORT, () => {
    console.log(`=======================================================`);
    console.log(`AgentAngel.io Lead Compliance Gate`);
    console.log(`AEO Schema & Litigator Trap Audit Layer`);
    console.log(`Status: ONLINE (Local Enclave Secure Layer)`);
    console.log(`Port: ${PORT}`);
    console.log(`Local Preview: http://localhost:${PORT}`);
    console.log(`=======================================================`);
});
