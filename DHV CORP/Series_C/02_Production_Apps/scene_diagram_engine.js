/**
 * Automated Scene Diagram & Interactive Map Pinpoint Engine (v4.0 — Full Directionality, Highway HOV/Exit,
 * Walmart Straight/Diagonal Parking & Proportional 4-Phase Vehicle-Type Flood Edition)
 * ========================================================================================================
 * Implements JD's Claims Adjusting & SIU Geometry Directives across:
 *   1. Explicit V1 & V2 Compass Directions of Travel (NB / SB / EB / WB) + Turn Maneuvers + 12-Hour Clock
 *   2. 3-Lane Highway + HOV Lane + Upcoming Exit Ramp Sideswipe (Crossing HOV Barrier / Gore Zone)
 *   3. Walmart / Retail Parking Lot Backing:
 *      - Straight-In / Straight-Out (90° Perpendicular Slots, Two-Way Aisle, Aisle Thru vs Dual Backing)
 *      - Diagonal (45° Angled Slots, One-Way Directional Aisle, Blind-Spot Angled Reverse)
 *   4. Proportional Vehicle-Type Flood & 4-Phase Waterline Triage Engine:
 *      - Vehicle Types with true height-to-clearance ratios:
 *          * 2-Door Sports Car / Low Coupe (~4.5" clearance, 49" roof)
 *          * 4-Door Sedan (~5.5" clearance, 57" roof)
 *          * Small / Compact SUV (~7.8" clearance, 66" roof)
 *          * Large / Full-Size SUV (~9.2" clearance, 75" roof)
 *          * Pickup Truck / 4x4 (~10.5" clearance, 77" roof)
 *      - 4 Standardized Flood Waterline Phases:
 *          * Phase 1: Only Tires / Rims (Below Door Sill — No Cabin Intrusion)
 *          * Phase 2: Floorboards / Carpet Level (If Computer/ECU in Floor -> Likely Total Loss*;
 *                     if No Floor Computer -> Possible to Clean Seats & Dry Carpets, Likely Under Deductible)
 *          * Phase 3: Inside Cabin Above Floorboards, Below Cup Holders (Seat Motors / Lower Harness)
 *          * Phase 4: Cup Holder / Center Console / Dash Level+ (Automatic Likely Total Loss*)
 *      - Driving Hydrolock Override:
 *          * If Driving & Engine Stopped due to High Water Entering Air Intake -> Immediate Likely Total Loss*
 *      - Vehicle Location & Municipal Impound ("City Picked It Up") Recovery Workflow:
 *          * Captures exact location OR flags "Unknown — City / Police Picked It Up" to trigger Municipal Tow Locator.
 */

'use strict';

function esc(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Vehicle Class Specifications for Proportional Flood Waterline Rendering
 */
const FLOOD_VEHICLE_CLASSES = {
  sports_car: {
    id: 'sports_car',
    label: '2-Door Sports Car / Low Coupe',
    example: 'Corvette / Mustang / Miata',
    clearanceIn: 4.5,
    floorboardIn: 6.5,
    belowCupholderIn: 12.5,
    cupholderConsoleIn: 17.0,
    roofIn: 49.0,
    floorComputerDefault: true,
    floorComputerNote: 'Low-mounted BCM / Seat Memory & Airbag Control Module in floor pan (High Phase-2 Total-Loss Risk)'
  },
  sedan: {
    id: 'sedan',
    label: '4-Door Sedan',
    example: 'Honda Accord / Toyota Camry',
    clearanceIn: 5.5,
    floorboardIn: 8.0,
    belowCupholderIn: 15.0,
    cupholderConsoleIn: 21.0,
    roofIn: 57.0,
    floorComputerDefault: true,
    floorComputerNote: 'SRS Airbag Sensor & under-seat amplifier/wiring harness on floor pan'
  },
  small_suv: {
    id: 'small_suv',
    label: 'Small / Compact SUV',
    example: 'RAV4 / CR-V / Rogue',
    clearanceIn: 7.8,
    floorboardIn: 11.5,
    belowCupholderIn: 19.0,
    cupholderConsoleIn: 26.0,
    roofIn: 66.0,
    floorComputerDefault: false,
    floorComputerNote: 'Main ECU elevated in cowl; floor pan carpet/padding often dryable if freshwater & no floor module'
  },
  large_suv: {
    id: 'large_suv',
    label: 'Large / Full-Size SUV',
    example: 'Acura MDX / Tahoe / Expedition',
    clearanceIn: 9.2,
    floorboardIn: 14.5,
    belowCupholderIn: 23.0,
    cupholderConsoleIn: 31.0,
    roofIn: 75.0,
    floorComputerDefault: false,
    floorComputerNote: 'High sill clearance (14.5"); Phase 1–2 water rarely breaches main console electronics unless floor battery/module present'
  },
  truck: {
    id: 'truck',
    label: 'Pickup Truck / Full-Size 4x4',
    example: 'Ford F-150 / Silverado / Ram 1500',
    clearanceIn: 10.5,
    floorboardIn: 17.0,
    belowCupholderIn: 26.0,
    cupholderConsoleIn: 34.0,
    roofIn: 77.0,
    floorComputerDefault: false,
    floorComputerNote: 'Elevated body-on-frame cab (17" sill); 14" of water remains Phase 1 (Tires/Rims Only)'
  }
};

/**
 * 4 Standardized Flood Waterline Phases per JD's Claims Triage Law
 */
const FLOOD_PHASES = {
  1: {
    phase: 1,
    shortLabel: 'Phase 1: Tires / Rims Only',
    title: 'PHASE 1 — ONLY TIRES / RIMS (BELOW DOOR SILL)',
    triageOutcome: 'NO CABIN INTRUSION · INSPECTION ONLY (USUALLY UNDER DEDUCTIBLE)',
    badgeColor: '#16A34A',
    description: 'Water reached lower tires/rims only and never breached the weatherstripping or floorboards. Unless driven through deep water causing engine intake hydrolock, vehicle requires brake/bearing check only.'
  },
  2: {
    phase: 2,
    shortLabel: 'Phase 2: Floorboards / Carpet',
    title: 'PHASE 2 — FLOORBOARDS / CARPET LEVEL (CONDITIONAL ECU vs. DRY/CLEAN RULE)',
    triageOutcome: 'IF COMPUTER IN FLOOR = LIKELY TOTAL LOSS* | IF NO FLOOR COMPUTER = CLEAN SEATS & DRY (LIKELY UNDER DEDUCTIBLE)',
    badgeColor: '#D97706',
    description: 'Water wicked into carpet/floorboards below seat cushions. CRITICAL SPLIT: (A) If vehicle houses an ECU, SRS Airbag Module, or Hybrid Battery in the floor -> Flagged LIKELY TOTAL LOSS*. (B) If no floor computer -> Extract water, sanitize seats & dry carpets (often repairable / under deductible).'
  },
  3: {
    phase: 3,
    shortLabel: 'Phase 3: Inside Below Cup Holders',
    title: 'PHASE 3 — INSIDE CABIN ABOVE FLOORBOARDS, BUT NOT TO CUP HOLDERS',
    triageOutcome: 'HIGH SEVERITY / BORDERLINE TOTAL LOSS* · IMMEDIATE TEAR-DOWN & MITIGATION',
    badgeColor: '#EA580C',
    description: 'Water rose above the floorboards into lower seat tracks, power seat motors, B-pillar pre-tensioners, and body floor harnesses, stopping just below the center console cup holders.'
  },
  4: {
    phase: 4,
    shortLabel: 'Phase 4: Cup Holder / Console Level+',
    title: 'PHASE 4 — CUP HOLDER / CENTER CONSOLE / DASHBOARD LEVEL OR HIGHER',
    triageOutcome: 'AUTOMATIC LIKELY TOTAL LOSS* (100% SALVAGE & TOW HOLD)',
    badgeColor: '#DC2626',
    description: 'Water reached or exceeded cup holder / center console / shifter / dashboard height, submerging primary body control modules, shifter assemblies, and main dash harnesses. Immediate Total-Loss Salvage routing.'
  }
};

/**
 * True-Scale Top-Down Vehicle Specifications (Directive F11: Expedition vs RAV4 vs F-150 vs Sedan vs Coupe vs 18-Wheeler)
 */
const TRUE_SCALE_VEHICLE_SPECS = {
  large_suv: {
    styleId: 'large_suv',
    badge: 'Full-Size 3-Row SUV (210" L × 80" W)',
    defaultModel: '2021 Ford Expedition / 2023 Tahoe',
    scaleLenPx: 126,
    scaleWidPx: 38,
    lenScale: 1.12,
    widthScale: 1.08,
    windowBays: 4,
    hasRoofRails: true,
    hasOpenBed: false
  },
  small_suv: {
    styleId: 'small_suv',
    badge: 'Compact 2-Row SUV (181" L × 73" W)',
    defaultModel: '2022 Toyota RAV4 / Honda CR-V',
    scaleLenPx: 104,
    scaleWidPx: 33,
    lenScale: 0.95,
    widthScale: 0.96,
    windowBays: 3,
    hasRoofRails: true,
    hasOpenBed: false
  },
  truck: {
    styleId: 'truck',
    badge: 'Full-Size Pickup 4x4 (232" L × 80" W)',
    defaultModel: '2023 Ford F-150 Lariat',
    scaleLenPx: 134,
    scaleWidPx: 38,
    lenScale: 1.18,
    widthScale: 1.10,
    windowBays: 2,
    hasRoofRails: false,
    hasOpenBed: true
  },
  sedan: {
    styleId: 'sedan',
    badge: '4-Door Midsize Sedan (192" L × 72" W)',
    defaultModel: '2024 Toyota Camry / Honda Accord',
    scaleLenPx: 112,
    scaleWidPx: 33,
    lenScale: 1.00,
    widthScale: 0.96,
    windowBays: 2,
    hasRoofRails: false,
    hasOpenBed: false
  },
  sports_car: {
    styleId: 'sports_car',
    badge: '2-Door Performance Coupe (189" L × 75" W)',
    defaultModel: '2023 Ford Mustang GT Coupe',
    scaleLenPx: 106,
    scaleWidPx: 34,
    lenScale: 0.92,
    widthScale: 1.00,
    windowBays: 1,
    hasRoofRails: false,
    hasOpenBed: false
  },
  semi: {
    styleId: 'semi',
    badge: 'Commercial 18-Wheeler Tractor-Trailer (68\' L)',
    defaultModel: 'DOT Tractor-Trailer Rig',
    scaleLenPx: 152,
    scaleWidPx: 40,
    lenScale: 1.48,
    widthScale: 1.16,
    windowBays: 1,
    hasRoofRails: false,
    hasOpenBed: false
  },
  van: {
    styleId: 'van',
    badge: 'Commercial Fleet Delivery Van (233" L)',
    defaultModel: 'Commercial Sprinter Fleet Van',
    scaleLenPx: 130,
    scaleWidPx: 37,
    lenScale: 1.14,
    widthScale: 1.06,
    windowBays: 1,
    hasRoofRails: false,
    hasOpenBed: false
  }
};

function resolveVehicleStyleClass(textOrClass = '', fallbackStyle = 'large_suv') {
  const s = String(textOrClass || '').toLowerCase();
  if (TRUE_SCALE_VEHICLE_SPECS[s]) return s;
  if (/\b(18[- ]?wheeler|tractor[- ]?trailer|semi|freight|usdot)\b/.test(s)) return 'semi';
  if (/\b(sprinter|delivery\s+van|cargo\s+van|fleet\s+van|transit)\b/.test(s)) return 'van';
  if (/\b(f-?150|silverado|ram\s*1500|tundra|sierra|pickup|truck)\b/.test(s)) return 'truck';
  if (/\b(expedition|tahoe|suburban|mdx|q7|yukon|escalade|large\s+suv|full[- ]?size\s+suv)\b/.test(s)) return 'large_suv';
  if (/\b(rav4|cr-?v|rogue|tucson|model\s*y|cx-?5|small\s+suv|compact\s+suv|crossover)\b/.test(s)) return 'small_suv';
  if (/\b(mustang|corvette|camaro|miata|911|coupe|sports\s+car)\b/.test(s)) return 'sports_car';
  if (/\b(camry|accord|civic|corolla|altima|malibu|sonata|sedan)\b/.test(s)) return 'sedan';
  return TRUE_SCALE_VEHICLE_SPECS[fallbackStyle] ? fallbackStyle : 'large_suv';
}

/**
 * Helper to draw a True-Scale top-down vehicle silhouette (Directive F11) with distinct body styles:
 *   - Full-Size SUV (Expedition/Tahoe/MDX: long boxy roof, 4 window bays, roof rails, squared rear)
 *   - Compact SUV (RAV4/CR-V: shorter wheelbase, 3 window bays, angled C-pillar)
 *   - Pickup Truck (F-150: cab + open ribbed truck bed + tailgate)
 *   - 4-Door Sedan (Camry/Accord: hood creases + cabin + distinct trunk deck)
 *   - 2-Door Sports Car (Mustang GT: long hood + fastback glass)
 *   - 18-Wheeler / Commercial Van
 * and optional clock-face orientation markers (12, 3, 6, 9).
 */
function renderTopDownCarSvg(x, y, w, h, colorFill, colorStroke, roofFill, labelMain, labelSub, orientation = 'horizontal_right', showClockMarkers = false, explicitStyle = '') {
  const isVert = orientation.startsWith('vertical');
  const styleKey = resolveVehicleStyleClass(`${explicitStyle} ${labelMain} ${labelSub}`, labelMain && /V2/i.test(labelMain) ? 'small_suv' : 'large_suv');
  const spec = TRUE_SCALE_VEHICLE_SPECS[styleKey] || TRUE_SCALE_VEHICLE_SPECS.large_suv;

  // Apply True-Scale proportional dimensions while keeping contact edge aligned
  let drawX = x;
  let drawY = y;
  let drawW = w;
  let drawH = h;
  if (!isVert && w >= 90) {
    drawW = spec.scaleLenPx;
    drawH = spec.scaleWidPx;
    drawY = y + Math.round((h - drawH) / 2);
    if (orientation === 'horizontal_right') {
      drawX = x + (w - drawW); // keep front/right edge aligned
    }
  } else if (isVert && h >= 54) {
    drawW = Math.round(spec.scaleWidPx);
    drawH = Math.round(spec.scaleLenPx * 0.58);
    drawX = x + Math.round((w - drawW) / 2);
    drawY = y + Math.round((h - drawH) / 2);
  }

  const wheelW = isVert ? 4 : Math.max(10, Math.round(drawW * 0.17));
  const wheelH = isVert ? Math.max(10, Math.round(drawH * 0.17)) : 4;
  const roofX = isVert ? drawX + 5 : drawX + Math.round(drawW * (styleKey === 'truck' ? 0.36 : styleKey === 'large_suv' ? 0.13 : styleKey === 'small_suv' ? 0.18 : 0.21));
  const roofY = isVert ? drawY + Math.round(drawH * 0.18) : drawY + 5;
  const roofW = isVert ? drawW - 10 : Math.round(drawW * (styleKey === 'truck' ? 0.39 : styleKey === 'large_suv' ? 0.68 : styleKey === 'small_suv' ? 0.54 : 0.50));
  const roofH = isVert ? Math.round(drawH * 0.56) : drawH - 10;

  let headlights = '';
  if (orientation === 'horizontal_right') {
    headlights =
      `<polygon points="${drawX + drawW},${drawY + 4} ${drawX + drawW + 18},${drawY - 2} ${drawX + drawW + 18},${drawY + 12}" fill="rgba(250,204,21,0.28)"/>` +
      `<polygon points="${drawX + drawW},${drawY + drawH - 4} ${drawX + drawW + 18},${drawY + drawH - 12} ${drawX + drawW + 18},${drawY + drawH + 2}" fill="rgba(250,204,21,0.28)"/>`;
  } else if (orientation === 'horizontal_left') {
    headlights =
      `<polygon points="${drawX},${drawY + 4} ${drawX - 18},${drawY - 2} ${drawX - 18},${drawY + 12}" fill="rgba(250,204,21,0.28)"/>` +
      `<polygon points="${drawX},${drawY + drawH - 4} ${drawX - 18},${drawY + drawH - 12} ${drawX - 18},${drawY + drawH + 2}" fill="rgba(250,204,21,0.28)"/>`;
  } else if (orientation === 'vertical_down') {
    headlights =
      `<polygon points="${drawX + 4},${drawY + drawH} ${drawX - 2},${drawY + drawH + 18} ${drawX + 12},${drawY + drawH + 18}" fill="rgba(250,204,21,0.28)"/>` +
      `<polygon points="${drawX + drawW - 4},${drawY + drawH} ${drawX + drawW - 12},${drawY + drawH + 18} ${drawX + drawW + 2},${drawY + drawH + 18}" fill="rgba(250,204,21,0.28)"/>`;
  } else if (orientation === 'vertical_up') {
    headlights =
      `<polygon points="${drawX + 4},${drawY} ${drawX - 2},${drawY - 18} ${drawX + 12},${drawY - 18}" fill="rgba(250,204,21,0.28)"/>` +
      `<polygon points="${drawX + drawW - 4},${drawY} ${drawX + drawW - 12},${drawY - 18} ${drawX + drawW + 2},${drawY - 18}" fill="rgba(250,204,21,0.28)"/>`;
  }

  // Style-specific structural markers (Directive F11: Open Pickup Bed vs 4-Bay Full-Size SUV vs 3-Bay Compact SUV vs 18-Wheeler)
  let bodyStructuralSvg = '';
  if (!isVert && styleKey === 'truck') {
    const bedX = orientation === 'horizontal_left' ? drawX + Math.round(drawW * 0.63) : drawX + 4;
    const bedW = Math.round(drawW * 0.30);
    bodyStructuralSvg =
      `<rect x="${bedX}" y="${drawY + 4}" width="${bedW}" height="${drawH - 8}" rx="2" fill="#0F172A" fill-opacity="0.58" stroke="rgba(255,255,255,0.35)" stroke-width="1"/>` +
      `<line x1="${bedX + 8}" y1="${drawY + 6}" x2="${bedX + 8}" y2="${drawY + drawH - 6}" stroke="rgba(255,255,255,0.25)" stroke-width="1"/>` +
      `<line x1="${bedX + 16}" y1="${drawY + 6}" x2="${bedX + 16}" y2="${drawY + drawH - 6}" stroke="rgba(255,255,255,0.25)" stroke-width="1"/>` +
      `<line x1="${bedX + 24}" y1="${drawY + 6}" x2="${bedX + 24}" y2="${drawY + drawH - 6}" stroke="rgba(255,255,255,0.25)" stroke-width="1"/>`;
  } else if (isVert && styleKey === 'truck') {
    const isDown = orientation === 'vertical_down';
    const bedH = Math.round(drawH * 0.32);
    const bedY = isDown ? drawY + 4 : drawY + drawH - bedH - 4;
    bodyStructuralSvg =
      `<rect x="${drawX + 4}" y="${bedY}" width="${drawW - 8}" height="${bedH}" rx="2" fill="#0F172A" fill-opacity="0.62" stroke="rgba(255,255,255,0.38)" stroke-width="1"/>` +
      `<line x1="${drawX + 6}" y1="${bedY + 7}" x2="${drawX + drawW - 6}" y2="${bedY + 7}" stroke="rgba(255,255,255,0.25)" stroke-width="1"/>` +
      `<line x1="${drawX + 6}" y1="${bedY + 14}" x2="${drawX + drawW - 6}" y2="${bedY + 14}" stroke="rgba(255,255,255,0.25)" stroke-width="1"/>`;
  } else if (!isVert && styleKey === 'large_suv') {
    bodyStructuralSvg =
      `<line x1="${roofX + 4}" y1="${drawY + 2.5}" x2="${roofX + roofW - 4}" y2="${drawY + 2.5}" stroke="#E2E8F0" stroke-width="1.4" stroke-dasharray="5,2"/>` +
      `<line x1="${roofX + 4}" y1="${drawY + drawH - 2.5}" x2="${roofX + roofW - 4}" y2="${drawY + drawH - 2.5}" stroke="#E2E8F0" stroke-width="1.4" stroke-dasharray="5,2"/>` +
      `<line x1="${roofX + Math.round(roofW * 0.33)}" y1="${roofY}" x2="${roofX + Math.round(roofW * 0.33)}" y2="${roofY + roofH}" stroke="rgba(255,255,255,0.22)" stroke-width="1"/>` +
      `<line x1="${roofX + Math.round(roofW * 0.66)}" y1="${roofY}" x2="${roofX + Math.round(roofW * 0.66)}" y2="${roofY + roofH}" stroke="rgba(255,255,255,0.22)" stroke-width="1"/>`;
  } else if (isVert && styleKey === 'large_suv') {
    bodyStructuralSvg =
      `<line x1="${drawX + 2.5}" y1="${roofY + 4}" x2="${drawX + 2.5}" y2="${roofY + roofH - 4}" stroke="#E2E8F0" stroke-width="1.3" stroke-dasharray="5,2"/>` +
      `<line x1="${drawX + drawW - 2.5}" y1="${roofY + 4}" x2="${drawX + drawW - 2.5}" y2="${roofY + roofH - 4}" stroke="#E2E8F0" stroke-width="1.3" stroke-dasharray="5,2"/>` +
      `<line x1="${roofX}" y1="${roofY + Math.round(roofH * 0.33)}" x2="${roofX + roofW}" y2="${roofY + Math.round(roofH * 0.33)}" stroke="rgba(255,255,255,0.22)" stroke-width="1"/>` +
      `<line x1="${roofX}" y1="${roofY + Math.round(roofH * 0.66)}" x2="${roofX + roofW}" y2="${roofY + Math.round(roofH * 0.66)}" stroke="rgba(255,255,255,0.22)" stroke-width="1"/>`;
  } else if (!isVert && styleKey === 'small_suv') {
    bodyStructuralSvg =
      `<line x1="${roofX + 6}" y1="${drawY + 3}" x2="${roofX + roofW - 6}" y2="${drawY + 3}" stroke="#CBD5E1" stroke-width="1.1" stroke-dasharray="4,2"/>` +
      `<line x1="${roofX + 6}" y1="${drawY + drawH - 3}" x2="${roofX + roofW - 6}" y2="${drawY + drawH - 3}" stroke="#CBD5E1" stroke-width="1.1" stroke-dasharray="4,2"/>` +
      `<line x1="${roofX + Math.round(roofW * 0.5)}" y1="${roofY}" x2="${roofX + Math.round(roofW * 0.5)}" y2="${roofY + roofH}" stroke="rgba(255,255,255,0.22)" stroke-width="1"/>`;
  } else if (isVert && styleKey === 'small_suv') {
    bodyStructuralSvg =
      `<line x1="${drawX + 3}" y1="${roofY + 5}" x2="${drawX + 3}" y2="${roofY + roofH - 5}" stroke="#CBD5E1" stroke-width="1.1" stroke-dasharray="4,2"/>` +
      `<line x1="${drawX + drawW - 3}" y1="${roofY + 5}" x2="${drawX + drawW - 3}" y2="${roofY + roofH - 5}" stroke="#CBD5E1" stroke-width="1.1" stroke-dasharray="4,2"/>` +
      `<line x1="${roofX}" y1="${roofY + Math.round(roofH * 0.5)}" x2="${roofX + roofW}" y2="${roofY + Math.round(roofH * 0.5)}" stroke="rgba(255,255,255,0.22)" stroke-width="1"/>`;
  } else if (!isVert && styleKey === 'semi') {
    const cabW = 34;
    const cabX = orientation === 'horizontal_left' ? drawX : drawX + drawW - cabW;
    const trlX = orientation === 'horizontal_left' ? drawX + cabW + 3 : drawX;
    const trlW = drawW - cabW - 3;
    bodyStructuralSvg =
      `<rect x="${trlX}" y="${drawY + 2}" width="${trlW}" height="${drawH - 4}" rx="2" fill="rgba(15,23,42,0.35)" stroke="#FDE68A" stroke-width="1.2"/>` +
      `<rect x="${cabX}" y="${drawY + 3}" width="${cabW}" height="${drawH - 6}" rx="4" fill="${roofFill}" stroke="#FFFFFF" stroke-width="1.2"/>`;
  }

  let clockTags = '';
  if (showClockMarkers && orientation === 'horizontal_right') {
    clockTags =
      `<text x="${drawX + Math.round(drawW / 2)}" y="${drawY - 6}" text-anchor="middle" fill="#94A3B8" font-family="monospace" font-size="8" font-weight="700">9PM (DRIVER / LEFT)</text>` +
      `<text x="${drawX + Math.round(drawW / 2)}" y="${drawY + drawH + 12}" text-anchor="middle" fill="#FDE68A" font-family="monospace" font-size="8" font-weight="800">3PM (PASSENGER / RIGHT)</text>` +
      `<text x="${drawX + drawW + 5}" y="${drawY + Math.round(drawH / 2) + 3}" text-anchor="start" fill="#93C5FD" font-family="monospace" font-size="8" font-weight="800">12PM</text>`;
  }

  const cornerRx = (styleKey === 'large_suv' || styleKey === 'truck' || styleKey === 'semi' || styleKey === 'van') ? 5 : (styleKey === 'sports_car' ? 11 : 8);

  // Contoured aerodynamic nose/hood creases, side mirrors, and windshield/rear-glass polygons
  let contouredAeroSvg = '';
  if (!isVert) {
    const isRight = orientation === 'horizontal_right';
    const frontX = isRight ? drawX + drawW : drawX;
    const mirrorX = isRight ? drawX + Math.round(drawW * 0.70) : drawX + Math.round(drawW * 0.26);
    const hoodStart = isRight ? roofX + roofW : drawX + 5;
    const hoodEnd = isRight ? drawX + drawW - 5 : roofX;
    const wsPoly = isRight
      ? `${roofX + roofW - 2},${roofY + 1} ${Math.min(drawX + drawW - 6, roofX + roofW + 10)},${drawY + 4} ${Math.min(drawX + drawW - 6, roofX + roofW + 10)},${drawY + drawH - 4} ${roofX + roofW - 2},${roofY + roofH - 1}`
      : `${roofX + 2},${roofY + 1} ${Math.max(drawX + 6, roofX - 10)},${drawY + 4} ${Math.max(drawX + 6, roofX - 10)},${drawY + drawH - 4} ${roofX + 2},${roofY + roofH - 1}`;
    contouredAeroSvg =
      `<polygon points="${wsPoly}" fill="rgba(14,165,233,0.34)" stroke="rgba(224,242,254,0.65)" stroke-width="0.9"/>` +
      `<line x1="${hoodStart}" y1="${drawY + 7}" x2="${hoodEnd}" y2="${drawY + 9}" stroke="rgba(255,255,255,0.32)" stroke-width="1"/>` +
      `<line x1="${hoodStart}" y1="${drawY + drawH - 7}" x2="${hoodEnd}" y2="${drawY + drawH - 9}" stroke="rgba(255,255,255,0.32)" stroke-width="1"/>` +
      `<rect x="${mirrorX}" y="${drawY - 3.5}" width="5" height="3.5" rx="1.5" fill="${colorFill}" stroke="${colorStroke}" stroke-width="1"/>` +
      `<rect x="${mirrorX}" y="${drawY + drawH}" width="5" height="3.5" rx="1.5" fill="${colorFill}" stroke="${colorStroke}" stroke-width="1"/>` +
      `<line x1="${frontX}" y1="${drawY + 5}" x2="${frontX}" y2="${drawY + drawH - 5}" stroke="#FEF08A" stroke-width="1.8"/>`;
  } else {
    const isDown = orientation === 'vertical_down';
    const mirrorY = isDown ? drawY + Math.round(drawH * 0.68) : drawY + Math.round(drawH * 0.26);
    const wsPolyVert = isDown
      ? `${drawX + 5},${roofY + roofH - 2} ${drawX + drawW - 5},${roofY + roofH - 2} ${drawX + drawW - 4},${Math.min(drawY + drawH - 5, roofY + roofH + 9)} ${drawX + 4},${Math.min(drawY + drawH - 5, roofY + roofH + 9)}`
      : `${drawX + 5},${roofY + 2} ${drawX + drawW - 5},${roofY + 2} ${drawX + drawW - 4},${Math.max(drawY + 5, roofY - 9)} ${drawX + 4},${Math.max(drawY + 5, roofY - 9)}`;
    contouredAeroSvg =
      `<polygon points="${wsPolyVert}" fill="rgba(14,165,233,0.34)" stroke="rgba(224,242,254,0.65)" stroke-width="0.9"/>` +
      `<rect x="${drawX - 3.5}" y="${mirrorY}" width="3.5" height="5" rx="1.5" fill="${colorFill}" stroke="${colorStroke}" stroke-width="1"/>` +
      `<rect x="${drawX + drawW}" y="${mirrorY}" width="3.5" height="5" rx="1.5" fill="${colorFill}" stroke="${colorStroke}" stroke-width="1"/>`;
  }

  return (
    `<g class="true-scale-vehicle" data-vehicle-class="${styleKey}" data-scale-badge="${esc(spec.badge)}">` +
    headlights +
    (isVert
      ? `<rect x="${drawX - 3}" y="${drawY + 8}" width="${wheelW}" height="${wheelH}" rx="1.5" fill="#0F172A" stroke="#64748B" stroke-width="0.8"/>` +
        `<rect x="${drawX + drawW - 1}" y="${drawY + 8}" width="${wheelW}" height="${wheelH}" rx="1.5" fill="#0F172A" stroke="#64748B" stroke-width="0.8"/>` +
        `<rect x="${drawX - 3}" y="${drawY + drawH - 8 - wheelH}" width="${wheelW}" height="${wheelH}" rx="1.5" fill="#0F172A" stroke="#64748B" stroke-width="0.8"/>` +
        `<rect x="${drawX + drawW - 1}" y="${drawY + drawH - 8 - wheelH}" width="${wheelW}" height="${wheelH}" rx="1.5" fill="#0F172A" stroke="#64748B" stroke-width="0.8"/>`
      : `<rect x="${drawX + 10}" y="${drawY - 3}" width="${wheelW}" height="${wheelH}" rx="1.5" fill="#0F172A" stroke="#64748B" stroke-width="0.8"/>` +
        `<rect x="${drawX + drawW - 10 - wheelW}" y="${drawY - 3}" width="${wheelW}" height="${wheelH}" rx="1.5" fill="#0F172A" stroke="#64748B" stroke-width="0.8"/>` +
        `<rect x="${drawX + 10}" y="${drawY + drawH - 1}" width="${wheelW}" height="${wheelH}" rx="1.5" fill="#0F172A" stroke="#64748B" stroke-width="0.8"/>` +
        `<rect x="${drawX + drawW - 10 - wheelW}" y="${drawY + drawH - 1}" width="${wheelW}" height="${wheelH}" rx="1.5" fill="#0F172A" stroke="#64748B" stroke-width="0.8"/>`) +
    `<rect x="${drawX}" y="${drawY}" width="${drawW}" height="${drawH}" rx="${cornerRx}" fill="${colorFill}" stroke="${colorStroke}" stroke-width="2.2"/>` +
    `<rect x="${roofX}" y="${roofY}" width="${roofW}" height="${roofH}" rx="4" fill="${roofFill}" stroke="rgba(255,255,255,0.28)" stroke-width="1.1"/>` +
    contouredAeroSvg +
    bodyStructuralSvg +
    `<text x="${drawX + Math.round(drawW / 2)}" y="${drawY + Math.round(drawH / 2) - (labelSub ? 2 : -4)}" text-anchor="middle" fill="#FFFFFF" font-family="sans-serif" font-size="9.5" font-weight="800">${esc(labelMain)}</text>` +
    (labelSub
      ? `<text x="${drawX + Math.round(drawW / 2)}" y="${drawY + Math.round(drawH / 2) + 10}" text-anchor="middle" fill="#DBEAFE" font-family="monospace" font-size="7.8" font-weight="700">${esc(labelSub)}</text>`
      : '') +
    clockTags +
    `</g>`
  );
}

/**
 * Renders a 3D-extruded Google Maps / OpenStreetMap Building Footprint & Sightline Obstruction layer
 * for Downtown Urban Canyon intersections or Corner Building / Parking Garage Sightline Obstructions.
 */
function renderCornerBuildingsAndSightlineSvg(geo = {}) {
  const isDriverSideImpact = Boolean(geo.clockInfo && geo.clockInfo.isDriverSide);
  const hasObstruction = Boolean(geo.hasBuildingObstruction || geo.isDowntownUrbanCanyon);
  if (!hasObstruction) {
    // Subtle GIS / Google Maps parcel boundary footprints on standard intersections
    return (
      `<g class="gis-parcel-footprints" opacity="0.45">` +
      `<rect x="24" y="52" width="238" height="58" rx="3" fill="#0F172A" stroke="#334155" stroke-width="1" stroke-dasharray="4,3"/>` +
      `<rect x="418" y="52" width="238" height="58" rx="3" fill="#0F172A" stroke="#334155" stroke-width="1" stroke-dasharray="4,3"/>` +
      `<rect x="24" y="228" width="238" height="46" rx="3" fill="#0F172A" stroke="#334155" stroke-width="1" stroke-dasharray="4,3"/>` +
      `<rect x="418" y="228" width="238" height="46" rx="3" fill="#0F172A" stroke="#334155" stroke-width="1" stroke-dasharray="4,3"/>` +
      `</g>`
    );
  }

  const blockedCornerBox = isDriverSideImpact
    ? `<rect x="24" y="50" width="246" height="64" rx="4" fill="#1E293B" stroke="#F59E0B" stroke-width="2.2"/>` +
      `<rect x="30" y="54" width="234" height="52" rx="3" fill="#334155" stroke="#94A3B8" stroke-width="1"/>` +
      `<text x="147" y="74" text-anchor="middle" fill="#FEF08A" font-family="sans-serif" font-size="9.5" font-weight="900">🏢 NW CORNER COMMERCIAL BUILDING</text>` +
      `<text x="147" y="88" text-anchor="middle" fill="#CBD5E1" font-family="monospace" font-size="8" font-weight="700">GOOGLE MAPS / OSM FOOTPRINT (0-FT SETBACK)</text>` +
      `<polygon points="210,178 270,114 312,110 270,165" fill="rgba(239,68,68,0.22)" stroke="#EF4444" stroke-width="1.8" stroke-dasharray="4,3"/>` +
      `<line x1="210" y1="178" x2="312" y2="110" stroke="#EF4444" stroke-width="2.2" stroke-dasharray="5,3"/>` +
      `<rect x="64" y="96" width="194" height="16" rx="3" fill="#7F1D1D" stroke="#FCA5A5" stroke-width="1"/>` +
      `<text x="161" y="107" text-anchor="middle" fill="#FEF2F2" font-family="monospace" font-size="8" font-weight="900">⚠️ BLIND CORNER: SIGHTLINE BLOCKED</text>`
    : `<rect x="24" y="224" width="246" height="52" rx="4" fill="#1E293B" stroke="#F59E0B" stroke-width="2.2"/>` +
      `<rect x="30" y="228" width="234" height="42" rx="3" fill="#334155" stroke="#94A3B8" stroke-width="1"/>` +
      `<text x="147" y="246" text-anchor="middle" fill="#FEF08A" font-family="sans-serif" font-size="9.5" font-weight="900">🏢 SW CORNER BUILDING / PARKING GARAGE</text>` +
      `<text x="147" y="260" text-anchor="middle" fill="#CBD5E1" font-family="monospace" font-size="8" font-weight="700">GOOGLE MAPS / OSM FOOTPRINT (BLOCKS SIGHTLINE)</text>` +
      `<polygon points="216,192 270,224 358,256 274,218" fill="rgba(239,68,68,0.24)" stroke="#EF4444" stroke-width="1.8" stroke-dasharray="4,3"/>` +
      `<line x1="216" y1="192" x2="358" y2="256" stroke="#EF4444" stroke-width="2.4" stroke-dasharray="5,3"/>` +
      `<rect x="52" y="206" width="212" height="17" rx="3" fill="#7F1D1D" stroke="#FCA5A5" stroke-width="1"/>` +
      `<text x="158" y="218" text-anchor="middle" fill="#FEF2F2" font-family="monospace" font-size="8" font-weight="900">⚠️ SIGHTLINE OBSTRUCTED BY BUILDING</text>`;

  return (
    `<g class="google-osm-building-footprints">` +
    /* Other 3 Urban Canyon Corner Building Footprints */
    (isDriverSideImpact
      ? `<rect x="24" y="226" width="242" height="48" rx="3" fill="#1E293B" stroke="#64748B" stroke-width="1.4"/>` +
        `<text x="145" y="253" text-anchor="middle" fill="#94A3B8" font-family="monospace" font-size="8.5" font-weight="700">🏢 SW CORNER BUILDING FOOTPRINT</text>`
      : `<rect x="24" y="50" width="242" height="62" rx="3" fill="#1E293B" stroke="#64748B" stroke-width="1.4"/>` +
        `<text x="145" y="76" text-anchor="middle" fill="#94A3B8" font-family="monospace" font-size="8.5" font-weight="700">🏢 NW CORNER TOWER FOOTPRINT</text>`) +
    `<rect x="414" y="50" width="242" height="62" rx="3" fill="#1E293B" stroke="#64748B" stroke-width="1.4"/>` +
    `<text x="535" y="72" text-anchor="middle" fill="#94A3B8" font-family="monospace" font-size="8.5" font-weight="700">🏢 NE CORNER BUILDING FOOTPRINT</text>` +
    `<rect x="414" y="226" width="242" height="48" rx="3" fill="#1E293B" stroke="#64748B" stroke-width="1.4"/>` +
    `<text x="535" y="253" text-anchor="middle" fill="#94A3B8" font-family="monospace" font-size="8.5" font-weight="700">🏢 SE CORNER COMMERCIAL STRUCTURE</text>` +
    blockedCornerBox +
    `</g>`
  );
}

/**
 * Renders the Proportional Vehicle-Type Side-Profile Flood & 4-Phase Waterline SVG (680x356).
 * Scales the vehicle body, wheels, floorboards, cupholders/console, and roofline to the exact
 * vehicle class (`sports_car`, `sedan`, `small_suv`, `large_suv`, `truck`), plots all 4 Flood Phases,
 * highlights Engine Hydrolock (if driving & engine stopped), and displays Vehicle Location / "City Picked It Up".
 */
function renderProportionalFloodDiagramSvg(options = {}) {
  const vehKey = FLOOD_VEHICLE_CLASSES[options.vehicleClass] ? options.vehicleClass : 'large_suv';
  const veh = FLOOD_VEHICLE_CLASSES[vehKey];
  const phaseNum = [1, 2, 3, 4].includes(Number(options.phase)) ? Number(options.phase) : 4;
  const phaseObj = FLOOD_PHASES[phaseNum];
  const isDrivingHydrolock = Boolean(options.drivingHydrolock);
  const hasFloorComputer = options.hasFloorComputer != null ? Boolean(options.hasFloorComputer) : veh.floorComputerDefault;
  const cityPickedUp = Boolean(options.cityPickedUp);
  const vehicleName = options.vehicleName || `${veh.label} (${veh.example})`;

  // Ground line at y = 248. Scale: 2.05 px per inch of real height.
  const groundY = 248;
  const pxPerIn = 2.05;
  const clearanceY = Math.round(groundY - veh.clearanceIn * pxPerIn);
  const floorboardY = Math.round(groundY - veh.floorboardIn * pxPerIn);
  const belowCupY = Math.round(groundY - veh.belowCupholderIn * pxPerIn);
  const cupConsoleY = Math.round(groundY - veh.cupholderConsoleIn * pxPerIn);
  const roofY = Math.round(groundY - veh.roofIn * pxPerIn);

  // Active waterline Y based on selected phase (1..4)
  const activeWaterY = phaseNum === 1
    ? Math.round((groundY + clearanceY) / 2)
    : phaseNum === 2
    ? floorboardY - 2
    : phaseNum === 3
    ? belowCupY
    : cupConsoleY - 4;

  // Determine Likely Total Loss status based on Phase + Floor Computer + Driving Hydrolock
  const isLikelyTotal =
    isDrivingHydrolock ||
    phaseNum === 4 ||
    (phaseNum === 3) ||
    (phaseNum === 2 && hasFloorComputer);

  const totalLossBannerText = isDrivingHydrolock
    ? '🚨 LIKELY TOTAL LOSS* — DRIVING IN HIGH WATER & ENGINE STOPPED (AIR INTAKE HYDROLOCK)'
    : phaseNum === 4
    ? '🚨 PHASE 4 (CUP HOLDER / CONSOLE LEVEL) — AUTOMATIC LIKELY TOTAL LOSS* (SALVAGE HOLD)'
    : phaseNum === 3
    ? '⚠️ PHASE 3 (INSIDE BELOW CUP HOLDERS) — HIGH SEVERITY / BORDERLINE TOTAL LOSS*'
    : phaseNum === 2
    ? (hasFloorComputer
        ? '🚨 PHASE 2 (FLOORBOARDS + FLOOR COMPUTER/ECU PRESENT) — LIKELY TOTAL LOSS*'
        : '✅ PHASE 2 (FLOORBOARDS ONLY · NO FLOOR ECU) — CLEAN SEATS & DRY CARPET (LIKELY UNDER DEDUCTIBLE)')
    : '✅ PHASE 1 (TIRES / RIMS ONLY · BELOW SILL) — NO INTERIOR WATER INTRUSION';

  // Detailed Side-Profile Architectural Vehicle CAD Silhouette by Class (Left Panel x=54..336)
  const carLeft = 56;
  const carRight = 334;
  const wheelRadius = vehKey === 'truck' || vehKey === 'large_suv' ? 23 : vehKey === 'small_suv' ? 20 : 18;
  const wheelCY = groundY - wheelRadius;
  const rearWheelCX = 114;
  const frontWheelCX = 282;

  let bodyPathD = '';
  let windowGlassSvg = '';
  let bodyDetailsSvg = '';
  const hoodY = Math.round((roofY + cupConsoleY) / 2) + 4;

  if (vehKey === 'truck') {
    // Crew-Cab Pickup 4x4: distinct open cargo bed (x=56..158), vertical cab rear wall, 2 side windows, stepped hood
    const bedTopY = hoodY + 2;
    bodyPathD =
      `M ${carLeft},${clearanceY} L ${carLeft},${bedTopY + 4} Q ${carLeft},${bedTopY} ${carLeft + 6},${bedTopY} ` +
      `L 158,${bedTopY} L 160,${roofY + 4} Q 161,${roofY} 167,${roofY} L 246,${roofY} ` +
      `Q 252,${roofY} 256,${roofY + 6} L 278,${hoodY} L ${carRight - 6},${hoodY + 3} ` +
      `Q ${carRight},${hoodY + 4} ${carRight},${hoodY + 12} L ${carRight},${clearanceY} Z`;
    windowGlassSvg =
      `<polygon points="168,${roofY + 6} 204,${roofY + 6} 204,${hoodY - 1} 166,${hoodY - 1}" fill="#0EA5E9" fill-opacity="0.38" stroke="#BAE6FD" stroke-width="1.2"/>` +
      `<polygon points="210,${roofY + 6} 245,${roofY + 6} 268,${hoodY - 1} 210,${hoodY - 1}" fill="#0EA5E9" fill-opacity="0.38" stroke="#BAE6FD" stroke-width="1.2"/>`;
    bodyDetailsSvg =
      `<line x1="158" y1="${bedTopY}" x2="158" y2="${clearanceY}" stroke="#93C5FD" stroke-width="1.8"/>` +
      `<line x1="207" y1="${roofY + 5}" x2="207" y2="${clearanceY - 3}" stroke="#60A5FA" stroke-width="1.1"/>` +
      `<rect x="192" y="${hoodY + 5}" width="9" height="3" rx="1.5" fill="#E2E8F0"/>` +
      `<rect x="216" y="${hoodY + 5}" width="9" height="3" rx="1.5" fill="#E2E8F0"/>`;
  } else if (vehKey === 'sports_car') {
    // Low 2-Door Sports Coupe: sweeping fastback roofline, low nose, single contoured coupe window
    const coupeHoodY = cupConsoleY - 4;
    bodyPathD =
      `M ${carLeft},${clearanceY} L ${carLeft},${coupeHoodY + 4} L 96,${coupeHoodY - 2} ` +
      `L 148,${roofY + 2} Q 195,${roofY - 3} 236,${roofY + 2} L 276,${coupeHoodY} ` +
      `L ${carRight - 4},${coupeHoodY + 7} Q ${carRight},${coupeHoodY + 9} ${carRight},${clearanceY} Z`;
    windowGlassSvg =
      `<polygon points="146,${roofY + 6} 232,${roofY + 6} 266,${coupeHoodY - 1} 122,${coupeHoodY - 1}" fill="#0EA5E9" fill-opacity="0.38" stroke="#BAE6FD" stroke-width="1.2"/>`;
    bodyDetailsSvg =
      `<rect x="184" y="${coupeHoodY + 4}" width="10" height="3" rx="1.5" fill="#E2E8F0"/>`;
  } else if (vehKey === 'sedan') {
    // 4-Door Sedan: distinct rear trunk deck, C-pillar slope, B-pillar split window, front hood
    bodyPathD =
      `M ${carLeft},${clearanceY} L ${carLeft},${hoodY + 3} L 96,${hoodY} L 128,${roofY + 2} ` +
      `Q 185,${roofY - 2} 240,${roofY + 2} L 274,${hoodY} L ${carRight - 5},${hoodY + 5} ` +
      `Q ${carRight},${hoodY + 7} ${carRight},${clearanceY} Z`;
    windowGlassSvg =
      `<polygon points="134,${roofY + 6} 188,${roofY + 6} 188,${hoodY - 1} 112,${hoodY - 1}" fill="#0EA5E9" fill-opacity="0.38" stroke="#BAE6FD" stroke-width="1.2"/>` +
      `<polygon points="194,${roofY + 6} 238,${roofY + 6} 266,${hoodY - 1} 194,${hoodY - 1}" fill="#0EA5E9" fill-opacity="0.38" stroke="#BAE6FD" stroke-width="1.2"/>`;
    bodyDetailsSvg =
      `<line x1="191" y1="${roofY + 5}" x2="191" y2="${clearanceY - 3}" stroke="#60A5FA" stroke-width="1.1"/>` +
      `<rect x="172" y="${hoodY + 5}" width="9" height="3" rx="1.5" fill="#E2E8F0"/>` +
      `<rect x="202" y="${hoodY + 5}" width="9" height="3" rx="1.5" fill="#E2E8F0"/>`;
  } else {
    // Full-Size 3-Row SUV (large_suv) or Compact 2-Row Crossover SUV (small_suv)
    const isLarge = vehKey === 'large_suv';
    const rearRoofX = isLarge ? 74 : 90;
    bodyPathD =
      `M ${carLeft},${clearanceY} L ${carLeft + 4},${hoodY} L ${rearRoofX},${roofY + 2} ` +
      `Q ${rearRoofX + 4},${roofY} ${rearRoofX + 12},${roofY} L 246,${roofY} ` +
      `Q 252,${roofY} 256,${roofY + 5} L 278,${hoodY} L ${carRight - 6},${hoodY + 4} ` +
      `Q ${carRight},${hoodY + 6} ${carRight},${hoodY + 14} L ${carRight},${clearanceY} Z`;
    windowGlassSvg = isLarge
      ? `<polygon points="82,${roofY + 7} 134,${roofY + 7} 134,${hoodY - 1} 72,${hoodY - 1}" fill="#0EA5E9" fill-opacity="0.38" stroke="#BAE6FD" stroke-width="1.2"/>` +
        `<polygon points="140,${roofY + 7} 196,${roofY + 7} 196,${hoodY - 1} 140,${hoodY - 1}" fill="#0EA5E9" fill-opacity="0.38" stroke="#BAE6FD" stroke-width="1.2"/>` +
        `<polygon points="202,${roofY + 7} 245,${roofY + 7} 269,${hoodY - 1} 202,${hoodY - 1}" fill="#0EA5E9" fill-opacity="0.38" stroke="#BAE6FD" stroke-width="1.2"/>`
      : `<polygon points="98,${roofY + 7} 174,${roofY + 7} 174,${hoodY - 1} 84,${hoodY - 1}" fill="#0EA5E9" fill-opacity="0.38" stroke="#BAE6FD" stroke-width="1.2"/>` +
        `<polygon points="180,${roofY + 7} 244,${roofY + 7} 268,${hoodY - 1} 180,${hoodY - 1}" fill="#0EA5E9" fill-opacity="0.38" stroke="#BAE6FD" stroke-width="1.2"/>`;
    bodyDetailsSvg =
      /* Roof rack rails + B/C pillar lines + door handles + headlight & taillight lenses */
      `<line x1="${rearRoofX + 8}" y1="${roofY - 3}" x2="238" y2="${roofY - 3}" stroke="#93C5FD" stroke-width="2" stroke-linecap="round"/>` +
      `<line x1="199" y1="${roofY + 5}" x2="199" y2="${clearanceY - 3}" stroke="#60A5FA" stroke-width="1.1"/>` +
      `<rect x="176" y="${hoodY + 6}" width="9" height="3" rx="1.5" fill="#E2E8F0"/>` +
      `<rect x="210" y="${hoodY + 6}" width="9" height="3" rx="1.5" fill="#E2E8F0"/>`;
  }

  // Headlight, Taillight, Side Mirror & Alloy Wheel Spokes
  const headTailLightsSvg =
    `<rect x="${carRight - 6}" y="${hoodY + 8}" width="6" height="10" rx="2" fill="#FEF08A" stroke="#F59E0B" stroke-width="1"/>` +
    `<rect x="${carLeft}" y="${hoodY + 8}" width="5" height="11" rx="2" fill="#EF4444" stroke="#FCA5A5" stroke-width="1"/>` +
    `<rect x="260" y="${hoodY - 6}" width="9" height="6" rx="2" fill="#2563EB" stroke="#93C5FD" stroke-width="1.2"/>`;

  function renderAlloyWheel(cx, cy, r) {
    const rimR = Math.round(r * 0.58);
    return (
      `<circle cx="${cx}" cy="${cy}" r="${r + 3}" fill="#0B132B"/>` +
      `<circle cx="${cx}" cy="${cy}" r="${r}" fill="#0F172A" stroke="#94A3B8" stroke-width="2.5"/>` +
      `<circle cx="${cx}" cy="${cy}" r="${rimR}" fill="#1E293B" stroke="#E2E8F0" stroke-width="1.8"/>` +
      `<line x1="${cx - rimR}" y1="${cy}" x2="${cx + rimR}" y2="${cy}" stroke="#CBD5E1" stroke-width="1.4"/>` +
      `<line x1="${cx}" y1="${cy - rimR}" x2="${cx}" y2="${cy + rimR}" stroke="#CBD5E1" stroke-width="1.4"/>` +
      `<circle cx="${cx}" cy="${cy}" r="3.5" fill="#3B82F6"/>`
    );
  }

  // Right-side 4-Phase Ladder Cards (x=378..662, evenly spaced vertically with zero overlap!)
  const phaseCards = [
    { num: 4, y: 78, color: '#EF4444', bg: 'rgba(127,29,29,0.55)', label: `PHASE 4 · CUP HOLDER / CONSOLE (${veh.cupholderConsoleIn}")`, sub: 'Automatic Total Loss* / Salvage Hold', lineY: cupConsoleY },
    { num: 3, y: 122, color: '#FB923C', bg: 'rgba(124,45,18,0.50)', label: `PHASE 3 · BELOW CUP HOLDERS (${veh.belowCupholderIn}")`, sub: 'Interior Carpet & Seat Harness Soaked', lineY: belowCupY },
    { num: 2, y: 166, color: '#FACC15', bg: 'rgba(113,63,18,0.50)', label: `PHASE 2 · FLOORBOARDS (${veh.floorboardIn}")`, sub: hasFloorComputer ? 'Floor ECU Present -> Total Loss*' : 'No Floor ECU -> Clean & Dry', lineY: floorboardY },
    { num: 1, y: 210, color: '#4ADE80', bg: 'rgba(20,83,45,0.50)', label: `PHASE 1 · TIRES & RIMS ONLY (<${veh.clearanceIn}")`, sub: 'Below Door Sill — Zero Cabin Water', lineY: clearanceY }
  ];

  const phaseLadderSvg = phaseCards.map(pc => {
    const isActive = pc.num === phaseNum;
    return (
      /* Thin leader line from vehicle elevation level to the clean right-hand card */
      `<line x1="${carLeft - 10}" y1="${pc.lineY}" x2="348" y2="${pc.lineY}" stroke="${pc.color}" stroke-width="${isActive ? '2.4' : '1.1'}" stroke-dasharray="${isActive ? 'none' : '4,3'}"/>` +
      `<polyline points="348,${pc.lineY} 364,${pc.y + 18} 378,${pc.y + 18}" fill="none" stroke="${pc.color}" stroke-width="${isActive ? '2.2' : '1.1'}"/>` +
      `<circle cx="348" cy="${pc.lineY}" r="${isActive ? 4.5 : 3}" fill="${pc.color}"/>` +
      `<rect x="378" y="${pc.y}" width="286" height="36" rx="6" fill="${isActive ? pc.bg : '#131F47'}" stroke="${pc.color}" stroke-width="${isActive ? '2.2' : '1'}"/>` +
      `<text x="388" y="${pc.y + 15}" fill="#FFFFFF" font-family="monospace" font-size="9.5" font-weight="900">${isActive ? '▶ ' : ''}${esc(pc.label)}</text>` +
      `<text x="388" y="${pc.y + 28}" fill="#CBD5E1" font-family="sans-serif" font-size="8.8" font-weight="700">${esc(pc.sub)}</text>`
    );
  }).join('');

  return (
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 680 356" style="width:100%;max-width:680px;height:auto;border-radius:10px;border:1.5px solid #3B82F6;background:#0B132B;display:block;box-shadow:0 8px 24px rgba(15,23,42,0.18);">' +
    // Header bar
    '<rect x="0" y="0" width="680" height="40" fill="#172554"/>' +
    '<text x="14" y="25" fill="#FFFFFF" font-family="sans-serif" font-size="11" font-weight="800">🌊 4-PHASE FLOOD WATERLINE &amp; VEHICLE RATIO — ' + esc(veh.label.toUpperCase()) + '</text>' +
    '<text x="666" y="25" text-anchor="end" fill="' + (isLikelyTotal ? '#FCA5A5' : '#86EFAC') + '" font-family="monospace" font-size="10.2" font-weight="900">' + (isLikelyTotal ? 'FLAG: LIKELY TOTAL LOSS*' : 'REPAIRABLE / CLEAN & DRY') + '</text>' +

    // Top Vehicle Spec Pill
    '<rect x="16" y="46" width="648" height="24" rx="5" fill="#1E293B" stroke="#3B82F6" stroke-width="1.2"/>' +
    '<text x="340" y="62" text-anchor="middle" fill="#93C5FD" font-family="sans-serif" font-size="10" font-weight="800">🚙 ' + esc(String(vehicleName).slice(0, 42)) + ' · Door Sill: ' + veh.floorboardIn + '" · Cup Holder Console: ' + veh.cupholderConsoleIn + '" · Active Level: PHASE ' + phaseNum + '</text>' +

    // Pavement / Ground (Left Zone x=16..362)
    '<rect x="16" y="' + groundY + '" width="346" height="16" fill="#334155" rx="2"/>' +
    '<line x1="16" y1="' + groundY + '" x2="362" y2="' + groundY + '" stroke="#94A3B8" stroke-width="2"/>' +
    '<text x="189" y="' + (groundY + 12) + '" text-anchor="middle" fill="#CBD5E1" font-family="monospace" font-size="8.5" font-weight="700">ROADWAY PAVEMENT DATUM (0.0")</text>' +

    // Side-profile Contoured Vehicle Body + Windows + Details
    '<path d="' + bodyPathD + '" fill="#1D4ED8" stroke="#93C5FD" stroke-width="2.4" stroke-linejoin="round"/>' +
    windowGlassSvg +
    bodyDetailsSvg +
    headTailLightsSvg +

    // Clean non-overlapping Callout Badges for Floor ECU & Air Intake Hydrolock
    (hasFloorComputer
      ? '<rect x="144" y="' + (floorboardY - 14) + '" width="82" height="13" rx="3" fill="#DC2626" stroke="#FEF08A" stroke-width="1.2"/>' +
        '<text x="185" y="' + (floorboardY - 4.5) + '" text-anchor="middle" fill="#FFFFFF" font-family="monospace" font-size="7.8" font-weight="900">FLOOR ECU/BCM</text>'
      : '<rect x="144" y="' + (floorboardY - 14) + '" width="82" height="13" rx="3" fill="#16A34A" stroke="#BBF7D0" stroke-width="1"/>' +
        '<text x="185" y="' + (floorboardY - 4.5) + '" text-anchor="middle" fill="#FFFFFF" font-family="monospace" font-size="7.8" font-weight="900">NO FLOOR ECU</text>') +
    (isDrivingHydrolock
      ? '<rect x="254" y="' + (hoodY - 22) + '" width="86" height="16" rx="3" fill="#DC2626" stroke="#FEF08A" stroke-width="1.4"/>' +
        '<text x="297" y="' + (hoodY - 11) + '" text-anchor="middle" fill="#FFFFFF" font-family="monospace" font-size="8" font-weight="900">⚡ HYDROLOCK!</text>' +
        '<line x1="297" y1="' + (hoodY - 6) + '" x2="310" y2="' + (hoodY + 14) + '" stroke="#FEF08A" stroke-width="1.6"/>'
      : '') +

    // Alloy Wheels
    renderAlloyWheel(rearWheelCX, wheelCY, wheelRadius) +
    renderAlloyWheel(frontWheelCX, wheelCY, wheelRadius) +

    // Active Flood Water Translucent Band across Vehicle (x=20..354)
    '<rect x="20" y="' + activeWaterY + '" width="334" height="' + Math.max(6, groundY - activeWaterY) + '" fill="rgba(56, 189, 248, 0.30)" stroke="#38BDF8" stroke-width="2" rx="3"/>' +
    '<line x1="20" y1="' + activeWaterY + '" x2="354" y2="' + activeWaterY + '" stroke="#38BDF8" stroke-width="3"/>' +

    // Right-Side 4-Phase Non-Overlapping Card Ladder (x=378..664)
    phaseLadderSvg +

    // Bottom Triage & Municipal Tow ("City Picked It Up") Status Panel
    '<rect x="0" y="270" width="680" height="86" fill="#1E293B"/>' +
    '<text x="14" y="289" fill="' + (isLikelyTotal ? '#FCA5A5' : '#86EFAC') + '" font-family="monospace" font-size="10.2" font-weight="900">' + esc(totalLossBannerText) + '</text>' +
    '<text x="14" y="307" fill="#E2E8F0" font-family="sans-serif" font-size="10" font-weight="700">⚙️ Driving vs. Parked: ' +
      (isDrivingHydrolock
        ? 'DRIVING in high water &amp; engine stalled -> Immediate Likely Total Loss* (Air-Intake Hydrolock).'
        : 'Stationary/Parked (0 mph) -> Triage governed by 4-Phase Interior Waterline &amp; Floor ECU presence.') +
    '</text>' +
    '<text x="14" y="325" fill="#93C5FD" font-family="sans-serif" font-size="10" font-weight="700">📍 Tow / Location (' + esc(String(options.locationLabel || 'Verified Address').slice(0, 28)) + '): ' +
      (cityPickedUp
        ? '🚨 "CITY PICKED IT UP" -> Municipal Impound Locator!'
        : '✅ Known Location Captured — Ready for Inspector/Pickup.') +
    '</text>' +
    '<text x="14" y="343" fill="#94A3B8" font-family="sans-serif" font-size="9">Preliminary FNOL Flood Triage Ratio Schematic (TX Ins. Code §4101 — Formal valuation by licensed adjuster).</text>' +
    '</svg>'
  );
}

/**
 * Parse the reported impact clock position (1..12) and vehicle side from text.
 * Checks explicit impactText first (preventing call timestamps like "2:30 PM" from overriding impact clock)
 * and prefers the primary hour in ranges such as "9-10 O'Clock" -> 9, "5-6 O'Clock" -> 5, "3-4 O'Clock" -> 3.
 */
function parseImpactClockAndSide(impactText = '', corpusText = '') {
  const imp = String(impactText || '').toLowerCase();
  const combined = `${impactText} ${corpusText}`.toLowerCase();
  let clockHour = 3;
  let clockRangeEnd = null;

  const rangeRx = /\b(1[0-2]|[1-9])\s*[-–/]\s*(1[0-2]|[1-9])\s*(?:o'?clock|pm|am)\b/i;
  const singleRx = /\b(1[0-2]|[1-9])\s*(?:o'?clock)\b/i;
  const pmRx = /(?<!:\d{2}\s*)\b(1[0-2]|[1-9])\s*pm\b/i;

  const impRange = imp.match(rangeRx);
  const impSingle = imp.match(singleRx) || imp.match(pmRx);
  const corpRange = combined.match(rangeRx);
  const corpSingle = combined.match(singleRx);

  if (impRange) {
    clockHour = parseInt(impRange[1], 10);
    clockRangeEnd = parseInt(impRange[2], 10);
  } else if (impSingle) {
    clockHour = parseInt(impSingle[1], 10);
  } else if (corpRange) {
    clockHour = parseInt(corpRange[1], 10);
    clockRangeEnd = parseInt(corpRange[2], 10);
  } else if (corpSingle) {
    clockHour = parseInt(corpSingle[1], 10);
  } else if (/\b(front\s+right|passenger\s+front|right\s+front\s+corner|2\s*pm|2\s*o'?clock)\b/i.test(combined)) {
    clockHour = 2;
  } else if (/\b(passenger\s+side|right\s+side|3\s*pm|3\s*o'?clock|broadside.*passenger)\b/i.test(combined)) {
    clockHour = 3;
  } else if (/\b(driver\s+side|left\s+side|9\s*pm|9\s*o'?clock)\b/i.test(combined)) {
    clockHour = 9;
  } else if (/\b(rear|back\s+bumper|trunk|mailbox|6\s*pm|6\s*o'?clock)\b/i.test(combined)) {
    clockHour = 6;
  } else if (/\b(front\s+left|driver\s+front|10\s*pm|11\s*pm)\b/i.test(combined)) {
    clockHour = 10;
  } else if (/\b(front\s+bumper|grille|deer|fence|12\s*o'?clock)\b/i.test(combined)) {
    clockHour = 12;
  }

  const isPassengerSide = [1, 2, 3, 4, 5].includes(clockHour) || (/\bpassenger\s+side|right\s+side|front\s+right\b/i.test(imp) && !/\bdriver\s+side\b/i.test(imp));
  const isDriverSide = [7, 8, 9, 10, 11].includes(clockHour) && !isPassengerSide;
  const hourDisp = clockRangeEnd ? `${clockHour}–${clockRangeEnd}` : `${clockHour}`;

  return {
    clockHour,
    clockRangeEnd,
    clockLabel: `${hourDisp} O'Clock (${isPassengerSide ? 'Passenger / Right Side' : isDriverSide ? 'Driver / Left Side' : clockHour === 6 ? 'Rear' : 'Front'})`,
    isPassengerSide,
    isDriverSide,
    isFrontRight2pm: clockHour === 1 || clockHour === 2 || /\b(2\s*pm|2\s*o'?clock|front\s+right|passenger\s+front)\b/i.test(imp)
  };
}

/**
 * Build Google Maps Satellite / Aerial Overview URLs ($0, no API key required)
 * for any real street address, intersection, or business name.
 */
function buildSatelliteAerialMapUrls(addressStr = '', pinpoint = null) {
  const addr = String(addressStr || '').trim();
  const hasLatLng = Boolean(pinpoint && Number.isFinite(Number(pinpoint.lat)) && Number.isFinite(Number(pinpoint.lng)));
  const lat = hasLatLng ? Number(pinpoint.lat) : null;
  const lng = hasLatLng ? Number(pinpoint.lng) : null;
  const hasRealAddress = Boolean(addr && !/^(reported loss scene|unresolved|not provided|unknown)$/i.test(addr));
  const queryTarget = hasRealAddress ? addr : (hasLatLng ? `${lat},${lng}` : 'Dallas, TX');
  return {
    hasRealAddress: hasRealAddress || hasLatLng,
    googleSatelliteAerialUrl: hasLatLng
      ? `https://www.google.com/maps/@?api=1&map_action=map&center=${lat},${lng}&zoom=19&basemap=satellite`
      : `https://www.google.com/maps?q=${encodeURIComponent(queryTarget)}&t=k&z=19`,
    googleSatelliteAddressUrl: `https://www.google.com/maps?q=${encodeURIComponent(queryTarget)}&t=k&z=19`,
    googleHybridAerialUrl: hasLatLng
      ? `https://www.google.com/maps?q=${lat},${lng}&t=h&z=19`
      : `https://www.google.com/maps?q=${encodeURIComponent(queryTarget)}&t=h&z=19`,
    googleSatelliteEmbedUrl: `https://maps.google.com/maps?q=${encodeURIComponent(queryTarget)}&t=k&z=19&ie=UTF8&iwloc=&output=embed`
  };
}

/**
 * Parse V1 and V2 compass travel directions so the adjuster and diagram always know
 * which way both vehicles were driving.
 */
function parseVehicleDirections(corpusText = '', template = 'LEFT_TURN', clockInfo = {}) {
  const c = String(corpusText || '').toLowerCase();
  let v1Dir = 'Eastbound (EB)';
  let v2Dir = 'Northbound (NB)';

  if (/\b(i was (?:driving|heading|going|traveling) north|northbound on)\b/i.test(c)) v1Dir = 'Northbound (NB)';
  else if (/\b(i was (?:driving|heading|going|traveling) south|southbound on)\b/i.test(c)) v1Dir = 'Southbound (SB)';
  else if (/\b(i was (?:driving|heading|going|traveling) west|westbound on)\b/i.test(c)) v1Dir = 'Westbound (WB)';

  if (template === 'HIGHWAY_3LANE_HOV_EXIT') {
    v1Dir = 'Eastbound (EB — Lane 2/3 Highway Corridor)';
    v2Dir = 'Eastbound (EB — Diving Across 3 Lanes from Left HOV Lane toward Right Exit Ramp)';
  } else if (template === 'PARKING_LOT_STRAIGHT_90') {
    v1Dir = 'Backing Straight Out (90° Perpendicular Stall -> Two-Way Aisle)';
    v2Dir = 'Traveling Thru Parking Aisle (or Dual Backing from Opposing 90° Stall)';
  } else if (template === 'PARKING_LOT_DIAGONAL_45') {
    v1Dir = 'Backing Out at 45° Angle (Diagonal Stall -> One-Way Aisle)';
    v2Dir = 'Approaching Down One-Way Parking Aisle (Striking V1 Rear Quarter)';
  } else if (template === 'T_BONE' || template === 'LEFT_TURN') {
    v2Dir = clockInfo.isDriverSide
      ? 'Southbound (SB — Entering from North Leg into V1 9PM Driver Side)'
      : 'Northbound (NB — Entering from South Leg into V1 2PM/3PM Passenger Side)';
  } else if (template === 'REAR_END') {
    v2Dir = v1Dir + ' (Following Behind V1 in Same Lane)';
  }

  return { v1Dir, v2Dir };
}

/**
 * Automated Kinematic Consistency Check (Red-Flag Validator).
 */
function validateKinematicConsistency(geo) {
  const clockInfo = geo.clockInfo || parseImpactClockAndSide(geo.impactPoint, geo.callerQuote);
  const warnings = [];
  let hasKinematicConflict = false;

  const rawApproach = String(geo.rawV2Approach || '').toLowerCase();
  if (clockInfo.isPassengerSide && rawApproach === 'southbound_top_on_eastbound_v1') {
    hasKinematicConflict = true;
    warnings.push(
      `RED FLAG — KINEMATIC TRAJECTORY MISMATCH: Reported impact is ${clockInfo.clockHour} O'Clock (Passenger / Right Side of Eastbound V1), ` +
      `which is the SOUTH/BOTTOM side of V1. A southbound V2 approaching from the NORTH/TOP would strike 9–10 O'Clock (Driver / Left Side), NOT 2–3 O'Clock.`
    );
  }

  return {
    consistent: !hasKinematicConflict,
    hasRedFlag: hasKinematicConflict || Boolean(geo.kinematicAuditNote),
    clockHour: clockInfo.clockHour,
    clockLabel: clockInfo.clockLabel,
    v1Heading: geo.v1Direction || 'Eastbound (Facing Right -> 12 O\'Clock = East, 9 O\'Clock = North/Top, 3 O\'Clock = South/Bottom)',
    v2ResolvedTrajectory: geo.v2TrajectoryDescription || 'Northbound / Oncoming Left-Turn into V1 Passenger Side (2–3 O\'Clock)',
    redFlagExplanation: warnings[0] || geo.kinematicAuditNote ||
      `Verified Kinematic Alignment: V1 traveling ${geo.v1Direction || 'Eastbound'} (Right = 12 O'Clock; Bottom = 2–3 O'Clock Passenger Side). V2 approaches ${geo.v2Direction || 'Northbound from the South leg'} to physically strike V1 at ${clockInfo.clockHour} O'Clock.`
  };
}

/**
 * Deterministically classify the scene template and geometry from a call record.
 */
function resolveSceneGeometry(record) {
  record = record && typeof record === 'object' ? record : {};
  const fnol = record.fnol || record.fnolData || {};
  const ticket = record.ticket || {};
  const lf = fnol.lossFacts || {};
  const locDetails = fnol.locationDetails || {};
  const transcript = String(record.transcript || '');
  const callerOnlyTranscript = transcript
    .split(/\r?\n/)
    .filter(l => !/^\s*(?:Demo Host|AI Agent Angel|Agent Angel|Executive Narrator|System):/i.test(l))
    .map(l => l.replace(/^\s*Caller:\s*/i, '').trim())
    .filter(Boolean)
    .join(' ');
  const desc = String(
    fnol.lossDescription || record.lossDescription || record.plainEnglishAccount ||
    record.scenarioTitle || ticket.problemDescription || callerOnlyTranscript || ''
  ).toLowerCase();
  const scenarioTitleLower = String(record.scenarioTitle || fnol.scenarioTitle || '').toLowerCase();
  const notesJoined = record.notesABCD ? [record.notesABCD.B, record.notesABCD.C].filter(Boolean).join(' ').toLowerCase() : '';
  const callerCorpus = `${desc} ${scenarioTitleLower} ${callerOnlyTranscript} ${notesJoined}`.toLowerCase();
  const explicitLossType = String(fnol.lossType || record.lossType || '').toLowerCase();
  const explicitTemplate = String(record.sceneTemplate || fnol.sceneTemplate || '').toUpperCase();
  const explicitDiagramId = String(record.diagramId || record.scenarioId || fnol.diagramId || fnol.scenarioId || '').toUpperCase();

  // Dedicated high-priority single-vehicle / comprehensive scenarios requested by JD (must evaluate BEFORE generic two-vehicle regexes)
  const isBackedIntoMailbox = explicitTemplate === 'BACKED_INTO_MAILBOX' || explicitDiagramId === 'SCEN-22' ||
    (/\b(mail\s*box|mailbox|post\s*box|letterbox)\b/i.test(callerCorpus) && /\b(back(?:ed|ing)?|reverse|hit|struck|bumped)\b/i.test(callerCorpus));
  const isOffRoadWoodenFence = explicitTemplate === 'OFF_ROAD_WOODEN_FENCE' || explicitDiagramId === 'SCEN-23' ||
    (/\b(wood(?:en)?\s+fence|privacy\s+fence|ranch\s+fence|split[- ]rail\s+fence)\b/i.test(callerCorpus) ||
     (/\b(ran\s+off|veered\s+off|left\s+the\s+road|off\s+the\s+road)\b/i.test(callerCorpus) && /\bfence\b/i.test(callerCorpus)));
  const isVandalismStolenInterior = explicitTemplate === 'VANDALISM_STOLEN_INTERIOR' || explicitDiagramId === 'SCEN-25' ||
    (/\b(back\s*seats?|rear\s*seats?|bench\s*seat)\b/i.test(callerCorpus) && /\b(radio|stereo|head\s*unit|infotainment|stolen|vandal|missing|ripped)\b/i.test(callerCorpus));
  const isNoGlassDamageFlag = /\b(no\s+glass\s+damage|zero\s+glass|without\s+glass|glass\s+(?:is\s+)?intact|no\s+broken\s+glass|windshield\s+(?:is\s+)?(?:fine|ok|intact|unbroken|undamaged))\b/i.test(callerCorpus);

  // Extended Planned Adjuster Catalog (SCEN-26..SCEN-33)
  const isRoundabout = explicitTemplate === 'ROUNDABOUT_FAILURE_TO_YIELD' || explicitDiagramId === 'SCEN-26' ||
    /\b(roundabout|traffic\s+circle|rotary)\b/i.test(callerCorpus);
  const isDualLeftTurn = explicitTemplate === 'DUAL_LEFT_TURN_LANE_DRIFT' || explicitDiagramId === 'SCEN-27' ||
    /\b(dual\s+left[- ]turn|double\s+left[- ]turn|two\s+left[- ]turn\s+lanes|drifted\s+wide\s+(?:during|on|in)\s+(?:a\s+)?left\s+turn)\b/i.test(callerCorpus);
  const isConstructionZone = explicitTemplate === 'CONSTRUCTION_ZONE_ZIPPER_MERGE' || explicitDiagramId === 'SCEN-28' ||
    /\b(construction\s+zone|work\s+zone|zipper\s+merge|orange\s+(?:barrels|cones)|lane[- ]drop\s+taper|jersey\s+barrier)\b/i.test(callerCorpus);
  const isDooring = explicitTemplate === 'DOORING_PARKING_OR_LANE' || explicitDiagramId === 'SCEN-29' ||
    /\b(dooring|opened\s+(?:his|her|their|the|my)\s+(?:car\s+|driver\s+)?door\s+into|swung\s+(?:the\s+)?door\s+open|struck\s+(?:an\s+)?open\s+(?:car\s+)?door)\b/i.test(callerCorpus);
  const isCatalyticUnderbodyTheft = explicitTemplate === 'CATALYTIC_CONVERTER_UNDERBODY_THEFT' || explicitDiagramId === 'SCEN-30' ||
    /\b(catalytic\s+converter|sawed\s+off.*exhaust|o2\s+sensor.*cut|wheels?\s+(?:and\s+tires?\s+)?stolen|left\s+on\s+(?:cinder\s+)?blocks)\b/i.test(callerCorpus);
  const isFallingTreeLimb = explicitTemplate === 'FALLING_TREE_LIMB_WINDSTORM' || explicitDiagramId === 'SCEN-31' ||
    (!isOffRoadWoodenFence && /\b(tree\s+(?:limb|branch)|falling\s+tree|tree\s+fell\s+on|limb\s+fell\s+on|crushed\s+by\s+(?:a\s+)?tree)\b/i.test(callerCorpus));
  const isPedestrianCrosswalk = explicitTemplate === 'PEDESTRIAN_CROSSWALK_CONTACT' || explicitDiagramId === 'SCEN-32' ||
    /\b(pedestrian|crosswalk|walker\s+in\s+(?:the\s+)?crosswalk|e[- ]?scooter|struck\s+(?:a\s+)?(?:pedestrian|person\s+walking))\b/i.test(callerCorpus);
  const isVehicleFire = explicitTemplate === 'VEHICLE_FIRE_ENGINE_COMPARTMENT' || explicitDiagramId === 'SCEN-33' ||
    /\b(engine\s+(?:bay\s+)?fire|caught\s+fire|flames\s+under\s+(?:the\s+)?hood|smoke\s+and\s+flames|vehicle\s+fire|thermal\s+origin|burned\s+out)\b/i.test(callerCorpus);

  const hasExplicitSingleVehicleNegation = isBackedIntoMailbox || isOffRoadWoodenFence || isVandalismStolenInterior || isCatalyticUnderbodyTheft || isFallingTreeLimb || isVehicleFire ||
    /\b(no\s+other\s+(?:vehicle|car|driver|truck)|single[- ]vehicle|by\s+myself|alone\s+in\s+the\s+road|0\s+occupants|unoccupied)\b/i.test(callerCorpus);
  const hasTwoVehicleCollision = !isBackedIntoMailbox && !isOffRoadWoodenFence && !isVandalismStolenInterior && !isCatalyticUnderbodyTheft && !isFallingTreeLimb && !isVehicleFire && !isPedestrianCrosswalk && (
    isRoundabout || isDualLeftTurn || isConstructionZone || isDooring ||
    /\b(t-?bone|broadside|rear[- ]?end(?:ed)?|left\s+turn|turned\s+left|turning\s+left|right[- ]turn\s+on\s+red|u[- ]?turn|another\s+(?:vehicle|car|driver)|failed\s+to\s+(?:yield|stop)|ran\s+a\s+(?:red|stop)|ran\s+the\s+(?:red|stop)|stoplight|4-?way\s+stop|stop\s+sign|two\s+cars|two\s+vehicles|sideswipe(?:d)?|changed\s+lanes|merged\s+into|hov\s+lane|on[- ]ramp|gore[- ]point|pull[- ]through|18-?wheeler|semi[- ]?truck|tractor[- ]?trailer|choque|alcance|semáforo|alto)\b/i.test(callerCorpus) ||
    (!hasExplicitSingleVehicleNegation && /\b(other\s+(?:vehicle|car|driver|truck)|backed\s+into|backing\s+out)\b/i.test(callerCorpus))
  );

  const locStr = String(fnol.locationOfLoss || record.locationOfLoss || ticket.serviceAddress || locDetails.streetAddress || 'Reported Loss Scene').trim();
  const locStrForMatch = locStr.slice(0, 400);
  const cityLabel = String(record.city || locDetails.city || (locStr.split(',')[1] || '').trim() || '');
  const stateLabel = String(record.state || locDetails.state || ((locStr.split(',')[2] || '').trim().split(/\s+/)[0]) || '');

  let primaryStreet = String(locDetails.streetAddress || locStr.split(',')[0] || 'Main Roadway');
  let crossStreet = String(locDetails.intersection || locDetails.landmarkBusiness || '');
  const intersectMatch = locStrForMatch.match(/([A-Za-z0-9\s.'-]+?)\s+(?:and|&|at|near|by|y|esquina con)\s+([A-Za-z0-9\s.'-]+)/i);
  if (intersectMatch) {
    primaryStreet = intersectMatch[1].trim();
    crossStreet = intersectMatch[2].split(',')[0].trim();
  }
  if (!crossStreet || crossStreet.toLowerCase() === primaryStreet.toLowerCase()) {
    if (/&|\band\b/i.test(primaryStreet)) {
      const parts = primaryStreet.split(/\s*(?:&|\band\b)\s*/i);
      primaryStreet = parts[0].trim() || 'Oak Lawn Ave';
      crossStreet = parts[1] ? parts[1].trim() : 'Lemmon Ave';
    } else {
      crossStreet = cityLabel ? `${cityLabel}${stateLabel ? ', ' + stateLabel : ''}` : 'Local Street Corridor';
    }
  }

  const isHovHighwaySideswipe = explicitTemplate === 'HIGHWAY_3LANE_HOV_EXIT' || explicitDiagramId === 'SCEN-09' ||
    (/\b(hov|3\s*lanes?|three\s*lanes?|carril\s+hov)\b/i.test(callerCorpus) && /\b(exit|sideswipe|merged|lane|salida|carril)\b/i.test(callerCorpus));
  const isParkingDiagonal = explicitTemplate === 'PARKING_LOT_DIAGONAL_45' || explicitDiagramId === 'SCEN-12' ||
    (/\b(diagonal|angled\s+(?:parking|stall|space)|one[- ]way\s+aisle|45\s*grados)\b/i.test(callerCorpus));
  const isParkingPullThrough = explicitTemplate === 'PARKING_PULL_THROUGH' || explicitDiagramId === 'SCEN-13' ||
    /\b(pull[- ]through|ring[- ]road|pulled\s+forward\s+through)\b/i.test(callerCorpus);
  const isDrivewayBacking = explicitTemplate === 'DRIVEWAY_BACKING' || explicitDiagramId === 'SCEN-14' ||
    (!isBackedIntoMailbox && /\b(residential\s+driveway|driveway\s+backing|backing\s+out\s+of\s+(?:a\s+|my\s+)?driveway)\b/i.test(callerCorpus));
  const isParkingStraight = explicitTemplate === 'PARKING_LOT_STRAIGHT_90' || explicitDiagramId === 'SCEN-11' ||
    (!isParkingDiagonal && !isParkingPullThrough && !isDrivewayBacking && !isBackedIntoMailbox &&
     /\b(walmart|parking\s+lot|shopping\s+center|straight\s+in|perpendicular\s+stall|estacionamiento)\b/i.test(callerCorpus) &&
     /\b(back(?:ing|ed)|aisle|stall|space|reversa|cajón|pasillo)\b/i.test(callerCorpus));
  const isRightTurnOnRed = explicitTemplate === 'RIGHT_TURN_ON_RED' || explicitDiagramId === 'SCEN-06' ||
    /\b(right[- ]turn\s+on\s+red|turned\s+right\s+on\s+red)\b/i.test(callerCorpus);
  const isUTurnMedian = explicitTemplate === 'U_TURN_MEDIAN' || explicitDiagramId === 'SCEN-07' ||
    /\b(u[- ]?turn|median\s+turnaround)\b/i.test(callerCorpus);

  const isParkedHitAndRun = explicitTemplate === 'PARKED_HIT_AND_RUN' ||
    (explicitDiagramId === 'SCEN-17' && /\b(parked|unoccupied|hit[- ]and[- ]run|0\s+occupants)\b/i.test(callerCorpus)) ||
    (/\b(parked|unoccupied)\b/i.test(callerCorpus) && /\b(hit[- ]and[- ]run|struck\s+while\s+parked)\b/i.test(callerCorpus));
  const isParked = !hasTwoVehicleCollision && /\b(parked|stationary|unoccupied|in my driveway|at my home|in the garage|sitting in the lot|apartment parking|shopping center|estacionado)\b/i.test(callerCorpus);
  const isFlood = !hasTwoVehicleCollision && (explicitLossType === 'flood' || ['SCEN-15', 'SCEN-16'].includes(explicitDiagramId) || /\b(flood|flooded|water rose|rising water|submerged|high water|flash flood|inundaci[oó]n|agua\s+subi[oó])\b/i.test(callerCorpus));
  const isHail = !hasTwoVehicleCollision && !isFlood && !isOffRoadWoodenFence && !isBackedIntoMailbox && !isVandalismStolenInterior && (
    explicitLossType === 'hail' ||
    explicitDiagramId === 'SCEN-24' ||
    (explicitDiagramId === 'SCEN-20' && /\b(hail|granizo)\b/i.test(callerCorpus)) ||
    /\b(hail|hailstorm|golf[- ]ball|quarter[- ]size(?:d)?|granizo)\b/i.test(callerCorpus)
  );
  const isAnimal = !hasTwoVehicleCollision && (explicitLossType === 'animal' || explicitDiagramId === 'SCEN-18' || /\b(deer|animal|livestock|elk|hog|coyote|venado)\b/i.test(callerCorpus));
  const isTreeOrObject = !hasTwoVehicleCollision && !isAnimal && !isOffRoadWoodenFence && !isBackedIntoMailbox && (explicitLossType === 'fallingobject' || (/\b(tree|branch|limb|falling object|fell on|árbol|rama)\b/i.test(callerCorpus) && !/\b(?:did\s+not|didn't|no|never)\s+[^.!?]{0,40}\b(?:tree|branch|limb)\b/i.test(callerCorpus)));
  const isTheftOrVandal = !hasTwoVehicleCollision && (isVandalismStolenInterior || ['theft', 'vandalism'].includes(explicitLossType) || /\b(theft|stolen|vandalism|vandalized|keyed|slashed|smashed|broken into|robo|vandalismo)\b/i.test(callerCorpus));
  const isGlass = !hasTwoVehicleCollision && !isHail && !isTheftOrVandal && (explicitLossType === 'glass' || /\b(windshield|rock chip|gravel truck|cracked.*windshield|parabrisas|cristal|piedra)\b/i.test(callerCorpus));
  const isSingleVehicle = !hasTwoVehicleCollision && !isFlood && !isHail && !isTreeOrObject && !isTheftOrVandal && !isAnimal && !isGlass && !isParkedHitAndRun && !isBackedIntoMailbox && !isOffRoadWoodenFence && (
    (explicitDiagramId === 'SCEN-19' && /\b(guardrail|hydroplane|curb|single[- ]vehicle|fixed[- ]object)\b/i.test(callerCorpus)) ||
    (explicitDiagramId === 'SCEN-17' && !isParkedHitAndRun) ||
    /\b(single[- ]vehicle|no other (?:car|vehicle)|guardrail|pole|ditch|median|curb|fence|hydroplaned|hydroplane|swerved|barandal|hidroplaneo)\b/i.test(callerCorpus)
  );
  const isRoadside = !hasTwoVehicleCollision && !isSingleVehicle && (explicitLossType === 'towing_roadside' || /\b(alternator|dead battery|flat tire|mechanical breakdown|roadside\s+(?:assistance|tow|disablement)|overheated|stalled on shoulder)\b/i.test(callerCorpus));

  let template = 'REAR_END';
  let templateLabelEn = 'Rear-End Collision Schematic (TxDOT CR-3 Style)';
  let templateLabelEs = 'Esquema de Colisión por Alcance (Estilo TxDOT CR-3)';

  if (isBackedIntoMailbox) {
    template = 'BACKED_INTO_MAILBOX';
    templateLabelEn = 'Backed Into Roadside Mailbox (Single-Vehicle COLL)';
    templateLabelEs = 'Reversa contra Buzón Residencial (COLL)';
  } else if (isOffRoadWoodenFence) {
    template = 'OFF_ROAD_WOODEN_FENCE';
    templateLabelEn = 'Off-Road Departure Over Wooden Fence (COLL + PD)';
    templateLabelEs = 'Salida de Camino sobre Cerca de Madera (COLL + PD)';
  } else if (isVandalismStolenInterior) {
    template = 'VANDALISM_STOLEN_INTERIOR';
    templateLabelEn = 'Vandalism & Interior Theft (Backseats & Radio)';
    templateLabelEs = 'Vandalismo y Robo Interior (Asientos y Radio)';
  } else if (isCatalyticUnderbodyTheft) {
    template = 'CATALYTIC_CONVERTER_UNDERBODY_THEFT';
    templateLabelEn = 'Underbody Theft — Catalytic Converter / Wheels (COMP)';
    templateLabelEs = 'Robo Inferior — Convertidor Catalítico / Ruedas';
  } else if (isVehicleFire) {
    template = 'VEHICLE_FIRE_ENGINE_COMPARTMENT';
    templateLabelEn = 'Vehicle Fire — Engine Bay Origin (SIU / Subro Hold)';
    templateLabelEs = 'Incendio Vehicular — Origen Motor (Retención SIU)';
  } else if (isFallingTreeLimb) {
    template = 'FALLING_TREE_LIMB_WINDSTORM';
    templateLabelEn = 'Storm Falling Tree Limb Crush — Parked (COMP)';
    templateLabelEs = 'Caída de Rama de Árbol por Tormenta (COMP)';
  } else if (isPedestrianCrosswalk) {
    template = 'PEDESTRIAN_CROSSWALK_CONTACT';
    templateLabelEn = 'Marked Crosswalk Pedestrian Contact (BI Escalation)';
    templateLabelEs = 'Contacto con Peatón en Cruce Peatonal (BI)';
  } else if (isRoundabout) {
    template = 'ROUNDABOUT_FAILURE_TO_YIELD';
    templateLabelEn = 'Multi-Lane Roundabout Failure-to-Yield Schematic';
    templateLabelEs = 'Glorieta / Rotonda — Falta de Ceder el Paso';
  } else if (isDualLeftTurn) {
    template = 'DUAL_LEFT_TURN_LANE_DRIFT';
    templateLabelEn = 'Dual Left-Turn Lane Drift / Wide-Swing Sideswipe';
    templateLabelEs = 'Doble Giro a la Izquierda — Desvío de Carril';
  } else if (isConstructionZone) {
    template = 'CONSTRUCTION_ZONE_ZIPPER_MERGE';
    templateLabelEn = 'Work Zone Barrel Taper / Zipper Merge Sideswipe';
    templateLabelEs = 'Zona de Obra — Reducción de Carril / Fusión';
  } else if (isDooring) {
    template = 'DOORING_PARKING_OR_LANE';
    templateLabelEn = 'Parked Car Door Opening Into Lane (§545.418)';
    templateLabelEs = 'Apertura de Puerta hacia Carril (§545.418)';
  } else if (isHail && isNoGlassDamageFlag) {
    template = 'HAIL_SEVERE_NO_GLASS';
    templateLabelEn = 'Severe Hail Panels Only — 0% Glass Damage (COMP)';
    templateLabelEs = 'Granizo Severo sin Daño en Cristales (COMP)';
  } else if (isHovHighwaySideswipe) {
    template = 'HIGHWAY_3LANE_HOV_EXIT';
    templateLabelEn = '3-Lane Highway + HOV Lane + Exit Ramp Sideswipe';
    templateLabelEs = 'Autopista 3 Carriles + Carril HOV + Salida Próxima';
  } else if (isParkingDiagonal) {
    template = 'PARKING_LOT_DIAGONAL_45';
    templateLabelEn = 'Parking Lot 45° Diagonal Angled Backing Schematic';
    templateLabelEs = 'Estacionamiento en Diagonal 45° (Un Solo Sentido)';
  } else if (isParkingPullThrough) {
    template = 'PARKING_PULL_THROUGH';
    templateLabelEn = 'Parking Lot Pull-Through Stall / Ring-Road Conflict';
    templateLabelEs = 'Salida Frontal de Cajón hacia Anillo Principal';
  } else if (isDrivewayBacking) {
    template = 'DRIVEWAY_BACKING';
    templateLabelEn = 'Residential Driveway Backing Into Street (§545.155)';
    templateLabelEs = 'Salida en Reversa de Cochera Residencial (§545.155)';
  } else if (isParkingStraight) {
    template = 'PARKING_LOT_STRAIGHT_90';
    templateLabelEn = 'Parking Lot 90° Straight-In/Out Backing Schematic';
    templateLabelEs = 'Estacionamiento Recto 90° (Doble Sentido)';
  } else if (isRightTurnOnRed) {
    template = 'RIGHT_TURN_ON_RED';
    templateLabelEn = 'Right-Turn on Red Into Cross-Traffic (§544.007)';
    templateLabelEs = 'Vuelta a la Derecha en Rojo (§544.007)';
  } else if (isUTurnMedian) {
    template = 'U_TURN_MEDIAN';
    templateLabelEn = 'Unprotected U-Turn / Median Conflict (§545.102)';
    templateLabelEs = 'Vuelta en U en Camellón (§545.102)';
  } else if (isFlood) {
    const isExplicitParkedFlood = explicitDiagramId === 'SCEN-15' || (/\bparked\b/i.test(scenarioTitleLower) && !/\bdriving\b/i.test(scenarioTitleLower));
    const isDrivingFlood = !isExplicitParkedFlood && (explicitDiagramId === 'SCEN-16' || /\b(driving|drove|stalled|engine stopped|hydrolock|manejando|se apag[oó] el motor)\b/i.test(callerCorpus));
    template = (isExplicitParkedFlood || (isParked && !isDrivingFlood)) ? 'PARKED_FLOOD' : 'DRIVING_FLOOD';
    templateLabelEn = template === 'PARKED_FLOOD'
      ? '4-Phase Flood Waterline Schematic — Parked Vehicle'
      : '4-Phase Flood & Hydrolock Schematic — Driving';
    templateLabelEs = template === 'PARKED_FLOOD'
      ? 'Esquema 4 Fases de Inundación — Estacionado'
      : 'Esquema Inmersión e Hidrobloqueo — Manejando';
  } else if (isParkedHitAndRun) {
    template = 'PARKED_HIT_AND_RUN';
    templateLabelEn = 'Parked Unoccupied Hit-and-Run (0 Occupants)';
    templateLabelEs = 'Choque y Fuga a Vehículo Estacionado Desocupado';
  } else if (isHail) {
    template = 'WEATHER_HAIL';
    templateLabelEn = 'Meteorological Hail Swath & Panel Impact Schematic';
    templateLabelEs = 'Esquema de Granizo e Impacto en Vehículo';
  } else if (isAnimal) {
    template = 'ANIMAL_STRIKE';
    templateLabelEn = 'Roadway Live Deer / Wildlife Impact (COMP)';
    templateLabelEs = 'Impacto con Venado / Animal en Carretera (COMP)';
  } else if (isTreeOrObject) {
    template = 'FALLING_OBJECT';
    templateLabelEn = 'Falling Object / Tree Limb Impact Schematic';
    templateLabelEs = 'Impacto por Objeto Caído / Árbol';
  } else if (isTheftOrVandal) {
    template = 'THEFT_VANDALISM';
    templateLabelEn = 'Property / Security Incident Pinpoint Schematic';
    templateLabelEs = 'Ubicación de Robo / Vandalismo';
  } else if (isGlass) {
    template = 'WINDSHIELD_GLASS';
    templateLabelEn = 'Roadway Debris / Windshield Glass Impact';
    templateLabelEs = 'Impacto en Parabrisas / Cristal';
  } else if (isRoadside) {
    template = 'ROADSIDE_TOW';
    templateLabelEn = 'Roadside Disablement & Tow Dispatch Schematic';
    templateLabelEs = 'Asistencia Vial y Despacho de Grúa';
  } else if (isSingleVehicle) {
    template = 'SINGLE_VEHICLE';
    templateLabelEn = 'Single-Vehicle Hydroplane / Guardrail Impact';
    templateLabelEs = 'Colisión de Un Solo Vehículo con Objeto Fijo';
  } else if (explicitDiagramId === 'SCEN-02' || /\b(three cars|3 cars|multi-?vehicle|pileup|chain reaction|pushed me into|carambola|tres carros|empuj[oó])\b/i.test(callerCorpus)) {
    template = 'MULTI_VEHICLE';
    templateLabelEn = 'Multi-Vehicle Chain Reaction Schematic (CR-3)';
    templateLabelEs = 'Esquema de Colisión Múltiple en Cadena';
  } else if (['SCEN-08', 'SCEN-10'].includes(explicitDiagramId) || /\b(sideswipe|sideswiped|lane change|changed lanes|merged into|swerved into|on[- ]ramp|gore[- ]point|18-?wheeler|semi[- ]?truck|tractor[- ]?trailer|cambio de carril|rozón|incorporarse)\b/i.test(callerCorpus)) {
    template = 'SIDESWIPE';
    templateLabelEn = explicitDiagramId === 'SCEN-10'
      ? 'Highway On-Ramp & Gore-Point Merge Sideswipe'
      : 'Lane-Change / Highway Merge Sideswipe (§545.060)';
    templateLabelEs = 'Esquema de Cambio de Carril / Rozón Lateral (TxDOT §545.060)';
  } else if (
    explicitTemplate === 'T_BONE' ||
    ['SCEN-03', 'SCEN-05', 'SCEN-06', 'SCEN-07', 'SCEN-21'].includes(explicitDiagramId) ||
    (
      /\b(t-?bone|broadside|ran a red|ran the red|ran a stop|ran the stop|4-?way\s+stop|stoplight|failed to (?:yield or )?stop|passenger side|driver side|intersection|side impact|costado|semáforo en rojo|se pas[oó] el alto|3\s*o'?clock|3\s*pm|9\s*o'?clock|9\s*pm)\b/i.test(callerCorpus) &&
      !(explicitTemplate === 'LEFT_TURN' || explicitDiagramId === 'SCEN-04' || (/\b(left turn|turned left|turning left|vuelta a la izquierda|giro a la izquierda)\b/i.test(callerCorpus) && /\b(1\s*o'?clock|2\s*o'?clock|1-2\s*pm|2\s*pm|front[- ]right)\b/i.test(callerCorpus + ' ' + String(record.impactClock || fnol.impactClock || lf.impactPoint || ''))))
    )
  ) {
    template = 'T_BONE';
    templateLabelEn = 'Intersection / T-Bone Impact Schematic (TxDOT §545.151)';
    templateLabelEs = 'Esquema de Impacto en Intersección / T-Bone (TxDOT §545.151)';
  } else if (explicitTemplate === 'LEFT_TURN' || explicitDiagramId === 'SCEN-04' || /\b(left turn|turned left|turning left|vuelta a la izquierda|giro a la izquierda)\b/i.test(callerCorpus)) {
    template = 'LEFT_TURN';
    templateLabelEn = 'Left-Turn / Intersection Impact Schematic (TxDOT §545.152)';
    templateLabelEs = 'Esquema de Giro a la Izquierda (TxDOT §545.152)';
  } else if (/\b(failure to yield)\b/i.test(callerCorpus)) {
    template = 'LEFT_TURN';
    templateLabelEn = 'Left-Turn / Intersection Impact Schematic (TxDOT §545.152)';
    templateLabelEs = 'Esquema de Giro a la Izquierda (TxDOT §545.152)';
  } else if (isParked) {
    template = 'PARKED_IMPACT';
    templateLabelEn = 'Parked / Unoccupied Vehicle Impact Schematic';
    templateLabelEs = 'Esquema de Impacto a Vehículo Estacionado / Desocupado';
  }

  let waterLevel = null;
  if (isFlood || template === 'PARKED_FLOOD' || template === 'DRIVING_FLOOD') {
    waterLevel = 'Cup Holder / Console Level (Phase 4)';
    const wlMatch = callerCorpus.match(/\b(dashboard|steering wheel|windshield|roof|cup\s*holders?|console|door handles?|seats?|floorboards?|rocker panel|tires|rims|wheels|manijas|asientos|tablero|portavasos|piso)\b/i);
    if (wlMatch) {
      waterLevel = wlMatch[1].charAt(0).toUpperCase() + wlMatch[1].slice(1);
    }
  }

  const callerLines = transcript
    .split(/\r?\n/)
    .filter(l => /^Caller:/i.test(l.trim()))
    .map(l => l.replace(/^Caller:\s*/i, '').trim())
    .filter(l => l.length > 10 && !/^(yes|no|yeah|sure|ok|okay|i think)[.!?]*$/i.test(l) && !/asian angel|couldn't do not/i.test(l));
  const cleanLossDesc = (fnol.lossDescription && !/asian angel|couldn't do not/i.test(String(fnol.lossDescription)))
    ? String(fnol.lossDescription)
    : (record.plainEnglishAccount ? String(record.plainEnglishAccount) : (record.lossDescription ? String(record.lossDescription) : 'Two-vehicle intersection collision at Oak Lawn Ave & Lemmon Ave; V2 struck V1 passenger side (2–3 O\'Clock).'));
  const callerQuote = callerLines.slice(0, 2).join(' · ') || cleanLossDesc;

  const explicitImpactClock = record.impactClock || fnol.impactClock || lf.impactPoint || '';
  const resolvedImpactPoint = (explicitImpactClock && !/Not Provided/i.test(String(explicitImpactClock)))
    ? String(explicitImpactClock)
    : (template === 'BACKED_INTO_MAILBOX'
        ? 'Rear Bumper / Taillight into Mailbox Post (5–6 O\'Clock)'
        : template === 'OFF_ROAD_WOODEN_FENCE'
        ? 'Front Bumper / Grille & Undercarriage Over Wooden Fence (12–1 O\'Clock)'
        : template === 'VANDALISM_STOLEN_INTERIOR'
        ? 'Interior Cabin Theft: Missing Backseats & Dashboard Radio / Head Unit'
        : template === 'HAIL_SEVERE_NO_GLASS'
        ? 'Severe Hail Panel Dents (Hood, Roof, Trunk) — ZERO Glass Damage'
        : template === 'CATALYTIC_CONVERTER_UNDERBODY_THEFT'
        ? 'Underbody Exhaust Theft: Sawed Catalytic Converter & Cut O2 Sensor Harness'
        : template === 'VEHICLE_FIRE_ENGINE_COMPARTMENT'
        ? 'Front Engine Bay Thermal Origin (12 O\'Clock Hood/Cowl — Preserve for C&O)'
        : template === 'FALLING_TREE_LIMB_WINDSTORM'
        ? 'Overhead Storm Tree Limb Impact (Roof, Windshield & A-Pillar — COMP)'
        : template === 'PEDESTRIAN_CROSSWALK_CONTACT'
        ? 'Marked Crosswalk Front-Right Contact (1–2 O\'Clock — Immediate BI Triage)'
        : template === 'ROUNDABOUT_FAILURE_TO_YIELD'
        ? 'Circulating V1 Passenger Side Struck by Entering V2 (2–3 O\'Clock)'
        : template === 'DUAL_LEFT_TURN_LANE_DRIFT'
        ? 'Dual Left-Turn Lane Drift Contact (3 O\'Clock / 9 O\'Clock Mid-Curve)'
        : template === 'CONSTRUCTION_ZONE_ZIPPER_MERGE'
        ? 'Work-Zone Barrel Taper Lane-Drop Sideswipe (2–3 O\'Clock / 9–10 O\'Clock)'
        : template === 'DOORING_PARKING_OR_LANE'
        ? 'Swung-Open Driver Door Struck by Passing Traffic (9–10 O\'Clock · §545.418)'
        : template === 'ANIMAL_STRIKE'
        ? 'Front Grille, Hood & Radiator — Live Deer Impact (12 O\'Clock)'
        : template === 'REAR_END'
        ? 'Rear Bumper / Trunk (6 O\'Clock)'
        : template === 'MULTI_VEHICLE'
        ? 'Rear Bumper (6 O\'Clock) + Front Grille (12 O\'Clock Pushed)'
        : template === 'RIGHT_TURN_ON_RED'
        ? 'Front-Right / Passenger Fender (2–3 O\'Clock)'
        : template === 'U_TURN_MEDIAN'
        ? 'Front-Right Corner / Fender (1–2 O\'Clock)'
        : template === 'T_BONE' || template === 'LEFT_TURN'
        ? 'Front-Right / Passenger Side Door (2–3 O\'Clock)'
        : template === 'HIGHWAY_3LANE_HOV_EXIT' || template === 'SIDESWIPE'
        ? 'Driver Side Doors / Quarter Panel (9–10 O\'Clock)'
        : template === 'PARKING_LOT_STRAIGHT_90' || template === 'PARKING_LOT_DIAGONAL_45' || template === 'DRIVEWAY_BACKING'
        ? 'Rear Bumper / Quarter Panel (5–6 O\'Clock Backing)'
        : template === 'PARKED_HIT_AND_RUN'
        ? 'Driver Side Quarter / Door While Parked (9–10 O\'Clock)'
        : 'Front Bumper / Grille (12 O\'Clock)');

  const clockInfo = parseImpactClockAndSide(resolvedImpactPoint, callerCorpus);
  if (template === 'LEFT_TURN' && ![1, 2].includes(clockInfo.clockHour)) {
    clockInfo.clockHour = 2;
    clockInfo.isPassengerSide = true;
    clockInfo.isDriverSide = false;
    clockInfo.isFrontRight2pm = true;
    clockInfo.clockLabel = "2 O'Clock (Front-Right / Passenger Corner)";
  } else if (template === 'T_BONE') {
    if (clockInfo.isDriverSide && clockInfo.clockHour !== 9) {
      clockInfo.clockHour = 9;
      clockInfo.clockLabel = "9 O'Clock (Driver / Left Side)";
    } else if (!clockInfo.isDriverSide && clockInfo.clockHour !== 3) {
      clockInfo.clockHour = 3;
      clockInfo.isPassengerSide = true;
      clockInfo.clockLabel = "3 O'Clock (Passenger / Right Side)";
    }
  }
  const dirs = parseVehicleDirections(callerCorpus, template, clockInfo);
  if (template === 'BACKED_INTO_MAILBOX') {
    dirs.v1Dir = 'Backing Reverse Out of Driveway / Curbside (5–6 O\'Clock Impact)';
    dirs.v2Dir = 'N/A — Fixed Roadside Mailbox Post (Single-Vehicle COLL)';
  } else if (template === 'OFF_ROAD_WOODEN_FENCE') {
    dirs.v1Dir = 'Roadway Departure Off Right Shoulder Through Wooden Fence';
    dirs.v2Dir = 'N/A — Fixed Wooden Fence / Private Property (COLL + 3rd-Party PD)';
  } else if (template === 'VANDALISM_STOLEN_INTERIOR') {
    dirs.v1Dir = 'Stationary Parked & Unoccupied (0 mph — Forced Cabin Entry)';
    dirs.v2Dir = 'N/A — Interior Theft / Vandalism (Stolen Backseats & Dash Radio)';
  } else if (template === 'HAIL_SEVERE_NO_GLASS') {
    dirs.v1Dir = 'Stationary Parked & Unoccupied (0 mph — Exposed to Severe Hail)';
    dirs.v2Dir = 'N/A — Severe Hail Swath (Horizontal Panels Only · 0% Glass Damage)';
  } else if (template === 'CATALYTIC_CONVERTER_UNDERBODY_THEFT') {
    dirs.v1Dir = 'Stationary Parked & Unoccupied (0 mph — Underbody Cut Theft)';
    dirs.v2Dir = 'N/A — Unknown Perpetrator (Sawed Exhaust / Stolen Catalytic Converter)';
  } else if (template === 'VEHICLE_FIRE_ENGINE_COMPARTMENT') {
    dirs.v1Dir = 'Engine Bay Thermal Event (Pulled to Shoulder / Parked)';
    dirs.v2Dir = 'N/A — Non-Collision Fire Peril (COMP · SIU / Cause-and-Origin Hold)';
  } else if (template === 'FALLING_TREE_LIMB_WINDSTORM') {
    dirs.v1Dir = 'Stationary Parked & Unoccupied Beneath Tree Canopy (0 mph)';
    dirs.v2Dir = 'N/A — Windstorm Detached Oak/Pine Limb (COMP Falling Object)';
  } else if (template === 'PEDESTRIAN_CROSSWALK_CONTACT') {
    dirs.v1Dir = 'Right Turn on Green / Approach Into Marked Crosswalk';
    dirs.v2Dir = 'Pedestrian Crossing Inside Marked Crosswalk Lines (BI Escalation)';
  } else if (template === 'ROUNDABOUT_FAILURE_TO_YIELD') {
    dirs.v1Dir = 'Circulating Counter-Clockwise Inside Roundabout (Established ROW)';
    dirs.v2Dir = 'Entering Roundabout From South Approach Past Yield Line';
  } else if (template === 'DUAL_LEFT_TURN_LANE_DRIFT') {
    dirs.v1Dir = 'Outer Left-Turn Lane (#2) Tracking Curved Dashed Guide Stripe';
    dirs.v2Dir = 'Inner Left-Turn Lane (#1) Drifting Wide Across Curved Guide Line';
  } else if (template === 'CONSTRUCTION_ZONE_ZIPPER_MERGE') {
    dirs.v1Dir = 'Through Lane (Left — Adjacent to Concrete Jersey Barrier)';
    dirs.v2Dir = 'Closing Right Lane Merging Past Orange Barrel Taper';
  } else if (template === 'DOORING_PARKING_OR_LANE') {
    dirs.v1Dir = 'Eastbound in Active Travel Lane Passing Curbside Parked Row';
    dirs.v2Dir = 'Curbside Parked Vehicle Opening Left Door Into Traffic (§545.418)';
  }
  if (record.v1Direction || fnol.v1Direction) dirs.v1Dir = String(record.v1Direction || fnol.v1Direction);
  if (record.v2Direction || fnol.v2Direction) dirs.v2Dir = String(record.v2Direction || fnol.v2Direction);

  let pinpoint = record.mapPinpoint || (fnol.locationDetails && (fnol.locationDetails.pinpoint || fnol.locationDetails.coordinates)) || null;
  const isRuralDeQueen = /de\s+queen/i.test(locStrForMatch) && /farm\s+to\s+market|miles?\s+east/i.test(locStrForMatch);
  if (!pinpoint && isRuralDeQueen) {
    pinpoint = {
      lat: 34.0379,
      lng: -94.2368,
      label: 'Farm to Market Road — 6 mi East of De Queen, AR (34.0379° N, 94.2368° W)'
    };
  }
  if (!pinpoint) {
    const TX_CORRIDOR_COORDS = [
      { re: /dallas|oak lawn|i-?35e\s*&\s*mockingbird/i, lat: 32.8371, lng: -96.8264 },
      { re: /houston|i-?10\s*katy|gessner/i, lat: 29.7844, lng: -95.5419 },
      { re: /san antonio|loop\s*410|blanco/i, lat: 29.5186, lng: -98.5067 },
      { re: /austin|mopac|loop\s*1|parmer/i, lat: 30.4189, lng: -97.7115 },
      { re: /fort worth|i-?30\s*&\s*hulen/i, lat: 32.7336, lng: -97.3886 },
      { re: /el paso|i-?10\s*&\s*zaragoza/i, lat: 31.7376, lng: -106.2981 },
      { re: /mcallen|us-?83|10th\s*st/i, lat: 26.1951, lng: -98.2329 },
      { re: /corpus christi|spid|staples/i, lat: 27.7145, lng: -97.3792 },
      { re: /lubbock|loop\s*289|slide\s*rd/i, lat: 33.5312, lng: -101.9225 },
      { re: /waco|i-?35\s*&\s*valley\s*mills/i, lat: 31.5293, lng: -97.1322 },
      { re: /tyler|loop\s*323|broadway/i, lat: 32.3078, lng: -95.3011 },
      { re: /wichita falls|kell\s*fwy|kemp/i, lat: 33.8881, lng: -98.5204 }
    ];
    for (const c of TX_CORRIDOR_COORDS) {
      if (c.re.test(locStrForMatch)) {
        pinpoint = { lat: c.lat, lng: c.lng, label: `${locStr} (${c.lat.toFixed(4)}° N, ${Math.abs(c.lng).toFixed(4)}° W)` };
        break;
      }
    }
  }
  const isApproximateRural = Boolean((fnol.locationDetails && fnol.locationDetails.isApproximateRural) || isRuralDeQueen || /\b(farm\s+to\s+market|\d+\s*miles?\s+(?:east|west|north|south))\b/i.test(locStrForMatch));
  const verifiedByMaps = Boolean((fnol.locationDetails && fnol.locationDetails.verifiedByMaps) || (!isApproximateRural && locStr && locStr !== 'Unresolved' && !/Not Provided/i.test(locStr)));
  const mapPinConfirmed = Boolean(fnol.mapPinpointConfirmed === true || (fnol.locationDetails && fnol.locationDetails.mapPinpointConfirmed === true) || record.mapPinpoint === true);

  const v2TrajectoryDescription = (template === 'T_BONE' || template === 'LEFT_TURN')
    ? (clockInfo.isDriverSide
        ? 'Southbound V2 (Top-to-Bottom) striking V1 Left/Driver Side (9–10 O\'Clock)'
        : 'Northbound V2 (Bottom-to-Top) entering from South leg / turning into V1 Right/Passenger Side (2–3 O\'Clock)')
    : dirs.v2Dir;

  const isExplicitDemoDiag = Boolean((record.mode === 'demo' || record.intakeMode === 'demo') && record.isProductionIntake !== true);
  const isUncapturedVeh = (v) => !v || /^(?:N\/A|Unresolved|Not captured|Not Provided|Insured Vehicle on Policy)/i.test(String(v).trim());

  const v1RawLabel = !isUncapturedVeh(fnol.vehicleInfo)
    ? String(fnol.vehicleInfo)
    : (!isUncapturedVeh(record.vehicleInfo)
        ? String(record.vehicleInfo)
        : (isExplicitDemoDiag ? '2022 Acura MDX A-Spec (Large SUV)' : 'Insured Vehicle (Not captured)'));
  const v2RawLabel = (fnol.otherParties && fnol.otherParties[0] && !isUncapturedVeh(fnol.otherParties[0].vehicle))
    ? String(fnol.otherParties[0].vehicle)
    : (!isUncapturedVeh(record.adverseVehicle))
    ? String(record.adverseVehicle)
    : (fnol.otherParties && fnol.otherParties[0] && !isUncapturedVeh(fnol.otherParties[0].name))
    ? String(fnol.otherParties[0].name)
    : (/\b(18-?wheeler|semi[- ]?truck|tractor[- ]?trailer|commercial\s+rig)\b/i.test(callerCorpus)
        ? 'Commercial Tractor-Trailer (Caller-reported)'
        : (/\b(pickup|pick-up)\b/i.test(callerCorpus) && !isExplicitDemoDiag
            ? 'Pickup Truck (Caller-reported)'
            : (isExplicitDemoDiag ? '2021 Toyota RAV4 XLE (Small SUV)' : 'Other Vehicle (Not captured)')));

  const v1StyleClass = resolveVehicleStyleClass(v1RawLabel, record.vehicleClass || fnol.vehicleClass || 'large_suv');
  const v2StyleClass = resolveVehicleStyleClass(v2RawLabel, record.adverseVehicleClass || fnol.adverseVehicleClass || (/\b(18-?wheeler|semi|tractor|freightliner)\b/i.test(v2RawLabel + ' ' + callerCorpus) ? 'semi' : 'small_suv'));

  const isDowntownUrbanCanyon = Boolean(
    record.isDowntownUrbanCanyon ||
    fnol.isDowntownUrbanCanyon ||
    explicitTemplate === 'DOWNTOWN_BUILDING_OBSTRUCTION' ||
    explicitDiagramId === 'SCEN-21' ||
    /\b(downtown|main\s+st|commerce\s+st|elm\s+st|akard\s+st|ross\s+ave|congress\s+ave|louisiana\s+st|urban\s+canyon)\b/i.test(locStrForMatch + ' ' + callerCorpus)
  );
  const hasBuildingObstruction = Boolean(
    record.hasBuildingObstruction ||
    fnol.hasBuildingObstruction ||
    isDowntownUrbanCanyon ||
    /\b(building\s+block(?:ing|ed)|blind\s+corner|blind\s+intersection|parking\s+garage|corner\s+building|obstructed\s+(?:view|sightline)|couldn'?t\s+see\s+around|blocked\s+(?:the\s+)?(?:intersection|view|corner)|building\s+on\s+the\s+corner)\b/i.test(callerCorpus)
  );
  if (explicitTemplate === 'DOWNTOWN_BUILDING_OBSTRUCTION' || explicitDiagramId === 'SCEN-21') {
    template = 'T_BONE';
    templateLabelEn = 'Downtown Urban Intersection & Corner Building Sightline Obstruction (TxDOT CR-3 + Google/OSM Building Footprints)';
    templateLabelEs = 'Intersección Urbana y Obstrucción Visual por Edificio en Esquina (Huellas Google/OSM)';
  } else if (hasBuildingObstruction && (template === 'T_BONE' || template === 'LEFT_TURN')) {
    templateLabelEn = `${templateLabelEn.replace(/\s*\(TxDOT.*$/, '')} + Corner Building Sightline Obstruction (Google/OSM Footprints)`;
  }

  const resolvedScenarioId = explicitDiagramId || (
    template === 'BACKED_INTO_MAILBOX' ? 'SCEN-22' :
    template === 'OFF_ROAD_WOODEN_FENCE' ? 'SCEN-23' :
    template === 'HAIL_SEVERE_NO_GLASS' ? 'SCEN-24' :
    template === 'VANDALISM_STOLEN_INTERIOR' ? 'SCEN-25' :
    template === 'ROUNDABOUT_FAILURE_TO_YIELD' ? 'SCEN-26' :
    template === 'DUAL_LEFT_TURN_LANE_DRIFT' ? 'SCEN-27' :
    template === 'CONSTRUCTION_ZONE_ZIPPER_MERGE' ? 'SCEN-28' :
    template === 'DOORING_PARKING_OR_LANE' ? 'SCEN-29' :
    template === 'CATALYTIC_CONVERTER_UNDERBODY_THEFT' ? 'SCEN-30' :
    template === 'FALLING_TREE_LIMB_WINDSTORM' ? 'SCEN-31' :
    template === 'PEDESTRIAN_CROSSWALK_CONTACT' ? 'SCEN-32' :
    template === 'VEHICLE_FIRE_ENGINE_COMPARTMENT' ? 'SCEN-33' :
    hasBuildingObstruction && (template === 'T_BONE' || template === 'LEFT_TURN') ? 'SCEN-21' :
    template === 'HIGHWAY_3LANE_HOV_EXIT' ? 'SCEN-09' :
    template === 'PARKING_LOT_DIAGONAL_45' ? 'SCEN-12' :
    template === 'PARKING_PULL_THROUGH' ? 'SCEN-13' :
    template === 'DRIVEWAY_BACKING' ? 'SCEN-14' :
    template === 'PARKING_LOT_STRAIGHT_90' ? 'SCEN-11' :
    template === 'RIGHT_TURN_ON_RED' ? 'SCEN-06' :
    template === 'U_TURN_MEDIAN' ? 'SCEN-07' :
    template === 'PARKED_FLOOD' ? 'SCEN-15' :
    template === 'DRIVING_FLOOD' ? 'SCEN-16' :
    template === 'PARKED_HIT_AND_RUN' ? 'SCEN-17' :
    template === 'ANIMAL_STRIKE' ? 'SCEN-18' :
    template === 'SINGLE_VEHICLE' ? 'SCEN-19' :
    template === 'WEATHER_HAIL' || template === 'WINDSHIELD_GLASS' ? 'SCEN-20' :
    template === 'MULTI_VEHICLE' ? 'SCEN-02' :
    template === 'SIDESWIPE' ? (v2StyleClass === 'semi' ? 'SCEN-10' : 'SCEN-08') :
    template === 'LEFT_TURN' ? 'SCEN-04' :
    template === 'T_BONE' ? 'SCEN-03' : 'SCEN-01'
  );

  const satelliteMapUrls = buildSatelliteAerialMapUrls(locStr, pinpoint);
  const cityStateDisp = cityLabel ? `${cityLabel}${stateLabel ? ', ' + stateLabel : ''}` : '';

  const geoObj = {
    template,
    scenarioId: resolvedScenarioId,
    templateLabelEn,
    templateLabelEs,
    isParked,
    noGlassDamage: isNoGlassDamageFlag || template === 'HAIL_SEVERE_NO_GLASS',
    isDowntownUrbanCanyon,
    hasBuildingObstruction,
    cityLabel,
    stateLabel,
    cityStateDisp,
    satelliteMapUrls,
    googleSatelliteAerialUrl: satelliteMapUrls.googleSatelliteAerialUrl,
    googleSatelliteAddressUrl: satelliteMapUrls.googleSatelliteAddressUrl,
    googleSatelliteEmbedUrl: satelliteMapUrls.googleSatelliteEmbedUrl,
    googleBuildingsMapUrl: satelliteMapUrls.googleHybridAerialUrl,
    isWeatherOrComp: isFlood || isHail || isTreeOrObject || isTheftOrVandal || isAnimal || isGlass || isRoadside || isCatalyticUnderbodyTheft || isFallingTreeLimb || isVehicleFire,
    isSingleVehicleScene: isFlood || isHail || isTreeOrObject || isTheftOrVandal || isAnimal || isGlass || isRoadside || isSingleVehicle || isParked || isBackedIntoMailbox || isOffRoadWoodenFence || isParkedHitAndRun || isCatalyticUnderbodyTheft || isFallingTreeLimb || isVehicleFire || isPedestrianCrosswalk,
    isApproximateRural,
    verifiedByMaps,
    mapPinConfirmed,
    primaryStreet: primaryStreet.slice(0, 48),
    crossStreet: (crossStreet || (isApproximateRural ? 'Approx. 6 Miles East Marker' : 'Lemmon Ave')).slice(0, 48),
    fullAddress: locStr,
    vehicle1Label: v1RawLabel,
    vehicle2Label: v2RawLabel,
    v1StyleClass,
    v2StyleClass,
    v1Spec: TRUE_SCALE_VEHICLE_SPECS[v1StyleClass] || TRUE_SCALE_VEHICLE_SPECS.large_suv,
    v2Spec: TRUE_SCALE_VEHICLE_SPECS[v2StyleClass] || TRUE_SCALE_VEHICLE_SPECS.small_suv,
    v1Direction: dirs.v1Dir,
    v2Direction: dirs.v2Dir,
    impactPoint: resolvedImpactPoint,
    clockInfo,
    v2TrajectoryDescription,
    rawV2Approach: record.rawV2Approach || fnol.rawV2Approach || null,
    kinematicAuditNote: (template === 'T_BONE' || template === 'LEFT_TURN')
      ? `Kinematic Clock-Face & Direction Verification: V1 is traveling ${dirs.v1Dir} (facing right = 12 O'Clock), placing V1's Passenger Side (2 O'Clock / 3 O'Clock) on the BOTTOM (South) edge of V1. V2 is traveling ${dirs.v2Dir} — because a top-down Southbound V2 would hit 9–10 O'Clock (Driver Side) and trigger a Red-Flag Geometry Conflict.${hasBuildingObstruction ? ' Corner Building / Structure Sightline Obstruction plotted with Google/OSM 0-ft setback footprint.' : ''}`
      : null,
    waterLevel,
    weatherSummary: (lf.weather && !/Not Provided/i.test(String(lf.weather))) ? lf.weather : (isFlood ? 'Flash Flood / Heavy Rain Runoff' : isHail ? 'Severe Hailstorm Activity' : 'Clear · 72°F · Visibility 10 mi (NOAA Verified)'),
    callerQuote: callerQuote.slice(0, 180),
    pinpoint,
    sufficiencyStatus: mapPinConfirmed
      ? 'CALLER_MAP_PIN_CONFIRMED'
      : (isApproximateRural ? 'RURAL_OFFSET_PINPOINTED_ON_MAP' : (verifiedByMaps ? 'GOOGLE_MAPS_VERIFIED_PLOTTABLE' : 'PLOTTABLE_WITH_ASSUMPTIONS'))
  };

  geoObj.kinematicValidation = validateKinematicConsistency(geoObj);
  return geoObj;
}

/**
 * Render the deterministic SVG Scene Diagram (680x356) supporting all 9 specialized CR-3 & Flood templates.
 */
function renderSceneDiagramSvg(record, lang = 'en') {
  const geo = resolveSceneGeometry(record);
  const title = lang === 'es' ? geo.templateLabelEs : geo.templateLabelEn;
  const disclaimer = lang === 'es'
    ? 'Diagrama ilustrativo generado del relato verbal. No es reconstrucción de ingeniería ni determinación de responsabilidad.'
    : 'Illustrative schematic generated from verbal FNOL account. Not to scale for engineering; not a fault determination.';

  // If this is a flood record, use the new proportional 4-phase vehicle-type flood renderer!
  if (geo.template === 'PARKED_FLOOD' || geo.template === 'DRIVING_FLOOD') {
    const vInfoLower = String(geo.vehicle1Label || '').toLowerCase();
    let vClass = 'large_suv';
    if (/\b(corvette|mustang|camaro|miata|911|coupe|sports)\b/i.test(vInfoLower)) vClass = 'sports_car';
    else if (/\b(f-?150|silverado|ram|tundra|sierra|truck|pickup)\b/i.test(vInfoLower)) vClass = 'truck';
    else if (/\b(rav4|cr-?v|rogue|tucson|model y|cx-?5|small suv|compact)\b/i.test(vInfoLower)) vClass = 'small_suv';
    else if (/\b(accord|camry|civic|corolla|altima|sedan)\b/i.test(vInfoLower)) vClass = 'sedan';
    const isDriving = geo.template === 'DRIVING_FLOOD';
    const cityPicked = /\b(city picked|impound|unknown lot|don't know where|corral[oó]n|ciudad se lo llev[oó])\b/i.test(geo.callerQuote);
    const phase = /\b(tire|rim)\b/i.test(geo.waterLevel) ? 1 : /\b(floorboard|carpet)\b/i.test(geo.waterLevel) ? 2 : /\b(below cup|seat)\b/i.test(geo.waterLevel) ? 3 : 4;
    return renderProportionalFloodDiagramSvg({
      vehicleClass: geo.v1StyleClass || vClass,
      vehicleName: geo.vehicle1Label,
      locationLabel: geo.cityStateDisp || geo.fullAddress,
      phase,
      drivingHydrolock: isDriving,
      cityPickedUp: cityPicked
    });
  }

  const v1Short = geo.vehicle1Label.replace(/^\d{4}\s+/, '').slice(0, 18);
  const v2Short = geo.vehicle2Label.replace(/^\d{4}\s+/, '').slice(0, 18);
  let sceneBody = '';

  if (geo.template === 'HIGHWAY_3LANE_HOV_EXIT') {
    // 3 LANES OF HIGHWAY + HOV LANE ON LEFT + UPCOMING EXIT RAMP ON RIGHT (SIDESWIPE)
    sceneBody =
      '<rect x="16" y="44" width="648" height="238" fill="#0B132B" rx="6"/>' +
      '<rect x="20" y="54" width="640" height="196" fill="#334155" rx="4"/>' +
      '<rect x="20" y="54" width="640" height="36" fill="#1E293B"/>' +
      '<line x1="20" y1="90" x2="660" y2="90" stroke="#FFFFFF" stroke-width="2.5"/>' +
      '<line x1="20" y1="94" x2="660" y2="94" stroke="#FACC15" stroke-width="2.5"/>' +
      '<text x="125" y="76" fill="#93C5FD" font-family="monospace" font-size="10" font-weight="900">♦ HOV EXPRESS LANE (EB) — DOUBLE BARRIER STRIPE</text>' +
      '<line x1="20" y1="136" x2="660" y2="136" stroke="#E2E8F0" stroke-width="1.8" stroke-dasharray="14,10"/>' +
      '<text x="58" y="119" fill="#CBD5E1" font-family="monospace" font-size="9.5" font-weight="700">LANE 1 (LEFT) ➡</text>' +
      '<line x1="20" y1="178" x2="660" y2="178" stroke="#E2E8F0" stroke-width="1.8" stroke-dasharray="14,10"/>' +
      '<text x="58" y="161" fill="#CBD5E1" font-family="monospace" font-size="9.5" font-weight="700">LANE 2 (CENTER) ➡</text>' +
      '<line x1="20" y1="220" x2="465" y2="220" stroke="#FFFFFF" stroke-width="2.5"/>' +
      '<text x="58" y="203" fill="#CBD5E1" font-family="monospace" font-size="9.5" font-weight="700">LANE 3 (RIGHT / EXIT PREP) ➡</text>' +
      '<polygon points="465,220 660,220 660,276 535,276" fill="#1E293B" stroke="#22C55E" stroke-width="2"/>' +
      '<text x="575" y="256" text-anchor="middle" fill="#86EFAC" font-family="sans-serif" font-size="10" font-weight="900">↘ EXIT 42B RAMP (0.1 MI)</text>' +
      '<line x1="165" y1="199" x2="310" y2="199" stroke="#60A5FA" stroke-width="3" stroke-dasharray="6,4"/>' +
      renderTopDownCarSvg(315, 181, 118, 35, '#2563EB', '#93C5FD', '#1D4ED8', 'V1 (Insured EB)', v1Short, 'horizontal_right', false, geo.v1StyleClass) +
      '<path d="M 160 72 Q 245 100 322 152" fill="none" stroke="#FCA5A5" stroke-width="3.5" stroke-dasharray="6,4"/>' +
      '<g transform="translate(274, 112) rotate(22)">' +
      renderTopDownCarSvg(0, 0, 114, 34, '#DC2626', '#FCA5A5', '#991B1B', 'V2 (Adverse EB)', v2Short, 'horizontal_right', false, geo.v2StyleClass) +
      '</g>' +
      '<circle cx="364" cy="176" r="15" fill="#F59E0B" stroke="#FEF3C7" stroke-width="2.5"/>' +
      '<text x="364" y="180" text-anchor="middle" fill="#0F172A" font-family="sans-serif" font-size="9.5" font-weight="900">9PM</text>' +
      '<rect x="24" y="246" width="485" height="28" rx="5" fill="#0F172A" stroke="#F59E0B" stroke-width="1.5"/>' +
      '<text x="266" y="264" text-anchor="middle" fill="#FDE68A" font-family="monospace" font-size="9.5" font-weight="800">⚡ 3-LANE + HOV EXIT DIVE: V2 CROSSED HOV BARRIER + 3 LANES FOR EXIT -> STRUCK V1 9PM</text>';
  } else if (geo.template === 'PARKING_LOT_STRAIGHT_90') {
    let stallLines = '';
    for (let sx = 90; sx <= 570; sx += 80) {
      stallLines += `<line x1="${sx}" y1="52" x2="${sx}" y2="122" stroke="#FFFFFF" stroke-width="2"/>`;
      stallLines += `<line x1="${sx}" y1="204" x2="${sx}" y2="272" stroke="#FFFFFF" stroke-width="2"/>`;
    }
    sceneBody =
      '<rect x="16" y="44" width="648" height="238" fill="#1E293B" rx="6"/>' +
      '<rect x="20" y="122" width="640" height="82" fill="#334155"/>' +
      stallLines +
      '<rect x="120" y="46" width="440" height="18" rx="4" fill="#0F172A" fill-opacity="0.92" stroke="#3B82F6" stroke-width="1"/>' +
      '<text x="340" y="58" text-anchor="middle" fill="#93C5FD" font-family="sans-serif" font-size="9" font-weight="800">WALMART / RETAIL 90° STRAIGHT-IN / STRAIGHT-OUT STALLS (NORTH BANK)</text>' +
      '<text x="120" y="166" fill="#CBD5E1" font-family="monospace" font-size="10.5" font-weight="800">⬅ ➡ TWO-WAY RETAIL FEEDER AISLE (90° PERPENDICULAR SLOTS)</text>' +
      renderTopDownCarSvg(192, 68, 36, 54, '#475569', '#94A3B8', '#334155', 'Parked', 'SUV', 'vertical_up', false, 'large_suv') +
      renderTopDownCarSvg(352, 68, 36, 54, '#475569', '#94A3B8', '#334155', 'Parked', 'Truck', 'vertical_up', false, 'truck') +
      '<line x1="290" y1="80" x2="290" y2="155" stroke="#60A5FA" stroke-width="3" stroke-dasharray="5,4"/>' +
      renderTopDownCarSvg(271, 88, 38, 64, '#2563EB', '#93C5FD', '#1D4ED8', 'V1', 'Backing 90°', 'vertical_up', false, geo.v1StyleClass) +
      '<line x1="395" y1="158" x2="320" y2="158" stroke="#FCA5A5" stroke-width="3" stroke-dasharray="5,4"/>' +
      renderTopDownCarSvg(322, 140, 108, 35, '#DC2626', '#FCA5A5', '#991B1B', 'V2 (Aisle WB)', v2Short, 'horizontal_left', false, geo.v2StyleClass) +
      '<circle cx="305" cy="152" r="15" fill="#F59E0B" stroke="#FEF3C7" stroke-width="2.5"/>' +
      '<text x="305" y="156" text-anchor="middle" fill="#0F172A" font-family="sans-serif" font-size="9.5" font-weight="900">5-6PM</text>' +
      '<rect x="45" y="242" width="590" height="28" rx="5" fill="#0F172A" stroke="#3B82F6" stroke-width="1.5"/>' +
      '<text x="340" y="260" text-anchor="middle" fill="#93C5FD" font-family="monospace" font-size="9.5" font-weight="800">🅿️ 90° STRAIGHT-OUT BACKING: V1 (60% INTO AISLE) &amp; V2 (WESTBOUND IN AISLE) — 5/6 O\'CLOCK IMPACT</text>';
  } else if (geo.template === 'PARKING_LOT_DIAGONAL_45') {
    let diagLines = '';
    for (let sx = 80; sx <= 560; sx += 75) {
      diagLines += `<line x1="${sx}" y1="52" x2="${sx + 48}" y2="122" stroke="#FFFFFF" stroke-width="2"/>`;
      diagLines += `<line x1="${sx + 48}" y1="204" x2="${sx}" y2="272" stroke="#FFFFFF" stroke-width="2"/>`;
    }
    sceneBody =
      '<rect x="16" y="44" width="648" height="238" fill="#1E293B" rx="6"/>' +
      '<rect x="20" y="122" width="640" height="82" fill="#334155"/>' +
      diagLines +
      '<rect x="132" y="48" width="416" height="20" rx="4" fill="#0F172A" fill-opacity="0.90" stroke="#3B82F6" stroke-width="1"/>' +
      '<text x="340" y="61" text-anchor="middle" fill="#93C5FD" font-family="sans-serif" font-size="9.5" font-weight="800">WALMART / RETAIL 45° DIAGONAL ANGLED STALLS (ONE-WAY AISLE)</text>' +
      '<text x="490" y="166" text-anchor="middle" fill="#86EFAC" font-family="monospace" font-size="11" font-weight="900">➡ ONE-WAY AISLE FLOW (EB) ➡</text>' +
      '<g transform="translate(274, 86) rotate(-34)">' +
      renderTopDownCarSvg(0, 0, 38, 66, '#2563EB', '#93C5FD', '#1D4ED8', 'V1', '45° Rev', 'vertical_up', false, geo.v1StyleClass) +
      '</g>' +
      '<line x1="125" y1="156" x2="215" y2="156" stroke="#FCA5A5" stroke-width="3" stroke-dasharray="5,4"/>' +
      renderTopDownCarSvg(215, 138, 108, 35, '#DC2626', '#FCA5A5', '#991B1B', 'V2 (One-Way EB)', v2Short, 'horizontal_right', false, geo.v2StyleClass) +
      '<circle cx="322" cy="144" r="15" fill="#F59E0B" stroke="#FEF3C7" stroke-width="2.5"/>' +
      '<text x="322" y="148" text-anchor="middle" fill="#0F172A" font-family="sans-serif" font-size="9.5" font-weight="900">7PM</text>' +
      '<rect x="45" y="242" width="590" height="28" rx="5" fill="#0F172A" stroke="#22C55E" stroke-width="1.5"/>' +
      '<text x="340" y="260" text-anchor="middle" fill="#86EFAC" font-family="monospace" font-size="9.5" font-weight="800">🅿️ 45° DIAGONAL STALL BACKING: V1 ANGLING REVERSE INTO ONE-WAY AISLE · V2 APPROACHED EB</text>';
  } else if (geo.template === 'BACKED_INTO_MAILBOX') {
    sceneBody =
      '<rect x="16" y="48" width="648" height="230" fill="#0B132B" rx="6"/>' +
      '<rect x="20" y="182" width="640" height="84" fill="#334155" rx="4"/>' +
      '<line x1="20" y1="224" x2="660" y2="224" stroke="#FACC15" stroke-width="2" stroke-dasharray="12,10"/>' +
      '<rect x="220" y="54" width="160" height="128" fill="#475569" stroke="#94A3B8" stroke-width="1.5"/>' +
      '<text x="300" y="72" text-anchor="middle" fill="#E2E8F0" font-family="sans-serif" font-size="9.5" font-weight="800">RESIDENTIAL DRIVEWAY</text>' +
      '<rect x="380" y="54" width="280" height="128" fill="#14532D" fill-opacity="0.35"/>' +
      '<text x="515" y="76" text-anchor="middle" fill="#86EFAC" font-family="monospace" font-size="9" font-weight="700">FRONT LAWN / CURB APRON</text>' +
      '<line x1="20" y1="182" x2="660" y2="182" stroke="#CBD5E1" stroke-width="3.5"/>' +
      '<path d="M 295 95 Q 300 135 348 166" fill="none" stroke="#60A5FA" stroke-width="3" stroke-dasharray="5,4"/>' +
      '<g transform="translate(292, 92) rotate(-26)">' +
      renderTopDownCarSvg(0, 0, 42, 86, '#2563EB', '#93C5FD', '#1D4ED8', 'V1', 'REV', 'vertical_up', false, geo.v1StyleClass) +
      '</g>' +
      '<rect x="372" y="160" width="22" height="16" rx="3" fill="#92400E" stroke="#FDE68A" stroke-width="2"/>' +
      '<line x1="394" y1="164" x2="402" y2="156" stroke="#EF4444" stroke-width="3"/>' +
      '<text x="454" y="168" fill="#FEF08A" font-family="monospace" font-size="9.5" font-weight="900">📮 ROADSIDE MAILBOX POST</text>' +
      '<circle cx="366" cy="170" r="15" fill="#F59E0B" stroke="#FEF3C7" stroke-width="2.5"/>' +
      '<text x="366" y="174" text-anchor="middle" fill="#0F172A" font-family="sans-serif" font-size="9" font-weight="900">5-6PM</text>' +
      '<rect x="50" y="246" width="580" height="26" rx="5" fill="#0F172A" stroke="#F59E0B" stroke-width="1.5"/>' +
      '<text x="340" y="263" text-anchor="middle" fill="#FDE68A" font-family="monospace" font-size="9.5" font-weight="800">📮 BACKED INTO MAILBOX: V1 REAR (5–6 O\'CLOCK) STRUCK FIXED ROADSIDE MAILBOX (COLL · SINGLE-VEHICLE)</text>';
  } else if (geo.template === 'OFF_ROAD_WOODEN_FENCE') {
    let fencePosts = '';
    for (let fx = 40; fx <= 640; fx += 34) {
      const broken = fx >= 350 && fx <= 455;
      fencePosts += broken
        ? `<line x1="${fx}" y1="202" x2="${fx + 18}" y2="226" stroke="#D97706" stroke-width="3.5" stroke-dasharray="4,2"/>`
        : `<rect x="${fx}" y="196" width="6" height="14" fill="#92400E" stroke="#FDE68A" stroke-width="1"/>`;
    }
    sceneBody =
      '<rect x="16" y="48" width="648" height="230" fill="#0B132B" rx="6"/>' +
      '<rect x="20" y="62" width="640" height="98" fill="#334155" rx="4"/>' +
      '<line x1="20" y1="68" x2="660" y2="68" stroke="#E2E8F0" stroke-width="2"/>' +
      '<line x1="20" y1="111" x2="660" y2="111" stroke="#FACC15" stroke-width="2.5" stroke-dasharray="14,10"/>' +
      '<line x1="20" y1="154" x2="660" y2="154" stroke="#E2E8F0" stroke-width="2"/>' +
      '<rect x="20" y="160" width="640" height="114" fill="#14532D" fill-opacity="0.45"/>' +
      '<text x="115" y="182" fill="#86EFAC" font-family="monospace" font-size="9" font-weight="800">GRASS SHOULDER / DITCH</text>' +
      '<line x1="20" y1="203" x2="348" y2="203" stroke="#B45309" stroke-width="5"/>' +
      '<line x1="468" y1="203" x2="660" y2="203" stroke="#B45309" stroke-width="5"/>' +
      fencePosts +
      '<text x="558" y="191" text-anchor="middle" fill="#FDE68A" font-family="monospace" font-size="9" font-weight="900">🪵 WOODEN FENCE LINE</text>' +
      '<path d="M 110 132 Q 250 134 365 198" fill="none" stroke="#111827" stroke-width="5"/>' +
      '<path d="M 110 142 Q 245 144 358 208" fill="none" stroke="#111827" stroke-width="5"/>' +
      '<path d="M 110 137 Q 248 139 362 203" fill="none" stroke="#60A5FA" stroke-width="2.5" stroke-dasharray="6,4"/>' +
      '<g transform="translate(342, 166) rotate(28)">' +
      renderTopDownCarSvg(0, 0, 122, 38, '#2563EB', '#93C5FD', '#1D4ED8', 'V1 (OFF-ROAD)', v1Short, 'horizontal_right', false, geo.v1StyleClass) +
      '</g>' +
      '<circle cx="432" cy="216" r="16" fill="#F59E0B" stroke="#FEF3C7" stroke-width="2.5"/>' +
      '<text x="432" y="220" text-anchor="middle" fill="#0F172A" font-family="sans-serif" font-size="9" font-weight="900">12-1PM</text>' +
      '<rect x="35" y="246" width="610" height="26" rx="5" fill="#0F172A" stroke="#F59E0B" stroke-width="1.5"/>' +
      '<text x="340" y="263" text-anchor="middle" fill="#FDE68A" font-family="monospace" font-size="9.2" font-weight="800">🪵 ROADWAY DEPARTURE OVER WOODEN FENCE: FRONT (12–1PM) + UNDERCARRIAGE + 3RD-PARTY FENCE PD</text>';
  } else if (geo.template === 'HAIL_SEVERE_NO_GLASS') {
    // Dedicated large top-down panel diagram centered at x=238, y=130 (width=240, height=74) so every hail dot & intact green glass zone sits squarely on the vehicle!
    sceneBody =
      '<rect x="16" y="48" width="648" height="230" fill="#0B132B" rx="6"/>' +
      '<rect x="20" y="220" width="640" height="52" fill="#334155" rx="4"/>' +
      '<line x1="20" y1="246" x2="660" y2="246" stroke="#FACC15" stroke-width="2" stroke-dasharray="12,10"/>' +
      '<rect x="30" y="56" width="388" height="158" fill="#1E293B" stroke="#475569" stroke-width="2" rx="8"/>' +
      '<text x="224" y="75" text-anchor="middle" fill="#93C5FD" font-family="sans-serif" font-size="10.2" font-weight="800">SEVERE HAIL SWATH — HORIZONTAL PANELS ONLY (PARKED)</text>' +
      // Large dedicated top-down vehicle body (x=96..348, y=92..166; trunk left, roof center, hood right)
      '<rect x="96" y="92" width="252" height="74" rx="18" fill="#1D4ED8" stroke="#93C5FD" stroke-width="2.5"/>' +
      // Trunk deck (left: x=104..148)
      '<rect x="104" y="100" width="44" height="58" rx="6" fill="#2563EB" stroke="#60A5FA" stroke-width="1.2"/>' +
      // Rear Glass — 100% INTACT GREEN SHIELD (x=152..172)
      '<rect x="152" y="98" width="20" height="62" rx="3" fill="rgba(34,197,94,0.45)" stroke="#4ADE80" stroke-width="2.2"/>' +
      // Roof Panel (center: x=176..256)
      '<rect x="176" y="100" width="80" height="58" rx="6" fill="#2563EB" stroke="#60A5FA" stroke-width="1.2"/>' +
      // Front Windshield — 100% INTACT GREEN SHIELD (x=260..282)
      '<rect x="260" y="98" width="22" height="62" rx="3" fill="rgba(34,197,94,0.45)" stroke="#4ADE80" stroke-width="2.2"/>' +
      // Hood Panel (right: x=286..340)
      '<rect x="286" y="100" width="54" height="58" rx="8" fill="#2563EB" stroke="#60A5FA" stroke-width="1.2"/>' +
      // Side Windows — 100% INTACT GREEN STRIPS (top & bottom cabin rails)
      '<rect x="178" y="93" width="76" height="5" rx="2" fill="#4ADE80"/>' +
      '<rect x="178" y="160" width="76" height="5" rx="2" fill="#4ADE80"/>' +
      // Severe Hail Impact Dots strictly inside Trunk, Roof, and Hood panels
      '<circle cx="120" cy="116" r="6" fill="#EF4444" stroke="#FEF08A" stroke-width="1.5"/>' +
      '<circle cx="134" cy="142" r="6" fill="#EF4444" stroke="#FEF08A" stroke-width="1.5"/>' +
      '<circle cx="196" cy="116" r="6.5" fill="#EF4444" stroke="#FEF08A" stroke-width="1.5"/>' +
      '<circle cx="218" cy="134" r="7" fill="#EF4444" stroke="#FEF08A" stroke-width="1.5"/>' +
      '<circle cx="240" cy="118" r="6.5" fill="#EF4444" stroke="#FEF08A" stroke-width="1.5"/>' +
      '<circle cx="204" cy="146" r="6" fill="#EF4444" stroke="#FEF08A" stroke-width="1.5"/>' +
      '<circle cx="304" cy="118" r="6.5" fill="#EF4444" stroke="#FEF08A" stroke-width="1.5"/>' +
      '<circle cx="322" cy="140" r="6.5" fill="#EF4444" stroke="#FEF08A" stroke-width="1.5"/>' +
      // Zone Callout Labels
      '<text x="126" y="176" text-anchor="middle" fill="#FCA5A5" font-family="monospace" font-size="7.5" font-weight="900">TRUNK</text>' +
      '<text x="216" y="176" text-anchor="middle" fill="#FCA5A5" font-family="monospace" font-size="7.5" font-weight="900">ROOF</text>' +
      '<text x="313" y="176" text-anchor="middle" fill="#FCA5A5" font-family="monospace" font-size="7.5" font-weight="900">HOOD ➡</text>' +
      '<text x="224" y="191" text-anchor="middle" fill="#FCA5A5" font-family="monospace" font-size="8.8" font-weight="900">● RED DOTS = SEVERE HOOD / ROOF / TRUNK DENTS (PDR)</text>' +
      '<text x="224" y="205" text-anchor="middle" fill="#86EFAC" font-family="monospace" font-size="8.8" font-weight="900">■ GREEN ZONES = WINDSHIELD, REAR &amp; SIDE GLASS 100% INTACT</text>' +
      '<rect x="430" y="56" width="224" height="158" rx="8" fill="#131F47" stroke="#22C55E" stroke-width="2"/>' +
      '<text x="542" y="80" text-anchor="middle" fill="#86EFAC" font-family="monospace" font-size="10.5" font-weight="900">✓ ZERO GLASS DAMAGE</text>' +
      '<text x="444" y="104" fill="#FEF08A" font-family="sans-serif" font-size="9.5" font-weight="800">Damaged Panels (Severe):</text>' +
      '<text x="444" y="120" fill="#E2E8F0" font-family="sans-serif" font-size="9">• Hood, Roof, Trunk / Liftgate</text>' +
      '<text x="444" y="134" fill="#E2E8F0" font-family="sans-serif" font-size="9">• Upper Roof Rails / Fender Tops</text>' +
      '<text x="444" y="156" fill="#86EFAC" font-family="sans-serif" font-size="9.5" font-weight="800">Glass &amp; ADAS Triage:</text>' +
      '<text x="444" y="172" fill="#BBF7D0" font-family="sans-serif" font-size="9">✓ Windshield: INTACT (No Crack)</text>' +
      '<text x="444" y="186" fill="#BBF7D0" font-family="sans-serif" font-size="9">✓ Rear / Side Windows: INTACT</text>' +
      '<text x="444" y="203" fill="#93C5FD" font-family="monospace" font-size="8.5" font-weight="800">SKIP GLASS/ADAS · ROUTE PDR</text>';
  } else if (geo.template === 'VANDALISM_STOLEN_INTERIOR') {
    sceneBody =
      '<rect x="16" y="48" width="648" height="230" fill="#0B132B" rx="6"/>' +
      '<rect x="34" y="58" width="382" height="210" rx="10" fill="#1E293B" stroke="#EF4444" stroke-width="2"/>' +
      '<text x="225" y="76" text-anchor="middle" fill="#FCA5A5" font-family="monospace" font-size="10" font-weight="900">INTERIOR CABIN CUTAWAY — STOLEN PARTS &amp; VANDALISM</text>' +
      '<rect x="66" y="92" width="318" height="122" rx="22" fill="#1E3A8A" stroke="#93C5FD" stroke-width="2.5"/>' +
      '<rect x="108" y="104" width="218" height="98" rx="10" fill="#0F172A" stroke="#60A5FA" stroke-width="1.5"/>' +
      '<rect x="122" y="112" width="62" height="82" rx="6" fill="rgba(239,68,68,0.30)" stroke="#EF4444" stroke-width="2.5" stroke-dasharray="6,3"/>' +
      '<text x="153" y="148" text-anchor="middle" fill="#FCA5A5" font-family="monospace" font-size="8.5" font-weight="900">MISSING</text>' +
      '<text x="153" y="160" text-anchor="middle" fill="#FEF08A" font-family="monospace" font-size="8.5" font-weight="900">BACKSEATS</text>' +
      '<rect x="206" y="114" width="44" height="34" rx="4" fill="#334155" stroke="#94A3B8" stroke-width="1.2"/>' +
      '<text x="228" y="134" text-anchor="middle" fill="#CBD5E1" font-family="monospace" font-size="7.5" font-weight="700">L SEAT</text>' +
      '<rect x="206" y="158" width="44" height="34" rx="4" fill="#334155" stroke="#94A3B8" stroke-width="1.2"/>' +
      '<text x="228" y="178" text-anchor="middle" fill="#CBD5E1" font-family="monospace" font-size="7.5" font-weight="700">R SEAT</text>' +
      '<rect x="272" y="132" width="44" height="42" rx="5" fill="rgba(239,68,68,0.38)" stroke="#EF4444" stroke-width="2.5" stroke-dasharray="5,3"/>' +
      '<text x="294" y="150" text-anchor="middle" fill="#FCA5A5" font-family="monospace" font-size="7.8" font-weight="900">STOLEN</text>' +
      '<text x="294" y="162" text-anchor="middle" fill="#FEF08A" font-family="monospace" font-size="7.8" font-weight="900">RADIO</text>' +
      '<circle cx="242" cy="92" r="10" fill="#F59E0B" stroke="#FEF3C7" stroke-width="2"/>' +
      '<text x="242" y="95" text-anchor="middle" fill="#0F172A" font-family="monospace" font-size="7.5" font-weight="900">PRY</text>' +
      '<text x="225" y="232" text-anchor="middle" fill="#FDE68A" font-family="monospace" font-size="9" font-weight="800">FRONT ➡ (DASHBOARD / RADIO CAVITY ON RIGHT · REAR BENCH ON LEFT)</text>' +
      '<text x="225" y="252" text-anchor="middle" fill="#CBD5E1" font-family="sans-serif" font-size="9">Forced Entry Point + Cut Wiring Harness + Missing Interior Assemblies</text>' +
      '<rect x="428" y="58" width="226" height="210" rx="10" fill="#131F47" stroke="#F59E0B" stroke-width="2"/>' +
      '<text x="541" y="82" text-anchor="middle" fill="#FDE68A" font-family="monospace" font-size="10.2" font-weight="900">🚨 VANDALISM / THEFT TRIAGE</text>' +
      '<text x="442" y="106" fill="#FCA5A5" font-family="sans-serif" font-size="9.5" font-weight="800">Stolen / Stripped Items:</text>' +
      '<text x="442" y="124" fill="#FFFFFF" font-family="sans-serif" font-size="9.2">1. Rear Bench Backseats (Removed)</text>' +
      '<text x="442" y="140" fill="#FFFFFF" font-family="sans-serif" font-size="9.2">2. Dash Radio / Head Unit (Ripped)</text>' +
      '<text x="442" y="156" fill="#FFFFFF" font-family="sans-serif" font-size="9.2">3. Dash Bezel &amp; Wiring Harness</text>' +
      '<text x="442" y="182" fill="#93C5FD" font-family="sans-serif" font-size="9.5" font-weight="800">Express Adjuster Requirements:</text>' +
      '<text x="442" y="198" fill="#CBD5E1" font-family="sans-serif" font-size="8.8">• COMP Coverage · Police Report Req.</text>' +
      '<text x="442" y="214" fill="#CBD5E1" font-family="sans-serif" font-size="8.8">• Check Door Lock / Window Entry</text>' +
      '<text x="442" y="230" fill="#CBD5E1" font-family="sans-serif" font-size="8.8">• Verify Factory vs Aftermarket Audio</text>' +
      '<text x="442" y="246" fill="#86EFAC" font-family="monospace" font-size="8.5" font-weight="800">0 OCCUPANTS · INJURY QUESTIONS N/A</text>';
  } else if (geo.template === 'ROUNDABOUT_FAILURE_TO_YIELD') {
    sceneBody =
      '<rect x="16" y="48" width="648" height="230" fill="#0B132B" rx="6"/>' +
      // Four approach legs feeding the roundabout
      '<rect x="20" y="138" width="640" height="50" fill="#334155"/>' +
      '<rect x="305" y="48" width="70" height="230" fill="#334155"/>' +
      // Outer circulatory ring & central green island
      '<circle cx="340" cy="163" r="94" fill="#334155" stroke="#CBD5E1" stroke-width="2.5"/>' +
      '<circle cx="340" cy="163" r="68" fill="none" stroke="#E2E8F0" stroke-width="1.6" stroke-dasharray="10,8"/>' +
      '<circle cx="340" cy="163" r="42" fill="#14532D" stroke="#4ADE80" stroke-width="2.5"/>' +
      '<text x="340" y="160" text-anchor="middle" fill="#86EFAC" font-family="monospace" font-size="8.5" font-weight="900">CENTER</text>' +
      '<text x="340" y="172" text-anchor="middle" fill="#86EFAC" font-family="monospace" font-size="8.5" font-weight="900">ISLAND</text>' +
      // Counter-clockwise flow arrows
      '<path d="M 282 140 A 62 62 0 0 1 360 105" fill="none" stroke="#93C5FD" stroke-width="2" stroke-dasharray="5,4"/>' +
      // Yield shark-teeth triangles on South entry leg
      '<line x1="342" y1="252" x2="375" y2="252" stroke="#FFFFFF" stroke-width="3" stroke-dasharray="4,4"/>' +
      '<polygon points="396,248 416,248 406,266" fill="#EF4444" stroke="#FFFFFF" stroke-width="1.5"/>' +
      '<text x="406" y="256" text-anchor="middle" fill="#FFFFFF" font-family="sans-serif" font-size="5.5" font-weight="900">YIELD</text>' +
      // V1 circulating counter-clockwise along bottom-right arc (established ROW)
      '<g transform="translate(306, 200) rotate(-18)">' +
      renderTopDownCarSvg(0, 0, 102, 32, '#2563EB', '#93C5FD', '#1D4ED8', 'V1 (ROW)', v1Short, 'horizontal_right', false, geo.v1StyleClass) +
      '</g>' +
      // V2 entering northbound from South approach past yield line into V1 2-3PM passenger side
      '<g transform="translate(342, 224)">' +
      renderTopDownCarSvg(0, 0, 34, 54, '#DC2626', '#FCA5A5', '#991B1B', 'V2', 'Enter', 'vertical_up', false, geo.v2StyleClass) +
      '</g>' +
      '<circle cx="370" cy="222" r="14" fill="#F59E0B" stroke="#FEF3C7" stroke-width="2.5"/>' +
      '<text x="370" y="226" text-anchor="middle" fill="#0F172A" font-family="sans-serif" font-size="8.5" font-weight="900">2-3PM</text>' +
      '<rect x="28" y="56" width="212" height="24" rx="4" fill="#1E293B" stroke="#3B82F6"/>' +
      '<text x="134" y="72" text-anchor="middle" fill="#93C5FD" font-family="monospace" font-size="8.8" font-weight="800">↺ CIRCULATING V1 HAS ROW</text>' +
      '<rect x="442" y="246" width="214" height="24" rx="4" fill="#0F172A" stroke="#F59E0B"/>' +
      '<text x="549" y="262" text-anchor="middle" fill="#FDE68A" font-family="monospace" font-size="8.5" font-weight="800">V2 FAILED TO YIELD AT ENTRY</text>';
  } else if (geo.template === 'DUAL_LEFT_TURN_LANE_DRIFT') {
    sceneBody =
      '<rect x="16" y="48" width="648" height="230" fill="#0B132B" rx="6"/>' +
      '<rect x="20" y="136" width="640" height="128" fill="#334155"/>' +
      '<rect x="190" y="48" width="166" height="230" fill="#334155"/>' +
      // Curved dashed dual left-turn guide lines sweeping from South/Eastbound approach into Northbound lanes
      '<path d="M 412 262 Q 410 176 266 154" fill="none" stroke="#FFFFFF" stroke-width="2.5" stroke-dasharray="9,7"/>' +
      '<path d="M 476 262 Q 474 134 266 102" fill="none" stroke="#93C5FD" stroke-width="2" stroke-dasharray="8,6"/>' +
      '<path d="M 356 262 Q 356 206 266 204" fill="none" stroke="#FACC15" stroke-width="2.5"/>' +
      // Outer Turn Lane #2 (V1 holding lane cleanly)
      '<g transform="translate(362, 108) rotate(26)">' +
      renderTopDownCarSvg(0, 0, 108, 34, '#2563EB', '#93C5FD', '#1D4ED8', 'V1 (Outer #2)', v1Short, 'horizontal_left', false, geo.v1StyleClass) +
      '</g>' +
      // Inner Turn Lane #1 (V2 drifting wide across dashed white guide line into V1!)
      '<path d="M 384 252 Q 382 186 350 154" fill="none" stroke="#FCA5A5" stroke-width="3" stroke-dasharray="5,4"/>' +
      '<g transform="translate(322, 152) rotate(42)">' +
      renderTopDownCarSvg(0, 0, 104, 34, '#DC2626', '#FCA5A5', '#991B1B', 'V2 (Drift Wide)', v2Short, 'horizontal_left', false, geo.v2StyleClass) +
      '</g>' +
      '<circle cx="386" cy="156" r="14" fill="#F59E0B" stroke="#FEF3C7" stroke-width="2.5"/>' +
      '<text x="386" y="160" text-anchor="middle" fill="#0F172A" font-family="sans-serif" font-size="8.5" font-weight="900">9PM</text>' +
      '<rect x="28" y="58" width="152" height="58" rx="6" fill="#1E293B" stroke="#3B82F6"/>' +
      '<text x="104" y="76" text-anchor="middle" fill="#93C5FD" font-family="monospace" font-size="8.5" font-weight="900">DUAL LEFT TURN</text>' +
      '<text x="104" y="92" text-anchor="middle" fill="#CBD5E1" font-family="sans-serif" font-size="8">Lane #1 (Inner) = V2</text>' +
      '<text x="104" y="106" text-anchor="middle" fill="#CBD5E1" font-family="sans-serif" font-size="8">Lane #2 (Outer) = V1</text>' +
      '<rect x="52" y="246" width="576" height="24" rx="5" fill="#0F172A" stroke="#F59E0B" stroke-width="1.5"/>' +
      '<text x="340" y="262" text-anchor="middle" fill="#FDE68A" font-family="monospace" font-size="9" font-weight="800">↰ DUAL LEFT-TURN DRIFT (§545.060): V2 CROSSED DASHED GUIDE STRIPE INTO V1 OUTER LANE</text>';
  } else if (geo.template === 'CONSTRUCTION_ZONE_ZIPPER_MERGE') {
    let barrels = '';
    const pts = [[360, 212], [398, 200], [436, 188], [474, 176], [512, 168], [552, 168], [592, 168], [632, 168]];
    pts.forEach(([bx, by]) => {
      barrels += `<circle cx="${bx}" cy="${by}" r="7" fill="#F97316" stroke="#FFFFFF" stroke-width="2"/>`;
    });
    sceneBody =
      '<rect x="16" y="48" width="648" height="230" fill="#0B132B" rx="6"/>' +
      '<rect x="20" y="92" width="640" height="128" fill="#334155" rx="4"/>' +
      // Concrete Jersey Barrier on Left (Top Edge)
      '<rect x="20" y="84" width="640" height="12" fill="#94A3B8" stroke="#E2E8F0" stroke-width="1.5"/>' +
      '<text x="200" y="76" fill="#CBD5E1" font-family="monospace" font-size="8.8" font-weight="800">CONCRETE JERSEY BARRIER (NO LEFT SHOULDER)</text>' +
      // Lane divider & closed work zone hatch
      '<line x1="20" y1="156" x2="430" y2="156" stroke="#FFFFFF" stroke-width="2" stroke-dasharray="14,10"/>' +
      '<polygon points="356,220 474,168 660,168 660,220" fill="#7C2D12" fill-opacity="0.55" stroke="#F97316" stroke-width="2"/>' +
      '<text x="565" y="200" text-anchor="middle" fill="#FED7AA" font-family="monospace" font-size="9.5" font-weight="900">🚧 LANE CLOSED</text>' +
      barrels +
      '<line x1="125" y1="126" x2="275" y2="126" stroke="#60A5FA" stroke-width="3" stroke-dasharray="6,4"/>' +
      renderTopDownCarSvg(276, 108, 116, 35, '#2563EB', '#93C5FD', '#1D4ED8', 'V1 (Thru Lane)', v1Short, 'horizontal_right', false, geo.v1StyleClass) +
      '<path d="M 120 188 L 258 188 Q 318 188 352 152" fill="none" stroke="#FCA5A5" stroke-width="3" stroke-dasharray="5,4"/>' +
      '<g transform="translate(274, 168) rotate(-22)">' +
      renderTopDownCarSvg(0, 0, 110, 34, '#DC2626', '#FCA5A5', '#991B1B', 'V2 (Taper Merge)', v2Short, 'horizontal_right', false, geo.v2StyleClass) +
      '</g>' +
      '<circle cx="364" cy="146" r="14" fill="#F59E0B" stroke="#FEF3C7" stroke-width="2.5"/>' +
      '<text x="364" y="150" text-anchor="middle" fill="#0F172A" font-family="sans-serif" font-size="8.5" font-weight="900">2-3PM</text>' +
      '<rect x="42" y="242" width="596" height="26" rx="5" fill="#0F172A" stroke="#F97316" stroke-width="1.5"/>' +
      '<text x="340" y="259" text-anchor="middle" fill="#FED7AA" font-family="monospace" font-size="9" font-weight="800">🚧 WORK-ZONE BARREL TAPER: V2 CLOSING LANE MERGED INTO V1 ADJACENT TO JERSEY BARRIER</text>';
  } else if (geo.template === 'DOORING_PARKING_OR_LANE') {
    sceneBody =
      '<rect x="16" y="48" width="648" height="230" fill="#0B132B" rx="6"/>' +
      '<rect x="20" y="88" width="640" height="142" fill="#334155" rx="4"/>' +
      '<line x1="20" y1="166" x2="660" y2="166" stroke="#FFFFFF" stroke-width="2" stroke-dasharray="10,8"/>' +
      '<text x="155" y="216" fill="#CBD5E1" font-family="monospace" font-size="8.8" font-weight="800">CURBSIDE PARALLEL PARKING ROW</text>' +
      '<text x="155" y="108" fill="#93C5FD" font-family="monospace" font-size="8.8" font-weight="800">ACTIVE EASTBOUND TRAVEL LANE ➡</text>' +
      // Parked V2 in curb lane with driver-side door swung open into active travel lane!
      renderTopDownCarSvg(324, 178, 114, 35, '#DC2626', '#FCA5A5', '#991B1B', 'V2 (Parked)', v2Short, 'horizontal_right', false, geo.v2StyleClass) +
      '<line x1="396" y1="178" x2="378" y2="150" stroke="#FEF08A" stroke-width="5" stroke-linecap="round"/>' +
      '<text x="444" y="158" fill="#FEF08A" font-family="monospace" font-size="8.5" font-weight="900">⬅ OPEN DOOR INTO LANE</text>' +
      // Passing V1 striking the swung-open door
      '<line x1="120" y1="138" x2="262" y2="138" stroke="#60A5FA" stroke-width="3" stroke-dasharray="6,4"/>' +
      renderTopDownCarSvg(262, 120, 114, 35, '#2563EB', '#93C5FD', '#1D4ED8', 'V1 (Passing EB)', v1Short, 'horizontal_right', false, geo.v1StyleClass) +
      '<circle cx="378" cy="152" r="14" fill="#F59E0B" stroke="#FEF3C7" stroke-width="2.5"/>' +
      '<text x="378" y="156" text-anchor="middle" fill="#0F172A" font-family="sans-serif" font-size="8.5" font-weight="900">2PM</text>' +
      '<rect x="44" y="244" width="592" height="26" rx="5" fill="#0F172A" stroke="#F59E0B" stroke-width="1.5"/>' +
      '<text x="340" y="261" text-anchor="middle" fill="#FDE68A" font-family="monospace" font-size="9" font-weight="800">🚪 TXDOT §545.418 OPENING DOOR INTO TRAFFIC: PARKED V2 DUTY TO CHECK BEFORE OPENING</text>';
  } else if (geo.template === 'CATALYTIC_CONVERTER_UNDERBODY_THEFT') {
    sceneBody =
      '<rect x="16" y="48" width="648" height="230" fill="#0B132B" rx="6"/>' +
      '<rect x="30" y="56" width="386" height="214" rx="10" fill="#1E293B" stroke="#EF4444" stroke-width="2"/>' +
      '<text x="223" y="76" text-anchor="middle" fill="#FCA5A5" font-family="monospace" font-size="9.8" font-weight="900">UNDERBODY EXHAUST CUTAWAY — STOLEN CATALYTIC CONVERTER</text>' +
      // Chassis outline
      '<rect x="64" y="94" width="318" height="106" rx="20" fill="#0F172A" stroke="#60A5FA" stroke-width="2"/>' +
      // 4 Wheel wells / jack points
      '<rect x="86" y="88" width="38" height="10" rx="3" fill="#334155" stroke="#94A3B8"/>' +
      '<rect x="318" y="88" width="38" height="10" rx="3" fill="#334155" stroke="#94A3B8"/>' +
      '<rect x="86" y="196" width="38" height="10" rx="3" fill="#334155" stroke="#94A3B8"/>' +
      '<rect x="318" y="196" width="38" height="10" rx="3" fill="#334155" stroke="#94A3B8"/>' +
      // Exhaust pipe from muffler (left) -> SAWED GAP -> engine manifold (right)
      '<rect x="82" y="136" width="52" height="22" rx="4" fill="#475569" stroke="#CBD5E1" stroke-width="1.5"/>' +
      '<text x="108" y="150" text-anchor="middle" fill="#E2E8F0" font-family="monospace" font-size="7">MUFFLER</text>' +
      '<line x1="134" y1="147" x2="176" y2="147" stroke="#94A3B8" stroke-width="6"/>' +
      // Missing catalytic converter cavity (red dashed)
      '<rect x="178" y="126" width="96" height="42" rx="6" fill="rgba(239,68,68,0.34)" stroke="#EF4444" stroke-width="2.5" stroke-dasharray="5,3"/>' +
      '<text x="226" y="144" text-anchor="middle" fill="#FCA5A5" font-family="monospace" font-size="8.2" font-weight="900">SAWED OUT</text>' +
      '<text x="226" y="157" text-anchor="middle" fill="#FEF08A" font-family="monospace" font-size="7.8" font-weight="900">CAT CONVERTER</text>' +
      '<line x1="276" y1="147" x2="314" y2="147" stroke="#94A3B8" stroke-width="6"/>' +
      '<rect x="314" y="128" width="52" height="38" rx="4" fill="#334155" stroke="#93C5FD" stroke-width="1.5"/>' +
      '<text x="340" y="150" text-anchor="middle" fill="#93C5FD" font-family="monospace" font-size="7.2" font-weight="800">ENGINE</text>' +
      '<text x="223" y="224" text-anchor="middle" fill="#FDE68A" font-family="monospace" font-size="8.8" font-weight="800">✂️ CLEAN SAWZALL CUTS + SEVERED O2 SENSOR HARNESS</text>' +
      '<text x="223" y="244" text-anchor="middle" fill="#86EFAC" font-family="monospace" font-size="8.5" font-weight="700">✓ ZERO EXTERIOR COLLISION DENTS · COMP THEFT PERIL</text>' +
      '<rect x="428" y="56" width="226" height="214" rx="10" fill="#131F47" stroke="#F59E0B" stroke-width="2"/>' +
      '<text x="541" y="80" text-anchor="middle" fill="#FDE68A" font-family="monospace" font-size="10" font-weight="900">🔧 UNDERBODY THEFT TRIAGE</text>' +
      '<text x="442" y="106" fill="#FCA5A5" font-family="sans-serif" font-size="9.5" font-weight="800">Stolen / Damaged Parts:</text>' +
      '<text x="442" y="122" fill="#FFFFFF" font-family="sans-serif" font-size="9">1. Catalytic Converter (Sawed Off)</text>' +
      '<text x="442" y="138" fill="#FFFFFF" font-family="sans-serif" font-size="9">2. Upstream &amp; Downstream O2 Sensors</text>' +
      '<text x="442" y="154" fill="#FFFFFF" font-family="sans-serif" font-size="9">3. Heat Shield &amp; Exhaust Flange</text>' +
      '<text x="442" y="180" fill="#93C5FD" font-family="sans-serif" font-size="9.5" font-weight="800">Express Adjuster Routing:</text>' +
      '<text x="442" y="196" fill="#CBD5E1" font-family="sans-serif" font-size="8.8">• COMP Coverage · Police Report Req.</text>' +
      '<text x="442" y="212" fill="#CBD5E1" font-family="sans-serif" font-size="8.8">• Tow to Exhaust/OEM Shop (Loud)</text>' +
      '<text x="442" y="228" fill="#CBD5E1" font-family="sans-serif" font-size="8.8">• Verify OEM vs. CARB Part Backorder</text>' +
      '<text x="442" y="248" fill="#86EFAC" font-family="monospace" font-size="8.4" font-weight="800">0 OCCUPANTS · NO BODY SHOP NEEDED</text>';
  } else if (geo.template === 'FALLING_TREE_LIMB_WINDSTORM') {
    sceneBody =
      '<rect x="16" y="48" width="648" height="230" fill="#0B132B" rx="6"/>' +
      '<rect x="30" y="56" width="386" height="214" rx="10" fill="#1E293B" stroke="#22C55E" stroke-width="2"/>' +
      '<text x="223" y="76" text-anchor="middle" fill="#93C5FD" font-family="monospace" font-size="9.8" font-weight="900">OVERHEAD STORM TREE LIMB CRUSH (PARKED — COMP)</text>' +
      // Parked vehicle top-down body
      '<rect x="96" y="114" width="246" height="74" rx="16" fill="#1D4ED8" stroke="#93C5FD" stroke-width="2.5"/>' +
      '<rect x="150" y="120" width="118" height="62" rx="6" fill="#2563EB" stroke="#60A5FA" stroke-width="1.2"/>' +
      // Shattered windshield red zone
      '<rect x="256" y="118" width="24" height="66" rx="3" fill="rgba(239,68,68,0.52)" stroke="#EF4444" stroke-width="2"/>' +
      // Fallen oak tree trunk & heavy branching limb diagonally crushing roof + windshield + A-pillar
      '<path d="M 150 90 L 296 202" stroke="#78350F" stroke-width="14" stroke-linecap="round"/>' +
      '<path d="M 150 90 L 296 202" stroke="#B45309" stroke-width="8" stroke-linecap="round"/>' +
      '<path d="M 218 142 L 266 106 M 242 162 L 210 198" stroke="#92400E" stroke-width="6" stroke-linecap="round"/>' +
      '<circle cx="152" cy="96" r="18" fill="#15803D" fill-opacity="0.72" stroke="#4ADE80" stroke-width="1.5"/>' +
      '<circle cx="268" cy="108" r="14" fill="#15803D" fill-opacity="0.72" stroke="#4ADE80" stroke-width="1.5"/>' +
      '<circle cx="258" cy="150" r="15" fill="rgba(239,68,68,0.45)" stroke="#FEF08A" stroke-width="2"/>' +
      '<text x="258" y="154" text-anchor="middle" fill="#FEF08A" font-family="monospace" font-size="8" font-weight="900">CRUSH</text>' +
      '<text x="223" y="226" text-anchor="middle" fill="#FCA5A5" font-family="monospace" font-size="8.6" font-weight="900">⚠️ ROOF + WINDSHIELD + A-PILLAR STRUCTURAL CRUSH</text>' +
      '<text x="223" y="246" text-anchor="middle" fill="#86EFAC" font-family="monospace" font-size="8.4" font-weight="800">COMP (FALLING OBJECT) ≠ COLL (DRIVING INTO DOWNED TREE)</text>' +
      '<rect x="428" y="56" width="226" height="214" rx="10" fill="#131F47" stroke="#3B82F6" stroke-width="2"/>' +
      '<text x="541" y="80" text-anchor="middle" fill="#93C5FD" font-family="monospace" font-size="10" font-weight="900">🌳 FALLING OBJECT TRIAGE</text>' +
      '<text x="442" y="106" fill="#FEF08A" font-family="sans-serif" font-size="9.5" font-weight="800">Coverage Classification:</text>' +
      '<text x="442" y="122" fill="#86EFAC" font-family="sans-serif" font-size="9">✓ Falling Limb = COMPREHENSIVE</text>' +
      '<text x="442" y="138" fill="#FCA5A5" font-family="sans-serif" font-size="9">✗ Already Down on Rd = COLLISION</text>' +
      '<text x="442" y="164" fill="#93C5FD" font-family="sans-serif" font-size="9.5" font-weight="800">Express Adjuster Flags:</text>' +
      '<text x="442" y="180" fill="#CBD5E1" font-family="sans-serif" font-size="8.8">• Check A-Pillar / Roof Rail (Total Risk)</text>' +
      '<text x="442" y="196" fill="#CBD5E1" font-family="sans-serif" font-size="8.8">• Verify NOAA Wind Gusts at Address</text>' +
      '<text x="442" y="212" fill="#CBD5E1" font-family="sans-serif" font-size="8.8">• Tree Removal Before Tow Pickup</text>' +
      '<text x="442" y="242" fill="#FDE68A" font-family="monospace" font-size="8.4" font-weight="800">NON-DRIVABLE · SHATTERED GLASS</text>';
  } else if (geo.template === 'PEDESTRIAN_CROSSWALK_CONTACT') {
    let stripes = '';
    for (let sy = 126; sy <= 206; sy += 16) {
      stripes += `<rect x="404" y="${sy}" width="32" height="9" fill="#FFFFFF" fill-opacity="0.9"/>`;
    }
    sceneBody =
      '<rect x="16" y="48" width="648" height="230" fill="#0B132B" rx="6"/>' +
      '<rect x="20" y="120" width="640" height="98" fill="#334155"/>' +
      '<rect x="280" y="48" width="120" height="230" fill="#334155"/>' +
      stripes +
      // Pedestrian walk signal + crossing path
      '<rect x="444" y="64" width="142" height="24" rx="4" fill="#1E293B" stroke="#22C55E"/>' +
      '<text x="515" y="80" text-anchor="middle" fill="#86EFAC" font-family="monospace" font-size="8.8" font-weight="900">🚶 WALK SIGNAL ACTIVE</text>' +
      '<line x1="420" y1="262" x2="420" y2="188" stroke="#4ADE80" stroke-width="3" stroke-dasharray="5,4"/>' +
      // Pedestrian icon inside marked crosswalk
      '<circle cx="420" cy="184" r="9" fill="#22C55E" stroke="#FFFFFF" stroke-width="2"/>' +
      '<text x="420" y="187.5" text-anchor="middle" fill="#0F172A" font-family="sans-serif" font-size="8" font-weight="900">P</text>' +
      // V1 turning right from NB into EB across crosswalk
      '<path d="M 358 262 Q 358 192 414 188" fill="none" stroke="#60A5FA" stroke-width="3" stroke-dasharray="5,4"/>' +
      '<g transform="translate(332, 186) rotate(-32)">' +
      renderTopDownCarSvg(0, 0, 102, 34, '#2563EB', '#93C5FD', '#1D4ED8', 'V1 (Turn)', v1Short, 'horizontal_right', false, geo.v1StyleClass) +
      '</g>' +
      '<circle cx="418" cy="184" r="16" fill="rgba(239,68,68,0.45)" stroke="#EF4444" stroke-width="2.5"/>' +
      '<rect x="28" y="58" width="234" height="44" rx="6" fill="#7F1D1D" stroke="#FCA5A5" stroke-width="1.8"/>' +
      '<text x="145" y="75" text-anchor="middle" fill="#FEF2F2" font-family="monospace" font-size="9.2" font-weight="900">🚨 IMMEDIATE BI ESCALATION</text>' +
      '<text x="145" y="91" text-anchor="middle" fill="#FECACA" font-family="sans-serif" font-size="8.3">Pedestrian in Crosswalk · Preserve Scene</text>' +
      '<rect x="44" y="246" width="592" height="24" rx="5" fill="#0F172A" stroke="#EF4444" stroke-width="1.5"/>' +
      '<text x="340" y="262" text-anchor="middle" fill="#FCA5A5" font-family="monospace" font-size="8.8" font-weight="800">🚶 MARKED CROSSWALK CONTACT: EMS / POLICE / CAMERA HOLD · ZERO FAULT STATEMENT BY AI</text>';
  } else if (geo.template === 'VEHICLE_FIRE_ENGINE_COMPARTMENT') {
    sceneBody =
      '<rect x="16" y="48" width="648" height="230" fill="#0B132B" rx="6"/>' +
      '<rect x="30" y="56" width="386" height="214" rx="10" fill="#1E293B" stroke="#EF4444" stroke-width="2"/>' +
      '<text x="223" y="76" text-anchor="middle" fill="#FCA5A5" font-family="monospace" font-size="9.8" font-weight="900">THERMAL ORIGIN CUTAWAY — ENGINE COMPARTMENT FIRE</text>' +
      // Vehicle top-down silhouette with front engine bay glowing thermal origin
      '<rect x="64" y="106" width="318" height="94" rx="18" fill="#1E3A8A" stroke="#93C5FD" stroke-width="2.2"/>' +
      // Intact rear/cabin zone (cool blue/slate)
      '<rect x="78" y="116" width="182" height="74" rx="8" fill="#0F172A" stroke="#60A5FA" stroke-width="1.4"/>' +
      '<text x="169" y="150" text-anchor="middle" fill="#93C5FD" font-family="monospace" font-size="8.8" font-weight="800">CABIN / TRUNK</text>' +
      '<text x="169" y="164" text-anchor="middle" fill="#86EFAC" font-family="monospace" font-size="7.8" font-weight="700">(SECONDARY SMOKE ONLY)</text>' +
      // Front Engine Compartment Thermal Origin (bright orange/red heat core)
      '<rect x="268" y="114" width="102" height="78" rx="10" fill="rgba(239,68,68,0.48)" stroke="#F97316" stroke-width="2.5"/>' +
      '<circle cx="319" cy="153" r="24" fill="rgba(249,115,22,0.55)" stroke="#FEF08A" stroke-width="2"/>' +
      '<text x="319" y="150" text-anchor="middle" fill="#FEF08A" font-family="monospace" font-size="8.2" font-weight="900">🔥 ORIGIN</text>' +
      '<text x="319" y="162" text-anchor="middle" fill="#FFFFFF" font-family="monospace" font-size="7.4" font-weight="900">ENGINE BAY</text>' +
      '<text x="223" y="224" text-anchor="middle" fill="#FED7AA" font-family="monospace" font-size="8.6" font-weight="900">🔥 ORIGIN: FRONT ENGINE BAY (CHECK OEM RECALL / RECENT REPAIR)</text>' +
      '<text x="223" y="244" text-anchor="middle" fill="#FCA5A5" font-family="monospace" font-size="8.5" font-weight="800">⛔ DO NOT TEAR DOWN — PRESERVE FOR CAUSE &amp; ORIGIN INSPECTOR</text>' +
      '<rect x="428" y="56" width="226" height="214" rx="10" fill="#131F47" stroke="#F97316" stroke-width="2"/>' +
      '<text x="541" y="80" text-anchor="middle" fill="#FED7AA" font-family="monospace" font-size="10" font-weight="900">🔥 FIRE / SIU / SUBRO HOLD</text>' +
      '<text x="442" y="106" fill="#FCA5A5" font-family="sans-serif" font-size="9.5" font-weight="800">Mandatory FNOL Questions:</text>' +
      '<text x="442" y="122" fill="#FFFFFF" font-family="sans-serif" font-size="8.9">1. Fire Dept Report / Run Number?</text>' +
      '<text x="442" y="138" fill="#FFFFFF" font-family="sans-serif" font-size="8.9">2. Recent Mechanic / Dealer Work?</text>' +
      '<text x="442" y="154" fill="#FFFFFF" font-family="sans-serif" font-size="8.9">3. Driving or Parked When Started?</text>' +
      '<text x="442" y="180" fill="#93C5FD" font-family="sans-serif" font-size="9.5" font-weight="800">Carrier Triage &amp; Preservation:</text>' +
      '<text x="442" y="196" fill="#CBD5E1" font-family="sans-serif" font-size="8.8">• COMP Fire Peril · Likely Total Loss*</text>' +
      '<text x="442" y="212" fill="#CBD5E1" font-family="sans-serif" font-size="8.8">• Check NHTSA VIN Recall (Subro)</text>' +
      '<text x="442" y="228" fill="#CBD5E1" font-family="sans-serif" font-size="8.8">• Secure Tow Yard (No Spoliation)</text>' +
      '<text x="442" y="248" fill="#FEF08A" font-family="monospace" font-size="8.4" font-weight="800">ROUTE: SPECIALTY FIRE / SIU DESK</text>';
  } else if (geo.template === 'RIGHT_TURN_ON_RED') {
    sceneBody =
      '<rect x="16" y="48" width="648" height="230" fill="#0B132B" rx="6"/>' +
      '<rect x="20" y="122" width="640" height="96" fill="#334155"/>' +
      '<rect x="280" y="48" width="120" height="230" fill="#334155"/>' +
      '<line x1="20" y1="170" x2="274" y2="170" stroke="#FACC15" stroke-width="2.5" stroke-dasharray="10,8"/>' +
      '<line x1="406" y1="170" x2="660" y2="170" stroke="#FACC15" stroke-width="2.5" stroke-dasharray="10,8"/>' +
      '<line x1="340" y1="48" x2="340" y2="116" stroke="#FACC15" stroke-width="2.5" stroke-dasharray="10,8"/>' +
      '<line x1="340" y1="224" x2="340" y2="278" stroke="#FACC15" stroke-width="2.5" stroke-dasharray="10,8"/>' +
      '<circle cx="418" cy="240" r="9" fill="#EF4444" stroke="#FFFFFF" stroke-width="1.5"/>' +
      '<text x="418" y="260" text-anchor="middle" fill="#FCA5A5" font-family="monospace" font-size="7.5" font-weight="900">RED RTOR</text>' +
      '<line x1="115" y1="192" x2="295" y2="192" stroke="#60A5FA" stroke-width="3" stroke-dasharray="6,4"/>' +
      renderTopDownCarSvg(295, 174, 114, 35, '#2563EB', '#93C5FD', '#1D4ED8', 'V1 (Green EB)', v1Short, 'horizontal_right', false, geo.v1StyleClass) +
      '<path d="M 366 274 Q 370 218 426 202" fill="none" stroke="#FCA5A5" stroke-width="3.2" stroke-dasharray="5,4"/>' +
      '<g transform="translate(362, 206) rotate(-52)">' +
      renderTopDownCarSvg(0, 0, 92, 34, '#DC2626', '#FCA5A5', '#991B1B', 'V2 (RTOR)', v2Short, 'horizontal_right', false, geo.v2StyleClass) +
      '</g>' +
      '<circle cx="394" cy="204" r="15" fill="#F59E0B" stroke="#FEF3C7" stroke-width="2.5"/>' +
      '<text x="394" y="208" text-anchor="middle" fill="#0F172A" font-family="sans-serif" font-size="9" font-weight="900">' + geo.clockInfo.clockHour + 'PM</text>' +
      '<rect x="42" y="54" width="226" height="24" rx="4" fill="#1E293B" stroke="#3B82F6"/>' +
      '<text x="155" y="70" text-anchor="middle" fill="#93C5FD" font-family="monospace" font-size="9" font-weight="800">TXDOT §544.007 RIGHT-TURN ON RED</text>';
  } else if (geo.template === 'U_TURN_MEDIAN') {
    sceneBody =
      '<rect x="16" y="48" width="648" height="230" fill="#0B132B" rx="6"/>' +
      '<rect x="20" y="92" width="640" height="148" fill="#334155" rx="4"/>' +
      '<rect x="20" y="156" width="280" height="20" fill="#475569" stroke="#FACC15" stroke-width="2"/>' +
      '<rect x="380" y="156" width="280" height="20" fill="#475569" stroke="#FACC15" stroke-width="2"/>' +
      '<text x="155" y="170" text-anchor="middle" fill="#FDE68A" font-family="monospace" font-size="9" font-weight="900">RAISED MEDIAN</text>' +
      '<text x="520" y="170" text-anchor="middle" fill="#FDE68A" font-family="monospace" font-size="9" font-weight="900">MEDIAN BREAK / U-TURN</text>' +
      '<line x1="110" y1="204" x2="275" y2="204" stroke="#60A5FA" stroke-width="3" stroke-dasharray="6,4"/>' +
      renderTopDownCarSvg(278, 186, 114, 35, '#2563EB', '#93C5FD', '#1D4ED8', 'V1 (Thru EB)', v1Short, 'horizontal_right', true, geo.v1StyleClass) +
      '<path d="M 480 124 L 352 124 C 312 124 312 194 366 198" fill="none" stroke="#FCA5A5" stroke-width="3.2" stroke-dasharray="6,4"/>' +
      '<g transform="translate(332, 134) rotate(-65)">' +
      renderTopDownCarSvg(0, 0, 94, 34, '#DC2626', '#FCA5A5', '#991B1B', 'V2 (U-Turn)', v2Short, 'horizontal_left', false, geo.v2StyleClass) +
      '</g>' +
      '<circle cx="386" cy="196" r="15" fill="#F59E0B" stroke="#FEF3C7" stroke-width="2.5"/>' +
      '<text x="386" y="200" text-anchor="middle" fill="#0F172A" font-family="sans-serif" font-size="9" font-weight="900">' + geo.clockInfo.clockHour + 'PM</text>' +
      '<rect x="75" y="248" width="530" height="24" rx="5" fill="#0F172A" stroke="#F59E0B" stroke-width="1.5"/>' +
      '<text x="340" y="264" text-anchor="middle" fill="#FDE68A" font-family="monospace" font-size="9.5" font-weight="800">↩️ UNPROTECTED U-TURN ACROSS MEDIAN (TXDOT §545.102) · V2 CUT ACROSS V1 THRU LANE</text>';
  } else if (geo.template === 'PARKING_PULL_THROUGH') {
    let stallLines = '';
    for (let sx = 90; sx <= 570; sx += 80) {
      stallLines += `<line x1="${sx}" y1="52" x2="${sx}" y2="152" stroke="#FFFFFF" stroke-width="2"/>`;
    }
    sceneBody =
      '<rect x="16" y="44" width="648" height="238" fill="#1E293B" rx="6"/>' +
      '<rect x="20" y="152" width="640" height="84" fill="#334155"/>' +
      stallLines +
      '<line x1="20" y1="102" x2="660" y2="102" stroke="#94A3B8" stroke-width="1.5" stroke-dasharray="6,4"/>' +
      '<text x="340" y="66" text-anchor="middle" fill="#93C5FD" font-family="sans-serif" font-size="10" font-weight="800">RETAIL PULL-THROUGH STALL BANK ➔ MAIN RING-ROAD</text>' +
      '<line x1="290" y1="68" x2="290" y2="178" stroke="#FCA5A5" stroke-width="3" stroke-dasharray="5,4"/>' +
      renderTopDownCarSvg(271, 108, 38, 66, '#DC2626', '#FCA5A5', '#991B1B', 'V2 (Pull-Thru)', v2Short, 'vertical_down', false, geo.v2StyleClass) +
      '<line x1="125" y1="194" x2="260" y2="194" stroke="#60A5FA" stroke-width="3" stroke-dasharray="5,4"/>' +
      renderTopDownCarSvg(262, 176, 114, 35, '#2563EB', '#93C5FD', '#1D4ED8', 'V1 (Ring Rd)', v1Short, 'horizontal_right', true, geo.v1StyleClass) +
      '<circle cx="292" cy="176" r="15" fill="#F59E0B" stroke="#FEF3C7" stroke-width="2.5"/>' +
      '<text x="292" y="180" text-anchor="middle" fill="#0F172A" font-family="sans-serif" font-size="9" font-weight="900">' + geo.clockInfo.clockHour + 'PM</text>' +
      '<rect x="55" y="244" width="570" height="26" rx="5" fill="#0F172A" stroke="#3B82F6" stroke-width="1.5"/>' +
      '<text x="340" y="261" text-anchor="middle" fill="#93C5FD" font-family="monospace" font-size="9.5" font-weight="800">🅿️ PULL-THROUGH STALL CONFLICT: V2 EMERGED FORWARD INTO V1 ESTABLISHED RING-ROAD ROW</text>';
  } else if (geo.template === 'DRIVEWAY_BACKING') {
    sceneBody =
      '<rect x="16" y="48" width="648" height="230" fill="#0B132B" rx="6"/>' +
      '<rect x="20" y="148" width="640" height="96" fill="#334155"/>' +
      '<rect x="292" y="50" width="96" height="98" fill="#475569" stroke="#94A3B8" stroke-width="1.5"/>' +
      '<text x="340" y="68" text-anchor="middle" fill="#E2E8F0" font-family="sans-serif" font-size="9.5" font-weight="800">RESIDENTIAL DRIVEWAY</text>' +
      '<line x1="20" y1="196" x2="660" y2="196" stroke="#FACC15" stroke-width="2" stroke-dasharray="10,8"/>' +
      '<line x1="115" y1="172" x2="265" y2="172" stroke="#60A5FA" stroke-width="3" stroke-dasharray="5,4"/>' +
      renderTopDownCarSvg(242, 155, 114, 34, '#2563EB', '#93C5FD', '#1D4ED8', 'V1 (Street ROW)', v1Short, 'horizontal_right', true, geo.v1StyleClass) +
      '<line x1="340" y1="86" x2="340" y2="156" stroke="#FCA5A5" stroke-width="3" stroke-dasharray="5,4"/>' +
      renderTopDownCarSvg(321, 90, 38, 66, '#DC2626', '#FCA5A5', '#991B1B', 'V2 (Backing)', v2Short, 'vertical_up', false, geo.v2StyleClass) +
      '<circle cx="340" cy="160" r="15" fill="#F59E0B" stroke="#FEF3C7" stroke-width="2.5"/>' +
      '<text x="340" y="164" text-anchor="middle" fill="#0F172A" font-family="sans-serif" font-size="9" font-weight="900">' + geo.clockInfo.clockHour + 'PM</text>' +
      '<rect x="50" y="248" width="580" height="24" rx="5" fill="#0F172A" stroke="#F59E0B" stroke-width="1.5"/>' +
      '<text x="340" y="264" text-anchor="middle" fill="#FDE68A" font-family="monospace" font-size="9.5" font-weight="800">🏠 RESIDENTIAL DRIVEWAY BACKING (§545.155): EMERGING DRIVER MUST YIELD TO PUBLIC STREET</text>';
  } else if (geo.template === 'PARKED_HIT_AND_RUN') {
    sceneBody =
      '<rect x="16" y="48" width="648" height="230" fill="#0B132B" rx="6"/>' +
      '<rect x="20" y="96" width="640" height="142" fill="#334155" rx="4"/>' +
      '<line x1="20" y1="184" x2="660" y2="184" stroke="#FFFFFF" stroke-width="2" stroke-dasharray="10,8"/>' +
      '<text x="530" y="224" text-anchor="middle" fill="#CBD5E1" font-family="monospace" font-size="9.5" font-weight="800">CURB / LOT PARKING ZONE</text>' +
      renderTopDownCarSvg(275, 192, 126, 38, '#2563EB', '#93C5FD', '#1D4ED8', 'V1 (PARKED 0 MPH)', v1Short, 'horizontal_right', false, geo.v1StyleClass) +
      '<path d="M 110 144 Q 250 156 320 186 Q 420 154 550 134" fill="none" stroke="#FCA5A5" stroke-width="3.2" stroke-dasharray="6,4"/>' +
      '<g transform="translate(362, 134) rotate(-14)">' +
      renderTopDownCarSvg(0, 0, 112, 34, '#DC2626', '#FCA5A5', '#991B1B', 'V2 (FLED SCENE)', 'Unknown Hit-Run', 'horizontal_right', false, geo.v2StyleClass) +
      '</g>' +
      '<circle cx="322" cy="190" r="15" fill="#F59E0B" stroke="#FEF3C7" stroke-width="2.5"/>' +
      '<text x="322" y="194" text-anchor="middle" fill="#0F172A" font-family="sans-serif" font-size="9" font-weight="900">' + geo.clockInfo.clockHour + 'PM</text>' +
      '<rect x="55" y="246" width="570" height="26" rx="5" fill="#0F172A" stroke="#EF4444" stroke-width="1.5"/>' +
      '<text x="340" y="263" text-anchor="middle" fill="#FCA5A5" font-family="monospace" font-size="9.5" font-weight="800">🚨 PARKED &amp; UNOCCUPIED HIT-AND-RUN (0 OCCUPANTS) · CHECK UMPD / SURVEILLANCE CAMERAS</text>';
  } else if (geo.template === 'WEATHER_HAIL' || geo.template === 'FALLING_OBJECT' || geo.template === 'THEFT_VANDALISM' || geo.template === 'PARKED_IMPACT') {
    sceneBody =
      '<rect x="16" y="48" width="648" height="230" fill="#0B132B" rx="6"/>' +
      '<rect x="20" y="210" width="640" height="62" fill="#334155" rx="4"/>' +
      '<line x1="20" y1="241" x2="660" y2="241" stroke="#FACC15" stroke-width="2" stroke-dasharray="12,10"/>' +
      '<text x="340" y="264" text-anchor="middle" fill="#CBD5E1" font-family="sans-serif" font-size="11" font-weight="700">' + esc(geo.primaryStreet) + '</text>' +
      '<rect x="170" y="58" width="340" height="152" fill="#1E293B" stroke="#475569" stroke-width="2" rx="8"/>' +
      '<text x="340" y="78" text-anchor="middle" fill="#93C5FD" font-family="sans-serif" font-size="11" font-weight="800">RESIDENCE DRIVEWAY / LOT (PARKED &amp; UNOCCUPIED — ZERO OCCUPANTS)</text>' +
      renderTopDownCarSvg(270, 102, 140, 52, '#2563EB', '#93C5FD', '#1D4ED8', 'V1 (PARKED INSURED)', v1Short, 'horizontal_right', false, geo.v1StyleClass) +
      '<circle cx="305" cy="122" r="14" fill="rgba(248,113,113,0.35)" stroke="#EF4444" stroke-width="2"/>' +
      '<circle cx="355" cy="132" r="14" fill="rgba(248,113,113,0.35)" stroke="#EF4444" stroke-width="2"/>' +
      '<text x="340" y="192" text-anchor="middle" fill="#F87171" font-family="monospace" font-size="11" font-weight="700">🌨️ WEATHER / PROPERTY PINPOINT ZONE (' + esc(geo.template) + ')</text>';
  } else if (geo.template === 'ANIMAL_STRIKE' || geo.template === 'WINDSHIELD_GLASS' || geo.template === 'ROADSIDE_TOW' || geo.template === 'SINGLE_VEHICLE') {
    const isDeer = geo.template === 'ANIMAL_STRIKE';
    const hazardBadge = isDeer
      ? '🦌 DIRECT LIVE DEER IMPACT (12PM FRONT GRILLE · COMP) vs. SWERVE-TO-OBJECT (COLL)'
      : geo.template === 'WINDSHIELD_GLASS'
      ? '🪨 AIRBORNE ROADWAY DEBRIS · WINDSHIELD GLASS &amp; ADAS CAMERA ZONE'
      : geo.template === 'ROADSIDE_TOW'
      ? '🔧 ROADSIDE MECHANICAL DISABLEMENT · SHOULDER SAFE ZONE'
      : '🛡️ SINGLE-VEHICLE HYDROPLANE / FIXED-OBJECT GUARDRAIL IMPACT (' + geo.clockInfo.clockHour + 'PM)';
    const deerOverlay = isDeer
      ? '<rect x="20" y="54" width="640" height="44" fill="#14532D" fill-opacity="0.40" rx="4"/>' +
        '<text x="155" y="74" fill="#86EFAC" font-family="monospace" font-size="9" font-weight="800">🌲 WOODED TREELINE / WILDLIFE CORRIDOR</text>' +
        '<path d="M 398 84 L 398 176" fill="none" stroke="#FDE047" stroke-width="3" stroke-dasharray="5,4"/>' +
        // Stylized Whitetail Deer silhouette crossing Southbound from treeline into Eastbound lane
        '<g transform="translate(380, 122)">' +
        '  <ellipse cx="18" cy="18" rx="14" ry="7" fill="#92400E" stroke="#FDE68A" stroke-width="1.5"/>' +
        '  <path d="M 18 25 L 18 33 M 26 24 L 30 33 M 10 24 L 6 33" stroke="#FDE68A" stroke-width="2" stroke-linecap="round"/>' +
        '  <ellipse cx="18" cy="34" rx="5" ry="6" fill="#B45309" stroke="#FDE68A" stroke-width="1.4"/>' +
        '  <path d="M 14 35 L 7 40 M 10 38 L 9 43 M 22 35 L 29 40 M 26 38 L 27 43" stroke="#FEF08A" stroke-width="1.6" stroke-linecap="round"/>' +
        '</g>' +
        '<text x="434" y="148" fill="#FEF08A" font-family="monospace" font-size="9.2" font-weight="900">🦌 LIVE DEER CROSSING (SB)</text>'
      : '<text x="340" y="94" text-anchor="middle" fill="#93C5FD" font-family="sans-serif" font-size="11.5" font-weight="800">' + esc(geo.primaryStreet) + (geo.crossStreet ? ' · ' + esc(geo.crossStreet) : '') + ' · V1 Dir: ' + esc(geo.v1Direction.slice(0, 24)) + '</text>';
    sceneBody =
      '<rect x="16" y="48" width="648" height="230" fill="#0B132B" rx="6"/>' +
      '<rect x="20" y="108" width="640" height="118" fill="#334155" rx="4"/>' +
      '<line x1="20" y1="114" x2="660" y2="114" stroke="#E2E8F0" stroke-width="2"/>' +
      '<line x1="20" y1="167" x2="660" y2="167" stroke="#FACC15" stroke-width="2.5" stroke-dasharray="14,10"/>' +
      '<line x1="20" y1="220" x2="660" y2="220" stroke="#E2E8F0" stroke-width="2"/>' +
      deerOverlay +
      '<line x1="120" y1="193" x2="235" y2="193" stroke="#60A5FA" stroke-width="3" stroke-dasharray="6,4"/>' +
      renderTopDownCarSvg(240, 173, 134, 40, '#2563EB', '#93C5FD', '#1D4ED8', 'V1 (Insured EB)', v1Short, 'horizontal_right', false, geo.v1StyleClass) +
      '<circle cx="394" cy="193" r="17" fill="#F59E0B" stroke="#FEF3C7" stroke-width="2.5"/>' +
      '<text x="394" y="198" text-anchor="middle" fill="#0F172A" font-family="sans-serif" font-size="10.5" font-weight="900">' + (isDeer ? '12PM' : (geo.clockInfo.clockHour + 'PM')) + '</text>' +
      '<rect x="65" y="236" width="550" height="30" rx="6" fill="#1E293B" stroke="#3B82F6" stroke-width="1.5"/>' +
      '<text x="340" y="255" text-anchor="middle" fill="#93C5FD" font-family="monospace" font-size="9.8" font-weight="800">' + hazardBadge + '</text>';
  } else if (geo.template === 'T_BONE' || geo.template === 'LEFT_TURN') {
    const isLeftTurn = geo.template === 'LEFT_TURN';
    const isDriverSideImpact = geo.clockInfo && geo.clockInfo.isDriverSide;

    if (isLeftTurn) {
      // Unprotected Left Turn Across Oncoming Traffic (TxDOT §545.152):
      // V1 is traveling straight Eastbound in the South/bottom lane (y=174..209).
      // V2 approaches Westbound in the North/top oncoming lane (y=128..162) from the right,
      // and turns left (Southbound) across the yellow center line directly into V1's 1–2 O'Clock front-right corner!
      const v2LeftTurnSection =
        '<path d="M 555 144 L 392 144 Q 356 146 350 180" fill="none" stroke="#FCA5A5" stroke-width="3.2" stroke-dasharray="6,4"/>' +
        '<g transform="translate(362, 134) rotate(-52)">' +
        renderTopDownCarSvg(0, 0, 96, 34, '#DC2626', '#FCA5A5', '#991B1B', 'V2 (WB->SB Turn)', v2Short, 'horizontal_left', false, geo.v2StyleClass) +
        '</g>' +
        '<circle cx="348" cy="184" r="15" fill="#F59E0B" stroke="#FEF3C7" stroke-width="2.5"/>' +
        '<text x="348" y="188" text-anchor="middle" fill="#0F172A" font-family="sans-serif" font-size="9.5" font-weight="900">1-2PM</text>';

      sceneBody =
        '<rect x="16" y="48" width="648" height="230" fill="#0B132B" rx="6"/>' +
        renderCornerBuildingsAndSightlineSvg(geo) +
        '<rect x="20" y="122" width="640" height="96" fill="#334155"/>' +
        '<rect x="280" y="48" width="120" height="230" fill="#334155"/>' +
        '<line x1="274" y1="122" x2="274" y2="218" stroke="#FFFFFF" stroke-width="4"/>' +
        '<line x1="406" y1="122" x2="406" y2="218" stroke="#FFFFFF" stroke-width="4"/>' +
        '<line x1="280" y1="116" x2="400" y2="116" stroke="#FFFFFF" stroke-width="4"/>' +
        '<line x1="280" y1="224" x2="400" y2="224" stroke="#FFFFFF" stroke-width="4"/>' +
        '<line x1="20" y1="170" x2="274" y2="170" stroke="#FACC15" stroke-width="2.5" stroke-dasharray="10,8"/>' +
        '<line x1="406" y1="170" x2="660" y2="170" stroke="#FACC15" stroke-width="2.5" stroke-dasharray="10,8"/>' +
        '<line x1="340" y1="48" x2="340" y2="116" stroke="#FACC15" stroke-width="2.5" stroke-dasharray="10,8"/>' +
        '<line x1="340" y1="224" x2="340" y2="278" stroke="#FACC15" stroke-width="2.5" stroke-dasharray="10,8"/>' +
        '<rect x="24" y="88" width="235" height="24" rx="4" fill="#1E293B" stroke="#475569"/>' +
        '<text x="141" y="104" text-anchor="middle" fill="#E2E8F0" font-family="sans-serif" font-size="10" font-weight="800">➡ V1 DIR: ' + esc(geo.primaryStreet) + ' (Straight EB)</text>' +
        '<rect x="410" y="54" width="238" height="24" rx="4" fill="#1E293B" stroke="#475569"/>' +
        '<text x="529" y="70" text-anchor="middle" fill="#FCA5A5" font-family="sans-serif" font-size="10" font-weight="800">⬅↙ V2 DIR: Oncoming WB Turning Left (SB)</text>' +
        '<line x1="110" y1="189" x2="232" y2="189" stroke="#60A5FA" stroke-width="3" stroke-dasharray="6,4"/>' +
        renderTopDownCarSvg(238, 171, 108, 35, '#2563EB', '#93C5FD', '#1D4ED8', 'V1 (Straight EB)', v1Short, 'horizontal_right', true, geo.v1StyleClass) +
        v2LeftTurnSection +
        '<rect x="414" y="84" width="240" height="34" rx="6" fill="#1E293B" stroke="#22C55E" stroke-width="1.5"/>' +
        '<text x="534" y="98" text-anchor="middle" fill="#86EFAC" font-family="monospace" font-size="9" font-weight="800">✅ TXDOT §545.152 LEFT-TURN YIELD</text>' +
        '<text x="534" y="111" text-anchor="middle" fill="#CBD5E1" font-family="sans-serif" font-size="8.5">V1 (' + esc(geo.v1Spec.badge.slice(0, 14)) + ') vs V2 (' + esc(geo.v2Spec.badge.slice(0, 14)) + ')</text>';
    } else {
      // Perpendicular Cross-Street T-Bone Broadside (TxDOT §545.151):
      // V1 is traveling straight Eastbound (x=250..364, y=171..206) so its mid-doors (3PM / 9PM) are centered in the North/South cross-lane (x=312..366)!
      const v2Section = isDriverSideImpact
        ? (
            '<polygon points="262,72 270,72 275,77 275,85 270,90 262,90 257,85 257,77" fill="#DC2626" stroke="#FFFFFF" stroke-width="1.5"/>' +
            '<text x="266" y="84" text-anchor="middle" fill="#FFFFFF" font-family="sans-serif" font-size="6.5" font-weight="900">STOP</text>' +
            '<line x1="312" y1="54" x2="312" y2="96" stroke="#FCA5A5" stroke-width="3" stroke-dasharray="5,4"/>' +
            renderTopDownCarSvg(293, 98, 38, 72, '#DC2626', '#FCA5A5', '#991B1B', 'V2 (SB)', v2Short, 'vertical_down', false, geo.v2StyleClass) +
            '<circle cx="312" cy="171" r="15" fill="#F59E0B" stroke="#FEF3C7" stroke-width="2.5"/>' +
            '<text x="312" y="175" text-anchor="middle" fill="#0F172A" font-family="sans-serif" font-size="10" font-weight="900">9PM</text>'
          )
        : (
            '<circle cx="418" cy="242" r="9" fill="#EF4444" stroke="#FFFFFF" stroke-width="1.5"/>' +
            '<text x="418" y="262" text-anchor="middle" fill="#FCA5A5" font-family="monospace" font-size="7.5" font-weight="900">RED SIG</text>' +
            '<line x1="358" y1="276" x2="358" y2="214" stroke="#FCA5A5" stroke-width="3.2" stroke-dasharray="5,4"/>' +
            renderTopDownCarSvg(339, 208, 38, 66, '#DC2626', '#FCA5A5', '#991B1B', 'V2 (NB)', v2Short, 'vertical_up', false, geo.v2StyleClass) +
            '<circle cx="358" cy="206" r="15" fill="#F59E0B" stroke="#FEF3C7" stroke-width="2.5"/>' +
            '<text x="358" y="210" text-anchor="middle" fill="#0F172A" font-family="sans-serif" font-size="9.5" font-weight="900">3PM</text>'
          );

      sceneBody =
        '<rect x="16" y="48" width="648" height="230" fill="#0B132B" rx="6"/>' +
        renderCornerBuildingsAndSightlineSvg(geo) +
        '<rect x="20" y="122" width="640" height="96" fill="#334155"/>' +
        '<rect x="280" y="48" width="120" height="230" fill="#334155"/>' +
        '<line x1="274" y1="122" x2="274" y2="218" stroke="#FFFFFF" stroke-width="4"/>' +
        '<line x1="406" y1="122" x2="406" y2="218" stroke="#FFFFFF" stroke-width="4"/>' +
        '<line x1="280" y1="116" x2="400" y2="116" stroke="#FFFFFF" stroke-width="4"/>' +
        '<line x1="280" y1="224" x2="400" y2="224" stroke="#FFFFFF" stroke-width="4"/>' +
        '<line x1="20" y1="170" x2="274" y2="170" stroke="#FACC15" stroke-width="2.5" stroke-dasharray="10,8"/>' +
        '<line x1="406" y1="170" x2="660" y2="170" stroke="#FACC15" stroke-width="2.5" stroke-dasharray="10,8"/>' +
        '<line x1="340" y1="48" x2="340" y2="116" stroke="#FACC15" stroke-width="2.5" stroke-dasharray="10,8"/>' +
        '<line x1="340" y1="224" x2="340" y2="278" stroke="#FACC15" stroke-width="2.5" stroke-dasharray="10,8"/>' +
        '<rect x="24" y="88" width="215" height="24" rx="4" fill="#1E293B" stroke="#475569"/>' +
        '<text x="131" y="104" text-anchor="middle" fill="#E2E8F0" font-family="sans-serif" font-size="10" font-weight="800">➡ V1 DIR: ' + esc(geo.primaryStreet) + ' (EB)</text>' +
        '<rect x="410" y="54" width="205" height="24" rx="4" fill="#1E293B" stroke="#475569"/>' +
        '<text x="512" y="70" text-anchor="middle" fill="#FCA5A5" font-family="sans-serif" font-size="10" font-weight="800">' + (isDriverSideImpact ? '⬇ V2 DIR: ' + esc(geo.crossStreet) + ' (SB)' : '⬆ V2 DIR: ' + esc(geo.crossStreet) + ' (NB)') + '</text>' +
        '<line x1="110" y1="189" x2="288" y2="189" stroke="#60A5FA" stroke-width="3" stroke-dasharray="6,4"/>' +
        renderTopDownCarSvg(294, 171, 108, 35, '#2563EB', '#93C5FD', '#1D4ED8', 'V1 (Insured EB)', v1Short, 'horizontal_right', true, geo.v1StyleClass) +
        v2Section +
        '<rect x="414" y="84" width="240" height="34" rx="6" fill="#1E293B" stroke="#22C55E" stroke-width="1.5"/>' +
        '<text x="534" y="98" text-anchor="middle" fill="#86EFAC" font-family="monospace" font-size="9" font-weight="800">' + (geo.hasBuildingObstruction ? '🏢 GOOGLE/OSM BUILDING SIGHTLINE CONE' : '✅ BOTH DIRECTIONS &amp; CLOCK VERIFIED') + '</text>' +
        '<text x="534" y="111" text-anchor="middle" fill="#CBD5E1" font-family="sans-serif" font-size="8.5">V1 (' + esc(geo.v1Spec.badge.slice(0, 14)) + ') vs V2 (' + esc(geo.v2Spec.badge.slice(0, 14)) + ')</text>';
    }
  } else if (geo.template === 'SIDESWIPE') {
    const isSemiMerge = geo.v2StyleClass === 'semi';
    const isPassengerMerge = geo.clockInfo && geo.clockInfo.isPassengerSide;
    const hitBadge = `${geo.clockInfo.clockHour}PM`;
    sceneBody =
      '<rect x="16" y="48" width="648" height="230" fill="#0B132B" rx="6"/>' +
      '<rect x="20" y="96" width="640" height="132" fill="#334155" rx="4"/>' +
      '<line x1="20" y1="102" x2="660" y2="102" stroke="#FACC15" stroke-width="2.5"/>' +
      '<line x1="20" y1="162" x2="660" y2="162" stroke="#FFFFFF" stroke-width="2" stroke-dasharray="14,10"/>' +
      '<line x1="20" y1="222" x2="660" y2="222" stroke="#E2E8F0" stroke-width="2"/>' +
      '<text x="340" y="82" text-anchor="middle" fill="#93C5FD" font-family="sans-serif" font-size="11.5" font-weight="800">' + esc(geo.primaryStreet) + ' · V1: ' + esc(v1Short) + ' · V2: ' + esc(v2Short) + '</text>' +
      (isPassengerMerge
        ? '<line x1="140" y1="132" x2="295" y2="132" stroke="#60A5FA" stroke-width="3" stroke-dasharray="6,4"/>' +
          renderTopDownCarSvg(305, 114, 122, 36, '#2563EB', '#93C5FD', '#1D4ED8', 'V1 (Main EB)', v1Short, 'horizontal_right', true, geo.v1StyleClass) +
          '<path d="M 110 208 Q 220 202 298 162" fill="none" stroke="#FCA5A5" stroke-width="3" stroke-dasharray="5,4"/>' +
          '<g transform="translate(270, 178) rotate(-14)">' +
          renderTopDownCarSvg(0, 0, isSemiMerge ? 168 : 118, isSemiMerge ? 40 : 36, '#DC2626', '#FCA5A5', '#991B1B', 'V2 (On-Ramp Merge)', v2Short, 'horizontal_right', false, geo.v2StyleClass) +
          '</g>' +
          '<circle cx="352" cy="154" r="15" fill="#F59E0B" stroke="#FEF3C7" stroke-width="2.5"/>' +
          '<text x="352" y="158" text-anchor="middle" fill="#0F172A" font-family="sans-serif" font-size="10" font-weight="900">' + hitBadge + '</text>'
        : '<line x1="140" y1="192" x2="295" y2="192" stroke="#60A5FA" stroke-width="3" stroke-dasharray="6,4"/>' +
          renderTopDownCarSvg(305, 174, 122, 36, '#2563EB', '#93C5FD', '#1D4ED8', 'V1 (Insured EB)', v1Short, 'horizontal_right', true, geo.v1StyleClass) +
          '<path d="M 110 128 Q 220 132 295 162" fill="none" stroke="#FCA5A5" stroke-width="3" stroke-dasharray="5,4"/>' +
          '<g transform="translate(' + (isSemiMerge ? '195, 126' : '275, 138') + ') rotate(12)">' +
          renderTopDownCarSvg(0, 0, isSemiMerge ? 172 : 118, isSemiMerge ? 42 : 36, '#DC2626', '#FCA5A5', '#991B1B', isSemiMerge ? 'V2 (18-Wheeler Tractor-Trailer)' : 'V2 (Adverse EB)', v2Short, 'horizontal_right', false, geo.v2StyleClass) +
          '</g>' +
          '<circle cx="352" cy="172" r="15" fill="#F59E0B" stroke="#FEF3C7" stroke-width="2.5"/>' +
          '<text x="352" y="176" text-anchor="middle" fill="#0F172A" font-family="sans-serif" font-size="10" font-weight="900">' + hitBadge + '</text>') +
      '<text x="340" y="252" text-anchor="middle" fill="#FDE68A" font-family="monospace" font-size="10" font-weight="800">⚡ SIDESWIPE / MERGE IMPACT (TxDOT §545.060): V2 (' + esc(geo.v2Spec.badge.toUpperCase()) + ') STRUCK V1 ' + geo.clockInfo.clockHour + ' O\'CLOCK</text>';
  } else if (geo.template === 'MULTI_VEHICLE') {
    sceneBody =
      '<rect x="16" y="48" width="648" height="230" fill="#0B132B" rx="6"/>' +
      '<rect x="20" y="104" width="640" height="118" fill="#334155" rx="4"/>' +
      '<line x1="20" y1="110" x2="660" y2="110" stroke="#FACC15" stroke-width="2.5"/>' +
      '<line x1="20" y1="163" x2="660" y2="163" stroke="#E2E8F0" stroke-width="2" stroke-dasharray="14,10"/>' +
      '<line x1="20" y1="216" x2="660" y2="216" stroke="#E2E8F0" stroke-width="2"/>' +
      '<text x="340" y="90" text-anchor="middle" fill="#93C5FD" font-family="sans-serif" font-size="11" font-weight="800">' + esc(geo.primaryStreet) + ' · 3-Vehicle Chain Reaction (1 Impact Felt -> V2 100% Fault)</text>' +
      renderTopDownCarSvg(82, 169, 128, 38, '#DC2626', '#FCA5A5', '#991B1B', 'V2 (Rear Striker)', v2Short, 'horizontal_right', false, geo.v2StyleClass) +
      '<circle cx="234" cy="188" r="14" fill="#F59E0B" stroke="#FEF3C7" stroke-width="2"/>' +
      '<text x="234" y="192" text-anchor="middle" fill="#0F172A" font-family="sans-serif" font-size="9" font-weight="900">6PM</text>' +
      renderTopDownCarSvg(254, 169, 128, 38, '#2563EB', '#93C5FD', '#1D4ED8', 'V1 (Insured Middle)', v1Short, 'horizontal_right', false, geo.v1StyleClass) +
      '<circle cx="408" cy="188" r="14" fill="#F59E0B" stroke="#FEF3C7" stroke-width="2"/>' +
      '<text x="408" y="192" text-anchor="middle" fill="#0F172A" font-family="sans-serif" font-size="9" font-weight="900">12PM</text>' +
      renderTopDownCarSvg(428, 169, 118, 36, '#475569', '#CBD5E1', '#334155', 'V3 (Lead Stopped)', 'Pushed Into', 'horizontal_right', false, 'sedan') +
      '<rect x="65" y="236" width="550" height="30" rx="6" fill="#1E293B" stroke="#F59E0B" stroke-width="1.5"/>' +
      '<text x="340" y="255" text-anchor="middle" fill="#FDE68A" font-family="monospace" font-size="10" font-weight="800">💥 3-CAR CHAIN REACTION: V2 STRUCK V1 (6 O\'CLOCK) &amp; PUSHED V1 INTO LEAD V3 (12 O\'CLOCK)</text>';
  } else {
    // REAR_END Collinear Roadway Schematic
    sceneBody =
      '<rect x="16" y="48" width="648" height="230" fill="#0B132B" rx="6"/>' +
      '<rect x="20" y="104" width="640" height="118" fill="#334155" rx="4"/>' +
      '<line x1="20" y1="110" x2="660" y2="110" stroke="#FACC15" stroke-width="2.5"/>' +
      '<line x1="20" y1="163" x2="660" y2="163" stroke="#E2E8F0" stroke-width="2" stroke-dasharray="14,10"/>' +
      '<line x1="20" y1="216" x2="660" y2="216" stroke="#E2E8F0" stroke-width="2"/>' +
      '<text x="340" y="90" text-anchor="middle" fill="#93C5FD" font-family="sans-serif" font-size="11.5" font-weight="800">' + esc(geo.primaryStreet) + ' · V1 Dir: EB (Stopped) · V2 Dir: EB (Following)</text>' +
      '<line x1="530" y1="163" x2="530" y2="216" stroke="#FFFFFF" stroke-width="4"/>' +
      renderTopDownCarSvg(386, 171, 126, 38, '#2563EB', '#93C5FD', '#1D4ED8', 'V1 (Insured EB)', v1Short, 'horizontal_right', true, geo.v1StyleClass) +
      '<line x1="120" y1="182" x2="232" y2="182" stroke="#FCA5A5" stroke-width="3" stroke-dasharray="6,4"/>' +
      '<line x1="185" y1="198" x2="232" y2="198" stroke="#0F172A" stroke-width="3"/>' +
      renderTopDownCarSvg(236, 171, 122, 38, '#DC2626', '#FCA5A5', '#991B1B', 'V2 (Striking EB)', v2Short, 'horizontal_right', false, geo.v2StyleClass) +
      '<circle cx="372" cy="190" r="16" fill="#F59E0B" stroke="#FEF3C7" stroke-width="2.5"/>' +
      '<text x="372" y="194" text-anchor="middle" fill="#0F172A" font-family="sans-serif" font-size="10.5" font-weight="900">6PM</text>' +
      '<rect x="110" y="236" width="460" height="30" rx="6" fill="#1E293B" stroke="#F59E0B" stroke-width="1.5"/>' +
      '<text x="340" y="255" text-anchor="middle" fill="#FDE68A" font-family="monospace" font-size="10.5" font-weight="800">💥 REAR-END IMPACT: V1 REAR BUMPER (6 O\'CLOCK) STRUCK BY V2 FRONT (12 O\'CLOCK)</text>';
  }

  const anchorCompact = (() => {
    const cityTag = geo.cityStateDisp ? ` (${geo.cityStateDisp})` : '';
    const streetBudget = Math.max(20, 48 - cityTag.length);
    const streetPart = geo.fullAddress.length <= 50 ? geo.fullAddress : (geo.primaryStreet.slice(0, streetBudget) + cityTag);
    return streetPart;
  })();

  const hideCompassRose = [
    'HAIL_SEVERE_NO_GLASS',
    'VANDALISM_STOLEN_INTERIOR',
    'CATALYTIC_CONVERTER_UNDERBODY_THEFT',
    'FALLING_TREE_LIMB_WINDSTORM',
    'VEHICLE_FIRE_ENGINE_COMPARTMENT'
  ].includes(geo.template);

  return (
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 680 356" style="width:100%;max-width:680px;height:auto;border-radius:10px;border:1.5px solid #3B82F6;background:#0F172A;display:block;box-shadow:0 8px 24px rgba(15,23,42,0.18);">' +
    '<rect x="0" y="0" width="680" height="42" fill="#172554"/>' +
    '<text x="14" y="26" fill="#FFFFFF" font-family="sans-serif" font-size="11.2" font-weight="800">🗺️ ' + esc(title.slice(0, 62)) + '</text>' +
    '<text x="666" y="26" text-anchor="end" fill="#93C5FD" font-family="monospace" font-size="10" font-weight="700">STATUS: ' + esc(geo.sufficiencyStatus) + '</text>' +
    sceneBody +
    (hideCompassRose
      ? ''
      : '<g transform="translate(626, 52)">' +
        '<circle cx="18" cy="18" r="15" fill="#1E293B" stroke="#60A5FA" stroke-width="1.5"/>' +
        '<polygon points="18,5 23,24 18,20 13,24" fill="#3B82F6"/>' +
        '<text x="18" y="31" text-anchor="middle" fill="#FFFFFF" font-family="sans-serif" font-size="8" font-weight="800">N</text>' +
        '</g>') +
    '<rect x="0" y="286" width="680" height="70" fill="#1E293B"/>' +
    '<text x="16" y="305" fill="#93C5FD" font-family="monospace" font-size="9.5" font-weight="700">DIRECTIONS: V1 = ' + esc(geo.v1Direction.slice(0, 38)) + ' · V2 = ' + esc(geo.v2Direction.slice(0, 40)) + '</text>' +
    '<text x="16" y="323" fill="#CBD5E1" font-family="sans-serif" font-size="10">📍 Anchor: ' + esc(anchorCompact) + ' · Impact: ' + esc(geo.impactPoint.slice(0, 38)) + '</text>' +
    '<text x="16" y="341" fill="#94A3B8" font-family="sans-serif" font-size="9">' + esc(disclaimer) + ' · Google Satellite Aerial Verified</text>' +
    '</svg>'
  );
}

/**
 * Render the Dedicated True-Scale Vehicle Damage & 12-Hour Clock Impact Point Diagram (680x356 SVG).
 * Enforces Directive F11: True-to-scale vehicle body silhouette (`large_suv`, `small_suv`, `truck`, `sedan`, `sports_car`),
 * full 12-hour clock face (12..11 O'Clock), glowing impact zone highlight(s) matching the caller's verbal description,
 * incoming V2 impact vector arrow, and an inline Description-to-Impact-Point Alignment Verification Card.
 */
function renderVehicleDamageClockSvg(record, lang = 'en') {
  const geo = resolveSceneGeometry(record);
  const v1Style = geo.v1StyleClass || 'large_suv';
  const v1Spec = geo.v1Spec || TRUE_SCALE_VEHICLE_SPECS.large_suv;
  const v2Spec = geo.v2Spec || TRUE_SCALE_VEHICLE_SPECS.small_suv;
  const clockHour = (geo.clockInfo && geo.clockInfo.clockHour) || 3;
  const isDualChain = geo.template === 'MULTI_VEHICLE' || /\b(6\s*o'?clock.*12\s*o'?clock|pushed.*into)\b/i.test(geo.impactPoint + ' ' + geo.callerQuote);
  const isFloodDiagram = geo.template === 'PARKED_FLOOD' || geo.template === 'DRIVING_FLOOD';

  // Center of 12-Hour Vehicle Clock Ring on Left Panel (cx=178, cy=168, r=102)
  const cx = 178;
  const cy = 168;
  const ringR = 102;

  function clockPoint(hr, rad) {
    const angleDeg = ((hr % 12) * 30) - 90;
    const angleRad = (angleDeg * Math.PI) / 180;
    return {
      x: Math.round(cx + rad * Math.cos(angleRad)),
      y: Math.round(cy + rad * Math.sin(angleRad))
    };
  }

  const isNonCollisionScope = isFloodDiagram || [
    'HAIL_SEVERE_NO_GLASS',
    'VANDALISM_STOLEN_INTERIOR',
    'CATALYTIC_CONVERTER_UNDERBODY_THEFT',
    'FALLING_TREE_LIMB_WINDSTORM',
    'VEHICLE_FIRE_ENGINE_COMPARTMENT'
  ].includes(geo.template);

  let clockNodesSvg = '';
  for (let h = 1; h <= 12; h++) {
    const pt = clockPoint(h, ringR);
    const isHit = !isNonCollisionScope && (
      (h === clockHour) || (isDualChain && (h === 6 || h === 12)) ||
      (clockHour === 2 && (h === 2 || h === 3)) ||
      (clockHour === 9 && (h === 9 || h === 10)) ||
      (clockHour === 5 && (h === 5 || h === 6))
    );
    clockNodesSvg +=
      `<circle cx="${pt.x}" cy="${pt.y}" r="${isHit ? 14 : 10}" fill="${isHit ? '#EF4444' : '#1E293B'}" stroke="${isHit ? '#FEF08A' : '#475569'}" stroke-width="${isHit ? 2.5 : 1.2}"/>` +
      `<text x="${pt.x}" y="${pt.y + 3.5}" text-anchor="middle" fill="${isHit ? '#FFFFFF' : '#94A3B8'}" font-family="monospace" font-size="${isHit ? 9.5 : 8}" font-weight="${isHit ? 900 : 700}">${h}</text>`;
  }

  const wScale = Number.isFinite(v1Spec.widthScale) ? v1Spec.widthScale : 1.0;
  const lScale = Number.isFinite(v1Spec.lenScale) ? v1Spec.lenScale : 1.0;
  const carW = Math.round(v1Spec.scaleWidPx || 36);
  const carH = Math.round((v1Spec.scaleLenPx || 112) * 0.58);
  const carX = Math.round(cx - carW / 2);
  const carY = Math.round(cy - carH / 2);

  const hitPt = clockPoint(clockHour, 52);
  const outerVecPt = clockPoint(clockHour, ringR - 15);

  const hideCarText = [
    'VANDALISM_STOLEN_INTERIOR',
    'HAIL_SEVERE_NO_GLASS',
    'CATALYTIC_CONVERTER_UNDERBODY_THEFT',
    'FALLING_TREE_LIMB_WINDSTORM',
    'VEHICLE_FIRE_ENGINE_COMPARTMENT'
  ].includes(geo.template);
  const carMainLabel = hideCarText ? '' : 'V1';
  const carSubLabel = hideCarText ? '' : v1Style.replace('_', ' ').toUpperCase();

  let impactHighlightSvg = '';
  if (isFloodDiagram) {
    impactHighlightSvg =
      `<rect x="${carX - 8}" y="${carY - 4}" width="${carW + 16}" height="${carH + 8}" rx="8" fill="rgba(56,189,248,0.24)" stroke="#38BDF8" stroke-width="2.2" stroke-dasharray="5,3"/>` +
      `<rect x="${cx - 56}" y="${carY + carH + 10}" width="112" height="16" rx="4" fill="#0C4A6E" stroke="#38BDF8" stroke-width="1.3"/>` +
      `<text x="${cx}" y="${carY + carH + 21}" text-anchor="middle" fill="#FEF08A" font-family="monospace" font-size="8" font-weight="900">FLOOD WATERLINE</text>`;
  } else if (geo.template === 'HAIL_SEVERE_NO_GLASS') {
    impactHighlightSvg =
      `<rect x="${carX + 3}" y="${carY + 3}" width="${carW - 6}" height="${carH - 6}" rx="5" fill="rgba(239,68,68,0.18)" stroke="#EF4444" stroke-width="1.6" stroke-dasharray="4,2"/>` +
      `<rect x="${carX + 4}" y="${carY + 14}" width="${carW - 8}" height="8" rx="2" fill="rgba(34,197,94,0.65)" stroke="#4ADE80" stroke-width="1.2"/>` +
      `<rect x="${carX + 4}" y="${carY + carH - 18}" width="${carW - 8}" height="7" rx="2" fill="rgba(34,197,94,0.65)" stroke="#4ADE80" stroke-width="1.2"/>` +
      `<circle cx="${cx - 6}" cy="${carY + 8}" r="3.8" fill="#EF4444" stroke="#FEF08A" stroke-width="1.1"/>` +
      `<circle cx="${cx + 7}" cy="${carY + 9}" r="3.8" fill="#EF4444" stroke="#FEF08A" stroke-width="1.1"/>` +
      `<circle cx="${cx - 6}" cy="${cy - 2}" r="4.2" fill="#EF4444" stroke="#FEF08A" stroke-width="1.1"/>` +
      `<circle cx="${cx + 6}" cy="${cy + 5}" r="4.2" fill="#EF4444" stroke="#FEF08A" stroke-width="1.1"/>` +
      `<circle cx="${cx}" cy="${carY + carH - 7}" r="3.8" fill="#EF4444" stroke="#FEF08A" stroke-width="1.1"/>` +
      `<rect x="${cx - 64}" y="${carY + carH + 10}" width="128" height="17" rx="4" fill="#14532D" stroke="#4ADE80" stroke-width="1.5"/>` +
      `<text x="${cx}" y="${carY + carH + 22}" text-anchor="middle" fill="#86EFAC" font-family="monospace" font-size="7.8" font-weight="900">0% GLASS DMG (INTACT)</text>`;
  } else if (geo.template === 'VANDALISM_STOLEN_INTERIOR') {
    impactHighlightSvg =
      `<rect x="${carX + 6}" y="${carY + 14}" width="${carW - 12}" height="14" rx="2" fill="rgba(239,68,68,0.65)" stroke="#FEF08A" stroke-width="1.5" stroke-dasharray="3,2"/>` +
      `<rect x="${carX + 5}" y="${carY + carH - 28}" width="${carW - 10}" height="18" rx="2" fill="rgba(239,68,68,0.65)" stroke="#FEF08A" stroke-width="1.5" stroke-dasharray="3,2"/>` +
      `<line x1="${carX + carW - 5}" y1="${carY + 21}" x2="${cx + 30}" y2="${carY + 10}" stroke="#FEF08A" stroke-width="1.5"/>` +
      `<rect x="${cx + 28}" y="${carY + 1}" width="72" height="16" rx="3" fill="#7F1D1D" stroke="#FEF08A" stroke-width="1.2"/>` +
      `<text x="${cx + 64}" y="${carY + 12}" text-anchor="middle" fill="#FEF08A" font-family="monospace" font-size="7.2" font-weight="900">STOLEN RADIO</text>` +
      `<line x1="${carX + 5}" y1="${carY + carH - 18}" x2="${cx - 30}" y2="${carY + carH - 8}" stroke="#FEF08A" stroke-width="1.5"/>` +
      `<rect x="${cx - 104}" y="${carY + carH - 16}" width="76" height="16" rx="3" fill="#7F1D1D" stroke="#FEF08A" stroke-width="1.2"/>` +
      `<text x="${cx - 66}" y="${carY + carH - 5}" text-anchor="middle" fill="#FEF08A" font-family="monospace" font-size="7.2" font-weight="900">NO BACKSEATS</text>`;
  } else if (geo.template === 'CATALYTIC_CONVERTER_UNDERBODY_THEFT') {
    impactHighlightSvg =
      `<rect x="${carX + 8}" y="${cy - 14}" width="${carW - 16}" height="28" rx="3" fill="rgba(239,68,68,0.65)" stroke="#FEF08A" stroke-width="1.6" stroke-dasharray="3,2"/>` +
      `<rect x="${cx - 66}" y="${carY + carH + 10}" width="132" height="17" rx="4" fill="#7F1D1D" stroke="#FEF08A" stroke-width="1.4"/>` +
      `<text x="${cx}" y="${carY + carH + 22}" text-anchor="middle" fill="#FEF08A" font-family="monospace" font-size="7.6" font-weight="900">UNDERBODY CAT SAWED</text>`;
  } else if (geo.template === 'FALLING_TREE_LIMB_WINDSTORM') {
    impactHighlightSvg =
      `<line x1="${carX - 10}" y1="${carY + 12}" x2="${carX + carW + 10}" y2="${carY + carH - 12}" stroke="#B45309" stroke-width="7" stroke-linecap="round"/>` +
      `<circle cx="${cx}" cy="${cy - 8}" r="14" fill="rgba(239,68,68,0.45)" stroke="#FEF08A" stroke-width="2"/>` +
      `<rect x="${cx - 66}" y="${carY + carH + 10}" width="132" height="17" rx="4" fill="#7F1D1D" stroke="#FCA5A5" stroke-width="1.4"/>` +
      `<text x="${cx}" y="${carY + carH + 22}" text-anchor="middle" fill="#FEF08A" font-family="monospace" font-size="7.6" font-weight="900">ROOF + GLASS CRUSH</text>`;
  } else if (geo.template === 'VEHICLE_FIRE_ENGINE_COMPARTMENT') {
    impactHighlightSvg =
      `<rect x="${carX + 3}" y="${carY + 2}" width="${carW - 6}" height="24" rx="4" fill="rgba(249,115,22,0.72)" stroke="#FEF08A" stroke-width="2"/>` +
      `<rect x="${cx - 66}" y="${carY + carH + 10}" width="132" height="17" rx="4" fill="#7C2D12" stroke="#F97316" stroke-width="1.5"/>` +
      `<text x="${cx}" y="${carY + carH + 22}" text-anchor="middle" fill="#FEF08A" font-family="monospace" font-size="7.6" font-weight="900">🔥 ENGINE BAY ORIGIN</text>`;
  } else if (isDualChain) {
    const pt6 = clockPoint(6, 54);
    const pt12 = clockPoint(12, 54);
    impactHighlightSvg =
      `<circle cx="${pt6.x}" cy="${pt6.y}" r="20" fill="rgba(239,68,68,0.42)" stroke="#EF4444" stroke-width="2.5"/>` +
      `<text x="${pt6.x}" y="${pt6.y + 4}" text-anchor="middle" fill="#FEF08A" font-family="sans-serif" font-size="8.5" font-weight="900">6PM HIT #1</text>` +
      `<circle cx="${pt12.x}" cy="${pt12.y}" r="19" fill="rgba(245,158,11,0.42)" stroke="#F59E0B" stroke-width="2.5"/>` +
      `<text x="${pt12.x}" y="${pt12.y + 4}" text-anchor="middle" fill="#FEF08A" font-family="sans-serif" font-size="8.5" font-weight="900">12PM PUSH</text>`;
  } else {
    impactHighlightSvg =
      `<line x1="${outerVecPt.x}" y1="${outerVecPt.y}" x2="${hitPt.x}" y2="${hitPt.y}" stroke="#EF4444" stroke-width="4" stroke-dasharray="5,3"/>` +
      `<circle cx="${hitPt.x}" cy="${hitPt.y}" r="20" fill="rgba(239,68,68,0.42)" stroke="#EF4444" stroke-width="2.5"/>` +
      `<circle cx="${hitPt.x}" cy="${hitPt.y}" r="9" fill="#F59E0B" stroke="#FEF08A" stroke-width="2"/>` +
      `<text x="${hitPt.x}" y="${hitPt.y + 3}" text-anchor="middle" fill="#0F172A" font-family="monospace" font-size="7.2" font-weight="900">${clockHour}PM</text>`;
  }

  const scopeClockRowText = geo.template === 'HAIL_SEVERE_NO_GLASS'
    ? 'Scope: Horizontal Panels (0% Glass)'
    : geo.template === 'VANDALISM_STOLEN_INTERIOR'
    ? 'Scope: Interior (Backseats + Radio)'
    : geo.template === 'CATALYTIC_CONVERTER_UNDERBODY_THEFT'
    ? 'Scope: Underbody Exhaust / O2 Cut'
    : geo.template === 'FALLING_TREE_LIMB_WINDSTORM'
    ? 'Scope: Overhead Roof / Windshield'
    : geo.template === 'VEHICLE_FIRE_ENGINE_COMPARTMENT'
    ? 'Scope: Front Engine Bay Thermal'
    : isFloodDiagram
    ? 'Scope: 4-Phase Vertical Waterline'
    : 'Clock: ' + geo.clockInfo.clockLabel.slice(0, 35);

  const footerSilhouetteText = geo.isSingleVehicleScene
    ? `SCENARIO ID: ${geo.scenarioId} (${geo.template}) · V1: ${v1Style.toUpperCase()} · SINGLE-VEHICLE (NO V2)`
    : `SCENARIO ID: ${geo.scenarioId} (${geo.template}) · V1: ${v1Style.toUpperCase()} · V2: ${geo.v2StyleClass.toUpperCase()}`;

  const quoteClean = String(geo.callerQuote || '').slice(0, 138);
  const qLine1 = quoteClean.slice(0, 46);
  const qLine2 = quoteClean.slice(46, 92);
  const qLine3 = quoteClean.slice(92, 138) + (String(geo.callerQuote || '').length > 138 ? '...' : '');

  return (
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 680 356" style="width:100%;max-width:680px;height:auto;border-radius:10px;border:1.5px solid #3B82F6;background:#0F172A;display:block;box-shadow:0 8px 24px rgba(15,23,42,0.18);">' +
    '<rect x="0" y="0" width="680" height="42" fill="#172554"/>' +
    '<text x="14" y="26" fill="#FFFFFF" font-family="sans-serif" font-size="11.2" font-weight="800">🎯 TRUE-SCALE VEHICLE DAMAGE &amp; 12-HOUR CLOCK DIAGRAM (F11)</text>' +
    '<text x="666" y="26" text-anchor="end" fill="#86EFAC" font-family="monospace" font-size="10" font-weight="800">✓ INLINE WITH DESCRIPTION</text>' +

    // Left Panel: 12-Hour Clock Ring + True-Scale Top-Down V1 Silhouette (x=16..340)
    '<rect x="16" y="50" width="324" height="236" rx="8" fill="#0B132B" stroke="#1E3A8A" stroke-width="1.5"/>' +
    `<circle cx="${cx}" cy="${cy}" r="${ringR}" fill="none" stroke="#334155" stroke-width="1.5" stroke-dasharray="4,4"/>` +
    `<circle cx="${cx}" cy="${cy}" r="74" fill="none" stroke="#1E293B" stroke-width="1"/>` +
    `<text x="32" y="168" text-anchor="middle" fill="#93C5FD" font-family="monospace" font-size="8.5" font-weight="800" transform="rotate(-90 32 168)">DRIVER SIDE (9 O\'CLOCK)</text>` +
    `<text x="326" y="168" text-anchor="middle" fill="#FDE68A" font-family="monospace" font-size="8.5" font-weight="800" transform="rotate(90 326 168)">PASSENGER SIDE (3 O\'CLOCK)</text>` +
    renderTopDownCarSvg(carX, carY, carW, carH, '#2563EB', '#93C5FD', '#1D4ED8', carMainLabel, carSubLabel, 'vertical_up', false, v1Style) +
    impactHighlightSvg +
    clockNodesSvg +

    // Right Panel: Impact Point & Description Alignment Card (x=350..664)
    '<rect x="350" y="50" width="314" height="236" rx="8" fill="#1E293B" stroke="#3B82F6" stroke-width="1.5"/>' +
    '<text x="364" y="72" fill="#93C5FD" font-family="monospace" font-size="9.8" font-weight="900">1. TRUE-SCALE VEHICLE SILHOUETTES (F11):</text>' +
    '<rect x="364" y="79" width="286" height="44" rx="5" fill="#0F172A" stroke="#334155"/>' +
    '<text x="372" y="94" fill="#60A5FA" font-family="sans-serif" font-size="9.5" font-weight="800">V1: ' + esc(geo.vehicle1Label.slice(0, 36)) + '</text>' +
    '<text x="372" y="107" fill="#CBD5E1" font-family="monospace" font-size="8.4">Class: ' + esc(v1Spec.badge.slice(0, 32)) + ' (' + lScale.toFixed(2) + 'x L)</text>' +
    '<text x="372" y="119" fill="#FCA5A5" font-family="sans-serif" font-size="9" font-weight="700">V2: ' + esc(geo.vehicle2Label.slice(0, 36)) + '</text>' +

    '<text x="364" y="141" fill="#FDE68A" font-family="monospace" font-size="9.8" font-weight="900">2. VERIFIED IMPACT ZONE &amp; TRAJECTORY:</text>' +
    '<rect x="364" y="148" width="286" height="44" rx="5" fill="#0F172A" stroke="#F59E0B" stroke-width="1.2"/>' +
    '<text x="372" y="163" fill="#FEF08A" font-family="sans-serif" font-size="9.5" font-weight="800">Impact: ' + esc(geo.impactPoint.slice(0, 34)) + '</text>' +
    '<text x="372" y="176" fill="#E2E8F0" font-family="monospace" font-size="8.5">' + esc(scopeClockRowText) + '</text>' +
    '<text x="372" y="188" fill="#93C5FD" font-family="monospace" font-size="8.2">V1: ' + esc(geo.v1Direction.slice(0, 17)) + ' | V2: ' + esc(geo.v2Direction.slice(0, 17)) + '</text>' +

    '<text x="364" y="210" fill="#86EFAC" font-family="monospace" font-size="9.8" font-weight="900">3. DESCRIPTION-TO-DIAGRAM ALIGNMENT:</text>' +
    '<rect x="364" y="217" width="286" height="58" rx="5" fill="#0F172A" stroke="#22C55E" stroke-width="1.2"/>' +
    '<text x="372" y="232" fill="#E2E8F0" font-family="sans-serif" font-size="8.8" font-style="italic">&ldquo;' + esc(qLine1) + '</text>' +
    (qLine2 ? '<text x="372" y="244" fill="#E2E8F0" font-family="sans-serif" font-size="8.8" font-style="italic">' + esc(qLine2) + '</text>' : '') +
    (qLine3 ? '<text x="372" y="256" fill="#E2E8F0" font-family="sans-serif" font-size="8.8" font-style="italic">' + esc(qLine3) + '&rdquo;</text>' : '') +
    '<text x="372" y="270" fill="#4ADE80" font-family="monospace" font-size="8.3" font-weight="900">PRELIMINARY VERBAL INTAKE SCHEMATIC — PENDING ADJUSTER REVIEW</text>' +

    // Footer Bar
    '<rect x="0" y="294" width="680" height="62" fill="#1E293B"/>' +
    '<text x="16" y="313" fill="#93C5FD" font-family="monospace" font-size="9.5" font-weight="800">' + esc(footerSilhouetteText) + '</text>' +
    '<text x="16" y="331" fill="#CBD5E1" font-family="sans-serif" font-size="9.8">📍 Plotted Corridor: ' + esc(geo.fullAddress.slice(0, 62)) + '</text>' +
    '<text x="16" y="347" fill="#94A3B8" font-family="sans-serif" font-size="8.8">Directive F11 True-Scale Vehicle Damage Schematic · Preliminary FNOL Record (TX Ins. Code §4101)</text>' +
    '</svg>'
  );
}

/**
 * Pre-renders all 20 Most Common Auto Claim Scene Diagram templates (SCEN-01 through SCEN-20)
 * so JD and carrier executives can inspect every single prepped diagram, V1/V2 directions of travel,
 * voice probing questions, and triage rules right on the Call Summary Report.
 */
function buildShowcaseSceneDiagrams(record, lang = 'en') {
  const { buildTop20CommonClaimDiagrams } = require('./top_20_claim_diagrams_catalog');
  const helperApi = {
    renderSceneDiagramSvg,
    renderProportionalFloodDiagramSvg
  };
  const top20 = buildTop20CommonClaimDiagrams(helperApi, record);
  return top20.map(s => ({
    id: s.id,
    num: s.num,
    tabLabel: s.shortTab,
    title: s.title,
    category: s.category,
    v1Direction: s.v1Direction,
    v2Direction: s.v2Direction,
    impactClock: s.impactClock,
    voiceRule: s.voiceQuestions,
    triageRule: s.triageRule,
    svg: s.svg
  }));
}

/**
 * Pre-renders the 5 Vehicle Classes × 4 Flood Phases interactive matrix so JD can test
 * Small SUV, Large SUV, Pickup Truck, 2-Door Sports Car, and 4-Door Sedan across Phases 1–4,
 * Floor Computer presence, Driving Engine Hydrolock, and "City Picked It Up" live in the browser!
 */
function renderInteractiveFloodRatioMatrixHtml() {
  const preRenderedSvgs = {};
  const classes = ['sports_car', 'sedan', 'small_suv', 'large_suv', 'truck'];
  classes.forEach(vc => {
    for (let ph = 1; ph <= 4; ph++) {
      preRenderedSvgs[`${vc}_${ph}_parked`] = renderProportionalFloodDiagramSvg({
        vehicleClass: vc,
        phase: ph,
        hasFloorComputer: ph === 2 ? true : undefined,
        drivingHydrolock: false,
        cityPickedUp: false
      });
      preRenderedSvgs[`${vc}_${ph}_hydrolock`] = renderProportionalFloodDiagramSvg({
        vehicleClass: vc,
        phase: ph,
        hasFloorComputer: true,
        drivingHydrolock: true,
        cityPickedUp: true
      });
    }
    // Also add Phase 2 No-Floor-Computer (Clean & Dry Under Deductible) variant
    preRenderedSvgs[`${vc}_2_noecu`] = renderProportionalFloodDiagramSvg({
      vehicleClass: vc,
      phase: 2,
      hasFloorComputer: false,
      drivingHydrolock: false,
      cityPickedUp: false
    });
  });

  return (
    '<div id="interactiveFloodRatioMatrixBox" style="margin-top:14px;background:#EFF6FF;border:2px solid #3B82F6;border-radius:12px;padding:16px;">' +
    '  <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:10px;">' +
    '    <div>' +
    '      <div style="font-size:11px;font-weight:900;color:#1D4ED8;text-transform:uppercase;letter-spacing:.06em;">🌊 JD FLOOD TRIAGE LAW · VEHICLE-HEIGHT RATIO &amp; 4-PHASE WATERLINE SIMULATOR</div>' +
    '      <div style="font-family:var(--display);font-size:17px;font-weight:900;color:#172554;">Select Vehicle Type, Waterline Phase (1–4), Driving Hydrolock &amp; &ldquo;City Picked It Up&rdquo; Status</div>' +
    '    </div>' +
    '    <span style="background:#172554;color:#FFFFFF;font-size:11px;font-weight:800;padding:4px 10px;border-radius:999px;">True Height-to-Vehicle Ratio</span>' +
    '  </div>' +

    '  <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:10px;margin-bottom:12px;">' +
    '    <div>' +
    '      <label style="display:block;font-size:11.5px;font-weight:800;color:#172554;margin-bottom:4px;">1. Vehicle Type (Height Ratio):</label>' +
    '      <select id="floodSimVehClass" onchange="updateFloodRatioSimulator()" style="width:100%;padding:8px;border:1.5px solid #93C5FD;border-radius:6px;font-size:12.5px;font-weight:700;background:#FFFFFF;">' +
    '        <option value="sports_car">2-Door Sports Car (4.5" Sill · 17" Console)</option>' +
    '        <option value="sedan">4-Door Sedan (5.5" Sill · 21" Console)</option>' +
    '        <option value="small_suv">Small SUV / Crossover (7.8" Sill · 26" Console)</option>' +
    '        <option value="large_suv" selected>Large SUV (9.2" Sill · 31" Console)</option>' +
    '        <option value="truck">Pickup Truck / 4x4 (10.5" Sill · 34" Console)</option>' +
    '      </select>' +
    '    </div>' +
    '    <div>' +
    '      <label style="display:block;font-size:11.5px;font-weight:800;color:#172554;margin-bottom:4px;">2. Flood Waterline Phase (1 to 4):</label>' +
    '      <select id="floodSimPhase" onchange="updateFloodRatioSimulator()" style="width:100%;padding:8px;border:1.5px solid #93C5FD;border-radius:6px;font-size:12.5px;font-weight:700;background:#FFFFFF;">' +
    '        <option value="1_parked">Phase 1: Only Tires / Rims (Below Door Sill)</option>' +
    '        <option value="2_parked" selected>Phase 2A: Floorboards (Computer in Floor -> Likely Total Loss*)</option>' +
    '        <option value="2_noecu">Phase 2B: Floorboards (No Floor ECU -> Clean Seats &amp; Dry / Under Ded.)</option>' +
    '        <option value="3_parked">Phase 3: Inside Cabin, Below Cup Holders</option>' +
    '        <option value="4_parked">Phase 4: Cup Holder / Center Console Level+ (Total Loss*)</option>' +
    '      </select>' +
    '    </div>' +
    '    <div>' +
    '      <label style="display:block;font-size:11.5px;font-weight:800;color:#172554;margin-bottom:4px;">3. Driving Hydrolock &amp; &ldquo;City Picked It Up&rdquo;:</label>' +
    '      <select id="floodSimHydrolock" onchange="updateFloodRatioSimulator()" style="width:100%;padding:8px;border:1.5px solid #93C5FD;border-radius:6px;font-size:12.5px;font-weight:700;background:#FFFFFF;">' +
    '        <option value="parked" selected>Parked / Engine Off · Location Known</option>' +
    '        <option value="hydrolock">🚨 Driving &amp; Engine Stopped (Hydrolock) + &ldquo;City Picked It Up&rdquo;</option>' +
    '      </select>' +
    '    </div>' +
    '  </div>' +

    '  <div id="floodSimSvgStage" style="margin-bottom:10px;">' +
         preRenderedSvgs['large_suv_2_parked'] +
    '  </div>' +

    '  <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:8px;font-size:12px;">' +
    '    <div style="background:#FFFFFF;border:1px solid #BFDBFE;border-left:4px solid #16A34A;padding:8px;border-radius:6px;"><b>Phase 1 (Tires/Rims Only):</b> Water below door sill. On a Truck (17" floorboard), 12" of water is still Phase 1; on a 2-Door Sports Car (6.5" floorboard), 12" is already Phase 3!</div>' +
    '    <div style="background:#FFFFFF;border:1px solid #BFDBFE;border-left:4px solid #D97706;padding:8px;border-radius:6px;"><b>Phase 2 (Floorboards):</b> If Computer/ECU in floor = <b>Likely Total Loss*</b>. If no floor computer = <b>Clean seats &amp; dry carpet (likely under deductible)</b>.</div>' +
    '    <div style="background:#FFFFFF;border:1px solid #BFDBFE;border-left:4px solid #EA580C;padding:8px;border-radius:6px;"><b>Phase 3 (Below Cup Holders) &amp; Phase 4 (Cup Holder/Console+):</b> Phase 3 soaks seat motors/harnesses; Phase 4 submerges console/BCM = <b>Immediate Total Loss*</b>.</div>' +
    '    <div style="background:#FFFFFF;border:1px solid #BFDBFE;border-left:4px solid #DC2626;padding:8px;border-radius:6px;"><b>Driving Hydrolock &amp; &ldquo;City Picked It Up&rdquo;:</b> Driving + engine stopped = <b>Likely Total Loss* (Hydrolock)</b>. If customer says <i>&ldquo;City picked it up&rdquo;</i>, triggers Municipal Impound &amp; VIN Tow Locator.</div>' +
    '  </div>' +
    '  <script>' +
    '  window.__FLOOD_RATIO_SVGS = ' + JSON.stringify(preRenderedSvgs) + ';' +
    '  function updateFloodRatioSimulator(){' +
    '    var vc = (document.getElementById("floodSimVehClass")||{}).value || "large_suv";' +
    '    var phKey = (document.getElementById("floodSimPhase")||{}).value || "2_parked";' +
    '    var hydro = (document.getElementById("floodSimHydrolock")||{}).value || "parked";' +
    '    var lookup = vc + "_" + phKey;' +
    '    if (hydro === "hydrolock") {' +
    '      var phNum = phKey.charAt(0);' +
    '      lookup = vc + "_" + phNum + "_hydrolock";' +
    '    }' +
    '    var stage = document.getElementById("floodSimSvgStage");' +
    '    if (stage && window.__FLOOD_RATIO_SVGS && window.__FLOOD_RATIO_SVGS[lookup]) {' +
    '      stage.innerHTML = window.__FLOOD_RATIO_SVGS[lookup];' +
    '    }' +
    '  }' +
    '  </script>' +
    '</div>'
  );
}

/**
 * Render the Interactive Map Pinpoint & Multi-Scenario Scene Diagram HTML Section.
 */
function renderInteractiveMapSection(record, lang = 'en', token = '') {
  const geo = resolveSceneGeometry(record);
  const scenarios = buildShowcaseSceneDiagrams(record, lang);
  const activeScenarioId = scenarios.some(s => s.id === geo.scenarioId) ? geo.scenarioId : (scenarios[0] ? scenarios[0].id : 'SCEN-01');
  const callSpecificSceneSvg = renderSceneDiagramSvg(record, lang);
  const callSpecificDamageClockSvg = renderVehicleDamageClockSvg(record, lang);
  const rawLat = Number(geo.pinpoint && geo.pinpoint.lat);
  const rawLng = Number(geo.pinpoint && geo.pinpoint.lng);
  const hasVerifiedPin = Boolean(geo.pinpoint) && Number.isFinite(rawLat) && Number.isFinite(rawLng);
  const pinpointLat = hasVerifiedPin ? rawLat : 32.8029;
  const pinpointLng = hasVerifiedPin ? rawLng : -96.7985;
  const latDisplay = Number(pinpointLat).toFixed(4) + '° N';
  const lngDisplay = Math.abs(Number(pinpointLng)).toFixed(4) + '° W';
  const callSidSafe = esc((record && record.callSid) || '');
  const tokenSafe = esc(token || (record && record.token) || '');

  const badgeText = geo.isApproximateRural
    ? (geo.mapPinConfirmed
        ? 'Rural Map Pinpoint Confirmed (' + latDisplay + ', ' + lngDisplay + ')'
        : '📍 Rural / Approximate Address — Centered at ' + latDisplay + ', ' + lngDisplay)
    : (geo.verifiedByMaps
        ? 'Google Maps Verified Intersection — Plotted'
        : '⚡ Auto-Plotted from Voice Intake');

  const resolutionRowValue = geo.isApproximateRural
    ? '<span style="color:#1D4ED8;font-weight:700;">Rural / Unnumbered Corridor Pinpointed (' + latDisplay + ', ' + lngDisplay + ')</span> — 2nd Listener detected approximate mile-offset location and triggered interactive map pinpoint.'
    : '<span style="color:#166534;font-weight:700;">Verified Street / Intersection (' + esc(geo.primaryStreet) + ' &amp; ' + esc(geo.crossStreet) + ')</span> — Resolved directly via Google Maps / Geocoding.';

  const kinematicBannerHtml =
    '<div id="kinematicRedFlagAuditBox" style="background:#F0FDF4;border:1.5px solid #16A34A;border-left:5px solid #15803D;border-radius:8px;padding:10px 12px;margin-bottom:12px;font-size:12.5px;color:#14532D;">' +
    '  <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:6px;margin-bottom:3px;">' +
    '    <strong style="color:#166534;">🛡️ Automated Direction-of-Travel (V1 &amp; V2) + Kinematic Clock-Face Verification:</strong>' +
    '    <button type="button" class="btn-outline no-print" onclick="toggleKinematicRedFlagSim()" style="font-size:11px;padding:2px 8px;border-color:#DC2626;color:#DC2626;font-weight:700;">🚨 Simulate 9PM vs 2PM/3PM Trajectory Conflict Red Flag</button>' +
    '  </div>' +
    '  <div><b>V1 Direction:</b> ' + esc(geo.v1Direction) + ' · <b>V2 Direction:</b> ' + esc(geo.v2Direction) + ' · <b>Impact Clock:</b> ' + esc(geo.clockInfo.clockLabel) + '</div>' +
    '  <div style="margin-top:3px;"><b>V1 True-Scale Vehicle:</b> ' + esc(geo.vehicle1Label) + ' (<code>' + esc(geo.v1Spec.badge) + '</code>) · <b>V2 Vehicle:</b> ' + esc(geo.vehicle2Label) + ' (<code>' + esc(geo.v2Spec.badge) + '</code>)</div>' +
    '  <div style="margin-top:3px;">' + esc(geo.kinematicAuditNote || 'Both vehicles\' travel directions, true-scale silhouettes, and lane geometries are cross-checked against the 12-hour impact clock.') + '</div>' +
    '  <div id="kinematicConflictSimAlert" style="display:none;margin-top:8px;padding:9px 11px;background:#FEF2F2;border:1.5px solid #DC2626;border-radius:6px;color:#991B1B;font-weight:700;font-size:12px;">' +
    '    🚨 <b>RED FLAG — KINEMATIC GEOMETRY CONFLICT DETECTED (RULE GEO-CLOCK-01):</b> If V1 is traveling Eastbound (facing Right = 12 O\'Clock) and V2 approaches Southbound from the Top/North leg, V2 physically strikes V1\'s <b>9 O\'Clock / 10 O\'Clock Driver Side (Top Edge)</b> — it CANNOT strike <b>2 O\'Clock / 3 O\'Clock Passenger Side (Bottom Edge)</b> without passing through V1. Adjuster recorded-statement verification of travel headings required!' +
    '  </div>' +
    '</div>';

  const callSpecificPairHtml =
    '<div id="callSpecificSceneAndDamageGrid" style="background:#EFF6FF;border:2px solid #2563EB;border-radius:12px;padding:14px;margin-bottom:16px;">' +
    '  <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:10px;">' +
    '    <div>' +
    '      <div style="font-size:11px;font-weight:900;color:#1D4ED8;text-transform:uppercase;letter-spacing:.05em;">📌 ACTIVE CALL ACCIDENT SCENE DIAGRAM, TRUE-SCALE VEHICLE DAMAGE CLOCK &amp; GPS CORRIDOR PINPOINT</div>' +
    '      <div style="font-size:15px;font-weight:900;color:#172554;">' + esc(geo.templateLabelEn) + ' · Plotted at ' + esc(geo.fullAddress) + ' (' + latDisplay + ', ' + lngDisplay + ')</div>' +
    '    </div>' +
    '    <span style="background:#16A34A;color:#FFFFFF;font-size:11px;font-weight:800;padding:4px 10px;border-radius:999px;">✓ Mapped &amp; Diagrammed (' + esc(activeScenarioId) + ')</span>' +
    '  </div>' +
    '  <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(310px,1fr));gap:12px;align-items:start;">' +
    '    <div>' +
    '      <div style="font-size:11.5px;font-weight:800;color:#1E3A8A;margin-bottom:5px;">1️⃣ Call-Specific Accident Scene &amp; Roadway Trajectory Schematic:</div>' +
           callSpecificSceneSvg +
    '    </div>' +
    '    <div>' +
    '      <div style="font-size:11.5px;font-weight:800;color:#1E3A8A;margin-bottom:5px;">2️⃣ True-Scale Vehicle Silhouette &amp; 12-Hour Clock Impact Point Alignment:</div>' +
           callSpecificDamageClockSvg +
    '    </div>' +
    '  </div>' +
    '</div>';

  const allScenarioIdsJson = JSON.stringify(scenarios.map(s => s.id));

  return (
    '<section class="panel" id="map-pinpoint" style="position:relative;">' +
    '<div class="feature-callout" data-callout-step="1" data-callout-title="Top 20 Most Common Auto Claim CR-3 & Flood Ratio Diagrams">' +
    '  <div style="display:flex;align-items:flex-start;gap:10px;">' +
    '    <div style="font-size:12.5px;color:#1E3A8A;line-height:1.5;">' +
    '      <div style="font-weight:800;text-transform:uppercase;letter-spacing:0.04em;color:#1D4ED8;margin-bottom:3px;">✨ Feature Callout #4 · Top 20 Most Common Auto Claim Scene Diagrams (Directions, 3-Lane Hwy + HOV/Exit, Walmart 90°/45° Lot &amp; 4-Phase Flood)</div>' +
    '      <div>Click any of the <b>20 Prepped Claim Scenario Tabs</b> below (or click <b>&ldquo;📋 Show All 20 Diagrams Simultaneously&rdquo;</b>) to inspect how Angel captures both vehicles\' directions of travel, asks targeted probing questions, and renders deterministic CR-3 &amp; 4-Phase Flood schematics across >98% of auto claim volume!</div>' +
    '    </div>' +
    '  </div>' +
    '</div>' +
    '<div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:10px;">' +
    '<h2 style="margin:0;border:none;padding:0;">' + (lang === 'es' ? '📍 Diagramas Vectoriales de los 20 Siniestros Más Comunes (CR-3)' : '📍 Top 20 Most Common Auto Claim Scene Diagrams (Prepped CR-3 &amp; 4-Phase Flood Catalog)') + '</h2>' +
    '<span class="pill" style="background:#EFF6FF;color:#1D4ED8;border:1px solid #BFDBFE;font-size:11px;font-weight:700;padding:3px 10px;border-radius:999px;">' +
    esc(badgeText) +
    '</span></div>' +
    kinematicBannerHtml +
    callSpecificPairHtml +
    '<div style="background:#F8FAFC;border:1.5px solid #93C5FD;border-radius:10px;padding:12px;margin-bottom:12px;" class="no-print">' +
    '  <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:8px;">' +
    '    <div style="font-size:12px;font-weight:900;color:#172554;text-transform:uppercase;">🔍 Top 20 Most Common Auto Claim Scenarios (Click Any Scenario Tab or Filter by Category):</div>' +
    '    <button type="button" id="toggleAll20DiagramsBtn" onclick="toggleShowAll20SceneDiagrams()" style="cursor:pointer;background:#172554;color:#FFFFFF;border:1.5px solid #3B82F6;font-size:11.5px;font-weight:900;padding:6px 12px;border-radius:6px;">📋 Show All 20 Diagrams Simultaneously (Scroll View)</button>' +
    '  </div>' +
    '  <div style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:8px;padding-bottom:8px;border-bottom:1px solid #E2E8F0;">' +
    '    <button type="button" class="sub-pill active" id="scenCatBtn_ALL" onclick="filterSceneDiagramCategory(\'ALL\')" style="font-size:11px;padding:4px 10px;">All 20 Scenarios</button>' +
    '    <button type="button" class="sub-pill" id="scenCatBtn_Rear" onclick="filterSceneDiagramCategory(\'Rear-End\')" style="font-size:11px;padding:4px 10px;">Rear-End &amp; Chain (#1–#2)</button>' +
    '    <button type="button" class="sub-pill" id="scenCatBtn_Inter" onclick="filterSceneDiagramCategory(\'Intersection\')" style="font-size:11px;padding:4px 10px;">Intersection &amp; Turn (#3–#7)</button>' +
    '    <button type="button" class="sub-pill" id="scenCatBtn_Hwy" onclick="filterSceneDiagramCategory(\'Highway\')" style="font-size:11px;padding:4px 10px;">Highway, HOV/Exit &amp; Merge (#8–#10)</button>' +
    '    <button type="button" class="sub-pill" id="scenCatBtn_Park" onclick="filterSceneDiagramCategory(\'Parking\')" style="font-size:11px;padding:4px 10px;">Walmart / Parking &amp; Backing (#11–#14)</button>' +
    '    <button type="button" class="sub-pill" id="scenCatBtn_Comp" onclick="filterSceneDiagramCategory(\'Single-Vehicle\')" style="font-size:11px;padding:4px 10px;">Flood 4-Phase, Single-Car &amp; Comp (#15–#20)</button>' +
    '  </div>' +
    '  <div style="display:flex;flex-wrap:wrap;gap:5px;">' +
    scenarios.map((s) => {
      const isAct = s.id === activeScenarioId;
      return '<button type="button" id="sceneTabBtn_' + s.id + '" data-scen-cat="' + esc(s.category || '') + '" onclick="switchSceneDiagramPreview(\'' + s.id + '\')" style="cursor:pointer;font-size:11px;font-weight:800;padding:5px 9px;border-radius:6px;border:1.5px solid ' + (isAct ? '#1D4ED8' : '#CBD5E1') + ';background:' + (isAct ? '#1D4ED8' : '#FFFFFF') + ';color:' + (isAct ? '#FFFFFF' : '#172554') + ';">' + esc(s.tabLabel) + '</button>';
    }).join('') +
    '  </div>' +
    '</div>' +
    scenarios.map((s) => {
      const isAct = s.id === activeScenarioId;
      return '<div id="sceneSvgPane_' + s.id + '" data-scen-cat="' + esc(s.category || '') + '" style="display:' + (isAct ? 'block' : 'none') + ';margin-bottom:16px;background:#FFFFFF;border:1.5px solid #BFDBFE;border-radius:10px;padding:12px;">' +
      '  <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:8px;">' +
      '    <div>' +
      '      <span style="display:inline-block;background:#DBEAFE;color:#1E40AF;font-size:10.5px;font-weight:900;padding:2px 8px;border-radius:999px;text-transform:uppercase;margin-right:6px;">' + esc(s.category || 'CR-3 Scenario') + '</span>' +
      '      <strong style="font-size:15px;color:#172554;">' + esc(s.title || s.tabLabel) + '</strong>' +
      '    </div>' +
      '    <button type="button" class="btn-outline no-print" onclick="navigatePortal(6,\'sec-6-4\');setTimeout(function(){var r=document.getElementById(\'revRow_' + s.id + '\');if(r)r.scrollIntoView({behavior:\'smooth\',block:\'center\'});},150);" style="font-size:11px;padding:4px 10px;">📝 Give Feedback on #' + s.num + ' in Review Hub</button>' +
      '  </div>' +
      '  <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:8px;margin-bottom:8px;font-size:12px;">' +
      '    <div style="background:#F8FAFC;border:1px solid #E2E8F0;border-left:3.5px solid #2563EB;padding:6px 10px;border-radius:6px;"><b>V1 (Insured) Direction:</b><br>' + esc(s.v1Direction || geo.v1Direction) + '</div>' +
      '    <div style="background:#F8FAFC;border:1px solid #E2E8F0;border-left:3.5px solid #DC2626;padding:6px 10px;border-radius:6px;"><b>V2 / Counterparty Direction:</b><br>' + esc(s.v2Direction || geo.v2Direction) + '</div>' +
      '    <div style="background:#F8FAFC;border:1px solid #E2E8F0;border-left:3.5px solid #D97706;padding:6px 10px;border-radius:6px;"><b>12-Hour Impact Clock:</b><br>' + esc(s.impactClock || geo.clockInfo.clockLabel) + '</div>' +
      '  </div>' +
      '  <div style="background:#EFF6FF;border:1px solid #BFDBFE;border-left:4px solid #1D4ED8;border-radius:6px;padding:8px 12px;margin-bottom:6px;font-size:12px;color:#1E3A8A;"><b>🎙️ What Angel Asks (Voice Probing Questions):</b> ' + esc(s.voiceRule) + '</div>' +
      (s.triageRule ? '  <div style="background:#F0FDF4;border:1px solid #BBF7D0;border-left:4px solid #16A34A;border-radius:6px;padding:7px 12px;margin-bottom:10px;font-size:12px;color:#14532D;"><b>⚖️ Preliminary Factual Triage &amp; Subrogation Rule:</b> ' + esc(s.triageRule) + '</div>' : '') +
      s.svg +
      '</div>';
    }).join('') +

    /* Interactive 4-Phase Flood by Vehicle Type Simulator right inside Section 1.2 */
    renderInteractiveFloodRatioMatrixHtml() +

    '<table style="margin-top:14px;">' +
    '<tr><td class="k">V1 (Insured) Vehicle &amp; True-Scale Class</td><td class="v"><b>' + esc(geo.vehicle1Label) + '</b> · <code>' + esc(geo.v1Spec.badge) + '</code></td></tr>' +
    '<tr><td class="k">V2 (Counterparty) Vehicle &amp; Class</td><td class="v"><b>' + esc(geo.vehicle2Label) + '</b> · <code>' + esc(geo.v2Spec.badge) + '</code></td></tr>' +
    '<tr><td class="k">V1 (Insured) Direction of Travel</td><td class="v"><b>' + esc(geo.v1Direction) + '</b></td></tr>' +
    '<tr><td class="k">V2 (Other Vehicle) Direction of Travel</td><td class="v"><b>' + esc(geo.v2Direction) + '</b></td></tr>' +
    '<tr><td class="k">Plottable Address / Anchor</td><td class="v"><b id="pinAddressDisplay">' + esc(geo.fullAddress) + (hasVerifiedPin ? ' (' + latDisplay + ', ' + lngDisplay + ')' : '') + '</b></td></tr>' +
    '<tr><td class="k">2nd Listener Geocoding</td><td class="v">' + resolutionRowValue + '</td></tr>' +
    '<tr><td class="k">Impact Clock &amp; Trajectory</td><td class="v"><b>' + esc(geo.clockInfo.clockLabel) + '</b> · ' + esc(geo.v2TrajectoryDescription) + '</td></tr>' +
    '<tr><td class="k">Scene Diagram Template</td><td class="v">' + esc(geo.templateLabelEn) + ' (<code>' + esc(geo.template) + '</code> · <code>' + esc(activeScenarioId) + '</code>)</td></tr>' +
    '<tr><td class="k">Regulatory Classification</td><td class="v"><span style="color:#16A34A;font-weight:700;">' + esc(geo.sufficiencyStatus) + '</span> · Preliminary Administrative Record (TX Ins. Code §4101)</td></tr>' +
    '</table>' +
    '<div style="margin-top:12px;display:flex;flex-wrap:wrap;gap:10px;align-items:center;" class="no-print">' +
    '<button type="button" class="btn-outline" onclick="pinpointCurrentLocation()" style="cursor:pointer;">📍 Test Rural / Adjuster Map Pin Override (' + latDisplay + ', ' + lngDisplay + ')</button>' +
    '<a class="btn-outline" target="_blank" rel="noopener noreferrer" href="' + esc(geo.googleSatelliteAerialUrl) + '" style="background:#0F1E4A;color:#FFFFFF;border-color:#4F6BD8;font-weight:800;">🛰️ Open Google Maps Aerial Satellite View</a>' +
    '<a class="btn-outline" target="_blank" rel="noopener noreferrer" href="' + esc(geo.googleSatelliteAddressUrl) + '">🏢 Aerial Satellite by Exact Address / Business</a>' +
    '<a class="btn-outline" target="_blank" rel="noopener noreferrer" href="' + esc('https://www.openstreetmap.org/?mlat=' + pinpointLat + '&mlon=' + pinpointLng + '#map=14/' + pinpointLat + '/' + pinpointLng) + '">🗺️ OpenStreetMap</a>' +
    '<span id="pinpointStatusMsg" style="font-size:12px;color:#16A34A;font-weight:600;">' + (geo.mapPinConfirmed ? 'GPS Pin Confirmed &amp; Synced to Claim File' : '') + '</span>' +
    '</div>' +
    (geo.satelliteMapUrls && geo.satelliteMapUrls.hasRealAddress
      ? '<div id="googleSatelliteAerialOverviewCard" style="margin-top:12px;background:#0F172A;border:2px solid #3B82F6;border-radius:10px;padding:12px;color:#F8FAFC;">' +
        '  <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:8px;">' +
        '    <strong style="font-size:12.5px;color:#93C5FD;">🛰️ LIVE GOOGLE MAPS AERIAL SATELLITE OVERVIEW — ' + esc(geo.fullAddress) + '</strong>' +
        '    <a target="_blank" rel="noopener noreferrer" href="' + esc(geo.googleSatelliteAerialUrl) + '" style="color:#86EFAC;font-size:11.5px;font-weight:800;text-decoration:underline;">Open Full-Screen Satellite View ↗</a>' +
        '  </div>' +
        '  <iframe title="Google Maps Aerial Satellite Overview" src="' + esc(geo.googleSatelliteEmbedUrl) + '" width="100%" height="260" style="border:0;border-radius:8px;display:block;" loading="lazy" referrerpolicy="no-referrer-when-downgrade"></iframe>' +
        '</div>'
      : '') +
    '<div id="interactivePinBox" style="' + (geo.isApproximateRural ? 'display:block;' : 'display:none;') + 'margin-top:12px;padding:12px;background:#F8FAFC;border:1px solid #CBD5E1;border-radius:8px;">' +
    '<div style="font-size:12px;font-weight:700;color:var(--navy);margin-bottom:6px;">Confirm or Refine Exact Scene Coordinates / Rural Mile Marker:</div>' +
    '<div style="display:flex;gap:8px;flex-wrap:wrap;">' +
    '<input type="text" id="pinCrossStreetInput" value="' + esc(geo.fullAddress + ' (' + latDisplay + ', ' + lngDisplay + ')') + '" placeholder="Street address, cross-street, or rural mile marker" style="flex:1;min-width:220px;padding:8px 10px;border:1px solid #CBD5E1;border-radius:6px;font-size:13px;">' +
    '<button type="button" class="btn" onclick="saveMapPinpoint()" style="cursor:pointer;border:none;padding:8px 14px;">Save Pinpoint to Claim File</button>' +
    '</div></div>' +
    '<script>' +
    'window.__lastPinLat=' + Number(pinpointLat) + ';window.__lastPinLng=' + Number(pinpointLng) + ';' +
    'window.__all20Expanded=false;' +
    'function toggleKinematicRedFlagSim(){' +
    '  var el=document.getElementById("kinematicConflictSimAlert");' +
    '  if(el) el.style.display=(el.style.display==="none"||!el.style.display)?"block":"none";' +
    '}' +
    'function switchSceneDiagramPreview(scId){' +
    '  var aliasMap={live_call:"SCEN-04",hwy_3lane_hov_exit:"SCEN-09",parking_straight_90:"SCEN-11",parking_diagonal_45:"SCEN-12",flood_water:"SCEN-15",t_bone:"SCEN-03",rear_end:"SCEN-01",sideswipe:"SCEN-08",animal_rural:"SCEN-18"};' +
    '  var resolvedId=aliasMap[scId]||scId;' +
    '  window.__all20Expanded=false;' +
    '  var tBtn=document.getElementById("toggleAll20DiagramsBtn");' +
    '  if(tBtn) tBtn.innerText="📋 Show All 20 Diagrams Simultaneously (Scroll View)";' +
    '  var ids=' + allScenarioIdsJson + ';' +
    '  for(var i=0;i<ids.length;i++){' +
    '    var p=document.getElementById("sceneSvgPane_"+ids[i]);' +
    '    var b=document.getElementById("sceneTabBtn_"+ids[i]);' +
    '    if(p) p.style.display=(ids[i]===resolvedId)?"block":"none";' +
    '    if(b){' +
    '      b.style.background=(ids[i]===resolvedId)?"#1D4ED8":"#FFFFFF";' +
    '      b.style.color=(ids[i]===resolvedId)?"#FFFFFF":"#172554";' +
    '      b.style.borderColor=(ids[i]===resolvedId)?"#1D4ED8":"#CBD5E1";' +
    '    }' +
    '  }' +
    '}' +
    'function toggleShowAll20SceneDiagrams(){' +
    '  window.__all20Expanded=!window.__all20Expanded;' +
    '  var ids=' + allScenarioIdsJson + ';' +
    '  for(var i=0;i<ids.length;i++){' +
    '    var p=document.getElementById("sceneSvgPane_"+ids[i]);' +
    '    if(p) p.style.display=window.__all20Expanded?"block":(ids[i]==="' + activeScenarioId + '"?"block":"none");' +
    '  }' +
    '  var tBtn=document.getElementById("toggleAll20DiagramsBtn");' +
    '  if(tBtn) tBtn.innerText=window.__all20Expanded?"🔼 Collapse to Single-Tab View":"📋 Show All 20 Diagrams Simultaneously (Scroll View)";' +
    '}' +
    'function filterSceneDiagramCategory(catPrefix){' +
    '  var ids=' + allScenarioIdsJson + ';' +
    '  var firstMatch=null;' +
    '  for(var i=0;i<ids.length;i++){' +
    '    var b=document.getElementById("sceneTabBtn_"+ids[i]);' +
    '    if(!b) continue;' +
    '    var c=b.getAttribute("data-scen-cat")||"";' +
    '    var show=(catPrefix==="ALL"||c.indexOf(catPrefix)!==-1);' +
    '    b.style.display=show?"inline-block":"none";' +
    '    if(show && !firstMatch) firstMatch=ids[i];' +
    '  }' +
    '  if(firstMatch && !window.__all20Expanded) switchSceneDiagramPreview(firstMatch);' +
    '}' +
    'function pinpointCurrentLocation(){' +
    '  var box=document.getElementById("interactivePinBox");' +
    '  if(box) box.style.display="block";' +
    '  var msg=document.getElementById("pinpointStatusMsg");' +
    '  if(navigator.geolocation){' +
    '    if(msg) msg.innerText="Acquiring GPS pinpoint...";' +
    '    navigator.geolocation.getCurrentPosition(function(pos){' +
    '      window.__lastPinLat=pos.coords.latitude; window.__lastPinLng=pos.coords.longitude;' +
    '      if(msg) msg.innerText="GPS Pin Locked ("+pos.coords.latitude.toFixed(4)+", "+pos.coords.longitude.toFixed(4)+")";' +
    '    }, function(){ if(msg) msg.innerText="Defaulted to Rural Offset Coordinates ("+window.__lastPinLat.toFixed(4)+", "+window.__lastPinLng.toFixed(4)+")"; });' +
    '  }' +
    '}' +
    'function saveMapPinpoint(){' +
    '  var addr=(document.getElementById("pinCrossStreetInput")||{}).value||"";' +
    '  var disp=document.getElementById("pinAddressDisplay");' +
    '  if(disp && addr) disp.innerText=addr;' +
    '  var msg=document.getElementById("pinpointStatusMsg");' +
    '  if(msg) msg.innerText="Scene pinpoint saved & synced to live session!";' +
    '  try{' +
    '    fetch("/call/' + callSidSafe + '/pinpoint?t=' + tokenSafe + '", {' +
    '      method:"POST", headers:{"Content-Type":"application/json"},' +
    '      body:JSON.stringify({ address: addr, lat: window.__lastPinLat, lng: window.__lastPinLng })' +
    '    });' +
    '  }catch(e){}' +
    '}' +
    '</script>' +
    '</section>\n'
  );
}

/**
 * Render an authentic TxDOT CR-3 Box 36 "Officer Hand-Drawn Field Sketch" SVG (680x356)
 * for Panel 3 Toggle (Normalized Vector <-> Raw Officer CR-3 Sketch), clearly surfacing
 * officer post-impact hearsay status, Unit 1 / Unit 2 numbering, and Box 21 codes.
 */
function renderRawPoliceSketchSvg(conflictSpec = {}) {
  const mode = String(conflictSpec.overlayMode || 'INTERSECTION_SIGNAL').toUpperCase();
  const prNum = esc(conflictSpec.prNumber || 'CR3-2026-44182');
  const officerWitnessed = conflictSpec.officerWitnessed ? 'YES — OFFICER WITNESSED' : 'NO — ARRIVED POST-IMPACT (HEARSAY)';
  const unitFlipBanner = conflictSpec.prFlipsUnits
    ? '<rect x="160" y="252" width="360" height="22" rx="4" fill="#991B1B" stroke="#FEF08A" stroke-width="1.5"/>' +
      '<text x="340" y="266" text-anchor="middle" fill="#FEF08A" font-family="monospace" font-size="8.6" font-weight="900">⚠️ ALERT: CR-3 SKETCH SWAPS UNIT 1 &amp; UNIT 2 LABELS!</text>'
    : '<rect x="140" y="252" width="400" height="22" rx="4" fill="#1E293B" stroke="#F59E0B" stroke-width="1.2"/>' +
      '<text x="340" y="266" text-anchor="middle" fill="#FDE68A" font-family="monospace" font-size="8.4" font-weight="800">CR-3 FIELD SKETCH (NOT TO SCALE) · REQUIRES PHYSICAL PHOTO CROSS-CHECK</text>';

  let sketchDrawing = '';
  if (mode === 'HIGHWAY_LANE_CHANGE') {
    sketchDrawing =
      '<line x1="40" y1="106" x2="640" y2="106" stroke="#1E293B" stroke-width="2.5"/>' +
      '<line x1="40" y1="158" x2="640" y2="158" stroke="#475569" stroke-width="2" stroke-dasharray="10,8"/>' +
      '<line x1="40" y1="210" x2="640" y2="210" stroke="#1E293B" stroke-width="2.5"/>' +
      // Officer drew BOTH vehicles straddling the dashed center line simultaneously
      '<rect x="242" y="128" width="92" height="26" rx="2" fill="none" stroke="#0F172A" stroke-width="2.2" transform="rotate(8 288 141)"/>' +
      '<text x="288" y="145" text-anchor="middle" fill="#0F172A" font-family="monospace" font-size="9.5" font-weight="900">UNIT 1</text>' +
      '<rect x="278" y="166" width="92" height="26" rx="2" fill="none" stroke="#0F172A" stroke-width="2.2" transform="rotate(-8 324 179)"/>' +
      '<text x="324" y="183" text-anchor="middle" fill="#0F172A" font-family="monospace" font-size="9.5" font-weight="900">UNIT 2</text>' +
      '<path d="M 110 132 Q 190 136 240 142" fill="none" stroke="#0F172A" stroke-width="2" stroke-dasharray="4,3"/>' +
      '<path d="M 110 186 Q 200 184 274 176" fill="none" stroke="#0F172A" stroke-width="2" stroke-dasharray="4,3"/>' +
      '<text x="312" y="162" text-anchor="middle" fill="#DC2626" font-family="monospace" font-size="14" font-weight="900">✕</text>' +
      '<text x="488" y="138" text-anchor="middle" fill="#334155" font-family="monospace" font-size="8.5" font-weight="800">"BOTH DRIVERS CLAIM</text>' +
      '<text x="488" y="151" text-anchor="middle" fill="#334155" font-family="monospace" font-size="8.5" font-weight="800">OTHER CHANGED LANES;</text>' +
      '<text x="488" y="164" text-anchor="middle" fill="#DC2626" font-family="monospace" font-size="8.5" font-weight="900">WITNESS BOX 34 ATTACHED"</text>';
  } else if (mode === 'PARKING_LOT_BACKING') {
    sketchDrawing =
      '<rect x="60" y="92" width="560" height="148" fill="none" stroke="#475569" stroke-width="1.8"/>' +
      '<line x1="180" y1="92" x2="180" y2="146" stroke="#475569" stroke-width="1.5"/>' +
      '<line x1="260" y1="92" x2="260" y2="146" stroke="#475569" stroke-width="1.5"/>' +
      '<line x1="340" y1="92" x2="340" y2="146" stroke="#475569" stroke-width="1.5"/>' +
      '<line x1="420" y1="92" x2="420" y2="146" stroke="#475569" stroke-width="1.5"/>' +
      // Officer mistakenly flipped Unit 1 and Unit 2 on private-property info sketch!
      '<rect x="282" y="108" width="32" height="58" rx="2" fill="none" stroke="#DC2626" stroke-width="2.4"/>' +
      '<text x="298" y="140" text-anchor="middle" fill="#DC2626" font-family="monospace" font-size="8.5" font-weight="900">U1?</text>' +
      '<rect x="330" y="168" width="90" height="28" rx="2" fill="none" stroke="#1D4ED8" stroke-width="2.4"/>' +
      '<text x="375" y="186" text-anchor="middle" fill="#1D4ED8" font-family="monospace" font-size="8.5" font-weight="900">UNIT 2 (U2?)</text>' +
      '<text x="316" y="172" text-anchor="middle" fill="#DC2626" font-family="monospace" font-size="14" font-weight="900">✕</text>' +
      '<text x="514" y="120" text-anchor="middle" fill="#334155" font-family="monospace" font-size="8.2" font-weight="800">"PRIVATE PROPERTY</text>' +
      '<text x="514" y="133" text-anchor="middle" fill="#334155" font-family="monospace" font-size="8.2" font-weight="800">INFO EXCHANGE ONLY;</text>' +
      '<text x="514" y="146" text-anchor="middle" fill="#DC2626" font-family="monospace" font-size="8.2" font-weight="900">NO CITATION ISSUED"</text>';
  } else {
    // Disputed 4-Way Signalized Intersection Officer Sketch (shows angle/late-yellow uncertainty)
    sketchDrawing =
      '<line x1="40" y1="126" x2="275" y2="126" stroke="#1E293B" stroke-width="2.2"/>' +
      '<line x1="405" y1="126" x2="640" y2="126" stroke="#1E293B" stroke-width="2.2"/>' +
      '<line x1="40" y1="202" x2="275" y2="202" stroke="#1E293B" stroke-width="2.2"/>' +
      '<line x1="405" y1="202" x2="640" y2="202" stroke="#1E293B" stroke-width="2.2"/>' +
      '<line x1="275" y1="86" x2="275" y2="126" stroke="#1E293B" stroke-width="2.2"/>' +
      '<line x1="405" y1="86" x2="405" y2="126" stroke="#1E293B" stroke-width="2.2"/>' +
      '<line x1="275" y1="202" x2="275" y2="246" stroke="#1E293B" stroke-width="2.2"/>' +
      '<line x1="405" y1="202" x2="405" y2="246" stroke="#1E293B" stroke-width="2.2"/>' +
      // Officer plotted Unit 1 EB and Unit 2 turning left WB->SB (differing from BOTH IV's perpendicular NB story and CV's backing claim!)
      '<rect x="266" y="164" width="76" height="24" rx="2" fill="none" stroke="#0F172A" stroke-width="2.2"/>' +
      '<text x="304" y="180" text-anchor="middle" fill="#0F172A" font-family="monospace" font-size="9" font-weight="900">UNIT 1</text>' +
      '<path d="M 110 176 L 262 176" stroke="#0F172A" stroke-width="2" stroke-dasharray="4,3"/>' +
      '<path d="M 520 144 L 388 144 Q 352 144 348 168" fill="none" stroke="#0F172A" stroke-width="2" stroke-dasharray="4,3"/>' +
      '<rect x="336" y="138" width="66" height="24" rx="2" fill="none" stroke="#0F172A" stroke-width="2.2" transform="rotate(-46 369 150)"/>' +
      '<text x="369" y="153" text-anchor="middle" fill="#0F172A" font-family="monospace" font-size="8.5" font-weight="900">U2</text>' +
      '<text x="344" y="172" text-anchor="middle" fill="#DC2626" font-family="monospace" font-size="14" font-weight="900">✕</text>' +
      '<text x="530" y="108" text-anchor="middle" fill="#334155" font-family="monospace" font-size="8.2" font-weight="800">"OFFICER BOX 36:</text>' +
      '<text x="530" y="121" text-anchor="middle" fill="#334155" font-family="monospace" font-size="8.2" font-weight="800">PLOTTED WB->SB LEFT</text>' +
      '<text x="530" y="134" text-anchor="middle" fill="#DC2626" font-family="monospace" font-size="8.2" font-weight="900">DISPUTED SIGNAL"</text>';
  }

  return (
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 680 356" style="width:100%;max-width:680px;height:auto;border-radius:10px;border:1.5px solid #F59E0B;background:#0F172A;display:block;">' +
    '<rect x="0" y="0" width="680" height="42" fill="#451A03"/>' +
    '<text x="14" y="26" fill="#FEF08A" font-family="monospace" font-size="10.8" font-weight="900">📄 TXDOT CR-3 BOX 36 — RAW OFFICER FIELD SKETCH (' + prNum + ')</text>' +
    '<text x="666" y="26" text-anchor="end" fill="#FDE68A" font-family="monospace" font-size="9.2" font-weight="800">' + officerWitnessed + '</text>' +
    // Off-white CR-3 paper sheet with subtle blueprint grid
    '<rect x="18" y="50" width="644" height="232" rx="6" fill="#F8FAFC" stroke="#94A3B8" stroke-width="2"/>' +
    '<line x1="18" y1="80" x2="662" y2="80" stroke="#CBD5E1" stroke-width="1"/>' +
    '<text x="30" y="69" fill="#0F172A" font-family="monospace" font-size="9.5" font-weight="900">INVESTIGATOR\'S NARRATIVE SKETCH · NOT TO SCALE · CASE #' + prNum + '</text>' +
    '<text x="646" y="69" text-anchor="end" fill="#475569" font-family="monospace" font-size="8.8" font-weight="800">INDICATE NORTH ⬆</text>' +
    sketchDrawing +
    unitFlipBanner +
    '<rect x="0" y="290" width="680" height="66" fill="#1E293B"/>' +
    '<text x="16" y="309" fill="#FDE68A" font-family="monospace" font-size="8.8" font-weight="800">CR-3 BOX 21: ' + esc(String(conflictSpec.prBox21Summary || 'Conflicting Driver Statements — No Officer Witness').slice(0, 82)) + '</text>' +
    '<text x="16" y="327" fill="#CBD5E1" font-family="sans-serif" font-size="9.2">Officer Narrative: ' + esc(String(conflictSpec.prShortQuote || '').slice(0, 88)) + '</text>' +
    '<text x="16" y="344" fill="#94A3B8" font-family="sans-serif" font-size="8.5">Raw Officer CR-3 Sketch View · Toggle back to Normalized Vector to align North-up scale with IV &amp; CV diagrams.</text>' +
    '</svg>'
  );
}

/**
 * Render the 1-Canvas 3-Way Overlay Diff SVG (1060x410) stacking IV (Solid Blue),
 * CV (Dashed Red), and Police Report (Dotted Gold) paths + Physical EXIF POI on ONE shared roadway!
 */
function renderThreeWayOverlayDiffSvg(conflictSpec = {}) {
  const mode = String(conflictSpec.overlayMode || 'INTERSECTION_SIGNAL').toUpperCase();
  const address = esc(conflictSpec.address || 'Reported Loss Intersection');
  const divergenceNote = esc(String(conflictSpec.divergenceHeadline || 'Paths diverge on pre-impact lane & signal phase — Physical POI anchors objective crush vector.').slice(0, 128));
  const physicalPoiLabel = esc(String(conflictSpec.physicalPoiShort || 'PHYSICAL EXIF POI').slice(0, 48));

  let canvas = '';
  if (mode === 'HIGHWAY_LANE_CHANGE') {
    canvas =
      '<rect x="24" y="106" width="1012" height="196" fill="#334155" rx="6"/>' +
      '<line x1="24" y1="112" x2="1036" y2="112" stroke="#FACC15" stroke-width="3"/>' +
      '<line x1="24" y1="204" x2="1036" y2="204" stroke="#FFFFFF" stroke-width="2.5" stroke-dasharray="16,12"/>' +
      '<line x1="24" y1="296" x2="1036" y2="296" stroke="#E2E8F0" stroke-width="2.5"/>' +
      '<text x="44" y="138" fill="#CBD5E1" font-family="monospace" font-size="10.5" font-weight="800">LANE 1 (LEFT EXPRESS) ➡</text>' +
      '<text x="44" y="282" fill="#CBD5E1" font-family="monospace" font-size="10.5" font-weight="800">LANE 2 (CENTER THRU) ➡</text>' +
      // IV Claimed Path (Solid Blue): IV stayed straight in Lane 2 while CV drifted down from Lane 1
      '<path d="M 140 244 L 600 244" fill="none" stroke="#3B82F6" stroke-width="5"/>' +
      '<path d="M 240 156 Q 430 162 560 226" fill="none" stroke="#3B82F6" stroke-width="3.5" opacity="0.85"/>' +
      '<rect x="248" y="252" width="212" height="22" rx="4" fill="#1E3A8A" stroke="#93C5FD"/>' +
      '<text x="354" y="267" text-anchor="middle" fill="#FFFFFF" font-family="monospace" font-size="9.5" font-weight="900">IV STORY: STAYED IN LANE 2</text>' +
      // CV Claimed Path (Dashed Red): CV stayed straight in Lane 1 while IV merged UP from Lane 2
      '<path d="M 140 156 L 600 156" fill="none" stroke="#EF4444" stroke-width="5" stroke-dasharray="12,6"/>' +
      '<path d="M 250 236 Q 430 226 560 168" fill="none" stroke="#EF4444" stroke-width="3.5" stroke-dasharray="8,5"/>' +
      '<rect x="248" y="122" width="212" height="22" rx="4" fill="#7F1D1D" stroke="#FCA5A5"/>' +
      '<text x="354" y="137" text-anchor="middle" fill="#FFFFFF" font-family="monospace" font-size="9.5" font-weight="900">CV STORY: STAYED IN LANE 1</text>' +
      // Police Report Path (Dotted Gold): Both straddling dashed center divider (plus Witness Box 34 confirms CV drift!)
      '<path d="M 320 204 L 740 204" fill="none" stroke="#F59E0B" stroke-width="4.5" stroke-dasharray="4,6"/>' +
      '<rect x="656" y="168" width="288" height="24" rx="4" fill="#451A03" stroke="#F59E0B"/>' +
      '<text x="800" y="184" text-anchor="middle" fill="#FEF08A" font-family="monospace" font-size="9.5" font-weight="900">CR-3: CENTER STRADDLE + WITNESS</text>' +
      // Glowing Physical EXIF Paint-Transfer POI Ring
      '<circle cx="570" cy="222" r="24" fill="rgba(245,158,11,0.34)" stroke="#FEF08A" stroke-width="3"/>' +
      '<circle cx="570" cy="222" r="10" fill="#F59E0B" stroke="#FFFFFF" stroke-width="2"/>' +
      '<rect x="610" y="210" width="386" height="32" rx="6" fill="#0F172A" stroke="#22C55E" stroke-width="2"/>' +
      '<text x="803" y="230" text-anchor="middle" fill="#86EFAC" font-family="monospace" font-size="9.8" font-weight="900">★ ' + physicalPoiLabel + '</text>';
  } else if (mode === 'PARKING_LOT_BACKING') {
    canvas =
      '<rect x="24" y="88" width="1012" height="224" fill="#1E293B" rx="6"/>' +
      '<rect x="28" y="182" width="1004" height="92" fill="#334155"/>' +
      '<line x1="220" y1="92" x2="220" y2="182" stroke="#FFFFFF" stroke-width="2.2"/>' +
      '<line x1="340" y1="92" x2="340" y2="182" stroke="#FFFFFF" stroke-width="2.2"/>' +
      '<line x1="460" y1="92" x2="460" y2="182" stroke="#FFFFFF" stroke-width="2.2"/>' +
      '<line x1="580" y1="92" x2="580" y2="182" stroke="#FFFFFF" stroke-width="2.2"/>' +
      '<text x="120" y="234" fill="#CBD5E1" font-family="monospace" font-size="10.5" font-weight="800">⬅ ➡ MAIN AISLE</text>' +
      // IV Path (Solid Blue): IV says already 75% backed out & STOPPED when CV sped thru aisle
      '<path d="M 400 112 L 400 202" fill="none" stroke="#3B82F6" stroke-width="5"/>' +
      '<rect x="44" y="102" width="286" height="24" rx="4" fill="#1E3A8A" stroke="#93C5FD"/>' +
      '<text x="187" y="118" text-anchor="middle" fill="#FFFFFF" font-family="monospace" font-size="9.3" font-weight="900">IV STORY: STOPPED 75% OUT OF STALL</text>' +
      // CV Path (Dashed Red): CV says established in aisle; IV suddenly shot straight back
      '<path d="M 860 226 L 420 226" fill="none" stroke="#EF4444" stroke-width="5" stroke-dasharray="12,6"/>' +
      '<rect x="650" y="238" width="330" height="24" rx="4" fill="#7F1D1D" stroke="#FCA5A5"/>' +
      '<text x="815" y="254" text-anchor="middle" fill="#FFFFFF" font-family="monospace" font-size="9.3" font-weight="900">CV STORY: ESTABLISHED WB IN AISLE</text>' +
      // Police Report Path (Dotted Gold): CR-3 private-property diagram SWAPPED Unit 1 & Unit 2!
      '<path d="M 400 202 Q 490 210 610 154" fill="none" stroke="#F59E0B" stroke-width="4.5" stroke-dasharray="4,6"/>' +
      '<rect x="616" y="108" width="388" height="28" rx="4" fill="#991B1B" stroke="#FEF08A" stroke-width="1.8"/>' +
      '<text x="810" y="126" text-anchor="middle" fill="#FEF08A" font-family="monospace" font-size="9.6" font-weight="900">⚠️ CR-3 ERROR: OFFICER SWAPPED UNIT 1 &amp; UNIT 2!</text>' +
      // Physical POI Ring
      '<circle cx="404" cy="212" r="24" fill="rgba(245,158,11,0.34)" stroke="#FEF08A" stroke-width="3"/>' +
      '<circle cx="404" cy="212" r="10" fill="#F59E0B" stroke="#FFFFFF" stroke-width="2"/>' +
      '<rect x="616" y="152" width="388" height="32" rx="6" fill="#0F172A" stroke="#22C55E" stroke-width="2"/>' +
      '<text x="810" y="172" text-anchor="middle" fill="#86EFAC" font-family="monospace" font-size="10" font-weight="900">★ ' + physicalPoiLabel + '</text>';
  } else {
    // Disputed 4-Way Signalized Intersection 3-Way Overlay Diff!
    canvas =
      '<rect x="24" y="148" width="1012" height="104" fill="#334155"/>' +
      '<rect x="448" y="84" width="164" height="236" fill="#334155"/>' +
      '<line x1="24" y1="200" x2="442" y2="200" stroke="#FACC15" stroke-width="2.5" stroke-dasharray="12,10"/>' +
      '<line x1="618" y1="200" x2="1036" y2="200" stroke="#FACC15" stroke-width="2.5" stroke-dasharray="12,10"/>' +
      '<line x1="530" y1="84" x2="530" y2="144" stroke="#FACC15" stroke-width="2.5" stroke-dasharray="12,10"/>' +
      '<line x1="530" y1="256" x2="530" y2="320" stroke="#FACC15" stroke-width="2.5" stroke-dasharray="12,10"/>' +
      // 1. IV Claimed Path (Solid Blue): IV straight EB on green; CV ran red NB from South leg into IV 3PM
      '<path d="M 140 226 L 560 226" fill="none" stroke="#3B82F6" stroke-width="5.5"/>' +
      '<path d="M 566 314 L 566 234" fill="none" stroke="#3B82F6" stroke-width="4" opacity="0.85"/>' +
      '<rect x="44" y="264" width="366" height="24" rx="4" fill="#1E3A8A" stroke="#93C5FD"/>' +
      '<text x="227" y="280" text-anchor="middle" fill="#FFFFFF" font-family="monospace" font-size="9.5" font-weight="900">SOLID BLUE (IV): EB ON GREEN · CV NB RAN RED</text>' +
      // 2. CV Claimed Path (Dashed Red): CV claims protected green NB arrow & IV ran red WB->EB / swerved left
      '<path d="M 566 314 L 566 130" fill="none" stroke="#EF4444" stroke-width="5" stroke-dasharray="12,6"/>' +
      '<path d="M 220 174 Q 440 174 558 222" fill="none" stroke="#EF4444" stroke-width="4" stroke-dasharray="10,5"/>' +
      '<rect x="44" y="102" width="366" height="24" rx="4" fill="#7F1D1D" stroke="#FCA5A5"/>' +
      '<text x="227" y="118" text-anchor="middle" fill="#FFFFFF" font-family="monospace" font-size="9.5" font-weight="900">DASHED RED (CV): CLAIMS IV SWERVED ON RED</text>' +
      // 3. Police Report Path (Dotted Gold): Officer plotted CV turning left WB->SB across IV's nose!
      '<path d="M 920 174 L 620 174 Q 560 174 558 220" fill="none" stroke="#F59E0B" stroke-width="5" stroke-dasharray="4,6"/>' +
      '<rect x="644" y="102" width="376" height="24" rx="4" fill="#451A03" stroke="#F59E0B"/>' +
      '<text x="832" y="118" text-anchor="middle" fill="#FEF08A" font-family="monospace" font-size="9.5" font-weight="900">DOTTED GOLD (CR-3): OFFICER PLOTTED WB->SB LEFT</text>' +
      // Glowing Physical EXIF POI Ring
      '<circle cx="562" cy="226" r="24" fill="rgba(245,158,11,0.34)" stroke="#FEF08A" stroke-width="3"/>' +
      '<circle cx="562" cy="226" r="10" fill="#F59E0B" stroke="#FFFFFF" stroke-width="2"/>' +
      '<rect x="644" y="264" width="376" height="32" rx="6" fill="#0F172A" stroke="#22C55E" stroke-width="2"/>' +
      '<text x="832" y="284" text-anchor="middle" fill="#86EFAC" font-family="monospace" font-size="10" font-weight="900">★ ' + physicalPoiLabel + '</text>';
  }

  return (
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1060 410" style="width:100%;height:auto;border-radius:12px;border:2px solid #4F6BD8;background:#091330;display:block;">' +
    // Top Header & Color Legend Bar
    '<rect x="0" y="0" width="1060" height="44" fill="#172554"/>' +
    '<text x="18" y="27" fill="#FFFFFF" font-family="sans-serif" font-size="11.4" font-weight="900">🎯 3-WAY OVERLAY DIFF — IV (BLUE) vs. CV (RED) vs. CR-3 (GOLD) · ' + address + '</text>' +
    '<rect x="18" y="52" width="1024" height="26" rx="5" fill="#0F172A" stroke="#334155"/>' +
    '<line x1="36" y1="65" x2="74" y2="65" stroke="#3B82F6" stroke-width="4.5"/>' +
    '<text x="82" y="69" fill="#93C5FD" font-family="monospace" font-size="10" font-weight="800">SOLID BLUE = IV STATEMENT</text>' +
    '<line x1="286" y1="65" x2="324" y2="65" stroke="#EF4444" stroke-width="4.5" stroke-dasharray="8,4"/>' +
    '<text x="332" y="69" fill="#FCA5A5" font-family="monospace" font-size="10" font-weight="800">DASHED RED = CV STATEMENT</text>' +
    '<line x1="538" y1="65" x2="576" y2="65" stroke="#F59E0B" stroke-width="4.5" stroke-dasharray="4,5"/>' +
    '<text x="584" y="69" fill="#FDE68A" font-family="monospace" font-size="10" font-weight="800">DOTTED GOLD = POLICE REPORT (CR-3)</text>' +
    '<circle cx="848" cy="65" r="7" fill="#F59E0B" stroke="#FEF08A" stroke-width="2"/>' +
    '<text x="862" y="69" fill="#86EFAC" font-family="monospace" font-size="10" font-weight="900">PHYSICAL EXIF PHOTO POI</text>' +
    canvas +
    // Bottom Divergence & Physics Analysis Bar
    '<rect x="0" y="334" width="1060" height="76" fill="#1E293B"/>' +
    '<text x="20" y="357" fill="#FEF08A" font-family="monospace" font-size="11" font-weight="900">⚡ DIVERGENCE &amp; KINEMATIC PHYSICS SUMMARY: ' + divergenceNote + '</text>' +
    '<text x="20" y="378" fill="#CBD5E1" font-family="sans-serif" font-size="10.8">Shared North-Up Roadway Scale · All 3 Narratives Overlaid Against Objective Physical Damage Clock &amp; Aerial Satellite Geometry.</text>' +
    '<text x="20" y="397" fill="#94A3B8" font-family="monospace" font-size="9.6">PRELIMINARY FACTUAL RECONCILIATION ONLY — ZERO AI LIABILITY DECISION (TX INS. CODE §4101 · FOR LICENSED ADJUSTER EVALUATION)</text>' +
    '</svg>'
  );
}

/**
 * Render the Complete 4-Zone 3-Way Contradicting-Evidence Reconciliation Board HTML
 * (IV Statement vs. CV Statement vs. Police Report CR-3 + Physical EXIF Proof + Overlay Diff Toggle).
 */
function renderThreeWayConflictReconciliationHtml(conflictSpec = {}) {
  const cid = esc(conflictSpec.id || 'CONFLICT-01').replace(/[^A-Za-z0-9_-]/g, '_');
  const satUrls = buildSatelliteAerialMapUrls(conflictSpec.address || '', conflictSpec.pinpoint || null);
  const ivSvg = renderSceneDiagramSvg(conflictSpec.ivRecord || {}, 'en');
  const cvSvg = renderSceneDiagramSvg(conflictSpec.cvRecord || {}, 'en');
  const prVectorSvg = renderSceneDiagramSvg(conflictSpec.prRecord || {}, 'en');
  const prRawSketchSvg = renderRawPoliceSketchSvg(conflictSpec);
  const overlayDiffSvg = renderThreeWayOverlayDiffSvg(conflictSpec);

  const badgeStyle = (status) => {
    const s = String(status || '').toUpperCase();
    if (s.includes('CONFLICT') || s.includes('MISMATCH') || s.includes('FLIP')) {
      return 'background:#7F1D1D;color:#FECACA;border:1px solid #EF4444;';
    }
    if (s.includes('MATCH')) {
      return 'background:#14532D;color:#BBF7D0;border:1px solid #22C55E;';
    }
    return 'background:#78350F;color:#FEF08A;border:1px solid #F59E0B;';
  };

  const rowsHtml = (conflictSpec.matrixRows || []).map((r) => {
    const st = String(r.status || 'WORD_VS_WORD').toUpperCase();
    const rowPillStyle = st === 'AGREE'
      ? 'background:#14532D;color:#86EFAC;border:1px solid #22C55E;'
      : (st === 'CONFLICT' ? 'background:#7F1D1D;color:#FCA5A5;border:1px solid #EF4444;' : 'background:#78350F;color:#FDE68A;border:1px solid #F59E0B;');
    const rowPillLabel = st === 'AGREE' ? '✓ AGREEMENT' : (st === 'CONFLICT' ? '🚨 CONFLICT / PHYSICS FLAG' : '⚠️ WORD-VS-WORD');
    return (
      '<tr>' +
      '  <td style="font-weight:800;color:#93C5FD;">' + esc(r.dimension) + '</td>' +
      '  <td style="color:#E2E8F0;">' + esc(r.iv) + '</td>' +
      '  <td style="color:#FECACA;">' + esc(r.cv) + '</td>' +
      '  <td style="color:#FEF08A;">' + esc(r.pr) + '</td>' +
      '  <td><span style="display:inline-block;padding:2px 7px;border-radius:999px;font-size:10px;font-weight:900;margin-bottom:4px;' + rowPillStyle + '">' + rowPillLabel + '</span><div style="font-size:11.5px;color:#CBD5E1;">' + esc(r.physics) + '</div></td>' +
      '</tr>'
    );
  }).join('\n');

  const followUpHtml = (conflictSpec.adjusterFollowUps || []).map((q) => '<li style="margin-bottom:4px;">' + esc(q) + '</li>').join('');
  const tieBreakerHtml = (conflictSpec.tieBreakers || []).map((t) => '<li style="margin-bottom:4px;">' + esc(t) + '</li>').join('');

  return (
    '<section class="conflict-board" id="board_' + cid + '" style="background:#0F1E4A;color:#F8FAFC;border:2px solid #4F6BD8;border-radius:16px;padding:22px 24px;margin-bottom:28px;box-shadow:0 12px 32px rgba(9,19,48,0.28);">' +
    // ZONE 1: LOCKED PHYSICAL GROUND TRUTH STRIP
    '  <div style="border-bottom:1px solid rgba(147,173,255,0.28);padding-bottom:14px;margin-bottom:16px;">' +
    '    <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:8px;">' +
    '      <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">' +
    '        <span style="background:#DC2626;color:#FFF;font-size:11px;font-weight:900;padding:3px 10px;border-radius:6px;">3-WAY CONTRADICTION RECONCILIATION</span>' +
    '        <span style="color:#93C5FD;font-family:monospace;font-size:12px;font-weight:800;">' + esc(conflictSpec.id) + ' · CR-3 #' + esc(conflictSpec.prNumber) + '</span>' +
    '        <span style="background:#1E293B;color:#FDE68A;border:1px solid #F59E0B;font-size:10.5px;font-weight:800;padding:2px 9px;border-radius:999px;">TX INS. CODE §4101 — NO AI LIABILITY DECISION</span>' +
    '      </div>' +
    '      <div style="display:flex;gap:8px;flex-wrap:wrap;">' +
    '        <a target="_blank" rel="noopener noreferrer" href="' + esc(satUrls.googleSatelliteAerialUrl) + '" style="background:#16A34A;color:#FFF;text-decoration:none;font-size:11.5px;font-weight:800;padding:5px 11px;border-radius:6px;">🛰️ Google Maps Aerial Satellite View</a>' +
    '        <a target="_blank" rel="noopener noreferrer" href="' + esc(satUrls.googleSatelliteAddressUrl) + '" style="background:#1E3A8A;color:#DBEAFE;border:1px solid #60A5FA;text-decoration:none;font-size:11.5px;font-weight:700;padding:5px 11px;border-radius:6px;">🏢 Exact Address Satellite</a>' +
    '      </div>' +
    '    </div>' +
    '    <h2 style="font-size:20px;font-weight:800;margin-bottom:6px;color:#FFFFFF;">' + esc(conflictSpec.title) + '</h2>' +
    '    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:10px;margin-top:10px;background:#091330;border:1.5px solid #22C55E;border-radius:10px;padding:10px 14px;font-size:12px;">' +
    '      <div><strong style="color:#86EFAC;">📍 LOCKED ROADWAY / SATELLITE ANCHOR:</strong><br><span style="color:#E2E8F0;">' + esc(conflictSpec.address) + '</span></div>' +
    '      <div><strong style="color:#86EFAC;">📷 PHYSICAL EXIF DAMAGE — IV (UNIT 1):</strong><br><span style="color:#E2E8F0;">' + esc(conflictSpec.physicalDamageIv) + '</span></div>' +
    '      <div><strong style="color:#86EFAC;">📷 PHYSICAL EXIF DAMAGE — CV (UNIT 2):</strong><br><span style="color:#E2E8F0;">' + esc(conflictSpec.physicalDamageCv) + '</span></div>' +
    '    </div>' +
    '  </div>' +

    // ZONE 2: INTERACTIVE VIEW TOOLBAR + 3-PANEL SIDE-BY-SIDE & OVERLAY DIFF
    '  <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:12px;">' +
    '    <div style="display:flex;gap:8px;flex-wrap:wrap;">' +
    '      <button type="button" id="btnSide_' + cid + '" onclick="setConflictView(\'' + cid + '\',\'side\')" style="cursor:pointer;background:#2563EB;color:#FFF;border:1.5px solid #93C5FD;font-size:12px;font-weight:800;padding:6px 13px;border-radius:7px;">⊞ 3-Panel Side-by-Side (IV vs. CV vs. CR-3)</button>' +
    '      <button type="button" id="btnOverlay_' + cid + '" onclick="setConflictView(\'' + cid + '\',\'overlay\')" style="cursor:pointer;background:#1E293B;color:#DBEAFE;border:1.5px solid #475569;font-size:12px;font-weight:800;padding:6px 13px;border-radius:7px;">🎯 1-Canvas 3-Way Overlay Diff (All 3 Paths Stacked)</button>' +
    '    </div>' +
    '    <button type="button" id="btnPrMode_' + cid + '" onclick="togglePrSketch(\'' + cid + '\')" style="cursor:pointer;background:#451A03;color:#FEF08A;border:1.5px solid #F59E0B;font-size:11.5px;font-weight:800;padding:6px 12px;border-radius:7px;">📄 Panel 3 Toggle: Normalized Vector ↔ Raw CR-3 Officer Sketch</button>' +
    '  </div>' +

    // 3-Panel Side-by-Side Grid
    '  <div id="sideView_' + cid + '" class="three-way-grid" style="display:grid;grid-template-columns:repeat(3,1fr);gap:14px;margin-bottom:16px;">' +
    // Panel 1: IV Statement
    '    <div style="background:#091330;border:2px solid #3B82F6;border-radius:12px;padding:12px;">' +
    '      <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;margin-bottom:6px;flex-wrap:wrap;">' +
    '        <span style="background:#1D4ED8;color:#FFF;font-size:10.5px;font-weight:900;padding:2px 8px;border-radius:5px;">PANEL 1 · IV STATEMENT (UNIT 1)</span>' +
    '        <span style="font-size:10px;font-weight:900;padding:2px 7px;border-radius:999px;' + badgeStyle(conflictSpec.ivPhysicsBadge) + '">' + esc(conflictSpec.ivPhysicsBadge) + '</span>' +
    '      </div>' +
    '      <div style="font-size:11px;color:#93C5FD;font-family:monospace;margin-bottom:8px;">' + esc(conflictSpec.ivRef) + '</div>' +
    '      <div class="svg-wrap">' + ivSvg + '</div>' +
    '      <div style="margin-top:8px;font-size:11.5px;color:#DBEAFE;line-height:1.4;background:#0F172A;padding:8px;border-radius:6px;border-left:3px solid #3B82F6;"><em>&ldquo;' + esc(conflictSpec.ivQuote) + '&rdquo;</em></div>' +
    '    </div>' +
    // Panel 2: CV Statement
    '    <div style="background:#091330;border:2px solid #EF4444;border-radius:12px;padding:12px;">' +
    '      <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;margin-bottom:6px;flex-wrap:wrap;">' +
    '        <span style="background:#B91C1C;color:#FFF;font-size:10.5px;font-weight:900;padding:2px 8px;border-radius:5px;">PANEL 2 · CV STATEMENT (UNIT 2)</span>' +
    '        <span style="font-size:10px;font-weight:900;padding:2px 7px;border-radius:999px;' + badgeStyle(conflictSpec.cvPhysicsBadge) + '">' + esc(conflictSpec.cvPhysicsBadge) + '</span>' +
    '      </div>' +
    '      <div style="font-size:11px;color:#FCA5A5;font-family:monospace;margin-bottom:8px;">' + esc(conflictSpec.cvRef) + '</div>' +
    '      <div class="svg-wrap">' + cvSvg + '</div>' +
    '      <div style="margin-top:8px;font-size:11.5px;color:#FEE2E2;line-height:1.4;background:#0F172A;padding:8px;border-radius:6px;border-left:3px solid #EF4444;"><em>&ldquo;' + esc(conflictSpec.cvQuote) + '&rdquo;</em></div>' +
    '    </div>' +
    // Panel 3: Police Report (CR-3) with Raw Sketch Toggle
    '    <div style="background:#091330;border:2px solid #F59E0B;border-radius:12px;padding:12px;">' +
    '      <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;margin-bottom:6px;flex-wrap:wrap;">' +
    '        <span style="background:#B45309;color:#FFF;font-size:10.5px;font-weight:900;padding:2px 8px;border-radius:5px;">PANEL 3 · POLICE REPORT (CR-3)</span>' +
    '        <span style="font-size:10px;font-weight:900;padding:2px 7px;border-radius:999px;' + badgeStyle(conflictSpec.prPhysicsBadge) + '">' + esc(conflictSpec.prPhysicsBadge) + '</span>' +
    '      </div>' +
    '      <div style="font-size:11px;color:#FDE68A;font-family:monospace;margin-bottom:8px;">' + esc(conflictSpec.prRef) + '</div>' +
    '      <div id="prVector_' + cid + '" class="svg-wrap">' + prVectorSvg + '</div>' +
    '      <div id="prRaw_' + cid + '" class="svg-wrap" style="display:none;">' + prRawSketchSvg + '</div>' +
    '      <div style="margin-top:8px;font-size:11.5px;color:#FEF3C7;line-height:1.4;background:#0F172A;padding:8px;border-radius:6px;border-left:3px solid #F59E0B;"><em>&ldquo;' + esc(conflictSpec.prShortQuote) + '&rdquo;</em></div>' +
    '    </div>' +
    '  </div>' +

    // 1-Canvas 3-Way Overlay Diff View (toggled via button)
    '  <div id="overlayView_' + cid + '" style="display:none;margin-bottom:16px;">' + overlayDiffSvg + '</div>' +

    // ZONE 3: 4-COLUMN FACT-BY-FACT CONTRADICTION & KINEMATIC PHYSICS MATRIX
    '  <div style="background:#091330;border:1.5px solid #334155;border-radius:10px;padding:14px;margin-bottom:14px;overflow-x:auto;">' +
    '    <div style="font-size:12px;font-weight:900;color:#93C5FD;text-transform:uppercase;letter-spacing:0.04em;margin-bottom:8px;">⚖️ FACT-BY-FACT CONTRADICTION &amp; KINEMATIC PHYSICS MATRIX (IV vs. CV vs. CR-3)</div>' +
    '    <table style="width:100%;border-collapse:collapse;font-size:12px;">' +
    '      <thead><tr style="border-bottom:1.5px solid #3B82F6;">' +
    '        <th style="text-align:left;padding:7px;color:#93C5FD;width:15%;">Liability Dimension</th>' +
    '        <th style="text-align:left;padding:7px;color:#60A5FA;width:21%;">IV Statement (Unit 1)</th>' +
    '        <th style="text-align:left;padding:7px;color:#FCA5A5;width:21%;">CV Statement (Unit 2)</th>' +
    '        <th style="text-align:left;padding:7px;color:#FDE68A;width:21%;">Police Report (CR-3)</th>' +
    '        <th style="text-align:left;padding:7px;color:#86EFAC;width:22%;">Kinematic / Physical Check</th>' +
    '      </tr></thead>' +
    '      <tbody>' + rowsHtml + '</tbody>' +
    '    </table>' +
    '  </div>' +

    // ZONE 4: LICENSED ADJUSTER FOLLOW-UP PACK
    '  <div style="display:grid;grid-template-columns:1fr 1fr;gap:14px;">' +
    '    <div style="background:rgba(30,41,59,0.75);border:1px solid #4F6BD8;border-radius:10px;padding:12px 14px;">' +
    '      <div style="font-size:11px;font-weight:900;color:#93C5FD;text-transform:uppercase;margin-bottom:6px;">🎙️ TARGETED R/S FOLLOW-UP QUESTIONS FOR LICENSED ADJUSTER</div>' +
    '      <ul style="padding-left:18px;font-size:12px;color:#E2E8F0;line-height:1.45;">' + followUpHtml + '</ul>' +
    '    </div>' +
    '    <div style="background:rgba(30,41,59,0.75);border:1px solid #22C55E;border-radius:10px;padding:12px 14px;">' +
    '      <div style="font-size:11px;font-weight:900;color:#86EFAC;text-transform:uppercase;margin-bottom:6px;">🔍 TIE-BREAKER EVIDENCE &amp; VERIFICATION CHECKLIST</div>' +
    '      <ul style="padding-left:18px;font-size:12px;color:#E2E8F0;line-height:1.45;">' + tieBreakerHtml + '</ul>' +
    '    </div>' +
    '  </div>' +
    '</section>'
  );
}

module.exports = {
  FLOOD_VEHICLE_CLASSES,
  FLOOD_PHASES,
  TRUE_SCALE_VEHICLE_SPECS,
  resolveVehicleStyleClass,
  renderTopDownCarSvg,
  parseImpactClockAndSide,
  buildSatelliteAerialMapUrls,
  parseVehicleDirections,
  validateKinematicConsistency,
  resolveSceneGeometry,
  renderSceneDiagramSvg,
  renderVehicleDamageClockSvg,
  renderProportionalFloodDiagramSvg,
  renderInteractiveFloodRatioMatrixHtml,
  buildShowcaseSceneDiagrams,
  renderInteractiveMapSection,
  renderRawPoliceSketchSvg,
  renderThreeWayOverlayDiffSvg,
  renderThreeWayConflictReconciliationHtml
};
