// 인터넷이 없어도 앱이 열리게 한다. __VERSION__과 __FILES__는 scripts/build-web.mjs가 채운다.
const CACHE = 'draw-studio-88269ac218aa';
const FILES = [
  "./apple-touch-icon.png",
  "./assets/Community-BDGSrtqd.js",
  "./assets/Community-CPBfIM_2.css",
  "./assets/artwork-B-c_38Oc.js",
  "./assets/borders-DhUO1h7E.js",
  "./assets/bytes-Dq6FancY.js",
  "./assets/clip-Dk9p56OH.js",
  "./assets/clip-export-lD-AaCIm.js",
  "./assets/index-pWu2nZiN.js",
  "./assets/index-qy_GiZXG.css",
  "./assets/ipv-D-T2zBti.js",
  "./assets/ipv-export-D3Npz1Z3.js",
  "./assets/move-CEntgdYm.js",
  "./assets/old-CctyJjjv.js",
  "./assets/png-worker-ZFPMeWA1.js",
  "./assets/psd-export-CFMI0toY.js",
  "./assets/psd-k_2czXcs.js",
  "./assets/raster-CrbkuLSf.js",
  "./assets/references-BLok8LvK.js",
  "./assets/rows-C9lyxSW9.js",
  "./assets/scene-BgwaVeS0.js",
  "./assets/tauri-BBbGO337.js",
  "./assets/web-DtfA-OBn.js",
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
