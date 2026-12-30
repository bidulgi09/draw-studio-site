# 이 저장소에서 일하는 AI에게

Draw Studio의 소개 사이트(GitHub Pages)다. `main`에 들어간 것은 곧바로 공개된다. 말과 글은 한국어 해요체로 쓴다.

| 자리 | 내용 |
| --- | --- |
| `index.html`, `style.css`, `sky.js`, `images/` | 소개 페이지 |
| `version.py` | `style.css`, `sky.js`, `reviews.js`를 고친 뒤에 돌린다. 주소에 붙는 `?v=`를 바꿔서, 브라우저에 남은 예전 파일이 새 페이지와 섞이지 않게 한다 |
| `reviews.js` | 소개 페이지의 후기. `server/community.js`에 저장하고, 닉네임은 웹앱의 커뮤니티와 같이 쓴다 |
| `privacy.html` | 개인정보처리방침 |
| `robots.txt`, `sitemap.xml` | 검색엔진에 알려 주는 규칙과 페이지 목록. 페이지를 새로 만들면 `sitemap.xml`에 더한다 |
| `rules.html` | 커뮤니티 이용 규칙. 앱의 `src/ui/CommunityMe.tsx`에 있는 `Rules`와 같은 내용이다 |
| `app/` | 웹앱. 다른 곳에서 빌드한 결과물이라 여기서 고치지 않는다 |
| `server/` | 같이 그리기와 커뮤니티 서버(Cloudflare Worker). `main`에 올리면 저절로 배포된다 |
| `stats.html`, `stats-server/` | 접속 통계 페이지와 서버. 서버의 사본이 `bidulgi09/draw-studio-stats`에 있고, 그쪽에 올려야 배포된다 |

사람들에게 보이는 주소는 `https://drawstudio.pages.dev`다. 클라우드플레어 Pages가 이 저장소의 GitHub Pages를 그대로 보여 주므로, `main`에 올리면 두 주소가 함께 바뀐다. 웹앱의 그림은 주소마다 따로 브라우저에 저장되니, GitHub Pages도 계속 켜 둬야 한다. 사이트에 올라가는 파일에는 GitHub Pages 주소를 적지 않는다. `_config.yml`에 적은 파일은 사이트에 올라가지 않는다.

## 인스타그램에 올리기

[Buffer](https://buffer.com)로 `drawstudioofficial92` 계정에 올린다. 이 저장소에는 게시물이나 올리는 코드를 두지 않는다.

**연결**: Buffer 도구(`get_account`, `create_post` 등)가 보이지 않으면 사용자에게 연결을 부탁하고 멈춘다.

- Codex: `codex mcp add buffer --url https://mcp.buffer.com/mcp` 뒤에 브라우저에서 Buffer에 로그인한다.
- Claude: 커넥터 설정에서 Buffer를 연결한다.

**순서**

1. `get_account` → `list_channels`로 계정을 확인한다.
2. `upload_asset`에 `file`(이름과 정확한 바이트 수)을 주고, 받은 주소로 파일을 PUT 한다. `uploads.buffer.com`이 막혀 있으면 사용자에게 허용을 부탁한다.
3. `create_post`를 `saveToDraft: true`, `schedulingType: automatic`으로 불러 **초안**을 만든다. 영상 하나는 `metadata.instagram.type: reel`, `shouldShareToFeed: true`이고, 표지는 영상의 `thumbnailOffset`(밀리초)으로 고른다.
4. **사용자에게 영상·사진과 글을 그대로 보여 주고, 올려도 되는지 확인받는다.** 게시물마다 새로 묻는다.
5. 허락을 받으면 `edit_post`를 `mode: shareNow`, `saveToDraft: false`로 부른다.
6. 1분쯤 뒤 `get_post`에서 `status`가 `sent`인지 보고, `externalLink`를 사용자에게 알려 준다. `error`면 까닭을 그대로 전한다.

**내용**

- 릴스는 9:16(1080×1920), H.264 + AAC, 100MB까지. 소리가 있어야 한다.
- 음악은 직접 만든 것이나 써도 된다고 확인된 것만 쓴다. 인스타그램 음악 검색은 Buffer를 페이스북 로그인으로 연결했을 때만 된다.
- 해시태그는 5개까지. 글 속의 주소는 눌러지지 않으니 "프로필 링크"라고 쓴다.
- 올라간 글은 Buffer에서 지우거나 고칠 수 없다. 사용자가 인스타그램 앱에서 한다.
- 무료 요금제로만 쓴다. 유료 기능이나 결제가 필요하면 멈추고 알린다.

## 지킬 것

- 비밀번호나 열쇠를 대화로 받지 않고, 파일이나 기록에 남기지 않는다.
- 이 저장소는 누구나 볼 수 있다. 저장소와 게시물에 실명, 소속, 이메일, 개인 그림이나 화면 캡처를 넣지 않는다. Buffer가 알려 주는 계정 주인의 이름과 이메일도 옮겨 적지 않는다.
- 이용자 수나 후기를 지어내지 않는다. 앱에 실제로 있는 기능만 쓴다.
- 비밀 값, 서명 키, 앱 소스는 이 저장소에 넣지 않는다.
