import { applyCors, requirePortalAuth } from '../lib/auth.js';
import { ensurePatientFeeHeaders, mergePatientCsvRowByHeader, mutatePatientsCsvWithRetry } from '../lib/github-db.js';

export default async function handler(req, res) {
  if (applyCors(req, res)) return;
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method Not Allowed' });

  if (!requirePortalAuth(req, res)) return;

  const token = (process.env.GITHUB_TOKEN || '').trim();
  if (!token) {
    return res.status(400).json({ error: 'Missing Setup! Vercel Environment Variable GITHUB_TOKEN is not configured.' });
  }

  const body = req.body || {};
  const cleanId = String(body.id || '').trim();
  const cleanName = String(body.name || '').trim();
  const cleanDiag = String(body.diagnosis || '').trim();
  if (!cleanId || !cleanName || !cleanDiag) {
    return res.status(400).json({ error: 'Missing critical fields' });
  }

  try {
    const result = await mutatePatientsCsvWithRetry(
      token,
      (rows) => {
        if (!rows.length) {
          return { error: 'Patient database header missing.', status: 500 };
        }
        const upgradedRows = ensurePatientFeeHeaders(rows);
        const duplicate = upgradedRows.slice(1).some(r => String(r[0] || '').trim() === cleanId);
        if (duplicate) {
          return { error: `Patient ID "${cleanId}" already exists. Use Edit instead.`, status: 409 };
        }
        const newRow = mergePatientCsvRowByHeader(upgradedRows[0], [], cleanId, body);
        return { rows: [...upgradedRows, newRow], patientName: cleanName };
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
