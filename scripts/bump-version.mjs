import fs from 'node:fs';
import path from 'node:path';

const [,, rawVer, rawBuild] = process.argv;
if (!rawVer || !/^\d+\.\d+\.\d+$/.test(rawVer)) {
  console.error('Usage: node scripts/bump-version.mjs <major.minor.patch> [buildNumber]');
  process.exit(1);
}

const ROOT = process.cwd();
const gradlePath = path.join(ROOT, 'android', 'app', 'build.gradle');
const gradleText = fs.readFileSync(gradlePath, 'utf8');
const currentCodeMatch = gradleText.match(/versionCode\s+(\d+)/);
const nextBuild = rawBuild ? Number(rawBuild) : (currentCodeMatch ? Number(currentCodeMatch[1]) + 1 : 1);

if (!Number.isInteger(nextBuild) || nextBuild < 1) {
  console.error(`Invalid buildNumber: ${rawBuild}`);
  process.exit(1);
}

// 1. package.json
const pkgPath = path.join(ROOT, 'package.json');
const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
pkg.version = rawVer;
fs.writeFileSync(pkgPath, JSON.stringify(pkg, null, 2) + '\n', 'utf8');

// 2. android/app/build.gradle
const updatedGradle = gradleText
  .replace(/versionCode\s+\d+/, `versionCode ${nextBuild}`)
  .replace(/versionName\s+"[^"]+"/, `versionName "${rawVer}"`);
fs.writeFileSync(gradlePath, updatedGradle, 'utf8');

// 3. ios/App/App.xcodeproj/project.pbxproj
const pbxPath = path.join(ROOT, 'ios', 'App', 'App.xcodeproj', 'project.pbxproj');
const pbxText = fs.readFileSync(pbxPath, 'utf8');
const updatedPbx = pbxText
  .replace(/CURRENT_PROJECT_VERSION\s*=\s*\d+;/g, `CURRENT_PROJECT_VERSION = ${nextBuild};`)
  .replace(/MARKETING_VERSION\s*=\s*[^;]+;/g, `MARKETING_VERSION = ${rawVer};`);
fs.writeFileSync(pbxPath, updatedPbx, 'utf8');

// 4. src/android-shell.js login footer version badge
const shellPath = path.join(ROOT, 'src', 'android-shell.js');
const shellText = fs.readFileSync(shellPath, 'utf8');
const updatedShell = shellText.replace(
  /Noble Clinical OS • v[\d.]+ • Private Portal/,
  `Noble Clinical OS • v${rawVer} • Private Portal`
);
fs.writeFileSync(shellPath, updatedShell, 'utf8');

console.log(`[bump-version] Updated Web + Android + iOS to v${rawVer} (build ${nextBuild}).`);
