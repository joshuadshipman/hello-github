'use strict';
/**
 * Series C — Texas-Only Legal Intake Qualification & Conversion Engine
 * ====================================================================
 * Implements YTAPP-261101-784, YTAPP-261101-785, YTAPP-261101-786, YTAPP-261101-787,
 * YTAPP-261101-788, YTAPP-261101-789, and YTAPP-261101-811:
 *  1. Law T1.25g Texas-Only Jurisdiction Gate (requires verified Texas location/area code).
 *  2. Texas 2-Year Statute of Limitations verification (TX Civ. Prac. & Rem. Code § 16.003).
 *  3. Prior Representation / Conflict Check (blocks intake when already represented).
 *  4. Liability & Commercial Policy Assessment (18-wheeler, rear-end, police report, citation).
 *  5. Medical Treatment & Injury Severity Triage (ER, ambulance, surgery/fracture, lost wages).
 *  6. Speed-to-Lead Conversion Tiering & Bilingual (EN/ES) Intake Handoff Scripting.
 */

const TX_AREA_CODES = new Set([
  '210', '214', '254', '281', '325', '346', '361', '409', '430', '432',
  '469', '512', '682', '713', '726', '737', '806', '817', '830', '832',
  '903', '915', '936', '940', '945', '956', '972', '979'
]);

const TX_CITY_OR_STATE_RE = /\b(tx|texas|dallas|fort worth|arlington|plano|irving|garland|frisco|mckinney|denton|richardson|houston|san antonio|austin|el paso|corpus christi|lubbock|laredo|amarillo|waco|tyler|wichita falls|texarkana|abilene|san angelo|longview|lufkin|sherman|denison|paris|nacogdoches|odessa|midland|beaumont|killeen|temple|bryan|college station|round rock|sugar land|pearland|the woodlands|conroe|galveston|brownsville|mcallen|edinburg|harlingen|victoria)\b/i;

const NON_TX_INDICATOR_RE = /\b(out of state|outside texas|not in texas|otro estado|fuera de texas)\b/i;

const EXISTING_ATTORNEY_RE = /\b(already have (?:a|an) (?:lawyer|attorney)|already hired (?:a|an) (?:lawyer|attorney)|signed with another (?:lawyer|attorney|firm)|represented by (?:a|an) (?:lawyer|attorney)|ya tengo abogado|ya contrat[eé] un abogado)\b/i;

const COMMERCIAL_LIABILITY_RE = /\b(18-wheeler|18 wheeler|semi-?truck|tractor-?trailer|commercial truck|company truck|company van|delivery truck|amazon van|fedex|ups truck|uber|lyft|rideshare|drunk driver|dui|dwi|intoxicated|tráiler|camión comercial|conductor ebrio)\b/i;

const CLEAR_FAULT_RE = /\b(rear-?ended|hit from behind|ran a red light|ran a stop sign|texting and driving|distracted driver|police report|citation issued|at fault|their fault|me chocaron por atr[aá]s|se pas[oó] el rojo|reporte policial|culpa del otro)\b/i;

const SEVERE_INJURY_RE = /\b(surgery|fracture|broken bone|broke my|hospital|emergency room|er visit|ambulance|icu|concussion|tbi|traumatic brain|herniated disc|spinal|stitches|internal bleeding|cirug[íi]a|fractura|hueso roto|hospitalizado|ambulancia|sala de emergencias|columna)\b/i;

const MODERATE_INJURY_RE = /\b(neck pain|back pain|whiplash|urgent care|chiropractor|physical therapy|mri|x-ray|ct scan|pain|sore|injured|hurt|lost wages|missed work|dolor de cuello|dolor de espalda|latigazo|terapia f[íi]sica|quiropra|herido|lesionado)\b/i;

const EXPIRED_SOL_RE = /\b(three years ago|four years ago|five years ago|3 years ago|4 years ago|5 years ago|back in 202[0-3]|hace tres a[ñn]os|hace cuatro a[ñn]os|hace 3 a[ñn]os|hace 4 a[ñn]os)\b/i;

function extractAreaCode(phone) {
  const digits = String(phone || '').replace(/\D/g, '');
  if (digits.length === 11 && digits.startsWith('1')) return digits.slice(1, 4);
  if (digits.length === 10) return digits.slice(0, 3);
  return '';
}

function qualifyPiLegalIntake(input = {}, opts = {}) {
  const ticket = input.ticket || input || {};
  const transcript = String(input.transcript || ticket.problemDescription || ticket.incidentDescription || '');
  const address = String(ticket.serviceAddress || ticket.incidentLocation || input.address || '');
  const phone = String(ticket.from || input.fromNumber || input.phone || '');
  const combinedText = `${transcript} ${address} ${ticket.problemDescription || ''}`.trim();

  const areaCode = extractAreaCode(phone);
  const flaggedNonTx = NON_TX_INDICATOR_RE.test(combinedText) || String(opts.incidentState || 'TX').toUpperCase() !== 'TX';
  const positiveTexasMatch = TX_CITY_OR_STATE_RE.test(address) || TX_CITY_OR_STATE_RE.test(combinedText) || TX_AREA_CODES.has(areaCode);
  const texasJurisdictionVerified = !flaggedNonTx && positiveTexasMatch;

  const withinStatuteOfLimitations = !EXPIRED_SOL_RE.test(combinedText);
  const hasExistingAttorney = EXISTING_ATTORNEY_RE.test(combinedText);

  const isCommercialOrHighPolicy = COMMERCIAL_LIABILITY_RE.test(combinedText);
  const hasClearLiability = isCommercialOrHighPolicy || CLEAR_FAULT_RE.test(combinedText);
  const hasSevereInjury = SEVERE_INJURY_RE.test(combinedText);
  const hasModerateInjury = hasSevereInjury || MODERATE_INJURY_RE.test(combinedText);

  let liabilityScore = 10;
  if (isCommercialOrHighPolicy) liabilityScore = 35;
  else if (hasClearLiability) liabilityScore = 28;

  let injurySeverityScore = 5;
  if (hasSevereInjury) injurySeverityScore = 40;
  else if (hasModerateInjury) injurySeverityScore = 25;

  const complianceScore = (texasJurisdictionVerified && withinStatuteOfLimitations && !hasExistingAttorney) ? 25 : 0;
  const conversionScore = Math.min(100, complianceScore + liabilityScore + injurySeverityScore);

  let qualificationTier = 'TIER_3_STANDARD_ATTORNEY_REVIEW';
  let disqualifiedReason = null;

  if (!texasJurisdictionVerified) {
    qualificationTier = 'DISQUALIFIED_NON_TEXAS_JURISDICTION';
    disqualifiedReason = 'Law T1.25g: Legal intake is strictly restricted to verified Texas jurisdiction.';
  } else if (!withinStatuteOfLimitations) {
    qualificationTier = 'DISQUALIFIED_STATUTE_OF_LIMITATIONS';
    disqualifiedReason = 'Incident appears outside the Texas 2-year statute of limitations (TX Civ. Prac. & Rem. Code § 16.003).';
  } else if (hasExistingAttorney) {
    qualificationTier = 'DISQUALIFIED_PRIOR_REPRESENTATION';
    disqualifiedReason = 'Caller indicated existing legal representation; intake halted.';
  } else if (hasSevereInjury && (isCommercialOrHighPolicy || hasClearLiability)) {
    qualificationTier = 'TIER_1_IMMEDIATE_ATTORNEY_WARM_TRANSFER';
  } else if (conversionScore >= 70) {
    qualificationTier = 'TIER_2_QUALIFIED_CASE_REVIEW';
  }

  const nextActionScript = {
    en: disqualifiedReason
      ? `Thank you for sharing those details. Because our firm's intake guidelines require licensed Texas attorney review for Texas jurisdiction and eligibility, we have logged your preliminary inquiry.`
      : `I am so sorry you are going through this. Because your incident occurred in Texas and involves reported injuries, I have flagged your intake packet as ${qualificationTier === 'TIER_1_IMMEDIATE_ATTORNEY_WARM_TRANSFER' ? 'Priority Tier 1 for immediate attorney warm transfer' : 'qualified for priority Texas case review'} and queued your preliminary intake summary.`,
    es: disqualifiedReason
      ? `Gracias por compartir esos detalles. Debido a que nuestras pautas de admisión requieren revisión de jurisdicción en Texas por un abogado con licencia en Texas, hemos registrado su consulta preliminar.`
      : `Lamento mucho lo que está pasando. Dado que su incidente ocurrió en Texas e involucra lesiones reportadas, he marcado su expediente como ${qualificationTier === 'TIER_1_IMMEDIATE_ATTORNEY_WARM_TRANSFER' ? 'Prioridad Nivel 1 para transferencia inmediata con el abogado' : 'calificado para revisión prioritaria de caso en Texas'}.`
  };

  return {
    recordType: 'Preliminary',
    jurisdictionScope: 'TEXAS_ONLY_LAW_T1_25G',
    texasJurisdictionVerified,
    withinStatuteOfLimitations,
    hasExistingAttorney,
    isCommercialOrHighPolicy,
    hasClearLiability,
    hasSevereInjury,
    hasModerateInjury,
    liabilityScore,
    injurySeverityScore,
    complianceScore,
    conversionScore,
    qualificationTier,
    disqualifiedReason,
    preliminaryIntakeNotice: 'Record Type: Preliminary. Administrative Texas intake conduit only. Does not constitute legal advice or create an attorney-client relationship until a written agreement is executed with a licensed Texas attorney.',
    nextActionScript,
    evaluatedAt: new Date().toISOString()
  };
}

module.exports = {
  qualifyPiLegalIntake,
  TX_AREA_CODES
};
