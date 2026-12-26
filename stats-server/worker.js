/**
 * Draw Studio 접속 통계: 소개 사이트와 웹앱을 날짜마다 몇 명이 몇 번 열었는지 센다(Cloudflare Workers).
 *
 * 날짜와 횟수만 적는다. IP 주소, 기기 종류, 어디서 왔는지는 보지도 적지도 않는다.
 * 같은 사람인지는 브라우저가 스스로 안다(web/count.js). 여기에는 "오늘 처음" 같은 말만 온다.
 *
 * - POST /hit?kind=site|app|apk|win&who=0|1|2   0 오늘 또 옴, 1 오늘 처음, 2 태어나 처음
 * - GET  /data   통계 페이지(stats.html)가 읽는다
 */
import { DurableObject } from 'cloudflare:workers';

/** 세어 줄 사이트의 주소. 뒤의 것은 예전 주소다 */
const SITES = new Set(['https://drawstudio.pages.dev', 'https://bidulgi09.github.io']);
/** site 소개 사이트, app 웹앱, apk·win 받기 단추 */
const KINDS = new Set(['site', 'app', 'apk', 'win']);

/** 한국 날짜 */
const today = () => new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);

export default {
  async fetch(request, env) {
    const { pathname, searchParams } = new URL(request.url);
    const stats = env.STATS.get(env.STATS.idFromName('all'));
    if (pathname === '/hit' && request.method === 'POST') {
      const kind = searchParams.get('kind');
      if (!SITES.has(request.headers.get('Origin')) || !KINDS.has(kind)) return new Response('Forbidden', { status: 403 });
      const who = Number(searchParams.get('who'));
      await stats.hit(today(), kind, who >= 1 ? 1 : 0, who === 2 ? 1 : 0);
      return new Response(null, { status: 204 });
    }
    if (pathname === '/data') return Response.json(await stats.data(today()), { headers: { 'access-control-allow-origin': '*', 'cache-control': 'max-age=20' } });
    return new Response('Draw Studio 접속 통계 서버예요.', { status: pathname === '/' ? 200 : 404, headers: { 'content-type': 'text/plain; charset=utf-8' } });
  },
};

export class Stats extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec('CREATE TABLE IF NOT EXISTS count (day TEXT, kind TEXT, opens INTEGER, people INTEGER, fresh INTEGER, PRIMARY KEY (day, kind)) WITHOUT ROWID');
  }

  hit(day, kind, person, fresh) {
    this.sql.exec('INSERT INTO count VALUES (?, ?, 1, ?, ?) ON CONFLICT DO UPDATE SET opens = opens + 1, people = people + excluded.people, fresh = fresh + excluded.fresh', day, kind, person, fresh);
  }

  data(day) {
    const from = new Date(Date.parse(day) - 29 * 864e5).toISOString().slice(0, 10);
    return {
      today: day,
      since: this.sql.exec('SELECT min(day) AS day FROM count').one().day,
      total: this.sql.exec('SELECT kind, sum(opens) AS opens, sum(fresh) AS people FROM count GROUP BY kind').toArray(),
      days: this.sql.exec('SELECT day, kind, opens, people FROM count WHERE day >= ? ORDER BY day', from).toArray(),
    };
  }
}
