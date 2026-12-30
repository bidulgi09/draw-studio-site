# Draw Studio 접속 통계 서버

[소개 사이트](https://drawstudio.pages.dev/)와 웹앱을 날짜마다 몇 명이 몇 번 열었는지 세는 작은 서버예요. 결과는 [통계 페이지](https://drawstudio.pages.dev/stats.html)에서 봐요.

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/bidulgi09/draw-studio-site/tree/main/stats-server)

- 날짜, 들어온 길의 갈래(인스타그램, 틱톡, 유튜브, 홍보방, 검색, 다른 사이트, 모름), 횟수만 적어요. IP 주소나 기기 정보, 앞에 본 페이지의 주소, 그림은 적지 않아요.
- 클라우드플레어 무료 요금제로 돌아가요. 하루 한도를 넘으면 돈이 나가는 대신, 그날은 더 세지 않아요.

## 올리는 법

1. 위의 **Deploy to Cloudflare** 단추를 누르고, 그대로 **Create and deploy**를 눌러요.
2. 끝나면 나오는 주소가 `https://draw-studio-stats.bidulgi09.workers.dev`인지 봐요. 다르면 `app/count.js`와 `stats.html`에 적힌 주소를 바꿔요.
