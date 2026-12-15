import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';

const task = process.argv[2] || 'assembleDebug';
const rootDir = path.resolve(import.meta.dirname, '..');
const androidDir = path.join(rootDir, 'android');

const env = { ...process.env };
if (!env.JAVA_HOME && process.platform === 'win32') {
  const studioJbr = 'C:\\Program Files\\Android\\Android Studio\\jbr';
  if (fs.existsSync(studioJbr)) env.JAVA_HOME = studioJbr;
}
if (!env.ANDROID_HOME && process.platform === 'win32' && env.LOCALAPPDATA) {
  const defaultSdk = path.join(env.LOCALAPPDATA, 'Android', 'Sdk');
  if (fs.existsSync(defaultSdk)) env.ANDROID_HOME = defaultSdk;
}

const isWin = process.platform === 'win32';
const gradleCmd = isWin ? 'gradlew.bat' : './gradlew';
const res = spawnSync(gradleCmd, [task, '--no-daemon'], {
  cwd: androidDir,
  env,
  stdio: 'inherit',
  shell: isWin
});

process.exit(res.status ?? 1);
