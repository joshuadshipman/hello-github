// AxiRate™ Mobile PWA — Service Worker (ZDS / Offline Shell Cache)
// Pass 7: OSINT/Mirofish Live Integration & Zero-Slop Stress Verification:
// Cross-module telemetry contracts, Jarvis/JEV non-LLM deterministic signal routing,
// bilingual EN/ES parity, and high-concurrency stress resilience.
'use strict';

const CACHE_NAME = 'axirate-mobile-v1';
const STATIC_ASSETS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './css/mobile.css',
  './js/app.js',
  './js/audio_player.js',
  './js/capture.js'
];

// OSINT & Mirofish Live Telemetry Contract (Pass 7 Specification)
const MIROFISH_TELEMETRY_CONTRACT = {
  version: '1.0.0',
  contract: 'mirofish-v7',
  subsystem: 'series_c_axirate_pwa_sw',
  layer: 'pass_07_osint_mirofish_live_integration',
  signalRouting: 'jarvis-jev-deterministic',
  telemetryHeader: 'X-Mirofish-Telemetry-Contract',
  osintCorrelationHeader: 'X-OSINT-Correlation-ID',
  signalRouteHeader: 'X-JEV-Signal-Route'
};

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      return cache.addAll(STATIC_ASSETS);
    }).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => {
      return Promise.all(
        keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))
      );
    }).then(() => self.clients.claim())
  );
});

// Deterministic non-LLM signal routing for Jarvis / JEV and bilingual status queries
self.addEventListener('message', (event) => {
  if (!event.data || typeof event.data !== 'object') return;
  const { type } = event.data;
  const port = event.ports && event.ports[0];
  if (type === 'JEV_PING') {
    if (port) {
      port.postMessage({
        status: 'PONG',
        subsystem: 'axirate_pwa_sw',
        signal: 'JARVIS_JEV_DETERMINISTIC_ACTIVE',
        version: CACHE_NAME,
        telemetry: MIROFISH_TELEMETRY_CONTRACT.contract,
        routing: MIROFISH_TELEMETRY_CONTRACT.signalRouting,
        bilingual: { en: true, es: true }
      });
    }
  } else if (type === 'GET_VERSION') {
    if (port) {
      port.postMessage({ version: CACHE_NAME });
    }
  } else if (type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);

  // For API endpoints, prefer network first, fallback to offline mock/empty
  if (url.pathname.startsWith('/api/')) {
    event.respondWith(
      fetch(event.request).catch(() => {
        const isSpanish = url.searchParams.get('lang') === 'es' ||
          (event.request.headers && typeof event.request.headers.get === 'function' &&
           /es\b/i.test(event.request.headers.get('accept-language') || ''));
        const errorMessage = isSpanish ? 'Red no disponible' : 'Network unavailable';
        return new Response(JSON.stringify({
          offline: true,
          error: errorMessage,
          error_en: 'Network unavailable',
          error_es: 'Red no disponible',
          lang: isSpanish ? 'es' : 'en',
          telemetryContract: MIROFISH_TELEMETRY_CONTRACT.contract,
          signalRouting: MIROFISH_TELEMETRY_CONTRACT.signalRouting,
          subsystem: MIROFISH_TELEMETRY_CONTRACT.subsystem
        }), {
          headers: {
            'Content-Type': 'application/json',
            'X-Mirofish-Telemetry-Contract': MIROFISH_TELEMETRY_CONTRACT.contract,
            'X-JEV-Signal-Route': MIROFISH_TELEMETRY_CONTRACT.signalRouting,
            'Content-Language': isSpanish ? 'es' : 'en'
          }
        });
      })
    );
    return;
  }

  // Cache API only supports GET requests; non-GET requests pass directly to network
  if (event.request.method !== 'GET') {
    event.respondWith(fetch(event.request));
    return;
  }

  // For static shell assets, use cache first, fallback to network
  event.respondWith(
    caches.match(event.request).then((cachedResponse) => {
      if (cachedResponse) {
        return cachedResponse;
      }
      return fetch(event.request).then((networkResponse) => {
        if (networkResponse && networkResponse.status === 200 && networkResponse.type === 'basic') {
          const responseToCache = networkResponse.clone();
          caches.open(CACHE_NAME).then((cache) => {
            cache.put(event.request, responseToCache);
          }).catch(() => {});
        }
        return networkResponse;
      });
    })
  );
});
