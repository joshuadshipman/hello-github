/* AA Standards Mobile Viewport — glass-toggle.js
   Detects low-end devices and disables the backdrop-filter glass effect
   to avoid GPU/compositor jank. $0, no external dependencies. */
(function () {
  'use strict';
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return; // non-browser environment (e.g. required by a test runner)
  }
  var dpr = typeof window.devicePixelRatio === 'number' ? window.devicePixelRatio : 2;
  var ua = (navigator && navigator.userAgent) || '';
  var isLowEndAndroid = /Android.*(Mobile|Tablet)/i.test(ua);
  var isLowEnd = dpr < 1.5 || isLowEndAndroid;
  if (isLowEnd) {
    document.documentElement.classList.add('no-glass');
  }
})();

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {};
}
