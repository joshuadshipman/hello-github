/**
 * AgentAngel.io Draggable Trades Webchat + Live Call Summary Card
 * ==============================================================================
 * - Pointer-Draggable Floating Launcher (`[data-floating-chat="true"]`) bounded in viewport
 * - Live `POST /api/chat` + Cloud Run fallback + offline EN/ES Trades intake engine
 * - Canonical Pricing Ladder ONLY: Founding $99/mo, Standard ' + P_STANDARD + '/mo (No AxiRate),
 *   Team + AxiRate $449/mo, Multi-Truck Custom Quote; 14-day free trial + 30-day guarantee
 * - Strict Two-Domain Isolation: AgentAngel.io + (754) 334-2877 ONLY (Zero 469 / Zero 972)
 */
(function () {

  const PRICE_LOCK = (typeof window !== 'undefined' && window.AAIO_PLUMBING_PRICE_LOCK) || {
    foundingMonthlyUsd: 99,
    standardMonthlyUsd: 249,
    teamAxiRateMonthlyUsd: 449,
    fleetMode: 'Custom Quote',
    fleetContactEmail: 'hello@agentangel.io',
    freeTrialDays: 14,
    guaranteeDays: 30,
    tradesDidDisplay: '(754) 334-2877'
  };
  const P_FOUNDING = '$' + PRICE_LOCK.foundingMonthlyUsd;
  const P_STANDARD = '$' + PRICE_LOCK.standardMonthlyUsd;
  const P_TEAM = '$' + PRICE_LOCK.teamAxiRateMonthlyUsd;

  'use strict';
  if (window.__AgentAngelTradesChatLoaded || document.getElementById('aa-chat-widget-wrapper')) return;
  window.__AgentAngelTradesChatLoaded = true;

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

  function readPreCallDossierFromUrl() {
    try {
      var sp = new URLSearchParams(window.location.search || '');
      var shop = (sp.get('shop') || sp.get('business') || '').trim();
      var owner = (sp.get('owner') || sp.get('contact') || '').trim();
      var city = (sp.get('city') || '').trim();
      var state = (sp.get('state') || '').trim();
      var phone = (sp.get('phone') || '').trim();
      var email = (sp.get('email') || '').trim();
      var zips = (sp.get('zips') || sp.get('serviceZips') || '').trim();
      var website = (sp.get('website') || '').trim();
      var dossierId = (sp.get('dossier') || '').trim();
      if (!shop && !city && !phone && !website) return null;
      return { shop: shop, owner: owner, city: city, state: state, phone: phone, email: email, zips: zips, website: website, dossierId: dossierId };
    } catch (_) {
      return null;
    }
  }

  var BASE_PREFIX = resolveSiteBasePrefix();
  var TRADE_PERSONA = 'plumbing';
  var PRECALL_DOSSIER = readPreCallDossierFromUrl();
  var SESSION_ID = 'wc-plm-' + Math.random().toString(36).slice(2, 10);
  var CHAT_HISTORY = [];

  function getLang() {
    var docLang = (document.documentElement.getAttribute('data-lang') || document.documentElement.lang || '').toLowerCase();
    if (docLang.indexOf('es') === 0 || (document.body && document.body.classList.contains('lang-es'))) return 'es';
    return 'en';
  }

  function detectTurnLang(text) {
    if (!text) return getLang();
    if (/[áéíóúñ¿¡]|\b(hola|plomer|fuga|agua|foto|cita|precio|emergencia|calentador|resumen|reporte|pago|stripe|espa[ñn]ol)\b/i.test(text)) return 'es';
    if (/\b(hello|hi|leak|pipe|water\s+heater|pricing|cost|forward|summary|report|stripe|team|truck)\b/i.test(text)) return 'en';
    return getLang();
  }

  function encodeBase64Url(obj) {
    try {
      var json = JSON.stringify(obj);
      var b64 = window.btoa(unescape(encodeURIComponent(json)));
      return b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    } catch (_) {
      return '';
    }
  }

  window.__aaTradeSession = window.__aaTradeSession || {
    shortCode: SESSION_ID.slice(-6).toUpperCase(),
    axiScore: 95,
    precallDossier: PRECALL_DOSSIER,
    ticket: PRECALL_DOSSIER ? {
      shopName: PRECALL_DOSSIER.shop,
      cityState: [PRECALL_DOSSIER.city, PRECALL_DOSSIER.state].filter(Boolean).join(', '),
      callerPhone: PRECALL_DOSSIER.phone
    } : {}
  };

  function extractTradeSlots(text, lang) {
    var t = window.__aaTradeSession.ticket;
    var s = String(text || '').trim();
    if (!s) return { count: 0, ticket: t };

    var nameMatch = s.match(/\b(?:my\s+name\s+is|this\s+is|i\s+am|me\s+llamo|mi\s+nombre\s+es)\s+([A-ZÁÉÍÓÚÑ][a-záéíóúñ]+(?:\s+[A-ZÁÉÍÓÚÑ][a-záéíóúñ]+){0,2})/i);
    if (nameMatch && !t.callerName && !/\b(leaking|under|calling|hola|hello)\b/i.test(nameMatch[1])) {
      t.callerName = nameMatch[1].trim();
    }
    var phoneMatch = s.match(/(?:\+?1[-.\s]?)?\(?(\d{3})\)?[-.\s]?(\d{3})[-.\s]?(\d{4})\b/);
    if (phoneMatch && !t.callerPhone) {
      t.callerPhone = '(' + phoneMatch[1] + ') ' + phoneMatch[2] + '-' + phoneMatch[3];
    }
    var addrMatch = s.match(/\b(\d{2,5}\s+[A-Za-z0-9.\s]{2,28}\b(?:St|Street|Ave|Avenue|Rd|Road|Blvd|Dr|Drive|Ln|Lane|Way|Ct|Court|Pkwy)|(?:Calle|Avenida)\s+[A-Za-z0-9.\s#]{3,28})/i);
    if (addrMatch && !t.serviceAddress) {
      t.serviceAddress = addrMatch[1].trim();
    }
    if (!t.urgency) {
      if (/\b(burst|active\s+leak|flooding|gushing|sewer\s+backup|gas|emergencia|fuga\s+activa|inundando)\b/i.test(s)) {
        t.urgency = lang === 'es' ? 'EMERGENCIA INMEDIATA' : 'EMERGENCY_IMMEDIATE';
      } else if (/\b(quote|estimate|flush|routine|tomorrow|next\s+week|cotizaci[oó]n|rutina|ma[ñn]ana)\b/i.test(s)) {
        t.urgency = lang === 'es' ? 'CITA PROGRAMADA' : 'SCHEDULED_APPOINTMENT';
      }
    }
    var eqMatch = s.match(/\b(Bradford\s+White|Rheem|AO\s+Smith|Navien|Rinnai|tankless|water\s+heater|50[- ]gal|kitchen\s+sink|slab\s+leak|calentador)\b/i);
    if (eqMatch && !t.equipmentType) t.equipmentType = eqMatch[1];
    var winMatch = s.match(/\b(right\s+now|asap|today|this\s+afternoon|tomorrow\s+morning|hoy|ahora\s+mismo|urgente|ma[ñn]ana)\b/i);
    if (winMatch && !t.preferredWindow) t.preferredWindow = winMatch[1];
    if (!t.problemDescription && /\b(leak|pipe|sink|water\s+heater|drain|sewer|slab|fuga|tuber[ií]a|calentador)\b/i.test(s)) {
      t.problemDescription = s.slice(0, 220);
    }
    var keys = Object.keys(t).filter(function (k) { return t[k] !== undefined && t[k] !== null && t[k] !== ''; });
    return { count: keys.length, keys: keys, ticket: t };
  }

  function buildConfirmOnboardingHref() {
    var d = PRECALL_DOSSIER;
    if (!d) return BASE_PREFIX + 'onboarding.html?trade=plumbing&tier=founding_99';
    var q = new URLSearchParams();
    q.set('trade', 'plumbing');
    q.set('tier', 'founding_99');
    if (d.shop) q.set('shop', d.shop);
    if (d.owner) q.set('owner', d.owner);
    if (d.city) q.set('city', d.city);
    if (d.state) q.set('state', d.state);
    if (d.phone) q.set('phone', d.phone);
    if (d.email) q.set('email', d.email);
    if (d.zips) q.set('zips', d.zips);
    if (d.website) q.set('website', d.website);
    if (d.dossierId) q.set('dossier', d.dossierId);
    return BASE_PREFIX + 'onboarding.html?' + q.toString();
  }

  window.aaBuildTradeDispatchUrl = function (overrideCode, overrideScore) {
    var sess = window.__aaTradeSession;
    var code = overrideCode || sess.shortCode || 'PLM754';
    var score = overrideScore || sess.axiScore || 95;
    var payload = {
      shortCode: code,
      channel: 'webchat',
      domain: 'AgentAngel.io',
      did: '(754) 334-2877',
      persona: TRADE_PERSONA,
      lang: getLang(),
      axiScore: score,
      photosObtained: 2,
      appointmentWindow: (sess.ticket && sess.ticket.preferredWindow) || 'Booked Next Window',
      slots: sess.ticket || {}
    };
    return BASE_PREFIX + 'webchat_dispatch_report.html?code=' + encodeURIComponent(code) + '&data=' + encodeURIComponent(encodeBase64Url(payload)) + '#sms-photo-checklist';
  };

  window.aaOpenTradeDispatchReport = function () {
    window.open(window.aaBuildTradeDispatchUrl(), '_blank', 'noopener');
  };

  function renderTradeSummaryCard(lang, shortCode, axiScore) {
    var es = lang === 'es';
    var code = shortCode || window.__aaTradeSession.shortCode || 'PLM754';
    var score = axiScore || window.__aaTradeSession.axiScore || 95;
    var href = window.aaBuildTradeDispatchUrl(code, score);
    var onboardHref = buildConfirmOnboardingHref();
    return '<div class="aa-trade-summary-card" style="margin-top:9px;padding:10px 12px;background:#091330;border:1.5px solid #6EE7B7;border-radius:10px;font-size:12px;line-height:1.44;">' +
      '<div style="display:flex;justify-content:space-between;align-items:center;gap:6px;margin-bottom:4px;">' +
        '<span style="font-weight:800;color:#6EE7B7;font-size:10.5px;text-transform:uppercase;">' + (es ? 'Ejemplo de resumen de llamada' : 'Example call summary') + '</span>' +
        '<span style="background:#065F46;color:#A7F3D0;padding:1px 7px;border-radius:999px;font-size:10px;font-weight:800;">EXAMPLE</span>' +
      '</div>' +
      '<div style="color:#CBD5E1;font-size:11px;margin-bottom:7px;">' +
        (es
          ? 'Demo &middot; Datos capturados &middot; Foto por SMS opcional (requiere su consentimiento) &middot; No se agendó ninguna cita'
          : 'Demo &middot; Details captured &middot; Photo by SMS optional (needs your consent) &middot; Nothing was booked') +
      '</div>' +
      '<a href="' + href + '" target="_blank" rel="noopener" style="display:block;text-align:center;background:#4F6BD8;color:#F8FAFC;border:1px solid #93ADFF;padding:7px 10px;border-radius:7px;font-weight:800;text-decoration:none;font-size:11.5px;margin-bottom:6px;">' +
        (es ? 'Abrir ejemplo de resumen ↗' : 'Open example call summary ↗') +
      '</a>' +
      '<a href="' + onboardHref + '" style="display:block;text-align:center;background:#10B981;color:#052E16;border:1px solid #6EE7B7;padding:6px 10px;border-radius:7px;font-weight:800;text-decoration:none;font-size:11.5px;">' +
        (es ? 'Iniciar plan Fundador, $99/mes →' : 'Start founding plan, $99/mo →') +
      '</a>' +
    '</div>';
  }

  async function queryBackendTradeChat(text, lang) {
    var payload = JSON.stringify({
      message: text,
      session: SESSION_ID,
      persona: TRADE_PERSONA,
      precallDossier: PRECALL_DOSSIER,
      history: CHAT_HISTORY,
      lang: lang
    });
    if (window.location.protocol !== 'file:') {
      try {
        var r1 = await window.fetch('/api/chat', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: payload });
        if (r1.ok) {
          var j1 = await r1.json();
          if (j1 && typeof j1.response === 'string' && !j1.offlineStaticQaMock) return j1;
        }
      } catch (_) {}
    }
    if (typeof AbortController !== 'undefined' && navigator.onLine !== false && window.location.hostname !== '127.0.0.1') {
      try {
        var ctrl = new AbortController();
        var timer = setTimeout(function () { ctrl.abort(); }, 3200);
        var r2 = await window.fetch(CLOUD_RUN_CHAT_URL, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: payload, signal: ctrl.signal });
        clearTimeout(timer);
        if (r2.ok) {
          var j2 = await r2.json();
          if (j2 && typeof j2.response === 'string') return j2;
        }
      } catch (_) {}
    }
    return null;
  }

  function buildOfflineTradeReply(rawText, lang, extracted) {
    var l = String(rawText || '').toLowerCase();
    var es = lang === 'es';
    if (/\b(summary|summarize|report|diagram|ticket|checklist|resumen|reporte|despacho)\b/i.test(l)) {
      return es
        ? 'Aquí tienes un <strong>ejemplo de resumen de llamada</strong> (solo demostración, no se agendó nada):'
        : 'Here is an <strong>example call summary</strong> (demo only, nothing was booked):';
    }
    if (/team|fleet|trucks|multi.?truck|axirate|equipo|camiones|flota/.test(l)) {
      return es
        ? '<strong>Equipo + AxiRate™ cuesta $449/mes</strong> (añade auditoría de 41 reglas a tus recepcionistas de día). Para flotas de 6+ camiones, solicita una <strong>cotización personalizada</strong> en Team &amp; Call QA.'
        : '<strong>Team + AxiRate™ is $449/mo</strong> (adds 41-rule office CSR call coaching on top of 24/7 Ring-1 dispatch). Shops with 6+ trucks can request a <strong>custom fleet quote</strong>.';
    }
    if (/emergency|leak|shutoff|burst|gas|after.?hours|night|emergencia|fuga|llave/.test(l)) {
      return es
        ? 'Si detecto olor a gas o riesgo inmediato, escalo de inmediato; en fugas de agua contesto en el <strong>Timbre 1</strong>, guío la llave de paso y envío tu resumen.'
        : 'For gas smells or life-safety threats, I escalate immediately per your rules. For water leaks, I answer on <strong>Ring 1</strong>, ask shut-off safety, capture consented photos, and text your Call Summary.';
    }
    if (/photo|sms|tag|serial|heater|part|consent|foto|calentador|placa/.test(l)) {
      return es
        ? 'Solo enviamos SMS cuando el cliente confirma su consentimiento explícito. Recibes foto de la fuga y de la placa del calentador antes de salir.'
        : 'SMS photo links are only sent after recorded caller consent, letting homeowners snap leak valves and water-heater rating plates before you load the truck.';
    }
    if (/price|pricing|cost|trial|founding|99|249|449|guarantee|refund|precio|costo|prueba/.test(l)) {
      return es
        ? '<strong>Precios claros:</strong> <strong>Fundador $99/mes</strong> (incluye CRM y calculadora al iniciar), <strong>Estándar ' + P_STANDARD + '/mes</strong> (Voz 24/7 + Fotos SMS), <strong>Equipo + AxiRate™ $449/mes</strong> y <strong>Flota (cotización)</strong>. Incluye <strong>14 días gratis (sin tarjeta)</strong> y <strong>garantía de reembolso de 30 días</strong>.'
        : '<strong>Transparent Pricing:</strong> <strong>Founding $99/mo</strong> (includes Plumbing CRM &amp; ROI add-ons), <strong>Standard ' + P_STANDARD + '/mo</strong> (24/7 Ring-1 Voice + SMS Photos + Job Brief), <strong>Team + AxiRate™ $449/mo</strong>, and <strong>Multi-Truck Custom Quote</strong>. Backed by a <strong>14-day free trial (no card)</strong> and <strong>30-day money-back guarantee</strong>.';
    }
    if (extracted && extracted.count >= 1) {
      return es
        ? 'Registrado. Mira tu tarjeta de resumen abajo o inicia tu prueba de 14 días:'
        : 'Logged! Open your sample Call Summary below or start your 14-day free trial:';
    }
    return es
      ? 'Pregúntame por el plan <strong>Fundador ($99/mes)</strong>, <strong>Estándar (' + P_STANDARD + '/mes)</strong>, <strong>Equipo + AxiRate™ ($449/mes)</strong>, fotos SMS o llama al <strong>(754) 334-2877</strong>.'
      : 'Ask about <strong>Founding ($99/mo)</strong>, <strong>Standard (' + P_STANDARD + '/mo)</strong>, <strong>Team + AxiRate™ ($449/mo)</strong>, consented SMS photos, or dial <strong>(754) 334-2877</strong>.';
  }

  function getMinSafeTop() {
    var hdr = document.querySelector('header.site-header, header, nav.top-nav');
    var hdrBottom = hdr ? Math.ceil(hdr.getBoundingClientRect().bottom) : 0;
    return Math.max(76, hdrBottom > 0 && hdrBottom < 140 ? hdrBottom + 8 : 76);
  }

  function attachPointerDrag(handleEl, moveTargetEl, onClickTap) {
    if (!handleEl || !moveTargetEl) return;
    var active = false, startX = 0, startY = 0, origLeft = 0, origTop = 0, movedDist = 0;
    function clampPos(nx, ny) {
      var rect = moveTargetEl.getBoundingClientRect();
      var w = rect.width || 54, h = rect.height || 54;
      var minY = getMinSafeTop();
      return {
        x: Math.min(Math.max(8, window.innerWidth - w - 8), Math.max(8, nx)),
        y: Math.min(Math.max(minY, window.innerHeight - h - 8), Math.max(minY, ny))
      };
    }
    function startDrag(cx, cy, targetNode) {
      if (targetNode && targetNode.closest && targetNode.closest('#aa-trade-chat-close, a')) return;
      var rect = moveTargetEl.getBoundingClientRect();
      active = true; movedDist = 0; startX = cx; startY = cy; origLeft = rect.left; origTop = rect.top;
    }
    function moveDrag(cx, cy) {
      if (!active) return;
      var dx = cx - startX, dy = cy - startY;
      movedDist = Math.max(movedDist, Math.hypot(dx, dy));
      if (movedDist < 3) return;
      var c = clampPos(origLeft + dx, origTop + dy);
      moveTargetEl.style.right = 'auto'; moveTargetEl.style.bottom = 'auto';
      moveTargetEl.style.left = Math.round(c.x) + 'px'; moveTargetEl.style.top = Math.round(c.y) + 'px';
    }
    function endDrag() { active = false; }
    handleEl.style.touchAction = 'none';
    handleEl.style.userSelect = 'none';
    handleEl.addEventListener('pointerdown', function (e) { startDrag(e.clientX, e.clientY, e.target); });
    window.addEventListener('pointermove', function (e) { if (active && e.pointerType === 'mouse' && e.buttons === 0) { endDrag(); return; } moveDrag(e.clientX, e.clientY); });
    window.addEventListener('pointerup', endDrag);
    window.addEventListener('pointercancel', endDrag);
    window.addEventListener('blur', endDrag);
    window.addEventListener('resize', function () {
      if (!moveTargetEl.style.top || moveTargetEl.style.top === 'auto') return;
      var curRect = moveTargetEl.getBoundingClientRect();
      var clamped = clampPos(curRect.left, curRect.top);
      moveTargetEl.style.left = Math.round(clamped.x) + 'px';
      moveTargetEl.style.top = Math.round(clamped.y) + 'px';
    });
    if (typeof onClickTap === 'function') {
      handleEl.addEventListener('click', function (e) {
        if (movedDist >= 6) { e.preventDefault(); e.stopPropagation(); movedDist = 0; return; }
        movedDist = 0; onClickTap(e);
      });
    }
  }

  function init() {
    var legacyStub = document.getElementById('angel-chat-widget');
    if (legacyStub && legacyStub.parentNode) legacyStub.parentNode.removeChild(legacyStub);
    if (document.getElementById('aa-chat-widget-wrapper') || !document.body) return;

    var lang = getLang();
    var es = lang === 'es';
    var avatarSrc = BASE_PREFIX + 'assets/brand/BANNER_HEADSET_2C_MIDNIGHT_GLOW.png';

    var wrap = document.createElement('div');
    wrap.id = 'aa-chat-widget-wrapper';
    wrap.style.cssText = 'position:fixed;bottom:14px;right:14px;z-index:999999;font-family:"Public Sans",system-ui,sans-serif;';
    wrap.innerHTML =
      '<div id="aa-trade-chat-box" role="dialog" aria-modal="false" aria-label="AgentAngel Plumbing Chat" style="display:none;position:fixed;bottom:78px;right:14px;width:368px;max-width:calc(100vw - 20px);background:#0F1E4A;color:#F8FAFC;border:2px solid #93ADFF;border-radius:16px;box-shadow:0 22px 52px rgba(7,14,38,0.72);overflow:hidden;z-index:999999;">' +
        '<div id="aa-trade-chat-header" style="background:#091330;padding:10px 14px;display:flex;justify-content:space-between;align-items:center;border-bottom:1px solid rgba(147,173,255,0.3);cursor:move;">' +
          '<div style="display:flex;align-items:center;gap:9px;">' +
            '<img src="' + avatarSrc + '" width="36" height="36" alt="AgentAngel.io 3D Headset" style="width:36px;height:36px;object-fit:contain;background:transparent;border:none;display:block;" />' +
            '<div><div style="font-weight:700;font-size:13.5px;color:#F8FAFC;">AgentAngel.io · Plumbing Desk</div><div style="font-size:10.5px;color:#6EE7B7;font-weight:700;">Ring-1 EN/ES · (754) 334-2877</div></div>' +
          '</div>' +
          '<button type="button" id="aa-trade-chat-close" aria-label="Close Trade Chat" style="background:none;border:none;color:#CBD5E1;font-size:21px;cursor:pointer;padding:2px 6px;">&times;</button>' +
        '</div>' +
        '<div style="background:#131F47;padding:7px 12px;display:flex;gap:6px;align-items:center;justify-content:space-between;border-bottom:1px solid rgba(147,173,255,0.22);">' +
          '<button type="button" id="aa-open-dispatch-summary-btn" onclick="window.aaOpenTradeDispatchReport()" style="flex:1;background:#10B981;color:#052E16;border:1px solid #6EE7B7;border-radius:8px;padding:5px 10px;font-size:11px;font-weight:800;cursor:pointer;">' +
            (es ? 'Ver Ejemplo de Resumen' : 'Sample Call Summary') +
          '</button>' +
          '<a href="tel:+17543342877" style="background:#091330;color:#93ADFF;border:1px solid #4F6BD8;border-radius:8px;padding:5px 9px;font-size:11px;font-weight:700;text-decoration:none;white-space:nowrap;">(754) 334-2877</a>' +
        '</div>' +
        '<div id="aa-trade-chat-msgs" style="padding:12px 14px;max-height:250px;overflow-y:auto;font-size:12.5px;line-height:1.48;display:flex;flex-direction:column;gap:8px;background:#0F1E4A;">' +
          '<div style="background:#162963;border:1px solid #4F6BD8;border-radius:10px;padding:10px 12px;">' +
            (es ? 'Hola — soy <strong>Agent Angel</strong>. Pregúntame sobre Fundador ($99/mes), Estándar (' + P_STANDARD + '/mes), Equipo + AxiRate™ ($449/mes) o fotos SMS con consentimiento.'
                : 'Hi — I am <strong>Agent Angel</strong>. Ask about Founding ($99/mo), Standard (' + P_STANDARD + '/mo), Team + AxiRate™ ($449/mo), or consented SMS photo intake.') +
          '</div>' +
        '</div>' +
        '<div style="padding:7px 12px;display:flex;gap:5px;flex-wrap:wrap;border-top:1px solid rgba(147,173,255,0.2);background:#091330;">' +
          '<button type="button" class="aa-tq" data-q="My name is Carlos Rivera, pipe leak under kitchen sink at 412 Oak Ridge Dr right now" style="background:#162963;color:#DCE4F2;border:1px solid #4F6BD8;border-radius:999px;padding:4px 9px;font-size:11px;font-weight:700;cursor:pointer;">Simulate Call Summary</button>' +
          '<button type="button" class="aa-tq" data-q="What is the pricing for Founding $99, Standard $249, and Team $449?" style="background:#162963;color:#DCE4F2;border:1px solid #4F6BD8;border-radius:999px;padding:4px 9px;font-size:11px;font-weight:700;cursor:pointer;">Pricing ($99/$249/$449)</button>' +
        '</div>' +
        '<form id="aa-trade-chat-form" style="display:flex;border-top:1px solid rgba(147,173,255,0.25);background:#091330;">' +
          '<input id="aa-trade-chat-inp" type="text" placeholder="' + (es ? 'Pregunta sobre precios, SMS o resumen...' : 'Ask about pricing, SMS consent, or demo...') + '" style="flex:1;min-width:0;background:transparent;border:none;color:#F8FAFC;padding:10px 12px;font-size:12.5px;outline:none;" />' +
          '<button type="submit" style="background:#4F6BD8;color:#F8FAFC;border:none;padding:0 15px;font-weight:700;font-size:12px;cursor:pointer;">' + (es ? 'Enviar' : 'Send') + '</button>' +
        '</form>' +
      '</div>' +
      '<button type="button" id="aa-trade-chat-btn" data-floating-chat="true" aria-label="Open AgentAngel Trades Chat (Draggable)" title="Drag or Click to Open AgentAngel Chat" style="width:52px;height:52px;border-radius:50%;background:linear-gradient(135deg,#0F1E4A,#4F6BD8);color:#F8FAFC;border:2px solid #93ADFF;box-shadow:0 10px 26px rgba(9,19,48,0.5);display:flex;align-items:center;justify-content:center;cursor:grab;touch-action:none;">' +
        '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"></path></svg>' +
      '</button>';

    document.body.appendChild(wrap);

    var clampingWrapStyle = false;
    if (typeof MutationObserver !== 'undefined') {
      var wrapStyleGuard = new MutationObserver(function () {
        if (clampingWrapStyle) return;
        var topVal = wrap.style.top;
        if (topVal && topVal !== 'auto') {
          var parsedTop = parseFloat(topVal);
          var minSafe = getMinSafeTop();
          if (!isNaN(parsedTop) && parsedTop < minSafe) {
            clampingWrapStyle = true;
            if (parsedTop <= 20 && wrap.style.transform && wrap.style.transform.indexOf('scale') !== -1) {
              wrap.style.top = 'auto';
              wrap.style.left = 'auto';
              wrap.style.bottom = '14px';
              wrap.style.right = '14px';
              wrap.style.transform = '';
              wrap.style.transformOrigin = '';
            } else {
              wrap.style.top = minSafe + 'px';
            }
            setTimeout(function () { clampingWrapStyle = false; }, 0);
          }
        }
      });
      wrapStyleGuard.observe(wrap, { attributes: true, attributeFilter: ['style'] });
    }

    var box = document.getElementById('aa-trade-chat-box');
    var header = document.getElementById('aa-trade-chat-header');
    var btn = document.getElementById('aa-trade-chat-btn');
    var closeBtn = document.getElementById('aa-trade-chat-close');
    var msgs = document.getElementById('aa-trade-chat-msgs');
    var inp = document.getElementById('aa-trade-chat-inp');

    function toggleBox(forceOpen) {
      var openNow = typeof forceOpen === 'boolean' ? forceOpen : (box.style.display === 'none' || !box.style.display);
      box.style.display = openNow ? 'block' : 'none';
      if (openNow && inp) inp.focus();
    }
    window.aaOpenWebchatModal = function () { toggleBox(true); };
    attachPointerDrag(btn, wrap, function () { toggleBox(); });
    attachPointerDrag(header, box, null);

    if (closeBtn) closeBtn.onclick = function () { toggleBox(false); };
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && box && box.style.display === 'block') toggleBox(false);
    });

    async function sendQ(q) {
      if (!q) return;
      if (box.style.display === 'none' || !box.style.display) toggleBox(true);
      var u = document.createElement('div');
      u.style.cssText = 'align-self:flex-end;background:#4F6BD8;color:#F8FAFC;border-radius:10px;padding:8px 11px;max-width:86%;font-weight:600;';
      u.textContent = q;
      msgs.appendChild(u);
      msgs.scrollTop = msgs.scrollHeight;

      var turnLang = detectTurnLang(q);
      var extracted = extractTradeSlots(q, turnLang);
      var apiRes = await queryBackendTradeChat(q, turnLang);
      CHAT_HISTORY.push({ role: 'user', content: q });

      var replyHtml = '';
      var shortCode = window.__aaTradeSession.shortCode;
      var axiScore = window.__aaTradeSession.axiScore || 95;
      var summaryReady = false;

      if (apiRes && apiRes.response) {
        replyHtml = apiRes.response;
        if (apiRes.shortCode) shortCode = apiRes.shortCode;
        if (apiRes.axiScore) axiScore = apiRes.axiScore;
        summaryReady = Boolean(apiRes.summaryReady);
      } else {
        replyHtml = buildOfflineTradeReply(q, turnLang, extracted);
      }
      CHAT_HISTORY.push({ role: 'assistant', content: replyHtml.replace(/<[^>]+>/g, '') });
      if (summaryReady || /\b(summary|report|diagram|resumen|reporte)\b/i.test(q) || (extracted.keys || []).filter(function (k) { return k === 'callerName' || k === 'callerPhone' || k === 'serviceAddress'; }).length >= 2) {
        replyHtml += renderTradeSummaryCard(turnLang, shortCode, axiScore);
      }
      var b = document.createElement('div');
      b.style.cssText = 'background:#162963;border:1px solid #4F6BD8;border-radius:10px;padding:9px 11px;';
      b.innerHTML = replyHtml;
      msgs.appendChild(b);
      msgs.scrollTop = msgs.scrollHeight;
    }

    wrap.querySelectorAll('.aa-tq').forEach(function (qBtn) {
      qBtn.onclick = function () { sendQ(qBtn.getAttribute('data-q')); };
    });
    document.getElementById('aa-trade-chat-form').onsubmit = function (e) {
      e.preventDefault();
      var v = inp.value.trim();
      if (!v) return;
      inp.value = '';
      sendQ(v);
    };
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
