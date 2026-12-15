/**
 * Noble Homoeopathy Clinic — Dedicated Material Android App Shell & Quick Switcher
 * Activates when running inside Capacitor Android WebView or when previewed via ?app=1
 */
(function () {
  'use strict';

  function detectAndroidAppMode() {
    if (typeof window === 'undefined') return false;
    try {
      const qs = new URLSearchParams(window.location.search);
      if (qs.get('app') === '1') {
        sessionStorage.setItem('nhc_app_preview', '1');
        return true;
      }
      if (qs.get('app') === '0') {
        sessionStorage.removeItem('nhc_app_preview');
        return false;
      }
      if (sessionStorage.getItem('nhc_app_preview') === '1') return true;
    } catch (e) {}
    return Boolean(window.NHC_IS_MOBILE_APP);
  }

  const IS_APP_UI = detectAndroidAppMode();
  window.NHC_APP_UI = IS_APP_UI;

  // Material Dialog & Toast Engine (also usable on desktop web as cleaner fallback)
  let toastTimer = null;
  function ensureToastEl() {
    let el = document.getElementById('nhc-snackbar');
    if (!el) {
      el = document.createElement('div');
      el.id = 'nhc-snackbar';
      el.className = 'nhc-snackbar';
      el.setAttribute('role', 'status');
      el.setAttribute('aria-live', 'polite');
      document.body.appendChild(el);
    }
    return el;
  }

  function showToast(message, type = 'info') {
    if (!document.body) return;
    const el = ensureToastEl();
    el.textContent = String(message || '');
    el.className = `nhc-snackbar nhc-snackbar--${type} active`;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      el.classList.remove('active');
    }, 3400);
  }

  function showDialog({ title = 'Notice', message = '', confirmText = 'OK', cancelText = null, danger = false }) {
    return new Promise((resolve) => {
      let overlay = document.getElementById('nhc-material-dialog');
      if (!overlay) {
        overlay = document.createElement('div');
        overlay.id = 'nhc-material-dialog';
        overlay.className = 'nhc-dialog-overlay';
        overlay.innerHTML = `
          <div class="nhc-dialog-card" role="dialog" aria-modal="true">
            <h3 class="nhc-dialog-title"></h3>
            <p class="nhc-dialog-msg"></p>
            <div class="nhc-dialog-actions">
              <button type="button" class="nhc-dialog-btn nhc-dialog-cancel"></button>
              <button type="button" class="nhc-dialog-btn nhc-dialog-ok"></button>
            </div>
          </div>
        `;
        document.body.appendChild(overlay);
      }

      const titleEl = overlay.querySelector('.nhc-dialog-title');
      const msgEl = overlay.querySelector('.nhc-dialog-msg');
      const cancelBtn = overlay.querySelector('.nhc-dialog-cancel');
      const okBtn = overlay.querySelector('.nhc-dialog-ok');

      titleEl.textContent = title;
      msgEl.textContent = message;
      okBtn.textContent = confirmText;
      okBtn.className = `nhc-dialog-btn nhc-dialog-ok ${danger ? 'is-danger' : 'is-primary'}`;

      if (cancelText) {
        cancelBtn.style.display = 'inline-flex';
        cancelBtn.textContent = cancelText;
      } else {
        cancelBtn.style.display = 'none';
      }

      const finish = (val) => {
        overlay.classList.remove('active');
        cancelBtn.onclick = null;
        okBtn.onclick = null;
        overlay.onclick = null;
        resolve(val);
      };

      cancelBtn.onclick = () => finish(false);
      okBtn.onclick = () => finish(true);
      overlay.onclick = (e) => {
        if (e.target === overlay) finish(cancelText ? false : true);
      };

      overlay.classList.add('active');
    });
  }

  window.NHC_UI = {
    toast: showToast,
    alert: (message, title = 'Noble Homoeopathy') => showDialog({ title, message, confirmText: 'OK', cancelText: null }),
    confirm: (message, opts = {}) => showDialog({
      title: opts.title || 'Please Confirm',
      message,
      confirmText: opts.confirmText || 'Confirm',
      cancelText: opts.cancelText || 'Cancel',
      danger: Boolean(opts.danger)
    })
  };

  if (!IS_APP_UI) return;

  // Enable Android UI immediately on root & body
  document.documentElement.classList.add('nhc-android-root');

  function getActiveTabKey() {
    const p = window.location.pathname;
    if (p.startsWith('/diet-plans')) return 'diet';
    if (p.startsWith('/feedback')) return 'feedback';
    if (p.startsWith('/tracker')) return 'tracker';
    return 'home';
  }

  function getScreenMeta(tabKey) {
    const map = {
      home: { title: 'Noble Homoeopathy', subtitle: 'Chennai • Holistic Care' },
      diet: { title: 'Diet & Lifestyle Guide', subtitle: 'Hypertension • EN + தமிழ்' },
      feedback: { title: 'Patient Feedback', subtitle: 'Share Your Experience' },
      tracker: { title: 'Clinic Tracker', subtitle: 'Patients • Stock • Outcomes' }
    };
    return map[tabKey] || map.home;
  }

  function navigateToRoute(targetUrl) {
    closeQuickSwitcher();
    if (!targetUrl) return;

    if (/^https?:\/\//i.test(targetUrl)) {
      if (window.NHCAndroidBridge && typeof window.NHCAndroidBridge.openExternalUrl === 'function') {
        window.NHCAndroidBridge.openExternalUrl(targetUrl);
      } else {
        window.open(targetUrl, '_blank', 'noopener');
      }
      return;
    }

    // If switching inside /tracker/ to a specific tracker sub-tab, switch without reload
    if (targetUrl.startsWith('/tracker/?tab=') && getActiveTabKey() === 'tracker' && typeof window.switchNav === 'function') {
      const tab = targetUrl.split('tab=')[1];
      const hasToken = sessionStorage.getItem('trackerAuth') || localStorage.getItem('trackerAuthPersistent');
      if (hasToken) {
        window.switchNav(tab);
        return;
      }
    }

    // Smooth in-page hash jumps on Home
    if (targetUrl.startsWith('/#') && getActiveTabKey() === 'home') {
      const targetEl = document.querySelector(targetUrl.slice(1));
      if (targetEl) {
        targetEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
        return;
      }
    }

    window.location.href = targetUrl;
  }

  function openQuickSwitcher() {
    const sheet = document.getElementById('nhc-quick-switcher');
    if (sheet) sheet.classList.add('active');
  }

  function closeQuickSwitcher() {
    const sheet = document.getElementById('nhc-quick-switcher');
    if (sheet) sheet.classList.remove('active');
  }

  const SVG_PATHS = {
    grid: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
    home: '<path d="M3 10.5L12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/><path d="M12 7.5v4M10 9.5h4"/>',
    heart: '<path d="M3 12h4l2.5-5 4 10 2.5-5H21"/><path d="M12 21s-7-4.5-9-9.5C1.5 7.5 4.5 4 8.5 4c2 0 3.5 1 3.5 1s1.5-1 3.5-1c4 0 7 3.5 5.5 7.5-2 5-9 9.5-9 9.5z"/>',
    chat: '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/><circle cx="8" cy="10" r="1"/><circle cx="12" cy="10" r="1"/><circle cx="16" cy="10" r="1"/>',
    doctor: '<circle cx="12" cy="7" r="4"/><path d="M5.5 21a6.5 6.5 0 0 1 13 0"/><path d="M16 14v3a2 2 0 0 0 4 0v-2"/>',
    whatsapp: '<path d="M21 11.5a8.5 8.5 0 0 1-12.5 7.5L3 20l1.1-5.2A8.5 8.5 0 1 1 21 11.5z"/><path d="M9.5 8.8c.2-.5.5-.5.8-.5h.5c.2 0 .4.1.5.4l.7 1.6c.1.2 0 .4-.1.6l-.4.5c-.1.1-.2.3-.1.5.4.7 1 1.4 1.8 1.9.2.1.4.1.5-.1l.6-.7c.2-.2.4-.2.6-.1l1.5.7c.3.1.4.3.4.5 0 .6-.4 1.3-1 1.6-.6.3-1.4.3-2.5-.1-1.9-.7-3.8-2.6-4.5-4.5-.4-1.1-.3-1.9.1-2.5z"/>',
    calendar: '<rect x="3" y="4" width="18" height="17" rx="2"/><path d="M16 2v4M8 2v4M3 10h18M9 15l2 2 4-4"/>',
    phone: '<path d="M22 16.9v3a2 2 0 0 1-2.2 2A19.8 19.8 0 0 1 3.1 5.2 2 2 0 0 1 5.1 3h3a2 2 0 0 1 2 1.7c.1.9.4 1.8.7 2.6a2 2 0 0 1-.4 2.1L9.2 10.6a16 16 0 0 0 4.2 4.2l1.2-1.2a2 2 0 0 1 2.1-.4c.8.3 1.7.6 2.6.7a2 2 0 0 1 1.7 2z"/>',
    pin: '<path d="M12 21s-6-5.3-6-10a6 6 0 1 1 12 0c0 4.7-6 10-6 10z"/><circle cx="12" cy="11" r="2.2"/>',
    steth: '<path d="M4.5 4v5a4.5 4.5 0 0 0 9 0V4"/><path d="M9 14v3a4 4 0 0 0 8 0v-2"/><circle cx="18" cy="13" r="2"/>',
    star: '<polygon points="12 2 15.1 8.3 22 9.3 17 14.1 18.2 21 12 17.7 5.8 21 7 14.1 2 9.3 8.9 8.3 12 2"/>',
    table: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 10h18M9 4v16"/>',
    userPlus: '<circle cx="9" cy="7" r="4"/><path d="M2 21a7 7 0 0 1 14 0"/><path d="M19 8v6M16 11h6"/>',
    pill: '<path d="M10.5 20.5a4.95 4.95 0 0 1-7-7l10-10a4.95 4.95 0 0 1 7 7z"/><path d="M8.5 8.5l7 7"/>',
    pulse: '<path d="M22 12h-4l-3 7-4-14-3 7H2"/>',
    chart: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
    tools: '<path d="M14.7 6.3a4 4 0 0 0-5.4 5.4l-6 6a1.5 1.5 0 0 0 2.1 2.1l6-6a4 4 0 0 0 5.4-5.4l-2.3 2.3-2.1-2.1z"/>',
    images: '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="8.5" cy="9.5" r="1.5"/><path d="M21 15l-5-5L5 20"/>'
  };

  function iconSvg(name, color, size) {
    const d = SVG_PATHS[name] || SVG_PATHS.grid;
    const sz = size || 20;
    const stroke = color || 'currentColor';
    return `<svg viewBox="0 0 24 24" width="${sz}" height="${sz}" fill="none" stroke="${stroke}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
  }

  function buildAppChrome() {
    document.body.classList.add('nhc-android-app');
    const activeTab = getActiveTabKey();
    const meta = getScreenMeta(activeTab);

    // 1. Material Top App Bar
    const topbar = document.createElement('header');
    topbar.id = 'nhc-app-topbar';
    topbar.className = 'nhc-app-topbar';
    const currentLang = (localStorage.getItem('nhc_lang') || 'en').toUpperCase();
    const langLabel = currentLang === 'TA' ? 'தமிழ்' : currentLang === 'HI' ? 'हिंदी' : 'EN';
    const showLangBtn = typeof window.switchLanguage === 'function' || activeTab === 'home' || activeTab === 'diet' || activeTab === 'tracker';

    topbar.innerHTML = `
      <button type="button" class="nhc-topbar-icon-btn" id="nhc-btn-switcher" aria-label="Switch feature or section" title="Switch Anywhere">
        ${iconSvg('grid', '#ffffff', 20)}
      </button>
      <div class="nhc-topbar-brand">
        <img src="/images/logo.png" alt="Logo" width="30" height="30">
        <div class="nhc-topbar-titles">
          <div class="nhc-topbar-title">${meta.title}</div>
          <div class="nhc-topbar-subtitle">${meta.subtitle}</div>
        </div>
      </div>
      <div class="nhc-topbar-actions">
        ${showLangBtn ? `<button type="button" class="nhc-topbar-lang-btn" id="nhc-btn-cycle-lang" aria-label="Switch language">${langLabel}</button>` : ''}
        <a href="https://wa.me/916383095276?text=Hello%20Dr.%20Kokhila%2C%20I%20would%20like%20assistance." class="nhc-topbar-icon-btn nhc-topbar-wa" aria-label="WhatsApp Clinic">
          ${iconSvg('whatsapp', '#4ade80', 20)}
        </a>
      </div>
    `;
    document.body.prepend(topbar);

    // 2. Fixed 4-Tab Material Bottom Navigation Bar
    const bottomNav = document.createElement('nav');
    bottomNav.id = 'nhc-app-bottom-nav';
    bottomNav.className = 'nhc-app-bottom-nav';
    bottomNav.setAttribute('aria-label', 'App Bottom Navigation');
    bottomNav.innerHTML = `
      <a href="/" class="nhc-bnav-item ${activeTab === 'home' ? 'active' : ''}" data-app-route="/">
        <span class="nhc-bnav-pill">${iconSvg('home', 'currentColor', 20)}</span>
        <span class="nhc-bnav-label">Home</span>
      </a>
      <a href="/diet-plans/" class="nhc-bnav-item ${activeTab === 'diet' ? 'active' : ''}" data-app-route="/diet-plans/">
        <span class="nhc-bnav-pill">${iconSvg('heart', 'currentColor', 20)}</span>
        <span class="nhc-bnav-label">Diet Guide</span>
      </a>
      <a href="/feedback/" class="nhc-bnav-item ${activeTab === 'feedback' ? 'active' : ''}" data-app-route="/feedback/">
        <span class="nhc-bnav-pill">${iconSvg('chat', 'currentColor', 20)}</span>
        <span class="nhc-bnav-label">Feedback</span>
      </a>
      <a href="/tracker/" class="nhc-bnav-item ${activeTab === 'tracker' ? 'active' : ''}" data-app-route="/tracker/">
        <span class="nhc-bnav-pill">${iconSvg('doctor', 'currentColor', 20)}</span>
        <span class="nhc-bnav-label">Tracker</span>
      </a>
    `;
    document.body.appendChild(bottomNav);

    // 3. Global 1-Tap Quick Switcher Bottom Sheet
    const sheet = document.createElement('div');
    sheet.id = 'nhc-quick-switcher';
    sheet.className = 'nhc-sheet-overlay';
    sheet.innerHTML = `
      <div class="nhc-sheet-card" role="dialog" aria-modal="true" aria-label="Quick Switcher">
        <div class="nhc-sheet-handle"></div>
        <div class="nhc-sheet-header">
          <div>
            <h3>Quick Switch</h3>
            <p>Jump to any patient or clinic tracker feature</p>
          </div>
          <button type="button" class="nhc-sheet-close" id="nhc-close-switcher" aria-label="Close switcher">&times;</button>
        </div>

        <div class="nhc-switcher-group-title">Patient &amp; Clinic</div>
        <div class="nhc-switcher-grid">
          <button type="button" class="nhc-switch-tile" data-jump="/">
            ${iconSvg('home', '#0284c7', 19)}
            <span>Home</span>
          </button>
          <button type="button" class="nhc-switch-tile" data-jump="/diet-plans/">
            ${iconSvg('heart', '#e11d48', 19)}
            <span>Diet Guide ₹39</span>
          </button>
          <button type="button" class="nhc-switch-tile" data-jump="/feedback/">
            ${iconSvg('chat', '#16a34a', 19)}
            <span>Feedback</span>
          </button>
          <button type="button" class="nhc-switch-tile" data-jump="https://docs.google.com/forms/d/e/1FAIpQLSdVacNJLa1TwCOuJze7YOCO2QAMKVA2A94GMGQOnyoaHg0okA/viewform?usp=sf_link">
            ${iconSvg('calendar', '#7c3aed', 19)}
            <span>Book Consult</span>
          </button>
          <button type="button" class="nhc-switch-tile" data-jump="/#treatments">
            ${iconSvg('steth', '#0ea5e9', 19)}
            <span>Treatments</span>
          </button>
          <button type="button" class="nhc-switch-tile" data-jump="/#doctor">
            ${iconSvg('doctor', '#0f766e', 19)}
            <span>Dr. Kokhila</span>
          </button>
          <button type="button" class="nhc-switch-tile" data-jump="/#reviews">
            ${iconSvg('star', '#d97706', 19)}
            <span>Reviews</span>
          </button>
          <button type="button" class="nhc-switch-tile" data-jump="https://www.google.com/maps/place/Noble+Homeopathy+Clinic/@12.8128882,80.2232313,17z">
            ${iconSvg('pin', '#dc2626', 19)}
            <span>Directions</span>
          </button>
        </div>

        <div class="nhc-switcher-group-title" style="margin-top:16px;">Doctor Tracker &amp; Inventory Portal</div>
        <div class="nhc-switcher-grid">
          <button type="button" class="nhc-switch-tile" data-jump="/tracker/?tab=db">
            ${iconSvg('table', '#0284c7', 19)}
            <span>Patients DB</span>
          </button>
          <button type="button" class="nhc-switch-tile" data-jump="/tracker/?tab=add">
            ${iconSvg('userPlus', '#16a34a', 19)}
            <span>+ New Patient</span>
          </button>
          <button type="button" class="nhc-switch-tile" data-jump="/tracker/?tab=medicines">
            ${iconSvg('pill', '#7c3aed', 19)}
            <span>Medicines</span>
          </button>
          <button type="button" class="nhc-switch-tile" data-jump="/tracker/?tab=feedback-status">
            ${iconSvg('pulse', '#be185d', 19)}
            <span>Outcomes</span>
          </button>
          <button type="button" class="nhc-switch-tile" data-jump="/tracker/?tab=stats">
            ${iconSvg('chart', '#d97706', 19)}
            <span>Clinical Stats</span>
          </button>
          <button type="button" class="nhc-switch-tile" data-jump="/tracker/?tab=analytics">
            ${iconSvg('tools', '#475569', 19)}
            <span>Tools &amp; Reports</span>
          </button>
        </div>
      </div>
    `;
    document.body.appendChild(sheet);

    // Events
    document.getElementById('nhc-btn-switcher').onclick = openQuickSwitcher;
    document.getElementById('nhc-close-switcher').onclick = closeQuickSwitcher;
    sheet.onclick = (e) => {
      if (e.target === sheet) closeQuickSwitcher();
    };
    sheet.querySelectorAll('[data-jump]').forEach((btn) => {
      btn.onclick = () => navigateToRoute(btn.getAttribute('data-jump'));
    });

    const langBtn = document.getElementById('nhc-btn-cycle-lang');
    if (langBtn) {
      langBtn.onclick = () => {
        const order = ['en', 'ta', 'hi'];
        const cur = localStorage.getItem('nhc_lang') || 'en';
        const next = order[(order.indexOf(cur) + 1) % order.length];
        if (typeof window.switchLanguage === 'function') {
          window.switchLanguage(next);
        } else {
          localStorage.setItem('nhc_lang', next);
        }
        langBtn.textContent = next === 'ta' ? 'தமிழ்' : next === 'hi' ? 'हिंदी' : 'EN';
        showToast(`Language: ${next === 'ta' ? 'தமிழ்' : next === 'hi' ? 'हिंदी' : 'English'}`, 'info');
      };
    }

    // 4. Home-specific native cards (2x2 Quick Actions + Lightweight Clinic Directions replacing iframe bloat)
    if (activeTab === 'home') {
      enhanceHomeForAndroid();
    }
  }

  function enhanceHomeForAndroid() {
    const main = document.getElementById('main');
    if (!main || document.getElementById('nhc-android-home-actions')) return;

    const actionsCard = document.createElement('section');
    actionsCard.id = 'nhc-android-home-actions';
    actionsCard.className = 'nhc-android-quick-panel';
    actionsCard.innerHTML = `
      <div class="nhc-app-status-row">
        <span class="nhc-live-pill"><span class="nhc-live-dot"></span> Mon–Sat &bull; 10 AM – 8 PM</span>
        <button type="button" class="nhc-portal-pill" id="nhc-home-portal-shortcut">
          ${iconSvg('doctor', '#ffffff', 14)} Doctor Portal
        </button>
      </div>

      <div class="nhc-action-grid-2x2">
        <a href="https://docs.google.com/forms/d/e/1FAIpQLSdVacNJLa1TwCOuJze7YOCO2QAMKVA2A94GMGQOnyoaHg0okA/viewform?usp=sf_link" target="_blank" rel="noopener" class="nhc-action-card is-blue">
          <span class="nhc-svg-badge">${iconSvg('calendar', '#0284c7', 18)}</span>
          <div>
            <strong>Book Consult</strong>
            <span>First visit &amp; follow-ups</span>
          </div>
        </a>
        <a href="tel:+916383095276" class="nhc-action-card is-teal">
          <span class="nhc-svg-badge">${iconSvg('phone', '#15803d', 18)}</span>
          <div>
            <strong>Call Clinic</strong>
            <span>+91 63830 95276</span>
          </div>
        </a>
        <a href="/diet-plans/" class="nhc-action-card is-amber">
          <span class="nhc-svg-badge">${iconSvg('heart', '#b45309', 18)}</span>
          <div>
            <strong>Diet Guide ₹39</strong>
            <span>Hypertension EN + தமிழ்</span>
          </div>
        </a>
        <a href="https://www.google.com/maps/place/Noble+Homeopathy+Clinic/@12.8128882,80.2232313,17z" target="_blank" rel="noopener" class="nhc-action-card is-rose">
          <span class="nhc-svg-badge">${iconSvg('pin', '#be123c', 18)}</span>
          <div>
            <strong>Directions</strong>
            <span>Padur, OMR Chennai</span>
          </div>
        </a>
      </div>

      <div class="nhc-home-jump-strip">
        <a href="#treatments">${iconSvg('steth', '#0284c7', 14)} Treatments</a>
        <a href="#doctor">${iconSvg('doctor', '#0f766e', 14)} Dr. Kokhila</a>
        <a href="#reviews">${iconSvg('star', '#d97706', 14)} Reviews</a>
        <a href="#gallery">${iconSvg('images', '#7c3aed', 14)} Gallery</a>
        <a href="/feedback/">${iconSvg('chat', '#16a34a', 14)} Feedback</a>
      </div>
    `;
    main.prepend(actionsCard);

    const portalBtn = document.getElementById('nhc-home-portal-shortcut');
    if (portalBtn) {
      portalBtn.onclick = () => navigateToRoute('/tracker/');
    }

    // Add direct Directions button card inside Reviews box instead of slow web iframe
    const mapsBox = document.querySelector('.google-reviews-box');
    if (mapsBox && !mapsBox.querySelector('.nhc-maps-direct-btn')) {
      const dirBtn = document.createElement('a');
      dirBtn.href = 'https://www.google.com/maps/place/Noble+Homeopathy+Clinic/@12.8128882,80.2232313,17z';
      dirBtn.target = '_blank';
      dirBtn.rel = 'noopener';
      dirBtn.className = 'btn btn-primary nhc-maps-direct-btn';
      dirBtn.innerHTML = '<i class="fas fa-directions"></i> Open Clinic Location in Google Maps';
      mapsBox.appendChild(dirBtn);
    }
  }

  window.NHC_OPEN_QUICK_SWITCHER = openQuickSwitcher;
  window.NHC_NAVIGATE = navigateToRoute;

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', buildAppChrome);
  } else {
    buildAppChrome();
  }
})();
