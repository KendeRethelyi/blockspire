import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { defineConfig } from 'vite';
import type { Plugin } from 'vite';

function offlineBundle(): Plugin {
  const publicAssets = [
    'manifest.webmanifest',
    'icons/icon-192.png',
    'icons/icon-512.png',
    'icons/apple-touch-icon.png',
  ];
  let publicDir: string;

  return {
    name: 'blockspire-offline',
    apply: 'build',
    enforce: 'post',
    configResolved(config) {
      publicDir = config.publicDir;
    },
    generateBundle(_options, bundle) {
      const files = Object.keys(bundle).sort();
      const revision = createHash('sha256');
      for (const file of files) {
        const entry = bundle[file];
        revision.update(file).update(entry.type === 'chunk' ? entry.code : entry.source);
      }
      for (const file of publicAssets) {
        revision.update(file).update(readFileSync(join(publicDir, file)));
      }
      const release = revision.digest('hex').slice(0, 16);
      const assets = [...new Set(['index.html', ...files, ...publicAssets])];
      const source = `
const scope = self.registration.scope;
const prefix = 'blockspire:' + scope + ':';
const cacheName = prefix + ${JSON.stringify(release)};
const assets = new Set(${JSON.stringify(assets)}.map(file => new URL(file, scope).href));
const index = new URL('index.html', scope).href;

async function serveNavigation(request) {
  const response = await fetch(request).catch(() => undefined);
  if (response?.ok) return response;
  const cached = await (await caches.open(cacheName)).match(index);
  return cached ?? response ?? Response.error();
}

self.addEventListener('install', event => {
  event.waitUntil(caches.open(cacheName)
    .then(cache => cache.addAll(Array.from(assets, url => new Request(url, { cache: 'reload' }))))
    .then(() => self.skipWaiting()));
});
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(key => key.startsWith(prefix) && key !== cacheName).map(key => caches.delete(key))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', event => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  const navigation = request.mode === 'navigate' &&
    (url.origin + url.pathname === scope || url.origin + url.pathname === index);
  if (navigation) {
    event.respondWith(serveNavigation(request));
  } else if (assets.has(request.url)) {
    event.respondWith(caches.open(cacheName).then(cache => cache.match(request)).then(response => response ?? fetch(request)));
  }
});
`;
      this.emitFile({ type: 'asset', fileName: 'offline.js', source });
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [offlineBundle()],
});
