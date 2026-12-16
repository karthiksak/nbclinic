const DEFAULT_REPO = 'karthiksak/nbclinic-patients';

/**
 * Robust RFC-4180 CSV parser — handles quoted fields containing commas and newlines.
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
 * Serializes a single CSV cell per RFC-4180, optionally guarding formula prefixes for export.
 */
export function serializeCsvCell(rawValue, { neutralizeFormula = false } = {}) {
  let val = rawValue !== undefined && rawValue !== null ? String(rawValue).trim() : '';

  if (neutralizeFormula && /^[=+\-@\t\r]/.test(val)) {
    // Allow negative plain numbers while neutralizing formula strings
    if (!/^-\d+(\.\d+)?$/.test(val)) {
      val = `'${val}`;
    }
  }

  const escaped = val.replace(/"/g, '""');
  if (/[",\r\n]/.test(escaped)) {
    return `"${escaped}"`;
  }
  return escaped;
}

export function serializeCsvRows(rows, options = {}) {
  return rows.map(r => r.map(cell => serializeCsvCell(cell, options)).join(',')).join('\n') + '\n';
}

export async function fetchGitHubFile(token, filePath, repo = DEFAULT_REPO) {
  const url = `https://api.github.com/repos/${repo}/contents/${filePath}`;
  const res = await fetch(url, {
    headers: {
      Authorization: `Bearer ${token}`,
      'User-Agent': 'Vercel-Serverless',
      'Cache-Control': 'no-cache'
    }
  });

  if (res.status === 404) {
    return { exists: false, content: '', sha: null };
  }

  if (!res.ok) {
    const text = await res.text();
    const err = new Error(`GitHub read failed (${res.status}): ${text}`);
    err.status = res.status;
    throw err;
  }

  const json = await res.json();
  return {
    exists: true,
    content: Buffer.from(json.content, 'base64').toString('utf8'),
    sha: json.sha
  };
}

export async function commitGitHubFile(token, filePath, textContent, sha, message, repo = DEFAULT_REPO) {
  const url = `https://api.github.com/repos/${repo}/contents/${filePath}`;
  const payload = {
    message,
    content: Buffer.from(textContent, 'utf8').toString('base64'),
    branch: 'main'
  };
  if (sha) payload.sha = sha;

  const res = await fetch(url, {
    method: 'PUT',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      'User-Agent': 'Vercel-Serverless'
    },
    body: JSON.stringify(payload)
  });

  if (!res.ok) {
    const err = new Error(`GitHub commit failed (${res.status})`);
    err.status = res.status;
    throw err;
  }

  const result = await res.json();
  return result.content?.sha || sha;
}

export const PATIENT_FEE_COUNT = 12;
export const FEEDBACK_STATUS_OPTIONS = ['Improved', 'Not Improved', 'Unknown'];

export function normalizeFeedbackStatus(raw) {
  const s = String(raw || '').trim().toLowerCase();
  if (s === 'improved') return 'Improved';
  if (s === 'not improved' || s === 'not_improved' || s === 'not-improved') return 'Not Improved';
  return 'Unknown';
}

export const PATIENT_EXTRA_COLUMNS = [
  'Phone',
  'Next Follow-Up',
  'Dispatch Info',
  'Payment Modes',
  'Constitutional'
];

/**
 * Ensures patients.csv header includes Fees1..Fees12, Feedback Status, and daily clinic metadata columns.
 */
export function ensurePatientFeeHeaders(rows) {
  if (!rows.length) return rows;
  const header = [...rows[0]];
  for (let f = 1; f <= PATIENT_FEE_COUNT; f++) {
    const col = `Fees${f}`;
    if (!header.includes(col)) {
      header.push(col);
    }
  }
  if (!header.includes('Feedback Status')) {
    header.push('Feedback Status');
  }
  for (const extraCol of PATIENT_EXTRA_COLUMNS) {
    if (!header.includes(extraCol)) {
      header.push(extraCol);
    }
  }
  const normalizedRows = [header];
  for (let i = 1; i < rows.length; i++) {
    const row = [...rows[i]];
    while (row.length < header.length) row.push('');
    normalizedRows.push(row);
  }
  return normalizedRows;
}

/**
 * Maps a patient body payload + optional existing row strictly by header column names
 * so reordered CSV headers or partial updates never corrupt or wipe omitted fields.
 */
export function mergePatientCsvRowByHeader(header, existingRow = [], cleanId, body = {}) {
  const existingMap = new Map();
  header.forEach((colName, idx) => {
    existingMap.set(colName, existingRow[idx] !== undefined ? String(existingRow[idx]) : '');
  });

  const pick = (keys, fallback = '') => {
    for (const k of keys) {
      if (body[k] !== undefined) return body[k];
    }
    return fallback;
  };

  return header.map((col) => {
    const prev = existingMap.get(col) ?? '';
    if (col === 'Patient ID') return String(cleanId).trim();
    if (col === 'Date') return String(pick(['date', 'Date'], prev) ?? '').trim();
    if (col === 'Patient Name') return String(pick(['name', 'Patient Name'], prev) ?? '').trim();
    if (col === 'Age') return String(pick(['age', 'Age'], prev) ?? '').trim();
    if (col === 'Gender') return String(pick(['gender', 'Gender'], prev) ?? '').trim();
    if (col === 'Occupation') return String(pick(['occup', 'Occupation'], prev) ?? '').trim();
    if (col === 'City') return String(pick(['city', 'City'], prev) ?? '').trim();
    if (col === 'Diagnosis') return String(pick(['diagnosis', 'Diagnosis'], prev) ?? '').trim();
    if (col === 'Treatment Notes') return String(pick(['notes', 'Treatment Notes'], prev) ?? '').trim();
    if (col === 'FollowUp Notes') return String(pick(['followUp', 'FollowUp Notes'], prev) ?? '').trim();
    const feeMatch = col.match(/^Fees(\d+)$/);
    if (feeMatch) {
      const n = feeMatch[1];
      return String(pick([`fees${n}`, col], prev) ?? '').trim();
    }
    if (col === 'Feedback Status') {
      return normalizeFeedbackStatus(pick(['feedbackStatus', 'Feedback Status'], prev));
    }
    if (col === 'Phone') return String(pick(['phone', 'Phone'], prev) ?? '').trim();
    if (col === 'Next Follow-Up') return String(pick(['nextFollowUp', 'Next Follow-Up'], prev) ?? '').trim();
    if (col === 'Dispatch Info') return String(pick(['dispatchInfo', 'Dispatch Info'], prev) ?? '').trim();
    if (col === 'Payment Modes') return String(pick(['paymentModes', 'Payment Modes'], prev) ?? '').trim();
    if (col === 'Constitutional') return String(pick(['constitutional', 'Constitutional'], prev) ?? '').trim();
    return String(prev).trim();
  });
}

/**
 * Builds an ordered patient CSV row supporting Fees1..Fees12, Feedback Status, and daily clinic metadata.
 */
export function buildPatientCsvRow(cleanId, body = {}) {
  const {
    date, name, age, gender, occup, city, diagnosis, notes, followUp
  } = body;
  const base = [cleanId, date, name, age, gender, occup, city, diagnosis, notes, followUp];
  for (let f = 1; f <= PATIENT_FEE_COUNT; f++) {
    base.push(body[`fees${f}`]);
  }
  base.push(normalizeFeedbackStatus(body.feedbackStatus ?? body['Feedback Status']));
  base.push(body.phone ?? body['Phone'] ?? '');
  base.push(body.nextFollowUp ?? body['Next Follow-Up'] ?? '');
  base.push(body.dispatchInfo ?? body['Dispatch Info'] ?? '');
  base.push(body.paymentModes ?? body['Payment Modes'] ?? '');
  base.push(body.constitutional ?? body['Constitutional'] ?? '');
  return base.map(c => (c !== undefined && c !== null ? String(c).trim() : ''));
}

/**
 * Atomically mutates patients.csv via parsed CSV rows, retrying once on GitHub 409 SHA conflicts.
 */
export async function mutatePatientsCsvWithRetry(token, mutator, commitMessageBuilder) {
  for (let attempt = 0; attempt < 2; attempt++) {
    const { exists, content, sha } = await fetchGitHubFile(token, 'patients.csv');
    if (!exists) {
      return { error: 'patients.csv not found in database repository.', status: 404 };
    }

    const rows = parseCSVContent(content);
    const outcome = mutator(rows, content);
    if (outcome.error) return outcome;

    const serialized = outcome.rawText !== undefined ? outcome.rawText : serializeCsvRows(outcome.rows);
    try {
      await commitGitHubFile(token, 'patients.csv', serialized, sha, commitMessageBuilder(outcome));
      return outcome;
    } catch (err) {
      if (err.status === 409 && attempt === 0) continue;
      throw err;
    }
  }
}
