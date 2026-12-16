import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import JSZip from 'jszip';

const ROOT = process.cwd();
const OTA_DIR = path.join(ROOT, '_site', 'ota');
const ANDROID_WEB = path.join(ROOT, '_android_web');

test('OTA manifest and zip bundle exist with valid SHA-256 checksum and root index.html', async () => {
  const versionPath = path.join(OTA_DIR, 'version.json');
  assert.equal(fs.existsSync(versionPath), true, '_site/ota/version.json must exist');

  const manifest = JSON.parse(fs.readFileSync(versionPath, 'utf8'));
  assert.match(manifest.version, /^\d+\.\d+\.\d+\+[a-f0-9]{10}$/);
  assert.match(manifest.checksum, /^[a-f0-9]{64}$/);
  assert.match(manifest.url, /^https:\/\/noblehomeo\.vercel\.app\/ota\/doctor-bundle\.[a-f0-9]{10}\.zip$/);

  const zipName = path.basename(new URL(manifest.url).pathname);
  const zipPath = path.join(OTA_DIR, zipName);
  assert.equal(fs.existsSync(zipPath), true, `${zipName} must exist inside _site/ota/`);

  const zipBuf = fs.readFileSync(zipPath);
  const actualSha = crypto.createHash('sha256').update(zipBuf).digest('hex');
  assert.equal(actualSha, manifest.checksum, 'OTA zip checksum must match version.json');

  const loadedZip = await JSZip.loadAsync(zipBuf);
  const rootHtmlFile = loadedZip.file('index.html');
  assert.ok(rootHtmlFile, 'index.html must reside at the root of OTA zip');
  const zipHtml = await rootHtmlFile.async('string');
  assert.match(zipHtml, new RegExp(`name="nhc-builtin-ota"\\s+content="${manifest.version.replace('+', '\\+')}"`));

  // Ensure _android_web carries the matching meta tag cleanly and never bundles ota/ inside itself
  assert.equal(fs.existsSync(path.join(ANDROID_WEB, 'ota')), false);
  const localHtml = fs.readFileSync(path.join(ANDROID_WEB, 'index.html'), 'utf8');
  assert.match(localHtml, new RegExp(`name="nhc-builtin-ota"\\s+content="${manifest.version.replace('+', '\\+')}"`));
});
