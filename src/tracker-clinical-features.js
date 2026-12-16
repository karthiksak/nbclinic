/**
 * Noble Homoeopathy Clinic — Clinical Features UI Controller (#1-#15)
 * Orchestrates Today OPD, Quick Rx Builder, 1-Tap Follow-Up, Voice Dictation,
 * Constitutional Chips, Courier Dispatch, Materia Medica, Visit Timeline,
 * Daily Cashbook, Smart Reorder Cart, UPI QR Collector, and Biometric/Offline Queue.
 */
(function () {
  'use strict';

  const C = () => window.NHCClinical;
  const LOCAL_META_KEY = 'nhc_patient_clinical_meta_v1';
  const TOKEN_KEY = 'nhc_opd_token_state_v1';
  const REORDER_QTY_KEY = 'nhc_reorder_qty_map_v1';

  let pendingRxDeductions = []; // { medId, name, potency }
  let activeDetailPatientIdx = -1;
  let activeToolsSubtab = 'cashbook';
  let constitutionalState = { thermal: '', miasm: '', cravings: '', modalities: '', mind: '' };

  function getPatients() {
    return typeof window.getMemoryPatients === 'function' ? window.getMemoryPatients() : (window.memoryPatients || []);
  }

  function toast(msg, isError) {
    if (typeof window.uiTrackerToast === 'function') {
      window.uiTrackerToast(msg, isError);
    } else if (window.NHC_UI && window.NHC_UI.toast) {
      window.NHC_UI.toast(msg, isError ? 'error' : 'info');
    }
  }

  // ---- Local Metadata Mirror (ensures Phone/NextFollowUp/Dispatch/PaymentModes/Constitutional persist instantly even if server lags) ----
  function loadLocalMetaMap() {
    try {
      const obj = JSON.parse(localStorage.getItem(LOCAL_META_KEY) || '{}');
      return obj && typeof obj === 'object' ? obj : {};
    } catch (_) { return {}; }
  }

  function saveLocalPatientMeta(patientId, meta) {
    if (!patientId) return;
    const map = loadLocalMetaMap();
    map[String(patientId).trim()] = Object.assign({}, map[String(patientId).trim()] || {}, meta);
    try { localStorage.setItem(LOCAL_META_KEY, JSON.stringify(map)); } catch (_) {}
  }

  function enrichPatientsWithLocalMeta(patients) {
    const map = loadLocalMetaMap();
    return (patients || []).map(p => {
      const id = String(p['Patient ID'] || '').trim();
      const extra = map[id];
      if (!extra) return p;
      const merged = Object.assign({}, p);
      ['Phone', 'Next Follow-Up', 'Dispatch Info', 'Payment Modes', 'Constitutional'].forEach(col => {
        if (!String(merged[col] || '').trim() && extra[col]) {
          merged[col] = extra[col];
        }
      });
      return merged;
    });
  }

  // ---- #1 Today's OPD Dashboard + Walk-In Token Counter + #7 Due Follow-Ups ----
  function getTodayTokenState() {
    const todayStr = C().todayDDMMYY();
    try {
      const raw = JSON.parse(localStorage.getItem(TOKEN_KEY) || 'null');
      if (raw && raw.date === todayStr) return raw;
    } catch (_) {}
    return { date: todayStr, token: 0 };
  }

  function saveTodayTokenState(stateObj) {
    try { localStorage.setItem(TOKEN_KEY, JSON.stringify(stateObj)); } catch (_) {}
  }

  function bumpTodayToken(delta) {
    const cur = getTodayTokenState();
    const nextToken = delta === 0 ? 0 : Math.max(0, (Number(cur.token) || 0) + delta);
    saveTodayTokenState({ date: C().todayDDMMYY(), token: nextToken });
    if (typeof window.nhcHaptic === 'function') window.nhcHaptic('medium');
    renderTodayDashboard();
  }

  function renderTodayDashboard() {
    const root = document.getElementById('screen-today');
    if (!root || !C()) return;

    const greetEl = document.getElementById('today-opd-greeting');
    const dateEl = document.getElementById('today-opd-date');
    if (greetEl && dateEl) {
      const now = new Date();
      const hr = now.getHours();
      const greet = hr < 12 ? 'Good Morning' : hr < 17 ? 'Good Afternoon' : 'Good Evening';
      greetEl.textContent = `${greet}, Dr. Kokhila`;
      const netLabel = navigator.onLine ? 'Online Sync' : 'Offline Mode';
      dateEl.textContent = `${now.toLocaleDateString('en-IN', { weekday: 'short', day: '2-digit', month: 'short', year: 'numeric' })} • ${netLabel}`;
    }

    const patients = getPatients();
    const cash = C().computeCashbook(patients);
    const tokState = getTodayTokenState();
    const todayStr = C().todayDDMMYY();

    // Follow-ups due today or overdue (#7)
    const dueList = [];
    const courierPending = [];
    const seenToday = [];

    patients.forEach((p, idx) => {
      const diff = p['Next Follow-Up'] ? C().dayDiffFromToday(p['Next Follow-Up']) : null;
      if (diff !== null && diff <= 1) {
        dueList.push({ p, idx, diff });
      }
      const dInfo = C().parseDispatchInfo(p['Dispatch Info']);
      if (dInfo.mode === 'courier' && dInfo.status !== 'Dispatched') {
        courierPending.push({ p, idx, dInfo });
      }
      if (String(p['Date'] || '').trim() === todayStr || String(p['FollowUp Notes'] || '').includes(todayStr)) {
        seenToday.push({ p, idx });
      }
    });

    dueList.sort((a, b) => a.diff - b.diff);

    const setEl = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };
    setEl('today-kpi-seen', String(cash.todayCount));
    setEl('today-kpi-fees', `₹${cash.todayTotal.toLocaleString('en-IN')}`);
    setEl('today-kpi-due', String(dueList.length));
    setEl('today-kpi-token', `#${tokState.token}`);

    const dueContainer = document.getElementById('today-due-list');
    if (dueContainer) {
      if (!dueList.length) {
        dueContainer.innerHTML = `<div class="nhc-empty-mini">No follow-ups due today or overdue. Great catch-up!</div>`;
      } else {
        dueContainer.innerHTML = dueList.slice(0, 12).map(({ p, idx, diff }) => {
          const badge = diff < 0
            ? `<span class="nhc-due-badge is-overdue">Overdue ${Math.abs(diff)}d</span>`
            : diff === 0
              ? `<span class="nhc-due-badge is-today">Due Today</span>`
              : `<span class="nhc-due-badge is-soon">Tomorrow</span>`;
          return `
            <div class="nhc-mini-row" onclick="openDetailsModal(${idx})">
              <div class="nhc-mini-main">
                <strong>${C().esc(p['Patient Name'])} <small>#${C().esc(p['Patient ID'])}</small></strong>
                <span>${C().esc(p['Diagnosis'] || 'Consultation')} • Due: ${C().esc(p['Next Follow-Up'])}</span>
              </div>
              <div class="nhc-mini-actions" onclick="event.stopPropagation()">
                ${badge}
                ${p['Phone'] ? `<button type="button" class="nhc-mini-ico is-wa" onclick="NHCClinicalUI.whatsappPatient(${idx})" title="WhatsApp Reminder"><i class="fab fa-whatsapp"></i></button>` : ''}
              </div>
            </div>
          `;
        }).join('');
      }
    }

    const seenContainer = document.getElementById('today-seen-list');
    if (seenContainer) {
      if (!seenToday.length) {
        seenContainer.innerHTML = `<div class="nhc-empty-mini">No consultations logged yet today (${C().esc(todayStr)}). Tap <strong>+ New Patient</strong> or log a Follow-Up!</div>`;
      } else {
        seenContainer.innerHTML = seenToday.map(({ p, idx }) => {
          const total = C().getPatientTotalFees(p);
          return `
            <div class="nhc-mini-row" onclick="openDetailsModal(${idx})">
              <div class="nhc-mini-main">
                <strong>${C().esc(p['Patient Name'])} <small>#${C().esc(p['Patient ID'])}</small></strong>
                <span>${C().esc(p['Diagnosis'] || '')}</span>
              </div>
              <div class="nhc-mini-actions">
                ${total > 0 ? `<span class="nhc-fee-pill">₹${total.toLocaleString('en-IN')}</span>` : ''}
                <button type="button" class="nhc-mini-ico" onclick="event.stopPropagation(); NHCClinicalUI.printRx(${idx})" title="Print Rx/Receipt"><i class="fas fa-print"></i></button>
              </div>
            </div>
          `;
        }).join('');
      }
    }

    const courierCard = document.getElementById('today-courier-card');
    const courierContainer = document.getElementById('today-courier-list');
    if (courierCard && courierContainer) {
      if (!courierPending.length) {
        courierCard.style.display = 'none';
      } else {
        courierCard.style.display = 'block';
        courierContainer.innerHTML = courierPending.map(({ p, idx, dInfo }) => `
          <div class="nhc-mini-row" onclick="openDetailsModal(${idx})">
            <div class="nhc-mini-main">
              <strong>${C().esc(p['Patient Name'])} (#${C().esc(p['Patient ID'])})</strong>
              <span>${C().esc(dInfo.status || 'Pending')} • ${C().esc(dInfo.address || p['City'] || '')}</span>
            </div>
            <button type="button" class="nhc-today-chip" onclick="event.stopPropagation(); NHCClinicalUI.printParcelLabel(${idx})">Parcel Label</button>
          </div>
        `).join('');
      }
    }
  }

  // ---- #2 Quick Rx Builder + Auto Stock Deduct ----
  function ensureMedicinesLoaded() {
    const list = window.MedicineTracker && typeof window.MedicineTracker.getMedicines === 'function'
      ? window.MedicineTracker.getMedicines()
      : [];
    if (!list.length && window.MedicineTracker && typeof window.MedicineTracker.loadMedicines === 'function') {
      const p = window.MedicineTracker.loadMedicines();
      if (p && typeof p.then === 'function') {
        p.then(() => {
          if (activeToolsSubtab === 'reorder') renderReorderCartPanel();
          if (activeToolsSubtab === 'materia') renderMateriaMedicaPanel();
        }).catch(() => {});
      }
    }
    return list;
  }

  function renderRxSuggestions() {
    const query = (document.getElementById('rx-remedy-search')?.value || '').trim().toLowerCase();
    const box = document.getElementById('rx-remedy-suggestions');
    if (!box) return;
    if (!query) {
      box.innerHTML = '';
      box.style.display = 'none';
      return;
    }

    const meds = ensureMedicinesLoaded();
    const matches = meds.filter(m =>
      `${m.name} ${m.potency} ${m.category}`.toLowerCase().includes(query)
    ).slice(0, 8);

    if (!matches.length) {
      box.innerHTML = `<div class="rx-sug-empty">No exact bottle match in stock — will still write "${C().esc(query)}" to Rx.</div>`;
      box.style.display = 'block';
      return;
    }

    box.style.display = 'block';
    box.innerHTML = matches.map(m => {
      const qty = Number(m.quantity) || 0;
      const stockTag = qty <= 0 ? 'OUT (0)' : `Qty: ${qty}`;
      const cls = qty <= 0 ? 'is-out' : 'is-ok';
      return `
        <button type="button" class="rx-sug-item" onclick="NHCClinicalUI.pickRxRemedy('${C().esc(m.id)}')">
          <span><strong>${C().esc(m.name)}</strong> (${C().esc(m.potency)}) · <small>${C().esc(m.category)}</small></span>
          <span class="rx-sug-qty ${cls}">${stockTag}</span>
        </button>
      `;
    }).join('');
  }

  let selectedStockMed = null;
  function pickRxRemedy(medId) {
    const meds = ensureMedicinesLoaded();
    const found = meds.find(m => m.id === medId);
    if (!found) return;
    selectedStockMed = found;
    const searchEl = document.getElementById('rx-remedy-search');
    const potEl = document.getElementById('rx-potency');
    const sugBox = document.getElementById('rx-remedy-suggestions');
    if (searchEl) searchEl.value = found.name;
    if (potEl && found.potency) potEl.value = found.potency;
    if (sugBox) sugBox.style.display = 'none';
  }

  function appendRxToForm() {
    const nameEl = document.getElementById('rx-remedy-search');
    const potEl = document.getElementById('rx-potency');
    const doseEl = document.getElementById('rx-dosage');
    const vehEl = document.getElementById('rx-vehicle');
    const deductEl = document.getElementById('rx-auto-deduct');
    const notesEl = document.getElementById('add-notes');

    const remedyName = (nameEl?.value || '').trim();
    if (!remedyName) {
      toast('Enter or pick a remedy first.', true);
      return;
    }

    const pot = (potEl?.value || '30').trim();
    const dose = (doseEl?.value || '4-0-4').trim();
    const veh = (vehEl?.value || 'Pills').trim();
    const line = `${remedyName} ${pot} (${veh} ${dose})`;

    if (notesEl) {
      const prev = notesEl.value.trim();
      notesEl.value = prev ? `${prev}\n${line}` : line;
    }

    if (deductEl && deductEl.checked && selectedStockMed && selectedStockMed.name.toLowerCase() === remedyName.toLowerCase()) {
      if ((Number(selectedStockMed.quantity) || 0) <= 0) {
        toast(`${selectedStockMed.name} (${selectedStockMed.potency}) is already 0 in stock!`, true);
      } else {
        pendingRxDeductions.push({
          medId: selectedStockMed.id,
          name: selectedStockMed.name,
          potency: selectedStockMed.potency
        });
        renderPendingDeductions();
      }
    }

    if (nameEl) nameEl.value = '';
    selectedStockMed = null;
    toast(`Added ${line} to Rx Notes`);
  }

  function renderPendingDeductions() {
    const box = document.getElementById('rx-deduct-queue');
    if (!box) return;
    if (!pendingRxDeductions.length) {
      box.innerHTML = '';
      box.style.display = 'none';
      return;
    }
    box.style.display = 'flex';
    box.innerHTML = pendingRxDeductions.map((d, i) => `
      <span class="nhc-deduct-chip">
        -1 ${C().esc(d.name)} (${C().esc(d.potency)})
        <button type="button" onclick="NHCClinicalUI.removePendingDeduction(${i})">&times;</button>
      </span>
    `).join('');
  }

  function removePendingDeduction(idx) {
    pendingRxDeductions.splice(idx, 1);
    renderPendingDeductions();
  }

  function clearPendingDeductions() {
    pendingRxDeductions = [];
    renderPendingDeductions();
  }

  async function flushPendingRxStockDeductions() {
    if (!pendingRxDeductions.length || !window.MedicineTracker) return;
    const toDeduct = pendingRxDeductions.splice(0, pendingRxDeductions.length);
    renderPendingDeductions();
    for (const item of toDeduct) {
      try {
        await window.MedicineTracker.adjustStock(item.medId, -1);
      } catch (_) {}
    }
  }

  // ---- #4 Voice Dictation ----
  function dictateInto(fieldId) {
    const target = document.getElementById(fieldId);
    if (!target || typeof window.nhcStartVoice !== 'function') {
      toast('Voice dictation unavailable on this device.', true);
      return;
    }
    window.nhcStartVoice(
      fieldId,
      (spokenText) => {
        const clean = String(spokenText || '').trim();
        if (!clean) return;
        const cur = target.value.trim();
        target.value = cur ? `${cur}${target.tagName === 'TEXTAREA' ? '\n' : ', '}${clean}` : clean;
        toast('Voice note added!');
      },
      (statusMsg, isErr) => toast(statusMsg, isErr)
    );
  }

  // ---- #7 Next Follow-Up Quick Offset Pills ----
  function setNextFollowUpOffset(days, inputId) {
    const input = document.getElementById(inputId || 'add-next-followup');
    if (!input || !C()) return;
    input.value = C().addDaysDDMMYY(days);
    toast(`Next review scheduled for ${input.value}`);
  }

  // ---- #8 Courier Dispatch UI Helpers ----
  function setDispatchMode(mode) {
    const m = mode === 'courier' ? 'courier' : 'clinic';
    const hidden = document.getElementById('add-dispatch-mode');
    if (hidden) hidden.value = m;
    document.querySelectorAll('[data-dispatch-mode-btn]').forEach(btn => {
      btn.classList.toggle('active', btn.getAttribute('data-dispatch-mode-btn') === m);
    });
    const fields = document.getElementById('nhc-courier-fields');
    if (fields) fields.style.display = m === 'courier' ? 'grid' : 'none';
  }

  function collectDispatchFromForm() {
    const mode = document.getElementById('add-dispatch-mode')?.value || 'clinic';
    if (mode !== 'courier') return '';
    return JSON.stringify({
      mode: 'courier',
      status: document.getElementById('add-dispatch-status')?.value || 'Pending',
      awb: (document.getElementById('add-dispatch-awb')?.value || '').trim(),
      address: (document.getElementById('add-dispatch-address')?.value || '').trim()
    });
  }

  function populateDispatchToForm(raw) {
    const d = C().parseDispatchInfo(raw);
    setDispatchMode(d.mode || 'clinic');
    const st = document.getElementById('add-dispatch-status');
    const awb = document.getElementById('add-dispatch-awb');
    const addr = document.getElementById('add-dispatch-address');
    if (st) st.value = d.status || 'Pending';
    if (awb) awb.value = d.awb || '';
    if (addr) addr.value = d.address || '';
  }

  // ---- #9 Constitutional Profile Quick Chips ----
  function toggleConstitutionalChip(group, value) {
    constitutionalState[group] = constitutionalState[group] === value ? '' : value;
    syncConstitutionalUi();
  }

  function syncConstitutionalUi() {
    document.querySelectorAll('[data-cons-group]').forEach(btn => {
      const g = btn.getAttribute('data-cons-group');
      const v = btn.getAttribute('data-cons-val');
      btn.classList.toggle('active', constitutionalState[g] === v);
    });
  }

  function collectConstitutionalFromForm() {
    const out = {
      thermal: constitutionalState.thermal || '',
      miasm: constitutionalState.miasm || '',
      cravings: (document.getElementById('add-cons-cravings')?.value || '').trim(),
      modalities: (document.getElementById('add-cons-modalities')?.value || '').trim(),
      mind: (document.getElementById('add-cons-mind')?.value || '').trim()
    };
    if (!out.thermal && !out.miasm && !out.cravings && !out.modalities && !out.mind) return '';
    return JSON.stringify(out);
  }

  function populateConstitutionalToForm(raw) {
    const parsed = C().parseConstitutional(raw);
    constitutionalState = Object.assign({ thermal: '', miasm: '', cravings: '', modalities: '', mind: '' }, parsed);
    const crav = document.getElementById('add-cons-cravings');
    const mod = document.getElementById('add-cons-modalities');
    const mind = document.getElementById('add-cons-mind');
    if (crav) crav.value = constitutionalState.cravings || '';
    if (mod) mod.value = constitutionalState.modalities || '';
    if (mind) mind.value = constitutionalState.mind || '';
    syncConstitutionalUi();
  }

  // ---- #3 1-Tap Follow-Up Append & Repeat Rx (Inside Details Modal) ----
  function openQuickFollowupPanel(trueIdx) {
    if (typeof trueIdx === 'number') activeDetailPatientIdx = trueIdx;
    const p = getPatients()[activeDetailPatientIdx];
    const panel = document.getElementById('modal-quick-followup-panel');
    if (!p || !panel) return;

    const isOpen = panel.style.display === 'block';
    panel.style.display = isOpen ? 'none' : 'block';
    if (isOpen) return;

    const nextSlot = C().getNextEmptyFeeSlot(p);
    document.getElementById('qf-fee-slot-label').textContent = `Fee ${nextSlot} (₹)`;
    document.getElementById('qf-fee-slot').value = String(nextSlot);
    document.getElementById('qf-fee-amount').value = '';
    document.getElementById('qf-pay-mode').value = 'UPI';
    document.getElementById('qf-note-text').value = `[${C().todayDDMMYY()}] `;
    document.getElementById('qf-next-visit').value = p['Next Follow-Up'] || '';
    document.getElementById('qf-outcome').value = typeof window.normalizeFeedbackStatusUi === 'function'
      ? window.normalizeFeedbackStatusUi(p['Feedback Status'])
      : (p['Feedback Status'] || 'Unknown');
  }

  function repeatPreviousRxIntoFollowup() {
    const p = getPatients()[activeDetailPatientIdx];
    const area = document.getElementById('qf-note-text');
    if (!p || !area) return;
    const prevRx = String(p['Treatment Notes'] || '').trim();
    if (!prevRx) {
      toast('No previous Treatment Notes recorded.', true);
      return;
    }
    const lastLines = prevRx.split(/\r?\n/).filter(Boolean).slice(-2).join(' | ');
    const cur = area.value;
    const sep = cur && !/\s$/.test(cur) ? ' ' : '';
    area.value = cur.trim()
      ? `${cur}${sep}Repeat Rx: ${lastLines}`
      : `[${C().todayDDMMYY()}] Repeat Rx: ${lastLines}`;
    toast('Previous Rx copied!');
  }

  async function saveQuickFollowup() {
    const p = getPatients()[activeDetailPatientIdx];
    if (!p) return;

    const token = typeof window.getTrackerToken === 'function' ? window.getTrackerToken() : '';
    if (!token) { toast('Please login first.', true); return; }

    const noteLine = (document.getElementById('qf-note-text')?.value || '').trim();
    const feeSlot = parseInt(document.getElementById('qf-fee-slot')?.value || '2', 10) || 2;
    const feeVal = (document.getElementById('qf-fee-amount')?.value || '').trim();
    const payMode = document.getElementById('qf-pay-mode')?.value || 'UPI';
    const nextVisit = (document.getElementById('qf-next-visit')?.value || '').trim();
    const outcome = document.getElementById('qf-outcome')?.value || 'Unknown';

    const existingFollow = String(p['FollowUp Notes'] || '').trim();
    const updatedFollow = noteLine
      ? (existingFollow ? `${noteLine}\n${existingFollow}` : noteLine)
      : existingFollow;

    const payModesMap = C().parsePaymentModes(p['Payment Modes']);
    if (feeVal) payModesMap[String(feeSlot)] = payMode;
    const serializedPayModes = C().serializePaymentModes(payModesMap);

    const payload = {
      id: p['Patient ID'],
      date: p['Date'] || '',
      name: p['Patient Name'] || '',
      age: p['Age'] || '',
      gender: p['Gender'] || '',
      occup: p['Occupation'] || '',
      city: p['City'] || '',
      diagnosis: p['Diagnosis'] || '',
      notes: p['Treatment Notes'] || '',
      followUp: updatedFollow,
      feedbackStatus: outcome,
      phone: p['Phone'] || '',
      nextFollowUp: nextVisit,
      dispatchInfo: p['Dispatch Info'] || '',
      paymentModes: serializedPayModes,
      constitutional: p['Constitutional'] || ''
    };
    for (let f = 1; f <= 12; f++) {
      payload[`fees${f}`] = f === feeSlot && feeVal ? feeVal : (p[`Fees${f}`] || '');
    }

    const btn = document.getElementById('qf-save-btn');
    if (btn) { btn.disabled = true; btn.textContent = 'Saving...'; }

    // Update memory & local cache immediately
    p['FollowUp Notes'] = updatedFollow;
    p['Feedback Status'] = outcome;
    p['Next Follow-Up'] = nextVisit;
    p['Payment Modes'] = serializedPayModes;
    if (feeVal) p[`Fees${feeSlot}`] = feeVal;

    saveLocalPatientMeta(p['Patient ID'], {
      'Phone': payload.phone,
      'Next Follow-Up': payload.nextFollowUp,
      'Dispatch Info': payload.dispatchInfo,
      'Payment Modes': payload.paymentModes,
      'Constitutional': payload.constitutional
    });

    try {
      const url = window.NHC_API_URL ? window.NHC_API_URL('/api/edit-patient') : '/api/edit-patient';
      const doFetch = window.nhcSafeFetch || fetch;
      const res = await doFetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
        body: JSON.stringify(payload)
      }, 15000);
      if (!res.ok) throw new Error('Server rejected update');
      toast('Follow-up visit saved to cloud!');
    } catch (_) {
      if (window.nhcOfflineQueue) {
        window.nhcOfflineQueue.enqueue({
          type: 'edit-patient',
          patientId: payload.id,
          endpoint: '/api/edit-patient',
          method: 'POST',
          payload,
          label: `Follow-Up: ${payload.name} (#${payload.id})`
        });
        toast('Saved offline — queued for auto-sync!');
      } else {
        toast('Network error saving follow-up.', true);
      }
    } finally {
      if (btn) { btn.disabled = false; btn.textContent = 'Save Follow-Up Visit'; }
      document.getElementById('modal-quick-followup-panel').style.display = 'none';
      if (typeof window.openDetailsModal === 'function') window.openDetailsModal(activeDetailPatientIdx);
      if (typeof window.applyFiltersAndSort === 'function') window.applyFiltersAndSort();
      if (typeof window.renderFeedbackStatusDashboard === 'function') window.renderFeedbackStatusDashboard();
      renderTodayDashboard();
    }
  }

  // ---- #5, #6, #8, #11 Patient Details Enhancements ----
  function renderDetailsExtras(trueIdx) {
    activeDetailPatientIdx = trueIdx;
    const p = getPatients()[trueIdx];
    if (!p || !C()) return;

    const qfPanel = document.getElementById('modal-quick-followup-panel');
    if (qfPanel) qfPanel.style.display = 'none';

    const timelinePanel = document.getElementById('modal-timeline-panel');
    if (timelinePanel) {
      const events = C().buildVisitTimeline(p);
      timelinePanel.innerHTML = events.length
        ? events.map(ev => `
          <div class="nhc-tl-item is-${C().esc(ev.tone)}">
            <div class="nhc-tl-dot"></div>
            <div class="nhc-tl-card">
              <div class="nhc-tl-top">
                <span class="nhc-tl-badge">${C().esc(ev.badge)}</span>
                <span class="nhc-tl-date">${C().esc(ev.date)}</span>
              </div>
              <div class="nhc-tl-title">${C().esc(ev.title)}</div>
              ${ev.detail ? `<div class="nhc-tl-detail">${C().esc(ev.detail)}</div>` : ''}
              ${ev.fee ? `<div class="nhc-tl-fee">${C().esc(ev.fee)}</div>` : ''}
            </div>
          </div>
        `).join('')
        : '<div class="nhc-empty-mini">No chronological visits logged yet.</div>';
    }

    const extraBadges = document.getElementById('modal-clinical-badges');
    if (extraBadges) {
      const chips = [];
      if (p['Phone']) chips.push(`<span class="nhc-meta-chip" style="background:#dcfce7;color:#15803d;">Ph: ${C().esc(p['Phone'])}</span>`);
      if (p['Next Follow-Up']) chips.push(`<span class="nhc-meta-chip" style="background:#e0e7ff;color:#3730a3;">Next Visit: ${C().esc(p['Next Follow-Up'])}</span>`);
      const d = C().parseDispatchInfo(p['Dispatch Info']);
      if (d.mode === 'courier') {
        chips.push(`<span class="nhc-meta-chip" style="background:#fef3c7;color:#92400e;">Courier: ${C().esc(d.status)}${d.awb ? ' (' + C().esc(d.awb) + ')' : ''}</span>`);
      }
      const cons = C().parseConstitutional(p['Constitutional']);
      if (cons.thermal) chips.push(`<span class="nhc-meta-chip" style="background:#ffedd5;color:#9a3412;">Thermal: ${C().esc(cons.thermal)}</span>`);
      if (cons.miasm) chips.push(`<span class="nhc-meta-chip" style="background:#f3e8ff;color:#6b21a8;">Miasm: ${C().esc(cons.miasm)}</span>`);
      if (cons.cravings) chips.push(`<span class="nhc-meta-chip">Cravings: ${C().esc(cons.cravings)}</span>`);
      if (cons.modalities) chips.push(`<span class="nhc-meta-chip">Modalities: ${C().esc(cons.modalities)}</span>`);
      extraBadges.innerHTML = chips.join('');
    }

    const parcelBtn = document.getElementById('modal-btn-parcel-label');
    if (parcelBtn) {
      const d = C().parseDispatchInfo(p['Dispatch Info']);
      parcelBtn.style.display = d.mode === 'courier' ? 'inline-flex' : 'none';
    }
  }

  function printRx(trueIdx) {
    const idx = typeof trueIdx === 'number' ? trueIdx : activeDetailPatientIdx;
    const p = getPatients()[idx];
    if (!p || !C()) return;
    const html = C().buildRxReceiptHtml(p, { includeReceipt: true });
    window.nhcPrintHtml(html, `Rx_Receipt_${p['Patient ID'] || 'Patient'}`);
  }

  function printParcelLabel(trueIdx) {
    const idx = typeof trueIdx === 'number' ? trueIdx : activeDetailPatientIdx;
    const p = getPatients()[idx];
    if (!p || !C()) return;
    const html = C().buildCourierLabelHtml(p);
    window.nhcPrintHtml(html, `Parcel_${p['Patient ID'] || 'Patient'}`);
  }

  function callPatient(trueIdx) {
    const idx = typeof trueIdx === 'number' ? trueIdx : activeDetailPatientIdx;
    const p = getPatients()[idx];
    const phone = String((p && p['Phone']) || '').replace(/[^+\d]/g, '');
    if (!phone) {
      toast('No phone number saved for this patient.', true);
      return;
    }
    const telUrl = `tel:${phone}`;
    if (window.NHCAndroidBridge && typeof window.NHCAndroidBridge.openExternalUrl === 'function') {
      window.NHCAndroidBridge.openExternalUrl(telUrl);
    } else {
      window.location.href = telUrl;
    }
  }

  function whatsappPatient(trueIdx) {
    const idx = typeof trueIdx === 'number' ? trueIdx : activeDetailPatientIdx;
    const p = getPatients()[idx];
    if (!p) return;
    const phone = String(p['Phone'] || '').replace(/\D/g, '');
    const msg = [
      `Namaste ${p['Patient Name'] || ''},`,
      `Greetings from Noble Homoeopathy Clinic (Dr. Kokhila).`,
      p['Treatment Notes'] ? `Rx Summary: ${String(p['Treatment Notes']).split('\n').slice(0, 3).join(', ')}` : '',
      p['Next Follow-Up'] ? `Your next review is scheduled on ${p['Next Follow-Up']}.` : '',
      `Reply here for any queries.`
    ].filter(Boolean).join('\n');

    if (phone.length < 10) {
      window.nhcShareOrWhatsApp(msg, '', 'Patient Rx Summary');
      toast('No phone saved — opened share sheet for message');
      return;
    }
    window.nhcShareOrWhatsApp(msg, phone, 'WhatsApp Patient');
  }

  // ---- #10, #12, #13, #14, #15 Clinic Tools Screen ----
  function openToolsTab(subtab) {
    const target = subtab || activeToolsSubtab || 'cashbook';
    activeToolsSubtab = target;
    if (typeof window.switchNav === 'function') {
      window.switchNav('tools');
    }
    setToolsSubtab(target);
  }

  function setToolsSubtab(subtab) {
    activeToolsSubtab = subtab || activeToolsSubtab || 'cashbook';
    document.querySelectorAll('[data-tools-tab]').forEach(b => {
      b.classList.toggle('active', b.getAttribute('data-tools-tab') === activeToolsSubtab);
    });
    ['cashbook', 'materia', 'reorder', 'upi', 'security'].forEach(id => {
      const panel = document.getElementById(`tools-panel-${id}`);
      if (panel) panel.classList.toggle('hidden', id !== activeToolsSubtab);
    });

    if (activeToolsSubtab === 'cashbook') renderCashbookPanel();
    else if (activeToolsSubtab === 'materia') renderMateriaMedicaPanel();
    else if (activeToolsSubtab === 'reorder') renderReorderCartPanel();
    else if (activeToolsSubtab === 'upi') updateDeskUpiQr();
    else if (activeToolsSubtab === 'security') renderSecurityAndQueuePanel();
  }

  function renderCashbookPanel() {
    if (!C()) return;
    const cash = C().computeCashbook(getPatients());
    const setEl = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };
    setEl('cb-today-total', `₹${cash.todayTotal.toLocaleString('en-IN')}`);
    setEl('cb-yesterday-total', `₹${cash.yesterdayTotal.toLocaleString('en-IN')}`);
    setEl('cb-month-total', `₹${cash.monthTotal.toLocaleString('en-IN')}`);
    setEl('cb-today-count', String(cash.todayCount));
    setEl('cb-split-cash', `₹${cash.modeTotals.Cash.toLocaleString('en-IN')}`);
    setEl('cb-split-upi', `₹${cash.modeTotals.UPI.toLocaleString('en-IN')}`);
    setEl('cb-split-card', `₹${cash.modeTotals.Card.toLocaleString('en-IN')}`);
    setEl('cb-split-other', `₹${cash.modeTotals.Other.toLocaleString('en-IN')}`);

    const listEl = document.getElementById('cb-entries-list');
    if (listEl) {
      if (!cash.todayEntries.length) {
        listEl.innerHTML = `<div class="nhc-empty-mini">No fee collections recorded today (${C().esc(cash.todayStr)}).</div>`;
      } else {
        listEl.innerHTML = cash.todayEntries.map(e => `
          <div class="nhc-mini-row">
            <div class="nhc-mini-main">
              <strong>${C().esc(e.name)} (#${C().esc(e.id)})</strong>
              <span>${C().esc(e.tag)} • ${C().esc(e.mode)}</span>
            </div>
            <span class="nhc-fee-pill">₹${Number(e.amount || 0).toLocaleString('en-IN')}</span>
          </div>
        `).join('');
      }
    }
  }

  function shareEndOfDayCashbook() {
    if (!C()) return;
    const cash = C().computeCashbook(getPatients());
    const text = [
      `Noble Homoeopathy Clinic — EOD Cashbook (${cash.todayStr})`,
      `Patients Seen: ${cash.todayCount}`,
      `Today's Collection: ₹${cash.todayTotal.toLocaleString('en-IN')}`,
      `- Cash: ₹${cash.modeTotals.Cash.toLocaleString('en-IN')}`,
      `- UPI: ₹${cash.modeTotals.UPI.toLocaleString('en-IN')}`,
      `- Card: ₹${cash.modeTotals.Card.toLocaleString('en-IN')}`,
      `This Month Total: ₹${cash.monthTotal.toLocaleString('en-IN')}`
    ].join('\n');
    window.nhcShareOrWhatsApp(text, '', 'End of Day Cashbook');
    toast('Cashbook summary ready to share!');
  }

  function renderMateriaMedicaPanel() {
    if (!C()) return;
    const q = (document.getElementById('mm-search-input')?.value || '').trim().toLowerCase();
    const meds = ensureMedicinesLoaded();
    const list = C().MATERIA_MEDICA.filter(item => {
      if (!q) return true;
      return `${item.name} ${(item.aliases || []).join(' ')} ${item.keynotes} ${item.thermal} ${item.worse} ${item.better}`
        .toLowerCase()
        .includes(q);
    });

    const box = document.getElementById('mm-cards-list');
    if (!box) return;
    box.innerHTML = list.map(item => {
      const namesToMatch = [item.name, ...(item.aliases || [])].map(s => s.toLowerCase());
      const inStockMatches = meds.filter(m => {
        const mn = String(m.name || '').toLowerCase();
        return namesToMatch.some(a => mn.includes(a) || a.includes(mn)) && Number(m.quantity) > 0;
      });
      const stockPills = inStockMatches.length
        ? inStockMatches.slice(0, 4).map(m => `<span class="mm-stock-pill">${C().esc(m.potency)} (${m.quantity})</span>`).join('')
        : '<span class="mm-stock-none">Not matched / Check stock</span>';
      return `
        <div class="mm-card">
          <div class="mm-card-head">
            <div>
              <strong>${C().esc(item.name)}</strong>
              ${item.aliases?.length ? `<span class="mm-alias">${C().esc(item.aliases.join(', '))}</span>` : ''}
            </div>
            <span class="mm-thermal">${C().esc(item.thermal)}</span>
          </div>
          <p class="mm-keynotes">${C().esc(item.keynotes)}</p>
          <div class="mm-modalities">
            <div><strong>Worse:</strong> ${C().esc(item.worse)}</div>
            <div><strong>Better:</strong> ${C().esc(item.better)}</div>
            <div><strong>Complementary:</strong> ${C().esc(item.comp)}</div>
          </div>
          <div class="mm-card-foot">
            <div class="mm-stock-row">${stockPills}</div>
            <button type="button" class="nhc-today-chip" onclick="NHCClinicalUI.insertMateriaToRx('${C().esc(item.name)}')">+ Use in Rx</button>
          </div>
        </div>
      `;
    }).join('');
  }

  function insertMateriaToRx(name) {
    if (typeof window.switchNav === 'function') window.switchNav('add');
    const searchEl = document.getElementById('rx-remedy-search');
    if (searchEl) {
      searchEl.value = name;
      renderRxSuggestions();
      searchEl.focus();
    }
    toast(`Selected ${name} in Quick Rx Builder`);
  }

  // ---- #13 Smart Low-Stock Reorder Cart ----
  function loadReorderQtyMap() {
    try {
      return JSON.parse(localStorage.getItem(REORDER_QTY_KEY) || '{}') || {};
    } catch (_) { return {}; }
  }

  function saveReorderQtyMap(map) {
    try { localStorage.setItem(REORDER_QTY_KEY, JSON.stringify(map || {})); } catch (_) {}
  }

  function adjustReorderQty(medId, delta) {
    const map = loadReorderQtyMap();
    const cur = map[medId] !== undefined ? Number(map[medId]) : 1;
    map[medId] = Math.max(0, cur + delta);
    saveReorderQtyMap(map);
    renderReorderCartPanel();
  }

  function renderReorderCartPanel() {
    if (!C()) return;
    const meds = ensureMedicinesLoaded();
    const candidates = C().getReorderCandidates(meds);
    const qtyMap = loadReorderQtyMap();

    const box = document.getElementById('reorder-cart-list');
    const summaryEl = document.getElementById('reorder-cart-summary');
    if (!box) return;

    if (!candidates.length) {
      if (summaryEl) summaryEl.textContent = '0 items needing reorder';
      box.innerHTML = `<div class="nhc-empty-mini">All remedies are currently above low-stock thresholds! (Sync Medicines if needed.)</div>`;
      return;
    }

    if (summaryEl) summaryEl.textContent = `${candidates.length} Out-of-Stock / Low-Stock remedies ready to order`;
    box.innerHTML = candidates.map(m => {
      const orderQty = qtyMap[m.id] !== undefined ? Number(qtyMap[m.id]) : 1;
      const isOut = (Number(m.quantity) || 0) <= 0;
      return `
        <div class="nhc-mini-row">
          <div class="nhc-mini-main">
            <strong>${C().esc(m.name)} (${C().esc(m.potency)})</strong>
            <span>${C().esc(m.category)} • In Stock: <b style="color:${isOut ? '#dc2626' : '#d97706'}">${m.quantity}</b></span>
          </div>
          <div class="nhc-mini-actions">
            <button type="button" class="med-step-btn" onclick="NHCClinicalUI.adjustReorderQty('${C().esc(m.id)}', -1)">-</button>
            <strong style="min-width:22px; text-align:center;">${orderQty}</strong>
            <button type="button" class="med-step-btn" onclick="NHCClinicalUI.adjustReorderQty('${C().esc(m.id)}', 1)">+</button>
          </div>
        </div>
      `;
    }).join('');
  }

  function shareReorderPurchaseOrder() {
    if (!C()) return;
    const meds = ensureMedicinesLoaded();
    const candidates = C().getReorderCandidates(meds);
    const qtyMap = loadReorderQtyMap();
    const items = candidates
      .map(m => ({ m, qty: qtyMap[m.id] !== undefined ? Number(qtyMap[m.id]) : 1 }))
      .filter(x => x.qty > 0);

    if (!items.length) {
      toast('Reorder cart is empty.', true);
      return;
    }
    const lines = [
      `Purchase Order — ${C().CLINIC_INFO.name} (${C().todayDDMMYY()})`,
      ...items.map((x, idx) => `${idx + 1}. ${x.m.name} ${x.m.potency} [${x.m.category}] x ${x.qty} bottle(s)`)
    ];
    window.nhcShareOrWhatsApp(lines.join('\n'), '', 'Clinic Pharmacy Purchase Order');
    toast('Purchase order formatted for sharing!');
  }

  // ---- #14 Desk UPI QR Collector ----
  function updateDeskUpiQr(presetAmount) {
    if (!C()) return;
    const amtInput = document.getElementById('upi-qr-amount');
    if (presetAmount !== undefined && amtInput) {
      amtInput.value = String(presetAmount);
    }
    const amount = amtInput ? amtInput.value : '700';
    const note = document.getElementById('upi-qr-note')?.value || 'Consultation Fee';
    const box = document.getElementById('upi-qr-canvas');
    const link = document.getElementById('upi-qr-deeplink');
    const amtDisp = document.getElementById('upi-qr-display-amt');
    const uri = C().renderUpiQr(box, amount, note);
    if (link) link.href = uri;
    if (amtDisp) {
      const n = parseFloat(amount);
      amtDisp.textContent = !Number.isNaN(n) && n > 0 ? `₹${n.toLocaleString('en-IN')}` : 'Any Amount';
    }
  }

  // ---- #15 Biometric Lock & Offline Write Queue ----
  function renderSecurityAndQueuePanel() {
    const bioSupported = window.nhcBiometric && window.nhcBiometric.isSupported();
    const bioEnabled = window.nhcBiometric && window.nhcBiometric.isLockEnabled();
    const toggle = document.getElementById('nhc-bio-lock-toggle');
    const hint = document.getElementById('nhc-bio-lock-hint');
    if (toggle) {
      toggle.checked = bioEnabled;
      toggle.disabled = !bioSupported;
    }
    if (hint) {
      hint.textContent = bioSupported
        ? (bioEnabled ? 'Enabled — Biometric / Device Lock required when reopening Portal.' : 'Supported on this device — toggle on for 1-tap Face ID / Fingerprint Unlock.')
        : 'Biometric / device credential hardware is only available in the native Android / iOS app with a device lock set.';
    }
    renderOfflineQueueList();
  }

  function toggleBiometricSetting(checked) {
    if (!window.nhcBiometric) return;
    window.nhcBiometric.setLockEnabled(Boolean(checked));
    renderSecurityAndQueuePanel();
    toast(checked ? 'Biometric app lock enabled' : 'Biometric app lock disabled');
  }

  async function unlockPortalWithBiometric() {
    if (!window.nhcBiometric) return;
    const res = await window.nhcBiometric.authenticate('Unlock Doctor Portal', 'Verify Fingerprint or Screen Lock');
    if (res && res.ok) {
      sessionStorage.setItem('nhc_bio_unlocked_session', '1');
      const gate = document.getElementById('nhc-bio-lock-gate');
      if (gate) gate.classList.add('hidden');
      toast('Portal unlocked!');
    } else {
      toast((res && res.message) || 'Authentication cancelled.', true);
    }
  }

  function checkBiometricGateOnStartup(hasSavedToken) {
    if (!hasSavedToken || !window.nhcBiometric) return false;
    if (window.nhcBiometric.isLockEnabled() && sessionStorage.getItem('nhc_bio_unlocked_session') !== '1') {
      const gate = document.getElementById('nhc-bio-lock-gate');
      if (gate) gate.classList.remove('hidden');
      return true;
    }
    return false;
  }

  function renderOfflineQueueList() {
    const items = window.nhcOfflineQueue ? window.nhcOfflineQueue.list() : [];
    const bar = document.getElementById('nhc-offline-queue-bar');
    const barText = document.getElementById('nhc-offline-queue-bar-text');
    if (bar && barText) {
      bar.style.display = items.length ? 'flex' : 'none';
      barText.textContent = `${items.length} offline change${items.length === 1 ? '' : 's'} waiting to sync`;
    }
    const panelList = document.getElementById('offline-queue-list');
    if (panelList) {
      if (!items.length) {
        panelList.innerHTML = `<div class="nhc-empty-mini">All records are synced with Cloud Database.</div>`;
      } else {
        panelList.innerHTML = items.map(it => `
          <div class="nhc-mini-row">
            <div class="nhc-mini-main">
              <strong>${C().esc(it.label || it.type)}</strong>
              <span>Queued ${new Date(it.queuedAt).toLocaleString('en-IN')}</span>
            </div>
            <span class="nhc-due-badge is-today">Queued</span>
          </div>
        `).join('');
      }
    }
  }

  async function flushOfflineQueueNow() {
    if (!window.nhcOfflineQueue || typeof window.getTrackerToken !== 'function') return;
    const res = await window.nhcOfflineQueue.flush(window.getTrackerToken, window.NHC_API_URL);
    renderOfflineQueueList();
    if (res.flushed > 0) {
      toast(`Synced ${res.flushed} offline change(s) to Cloud!`);
      if (typeof window.fetchPatientData === 'function') window.fetchPatientData();
    } else if (res.remaining > 0) {
      toast('Still offline — will retry automatically when connected.', true);
    } else {
      toast('Nothing pending to sync.');
    }
  }

  window.addEventListener('nhc:offline-queue-changed', renderOfflineQueueList);
  window.addEventListener('nhc:network-online', () => {
    if (window.nhcOfflineQueue && window.nhcOfflineQueue.list().length > 0) {
      flushOfflineQueueNow();
    }
  });

  window.NHCClinicalUI = {
    enrichPatientsWithLocalMeta,
    saveLocalPatientMeta,
    renderTodayDashboard,
    bumpTodayToken,
    renderRxSuggestions,
    pickRxRemedy,
    appendRxToForm,
    removePendingDeduction,
    clearPendingDeductions,
    flushPendingRxStockDeductions,
    dictateInto,
    setNextFollowUpOffset,
    setDispatchMode,
    collectDispatchFromForm,
    populateDispatchToForm,
    toggleConstitutionalChip,
    collectConstitutionalFromForm,
    populateConstitutionalToForm,
    openQuickFollowupPanel,
    repeatPreviousRxIntoFollowup,
    saveQuickFollowup,
    renderDetailsExtras,
    printRx,
    printParcelLabel,
    callPatient,
    whatsappPatient,
    openToolsTab,
    setToolsSubtab,
    renderCashbookPanel,
    shareEndOfDayCashbook,
    renderMateriaMedicaPanel,
    insertMateriaToRx,
    renderReorderCartPanel,
    adjustReorderQty,
    shareReorderPurchaseOrder,
    updateDeskUpiQr,
    renderSecurityAndQueuePanel,
    toggleBiometricSetting,
    unlockPortalWithBiometric,
    checkBiometricGateOnStartup,
    renderOfflineQueueList,
    flushOfflineQueueNow
  };
})();
