// public/sw.js — the app's service worker (XPAI-110).
//
// Makes the portal quick on a phone on 4G: the app's own files are kept after
// the first visit, so a returning reporter downloads only what changed. It
// also lets the app open (and say it's offline) without a connection.
//
// Privacy (XPAI-228): this worker only ever stores our own static files, the
// same for every visitor. It never stores or even looks at API traffic
// (reports, messages, answers, sign-in), anything that isn't a GET, or any
// other host. Nothing a reporter writes is kept on the phone by it.
//
// Change CACHE when this file's caching rules change; old caches are deleted
// when the new worker takes over.
const CACHE = 'xposer-app-v1';

// The app shell: what index.html needs before the bundle runs.
const SHELL = ['/', '/boot.js', '/manifest.webmanifest', '/logo-mark.svg'];

// Built files carry a content hash in their name, so they never change.
const isBuiltFile = (url) => url.pathname.startsWith('/assets/');
const isShellFile = (url) => SHELL.includes(url.pathname) || url.pathname.startsWith('/icons/');

// Built files kept at most; older ones (from earlier releases) go first.
const MAX_BUILT_FILES = 150;

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE)
      .then((cache) => cache.addAll(SHELL))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

const trim = async (cache) => {
  const built = (await cache.keys()).filter((request) => isBuiltFile(new URL(request.url)));
  await Promise.all(built.slice(0, Math.max(0, built.length - MAX_BUILT_FILES)).map((r) => cache.delete(r)));
};

// Built files: from the cache when we have them, else the network (and keep).
const cacheFirst = async (request) => {
  const cache = await caches.open(CACHE);
  const hit = await cache.match(request);
  if (hit) return hit;
  const response = await fetch(request);
  if (response.ok) {
    await cache.put(request, response.clone());
    trim(cache);
  }
  return response;
};

// Pages and the shell: always the network first, so a new release shows at
// once; the kept copy only when there's no connection.
const networkFirst = async (request, key) => {
  const cache = await caches.open(CACHE);
  try {
    const response = await fetch(request);
    // Only the app's own page is kept as "/" (not, say, an image opened directly).
    const html = (response.headers.get('content-type') || '').includes('text/html');
    if (response.ok && response.type === 'basic' && (html || key !== '/')) await cache.put(key, response.clone());
    return response;
  } catch (error) {
    const kept = await cache.match(key);
    if (kept) return kept;
    throw error;
  }
};

// The manifest, with the portal the app should open on (src/hooks/
// useAppManifest.js). Only a plain path on this site is accepted.
const START_PATH = /^\/[a-z0-9][a-z0-9-]*(\/[a-z0-9][a-z0-9-]*)*$/i;
const manifestFor = async (request, url) => {
  const response = await networkFirst(new Request('/manifest.webmanifest'), '/manifest.webmanifest');
  const start = url.searchParams.get('start');
  if (!start || !START_PATH.test(start)) return response;
  try {
    const manifest = await response.clone().json();
    manifest.start_url = start;
    manifest.id = start;
    return new Response(JSON.stringify(manifest), { headers: { 'content-type': 'application/manifest+json' } });
  } catch {
    return response;
  }
};

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  // Our own files only: the API and every other host go straight through.
  if (url.origin !== self.location.origin) return;

  if (url.pathname === '/manifest.webmanifest') {
    event.respondWith(manifestFor(request, url));
  } else if (request.mode === 'navigate') {
    // Every address is the same single-page app, kept under "/".
    event.respondWith(networkFirst(request, '/'));
  } else if (isBuiltFile(url)) {
    event.respondWith(cacheFirst(request));
  } else if (isShellFile(url)) {
    event.respondWith(networkFirst(request, url.pathname));
  }
});
