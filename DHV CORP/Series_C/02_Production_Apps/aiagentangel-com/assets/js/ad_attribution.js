/**
 * ad_attribution.js — Enterprise Ad Attribution & Demo User Intelligence Engine
 * Dub Hujar Ventures LLC | Series C | AgentAngel.io
 *
 * Captures, persists, and binds all incoming marketing metadata (UTMs, Ad Click IDs,
 * Referrer, Variant, Dwell Time) to lead forms, demo call triggers, and Stripe checkouts.
 */

(function () {
  'use strict';

  const STORAGE_KEY = 'aa_ad_attribution_v1';
  const EVENT_KEY = 'aa_demo_events_v1';

  // 1. Extract URL Parameters & Click IDs
  function parseUrlParams() {
    const urlParams = new URLSearchParams(window.location.search);
    const captured = {};

    const trackingKeys = [
      'utm_source',
      'utm_medium',
      'utm_campaign',
      'utm_content',
      'utm_term',
      'gclid',      // Google Ads Click ID
      'fbclid',     // Meta / Facebook Click ID
      'li_fat_id',  // LinkedIn Ad Tracking ID
      'ttclid',     // TikTok Click ID
      'msclkid',    // Microsoft / Bing Ads ID
      'ref',        // Referral Code / Partner ID
      'v',          // A/B Test Variant ID
      'trade'       // Specific Vertical (Plumbing, HVAC, etc.)
    ];

    let hasNewParam = false;
    trackingKeys.forEach(key => {
      const val = urlParams.get(key);
      if (val) {
        captured[key] = val.trim();
        hasNewParam = true;
      }
    });

    return { params: captured, hasNew: hasNewParam };
  }

  // 2. Initialize or Update Attribution Session State
  function initAttribution() {
    const { params, hasNew } = parseUrlParams();
    let stored = {};

    try {
      const existing = sessionStorage.getItem(STORAGE_KEY) || localStorage.getItem(STORAGE_KEY);
      if (existing) {
        stored = JSON.parse(existing);
      }
    } catch (e) {
      console.warn('[Attribution] Storage read failed:', e);
    }

    // Merge new params into stored state (first-touch preserved, latest-touch merged)
    const now = new Date().toISOString();
    if (!stored.first_touch_at) stored.first_touch_at = now;
    if (!stored.first_landing_page) stored.first_landing_page = window.location.pathname;
    if (!stored.referrer && document.referrer) stored.referrer = document.referrer;

    stored.latest_touch_at = now;
    stored.current_page = window.location.pathname;
    stored.screen_resolution = `${window.screen.width}x${window.screen.height}`;
    stored.user_agent = navigator.userAgent;

    // Merge captured query params
    Object.assign(stored, params);

    // Default fallbacks if no UTM is present
    if (!stored.utm_source) {
      if (document.referrer.includes('google.')) stored.utm_source = 'google_organic';
      else if (document.referrer.includes('linkedin.')) stored.utm_source = 'linkedin_organic';
      else if (document.referrer.includes('youtube.')) stored.utm_source = 'youtube_organic';
      else if (document.referrer.includes('facebook.') || document.referrer.includes('instagram.')) stored.utm_source = 'meta_organic';
      else if (!document.referrer) stored.utm_source = 'direct';
      else stored.utm_source = 'referral';
    }

    try {
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify(stored));
      localStorage.setItem(STORAGE_KEY, JSON.stringify(stored)); // Persists across tabs
    } catch (e) {
      console.warn('[Attribution] Storage write failed:', e);
    }

    return stored;
  }

  // 3. Inject Attribution Fields into Forms & Outbound Links
  function bindToPage(attributionData) {
    // Inject hidden fields into all contact / lead forms
    document.querySelectorAll('form').forEach(form => {
      Object.entries(attributionData).forEach(([k, v]) => {
        if (typeof v === 'string' && !form.querySelector(`input[name="${k}"]`)) {
          const input = document.createElement('input');
          input.type = 'hidden';
          input.name = k;
          input.value = v;
          form.appendChild(input);
        }
      });
    });

    // Decorate Click-to-Call / Demo Dial Links
    document.querySelectorAll('a[href^="tel:"]').forEach(telLink => {
      telLink.addEventListener('click', function () {
        trackEvent('demo_call_clicked', {
          tel: telLink.getAttribute('href'),
          page: window.location.pathname,
          campaign: attributionData.utm_campaign || 'unassigned'
        });
      });
    });

    // Decorate Stripe / Checkout Links
    document.querySelectorAll('a[href*="buy.stripe.com"], a[href*="checkout.stripe.com"]').forEach(stripeLink => {
      try {
        const url = new URL(stripeLink.href);
        if (attributionData.utm_campaign) url.searchParams.set('client_reference_id', `${attributionData.utm_source}_${attributionData.utm_campaign}`);
        stripeLink.href = url.toString();
      } catch (e) {
        // Fallback for relative or malformed URLs
      }
    });
  }

  // 4. Demo User Interaction Telemetry Logger
  function trackEvent(eventName, eventData) {
    const payload = {
      event: eventName,
      timestamp: new Date().toISOString(),
      page: window.location.pathname,
      data: eventData || {},
      attribution: initAttribution()
    };

    console.log(`[Attribution Telemetry] ${eventName}:`, payload);

    try {
      const history = JSON.parse(sessionStorage.getItem(EVENT_KEY) || '[]');
      history.push(payload);
      sessionStorage.setItem(EVENT_KEY, JSON.stringify(history));
    } catch (e) {}

    // Dispatch custom DOM event for live dashboard listeners
    window.dispatchEvent(new CustomEvent('aa_telemetry_event', { detail: payload }));
  }

  // Auto-initialize on DOM ready
  const data = initAttribution();
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => bindToPage(data));
  } else {
    bindToPage(data);
  }

  // Public API
  window.AA_ATTRIBUTION = {
    getData: initAttribution,
    trackEvent: trackEvent
  };
})();
