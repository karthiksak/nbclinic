import fs from 'fs';
import path from 'path';

const ROOT = process.cwd();
const SITE_DIR = path.join(ROOT, '_site');
const OUT_DIR = path.join(ROOT, '_android_web');

const trackerHtmlPath = path.join(SITE_DIR, 'tracker', 'index.html');
if (!fs.existsSync(trackerHtmlPath)) {
  throw new Error(`Missing built tracker page at ${trackerHtmlPath}. Run "npm run build" first.`);
}

fs.rmSync(OUT_DIR, { recursive: true, force: true });
fs.mkdirSync(OUT_DIR, { recursive: true });

// Skip customer-only web routes & raw unbundled scripts (mobile uses hashed /assets/doctor-bundle.*)
const SKIP_TOP_DIRS = new Set(['admin', 'diet-plans', 'feedback', 'ota']);
const SKIP_TOP_FILES = new Set([
  'android-shell.js',
  'android-ui.css',
  'clinical-suite.js',
  'diet-plans.js',
  'medicines-tracker.js',
  'mobile-bridge.js',
  'qrcode.js',
  'robots.txt',
  'script.js',
  'sitemap.xml',
  'style.css',
  'tracker-clinical-features.js'
]);
const ALLOWED_IMAGE_FILES = new Set(['logo.png']);

function copyDir(src, dest, isTopLevel = false, inImages = false) {
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    if (isTopLevel && entry.isDirectory() && SKIP_TOP_DIRS.has(entry.name)) continue;
    if (isTopLevel && entry.isFile() && SKIP_TOP_FILES.has(entry.name)) continue;
    if (inImages) {
      if (entry.isDirectory()) continue;
      if (entry.isFile() && !ALLOWED_IMAGE_FILES.has(entry.name)) continue;
    }

    const srcPath = path.join(src, entry.name);
    const destPath = path.join(dest, entry.name);
    if (entry.isDirectory()) {
      copyDir(srcPath, destPath, false, isTopLevel && entry.name === 'images');
    } else if (entry.isFile()) {
      fs.copyFileSync(srcPath, destPath);
    }
  }
}

copyDir(SITE_DIR, OUT_DIR, true, false);

// Replace root index.html inside APK/IPA with the Doctor Portal and strip web analytics script
let trackerHtml = fs.readFileSync(trackerHtmlPath, 'utf8');
trackerHtml = trackerHtml.replace(
  /<!-- Google tag \(gtag\.js\) -->[\s\S]*?<\/script>\s*<script>[\s\S]*?gtag\('config'[\s\S]*?<\/script>/i,
  '<!-- Analytics omitted in offline Doctor app -->'
);
fs.writeFileSync(path.join(OUT_DIR, 'index.html'), trackerHtml, 'utf8');
const nestedTrackerPath = path.join(OUT_DIR, 'tracker', 'index.html');
if (fs.existsSync(nestedTrackerPath)) {
  fs.writeFileSync(nestedTrackerPath, trackerHtml, 'utf8');
}

// Compute bundle size & verify guardrails
let totalBytes = 0;
let maxFile = { name: '', size: 0 };
function walkMeasure(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, entry.name);
    if (entry.isDirectory()) walkMeasure(p);
    else if (entry.isFile()) {
      const sz = fs.statSync(p).size;
      totalBytes += sz;
      if (sz > maxFile.size) maxFile = { name: path.relative(OUT_DIR, p), size: sz };
    }
  }
}
walkMeasure(OUT_DIR);

console.log(
  `[prepare-android-web] Built strictly Doctor-only bundle at _android_web (${(totalBytes / 1024).toFixed(1)} KB total, largest: ${maxFile.name} ${(maxFile.size / 1024).toFixed(1)} KB).`
);
