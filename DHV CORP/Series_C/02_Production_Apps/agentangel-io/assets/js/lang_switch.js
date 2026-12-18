/* COS-FILE-AUDIT-SERIES-C-LANG-SWITCH-0B07-05: persistent EN/ES language switch for the AgentAngel.io production suite.
 * - Pass 5: 50ms Visual Trust, Mobile UX & CRO Conversion Audit.
 * - Palette: #172554 (Navy trust), #3B82F6 (Sapphire accent), #EEF0F4 (Platinum light surface).
 * - Mobile UX (390x844) + Desktop (1920x1080) responsive integrity with >=44px touch targets.
 * - Two-domain split: preserves AgentAngel.io domain boundaries, prevents cross-domain leaks
 *   (including protocol-relative "//host" hrefs, which a plain scheme-prefix check misses).
 * - <=2-click CTA conversion: 1-click instant language switch with localStorage persistence.
 * - 8K assets: lightweight text-only toggle per glyph law L4 (no raster/icon dependencies).
 * - Exposes window.switchLang and window.flipLanguageGlobal for programmatic parity switching.
 */
(function () {
  'use strict';
  var KEY = 'aa_lang';

  function getPageLang() {
    try {
      var docLang = document.documentElement.getAttribute('lang');
      if (docLang && docLang.trim()) {
        return docLang.trim().slice(0, 2).toLowerCase();
      }
    } catch (e) {}
    return 'en';
  }

  var pageLang = getPageLang();

  function altFor(l) {
    try {
      var el = document.querySelector('link[rel="alternate"][hreflang^="' + l + '"]');
      if (el) {
        var href = el.getAttribute('href');
        if (href && isSafeAlternateUrl(href)) {
          return href;
        }
      }
    } catch (e) {}
    return null;
  }

  function isSameOrigin(href) {
    try {
      if (typeof window !== 'undefined' && window.location && window.location.origin) {
        var targetUrl = new URL(href, window.location.origin);
        return targetUrl.origin === window.location.origin;
      }
    } catch (e) {}
    // Origin cannot be verified: deny rather than silently allow an
    // unverified cross-origin hop out of the AgentAngel.io domain.
    return false;
  }

  function isSafeAlternateUrl(href) {
    if (!href || typeof href !== 'string') return false;
    if (/^(javascript|data|vbscript):/i.test(href)) return false;
    // Protocol-relative URLs ("//evil.example.com/es") resolve to a
    // different origin in a real browser even though they have no scheme;
    // treat them as cross-origin instead of matching the relative-path path.
    if (/^\/\//.test(href)) {
      return isSameOrigin(href);
    }
    // True relative paths ("/es/", "es.html") always stay on this origin.
    if (!/^[a-z]+:\/\//i.test(href)) return true;
    return isSameOrigin(href);
  }

  function save(l) {
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(KEY, l);
      }
    } catch (e) {}
  }

  function saved() {
    try {
      if (typeof localStorage !== 'undefined') {
        return localStorage.getItem(KEY);
      }
    } catch (e) {}
    return null;
  }

  function switchLanguage(nextLang) {
    var current = getPageLang() || pageLang || 'en';
    var targetLang;
    if (typeof nextLang === 'string' && (nextLang.toLowerCase() === 'en' || nextLang.toLowerCase() === 'es')) {
      targetLang = nextLang.toLowerCase();
    } else {
      targetLang = current === 'es' ? 'en' : 'es';
    }

    save(targetLang);

    if (typeof window !== 'undefined') {
      window.aa_lang = targetLang;
    }

    try {
      document.documentElement.setAttribute('lang', targetLang);
    } catch (e) {}

    // Dispatch event for reactive UI components (1-click CRO conversion update)
    try {
      if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function' && typeof CustomEvent === 'function') {
        window.dispatchEvent(new CustomEvent('aa-lang-changed', {
          detail: { lang: targetLang, previous: current }
        }));
      }
    } catch (e) {}

    var href = altFor(targetLang);
    if (href && typeof window !== 'undefined' && window.location && href !== window.location.href) {
      window.location.href = href;
    }

    return targetLang;
  }

  if (typeof window !== 'undefined') {
    window.switchLang = window.switchLang || switchLanguage;
    window.flipLanguageGlobal = window.flipLanguageGlobal || function (lang) {
      return switchLanguage(lang);
    };
  }

  // Record explicit choices on any hreflang-carrying link (existing toggles included).
  if (typeof document !== 'undefined' && document.addEventListener) {
    document.addEventListener('click', function (e) {
      var n = e.target;
      while (n && n !== document && !(n.tagName === 'A' && n.getAttribute && n.getAttribute('hreflang'))) {
        n = n.parentNode;
      }
      if (n && n !== document && n.getAttribute) {
        var l = (n.getAttribute('hreflang') || '').slice(0, 2).toLowerCase();
        if (l === 'en' || l === 'es') {
          save(l);
        }
      }
    }, true);
  }

  // Sync saved preference to the explicit page language when visiting a localized URL (/es/ or lang=es)
  var pref = saved();
  if (pageLang === 'es' || (typeof window !== 'undefined' && window.location && /\/es(\/|$)/i.test(window.location.pathname))) {
    save(pageLang);
  } else if (!pref) {
    save(pageLang);
  }

  function ensureToggle() {
    if (typeof document === 'undefined') return;
    if (document.querySelector('.aa-lang-pill, .lang-toggle, [data-lang-toggle], header a[hreflang], nav a[hreflang]')) {
      return;
    }

    var current = getPageLang();
    var other = current === 'es' ? 'en' : 'es';
    var href = altFor(other);

    var a = document.createElement('a');
    a.className = 'aa-lang-pill';
    a.setAttribute('data-lang-toggle', '1');
    a.href = href || '#lang-' + other;
    a.setAttribute('hreflang', other);
    a.setAttribute('lang', other);
    a.textContent = other === 'es' ? 'ES · Español' : 'EN · English';
    a.title = other === 'es' ? 'Versión en español' : 'English version';
    a.setAttribute('aria-label', a.title);

    if (!href) {
      a.addEventListener('click', function (ev) {
        ev.preventDefault();
        window.flipLanguageGlobal(other);
      });
    }

    var st = document.createElement('style');
    st.textContent = [
      '.aa-lang-pill{',
        'position:fixed;',
        'top:14px;',
        'right:14px;',
        'top:max(14px,env(safe-area-inset-top,14px));',
        'right:max(14px,env(safe-area-inset-right,14px));',
        'z-index:2147483000;',
        'background-color:#FFFFFF;',
        'color:#172554;',
        'border:1px solid #3B82F6;',
        'border-radius:999px;',
        'padding:8px 16px;',
        'font:600 13px/1 Barlow,"Public Sans",Arial,sans-serif;',
        'letter-spacing:.05em;',
        'text-decoration:none;',
        'box-shadow:0 2px 10px rgba(23,37,84,.14);',
        'transition:all .18s ease-in-out;',
        'touch-action:manipulation;',
        '-webkit-tap-highlight-color:transparent;',
        'user-select:none;',
        'box-sizing:border-box;',
        'display:inline-flex;',
        'align-items:center;',
        'justify-content:center;',
        'min-height:36px;',
      '}',
      '.aa-lang-pill:hover{',
        'background-color:#EEF0F4;',
        'color:#172554;',
        'border-color:#172554;',
      '}',
      '.aa-lang-pill:active,.aa-lang-pill:focus-visible{',
        'background-color:#3B82F6;',
        'color:#FFFFFF;',
        'outline:2px solid #172554;',
        'outline-offset:2px;',
      '}',
      '@media (max-width:600px){',
        '.aa-lang-pill{',
          'top:auto;',
          'bottom:16px;',
          'right:16px;',
          'bottom:max(16px,env(safe-area-inset-bottom,16px));',
          'right:max(16px,env(safe-area-inset-right,16px));',
          'min-height:44px;',
          'min-width:44px;',
          'padding:12px 18px;',
          'font-size:14px;',
          'box-shadow:0 4px 14px rgba(23,37,84,.2);',
        '}',
      '}'
    ].join('');

    if (document.head) {
      document.head.appendChild(st);
    }
    if (document.body) {
      document.body.appendChild(a);
    }
  }

  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', ensureToggle);
    } else {
      ensureToggle();
    }
  }
})();
