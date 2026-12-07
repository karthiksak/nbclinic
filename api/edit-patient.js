import { requirePortalAuth } from '../lib/auth.js';
import { mutatePatientsCsvWithRetry } from '../lib/github-db.js';

export default async function handler(req, res) {
  if (req.method !== 'POST' && req.method !== 'DELETE') {
    return res.status(405).json({ error: 'Method Not Allowed' });
  }

  if (!requirePortalAuth(req, res)) return;

  const token = (process.env.GITHUB_TOKEN || '').trim();
  if (!token) {
    return res.status(400).json({ error: 'Missing Setup! Vercel Environment Variable GITHUB_TOKEN is not configured.' });
  }

  const isDelete = req.method === 'DELETE' || req.query?.action === 'delete' || req.body?.action === 'delete';

  const {
    id, date, name, age, gender, occup, city, diagnosis,
    notes, followUp, fees1, fees2, fees3, fees4, fees5, fees6, fees7, fees8
  } = req.body || {};

  const targetId = String(id || req.query?.id || '').trim();

  if (isDelete) {
    if (!targetId) return res.status(400).json({ error: 'Missing Patient ID' });
  } else {
    if (!targetId || !String(name || '').trim() || !String(diagnosis || '').trim()) {
      return res.status(400).json({ error: 'Missing critical fields' });
    }
  }

  try {
    const result = await mutatePatientsCsvWithRetry(
      token,
      (rows) => {
        if (!rows.length) {
          return { error: 'Patient database is empty.', status: 404 };
        }

        const header = rows[0];
        const bodyRows = rows.slice(1);
        const matchIdx = bodyRows.findIndex(r => String(r[0] || '').trim() === targetId);

        if (matchIdx === -1) {
          return {
            error: `Patient ID not found in database. Cannot ${isDelete ? 'delete' : 'edit'}.`,
            status: 404
          };
        }

        if (isDelete) {
          const nextBody = bodyRows.filter((_, idx) => idx !== matchIdx);
          return {
            rows: [header, ...nextBody],
            commitMsg: `Admin: DELETED patient ${name || targetId} via Tracker Module`
          };
        }

        const updatedRow = [
          targetId, date, name, age, gender, occup, city, diagnosis,
          notes, followUp, fees1, fees2, fees3, fees4, fees5, fees6, fees7, fees8
        ].map(c => (c !== undefined && c !== null ? String(c).trim() : ''));

        const nextBody = [...bodyRows];
        nextBody[matchIdx] = updatedRow;
        return {
          rows: [header, ...nextBody],
          commitMsg: `Admin: EDITED patient ${String(name).trim()} via Tracker Module`
        };
      },
      (o) => o.commitMsg
    );

    if (result.error) {
      return res.status(result.status || 400).json({ error: result.error });
    }

    return res.status(200).json({
      success: true,
      message: isDelete ? 'Deleted Successfully' : 'Updated Successfully'
    });
  } catch (error) {
    console.error('GitHub API Error:', error);
    return res.status(500).json({ error: 'Cloud Sync Failed. Ensure GitHub Token has repo scope context.' });
  }
}
