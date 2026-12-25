# Draw Studio 같이 그리기 서버

[Draw Studio](https://bidulgi09.github.io/draw-studio-site/)에서 친구와 같이 그릴 때, 방장과 친구의 기기를 서로 찾아 주는 작은 서버예요.

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/bidulgi09/draw-studio-site/tree/main/server)

- 그림은 기기끼리 직접 주고받아요. 인터넷 환경 때문에 직접 이어지지 않는 사람의 것만 이 서버를 지나가요.
- 아무것도 저장하지 않아요. 방 이름과 비밀번호도 몰라요. 앱이 둘을 섞어 만든 암호만 봐요.
- 클라우드플레어 무료 요금제로 돌아가요. 하루 한도를 넘으면 돈이 나가는 대신, 다음 날 오전 9시(한국 시간)까지 새 방을 만들 수 없어요.

## 올리는 법

1. [클라우드플레어](https://dash.cloudflare.com/sign-up)에 무료로 가입해요. 카드는 필요 없어요.
2. 위의 **Deploy to Cloudflare** 단추를 누르고, GitHub를 연결한 다음 그대로 **Create and deploy**를 눌러요.
3. 끝나면 나오는 `https://draw-studio-room.….workers.dev` 주소가 서버 주소예요. 열어서 `Draw Studio 같이 그리기 서버예요.`가 보이면 잘 된 거예요.

직접 올리려면 이 폴더에서 `npm install` → `npx wrangler deploy`.

앱이 열리는 곳이 바뀌면 `worker.js`의 `ORIGINS`에 더해 주세요. 거기에 없는 웹페이지는 이 서버를 쓸 수 없어요.
