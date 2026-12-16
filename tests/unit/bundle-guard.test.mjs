import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const ANDROID_WEB = path.join(ROOT, '_android_web');

function walkFiles(dir) {
  const out = [];
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walkFiles(full));
    else if (entry.isFile()) out.push(full);
  }
  return out;
}

test('_android_web exists and launches directly into Doctor Secure Portal', () => {
  const indexHtmlPath = path.join(ANDROID_WEB, 'index.html');
  assert.equal(fs.existsSync(indexHtmlPath), true, '_android_web/index.html must exist');
  const html = fs.readFileSync(indexHtmlPath, 'utf8');
  assert.match(html, /Secure Patient Tracker/i);
  assert.doesNotMatch(html, /googletagmanager\.com\/gtag/i, 'Analytics tag must be stripped from offline mobile HTML');
  assert.doesNotMatch(html, /cdnjs\.cloudflare\.com\/ajax\/libs\/font-awesome/i, 'External Font Awesome CDN must not be used');
  assert.match(html, /\/vendor\/fontawesome\/css\/all\.min\.css/);
  assert.match(html, /\/assets\/doctor-bundle\.[a-f0-9]+\.js/);
  assert.match(html, /\/assets\/doctor-bundle\.[a-f0-9]+\.css/);
});

test('_android_web omits customer-only routes and bloated website images', () => {
  assert.equal(fs.existsSync(path.join(ANDROID_WEB, 'diet-plans')), false);
  assert.equal(fs.existsSync(path.join(ANDROID_WEB, 'feedback')), false);
  assert.equal(fs.existsSync(path.join(ANDROID_WEB, 'admin')), false);
  assert.equal(fs.existsSync(path.join(ANDROID_WEB, 'images', 'gallery-4.jpeg')), false);
  assert.equal(fs.existsSync(path.join(ANDROID_WEB, 'images', 'hypertension-sample')), false);
  assert.equal(fs.existsSync(path.join(ANDROID_WEB, 'images', 'logo.png')), true);
  assert.equal(fs.existsSync(path.join(ANDROID_WEB, 'vendor', 'fontawesome', 'webfonts', 'fa-solid-900.woff2')), true);

  const files = walkFiles(ANDROID_WEB);
  const totalBytes = files.reduce((sum, f) => sum + fs.statSync(f).size, 0);
  assert.ok(totalBytes < 2 * 1024 * 1024, `_android_web should stay under 2 MB (got ${(totalBytes / 1024).toFixed(1)} KB)`);
});
