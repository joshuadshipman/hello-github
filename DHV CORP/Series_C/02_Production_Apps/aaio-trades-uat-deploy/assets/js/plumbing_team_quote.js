// Multi-truck quote form handler for plumbing-team.html.
// Success is shown ONLY when /api/lead answers HTTP 2xx with ok:true. Any other outcome shows an honest
// "NOT submitted" notice with the phone line. Bilingual notice (EN/ES) based on <html lang>.
(function () {
  var f = document.getElementById('multi-truck-quote-form');
  if (!f) return;
  var s = document.getElementById('multi-truck-quote-status');
  var btn = f.querySelector('button[type=submit]');
  var OK_CLS = 'text-sm leading-relaxed rounded-xl p-3 bg-emerald-50 text-emerald-800 border border-emerald-200';
  var FAIL_CLS = 'text-sm leading-relaxed rounded-xl p-3 bg-red-50 text-red-800 border border-red-200';
  var OK = 'Received. Your custom fleet quote request is on file. Our team will reach out shortly.';
  var FAIL_EN = 'We could not reach our server just now &mdash; your request was NOT submitted. Please call ' +
    '<a href="tel:+17543342877" style="font-weight:700;text-decoration:underline;">+1 (754) 334-2877</a> and we will take it down by hand.';
  var FAIL_ES = 'No pudimos comunicarnos con nuestro servidor &mdash; su solicitud NO fue enviada. Por favor llame al ' +
    '<a href="tel:+17543342877" style="font-weight:700;text-decoration:underline;">+1 (754) 334-2877</a> y la registraremos manualmente.';
  var FETCH_TIMEOUT_MS = 12000;
  var inFlight = false;
  function lang() {
    var raw = (document.documentElement.lang || 'en').trim().toLowerCase();
    return raw.indexOf('es') === 0 ? 'es' : 'en';
  }
  function show(html, cls) { s.className = cls; s.innerHTML = html; s.hidden = false; }
  f.addEventListener('submit', function (e) {
    e.preventDefault();
    if (inFlight) return;
    if (f.reportValidity && !f.reportValidity()) return;
    inFlight = true;
    btn.disabled = true;
    var name = f.elements['name'].value.trim();
    var company = f.elements['company'].value.trim();
    var payload = {
      form: 'plumbing-multi-truck-quote',
      page: location.pathname,
      email: f.elements['email'].value.trim(),
      company: (company ? company + ' | ' : '') + 'contact: ' + name,
      volume: String(f.elements['trucks'].value).trim(),
      message: f.elements['message'].value.trim(),
      language: lang(),
      ts: new Date().toISOString()
    };
    var controller = (typeof AbortController !== 'undefined') ? new AbortController() : null;
    var timeoutId = controller ? setTimeout(function () { controller.abort(); }, FETCH_TIMEOUT_MS) : null;
    function settle() {
      inFlight = false;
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
      .catch(function () { show(lang() === 'es' ? FAIL_ES : FAIL_EN, FAIL_CLS); settle(); });
  });
})();
