// 인터넷이 없어도 앱이 열리게 한다. __VERSION__과 __FILES__는 scripts/build-web.mjs가 채운다.
const CACHE = 'draw-studio-7e2e25736a72';
const FILES = [
  "./apple-touch-icon.png",
  "./assets/artwork-B57vimXz.js",
  "./assets/bytes-bwg72-4k.js",
  "./assets/clip-BUNuZmVj.js",
  "./assets/clip-export-3o8bzpf8.js",
  "./assets/index-B7mnBYCw.css",
  "./assets/index-BmTWqvbC.js",
  "./assets/png-worker-RYe4hrEJ.js",
  "./assets/psd-Cwy4fSoO.js",
  "./assets/psd-export-Dn6QRQ4p.js",
  "./assets/scene-CGWktHh0.js",
  "./assets/tauri-D-qFPdP8.js",
  "./assets/web-DiP1u092.js",
  "./icon-192.png",
  "./icon-512.png",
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
