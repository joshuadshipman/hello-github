const fs = require('fs');
const path = require('path');
const dotenv = require('dotenv');

// ── SPEND GATE (added 2026-07-28) ───────────────────────────────────────────────
// This script called the METERED Imagen 4 endpoint directly, with no budget check --
// a bypass around _Shared/utilities/budget_guard.js that every other paid path honours. At
// roughly $0.04/image it billed JD straight through, which is precisely what he
// forbade: "I PAY MORE THAN 200/MONTH FOR GOOGLE TO CREATE IMAGES - NOT A CHANCE
// THERE SHOULD BE EVEN A 2CENT CHARGE FOR IMAGES OR VIDEOS." Image and video
// generation belong on the ALREADY-PAID Ultra surface via Antigravity ($0 marginal,
// JD ruling 2026-07-17). The guard's daily cap is $0, so this now refuses to run
// unless JD explicitly authorises a paid job for that run.
const budget = require('../../../_Shared/utilities/budget_guard');
const EST_USD_PER_IMAGE = 0.04;  // Imagen 4 list rate; the gate only needs it to be > 0

// Seam fix (Pass 3 cross-system audit): the key/budget/env checks used to run at
// require()-time and call process.exit() directly, which meant ANY cross-system caller
// (Second Brain sync, orchestrator dashboards, this file's own test suite) that just
// wanted ASSET_SPECS/generateAsset crashed the whole host process on require. Those
// checks now live in ensureGateOpen(), invoked only by run()/when executed as main, so
// requiring this module for its data/functions is side-effect-free.
function ensureGateOpen() {
  dotenv.config({ path: 'C:/Users/17549/antigravity/DHV CORP/.env' });

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('No GEMINI_API_KEY found.');
  }

  const gate = budget.canSpend(EST_USD_PER_IMAGE, { agent: 'generate_brand_assets' });
  if (!gate.ok) {
    throw new Error(
      `BLOCKED by budget_guard: ${gate.reason} -- this is a METERED image API; generate on the ` +
      'paid-for Ultra surface via Antigravity instead ($0 marginal, JD ruling 2026-07-17). ' +
      'To authorise a paid run deliberately: LLM_DAILY_BUDGET_USD=<usd> node generate_brand_assets.js'
    );
  }

  return `https://generativelanguage.googleapis.com/v1beta/models/imagen-4.0-generate-001:predict?key=${apiKey}`;
}

const ASSET_SPECS = [
    {
        filename: 'AgentAngel_Flagship_Headset.png',
        prompt: "A majestic, premium 3D flagship emblem consisting of five distinct parts: (1) A protective black glass and chrome shield base, (2) aerodynamic, sleek platinum wings extending from the sides of the shield, (3) a high-end glossy black and brushed steel AI headset centered inside the shield, (4) a glowing neon electric sapphire blue halo floating above the headset, and (5) a brushed platinum ribbon draping elegantly across the bottom. Bounded on a deep obsidian black background, hyper-realistic, 8k photorealistic close-up, professional studio spotlighting, premium glass and metal reflections, Liquid Glass & Chrome 2026 style. No text, no people.",
        outputPath: path.join(__dirname, '../../03_Marketing_Assets/AgentAngel_Flagship_Headset.png')
    },
    {
        filename: 'HVAC_Specialist_Logo.png',
        prompt: "A sleek, metallic 3D brand logo. A brushed chrome and platinum outer headset ring and a glowing sapphire blue halo, with a highly detailed glowing chrome AC fan blade emblem centered inside them. Premium glassmorphic texture, glossy reflections, deep obsidian black background. Isolated object, Liquid Glass & Chrome 2026. No text.",
        outputPath: path.join(__dirname, '../../03_Marketing_Assets/HVAC_Specialist_Logo.png')
    },
    {
        filename: 'Plumbing_Specialist_Logo.png',
        prompt: "A sleek, metallic 3D brand logo. A brushed chrome and platinum outer headset ring and a glowing sapphire blue halo, with a highly detailed glowing chrome pipe wrench emblem centered inside them. Premium glassmorphic texture, glossy reflections, deep obsidian black background. Isolated object, Liquid Glass & Chrome 2026. No text.",
        outputPath: path.join(__dirname, '../../03_Marketing_Assets/Plumbing_Specialist_Logo.png')
    },
    {
        filename: 'Legal_PI_Specialist_Logo.png',
        prompt: "A sleek, metallic 3D brand logo. A brushed chrome and platinum outer headset ring and a glowing sapphire blue halo, with a highly detailed glowing chrome scales of justice emblem centered inside them. Premium glassmorphic texture, glossy reflections, deep obsidian black background. Isolated object, Liquid Glass & Chrome 2026. No text.",
        outputPath: path.join(__dirname, '../../03_Marketing_Assets/Legal_PI_Specialist_Logo.png')
    }
];

// Seam fix (Pass 3 cross-system audit): every failure path used to console.error and
// `return` undefined, so a caller stitching this into a bigger workflow (orchestrator,
// Second Brain sync, a retry/flywheel step) had no payload contract to inspect -- a
// silently-failed asset looked identical to a successful one. generateAsset now always
// resolves to a structured { filename, ok, outputPath|null, error|null } result.
async function generateAsset(spec, apiUrl) {
    console.log(`🎨 Starting generation for: ${spec.filename}...`);
    const payload = {
        instances: [{ prompt: spec.prompt }],
        parameters: { sampleCount: 1 }
    };

    try {
        const response = await fetch(apiUrl, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        });

        const data = await response.json();
        if (!response.ok || data.error) {
            const errMsg = data.error ? JSON.stringify(data.error) : `HTTP ${response.status}`;
            console.error(`❌ API Error for ${spec.filename}:`, errMsg);
            return { filename: spec.filename, ok: false, outputPath: null, error: errMsg };
        }

        if (!data.predictions || !data.predictions[0] || !data.predictions[0].bytesBase64Encoded) {
            const errMsg = `Failed to extract bytes: ${JSON.stringify(data)}`;
            console.error(`❌ ${errMsg}`);
            return { filename: spec.filename, ok: false, outputPath: null, error: errMsg };
        }

        const base64Data = data.predictions[0].bytesBase64Encoded;
        const buffer = Buffer.from(base64Data, 'base64');

        // Ensure output directories exist
        const dir = path.dirname(spec.outputPath);
        if (!fs.existsSync(dir)) {
            fs.mkdirSync(dir, { recursive: true });
        }

        fs.writeFileSync(spec.outputPath, buffer);

        // Copy directly into AgentAngel_Web for local previews
        const localWebPath = path.join(__dirname, spec.filename);
        fs.writeFileSync(localWebPath, buffer);

        console.log(`✅ SUCCESS: Saved as ${spec.filename} to ${spec.outputPath}`);
        console.log(`✅ SUCCESS: Web preview saved to ${localWebPath}`);

        return { filename: spec.filename, ok: true, outputPath: spec.outputPath, error: null };

    } catch (error) {
        console.error(`❌ Generation exception for ${spec.filename}:`, error);
        return { filename: spec.filename, ok: false, outputPath: null, error: String(error && error.message || error) };
    }
}

async function run() {
    const apiUrl = ensureGateOpen();
    console.log("🚀 Starting Programmatic Imagen 4.0 Media Generation Pipeline...");
    const results = [];
    for (const spec of ASSET_SPECS) {
        results.push(await generateAsset(spec, apiUrl));
        // Wait 2 seconds between generation to prevent hitting rate limits
        await new Promise(resolve => setTimeout(resolve, 2000));
    }
    const failed = results.filter(r => !r.ok);
    if (failed.length > 0) {
        console.error(`🛑 ${failed.length}/${results.length} brand assets FAILED: ${failed.map(f => f.filename).join(', ')}`);
    } else {
        console.log("🏁 All actual, premium production assets successfully written to disk!");
    }
    return results;
}

if (require.main === module) {
  run()
    .then(results => {
      if (results.some(r => !r.ok)) process.exitCode = 1;
    })
    .catch(error => {
      console.error(`❌ ${error.message}`);
      process.exitCode = 1;
    });
}

module.exports = { ASSET_SPECS, generateAsset, run, ensureGateOpen };
