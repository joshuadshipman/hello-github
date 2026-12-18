'use strict';
/**
 * multi_slot_patch_middleware.js
 * =============================================================================
 * Gemini Carbon Turn-2 Deliverable (2026-12-10):
 * Turn-Wide Multi-Slot Patch, Mid-Playback Barge-In Rollback, Highway-Safe Speed
 * Contradiction Reconciliation, and Late `otherPartyInfo` Premature-Close Guard.
 * =============================================================================
 */

const assert = require('assert');

const CORRECTION_TRIGGER_RE =
  /\b(actually|wait|hold\s+on|sorry|i\s+meant|meant\s+to\s+say|not\s+[a-z0-9\s]{2,25},?\s*it\s+was|wasn'?t\s+[a-z0-9\s]{2,25},?\s*it\s+was|change\s+that|correction|did\s+end\s+up|ended\s+up|en\s+realidad|espere|espera|perd[oó]n|quise\s+decir|no\s+fue\s+en|s[ií]\s+lleg[oó])\b/i;

const BARGE_IN_LEAD_RE =
  /^(?:wait|hold\s+on|no\b|actually|stop|espere|no\s+espere|perd[oó]n)\b/i;

const VEHICLE_DAMAGE_ANATOMY_RE =
  /\b(front\s+bumper|rear\s+bumper|quarter\s+panel|fender|hood|windshield|tailgate|grille|headlight|taillight|door|axle|wheel|12\s*o'?clock|6\s*o'?clock|3\s*o'?clock|9\s*o'?clock|parachoques|defensa|cofre|parabrisas|llanta|puerta)\b/i;

const STREET_ANCHOR_RE =
  /\b(?:on|at|near|off|by|it\s+was(?:\s+on)?|era(?:\s+en)?|en|por|sobre|cerca\s+de)\s+((?:(?:IH|I|US|TX|FM|Hwy|Highway|Calle|Avenida|Av\.?|Blvd\.?)\s*[-\d]+|[A-ZÁÉÍÓÚÑ][a-záéíóúñ0-9.']+(?:\s+[A-ZÁÉÍÓÚÑ][a-záéíóúñ0-9.']+){0,3})\s*(?:Road|Rd|Street|St|Avenue|Ave|Boulevard|Blvd|Parkway|Pkwy|Freeway|Fwy|Highway|Hwy|Lane|Ln|Drive|Dr|Way|Tollway|Expressway))\b/i;

const NOT_X_IT_WAS_Y_LOC_RE =
  /\b(?:wasn'?t|not|no\s+fue(?:\s+en)?)\s+([A-ZÁÉÍÓÚÑ][a-záéíóúñ0-9.\s]{2,28}?)\s*(?:,\s*(?:it\s+was(?:\s+on)?|fue(?:\s+en)?|sino(?:\s+en)?)\s*|\s+(?:it\s+was(?:\s+on)?|fue\s+en|sino(?:\s+en)?)\s+)([A-ZÁÉÍÓÚÑ][a-záéíóúñ0-9.\s]{2,34}?)(?=\s*(?:,|\band\b|\by\b|\bthe\s+police\b|\bpolice\b|\bla\s+polic[ií]a\b|\bi\s+was\b|[.?!]|$))/i;

const SORRY_IT_WAS_LOC_RE =
  /\b(?:actually\s+sorry,?\s*it\s+was(?:\s+on)?|sorry,?\s*it\s+was(?:\s+on)?|perd[oó]n,?\s*era(?:\s+en)?)\s+([A-ZÁÉÍÓÚÑ][a-záéíóúñ0-9.\s]{2,34}?)(?=\s*(?:,|\band\b|\by\b|\bi\s+was\b|\bthe\s+police\b|\bpolice\b|[.?!]|$))/i;

const POLICE_POSITIVE_RE =
  /\b(police\s+(?:did|ended\s+up|just)\s+(?:come|coming|show(?:\s+up)?|showing|arrive|arriving|respond)|officers?\s+(?:came|arrived|are\s+here|showed\s+up)|cops?\s+(?:came|showed)|(?:gave|got)\s+(?:me\s+)?a?\s*(?:case|report)\s+number|la\s+polic[ií]a\s+s[ií]\s+(?:lleg[oó]|vino|acudi[oó])|llegaron\s+los\s+oficiales|vino\s+tr[aá]nsito)\b/i;

const POLICE_NEGATIVE_RE =
  /\b(police\s+(?:didn'?t|never|wouldn'?t)\s+(?:come|show)|no\s+police\s+came|nobody\s+called\s+911|la\s+polic[ií]a\s+no\s+(?:lleg[oó]|vino)|no\s+vino\s+la\s+polic[ií]a)\b/i;

const INJURY_POSITIVE_RE =
  /\b((?:neck|back|shoulder|head|chest|wrist|knee)\s+(?:is\s+hurting|hurts|aches)|feeling\s+(?:dizzy|shaky|sore)|(?:someone|my\s+(?:wife|husband|kid|son|daughter|passenger))\s+is\s+(?:hurt|bleeding|crying|unconscious|complaining\s+of\s+pain)|ambulance\s+is\s+coming|need\s+an?\s+ambulance|me\s+duele\s+(?:el\s+cuello|la\s+espalda|la\s+cabeza|el\s+pecho)|est[aá]\s+sangrando|hay\s+heridos)\b/i;

const NON_DRIVABLE_TOW_RE =
  /\b(airbags?\s+(?:deployed|went\s+off|popped)|(?:green|red|oil|coolant|transmission)?\s*fluids?\s+(?:is\s+|are\s+)?(?:leaking|dripping|pouring|everywhere)|coolant\s+is\s+leaking|wheel\s+is\s+(?:bent|crooked|jammed)|won'?t\s+(?:start|crank|move|steer)|can'?t\s+drive\s+it|needs?\s+a\s+tow|bolsas?\s+de\s+aire\s+se\s+(?:activaron|abrieron)|tirando\s+l[ií]quido|no\s+(?:arranca|camina)|ocupo\s+gr[uú]a)\b/i;

const AIRBAG_DEPLOYED_RE =
  /\b(airbags?\s+(?:deployed|went\s+off|popped)|bolsas?\s+de\s+aire\s+se\s+(?:activaron|abrieron))\b/i;

const STOPPED_MOTION_RE =
  /\b(completely\s+stopped|dead\s+stop|stopped\s+at\s+(?:a|the)\s+(?:red\s+)?light|i\s+was\s+stopped\b|sitting\s+at\s+(?:a|the)\s+light|parked|standing\s+still|totalmente\s+detenid[oa]|parad[oa]\s+en\s+el\s+sem[aá]foro|estacionad[oa])\b/i;

const SPEED_MPH_RE =
  /\b(?:going|doing|rolling|moving|traveling|iba(?:\s+como)?\s+a|como\s+a)\s+(?:about\s+|maybe\s+|around\s+|like\s+|roughly\s+)?(\d{1,3})\s*(?:mph|miles\s+(?:per|an)\s+hour|millas(?:\s+por\s+hora)?)?\b|\b(\d{1,3})\s*(?:mph|miles\s+(?:per|an)\s+hour|millas(?:\s+por\s+hora)?)\b/i;

const LATE_OTHER_PARTY_RE =
  /\b(?:other\s+(?:driver|guy|lady)(?:,?\s*(?:his|her)\s+name\s+is)?|his\s+name\s+is|her\s+name\s+is|el\s+otro\s+(?:chofer|conductor)\s+se\s+llama)\s+([A-ZÁÉÍÓÚÑ][a-záéíóúñ]+(?:\s+[A-ZÁÉÍÓÚÑ][a-záéíóúñ]+){0,2})(?:.*?\b(State\s+Farm|GEICO|Progressive|Allstate|USAA|Liberty\s+Mutual|Farmers|Nationwide|AAA|Travelers|Chubb|Fred\s+Loya)\b)?/i;

function scoreLocationSpecificity(candidate = '') {
  const clean = String(candidate || '').trim();
  if (!clean || VEHICLE_DAMAGE_ANATOMY_RE.test(clean)) return 0;
  let score = 0;
  if (/\b(Road|Rd|Street|St|Ave|Avenue|Blvd|Boulevard|Pkwy|Parkway|Fwy|Freeway|Hwy|Highway|Ln|Lane|Dr|Drive|Tollway|Calle|Avenida|I-\d+|US-\d+|FM-\d+|TX-\d+)\b/i.test(clean)) score += 2;
  if (/^[A-ZÁÉÍÓÚÑ][a-záéíóúñ]+/.test(clean) && clean.length >= 4) score += 1;
  if (/\b(maybe|may|front|rear|bumper|clock|miles|mph|going|rolling)\b/i.test(clean)) score -= 3;
  return score;
}

function parseSpeedAndMotion(utterance = '') {
  const hasStoppedPhrase = STOPPED_MOTION_RE.test(utterance);
  const speedMatch = String(utterance || '').match(SPEED_MPH_RE);
  let speedMph = null;

  if (speedMatch) {
    const raw = Number(speedMatch[1] !== undefined ? speedMatch[1] : speedMatch[2]);
    const isHighwayNumber = new RegExp(`\\b(?:I|IH|US|TX|FM|Highway|Hwy|Loop)[-\\s]*${raw}\\b`, 'i').test(utterance);
    const isReportNumber = /\breport(?:\s+number)?\s+\d/i.test(utterance) && !/\b(?:mph|miles|rolling|going|moving|traveling|doing|iba)\b/i.test(utterance);
    if (!isHighwayNumber && !isReportNumber && !Number.isNaN(raw) && raw >= 0 && raw <= 115) {
      speedMph = raw;
    }
  }

  let motion = null;
  if (hasStoppedPhrase && speedMph === null) {
    motion = 'stopped';
    speedMph = 0;
  } else if (speedMph !== null && speedMph >= 3) {
    motion = 'moving';
  } else if (speedMph === 0) {
    motion = 'stopped';
  }

  return { speedMph, motion, hasBothInSameTurn: hasStoppedPhrase && speedMph !== null && speedMph >= 5 };
}

/**
 * Standalone functional middleware (`applyMultiSlotPatchMiddleware`) plus in-place
 * `applyMultiSlotPatchToClaimsSession(session, utterance, lang, nowMs)` adapter for `claims_intake_engine.js`.
 */
function applyMultiSlotPatchMiddleware(sessionState = {}, turnInput = {}) {
  const utterance = String(turnInput.utterance || '');
  const lang = turnInput.lang || sessionState.lang || 'en';
  const nowMs = turnInput.nowMs || Date.now();

  const nextState = JSON.parse(JSON.stringify(sessionState));
  nextState.slots = nextState.slots || {};
  nextState.auditLog = nextState.auditLog || [];

  const patches = [];
  let contradiction = null;
  let bargeInRolledBackTo = null;

  // 1. Mid-Playback Barge-In Slot Rollback
  const lastSentMs = nextState.lastPromptSentAtMs || 0;
  const lastWordCount = nextState.lastPromptWordCount || 0;
  const estimatedPlaybackMs = lastWordCount * 380;
  const isMidPlayback = lastSentMs > 0 && (nowMs - lastSentMs) < estimatedPlaybackMs;

  if (isMidPlayback && BARGE_IN_LEAD_RE.test(utterance.trim()) && nextState.previousPromptedSlot) {
    bargeInRolledBackTo = nextState.previousPromptedSlot;
    nextState.activeSlot = bargeInRolledBackTo;
  }

  const isCorrectionContext =
    CORRECTION_TRIGGER_RE.test(utterance) ||
    bargeInRolledBackTo !== null ||
    nextState.activeSlot === 'summaryConfirm';

  // 2. Location Patch
  const contrastLoc = utterance.match(NOT_X_IT_WAS_Y_LOC_RE);
  const sorryLoc = !contrastLoc ? utterance.match(SORRY_IT_WAS_LOC_RE) : null;
  if (contrastLoc && contrastLoc[2]) {
    const candidate = contrastLoc[2].trim().replace(/[.,!?]+$/, '');
    if (scoreLocationSpecificity(candidate) >= 1) {
      patches.push({ slot: 'locationOfLoss', from: nextState.slots.locationOfLoss ?? null, to: candidate });
      nextState.slots.locationOfLoss = candidate;
    }
  } else if (sorryLoc && sorryLoc[1]) {
    const candidate = sorryLoc[1].trim().replace(/[.,!?]+$/, '');
    if (scoreLocationSpecificity(candidate) >= 1) {
      patches.push({ slot: 'locationOfLoss', from: nextState.slots.locationOfLoss ?? null, to: candidate });
      nextState.slots.locationOfLoss = candidate;
    }
  } else if (isCorrectionContext && !VEHICLE_DAMAGE_ANATOMY_RE.test(utterance)) {
    const streetMatch = utterance.match(STREET_ANCHOR_RE);
    if (streetMatch && streetMatch[1]) {
      const candidate = streetMatch[1].trim().replace(/[.,!?]+$/, '');
      if (scoreLocationSpecificity(candidate) >= 2 && candidate !== nextState.slots.locationOfLoss) {
        patches.push({ slot: 'locationOfLoss', from: nextState.slots.locationOfLoss ?? null, to: candidate });
        nextState.slots.locationOfLoss = candidate;
      }
    }
  }

  // 3. Police Report Patch
  if (POLICE_POSITIVE_RE.test(utterance) && nextState.slots.policeReport !== true) {
    patches.push({ slot: 'policeReport', from: nextState.slots.policeReport ?? null, to: true });
    nextState.slots.policeReport = true;
  } else if (isCorrectionContext && POLICE_NEGATIVE_RE.test(utterance) && nextState.slots.policeReport !== false) {
    patches.push({ slot: 'policeReport', from: nextState.slots.policeReport ?? null, to: false });
    nextState.slots.policeReport = false;
  }

  // 4. Injury / Occupant Pain Escalation Patch
  if (INJURY_POSITIVE_RE.test(utterance) && nextState.slots.injuriesReported !== true) {
    patches.push({ slot: 'injuriesReported', from: nextState.slots.injuriesReported ?? null, to: true });
    nextState.slots.injuriesReported = true;
  }

  // 5. Drivability / Airbags / Tow-Triage Safety Flags
  if (AIRBAG_DEPLOYED_RE.test(utterance)) {
    nextState.slots.airbagsDeployed = true;
  }
  if (NON_DRIVABLE_TOW_RE.test(utterance) && nextState.slots.drivable !== false) {
    patches.push({ slot: 'drivable', from: nextState.slots.drivable ?? null, to: false });
    nextState.slots.drivable = false;
    nextState.slots.needsTowTriage = true;
  }

  // 6. Late Third-Party Driver / Carrier Addition (blocks premature summaryConfirm hangup)
  const lateParty = utterance.match(LATE_OTHER_PARTY_RE);
  if (lateParty && lateParty[1] && nextState.slots.singleVehicleLoss !== true) {
    const cleanDriverName = lateParty[1].trim().replace(/\s+(?:with|from|driving|in|who|and|con|de|manejando)\b[\s\S]*$/i, '').trim();
    const partySummary = lateParty[2]
      ? `${cleanDriverName} (${lateParty[2].trim()})`
      : cleanDriverName;
    if (nextState.slots.otherPartyInfo !== partySummary) {
      patches.push({ slot: 'otherPartyInfo', from: nextState.slots.otherPartyInfo ?? null, to: partySummary });
      nextState.slots.otherPartyInfo = partySummary;
    }
  }

  // 7. Cross-Turn Motion vs. Speed Contradiction Detection
  const { speedMph, motion, hasBothInSameTurn } = parseSpeedAndMotion(utterance);
  const prevMotion = nextState.slots.vehicleMotion ?? null;
  const prevSpeed = nextState.slots.estimatedSpeedMph ?? null;
  const wasPreviouslyStopped = prevMotion === 'stopped' || prevSpeed === 0;
  const wasPreviouslyMoving = prevMotion === 'moving' || (typeof prevSpeed === 'number' && prevSpeed >= 5);

  if (nextState.pendingContradiction && nextState.pendingContradiction.type === 'MOTION_VS_SPEED' && (motion !== null || speedMph !== null)) {
    nextState.slots.vehicleMotion = motion !== null ? motion : (speedMph === 0 ? 'stopped' : 'moving');
    nextState.slots.estimatedSpeedMph = speedMph !== null ? speedMph : (motion === 'stopped' ? 0 : prevSpeed);
    patches.push({
      slot: 'motionSpeedResolved',
      from: `${prevMotion}/${prevSpeed}`,
      to: `${nextState.slots.vehicleMotion}/${nextState.slots.estimatedSpeedMph}`
    });
    nextState.pendingContradiction = null;
  } else if (
    hasBothInSameTurn ||
    (wasPreviouslyStopped && speedMph !== null && speedMph >= 5) ||
    (wasPreviouslyMoving && motion === 'stopped')
  ) {
    const candidateMph = speedMph && speedMph >= 5 ? speedMph : prevSpeed;
    contradiction = {
      type: 'MOTION_VS_SPEED',
      priorValue: { vehicleMotion: prevMotion, estimatedSpeedMph: prevSpeed },
      incomingValue: { vehicleMotion: motion, estimatedSpeedMph: speedMph },
      clarifyPrompt:
        lang === 'es'
          ? `Solo para dejar mis notas claras para el ajustador — ¿estaba totalmente detenido al momento del impacto, o iba avanzando como a ${candidateMph} millas por hora?`
          : `Just so my notes are accurate for your adjuster — were you completely stopped at impact, or moving around ${candidateMph} miles an hour?`
    };
    nextState.pendingContradiction = contradiction;
  } else {
    if (motion && !prevMotion) nextState.slots.vehicleMotion = motion;
    if (speedMph !== null && prevSpeed === null) nextState.slots.estimatedSpeedMph = speedMph;
  }

  if (patches.length > 0) {
    nextState.auditLog.push({ atMs: nowMs, patches, bargeInRolledBackTo });
  }

  return {
    state: nextState,
    patches,
    bargeInRolledBackTo,
    contradiction,
    preventCallClose: nextState.activeSlot === 'summaryConfirm' && (patches.length > 0 || contradiction !== null)
  };
}

/**
 * In-place adapter projecting `applyMultiSlotPatchMiddleware` onto live `claims_intake_engine.js` sessions.
 */
function applyMultiSlotPatchToClaimsSession(session, utterance, lang = 'en', nowMs = Date.now()) {
  if (!session || !utterance) return { patches: [], contradiction: null, preventCallClose: false };
  session.fnolData = session.fnolData || {};
  const fd = session.fnolData;
  fd.lossFacts = fd.lossFacts || {};

  const bridgeState = {
    lang,
    activeSlot: session.pendingSlot || null,
    lastPromptSentAtMs: session.lastPromptSentAtMs || 0,
    lastPromptWordCount: session.lastPromptWordCount || 0,
    previousPromptedSlot: session.previousPromptedSlot || null,
    pendingContradiction: session._pendingMotionContradiction || null,
    slots: {
      locationOfLoss: fd.locationOfLoss || null,
      policeReport: fd.policeReport ? /^yes|filed/i.test(String(fd.policeReport)) : null,
      injuriesReported: fd.injuries ? /^yes/i.test(String(fd.injuries)) : null,
      drivable: fd.vehicleDrivable ? (!/^no\b/i.test(String(fd.vehicleDrivable))) : null,
      airbagsDeployed: Boolean(fd.airbagsDeployed),
      singleVehicleLoss: fd.otherVehicleInvolved === false,
      otherPartyInfo: fd.otherPartyInfo || null,
      vehicleMotion: fd.lossFacts.vehicleMotion || (session._recordedStationaryAtImpact ? 'stopped' : null),
      estimatedSpeedMph: typeof fd.lossFacts.numericSpeedMph === 'number'
        ? fd.lossFacts.numericSpeedMph
        : (session._recordedStationaryAtImpact ? 0 : null)
    }
  };

  const res = applyMultiSlotPatchMiddleware(bridgeState, { utterance, lang, nowMs });
  if (res.bargeInRolledBackTo) {
    session.pendingSlot = res.bargeInRolledBackTo;
  }

  for (const p of res.patches) {
    if (p.slot === 'locationOfLoss' && p.to) {
      const prevCity = (fd.locationDetails && fd.locationDetails.city) || '';
      fd.locationDetails = fd.locationDetails || {};
      fd.locationDetails.streetAddress = p.to;
      fd.locationDetails.intersection = '';
      fd.locationOfLoss = prevCity && !new RegExp(prevCity, 'i').test(p.to) ? `${p.to}, ${prevCity}` : p.to;
      session._locationCorrectedThisTurn = true;
    } else if (p.slot === 'policeReport') {
      fd.policeReport = p.to ? 'Filed (Yes — Updated by Caller)' : 'No Police Report';
    } else if (p.slot === 'drivable' && p.to === false) {
      fd.vehicleDrivable = res.state.slots.airbagsDeployed
        ? 'No (Airbags Deployed / Tow Required)'
        : 'No (Fluid Leak / Mechanical Damage — Tow Required)';
      fd.airbagsDeployed = Boolean(res.state.slots.airbagsDeployed);
    } else if (p.slot === 'otherPartyInfo' && p.to) {
      fd.otherPartyInfo = p.to;
    } else if (p.slot === 'motionSpeedResolved') {
      fd.lossFacts.vehicleMotion = res.state.slots.vehicleMotion;
      fd.lossFacts.numericSpeedMph = res.state.slots.estimatedSpeedMph;
      fd.lossFacts.speed = res.state.slots.estimatedSpeedMph === 0 ? 'Stopped (0 mph)' : `${res.state.slots.estimatedSpeedMph} mph`;
      session._pendingMotionContradiction = null;
      session._contradictionsResolved = (session._contradictionsResolved || 0) + 1;
    }
  }

  if (res.state.slots.airbagsDeployed) fd.airbagsDeployed = true;
  if (res.state.slots.vehicleMotion === 'stopped' && !res.contradiction) {
    session._recordedStationaryAtImpact = true;
    fd.lossFacts.vehicleMotion = 'stopped';
  }
  if (typeof res.state.slots.estimatedSpeedMph === 'number' && res.state.slots.estimatedSpeedMph >= 5 && !res.contradiction) {
    fd.lossFacts.numericSpeedMph = res.state.slots.estimatedSpeedMph;
    if (!fd.lossFacts.speed) fd.lossFacts.speed = `${res.state.slots.estimatedSpeedMph} mph`;
  }
  if (res.contradiction) {
    session._pendingMotionContradiction = res.contradiction;
  }
  if (res.preventCallClose && session.pendingSlot === 'summaryConfirm') {
    session.summaryConfirmed = false;
    session.askedSlots = (session.askedSlots || []).filter((s) => s !== 'summaryConfirm');
  }
  return res;
}

function runMiddlewareUnitTests() {
  const initial = {
    lang: 'en',
    activeSlot: 'impactPoint',
    slots: { locationOfLoss: 'Oak Lawn', policeReport: false, vehicleMotion: 'stopped', estimatedSpeedMph: 0 }
  };
  const res1 = applyMultiSlotPatchMiddleware(initial, {
    utterance: "Actually wait—it wasn't Oak Lawn, it was Lemmon Ave, the police DID show up, and I was rolling maybe 20 miles an hour."
  });
  assert.strictEqual(res1.state.slots.locationOfLoss, 'Lemmon Ave');
  assert.strictEqual(res1.state.slots.policeReport, true);
  assert.strictEqual(res1.contradiction && res1.contradiction.type, 'MOTION_VS_SPEED');

  const res2 = applyMultiSlotPatchMiddleware(
    { lang: 'en', activeSlot: 'locationOfLoss', slots: {} },
    { utterance: 'Actually wait, front bumper right at 12 o clock going 30 mph on I-35' }
  );
  assert.strictEqual(res2.state.slots.locationOfLoss, undefined);
  assert.strictEqual(res2.state.slots.estimatedSpeedMph, 30);

  const res3 = applyMultiSlotPatchMiddleware(
    { lang: 'en', activeSlot: 'summaryConfirm', slots: { locationOfLoss: 'Preston Road' } },
    { utterance: 'Yeah looks right, oh and the other driver his name is Mark Benson with State Farm.' }
  );
  assert.strictEqual(res3.state.slots.otherPartyInfo, 'Mark Benson (State Farm)');
  assert.strictEqual(res3.preventCallClose, true);

  console.log('[PASS] multi_slot_patch_middleware.js unit tests succeeded (3/3 suites green).');
}

module.exports = {
  CORRECTION_TRIGGER_RE,
  BARGE_IN_LEAD_RE,
  VEHICLE_DAMAGE_ANATOMY_RE,
  NON_DRIVABLE_TOW_RE,
  AIRBAG_DEPLOYED_RE,
  scoreLocationSpecificity,
  parseSpeedAndMotion,
  applyMultiSlotPatchMiddleware,
  applyMultiSlotPatchToClaimsSession,
  runMiddlewareUnitTests
};

if (require.main === module && (process.argv.includes('--test') || process.argv.includes('--self-test'))) {
  runMiddlewareUnitTests();
  process.exit(0);
}
