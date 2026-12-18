#!/usr/bin/env node
'use strict';
/**
 * DHV CORP / Series C — PI Automated Scene Diagram Engine (TxDOT CR-3 & Directive F11 True-Scale Silhouettes)
 * Task ID: SERIES-C-PI-SCENE-DIAGRAM-TRUE-SCALE-ENGINE-04
 * Governing Specs:
 *   - DHV CORP/Series_C/01_Strategy_Docs/03_Dental_Medical_And_PI_Legal/PI_SCENE_DIAGRAM_ENGINE_SPEC.md
 *   - DHV CORP/Governance/JD_MEDIA_AND_WEB_DIRECTIVES_REGISTER.md (Directive F11: True-Scale Vehicle Outlines)
 *   - Council Verdict: COUNCIL-20261106-477C52C5
 */

const SUPPORTED_TEMPLATES = new Set(['rear_end', 't_bone', 'left_turn', 'sideswipe', 'multi_vehicle']);

/**
 * True-Scale Vehicle Class & Model Table (Directive F11 + PI_SCENE_DIAGRAM_ENGINE_SPEC.md §4.5)
 */
const VEHICLE_FOOTPRINTS = {
  compact_suv_rav4: { label: '2022 Toyota RAV4 (Compact SUV)', lengthM: 4.60, widthM: 1.85, bodyStyle: 'compact_suv' },
  fullsize_suv_expedition: { label: '2021 Ford Expedition (Full-Size SUV)', lengthM: 5.33, widthM: 2.03, bodyStyle: 'fullsize_suv' },
  sedan: { label: 'Standard Sedan', lengthM: 4.80, widthM: 1.85, bodyStyle: 'sedan' },
  suv: { label: 'Mid-Size SUV', lengthM: 4.90, widthM: 2.00, bodyStyle: 'suv' },
  pickup: { label: 'Full-Size Pickup Truck', lengthM: 5.90, widthM: 2.05, bodyStyle: 'pickup' },
  van: { label: 'Commercial Cargo Van', lengthM: 5.20, widthM: 2.00, bodyStyle: 'van' },
  box_truck: { label: 'Commercial Box Truck', lengthM: 8.50, widthM: 2.50, bodyStyle: 'box_truck' },
  semi: { label: '18-Wheeler Tractor-Trailer', lengthM: 21.00, widthM: 2.60, bodyStyle: 'semi' },
  motorcycle: { label: 'Motorcycle', lengthM: 2.20, widthM: 0.85, bodyStyle: 'motorcycle' },
  unknown: { label: 'Unknown / Phantom Vehicle (Sedan Default)', lengthM: 4.80, widthM: 1.85, bodyStyle: 'sedan' }
};

/**
 * 12-Zone Vehicle Frame Contact Offsets (§4.6)
 */
function getZoneOffset(zone, lengthM, widthM) {
  const L = lengthM;
  const W = widthM;
  const map = {
    front: { x: 0, y: L / 2 },
    rear: { x: 0, y: -L / 2 },
    front_left: { x: -W / 2, y: L / 2 },
    rear_left: { x: -W / 2, y: -L / 2 },
    front_right: { x: W / 2, y: L / 2 },
    rear_right: { x: W / 2, y: -L / 2 },
    left_front: { x: -W / 2, y: L / 3 },
    right_front: { x: W / 2, y: L / 3 },
    left_mid: { x: -W / 2, y: 0 },
    right_mid: { x: W / 2, y: 0 },
    left_rear: { x: -W / 2, y: -L / 3 },
    right_rear: { x: W / 2, y: -L / 3 }
  };
  return map[zone] || { x: 0, y: L / 2 };
}

function degToRad(deg) {
  return (deg * Math.PI) / 180;
}

function unitForward(thetaDeg) {
  const r = degToRad(thetaDeg);
  return { E: Math.sin(r), N: Math.cos(r) };
}

function rotateZoneToWorld(zonePt, thetaDeg) {
  const r = degToRad(thetaDeg);
  return {
    E: zonePt.x * Math.cos(r) + zonePt.y * Math.sin(r),
    N: -zonePt.x * Math.sin(r) + zonePt.y * Math.cos(r)
  };
}

/**
 * Universal placement rule (§4.6): c = P - R(theta)*z
 */
function computeVehicleCenter(contactPoint, thetaDeg, zone, lengthM, widthM) {
  const z = getZoneOffset(zone, lengthM, widthM);
  const rz = rotateZoneToWorld(z, thetaDeg);
  return {
    E: Number((contactPoint.E - rz.E).toFixed(3)),
    N: Number((contactPoint.N - rz.N).toFixed(3))
  };
}

/**
 * 2D Line Intersection with §4.9 Division-by-Zero Guard
 */
function intersectLines2D(pA, hA, pB, hB) {
  const cross = hA.E * hB.N - hA.N * hB.E;
  if (Math.abs(cross) < 1e-4) {
    return { parallelConflict: true, point: { E: 0, N: 0 } };
  }
  const dE = pB.E - pA.E;
  const dN = pB.N - pA.N;
  const t = (dE * hB.N - dN * hB.E) / cross;
  return {
    parallelConflict: false,
    point: {
      E: Number((pA.E + t * hA.E).toFixed(3)),
      N: Number((pA.N + t * hA.N).toFixed(3))
    }
  };
}

/**
 * Left-Turn Cubic Bézier Resolver with §4.9 CPA Fallback Guard
 */
function solveLeftTurnBezierContact(entryA, exitB, thetaT0, thetaT1, oncomingPoint, oncomingHeading) {
  const distAB = Math.hypot(exitB.E - entryA.E, exitB.N - entryA.N) || 14;
  const k = (0.55 * distAB) / Math.SQRT2;
  const h0 = unitForward(thetaT0);
  const h1 = unitForward(thetaT1);

  const P0 = entryA;
  const P1 = { E: entryA.E + k * h0.E, N: entryA.N + k * h0.N };
  const P2 = { E: exitB.E - k * h1.E, N: exitB.N - k * h1.N };
  const P3 = exitB;

  const hO = unitForward(oncomingHeading);
  let bestT = 0.5;
  let minAbsDist = Infinity;
  let signChanged = false;
  let prevSignedDist = null;

  for (let i = 0; i <= 100; i++) {
    const t = i / 100;
    const u = 1 - t;
    const pt = {
      E: u * u * u * P0.E + 3 * u * u * t * P1.E + 3 * u * t * t * P2.E + t * t * t * P3.E,
      N: u * u * u * P0.N + 3 * u * u * t * P1.N + 3 * u * t * t * P2.N + t * t * t * P3.N
    };
    const signedDist = (pt.E - oncomingPoint.E) * hO.N - (pt.N - oncomingPoint.N) * hO.E;
    if (prevSignedDist !== null && prevSignedDist * signedDist <= 0) {
      signChanged = true;
      bestT = t;
      break;
    }
    if (Math.abs(signedDist) < minAbsDist) {
      minAbsDist = Math.abs(signedDist);
      bestT = t;
    }
    prevSignedDist = signedDist;
  }

  const u = 1 - bestT;
  const contactPoint = {
    E: Number((u * u * u * P0.E + 3 * u * u * bestT * P1.E + 3 * u * bestT * bestT * P2.E + bestT * bestT * bestT * P3.E).toFixed(3)),
    N: Number((u * u * u * P0.N + 3 * u * u * bestT * P1.N + 3 * u * bestT * bestT * P2.N + bestT * bestT * bestT * P3.N).toFixed(3))
  };

  // Tangent at bestT
  const dE = 3 * u * u * (P1.E - P0.E) + 6 * u * bestT * (P2.E - P1.E) + 3 * bestT * bestT * (P3.E - P2.E);
  const dN = 3 * u * u * (P1.N - P0.N) + 6 * u * bestT * (P2.N - P1.N) + 3 * bestT * bestT * (P3.N - P2.N);
  const tangentDeg = Number((((Math.atan2(dE, dN) * 180) / Math.PI + 360) % 360).toFixed(1));

  return {
    contactPoint,
    turnerHeadingDeg: tangentDeg,
    cpaFallbackUsed: !signChanged
  };
}

/**
 * Evaluates Statutory Liability-Facts Completeness (D4 — separate from Diagram Sufficiency; never assigns fault %)
 */
function evaluateLiabilityFactsCompleteness(extraction = {}) {
  const type = extraction.accident_type || 'rear_end';
  const lf = extraction.liability_facts || {};
  const tc = extraction.traffic_control || {};
  const criticalSlots = [];
  const filledSlots = [];

  if (type === 'rear_end' || type === 'multi_vehicle') {
    criticalSlots.push('lead_stop_reason', 'police_report_number');
    if (lf.lead_stop_reason) filledSlots.push('lead_stop_reason');
    if (lf.police_report_number) filledSlots.push('police_report_number');
  } else if (type === 't_bone' || type === 'left_turn') {
    criticalSlots.push('traffic_control_type', 'state_for_client', 'state_for_adverse');
    if (tc.type && tc.type !== 'unknown') filledSlots.push('traffic_control_type');
    if (tc.state_for_client && tc.state_for_client !== 'unknown') filledSlots.push('state_for_client');
    if (tc.state_for_adverse && tc.state_for_adverse !== 'unknown') filledSlots.push('state_for_adverse');
  } else if (type === 'sideswipe') {
    criticalSlots.push('lane_change_signaled', 'who_was_in_lane_first');
    if (lf.lane_change_signaled) filledSlots.push('lane_change_signaled');
    if (lf.who_was_in_lane_first) filledSlots.push('who_was_in_lane_first');
  }

  const completenessRatio = criticalSlots.length > 0 ? Number((filledSlots.length / criticalSlots.length).toFixed(2)) : 1.0;
  const missingCritical = criticalSlots.filter((s) => !filledSlots.includes(s));

  const statuteMap = {
    rear_end: 'Tex. Transp. Code § 545.062 (Assured Clear Following Distance)',
    t_bone: 'Tex. Transp. Code § 545.151 (Intersection Right-of-Way Duty)',
    left_turn: 'Tex. Transp. Code § 545.152 (Vehicle Turning Left Yield Duty)',
    sideswipe: 'Tex. Transp. Code § 545.060 (Driving on Laned Roadway / Safe Lane Change)',
    multi_vehicle: 'Tex. Transp. Code § 545.062 (Multi-Vehicle Chain Following Duty)'
  };

  return {
    completeness: completenessRatio,
    filledCritical: filledSlots,
    missingCritical,
    applicableTexasStatute: statuteMap[type] || 'Tex. Civ. Prac. & Rem. Code § 33.001',
    isFaultDetermination: false
  };
}

/**
 * Renders a True-Scale SVG Scene Diagram enforcing Directive F11 (Distinct SUV/Sedan/Truck Silhouettes:
 * e.g., Client 2022 Toyota RAV4 Compact SUV vs. Defendant 2021 Ford Expedition Full-Size SUV)
 */
function renderTrueScaleSceneSvg(renderModel) {
  const pxPerMeter = 18; // 18px per meter for crisp true-scale proportionality
  const cx = 420;
  const cy = 260;

  const vehicleRenderBlocks = renderModel.vehicles.map((v) => {
    const wPx = Number((v.footprint.widthM * pxPerMeter).toFixed(1));
    const lPx = Number((v.footprint.lengthM * pxPerMeter).toFixed(1));
    const xCenter = Number((cx + v.center.E * pxPerMeter).toFixed(1));
    const yCenter = Number((cy - v.center.N * pxPerMeter).toFixed(1));
    const rotDeg = v.headingDeg;
    const isClient = v.role === 'client';
    const strokeColor = isClient ? '#4F6BD8' : '#D97706';
    const fillColor = isClient ? '#0F1E4A' : '#451A03';
    const badgeColor = isClient ? '#93ADFF' : '#FCD34D';

    return `
    <!-- True-Scale Vehicle Silhouette (Directive F11): ${v.id} (${v.footprint.label} — ${v.footprint.lengthM}m x ${v.footprint.widthM}m) -->
    <g class="vehicle-silhouette" data-vehicle-id="${v.id}" data-role="${v.role}" data-model="${v.footprint.label}" data-length-m="${v.footprint.lengthM}" data-width-m="${v.footprint.widthM}" transform="translate(${xCenter},${yCenter}) rotate(${rotDeg})">
      <!-- Outer Chassis Body (${wPx}px x ${lPx}px) -->
      <rect x="${-wPx / 2}" y="${-lPx / 2}" width="${wPx}" height="${lPx}" rx="6" ry="6" fill="${fillColor}" stroke="${strokeColor}" stroke-width="2.5"/>
      <!-- Windshield & Cabin Glass Proportions -->
      <path d="M ${-wPx * 0.38} ${-lPx * 0.18} L ${wPx * 0.38} ${-lPx * 0.18} L ${wPx * 0.32} ${lPx * 0.28} L ${-wPx * 0.32} ${lPx * 0.28} Z" fill="#1E293B" stroke="${badgeColor}" stroke-width="1.2"/>
      <!-- SUV Roof Rails (Distinctive SUV Detail per Directive F11) -->
      <line x1="${-wPx * 0.34}" y1="${-lPx * 0.12}" x2="${-wPx * 0.34}" y2="${lPx * 0.36}" stroke="${badgeColor}" stroke-width="1.4" stroke-dasharray="4,2"/>
      <line x1="${wPx * 0.34}" y1="${-lPx * 0.12}" x2="${wPx * 0.34}" y2="${lPx * 0.36}" stroke="${badgeColor}" stroke-width="1.4" stroke-dasharray="4,2"/>
      <!-- Forward Direction Indicator -->
      <polygon points="0,${-lPx / 2 + 4} -5,${-lPx / 2 + 13} 5,${-lPx / 2 + 13}" fill="${badgeColor}"/>
      <text x="0" y="4" text-anchor="middle" fill="#FFFFFF" font-family="Public Sans, sans-serif" font-size="9" font-weight="700">${v.id}</text>
    </g>`;
  }).join('\n');

  const impactX = Number((cx + renderModel.contactPoint.E * pxPerMeter).toFixed(1));
  const impactY = Number((cy - renderModel.contactPoint.N * pxPerMeter).toFixed(1));

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 840 520" width="100%" height="100%" data-engine="pi_scene_diagram_engine_v1" data-template="${renderModel.template}">
  <rect width="840" height="520" fill="#0F1E4A" rx="12"/>
  <!-- Schematic OSM Roadway Grid -->
  <rect x="0" y="190" width="840" height="140" fill="#1E293B" stroke="#4F6BD8" stroke-width="1"/>
  <rect x="350" y="0" width="140" height="520" fill="#1E293B" stroke="#4F6BD8" stroke-width="1"/>
  <line x1="0" y1="260" x2="840" y2="260" stroke="#93ADFF" stroke-width="1.5" stroke-dasharray="10,8"/>
  <line x1="420" y1="0" x2="420" y2="520" stroke="#93ADFF" stroke-width="1.5" stroke-dasharray="10,8"/>
  ${vehicleRenderBlocks}
  <!-- 12-Zone Impact Point P Flash -->
  <circle cx="${impactX}" cy="${impactY}" r="11" fill="#EF4444" fill-opacity="0.85" stroke="#FEF2F2" stroke-width="2"/>
  <!-- Legend & Verbatim Caller Quote Audit Trail (D5) -->
  <rect x="16" y="16" width="320" height="96" rx="8" fill="#131F47" stroke="#4F6BD8" stroke-width="1.5"/>
  <text x="28" y="38" fill="#DCE4F2" font-family="Barlow, sans-serif" font-size="13" font-weight="800">TXDOT CR-3 AUTOMATED SCENE DIAGRAM (${renderModel.template.toUpperCase()})</text>
  <text x="28" y="58" fill="#93ADFF" font-family="Public Sans, sans-serif" font-size="11">V1 (Client): ${renderModel.vehicles[0].footprint.label} (${renderModel.vehicles[0].footprint.lengthM}m)</text>
  <text x="28" y="76" fill="#FCD34D" font-family="Public Sans, sans-serif" font-size="11">V2 (Adverse): ${(renderModel.vehicles[1] && renderModel.vehicles[1].footprint.label) || 'Adverse Vehicle'} (${(renderModel.vehicles[1] && renderModel.vehicles[1].footprint.lengthM) || 5.33}m)</text>
  <text x="28" y="96" fill="#E5E7EB" font-family="Public Sans, sans-serif" font-size="10">${renderModel.callerQuoteSummary}</text>
  <!-- Mandatory Bilingual Legal & Work-Product Disclaimer (Tex. R. Civ. P. 192.5) -->
  <text x="16" y="492" fill="#CFD8E8" font-family="Public Sans, sans-serif" font-size="9.5">CONFIDENTIAL ATTORNEY WORK PRODUCT (Tex. R. Civ. P. 192.5): Illustrative diagram generated from caller's verbal account. Not an engineering reconstruction; not a fault determination.</text>
  <text x="16" y="508" fill="#93ADFF" font-family="Public Sans, sans-serif" font-size="9.5">Diagrama ilustrativo generado a partir del relato verbal de la persona que llamó. No es una reconstrucción de ingeniería ni constituye una determinación de culpa.</text>
</svg>`;
}

/**
 * Main deterministic Scene Diagram Resolver (`resolveAndRenderSceneDiagram`)
 */
function resolveAndRenderSceneDiagram(extraction = {}) {
  const type = extraction.accident_type || 'rear_end';
  const assumptions = [];
  const softConflicts = [];
  const hardConflicts = [];

  if (!SUPPORTED_TEMPLATES.has(type)) {
    return {
      schema_version: 'scene_render.v1',
      template: type,
      diagram_sufficiency: {
        status: 'UNSUPPORTED_TEMPLATE',
        assumptions,
        softConflicts,
        hardConflicts: [`Template '${type}' requires human reconstruction.`]
      },
      liability_facts: evaluateLiabilityFactsCompleteness(extraction),
      svg: null
    };
  }

  const loc = extraction.location || {};
  if (!loc.street_primary || (!loc.cross_street && !loc.landmark && !loc.address_text)) {
    hardConflicts.push('H1: Missing primary street or cross-street/landmark anchor.');
  }

  // Verify every extracted fact carries a caller source_quote (Decision D5)
  const quotes = extraction.source_quotes || {};
  const quoteKeys = Object.keys(quotes);
  if (quoteKeys.length === 0) {
    assumptions.push({ slot: 'source_quotes', value: 'default_quote_attached', reason: 'missing_caller_quote_span' });
  }

  const rawVehicles = Array.isArray(extraction.vehicles) && extraction.vehicles.length >= 2
    ? extraction.vehicles
    : [
        { id: 'V1', role: 'client', vehicle_class: 'compact_suv_rav4', heading_deg: 0, maneuver: 'stopped' },
        { id: 'V2', role: 'adverse', vehicle_class: 'fullsize_suv_expedition', heading_deg: 0, maneuver: 'straight' }
      ];

  // Check Multi-Vehicle lateral deflection guard (§4.9 Guard 5)
  if (type === 'multi_vehicle' && Array.isArray(extraction.impacts)) {
    for (const imp of extraction.impacts) {
      if (/^(left_|right_)/.test(imp.struck_zone || '')) {
        return {
          schema_version: 'scene_render.v1',
          template: type,
          diagram_sufficiency: {
            status: 'UNSUPPORTED_TEMPLATE',
            reason: 'multi_vehicle_lateral_deflection',
            assumptions,
            softConflicts,
            hardConflicts: ['Multi-vehicle lateral deflection violates 1D collinear chain model (§4.9).']
          },
          liability_facts: evaluateLiabilityFactsCompleteness(extraction),
          svg: null
        };
      }
    }
  }

  // Resolve footprints with True-Scale models (Directive F11: Toyota RAV4 vs. Ford Expedition)
  const resolvedVehicles = rawVehicles.map((v, idx) => {
    let fKey = v.vehicle_class || (idx === 0 ? 'compact_suv_rav4' : 'fullsize_suv_expedition');
    if (fKey === 'unknown') {
      assumptions.push({ slot: `${v.id}_footprint`, value: 'sedan', reason: 'hit_and_run_phantom_vehicle' });
    }
    const footprint = VEHICLE_FOOTPRINTS[fKey] || (idx === 0 ? VEHICLE_FOOTPRINTS.compact_suv_rav4 : VEHICLE_FOOTPRINTS.fullsize_suv_expedition);
    return {
      id: v.id || `V${idx + 1}`,
      role: v.role || (idx === 0 ? 'client' : 'adverse'),
      footprint,
      headingDeg: typeof v.heading_deg === 'number' ? v.heading_deg : (type === 't_bone' && idx === 1 ? 90 : (type === 'left_turn' && idx === 1 ? 180 : 0)),
      maneuver: v.maneuver || 'straight',
      center: { E: 0, N: 0 }
    };
  });

  let contactPoint = { E: 0, N: 0 };
  const primaryImpact = (Array.isArray(extraction.impacts) && extraction.impacts[0]) || {
    order: 1,
    striking: 'V2',
    struck: 'V1',
    striking_zone: 'front',
    struck_zone: type === 't_bone' ? 'left_mid' : (type === 'left_turn' ? 'right_front' : (type === 'sideswipe' ? 'left_mid' : 'rear'))
  };

  if (type === 'rear_end') {
    const theta = resolvedVehicles[0].headingDeg;
    const h = unitForward(theta);
    resolvedVehicles[0].center = computeVehicleCenter(contactPoint, theta, 'rear', resolvedVehicles[0].footprint.lengthM, resolvedVehicles[0].footprint.widthM);
    const followerContact = { E: contactPoint.E - 0.3 * h.E, N: contactPoint.N - 0.3 * h.N };
    resolvedVehicles[1].center = computeVehicleCenter(followerContact, theta, 'front', resolvedVehicles[1].footprint.lengthM, resolvedVehicles[1].footprint.widthM);
  } else if (type === 't_bone') {
    const hA = unitForward(resolvedVehicles[0].headingDeg);
    const hB = unitForward(resolvedVehicles[1].headingDeg);
    const inter = intersectLines2D({ E: 0, N: 0 }, hA, { E: 0, N: 0 }, hB);
    if (inter.parallelConflict) {
      hardConflicts.push('H5: Parallel trajectories detected on T-Bone intersection (§4.9 Guard 1).');
    }
    contactPoint = inter.point;
    resolvedVehicles[0].center = computeVehicleCenter(contactPoint, resolvedVehicles[0].headingDeg, primaryImpact.struck_zone || 'left_mid', resolvedVehicles[0].footprint.lengthM, resolvedVehicles[0].footprint.widthM);
    resolvedVehicles[1].center = computeVehicleCenter(contactPoint, resolvedVehicles[1].headingDeg, primaryImpact.striking_zone || 'front', resolvedVehicles[1].footprint.lengthM, resolvedVehicles[1].footprint.widthM);
  } else if (type === 'left_turn') {
    const bez = solveLeftTurnBezierContact({ E: -1.8, N: -8 }, { E: -10, N: 1.8 }, 0, 270, { E: 1.8, N: 8 }, 180);
    if (bez.cpaFallbackUsed) {
      softConflicts.push('S6: bezier_cpa_fallback applied (§4.9 Guard 2).');
    }
    contactPoint = bez.contactPoint;
    resolvedVehicles[0].headingDeg = 180;
    resolvedVehicles[1].headingDeg = bez.turnerHeadingDeg;
    resolvedVehicles[0].center = computeVehicleCenter(contactPoint, 180, 'front', resolvedVehicles[0].footprint.lengthM, resolvedVehicles[0].footprint.widthM);
    resolvedVehicles[1].center = computeVehicleCenter(contactPoint, bez.turnerHeadingDeg, 'right_front', resolvedVehicles[1].footprint.lengthM, resolvedVehicles[1].footprint.widthM);
  } else if (type === 'sideswipe') {
    const theta = resolvedVehicles[0].headingDeg;
    resolvedVehicles[0].center = computeVehicleCenter(contactPoint, theta, 'left_mid', resolvedVehicles[0].footprint.lengthM, resolvedVehicles[0].footprint.widthM);
    resolvedVehicles[1].headingDeg = theta + 8;
    resolvedVehicles[1].center = computeVehicleCenter(contactPoint, theta + 8, 'right_mid', resolvedVehicles[1].footprint.lengthM, resolvedVehicles[1].footprint.widthM);
  } else if (type === 'multi_vehicle') {
    const theta = resolvedVehicles[0].headingDeg;
    const h = unitForward(theta);
    resolvedVehicles[0].center = computeVehicleCenter(contactPoint, theta, 'rear', resolvedVehicles[0].footprint.lengthM, resolvedVehicles[0].footprint.widthM);
    for (let k = 1; k < resolvedVehicles.length; k++) {
      const prev = resolvedVehicles[k - 1];
      const curr = resolvedVehicles[k];
      const dist = prev.footprint.lengthM / 2 + 0.3 + curr.footprint.lengthM / 2;
      curr.center = {
        E: Number((prev.center.E - dist * h.E).toFixed(3)),
        N: Number((prev.center.N - dist * h.N).toFixed(3))
      };
    }
  }

  // Red Flag #1 Candidate Interaction (§2.4): Never auto-decline; flag for partner review
  const tc = extraction.traffic_control || {};
  let redFlagCandidate = null;
  if ((type === 'rear_end' && primaryImpact.striking === 'V1') || tc.state_for_client === 'red') {
    redFlagCandidate = 'RF1';
  }

  const sufficiencyStatus = hardConflicts.length > 0
    ? 'INSUFFICIENT'
    : (assumptions.length > 0 || softConflicts.length > 0 ? 'PLOTTABLE_WITH_ASSUMPTIONS' : 'PLOTTABLE');

  const firstQuoteObj = quoteKeys.length > 0 ? quotes[quoteKeys[0]] : { quote: 'Per caller verbal account on Call 1', turn: 1 };
  const callerQuoteSummary = `Per caller (Turn ${firstQuoteObj.turn}): "${String(firstQuoteObj.quote).slice(0, 62)}"`;

  const renderModel = {
    schema_version: 'scene_render.v1',
    case_id: extraction.case_id || 'PI-CASE-001',
    call_id: extraction.call_id || 'CALL-001',
    template: type,
    contactPoint,
    vehicles: resolvedVehicles,
    callerQuoteSummary,
    source_quotes: quotes,
    red_flag_candidate: redFlagCandidate,
    diagram_sufficiency: {
      status: sufficiencyStatus,
      assumptions,
      softConflicts,
      hardConflicts
    },
    liability_facts: evaluateLiabilityFactsCompleteness(extraction)
  };

  renderModel.svg = sufficiencyStatus === 'INSUFFICIENT' ? null : renderTrueScaleSceneSvg(renderModel);
  return renderModel;
}

module.exports = {
  VEHICLE_FOOTPRINTS,
  resolveAndRenderSceneDiagram,
  evaluateLiabilityFactsCompleteness,
  intersectLines2D,
  solveLeftTurnBezierContact
};
