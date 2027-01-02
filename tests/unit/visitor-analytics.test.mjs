import test from 'node:test';
import assert from 'node:assert/strict';

import {
  toISTParts,
  computeIsoWeekInfoFromYmd,
  normalizePagePath,
  parseUserAgent,
  classifySource,
  extractVisitFromRequest,
  resolvePeriodRange,
  previousPeriodRange,
  aggregateVisits
} from '../../lib/visitor-analytics.js';

import {
  parseChunkFilename,
  formatChunkPath,
  appendVisitToGitHub,
  fetchAllVisitsFromGitHub,
  deleteVisitsByScope
} from '../../lib/visitor-db.js';

import middleware, { resetMiddlewareCache } from '../../middleware.js';
import visitorsHandler from '../../lib/visitors-handler.js';
import { createPortalToken } from '../../lib/auth.js';

function createMockGitHubFetch(initialFiles = {}) {
  const store = new Map();
  for (const [k, v] of Object.entries(initialFiles)) {
    store.set(k, {
      content: String(v),
      sha: `sha_${Buffer.from(k).toString('hex').slice(0, 8)}_1`
    });
  }

  let putCount = 0;
  let force409NextPut = false;

  const fetchImpl = async (url, init = {}) => {
    const u = new URL(String(url));
    const method = String(init.method || 'GET').toUpperCase();
    const parts = u.pathname.split('/contents/');
    const repoPath = parts[1] ? decodeURIComponent(parts[1]) : '';

    if (method === 'GET' && repoPath === 'visitors') {
      const items = [];
      for (const [filePath, entry] of store.entries()) {
        if (filePath.startsWith('visitors/')) {
          const name = filePath.slice('visitors/'.length);
          items.push({
            type: 'file',
            name,
            path: filePath,
            sha: entry.sha,
            size: Buffer.byteLength(entry.content, 'utf8')
          });
        }
      }
      if (items.length === 0) {
        return new Response(JSON.stringify({ message: 'Not Found' }), { status: 404 });
      }
      return new Response(JSON.stringify(items), { status: 200 });
    }

    if (method === 'GET') {
      const entry = store.get(repoPath);
      if (!entry) {
        return new Response(JSON.stringify({ message: 'Not Found' }), { status: 404 });
      }
      return new Response(
        JSON.stringify({
          path: repoPath,
          sha: entry.sha,
          size: Buffer.byteLength(entry.content, 'utf8'),
          encoding: 'base64',
          content: Buffer.from(entry.content, 'utf8').toString('base64')
        }),
        { status: 200 }
      );
    }

    if (method === 'PUT') {
      putCount += 1;
      if (force409NextPut) {
        force409NextPut = false;
        return new Response(JSON.stringify({ message: 'SHA conflict' }), { status: 409 });
      }
      const body = JSON.parse(String(init.body || '{}'));
      const existing = store.get(repoPath);
      if (existing && body.sha !== existing.sha) {
        return new Response(JSON.stringify({ message: 'SHA mismatch' }), { status: 409 });
      }
      const decoded = Buffer.from(body.content || '', 'base64').toString('utf8');
      const nextSha = `sha_${putCount}_${Date.now()}`;
      store.set(repoPath, { content: decoded, sha: nextSha });
      return new Response(
        JSON.stringify({
          content: { path: repoPath, sha: nextSha },
          commit: { sha: `commit_${putCount}` }
        }),
        { status: 200 }
      );
    }

    if (method === 'DELETE') {
      if (!store.has(repoPath)) {
        return new Response(JSON.stringify({ message: 'Not Found' }), { status: 404 });
      }
      store.delete(repoPath);
      return new Response(JSON.stringify({ commit: { sha: 'del_1' } }), { status: 200 });
    }

    return new Response('Method Not Allowed', { status: 405 });
  };

  return {
    fetchImpl,
    store,
    getPutCount: () => putCount,
    triggerOneConflict: () => {
      force409NextPut = true;
    }
  };
}

function createMockRes() {
  const headers = new Map();
  let statusCode = 200;
  let body = null;
  let ended = false;
  return {
    setHeader(k, v) {
      headers.set(String(k).toLowerCase(), v);
    },
    getHeader(k) {
      return headers.get(String(k).toLowerCase());
    },
    status(code) {
      statusCode = code;
      return this;
    },
    json(obj) {
      body = obj;
      ended = true;
      return this;
    },
    end(payload) {
      if (payload !== undefined) body = payload;
      ended = true;
      return this;
    },
    getStatus: () => statusCode,
    getBody: () => body,
    isEnded: () => ended
  };
}

test('toISTParts converts UTC timestamps cleanly into +05:30 IST date & ISO week', () => {
  // 2026-12-31 20:00:00 UTC === 2027-01-01 01:30:00 IST (Friday, ISO 2026-W53)
  const parts = toISTParts(new Date('2026-12-31T20:00:00.000Z'));
  assert.equal(parts.ymd, '2027-01-01');
  assert.equal(parts.ym, '2027-01');
  assert.equal(parts.year, 2027);
  assert.equal(parts.hour, 1);
  assert.equal(parts.minute, 30);
  assert.equal(parts.weekday, 'Fri');
  assert.equal(parts.weekKey, '2026-W53');
  assert.equal(parts.weekStartYmd, '2026-12-28');
  assert.equal(parts.weekEndYmd, '2027-01-03');

  const w1 = computeIsoWeekInfoFromYmd('2027-01-04');
  assert.equal(w1.weekKey, '2027-W01');
  assert.equal(w1.weekStartYmd, '2027-01-04');
});

test('normalizePagePath normalizes clinic routes consistently', () => {
  assert.equal(normalizePagePath('/'), '/');
  assert.equal(normalizePagePath('/index.html'), '/');
  assert.equal(normalizePagePath('/diet-plans'), '/diet-plans/');
  assert.equal(normalizePagePath('/diet-plans/index.html'), '/diet-plans/');
  assert.equal(normalizePagePath('/feedback/'), '/feedback/');
  assert.equal(normalizePagePath('/tracker'), '/tracker/');
});

test('parseUserAgent accurately identifies phones, desktop browsers, in-app apps, and bots', () => {
  const android = parseUserAgent(
    'Mozilla/5.0 (Linux; Android 14; SM-S918B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36'
  );
  assert.equal(android.visitorType, 'human');
  assert.equal(android.deviceType, 'Mobile');
  assert.equal(android.deviceBrand, 'Samsung (SM-S918B)');
  assert.equal(android.os, 'Android');
  assert.equal(android.browser, 'Chrome');
  assert.equal(android.browserVersion, '126');

  const igIos = parseUserAgent(
    'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/21F90 Instagram 330.0.0'
  );
  assert.equal(igIos.visitorType, 'human');
  assert.equal(igIos.deviceType, 'Mobile');
  assert.equal(igIos.deviceBrand, 'Apple iPhone');
  assert.equal(igIos.browser, 'Instagram In-App');

  const bot = parseUserAgent('Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)');
  assert.equal(bot.visitorType, 'bot');
  assert.equal(bot.deviceType, 'Bot');
  assert.equal(bot.botName, 'Googlebot');
});

test('classifySource attributes UTMs, gclid, fbclid, search referrers, and direct hits', () => {
  const waUtm = classifySource({
    urlSearchParams: new URLSearchParams('utm_source=whatsapp&utm_medium=broadcast&utm_campaign=immunity')
  });
  assert.equal(waUtm.channel, 'WhatsApp');
  assert.equal(waUtm.utmCampaign, 'immunity');

  const gads = classifySource({ urlSearchParams: new URLSearchParams('gclid=EAIaIQobChMI') });
  assert.equal(gads.channel, 'Google Ads');
  assert.equal(gads.hasGclid, true);

  const googleOrg = classifySource({ referer: 'https://www.google.co.in/search?q=noble+homeopathy' });
  assert.equal(googleOrg.channel, 'Google Search');
  assert.equal(googleOrg.refHost, 'google.co.in');

  const direct = classifySource({});
  assert.equal(direct.channel, 'Direct / Bookmark');
  assert.equal(direct.refHost, '(direct)');
});

test('extractVisitFromRequest parses Vercel geo headers, IP, POP, and visitor signature', async () => {
  const req = new Request('https://www.noblehomoeopathy.com/diet-plans?plan=pcod&utm_source=instagram', {
    headers: {
      'user-agent': 'Mozilla/5.0 (Linux; Android 14; Pixel 8) Chrome/125.0.0.0 Mobile Safari/537.36',
      'accept-language': 'en-IN,en;q=0.9',
      'x-vercel-forwarded-for': '49.205.112.18, 10.0.0.1',
      'x-vercel-ip-country': 'IN',
      'x-vercel-ip-country-region': 'KA',
      'x-vercel-ip-city': 'Bengaluru',
      'x-vercel-ip-continent': 'AS',
      'x-vercel-ip-latitude': '12.9716',
      'x-vercel-ip-longitude': '77.5946',
      'x-vercel-ip-postal-code': '560001',
      'x-vercel-ip-timezone': 'Asia/Kolkata',
      'x-vercel-id': 'bom1::xyz-999'
    }
  });

  const visit = await extractVisitFromRequest(req, new Date('2027-01-02T10:15:00.000Z'));
  assert.equal(visit.path, '/diet-plans/');
  assert.equal(visit.pageLabel, 'Diet Plans (₹39)');
  assert.equal(visit.ymd, '2027-01-02');
  assert.equal(visit.time.startsWith('15:45'), true);
  assert.equal(visit.ip, '49.205.112.18');
  assert.equal(visit.country, 'India');
  assert.equal(visit.region, 'Karnataka');
  assert.equal(visit.city, 'Bengaluru');
  assert.equal(visit.postal, '560001');
  assert.equal(visit.edgePop, 'bom1');
  assert.equal(visit.channel, 'Instagram');
  assert.equal(visit.planParam, 'pcod');
  assert.equal(visit.visitorId.startsWith('v_'), true);
});

test('resolvePeriodRange and previousPeriodRange handle presets and comparisons accurately', () => {
  const now = new Date('2027-01-02T12:00:00.000Z'); // IST: 2027-01-02 (Sat, week 2026-W53: Dec 28 - Jan 03)
  assert.deepEqual(resolvePeriodRange({ preset: 'today', now }), {
    preset: 'today',
    from: '2027-01-02',
    to: '2027-01-02'
  });
  assert.deepEqual(resolvePeriodRange({ preset: 'yesterday', now }), {
    preset: 'yesterday',
    from: '2027-01-01',
    to: '2027-01-01'
  });
  assert.deepEqual(resolvePeriodRange({ preset: 'this_week', now }), {
    preset: 'this_week',
    from: '2026-12-28',
    to: '2027-01-02'
  });
  assert.deepEqual(resolvePeriodRange({ preset: 'last_month', now }), {
    preset: 'last_month',
    from: '2026-12-01',
    to: '2026-12-31'
  });
  assert.deepEqual(previousPeriodRange('2027-01-01', '2027-01-07'), {
    from: '2026-12-25',
    to: '2026-12-31',
    days: 7
  });
});

test('aggregateVisits computes pulse, day/week/month/year/period rollups, and filters correctly', () => {
  const now = new Date('2027-01-02T12:00:00.000Z');
  const records = [
    {
      ts: '2025-11-10T06:00:00.000Z',
      path: '/',
      visitorId: 'v_a',
      ip: '1.1.1.1',
      visitorType: 'human',
      deviceType: 'Mobile',
      countryCode: 'IN',
      country: 'India',
      city: 'Chennai',
      channel: 'Google Search'
    },
    {
      ts: '2026-12-30T08:00:00.000Z',
      path: '/diet-plans/',
      visitorId: 'v_a',
      ip: '1.1.1.1',
      visitorType: 'human',
      deviceType: 'Mobile',
      countryCode: 'IN',
      country: 'India',
      city: 'Chennai',
      channel: 'WhatsApp'
    },
    {
      ts: '2027-01-01T08:00:00.000Z',
      path: '/tracker/',
      visitorId: 'v_b',
      ip: '2.2.2.2',
      visitorType: 'human',
      deviceType: 'Desktop',
      countryCode: 'AE',
      country: 'United Arab Emirates',
      city: 'Dubai',
      channel: 'Direct / Bookmark'
    },
    {
      ts: '2027-01-02T09:00:00.000Z',
      path: '/',
      visitorId: 'v_a',
      ip: '1.1.1.1',
      visitorType: 'human',
      deviceType: 'Mobile',
      countryCode: 'IN',
      country: 'India',
      city: 'Chennai',
      channel: 'WhatsApp'
    },
    {
      ts: '2027-01-02T09:30:00.000Z',
      path: '/feedback/',
      visitorId: 'v_bot',
      ip: '66.249.66.1',
      visitorType: 'bot',
      botName: 'Googlebot',
      deviceType: 'Bot / Crawler',
      countryCode: 'US',
      country: 'United States',
      city: 'Mountain View',
      channel: 'Direct / Bookmark'
    }
  ];

  const agg = aggregateVisits(records, { preset: '7d', bots: 'exclude', now });
  assert.equal(agg.pulse.todayVisits, 1);
  assert.equal(agg.pulse.yesterdayVisits, 1);
  assert.equal(agg.pulse.thisWeekVisits, 3); // Dec 30 + Jan 1 + Jan 2 (all in 2026-W53)
  assert.equal(agg.pulse.thisMonthVisits, 2);
  assert.equal(agg.pulse.thisYearVisits, 2);
  assert.equal(agg.pulse.allTimeVisits, 4);
  assert.equal(agg.pulse.botVisitsTotal, 1);
  assert.equal(agg.pulse.botVisitsToday, 1);

  assert.equal(agg.summary.totalVisits, 3);
  assert.equal(agg.summary.uniqueVisitors, 2);
  assert.equal(agg.summary.returningVisits, 2); // v_a first seen in 2025, returns Dec 30 & Jan 2
  assert.equal(agg.dayWise.length, 7);
  assert.equal(agg.weekWise.length, 2); // 2026-W53 and 2025-W46
  assert.equal(agg.monthWise.length, 3); // 2027-01, 2026-12, 2025-11
  assert.equal(agg.yearWise.length, 3); // 2027, 2026, 2025

  const botsOnly = aggregateVisits(records, { preset: 'all', bots: 'only', now });
  assert.equal(botsOnly.summary.totalVisits, 1);
  assert.equal(botsOnly.recentVisits[0].botName, 'Googlebot');

  const cityFiltered = aggregateVisits(records, { preset: 'all', city: 'Dubai', now });
  assert.equal(cityFiltered.summary.totalVisits, 1);
  assert.equal(cityFiltered.recentVisits[0].country, 'United Arab Emirates');
});

test('visitor-db appends NDJSON, deduplicates within 5s, retries 409 conflicts, rolls chunks, and prunes test records', async () => {
  assert.deepEqual(parseChunkFilename('2027-01.ndjson'), { ym: '2027-01', part: 1 });
  assert.deepEqual(parseChunkFilename('2027-01_p3.ndjson'), { ym: '2027-01', part: 3 });
  assert.equal(formatChunkPath('2027-01', 1), 'visitors/2027-01.ndjson');
  assert.equal(formatChunkPath('2027-01', 2), 'visitors/2027-01_p2.ndjson');

  const mock = createMockGitHubFetch();
  const v1 = {
    id: '1_abc',
    ts: '2027-01-02T10:00:00.000Z',
    ymd: '2027-01-02',
    ym: '2027-01',
    path: '/',
    visitorId: 'v_1234',
    city: 'Bengaluru',
    isTest: true
  };

  const res1 = await appendVisitToGitHub('tok', v1, {
    fetchImpl: mock.fetchImpl,
    retryDelayMs: 0
  });
  assert.equal(res1.ok, true);
  assert.equal(res1.deduplicated, false);
  assert.equal(res1.path, 'visitors/2027-01.ndjson');

  // Same visitor + same path within 2 seconds => deduplicated without PUT
  const vDup = { ...v1, id: '2_def', ts: '2027-01-02T10:00:02.000Z' };
  const resDup = await appendVisitToGitHub('tok', vDup, {
    fetchImpl: mock.fetchImpl,
    retryDelayMs: 0
  });
  assert.equal(resDup.deduplicated, true);
  assert.equal(mock.getPutCount(), 1);

  // Trigger a 409 conflict on next distinct visit and confirm retry succeeds
  mock.triggerOneConflict();
  const v2 = { ...v1, id: '3_ghi', ts: '2027-01-02T10:00:10.000Z', path: '/tracker/', isTest: false };
  const res2 = await appendVisitToGitHub('tok', v2, {
    fetchImpl: mock.fetchImpl,
    retryDelayMs: 0
  });
  assert.equal(res2.ok, true);
  assert.equal(res2.attempt, 1);

  // Force chunk rollover with tiny maxChunkBytes
  const v3 = { ...v2, id: '4_jkl', ts: '2027-01-02T10:01:00.000Z', path: '/diet-plans/' };
  const res3 = await appendVisitToGitHub('tok', v3, {
    fetchImpl: mock.fetchImpl,
    maxChunkBytes: 50,
    retryDelayMs: 0
  });
  assert.equal(res3.path, 'visitors/2027-01_p2.ndjson');

  const loaded = await fetchAllVisitsFromGitHub('tok', { fetchImpl: mock.fetchImpl });
  assert.equal(loaded.files.length, 2);
  assert.equal(loaded.visits.length, 3);

  const pruned = await deleteVisitsByScope('tok', 'test', {
    fetchImpl: mock.fetchImpl,
    retryDelayMs: 0
  });
  assert.equal(pruned.removedCount, 1);

  const afterPrune = await fetchAllVisitsFromGitHub('tok', { fetchImpl: mock.fetchImpl });
  assert.equal(afterPrune.visits.length, 2);
  assert.equal(afterPrune.visits.every((r) => !r.isTest), true);
});

test('middleware passes through immediately, dedups bursts, ignores prefetches, and fails open without token', async () => {
  const mock = createMockGitHubFetch();
  const origFetch = globalThis.fetch;
  const origToken = process.env.GITHUB_TOKEN;
  globalThis.fetch = mock.fetchImpl;
  process.env.GITHUB_TOKEN = 'test_gh_token';
  resetMiddlewareCache();

  try {
    const pending = [];
    const req1 = new Request('https://www.noblehomoeopathy.com/', {
      headers: {
        'user-agent': 'Mozilla/5.0 Chrome/126.0.0.0',
        'sec-fetch-dest': 'document',
        'x-vercel-forwarded-for': '122.164.10.20',
        'x-vercel-ip-country': 'IN',
        'x-vercel-ip-city': 'Coimbatore'
      }
    });
    const resp1 = middleware(req1, { waitUntil: (p) => pending.push(p) });
    assert.equal(resp1.headers.get('x-middleware-next'), '1');
    await Promise.all(pending);
    assert.equal(mock.store.has(`visitors/${toISTParts(new Date()).ym}.ndjson`), true);

    // Burst reload within 4s hits warm cache -> no extra GitHub PUT
    const putsBefore = mock.getPutCount();
    const pending2 = [];
    middleware(req1, { waitUntil: (p) => pending2.push(p) });
    await Promise.all(pending2);
    assert.equal(mock.getPutCount(), putsBefore);

    // Prefetch and non-document requests must be skipped completely
    const prefetchReq = new Request('https://www.noblehomoeopathy.com/diet-plans/', {
      headers: { 'sec-purpose': 'prefetch' }
    });
    const pending3 = [];
    const pResp = middleware(prefetchReq, { waitUntil: (p) => pending3.push(p) });
    assert.equal(pResp.headers.get('x-middleware-next'), '1');
    assert.equal(pending3.length, 0);

    const imgReq = new Request('https://www.noblehomoeopathy.com/', {
      headers: { 'sec-fetch-dest': 'image' }
    });
    middleware(imgReq, { waitUntil: (p) => pending3.push(p) });
    assert.equal(pending3.length, 0);

    // Fail-open when GITHUB_TOKEN is missing
    delete process.env.GITHUB_TOKEN;
    const noTokResp = middleware(req1, { waitUntil: (p) => pending3.push(p) });
    assert.equal(noTokResp.headers.get('x-middleware-next'), '1');
    assert.equal(pending3.length, 0);
  } finally {
    globalThis.fetch = origFetch;
    if (origToken === undefined) delete process.env.GITHUB_TOKEN;
    else process.env.GITHUB_TOKEN = origToken;
    resetMiddlewareCache();
  }
});

test('api/visitors enforces portal auth and supports GET, POST test-ping, and DELETE prune', async () => {
  const sampleRow = JSON.stringify({
    id: 'vrow_1',
    ts: '2027-01-02T08:00:00.000Z',
    path: '/',
    visitorId: 'v_api_1',
    ip: '10.10.10.10',
    visitorType: 'human',
    deviceType: 'Desktop',
    countryCode: 'IN',
    country: 'India',
    city: 'Mumbai',
    channel: 'Direct / Bookmark'
  }) + '\n';

  const mock = createMockGitHubFetch({
    'visitors/2027-01.ndjson': sampleRow
  });

  const origFetch = globalThis.fetch;
  const origToken = process.env.GITHUB_TOKEN;
  const origSecret = process.env.PORTAL_JWT_SECRET;
  globalThis.fetch = mock.fetchImpl;
  process.env.GITHUB_TOKEN = 'test_gh_token';
  process.env.PORTAL_JWT_SECRET = 'test_portal_secret_123456789';

  try {
    // Unauthorized
    const unauthRes = createMockRes();
    await visitorsHandler({ method: 'GET', headers: {}, url: '/api/visitors' }, unauthRes);
    assert.equal(unauthRes.getStatus(), 401);

    const token = createPortalToken({ sub: 'Dr. Kokhila' });
    const authHeaders = { authorization: `Bearer ${token}` };

    // GET
    const getRes = createMockRes();
    await visitorsHandler(
      { method: 'GET', headers: authHeaders, url: '/api/visitors?preset=all' },
      getRes
    );
    assert.equal(getRes.getStatus(), 200);
    const getBody = getRes.getBody();
    assert.equal(getBody.summary.totalVisits, 1);
    assert.equal(getBody.recentVisits[0].city, 'Mumbai');
    assert.equal(getBody.storage.fileCount, 1);

    // POST test-ping
    const postRes = createMockRes();
    await visitorsHandler(
      {
        method: 'POST',
        headers: {
          ...authHeaders,
          'user-agent': 'Mozilla/5.0 Chrome/126.0.0.0',
          'x-vercel-ip-country': 'IN',
          'x-vercel-ip-city': 'Salem'
        },
        url: '/api/visitors',
        body: { action: 'test-ping', path: '/' }
      },
      postRes
    );
    assert.equal(postRes.getStatus(), 200);
    assert.equal(postRes.getBody().visit.isTest, true);
    assert.equal(postRes.getBody().visit.city, 'Salem');

    // DELETE test pings
    const delRes = createMockRes();
    await visitorsHandler(
      { method: 'DELETE', headers: authHeaders, url: '/api/visitors?scope=test' },
      delRes
    );
    assert.equal(delRes.getStatus(), 200);
    assert.equal(delRes.getBody().removedCount, 1);
  } finally {
    globalThis.fetch = origFetch;
    if (origToken === undefined) delete process.env.GITHUB_TOKEN;
    else process.env.GITHUB_TOKEN = origToken;
    if (origSecret === undefined) delete process.env.PORTAL_JWT_SECRET;
    else process.env.PORTAL_JWT_SECRET = origSecret;
  }
});
