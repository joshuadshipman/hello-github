/**
 * AgentAngel.io Auto Claims Persona Switcher Engine
 * Dynamic switching between 3 Customer Personas:
 * 1. Executive Team (CCO / VP of Claims)
 * 2. Mid-Level Managers & Directors (Ops & CTI)
 * 3. Team Leaders & Supervisors (QA & Coaching)
 */
(function() {
  window.AgentAngelPersonaState = 'executive'; // Default persona

  const personaData = {
    executive: {
      eyebrow: "● EXECUTIVE COMMAND & ROI PLATFORM",
      slogan: "Don't fret about hiring another rep—",
      sloganSpan: "see what AI Agent Angel can do for your existing claims team first.",
      subtext: `
        <strong style="color: #0F172A;">Combined Ratio Reduction.</strong> Reduces FNOL intake cost by 70% while protecting claims P&L during storm and catastrophe events.<br><br>
        <strong style="color: #0F172A;">100% Audit Immunity.</strong> Evaluates 100% of inbound calls live against 40 compliance rules to eliminate bad-faith litigation and regulatory fines.<br><br>
        <strong style="color: #0F172A;">Enterprise Governance.</strong> Deploys on-premise or within your private SOC2 VPC with zero data retention and strict privacy boundaries.
      `,
      badge1Top: "EXECUTIVE P&L SAFEGUARD",
      badge1Bot: "70% FNOL COST REDUCTION",
      p1Title: "Catastrophe Surge & LAE Cost Safeguard",
      p1Bullets: `
        <li>Handles 100% of catastrophe volume surges (hail, floods, freezes) with zero payroll expansion or overtime.</li>
        <li>Eliminates voicemail queues and callback tags during off-hours, nights, and weekends.</li>
        <li>Calculated 70% reduction in First Notice of Loss Loss Adjustment Expense (LAE).</li>
      `,
      badge2Top: "COMPLIANCE & GOVERNANCE",
      badge2Bot: "100% LIVE AUDIT IMMUNITY",
      p2Title: "100% Live Call Auditing & AxiRate™",
      p2Bullets: `
        <li>Audits 100% of calls live instead of 1% spot-check samples, neutralizing regulatory fine exposure.</li>
        <li>Automated 41-rule compliance matrix evaluates medical triage, coverage inquiry, and statement validity.</li>
        <li>Executive MTD leaderboards tracking organizational compliance averages and subrogation recovery flags.</li>
      `,
      badge3Top: "ENTERPRISE PRIVACY",
      badge3Bot: "SOC2 VPC & ON-PREM LLM",
      p3Title: "Private VPC & Subrogation Recovery",
      p3Bullets: `
        <li>Deploys inside your private AWS/GCP VPC or on-premise local LLM cluster for total SOC2/HIPAA isolation.</li>
        <li>Identifies third-party subrogation recovery exposure automatically to reclaim lost dollars.</li>
        <li>Includes $0 unlimited call transcription with automatic PII and payment card redaction.</li>
      `
    },
    director: {
      eyebrow: "● OPERATIONS CAPACITY & SUPERVISORY TIME-SAVINGS ENGINE",
      slogan: "Reclaim 18+ supervisor hours a week—",
      sloganSpan: "automate call transcriptions, red-flag checks, and holistic file summaries for instant QA.",
      subtext: `
        <strong style="color: #0F172A;">Saved Supervisor QA Time.</strong> Instant automated call transcriptions with PII redaction and holistic 1-page file summary reports reduce manual QA review time from 35 minutes down to 90 seconds per claim.<br><br>
        <strong style="color: #0F172A;">Automated Red Flag & Contradiction Detection.</strong> Scans 100% of statements and photos for fraud indicators, injury severity shifts, and liability contradictions so supervisors spend 0% of their day hunting for errors and 100% of their day training reps.<br><br>
        <strong style="color: #0F172A;">Dual-Modality CTI & Core System Integration.</strong> Ingests Inbound Voice (Avaya, Genesys, Twilio) and Webchat FNOL, generating ACORD 901 JSON payloads directly for Guidewire & Duck Creek.
      `,
      badge1Top: "DUAL-CHANNEL INGESTION",
      badge1Bot: "VOICE & WEBCHAT UNIFIED QUEUE",
      p1Title: "Dual-Modality CTI & Core System Integration",
      p1Bullets: `
        <li>Connects natively to Avaya, Genesys Cloud, Cisco, and Twilio CTI stacks with zero changes to PBX routing.</li>
        <li>Unified queue ingests phone calls (Voice) and webchat widgets into 1-click Guidewire ClaimCenter payloads.</li>
        <li>Handles dropped calls seamlessly with partial report caching and repeat-caller auto-resume.</li>
      `,
      badge2Top: "QA TIME RECOVERY",
      badge2Bot: "18+ HOURS/WEEK SAVED PER SUPERVISOR",
      p2Title: "Automated Red Flag Checks & QA Acceleration",
      p2Bullets: `
        <li>Scans 100% of audio and statements for Red Flags (disputed left turns, unreported injuries, PII exposure).</li>
        <li>Eliminates manual 30-minute recording reviews by surfacing sub-5-second rulepack pass/fail summaries.</li>
        <li>Reclaims 18+ supervisor hours/week so team leads can spend 100% of their day coaching reps instead of hunting errors.</li>
      `,
      badge3Top: "ADD-ON FEATURE VALUE",
      badge3Bot: "90-SECOND HOLISTIC QA SUMMARY",
      p3Title: "Unlimited Transcriptions & Holistic File Reports",
      p3Bullets: `
        <li>Add-on unlimited call transcription with zero per-minute billing fees and regex PII/PCI redaction.</li>
        <li>Holistic 1-page File Summary Reports cross-referencing damage photos, police reports, and witness statements.</li>
        <li>1-click exportable ACORD 125/127 packages ready for senior adjuster or subrogation review.</li>
      `
    },
    supervisor: {
      eyebrow: "● REP MASTERY & DAILY CO-PILOT WORKSPACE",
      slogan: "Stop wasting 18 hours a week listening to random recordings—",
      sloganSpan: "get sub-5-second Call Cards, red-flag alerts, and targeted micro-coaching links automatically.",
      subtext: `
        <strong style="color: #0F172A;">Interactive Live Call Cards Feed.</strong> Active demo calls and real-world claim scenarios pop up instantly on the supervisor dashboard with live audio streams and ACORD payloads.<br><br>
        <strong style="color: #0F172A;">Highlighted Red Flag Scenarios.</strong> Automatically pinpoints disputed left-turn liability contradictions, emergency injury escalations, subrogation opportunities, and dropped call self-service caches.<br><br>
        <strong style="color: #0F172A;">Targeted 4-Minute Micro-Coaching.</strong> Dispatches 1-click shareable rep links containing positive highlights and targeted 2-to-4 minute video refresher lessons.
      `,
      badge1Top: "LIVE CALL CARDS & RED FLAGS",
      badge1Bot: "SUB-5-SECOND QA FEEDBACK",
      p1Title: "Automated 100% Call Audit & AxiRate™",
      p1Bullets: `
        <li>Evaluates 40 compliance rules live and delivers sub-5-second Call Cards to Team Lead dashboards.</li>
        <li>Grades both technical inquiry accuracy AND soft skills (Empathy, Tone Warmth, De-escalation).</li>
        <li>Highlights repeat infraction alerts (e.g. 2x missed left-turn signal questions) automatically.</li>
      `,
      badge2Top: "TARGETED MICRO-COACHING",
      badge2Bot: "4-MINUTE LOSS-TYPE MODULES",
      p2Title: "Loss-Type Granular Training Engine",
      p2Bullets: `
        <li>Pinpoints exact missing questions by loss type (Left Turns, Vandalism, Hail, Comp Neg).</li>
        <li>Assigns 2-minute to 4-minute targeted micro-learning videos tailored to carrier SOPs.</li>
        <li>Includes 2-question pass/fail quizzes to certify rep retention before next shift.</li>
      `,
      badge3Top: "SUPERVISORY CO-PILOT",
      badge3Bot: "TRANSCRIPT PINPOINT & SHARE LINKS",
      p3Title: "Transcript Pinpointing & Shareable Links",
      p3Bullets: `
        <li>Jumps directly to the exact timestamped line in the transcript where a question was missed.</li>
        <li>Generates secure 7-day shareable coaching links for 1-on-1 rep feedback sessions.</li>
        <li>Tracks rep leaderboard progress and monthly celebration digests for team morale.</li>
      `
    }
  };

  window.simulateDemoCallPopUp = function(sessionData) {
    const banner = document.getElementById('live-demo-card-banner');
    if (!banner) return;
    
    banner.style.display = 'block';
    if (sessionData) {
      if (sessionData.callSid) document.getElementById('demo-card-sid').textContent = sessionData.callSid;
      if (sessionData.callerName) document.getElementById('demo-card-caller').textContent = sessionData.callerName;
      if (sessionData.policy) document.getElementById('demo-card-policy').textContent = sessionData.policy;
      if (sessionData.lossType) document.getElementById('demo-card-loss').textContent = sessionData.lossType;
    }
    banner.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };

  window.switchPersona = function(personaKey) {
    if (!personaData[personaKey]) return;
    window.AgentAngelPersonaState = personaKey;

    // Update active tab buttons
    document.querySelectorAll('.persona-tab-btn').forEach(btn => {
      if (btn.getAttribute('data-persona') === personaKey) {
        btn.classList.add('active');
      } else {
        btn.classList.remove('active');
      }
    });

    const d = personaData[personaKey];

    // Update Hero elements
    const eyebrow = document.getElementById('txt-hero-eyebrow');
    const slogan = document.getElementById('txt-hero-slogan');
    const sloganSpan = document.getElementById('txt-hero-slogan-span');
    const subtext = document.getElementById('txt-hero-subtext');

    if (eyebrow) eyebrow.textContent = d.eyebrow;
    if (slogan && slogan.childNodes[0]) slogan.childNodes[0].textContent = d.slogan;
    if (sloganSpan) sloganSpan.textContent = d.sloganSpan;
    if (subtext) subtext.innerHTML = d.subtext;

    // Update Pillar Badges & Content
    const p1Top = document.getElementById('p1-box-top');
    const p1Bot = document.getElementById('p1-box-bot');
    const p1Title = document.getElementById('p1-title');
    const p1Bullets = document.getElementById('p1-bullets');

    if (p1Top) p1Top.textContent = d.badge1Top;
    if (p1Bot) p1Bot.textContent = d.badge1Bot;
    if (p1Title) p1Title.textContent = d.p1Title;
    if (p1Bullets) p1Bullets.innerHTML = d.p1Bullets;

    const p2Top = document.getElementById('p2-box-top');
    const p2Bot = document.getElementById('p2-box-bot');
    const p2Title = document.getElementById('p2-title');
    const p2Bullets = document.getElementById('p2-bullets');

    if (p2Top) p2Top.textContent = d.badge2Top;
    if (p2Bot) p2Bot.textContent = d.badge2Bot;
    if (p2Title) p2Title.textContent = d.p2Title;
    if (p2Bullets) p2Bullets.innerHTML = d.p2Bullets;

    const p3Top = document.getElementById('p3-box-top');
    const p3Bot = document.getElementById('p3-box-bot');
    const p3Title = document.getElementById('p3-title');
    const p3Bullets = document.getElementById('p3-bullets');

    if (p3Top) p3Top.textContent = d.badge3Top;
    if (p3Bot) p3Bot.textContent = d.badge3Bot;
    if (p3Title) p3Title.textContent = d.p3Title;
    if (p3Bullets) p3Bullets.innerHTML = d.p3Bullets;
  };
})();
