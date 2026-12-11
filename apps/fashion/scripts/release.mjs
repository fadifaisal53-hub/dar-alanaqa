/**
 * Builds public/latest.json from release.json.
 * The app, the Android build and the published update file all read release.json,
 * so the version number lives in one place only.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const appDir = join(dirname(fileURLToPath(import.meta.url)), '..');
const release = JSON.parse(readFileSync(join(appDir, 'release.json'), 'utf8'));

const version = String(release.version ?? '').trim();
const code = Number(release.code);

if (!version || !Number.isInteger(code) || code < 1) {
  console.error('release.json needs a version and a whole code number');
  process.exit(1);
}

const latest = {
  versionCode: code,
  versionName: version,
  apkUrl: 'https://fadifaisal53-hub.github.io/dar-alanaqa/dar-alanaqa.apk',
  notes: release.notes ? String(release.notes) : null,
};

writeFileSync(join(appDir, 'public', 'latest.json'), `${JSON.stringify(latest, null, 2)}\n`);
console.log(`latest.json: ${version} (code ${code})`);
