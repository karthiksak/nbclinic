/**
 * Noble Homoeopathy Clinic — Homeopathy Medicine Inventory Manager
 * Self-contained module for tracking, adding, editing, updating stock, and deleting medicines.
 */
(function () {
  'use strict';

  const API_URL = (typeof window !== 'undefined' && window.NHC_API_URL) ? window.NHC_API_URL('/api/medicines') : '/api/medicines';
  const POTENCY_ORDER = ['Q', '3X', '6C', '30', '200', '1M', '10M', '50M', 'LM', 'Bios 3X', 'Bios 6X', 'Bach'];

  const state = {
    medicines: [],
    filtered: [],
    loaded: false,
    loading: false,
    sortField: 'name',
    sortOrder: 'asc',
    letterFilter: 'all',
    statusFilter: 'all',
    page: 1,
    pageSize: 50,
    pendingIds: new Set()
  };

  function escapeHtml(value) {
    return String(value ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function getAuthHeaders() {
    const token = sessionStorage.getItem('trackerAuth') || localStorage.getItem('trackerAuthPersistent');
    return {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${token || ''}`
    };
  }

  function getStockStatus(med) {
    const qty = Number(med.quantity) || 0;
    const min = Number(med.minStock) || 0;
    if (qty <= 0) return 'out';
    if (qty <= min) return 'low';
    return 'ok';
  }

  function getStatusMeta(status) {
    if (status === 'out') return { label: 'Out of Stock', cls: 'med-badge-out' };
    if (status === 'low') return { label: 'Low Stock', cls: 'med-badge-low' };
    return { label: 'In Stock', cls: 'med-badge-ok' };
  }

  function showToast(message, isError = false) {
    const el = document.getElementById('med-toast');
    if (!el) return;
    el.textContent = message;
    el.className = `med-toast ${isError ? 'med-toast-error' : 'med-toast-success'}`;
    el.classList.remove('hidden');
    clearTimeout(showToast._timer);
    showToast._timer = setTimeout(() => {
      el.classList.add('hidden');
    }, 3500);
  }

  function buildAlphaBar() {
    const container = document.getElementById('med-alpha-bar');
    if (!container) return;

    const letters = ['all', ...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('')];
    container.innerHTML = letters.map(letter => {
      const label = letter === 'all' ? 'All' : letter;
      const active = state.letterFilter === letter ? 'active' : '';
      return `<button type="button" class="med-alpha-btn ${active}" data-letter="${letter}">${label}</button>`;
    }).join('');

    container.querySelectorAll('.med-alpha-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        state.letterFilter = btn.dataset.letter;
        state.page = 1;
        buildAlphaBar();
        applyFiltersAndSort();
      });
    });
  }

  function populateDropdowns() {
    const rackSelect = document.getElementById('med-rack-filter');
    const rackDatalist = document.getElementById('med-rack-suggestions');
    const potencySelect = document.getElementById('med-potency-filter');
    if (!rackSelect || !potencySelect) return;

    const currentRack = rackSelect.value;
    const racks = [...new Set(state.medicines.map(m => m.rack).filter(Boolean))].sort((a, b) => a.localeCompare(b));
    rackSelect.innerHTML = '<option value="all">All Racks / Locations</option>' +
      racks.map(r => `<option value="${escapeHtml(r)}">${escapeHtml(r)}</option>`).join('');
    if (racks.includes(currentRack)) rackSelect.value = currentRack;

    if (rackDatalist) {
      rackDatalist.innerHTML = racks.map(r => `<option value="${escapeHtml(r)}"></option>`).join('');
    }

    const currentPotency = potencySelect.value;
    const potencies = [...new Set(state.medicines.map(m => m.potency).filter(Boolean))].sort((a, b) => {
      const ia = POTENCY_ORDER.indexOf(a);
      const ib = POTENCY_ORDER.indexOf(b);
      if (ia !== -1 && ib !== -1) return ia - ib;
      if (ia !== -1) return -1;
      if (ib !== -1) return 1;
      return a.localeCompare(b);
    });
    potencySelect.innerHTML = '<option value="all">All Potencies</option>' +
      potencies.map(p => `<option value="${escapeHtml(p)}">${escapeHtml(p)}</option>`).join('');
    if (potencies.includes(currentPotency)) potencySelect.value = currentPotency;
  }

  function updateKPIs() {
    const total = state.medicines.length;
    let totalBottles = 0;
    let lowCount = 0;
    let outCount = 0;

    for (const m of state.medicines) {
      totalBottles += Number(m.quantity) || 0;
      const st = getStockStatus(m);
      if (st === 'low') lowCount++;
      if (st === 'out') outCount++;
    }

    const setEl = (id, val) => {
      const el = document.getElementById(id);
      if (el) el.textContent = val;
    };

    setEl('med-kpi-total', total.toLocaleString());
    setEl('med-kpi-bottles', totalBottles.toLocaleString());
    setEl('med-kpi-low', lowCount.toLocaleString());
    setEl('med-kpi-out', outCount.toLocaleString());
  }

  function applyFiltersAndSort() {
    const search = (document.getElementById('med-search')?.value || '').trim().toLowerCase();
    const category = document.getElementById('med-category-filter')?.value || 'all';
    const potency = document.getElementById('med-potency-filter')?.value || 'all';
    const rack = document.getElementById('med-rack-filter')?.value || 'all';
    const status = document.getElementById('med-status-filter')?.value || 'all';

    state.statusFilter = status;

    state.filtered = state.medicines.filter(m => {
      if (category !== 'all' && m.category !== category) return false;
      if (potency !== 'all' && m.potency !== potency) return false;
      if (rack !== 'all' && m.rack !== rack) return false;
      if (status !== 'all' && getStockStatus(m) !== status) return false;

      if (state.letterFilter !== 'all') {
        const firstChar = (m.name || '').trim().charAt(0).toUpperCase();
        if (firstChar !== state.letterFilter) return false;
      }

      if (search) {
        const haystack = [m.id, m.name, m.potency, m.category, m.brand, m.rack, m.notes]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(search)) return false;
      }

      return true;
    });

    sortFiltered();
    renderList();
  }

  function sortFiltered() {
    const field = state.sortField;
    const dir = state.sortOrder === 'asc' ? 1 : -1;

    state.filtered.sort((a, b) => {
      if (field === 'quantity') {
        return ((Number(a.quantity) || 0) - (Number(b.quantity) || 0)) * dir;
      }
      if (field === 'status') {
        const order = { out: 0, low: 1, ok: 2 };
        return (order[getStockStatus(a)] - order[getStockStatus(b)]) * dir;
      }
      if (field === 'potency') {
        const ia = POTENCY_ORDER.indexOf(a.potency);
        const ib = POTENCY_ORDER.indexOf(b.potency);
        if (ia !== -1 && ib !== -1 && ia !== ib) return (ia - ib) * dir;
      }
      const va = String(a[field] || '').toLowerCase();
      const vb = String(b[field] || '').toLowerCase();
      return va.localeCompare(vb) * dir;
    });

    updateSortIcons();
  }

  function updateSortIcons() {
    const map = {
      name: 'med-th-name',
      potency: 'med-th-potency',
      category: 'med-th-category',
      rack: 'med-th-rack',
      quantity: 'med-th-quantity',
      status: 'med-th-status'
    };
    Object.entries(map).forEach(([field, id]) => {
      const th = document.getElementById(id);
      if (!th) return;
      const icon = th.querySelector('i');
      if (field === state.sortField) {
        th.classList.add('active-sort');
        if (icon) icon.className = state.sortOrder === 'asc' ? 'fas fa-sort-up' : 'fas fa-sort-down';
      } else {
        th.classList.remove('active-sort');
        if (icon) icon.className = 'fas fa-sort';
      }
    });
  }

  function renderList() {
    const tbody = document.getElementById('med-table-body');
    const cardsEl = document.getElementById('med-cards-view');
    const summaryEl = document.getElementById('med-pagination-summary');
    const controlsEl = document.getElementById('med-pagination-controls');
    if (!tbody || !cardsEl) return;

    const totalFiltered = state.filtered.length;
    if (totalFiltered === 0) {
      tbody.innerHTML = '<tr><td colspan="7" style="text-align:center; padding: 35px; color: var(--slate);">No medicines match your current search or filters.</td></tr>';
      cardsEl.innerHTML = '<div style="text-align:center; padding: 35px; color: var(--slate);">No medicines match your current search or filters.</div>';
      if (summaryEl) summaryEl.textContent = 'Showing 0 of 0 medicines';
      if (controlsEl) controlsEl.innerHTML = '';
      return;
    }

    const pageSize = state.pageSize === 'all' ? totalFiltered : Number(state.pageSize);
    const totalPages = Math.max(1, Math.ceil(totalFiltered / pageSize));
    if (state.page > totalPages) state.page = totalPages;

    const startIdx = (state.page - 1) * pageSize;
    const endIdx = Math.min(startIdx + pageSize, totalFiltered);
    const slice = state.filtered.slice(startIdx, endIdx);

    if (summaryEl) {
      summaryEl.textContent = `Showing ${startIdx + 1}–${endIdx} of ${totalFiltered} medicines` +
        (totalFiltered !== state.medicines.length ? ` (filtered from ${state.medicines.length})` : '');
    }

    tbody.innerHTML = slice.map(m => {
      const status = getStockStatus(m);
      const statusMeta = getStatusMeta(status);
      const busy = state.pendingIds.has(m.id);
      const brandBadge = m.brand ? `<span class="med-brand-tag">${escapeHtml(m.brand)}</span>` : '';
      const notesLine = m.notes ? `<div class="med-sub-note">${escapeHtml(m.notes)}</div>` : '';

      return `
        <tr data-med-id="${escapeHtml(m.id)}">
          <td>
            <div style="font-weight: 700; color: var(--navy);">${escapeHtml(m.name)} ${brandBadge}</div>
            ${notesLine}
          </td>
          <td><span class="med-potency-pill">${escapeHtml(m.potency)}</span></td>
          <td>${escapeHtml(m.category)}</td>
          <td style="color: var(--slate); font-size: 0.88rem;">${escapeHtml(m.rack || '-')}</td>
          <td>
            <div class="med-qty-stepper">
              <button type="button" class="med-step-btn" onclick="MedicineTracker.adjustStock('${escapeHtml(m.id)}', -1)" ${busy || m.quantity <= 0 ? 'disabled' : ''} title="Dispense / Decrease 1">-</button>
              <span class="med-qty-val">${Number(m.quantity) || 0}</span>
              <button type="button" class="med-step-btn" onclick="MedicineTracker.adjustStock('${escapeHtml(m.id)}', 1)" ${busy ? 'disabled' : ''} title="Restock / Increase 1">+</button>
            </div>
          </td>
          <td><span class="med-status-badge ${statusMeta.cls}">${statusMeta.label}</span></td>
          <td style="text-align:center; white-space:nowrap;">
            <button type="button" class="btn-action btn-edit" onclick="MedicineTracker.openEditModal('${escapeHtml(m.id)}')" title="Edit Medicine"><i class="fas fa-edit"></i></button>
            <button type="button" class="btn-action btn-delete" onclick="MedicineTracker.deleteMedicine('${escapeHtml(m.id)}')" title="Delete Medicine"><i class="fas fa-trash"></i></button>
          </td>
        </tr>
      `;
    }).join('');

    cardsEl.innerHTML = slice.map(m => {
      const status = getStockStatus(m);
      const statusMeta = getStatusMeta(status);
      const busy = state.pendingIds.has(m.id);
      const brandBadge = m.brand ? `<span class="med-brand-tag">${escapeHtml(m.brand)}</span>` : '';

      return `
        <div class="patient-card med-mobile-card">
          <div class="card-header">
            <span class="med-potency-pill">${escapeHtml(m.potency)}</span>
            <span class="med-status-badge ${statusMeta.cls}">${statusMeta.label}</span>
          </div>
          <span class="card-name">${escapeHtml(m.name)} ${brandBadge}</span>
          <div class="card-meta" style="flex-wrap: wrap; gap: 6px; margin-bottom: 10px;">
            <span class="nhc-meta-chip">${escapeHtml(m.category)}</span>
            <span class="nhc-meta-chip">${escapeHtml(m.rack || 'Main')}</span>
          </div>
          ${m.notes ? `<div style="font-size:0.84rem; color:#475569; margin-bottom:10px; line-height:1.4;">${escapeHtml(m.notes)}</div>` : ''}
          <div style="display:flex; justify-content:space-between; align-items:center; gap:10px; border-top:1px solid #f1f5f9; padding-top:11px;">
            <div class="med-qty-stepper">
              <button type="button" class="med-step-btn" onclick="MedicineTracker.adjustStock('${escapeHtml(m.id)}', -1)" ${busy || m.quantity <= 0 ? 'disabled' : ''}>-</button>
              <span class="med-qty-val">${Number(m.quantity) || 0}</span>
              <button type="button" class="med-step-btn" onclick="MedicineTracker.adjustStock('${escapeHtml(m.id)}', 1)" ${busy ? 'disabled' : ''}>+</button>
            </div>
            <div style="display:flex; gap:8px;">
              <button type="button" class="btn-action btn-edit" onclick="MedicineTracker.openEditModal('${escapeHtml(m.id)}')" title="Edit" aria-label="Edit"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg></button>
              <button type="button" class="btn-action btn-delete" onclick="MedicineTracker.deleteMedicine('${escapeHtml(m.id)}')" title="Delete" aria-label="Delete"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg></button>
            </div>
          </div>
        </div>
      `;
    }).join('');

    if (controlsEl) {
      if (totalPages <= 1) {
        controlsEl.innerHTML = '';
      } else {
        controlsEl.innerHTML = `
          <button type="button" class="med-page-btn" onclick="MedicineTracker.goToPage(${state.page - 1})" ${state.page <= 1 ? 'disabled' : ''}>Prev</button>
          <span style="font-weight:600; font-size:0.9rem; color:var(--navy);">Page ${state.page} of ${totalPages}</span>
          <button type="button" class="med-page-btn" onclick="MedicineTracker.goToPage(${state.page + 1})" ${state.page >= totalPages ? 'disabled' : ''}>Next</button>
        `;
      }
    }
  }

  async function loadMedicines(force = false) {
    if (state.loading) return;
    if (state.loaded && !force) {
      applyFiltersAndSort();
      return;
    }

    let token = null;
    try {
      token = sessionStorage.getItem('trackerAuth') || localStorage.getItem('trackerAuthPersistent');
    } catch (_) {}
    if (!token) return;

    state.loading = true;
    const tbody = document.getElementById('med-table-body');
    if (tbody) {
      tbody.innerHTML = '<tr><td colspan="7" style="text-align:center; padding: 30px;"><i class="fas fa-spinner fa-spin"></i> Loading homeopathy medicine inventory...</td></tr>';
    }

    const doFetch = window.nhcSafeFetch || fetch;
    try {
      const res = await doFetch(API_URL, { headers: getAuthHeaders() }, 15000);
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Failed to load medicines');

      state.medicines = Array.isArray(data.medicines) ? data.medicines.filter(m => m && m.id && m.name) : [];
      state.loaded = true;
      try {
        localStorage.setItem('nhc_cache_medicines', JSON.stringify({ ts: Date.now(), medicines: state.medicines }));
      } catch (e) {}
      populateDropdowns();
      updateKPIs();
      applyFiltersAndSort();
      if (data.initialized) {
        showToast(`Initialized medicine inventory with ${state.medicines.length} medicines.`);
      }
    } catch (err) {
      console.error('Load medicines error:', err);
      let restoredOffline = false;
      try {
        const cached = JSON.parse(localStorage.getItem('nhc_cache_medicines') || 'null');
        if (cached && Array.isArray(cached.medicines) && cached.medicines.length) {
          state.medicines = cached.medicines.filter(m => m && m.id && m.name);
          state.loaded = true;
          populateDropdowns();
          updateKPIs();
          applyFiltersAndSort();
          restoredOffline = true;
          showToast('Offline cache loaded — changes disabled until online.', true);
        }
      } catch (e) {}
      const msg = (err && err.name === 'AbortError') ? 'Request timed out. Check connection.' : (err?.message || 'Unable to load medicines');
      if (!restoredOffline && tbody) {
        tbody.innerHTML = `<tr><td colspan="7" style="text-align:center; color:#fda4af; padding: 30px;">${escapeHtml(msg)}</td></tr>`;
      }
      if (!restoredOffline) showToast(msg, true);
    } finally {
      state.loading = false;
    }
  }

  async function adjustStock(id, delta) {
    if (state.pendingIds.has(id)) return;
    const med = state.medicines.find(m => m.id === id);
    if (!med) return;

    const prevQty = Number(med.quantity) || 0;
    const nextQty = Math.max(0, prevQty + delta);
    if (nextQty === prevQty) return;

    state.pendingIds.add(id);
    med.quantity = nextQty;
    updateKPIs();
    renderList();

    const doFetch = window.nhcSafeFetch || fetch;
    try {
      const res = await doFetch(API_URL, {
        method: 'PUT',
        headers: getAuthHeaders(),
        body: JSON.stringify({ id, delta })
      }, 15000);
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Failed to update stock');

      if (Array.isArray(data.medicines)) {
        state.medicines = data.medicines.filter(m => m && m.id && m.name);
      }
      try {
        localStorage.setItem('nhc_cache_medicines', JSON.stringify({ ts: Date.now(), medicines: state.medicines }));
      } catch (e) {}
      updateKPIs();
      applyFiltersAndSort();
      showToast(`${med.name} (${med.potency}) stock updated to ${nextQty}.`);
    } catch (err) {
      med.quantity = prevQty;
      updateKPIs();
      renderList();
      showToast((err && err.name === 'AbortError') ? 'Request timed out' : (err?.message || 'Update failed'), true);
    } finally {
      state.pendingIds.delete(id);
      renderList();
    }
  }

  function openAddModal() {
    const modal = document.getElementById('medicine-modal');
    const form = document.getElementById('medicine-form');
    if (!modal || !form) return;

    form.reset();
    document.getElementById('med-edit-id').value = '';
    document.getElementById('med-modal-title').innerHTML = '<i class="fas fa-plus-circle"></i> Add New Medicine';
    document.getElementById('med-save-btn').textContent = 'Add Medicine to Stock';
    document.getElementById('med-form-qty').value = '1';
    document.getElementById('med-form-min').value = '0';
    document.getElementById('med-duplicate-hint').classList.add('hidden');
    modal.classList.add('active');
    document.getElementById('med-form-name').focus();
  }

  function openEditModal(id) {
    const med = state.medicines.find(m => m.id === id);
    const modal = document.getElementById('medicine-modal');
    if (!med || !modal) return;

    document.getElementById('med-edit-id').value = med.id;
    document.getElementById('med-modal-title').innerHTML = '<i class="fas fa-edit"></i> Edit Medicine';
    document.getElementById('med-save-btn').textContent = 'Save Medicine Changes';

    document.getElementById('med-form-name').value = med.name || '';
    document.getElementById('med-form-potency').value = med.potency || '30';
    document.getElementById('med-form-category').value = med.category || 'Dilution (Liquid)';
    document.getElementById('med-form-brand').value = med.brand || '';
    document.getElementById('med-form-rack').value = med.rack || '';
    document.getElementById('med-form-qty').value = med.quantity ?? 1;
    document.getElementById('med-form-min').value = med.minStock ?? 0;
    document.getElementById('med-form-notes').value = med.notes || '';
    document.getElementById('med-duplicate-hint').classList.add('hidden');

    modal.classList.add('active');
  }

  function closeModal() {
    const modal = document.getElementById('medicine-modal');
    if (modal) modal.classList.remove('active');
  }

  function checkDuplicateHint() {
    const editId = document.getElementById('med-edit-id')?.value || '';
    const hint = document.getElementById('med-duplicate-hint');
    if (!hint || editId) {
      if (hint) hint.classList.add('hidden');
      return;
    }

    const name = (document.getElementById('med-form-name')?.value || '').trim().toLowerCase();
    const potency = (document.getElementById('med-form-potency')?.value || '').trim();
    const category = (document.getElementById('med-form-category')?.value || '').trim();
    if (!name) {
      hint.classList.add('hidden');
      return;
    }

    const match = state.medicines.find(m =>
      m.name.toLowerCase() === name && m.potency === potency && m.category === category
    );
    if (match) {
      hint.textContent = `Note: "${match.name}" (${match.potency}, ${match.category}) already exists in ${match.rack || 'inventory'} (Qty: ${match.quantity}).`;
      hint.classList.remove('hidden');
    } else {
      hint.classList.add('hidden');
    }
  }

  async function handleFormSubmit(e) {
    e.preventDefault();
    const saveBtn = document.getElementById('med-save-btn');
    const editId = document.getElementById('med-edit-id').value.trim();
    const isEdit = Boolean(editId);

    const payload = {
      name: document.getElementById('med-form-name').value.trim(),
      potency: document.getElementById('med-form-potency').value.trim(),
      category: document.getElementById('med-form-category').value.trim(),
      brand: document.getElementById('med-form-brand').value.trim(),
      rack: document.getElementById('med-form-rack').value.trim(),
      quantity: Number(document.getElementById('med-form-qty').value),
      minStock: Number(document.getElementById('med-form-min').value),
      notes: document.getElementById('med-form-notes').value.trim()
    };

    if (!payload.name) {
      showToast('Please enter a medicine name.', true);
      return;
    }

    if (isEdit) payload.id = editId;

    saveBtn.disabled = true;
    saveBtn.textContent = 'Saving to Cloud...';

    const doFetch = window.nhcSafeFetch || fetch;
    try {
      const res = await doFetch(API_URL, {
        method: isEdit ? 'PUT' : 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify(payload)
      }, 15000);
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Failed to save medicine');

      if (Array.isArray(data.medicines)) {
        state.medicines = data.medicines.filter(m => m && m.id && m.name);
      }
      populateDropdowns();
      updateKPIs();
      applyFiltersAndSort();
      closeModal();
      showToast(isEdit ? `Updated ${payload.name} (${payload.potency}).` : `Added ${payload.name} (${payload.potency}) to stock.`);
    } catch (err) {
      showToast((err && err.name === 'AbortError') ? 'Save timed out. Check connection.' : (err?.message || 'Save failed'), true);
    } finally {
      saveBtn.disabled = false;
      saveBtn.textContent = isEdit ? 'Save Medicine Changes' : 'Add Medicine to Stock';
    }
  }

  async function deleteMedicine(id) {
    const med = state.medicines.find(m => m.id === id);
    if (!med) return;

    const ok = window.NHC_UI
      ? await window.NHC_UI.confirm(`Delete "${med.name}" (${med.potency} - ${med.category}) from inventory?`, {
          title: 'Delete Medicine',
          confirmText: 'Delete',
          danger: true
        })
      : confirm(`Delete "${med.name}" (${med.potency} - ${med.category}) from inventory?`);
    if (!ok) {
      return;
    }

    const doFetch = window.nhcSafeFetch || fetch;
    try {
      const res = await doFetch(API_URL, {
        method: 'DELETE',
        headers: getAuthHeaders(),
        body: JSON.stringify({ id })
      }, 15000);
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Delete failed');

      state.medicines = Array.isArray(data.medicines)
        ? data.medicines.filter(m => m && m.id && m.name)
        : state.medicines.filter(m => m.id !== id);
      populateDropdowns();
      updateKPIs();
      applyFiltersAndSort();
      showToast(`Deleted ${med.name} (${med.potency}).`);
    } catch (err) {
      showToast((err && err.name === 'AbortError') ? 'Delete timed out' : (err?.message || 'Delete failed'), true);
    }
  }

  function exportCSV() {
    const rowsToExport = state.filtered.length > 0 ? state.filtered : state.medicines;
    if (!rowsToExport.length) {
      showToast('No medicines to export.', true);
      return;
    }

    const headers = ['ID', 'Name', 'Potency', 'Category', 'Brand', 'Rack', 'Quantity', 'MinStock', 'Status', 'Notes', 'UpdatedAt'];
    const escapeCsv = (val) => {
      const s = String(val ?? '').replace(/"/g, '""');
      return /[",\n]/.test(s) ? `"${s}"` : s;
    };

    const lines = [headers.join(',')];
    for (const m of rowsToExport) {
      const st = getStatusMeta(getStockStatus(m)).label;
      lines.push([
        m.id, m.name, m.potency, m.category, m.brand, m.rack,
        m.quantity, m.minStock, st, m.notes, m.updatedAt
      ].map(escapeCsv).join(','));
    }

    const csvContent = lines.join('\n');
    try {
      const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      const dateStr = new Date().toISOString().split('T')[0];
      a.href = url;
      a.download = `nhc_medicines_${dateStr}.csv`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => { try { URL.revokeObjectURL(url); } catch (_) {} }, 1000);
      if (window.NHC_IS_MOBILE_APP && navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(csvContent).catch(() => {});
        showToast(`Exported & copied ${rowsToExport.length} medicines CSV.`);
      } else {
        showToast(`Exported ${rowsToExport.length} medicines to CSV.`);
      }
    } catch (err) {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(csvContent).then(() => {
          showToast(`Copied ${rowsToExport.length} medicines CSV to clipboard.`);
        }).catch(() => showToast('Unable to export CSV on this device.', true));
      } else {
        showToast('Unable to export CSV on this device.', true);
      }
    }
  }

  function resetFilters() {
    const search = document.getElementById('med-search');
    const cat = document.getElementById('med-category-filter');
    const pot = document.getElementById('med-potency-filter');
    const rack = document.getElementById('med-rack-filter');
    const status = document.getElementById('med-status-filter');
    if (search) search.value = '';
    if (cat) cat.value = 'all';
    if (pot) pot.value = 'all';
    if (rack) rack.value = 'all';
    if (status) status.value = 'all';
    state.letterFilter = 'all';
    state.page = 1;
    buildAlphaBar();
    applyFiltersAndSort();
  }

  function filterByStatus(status) {
    const statusSelect = document.getElementById('med-status-filter');
    if (statusSelect) statusSelect.value = status;
    state.page = 1;
    applyFiltersAndSort();
  }

  function sortBy(field) {
    if (state.sortField === field) {
      state.sortOrder = state.sortOrder === 'asc' ? 'desc' : 'asc';
    } else {
      state.sortField = field;
      state.sortOrder = 'asc';
    }
    state.page = 1;
    applyFiltersAndSort();
  }

  function goToPage(page) {
    state.page = Math.max(1, page);
    renderList();
  }

  function init() {
    buildAlphaBar();

    const searchInput = document.getElementById('med-search');
    if (searchInput) {
      searchInput.addEventListener('input', () => {
        state.page = 1;
        applyFiltersAndSort();
      });
    }

    ['med-category-filter', 'med-potency-filter', 'med-rack-filter', 'med-status-filter'].forEach(id => {
      const el = document.getElementById(id);
      if (el) {
        el.addEventListener('change', () => {
          state.page = 1;
          applyFiltersAndSort();
        });
      }
    });

    const pageSizeSelect = document.getElementById('med-page-size');
    if (pageSizeSelect) {
      pageSizeSelect.addEventListener('change', () => {
        state.pageSize = pageSizeSelect.value === 'all' ? 'all' : Number(pageSizeSelect.value);
        state.page = 1;
        renderList();
      });
    }

    const form = document.getElementById('medicine-form');
    if (form) form.addEventListener('submit', handleFormSubmit);

    ['med-form-name', 'med-form-potency', 'med-form-category'].forEach(id => {
      const el = document.getElementById(id);
      if (el) el.addEventListener('input', checkDuplicateHint);
    });
  }

  document.addEventListener('DOMContentLoaded', init);

  function getMedicines() {
    if (Array.isArray(state.medicines) && state.medicines.length > 0) {
      return state.medicines.slice();
    }
    try {
      const cached = JSON.parse(localStorage.getItem('nhc_cache_medicines') || 'null');
      if (cached && Array.isArray(cached.medicines)) return cached.medicines;
    } catch (_) {}
    return [];
  }

  window.MedicineTracker = {
    loadMedicines,
    getMedicines,
    openAddModal,
    openEditModal,
    closeModal,
    adjustStock,
    deleteMedicine,
    resetFilters,
    filterByStatus,
    sortBy,
    goToPage,
    exportCSV
  };
})();
