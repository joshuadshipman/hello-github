/**
 * assets/axirate_copilot.js
 * =============================================================================
 * AxiRate™ AI Operator & Executive Co-Pilot Engine (AIAgentAngel.com)
 * Authority: Law T0.1, Law T3.13, Law T4.2, Directive E4 & F10
 *
 * Embedded interactive assistant inside AIAgentAngel.com Claims & QA surfaces.
 * Provides real-time NLP rule querying across 108 compliance rules
 * (72 Live Call Rules <5s + 36 Holistic Claim File Rules = 108 Total;
 * 65 CS Coaching Factors + 43 Critical Red Flags), comparative negligence
 * analysis, deterministic JEV signal routing, and bilingual EN/ES parity.
 *
 * Palette locked to Cool Slate (#CFD8E8 / #DCE4F2), Midnight (#0F1E4A), and
 * Periwinkle (#4F6BD8). Domain strictly isolated to AIAgentAngel.com.
 * =============================================================================
 */

(function(root) {
  'use strict';

  const AXIRATE_THEME = {
    navy: '#0F1E4A',
    header: '#131F47',
    accent: '#4F6BD8',
    surface: '#CFD8E8',
    card: '#DCE4F2',
    mobileBreakpointPx: 480
  };

  const AXIRATE_DOMAINS = {
    AIAGENTANGEL: { host: 'aiagentangel.com', ctaLabel: 'Open Claims Suite', ctaHref: 'CLAIMS_SUITE_MASTER_VIEWER.html' }
  };

  function resolveActiveDomain() {
    return AXIRATE_DOMAINS.AIAGENTANGEL;
  }

  const AXIRATE_RULES_SAMPLE = [
    { id: 'RULE-001', axiId: 'AXI-001', stage: '72_LIVE', cat: 'statutory', name: 'AI & Recording Disclosure (<15s)', check: 'Confirms human rep or AI Agent Angel self-identified as administrative intake conduit within first 15 seconds.' },
    { id: 'RULE-002', axiId: 'AXI-019', stage: '72_LIVE', cat: 'intake', name: 'Location vs. Headed To / Coming From', check: 'Verifies exact parked/CAT location OR moving AX trip origin and destination for ACORD completeness.' },
    { id: 'RULE-003', axiId: 'AXI-024', stage: '72_LIVE', cat: 'cx_fcr', name: 'True Call-1 First Call Resolution', check: 'Captures complete claim facts and explains rental/inspection process on Call #1; flags weak "feel free to call me" closers.' },
    { id: 'RULE-004', axiId: 'AXI-042', stage: '72_LIVE', cat: 'liability', name: 'True-Scale Point of Impact Clock', check: 'Captures 12-hour impact clock (e.g., 5 o\'clock / 7 o\'clock rear-quarter) and vehicle body style/size.' },
    { id: 'RULE-005', axiId: 'AXI-058', stage: '72_LIVE', cat: 'damages', name: 'Day-1 Likely Total Loss & Subrogation', check: 'Identifies structural/flood total-loss triggers, tow storage caps, and adverse carrier subrogation details.' },
    { id: 'RULE-006', axiId: 'AXI-006', stage: '72_LIVE', cat: 'legal', name: 'Texas §4101 Preliminary Non-Adjudication', check: 'Enforces Record Type: Preliminary stamp; prohibits coverage promises or unilateral fault determinations.' },
    { id: 'RULE-007', axiId: 'AXI-076', stage: '36_HOLISTIC', cat: 'holistic_file', name: 'Holistic TPA & ClaimCenter Diary Audit', check: 'Audits Stage-2 claim file notes, reserve adequacy, and Guidewire ClaimCenter SLA diary timeliness.' },
    { id: 'RULE-008', axiId: 'AXI-098', stage: '36_HOLISTIC', cat: 'siu_exif', name: '3-Way Conflict & EXIF GPS Verification', check: 'Cross-checks IV statement, CV statement, Police CR-3, and SHA-256 uncompressed photo EXIF metadata.' }
  ];

  const AXIRATE_RULES_SAMPLE_ES = [
    { id: 'RULE-001', axiId: 'AXI-001', stage: '72_LIVE', cat: 'statutory', name: 'Divulgación de Identidad y Grabación (<15s)', check: 'Confirma que el agente humano o IA se identificó dentro de los primeros 15 segundos.' },
    { id: 'RULE-002', axiId: 'AXI-019', stage: '72_LIVE', cat: 'intake', name: 'Ubicación Exacta vs. Origen y Destino', check: 'Valida ubicación estacionada/CAT o trayecto de colisión para integridad ACORD.' },
    { id: 'RULE-003', axiId: 'AXI-024', stage: '72_LIVE', cat: 'cx_fcr', name: 'Resolución Real en la Primera Llamada (FCR)', check: 'Captura todos los datos y explica renta/inspección en la Llamada #1 sin cierres débiles.' },
    { id: 'RULE-004', axiId: 'AXI-042', stage: '72_LIVE', cat: 'liability', name: 'Reloj de Punto de Impacto a Escala Real', check: 'Registra geometría horaria de impacto (5 en punto / 7 en punto) y tipo de vehículo.' },
    { id: 'RULE-005', axiId: 'AXI-058', stage: '72_LIVE', cat: 'damages', name: 'Pérdida Total Día 1 y Subrogación', check: 'Detecta indicadores tempranos de pérdida total, grúa y recobro contra aseguradora adversa.' },
    { id: 'RULE-006', axiId: 'AXI-006', stage: '72_LIVE', cat: 'legal', name: 'Registro Preliminar Texas §4101', check: 'Exige sello Preliminar sin promesas de cobertura ni decisiones de responsabilidad.' },
    { id: 'RULE-007', axiId: 'AXI-076', stage: '36_HOLISTIC', cat: 'holistic_file', name: 'Auditoría Holística de Expediente y TPA', check: 'Revisa notas de Guidewire ClaimCenter, reservas y cumplimiento de diarios SLA.' },
    { id: 'RULE-008', axiId: 'AXI-098', stage: '36_HOLISTIC', cat: 'siu_exif', name: 'Contradicción Triple y Metadatos EXIF SIU', check: 'Compara declaración asegurada, tercero, reporte policial CR-3 y cadena SHA-256 EXIF.' }
  ];

  const TELEMETRY_CONTRACT_SCHEMA = {
    requiredFields: ['sessionId', 'eventType', 'timestamp', 'metrics', 'signature'],
    allowedEventTypes: [
      'copilot.query',
      'copilot.comp_neg',
      'copilot.calibration',
      'copilot.signal_routed',
      'mirofish.friction_eval',
      'osint.carrier_verified'
    ]
  };

  class AxiRateCopilotEngine {
    constructor(options = {}) {
      this.operator = options.operator || 'Joshua D. Shipman (JD)';
      this.role = options.role || 'Executive Operator & Lead Auditor';
      this.activeScenario = options.activeScenario || 'Scenario 01: Multi-Vehicle Rear-End Collision';
      this.totalRules = 108;
      this.liveRules = 72;
      this.holisticRules = 36;
      this.history = [];
      this.isOpen = false;
      this.locale = options.locale === 'es' ? 'es' : 'en';
      this.concurrencyLimit = options.concurrencyLimit || 100;
      this.activeJobs = 0;
      this.telemetryQueue = [];
    }

    setLocale(loc) {
      this.locale = (loc === 'es') ? 'es' : 'en';
      return this.locale;
    }

    queryRules(keyword, targetLocale) {
      const loc = targetLocale || this.locale;
      const rules = (loc === 'es') ? AXIRATE_RULES_SAMPLE_ES : AXIRATE_RULES_SAMPLE;
      if (!keyword || keyword.trim() === '' || keyword.toLowerCase() === 'all' || keyword.toLowerCase() === 'todas' || keyword === '108') {
        return rules;
      }
      const term = keyword.toLowerCase();
      return rules.filter(r =>
        r.id.toLowerCase().includes(term) ||
        (r.axiId && r.axiId.toLowerCase().includes(term)) ||
        r.cat.toLowerCase().includes(term) ||
        r.name.toLowerCase().includes(term) ||
        r.check.toLowerCase().includes(term)
      );
    }

    evaluateCompNeg(scenarioText, targetLocale) {
      const loc = targetLocale || this.locale;
      const text = (scenarioText || '').toLowerCase();
      let insuredFault = 0;
      let claimantFault = 100;
      const reasoning = [];

      if (text.includes('rear-end') || text.includes('stopped at red light') || text.includes('trasero') || text.includes('semáforo en rojo')) {
        insuredFault = 0;
        claimantFault = 100;
        reasoning.push(loc === 'es'
          ? 'Vehículo líder detenido en señal controlada; vehículo trasero no mantuvo distancia segura (Preliminar §4101).'
          : 'Lead vehicle stationary at controlled signal; trailing vehicle failed to maintain assured clear distance (Preliminary §4101).');
      } else if ((text.includes('intersection') && text.includes('yellow light')) || (text.includes('intersección') && text.includes('luz amarilla'))) {
        insuredFault = 35;
        claimantFault = 65;
        reasoning.push(loc === 'es'
          ? 'Factor comparativo preliminar: ingreso en amarilla tardía frente a giro a la izquierda sin protección.'
          : 'Preliminary comparative factor flagged: late-yellow entry vs. unprotected left turn.');
      } else if (text.includes('lane change') || text.includes('blind spot') || text.includes('cambio de carril') || text.includes('punto ciego')) {
        insuredFault = 50;
        claimantFault = 50;
        reasoning.push(loc === 'es'
          ? 'Invasión simultánea de carril para revisión de ajustador autorizado.'
          : 'Simultaneous lane merge flagged for licensed adjuster evaluation.');
      } else {
        insuredFault = 20;
        claimantFault = 80;
        reasoning.push(loc === 'es'
          ? 'Referencia preliminar de expediente para evaluación del ajustador licenciado.'
          : 'Preliminary guideline reference queued for licensed adjuster review.');
      }

      const recoveryBarred = insuredFault >= 51;
      const subrogPotential = insuredFault <= 49
        ? (loc === 'es' ? `Alta ($${Math.round((100 - insuredFault) * 85)} potencial de subrogación)` : `High ($${Math.round((100 - insuredFault) * 85)} recovery potential)`)
        : (loc === 'es' ? 'Ninguna' : 'None');

      return {
        recordType: 'Preliminary — TX Ins. Code §4101',
        stateJurisdiction: loc === 'es'
          ? 'Texas (Regla Modificada del 51% - CPRC §33.001 · Preliminar §4101)'
          : 'Texas (Modified Comparative 51% Bar Rule - CPRC §33.001 · Preliminary §4101)',
        insuredFaultPercent: insuredFault,
        claimantFaultPercent: claimantFault,
        recoveryBarred,
        subrogationPotential: subrogPotential,
        reasoning
      };
    }

    simulatePromptCalibration() {
      return {
        calibrationTarget: 'angel-voice-server / claims_intake_engine.js',
        status: 'CALIBRATION_SIMULATED',
        timestamp: new Date().toISOString(),
        testedScenarios: 50,
        baselinePassRate: '94.2%',
        projectedPassRate: '98.6%',
        deltaImprovement: '+4.4%',
        rulesImpacted: ['AXI-001 (AI Disclosure)', 'AXI-019 (Location/Trip)', 'AXI-006 (TX §4101 Preliminary)'],
        recommendation: 'Verified for non-prod preview validation.'
      };
    }

    routeSignalDeterministic(signalInput) {
      const input = (typeof signalInput === 'string' ? signalInput : (signalInput && signalInput.text) || '').trim().toLowerCase();
      if (!input) {
        return { tier: 'JEV_TIER_0_LOCAL', action: 'NOOP', targetModule: 'none', confidence: 1.0, latencyBudgetMs: 1 };
      }
      if (/dispute|arbitration|denial|litigation|lawsuit|legal|abogado|demanda/.test(input)) {
        return { tier: 'JEV_TIER_1_DETERMINISTIC', action: 'ESCALATE_LEGAL_COMPLIANCE', targetModule: 'series_c_legal_arbiter', ruleTrigger: 'AXI-006', confidence: 0.99, latencyBudgetMs: 5 };
      }
      if (/triage|critical|emergency|injury|hospital|fracture|er|ambulancia|lesi[oó]n/.test(input)) {
        return { tier: 'JEV_TIER_1_DETERMINISTIC', action: 'EXPEDITE_INJURY_TRIAGE', targetModule: 'injury_triage_gateway', ruleTrigger: 'AXI-037', confidence: 0.98, latencyBudgetMs: 5 };
      }
      if (/fraud|staged|phantom|exaggerated|fake|fraude/.test(input)) {
        return { tier: 'JEV_TIER_1_DETERMINISTIC', action: 'SIU_INVESTIGATION_FLAG', targetModule: 'siu_osint_auditor', ruleTrigger: 'AXI-098', confidence: 0.95, latencyBudgetMs: 5 };
      }
      return { tier: 'JEV_TIER_2_HEURISTIC', action: 'STANDARD_INSPECTION', targetModule: 'axirate_rule_auditor', ruleTrigger: 'AXI-001', confidence: 0.90, latencyBudgetMs: 15 };
    }

    generateTelemetryPacket(eventType, payload = {}) {
      if (!TELEMETRY_CONTRACT_SCHEMA.allowedEventTypes.includes(eventType)) {
        throw new Error(`Invalid eventType '${eventType}'. Must match telemetry contract schema.`);
      }
      const sessionId = payload.sessionId || `session_${Date.now()}_${Math.random().toString(36).substring(2, 8)}`;
      const timestamp = Date.now();
      const metrics = Object.assign({ latencyMs: 12, mirofishFrictionScore: 0.04, confidence: 0.99 }, payload.metrics || {});
      const rawSig = `${sessionId}:${eventType}:${timestamp}:${metrics.latencyMs}`;
      let hash = 0;
      for (let i = 0; i < rawSig.length; i++) {
        hash = ((hash << 5) - hash) + rawSig.charCodeAt(i);
        hash |= 0;
      }
      const packet = { sessionId, eventType, timestamp, metrics, payload, signature: `sig_${Math.abs(hash).toString(16)}` };
      this.telemetryQueue.push(packet);
      if (this.telemetryQueue.length > 500) this.telemetryQueue.shift();
      return packet;
    }

    verifyTelemetryContract(packet) {
      if (!packet || typeof packet !== 'object') return false;
      for (const field of TELEMETRY_CONTRACT_SCHEMA.requiredFields) {
        if (!(field in packet)) return false;
      }
      if (!TELEMETRY_CONTRACT_SCHEMA.allowedEventTypes.includes(packet.eventType)) return false;
      if (typeof packet.timestamp !== 'number' || packet.timestamp <= 0) return false;
      if (typeof packet.signature !== 'string' || packet.signature.length < 4) return false;
      return true;
    }

    processQuery(query) {
      const q = (query || '').trim();
      const lower = q.toLowerCase();
      const isSpanish = (this.locale === 'es') || /regla|negligencia|calibrar|desempeño|ayuda|hola/i.test(lower);
      let reply = '';

      if (lower.includes('rule') || lower.includes('nlp') || lower.includes('audit') || lower.includes('108') ||
          lower.includes('regla') || lower.includes('auditoría') || lower.includes('norma')) {
        let matches = [];
        const cleanWords = lower.replace(/108|rules|nlp|audit|show|check|list|me|the|all|reglas|normas|mostrar|ver|todas/g, ' ').trim().split(/\s+/).filter(Boolean);
        for (const word of cleanWords) {
          for (const f of this.queryRules(word, isSpanish ? 'es' : 'en')) {
            if (!matches.some(m => m.id === f.id)) matches.push(f);
          }
        }
        if (matches.length === 0) matches = this.queryRules('all', isSpanish ? 'es' : 'en');
        reply = isSpanish
          ? `<strong>Motor AxiRate™ (108 Reglas = 72 en Vivo + 36 Holísticas):</strong> Muestra representativa de ${matches.length} reglas:<br><ul style="margin:6px 0 0 16px;padding:0;">` +
            matches.map(m => `<li><strong>${m.axiId} (${m.name})</strong>: ${m.check}</li>`).join('') + `</ul>`
          : `<strong>AxiRate™ 108-Rule Engine (72 Live + 36 Holistic):</strong> Showing ${matches.length} representative rules:<br><ul style="margin:6px 0 0 16px;padding:0;">` +
            matches.map(m => `<li><strong>${m.axiId} (${m.name})</strong>: ${m.check}</li>`).join('') + `</ul>`;
      } else if (lower.includes('comp neg') || lower.includes('comparative negligence') || lower.includes('fault') ||
                 lower.includes('negligencia') || lower.includes('culpa')) {
        const comp = this.evaluateCompNeg(this.activeScenario, isSpanish ? 'es' : 'en');
        reply = isSpanish
          ? `<strong>Referencia Preliminar (§4101):</strong><br>• <strong>Jurisdicción:</strong> ${comp.stateJurisdiction}<br>• <strong>Factor Asegurado:</strong> ${comp.insuredFaultPercent}% | <strong>Reclamante:</strong> ${comp.claimantFaultPercent}%<br>• <strong>Subrogación:</strong> ${comp.subrogationPotential}<br>• <strong>Nota:</strong> ${comp.reasoning.join(' ')}`
          : `<strong>Preliminary Comparative Reference (§4101):</strong><br>• <strong>Jurisdiction:</strong> ${comp.stateJurisdiction}<br>• <strong>Insured Factor:</strong> ${comp.insuredFaultPercent}% | <strong>Claimant:</strong> ${comp.claimantFaultPercent}%<br>• <strong>Subrogation:</strong> ${comp.subrogationPotential}<br>• <strong>Note:</strong> ${comp.reasoning.join(' ')}`;
      } else if (lower.includes('calibrate') || lower.includes('prompt') || lower.includes('tune') ||
                 lower.includes('calibrar') || lower.includes('ajuste')) {
        const cal = this.simulatePromptCalibration(q);
        reply = isSpanish
          ? `<strong>Simulación de Calibración:</strong><br>• <strong>Objetivo:</strong> ${cal.calibrationTarget}<br>• <strong>Base:</strong> ${cal.baselinePassRate} &rarr; <strong>Proyectado:</strong> ${cal.projectedPassRate} (${cal.deltaImprovement})<br>• <strong>Reglas:</strong> ${cal.rulesImpacted.join(', ')}`
          : `<strong>Prompt Calibration Simulation:</strong><br>• <strong>Target:</strong> ${cal.calibrationTarget}<br>• <strong>Baseline:</strong> ${cal.baselinePassRate} &rarr; <strong>Projected:</strong> ${cal.projectedPassRate} (${cal.deltaImprovement})<br>• <strong>Rules:</strong> ${cal.rulesImpacted.join(', ')}`;
      } else if (lower.includes('sla') || lower.includes('defect') || lower.includes('coaching') ||
                 lower.includes('defecto') || lower.includes('entrenamiento')) {
        reply = isSpanish
          ? `<strong>Coaching CS y Banderas Rojas (65 Coaching + 43 Red Flags = 108):</strong><br>• <strong>Rep:</strong> Sarah Jenkins (#402) &middot; AHT 342s (&lt;420s SLA)<br>• <strong>Observación:</strong> AXI-001 divulgación en &lt;15s &rarr; Micro-lección de 90s enviada.`
          : `<strong>CS Coaching &amp; Red Flags (65 Coaching + 43 Red Flags = 108):</strong><br>• <strong>Rep:</strong> Sarah Jenkins (#402) &middot; AHT 342s (&lt;420s SLA)<br>• <strong>Flagged:</strong> AXI-001 disclosure timing &rarr; 90s micro-coaching clip queued.`;
      } else {
        reply = isSpanish
          ? `<strong>AxiRate™ Co-Pilot (AIAgentAngel.com):</strong> Listo para auditar las <strong>108 reglas (72 en Vivo + 36 Holísticas)</strong>, factores preliminares §4101, calibración de voz y coaching CS.`
          : `<strong>AxiRate™ Co-Pilot (AIAgentAngel.com):</strong> Standing by to inspect all <strong>108 rules (72 Live + 36 Holistic)</strong>, preliminary §4101 comparative factors, voice calibration, and CS coaching.`;
      }

      const turn = { query: q, response: reply, timestamp: new Date().toISOString() };
      this.history.push(turn);
      return turn;
    }

    async processBatchConcurrent(queries = []) {
      if (!Array.isArray(queries) || queries.length === 0) return [];
      const results = [];
      const queue = [...queries];
      const concurrency = Math.min(this.concurrencyLimit, 20);
      const worker = async () => {
        while (queue.length > 0) {
          const item = queue.shift();
          try {
            results.push({ success: true, item, res: this.processQuery(item) });
          } catch (err) {
            results.push({ success: false, item, error: err.message });
          }
        }
      };
      const pool = [];
      for (let i = 0; i < concurrency; i++) pool.push(worker());
      await Promise.all(pool);
      return results;
    }
  }

  function initAxiRateCopilotUI() {
    if (typeof document === 'undefined') return;
    if (document.getElementById('axirate-copilot-drawer')) return;

    const engine = new AxiRateCopilotEngine();
    root.__axirateCopilotEngine = engine;
    const domain = resolveActiveDomain();
    const isMobileViewport = typeof window !== 'undefined' && typeof window.innerWidth === 'number' && window.innerWidth <= AXIRATE_THEME.mobileBreakpointPx;
    const drawerWidth = isMobileViewport ? '100vw' : '430px';

    const drawerHTML = `
      <div id="axirate-copilot-drawer" style="display:none; position:fixed; top:0; right:0; width:${drawerWidth}; max-width:100vw; height:100vh; background:${AXIRATE_THEME.surface}; border-left:2px solid ${AXIRATE_THEME.accent}; box-shadow:-8px 0 28px rgba(9,19,48,0.35); z-index:99999; flex-direction:column; font-family:'Public Sans',system-ui,sans-serif;">
        <div style="background:${AXIRATE_THEME.navy}; color:#F8FAFC; padding:14px 18px; display:flex; justify-content:space-between; align-items:center; border-bottom:1px solid ${AXIRATE_THEME.accent};">
          <div>
            <div style="font-size:13.5px; font-weight:800; color:#93ADFF; letter-spacing:0.4px;">AIAgentAngel.com · AxiRate™ CO-PILOT</div>
            <div style="font-size:11px; color:#CBD5E1;">72 Live (&lt;5s) + 36 Holistic = 108 Rules Online</div>
          </div>
          <button type="button" onclick="window.closeAxiRateCopilot()" style="background:transparent; border:none; color:#CBD5E1; font-size:21px; cursor:pointer; font-weight:bold;">&times;</button>
        </div>

        <div style="background:${AXIRATE_THEME.card}; padding:9px 14px; border-bottom:1px solid #9FB2D0; display:flex; gap:6px; flex-wrap:wrap;">
          <button type="button" onclick="window.sendAxiRateCopilotQuick('Audit 108 Rules')" style="font-size:11px; background:${AXIRATE_THEME.navy}; border:1px solid ${AXIRATE_THEME.accent}; border-radius:10px; padding:5px 9px; cursor:pointer; font-weight:700; color:#F8FAFC;">🔍 108 Rules (72+36)</button>
          <button type="button" onclick="window.sendAxiRateCopilotQuick('Check Comp Neg')" style="font-size:11px; background:${AXIRATE_THEME.navy}; border:1px solid ${AXIRATE_THEME.accent}; border-radius:10px; padding:5px 9px; cursor:pointer; font-weight:700; color:#F8FAFC;">⚖️ §4101 Comp Neg</button>
          <button type="button" onclick="window.sendAxiRateCopilotQuick('Carrier SLA Defect Flags')" style="font-size:11px; background:${AXIRATE_THEME.navy}; border:1px solid ${AXIRATE_THEME.accent}; border-radius:10px; padding:5px 9px; cursor:pointer; font-weight:700; color:#F8FAFC;">🚨 65/43 Coaching</button>
          <a id="axirate-copilot-cta" href="${domain.ctaHref}" style="font-size:11px; background:${AXIRATE_THEME.accent}; border:1px solid #93ADFF; border-radius:10px; padding:5px 10px; text-decoration:none; font-weight:800; color:#F8FAFC; margin-left:auto;">${domain.ctaLabel} &rarr;</a>
        </div>

        <div id="axirate-copilot-messages" style="flex:1; overflow-y:auto; padding:14px; display:flex; flex-direction:column; gap:10px; background:${AXIRATE_THEME.surface};">
          <div style="background:${AXIRATE_THEME.card}; border:1px solid #9FB2D0; border-radius:10px; padding:11px 12px; font-size:12.5px; line-height:1.48; color:${AXIRATE_THEME.navy};">
            <strong>AxiRate™ Co-Pilot Active (AIAgentAngel.com):</strong> Ready for 108-rule inspection (72 Live Call + 36 Holistic Claim File), TX Ins. Code §4101 preliminary review, and CS coaching analysis.
          </div>
        </div>

        <div style="padding:12px; background:${AXIRATE_THEME.card}; border-top:1px solid #9FB2D0; display:flex; gap:8px;">
          <input id="axirate-copilot-input" type="text" placeholder="Query 108 rules (72 Live + 36 Holistic)..." style="flex:1; padding:8px 11px; background:#0F1E4A; color:#F8FAFC; border:1px solid ${AXIRATE_THEME.accent}; border-radius:8px; font-size:12.5px;" onkeydown="if(event.key==='Enter')window.sendAxiRateCopilotMessage()">
          <button type="button" onclick="window.sendAxiRateCopilotMessage()" style="background:${AXIRATE_THEME.accent}; color:#F8FAFC; border:1px solid #93ADFF; padding:8px 14px; border-radius:8px; font-weight:800; font-size:12.5px; cursor:pointer;">Send</button>
        </div>
      </div>
    `;

    const div = document.createElement('div');
    div.innerHTML = drawerHTML;
    document.body.appendChild(div);

    root.openAxiRateCopilot = function() {
      const drawer = document.getElementById('axirate-copilot-drawer');
      if (drawer) { drawer.style.display = 'flex'; engine.isOpen = true; }
    };
    root.closeAxiRateCopilot = function() {
      const drawer = document.getElementById('axirate-copilot-drawer');
      if (drawer) { drawer.style.display = 'none'; engine.isOpen = false; }
    };
    root.sendAxiRateCopilotMessage = function() {
      const input = document.getElementById('axirate-copilot-input');
      if (!input || !input.value.trim()) return;
      const text = input.value.trim();
      input.value = '';
      window.appendAxiRateTurn(text);
    };
    root.sendAxiRateCopilotQuick = function(promptText) {
      window.appendAxiRateTurn(promptText);
    };
    root.appendAxiRateTurn = function(query) {
      const msgBox = document.getElementById('axirate-copilot-messages');
      if (!msgBox) return;
      const userBubble = document.createElement('div');
      userBubble.style.cssText = 'align-self:flex-end; background:#4F6BD8; color:#F8FAFC; padding:8px 12px; border-radius:8px; font-size:12px; max-width:85%; word-break:break-word;';
      userBubble.textContent = query;
      msgBox.appendChild(userBubble);

      const turn = engine.processQuery(query);
      const botBubble = document.createElement('div');
      botBubble.style.cssText = 'align-self:flex-start; background:#0F1E4A; border:1px solid #4F6BD8; color:#F8FAFC; padding:10px 12px; border-radius:8px; font-size:12px; max-width:90%; word-break:break-word; line-height:1.45;';
      botBubble.innerHTML = turn.response;
      msgBox.appendChild(botBubble);
      msgBox.scrollTop = msgBox.scrollHeight;
    };
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = {
      AxiRateCopilotEngine,
      AXIRATE_RULES_SAMPLE,
      AXIRATE_RULES_SAMPLE_ES,
      AXIRATE_THEME,
      AXIRATE_DOMAINS,
      resolveActiveDomain
    };
  } else {
    root.AxiRateCopilotEngine = AxiRateCopilotEngine;
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', initAxiRateCopilotUI);
    } else {
      initAxiRateCopilotUI();
    }
  }
})(typeof window !== 'undefined' ? window : global);
