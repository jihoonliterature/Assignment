const CACHE_NAME = 'assignment-v1.3';

const CORE_ASSETS = [
  './',
  './index.html',
  './manifest.json'
];

const OPTIONAL_ASSETS = [
  './icon.png',
  './icon.svg',
  './NanumMyeongjo.ttf',
  'https://cdn.jsdelivr.net/npm/peerjs@1.5.4/dist/peerjs.min.js',
  'https://cdn.jsdelivr.net/npm/mqtt@5.10.3/dist/mqtt.min.js'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(async (cache) => {
      await Promise.all(
        CORE_ASSETS.map(async (url) => {
          const res = await fetch(new Request(url, { cache: 'reload' }));
          if (res && res.ok) await cache.put(url, res);
        })
      );
      await Promise.all(
        OPTIONAL_ASSETS.map(async (url) => {
          try {
            const req = new Request(url, { mode: url.startsWith('http') ? 'cors' : 'same-origin' });
            const res = await fetch(req);
            if (res && (res.ok || res.type === 'opaque')) {
              await cache.put(url, res);
            }
          } catch (e) {
            try {
              const noCorsRes = await fetch(new Request(url, { mode: 'no-cors' }));
              if (noCorsRes) await cache.put(url, noCorsRes);
            } catch (err) {}
          }
        })
      );
    }).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys.map((key) => (key.startsWith('novel-task-cache-') && key !== CACHE_NAME ? caches.delete(key) : Promise.resolve()))
      )
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);

  // P2P(WebRTC 시그널링) 및 MQTT 실시간 동기화 통신은 캐시하지 않고 바로 네트워크로 전달
  if (
    url.hostname.includes('peerjs.com') ||
    url.hostname.includes('emqx.io') ||
    url.hostname.includes('hivemq.com')
  ) {
    return;
  }

  // 페이지 진입(Navigation): 캐시 우선 반환
  if (req.mode === 'navigate') {
    event.respondWith(
      caches.open(CACHE_NAME).then(async (cache) => {
        const cachedIndex =
          (await cache.match('./index.html', { ignoreSearch: true })) ||
          (await cache.match('./', { ignoreSearch: true })) ||
          (await cache.match(req, { ignoreSearch: true }));
        if (cachedIndex) return cachedIndex;

        try {
          const netRes = await fetch(req);
          if (netRes && netRes.ok) {
            cache.put('./index.html', netRes.clone());
          }
          return netRes;
        } catch (e) {
          return new Response('오프라인 상태입니다.', {
            status: 503,
            headers: { 'Content-Type': 'text/plain; charset=utf-8' }
          });
        }
      })
    );
    return;
  }

  // 동일 출처 리소스 및 PeerJS / MQTT SDK: 캐시 우선 반환
  const isSameOrigin = url.origin === self.location.origin;
  const isCacheableCdn = url.hostname === 'cdn.jsdelivr.net';

  if (isSameOrigin || isCacheableCdn) {
    event.respondWith(
      caches.open(CACHE_NAME).then(async (cache) => {
        const cached = await cache.match(req, { ignoreSearch: isSameOrigin });
        if (cached) return cached;

        try {
          const netRes = await fetch(req);
          if (netRes && (netRes.ok || netRes.type === 'opaque')) {
            cache.put(req, netRes.clone());
          }
          return netRes;
        } catch (e) {
          return new Response('', { status: 404 });
        }
      })
    );
  }
});
