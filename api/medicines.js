import fs from 'fs';

const REPO = 'karthiksak/nbclinic-patients';
const FILE_PATH = 'medicines.json';
const GITHUB_URL = `https://api.github.com/repos/${REPO}/contents/${FILE_PATH}`;
const AUTH_TOKEN = 'Bearer mock-secure-token-12345';

const POTENCY_ORDER = ['Q', '3X', '6C', '30', '200', '1M', '10M', '50M', 'LM', 'Bios 3X', 'Bios 6X', 'Bach'];

function loadSeedMedicines() {
  const raw = fs.readFileSync(new URL('../src/_data/medicinesSeed.json', import.meta.url), 'utf8');
  return JSON.parse(raw);
}

function sanitizeMedicineInput(body, existing = {}) {
  const name = String(body.name ?? existing.name ?? '').trim();
  const potency = String(body.potency ?? existing.potency ?? '30').trim();
  const category = String(body.category ?? existing.category ?? 'Dilution (Liquid)').trim();
  const brand = String(body.brand ?? existing.brand ?? '').trim();
  const rack = String(body.rack ?? existing.rack ?? '').trim();
  const notes = String(body.notes ?? existing.notes ?? '').trim();

  const rawQty = body.quantity !== undefined ? Number(body.quantity) : Number(existing.quantity ?? 1);
  const rawMin = body.minStock !== undefined ? Number(body.minStock) : Number(existing.minStock ?? 0);

  return {
    name,
    potency,
    category,
    brand,
    rack,
    quantity: Number.isFinite(rawQty) ? Math.max(0, Math.round(rawQty)) : 1,
    minStock: Number.isFinite(rawMin) ? Math.max(0, Math.round(rawMin)) : 0,
    notes
  };
}

function generateNextId(medicines) {
  let maxNum = 0;
  for (const m of medicines) {
    const match = String(m.id || '').match(/^MED-(\d+)$/);
    if (match) {
      const n = parseInt(match[1], 10);
      if (n > maxNum) maxNum = n;
    }
  }
  return `MED-${String(maxNum + 1).padStart(4, '0')}`;
}

async function fetchMedicinesFile(token) {
  const res = await fetch(GITHUB_URL, {
    headers: {
      'Authorization': `Bearer ${token}`,
      'User-Agent': 'Vercel-Serverless',
      'Cache-Control': 'no-cache'
    }
  });

  if (res.status === 404) {
    return { exists: false, medicines: loadSeedMedicines(), sha: null };
  }

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`GitHub read failed (${res.status}): ${text}`);
  }

  const json = await res.json();
  const decoded = Buffer.from(json.content, 'base64').toString('utf8');
  const parsed = JSON.parse(decoded);
  return { exists: true, medicines: Array.isArray(parsed) ? parsed : [], sha: json.sha };
}

async function commitMedicinesFile(token, medicines, sha, message) {
  const encoded = Buffer.from(JSON.stringify(medicines, null, 2) + '\n', 'utf8').toString('base64');
  const payload = {
    message,
    content: encoded,
    branch: 'main'
  };
  if (sha) payload.sha = sha;

  const res = await fetch(GITHUB_URL, {
    method: 'PUT',
    headers: {
      'Authorization': `Bearer ${token}`,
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

/**
 * Applies a mutation with one automatic retry on GitHub 409 SHA conflict.
 */
async function mutateWithRetry(token, mutator, commitMessageBuilder) {
  for (let attempt = 0; attempt < 2; attempt++) {
    const { medicines, sha } = await fetchMedicinesFile(token);
    const outcome = mutator(medicines);
    if (outcome.error) return outcome;

    try {
      await commitMedicinesFile(token, outcome.medicines, sha, commitMessageBuilder(outcome));
      return outcome;
    } catch (err) {
      if (err.status === 409 && attempt === 0) continue;
      throw err;
    }
  }
}

export default async function handler(req, res) {
  const authHeader = req.headers.authorization;
  if (!authHeader || authHeader !== AUTH_TOKEN) {
    return res.status(401).json({ error: 'Unauthorized Access' });
  }

  const token = process.env.GITHUB_TOKEN;
  if (!token) {
    return res.status(400).json({ error: 'Missing Setup! Vercel Environment Variable GITHUB_TOKEN is not configured.' });
  }

  try {
    if (req.method === 'GET') {
      const { exists, medicines } = await fetchMedicinesFile(token);
      if (!exists) {
        try {
          await commitMedicinesFile(token, medicines, null, 'Admin: Initialize homeopathy medicine inventory');
        } catch (seedErr) {
          console.warn('Could not auto-commit initial medicines.json:', seedErr.message);
        }
      }
      return res.status(200).json({
        medicines,
        initialized: !exists,
        potencyOrder: POTENCY_ORDER
      });
    }

    if (req.method === 'POST') {
      const body = req.body || {};
      const clean = sanitizeMedicineInput(body);
      if (!clean.name || !clean.potency || !clean.category) {
        return res.status(400).json({ error: 'Medicine name, potency, and category are required.' });
      }

      const result = await mutateWithRetry(
        token,
        (medicines) => {
          const newMedicine = {
            id: generateNextId(medicines),
            ...clean,
            updatedAt: new Date().toISOString()
          };
          const updated = [newMedicine, ...medicines];
          return { medicines: updated, medicine: newMedicine };
        },
        (o) => `Admin: Added medicine ${o.medicine.name} (${o.medicine.potency})`
      );

      return res.status(200).json({ success: true, medicine: result.medicine, medicines: result.medicines });
    }

    if (req.method === 'PUT') {
      const body = req.body || {};
      const id = String(body.id || '').trim();
      if (!id) {
        return res.status(400).json({ error: 'Medicine ID is required.' });
      }

      const result = await mutateWithRetry(
        token,
        (medicines) => {
          const idx = medicines.findIndex(m => m.id === id);
          if (idx === -1) {
            return { error: 'Medicine not found in inventory.', status: 404 };
          }

          const existing = medicines[idx];
          let updatedMed;

          if (body.delta !== undefined) {
            const delta = Number(body.delta);
            if (!Number.isFinite(delta)) {
              return { error: 'Invalid stock delta.', status: 400 };
            }
            updatedMed = {
              ...existing,
              quantity: Math.max(0, (Number(existing.quantity) || 0) + Math.round(delta)),
              updatedAt: new Date().toISOString()
            };
          } else {
            const clean = sanitizeMedicineInput(body, existing);
            if (!clean.name || !clean.potency || !clean.category) {
              return { error: 'Medicine name, potency, and category are required.', status: 400 };
            }
            updatedMed = {
              ...existing,
              ...clean,
              updatedAt: new Date().toISOString()
            };
          }

          const nextList = [...medicines];
          nextList[idx] = updatedMed;
          return { medicines: nextList, medicine: updatedMed };
        },
        (o) => `Admin: Updated medicine ${o.medicine.name} (${o.medicine.potency})`
      );

      if (result.error) {
        return res.status(result.status || 400).json({ error: result.error });
      }
      return res.status(200).json({ success: true, medicine: result.medicine, medicines: result.medicines });
    }

    if (req.method === 'DELETE') {
      const id = String((req.body && req.body.id) || req.query.id || '').trim();
      if (!id) {
        return res.status(400).json({ error: 'Medicine ID is required.' });
      }

      const result = await mutateWithRetry(
        token,
        (medicines) => {
          const target = medicines.find(m => m.id === id);
          if (!target) {
            return { error: 'Medicine not found in inventory.', status: 404 };
          }
          const nextList = medicines.filter(m => m.id !== id);
          return { medicines: nextList, deleted: target };
        },
        (o) => `Admin: Deleted medicine ${o.deleted.name} (${o.deleted.potency})`
      );

      if (result.error) {
        return res.status(result.status || 400).json({ error: result.error });
      }
      return res.status(200).json({ success: true, id, medicines: result.medicines });
    }

    return res.status(405).json({ error: 'Method Not Allowed' });
  } catch (error) {
    console.error('Medicines API Error:', error);
    return res.status(500).json({ error: 'Cloud Sync Failed. Ensure GitHub Token has repo scope.' });
  }
}
