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
    // Capacitor Android serves local bundle at https://localhost (no port) or capacitor://localhost
    return proto === 'capacitor:' || (host === 'localhost' && !port);
  }

  window.NHC_IS_MOBILE_APP = isCapacitorNativeOrLocalAssetHost();

  window.NHC_API_URL = function (path) {
    if (!path) return path;
    if (/^https?:\/\//i.test(path)) return path;
    const normalized = path.startsWith('/') ? path : '/' + path;
    return isCapacitorNativeOrLocalAssetHost() ? REMOTE_API_ORIGIN + normalized : normalized;
  };
})();
