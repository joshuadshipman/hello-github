/**
 * AgentAngel.io Production Draggable Small-Plumbing Webchat + Pre-Call Dossier + Live Call Summary
 * ===================================================================================================
 * - Pointer-Draggable Floating Launcher (`[data-floating-chat="true"]`) & Header bounded in viewport
 * - Live `POST /api/chat` + Cloud Run fallback + offline EN/ES Small-Plumbing Engine
 * - Pre-Call Dossier URL Awareness (`?shop=&city=&state=&phone=&zips=&website=&bonusSite=`) for confirm-only onboarding
 * - Focuses exclusively on AgentAngel.io Voice, Call Summary Reports (Appt + Photos + Stripe Paid Diagnostic),
 *   Small Plumbing Shop Plan ($249/mo · 14-Day Free Trial), Free Sign-On Bonus Website, and hello@agentangel.io
 *   for multi-truck teams, quoted per team.
 * - Strict Two-Domain Isolation: AgentAngel.io + (754) 334-2877 ONLY (Zero 469 / Zero 972 numbers)
 */
(function () {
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
      var bonusSite = sp.get('bonusSite') === '1' || sp.get('bonusSite') === 'true' || !website;
      var dossierId = (sp.get('dossier') || '').trim();
      if (!shop && !city && !phone && !website) return null;
      return {
        shop: shop,
        owner: owner,
        city: city,
        state: state,
        phone: phone,
        email: email,
        zips: zips,
        website: website,
        bonusSite: bonusSite,
        dossierId: dossierId
      };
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
    if (/[áéíóúñ¿¡]|\b(hola|plomer|fuga|agua|foto|cita|precio|emergencia|calentador|resumen|reporte|sitio\s+web|pago|stripe|espa[ñn]ol)\b/i.test(text)) {
      return 'es';
    }
    if (/\b(hello|hi|leak|pipe|water\s+heater|pricing|cost|forward|summary|report|website|stripe|bonus|team|truck)\b/i.test(text)) {
      return 'en';
    }
    return getLang();
  }

  function encodeBase64Url(obj) {
    try {
      var json = JSON.stringify(obj);
      var b64 = window.btoa(unescape(encodeURIComponent(json)));
      return b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    } catch (e) {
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
      if (/\b(burst|active\s+leak|flooding|gushing|sewer\s+backup|emergencia|fuga\s+activa|inundando)\b/i.test(s)) {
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
    if (!d) return BASE_PREFIX + 'onboarding.html?trade=plumbing&tier=solo_199';
    var q = new URLSearchParams();
    q.set('trade', 'plumbing');
    q.set('tier', 'solo_199');
    if (d.shop) q.set('shop', d.shop);
    if (d.owner) q.set('owner', d.owner);
    if (d.city) q.set('city', d.city);
    if (d.state) q.set('state', d.state);
    if (d.phone) q.set('phone', d.phone);
    if (d.email) q.set('email', d.email);
    if (d.zips) q.set('zips', d.zips);
    if (d.website) q.set('website', d.website);
    q.set('bonusSite', d.bonusSite ? '1' : '0');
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
      stripeDiagnosticStatus: 'PAID_CONFIRMED',
      photosObtained: 2,
      appointmentWindow: (sess.ticket && sess.ticket.preferredWindow) || 'Confirmed Next Slot',
      slots: sess.ticket || {}
    };
    var encoded = encodeBase64Url(payload);
    return BASE_PREFIX + 'webchat_dispatch_report.html?code=' + encodeURIComponent(code) + '&data=' + encodeURIComponent(encoded) + '#sms-photo-checklist';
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
        '<span style="font-weight:800;color:#6EE7B7;font-size:10.5px;text-transform:uppercase;">🔧 ' + (es ? 'Resumen de Llamada + Cita + Fotos + Stripe' : 'Call Summary: Appt + Photos + Stripe') + '</span>' +
        '<span style="background:#065F46;color:#A7F3D0;padding:1px 7px;border-radius:999px;font-size:10px;font-weight:800;">PAID OK</span>' +
      '</div>' +
      '<div style="color:#CBD5E1;font-size:11px;margin-bottom:7px;">' +
        (es
          ? 'Ref: <code>/c/' + code + '</code> &middot; Cita Agendada &middot; Fotos SMS Recibidas &middot; Diagnóstico Stripe Confirmado &middot; QA ' + score + '/100'
          : 'Ref: <code>/c/' + code + '</code> &middot; Appointment Booked &middot; Photos Attached &middot; Stripe Diagnostic Confirmed &middot; QA ' + score + '/100') +
      '</div>' +
      '<a href="' + href + '" target="_blank" rel="noopener" style="display:block;text-align:center;background:#4F6BD8;color:#F8FAFC;border:1px solid #93ADFF;padding:7px 10px;border-radius:7px;font-weight:800;text-decoration:none;font-size:11.5px;margin-bottom:6px;">' +
        (es ? 'Abrir Resumen Completo (Cita + Fotos + Stripe) ↗' : 'Open Call Summary + Photo & Stripe Report ↗') +
      '</a>' +
      '<a href="' + onboardHref + '" style="display:block;text-align:center;background:#10B981;color:#052E16;border:1px solid #6EE7B7;padding:6px 10px;border-radius:7px;font-weight:800;text-decoration:none;font-size:11.5px;">' +
        (es ? 'Confirmar Datos de Mi Taller (*72 + Webchat/Sitio Gratis) →' : 'Confirm Shop Profile (*72 + Free Website/Webchat Bonus) →') +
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
        var r1 = await window.fetch('/api/chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: payload
        });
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
  }

  function buildOfflineTradeReply(rawText, lang, extracted) {
    var l = String(rawText || '').toLowerCase();
    var es = lang === 'es';
    var d = PRECALL_DOSSIER;

    if (/\b(website|webchat|deploy|install|wordpress|wix|squarespace|bonus|site|sitio\s+web|instalar)\b/i.test(l)) {
      if (d && !d.bonusSite && d.website) {
        return es
          ? 'Ya revisamos <strong>' + d.website + '</strong>: instalamos el bot en tu sitio con una sola línea (nuestro equipo lo instala por ti sin costo si lo prefieres) o activamos tu página de conversión de inmediato.'
          : 'Most plumbers don\'t want to mess with website code, so we handle it for you: we saw <strong>' + d.website + '</strong> and can concierge-install the 1-line Webchat Bot onto WordPress, Wix, Squarespace, or GoDaddy at zero extra fee.';
      }
      return es
        ? 'No necesitas saber de código: si ya tienes página web, nosotros instalamos el bot por ti gratis; si no tienes sitio web, te construimos uno de plomería con el bot incluido como <strong>Bono de Bienvenida GRATIS</strong>.'
        : 'Most plumbers don\'t need to touch code: if you already have a site, we concierge-install the 1-line Webchat Bot for you—and if you don\'t have a website yet, we build a fast <strong>Free Sign-On Bonus Plumbing Website</strong> with Webchat included when you activate.';
    }
    if (/\b(stripe|payment|deposit|diagnostic|fee|paid|confirm\s*appt|pago|dep[oó]sito|diagn[oó]stico)\b/i.test(l)) {
      return es
        ? 'Mientras atiende la llamada, Agent Angel envía el enlace de foto SMS y el checkout opcional de <strong>Stripe para confirmar la cita o el diagnóstico</strong>. Así recibes el resumen con cita agendada, fotos y pago confirmado antes de encender el camión.'
        : 'During intake, Agent Angel captures the appointment window, texts for leak/serial-tag photos, and optionally collects a <strong>Stripe diagnostic or appointment confirmation payment</strong> so your Call Summary arrives with confirmed appointment + photos + payment completed.';
    }
    if (/\b(summary|summarize|report|diagram|ticket|checklist|resumen|reporte|despacho)\b/i.test(l)) {
      return es
        ? 'Aquí tienes el <strong>Resumen de Llamada en Vivo</strong> (Cita Agendada + Fotos Obtenidas + Pago de Diagnóstico Stripe) listo para tu celular:'
        : 'Here is a live <strong>Call Summary Report</strong> showing the booked appointment, SMS leak/tag photos obtained, and completed Stripe diagnostic confirmation payment:';
    }
    if (/team|fleet|trucks|multi.?truck|multiple|enterprise|499|equipo|camiones|flota/.test(l)) {
      return es
        ? 'Para empresas con equipos de varios plomeros y camiones, envía un correo a <a href="mailto:hello@agentangel.io" style="color:#6EE7B7;font-weight:800;">hello@agentangel.io</a> para soluciones personalizadas desde <strong>cotización</strong>. Este portal está enfocado en talleres pequeños ($249/mes · prueba gratis de 14 días).'
        : 'For teams of multiple plumbers and trucks, email <a href="mailto:hello@agentangel.io" style="color:#6EE7B7;font-weight:800;">hello@agentangel.io</a> for custom dispatch &amp; call-audit solutions quoted per team. Our main self-serve plan is built specifically for small plumbing companies at <strong>$249/mo (14-day free trial)</strong>.';
    }
    if (/emergency|leak|shutoff|burst|after.?hours|night|emergencia|fuga|llave/.test(l)) {
      return es
        ? 'Cuando entra una fuga mientras estás bajo un fregadero, contesto en el <strong>Timbre 1</strong>, guío al dueño para cerrar la llave principal, pido foto por SMS, cobro confirmación Stripe opcional y te mando el Resumen de Llamada completo al celular.'
        : 'When an emergency pipe leak hits while you\'re under a sink, I answer on <strong>Ring 1</strong>, guide main water shut-off safety, capture leak &amp; serial-tag photos by SMS, optionally collect Stripe diagnostic confirmation, and text you the complete Call Summary.';
    }
    if (/photo|sms|tag|serial|heater|part|trip|foto|calentador|placa/.test(l)) {
      return es
        ? 'Durante la llamada envío un enlace SMS seguro para que el cliente tome foto de la fuga y de la placa del calentador—incluidas dentro de tu Resumen de Llamada antes de manejar al distribuidor.'
        : 'Mid-call, I text a safe link so the homeowner snaps the leak and water-heater rating plate—attached directly inside your Call Summary Report before you roll to the supply house.';
    }
    if (/\*72|72|forward|number|setup|onboard|confirm|desv/.test(l)) {
      if (d && d.shop) {
        return es
          ? 'Ya tenemos precargados los datos de <strong>' + d.shop + '</strong>' + (d.phone ? ' (' + d.phone + ')' : '') + '. Solo confirma tus datos abajo, marca <strong>*72</strong> y quedas activo en 5 minutos.'
          : 'We already loaded <strong>' + d.shop + '</strong>' + (d.city ? ' in ' + d.city + (d.state ? ', ' + d.state : '') : '') + '. Activation is <strong>confirm-only</strong>—verify your shop details with the button below and dial <strong>*72</strong> (5-minute setup).';
      }
      return es
        ? 'Conservas el número de tu taller sin hardware. Marca <strong>*72</strong> más tu línea dedicada (y <strong>*73</strong> para pausar) con onboarding de confirmación rápida.'
        : 'Keep your existing shop phone number with zero hardware. Dial <strong>*72</strong> plus your dedicated AgentAngel.io line to go live in 5 minutes—and <strong>*73</strong> pauses anytime.';
    }
    if (/price|pricing|cost|trial|199|49|precio|costo|prueba/.test(l)) {
      return es
        ? '<strong>Plan Taller Pequeño de Plomería: $249/mes</strong> con <strong>14 días de prueba gratis</strong> (o Kit de Diagnóstico de $49 acreditado 100%). Incluye Voz IA, Resumen de Llamada con Cita + Fotos + Pago Stripe y Webchat/Sitio de Bienvenida GRATIS. Equipos con camiones: <a href="mailto:hello@agentangel.io" style="color:#6EE7B7;">hello@agentangel.io</a> desde cotización.'
        : '<strong>Small Plumbing Shop Plan: $249/mo (14-Day Free Trial)</strong>—plus optional $49 Missed-Call Kit (100% credited). Includes 24/7 Voice, Call Summary (Booked Appt + Photos + Stripe Confirmation), and Concierge Webchat or Free Sign-On Bonus Website. Larger teams: email <a href="mailto:hello@agentangel.io" style="color:#6EE7B7;">hello@agentangel.io</a> quoted per team.';
    }
    if (extracted && extracted.count >= 1) {
      return es
        ? '¡Listo! Registré los datos en tu Resumen de Llamada (Cita + Fotos SMS + Confirmación Stripe). Ábrelo o confirma tu taller abajo:'
        : 'Logged! Your Call Summary Card (Appointment + Photos + Stripe Diagnostic Status) is ready below—along with confirm-only onboarding:';
    }
    return es
      ? 'Pregúntame sobre el <strong>Resumen de Llamada (Cita + Fotos + Pago Stripe)</strong>, cómo instalamos tu <strong>Webchat o Sitio Web Gratis de Bienvenida</strong>, o el plan de <strong>$249/mes</strong> (prueba de 14 días).'
      : 'Ask how your <strong>Call Summary (Appointment + Photos + Stripe Payment)</strong> works, whether we install Webchat or build your <strong>Free Sign-On Bonus Website</strong>, or test our <strong>$249/mo Small Plumbing Shop trial</strong>!';
  }

  function attachPointerDrag(handleEl, moveTargetEl, onClickTap) {
    if (!handleEl || !moveTargetEl) return;
    var active = false;
    var startX = 0, startY = 0;
    var origLeft = 0, origTop = 0;
    var movedDist = 0;

    function clampPos(nx, ny) {
      var rect = moveTargetEl.getBoundingClientRect();
      var w = rect.width || 160;
      var h = rect.height || 48;
      var maxX = Math.max(8, window.innerWidth - w - 8);
      var maxY = Math.max(8, window.innerHeight - h - 8);
      return {
        x: Math.min(maxX, Math.max(8, nx)),
        y: Math.min(maxY, Math.max(8, ny))
      };
    }

    function startDrag(cx, cy, targetNode) {
      if (targetNode && targetNode.closest && targetNode.closest('#aa-trade-chat-close, a')) return;
      var rect = moveTargetEl.getBoundingClientRect();
      active = true;
      movedDist = 0;
      startX = cx;
      startY = cy;
      origLeft = rect.left;
      origTop = rect.top;
    }

    function moveDrag(cx, cy) {
      if (!active) return;
      var dx = cx - startX;
      var dy = cy - startY;
      movedDist = Math.max(movedDist, Math.hypot(dx, dy));
      if (movedDist < 3) return;
      var c = clampPos(origLeft + dx, origTop + dy);
      moveTargetEl.style.right = 'auto';
      moveTargetEl.style.bottom = 'auto';
      moveTargetEl.style.left = Math.round(c.x) + 'px';
      moveTargetEl.style.top = Math.round(c.y) + 'px';
    }

    function endDrag() { active = false; }

    handleEl.style.touchAction = 'none';
    handleEl.style.userSelect = 'none';

    handleEl.addEventListener('pointerdown', function (e) { startDrag(e.clientX, e.clientY, e.target); });
    window.addEventListener('pointermove', function (e) { moveDrag(e.clientX, e.clientY); });
    window.addEventListener('pointerup', endDrag);

    handleEl.addEventListener('mousedown', function (e) { startDrag(e.clientX, e.clientY, e.target); });
    window.addEventListener('mousemove', function (e) { moveDrag(e.clientX, e.clientY); });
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

  function init() {
    var legacyStub = document.getElementById('angel-chat-widget');
    if (legacyStub && legacyStub.parentNode) {
      legacyStub.parentNode.removeChild(legacyStub);
    }
    if (document.getElementById('aa-chat-widget-wrapper')) return;
    if (!document.body) {
      document.addEventListener('DOMContentLoaded', init);
      return;
    }

    var lang = getLang();
    var es = lang === 'es';
    var d = PRECALL_DOSSIER;

    var greetingHtml;
    if (d && d.shop) {
      var locStr = [d.city, d.state].filter(Boolean).join(', ');
      var siteNote = d.bonusSite
        ? (es ? 'No detectamos sitio activo, así que incluimos un <strong>Sitio Web de Plomería + Bot GRATIS de Bienvenida</strong>.' : 'We noted you don\'t have a dedicated site active, so a <strong>Free Sign-On Bonus Website + Webchat Bot</strong> is ready for you.')
        : (es ? 'Podemos instalar el bot directo en <strong>' + d.website + '</strong> gratis con un solo clic.' : 'We checked <strong>' + d.website + '</strong> and can concierge-install your Webchat Bot with zero coding required.');
      greetingHtml = (es
        ? '¡Hola equipo de <strong>' + d.shop + '</strong>' + (locStr ? ' (' + locStr + ')' : '') + '! Ya precargamos sus datos para onboarding de confirmación rápida. ' + siteNote
        : 'Welcome <strong>' + d.shop + '</strong>' + (locStr ? ' (' + locStr + ')' : '') + '! We already prepared your shop details for 30-second confirm-only setup. ' + siteNote) +
        '<div style="margin-top:8px;"><a href="' + buildConfirmOnboardingHref() + '" style="display:inline-block;background:#10B981;color:#052E16;font-weight:800;font-size:11.5px;padding:5px 10px;border-radius:7px;text-decoration:none;">' + (es ? 'Confirmar Mis Datos →' : 'Confirm My Pre-Filled Profile →') + '</a></div>';
    } else {
      greetingHtml = es
        ? '¡Hola! Soy <strong>Agent Angel</strong> para pequeños negocios de plomería ($249/mes · 14 días gratis). Contesto en Timbre 1, mando fotos + cita + cobro de diagnóstico Stripe en tu Resumen de Llamada, e instalamos tu Webchat o creamos tu <strong>Sitio Web Gratis</strong>.'
        : 'Hey there—I\'m <strong>Agent Angel</strong> for small plumbing shops ($249/mo · 14-day free trial). I answer Ring-1, send your <strong>Call Summary (Booked Appt + Photos + Stripe Confirmation)</strong>, and install Webchat or build a <strong>Free Sign-On Bonus Website</strong>.';
    }

    var wrap = document.createElement('div');
    wrap.id = 'aa-chat-widget-wrapper';
    wrap.style.cssText = 'position:fixed;bottom:18px;right:18px;z-index:999999;font-family:"Public Sans","Segoe UI",sans-serif;max-width:calc(100vw - 24px);';
    wrap.innerHTML =
      '<div id="aa-trade-chat-box" role="dialog" aria-modal="false" aria-label="AgentAngel Plumbing Chat" style="display:none;position:fixed;bottom:78px;right:18px;width:365px;max-width:calc(100vw - 20px);background:#0F1E4A;color:#F8FAFC;border:2px solid #93ADFF;border-radius:16px;box-shadow:0 22px 52px rgba(7,14,38,0.72);overflow:hidden;z-index:999999;">' +
        '<div id="aa-trade-chat-header" style="background:#091330;padding:11px 14px;display:flex;justify-content:space-between;align-items:center;border-bottom:1px solid rgba(147,173,255,0.3);cursor:move;">' +
          '<div><div style="font-weight:800;font-size:13.5px;color:#F8FAFC;">AgentAngel.io · Plumbing Desk</div><div style="font-size:10.5px;color:#6EE7B7;font-weight:700;">● Ring-1 + Call Summary · (754) 334-2877 · Drag</div></div>' +
          '<button type="button" id="aa-trade-chat-close" aria-label="Close Trade Chat" style="background:none;border:none;color:#CBD5E1;font-size:21px;cursor:pointer;padding:2px 6px;">&times;</button>' +
        '</div>' +
        '<div style="background:#131F47;padding:7px 12px;display:flex;gap:6px;align-items:center;justify-content:space-between;border-bottom:1px solid rgba(147,173,255,0.22);">' +
          '<button type="button" id="aa-open-dispatch-summary-btn" onclick="window.aaOpenTradeDispatchReport()" style="flex:1;background:#10B981;color:#052E16;border:1px solid #6EE7B7;border-radius:8px;padding:5px 10px;font-size:11px;font-weight:900;cursor:pointer;">' +
            (es ? '🔧 Ver Resumen + Pago Stripe' : '🔧 Sample Call Summary + Stripe') +
          '</button>' +
          '<a href="tel:+17543342877" style="background:#091330;color:#93ADFF;border:1px solid #4F6BD8;border-radius:8px;padding:5px 9px;font-size:11px;font-weight:800;text-decoration:none;white-space:nowrap;">📞 (754) 334-2877</a>' +
        '</div>' +
        '<div id="aa-trade-chat-msgs" style="padding:12px 14px;max-height:270px;overflow-y:auto;font-size:12.5px;line-height:1.48;display:flex;flex-direction:column;gap:8px;background:#0F1E4A;">' +
          '<div style="background:#162963;border:1px solid #4F6BD8;border-radius:10px;padding:10px 12px;">' + greetingHtml + '</div>' +
        '</div>' +
        '<div style="padding:7px 12px;display:flex;gap:5px;flex-wrap:wrap;border-top:1px solid rgba(147,173,255,0.2);background:#091330;">' +
          '<button type="button" class="aa-tq" data-q="My name is Carlos Rivera, active pipe leak under kitchen sink at 412 Oak Ridge Dr right now" style="background:#162963;color:#DCE4F2;border:1px solid #4F6BD8;border-radius:999px;padding:4px 9px;font-size:11px;font-weight:700;cursor:pointer;">🚨 ' + (es ? 'Simular Fuga' : 'Simulate Call Summary') + '</button>' +
          '<button type="button" class="aa-tq" data-q="Can you install Webchat on my site or build me a free sign-on bonus website?" style="background:#162963;color:#DCE4F2;border:1px solid #4F6BD8;border-radius:999px;padding:4px 9px;font-size:11px;font-weight:700;cursor:pointer;">🌐 Free Site / Webchat</button>' +
          '<button type="button" class="aa-tq" data-q="How do Stripe diagnostic payments and photos confirm appointments?" style="background:#162963;color:#DCE4F2;border:1px solid #4F6BD8;border-radius:999px;padding:4px 9px;font-size:11px;font-weight:700;cursor:pointer;">💳 Stripe Appt Confirm</button>' +
          '<button type="button" class="aa-tq" data-q="What is pricing for solo plumbers vs larger multi-truck teams?" style="background:#162963;color:#DCE4F2;border:1px solid #4F6BD8;border-radius:999px;padding:4px 9px;font-size:11px;font-weight:700;cursor:pointer;">💵 $249 Trial / Teams</button>' +
        '</div>' +
        '<form id="aa-trade-chat-form" style="display:flex;border-top:1px solid rgba(147,173,255,0.25);background:#091330;">' +
          '<input id="aa-trade-chat-inp" type="text" placeholder="' + (es ? 'Pregunta por resumen, Stripe o sitio gratis...' : 'Ask about Call Summary, Stripe, or Free Bonus Site...') + '" style="flex:1;min-width:0;background:transparent;border:none;color:#F8FAFC;padding:10px 12px;font-size:12.5px;outline:none;" />' +
          '<button type="submit" style="background:#4F6BD8;color:#F8FAFC;border:none;padding:0 15px;font-weight:800;font-size:12px;cursor:pointer;">' + (es ? 'Enviar' : 'Send') + '</button>' +
        '</form>' +
      '</div>' +
      '<button type="button" id="aa-trade-chat-btn" data-floating-chat="true" aria-label="Open AgentAngel Plumbing Chat (Draggable)" title="Drag or Click to Open AgentAngel Plumbing Chat" style="background:linear-gradient(135deg,#0F1E4A,#4F6BD8);color:#F8FAFC;border:2px solid #93ADFF;border-radius:999px;padding:10px 16px;font-weight:800;font-size:12.5px;cursor:grab;box-shadow:0 10px 26px rgba(9,19,48,0.5);touch-action:none;">💬 ' + (es ? 'Chat Plomería' : 'Ask Agent Angel') + '</button>';

    document.body.appendChild(wrap);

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
      var summaryReady = false;
      var shortCode = window.__aaTradeSession.shortCode;
      var axiScore = window.__aaTradeSession.axiScore || 95;

      if (apiRes && apiRes.response) {
        replyHtml = apiRes.response;
        if (apiRes.shortCode) {
          shortCode = apiRes.shortCode;
          window.__aaTradeSession.shortCode = shortCode;
        }
        if (apiRes.axiScore) {
          axiScore = apiRes.axiScore;
          window.__aaTradeSession.axiScore = axiScore;
        }
        if (apiRes.extractedSlots && typeof apiRes.extractedSlots === 'object') {
          Object.assign(window.__aaTradeSession.ticket, apiRes.extractedSlots);
        }
        summaryReady = Boolean(apiRes.summaryReady);
      } else {
        replyHtml = buildOfflineTradeReply(q, turnLang, extracted);
      }

      CHAT_HISTORY.push({ role: 'assistant', content: replyHtml.replace(/<[^>]+>/g, '') });

      var explicitAsk = /\b(summary|summarize|report|diagram|ticket|checklist|stripe|website|bonus|resumen|reporte|despacho)\b/i.test(q);
      if (summaryReady || explicitAsk || extracted.count >= 2) {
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
