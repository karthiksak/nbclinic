/**
 * Noble Homoeopathy Clinic — Mobile / Capacitor WebView Bridge & API Resolver
 */
(function () {
  'use strict';

  const REMOTE_API_ORIGIN = 'https://noblehomeo.vercel.app';

  function isCapacitorNativeOrLocalAssetHost() {
    if (typeof window === 'undefined') return false;
    if (window.Capacitor && typeof window.Capacitor.isNativePlatform === 'function') {
      if (window.Capacitor.isNativePlatform()) return true;
    }
    const proto = window.location.protocol;
    const host = window.location.hostname;
    const port = window.location.port;
    return proto === 'capacitor:' || (host === 'localhost' && !port);
  }

  window.NHC_IS_MOBILE_APP = isCapacitorNativeOrLocalAssetHost();

  // Android APK is strictly for the Doctor: never land on customer-facing pages inside native APK
  if (window.NHC_IS_MOBILE_APP && typeof window !== 'undefined' && window.location) {
    const p = window.location.pathname || '/';
    if (!p.startsWith('/tracker')) {
      window.location.replace('/tracker/');
      return;
    }
  }

  window.NHC_API_URL = function (path) {
    if (!path) return path;
    if (/^https?:\/\//i.test(path)) return path;
    const normalized = path.startsWith('/') ? path : '/' + path;
    return isCapacitorNativeOrLocalAssetHost() ? REMOTE_API_ORIGIN + normalized : normalized;
  };

  // Safe storage wrapper (never crashes on quota/restricted WebView storage)
  window.nhcStorage = {
    get: function (store, key) {
      try { return (store === 'session' ? window.sessionStorage : window.localStorage).getItem(key); } catch (_) { return null; }
    },
    set: function (store, key, val) {
      try { (store === 'session' ? window.sessionStorage : window.localStorage).setItem(key, val); } catch (_) {}
    },
    remove: function (store, key) {
      try { (store === 'session' ? window.sessionStorage : window.localStorage).removeItem(key); } catch (_) {}
    }
  };

  // Timeout-guarded fetch so hung cellular sockets never lock buttons permanently
  window.nhcSafeFetch = async function (url, options, timeoutMs) {
    const ms = typeof timeoutMs === 'number' && timeoutMs > 0 ? timeoutMs : 15000;
    if (typeof AbortController === 'undefined') {
      return fetch(url, options);
    }
    const controller = new AbortController();
    const timer = setTimeout(() => {
      try { controller.abort(); } catch (_) {}
    }, ms);
    const merged = Object.assign({}, options || {}, { signal: controller.signal });
    try {
      return await fetch(url, merged);
    } finally {
      clearTimeout(timer);
    }
  };

  // Global JS safety net — prevent uncaught promise rejections or unexpected errors from crashing UI
  if (typeof window !== 'undefined') {
    window.addEventListener('error', function (ev) {
      try { console.warn('[NHC Guarded Error]', ev && ev.message ? ev.message : ev); } catch (_) {}
    });
    window.addEventListener('unhandledrejection', function (ev) {
      try {
        console.warn('[NHC Guarded Rejection]', ev && ev.reason ? (ev.reason.message || ev.reason) : ev);
        if (ev && typeof ev.preventDefault === 'function') ev.preventDefault();
      } catch (_) {}
    });
  }

  function closeOpenOverlayIfAny() {
    const activeSelectors = [
      '#nhc-material-dialog.active',
      '#nhc-doc-more-sheet.active',
      '#nhc-quick-switcher.active',
      '.diet-modal-overlay.active',
      '.modal-overlay.active',
      '#lightbox.active',
      '#welcome-modal.active',
      '.nav-menu.active'
    ];
    for (const sel of activeSelectors) {
      const el = document.querySelector(sel);
      if (el) {
        el.classList.remove('active');
        if (sel === '.nav-menu.active') {
          const btn = document.querySelector('.hamburger');
          if (btn) btn.setAttribute('aria-expanded', 'false');
        }
        return true;
      }
    }
    return false;
  }

  function initCapacitorEnhancements() {
    if (typeof window === 'undefined' || !window.Capacitor || !window.Capacitor.Plugins) return;
    const plugins = window.Capacitor.Plugins;

    if (plugins.StatusBar) {
      try {
        plugins.StatusBar.setBackgroundColor({ color: '#f4f8fc' }).catch(() => {});
        plugins.StatusBar.setStyle({ style: 'LIGHT' }).catch(() => {});
      } catch (e) {}
    }

    if (plugins.SplashScreen) {
      try {
        plugins.SplashScreen.hide().catch(() => {});
      } catch (e) {}
    }

    if (plugins.App && typeof plugins.App.addListener === 'function') {
      try {
        plugins.App.addListener('backButton', function () {
          if (closeOpenOverlayIfAny()) return;
          if (typeof window.switchNav === 'function' && window.currentTrackerScreen && window.currentTrackerScreen !== 'db') {
            const dash = document.getElementById('dashboard-view');
            if (dash && !dash.classList.contains('hidden')) {
              window.switchNav('db');
              return;
            }
          }
          plugins.App.exitApp();
        });
      } catch (e) {}
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initCapacitorEnhancements);
  } else {
    initCapacitorEnhancements();
  }
})();
