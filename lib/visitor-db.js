import { toISTParts } from './visitor-analytics.js';

export const DEFAULT_VISITOR_REPO = 'karthiksak/nbclinic-patients';
export const VISITOR_DIR = 'visitors';
export const MAX_CHUNK_BYTES = 700_000;
export const DEDUP_WINDOW_MS = 5_000;
export const MAX_CONFLICT_RETRIES = 4;

const CHUNK_FILE_RE = /^(\d{4}-\d{2})(?:_p(\d+))?\.ndjson$/;

export function resolveVisitorRepo(repo) {
  return String(repo || process.env.GITHUB_DB_REPO || DEFAULT_VISITOR_REPO).trim();
}

export function encodeGitHubPath(filePath) {
  return String(filePath || '')
    .split('/')
    .filter(Boolean)
    .map((segment) => encodeURIComponent(segment))
    .join('/');
}

export function parseChunkFilename(name) {
  const match = CHUNK_FILE_RE.exec(String(name || ''));
  if (!match) return null;
  return {
    ym: match[1],
    part: match[2] ? Number(match[2]) : 1
  };
}

export function formatChunkPath(ym, part = 1) {
  const safeYm = String(ym || '').replace(/[^0-9-]/g, '').slice(0, 7);
  if (!/^\d{4}-\d{2}$/.test(safeYm)) {
    throw new Error(`Invalid month key for visitor chunk: ${ym}`);
  }
  const partNum = Number(part) || 1;
  return partNum <= 1
    ? `${VISITOR_DIR}/${safeYm}.ndjson`
    : `${VISITOR_DIR}/${safeYm}_p${partNum}.ndjson`;
}

function githubHeaders(token, extra = {}) {
  return {
    Authorization: `Bearer ${token}`,
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
    'User-Agent': 'nbclinic-visitor-tracker/1.0',
    ...extra
  };
}

async function sleepMs(ms) {
  if (!ms || ms <= 0) return;
  await new Promise((resolve) => setTimeout(resolve, ms));
}

export function parseNdjsonLines(text) {
  if (!text || typeof text !== 'string') return [];
  const rows = [];
  const lines = text.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const trimmed = lines[i].trim();
    if (!trimmed) continue;
    try {
      const parsed = JSON.parse(trimmed);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        rows.push(parsed);
      }
    } catch {
      // Ignore any malformed trailing/partial NDJSON line
    }
  }
  return rows;
}

export function extractTrailingRecords(text, count = 20) {
  if (!text || typeof text !== 'string') return [];
  const lines = text.split(/\r?\n/);
  const tail = lines.slice(Math.max(0, lines.length - count));
  return parseNdjsonLines(tail.join('\n'));
}

export function isDuplicateVisit(recentRecords, candidate, windowMs = DEDUP_WINDOW_MS) {
  if (!Array.isArray(recentRecords) || recentRecords.length === 0 || !candidate) {
    return false;
  }
  const candidateId = candidate.id ? String(candidate.id) : '';
  const candidateVid = candidate.visitorId ? String(candidate.visitorId) : '';
  const candidatePath = candidate.path ? String(candidate.path) : '/';
  const candidateMs = Date.parse(candidate.ts || '');

  for (let i = recentRecords.length - 1; i >= 0; i--) {
    const rec = recentRecords[i];
    if (!rec || typeof rec !== 'object') continue;
    if (candidateId && rec.id && String(rec.id) === candidateId) {
      return true;
    }
    if (
      candidateVid &&
      rec.visitorId &&
      String(rec.visitorId) === candidateVid &&
      String(rec.path || '/') === candidatePath
    ) {
      const recMs = Date.parse(rec.ts || '');
      if (Number.isFinite(candidateMs) && Number.isFinite(recMs)) {
        if (Math.abs(candidateMs - recMs) <= windowMs) {
          return true;
        }
      }
    }
  }
  return false;
}

export async function listVisitorChunkFiles(token, options = {}) {
  const repo = resolveVisitorRepo(options.repo);
  const fetchImpl = options.fetchImpl || globalThis.fetch;
  const url = `https://api.github.com/repos/${repo}/contents/${VISITOR_DIR}`;
  const res = await fetchImpl(url, {
    method: 'GET',
    headers: githubHeaders(token)
  });

  if (res.status === 404) {
    return [];
  }
  if (!res.ok) {
    const bodyText = await res.text().catch(() => '');
    const err = new Error(`GitHub list ${VISITOR_DIR}/ failed (${res.status}): ${bodyText.slice(0, 200)}`);
    err.status = res.status;
    throw err;
  }

  const data = await res.json();
  if (!Array.isArray(data)) {
    return [];
  }

  const files = [];
  for (const item of data) {
    if (!item || item.type !== 'file') continue;
    const parsed = parseChunkFilename(item.name);
    if (!parsed) continue;
    files.push({
      name: item.name,
      path: item.path || `${VISITOR_DIR}/${item.name}`,
      sha: item.sha || null,
      size: Number(item.size) || 0,
      ym: parsed.ym,
      part: parsed.part
    });
  }

  files.sort((a, b) => {
    if (a.ym !== b.ym) return a.ym < b.ym ? -1 : 1;
    return a.part - b.part;
  });

  return files;
}

export async function fetchVisitorFile(token, filePath, options = {}) {
  const repo = resolveVisitorRepo(options.repo);
  const fetchImpl = options.fetchImpl || globalThis.fetch;
  const url = `https://api.github.com/repos/${repo}/contents/${encodeGitHubPath(filePath)}`;
  const res = await fetchImpl(url, {
    method: 'GET',
    headers: githubHeaders(token)
  });

  if (res.status === 404) {
    return { exists: false, content: '', sha: null, size: 0 };
  }
  if (!res.ok) {
    const bodyText = await res.text().catch(() => '');
    const err = new Error(`GitHub get ${filePath} failed (${res.status}): ${bodyText.slice(0, 200)}`);
    err.status = res.status;
    throw err;
  }

  const data = await res.json();
  let text = '';
  if (typeof data?.content === 'string' && data.content.length > 0) {
    if ((data.encoding || 'base64') === 'base64') {
      text = Buffer.from(data.content.replace(/\n/g, ''), 'base64').toString('utf8');
    } else {
      text = data.content;
    }
  } else if (Number(data?.size) > 0) {
    const rawRes = await fetchImpl(url, {
      method: 'GET',
      headers: githubHeaders(token, { Accept: 'application/vnd.github.raw+json' })
    });
    if (!rawRes.ok) {
      const err = new Error(`GitHub raw get ${filePath} failed (${rawRes.status})`);
      err.status = rawRes.status;
      throw err;
    }
    text = await rawRes.text();
  }

  return {
    exists: true,
    content: text,
    sha: data?.sha || null,
    size: Buffer.byteLength(text, 'utf8')
  };
}

export async function commitVisitorFile(token, filePath, textContent, sha, message, options = {}) {
  const repo = resolveVisitorRepo(options.repo);
  const fetchImpl = options.fetchImpl || globalThis.fetch;
  const url = `https://api.github.com/repos/${repo}/contents/${encodeGitHubPath(filePath)}`;
  const payload = {
    message: message || `Update ${filePath}`,
    content: Buffer.from(String(textContent || ''), 'utf8').toString('base64'),
    branch: options.branch || 'main'
  };
  if (sha) {
    payload.sha = sha;
  }

  const res = await fetchImpl(url, {
    method: 'PUT',
    headers: githubHeaders(token, { 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload)
  });

  if (!res.ok) {
    const bodyText = await res.text().catch(() => '');
    const err = new Error(`GitHub commit ${filePath} failed (${res.status}): ${bodyText.slice(0, 200)}`);
    err.status = res.status;
    throw err;
  }

  const data = await res.json().catch(() => ({}));
  return {
    sha: data?.content?.sha || null,
    commitSha: data?.commit?.sha || null
  };
}

export async function deleteVisitorFile(token, filePath, sha, message, options = {}) {
  const repo = resolveVisitorRepo(options.repo);
  const fetchImpl = options.fetchImpl || globalThis.fetch;
  const url = `https://api.github.com/repos/${repo}/contents/${encodeGitHubPath(filePath)}`;
  const res = await fetchImpl(url, {
    method: 'DELETE',
    headers: githubHeaders(token, { 'Content-Type': 'application/json' }),
    body: JSON.stringify({
      message: message || `Delete ${filePath}`,
      sha,
      branch: options.branch || 'main'
    })
  });

  if (!res.ok && res.status !== 404) {
    const bodyText = await res.text().catch(() => '');
    const err = new Error(`GitHub delete ${filePath} failed (${res.status}): ${bodyText.slice(0, 200)}`);
    err.status = res.status;
    throw err;
  }
  return true;
}

async function selectWritableChunkForMonth(token, ym, nextLineBytes, options = {}) {
  const maxChunkBytes = Number(options.maxChunkBytes) || MAX_CHUNK_BYTES;
  const chunks = await listVisitorChunkFiles(token, options);
  const monthChunks = chunks.filter((c) => c.ym === ym);

  if (monthChunks.length === 0) {
    const targetPath = formatChunkPath(ym, 1);
    const current = await fetchVisitorFile(token, targetPath, options);
    const tailRecords = extractTrailingRecords(current.content, 20);
    if (!current.exists || current.size + nextLineBytes <= maxChunkBytes) {
      return {
        path: targetPath,
        part: 1,
        exists: current.exists,
        content: current.content,
        sha: current.sha,
        tailRecords
      };
    }
    const nextPath = formatChunkPath(ym, 2);
    const nextCurrent = await fetchVisitorFile(token, nextPath, options);
    return {
      path: nextPath,
      part: 2,
      exists: nextCurrent.exists,
      content: nextCurrent.content,
      sha: nextCurrent.sha,
      tailRecords: [...tailRecords, ...extractTrailingRecords(nextCurrent.content, 20)]
    };
  }

  const last = monthChunks[monthChunks.length - 1];
  const existing = await fetchVisitorFile(token, last.path, options);
  const tailRecords = extractTrailingRecords(existing.content, 20);

  if (existing.size + nextLineBytes <= maxChunkBytes) {
    return {
      path: last.path,
      part: last.part,
      exists: existing.exists,
      content: existing.content,
      sha: existing.sha,
      tailRecords
    };
  }

  const nextPart = last.part + 1;
  const nextPath = formatChunkPath(ym, nextPart);
  const nextExisting = await fetchVisitorFile(token, nextPath, options);
  return {
    path: nextPath,
    part: nextPart,
    exists: nextExisting.exists,
    content: nextExisting.content,
    sha: nextExisting.sha,
    tailRecords: [...tailRecords, ...extractTrailingRecords(nextExisting.content, 20)]
  };
}

export async function appendVisitToGitHub(token, visit, options = {}) {
  if (!token) {
    return { ok: false, skipped: true, reason: 'missing_token' };
  }
  if (!visit || typeof visit !== 'object') {
    return { ok: false, skipped: true, reason: 'missing_visit' };
  }

  const dedupWindowMs = options.dedupWindowMs ?? DEDUP_WINDOW_MS;
  const maxRetries = options.maxRetries ?? MAX_CONFLICT_RETRIES;
  const baseRetryDelayMs = options.retryDelayMs ?? 120;

  const ym = /^\d{4}-\d{2}$/.test(String(visit.ym || ''))
    ? String(visit.ym)
    : /^\d{4}-\d{2}/.test(String(visit.ymd || ''))
      ? String(visit.ymd).slice(0, 7)
      : toISTParts(visit.ts ? new Date(visit.ts) : new Date()).ym;

  const record = { ...visit, ym };
  const line = `${JSON.stringify(record)}\n`;
  const lineBytes = Buffer.byteLength(line, 'utf8');

  let lastErr = null;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      const target = await selectWritableChunkForMonth(token, ym, lineBytes, options);
      if (isDuplicateVisit(target.tailRecords, record, dedupWindowMs)) {
        return {
          ok: true,
          deduplicated: true,
          path: target.path,
          sha: target.sha,
          attempt
        };
      }

      const prefix = target.content && !target.content.endsWith('\n')
        ? `${target.content}\n`
        : target.content || '';
      const nextContent = `${prefix}${line}`;
      const commitMsg = `Track visit ${record.ymd || ym} ${record.path || '/'}${record.isTest ? ' [test]' : ''}`;

      const commitRes = await commitVisitorFile(
        token,
        target.path,
        nextContent,
        target.sha,
        commitMsg,
        options
      );

      return {
        ok: true,
        deduplicated: false,
        path: target.path,
        sha: commitRes.sha,
        attempt
      };
    } catch (err) {
      lastErr = err;
      const isConflict = err && (err.status === 409 || err.status === 422);
      if (!isConflict || attempt >= maxRetries) {
        throw err;
      }
      if (baseRetryDelayMs > 0) {
        const jitter = Math.floor(Math.random() * baseRetryDelayMs);
        await sleepMs(baseRetryDelayMs * (attempt + 1) + jitter);
      }
    }
  }

  throw lastErr || new Error('Failed to append visit to GitHub');
}

export async function fetchAllVisitsFromGitHub(token, options = {}) {
  if (!token) {
    throw new Error('GITHUB_TOKEN is required to load visitor logs');
  }
  const files = await listVisitorChunkFiles(token, options);
  const monthFilter = options.months ? new Set(options.months) : null;
  const selectedFiles = monthFilter
    ? files.filter((f) => monthFilter.has(f.ym))
    : files;

  if (selectedFiles.length === 0) {
    return { files: [], visits: [] };
  }

  const concurrency = Math.max(1, Number(options.concurrency) || 6);
  const visits = [];

  for (let i = 0; i < selectedFiles.length; i += concurrency) {
    const batch = selectedFiles.slice(i, i + concurrency);
    const loaded = await Promise.all(
      batch.map(async (file) => {
        const fileRes = await fetchVisitorFile(token, file.path, options);
        return {
          file,
          rows: parseNdjsonLines(fileRes.content)
        };
      })
    );
    for (const entry of loaded) {
      for (const row of entry.rows) {
        visits.push(row);
      }
    }
  }

  return {
    files: selectedFiles,
    visits
  };
}

export async function deleteVisitsByScope(token, scope, options = {}) {
  if (!token) {
    throw new Error('GITHUB_TOKEN is required to prune visitor logs');
  }
  if (scope !== 'test' && scope !== 'bots') {
    throw new Error(`Unsupported cleanup scope: ${scope}`);
  }

  const files = await listVisitorChunkFiles(token, options);
  const maxRetries = options.maxRetries ?? MAX_CONFLICT_RETRIES;
  const baseRetryDelayMs = options.retryDelayMs ?? 120;

  let removedCount = 0;
  const updatedFiles = [];
  const deletedFiles = [];

  const shouldRemove = (rec) => {
    if (!rec || typeof rec !== 'object') return false;
    if (scope === 'test') return Boolean(rec.isTest);
    return rec.visitorType === 'bot';
  };

  for (const file of files) {
    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      try {
        const current = await fetchVisitorFile(token, file.path, options);
        if (!current.exists) break;
        const rows = parseNdjsonLines(current.content);
        const kept = [];
        let fileRemoved = 0;
        for (const row of rows) {
          if (shouldRemove(row)) {
            fileRemoved += 1;
          } else {
            kept.push(row);
          }
        }
        if (fileRemoved === 0) break;

        if (kept.length === 0) {
          await deleteVisitorFile(
            token,
            file.path,
            current.sha,
            `Prune ${scope} visitor records (empty ${file.name})`,
            options
          );
          deletedFiles.push(file.path);
        } else {
          const nextContent = `${kept.map((r) => JSON.stringify(r)).join('\n')}\n`;
          await commitVisitorFile(
            token,
            file.path,
            nextContent,
            current.sha,
            `Prune ${fileRemoved} ${scope} visitor records in ${file.name}`,
            options
          );
          updatedFiles.push(file.path);
        }
        removedCount += fileRemoved;
        break;
      } catch (err) {
        const isConflict = err && (err.status === 409 || err.status === 422);
        if (!isConflict || attempt >= maxRetries) {
          throw err;
        }
        if (baseRetryDelayMs > 0) {
          await sleepMs(baseRetryDelayMs * (attempt + 1));
        }
      }
    }
  }

  return {
    scope,
    removedCount,
    updatedFiles,
    deletedFiles
  };
}
