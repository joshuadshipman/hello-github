const express = require('express');
const cors = require('cors');
const fs = require('fs');
const path = require('path');
const multer = require('multer');
const pdfParse = require('pdf-parse');

// Load environment variables from parent .env using industry-standard dotenv
try {
    const dotenv = require('dotenv');
    dotenv.config({ path: path.join(__dirname, '..', '..', '..', '.env') });
} catch (e) {
    console.error('[WARN] dotenv package not found, configuration may be incomplete.');
}

const app = express();
const PORT = process.env.PORT || 3030;

// 1. SECURE CORS CONFIGURATION
const ALLOWED_ORIGINS = ['http://127.0.0.1:3030', 'http://localhost:3030', 'http://localhost:3010'];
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
const API_KEY = process.env.SERIES_D_API_KEY;
if (!API_KEY) {
    console.error('[CRITICAL] Missing SERIES_D_API_KEY environment variable. Server running in unconfigured state.');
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

// Configure multer for memory storage uploads
const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 10 * 1024 * 1024 } // 10MB limit
});

// MOCK OFFLINE DATABASE (Copart/IAAI Regional Index)
const offlineSalvageDB = {
    "TX-DFW": { multiplier: 1.12, index_date: "2026-06-25", description: "Dallas-Fort Worth High-Demand SUV Market" },
    "TX-HOU": { multiplier: 1.08, index_date: "2026-06-25", description: "Houston Flood-Risk Discounted Market" },
    "TX-AUS": { multiplier: 1.05, index_date: "2026-06-25", description: "Austin EV-Premium Market" }
};

/**
 * Robust regex-based parser for Mitchell & CCC ONE Estimate Documents
 * Extracts carrier, VIN, ACV, and repair costs from raw text.
 */
function parseEstimateText(text) {
    const isMitchell = text.includes("Mitchell") || text.includes("ULTRAMATE") || text.includes("ESTIMATE OF RECORD");
    const isCCC = text.includes("CCC ONE") || text.includes("CCC Information") || text.includes("MOTOR Vehicle");
    const system_type = isMitchell ? "Mitchell" : (isCCC ? "CCC ONE" : "Unknown");
    
    console.log(`[INFO] Parsing text stream. Type detected: Mitchell=${isMitchell}, CCC=${isCCC}, system_type=${system_type}`);

    const vinMatch = text.match(/\b([A-HJ-NPR-TV-Y0-9]{17})\b/i) || text.match(/VIN:\s*([A-Z0-9]+)/i);
    const vin = vinMatch ? vinMatch[1].toUpperCase() : null;

    let carrier = null;
    const carrierMatch = text.match(/(?:Carrier|Insurance Co|Company):\s*([^\n\r]+)/i) || text.match(/Carrier:\s*([^\n\r]+)/i);
    if (carrierMatch && carrierMatch[1]) {
        carrier = carrierMatch[1].trim();
    }

    let base_acv_estimate = null;
    const acvMatch = text.match(/(?:Actual Cash Value|Market Value|ACV|Vehicle Value):\s*\$?([\d,]+\.?\d*)/i);
    if (acvMatch && acvMatch[1]) {
        base_acv_estimate = parseFloat(acvMatch[1].replace(/,/g, ''));
    }

    let repair_cost_estimate = null;
    const repairMatch = text.match(/(?:Total Repair Cost|Net Cost of Repairs|Gross Total|Grand Total):\s*\$?([\d,]+\.?\d*)/i);
    if (repairMatch && repairMatch[1]) {
        repair_cost_estimate = parseFloat(repairMatch[1].replace(/,/g, ''));
    }

    let make_model = null;
    const ymmMatch = text.match(/\b(19\d{2}|20\d{2})\s+([A-Za-z0-9\-]+)\s+([A-Za-z0-9\-\s]{3,20})/);
    if (ymmMatch) {
        make_model = `${ymmMatch[1]} ${ymmMatch[2]} ${ymmMatch[3].trim().split('\n')[0]}`;
    }

    let region = "TX-DFW";
    const regionMatch = text.match(/\b(TX-\w{3})\b/) || text.match(/Zip:\s*(75\d{3})/i);
    if (regionMatch) {
        if (regionMatch[1].startsWith("TX-")) {
            region = regionMatch[1];
        } else if (regionMatch[1].startsWith("75")) {
            region = "TX-DFW";
        }
    }

    let matchedFields = 0;
    const totalFields = 5;
    if (vin) matchedFields++;
    if (carrier) matchedFields++;
    if (base_acv_estimate) matchedFields++;
    if (repair_cost_estimate) matchedFields++;
    if (make_model) matchedFields++;

    const parse_confidence = parseFloat((matchedFields / totalFields).toFixed(2));

    return {
        carrier,
        vin,
        make_model,
        region,
        base_acv_estimate,
        repair_cost_estimate,
        parse_confidence,
        system_type
    };
}

// Helper to construct response payload
function buildPayload(extractedData) {
    const regionInfo = offlineSalvageDB[extractedData.vehicle.region] || offlineSalvageDB["TX-DFW"];
    const regionMultiplier = regionInfo.multiplier;
    const base_acv = extractedData.financials.base_acv_estimate || 0.00;
    const baseline_salvage_value = Math.round(base_acv * 0.15 * 100) / 100;
    const adjusted_salvage_value = Math.round(baseline_salvage_value * regionMultiplier * 100) / 100;
    const salvage_yield_variance = Math.round((adjusted_salvage_value - baseline_salvage_value) * 100) / 100;

    return {
        ...extractedData,
        valuation_bridge: {
            offline_index_used: "TX-SALV-INDEX-V4_2026-06-25",
            regional_multiplier: regionMultiplier,
            adjusted_salvage_value: adjusted_salvage_value,
            salvage_yield_variance_detected: salvage_yield_variance,
            recommendation: salvage_yield_variance > 0 ? "FLAG FOR RE-EVALUATION" : "PROCEED"
        }
    };
}

// 3. SECURE ENCLAVE INGESTION ENDPOINT
app.post('/api/v1/parser/ingest', authenticateApiKey, upload.single('estimate'), async (req, res) => {
    console.log('[INFO] Received Adjuster Estimate Document in Secure Enclave.');
    
    if (!req.file) {
        return res.status(400).json({ error: "Missing required estimate file upload." });
    }

    try {
        console.log(`[INFO] PDF Ingestion Started. Buffer size: ${req.file.buffer.length} bytes`);
        
        let text = "";
        try {
            const pdfData = await pdfParse(req.file.buffer);
            text = pdfData.text;
            console.log(`[INFO] PDF Text Extraction Complete. Extracted characters: ${pdfData.text.length}`);
        } catch (pdfErr) {
            console.error(`[ERROR] pdf-parse failed:`, pdfErr.message);
            return res.status(400).json({ error: "Failed to extract text from PDF estimate document." });
        }
        
        const parsed = parseEstimateText(text);
        
        const extractedData = {
            claim_id: "TX-PARSED-" + Math.floor(Math.random() * 10000 + 1000),
            timestamp: new Date().toISOString(),
            mock_fallback: false,
            parse_confidence: parsed.parse_confidence,
            adjuster_details: { carrier: parsed.carrier, date: new Date().toISOString(), system_type: parsed.system_type },
            vehicle: { vin: parsed.vin, make_model: parsed.make_model, region: parsed.region },
            financials: { base_acv_estimate: parsed.base_acv_estimate, repair_cost_estimate: parsed.repair_cost_estimate }
        };

        const responsePayload = buildPayload(extractedData);
        console.log('[INFO] Enclave processing finalized. Salvage yield variance calculated:', responsePayload.valuation_bridge.salvage_yield_variance_detected);
        res.status(200).json(responsePayload);

    } catch (error) {
        console.error('[ERROR] Secure Enclave processing error:', error);
        res.status(500).json({
            error: "Failed to parse estimate file in secure enclave.",
            details: error.message
        });
    }
});

// 4. DESIGNATED MOCK SAMPLE ENDPOINT FOR FRONTEND WORKFLOWS
app.get('/api/v1/parser/sample', authenticateApiKey, (req, res) => {
    console.log('[INFO] Serving secure design sample payload.');
    const extractedData = {
        claim_id: "TX-COPART-8172",
        timestamp: new Date().toISOString(),
        mock_fallback: true,
        parse_confidence: 1.0,
        adjuster_details: { carrier: "Liberty Mutual Auto", date: new Date().toISOString(), system_type: "CCC ONE" },
        vehicle: { vin: "1FTFW1EG5GKA28174", make_model: "2016 Ford F-150 SuperCrew", region: "TX-DFW" },
        financials: { base_acv_estimate: 21850.00, repair_cost_estimate: 18500.00 }
    };
    res.status(200).json(buildPayload(extractedData));
});

// Serve frontend
app.get('/', (req, res) => {
    res.sendFile(path.join(__dirname, 'index.html'));
});

// Prevent raw directory access or indexing
app.get('*', (req, res) => {
    res.status(404).send('Not Found');
});

app.listen(PORT, () => {
    console.log(`=======================================================`);
    console.log(`AgentAngel.io TPA Parser`);
    console.log(`Integrated Estimate Audit & Salvage Valuation Engine`);
    console.log(`Status: ONLINE (Local Enclave Secure Layer)`);
    console.log(`Port: ${PORT}`);
    console.log(`Local Preview: http://localhost:${PORT}`);
    console.log(`=======================================================`);
});