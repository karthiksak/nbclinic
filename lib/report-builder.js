import fs from 'fs';
import nodemailer from 'nodemailer';

const REPO = 'karthiksak/nbclinic-patients';
const PATIENTS_URL = `https://api.github.com/repos/${REPO}/contents/patients.csv`;
const MEDICINES_URL = `https://api.github.com/repos/${REPO}/contents/medicines.json`;
const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

/**
 * Robust CSV parser — handles quoted fields containing commas and newlines.
 */
export function parseCSVContent(content) {
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;
  let i = 0;

  while (i < content.length) {
    const ch = content[i];
    const next = content[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        field += '"';
        i += 2;
      } else if (ch === '"') {
        inQuotes = false;
        i++;
      } else {
        field += ch;
        i++;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
        i++;
      } else if (ch === ',') {
        row.push(field.trim());
        field = '';
        i++;
      } else if (ch === '\r' && next === '\n') {
        row.push(field.trim());
        if (row.some(f => f !== '')) rows.push(row);
        row = [];
        field = '';
        i += 2;
      } else if (ch === '\n' || ch === '\r') {
        row.push(field.trim());
        if (row.some(f => f !== '')) rows.push(row);
        row = [];
        field = '';
        i++;
      } else {
        field += ch;
        i++;
      }
    }
  }

  if (field !== '' || row.length > 0) {
    row.push(field.trim());
    if (row.some(f => f !== '')) rows.push(row);
  }

  return rows;
}

/**
 * Parses DD/MM/YY, DD/MM/YYYY, YYYY-MM-DD with /, -, or . separators.
 */
export function parsePatientDate(raw) {
  if (!raw || !String(raw).trim()) return null;
  const s = String(raw).trim().replace(/[\/\-\.]{2,}/g, m => m[0]);

  const iso = s.match(/^(\d{4})[\/\-\.](\d{1,2})[\/\-\.](\d{1,2})$/);
  if (iso) {
    return { d: Number(iso[3]), m: Number(iso[2]), y: Number(iso[1]) };
  }

  const dmy = s.match(/^(\d{1,2})[\/\-\.](\d{1,2})[\/\-\.](\d{2,4})$/);
  if (dmy) {
    const y = Number(dmy[3]);
    return { d: Number(dmy[1]), m: Number(dmy[2]), y: y < 100 ? 2000 + y : y };
  }

  return null;
}

function toYMDNumber(parsed) {
  if (!parsed) return null;
  return parsed.y * 10000 + parsed.m * 100 + parsed.d;
}

export function getISTParts(date = new Date()) {
  const ist = new Date(date.getTime() + IST_OFFSET_MS);
  return {
    y: ist.getUTCFullYear(),
    m: ist.getUTCMonth() + 1,
    d: ist.getUTCDate(),
    hh: ist.getUTCHours(),
    mm: ist.getUTCMinutes(),
    dow: ist.getUTCDay(),
    dateObj: ist
  };
}

function formatISTDateFromParts(y, m, d) {
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.toLocaleDateString('en-IN', {
    timeZone: 'UTC',
    day: '2-digit',
    month: 'short',
    year: 'numeric'
  });
}

function formatMonthYear(y, m) {
  const dt = new Date(Date.UTC(y, m - 1, 1));
  return dt.toLocaleDateString('en-IN', {
    timeZone: 'UTC',
    month: 'long',
    year: 'numeric'
  });
}

function shiftISTDay(y, m, d, deltaDays) {
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  return {
    y: dt.getUTCFullYear(),
    m: dt.getUTCMonth() + 1,
    d: dt.getUTCDate()
  };
}

export function getReportPeriod(reportType, now = new Date(), isCron = false) {
  const ist = getISTParts(now);

  if (reportType === 'monthly') {
    // At 1st of month midnight cron, report on the just-completed month.
    let targetY = ist.y;
    let targetM = ist.m;
    if (isCron && ist.d === 1) {
      targetM -= 1;
      if (targetM === 0) {
        targetM = 12;
        targetY -= 1;
      }
    }
    const lastDayOfTarget = new Date(Date.UTC(targetY, targetM, 0)).getUTCDate();
    const start = { y: targetY, m: targetM, d: 1 };
    const end = (targetY === ist.y && targetM === ist.m)
      ? { y: ist.y, m: ist.m, d: ist.d }
      : { y: targetY, m: targetM, d: lastDayOfTarget };

    return {
      type: 'monthly',
      title: `Monthly Clinic Summary — ${formatMonthYear(targetY, targetM)}`,
      shortLabel: formatMonthYear(targetY, targetM),
      rangeLabel: `${formatISTDateFromParts(start.y, start.m, start.d)} – ${formatISTDateFromParts(end.y, end.m, end.d)}`,
      startNum: toYMDNumber(start),
      endNum: toYMDNumber(end),
      todayLabel: formatISTDateFromParts(ist.y, ist.m, ist.d),
      todayISO: `${ist.y}-${String(ist.m).padStart(2, '0')}-${String(ist.d).padStart(2, '0')}`
    };
  }

  // Weekly or Full (Full includes "This Week" summary + complete records)
  // On Sunday midnight cron (00:00–03:00 IST), cover the completed 7 days ending Saturday.
  const end = (isCron && ist.dow === 0 && ist.hh < 4)
    ? shiftISTDay(ist.y, ist.m, ist.d, -1)
    : { y: ist.y, m: ist.m, d: ist.d };
  const start = shiftISTDay(end.y, end.m, end.d, -6);

  const rangeLabel = `${formatISTDateFromParts(start.y, start.m, start.d)} – ${formatISTDateFromParts(end.y, end.m, end.d)}`;
  return {
    type: reportType === 'weekly' ? 'weekly' : 'full',
    title: reportType === 'weekly'
      ? `Weekly Clinic Report (${rangeLabel})`
      : `Full Clinic Report (${formatISTDateFromParts(ist.y, ist.m, ist.d)})`,
    shortLabel: rangeLabel,
    rangeLabel,
    startNum: toYMDNumber(start),
    endNum: toYMDNumber(end),
    todayLabel: formatISTDateFromParts(ist.y, ist.m, ist.d),
    todayISO: `${ist.y}-${String(ist.m).padStart(2, '0')}-${String(ist.d).padStart(2, '0')}`
  };
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function sumPatientFees(patient) {
  let sum = 0;
  const list = [];
  for (let f = 1; f <= 8; f++) {
    const raw = patient[`Fees${f}`];
    const val = parseFloat(raw);
    if (!isNaN(val) && val > 0) {
      sum += val;
      list.push(`₹${val}`);
    }
  }
  return { sum, list };
}

function getStockStatus(med) {
  const qty = Number(med.quantity) || 0;
  const min = Number(med.minStock) || 0;
  if (qty <= 0) return 'Out of Stock';
  if (qty <= min) return 'Low Stock';
  return 'In Stock';
}

export function medicinesToCsv(medicines) {
  const headers = ['ID', 'Name', 'Potency', 'Category', 'Brand', 'Rack', 'Quantity', 'MinStock', 'Status', 'Notes', 'UpdatedAt'];
  const escCsv = (val) => {
    const s = String(val ?? '').replace(/"/g, '""');
    return /[",\n]/.test(s) ? `"${s}"` : s;
  };
  const lines = [headers.join(',')];
  for (const m of medicines) {
    lines.push([
      m.id, m.name, m.potency, m.category, m.brand, m.rack,
      m.quantity, m.minStock, getStockStatus(m), m.notes, m.updatedAt
    ].map(escCsv).join(','));
  }
  return lines.join('\n');
}

async function fetchClinicData(githubToken) {
  const headers = {
    'Authorization': `Bearer ${githubToken}`,
    'User-Agent': 'Vercel-Serverless',
    'Cache-Control': 'no-cache'
  };

  const [patientsRes, medicinesRes] = await Promise.all([
    fetch(PATIENTS_URL, { headers }),
    fetch(MEDICINES_URL, { headers })
  ]);

  if (!patientsRes.ok) {
    throw new Error(`Failed to fetch patient data from GitHub (${patientsRes.status}).`);
  }

  const patientsJson = await patientsRes.json();
  const patientsCsv = Buffer.from(patientsJson.content, 'base64').toString('utf8');
  const rows = parseCSVContent(patientsCsv);
  const csvHeaders = rows[0] || [];
  const patients = rows.length > 1
    ? rows.slice(1).map(values => {
        const obj = {};
        csvHeaders.forEach((h, idx) => { obj[h] = values[idx] !== undefined ? values[idx] : ''; });
        return obj;
      })
    : [];

  let medicines = [];
  if (medicinesRes.ok) {
    const medJson = await medicinesRes.json();
    const decoded = Buffer.from(medJson.content, 'base64').toString('utf8');
    const parsed = JSON.parse(decoded);
    medicines = Array.isArray(parsed) ? parsed : [];
  } else if (medicinesRes.status === 404) {
    const seedRaw = fs.readFileSync(new URL('../src/_data/medicinesSeed.json', import.meta.url), 'utf8');
    medicines = JSON.parse(seedRaw);
  } else {
    throw new Error(`Failed to fetch medicine inventory from GitHub (${medicinesRes.status}).`);
  }

  return { patients, patientsCsv, medicines };
}

function summarizePatients(patients, period) {
  const periodPatients = [];
  let totalRevenue = 0;
  let periodRevenue = 0;
  let males = 0;
  let females = 0;
  const diagCounts = {};
  const cityCounts = {};

  for (const p of patients) {
    if (p['Gender'] === 'M') males++;
    if (p['Gender'] === 'F') females++;

    const { sum } = sumPatientFees(p);
    totalRevenue += sum;

    const parsed = parsePatientDate(p['Date']);
    const ymd = toYMDNumber(parsed);
    const inPeriod = ymd !== null && ymd >= period.startNum && ymd <= period.endNum;

    if (inPeriod) {
      periodPatients.push(p);
      periodRevenue += sum;

      if (p['City']) {
        const c = p['City'].trim();
        if (c) cityCounts[c] = (cityCounts[c] || 0) + 1;
      }
      if (p['Diagnosis']) {
        p['Diagnosis'].split(/[,;/]+/).forEach(part => {
          const d = part.trim().toLowerCase().replace(/\b\w/g, c => c.toUpperCase());
          if (d.length > 1) diagCounts[d] = (diagCounts[d] || 0) + 1;
        });
      }
    }
  }

  const topDiagnoses = Object.entries(diagCounts).sort((a, b) => b[1] - a[1]).slice(0, 6);
  const topCities = Object.entries(cityCounts).sort((a, b) => b[1] - a[1]).slice(0, 5);

  return {
    total: patients.length,
    periodPatients,
    periodCount: periodPatients.length,
    totalRevenue,
    periodRevenue,
    males,
    females,
    topDiagnoses,
    topCities
  };
}

function summarizeMedicines(medicines) {
  let totalBottles = 0;
  const lowOrOut = [];
  const byCategory = {};

  for (const m of medicines) {
    const qty = Number(m.quantity) || 0;
    totalBottles += qty;

    const cat = m.category || 'Other';
    if (!byCategory[cat]) byCategory[cat] = { count: 0, bottles: 0 };
    byCategory[cat].count += 1;
    byCategory[cat].bottles += qty;

    const status = getStockStatus(m);
    if (status !== 'In Stock') {
      lowOrOut.push({ ...m, status });
    }
  }

  return {
    totalMedicines: medicines.length,
    totalBottles,
    lowCount: lowOrOut.filter(m => m.status === 'Low Stock').length,
    outCount: lowOrOut.filter(m => m.status === 'Out of Stock').length,
    lowOrOut,
    byCategory: Object.entries(byCategory).sort((a, b) => b[1].count - a[1].count)
  };
}

function renderPatientRowsHtml(list) {
  if (!list.length) {
    return '<tr><td colspan="9" style="padding:18px;text-align:center;color:#64748b;">No patient entries recorded in this view.</td></tr>';
  }
  return list.map((p, i) => {
    const { list: fees } = sumPatientFees(p);
    const feeStr = fees.length > 0 ? fees.join(' | ') : '—';
    const rowBg = i % 2 === 0 ? '#ffffff' : '#f8fafc';
    return `
      <tr style="background:${rowBg};">
        <td style="padding:9px 10px;border-bottom:1px solid #e2e8f0;font-weight:700;color:#0369a1;font-size:0.83rem;white-space:nowrap;">${escapeHtml(p['Patient ID']) || '—'}</td>
        <td style="padding:9px 10px;border-bottom:1px solid #e2e8f0;color:#475569;font-size:0.8rem;white-space:nowrap;">${escapeHtml(p['Date']) || '—'}</td>
        <td style="padding:9px 10px;border-bottom:1px solid #e2e8f0;font-weight:700;color:#1e293b;white-space:nowrap;">${escapeHtml(p['Patient Name']) || '—'}</td>
        <td style="padding:9px 10px;border-bottom:1px solid #e2e8f0;color:#475569;font-size:0.82rem;white-space:nowrap;">${escapeHtml(p['Age']) || '—'} / ${escapeHtml(p['Gender']) || '—'}</td>
        <td style="padding:9px 10px;border-bottom:1px solid #e2e8f0;color:#475569;font-size:0.82rem;">${escapeHtml(p['City']) || '—'}</td>
        <td style="padding:9px 10px;border-bottom:1px solid #e2e8f0;color:#1e293b;font-size:0.82rem;">${escapeHtml(p['Diagnosis']) || '—'}</td>
        <td style="padding:9px 10px;border-bottom:1px solid #e2e8f0;color:#64748b;font-size:0.78rem;max-width:200px;word-wrap:break-word;white-space:pre-wrap;">${escapeHtml(p['Treatment Notes']) || '—'}</td>
        <td style="padding:9px 10px;border-bottom:1px solid #e2e8f0;color:#64748b;font-size:0.78rem;max-width:200px;word-wrap:break-word;white-space:pre-wrap;">${escapeHtml(p['FollowUp Notes']) || '—'}</td>
        <td style="padding:9px 10px;border-bottom:1px solid #e2e8f0;color:#be185d;font-weight:600;font-size:0.82rem;white-space:nowrap;">${feeStr}</td>
      </tr>`;
  }).join('');
}

function renderMedicineRowsHtml(medicines) {
  return medicines.map((m, i) => {
    const status = getStockStatus(m);
    const statusColor = status === 'Out of Stock' ? '#dc2626' : (status === 'Low Stock' ? '#d97706' : '#16a34a');
    const rowBg = i % 2 === 0 ? '#ffffff' : '#f8fafc';
    return `
      <tr style="background:${rowBg};">
        <td style="padding:8px 10px;border-bottom:1px solid #e2e8f0;font-weight:700;color:#0f172a;font-size:0.83rem;">${escapeHtml(m.name)}${m.brand ? ` <span style="color:#6d28d9;font-size:0.75rem;">(${escapeHtml(m.brand)})</span>` : ''}</td>
        <td style="padding:8px 10px;border-bottom:1px solid #e2e8f0;font-weight:700;color:#0369a1;font-size:0.82rem;white-space:nowrap;">${escapeHtml(m.potency)}</td>
        <td style="padding:8px 10px;border-bottom:1px solid #e2e8f0;color:#475569;font-size:0.82rem;">${escapeHtml(m.category)}</td>
        <td style="padding:8px 10px;border-bottom:1px solid #e2e8f0;color:#64748b;font-size:0.8rem;">${escapeHtml(m.rack || '—')}</td>
        <td style="padding:8px 10px;border-bottom:1px solid #e2e8f0;font-weight:700;color:#0f172a;text-align:center;">${Number(m.quantity) || 0}</td>
        <td style="padding:8px 10px;border-bottom:1px solid #e2e8f0;font-weight:700;color:${statusColor};font-size:0.8rem;white-space:nowrap;">${status}</td>
      </tr>`;
  }).join('');
}

function buildSubject(period, pSummary, mSummary) {
  if (period.type === 'monthly') {
    return `🗓️ Monthly Clinic Summary (${period.shortLabel}) — ${pSummary.periodCount} New / ${pSummary.total} Total Patients | ₹${pSummary.periodRevenue.toLocaleString('en-IN')} | ${mSummary.totalMedicines} Medicines | Noble Homoeopathy`;
  }
  if (period.type === 'weekly') {
    return `📊 Weekly Clinic Report (${period.rangeLabel}) — ${pSummary.periodCount} New / ${pSummary.total} Total Patients | ${mSummary.totalMedicines} Medicines (${mSummary.lowCount + mSummary.outCount} Alerts) | Noble Homoeopathy`;
  }
  return `📋 Full Clinic Report (${period.todayLabel}) — ${pSummary.total} Patients (+${pSummary.periodCount} This Week) | ${mSummary.totalMedicines} Medicines | Noble Homoeopathy`;
}

function buildHtmlEmail(period, pSummary, mSummary, patients, medicines, triggerLabel) {
  const periodName = period.type === 'monthly' ? 'This Month' : 'This Week';
  const topDiagHtml = pSummary.topDiagnoses.length
    ? pSummary.topDiagnoses.map(([d, c]) => `<span style="display:inline-block;background:#ede9fe;color:#5b21b6;padding:4px 10px;border-radius:999px;font-size:0.8rem;font-weight:600;margin:3px;">${escapeHtml(d)} (${c})</span>`).join('')
    : '<span style="color:#64748b;font-size:0.85rem;">No new diagnoses logged in this period.</span>';

  const topCityHtml = pSummary.topCities.length
    ? pSummary.topCities.map(([city, c]) => `<span style="display:inline-block;background:#e0f2fe;color:#0369a1;padding:4px 10px;border-radius:999px;font-size:0.8rem;font-weight:600;margin:3px;">${escapeHtml(city)} (${c})</span>`).join('')
    : '<span style="color:#64748b;font-size:0.85rem;">No new locations logged in this period.</span>';

  const medCatRows = mSummary.byCategory.map(([cat, info]) => `
    <tr>
      <td style="padding:8px 10px;border-bottom:1px solid #e2e8f0;font-weight:600;color:#1e293b;">${escapeHtml(cat)}</td>
      <td style="padding:8px 10px;border-bottom:1px solid #e2e8f0;text-align:center;color:#0369a1;font-weight:700;">${info.count}</td>
      <td style="padding:8px 10px;border-bottom:1px solid #e2e8f0;text-align:center;color:#0f172a;font-weight:700;">${info.bottles}</td>
    </tr>`).join('');

  const lowStockBlock = mSummary.lowOrOut.length > 0
    ? `
      <div style="margin-top:16px;padding:14px;background:#fff7ed;border:1px solid #fed7aa;border-radius:10px;">
        <h3 style="margin:0 0 10px;color:#9a3412;font-size:0.95rem;">⚠️ Low / Out-of-Stock Medicines (${mSummary.lowOrOut.length})</h3>
        <table style="width:100%;border-collapse:collapse;font-size:0.82rem;">
          <thead>
            <tr style="background:#ffedd5;color:#7c2d12;">
              <th style="padding:7px 8px;text-align:left;">Medicine</th>
              <th style="padding:7px 8px;text-align:left;">Potency</th>
              <th style="padding:7px 8px;text-align:left;">Category</th>
              <th style="padding:7px 8px;text-align:left;">Rack</th>
              <th style="padding:7px 8px;text-align:center;">Qty</th>
              <th style="padding:7px 8px;text-align:left;">Status</th>
            </tr>
          </thead>
          <tbody>${renderMedicineRowsHtml(mSummary.lowOrOut)}</tbody>
        </table>
      </div>`
    : `<p style="margin:12px 0 0;padding:10px 14px;background:#f0fdf4;color:#166534;border-radius:8px;font-size:0.85rem;font-weight:600;">✅ All ${mSummary.totalMedicines} medicines are currently In Stock.</p>`;

  const periodPatientsSection = pSummary.periodPatients.length > 0
    ? `
      <div style="padding:20px 24px 10px;">
        <h2 style="margin:0 0 12px;color:#1e293b;font-size:1.08rem;border-left:4px solid #10b981;padding-left:10px;">1. ${periodName} Patient Entries (${pSummary.periodCount}) — ${period.rangeLabel}</h2>
        <div style="overflow-x:auto;">
          <table style="width:100%;border-collapse:collapse;font-size:0.85rem;min-width:860px;">
            <thead>
              <tr style="background:#064e3b;color:#fff;">
                <th style="padding:10px;text-align:left;">ID</th>
                <th style="padding:10px;text-align:left;">Date</th>
                <th style="padding:10px;text-align:left;">Name</th>
                <th style="padding:10px;text-align:left;">Age/Sex</th>
                <th style="padding:10px;text-align:left;">City</th>
                <th style="padding:10px;text-align:left;">Diagnosis</th>
                <th style="padding:10px;text-align:left;">Treatment Notes</th>
                <th style="padding:10px;text-align:left;">Follow-Up</th>
                <th style="padding:10px;text-align:left;">Fees</th>
              </tr>
            </thead>
            <tbody>${renderPatientRowsHtml(pSummary.periodPatients)}</tbody>
          </table>
        </div>
      </div>`
    : `
      <div style="padding:20px 24px 10px;">
        <h2 style="margin:0 0 8px;color:#1e293b;font-size:1.08rem;border-left:4px solid #10b981;padding-left:10px;">1. ${periodName} Patient Summary (${period.rangeLabel})</h2>
        <p style="margin:0;color:#64748b;font-size:0.9rem;">No new patient registrations dated inside ${period.rangeLabel}. Complete patient records (${pSummary.total}) are included below and in the attached CSV.</p>
      </div>`;

  return `<!DOCTYPE html>
<html>
<head><meta charset="utf-8"></head>
<body style="margin:0;padding:0;background:#f1f5f9;font-family:'Segoe UI',Arial,sans-serif;">
<div style="max-width:1100px;margin:24px auto;background:#fff;border-radius:16px;overflow:hidden;box-shadow:0 4px 24px rgba(0,0,0,0.08);">

  <div style="background:linear-gradient(135deg,#0284c7 0%,#0369a1 100%);padding:30px 32px;text-align:center;">
    <h1 style="margin:0;color:#fff;font-size:1.65rem;">🏥 Noble Homoeopathy Clinic</h1>
    <p style="margin:6px 0 0;color:rgba(255,255,255,0.92);font-size:1rem;font-weight:600;">${escapeHtml(period.title)}</p>
    <p style="margin:4px 0 0;color:rgba(255,255,255,0.75);font-size:0.86rem;">Period: ${escapeHtml(period.rangeLabel)} &bull; Generated ${escapeHtml(period.todayLabel)} (IST)</p>
  </div>

  <!-- Summary KPIs -->
  <table style="width:100%;border-bottom:1px solid #e2e8f0;border-collapse:collapse;">
    <tr>
      <td style="padding:18px;text-align:center;border-right:1px solid #e2e8f0;">
        <div style="font-size:1.7rem;font-weight:800;color:#10b981;">${pSummary.periodCount}</div>
        <div style="font-size:0.74rem;color:#64748b;text-transform:uppercase;letter-spacing:0.8px;margin-top:4px;">Patients ${periodName}</div>
      </td>
      <td style="padding:18px;text-align:center;border-right:1px solid #e2e8f0;">
        <div style="font-size:1.7rem;font-weight:800;color:#0369a1;">${pSummary.total}</div>
        <div style="font-size:0.74rem;color:#64748b;text-transform:uppercase;letter-spacing:0.8px;margin-top:4px;">Total Patients</div>
      </td>
      <td style="padding:18px;text-align:center;border-right:1px solid #e2e8f0;">
        <div style="font-size:1.7rem;font-weight:800;color:#be185d;">₹${pSummary.periodRevenue.toLocaleString('en-IN')}</div>
        <div style="font-size:0.74rem;color:#64748b;text-transform:uppercase;letter-spacing:0.8px;margin-top:4px;">${periodName} Fees (Total ₹${pSummary.totalRevenue.toLocaleString('en-IN')})</div>
      </td>
      <td style="padding:18px;text-align:center;">
        <div style="font-size:1.7rem;font-weight:800;color:#7c3aed;">${mSummary.totalMedicines} (${mSummary.totalBottles})</div>
        <div style="font-size:0.74rem;color:#64748b;text-transform:uppercase;letter-spacing:0.8px;margin-top:4px;">Remedies (Bottles/Units)</div>
      </td>
    </tr>
  </table>

  <div style="padding:18px 24px;background:#f8fafc;border-bottom:1px solid #e2e8f0;">
    <div style="margin-bottom:8px;"><strong style="color:#0f172a;font-size:0.85rem;">${periodName} Top Diagnoses:</strong> ${topDiagHtml}</div>
    <div><strong style="color:#0f172a;font-size:0.85rem;">${periodName} Locations:</strong> ${topCityHtml} &nbsp;|&nbsp; <strong style="color:#0f172a;font-size:0.85rem;">Overall Split:</strong> <span style="color:#475569;font-size:0.85rem;">${pSummary.males}M / ${pSummary.females}F</span></div>
  </div>

  ${periodPatientsSection}

  <!-- Section 2: Medicine Inventory -->
  <div style="padding:20px 24px;">
    <h2 style="margin:0 0 12px;color:#1e293b;font-size:1.08rem;border-left:4px solid #7c3aed;padding-left:10px;">2. Homeopathy Medicine Stock (${mSummary.totalMedicines} Remedies &bull; ${mSummary.totalBottles} Bottles/Units)</h2>
    <table style="width:100%;max-width:560px;border-collapse:collapse;font-size:0.85rem;border:1px solid #e2e8f0;">
      <thead>
        <tr style="background:#f1f5f9;color:#0f172a;">
          <th style="padding:8px 10px;text-align:left;">Category / Form</th>
          <th style="padding:8px 10px;text-align:center;">Remedies</th>
          <th style="padding:8px 10px;text-align:center;">Total Units</th>
        </tr>
      </thead>
      <tbody>${medCatRows}</tbody>
    </table>
    ${lowStockBlock}
    <details style="margin-top:14px;">
      <summary style="cursor:pointer;font-weight:700;color:#0369a1;font-size:0.9rem;">View Complete Medicine List (${medicines.length} items — also attached as CSV)</summary>
      <div style="overflow-x:auto;margin-top:10px;">
        <table style="width:100%;border-collapse:collapse;font-size:0.82rem;min-width:700px;">
          <thead>
            <tr style="background:#1e293b;color:#fff;">
              <th style="padding:9px 10px;text-align:left;">Medicine Name</th>
              <th style="padding:9px 10px;text-align:left;">Potency</th>
              <th style="padding:9px 10px;text-align:left;">Category</th>
              <th style="padding:9px 10px;text-align:left;">Rack</th>
              <th style="padding:9px 10px;text-align:center;">Qty</th>
              <th style="padding:9px 10px;text-align:left;">Status</th>
            </tr>
          </thead>
          <tbody>${renderMedicineRowsHtml(medicines)}</tbody>
        </table>
      </div>
    </details>
  </div>

  <!-- Section 3: Full Patient Details -->
  <div style="padding:20px 24px 28px;">
    <h2 style="margin:0 0 12px;color:#1e293b;font-size:1.08rem;border-left:4px solid #0284c7;padding-left:10px;">3. Complete Patient Details &mdash; All ${pSummary.total} Records</h2>
    <div style="overflow-x:auto;">
      <table style="width:100%;border-collapse:collapse;font-size:0.84rem;min-width:900px;">
        <thead>
          <tr style="background:#0f172a;color:#fff;">
            <th style="padding:10px;text-align:left;">Patient ID</th>
            <th style="padding:10px;text-align:left;">Date</th>
            <th style="padding:10px;text-align:left;">Full Name</th>
            <th style="padding:10px;text-align:left;">Age/Gender</th>
            <th style="padding:10px;text-align:left;">City</th>
            <th style="padding:10px;text-align:left;">Diagnosis</th>
            <th style="padding:10px;text-align:left;">Treatment Notes</th>
            <th style="padding:10px;text-align:left;">Follow-Up</th>
            <th style="padding:10px;text-align:left;">Fees</th>
          </tr>
        </thead>
        <tbody>${renderPatientRowsHtml(patients)}</tbody>
      </table>
    </div>
  </div>

  <div style="background:#f8fafc;padding:18px 24px;text-align:center;border-top:1px solid #e2e8f0;">
    <p style="margin:0;color:#64748b;font-size:0.8rem;">
      ${escapeHtml(triggerLabel)} &bull; Noble Homoeopathy Clinic &bull; ${escapeHtml(period.todayLabel)}<br>
      Attached: nhc_patients_${period.todayISO}.csv &amp; nhc_medicines_${period.todayISO}.csv
    </p>
  </div>

</div>
</body>
</html>`;
}

/**
 * Builds and sends a clinic email report (Patients + Period Summary + Medicine List).
 */
export async function sendClinicReport({ reportType = 'full', isCron = false, now = new Date() } = {}) {
  const emailUser = (process.env.EMAIL_USER || '').trim().replace(/^["']|["']$/g, '');
  const emailPass = (process.env.EMAIL_PASS || '').trim().replace(/^["']|["']$/g, '').replace(/\s+/g, '');
  const githubToken = (process.env.GITHUB_TOKEN || '').trim();
  const destList = (process.env.DEST_EMAIL || 'noblehomoeopathyclinic24@gmail.com, karthiksakthi2411@gmail.com')
    .split(',')
    .map(e => e.trim())
    .filter(Boolean);
  const destEmail = [...new Set(destList)].join(', ');

  if (!emailUser || !emailPass) {
    const err = new Error(
      'Email not configured. In Vercel -> Settings -> Environment Variables, add EMAIL_USER (your Gmail) and EMAIL_PASS (16-character Gmail App Password), then redeploy.'
    );
    err.statusCode = 500;
    throw err;
  }

  if (!githubToken) {
    const err = new Error('GITHUB_TOKEN not configured in Vercel.');
    err.statusCode = 500;
    throw err;
  }

  const period = getReportPeriod(reportType, now, isCron);
  const { patients, patientsCsv, medicines } = await fetchClinicData(githubToken);
  const pSummary = summarizePatients(patients, period);
  const mSummary = summarizeMedicines(medicines);

  const subject = buildSubject(period, pSummary, mSummary);
  const triggerLabel = isCron
    ? `Automated ${period.type === 'monthly' ? 'Monthly (1st 12:00 AM IST)' : 'Weekly (Sunday 12:00 AM IST)'} Report`
    : 'Manually triggered from Noble Homoeopathy Clinic Tracker Portal';
  const html = buildHtmlEmail(period, pSummary, mSummary, patients, medicines, triggerLabel);
  const medicinesCsv = medicinesToCsv(medicines);

  const transporter = nodemailer.createTransport({
    host: 'smtp.gmail.com',
    port: 465,
    secure: true,
    auth: { user: emailUser, pass: emailPass }
  });

  try {
    await transporter.sendMail({
      from: `Noble Homoeopathy Clinic <${emailUser}>`,
      to: destEmail,
      subject,
      html,
      attachments: [
        {
          filename: `nhc_patients_${period.todayISO}.csv`,
          content: patientsCsv,
          contentType: 'text/csv'
        },
        {
          filename: `nhc_medicines_${period.todayISO}.csv`,
          content: medicinesCsv,
          contentType: 'text/csv'
        }
      ]
    });
  } catch (mailErr) {
    if (String(mailErr.message || '').includes('535') || mailErr.code === 'EAUTH') {
      const [local = '', domain = ''] = emailUser.split('@');
      const maskedUser = domain ? `${local.slice(0, 3)}***@${domain}` : 'invalid-email';
      const err = new Error(
        `Gmail rejected login (${maskedUser}, pass length ${emailPass.length}). Use a 16-character Gmail App Password from that exact account (not your normal Gmail password), remove spaces/quotes, and redeploy in Vercel. Original: ${mailErr.message}`
      );
      err.statusCode = 500;
      throw err;
    }
    throw mailErr;
  }

  return {
    success: true,
    reportType: period.type,
    subject,
    period: period.rangeLabel,
    destEmail,
    counts: {
      totalPatients: pSummary.total,
      periodPatients: pSummary.periodCount,
      totalMedicines: mSummary.totalMedicines,
      lowOrOutMedicines: mSummary.lowOrOut.length
    }
  };
}
