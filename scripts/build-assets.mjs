import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import esbuild from 'esbuild';

const ROOT = process.cwd();
const SRC_DIR = path.join(ROOT, 'src');
const OUT_DIR = path.join(ROOT, '_assets_dist');
const MANIFEST_PATH = path.join(SRC_DIR, '_data', 'assetManifest.json');

const DOCTOR_JS_FILES = [
  'mobile-bridge.js',
  'android-shell.js',
  'script.js',
  'qrcode.js',
  'medicines-tracker.js',
  'clinical-suite.js',
  'tracker-clinical-features.js'
];

const DOCTOR_CSS_FILES = [
  'style.css',
  'android-ui.css'
];

function shortHash(buf) {
  return crypto.createHash('sha256').update(buf).digest('hex').slice(0, 10);
}

fs.rmSync(OUT_DIR, { recursive: true, force: true });
fs.rmSync(path.join(ROOT, '_site', 'assets'), { recursive: true, force: true });
fs.mkdirSync(OUT_DIR, { recursive: true });
fs.mkdirSync(path.dirname(MANIFEST_PATH), { recursive: true });

// 1. Bundle & minify Doctor JS cleanly preserving global execution order
let rawJsBytes = 0;
const jsChunks = DOCTOR_JS_FILES.map((file) => {
  const full = path.join(SRC_DIR, file);
  const src = fs.readFileSync(full, 'utf8');
  rawJsBytes += Buffer.byteLength(src, 'utf8');
  return `/* ${file} */\n${src}`;
});
const jsRes = esbuild.transformSync(jsChunks.join(';\n'), {
  loader: 'js',
  minify: true,
  target: ['es2020'],
  legalComments: 'none'
});
const jsHash = shortHash(jsRes.code);
const jsFilename = `doctor-bundle.${jsHash}.js`;
fs.writeFileSync(path.join(OUT_DIR, jsFilename), jsRes.code, 'utf8');

// 2. Concatenate, normalize relative url('images/...'), & minify Doctor CSS
let rawCssBytes = 0;
const cssChunks = DOCTOR_CSS_FILES.map((file) => {
  const full = path.join(SRC_DIR, file);
  let src = fs.readFileSync(full, 'utf8');
  rawCssBytes += Buffer.byteLength(src, 'utf8');
  src = src.replace(/url\(\s*(['"]?)images\//g, "url($1/images/");
  return `/* ${file} */\n${src}`;
});
const cssRes = esbuild.transformSync(cssChunks.join('\n'), {
  loader: 'css',
  minify: true,
  legalComments: 'none'
});
const cssHash = shortHash(cssRes.code);
const cssFilename = `doctor-bundle.${cssHash}.css`;
fs.writeFileSync(path.join(OUT_DIR, cssFilename), cssRes.code, 'utf8');

const manifest = {
  doctorJs: `/assets/${jsFilename}`,
  doctorCss: `/assets/${cssFilename}`
};
fs.writeFileSync(MANIFEST_PATH, JSON.stringify(manifest, null, 2) + '\n', 'utf8');

const minJsKb = (Buffer.byteLength(jsRes.code, 'utf8') / 1024).toFixed(1);
const rawJsKb = (rawJsBytes / 1024).toFixed(1);
const minCssKb = (Buffer.byteLength(cssRes.code, 'utf8') / 1024).toFixed(1);
const rawCssKb = (rawCssBytes / 1024).toFixed(1);
console.log(`[build-assets] JS: ${rawJsKb} KB -> ${minJsKb} KB (${jsFilename}) | CSS: ${rawCssKb} KB -> ${minCssKb} KB (${cssFilename})`);
