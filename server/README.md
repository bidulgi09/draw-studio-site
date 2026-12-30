# Draw Studio 서버

[Draw Studio](https://drawstudio.pages.dev/)의 작은 서버예요. 친구와 같이 그릴 때 방장과 친구의 기기를 서로 찾아 주고(`worker.js`), 그림·팁·브러시·3D 모델을 나누는 커뮤니티를 맡아요(`community.js`).

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/bidulgi09/draw-studio-site/tree/main/server)

## 같이 그리기

- 그림은 기기끼리 직접 주고받아요. 인터넷 환경 때문에 직접 이어지지 않는 사람의 것만 이 서버를 지나가요.
- 아무것도 저장하지 않아요. 방 이름과 비밀번호도 몰라요. 앱이 둘을 섞어 만든 암호만 봐요.

## 커뮤니티

- 글과 그림은 Durable Object의 SQLite에 넣어요. 카드를 등록해야 하는 저장소는 쓰지 않아요. 저장 공간이 4.3GB를 넘으면 새 글을 받지 않아요.
- 3D 모델은 4MB까지, 한 사람이 하루에 3개까지 올릴 수 있어요. 제목·내용·닉네임으로 찾을 수 있어요.
- 이메일이나 이름은 받지 않아요. 닉네임과, 기기가 만든 코드의 해시만 저장해요.
- 소개 페이지의 후기(`reviews.js`)도 여기에 저장해요. 닉네임 하나에 후기 하나예요. 운영자는 후기마다 답글을 하나 달 수 있어요(`reply`).
- 신고가 3번 쌓인 글은 저절로 숨겨지고, 운영자가 앱의 커뮤니티 → 내 정보 → 신고 확인하기에서 되살리거나 지워요.
- 운영자는 정해진 코드로 들어온 사람이에요. 코드를 바꾸려면 `community.js`의 `ADMIN_HASH`에 `draw-studio-community:코드(줄표 없이 25자)`의 SHA-256을 적어요. 코드 자체는 어디에도 올리지 마세요.

## 요금

클라우드플레어 무료 요금제로 돌아가요. 하루 한도를 넘으면 돈이 나가는 대신, 다음 날 오전 9시(한국 시간)까지 쓸 수 없어요.

## 올리는 법

1. [클라우드플레어](https://dash.cloudflare.com/sign-up)에 무료로 가입해요. 카드는 필요 없어요.
2. 위의 **Deploy to Cloudflare** 단추를 누르고, GitHub를 연결한 다음 그대로 **Create and deploy**를 눌러요.
3. 끝나면 나오는 `https://draw-studio-room.….workers.dev` 주소가 서버 주소예요. 열어서 `Draw Studio 서버예요.`가 보이면 잘 된 거예요.

직접 올리려면 이 폴더에서 `npm install` → `npx wrangler deploy`.

앱이 열리는 곳이 바뀌면 `worker.js`의 `ORIGINS`에 더해 주세요. 거기에 없는 웹페이지는 이 서버를 쓸 수 없어요.
