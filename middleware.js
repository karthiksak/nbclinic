import { extractVisitFromRequest } from './lib/visitor-analytics.js';
import { appendVisitToGitHub } from './lib/visitor-db.js';

export const config = {
  runtime: 'nodejs',
  matcher: [
    '/',
    '/index.html',
    '/diet-plans',
    '/diet-plans/',
    '/diet-plans/index.html',
    '/feedback',
    '/feedback/',
    '/feedback/index.html',
    '/tracker',
    '/tracker/',
    '/tracker/index.html'
  ]
};

const WARM_DEDUP_WINDOW_MS = 4_000;
const MAX_CACHE_ENTRIES = 500;
const recentVisitCache = new Map();

export function resetMiddlewareCache() {
  recentVisitCache.clear();
}

function passThroughResponse() {
  return new Response(null, {
    headers: {
      'x-middleware-next': '1'
    }
  });
}

function readHeader(headers, name) {
  if (!headers) return '';
  if (typeof headers.get === 'function') {
    return String(headers.get(name) || '');
  }
  const lower = name.toLowerCase();
  for (const key of Object.keys(headers)) {
    if (key.toLowerCase() === lower) {
      return String(headers[key] || '');
    }
  }
  return '';
}

function isTrackableNavigation(request) {
  if (!request) return false;
  const method = String(request.method || 'GET').toUpperCase();
  if (method !== 'GET') return false;

  const headers = request.headers;
  const purposeValues = [
    readHeader(headers, 'sec-purpose'),
    readHeader(headers, 'purpose'),
    readHeader(headers, 'x-purpose'),
    readHeader(headers, 'x-moz')
  ]
    .join(' ')
    .toLowerCase();

  if (/(?:prefetch|prerender|preview|instant)/.test(purposeValues)) {
    return false;
  }
  if (readHeader(headers, 'x-middleware-prefetch') === '1') {
    return false;
  }

  const secFetchDest = readHeader(headers, 'sec-fetch-dest').trim().toLowerCase();
  if (secFetchDest && secFetchDest !== 'document') {
    return false;
  }

  return true;
}

function pruneCacheIfNeeded(nowMs) {
  if (recentVisitCache.size <= MAX_CACHE_ENTRIES) return;
  for (const [key, seenAt] of recentVisitCache.entries()) {
    if (nowMs - seenAt > WARM_DEDUP_WINDOW_MS || recentVisitCache.size > MAX_CACHE_ENTRIES) {
      recentVisitCache.delete(key);
    }
  }
}

async function trackVisitInBackground(request, token, options = {}) {
  try {
    const now = options.now instanceof Date ? options.now : new Date();
    const visit = await extractVisitFromRequest(request, now);
    const cacheKey = `${visit.visitorId}|${visit.path}`;
    const nowMs = now.getTime();
    const prevSeen = recentVisitCache.get(cacheKey);
    if (prevSeen && Math.abs(nowMs - prevSeen) <= WARM_DEDUP_WINDOW_MS) {
      return { ok: true, deduplicated: true, source: 'warm-cache' };
    }

    recentVisitCache.set(cacheKey, nowMs);
    pruneCacheIfNeeded(nowMs);

    return await appendVisitToGitHub(token, visit, options);
  } catch (err) {
    console.error('Visitor tracking middleware failed open:', err?.message || err);
    return { ok: false, error: err?.message || 'unknown_error' };
  }
}

export default function middleware(request, context) {
  try {
    if (!isTrackableNavigation(request)) {
      return passThroughResponse();
    }

    const token = process.env.GITHUB_TOKEN;
    if (!token) {
      return passThroughResponse();
    }

    const work = trackVisitInBackground(request, token);
    if (context && typeof context.waitUntil === 'function') {
      context.waitUntil(work);
    }
  } catch (err) {
    console.error('Visitor middleware guard error:', err?.message || err);
  }

  return passThroughResponse();
}
