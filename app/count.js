// 소개 사이트와 웹앱을 몇 명이 열었는지 센다. "사이트를 열었다, 오늘 처음이다, 인스타에서 왔다"만 보내고 누구인지는 보내지 않는다.
// 설치한 앱에는 들어가지 않는다(scripts/build-web.mjs가 웹앱에만 넣는다). 세는 곳은 stats-server/worker.js.
(() => {
  const old = location.hostname.endsWith('.github.io'); // 전에 열리던 주소
  if ((!old && location.hostname !== 'drawstudio.pages.dev') || navigator.webdriver) return;
  const SEEN = 'ds-seen'; // { site: 마지막으로 센 날 }
  const FROM = 'ds-from'; // 이 탭이 들어온 길. 받기를 누르거나 웹앱으로 넘어가도 이어진다.
  const read = (key) => JSON.parse(localStorage.getItem(key) ?? '{}');

  /**
   * 들어온 길. 갈래만 고르고 앞에 본 주소는 보내지 않는다. 갈래는 stats-server/worker.js의 FROMS와 같다.
   * 주소에 붙인 표시(?insta), 이 탭이 처음 들어온 길, 앞에 본 사이트 차례로 본다.
   */
  const from = () => {
    const url = new URL(location.href);
    // utm_source=ig는 인스타그램이 프로필 링크에 스스로 붙인다.
    const tag = ['insta', 'tiktok', 'youtube', 'promo'].find((t) => url.searchParams.has(t)) ?? (url.searchParams.get('utm_source') === 'ig' ? 'insta' : null);
    let road = tag ?? before();
    try {
      if (!tag) road = sessionStorage.getItem(FROM) ?? road;
      sessionStorage.setItem(FROM, road);
    } catch {
      // 저장을 막은 브라우저. 이 페이지에서 본 것만 쓴다.
    }
    if (tag) {
      // 이 주소를 복사해 다른 곳에 올려도 같은 표시로 세지 않게 지운다.
      url.searchParams.delete(tag);
      url.searchParams.delete('utm_source');
      history.replaceState(history.state, '', url);
    }
    return road;
  };
  const before = () => {
    const host = document.referrer && new URL(document.referrer).hostname;
    if (!host || host === location.hostname || host.endsWith('.github.io')) return 'direct';
    if (/(^|\.)instagram\./.test(host)) return 'insta';
    if (/(^|\.)tiktok\./.test(host)) return 'tiktok';
    if (/(^|\.)youtube(\.|$)|^youtu\.be$/.test(host)) return 'youtube'; // 안드로이드 유튜브 앱은 com.google.android.youtube로 온다
    return /^((www\.)?(google|bing|duckduckgo)\.|(m\.)?search\.(naver|daum|yahoo|zum)\.|com\.google\.android\.googlequicksearchbox$)/.test(host) ? 'search' : 'link';
  };

  const count = (kind) => {
    let who = 0;
    try {
      if (read('ds-count').off) return; // 통계 페이지에서 이 기기를 뺐다
      const seen = read(SEEN);
      const day = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
      who = !seen[kind] ? 2 : seen[kind] !== day ? 1 : 0;
      if (who) localStorage.setItem(SEEN, JSON.stringify({ ...seen, [kind]: day }));
    } catch {
      // 저장을 막은 브라우저. 연 횟수만 센다.
    }
    navigator.sendBeacon(`https://draw-studio-stats.bidulgi09.workers.dev/hit?kind=${kind}&who=${who}&from=${from()}`);
  };

  // 예전 주소는 새 주소로 보낼지 정한 뒤에 센다. 한 사람을 두 번 세지 않게 한다.
  const { count: kind } = document.currentScript.dataset;
  if (!old || window.dsStay) count(kind);
  else addEventListener('ds-stay', () => count(kind), { once: true });
  addEventListener('click', (e) => {
    const file = /\/releases\/latest\/download\/.*(apk|zip)$/.exec(e.target.closest?.('a')?.href ?? '')?.[1];
    if (file) count(file === 'apk' ? 'apk' : 'win');
  });
})();
