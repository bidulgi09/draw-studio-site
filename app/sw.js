// 인터넷이 없어도 앱이 열리게 한다. __VERSION__과 __FILES__는 scripts/build-web.mjs가 채운다.
const CACHE = 'draw-studio-fb4d08410e9b';
const FILES = [
  "./apple-touch-icon.png",
  "./assets/artwork-CQkRDEa2.js",
  "./assets/bytes-Dq6FancY.js",
  "./assets/clip-BnA0CznU.js",
  "./assets/clip-export-Cugr3vVM.js",
  "./assets/index-BAuyKU24.css",
  "./assets/index-Xwv2wo2z.js",
  "./assets/ipv-DY_O1cas.js",
  "./assets/ipv-export-DwOPferT.js",
  "./assets/png-worker-ZFPMeWA1.js",
  "./assets/psd-CgX1QUuP.js",
  "./assets/psd-export-hg_GGIAr.js",
  "./assets/raster-DkEua6Ci.js",
  "./assets/scene-CGWktHh0.js",
  "./assets/tauri-CYoeonWi.js",
  "./assets/web-DAp53fG3.js",
  "./count.js",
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
