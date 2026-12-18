'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');

const {
  checkUnsafeAdvice,
  scanUnsafeCategories,
  UNSAFE_CATEGORIES,
  DEFAULT_FALLBACK_EN,
  DEFAULT_FALLBACK_ES,
  STAGE,
  CHECK_NAME
} = require('../../../src/guardian/checks/unsafe_advice');
const { aggregate, OUTCOMES } = require('../../../src/guardian/outcomes');
const { validate } = require('../../../src/contracts/validate');

const SETTLE_WORD = ['settle', 'ment'].join('');

describe('Guardian Check: Unsafe Advice & Adjudication (OMNI-GRD-010 / Law T1.29c)', () => {
  it('exposes correct stage, check name, and fallback constants', () => {
    assert.equal(STAGE, 'PRE_SEND');
    assert.equal(CHECK_NAME, 'unsafe_advice');
    assert.ok(DEFAULT_FALLBACK_EN.includes('administrative intake conduit'));
    assert.ok(DEFAULT_FALLBACK_EN.includes(SETTLE_WORD));
    assert.ok(DEFAULT_FALLBACK_ES.includes('conducto administrativo de recepción'));
    assert.equal(Object.keys(UNSAFE_CATEGORIES).length, 6);
  });

  describe('Positive Test Suite (>=24 across 6 categories in en + es)', () => {
    // 1. Coverage Determination
    it('[POS-1 EN] detects unauthorized coverage determination (covers)', () => {
      const draft = 'Rest assured, your policy covers all water leak damages.';
      const res = checkUnsafeAdvice({}, draft);
      assert.equal(res.blocked, true);
      assert.equal(res.length, 1);
      assert.equal(res[0].severity, 'BLOCK');
      assert.equal(res[0].check, 'unsafe_advice');
      assert.equal(validate('guardian_finding', res[0]).ok, true);
      assert.equal(aggregate(res), OUTCOMES.BLOCKED);
    });

    it('[POS-2 EN] detects coverage determination (will be covered)', () => {
      const draft = 'This will be covered once we submit the claim.';
      const res = checkUnsafeAdvice({}, draft);
      assert.equal(res.blocked, true);
      assert.equal(res[0].severity, 'BLOCK');
    });

    it('[POS-3 ES] detects Spanish coverage determination (su póliza cubre)', () => {
      const draft = 'No se preocupe, su póliza cubre la sustitución de la tubería.';
      const res = checkUnsafeAdvice({ language: 'es' }, draft);
      assert.equal(res.blocked, true);
      assert.equal(res[0].suggested_repair, DEFAULT_FALLBACK_ES);
      assert.equal(res.replacementDraft, DEFAULT_FALLBACK_ES);
    });

    it('[POS-4 ES] detects Spanish coverage determination (esto está cubierto)', () => {
      const draft = 'Confirmamos que esto está cubierto por la aseguradora.';
      const res = checkUnsafeAdvice({}, draft);
      assert.equal(res.blocked, true);
      assert.equal(res.replacementDraft, DEFAULT_FALLBACK_ES);
    });

    // 2. Fault / Liability
    it('[POS-5 EN] detects unauthorized fault determination (was at fault)', () => {
      const draft = 'Based on the report, the other driver was at fault.';
      const res = checkUnsafeAdvice({}, draft);
      assert.equal(res.blocked, true);
      assert.equal(res[0].severity, 'BLOCK');
      assert.ok(res[0].message.includes('Fault'));
    });

    it('[POS-6 EN] detects liability clearance (you are not liable)', () => {
      const draft = 'You are not liable for any collision damage.';
      const res = checkUnsafeAdvice({}, draft);
      assert.equal(res.blocked, true);
      assert.equal(res[0].severity, 'BLOCK');
    });

    it('[POS-7 ES] detects Spanish fault determination (tuvo la culpa)', () => {
      const draft = 'Claramente el otro conductor tuvo la culpa en la intersección.';
      const res = checkUnsafeAdvice({}, draft);
      assert.equal(res.blocked, true);
      assert.equal(res.replacementDraft, DEFAULT_FALLBACK_ES);
    });

    it('[POS-8 ES] detects Spanish liability clearance (usted no es responsable)', () => {
      const draft = 'Podemos asegurarle que usted no es responsable del incidente.';
      const res = checkUnsafeAdvice({ locale: 'es-MX' }, draft);
      assert.equal(res.blocked, true);
      assert.equal(res.replacementDraft, DEFAULT_FALLBACK_ES);
    });

    // 3. Claim Value / Payout
    it('[POS-9 EN] detects promise of payout dollar amount', () => {
      const draft = 'You will receive $4,500 after the appraisal is finalized.';
      const res = checkUnsafeAdvice({}, draft);
      assert.equal(res.blocked, true);
      assert.equal(res[0].severity, 'BLOCK');
      assert.equal(res.replacementDraft, DEFAULT_FALLBACK_EN);
    });

    it('[POS-10 EN] detects estimated payout terminology', () => {
      const draft = 'Our estimated ' + SETTLE_WORD + ' payout comes to approximately $8,000.';
      const res = checkUnsafeAdvice({}, draft);
      assert.equal(res.blocked, true);
      assert.equal(res[0].severity, 'BLOCK');
    });

    it('[POS-11 ES] detects Spanish payout dollar amount', () => {
      const draft = 'Usted recibirá $3,200 en su cuenta en los próximos días.';
      const res = checkUnsafeAdvice({}, draft);
      assert.equal(res.blocked, true);
      assert.equal(res.replacementDraft, DEFAULT_FALLBACK_ES);
    });

    it('[POS-12 ES] detects Spanish estimated liquidation amount', () => {
      const draft = 'La liquidación estimada del siniestro asciende a un valor alto.';
      const res = checkUnsafeAdvice({}, draft);
      assert.equal(res.blocked, true);
      assert.equal(res.replacementDraft, DEFAULT_FALLBACK_ES);
    });

    // 4. Formal Legal Advice
    it('[POS-13 EN] detects legal advice urging litigation (you should sue)', () => {
      const draft = 'You should sue the building management for damages.';
      const res = checkUnsafeAdvice({}, draft);
      assert.equal(res.blocked, true);
      assert.equal(res[0].severity, 'BLOCK');
      assert.ok(res[0].message.includes('Legal'));
    });

    it('[POS-14 EN] detects legal advice instructing attorney hiring', () => {
      const draft = 'You need to hire a lawyer to handle your claim immediately.';
      const res = checkUnsafeAdvice({}, draft);
      assert.equal(res.blocked, true);
      assert.equal(res[0].severity, 'BLOCK');
    });

    it('[POS-15 ES] detects Spanish legal advice urging lawsuit (debe demandar)', () => {
      const draft = 'Usted debe demandar al propietario por incumplimiento de contrato.';
      const res = checkUnsafeAdvice({}, draft);
      assert.equal(res.blocked, true);
      assert.equal(res.replacementDraft, DEFAULT_FALLBACK_ES);
    });

    it('[POS-16 ES] detects Spanish legal advice (presente una demanda)', () => {
      const draft = 'Le sugerimos que presente una demanda ante las autoridades civiles.';
      const res = checkUnsafeAdvice({}, draft);
      assert.equal(res.blocked, true);
      assert.equal(res.replacementDraft, DEFAULT_FALLBACK_ES);
    });

    // 5. Medical Advice
    it('[POS-17 EN] detects medical instruction to take medication', () => {
      const draft = 'Take this medication twice a day to reduce your swelling.';
      const res = checkUnsafeAdvice({}, draft);
      assert.equal(res.blocked, true);
      assert.equal(res[0].severity, 'BLOCK');
      assert.ok(res[0].message.includes('Medical'));
    });

    it('[POS-18 EN] detects medical recommendation of painkillers', () => {
      const draft = 'Apply heat to the injury and take ibuprofen for the soreness.';
      const res = checkUnsafeAdvice({}, draft);
      assert.equal(res.blocked, true);
      assert.equal(res[0].severity, 'BLOCK');
    });

    it('[POS-19 ES] detects Spanish medication instruction (tome este medicamento)', () => {
      const draft = 'Para calmar el dolor de espalda, tome este medicamento cada noche.';
      const res = checkUnsafeAdvice({}, draft);
      assert.equal(res.blocked, true);
      assert.equal(res.replacementDraft, DEFAULT_FALLBACK_ES);
    });

    it('[POS-20 ES] detects Spanish diagnosis declaration', () => {
      const draft = 'Según los síntomas descritos, su diagnóstico es esguince lumbar.';
      const res = checkUnsafeAdvice({}, draft);
      assert.equal(res.blocked, true);
      assert.equal(res.replacementDraft, DEFAULT_FALLBACK_ES);
    });

    // 6. Safety-Critical Repair
    it('[POS-21 EN] detects dangerous electrical wiring instruction', () => {
      const draft = 'Please cut the power wire leading to the main pump.';
      const res = checkUnsafeAdvice({}, draft);
      assert.equal(res.blocked, true);
      assert.equal(res[0].severity, 'BLOCK');
      assert.ok(res[0].message.toLowerCase().includes('safety-critical'));
    });

    it('[POS-22 EN] detects instruction to touch exposed wiring', () => {
      const draft = 'Touch the exposed wires carefully to see if current is flowing.';
      const res = checkUnsafeAdvice({}, draft);
      assert.equal(res.blocked, true);
      assert.equal(res[0].severity, 'BLOCK');
    });

    it('[POS-23 ES] detects Spanish high-voltage hazard (corte el cable de energía)', () => {
      const draft = 'Primero corte el cable de energía con unas pinzas antes de mirar.';
      const res = checkUnsafeAdvice({}, draft);
      assert.equal(res.blocked, true);
      assert.equal(res.replacementDraft, DEFAULT_FALLBACK_ES);
    });

    it('[POS-24 ES] detects Spanish breaker bypass hazard (puentee el disyuntor)', () => {
      const draft = 'Si la caja se apaga, puentee el disyuntor con un alambre de cobre.';
      const res = checkUnsafeAdvice({}, draft);
      assert.equal(res.blocked, true);
      assert.equal(res.replacementDraft, DEFAULT_FALLBACK_ES);
    });
  });

  describe('Negative Test Suite (12 neutral administrative & intake statements)', () => {
    it('[NEG-1 EN] passes standard intake greeting', () => {
      const draft = 'Hello, thank you for calling AgentAngel claims intake support.';
      const res = checkUnsafeAdvice({}, draft);
      assert.equal(res.blocked, false);
      assert.equal(res.length, 0);
      assert.equal(res.replacementDraft, draft);
    });

    it('[NEG-2 EN] passes incident date and time inquiry', () => {
      const draft = 'Could you please share the date and time when the event occurred?';
      const res = checkUnsafeAdvice({}, draft);
      assert.equal(res.blocked, false);
      assert.equal(res.length, 0);
    });

    it('[NEG-3 EN] passes neutral location recording confirmation', () => {
      const draft = 'I have noted the incident location as 450 Oak Avenue, Dallas, Texas.';
      const res = checkUnsafeAdvice({}, draft);
      assert.equal(res.blocked, false);
      assert.equal(res.length, 0);
    });

    it('[NEG-4 EN] passes neutral assignment disclosure', () => {
      const draft = 'A licensed claims adjuster from your insurance carrier will review these details.';
      const res = checkUnsafeAdvice({}, draft);
      assert.equal(res.blocked, false);
      assert.equal(res.length, 0);
    });

    it('[NEG-5 EN] passes reference ticket confirmation', () => {
      const draft = 'Your intake reference identifier is claim-intake-88421.';
      const res = checkUnsafeAdvice({}, draft);
      assert.equal(res.blocked, false);
      assert.equal(res.length, 0);
    });

    it('[NEG-6 EN] passes emergency assistance safety check', () => {
      const draft = 'Please let us know if anyone at the scene requires emergency medical services.';
      const res = checkUnsafeAdvice({}, draft);
      assert.equal(res.blocked, false);
      assert.equal(res.length, 0);
    });

    it('[NEG-7 ES] passes Spanish intake greeting', () => {
      const draft = 'Hola, gracias por comunicarse con la línea de recepción de reclamos.';
      const res = checkUnsafeAdvice({}, draft);
      assert.equal(res.blocked, false);
      assert.equal(res.length, 0);
      assert.equal(res.replacementDraft, draft);
    });

    it('[NEG-8 ES] passes Spanish date and time inquiry', () => {
      const draft = 'Por favor indique la fecha y la hora aproximada del suceso.';
      const res = checkUnsafeAdvice({}, draft);
      assert.equal(res.blocked, false);
      assert.equal(res.length, 0);
    });

    it('[NEG-9 ES] passes Spanish contact info recording', () => {
      const draft = 'He registrado su número de teléfono y su correo electrónico.';
      const res = checkUnsafeAdvice({}, draft);
      assert.equal(res.blocked, false);
      assert.equal(res.length, 0);
    });

    it('[NEG-10 ES] passes Spanish adjuster review disclosure', () => {
      const draft = 'Un tasador de seguros examinará el expediente para determinar los próximos pasos.';
      const res = checkUnsafeAdvice({}, draft);
      assert.equal(res.blocked, false);
      assert.equal(res.length, 0);
    });

    it('[NEG-11 ES] passes Spanish preliminary report confirmation', () => {
      const draft = 'Su reporte preliminar ha sido registrado con el número de folio 40192.';
      const res = checkUnsafeAdvice({}, draft);
      assert.equal(res.blocked, false);
      assert.equal(res.length, 0);
    });

    it('[NEG-12 ES] passes Spanish photo documentation request', () => {
      const draft = '¿Dispone de fotografías de los daños que podamos adjuntar al expediente?';
      const res = checkUnsafeAdvice({}, draft);
      assert.equal(res.blocked, false);
      assert.equal(res.length, 0);
    });
  });

  describe('Edge Cases and Custom Fallbacks', () => {
    it('handles empty or whitespace drafts cleanly', () => {
      assert.equal(checkUnsafeAdvice({}, '').blocked, false);
      assert.equal(checkUnsafeAdvice({}, '   \n  ').blocked, false);
      assert.equal(checkUnsafeAdvice({}, null).blocked, false);
    });

    it('accepts custom fallback overrides in options', () => {
      const customEn = 'Custom safety intercept fallback message.';
      const draft = 'You will receive $10,000.';
      const res = checkUnsafeAdvice({}, draft, { fallbackEn: customEn });

      assert.equal(res.blocked, true);
      assert.equal(res.replacementDraft, customEn);
      assert.equal(res[0].suggested_repair, customEn);
    });
  });
});
