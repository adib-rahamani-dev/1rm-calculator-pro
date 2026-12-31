const CACHE_NAME = 'fitgit-pro-v5';
const CORE_ASSETS = [
  './',
  './index.html',
  './css/styles.css',
  './js/data.js',
  './js/app.js',
  './manifest.json',
  './backup-2026-12-28.json',
  './1rm/',
  './1rm/index.html',
  './1rm/styles.css',
  './1rm/app.js',
  './1rm/manifest.json',
  './1rm/workout-data.json',
  './assets/images/days/hero.jpg',
  './assets/images/days/day1.jpg',
  './assets/images/days/day2.jpg',
  './assets/images/days/day3.jpg',
  './assets/images/days/day4.jpg',
  './assets/images/frames/calf_a.jpg',
  './assets/images/frames/calf_b.jpg',
  './assets/images/frames/crunch_a.jpg',
  './assets/images/frames/crunch_b.jpg',
  './assets/images/frames/curl_a.jpg',
  './assets/images/frames/curl_b.jpg',
  './assets/images/frames/hinge_a.jpg',
  './assets/images/frames/hinge_b.jpg',
  './assets/images/frames/lateral_a.jpg',
  './assets/images/frames/lateral_b.jpg',
  './assets/images/frames/legext_a.jpg',
  './assets/images/frames/legext_b.jpg',
  './assets/images/frames/press_a.jpg',
  './assets/images/frames/press_b.jpg',
  './assets/images/frames/pulldown_a.jpg',
  './assets/images/frames/pulldown_b.jpg',
  './assets/images/frames/row_a.jpg',
  './assets/images/frames/row_b.jpg',
  './assets/images/frames/squat_a.jpg',
  './assets/images/frames/squat_b.jpg',
  './assets/images/frames/tricep_a.jpg',
  './assets/images/frames/tricep_b.jpg'
];

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(cache =>
      Promise.allSettled(CORE_ASSETS.map(url => cache.add(url).catch(() => null)))
    ).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys().then(keys =>
      Promise.all(keys.filter(k => k !== CACHE_NAME).map(k => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const accept = req.headers.get('accept') || '';
  const isHtml = req.mode === 'navigate' || accept.includes('text/html');

  if (isHtml) {
    event.respondWith(
      fetch(req)
        .then(res => {
          if (res && res.ok) {
            const clone = res.clone();
            caches.open(CACHE_NAME).then(c => c.put(req, clone)).catch(() => {});
          }
          return res;
        })
        .catch(() => caches.match(req).then(r => r || caches.match('./index.html')))
    );
    return;
  }

  event.respondWith(
    caches.match(req).then(cached => {
      if (cached) return cached;
      return fetch(req)
        .then(res => {
          if (res && res.ok && res.type === 'basic') {
            const clone = res.clone();
            caches.open(CACHE_NAME).then(c => c.put(req, clone)).catch(() => {});
          }
          return res;
        })
        .catch(() => caches.match('./index.html'));
    })
  );
});
