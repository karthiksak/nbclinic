/**
 * Noble Homoeopathy Clinic — Diet Plans & Payment Integration
 * Seamless UPI Instant Payments (GPay / PhonePe / Paytm / QR) + Razorpay Ready
 */

// Global state
let currentSelectedPlanId = null;
let allDietPlans = [];

// Initialize once DOM is ready
document.addEventListener('DOMContentLoaded', () => {
  // Load plans from embedded JSON
  const dataScript = document.getElementById('diet-plans-data');
  if (dataScript) {
    try {
      allDietPlans = JSON.parse(dataScript.textContent);
    } catch (e) {
      console.error('Error parsing diet plans data:', e);
    }
  }

  // Update card buttons based on local storage
  updatePurchasedButtons();

  // Setup category filters
  setupFilters();

  // Check URL params (e.g. ?plan=weight-loss)
  const urlParams = new URLSearchParams(window.location.search);
  const targetPlan = urlParams.get('plan');
  if (targetPlan) {
    const card = document.getElementById(`diet-card-${targetPlan}`);
    if (card) {
      card.scrollIntoView({ behavior: 'smooth', block: 'center' });
      card.style.borderColor = 'var(--primary)';
    }
  }
});

// Category filtering
function setupFilters() {
  const filterBtns = document.querySelectorAll('.diet-filter-btn');
  const cards = document.querySelectorAll('.diet-card');

  filterBtns.forEach(btn => {
    btn.addEventListener('click', () => {
      filterBtns.forEach(b => b.classList.remove('active'));
      btn.classList.add('active');

      const filter = btn.getAttribute('data-filter');

      cards.forEach(card => {
        if (filter === 'all' || card.getAttribute('data-category') === filter) {
          card.style.display = 'flex';
          card.style.animation = 'fadeIn 0.3s ease';
        } else {
          card.style.display = 'none';
        }
      });
    });
  });
}

const unlockedPlanCache = {};

function getDietTokens() {
  try {
    const data = localStorage.getItem('nhc_diet_tokens');
    return data ? JSON.parse(data) : {};
  } catch (e) {
    return {};
  }
}

// Check purchased plans in localStorage (requires server-issued token)
function getPurchasedPlans() {
  const tokens = getDietTokens();
  return Object.keys(tokens).filter(k => Boolean(tokens[k]));
}

function clearPurchasedPlanToken(planId) {
  try {
    const tokens = getDietTokens();
    delete tokens[planId];
    localStorage.setItem('nhc_diet_tokens', JSON.stringify(tokens));
    const legacy = JSON.parse(localStorage.getItem('nhc_purchased_plans') || '[]').filter(id => id !== planId);
    localStorage.setItem('nhc_purchased_plans', JSON.stringify(legacy));
  } catch (e) {
    console.warn('Storage warning:', e);
  }
  updatePurchasedButtons();
}

function savePurchasedPlan(planId, details = {}, accessToken = null, unlockedPlan = null) {
  try {
    if (accessToken) {
      const tokens = getDietTokens();
      tokens[planId] = accessToken;
      localStorage.setItem('nhc_diet_tokens', JSON.stringify(tokens));
    }
    if (unlockedPlan) {
      unlockedPlanCache[planId] = unlockedPlan;
    }
    const plans = getPurchasedPlans();
    if (accessToken && !plans.includes(planId)) {
      plans.push(planId);
    }
    localStorage.setItem('nhc_purchased_plans', JSON.stringify(plans));
    const records = JSON.parse(localStorage.getItem('nhc_orders') || '[]');
    records.push({
      planId,
      date: new Date().toISOString(),
      method: details.method,
      name: details.name,
      phone: details.phone,
      refId: details.paymentId || details.utr
    });
    localStorage.setItem('nhc_orders', JSON.stringify(records));
  } catch (e) {
    console.warn('Storage warning:', e);
  }
  updatePurchasedButtons();
}

function getDietApiUrl() {
  return window.NHC_API_URL ? window.NHC_API_URL('/api/diet-orders') : '/api/diet-orders';
}

async function ensureUnlockedPlan(planId) {
  if (unlockedPlanCache[planId]) return unlockedPlanCache[planId];
  const tokens = getDietTokens();
  const accessToken = tokens[planId];
  if (!accessToken) return null;

  try {
    const res = await fetch(getDietApiUrl(), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'get-content', planId, accessToken })
    });
    const data = await res.json();
    if (!res.ok || !data.unlockedPlan) {
      clearPurchasedPlanToken(planId);
      return null;
    }
    unlockedPlanCache[planId] = data.unlockedPlan;
    return data.unlockedPlan;
  } catch (e) {
    console.error('Error loading unlocked plan:', e);
    return null;
  }
}

function updatePurchasedButtons() {
  const purchased = getPurchasedPlans();
  purchased.forEach(planId => {
    const btn = document.getElementById(`btn-buy-${planId}`);
    if (btn) {
      btn.innerHTML = '<i class="fas fa-check-circle"></i> View / Download';
      btn.classList.add('btn-purchased-active');
      btn.onclick = () => openReader(planId);
    }
  });
}

// ══════════════════════════════════════
// ── Modal Handlers
// ══════════════════════════════════════
function closeModal(modalId) {
  const modal = document.getElementById(modalId);
  if (modal) {
    modal.classList.remove('active');
  }
}

// Close on clicking outside modal card
window.addEventListener('click', (e) => {
  if (e.target.classList.contains('diet-modal-overlay')) {
    e.target.classList.remove('active');
  }
});

// Close on Escape key
window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    document.querySelectorAll('.diet-modal-overlay.active').forEach(m => m.classList.remove('active'));
  }
});

// ══════════════════════════════════════
// ── Preview Sample Modal (Canva Slides + Teaser)
// ══════════════════════════════════════
let currentSampleSlideIdx = 0;

function renderSampleSlide(plan) {
  const slides = plan.sampleSlides || [];
  if (!slides.length) return '';

  const slide = slides[currentSampleSlideIdx] || slides[0];
  return `
    <div class="sample-carousel">
      <div class="sample-carousel-top">
        <span class="sample-carousel-badge">
          <i class="fas fa-images"></i> Visual Canva Sample Demo (Pages 1–${slides.length} of 10)
        </span>
        <span class="sample-slide-counter">Slide ${currentSampleSlideIdx + 1} / ${slides.length}</span>
      </div>

      <div class="sample-slide-stage">
        <img src="${slide.src}" alt="${slide.title}" loading="eager">
      </div>
      <p class="sample-slide-caption">${slide.title}</p>

      <div class="sample-slide-controls">
        <button type="button" class="sample-nav-btn" id="sample-prev-btn" ${currentSampleSlideIdx === 0 ? 'disabled' : ''}>
          <i class="fas fa-chevron-left"></i> Prev
        </button>
        <div class="sample-dots">
          ${slides.map((_, idx) => `<button type="button" class="sample-dot ${idx === currentSampleSlideIdx ? 'active' : ''}" data-slide-idx="${idx}" aria-label="View sample slide ${idx + 1}"></button>`).join('')}
        </div>
        <button type="button" class="sample-nav-btn" id="sample-next-btn" ${currentSampleSlideIdx === slides.length - 1 ? 'disabled' : ''}>
          Next <i class="fas fa-chevron-right"></i>
        </button>
      </div>
    </div>
  `;
}

function bindSampleCarouselEvents(plan) {
  const prevBtn = document.getElementById('sample-prev-btn');
  const nextBtn = document.getElementById('sample-next-btn');
  const dots = document.querySelectorAll('.sample-dot');
  const slides = plan.sampleSlides || [];

  if (prevBtn) {
    prevBtn.onclick = () => {
      if (currentSampleSlideIdx > 0) {
        currentSampleSlideIdx--;
        updateSampleCarousel(plan);
      }
    };
  }
  if (nextBtn) {
    nextBtn.onclick = () => {
      if (currentSampleSlideIdx < slides.length - 1) {
        currentSampleSlideIdx++;
        updateSampleCarousel(plan);
      }
    };
  }
  dots.forEach(dot => {
    dot.onclick = () => {
      const idx = parseInt(dot.getAttribute('data-slide-idx'), 10);
      if (!Number.isNaN(idx)) {
        currentSampleSlideIdx = idx;
        updateSampleCarousel(plan);
      }
    };
  });
}

function updateSampleCarousel(plan) {
  const container = document.getElementById('preview-carousel-slot');
  if (!container) return;
  container.innerHTML = renderSampleSlide(plan);
  bindSampleCarouselEvents(plan);
}

function openPreview(planId) {
  const plan = allDietPlans.find(p => p.id === planId);
  if (!plan) return;

  currentSampleSlideIdx = 0;
  document.getElementById('preview-title').innerText = plan.title;
  document.getElementById('preview-category').innerText = plan.category;
  document.getElementById('preview-tagline').innerText = plan.tagline;

  const hasSlides = Array.isArray(plan.sampleSlides) && plan.sampleSlides.length > 0;
  const sampleBody = document.getElementById('preview-sample-content');

  sampleBody.innerHTML = `
    ${hasSlides ? `<div id="preview-carousel-slot">${renderSampleSlide(plan)}</div>` : ''}

    <div class="reader-section" style="border-left-color: #10b981; margin-bottom: 0;">
      <h4><i class="fas fa-lock-open" style="color:#10b981;"></i> Included When You Unlock the Full Paid Guide (₹${plan.price}):</h4>
      <ul class="reader-list">
        ${plan.includes.map(inc => `<li><i class="fas fa-check" style="color:#10b981; margin-right:6px;"></i> ${inc}</li>`).join('')}
      </ul>
    </div>
  `;

  if (hasSlides) {
    bindSampleCarouselEvents(plan);
  }

  // Setup CTA inside preview
  const previewBuyBtn = document.getElementById('preview-btn-buy');
  if (previewBuyBtn) {
    previewBuyBtn.innerHTML = `<i class="fas fa-lock-open"></i> Unlock Complete Bilingual Guide for ₹${plan.price}`;
    previewBuyBtn.onclick = () => {
      closeModal('diet-preview-modal');
      openCheckout(planId);
    };
  }

  document.getElementById('diet-preview-modal').classList.add('active');
}

// ══════════════════════════════════════
// ── Checkout & Payment Modal
// ══════════════════════════════════════
function openCheckout(planId) {
  // If already purchased, go straight to reader
  const purchased = getPurchasedPlans();
  if (purchased.includes(planId)) {
    openReader(planId);
    return;
  }

  const plan = allDietPlans.find(p => p.id === planId);
  if (!plan) return;
  currentSelectedPlanId = planId;

  // Set modal texts
  document.getElementById('checkout-plan-title').innerText = plan.title;
  document.getElementById('checkout-plan-category').innerText = plan.category;
  document.getElementById('checkout-amount-pill').innerText = `₹${plan.price}`;

  // Reset views
  document.getElementById('checkout-step-pay').style.display = 'block';
  document.getElementById('checkout-step-success').style.display = 'none';

  // Config values (from site data)
  const upiId = window.NHC_CONFIG?.upi_id || '6383095276@upi';
  const upiName = window.NHC_CONFIG?.upi_name || 'Noble Homoeopathy Clinic';
  const amount = plan.price || 39;
  const note = `Diet Plan: ${plan.title.substring(0, 25)}`;

  // Update UPI display ID
  const upiIdEl = document.getElementById('display-upi-id');
  if (upiIdEl) upiIdEl.innerText = upiId;

  // Build standard UPI URI
  const upiUri = `upi://pay?pa=${upiId}&pn=${encodeURIComponent(upiName)}&am=${amount}&cu=INR&tn=${encodeURIComponent(note)}`;

  // Generate dynamic QR code image 100% locally in-browser (no external third-party API)
  const qrImg = document.getElementById('checkout-upi-qr');
  if (qrImg && typeof window.qrcode === 'function') {
    const qr = window.qrcode(0, 'M');
    qr.addData(upiUri);
    qr.make();
    qrImg.src = qr.createDataURL(6, 2);
  }

  // Configure 1-Tap Mobile Intent Buttons
  const btnGpay = document.getElementById('btn-upi-gpay');
  const btnPhonepe = document.getElementById('btn-upi-phonepe');
  const btnPaytm = document.getElementById('btn-upi-paytm');
  const btnGeneric = document.getElementById('btn-upi-generic');

  if (btnGpay) btnGpay.href = `tez://upi/pay?pa=${upiId}&pn=${encodeURIComponent(upiName)}&am=${amount}&cu=INR&tn=${encodeURIComponent(note)}`;
  if (btnPhonepe) btnPhonepe.href = `phonepe://pay?pa=${upiId}&pn=${encodeURIComponent(upiName)}&am=${amount}&cu=INR&tn=${encodeURIComponent(note)}`;
  if (btnPaytm) btnPaytm.href = `paytmmp://pay?pa=${upiId}&pn=${encodeURIComponent(upiName)}&am=${amount}&cu=INR&tn=${encodeURIComponent(note)}`;
  if (btnGeneric) btnGeneric.href = upiUri;

  // Always keep Razorpay Checkout tab available (server supplies keyId on create-order)
  const rzpTab = document.getElementById('tab-btn-razorpay');
  if (rzpTab) {
    rzpTab.style.display = 'flex';
  }

  // Switch to UPI tab by default
  switchPaymentTab('upi');

  // Open modal
  document.getElementById('diet-checkout-modal').classList.add('active');
}

// Payment method tab switching
function switchPaymentTab(tabName) {
  const upiTabBtn = document.getElementById('tab-btn-upi');
  const rzpTabBtn = document.getElementById('tab-btn-razorpay');
  const upiView = document.getElementById('payment-view-upi');
  const rzpView = document.getElementById('payment-view-razorpay');

  if (tabName === 'upi') {
    if (upiTabBtn) upiTabBtn.classList.add('active');
    if (rzpTabBtn) rzpTabBtn.classList.remove('active');
    if (upiView) upiView.style.display = 'block';
    if (rzpView) rzpView.style.display = 'none';
  } else {
    if (upiTabBtn) upiTabBtn.classList.remove('active');
    if (rzpTabBtn) rzpTabBtn.classList.add('active');
    if (upiView) upiView.style.display = 'none';
    if (rzpView) rzpView.style.display = 'block';
  }
}

function uiAlert(msg, title = 'Diet Guide') {
  if (window.NHC_UI && typeof window.NHC_UI.alert === 'function') {
    return window.NHC_UI.alert(msg, title);
  }
  alert(msg);
}

// Copy UPI ID to clipboard
function copyUpiId() {
  const upiId = window.NHC_CONFIG?.upi_id || '6383095276@upi';
  navigator.clipboard.writeText(upiId).then(() => {
    const copyBtn = document.getElementById('btn-copy-upi-text');
    if (copyBtn) {
      const orig = copyBtn.innerText;
      copyBtn.innerText = 'Copied!';
      setTimeout(() => { copyBtn.innerText = orig; }, 2000);
    }
    if (window.NHC_UI) window.NHC_UI.toast(`Copied UPI ID: ${upiId}`, 'success');
  }).catch(() => {
    uiAlert(`UPI ID: ${upiId}`, 'Copy UPI ID');
  });
}

// Razorpay standard checkout trigger (server order + cryptographic signature check)
async function payWithRazorpay() {
  const plan = allDietPlans.find(p => p.id === currentSelectedPlanId);
  if (!plan) return;

  const nameInput = document.getElementById('customer-name')?.value.trim() || 'Patient';
  const phoneInput = document.getElementById('customer-phone')?.value.trim().replace(/\D/g, '') || '';

  if (phoneInput.length < 10) {
    await uiAlert('Please enter your 10-digit Mobile / WhatsApp Number above before proceeding to payment.');
    const phoneEl = document.getElementById('customer-phone');
    if (phoneEl) phoneEl.focus();
    return;
  }

  try {
    const orderRes = await fetch(getDietApiUrl(), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'create-order', planId: plan.id })
    });
    const orderData = await orderRes.json();
    if (!orderRes.ok || !orderData.orderId || !orderData.keyId) {
      await uiAlert(orderData.error || 'Unable to start Razorpay checkout. Please try UPI QR or contact clinic.');
      return;
    }

    const options = {
      key: orderData.keyId,
      order_id: orderData.orderId,
      amount: orderData.amount,
      currency: orderData.currency || 'INR',
      name: 'Noble Homoeopathy Clinic',
      description: `Clinical Diet Plan: ${plan.title}`,
      image: '/images/logo.png',
      prefill: {
        name: nameInput,
        contact: phoneInput
      },
      theme: {
        color: '#0ea5e9'
      },
      handler: async function (response) {
        try {
          const verifyRes = await fetch(getDietApiUrl(), {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              action: 'verify-payment',
              planId: plan.id,
              razorpay_order_id: response.razorpay_order_id,
              razorpay_payment_id: response.razorpay_payment_id,
              razorpay_signature: response.razorpay_signature,
              customerName: nameInput,
              customerPhone: phoneInput,
              timestamp: new Date().toISOString()
            })
          });
          const verifyData = await verifyRes.json();
          if (!verifyRes.ok || !verifyData.accessToken) {
            await uiAlert(verifyData.error || 'Payment verification failed. Contact clinic with your payment ID.');
            return;
          }

          handlePaymentSuccess(
            plan.id,
            {
              method: 'Razorpay',
              paymentId: response.razorpay_payment_id,
              name: nameInput,
              phone: phoneInput
            },
            verifyData.accessToken,
            verifyData.unlockedPlan
          );
        } catch (err) {
          await uiAlert('Network error verifying payment. Please contact clinic with your Payment ID.');
        }
      }
    };

    const rzp = new window.Razorpay(options);
    rzp.open();
  } catch (err) {
    await uiAlert('Unable to reach payment server. Please check your connection and try again.');
  }
}

// Direct UPI Confirmation handler (requires valid 12-digit UTR)
async function confirmUpiPayment() {
  const nameInput = document.getElementById('customer-name');
  const phoneInput = document.getElementById('customer-phone');
  const utrInput = document.getElementById('customer-utr');
  const btn = document.getElementById('btn-confirm-upi');

  const name = nameInput ? nameInput.value.trim() : '';
  const phone = phoneInput ? phoneInput.value.trim().replace(/\D/g, '') : '';
  const utr = utrInput ? utrInput.value.trim().replace(/\s+/g, '') : '';

  if (phone.length < 10) {
    await uiAlert('Please enter your 10-digit Mobile / WhatsApp Number to unlock your guide.');
    if (phoneInput) phoneInput.focus();
    return;
  }

  if (!/^\d{12}$/.test(utr)) {
    await uiAlert('Please complete the ₹' + (allDietPlans.find(p => p.id === currentSelectedPlanId)?.price || 39) + ' UPI payment first and enter the 12-digit UPI Ref / UTR Number from GPay, PhonePe, or Paytm.');
    if (utrInput) utrInput.focus();
    return;
  }

  const origHtml = btn ? btn.innerHTML : '';
  if (btn) {
    btn.disabled = true;
    btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Verifying UTR...';
  }

  try {
    const res = await fetch(getDietApiUrl(), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'record-upi-order',
        planId: currentSelectedPlanId,
        customerName: name || 'Valued Patient',
        customerPhone: phone,
        utr,
        timestamp: new Date().toISOString()
      })
    });
    const data = await res.json();
    if (!res.ok || !data.accessToken) {
      await uiAlert(data.error || 'Could not verify UTR. Please double-check the 12-digit UTR number.');
      return;
    }

    handlePaymentSuccess(
      currentSelectedPlanId,
      {
        method: 'UPI',
        name: name || 'Valued Patient',
        phone,
        utr
      },
      data.accessToken,
      data.unlockedPlan
    );
  } catch (err) {
    await uiAlert('Network error verifying order. Please try again.');
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.innerHTML = origHtml;
    }
  }
}

// Handle payment success
function handlePaymentSuccess(planId, details = {}, accessToken = null, unlockedPlan = null) {
  const plan = allDietPlans.find(p => p.id === planId);
  if (!plan) return;

  // Save signed access token & cache unlocked content
  savePurchasedPlan(planId, details, accessToken, unlockedPlan);

  // Transition UI to success view
  document.getElementById('checkout-step-pay').style.display = 'none';
  document.getElementById('checkout-step-success').style.display = 'block';

  document.getElementById('success-plan-name').innerText = plan.title;

  // Configure success buttons
  const btnPdf = document.getElementById('btn-success-pdf');
  const btnView = document.getElementById('btn-success-view');
  const btnWa = document.getElementById('btn-success-whatsapp');

  if (btnPdf) btnPdf.onclick = () => printDietPlan(planId);
  if (btnView) btnView.onclick = () => {
    closeModal('diet-checkout-modal');
    openReader(planId);
  };

  if (btnWa) {
    const docPhone = window.NHC_CONFIG?.whatsapp_phone || '916383095276';
    const waText = `Hello Dr. Kokhila, I purchased the "${plan.title}" (₹${plan.price || 39}) for ${details.name || 'Patient'} (Mobile: ${details.phone || ''}, Ref: ${details.paymentId || details.utr || ''}). Please send me any additional clinic tips on WhatsApp.`;
    btnWa.href = `https://wa.me/${docPhone}?text=${encodeURIComponent(waText)}`;
  }
}

// ══════════════════════════════════════
// ── Full Plan Reader Modal (Bilingual English + Tamil)
// ══════════════════════════════════════
function buildLanguageSectionHtml(langData, badgeLabel, accentColor) {
  return `
    <div class="reader-section" style="border-left-color: ${accentColor};">
      <h4><i class="fas fa-heart-pulse" style="color:${accentColor};"></i> ${langData.title} <span style="font-size:0.75rem; background:#e0f2fe; color:#0369a1; padding:2px 8px; border-radius:99px; margin-left:auto;">${badgeLabel}</span></h4>
      <p style="color:#475569; font-weight:600; margin:0 0 12px; font-size:0.95rem;">${langData.subtitle}</p>
      <div class="reader-habit-grid">
        ${langData.habits.map(h => `
          <div class="reader-habit-card">
            <h5>${h.title}</h5>
            <ul>${h.points.map(pt => `<li>${pt}</li>`).join('')}</ul>
          </div>
        `).join('')}
      </div>
    </div>

    <div class="reader-section" style="border-left-color: #ef4444; background: #fef2f2;">
      <h4 style="color:#b91c1c;"><i class="fas fa-triangle-exclamation" style="color:#ef4444;"></i> ${langData.importantReminder.heading}</h4>
      <p style="margin:0; color:#7f1d1d; font-size:0.93rem; line-height:1.55;">${langData.importantReminder.text}</p>
    </div>

    <div class="reader-section" style="border-left-color: #f59e0b;">
      <h4><i class="fas fa-list-check" style="color:#d97706;"></i> Additional Key Habits &amp; Meal Guidance</h4>
      <div class="reader-habit-grid">
        ${langData.additionalPoints.map(ap => `
          <div class="reader-habit-card">
            <h5>${ap.title}</h5>
            <ul>${ap.points.map(pt => `<li>${pt}</li>`).join('')}</ul>
          </div>
        `).join('')}
      </div>
    </div>

    <div class="reader-section" style="border-left-color: #10b981;">
      <h4><i class="fas fa-utensils" style="color:#10b981;"></i> ${langData.mealPlanHeading}</h4>
      ${langData.mealPlan.map(row => `
        <div class="reader-meal-row">
          <div class="reader-meal-time">${row.time}</div>
          <div class="reader-meal-desc">${row.meal}</div>
        </div>
      `).join('')}
    </div>
  `;
}

function buildBonusSlidesReaderHtml(bonusSlides) {
  if (!Array.isArray(bonusSlides) || !bonusSlides.length) return '';
  return `
    <div class="reader-section" style="border-left-color: #f59e0b;">
      <h4><i class="fas fa-gift" style="color:#d97706;"></i> Bonus: Complete Illustrated Canva Guide (${bonusSlides.length} Visual Slides)</h4>
      <p style="color:#475569; font-size:0.9rem; margin:0 0 14px;">All ${bonusSlides.length} visual Canva slides are included as a bonus with your guide and automatically appended at the end when you click <strong>Print / Save as PDF</strong>.</p>
      <div style="display:grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 14px;">
        ${bonusSlides.map(s => `
          <div style="background:#ffffff; border:1px solid #e2e8f0; border-radius:8px; overflow:hidden;">
            <img src="${s.src}" alt="${s.title}" style="width:100%; height:auto; display:block;" loading="lazy">
            <div style="padding:8px 10px; font-size:0.82rem; font-weight:600; color:#0f172a; border-top:1px solid #f1f5f9;">${s.title}</div>
          </div>
        `).join('')}
      </div>
    </div>
  `;
}

function renderBilingualReaderContent(plan, mode) {
  const bilingual = plan.fullPlan?.bilingual;
  if (!bilingual) return '';

  let bodyHtml = '';
  if (mode === 'en' || mode === 'both') {
    bodyHtml += buildLanguageSectionHtml(bilingual.english, 'English', '#0ea5e9');
  }
  if (mode === 'ta' || mode === 'both') {
    bodyHtml += buildLanguageSectionHtml(bilingual.tamil, 'தமிழ்', '#8b5cf6');
  }
  if (mode === 'bonus' || mode === 'both') {
    bodyHtml += buildBonusSlidesReaderHtml(plan.bonusSlides);
  }
  return bodyHtml;
}

async function openReader(planId) {
  const basePlan = allDietPlans.find(p => p.id === planId);
  if (!basePlan) return;

  const unlocked = await ensureUnlockedPlan(planId);
  if (!unlocked) {
    openCheckout(planId);
    return;
  }
  const plan = { ...basePlan, ...unlocked };

  document.getElementById('reader-plan-title').innerText = plan.title;
  document.getElementById('reader-plan-category').innerText = plan.category;

  const contentDiv = document.getElementById('reader-plan-body');
  if (plan.fullPlan?.bilingual) {
    const hasBonus = Array.isArray(plan.bonusSlides) && plan.bonusSlides.length > 0;
    let activeMode = 'both';
    const render = () => {
      contentDiv.innerHTML = `
        <div class="reader-lang-tabs" role="tablist" aria-label="Guide Sections">
          <button type="button" class="reader-lang-btn ${activeMode === 'both' ? 'active' : ''}" data-reader-lang="both">All (EN + தமிழ் + Slides)</button>
          <button type="button" class="reader-lang-btn ${activeMode === 'en' ? 'active' : ''}" data-reader-lang="en">English Only</button>
          <button type="button" class="reader-lang-btn ${activeMode === 'ta' ? 'active' : ''}" data-reader-lang="ta">தமிழ் மட்டும் (Tamil)</button>
          ${hasBonus ? `<button type="button" class="reader-lang-btn ${activeMode === 'bonus' ? 'active' : ''}" data-reader-lang="bonus">Bonus Slides (${plan.bonusSlides.length})</button>` : ''}
        </div>
        ${renderBilingualReaderContent(plan, activeMode)}
      `;
      contentDiv.querySelectorAll('.reader-lang-btn').forEach(btn => {
        btn.onclick = () => {
          activeMode = btn.getAttribute('data-reader-lang') || 'both';
          render();
        };
      });
    };
    render();
  } else {
    contentDiv.innerHTML = `
      <div class="reader-section">
        <h4><i class="fas fa-stethoscope" style="color:var(--primary);"></i> Clinical Overview & Mechanism</h4>
        <p style="color:#334155; line-height:1.6; margin:0;">${plan.fullPlan.overview}</p>
      </div>
    `;
  }

  // Reader print button
  const readerPrintBtn = document.getElementById('btn-reader-print');
  if (readerPrintBtn) readerPrintBtn.onclick = () => printDietPlan(planId);

  document.getElementById('diet-reader-modal').classList.add('active');
}

// ══════════════════════════════════════
// ── Printable PDF Generator
// ══════════════════════════════════════
function buildPrintLanguageBlock(langData, accentHex) {
  return `
    <div style="margin-bottom:16px;">
      <div style="background:#f8fafc; border-left:4px solid ${accentHex}; padding:8px 12px; margin-bottom:10px;">
        <h2 style="margin:0 0 3px; color:#0a1628; font-size:15px;">${langData.title}</h2>
        <p style="margin:0; font-size:11px; color:#475569; font-weight:600;">${langData.subtitle}</p>
      </div>

      <table style="width:100%; border-collapse:collapse; font-size:10.5px; margin-bottom:10px;">
        <tbody>
          ${langData.habits.map(h => `
            <tr>
              <td style="border:1px solid #cbd5e1; padding:6px 8px; width:175px; vertical-align:top; font-weight:bold; color:#0369a1; background:#f8fafc;">${h.title}</td>
              <td style="border:1px solid #cbd5e1; padding:6px 8px; vertical-align:top;">
                <ul style="margin:0; padding-left:15px;">
                  ${h.points.map(pt => `<li>${pt}</li>`).join('')}
                </ul>
              </td>
            </tr>
          `).join('')}
        </tbody>
      </table>

      <div style="background:#fef2f2; border:1px solid #fecaca; padding:8px 10px; margin-bottom:10px; border-radius:4px; break-inside:avoid;">
        <strong style="color:#b91c1c; font-size:11px; display:block; margin-bottom:3px;">⚠ ${langData.importantReminder.heading}</strong>
        <p style="margin:0; font-size:10.5px; color:#7f1d1d;">${langData.importantReminder.text}</p>
      </div>

      <table style="width:100%; border-collapse:collapse; font-size:10.5px; margin-bottom:10px;">
        <tbody>
          ${langData.additionalPoints.map(ap => `
            <tr>
              <td style="border:1px solid #cbd5e1; padding:6px 8px; width:175px; vertical-align:top; font-weight:bold; color:#b45309; background:#fffbeb;">${ap.title}</td>
              <td style="border:1px solid #cbd5e1; padding:6px 8px; vertical-align:top;">
                <ul style="margin:0; padding-left:15px;">
                  ${ap.points.map(pt => `<li>${pt}</li>`).join('')}
                </ul>
              </td>
            </tr>
          `).join('')}
        </tbody>
      </table>

      <h3 style="font-size:12px; color:#15803d; margin:0 0 6px; text-transform:uppercase; break-after:avoid; page-break-after:avoid;">${langData.mealPlanHeading}</h3>
      <table style="width:100%; border-collapse:collapse; font-size:10.5px;">
        <thead>
          <tr style="background:#f0fdf4;">
            <th style="border:1px solid #cbd5e1; padding:6px 8px; text-align:left; width:175px;">Meal / Window</th>
            <th style="border:1px solid #cbd5e1; padding:6px 8px; text-align:left;">Recommended Foods</th>
          </tr>
        </thead>
        <tbody>
          ${langData.mealPlan.map(row => `
            <tr>
              <td style="border:1px solid #cbd5e1; padding:6px 8px; font-weight:bold; color:#166534;">${row.time}</td>
              <td style="border:1px solid #cbd5e1; padding:6px 8px;">${row.meal}</td>
            </tr>
          `).join('')}
        </tbody>
      </table>
    </div>
  `;
}

function buildBonusSlidesPrintBlock(bonusSlides) {
  if (!Array.isArray(bonusSlides) || !bonusSlides.length) return '';

  const pairs = [];
  for (let i = 0; i < bonusSlides.length; i += 2) {
    pairs.push(bonusSlides.slice(i, i + 2));
  }

  return pairs.map((pair, pageIdx) => `
    <div style="break-before: page; page-break-before: always;">
      ${pageIdx === 0 ? `
        <div style="background:#fffbeb; border-left:4px solid #d97706; padding:7px 12px; margin-bottom:10px;">
          <h2 style="margin:0 0 2px; color:#0a1628; font-size:14px;">BONUS VISUAL GUIDE — ILLUSTRATED CANVA SHEETS (ALL ${bonusSlides.length} SLIDES)</h2>
          <p style="margin:0; font-size:10.5px; color:#92400e; font-weight:600;">Quick visual reference charts for daily Hypertension &amp; Nutrition habits</p>
        </div>
      ` : ''}
      ${pair.map(slide => `
        <div style="border:1px solid #cbd5e1; border-radius:6px; overflow:hidden; margin-bottom:10px; break-inside:avoid; page-break-inside:avoid; background:#ffffff;">
          <img src="${slide.src}" alt="${slide.title}" style="width:100%; max-height:390px; object-fit:contain; display:block; background:#ffffff;">
          <div style="padding:5px 10px; font-size:10.5px; font-weight:700; color:#0f172a; background:#f8fafc; border-top:1px solid #e2e8f0;">${slide.title}</div>
        </div>
      `).join('')}
    </div>
  `).join('');
}

function waitForPrintImages(container) {
  const imgs = Array.from(container.querySelectorAll('img'));
  if (!imgs.length) return Promise.resolve();

  return Promise.all(imgs.map(img => {
    if (img.complete && img.naturalWidth > 0) return Promise.resolve();
    return new Promise(resolve => {
      const done = () => resolve();
      img.addEventListener('load', done, { once: true });
      img.addEventListener('error', done, { once: true });
    });
  }));
}

async function printDietPlan(planId) {
  const basePlan = allDietPlans.find(p => p.id === planId);
  if (!basePlan) return;

  const unlocked = await ensureUnlockedPlan(planId);
  if (!unlocked) {
    openCheckout(planId);
    return;
  }
  const plan = { ...basePlan, ...unlocked };

  let printArea = document.getElementById('diet-print-area');
  if (!printArea) {
    printArea = document.createElement('div');
    printArea.id = 'diet-print-area';
    document.body.appendChild(printArea);
  }
  // Ensure direct child of body so body > *:not(#diet-print-area) works reliably
  if (printArea.parentElement !== document.body) {
    document.body.appendChild(printArea);
  }

  const bilingual = plan.fullPlan?.bilingual;
  const bodyHtml = bilingual
    ? `${buildPrintLanguageBlock(bilingual.english, '#0ea5e9')}<div style="break-before: page; page-break-before: always;"></div>${buildPrintLanguageBlock(bilingual.tamil, '#8b5cf6')}`
    : `<p style="font-size:12px;">${plan.fullPlan.overview}</p>`;
  const bonusHtml = buildBonusSlidesPrintBlock(plan.bonusSlides);

  printArea.innerHTML = `
    <div style="font-family:'Inter', Arial, sans-serif; color:#0f172a; width:100%; max-width:780px; margin:0 auto; line-height:1.45;">
      <!-- Clinic Header -->
      <div style="border-bottom: 2px solid #0ea5e9; padding-bottom: 10px; margin-bottom: 14px; display:flex; justify-content:space-between; align-items:center;">
        <div>
          <h1 style="color:#0a1628; margin:0; font-size:20px; text-transform:uppercase; letter-spacing:1px;">NOBLE HOMOEOPATHY CLINIC</h1>
          <p style="color:#0ea5e9; margin:2px 0 0; font-size:11.5px; font-weight:700;">Holistic Health & Wellness • Dr. Kokhila (B.H.M.S)</p>
          <p style="color:#64748b; margin:2px 0 0; font-size:10.5px;">Akshaya Adena, Ground Floor, Padur, Chennai • Tel: +91-6383095276</p>
        </div>
        <div style="text-align:right;">
          <span style="background:#e0f2fe; color:#0369a1; padding:4px 10px; border-radius:12px; font-size:10.5px; font-weight:bold;">CLINICAL LIFESTYLE GUIDE</span>
          <p style="margin:4px 0 0; font-size:10px; color:#94a3b8;">Issued on: ${new Date().toLocaleDateString('en-IN')}</p>
        </div>
      </div>

      ${bodyHtml}
      ${bonusHtml}

      <!-- Doctor Signature / Footer -->
      <div style="border-top:1px dashed #cbd5e1; padding-top:10px; margin-top:12px; display:flex; justify-content:space-between; align-items:center; break-inside:avoid;">
        <div>
          <p style="margin:0; font-size:10.5px; color:#64748b;">For questions or personalized homoeopathic consultation:</p>
          <p style="margin:2px 0 0; font-size:10.5px; font-weight:bold; color:#0a1628;">WhatsApp / Call: +91 6383095276 | noblehomoeopathyclinic@gmail.com</p>
        </div>
        <div style="text-align:right;">
          <p style="margin:0; font-size:11.5px; font-weight:bold; color:#0a1628;">Dr. Kokhila, B.H.M.S</p>
          <p style="margin:2px 0 0; font-size:10px; color:#64748b;">Noble Homoeopathy Clinic</p>
        </div>
      </div>
    </div>
  `;

  // Native Android PrintManager bridge (self-contained HTML with inline slide data URLs)
  if (window.NHCAndroidBridge && typeof window.NHCAndroidBridge.printHtml === 'function') {
    await waitForPrintImages(printArea);
    const cloned = printArea.cloneNode(true);
    const origImgs = Array.from(printArea.querySelectorAll('img'));
    const clonedImgs = Array.from(cloned.querySelectorAll('img'));
    for (let i = 0; i < clonedImgs.length; i++) {
      try {
        const res = await fetch(origImgs[i].src);
        const blob = await res.blob();
        const dataUrl = await new Promise((resolve) => {
          const reader = new FileReader();
          reader.onloadend = () => resolve(reader.result);
          reader.onerror = () => resolve(origImgs[i].src);
          reader.readAsDataURL(blob);
        });
        clonedImgs[i].src = dataUrl;
      } catch (e) {}
    }
    const androidDocHtml = `<!doctype html><html><head><meta charset="utf-8"><style>
      @page { size: A4 portrait; margin: 12mm; }
      body { font-family: Arial, sans-serif; color: #0f172a; background: #ffffff; margin: 0; padding: 8px; }
      tr { break-inside: avoid; page-break-inside: avoid; }
      img { max-width: 100%; height: auto; }
    </style></head><body>${cloned.innerHTML}</body></html>`;
    window.NHCAndroidBridge.printHtml(androidDocHtml, `Hypertension_Lifestyle_Guide`);
    return;
  }

  // Browser print fallback (desktop / mobile browser)
  let triggered = false;
  const triggerPrint = () => {
    if (triggered) return;
    triggered = true;
    requestAnimationFrame(() => window.print());
  };
  const fallbackTimer = setTimeout(triggerPrint, 5000);
  waitForPrintImages(printArea).then(() => {
    clearTimeout(fallbackTimer);
    triggerPrint();
  });
}
