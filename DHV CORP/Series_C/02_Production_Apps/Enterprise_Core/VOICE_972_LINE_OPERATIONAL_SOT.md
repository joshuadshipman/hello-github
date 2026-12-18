# VOICE 972 LINE OPERATIONAL SOURCE OF TRUTH (SOT)

**Canonical DID:** `+19723099156`  
**Display Format:** `+1 (972) 309-9156`  
**Designated Persona:** Chief of Staff Hermes (`cos_hermes`)  
**Authority:** JD Rulings, Law T1.7 (Voice Routing Lock), Law T1.25i (Non-Commercial Deferral Law)  
**Governing SOT Config:** `DHV CORP/Series_C/02_Production_Apps/Enterprise_Core/VOICE_ROUTING_SOT.json`  
**Tracking Reference:** `DHV CORP/Governance/HERMES-COS-VOICE-BRIDGE-01_TRACKING.md`  

---

## 1. Governance & Strict Allocation Lock

### Law T1.7 — Voice Routing Lock
> **972 (+19723099156) = COS Hermes ONLY.**  
> 469 (+14699166767) = Auto Claims Intake ONLY.  
> Trade Specialists get separate dedicated DIDs (+17543342877 Plumbing, +17542917994 HVAC, +18444166167 Roofing).

The 972 line is permanently locked to Chief of Staff Hermes. It must never answer claims calls, never answer trade inquiries, and never be used as a general IVR menu.

### Public Surface Ban (AAIO-APEX-PUBLIC-PHONE-COS-LINE-01)
The 972 number is an **internal corporate interface**, not a public sales or claims intake hotline.
- **Strict Prohibition:** Linking `tel:+19723099156` on the public apex (`agentangel.io`), in website headers, footers, or marketing cards (such as "Enterprise Inquiries") is strictly prohibited.
- **Public Audit:** Automated crawler `scripts/probe_public_phone_numbers.js` enforces that no public page contains `tel:+19723099156`.

---

## 2. Telephony & Infrastructure Specifications

| Parameter | Configuration Value | Verification Source |
| :--- | :--- | :--- |
| **Twilio Account SID** | `ACce371dd235f36eb867c3c8c02a0d8f51` | Twilio Console / Secrets SOT |
| **Phone Number** | `+19723099156` | PSTN Registered Carrier Route |
| **Cloud Run Host** | `angel-voice-server-211137469227.us-central1.run.app` | GCP Cloud Run Service |
| **Voice Webhook URL** | `https://angel-voice-server-211137469227.us-central1.run.app/voice?specialist=cos_hermes` | Twilio Phone Number Webhook |
| **English Voice** | `Polly.Joanna-Neural` | AWS Polly / Twilio TTS |
| **Spanish Voice** | `Polly.Lupe-Neural` | AWS Polly / Twilio TTS |
| **Ticket Prefix** | `COS-MSG-` | `specialist_engines.js` |

---

## 3. Current Runtime Behavior (Deterministic Intake Recorder)

Line 972 currently runs on the deterministic assistant engine defined in `specialist_engines.js`:
- **Engine Module:** `Series_C/02_Production_Apps/specialist_engines.js`
- **Persona Key:** `cos_hermes`
- **Type:** `assistant`
- **Conversation State Flow:**
  1. **Greeting:** `"You've reached Hermes, the Agent Angel chief of staff line. May I have your name?"`
  2. **Topic Capture:** `"What is this regarding?"`
  3. **Message Recording:** `"Go ahead with your message, and I'll log it for review."`
  4. **Acknowledgement & Close:** `"Thank you, {NAME}. Your message has been logged with reference {REF} and will be reviewed shortly. Goodbye!"`
  5. **Data Persistence:** Writes transcript to `Specialist-COS-MSG-#####_Transcript.txt` and ticket JSON to `Specialist-COS-MSG-#####_Ticket.json`.

---

## 4. Tracked Defect & Upgrade Roadmap (HERMES-COS-VOICE-BRIDGE-01)

### The Defect
The deterministic message intake recorder was implemented as a safe placeholder during initial container deployment, but constitutes an unintended functional downgrade from the envisioned real-time LLM voice bot.

### Upgrade Roadmap
1. **Scope:** Reconnect Line 972 to a real-time LLM reasoning voice bridge (enabling interactive workspace queries, queue inspection, and operational task dispatch via voice).
2. **Execution Timing:** Deferred post-revenue under Law T1.25i until estate revenue stabilizes at $\ge \$20,000/\text{mo}$ net operating income across Series C and Series D.
3. **Tracking Receipt:** `data/orchestrator/receipts/HERMES-COS-VOICE-BRIDGE-01.json`.
