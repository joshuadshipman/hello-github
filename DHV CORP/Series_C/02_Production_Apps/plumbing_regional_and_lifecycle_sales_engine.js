'use strict';

/**
 * plumbing_regional_and_lifecycle_sales_engine.js
 * ============================================================================
 * Production Engine for:
 *   1. US Regional Climate/Geology & Area-Code Plumbing Call Taxonomy
 *      (Maine / New England Freeze-Basement-Boiler-Well-Septic vs.
 *       Dallas / Texas Expansive-Clay Slab-Leak & Attic Water Heater vs.
 *       Coastal Florida High-Water-Table vs. Midwest Sump/Sewer vs. Arid Southwest)
 *   2. Demographic Market-Size Tier Adaptation
 *      (Rural Well/Septic <50k vs. Suburban Single-Family 50k-500k vs. Urban Metro >500k)
 *   3. Full 4-Stage Contractor Job & Revenue Lifecycle:
 *      - Stage 1: Pre-Dispatch Visual Photo & Equipment Data-Plate Job Packet
 *      - Stage 2: Automated Day 1 / Day 3 / Day 7 Unclosed Quote Follow-Up Cadence
 *      - Stage 3: 24-Hour Post-Job / Post-Loss Quality Check-In ("Dry & Holding Pressure?")
 *      - Stage 4: Sentiment-Gated 5-Star Google Review & Private Owner Escalation Engine
 *   4. Self-Selling Voice Bot 8-Function Buyer Belief & Conversion Evaluator
 * ============================================================================
 */

const AREA_CODE_TO_STATE = Object.freeze({
  // Zone 1: Maine & New England / Northeast & Upper Midwest Deep-Freeze Basement Belt
  '207': 'ME', '603': 'NH', '802': 'VT', '617': 'MA', '508': 'MA', '781': 'MA', '978': 'MA', '413': 'MA',
  '401': 'RI', '860': 'CT', '203': 'CT', '518': 'NY', '315': 'NY', '607': 'NY', '716': 'NY', '585': 'NY',
  '312': 'IL', '847': 'IL', '630': 'IL', '773': 'IL', '612': 'MN', '651': 'MN', '313': 'MI', '248': 'MI',
  '614': 'OH', '216': 'OH', '414': 'WI', '317': 'IN',
  // Zone 2: North/Central Texas & Plains Expansive Clay Slab & Hail Belt (Dallas / Fort Worth / Austin / San Antonio / OKC)
  '214': 'TX', '469': 'TX', '972': 'TX', '817': 'TX', '682': 'TX', '940': 'TX', '903': 'TX',
  '512': 'TX', '737': 'TX', '210': 'TX', '806': 'TX', '254': 'TX', '325': 'TX',
  '405': 'OK', '918': 'OK', '316': 'KS', '913': 'KS',
  // Zone 3: Gulf Coast & Subtropical Atlantic High-Water-Table / Hurricane Belt (Houston TX + Florida + LA/MS/AL)
  '713': 'TX', '281': 'TX', '832': 'TX', '346': 'TX', '409': 'TX', '361': 'TX', '979': 'TX',
  '754': 'FL', '954': 'FL', '305': 'FL', '786': 'FL', '561': 'FL', '407': 'FL', '813': 'FL', '727': 'FL', '904': 'FL', '239': 'FL',
  '504': 'LA', '225': 'LA', '337': 'LA', '228': 'MS', '251': 'AL', '843': 'SC', '912': 'GA',
  // Zone 4: Transition Zone 4A — Kentucky / Ohio & Tennessee Valley Karst Limestone, Basement Sump & Dual-Fuel Belt
  '502': 'KY', '859': 'KY', '270': 'KY', '606': 'KY', '364': 'KY',
  '615': 'TN', '865': 'TN', '901': 'TN', '423': 'TN', '513': 'OH', '816': 'MO', '314': 'MO', '304': 'WV', '804': 'VA', '757': 'VA', '704': 'NC', '919': 'NC',
  // Zone 5: Arid Southwest Desert Hard-Water & Caliche Belt (Phoenix / Las Vegas / Albuquerque / El Paso TX)
  '602': 'AZ', '480': 'AZ', '623': 'AZ', '520': 'AZ', '702': 'NV', '725': 'NV', '505': 'NM', '575': 'NM',
  '915': 'TX', '432': 'TX', '760': 'CA', '951': 'CA', '909': 'CA',
  // Zone 6: Pacific Coast Seismic, Wildfire & Marine Belt (LA / SF / San Diego / Portland / Seattle)
  '213': 'CA', '310': 'CA', '323': 'CA', '415': 'CA', '408': 'CA', '510': 'CA', '619': 'CA', '858': 'CA', '916': 'CA', '714': 'CA', '949': 'CA',
  '503': 'OR', '541': 'OR', '971': 'OR', '206': 'WA', '253': 'WA', '425': 'WA', '360': 'WA',
  // Zone 7: Mountain West High-Altitude Freeze, Snow-Load & Hail Belt (Denver / Salt Lake / WY / MT / ID)
  '303': 'CO', '720': 'CO', '719': 'CO', '970': 'CO', '801': 'UT', '385': 'UT', '435': 'UT', '307': 'WY', '406': 'MT', '208': 'ID'
});

// Sub-State Area Code Override: Separates Houston Gulf Coast (713/281/832/346/409) & El Paso Desert (915/432) from Dallas North TX (214/469/972/817),
// and separates Coastal CA (213/310/415/619) from Inland Desert CA (760/951/909).
const SUB_STATE_AREA_CODE_TO_REGION_ID = Object.freeze({
  '713': 'COASTAL_HIGH_WATER_TABLE', '281': 'COASTAL_HIGH_WATER_TABLE', '832': 'COASTAL_HIGH_WATER_TABLE',
  '346': 'COASTAL_HIGH_WATER_TABLE', '409': 'COASTAL_HIGH_WATER_TABLE', '361': 'COASTAL_HIGH_WATER_TABLE', '979': 'COASTAL_HIGH_WATER_TABLE',
  '915': 'ARID_HARD_WATER_CALICHE', '432': 'ARID_HARD_WATER_CALICHE',
  '760': 'ARID_HARD_WATER_CALICHE', '951': 'ARID_HARD_WATER_CALICHE', '909': 'ARID_HARD_WATER_CALICHE',
  '213': 'PACIFIC_SEISMIC_WILDFIRE_MARINE', '310': 'PACIFIC_SEISMIC_WILDFIRE_MARINE', '323': 'PACIFIC_SEISMIC_WILDFIRE_MARINE',
  '415': 'PACIFIC_SEISMIC_WILDFIRE_MARINE', '408': 'PACIFIC_SEISMIC_WILDFIRE_MARINE', '510': 'PACIFIC_SEISMIC_WILDFIRE_MARINE',
  '619': 'PACIFIC_SEISMIC_WILDFIRE_MARINE', '858': 'PACIFIC_SEISMIC_WILDFIRE_MARINE', '916': 'PACIFIC_SEISMIC_WILDFIRE_MARINE',
  '714': 'PACIFIC_SEISMIC_WILDFIRE_MARINE', '949': 'PACIFIC_SEISMIC_WILDFIRE_MARINE',
  '513': 'TRANSITION_KARST_OHIO_VALLEY', '314': 'TRANSITION_KARST_OHIO_VALLEY', '816': 'TRANSITION_KARST_OHIO_VALLEY'
});

const AREA_CODE_DEFAULT_CITY = Object.freeze({
  '207': 'Portland, ME', '617': 'Boston, MA', '214': 'Dallas, TX', '469': 'Dallas, TX', '972': 'Dallas, TX', '817': 'Fort Worth, TX',
  '512': 'Austin, TX', '210': 'San Antonio, TX', '713': 'Houston, TX', '281': 'Houston, TX', '832': 'Houston, TX', '346': 'Houston, TX',
  '409': 'Galveston, TX', '915': 'El Paso, TX', '754': 'Fort Lauderdale, FL', '305': 'Miami, FL', '813': 'Tampa, FL', '504': 'New Orleans, LA',
  '502': 'Louisville, KY', '859': 'Lexington, KY', '270': 'Bowling Green, KY', '606': 'Ashland, KY', '615': 'Nashville, TN',
  '602': 'Phoenix, AZ', '480': 'Scottsdale, AZ', '702': 'Las Vegas, NV', '505': 'Albuquerque, NM',
  '213': 'Los Angeles, CA', '310': 'Los Angeles, CA', '415': 'San Francisco, CA', '619': 'San Diego, CA', '503': 'Portland, OR', '206': 'Seattle, WA',
  '303': 'Denver, CO', '720': 'Denver, CO', '801': 'Salt Lake City, UT', '307': 'Cheyenne, WY', '406': 'Billings, MT', '208': 'Boise, ID',
  '312': 'Chicago, IL', '612': 'Minneapolis, MN', '313': 'Detroit, MI'
});

const STATE_TO_REGION_ID = Object.freeze({
  ME: 'NORTHEAST_FREEZE_BASEMENT', NH: 'NORTHEAST_FREEZE_BASEMENT', VT: 'NORTHEAST_FREEZE_BASEMENT',
  MA: 'NORTHEAST_FREEZE_BASEMENT', RI: 'NORTHEAST_FREEZE_BASEMENT', CT: 'NORTHEAST_FREEZE_BASEMENT',
  NY: 'NORTHEAST_FREEZE_BASEMENT', PA: 'NORTHEAST_FREEZE_BASEMENT', NJ: 'NORTHEAST_FREEZE_BASEMENT',
  TX: 'SOUTH_CLAY_SLAB', OK: 'SOUTH_CLAY_SLAB', KS: 'SOUTH_CLAY_SLAB',
  FL: 'COASTAL_HIGH_WATER_TABLE', LA: 'COASTAL_HIGH_WATER_TABLE', MS: 'COASTAL_HIGH_WATER_TABLE', AL: 'COASTAL_HIGH_WATER_TABLE', SC: 'COASTAL_HIGH_WATER_TABLE',
  IL: 'MIDWEST_RADON_SUMP_SEWER', MN: 'MIDWEST_RADON_SUMP_SEWER', MI: 'MIDWEST_RADON_SUMP_SEWER',
  OH: 'MIDWEST_RADON_SUMP_SEWER', WI: 'MIDWEST_RADON_SUMP_SEWER', IN: 'MIDWEST_RADON_SUMP_SEWER', IA: 'MIDWEST_RADON_SUMP_SEWER',
  KY: 'TRANSITION_KARST_OHIO_VALLEY', TN: 'TRANSITION_KARST_OHIO_VALLEY', MO: 'TRANSITION_KARST_OHIO_VALLEY',
  WV: 'TRANSITION_KARST_OHIO_VALLEY', VA: 'TRANSITION_KARST_OHIO_VALLEY', NC: 'TRANSITION_KARST_OHIO_VALLEY', AR: 'TRANSITION_KARST_OHIO_VALLEY', MD: 'TRANSITION_KARST_OHIO_VALLEY',
  AZ: 'ARID_HARD_WATER_CALICHE', NV: 'ARID_HARD_WATER_CALICHE', NM: 'ARID_HARD_WATER_CALICHE',
  CA: 'PACIFIC_SEISMIC_WILDFIRE_MARINE', OR: 'PACIFIC_SEISMIC_WILDFIRE_MARINE', WA: 'PACIFIC_SEISMIC_WILDFIRE_MARINE',
  CO: 'MOUNTAIN_HIGH_ALTITUDE_FREEZE_HAIL', UT: 'MOUNTAIN_HIGH_ALTITUDE_FREEZE_HAIL', WY: 'MOUNTAIN_HIGH_ALTITUDE_FREEZE_HAIL', MT: 'MOUNTAIN_HIGH_ALTITUDE_FREEZE_HAIL', ID: 'MOUNTAIN_HIGH_ALTITUDE_FREEZE_HAIL'
});

const REGIONAL_PLUMBING_PROFILES = Object.freeze({
  NORTHEAST_FREEZE_BASEMENT: Object.freeze({
    regionId: 'NORTHEAST_FREEZE_BASEMENT',
    displayName: 'Northeast & New England Freeze / Basement Profile (Maine / Boston / Upstate)',
    foundationDefault: 'Full Basement or Crawlspace (48-60 in Frost Line)',
    heatingPlumbingOverlap: 'Hydronic Oil/Gas Boilers, Baseboard Radiators, Circulator Pumps & Indirect Water Heaters',
    waterSourceTypical: 'Private Drilled Wells (Rural/Suburban) or Soft Municipal Water',
    wastewaterTypical: 'Septic Tanks & Leach Fields (Freeze-Prone) or Older Municipal Mains',
    topCallTypes: Object.freeze([
      'Frozen or burst copper/PEX pipes along exterior basement walls or rim joists',
      'Hydronic boiler lockout, circulator pump failure, or expansion tank waterlogging (No-Heat Emergency)',
      'Sump pump failure & spring-thaw hydrostatic basement flooding',
      'Private well pump, pressure switch, or waterlogged pressure tank failure (No-Water Emergency)',
      'Septic main line backup, frozen tank baffle, or iron/acidic well-water filter service'
    ]),
    regionalDiagnosticQuestions: Object.freeze({
      en: 'Is the issue in your basement, crawlspace, or an exterior wall — and is your property on city water and sewer, or a private well and septic system?',
      es: '¿El problema está en el sótano, espacio de acceso o pared exterior — y su propiedad tiene agua y drenaje municipal, o pozo privado y fosa séptica?'
    }),
    photoChecklist: Object.freeze([
      'Photo 1: Wide shot of the basement pipe, boiler, sump pit, or well pressure tank area',
      'Photo 2: Close-up of the boiler pressure/temperature (tridicator) gauge or water heater rating plate',
      'Photo 3: Main water shut-off valve above the basement floor or well pressure switch'
    ]),
    avgEmergencyTicketUsd: 1650
  }),

  SOUTH_CLAY_SLAB: Object.freeze({
    regionId: 'SOUTH_CLAY_SLAB',
    displayName: 'Texas & South Expansive-Clay Slab-on-Grade Profile (Dallas / DFW / Austin / Houston)',
    foundationDefault: 'Slab-on-Grade Concrete Foundation over Expansive Clay Soil',
    heatingPlumbingOverlap: 'Attic or Garage Gas/Tankless Water Heaters & AC Condensate Drain Lines',
    waterSourceTypical: 'Hard Municipal Water (12-18+ gpg Mineral Scaling)',
    wastewaterTypical: 'Under-Slab Cast-Iron or PVC City Sewer Lateral (Tree Root & Soil Shift Prone)',
    topCallTypes: Object.freeze([
      'Under-slab water line leak (warm spot on tile/wood floor, buckled flooring, or spinning curb meter)',
      'Attic gas or tankless water heater pan overflow (high ceiling-collapse risk)',
      'Main sewer line belly or live-oak root intrusion requiring camera inspection & hydro-jetting',
      'Failed Pressure Reducing Valve (PRV) or thermal expansion causing 90+ PSI fixture leaks',
      'Clogged AC condensate drain line backing up into attic overflow pan'
    ]),
    regionalDiagnosticQuestions: Object.freeze({
      en: 'Is your water heater located up in the attic, in the garage, or an interior closet — and have you noticed any warm spots on the slab floor or water in the drain pan?',
      es: '¿Su calentador de agua está ubicado en el ático, en el garaje o en un armario interior — y ha notado algún punto caliente en el piso o agua en la bandeja de drenaje?'
    }),
    photoChecklist: Object.freeze([
      'Photo 1: Wide shot of the leaking fixture, slab floor area, or water heater drain pan',
      'Photo 2: Close-up of the water heater manufacturer data plate (serial number, gallon capacity & BTU)',
      'Photo 3: Curb water meter box or garage/flowerbed main shut-off valve'
    ]),
    avgEmergencyTicketUsd: 1950
  }),

  COASTAL_HIGH_WATER_TABLE: Object.freeze({
    regionId: 'COASTAL_HIGH_WATER_TABLE',
    displayName: 'Coastal & High-Water-Table Profile (South Florida / Gulf Coast)',
    foundationDefault: 'Monolithic Slab over High Sandy Water Table',
    heatingPlumbingOverlap: 'Electric / Hybrid Heat-Pump Water Heaters & Point-of-Use Tankless',
    waterSourceTypical: 'Chloraminated Municipal Water with Coastal Salt-Air Corrosion',
    wastewaterTypical: 'Aging Cast-Iron Stacks, Trenchless CIPP Relining & Sewage Lift Stations',
    topCallTypes: Object.freeze([
      'Corroded under-slab cast-iron drain stack backup requiring camera scope & trenchless relining',
      'Polybutylene or brittle CPVC supply pipe split',
      'Residential or HOA sewage grinder / lift-station high-water alarm',
      'Backflow preventer leak or annual municipal certification',
      'Storm-surge backwater valve or main cleanout overflow'
    ]),
    regionalDiagnosticQuestions: Object.freeze({
      en: 'Are multiple drains gurgling or backing up at once, and was the property built before 1985 with cast-iron drains or does it have a lift-station alarm?',
      es: '¿Varios drenajes hacen ruido o se regresan al mismo tiempo, y la propiedad fue construida antes de 1985 con tubería de hierro fundido o tiene alarma en la estación de bombeo?'
    }),
    photoChecklist: Object.freeze([
      'Photo 1: Exterior main sewer cleanout cap or affected bathroom/kitchen drain',
      'Photo 2: Water heater data plate or lift-station control panel alarm light',
      'Photo 3: Exterior hose-bibb riser & main shut-off valve on the side of the home'
    ]),
    avgEmergencyTicketUsd: 1850
  }),

  MIDWEST_RADON_SUMP_SEWER: Object.freeze({
    regionId: 'MIDWEST_RADON_SUMP_SEWER',
    displayName: 'Midwest Deep-Basement, Sump Pump & Clay Lateral Profile (Chicago / Minneapolis / Detroit)',
    foundationDefault: 'Poured Concrete or Block Full Basement with Sump & Ejector Pits',
    heatingPlumbingOverlap: 'Atmospheric Gas Water Heaters, Boilers & Basement Floor Drains',
    waterSourceTypical: 'Great Lakes / Municipal Water or Suburban Wells',
    wastewaterTypical: 'Vitrified Clay Sewer Laterals & Overhead Basement Sewers',
    topCallTypes: Object.freeze([
      'Primary or battery-backup sump pump failure during heavy rainstorm',
      'Basement floor drain backup from tree roots in vitrified clay city lateral',
      'Frozen exterior sillcock / hose bibb splitting inside finished basement ceiling',
      'Sewage ejector pump pit alarm in basement bathroom',
      'Gas water heater thermocouple, flue draft, or relief valve leak'
    ]),
    regionalDiagnosticQuestions: Object.freeze({
      en: 'Is water coming up through the basement floor drain or overflowing the sump pit, and do you have a working battery backup on your sump pump?',
      es: '¿El agua está saliendo por el drenaje del piso del sótano o desbordando el pozo de la bomba sumidero, y cuenta con batería de respaldo?'
    }),
    photoChecklist: Object.freeze([
      'Photo 1: Basement sump pit or floor drain showing current water level',
      'Photo 2: Sump pump discharge check-valve or water heater rating plate',
      'Photo 3: Main water meter & shut-off valve along the front basement wall'
    ]),
    avgEmergencyTicketUsd: 1550
  }),

  ARID_HARD_WATER_CALICHE: Object.freeze({
    regionId: 'ARID_HARD_WATER_CALICHE',
    displayName: 'Southwest Arid Caliche & Extreme Hard-Water Profile (Phoenix / Las Vegas / SoCal)',
    foundationDefault: 'Post-Tension Slab over Caliche Soil',
    heatingPlumbingOverlap: 'Garage Tankless / Heat-Pump Water Heaters & Recirculation Loops',
    waterSourceTypical: 'Extreme Hard Municipal Water (15-25+ gpg) & High Street Pressure (80-110 PSI)',
    wastewaterTypical: 'ABS/PVC Sewer Mains with Desert Root Intrusion',
    topCallTypes: Object.freeze([
      'Failed front-yard Pressure Reducing Valve (PRV) causing 100+ PSI water hammer & fixture leaks',
      'Pinhole copper leak in slab or garage manifold from aggressive mineral scaling',
      'Water softener resin/brine valve failure or reverse-osmosis (RO) leak under kitchen sink',
      'Tankless water heater scale lock-out requiring vinegar flush & descaling',
      'Main water service line leak between street meter and front hose-bibb loop'
    ]),
    regionalDiagnosticQuestions: Object.freeze({
      en: 'Have you noticed high water pressure or banging pipes, and do you have a front-yard pressure regulator loop or water softener in the garage?',
      es: '¿Ha notado alta presión de agua o golpeteo en las tuberías, y tiene regulador de presión al frente o suavizador de agua en el garaje?'
    }),
    photoChecklist: Object.freeze([
      'Photo 1: Front exterior water loop (shut-off valve, pressure regulator bell & hose bibb)',
      'Photo 2: Garage water heater or water softener rating label',
      'Photo 3: Under-sink RO tank or leaking fixture connection'
    ]),
    avgEmergencyTicketUsd: 1600
  }),

  TRANSITION_KARST_OHIO_VALLEY: Object.freeze({
    regionId: 'TRANSITION_KARST_OHIO_VALLEY',
    climateZoneCategory: 'ZONE_04_TRANSITION_KARST_OHIO_VALLEY',
    displayName: 'Transition Zone 4A — Kentucky, Tennessee & Ohio Valley Karst Limestone / Basement & Crawlspace Profile (Louisville / Lexington / Nashville / Cincinnati)',
    foundationDefault: 'Walkout Basement or Vented Crawlspace over Karst Soluble Limestone Bedrock (24-30 in Frost Line)',
    heatingPlumbingOverlap: 'Dual-Fuel Heat Pumps + Gas Water Heaters, Sump Pumps & Crawlspace Dehumidifiers',
    waterSourceTypical: 'Limestone-Hard Municipal Water (12-18 gpg Calcium Carbonate) or Rural Limestone Wells/Springs',
    wastewaterTypical: 'Basement/Crawlspace PVC or Cast-Iron Sewer Lateral with Clay/Limestone Settling',
    topCallTypes: Object.freeze([
      'Basement or crawlspace sump pump failure during heavy Ohio/Tennessee Valley spring storms',
      'Frozen or burst PEX/copper pipes in uninsulated vented crawlspaces during sudden 10°F winter ice storms',
      'Limestone calcium-scale buildup in gas/electric water heaters & pressure-reducing valves (PRVs)',
      'Main sewer line shift or tree-root intrusion from Karst limestone soil settling',
      'Rural well pump, cistern, or septic leach-field saturation backup'
    ]),
    regionalDiagnosticQuestions: Object.freeze({
      en: 'Is your plumbing located in a basement or a crawlspace — and is water backing up around your sump pit or leaking from a pipe after an overnight freeze?',
      es: '¿Su plomería se encuentra en un sótano o espacio de acceso — y el agua se está acumulando en la bomba sumidero o goteando tras una helada?'
    }),
    photoChecklist: Object.freeze([
      'Photo 1: Basement sump pump pit or crawlspace access door / leaking pipe area',
      'Photo 2: Water heater manufacturer data plate (serial number, gallon capacity & fuel type)',
      'Photo 3: Main water shut-off valve (basement wall, utility closet, or crawlspace riser)'
    ]),
    avgEmergencyTicketUsd: 1625
  }),

  PACIFIC_SEISMIC_WILDFIRE_MARINE: Object.freeze({
    regionId: 'PACIFIC_SEISMIC_WILDFIRE_MARINE',
    climateZoneCategory: 'ZONE_06_PACIFIC_SEISMIC_WILDFIRE_MARINE',
    displayName: 'Pacific Coast Seismic, Hillside Atmospheric-River & Marine Profile (Los Angeles / Bay Area / San Diego / Portland / Seattle)',
    foundationDefault: 'Raised Pier-&-Beam Crawlspace or Seismic Post-Tension Slab',
    heatingPlumbingOverlap: 'Seismic Double-Strapped Tankless / Heat-Pump Water Heaters (CA Title 24 / WA Energy Code)',
    waterSourceTypical: 'High-Pressure Municipal Water (85-110+ PSI on Hillside Zones requiring PRVs)',
    wastewaterTypical: 'Aging Clay / Orangeburg Sewer Laterals with Eucalyptus/Redwood Root & Seismic Shift',
    topCallTypes: Object.freeze([
      'Root-crushed or seismically shifted clay/Orangeburg main sewer lateral requiring camera scope & trenchless hydro-jet/lining',
      'High municipal water pressure (90+ PSI) from failed hillside Pressure Reducing Valve (PRV)',
      'Seismic earthquake strapping & flexible gas/water connector code upgrade on garage/closet water heaters',
      'Atmospheric-river storm drain, French drain, or hillside sump pump overflow',
      'Automatic seismic gas shut-off valve trip or repipe of aging galvanized supply lines'
    ]),
    regionalDiagnosticQuestions: Object.freeze({
      en: 'Is this a main sewer drain backup, a water heater issue (and does it have seismic earthquake straps), or high water pressure from a hillside regulator?',
      es: '¿Se trata de un bloqueo en el drenaje principal, un problema con el calentador de agua (con correas sísmicas), o alta presión de agua?'
    }),
    photoChecklist: Object.freeze([
      'Photo 1: Exterior main water shut-off & Pressure Reducing Valve (PRV) bell or cleanout cap',
      'Photo 2: Water heater rating plate showing seismic double-strapping & venting',
      'Photo 3: Affected drain, crawlspace access, or hillside sump/French drain area'
    ]),
    avgEmergencyTicketUsd: 2150
  }),

  MOUNTAIN_HIGH_ALTITUDE_FREEZE_HAIL: Object.freeze({
    regionId: 'MOUNTAIN_HIGH_ALTITUDE_FREEZE_HAIL',
    climateZoneCategory: 'ZONE_07_MOUNTAIN_HIGH_ALTITUDE_FREEZE_HAIL',
    displayName: 'Mountain West High-Altitude (5,000-9,000 ft) Deep-Freeze & Hydronic Snow-Melt Profile (Denver / Salt Lake / WY / MT / ID)',
    foundationDefault: 'Deep Full Walkout Basement over Bentonite/Granite Soil (36-60 in Frost Line)',
    heatingPlumbingOverlap: 'High-Altitude Derated Gas Water Heaters, Hydronic Boilers & Glycol Driveway/Roof Snow-Melt Loops',
    waterSourceTypical: 'Cold Snowmelt Municipal Supply or Deep Mountain Rock Wells',
    wastewaterTypical: 'Deep-Bury Sewer Laterals & Mountain Septic Systems',
    topCallTypes: Object.freeze([
      'High-altitude gas water heater or boiler ignition/thermocouple lockout (requiring 4% per 1,000 ft elevation BTU derating)',
      'Sub-zero freeze burst on exterior hose bibbs, garage lines, or hydronic glycol snow-melt loops',
      'Deep basement sump pump or bentonite clay foundation shift sewer belly',
      'Pressure Reducing Valve (PRV) & thermal expansion tank failure from steep mountain municipal pressure zones',
      'Whole-home steam humidifier supply/drain line scale blockage'
    ]),
    regionalDiagnosticQuestions: Object.freeze({
      en: 'Is your property at standard metro elevation or up in the foothills/mountains — and is the issue with a frozen line, a hydronic boiler/snow-melt loop, or a high-altitude gas water heater?',
      es: '¿Su propiedad está en zona metropolitana o en la montaña — y el problema es una tubería congelada, caldera hidrónica o calentador de agua de gran altitud?'
    }),
    photoChecklist: Object.freeze([
      'Photo 1: Basement mechanical room showing water heater/boiler or glycol snow-melt manifold',
      'Photo 2: Equipment rating plate (verifying high-altitude orifice/derating specs)',
      'Photo 3: Main basement water shut-off valve & pressure reducing valve'
    ]),
    avgEmergencyTicketUsd: 1890
  })
});

const DEMOGRAPHIC_TIERS = Object.freeze({
  RURAL_EXURBAN: Object.freeze({
    tierId: 'RURAL_EXURBAN',
    label: 'Rural / Small-Town Market (<50,000 Population)',
    waterSewerDefault: 'Private Drilled/Dug Well + Septic Tank & Leach Field + Propane',
    arrivalWindowDefault: '2-to-4 Hour Extended Drive-Radius Window',
    qualificationPrompt: {
      en: 'Since you are in a rural service area, are you on a private well and septic system, and are there any gate codes or long-driveway access notes for our service truck?',
      es: 'Como se encuentra en una zona rural, ¿cuenta con pozo privado y fosa séptica, y hay algún código de portón o indicación de acceso para nuestro camión?'
    }
  }),
  SUBURBAN_RESIDENTIAL: Object.freeze({
    tierId: 'SUBURBAN_RESIDENTIAL',
    label: 'Suburban Single-Family Market (50,000 - 500,000 Population)',
    waterSewerDefault: 'Municipal Water + City Sewer Lateral',
    arrivalWindowDefault: 'Standard 2-Hour Priority Dispatch Window',
    qualificationPrompt: {
      en: 'Are you the homeowner authorizing the diagnostic visit today, and where is your water heater or main shut-off located?',
      es: '¿Es usted el propietario que autoriza la visita de diagnóstico hoy, y dónde se encuentra su calentador de agua o llave de paso principal?'
    }
  }),
  URBAN_COMMERCIAL_METRO: Object.freeze({
    tierId: 'URBAN_COMMERCIAL_METRO',
    label: 'Dense Urban / Commercial & Multi-Family Metro (>500,000 Population)',
    waterSewerDefault: 'High-Pressure Municipal / Booster System + HOA / Commercial Backflow & Grease Traps',
    arrivalWindowDefault: '90-Minute Metro Express / Building-Coordinated Window',
    qualificationPrompt: {
      en: 'Is this a single-family residence, a multi-unit condo or apartment requiring building water-shutoff coordination, or a commercial facility?',
      es: '¿Se trata de una casa unifamiliar, un condominio o edificio que requiere coordinar el cierre de agua con la administración, o un local comercial?'
    }
  })
});

// The 8 Non-Negotiable Self-Selling Bot Functions (from SalesGPT + LiveKit + Pipecat + DHV Behavioral Audit)
const EIGHT_SELF_SELLING_BOT_FUNCTIONS = Object.freeze([
  {
    id: 'FN_01_ROLEPLAY_AUDITION',
    name: '45-Second Live Roleplay Audition ("The Medium Is the Proof")',
    description: 'Lets the contractor roleplay as a panicked homeowner with a burst pipe or water heater failure in real time before pitching.'
  },
  {
    id: 'FN_02_MID_CALL_PHONE_BUZZ',
    name: 'Sub-3-Second Mid-Call SMS & Live Mobile Job Dossier',
    description: 'Buzzes the buyer\'s phone mid-call with a live link showing their extracted ticket, regional photo checklist, and ROI calculator.'
  },
  {
    id: 'FN_03_REGIONAL_DEMOGRAPHIC_FLUENCY',
    name: 'Hyper-Local Regional & Demographic Trade Fluency (Maine vs. Dallas)',
    description: 'Automatically adapts call taxonomy by area code/state (Maine basements/boilers/wells vs. Dallas clay slab leaks/attic water heaters) and market size.'
  },
  {
    id: 'FN_04_PRE_DISPATCH_VISUAL_TRIAGE',
    name: 'Pre-Dispatch Photo + Equipment Data-Plate Capture',
    description: 'Captures leak photos, water heater/boiler serial & gallon rating plates, and shutoff valve photos before rolling a $150/hr truck.'
  },
  {
    id: 'FN_05_QUOTE_AND_POST_JOB_LIFECYCLE',
    name: 'Automated Quote Follow-Up (Day 1/3/7) + 24h Post-Job Check + 5-Star Review',
    description: 'Recovers 15-30% of unclosed quotes via SMS, verifies post-job dryness at 24h, and routes 4-5 star replies to Google Business reviews.'
  },
  {
    id: 'FN_06_AUTHORITY_AND_FEE_GUARD',
    name: 'Homeowner Authority Verification & Diagnostic Fee Framing',
    description: 'Separates homeowners from tenants needing landlord sign-off and frames the $89-$129 diagnostic fee waiver cleanly.'
  },
  {
    id: 'FN_07_UNIT_ECONOMICS_ROI_CLOSER',
    name: 'Single-Saved-Job Unit Economics Reframing ($100/mo Founding Lock)',
    description: 'Anchors pricing to 1 saved emergency slab leak, boiler, or water heater job ($950-$3,200) + 14-day $0 Risk-Free Pilot.'
  },
  {
    id: 'FN_08_ZERO_IT_STAR72_ONBOARDING',
    name: '3-Minute *72/*71 Carrier Forwarding & Private NotebookLM SOT Isolation',
    description: 'Proves zero-IT setup on AT&T/Verizon/T-Mobile/Spectrum and compiles the shop\'s custom rules into an isolated Private NotebookLM SOT.'
  }
]);

function extractAreaCode(phone) {
  if (!phone) return '';
  const digits = String(phone).replace(/\D/g, '');
  if (digits.length === 10) return digits.slice(0, 3);
  if (digits.length === 11 && digits.startsWith('1')) return digits.slice(1, 4);
  return '';
}

const REGION_ID_TO_SEVEN_ZONE_CATEGORY = Object.freeze({
  NORTHEAST_FREEZE_BASEMENT: 'ZONE_01_NORTHEAST_UPPER_MIDWEST_DEEP_FREEZE',
  MIDWEST_RADON_SUMP_SEWER: 'ZONE_01_NORTHEAST_UPPER_MIDWEST_DEEP_FREEZE',
  SOUTH_CLAY_SLAB: 'ZONE_02_SOUTH_CENTRAL_EXPANSIVE_CLAY_HAIL_PLAINS',
  COASTAL_HIGH_WATER_TABLE: 'ZONE_03_GULF_ATLANTIC_SUBTROPICAL_COASTAL',
  TRANSITION_KARST_OHIO_VALLEY: 'ZONE_04_TRANSITION_KARST_OHIO_VALLEY',
  ARID_HARD_WATER_CALICHE: 'ZONE_05_SOUTHWEST_ARID_DESERT_HARDWATER',
  PACIFIC_SEISMIC_WILDFIRE_MARINE: 'ZONE_06_PACIFIC_SEISMIC_WILDFIRE_MARINE',
  MOUNTAIN_HIGH_ALTITUDE_FREEZE_HAIL: 'ZONE_07_MOUNTAIN_HIGH_ALTITUDE_FREEZE_HAIL'
});

function detectSpokenPropertyLocationOverride(options = {}) {
  const locationText = `${options.serviceAddress || ''} ${options.lossLocation || ''} ${options.city || ''} ${options.zipCode || ''}`.trim();
  if (!locationText) return null;
  if (/\b(houston|galveston|katy|pearland|sugar land|baytown|pasadena|the woodlands|corpus christi|beaumont|770\d\d|773\d\d|774\d\d|775\d\d)\b/i.test(locationText)) {
    return { state: 'TX', regionId: 'COASTAL_HIGH_WATER_TABLE', city: 'Houston, TX', subStateMetro: 'HOUSTON_GULF_COAST' };
  }
  if (/\b(dallas|fort worth|plano|frisco|arlington|irving|mckinney|denton|dfw|750\d\d|752\d\d|760\d\d|761\d\d)\b/i.test(locationText)) {
    return { state: 'TX', regionId: 'SOUTH_CLAY_SLAB', city: 'Dallas, TX', subStateMetro: 'DALLAS_NORTH_TX_BLACKLAND_PRAIRIE' };
  }
  if (/\b(el paso|midland|odessa|799\d\d|797\d\d)\b/i.test(locationText)) {
    return { state: 'TX', regionId: 'ARID_HARD_WATER_CALICHE', city: 'El Paso, TX', subStateMetro: 'WEST_TX_CHIHUAHUAN_DESERT' };
  }
  if (/\b(louisville|lexington|bowling green|covington|paducah|kentucky|\bky\b|402\d\d|405\d\d)\b/i.test(locationText)) {
    return { state: 'KY', regionId: 'TRANSITION_KARST_OHIO_VALLEY', city: 'Louisville, KY', subStateMetro: 'KENTUCKY_KARST_TRANSITION_4A' };
  }
  if (/\b(phoenix|scottsdale|tempe|mesa|tucson|las vegas|henderson|albuquerque|850\d\d|852\d\d|891\d\d)\b/i.test(locationText)) {
    const isNv = /\b(las vegas|henderson|891\d\d)\b/i.test(locationText);
    return { state: isNv ? 'NV' : 'AZ', regionId: 'ARID_HARD_WATER_CALICHE', city: isNv ? 'Las Vegas, NV' : 'Phoenix, AZ', subStateMetro: 'SOUTHWEST_DESERT_CALICHE' };
  }
  if (/\b(portland,\s*me|bangor|augusta|lewiston|maine|041\d\d)\b/i.test(locationText)) {
    return { state: 'ME', regionId: 'NORTHEAST_FREEZE_BASEMENT', city: 'Portland, ME', subStateMetro: 'NEW_ENGLAND_DEEP_FREEZE' };
  }
  if (/\b(denver|boulder|colorado springs|fort collins|salt lake city|provo|boise|cheyenne|billings|802\d\d|841\d\d)\b/i.test(locationText)) {
    const isUt = /\b(salt lake|provo|841\d\d)\b/i.test(locationText);
    return { state: isUt ? 'UT' : 'CO', regionId: 'MOUNTAIN_HIGH_ALTITUDE_FREEZE_HAIL', city: isUt ? 'Salt Lake City, UT' : 'Denver, CO', subStateMetro: 'ROCKY_MOUNTAIN_HIGH_ALTITUDE' };
  }
  if (/\b(los angeles|san francisco|san diego|san jose|sacramento|oakland|seattle|portland,\s*or|900\d\d|941\d\d|921\d\d|981\d\d|972\d\d)\b/i.test(locationText) || (/\bportland\b/i.test(locationText) && String(options.state || '').toUpperCase() !== 'ME' && String(options.areaCode || '') !== '207')) {
    const isWa = /\b(seattle|981\d\d)\b/i.test(locationText);
    const isOr = /\b(portland|972\d\d)\b/i.test(locationText);
    const st = isWa ? 'WA' : (isOr ? 'OR' : 'CA');
    return { state: st, regionId: 'PACIFIC_SEISMIC_WILDFIRE_MARINE', city: isWa ? 'Seattle, WA' : (isOr ? 'Portland, OR' : 'Los Angeles, CA'), subStateMetro: 'PACIFIC_COAST_SEISMIC_WILDFIRE' };
  }
  if (/\b(miami|fort lauderdale|tampa|orlando|jacksonville|331\d\d|333\d\d)\b/i.test(locationText)) {
    return { state: 'FL', regionId: 'COASTAL_HIGH_WATER_TABLE', city: 'Fort Lauderdale, FL', subStateMetro: 'SOUTH_FLORIDA_COASTAL' };
  }
  return null;
}

/**
 * 1. Resolve Regional Climate/Geology & Demographic Plumbing Profile (3-Layer Decision Engine)
 *    Layer 1: Sub-State Area Code (NPA) / State Lookup (separating Houston 713 vs Dallas 214 vs El Paso 915)
 *    Layer 2: Spoken Property / Service / Loss Location Override (City / ZIP / Address overrides mobile area code)
 *    Layer 3: Live NOAA Weather & Catastrophe Alert Overlay
 */
function resolveRegionalPlumbingProfile(options = {}) {
  const areaCode = String(options.areaCode || extractAreaCode(options.fromNumber) || '').trim();
  const spokenOverride = detectSpokenPropertyLocationOverride(options);

  let rawState = String(
    (spokenOverride && spokenOverride.state) ||
    options.state ||
    AREA_CODE_TO_STATE[areaCode] ||
    'TX'
  ).toUpperCase().trim();

  let regionId = (spokenOverride && spokenOverride.regionId) ||
    SUB_STATE_AREA_CODE_TO_REGION_ID[areaCode] ||
    STATE_TO_REGION_ID[rawState] ||
    'SOUTH_CLAY_SLAB';

  const resolutionLayer = spokenOverride
    ? 'LAYER_2_SPOKEN_PROPERTY_LOCATION_OVERRIDE'
    : (SUB_STATE_AREA_CODE_TO_REGION_ID[areaCode] ? 'LAYER_1_SUB_STATE_AREA_CODE_METRO' : 'LAYER_1_AREA_CODE_OR_STATE');

  const region = REGIONAL_PLUMBING_PROFILES[regionId] || REGIONAL_PLUMBING_PROFILES.SOUTH_CLAY_SLAB;
  const climateZoneCategory = REGION_ID_TO_SEVEN_ZONE_CATEGORY[region.regionId] || 'ZONE_02_SOUTH_CENTRAL_EXPANSIVE_CLAY_HAIL_PLAINS';

  let demographicTierId = String(options.demographicTier || '').toUpperCase().trim();
  const pop = Number(options.populationEstimate || 0);
  if (!DEMOGRAPHIC_TIERS[demographicTierId]) {
    if (pop > 0 && pop < 50000) {
      demographicTierId = 'RURAL_EXURBAN';
    } else if (pop > 500000) {
      demographicTierId = 'URBAN_COMMERCIAL_METRO';
    } else if (rawState === 'ME' && !options.city && !spokenOverride) {
      demographicTierId = 'RURAL_EXURBAN';
    } else {
      demographicTierId = 'SUBURBAN_RESIDENTIAL';
    }
  }
  const demographic = DEMOGRAPHIC_TIERS[demographicTierId];

  const resolvedCity = options.city ||
    (spokenOverride && spokenOverride.city) ||
    AREA_CODE_DEFAULT_CITY[areaCode] ||
    (rawState === 'ME' ? 'Portland, ME' : (rawState === 'KY' ? 'Louisville, KY' : 'Dallas, TX'));

  // Layer 3: Real-Time NOAA Weather Overlay
  let weatherOverlay = null;
  const tempF = options.ambientTempF !== undefined ? Number(options.ambientTempF) : null;
  const alertText = String(options.liveWeatherAlert || '').trim();
  if ((tempF !== null && tempF <= 28) || /freeze|blizzard|ice storm|polar vortex/i.test(alertText)) {
    weatherOverlay = {
      layer: 'LAYER_3_NOAA_LIVE_WEATHER_OVERLAY',
      condition: 'ACTIVE_FREEZE_EMERGENCY',
      triageInjection: 'URGENT NOAA FREEZE OVERLAY: Prioritize burst-pipe main shut-off location and unheated attic/crawlspace/exterior wall freeze checks immediately.'
    };
  } else if (/hurricane|tropical storm|storm surge|flash flood/i.test(alertText)) {
    weatherOverlay = {
      layer: 'LAYER_3_NOAA_LIVE_WEATHER_OVERLAY',
      condition: 'ACTIVE_TROPICAL_FLOOD_SURGE',
      triageInjection: 'URGENT NOAA STORM/FLOOD OVERLAY: Prioritize backwater valve, storm-surge cleanout, generator transfer switch, and wind-vs-rising-water safety.'
    };
  }

  return {
    state: rawState,
    areaCode: areaCode || (rawState === 'ME' ? '207' : (rawState === 'KY' ? '502' : '214')),
    city: resolvedCity,
    regionId: region.regionId,
    climateZoneCategory,
    resolutionLayer,
    subStateMetro: (spokenOverride && spokenOverride.subStateMetro) || (regionId === 'COASTAL_HIGH_WATER_TABLE' && rawState === 'TX' ? 'HOUSTON_GULF_COAST' : null),
    weatherOverlay,
    regionDisplayName: region.displayName,
    foundationDefault: region.foundationDefault,
    heatingPlumbingOverlap: region.heatingPlumbingOverlap,
    waterSourceTypical: demographicTierId === 'RURAL_EXURBAN' ? 'Private Drilled/Dug Well + Pressure Tank' : region.waterSourceTypical,
    wastewaterTypical: demographicTierId === 'RURAL_EXURBAN' ? 'On-Site Septic Tank & Leach Field' : region.wastewaterTypical,
    topCallTypes: region.topCallTypes,
    regionalDiagnosticQuestions: region.regionalDiagnosticQuestions,
    photoChecklist: region.photoChecklist,
    avgEmergencyTicketUsd: region.avgEmergencyTicketUsd,
    demographicTier: demographic
  };
}

/**
 * 2. Stage 1: Build Pre-Dispatch Visual Photo & Job Detail Packet
 */
function buildPreDispatchVisualJobPacket(options = {}) {
  const profile = options.regionProfile || resolveRegionalPlumbingProfile(options);
  const lang = String(options.language || 'en').toLowerCase().startsWith('es') ? 'es' : 'en';
  const callerName = options.callerName || 'Homeowner';
  const serviceAddress = options.serviceAddress || profile.city;
  const issueType = options.issueType || profile.topCallTypes[0];
  const uploadUrl = options.uploadUrl || `https://portal.agentangel.io/upload-job-photos?state=${profile.state}`;

  const smsPrompt = lang === 'es'
    ? `Hola ${callerName}, para que nuestro técnico llegue preparado a ${serviceAddress} con las piezas exactas, por favor suba 2 o 3 fotos rápidas aquí: ${uploadUrl} (1: Área de la fuga o problema, 2: Etiqueta de serie/capacidad del calentador o caldera, 3: Llave de paso principal).`
    : `Hi ${callerName}, so our master technician arrives at ${serviceAddress} with the exact parts on the truck, please tap here to snap 2-3 quick photos: ${uploadUrl} (1: Problem/leak area, 2: Water heater/boiler serial & gallon data plate, 3: Main shutoff valve).`;

  return {
    stage: 'STAGE_1_PRE_DISPATCH_VISUAL_PACKET',
    state: profile.state,
    regionId: profile.regionId,
    demographicTier: profile.demographicTier.tierId,
    callerName,
    serviceAddress,
    issueType,
    uploadUrl,
    requiredPhotos: profile.photoChecklist,
    regionalDiagnosticQuestion: profile.regionalDiagnosticQuestions[lang],
    demographicQualificationQuestion: profile.demographicTier.qualificationPrompt[lang],
    smsPrompt,
    techPrepNotes: [
      `Foundation / Access: ${profile.foundationDefault}`,
      `Water / Sewer Infrastructure: ${profile.waterSourceTypical} · ${profile.wastewaterTypical}`,
      `Arrival Window Policy: ${profile.demographicTier.arrivalWindowDefault}`
    ]
  };
}

/**
 * 3. Stage 2: Automated Unclosed Quote / Estimate Follow-Up Sequence (Day 1, Day 3, Day 7)
 */
function createQuoteFollowUpSequence(options = {}) {
  const quoteId = options.quoteId || ('QTE-PLB-' + Date.now());
  const customerName = options.customerName || 'Valued Homeowner';
  const shopName = options.shopName || 'Lone Star Plumbing';
  const city = options.city || 'Dallas';
  const jobType = options.jobType || '50-Gallon Water Heater Replacement';
  const amountUsd = Number(options.amountUsd || 1850);
  const quoteUrl = options.quoteUrl || `https://portal.agentangel.io/quote/${encodeURIComponent(quoteId)}`;

  return {
    stage: 'STAGE_2_UNCLOSED_QUOTE_FOLLOWUP',
    quoteId,
    customerName,
    shopName,
    city,
    jobType,
    amountUsd,
    quoteUrl,
    expectedRecoveryLiftPct: '15-30%',
    touches: [
      {
        day: 1,
        delayHours: 1,
        channel: 'SMS',
        status: 'SCHEDULED',
        messageEn: `Hi ${customerName}, here is your itemized Good/Better/Best estimate from ${shopName} for your ${jobType} ($${amountUsd.toLocaleString()}): ${quoteUrl}. Tap the link to approve in 1 click or reply here with any questions!`,
        messageEs: `Hola ${customerName}, aquí tiene su presupuesto detallado de ${shopName} para ${jobType} ($${amountUsd.toLocaleString()}): ${quoteUrl}. ¡Toque el enlace para aprobar con 1 clic o responda por aquí si tiene alguna duda!`
      },
      {
        day: 3,
        delayHours: 48,
        channel: 'SMS',
        status: 'SCHEDULED',
        messageEn: `Hi ${customerName}, just checking in from ${shopName} on the ${jobType} estimate we prepared for you. Did you have any questions about the warranty or parts, or would you like to see our 0%-down monthly payment options?`,
        messageEs: `Hola ${customerName}, le saludamos de ${shopName} respecto al presupuesto para ${jobType}. ¿Tiene alguna pregunta sobre la garantía o le gustaría ver nuestras opciones de pagos mensuales?`
      },
      {
        day: 7,
        delayHours: 144,
        channel: 'SMS',
        status: 'SCHEDULED',
        messageEn: `Hi ${customerName}, ${shopName} has a master technician scheduled in ${city} this week. If you'd like to get your ${jobType} taken care of before it becomes an emergency, reply BOOK and we will waive the standard $89 dispatch fee and lock in your quote price.`,
        messageEs: `Hola ${customerName}, ${shopName} tendrá un técnico maestro en ${city} esta semana. Si desea programar su ${jobType}, responda RESERVAR y bonificaremos el cargo de diagnóstico de $89.`
      }
    ]
  };
}

function evaluateQuoteCustomerReply(options = {}) {
  const reply = String(options.replyText || '').trim();
  const lower = reply.toLowerCase();
  const sequence = options.sequence || createQuoteFollowUpSequence(options);

  if (/\b(book|approve|yes|let'?s do it|schedule|thursday|friday|monday|tomorrow|reservar|aprobar|s[íi])\b/i.test(lower)) {
    return {
      action: 'QUOTE_ACCEPTED_BOOK_JOB',
      quoteId: sequence.quoteId,
      status: 'CONVERTED_TO_BOOKED_JOB',
      revenueRecoveredUsd: sequence.amountUsd,
      autoReplyEn: `Awesome, ${sequence.customerName}! I have locked in your quote #${sequence.quoteId} ($${sequence.amountUsd.toLocaleString()}) with the dispatch fee waived and alerted ${sequence.shopName} dispatch to confirm your exact arrival window.`,
      autoReplyEs: `¡Excelente, ${sequence.customerName}! He confirmado su presupuesto #${sequence.quoteId} ($${sequence.amountUsd.toLocaleString()}) y notifiqué al equipo de despacho de ${sequence.shopName} para confirmar su horario.`
    };
  }

  if (/\b(finance|financing|monthly|payment|payments|cost|cheaper|options|pagos|mensual|financiamiento)\b/i.test(lower)) {
    const monthlyEst = Math.max(39, Math.round(sequence.amountUsd / 24));
    return {
      action: 'SEND_FINANCING_AND_GOOD_BETTER_BEST_OPTIONS',
      quoteId: sequence.quoteId,
      status: 'FINANCING_LINK_SENT',
      autoReplyEn: `Absolutely, ${sequence.customerName} — ${sequence.shopName} offers 0%-down monthly payment plans starting around $${monthlyEst}/month, plus Good/Better/Best repair vs. replacement tiers at ${sequence.quoteUrl}. Would you like our estimator to give you a quick 2-minute call to walk through the options?`,
      autoReplyEs: `Por supuesto, ${sequence.customerName} — ${sequence.shopName} ofrece planes de pagos mensuales desde aproximadamente $${monthlyEst}/mes en ${sequence.quoteUrl}. ¿Le gustaría que nuestro especialista le llame 2 minutos para explicarle las opciones?`
    };
  }

  return {
    action: 'ROUTE_QUESTION_TO_ESTIMATOR',
    quoteId: sequence.quoteId,
    status: 'ESTIMATOR_QA_FLAGGED',
    autoReplyEn: `Great question, ${sequence.customerName}. I've flagged your note for our lead technician at ${sequence.shopName} so they can text or call you right back with the exact answer.`,
    autoReplyEs: `Excelente pregunta, ${sequence.customerName}. He enviado su mensaje a nuestro técnico principal en ${sequence.shopName} para responderle de inmediato.`
  };
}

/**
 * 4. Stage 3 & Stage 4: 24-Hour Post-Job / Post-Loss Quality Check-In + Sentiment-Gated 5-Star Google Review Engine
 */
function evaluatePostJobFollowUpAndReview(options = {}) {
  const jobId = options.jobId || ('JOB-PLB-' + Date.now());
  const customerName = options.customerName || 'Valued Homeowner';
  const shopName = options.shopName || 'Lone Star Plumbing';
  const techName = options.techName || 'Master Tech Mike';
  const city = options.city || 'Dallas';
  const jobType = options.jobType || 'Plumbing Repair';
  const googleReviewUrl = options.googleReviewUrl || `https://g.page/r/${shopName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}/review`;

  const postJobCheckInSms = {
    stage: 'STAGE_3_POST_JOB_24H_CHECKIN',
    triggerDelayHours: 24,
    messageEn: `Hi ${customerName}, this is ${shopName} checking in 24 hours after your ${jobType} with ${techName}. Is the repair completely dry, holding pressure, and working 100% to your satisfaction? Reply GREAT (or 5) if everything is perfect, or let us know if anything needs a second look.`,
    messageEs: `Hola ${customerName}, le saludamos de ${shopName} a 24 horas de su servicio de ${jobType} con ${techName}. ¿Todo quedó completamente seco, con buena presión y funcionando al 100%? Responda EXCELENTE (o 5) si todo está perfecto, o avísenos si algo requiere revisión.`
  };

  const reply = String(options.customerReplyText || '').trim();
  const rating = Number(options.starRating || 0);
  const hasNegativeCue = /\b(leak|leaking|drip|dripping|still broken|not working|cold water|no hot water|mess|late|overcharged|unhappy|bad|1|2|3|sigue goteando|fuga|mal)\b/i.test(reply);
  const hasPositiveCue = (rating >= 4) || (!hasNegativeCue && /\b(great|good|awesome|perfect|dry|fixed|happy|thank|thanks|5|4|yes|excelente|perfecto|bien|gracias)\b/i.test(reply));

  if (hasNegativeCue || (rating > 0 && rating <= 3)) {
    return {
      jobId,
      postJobCheckInSms,
      stage4Outcome: 'PRIVATE_OWNER_VIP_ESCALATION_AND_WARRANTY_CHECK',
      publicReviewLinkSent: false,
      ownerAlertDispatched: true,
      warrantyTicketCreated: true,
      customerFollowUpEn: `Thank you for letting us know, ${customerName}. At ${shopName}, we stand 100% behind our work. I have immediately alerted our owner and priority dispatch desk so ${techName} or a senior supervisor can reach out and make this right today at zero additional diagnostic charge.`,
      customerFollowUpEs: `Gracias por avisarnos, ${customerName}. En ${shopName} respaldamos nuestro trabajo al 100%. He enviado una alerta prioritaria a nuestro propietario para comunicarnos hoy mismo y resolverlo sin cargo adicional.`
    };
  }

  if (hasPositiveCue) {
    return {
      jobId,
      postJobCheckInSms,
      stage4Outcome: 'FIVE_STAR_GOOGLE_REVIEW_AND_REFERRAL_INVITE',
      publicReviewLinkSent: true,
      googleReviewUrl,
      ownerAlertDispatched: false,
      warrantyTicketCreated: false,
      customerFollowUpEn: `We're so glad everything is dry and running smoothly, ${customerName}! Word-of-mouth helps local families in ${city} find an honest plumber, and ${techName} gets a bonus whenever he's mentioned by name. Would you mind taking 20 seconds to leave a quick Google review here? ${googleReviewUrl}`,
      customerFollowUpEs: `¡Qué gusto saber que todo quedó perfecto, ${customerName}! Las reseñas ayudan a las familias de ${city} a encontrar un plomero de confianza y ${techName} recibe un bono cuando lo mencionan por su nombre. ¿Nos ayudaría con una breve reseña de 20 segundos en Google aquí? ${googleReviewUrl}`
    };
  }

  return {
    jobId,
    postJobCheckInSms,
    stage4Outcome: 'AWAITING_HOMEOWNER_24H_REPLY',
    publicReviewLinkSent: false,
    ownerAlertDispatched: false
  };
}

/**
 * 5. Self-Selling Sales Bot Evaluator (8 Non-Negotiable Functions + Regional & Lifecycle Q&A)
 */
function evaluateSelfSellingBotTurn(options = {}) {
  const text = String(options.utterance || '').trim();
  const lower = text.toLowerCase();
  const lang = String(options.language || 'en').toLowerCase().startsWith('es') ? 'es' : 'en';
  const profile = resolveRegionalPlumbingProfile(options);

  // Check if buyer asks about Maine vs. Dallas / regional call differences
  if (/\b(maine|dallas|texas|region|regional|climate|freeze|frozen|boiler|slab leak|well|septic|different.*area|different.*state|know my market)\b/i.test(lower)) {
    const ne = REGIONAL_PLUMBING_PROFILES.NORTHEAST_FREEZE_BASEMENT;
    const tx = REGIONAL_PLUMBING_PROFILES.SOUTH_CLAY_SLAB;
    const spoken = lang === 'es'
      ? `Excelente punto. La plomería cambia radicalmente según la región y el tamaño del mercado. Por ejemplo, en Maine (código 207) configuramos el bot para sótanos, calderas hidrónicas sin calefacción, tuberías congeladas, bombas sumidero, pozos privados y fosas sépticas. En cambio, en Dallas, Texas (214 y 469) el bot prioriza fugas bajo losa de concreto por arcilla expansiva, calentadores de agua en el ático con riesgo al techo y raíces en drenajes de hierro fundido. Para su mercado en ${profile.city}, activamos automáticamente el perfil ${profile.regionDisplayName}.`
      : `Spot-on question — plumbing call types change completely by climate, geology, and town size. In Maine, our Northeast profile triages full basements, hydronic oil and gas boiler lockouts, frozen exterior pipes, sump pumps, private well pressure tanks, and septic leach fields. In Dallas, Texas, our South Clay-Slab profile triages under-slab leaks from shifting clay soil, attic water heater drain pans before they collapse a ceiling, PRV pressure blowouts, and oak-root sewer intrusions. For your market in ${profile.city}, we automatically load the ${profile.regionDisplayName} and tailor the questions to ${profile.demographicTier.label}.`;
    return {
      matchedFunction: 'FN_03_REGIONAL_DEMOGRAPHIC_FLUENCY',
      activeProfile: profile,
      comparisonProfiles: { maine: ne, dallas: tx },
      spokenResponse: spoken
    };
  }

  // Check if buyer asks about photos, job details, quote follow-up, or post-job reviews
  if (/\b(photo|photos|picture|images?|quote|quotes|estimate|follow[- ]?up|review|reviews|google review|after the job|post[- ]?loss|post[- ]?job)\b/i.test(lower)) {
    const spoken = lang === 'es'
      ? `Cubrimos las cuatro etapas completas del trabajo para que no pierda ingresos: Primero, durante la llamada enviamos un enlace por SMS para que el cliente tome fotos de la fuga, la etiqueta de serie del calentador o caldera y la llave de paso antes de enviar el camión. Segundo, damos seguimiento automático por SMS en los días 1, 3 y 7 a los presupuestos pendientes para recuperar entre el 15 y 30 por ciento de las cotizaciones. Tercero, a las 24 horas de terminado el trabajo confirmamos por SMS que la reparación esté seca y sin fugas. Y cuarto, cuando el cliente responde que todo quedó excelente, le enviamos el enlace directo para dejar una reseña de 5 estrellas en Google.`
      : `We automate all four stages of the job lifecycle so you capture every dollar: Stage 1, mid-call we text the homeowner a 1-tap camera link to snap photos of the leak, the water heater or boiler serial data plate, and the main shutoff valve before your tech rolls a truck. Stage 2, when you send an estimate that doesn't close on the spot, we run automated Day 1, Day 3, and Day 7 SMS quote follow-ups that recover 15 to 30 percent of unclosed quotes. Stage 3, 24 hours after the job is completed, we text the homeowner to verify the repair is completely dry and holding pressure. And Stage 4, once they confirm they're happy, we automatically send your 1-tap Google Business review link — or if anything needs attention, we route it privately to you first so a complaint never hits Google.`;
    return {
      matchedFunction: 'FN_05_QUOTE_AND_POST_JOB_LIFECYCLE',
      activeProfile: profile,
      spokenResponse: spoken
    };
  }

  // Default: Full 8-Function Self-Selling Overview + Audition Invite
  const spoken = lang === 'es'
    ? `Para su negocio en ${profile.city}, Agent Angel responde en el primer timbre 24/7 con el perfil ${profile.regionDisplayName}, solicita fotos de la fuga y de la placa del equipo por SMS, da seguimiento automático a sus presupuestos en los días 1, 3 y 7, y solicita reseñas de 5 estrellas en Google a las 24 horas de terminar el trabajo. Un solo trabajo de emergencia capturado de $${profile.avgEmergencyTicketUsd} paga más de un año completo. ¿Quiere hacer una prueba de 45 segundos ahora mismo fingiendo ser un cliente con una emergencia en ${profile.city}?`
    : `For your shop in ${profile.city}, Agent Angel answers on Ring 1 24/7 using our ${profile.regionDisplayName}, texts the homeowner mid-call for photos of the leak and equipment data plate, follows up automatically on unclosed quotes on Days 1, 3, and 7, and triggers a 24-hour post-job quality check and 5-star Google review request. One captured $${profile.avgEmergencyTicketUsd} emergency job pays for over a full year of your $100-a-month founding plan, starting with a 14-day $0 Risk-Free Pilot. Would you like to run a 45-second live audition right now where you pretend to be a homeowner in ${profile.city}?`;

  return {
    matchedFunction: 'FN_01_ROLEPLAY_AUDITION',
    activeProfile: profile,
    eightFunctions: EIGHT_SELF_SELLING_BOT_FUNCTIONS,
    spokenResponse: spoken
  };
}

module.exports = {
  AREA_CODE_TO_STATE,
  SUB_STATE_AREA_CODE_TO_REGION_ID,
  STATE_TO_REGION_ID,
  REGION_ID_TO_SEVEN_ZONE_CATEGORY,
  REGIONAL_PLUMBING_PROFILES,
  DEMOGRAPHIC_TIERS,
  EIGHT_SELF_SELLING_BOT_FUNCTIONS,
  detectSpokenPropertyLocationOverride,
  resolveRegionalPlumbingProfile,
  buildPreDispatchVisualJobPacket,
  createQuoteFollowUpSequence,
  evaluateQuoteCustomerReply,
  evaluatePostJobFollowUpAndReview,
  evaluateSelfSellingBotTurn
};
