import { applyCors, requirePortalAuth } from '../lib/auth.js';
import { sendClinicReport } from '../lib/report-builder.js';

export default async function handler(req, res) {
  if (applyCors(req, res)) return;
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method Not Allowed' });
  }

  if (!requirePortalAuth(req, res)) return;

  try {
    const reportType = (req.body && req.body.reportType) || req.query?.type || 'full';
    const result = await sendClinicReport({ reportType, isCron: false });
    return res.status(200).json({
      success: true,
      message: `Report sent to ${result.destEmail}`,
      ...result
    });
  } catch (error) {
    console.error('Send Report Error:', error);
    return res.status(error.statusCode || 500).json({
      error: 'Failed to send: ' + error.message
    });
  }
}
