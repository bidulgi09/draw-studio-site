// 인터넷이 없어도 앱이 열리게 한다. __VERSION__과 __FILES__는 scripts/build-web.mjs가 채운다.
const CACHE = 'draw-studio-42512e873c4f';
const FILES = [
  "./apple-touch-icon.png",
  "./assets/artwork-ImFb_cDN.js",
  "./assets/bytes-bwg72-4k.js",
  "./assets/clip-Cck5BP1K.js",
  "./assets/clip-export-DoTaIXEq.js",
  "./assets/index-Uu2F-Usd.css",
  "./assets/index-wm99XJ7m.js",
  "./assets/png-worker-ZFPMeWA1.js",
  "./assets/psd-BcVXm9dd.js",
  "./assets/psd-export-tLq3mHCs.js",
  "./assets/scene-CGWktHh0.js",
  "./assets/tauri-D-qFPdP8.js",
  "./assets/web-Cst19uD_.js",
  "./icon-192.png",
  "./icon-512.png",
  "./icon-maskable.png",
  "./",
  "./manifest.webmanifest"
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)));
});

// 새 버전은 열려 있는 화면을 모두 닫은 뒤에 넘겨받는다. 그 전에 옛 파일을 지우면 쓰던 화면이 끊긴다.
self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((names) => Promise.all(names.filter((n) => n.startsWith('draw-studio-') && n !== CACHE).map((n) => caches.delete(n)))),
  );
});

self.addEventListener('fetch', (e) => {
  const { request } = e;
  if (request.method !== 'GET' || !request.url.startsWith(self.registration.scope)) return;
  // 화면은 새 버전을 먼저 찾고, 이름에 내용이 담긴 나머지 파일은 받아 둔 것을 쓴다.
  if (request.mode === 'navigate') e.respondWith(fetch(request).catch(() => caches.match('./')));
  else e.respondWith(caches.match(request).then((hit) => hit ?? fetch(request)));
});
