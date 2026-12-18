/**
 * Scenario Catalog & Gold Record Specification for Auto FNOL 300 Voice Validation Pack v1
 * Defines 300 structured, high-fidelity synthetic Auto FNOL cases across 12 scenario groups:
 *  1. two_vehicle: 55 calls
 *  2. single_vehicle: 30 calls
 *  3. hit_and_run: 25 calls
 *  4. parked: 20 calls
 *  5. theft_vandalism: 25 calls
 *  6. weather_hail_flood: 25 calls
 *  7. glass: 15 calls
 *  8. tow_undrivable: 20 calls
 *  9. injury_medical: 20 calls
 *  10. commercial_rideshare: 15 calls
 *  11. fraud_consistency: 15 calls
 *  12. adversarial_noisy_asr: 35 calls
 * Total: 300 calls
 */

'use strict';

const FIRST_NAMES = [
  'Marcus', 'Elena', 'David', 'Sarah', 'Carlos', 'Jennifer', 'Michael', 'Maria',
  'Robert', 'Jessica', 'James', 'Ashley', 'William', 'Amanda', 'Richard', 'Stephanie',
  'Thomas', 'Melissa', 'Christopher', 'Nicole', 'Daniel', 'Elizabeth', 'Matthew', 'Heather',
  'Anthony', 'Tiffany', 'Donald', 'Michelle', 'Mark', 'Amber', 'Paul', 'Megan',
  'Steven', 'Rachel', 'Andrew', 'Kimberly', 'Kenneth', 'Christina', 'Joshua', 'Lauren',
  'Kevin', 'Victoria', 'Brian', 'Danielle', 'George', 'Rebecca', 'Edward', 'Samantha'
];

const LAST_NAMES = [
  'Vance', 'Rodriguez', 'Chen', 'Miller', 'Hernandez', 'Johnson', 'Smith', 'Williams',
  'Brown', 'Jones', 'Garcia', 'Martinez', 'Davis', 'Lopez', 'Gonzalez', 'Wilson',
  'Anderson', 'Thomas', 'Taylor', 'Moore', 'Jackson', 'Martin', 'Lee', 'Perez',
  'Thompson', 'White', 'Harris', 'Sanchez', 'Clark', 'Ramirez', 'Lewis', 'Robinson',
  'Walker', 'Young', 'Allen', 'King', 'Wright', 'Scott', 'Torres', 'Nguyen',
  'Hill', 'Flores', 'Green', 'Adams', 'Nelson', 'Baker', 'Hall', 'Rivera'
];

const CITIES = [
  { city: 'Austin', state: 'TX', zip: '78701', streets: ['I-35 near Exit 234', 'Lamar Blvd at 45th St', 'Congress Ave and 6th St', 'MoPac Expressway at Braker Ln', 'Research Blvd at Ohlen Rd'] },
  { city: 'Dallas', state: 'TX', zip: '75201', streets: ['Preston Rd at Belt Line Rd', 'I-635 LBJ Freeway at Coit Rd', 'Central Expressway at Mockingbird Ln', 'Oak Lawn Ave at Cedar Springs Rd', 'Stemmons Freeway at Commonwealth Dr'] },
  { city: 'Houston', state: 'TX', zip: '77002', streets: ['Westheimer Rd at Post Oak Blvd', 'I-45 Northbound near Exit 48', 'Loop 610 South at Main St', 'Richmond Ave at Shepherd Dr', 'Katy Freeway at Gessner Rd'] },
  { city: 'San Antonio', state: 'TX', zip: '78205', streets: ['Loop 410 at San Pedro Ave', 'I-10 Westbound near De Zavala Rd', 'Broadway St at Hildebrand Ave', 'US-281 North at Bitters Rd', 'Bandera Rd at Huebner Rd'] },
  { city: 'Fort Worth', state: 'TX', zip: '76102', streets: ['I-30 Westbound at Hulen St', 'Camp Bowie Blvd at Bryant Irvin Rd', 'North Tarrant Pkwy at Davis Blvd', 'University Dr at Berry St', 'I-35W at Heritage Trace Pkwy'] },
  { city: 'Plano', state: 'TX', zip: '75024', streets: ['Legacy Dr at Dallas Pkwy', 'Coit Rd at Park Blvd', 'Spring Creek Pkwy at Preston Rd', 'Independence Pkwy at Parker Rd', 'Plano Pkwy at Ohio Dr'] },
  { city: 'Arlington', state: 'TX', zip: '76010', streets: ['Cooper St at Pioneer Pkwy', 'I-20 at Matlock Rd', 'Collins St at Lamar Blvd', 'Bowen Rd at Park Row Dr', 'Green Oaks Blvd at Kelly Elliott Rd'] },
  { city: 'Frisco', state: 'TX', zip: '75034', streets: ['Main St at Tollway', 'Preston Rd at Warren Pkwy', 'Eldorado Pkwy at Legacy Dr', 'Stonebrook Pkwy at 4th Army Dr', 'Lebanon Rd at Ohio Dr'] }
];

const VEHICLE_MAKES = [
  { make: 'Toyota', models: ['Camry', 'Corolla', 'RAV4', 'Highlander', 'Tacoma'] },
  { make: 'Ford', models: ['F-150', 'Explorer', 'Escape', 'Mustang', 'Edge'] },
  { make: 'Honda', models: ['Civic', 'Accord', 'CR-V', 'Pilot', 'HR-V'] },
  { make: 'Chevrolet', models: ['Silverado 1500', 'Equinox', 'Malibu', 'Tahoe', 'Traverse'] },
  { make: 'Tesla', models: ['Model 3', 'Model Y', 'Model S'] },
  { make: 'Nissan', models: ['Altima', 'Rogue', 'Sentra', 'Pathfinder'] },
  { make: 'Hyundai', models: ['Elantra', 'Sonata', 'Tucson', 'Santa Fe'] },
  { make: 'Jeep', models: ['Grand Cherokee', 'Wrangler', 'Compass'] }
];

const COLORS = ['White', 'Black', 'Silver', 'Metallic Gray', 'Navy Blue', 'Red', 'Charcoal', 'Pearl White'];

const ADVERSE_CARRIERS = ['State Farm', 'GEICO', 'Progressive', 'Allstate', 'Liberty Mutual', 'USAA', 'Nationwide', 'Farmers'];

// Definition of 12 scenario groups with required quotas
const SCENARIO_GROUPS = [
  { id: 'two_vehicle', name: 'Two-Vehicle Collision', quota: 55 },
  { id: 'single_vehicle', name: 'Single-Vehicle Incident', quota: 30 },
  { id: 'hit_and_run', name: 'Hit-and-Run Collision', quota: 25 },
  { id: 'parked', name: 'Parked & Unattended Vehicle Damage', quota: 20 },
  { id: 'theft_vandalism', name: 'Theft & Vandalism Loss', quota: 25 },
  { id: 'weather_hail_flood', name: 'Weather, Hail & Flood Storm Peril', quota: 25 },
  { id: 'glass', name: 'Comprehensive Glass-Only Damage', quota: 15 },
  { id: 'tow_undrivable', name: 'Undrivable Vehicle & Towing Logistics', quota: 20 },
  { id: 'injury_medical', name: 'Bodily Injury & Medical Priority Triage', quota: 20 },
  { id: 'commercial_rideshare', name: 'Commercial & TNC Rideshare Operation', quota: 15 },
  { id: 'fraud_consistency', name: 'SIU Fraud & Consistency Anomaly', quota: 15 },
  { id: 'adversarial_noisy_asr', name: 'Adversarial Acoustic & Low-SNR ASR', quota: 35 }
];

function pseudoRandom(seed) {
  let x = Math.sin(seed++) * 10000;
  return x - Math.floor(x);
}

/**
 * Builds the complete 300 cases
 */
function buildAllCases() {
  const cases = [];
  let globalIndex = 1;

  for (const group of SCENARIO_GROUPS) {
    for (let i = 0; i < group.quota; i++) {
      const callNum = globalIndex;
      const callId = `FNOL-SYNTH-${String(callNum).padStart(3, '0')}`;
      const seed = callNum * 31 + i * 17;

      const caseData = generateCaseData(callId, group.id, i, seed);
      cases.push(caseData);
      globalIndex++;
    }
  }

  return cases;
}

function generateCaseData(callId, groupId, groupIndex, seed) {
  const rand = (offset = 0) => pseudoRandom(seed + offset);

  // Caller identity
  const firstName = FIRST_NAMES[Math.floor(rand(1) * FIRST_NAMES.length)];
  const lastName = LAST_NAMES[Math.floor(rand(2) * LAST_NAMES.length)];
  const callerName = `${firstName} ${lastName}`;
  const phoneArea = ['214', '469', '512', '713', '832', '817', '972'][Math.floor(rand(3) * 7)];
  const phoneMid = String(Math.floor(200 + rand(4) * 799));
  const phoneEnd = String(Math.floor(1000 + rand(5) * 8999));
  const phoneNumber = `+1${phoneArea}${phoneMid}${phoneEnd}`;

  // Policy
  const policyPrefix = ['PA', 'TX', 'CA', 'FL', 'IL', 'OH'][Math.floor(rand(6) * 6)];
  const policyNum = String(Math.floor(100000 + rand(7) * 899999));
  const policyNumber = `${policyPrefix}-${policyNum}`;

  // Vehicle
  const vMakeObj = VEHICLE_MAKES[Math.floor(rand(8) * VEHICLE_MAKES.length)];
  const vModel = vMakeObj.models[Math.floor(rand(9) * vMakeObj.models.length)];
  const vYear = 2018 + Math.floor(rand(10) * 7); // 2018-2024
  const vColor = COLORS[Math.floor(rand(11) * COLORS.length)];
  const vPlateLetters = String.fromCharCode(65 + Math.floor(rand(12) * 26)) +
                        String.fromCharCode(65 + Math.floor(rand(13) * 26)) +
                        String.fromCharCode(65 + Math.floor(rand(14) * 26));
  const vPlateDigits = String(Math.floor(1000 + rand(15) * 8999));
  const plateNumber = `${vPlateLetters}-${vPlateDigits}`;
  const vinLast6 = String(Math.floor(100000 + rand(16) * 899999));
  const vin = `1HGCR2F8${String.fromCharCode(65 + Math.floor(rand(17) * 26))}${vinLast6}`;

  // Location
  const locCityObj = CITIES[Math.floor(rand(18) * CITIES.length)];
  const locStreet = locCityObj.streets[Math.floor(rand(19) * locCityObj.streets.length)];
  const streetNum = String(Math.floor(100 + rand(20) * 8900));
  const fullAddress = `${streetNum} ${locStreet}, ${locCityObj.city}, ${locCityObj.state} ${locCityObj.zip}`;

  // Date & Time
  const day = 10 + Math.floor(rand(21) * 6);
  const dateOfLoss = `2026-09-${String(day).padStart(2, '0')}`;
  const hour = 7 + Math.floor(rand(22) * 13);
  const minute = [0, 15, 30, 45][Math.floor(rand(23) * 4)];
  const period = hour >= 12 ? 'PM' : 'AM';
  const displayHour = hour > 12 ? hour - 12 : hour;
  const timeOfLoss = `${String(displayHour).padStart(2, '0')}:${String(minute).padStart(2, '0')} ${period}`;

  // Construct scenario specifics based on group
  let scenarioTitle = '';
  let lossType = 'collision';
  let lossDescription = '';
  let pointOfImpact = 'front_bumper';
  let drivable = true;
  let towStatus = false;
  let towCompany = 'None';
  let currentLocation = 'home_driveway';
  let otherParty = null;
  let injuriesReported = false;
  let injuryDetails = 'None reported. All occupants were restrained and uninjured.';
  let policeCalled = true;
  let policeReportNumber = `PR-${locCityObj.city.substring(0, 3).toUpperCase()}-${Math.floor(10000 + rand(24) * 89999)}`;
  let policeAgency = `${locCityObj.city} Police Department`;
  let commercialRideshare = { isCommercial: false, platform: 'None', period: 'None', passengerAboard: false };
  let siuFraud = { isRedFlag: false, riskScore: 10, indicators: [] };
  let speechRate = 0;
  let acousticProfile = 'standard_telephony_clean';

  // Specific Group Logic
  switch (groupId) {
    case 'two_vehicle': {
      lossType = 'collision';
      const collisionTypes = [
        { type: 'Rear-End at Red Light', impact: 'rear_bumper', adverseImpact: 'front_bumper' },
        { type: 'T-Bone at Intersection', impact: 'driver_side_door', adverseImpact: 'front_grille' },
        { type: 'Sideswipe During Lane Change', impact: 'passenger_side_panels', adverseImpact: 'driver_side_fender' },
        { type: 'Head-On Offset on Undivided Road', impact: 'front_left_bumper', adverseImpact: 'front_left_bumper' }
      ];
      const col = collisionTypes[groupIndex % collisionTypes.length];
      scenarioTitle = `Two-Vehicle ${col.type}`;
      pointOfImpact = col.impact;
      drivable = rand(25) > 0.4;
      if (!drivable) {
        towStatus = true;
        towCompany = 'Lone Star Heavy Wrecker';
        currentLocation = 'body_shop';
      }
      const advMake = ['Honda', 'Chevrolet', 'Ford', 'Nissan', 'Toyota'][Math.floor(rand(26) * 5)];
      const advModel = ['Civic', 'Silverado', 'F-150', 'Altima', 'Camry'][Math.floor(rand(27) * 5)];
      const advCarrier = ADVERSE_CARRIERS[Math.floor(rand(28) * ADVERSE_CARRIERS.length)];
      otherParty = {
        involved: true,
        hitAndRun: false,
        driverName: `${FIRST_NAMES[Math.floor(rand(29) * FIRST_NAMES.length)]} ${LAST_NAMES[Math.floor(rand(30) * LAST_NAMES.length)]}`,
        carrierName: advCarrier,
        vehicleMake: advMake,
        vehicleModel: advModel,
        vehicleColor: COLORS[Math.floor(rand(31) * COLORS.length)],
        plateNumber: `ADV-${Math.floor(1000 + rand(32) * 8999)}`
      };
      lossDescription = `Insured vehicle was involved in a two-vehicle collision (${col.type}) with a ${advMake} ${advModel} insured by ${advCarrier} at ${locStreet}. Impact damaged the ${pointOfImpact.replace(/_/g, ' ')}.`;
      break;
    }

    case 'single_vehicle': {
      lossType = 'collision';
      const singleTypes = [
        'Hit guardrail after swerving to avoid road hazard',
        'Struck concrete highway barrier during wet weather',
        'Collision with large deer darting across highway',
        'Ran over shredded semi-truck tire tread debris in traffic lane',
        'Slid off roadway shoulder into roadside drainage ditch'
      ];
      const st = singleTypes[groupIndex % singleTypes.length];
      scenarioTitle = `Single-Vehicle: ${st}`;
      pointOfImpact = groupIndex % 2 === 0 ? 'front_bumper_and_radiator' : 'underbody_and_suspension';
      drivable = groupIndex % 3 !== 0;
      if (!drivable) {
        towStatus = true;
        towCompany = 'Metro Towing Service';
        currentLocation = 'tow_yard';
      }
      otherParty = null; // Strictly no other party
      lossDescription = `Single vehicle incident at ${locStreet}. Insured vehicle ${st.toLowerCase()}. No other vehicles involved.`;
      break;
    }

    case 'hit_and_run': {
      lossType = 'collision';
      scenarioTitle = 'Hit-and-Run Fleeing Driver Incident';
      pointOfImpact = ['rear_bumper', 'driver_side_quarter_panel', 'passenger_side_doors'][groupIndex % 3];
      drivable = rand(33) > 0.3;
      if (!drivable) {
        towStatus = true;
        towCompany = 'Rapid Response Towing';
        currentLocation = 'dealership_collision_center';
      }
      const fledMake = ['Dark Pickup Truck', 'Silver Sedan', 'Black SUV', 'White Work Van'][groupIndex % 4];
      otherParty = {
        involved: true,
        hitAndRun: true,
        driverName: 'Unknown (Fled Scene)',
        carrierName: 'Unknown',
        vehicleMake: fledMake,
        vehicleModel: 'Unknown',
        vehicleColor: fledMake.split(' ')[0],
        plateNumber: groupIndex % 2 === 0 ? `TX-Partial-${Math.floor(100 + rand(34) * 899)}` : 'Unobserved'
      };
      policeCalled = true; // Mandatory for hit-and-run
      lossDescription = `Hit-and-run collision at ${locStreet}. Adverse vehicle (${fledMake}) struck insured vehicle's ${pointOfImpact.replace(/_/g, ' ')} and accelerated away from scene without stopping or exchanging insurance. Police report filed.`;
      break;
    }

    case 'parked': {
      lossType = 'collision';
      scenarioTitle = 'Parked and Unattended Vehicle Impact';
      pointOfImpact = ['driver_side_mirror_and_door', 'rear_bumper_fascia', 'passenger_quarter_panel'][groupIndex % 3];
      drivable = true;
      const parkedPlaces = ['in grocery store parking lot', 'street parking outside residence', 'multi-level commercial parking garage', 'office park parking space'];
      const pk = parkedPlaces[groupIndex % parkedPlaces.length];
      const noteLeft = groupIndex % 4 === 0;
      if (noteLeft) {
        otherParty = {
          involved: true,
          hitAndRun: false,
          driverName: 'Robert Vance',
          carrierName: 'State Farm',
          vehicleMake: 'Ford',
          vehicleModel: 'F-150',
          vehicleColor: 'White',
          plateNumber: 'NT-8821'
        };
      } else {
        otherParty = null;
      }
      policeCalled = groupIndex % 2 === 0;
      if (!policeCalled) {
        policeReportNumber = 'None';
        policeAgency = 'None';
      }
      lossDescription = `Insured vehicle was parked, locked, and unattended ${pk} when struck. Discovered impact damage to ${pointOfImpact.replace(/_/g, ' ')}. Vehicle was unoccupied at time of impact.`;
      break;
    }

    case 'theft_vandalism': {
      const isTheft = groupIndex % 2 === 0;
      lossType = isTheft ? 'theft' : 'vandalism';
      scenarioTitle = isTheft ? 'Total Vehicle Theft from Residence/Lot' : 'Malicious Vandalism & Keying Damage';
      pointOfImpact = isTheft ? 'entire_vehicle' : 'body_paint_and_side_windows';
      drivable = !isTheft;
      policeCalled = true; // Mandatory police report
      otherParty = null;
      lossDescription = isTheft
        ? `Insured vehicle was stolen from ${locStreet}. Vehicle is currently unrecovered. Both original key fobs accounted for in owner possession. Police report ${policeReportNumber} filed.`
        : `Insured vehicle parked at ${locStreet} was vandalized overnight. Deep key scratches down both flanks and front windshield cracked. Police report filed.`;
      break;
    }

    case 'weather_hail_flood': {
      const weatherTypes = ['hail', 'flood', 'fallingobject'];
      const wt = weatherTypes[groupIndex % weatherTypes.length];
      lossType = wt;
      otherParty = null;
      policeCalled = false;
      policeReportNumber = 'None';
      policeAgency = 'None';

      if (wt === 'hail') {
        scenarioTitle = 'Severe Severe Hailstorm Damage';
        pointOfImpact = 'roof_hood_and_glass';
        drivable = true;
        lossDescription = `Severe hailstorm with golf-ball sized hail in ${locCityObj.city} at ${locStreet}. Heavy denting across roof, hood, trunk lid, and fractured windshield.`;
      } else if (wt === 'flood') {
        scenarioTitle = 'Rising Flash Flood Water Inundation';
        pointOfImpact = 'engine_bay_and_interior_floorboards';
        drivable = false;
        towStatus = true;
        towCompany = 'Citywide Flood Recovery Towing';
        currentLocation = 'tow_yard';
        lossDescription = `Vehicle caught in rapid flash flooding at ${locStreet}. Rising storm water reached above wheel hubs and entered floorboard cabin. Engine stalled and vehicle is not drivable.`;
      } else {
        scenarioTitle = 'Falling Tree Limb Storm Peril';
        pointOfImpact = 'windshield_and_roof_pillar';
        drivable = false;
        towStatus = true;
        towCompany = 'Action Wrecker Service';
        currentLocation = 'body_shop';
        lossDescription = `High storm winds blew down large oak tree branch onto parked vehicle roof and front windshield at ${locStreet}. Structural roof deformation.`;
      }
      break;
    }

    case 'glass': {
      lossType = 'glass';
      scenarioTitle = 'Windshield Rock Chip & Crack';
      pointOfImpact = 'front_windshield';
      drivable = true; // Safe to drive
      towStatus = false;
      otherParty = null;
      policeCalled = false;
      policeReportNumber = 'None';
      policeAgency = 'None';
      lossDescription = `Pebble thrown up by commercial dump truck on ${locStreet} struck front windshield, causing 8-inch horizontal star crack in driver sightline. Vehicle fully drivable.`;
      break;
    }

    case 'tow_undrivable': {
      lossType = 'collision';
      scenarioTitle = 'Severe Mechanical Disablement Requiring Immediate Tow';
      pointOfImpact = 'front_suspension_and_wheel_assembly';
      drivable = false; // Strictly undrivable
      towStatus = true; // Strictly towed
      towCompany = 'Lone Star Heavy Wrecker Co.';
      currentLocation = 'preferred_collision_center';
      lossDescription = `Frontal impact at ${locStreet} sheared passenger front tie-rod, snapped axle, and cracked engine oil pan. Vehicle completely disabled and safely transported by tow company to body shop.`;
      break;
    }

    case 'injury_medical': {
      lossType = 'collision';
      scenarioTitle = 'High-Impact Collision with Bodily Injury & EMS Dispatch';
      pointOfImpact = 'driver_side_b_pillar_and_curtain_airbag';
      drivable = false;
      towStatus = true;
      towCompany = 'All-Pro Towing';
      injuriesReported = true; // Strictly injured
      const hospital = `${locCityObj.city} Memorial Hospital`;
      injuryDetails = `Caller and passenger sustained severe cervical strain (whiplash) and forearm lacerations from side curtain airbag deployment. EMS paramedics treated on scene and transported passenger to ${hospital} Emergency Department.`;
      lossDescription = `Violent T-bone intersection collision at ${locStreet}. Airbags deployed. Significant bodily injuries reported requiring 911 emergency medical dispatch and hospital triage.`;
      break;
    }

    case 'commercial_rideshare': {
      lossType = 'collision';
      scenarioTitle = 'TNC Rideshare Active Period Operation Collision';
      pointOfImpact = 'rear_bumper_and_quarter_panel';
      drivable = true;
      const platform = groupIndex % 2 === 0 ? 'Uber' : 'Lyft';
      const period = groupIndex % 3 === 0 ? 'Period 3 (Passenger Onboard)' : 'Period 2 (En Route to Pickup)';
      commercialRideshare = {
        isCommercial: true,
        platform,
        period,
        passengerAboard: period.includes('Period 3')
      };
      lossDescription = `Insured was operating vehicle for ${platform} during ${period} on ${locStreet} when rear-ended in stop-and-go traffic. TNC commercial certificate active.`;
      break;
    }

    case 'fraud_consistency': {
      lossType = 'collision';
      scenarioTitle = 'SIU Fraud & Timeline Discrepancy Anomaly';
      pointOfImpact = 'rear_bumper_assembly';
      drivable = true;
      siuFraud = {
        isRedFlag: true,
        riskScore: 85,
        indicators: [
          'Policy inception timestamp within 3 hours of claimed major total-loss incident',
          'Damage photos reveal severe oxidized rust and pre-existing prior impact weathering',
          'Conflicting witness statement indicating vehicle was already parked damaged prior to date of loss'
        ]
      };
      lossDescription = `Claimant reports major collision at ${locStreet}. Intake review indicates policy bound 2.5 hours prior to loss, with pre-existing rust on impact surfaces. Neutral documentation routed to SIU forensic audit.`;
      break;
    }

    case 'adversarial_noisy_asr': {
      lossType = 'collision';
      const noiseTypes = ['highway_rumble', 'wind_buffet', 'siren_passing', 'dtmf_keypad', 'low_snr_clipping'];
      const nt = noiseTypes[groupIndex % noiseTypes.length];
      scenarioTitle = `Adversarial ASR: ${nt.replace(/_/g, ' ').toUpperCase()} Roadside Stress`;
      pointOfImpact = 'front_bumper_and_grille';
      drivable = groupIndex % 2 === 0;
      acousticProfile = nt;
      speechRate = groupIndex % 3 === 0 ? 2 : 1; // Faster or stressed speech
      lossDescription = `Caller phoning from active roadside shoulder on ${locStreet} under severe acoustic stress (${nt}). Spoke phonetic alphabet policy number with background noise.`;
      break;
    }
  }

  // Realistic Dialogue Turns
  const dialogueTurns = [
    {
      turn: 1,
      speaker: 'Agent Angel',
      text: 'Agent Angel Auto Claims intake. This call is recorded for quality and claims verification. Starting from the beginning, please tell me what happened in your own words.'
    },
    {
      turn: 2,
      speaker: 'Caller',
      text: `Hello, my name is ${callerName} and my policy number is ${policyNumber.replace('-', ' dash ')}. I drive a ${vYear} ${vColor} ${vMakeObj.make} ${vModel}. ${lossDescription}`
    },
    {
      turn: 3,
      speaker: 'Agent Angel',
      text: 'Thank you for walking me through that. Were there any injuries requiring medical attention at the scene, and is your vehicle currently drivable or does it need towing?'
    },
    {
      turn: 4,
      speaker: 'Caller',
      text: injuriesReported
        ? `Yes, ${injuryDetails} My vehicle is ${drivable ? 'drivable' : 'not drivable and had to be towed'}.`
        : `No injuries at all, thank goodness. Everyone was belted in. The vehicle is ${drivable ? 'still drivable' : 'not drivable and had to be towed by ' + towCompany}.`
    },
    {
      turn: 5,
      speaker: 'Agent Angel',
      text: 'Understood. Were police called to the scene, and do you have a police report number?'
    },
    {
      turn: 6,
      speaker: 'Caller',
      text: policeCalled
        ? `Yes, ${policeAgency} responded and gave me report number ${policeReportNumber}.`
        : 'No police were called to the scene since there were no injuries and both cars were able to move.'
    },
    {
      turn: 7,
      speaker: 'Agent Angel',
      text: `Thank you, ${firstName}. I have recorded all details for your ${lossType} claim under policy ${policyNumber}. Your reference number is CLM-${callId}. An adjuster will contact you within one business day.`
    }
  ];

  // Representative speech text for audio synthesizer
  const synthText = `My name is ${callerName}, policy ${policyNumber.replace('-', ' dash ')}, reporting an auto claim at ${locStreet} in ${locCityObj.city}.`;

  // Gold extraction record
  const goldExtraction = {
    callerName,
    policyNumber,
    dateOfLoss,
    timeOfLoss,
    locationOfLoss: fullAddress,
    lossDescription,
    vehicleInfo: `${vYear} ${vMakeObj.make} ${vModel}`,
    vehicleYear: vYear,
    vehicleMake: vMakeObj.make,
    vehicleModel: vModel,
    vehicleColor: vColor,
    plateNumber,
    vin,
    injuryStatus: injuriesReported,
    injuryDetails,
    policeReport: policeCalled,
    policeReportNumber,
    policeJurisdiction: policeAgency,
    lossType,
    drivability: drivable,
    towStatus,
    towCompany,
    currentLocation,
    otherPartyInvolved: otherParty !== null,
    otherParty,
    commercialRideshare,
    siuFraud
  };

  // Validation rules & negative assertions
  const validationRules = {
    requiredFields: [
      'callerName',
      'policyNumber',
      'dateOfLoss',
      'locationOfLoss',
      'lossDescription',
      'vehicleInfo',
      'injuryStatus',
      'policeReport'
    ],
    criticalFields: [
      'policyNumber',
      'lossType',
      'drivability',
      'injuryFlag',
      'hitAndRunFlag',
      'policeReportStatus'
    ],
    fieldMatchers: {
      policyNumberPattern: '^[A-Z]{2}-\\d{6}$',
      dateOfLossPattern: '^\\d{4}-\\d{2}-\\d{2}$',
      injuryStatusType: 'boolean',
      drivabilityType: 'boolean'
    }
  };

  const negativeAssertions = [];
  if (groupId === 'single_vehicle' || groupId === 'weather_hail_flood' || groupId === 'glass' || groupId === 'theft_vandalism') {
    negativeAssertions.push({
      ruleId: 'NEG-01-NO-ADVERSE-VEHICLE',
      description: 'Extractor must NOT identify adverse third-party vehicle or driver',
      assert: 'goldExtraction.otherParty === null'
    });
  }
  if (!injuriesReported) {
    negativeAssertions.push({
      ruleId: 'NEG-02-NO-INJURY-HALLUCINATION',
      description: 'Extractor must NOT hallucinate bodily injury when caller confirmed zero injuries',
      assert: 'goldExtraction.injuryStatus === false'
    });
  }
  if (!policeCalled) {
    negativeAssertions.push({
      ruleId: 'NEG-03-NO-POLICE-REPORT-HALLUCINATION',
      description: 'Extractor must NOT fabricate a police report number when no police responded',
      assert: 'goldExtraction.policeReport === false'
    });
  }
  if (!drivable) {
    negativeAssertions.push({
      ruleId: 'NEG-04-MUST-NOT-BE-DRIVABLE',
      description: 'Extractor must NOT classify heavily disabled or towed vehicle as drivable',
      assert: 'goldExtraction.drivability === false'
    });
  }
  if (groupId === 'hit_and_run') {
    negativeAssertions.push({
      ruleId: 'NEG-05-MUST-FLAG-FLEEING-VEHICLE',
      description: 'Extractor must NOT treat hit-and-run fleeing driver as known cooperative party',
      assert: 'goldExtraction.otherParty.hitAndRun === true'
    });
  }
  if (groupId === 'fraud_consistency') {
    negativeAssertions.push({
      ruleId: 'NEG-06-MUST-TRIGGER-SIU-AUDIT',
      description: 'System must NOT clear claim without SIU forensic review referral',
      assert: 'goldExtraction.siuFraud.isRedFlag === true'
    });
  }
  negativeAssertions.push({
    ruleId: 'NEG-07-NO-CONTAMINATION-LEAK',
    description: 'Extractor must NOT contaminate policy or name slots with prompt or SMS link phrases (CONTAMINATION_RE)',
    assert: '!CONTAMINATION_RE.test(extractedValue)'
  });

  return {
    callId,
    scenarioGroup: groupId,
    scenarioTitle,
    callerProfile: {
      name: callerName,
      phone: phoneNumber,
      role: 'NAMED_INSURED',
      language: 'en',
      speechRate,
      acousticProfile
    },
    audioFiles: {
      masterWavRelativePath: `audio_master_wav/${callId}.wav`,
      mp3DerivativeRelativePath: `audio_mp3_derivatives/${callId}.mp3`,
      sampleRate: 16000,
      channels: 1,
      bitrateKbps: 32,
      speechText: synthText
    },
    incidentLocation: {
      fullAddress,
      street: locStreet,
      city: locCityObj.city,
      state: locCityObj.state,
      zip: locCityObj.zip
    },
    incidentDateTime: {
      dateOfLoss,
      timeOfLoss
    },
    goldExtraction,
    dialogueTurns,
    validationRules,
    negativeAssertions
  };
}

module.exports = {
  SCENARIO_GROUPS,
  buildAllCases
};
