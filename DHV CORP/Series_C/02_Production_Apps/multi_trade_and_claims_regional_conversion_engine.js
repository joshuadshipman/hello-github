'use strict';

/**
 * multi_trade_and_claims_regional_conversion_engine.js
 * ============================================================================
 * Production Engine for:
 *   1. The 7-Zone US Geo-Climate, Ocean/Coastal, & Geology Taxonomy
 *      (Covering all 50 states + Sub-State Metro Splits:
 *       - Zone 1: Northeast & Upper Midwest Deep-Freeze Basement/Boiler [ME 207, MA, NY, IL 312, MN 612]
 *       - Zone 2: South-Central Expansive-Clay Slab & Hail Alley [Dallas/DFW 214/469/817, OKC 405]
 *       - Zone 3: Gulf & Subtropical Atlantic Coastal / Hurricane / High Water Table [Houston TX 713/281/832 vs. Miami/FL 305/754]
 *       - Zone 4: Transition Zone 4A — Karst Limestone, Basement Sump & Dual-Fuel Hybrid [Kentucky 502/859, TN, Southern OH/MO/VA/NC]
 *       - Zone 5: Southwest Arid Desert, 115°F+ Dry Heat & Extreme Hard-Water Caliche [Phoenix 602, Vegas 702, El Paso TX 915]
 *       - Zone 6: Pacific Coast Seismic, Wildfire WUI & Atmospheric-River Marine [LA 213, SF 415, San Diego 619, Portland 503, Seattle 206]
 *       - Zone 7: Mountain West High-Altitude (5,000-9,000 ft) Freeze, Hail & Combustion Derating [Denver 303, SLC 801, WY, MT, ID])
 *   2. The 3-Layer Runtime Geo-Climate Decision Engine:
 *      - Layer 1: Sub-State Area Code (NPA) / Tenant DID (<1ms on Turn 0)
 *      - Layer 2: Spoken Property / Service / Loss Location Override (City, ZIP, or Street Address overrides mobile area code)
 *      - Layer 3: Real-Time NOAA Weather & Catastrophe Alert Overlay
 *   3. Claims Demo-to-Meeting Conversion & Hybrid Human/AI Meeting #1 Architecture
 *      (Call #1 Autonomous Phone Audition [4 Micro-Close Qs] -> Async Pre-Meeting Setup [8 Scoping Qs] ->
 *       Meeting #1 Human-Led Executive Walkthrough [80% Human Principal Architect + 20% Live Custom Sandbox])
 *   4. The 4-Pillar Sales Team Knowledge, Action & Process Enforcer for the 8 Self-Selling Functions (FN_01..FN_08)
 *      (Pillar A: Pre-Call Knowledge Dossier -> Pillar B: In-Call State Machine Checklist ->
 *       Pillar C: Post-Call Automatic Gap-Fill Drip -> Pillar D: AxiSales 8/8 QA Scorecard & CRM Stage-Gate)
 * ============================================================================
 */

const plumbingRegionalEngine = require('./plumbing_regional_and_lifecycle_sales_engine');

const SEVEN_US_CLIMATE_ZONES = Object.freeze({
  ZONE_01_NORTHEAST_UPPER_MIDWEST_DEEP_FREEZE: Object.freeze({
    zoneId: 'ZONE_01_NORTHEAST_UPPER_MIDWEST_DEEP_FREEZE',
    ieccZones: '5A / 6A / 7 (Cold & Very Cold Humid)',
    representativeMarkets: 'Maine (207), Boston (617), Upstate NY (518/716), Chicago (312), Minneapolis (612), Detroit (313)',
    oceanCoastalInfluence: 'North Atlantic Nor\'easter / Great Lakes Lake-Effect Snow',
    geologyAndFoundation: 'Deep Frost Line (48-60 in), Full Basements, Granite/Glacial Till, Rural Wells & Septic'
  }),
  ZONE_02_SOUTH_CENTRAL_EXPANSIVE_CLAY_HAIL_PLAINS: Object.freeze({
    zoneId: 'ZONE_02_SOUTH_CENTRAL_EXPANSIVE_CLAY_HAIL_PLAINS',
    ieccZones: '3A (Warm-Humid Inland Plains)',
    representativeMarkets: 'Dallas / Fort Worth (214/469/972/817), Austin (512), San Antonio (210), Oklahoma City (405), Wichita (316)',
    oceanCoastalInfluence: 'Inland Continental Plains (Severe Convective Updrafts / Hail Alley + Blue-Norther Freeze Snaps)',
    geologyAndFoundation: 'Slab-on-Grade over Highly Expansive Blackland Prairie Montmorillonite Clay'
  }),
  ZONE_03_GULF_ATLANTIC_SUBTROPICAL_COASTAL: Object.freeze({
    zoneId: 'ZONE_03_GULF_ATLANTIC_SUBTROPICAL_COASTAL',
    ieccZones: '1A / 2A (Hot-Humid Subtropical Gulf & Atlantic Coast)',
    representativeMarkets: 'Houston / Galveston TX (713/281/832/346/409), New Orleans (504), Miami / Ft. Lauderdale / Tampa (305/754/954/813), Charleston (843)',
    oceanCoastalInfluence: 'Gulf of Mexico & Atlantic Hurricane / Storm Surge / 85%+ Relative Humidity / Salt-Air Corrosion',
    geologyAndFoundation: 'Monolithic Slab or Coastal Pier over High Sandy/Gumbo-Clay Water Table & Bayou Floodplains'
  }),
  ZONE_04_TRANSITION_KARST_OHIO_VALLEY: Object.freeze({
    zoneId: 'ZONE_04_TRANSITION_KARST_OHIO_VALLEY',
    ieccZones: '4A (Mixed-Humid 4-Season Transition Belt)',
    representativeMarkets: 'Kentucky (502 Louisville / 859 Lexington / 270 / 606), Nashville/TN (615), Cincinnati (513), St. Louis/MO (314), WV (304), VA (804), NC Piedmont (704/919)',
    oceanCoastalInfluence: 'Inland Ohio & Tennessee River Valley (Gulf Moisture Colliding with Polar Jet Stream -> Tornadoes, Hail & Freezing-Rain Ice Storms)',
    geologyAndFoundation: 'Walkout Basements & Vented Crawlspaces over Soluble Karst Limestone Bedrock (Sump Pumps + Hard Limestone Water)'
  }),
  ZONE_05_SOUTHWEST_ARID_DESERT_HARDWATER: Object.freeze({
    zoneId: 'ZONE_05_SOUTHWEST_ARID_DESERT_HARDWATER',
    ieccZones: '2B / 3B (Hot-Dry Arid Desert)',
    representativeMarkets: 'Phoenix / Scottsdale / Tucson (602/480/520), Las Vegas (702), Albuquerque (505), El Paso / West TX (915/432), Palm Springs / Inland Empire (760/951)',
    oceanCoastalInfluence: 'Arid Basin & Sonoran/Chihuahuan Desert (115°F-120°F Dry Heat + Summer Monsoon Haboobs & Flash-Flood Washes)',
    geologyAndFoundation: 'Post-Tension Slab over Cemented Caliche Hardpan & Extreme 15-30 GPG Mineral Hard Water'
  }),
  ZONE_06_PACIFIC_SEISMIC_WILDFIRE_MARINE: Object.freeze({
    zoneId: 'ZONE_06_PACIFIC_SEISMIC_WILDFIRE_MARINE',
    ieccZones: '3C / 4C (Marine & Mediterranean Seismic West Coast)',
    representativeMarkets: 'Los Angeles / OC (213/310/714/949), San Francisco Bay Area (415/408/510), San Diego (619), Sacramento (916), Portland (503), Seattle (206/425)',
    oceanCoastalInfluence: 'Pacific Marine Layer, Winter Atmospheric Rivers ("Pineapple Express") & WUI Wildfire Canyons',
    geologyAndFoundation: 'Active Seismic Fault Zones (Raised Pier-&-Beam Crawlspaces, Hillside Retaining Walls & Seismic Strapped Slab)'
  }),
  ZONE_07_MOUNTAIN_HIGH_ALTITUDE_FREEZE_HAIL: Object.freeze({
    zoneId: 'ZONE_07_MOUNTAIN_HIGH_ALTITUDE_FREEZE_HAIL',
    ieccZones: '5B / 6B / 7 (Cold-Dry High-Altitude Alpine & Front Range)',
    representativeMarkets: 'Denver / Boulder / Colorado Springs (303/720/719/970), Salt Lake City (801/385), Cheyenne WY (307), Billings MT (406), Boise ID (208)',
    oceanCoastalInfluence: 'Continental Divide High Elevation (5,000-9,000+ ft Atmospheric Thinning, Front Range Hail Alley & Heavy Alpine Snow Load)',
    geologyAndFoundation: 'Deep Full Basements (36-60 in Frost Line) over Expansive Bentonite Clay & Granite Bedrock'
  })
});

const TRADE_REGIONAL_MATRIX = Object.freeze({
  hvac: Object.freeze({
    NORTHEAST_FREEZE_BASEMENT: Object.freeze({
      profileName: 'Zone 1: Northeast & Upper Midwest Hydronic Boiler & Cold-Climate Heat Pump Profile',
      primaryEquipment: 'Oil & Gas Hydronic Boilers, Baseboard Zones & Cold-Climate Heat Pumps',
      topCallTypes: Object.freeze([
        'January no-heat oil or gas boiler lockout (cad cell, ignitor, circulator pump, or expansion tank)',
        'Cold-climate heat pump low-ambient defrost lockout during sub-zero polar vortex (-15°F)',
        'Cracked heat exchanger or Carbon Monoxide (CO) detector alarm (Immediate 911 Life-Safety)',
        'Empty fuel-oil tank or clogged Tigerloop / oil nozzle filter'
      ]),
      photoChecklist: Object.freeze([
        'Photo 1: Boiler or furnace manufacturer rating plate (model, serial & BTU output)',
        'Photo 2: Thermostat screen error code or boiler pressure/temperature tridicator gauge',
        'Photo 3: Fuel oil tank gauge level or outdoor heat-pump coil ice buildup'
      ]),
      diagnosticQuestions: Object.freeze({
        en: 'Is your primary heat an oil or gas boiler, a forced-air furnace, or a cold-climate heat pump — and is the thermostat showing an error code or is the boiler reset light on?',
        es: '¿Su calefacción principal es una caldera de aceite o gas, un horno de aire forzado o una bomba de calor — y el termostato muestra algún código de error?'
      }),
      avgReplacementQuoteUsd: 7800,
      defaultQuoteJobType: 'High-Efficiency Boiler / Cold-Climate Heat Pump Replacement'
    }),
    SOUTH_CLAY_SLAB: Object.freeze({
      profileName: 'Zone 2: Dallas / North Texas 105°F+ Attic Split-System & Blue-Norther Furnace Profile',
      primaryEquipment: 'Horizontal Attic Gas Furnaces + High-SEER Split AC Condensers & Secondary Drain Pans',
      topCallTypes: Object.freeze([
        'AC blowing warm air in 100°F+ heat (blown dual-run capacitor, pitted contactor, or compressor thermal overload)',
        'Clogged attic AC condensate drain line tripping float switch or overflowing into sheetrock ceiling',
        'Frozen indoor evaporator coil from low refrigerant (R-410A / R-454B) or restricted airflow',
        'Winter Blue-Norther gas furnace hot-surface ignitor or flame sensor failure'
      ]),
      photoChecklist: Object.freeze([
        'Photo 1: Outdoor AC condenser metal data plate (model, serial, tonnage & R-410A/R-454B refrigerant)',
        'Photo 2: Attic air-handler secondary drain pan & float switch water level',
        'Photo 3: Current thermostat setting & return air filter dimensions'
      ]),
      diagnosticQuestions: Object.freeze({
        en: 'Is the outdoor fan spinning while the indoor vents blow warm air, and have you noticed any water in the attic overflow pan or dripping from the exterior soffit drain line?',
        es: '¿El ventilador exterior está girando mientras sale aire tibio por dentro, y ha notado agua en la bandeja del ático o goteando por el drenaje exterior?'
      }),
      avgReplacementQuoteUsd: 9200,
      defaultQuoteJobType: '16-SEER2 Complete Attic Split-System AC & Furnace Replacement'
    }),
    COASTAL_HIGH_WATER_TABLE: Object.freeze({
      profileName: 'Zone 3: Gulf Coast (Houston 713 / Miami 305) High-Humidity Algae Condensate, Dehumidification & Salt-Air Profile',
      primaryEquipment: 'High-Latent Variable-Speed Heat Pumps / Air Handlers, Whole-Home Dehumidifiers & Coastal Condensers',
      topCallTypes: Object.freeze([
        'Algae-clogged PVC condensate drain line tripping Safe-T-Switch (#1 HVAC call in Houston & Florida)',
        'High indoor Gulf humidity (>65% RH) & sweaty ductwork requiring variable-speed blower or dehumidifier check',
        'Salt-air corroded outdoor condenser coil & hurricane power-surge damaged inverter board',
        'Post-hurricane generator overload when AC compressor starts without a Hard-Start / Soft-Start kit'
      ]),
      photoChecklist: Object.freeze([
        'Photo 1: Air-handler data plate & PVC condensate Safe-T-Switch / cleanout tee',
        'Photo 2: Outdoor condenser data plate & coil fin condition (showing any coastal corrosion or hail/debris)',
        'Photo 3: Thermostat temperature and indoor relative humidity (%) display'
      ]),
      diagnosticQuestions: Object.freeze({
        en: 'Did the thermostat screen go blank because the condensate float switch tripped from humidity/algae, or is the indoor humidity climbing above 65 percent?',
        es: '¿Se apagó la pantalla del termostato porque se activó el interruptor de flotador del drenaje, o la humedad interior supera el 65 por ciento?'
      }),
      avgReplacementQuoteUsd: 8900,
      defaultQuoteJobType: 'Variable-Speed Coastal Heat Pump / AC with Soft-Start Generator Kit & UV Drain Guard'
    }),
    TRANSITION_KARST_OHIO_VALLEY: Object.freeze({
      profileName: 'Zone 4: Transition Zone 4A (Kentucky / TN / Ohio Valley) Dual-Fuel Heat Pump & Crawlspace Humidity Profile',
      primaryEquipment: 'Dual-Fuel Heat Pumps (Electric Heat Pump + Gas/Propane Backup Furnace below 32°F) & Crawlspace Dehumidifiers',
      topCallTypes: Object.freeze([
        'Dual-fuel heat pump failing to switch over to auxiliary gas furnace below 32°F freezing balance point',
        'Frozen outdoor heat-pump coil during Kentucky/Ohio Valley winter freezing-rain ice storm',
        'Summer 92°F high-humidity capacitor failure or crawlspace ductwork condensation sweating',
        'Gas furnace limit-switch or draft inducer motor failure in basement/crawlspace mechanical room'
      ]),
      photoChecklist: Object.freeze([
        'Photo 1: Outdoor heat-pump data plate & defrost board / coil condition',
        'Photo 2: Basement or crawlspace indoor gas furnace / air-handler rating plate',
        'Photo 3: Dual-fuel thermostat changeover / auxiliary heat status screen'
      ]),
      diagnosticQuestions: Object.freeze({
        en: 'Do you have a dual-fuel heat pump with gas backup or an all-electric system with emergency heat strips — and is the unit located in your basement or crawlspace?',
        es: '¿Cuenta con una bomba de calor dual con respaldo de gas o un sistema totalmente eléctrico — y la unidad interior está en el sótano o espacio de acceso?'
      }),
      avgReplacementQuoteUsd: 8600,
      defaultQuoteJobType: '18-SEER2 Dual-Fuel Hybrid Heat Pump & High-Efficiency Gas Furnace System'
    }),
    ARID_HARD_WATER_CALICHE: Object.freeze({
      profileName: 'Zone 5: Southwest Arid Desert (Phoenix / Vegas / El Paso) 115°F+ Rooftop Package & Evaporative Cooler Profile',
      primaryEquipment: 'Rooftop Package Units (RTUs), High-Ambient Desert Split Condensers & Evaporative (Swamp) Coolers',
      topCallTypes: Object.freeze([
        'High-head-pressure compressor thermal trip or blown run capacitor during 115°F-120°F desert peak heat',
        'Rooftop package unit (RTU) blower motor or contactor failure',
        'Monsoon haboob dust-storm clogged outdoor condenser coil requiring chemical wash',
        'Evaporative (swamp) cooler circulation pump, float valve, or calcified media pad replacement'
      ]),
      photoChecklist: Object.freeze([
        'Photo 1: Condenser or rooftop unit metal rating plate (model, serial & tonnage)',
        'Photo 2: Outdoor disconnect box & condenser coil dust/scale condition',
        'Photo 3: Thermostat display & indoor return air grille'
      ]),
      diagnosticQuestions: Object.freeze({
        en: 'Is your system a ground-mounted split condenser, a rooftop package unit, or an evaporative cooler — and did it shut off during peak afternoon heat?',
        es: '¿Su sistema es una unidad dividida en el suelo, una unidad de paquete en el techo o un enfriador evaporativo?'
      }),
      avgReplacementQuoteUsd: 9800,
      defaultQuoteJobType: 'High-Ambient 125°F-Rated Desert Package / Split AC Replacement'
    }),
    PACIFIC_SEISMIC_WILDFIRE_MARINE: Object.freeze({
      profileName: 'Zone 6: Pacific Coast (LA / Bay Area / Seattle / Portland) All-Electric Heat Pump, Mini-Split & Wildfire HEPA Profile',
      primaryEquipment: 'Ductless Multi-Zone Mini-Splits, Ultra-Low-NOx / All-Electric Heat Pumps & MERV-16 Wildfire Air Scrubbers',
      topCallTypes: Object.freeze([
        'Ductless mini-split inverter communication error code or condensate mini-pump failure',
        'Gas-to-Electric Heat Pump conversion & CA Title 24 / WA Energy Code electrification compliance',
        'Wildfire smoke odor & PM2.5 infiltration requiring MERV-16 / whole-home HEPA filtration upgrade',
        'Older coastal home without existing ductwork needing multi-zone heat pump cooling during coastal heatwave'
      ]),
      photoChecklist: Object.freeze([
        'Photo 1: Outdoor inverter heat-pump or mini-split rating plate',
        'Photo 2: Indoor wall cassette or closet/attic furnace filter cabinet',
        'Photo 3: Main electrical panel breaker slot for heat-pump conversion'
      ]),
      diagnosticQuestions: Object.freeze({
        en: 'Do you have a central ducted system or ductless mini-splits — and are you calling for an immediate repair, wildfire smoke filtration, or an all-electric heat pump rebate upgrade?',
        es: '¿Cuenta con un sistema central por ductos o mini-splits sin ductos — y llama por una reparación, filtración contra humo o actualización a bomba de calor?'
      }),
      avgReplacementQuoteUsd: 11800,
      defaultQuoteJobType: 'Title-24 Compliant Inverter Heat Pump & Whole-Home Wildfire HEPA Filtration System'
    }),
    MOUNTAIN_HIGH_ALTITUDE_FREEZE_HAIL: Object.freeze({
      profileName: 'Zone 7: Mountain West High-Altitude (5,000-9,000 ft) Derated Furnace, Cold-Climate Heat Pump & Steam Humidifier Profile',
      primaryEquipment: 'High-Altitude Orifice-Derated Gas Furnaces, Cold-Climate Heat Pumps & Whole-Home Steam Humidifiers',
      topCallTypes: Object.freeze([
        'High-altitude pressure-switch or flame-rollout lockout on gas furnace (requiring 4% per 1,000 ft elevation derating)',
        'Whole-home steam humidifier canister scale lockout during 15% RH alpine winter dryness',
        'Front Range hail-damaged outdoor AC/heat-pump condenser fins requiring coil comb or replacement',
        'Sub-zero dual-fuel or hydronic air-handler freeze protection check'
      ]),
      photoChecklist: Object.freeze([
        'Photo 1: Furnace or boiler rating plate & flashing LED diagnostic code through sight glass',
        'Photo 2: Whole-home steam humidifier status light on basement supply plenum',
        'Photo 3: Outdoor condenser coil showing any hail fin damage or snow drift'
      ]),
      diagnosticQuestions: Object.freeze({
        en: 'Is the furnace flashing an error code light through the lower inspection window, and do you also have a whole-home humidifier or hail damage on the outdoor unit?',
        es: '¿El horno muestra una luz de código de error en la ventanilla inferior, y cuenta también con humidificador central o daño por granizo?'
      }),
      avgReplacementQuoteUsd: 9400,
      defaultQuoteJobType: 'High-Altitude Calibrated 97% Modulating Gas Furnace + Cold-Climate Heat Pump & Steam Humidifier'
    })
  }),

  roofing: Object.freeze({
    NORTHEAST_FREEZE_BASEMENT: Object.freeze({
      profileName: 'Zone 1: Northeast & Upper Midwest Ice-Dam, Heavy Snow Load & Standing-Seam/Slate Profile',
      primaryEquipment: 'Steep-Pitch Architectural Asphalt, Standing-Seam Metal & Historic Slate Roofs',
      topCallTypes: Object.freeze([
        'Active eave ice dam forcing meltwater underneath shingles into interior ceiling/walls',
        'Heavy wet Nor\'easter snow load causing structural rafter sagging or roof raking emergency',
        'High-wind shingle blow-off or chimney cricket / valley flashing leak',
        'Standing-seam metal snow-guard tear-out or slate tile replacement'
      ]),
      photoChecklist: Object.freeze([
        'Photo 1 (From Ground Only — Never Climb an Icy Roof): Exterior eave ice dam or missing shingle area',
        'Photo 2: Interior ceiling or window-header water stain',
        'Photo 3: Attic underside roof decking/rafters if safely accessible from stairs'
      ]),
      diagnosticQuestions: Object.freeze({
        en: 'For your safety, please stay on the ground — do you see an ice dam along the gutters and eaves, and is water actively dripping inside around an exterior wall or window?',
        es: 'Por su seguridad, permanezca en el suelo — ¿observa acumulación de hielo en las canaletas y bordes del techo, y está goteando agua activamente en el interior?'
      }),
      avgReplacementQuoteUsd: 14500,
      defaultQuoteJobType: 'Standing-Seam Metal / Ice-&-Water Shield Full Roof Replacement'
    }),
    SOUTH_CLAY_SLAB: Object.freeze({
      profileName: 'Zone 2: Dallas / North Texas & Plains Severe Hail Swarm, Straight-Line Wind & Class-4 Impact Profile',
      primaryEquipment: 'Architectural & UL-2218 Class-4 Impact Asphalt Shingles, Stone-Coated Steel & Commercial TPO',
      topCallTypes: Object.freeze([
        'Post-storm hail damage inspection (quarter-to-baseball hail bruising shingles & denting soft metal vents)',
        'Emergency roof tarping after straight-line wind or tree-limb puncture',
        'Pipe-jack boot or valley flashing leak during heavy Texas thunderstorm',
        'Insurance adjuster meeting coordination & Class-4 impact shingle upgrade quote'
      ]),
      photoChecklist: Object.freeze([
        'Photo 1 (From Ground Only): Wide view of the roof slope, ridge vents, and any fallen shingle tabs in the yard',
        'Photo 2: Close-up of hail spatter/dents on eye-level downspouts, gutters, or AC condenser fins',
        'Photo 3: Any interior ceiling water spot (plus insurance carrier & claim number if already filed)'
      ]),
      diagnosticQuestions: Object.freeze({
        en: 'Do you have an active leak needing an emergency tarp today, or are you scheduling a post-storm hail and wind inspection — and have you already filed a claim with your insurance carrier?',
        es: '¿Tiene una gotera activa que requiera lona de emergencia hoy, o desea programar una inspección por granizo y viento — y ya reportó el reclamo a su aseguradora?'
      }),
      avgReplacementQuoteUsd: 16800,
      defaultQuoteJobType: 'Class-4 Impact-Resistant Hail Roof Replacement (Insurance Premium Discount Eligible)'
    }),
    COASTAL_HIGH_WATER_TABLE: Object.freeze({
      profileName: 'Zone 3: Gulf & Atlantic Coast (Houston TWIA WPI-8 & Florida HVHZ) Hurricane Uplift & Barrel Tile Profile',
      primaryEquipment: 'TWIA WPI-8 Windstorm Rated Shingles/Metal (Houston/Coastal TX) & HVHZ Concrete/Clay Barrel Tile (FL)',
      topCallTypes: Object.freeze([
        'Hurricane or tropical-storm wind uplift & emergency blue-tarp dry-in',
        'Texas Windstorm (TWIA WPI-8 Certificate of Compliance) or Florida Wind-Mitigation / 4-Point Roof Inspection',
        'Aging 15-to-20 year barrel tile or architectural shingle underlayment valley leak during tropical downpours',
        'Flat patio/lanai tie-in flashing or scupper ponding leak'
      ]),
      photoChecklist: Object.freeze([
        'Photo 1 (From Ground Only): Missing shingles, slipped/cracked barrel tiles, or fascia wind damage',
        'Photo 2: Interior ceiling stain or patio/lanai transition leak area',
        'Photo 3: TWIA WPI-8 or Citizens Wind-Mitigation insurance inspection notice if applicable'
      ]),
      diagnosticQuestions: Object.freeze({
        en: 'Do you have an active wind or rain leak needing emergency tarping today, or do you need a Texas Windstorm WPI-8 certificate or Florida Wind-Mitigation inspection for your insurance policy?',
        es: '¿Tiene una gotera activa por viento o lluvia que requiera lona de emergencia hoy, o necesita un certificado de viento WPI-8 o inspección de mitigación para su seguro?'
      }),
      avgReplacementQuoteUsd: 18900,
      defaultQuoteJobType: 'Coastal Hurricane-Rated Roof Replacement with Sealed Secondary Water Barrier & WPI-8 / Wind-Mit Certification'
    }),
    TRANSITION_KARST_OHIO_VALLEY: Object.freeze({
      profileName: 'Zone 4: Transition Zone 4A (Kentucky / TN / Ohio Valley) Tornado Wind, Spring Hail & Ice-Gutter Profile',
      primaryEquipment: 'High-Wind 130-MPH Architectural Shingles, Metal Valleys & Heated Eave Ice-Belt Underlayment',
      topCallTypes: Object.freeze([
        'Ohio Valley severe thunderstorm straight-line wind creasing/missing shingles & ridge caps',
        'Spring hail bruise damage inspection & insurance adjuster scope alignment',
        'Winter freezing-rain gutter ice backup & chimney step-flashing leak',
        'Falling oak/maple tree limb puncture requiring emergency tarp & structural decking repair'
      ]),
      photoChecklist: Object.freeze([
        'Photo 1 (From Ground Only): Roof slope showing missing/creased shingles or tree-limb impact',
        'Photo 2: Downspout/gutter hail dents or eave flashing area',
        'Photo 3: Interior ceiling stain or attic rafter dampness'
      ]),
      diagnosticQuestions: Object.freeze({
        en: 'Was the damage caused by recent high winds, hail, or a fallen limb — and is water actively entering the home right now?',
        es: '¿El daño fue causado por vientos fuertes, granizo o la caída de una rama — y está entrando agua a la casa ahora mismo?'
      }),
      avgReplacementQuoteUsd: 13900,
      defaultQuoteJobType: '130-MPH Wind-Rated Architectural Shingle Roof with Ice-&-Water Valley Protection'
    }),
    ARID_HARD_WATER_CALICHE: Object.freeze({
      profileName: 'Zone 5: Southwest Desert (Phoenix / Vegas / El Paso) Baked Tile Underlayment, Flat Foam & Monsoon Profile',
      primaryEquipment: 'Concrete/Clay S-Tile Roofs (with Felt/Synthetic Underlayment) & Polyurethane Foam / Elastomeric Flat Roofs',
      topCallTypes: Object.freeze([
        '15-to-20 year Tile Roof "Lift & Relay" (concrete tiles intact, but 118°F heat baked the felt underlayment to dust)',
        'Monsoon microburst wind blow-off of cracked field tiles or ridge mortar caps',
        'Flat foam / elastomeric roof blister, bird-pecking damage, or clogged parapet scupper ponding leak',
        'Sun-rotted plumbing vent boots & skylight Curb flashing leaks during desert downpours'
      ]),
      photoChecklist: Object.freeze([
        'Photo 1 (From Ground Only): Slipped/broken roof tiles or flat-roof parapet scupper drainage area',
        'Photo 2: Interior ceiling drywall stain following monsoon rain',
        'Photo 3: Close-up of patio overhang or tile eave bird-stop Condition'
      ]),
      diagnosticQuestions: Object.freeze({
        en: 'Is your roof concrete or clay tile, or a flat foam/elastomeric roof — and is the home over 15 years old where the underlayment beneath the tiles may be sun-rotted?',
        es: '¿Su techo es de teja de concreto o barro, o un techo plano de espuma — y tiene más de 15 años de antigüedad?'
      }),
      avgReplacementQuoteUsd: 15800,
      defaultQuoteJobType: 'Desert Tile Lift-&-Relay with 40-Year Peel-&-Stick High-Temp Synthetic Underlayment'
    }),
    PACIFIC_SEISMIC_WILDFIRE_MARINE: Object.freeze({
      profileName: 'Zone 6: Pacific Coast (CA / OR / WA) Class-A Wildfire WUI, Atmospheric-River & PNW Moss Profile',
      primaryEquipment: 'Class-A Fire-Rated Cool-Roof Shingles/Tile, Ember-Resistant Vents & Torch-Down / TPO Low-Slope Roofs',
      topCallTypes: Object.freeze([
        'Atmospheric River ("Pineapple Express") heavy rain leak around valleys, skylights, or flat-roof scuppers',
        'California Title-24 Cool-Roof & WUI Class-A Wildfire Ember-Resistant roof & Brandguard vent upgrade for insurance renewal',
        'Pacific Northwest (Seattle/Portland) heavy moss growth, pine-needle valley dams & rot remediation',
        'Solar panel racking penetration leak requiring solar R&R (Remove & Reset) coordination'
      ]),
      photoChecklist: Object.freeze([
        'Photo 1 (From Ground Only): Roof slope showing roofing material, solar panels, or overhanging tree branches',
        'Photo 2: Interior leak spot or skylight/chimney transition',
        'Photo 3: Insurance carrier wildfire/roof non-renewal inspection notice if applicable'
      ]),
      diagnosticQuestions: Object.freeze({
        en: 'Are you experiencing an active rain leak from the storm, or do you need a Class-A Wildfire / Title-24 roof certification or solar roof repair?',
        es: '¿Tiene una filtración activa por la tormenta, o requiere certificación contra incendios Clase A / reparación bajo paneles solares?'
      }),
      avgReplacementQuoteUsd: 19200,
      defaultQuoteJobType: 'Title-24 Cool-Roof & WUI Class-A Ember-Resistant Roof System'
    }),
    MOUNTAIN_HIGH_ALTITUDE_FREEZE_HAIL: Object.freeze({
      profileName: 'Zone 7: Mountain West (Denver Front Range Hail Alley & Alpine Snow-Load) Class-4 & Heat-Tape Profile',
      primaryEquipment: 'UL-2218 Class-4 Impact Shingles, Cold-Roof Standing-Seam Metal & Heated Eave Snow-Melt Systems',
      topCallTypes: Object.freeze([
        'Colorado Front Range catastrophic hail damage inspection & Class-4 impact replacement',
        'Alpine heavy snow-load eave ice damming & failed electric roof heat-tape cable leak',
        'High-velocity chinook/mountain wind shingle blow-off (>90 MPH gusts)',
        'Wildfire WUI Class-A metal or stone-coated steel upgrade required by mountain fire district'
      ]),
      photoChecklist: Object.freeze([
        'Photo 1 (From Ground Only): Roof eave, snow guards, heat-tape cable, or hail-dented gutters/downspouts',
        'Photo 2: Soft-metal window screens, AC fins, or fence hail spatter marks',
        'Photo 3: Interior ceiling/wall water stain'
      ]),
      diagnosticQuestions: Object.freeze({
        en: 'Is this from a recent Front Range hail and wind storm, or is it an alpine snow-load / eave ice-dam leak?',
        es: '¿Se debe a una tormenta reciente de granizo y viento, o a acumulación de nieve y hielo en la montaña?'
      }),
      avgReplacementQuoteUsd: 17600,
      defaultQuoteJobType: 'UL-2218 Class-4 Impact Shingle / Standing-Seam Metal Roof with Heated Eave Ice-Melt System'
    })
  }),

  electrical: Object.freeze({
    NORTHEAST_FREEZE_BASEMENT: Object.freeze({
      profileName: 'Zone 1: Northeast & Upper Midwest Ice-Storm Service Mast, Standby Generator & 200A Heat-Pump Upgrade Profile',
      primaryEquipment: 'Overhead Weatherhead Service Masts, Standby Generators (Generac/Kohler) & 100A-to-200A Panels',
      topCallTypes: Object.freeze([
        'Ice-storm tree limb pulling overhead electrical service mast / weatherhead off the house',
        'Whole-home standby generator or automatic transfer switch (ATS) failure during winter blackout',
        '60A/100A fuse or breaker panel upgrade to 200A for cold-climate heat pump & EV charger loads',
        'Burning plastic smell, buzzing breaker, or flickering lights (Immediate Life-Safety Priority)'
      ]),
      photoChecklist: Object.freeze([
        'Photo 1: Open main breaker panel door showing breaker layout & amperage rating (100A / 200A)',
        'Photo 2: Exterior electric meter socket & overhead weatherhead mast',
        'Photo 3: Standby generator controller screen or transfer switch status light'
      ]),
      diagnosticQuestions: Object.freeze({
        en: 'First, do you smell any burning or see any sparking at the panel? And is this a partial power outage, a pulled exterior meter mast, or a generator/panel upgrade?',
        es: 'Primero, ¿percibe algún olor a quemado o chispas en el panel? ¿Y se trata de una falla parcial de energía, el mástil del medidor exterior o un generador?'
      }),
      avgReplacementQuoteUsd: 4200,
      defaultQuoteJobType: '200-Amp Main Service Panel Upgrade & Whole-Home Generator Interlock'
    }),
    SOUTH_CLAY_SLAB: Object.freeze({
      profileName: 'Zone 2: Dallas / North Texas Peak-Summer AC Disconnect, ERCOT Surge & FPE/Zinsco Panel Profile',
      primaryEquipment: '200A Exterior/Garage Panels, AC Condenser Disconnects, Whole-Home Surge & EV Chargers',
      topCallTypes: Object.freeze([
        'Melted exterior AC condenser disconnect box or tripping 2-pole AC breaker during 105°F heat',
        'Lightning strike or grid brownout surge damaging main breaker or smart appliances',
        'Hazardous legacy Federal Pacific (FPE Stab-Lok) or Zinsco panel replacement',
        'Level-2 EV Charger (Tesla / NEMA 14-50) & whole-home generator inlet installation'
      ]),
      photoChecklist: Object.freeze([
        'Photo 1: Open main breaker panel showing brand label (Square D, Eaton, Siemens, FPE, Zinsco) & main breaker',
        'Photo 2: Exterior AC disconnect box mounted on the wall next to the outdoor condenser',
        'Photo 3: Garage wall path where EV charger or surge protector will be installed'
      ]),
      diagnosticQuestions: Object.freeze({
        en: 'Is a specific breaker like the air conditioner tripping repeatedly and feeling hot to the touch, or are you looking to replace an older panel or install an EV charger?',
        es: '¿Se está disparando repetidamente un interruptor específico como el del aire acondicionado y se siente caliente, o busca actualizar su panel o instalar un cargador de vehículo eléctrico?'
      }),
      avgReplacementQuoteUsd: 3600,
      defaultQuoteJobType: '200A Panel Replacement with Type-1 Whole-Home Lightning Surge Protection'
    }),
    COASTAL_HIGH_WATER_TABLE: Object.freeze({
      profileName: 'Zone 3: Gulf & Atlantic Coast (Houston 22kW-26kW Standby Generator Capital & Florida Coastal Meter/4-Point) Profile',
      primaryEquipment: '22kW-26kW Whole-Home Natural-Gas Standby Generators + ATS (Houston/Gulf), Coastal Meter-Mains & Pool Sub-Panels',
      topCallTypes: Object.freeze([
        'Whole-home 22kW-26kW Generac/Kohler natural-gas standby generator & Automatic Transfer Switch (ATS) install or outage fault (#1 Houston electrical demand)',
        'Salt-air or flood-corroded exterior meter can / main disconnect causing half-power flickering',
        'Direct Gulf/Florida lightning surge fried breakers, GFCI circuits, or pool pump sub-panel',
        '4-Point Insurance Inspection remediation (double-tapped breakers, cloth wiring, or FPE/Challenger panels)'
      ]),
      photoChecklist: Object.freeze([
        'Photo 1: Exterior electric meter can, main disconnect & natural-gas meter location (for standby generator sizing)',
        'Photo 2: Interior/garage breaker panel directory & main amperage rating',
        'Photo 3: Standby generator controller error code or 4-Point Insurance Inspection page'
      ]),
      diagnosticQuestions: Object.freeze({
        en: 'Are you calling about a whole-home standby generator or transfer switch, flickering half-power at the meter, lightning surge damage, or a 4-point insurance inspection fix?',
        es: '¿Llama por un generador de respaldo para toda la casa, parpadeo de energía en el medidor, daño por rayo o una inspección de seguro?'
      }),
      avgReplacementQuoteUsd: 4900,
      defaultQuoteJobType: 'Whole-Home Standby Generator Automatic Transfer Switch & Coastal Meter-Main Upgrade'
    }),
    TRANSITION_KARST_OHIO_VALLEY: Object.freeze({
      profileName: 'Zone 4: Transition Zone 4A (Kentucky / TN / Ohio Valley) Ice-Storm Mast, Sump Dedicated GFCI & Dual-Fuel Panel Profile',
      primaryEquipment: '200A Basement/Garage Panels, Dedicated Sump-Pump/Crawlspace Circuits & Storm Generator Interlocks',
      topCallTypes: Object.freeze([
        'Winter freezing-rain ice storm or spring tornado tree limb pulling down overhead service drop / weatherhead',
        'Tripping GFCI breaker on basement sump pump or crawlspace dehumidifier during heavy storms',
        'Panel upgrade from 100A to 200A to support electric heat-pump auxiliary heat strips & EV charger',
        'Whole-home surge protector & portable/standby generator interlock installation'
      ]),
      photoChecklist: Object.freeze([
        'Photo 1: Basement or garage main breaker panel door open showing breaker labels',
        'Photo 2: Exterior meter socket & overhead service mast',
        'Photo 3: Sump pump / crawlspace receptacle or generator inlet area'
      ]),
      diagnosticQuestions: Object.freeze({
        en: 'Is this an outage from storm or ice damage to your exterior meter mast, a tripping basement sump-pump breaker, or a 200-amp panel/generator upgrade?',
        es: '¿Se trata de una falla por tormenta o hielo en el medidor exterior, un interruptor de bomba sumidero disparado, o una actualización de panel/generador?'
      }),
      avgReplacementQuoteUsd: 3750,
      defaultQuoteJobType: '200A Service Panel Upgrade with Dedicated Sump Backup Circuit & Surge Protection'
    }),
    ARID_HARD_WATER_CALICHE: Object.freeze({
      profileName: 'Zone 5: Southwest Desert (Phoenix / Vegas / El Paso) 118°F Thermal Breaker Derating, Solar Backfeed & Pool Sub-Panel Profile',
      primaryEquipment: 'Exterior Sun-Exposed Meter-Combo Panels, Solar Inverter Backfeed Breakers & Pool Equipment Sub-Panels',
      topCallTypes: Object.freeze([
        'West-facing exterior main breaker tripping in 118°F direct desert sun (thermal derating failure)',
        'Melted AC condenser disconnect or burned busbar stab from continuous 100°F+ summer compressor draw',
        'Solar inverter backfeed breaker trip or main panel busbar upgrade (200A/225A solar rule)',
        'Swimming pool pump GFCI breaker or landscape transformer fault'
      ]),
      photoChecklist: Object.freeze([
        'Photo 1: Exterior stucco-mounted meter-combo panel showing main breaker & solar backfeed breaker',
        'Photo 2: AC condenser disconnect box & whip conduit',
        'Photo 3: Pool equipment sub-panel or solar inverter status screen'
      ]),
      diagnosticQuestions: Object.freeze({
        en: 'Is your main panel mounted on a sun-exposed exterior stucco wall where breakers trip in the afternoon heat, or is the issue with your AC disconnect, solar inverter, or pool sub-panel?',
        es: '¿Su panel principal está en una pared exterior expuesta al sol donde se disparan los interruptores por el calor, o el problema es con el aire acondicionado, paneles solares o alberca?'
      }),
      avgReplacementQuoteUsd: 3950,
      defaultQuoteJobType: '225A Solar-Ready Exterior Meter-Combo Panel Replacement with Heat-Rated Breakers'
    }),
    PACIFIC_SEISMIC_WILDFIRE_MARINE: Object.freeze({
      profileName: 'Zone 6: Pacific Coast (CA / OR / WA) Solar NEM 3.0 Battery, PSPS Wildfire Backup, EV Charger & Zinsco/FPE Profile',
      primaryEquipment: 'Tesla Powerwall / Enphase Home Batteries, 200A All-Electric Panels, Dual EV Chargers & Legacy Zinsco/FPE Replacements',
      topCallTypes: Object.freeze([
        'Insurance-mandated replacement of hazardous legacy Zinsco or Federal Pacific (FPE Stab-Lok) panels',
        '200A main service upgrade for All-Electric Heat Pump + Induction Range + Dual Level-2 EV Chargers',
        'Tesla Powerwall / Enphase battery backup gateway fault during utility PSPS (Public Safety Power Shutoff) wildfire outage',
        'Underground trenching or overhead service riser upgrade with PG&E / SCE / SDG&E / Seattle City Light coordination'
      ]),
      photoChecklist: Object.freeze([
        'Photo 1: Exterior meter-main or garage sub-panel open door (showing Zinsco/FPE/Square D labels)',
        'Photo 2: Solar inverter & home battery storage gateway wall',
        'Photo 3: Garage EV parking bay & utility service drop location'
      ]),
      diagnosticQuestions: Object.freeze({
        en: 'Are you replacing a Zinsco or Federal Pacific panel for homeowner insurance, upgrading to 200 amps for EV charging and heat pumps, or troubleshooting a solar battery backup?',
        es: '¿Busca reemplazar un panel Zinsco o Federal Pacific para su seguro, actualizar a 200 amperios para cargador eléctrico, o revisar su batería solar?'
      }),
      avgReplacementQuoteUsd: 5400,
      defaultQuoteJobType: '200A All-Electric Smart Panel Upgrade with EV Charger & Battery Backup Integration'
    }),
    MOUNTAIN_HIGH_ALTITUDE_FREEZE_HAIL: Object.freeze({
      profileName: 'Zone 7: Mountain West (Denver / Salt Lake / Alpine) Roof Heat-Tape GFPE Circuits, Hot-Tub Sub-Panel & Standby Generator Profile',
      primaryEquipment: '30A/50A GFPE Roof Heat-Tape Circuits, Outdoor Hot-Tub/Spa Sub-Panels & High-Altitude Standby Generators',
      topCallTypes: Object.freeze([
        'Tripping 30mA GFPE (Ground-Fault Equipment Protection) breaker on roof/gutter electric snow-melt heat tape',
        'Outdoor hot-tub / spa 50A GFCI sub-panel trip during sub-zero freeze (urgent pipe-freeze risk if heater stays off!)',
        'High-altitude standby generator cold-weather kit (battery warmer / block heater) failure during mountain blizzard',
        'Basement finish or 200A panel upgrade for electric vehicle & hydronic boiler controls'
      ]),
      photoChecklist: Object.freeze([
        'Photo 1: Main breaker panel highlighting roof heat-tape or hot-tub GFPE/GFCI breaker',
        'Photo 2: Exterior roof heat-tape controller box or hot-tub disconnect sub-panel',
        'Photo 3: Standby generator transfer switch or meter socket'
      ]),
      diagnosticQuestions: Object.freeze({
        en: 'Is a breaker tripping on your roof snow-melt heat tape or an outdoor hot tub that could freeze in sub-zero weather, or do you need a panel or generator service?',
        es: '¿Se está disparando el interruptor del cable térmico del techo o de un jacuzzi exterior con riesgo de congelarse, o requiere servicio en su panel o generador?'
      }),
      avgReplacementQuoteUsd: 4350,
      defaultQuoteJobType: 'Dedicated Roof Snow-Melt GFPE Sub-Panel & 200A Main Service Upgrade'
    })
  }),

  dental: Object.freeze({
    DEFAULT: Object.freeze({
      profileName: 'Emergency & High-Value Restorative Dental Practice Profile (All 7 US Zones)',
      primaryEquipment: 'CBCT 3D Imaging, Same-Day CEREC Crowns, Implants & Emergency Endodontics',
      topCallTypes: Object.freeze([
        'Acute toothache, facial swelling, or dental abscess requiring same-day emergency triage',
        'Broken tooth, lost crown, or knocked-out tooth (avulsion emergency)',
        'High-value dental implant, veneer, or Invisalign consultation',
        'Unscheduled treatment plan follow-up (maximizing remaining annual PPO dental benefits)'
      ]),
      photoChecklist: Object.freeze([
        'Photo 1: Front and back of Dental Insurance Card (PPO member ID & group number)',
        'Photo 2: Quick smartphone photo of the chipped tooth, lost crown, or visible gum swelling',
        'Photo 3: Photo ID for fast-track digital chart creation'
      ]),
      diagnosticQuestions: Object.freeze({
        en: 'Are you experiencing any facial swelling, fever, or severe throbbing pain right now — and will you be using PPO dental insurance or our membership/monthly payment plan?',
        es: '¿Presenta hinchazón facial, fiebre o dolor intenso en este momento — y utilizará seguro dental PPO o nuestro plan de pagos mensuales?'
      }),
      avgReplacementQuoteUsd: 2400,
      defaultQuoteJobType: 'Root Canal & Same-Day Porcelain Crown / Implant Treatment Plan'
    })
  }),

  legal_pi: Object.freeze({
    DEFAULT: Object.freeze({
      profileName: 'Personal Injury & Commercial Motor Vehicle Intake Profile (State Tort & SOL Aware across All 7 Zones)',
      primaryEquipment: 'Instant E-Sign Retainer, Police Crash Report Retrieval & Medical Lien Coordination',
      topCallTypes: Object.freeze([
        'Motor vehicle or 18-wheeler commercial truck collision with ER / ambulance transport',
        'Uninsured / Underinsured Motorist (UM/UIM) or Rideshare (Uber/Lyft) injury crash',
        'Premises liability / commercial slip-and-fall with documented fracture or surgery',
        'Wrongful death or catastrophic workplace/industrial injury'
      ]),
      photoChecklist: Object.freeze([
        'Photo 1: Scene photos of vehicle crush damage, license plates & skid marks',
        'Photo 2: Police crash report exchange slip & adverse driver insurance card',
        'Photo 3: ER discharge summary or visible bruising/cast documentation'
      ]),
      diagnosticQuestions: Object.freeze({
        en: 'Were you or your passengers treated by EMS or at the emergency room, did police issue a crash report or citation to the other driver, and have you given any recorded statement to their insurer yet?',
        es: '¿Usted o sus pasajeros fueron atendidos en urgencias, la policía levantó reporte contra el otro conductor, y ya dio alguna declaración grabada a la aseguradora contraria?'
      }),
      avgReplacementQuoteUsd: 15000,
      defaultQuoteJobType: 'Contingency Fee Personal Injury Representation Agreement ($0 Out-of-Pocket)'
    })
  })
});

// Regional Auto & Property Claims Peril & Statutory Matrix across All 7 US Geo-Climate Categories (including Houston vs. Dallas & Kentucky)
const CLAIMS_REGIONAL_MATRIX = Object.freeze({
  NORTHEAST_WINTER_ICE_DEER_MEDPAY: Object.freeze({
    regionId: 'NORTHEAST_WINTER_ICE_DEER_MEDPAY',
    climateZoneCategory: 'ZONE_01_NORTHEAST_UPPER_MIDWEST_DEEP_FREEZE',
    states: ['ME', 'NH', 'VT', 'MA', 'NY', 'CT', 'RI', 'PA', 'NJ', 'MI', 'MN', 'WI', 'IL', 'IN', 'OH', 'IA', 'ND', 'SD'],
    displayName: 'Zone 1: Maine, Northeast & Upper Midwest Black-Ice, Wildlife/Deer Strike & Roof Ice-Dam Profile',
    primaryPerils: [
      'High-frequency rural Deer / Moose strikes (Direct animal contact vs. swerving into tree/guardrail)',
      'Black-ice single-vehicle slide-offs & winter Nor\'easter / lake-effect pileups',
      'Property roof ice damming at eaves, heavy snow-load collapse & frozen burst interior pipes'
    ],
    statutoryAndCoverageNotes: [
      'Crucial Deer-Strike Fact Capture (Non-Adjudicative): Direct physical contact with a deer maps to Comprehensive facts, whereas swerving to miss a deer and striking a tree or utility pole maps to Single-Vehicle Collision facts',
      'Maine At-Fault Tort (50% comparative) with heavy MedPay & UM/UIM utilization; NY/MA/NJ/MI/MN No-Fault PIP rules applied per state'
    ],
    criticalRegionalQuestions: [
      'On wildlife/deer claims: Did the vehicle make direct physical contact with the animal (and is there hair/fur on the bumper for photo upload), or did the impact occur while swerving to avoid the animal?',
      'On winter property claims: Did water enter from an exterior roof eave ice dam or an interior frozen pipe burst?'
    ]
  }),

  TX_CONVECTIVE_HAIL_FLOOD_TORT: Object.freeze({
    regionId: 'TX_CONVECTIVE_HAIL_FLOOD_TORT',
    climateZoneCategory: 'ZONE_02_SOUTH_CENTRAL_EXPANSIVE_CLAY_HAIL_PLAINS',
    states: ['TX', 'OK', 'KS'],
    subStateMetro: 'DALLAS_NORTH_AND_CENTRAL_TX_HAIL_PLAINS',
    displayName: 'Zone 2: Dallas / North Texas & Plains Convective Hail Swarm, Straight-Line Wind & §4101 Tort/PIP Profile',
    primaryPerils: [
      'Severe convective hail swarms (parked vs. driving, quarter-to-baseball dents, windshield line-of-sight cracks)',
      'Straight-line wind / tornado debris & Blue-Norther sudden freeze pipe bursts',
      'High-speed metro freeway multi-vehicle collisions (I-35, I-635, I-30, DNT, US-75)'
    ],
    statutoryAndCoverageNotes: [
      'Texas Insurance Code §4101 Non-Adjudicative FNOL Conduit (All outputs stamped Record Type: Preliminary)',
      'At-Fault Modified Comparative Negligence (51% bar)',
      'Mandatory $2,500+ PIP Offer (No-fault medical + 80% lost wages unless waived in writing)'
    ],
    criticalRegionalQuestions: [
      'On hail/weather losses: Was the vehicle parked and unoccupied (skipping injury & police report questions automatically)?',
      'On roof/property losses: Capture hail size, soft-metal spatter photos, and whether emergency tarping was performed.'
    ]
  }),

  HOUSTON_GULF_COAST_HURRICANE_FLOOD_TX_4101: Object.freeze({
    regionId: 'HOUSTON_GULF_COAST_HURRICANE_FLOOD_TX_4101',
    climateZoneCategory: 'ZONE_03_GULF_ATLANTIC_SUBTROPICAL_COASTAL',
    states: ['TX'],
    subStateMetro: 'HOUSTON_GALVESTON_GULF_COAST',
    displayName: 'Zone 3A (Houston / Coastal TX): Gulf Hurricane Wind (TWIA WPI-8), Bayou Rising Flood & TX §4101 Profile',
    primaryPerils: [
      'Bayou & street flash flooding ( stalled vehicles in high water & rising ground/surge water vs. wind-driven rain)',
      'Hurricane & Derecho wind uplift (TWIA Windstorm coverage territories & falling pine/oak trees)',
      'Multi-day power-outage spoilage, generator surge & I-10 / I-45 / Loop 610 heavy-rain hydroplaning collisions'
    ],
    statutoryAndCoverageNotes: [
      'Why Houston != Dallas: Combines Zone 3 Subtropical Coastal Perils (Rising Bayou Flood vs. Wind-Created Opening + Texas Windstorm TWIA WPI-8 certificate facts) with Texas Statutory Law (TX Insurance Code §4101 Preliminary stamp + Mandatory $2,500 PIP offer)',
      'Strict non-adjudicative factual separation between rising street/bayou flood water (Auto Comp / NFIP Flood) and wind-driven rain through a storm-created opening (Homeowners / TWIA Windstorm)'
    ],
    criticalRegionalQuestions: [
      'On Houston water losses: Did water rise from the street/bayou into the vehicle or structure, or did wind damage the roof/window first allowing rain to enter?',
      'On coastal property losses: Does the roof have a Texas Windstorm (TWIA WPI-8) certificate on file, and was an emergency tarp installed?'
    ]
  }),

  FLORIDA_COASTAL_HURRICANE_PIP: Object.freeze({
    regionId: 'FLORIDA_COASTAL_HURRICANE_PIP',
    climateZoneCategory: 'ZONE_03_GULF_ATLANTIC_SUBTROPICAL_COASTAL',
    states: ['FL', 'LA', 'MS', 'AL', 'SC', 'GA'],
    displayName: 'Zone 3B (Florida & Southeast Coast): Hurricane Wind/Surge & Florida 14-Day No-Fault PIP Profile',
    primaryPerils: [
      'Hurricane & tropical-storm wind-driven debris vs. rising storm-surge water demarcation',
      'Falling palm/oak trees on parked vehicles & screened pool/lanai enclosures',
      'High-density metro & tourist/rental-vehicle rear-end collisions (I-95, I-4, I-75)'
    ],
    statutoryAndCoverageNotes: [
      'Florida Strict No-Fault PIP ($10,000): Policyholder must receive initial medical care within 14 days of the motor vehicle accident to preserve PIP benefits',
      'Strict factual separation between wind-created opening damage vs. rising tidal/surface flood water'
    ],
    criticalRegionalQuestions: [
      'On injury claims: Capture whether medical treatment has been sought or scheduled (flagging the 14-day PIP window for the licensed adjuster)',
      'On storm losses: Capture exact height and source of water (falling rain through wind-damaged roof/window vs. rising street/surge water)'
    ]
  }),

  KENTUCKY_OHIO_VALLEY_TRANSITION_PIP_DEER_HAIL: Object.freeze({
    regionId: 'KENTUCKY_OHIO_VALLEY_TRANSITION_PIP_DEER_HAIL',
    climateZoneCategory: 'ZONE_04_TRANSITION_KARST_OHIO_VALLEY',
    states: ['KY', 'TN', 'MO', 'WV', 'VA', 'NC', 'AR', 'MD', 'DE'],
    displayName: 'Zone 4 (Kentucky & Transition Belt): Choice No-Fault PIP ($10k), Whitetail Deer Strikes, Ohio Valley Tornado/Hail & Karst Profile',
    primaryPerils: [
      'High-frequency Whitetail Deer strikes on rural/suburban highways (Direct animal contact vs. swerving into tree/guardrail)',
      'Ohio & Tennessee Valley severe spring tornado, straight-line wind & hail swarms',
      'Winter freezing-rain ice storms (fallen tree limbs on roofs/autos & crawlspace pipe bursts) + Karst sinkhole/sump water backups'
    ],
    statutoryAndCoverageNotes: [
      'Kentucky Choice No-Fault PIP (KRS 304.39): Provides $10,000 in Basic Reparation Benefits (medical + lost wages) regardless of fault unless the insured formally filed a No-Fault Rejection form; Pure Comparative Fault applies in tort',
      'Hybrid Peril Profile: Combines Northern-style Deer Strike & Ice-Storm fact capture with Southern-style Tornado/Hail & Karst basement sump/water backup facts'
    ],
    criticalRegionalQuestions: [
      'On injury claims in KY: Capture medical treatment facts for $10,000 PIP Basic Reparation Benefits coordination',
      'On wildlife claims: Did the vehicle make direct physical contact with the deer (Comprehensive facts) or swerve into a guardrail/tree/ditch (Collision facts)?'
    ]
  }),

  SOUTHWEST_DESERT_MONSOON_HABOOB_GLASS: Object.freeze({
    regionId: 'SOUTHWEST_DESERT_MONSOON_HABOOB_GLASS',
    climateZoneCategory: 'ZONE_05_SOUTHWEST_ARID_DESERT_HARDWATER',
    states: ['AZ', 'NV', 'NM'],
    displayName: 'Zone 5: Southwest Arid Desert Monsoon Haboob Dust-Storm, Flash-Flood Wash & Full-Glass Windshield Profile',
    primaryPerils: [
      'Monsoon haboob zero-visibility dust-storm multi-vehicle freeway pileups (I-10, Loop 101, I-15)',
      'Desert arroyo / flash-flood wash water submergence & monsoon microburst tile-roof blow-offs',
      'High-frequency desert gravel/rock windshield cracks (Arizona Zero-Deductible Full Glass endorsement facts)'
    ],
    statutoryAndCoverageNotes: [
      'Pure/Modified Comparative Negligence Tort (AZ Pure Comparative; NV 51% Modified)',
      'Arizona ARS §20-264 Full Glass Coverage endorsement check on windshield-only claims'
    ],
    criticalRegionalQuestions: [
      'On glass claims: Is damage limited strictly to the windshield/glass, or is there body sheet-metal damage?',
      'On monsoon losses: Was visibility reduced by a dust storm (haboob) or did water enter from a flooded desert wash?'
    ]
  }),

  PACIFIC_WILDFIRE_SEISMIC_ATMOSPHERIC_RIVER: Object.freeze({
    regionId: 'PACIFIC_WILDFIRE_SEISMIC_ATMOSPHERIC_RIVER',
    climateZoneCategory: 'ZONE_06_PACIFIC_SEISMIC_WILDFIRE_MARINE',
    states: ['CA', 'OR', 'WA'],
    displayName: 'Zone 6: Pacific Coast Wildfire Smoke/Ash, Atmospheric-River Mudslide & High-Density Urban Freeway Profile',
    primaryPerils: [
      'Wildfire evacuation, smoke/soot/ash contamination & total-loss WUI ember structures',
      'Atmospheric-river heavy rain, hillside mudslide / earth-movement vs. wind-driven roof water intrusion',
      'High-density urban freeway collisions, EV battery thermal/structural damage & California lane-splitting motorcycle impacts'
    ],
    statutoryAndCoverageNotes: [
      'California Pure Comparative Negligence & Fair Claims Settlement Practices Regulations (10 CCR §2695 strict acknowledgment/decision timelines)',
      'Crucial Earth-Movement vs. Water/Wind Fact Capture: Separate wind-driven rain/falling trees from hillside mudflow/seismic earth movement'
    ],
    criticalRegionalQuestions: [
      'On wildfire claims: Is the loss direct flame/ember damage, smoke/ash contamination inside the structure/vehicle, or mandatory evacuation ALE (Additional Living Expense)?',
      'On EV/urban auto claims: Is the vehicle a battery electric vehicle (EV) requiring specialized flatbed tow and battery-pack inspection?'
    ]
  }),

  MOUNTAIN_FRONT_RANGE_HAIL_BLACK_ICE_WILDLIFE: Object.freeze({
    regionId: 'MOUNTAIN_FRONT_RANGE_HAIL_BLACK_ICE_WILDLIFE',
    climateZoneCategory: 'ZONE_07_MOUNTAIN_HIGH_ALTITUDE_FREEZE_HAIL',
    states: ['CO', 'UT', 'WY', 'MT', 'ID'],
    displayName: 'Zone 7: Mountain West Front Range Catastrophic Hail, Alpine Pass Black-Ice & Elk/Mule-Deer Profile',
    primaryPerils: [
      'Colorado Front Range catastrophic baseball-hail swarms (highest hail claim density in North America)',
      'Mountain pass (I-70 / I-80 / I-15) black-ice, whiteout blizzard & chain-law commercial truck slide-offs',
      'Elk, Mule-Deer & Moose highway strikes + heavy alpine roof snow-load & frozen pipe bursts'
    ],
    statutoryAndCoverageNotes: [
      'Modified Comparative Negligence (CO/UT 50% bar; WY/MT/ID 50%-51% rules; UT $3,000 PIP threshold)',
      'Direct animal contact (Elk/Deer Comprehensive facts) vs. swerving on mountain black ice into guardrail/rock wall (Collision facts)'
    ],
    criticalRegionalQuestions: [
      'On mountain winter crashes: What were the road surface conditions (black ice, snowpack) and were traction/chain laws active?',
      'On hail losses: Was the vehicle parked or driving, and is the windshield cracked in the driver\'s line of sight?'
    ]
  })
});

/**
 * 0. Unified 3-Layer Geo-Climate Decision Engine (Answers: "How does the agent decide which to use?")
 *    - Layer 1 (Turn 0, <1ms): Sub-State Area Code (NPA) / Tenant DID lookup (separating Houston 713 vs Dallas 214 vs El Paso 915)
 *    - Layer 2 (Turn 1-2): Spoken Property / Service / Loss Location Override (City, ZIP, or Street Address overrides mobile phone area code)
 *    - Layer 3 (Real-Time): NOAA Live Weather & Catastrophe Alert Overlay
 */
function resolveUnifiedGeoClimateDecision(options = {}) {
  const basePlumbing = plumbingRegionalEngine.resolveRegionalPlumbingProfile(options);
  const zoneMeta = SEVEN_US_CLIMATE_ZONES[basePlumbing.climateZoneCategory] || SEVEN_US_CLIMATE_ZONES.ZONE_02_SOUTH_CENTRAL_EXPANSIVE_CLAY_HAIL_PLAINS;
  return {
    state: basePlumbing.state,
    areaCode: basePlumbing.areaCode,
    city: basePlumbing.city,
    regionId: basePlumbing.regionId,
    climateZoneCategory: basePlumbing.climateZoneCategory,
    zoneMetadata: zoneMeta,
    resolutionLayer: basePlumbing.resolutionLayer,
    subStateMetro: basePlumbing.subStateMetro,
    weatherOverlay: basePlumbing.weatherOverlay,
    decisionAlgorithmSteps: [
      'STEP_1_SUB_STATE_NPA_AREA_CODE: Instant <1ms lookup on caller/tenant 3-digit area code (e.g. 713 -> Houston Zone 3 Coastal vs 214 -> Dallas Zone 2 Clay/Hail vs 502 -> Kentucky Zone 4 Karst Transition).',
      'STEP_2_SPOKEN_PROPERTY_LOCATION_OVERRIDE: As soon as caller states service address, city, or ZIP (e.g. Maine 207 cell phone calling about a property in Houston 77027 or Phoenix 85001), Layer 2 overrides the cell phone area code and locks onto the physical property zone.',
      'STEP_3_LIVE_NOAA_WEATHER_OVERLAY: Real-time NOAA temperature & active warning check injects emergency freeze, hurricane surge, or wildfire smoke triage on top of the regional baseline.'
    ]
  };
}

/**
 * 1. Resolve Regional & Demographic Profile for ANY Series C Trade (Plumbing, HVAC, Roofing, Electrical, Dental, Legal PI)
 */
function resolveTradeRegionalProfile(options = {}) {
  const trade = String(options.trade || options.vertical || options.specialist || 'plumbing').toLowerCase().trim();
  const basePlumbing = plumbingRegionalEngine.resolveRegionalPlumbingProfile(options);

  if (trade === 'plumbing') {
    const stage1 = plumbingRegionalEngine.buildPreDispatchVisualJobPacket(Object.assign({}, options, { regionProfile: basePlumbing }));
    const stage2 = plumbingRegionalEngine.createQuoteFollowUpSequence(Object.assign({
      jobType: basePlumbing.topCallTypes[0],
      amountUsd: basePlumbing.avgEmergencyTicketUsd
    }, options));
    const stage3And4 = plumbingRegionalEngine.evaluatePostJobFollowUpAndReview(options);
    return {
      trade: 'plumbing',
      state: basePlumbing.state,
      areaCode: basePlumbing.areaCode,
      city: basePlumbing.city,
      regionId: basePlumbing.regionId,
      climateZoneCategory: basePlumbing.climateZoneCategory,
      resolutionLayer: basePlumbing.resolutionLayer,
      subStateMetro: basePlumbing.subStateMetro,
      weatherOverlay: basePlumbing.weatherOverlay,
      demographicTier: basePlumbing.demographicTier,
      profileName: basePlumbing.regionDisplayName,
      topCallTypes: basePlumbing.topCallTypes,
      photoChecklist: basePlumbing.photoChecklist,
      diagnosticQuestions: basePlumbing.regionalDiagnosticQuestions,
      lifecycle: { stage1, stage2, stage3And4 }
    };
  }

  const tradeMap = TRADE_REGIONAL_MATRIX[trade] || TRADE_REGIONAL_MATRIX.hvac;
  const normalizedRegionKey = basePlumbing.regionId === 'MIDWEST_RADON_SUMP_SEWER' ? 'NORTHEAST_FREEZE_BASEMENT' : basePlumbing.regionId;
  const regSpec = tradeMap[normalizedRegionKey] || tradeMap.SOUTH_CLAY_SLAB || tradeMap.DEFAULT;
  const lang = String(options.language || 'en').toLowerCase().startsWith('es') ? 'es' : 'en';
  const callerName = options.callerName || options.customerName || 'Valued Customer';
  const shopName = options.shopName || `Agent Angel ${trade.toUpperCase()} Partner`;

  const stage1 = {
    stage: 'STAGE_1_PRE_DISPATCH_VISUAL_PACKET',
    trade,
    state: basePlumbing.state,
    regionId: basePlumbing.regionId,
    climateZoneCategory: basePlumbing.climateZoneCategory,
    demographicTier: basePlumbing.demographicTier.tierId,
    requiredPhotos: regSpec.photoChecklist,
    regionalDiagnosticQuestion: regSpec.diagnosticQuestions[lang],
    demographicQualificationQuestion: basePlumbing.demographicTier.qualificationPrompt[lang],
    smsPrompt: `Hi ${callerName}, so our ${trade.toUpperCase()} specialist arrives at ${basePlumbing.city} fully prepared, please snap 2-3 quick photos here: https://portal.agentangel.io/upload-job-photos?trade=${trade}&state=${basePlumbing.state} (${regSpec.photoChecklist.join(' | ')})`
  };

  const stage2 = plumbingRegionalEngine.createQuoteFollowUpSequence({
    quoteId: options.quoteId || `QTE-${trade.toUpperCase()}-${Date.now()}`,
    customerName: callerName,
    shopName,
    city: basePlumbing.city,
    jobType: options.jobType || regSpec.defaultQuoteJobType,
    amountUsd: options.amountUsd || regSpec.avgReplacementQuoteUsd
  });

  const stage3And4 = plumbingRegionalEngine.evaluatePostJobFollowUpAndReview({
    jobId: options.jobId || `JOB-${trade.toUpperCase()}-${Date.now()}`,
    customerName: callerName,
    shopName,
    techName: options.techName || 'Lead Specialist',
    city: basePlumbing.city,
    jobType: options.jobType || regSpec.defaultQuoteJobType,
    customerReplyText: options.customerReplyText || 'Everything is working great!',
    starRating: options.starRating || 5
  });

  return {
    trade,
    state: basePlumbing.state,
    areaCode: basePlumbing.areaCode,
    city: basePlumbing.city,
    regionId: basePlumbing.regionId,
    climateZoneCategory: basePlumbing.climateZoneCategory,
    resolutionLayer: basePlumbing.resolutionLayer,
    subStateMetro: basePlumbing.subStateMetro,
    weatherOverlay: basePlumbing.weatherOverlay,
    demographicTier: basePlumbing.demographicTier,
    profileName: regSpec.profileName,
    primaryEquipment: regSpec.primaryEquipment,
    topCallTypes: regSpec.topCallTypes,
    photoChecklist: regSpec.photoChecklist,
    diagnosticQuestions: regSpec.diagnosticQuestions,
    lifecycle: { stage1, stage2, stage3And4 }
  };
}

/**
 * 2. Resolve Regional Auto & Property Claims Profile across All 7 US Zones
 *    (Explicitly distinguishing Houston Gulf Coast TX vs. Dallas North TX, Kentucky Zone 4A, Pacific Coast, Desert Southwest & Mountain West)
 */
function resolveClaimsRegionalProfile(options = {}) {
  const base = plumbingRegionalEngine.resolveRegionalPlumbingProfile(options);
  const st = base.state;
  const regId = base.regionId;

  let matrixEntry;
  if (st === 'TX' && regId === 'COASTAL_HIGH_WATER_TABLE') {
    matrixEntry = CLAIMS_REGIONAL_MATRIX.HOUSTON_GULF_COAST_HURRICANE_FLOOD_TX_4101;
  } else if (regId === 'TRANSITION_KARST_OHIO_VALLEY' || ['KY', 'TN', 'WV', 'VA', 'NC', 'MO', 'AR', 'MD', 'DE'].includes(st)) {
    matrixEntry = CLAIMS_REGIONAL_MATRIX.KENTUCKY_OHIO_VALLEY_TRANSITION_PIP_DEER_HAIL;
  } else if (regId === 'ARID_HARD_WATER_CALICHE' || ['AZ', 'NV', 'NM'].includes(st)) {
    matrixEntry = CLAIMS_REGIONAL_MATRIX.SOUTHWEST_DESERT_MONSOON_HABOOB_GLASS;
  } else if (regId === 'PACIFIC_SEISMIC_WILDFIRE_MARINE' || ['CA', 'OR', 'WA'].includes(st)) {
    matrixEntry = CLAIMS_REGIONAL_MATRIX.PACIFIC_WILDFIRE_SEISMIC_ATMOSPHERIC_RIVER;
  } else if (regId === 'MOUNTAIN_HIGH_ALTITUDE_FREEZE_HAIL' || ['CO', 'UT', 'WY', 'MT', 'ID'].includes(st)) {
    matrixEntry = CLAIMS_REGIONAL_MATRIX.MOUNTAIN_FRONT_RANGE_HAIL_BLACK_ICE_WILDLIFE;
  } else if (regId === 'COASTAL_HIGH_WATER_TABLE' || ['FL', 'LA', 'MS', 'AL', 'SC', 'GA'].includes(st)) {
    matrixEntry = CLAIMS_REGIONAL_MATRIX.FLORIDA_COASTAL_HURRICANE_PIP;
  } else if (['ME', 'NH', 'VT', 'MA', 'NY', 'CT', 'RI', 'PA', 'NJ', 'MI', 'MN', 'WI', 'IL', 'IN', 'OH', 'IA', 'ND', 'SD'].includes(st)) {
    matrixEntry = CLAIMS_REGIONAL_MATRIX.NORTHEAST_WINTER_ICE_DEER_MEDPAY;
  } else {
    matrixEntry = CLAIMS_REGIONAL_MATRIX.TX_CONVECTIVE_HAIL_FLOOD_TORT;
  }

  return Object.assign({
    state: st,
    areaCode: base.areaCode,
    city: base.city,
    resolutionLayer: base.resolutionLayer,
    weatherOverlay: base.weatherOverlay
  }, matrixEntry);
}

/**
 * 3. Build the Claims Demo-to-Meeting Conversion Plan & Hybrid Human/AI Meeting #1 Architecture
 */
function buildClaimsDemoToMeetingConversionPlan(options = {}) {
  const callerName = options.callerName || 'Claims Executive';
  const carrierName = options.carrierName || 'Regional Insurance Carrier';
  const callerRole = options.callerRole || 'VP_CLAIMS';
  const bottleneck = options.pinpointedBottleneck || 'Catastrophe Surge & 2%-6% Manual QA Audit Blindspot';
  const meetingFormat = options.meetingFormatPreference || 'HUMAN_VIDEO_OR_IN_PERSON_EXECUTIVE_BRIEFING';
  const claimsRegion = resolveClaimsRegionalProfile(options);

  return {
    carrierName,
    callerName,
    callerRole,
    pinpointedBottleneck: bottleneck,
    regionalClaimsProfile: claimsRegion,
    carrierTurnOffGuard: {
      rule: 'NEVER_BOT_ONLY_IN_CARRIER_FOLLOWUP_MEETING',
      rationale: 'Insurance carriers & TPAs bring 3-to-6 executives (Claims VP, QA Director, Guidewire IT, Legal/SIU) to Meeting #1 and require fiduciary human counterparty accountability. Call #1 is 100% autonomous AI (proving the voice product); Meeting #1 is 80% Human Principal Architect (Video or In-Person) + 20% Live Custom AI Sandbox.',
      humanPresenceGuaranteed: true,
      supportedFormats: ['LIVE_HUMAN_VIDEO_WALKTHROUGH_ZOOM_TEAMS', 'IN_PERSON_ON_SITE_EXECUTIVE_BRIEFING']
    },
    stage1_Call1SelfServeDemo: {
      surface: 'Inbound Phone Call (+14699166767) + Instant Mid-Call SMS Single Demo Link',
      durationMinutes: 6,
      leadPersona: '100% Autonomous Matthew (Executive Walkthrough Host) + AI Agent Angel (FNOL Specialist)',
      whatIsPresented: [
        '1. Live interactive FNOL roleplay (Collision, Hail, Flood, or Regional Deer/Ice peril) with 2nd Listener street/peril validation',
        '2. Instant mid-call SMS delivery of the Single Unified Demo Link (/call/:callSid?t=:token)',
        '3. Live Claim Call Summary Report + Automated Vector Scene Diagram SVG + SIU EXIF/NOAA Weather Forensics',
        '4. 108-Factor AxiRate Scorecard (72 Live Rep Call factors + 36 Multi-Call Claim-File Audit Add-On factors)',
        '5. AngelText Two-Way Twilio SMS/MMS Adjuster Workbench preview'
      ],
      fourConversionQuestionsAskedOnCall: [
        'Q1 (Role & Champion): What is your role at the carrier or TPA?',
        'Q2 (Primary Bottleneck): Which bottleneck impacts you most — CAT/After-Hours Surge, the 2%-6% QA Audit Blindspot, High LAE, or SIU Photo Fraud?',
        'Q3 (Stakeholder Mapping): Who else on your Claims leadership, QA rubric, or Guidewire/Duck Creek IT team should join our 15-minute walkthrough (or would you like our forwardable Boss Intro Email)?',
        'Q4 (Human Meeting Format & Window): Would your team prefer a live video session or an in-person visit with our human Principal Solutions Architect, and what day/time window works best?'
      ]
    },
    stage2_AsyncPreMeetingSetup: {
      surface: '4-Step Digital Onboarding Questionnaire inside the Single Demo Link (plus Optional Matthew Voice Concierge)',
      purpose: 'Obtains technical & compliance setup details asynchronously so Call #1 stays crisp and Meeting #1 starts with a working custom sandbox',
      eightScopingQuestionsObtained: [
        '1. Core Claims System Target (Guidewire ClaimCenter, Duck Creek, Sapiens, or Custom REST / ACORD 125 & 140 XML)',
        '2. Intake vs. Warm-Transfer Boundary (Full FNOL vs. 4-field triage + warm transfer to human CSR vs. overnight 1st-in-line morning queue)',
        '3. Customizing the 44 Carrier-Configurable AxiRate Factors (mapping internal QA rubric & 24-hour contact KPIs)',
        '4. Multi-Call File Audit Add-On Scope (comparing recorded statements vs. adjuster claim notes vs. police reports)',
        '5. Regional Peril & Statutory Rules (7-Zone US Climate/Peril Matrix + State Statutory Overlay)',
        '6. SIU Photo & Tow Bill Validation Thresholds (Haversine GPS radius tolerance, EXIF timestamp window, municipal storage caps)',
        '7. AngelText Two-Way SMS & Secondary Backup Operator Out-of-Office Escalation Rules',
        '8. Data Residency & Retention Mode (Zero-Data-Retention Pass-Through TTL=0 to carrier AWS S3/Azure/Guidewire vs. Isolated Container vs. On-Prem Ollama Appliance)'
      ]
    },
    stage3_Meeting1ExecutiveWalkthrough: {
      surface: meetingFormat,
      durationMinutes: 15,
      leadPersona: '80% Human Principal Solutions Architect (12 mins) + 20% Live Custom Matthew/Angel Sandbox Co-Pilot (3 mins)',
      whatIsPresentedInMeeting1: [
        'Minutes 0-4 (Human Executive Alignment): Review Call #1 audit packet & carrier-specific LAE / QA / CAT-surge ROI model',
        'Minutes 4-7 (3-Minute Live Custom Sandbox Co-Pilot): Demonstrate carrier\'s own vanity portal (e.g. carrier.aiagentangel.com), custom regional peril questions, and supervisor live call whisper/takeover',
        'Minutes 7-11 (Live Core-System & Security Architecture): Live ACORD 125/140 XML webhook push into Guidewire/Duck Creek + TTL=0 Zero-Data-Retention & TX §4101 Preliminary compliance proof',
        'Minutes 11-15 (30-Day $0 Pilot Charter): Finalize Weeks 1-2 ACORD mapping, Weeks 3-5 44-factor QA tuning, and Weeks 6-8 parallel shadow audit rollout'
      ]
    }
  };
}

/**
 * 4. Evaluate Spoken Carrier Question About "Human vs. Bot in Follow-Up Meetings" or Regional Claims Differences
 */
function evaluateCarrierMeetingExpectationTurn(options = {}) {
  const text = String(options.utterance || options.speech || '').trim();
  const lower = text.toLowerCase();
  const lang = String(options.language || 'en').toLowerCase().startsWith('es') ? 'es' : 'en';
  const plan = buildClaimsDemoToMeetingConversionPlan(options);

  if (/\b(human|real person|in[- ]?person|zoom|teams|meeting with a bot|talk to a bot|who runs the meeting|who leads the walkthrough|turn off|executive meeting|face to face)\b/i.test(lower)) {
    const spoken = lang === 'es'
      ? 'Excelente pregunta — y queremos ser cien por ciento claros: mientras que esta llamada inicial de demostración es conducida por mí y por Angel para que usted pruebe nuestra tecnología de voz en tiempo real, su primera reunión ejecutiva de seguimiento de 15 minutos SIEMPRE es dirigida por nuestro Arquitecto Principal humano — ya sea por videollamada en Zoom o Teams o en persona en sus oficinas. En esa sesión con nuestro equipo humano, conectamos su entorno personalizado durante 3 minutos para mostrar sus 44 factores de calidad de AxiRate y la integración en vivo con Guidewire o Duck Creek. ¿Prefiere su equipo una sesión por video o una reunión presencial?'
      : "Great question — and I want to be one hundred percent clear: while today's initial phone demo is hosted by me and Angel so you can audition our voice technology firsthand, your 15-minute follow-up executive walkthrough is ALWAYS led by our human Principal Solutions Architect — either face-to-face on Zoom or Microsoft Teams, or in person at your offices. During that human-led session, our architect brings up a custom sandbox pre-configured from your 4-step Onboarding Questionnaire for a 3-minute live proof of your 44 customized AxiRate QA factors and live Guidewire or Duck Creek webhook push. Would your leadership team prefer a human-led video walkthrough or an in-person briefing?";
    return {
      matchedTopic: 'HUMAN_LED_MEETING_ASSURANCE',
      humanPresenceGuaranteed: true,
      conversionPlan: plan,
      spokenResponse: spoken
    };
  }

  if (/\b(maine|northeast|deer|black ice|ice dam|florida|hurricane|pip|no[- ]?fault|kentucky|houston|dallas|california|wildfire|phoenix|denver|regional|different states?)\b/i.test(lower)) {
    const spoken = lang === 'es'
      ? 'Adaptamos el árbol de preguntas de Angel en las 7 zonas climáticas de EE. UU. y el marco regulatorio de cada estado sin adjudicar cobertura: por ejemplo, separamos Dallas (granizo y arcilla expansiva) de Houston (inundación de bayous y certificados de viento TWIA WPI-8 bajo el Código de Texas §4101). En Kentucky aplicamos la Zona de Transición 4A (PIP de elección de $10,000, choques con venados y tormentas del Valle de Ohio). En Maine distinguimos contacto directo con venados frente a girar en hielo negro; en Florida la ventana médica PIP de 14 días; y en el Oeste cubrimos incendios forestales en California, tormentas de polvo en Arizona y granizo de gran altitud en Colorado.'
      : "Angel adapts her peril question tree across 7 distinct US climate zones and state statutory rules without ever crossing into coverage adjudication: for example, within Texas alone we separate Dallas North Texas hail swarms from Houston Gulf Coast bayou flooding and Texas Windstorm WPI-8 roof certificates while keeping Texas Section 4101 Preliminary compliance on both. In Kentucky's Transition Zone 4A, she combines $10,000 Choice No-Fault PIP facts with rural whitetail deer-strike and Ohio Valley tornado/hail branching. In Maine, she separates direct physical contact with a deer from swerving on black ice into a tree or guardrail; in Florida, she tracks the 14-day PIP medical window; and across the West she handles California wildfire smoke/ash, Arizona monsoon haboobs and full-glass windshields, and Colorado Front Range hail.";
    return {
      matchedTopic: 'REGIONAL_CLAIMS_PERIL_MATRIX',
      regionalProfile: plan.regionalClaimsProfile,
      spokenResponse: spoken
    };
  }

  return {
    matchedTopic: 'DEMO_TO_MEETING_CONVERSION_OVERVIEW',
    humanPresenceGuaranteed: true,
    conversionPlan: plan,
    spokenResponse: lang === 'es'
      ? 'Para convertir esta demostración en su piloto gratuito de 30 días sin quitarle tiempo hoy, solo confirmamos quiénes de su equipo de Reclamos, Calidad o TI se unirán a una sesión de 15 minutos con nuestro Arquitecto Principal humano, mientras que el Cuestionario de Incorporación de 4 pasos en su enlace único nos permite preconfigurar sus reglas de Guidewire y sus 44 factores de AxiRate antes de la reunión.'
      : "To move from today's phone demo to your zero-cost 30-day pilot without keeping you on a long call, we simply confirm which Claims, QA, or IT stakeholders should join a 15-minute session with our human Principal Solutions Architect — while the 4-step Onboarding Questionnaire inside your single demo link lets your team pre-select your Guidewire or Duck Creek webhook settings and 44 custom AxiRate factors ahead of time."
  };
}

/**
 * 5. The 4-Pillar Sales Team Knowledge, Action & Process Enforcer for the 8 Self-Selling Functions (FN_01..FN_08)
 *    Mechanically embeds the 8 Self-Selling Functions into:
 *      - Pillar A: Pre-Call Knowledge & Outbound Dossier (Second Brain + NotebookLM Card Injection)
 *      - Pillar B: In-Call Real-Time Session Checklist State Machine & Whisper Prompting
 *      - Pillar C: Post-Call Automatic Gap-Fill Recovery Drip (Day 0 SMS/Email covers any skipped function)
 *      - Pillar D: AxiSales 8/8 QA Scorecard & CRM Stage-Gate Enforcement
 */
function buildSalesTeam8FunctionPlaybookAndAudit(options = {}) {
  const trade = String(options.trade || options.vertical || options.specialist || 'plumbing').toLowerCase().trim();
  const regionalProfile = trade === 'claims'
    ? resolveClaimsRegionalProfile(options)
    : resolveTradeRegionalProfile(Object.assign({}, options, { trade }));

  const completedSet = new Set(Array.isArray(options.completedFunctions) ? options.completedFunctions : []);
  if (options.roleplayCompleted) completedSet.add('FN_01_ROLEPLAY_AUDITION');
  if (options.midCallSmsSent) completedSet.add('FN_02_MID_CALL_PHONE_BUZZ');
  if (options.regionalProfileLoaded !== false) completedSet.add('FN_03_REGIONAL_DEMOGRAPHIC_FLUENCY');
  if (options.photoChecklistShown) completedSet.add('FN_04_PRE_DISPATCH_VISUAL_TRIAGE');
  if (options.quoteAndReviewLifecycleShown) completedSet.add('FN_05_QUOTE_AND_POST_JOB_LIFECYCLE');
  if (options.authorityAndFeeGuardShown) completedSet.add('FN_06_AUTHORITY_AND_FEE_GUARD');
  if (options.unitEconomicsRoiShown) completedSet.add('FN_07_UNIT_ECONOMICS_ROI_CLOSER');
  if (options.star72AndNotebookLmShown) completedSet.add('FN_08_ZERO_IT_STAR72_ONBOARDING');

  const allFunctions = plumbingRegionalEngine.EIGHT_SELF_SELLING_BOT_FUNCTIONS;
  const completedFunctions = allFunctions.filter(f => completedSet.has(f.id)).map(f => f.id);
  const missingFunctions = allFunctions.filter(f => !completedSet.has(f.id));
  const nextRequiredFunction = missingFunctions.length > 0 ? missingFunctions[0] : null;

  const avgTicket = regionalProfile.avgEmergencyTicketUsd || 1850;

  // Pillar A: Pre-Call Knowledge & Outbound Dossier
  const pillarA_PreCallKnowledgeDossier = {
    secondBrainSotRef: 'SALES_AGENT_BOTS_AND_REGIONAL_PLUMBING_LIFECYCLE_TRIO_RESEARCH.md',
    resolvedCity: regionalProfile.city,
    climateZoneCategory: regionalProfile.climateZoneCategory,
    resolutionLayer: regionalProfile.resolutionLayer,
    preCallOpeningHook: `In ${regionalProfile.city} (${regionalProfile.climateZoneCategory}), we pre-load ${regionalProfile.profileName || regionalProfile.displayName} so your callers immediately hear local expertise, get a 1-tap SMS photo link, and enter automated Day 1/3/7 quote follow-up and 24-hour Google review workflows.`,
    singleSavedJobRoiAnchor: `1 saved emergency job in ${regionalProfile.city} (~$${avgTicket.toLocaleString()}) pays for 18+ months of the $100/mo Founding Member plan (14-Day $0 Risk-Free Pilot).`
  };

  // Pillar B: In-Call Action State Machine & Rep/Bot Whisper Prompt
  const WHISPER_PROMPTS = {
    FN_01_ROLEPLAY_AUDITION: `Invite the prospect into a 45-second live roleplay as a customer in ${regionalProfile.city} before pitching features.`,
    FN_02_MID_CALL_PHONE_BUZZ: `Trigger the sub-3-second mid-call SMS link (/call/:callSid?t=:token) so their phone buzzes in their hand right now.`,
    FN_03_REGIONAL_DEMOGRAPHIC_FLUENCY: `Highlight the ${regionalProfile.climateZoneCategory} call profile loaded for ${regionalProfile.city}.`,
    FN_04_PRE_DISPATCH_VISUAL_TRIAGE: `Point out the 3-photo pre-dispatch checklist (1: leak/problem area, 2: equipment serial/rating plate, 3: shutoff/panel).`,
    FN_05_QUOTE_AND_POST_JOB_LIFECYCLE: `Explain Stage 2 (Day 1/3/7 unclosed quote SMS recovery) + Stage 3/4 (24h post-job check & sentiment-gated 5-star Google review).`,
    FN_06_AUTHORITY_AND_FEE_GUARD: `Confirm homeowner vs. tenant/landlord decision authority and frame the $89-$129 diagnostic fee waiver.`,
    FN_07_UNIT_ECONOMICS_ROI_CLOSER: `Anchor the $100/mo Founding Lock & 14-day $0 pilot to 1 saved $${avgTicket.toLocaleString()} emergency job in ${regionalProfile.city}.`,
    FN_08_ZERO_IT_STAR72_ONBOARDING: `Reassure them that setup takes 3 minutes via *72/*71 call forwarding and saves into their isolated Private NotebookLM SOT.`
  };

  const pillarB_InCallActionStateMachine = {
    completedCount: completedFunctions.length,
    totalRequired: 8,
    completedFunctions,
    missingFunctionIds: missingFunctions.map(f => f.id),
    nextBestActionFunction: nextRequiredFunction ? nextRequiredFunction.id : 'ALL_8_FUNCTIONS_COMPLETED_PROCEED_TO_PILOT_CLOSE',
    inCallWhisperPrompt: nextRequiredFunction
      ? WHISPER_PROMPTS[nextRequiredFunction.id]
      : `All 8 self-selling functions verified! Ask for the 14-day $0 pilot activation or 15-minute walkthrough.`
  };

  // Pillar C: Post-Call Automatic Gap-Fill Recovery Drip (ensures 100% of leads receive any skipped proof)
  const gapFillBullets = missingFunctions.map(f => ({
    functionId: f.id,
    title: f.name,
    gapFillAction: WHISPER_PROMPTS[f.id]
  }));

  const pillarC_PostCallGapFillRecovery = {
    gapFillRequired: missingFunctions.length > 0,
    autoInjectedIntoDay0SmsAndEmail: true,
    missingFunctionsCoveredByDrip: gapFillBullets,
    day0GapFillSmsText: missingFunctions.length === 0
      ? `Hi ${options.callerName || 'Partner'}, here is your complete ${regionalProfile.city} live demo packet, 4-stage photo/quote/review workflow, and 3-minute *72 pilot activation link: https://portal.agentangel.io/onboarding`
      : `Hi ${options.callerName || 'Partner'}, thanks for testing Agent Angel for ${regionalProfile.city}! Inside your demo link we also unlocked the ${missingFunctions.length} workflows we didn't get to finish on the call (${missingFunctions.map(f => f.id.replace(/^FN_\d+_/, '')).join(', ')}): https://portal.agentangel.io/onboarding`
  };

  // Pillar D: AxiSales 8/8 QA Scorecard & CRM Stage-Gate
  const liveScorePct = Math.round((completedFunctions.length / 8) * 100);
  const effectiveCoverageAfterGapFillPct = 100;

  const pillarD_AxiSalesQaAndCrmGate = {
    liveInCallScore: `${completedFunctions.length}/8 (${liveScorePct}%)`,
    effectiveCoverageWithDay0GapFill: `8/8 (${effectiveCoverageAfterGapFillPct}%)`,
    crmStageGateRule: 'BLOCK_DEMO_COMPLETE_WITHOUT_8_FUNCTION_PROOF_OR_GAP_FILL',
    crmStageGatePassed: completedFunctions.length === 8 || pillarC_PostCallGapFillRecovery.autoInjectedIntoDay0SmsAndEmail === true
  };

  return {
    architecture: 'FOUR_PILLAR_SALES_KNOWLEDGE_ACTION_PROCESS_ENFORCER',
    pillarA_PreCallKnowledgeDossier,
    pillarB_InCallActionStateMachine,
    pillarC_PostCallGapFillRecovery,
    pillarD_AxiSalesQaAndCrmGate
  };
}

module.exports = {
  SEVEN_US_CLIMATE_ZONES,
  TRADE_REGIONAL_MATRIX,
  CLAIMS_REGIONAL_MATRIX,
  resolveUnifiedGeoClimateDecision,
  resolveTradeRegionalProfile,
  resolveClaimsRegionalProfile,
  buildClaimsDemoToMeetingConversionPlan,
  evaluateCarrierMeetingExpectationTurn,
  buildSalesTeam8FunctionPlaybookAndAudit
};
