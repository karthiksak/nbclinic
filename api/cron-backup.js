import { getISTParts, sendClinicReport } from '../lib/report-builder.js';

export default async function handler(req, res) {
  const authHeader = req.headers.authorization;
  const isCronAuthorized = !process.env.CRON_SECRET || authHeader === `Bearer ${process.env.CRON_SECRET}`;
  const isPortalAuthorized = authHeader === 'Bearer mock-secure-token-12345';

  if (!isCronAuthorized && !isPortalAuthorized) {
    return res.status(401).json({ error: 'Unauthorized invocation' });
  }

  const reportType = req.query?.type === 'monthly' ? 'monthly' : 'weekly';
  const force = req.query?.force === '1' || req.query?.force === 'true';

  // Monthly cron uses "30 18 28-31 * *" UTC so it hits exact 1st of month 12:00 AM IST
  // across 28/29/30/31-day months; skip days where IST date is not the 1st.
  if (reportType === 'monthly' && !force) {
    const ist = getISTParts(new Date());
    if (ist.d !== 1) {
      return res.status(200).json({
        skipped: true,
        reason: `IST day is ${ist.d}; monthly summary only sends on day 1 (12:00 AM IST).`
      });
    }
  }

  try {
    const result = await sendClinicReport({ reportType, isCron: true });
    return res.status(200).json({
      success: true,
      message: `${reportType} report sent to ${result.destEmail}`,
      ...result
    });
  } catch (error) {
    console.error('Cron Database Backup Error:', error);
    return res.status(error.statusCode || 500).json({
      error: 'Failed to execute scheduled report: ' + error.message
    });
  }
}
