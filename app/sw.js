// 인터넷이 없어도 앱이 열리게 한다. __VERSION__과 __FILES__는 scripts/build-web.mjs가 채운다.
const CACHE = 'draw-studio-de494b0f74c1';
const FILES = [
  "./apple-touch-icon.png",
  "./assets/Community-CfaJahzq.js",
  "./assets/Community-CiTWnqV5.css",
  "./assets/artwork-LhwBbQKK.js",
  "./assets/bytes-Dq6FancY.js",
  "./assets/clip-DVOJ4p7b.js",
  "./assets/clip-export-C7XDLtcd.js",
  "./assets/index-59gS-HTk.css",
  "./assets/index-B2DRfEUE.js",
  "./assets/ipv-CdOM1j3q.js",
  "./assets/ipv-export-CusodHTa.js",
  "./assets/move-St7LFeDn.js",
  "./assets/old-C5CYjCdx.js",
  "./assets/png-worker-ZFPMeWA1.js",
  "./assets/psd-1XRz3l4c.js",
  "./assets/psd-export-sFtC9MD0.js",
  "./assets/raster-CHM5RSR2.js",
  "./assets/references-XB-9916C.js",
  "./assets/rows-CTG7emob.js",
  "./assets/scene-DaXQm0kA.js",
  "./assets/tauri-CYoeonWi.js",
  "./assets/web-Da29fMuQ.js",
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
