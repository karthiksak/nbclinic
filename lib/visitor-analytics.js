const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

const PAGE_LABELS = {
  '/': 'Home Page',
  '/diet-plans/': 'Diet Plans (₹39)',
  '/feedback/': 'Patient Feedback',
  '/tracker/': 'Clinic Portal',
  '/admin/': 'CMS Admin'
};

const IN_REGION_NAMES = {
  AN: 'Andaman & Nicobar',
  AP: 'Andhra Pradesh',
  AR: 'Arunachal Pradesh',
  AS: 'Assam',
  BR: 'Bihar',
  CH: 'Chandigarh',
  CG: 'Chhattisgarh',
  CT: 'Chhattisgarh',
  DD: 'Dadra & Nagar Haveli and Daman & Diu',
  DH: 'Dadra & Nagar Haveli and Daman & Diu',
  DL: 'Delhi',
  GA: 'Goa',
  GJ: 'Gujarat',
  HP: 'Himachal Pradesh',
  HR: 'Haryana',
  JH: 'Jharkhand',
  JK: 'Jammu & Kashmir',
  KA: 'Karnataka',
  KL: 'Kerala',
  LA: 'Ladakh',
  LD: 'Lakshadweep',
  MH: 'Maharashtra',
  ML: 'Meghalaya',
  MN: 'Manipur',
  MP: 'Madhya Pradesh',
  MZ: 'Mizoram',
  NL: 'Nagaland',
  OD: 'Odisha',
  OR: 'Odisha',
  PB: 'Punjab',
  PY: 'Puducherry',
  RJ: 'Rajasthan',
  SK: 'Sikkim',
  TG: 'Telangana',
  TS: 'Telangana',
  TN: 'Tamil Nadu',
  TR: 'Tripura',
  UK: 'Uttarakhand',
  UT: 'Uttarakhand',
  UP: 'Uttar Pradesh',
  WB: 'West Bengal'
};

const CONTINENT_NAMES = {
  AF: 'Africa',
  AN: 'Antarctica',
  AS: 'Asia',
  EU: 'Europe',
  NA: 'North America',
  OC: 'Oceania',
  SA: 'South America'
};

const WEEKDAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTH_NAMES_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

let regionDisplayNames = null;
function getCountryName(code) {
  const c = String(code || '').trim().toUpperCase();
  if (!c) return 'Unknown';
  try {
    if (!regionDisplayNames) {
      regionDisplayNames = new Intl.DisplayNames(['en'], { type: 'region' });
    }
    return regionDisplayNames.of(c) || c;
  } catch {
    return c;
  }
}

export function getRegionName(countryCode, regionCode) {
  const r = String(regionCode || '').trim().toUpperCase();
  const c = String(countryCode || '').trim().toUpperCase();
  if (!r) return '';
  if (c === 'IN' && IN_REGION_NAMES[r]) return IN_REGION_NAMES[r];
  return r;
}

export function getCountryFlag(code) {
  const c = String(code || '').trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(c)) return '🌐';
  return String.fromCodePoint(127397 + c.charCodeAt(0), 127397 + c.charCodeAt(1));
}

export function safeDecode(val) {
  if (val === undefined || val === null) return '';
  const raw = String(val).trim();
  if (!raw) return '';
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

export function getHeader(headers, name) {
  if (!headers) return '';
  if (typeof headers.get === 'function') {
    return headers.get(name) || '';
  }
  const lower = name.toLowerCase();
  for (const k of Object.keys(headers)) {
    if (k.toLowerCase() === lower) {
      const v = headers[k];
      return Array.isArray(v) ? (v[0] || '') : (v || '');
    }
  }
  return '';
}

function pad2(n) {
  return String(n).padStart(2, '0');
}

export function ymdFromParts(y, m, d) {
  return `${y}-${pad2(m)}-${pad2(d)}`;
}

export function shiftYmd(ymd, deltaDays) {
  const m = String(ymd || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return '';
  const dt = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + deltaDays));
  return ymdFromParts(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate());
}

export function formatShortDate(ymd) {
  const m = String(ymd || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return ymd || '';
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  return `${pad2(d)} ${MONTH_NAMES_SHORT[mo - 1] || ''} ${y}`;
}

export function formatMonthLabel(ym) {
  const m = String(ym || '').match(/^(\d{4})-(\d{2})$/);
  if (!m) return ym || '';
  const y = Number(m[1]);
  const mo = Number(m[2]);
  return `${MONTH_NAMES_SHORT[mo - 1] || ''} ${y}`;
}

export function computeIsoWeekInfoFromYmd(ymd) {
  const m = String(ymd || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return { weekKey: '', weekStartYmd: '', weekEndYmd: '', weekLabel: '' };
  const utc = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  const dayNum = utc.getUTCDay() || 7; // 1=Mon .. 7=Sun
  const monday = new Date(utc.getTime() - (dayNum - 1) * 86400000);
  const sunday = new Date(monday.getTime() + 6 * 86400000);
  const thursday = new Date(monday.getTime() + 3 * 86400000);
  const isoYear = thursday.getUTCFullYear();
  const jan1 = new Date(Date.UTC(isoYear, 0, 1));
  const weekNo = Math.ceil((((thursday - jan1) / 86400000) + 1) / 7);

  const weekStartYmd = ymdFromParts(monday.getUTCFullYear(), monday.getUTCMonth() + 1, monday.getUTCDate());
  const weekEndYmd = ymdFromParts(sunday.getUTCFullYear(), sunday.getUTCMonth() + 1, sunday.getUTCDate());
  const weekKey = `${isoYear}-W${pad2(weekNo)}`;

  const sM = MONTH_NAMES_SHORT[monday.getUTCMonth()];
  const eM = MONTH_NAMES_SHORT[sunday.getUTCMonth()];
  const sY = monday.getUTCFullYear();
  const eY = sunday.getUTCFullYear();
  const weekLabel = sY === eY
    ? `${pad2(monday.getUTCDate())} ${sM} – ${pad2(sunday.getUTCDate())} ${eM} ${eY}`
    : `${pad2(monday.getUTCDate())} ${sM} ${sY} – ${pad2(sunday.getUTCDate())} ${eM} ${eY}`;

  return { weekKey, weekStartYmd, weekEndYmd, weekLabel };
}

export function toISTParts(input = new Date()) {
  const date = input instanceof Date ? input : new Date(input);
  const validDate = Number.isNaN(date.getTime()) ? new Date() : date;
  const ist = new Date(validDate.getTime() + IST_OFFSET_MS);
  const year = ist.getUTCFullYear();
  const month = ist.getUTCMonth() + 1;
  const day = ist.getUTCDate();
  const hour = ist.getUTCHours();
  const minute = ist.getUTCMinutes();
  const second = ist.getUTCSeconds();
  const dow = ist.getUTCDay();
  const ymd = ymdFromParts(year, month, day);
  const ym = `${year}-${pad2(month)}`;
  const timeStr = `${pad2(hour)}:${pad2(minute)}:${pad2(second)}`;
  const weekInfo = computeIsoWeekInfoFromYmd(ymd);
  return {
    year,
    month,
    day,
    hour,
    minute,
    second,
    dow,
    weekday: WEEKDAY_NAMES[dow],
    ymd,
    ym,
    timeStr,
    ...weekInfo
  };
}

export function normalizePagePath(pathname) {
  let p = String(pathname || '/').trim();
  if (!p.startsWith('/')) p = '/' + p;
  p = p.replace(/\/{2,}/g, '/');
  if (p === '/index.html') return '/';
  if (p.endsWith('/index.html')) {
    p = p.slice(0, -'index.html'.length);
  }
  if (p !== '/' && !p.endsWith('/') && !/\.[a-z0-9]+$/i.test(p)) {
    p += '/';
  }
  return p;
}

export function getPageLabel(path) {
  const norm = normalizePagePath(path);
  return PAGE_LABELS[norm] || norm;
}

export function parseUserAgent(uaRaw, headers) {
  const ua = String(uaRaw || '').trim();
  const secPlatform = safeDecode(getHeader(headers, 'sec-ch-ua-platform')).replace(/^"|"$/g, '');
  const secMobile = getHeader(headers, 'sec-ch-ua-mobile');
  const secUa = getHeader(headers, 'sec-ch-ua');

  const isWhatsAppPreview = /^WhatsApp\//i.test(ua) || (/whatsapp/i.test(ua) && !/Mozilla\/5\.0/i.test(ua));
  const botPatterns = [
    [/googlebot|google-inspectiontool|storebot-google/i, 'Googlebot'],
    [/bingbot|msnbot|bingpreview/i, 'Bingbot'],
    [/yandexbot/i, 'YandexBot'],
    [/baiduspider/i, 'Baiduspider'],
    [/duckduckbot/i, 'DuckDuckBot'],
    [/applebot/i, 'Applebot'],
    [/gptbot|oai-searchbot|chatgpt-user/i, 'OpenAI / ChatGPT'],
    [/claudebot|claude-user|anthropic-ai/i, 'Anthropic / Claude'],
    [/perplexitybot|perplexity-user/i, 'PerplexityBot'],
    [/facebookexternalhit|facebot/i, 'Facebook Preview'],
    [/twitterbot/i, 'Twitter / X Preview'],
    [/linkedinbot/i, 'LinkedIn Preview'],
    [/telegrambot/i, 'Telegram Preview'],
    [/slackbot/i, 'Slackbot'],
    [/discordbot/i, 'Discordbot'],
    [/semrushbot|ahrefsbot|mj12bot|dotbot|petalbot|bytespider|ccbot/i, 'SEO / Web Crawler'],
    [/uptimerobot|pingdom|statuscake|betterstack|vercel-screenshot/i, 'Monitor / Screenshot'],
    [/headlesschrome|lighthouse|pagespeed|puppeteer|playwright/i, 'Automated Browser'],
    [/curl\/|wget\/|python-requests|python-urllib|axios\/|node-fetch|undici|go-http-client|java\/|postmanruntime|scrapy/i, 'CLI / Script Client'],
    [/bot|crawl|spider|slurp|scraper|archiver/i, 'Bot / Crawler']
  ];

  let visitorType = 'human';
  let botName = '';
  if (!ua) {
    visitorType = 'bot';
    botName = 'Empty User-Agent';
  } else if (isWhatsAppPreview) {
    visitorType = 'bot';
    botName = 'WhatsApp Link Preview';
  } else {
    for (const [re, name] of botPatterns) {
      if (re.test(ua)) {
        visitorType = 'bot';
        botName = name;
        break;
      }
    }
  }

  // OS detection
  let os = 'Unknown';
  let osVersion = '';
  if (/iPhone|iPad|iPod/i.test(ua)) {
    os = 'iOS';
    const m = ua.match(/OS (\d+[_.\d]*)/i);
    if (m) osVersion = m[1].replace(/_/g, '.');
  } else if (/Android/i.test(ua)) {
    os = 'Android';
    const m = ua.match(/Android\s+([0-9.]+)/i);
    if (m) osVersion = m[1];
  } else if (/Windows NT/i.test(ua)) {
    os = 'Windows';
    if (/Windows NT 10\.0/i.test(ua)) osVersion = '10/11';
    else if (/Windows NT 6\.3/i.test(ua)) osVersion = '8.1';
    else if (/Windows NT 6\.2/i.test(ua)) osVersion = '8';
    else if (/Windows NT 6\.1/i.test(ua)) osVersion = '7';
  } else if (/Mac OS X|Macintosh/i.test(ua)) {
    os = 'macOS';
    const m = ua.match(/Mac OS X\s+(\d+[_\.\d]*)/i);
    if (m) osVersion = m[1].replace(/_/g, '.');
  } else if (/CrOS/i.test(ua)) {
    os = 'ChromeOS';
  } else if (/Linux/i.test(ua)) {
    os = 'Linux';
  } else if (secPlatform) {
    os = secPlatform;
  }

  // Device Type & Brand
  let deviceType = 'Desktop';
  if (visitorType === 'bot') {
    deviceType = 'Bot';
  } else if (/iPad|Tablet|PlayBook|Silk/i.test(ua) || (/Android/i.test(ua) && !/Mobile/i.test(ua))) {
    deviceType = 'Tablet';
  } else if (/Mobile|iPhone|iPod|Android.*Mobile|Windows Phone|Opera Mini|IEMobile/i.test(ua) || secMobile === '?1') {
    deviceType = 'Mobile';
  }

  let deviceBrand = 'Unknown';
  if (visitorType === 'bot') {
    deviceBrand = botName || 'Bot';
  } else if (/iPhone/i.test(ua)) {
    deviceBrand = 'Apple iPhone';
  } else if (/iPad/i.test(ua)) {
    deviceBrand = 'Apple iPad';
  } else if (/Macintosh/i.test(ua)) {
    deviceBrand = 'Apple Mac';
  } else if (/SM-[A-Z0-9]+|Samsung|SAMSUNG/i.test(ua)) {
    const m = ua.match(/(SM-[A-Z0-9]+)/i);
    deviceBrand = m ? `Samsung (${m[1].toUpperCase()})` : 'Samsung';
  } else if (/Pixel\s*[0-9A-Za-z ]*/i.test(ua)) {
    const m = ua.match(/(Pixel\s*[0-9A-Za-z]*)/i);
    deviceBrand = m ? `Google ${m[1].trim()}` : 'Google Pixel';
  } else if (/OnePlus|ONEPLUS|CPH24|CPH25|CPH26|NE22|LE21|IN20/i.test(ua)) {
    deviceBrand = 'OnePlus';
  } else if (/Redmi|POCO|Xiaomi|Mi\s+\d+|M2\d{3}|22\d{2}|23\d{2}|24\d{2}/i.test(ua)) {
    deviceBrand = /POCO/i.test(ua) ? 'POCO' : (/Redmi/i.test(ua) ? 'Xiaomi Redmi' : 'Xiaomi');
  } else if (/RMX\d+|Realme/i.test(ua)) {
    deviceBrand = 'Realme';
  } else if (/V2\d{3}|vivo/i.test(ua)) {
    deviceBrand = 'Vivo';
  } else if (/CPH\d+|OPPO/i.test(ua)) {
    deviceBrand = 'OPPO';
  } else if (/moto|Motorola/i.test(ua)) {
    deviceBrand = 'Motorola';
  } else if (os === 'Windows') {
    deviceBrand = 'Windows PC';
  } else if (os === 'Linux') {
    deviceBrand = 'Linux PC';
  } else if (os === 'Android') {
    deviceBrand = 'Android Device';
  }

  // Browser detection
  let browser = 'Unknown';
  let browserVersion = '';
  if (visitorType === 'bot') {
    browser = botName || 'Bot';
  } else if (/Instagram/i.test(ua)) {
    browser = 'Instagram In-App';
  } else if (/FBAN|FBAV|FB_IAB/i.test(ua)) {
    browser = 'Facebook In-App';
  } else if (/WhatsApp/i.test(ua)) {
    browser = 'WhatsApp In-App';
  } else if (/SamsungBrowser\/([0-9.]+)/i.test(ua)) {
    browser = 'Samsung Internet';
    browserVersion = ua.match(/SamsungBrowser\/([0-9.]+)/i)?.[1] || '';
  } else if (/EdgA?\/([0-9.]+)|EdgiOS\/([0-9.]+)/i.test(ua)) {
    browser = 'Microsoft Edge';
    const m = ua.match(/(?:EdgA?|EdgiOS)\/([0-9.]+)/i);
    browserVersion = m?.[1] || '';
  } else if (/OPR\/([0-9.]+)|Opera/i.test(ua)) {
    browser = 'Opera';
    browserVersion = ua.match(/OPR\/([0-9.]+)/i)?.[1] || '';
  } else if (/DuckDuckGo\/([0-9.]+)/i.test(ua)) {
    browser = 'DuckDuckGo';
    browserVersion = ua.match(/DuckDuckGo\/([0-9.]+)/i)?.[1] || '';
  } else if (/FxiOS\/([0-9.]+)|Firefox\/([0-9.]+)/i.test(ua)) {
    browser = 'Firefox';
    const m = ua.match(/(?:FxiOS|Firefox)\/([0-9.]+)/i);
    browserVersion = m?.[1] || '';
  } else if (/CriOS\/([0-9.]+)/i.test(ua)) {
    browser = 'Chrome (iOS)';
    browserVersion = ua.match(/CriOS\/([0-9.]+)/i)?.[1] || '';
  } else if (/Chrome\/([0-9.]+)/i.test(ua)) {
    browser = 'Chrome';
    browserVersion = ua.match(/Chrome\/([0-9.]+)/i)?.[1] || '';
  } else if (/Safari\/([0-9.]+)/i.test(ua)) {
    browser = 'Safari';
    browserVersion = ua.match(/Version\/([0-9.]+)/i)?.[1] || '';
  } else if (secUa) {
    if (/Google Chrome/i.test(secUa)) browser = 'Chrome';
    else if (/Microsoft Edge/i.test(secUa)) browser = 'Microsoft Edge';
    else if (/Brave/i.test(secUa)) browser = 'Brave';
  }

  return {
    visitorType,
    botName,
    deviceType,
    deviceBrand,
    os,
    osVersion,
    browser,
    browserVersion: browserVersion ? browserVersion.split('.')[0] : ''
  };
}

export function classifySource({ referer = '', urlSearchParams, browser = '' }) {
  const params = urlSearchParams || new URLSearchParams();
  const utmSource = (params.get('utm_source') || '').trim();
  const utmMedium = (params.get('utm_medium') || '').trim();
  const utmCampaign = (params.get('utm_campaign') || '').trim();
  const utmTerm = (params.get('utm_term') || '').trim();
  const utmContent = (params.get('utm_content') || '').trim();
  const gclid = (params.get('gclid') || '').trim();
  const fbclid = (params.get('fbclid') || '').trim();
  const refParam = (params.get('ref') || '').trim();

  let refHost = '';
  let refUrl = String(referer || '').trim();
  if (refUrl) {
    try {
      const parsed = new URL(refUrl);
      refHost = parsed.hostname.replace(/^www\./i, '').toLowerCase();
    } catch {
      refHost = '';
    }
  }

  let channel = 'Direct / Bookmark';
  if (utmSource) {
    const s = utmSource.toLowerCase();
    if (s.includes('whatsapp') || s === 'wa') channel = 'WhatsApp';
    else if (s.includes('instagram') || s === 'ig') channel = 'Instagram';
    else if (s.includes('facebook') || s === 'fb') channel = 'Facebook';
    else if (s.includes('google')) channel = utmMedium.toLowerCase() === 'cpc' ? 'Google Ads' : 'Google';
    else if (s.includes('youtube')) channel = 'YouTube';
    else channel = `Campaign (${utmSource})`;
  } else if (gclid) {
    channel = 'Google Ads';
  } else if (fbclid) {
    channel = 'Facebook / Instagram';
  } else if (refParam) {
    channel = `Ref (${refParam})`;
  } else if (refHost) {
    if (refHost === 'noblehomoeopathy.com' || refHost === 'noblehomeo.vercel.app' || refHost.endsWith('.noblehomoeopathy.com')) {
      channel = 'Internal Navigation';
    } else if (/^([a-z0-9-]+\.)?google\.[a-z.]+$/i.test(refHost) || refHost === 'android-app://com.google.android.googlequicksearchbox') {
      channel = 'Google Search';
    } else if (refHost.includes('bing.com')) {
      channel = 'Bing Search';
    } else if (refHost.includes('yahoo.com')) {
      channel = 'Yahoo Search';
    } else if (refHost.includes('duckduckgo.com')) {
      channel = 'DuckDuckGo';
    } else if (refHost.includes('whatsapp') || refHost === 'wa.me') {
      channel = 'WhatsApp';
    } else if (refHost.includes('instagram')) {
      channel = 'Instagram';
    } else if (refHost.includes('facebook') || refHost === 'fb.com' || refHost === 'l.fb.com') {
      channel = 'Facebook';
    } else if (refHost.includes('youtube.com') || refHost === 'youtu.be') {
      channel = 'YouTube';
    } else if (refHost === 't.co' || refHost.includes('twitter.com') || refHost === 'x.com') {
      channel = 'X (Twitter)';
    } else if (refHost.includes('linkedin.com') || refHost === 'lnkd.in') {
      channel = 'LinkedIn';
    } else if (refHost === 't.me' || refHost.includes('telegram')) {
      channel = 'Telegram';
    } else {
      channel = `Referral (${refHost})`;
    }
  } else if (browser === 'Instagram In-App') {
    channel = 'Instagram';
  } else if (browser === 'Facebook In-App') {
    channel = 'Facebook';
  } else if (browser === 'WhatsApp In-App') {
    channel = 'WhatsApp';
  }

  return {
    channel,
    refHost: refHost || '(direct)',
    refUrl: refUrl.slice(0, 300),
    utmSource,
    utmMedium,
    utmCampaign,
    utmTerm,
    utmContent,
    hasGclid: Boolean(gclid),
    hasFbclid: Boolean(fbclid),
    refParam
  };
}

export async function hashVisitorSignature(raw) {
  const input = String(raw || 'unknown');
  try {
    if (globalThis.crypto && globalThis.crypto.subtle) {
      const data = new TextEncoder().encode(input);
      const digest = await globalThis.crypto.subtle.digest('SHA-256', data);
      const hex = Array.from(new Uint8Array(digest))
        .map(b => b.toString(16).padStart(2, '0'))
        .join('');
      return 'v_' + hex.slice(0, 14);
    }
  } catch {
    // Fallback deterministic FNV-1a 64-bit style dual hash
  }
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ (ch + i), 0x85ebca6b) >>> 0;
  }
  return 'v_' + h1.toString(16).padStart(8, '0') + h2.toString(16).padStart(8, '0').slice(0, 6);
}

export function getClientIpFromHeaders(headers) {
  const xvf = getHeader(headers, 'x-vercel-forwarded-for');
  if (xvf) return xvf.split(',')[0].trim();
  const xff = getHeader(headers, 'x-forwarded-for');
  if (xff) return xff.split(',')[0].trim();
  const xri = getHeader(headers, 'x-real-ip');
  if (xri) return xri.trim();
  return 'unknown';
}

export function parseAcceptLanguage(raw) {
  const s = String(raw || '').trim();
  if (!s) return { primary: 'Unknown', raw: '' };
  const first = s.split(',')[0]?.split(';')[0]?.trim() || 'Unknown';
  return { primary: first, raw: s.slice(0, 120) };
}

export function parseEdgePop(vercelId) {
  const s = String(vercelId || '').trim();
  if (!s) return '';
  const first = s.split('::')[0] || '';
  return first.split('-')[0] || first;
}

export async function extractVisitFromRequest(req, now = new Date()) {
  const url = new URL(req.url, 'https://www.noblehomoeopathy.com');
  const headers = req.headers;
  const ip = getClientIpFromHeaders(headers);
  const ua = getHeader(headers, 'user-agent');
  const langInfo = parseAcceptLanguage(getHeader(headers, 'accept-language'));
  const referer = getHeader(headers, 'referer');
  const host = (getHeader(headers, 'host') || url.hostname || '').toLowerCase();

  const uaInfo = parseUserAgent(ua, headers);
  const sourceInfo = classifySource({
    referer,
    urlSearchParams: url.searchParams,
    browser: uaInfo.browser
  });

  const countryCode = getHeader(headers, 'x-vercel-ip-country').toUpperCase();
  const regionCode = getHeader(headers, 'x-vercel-ip-country-region').toUpperCase();
  const city = safeDecode(getHeader(headers, 'x-vercel-ip-city'));
  const continentCode = getHeader(headers, 'x-vercel-ip-continent').toUpperCase();
  const latitude = getHeader(headers, 'x-vercel-ip-latitude');
  const longitude = getHeader(headers, 'x-vercel-ip-longitude');
  const postalCode = safeDecode(getHeader(headers, 'x-vercel-ip-postal-code'));
  const geoTimezone = getHeader(headers, 'x-vercel-ip-timezone');
  const wafSource = getHeader(headers, 'x-vercel-waf-source');
  const edgePop = parseEdgePop(getHeader(headers, 'x-vercel-id'));

  const visitorId = await hashVisitorSignature(`${ip}|${ua}|${langInfo.primary}`);
  const ist = toISTParts(now);
  const path = normalizePagePath(url.pathname);
  const randSuffix = Math.random().toString(36).slice(2, 7);

  return {
    id: `${now.getTime()}_${randSuffix}`,
    ts: now.toISOString(),
    ymd: ist.ymd,
    ym: ist.ym,
    year: ist.year,
    hour: ist.hour,
    time: ist.timeStr,
    weekday: ist.weekday,
    weekKey: ist.weekKey,
    path,
    pageLabel: getPageLabel(path),
    query: url.search ? url.search.slice(0, 240) : '',
    host,
    visitorId,
    ip,
    visitorType: uaInfo.visitorType,
    botName: uaInfo.botName,
    deviceType: uaInfo.deviceType,
    deviceBrand: uaInfo.deviceBrand,
    os: uaInfo.os,
    osVersion: uaInfo.osVersion,
    browser: uaInfo.browser,
    browserVersion: uaInfo.browserVersion,
    countryCode: countryCode || '',
    country: countryCode ? getCountryName(countryCode) : 'Unknown',
    flag: getCountryFlag(countryCode),
    regionCode: regionCode || '',
    region: getRegionName(countryCode, regionCode) || 'Unknown',
    city: city || 'Unknown',
    continent: CONTINENT_NAMES[continentCode] || continentCode || '',
    lat: latitude || '',
    lon: longitude || '',
    postal: postalCode || '',
    tz: geoTimezone || '',
    lang: langInfo.primary,
    channel: sourceInfo.channel,
    refHost: sourceInfo.refHost,
    refUrl: sourceInfo.refUrl,
    utmSource: sourceInfo.utmSource,
    utmMedium: sourceInfo.utmMedium,
    utmCampaign: sourceInfo.utmCampaign,
    utmTerm: sourceInfo.utmTerm,
    utmContent: sourceInfo.utmContent,
    gclid: sourceInfo.hasGclid ? 1 : 0,
    fbclid: sourceInfo.hasFbclid ? 1 : 0,
    refParam: sourceInfo.refParam,
    planParam: (url.searchParams.get('plan') || '').trim(),
    saveData: getHeader(headers, 'save-data') === 'on' ? 1 : 0,
    dnt: getHeader(headers, 'dnt') === '1' ? 1 : 0,
    secFetchSite: getHeader(headers, 'sec-fetch-site') || '',
    waf: wafSource || '',
    edgePop,
    ua: ua.slice(0, 260)
  };
}

export function resolvePeriodRange({ preset = '30d', from = '', to = '', now = new Date() } = {}) {
  const ist = toISTParts(now);
  const today = ist.ymd;
  const p = String(preset || '').toLowerCase();

  if (p === 'custom' && from && to) {
    return from <= to ? { preset: 'custom', from, to } : { preset: 'custom', from: to, to: from };
  }
  if (from && to && !preset) {
    return from <= to ? { preset: 'custom', from, to } : { preset: 'custom', from: to, to: from };
  }

  if (p === 'today') return { preset: 'today', from: today, to: today };
  if (p === 'yesterday') {
    const y = shiftYmd(today, -1);
    return { preset: 'yesterday', from: y, to: y };
  }
  if (p === '7d') return { preset: '7d', from: shiftYmd(today, -6), to: today };
  if (p === '14d') return { preset: '14d', from: shiftYmd(today, -13), to: today };
  if (p === '30d') return { preset: '30d', from: shiftYmd(today, -29), to: today };
  if (p === '90d') return { preset: '90d', from: shiftYmd(today, -89), to: today };
  if (p === 'this_week') return { preset: 'this_week', from: ist.weekStartYmd, to: today };
  if (p === 'last_week') {
    const prevEnd = shiftYmd(ist.weekStartYmd, -1);
    const prevStart = shiftYmd(prevEnd, -6);
    return { preset: 'last_week', from: prevStart, to: prevEnd };
  }
  if (p === 'this_month') {
    return { preset: 'this_month', from: `${ist.ym}-01`, to: today };
  }
  if (p === 'last_month') {
    let y = ist.year;
    let m = ist.month - 1;
    if (m === 0) {
      m = 12;
      y -= 1;
    }
    const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
    return {
      preset: 'last_month',
      from: ymdFromParts(y, m, 1),
      to: ymdFromParts(y, m, lastDay)
    };
  }
  if (p === 'this_year') {
    return { preset: 'this_year', from: `${ist.year}-01-01`, to: today };
  }
  if (p === 'last_year') {
    const ly = ist.year - 1;
    return { preset: 'last_year', from: `${ly}-01-01`, to: `${ly}-12-31` };
  }
  if (p === 'all') {
    return { preset: 'all', from: '', to: '' };
  }

  return { preset: '30d', from: shiftYmd(today, -29), to: today };
}

export function previousPeriodRange(fromYmd, toYmd) {
  if (!fromYmd || !toYmd) return null;
  const fM = fromYmd.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const tM = toYmd.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!fM || !tM) return null;
  const fDt = Date.UTC(Number(fM[1]), Number(fM[2]) - 1, Number(fM[3]));
  const tDt = Date.UTC(Number(tM[1]), Number(tM[2]) - 1, Number(tM[3]));
  const days = Math.max(1, Math.round((tDt - fDt) / 86400000) + 1);
  const prevEnd = shiftYmd(fromYmd, -1);
  const prevStart = shiftYmd(prevEnd, -(days - 1));
  return { from: prevStart, to: prevEnd, days };
}

function topEntry(map) {
  let bestKey = '';
  let bestCount = 0;
  for (const [k, v] of map.entries()) {
    if (v > bestCount) {
      bestKey = k;
      bestCount = v;
    }
  }
  return bestKey ? { key: bestKey, count: bestCount } : { key: '—', count: 0 };
}

function sortedBreakdown(bucketMap, totalCount, limit = 50) {
  const arr = [];
  for (const [key, info] of bucketMap.entries()) {
    arr.push({
      key,
      label: info.label || key,
      extra: info.extra || undefined,
      visits: info.visits,
      uniqueVisitors: info.visitors.size,
      sharePct: totalCount > 0 ? Math.round((info.visits / totalCount) * 1000) / 10 : 0
    });
  }
  arr.sort((a, b) => b.visits - a.visits || b.uniqueVisitors - a.uniqueVisitors);
  return arr.slice(0, limit);
}

function addBucket(map, key, visitorId, label, extra) {
  const cleanKey = String(key || 'Unknown').trim() || 'Unknown';
  let entry = map.get(cleanKey);
  if (!entry) {
    entry = { label: label || cleanKey, extra, visits: 0, visitors: new Set() };
    map.set(cleanKey, entry);
  }
  entry.visits += 1;
  if (visitorId) entry.visitors.add(visitorId);
}

function countDaysInclusive(fromYmd, toYmd) {
  const f = fromYmd.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const t = toYmd.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!f || !t) return 1;
  const ms = Date.UTC(Number(t[1]), Number(t[2]) - 1, Number(t[3])) - Date.UTC(Number(f[1]), Number(f[2]) - 1, Number(f[3]));
  return Math.max(1, Math.round(ms / 86400000) + 1);
}

function enumerateDays(fromYmd, toYmd, maxDays = 120) {
  const out = [];
  const total = countDaysInclusive(fromYmd, toYmd);
  if (total > maxDays) return out;
  for (let i = 0; i < total; i++) {
    out.push(shiftYmd(fromYmd, i));
  }
  return out;
}

export function normalizeStoredRecord(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const tsDate = raw.ts ? new Date(raw.ts) : new Date();
  const ist = toISTParts(tsDate);
  const ymd = raw.ymd || ist.ymd;
  const ym = raw.ym || ymd.slice(0, 7);
  const year = Number(raw.year) || Number(ymd.slice(0, 4)) || ist.year;
  const weekInfo = computeIsoWeekInfoFromYmd(ymd);
  const path = normalizePagePath(raw.path || '/');
  return {
    ...raw,
    ts: Number.isNaN(tsDate.getTime()) ? new Date().toISOString() : tsDate.toISOString(),
    ymd,
    ym,
    year,
    hour: raw.hour !== undefined ? Number(raw.hour) : ist.hour,
    time: raw.time || ist.timeStr,
    weekday: raw.weekday || ist.weekday,
    weekKey: raw.weekKey || weekInfo.weekKey,
    weekStartYmd: weekInfo.weekStartYmd,
    weekEndYmd: weekInfo.weekEndYmd,
    weekLabel: weekInfo.weekLabel,
    path,
    pageLabel: raw.pageLabel || getPageLabel(path),
    visitorId: raw.visitorId || 'v_unknown',
    visitorType: raw.visitorType === 'bot' ? 'bot' : 'human',
    deviceType: raw.deviceType || 'Unknown',
    deviceBrand: raw.deviceBrand || 'Unknown',
    os: raw.os || 'Unknown',
    browser: raw.browser || 'Unknown',
    country: raw.country || 'Unknown',
    countryCode: raw.countryCode || '',
    flag: raw.flag || getCountryFlag(raw.countryCode),
    region: raw.region || 'Unknown',
    city: raw.city || 'Unknown',
    channel: raw.channel || 'Direct / Bookmark',
    refHost: raw.refHost || '(direct)',
    lang: raw.lang || 'Unknown',
    tz: raw.tz || 'Unknown'
  };
}

export function aggregateVisits(rawRecords, options = {}) {
  const now = options.now instanceof Date ? options.now : new Date();
  const istNow = toISTParts(now);
  const botMode = ['exclude', 'include', 'only'].includes(options.bots) ? options.bots : 'exclude';

  const normalized = [];
  for (const r of rawRecords || []) {
    const rec = normalizeStoredRecord(r);
    if (rec) normalized.push(rec);
  }
  normalized.sort((a, b) => (a.ts < b.ts ? 1 : a.ts > b.ts ? -1 : 0)); // newest first

  // Compute global visitor first-seen map (human & all) for accurate New vs Returning detection
  const firstSeenByVisitor = new Map();
  const totalCountByVisitor = new Map();
  for (let i = normalized.length - 1; i >= 0; i--) {
    const r = normalized[i];
    if (!firstSeenByVisitor.has(r.visitorId)) {
      firstSeenByVisitor.set(r.visitorId, r.ymd);
    }
    totalCountByVisitor.set(r.visitorId, (totalCountByVisitor.get(r.visitorId) || 0) + 1);
  }

  // Global pulse counts (using non-bot humans by default, plus bot counts separately)
  const yesterdayYmd = shiftYmd(istNow.ymd, -1);
  const pulse = {
    todayVisits: 0,
    todayUnique: new Set(),
    yesterdayVisits: 0,
    yesterdayUnique: new Set(),
    thisWeekVisits: 0,
    thisWeekUnique: new Set(),
    thisMonthVisits: 0,
    thisMonthUnique: new Set(),
    thisYearVisits: 0,
    thisYearUnique: new Set(),
    allTimeVisits: 0,
    allTimeUnique: new Set(),
    botVisitsTotal: 0,
    botVisitsToday: 0
  };

  const facetSets = {
    pages: new Set(),
    countries: new Set(),
    cities: new Set(),
    channels: new Set(),
    devices: new Set()
  };

  for (const r of normalized) {
    facetSets.pages.add(r.path);
    if (r.country && r.country !== 'Unknown') facetSets.countries.add(r.country);
    if (r.city && r.city !== 'Unknown') facetSets.cities.add(r.city);
    if (r.channel) facetSets.channels.add(r.channel);
    if (r.deviceType) facetSets.devices.add(r.deviceType);

    if (r.visitorType === 'bot') {
      pulse.botVisitsTotal += 1;
      if (r.ymd === istNow.ymd) pulse.botVisitsToday += 1;
      continue;
    }

    pulse.allTimeVisits += 1;
    pulse.allTimeUnique.add(r.visitorId);
    if (r.ymd === istNow.ymd) {
      pulse.todayVisits += 1;
      pulse.todayUnique.add(r.visitorId);
    }
    if (r.ymd === yesterdayYmd) {
      pulse.yesterdayVisits += 1;
      pulse.yesterdayUnique.add(r.visitorId);
    }
    if (r.weekKey === istNow.weekKey) {
      pulse.thisWeekVisits += 1;
      pulse.thisWeekUnique.add(r.visitorId);
    }
    if (r.ym === istNow.ym) {
      pulse.thisMonthVisits += 1;
      pulse.thisMonthUnique.add(r.visitorId);
    }
    if (r.year === istNow.year) {
      pulse.thisYearVisits += 1;
      pulse.thisYearUnique.add(r.visitorId);
    }
  }

  const period = resolvePeriodRange({
    preset: options.preset,
    from: options.from,
    to: options.to,
    now
  });

  const pageFilter = options.page && options.page !== 'all' ? normalizePagePath(options.page) : '';
  const countryFilter = options.country && options.country !== 'all' ? options.country : '';
  const cityFilter = options.city && options.city !== 'all' ? options.city : '';
  const sourceFilter = options.source && options.source !== 'all' ? options.source : '';
  const deviceFilter = options.device && options.device !== 'all' ? options.device : '';
  const searchTerm = String(options.search || '').trim().toLowerCase();

  function matchesNonDateFilters(r) {
    if (botMode === 'exclude' && r.visitorType === 'bot') return false;
    if (botMode === 'only' && r.visitorType !== 'bot') return false;
    if (pageFilter && r.path !== pageFilter) return false;
    if (countryFilter && r.country !== countryFilter) return false;
    if (cityFilter && r.city !== cityFilter) return false;
    if (sourceFilter && r.channel !== sourceFilter) return false;
    if (deviceFilter && r.deviceType !== deviceFilter) return false;
    if (searchTerm) {
      const hay = [
        r.ip, r.visitorId, r.city, r.region, r.country, r.path, r.pageLabel,
        r.channel, r.refHost, r.refUrl, r.utmSource, r.utmCampaign,
        r.deviceBrand, r.os, r.browser, r.botName, r.lang, r.tz
      ].join(' ').toLowerCase();
      if (!hay.includes(searchTerm)) return false;
    }
    return true;
  }

  const baseFiltered = normalized.filter(matchesNonDateFilters);
  const periodFiltered = baseFiltered.filter(r => {
    if (period.from && r.ymd < period.from) return false;
    if (period.to && r.ymd > period.to) return false;
    return true;
  });

  // Previous period comparison
  const prevRange = (period.from && period.to) ? previousPeriodRange(period.from, period.to) : null;
  let comparison = null;
  if (prevRange) {
    const prevRows = baseFiltered.filter(r => r.ymd >= prevRange.from && r.ymd <= prevRange.to);
    const prevVisitors = new Set(prevRows.map(r => r.visitorId));
    const curVisitors = new Set(periodFiltered.map(r => r.visitorId));
    const pctDelta = (cur, prev) => {
      if (prev === 0) return cur > 0 ? 100 : 0;
      return Math.round(((cur - prev) / prev) * 1000) / 10;
    };
    comparison = {
      previousFrom: prevRange.from,
      previousTo: prevRange.to,
      days: prevRange.days,
      previousVisits: prevRows.length,
      previousUnique: prevVisitors.size,
      visitsDeltaPct: pctDelta(periodFiltered.length, prevRows.length),
      uniqueDeltaPct: pctDelta(curVisitors.size, prevVisitors.size)
    };
  }

  // Aggregations on periodFiltered (plus full-history day/week/month/year on baseFiltered for multi-granularity views!)
  function computeRollups(rows) {
    const uniqueSet = new Set();
    let newCount = 0;
    let returningCount = 0;
    let humanCount = 0;
    let botCount = 0;
    let mobileCount = 0;

    const countries = new Map();
    const regions = new Map();
    const cities = new Map();
    const channels = new Map();
    const referrers = new Map();
    const campaigns = new Map();
    const pages = new Map();
    const deviceTypes = new Map();
    const deviceBrands = new Map();
    const oses = new Map();
    const browsers = new Map();
    const languages = new Map();
    const timezones = new Map();
    const edgePops = new Map();

    const hourly = Array.from({ length: 24 }, (_, h) => ({ hour: h, label: `${pad2(h)}:00`, visits: 0, visitors: new Set() }));
    const weekdayMap = new Map(WEEKDAY_NAMES.map(w => [w, { weekday: w, visits: 0, visitors: new Set() }]));

    const visitorProfiles = new Map();

    for (const r of rows) {
      uniqueSet.add(r.visitorId);
      const isReturning = (totalCountByVisitor.get(r.visitorId) || 1) > 1 && firstSeenByVisitor.get(r.visitorId) !== r.ymd;
      if (isReturning) returningCount++;
      else newCount++;

      if (r.visitorType === 'bot') botCount++;
      else humanCount++;

      if (r.deviceType === 'Mobile' || r.deviceType === 'Tablet') mobileCount++;

      addBucket(countries, r.country, r.visitorId, r.country, { code: r.countryCode, flag: r.flag });
      if (r.region && r.region !== 'Unknown') {
        addBucket(regions, `${r.region}, ${r.country}`, r.visitorId, r.region, { country: r.country, flag: r.flag });
      }
      addBucket(cities, `${r.city}|${r.region}|${r.country}`, r.visitorId, r.city, {
        region: r.region,
        country: r.country,
        flag: r.flag,
        lat: r.lat,
        lon: r.lon
      });
      addBucket(channels, r.channel, r.visitorId);
      addBucket(referrers, r.refHost, r.visitorId);
      if (r.utmCampaign || r.utmSource) {
        const campKey = [r.utmSource || '-', r.utmMedium || '-', r.utmCampaign || '-'].join(' / ');
        addBucket(campaigns, campKey, r.visitorId);
      }
      addBucket(pages, r.path, r.visitorId, r.pageLabel, { path: r.path });
      addBucket(deviceTypes, r.deviceType, r.visitorId);
      addBucket(deviceBrands, r.deviceBrand, r.visitorId);
      addBucket(oses, r.osVersion ? `${r.os} ${r.osVersion}` : r.os, r.visitorId);
      addBucket(browsers, r.browser, r.visitorId);
      addBucket(languages, r.lang, r.visitorId);
      addBucket(timezones, r.tz, r.visitorId);
      if (r.edgePop) addBucket(edgePops, r.edgePop.toUpperCase(), r.visitorId);

      const hrSlot = hourly[r.hour >= 0 && r.hour < 24 ? r.hour : 0];
      hrSlot.visits += 1;
      hrSlot.visitors.add(r.visitorId);

      const wdSlot = weekdayMap.get(r.weekday);
      if (wdSlot) {
        wdSlot.visits += 1;
        wdSlot.visitors.add(r.visitorId);
      }

      // Unique visitor profile
      let vp = visitorProfiles.get(r.visitorId);
      if (!vp) {
        vp = {
          visitorId: r.visitorId,
          ip: r.ip,
          ips: new Set([r.ip]),
          firstSeen: r.ts,
          lastSeen: r.ts,
          lastYmd: r.ymd,
          visits: 0,
          days: new Set(),
          pages: new Set(),
          cities: new Set(),
          countries: new Set(),
          channels: new Set(),
          deviceType: r.deviceType,
          deviceBrand: r.deviceBrand,
          os: r.osVersion ? `${r.os} ${r.osVersion}` : r.os,
          browser: r.browser,
          flag: r.flag,
          lang: r.lang,
          visitorType: r.visitorType
        };
        visitorProfiles.set(r.visitorId, vp);
      }
      vp.visits += 1;
      vp.ips.add(r.ip);
      if (r.ts < vp.firstSeen) vp.firstSeen = r.ts;
      if (r.ts > vp.lastSeen) {
        vp.lastSeen = r.ts;
        vp.lastYmd = r.ymd;
        vp.ip = r.ip;
      }
      vp.days.add(r.ymd);
      vp.pages.add(r.path);
      if (r.city && r.city !== 'Unknown') vp.cities.add(r.city);
      if (r.country && r.country !== 'Unknown') vp.countries.add(r.country);
      if (r.channel) vp.channels.add(r.channel);
    }

    const total = rows.length;
    const uniqueProfiles = Array.from(visitorProfiles.values())
      .map(vp => ({
        visitorId: vp.visitorId,
        ip: vp.ip,
        ipCount: vp.ips.size,
        firstSeen: vp.firstSeen,
        lastSeen: vp.lastSeen,
        lastYmd: vp.lastYmd,
        visits: vp.visits,
        activeDays: vp.days.size,
        pages: Array.from(vp.pages),
        cities: Array.from(vp.cities),
        countries: Array.from(vp.countries),
        channels: Array.from(vp.channels),
        deviceType: vp.deviceType,
        deviceBrand: vp.deviceBrand,
        os: vp.os,
        browser: vp.browser,
        flag: vp.flag,
        lang: vp.lang,
        visitorType: vp.visitorType,
        returning: vp.visits > 1 || vp.days.size > 1
      }))
      .sort((a, b) => (a.lastSeen < b.lastSeen ? 1 : -1));

    const countriesArr = sortedBreakdown(countries, total, 40);
    const citiesArr = sortedBreakdown(cities, total, 50);
    const channelsArr = sortedBreakdown(channels, total, 30);
    const pagesArr = sortedBreakdown(pages, total, 30);

    return {
      totalVisits: total,
      uniqueVisitors: uniqueSet.size,
      newVisits: newCount,
      returningVisits: returningCount,
      humanVisits: humanCount,
      botVisits: botCount,
      mobilePct: total > 0 ? Math.round((mobileCount / total) * 1000) / 10 : 0,
      avgVisitsPerVisitor: uniqueSet.size > 0 ? Math.round((total / uniqueSet.size) * 100) / 100 : 0,
      topCountry: countriesArr[0]?.label || '—',
      topCity: citiesArr[0]?.label || '—',
      topSource: channelsArr[0]?.label || '—',
      topPage: pagesArr[0]?.label || '—',
      countries: countriesArr,
      regions: sortedBreakdown(regions, total, 40),
      cities: citiesArr,
      channels: channelsArr,
      referrers: sortedBreakdown(referrers, total, 40),
      campaigns: sortedBreakdown(campaigns, total, 30),
      pages: pagesArr,
      deviceTypes: sortedBreakdown(deviceTypes, total, 10),
      deviceBrands: sortedBreakdown(deviceBrands, total, 30),
      oses: sortedBreakdown(oses, total, 25),
      browsers: sortedBreakdown(browsers, total, 25),
      languages: sortedBreakdown(languages, total, 25),
      timezones: sortedBreakdown(timezones, total, 30),
      edgePops: sortedBreakdown(edgePops, total, 20),
      hourly: hourly.map(h => ({ hour: h.hour, label: h.label, visits: h.visits, uniqueVisitors: h.visitors.size })),
      weekdays: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map(w => {
        const slot = weekdayMap.get(w);
        return { weekday: w, visits: slot.visits, uniqueVisitors: slot.visitors.size };
      }),
      uniqueProfiles: uniqueProfiles.slice(0, 300)
    };
  }

  // Time-series builders (Day-wise, Week-wise, Month-wise, Year-wise)
  function buildDayWise(rows, rangeFrom, rangeTo) {
    const map = new Map();
    if (rangeFrom && rangeTo) {
      for (const d of enumerateDays(rangeFrom, rangeTo, 93)) {
        const parts = d.split('-');
        const dt = new Date(Date.UTC(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2])));
        map.set(d, {
          date: d,
          label: formatShortDate(d),
          weekday: WEEKDAY_NAMES[dt.getUTCDay()],
          visits: 0,
          visitors: new Set(),
          newVisitors: new Set(),
          returningVisitors: new Set(),
          bots: 0,
          mobile: 0,
          pages: new Map(),
          cities: new Map(),
          sources: new Map()
        });
      }
    }

    for (const r of rows) {
      let b = map.get(r.ymd);
      if (!b) {
        const parts = r.ymd.split('-');
        const dt = new Date(Date.UTC(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2])));
        b = {
          date: r.ymd,
          label: formatShortDate(r.ymd),
          weekday: WEEKDAY_NAMES[dt.getUTCDay()],
          visits: 0,
          visitors: new Set(),
          newVisitors: new Set(),
          returningVisitors: new Set(),
          bots: 0,
          mobile: 0,
          pages: new Map(),
          cities: new Map(),
          sources: new Map()
        };
        map.set(r.ymd, b);
      }
      b.visits += 1;
      b.visitors.add(r.visitorId);
      if (firstSeenByVisitor.get(r.visitorId) === r.ymd) b.newVisitors.add(r.visitorId);
      else b.returningVisitors.add(r.visitorId);
      if (r.visitorType === 'bot') b.bots += 1;
      if (r.deviceType === 'Mobile' || r.deviceType === 'Tablet') b.mobile += 1;
      b.pages.set(r.pageLabel, (b.pages.get(r.pageLabel) || 0) + 1);
      if (r.city && r.city !== 'Unknown') b.cities.set(r.city, (b.cities.get(r.city) || 0) + 1);
      b.sources.set(r.channel, (b.sources.get(r.channel) || 0) + 1);
    }

    return Array.from(map.values())
      .sort((a, b) => (a.date < b.date ? 1 : -1))
      .map(b => ({
        date: b.date,
        label: b.label,
        weekday: b.weekday,
        visits: b.visits,
        uniqueVisitors: b.visitors.size,
        newVisitors: b.newVisitors.size,
        returningVisitors: b.returningVisitors.size,
        bots: b.bots,
        mobilePct: b.visits > 0 ? Math.round((b.mobile / b.visits) * 100) : 0,
        topPage: topEntry(b.pages).key,
        topCity: topEntry(b.cities).key,
        topSource: topEntry(b.sources).key
      }));
  }

  function buildWeekWise(rows) {
    const map = new Map();
    for (const r of rows) {
      let b = map.get(r.weekKey);
      if (!b) {
        b = {
          weekKey: r.weekKey,
          weekLabel: r.weekLabel,
          startYmd: r.weekStartYmd,
          endYmd: r.weekEndYmd,
          days: new Set(),
          visits: 0,
          visitors: new Set(),
          mobile: 0,
          pages: new Map(),
          cities: new Map(),
          sources: new Map()
        };
        map.set(r.weekKey, b);
      }
      b.visits += 1;
      b.days.add(r.ymd);
      b.visitors.add(r.visitorId);
      if (r.deviceType === 'Mobile' || r.deviceType === 'Tablet') b.mobile += 1;
      b.pages.set(r.pageLabel, (b.pages.get(r.pageLabel) || 0) + 1);
      if (r.city && r.city !== 'Unknown') b.cities.set(r.city, (b.cities.get(r.city) || 0) + 1);
      b.sources.set(r.channel, (b.sources.get(r.channel) || 0) + 1);
    }

    const sortedAsc = Array.from(map.values()).sort((a, b) => (a.weekKey < b.weekKey ? -1 : 1));
    const enriched = sortedAsc.map((b, i) => {
      const prev = i > 0 ? sortedAsc[i - 1] : null;
      const growthPct = prev
        ? (prev.visits === 0 ? (b.visits > 0 ? 100 : 0) : Math.round(((b.visits - prev.visits) / prev.visits) * 1000) / 10)
        : null;
      return {
        weekKey: b.weekKey,
        weekLabel: b.weekLabel,
        startYmd: b.startYmd,
        endYmd: b.endYmd,
        activeDays: b.days.size,
        visits: b.visits,
        uniqueVisitors: b.visitors.size,
        avgPerDay: Math.round((b.visits / Math.max(1, b.days.size)) * 10) / 10,
        growthPct,
        mobilePct: b.visits > 0 ? Math.round((b.mobile / b.visits) * 100) : 0,
        topPage: topEntry(b.pages).key,
        topCity: topEntry(b.cities).key,
        topSource: topEntry(b.sources).key
      };
    });
    return enriched.reverse();
  }

  function buildMonthWise(rows) {
    const map = new Map();
    for (const r of rows) {
      let b = map.get(r.ym);
      if (!b) {
        b = {
          ym: r.ym,
          label: formatMonthLabel(r.ym),
          days: new Set(),
          visits: 0,
          visitors: new Set(),
          returning: 0,
          mobile: 0,
          pages: new Map(),
          cities: new Map(),
          sources: new Map(),
          devices: new Map()
        };
        map.set(r.ym, b);
      }
      b.visits += 1;
      b.days.add(r.ymd);
      b.visitors.add(r.visitorId);
      if (firstSeenByVisitor.get(r.visitorId) !== r.ymd) b.returning += 1;
      if (r.deviceType === 'Mobile' || r.deviceType === 'Tablet') b.mobile += 1;
      b.pages.set(r.pageLabel, (b.pages.get(r.pageLabel) || 0) + 1);
      if (r.city && r.city !== 'Unknown') b.cities.set(r.city, (b.cities.get(r.city) || 0) + 1);
      b.sources.set(r.channel, (b.sources.get(r.channel) || 0) + 1);
      b.devices.set(r.deviceType, (b.devices.get(r.deviceType) || 0) + 1);
    }

    const sortedAsc = Array.from(map.values()).sort((a, b) => (a.ym < b.ym ? -1 : 1));
    const enriched = sortedAsc.map((b, i) => {
      const prev = i > 0 ? sortedAsc[i - 1] : null;
      const growthPct = prev
        ? (prev.visits === 0 ? (b.visits > 0 ? 100 : 0) : Math.round(((b.visits - prev.visits) / prev.visits) * 1000) / 10)
        : null;
      return {
        ym: b.ym,
        label: b.label,
        activeDays: b.days.size,
        visits: b.visits,
        uniqueVisitors: b.visitors.size,
        avgPerDay: Math.round((b.visits / Math.max(1, b.days.size)) * 10) / 10,
        returningPct: b.visits > 0 ? Math.round((b.returning / b.visits) * 100) : 0,
        growthPct,
        mobilePct: b.visits > 0 ? Math.round((b.mobile / b.visits) * 100) : 0,
        topPage: topEntry(b.pages).key,
        topCity: topEntry(b.cities).key,
        topSource: topEntry(b.sources).key,
        topDevice: topEntry(b.devices).key
      };
    });
    return enriched.reverse();
  }

  function buildYearWise(rows) {
    const map = new Map();
    for (const r of rows) {
      const y = String(r.year);
      let b = map.get(y);
      if (!b) {
        b = {
          year: Number(y),
          months: new Map(),
          days: new Set(),
          visits: 0,
          visitors: new Set(),
          mobile: 0,
          countries: new Map(),
          cities: new Map(),
          sources: new Map()
        };
        map.set(y, b);
      }
      b.visits += 1;
      b.days.add(r.ymd);
      b.visitors.add(r.visitorId);
      b.months.set(r.ym, (b.months.get(r.ym) || 0) + 1);
      if (r.deviceType === 'Mobile' || r.deviceType === 'Tablet') b.mobile += 1;
      if (r.country && r.country !== 'Unknown') b.countries.set(r.country, (b.countries.get(r.country) || 0) + 1);
      if (r.city && r.city !== 'Unknown') b.cities.set(r.city, (b.cities.get(r.city) || 0) + 1);
      b.sources.set(r.channel, (b.sources.get(r.channel) || 0) + 1);
    }

    return Array.from(map.values())
      .sort((a, b) => b.year - a.year)
      .map(b => {
        const peak = topEntry(b.months);
        return {
          year: b.year,
          activeMonths: b.months.size,
          activeDays: b.days.size,
          visits: b.visits,
          uniqueVisitors: b.visitors.size,
          avgPerMonth: Math.round((b.visits / Math.max(1, b.months.size)) * 10) / 10,
          peakMonth: peak.key !== '—' ? `${formatMonthLabel(peak.key)} (${peak.count})` : '—',
          topCountry: topEntry(b.countries).key,
          topCity: topEntry(b.cities).key,
          topSource: topEntry(b.sources).key,
          mobilePct: b.visits > 0 ? Math.round((b.mobile / b.visits) * 100) : 0
        };
      });
  }

  const summary = computeRollups(periodFiltered);
  const dayWise = buildDayWise(periodFiltered, period.from, period.to);
  // Week/Month/Year tabs show across all matching records (or period-scoped too if filtered by custom range!)
  const weekWise = buildWeekWise(period.preset === 'custom' ? periodFiltered : baseFiltered);
  const monthWise = buildMonthWise(period.preset === 'custom' ? periodFiltered : baseFiltered);
  const yearWise = buildYearWise(baseFiltered);

  const visitLimit = Math.min(2000, Math.max(50, Number(options.limit) || 1000));

  return {
    generatedAt: now.toISOString(),
    istToday: istNow.ymd,
    istWeekKey: istNow.weekKey,
    istWeekLabel: istNow.weekLabel,
    period,
    comparison,
    pulse: {
      todayVisits: pulse.todayVisits,
      todayUnique: pulse.todayUnique.size,
      yesterdayVisits: pulse.yesterdayVisits,
      yesterdayUnique: pulse.yesterdayUnique.size,
      thisWeekVisits: pulse.thisWeekVisits,
      thisWeekUnique: pulse.thisWeekUnique.size,
      thisMonthVisits: pulse.thisMonthVisits,
      thisMonthUnique: pulse.thisMonthUnique.size,
      thisYearVisits: pulse.thisYearVisits,
      thisYearUnique: pulse.thisYearUnique.size,
      allTimeVisits: pulse.allTimeVisits,
      allTimeUnique: pulse.allTimeUnique.size,
      botVisitsTotal: pulse.botVisitsTotal,
      botVisitsToday: pulse.botVisitsToday
    },
    summary,
    dayWise,
    weekWise,
    monthWise,
    yearWise,
    recentVisits: periodFiltered.slice(0, visitLimit).map(r => ({
      ...r,
      isReturning: (totalCountByVisitor.get(r.visitorId) || 1) > 1 && firstSeenByVisitor.get(r.visitorId) !== r.ymd,
      visitorTotalVisits: totalCountByVisitor.get(r.visitorId) || 1
    })),
    totalMatchedVisits: periodFiltered.length,
    facets: {
      pages: Array.from(facetSets.pages).sort(),
      countries: Array.from(facetSets.countries).sort(),
      cities: Array.from(facetSets.cities).sort(),
      channels: Array.from(facetSets.channels).sort(),
      devices: Array.from(facetSets.devices).sort()
    }
  };
}
