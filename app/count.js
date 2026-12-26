// 소개 사이트와 웹앱을 몇 명이 열었는지 센다. "사이트를 열었다, 오늘 처음이다"만 보내고 누구인지는 보내지 않는다.
// 설치한 앱에는 들어가지 않는다(scripts/build-web.mjs가 웹앱에만 넣는다). 세는 곳은 stats-server/worker.js.
(() => {
  if (location.hostname !== 'bidulgi09.github.io' || navigator.webdriver) return;
  const KEY = 'ds-count'; // { site: 마지막으로 센 날, off: 이 기기는 세지 않음 }

  const count = (kind) => {
    let who = 0;
    try {
      const seen = JSON.parse(localStorage.getItem(KEY) ?? '{}');
      if (seen.off) return;
      const day = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
      who = !seen[kind] ? 2 : seen[kind] !== day ? 1 : 0;
      if (who) localStorage.setItem(KEY, JSON.stringify({ ...seen, [kind]: day }));
    } catch {
      // 저장을 막은 브라우저. 연 횟수만 센다.
    }
    navigator.sendBeacon(`https://draw-studio-stats.bidulgi09.workers.dev/hit?kind=${kind}&who=${who}`);
  };

  count(document.currentScript.dataset.count);
  addEventListener('click', (e) => {
    const file = /\/releases\/latest\/download\/.*(apk|zip)$/.exec(e.target.closest?.('a')?.href ?? '')?.[1];
    if (file) count(file === 'apk' ? 'apk' : 'win');
  });
})();
