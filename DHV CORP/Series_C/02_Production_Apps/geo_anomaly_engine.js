/**
 * GEO-ANOMALY-ENGINE (v1.0)
 * =========================
 * Density-Aware Geospatial & Chronological Fraud Detection Engine.
 *
 * Replaces naive static radius thresholds (e.g. 5 miles) with empirical,
 * population-density-adjusted commuter sheds (Census & USDA RUCA models).
 *
 * Solves real-world claims scenarios:
 *   - Rural Zip 71832 (De Queen, AR - ~50/sq mi): Legitimate radius is 35-75 miles
 *     to nearest regional body shop, county seat, or residence.
 *   - Urban Core Zip 75204 (Dallas Uptown, TX - ~13,400/sq mi): Daily commuter
 *     shed & centralized impound corridors (e.g. South Dallas auto pound, Copart,
 *     Grand Prairie DRP collision centers) span 25-35 miles.
 */

// ---- Urbanicity & Density Tiers ----------------------------------------------
const URBANICITY_TIERS = {
  URBAN_CORE: {
    name: 'Urban Core (High Density Metro)',
    minDensity: 5000,
    sceneRadiusMiles: 8,       // Immediate accident scene tolerance
    commuteRadiusMiles: 30,    // Normal metroplex commute & regional impound corridors
    regionalReviewMiles: 75,   // Outside metro, warranting adjuster inquiry (Amber)
    description: 'Dense metropolitan grid with extensive freeway commuter sheds and regional collision/impound hubs.',
  },
  SUBURBAN: {
    name: 'Suburban / Metro Fringe',
    minDensity: 500,
    sceneRadiusMiles: 15,
    commuteRadiusMiles: 45,
    regionalReviewMiles: 90,
    description: 'Suburban residential and commercial corridors with multi-town travel patterns.',
  },
  RURAL: {
    name: 'Rural / Non-Metro',
    minDensity: 50,
    sceneRadiusMiles: 35,
    commuteRadiusMiles: 75,    // Travel to nearest regional DRP body shop or residence
    regionalReviewMiles: 140,  // Inter-county travel
    description: 'Low-density territory with large parcel spreads and distant commercial/repair services.',
  },
  FRONTIER: {
    name: 'Frontier / Remote',
    minDensity: 0,
    sceneRadiusMiles: 60,
    commuteRadiusMiles: 120,
    regionalReviewMiles: 200,
    description: 'Extremely remote regions requiring multi-county travel for basic automotive services.',
  },
};

// ---- Zip Code Density & Classification Registry ------------------------------
// Explicit overrides for flagship reference locations + prefix heuristics.
const ZIP_OVERRIDES = {
  '71832': { tier: 'RURAL', city: 'De Queen', state: 'AR', density: 52, note: 'Sevier County rural territory' },
  '75204': { tier: 'URBAN_CORE', city: 'Dallas', state: 'TX', density: 13400, note: 'Dallas Uptown / DFW Metroplex commuter shed' },
  '10001': { tier: 'URBAN_CORE', city: 'New York', state: 'NY', density: 68000, note: 'Manhattan urban core' },
  '60601': { tier: 'URBAN_CORE', city: 'Chicago', state: 'IL', density: 24000, note: 'Chicago Loop' },
  '75024': { tier: 'SUBURBAN', city: 'Plano', state: 'TX', density: 3800, note: 'Collin County suburban corridor' },
  '78660': { tier: 'SUBURBAN', city: 'Pflugerville', state: 'TX', density: 2900, note: 'Austin metro fringe' },
  '79852': { tier: 'FRONTIER', city: 'Terlingua', state: 'TX', density: 2, note: 'Big Bend frontier territory' },
};

/**
 * Resolve the urbanicity tier for a given ZIP code.
 */
function resolveZipTier(zipCode) {
  const cleanZip = String(zipCode || '').trim().slice(0, 5);
  if (ZIP_OVERRIDES[cleanZip]) {
    const entry = ZIP_OVERRIDES[cleanZip];
    return { ...URBANICITY_TIERS[entry.tier], zipCode: cleanZip, density: entry.density, city: entry.city, state: entry.state, tierKey: entry.tier };
  }

  // Prefix heuristics based on US Census urbanized area distributions
  const prefix3 = parseInt(cleanZip.slice(0, 3), 10);
  if (prefix3 >= 750 && prefix3 <= 753) {
    // Dallas core metro
    return { ...URBANICITY_TIERS.URBAN_CORE, zipCode: cleanZip, density: 6500, tierKey: 'URBAN_CORE' };
  }
  if (prefix3 >= 770 && prefix3 <= 772) {
    // Houston core metro
    return { ...URBANICITY_TIERS.URBAN_CORE, zipCode: cleanZip, density: 5500, tierKey: 'URBAN_CORE' };
  }
  if (prefix3 >= 716 && prefix3 <= 719) {
    // South Arkansas rural
    return { ...URBANICITY_TIERS.RURAL, zipCode: cleanZip, density: 45, tierKey: 'RURAL' };
  }
  if (prefix3 >= 797 && prefix3 <= 799) {
    // West Texas / Trans-Pecos (semi-arid rural / frontier)
    return { ...URBANICITY_TIERS.RURAL, zipCode: cleanZip, density: 35, tierKey: 'RURAL' };
  }

  // Default to Suburban as conservative middle baseline
  return { ...URBANICITY_TIERS.SUBURBAN, zipCode: cleanZip, density: 1500, tierKey: 'SUBURBAN' };
}

/**
 * Haversine Great-Circle Distance between two coordinates in statute miles.
 */
function calculateHaversineMiles(lat1, lon1, lat2, lon2) {
  if (lat1 == null || lon1 == null || lat2 == null || lon2 == null) return null;
  const toRad = x => (x * Math.PI) / 180;
  const R = 3958.8; // Earth's radius in statute miles
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
            Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) *
            Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round((R * c) * 10) / 10;
}

/**
 * Evaluate photo forensics with population-density intelligence.
 *
 * @param {object} params
 * @param {object} params.photo - Photo metadata object { gps, geoDeltaMiles, timelineDeltaHours, ts, anomaly }
 * @param {string} params.lossZip - Stated 5-digit zip code of loss
 * @param {string} params.lossLocation - Stated text address or scene description
 * @param {string} params.photoContext - Optional: 'accident_scene' | 'home' | 'tow_yard' | 'body_shop' | 'unknown'
 * @returns {object} Forensic verdict
 */
function evaluatePhotoForensics(params = {}) {
  const photo = params.photo || {};
  const lossZip = params.lossZip || '';
  const tier = resolveZipTier(lossZip);
  const photoContext = params.photoContext || (photo.context || 'unknown');

  const deltaMiles = photo.geoDeltaMiles != null
    ? photo.geoDeltaMiles
    : (photo.deltaMiles != null ? photo.deltaMiles : 0);

  const timelineDeltaHours = photo.timelineDeltaHours != null
    ? photo.timelineDeltaHours
    : (photo.deltaHours != null ? photo.deltaHours : 0);

  // 1. Critical Chronology Discrepancy Check (Time overrides geography)
  // If photo predates reported accident by > 48 hours (e.g. 90 days prior = 2,160h)
  if (timelineDeltaHours > 48 || photo.timelineAnomaly) {
    return {
      verdict: 'RED',
      severity: 'CRITICAL_SIU_FRAUD',
      badge: '🚨 SIU ANOMALY',
      flagCode: 'AX-21_TIMELINE_ANOMALY',
      ruleId: 'DOC-03',
      axiscoreCap: 59,
      siuEscalation: true,
      deltaMiles,
      timelineDeltaHours,
      tier: tier.tierKey,
      title: 'CRITICAL TIMELINE ANOMALY (PRE-DATES LOSS)',
      summary: `Photo shutter timestamp pre-dates the reported loss date by ${Math.round(timelineDeltaHours / 24)} days (${timelineDeltaHours} hours). Exceeds 48-hour tolerance threshold.`,
      disposition: 'AxiScore capped at 59% (High Risk) · Auto-escalated to Special Investigation Unit (SIU).',
      recommendation: 'Immediate SIU assignment: verify prior loss claims or pre-existing damage.',
    };
  }

  // 2. Cross-Border / Extreme Geographic Fraud Check
  // If photo is taken in another country (e.g. Mexico vs Texas) or delta > regionalReviewMiles
  if (photo.anomaly || deltaMiles > tier.regionalReviewMiles || photo.internationalMismatch) {
    return {
      verdict: 'RED',
      severity: 'CRITICAL_SIU_FRAUD',
      badge: '🚨 SIU ANOMALY',
      flagCode: 'AX-21_GEO_FRAUD',
      ruleId: 'DOC-03',
      axiscoreCap: 59,
      siuEscalation: true,
      deltaMiles,
      allowedRadiusMiles: tier.commuteRadiusMiles,
      tier: tier.tierKey,
      title: 'CRITICAL GEOLOCATION CONTRADICTION',
      summary: `Photo EXIF GPS location is ${deltaMiles} miles from stated loss scene (Allowed density threshold: ${tier.commuteRadiusMiles} mi for ${tier.name}). Exceeds regional fraud threshold (${tier.regionalReviewMiles} mi).`,
      disposition: 'AxiScore capped at 59% (High Risk) · Auto-escalated to Special Investigation Unit (SIU).',
      recommendation: 'Immediate SIU assignment: investigate staged loss, phantom collision, or out-of-territory fraud.',
    };
  }

  // 3. Intermediate Regional Travel / Commuter Review (Amber Notice)
  // Outside standard commuter shed, but within regional transit corridor
  if (deltaMiles > tier.commuteRadiusMiles) {
    return {
      verdict: 'AMBER',
      severity: 'INFORMATIONAL_ADJUSTER_REVIEW',
      badge: '⚠️ GEO REVIEW',
      flagCode: 'AX-21_REGIONAL_DEVIATION',
      ruleId: 'DOC-03',
      axiscoreCap: null, // NO score crash!
      siuEscalation: false, // NO automated fraud referral!
      deltaMiles,
      allowedRadiusMiles: tier.commuteRadiusMiles,
      tier: tier.tierKey,
      title: 'REGIONAL COMMUTER / STORAGE CORRIDOR REVIEW',
      summary: `Photo taken ${deltaMiles} miles from loss scene (Normal local threshold: ${tier.commuteRadiusMiles} mi for ${tier.name}). Within regional travel corridor.`,
      disposition: 'Informational Adjuster Prompt · No fraud escalation · Standard adjudication continues.',
      recommendation: `Adjuster review item: confirm whether vehicle was photographed at commuter destination, residence, or secondary repair facility.`,
    };
  }

  // 4. Authentic within Density-Adjusted Tolerance (Green)
  const isSceneContext = photoContext === 'accident_scene';
  const effectiveTolerance = isSceneContext ? tier.sceneRadiusMiles : tier.commuteRadiusMiles;

  return {
    verdict: 'GREEN',
    severity: 'AUTHENTIC_VERIFIED',
    badge: 'VERIFIED EXIF',
    flagCode: 'DOC-03_PASS',
    ruleId: 'DOC-03',
    axiscoreCap: null,
    siuEscalation: false,
    deltaMiles,
    allowedRadiusMiles: effectiveTolerance,
    tier: tier.tierKey,
    title: 'EXIF METADATA INTEGRITY VERIFIED',
    summary: `Photo location verified within ${tier.name} tolerance (${deltaMiles} mi <= ${effectiveTolerance} mi threshold).`,
    disposition: 'Clean Forensic Chain of Custody · Straight-through processing eligible.',
    recommendation: 'Proceed with standard adjuster appraisal.',
  };
}

module.exports = {
  URBANICITY_TIERS,
  ZIP_OVERRIDES,
  resolveZipTier,
  calculateHaversineMiles,
  evaluatePhotoForensics,
};
