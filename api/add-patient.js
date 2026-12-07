import { requirePortalAuth } from '../lib/auth.js';
import { mutatePatientsCsvWithRetry } from '../lib/github-db.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method Not Allowed' });

  if (!requirePortalAuth(req, res)) return;

  const token = (process.env.GITHUB_TOKEN || '').trim();
  if (!token) {
    return res.status(400).json({ error: 'Missing Setup! Vercel Environment Variable GITHUB_TOKEN is not configured.' });
  }

  const {
    id, date, name, age, gender, occup, city, diagnosis,
    notes, followUp, fees1, fees2, fees3, fees4, fees5, fees6, fees7, fees8
  } = req.body || {};

  const cleanId = String(id || '').trim();
  const cleanName = String(name || '').trim();
  const cleanDiag = String(diagnosis || '').trim();
  if (!cleanId || !cleanName || !cleanDiag) {
    return res.status(400).json({ error: 'Missing critical fields' });
  }

  const newRow = [
    cleanId, date, cleanName, age, gender, occup, city, cleanDiag,
    notes, followUp, fees1, fees2, fees3, fees4, fees5, fees6, fees7, fees8
  ].map(c => (c !== undefined && c !== null ? String(c).trim() : ''));

  try {
    const result = await mutatePatientsCsvWithRetry(
      token,
      (rows) => {
        if (!rows.length) {
          return { error: 'Patient database header missing.', status: 500 };
        }
        const duplicate = rows.slice(1).some(r => String(r[0] || '').trim() === cleanId);
        if (duplicate) {
          return { error: `Patient ID "${cleanId}" already exists. Use Edit instead.`, status: 409 };
        }
        return { rows: [...rows, newRow], patientName: cleanName };
      },
      (o) => `Admin: Added patient ${o.patientName} via Tracker Module`
    );

    if (result.error) {
      return res.status(result.status || 400).json({ error: result.error });
    }

    return res.status(200).json({ success: true });
  } catch (error) {
    console.error('GitHub API Error:', error);
    return res.status(500).json({ error: 'Cloud Sync Failed. Ensure GitHub Token has repo scope context.' });
  }
}
