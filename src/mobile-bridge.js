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
        plugins.StatusBar.setBackgroundColor({ color: '#0a1628' }).catch(() => {});
        plugins.StatusBar.setStyle({ style: 'DARK' }).catch(() => {});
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
