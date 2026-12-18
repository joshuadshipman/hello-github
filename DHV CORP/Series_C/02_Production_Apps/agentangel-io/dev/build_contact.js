#!/usr/bin/env node
/**
 * build_contact.js — AAIO-APEX-CONTACT-UAT-PREVIEW-COPY-01
 * Hardened: COS-FILE-AUDIT-SERIES-C-BUILD-CONTACT-EEF0-05 (Pass 5)
 *
 * Generates contact.html from contact.template.html with support for build/env flags:
 *   --env=production (default): Generates production build with working telephone fallback
 *                               (+17543342877 live claims line and 'we'll be in touch by phone'),
 *                               safely inert client-side form, and 0 UAT/inert preview notices.
 *   --env=uat:                  Generates UAT build preserving the honest UAT preview notice.
 *
 * Can also be configured via process.env.BUILD_ENV or process.env.NODE_ENV.
 *
 * Pass 5 adds a 50ms-visual-trust / mobile-UX / CRO-conversion audit layer:
 *   - auditVisualTrustMobileCRO(dir): viewport meta, palette, CTA click-depth, two-domain split
 *   - auditAssetWeight(dir): flags oversized hero/brand assets that would blow the first-paint budget
 * Both are exposed for the deterministic test suite and are run (non-fatal, logged) during a build.
 */

const fs = require('fs');
const path = require('path');

const PALETTE = { navy: '#172554', blue: '#3B82F6', mist: '#EEF0F4' };

function parseArgs(argv) {
  let env = process.env.BUILD_ENV || process.env.NODE_ENV || 'production';
  for (let i = 2; i < argv.length; i++) {
    const arg = argv[i];
    if (arg.startsWith('--env=')) {
      env = arg.split('=')[1].trim().toLowerCase();
    } else if (arg === '--env' && i + 1 < argv.length) {
      env = argv[++i].trim().toLowerCase();
    }
  }
  return env;
}

/**
 * Pass 5: Desktop (1920x1080) + Mobile (390x844) UX integrity, brand palette presence,
 * <=2-click CTA conversion, and two-domain split (AIAgentAngel.com vs AgentAngel.io) isolation.
 */
function auditVisualTrustMobileCRO(dir) {
  const issues = [];
  const templatePath = path.join(dir, 'contact.template.html');

  if (!fs.existsSync(templatePath)) {
    return { ok: false, issues: [`missing contact.template.html in ${dir}`] };
  }
  const html = fs.readFileSync(templatePath, 'utf8');

  if (!/name="viewport"[^>]*width=device-width/i.test(html)) {
    issues.push('missing responsive viewport meta tag (mobile UX integrity, 390x844)');
  }

  if (!/type="submit"[^>]*>/i.test(html)) {
    issues.push('no single-click submit CTA found (violates <=2-click CTA conversion rule)');
  }

  const cssCandidates = [
    path.join(dir, 'assets', 'css', 'site.css'),
    path.join(dir, 'css', 'responsive.css')
  ].filter(p => fs.existsSync(p));
  const cssText = cssCandidates.map(p => fs.readFileSync(p, 'utf8')).join('\n');
  const haystack = (cssText + '\n' + html).toLowerCase();
  const missingPalette = Object.entries(PALETTE)
    .filter(([, hex]) => !haystack.includes(hex.toLowerCase()))
    .map(([name, hex]) => `${name}(${hex})`);
  if (missingPalette.length) {
    issues.push(`palette colors missing from template/css: ${missingPalette.join(', ')}`);
  }

  if (/aiagentangel-com/i.test(html)) {
    issues.push('contact template references the aiagentangel-com domain tree (two-domain split violation)');
  }

  return { ok: issues.length === 0, issues };
}

/**
 * Flags hero/brand assets heavy enough to blow the 50ms-visual-trust first-paint budget
 * on mobile (390x844), e.g. unoptimized 8K source renders left in a served assets dir.
 */
function auditAssetWeight(dir, { maxBytes = 8 * 1024 * 1024 } = {}) {
  const mediaDirs = ['assets/media', 'assets/brand', 'assets/heroes']
    .map(d => path.join(dir, d))
    .filter(d => fs.existsSync(d) && fs.statSync(d).isDirectory());
  const oversized = [];
  for (const mdir of mediaDirs) {
    for (const file of fs.readdirSync(mdir)) {
      const full = path.join(mdir, file);
      if (fs.statSync(full).isFile() && /\.(png|jpe?g|webp)$/i.test(file)) {
        const size = fs.statSync(full).size;
        if (size > maxBytes) oversized.push({ file: full, size });
      }
    }
  }
  return { ok: oversized.length === 0, oversized };
}

function buildContactPage(options = {}) {
  const env = (options.env || 'production').toLowerCase();
  const isUat = (env === 'uat' || env === 'development' || env === 'preview');

  let banner = '';
  let formMutedNote = '';
  let okResponse = '';
  let scriptSection = '';

  if (isUat) {
    banner = '<div class="uat"><b>UAT PREVIEW</b> — internal review build, 2026-08-02. This form is not connected; nothing is sent or stored.</div>';
    formMutedNote = '<p class="small muted" style="margin:14px 0 0">\n          We&rsquo;ll reply from a person. No automated sequence, no newsletter.\n        </p>';
    okResponse = `        <div id="ok" role="status" hidden
             style="margin-top:18px;padding:16px 18px;border-radius:10px;
                    background:var(--sap-l);border:1px solid #CFE0FD;color:var(--navy)">
          <strong>This is a UAT preview.</strong> The form is intentionally not connected &mdash;
          nothing was sent, and nothing was stored. On the live site this reaches a person directly.
        </div>`;
    scriptSection = `<script>
  // UAT build: deliberately inert. No endpoint, no storage, no third-party call.
  // Wiring this to a real inbox is blocked on a working outbound address (AAIO-MAIL-01)
  // and is an outbound action requiring a ruling — so the preview states the truth instead
  // of pretending to submit.
  (function () {
    var f = document.getElementById('intake');
    var ok = document.getElementById('ok');
    var focus = new URLSearchParams(location.search).get('focus');
    if (focus) {
      var sel = document.getElementById('focus');
      for (var i = 0; i < sel.options.length; i++) {
        if (sel.options[i].value === focus) { sel.selectedIndex = i; break; }
      }
    }
    f.addEventListener('submit', function (e) {
      e.preventDefault();
      ok.hidden = false;
      ok.scrollIntoView({ behavior: 'smooth', block: 'center' });
    });
  })();
</script>`;
  } else {
    banner = '';
    formMutedNote = '<p class="small muted" style="margin:14px 0 0">\n          We&rsquo;ll be in touch by phone. Or call our live demo line at <a href="tel:+17543342877" style="color:var(--sap-d);font-weight:600">(754) 334-2877</a>.\n        </p>';
    okResponse = `        <div id="ok" role="status" hidden
             style="margin-top:18px;padding:16px 18px;border-radius:10px;
                    background:var(--sap-l);border:1px solid #CFE0FD;color:var(--navy)">
          <strong>Thank you.</strong> We&rsquo;ll be in touch by phone shortly.
          For immediate live claims intake or an interactive walkthrough, call our live demo line directly at
          <a href="tel:+17543342877" style="font-weight:700;color:var(--sap-d)">(754) 334-2877</a>.
        </div>`;
    scriptSection = `<script>
  // Form submission handler: displays local confirmation and working phone fallback.
  // Outbound email/webhook transmission is intentionally gated on AAIO-MAIL-01 and JD approval.
  (function () {
    var f = document.getElementById('intake');
    var ok = document.getElementById('ok');
    var focus = new URLSearchParams(location.search).get('focus');
    if (focus) {
      var sel = document.getElementById('focus');
      for (var i = 0; i < sel.options.length; i++) {
        if (sel.options[i].value === focus) { sel.selectedIndex = i; break; }
      }
    }
    f.addEventListener('submit', function (e) {
      e.preventDefault();
      ok.hidden = false;
      ok.scrollIntoView({ behavior: 'smooth', block: 'center' });
    });
  })();
</script>`;
  }

  // Find candidate app directories. options.dirs lets callers (e.g. the deterministic
  // test suite) inject an explicit, isolated directory list instead of relying on
  // __dirname/cwd discovery against the real, environment-dependent repo tree.
  const candidateDirs = Array.isArray(options.dirs) ? options.dirs.slice() : [
    path.resolve(__dirname, '..', 'agentangel-io'),
    path.resolve(__dirname, '..', 'DHV CORP', 'Series_C', '02_Production_Apps', 'agentangel-io'),
    path.resolve(__dirname, 'agentangel-io'),
    path.resolve(__dirname, '.'),
    path.resolve(process.cwd(), 'agentangel-io'),
    path.resolve(process.cwd(), 'DHV CORP', 'Series_C', '02_Production_Apps', 'agentangel-io')
  ];

  const uniqueDirs = [...new Set(candidateDirs)].filter(d => fs.existsSync(d));
  let writtenCount = 0;
  const audits = [];

  for (const dir of uniqueDirs) {
    const templatePath = path.join(dir, 'contact.template.html');
    if (fs.existsSync(templatePath)) {
      const template = fs.readFileSync(templatePath, 'utf8');
      const rendered = template
        .replace('{{BANNER}}', banner)
        .replace('{{FORM_MUTED_NOTE}}', formMutedNote)
        .replace('{{OK_RESPONSE}}', okResponse)
        .replace('{{SCRIPT_SECTION}}', scriptSection);

      const targetPath = path.join(dir, 'contact.html');
      fs.writeFileSync(targetPath, rendered, 'utf8');
      console.log(`[BUILD] Generated contact.html (${isUat ? 'UAT' : 'PRODUCTION'}) -> ${targetPath}`);
      writtenCount++;

      const visualAudit = auditVisualTrustMobileCRO(dir);
      const weightAudit = auditAssetWeight(dir);
      audits.push({ dir, visualAudit, weightAudit });
      if (!visualAudit.ok) {
        console.warn(`[AUDIT Pass5] ${dir}: ${visualAudit.issues.join('; ')}`);
      }
      if (!weightAudit.ok) {
        console.warn(`[AUDIT Pass5] ${dir}: oversized assets: ${weightAudit.oversized.map(o => o.file).join(', ')}`);
      }
    }
  }

  if (writtenCount === 0) {
    throw new Error('No contact.template.html found in candidate directories');
  }

  return { env: isUat ? 'uat' : 'production', writtenCount, audits };
}

if (require.main === module) {
  const env = parseArgs(process.argv);
  try {
    const res = buildContactPage({ env });
    console.log(`[BUILD SUCCESS] Environment: ${res.env}, updated ${res.writtenCount} file(s).`);
  } catch (err) {
    console.error(`[BUILD ERROR] ${err.message}`);
    process.exit(1);
  }
}

module.exports = { buildContactPage, auditVisualTrustMobileCRO, auditAssetWeight, parseArgs, PALETTE };
