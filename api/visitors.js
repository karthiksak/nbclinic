import { applyCors, requirePortalAuth } from '../lib/auth.js';
import {
  extractVisitFromRequest,
  aggregateVisits,
  normalizePagePath,
  getPageLabel
} from '../lib/visitor-analytics.js';
import {
  appendVisitToGitHub,
  fetchAllVisitsFromGitHub,
  deleteVisitsByScope,
  resolveVisitorRepo
} from '../lib/visitor-db.js';

function getSearchParams(req) {
  const url = new URL(String(req.url || '/api/visitors'), 'https://www.noblehomoeopathy.com');
  const params = url.searchParams;
  if (req.query && typeof req.query === 'object') {
    for (const [k, v] of Object.entries(req.query)) {
      if (v !== undefined && v !== null && !params.has(k)) {
        params.set(k, Array.isArray(v) ? String(v[0] ?? '') : String(v));
      }
    }
  }
  return params;
}

async function readJsonBody(req) {
  if (req.body && typeof req.body === 'object') {
    return req.body;
  }
  if (typeof req.body === 'string') {
    try {
      return req.body ? JSON.parse(req.body) : {};
    } catch {
      return {};
    }
  }
  if (req.readable && typeof req[Symbol.asyncIterator] === 'function') {
    const chunks = [];
    for await (const chunk of req) {
      chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk);
    }
    const raw = Buffer.concat(chunks).toString('utf8').trim();
    if (!raw) return {};
    try {
      return JSON.parse(raw);
    } catch {
      return {};
    }
  }
  return {};
}

export default async function handler(req, res) {
  if (applyCors(req, res)) return;

  const portal = requirePortalAuth(req, res);
  if (!portal) return;

  res.setHeader('Cache-Control', 'no-store');

  const token = process.env.GITHUB_TOKEN;
  if (!token) {
    return res.status(500).json({ error: 'GITHUB_TOKEN is not configured on the server.' });
  }

  try {
    const method = String(req.method || 'GET').toUpperCase();

    if (method === 'GET') {
      const params = getSearchParams(req);
      const { files, visits } = await fetchAllVisitsFromGitHub(token);

      const analytics = aggregateVisits(visits, {
        preset: params.get('preset') || '30d',
        from: params.get('from') || '',
        to: params.get('to') || '',
        bots: params.get('bots') || 'exclude',
        page: params.get('page') || '',
        country: params.get('country') || '',
        city: params.get('city') || '',
        source: params.get('source') || '',
        device: params.get('device') || '',
        search: params.get('search') || '',
        limit: params.get('limit') || '1000'
      });

      const testCount = visits.reduce((acc, r) => acc + (r && r.isTest ? 1 : 0), 0);

      return res.status(200).json({
        ...analytics,
        storage: {
          repo: resolveVisitorRepo(),
          fileCount: files.length,
          testCount,
          files: files.map((f) => ({ name: f.name, size: f.size }))
        }
      });
    }

    if (method === 'POST') {
      const body = await readJsonBody(req);
      const action = String(body.action || 'test-ping').toLowerCase();
      if (action !== 'test-ping' && action !== 'record-test') {
        return res.status(400).json({ error: `Unsupported action: ${action}` });
      }

      const targetPath = normalizePagePath(body.path || '/');
      const syntheticReq = {
        url: targetPath,
        headers: req.headers || {}
      };
      const visit = await extractVisitFromRequest(syntheticReq);
      visit.isTest = true;
      visit.path = targetPath;
      visit.pageLabel = getPageLabel(targetPath);

      const saved = await appendVisitToGitHub(token, visit);
      return res.status(200).json({ ok: true, visit, saved });
    }

    if (method === 'DELETE') {
      const params = getSearchParams(req);
      const body = await readJsonBody(req);
      const scope = String(body.scope || params.get('scope') || '').toLowerCase();
      if (scope !== 'test' && scope !== 'bots') {
        return res.status(400).json({ error: 'Invalid scope. Expected "test" or "bots".' });
      }

      const result = await deleteVisitsByScope(token, scope);
      return res.status(200).json({ ok: true, ...result });
    }

    res.setHeader('Allow', 'GET, POST, DELETE, OPTIONS');
    return res.status(405).json({ error: 'Method not allowed' });
  } catch (err) {
    console.error('Visitor API error:', err);
    return res.status(500).json({
      error: err?.message || 'Internal server error loading visitor analytics'
    });
  }
}
