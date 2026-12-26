/**
 * Draw Studio 같이 그리기: 방장과 친구를 서로 이어 준다(Cloudflare Workers).
 * 커뮤니티(/community/…)는 community.js가 맡는다.
 *
 * 그림은 기기끼리 직접 주고받는다. 직접 이어지지 않는 사람의 것만 여기를 지나가고, 아무것도 저장하지 않는다.
 * 방의 주소는 앱이 방 이름과 비밀번호로 만든 해시다. 이 서버는 이름도 비밀번호도 모른다.
 *
 * 앱과 주고받는 것(앱 쪽은 src/room/connect.ts)
 * - 친구 → 방장: 글은 {"from": 번호, "data": …}, 이진은 [번호 4바이트][내용]
 * - 방장 → 친구: 글은 {"to": 번호, "data": …}, 이진은 [번호 4바이트][내용]. 친구에게는 번호를 떼고 전한다.
 * - 끊기 전에 이유를 알린다: {"bye": 번호}
 * - 방장에게만: {"join": 번호}, {"left": 번호}. 방장은 {"kick": 번호}로 내보낸다.
 */
import { community } from './community.js';

export { Community, Pictures } from './community.js';

/** 앱이 열리는 곳. 다른 웹페이지가 이 서버를 쓰지 못하게 한다. */
const ORIGINS = new Set(['https://drawstudio.pages.dev', 'https://bidulgi09.github.io', 'http://tauri.localhost', 'https://tauri.localhost', 'http://localhost:1420']);

/** 방장을 뺀 인원. 앱은 이보다 적게 받는다. */
const MAX_GUESTS = 15;
const MAX_TEXT = 64 * 1024;
const MAX_BINARY = 256 * 1024;

/** 앱이 보고 이유를 알려 주는 끊김 번호 */
const CLOSE = { replaced: 4000, kicked: 4401, full: 4403, noRoom: 4404, taken: 4409, hostGone: 4410 };

export default {
  async fetch(request, env) {
    const { pathname } = new URL(request.url);
    if (pathname.startsWith('/community/')) return community(request, env, ORIGINS);
    const id = /^\/room\/([0-9a-f]{64})$/.exec(pathname)?.[1];
    if (!id) return new Response('Draw Studio 서버예요.', { status: pathname === '/' ? 200 : 404, headers: { 'content-type': 'text/plain; charset=utf-8' } });
    if (request.headers.get('Upgrade') !== 'websocket') return new Response('WebSocket only', { status: 426 });
    if (!ORIGINS.has(request.headers.get('Origin') ?? '')) return new Response('Forbidden', { status: 403 });
    return env.ROOMS.get(env.ROOMS.idFromName(id)).fetch(request);
  },
};

/** 방 하나. 아무도 말하지 않는 동안에는 잠들어서(hibernation) 무료 한도를 쓰지 않는다. */
export class Room {
  constructor(ctx) {
    this.ctx = ctx;
  }

  async fetch(request) {
    const { searchParams } = new URL(request.url);
    const [app, server] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(server);
    // 앱이 살아 있는지 묻는 말에는 방을 깨우지 않고 대답한다.
    this.ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
    this.enter(server, searchParams.get('key'));
    return new Response(null, { status: 101, webSocket: app });
  }

  /** key는 방장만 보낸다. 끊겼다 돌아온 방장을 알아보는 데 쓴다. */
  enter(ws, key) {
    const host = this.find('host');
    if (key) {
      const same = host?.deserializeAttachment().key === key;
      if (host && !same) return this.bye(ws, CLOSE.taken);
      ws.serializeAttachment({ id: 'host', key });
      if (host) {
        host.serializeAttachment(null);
        this.bye(host, CLOSE.replaced);
      }
      return;
    }
    if (!host) return this.bye(ws, CLOSE.noRoom);
    if (this.people().filter((w) => w !== ws).length > MAX_GUESTS) return this.bye(ws, CLOSE.full);
    const id = crypto.getRandomValues(new Uint32Array(1))[0];
    ws.serializeAttachment({ id });
    host.send(JSON.stringify({ join: id }));
  }

  /** 이유를 알리고 끊는다. 끊김 번호는 연결이 다 닫힌 뒤에야 앱에 닿아서 말로도 보낸다. */
  bye(ws, code) {
    try {
      ws?.send(JSON.stringify({ bye: code }));
      ws?.close(code);
    } catch {
      // 이미 끊겼다.
    }
  }

  people() {
    return this.ctx.getWebSockets().filter((w) => w.deserializeAttachment());
  }

  find(id) {
    return this.people().find((w) => w.deserializeAttachment().id === id);
  }

  webSocketMessage(ws, message) {
    const me = ws.deserializeAttachment();
    if (!me) return;
    const text = typeof message === 'string';
    if (text ? message.length > MAX_TEXT : message.byteLength > MAX_BINARY) return ws.close(1009, 'too big');
    try {
      if (me.id === 'host') this.fromHost(message, text);
      else this.fromGuest(me.id, message, text);
    } catch {
      ws.close(1003, 'bad message');
    }
  }

  fromHost(message, text) {
    if (!text) return this.find(new DataView(message).getUint32(0))?.send(message.slice(4));
    const { to, data, kick } = JSON.parse(message);
    if (kick === undefined) this.find(to)?.send(JSON.stringify(data));
    else this.bye(this.find(kick), CLOSE.kicked);
  }

  fromGuest(id, message, text) {
    const host = this.find('host');
    if (!host) return;
    if (text) return host.send(JSON.stringify({ from: id, data: JSON.parse(message) }));
    const out = new Uint8Array(4 + message.byteLength);
    new DataView(out.buffer).setUint32(0, id);
    out.set(new Uint8Array(message), 4);
    host.send(out.buffer);
  }

  webSocketClose(ws) {
    ws.close(); // 이쪽도 닫아야 연결이 바로 끊긴다
    this.leave(ws);
  }

  webSocketError(ws) {
    this.leave(ws);
  }

  leave(ws) {
    const me = ws.deserializeAttachment();
    if (!me) return; // 자리를 넘겨준 방장이거나 들어오지 못한 사람
    ws.serializeAttachment(null);
    if (me.id !== 'host') return this.find('host')?.send(JSON.stringify({ left: me.id }));
    // 직접 이어진 친구들은 이미 여기를 떠났다. 남은 사람은 방장이 돌아올 때까지 다시 두드린다.
    for (const guest of this.people()) this.bye(guest, CLOSE.hostGone);
  }
}
