import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import JSZip from 'jszip';

const ROOT = process.cwd();
const WEB_DIR = path.join(ROOT, '_android_web');
const OTA_DIR = path.join(ROOT, '_site', 'ota');
const PKG_PATH = path.join(ROOT, 'package.json');
const REMOTE_OTA_ORIGIN = (process.env.OTA_ORIGIN || 'https://noblehomeo.vercel.app').replace(/\/+$/, '');

if (!fs.existsSync(path.join(WEB_DIR, 'index.html'))) {
  throw new Error('Missing _android_web/index.html. Run prepare-android-web.mjs before build-ota-bundle.mjs.');
}

const pkg = JSON.parse(fs.readFileSync(PKG_PATH, 'utf8'));
const baseVersion = String(pkg.version || '2.2.0').trim();

function collectFiles(dir, relPrefix = '') {
  const entries = fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name));
  const out = [];
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    const relPath = relPrefix ? `${relPrefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) {
      out.push(...collectFiles(fullPath, relPath));
    } else if (entry.isFile()) {
      out.push({ relPath, fullPath });
    }
  }
  return out;
}

// Compute stable deterministic content hash across all _android_web files BEFORE injecting meta
const contentHasher = crypto.createHash('sha256');
for (const f of collectFiles(WEB_DIR)) {
  contentHasher.update(f.relPath);
  contentHasher.update(fs.readFileSync(f.fullPath));
}
const webHash = contentHasher.digest('hex').slice(0, 10);
const otaVersion = `${baseVersion}+${webHash}`;

// Inject <meta name="nhc-builtin-ota"> into _android_web HTML so native apps know their exact loaded web build
function injectOtaMeta(htmlPath) {
  if (!fs.existsSync(htmlPath)) return;
  let html = fs.readFileSync(htmlPath, 'utf8');
  html = html.replace(/<meta\s+name="nhc-builtin-ota"[^>]*>\s*/gi, '');
  html = html.replace(
    /<head>/i,
    `<head>\n    <meta name="nhc-builtin-ota" content="${otaVersion}">`
  );
  fs.writeFileSync(htmlPath, html, 'utf8');
}
injectOtaMeta(path.join(WEB_DIR, 'index.html'));
injectOtaMeta(path.join(WEB_DIR, 'tracker', 'index.html'));

// Package _android_web into a clean root-level zip (index.html at zip root, fixed mtime for deterministic SHA-256)
const FIXED_ZIP_DATE = new Date('2026-01-01T00:00:00Z');
const zip = new JSZip();
for (const f of collectFiles(WEB_DIR)) {
  zip.file(f.relPath, fs.readFileSync(f.fullPath), { date: FIXED_ZIP_DATE });
}

const zipBuffer = await zip.generateAsync({
  type: 'nodebuffer',
  compression: 'DEFLATE',
  compressionOptions: { level: 9 }
});

const zipSha256 = crypto.createHash('sha256').update(zipBuffer).digest('hex');
const zipShort = zipSha256.slice(0, 10);
const zipFilename = `doctor-bundle.${zipShort}.zip`;

fs.rmSync(OTA_DIR, { recursive: true, force: true });
fs.mkdirSync(OTA_DIR, { recursive: true });
fs.writeFileSync(path.join(OTA_DIR, zipFilename), zipBuffer);

const manifest = {
  version: otaVersion,
  nativeVersion: baseVersion,
  minNativeVersion: baseVersion,
  webHash,
  url: `${REMOTE_OTA_ORIGIN}/ota/${zipFilename}`,
  checksum: zipSha256,
  sizeBytes: zipBuffer.length,
  releasedAt: new Date().toISOString()
};
fs.writeFileSync(path.join(OTA_DIR, 'version.json'), JSON.stringify(manifest, null, 2) + '\n', 'utf8');

console.log(
  `[build-ota-bundle] Built ${zipFilename} (${(zipBuffer.length / 1024).toFixed(1)} KB, version=${otaVersion}, sha256=${zipShort}...).`
);
