const CACHE_NAME = 'mellow-v29';
// Everything the app needs to start offline. Large optional media is cached on first use.
const CORE = [
  './',
  './app.js',
  './assetSync.js',
  './nowPlaying.js',
  './auth.js',
  './cloudSync.js',
  './config.js',
  './config.json',
  './customTabs.js',
  './dashboard.js',
  './directMessages.js',
  './features.js',
  './formats.js',
  './friends.js',
  './help.js',
  './icon-192.png',
  './icon-512.png',
  './icons.js',
  './index.html',
  './landing.js',
  './logo-white.png',
  './logo.png',
  './looks.js',
  './manifest.json',
  './messageUi.js',
  './music.js',
  './notifications.js',
  './personalisation.js',
  './platform.js',
  './polish.css',
  './projects.js',
  './schedule.js',
  './soundpack.js',
  './stageshow.css',
  './stageshow.js',
  './storage.js',
  './styles.css',
  './supabaseClient.js',
  './tasks.js',
  './themeEditor.js',
  './timer.js',
  './tokens.css',
  './tour.js',
  './captcha.js',
];
const OPTIONAL = ['./default-music.mp3', './friendlyscribbles.ttf', './tour.css', './landing.css', './landing3d.js', './alarm_clock_lite.glb', './alarm_clock.glb', './config.json', './concatenated_audio.wav'];

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    // Cache each file independently so one failure can't block the rest.
    await Promise.all(CORE.map((u) => cache.add(u).catch(() => {})));
    await Promise.all(OPTIONAL.map((u) => cache.add(u).catch(() => {})));
  })());
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  // Only same-origin files are cached; Supabase/API/CDN requests always go to the network.
  if (url.origin !== self.location.origin) return;
  if (url.pathname.endsWith('/sw.js')) return;

  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    const isPage = req.mode === 'navigate';
    try {
      // Network first so updates show immediately when online.
      const res = await fetch(req);
      if (res && res.status === 200 && res.type === 'basic') cache.put(isPage ? './index.html' : req, res.clone());
      return res;
    } catch (err) {
      const hit = (await cache.match(req, { ignoreSearch: true })) || (isPage ? await cache.match('./index.html') : null);
      if (hit) return hit;
      return new Response('Offline', { status: 503, statusText: 'Offline' });
    }
  })());
});
