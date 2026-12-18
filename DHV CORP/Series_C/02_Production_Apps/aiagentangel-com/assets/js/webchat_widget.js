/**
 * AIAgentAngel.com Production Draggable Webchat + 2nd Listener + Live Summary & 20-Scenario Diagram Widget
 * ========================================================================================================
 * - 100% Pointer-Draggable Floating Launcher (`[data-floating-chat="true"]`) & Modal Header bounded in viewport
 * - Live `POST /api/chat` + Cloud Run fallback + full offline client-side 2nd Listener EN/ES engine
 * - Phonetic Peril Clarification ("hair" -> "hail", "pelo" -> "granizo"), Matthew/Angel Dual-Value Q&A, Slot Extraction
 * - 1-Click `📄 Live Summary & Diagram` toolbar button + automatic post-intake clickable PC/Mobile summary link card
 * - Strict Two-Domain Isolation: AIAgentAngel.com + (469) 916-6767 + TX Ins. Code §4101 Preliminary Notice
 */
(function () {
  'use strict';
  if (window.__AgentAngelWebchatLoaded || document.getElementById('aa-chat-widget-wrapper')) return;
  window.__AgentAngelWebchatLoaded = true;

  var CLOUD_RUN_CHAT_URL = 'https://angel-voice-server-yjckvdlrga-uc.a.run.app/api/chat';

  function resolveSiteBasePrefix() {
    var scripts = document.querySelectorAll('script[src*="webchat_widget.js"]');
    for (var i = scripts.length - 1; i >= 0; i--) {
      var raw = scripts[i].getAttribute('src') || '';
      if (raw.indexOf('assets/js/webchat_widget.js') !== -1) {
        return raw.split('assets/js/webchat_widget.js')[0];
      }
    }
    return '';
  }

  var BASE_PREFIX = resolveSiteBasePrefix();
  var SESSION_ID = 'wc-clm-' + Math.random().toString(36).slice(2, 10);
  var CHAT_HISTORY = [];

  function getPageLanguage() {
    var docLang = (document.documentElement.getAttribute('data-lang') || document.documentElement.lang || window.aa_lang || '').toLowerCase();
    return docLang.indexOf('es') === 0 ? 'es' : 'en';
  }

  window.aaDetectLang = function (text) {
    if (!text || typeof text !== 'string') return getPageLanguage();
    if (/[áéíóúñ¿¡]|\b(hola|buenos\s+d[ií]as|reclamo|p[oó]liza|da[ñn]o|siniestro|ayer|heridos|choque|chocaron|granizo|inundaci[oó]n|camioneta|pelo|cu[aá]nto|resumen|diagrama|habla\s+espa[ñn]ol)\b/i.test(text)) {
      return 'es';
    }
    if (/\b(hello|hi|claim|policy|rear-?ended|hail|flood|summary|diagram|how\s+much|axirate)\b/i.test(text)) {
      return 'en';
    }
    return getPageLanguage();
  };

  function encodeBase64Url(obj) {
    try {
      var json = JSON.stringify(obj);
      var b64 = window.btoa(unescape(encodeURIComponent(json)));
      return b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    } catch (e) {
      return '';
    }
  }

  window.__aaPerspectiveSession = window.__aaPerspectiveSession || {
    shortCode: SESSION_ID.slice(-6).toUpperCase(),
    fnolData: {}
  };

  window.aaExtractPerspectiveSlots = function (text, sessionObj, forceLang) {
    if (!text || typeof text !== 'string') return null;
    var s = sessionObj || window.__aaPerspectiveSession;
    s.fnolData = s.fnolData || {};
    var d = s.fnolData;
    var lang = forceLang || window.aaDetectLang(text);

    var nameMatch = text.match(/\b(?:my\s+name\s+is|this\s+is|i\s+am|me\s+llamo|mi\s+nombre\s+es)\s+([A-ZÁÉÍÓÚÑ][a-záéíóúñ]+(?:\s+[A-ZÁÉÍÓÚÑ][a-záéíóúñ]+){0,2})/i);
    if (nameMatch && !d.callerName && !/\b(safe|calling|reporting|hola|hello)\b/i.test(nameMatch[1])) {
      d.callerName = nameMatch[1].trim();
    }

    var polMatch = text.match(/\b(?:pol(?:icy|iza)?\s*(?:#|num(?:ber)?|no\.?)?\s*[:=-]?\s*)?((?:PA|TX|FL|CA|POL|CLM)[- ]?[A-Z0-9-]{4,14}|03MGEP[A-Z0-9-]{3,12}|\b[A-Z]{2,4}[- ]?\d{5,10})\b/i);
    if (polMatch && !d.policyNumber) d.policyNumber = polMatch[1].toUpperCase().replace(/\s+/g, '-');

    var dateMatch = text.match(/\b(today|yesterday|this\s+morning|last\s+night|tonight|ayer|hoy|esta\s+ma[ñn]ana|anoche|\d{1,2}[\/\-]\d{1,2}(?:[\/\-]\d{2,4})?)\b/i);
    if (dateMatch && !d.dateOfLoss) d.dateOfLoss = dateMatch[1];

    var vehMatch = text.match(/\b((?:19|20)\d{2}\s+(?:Ford|Toyota|Honda|Acura|Chevy|Chevrolet|GMC|Ram|Nissan|Jeep|Tesla|Hyundai|Kia|Subaru|BMW|Mercedes|Lexus)(?:\s+[A-Za-z0-9-]+){1,2})/i);
    if (vehMatch && !d.vehicleInfo) d.vehicleInfo = vehMatch[1].trim();

    var locMatch = text.match(/\b(\d{2,6}\s+[A-Za-z0-9.\s]{2,28}\b(?:St|Street|Ave|Avenue|Rd|Road|Blvd|Dr|Drive|Ln|Lane|Way|Pkwy|Hwy)|(?:I-35E?|I-20|I-10|I-45|US-\d+)(?:\s+(?:in|near|at|en|&|and)\s+[A-Za-z0-9.\s]{2,22})?|(?:Oak\s+Lawn|Mockingbird|Lemmon)[A-Za-z0-9.\s,&]{0,28})/i);
    if (locMatch && !d.locationOfLoss) d.locationOfLoss = locMatch[1].trim();

    var isFallingTree = /\b(tree|branch|limb|falling\s+object|fell\s+on|[aá]rbol|rama|cay[oó]\s+sobre)\b/i.test(text);
    var isRockChip = /\b(rock\s+chip|pebble|stone\s+chip|piedra|pedrada)\b/i.test(text);
    if (isFallingTree) { d.lossType = 'falling_object'; }
    else if (/\b(windshield|glass|rock\s+chip|parabrisas|cristal)\b/i.test(text)) { d.lossType = isRockChip ? 'glass_chip' : 'glass'; }
    else if (/\b(flood|flooded|rising\s+water|submerged|inundaci[oó]n)\b/i.test(text)) { d.lossType = 'flood'; }
    else if (/\b(hail|hailstorm|granizo)\b/i.test(text)) { d.lossType = 'hail'; }
    else if (/\b(deer|animal|venado)\b/i.test(text)) { d.lossType = 'animal'; }
    else if (/\b(stolen|theft|vandalism|robo|vandalismo)\b/i.test(text)) { d.lossType = 'theft'; }
    else if (/\b(rear-?end|t-?bone|broadside|left\s+turn|sideswipe|collision|crash|hit|choque|chocaron|accidente)\b/i.test(text)) { d.lossType = 'collision'; }

    if (/\b(no\s+injur|nobody\s+(?:was\s+)?(?:hurt|injured)|everyone\s+is\s+(?:ok|fine|safe)|sin\s+heridos|no\s+hay\s+heridos|estamos\s+bien)\b/i.test(text)) {
      d.injuryStatus = false;
    } else if (/\b(injur|hurt|ambulance|hospital|neck\s+pain|back\s+pain|whiplash|herido|lesi[oó]n|ambulancia|dolor)\b/i.test(text)) {
      d.injuryStatus = true;
    }

    if (/\b(not\s+drivable|undrivable|can'?t\s+drive|cannot\s+drive|towed|needs\s+a\s+tow|no\s+se\s+puede\s+manejar|gr[uú]a)\b/i.test(text)) {
      d.drivable = false;
    } else if (/\b(drivable|drove\s+(?:it\s+)?home|still\s+drives|se\s+puede\s+manejar)\b/i.test(text)) {
      d.drivable = true;
    }

    var capturedSlots = Object.keys(d).filter(function (k) {
      return d[k] !== undefined && d[k] !== null && d[k] !== '';
    });

    var routeQueue = d.injuryStatus === true || d.drivable === false ? 'URGENT_SENIOR_ADJUSTER' : (d.lossType && d.lossType.indexOf('glass') === 0 ? 'FAST_TRACK_GLASS' : 'STANDARD_ADJUSTER');
    return {
      language: lang,
      extractedFields: d,
      capturedSlots: capturedSlots,
      routeQueue: routeQueue,
      recordType: 'Preliminary — TX Ins. Code §4101 Non-Adjudication'
    };
  };

  window.aaBuildSummaryUrl = function (overrideCode, overrideScore) {
    var s = window.__aaPerspectiveSession;
    var code = overrideCode || s.shortCode || 'WC901A';
    var score = overrideScore || s.axiScore || 96;
    var payload = {
      shortCode: code,
      channel: 'webchat',
      domain: 'AIAgentAngel.com',
      did: '(469) 916-6767',
      persona: 'claims',
      lang: getPageLanguage(),
      recordType: 'Preliminary — TX Ins. Code §4101',
      axiScore: score,
      band: score >= 90 ? 'STRONG' : 'PASS',
      slots: s.fnolData || {}
    };
    var encoded = encodeBase64Url(payload);
    return BASE_PREFIX + 'webchat_summary_report.html?code=' + encodeURIComponent(code) + '&data=' + encodeURIComponent(encoded) + '#scene-diagram-20';
  };

  window.aaOpenLiveSummaryReport = function () {
    var url = window.aaBuildSummaryUrl();
    window.open(url, '_blank', 'noopener');
  };

  window.aaRenderSummaryLinkCard = function (lang, shortCode, axiScore) {
    var es = lang === 'es';
    var code = shortCode || window.__aaPerspectiveSession.shortCode || 'WC901A';
    var score = axiScore || window.__aaPerspectiveSession.axiScore || 96;
    var reportHref = window.aaBuildSummaryUrl(code, score);
    return '<div class="aa-summary-link-card" style="margin-top:9px;padding:10px 12px;background:#0F1E4A;border:1.5px solid #6EE7B7;border-radius:10px;font-size:12px;line-height:1.45;">' +
      '<div style="display:flex;justify-content:space-between;align-items:center;gap:6px;margin-bottom:5px;">' +
        '<span style="font-weight:800;color:#6EE7B7;font-size:10.5px;text-transform:uppercase;">📄 ' + (es ? 'Resumen FNOL + Diagrama 20 Escenarios Listo' : 'Live FNOL Summary + 20-Scenario Diagram Ready') + '</span>' +
        '<span style="background:#065F46;color:#A7F3D0;padding:1px 7px;border-radius:999px;font-size:10px;font-weight:800;">AxiScore ' + score + '/100</span>' +
      '</div>' +
      '<div style="color:#CBD5E1;font-size:11px;margin-bottom:8px;">' +
        (es ? 'Código corto: <code>/c/' + code + '</code> &middot; Escala real Expedition vs. RAV4 &middot; Preliminar §4101' : 'Short Ref: <code>/c/' + code + '</code> &middot; True-Scale Expedition vs. RAV4 &middot; §4101 Preliminary') +
      '</div>' +
      '<a href="' + reportHref + '" target="_blank" rel="noopener" style="display:block;text-align:center;background:#4F6BD8;color:#F8FAFC;border:1px solid #93ADFF;padding:7px 10px;border-radius:7px;font-weight:800;text-decoration:none;font-size:11.5px;">' +
        (es ? 'Abrir Resumen y Diagrama Interactivo (PC / Móvil) ↗' : 'Open Interactive Summary &amp; 20-Scenario Diagram (PC / Mobile) ↗') +
      '</a>' +
    '</div>';
  };

  window.aaEvaluateOpenEndedTurn = async function (text, session, persona, history, lang) {
    var payload = JSON.stringify({
      message: text,
      session: session || SESSION_ID,
      persona: persona || 'claims',
      history: history || [],
      lang: lang || window.aaDetectLang(text)
    });

    // 1. Same-origin /api/chat (Vercel rewrite or local voice server)
    if (window.location.protocol !== 'file:') {
      try {
        var r1 = await window.fetch('/api/chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: payload
        });
        if (r1.ok) {
          var j1 = await r1.json();
          if (j1 && typeof j1.response === 'string' && !j1.offlineStaticQaMock) {
            return j1;
          }
        }
      } catch (_) {}
    }

    // 2. Cloud Run fallback when running static preview or offline mock
    if (typeof AbortController !== 'undefined' && navigator.onLine !== false && window.location.hostname !== '127.0.0.1') {
      try {
        var ctrl = new AbortController();
        var timer = setTimeout(function () { ctrl.abort(); }, 3200);
        var r2 = await window.fetch(CLOUD_RUN_CHAT_URL, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: payload,
          signal: ctrl.signal
        });
        clearTimeout(timer);
        if (r2.ok) {
          var j2 = await r2.json();
          if (j2 && typeof j2.response === 'string') return j2;
        }
      } catch (_) {}
    }
    return null;
  };

  function buildClientSecondListenerReply(text, lang, extracted) {
    var l = text.toLowerCase();
    var es = lang === 'es';
    var viewerHref = BASE_PREFIX + 'CLAIMS_SUITE_MASTER_VIEWER.html';
    var rulesHref = BASE_PREFIX + 'v3_axirate_siu_qa/axirate_108_rules_matrix.html';

    // 1. 2nd Listener Phonetic Peril Clarification ("hair" -> "hail", "pelo" -> "granizo")
    var enPeril = text.match(/\b(hair|male|care|air|hood|food)\s+(?:claim|damage)\b/i);
    if (enPeril) {
      return 'I heard "' + enPeril[1] + ' claim", and my 2nd Listener wants to make sure I log the exact peril accurately—did you mean <strong>hail storm damage</strong>, a <strong>collision</strong>, or <strong>flood/water</strong> damage?';
    }
    var esPeril = text.match(/\b(?:reclamo|da[ñn]o)\s+de\s+(pelo|cabello|aire|correo)\b/i);
    if (esPeril) {
      return 'Escuché un reclamo de "' + esPeril[1] + '", y nuestro 2do Oyente quiere confirmar el tipo exacto de siniestro: ¿se refiere a daños por <strong>granizo</strong>, <strong>colisión</strong> o <strong>inundación</strong>?';
    }

    // 2. Explicit Summary / Diagram request
    if (/\b(summary|summarize|report|diagram|scorecard|resumen|reporte|diagrama)\b/i.test(l)) {
      return es
        ? 'Aquí tiene su <strong>Resumen Preliminar FNOL (Código de Seguros de Texas §4101)</strong>, su <strong>Diagrama de Escena a Escala Real (20 escenarios)</strong> y su evaluación AxiRate™ de 108 reglas:'
        : 'Here is your <strong>Preliminary FNOL Summary (TX Ins. Code §4101)</strong>, <strong>20-Scenario True-Scale Diagram</strong>, and <strong>108-Rule AxiRate™ Scorecard</strong>:';
    }

    // 3. Matthew / Angel Dual-Value Q&A
    if (/\b(matthew|dual|2nd\s+listener|second\s+listener|segundo\s+oyente)\b/i.test(l)) {
      return es
        ? '<strong>Matthew + AI Agent Angel (Arquitectura de 2do Oyente):</strong> Mientras el especialista atiende en el Timbre 1 sin esperas, el 2do Oyente detecta ambigüedades fonéticas en tiempo real, solicita las 5 fotos con metadatos EXIF por SMS y audita las 108 reglas en menos de 5 segundos.'
        : '<strong>Matthew + AI Agent Angel (2nd Listener Architecture):</strong> While Ring-1 voice/chat captures calm, non-leading intake facts, our parallel 2nd Listener catches phonetic peril slips, dispatches the 5-Photo EXIF SMS link, and scores all 108 AxiRate™ rules in under 5 seconds.';
    }

    // 4. AxiRate 108 Rules (72 Live + 36 Holistic / 65 Coaching + 43 Red Flags)
    if (/\b(axirate|108|72|36|audit|qa|compliance|reglas|auditor[ií]a)\b/i.test(l)) {
      return es
        ? '<strong>Motor AxiRate™ de 108 Reglas (6 Pilares):</strong> Audita el 100% de las llamadas y expedientes frente al muestreo manual del 2%–6%: <strong>72 Reglas de Llamada en Vivo (&lt;5s)</strong> + <strong>36 Reglas Holísticas de Expediente</strong> = 108 Reglas (65 Factores de Coaching + 43 Banderas Rojas).<br><br>👉 <a href="' + rulesHref + '" style="color:#93ADFF;text-decoration:underline;font-weight:700;">Abrir Matriz Interactiva de 108 Reglas AxiRate™</a>'
        : '<strong>AxiRate™ 108-Rule Engine (6 Pillars):</strong> Replaces 2%–6% random sampling by scoring 100% of calls and files: <strong>72 Live Call Rules (&lt;5s)</strong> + <strong>36 Holistic Claim File Rules</strong> = 108 Total (<strong>65 CS Coaching Factors</strong> + <strong>43 Critical Red Flags</strong>).<br><br>👉 <a href="' + rulesHref + '" style="color:#93ADFF;text-decoration:underline;font-weight:700;">Open AxiRate™ 108-Rule Matrix</a>';
    }

    // 5. FNOL / CAT Surge / ACORD Demo
    if (/\b(fnol|intake|cat|surge|hail|acord|guidewire|claimcenter|ingesta|siniestro)\b/i.test(l) && (!extracted || extracted.capturedSlots.length < 2)) {
      return es
        ? '<strong>Ingesta FNOL 24/7 en el Timbre 1:</strong> Captura hechos de colisión y clima severo en una sola llamada, solicita 5 fotos EXIF por SMS (VIN, odómetro, 4 esquinas, daño, reporte policial) y sincroniza JSON ACORD 901 con Guidewire ClaimCenter.<br><br>👉 <a href="' + viewerHref + '" style="color:#93ADFF;text-decoration:underline;font-weight:700;">Abrir Suite Maestra de Reclamos</a>'
        : '<strong>Ring-1 24/7 FNOL &amp; CAT Surge Intake:</strong> Conducts calm single-call intake, texts the 5-Photo EXIF link (VIN barcode, odometer, 4 corners, impact zone, Police CR-3), and posts preliminary ACORD 901 payloads to Guidewire ClaimCenter.<br><br>👉 <a href="' + viewerHref + '" style="color:#93ADFF;text-decoration:underline;font-weight:700;">Open Claims Suite Master Viewer</a>';
    }

    // 6. ROI / Pricing / LAE
    if (/\b(roi|cost|pricing|price|lae|savings|precio|costo|ahorro)\b/i.test(l)) {
      return es
        ? '<strong>ROI para Aseguradoras y TPAs:</strong> Reduce el gasto de ajuste (LAE) entre 20% y 30%, elimina el abandono en tormentas CAT al contestar en el Timbre 1 y audita el 100% de las llamadas sin cargos por minuto adicionales. Llame a nuestra demo 24/7 al <strong>(469) 916-6767</strong>.'
        : '<strong>Carrier &amp; TPA ROI:</strong> Cuts FNOL Loss Adjustment Expense (LAE) by 20%–30%, eliminates CAT storm hold abandonment on Ring 1, and audits 100% of calls on your floor in under 5 seconds. Test our live 24/7 voice line at <strong>(469) 916-6767</strong>.';
    }

    // 7. Security / §4101 Compliance
    if (/\b(security|4101|statutory|hipaa|soc2|vpc|tcpa|seguridad|cumplimiento)\b/i.test(l)) {
      return es
        ? '<strong>Cumplimiento Código de Seguros de Texas §4101 y Seguridad:</strong> Operamos estrictamente como conducto administrativo preliminar sin adjudicar cobertura ni culpa; integración SIP/Webhook con retención cifrada SHA-256.'
        : '<strong>TX Ins. Code §4101 Compliance &amp; Enterprise Security:</strong> Strictly operates as a preliminary administrative intake conduit—all coverage and liability decisions remain 100% with your licensed adjusters. Full SHA-256 EXIF chain of custody.';
    }

    // 8. Multi-slot intake progression
    if (extracted && extracted.capturedSlots.length >= 1) {
      var d = extracted.extractedFields;
      if (!d.policyNumber) {
        return es
          ? 'Gracias, he registrado esos detalles preliminares en su expediente. ¿Me puede indicar su <strong>número de póliza</strong> y si hubo personas lesionadas?'
          : 'Thank you—I have logged those preliminary facts. Could you share your <strong>policy number</strong> and confirm whether anyone was injured?';
      }
      return es
        ? 'He estructurado los datos preliminares de su siniestro (§4101) y generado su resumen interactivo y diagrama de escena abajo.'
        : 'I have structured your preliminary FNOL intake facts (§4101) and generated your clickable summary &amp; true-scale scene diagram below.';
    }

    return es
      ? 'Puedo mostrarle nuestra <strong>Ingesta FNOL 24/7</strong>, la <strong>Auditoría AxiRate™ de 108 Reglas</strong>, generar un <strong>Resumen y Diagrama de 20 Escenarios</strong> en vivo, o puede llamar al <strong>(469) 916-6767</strong>. ¿Qué desea probar?'
      : 'Ask me to simulate a <strong>live FNOL claim</strong>, inspect our <strong>108-Rule AxiRate™ Audit</strong>, open a <strong>clickable PC/Mobile Summary &amp; 20-Scenario Diagram</strong>, or call <strong>(469) 916-6767</strong> to test Ring-1 voice live!';
  }

  function attachPointerDrag(handleEl, moveTargetEl, onClickTap) {
    if (!handleEl || !moveTargetEl) return;
    var active = false;
    var startX = 0, startY = 0;
    var origLeft = 0, origTop = 0;
    var movedDist = 0;

    function clampPosition(nx, ny) {
      var rect = moveTargetEl.getBoundingClientRect();
      var w = rect.width || 56;
      var h = rect.height || 56;
      var maxX = Math.max(8, window.innerWidth - w - 8);
      var maxY = Math.max(8, window.innerHeight - h - 8);
      return {
        x: Math.min(maxX, Math.max(8, nx)),
        y: Math.min(maxY, Math.max(8, ny))
      };
    }

    function startDrag(clientX, clientY, targetNode) {
      if (targetNode && targetNode.closest && targetNode.closest('.aa-modal-close-btn, a')) return;
      var rect = moveTargetEl.getBoundingClientRect();
      active = true;
      movedDist = 0;
      startX = clientX;
      startY = clientY;
      origLeft = rect.left;
      origTop = rect.top;
    }

    function moveDrag(clientX, clientY) {
      if (!active) return;
      var dx = clientX - startX;
      var dy = clientY - startY;
      movedDist = Math.max(movedDist, Math.hypot(dx, dy));
      if (movedDist < 3) return;
      var clamped = clampPosition(origLeft + dx, origTop + dy);
      moveTargetEl.style.right = 'auto';
      moveTargetEl.style.bottom = 'auto';
      moveTargetEl.style.left = Math.round(clamped.x) + 'px';
      moveTargetEl.style.top = Math.round(clamped.y) + 'px';
    }

    function endDrag() {
      if (!active) return;
      active = false;
    }

    handleEl.style.touchAction = 'none';
    handleEl.style.userSelect = 'none';

    handleEl.addEventListener('pointerdown', function (e) {
      startDrag(e.clientX, e.clientY, e.target);
    });
    window.addEventListener('pointermove', function (e) {
      moveDrag(e.clientX, e.clientY);
    });
    window.addEventListener('pointerup', endDrag);

    handleEl.addEventListener('mousedown', function (e) {
      startDrag(e.clientX, e.clientY, e.target);
    });
    window.addEventListener('mousemove', function (e) {
      moveDrag(e.clientX, e.clientY);
    });
    window.addEventListener('mouseup', endDrag);

    if (typeof onClickTap === 'function') {
      handleEl.addEventListener('click', function (e) {
        if (movedDist >= 6) {
          e.preventDefault();
          e.stopPropagation();
          movedDist = 0;
          return;
        }
        movedDist = 0;
        onClickTap(e);
      });
    }
  }

  function initWebchat() {
    if (document.getElementById('aa-chat-widget-wrapper')) return;
    if (!document.body) {
      document.addEventListener('DOMContentLoaded', initWebchat);
      return;
    }

    var lang = getPageLanguage();
    var es = lang === 'es';
    var svgModalAvatar = BASE_PREFIX + 'assets/MASTER_HEADSET_HEADER_MARK_512.png';

    if (!document.getElementById('aa-webchat-styles')) {
      var style = document.createElement('style');
      style.id = 'aa-webchat-styles';
      style.textContent = [
        '.aa-chat-widget-wrapper { position:fixed; bottom:18px; right:18px; z-index:999999; font-family:"Public Sans",system-ui,sans-serif; }',
        '.aa-chat-trigger-btn { width:54px; height:54px; border-radius:50%; background:linear-gradient(135deg,#0F1E4A,#4F6BD8); color:#F8FAFC; border:2px solid #93ADFF; box-shadow:0 10px 26px rgba(9,19,48,0.5); display:flex; align-items:center; justify-content:center; cursor:grab; position:relative; touch-action:none; }',
        '.aa-chat-trigger-btn:active { cursor:grabbing; }',
        '.aa-trigger-badge { position:absolute; top:-3px; right:-3px; background:#314EC9; color:#FFFFFF; width:20px; height:20px; border-radius:50%; font-size:10.5px; font-weight:900; display:flex; align-items:center; justify-content:center; border:2px solid #93ADFF; }',
        '.aa-chat-modal { position:fixed; bottom:82px; right:18px; width:384px; max-width:calc(100vw - 20px); height:auto; max-height:min(490px, calc(100vh - 100px)); background:#091330; border:2px solid #4F6BD8; border-radius:18px; box-shadow:0 24px 56px rgba(5,10,28,0.75); display:none; flex-direction:column; overflow:hidden; z-index:999999; }',
        '.aa-chat-modal.active { display:flex; }',
        '.aa-modal-header { background:#131F47; border-bottom:1px solid rgba(147,173,255,0.28); padding:10px 14px; display:flex; align-items:center; justify-content:space-between; cursor:move; gap:10px; }',
        '.aa-header-rep-info { display:flex; align-items:center; gap:10px; min-width:0; }',
        '.aa-header-avatar { width:42px; height:42px; object-fit:contain; background:transparent !important; border:none !important; border-radius:0 !important; flex-shrink:0; display:block; }',
        '.aa-header-text h4 { font-family:"Barlow",sans-serif; font-size:14px; font-weight:800; color:#FFFFFF; margin:0; line-height:1.18; }',
        '.aa-header-text p { font-size:11px; color:#93ADFF; margin:2px 0 0 0; font-weight:700; white-space:nowrap; }',
        '.aa-modal-close-btn { background:rgba(15,30,74,0.85); border:1px solid rgba(147,173,255,0.35); border-radius:7px; color:#E2E8F0; font-size:18px; cursor:pointer; width:28px; height:28px; display:inline-flex; align-items:center; justify-content:center; line-height:1; flex-shrink:0; }',
        '.aa-toolbar-strip { background:#0F1E4A; border-bottom:1px solid rgba(147,173,255,0.22); padding:7px 12px; display:flex; gap:6px; align-items:center; justify-content:space-between; flex-wrap:nowrap; }',
        '.aa-summary-toolbar-btn { background:#314EC9; color:#FFFFFF; border:1px solid #93ADFF; border-radius:8px; padding:6px 10px; font-family:"Barlow",sans-serif; font-size:11.5px; font-weight:900; cursor:pointer; flex:1; text-align:center; }',
        '.aa-modal-body { flex:0 1 auto; max-height:245px; min-height:0; padding:12px 14px; overflow-y:auto; display:flex; flex-direction:column; gap:10px; background:#091330; }',
        '.aa-msg { max-width:94%; font-size:12.5px; line-height:1.48; padding:10px 12px; border-radius:12px; word-wrap:break-word; }',
        '.aa-msg.bot { background:#131F47; color:#E2E8F0; border:1px solid rgba(147,173,255,0.28); align-self:flex-start; }',
        '.aa-msg.user { background:#4F6BD8; color:#F8FAFC; align-self:flex-end; font-weight:600; }',
        '.aa-quick-prompts { padding:8px 12px; background:#0F1E4A; border-top:1px solid rgba(147,173,255,0.2); display:grid; grid-template-columns:1fr 1fr; gap:6px; }',
        '.aa-quick-btn { background:#131F47; border:1px solid rgba(147,173,255,0.42); color:#F1F5F9; padding:6px 10px; border-radius:8px; font-family:"Barlow",sans-serif; font-size:11.5px; font-weight:800; cursor:pointer; text-align:left; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }',
        '.aa-quick-btn:hover { background:#4F6BD8; color:#FFFFFF; border-color:#FFFFFF; }',
        '.aa-input-area { padding:10px 12px; background:#131F47; border-top:1px solid rgba(147,173,255,0.24); display:flex; gap:6px; }',
        '.aa-chat-input { flex:1; min-width:0; background:#091330; border:1px solid rgba(147,173,255,0.35); border-radius:9px; padding:8px 10px; color:#F8FAFC; font-size:12.5px; outline:none; }',
        '.aa-send-btn { background:#4F6BD8; color:#F8FAFC; border:1px solid #93ADFF; border-radius:9px; padding:8px 14px; font-family:"Barlow",sans-serif; font-weight:800; font-size:12.5px; cursor:pointer; }',
        '@media (max-width:480px) { .aa-chat-modal { right:8px; left:8px; width:auto; bottom:74px; max-height:420px; } .aa-chat-widget-wrapper { right:12px; bottom:12px; } }'
      ].join('\n');
      document.head.appendChild(style);
    }

    var wrapper = document.createElement('div');
    wrapper.id = 'aa-chat-widget-wrapper';
    wrapper.className = 'aa-chat-widget-wrapper';
    wrapper.innerHTML =
      '<button type="button" class="aa-chat-trigger-btn" id="aa-chat-trigger-btn" data-floating-chat="true" aria-label="Open AIAgentAngel Claims Webchat (Draggable)" title="Drag or Click to Open AIAgentAngel Claims Chat">' +
        '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"></path></svg>' +
        '<span class="aa-trigger-badge" id="aa-trigger-badge">1</span>' +
      '</button>' +
      '<div class="aa-chat-modal" id="aa-chat-modal" role="dialog" aria-modal="false" aria-label="AIAgentAngel Live Claims & Code QA Assistant">' +
        '<div class="aa-modal-header" id="aa-modal-drag-header" title="Drag header to move chat">' +
          '<div class="aa-header-rep-info">' +
            '<img src="' + svgModalAvatar + '" width="42" height="42" alt="AI Agent Angel 3D Headset Emblem" class="aa-header-avatar clean-headset-mark" />' +
            '<div class="aa-header-text">' +
              '<h4>AI Agent Angel.com · Live Claims</h4>' +
              '<p>● 24/7 Express FNOL &amp; 100% Call Code QA</p>' +
            '</div>' +
          '</div>' +
          '<button type="button" class="aa-modal-close-btn" id="aa-modal-close-btn" aria-label="Close Chat">&times;</button>' +
        '</div>' +
        '<div class="aa-toolbar-strip">' +
          '<button type="button" class="aa-summary-toolbar-btn" id="aa-open-summary-btn" onclick="window.aaOpenLiveSummaryReport()">' +
            (es ? '📄 Resumen 5-Partes y Diagrama CAD' : '📄 5-Part Summary &amp; CAD Diagram') +
          '</button>' +
          '<a href="tel:+14699166767" style="background:#131F47;color:#93ADFF;border:1px solid #4F6BD8;border-radius:8px;padding:5px 9px;font-family:\'Barlow\',sans-serif;font-size:11.5px;font-weight:800;text-decoration:none;white-space:nowrap;">📞 (469) 916-6767</a>' +
        '</div>' +
        '<div class="aa-modal-body" id="aa-modal-body">' +
          '<div class="aa-msg bot" id="aa-welcome-msg">' +
            (es
              ? '<strong>AI Agent Angel:</strong> ¡Hola! Pruebe un reclamo FNOL Express en vivo (inglés o español), consulte nuestra <strong>Auditoría de Código del 100% de Llamadas</strong>, o abra el <strong>Resumen de 5 Partes y Diagrama CAD</strong> arriba.'
              : '<strong>AI Agent Angel:</strong> Test a live Express FNOL claim in English or Spanish, inspect <strong>100% Deterministic Call Code QA</strong>, or open the <strong>5-Part Claim Summary &amp; OEM CAD Diagram</strong> above.') +
            '<div style="font-size:10px;color:#94A3B8;margin-top:6px;border-top:1px solid rgba(147,173,255,0.2);padding-top:4px;">' +
              '<strong>TX Ins. Code §4101:</strong> Preliminary administrative intake conduit; licensed carrier adjusters adjudicate coverage.' +
            '</div>' +
          '</div>' +
        '</div>' +
        '<div class="aa-quick-prompts">' +
          '<button type="button" class="aa-quick-btn" onclick="window.aaSendQuick(\'My 2021 Ford Expedition was rear-ended yesterday at Oak Lawn Ave, policy PA-8849201, no injuries\')">⚡ ' + (es ? 'Simular FNOL Express' : 'Simulate Express FNOL') + '</button>' +
          '<button type="button" class="aa-quick-btn" onclick="window.aaSendQuick(\'How does 100% deterministic code call QA work?\')">📊 ' + (es ? 'Auditoría 100% Código' : '100% Call Code QA') + '</button>' +
          '<button type="button" class="aa-quick-btn" onclick="window.aaSendQuick(\'Generate summary and 20-scenario diagram\')">📐 ' + (es ? 'Resumen y CAD 1:1' : '5-Part Brief &amp; CAD') + '</button>' +
          '<button type="button" class="aa-quick-btn" onclick="window.aaSendQuick(\'Carrier ROI & LAE savings\')">💰 ' + (es ? 'Ahorro y ROI' : 'Carrier &amp; TPA ROI') + '</button>' +
        '</div>' +
        '<div class="aa-input-area">' +
          '<input type="text" class="aa-chat-input" id="aa-chat-input" placeholder="' + (es ? 'Escriba un reclamo de prueba o pregunta...' : 'Type a test claim or question...') + '" />' +
          '<button type="button" class="aa-send-btn" id="aa-send-btn">' + (es ? 'Enviar' : 'Send') + '</button>' +
        '</div>' +
      '</div>';

    document.body.appendChild(wrapper);

    var triggerBtn = document.getElementById('aa-chat-trigger-btn');
    var modal = document.getElementById('aa-chat-modal');
    var modalHeader = document.getElementById('aa-modal-drag-header');
    var closeBtn = document.getElementById('aa-modal-close-btn');
    var modalBody = document.getElementById('aa-modal-body');
    var chatInput = document.getElementById('aa-chat-input');
    var sendBtn = document.getElementById('aa-send-btn');

    function toggleModal(forceOpen) {
      var willOpen = typeof forceOpen === 'boolean' ? forceOpen : !modal.classList.contains('active');
      modal.classList.toggle('active', willOpen);
      if (willOpen && chatInput) chatInput.focus();
    }

    window.aaOpenWebchatModal = function () { toggleModal(true); };
    window.openInteractiveWebchat = function () { toggleModal(true); };

    attachPointerDrag(triggerBtn, wrapper, function () { toggleModal(); });
    attachPointerDrag(modalHeader, modal, null);

    if (closeBtn) closeBtn.addEventListener('click', function () { toggleModal(false); });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && modal && modal.classList.contains('active')) {
        toggleModal(false);
      }
    });

    if (chatInput) {
      chatInput.addEventListener('keydown', function (e) {
        if (e.key === 'Enter') {
          e.preventDefault();
          window.aaSendMessage();
        }
      });
    }
    if (sendBtn) sendBtn.addEventListener('click', function () { window.aaSendMessage(); });

    window.aaSendMessage = async function () {
      var text = chatInput ? chatInput.value.trim() : '';
      if (!text) return;
      chatInput.value = '';

      var userDiv = document.createElement('div');
      userDiv.className = 'aa-msg user';
      userDiv.textContent = text;
      modalBody.appendChild(userDiv);
      modalBody.scrollTop = modalBody.scrollHeight;

      var detectedLang = window.aaDetectLang(text);
      var extracted = window.aaExtractPerspectiveSlots(text, window.__aaPerspectiveSession, detectedLang);
      var apiRes = await window.aaEvaluateOpenEndedTurn(text, SESSION_ID, 'claims', CHAT_HISTORY, detectedLang);

      CHAT_HISTORY.push({ role: 'user', content: text });

      var replyHtml = '';
      var summaryReady = false;
      var shortCode = window.__aaPerspectiveSession.shortCode;
      var axiScore = 96;

      if (apiRes && apiRes.response) {
        replyHtml = String(apiRes.response)
          .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
          .replace(/\n/g, '<br>');
        if (apiRes.shortCode) {
          shortCode = apiRes.shortCode;
          window.__aaPerspectiveSession.shortCode = shortCode;
        }
        if (apiRes.axiScore) {
          axiScore = apiRes.axiScore;
          window.__aaPerspectiveSession.axiScore = axiScore;
        }
        if (apiRes.extractedSlots && typeof apiRes.extractedSlots === 'object') {
          Object.assign(window.__aaPerspectiveSession.fnolData, apiRes.extractedSlots);
        }
        summaryReady = Boolean(apiRes.summaryReady);
      } else {
        replyHtml = buildClientSecondListenerReply(text, detectedLang, extracted);
      }

      CHAT_HISTORY.push({ role: 'assistant', content: replyHtml.replace(/<[^>]+>/g, '') });

      var explicitAsk = /\b(summary|summarize|report|diagram|scorecard|resumen|reporte|diagrama)\b/i.test(text);
      if (summaryReady || explicitAsk || (extracted && extracted.capturedSlots.length >= 2)) {
        replyHtml += window.aaRenderSummaryLinkCard(detectedLang, shortCode, axiScore);
      }

      var botDiv = document.createElement('div');
      botDiv.className = 'aa-msg bot';
      botDiv.innerHTML = '<strong>AIAgentAngel.com:</strong> ' + replyHtml;
      modalBody.appendChild(botDiv);
      modalBody.scrollTop = modalBody.scrollHeight;
    };

    window.aaSendQuick = function (promptText) {
      if (!modal.classList.contains('active')) toggleModal(true);
      if (chatInput) chatInput.value = promptText;
      window.aaSendMessage();
    };
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initWebchat);
  } else {
    initWebchat();
  }
})();
