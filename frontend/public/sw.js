const CACHE_NAME = 'app-v24';
const urlsToCache = [
  '/',
  '/index.html',
  '/home/',
  '/msc/',
  '/digest/',
  '/thaw/',
  '/freeze/',
  '/pellet/',
  '/facs/',
  '/plan/',
  '/ihc/',
  '/dab/',
  '/fluoro/',
  '/ish/',
  '/rnascope/',
  '/manifest_home.json',
  '/manifest_msc.json',
  '/manifest_digest.json',
  '/manifest_thaw.json',
  '/manifest_freeze.json',
  '/manifest_pellet.json',
  '/manifest_facs.json',
  '/manifest_plan.json',
  '/manifest_ihc.json',
  '/manifest_dab.json',
  '/manifest_fluoro.json',
  '/manifest_ish.json',
  '/manifest_rnascope.json',
  '/icons/home/icon-192.png',
  '/icons/msc/icon-192.png',
  '/icons/digest/icon-192.png',
  '/icons/thaw/icon-192.png',
  '/icons/freeze/icon-192.png',
  '/icons/pellet/icon-192.png',
  '/icons/facs/icon-192.png',
  '/icons/plan/icon-192.png',
  '/icons/ihc/icon-192.png',
  '/icons/dab/icon-192.png',
  '/icons/fluoro/icon-192.png',
  '/icons/ish/icon-192.png',
  '/icons/rnascope/icon-192.png',
];

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(cache => {
      return cache.addAll(urlsToCache).catch(err => {
        console.log('Cache addAll error:', err);
      });
    })
  );
  self.skipWaiting();
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys().then(cacheNames => {
      return Promise.all(
        cacheNames.map(cacheName => {
          if (cacheName !== CACHE_NAME) {
            return caches.delete(cacheName);
          }
        })
      );
    })
  );
  self.clients.claim();
});

self.addEventListener('fetch', event => {
  if (event.request.url.startsWith('chrome-extension://')) {
    return;
  }

  const url = new URL(event.request.url);

  // Firebase / Firestore SDK handles its own network & IndexedDB offline cache
  if (
    url.hostname.includes('firestore.googleapis.com') ||
    url.hostname.includes('identitytoolkit.googleapis.com') ||
    url.hostname.includes('securetoken.googleapis.com')
  ) {
    return;
  }

  // HTML は毎回サーバーに確認する（ブラウザの HTTP キャッシュで古い版が出ないように）。
  // /assets/ はファイル名にハッシュが付くので HTTP キャッシュのままでよい。
  const revalidate = url.origin === self.location.origin &&
    !url.pathname.startsWith('/assets/');
  const request = revalidate ? new Request(event.request, { cache: 'no-cache' }) : event.request;
  event.respondWith(
    fetch(request).then(response => {
      if (!response || response.status !== 200 || response.type !== 'basic') {
        return response;
      }
      if (event.request.method === 'GET' && !event.request.url.includes('chrome-extension')) {
        const responseToCache = response.clone();
        caches.open(CACHE_NAME).then(cache => {
          cache.put(event.request, responseToCache).catch(() => {});
        });
      }
      return response;
    }).catch(() => {
      return caches.match(event.request).then(response => {
        if (response) return response;
        if (event.request.mode === 'navigate') {
          const dir = new URL(event.request.url).pathname.replace(/[^/]*$/, '');
          return caches.match(dir).then(res => res || caches.match('/home/'));
        }
      });
    })
  );
});
