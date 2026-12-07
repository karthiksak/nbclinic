import { requirePortalAuth, verifyCronAuth } from '../lib/auth.js';
import { getISTParts, sendClinicReport } from '../lib/report-builder.js';

export default async function handler(req, res) {
  const isCronAuthorized = verifyCronAuth(req);
  const portalPayload = isCronAuthorized ? null : (() => {
    const authHeader = req.headers?.authorization || '';
    if (!authHeader.startsWith('Bearer ')) return null;
    // Allow authenticated doctor portal users to test cron route cleanly without revealing secret errors
    let captured = null;
    const noopRes = { status: () => ({ json: () => {} }) };
    captured = requirePortalAuth(req, noopRes);
    return captured;
  })();

  if (!isCronAuthorized && !portalPayload) {
    return res.status(401).json({
      error: process.env.CRON_SECRET
        ? 'Unauthorized invocation'
        : 'Unauthorized: CRON_SECRET is not configured in Vercel Environment Variables.'
    });
  }

  const reportType = req.query?.type === 'monthly' ? 'monthly' : 'weekly';
  const force = req.query?.force === '1' || req.query?.force === 'true';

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
