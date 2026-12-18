/**
 * PREZI-STYLE INTERACTIVE SALES TOUR, SPOTLIGHT COACHMARKS & 4 BENCHMARK DATASETS ENGINE
 * ======================================================================================
 * Authority: JD Executive Directives (2026-10-24)
 * Brand Law: Royal Sapphire (#1D4ED8 / #3B82F6), Navy Core (#172554), Light Surface (#EEF0F4 / #FFFFFF)
 *
 * Delivers:
 *  1. 3-Mode Interactive Callout System (Combined Prezi Zoom + Coachmark Spotlight + Side Pointer Bubbles + Focus Micro-Callouts):
 *     - Mode 1: Guided Tour (Prezi Zoom + Spotlight) — Dims non-active sections, zooms active section (1..5),
 *               shows left/side speech-bubble pointer arrow + bottom Coachmark Dock ("Step X of 5", Previous / Next Step / Skip Tour).
 *     - Mode 2: Static SOP Guide (Side Pointer Arrows) — Persistent side callout boxes with bold SVG arrows pointing into each section.
 *     - Mode 3: Live Focus Hints (Persistent Micro-Callouts) — Focus/click-triggered floating callouts with valid examples & smart validation rules.
 *  2. 4 Standardized Executive Claim Summary Notes (Replacing raw verbatim speech dumps):
 *     - A) LOSS DETAILS
 *     - B) LIABILITY (Preliminary Right-of-Way & Maneuver Facts — Non-Adjudicative)
 *     - C) DAMAGES / INJURIES
 *     - D) EVIDENCE / IMAGES / AX SKETCH
 *  3. 5-Stage Post-Demo Sales Presentation Flow:
 *     - Stage 1: Thank You + "START HERE" Big Bold Downward Arrow + Interactive 5-Node Prezi Workflow Menu
 *     - Stage 2: Call Summary Report Anatomy (5 Major Parts) on a Contrasting Loss Peril (CAT Flash-Flood/Hail vs. Demo Collision)
 *     - Stage 3: Your Live Demo Call (Exact Production Carrier View with Next-Step Spotlight Tour)
 *     - Stage 4: Interactive Executive Discovery Questions + 5-Role Business Impact Matrix (Customer, Rep, Team Leader, Team Manager, WFM) + Closing Summary
 *     - Stage 5: 4 Interactive Benchmark Data Sets Library:
 *         (1) AxiRate™ Explained (Interactive Demo Style)
 *         (2) 20 Agent Calls — English Data Set
 *         (3) 10 Agent Calls — Spanish Data Set (es-US Bilingual Parity)
 *         (4) 20 Agent AxiRate™ Scores, Feedback & Training Modules
 */

'use strict';

const crypto = require('crypto');
const sceneDiagramEngine = require('./scene_diagram_engine');

function esc(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// ── 20 ENGLISH AGENT CALLS DATASET ──
const TWENTY_ENGLISH_AGENT_CALLS = [
  { id: 'EN-CALL-01', agent: 'Sarah Jenkins', role: 'FNOL Specialist', peril: 'Intersection Left-Turn (COLL)', vehicle: '2022 Acura MDX A-Spec', location: 'Oak Lawn Ave & Lemmon Ave, Dallas, TX', duration: '3m 42s', axiScore: 98, empathy: 99, dataScore: 98, sopScore: 97, redFlag: 'None (2PM/3PM Kinematic Verified)', lossDetails: 'Insured turning left on protected Green Arrow at Oak Lawn & Lemmon; northbound V2 failed to stop and struck passenger doors.', liability: 'V1 had protected Green Arrow right-of-way; V2 failed to yield/stop.', damages: '2:00–3:00 passenger side doors/fender; flagged Likely Total Loss*. No injuries.', evidence: 'AX Sketch CR-3 verified + 1 SHA-256 EXIF photo + Verbal SMS Opt-In ("OK").' },
  { id: 'EN-CALL-02', agent: 'Marcus Vance', role: 'Express Auto Desk', peril: 'Parked Flash Flood (COMP)', vehicle: '2023 Ford F-150 Lariat', location: '3810 Lovers Ln, Dallas, TX', duration: '3m 15s', axiScore: 97, empathy: 98, dataScore: 97, sopScore: 96, redFlag: 'None (NOAA Radar Verified)', lossDetails: 'Overnight flash flood rose into residential driveway while insured vehicle was parked & unoccupied.', liability: '100% Comprehensive Weather/Flood Peril (0 mph stationary; injury/police questions contextually skipped as N/A).', damages: 'Water intrusion reached lower dashboard & carpet; non-starter requiring flatbed tow & salvage triage.', evidence: 'Hydrological AX Sketch + NOAA Flash Flood verification + 3 waterline EXIF photos.' },
  { id: 'EN-CALL-03', agent: 'Elena Rostova', role: 'FNOL Specialist', peril: 'Rear-End Collision (COLL)', vehicle: '2024 Honda Accord Touring', location: 'US-75 Central Expy, Plano, TX', duration: '3m 58s', axiScore: 96, empathy: 95, dataScore: 98, sopScore: 95, redFlag: 'None', lossDetails: 'Insured stopped for traffic on US-75; trailing vehicle (V2) failed to control speed and rear-ended V1 at 6 O\'Clock.', liability: 'V1 stationary in lane; V2 failed to maintain assured clear distance (100% subrogation target).', damages: 'Rear bumper, trunk lid, and exhaust damaged; drivable. Mild neck stiffness reported by driver.', evidence: 'Rear-End CR-3 AX Sketch + Plano PD Report #PPD-2026-4412 + 4 EXIF photos.' },
  { id: 'EN-CALL-04', agent: 'Devon Brooks', role: 'Senior FNOL Rep', peril: 'CAT Hailstorm Swath (COMP)', vehicle: '2023 Toyota Highlander XLE', location: 'Frisco, TX 75034', duration: '2m 54s', axiScore: 99, empathy: 99, dataScore: 100, sopScore: 98, redFlag: 'None (1.75" Hail Verified)', lossDetails: 'Golf-ball sized hail struck vehicle parked at residence during severe thunderstorm cell.', liability: '100% Comprehensive Hail Peril; zero fault. Contextual peril logic skipped police/injury prompts.', damages: 'Hood, roof, trunk, and front windshield cracked; drivable (routed to CAT PDR Drive-In).', evidence: 'NOAA Hail Swath AX Sketch + 6 high-res EXIF photos + SMS appointment link.' },
  { id: 'EN-CALL-05', agent: 'Tyler M. (Flagged)', role: 'Tier-1 CSR', peril: 'T-Bone Intersection (COLL)', vehicle: '2021 Chevrolet Tahoe', location: 'McKinney Ave & Fitzhugh, Dallas, TX', duration: '5m 18s', axiScore: 68, empathy: 62, dataScore: 71, sopScore: 72, redFlag: '🚨 Kinematic 9PM vs 3PM Conflict + Missed Other-Party Injury Check', lossDetails: 'Caller reported Eastbound travel with 3PM passenger impact, but rep logged V2 as Southbound from North leg.', liability: 'AxiRate flagged Rule GEO-CLOCK-01 Kinematic Conflict (Southbound V2 hits 9PM Driver Side, not 3PM).', damages: 'Passenger doors crushed; rep forgot to ask about V2 passenger injuries.', evidence: 'AxiRate Auto-Triggered 24h Outbound Chaser + Assigned Coaching Module MOD-KIN-04.' },
  { id: 'EN-CALL-06', agent: 'Hannah Abbott', role: 'FNOL Specialist', peril: 'Lane-Change Sideswipe (COLL)', vehicle: '2022 Tesla Model Y', location: 'I-35E Southbound, Carrollton, TX', duration: '3m 31s', axiScore: 95, empathy: 96, dataScore: 94, sopScore: 95, redFlag: 'None', lossDetails: 'Adverse vehicle merged across solid lane line on I-35E and sideswiped insured driver-side doors at 9 O\'Clock.', liability: 'V1 maintained established lane; V2 unsafe lane change (TxDOT §545.060).', damages: 'Left front fender, driver door, and side mirror; drivable with ADAS camera calibration required.', evidence: 'Sideswipe CR-3 AX Sketch + Tesla Dashcam frame SHA-256 verified.' },
  { id: 'EN-CALL-07', agent: 'Rachel Kim', role: 'CAT Surge Rep', peril: 'Falling Tree Limb (COMP)', vehicle: '2023 Subaru Outback', location: 'Tyler, TX 75701', duration: '3m 09s', axiScore: 97, empathy: 98, dataScore: 96, sopScore: 97, redFlag: 'None', lossDetails: '42 mph storm gust snapped oak limb onto parked vehicle roof and A-pillar.', liability: '100% Comprehensive Falling-Object Peril; stationary unoccupied vehicle.', damages: 'Roof structure buckled & windshield shattered; flagged Likely Total Loss*.', evidence: 'Falling-Object AX Sketch + NOAA Wind Verification + 4 EXIF photos.' },
  { id: 'EN-CALL-08', agent: 'Brandon L. (Flagged)', role: 'Tier-1 CSR', peril: 'Rear-End Collision (COLL)', vehicle: '2020 Nissan Altima', location: 'Waco, TX 76706', duration: '4m 49s', axiScore: 72, empathy: 70, dataScore: 75, sopScore: 71, redFlag: '🚨 SIU EXIF Photo Anomaly (Recycled 90-Day-Old Image)', lossDetails: 'Caller reported rear-end impact yesterday evening in Waco, TX.', liability: 'Standard rear-end report, but uploaded photo failed binary EXIF verification.', damages: 'Rear quarter panel damage claimed; routed to SIU desk prior to appraisal.', evidence: 'SIU EXIF Vault flagged 342-mile / 90-day metadata mismatch (Rule DOC-03).' },
  { id: 'EN-CALL-09', agent: 'David Chen', role: 'Express Auto Desk', peril: 'Rural Wildlife / Deer Strike (COMP)', vehicle: '2022 RAM 1500 Laramie', location: 'FM Road · 6 mi E of De Queen, AR', duration: '3m 22s', axiScore: 98, empathy: 97, dataScore: 99, sopScore: 98, redFlag: 'None (Rural GPS Pin Confirmed)', lossDetails: 'White-tailed deer bolted across Farm-to-Market road at dusk, striking front grille at 12 O\'Clock.', liability: '100% Comprehensive Animal Peril; 4-point neutral animal capture completed per TX Ins. Code §4101.', damages: 'Front grille, radiator, and hood crushed; coolant leaking (non-drivable tow dispatched).', evidence: 'Rural Offset GPS Pinpoint (34.0379° N, 94.2368° W) + Wildlife AX Sketch.' },
  { id: 'EN-CALL-10', agent: 'Lauren Martinez', role: 'FNOL Specialist', peril: 'Windshield Rock Strike (COMP)', vehicle: '2024 BMW X5', location: 'I-20 Eastbound, Weatherford, TX', duration: '2m 38s', axiScore: 99, empathy: 99, dataScore: 99, sopScore: 99, redFlag: 'None', lossDetails: 'Gravel truck kicked up rock on I-20, cracking front laminated windshield in driver sightline.', liability: 'Comprehensive Glass Peril; zero fault.', damages: '8-inch crack across HUD/ADAS camera zone; full replacement + calibration routed.', evidence: 'Glass AX Sketch + Instant Safelite/Network Glass SMS Scheduling.' },
  { id: 'EN-CALL-11', agent: 'Kevin O\'Connor', role: 'Commercial FNOL', peril: 'Multi-Vehicle Chain Reaction (COLL)', vehicle: '2023 Mercedes Sprinter Van', location: 'I-635 LBJ Fwy, Dallas, TX', duration: '4m 15s', axiScore: 94, empathy: 93, dataScore: 95, sopScore: 94, redFlag: 'None', lossDetails: '3-vehicle accordion pileup; V3 struck V2, pushing V2 into rear of insured V1.', liability: 'V1 stopped in traffic; V3 primary proximate cause for subrogation recovery.', damages: 'Rear cargo doors & step bumper bent; drivable.', evidence: '3-Vehicle Chain CR-3 AX Sketch + DPS Highway Patrol exchange slip OCR.' },
  { id: 'EN-CALL-12', agent: 'Megan Foster', role: 'FNOL Specialist', peril: 'Parking Lot Back-Out (COLL)', vehicle: '2021 Mazda CX-5', location: 'Legacy West Garage, Plano, TX', duration: '3m 12s', axiScore: 96, empathy: 97, dataScore: 95, sopScore: 96, redFlag: 'None', lossDetails: 'Both vehicles backing out of opposing stalls; contact at 5 O\'Clock rear-right corner.', liability: 'Shared parking lot aisle maneuver documented neutrally for licensed adjuster review.', damages: 'Rear bumper cover scuff and tail lamp lens crack; drivable.', evidence: 'Parking Lot AX Sketch + 2 EXIF photos + Verbal SMS Opt-In.' },
  { id: 'EN-CALL-13', agent: 'Chris D. (Flagged)', role: 'Tier-1 CSR', peril: 'Single-Vehicle Guardrail (COLL)', vehicle: '2022 Dodge Charger', location: 'SH-114, Irving, TX', duration: '4m 55s', axiScore: 65, empathy: 60, dataScore: 68, sopScore: 67, redFlag: '🚨 Missed TCPA Verbal SMS Opt-In + Coverage Speculation Warning', lossDetails: 'Vehicle hydroplaned on wet ramp and struck right-side guardrail at 2 O\'Clock.', liability: 'Single-vehicle roadway departure; rep improperly speculated on rental coverage limits.', damages: 'Front-right suspension & wheel assembly damaged; non-drivable.', evidence: 'AxiRate Compliance Alert §4101 + Mandatory PIP Module MOD-REG-01 assigned.' },
  { id: 'EN-CALL-14', agent: 'Amanda Price', role: 'FNOL Specialist', peril: 'Stolen Vehicle / Total Theft (COMP)', vehicle: '2023 Kia Telluride', location: 'Deep Ellum, Dallas, TX', duration: '3m 44s', axiScore: 97, empathy: 98, dataScore: 97, sopScore: 96, redFlag: 'None', lossDetails: 'Vehicle stolen overnight from locked surface lot; glass fragments found on pavement.', liability: '100% Comprehensive Theft Peril; Dallas PD stolen vehicle report verified.', damages: 'Total unrecovered theft; key fob custody & lienholder (Chase Auto) verified.', evidence: 'Theft Pinpoint AX Sketch + Police Report OCR #DPD-2026-88210.' },
  { id: 'EN-CALL-15', agent: 'Jason Wright', role: 'Express Auto Desk', peril: '4-Way Stop Broadside (COLL)', vehicle: '2022 Volkswagen Atlas', location: 'Swiss Ave & Munger, Dallas, TX', duration: '3m 50s', axiScore: 95, empathy: 94, dataScore: 96, sopScore: 95, redFlag: 'None', lossDetails: 'Insured stopped first at 4-way stop and proceeded Eastbound; Northbound V2 rolled stop sign and hit 3PM passenger door.', liability: 'V1 established intersection priority; V2 failed to stop at stop sign.', damages: 'Passenger B-pillar and side curtain airbags deployed; flagged Likely Total Loss*.', evidence: '4-Way Stop CR-3 AX Sketch + 5 EXIF photos + Salvage Hold.' },
  { id: 'EN-CALL-16', agent: 'Stephanie Nguyen', role: 'FNOL Specialist', peril: 'Vandalism / Keyed Panels (COMP)', vehicle: '2024 Lexus RX 350', location: 'Uptown Dallas, TX', duration: '2m 58s', axiScore: 98, empathy: 99, dataScore: 97, sopScore: 98, redFlag: 'None', lossDetails: 'Parked vehicle sustained intentional key scratches across driver and passenger doors.', liability: '100% Comprehensive Vandalism Peril (stationary unoccupied).', damages: 'Cosmetic paint & clearcoat damage across 3 panels; drivable.', evidence: 'Security Pinpoint AX Sketch + 4 close-up EXIF photos.' },
  { id: 'EN-CALL-17', agent: 'Brian Miller', role: 'Roadside & Tow Desk', peril: 'Roadside Alternator Failure', vehicle: '2019 Honda CR-V', location: 'I-30 Shoulder, Arlington, TX', duration: '2m 29s', axiScore: 99, empathy: 100, dataScore: 98, sopScore: 99, redFlag: 'None', lossDetails: 'Vehicle experienced electrical/alternator failure and coasted safely onto highway shoulder.', liability: 'Non-collision Roadside Assistance dispatch only (zero collision deductible).', damages: 'No body damage; flatbed tow dispatched with live GPS ETA link.', evidence: 'Roadside Safe-Zone AX Sketch + Automated Tow SMS Tracker.' },
  { id: 'EN-CALL-18', agent: 'Olivia Grant', role: 'FNOL Specialist', peril: 'Uninsured Motorist Hit-and-Run (COLL)', vehicle: '2023 Hyundai Tucson', location: 'Garland Rd, Dallas, TX', duration: '3m 52s', axiScore: 96, empathy: 97, dataScore: 96, sopScore: 95, redFlag: 'None', lossDetails: 'Unknown pickup truck struck insured rear-left quarter panel at 7 O\'Clock and fled scene.', liability: 'Hit-and-run documented with partial plate & witness contact for UMPD qualification.', damages: 'Rear-left wheel well and bumper crushed; drivable with caution.', evidence: 'Hit-and-Run CR-3 AX Sketch + Witness SMS Statement Link.' },
  { id: 'EN-CALL-19', agent: 'Patrick Sheehan', role: 'Senior FNOL Rep', peril: 'Driveway Fixed-Object (COLL)', vehicle: '2022 Audi Q7', location: 'Southlake, TX 76092', duration: '3m 05s', axiScore: 94, empathy: 93, dataScore: 95, sopScore: 94, redFlag: 'None', lossDetails: 'Insured swerved to avoid neighborhood dog and clipped masonry mailbox pillar at 1 O\'Clock.', liability: 'Single-vehicle fixed-object collision; zero third-party vehicle.', damages: 'Front-right bumper cover, headlamp, and parking sensor damaged.', evidence: 'Single-Vehicle CR-3 AX Sketch + 3 EXIF photos.' },
  { id: 'EN-CALL-20', agent: 'Natalie Brooks', role: 'CAT Surge Rep', peril: 'Highway Flood Immersion (COMP)', vehicle: '2021 GMC Yukon Denali', location: 'Loop 12 Low-Water Crossing, Dallas, TX', duration: '3m 39s', axiScore: 97, empathy: 98, dataScore: 97, sopScore: 96, redFlag: 'None', lossDetails: 'Flash flood runoff inundated highway underpass; water hydrolocked engine.', liability: 'Comprehensive Flood Immersion Peril; occupant safety & rescue verified first.', damages: 'Engine hydrolock & interior electronics submerged; flagged Likely Total Loss*.', evidence: 'Roadway Immersion AX Sketch + Priority Total-Loss Salvage Routing.' }
];

// ── 10 SPANISH AGENT CALLS DATASET (100% BILINGUAL PARITY es-US) ──
const TEN_SPANISH_AGENT_CALLS = [
  { id: 'ES-CALL-01', agent: 'Mateo Rivera (Bilingual)', perilEs: 'Choque en Intersección / Giro a la Izquierda', perilEn: 'Intersection Left-Turn (COLL)', location: 'Oak Lawn Ave y Lemmon Ave, Dallas, TX', axiScore: 99, duration: '3m 36s', summaryEs: 'A) Detalles: Vehículo asegurado (Acura MDX 2022) girando con flecha verde; V2 impactó costado pasajero (2–3 PM). B) Responsabilidad Preliminar: V1 con derecho de paso. C) Daños/Lesiones: Pérdida Total Probable*; sin lesiones. D) Evidencia: Croquis AX CR-3 + 1 foto EXIF + Opt-In SMS ("OK").', summaryEn: 'A) Loss Details: Insured V1 turning on green arrow; V2 struck 2–3 PM passenger side. B) Liability: V1 had green arrow ROW. C) Damages/Injuries: Likely Total Loss*; no injuries. D) Evidence: CR-3 AX Sketch + EXIF photo + SMS Opt-In.' },
  { id: 'ES-CALL-02', agent: 'Sofía Hernández (Bilingual)', perilEs: 'Inundación Repentina — Vehículo Estacionado', perilEn: 'Parked Flash Flood (COMP)', location: '4820 Swiss Ave, Dallas, TX', axiScore: 98, duration: '3m 10s', summaryEs: 'A) Detalles: Inundación repentina mientras el vehículo estaba estacionado y desocupado. B) Responsabilidad: Cobertura Amplia (Comprehensive) 100%; preguntas de lesiones/policía omitidas por lógica contextual (N/A). C) Daños: Agua hasta el tablero; requiere grúa. D) Evidencia: Croquis Hidrológico AX + Radar NOAA.', summaryEn: 'A) Loss Details: Flash flood while parked & unoccupied. B) Liability: 100% Comprehensive Flood; injury/police skipped as N/A. C) Damages: Water to dashboard; tow required. D) Evidence: Hydrological AX Sketch + NOAA Radar.' },
  { id: 'ES-CALL-03', agent: 'Carlos Mendoza (Bilingual)', perilEs: 'Colisión por Alcance Trasero (6 PM)', perilEn: 'Rear-End Collision (COLL)', location: 'I-35E Sur, Dallas, TX', axiScore: 97, duration: '3m 48s', summaryEs: 'A) Detalles: Asegurado detenido en semáforo en rojo; V2 impactó defensa trasera a las 6 en punto. B) Responsabilidad: V1 detenido correctamente; V2 no guardó distancia. C) Daños/Lesiones: Cajuela y defensa dañadas; dolor leve de cuello reportado. D) Evidencia: Croquis CR-3 + Reporte Policial OCR.', summaryEn: 'A) Loss Details: Insured stopped at red light; V2 struck rear bumper at 6 O\'Clock. B) Liability: V1 stationary; V2 failed to maintain distance. C) Damages/Injuries: Trunk/bumper damage; mild neck soreness. D) Evidence: CR-3 Sketch + Police OCR.' },
  { id: 'ES-CALL-04', agent: 'Valeria Gómez (Bilingual)', perilEs: 'Tormenta de Granizo Severo', perilEn: 'Severe Hailstorm (COMP)', location: 'Arlington, TX 76011', axiScore: 99, duration: '2m 51s', summaryEs: 'A) Detalles: Granizo tamaño pelota de golf dañó cofre, toldo y parabrisas. B) Responsabilidad: Siniestro climático Comprehensive sin culpa. C) Daños: Múltiples abolladuras y cristal estrellado; conducible. D) Evidencia: Croquis Meteorológico AX + 5 fotos EXIF verificadas.', summaryEn: 'A) Loss Details: Golf-ball hail damaged hood, roof, and windshield. B) Liability: No-fault Comprehensive weather peril. C) Damages: Panel dents & cracked glass; drivable. D) Evidence: Weather AX Sketch + 5 EXIF photos.' },
  { id: 'ES-CALL-05', agent: 'Diego Vargas (Bilingual)', perilEs: 'Rozón Lateral por Cambio de Carril (9 PM)', perilEn: 'Lane-Change Sideswipe (COLL)', location: 'Loop 12, Irving, TX', axiScore: 96, duration: '3m 28s', summaryEs: 'A) Detalles: Otro vehículo cambió de carril sin precaución y rozó el costado izquierdo del conductor (9 PM). B) Responsabilidad: V1 mantuvo su carril; V2 realizó maniobra insegura. C) Daños/Lesiones: Puerta del conductor y espejo lateral; sin lesiones. D) Evidencia: Croquis CR-3 + Fotos EXIF.', summaryEn: 'A) Loss Details: V2 changed lanes unsafely and sideswiped V1 driver side (9 PM). B) Liability: V1 maintained lane; V2 unsafe lane change. C) Damages/Injuries: Driver door & mirror; no injuries. D) Evidence: CR-3 Sketch + EXIF photos.' },
  { id: 'ES-CALL-06', agent: 'Lucía Morales (Bilingual)', perilEs: 'Impacto con Animal en Carretera Rural', perilEn: 'Rural Deer Strike (COMP)', location: 'Carretera FM · 6 mi al Este de De Queen, AR', axiScore: 98, duration: '3m 19s', summaryEs: 'A) Detalles: Venado cruzó la carretera al anochecer impactando parrilla frontal (12 PM). B) Responsabilidad: Cobertura Comprehensive de fauna silvestre (captura neutral de 4 puntos). C) Daños: Radiador dañado; no conducible, sin lesiones humanas. D) Evidencia: Pin GPS Rural Confirmado + Croquis AX.', summaryEn: 'A) Loss Details: Deer crossed rural road at dusk striking front grille (12 PM). B) Liability: Comprehensive wildlife peril (4-point neutral capture). C) Damages: Radiator leaking; non-drivable, no human injuries. D) Evidence: Rural GPS Pin + AX Sketch.' },
  { id: 'ES-CALL-07', agent: 'Javier Ortiz (Flagged)', perilEs: 'Impacto Lateral T-Bone en Semáforo', perilEn: 'Intersection T-Bone (COLL)', location: 'Garland, TX 75040', axiScore: 71, duration: '4m 52s', summaryEs: 'A) Detalles: Colisión en crucero. B) Alerta AxiRate: El agente omitió preguntar por lesiones de ocupantes del segundo vehículo (V2) y no confirmó el consentimiento verbal SMS. C) Acción Automática: Enviado a cola de seguimiento 24h y módulo de capacitación.', summaryEn: 'A) Loss Details: Intersection collision. B) AxiRate Alert: Agent missed asking about V2 occupant injuries and skipped verbal SMS opt-in. C) Auto-Action: Routed to 24h Chaser Queue & coaching module.' },
  { id: 'ES-CALL-08', agent: 'Camila Castillo (Bilingual)', perilEs: 'Rotura de Parabrisas por Piedra en Autopista', perilEn: 'Windshield Glass Strike (COMP)', location: 'I-30 Este, Mesquite, TX', axiScore: 99, duration: '2m 34s', summaryEs: 'A) Detalles: Piedra proyectada en autopista estrelló el parabrisas delantero. B) Responsabilidad: Cobertura de Cristales sin culpa. C) Daños: Fisura en zona de cámaras ADAS; sin lesiones. D) Evidencia: Cita de reemplazo y calibración enviada por SMS.', summaryEn: 'A) Loss Details: Highway rock cracked front windshield. B) Liability: No-fault Glass coverage. C) Damages: Crack in ADAS camera zone; no injuries. D) Evidence: Glass replacement & calibration scheduled via SMS.' },
  { id: 'ES-CALL-09', agent: 'Andrés Silva (Bilingual)', perilEs: 'Caída de Rama de Árbol por Viento', perilEn: 'Falling Tree Limb (COMP)', location: 'Waco, TX 76701', axiScore: 97, duration: '3m 06s', summaryEs: 'A) Detalles: Ráfagas de viento derribaron rama sobre vehículo estacionado. B) Responsabilidad: Cobertura Comprehensive (0 mph desocupado). C) Daños: Toldo y medallón trasero dañados. D) Evidencia: Verificación climática NOAA + 3 fotos EXIF.', summaryEn: 'A) Loss Details: High wind gust dropped tree limb onto parked car. B) Liability: Comprehensive Falling Object (0 mph unoccupied). C) Damages: Roof & rear glass damaged. D) Evidence: NOAA wind verification + 3 EXIF photos.' },
  { id: 'ES-CALL-10', agent: 'Elena Navarro (Bilingual)', perilEs: 'Asistencia Vial — Falla de Alternador / Grúa', perilEn: 'Roadside Tow Dispatch', location: 'US-287, Waxahachie, TX', axiScore: 100, duration: '2m 22s', summaryEs: 'A) Detalles: Falla eléctrica sin colisión; vehículo asegurado en el acotamiento. B) Responsabilidad: Asistencia Vial (cero deducible de colisión). C) Daños: Mecánico únicamente; sin lesiones. D) Evidencia: Grúa despachada con rastreo GPS por SMS.', summaryEn: 'A) Loss Details: Non-collision electrical failure on highway shoulder. B) Liability: Roadside Assistance (zero collision deductible). C) Damages: Mechanical only; no injuries. D) Evidence: Tow dispatched with live SMS GPS tracker.' }
];

// ── 20 AGENT AXIRATE SCORES, FEEDBACK & TRAINING MODULES DATASET ──
const TWENTY_AGENT_SCORES_AND_TRAINING = [
  { rank: 1, agent: 'Hannah Abbott', team: 'Dallas FNOL Alpha', callsAudited: 148, avgScore: 98.4, cxScore: 99, dataScore: 98, sopScore: 98, status: '🏆 Gold Tier · Mentor Badge', feedback: '100% verbal SMS opt-in ("OK") capture and zero missed ACORD fields across 148 consecutive calls.', module: 'Completed All · Peer Coach Benchmark' },
  { rank: 2, agent: 'Mateo Rivera', team: 'Bilingual Express (EN/ES)', callsAudited: 162, avgScore: 98.1, cxScore: 99, dataScore: 98, sopScore: 97, status: '🏆 Gold Tier · Bilingual Star', feedback: 'Seamless code-switching and instant kinematic clock-face confirmation on both English and Spanish intakes.', module: 'Completed All · Bilingual Excellence' },
  { rank: 3, agent: 'Sarah Jenkins', team: 'Dallas FNOL Alpha', callsAudited: 134, avgScore: 97.6, cxScore: 98, dataScore: 98, sopScore: 97, status: '🏆 Gold Tier', feedback: 'Exemplary calm de-escalation on high-stress intersection total-loss calls; 99.2% in-call photo upload rate.', module: 'Completed All' },
  { rank: 4, agent: 'Devon Brooks', team: 'CAT Surge Unit', callsAudited: 210, avgScore: 97.2, cxScore: 97, dataScore: 98, sopScore: 96, status: '🏆 Gold Tier · CAT Leader', feedback: 'Correctly applied parked/unoccupied flood & hail logic on 100% of storm surge calls, saving 45s per call.', module: 'Completed All' },
  { rank: 5, agent: 'Sofía Hernández', team: 'Bilingual Express (EN/ES)', callsAudited: 140, avgScore: 96.9, cxScore: 98, dataScore: 96, sopScore: 97, status: '✅ Green · Exceeds Standard', feedback: 'Strong empathy and accurate rural GPS pinpointing on unnumbered county roads.', module: 'Optional Refresher: Commercial VIN OCR' },
  { rank: 6, agent: 'David Chen', team: 'Express Auto Desk', callsAudited: 155, avgScore: 96.4, cxScore: 96, dataScore: 97, sopScore: 96, status: '✅ Green · Exceeds Standard', feedback: '100% compliance with TX Ins. Code §4101 4-point neutral wildlife/animal capture.', module: 'Completed All' },
  { rank: 7, agent: 'Lauren Martinez', team: 'Glass & Comp Desk', callsAudited: 188, avgScore: 96.1, cxScore: 97, dataScore: 96, sopScore: 95, status: '✅ Green · Exceeds Standard', feedback: 'Fastest average handle time (2m 41s) with 99% ADAS camera calibration triage accuracy.', module: 'Completed All' },
  { rank: 8, agent: 'Marcus Vance', team: 'Dallas FNOL Alpha', callsAudited: 129, avgScore: 95.8, cxScore: 96, dataScore: 96, sopScore: 95, status: '✅ Green · Exceeds Standard', feedback: 'High accuracy on 4 Standardized A/B/C/D Summary Notes; zero supervisor edits required.', module: 'Completed All' },
  { rank: 9, agent: 'Rachel Kim', team: 'CAT Surge Unit', callsAudited: 175, avgScore: 95.3, cxScore: 96, dataScore: 95, sopScore: 95, status: '✅ Green · Exceeds Standard', feedback: 'Consistently validates in-call SHA-256 photo uploads before hanging up.', module: 'Completed All' },
  { rank: 10, agent: 'Carlos Mendoza', team: 'Bilingual Express (EN/ES)', callsAudited: 144, avgScore: 94.7, cxScore: 95, dataScore: 95, sopScore: 94, status: '✅ Green · Solid Performer', feedback: 'Accurate subrogation license plate and officer report number capture on rear-end losses.', module: 'Micro-Module: Lienholder Account Prompt' },
  { rank: 11, agent: 'Elena Rostova', team: 'Dallas FNOL Beta', callsAudited: 138, avgScore: 94.2, cxScore: 94, dataScore: 95, sopScore: 93, status: '✅ Green · Solid Performer', feedback: 'Excellent desktop fallback handling when callers dial from office landlines.', module: 'Completed All' },
  { rank: 12, agent: 'Amanda Price', team: 'SIU & Theft Triage', callsAudited: 112, avgScore: 93.8, cxScore: 95, dataScore: 93, sopScore: 93, status: '✅ Green · Solid Performer', feedback: 'Thorough key-fob custody and police department report number verification.', module: 'Completed All' },
  { rank: 13, agent: 'Jason Wright', team: 'Dallas FNOL Beta', callsAudited: 126, avgScore: 92.9, cxScore: 92, dataScore: 94, sopScore: 92, status: '✅ Green · Solid Performer', feedback: 'Strong 4-way stop right-of-way fact collection and total-loss airbag triage.', module: 'Micro-Module: Warm Empathy Opening' },
  { rank: 14, agent: 'Kevin O\'Connor', team: 'Commercial Fleet Desk', callsAudited: 104, avgScore: 91.5, cxScore: 90, dataScore: 93, sopScore: 91, status: '✅ Green · Solid Performer', feedback: 'Handles 3+ vehicle chain-reaction commercial intakes cleanly; slight rush on closing recap.', module: 'Micro-Module: Multi-Party Summary Recap' },
  { rank: 15, agent: 'Megan Foster', team: 'Express Auto Desk', callsAudited: 131, avgScore: 90.4, cxScore: 91, dataScore: 90, sopScore: 90, status: '✅ Green · Meets Standard', feedback: 'Good neutral documentation on shared-fault parking lot collisions.', module: 'Micro-Module: Clock-Face Impact Probing' },
  { rank: 16, agent: 'Olivia Grant', team: 'Dallas FNOL Beta', callsAudited: 119, avgScore: 88.7, cxScore: 89, dataScore: 88, sopScore: 89, status: '⚠️ Amber · Targeted Coaching', feedback: 'Missed witness phone number on 2 hit-and-run intakes; auto-remediated by 24h SMS Chaser.', module: 'Assigned: MOD-WIT-02 (3-Min Witness Capture)' },
  { rank: 17, agent: 'Patrick Sheehan', team: 'Express Auto Desk', callsAudited: 122, avgScore: 86.2, cxScore: 85, dataScore: 87, sopScore: 86, status: '⚠️ Amber · Targeted Coaching', feedback: 'Occasionally accepts vague "side impact" without asking 12-hour clock position (e.g., 2PM/3PM vs 9PM).', module: 'Assigned: MOD-KIN-04 (Clock-Face Geometry)' },
  { rank: 18, agent: 'Brandon L.', team: 'Tier-1 Overflow', callsAudited: 98, avgScore: 74.5, cxScore: 76, dataScore: 74, sopScore: 73, status: '🚨 Phase 1 Coaching Plan', feedback: 'Skipped in-call photo verification on 4 calls and overlooked an EXIF date discrepancy.', module: 'Mandatory: MOD-SIU-01 (In-Call Photo & EXIF Gate)' },
  { rank: 19, agent: 'Javier Ortiz', team: 'Bilingual Overflow', callsAudited: 92, avgScore: 71.2, cxScore: 74, dataScore: 70, sopScore: 69, status: '🚨 Phase 2 Written Coaching', feedback: 'Missed asking about Other Party (V2) occupant injuries on 3 intersection collisions.', module: 'Mandatory: MOD-BI-03 (Third-Party Injury Triage)' },
  { rank: 20, agent: 'Chris D.', team: 'Tier-1 Overflow', callsAudited: 85, avgScore: 65.8, cxScore: 64, dataScore: 68, sopScore: 65, status: '🚨 Phase 3 Supervisor Review (Due-Process Protected)', feedback: 'Improperly speculated on coverage deductibles during FNOL intake and skipped verbal SMS opt-in.', module: 'Mandatory: MOD-REG-01 (TX §4101 Non-Adjudication Boundary)' }
];

/**
 * Pass 4: Adversarial Persona & Multi-Turn Stress Hardening
 * ----------------------------------------------------------------------------
 * Mirofish multi-turn adversarial caller/buyer simulations feed raw, messy ASR
 * transcript fragments into this engine (interrupted speech, mid-sentence digit
 * corrections, EN/ES code-switching, noisy roadside audio, SMB price objections).
 * These seams must never throw and must never let unescaped/garbled fragments
 * leak into the downstream HTML-rendered sales tour or claim summary notes.
 */
const ASR_NOISE_MARKERS = /\[(inaudible|noise|crosstalk|static|unintelligible|wind|siren)\]/gi;
const ASR_FILLER_WORDS = /\b(uh|um|uhh|umm|er|erm)\b/gi;
const DIGIT_CORRECTION_SPLIT = /\b(?:no wait|i mean|sorry|scratch that|correction|actually|let me correct that)\b/i;
const CODE_SWITCH_ES_HINTS = /\b(perd[oó]n|disculpe|es que|el carro|la p[oó]liza|s[ií]|gracias|por favor|choque|accidente)\b/i;

/**
 * Collapses a raw multi-turn caller utterance (interrupted speech, mid-sentence
 * digit corrections, EN/ES code-switching, noisy roadside audio) into a single
 * clean, de-noised fragment safe for downstream HTML rendering. Always returns a
 * well-formed object and never throws, regardless of input shape.
 */
function sanitizeAdversarialCallerUtterance(rawUtterance) {
  if (typeof rawUtterance !== 'string' || rawUtterance.trim().length === 0) {
    return { clean: '', hadNoise: false, hadCorrection: false, codeSwitched: false, interrupted: false };
  }

  let working = rawUtterance;
  // NTLB-GEMINI3-PILLAR-3-AGENT-01: detect via non-global clones so a /g regex's
  // shared lastIndex can never leak state between calls and miss a noise marker.
  const hadNoise = new RegExp(ASR_NOISE_MARKERS.source, 'i').test(working) ||
    new RegExp(ASR_FILLER_WORDS.source, 'i').test(working);
  working = working.replace(ASR_NOISE_MARKERS, ' ').replace(ASR_FILLER_WORDS, ' ');

  // Mid-sentence digit/fact correction: keep only the segment AFTER the final
  // correction marker, since that reflects the caller's latest, corrected intent.
  let hadCorrection = false;
  const segments = working.split(DIGIT_CORRECTION_SPLIT);
  if (segments.length > 1) {
    hadCorrection = true;
    working = segments[segments.length - 1];
  }

  const codeSwitched = CODE_SWITCH_ES_HINTS.test(rawUtterance);

  // Interrupted speech: caller cut off mid-sentence (trailing dash/ellipsis or no
  // terminal punctuation after a reasonably long fragment).
  const trimmed = working.trim();
  const interrupted = /[-–—]\s*$/.test(trimmed) || (trimmed.length > 12 && !/[.!?]$/.test(trimmed));

  const clean = trimmed
    .replace(/\s{2,}/g, ' ')
    .replace(/^[,;:\s-]+/, '')
    .trim();

  return { clean, hadNoise: Boolean(hadNoise), hadCorrection, codeSwitched, interrupted };
}

/**
 * SMB price objection classifier for the Stage 4 Interactive Discovery &
 * Closing journey seam. Fail-safe: unrecognized or malformed input classifies
 * as 'none' rather than throwing, so a hostile/garbled buyer utterance never
 * breaks the live sales tour.
 */
const SMB_PRICE_OBJECTION_PATTERNS = Object.freeze([
  { type: 'too_expensive', pattern: /\b(too expensive|too much money|can'?t afford|pricey|price is high)\b/i, rebuttalKey: 'REBUTTAL_ROI_PER_CALL' },
  { type: 'competitor_cheaper', pattern: /\b(cheaper (elsewhere|option|quote)|competitor|other (vendor|company) (quoted|offered))\b/i, rebuttalKey: 'REBUTTAL_TOTAL_COST_OF_OWNERSHIP' },
  { type: 'need_budget_approval', pattern: /\b(need (to )?check (the )?budget|need approval|talk to (my )?(boss|manager|finance|cfo))\b/i, rebuttalKey: 'REBUTTAL_PILOT_PROGRAM' },
  { type: 'not_right_now', pattern: /\b(not (right )?now|maybe (later|next quarter)|revisit (this )?(later|next year))\b/i, rebuttalKey: 'REBUTTAL_URGENCY_COST_OF_DELAY' }
]);

function classifySmbPriceObjection(utterance) {
  if (typeof utterance !== 'string' || utterance.trim().length === 0) {
    return { ok: false, objectionType: 'none', rebuttalKey: null };
  }
  for (const entry of SMB_PRICE_OBJECTION_PATTERNS) {
    if (entry.pattern.test(utterance)) {
      return { ok: true, objectionType: entry.type, rebuttalKey: entry.rebuttalKey };
    }
  }
  return { ok: true, objectionType: 'none', rebuttalKey: null };
}

/**
 * Builds the 4 Standardized Executive Claim Summary Notes (A, B, C, D) for any call record,
 * completely free of raw ASR noise or post-call sales Q&A pollution.
 */
function buildFourStandardizedClaimNotes(record) {
  const f = (record && record.fnol) || {};
  const lf = f.lossFacts || {};
  const exec = f.executiveSummaryNotes || {};
  const geo = sceneDiagramEngine.resolveSceneGeometry(record || {});
  const isComp = /comp|flood|hail|weather|animal|glass|theft|vandal|tree/i.test(String(f.coverageType || f.lossType || f.lossSubtypeLabel || ''));
  const hasInjuries = Boolean(f.hasInjuries);
  const isLikelyTotalLoss = Boolean(f.likelyTotalLoss !== false);

  // Clean Loss Details (Note A)
  // Journey seam: locationOfLoss/dateOfLoss/vehicleInfo/incidentSynopsis originate from the
  // live voice/webchat intake transcript (caller free text), so they must be HTML-escaped
  // before any downstream consumer renders these notes in the browser-facing sales tour.
  const cleanSynopsis = exec.incidentSynopsis ? esc(sanitizeAdversarialCallerUtterance(exec.incidentSynopsis).clean || exec.incidentSynopsis) :
    `Two-vehicle intersection collision at ${esc(f.locationOfLoss) || 'Oak Lawn Ave &amp; Lemmon Ave, Dallas, TX 75219'} on ${esc(f.dateOfLoss) || '2026-10-23 (Yesterday)'}. Insured vehicle (${esc(f.vehicleInfo) || '2022 Acura MDX A-Spec'}) was executing a left-hand turn on a protected Green Arrow when adverse vehicle (V2) entered the intersection and struck V1&#39;s passenger side between 2:00 and 3:00.`;

  const noteA_LossDetails =
    `Date & Location: ${esc(f.dateOfLoss) || 'Yesterday'} at ${esc(f.locationOfLoss) || 'Oak Lawn Ave & Lemmon Ave, Dallas, TX 75219'} (Weather: ${esc(lf.weather) || 'Dry & Sunny · Clear Visibility'} · Road: ${esc(lf.roadCondition) || 'Dry Asphalt'}). ` +
    `Insured Vehicle (V1): ${esc(f.vehicleInfo) || '2022 Acura MDX A-Spec (VIN Verified)'}. ` +
    `Narrative: ${cleanSynopsis}`;

  // Clean Liability / Right-of-Way Facts (Note B — Preliminary & Non-Adjudicative per TX Ins. Code §4101)
  const noteB_Liability =
    `Traffic Control & Right-of-Way: ${esc(lf.trafficSignal) || 'Protected Green Arrow / Signalized Intersection'}. ` +
    `${esc(exec.rightOfWayAndManeuver) || 'Insured V1 entered intersection with Green Arrow right-of-way; Adverse V2 (Northbound on Lemmon Ave) failed to stop/yield and struck V1 on the right passenger side.'} ` +
    `[Preliminary Factual Intake — Formal fault/liability determination reserved strictly for Carrier's Licensed Adjuster per TX Ins. Code §4101].`;

  // Clean Damages / Injuries (Note C)
  const noteC_DamagesInjuries =
    `Impact Clock & Damages: ${ geo.clockInfo ? esc(geo.clockInfo.clockLabel) : (esc(lf.impactPoint) || '2:00–3:00 Passenger Side Door & Front Fender')}. ` +
    `Drivability & Triage: ${isLikelyTotalLoss ? 'Not safely drivable — Flagged LIKELY TOTAL LOSS* (Salvage & Tow Hold Recommended).' : 'Drivable — Standard Appraisal Routing.'} ` +
    `Insured (V1) Injuries: ${hasInjuries ? 'Injuries Reported (' + (esc(f.injuryStatus) || 'Routed to BI') + ')' : 'No Known Injuries reported on call'}. ` +
    `Other Party (V2) Injuries: ${esc(f.otherPartyInjuryStatus) || 'Asked & Documented Only — No injuries reported in V2'}.`;

  // Clean Evidence / Images / AX Sketch (Note D)
  const photoCount = Math.max(1, Number(f.photosReceived || (f.photos && f.photos.length) || 1));
  const noteD_EvidenceSketch =
    `AX Sketch (CR-3 Vector Diagram): Auto-generated (${esc(geo.templateLabelEn) || 'Intersection Impact Schematic'}) with Kinematic Clock-Face Check (${geo.kinematicValidation && geo.kinematicValidation.consistent ? 'VERIFIED: V2 Northbound trajectory physically matches 2PM/3PM Passenger Side impact' : 'RED FLAG REVIEW'}). ` +
    `Forensic Images: ${photoCount} in-call photo(s) validated with SHA-256 hash & EXIF GPS/Timestamp chain of custody. ` +
    `Police Report: ${esc(f.policeReport) || 'None Filed On-Scene'} (${esc(f.policeReportNumber) || 'Self-Reported FNOL'}). ` +
    `SMS Verbal Auth ("OK"): Confirmed on call — 2-Way AngelText™ unlocked.`;

  return {
    noteA_LossDetails,
    noteB_Liability,
    noteC_DamagesInjuries,
    noteD_EvidenceSketch,
    isComp,
    hasInjuries,
    isLikelyTotalLoss,
    geo
  };
}

/**
 * Renders the Contrasting Loss Benchmark Call Summary Report (Stage 2)
 * where the 5 Major Parts of a Call Summary Report are explained on a loss
 * DIFFERENT from the prospect's demo call (e.g., Comprehensive Flash Flood / Hail vs. Demo Collision),
 * with Prezi-style Spotlight Zoom, Side Arrow Pointers, and 5-Role Business Impact!
 */
function renderContrastingLossAnatomyStage(liveRecord) {
  const livePeril = String((liveRecord && liveRecord.fnol && liveRecord.fnol.lossSubtypeLabel) || 'Intersection Left-Turn / T-Bone Collision');
  const mockFloodRecord = {
    callSid: 'CA-CONTRAST-FLOOD-88410',
    fnol: {
      callerName: 'Marcus Vance (Contrasting Peril Benchmark)',
      policyNumber: 'POL-TX-2026-44910',
      dateOfLoss: '2026-10-23 (Overnight Flash Flood)',
      locationOfLoss: '3810 Lovers Lane, Dallas, TX 75225 (Inland > 250 mi from Coast)',
      vehicleInfo: '2023 Ford F-150 Lariat SuperCrew · VIN: 1FTFW1E84PFA99201',
      lossType: 'flood',
      lossSubtypeLabel: 'Comprehensive Loss: Parked Flash Flood',
      lossDescription: 'Vehicle was parked and unoccupied in residential driveway overnight when heavy flash flooding rose up to the lower dashboard and soaked interior electronics.',
      injuryStatus: 'N/A (Not Asked — Parked/Unoccupied Vehicle)',
      otherPartyInjuryStatus: 'N/A — Single-Vehicle Unoccupied Weather Peril',
      policeReport: 'N/A (Not Required for Unoccupied Weather Peril)',
      policeReportNumber: 'NOAA Weather Verification #NWS-FWD-2026-881',
      photosReceived: 4,
      likelyTotalLoss: true,
      lossFacts: {
        impactPoint: 'Freshwater Intrusion up to Lower Dashboard (Parked / Unoccupied)',
        weather: 'Severe Flash Flood Warning · 3.8 in/hr Rainfall (NOAA Radar Verified)',
        roadCondition: 'Submerged Residential Driveway (0 mph Stationary)',
        trafficSignal: 'Not Applicable (Parked & Unoccupied in Driveway)'
      }
    }
  };
  const floodSvg = sceneDiagramEngine.renderSceneDiagramSvg(mockFloodRecord, 'en');

  return (
    '<div id="stage2ContrastingAnatomyWrap">' +
    /* Top Contrasting Peril Explanation Banner */
    '<div style="background:linear-gradient(135deg,#172554 0%,#1E3A8A 100%);color:#FFFFFF;border-radius:14px;padding:18px 22px;margin-bottom:16px;box-shadow:0 8px 24px rgba(23,37,84,0.16);border:2px solid #3B82F6;">' +
    '  <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:12px;">' +
    '    <div>' +
    '      <div style="font-size:11.5px;font-weight:800;color:#93C5FD;text-transform:uppercase;letter-spacing:.06em;">STAGE 2 OF 5 · ANATOMY OF THE CALL SUMMARY REPORT (ON A CONTRASTING LOSS PERIL)</div>' +
    '      <div style="font-family:var(--display);font-size:22px;font-weight:900;margin-top:3px;">Why We Walk Through a Contrasting Peril First — Then Reveal Your Live Demo Call</div>' +
    '      <div style="font-size:13.5px;color:#DBEAFE;margin-top:4px;max-width:900px;line-height:1.45;">In your live demo call, you tested a <b>' + esc(livePeril) + '</b>. Below, we first walk through the <b>5 Major Parts of the Call Summary Report</b> on a <b>Comprehensive Parked Flash-Flood Loss</b> so you can see how the system dynamically adapts its questions, badges, A/B/C/D notes, and AX Sketch across completely different perils—before you click <b>Stage 3: Your Live Demo Call</b>!</div>' +
    '    </div>' +
    '    <div style="display:flex;gap:8px;flex-wrap:wrap;">' +
    '      <button type="button" class="btn" onclick="stepAnatomySpotlight(1)" style="background:#3B82F6;font-weight:800;padding:10px 16px;">🎯 Highlight Next Section (Prezi Zoom) ➔</button>' +
    '      <button type="button" class="btn-outline" onclick="navigatePortal(1,\'sec-1-1\')" style="background:#FFFFFF;color:#172554;font-weight:800;padding:10px 16px;">Skip to Stage 3: Your Live Demo Call ➔</button>' +
    '    </div>' +
    '  </div>' +
    '</div>' +

    /* CALLOUT MODE SWITCHER + COACHMARK PROGRESS BAR (IMAGE 2 STYLE) */
    '<div class="coachmark-mode-bar no-print">' +
    '  <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;margin-bottom:10px;">' +
    '    <div style="font-size:11.5px;font-weight:900;color:#93C5FD;text-transform:uppercase;letter-spacing:.08em;">SELECT TRAINING &amp; SALES CALLOUT MODE (CLICK NEXT TO DIVE DEEP INTO EACH SECTION)</div>' +
    '    <div style="display:flex;gap:6px;flex-wrap:wrap;">' +
    '      <button type="button" id="cmModeBtn_guided" class="cm-mode-pill active" onclick="setAnatomyCalloutMode(\'guided\')">1. Guided Tour (Prezi Zoom + Spotlight)</button>' +
    '      <button type="button" id="cmModeBtn_static" class="cm-mode-pill" onclick="setAnatomyCalloutMode(\'static\')">2. Static SOP Guide (Side Pointers)</button>' +
    '      <button type="button" id="cmModeBtn_focus" class="cm-mode-pill" onclick="setAnatomyCalloutMode(\'focus\')">3. Live Focus Hints (Micro-Callouts)</button>' +
    '    </div>' +
    '  </div>' +
    '  <div style="display:flex;gap:6px;flex-wrap:wrap;">' +
    '    <button type="button" id="anatPill_1" class="anat-step-pill active" onclick="setAnatomyStep(1)"><span class="anat-badge">1</span> Part 1: Instant Triage Header &amp; Badges</button>' +
    '    <button type="button" id="anatPill_2" class="anat-step-pill" onclick="setAnatomyStep(2)"><span class="anat-badge">2</span> Part 2: 4 Standardized Summary Notes (A/B/C/D)</button>' +
    '    <button type="button" id="anatPill_3" class="anat-step-pill" onclick="setAnatomyStep(3)"><span class="anat-badge">3</span> Part 3: AX Sketch (CR-3) &amp; Red-Flag Check</button>' +
    '    <button type="button" id="anatPill_4" class="anat-step-pill" onclick="setAnatomyStep(4)"><span class="anat-badge">4</span> Part 4: ACORD 125/127 &amp; Contextual Peril Logic</button>' +
    '    <button type="button" id="anatPill_5" class="anat-step-pill" onclick="setAnatomyStep(5)"><span class="anat-badge">5</span> Part 5: SIU EXIF Photo Vault &amp; 2-Way SMS</button>' +
    '  </div>' +
    '</div>' +

    /* STICKY INTERACTIVE COACHMARK DOCK (MATCHING IMAGE 2: STEP X OF 5 + GUIDED SOP + 5-ROLE BUSINESS IMPACT) */
    '<div id="anatomyCoachmarkDock" class="coachmark-dock-card no-print">' +
    '  <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:8px;">' +
    '    <div style="display:flex;align-items:center;gap:10px;">' +
    '      <span id="anatDockStepBadge" style="background:#1D4ED8;color:#FFFFFF;font-size:12px;font-weight:900;padding:4px 12px;border-radius:999px;">Step 1 of 5</span>' +
    '      <span id="anatDockTitle" style="font-family:var(--display);font-size:20px;font-weight:900;color:#FFFFFF;">Part 1: Instant Coverage, Peril &amp; Severity Triage Header</span>' +
    '    </div>' +
    '    <div style="display:flex;gap:8px;align-items:center;">' +
    '      <button type="button" class="cm-nav-btn" onclick="stepAnatomySpotlight(-1)">⬅ Previous</button>' +
    '      <button type="button" class="cm-nav-btn primary" onclick="stepAnatomySpotlight(1)">Highlight Next Section ➔</button>' +
    '      <button type="button" class="cm-nav-btn" onclick="setAnatomyCalloutMode(\'static\')" title="Show all sections without dimming">Show All 5 Parts</button>' +
    '    </div>' +
    '  </div>' +
    '  <div style="font-size:11px;font-weight:800;color:#93C5FD;text-transform:uppercase;letter-spacing:.06em;margin-bottom:3px;">GUIDED SOP &amp; WHAT IS IN THIS SECTION</div>' +
    '  <div id="anatDockSopText" style="font-size:13.5px;color:#F8FAFC;line-height:1.5;margin-bottom:10px;">In the first 3 seconds of opening a claim, the desk adjuster or supervisor sees 5 color-coded triage pills: <b>COMP vs. COLL</b>, <b>Exact Loss Subtype</b>, <b>Injury Triage</b>, <b>Likely Total Loss*</b>, and <b>Verbal SMS Opt-In ("OK")</b>. Because this contrasting example is a <b>Parked Flash-Flood</b>, the engine automatically switches the badge to <b>COMP (COMPREHENSIVE)</b> and records Injuries/Police as <b>N/A (Parked/Unoccupied)</b>—never wasting caller time on irrelevant collision questions!</div>' +
    '  <div style="background:rgba(15,23,42,0.75);border:1px solid #3B82F6;border-left:4px solid #60A5FA;border-radius:8px;padding:10px 14px;">' +
    '    <div style="font-size:11px;font-weight:900;color:#60A5FA;text-transform:uppercase;letter-spacing:.05em;margin-bottom:4px;">BUSINESS &amp; DOWNSTREAM IMPACT (HOW IT SUPPORTS EVERY ROLE)</div>' +
    '    <div id="anatDockRoleImpact" style="font-size:12.5px;color:#E2E8F0;line-height:1.5;">' +
    '      <b>👤 Customer:</b> Never asked robotic injury questions when their parked car flooded · <b>🎧 FNOL Rep:</b> Instant visual routing without reading a 5-minute transcript · <b>📋 Team Leader:</b> Zero misrouted COMP vs. COLL claims · <b>📈 Team Manager:</b> Early Salvage/Total-Loss hold saves 4+ days of storage fees · <b>🌐 WFM:</b> Cuts CAT storm call handle time by 45 seconds per call.' +
    '    </div>' +
    '  </div>' +
    '</div>' +

    /* 5 MAJOR PARTS OF THE CALL SUMMARY REPORT WITH SIDE SPEECH-BUBBLE POINTERS (IMAGE 1 STYLE) */
    '<div class="anatomy-canvas-grid">' +

    /* PART 1 OF 5: INSTANT TRIAGE HEADER & SEVERITY BADGES */
    '<div id="anatPart_1" class="anat-part-row active-spotlight" onclick="focusAnatomyPart(1)">' +
    '  <div class="side-pointer-callout">' +
    '    <div class="spc-num">PART 1 OF 5</div>' +
    '    <div class="spc-title">INSTANT TRIAGE HEADER &amp; SEVERITY BADGES</div>' +
    '    <div class="spc-body">1) COMP vs. COLL Coverage<br>2) Peril Subtype<br>3) Contextual N/A Injury Logic<br>4) Likely Total Loss* Flag<br>5) Verbal SMS Auth ("OK")</div>' +
    '    <div class="spc-arrow-right"></div>' +
    '  </div>' +
    '  <div class="anat-card-stage">' +
    '    <div class="anat-step-corner-badge">1</div>' +
    '    <div class="fnol-header-bar" style="margin-bottom:10px;">' +
    '      <h3 style="margin:0;color:#172554;font-size:17px;">Part 1 · Instant Claim Triage Header (Contrasting Loss: Parked Flash Flood)</h3>' +
    '      <div class="badge-row">' +
    '        <span class="status-badge-green">COMP (COMPREHENSIVE)</span>' +
    '        <span class="status-badge-green">Weather Peril: Parked Flash Flood</span>' +
    '        <span class="status-badge-green">Injuries: N/A (Parked/Unoccupied)</span>' +
    '        <span class="status-badge-red">Likely Total Loss* (Dashboard Waterline)</span>' +
    '        <span class="status-badge-green">✅ SMS Auth: OK (Direct Texting Unlocked)</span>' +
    '      </div>' +
    '    </div>' +
    '    <div class="focus-micro-hint">💡 <b>Focus Micro-Callout (Smart Peril Validation):</b> When caller states <i>"parked in my driveway during the flood"</i>, deterministic rule <code>PERIL-PARKED-01</code> suppresses injury &amp; police questions and marks them <code>N/A — Parked/Unoccupied</code> so the caller is never asked <i>"Were you injured inside your unoccupied car?"</i></div>' +
    '  </div>' +
    '</div>' +

    /* PART 2 OF 5: EXECUTIVE CALL SUMMARY NOTES — 4 STANDARDIZED CLAIM SUMMARY NOTES (A/B/C/D — IMAGE 1 EXACT SPEC) */
    '<div id="anatPart_2" class="anat-part-row dimmed-spotlight" onclick="focusAnatomyPart(2)">' +
    '  <div class="side-pointer-callout">' +
    '    <div class="spc-num">PART 2 OF 5</div>' +
    '    <div class="spc-title">EXECUTIVE CALL SUMMARY NOTES</div>' +
    '    <div class="spc-body"><b>4 STANDARDIZED CLAIM SUMMARY NOTES:</b><br>A) LOSS DETAILS<br>B) LIABILITY<br>C) DAMAGES / INJURIES<br>D) EVIDENCE / IMAGES / AX SKETCH</div>' +
    '    <div class="spc-arrow-right"></div>' +
    '  </div>' +
    '  <div class="anat-card-stage">' +
    '    <div class="anat-step-corner-badge">2</div>' +
    '    <h3 style="margin:0 0 10px 0;color:#172554;font-size:17px;">Part 2 · Executive Call Summary Notes (4 Standardized Claim Summary Notes — Ready for Guidewire / Duck Creek)</h3>' +
    '    <div class="acord-grid">' +
    '      <div style="background:#F8FAFC;border:1.5px solid #CBD5E1;border-left:5px solid #172554;border-radius:8px;padding:12px;">' +
    '        <div style="font-size:12px;font-weight:900;color:#172554;text-transform:uppercase;margin-bottom:4px;">A) LOSS DETAILS</div>' +
    '        <div style="font-size:13px;color:#0F172A;line-height:1.45;"><b>Date/Location:</b> 2026-10-23 (Overnight) at 3810 Lovers Ln, Dallas, TX 75225 (Inland &gt;250 mi from coast · Freshwater runoff). <b>Vehicle:</b> 2023 Ford F-150 Lariat. <b>Synopsis:</b> Heavy flash flooding rose into residential driveway while vehicle was parked and unoccupied.</div>' +
    '      </div>' +
    '      <div style="background:#F8FAFC;border:1.5px solid #CBD5E1;border-left:5px solid #2563EB;border-radius:8px;padding:12px;">' +
    '        <div style="font-size:12px;font-weight:900;color:#2563EB;text-transform:uppercase;margin-bottom:4px;">B) LIABILITY (PRELIMINARY FACTS)</div>' +
    '        <div style="font-size:13px;color:#0F172A;line-height:1.45;"><b>Stationary / Unoccupied Vehicle (0 mph):</b> 100% Comprehensive Weather/Flood Peril; zero comparative negligence and no adverse third-party vehicle involved. <i>(Non-adjudicative intake record per TX Ins. Code §4101).</i></div>' +
    '      </div>' +
    '      <div style="background:#F8FAFC;border:1.5px solid #CBD5E1;border-left:5px solid #DC2626;border-radius:8px;padding:12px;">' +
    '        <div style="font-size:12px;font-weight:900;color:#DC2626;text-transform:uppercase;margin-bottom:4px;">C) DAMAGES / INJURIES</div>' +
    '        <div style="font-size:13px;color:#0F172A;line-height:1.45;"><b>Water Intrusion Depth:</b> Reached lower dashboard &amp; carpet (non-starter; flatbed tow &amp; <b>Likely Total Loss*</b> salvage triage). <b>Injuries:</b> N/A (Unoccupied vehicle; zero human occupants).</div>' +
    '      </div>' +
    '      <div style="background:#F8FAFC;border:1.5px solid #CBD5E1;border-left:5px solid #16A34A;border-radius:8px;padding:12px;">' +
    '        <div style="font-size:12px;font-weight:900;color:#16A34A;text-transform:uppercase;margin-bottom:4px;">D) EVIDENCE / IMAGES / AX SKETCH</div>' +
    '        <div style="font-size:13px;color:#0F172A;line-height:1.45;"><b>AX Sketch:</b> Hydrological Water-Line Schematic generated. <b>NOAA Radar:</b> Verified 3.8 in/hr flash flood warning. <b>Images:</b> 4 SHA-256 EXIF-validated waterline photos received in-call.</div>' +
    '      </div>' +
    '    </div>' +
    '    <div class="focus-micro-hint">💡 <b>Focus Micro-Callout (Zero Verbatim Clutter):</b> Instead of dumping raw, fragmented phone transcripts onto the adjuster\'s screen, AxiRate deterministically synthesizes the <b>4 Standardized A/B/C/D Claim Notes</b> so any adjuster or supervisor grasps the claim in 10 seconds.</div>' +
    '  </div>' +
    '</div>' +

    /* PART 3 OF 5: AUTOMATED AX SKETCH (CR-3 DIAGRAM) & KINEMATIC / NOAA VERIFICATION */
    '<div id="anatPart_3" class="anat-part-row dimmed-spotlight" onclick="focusAnatomyPart(3)">' +
    '  <div class="side-pointer-callout">' +
    '    <div class="spc-num">PART 3 OF 5</div>' +
    '    <div class="spc-title">AX SKETCH &amp; RED-FLAG VERIFIER</div>' +
    '    <div class="spc-body">• Auto-renders CR-3 Vector Diagram<br>• Flood Water-Line vs. 2-Car Intersection<br>• Kinematic 2PM/3PM vs. 9PM Trajectory Red-Flag Check</div>' +
    '    <div class="spc-arrow-right"></div>' +
    '  </div>' +
    '  <div class="anat-card-stage">' +
    '    <div class="anat-step-corner-badge">3</div>' +
    '    <h3 style="margin:0 0 8px 0;color:#172554;font-size:17px;">Part 3 · Automated AX Sketch (Contrasting Hydrological Water-Line vs. Intersection CR-3)</h3>' +
    '    <div style="margin-bottom:8px;">' + floodSvg + '</div>' +
    '    <div class="focus-micro-hint">💡 <b>Focus Micro-Callout (Multi-Peril AX Sketch Engine):</b> For a Flood claim, AX Sketch plots the exact water intrusion level (Dashboard vs. Rocker Panel) and inland freshwater distance. For your Intersection Collision in Stage 3, AX Sketch plots Eastbound V1 vs. Northbound V2 and verifies the <b>2PM/3PM Passenger Side</b> impact geometry!</div>' +
    '  </div>' +
    '</div>' +

    /* PART 4 OF 5: 4-CARD ACORD 125/127 & POLICE / NOAA CORROBORATION */
    '<div id="anatPart_4" class="anat-part-row dimmed-spotlight" onclick="focusAnatomyPart(4)">' +
    '  <div class="side-pointer-callout">' +
    '    <div class="spc-num">PART 4 OF 5</div>' +
    '    <div class="spc-title">ACORD 125 / 127 &amp; CORROBORATION</div>' +
    '    <div class="spc-body">• Policy &amp; Lienholder<br>• Vehicle &amp; Salvage Triage<br>• NOAA Weather Radar / Police OCR<br>• Zero Re-Keying into ClaimCenter</div>' +
    '    <div class="spc-arrow-right"></div>' +
    '  </div>' +
    '  <div class="anat-card-stage">' +
    '    <div class="anat-step-corner-badge">4</div>' +
    '    <h3 style="margin:0 0 8px 0;color:#172554;font-size:17px;">Part 4 · Structured ACORD 125 / 127 Mapping &amp; Automated External Corroboration</h3>' +
    '    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:10px;">' +
    '      <div style="background:#F8FAFC;border:1px solid #CBD5E1;border-radius:8px;padding:10px;font-size:12.5px;"><b>1. Policy &amp; Deductible:</b><br>POL-TX-2026-44910 · $250 Comprehensive Deductible · Ford Motor Credit Lienholder</div>' +
    '      <div style="background:#F8FAFC;border:1px solid #CBD5E1;border-radius:8px;padding:10px;font-size:12.5px;"><b>2. 2nd Listener NOAA Check:</b><br>Verified NWS Flash Flood Warning &amp; 3.8 in/hr precipitation in ZIP 75225</div>' +
    '      <div style="background:#F8FAFC;border:1px solid #CBD5E1;border-radius:8px;padding:10px;font-size:12.5px;"><b>3. Guidewire / Duck Creek JSON:</b><br>100% pre-mapped ACORD XML/JSON payload delivered via webhook in &lt;2 seconds</div>' +
    '    </div>' +
    '  </div>' +
    '</div>' +

    /* PART 5 OF 5: IN-CALL SIU PHOTO VAULT & 2-WAY ANGELTEXT SMS */
    '<div id="anatPart_5" class="anat-part-row dimmed-spotlight" onclick="focusAnatomyPart(5)">' +
    '  <div class="side-pointer-callout">' +
    '    <div class="spc-num">PART 5 OF 5</div>' +
    '    <div class="spc-title">SIU PHOTO VAULT &amp; ANGELTEXT™ SMS</div>' +
    '    <div class="spc-body">• Live In-Call Photo Receipt<br>• SHA-256 EXIF GPS/Date Fraud Check<br>• Guided 10-Photo Sequence<br>• 2-Way SMS Texting Hub</div>' +
    '    <div class="spc-arrow-right"></div>' +
    '  </div>' +
    '  <div class="anat-card-stage">' +
    '    <div class="anat-step-corner-badge">5</div>' +
    '    <h3 style="margin:0 0 8px 0;color:#172554;font-size:17px;">Part 5 · Real-Time In-Call Photo Verification (SHA-256 EXIF Fraud Radar) &amp; 2-Way SMS</h3>' +
    '    <div style="background:#F0FDF4;border:1.5px solid #86EFAC;border-radius:8px;padding:12px;font-size:13px;color:#14532D;">' +
    '      <b>✅ Verified While Still on the Call:</b> Angel texts the secure upload link during the call, confirms photo receipt before hanging up, inspects binary EXIF GPS &amp; shutter timestamps (flagging recycled or out-of-state fraud photos), and unlocks 2-way <b>AngelText™</b> for the assigned adjuster.' +
    '    </div>' +
    '  </div>' +
    '</div>' +

    '</div>' + /* End .anatomy-canvas-grid */

    /* CTA TO PROCEED TO STAGE 3: YOUR LIVE DEMO CALL */
    '<div class="next-step-cta-box no-print" style="margin-top:18px;">' +
    '  <div>' +
    '    <div style="font-size:11px;font-weight:800;color:#93C5FD;text-transform:uppercase;">Stage 2 Complete · You Now Know the 5 Major Parts</div>' +
    '    <div style="font-family:var(--display);font-size:19px;font-weight:900;">Next: Inspect YOUR Live Demo Call in the Production Carrier Environment</div>' +
    '  </div>' +
    '  <button type="button" class="btn" onclick="navigatePortal(1,\'sec-1-1\')" style="background:#22C55E;color:#0F172A;font-weight:900;font-size:14px;padding:12px 20px;">Go to Stage 3: Your Live Demo Call ➔</button>' +
    '</div>' +
    '</div>'
  );
}

/**
 * Renders Stage 4: Interactive Executive Discovery Questions, 5-Role Business Impact Matrix & Closing Pitch
 */
function renderInteractiveDiscoveryAndClosingStage() {
  return (
    '<div id="stage4DiscoveryClosingWrap">' +
    '<div style="background:linear-gradient(135deg,#172554 0%,#1E3A8A 100%);color:#FFFFFF;border-radius:14px;padding:20px 24px;margin-bottom:18px;border:2px solid #3B82F6;">' +
    '  <div style="font-size:11.5px;font-weight:800;color:#93C5FD;text-transform:uppercase;letter-spacing:.06em;">STAGE 4 OF 5 · INTERACTIVE EXECUTIVE DISCOVERY &amp; MULTI-ROLE BUSINESS CASE</div>' +
    '  <div style="font-family:var(--display);font-size:24px;font-weight:900;margin-top:4px;">How AIAgentAngel.com (&ldquo;AIAA.com&rdquo;) &amp; AxiRate™ Support Your Claims &amp; CX Operations</div>' +
    '  <div style="font-size:14px;color:#DBEAFE;margin-top:4px;line-height:1.5;">Click your primary operational priorities below to customize the executive ROI &amp; deployment summary for your Customers, Frontline Reps, Team Leaders, Team Managers, and Workforce Management (WFM).</div>' +
    '</div>' +

    /* INTERACTIVE DISCOVERY QUESTIONS */
    '<section class="panel" style="border:2px solid #3B82F6;">' +
    '  <h2 style="margin-top:0;">🎯 Interactive Executive Discovery — Select What Matters Most to Your Team</h2>' +
    '  <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:12px;margin-bottom:16px;">' +
    '    <div class="disc-q-card" style="background:#F8FAFC;border:1.5px solid #CBD5E1;border-radius:10px;padding:14px;">' +
    '      <div style="font-size:11.5px;font-weight:900;color:#1D4ED8;text-transform:uppercase;margin-bottom:6px;">Question 1 · Current Employee Call QA</div>' +
    '      <div style="font-weight:800;color:#172554;font-size:14px;margin-bottom:8px;">What percentage of your human FNOL / CSR calls are manually audited today?</div>' +
    '      <div style="display:flex;gap:6px;flex-wrap:wrap;">' +
    '        <button type="button" class="disc-opt-btn active" onclick="selectDiscoveryOption(1,\'1-2%\',this)">1% – 2% (Industry Avg)</button>' +
    '        <button type="button" class="disc-opt-btn" onclick="selectDiscoveryOption(1,\'3-5%\',this)">3% – 5%</button>' +
    '        <button type="button" class="disc-opt-btn" onclick="selectDiscoveryOption(1,\'5-10%\',this)">5% – 10%</button>' +
    '      </div>' +
    '      <div id="discFeedback_1" style="margin-top:8px;font-size:12px;color:#166534;font-weight:700;">➔ AxiRate™ moves you from 2% random sampling to <b>100% automated auditing</b> across 108 CX &amp; Claims SOP factors in &lt;4 seconds per call.</div>' +
    '    </div>' +

    '    <div class="disc-q-card" style="background:#F8FAFC;border:1.5px solid #CBD5E1;border-radius:10px;padding:14px;">' +
    '      <div style="font-size:11.5px;font-weight:900;color:#1D4ED8;text-transform:uppercase;margin-bottom:6px;">Question 2 · FNOL &amp; CAT Surge Capacity</div>' +
    '      <div style="font-weight:800;color:#172554;font-size:14px;margin-bottom:8px;">Where do your biggest call queue bottlenecks occur?</div>' +
    '      <div style="display:flex;gap:6px;flex-wrap:wrap;">' +
    '        <button type="button" class="disc-opt-btn active" onclick="selectDiscoveryOption(2,\'cat\',this)">CAT Storms &amp; Weather Surges</button>' +
    '        <button type="button" class="disc-opt-btn" onclick="selectDiscoveryOption(2,\'afterhours\',this)">After-Hours &amp; Weekends</button>' +
    '        <button type="button" class="disc-opt-btn" onclick="selectDiscoveryOption(2,\'monday\',this)">Monday Morning / Lunch Spikes</button>' +
    '      </div>' +
    '      <div id="discFeedback_2" style="margin-top:8px;font-size:12px;color:#166534;font-weight:700;">➔ AIAA.com acts as an <b>Extra 24/7 FNOL Rep &amp; Elastic CAT Rep</b>—answering 500+ concurrent storm calls in &lt;800ms with zero hold time.</div>' +
    '    </div>' +

    '    <div class="disc-q-card" style="background:#F8FAFC;border:1.5px solid #CBD5E1;border-radius:10px;padding:14px;">' +
    '      <div style="font-size:11.5px;font-weight:900;color:#1D4ED8;text-transform:uppercase;margin-bottom:6px;">Question 3 · Supervisor File &amp; Multi-Call Audits</div>' +
    '      <div style="font-weight:800;color:#172554;font-size:14px;margin-bottom:8px;">How much time do Team Leaders spend cross-checking calls, notes &amp; police reports?</div>' +
    '      <div style="display:flex;gap:6px;flex-wrap:wrap;">' +
    '        <button type="button" class="disc-opt-btn active" onclick="selectDiscoveryOption(3,\'high\',this)">20–30 min per audited file</button>' +
    '        <button type="button" class="disc-opt-btn" onclick="selectDiscoveryOption(3,\'med\',this)">10–20 min per audited file</button>' +
    '        <button type="button" class="disc-opt-btn" onclick="selectDiscoveryOption(3,\'backlog\',this)">Too busy to audit consistently</button>' +
    '      </div>' +
    '      <div id="discFeedback_3" style="margin-top:8px;font-size:12px;color:#166534;font-weight:700;">➔ AxiRate\'s <b>Multi-Call &amp; Cross-Document Audit Engine</b> compares multiple calls, claim notes &amp; police reports automatically—speeding up review times by <b>50% to 90%</b>.</div>' +
    '    </div>' +
    '  </div>' +
    '</section>' +

    /* CLOSING EXECUTIVE PITCH: THE 4 CORE PILLARS OF AIAA.COM */
    '<section class="panel" style="background:#FFFFFF;border:2px solid #172554;">' +
    '  <div style="font-size:11.5px;font-weight:900;color:#1D4ED8;text-transform:uppercase;letter-spacing:.06em;">EXECUTIVE CLOSING SUMMARY · HOW AIAA.COM TRANSFORMS YOUR OPERATION</div>' +
    '  <h2 style="margin-top:4px;font-size:21px;">4 Immediate Ways AIAgentAngel.com (&ldquo;AIAA.com&rdquo;) Delivers Measurable ROI</h2>' +
    '  <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(250px,1fr));gap:12px;margin-bottom:18px;">' +
    '    <div style="background:#EFF6FF;border:1.5px solid #93C5FD;border-top:4px solid #1D4ED8;border-radius:10px;padding:14px;">' +
    '      <div style="font-weight:900;color:#172554;font-size:15px;margin-bottom:6px;">1. Review 100% of Current Employee Calls</div>' +
    '      <div style="font-size:13px;color:#334155;line-height:1.45;">Keep your existing telephony and human reps—simply feed call recordings into <b>AxiRate™</b> to grade 100% of employee calls on <b>Customer Experience (CX), Empathy, and Claims SOP Needs</b> across 108 customizable factors.</div>' +
    '    </div>' +
    '    <div style="background:#F0FDF4;border:1.5px solid #86EFAC;border-top:4px solid #16A34A;border-radius:10px;padding:14px;">' +
    '      <div style="font-weight:900;color:#14532D;font-size:15px;margin-bottom:6px;">2. Extra FNOL Rep · CAT Rep · Surge Support</div>' +
    '      <div style="font-size:13px;color:#334155;line-height:1.45;">Deploy AI Agent Angel as an elastic <b>overflow FNOL rep, after-hours desk, or 500-line CAT weather surge unit</b> that answers in &lt;800ms, captures photos/GPS pins in-call, and warm-transfers complex BI claims.</div>' +
    '    </div>' +
    '    <div style="background:#EFF6FF;border:1.5px solid #93C5FD;border-top:4px solid #2563EB;border-radius:10px;padding:14px;">' +
    '      <div style="font-weight:900;color:#172554;font-size:15px;margin-bottom:6px;">3. Multi-Call Reviews &amp; Audits (50%–90% Faster)</div>' +
    '      <div style="font-size:13px;color:#334155;line-height:1.45;">Instead of listening to 4 separate calls on one claim, supervisors use <b>Batch Multi-Call &amp; File Review</b> to cross-examine Call #1, Call #2, Adjuster Notes, EXIF Photos, and the Police Report in seconds.</div>' +
    '    </div>' +
    '    <div style="background:#FFFBEB;border:1.5px solid #FDE68A;border-top:4px solid #D97706;border-radius:10px;padding:14px;">' +
    '      <div style="font-weight:900;color:#78350F;font-size:15px;margin-bottom:6px;">4. Automated 24h Doc Chaser &amp; Coaching</div>' +
    '      <div style="font-size:13px;color:#334155;line-height:1.45;">Whenever a rep forgets a required question or a photo/police report is missing, AxiRate automatically queues a <b>24-hour SMS/outbound follow-up</b> and assigns a 3-minute micro-training module to the rep.</div>' +
    '    </div>' +
    '  </div>' +

    /* 5-STAKEHOLDER VALUE MATRIX TABLE (CUSTOMER, REP, TEAM LEADER, TEAM MANAGER, WFM) */
    '  <h3 style="color:#172554;font-size:17px;margin-bottom:8px;">📊 Multi-Role Impact Matrix — What It Does for Every Stakeholder</h3>' +
    '  <div style="overflow-x:auto;">' +
    '    <table>' +
    '      <thead>' +
    '        <tr style="background:#172554;color:#FFFFFF;">' +
    '          <th style="color:#FFFFFF;width:20%;">Stakeholder Role</th>' +
    '          <th style="color:#FFFFFF;width:32%;">Core Pain Eliminated</th>' +
    '          <th style="color:#FFFFFF;width:33%;">How AIAA.com + AxiRate™ Supports Them</th>' +
    '          <th style="color:#FFFFFF;width:15%;">Verified KPI Impact</th>' +
    '        </tr>' +
    '      </thead>' +
    '      <tbody>' +
    '        <tr><td class="k"><b>1. Customer / Policyholder</b></td><td class="v">25-minute hold times during roadside stress; repeating the same story to 3 adjusters.</td><td class="v">Ring-1 (&lt;800ms) empathetic answer in English/Spanish, guided SMS photo/map link, and instant claim number.</td><td class="v"><b style="color:#16A34A;">0s Hold · +34 NPS</b></td></tr>' +
    '        <tr><td class="k"><b>2. Frontline FNOL Rep / Adjuster</b></td><td class="v">15 minutes of manual after-call typing, ACORD data entry, and chasing missing photos.</td><td class="v">Receives <b>4 Standardized A/B/C/D Summary Notes</b>, ACORD 125/127 JSON, CR-3 AX Sketch, and Verbal SMS Opt-In ("OK").</td><td class="v"><b style="color:#1D4ED8;">-15 Min Admin / Claim</b></td></tr>' +
    '        <tr><td class="k"><b>3. Claims Team Leader</b></td><td class="v">Blind spots from only auditing 2% of calls; hours spent listening to long recordings.</td><td class="v">100% of rep calls scored across 108 factors; multi-call batch comparison; automated 3-min coaching modules.</td><td class="v"><b style="color:#16A34A;">100% QA · 75% Faster</b></td></tr>' +
    '        <tr><td class="k"><b>4. Claims Team Manager / VP</b></td><td class="v">Claim leakage from missed subrogation, late total-loss salvage holds, and SIU photo fraud.</td><td class="v">Kinematic 2PM/3PM red-flag checks, SHA-256 EXIF photo fraud vault, and 24h SLA document chaser dashboard.</td><td class="v"><b style="color:#1D4ED8;">-18% to -25% Leakage</b></td></tr>' +
    '        <tr><td class="k"><b>5. Workforce Mgmt (WFM)</b></td><td class="v">Unpredictable CAT hail/flood spikes, overtime burnout, and 6-week BPO staffing ramp lags.</td><td class="v">Elastic <b>Extra FNOL Rep / CAT Surge Rep</b> scaling from 1 to 500+ concurrent lines instantly 24/7/365.</td><td class="v"><b style="color:#16A34A;">100% SLA in CAT Surge</b></td></tr>' +
    '      </tbody>' +
    '    </table>' +
    '  </div>' +
    '</section>' +

    '<div class="next-step-cta-box no-print">' +
    '  <div>' +
    '    <div style="font-size:11px;font-weight:800;color:#93C5FD;text-transform:uppercase;">Stage 4 Complete · Ready for Deep Proof</div>' +
    '    <div style="font-family:var(--display);font-size:19px;font-weight:900;">Next: Explore the 4 Interactive Example Data Sets (20 EN Calls · 10 ES Calls · 20 Agent Scores)</div>' +
    '  </div>' +
    '  <button type="button" class="btn" onclick="navigatePortal(6,\'sec-6-3\')" style="background:#3B82F6;font-weight:900;padding:12px 20px;">Open Stage 5: Example Data Sets Library ➔</button>' +
    '</div>' +
    '</div>'
  );
}

/**
 * Renders Stage 5: The 4 Interactive Example Data Sets Library with Clear Explanations of Each Link
 *  - Dataset 1: AxiRate™ Explained (Interactive Demo Style)
 *  - Dataset 2: 20 Agent Calls — English Data Set
 *  - Dataset 3: 10 Agent Calls — Spanish Data Set
 *  - Dataset 4: 20 Agent AxiRate™ Scores, Feedback & Training Modules
 */
function renderInteractiveDataSetsStage() {
  return (
    '<div id="stage5DataSetsLibraryWrap">' +
    '<div style="background:linear-gradient(135deg,#172554 0%,#1E3A8A 100%);color:#FFFFFF;border-radius:14px;padding:20px 24px;margin-bottom:16px;border:2px solid #3B82F6;">' +
    '  <div style="font-size:11.5px;font-weight:800;color:#93C5FD;text-transform:uppercase;letter-spacing:.06em;">STAGE 5 OF 5 · INTERACTIVE EXAMPLE DATA SETS &amp; PROOF LIBRARY</div>' +
    '  <div style="font-family:var(--display);font-size:24px;font-weight:900;margin-top:4px;">Explore Our 4 Live Benchmark Data Sets — With Clear Explanations of Each Link</div>' +
    '  <div style="font-size:14px;color:#DBEAFE;margin-top:4px;line-height:1.5;">Click any of the 4 Data Set cards below to inspect the live records, 108-factor AxiRate™ breakdowns, English &amp; Spanish agent calls, and automated coaching / training modules.</div>' +
    '</div>' +

    /* 4 DATA SET LINK CARDS WITH CLEAR EXPLANATIONS */
    '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:12px;margin-bottom:18px;" class="no-print">' +
    '  <div id="dsCard_1" class="ds-link-card active" onclick="switchDataSetTab(1)">' +
    '    <div style="font-size:11px;font-weight:900;color:#1D4ED8;text-transform:uppercase;">DATA SET LINK 1</div>' +
    '    <div style="font-family:var(--display);font-size:17px;font-weight:900;color:#172554;margin:4px 0;">1. AxiRate™ Explained (Demo Style)</div>' +
    '    <div style="font-size:12.5px;color:#475569;line-height:1.4;"><b>What You Will See:</b> Step-by-step interactive walkthrough of how AxiRate grades 100% of calls across 108 factors (CX, Data Collection, Validation &amp; Multi-Call Audits) in under 4 seconds.</div>' +
    '    <div style="margin-top:8px;font-size:12px;font-weight:800;color:#1D4ED8;">🔍 Open Interactive Explainer ➔</div>' +
    '  </div>' +

    '  <div id="dsCard_2" class="ds-link-card" onclick="switchDataSetTab(2)">' +
    '    <div style="font-size:11px;font-weight:900;color:#1D4ED8;text-transform:uppercase;">DATA SET LINK 2</div>' +
    '    <div style="font-family:var(--display);font-size:17px;font-weight:900;color:#172554;margin:4px 0;">2. 20 Agent Calls — English</div>' +
    '    <div style="font-size:12.5px;color:#475569;line-height:1.4;"><b>What You Will See:</b> 20 complete English FNOL &amp; CSR calls spanning Left-Turn, Rear-End, Flood, Hail, Deer Strike, Glass, Theft, and Red-Flag calls with A/B/C/D notes &amp; scores.</div>' +
    '    <div style="margin-top:8px;font-size:12px;font-weight:800;color:#1D4ED8;">📂 Inspect 20 English Calls ➔</div>' +
    '  </div>' +

    '  <div id="dsCard_3" class="ds-link-card" onclick="switchDataSetTab(3)">' +
    '    <div style="font-size:11px;font-weight:900;color:#16A34A;text-transform:uppercase;">DATA SET LINK 3</div>' +
    '    <div style="font-family:var(--display);font-size:17px;font-weight:900;color:#172554;margin:4px 0;">3. 10 Agent Calls — Spanish</div>' +
    '    <div style="font-size:12.5px;color:#475569;line-height:1.4;"><b>What You Will See:</b> 10 native Spanish (<code>es-US</code>) FNOL &amp; CSR calls with side-by-side Spanish &amp; English 4-part A/B/C/D adjuster summaries and 100% bilingual parity.</div>' +
    '    <div style="margin-top:8px;font-size:12px;font-weight:800;color:#16A34A;">🌐 Inspect 10 Spanish Calls ➔</div>' +
    '  </div>' +

    '  <div id="dsCard_4" class="ds-link-card" onclick="switchDataSetTab(4)">' +
    '    <div style="font-size:11px;font-weight:900;color:#1D4ED8;text-transform:uppercase;">DATA SET LINK 4</div>' +
    '    <div style="font-family:var(--display);font-size:17px;font-weight:900;color:#172554;margin:4px 0;">4. 20 Agent Scores &amp; Training</div>' +
    '    <div style="font-size:12.5px;color:#475569;line-height:1.4;"><b>What You Will See:</b> Full 20-rep AxiRate™ QA leaderboard, coaching feedback packets, due-process safeguards, and automated 3-minute micro-training modules.</div>' +
    '    <div style="margin-top:8px;font-size:12px;font-weight:800;color:#1D4ED8;">🎓 Inspect 20 Rep Scorecards ➔</div>' +
    '  </div>' +
    '</div>' +

    /* TAB 1: AXIRATE EXPLAINED (INTERACTIVE DEMO STYLE) */
    '<div id="dsPane_1" class="ds-pane" style="display:block;">' +
    '  <section class="panel">' +
    '    <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:12px;">' +
    '      <h2 style="margin:0;border:none;padding:0;">🔬 Data Set 1 · AxiRate™ Explained (Interactive Demo Style — How 100% Call &amp; File Auditing Works)</h2>' +
    '      <span class="status-badge-green">92% Deterministic Code + 8% Optional AI/ASR</span>' +
    '    </div>' +
    '    <p style="font-size:13.5px;color:#334155;margin-bottom:14px;">Most insurance carriers and TPAs manually sample only <b>1% to 3%</b> of their FNOL and customer service calls because a supervisor needs 20+ minutes to listen to a call, check Guidewire notes, and score a spreadsheet. <b>AxiRate™</b> audits <b>100% of calls in under 4 seconds</b> across three customizable pillars:</p>' +
    '    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:12px;margin-bottom:16px;">' +
    '      <div style="background:#EFF6FF;border:1.5px solid #93C5FD;border-radius:10px;padding:14px;">' +
    '        <div style="font-size:11.5px;font-weight:900;color:#1D4ED8;text-transform:uppercase;">Pillar 1 · 36 Factors</div>' +
    '        <div style="font-size:16px;font-weight:900;color:#172554;margin:4px 0;">Customer Experience (CX) &amp; Empathy</div>' +
    '        <div style="font-size:12.5px;color:#334155;line-height:1.45;">Verifies safety-first inquiry within 15 seconds, calm tone under stress, zero interruption, clear claim-number handoff, and bilingual language matching.</div>' +
    '      </div>' +
    '      <div style="background:#F0FDF4;border:1.5px solid #86EFAC;border-radius:10px;padding:14px;">' +
    '        <div style="font-size:11.5px;font-weight:900;color:#166534;text-transform:uppercase;">Pillar 2 · 42 Factors</div>' +
    '        <div style="font-size:16px;font-weight:900;color:#172554;margin:4px 0;">FNOL &amp; ACORD Data Completeness</div>' +
    '        <div style="font-size:12.5px;color:#334155;line-height:1.45;">Checks 100% of required ACORD 125/127 slots: VIN, exact intersection/mile marker, 12-hour clock impact point, drivability, V1 &amp; V2 injury status, and verbal SMS opt-in ("OK").</div>' +
    '      </div>' +
    '      <div style="background:#FFFBEB;border:1.5px solid #FDE68A;border-radius:10px;padding:14px;">' +
    '        <div style="font-size:11.5px;font-weight:900;color:#B45309;text-transform:uppercase;">Pillar 3 · 30 Factors</div>' +
    '        <div style="font-size:16px;font-weight:900;color:#172554;margin:4px 0;">SIU Red Flags &amp; Multi-Call Consistency</div>' +
    '        <div style="font-size:12.5px;color:#334155;line-height:1.45;">Cross-checks kinematic impact geometry (2PM/3PM vs. 9PM), binary EXIF photo GPS/timestamps, NOAA weather radar, and compares Call #1 vs. Call #2 vs. Police Report.</div>' +
    '      </div>' +
    '    </div>' +
    '    <div style="background:#F8FAFC;border:1px solid #CBD5E1;border-radius:10px;padding:14px;">' +
    '      <div style="font-weight:800;color:#172554;font-size:14px;margin-bottom:6px;">⚡ How Multi-Call &amp; Cross-Document Batch Review Cuts Supervisor Audit Time by 50%–90%:</div>' +
    '      <div style="font-size:13px;color:#334155;line-height:1.5;">When a claim has 3 recorded calls, 12 adjuster file notes, 6 uploaded photos, and a 4-page police report, AxiRate ingests the entire bundle and highlights <b>only the discrepancies</b> (e.g., <i>"Caller stated zero injuries on FNOL Call #1 at 2:14 PM, Police Report logs Code C possible complaint of pain, and Call #2 claims 3 passengers"</i>)—turning a 30-minute manual file audit into a 90-second executive review.</div>' +
    '    </div>' +
    '  </section>' +
    '</div>' +

    /* TAB 2: 20 AGENT CALLS — ENGLISH DATA SET */
    '<div id="dsPane_2" class="ds-pane" style="display:none;">' +
    '  <section class="panel">' +
    '    <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:12px;">' +
    '      <h2 style="margin:0;border:none;padding:0;">📂 Data Set 2 · 20 Agent Calls — English Benchmark Data Set (Click Any Row to Expand A/B/C/D Notes)</h2>' +
    '      <span class="status-badge-green">20 Complete English Calls · 14 Peril Types</span>' +
    '    </div>' +
    '    <p style="font-size:13px;color:#475569;margin-bottom:12px;">This dataset contains 20 complete English auto claims calls handled across FNOL, Express Desk, CAT Surge, and Tier-1 CSRs (including 3 flagged calls demonstrating how AxiRate catches kinematic conflicts, EXIF photo anomalies, and missed SOP questions).</p>' +
    '    <div style="overflow-x:auto;">' +
    '      <table>' +
    '        <thead>' +
    '          <tr style="background:#172554;color:#FFFFFF;">' +
    '            <th style="color:#FFFFFF;">Call ID</th>' +
    '            <th style="color:#FFFFFF;">Agent &amp; Desk</th>' +
    '            <th style="color:#FFFFFF;">Loss Peril &amp; Vehicle</th>' +
    '            <th style="color:#FFFFFF;">AxiScore (CX / Data / SOP)</th>' +
    '            <th style="color:#FFFFFF;">Red-Flag / Audit Status</th>' +
    '            <th style="color:#FFFFFF;">Action</th>' +
    '          </tr>' +
    '        </thead>' +
    '        <tbody>' +
    TWENTY_ENGLISH_AGENT_CALLS.map((c, idx) => {
      const isFlagged = c.axiScore < 80;
      const badgeCls = isFlagged ? 'status-badge-red' : 'status-badge-green';
      return (
        '<tr style="cursor:pointer;" onclick="toggleEnCallDetail(' + idx + ')">' +
        '  <td class="v"><b>' + esc(c.id) + '</b><br><span style="font-size:11px;color:#64748B;">' + esc(c.duration) + '</span></td>' +
        '  <td class="v"><b>' + esc(c.agent) + '</b><br><span style="font-size:11.5px;color:#475569;">' + esc(c.role) + '</span></td>' +
        '  <td class="v"><b>' + esc(c.peril) + '</b><br><span style="font-size:11.5px;color:#475569;">' + esc(c.vehicle) + ' · ' + esc(c.location) + '</span></td>' +
        '  <td class="v"><span class="' + badgeCls + '">' + c.axiScore + '/100</span><br><span style="font-size:11px;color:#475569;">CX:' + c.empathy + ' · Data:' + c.dataScore + ' · SOP:' + c.sopScore + '</span></td>' +
        '  <td class="v" style="font-size:12px;font-weight:700;color:' + (isFlagged ? '#DC2626' : '#166534') + ';">' + esc(c.redFlag) + '</td>' +
        '  <td class="v"><button type="button" class="btn-outline" style="font-size:11.5px;padding:4px 10px;">View A/B/C/D Notes ▾</button></td>' +
        '</tr>' +
        '<tr id="enCallDetailRow_' + idx + '" style="display:' + (idx === 0 ? 'table-row' : 'none') + ';background:#EFF6FF;">' +
        '  <td colspan="6" style="padding:12px 16px;">' +
        '    <div style="font-size:12px;font-weight:900;color:#1D4ED8;margin-bottom:6px;">📋 4 STANDARDIZED CLAIM SUMMARY NOTES FOR ' + esc(c.id) + ' (' + esc(c.agent) + '):</div>' +
        '    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:8px;font-size:12.5px;">' +
        '      <div style="background:#FFFFFF;border:1px solid #BFDBFE;border-left:4px solid #172554;padding:8px;border-radius:6px;"><b>A) LOSS DETAILS:</b><br>' + esc(c.lossDetails) + '</div>' +
        '      <div style="background:#FFFFFF;border:1px solid #BFDBFE;border-left:4px solid #2563EB;padding:8px;border-radius:6px;"><b>B) LIABILITY:</b><br>' + esc(c.liability) + '</div>' +
        '      <div style="background:#FFFFFF;border:1px solid #BFDBFE;border-left:4px solid #DC2626;padding:8px;border-radius:6px;"><b>C) DAMAGES / INJURIES:</b><br>' + esc(c.damages) + '</div>' +
        '      <div style="background:#FFFFFF;border:1px solid #BFDBFE;border-left:4px solid #16A34A;padding:8px;border-radius:6px;"><b>D) EVIDENCE / AX SKETCH:</b><br>' + esc(c.evidence) + '</div>' +
        '    </div>' +
        '  </td>' +
        '</tr>'
      );
    }).join('') +
    '        </tbody>' +
    '      </table>' +
    '    </div>' +
    '  </section>' +
    '</div>' +

    /* TAB 3: 10 AGENT CALLS — SPANISH DATA SET */
    '<div id="dsPane_3" class="ds-pane" style="display:none;">' +
    '  <section class="panel">' +
    '    <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:12px;">' +
    '      <h2 style="margin:0;border:none;padding:0;">🌐 Data Set 3 · 10 Agent Calls — Spanish Benchmark Data Set (100% Bilingual Parity es-US)</h2>' +
    '      <span class="status-badge-green">10 Native Spanish Calls · Simultaneous ES + EN Notes</span>' +
    '    </div>' +
    '    <p style="font-size:13px;color:#475569;margin-bottom:12px;">Every Spanish call is conducted in natural, empathetic <code>es-US</code> Spanish while automatically generating both <b>Spanish and English 4-part A/B/C/D Summary Notes</b> so any monolingual or bilingual desk adjuster can work the file immediately.</p>' +
    '    <div style="overflow-x:auto;">' +
    '      <table>' +
    '        <thead>' +
    '          <tr style="background:#172554;color:#FFFFFF;">' +
    '            <th style="color:#FFFFFF;">Call ID</th>' +
    '            <th style="color:#FFFFFF;">Bilingual Agent</th>' +
    '            <th style="color:#FFFFFF;">Siniestro (ES) / Peril (EN)</th>' +
    '            <th style="color:#FFFFFF;">AxiScore</th>' +
    '            <th style="color:#FFFFFF;">Simultaneous Spanish &amp; English A/B/C/D Summary Notes</th>' +
    '          </tr>' +
    '        </thead>' +
    '        <tbody>' +
    TEN_SPANISH_AGENT_CALLS.map(c => {
      const isFlagged = c.axiScore < 80;
      return (
        '<tr>' +
        '  <td class="v"><b>' + esc(c.id) + '</b><br><span style="font-size:11px;color:#64748B;">' + esc(c.duration) + '</span></td>' +
        '  <td class="v"><b>' + esc(c.agent) + '</b><br><span style="font-size:11px;color:#475569;">' + esc(c.location) + '</span></td>' +
        '  <td class="v"><b>' + esc(c.perilEs) + '</b><br><span style="font-size:11.5px;color:#1D4ED8;font-weight:700;">' + esc(c.perilEn) + '</span></td>' +
        '  <td class="v"><span class="' + (isFlagged ? 'status-badge-red' : 'status-badge-green') + '">' + c.axiScore + '/100</span></td>' +
        '  <td class="v" style="font-size:12px;line-height:1.45;">' +
        '    <div style="margin-bottom:4px;"><b style="color:#172554;">[ES]</b> ' + esc(c.summaryEs) + '</div>' +
        '    <div style="color:#1E3A8A;"><b style="color:#1D4ED8;">[EN]</b> ' + esc(c.summaryEn) + '</div>' +
        '  </td>' +
        '</tr>'
      );
    }).join('') +
    '        </tbody>' +
    '      </table>' +
    '    </div>' +
    '  </section>' +
    '</div>' +

    /* TAB 4: 20 AGENT AXIRATE SCORES, FEEDBACK & TRAINING MODULES */
    '<div id="dsPane_4" class="ds-pane" style="display:none;">' +
    '  <section class="panel">' +
    '    <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:12px;">' +
    '      <h2 style="margin:0;border:none;padding:0;">🎓 Data Set 4 · 20 Agent AxiRate™ Scores, Coaching Feedback &amp; Training Modules</h2>' +
    '      <span class="status-badge-green">100% Call Coverage · Due-Process Protected</span>' +
    '    </div>' +
    '    <p style="font-size:13px;color:#475569;margin-bottom:12px;">Shows how Team Leaders and QA Managers use AxiRate™ to celebrate top performers, identify specific skill gaps across 100% of calls, and automatically assign 3-minute micro-training modules (with statutory human-review due process).</p>' +
    '    <div style="overflow-x:auto;">' +
    '      <table>' +
    '        <thead>' +
    '          <tr style="background:#172554;color:#FFFFFF;">' +
    '            <th style="color:#FFFFFF;">Rank &amp; Agent</th>' +
    '            <th style="color:#FFFFFF;">Team / Unit</th>' +
    '            <th style="color:#FFFFFF;">Calls Audited</th>' +
    '            <th style="color:#FFFFFF;">Avg AxiScore (CX / Data / SOP)</th>' +
    '            <th style="color:#FFFFFF;">Tier &amp; Coaching Status</th>' +
    '            <th style="color:#FFFFFF;">Automated Coaching Feedback &amp; Assigned Training Module</th>' +
    '          </tr>' +
    '        </thead>' +
    '        <tbody>' +
    TWENTY_AGENT_SCORES_AND_TRAINING.map(a => {
      const badgeCls = a.avgScore >= 90 ? 'status-badge-green' : (a.avgScore >= 80 ? 'pill' : 'status-badge-red');
      return (
        '<tr>' +
        '  <td class="v"><b>#' + a.rank + ' · ' + esc(a.agent) + '</b></td>' +
        '  <td class="v">' + esc(a.team) + '</td>' +
        '  <td class="v"><b>' + a.callsAudited + '</b> (100%)</td>' +
        '  <td class="v"><span class="' + badgeCls + '">' + a.avgScore + '%</span><br><span style="font-size:11px;color:#475569;">CX:' + a.cxScore + ' · Data:' + a.dataScore + ' · SOP:' + a.sopScore + '</span></td>' +
        '  <td class="v" style="font-size:12px;font-weight:800;">' + esc(a.status) + '</td>' +
        '  <td class="v" style="font-size:12px;line-height:1.45;">' + esc(a.feedback) + '<br><b style="color:#1D4ED8;">🎓 Module: ' + esc(a.module) + '</b></td>' +
        '</tr>'
      );
    }).join('') +
    '        </tbody>' +
    '      </table>' +
    '    </div>' +
    '  </section>' +
    '</div>' +

    /* 900-CALL MULTI-VERTICAL EXPANDED BENCHMARK EXPLORER (300 PI INTAKE + 300 TPA AUTO + 300 SPANISH AUTO) */
    require('./multi_vertical_900_calls_engine').render900MultiVerticalExplorerSection() +

    '</div>'
  );
}

/**
 * Renders Stage 1: Thank You for Completing the Demo + "START HERE" Big Bold Arrow Menu Page
 * (Prezi-style Workflow Canvas connecting all 5 Stages + Quick Launch into the 4 Data Sets).
 */
function renderWelcomeStartHereMenuStage(record) {
  const callerName = (record && record.fnol && record.fnol.callerName && !/Not Provided/i.test(record.fnol.callerName))
    ? record.fnol.callerName
    : 'Executive Guest';
  const callSid = (record && (record.claimRef || record.callSid)) || 'DEMO-CALL';
  const perilLabel = (record && record.fnol && record.fnol.lossSubtypeLabel) || 'Intersection Left-Turn / T-Bone Collision';

  return (
    '<div id="stage1WelcomeStartHereWrap">' +
    /* HERO THANK-YOU BANNER */
    '<div style="background:linear-gradient(135deg,#172554 0%,#1E3A8A 65%,#1D4ED8 100%);color:#FFFFFF;border-radius:16px;padding:24px 28px;margin-bottom:18px;box-shadow:0 12px 30px rgba(23,37,84,0.18);border:2px solid #60A5FA;text-align:center;">' +
    '  <div style="display:inline-block;background:rgba(255,255,255,0.14);border:1px solid #93C5FD;color:#DBEAFE;font-size:12px;font-weight:800;padding:4px 14px;border-radius:999px;text-transform:uppercase;letter-spacing:.06em;margin-bottom:8px;">✅ Live Voice Demo Completed · Claim Ref: ' + esc(callSid) + '</div>' +
    '  <h1 style="color:#FFFFFF;font-size:28px;font-weight:900;margin:0 0 8px 0;letter-spacing:-.01em;">Thank You for Completing the Live AI Agent Angel™ Demo, ' + esc(callerName) + '!</h1>' +
    '  <p style="font-size:15px;color:#E2E8F0;max-width:860px;margin:0 auto 18px auto;line-height:1.55;">Your live call (<b>' + esc(perilLabel) + '</b>) has already been processed into a complete adjusters\' packet. Follow the interactive workflow map below to see how <b>AIAgentAngel.com (&ldquo;AIAA.com&rdquo;)</b> &amp; <b>AxiRate™</b> support your <b>Customers, Frontline Reps, Team Leaders, Team Managers, and Workforce Management</b>.</p>' +

    /* BIG BOLD "START HERE" BUTTON WITH ANIMATED DOWNWARD ARROW */
    '  <div style="display:flex;flex-direction:column;align-items:center;gap:6px;">' +
    '    <button type="button" onclick="navigatePortal(6,\'sec-6-1\')" style="cursor:pointer;background:#22C55E;color:#0F172A;border:3px solid #FFFFFF;border-radius:999px;padding:12px 32px;font-family:var(--display);font-size:20px;font-weight:900;letter-spacing:.04em;box-shadow:0 8px 24px rgba(34,197,94,0.45);display:inline-flex;align-items:center;gap:10px;">' +
    '      <span>START HERE · CLICK TO BEGIN GUIDED TOUR</span>' +
    '    </button>' +
    '    <div class="big-bold-start-arrow" aria-hidden="true">' +
    '      <svg width="46" height="46" viewBox="0 0 48 48" fill="none"><path d="M24 6v30M12 24l12 14 12-14" stroke="#60A5FA" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/></svg>' +
    '    </div>' +
    '  </div>' +
    '</div>' +

    /* PREZI-STYLE 5-NODE WORKFLOW MAP (MENU PAGE) */
    '<section class="panel" style="border:2px solid #3B82F6;background:#FFFFFF;">' +
    '  <div style="text-align:center;margin-bottom:16px;">' +
    '    <div style="font-size:11.5px;font-weight:900;color:#1D4ED8;text-transform:uppercase;letter-spacing:.08em;">INTERACTIVE EXECUTIVE PRESENTATION MAP (PREZI-STYLE ZOOM WORKFLOW)</div>' +
    '    <h2 style="margin:4px 0 0 0;border:none;padding:0;font-size:22px;color:#172554;">Follow the 5 Connected Stages Below — Or Click Any Node to Dive Deep</h2>' +
    '  </div>' +

    '  <div class="prezi-map-grid">' +
    /* Node 1: Start Here & Callout Modes */
    '    <div class="prezi-node-card active-node" onclick="navigatePortal(6,\'sec-6-1\')">' +
    '      <div class="pnode-step-badge" style="background:#22C55E;color:#0F172A;">STAGE 1 -> 2 · START HERE</div>' +
    '      <div class="pnode-title">1. Anatomy of a Call Summary Report (Contrasting Loss)</div>' +
    '      <div class="pnode-desc">First, click through the <b>5 Major Parts</b> of our Call Summary Report on a contrasting peril (<b>Parked Flash Flood</b>) with interactive <b>Spotlight Zoom &amp; Side Pointer Arrows</b> so you see how every section works.</div>' +
    '      <div class="pnode-cta">🎯 Launch 5-Part Spotlight Tour ➔</div>' +
    '    </div>' +

    /* Node 2: Your Live Demo Call */
    '    <div class="prezi-node-card" onclick="navigatePortal(1,\'sec-1-1\')">' +
    '      <div class="pnode-step-badge" style="background:#1D4ED8;color:#FFFFFF;">STAGE 3 · YOUR LIVE CALL</div>' +
    '      <div class="pnode-title">2. Your Live Demo Call (Production Carrier View)</div>' +
    '      <div class="pnode-desc">Inspect <b>your actual demo call</b> exactly as it lands in Guidewire/Duck Creek: <b>4 Standardized A/B/C/D Notes</b>, <b>2PM/3PM Kinematic CR-3 AX Sketch</b>, <b>ACORD 125/127</b>, and <b>SIU Photo Vault</b>.</div>' +
    '      <div class="pnode-cta">📞 Open Your Live Demo Call ➔</div>' +
    '    </div>' +

    /* Node 3: 30-Sec Executive Board & 108-Factor Human QA */
    '    <div class="prezi-node-card" onclick="navigatePortal(2,\'sec-2-1\')">' +
    '      <div class="pnode-step-badge" style="background:#172554;color:#FFFFFF;">OPERATIONS · AXIRATE™</div>' +
    '      <div class="pnode-title">3. 30-Sec Executive Board &amp; 108-Factor Human QA</div>' +
    '      <div class="pnode-desc">See how Team Leaders &amp; Managers audit <b>100% of employee calls</b>, track the <b>24h Document Chaser Queue</b>, and run multi-call cross-examinations in seconds.</div>' +
    '      <div class="pnode-cta">📊 Open Executive &amp; QA Boards ➔</div>' +
    '    </div>' +

    /* Node 4: Interactive Discovery & 5-Role Closing Summary */
    '    <div class="prezi-node-card" onclick="navigatePortal(6,\'sec-6-2\')">' +
    '      <div class="pnode-step-badge" style="background:#1D4ED8;color:#FFFFFF;">STAGE 4 · VALUE &amp; ROI</div>' +
    '      <div class="pnode-title">4. Interactive Questions &amp; 5-Role Closing Summary</div>' +
    '      <div class="pnode-desc">Answer 3 quick discovery prompts and review how AIAA.com supports <b>Customers, Reps, Team Leaders, Team Managers &amp; WFM</b> (Extra FNOL Rep, CAT Rep, Surge &amp; Batch Audits).</div>' +
    '      <div class="pnode-cta">💼 Open Discovery &amp; Closing Pitch ➔</div>' +
    '    </div>' +

    /* Node 5: 4 Benchmark Data Sets Library */
    '    <div class="prezi-node-card" onclick="navigatePortal(6,\'sec-6-3\')">' +
    '      <div class="pnode-step-badge" style="background:#16A34A;color:#FFFFFF;">STAGE 5 · PROOF DATA SETS</div>' +
    '      <div class="pnode-title">5. Four Interactive Benchmark Data Sets</div>' +
    '      <div class="pnode-desc">Explore: (1) <b>AxiRate™ Explained</b>, (2) <b>20 Agent Calls English</b>, (3) <b>10 Agent Calls Spanish</b>, and (4) <b>20 Agent AxiRate™ Scores &amp; Training Modules</b>.</div>' +
    '      <div class="pnode-cta">📂 Explore All 4 Data Sets ➔</div>' +
    '    </div>' +
    '  </div>' +
    '</section>' +
    '</div>'
  );
}

// ============================================================================
// PASS 3: CROSS-SYSTEM WORKFLOWS & HANDOFF SEAMS
// ============================================================================

/**
 * 1. Cross-Service State Transitions
 * Tour lifecycle state transitions across the 5 Prezi Sales Tour stages,
 * verification gate, and Second Brain synchronization.
 */
const PREZI_TOUR_STATES = Object.freeze({
  IDLE: 'idle',
  STAGE_1_WELCOME: 'stage_1_welcome',
  STAGE_2_LOSS_ANATOMY: 'stage_2_loss_anatomy',
  STAGE_3_LIVE_DEMO: 'stage_3_live_demo',
  STAGE_4_DISCOVERY: 'stage_4_discovery',
  STAGE_5_DATASETS: 'stage_5_datasets',
  PROSPECT_GATE_PENDING: 'prospect_gate_pending',
  PROSPECT_VERIFIED: 'prospect_verified',
  SECOND_BRAIN_SYNCED: 'second_brain_synced',
  COMPLETED: 'completed',
  FAILED: 'failed'
});

const PREZI_STATE_TRANSITIONS = Object.freeze({
  [PREZI_TOUR_STATES.IDLE]: Object.freeze([PREZI_TOUR_STATES.STAGE_1_WELCOME, PREZI_TOUR_STATES.FAILED]),
  [PREZI_TOUR_STATES.STAGE_1_WELCOME]: Object.freeze([PREZI_TOUR_STATES.STAGE_2_LOSS_ANATOMY, PREZI_TOUR_STATES.STAGE_3_LIVE_DEMO, PREZI_TOUR_STATES.FAILED]),
  [PREZI_TOUR_STATES.STAGE_2_LOSS_ANATOMY]: Object.freeze([PREZI_TOUR_STATES.STAGE_3_LIVE_DEMO, PREZI_TOUR_STATES.STAGE_1_WELCOME, PREZI_TOUR_STATES.FAILED]),
  [PREZI_TOUR_STATES.STAGE_3_LIVE_DEMO]: Object.freeze([PREZI_TOUR_STATES.STAGE_4_DISCOVERY, PREZI_TOUR_STATES.STAGE_2_LOSS_ANATOMY, PREZI_TOUR_STATES.FAILED]),
  [PREZI_TOUR_STATES.STAGE_4_DISCOVERY]: Object.freeze([PREZI_TOUR_STATES.STAGE_5_DATASETS, PREZI_TOUR_STATES.PROSPECT_GATE_PENDING, PREZI_TOUR_STATES.FAILED]),
  [PREZI_TOUR_STATES.STAGE_5_DATASETS]: Object.freeze([PREZI_TOUR_STATES.PROSPECT_GATE_PENDING, PREZI_TOUR_STATES.COMPLETED, PREZI_TOUR_STATES.FAILED]),
  [PREZI_TOUR_STATES.PROSPECT_GATE_PENDING]: Object.freeze([PREZI_TOUR_STATES.PROSPECT_VERIFIED, PREZI_TOUR_STATES.FAILED]),
  [PREZI_TOUR_STATES.PROSPECT_VERIFIED]: Object.freeze([PREZI_TOUR_STATES.SECOND_BRAIN_SYNCED, PREZI_TOUR_STATES.COMPLETED, PREZI_TOUR_STATES.FAILED]),
  [PREZI_TOUR_STATES.SECOND_BRAIN_SYNCED]: Object.freeze([PREZI_TOUR_STATES.COMPLETED, PREZI_TOUR_STATES.FAILED]),
  [PREZI_TOUR_STATES.COMPLETED]: Object.freeze([]),
  [PREZI_TOUR_STATES.FAILED]: Object.freeze([])
});

function validateStageTransition(fromState, toState) {
  if (!fromState || !toState) {
    return { valid: false, reason: 'fromState and toState are required' };
  }
  const allowed = PREZI_STATE_TRANSITIONS[fromState];
  if (!allowed) {
    return { valid: false, reason: `Unknown source state: ${fromState}` };
  }
  if (!allowed.includes(toState)) {
    return { valid: false, reason: `Illegal transition from ${fromState} to ${toState}` };
  }
  return { valid: true, reason: null };
}

/**
 * 2. Webhook Payload Contracts
 * Webhook emission contract for sales tour progression, dataset interactions, and demo completions.
 */
const PREZI_WEBHOOK_EVENT_TYPES = Object.freeze([
  'tour.started',
  'tour.stage_advanced',
  'tour.completed',
  'dataset.viewed',
  'benchmark.inspected'
]);

function normalizeE164Phone(phone) {
  if (typeof phone !== 'string') return null;
  const digits = phone.replace(/\D/g, '');
  if (digits.length === 10) return '+1' + digits;
  if (digits.length === 11 && digits.startsWith('1')) return '+' + digits;
  if (phone.startsWith('+') && digits.length >= 10 && digits.length <= 15) return '+' + digits;
  return null;
}

function buildPreziTourWebhookPayload(input = {}) {
  const errors = [];
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return { valid: false, errors: ['payload must be an object'], payload: null };
  }

  if (!input.event_type || !PREZI_WEBHOOK_EVENT_TYPES.includes(input.event_type)) {
    errors.push(`Invalid event_type: ${input.event_type}`);
  }

  const sessionId = input.session_id || input.call_id;
  if (!sessionId || typeof sessionId !== 'string' || !/^[A-Za-z0-9_-]{6,64}$/.test(sessionId)) {
    errors.push(`Invalid session_id/call_id (expected 6-64 chars [A-Za-z0-9_-]): ${sessionId}`);
  }

  const timestamp = input.timestamp || new Date().toISOString();
  if (typeof timestamp !== 'string' || Number.isNaN(Date.parse(timestamp))) {
    errors.push(`Invalid ISO-8601 timestamp: ${timestamp}`);
  }

  let callerPhone = null;
  if (input.caller_phone || input.actor_phone) {
    callerPhone = normalizeE164Phone(input.caller_phone || input.actor_phone);
    if (!callerPhone) {
      errors.push(`Invalid phone format (must be valid E.164): ${input.caller_phone || input.actor_phone}`);
    }
  }

  const stageIndex = Number(input.stage_index);
  if (!Number.isInteger(stageIndex) || stageIndex < 1 || stageIndex > 5) {
    errors.push(`stage_index must be an integer between 1 and 5: ${input.stage_index}`);
  }

  if (errors.length > 0) {
    return { valid: false, errors, payload: null };
  }

  const rawKey = `${sessionId}|${input.event_type}|${stageIndex}|${timestamp}`;
  const idempotencyKey = crypto.createHash('sha256').update(rawKey).digest('hex');

  const payload = {
    event_type: input.event_type,
    session_id: sessionId,
    stage_index: stageIndex,
    timestamp,
    caller_phone: callerPhone,
    idempotency_key: idempotencyKey,
    // NTLB-GEMINI3-PILLAR-3-AGENT-01: arrays are not a valid metadata map.
    metadata: input.metadata && typeof input.metadata === 'object' && !Array.isArray(input.metadata) ? input.metadata : {}
  };

  return { valid: true, errors: [], payload };
}

/**
 * 3. Post-Call 12-Defect Groq/AxiRate Flywheel Triggers
 */
const GROQ_AXIRATE_12_DEFECTS = Object.freeze([
  'D01_MISSING_DISCLOSURE',
  'D02_NO_POLICY_NUMBER_CAPTURED',
  'D03_NO_CALLBACK_NUMBER',
  'D04_DEAD_AIR_TIMEOUT',
  'D05_COMPLIANCE_SCRIPT_SKIPPED',
  'D06_SENTIMENT_ESCALATION_UNHANDLED',
  'D07_DUPLICATE_INTAKE',
  'D08_TRANSCRIPT_TRUNCATED',
  'D09_VOICE_SYNTHESIS_FAILURE',
  'D10_HANDOFF_TIMEOUT',
  'D11_PII_LEAK_RISK',
  'D12_AUDIT_TRAIL_GAP'
]);

function buildAxiRateFlywheelTrigger(callRecord = {}, defectCodes = [], deps = {}) {
  // NTLB-GEMINI3-PILLAR-3-AGENT-01: the post-call trigger path must fail closed,
  // never throw, when an upstream caller passes null for the record or deps.
  if (!callRecord || typeof callRecord !== 'object' || Array.isArray(callRecord)) {
    return { ok: false, fired: false, reason: 'callRecord must be an object', payload: null };
  }
  if (!deps || typeof deps !== 'object') {
    deps = {};
  }
  const callId = callRecord.call_id || callRecord.id || callRecord.callId;
  if (!callId || typeof callId !== 'string') {
    return { ok: false, fired: false, reason: 'missing or invalid callId', payload: null };
  }

  if (!Array.isArray(defectCodes)) {
    return { ok: false, fired: false, reason: 'defectCodes must be an array', payload: null };
  }

  // Deduplicate and filter strictly against canonical 12 defect codes
  const validDefects = Array.from(new Set(defectCodes.filter(c => GROQ_AXIRATE_12_DEFECTS.includes(c))));

  // Memory/dispatch ledger to prevent double-firing per callId
  const dispatchedLedger = deps.dispatchedLedger || (deps.dispatchedLedger = new Set());
  if (dispatchedLedger.has(callId)) {
    return {
      ok: true,
      fired: false,
      duplicate: true,
      reason: 'flywheel trigger already dispatched for this callId',
      payload: null
    };
  }

  const payload = {
    call_id: callId,
    defect_codes: validDefects,
    defect_count: validDefects.length,
    canonical_threshold: 12,
    flywheel_target: 'groq_axirate',
    requires_coaching: validDefects.length > 0,
    triggered_at_iso: new Date().toISOString()
  };

  dispatchedLedger.add(callId);
  return {
    ok: true,
    fired: true,
    duplicate: false,
    reason: null,
    payload
  };
}

/**
 * 4. verify_prospect_gate Handoff Contract
 * Staged buyer/prospect qualification handoff from Prezi Tour Stage 4/5.
 */
const VALID_PROSPECT_ROLES = Object.freeze([
  'adjuster',
  'team_lead',
  'claims_manager',
  'director',
  'vp',
  'executive',
  'owner'
]);

function buildVerifyProspectGateHandoff(prospect = {}) {
  const errors = [];
  if (!prospect || typeof prospect !== 'object' || Array.isArray(prospect)) {
    return { ok: false, errors: ['prospect must be an object'], handoff: null };
  }

  if (!prospect.prospect_id || typeof prospect.prospect_id !== 'string') {
    errors.push('missing required prospect_id');
  }

  if (!prospect.company_name || typeof prospect.company_name !== 'string' || prospect.company_name.trim().length === 0) {
    errors.push('missing or empty company_name');
  }

  const role = String(prospect.role || '').toLowerCase().trim();
  if (!VALID_PROSPECT_ROLES.includes(role)) {
    errors.push(`invalid role: ${prospect.role} (must be one of: ${VALID_PROSPECT_ROLES.join(', ')})`);
  }

  const email = prospect.contact_email ? String(prospect.contact_email).trim() : null;
  const emailValid = email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);

  const phone = prospect.contact_phone ? normalizeE164Phone(prospect.contact_phone) : null;

  if (!emailValid && !phone) {
    errors.push('prospect must provide a valid contact_email or E.164 contact_phone');
  }

  // NTLB-GEMINI3-PILLAR-3-AGENT-01: only an absent stage defaults to 4; an explicit
  // 0/'' must be rejected, not silently coerced into a qualified Stage 4 handoff.
  const rawStage = prospect.source_tour_stage;
  const stage = rawStage === undefined || rawStage === null ? 4 : Number(rawStage);
  if (!Number.isInteger(stage) || stage < 1 || stage > 5) {
    errors.push('source_tour_stage must be between 1 and 5');
  }

  if (errors.length > 0) {
    return { ok: false, errors, handoff: null };
  }

  const handoff = {
    gate: 'verify_prospect_gate',
    prospect_id: prospect.prospect_id,
    company_name: prospect.company_name.trim(),
    role,
    contact_email: emailValid ? email : null,
    contact_phone: phone,
    source_tour_stage: stage,
    qualified: true,
    handed_off_at: new Date().toISOString()
  };

  return { ok: true, errors: [], handoff };
}

/**
 * 5. Second Brain Sync Contract
 * Synchronizes sales tour engagements, buyer discovery answers, and dataset audits to canonical knowledge graph.
 */
function buildSecondBrainSyncRecord(briefing = {}) {
  const errors = [];
  if (!briefing || typeof briefing !== 'object' || Array.isArray(briefing)) {
    return { ok: false, errors: ['briefing must be an object'], record: null };
  }

  const sourceId = briefing.source_id || briefing.session_id || briefing.call_id;
  if (!sourceId || typeof sourceId !== 'string') {
    errors.push('missing source_id/session_id/call_id');
  }

  const collection = briefing.collection || 'series_c_sales_tour';
  const timestamp = briefing.timestamp || new Date().toISOString();
  // NTLB-GEMINI3-PILLAR-3-AGENT-01: same ISO-8601 contract as the webhook payload,
  // so a garbage timestamp can never mint a permanent sync_id in the knowledge graph.
  if (typeof timestamp !== 'string' || Number.isNaN(Date.parse(timestamp))) {
    errors.push(`Invalid ISO-8601 timestamp: ${timestamp}`);
  }
  if (typeof collection !== 'string' || !/^[a-z0-9_]{1,64}$/.test(collection)) {
    errors.push(`Invalid collection (expected 1-64 chars [a-z0-9_]): ${collection}`);
  }

  if (errors.length > 0) {
    return { ok: false, errors, record: null };
  }

  const rawKey = `prezi_sales_tour_and_datasets_engine|${collection}|${sourceId}|${timestamp}`;
  const syncHash = crypto.createHash('sha256').update(rawKey).digest('hex');

  const record = {
    sync_id: syncHash,
    source_engine: 'prezi_sales_tour_and_datasets_engine',
    collection,
    source_id: sourceId,
    timestamp,
    data: briefing.data && typeof briefing.data === 'object' ? briefing.data : {}
  };

  return { ok: true, errors: [], record };
}

function mergeSyncBriefings(existing = [], incoming = []) {
  if (!Array.isArray(existing) || !Array.isArray(incoming)) {
    throw new TypeError('both existing and incoming must be arrays');
  }
  const map = new Map();
  for (const item of existing) {
    if (item && item.sync_id) {
      map.set(item.sync_id, item);
    }
  }
  for (const item of incoming) {
    if (item && item.sync_id && !map.has(item.sync_id)) {
      map.set(item.sync_id, item);
    }
  }
  return Array.from(map.values());
}

module.exports = {
  TWENTY_ENGLISH_AGENT_CALLS,
  TEN_SPANISH_AGENT_CALLS,
  TWENTY_AGENT_SCORES_AND_TRAINING,
  buildFourStandardizedClaimNotes,
  renderWelcomeStartHereMenuStage,
  renderContrastingLossAnatomyStage,
  renderInteractiveDiscoveryAndClosingStage,
  renderInteractiveDataSetsStage,

  // Pass 3 Seams
  PREZI_TOUR_STATES,
  PREZI_STATE_TRANSITIONS,
  PREZI_WEBHOOK_EVENT_TYPES,
  GROQ_AXIRATE_12_DEFECTS,
  VALID_PROSPECT_ROLES,
  validateStageTransition,
  buildPreziTourWebhookPayload,
  buildAxiRateFlywheelTrigger,
  buildVerifyProspectGateHandoff,
  buildSecondBrainSyncRecord,
  mergeSyncBriefings,
  normalizeE164Phone,

  // Pass 4 Seams: Adversarial Persona & Multi-Turn Stress Hardening
  sanitizeAdversarialCallerUtterance,
  classifySmbPriceObjection,
  SMB_PRICE_OBJECTION_PATTERNS
};
