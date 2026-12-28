// 인터넷이 없어도 앱이 열리게 한다. __VERSION__과 __FILES__는 scripts/build-web.mjs가 채운다.
const CACHE = 'draw-studio-6fd17b621fd9';
const FILES = [
  "./apple-touch-icon.png",
  "./assets/Community-B4qllECd.js",
  "./assets/Community-CPBfIM_2.css",
  "./assets/artwork-vvo2kCEO.js",
  "./assets/borders-KFum01og.js",
  "./assets/bytes-Dq6FancY.js",
  "./assets/clip-NMRVreA8.js",
  "./assets/clip-export-CnVgAfcM.js",
  "./assets/index-DGebk7bv.css",
  "./assets/index-DgLQtjxS.js",
  "./assets/ipv-DAKhibWa.js",
  "./assets/ipv-export-WLdQZKUY.js",
  "./assets/move-BLOcDVTC.js",
  "./assets/old-Cpdu8Yh8.js",
  "./assets/png-worker-ZFPMeWA1.js",
  "./assets/psd-DrbKz347.js",
  "./assets/psd-export-pc1FiXhk.js",
  "./assets/raster-DMLyTW8v.js",
  "./assets/references-BaKyWmCo.js",
  "./assets/rows-jM5KMGpR.js",
  "./assets/scene-BgwaVeS0.js",
  "./assets/tauri-QJu0f5P4.js",
  "./assets/web-HlqahiWX.js",
  "./assets/wire-CFIu4WAn.js",
  "./count.js",
  "./icon-192.png",
  "./icon-512.png",
  "./icon-maskable.png",
  "./",
  "./manifest.webmanifest",
  "./move.html"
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
  // 사이트가 잠깐 멈춰서 오류 화면이 오면 그것도 받아 둔 화면으로 바꾼다.
  const saved = async (answer) => (await caches.match('./')) ?? answer ?? Response.error();
  if (request.mode === 'navigate') e.respondWith(fetch(request).then((r) => (r.ok || r.type === 'opaqueredirect' ? r : saved(r)), () => saved()));
  else e.respondWith(caches.match(request).then((hit) => hit ?? fetch(request)));
});
