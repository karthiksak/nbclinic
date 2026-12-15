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

  window.NHC_API_URL = function (path) {
    if (!path) return path;
    if (/^https?:\/\//i.test(path)) return path;
    const normalized = path.startsWith('/') ? path : '/' + path;
    return isCapacitorNativeOrLocalAssetHost() ? REMOTE_API_ORIGIN + normalized : normalized;
  };

  function closeOpenOverlayIfAny() {
    const activeSelectors = [
      '#nhc-material-dialog.active',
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
        plugins.App.addListener('backButton', function (info) {
          if (closeOpenOverlayIfAny()) return;
          const p = window.location.pathname;
          const isRoot = p === '/' || p === '/index.html' || p === '';
          if (!isRoot && (info.canGoBack || window.history.length > 1)) {
            window.history.back();
          } else if (!isRoot) {
            window.location.href = '/';
          } else {
            plugins.App.exitApp();
          }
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
