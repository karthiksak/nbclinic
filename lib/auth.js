import crypto from 'crypto';

const ALLOWED_CORS_ORIGINS = new Set([
  'https://localhost',
  'capacitor://localhost',
  'http://localhost',
  'http://localhost:8080',
  'http://127.0.0.1:8080',
  'https://noblehomeo.vercel.app',
  'https://www.noblehomoeopathy.com',
  'https://noblehomoeopathy.com'
]);

/**
 * Applies CORS headers for Capacitor Android WebView and official web domains.
 * Returns true when an OPTIONS preflight request was handled and ended.
 */
export function applyCors(req, res) {
  const origin = req.headers?.origin || '';
  if (ALLOWED_CORS_ORIGINS.has(origin) || /^https:\/\/[a-z0-9-]+\.vercel\.app$/i.test(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
  } else if (!origin) {
    res.setHeader('Access-Control-Allow-Origin', 'https://noblehomeo.vercel.app');
  }
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');

  if (req.method === 'OPTIONS') {
    res.status(200).end();
    return true;
  }
  return false;
}

const TOKEN_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours
const MAX_LOGIN_ATTEMPTS = 5;
const LOCKOUT_MS = 15 * 60 * 1000;
const failedAttemptsByIp = new Map();

function getSigningSecret() {
  const explicit = (process.env.AUTH_SECRET || '').trim();
  if (explicit.length >= 16) return explicit;

  // Fallback derived strictly from existing server-side runtime secrets (never hardcoded)
  const runtimeSeed = [process.env.GITHUB_TOKEN || '', process.env.EMAIL_PASS || '', process.env.RAZORPAY_KEY_SECRET || '']
    .filter(Boolean)
    .join(':');
  if (!runtimeSeed) return null;

  return crypto.createHash('sha256').update(`nhc-auth:${runtimeSeed}`).digest('hex');
}

function timingSafeEqualStr(a, b) {
  const bufA = Buffer.from(String(a || ''), 'utf8');
  const bufB = Buffer.from(String(b || ''), 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function getClientIp(req) {
  const xff = req.headers?.['x-forwarded-for'];
  if (typeof xff === 'string' && xff.trim()) {
    return xff.split(',')[0].trim();
  }
  return req.socket?.remoteAddress || 'unknown';
}

export function checkLoginRateLimit(ip) {
  const entry = failedAttemptsByIp.get(ip);
  if (!entry) return { allowed: true };
  if (Date.now() > entry.resetAt) {
    failedAttemptsByIp.delete(ip);
    return { allowed: true };
  }
  if (entry.count >= MAX_LOGIN_ATTEMPTS) {
    const retryAfterSec = Math.ceil((entry.resetAt - Date.now()) / 1000);
    return { allowed: false, retryAfterSec };
  }
  return { allowed: true };
}

export function recordLoginFailure(ip) {
  const now = Date.now();
  const entry = failedAttemptsByIp.get(ip);
  if (!entry || now > entry.resetAt) {
    failedAttemptsByIp.set(ip, { count: 1, resetAt: now + LOCKOUT_MS });
  } else {
    entry.count += 1;
  }
}

export function clearLoginFailures(ip) {
  failedAttemptsByIp.delete(ip);
}

export function verifyPortalCredentials(username, password) {
  const expectedUser = (process.env.TRACKER_USERNAME || 'doctor').trim();
  const expectedPassHash = (process.env.TRACKER_PASSWORD_HASH || '').trim();
  const expectedPassPlain = (process.env.TRACKER_PASSWORD || 'noble2026').trim();

  const userOk = timingSafeEqualStr(String(username || '').trim(), expectedUser);
  let passOk = false;

  if (expectedPassHash.startsWith('scrypt:')) {
    const parts = expectedPassHash.split(':');
    if (parts.length === 3) {
      const salt = parts[1];
      const storedHex = parts[2];
      const derived = crypto.scryptSync(String(password || ''), salt, 64).toString('hex');
      passOk = timingSafeEqualStr(derived, storedHex);
    }
  } else {
    passOk = timingSafeEqualStr(String(password || ''), expectedPassPlain);
  }

  return { configured: true, valid: userOk && passOk, user: expectedUser };
}

export function signPayload(payloadObj) {
  const secret = getSigningSecret();
  if (!secret) throw new Error('Server AUTH_SECRET / runtime secret is not configured.');
  const payloadB64 = Buffer.from(JSON.stringify(payloadObj), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', secret).update(payloadB64).digest('base64url');
  return `${payloadB64}.${sig}`;
}

export function verifySignedToken(token) {
  const secret = getSigningSecret();
  if (!secret || !token || typeof token !== 'string') return null;

  const dotIdx = token.indexOf('.');
  if (dotIdx <= 0) return null;

  const payloadB64 = token.slice(0, dotIdx);
  const providedSig = token.slice(dotIdx + 1);
  const expectedSig = crypto.createHmac('sha256', secret).update(payloadB64).digest('base64url');

  if (!timingSafeEqualStr(providedSig, expectedSig)) return null;

  try {
    const payload = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8'));
    if (payload.exp && Date.now() > Number(payload.exp)) return null;
    return payload;
  } catch {
    return null;
  }
}

export function createPortalToken(username) {
  const now = Date.now();
  return signPayload({
    typ: 'portal',
    sub: String(username || 'doctor'),
    iat: now,
    exp: now + TOKEN_TTL_MS
  });
}

export function requirePortalAuth(req, res) {
  const authHeader = req.headers?.authorization || '';
  if (!authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Unauthorized Access' });
    return null;
  }
  const token = authHeader.slice(7).trim();
  const payload = verifySignedToken(token);
  if (!payload || payload.typ !== 'portal') {
    res.status(401).json({ error: 'Session expired or invalid token. Please login again.' });
    return null;
  }
  return payload;
}

export function verifyCronAuth(req) {
  const cronSecret = (process.env.CRON_SECRET || '').trim();
  if (!cronSecret) return false;
  const authHeader = req.headers?.authorization || '';
  if (!authHeader.startsWith('Bearer ')) return false;
  return timingSafeEqualStr(authHeader.slice(7).trim(), cronSecret);
}

export function getRazorpayCredentials() {
  const keyId = (process.env.RAZORPAY_KEY_ID || '').trim();
  const keySecret = (process.env.RAZORPAY_KEY_SECRET || '').trim();
  if (!keyId || !keySecret) return null;
  return { keyId, keySecret };
}
