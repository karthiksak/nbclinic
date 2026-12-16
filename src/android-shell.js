/**
 * Noble Homoeopathy Clinic — Doctor-Only Android App Shell & Dialog Engine
 * Runs ONLY inside the Android APK WebView or when previewed with ?app=1 on /tracker/.
 */
(function () {
  'use strict';

  const params = new URLSearchParams(window.location.search);
  if (params.get('app') === '1') {
    sessionStorage.setItem('nhc_app_preview', '1');
  } else if (params.get('app') === '0') {
    sessionStorage.removeItem('nhc_app_preview');
  }

  const IS_APP_UI = Boolean(window.NHC_IS_MOBILE_APP) || sessionStorage.getItem('nhc_app_preview') === '1';

  // Ensure native Android APK is strictly Doctor-only (never expose customer site)
  if (window.NHC_IS_MOBILE_APP && !window.location.pathname.startsWith('/tracker')) {
    window.location.replace('/tracker/');
    return;
  }

  // ---- Material Snackbar & Alert/Confirm Dialog (available everywhere) ----
  let toastTimer = null;
  function ensureToast() {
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

  function showToast(message, type) {
    const el = ensureToast();
    el.textContent = String(message || '');
    el.className = 'nhc-snackbar active' + (type ? ' nhc-snackbar--' + type : '');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      el.classList.remove('active');
    }, 3200);
  }

  function showDialog(opts) {
    return new Promise((resolve) => {
      let overlay = document.getElementById('nhc-material-dialog');
      if (!overlay) {
        overlay = document.createElement('div');
        overlay.id = 'nhc-material-dialog';
        overlay.className = 'nhc-dialog-overlay';
        overlay.innerHTML = `
          <div class="nhc-dialog-card" role="dialog" aria-modal="true">
            <h4 class="nhc-dialog-title"></h4>
            <p class="nhc-dialog-msg"></p>
            <div class="nhc-dialog-actions">
              <button type="button" class="nhc-dialog-btn nhc-dialog-cancel"></button>
              <button type="button" class="nhc-dialog-btn nhc-dialog-ok"></button>
            </div>
          </div>`;
        document.body.appendChild(overlay);
      }

      const titleEl = overlay.querySelector('.nhc-dialog-title');
      const msgEl = overlay.querySelector('.nhc-dialog-msg');
      const cancelBtn = overlay.querySelector('.nhc-dialog-cancel');
      const okBtn = overlay.querySelector('.nhc-dialog-ok');

      titleEl.textContent = opts.title || 'Clinic Tracker';
      msgEl.textContent = opts.message || '';
      okBtn.textContent = opts.confirmText || 'OK';
      okBtn.className = 'nhc-dialog-btn nhc-dialog-ok ' + (opts.danger ? 'is-danger' : 'is-primary');

      if (opts.cancelText === null) {
        cancelBtn.style.display = 'none';
      } else {
        cancelBtn.style.display = 'inline-flex';
        cancelBtn.textContent = opts.cancelText || 'Cancel';
      }

      const cleanup = (result) => {
        overlay.classList.remove('active');
        okBtn.onclick = null;
        cancelBtn.onclick = null;
        overlay.onclick = null;
        resolve(result);
      };

      okBtn.onclick = () => cleanup(true);
      cancelBtn.onclick = () => cleanup(false);
      overlay.onclick = (e) => {
        if (e.target === overlay) cleanup(opts.cancelText === null);
      };

      overlay.classList.add('active');
    });
  }

  window.NHC_UI = {
    toast: showToast,
    alert: (message, title = 'Doctor Portal') => showDialog({ title, message, confirmText: 'OK', cancelText: null }),
    confirm: (message, opts = {}) => showDialog({
      title: opts.title || 'Confirm Action',
      message,
      confirmText: opts.confirmText || 'Confirm',
      cancelText: opts.cancelText || 'Cancel',
      danger: Boolean(opts.danger)
    })
  };

  if (!IS_APP_UI || !window.location.pathname.startsWith('/tracker')) return;

  document.documentElement.classList.add('nhc-android-root');

  const SVG_ICONS = {
    patients: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 10h18M9 4v16"/>',
    addPatient: '<circle cx="9" cy="7" r="3.5"/><path d="M2 20a6.5 6.5 0 0 1 13 0"/><path d="M19 8v6M16 11h6"/>',
    medicines: '<path d="M10.5 20.5a4.95 4.95 0 0 1-7-7l10-10a4.95 4.95 0 0 1 7 7z"/><path d="M8.5 8.5l7 7"/>',
    outcomes: '<path d="M22 12h-4l-3 7-4-14-3 7H2"/>',
    more: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
    sync: '<path d="M21 12a9 9 0 0 1-15.4 6.4L3 16"/><path d="M3 21v-5h5"/><path d="M3 12a9 9 0 0 1 15.4-6.4L21 8"/><path d="M21 3v5h-5"/>',
    logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/>',
    chart: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
    mail: '<rect x="3" y="5" width="18" height="14" rx="2"/><polyline points="3 7 12 13 21 7"/>',
    wrench: '<path d="M14.7 6.3a4 4 0 0 0-5.4 5.4l-6 6a1.5 1.5 0 0 0 2.1 2.1l6-6a4 4 0 0 0 5.4-5.4l-2.3 2.3-2.1-2.1z"/>',
    sliders: '<line x1="4" y1="21" x2="4" y2="14"/><line x1="4" y1="10" x2="4" y2="3"/><line x1="12" y1="21" x2="12" y2="12"/><line x1="12" y1="8" x2="12" y2="3"/><line x1="20" y1="21" x2="20" y2="16"/><line x1="20" y1="12" x2="20" y2="3"/><line x1="2" y1="14" x2="6" y2="14"/><line x1="10" y1="8" x2="14" y2="8"/><line x1="18" y1="16" x2="22" y2="16"/>'
  };

  function iconSvg(name, color, size) {
    const d = SVG_ICONS[name] || SVG_ICONS.more;
    const sz = size || 20;
    const stroke = color || 'currentColor';
    return `<svg viewBox="0 0 24 24" width="${sz}" height="${sz}" fill="none" stroke="${stroke}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
  }

  const SCREEN_TITLES = {
    db: 'Patient Database',
    add: 'Register / Edit Patient',
    medicines: 'Medicine Stock',
    'feedback-status': 'Patient Outcomes',
    stats: 'Clinical Statistics',
    analytics: 'Reports & Tools'
  };

  function openMoreSheet() {
    const sheet = document.getElementById('nhc-doc-more-sheet');
    if (sheet) sheet.classList.add('active');
  }

  function closeMoreSheet() {
    const sheet = document.getElementById('nhc-doc-more-sheet');
    if (sheet) sheet.classList.remove('active');
  }

  function syncActiveTabUI(screenId) {
    const titleEl = document.getElementById('nhc-doc-topbar-title');
    if (titleEl) {
      titleEl.textContent = SCREEN_TITLES[screenId] || 'Doctor Portal';
    }

    const nav = document.getElementById('nhc-doc-bnav');
    if (!nav) return;
    nav.querySelectorAll('.nhc-doc-bnav-btn').forEach((btn) => {
      const target = btn.getAttribute('data-tab');
      const isMoreActive = target === 'more' && (screenId === 'stats' || screenId === 'analytics');
      btn.classList.toggle('active', target === screenId || isMoreActive);
    });
  }

  function enhanceLoginCard() {
    const header = document.querySelector('#login-view .tracker-header');
    if (!header || header.querySelector('.nhc-login-logo')) return;
    const badge = document.createElement('div');
    badge.className = 'nhc-login-logo';
    badge.innerHTML = `<img src="/images/logo.png" alt="Noble Homoeopathy Logo" width="60" height="60">`;
    header.prepend(badge);
    const oldIcon = header.querySelector('i.fa-user-md');
    if (oldIcon) oldIcon.style.display = 'none';
  }

  function setupCollapsibleFilters() {
    // 1. Patients DB collapsible filters
    const dbBar = document.querySelector('#screen-db .controls-bar');
    if (dbBar && !dbBar.dataset.nhcEnhanced) {
      dbBar.dataset.nhcEnhanced = '1';
      dbBar.classList.add('nhc-collapsible-bar');

      const searchItem = dbBar.querySelector('.filter-item');
      const row = document.createElement('div');
      row.className = 'nhc-search-toggle-row';
      if (searchItem) {
        searchItem.classList.add('nhc-search-grow');
        dbBar.insertBefore(row, searchItem);
        row.appendChild(searchItem);
      }
      const toggleBtn = document.createElement('button');
      toggleBtn.type = 'button';
      toggleBtn.id = 'nhc-db-filter-toggle';
      toggleBtn.className = 'nhc-filter-pill-btn';
      toggleBtn.innerHTML = `${iconSvg('sliders', 'currentColor', 16)} <span>Filters</span>`;
      toggleBtn.onclick = () => dbBar.classList.toggle('is-expanded');
      row.appendChild(toggleBtn);
    }

    // 2. Medicine Stock collapsible filters
    const medBar = document.querySelector('#screen-medicines .controls-bar');
    if (medBar && !medBar.dataset.nhcEnhanced) {
      medBar.dataset.nhcEnhanced = '1';
      medBar.classList.add('nhc-collapsible-bar');

      const searchItem = medBar.querySelector('.filter-item');
      const row = document.createElement('div');
      row.className = 'nhc-search-toggle-row';
      if (searchItem) {
        searchItem.classList.add('nhc-search-grow');
        medBar.insertBefore(row, searchItem);
        row.appendChild(searchItem);
      }
      const toggleBtn = document.createElement('button');
      toggleBtn.type = 'button';
      toggleBtn.id = 'nhc-med-filter-toggle';
      toggleBtn.className = 'nhc-filter-pill-btn';
      toggleBtn.innerHTML = `${iconSvg('sliders', 'currentColor', 16)} <span>Filters</span>`;
      toggleBtn.onclick = () => medBar.classList.toggle('is-expanded');
      row.appendChild(toggleBtn);
    }
  }

  function buildDoctorChrome() {
    document.body.classList.add('nhc-android-app');
    enhanceLoginCard();
    setupCollapsibleFilters();

    // 1. Single Doctor Top Bar (hidden on Login screen via body.nhc-doc-logged-in)
    if (!document.getElementById('nhc-doc-topbar')) {
      const topbar = document.createElement('header');
      topbar.id = 'nhc-doc-topbar';
      topbar.className = 'nhc-doc-topbar';
      topbar.innerHTML = `
        <div class="nhc-doc-brand">
          <img src="/images/logo.png" alt="Logo" width="32" height="32">
          <div class="nhc-doc-titles">
            <div class="nhc-doc-title" id="nhc-doc-topbar-title">Patient Database</div>
            <div class="nhc-doc-sub"><span class="nhc-doc-dot"></span> Dr. Kokhila</div>
          </div>
        </div>
        <div class="nhc-doc-actions">
          <button type="button" class="nhc-doc-icon-btn" id="nhc-doc-sync-btn" title="Sync Data" aria-label="Sync Data">
            ${iconSvg('sync', '#e2e8f0', 18)}
          </button>
          <button type="button" class="nhc-doc-logout-btn" id="nhc-doc-logout-btn" aria-label="Logout">
            ${iconSvg('logout', '#fecaca', 16)}
            <span>Logout</span>
          </button>
        </div>
      `;
      document.body.prepend(topbar);
    }

    // 2. Clean 5-Tab Doctor Bottom Bar (hidden on Login screen via body.nhc-doc-logged-in)
    if (!document.getElementById('nhc-doc-bnav')) {
      const bnav = document.createElement('nav');
      bnav.id = 'nhc-doc-bnav';
      bnav.className = 'nhc-doc-bnav';
      bnav.setAttribute('aria-label', 'Doctor Navigation');
      bnav.innerHTML = `
        <button type="button" class="nhc-doc-bnav-btn active" data-tab="db">
          <span class="nhc-doc-bnav-pill">${iconSvg('patients', 'currentColor', 20)}</span>
          <span class="nhc-doc-bnav-lbl">Patients</span>
        </button>
        <button type="button" class="nhc-doc-bnav-btn" data-tab="add">
          <span class="nhc-doc-bnav-pill">${iconSvg('addPatient', 'currentColor', 20)}</span>
          <span class="nhc-doc-bnav-lbl">+ Patient</span>
        </button>
        <button type="button" class="nhc-doc-bnav-btn" data-tab="medicines">
          <span class="nhc-doc-bnav-pill">${iconSvg('medicines', 'currentColor', 20)}</span>
          <span class="nhc-doc-bnav-lbl">Medicines</span>
        </button>
        <button type="button" class="nhc-doc-bnav-btn" data-tab="feedback-status">
          <span class="nhc-doc-bnav-pill">${iconSvg('outcomes', 'currentColor', 20)}</span>
          <span class="nhc-doc-bnav-lbl">Outcomes</span>
        </button>
        <button type="button" class="nhc-doc-bnav-btn" data-tab="more">
          <span class="nhc-doc-bnav-pill">${iconSvg('more', 'currentColor', 20)}</span>
          <span class="nhc-doc-bnav-lbl">More</span>
        </button>
      `;
      document.body.appendChild(bnav);

      bnav.querySelectorAll('.nhc-doc-bnav-btn').forEach((btn) => {
        btn.onclick = () => {
          const tab = btn.getAttribute('data-tab');
          if (tab === 'more') {
            openMoreSheet();
            return;
          }
          if (tab === 'add' && typeof window.resetFormForAdd === 'function') {
            window.resetFormForAdd();
          }
          if (typeof window.switchNav === 'function') {
            window.switchNav(tab);
          }
        };
      });
    }

    // 3. Doctor More Sheet (Clinical Stats, Email Reports, Repair DB, Analytics, Sync, Logout)
    if (!document.getElementById('nhc-doc-more-sheet')) {
      const sheet = document.createElement('div');
      sheet.id = 'nhc-doc-more-sheet';
      sheet.className = 'nhc-sheet-overlay';
      sheet.innerHTML = `
        <div class="nhc-sheet-card" role="dialog" aria-modal="true" aria-label="Doctor Tools">
          <div class="nhc-sheet-handle"></div>
          <div class="nhc-sheet-header">
            <div>
              <h3>More Doctor Features</h3>
              <p>Analytics, reports &amp; database tools</p>
            </div>
            <button type="button" class="nhc-sheet-close" id="nhc-close-more-sheet" aria-label="Close">&times;</button>
          </div>
          <div class="nhc-doc-sheet-list">
            <button type="button" class="nhc-doc-sheet-item" data-doc-action="stats">
              <span class="nhc-sheet-ico is-amber">${iconSvg('chart', '#d97706', 20)}</span>
              <div>
                <strong>Clinical Statistics</strong>
                <span>Patient counts, revenue, locations &amp; diagnoses</span>
              </div>
            </button>
            <button type="button" class="nhc-doc-sheet-item" data-doc-action="analytics">
              <span class="nhc-sheet-ico is-rose">${iconSvg('mail', '#be185d', 20)}</span>
              <div>
                <strong>Email Reports &amp; DB Repair</strong>
                <span>Send Weekly / Monthly reports &amp; repair CSV</span>
              </div>
            </button>
            <button type="button" class="nhc-doc-sheet-item" data-doc-action="sync">
              <span class="nhc-sheet-ico is-blue">${iconSvg('sync', '#0284c7', 20)}</span>
              <div>
                <strong>Sync Cloud Database</strong>
                <span>Refresh patients &amp; medicine stock now</span>
              </div>
            </button>
            <button type="button" class="nhc-doc-sheet-item" data-doc-action="logout">
              <span class="nhc-sheet-ico is-slate">${iconSvg('logout', '#dc2626', 20)}</span>
              <div>
                <strong>Lock / Sign Out Portal</strong>
                <span>Return to Doctor Login screen</span>
              </div>
            </button>
          </div>
        </div>
      `;
      document.body.appendChild(sheet);

      sheet.onclick = (e) => {
        if (e.target === sheet) closeMoreSheet();
      };
      document.getElementById('nhc-close-more-sheet').onclick = closeMoreSheet;

      sheet.querySelectorAll('[data-doc-action]').forEach((btn) => {
        btn.onclick = () => {
          const act = btn.getAttribute('data-doc-action');
          closeMoreSheet();
          if (act === 'stats' || act === 'analytics') {
            if (typeof window.switchNav === 'function') window.switchNav(act);
          } else if (act === 'sync') {
            triggerDoctorSync();
          } else if (act === 'logout') {
            confirmDoctorLogout();
          }
        };
      });
    }

    document.getElementById('nhc-doc-sync-btn').onclick = triggerDoctorSync;
    document.getElementById('nhc-doc-logout-btn').onclick = confirmDoctorLogout;

    // Reflect initial login state if dashboard is already open
    const dash = document.getElementById('dashboard-view');
    if (dash && !dash.classList.contains('hidden')) {
      document.body.classList.add('nhc-doc-logged-in');
      syncActiveTabUI(window.currentTrackerScreen || 'db');
    }
  }

  function triggerDoctorSync() {
    showToast('Syncing cloud data...', 'info');
    if (typeof window.fetchPatientData === 'function') window.fetchPatientData();
    if (window.MedicineTracker && typeof window.MedicineTracker.loadMedicines === 'function') {
      window.MedicineTracker.loadMedicines(true);
    }
  }

  async function confirmDoctorLogout() {
    const ok = await window.NHC_UI.confirm('Lock and sign out from the Doctor Portal?', {
      title: 'Sign Out',
      confirmText: 'Sign Out',
      danger: true
    });
    if (ok && typeof window.logoutTracker === 'function') {
      window.logoutTracker();
    }
  }

  window.addEventListener('nhc:tracker-tab', (e) => {
    const screenId = e?.detail?.screenId || 'db';
    syncActiveTabUI(screenId);
  });

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', buildDoctorChrome);
  } else {
    buildDoctorChrome();
  }
})();
