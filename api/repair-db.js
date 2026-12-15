import { applyCors, requirePortalAuth } from '../lib/auth.js';
import { ensurePatientFeeHeaders, mutatePatientsCsvWithRetry } from '../lib/github-db.js';

export default async function handler(req, res) {
  if (applyCors(req, res)) return;
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method Not Allowed' });

  if (!requirePortalAuth(req, res)) return;

  const token = (process.env.GITHUB_TOKEN || '').trim();
  if (!token) {
    return res.status(400).json({ error: 'Missing GITHUB_TOKEN' });
  }

  try {
    const result = await mutatePatientsCsvWithRetry(
      token,
      (rows) => {
        if (!rows.length) {
          return { error: 'Patient database header missing.', status: 400 };
        }

        const header = rows[0];
        const validRows = [header];
        let removedCount = 0;

        for (let i = 1; i < rows.length; i++) {
          const row = rows[i];
          const firstField = String(row[0] || '').trim();
          const hasPatientName = String(row[2] || '').trim().length > 0;
          const isValidId = /^[A-Za-z0-9_-]{1,32}$/.test(firstField);

          if (isValidId && (hasPatientName || row.length >= 8)) {
            const normalized = Array.from({ length: header.length }, (_, idx) => row[idx] || '');
            validRows.push(normalized);
          } else {
            removedCount++;
          }
        }

        return { rows: ensurePatientFeeHeaders(validRows), removedCount };
      },
      (o) => `Admin: Repair DB — normalized CSV & removed ${o.removedCount} corrupt row(s)`
    );

    if (result.error) {
      return res.status(result.status || 400).json({ error: result.error });
    }

    const keptRecords = Math.max(0, result.rows.length - 1);
    return res.status(200).json({
      success: true,
      removedCount: result.removedCount,
      keptRecords,
      message: `Repair complete. Removed ${result.removedCount} corrupt row(s). ${keptRecords} patient records preserved.`
    });
  } catch (error) {
    console.error('[repair-db] Error:', error);
    return res.status(500).json({ error: 'Repair failed: ' + error.message });
  }
}
