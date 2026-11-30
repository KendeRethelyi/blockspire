import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const builds = new Map([
  ['apk', { task: 'assembleDebug', source: 'apk/debug/app-debug.apk', filename: 'BLOCKSPIRE-debug.apk' }],
  ['release-apk', { task: 'assembleRelease', source: 'apk/release/app-release.apk', filename: 'BLOCKSPIRE-release.apk' }],
  ['aab', { task: 'bundleRelease', source: 'bundle/release/app-release.aab' }],
]);
const artifact = process.argv[2];
const build = builds.get(artifact);
if (!build) throw new Error('Expected an Android artifact type of apk, release-apk, or aab');

const android = new URL('../android/', import.meta.url);
if (artifact !== 'apk' && !existsSync(new URL('keystore.properties', android))) {
  console.error('Configure android/keystore.properties with your signing key. See PLAY_STORE_GUIDE.md.');
  process.exit(1);
}

const { task, source, filename } = build;
const windows = process.platform === 'win32';
const [command, args] = windows ? ['cmd.exe', ['/d', '/c', '.\\gradlew.bat', task]] : ['./gradlew', [task]];
const result = spawnSync(command, args, { cwd: fileURLToPath(android), stdio: 'inherit' });
if (result.error) throw result.error;
if (result.status !== 0) process.exit(result.status ?? 1);

const output = `app/build/outputs/${source}`;
if (filename) {
  const release = new URL('../release/', import.meta.url);
  mkdirSync(release, { recursive: true });
  copyFileSync(new URL(output, android), new URL(filename, release));
  console.log(`APK: release/${filename}`);
} else {
  console.log(`AAB: android/${output}`);
}
