/**
 * Multi-Vertical 900-Call Benchmark Engine (v1.0)
 * ===============================================
 * Generates, caches, and serves 3 dedicated 300-Call Benchmark Databases (900 additional calls total):
 *   1. 300 Texas PI Legal Intake Calls (PI-TX-001 .. PI-TX-300)
 *      - Strictly Texas-Only (Law T1.25g: Tex. Penal Code §38.12 / Rule 7.03)
 *      - 7-Stage MVA Red-Light Qualification Protocol (SOL, 51% Bar Rule, Commercial Multipliers,
 *        72h Treatment Gap, Adverse + UM/UIM + TX PIP Coverage Stack, Rule 4.02 Prior Counsel Screen,
 *        Instant SMS E-Sign Retainer + HIPAA Release)
 *   2. 300 TPA Auto & Commercial Fleet Claims Calls (TPA-AUTO-001 .. TPA-AUTO-300)
 *      - Covers all 20 Most Common Auto Claim Scenarios (SCEN-01 .. SCEN-20, 15 calls each)
 *      - Self-insured fleets, MGA programs, municipal pools, CAT surge, 4-Phase Flood Ratio + Hydrolock
 *        + "City Picked It Up", 3-Lane Hwy + HOV/Exit, Walmart 90° Straight vs 45° Diagonal Parking
 *   3. 300 Native Spanish (es-US) Auto Claims Calls (ES-AUTO-001 .. ES-AUTO-300)
 *      - Covers all 20 Most Common Auto Claim Scenarios (SCEN-01 .. SCEN-20, 15 calls each)
 *      - Authentic US/Texas Spanish dialogue + simultaneous Side-by-Side Spanish & English A/B/C/D notes
 */

'use strict';

const fs = require('fs');
const path = require('path');

function esc(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const TX_LOCATIONS = [
  { city: 'Dallas', state: 'TX', zip: '75219', corridor: 'I-35E Stemmons Fwy & Oak Lawn Ave', cross: 'Lemmon Ave', lat: 32.8029, lng: -96.8142, police: 'Dallas Police Department (TX CR-3)' },
  { city: 'Houston', state: 'TX', zip: '77027', corridor: 'I-610 West Loop & Westheimer Rd', cross: 'Post Oak Blvd', lat: 29.7407, lng: -95.4589, police: 'Houston Police Department (TX CR-3)' },
  { city: 'San Antonio', state: 'TX', zip: '78216', corridor: 'US-281 North & Loop 410', cross: 'San Pedro Ave', lat: 29.5186, lng: -98.4867, police: 'San Antonio Police Department (TX CR-3)' },
  { city: 'Austin', state: 'TX', zip: '78704', corridor: 'I-35 Frontage Rd & Ben White Blvd', cross: 'South Lamar Blvd', lat: 30.2211, lng: -97.7684, police: 'Austin Police Department (TX CR-3)' },
  { city: 'Fort Worth', state: 'TX', zip: '76107', corridor: 'I-30 Westbound & University Dr', cross: 'Camp Bowie Blvd', lat: 32.7336, lng: -97.3621, police: 'Fort Worth Police Department (TX CR-3)' },
  { city: 'El Paso', state: 'TX', zip: '79925', corridor: 'I-10 Eastbound & Hawkins Blvd', cross: 'Montana Ave', lat: 31.7719, lng: -106.3824, police: 'El Paso Police Department (TX CR-3)' },
  { city: 'McAllen', state: 'TX', zip: '78501', corridor: 'I-2 / US-83 Expressway & 10th St', cross: 'Nolana Ave', lat: 26.1951, lng: -98.2329, police: 'McAllen Police Department (TX CR-3)' },
  { city: 'Corpus Christi', state: 'TX', zip: '78411', corridor: 'SPID (SH-358) & Staples St', cross: 'Everhart Rd', lat: 27.7145, lng: -97.3792, police: 'Corpus Christi Police Department (TX CR-3)' },
  { city: 'Lubbock', state: 'TX', zip: '79414', corridor: 'Loop 289 & Slide Rd', cross: '82nd St', lat: 33.5312, lng: -101.9225, police: 'Lubbock Police Department (TX CR-3)' },
  { city: 'Waco', state: 'TX', zip: '76706', corridor: 'I-35 Northbound & Valley Mills Dr', cross: 'Waco Dr', lat: 31.5293, lng: -97.1322, police: 'Waco Police Department (TX CR-3)' },
  { city: 'Tyler', state: 'TX', zip: '75703', corridor: 'Loop 323 & South Broadway Ave', cross: 'Troup Hwy', lat: 32.3078, lng: -95.3011, police: 'Tyler Police Department (TX CR-3)' },
  { city: 'Wichita Falls', state: 'TX', zip: '76308', corridor: 'US-287 & Kemp Blvd', cross: 'Kell Blvd', lat: 33.8881, lng: -98.5204, police: 'Wichita Falls Police Department (TX CR-3)' }
];

const ADVERSE_VEHICLES_BY_CLASS = [
  { classId: 'truck', label: '2022 Ram 1500 Big Horn Crew Cab (Pickup Truck)' },
  { classId: 'small_suv', label: '2021 Toyota RAV4 XLE (Small SUV)' },
  { classId: 'sedan', label: '2023 Nissan Altima SR (4-Door Sedan)' },
  { classId: 'large_suv', label: '2022 Ford Expedition XLT (Large 3-Row SUV)' },
  { classId: 'sports_car', label: '2022 Dodge Challenger R/T (2-Door Coupe)' }
];

const EN_NAMES = [
  'Marcus Henderson', 'Sarah Jenkins', 'David Thornton', 'Rachel Green', 'Brandon Miller',
  'Hannah Abbott', 'Jason Vance', 'Megan Carter', 'Trevor Dawson', 'Lindsey Brooks',
  'Patrick Callahan', 'Rebecca Foster', 'Gregory Vaughn', 'Stephanie Palmer', 'Kenneth Ross',
  'Courtney Hayes', 'Brian Coleman', 'Vanessa Price', 'Derek Simmons', 'Allison Bennett',
  'Raymond Bishop', 'Natalie Myers', 'Craig Dixon', 'Amber Hunt', 'Phillip Morales',
  'Katherine Webb', 'Jared Tucker', 'Tiffany Crawford', 'Logan Boyd', 'Monica Reynolds'
];

const ES_NAMES = [
  'Carlos Mendoza', 'María González', 'Javier Rodríguez', 'Elena Morales', 'Roberto Silva',
  'Lucía Fernández', 'Diego Herrera', 'Carmen Ortiz', 'Fernando Castro', 'Patricia Vargas',
  'Alejandro Ramos', 'Gabriela Jiménez', 'Ricardo Navarro', 'Sofía Delgado', 'Mateo Guzmán',
  'Valeria Ríos', 'Héctor Domínguez', 'Adriana Castillo', 'Rubén Méndez', 'Daniela Vega',
  'Jorge Espinosa', 'Claudia Juárez', 'Miguel Ángel Luna', 'Verónica Salazar', 'Óscar Pacheco',
  'Natalia Campos', 'Eduardo Cervantes', 'Paola Guerrero', 'Arturo Acosta', 'Rosaura Molina'
];

const VEHICLES_BY_CLASS = [
  { classId: 'large_suv', label: '2023 Chevrolet Tahoe RST (Large SUV)', color: 'Summit White', vinPrefix: '1GNSKCKD8PR' },
  { classId: 'small_suv', label: '2022 Honda CR-V EX-L (Small SUV)', color: 'Sonic Gray', vinPrefix: '7FARW2H85NE' },
  { classId: 'truck', label: '2023 Ford F-150 Lariat 4x4 (Pickup Truck)', color: 'Agate Black', vinPrefix: '1FTFW1E84PF' },
  { classId: 'sedan', label: '2024 Toyota Camry SE (4-Door Sedan)', color: 'Celestial Silver', vinPrefix: '4T1G11AK4RU' },
  { classId: 'sports_car', label: '2023 Ford Mustang GT Coupe (2-Door Sports Car)', color: 'Rapid Red', vinPrefix: '1FA6P8CF0P5' }
];

const PI_SCENARIO_GROUPS = [
  {
    groupId: 'commercial_18_wheeler',
    groupTitle: '1. Commercial 18-Wheeler / DOT Tractor-Trailer Collision ($1M–$5M Policy)',
    count: 40,
    diagramId: 'SCEN-10',
    v1Dir: 'Eastbound in Lane 2 (Main Highway)',
    v2Dir: 'Eastbound 18-Wheeler Merging from Lane 1 into Lane 2',
    impactClock: '9 O\'Clock / 6 O\'Clock High-Energy Impact',
    adverseEntity: 'Lone Star Freight Lines LLC (USDOT #2849102 · $2,000,000 Commercial Auto)',
    injuryProfile: 'EMS Transport to Level-1 Trauma ER · Cervical C5-C6 Disc Herniation + Radiculopathy',
    treatmentStatus: 'ER Admitted Day of Crash · Ortho Spine Consult Scheduled (<24h Gap)',
    coverageStack: 'Adverse $2M Commercial + $100k UIM + $10k TX PIP (No Offset)',
    retainerStatus: 'SIGNED_IN_CALL_SMS (Retainer + HIPAA + Spoliation Preservation Notice)',
    qualificationTier: 'TIER-1 COMMERCIAL HIGH-VALUE (QUALIFIED)',
    axiScore: 99
  },
  {
    groupId: 'rideshare_uber_lyft_tier3',
    groupTitle: '2. Rideshare (Uber / Lyft Period 3 Active Passenger) Collision ($1M Policy)',
    count: 30,
    diagramId: 'SCEN-04',
    v1Dir: 'Northbound (Rideshare Vehicle Carrying Insured Passenger)',
    v2Dir: 'Southbound Turning Left Across Opposing Lane',
    impactClock: '1–2 O\'Clock Front-Right Impact',
    adverseEntity: 'Uber Technologies / James River / Progressive Commercial ($1,000,000 Period 3 Limit)',
    injuryProfile: 'Urgent Care + MRI Ordered · Lumbar L4-L5 Bulge + Concussion Symptoms',
    treatmentStatus: 'Evaluated at Urgent Care Within 6 Hours of Crash',
    coverageStack: 'Rideshare $1M Period 3 Policy + Adverse Auto + $5,000 TX PIP',
    retainerStatus: 'SIGNED_IN_CALL_SMS (Retainer + HIPAA + Rideshare Trip Receipt Uploaded)',
    qualificationTier: 'TIER-1 RIDESHARE COMMERCIAL (QUALIFIED)',
    axiScore: 98
  },
  {
    groupId: 'delivery_fleet_van',
    groupTitle: '3. Commercial Delivery Van / Utility Fleet Rear-End or Backing Collision',
    count: 30,
    diagramId: 'SCEN-01',
    v1Dir: 'Southbound (Stopped at Red Signal Stop Bar)',
    v2Dir: 'Southbound (Commercial Delivery Sprinter Van Following)',
    impactClock: '6 O\'Clock Rear Impact (Airbags Deployed)',
    adverseEntity: 'Metro Logistics DSP Fleet (Old Republic Commercial $1,000,000 Policy)',
    injuryProfile: 'ER Evaluation · Acute Whiplash, Shoulder Labral Tear & Knee Contusion',
    treatmentStatus: 'Hospital ER Discharge Summary Uploaded via SMS',
    coverageStack: 'Commercial $1M Fleet Policy + $50k UM/UIM + $2,500 TX PIP',
    retainerStatus: 'SIGNED_IN_CALL_SMS (Retainer + HIPAA Release Executed)',
    qualificationTier: 'TIER-1 COMMERCIAL FLEET (QUALIFIED)',
    axiScore: 97
  },
  {
    groupId: 'intersection_red_light_tbone',
    groupTitle: '4. Signalized Intersection Red-Light Runner T-Bone with EMS Transport',
    count: 45,
    diagramId: 'SCEN-03',
    v1Dir: 'Eastbound (Entering on Verified Steady Green Signal)',
    v2Dir: 'Northbound (Ran Red Signal — Cited on TX CR-3)',
    impactClock: '3 O\'Clock Passenger Side Broadside (Side Curtain Airbags Deployed)',
    adverseEntity: 'State Farm / Allstate Personal Auto ($100k/$300k BI Policy)',
    injuryProfile: 'Ambulance Transport · Clavicle Fracture & Cervical Strain',
    treatmentStatus: 'EMS Run Sheet + ER Records Logged (<2h Treatment Window)',
    coverageStack: 'Adverse $100k/$300k BI + Client $100k UIM + $5,000 TX PIP',
    retainerStatus: 'SIGNED_IN_CALL_SMS (Retainer + HIPAA + CR-3 Auth)',
    qualificationTier: 'TIER-1 CLEAR LIABILITY BI (QUALIFIED)',
    axiScore: 98
  },
  {
    groupId: 'highway_rear_end_disc_injury',
    groupTitle: '5. High-Speed Highway Rear-End / Multi-Car Chain Reaction (2 Impacts Felt)',
    count: 45,
    diagramId: 'SCEN-02',
    v1Dir: 'Westbound (Stopped in Highway Traffic Queue — Middle Car)',
    v2Dir: 'Westbound (Rear Car V3 Struck V1 at 65 MPH -> Pushed into Lead Car V2)',
    impactClock: '6 O\'Clock Primary Impact + 12 O\'Clock Secondary Impact (2 Impacts Felt)',
    adverseEntity: 'Progressive / GEICO Auto ($50k/$100k BI Policy)',
    injuryProfile: 'ER Visit + Pain Management Referral · radiating numbness in left arm',
    treatmentStatus: 'Treated Within 12 Hours · Physical Therapy Initiated',
    coverageStack: 'Adverse $50k/$100k + Client $50k UIM + $2,500 TX PIP',
    retainerStatus: 'SIGNED_IN_CALL_SMS (Retainer + HIPAA Release Executed)',
    qualificationTier: 'TIER-2 STANDARD MVA BI (QUALIFIED)',
    axiScore: 96
  },
  {
    groupId: 'dwi_distracted_punitive',
    groupTitle: '6. DWI / Intoxicated or Texting Driver Crash (Punitive / Exemplary Exposure)',
    count: 25,
    diagramId: 'SCEN-03',
    v1Dir: 'Northbound (Steady in Lane)',
    v2Dir: 'Westbound (DWI Arrest at Scene — Officer Bodycam & BAC Logged)',
    impactClock: '9 O\'Clock Driver Side Impact',
    adverseEntity: 'Travelers / Farmers Auto ($250k/$500k BI + Dram Shop Investigation)',
    injuryProfile: 'Level-1 Trauma Admission · Concussion (TBI) & Rib Fractures',
    treatmentStatus: 'Inpatient Hospitalization · Police DWI Case Number Captured',
    coverageStack: 'Adverse $250k/$500k + Client $100k UIM + $10k TX PIP (Stowers Demand Prep)',
    retainerStatus: 'SIGNED_IN_CALL_SMS (Priority Partner Notification)',
    qualificationTier: 'TIER-1 AGGRAVATED / PUNITIVE LIABILITY (QUALIFIED)',
    axiScore: 99
  },
  {
    groupId: 'um_uim_pip_hit_and_run',
    groupTitle: '7. Hit-and-Run / Uninsured Motorist (UM/UIM + Texas PIP Stack Recovery)',
    count: 30,
    diagramId: 'SCEN-08',
    v1Dir: 'Eastbound in Center Lane',
    v2Dir: 'Eastbound Fleeing Vehicle (Sideswiped V1 into Barrier & Fled)',
    impactClock: '9 O\'Clock Driver Side + 1–2 O\'Clock Barrier Contact',
    adverseEntity: 'Unidentified Hit-and-Run Vehicle (1st-Party UM/UIM + PIP Claim Triggered)',
    injuryProfile: 'Urgent Care Evaluation · Cervical/Thoracic Myofascial Strain',
    treatmentStatus: 'Police Hit-and-Run Report Filed Within 24h (Required for TX UMPD/UM)',
    coverageStack: 'Client 1st-Party $100k/$300k UM/UIM + $5,000 TX PIP (Zero Fault Surcharge)',
    retainerStatus: 'SIGNED_IN_CALL_SMS (UM/UIM + PIP Notice of Representation)',
    qualificationTier: 'TIER-2 UM/UIM + PIP COVERAGE STACK (QUALIFIED)',
    axiScore: 96
  },
  {
    groupId: 'comparative_fault_screen_51bar',
    groupTitle: '8. Disputed Intersection / Lane-Change Comparative Fault Screen (<50% TX Bar Rule)',
    count: 25,
    diagramId: 'SCEN-05',
    v1Dir: 'Eastbound (Departing 4-Way Stop — 75% Across Intersection)',
    v2Dir: 'Southbound (Entered Late & Struck V1 Rear Quarter)',
    impactClock: '10 O\'Clock Rear Quarter Panel (Proves V1 Pre-Emption)',
    adverseEntity: 'Liberty Mutual ($50k/$100k BI — Disputing Right-of-Way)',
    injuryProfile: 'Chiropractic & Orthopedic Evaluation · Lumbar Sprain/Strain',
    treatmentStatus: 'Scene Photos Prove Rear-Quarter Impact (<20% Comparative Fault)',
    coverageStack: 'Adverse $50k/$100k + Client $2,500 TX PIP',
    retainerStatus: 'SIGNED_IN_CALL_SMS (Subject to Managing Partner Liability Review)',
    qualificationTier: 'TIER-2 COMPARATIVE FAULT VERIFIED <25% (QUALIFIED)',
    axiScore: 95
  },
  {
    groupId: 'treatment_gap_medical_coord',
    groupTitle: '9. Untreated Injury >48h (72-Hour Treatment Gap Prevention & Medical Scheduling)',
    count: 15,
    diagramId: 'SCEN-01',
    v1Dir: 'Southbound (Rear-Ended at Highway Exit Ramp)',
    v2Dir: 'Southbound (Following Pickup Truck)',
    impactClock: '6 O\'Clock Rear Bumper & Trunk',
    adverseEntity: 'Nationwide Auto ($30k/$60k Minimum Limits)',
    injuryProfile: 'Severe Neck Stiffness & Headache Onset 36 Hours Post-Crash (No ER Yet)',
    treatmentStatus: 'URGENT: Angel Scheduled Same-Day Telehealth / Clinic Exam Before 72h Gap',
    coverageStack: 'Adverse $30k/$60k + Client $30k UIM + $2,500 TX PIP',
    retainerStatus: 'SIGNED_IN_CALL_SMS + Same-Day Clinic Appointment Booked',
    qualificationTier: 'TIER-2 TREATMENT GAP RESCUED <72H (QUALIFIED)',
    axiScore: 97
  },
  {
    groupId: 'ethical_declination_hard_stop',
    groupTitle: '10. Ethical & Statutory Declinations (Rule 4.02 Prior Counsel / >2Yr SOL / No Injury)',
    count: 15,
    diagramId: 'SCEN-11',
    v1Dir: 'Backing Out of Parking Stall',
    v2Dir: 'Traveling in Parking Aisle',
    impactClock: '5–6 O\'Clock Low-Speed Bumper Tap',
    adverseEntity: 'N/A — Ethical Screen Triggered',
    injuryProfile: 'Caller Already Represented by Another Attorney (TX Rule 4.02) OR >24m SOL',
    treatmentStatus: 'HARD STOP Executed Courteously — Zero Retainer Sent (100% Rule 4.02 Compliant)',
    coverageStack: 'N/A — Logged in Compliance Declination Audit Trail',
    retainerStatus: 'DECLINED_COMPLIANCE_HARD_STOP (TX Rule 4.02 / §16.003 SOL)',
    qualificationTier: 'ETHICAL HARD-STOP / DECLINED (100% COMPLIANT)',
    axiScore: 100
  }
];

const TOP_20_SCENARIO_META = [
  { num: 1, id: 'SCEN-01', cat: 'Rear-End', titleEn: 'Two-Vehicle Rear-End at Signal', titleEs: 'Choque por Alcance en Semáforo (2 Vehículos)', v1Dir: 'Eastbound (Stopped at Red Signal)', v2Dir: 'Eastbound (Following Behind)', clock: '6 O\'Clock (V1 Rear)', compColl: 'COLL' },
  { num: 2, id: 'SCEN-02', cat: 'Rear-End', titleEn: 'Multi-Vehicle (3+ Car) Accordion Pileup', titleEs: 'Carambola de 3 Vehículos en Cadena (1 vs 2 Impactos)', v1Dir: 'Eastbound (Middle Vehicle Stopped)', v2Dir: 'Eastbound (V3 Rear -> V1 -> V2 Lead)', clock: '6 O\'Clock then 12 O\'Clock', compColl: 'COLL' },
  { num: 3, id: 'SCEN-03', cat: 'Intersection', titleEn: 'Signalized Intersection Red-Light T-Bone', titleEs: 'Impacto Lateral T-Bone en Intersección (Luz Roja)', v1Dir: 'Eastbound (Steady Green Light)', v2Dir: 'Northbound (Ran Red Signal)', clock: '3 O\'Clock Passenger Side', compColl: 'COLL' },
  { num: 4, id: 'SCEN-04', cat: 'Intersection', titleEn: 'Intersection Left-Turn Across Opposing Traffic', titleEs: 'Vuelta a la Izquierda en Intersección (Flecha Verde vs Ceder)', v1Dir: 'Eastbound Turning Left (Northbound)', v2Dir: 'Westbound Straight Through', clock: '2–3 O\'Clock Front-Right', compColl: 'COLL' },
  { num: 5, id: 'SCEN-05', cat: 'Intersection', titleEn: '4-Way Stop Intersection Right-of-Way Dispute', titleEs: 'Intersección de 4 Altos (Disputa de Derecho de Paso)', v1Dir: 'Eastbound (Departed Stop Bar First)', v2Dir: 'Southbound (Entered Cross-Street)', clock: '9–10 O\'Clock Driver Side', compColl: 'COLL' },
  { num: 6, id: 'SCEN-06', cat: 'Intersection', titleEn: 'Right-Turn on Red Into Cross-Street Lane', titleEs: 'Vuelta a la Derecha en Rojo hacia Carril Transversal', v1Dir: 'Eastbound (Right Thru Lane)', v2Dir: 'Northbound Turning Eastbound on Red', clock: '3–4 O\'Clock Right Side', compColl: 'COLL' },
  { num: 7, id: 'SCEN-07', cat: 'Intersection', titleEn: 'Unprotected U-Turn / Median Turnaround', titleEs: 'Vuelta en U No Protegida en Retorno', v1Dir: 'Westbound (Straight Thru)', v2Dir: 'Eastbound Making U-Turn to Westbound', clock: '1–2 O\'Clock Front-Right', compColl: 'COLL' },
  { num: 8, id: 'SCEN-08', cat: 'Highway', titleEn: 'Standard 2-Lane Corridor Lane-Change Sideswipe', titleEs: 'Rozón Lateral por Cambio de Carril (2 Carriles)', v1Dir: 'Eastbound (Lane 2 Steady)', v2Dir: 'Eastbound (Lane 1 Merging into Lane 2)', clock: '9–10 O\'Clock Driver Doors', compColl: 'COLL' },
  { num: 9, id: 'SCEN-09', cat: 'Highway', titleEn: '3-Lane Highway + HOV Lane + Exit Ramp Sideswipe', titleEs: 'Autopista de 3 Carriles + Carril HOV + Salida Próxima', v1Dir: 'Eastbound (Lane 3 Right)', v2Dir: 'Eastbound (Diving from HOV Across 3 Lanes for Exit)', clock: '9–10 O\'Clock Driver Side', compColl: 'COLL' },
  { num: 10, id: 'SCEN-10', cat: 'Highway', titleEn: 'Highway On-Ramp Acceleration & Gore-Point Merge', titleEs: 'Incorporación en Rampa de Autopista (Zona Gore)', v1Dir: 'Eastbound (Main Highway Right Lane)', v2Dir: 'Eastbound (On-Ramp Merging Early Across Gore)', clock: '3–4 O\'Clock Right Quarter', compColl: 'COLL' },
  { num: 11, id: 'SCEN-11', cat: 'Parking', titleEn: 'Walmart / Retail Lot — Straight-In/Out (90° Slots)', titleEs: 'Estacionamiento Walmart — Cajón Recto de 90° en Reversa', v1Dir: 'Backing Southbound Out of 90° Stall (60% in Aisle)', v2Dir: 'Westbound in Two-Way Feeder Aisle', clock: '5–6 O\'Clock Rear Bumper', compColl: 'COLL' },
  { num: 12, id: 'SCEN-12', cat: 'Parking', titleEn: 'Walmart / Retail Lot — Diagonal (45° One-Way Slots)', titleEs: 'Estacionamiento Walmart — Cajón en Diagonal de 45° (Un Sentido)', v1Dir: 'Backing 45° Reverse into One-Way Aisle', v2Dir: 'Eastbound in One-Way Directional Aisle', clock: '7 O\'Clock Left Rear Corner', compColl: 'COLL' },
  { num: 13, id: 'SCEN-13', cat: 'Parking', titleEn: 'Parking Lot Pull-Through Stall / Main Ring-Road', titleEs: 'Cruce de Calle Principal de Estacionamiento / Cajón Continuo', v1Dir: 'Eastbound on Main Perimeter Ring-Road', v2Dir: 'Northbound Exiting Feeder Aisle Across Stop Bar', clock: '12 O\'Clock Front / 9 O\'Clock', compColl: 'COLL' },
  { num: 14, id: 'SCEN-14', cat: 'Parking', titleEn: 'Residential Driveway Backing into Public Street', titleEs: 'Salida en Reversa de Cochera Residencial a Calle Pública', v1Dir: 'Backing Southbound Down Private Driveway', v2Dir: 'Eastbound on Residential Street', clock: '6 O\'Clock Rear Bumper', compColl: 'COLL' },
  { num: 15, id: 'SCEN-15', cat: 'Single-Vehicle', titleEn: 'Proportional 4-Phase Flood — Parked (By Vehicle Type + Floor ECU)', titleEs: 'Inundación de 4 Fases — Vehículo Estacionado (Nivel Piso / ECU)', v1Dir: 'Stationary / Parked & Unoccupied', v2Dir: 'Rising Flash-Flood Waterline (Phases 1–4 by Vehicle Ratio)', clock: 'Undercarriage / Floorboard Sill', compColl: 'COMP' },
  { num: 16, id: 'SCEN-16', cat: 'Single-Vehicle', titleEn: 'Proportional 4-Phase Flood — Driving Hydrolock + "City Picked It Up"', titleEs: 'Inundación en Marcha — Motor Apagado (Hidrobloqueo) + Corralón Municipal', v1Dir: 'Eastbound Driving into Flooded Underpass (Engine Stalled)', v2Dir: 'High Water Entering Air Intake + Municipal Tow', clock: '12 O\'Clock Engine Air Intake + Phase 3/4', compColl: 'COMP' },
  { num: 17, id: 'SCEN-17', cat: 'Single-Vehicle', titleEn: 'Parked & Unoccupied Vehicle Hit-and-Run (0 Occupants)', titleEs: 'Vehículo Estacionado y Desocupado Golpeado con Fuga (0 Ocupantes)', v1Dir: 'Parked & Unoccupied in Legal Stall', v2Dir: 'Unknown Hit-and-Run Vehicle (UMPD / COLL)', clock: '9–10 O\'Clock Left Quarter', compColl: 'COLL' },
  { num: 18, id: 'SCEN-18', cat: 'Single-Vehicle', titleEn: 'Roadway Live Deer / Animal Strike (COMP vs Swerve COLL)', titleEs: 'Impacto Directo con Venado / Animal en Carretera (COMP)', v1Dir: 'Eastbound on Rural Highway / FM Road', v2Dir: 'Live Deer Crossing Roadway (Direct Contact)', clock: '12 O\'Clock Front Grille & Hood', compColl: 'COMP' },
  { num: 19, id: 'SCEN-19', cat: 'Single-Vehicle', titleEn: 'Single-Vehicle Hydroplane into Guardrail / Curb', titleEs: 'Derrape en Pavimento Mojado contra Barrera de Contención', v1Dir: 'Eastbound -> Loss of Traction into Right Guardrail', v2Dir: 'Fixed Metal Guardrail / Concrete Curb', clock: '1–2 O\'Clock Front-Right & Suspension', compColl: 'COLL' },
  { num: 20, id: 'SCEN-20', cat: 'Single-Vehicle', titleEn: 'Comprehensive Severe Hail Swath / Airborne Windshield Debris', titleEs: 'Tormenta de Granizo Severo / Roca en el Aire contra Parabrisas', v1Dir: 'Parked in Driveway / Traveling on Highway', v2Dir: 'NOAA-Verified 1.75" Hail Swath / Airborne Gravel', clock: 'Roof / Hood / ADAS Windshield', compColl: 'COMP' }
];

const TPA_PROGRAM_NAMES = [
  'Lone Star Municipal Risk Pool (TPA Program)',
  'Southwest Commercial Fleet MGA (TPA Desk)',
  'Texas Regional Auto Program (TPA Overflow)',
  'Gulf Coast Catastrophe & Auto TPA',
  'Heartland Self-Insured Delivery Fleet TPA'
];

const PLUMBING_SMB_SHOPS = [
  { shop: 'Red River Master Plumbing LLC (3 Techs · RMP #41892)', city: 'Wichita Falls', state: 'TX', zip: '76308', street: '1420 Kemp Blvd' },
  { shop: 'Piney Woods Plumbing & Drain Co. (4 Techs · RMP #39104)', city: 'Tyler', state: 'TX', zip: '75703', street: '412 Oak Valley Dr' },
  { shop: 'Brazos Valley Leak & Water Heater Pros (2 Techs · RMP #44210)', city: 'Waco', state: 'TX', zip: '76706', street: '2810 Valley Mills Dr' },
  { shop: 'State Line Root & Slab Plumbing (3 Techs · RMP #37815)', city: 'Texarkana', state: 'TX', zip: '75501', street: '905 Richmond Rd' },
  { shop: 'Faulkner County Master Plumbers (4 Techs · MP #8821)', city: 'Conway', state: 'AR', zip: '72032', street: '615 Oak St' },
  { shop: 'Hochatown & Broken Bow Plumbing Services (2 Techs · OK #10942)', city: 'Broken Bow', state: 'OK', zip: '74728', street: '308 N Park Dr' },
  { shop: 'Key City Plumbing & Hydro-Jet LLC (3 Techs · RMP #40519)', city: 'Abilene', state: 'TX', zip: '79605', street: '1840 Buffalo Gap Rd' },
  { shop: 'Concho Valley Water Heater & Slab Co. (2 Techs · RMP #42908)', city: 'San Angelo', state: 'TX', zip: '76904', street: '2215 Sherwood Way' },
  { shop: 'East Texas Pipe & Drain Specialists (4 Techs · RMP #38490)', city: 'Longview', state: 'TX', zip: '75601', street: '1104 Judson Rd' },
  { shop: 'Angelina County Master Plumbing (3 Techs · RMP #41120)', city: 'Lufkin', state: 'TX', zip: '75901', street: '710 S Timberland Dr' }
];

const PLUMBING_15_SCENARIO_META = [
  { num: 1, id: 'PLM-SCEN-01', cat: 'BURST_PIPE_ACTIVE_LEAK', urgency: 'EMERGENCY_PRIORITY_1', title: '10:25 AM Burst Pipe / Ceiling Caving In + Main Shut-Off Valve Triage', ticketRange: '$1,250–$2,800', highTicket: 'Emergency Copper/PEX Main Line Repair + Water Mitigation Referral', shutoff: 'Instructed homeowner to turn clockwise street-side meter / garage main ball valve immediately', lang: 'en' },
  { num: 2, id: 'PLM-SCEN-02', cat: 'WATER_HEATER_REPAIR_REPLACE', urgency: 'SAME_DAY_DISPATCH', title: '50-Gallon Gas Water Heater Leaking from Bottom Tank -> Tankless / Replacement Upgrade', ticketRange: '$2,400–$4,800', highTicket: 'High-Ticket 50-Gal Bradford White / Navien Tankless Replacement Opportunity', shutoff: 'Instructed caller to close cold-water inlet valve on top of water heater and turn gas dial to PILOT/OFF', lang: 'en' },
  { num: 3, id: 'PLM-SCEN-03', cat: 'SLAB_LEAK', urgency: 'EMERGENCY_PRIORITY_1', title: 'Under-Slab Foundation Leak + Warm Floor / Spinning Meter ("Slab vs. Crab" 2nd Listener Verified)', ticketRange: '$3,200–$6,500', highTicket: 'Electronic Acoustic Slab Leak Detection + Manifold Overhead Reroute', shutoff: '2nd Listener clarified "slab leak" (vs ASR "crab leak"); guided main shut-off & scheduled acoustic locator tech', lang: 'en' },
  { num: 4, id: 'PLM-SCEN-04', cat: 'SEWER_MAIN_BACKUP', urgency: 'EMERGENCY_PRIORITY_1', title: 'Main Sewer Line Backup into Showers + Gurgling Toilets -> Camera & Hydro-Jetting', ticketRange: '$850–$4,500', highTicket: 'Main Line Sewer Camera Inspection + 4,000 PSI Hydro-Jetting / Spot Trenchless Repair', shutoff: 'Advised caller to stop running all water/dishwashers/washing machines and locate exterior 4-inch cleanout cap', lang: 'en' },
  { num: 5, id: 'PLM-SCEN-05', cat: 'GAS_WATER_HEATER_HAZARD', urgency: 'EMERGENCY_PRIORITY_1', title: 'Gas Line / Rotten-Egg Odor Near Utility Closet -> Life-Safety Evacuation & Shutoff Protocol', ticketRange: '$950–$3,100', highTicket: 'Pressure Test + Gas Flex/Valve Replacement + City Code Permit Inspection', shutoff: 'SAFETY HARD-RULE: Directed caller to evacuate immediately without flipping light switches and call 911/Gas Utility before tech pressure-test arrival', lang: 'en' },
  { num: 6, id: 'PLM-SCEN-06', cat: 'DRAIN_TOILET_CLOG', urgency: 'SAME_DAY_DISPATCH', title: 'Master Bathroom Toilet Overflowing & Rocking Base -> Auger + Wax Ring & Flange Rebuild', ticketRange: '$380–$780', highTicket: 'Closet Flange Rebuild + ADA Comfort-Height Toilet Replacement Upgrade', shutoff: 'Instructed caller to turn chrome angle-stop valve behind toilet clockwise until water stops rising', lang: 'en' },
  { num: 7, id: 'PLM-SCEN-07', cat: 'FIXTURE_FAUCET_DISPOSAL', urgency: 'SAME_DAY_DISPATCH', title: 'Kitchen Double-Sink Backup + Jammed Humming Garbage Disposal Replacement', ticketRange: '$420–$850', highTicket: '3/4 HP Stainless Garbage Disposal Upgrade + P-Trap & Branch Drain Cable', shutoff: 'Instructed caller to turn off under-sink disposal switch and place bucket under leaking slip-joint nut', lang: 'en' },
  { num: 8, id: 'PLM-SCEN-08', cat: 'EXTERIOR_HOSE_BIB_PRV', urgency: 'SCHEDULED_ESTIMATE', title: 'Banging Pipes (Water Hammer) & >90 PSI High Pressure -> PRV + Thermal Expansion Tank', ticketRange: '$690–$1,290', highTicket: 'Brass Pressure Reducing Valve (PRV) + Thermal Expansion Tank Bundle', shutoff: 'Logged PSI symptom and requested photo of front flowerbed/garage main entry regulator via AngelText SMS', lang: 'en' },
  { num: 9, id: 'PLM-SCEN-09', cat: 'BURST_PIPE_ACTIVE_LEAK', urgency: 'SCHEDULED_ESTIMATE', title: 'Whole-Home 1970s Galvanized / Polybutylene Pinhole Leaks -> Whole-House PEX-A Repipe', ticketRange: '$6,800–$14,500', highTicket: 'Whole-Home Uponor PEX-A Repipe + New Quarter-Turn Shutoff Valves', shutoff: 'Confirmed multiple recurring pinhole leaks and scheduled Master Plumber on-site repipe scope & financing review', lang: 'en' },
  { num: 10, id: 'PLM-SCEN-10', cat: 'MAINTENANCE_FLUSH', urgency: 'SCHEDULED_ESTIMATE', title: 'Tankless Water Heater Error Code 11 / Lukewarm Water -> Descale Flush & Igniter Service', ticketRange: '$295–$680', highTicket: 'Annual Tankless Descaling Membership + Whole-House Scale/Sediment Filter Add-On', shutoff: 'Requested photo of Tankless digital error code & brand label via AngelText SMS so tech brings exact OEM igniter', lang: 'en' },
  { num: 11, id: 'PLM-SCEN-11', cat: 'EXTERIOR_HOSE_BIB_PRV', urgency: 'SAME_DAY_DISPATCH', title: 'Post-Freeze Split Exterior Hose Bib Spraying Inside Brick Wall', ticketRange: '$450–$890', highTicket: 'Frost-Free Woodford Sillcock Upgrade + Interior Access Panel Cut-In', shutoff: 'Guided homeowner to shut off interior isolation valve / main curb stop and texted photo link for brick wall exterior', lang: 'en' },
  { num: 12, id: 'PLM-SCEN-12', cat: 'SEWER_MAIN_BACKUP', urgency: 'EMERGENCY_PRIORITY_1', title: 'Commercial Restaurant Floor Drain & Grease Trap Backup + RPZ Backflow Certification', ticketRange: '$1,100–$2,900', highTicket: 'Commercial Hydro-Jetting + Quarterly Preventative Maintenance Contract ($3,600/yr)', shutoff: 'Prioritized commercial kitchen dispatch within 60-min window to prevent health-department closure', lang: 'en' },
  { num: 13, id: 'PLM-SCEN-13', cat: 'FIXTURE_FAUCET_DISPOSAL', urgency: 'SAME_DAY_DISPATCH', title: 'Shower Mixing Valve Won\'t Shut Off Hot Water + Drip Behind Tile Wall', ticketRange: '$490–$980', highTicket: 'Moen Posi-Temp / Delta Monitor Brass Rough-In Valve Replacement', shutoff: 'Requested photo of shower trim handle via SMS to pre-identify exact Moen 1222 vs Delta cartridge before truck rolls', lang: 'en' },
  { num: 14, id: 'PLM-SCEN-14', cat: 'SEWER_MAIN_BACKUP', urgency: 'EMERGENCY_PRIORITY_1', title: 'Sump Pump / Sewage Ejector Pit High-Water Alarm During Storm', ticketRange: '$950–$1,950', highTicket: 'Zoeller Cast-Iron Primary Pump + Marine Battery Backup System', shutoff: 'Advised homeowner not to touch submerged electrical cords and dispatched emergency pump truck', lang: 'en' },
  { num: 15, id: 'PLM-SCEN-15', cat: 'WATER_HEATER_REPAIR_REPLACE', urgency: 'EMERGENCY_PRIORITY_1', title: 'Bilingual Spanish (es-US) Emergency Plumbing: Fuga Activa en Calentador / Losa', ticketRange: '$1,450–$4,200', highTicket: 'Bilingual es-US Emergency Water Heater / Slab Leak Dispatch (Simultaneous ES + EN Notes)', shutoff: 'Guided Spanish-speaking homeowner step-by-step to close la llave de paso principal and sent bilingual SMS photo link', lang: 'es' }
];

let CACHED_PI_300 = null;
let CACHED_TPA_300 = null;
let CACHED_ES_300 = null;
let CACHED_PLUMB_300 = null;

/**
 * 1. Builds all 300 Texas PI Legal Intake Calls (PI-TX-001 .. PI-TX-300)
 */
function build300PiIntakeCalls() {
  if (CACHED_PI_300) return CACHED_PI_300;
  const calls = [];
  let seq = 1;

  for (const grp of PI_SCENARIO_GROUPS) {
    for (let i = 0; i < grp.count; i++) {
      const callId = `PI-TX-${String(seq).padStart(3, '0')}`;
      const loc = TX_LOCATIONS[(seq - 1) % TX_LOCATIONS.length];
      const caller = EN_NAMES[(seq - 1) % EN_NAMES.length];
      const veh = VEHICLES_BY_CLASS[(seq - 1) % VEHICLES_BY_CLASS.length];
      const advVeh = grp.groupId === 'commercial_18_wheeler'
        ? { classId: 'semi', label: '2022 Freightliner Cascadia 18-Wheeler Tractor-Trailer' }
        : grp.groupId === 'delivery_fleet_van'
        ? { classId: 'van', label: '2023 Mercedes Sprinter 2500 Commercial Fleet Van' }
        : ADVERSE_VEHICLES_BY_CLASS[seq % ADVERSE_VEHICLES_BY_CLASS.length];
      const dayNum = ((seq - 1) % 24) + 1;
      const dateStr = `2026-10-${String(dayNum).padStart(2, '0')}`;
      const phone = `+1214555${String(1000 + seq).slice(-4)}`;
      const isDeclined = grp.groupId === 'ethical_declination_hard_stop';

      const noteA = `TX Venue & SOL Verified: ${dateStr} at ${loc.corridor} & ${loc.cross}, ${loc.city}, TX ${loc.zip} (${loc.lat.toFixed(4)}° N, ${Math.abs(loc.lng).toFixed(4)}° W · Within 2-Yr TX SOL §16.003). Client: ${caller} (${veh.color} ${veh.label}).`;
      const noteB = `V1 Dir: ${grp.v1Dir} | V2 Dir: ${grp.v2Dir} (${advVeh.label}) | Impact Clock: ${grp.impactClock} (${grp.diagramId}). Target Policy: ${grp.adverseEntity}. TX 51% Bar Rule (§33.001) Screen: Pass.`;
      const noteC = `Injuries: ${grp.injuryProfile}. Treatment Timeline: ${grp.treatmentStatus}. Other-Party Injuries: Asked & Documented.`;
      const noteD = `Coverage Stack: ${grp.coverageStack}. Prior Attorney Screen (Rule 4.02): ${isDeclined ? 'REPRESENTED -> HARD STOP' : 'Unrepresented (Cleared)'}. Retainer & HIPAA: ${grp.retainerStatus}.`;

      calls.push({
        callId,
        seq,
        vertical: 'PI_LEGAL_INTAKE_TX',
        jurisdiction: 'TX_ONLY_RULE_703_COMPLIANT',
        scenarioGroup: grp.groupId,
        scenarioTitle: grp.groupTitle,
        diagramId: grp.diagramId,
        scenarioId: grp.diagramId,
        callerName: caller,
        callerPhone: phone,
        dateOfLoss: dateStr,
        timeOfLoss: `${((seq % 9) + 1)}:15 PM CST`,
        city: loc.city,
        state: 'TX',
        zip: loc.zip,
        locationOfLoss: `${loc.corridor} & ${loc.cross}, ${loc.city}, TX ${loc.zip}`,
        mapPinpoint: { lat: loc.lat, lng: loc.lng, label: `${loc.corridor} & ${loc.cross}, ${loc.city}, TX (${loc.lat.toFixed(4)}° N, ${Math.abs(loc.lng).toFixed(4)}° W)` },
        vehicleInfo: veh.label,
        vehicleClass: veh.classId,
        vehicleColor: veh.color,
        adverseVehicle: advVeh.label,
        adverseVehicleClass: advVeh.classId,
        v1Direction: grp.v1Dir,
        v2Direction: grp.v2Dir,
        impactClock: grp.impactClock,
        adverseCarrierOrFleet: grp.adverseEntity,
        injuryProfile: grp.injuryProfile,
        treatmentStatus: grp.treatmentStatus,
        coverageStack: grp.coverageStack,
        retainerStatus: grp.retainerStatus,
        qualificationTier: grp.qualificationTier,
        axiScore: grp.axiScore - (i % 3),
        policeJurisdiction: loc.police,
        policeReportNumber: `TX-CR3-2026-${80000 + seq}`,
        plainEnglishAccount: `I was driving my ${veh.color} ${veh.label} (${grp.v1Dir}) at ${loc.corridor} & ${loc.cross} in ${loc.city}, TX when the other vehicle (${advVeh.label}, ${grp.v2Dir}) struck me at ${grp.impactClock}. ${grp.injuryProfile}.`,
        notesABCD: { A: noteA, B: noteB, C: noteC, D: noteD },
        regulatoryStamp: 'Record Type: Preliminary Administrative Intake & Demand Synthesis — Subject to Licensed Texas Attorney Review (Law T1.25g / T1.29c).'
      });
      seq++;
    }
  }

  CACHED_PI_300 = {
    version: '1.0',
    vertical: 'PI_LEGAL_INTAKE_TX',
    jurisdiction: 'TEXAS_ONLY (Tex. Penal Code §38.12 & Rule 7.03)',
    totalCalls: calls.length,
    calls
  };
  return CACHED_PI_300;
}

/**
 * 2. Builds all 300 TPA Auto & Commercial Fleet Claims Calls (TPA-AUTO-001 .. TPA-AUTO-300)
 *    15 calls across each of the 20 Most Common Auto Claim Scenarios (SCEN-01 .. SCEN-20) = 300 calls.
 */
function build300TpaAutoClaimsCalls() {
  if (CACHED_TPA_300) return CACHED_TPA_300;
  const calls = [];
  let seq = 1;

  for (const scen of TOP_20_SCENARIO_META) {
    for (let i = 0; i < 15; i++) {
      const callId = `TPA-AUTO-${String(seq).padStart(3, '0')}`;
      const loc = TX_LOCATIONS[(seq - 1) % TX_LOCATIONS.length];
      const caller = EN_NAMES[(seq - 1) % EN_NAMES.length];
      const veh = VEHICLES_BY_CLASS[(seq - 1) % VEHICLES_BY_CLASS.length];
      const advVeh = scen.id === 'SCEN-10'
        ? { classId: 'semi', label: '2022 Freightliner Cascadia 18-Wheeler Tractor-Trailer' }
        : ADVERSE_VEHICLES_BY_CLASS[seq % ADVERSE_VEHICLES_BY_CLASS.length];
      const tpaProgram = TPA_PROGRAM_NAMES[(seq - 1) % TPA_PROGRAM_NAMES.length];
      const dayNum = ((seq - 1) % 25) + 1;
      const dateStr = `2026-10-${String(dayNum).padStart(2, '0')}`;
      const polNum = `TPA-${loc.city.slice(0, 3).toUpperCase()}-${400000 + seq}`;
      const isFlood = scen.id === 'SCEN-15' || scen.id === 'SCEN-16';
      const floodPhase = ((i % 4) + 1);
      const floodNote = isFlood
        ? ` [Vehicle Ratio: ${veh.label} · Flood Phase ${floodPhase}${scen.id === 'SCEN-16' ? ' · Driving Engine Hydrolock -> Likely Total Loss* · City Picked It Up Municipal Tow Locator Armed' : (floodPhase === 2 ? ' · Floor ECU Checked' : '')}]`
        : '';

      const noteA = `TPA Program: ${tpaProgram} · Policy ${polNum}. Date/Loc: ${dateStr} at ${loc.corridor} & ${loc.cross}, ${loc.city}, TX ${loc.zip} (${loc.lat.toFixed(4)}° N, ${Math.abs(loc.lng).toFixed(4)}° W). Scenario: #${scen.num} ${scen.titleEn} (${scen.compColl}).`;
      const noteB = `V1 Direction: ${scen.v1Dir} | V2 Direction: ${scen.v2Dir} (${advVeh.label}) | Impact Clock: ${scen.clock}.${floodNote} Preliminary Factual Record (TX Ins. Code §4101).`;
      const noteC = `V1: ${veh.color} ${veh.label} (${scen.compColl === 'COMP' && floodPhase === 1 ? 'Drivable — Phase 1 Tires/Rims Only' : (scen.id === 'SCEN-16' || floodPhase >= 3 ? 'Non-Drivable · Likely Total Loss*' : 'Drivable / Repairable')}). Insured Injuries: None. Other-Party Injuries: Asked & Documented.`;
      const noteD = `Automated CR-3 / Flood Scene Diagram: ${scen.id} Plotted. Police Report: ${scen.compColl === 'COMP' ? 'N/A — Comprehensive Peril' : `TX-CR3-${70000 + seq} (${loc.police})`}. Verbal SMS Opt-In ("OK") & 24h SLA Chaser Logged.`;

      calls.push({
        callId,
        seq,
        vertical: 'TPA_AUTO_CLAIMS',
        tpaProgram,
        scenarioId: scen.id,
        diagramId: scen.id,
        scenarioNum: scen.num,
        scenarioCategory: scen.cat,
        scenarioTitle: scen.titleEn,
        compColl: scen.compColl,
        callerName: caller,
        callerPhone: `+1469555${String(2000 + seq).slice(-4)}`,
        policyNumber: polNum,
        dateOfLoss: dateStr,
        timeOfLoss: `${((seq % 10) + 1)}:30 PM CST`,
        city: loc.city,
        state: 'TX',
        zip: loc.zip,
        locationOfLoss: `${loc.corridor} & ${loc.cross}, ${loc.city}, TX ${loc.zip}`,
        mapPinpoint: { lat: loc.lat, lng: loc.lng, label: `${loc.corridor} & ${loc.cross}, ${loc.city}, TX (${loc.lat.toFixed(4)}° N, ${Math.abs(loc.lng).toFixed(4)}° W)` },
        vehicleInfo: veh.label,
        vehicleClass: veh.classId,
        vehicleColor: veh.color,
        adverseVehicle: advVeh.label,
        adverseVehicleClass: advVeh.classId,
        v1Direction: scen.v1Dir,
        v2Direction: scen.v2Dir,
        impactClock: scen.clock,
        axiScore: 94 + (seq % 6),
        policeJurisdiction: loc.police,
        policeReportNumber: scen.compColl === 'COMP' ? 'N/A (Comprehensive)' : `TX-CR3-${70000 + seq}`,
        plainEnglishAccount: `I am calling to report a ${scen.titleEn.toLowerCase()} in ${loc.city}, TX on ${dateStr}. My ${veh.color} ${veh.label} was ${scen.v1Dir.toLowerCase()} and impact was at ${scen.clock}.${floodNote}`,
        notesABCD: { A: noteA, B: noteB, C: noteC, D: noteD }
      });
      seq++;
    }
  }

  CACHED_TPA_300 = {
    version: '1.0',
    vertical: 'TPA_AUTO_CLAIMS',
    totalCalls: calls.length,
    calls
  };
  return CACHED_TPA_300;
}

/**
 * 3. Builds all 300 Native Spanish (es-US) Auto Claims Calls (ES-AUTO-001 .. ES-AUTO-300)
 *    15 calls across each of the 20 Most Common Auto Claim Scenarios (SCEN-01 .. SCEN-20) = 300 calls,
 *    with simultaneous Spanish & English 4-part A/B/C/D notes.
 */
function build300SpanishAutoClaimsCalls() {
  if (CACHED_ES_300) return CACHED_ES_300;
  const calls = [];
  let seq = 1;

  for (const scen of TOP_20_SCENARIO_META) {
    for (let i = 0; i < 15; i++) {
      const callId = `ES-AUTO-${String(seq).padStart(3, '0')}`;
      const loc = TX_LOCATIONS[(seq - 1) % TX_LOCATIONS.length];
      const caller = ES_NAMES[(seq - 1) % ES_NAMES.length];
      const veh = VEHICLES_BY_CLASS[(seq - 1) % VEHICLES_BY_CLASS.length];
      const advVeh = scen.id === 'SCEN-10'
        ? { classId: 'semi', label: '2022 Freightliner Cascadia 18-Wheeler Tractor-Trailer' }
        : ADVERSE_VEHICLES_BY_CLASS[seq % ADVERSE_VEHICLES_BY_CLASS.length];
      const dayNum = ((seq - 1) % 25) + 1;
      const dateStr = `2026-10-${String(dayNum).padStart(2, '0')}`;
      const polNum = `POL-ES-${600000 + seq}`;
      const isFlood = scen.id === 'SCEN-15' || scen.id === 'SCEN-16';
      const floodPhase = ((i % 4) + 1);

      const plainEs = isFlood
        ? `Hola, hablo para reportar una inundación (${scen.titleEs}) en ${loc.corridor}, ${loc.city}, TX. Mi vehículo es un ${veh.label} y el agua llegó a la Fase ${floodPhase}${scen.id === 'SCEN-16' ? ' mientras manejaba, se apagó el motor y la ciudad se lo llevó al corralón' : ''}.`
        : `Hola, quiero reportar un siniestro (${scen.titleEs}) hoy ${dateStr} en ${loc.corridor} y ${loc.cross}, ${loc.city}, TX. Yo iba en mi ${veh.label} (${scen.v1Dir}) y el punto de impacto fue a las ${scen.clock}. No hay heridos.`;

      const notesEs = {
        A: `A) DETALLES DEL SINIESTRO: Póliza ${polNum} · Asegurado: ${caller} · Fecha: ${dateStr} en ${loc.corridor} y ${loc.cross}, ${loc.city}, TX ${loc.zip} (${loc.lat.toFixed(4)}° N, ${Math.abs(loc.lng).toFixed(4)}° W). Escenario #${scen.num}: ${scen.titleEs} (${scen.compColl}).`,
        B: `B) RESPONSABILIDAD Y TRAYECTORIA: Dirección V1: ${scen.v1Dir} | Dirección V2: ${scen.v2Dir} (${advVeh.label}) | Reloj de Impacto: ${scen.clock}. Registro administrativo preliminar (TX Ins. Code §4101).`,
        C: `C) DAÑOS Y LESIONES: Vehículo V1: ${veh.label}. Lesiones en V1: Sin heridos reportados. Lesiones en V2 (Tercero): Preguntado y documentado en llamada.`,
        D: `D) EVIDENCIA Y CROQUIS AX: Diagrama CR-3 ${scen.id} generado automáticamente. Consentimiento verbal SMS ("OK") confirmado.`
      };

      const notesEn = {
        A: `A) LOSS DETAILS: Policy ${polNum} · Insured: ${caller} (Native es-US Call) · Date: ${dateStr} at ${loc.corridor} & ${loc.cross}, ${loc.city}, TX ${loc.zip} (${loc.lat.toFixed(4)}° N, ${Math.abs(loc.lng).toFixed(4)}° W). Scenario #${scen.num}: ${scen.titleEn} (${scen.compColl}).`,
        B: `B) LIABILITY & DIRECTIONS: V1 Dir: ${scen.v1Dir} | V2 Dir: ${scen.v2Dir} (${advVeh.label}) | Impact Clock: ${scen.clock}. Preliminary Factual Record (TX Ins. Code §4101).`,
        C: `C) DAMAGES / INJURIES: V1: ${veh.label}${isFlood ? ` (Flood Phase ${floodPhase})` : ''}. V1 Injuries: None reported. V2 Other-Party Injuries: Asked & Documented.`,
        D: `D) EVIDENCE / AX SKETCH: Automated CR-3 / Flood Diagram ${scen.id} plotted. Simultaneous Spanish + English adjuster packet generated.`
      };

      calls.push({
        callId,
        seq,
        vertical: 'SPANISH_AUTO_CLAIMS_ES_US',
        language: 'es',
        scenarioId: scen.id,
        diagramId: scen.id,
        scenarioNum: scen.num,
        scenarioCategory: scen.cat,
        scenarioTitleEs: scen.titleEs,
        scenarioTitleEn: scen.titleEn,
        compColl: scen.compColl,
        callerName: caller,
        callerPhone: `+1956555${String(3000 + seq).slice(-4)}`,
        policyNumber: polNum,
        dateOfLoss: dateStr,
        timeOfLoss: `${((seq % 11) + 1)}:45 PM CST`,
        city: loc.city,
        state: 'TX',
        zip: loc.zip,
        locationOfLoss: `${loc.corridor} & ${loc.cross}, ${loc.city}, TX ${loc.zip}`,
        mapPinpoint: { lat: loc.lat, lng: loc.lng, label: `${loc.corridor} & ${loc.cross}, ${loc.city}, TX (${loc.lat.toFixed(4)}° N, ${Math.abs(loc.lng).toFixed(4)}° W)` },
        vehicleInfo: veh.label,
        vehicleClass: veh.classId,
        vehicleColor: veh.color,
        adverseVehicle: advVeh.label,
        adverseVehicleClass: advVeh.classId,
        v1Direction: scen.v1Dir,
        v2Direction: scen.v2Dir,
        impactClock: scen.clock,
        axiScore: 95 + (seq % 5),
        policeJurisdiction: loc.police,
        policeReportNumber: scen.compColl === 'COMP' ? 'N/A (Comprensivo)' : `TX-CR3-${90000 + seq}`,
        plainSpanishAccount: plainEs,
        plainEnglishAccount: `[Translated from es-US]: Caller ${caller} reported ${scen.titleEn} at ${loc.corridor} & ${loc.cross}, ${loc.city}, TX in ${veh.label}. V1 Dir: ${scen.v1Dir} | V2 Dir: ${scen.v2Dir} | Impact: ${scen.clock}.`,
        notesEs,
        notesABCD: notesEn
      });
      seq++;
    }
  }

  CACHED_ES_300 = {
    version: '1.0',
    vertical: 'SPANISH_AUTO_CLAIMS_ES_US',
    language: 'es-US',
    totalCalls: calls.length,
    calls
  };
  return CACHED_ES_300;
}

/**
 * 4. Builds all 300 Plumbing Specialist Calls (PLUMB-001 .. PLUMB-300)
 *    20 calls across each of the 15 Most Common Plumbing Call Scenarios (PLM-SCEN-01 .. PLM-SCEN-15) = 300 calls.
 *    Evaluated on the 6-Category 60-Live + 30-Holistic = 90-Factor Plumbing AxiRate™ Rubric.
 */
function build300PlumbingCalls() {
  if (CACHED_PLUMB_300) return CACHED_PLUMB_300;
  const calls = [];
  let seq = 1;

  for (const scen of PLUMBING_15_SCENARIO_META) {
    for (let i = 0; i < 20; i++) {
      const callId = `PLUMB-${String(seq).padStart(3, '0')}`;
      const shopInfo = PLUMBING_SMB_SHOPS[(seq - 1) % PLUMBING_SMB_SHOPS.length];
      const isEs = scen.lang === 'es' || (i % 5 === 4);
      const caller = isEs ? ES_NAMES[(seq - 1) % ES_NAMES.length] : EN_NAMES[(seq - 1) % EN_NAMES.length];
      const dayNum = ((seq - 1) % 25) + 1;
      const dateStr = `2026-10-${String(dayNum).padStart(2, '0')}`;
      const houseNum = 100 + ((seq * 17) % 8800);
      const fullAddress = `${houseNum} ${shopInfo.street.replace(/^\d+\s+/, '')}, ${shopInfo.city}, ${shopInfo.state} ${shopInfo.zip}`;
      const windowStr = scen.urgency === 'EMERGENCY_PRIORITY_1'
        ? 'EMERGENCY PRIORITY · On-Call Tech Rolling Within 60 Mins (10:25 AM Missed-Call Saved)'
        : (scen.urgency === 'SAME_DAY_DISPATCH' ? 'Today 1:00 PM – 3:00 PM Window Confirmed' : 'Tomorrow 8:00 AM – 10:00 AM Estimate Window');

      const noteA = `A) CALLER, PROPERTY & SHOP: ${shopInfo.shop} · Homeowner: ${caller} · Service Address: ${fullAddress}. Call Source: 10:25 AM Missed-Call Rollover (*71 Conditional Forward — Saved from Voicemail).`;
      const noteB = `B) EMERGENCY TRIAGE & SHUT-OFF VALVE: Category: ${scen.cat} (${scen.urgency}). Containment Action: ${scen.shutoff}.`;
      const noteC = `C) HIGH-TICKET REVENUE & DISPATCH WINDOW: Est. Ticket: ${scen.ticketRange} (${scen.highTicket}). Dispatch Window: ${windowStr}. Synced to Owner SMS + ServiceTitan / Housecall Pro / Google Calendar.`;
      const noteD = `D) SMS PHOTO/VIDEO & 90-FACTOR AXIRATE™ QA: Verbal SMS Opt-In ("OK") captured · Homeowner texted leak/equipment photo via AngelText™ · 60 Live-Call Factors + 30 Holistic Dispatch Factors = 90/90 Audited (Score: ${96 + (seq % 4)}%).`;

      const plainEn = `Homeowner ${caller} at ${fullAddress} called regarding ${scen.title}. Angel delivered immediate shut-off containment (${scen.shutoff}), confirmed ${windowStr}, and dispatched an SMS photo-upload link.`;
      const plainEs = isEs
        ? `Hola, llamo porque tengo una emergencia de plomería (${scen.title}) en ${fullAddress}. Necesito un plomero hoy mismo; ya cerré la llave de paso principal y envié la foto por mensaje de texto.`
        : null;

      calls.push({
        callId,
        seq,
        vertical: 'PLUMBING_SPECIALIST_SMB',
        language: isEs ? 'es' : 'en',
        plumbingShop: shopInfo.shop,
        scenarioId: scen.id,
        scenarioNum: scen.num,
        plumbingCategory: scen.cat,
        urgency: scen.urgency,
        scenarioTitle: scen.title,
        estimatedTicketRange: scen.ticketRange,
        highTicketOpportunity: scen.highTicket,
        containmentInstruction: scen.shutoff,
        dispatchWindow: windowStr,
        callerName: caller,
        callerPhone: `+1940228${String(4000 + seq).slice(-4)}`,
        dateOfCall: dateStr,
        timeOfCall: '10:25 AM CST',
        city: shopInfo.city,
        state: shopInfo.state,
        zip: shopInfo.zip,
        serviceAddress: fullAddress,
        axiScore: 96 + (seq % 4),
        axiRateFactors: '60 Live-Call (6 Categories) + 30 Holistic Dispatch = 90 Total Factors',
        plainEnglishAccount: plainEn,
        plainSpanishAccount: plainEs,
        notesABCD: { A: noteA, B: noteB, C: noteC, D: noteD }
      });
      seq++;
    }
  }

  CACHED_PLUMB_300 = {
    version: '1.0',
    vertical: 'PLUMBING_SPECIALIST_SMB',
    targetMarketLaw: 'Law T1.25g/h Compliant — Lean Licensed Plumbing SMBs (<5 Employees) in Non-Major Metro Markets (<250k Pop)',
    scenariosCovered: 15,
    totalCalls: calls.length,
    calls
  };
  return CACHED_PLUMB_300;
}

/**
 * Look up any call by ID across all 4 new 300-call packs (PI-TX-001..300, TPA-AUTO-001..300, ES-AUTO-001..300, PLUMB-001..300)
 * and convert it into a full post_call_dashboard record so /c/PI-TX-001, /c/TPA-AUTO-001, /c/ES-AUTO-001, /c/PLUMB-001 render full reports!
 */
function findCallRecordAcross900Packs(rawCode) {
  const code = String(rawCode || '').trim().toUpperCase();
  let entry = null;
  if (code.startsWith('PI-TX-')) {
    entry = build300PiIntakeCalls().calls.find(c => c.callId === code);
  } else if (code.startsWith('TPA-AUTO-')) {
    entry = build300TpaAutoClaimsCalls().calls.find(c => c.callId === code);
  } else if (code.startsWith('ES-AUTO-')) {
    entry = build300SpanishAutoClaimsCalls().calls.find(c => c.callId === code);
  } else if (code.startsWith('PLUMB-')) {
    entry = build300PlumbingCalls().calls.find(c => c.callId === code);
  }
  if (!entry) return null;

  if (entry.vertical === 'PLUMBING_SPECIALIST_SMB') {
    return {
      callSid: entry.callId,
      claimRef: entry.callId,
      shortCode: entry.callId,
      token: 'synth-demo-token', // secret-scanner:ignore
      crmLeadCaptured: true,
      carrier: entry.plumbingShop + ' · AgentAngel.io Plumbing Dispatch',
      language: entry.language || 'en',
      startTime: `${entry.dateOfCall}T10:25:00Z`,
      durationSec: 94,
      axiscore: entry.axiScore || 98,
      transcript: `Caller: ${entry.plainSpanishAccount || entry.plainEnglishAccount}`,
      fnol: {
        recordType: 'Preliminary',
        lossType: 'water_flood',
        coverageCategoryBadge: entry.urgency === 'EMERGENCY_PRIORITY_1' ? 'EMERGENCY' : 'DISPATCH',
        lossSubtypeLabel: `Plumbing Dispatch: ${entry.scenarioTitle}`,
        callerName: entry.callerName,
        policyNumber: `${entry.estimatedTicketRange} · ${entry.plumbingCategory}`,
        dateOfLoss: `${entry.dateOfCall} at ${entry.timeOfCall}`,
        locationOfLoss: entry.serviceAddress,
        lossDescription: `${entry.plainEnglishAccount} | Shut-Off Triage: ${entry.containmentInstruction} | High-Ticket Opportunity: ${entry.highTicketOpportunity}`,
        plainEnglishTranscriptSummary: entry.plainEnglishAccount,
        vehicleInfo: `Property Equipment: ${entry.highTicketOpportunity}`,
        drivability: entry.dispatchWindow,
        drivable: true,
        injuryStatus: false,
        insuredInjuryStatus: `Main Shut-Off / Safety Triage Delivered: ${entry.containmentInstruction}`,
        otherPartyInjuryStatus: `90-Factor Plumbing AxiRate™ Audit: ${entry.axiScore}% (60 Live + 30 Holistic)`,
        policeReport: 'SMS Leak Photo Link Dispatched (AngelText™)',
        policeReportNumber: entry.scenarioId,
        lossFacts: {
          impactPoint: entry.plumbingCategory,
          weather: entry.estimatedTicketRange
        }
      }
    };
  }

  return {
    callSid: entry.callId,
    claimRef: entry.callId,
    shortCode: entry.callId,
    token: 'synth-demo-token', // secret-scanner:ignore
    crmLeadCaptured: true,
    diagramId: entry.diagramId || entry.scenarioId,
    scenarioId: entry.scenarioId || entry.diagramId,
    v1Direction: entry.v1Direction,
    v2Direction: entry.v2Direction,
    impactClock: entry.impactClock,
    vehicleClass: entry.vehicleClass,
    adverseVehicle: entry.adverseVehicle,
    adverseVehicleClass: entry.adverseVehicleClass,
    mapPinpoint: entry.mapPinpoint,
    carrier: entry.tpaProgram || (entry.vertical === 'PI_LEGAL_INTAKE_TX' ? 'Texas Plaintiff PI Legal Intake Desk (Rule 7.03 Compliant)' : 'Bilingual es-US Auto Claims Desk'),
    language: entry.language || 'en',
    startTime: `${entry.dateOfLoss}T14:30:00Z`,
    durationSec: 134,
    axiscore: entry.axiScore || 98,
    transcript: `Caller: ${entry.plainSpanishAccount || entry.plainEnglishAccount}`,
    fnol: {
      recordType: 'Preliminary',
      lossType: (entry.scenarioId === 'SCEN-15' || entry.scenarioId === 'SCEN-16') ? 'flood' : (entry.compColl === 'COMP' ? 'comprehensive' : 'collision'),
      coverageCategoryBadge: entry.compColl || 'COLL',
      lossSubtypeLabel: entry.scenarioTitle || entry.scenarioTitleEn || 'Auto Claim Intake',
      diagramId: entry.diagramId || entry.scenarioId,
      scenarioId: entry.scenarioId || entry.diagramId,
      v1Direction: entry.v1Direction,
      v2Direction: entry.v2Direction,
      impactClock: entry.impactClock,
      vehicleClass: entry.vehicleClass,
      mapPinpointConfirmed: true,
      callerName: entry.callerName,
      policyNumber: entry.policyNumber || entry.coverageStack || 'TX-PI-MATTER',
      dateOfLoss: `${entry.dateOfLoss} at ${entry.timeOfLoss}`,
      locationOfLoss: entry.locationOfLoss,
      locationDetails: {
        streetAddress: entry.locationOfLoss,
        verifiedByMaps: true,
        mapPinpointConfirmed: true,
        pinpoint: entry.mapPinpoint
      },
      lossDescription: entry.plainEnglishAccount,
      plainEnglishTranscriptSummary: entry.plainEnglishAccount,
      vehicleInfo: `${entry.vehicleColor} ${entry.vehicleInfo}`,
      otherParties: entry.adverseVehicle ? [{ name: entry.adverseVehicle, vehicle: entry.adverseVehicle }] : [],
      drivability: 'Documented in Standardized Summary Notes',
      drivable: true,
      injuryStatus: Boolean(entry.injuryProfile && !/None|Ethical/i.test(entry.injuryProfile)),
      insuredInjuryStatus: entry.injuryProfile || 'None reported on scene',
      otherPartyInjuryStatus: 'Asked & Documented in Call File',
      policeReport: `Filed (${entry.policeJurisdiction})`,
      policeReportNumber: entry.policeReportNumber,
      lossFacts: {
        impactPoint: entry.impactClock,
        weather: 'Verified via NOAA Radar'
      }
    }
  };
}

/**
 * Renders the Interactive 900-Call Multi-Vertical Explorer HTML for Stage 5 (Tabs 5, 6, and 7):
 *   - 300 Texas PI Legal Intake Calls (PI-TX-001..300)
 *   - 300 TPA Auto & Fleet Claims Calls (TPA-AUTO-001..300)
 *   - 300 Spanish (es-US) Auto Claims Calls (ES-AUTO-001..300)
 */
function render900MultiVerticalExplorerSection() {
  const piCalls = build300PiIntakeCalls().calls;
  const tpaCalls = build300TpaAutoClaimsCalls().calls;
  const esCalls = build300SpanishAutoClaimsCalls().calls;
  const plumbCalls = build300PlumbingCalls().calls;

  // Select 20 representative calls per pack (spanning all groups/scenarios) for instant table expansion + full 300-call dropdown selector
  const piSample = [];
  for (let i = 0; i < 300; i += 15) if (piCalls[i]) piSample.push(piCalls[i]);
  const tpaSample = [];
  for (let i = 0; i < 300; i += 15) if (tpaCalls[i]) tpaSample.push(tpaCalls[i]);
  const esSample = [];
  for (let i = 0; i < 300; i += 15) if (esCalls[i]) esSample.push(esCalls[i]);
  const plumbSample = [];
  for (let i = 0; i < 300; i += 15) if (plumbCalls[i]) plumbSample.push(plumbCalls[i]);

  return (
    '<div id="multiVertical900CallsExplorerBox" style="margin-top:18px;">' +
    '<div style="background:linear-gradient(135deg,#0F172A 0%,#172554 60%,#1D4ED8 100%);color:#FFFFFF;border-radius:14px;padding:18px 22px;margin-bottom:14px;border:2px solid #60A5FA;">' +
    '  <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;">' +
    '    <div>' +
    '      <div style="font-size:11px;font-weight:900;color:#86EFAC;text-transform:uppercase;letter-spacing:.06em;">🚀 EXPANDED 300-CALL BENCHMARK CORPORA (1,200 ADDITIONAL CALLS Across 4 Packs + 300 Carrier Calls = 1,500 TOTAL)</div>' +
    '      <h3 style="color:#FFFFFF;font-size:21px;font-weight:900;margin:4px 0;">Full 300-Call Packs Ready for: (A) Texas PI Intake · (B) TPA Auto · (C) Spanish Auto · (D) Plumbing Specialist</h3>' +
    '      <div style="font-size:13px;color:#DBEAFE;">Select any of the four 300-call packs below, filter by scenario group, expand the 4 Standardized <b>A / B / C / D Notes</b>, or select any call `#001`–`#300` from the dropdown to open its full interactive Summary Report &amp; Scene Diagram.</div>' +
    '    </div>' +
    '  </div>' +
    '  <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:12px;">' +
    '    <button type="button" id="mv300Btn_PI" onclick="switchMv300Pack(\'PI\')" style="cursor:pointer;background:#22C55E;color:#0F172A;border:2px solid #FFFFFF;font-weight:900;font-size:12.5px;padding:8px 16px;border-radius:8px;">⚖️ Pack A: 300 Texas PI Legal Intake (PI-TX-001..300)</button>' +
    '    <button type="button" id="mv300Btn_TPA" onclick="switchMv300Pack(\'TPA\')" style="cursor:pointer;background:#1E293B;color:#FFFFFF;border:1.5px solid #93C5FD;font-weight:800;font-size:12.5px;padding:8px 16px;border-radius:8px;">🏢 Pack B: 300 TPA Auto &amp; Fleet Claims (TPA-AUTO-001..300)</button>' +
    '    <button type="button" id="mv300Btn_ES" onclick="switchMv300Pack(\'ES\')" style="cursor:pointer;background:#1E293B;color:#FFFFFF;border:1.5px solid #93C5FD;font-weight:800;font-size:12.5px;padding:8px 16px;border-radius:8px;">🌐 Pack C: 300 Spanish Auto Claims es-US (ES-AUTO-001..300)</button>' +
    '    <button type="button" id="mv300Btn_PLUMB" onclick="switchMv300Pack(\'PLUMB\')" style="cursor:pointer;background:#1E293B;color:#FFFFFF;border:1.5px solid #93C5FD;font-weight:800;font-size:12.5px;padding:8px 16px;border-radius:8px;">🔧 Pack D: 300 Plumbing Specialist Calls (PLUMB-001..300)</button>' +
    '  </div>' +
    '</div>' +

    /* ── PACK A: 300 TEXAS PI LEGAL INTAKE CALLS (PI-TX-001..300) ── */
    '<div id="mv300Pane_PI" style="display:block;">' +
    '  <section class="panel" style="border:2px solid #16A34A;">' +
    '    <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:10px;">' +
    '      <h2 style="margin:0;border:none;padding:0;">⚖️ 300 Texas PI Legal Intake Calls (`PI-TX-001` to `PI-TX-300` · Strictly Texas-Only per Law T1.25g)</h2>' +
    '      <span class="status-badge-green">300 / 300 Calls Indexed · 10 MVA Red-Light Scenario Groups</span>' +
    '    </div>' +
    '    <div style="background:#F0FDF4;border:1px solid #86EFAC;border-radius:8px;padding:10px 12px;margin-bottom:12px;font-size:12.5px;color:#14532D;">' +
    '      <b>7-Stage MVA Red-Light Protocol Coverage Across All 300 PI Calls:</b> (1) Commercial 18-Wheeler ($1M–$5M, 40 calls), (2) Rideshare Uber/Lyft Period 3 ($1M, 30 calls), (3) Commercial Delivery Van Fleet (30 calls), (4) Signalized Intersection Red-Light T-Bone w/ EMS (45 calls), (5) Highway Rear-End / 3-Car Chain Reaction (45 calls), (6) DWI / Dram Shop Punitive (25 calls), (7) Hit-and-Run UM/UIM + TX PIP Stack (30 calls), (8) Disputed Comparative Fault &lt;50% Screen (25 calls), (9) &gt;48h Treatment-Gap Medical Rescue (15 calls), and (10) Ethical Rule 4.02 Prior-Counsel / Expired SOL Hard-Stop Declinations (15 calls).' +
    '    </div>' +
    '    <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;background:#F8FAFC;border:1px solid #CBD5E1;padding:10px;border-radius:8px;margin-bottom:12px;">' +
    '      <label style="font-size:12px;font-weight:800;color:#172554;">🔎 Jump to Any of the 300 Texas PI Intake Calls (PI-TX-001 to PI-TX-300):</label>' +
    '      <select id="pi300CallSelector" style="flex:1;min-width:260px;padding:6px 10px;border:1px solid #93C5FD;border-radius:6px;font-size:12px;font-weight:700;">' +
    piCalls.map(c => `<option value="${esc(c.callId)}">${esc(c.callId)} · ${esc(c.callerName)} (${esc(c.city)}, TX) — ${esc(c.scenarioTitle)}</option>`).join('') +
    '      </select>' +
    '      <button type="button" class="btn" style="background:#16A34A;font-size:12px;padding:6px 14px;" onclick="window.location.href=\'/c/\'+document.getElementById(\'pi300CallSelector\').value">📄 Open Full PI Intake Report &amp; Scene Diagram ➔</button>' +
    '      <a class="btn-outline" href="/api/pi-intake-300-db" target="_blank" style="font-size:11.5px;padding:6px 12px;">📥 View Raw 300-Call JSON</a>' +
    '    </div>' +
    '    <div style="overflow-x:auto;">' +
    '      <table>' +
    '        <thead><tr style="background:#172554;color:#FFFFFF;font-size:11.5px;"><th style="color:#FFFFFF;">Call ID &amp; TX Venue</th><th style="color:#FFFFFF;">Scenario &amp; V1/V2 Directions</th><th style="color:#FFFFFF;">Injuries &amp; 72h Treatment Status</th><th style="color:#FFFFFF;">Coverage Stack &amp; E-Sign Retainer</th><th style="color:#FFFFFF;">Action</th></tr></thead>' +
    '        <tbody>' +
    piSample.map(c => (
      '<tr>' +
      '  <td class="v"><b>' + esc(c.callId) + '</b><br><span style="font-size:11px;color:#475569;">' + esc(c.callerName) + ' · ' + esc(c.city) + ', TX</span></td>' +
      '  <td class="v"><b>' + esc(c.scenarioTitle) + '</b><br><span style="font-size:11px;color:#1D4ED8;">V1: ' + esc(c.v1Direction) + ' | V2: ' + esc(c.v2Direction) + ' (' + esc(c.impactClock) + ')</span></td>' +
      '  <td class="v" style="font-size:11.5px;"><b>' + esc(c.injuryProfile) + '</b><br><span style="color:#166534;">' + esc(c.treatmentStatus) + '</span></td>' +
      '  <td class="v" style="font-size:11.5px;"><b>' + esc(c.coverageStack) + '</b><br><span class="status-badge-green" style="font-size:10px;">' + esc(c.retainerStatus) + '</span></td>' +
      '  <td class="v"><a class="btn" href="/c/' + esc(c.callId) + '" style="font-size:11px;padding:5px 10px;background:#1D4ED8;text-decoration:none;">Open Report</a></td>' +
      '</tr>'
    )).join('') +
    '        </tbody>' +
    '      </table>' +
    '    </div>' +
    '  </section>' +
    '</div>' +

    /* ── PACK B: 300 TPA AUTO & COMMERCIAL FLEET CLAIMS CALLS (TPA-AUTO-001..300) ── */
    '<div id="mv300Pane_TPA" style="display:none;">' +
    '  <section class="panel" style="border:2px solid #2563EB;">' +
    '    <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:10px;">' +
    '      <h2 style="margin:0;border:none;padding:0;">🏢 300 TPA Auto &amp; Commercial Fleet Claims Calls (`TPA-AUTO-001` to `TPA-AUTO-300`)</h2>' +
    '      <span class="status-badge-green">300 / 300 Calls Indexed · All 20 Common Scenarios (15 Calls Each)</span>' +
    '    </div>' +
    '    <div style="background:#EFF6FF;border:1px solid #93C5FD;border-radius:8px;padding:10px 12px;margin-bottom:12px;font-size:12.5px;color:#1E3A8A;">' +
    '      <b>Complete 20-Scenario TPA Coverage (15 Calls × 20 Scenarios = 300 Calls):</b> Includes Municipal Risk Pools, Self-Insured Delivery Fleets, Regional MGA Programs, and CAT Surge across <b>Rear-End &amp; 3-Car Pileups (#1–#2)</b>, <b>Intersection T-Bone &amp; Left-Turn (#3–#7)</b>, <b>3-Lane Highway + HOV Lane + Exit Ramp Sideswipes (#8–#10)</b>, <b>Walmart 90° Straight vs. 45° Diagonal Parking Backing (#11–#14)</b>, and <b>Proportional 4-Phase Flood by Vehicle Type + Driving Hydrolock + &ldquo;City Picked It Up&rdquo; (#15–#20)</b>.' +
    '    </div>' +
    '    <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;background:#F8FAFC;border:1px solid #CBD5E1;padding:10px;border-radius:8px;margin-bottom:12px;">' +
    '      <label style="font-size:12px;font-weight:800;color:#172554;">🔎 Jump to Any of the 300 TPA Auto Claims Calls (TPA-AUTO-001 to TPA-AUTO-300):</label>' +
    '      <select id="tpa300CallSelector" style="flex:1;min-width:260px;padding:6px 10px;border:1px solid #93C5FD;border-radius:6px;font-size:12px;font-weight:700;">' +
    tpaCalls.map(c => `<option value="${esc(c.callId)}">${esc(c.callId)} · [${esc(c.scenarioId)}] ${esc(c.callerName)} — ${esc(c.scenarioTitle)} (${esc(c.tpaProgram)})</option>`).join('') +
    '      </select>' +
    '      <button type="button" class="btn" style="background:#2563EB;font-size:12px;padding:6px 14px;" onclick="window.location.href=\'/c/\'+document.getElementById(\'tpa300CallSelector\').value">📄 Open Full TPA Claim Report &amp; Diagram ➔</button>' +
    '      <a class="btn-outline" href="/api/tpa-auto-300-db" target="_blank" style="font-size:11.5px;padding:6px 12px;">📥 View Raw 300-Call JSON</a>' +
    '    </div>' +
    '    <div style="overflow-x:auto;">' +
    '      <table>' +
    '        <thead><tr style="background:#172554;color:#FFFFFF;font-size:11.5px;"><th style="color:#FFFFFF;">Call ID &amp; TPA Program</th><th style="color:#FFFFFF;">Scenario (#1–#20) &amp; Vehicle</th><th style="color:#FFFFFF;">V1 &amp; V2 Directions + Impact Clock</th><th style="color:#FFFFFF;">4 Standardized A/B/C/D Notes Preview</th><th style="color:#FFFFFF;">Action</th></tr></thead>' +
    '        <tbody>' +
    tpaSample.map(c => (
      '<tr>' +
      '  <td class="v"><b>' + esc(c.callId) + '</b><br><span style="font-size:11px;color:#1D4ED8;font-weight:700;">' + esc(c.tpaProgram) + '</span></td>' +
      '  <td class="v"><b>#' + c.scenarioNum + ' · ' + esc(c.scenarioTitle) + '</b><br><span style="font-size:11px;color:#475569;">' + esc(c.vehicleColor + ' ' + c.vehicleInfo) + ' (' + esc(c.city) + ', TX)</span></td>' +
      '  <td class="v" style="font-size:11.5px;"><b>V1:</b> ' + esc(c.v1Direction) + '<br><b>V2:</b> ' + esc(c.v2Direction) + '<br><span style="color:#B45309;font-weight:800;">Clock: ' + esc(c.impactClock) + '</span></td>' +
      '  <td class="v" style="font-size:11.5px;">' + esc(c.notesABCD.A) + '<br><span style="color:#166534;font-weight:700;">' + esc(c.notesABCD.D) + '</span></td>' +
      '  <td class="v"><a class="btn" href="/c/' + esc(c.callId) + '" style="font-size:11px;padding:5px 10px;background:#1D4ED8;text-decoration:none;">Open Report</a></td>' +
      '</tr>'
    )).join('') +
    '        </tbody>' +
    '      </table>' +
    '    </div>' +
    '  </section>' +
    '</div>' +

    /* ── PACK C: 300 SPANISH AUTO CLAIMS CALLS (ES-AUTO-001..300) ── */
    '<div id="mv300Pane_ES" style="display:none;">' +
    '  <section class="panel" style="border:2px solid #0D9488;">' +
    '    <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:10px;">' +
    '      <h2 style="margin:0;border:none;padding:0;">🌐 300 Spanish Auto Claims Calls (`ES-AUTO-001` to `ES-AUTO-300` · Native `es-US` + Dual ES/EN Notes)</h2>' +
    '      <span class="status-badge-green">300 / 300 Spanish Calls · Simultaneous Spanish &amp; English A/B/C/D Notes</span>' +
    '    </div>' +
    '    <div style="background:#F0FDF4;border:1px solid #86EFAC;border-radius:8px;padding:10px 12px;margin-bottom:12px;font-size:12.5px;color:#14532D;">' +
    '      <b>100% Bilingual Parity Across All 20 Common Scenarios (15 Calls × 20 Scenarios = 300 Spanish Calls):</b> Every call is conducted in authentic Texas/US Spanish (<code>es-US</code>) and automatically outputs <b>side-by-side Spanish (<code>Notas en Español</code>) and English (<code>English Adjuster Summary</code>) A/B/C/D notes</b> plus the mapped CR-3 / 4-Phase Flood diagram.' +
    '    </div>' +
    '    <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;background:#F8FAFC;border:1px solid #CBD5E1;padding:10px;border-radius:8px;margin-bottom:12px;">' +
    '      <label style="font-size:12px;font-weight:800;color:#172554;">🔎 Jump to Any of the 300 Spanish Auto Claims Calls (ES-AUTO-001 to ES-AUTO-300):</label>' +
    '      <select id="es300CallSelector" style="flex:1;min-width:260px;padding:6px 10px;border:1px solid #93C5FD;border-radius:6px;font-size:12px;font-weight:700;">' +
    esCalls.map(c => `<option value="${esc(c.callId)}">${esc(c.callId)} · [${esc(c.scenarioId)}] ${esc(c.callerName)} — ${esc(c.scenarioTitleEs)} (${esc(c.city)}, TX)</option>`).join('') +
    '      </select>' +
    '      <button type="button" class="btn" style="background:#16A34A;font-size:12px;padding:6px 14px;" onclick="window.location.href=\'/c/\'+document.getElementById(\'es300CallSelector\').value">📄 Open Full Bilingual Report &amp; Diagram ➔</button>' +
    '      <a class="btn-outline" href="/api/spanish-auto-300-db" target="_blank" style="font-size:11.5px;padding:6px 12px;">📥 View Raw 300-Call JSON</a>' +
    '    </div>' +
    '    <div style="overflow-x:auto;">' +
    '      <table>' +
    '        <thead><tr style="background:#172554;color:#FFFFFF;font-size:11.5px;"><th style="color:#FFFFFF;">Call ID &amp; Asegurado</th><th style="color:#FFFFFF;">Escenario (ES / EN)</th><th style="color:#FFFFFF;">Relato Verbal en Español (es-US)</th><th style="color:#FFFFFF;">Simultaneous ES &amp; EN Adjuster Notes</th><th style="color:#FFFFFF;">Action</th></tr></thead>' +
    '        <tbody>' +
    esSample.map(c => (
      '<tr>' +
      '  <td class="v"><b>' + esc(c.callId) + '</b><br><span style="font-size:11px;color:#475569;">' + esc(c.callerName) + ' · ' + esc(c.city) + ', TX</span></td>' +
      '  <td class="v"><b>#' + c.scenarioNum + ' · ' + esc(c.scenarioTitleEs) + '</b><br><span style="font-size:11px;color:#1D4ED8;font-weight:700;">' + esc(c.scenarioTitleEn) + '</span></td>' +
      '  <td class="v" style="font-size:11.5px;color:#334155;">&ldquo;' + esc(c.plainSpanishAccount) + '&rdquo;</td>' +
      '  <td class="v" style="font-size:11.5px;">' +
      '    <div style="margin-bottom:3px;"><b style="color:#172554;">[ES]</b> ' + esc(c.notesEs.A) + '</div>' +
      '    <div style="color:#1E3A8A;"><b style="color:#1D4ED8;">[EN]</b> ' + esc(c.notesABCD.A) + '</div>' +
      '  </td>' +
      '  <td class="v"><a class="btn" href="/c/' + esc(c.callId) + '" style="font-size:11px;padding:5px 10px;background:#1D4ED8;text-decoration:none;">Open Report</a></td>' +
      '</tr>'
    )).join('') +
    '        </tbody>' +
    '      </table>' +
    '    </div>' +
    '  </section>' +
    '</div>' +

    /* ── PACK D: 300 PLUMBING SPECIALIST CALLS (PLUMB-001..300) ── */
    '<div id="mv300Pane_PLUMB" style="display:none;">' +
    '  <section class="panel" style="border:2px solid #F59E0B;">' +
    '    <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:10px;">' +
    '      <h2 style="margin:0;border:none;padding:0;">🔧 300 Plumbing Specialist Calls (`PLUMB-001` to `PLUMB-300` · AgentAngel.io Commercial Trades)</h2>' +
    '      <span class="status-badge-green">300 / 300 Plumbing Calls · 15 Core Plumbing Scenarios · 90-Factor AxiRate™ QA</span>' +
    '    </div>' +
    '    <div style="background:#FFFBEB;border:1px solid #FCD34D;border-radius:8px;padding:10px 12px;margin-bottom:12px;font-size:12.5px;color:#78350F;">' +
    '      <b>15 Most Common Plumbing Call Scenarios (20 Calls Each = 300 Calls · Law T1.25g/h Small-Market SMB Compliant):</b> Covers 10:25 AM Burst Pipe Shut-Off Triage (#1), 50-Gal / Tankless Water Heater Replacements (#2), Under-Slab Leak + &ldquo;Slab vs. Crab&rdquo; 2nd Listener Clarification (#3), Main Sewer Line Backup &amp; Hydro-Jetting (#4), Gas Odor Emergency Shutoff (#5), Overflowing Toilet / Wax Ring (#6), Kitchen Sink / Disposal (#7), High PSI / PRV Valve (#8), Whole-Home PEX Repipe (#9), Tankless Error Code 11 Descaling (#10), Freeze-Split Hose Bib (#11), Commercial Grease Trap / Backflow (#12), Shower Mixing Valve (#13), Storm Sump Pump (#14), and Bilingual Spanish <code>es-US</code> Plumbing Dispatch (#15).' +
    '    </div>' +
    '    <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;background:#F8FAFC;border:1px solid #CBD5E1;padding:10px;border-radius:8px;margin-bottom:12px;">' +
    '      <label style="font-size:12px;font-weight:800;color:#172554;">🔎 Jump to Any of the 300 Plumbing Specialist Calls (PLUMB-001 to PLUMB-300):</label>' +
    '      <select id="plumb300CallSelector" style="flex:1;min-width:260px;padding:6px 10px;border:1px solid #93C5FD;border-radius:6px;font-size:12px;font-weight:700;">' +
    plumbCalls.map(c => `<option value="${esc(c.callId)}">${esc(c.callId)} · [${esc(c.scenarioId)}] ${esc(c.callerName)} (${esc(c.city)}, ${esc(c.state)}) — ${esc(c.scenarioTitle)} (${esc(c.estimatedTicketRange)})</option>`).join('') +
    '      </select>' +
    '      <button type="button" class="btn" style="background:#D97706;font-size:12px;padding:6px 14px;" onclick="window.location.href=\'/c/\'+document.getElementById(\'plumb300CallSelector\').value">📄 Open Full Plumbing Dispatch Report ➔</button>' +
    '      <a class="btn-outline" href="/api/plumbing-300-db" target="_blank" style="font-size:11.5px;padding:6px 12px;">📥 View Raw 300-Call JSON</a>' +
    '    </div>' +
    '    <div style="overflow-x:auto;">' +
    '      <table>' +
    '        <thead><tr style="background:#172554;color:#FFFFFF;font-size:11.5px;"><th style="color:#FFFFFF;">Call ID &amp; Licensed Shop</th><th style="color:#FFFFFF;">Plumbing Scenario &amp; Est. Ticket</th><th style="color:#FFFFFF;">Main Shut-Off / Safety Triage</th><th style="color:#FFFFFF;">A/B/C/D Dispatch Notes &amp; 90-Factor QA</th><th style="color:#FFFFFF;">Action</th></tr></thead>' +
    '        <tbody>' +
    plumbSample.map(c => (
      '<tr>' +
      '  <td class="v"><b>' + esc(c.callId) + '</b><br><span style="font-size:11px;color:#1D4ED8;font-weight:700;">' + esc(c.plumbingShop) + '</span></td>' +
      '  <td class="v"><b>#' + c.scenarioNum + ' · ' + esc(c.scenarioTitle) + '</b><br><span style="font-size:11px;color:#15803D;font-weight:800;">Est. Ticket: ' + esc(c.estimatedTicketRange) + '</span></td>' +
      '  <td class="v" style="font-size:11.5px;color:#334155;">' + esc(c.containmentInstruction) + '</td>' +
      '  <td class="v" style="font-size:11.5px;">' + esc(c.notesABCD.A) + '<br><span style="color:#166534;font-weight:700;">' + esc(c.notesABCD.D) + '</span></td>' +
      '  <td class="v"><a class="btn" href="/c/' + esc(c.callId) + '" style="font-size:11px;padding:5px 10px;background:#1D4ED8;text-decoration:none;">Open Report</a></td>' +
      '</tr>'
    )).join('') +
    '        </tbody>' +
    '      </table>' +
    '    </div>' +
    '  </section>' +
    '</div>' +

    /* ── WEBSITE, EXISTING PHONE LINE, WEBCHAT HOSTING & HARDWARE REQUIREMENTS EXPLAINER ── */
    '<section class="panel" id="websiteTechRequirementsExplainerBox" style="border:2px solid #172554;margin-top:16px;background:#FFFFFF;">' +
    '  <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:10px;">' +
    '    <div>' +
    '      <div style="font-size:11px;font-weight:900;color:#1D4ED8;text-transform:uppercase;letter-spacing:.06em;">🔌 ZERO-FRICTION ONBOARDING EXPLAINER (FOR AGENTANGEL.IO &amp; AIAGENTANGEL.COM WEBSITES)</div>' +
    '      <h2 style="margin:2px 0 0 0;border:none;padding:0;font-size:20px;color:#172554;">What Is Required From You? $0 Hardware · Keep Your Phone Number · Keep Your Website Host</h2>' +
    '    </div>' +
    '    <span class="status-badge-green">Live in 15 Minutes · Zero IT Staff Needed</span>' +
    '  </div>' +
    '  <p style="font-size:13px;color:#334155;margin:0 0 14px 0;">How we explain technical requirements on the website so a busy Plumber, Trade Owner, or Claims/PI Office knows immediately that <b>nothing they already own has to be replaced or rebuilt</b>:</p>' +
    '  <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:12px;">' +
    '    <div style="background:#F8FAFC;border:1.5px solid #CBD5E1;border-top:4px solid #16A34A;border-radius:10px;padding:14px;">' +
    '      <div style="font-weight:900;color:#14532D;font-size:14.5px;margin-bottom:6px;">1. Hardware Required: $0 (Zero New Equipment)</div>' +
    '      <ul style="margin:0;padding-left:18px;font-size:12px;color:#334155;line-height:1.55;">' +
    '        <li><b>Nothing to Buy or Plug In:</b> Zero new desk phones, zero servers, zero headsets, and zero truck hardware boxes.</li>' +
    '        <li><b>Works on Your Existing Cell Phone:</b> Instant SMS job tickets, leak photos, and interactive call summaries arrive right on the iPhone, Android, tablet, or office PC you already use.</li>' +
    '      </ul>' +
    '    </div>' +
    '    <div style="background:#F8FAFC;border:1.5px solid #CBD5E1;border-top:4px solid #2563EB;border-radius:10px;padding:14px;">' +
    '      <div style="font-weight:900;color:#1E3A8A;font-size:14.5px;margin-bottom:6px;">2. Existing Phone Line: Keep Your Exact Number</div>' +
    '      <ul style="margin:0;padding-left:18px;font-size:12px;color:#334155;line-height:1.55;">' +
    '        <li><b>Keep the Number on Your Trucks &amp; Google Page:</b> Works with AT&amp;T, Verizon, T-Mobile, Spectrum, RingCentral, Nextiva, Vonage, Google Voice, or landlines — <b>zero number porting required</b>.</li>' +
    '        <li><b>3 Flexible Connection Modes (2-Min Setup via <code>*71</code> / <code>*72</code>):</b><br>' +
    '          • <b>Mode A (Missed-Call Rollover):</b> Rings your phone first (3 rings); if you\'re under a sink or on another call, it rolls to AI Agent Angel instead of voicemail.<br>' +
    '          • <b>Mode B (After-Hours &amp; Weekends):</b> Automatic coverage 5 PM–8 AM &amp; weekends.<br>' +
    '          • <b>Mode C (24/7 Front Desk + Warm Transfer):</b> Answers Ring 1, blocks spam calls, and warm-transfers urgent jobs to your cell.</li>' +
    '      </ul>' +
    '    </div>' +
    '    <div style="background:#F8FAFC;border:1.5px solid #CBD5E1;border-top:4px solid #7C3AED;border-radius:10px;padding:14px;">' +
    '      <div style="font-weight:900;color:#581C87;font-size:14.5px;margin-bottom:6px;">3. Existing Website &amp; Hosting (Webchat + Voice Bot)</div>' +
    '      <ul style="margin:0;padding-left:18px;font-size:12px;color:#334155;line-height:1.55;">' +
    '        <li><b>Keep Your Current Website &amp; Host:</b> Works on WordPress, Wix, Squarespace, GoDaddy, Webflow, Shopify, or custom HTML with <b>zero hosting changes</b>.</li>' +
    '        <li><b>1-Line Copy-Paste Snippet (60 Seconds):</b> Paste one <code>&lt;script&gt;</code> tag before <code>&lt;/body&gt;</code> (or we paste it for you on the 15-min onboarding call):<br>' +
    '          <code style="display:block;background:#1E293B;color:#86EFAC;padding:5px 8px;border-radius:5px;margin-top:4px;font-size:10.5px;">&lt;script src="https://agentangel.io/widget.js" data-tenant="your-shop" async&gt;&lt;/script&gt;</code></li>' +
    '        <li><b>No Website Yet?</b> Use your hosted <code>agentangel.io/book/your-shop</code> link on Google Business Profile, Facebook &amp; truck QR codes.</li>' +
    '      </ul>' +
    '    </div>' +
    '    <div style="background:#F8FAFC;border:1.5px solid #CBD5E1;border-top:4px solid #D97706;border-radius:10px;padding:14px;">' +
    '      <div style="font-weight:900;color:#78350F;font-size:14.5px;margin-bottom:6px;">4. Dispatch, Calendar &amp; CRM Software</div>' +
    '      <ul style="margin:0;padding-left:18px;font-size:12px;color:#334155;line-height:1.55;">' +
    '        <li><b>Works Day 1 Without Any CRM:</b> Sends instant SMS Dispatch Tickets + leak photos + call summary link straight to your cell phone and email within 3 seconds of hangup.</li>' +
    '        <li><b>Plug-and-Play Software Sync:</b> Native integration with Google Calendar, Apple/Outlook Calendar, <b>ServiceTitan, Housecall Pro, Jobber, FieldEdge, QuickBooks</b>, or Guidewire/Duck Creek (for Claims).</li>' +
    '      </ul>' +
    '    </div>' +
    '  </div>' +
    '</section>' +

    '<script>' +
    'function switchMv300Pack(pack){' +
    '  var packs=["PI","TPA","ES","PLUMB"];' +
    '  for(var i=0;i<packs.length;i++){' +
    '    var p=document.getElementById("mv300Pane_"+packs[i]);' +
    '    var b=document.getElementById("mv300Btn_"+packs[i]);' +
    '    if(p) p.style.display=(packs[i]===pack)?"block":"none";' +
    '    if(b){' +
    '      b.style.background=(packs[i]===pack)?"#22C55E":"#1E293B";' +
    '      b.style.color=(packs[i]===pack)?"#0F172A":"#FFFFFF";' +
    '      b.style.borderColor=(packs[i]===pack)?"#FFFFFF":"#93C5FD";' +
    '    }' +
    '  }' +
    '}' +
    '</script>' +
    '</div>'
  );
}

/**
 * Helper to write all four 300-call JSON files to disk when invoked via CLI or build script.
 */
function writeAll300CallJsonFilesToDisk(targetDir = __dirname) {
  const piDb = build300PiIntakeCalls();
  const tpaDb = build300TpaAutoClaimsCalls();
  const esDb = build300SpanishAutoClaimsCalls();
  const plumbDb = build300PlumbingCalls();

  const piPath = path.join(targetDir, 'pi_intake_300_call_db.json');
  const tpaPath = path.join(targetDir, 'tpa_auto_300_call_db.json');
  const esPath = path.join(targetDir, 'spanish_auto_300_call_db.json');
  const plumbPath = path.join(targetDir, 'plumbing_300_call_db.json');

  fs.writeFileSync(piPath, JSON.stringify(piDb, null, 2), 'utf8');
  fs.writeFileSync(tpaPath, JSON.stringify(tpaDb, null, 2), 'utf8');
  fs.writeFileSync(esPath, JSON.stringify(esDb, null, 2), 'utf8');
  fs.writeFileSync(plumbPath, JSON.stringify(plumbDb, null, 2), 'utf8');

  return {
    piPath,
    piCount: piDb.totalCalls,
    tpaPath,
    tpaCount: tpaDb.totalCalls,
    esPath,
    esCount: esDb.totalCalls,
    plumbPath,
    plumbCount: plumbDb.totalCalls
  };
}

if (require.main === module) {
  const out = writeAll300CallJsonFilesToDisk(__dirname);
  console.log('GENERATED_1200_MULTI_VERTICAL_CALLS_OK:', JSON.stringify(out));
}

module.exports = {
  PI_SCENARIO_GROUPS,
  TOP_20_SCENARIO_META,
  PLUMBING_15_SCENARIO_META,
  build300PiIntakeCalls,
  build300TpaAutoClaimsCalls,
  build300SpanishAutoClaimsCalls,
  build300PlumbingCalls,
  findCallRecordAcross900Packs,
  render900MultiVerticalExplorerSection,
  writeAll300CallJsonFilesToDisk
};
