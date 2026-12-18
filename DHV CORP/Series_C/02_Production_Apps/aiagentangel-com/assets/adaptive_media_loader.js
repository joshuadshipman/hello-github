/*!
 * Adaptive Network, CPU & Memory Media Loader (AIAgentAngel.com Web + Capacitor App)
 * Pattern grounded in GoogleChromeLabs/react-adaptive-hooks + 1-Slide-Ahead Spatial Preload
 */
(function (window, document) {
  'use strict';

  function getDeviceMediaProfile() {
    var conn = navigator.connection || navigator.mozConnection || navigator.webkitConnection || null;
    var effectiveType = conn && conn.effectiveType ? String(conn.effectiveType).toLowerCase() : '4g';
    var saveData = Boolean(conn && conn.saveData);
    var deviceMemory = typeof navigator.deviceMemory === 'number' ? navigator.deviceMemory : 8;
    var hardwareConcurrency = typeof navigator.hardwareConcurrency === 'number' ? navigator.hardwareConcurrency : 4;
    var prefersReducedMotion = Boolean(
      window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches
    );
    var isCapacitorApp = Boolean(window.Capacitor && (window.Capacitor.isNativePlatform ? window.Capacitor.isNativePlatform() : true));
    var isMobileViewport = Boolean(window.matchMedia && window.matchMedia('(max-width: 768px)').matches);
    var isSlowNetwork = Boolean(saveData || effectiveType === 'slow-2g' || effectiveType === '2g' || effectiveType === '3g');
    var isLowSpecHardware = Boolean(deviceMemory < 4 || hardwareConcurrency <= 2);

    return {
      effectiveType: effectiveType,
      saveData: saveData,
      deviceMemory: deviceMemory,
      hardwareConcurrency: hardwareConcurrency,
      prefersReducedMotion: prefersReducedMotion,
      isCapacitorApp: isCapacitorApp,
      isMobileViewport: isMobileViewport,
      isSlowNetwork: isSlowNetwork,
      isLowSpecHardware: isLowSpecHardware,
      conserveBandwidth: Boolean(isSlowNetwork || isLowSpecHardware || prefersReducedMotion)
    };
  }

  function preferredExt() {
    return 'avif';
  }

  function preferredWidth(profile) {
    if (profile.isSlowNetwork) return 640;
    var vw = Math.max(window.innerWidth || 1280, 320);
    if (vw <= 680) return 640;
    if (vw <= 1360) return 1280;
    return 1920;
  }

  function getSlidesList() {
    if (typeof SPATIAL_SLIDES_DATA !== 'undefined' && Array.isArray(SPATIAL_SLIDES_DATA)) return SPATIAL_SLIDES_DATA;
    return Array.isArray(window.SPATIAL_SLIDES_DATA) ? window.SPATIAL_SLIDES_DATA : [];
  }

  function buildResponsiveSlideSrc(fileName, profile) {
    var stem = String(fileName || '').replace(/\.png$/i, '');
    var w = preferredWidth(profile || getDeviceMediaProfile());
    return 'assets/responsive/spatial_slides/' + stem + '_' + w + 'w.' + preferredExt();
  }

  function hydrateVideoElement(videoEl) {
    if (!videoEl || videoEl.dataset.hydrated === '1') return;
    videoEl.dataset.hydrated = '1';
    var webmSrc = videoEl.getAttribute('data-src-webm');
    var mp4Src = videoEl.getAttribute('data-src-mp4');
    if (webmSrc) {
      var sWebm = document.createElement('source');
      sWebm.src = webmSrc;
      sWebm.type = 'video/webm';
      videoEl.appendChild(sWebm);
    }
    if (mp4Src) {
      var sMp4 = document.createElement('source');
      sMp4.src = mp4Src;
      sMp4.type = 'video/mp4';
      videoEl.appendChild(sMp4);
    }
    videoEl.preload = 'metadata';
    if (typeof videoEl.load === 'function') videoEl.load();
  }

  function bindAdaptiveVideos(profile) {
    var heroVideo = document.getElementById('hero-stage-video');
    var catVideo = document.getElementById('cat-home-video-el');

    if (profile.conserveBandwidth) {
      document.documentElement.classList.add('aa-low-hardware-mode');
      [heroVideo, catVideo].forEach(function (v) {
        if (!v) return;
        v.removeAttribute('autoplay');
        v.preload = 'none';
        try { v.pause(); } catch (_) {}
      });
      var heroToggle = document.getElementById('hero-low-bw-toggle');
      if (heroToggle) heroToggle.style.display = 'inline-flex';
      if (typeof window.setHeroMediaMode === 'function') {
        window.setHeroMediaMode('working');
      }
      if (typeof window.setCatHomeMedia === 'function') {
        window.setCatHomeMedia('static');
      }
      return;
    }

    // Capable device + fast network: keep lightweight AVIF poster on initial paint (<50ms),
    // then hydrate hero fast-start stream on idle and CAT stream on scroll near section.
    var scheduleLoad = window.requestIdleCallback || function (cb) { return setTimeout(cb, 120); };
    if (heroVideo) {
      scheduleLoad(function () {
        hydrateVideoElement(heroVideo);
        var onReady = function () {
          if (typeof window.setHeroMediaMode === 'function') {
            window.setHeroMediaMode('video');
          }
        };
        heroVideo.addEventListener('canplay', onReady, { once: true });
        heroVideo.play().catch(function () {});
      });
    }

    if (catVideo) {
      var catSection = document.getElementById('cat-hail-surge-showcase') || catVideo;
      if ('IntersectionObserver' in window) {
        var catIo = new IntersectionObserver(function (entries) {
          entries.forEach(function (entry) {
            if (entry.isIntersecting) {
              hydrateVideoElement(catVideo);
              if (typeof window.setCatHomeMedia === 'function') {
                window.setCatHomeMedia('video');
              }
              catIo.disconnect();
            }
          });
        }, { rootMargin: '320px' });
        catIo.observe(catSection);
      } else {
        hydrateVideoElement(catVideo);
      }
    }
  }

  var prefetchedSet = Object.create(null);
  function preloadNextSpatialSlide(currentIdx, slides, profile) {
    if (!Array.isArray(slides) || !slides.length) return;
    var nextIdx = (currentIdx + 1) >= slides.length ? 0 : currentIdx + 1;
    var item = slides[nextIdx];
    if (!item || !item.file) return;
    var url = buildResponsiveSlideSrc(item.file, profile);
    if (prefetchedSet[url]) return;
    prefetchedSet[url] = true;
    var img = new Image();
    img.decoding = 'async';
    img.src = url;
  }

  function updateSpatialSlideSources(fileName) {
    if (!fileName) return;
    var stem = String(fileName).replace(/\.png$/i, '');
    var sAvif = document.getElementById('spatial-slide-avif');
    var sWebp = document.getElementById('spatial-slide-webp');
    var widths = [640, 1280, 1920];
    if (sAvif) {
      sAvif.srcset = widths.map(function (w) {
        return 'assets/responsive/spatial_slides/' + stem + '_' + w + 'w.avif ' + w + 'w';
      }).join(', ');
    }
    if (sWebp) {
      sWebp.srcset = widths.map(function (w) {
        return 'assets/responsive/spatial_slides/' + stem + '_' + w + 'w.webp ' + w + 'w';
      }).join(', ');
    }
  }

  function initSpatialPreloader(profile) {
    window.__aaResolveSpatialSrc = function (fileName) {
      return buildResponsiveSlideSrc(fileName, profile);
    };

    var section = document.getElementById('spatial-winding-road-walkthrough');
    if (!section) return;

    if (typeof window.setSpatialSlide === 'function' && !window.__aaSpatialWrapped) {
      var origSetSpatialSlide = window.setSpatialSlide;
      window.__aaSpatialWrapped = true;
      window.setSpatialSlide = function (idx) {
        origSetSpatialSlide(idx);
        var slides = getSlidesList();
        if (!slides.length) return;
        var normalized = ((idx % slides.length) + slides.length) % slides.length;
        preloadNextSpatialSlide(normalized, slides, profile);
      };
    }

    if ('IntersectionObserver' in window) {
      var io = new IntersectionObserver(function (entries) {
        entries.forEach(function (entry) {
          if (entry.isIntersecting) {
            var slides = getSlidesList();
            preloadNextSpatialSlide(0, slides, profile);
            io.disconnect();
          }
        });
      }, { rootMargin: '250px' });
      io.observe(section);
    }
  }

  function forceLoadHeroVideo() {
    var v = document.getElementById('hero-stage-video');
    if (v) {
      hydrateVideoElement(v);
      v.preload = 'auto';
      if (typeof window.setHeroMediaMode === 'function') {
        window.setHeroMediaMode('video');
      }
      v.play().catch(function () {});
    }
    var heroToggle = document.getElementById('hero-low-bw-toggle');
    if (heroToggle) heroToggle.style.display = 'none';
  }

  window.AAAdaptiveMedia = {
    getDeviceMediaProfile: getDeviceMediaProfile,
    hydrateVideoElement: hydrateVideoElement,
    updateSpatialSlideSources: updateSpatialSlideSources,
    forceLoadHeroVideo: forceLoadHeroVideo
  };

  document.addEventListener('DOMContentLoaded', function () {
    var profile = getDeviceMediaProfile();
    bindAdaptiveVideos(profile);
    initSpatialPreloader(profile);
  });
})(window, document);
