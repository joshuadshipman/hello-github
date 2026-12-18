// Beta request form handler. External file (not inline) so the apex CSP `script-src 'self'` (no 'unsafe-inline') allows it.
/* Beta request -> durable /api/lead store (AAIO-APEX-BETA-FORM-DISCARDS-LEADS-01).
       Success is shown ONLY when the server answers 2xx with ok:true (lead stored). Any other outcome
       shows an honest "NOT submitted" notice with both phone lines. */
/* COS-FILE-AUDIT-SERIES-C-JS-BETA-FORM-B099-04 (Pass 4: adversarial persona / multi-turn stress):
       - submitInFlight re-entrancy guard: a caller who double-taps (interrupted speech / mid-sentence
         correction analog) must not fire two /api/lead POSTs for one reservation.
       - FETCH_TIMEOUT_MS + AbortController: noisy/roadside-grade connections must not hang the submit
         button forever; a stalled request fails honestly instead of leaving the caller stuck.
       - bilingual (EN/ES) failure notice: the apex page is served in either language (code-switching
         caller base), so the "NOT submitted" handoff must read correctly in both, not just English. */
    (function () {
      var f = document.getElementById('beta-request-form');
      if (!f) return;
      var s = document.getElementById('beta-request-status');
      var btn = f.querySelector('button[type=submit]');
      var OK_CLS = 'text-sm leading-relaxed rounded-xl p-3 bg-emerald-50 text-emerald-800 border border-emerald-200';
      var FAIL_CLS = 'text-sm leading-relaxed rounded-xl p-3 bg-red-50 text-red-800 border border-red-200';
      var OK = 'Received &mdash; your beta reservation request is on file. Our carrier team will reach out shortly.';
      var FAIL_EN = 'We could not reach our server just now &mdash; your request was NOT submitted. Please call ' +
        '<a href="tel:+17543342877" class="font-bold underline">+1 (754) 334-2877</a> (Trade Inquiries) or ' +
        '<a href="tel:+17543342877" class="font-bold underline">+1 (754) 334-2877</a> (Live FNOL Intake Demo) and we will take it down by hand.';
      var FAIL_ES = 'No pudimos comunicarnos con nuestro servidor &mdash; su solicitud NO fue enviada. Por favor llame al ' +
        '<a href="tel:+17543342877" class="font-bold underline">+1 (754) 334-2877</a> (Consultas de Oficios) o al ' +
        '<a href="tel:+17543342877" class="font-bold underline">+1 (754) 334-2877</a> (Demo de Admisión FNOL en Vivo) y la registraremos manualmente.';
      var FETCH_TIMEOUT_MS = 12000;
      var submitInFlight = false;
      function currentLang() {
        var raw = (document.documentElement.lang || 'en').trim().toLowerCase();
        return raw.indexOf('es') === 0 ? 'es' : 'en';
      }
      function show(html, cls) { s.className = cls; s.innerHTML = html; s.hidden = false; }
      function showFail() { show(currentLang() === 'es' ? FAIL_ES : FAIL_EN, FAIL_CLS); }
      f.addEventListener('submit', function (e) {
        e.preventDefault();
        if (submitInFlight) return;
        if (f.reportValidity && !f.reportValidity()) return;
        submitInFlight = true;
        btn.disabled = true;
        var payload = {
          form: 'apex-beta-request',
          page: location.pathname,
          email: f.elements['email'].value.trim(),
          company: f.elements['company'].value.trim(),
          volume: f.elements['volume'].value,
          language: currentLang(),
          ts: new Date().toISOString()
        };
        var controller = (typeof AbortController !== 'undefined') ? new AbortController() : null;
        var timeoutId = controller ? setTimeout(function () { controller.abort(); }, FETCH_TIMEOUT_MS) : null;
        function settle() {
          submitInFlight = false;
          btn.disabled = false;
          if (timeoutId) clearTimeout(timeoutId);
        }
        fetch('/api/lead', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
          signal: controller ? controller.signal : undefined
        })
          .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
          .then(function (d) { if (!d || d.ok !== true) throw new Error('bad response'); show(OK, OK_CLS); f.reset(); settle(); })
          .catch(function () { showFail(); settle(); });
      });
    })();
