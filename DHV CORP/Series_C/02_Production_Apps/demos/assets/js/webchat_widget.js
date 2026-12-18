/**
 * AgentAngel.io Floating Webchat Widget
 * Claims Demo & Sales Agent / Human Specialist Interface
 * Hardened against UI flicker, missing avatars, DOM collisions, and infinite error loops.
 */
(function() {
  // Prevent double initialization
  if (window.__AgentAngelWebchatLoaded || document.getElementById('aa-chat-widget-wrapper')) return;
  window.__AgentAngelWebchatLoaded = true;

  function getPageLanguage() {
  window.aaDetectLang = function(text) {
    if (!text || typeof text !== "string") return getPageLanguage();
    if (/[áéíóúñ¿¡]|(hola|reclamo|póliza|daño|siniestro|ayer|heridos|choque|granizo|camioneta|pelo|cuánto)/i.test(text)) return "es";
    return getPageLanguage();
  };

  window.aaEvaluateOpenEndedTurn = async function(text, session, persona) {
    try {
      const resp = await window.fetch('/api/chat', {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: text, session: session || "webchat-session", persona: persona || "claims" })
      });
      return await resp.json();
    } catch (e) {
      return null;
    }
  };
    // Detect language from document.documentElement.lang or window.aa_lang
    const docLang = document.documentElement.lang || '';
    const windowLang = window.aa_lang || '';
    const lang = (docLang || windowLang).toLowerCase().split('-')[0];
    return lang === 'es' ? 'es' : 'en';
  }

  function getSpanishStrings() {
    // Spanish translations for all user-facing strings
    return {
      greeting_human: "Hola, soy JD. ¿Cómo puedo ayudarte con tu ingesta de reclamos o auditoría?",
      greeting_ai: "¡Bienvenido! ¿Te gustaría una demostración de FNOL, Auditorías de AxiRate™, o Módulos Adicionales?",
      welcome_human: "<strong>JD (AgentAngel.io):</strong> ¡Bienvenido! Estoy en línea y disponible. Pregúntame sobre automatización de FNOL, auditorías AxiRate™, o flujos de trabajo personalizados.",
      welcome_ai: "<strong>Agente IA de AgentAngel:</strong> ¡Bienvenido! Soy el Agente IA de AgentAngel. Explora nuestro motor de ingesta FNOL en vivo, copiloto de auditoría AxiRate™, o módulos especializados adicionales.",
      input_placeholder: "Pregunta sobre FNOL, AxiRate, módulos adicionales, o ROI...",
      reply_dropped_call: "<strong>Protocolo de Llamada Desconectada y Permiso de Devolución de Llamada:</strong><br>Si una llamada se desconecta sin permiso de devolución de llamada, AgentAngel guarda la transcripción parcial y campos como una tarjeta <strong>PARTIAL_INCOMPLETE</strong>, la marca con una insignia ⚠️, y envía por texto o correo un enlace para completar sin dialing no autorizado.",
      reply_escalation: "<strong>Fallas Críticas y Escalada a Supervisor:</strong><br>Cuando se detectan lesiones graves, fuego/hazmat activos, o angustia del asegurado, el bot ejecuta una <strong>Transferencia Cálida SIP en Vivo</strong> inmediata a la cola de supervisor vía Avaya/Genesys/Twilio CTI mientras muestra una alerta <strong>🚨 ESCALADA CRÍTICA</strong> en el dashboard del Team Lead con audio en vivo.",
      reply_integration: "<strong>Integración Guidewire y Sistemas Centrales:</strong><br>AgentAngel formatea campos FNOL capturados en un <strong>payload JSON ACORD 901</strong> estandarizado y envía directamente a Guidewire ClaimCenter (<code>POST /rest/claim/v1/claims</code>) o Duck Creek, devolviendo el Número de Reclamo oficial del asegurador en menos de 1.2 segundos.",
      reply_repeat: "<strong>Manejo de Llamadas Repetidas y Reportes Parciales:</strong><br>• <em>Si el Número de Reclamo Ya Fue Creado</em>: ANI (ID de Llamante) coincide con reclamo activo; bot saluda por nombre y omite campos completados para recopilar elementos faltantes.<br>• <em>Si Aún No Se Creó Número de Reclamo</em>: Bot coincide con caché <code>PARTIAL_INCOMPLETE</code> y pregunta: <em>'Encontré tu reporte de hace 20 minutos. ¿Reanudar desde donde nos desconectamos?'</em>",
      reply_fnol: "<strong>Demo de Ingesta FNOL:</strong><br>Nuestro Agente FNOL Automatizado realiza triage de choque de una sola llamada, captura punto de impacto, despliegue de airbag, lesiones y detalles de testigos, rellenando automáticamente formularios ACORD 901 sin solicitudes de recuerdo.<br><br>👉 <a href='claims_demo.html' style='color:#3b82f6;text-decoration:underline;font-weight:700;'>Lanzar Demo FNOL Interactiva</a>",
      reply_axirate: "<strong>Demo de Auditoría AxiRate™:</strong><br>AxiRate™ audita el 100% de llamadas de reclamos en vivo contra 40+ reglas objetivas de cumplimiento, identifica recuperación de subrogación perdida, y envía tarjetas de microentrenamiento dirigidas a ajustadores en menos de 1.4 segundos post-llamada.<br><br>👉 <a href='claims_auditor_ai.html' style='color:#3b82f6;text-decoration:underline;font-weight:700;'>Ver Dashboard de Telemetría AxiRate™</a>",
      reply_addons: "<strong>Módulos Especializados Adicionales:</strong><br>1. 📸 <strong>IA Visual Foto-a-Declaración</strong>: Compara fotos de daño contra declaraciones de llamante.<br>2. 🏥 <strong>Triage Médico y de Lesiones</strong>: Extrae notas de ER y clasifica severidad de lesiones.<br>3. 📞 <strong>Campañas de Llamadas Recordatorias Automatizadas</strong>: Realiza seguimiento proactivo con asegurados para elementos faltantes.<br>4. 🌐 <strong>Motor de Voz Multilingüe</strong>: Traducción de voz en tiempo real en 12 idiomas.<br>5. 🎙️ <strong>Copiloto Vivo en Llamada</strong>: Ventanas emergentes en tiempo real y orientación de lista de verificación durante llamadas activas.",
      reply_roi: "<strong>ROI para Aseguradoras y Eficiencia Operativa:</strong><br>• Reducción del 70% en costo de ingesta FNOL.<br>• Transcripción de llamadas ilimitada $0 incluida.<br>• Auditoría de cumplimiento de llamadas en vivo 100% evitando multas regulatorias.<br>• Activación llave en mano en 3 días sin disrupciones de flujo de trabajo.",
      reply_security: "<strong>Integración Seguridad Empresarial y CTI:</strong><br>Integración directa SIP/Webhook con pilas CTI Avaya, Genesys, Cisco y Twilio. Todos los datos de llamadas se procesan dentro de tu VPC privado o motor LLM local en las instalaciones para cumplimiento SOC2/HIPAA total.",
      reply_transcription: "¡Incluimos <strong>Transcripción de Llamadas Ilimitada $0</strong>! El 100% de las llamadas se transcriben, resumen y auditan en busca de banderas rojas sin cargo adicional por minuto.",
      reply_photo: "Nuestro <strong>Módulo Adicional IA Visual Foto-a-Declaración</strong> compara fotos de daño cargadas contra declaraciones de llamante para validar severidad de choque y puntos de impacto.",
      reply_default_human: "Como tu Especialista en Reclamos, puedo ayudarte con nuestro <strong>Motor de Voz FNOL</strong>, <strong>Auditorías AxiRate™ en Vivo</strong>, <strong>Integración Guidewire</strong>, <strong>Protocolos de Llamadas Desconectadas</strong>, o <strong>ROI para Aseguradoras</strong>. ¿Qué te gustaría explorar?",
      reply_default_ai: "Como tu Agente de Ventas y Demo IA de AgentAngel, puedo ayudarte con nuestro <strong>Motor de Voz FNOL</strong>, <strong>Auditorías AxiRate™ en Vivo</strong>, <strong>Integración Guidewire</strong>, <strong>Protocolos de Llamadas Desconectadas</strong>, o <strong>ROI para Aseguradoras</strong>. ¿Qué te gustaría explorar?"
    };
  }

  function getQuickButtonsHTML(lang) {
    if (lang === 'es') {
      return `
        <button class="aa-quick-btn" onclick="window.aaSendQuick('Demo FNOL Intake')">⚡ Demo FNOL</button>
        <button class="aa-quick-btn" onclick="window.aaSendQuick('Demo AxiRate Audit')">📈 Demo AxiRate</button>
        <button class="aa-quick-btn" onclick="window.aaSendQuick('Demo Add-on Items')">📦 Módulos Adicionales</button>
        <button class="aa-quick-btn" onclick="window.aaSendQuick('Carrier ROI & Pricing')">💰 ROI para Aseguradoras</button>
        <button class="aa-quick-btn" onclick="window.aaSendQuick('Security & CTI Integration')">🔒 Seguridad e Integración CTI</button>
      `;
    }
    return `
      <button class="aa-quick-btn" onclick="window.aaSendQuick('Demo FNOL Intake')">⚡ Demo FNOL</button>
      <button class="aa-quick-btn" onclick="window.aaSendQuick('Demo AxiRate Audit')">📈 Demo AxiRate</button>
      <button class="aa-quick-btn" onclick="window.aaSendQuick('Demo Add-on Items')">📦 Add-on Items</button>
      <button class="aa-quick-btn" onclick="window.aaSendQuick('Carrier ROI & Pricing')">💰 Carrier ROI</button>
      <button class="aa-quick-btn" onclick="window.aaSendQuick('Security & CTI Integration')">🔒 Security & CTI</button>
    `;
  }

  function initWebchat() {
    if (document.getElementById('aa-chat-widget-wrapper')) return;
    if (!document.body) {
      document.addEventListener('DOMContentLoaded', initWebchat);
      return;
    }

    // Determine human vs AI agent state and page language
    const isHumanOnline = window.AGENTANGEL_IS_HUMAN_ONLINE === true;
    const pageLanguage = getPageLanguage();
    const translations = pageLanguage === 'es' ? getSpanishStrings() : null;

    // Bulletproof SVG Data URI Fallback Avatar (guaranteed 0% HTTP 404 failure)
    const svgFallbackAvatar = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='44' height='44' viewBox='0 0 44 44'%3E%3Crect width='44' height='44' rx='22' fill='%23172554'/%3E%3Ccircle cx='22' cy='16' r='7' fill='%233b82f6'/%3E%3Cpath d='M10 36c0-6.6 5.4-12 12-12s12 5.4 12 12' fill='none' stroke='%233b82f6' stroke-width='3'/%3E%3C/svg%3E";

    const avatarPath = isHumanOnline 
      ? (window.AGENTANGEL_HUMAN_AVATAR || '/assets/brand/logo_icon_512.png')
      : (window.AGENTANGEL_AI_AVATAR || '/assets/brand/logo_icon_512.png');

    const repName = isHumanOnline 
      ? (window.AGENTANGEL_REP_NAME || 'JD — Founder & Claims Specialist')
      : 'AgentAngel AI Agent';

    const repTitle = isHumanOnline 
      ? 'Claims Operations Specialist'
      : 'Claims AI Demo & Sales Agent';

    const statusText = isHumanOnline 
      ? '● Live Online & Working'
      : '● Live AI Agent Ready';

    const initialGreeting = translations
      ? (isHumanOnline ? translations.greeting_human : translations.greeting_ai)
      : (isHumanOnline
        ? "Hi, I'm JD. How can I help with your claims intake or auditing?"
        : "Welcome! Would you like a demo of FNOL, AxiRate™ Audits, or Add-on Modules?");

    const welcomeMsg = translations
      ? (isHumanOnline ? translations.welcome_human : translations.welcome_ai)
      : (isHumanOnline
        ? "<strong>JD (AgentAngel.io):</strong> Welcome! I am live online and working. Ask me anything about FNOL automation, AxiRate™ audits, or custom carrier workflows."
        : "<strong>AgentAngel AI Agent:</strong> Welcome! I am the AgentAngel AI Agent. Explore our live FNOL intake engine, AxiRate™ audit co-pilot, or specialized add-on modules below.");

    // Inject Styles (Prevent re-animating keyframes on style updates & resolve position collisions)
    if (!document.getElementById('aa-webchat-styles')) {
      const style = document.createElement('style');
      style.id = 'aa-webchat-styles';
      style.textContent = `
        .aa-chat-widget-wrapper {
          position: fixed;
          bottom: 24px;
          right: 24px;
          z-index: 999999;
          font-family: var(--font-body, var(--sans, 'Public Sans')), sans-serif;
          will-change: transform;
        }

        /* Detect presence of demo_widget.js launcher and offset position */
        body.has-demo-widget .aa-chat-widget-wrapper {
          bottom: 90px;
        }

        .aa-chat-bubble-popover {
          background: #FFFFFF;
          color: #111827;
          border-radius: 30px;
          padding: 10px 18px 10px 10px;
          box-shadow: 0 14px 35px rgba(0, 0, 0, 0.4);
          display: flex;
          align-items: center;
          gap: 12px;
          margin-bottom: 14px;
          cursor: pointer;
          border: 1px solid rgba(59, 130, 246, 0.2);
          transition: transform 0.2s ease, box-shadow 0.2s ease;
          max-width: 420px;
          animation: aa-popover-slide-in 0.3s cubic-bezier(0.16, 1, 0.3, 1) forwards;
        }

        .aa-chat-bubble-popover:hover {
          transform: translateY(-3px);
          box-shadow: 0 18px 40px rgba(0, 0, 0, 0.5);
        }

        .aa-avatar-container {
          position: relative;
          width: 44px;
          height: 44px;
          flex-shrink: 0;
        }

        .aa-avatar-img {
          width: 44px;
          height: 44px;
          border-radius: 50%;
          object-fit: cover;
          background: #0f172a;
          border: 2px solid #3b82f6;
          box-shadow: 0 2px 8px rgba(0,0,0,0.2);
        }

        .aa-avatar-online-dot {
          position: absolute;
          bottom: 0;
          right: 0;
          width: 12px;
          height: 12px;
          border-radius: 50%;
          background: #10B981;
          border: 2px solid #FFF;
        }

        .aa-bubble-content {
          display: flex;
          flex-direction: column;
          justify-content: center;
        }

        .aa-bubble-headline {
          font-weight: 700;
          font-size: 14px;
          color: #111827;
          line-height: 1.25;
          white-space: normal;
          word-wrap: break-word;
        }

        .aa-bubble-subline {
          font-size: 12px;
          color: #6B7280;
          font-weight: 500;
          margin-top: 3px;
        }

        .aa-bubble-close-btn {
          background: transparent;
          border: none;
          color: #9CA3AF;
          font-size: 16px;
          line-height: 1;
          padding: 4px;
          margin-left: 4px;
          cursor: pointer;
          border-radius: 50%;
          transition: color 0.15s ease;
        }

        .aa-bubble-close-btn:hover {
          color: #111827;
        }

        .aa-chat-trigger-btn {
          width: 58px;
          height: 58px;
          border-radius: 50%;
          background: #3b82f6;
          color: #FFFFFF;
          border: 2px solid #1d4ed8;
          box-shadow: 0 8px 24px rgba(59, 130, 246, 0.4);
          display: flex;
          align-items: center;
          justify-content: center;
          cursor: pointer;
          margin-left: auto;
          position: relative;
          transition: transform 0.2s cubic-bezier(0.16, 1, 0.3, 1), box-shadow 0.2s ease;
        }

        .aa-chat-trigger-btn:hover {
          transform: scale(1.06);
          box-shadow: 0 12px 30px rgba(59, 130, 246, 0.6);
          background: #2563eb;
        }

        .aa-trigger-badge {
          position: absolute;
          top: -2px;
          right: -2px;
          background: #172554;
          color: #FFFFFF;
          width: 22px;
          height: 22px;
          border-radius: 50%;
          font-size: 11px;
          font-weight: 800;
          display: flex;
          align-items: center;
          justify-content: center;
          border: 2px solid #3b82f6;
          box-shadow: 0 2px 6px rgba(0,0,0,0.3);
        }

        .aa-chat-modal {
          position: fixed;
          bottom: 96px;
          right: 24px;
          width: 390px;
          max-width: calc(100vw - 32px);
          height: 560px;
          max-height: calc(100vh - 120px);
          background: #090e1a;
          border: 1px solid rgba(59, 130, 246, 0.3);
          border-radius: 20px;
          box-shadow: 0 25px 60px rgba(0, 0, 0, 0.7);
          display: none;
          flex-direction: column;
          overflow: hidden;
          z-index: 999999;
          backdrop-filter: blur(20px);
        }

        .aa-chat-modal.active {
          display: flex;
          animation: aa-modal-fade-in 0.25s cubic-bezier(0.16, 1, 0.3, 1);
        }

        .aa-modal-header {
          background: rgba(13, 21, 42, 0.95);
          border-bottom: 1px solid rgba(255, 255, 255, 0.08);
          padding: 14px 18px;
          display: flex;
          align-items: center;
          justify-content: space-between;
        }

        .aa-header-rep-info {
          display: flex;
          align-items: center;
          gap: 10px;
        }

        .aa-header-avatar {
          width: 36px;
          height: 36px;
          border-radius: 50%;
          object-fit: cover;
          border: 2px solid #3b82f6;
        }

        .aa-header-text h4 {
          font-size: 13.5px;
          font-weight: 700;
          color: #FFF;
          margin: 0;
        }

        .aa-header-text p {
          font-size: 11px;
          color: #34D399;
          margin: 2px 0 0 0;
          display: flex;
          align-items: center;
          gap: 4px;
        }

        .aa-modal-close-btn {
          background: transparent;
          border: none;
          color: #94A3B8;
          font-size: 20px;
          cursor: pointer;
          padding: 4px;
        }

        .aa-modal-close-btn:hover {
          color: #FFF;
        }

        .aa-modal-body {
          flex: 1;
          padding: 16px;
          overflow-y: auto;
          display: flex;
          flex-direction: column;
          gap: 12px;
          background: rgba(5, 8, 17, 0.85);
        }

        .aa-msg {
          max-width: 86%;
          font-size: 13px;
          line-height: 1.5;
          padding: 10px 14px;
          border-radius: 14px;
        }

        .aa-msg.bot {
          background: rgba(30, 41, 59, 0.85);
          color: #E2E8F0;
          border-bottom-left-radius: 4px;
          border: 1px solid rgba(255, 255, 255, 0.08);
          align-self: flex-start;
        }

        .aa-msg.user {
          background: #3B82F6;
          color: #FFFFFF;
          border-bottom-right-radius: 4px;
          align-self: flex-end;
          font-weight: 500;
        }

        .aa-quick-prompts {
          padding: 10px 14px;
          background: rgba(13, 21, 42, 0.9);
          border-top: 1px solid rgba(255, 255, 255, 0.08);
          display: flex;
          gap: 6px;
          flex-wrap: wrap;
        }

        .aa-quick-btn {
          background: rgba(255, 255, 255, 0.06);
          border: 1px solid rgba(59, 130, 246, 0.3);
          color: #CBD5E1;
          padding: 6px 11px;
          border-radius: 12px;
          font-size: 11.5px;
          font-weight: 600;
          cursor: pointer;
          transition: all 0.15s ease;
        }

        .aa-quick-btn:hover {
          background: #3B82F6;
          color: #FFF;
          border-color: #3B82F6;
          transform: translateY(-1px);
        }

        .aa-input-area {
          padding: 12px 14px;
          background: rgba(7, 11, 20, 0.95);
          border-top: 1px solid rgba(255, 255, 255, 0.08);
          display: flex;
          gap: 8px;
        }

        .aa-chat-input {
          flex: 1;
          background: rgba(255, 255, 255, 0.05);
          border: 1px solid rgba(255, 255, 255, 0.12);
          border-radius: 10px;
          padding: 8px 12px;
          color: #FFF;
          font-size: 13px;
          outline: none;
        }

        .aa-chat-input:focus {
          border-color: #3B82F6;
        }

        .aa-send-btn {
          background: #3B82F6;
          color: #FFF;
          border: none;
          border-radius: 10px;
          padding: 8px 14px;
          font-weight: 700;
          font-size: 13px;
          cursor: pointer;
        }

        .aa-mic-btn {
          background: rgba(255, 255, 255, 0.08);
          color: #FFF;
          border: 1px solid rgba(255, 255, 255, 0.16);
          border-radius: 10px;
          padding: 8px 12px;
          font-size: 15px;
          cursor: pointer;
          display: flex;
          align-items: center;
          justify-content: center;
          transition: all 0.2s ease;
          min-width: 40px;
          min-height: 38px;
        }

        .aa-mic-btn:hover {
          background: rgba(59, 130, 246, 0.2);
          border-color: #3B82F6;
          transform: scale(1.05);
        }

        .aa-mic-btn.is-recording {
          background: #DC2626 !important;
          border-color: #EF4444 !important;
          color: #FFF !important;
          animation: aa-mic-pulse 1.2s infinite ease-in-out;
        }

        @keyframes aa-mic-pulse {
          0% { box-shadow: 0 0 0 0 rgba(220, 38, 38, 0.6); }
          70% { box-shadow: 0 0 0 10px rgba(220, 38, 38, 0); }
          100% { box-shadow: 0 0 0 0 rgba(220, 38, 38, 0); }
        }

        @keyframes aa-popover-slide-in {
          from { opacity: 0; transform: translateY(12px) scale(0.96); }
          to { opacity: 1; transform: translateY(0) scale(1); }
        }

        @keyframes aa-modal-fade-in {
          from { opacity: 0; transform: translateY(16px); }
          to { opacity: 1; transform: translateY(0); }
        }
      `;
      document.head.appendChild(style);
    }

    // Check if demo_widget launcher is present to avoid overlay collision
    if (document.getElementById('aa-demo-trigger')) {
      document.body.classList.add('has-demo-widget');
    }

    // Inject HTML Markup with single-fire onerror protection to prevent infinite image reloading loops
    const widgetContainer = document.createElement('div');
    widgetContainer.id = 'aa-chat-widget-wrapper';
    widgetContainer.className = 'aa-chat-widget-wrapper';
    widgetContainer.innerHTML = `
      <div class="aa-chat-bubble-popover" id="aa-popover-bubble">
        <div class="aa-avatar-container">
          <img src="${avatarPath}" onerror="this.onerror=null; this.src='${svgFallbackAvatar}';" alt="${repName}" class="aa-avatar-img" id="aa-avatar-photo">
          <span class="aa-avatar-online-dot"></span>
        </div>
        <div class="aa-bubble-content">
          <div class="aa-bubble-headline" id="aa-bubble-headline">${initialGreeting}</div>
          <div class="aa-bubble-subline" id="aa-bubble-subline">${repName} • Just now</div>
        </div>
        <button class="aa-bubble-close-btn" id="aa-popover-close-btn" title="Dismiss">×</button>
      </div>

      <button class="aa-chat-trigger-btn" id="aa-chat-trigger-btn" title="Open AgentAngel Chat">
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
          <line x1="4" y1="6" x2="20" y2="6"></line>
          <line x1="4" y1="12" x2="20" y2="12"></line>
          <line x1="4" y1="18" x2="20" y2="18"></line>
        </svg>
        <span class="aa-trigger-badge">1</span>
      </button>

      <div class="aa-chat-modal" id="aa-chat-modal">
        <div class="aa-modal-header">
          <div class="aa-header-rep-info">
            <img src="${avatarPath}" onerror="this.onerror=null; this.src='${svgFallbackAvatar}';" alt="${repName}" class="aa-header-avatar">
            <div class="aa-header-text">
              <h4 id="aa-modal-rep-title">${repName} — ${repTitle}</h4>
              <p id="aa-modal-status">${statusText}</p>
            </div>
          </div>
          <div class="sim-notice" data-simulation="true">Demonstration data — not live results
            / Datos de demostración — no son resultados en vivo</div>
          <button class="aa-modal-close-btn" id="aa-modal-close-btn">×</button>
        </div>

        <div class="aa-modal-body" id="aa-modal-body">
          <div class="aa-msg bot" id="aa-welcome-msg">
            ${welcomeMsg}
            <div class="aa-telephony-fallback" style="margin-top:12px; padding:10px; background:rgba(37,99,235,0.12); border:1px solid rgba(59,130,246,0.3); border-radius:8px; display:flex; flex-direction:column; gap:6px;">
              <div style="font-size:11px; font-weight:700; color:#93C5FD; text-transform:uppercase; letter-spacing:0.5px;">⚡ High-Conversion Telephony & SMS Intake</div>
              <div style="display:flex; gap:6px; flex-wrap:wrap;">
                <a href="tel:+14699166767" style="flex:1; text-align:center; background:#2563EB; color:#FFF; padding:6px 10px; border-radius:6px; font-size:11px; font-weight:700; text-decoration:none;">📞 Call (469) 916-6767</a>
                <a href="sms:+14699166767?body=AgentAngel%20Claims%20Inquiry" style="flex:1; text-align:center; background:#059669; color:#FFF; padding:6px 10px; border-radius:6px; font-size:11px; font-weight:700; text-decoration:none;">💬 Text Auto-Reply</a>
              </div>
            </div>
            <div style="font-size:10px; color:#94A3B8; margin-top:8px; line-height:1.3; border-top:1px solid rgba(255,255,255,0.08); padding-top:6px;">
              <strong>TX Ins. Code §4101 Notice:</strong> Administrative communications conduit only. All intake preliminary; formal adjudication reserved to licensed insurer.
            </div>
          </div>
        </div>

        <div class="aa-quick-prompts" id="aa-quick-prompts">
          ${getQuickButtonsHTML(pageLanguage)}
        </div>

        <div class="aa-input-area">
          <input type="text" class="aa-chat-input" id="aa-chat-input" placeholder="${translations ? translations.input_placeholder : 'Ask about FNOL, AxiRate, add-ons, or ROI...'}" onkeydown="if(event.key==='Enter') window.aaSendMessage();">
          <button class="aa-mic-btn" id="aa-mic-btn" type="button" title="Speak to dictate (Click to talk)" onclick="window.aaToggleSpeech();">🎙️</button>
          <button class="aa-send-btn" id="aa-send-btn" onclick="window.aaSendMessage();">${pageLanguage === 'es' ? 'Enviar' : 'Send'}</button>
        </div>
      </div>
    `;
    document.body.appendChild(widgetContainer);

    // Interaction JS
    const popover = document.getElementById('aa-popover-bubble');
    const popoverCloseBtn = document.getElementById('aa-popover-close-btn');
    const triggerBtn = document.getElementById('aa-chat-trigger-btn');
    const modal = document.getElementById('aa-chat-modal');
    const modalCloseBtn = document.getElementById('aa-modal-close-btn');
    const modalBody = document.getElementById('aa-modal-body');
    const chatInput = document.getElementById('aa-chat-input');

    function toggleModal() {
      modal.classList.toggle('active');
      if (modal.classList.contains('active')) {
        popover.style.display = 'none';
        chatInput.focus();
      }
    }

    if (popover && popoverCloseBtn) {
      popover.addEventListener('click', function(e) {
        if (e.target !== popoverCloseBtn) {
          toggleModal();
        }
      });

      popoverCloseBtn.addEventListener('click', function(e) {
        e.stopPropagation();
        popover.style.display = 'none';
      });
    }

    if (triggerBtn) triggerBtn.addEventListener('click', toggleModal);
    if (modalCloseBtn) modalCloseBtn.addEventListener('click', toggleModal);

    window.aaSendMessage = function() {
      const text = chatInput.value.trim();
      if (!text) return;

      const userDiv = document.createElement('div');
      userDiv.className = 'aa-msg user';
      userDiv.textContent = text;
      modalBody.appendChild(userDiv);
      chatInput.value = '';
      modalBody.scrollTop = modalBody.scrollHeight;

      setTimeout(function() {
        const l = text.toLowerCase();
        let reply = "";
        const botPrefix = pageLanguage === 'es'
          ? (isHumanOnline ? "JD (AgentAngel.io)" : "Agente IA de AgentAngel")
          : (isHumanOnline ? "JD (AgentAngel.io)" : "AgentAngel.io");

        if (l.includes('servicetitan') || l.includes('housecall') || l.includes('jobber')) {
          reply = pageLanguage === 'es'
            ? "<strong>Integración con CRM de Oficios:</strong><br>AgentAngel se conecta directamente con ServiceTitan, Housecall Pro y Jobber. Identifica clientes existentes por teléfono, evita duplicados y crea órdenes de trabajo etiquetadas por prioridad de urgencia."
            : "<strong>Trade CRM Integration:</strong><br>AgentAngel integrates natively with ServiceTitan, Housecall Pro, and Jobber. She matches callers by phone number to eliminate duplicates and auto-creates job tickets with emergency priority tags.";
        }
        else if (l.includes('triage') || l.includes('truck roll') || l.includes('shutoff') || l.includes('after hours')) {
          reply = pageLanguage === 'es'
            ? "<strong>Matriz de Triaje de Emergencia vs Rutina:</strong><br>Fugas de agua activas, olor a gas o fallas de calefacción activan escalamiento de emergencia e instrucciones de seguridad (cierre de agua). Mantenimiento de rutina se programa para horas hábiles, reduciendo viajes nocturnos en un 70%."
            : "<strong>Emergency vs. Routine Triage Matrix:</strong><br>Active water leaks, gas smells, or heating loss trigger instant emergency escalation and safety walk-throughs (water shutoff guidance). Routine items are queued for business hours, reducing 2 a.m. truck rolls by 70%.";
        }
        else if (l.includes('108') || l.includes('122') || l.includes('rule') || l.includes('8 categories')) {
          reply = pageLanguage === 'es'
            ? "<strong>Motor de Cumplimiento AxiRate™ (108 Reglas):</strong><br>Audita el 100% de llamadas contra 108 reglas en 8 categorías (velocidad, identificación, hechos de pérdida, triaje médico/remolque, divulgaciones, empatía activa, resumen y salida XML ACORD). Fallas en reglas críticas limitan la puntuación al 59%."
            : "<strong>AxiRate™ 108-Rule Compliance Engine:</strong><br>Audits 100% of calls against 108 rules across 8 categories (speed, identity, loss facts, medical/tow triage, disclosures, active empathy, closing summary, and ACORD XML output). Critical failures cap handling score at 59%.";
        }
        else if (l.includes('siu') || l.includes('exif') || l.includes('fraud') || l.includes('hash')) {
          reply = pageLanguage === 'es'
            ? "<strong>Custodia de Evidencia y Prevención de Fraudes SIU:</strong><br>Las cargas directas de fotos evitan la compresión para preservar metadatos EXIF GPS y marcas de tiempo. Generamos hashes criptográficos SHA-256 e identificamos discrepancias de fecha para investigaciones SIU."
            : "<strong>SIU Fraud Prevention & EXIF Evidence Chain:</strong><br>Direct photo uploads bypass compression to lock original EXIF GPS metadata, timestamps, and device IDs. We generate SHA-256 cryptographic hashes and auto-flag timestamp discrepancies for SIU review.";
        }
        else if (l.includes('tcpa') || l.includes('consent') || l.includes('recording')) {
          reply = pageLanguage === 'es'
            ? "<strong>Divulgación de Grabación y Retención de Cumplimiento:</strong><br>Divulga la grabación y el uso de asistencia de IA en cada llamada antes de iniciar la ingesta. Las grabaciones de demostración se purgan a los 90 días; en producción las retenciones son limitadas por contrato y propósito (máximo 1 año según CUBI 503.001)."
            : "<strong>Recording Disclosure & Compliance Retention:</strong><br>Delivers explicit recording and AI assistant disclosure on every call at greeting turn. Demo recordings are purged after 90 days; carrier production retention is purpose-bound per contract and capped at 1 year under CUBI 503.001.";
        }
        else if (l.includes('lae') || l.includes('expense')) {
          reply = pageLanguage === 'es'
            ? "<strong>Reducción de Gastos de Ajuste de Pérdidas (LAE):</strong><br>Estudios demuestran que la ingesta automatizada reduce el LAE entre un 20% y un 30%, reduciendo costos por reclamo de $30–$50 manuales a solo $10–$20 en procesamiento directo."
            : "<strong>LAE (Loss Adjustment Expense) Reduction:</strong><br>Industry benchmarks demonstrate that AI voice intake reduces LAE by 20% to 30%, dropping per-claim intake costs from $30–$50 manual down to $10–$20 straight-through processing.";
        }
        else if (l.includes('drop') || l.includes('disconnect') || l.includes('hang up') || l.includes('permission') || l.includes('callback')) {
          reply = translations ? translations.reply_dropped_call : "<strong>Dropped Call & Callback Permission Protocol:</strong><br>If a call drops halfway without callback permission, AgentAngel saves the partial transcript & fields as a <strong>PARTIAL_INCOMPLETE</strong> card, flags it with a ⚠️ warning badge, and texts or emails a link to the insured for self-service completion without unauthorized outbound dialing.";
        }
        else if (l.includes('supervisor') || l.includes('critical') || l.includes('escalat') || l.includes('transfer') || l.includes('emergency')) {
          reply = translations ? translations.reply_escalation : "<strong>Critical Failures & Supervisor Escalation:</strong><br>When severe injuries, active fire/hazmat, or policyholder distress are detected, the bot executes an immediate <strong>Live SIP Warm Transfer</strong> to the supervisor queue via Avaya/Genesys/Twilio CTI while displaying a 🚨 <strong>CRITICAL ESCALATION ALERT</strong> popup on the Team Lead dashboard with live audio feed.";
        }
        else if (l.includes('guidewire') || l.includes('duck creek') || l.includes('acord') || l.includes('integration') || l.includes('api') || l.includes('crm')) {
          reply = translations ? translations.reply_integration : "<strong>Guidewire & Core Systems Integration:</strong><br>AgentAngel formats captured FNOL fields into a standardized <strong>ACORD 901 JSON payload</strong> and posts directly to Guidewire ClaimCenter (<code>POST /rest/claim/v1/claims</code>) or Duck Creek, returning the official carrier Claim Number to the dashboard in under 1.2 seconds.";
        }
        else if (l.includes('repeat') || l.includes('resume') || l.includes('call back') || l.includes('partial') || l.includes('again')) {
          reply = translations ? translations.reply_repeat : "<strong>Repeat Caller & Partial Report Handling:</strong><br>• <em>If Claim # Already Created</em>: ANI (Caller ID) matches active claim; bot greets insured by name and skips completed fields to gather missing items.<br>• <em>If No Claim # Created Yet</em>: Bot matches <code>PARTIAL_INCOMPLETE</code> cache and prompts: <em>'I found your report from 20 mins ago. Resume from where we disconnected?'</em>";
        }
        else if (l.includes('break') || l.includes('theft') || l.includes('stolen') || l.includes('vandalism')) {
          reply = pageLanguage === 'es'
            ? "<strong>Siniestros por Robo, Allanamiento y Vandalismo:</strong><br>AgentAngel procesa reclamos por robo de vehículo, allanamiento (ventanas rotas, pertenencias robadas) y vandalismo en tiempo real. Captura números de reporte policial, artículos sustraídos y envía un enlace seguro para fotos de los daños."
            : "<strong>Vehicle Break-in, Theft & Vandalism Claims:</strong><br>AgentAngel handles vehicle break-ins, stolen property, shattered glass, and vandalism claims end-to-end. She captures police report numbers, stolen item descriptions, and dispatches instant photo-upload links for damage documentation.";
        }
        else if (l.includes('fnol') || l.includes('intake') || l.includes('first notice')) {
          reply = translations ? translations.reply_fnol : "<strong>FNOL Intake Demo:</strong><br>Our Automated FNOL Agent conducts single-call crash triage, captures point of impact, airbag deployment, injuries, and witness details, auto-populating ACORD 901 forms with zero recall requests.<br><br>👉 <a href='claims_demo.html' style='color:#3b82f6;text-decoration:underline;font-weight:700;'>Launch Interactive FNOL Demo</a>";
        }
        else if (l.includes('axirate') || l.includes('audit') || l.includes('qa') || l.includes('compliance')) {
          reply = translations ? translations.reply_axirate : "<strong>AxiRate™ Audit Demo:</strong><br>AxiRate™ audits 100% of claims calls live against 40+ objective compliance rules, identifies missed subrogation recovery, and sends targeted micro-coaching cards to adjusters in under 1.4 seconds post-call.<br><br>👉 <a href='claims_auditor_ai.html' style='color:#3b82f6;text-decoration:underline;font-weight:700;'>View AxiRate™ Telemetry Dashboard</a>";
        }
        else if (l.includes('add-on') || l.includes('addon') || l.includes('add on') || l.includes('items') || l.includes('modules')) {
          reply = translations ? translations.reply_addons : "<strong>Specialized Add-on Modules:</strong><br>1. 📸 <strong>Photo-to-Statement Visual AI</strong>: Cross-references damage photos against caller statements.<br>2. 🏥 <strong>Medical Bill & Injury Triage</strong>: Extracts ER notes and ranks injury severity.<br>3. 📞 <strong>Automated Outbound Recall Campaigns</strong>: Proactively follows up with insureds for missing items.<br>4. 🌐 <strong>Multi-lingual Voice Engine</strong>: Real-time speech translation across 12 languages.<br>5. 🎙️ <strong>In-Call Live Co-Pilot</strong>: Real-time popups and checklist guidance during active calls.";
        }
        else if (l.includes('roi') || l.includes('cost') || l.includes('pricing') || l.includes('savings') || l.includes('70%')) {
          reply = translations ? translations.reply_roi : "<strong>Carrier ROI & Operational Efficiency:</strong><br>• 70% reduction in FNOL intake cost.<br>• $0 unlimited call transcription included.<br>• 100% live call compliance audit avoiding regulatory fines.<br>• Turnkey 3-day activation with zero workflow disruption.";
        }
        else if (l.includes('security') || l.includes('vpc') || l.includes('cti') || l.includes('avaya') || l.includes('genesys') || l.includes('twilio') || l.includes('cisco')) {
          reply = translations ? translations.reply_security : "<strong>Enterprise Security & CTI Integration:</strong><br>Direct SIP/Webhook integration with Avaya, Genesys, Cisco, and Twilio CTI stacks. All call data processes within your private VPC or on-prem local LLM engine for total SOC2/HIPAA compliance.";
        }
        else if (l.includes('transcrib') || l.includes('$0') || l.includes('free')) {
          reply = translations ? translations.reply_transcription : "We include <strong>$0 Unlimited Call Transcription</strong>! 100% of calls are transcribed, summarized, and audited for red flags at zero additional per-minute fee.";
        }
        else if (l.includes('photo') || l.includes('image') || l.includes('statement')) {
          reply = translations ? translations.reply_photo : "Our <strong>Photo-to-Statement Visual AI Add-on</strong> cross-references uploaded damage photos against caller statements to validate crash severity and impact points.";
        }
        else {
          reply = translations ? (isHumanOnline ? translations.reply_default_human : translations.reply_default_ai) : `As your ${isHumanOnline ? "Claims Specialist" : "AgentAngel Sales & Demo AI Agent"}, I can assist you with our <strong>FNOL Voice Engine</strong>, <strong>AxiRate™ Live Audits</strong>, <strong>Guidewire Integration</strong>, <strong>Dropped Call Protocols</strong>, or <strong>Carrier ROI</strong>. What would you like to explore?`;
        }

        const botDiv = document.createElement('div');
        botDiv.className = 'aa-msg bot';
        botDiv.innerHTML = `<strong>${botPrefix}:</strong> ${reply}`;
        modalBody.appendChild(botDiv);
        modalBody.scrollTop = modalBody.scrollHeight;

        if (typeof window.simulateDemoCallPopUp === 'function') {
          window.simulateDemoCallPopUp({
            callSid: 'CHAT-DEMO-' + Math.floor(1000 + Math.random() * 9000),
            callerName: 'Demo Policyholder',
            policy: 'TX-' + Math.floor(100000 + Math.random() * 900000),
            lossType: 'Webchat Active Demo Query'
          });
        }
      }, 500);
    };

    window.aaSendQuick = function(promptText) {
      chatInput.value = promptText;
      window.aaSendMessage();
    };

    let recognition = null;
    let isRecording = false;

    window.aaToggleSpeech = function() {
      const micBtn = document.getElementById('aa-mic-btn');
      const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;

      if (!SpeechRecognition) {
        alert("Speech recognition is not supported in this browser. Please use Chrome, Edge, or Safari.");
        return;
      }

      if (isRecording && recognition) {
        try { recognition.stop(); } catch(e) {}
        return;
      }

      try {
        recognition = new SpeechRecognition();
        recognition.continuous = false;
        recognition.interimResults = true;
        recognition.lang = pageLanguage === 'es' ? 'es-US' : 'en-US';

        recognition.onstart = function() {
          isRecording = true;
          if (micBtn) {
            micBtn.classList.add('is-recording');
            micBtn.title = "Listening... Click to finish speaking";
            micBtn.innerHTML = '🛑';
          }
          chatInput.placeholder = pageLanguage === 'es' ? "Escuchando... hable ahora" : "Listening... speak now";
        };

        recognition.onresult = function(event) {
          let transcript = '';
          for (let i = event.resultIndex; i < event.results.length; ++i) {
            transcript += event.results[i][0].transcript;
          }
          if (transcript) {
            chatInput.value = transcript;
          }
        };

        recognition.onerror = function(event) {
          console.warn("[Webchat Voice] Speech recognition error:", event.error);
          stopSpeechUI();
        };

        recognition.onend = function() {
          stopSpeechUI();
          if (chatInput.value.trim().length > 0) {
            chatInput.focus();
          }
        };

        recognition.start();
      } catch (err) {
        console.error("[Webchat Voice] Failed to start speech recognition:", err);
        stopSpeechUI();
      }

      function stopSpeechUI() {
        isRecording = false;
        if (micBtn) {
          micBtn.classList.remove('is-recording');
          micBtn.title = "Speak to dictate (Click to talk)";
          micBtn.innerHTML = '🎙️';
        }
        chatInput.placeholder = translations ? translations.input_placeholder : 'Ask about FNOL, AxiRate, add-ons, or ROI...';
      }
    };
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initWebchat);
  } else {
    initWebchat();
  }
})();
