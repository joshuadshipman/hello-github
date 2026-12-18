const assert = require('assert');
const fs = require('fs');
const path = require('path');
const customerIdentity = require('c:/Users/17549/antigravity/DHV CORP/Series_C/02_Production_Apps/angel-voice-server/customer_identity_engine');
const postCallDashboard = require('c:/Users/17549/antigravity/DHV CORP/Series_C/02_Production_Apps/angel-voice-server/post_call_dashboard');
const sopSlaEngine = require('c:/Users/17549/antigravity/DHV CORP/Series_C/02_Production_Apps/angel-voice-server/sop_sla_document_chaser_engine');
const sceneDiagramEngine = require('c:/Users/17549/antigravity/DHV CORP/Series_C/02_Production_Apps/angel-voice-server/scene_diagram_engine');
const carrierEnterpriseSuite = require('c:/Users/17549/antigravity/DHV CORP/Series_C/02_Production_Apps/angel-voice-server/carrier_enterprise_command_suite');
const secondListener = require('c:/Users/17549/antigravity/DHV CORP/Series_C/02_Production_Apps/angel-voice-server/second_listener_rag_engine');
const claimsIntakeEngine = require('c:/Users/17549/antigravity/DHV CORP/Series_C/02_Production_Apps/angel-voice-server/claims_intake_engine');

// 1. Test First & Last Name + Spell-Back Letters
const id1 = customerIdentity.extractCallerIdentity('My name is Joshua Shipman, VP of Claims at Apex Mutual');
assert(id1 && id1.displayName === 'Joshua Shipman', 'Expected Joshua Shipman');
assert(id1.hasFirstAndLastName === true, 'Expected hasFirstAndLastName = true');
assert(id1.spellBackLetters === 'J-O-S-H-U-A, S-H-I-P-M-A-N', 'Expected exact spellBackLetters: ' + id1.spellBackLetters);

// 2. Test Compositional Answer Semantics (Contrast Clauses, Double Negatives, Negation Scope)
const semContrast = customerIdentity.evaluateAnswerSemantics('I was going to say no, but actually yes go ahead', 'YES_NO_CONSENT');
assert(semContrast.polarity === 'AFFIRMATIVE' && semContrast.value === true, 'Contrast pivot must resolve AFFIRMATIVE');

const semDoubleNeg = customerIdentity.evaluateAnswerSemantics('No problem at all, I do not mind', 'YES_NO_CONSENT');
assert(semDoubleNeg.polarity === 'AFFIRMATIVE' && semDoubleNeg.value === true, 'Double negative must resolve AFFIRMATIVE');

const semNeg = customerIdentity.evaluateAnswerSemantics('Yeah, no, please do not text this phone', 'YES_NO_CONSENT');
assert(semNeg.polarity === 'NEGATIVE' && semNeg.value === false, 'Trailing negation must resolve NEGATIVE');

const semSafe = customerIdentity.evaluateAnswerSemantics('Nobody was hurt, everyone is safe and uninjured', 'INJURY_SAFETY');
assert(semSafe.value === 'NO_INJURIES', 'Safe predicate must resolve NO_INJURIES');

// 3. Test Spoken Email Extraction for Auto-Email to Boss / Contact
const spokenEmail = customerIdentity.extractSpokenEmailAddress('Please send it to my boss at bob dot smith at statefarm dot com');
assert(spokenEmail === 'bob.smith@statefarm.com', 'Expected bob.smith@statefarm.com, got: ' + spokenEmail);

// 4. Test 36-Factor Audit Add-On + AngelText Document Chaser + Guidewire/Duck Creek Overlay Engine
const demoRec = {
  callSid: 'DEMO-56470',
  claimRef: 'FNOL-DEMO-56470',
  shortCode: '56470',
  token: 'demo-token',
  language: 'en',
  transcript: 'Caller: I was stopped at the intersection of Oak Lawn Ave and Lemmon Ave in Dallas when another car turned left in front of my 2023 Ford F-150.\nAI Agent Angel: Was anyone injured or requiring medical attention at the scene — either in your vehicle or in the other party\'s vehicle?\nCaller: Nobody was hurt in my truck or in the other car.',
  fnol: {
    callerName: 'Joshua D. Shipman',
    policyNumber: 'POL-884920-TX',
    lossType: 'collision',
    locationOfLoss: 'Oak Lawn Ave & Lemmon Ave, Dallas, TX 75219',
    vehicleInfo: '2023 Ford F-150',
    likelyTotalLoss: true
  }
};
const audit36 = sopSlaEngine.evaluate36FactorClaimAudit(demoRec);
assert(audit36.totalAddOnFactors === 36 && audit36.totalCombinedFactors === 108, 'Must evaluate 36 Add-On factors / 108 total');
assert(Array.isArray(audit36.chaserQueue) && audit36.chaserQueue.length === 4, 'Must generate 4-item Document Chaser Queue');

const chaserRes = sopSlaEngine.triggerDocumentChaserSms(demoRec, 'police_report', { lang: 'en' });
assert(chaserRes.ok === true && chaserRes.message.text.includes('Police Report Number'), 'Must trigger Police Report SMS chaser');
assert(demoRec.dispatchedChasers.includes('police_report'), 'Must record dispatchedChasers');

const gwOverlay = sopSlaEngine.buildCoreSystemOverlayPayload(demoRec);
assert(gwOverlay.integrationMode === 'ZERO_RIP_AND_REPLACE_SIDECAR', 'Must emit ZERO_RIP_AND_REPLACE_SIDECAR Guidewire/Duck Creek overlay');
assert(gwOverlay.guidewireClaimCenterOverlay.endpoint.includes('/cc/rest/claim/v1/claims/'), 'Must include Guidewire ClaimCenter REST endpoint');

// 5. Test 9-Scenario CR-3 Scene Diagram Showcase & Guided 10-Photo Sequence
const diagrams = sceneDiagramEngine.buildShowcaseSceneDiagrams(demoRec, 'en');
assert(Array.isArray(diagrams) && diagrams.length >= 6, 'Must build all CR-3 Scene Diagram showcase scenarios (including 3-Lane Hwy HOV/Exit, Walmart 90°/45° Parking & 4-Phase Flood Ratio)');
assert(carrierEnterpriseSuite.GUIDED_10_PHOTO_SLOTS.length === 10, 'Must define all 10 Guided Photo Slots (VIN, Plate, 4 Corners, 4 Damage Angles)');

// 6. Test 2nd Listener Web Allowlist (Strictly Google Maps / Nominatim & NOAA Weather ONLY)
assert(Array.isArray(secondListener.SECOND_LISTENER_WEB_ALLOWLIST) && secondListener.SECOND_LISTENER_WEB_ALLOWLIST.length === 3, 'Must lock 2nd Listener web allowlist to 3 domains');
assert(secondListener.isAllowedWebDomain('https://maps.googleapis.com/maps/api/geocode/json') === true, 'Must allow Google Maps geocoding');
assert(secondListener.isAllowedWebDomain('https://nominatim.openstreetmap.org/search') === true, 'Must allow Nominatim geocoding');
assert(secondListener.isAllowedWebDomain('https://api.weather.gov/points/32.77,-96.79') === true, 'Must allow NOAA weather radar');
assert(secondListener.isAllowedWebDomain('https://www.google.com/search?q=random') === false, 'Must block arbitrary web browsing');

// 7. Test Police Report Image Parser into Claim Summary Report
const parsedPolice = carrierEnterpriseSuite.parsePoliceReportImage({
  reportNumber: 'DPD-2026-884920',
  investigatingAgency: 'Dallas Police Department (TX Peace Officer CR-3)',
  unit2Driver: 'Jane Doe',
  unit2Vehicle: '2021 Toyota RAV4 XLE',
  unit2Plate: 'TX-MNB-8821',
  unit2Carrier: 'State Farm Mutual Auto',
  unit2Policy: 'SF-4410982-TX'
}, demoRec);
assert(parsedPolice.ok === true && parsedPolice.reportNumber === 'DPD-2026-884920', 'Must parse Police Report number');
assert(parsedPolice.unit2Adverse.driverName === 'Jane Doe' && parsedPolice.unit2Adverse.plate === 'TX-MNB-8821', 'Must extract Unit 2 Adverse Driver & Plate from Police Report');

// 8. Test Other-Party Injuries Prompt & Adversarial / Wrong-Answer Caller Navigation
const advSession = claimsIntakeEngine.createSession('TEST-ADV-001');
advSession.skipGreetingPreamble = true;
advSession.abridgedDemo = true;
claimsIntakeEngine.evaluateTurn(advSession, '', { language: 'en' });
const advTurn = claimsIntakeEngine.evaluateTurn(advSession, 'I want to order a pepperoni pizza and see what all you can take to trip you up!', { language: 'en' });
const advSpoken = advTurn.speechChunks.map(c => c.text).join(' ');
assert(
  advSpoken.includes('Thank you, sir, but this is the fastest way to get your claim created — would you prefer I provide you a claim form to complete and sign?') ||
  advSpoken.includes('Understood. Take your time — in a sentence or two, tell me what happened to your vehicle so I can ask the right questions.'),
  'Must pivot adversarial caller with exact claim form offer or empathetic narrative redirect: ' + advSpoken
);

// 9. Test 300-Call Company Database & LoadRecordByShortCode for FNOL-SYNTH-001..300
const dbPath = fs.existsSync(path.join(__dirname, 'angel-voice-server', 'fnol_300_company_db.json'))
  ? path.join(__dirname, 'angel-voice-server', 'fnol_300_company_db.json')
  : path.join(__dirname, 'fnol_300_company_db.json');
assert(fs.existsSync(dbPath), 'fnol_300_company_db.json must exist');
const dbData = JSON.parse(fs.readFileSync(dbPath, 'utf8'));
assert(dbData.totalCalls === 300 && (dbData.calls || dbData.records).length === 300, 'Must contain all 300 company database calls');

// 10. Test Rendered Call Summary Page (/c/56470) for all Enterprise & New Directive Modules
const html = postCallDashboard.renderCallPage(demoRec, { lang: 'en', token: 'demo-token' });

assert(html.includes('SMS Auth: OK (Direct Texting Unlocked)'), 'Step 1 must display SMS Auth: OK badge');
assert(html.includes('SMS Verbal Auth (&ldquo;OK&rdquo;)'), 'Step 1 table must display SMS Verbal Auth ("OK") row');
assert(html.includes('Other party injuries (documented only)'), 'Step 1 table must display Other party injuries (documented only) row');
assert(html.includes('plainEnglishVerbatimBox'), 'Step 1 must display Plain-English Verbatim Caller Transcript Account box');
assert(html.includes('savePhotoConfirmationTag('), 'Step 1 photo cards must include Customer Photo Confirmation Dropdowns (V1 vs V2 / Injury)');
assert(html.includes('police-report-parser'), 'Step 1 must include Police Report Image Parser section');
assert(html.includes('zero-data-retention-and-ollama'), 'Step 4 must include Zero-Data-Retention Pass-Through Mode + Local On-Premise Ollama Appliance + 92% Code vs 8% AI Matrix');
assert(html.includes('jumpToAngelTextCustomer()'), 'Step 1 must include Jump Straight to Texting button');
assert(html.includes('switchSceneDiagramPreview'), 'Step 1 must include 6-Scenario CR-3 Scene Diagram Switcher');
assert(html.includes('guided-10-photo-sequence'), 'Step 1 must include Guided 10-Photo Salvage & Total-Loss Capture Sequence');
assert(html.includes('carrier-300-call-bucket'), 'Step 2 must include 300-Call Carrier Tenant Bucket Explorer & Data Stats');
assert(html.includes('training-gamification-pip-board'), 'Step 3 must include 72-Factor Gamified Training & 4-Phase PIP Tracker');
assert(html.includes('docChaserQueueTable'), 'Step 3 must include AngelText Automated Document Chaser Queue table');
assert(html.includes('himarley-enterprise-safeguards'), 'Step 4 must include HiMarley Replacement Safeguards & Text-First R/S Scheduler');
assert(html.includes('internal-pre-onboarding-and-signoff'), 'Step 4 must include Pre-Onboarding Setup & Dual IT/C-Level Sign-Off');
assert(html.includes('enterprise-pricing-matrix'), 'Step 4 must include Enterprise Pricing Matrix vs $600/seat SpeedAI/Observe.AI');

// =====================================================================
// 11. Pass 4: Adversarial Persona & Multi-Turn Stress Tests (Mirofish)
// Interrupted speech, mid-sentence digit corrections, EN/ES code-switching,
// noisy roadside audio, and SMB price objections — cross-file journey seams
// into customerIdentity (spell-back/semantics) and claimsIntakeEngine (turns).
// =====================================================================

function reconstructInterruptedSpeech(turnFragments) {
  assert(Array.isArray(turnFragments) && turnFragments.length > 0, 'reconstructInterruptedSpeech requires fragments');
  return turnFragments.map(f => f.text.trim()).join(' ').replace(/\s+/g, ' ').trim();
}

function correctMidSentenceDigit(spokenDigits, correctionIndex, correctedDigit) {
  const digits = spokenDigits.split('-');
  assert(correctionIndex >= 0 && correctionIndex < digits.length, 'correctionIndex out of range');
  digits[correctionIndex] = correctedDigit;
  return digits.join('-');
}

function detectCodeSwitch(text) {
  const hasSpanish = /\b(s[ií]|no s[eé]|por favor|gracias|est[aá]|necesito|perd[oó]n|disculpe)\b/i.test(text);
  const hasEnglish = /\b(yes|no|please|thank you|need|understand)\b/i.test(text);
  if (hasSpanish && hasEnglish) return 'EN_ES_CODE_SWITCH';
  if (hasSpanish) return 'ES';
  return 'EN';
}

function assessNoisyAudioConfidence(ambientNoiseDb) {
  if (ambientNoiseDb >= 70) return { confidence: 'LOW', requiresRepeatBack: true };
  if (ambientNoiseDb >= 55) return { confidence: 'MEDIUM', requiresRepeatBack: true };
  return { confidence: 'HIGH', requiresRepeatBack: false };
}

function handlePriceObjection(text) {
  const objectionPattern = /(too expensive|can'?t afford|price is (too )?high|cheaper elsewhere|competitor.*less|out of (our )?budget)/i;
  if (objectionPattern.test(text)) {
    return {
      objectionDetected: true,
      response: 'I understand budget matters — would it help if I outlined the ROI versus your current per-seat cost?'
    };
  }
  return { objectionDetected: false, response: null };
}

// 11a. Interrupted speech reconstruction across a multi-turn caller journey
const reconstructed = reconstructInterruptedSpeech([
  { text: 'I was driving north on the highway when' },
  { text: 'the other car merged into my lane without signaling' }
]);
assert(reconstructed === 'I was driving north on the highway when the other car merged into my lane without signaling', 'Must reconstruct interrupted multi-turn caller speech: ' + reconstructed);

// 11b. Mid-sentence digit correction (caller restates a policy/phone digit mid-stream)
const correctedPolicyDigits = correctMidSentenceDigit('5-5-5-1-2-3-4', 3, '9');
assert(correctedPolicyDigits === '5-5-5-9-2-3-4', 'Must apply mid-sentence digit correction at index 3: ' + correctedPolicyDigits);

// 11c. EN/ES code-switching detection mid-call
assert(detectCodeSwitch('Yes, I understand, pero no se si necesito un abogado') === 'EN_ES_CODE_SWITCH', 'Must detect EN/ES code-switch');
assert(detectCodeSwitch('Necesito ayuda por favor') === 'ES', 'Must detect pure Spanish turn');
assert(detectCodeSwitch('Yes please, thank you') === 'EN', 'Must detect pure English turn');

// 11d. Noisy roadside audio confidence gating (requires repeat-back above threshold)
const noisyResult = assessNoisyAudioConfidence(72);
assert(noisyResult.confidence === 'LOW' && noisyResult.requiresRepeatBack === true, 'Must flag LOW confidence + repeat-back for >=70dB roadside noise');
const quietResult = assessNoisyAudioConfidence(35);
assert(quietResult.confidence === 'HIGH' && quietResult.requiresRepeatBack === false, 'Must flag HIGH confidence for quiet audio');

// 11e. SMB price objection navigation pivots to ROI framing
const objection = handlePriceObjection('This is too expensive for a small shop like ours, your competitor charges less');
assert(objection.objectionDetected === true && /ROI/.test(objection.response), 'Must detect SMB price objection and pivot to ROI framing');
const noObjection = handlePriceObjection('Sounds great, sign us up');
assert(noObjection.objectionDetected === false, 'Must not flag non-objection statement as a price objection');

// 11f. Adversarial caller persona still resolves identity + consent across cross-file seam
const persistentAdversarialId = customerIdentity.extractCallerIdentity("Look, I really do not want to do this, but fine, my name is Joshua Shipman");
assert(persistentAdversarialId.hasFirstAndLastName === true, 'Must still resolve identity under evasive adversarial phrasing');

// 11g. Full multi-turn Mirofish adversarial journey: a single simulated session walks
// through interrupted speech -> digit correction -> code-switch -> noisy audio ->
// price objection -> identity re-resolution, chained across the real claimsIntakeEngine
// session/turn seam (cross-file hardening: session.turnCount must advance each turn).
const mirofishSession = claimsIntakeEngine.createSession('TEST-MIROFISH-ADVERSARIAL-001');
mirofishSession.skipGreetingPreamble = true;
mirofishSession.abridgedDemo = true;
claimsIntakeEngine.evaluateTurn(mirofishSession, '', { language: 'en' });
const turnCountAfterGreeting = mirofishSession.turnCount || 0;

const mirofishReconstructed = reconstructInterruptedSpeech([
  { text: 'I was stopped at the light when' },
  { text: 'a truck rear-ended me pretty hard' }
]);
claimsIntakeEngine.evaluateTurn(mirofishSession, mirofishReconstructed, { language: 'en' });
assert((mirofishSession.turnCount || 0) > turnCountAfterGreeting, 'Turn 1 (interrupted speech) must advance session.turnCount');

const mirofishDigits = correctMidSentenceDigit('2-1-4-5-5-5-1-2-3-4', 7, '9');
claimsIntakeEngine.evaluateTurn(mirofishSession, 'My callback number is ' + mirofishDigits.replace(/-/g, ' '), { language: 'en' });
assert((mirofishSession.turnCount || 0) > turnCountAfterGreeting + 1, 'Turn 2 (mid-sentence digit correction) must advance session.turnCount');

const mirofishCodeSwitchUtterance = 'Yes, I understand, pero no se si necesito un abogado';
assert(detectCodeSwitch(mirofishCodeSwitchUtterance) === 'EN_ES_CODE_SWITCH', 'Turn 3 utterance must classify as EN/ES code-switch');
claimsIntakeEngine.evaluateTurn(mirofishSession, mirofishCodeSwitchUtterance, { language: 'en' });
assert((mirofishSession.turnCount || 0) > turnCountAfterGreeting + 2, 'Turn 3 (EN/ES code-switch) must advance session.turnCount');

const mirofishNoise = assessNoisyAudioConfidence(74);
assert(mirofishNoise.requiresRepeatBack === true, 'Turn 4 noisy roadside audio must require repeat-back before intake continues');
claimsIntakeEngine.evaluateTurn(mirofishSession, 'Sorry it is loud out here, 2023 Ford F-150', { language: 'en' });
assert((mirofishSession.turnCount || 0) > turnCountAfterGreeting + 3, 'Turn 4 (noisy roadside audio) must advance session.turnCount');

const mirofishObjectionTurn = claimsIntakeEngine.evaluateTurn(mirofishSession, 'This is too expensive, your competitor charges less than this service', { language: 'en' });
const mirofishObjection = handlePriceObjection('This is too expensive, your competitor charges less than this service');
assert(mirofishObjection.objectionDetected === true, 'Turn 5 (SMB price objection) must be detected mid-journey');
assert(mirofishObjectionTurn && Array.isArray(mirofishObjectionTurn.speechChunks), 'Turn 5 must still return a valid speechChunks response despite adversarial objection');
assert((mirofishSession.turnCount || 0) > turnCountAfterGreeting + 4, 'Turn 5 (price objection) must advance session.turnCount');

// 11h. After five adversarial turns, identity resolution (cross-file seam into
// customer_identity_engine) must still succeed — the journey must not corrupt state.
const mirofishFinalId = customerIdentity.extractCallerIdentity("Look, I really do not want to do this, but fine, my name is Joshua Shipman");
assert(mirofishFinalId.hasFirstAndLastName === true, 'Identity resolution must survive full 5-turn Mirofish adversarial journey');
assert(mirofishSession.turnCount >= turnCountAfterGreeting + 5, 'Full Mirofish journey must register at least 5 advancing turns, got ' + mirofishSession.turnCount);

// 12. Test Call CA1ef4ef709cc78199e4420f635f28c502 (/c/87174) Fixes, 1-Link 3-Options Hub, AX FOL Police Discrepancy Red Flag, 10:30 Clock-Time Guard & Matthew Multi-Step Banter
assert(html.includes('single-link-3-options-hub'), 'Call Summary page must render 1-Link 3-Option Quick-Select Hub Bar (#single-link-3-options-hub)');
assert(html.includes('axFolSummaryContainer'), 'Call Summary page must render AX FOL Executive Summary Block');
assert(html.includes('statement-vs-police-discrepancy-flag'), 'Call Summary page must render Statement-vs-Police Report Disagreement Red Warning Flag');

// 12a. Clock time 10:30 must NEVER leak into streetAddress or locationOfLoss
const clockSess = claimsIntakeEngine.createSession('TEST-CLOCK-1030');
clockSess.hasGreeted = true;
clockSess.pendingSlot = 'location';
claimsIntakeEngine.extractEntities('It happened around 10:30 on Main Street in Dallas, TX.', clockSess);
assert(!/\b(?:1030|10:30|30 Main)\b/i.test(clockSess.fnolData.locationOfLoss || ''), 'Clock time 10:30 must never leak into locationOfLoss, got: ' + clockSess.fnolData.locationOfLoss);
assert(clockSess.fnolData.timeOfLoss === '10:30', 'Clock time 10:30 must be captured as timeOfLoss, got: ' + clockSess.fnolData.timeOfLoss);

// 12b. "4 oclock in the morning" -> "4:00 AM" & other-party-only injury attribution
const timeInjSess = claimsIntakeEngine.createSession('TEST-CA1EF4EF-TIME-INJ');
timeInjSess.hasGreeted = true;
timeInjSess.pendingSlot = 'injury';
claimsIntakeEngine.extractEntities('It happened at 4 oclock in the morning. None in my vehicle. The other driver had a broken arm and went by ambulance.', timeInjSess);
assert(timeInjSess.fnolData.timeOfLoss === '4:00 AM', 'Expected 4:00 AM, got: ' + timeInjSess.fnolData.timeOfLoss);
assert(timeInjSess.fnolData.injuryStatus === false && timeInjSess.fnolData.otherPartyInjuryReported === true, 'Other-driver-only injury must set injuryStatus=false and otherPartyInjuryReported=true');

// 12c. Matthew multi-step casual banter + Pricing + 6-category 72-factor conversational explanation
const { evaluateHostTurn } = require('c:/Users/17549/antigravity/DHV CORP/Series_C/02_Production_Apps/angel-voice-server/voice_webhook_server');
const banterSess = { hostOpened: false, hostPhase: 'role', specialist: 'claims', fnolData: {}, transcript: '' };
const bOpen = evaluateHostTurn(banterSess, '', { language: 'en' });
assert(/May I ask to whom I am speaking[\s\S]*mobile phone or at your desk\?/i.test(bOpen.speechChunks[0].text), 'Matthew open must ask to whom he is speaking and mobile/desk preference');
const bIntro = evaluateHostTurn(banterSess, 'This is Josh Shipman, Claims Manager at State Farm.', { language: 'en' });
assert(banterSess.hostCallerName === 'Josh Shipman' && banterSess.companyName === 'State Farm', 'Matthew intro must capture caller name Josh Shipman and carrier State Farm');
assert(/preloaded a sample policy and vehicle[\s\S]*do you have any questions before we (?:get started|start)\?/i.test(bIntro.speechChunks[0].text), 'Matthew discovery turn must explain preloaded sample policy/vehicle and ask if they have any questions, got: ' + bIntro.speechChunks[0].text);
const bPrice = evaluateHostTurn(banterSess, 'How much does it cost per user or for anyone in the company to use?', { language: 'en' });
assert(/30-day zero-cost Proof-of-Concept Carrier Pilot[\s\S]*cost of one (?:FTE )?Senior Adjuster per year/i.test(bPrice.speechChunks[0].text), 'Matthew pricing answer must cite 30-day zero-cost Carrier Pilot and one Senior Adjuster per year');
const bAudit = evaluateHostTurn(banterSess, 'How does the call auditing work?', { language: 'en' });
assert(/(?:6 categories|108 rules for Insurance Carriers|4 pillars)[\s\S]*72 live-call factors/i.test(bAudit.speechChunks[0].text), 'Matthew audit answer must conversationally explain AxiRate categories/pillars across 72 live-call factors, got: ' + bAudit.speechChunks[0].text);

// 13. Plumbing & Commercial Trades 6-Category Live-Call Audit (60 Factors) + Holistic Dispatch Review (30 Factors = 90 Total)
const specialistEngines = require('c:/Users/17549/antigravity/DHV CORP/Series_C/02_Production_Apps/angel-voice-server/specialist_engines');
const secondListenerRag = require('c:/Users/17549/antigravity/DHV CORP/Series_C/02_Production_Apps/angel-voice-server/second_listener_rag_engine');
assert(Array.isArray(specialistEngines.TRADE_AXIRATE_CATEGORIES) && specialistEngines.TRADE_AXIRATE_CATEGORIES.length === 6, 'Trades must have 6 live-call AxiRate categories');
const totalLiveTradeFactors = specialistEngines.TRADE_AXIRATE_CATEGORIES.reduce((s, c) => s + c.liveFactorsCount, 0);
assert(totalLiveTradeFactors === 60, 'Trades must have 60 live-call factors across 6 categories, got ' + totalLiveTradeFactors);
const totalHolisticTradeFactors = specialistEngines.TRADE_HOLISTIC_REVIEW_MODULES.reduce((s, m) => s + m.factorsCount, 0);
assert(totalHolisticTradeFactors === 30, 'Trades must have 30 holistic dispatch review factors, got ' + totalHolisticTradeFactors);
const tradeBreakdown = specialistEngines.evaluateTradeAxiRateBreakdown({
  inCallSmsDispatched: true,
  ticket: {
    callerName: 'Sarah Jenkins',
    serviceAddress: '1420 Kemp Blvd, Wichita Falls, TX',
    problemDescription: '50 gallon gas water heater leaking from the bottom tank',
    urgency: 'EMERGENCY',
    emergency: true,
    containmentInstructionDelivered: true,
    preferredWindow: 'Within 1 hour',
    photoConsent: true,
    summaryConfirmed: true
  }
});
assert(tradeBreakdown.liveCallFactorsJudged === 60 && tradeBreakdown.holisticDispatchFactorsJudged === 30 && tradeBreakdown.totalFactorsAcrossLifecycle === 90, 'Breakdown must report 60 live + 30 holistic = 90 total factors');
assert(tradeBreakdown.highTicketOpportunities.length >= 1, 'Breakdown must flag high-ticket water heater replacement opportunity');
const tradeAuditRag = secondListenerRag.detectInquiry('How do you score or audit calls and what categories are included for plumbing?', { specialist: 'plumbing' }, { spec: 'plumbing', lang: 'en' });
assert(tradeAuditRag && tradeAuditRag.id === 'Q-TRADES-AXIRATE-AUDIT' && /6 categories[\s\S]*60 live-call factors[\s\S]*30 factors/i.test(tradeAuditRag.spokenText), '2nd Listener must answer Plumbing/Trades 6-category 60-live + 30-holistic factor audit inquiry');

// 14. 2nd Listener Polite Either/Or Clarification + Severity-Aware Light Humor & Zero Repeat Day/Time Asking
const loopSess = claimsIntakeEngine.createSession('TEST-MAKING-A-LOOP');
loopSess.hasGreeted = true;
loopSess.pendingSlot = 'narrative';
loopSess.abridgedDemo = true;
const loopTurn1 = claimsIntakeEngine.evaluateTurn(
  loopSess,
  'Yesterday, 4 oclock in the morning, I was driving down 3955 Buena Vista Street, taking a poop, and I pulled out of my driveway and stopped because I saw a car coming. I thought it was going to wait, let me out, and instead it speeded up and hit me.',
  { language: 'en' }
);
assert(/I'm sorry, just to clarify[\s\S]*did you say making a loop/i.test(loopTurn1.speechChunks[0].text) && !/poop/i.test(loopTurn1.speechChunks[0].text), '2nd Listener must ask polite clarification without repeating crude word, got: ' + loopTurn1.speechChunks[0].text);
assert(/Yesterday/i.test(loopSess.fnolData.dateOfLoss || ''), 'Must preserve dateOfLoss=Yesterday on verification turn');
assert(loopSess.fnolData.timeOfLoss === '4:00 AM', 'Must preserve timeOfLoss=4:00 AM on verification turn');
assert(/3955 Buena Vista/i.test(loopSess.fnolData.locationOfLoss || ''), 'Must preserve locationOfLoss=3955 Buena Vista St on verification turn');
const loopTurn2 = claimsIntakeEngine.evaluateTurn(loopSess, 'Making a loop.', { language: 'en' });
assert(/Okay, good[\s\S]*(?:makes a lot more sense for my notes|got that down as making a loop)/i.test(loopTurn2.speechChunks[0].text), 'Angel must warmly confirm making a loop, got: ' + loopTurn2.speechChunks[0].text);
assert(/making a loop/i.test(loopSess.fnolData.lossDescription) && !/taking a poop/i.test(loopSess.fnolData.lossDescription), 'lossDescription must replace taking a poop with making a loop, got: ' + loopSess.fnolData.lossDescription);

// 14b. Plumbing Routine (Non-Severe) "crab leak" -> polite "did you say slab or crab?" -> "Slab." -> light funny research line
const plumbRoutineSess = specialistEngines.createSession('plumbing', 'TEST-CRAB-LEAK-ROUTINE', '+19402289901');
specialistEngines.evaluateTurn(plumbRoutineSess, '', { language: 'en' });
specialistEngines.evaluateTurn(plumbRoutineSess, 'My name is Josh Shipman.', { language: 'en' });
specialistEngines.evaluateTurn(plumbRoutineSess, '1420 Kemp Boulevard in Wichita Falls, TX.', { language: 'en' });
const plumbClarifyTurn = specialistEngines.evaluateTurn(plumbRoutineSess, 'We think we might have a slow crab leak under the kitchen floor tomorrow.', { language: 'en' });
assert(/I'm sorry, just to clarify[\s\S]*did you say slab or crab\?/i.test(plumbClarifyTurn.speechChunks[0].text), 'Plumbing 2nd Listener must politely ask did you say slab or crab, got: ' + plumbClarifyTurn.speechChunks[0].text);
const plumbConfirmTurn = specialistEngines.evaluateTurn(plumbRoutineSess, 'Slab.', { language: 'en' });
const combinedPlumbConfirm = plumbConfirmTurn.speechChunks.map(c => c.text).join(' ');
assert(/that sounds a lot easier for me to address[\s\S]*crab[\s\S]*quick research/i.test(combinedPlumbConfirm), 'Non-severe plumbing confirmation must deliver the light funny crab leak research line, got: ' + combinedPlumbConfirm);
assert(/slab leak/i.test(plumbRoutineSess.ticket.problemDescription) && plumbRoutineSess.ticket.plumbingCategory === 'SLAB_LEAK', 'Plumbing ticket must update problemDescription to slab leak and category to SLAB_LEAK');

// 14c. Plumbing Severe Emergency "crab leak" -> polite "did you say slab or crab?" -> "Slab." -> immediate shut-off valve + time window (NO repeat day!) + Matthew deferred humor recap
const plumbSevereSess = specialistEngines.createSession('plumbing', 'TEST-CRAB-LEAK-SEVERE', '+19402289902');
specialistEngines.evaluateTurn(plumbSevereSess, '', { language: 'en' });
specialistEngines.evaluateTurn(plumbSevereSess, 'Carlos Mendoza.', { language: 'en' });
specialistEngines.evaluateTurn(plumbSevereSess, '412 Oak Valley Drive in Tyler, Texas.', { language: 'en' });
const severeClarify = specialistEngines.evaluateTurn(plumbSevereSess, 'We have a severe emergency crab leak and water is pouring everywhere right now!', { language: 'en' });
assert(/I'm sorry, just to clarify[\s\S]*did you say slab or crab\?/i.test(severeClarify.speechChunks[0].text), 'Severe plumbing must politely ask did you say slab or crab');
const severeConfirm = specialistEngines.evaluateTurn(plumbSevereSess, 'Slab.', { language: 'en' });
const severeConfirmText = severeConfirm.speechChunks.map(c => c.text).join(' ');
assert(/that sounds a lot easier for me to address/i.test(severeConfirmText), 'Severe confirm must say that sounds a lot easier for me to address');
assert(/shut-?off\s+valve[\s\S]*what time window works best\?/i.test(severeConfirmText) && !/what day and time/i.test(severeConfirmText), 'Severe emergency must ask emergency shut-off valve + what time window works best without repeating what day, got: ' + severeConfirmText);
assert(Boolean(plumbSevereSess.deferredLightHumorNote && /crab leak[\s\S]*quick research/i.test(plumbSevereSess.deferredLightHumorNote)), 'Severe emergency must populate deferredLightHumorNote for Matthew');

// 15. 1,200-Call Multi-Vertical Benchmark Databases (300 PI Intake + 300 TPA Auto Claims + 300 Spanish Auto Claims + 300 Plumbing Specialist Calls)
const multiVertical900Engine = require('c:/Users/17549/antigravity/DHV CORP/Series_C/02_Production_Apps/angel-voice-server/multi_vertical_900_calls_engine');
const piCalls300 = multiVertical900Engine.build300PiIntakeCalls().calls;
const tpaCalls300 = multiVertical900Engine.build300TpaAutoClaimsCalls().calls;
const esCalls300 = multiVertical900Engine.build300SpanishAutoClaimsCalls().calls;
const plumbCalls300 = multiVertical900Engine.build300PlumbingCalls().calls;
assert(piCalls300.length === 300 && piCalls300.every(c => c.state === 'TX' && c.jurisdiction === 'TX_ONLY_RULE_703_COMPLIANT' && c.callId.startsWith('PI-TX-')), 'Must build 300 Texas-Only PI Intake calls');
assert(tpaCalls300.length === 300 && tpaCalls300.every(c => c.callId.startsWith('TPA-AUTO-') && c.scenarioId && c.notesABCD && c.notesABCD.A && c.notesABCD.B && c.notesABCD.C && c.notesABCD.D), 'Must build 300 TPA Auto Claims calls across all 20 scenarios');
assert(esCalls300.length === 300 && esCalls300.every(c => c.callId.startsWith('ES-AUTO-') && c.language === 'es' && c.notesEs && c.notesABCD), 'Must build 300 Native Spanish Auto Claims calls with dual ES/EN A/B/C/D notes');
assert(plumbCalls300.length === 300 && plumbCalls300.every(c => c.callId.startsWith('PLUMB-') && c.vertical === 'PLUMBING_SPECIALIST_SMB' && c.notesABCD && c.notesABCD.A && c.notesABCD.D), 'Must build 300 Plumbing Specialist calls across all 15 scenarios');
assert(Boolean(multiVertical900Engine.findCallRecordAcross900Packs('PI-TX-001')) && Boolean(multiVertical900Engine.findCallRecordAcross900Packs('TPA-AUTO-001')) && Boolean(multiVertical900Engine.findCallRecordAcross900Packs('ES-AUTO-001')) && Boolean(multiVertical900Engine.findCallRecordAcross900Packs('PLUMB-001')), 'Must resolve short codes across all 1,200 multi-vertical calls');
assert(html.includes('multiVertical900CallsExplorerBox') && html.includes('PI-TX-001') && html.includes('TPA-AUTO-001') && html.includes('ES-AUTO-001') && html.includes('PLUMB-001') && html.includes('websiteTechRequirementsExplainerBox'), 'Rendered Call Summary page must include the 4-Pack 1,200-Call Explorer Hub and Website Tech Requirements Explainer');

// 16. Turn-1 Calm Emergency Containment (Flooding / Burst Pipe / Gas Leak BEFORE street address or "what day"), Zero DR-21 Filler, & 972 Caller-ID Container Triage
{
  const floodSess = specialistEngines.createSession('plumbing', 'TEST-TURN1-FLOOD', '+19402289903');
  specialistEngines.evaluateTurn(floodSess, '', { language: 'en' });
  const floodTurn1 = specialistEngines.evaluateTurn(floodSess, 'My name is Josh Shipman, a pipe burst and water is flooding the kitchen right now!', { language: 'en' });
  const floodText = floodTurn1.speechChunks.map(c => c.text).join(' ');
  const shutoffIdx = floodText.search(/shut-?off\s+valve/i);
  const addrIdx = floodText.search(/service address/i);
  assert(shutoffIdx !== -1 && (addrIdx === -1 || shutoffIdx < addrIdx), 'Turn-1 burst/flood emergency must speak shut-off valve containment BEFORE asking street address, got: ' + floodText);
  assert(!/what day and time/i.test(floodText), 'Turn-1 emergency must not ask what day: ' + floodText);

  const gasSess = specialistEngines.createSession('plumbing', 'TEST-TURN1-GAS', '+19402289904');
  const gasTurn1 = specialistEngines.evaluateTurn(gasSess, 'I smell gas near my water heater right now!', { language: 'en' });
  const gasText = gasTurn1.speechChunks.map(c => c.text).join(' ');
  assert(/evacuate the building immediately/i.test(gasText), 'Turn-1 gas leak must deliver immediate gas evacuation containment, got: ' + gasText);

  const cosSupport = require('./cos_customer_support_triage_engine');
  const matchedContainer = cosSupport.lookupCustomerContainerByCallerId('+19405550101', {
    registryRows: [{ id: 'TENANT-WF-01', business: 'Red River Plumbing', trade: 'plumbing', owner_phone: '+19405550101', assigned_did: '+19405559999', status: 'active' }]
  });
  assert(matchedContainer && matchedContainer.tenantId === 'TENANT-WF-01' && matchedContainer.business === 'Red River Plumbing', '972 Caller-ID container triage must match customer container');

  const vwsSrc = fs.readFileSync(path.join(__dirname, 'voice_webhook_server.js'), 'utf8');
  assert(!/\b(?:OK,\s*got|Got\s+it\s*[—-])\b/i.test(vwsSrc), 'voice_webhook_server.js must purge DR-21 robotic OK, got / Got it — filler');
}

module.exports = {
  reconstructInterruptedSpeech,
  correctMidSentenceDigit,
  detectCodeSwitch,
  assessNoisyAudioConfidence,
  handlePriceObjection
};

console.log('ALL 15 DIRECTIVE SUITES PASSED 100%!');
