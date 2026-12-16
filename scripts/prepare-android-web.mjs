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

// Skip customer-only web routes so the Android APK never bundles or renders the public website
const SKIP_DIRS = new Set(['admin', 'diet-plans', 'feedback']);

function copyDir(src, dest, isTopLevel = false) {
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    if (isTopLevel && entry.isDirectory() && SKIP_DIRS.has(entry.name)) continue;
    const srcPath = path.join(src, entry.name);
    const destPath = path.join(dest, entry.name);
    if (entry.isDirectory()) {
      copyDir(srcPath, destPath, false);
    } else if (entry.isFile()) {
      fs.copyFileSync(srcPath, destPath);
    }
  }
}

copyDir(SITE_DIR, OUT_DIR, true);

// Replace root index.html inside APK with the Doctor Portal so / and any fallback always load Secure Portal Login
const trackerHtml = fs.readFileSync(trackerHtmlPath, 'utf8');
fs.writeFileSync(path.join(OUT_DIR, 'index.html'), trackerHtml, 'utf8');

console.log('[prepare-android-web] Built strictly Doctor-only Android bundle at _android_web (index.html = tracker portal).');
