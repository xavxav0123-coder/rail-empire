import { defineConfig, type Plugin } from 'vite';
import fs from 'node:fs';
import path from 'node:path';

/**
 * Generates dist/sw.js with the exact built asset manifest so offline PWA
 * precaching stays 100% in sync without external Workbox version drift.
 */
function railEmpireServiceWorkerPlugin(): Plugin {
  let outDir = 'dist';
  return {
    name: 'rail-empire-sw-generator',
    configResolved(config) {
      outDir = path.resolve(config.root, config.build.outDir);
    },
    closeBundle() {
      if (!fs.existsSync(outDir)) return;
      const assets: string[] = ['./', './index.html', './manifest.webmanifest'];
      const walk = (dir: string, rel = '') => {
        for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
          if (entry.name === 'sw.js') continue;
          const full = path.join(dir, entry.name);
          const nextRel = rel ? `${rel}/${entry.name}` : entry.name;
          if (entry.isDirectory()) {
            walk(full, nextRel);
          } else if (!entry.name.endsWith('.map')) {
            assets.push(`./${nextRel.replace(/\\/g, '/')}`);
          }
        }
      };
      walk(outDir);
      const uniqueAssets = Array.from(new Set(assets));
      const cacheName = `rail-empire-v${Date.now().toString(36)}`;
      const swCode = `/* Auto-generated Rail Empire offline service worker */
const CACHE_NAME = ${JSON.stringify(cacheName)};
const PRECACHE_ASSETS = ${JSON.stringify(uniqueAssets, null, 2)};

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(PRECACHE_ASSETS)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;
  const isNav = event.request.mode === 'navigate' || url.pathname.endsWith('.html') || url.pathname.endsWith('/');
  event.respondWith(
    fetch(event.request)
      .then((response) => {
        if (response && response.status === 200 && response.type === 'basic') {
          const clone = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
        }
        return response;
      })
      .catch(() =>
        caches.match(event.request).then((c) => c || (isNav ? caches.match('./index.html') : Response.error()))
      )
  );
});
`;
      fs.writeFileSync(path.join(outDir, 'sw.js'), swCode, 'utf8');
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [railEmpireServiceWorkerPlugin()],
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 1600,
    rollupOptions: {
      output: {
        manualChunks: {
          phaser: ['phaser'],
        },
      },
    },
  },
  server: {
    host: '0.0.0.0',
    port: 5173,
  },
});
