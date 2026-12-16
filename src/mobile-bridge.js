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

  // Android APK is strictly for the Doctor: root index.html in _android_web already IS the Doctor Portal
  if (window.NHC_IS_MOBILE_APP && typeof window !== 'undefined' && window.location) {
    const p = window.location.pathname || '/';
    if (p !== '/' && p !== '/index.html' && !p.startsWith('/tracker')) {
      window.location.replace('/');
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

  // ---- Unified Printing, Sharing, Voice Dictation, Biometric Lock & Offline Queue (#4, #5, #8, #15) ----
  const getNativeBridge = () => (typeof window !== 'undefined' && (window.NHCNativeBridge || window.NHCAndroidBridge)) || null;

  window.nhcHaptic = function (style) {
    try {
      const nb = getNativeBridge();
      if (nb && typeof nb.haptic === 'function') {
        nb.haptic(style || 'light');
      }
    } catch (_) {}
  };

  window.nhcPrintHtml = function (html, jobName) {
    const nb = getNativeBridge();
    if (nb && typeof nb.printHtml === 'function') {
      nb.printHtml(html, jobName || 'Noble_Clinic_Document');
      return true;
    }
    const w = window.open('', '_blank', 'width=860,height=900');
    if (!w) return false;
    w.document.open();
    w.document.write(html);
    w.document.close();
    setTimeout(() => { try { w.focus(); w.print(); } catch (_) {} }, 250);
    return true;
  };

  window.nhcShareOrWhatsApp = function (text, phone, title) {
    const cleanPhone = String(phone || '').replace(/\D/g, '');
    if (cleanPhone.length >= 10) {
      const fullPhone = cleanPhone.length === 10 ? '91' + cleanPhone : cleanPhone;
      const waUrl = 'https://wa.me/' + fullPhone + '?text=' + encodeURIComponent(text || '');
      const nb = getNativeBridge();
      if (nb && typeof nb.openExternalUrl === 'function') {
        nb.openExternalUrl(waUrl);
      } else {
        window.open(waUrl, '_blank', 'noopener');
      }
      return;
    }
    const nb = getNativeBridge();
    if (nb && typeof nb.shareText === 'function') {
      nb.shareText(title || 'Noble Homoeopathy Clinic', text || '');
    } else if (navigator.share) {
      navigator.share({ title: title || 'Noble Homoeopathy Clinic', text: text || '' }).catch(() => {});
    } else if (navigator.clipboard) {
      navigator.clipboard.writeText(text || '').catch(() => {});
    }
  };

  window.__nhcVoiceCallbacks = window.__nhcVoiceCallbacks || {};
  window.__nhcOnVoiceResult = function (targetId, text) {
    const cb = window.__nhcVoiceCallbacks[targetId];
    delete window.__nhcVoiceCallbacks[targetId];
    if (typeof cb === 'function') cb(text || '');
  };

  window.nhcStartVoice = function (targetId, onResult, onStatus) {
    const nb = getNativeBridge();
    if (nb && typeof nb.startVoiceDictation === 'function') {
      window.__nhcVoiceCallbacks[targetId] = function (text) {
        if (text === '__UNAVAILABLE__') {
          if (onStatus) onStatus('Voice dictation service unavailable on this device.', true);
          return;
        }
        if (text && onResult) onResult(text);
      };
      if (onStatus) onStatus('Listening...', false);
      nb.startVoiceDictation(targetId);
      return true;
    }
    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (SpeechRec) {
      try {
        const rec = new SpeechRec();
        rec.lang = 'en-IN';
        rec.interimResults = false;
        rec.maxAlternatives = 1;
        rec.onresult = (ev) => {
          const spoken = ev?.results?.[0]?.[0]?.transcript || '';
          if (spoken && onResult) onResult(spoken);
        };
        rec.onerror = () => {
          if (onStatus) onStatus('Voice input could not capture audio.', true);
        };
        if (onStatus) onStatus('Listening...', false);
        rec.start();
        return true;
      } catch (_) {}
    }
    if (onStatus) onStatus('Voice dictation unavailable on this device/browser.', true);
    return false;
  };

  window.__nhcOnBiometricResult = function (successStr, message) {
    const cb = window.__nhcBioPending;
    window.__nhcBioPending = null;
    if (typeof cb === 'function') cb(successStr === 'true', message || '');
  };

  window.nhcBiometric = {
    isSupported: function () {
      try {
        const nb = getNativeBridge();
        if (nb && typeof nb.canUseBiometric === 'function') {
          return Boolean(nb.canUseBiometric());
        }
      } catch (_) {}
      return false;
    },
    isLockEnabled: function () {
      return window.nhcStorage.get('local', 'nhc_bio_lock_enabled') === '1';
    },
    setLockEnabled: function (val) {
      if (val) window.nhcStorage.set('local', 'nhc_bio_lock_enabled', '1');
      else window.nhcStorage.remove('local', 'nhc_bio_lock_enabled');
    },
    authenticate: function (title, subtitle) {
      return new Promise((resolve) => {
        const nb = getNativeBridge();
        if (nb && typeof nb.authenticateBiometric === 'function') {
          window.__nhcBioPending = (ok, msg) => resolve({ ok, message: msg });
          nb.authenticateBiometric(title || 'Unlock Noble Clinical OS', subtitle || 'Verify Face ID / Fingerprint / Passcode');
          return;
        }
        resolve({ ok: false, message: 'Biometric hardware not available here.' });
      });
    }
  };

  const OFFLINE_QUEUE_KEY = 'nhc_offline_write_queue_v1';
  window.nhcOfflineQueue = {
    list: function () {
      try {
        const arr = JSON.parse(window.nhcStorage.get('local', OFFLINE_QUEUE_KEY) || '[]');
        return Array.isArray(arr) ? arr : [];
      } catch (_) { return []; }
    },
    save: function (arr) {
      try {
        window.nhcStorage.set('local', OFFLINE_QUEUE_KEY, JSON.stringify(arr || []));
      } catch (_) {}
      window.dispatchEvent(new CustomEvent('nhc:offline-queue-changed', { detail: { count: (arr || []).length } }));
    },
    enqueue: function (item) {
      const q = this.list();
      const entry = Object.assign({
        qid: 'Q-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6),
        queuedAt: new Date().toISOString()
      }, item);
      // Deduplicate patient edits on same Patient ID so latest edit wins cleanly
      const filtered = entry.patientId
        ? q.filter(x => !(x.type === entry.type && x.patientId === entry.patientId))
        : q;
      filtered.push(entry);
      this.save(filtered);
      return entry;
    },
    flush: async function (getTokenFn, apiUrlFn) {
      const q = this.list();
      if (!q.length) return { flushed: 0, remaining: 0 };
      const token = typeof getTokenFn === 'function' ? getTokenFn() : '';
      if (!token) return { flushed: 0, remaining: q.length };

      const remaining = [];
      let flushed = 0;
      for (const item of q) {
        try {
          const url = typeof apiUrlFn === 'function' ? apiUrlFn(item.endpoint) : item.endpoint;
          const res = await window.nhcSafeFetch(url, {
            method: item.method || 'POST',
            headers: {
              'Content-Type': 'application/json',
              'Authorization': 'Bearer ' + token
            },
            body: JSON.stringify(item.payload)
          }, 15000);
          if (res.ok) {
            flushed++;
          } else if (res.status >= 400 && res.status < 500 && res.status !== 408 && res.status !== 429) {
            // Permanent validation error (e.g. duplicate): drop to avoid infinite loop
            flushed++;
          } else {
            remaining.push(item);
          }
        } catch (_) {
          remaining.push(item);
        }
      }
      this.save(remaining);
      return { flushed, remaining: remaining.length };
    }
  };

  if (typeof window !== 'undefined') {
    window.addEventListener('online', function () {
      window.dispatchEvent(new CustomEvent('nhc:network-online'));
    });
  }

  // ---- Over-The-Air Self-Hosted Bundle Updater (CapacitorUpdater 9) ----
  function parseCoreSemver(raw) {
    const clean = String(raw || '').split(/[+-]/)[0].trim();
    const parts = clean.split('.').map((n) => parseInt(n, 10));
    if (parts.length < 3 || parts.some(Number.isNaN)) return null;
    return [parts[0], parts[1], parts[2]];
  }

  function compareCoreSemver(a, b) {
    const pa = parseCoreSemver(a);
    const pb = parseCoreSemver(b);
    if (!pa || !pb) return 0;
    for (let i = 0; i < 3; i++) {
      if (pa[i] > pb[i]) return 1;
      if (pa[i] < pb[i]) return -1;
    }
    return 0;
  }

  let otaCheckInFlight = null;
  window.nhcUpdater = {
    VERSION_URL: REMOTE_API_ORIGIN + '/ota/version.json',
    parseCoreSemver: parseCoreSemver,
    compareCoreSemver: compareCoreSemver,
    getBuiltinVersion: function () {
      const meta = typeof document !== 'undefined' ? document.querySelector('meta[name="nhc-builtin-ota"]') : null;
      return (meta && meta.getAttribute('content')) || 'builtin';
    },
    getPlugin: function () {
      return (typeof window !== 'undefined' && window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.CapacitorUpdater) || null;
    },
    getStatus: async function () {
      const builtin = this.getBuiltinVersion();
      const plugin = this.getPlugin();
      if (!plugin || !window.NHC_IS_MOBILE_APP) {
        return { supported: false, builtinVersion: builtin, activeVersion: builtin };
      }
      try {
        const cur = await plugin.current();
        const active = (cur && cur.bundle && cur.bundle.version && cur.bundle.version !== 'builtin')
          ? cur.bundle.version
          : builtin;
        return {
          supported: true,
          builtinVersion: builtin,
          activeVersion: active,
          nativeVersion: (cur && cur.native) || (builtin.split('+')[0] || '2.2.0')
        };
      } catch (_) {
        return { supported: true, builtinVersion: builtin, activeVersion: builtin, nativeVersion: builtin.split('+')[0] || '2.2.0' };
      }
    },
    checkAndUpdate: async function (opts) {
      const manual = Boolean(opts && opts.manual);
      if (otaCheckInFlight) return otaCheckInFlight;

      const run = async () => {
        const plugin = this.getPlugin();
        const info = await this.getStatus();
        if (!plugin || !info.supported) {
          return { status: 'unsupported', message: 'Live OTA updates run inside the installed Android/iOS app.' };
        }
        if (typeof navigator !== 'undefined' && navigator.onLine === false) {
          return { status: 'offline', message: 'Offline — using local clinic bundle.' };
        }

        let remote;
        try {
          const res = await window.nhcSafeFetch(this.VERSION_URL + '?t=' + Date.now(), { cache: 'no-store' }, 9000);
          if (!res.ok) throw new Error('HTTP ' + res.status);
          remote = await res.json();
        } catch (err) {
          return {
            status: 'error',
            message: manual ? 'Unable to check for updates. Check internet connection.' : ''
          };
        }

        if (!remote || !remote.version || !remote.url || !String(remote.url).startsWith(REMOTE_API_ORIGIN + '/ota/')) {
          return { status: 'error', message: manual ? 'Invalid update manifest received.' : '' };
        }

        const nativeVer = info.nativeVersion || '2.2.0';
        if (remote.minNativeVersion && compareCoreSemver(nativeVer, remote.minNativeVersion) < 0) {
          return {
            status: 'native-required',
            remoteVersion: remote.version,
            minNativeVersion: remote.minNativeVersion,
            message: 'A newer Android/iOS native installer (v' + remote.minNativeVersion + ') is required for this update.'
          };
        }
        if (compareCoreSemver(remote.version, nativeVer) < 0) {
          return { status: 'up-to-date', version: info.activeVersion };
        }
        if (remote.version === info.activeVersion || (remote.webHash && info.activeVersion.endsWith('+' + remote.webHash))) {
          return { status: 'up-to-date', version: info.activeVersion };
        }

        try {
          const bundle = await plugin.download({
            url: remote.url,
            version: remote.version,
            checksum: remote.checksum || undefined
          });
          if (bundle && bundle.id) {
            await plugin.next({ id: bundle.id });
            window.dispatchEvent(new CustomEvent('nhc:ota-ready', {
              detail: { version: remote.version, bundleId: bundle.id }
            }));
            return { status: 'ready', version: remote.version, bundleId: bundle.id };
          }
          return { status: 'error', message: manual ? 'Download did not return a valid bundle.' : '' };
        } catch (dlErr) {
          return {
            status: 'error',
            message: manual ? ('Update download failed: ' + (dlErr && dlErr.message ? dlErr.message : 'Network error')) : ''
          };
        }
      };

      otaCheckInFlight = run().finally(() => { otaCheckInFlight = null; });
      return otaCheckInFlight;
    },
    applyUpdateNow: async function (bundleId) {
      const plugin = this.getPlugin();
      if (!plugin || !bundleId) return false;
      await plugin.set({ id: bundleId });
      return true;
    }
  };

  function initCapacitorEnhancements() {
    if (typeof window === 'undefined' || !window.Capacitor || !window.Capacitor.Plugins) return;
    const plugins = window.Capacitor.Plugins;

    // Must be called immediately on startup so CapacitorUpdater commits active OTA bundles
    if (plugins.CapacitorUpdater && typeof plugins.CapacitorUpdater.notifyAppReady === 'function') {
      try {
        plugins.CapacitorUpdater.notifyAppReady().catch(() => {});
      } catch (_) {}
      setTimeout(() => {
        if (window.nhcUpdater) {
          window.nhcUpdater.checkAndUpdate({ manual: false }).catch(() => {});
        }
      }, 4500);
    }

    if (plugins.StatusBar) {
      try {
        const platform = typeof window.Capacitor.getPlatform === 'function' ? window.Capacitor.getPlatform() : '';
        if (platform === 'android' && typeof plugins.StatusBar.setBackgroundColor === 'function') {
          plugins.StatusBar.setBackgroundColor({ color: '#f4f8fc' }).catch(() => {});
        }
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
