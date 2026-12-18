'use strict';
// PRICING-TIERS-TRADES-SINGLE-LINE-01 — canonical commercial trades pricing ([JD RULING 12-01]).
// Aligned 1:1 with DHV CORP/Series_C/Trades_And_Services/Plumbing/04_Sales_Pipelines/PRICING_SOT.json
// and data/pricing/TRADES_PRICING_SOT.json:
//   - 14-Day Free Trial (zero card required)
//   - Founding / Christmas / First-Call Special: $99/mo ($100/mo legacy founding also honored)
//   - Standard (Single SMB Plumber, without AxiRate): $249/mo
//   - Team + AxiRate (Plumber + Office Employee): $449/mo
//   - Multi-Truck (>2 trucks or >1 office seat): Custom quote (null public fixed price)
//   - Backed by the 30-Day Program-Performance Money-Back Guarantee enforced in code by
//     scripts/trades_billing_ops_engine.js and data/compliance/HUMAN_DECISION_RULES.json#R1.

const TRADES_GUARANTEE_POLICY = Object.freeze({
  id: '30_day_program_performance_money_back_guarantee',
  status: 'funded_by_coded_refund_rule_R1',
  days: 30,
  ruleId: 'R1',
  ruleSource: 'data/compliance/HUMAN_DECISION_RULES.json',
  billingEngine: 'scripts/trades_billing_ops_engine.js',
  autoRefundMaxUsd: 500,
  discloseInternalThresholdToCustomer: false,
  validatedFailureCategories: Object.freeze([
    'missed_or_failed_calls',
    'broken_call_forwarding',
    'bot_error_in_call_logs',
  ]),
  copy: Object.freeze({
    en: '30-Day Program-Performance Money-Back Guarantee: if call logs confirm missed or failed calls, broken call forwarding, or bot errors in your first 30 days, your subscription payment is refunded under our validated performance policy.',
    es: 'Garantía de Devolución de 30 Días por Desempeño del Programa: si los registros de llamadas confirman llamadas perdidas o fallidas, fallas en el desvío o errores del asistente durante sus primeros 30 días, reembolsamos su pago mensual.',
  }),
});

const TRADES_OFFER_TERMS = {
  trialDays: 14,
  cardRequiredForTrial: false,
  introFirst30DaysUsd: 99,
  foundingLegacyMonthlyUsd: 100,
  standardMonthlyUsd: 249,
  teamAxiRateMonthlyUsd: 449,
  multiTruckMonthlyUsd: null,
  multiTruckPricingMode: 'custom_quote',
  moneyBackGuaranteeDays: 30,
  moneyBackGuaranteeType: TRADES_GUARANTEE_POLICY.id,
  moneyBackGuaranteeRuleId: TRADES_GUARANTEE_POLICY.ruleId,
  moneyBackGuaranteeRuleSource: TRADES_GUARANTEE_POLICY.ruleSource,
  moneyBackGuaranteeBillingEngine: TRADES_GUARANTEE_POLICY.billingEngine,
  moneyBackGuaranteeAutoRefundCapUsd: TRADES_GUARANTEE_POLICY.autoRefundMaxUsd,
  moneyBackGuaranteeDiscloseCapToCustomer: false,
  moneyBackGuaranteeValidatedFailureCategories: TRADES_GUARANTEE_POLICY.validatedFailureCategories,
};

const TRADES_PRICING_TIERS = [
  {
    id: 'intro_first_30_days',
    checkoutTierKey: 'founding_99',
    name: 'Founding / First-Call Special',
    priceMinMonthly: 99,
    priceMaxMonthly: 99,
    monthlyUsd: 99,
    legacyFoundingMonthlyUsd: 100,
    introFirst30DaysUsd: 99,
    trialDays: 14,
    includesAxiRate: false,
    stripePriceId: 'pending_gate_1_stripe_price_creation',
    stripePriceStatus: 'pending_gate_1_stripe_price_creation',
    trucks: { min: 1, max: 1 },
    features: [
      '14-day free trial (zero card required)',
      '$99/mo Founding / Christmas / first-call promo rate',
      '24/7 Ring-1 EN/ES answering (*72 / *71)',
      'Emergency leak & shut-off valve guidance',
      'Consented missed-call SMS text-back & photo link',
      'Closing add-on tools included as needed on first call',
    ],
  },
  {
    id: 'single_smb_plumber_no_axirate',
    checkoutTierKey: 'standard_249',
    name: 'Standard (Single Plumber, No AxiRate)',
    priceMinMonthly: 249,
    priceMaxMonthly: 249,
    monthlyUsd: 249,
    introFirst30DaysUsd: 99,
    trialDays: 14,
    includesAxiRate: false,
    stripePriceId: 'pending_gate_1_stripe_price_creation',
    stripePriceStatus: 'pending_gate_1_stripe_price_creation',
    trucks: { min: 1, max: 1 },
    features: [
      '14-day free trial (zero card required)',
      '24/7 Ring-1 EN/ES answering (*72 / *71)',
      'Emergency leak & shut-off valve guidance',
      'Consented missed-call SMS text-back & photo link',
      'Appointment window booking & owner Call Summary (no AxiRate)',
    ],
  },
  {
    id: 'plumber_plus_office_axirate',
    checkoutTierKey: 'team_axirate_449',
    name: 'Team + AxiRate (Plumber + Office Employee)',
    priceMinMonthly: 449,
    priceMaxMonthly: 449,
    monthlyUsd: 449,
    introFirst30DaysUsd: 99,
    trialDays: 14,
    includesAxiRate: true,
    stripePriceId: 'pending_gate_1_stripe_price_creation',
    stripePriceStatus: 'pending_gate_1_stripe_price_creation',
    trucks: { min: 1, max: 2 },
    features: [
      'Everything in Standard ($249/mo)',
      'AxiRate™ daytime office & CSR call auditing & coaching',
      'Live In-Call Photo Triage Webview',
      'ServiceTitan, Housecall Pro & Jobber webhooks',
      'Google LSA Review Engine',
    ],
  },
  {
    id: 'multi_truck_custom',
    checkoutTierKey: 'multi_truck_custom',
    name: 'Multi-Truck Custom Fleet',
    priceMinMonthly: null,
    priceMaxMonthly: null,
    monthlyUsd: null,
    pricingMode: 'custom_quote',
    introFirst30DaysUsd: 99,
    trialDays: 14,
    includesAxiRate: true,
    stripePriceId: null,
    stripePriceStatus: 'custom_quote_only',
    trucks: { min: 3, max: Infinity },
    features: [
      'Everything in Team + AxiRate',
      'Custom multi-truck & multi-seat routing',
      'Full bi-directional CRM sync (ServiceTitan, Jobber, Housecall Pro)',
      'Custom quote tailored to fleet size & call volume',
    ],
  },
];

const TIER_BY_ID = Object.fromEntries(TRADES_PRICING_TIERS.map((t) => [t.id, t]));
// Non-enumerable backward-compatible aliases mapping superseded tier keys to their [JD RULING 12-01] replacements.
Object.defineProperties(TIER_BY_ID, {
  founding: { value: TIER_BY_ID.intro_first_30_days, enumerable: false },
  standard: { value: TIER_BY_ID.single_smb_plumber_no_axirate, enumerable: false },
  team_axirate: { value: TIER_BY_ID.plumber_plus_office_axirate, enumerable: false },
  solo: { value: TIER_BY_ID.single_smb_plumber_no_axirate, enumerable: false },
  growth: { value: TIER_BY_ID.plumber_plus_office_axirate, enumerable: false },
  call_center_pro: { value: TIER_BY_ID.multi_truck_custom, enumerable: false },
});

const FOUNDING_SIGNALS = /\b(founding|founder|christmas|xmas|holiday|first[- ]call|promo|special offer|launch special|fundador|navidad|oferta especial|primera llamada)\b/i;
const SOLO_SIGNALS = /\b(solo|one.?man|single.?line|single plumber|one truck|just me|by myself|owner.?operator|under 5|less than 5|<5|no office|without axirate|yo solo|un solo cami[oó]n|un solo plomero|una sola l[ií]nea)\b/i;
const GROWTH_SIGNALS = /\b(office (?:staff|employee|person|csr|admin|manager)|dispatcher|csr|axirate|compliance audit\w*|csr audit\w*|call audit\w*|personal de oficina|emplead[oa] de oficina|despachador\w*|auditor[ií]a)\b/i;
const PRO_SIGNALS = /\b(multi.?truck|multi.?line|multiple (?:trucks|lines|vans)|fleet|call center|varios camiones|varias camionetas|varias l[ií]neas|flota|centro de llamadas)\b/i;

const NUM_WORDS = {
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  un: 1, uno: 1, una: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10,
};

function parseTruckCount(text) {
  if (!text) return null;
  const m = String(text).toLowerCase().match(/\b(\d{1,3}|one|two|three|four|five|six|seven|eight|nine|ten|un|uno|una|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez)\s+(trucks?|vans?|techs?|technicians?|crews?|lines?|cami[oó]n(es)?|camionetas?|t[eé]cnicos?|l[ií]neas?)\b/);
  if (!m) return null;
  const n = /^\d+$/.test(m[1]) ? parseInt(m[1], 10) : NUM_WORDS[m[1]];
  return Number.isFinite(n) && n > 0 ? n : null;
}

function tierForTrucks(n) {
  if (!Number.isFinite(n) || n <= 1) return TIER_BY_ID.single_smb_plumber_no_axirate;
  if (n === 2) return TIER_BY_ID.plumber_plus_office_axirate;
  return TIER_BY_ID.multi_truck_custom;
}

const RANK = {
  intro_first_30_days: 0,
  single_smb_plumber_no_axirate: 1,
  plumber_plus_office_axirate: 2,
  multi_truck_custom: 3,
};

// Default (no signal) is Standard single SMB plumber ($249/mo), never Multi-Truck.
function recommendTier(query, opts = {}) {
  const text = String(query || '');
  const explicitTrucks = Number.isFinite(opts.trucks)
    ? opts.trucks
    : (Number.isFinite(Number(opts.truckCount)) && opts.truckCount !== '' && opts.truckCount != null ? Number(opts.truckCount) : null);
  let trucks = explicitTrucks != null ? explicitTrucks : parseTruckCount(text);
  if (trucks == null && SOLO_SIGNALS.test(text)) trucks = 1;

  const addOns = [text].concat(opts.addOns || []).join(' ');
  if (opts.promo === true || (FOUNDING_SIGNALS.test(addOns) && (trucks == null || trucks <= 1) && !PRO_SIGNALS.test(addOns) && !GROWTH_SIGNALS.test(addOns))) {
    return { tier: TIER_BY_ID.intro_first_30_days, reason: 'promo:founding_99', trucks: trucks || 1 };
  }

  let tier = trucks != null ? tierForTrucks(trucks) : TIER_BY_ID.single_smb_plumber_no_axirate;
  let reason = trucks != null ? `truck_count:${trucks}` : 'default_standard_249';

  if (PRO_SIGNALS.test(addOns) && RANK[tier.id] < RANK.multi_truck_custom) {
    tier = TIER_BY_ID.multi_truck_custom;
    reason = 'fleet:multi_truck_custom';
  } else if ((GROWTH_SIGNALS.test(addOns) || Boolean(opts.hasOfficeCsrStaff)) && RANK[tier.id] < RANK.plumber_plus_office_axirate) {
    tier = TIER_BY_ID.plumber_plus_office_axirate;
    reason = 'office_axirate:team_449';
  }
  return { tier, reason, trucks };
}

function formatPrice(tier, lang = 'en') {
  if (!tier || tier.priceMinMonthly == null) {
    return lang === 'es' ? 'Cotización personalizada' : 'Custom quote';
  }
  const unit = lang === 'es' ? '/mes' : '/mo';
  return tier.priceMinMonthly === tier.priceMaxMonthly
    ? `$${tier.priceMinMonthly}${unit}`
    : `$${tier.priceMinMonthly}–$${tier.priceMaxMonthly}${unit}`;
}

const PRICING_COPY = {
  en: {
    quote: `Every shop starts with a 14-day free trial with zero card required, with a $99/mo Founding & first-call special available. For your business it's our {NAME} plan ({PRICE}: {FEATURES}), backed by our 30-Day Program-Performance Money-Back Guarantee covering any validated missed or failed calls, broken call forwarding, or bot errors in call logs.`,
    ladder: `Every plan starts with a 14-day free trial (zero card required), backed by our 30-Day Program-Performance Money-Back Guarantee on validated call-log performance. Published tiers are: Founding / First-Call Special at $99/mo, Standard (single SMB plumber, without AxiRate) at $249/mo, Team + AxiRate (plumber + office employee) at $449/mo, and Multi-Truck Fleet by custom quote.`,
  },
  es: {
    quote: `Todo negocio comienza con 14 días de prueba gratis sin tarjeta, con tarifa Fundador de $99/mes disponible en la primera llamada. Para su operación corresponde nuestro plan {NAME} ({PRICE}: {FEATURES}), respaldado por nuestra Garantía de Devolución de 30 Días por Desempeño del Programa ante llamadas perdidas o fallidas, fallas de desvío o errores del asistente verificados en registros.`,
    ladder: `Todos los planes comienzan con una prueba gratuita de 14 días sin tarjeta, con Garantía de Devolución de 30 Días por Desempeño del Programa ante fallas verificadas en registros de llamadas. Los planes son: Fundador / Primera Llamada a $99/mes, Estándar (plomero individual, sin AxiRate) a $249/mes, Equipo + AxiRate (plomero + personal de oficina) a $449/mes, y Flota Multi-Camión bajo cotización personalizada.`,
  },
};

function pricingAnswer(query, lang = 'en', opts = {}) {
  const normalizedLang = lang === 'es' ? 'es' : 'en';
  const copy = PRICING_COPY[normalizedLang];
  const { tier, reason, trucks } = recommendTier(query, opts);
  const formattedPrice = formatPrice(tier, normalizedLang);
  const text = copy.quote
    .replace('{NAME}', tier.name)
    .replace('{PRICE}', formattedPrice)
    .replace('{FEATURES}', tier.features.join(', '));
  return {
    tierId: tier.id,
    checkoutTierKey: tier.checkoutTierKey,
    price: formatPrice(tier, 'en'),
    localizedPrice: formattedPrice,
    monthlyUsd: tier.monthlyUsd,
    includesAxiRate: tier.includesAxiRate,
    introFirst30DaysUsd: TRADES_OFFER_TERMS.introFirst30DaysUsd,
    trialDays: TRADES_OFFER_TERMS.trialDays,
    moneyBackGuaranteeDays: TRADES_OFFER_TERMS.moneyBackGuaranteeDays,
    moneyBackGuaranteeType: TRADES_GUARANTEE_POLICY.id,
    moneyBackGuaranteeRuleId: TRADES_GUARANTEE_POLICY.ruleId,
    reason,
    trucks,
    text,
    ladder: copy.ladder,
  };
}

const PRICING_QUESTION = /\b(how much|price|pricing|cost|costs|rate|plans?|tiers?|per month|monthly|cu[aá]nto (cuesta|cobran|vale)|precios?|planes?|al mes|mensual)\b/i;
function isPricingQuestion(speech) { return !!speech && PRICING_QUESTION.test(speech); }

const GEO_DEMOGRAPHIC_TRADES_TIERS = {
  FOUNDING_PROMO_99: {
    id: 'intro_first_30_days',
    checkoutTierKey: 'founding_99',
    name: 'Founding / Christmas / First-Call Promo',
    monthlyPriceUsd: 99,
    legacyFoundingMonthlyUsd: 100,
    introFirst30DaysUsd: 99,
    trialDays: 14,
    listAnchorUsd: 249,
    stripePriceStatus: 'pending_gate_1_stripe_price_creation',
    qualification: 'Founding, Christmas, launch, or sign-up-on-first-call promo ($99/mo), plus any add-on needed to close on Call 1',
    includesAxiRateHumanReview: false,
    includesAllTradeAddOns: true,
    includedSeriesDAddOns: ['missed_call_sms_textback', 'first_call_close_addons'],
    grossMarginEstimatePct: 93,
  },
  STANDARD_SINGLE_PLUMBER_249: {
    id: 'single_smb_plumber_no_axirate',
    checkoutTierKey: 'standard_249',
    name: 'Standard: Single SMB Plumber (Without AxiRate)',
    monthlyPriceUsd: 249,
    introFirst30DaysUsd: 99,
    trialDays: 14,
    listAnchorUsd: 249,
    stripePriceStatus: 'pending_gate_1_stripe_price_creation',
    qualification: 'Single SMB plumber (<5 staff, 1 truck) without daytime office CSR AxiRate call auditing; 14-day free trial -> $249/mo standard',
    includesAxiRateHumanReview: false,
    includesAllTradeAddOns: false,
    includedSeriesDAddOns: ['missed_call_sms_textback', 'after_hours_surcharge_calculator'],
    grossMarginEstimatePct: 96,
  },
  TEAM_AXIRATE_449: {
    id: 'plumber_plus_office_axirate',
    checkoutTierKey: 'team_axirate_449',
    name: 'Team + AxiRate™ (Plumber + Office Employee)',
    monthlyPriceUsd: 449,
    introFirst30DaysUsd: 99,
    trialDays: 14,
    listAnchorUsd: 449,
    stripePriceStatus: 'pending_gate_1_stripe_price_creation',
    qualification: 'Plumber + daytime office/CSR employee using AxiRate™ call auditing & coaching (up to 2 trucks / 1 office seat)',
    includesAxiRateHumanReview: true,
    includesAllTradeAddOns: true,
    includedSeriesDAddOns: [
      'missed_call_sms_textback',
      'photo_triage_webview',
      'after_hours_surcharge_calculator',
      'google_lsa_review_solicitor',
      'AXIRATE_CSR_QA_COACHING',
    ],
    grossMarginEstimatePct: 95,
  },
  MULTI_TRUCK_CUSTOM: {
    id: 'multi_truck_custom',
    checkoutTierKey: 'multi_truck_custom',
    name: 'Multi-Truck Fleet (Custom Quote)',
    monthlyPriceUsd: null,
    pricingMode: 'custom_quote',
    introFirst30DaysUsd: 99,
    trialDays: 14,
    listAnchorUsd: null,
    stripePriceStatus: 'custom_quote_only',
    qualification: 'Multi-truck operations (>2 trucks or >1 office seat); custom quoted above Team + AxiRate with zero fixed public price',
    includesAxiRateHumanReview: true,
    includesAllTradeAddOns: true,
    includedSeriesDAddOns: ['ALL_SERIES_D_TRADE_ADDONS', 'AXIRATE_CSR_QA_COACHING'],
    grossMarginEstimatePct: 94,
  },
};

// Non-enumerable aliases so legacy callers referencing superseded constant names resolve to [JD RULING 12-01] tiers.
Object.defineProperties(GEO_DEMOGRAPHIC_TRADES_TIERS, {
  SOLO_OPERATOR_199: { value: GEO_DEMOGRAPHIC_TRADES_TIERS.STANDARD_SINGLE_PLUMBER_249, enumerable: false },
  TRADE_COMPLETE_299: { value: GEO_DEMOGRAPHIC_TRADES_TIERS.TEAM_AXIRATE_449, enumerable: false },
  CALL_CENTER_PRO_499: { value: GEO_DEMOGRAPHIC_TRADES_TIERS.MULTI_TRUCK_CUSTOM, enumerable: false },
});

function resolveGeoDemographicTradeTier(prospect = {}) {
  const trucks = Number(prospect.truckCount ?? 1);
  const officeSeats = Number(prospect.officeSeats ?? (prospect.hasOfficeCsrStaff ? 1 : 0));
  const hasOfficeCsr = Boolean(prospect.hasOfficeCsrStaff || prospect.wantsAxiRate || officeSeats >= 1);
  const isPromo = Boolean(prospect.isFoundingPromo || prospect.firstCallClosePromo || prospect.christmasPromo);

  if (trucks >= 3 || officeSeats > 1) {
    return {
      ...GEO_DEMOGRAPHIC_TRADES_TIERS.MULTI_TRUCK_CUSTOM,
      appliedDiscountReason: '14-Day Free Trial -> Custom Multi-Truck Fleet Quote + 30-Day Program-Performance Money-Back Guarantee (Rule R1)',
    };
  }
  if (hasOfficeCsr || trucks === 2) {
    return {
      ...GEO_DEMOGRAPHIC_TRADES_TIERS.TEAM_AXIRATE_449,
      appliedDiscountReason: '14-Day Free Trial -> $449/mo Team + AxiRate™ (Plumber + Office Employee) + 30-Day Program-Performance Money-Back Guarantee (Rule R1)',
    };
  }
  if (isPromo) {
    return {
      ...GEO_DEMOGRAPHIC_TRADES_TIERS.FOUNDING_PROMO_99,
      appliedDiscountReason: '14-Day Free Trial -> $99/mo Founding / First-Call Special + 30-Day Program-Performance Money-Back Guarantee (Rule R1)',
    };
  }
  return {
    ...GEO_DEMOGRAPHIC_TRADES_TIERS.STANDARD_SINGLE_PLUMBER_249,
    appliedDiscountReason: '14-Day Free Trial -> $249/mo Standard (Single SMB Plumber, No AxiRate) + 30-Day Program-Performance Money-Back Guarantee (Rule R1)',
  };
}

module.exports = {
  TRADES_GUARANTEE_POLICY,
  TRADES_OFFER_TERMS,
  TRADES_PRICING_TIERS,
  TIER_BY_ID,
  PRICING_COPY,
  GEO_DEMOGRAPHIC_TRADES_TIERS,
  resolveGeoDemographicTradeTier,
  parseTruckCount,
  tierForTrucks,
  recommendTier,
  formatPrice,
  pricingAnswer,
  isPricingQuestion,
};
