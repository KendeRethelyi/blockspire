import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { unzipSync, zipSync } from 'fflate';
import { build } from 'vite';

const root = fileURLToPath(new URL('../', import.meta.url));
const dist = join(root, 'dist');
const release = join(root, 'release');
const filename = 'BLOCKSPIRE-web-itch.zip';

await build({ root, build: { emptyOutDir: true } });

const files = await readdir(dist, { recursive: true, withFileTypes: true });
const paths = files.filter(file => file.isFile())
  .map(file => relative(dist, join(file.parentPath, file.name)).split(sep).join('/'))
  .sort();
const entries = Object.fromEntries(await Promise.all(paths.map(async path => [path, await readFile(join(dist, path))])));
assert.ok(entries['index.html']?.length, 'The build must contain a non-empty dist/index.html');

const zip = zipSync(entries, { level: 9, mtime: new Date(2000, 0, 1) });
const index = unzipSync(zip, { filter: file => file.name === 'index.html' })['index.html'];
assert.ok(index && entries['index.html'].equals(Buffer.from(index)), 'The ZIP must contain index.html at its root');

await mkdir(release, { recursive: true });
const temporary = await mkdtemp(join(release, '.pack-'));
try {
  const path = join(temporary, filename);
  await writeFile(path, zip);
  await rename(path, join(release, filename));
} finally {
  await rm(temporary, { recursive: true, force: true });
}

console.log(`release/${filename} · ${zip.length} bytes · ${paths.length} files · index.html at ZIP root`);
