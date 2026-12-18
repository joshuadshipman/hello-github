const fs = require('fs');
const path = require('path');
const dotenv = require('dotenv');

dotenv.config({ path: path.join(__dirname, '../Docker_Silos/COS_Bot/.env') });

const API_KEY = process.env.GEMINI_API_KEY;
if (!API_KEY) {
  console.error('❌ ERROR: No GEMINI_API_KEY found.');
  process.exit(1);
}

const API_URL = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-pro:generateContent?key=${API_KEY}`;

// The original, comprehensive, non-diluted Security & Architecture prompt.
const PROMPT = `
You are the elite SYSTEMS_ARCHITECT and LEAD_SECURITY_ENGINEER.
We are building the AgentAngel.io Enterprise Portal. We have already generated the basic HTML/CSS layouts using local models. We do NOT need standard HTML markup.

We need the complete, raw, high-fidelity system files that govern the security, state management, and operational process of the front-end application. 

Generate your response EXACTLY in the following format with three distinct code/markdown blocks:

### BLOCK 1: security_middleware.js
Write the raw Node/Express middleware required to secure this frontend.
Must include: 
- Strict JWT validation logic.
- Zero-tunnel environment variable enforcement (blocking local ngrok ports, forcing Cloud Run).
- Rate limiting for the AI intake forms (Anti-Spam).
- Secure Headers (CSP) specifically tailored for "Liquid Glass & Chrome 2026" (allowing inline styles but blocking external scripts).

### BLOCK 2: core_state_machine.js
Write the centralized state manager (Vanilla JS) that handles the holistic process of a user.
Must include:
- Intake Data parsing (Full Name, Phone, Email, Issue).
- 10-Tier Liability/Urgency Triage logic (Routing logic based on issue keywords).
- Dispatch state transition (Idle -> Processing -> Dispatched -> Logged).
- Telemetry hook stub (where the data connects to the Telegram webhook).

### BLOCK 3: architecture_process.md
Write a concise, high-signal enterprise document detailing the exact holistic data flow.
Must explain:
- How the local HTML forms securely transmit data to the \`core_state_machine\`.
- How the \`security_middleware\` prevents payload tampering before the dispatch event.
- The Vercel production deployment sequence (Zero-Local-Process law).

Do not include conversational filler. Begin directly with ### BLOCK 1.
`;

async function executeHolisticArchitecture() {
  console.log('🚀 Initiating one-shot holistic architecture extraction via Gemini 2.5 Pro...');

  const payload = {
    contents: [{
      parts: [{ text: PROMPT }]
    }],
    generationConfig: {
      temperature: 0.15
    }
  };

  try {
    const response = await fetch(API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });

    const data = await response.json();
    if (!data.candidates || data.candidates.length === 0) {
      console.error('❌ Generation returned no candidates:', JSON.stringify(data));
      return;
    }

    const content = data.candidates[0].content.parts[0].text;
    
    const outputPath = path.join(__dirname, 'FABLE5_HOLISTIC_ARCHITECTURE.md');
    fs.writeFileSync(outputPath, content, 'utf8');
    console.log(`✅ SUCCESS: Holistic architecture artifact saved to ${outputPath}`);

  } catch (error) {
    console.error('❌ Execution failed:', error);
  }
}

executeHolisticArchitecture();
