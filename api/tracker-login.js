import {
  applyCors,
  checkLoginRateLimit,
  clearLoginFailures,
  createPortalToken,
  getClientIp,
  recordLoginFailure,
  verifyPortalCredentials
} from '../lib/auth.js';
import visitorsHandler from '../lib/visitors-handler.js';

export default async function handler(req, res) {
  const action = new URL(String(req.url || ''), 'https://www.noblehomoeopathy.com').searchParams.get('action');
  if (action === 'visitors') return visitorsHandler(req, res);
  if (applyCors(req, res)) return;
  if (req.method !== 'POST') {
    return res.status(405).json({ message: 'Method Not Allowed' });
  }

  const ip = getClientIp(req);
  const limit = checkLoginRateLimit(ip);
  if (!limit.allowed) {
    res.setHeader('Retry-After', String(limit.retryAfterSec));
    return res.status(429).json({
      message: `Too many failed attempts. Try again in ${Math.ceil(limit.retryAfterSec / 60)} minutes.`
    });
  }

  const { username, password } = req.body || {};
  const check = verifyPortalCredentials(username, password);

  if (!check.configured) {
    return res.status(500).json({
      message: 'Portal authentication not configured. Set TRACKER_PASSWORD in Vercel Environment Variables.'
    });
  }

  if (!check.valid) {
    recordLoginFailure(ip);
    return res.status(401).json({ message: 'Invalid Credentials' });
  }

  clearLoginFailures(ip);

  try {
    const token = createPortalToken(check.user);
    return res.status(200).json({
      token,
      user: 'Dr. Kokhila'
    });
  } catch (err) {
    return res.status(500).json({ message: err.message });
  }
}
