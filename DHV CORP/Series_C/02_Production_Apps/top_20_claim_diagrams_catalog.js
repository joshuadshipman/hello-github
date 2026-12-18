/**
 * Top 20 Most Common Auto Claim Scene Diagrams & Voice Probing Catalog (v1.0)
 * ===========================================================================
 * Preps all 20 of the most common personal & commercial auto claim scenarios
 * (covering >98% of carrier FNOL volume) with:
 *   1. Deterministic TxDOT CR-3 / Hydrological Vector SVG (680x356)
 *   2. Explicit V1 Direction of Travel + V2 Direction of Travel
 *   3. 12-Hour Clock-Face Impact Point & Kinematic Verification
 *   4. Exact Voice Intake Probing Questions Angel asks when detected
 *   5. Preliminary Factual Triage & Subrogation Rule (TX Ins. Code §4101)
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

function carBox(x, y, w, h, fill, stroke, label1, label2, dir = 'right') {
  const sde = require('./scene_diagram_engine');
  const orient = dir === 'up' ? 'vertical_up' : dir === 'down' ? 'vertical_down' : dir === 'left' ? 'horizontal_left' : 'horizontal_right';
  const combined = ((label1 || '') + ' ' + (label2 || '')).toLowerCase();
  let vStyle = 'large_suv';
  if (/18-wheeler|semi|tractor/i.test(combined) || w >= 145) vStyle = 'semi';
  else if (/f-150|truck|pickup|ram/i.test(combined)) vStyle = 'truck';
  else if (/rav4|cr-v|small suv/i.test(combined)) vStyle = 'small_suv';
  else if (/sedan|camry|accord|altima/i.test(combined)) vStyle = 'sedan';
  else if (/V2/i.test(label1 || '')) vStyle = 'small_suv';
  const roofFill = /DC2626/i.test(fill) ? '#991B1B' : /475569|64748B/i.test(fill) ? '#334155' : '#1D4ED8';
  return sde.renderTopDownCarSvg(x, y, w, h, fill, stroke, roofFill, label1, label2, orient, false, vStyle);
}

function wrapCr3Svg(title, statusBadge, v1Dir, v2Dir, impactClock, bodySvg, footerNote) {
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 680 356" style="width:100%;max-width:680px;height:auto;border-radius:10px;border:1.5px solid #3B82F6;background:#0F172A;display:block;box-shadow:0 8px 24px rgba(15,23,42,0.18);">` +
    `<rect x="0" y="0" width="680" height="40" fill="#172554"/>` +
    `<text x="14" y="25" fill="#FFFFFF" font-family="sans-serif" font-size="12" font-weight="800">🗺️ ${esc(title)}</text>` +
    `<text x="666" y="25" text-anchor="end" fill="#93C5FD" font-family="monospace" font-size="10.5" font-weight="800">${esc(statusBadge)}</text>` +
    `<rect x="16" y="44" width="648" height="236" fill="#0B132B" rx="6"/>` +
    bodySvg +
    `<g transform="translate(628, 50)">` +
    `<circle cx="16" cy="16" r="14" fill="#1E293B" stroke="#60A5FA" stroke-width="1.5"/>` +
    `<polygon points="16,4 20,21 16,17 12,21" fill="#3B82F6"/>` +
    `<text x="16" y="28" text-anchor="middle" fill="#FFFFFF" font-family="sans-serif" font-size="7.5" font-weight="800">N</text>` +
    `</g>` +
    `<rect x="0" y="284" width="680" height="72" fill="#1E293B"/>` +
    `<text x="14" y="303" fill="#86EFAC" font-family="monospace" font-size="10" font-weight="800">DIRECTIONS: V1 = ${esc(v1Dir)} · V2 = ${esc(v2Dir)}</text>` +
    `<text x="14" y="321" fill="#FDE68A" font-family="sans-serif" font-size="10.5" font-weight="700">🎯 Impact Clock: ${esc(impactClock)} · ${esc(footerNote)}</text>` +
    `<text x="14" y="340" fill="#94A3B8" font-family="sans-serif" font-size="9">Preliminary Factual CR-3 Schematic (TX Ins. Code §4101 — Formal liability reserved for licensed adjuster).</text>` +
    `</svg>`
  );
}

function buildTop20CommonClaimDiagrams(sceneDiagramEngine, demoRecord) {
  const list = [
    // #1: 2-Vehicle Rear-End Collision (Stopped at Light/Traffic)
    {
      num: 1,
      id: 'SCEN-01',
      shortTab: '#1 Rear-End (2-Car · 6PM)',
      title: '1. Two-Vehicle Rear-End Collision (Stopped at Signal / Traffic — 6 O\'Clock)',
      category: 'Rear-End & Collinear',
      v1Direction: 'Eastbound (EB — Stopped at Red Light)',
      v2Direction: 'Eastbound (EB — Following in Same Lane)',
      impactClock: 'V1: 6 O\'Clock Rear · V2: 12 O\'Clock Front',
      voiceQuestions: '1) Were you completely stopped or slowing down? 2) Which direction and lane were you in? 3) Did the driver behind you brake or swerve before impact? 4) Were you pushed into any vehicle ahead?',
      triageRule: 'Clear collinear rear-end (TxDOT §545.062 following distance); prime subrogation recovery candidate.',
      svg: wrapCr3Svg(
        'SCENARIO #1 · TWO-VEHICLE REAR-END COLLISION (STOPPED AT RED LIGHT)',
        '6PM REAR IMPACT',
        'Eastbound (Stopped at Stop Bar)',
        'Eastbound (Following Behind V1)',
        'V1 Rear (6 O\'Clock) struck by V2 Front (12 O\'Clock)',
        `<rect x="20" y="106" width="640" height="112" fill="#334155"/>` +
        `<line x1="20" y1="112" x2="660" y2="112" stroke="#FACC15" stroke-width="2.5"/>` +
        `<line x1="20" y1="162" x2="660" y2="162" stroke="#E2E8F0" stroke-width="2" stroke-dasharray="14,10"/>` +
        `<line x1="540" y1="162" x2="540" y2="218" stroke="#FFFFFF" stroke-width="4"/>` +
        `<circle cx="556" cy="188" r="9" fill="#EF4444" stroke="#FFFFFF" stroke-width="1.5"/>` +
        `<text x="340" y="92" text-anchor="middle" fill="#93C5FD" font-family="sans-serif" font-size="11" font-weight="800">➡ V1 &amp; V2 TRAVEL DIRECTION: EASTBOUND (EB) IN RIGHT LANE</text>` +
        carBox(390, 171, 122, 36, '#2563EB', '#93C5FD', 'V1 (Insured EB)', 'Stopped (0 mph)') +
        `<line x1="130" y1="189" x2="245" y2="189" stroke="#FCA5A5" stroke-width="3" stroke-dasharray="6,4"/>` +
        carBox(250, 171, 120, 36, '#DC2626', '#FCA5A5', 'V2 (Adverse EB)', 'Failed to Stop') +
        `<circle cx="380" cy="189" r="15" fill="#F59E0B" stroke="#FEF3C7" stroke-width="2.5"/>` +
        `<text x="380" y="193" text-anchor="middle" fill="#0F172A" font-family="sans-serif" font-size="10" font-weight="900">6PM</text>`,
        'V1 stationary at red signal; V2 failed to control speed.'
      )
    },

    // #2: 3-Vehicle Chain-Reaction Rear-End Pileup (1 Impact vs 2 Impacts)
    {
      num: 2,
      id: 'SCEN-02',
      shortTab: '#2 Chain-Reaction (3+ Cars)',
      title: '2. Multi-Vehicle Chain-Reaction Rear-End Pileup (1 vs. 2 Impacts Felt — 6PM & 12PM)',
      category: 'Rear-End & Collinear',
      v1Direction: 'Eastbound (EB — Middle Vehicle #2 Stopped)',
      v2Direction: 'Eastbound (EB — Rear Striking Vehicle #3 Pushing V1 into Lead Vehicle #1)',
      impactClock: 'V1: 6 O\'Clock Rear AND 12 O\'Clock Front',
      voiceQuestions: '1) Were you stopped behind the lead car BEFORE being hit from behind? 2) CRITICAL: How many impacts did you feel (1 push from behind vs. 2 separate impacts)? 3) Which car were you in the chain (Lead #1, Middle #2, or Rear #3)?',
      triageRule: 'Number of impacts felt by Lead Car (#1) determines whether Middle Car (V1) hit #1 first (2 impacts) or was pushed into #1 by Rear Car V3 (1 impact = 100% V3 fault).',
      svg: wrapCr3Svg(
        'SCENARIO #2 · 3-VEHICLE CHAIN-REACTION REAR-END PILEUP (1 vs. 2 IMPACTS)',
        '6PM + 12PM CHAIN',
        'Eastbound (Middle Car Stopped)',
        'Eastbound (V3 Rear-Ended V1 -> Pushed into Lead Car)',
        'V1 Rear (6PM) & Front (12PM) — Single Push vs Double Impact Check',
        `<rect x="20" y="106" width="640" height="112" fill="#334155"/>` +
        `<line x1="20" y1="162" x2="660" y2="162" stroke="#E2E8F0" stroke-width="2" stroke-dasharray="14,10"/>` +
        `<text x="340" y="92" text-anchor="middle" fill="#93C5FD" font-family="sans-serif" font-size="11" font-weight="800">➡ 3-CAR EASTBOUND CHAIN: V3 (STRIKING) ➔ V1 (INSURED MIDDLE) ➔ LEAD CAR</text>` +
        carBox(475, 171, 114, 36, '#475569', '#CBD5E1', 'Lead Car (EB)', 'Felt 1 Impact Only') +
        carBox(315, 171, 118, 36, '#2563EB', '#93C5FD', 'V1 (Insured EB)', 'Pushed Forward') +
        carBox(155, 171, 118, 36, '#DC2626', '#FCA5A5', 'V3 (Striking EB)', 'High Speed Impact') +
        `<circle cx="294" cy="189" r="14" fill="#F59E0B" stroke="#FEF3C7" stroke-width="2"/>` +
        `<text x="294" y="193" text-anchor="middle" fill="#0F172A" font-family="sans-serif" font-size="9.5" font-weight="900">6PM</text>` +
        `<circle cx="454" cy="189" r="14" fill="#F59E0B" stroke="#FEF3C7" stroke-width="2"/>` +
        `<text x="454" y="193" text-anchor="middle" fill="#0F172A" font-family="sans-serif" font-size="9" font-weight="900">12PM</text>`,
        'Probes whether Lead Driver felt 1 impact (V3 100% fault) or 2 impacts.'
      )
    },

    // #3: Unprotected Left-Turn Across Oncoming Traffic
    {
      num: 3,
      id: 'SCEN-03',
      shortTab: '#3 Unprotected Left-Turn',
      title: '3. Unprotected Left-Turn Across Oncoming Straight Traffic (Solid Green Yield — 1–2PM)',
      category: 'Intersection & Left-Turn',
      v1Direction: 'Eastbound (EB — Going Straight on Solid Green)',
      v2Direction: 'Westbound Turning Left to Southbound (Across V1\'s Path)',
      impactClock: 'V1: 12–2 O\'Clock Front-Right · V2: 2–3 O\'Clock Passenger Side',
      voiceQuestions: '1) Which direction were you traveling and which direction was the other vehicle coming from? 2) Did the left-turning driver have a solid green ball (yield) or a green arrow? 3) Which lane of the cross-street did impact occur in?',
      triageRule: 'TxDOT §545.152: Vehicle turning left on solid green ball must yield right-of-way to oncoming straight traffic.',
      svg: wrapCr3Svg(
        'SCENARIO #3 · UNPROTECTED LEFT-TURN ACROSS ONCOMING STRAIGHT TRAFFIC',
        'TXDOT §545.152',
        'Eastbound (Straight on Solid Green)',
        'Westbound Turning Left (Southbound) Across V1',
        '1–2 O\'Clock Front-Right Corner Impact',
        `<rect x="20" y="122" width="640" height="96" fill="#334155"/>` +
        `<rect x="280" y="44" width="120" height="236" fill="#334155"/>` +
        `<line x1="20" y1="170" x2="275" y2="170" stroke="#FACC15" stroke-width="2.5"/>` +
        `<line x1="405" y1="170" x2="660" y2="170" stroke="#FACC15" stroke-width="2.5"/>` +
        `<line x1="120" y1="192" x2="245" y2="192" stroke="#60A5FA" stroke-width="3" stroke-dasharray="6,4"/>` +
        carBox(250, 174, 108, 34, '#2563EB', '#93C5FD', 'V1 (Straight EB)', 'Solid Green ROW') +
        `<path d="M 520 145 L 365 145 Q 340 148 345 185" fill="none" stroke="#FCA5A5" stroke-width="3" stroke-dasharray="5,4"/>` +
        `<g transform="translate(352, 148) rotate(55)">` +
        carBox(0, 0, 96, 32, '#DC2626', '#FCA5A5', 'V2 (WB -> SB)', 'Failed to Yield') +
        `</g>` +
        `<circle cx="355" cy="184" r="15" fill="#F59E0B" stroke="#FEF3C7" stroke-width="2.5"/>` +
        `<text x="355" y="188" text-anchor="middle" fill="#0F172A" font-family="sans-serif" font-size="9.5" font-weight="900">1-2PM</text>`,
        'Westbound V2 turned left across Eastbound V1 without yielding.'
      )
    },

    // #4: Protected Green Arrow Left-Turn vs Red-Light Runner (This Demo Call)
    {
      num: 4,
      id: 'SCEN-04',
      shortTab: '#4 Protected Green Arrow (Live Call)',
      title: '4. Protected Green Arrow Left-Turn vs. Cross-Street Red-Light Runner (2–3PM Passenger)',
      category: 'Intersection & Left-Turn',
      v1Direction: 'Eastbound Turning Left (Protected Green Arrow ROW)',
      v2Direction: 'Northbound on Cross-Street (Entered on Red Signal)',
      impactClock: 'V1: 2–3 O\'Clock Passenger Side · V2: 12 O\'Clock Front',
      voiceQuestions: '1) Did you have a Protected Green Arrow or Solid Green Ball? 2) Which compass direction were you traveling and which direction did V2 come from? 3) Which clock position on your vehicle was struck (2PM/3PM vs 9PM)?',
      triageRule: 'Kinematic Clock Check verifies Northbound V2 strikes Eastbound V1 on 2PM/3PM Passenger (South) Side.',
      svg: sceneDiagramEngine.renderSceneDiagramSvg(demoRecord, 'en')
    },

    // #5: 4-Way Stop / Signalized Intersection T-Bone Broadside
    {
      num: 5,
      id: 'SCEN-05',
      shortTab: '#5 4-Way Stop / T-Bone (3PM/9PM)',
      title: '5. 4-Way Stop or Signalized Intersection Broadside T-Bone (3PM Passenger / 9PM Driver)',
      category: 'Intersection & Left-Turn',
      v1Direction: 'Eastbound (EB — Entered First After Full Stop)',
      v2Direction: 'Southbound (SB — Rolled Stop Sign from North Leg)',
      impactClock: 'V1: 9 O\'Clock Driver Side Broadside · V2: 12 O\'Clock Front',
      voiceQuestions: '1) Was the intersection controlled by a 4-way stop, 2-way stop, or traffic light? 2) Who arrived at the stop line first? 3) How far into the intersection were you (25%, 50%, 75%) when struck?',
      triageRule: 'First-to-stop / vehicle-on-right rule (TxDOT §545.151) + intersection percentage completion check.',
      svg: wrapCr3Svg(
        'SCENARIO #5 · 4-WAY STOP / INTERSECTION T-BONE BROADSIDE (9PM DRIVER SIDE)',
        '9PM T-BONE',
        'Eastbound (EB — 70% Across Intersection)',
        'Southbound (SB — Entered from North Leg)',
        'V1 Driver Side Doors (9 O\'Clock) Struck by Southbound V2 (12 O\'Clock)',
        `<rect x="20" y="122" width="640" height="96" fill="#334155"/>` +
        `<rect x="280" y="44" width="120" height="236" fill="#334155"/>` +
        `<line x1="120" y1="190" x2="285" y2="190" stroke="#60A5FA" stroke-width="3" stroke-dasharray="6,4"/>` +
        carBox(290, 172, 112, 35, '#2563EB', '#93C5FD', 'V1 (Insured EB)', '70% Across Int.') +
        `<line x1="335" y1="54" x2="335" y2="98" stroke="#FCA5A5" stroke-width="3" stroke-dasharray="5,4"/>` +
        carBox(317, 100, 36, 68, '#DC2626', '#FCA5A5', 'V2 (SB)', 'Rolled Stop', 'down') +
        `<circle cx="335" cy="172" r="15" fill="#F59E0B" stroke="#FEF3C7" stroke-width="2.5"/>` +
        `<text x="335" y="176" text-anchor="middle" fill="#0F172A" font-family="sans-serif" font-size="9.5" font-weight="900">9PM</text>`,
        'Southbound V2 from North leg physically strikes Eastbound V1 at 9 O\'Clock (Top/Driver Side).'
      )
    },

    // #6: 3-Lane Highway + HOV Lane + Upcoming Exit Sideswipe
    {
      num: 6,
      id: 'SCEN-06',
      shortTab: '#6 3-Lane Hwy + HOV + Exit Dive',
      title: '6. 3-Lane Highway + Left HOV Barrier Crossing + Upcoming Exit Ramp Dive Sideswipe',
      category: 'Highway & Multi-Lane',
      v1Direction: 'Eastbound (EB — Maintaining Highway Lane 3)',
      v2Direction: 'Eastbound (EB — Diving Across 3 Lanes from Left HOV Lane toward Right Exit Ramp)',
      impactClock: 'V1: 9–10 O\'Clock Driver Side · V2: 2–3 O\'Clock Passenger Side',
      voiceQuestions: '1) How many main highway lanes were there, and was there an HOV lane or upcoming exit ramp? 2) Which lane were you in (#1 Left, #2 Center, #3 Right)? 3) Did the other vehicle cross a double-white HOV barrier or exit gore line?',
      triageRule: 'Multiple-lane sweep + solid HOV barrier violation (TxDOT §545.060 unsafe lane change).',
      svg: sceneDiagramEngine.renderSceneDiagramSvg({
        sceneTemplate: 'HIGHWAY_3LANE_HOV_EXIT',
        fnol: {
          lossType: 'collision',
          locationOfLoss: 'I-635 LBJ Freeway Eastbound at Exit 42B, Dallas, TX',
          vehicleInfo: '2022 Acura MDX A-Spec',
          lossDescription: '3 lanes of highway with HOV lane and exit coming up; V2 cut from HOV across 3 lanes and sideswiped V1 at 9PM.',
          lossFacts: { impactPoint: 'Driver Side Doors & Quarter Panel (9 O\'Clock)' }
        }
      }, 'en')
    },

    // #7: Highway On-Ramp Acceleration Merge / Weave Zone Collision
    {
      num: 7,
      id: 'SCEN-07',
      shortTab: '#7 Hwy On-Ramp Merge / Weave',
      title: '7. Highway Entrance Ramp Merge / Cloverleaf Weave-Zone Sideswipe (3–4PM Passenger)',
      category: 'Highway & Multi-Lane',
      v1Direction: 'Eastbound (EB — Right Through-Lane #3 on Highway)',
      v2Direction: 'Eastbound Merging from Right Entrance Ramp (Failed to Yield to Highway Traffic)',
      impactClock: 'V1: 3–4 O\'Clock Right Passenger Doors · V2: 9–10 O\'Clock Left Driver Front',
      voiceQuestions: '1) Were you already established on the main highway or merging from the entrance ramp? 2) Did the ramp lane end/merge into your lane, or was it a shared weave lane (both entering & exiting)?',
      triageRule: 'Entering ramp traffic must yield to established highway traffic; shared cloverleaf weave checks who crossed the dotted line first.',
      svg: wrapCr3Svg(
        'SCENARIO #7 · HIGHWAY ENTRANCE RAMP MERGE / WEAVE-ZONE COLLISION',
        '3-4PM MERGE',
        'Eastbound (Established in Right Hwy Lane #3)',
        'Eastbound (Merging from Right Entrance Ramp)',
        'V1 Passenger Side (3–4 O\'Clock) Struck by Merging V2 (10 O\'Clock)',
        `<rect x="20" y="76" width="640" height="120" fill="#334155"/>` +
        `<line x1="20" y1="136" x2="660" y2="136" stroke="#E2E8F0" stroke-width="2" stroke-dasharray="14,10"/>` +
        `<polygon points="80,260 440,196 260,196 40,240" fill="#334155" stroke="#94A3B8" stroke-width="1.5"/>` +
        `<text x="160" y="110" fill="#93C5FD" font-family="monospace" font-size="10" font-weight="800">➡ MAIN HIGHWAY LANE 2 &amp; LANE 3 (EB)</text>` +
        `<text x="210" y="246" fill="#FCA5A5" font-family="monospace" font-size="10" font-weight="800">↗ ENTRANCE ON-RAMP MERGE TAPER</text>` +
        carBox(285, 148, 120, 36, '#2563EB', '#93C5FD', 'V1 (Hwy Lane 3 EB)', 'Established ROW') +
        `<g transform="translate(265, 198) rotate(-14)">` +
        carBox(0, 0, 114, 34, '#DC2626', '#FCA5A5', 'V2 (On-Ramp Merge)', 'Failed to Yield') +
        `</g>` +
        `<circle cx="348" cy="186" r="15" fill="#F59E0B" stroke="#FEF3C7" stroke-width="2.5"/>` +
        `<text x="348" y="190" text-anchor="middle" fill="#0F172A" font-family="sans-serif" font-size="9.5" font-weight="900">4PM</text>`,
        'Merging V2 entered highway Lane 3 without clearance.'
      )
    },

    // #8: Standard Multi-Lane Blind-Spot Lane-Change Sideswipe
    {
      num: 8,
      id: 'SCEN-08',
      shortTab: '#8 Blind-Spot Lane Change',
      title: '8. Standard Multi-Lane Corridor Blind-Spot Lane-Change Sideswipe (9PM or 3PM)',
      category: 'Highway & Multi-Lane',
      v1Direction: 'Eastbound (EB — Maintaining Center Lane #2)',
      v2Direction: 'Eastbound (EB — Drifting/Changing from Left Lane #1 into Lane #2)',
      impactClock: 'V1: 9–10 O\'Clock Driver Front Fender · V2: 4–5 O\'Clock Passenger Rear Quarter',
      voiceQuestions: '1) Which lane were you in and which lane was the other car in? 2) Did either vehicle cross the dashed lane line? 3) Where is the damage on BOTH cars (front fender vs rear quarter panel shows who was ahead)?',
      triageRule: 'Damage location comparison (V1 front fender vs V2 rear quarter) corroborates blind-spot merge trajectory.',
      svg: sceneDiagramEngine.renderSceneDiagramSvg({
        fnol: {
          lossType: 'collision',
          locationOfLoss: 'I-35E Corridor near Mockingbird Ln, Dallas, TX',
          vehicleInfo: '2024 Honda Accord Touring',
          lossDescription: 'Another vehicle changed lanes without looking and sideswiped my driver side quarter panel at 9 O\'Clock.',
          lossFacts: { impactPoint: 'Driver Side Quarter Panel (9 O\'Clock)' }
        }
      }, 'en')
    },

    // #9: Center Two-Way Left-Turn ("Suicide Lane") / Wave-Through Driveway Cut-Through
    {
      num: 9,
      id: 'SCEN-09',
      shortTab: '#9 Center Turn Lane / Wave-Thru',
      title: '9. Center Two-Way Left-Turn ("Suicide Lane") / "Wave-Through" Driveway Cut-Through T-Bone',
      category: 'Intersection & Left-Turn',
      v1Direction: 'Eastbound (EB — Moving in Clear Curb Lane #2)',
      v2Direction: 'Northbound Exiting Shopping Plaza Across Stopped Lane #1 Gap ("Waved Through")',
      impactClock: 'V1: 12–1 O\'Clock Front · V2: 9 O\'Clock Driver Side',
      voiceQuestions: '1) Was a driver in Lane 1 stopped and "waving" the other car through a gap in traffic? 2) Was the other car using the center yellow two-way turn lane as a travel/passing lane (>200 ft)?',
      triageRule: 'The "Wave-Through Trap": A driver exiting a private driveway or turning across multiple lanes cannot rely on a stopped driver\'s wave and must yield to all moving lanes.',
      svg: wrapCr3Svg(
        'SCENARIO #9 · "WAVE-THROUGH" DRIVEWAY CUT-THROUGH / CENTER TURN LANE TRAP',
        'WAVE-THRU TRAP',
        'Eastbound (Moving in Open Right Curb Lane #2)',
        'Northbound (Cutting Across Stopped Lane #1 Gap)',
        'V1 Front (12–1PM) vs V2 Side (3PM/9PM) — Private Drive Yield Rule',
        `<rect x="20" y="76" width="640" height="164" fill="#334155"/>` +
        `<rect x="20" y="126" width="640" height="32" fill="#1E293B" stroke="#FACC15" stroke-width="2" stroke-dasharray="10,6"/>` +
        `<text x="340" y="146" text-anchor="middle" fill="#FDE047" font-family="monospace" font-size="9.5" font-weight="800">⬅ ➡ CENTER TWO-WAY LEFT-TURN LANE ("SUICIDE LANE")</text>` +
        carBox(180, 164, 110, 32, '#64748B', '#CBD5E1', 'Stopped Car (Lane 1)', '"Waved V2 Thru"') +
        `<line x1="110" y1="218" x2="295" y2="218" stroke="#60A5FA" stroke-width="3" stroke-dasharray="6,4"/>` +
        carBox(300, 202, 114, 32, '#2563EB', '#93C5FD', 'V1 (Insured Lane 2 EB)', 'Open Curb Lane') +
        carBox(335, 148, 36, 66, '#DC2626', '#FCA5A5', 'V2 (NB)', 'Cut Gap', 'up') +
        `<circle cx="352" cy="206" r="15" fill="#F59E0B" stroke="#FEF3C7" stroke-width="2.5"/>` +
        `<text x="352" y="210" text-anchor="middle" fill="#0F172A" font-family="sans-serif" font-size="9.5" font-weight="900">12PM</text>`,
        'V2 cut blindly through a gap in stopped Lane 1 into moving Lane 2.'
      )
    },

    // #10: Roundabout / Traffic Circle Entry Failure-to-Yield
    {
      num: 10,
      id: 'SCEN-10',
      shortTab: '#10 Roundabout Yield',
      title: '10. Roundabout / Traffic Circle Entry Failure-to-Yield to Circulating Traffic (3–4PM)',
      category: 'Intersection & Left-Turn',
      v1Direction: 'Counter-Clockwise (Already Circulating Inside Roundabout Ring)',
      v2Direction: 'Northbound Entering Roundabout from South Leg (Passed Yield Sign)',
      impactClock: 'V1: 3–4 O\'Clock Passenger Side · V2: 11–12 O\'Clock Front-Left',
      voiceQuestions: '1) Were you already established inside the circular roundabout lane, or entering from an approach leg? 2) Was it a single-lane or two-lane roundabout?',
      triageRule: 'Vehicles entering a roundabout must yield to all vehicles already circulating inside the ring.',
      svg: wrapCr3Svg(
        'SCENARIO #10 · ROUNDABOUT / TRAFFIC CIRCLE ENTRY FAILURE-TO-YIELD',
        'ROUNDABOUT ROW',
        'Circulating Counter-Clockwise Inside Ring (ROW)',
        'Entering from South Approach Leg (Yield Sign)',
        'V1 Passenger Side (3–4PM) Struck by Entering V2 (12PM)',
        `<circle cx="340" cy="158" r="92" fill="#334155" stroke="#CBD5E1" stroke-width="2"/>` +
        `<circle cx="340" cy="158" r="42" fill="#14532D" stroke="#86EFAC" stroke-width="3"/>` +
        `<text x="340" y="162" text-anchor="middle" fill="#DCFCE7" font-family="sans-serif" font-size="9.5" font-weight="900">ISLAND</text>` +
        `<rect x="315" y="232" width="56" height="46" fill="#334155"/>` +
        `<g transform="translate(310, 198) rotate(-18)">` +
        carBox(0, 0, 96, 32, '#2563EB', '#93C5FD', 'V1 (In Ring)', 'Circulating ROW') +
        `</g>` +
        carBox(332, 224, 34, 52, '#DC2626', '#FCA5A5', 'V2', 'Failed Yield', 'up') +
        `<circle cx="352" cy="222" r="14" fill="#F59E0B" stroke="#FEF3C7" stroke-width="2.5"/>` +
        `<text x="352" y="226" text-anchor="middle" fill="#0F172A" font-family="sans-serif" font-size="9.5" font-weight="900">4PM</text>`,
        'Entering V2 failed to yield to V1 already circulating inside the roundabout.'
      )
    },

    // #11: U-Turn vs Opposing Right-Turn-on-Red Overlap
    {
      num: 11,
      id: 'SCEN-11',
      shortTab: '#11 U-Turn vs Right-on-Red',
      title: '11. U-Turn vs. Cross-Street Right-Turn-on-Red Overlap Conflict (2PM vs 10PM)',
      category: 'Intersection & Left-Turn',
      v1Direction: 'Eastbound Executing U-Turn to Westbound (Green Arrow)',
      v2Direction: 'Northbound Turning Right on Red onto Westbound Lane',
      impactClock: 'V1: 2–3 O\'Clock Passenger Front · V2: 9–10 O\'Clock Driver Front',
      voiceQuestions: '1) Who had the green turn arrow vs. red light? 2) Were there any "No U-Turn" or "No Turn on Red" signs posted at the intersection?',
      triageRule: 'Right-turn-on-red must yield after stopping unless U-turn was prohibited by signage.',
      svg: wrapCr3Svg(
        'SCENARIO #11 · U-TURN (GREEN ARROW) vs. RIGHT-TURN-ON-RED CONFLICT',
        'U-TURN vs RTOR',
        'Eastbound -> Westbound U-Turn (Green Arrow)',
        'Northbound -> Westbound Right-on-Red',
        'Converging into Westbound Target Lane (2PM vs 10PM)',
        `<rect x="20" y="116" width="640" height="104" fill="#334155"/>` +
        `<rect x="280" y="44" width="120" height="236" fill="#334155"/>` +
        `<line x1="20" y1="168" x2="275" y2="168" stroke="#FACC15" stroke-width="3"/>` +
        `<path d="M 210 184 C 315 184, 315 134, 235 134" fill="none" stroke="#60A5FA" stroke-width="3" stroke-dasharray="5,4"/>` +
        carBox(180, 122, 102, 32, '#2563EB', '#93C5FD', 'V1 (U-Turn WB)', 'Green Arrow', 'left') +
        `<path d="M 310 265 Q 305 145 245 140" fill="none" stroke="#FCA5A5" stroke-width="3" stroke-dasharray="5,4"/>` +
        carBox(265, 152, 96, 32, '#DC2626', '#FCA5A5', 'V2 (Right on Red)', 'Failed to Yield', 'left') +
        `<circle cx="255" cy="146" r="14" fill="#F59E0B" stroke="#FEF3C7" stroke-width="2.5"/>` +
        `<text x="255" y="150" text-anchor="middle" fill="#0F172A" font-family="sans-serif" font-size="9.5" font-weight="900">2PM</text>`,
        'Probes Green Arrow U-Turn legality vs. Right-on-Red stop/yield duty.'
      )
    },

    // #12: Walmart / Retail Lot — Straight-In/Out (90° Perpendicular Slots)
    {
      num: 12,
      id: 'SCEN-12',
      shortTab: '#12 Walmart 90° Straight Lot',
      title: '12. Walmart / Retail Parking Lot — Straight-In / Straight-Out (90° Perpendicular Slots)',
      category: 'Parking Lot & Backing',
      v1Direction: 'Backing Straight Out of 90° Stall (60% into Two-Way Feeder Aisle)',
      v2Direction: 'Westbound Traveling Through Two-Way Feeder Aisle',
      impactClock: 'V1: 5–6 O\'Clock Rear Bumper · V2: 12–2 O\'Clock Front-Right',
      voiceQuestions: '1) Were the parking spaces Straight-In/Out (90°) or Diagonal (45°)? 2) Were you backing out or pulling in? 3) What percentage of your vehicle was already out in the aisle (25%, 50%, 75%+)? 4) Where exactly is the contact point on both vehicles?',
      triageRule: 'Vehicle backing from stall owes primary duty to aisle traffic, mitigated if V1 was >75% established in aisle and V2 was speeding.',
      svg: sceneDiagramEngine.renderSceneDiagramSvg({
        sceneTemplate: 'PARKING_LOT_STRAIGHT_90',
        fnol: {
          lossType: 'collision',
          locationOfLoss: 'Walmart Supercenter Parking Lot (Aisle 4), Dallas, TX',
          vehicleInfo: '2022 Acura MDX A-Spec',
          lossDescription: 'Backing straight out of 90-degree stall at Walmart 60% into two-way aisle when V2 clipped 5–6 O\'Clock rear bumper.',
          lossFacts: { impactPoint: 'Rear Bumper / Right Rear Corner (5–6 O\'Clock)' }
        }
      }, 'en')
    },

    // #13: Parking Lot Mutual / Simultaneous Dual Backing (6PM to 6PM 50/50 Split)
    {
      num: 13,
      id: 'SCEN-13',
      shortTab: '#13 Dual Backing (6PM vs 6PM)',
      title: '13. Parking Lot Simultaneous Dual Backing (Both Vehicles Backing Out — 6PM to 6PM)',
      category: 'Parking Lot & Backing',
      v1Direction: 'Backing Southbound Out of North Stall Bank (#104)',
      v2Direction: 'Backing Northbound Out of Opposing South Stall Bank (#204)',
      impactClock: 'V1: 6 O\'Clock Rear Bumper · V2: 6 O\'Clock Rear Bumper',
      voiceQuestions: '1) Were BOTH vehicles moving in reverse at the moment of impact, or had you already stopped and shifted into Drive? 2) Does your vehicle have rear cross-traffic alert or backup camera telemetry?',
      triageRule: 'Classic 50/50 comparative negligence unless one driver proves they were fully stopped in the aisle before impact.',
      svg: wrapCr3Svg(
        'SCENARIO #13 · PARKING LOT SIMULTANEOUS DUAL BACKING (6PM TO 6PM)',
        '6PM vs 6PM BACKING',
        'Backing Out of North Stall #104 (Reverse)',
        'Simultaneously Backing Out of Opposing Stall #204',
        'V1 Rear Bumper (6 O\'Clock) Meets V2 Rear Bumper (6 O\'Clock) in Center of Aisle',
        `<rect x="20" y="122" width="640" height="86" fill="#334155"/>` +
        `<line x1="250" y1="48" x2="250" y2="122" stroke="#FFFFFF" stroke-width="2"/>` +
        `<line x1="330" y1="48" x2="330" y2="122" stroke="#FFFFFF" stroke-width="2"/>` +
        `<line x1="250" y1="208" x2="250" y2="276" stroke="#FFFFFF" stroke-width="2"/>` +
        `<line x1="330" y1="208" x2="330" y2="276" stroke="#FFFFFF" stroke-width="2"/>` +
        carBox(271, 88, 38, 66, '#2563EB', '#93C5FD', 'V1 (Backing)', 'North Stall', 'up') +
        carBox(271, 174, 38, 66, '#DC2626', '#FCA5A5', 'V2 (Backing)', 'South Stall', 'down') +
        `<circle cx="290" cy="164" r="15" fill="#F59E0B" stroke="#FEF3C7" stroke-width="2.5"/>` +
        `<text x="290" y="168" text-anchor="middle" fill="#0F172A" font-family="sans-serif" font-size="9.5" font-weight="900">6v6PM</text>`,
        'Both vehicles backing simultaneously into center of retail feeder aisle.'
      )
    },

    // #14: Walmart / Retail Lot — Diagonal (45° Angled One-Way Slots)
    {
      num: 14,
      id: 'SCEN-14',
      shortTab: '#14 Walmart 45° Diagonal Lot',
      title: '14. Walmart / Retail Parking Lot — Diagonal (45° Angled One-Way Aisle Slots)',
      category: 'Parking Lot & Backing',
      v1Direction: 'Backing Out at 45° Angle from Diagonal Stall into One-Way Aisle',
      v2Direction: 'Eastbound Down One-Way Aisle (Or Wrong-Way Westbound Against Arrow)',
      impactClock: 'V1: 7 O\'Clock Left Rear Quarter · V2: 12–1 O\'Clock Front',
      voiceQuestions: '1) Were the spaces angled (45°) with a one-way directional arrow painted in the aisle? 2) Was the other vehicle driving WITH the one-way arrow or the WRONG WAY against the arrow?',
      triageRule: 'Checks whether V2 violated the one-way directional aisle arrow while V1 backed out of angled stall.',
      svg: sceneDiagramEngine.renderSceneDiagramSvg({
        sceneTemplate: 'PARKING_LOT_DIAGONAL_45',
        fnol: {
          lossType: 'collision',
          locationOfLoss: 'Walmart / Retail Center (45° Diagonal One-Way Aisle), TX',
          vehicleInfo: '2023 Honda CR-V',
          lossDescription: 'Backing out of diagonal 45-degree angled slot into one-way aisle when V2 struck 7 O\'Clock rear quarter.',
          lossFacts: { impactPoint: 'Left Rear Quarter Panel (7 O\'Clock)' }
        }
      }, 'en')
    },

    // #15: Opening Car Door into Moving Traffic ("Dooring" — TxDOT §545.418)
    {
      num: 15,
      id: 'SCEN-15',
      shortTab: '#15 Open Door into Traffic',
      title: '15. Parallel-Parked Car Opening Driver Door into Moving Traffic Lane ("Dooring" — §545.418)',
      category: 'Parking Lot & Backing',
      v1Direction: 'Eastbound (EB — Moving in Adjacent Through-Traffic Lane)',
      v2Direction: 'Stationary Parallel-Parked at Curb (Opened Left Driver Door 9PM into Traffic)',
      impactClock: 'V1: 2–3 O\'Clock Right Passenger Fender · V2: Open Driver Door Edge (9PM)',
      voiceQuestions: '1) Was the door already standing open before you approached, or did the occupant swing it open right as you passed? 2) Were you completely within the marked travel lane?',
      triageRule: 'TxDOT §545.418: No person may open a vehicle door on the side available to moving traffic unless reasonably safe.',
      svg: wrapCr3Svg(
        'SCENARIO #15 · OPENING PARKED CAR DOOR INTO MOVING TRAFFIC (TXDOT §545.418)',
        'DOORING §545.418',
        'Eastbound (Moving in Through Travel Lane)',
        'Parallel-Parked at South Curb (Swung Driver Door Open)',
        'V1 Front-Right (2PM) Struck V2 Open Driver Door (9PM)',
        `<rect x="20" y="96" width="640" height="140" fill="#334155"/>` +
        `<line x1="20" y1="190" x2="660" y2="190" stroke="#FFFFFF" stroke-width="2" stroke-dasharray="8,6"/>` +
        `<text x="480" y="218" fill="#CBD5E1" font-family="monospace" font-size="9.5" font-weight="700">PARALLEL CURB PARKING ZONE</text>` +
        carBox(235, 142, 118, 36, '#2563EB', '#93C5FD', 'V1 (Moving EB)', 'Travel Lane ROW') +
        carBox(320, 196, 114, 34, '#DC2626', '#FCA5A5', 'V2 (Parked Curb)', 'Opened Door') +
        `<line x1="365" y1="196" x2="345" y2="170" stroke="#EF4444" stroke-width="4"/>` +
        `<circle cx="348" cy="174" r="14" fill="#F59E0B" stroke="#FEF3C7" stroke-width="2.5"/>` +
        `<text x="348" y="178" text-anchor="middle" fill="#0F172A" font-family="sans-serif" font-size="9" font-weight="900">DOOR</text>`,
        'V2 swung driver door open into active Eastbound travel lane.'
      )
    },

    // #16: Residential Driveway / Alley Backing into Through-Street
    {
      num: 16,
      id: 'SCEN-16',
      shortTab: '#16 Driveway Backing to Street',
      title: '16. Residential Driveway / Alley Backing Out into Through-Street Traffic (TxDOT §545.155)',
      category: 'Parking Lot & Backing',
      v1Direction: 'Eastbound on Residential Through-Street (Established ROW)',
      v2Direction: 'Backing Southbound Out of Private Residential Driveway into Street',
      impactClock: 'V1: 10–11 O\'Clock Driver Front · V2: 5–6 O\'Clock Rear Bumper',
      voiceQuestions: '1) Were you traveling on the main street or backing out of the driveway? 2) Were visibility obstructions (hedges, street-parked cars, trash bins) blocking the driveway apron?',
      triageRule: 'TxDOT §545.155: Operator emerging from an alley, driveway, or private road must yield right-of-way to approaching street traffic.',
      svg: wrapCr3Svg(
        'SCENARIO #16 · RESIDENTIAL DRIVEWAY BACKING INTO THROUGH-STREET (§545.155)',
        'DRIVEWAY YIELD',
        'Eastbound on Residential Street (ROW)',
        'Backing Out of North Residential Driveway Apron',
        'V2 Rear Bumper (6PM) Backed into V1 Left Front (10–11PM)',
        `<rect x="20" y="132" width="640" height="96" fill="#334155"/>` +
        `<rect x="300" y="44" width="76" height="88" fill="#475569"/>` +
        `<text x="338" y="64" text-anchor="middle" fill="#CBD5E1" font-family="sans-serif" font-size="9" font-weight="800">DRIVEWAY</text>` +
        `<line x1="20" y1="180" x2="660" y2="180" stroke="#FACC15" stroke-width="2" stroke-dasharray="10,8"/>` +
        carBox(235, 186, 114, 34, '#2563EB', '#93C5FD', 'V1 (Street EB)', 'Through ROW') +
        carBox(319, 92, 38, 66, '#DC2626', '#FCA5A5', 'V2', 'Backing Out', 'up') +
        `<circle cx="338" cy="176" r="14" fill="#F59E0B" stroke="#FEF3C7" stroke-width="2.5"/>` +
        `<text x="338" y="180" text-anchor="middle" fill="#0F172A" font-family="sans-serif" font-size="9.5" font-weight="900">6PM</text>`,
        'V2 backed out of private residential driveway into approaching street traffic.'
      )
    },

    // #17: Single-Vehicle Roadway Departure / Fixed Object (Guardrail / Pole / Curb)
    {
      num: 17,
      id: 'SCEN-17',
      shortTab: '#17 Single-Car Fixed Object',
      title: '17. Single-Vehicle Fixed-Object Collision (Guardrail, Utility Pole, Curb, or Median — 12PM/1PM)',
      category: 'Single-Vehicle & Comp',
      v1Direction: 'Eastbound (EB — Hydroplaned / Swerved into Right Roadside Guardrail)',
      v2Direction: 'N/A — Single-Vehicle Fixed-Object Collision (Zero Adverse Vehicle)',
      impactClock: 'V1: 12–1 O\'Clock Front-Right Bumper & Suspension',
      voiceQuestions: '1) Were any other vehicles involved or was it a single-vehicle impact? 2) Was municipal/public property (guardrail, utility pole, street sign) damaged requiring PD report? 3) Is the steering/suspension drivable?',
      triageRule: 'Single-vehicle Collision coverage (COLL); checks for municipal property damage subrogation exposure.',
      svg: sceneDiagramEngine.renderSceneDiagramSvg({
        fnol: {
          lossType: 'collision',
          locationOfLoss: 'Loop 12 Eastbound Curve, Dallas, TX',
          vehicleInfo: '2022 Audi Q7',
          lossDescription: 'Single-vehicle collision: hydroplaned on wet pavement and struck the roadside guardrail at 1 O\'Clock; no other car involved.',
          lossFacts: { impactPoint: 'Front-Right Bumper & Guardrail (1 O\'Clock)' }
        }
      }, 'en')
    },

    // #18: Proportional 4-Phase Flood Waterline by Vehicle Type + Hydrolock + "City Picked It Up"
    {
      num: 18,
      id: 'SCEN-18',
      shortTab: '#18 Flood 4-Phase Ratio + Hydrolock',
      title: '18. Proportional 4-Phase Flood Waterline by Vehicle Type + Driving Hydrolock + "City Picked It Up"',
      category: 'Single-Vehicle & Comp',
      v1Direction: 'Stationary Parked OR Driving Through High Water (Engine Hydrolock Check)',
      v2Direction: 'N/A — Comprehensive Flood Peril (5 Vehicle Classes × 4 Waterline Phases)',
      impactClock: 'Phase 1 (Tires/Rims) · Phase 2 (Floorboards: ECU vs Dry) · Phase 3 (Below Cup Holders) · Phase 4 (Cup Holder/Console+)',
      voiceQuestions: '1) What exact Vehicle Type is it (2-Door Sports Car, Sedan, Small SUV, Large SUV, Pickup Truck)? 2) Which of the 4 Phases did water reach (1: Tires/Rims, 2: Floorboards, 3: Inside Below Cup Holders, 4: Cup Holder/Console+)? 3) Were you DRIVING when the engine stopped from high water? 4) Where is the car now, or did the "City Pick It Up"?',
      triageRule: 'Scales waterline to true Vehicle Height Ratio; checks Phase 2 Floor Computer vs Clean/Dry; flags Driving Hydrolock as Total Loss*; triggers Municipal Impound Locator if "City Picked It Up".',
      svg: sceneDiagramEngine.renderProportionalFloodDiagramSvg({
        vehicleClass: 'large_suv',
        vehicleName: '2022 Acura MDX (Large SUV)',
        phase: 2,
        hasFloorComputer: true,
        drivingHydrolock: true,
        cityPickedUp: true
      })
    },

    // #19: Rural Roadway Wildlife / Deer Strike + GPS Offset Pin
    {
      num: 19,
      id: 'SCEN-19',
      shortTab: '#19 Rural Deer Strike + GPS',
      title: '19. Rural Roadway Animal / Deer Strike (Comprehensive 12PM Front + Rural GPS Offset Pin)',
      category: 'Single-Vehicle & Comp',
      v1Direction: 'Eastbound on Unnumbered Farm-to-Market Road (Maintained Lane)',
      v2Direction: 'N/A — Live Wildlife / Deer Crossing (Comprehensive Peril)',
      impactClock: 'V1: 12 O\'Clock Front Grille, Hood & Radiator (Non-Drivable Coolant Leak)',
      voiceQuestions: '1) Did your vehicle make direct contact with the live animal, or did you swerve and hit a fixed object (tree/guardrail)? 2) Can you tap the SMS GPS Map Pin link to confirm your exact rural mile marker for the flatbed tow?',
      triageRule: 'Direct animal contact = Comprehensive (COMP); swerving into a tree without animal contact = Collision (COLL).',
      svg: sceneDiagramEngine.renderSceneDiagramSvg({
        fnol: {
          lossType: 'animal',
          locationOfLoss: 'Farm to Market Road, 6 miles East of De Queen, AR',
          vehicleInfo: '2023 Chevrolet Tahoe',
          lossDescription: 'A large deer jumped across the Farm to Market Road 6 miles east of De Queen and struck my front grille at 12 O\'Clock.',
          lossFacts: { impactPoint: 'Front Grille / Radiator (12 O\'Clock)' }
        }
      }, 'en')
    },

    // #20: Comprehensive Unoccupied Hail / Falling Tree / Hit-While-Parked / Glass
    {
      num: 20,
      id: 'SCEN-20',
      shortTab: '#20 Hail / Tree / Parked Comp',
      title: '20. Comprehensive Hailstorm / Falling Tree Limb / Windshield Glass (Parked & Unoccupied)',
      category: 'Single-Vehicle & Comp',
      v1Direction: 'Stationary Parked & Unoccupied (0 mph — Zero Occupants)',
      v2Direction: 'N/A — NOAA Radar Corroborated Hail Swath / Wind / Airborne Rock',
      impactClock: 'Horizontal Top Panels (Hood, Roof, Trunk, Windshield Glass & ADAS Zone)',
      voiceQuestions: '1) Was the vehicle parked and unoccupied? 2) Is the windshield cracked in the driver\'s line of sight or ADAS camera zone? 3) Skipping all injury and police report questions as N/A!',
      triageRule: 'Automatically skips injury/police prompts as N/A, corroborates NOAA hail/wind radar, and routes to PDR / Glass calibration.',
      svg: sceneDiagramEngine.renderSceneDiagramSvg({
        fnol: {
          lossType: 'hail',
          locationOfLoss: '4820 Swiss Ave, Dallas, TX',
          vehicleInfo: '2023 Tesla Model Y',
          lossDescription: 'Parked and unoccupied in driveway during golf-ball hailstorm; hood, roof, and windshield damaged.',
          lossFacts: { impactPoint: 'Hood, Roof & Windshield Glass (Hail Swath)' }
        }
      }, 'en')
    },

    // #21: Downtown Urban Intersection & Corner Building / Parking Garage Sightline Obstruction
    {
      num: 21,
      id: 'SCEN-21',
      shortTab: '#21 Downtown Building Sightline Block',
      title: '21. Downtown Urban Intersection & Corner Building / Garage Sightline Obstruction (Google Maps / OSM Footprints)',
      category: 'Intersection & Left-Turn',
      v1Direction: 'Eastbound (EB on Main St — Approaching Blind Downtown Corner)',
      v2Direction: 'Northbound (NB on Akard St — Emerging Behind SW Corner Commercial Building)',
      impactClock: 'V1: 3 O\x27Clock Passenger Side · V2: 12 O\x27Clock Front Bumper (Sightline Blocked)',
      voiceQuestions: '1) Were there any downtown buildings, parking garages, or corner structures blocking your view of cross-street traffic? 2) How close to the curb was the building setback?',
      triageRule: 'Plots Google Maps / OpenStreetMap 0-ft setback building footprints and the red dashed Blocked Sightline Cone between V1 and V2 for urban blind-corner liability analysis.',
      svg: sceneDiagramEngine.renderSceneDiagramSvg({
        sceneTemplate: 'DOWNTOWN_BUILDING_OBSTRUCTION',
        diagramId: 'SCEN-21',
        hasBuildingObstruction: true,
        isDowntownUrbanCanyon: true,
        fnol: {
          lossType: 'collision',
          locationOfLoss: 'Main St & Akard St (Downtown Urban Canyon), Dallas, TX',
          vehicleInfo: '2023 Ford Expedition Limited (Large SUV)',
          adverseVehicle: '2022 Ford F-150 Lariat (Pickup Truck)',
          lossDescription: 'Traveling eastbound on Main St at Akard St downtown when a commercial building and parking garage on the southwest corner blocked the intersection sightline and V2 emerged northbound striking my 3 O\x27Clock passenger side.',
          lossFacts: { impactPoint: 'Passenger Side Doors (3 O\x27Clock — Blind Corner Building Obstruction)' }
        }
      }, 'en')
    }
  ];

  return list;
}

module.exports = {
  buildTop20CommonClaimDiagrams
};
