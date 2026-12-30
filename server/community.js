/**
 * Draw Studio 커뮤니티: 그림, 팁, 브러시, 3D 모델을 올리고 이야기하는 게시판(Cloudflare Workers).
 *
 * 돈이 들지 않게 무료 한도 안에서만 돈다. 카드를 등록해야 하는 R2는 쓰지 않고, 글과 그림을 Durable Object의 SQLite에 넣는다.
 * - Community 하나: 사람, 글, 댓글, 신고, 목록에 보이는 작은 그림
 * - Pictures 여럿: 큰 그림과 3D 모델. 하나에 1GB까지라서 그림은 글 500개, 모델은 글 200개마다 나눈다
 *
 * 가입은 닉네임만 받는다. 기기가 만든 코드(125비트)의 해시로 사람을 알아보고, 코드는 저장하지 않는다.
 * 운영자는 정해진 코드로 들어온 1번 사람이다(ADMIN_HASH).
 *
 * 앱과 주고받는 것(앱 쪽은 src/community/api.ts)
 * - GET  /community/list?kind=&sort=new|hot&by=&q=&before=   [글 목록 JSON의 길이 4바이트][JSON][작은 그림들]
 * - GET  /community/post/번호      글과 댓글
 * - GET  /community/picture/번호   큰 그림
 * - GET  /community/brush/번호     브러시 파일
 * - GET  /community/model/번호     3D 모델 묶음(ZIP)
 * - GET  /community/reviews?before=  소개 페이지의 후기(사이트의 reviews.js가 부른다)
 * - POST /community/write          글쓰기(FormData)
 * - POST /community/do             그 밖의 일. {"code", "act", …}
 * 미리 묻는 요청(preflight)으로 한도를 두 배 쓰지 않게, POST도 단순 요청으로만 받는다.
 */

/** 운영자 코드의 해시. 코드는 저장소에 없다. 바꾸려면 새 코드의 해시를 여기에 적는다 */
const ADMIN_HASH = '0ca8fd5ea790eb1d410cf257c9fd640378365b9c2de92dab2410d68f01b9d1e1';
const ADMIN = 1;

const KINDS = ['art', 'tip', 'brush', 'model'];
export const LIMITS = {
  nick: 12, title: 40, body: 4000, comment: 500, review: 500, reply: 500, device: 30, reason: 200,
  picture: 900_000, thumb: 60_000, brush: 64_000, model: 4_000_000,
  /** 찾는 말의 글자 수와 낱말 수 */
  find: 40, words: 5,
  /** 한 사람이 하루에 할 수 있는 수 */
  day: { post: 10, model: 3, comment: 100, review: 10, like: 500, report: 30, rename: 5 },
  /** 한 인터넷 주소에서 하루에 만들 수 있는 닉네임 */
  joins: 5,
  /** 이만큼 신고가 쌓이면 운영자가 볼 때까지 숨긴다 */
  reports: 3,
  /** 무료 저장 공간은 5GB다. 다 차기 전에 새 글을 막는다 */
  total: 4_300_000_000,
};
const PAGE = 24;
const REVIEWS = 10;
const BUCKET = 500;
const MODEL_BUCKET = 200;
/** SQLite의 한 칸에는 2MB까지 들어간다. 모델은 잘라서 넣는다 */
const PART = 1_500_000;
const DAY = 864e5;

/** 글의 상태 */
const SHOWN = 0, REPORTED = 1, SENDING = 2;

const NO_STORE = { headers: { 'cache-control': 'no-store' } };

/** 앱에 그대로 보여 줄 말이 있는 실패 */
class Refusal extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

const hash = async (text) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)))].map((b) => b.toString(16).padStart(2, '0')).join('');
const today = (now) => Math.floor((now + 9 * 3600e3) / DAY);

/** 보이지 않거나 글의 방향을 뒤집는 글자를 없애고 다듬는다. */
function clean(text, max, lines = false) {
  let s = String(text ?? '').normalize('NFC').replace(/\r\n?/g, '\n').replace(/[\p{Cc}\p{Cf}\p{Co}\p{Cn}]/gu, (c) => (c === '\n' || c === '\u200d' ? c : c === '\t' ? ' ' : ''));
  s = lines ? s.replace(/[^\S\n]+\n/g, '\n').replace(/\n{4,}/g, '\n\n\n') : s.replace(/\s+/g, ' ');
  return [...s.trim()].slice(0, max).join('');
}

/** 그림이 정말 WebP나 JPEG인지 본다. 다른 것은 받지 않는다. */
function imageType(b) {
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  const word = (at) => String.fromCharCode(...b.subarray(at, at + 4));
  return b.length > 16 && word(0) === 'RIFF' && word(8) === 'WEBP' ? 'image/webp' : null;
}

async function pictureOf(form, name, max) {
  const file = form.get(name);
  if (!file || typeof file === 'string') return null;
  if (file.size > max) throw new Refusal('그림이 너무 커요.', 413);
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (!imageType(bytes)) throw new Refusal('올릴 수 없는 그림이에요.');
  return bytes;
}

/** 앱이 만든 3D 모델 묶음(ZIP)인지 본다. 안에 든 것은 받는 앱이 살핀다. */
async function modelOf(form) {
  const file = form.get('model');
  if (!file || typeof file === 'string') throw new Refusal('3D 모델을 골라 주세요.');
  if (file.size > LIMITS.model) throw new Refusal('3D 모델이 너무 커요.', 413);
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (bytes.length < 22 || bytes[0] !== 0x50 || bytes[1] !== 0x4b || bytes[2] !== 3 || bytes[3] !== 4) throw new Refusal('올릴 수 없는 3D 모델이에요.');
  return bytes;
}

/** worker.js가 /community/ 로 오는 요청을 넘긴다. origins에 없는 웹페이지는 글을 쓰지 못한다. */
export async function community(request, env, origins) {
  const origin = request.headers.get('Origin') ?? '';
  const allowed = origins.has(origin);
  const headers = { 'x-content-type-options': 'nosniff', vary: 'Origin', ...(allowed && { 'access-control-allow-origin': origin }) };
  const { pathname } = new URL(request.url);
  const picture = request.method === 'GET' && /^\/community\/picture\/(\d{1,12})$/.exec(pathname)?.[1];
  let response;
  try {
    // 그림은 <img>가 부르므로 어디서 왔는지 적혀 있지 않다.
    if (picture) response = await bucket(env, Number(picture)).fetch(`https://pictures/${picture}`);
    else if (request.method === 'POST' && !allowed) response = new Response('Forbidden', { status: 403 });
    else response = await env.COMMUNITY.get(env.COMMUNITY.idFromName('all')).fetch(request);
  } catch (e) {
    // 하루 한도를 넘겼거나 서버가 바쁘다.
    console.error(e);
    response = Response.json({ error: '지금은 커뮤니티를 쓰는 사람이 너무 많아요. 잠시 뒤에 다시 해 주세요.' }, { status: 503 });
  }
  const answer = new Response(response.body, response);
  for (const [k, v] of Object.entries(headers)) answer.headers.set(k, v);
  return answer;
}

const bucket = (env, id) => env.PICTURES.get(env.PICTURES.idFromName(`p${Math.floor(id / BUCKET)}`));
const modelBucket = (env, id) => env.PICTURES.get(env.PICTURES.idFromName(`m${Math.floor(id / MODEL_BUCKET)}`));

/** 큰 그림과 3D 모델을 넣어 두는 곳. 주소가 model/번호면 모델이다 */
export class Pictures {
  constructor(ctx) {
    this.sql = ctx.storage.sql;
    this.sql.exec('CREATE TABLE IF NOT EXISTS picture (id INTEGER PRIMARY KEY, data BLOB NOT NULL)');
    this.sql.exec('CREATE TABLE IF NOT EXISTS part (id INTEGER, n INTEGER, data BLOB NOT NULL, PRIMARY KEY (id, n))');
  }

  async fetch(request) {
    const { pathname } = new URL(request.url);
    if (pathname.startsWith('/model/')) return this.model(request, Number(pathname.slice(7)));
    const id = Number(pathname.slice(1));
    if (request.method === 'PUT') {
      this.sql.exec('INSERT OR REPLACE INTO picture VALUES (?, ?)', id, await request.arrayBuffer());
      return new Response(null, { status: 204 });
    }
    if (request.method === 'DELETE') {
      this.sql.exec('DELETE FROM picture WHERE id = ?', id);
      return new Response(null, { status: 204 });
    }
    const [row] = this.sql.exec('SELECT data FROM picture WHERE id = ?', id).toArray();
    if (!row) return new Response('없는 그림이에요.', { status: 404 });
    const data = new Uint8Array(row.data);
    // 지운 그림이 오래 남지 않게 하루만 기억하게 한다. 그림 주소를 바로 열어도 그림일 뿐이게 막아 둔다.
    return new Response(data, { headers: { 'content-type': imageType(data), 'cache-control': 'public, max-age=86400', 'content-security-policy': "default-src 'none'; sandbox" } });
  }

  async model(request, id) {
    if (request.method !== 'GET') this.sql.exec('DELETE FROM part WHERE id = ?', id);
    if (request.method === 'PUT') {
      const data = await request.arrayBuffer();
      for (let n = 0; n * PART < data.byteLength; n++) this.sql.exec('INSERT INTO part VALUES (?, ?, ?)', id, n, data.slice(n * PART, (n + 1) * PART));
    }
    if (request.method !== 'GET') return new Response(null, { status: 204 });
    const parts = this.sql.exec('SELECT data FROM part WHERE id = ? ORDER BY n', id).toArray();
    return parts.length ? new Response(new Blob(parts.map((p) => p.data))) : new Response(null, { status: 404 });
  }
}

export class Community {
  constructor(ctx, env) {
    this.env = env;
    this.sql = ctx.storage.sql;
    this.now = () => Date.now();
    for (const s of [
      `CREATE TABLE IF NOT EXISTS person (id INTEGER PRIMARY KEY AUTOINCREMENT, nick TEXT NOT NULL UNIQUE COLLATE NOCASE, code TEXT NOT NULL UNIQUE, created INTEGER NOT NULL, banned INTEGER NOT NULL DEFAULT 0)`,
      `CREATE TABLE IF NOT EXISTS post (id INTEGER PRIMARY KEY AUTOINCREMENT, kind TEXT NOT NULL, person INTEGER NOT NULL, title TEXT NOT NULL, body TEXT NOT NULL, created INTEGER NOT NULL,
        state INTEGER NOT NULL DEFAULT 0, checked INTEGER NOT NULL DEFAULT 0, reports INTEGER NOT NULL DEFAULT 0, likes INTEGER NOT NULL DEFAULT 0, comments INTEGER NOT NULL DEFAULT 0, saves INTEGER NOT NULL DEFAULT 0,
        w INTEGER NOT NULL DEFAULT 0, h INTEGER NOT NULL DEFAULT 0, size INTEGER NOT NULL DEFAULT 0, brush TEXT, thumb BLOB)`,
      'CREATE INDEX IF NOT EXISTS post_new ON post (kind, id)',
      'CREATE INDEX IF NOT EXISTS post_hot ON post (kind, likes, id)',
      'CREATE INDEX IF NOT EXISTS post_person ON post (person, id)',
      `CREATE TABLE IF NOT EXISTS comment (id INTEGER PRIMARY KEY AUTOINCREMENT, post INTEGER NOT NULL, person INTEGER NOT NULL, body TEXT NOT NULL, created INTEGER NOT NULL,
        state INTEGER NOT NULL DEFAULT 0, checked INTEGER NOT NULL DEFAULT 0, reports INTEGER NOT NULL DEFAULT 0)`,
      'CREATE INDEX IF NOT EXISTS comment_post ON comment (post, id)',
      'CREATE INDEX IF NOT EXISTS comment_person ON comment (person)',
      // 후기는 한 사람이 하나만 남긴다
      `CREATE TABLE IF NOT EXISTS review (id INTEGER PRIMARY KEY AUTOINCREMENT, person INTEGER NOT NULL UNIQUE, stars INTEGER NOT NULL, body TEXT NOT NULL, device TEXT NOT NULL, created INTEGER NOT NULL,
        state INTEGER NOT NULL DEFAULT 0, checked INTEGER NOT NULL DEFAULT 0, reports INTEGER NOT NULL DEFAULT 0)`,
      // 후기에 단 운영자의 답글
      'CREATE TABLE IF NOT EXISTS reply (review INTEGER PRIMARY KEY, body TEXT NOT NULL, created INTEGER NOT NULL)',
      'CREATE TABLE IF NOT EXISTS likes (person INTEGER, post INTEGER, PRIMARY KEY (person, post)) WITHOUT ROWID',
      // what: 'post', 'comment', 'review'
      'CREATE TABLE IF NOT EXISTS report (what TEXT, id INTEGER, person INTEGER, reason TEXT, created INTEGER, PRIMARY KEY (what, id, person)) WITHOUT ROWID',
      // 하루 동안만 남기는 셈. who는 사람 번호이거나, 그날만 쓰는 값으로 만든 인터넷 주소의 해시
      'CREATE TABLE IF NOT EXISTS used (day INTEGER, who TEXT, act TEXT, n INTEGER, PRIMARY KEY (day, who, act)) WITHOUT ROWID',
      'CREATE TABLE IF NOT EXISTS note (key TEXT PRIMARY KEY, value) WITHOUT ROWID',
    ]) this.sql.exec(s);
    this.sql.exec("INSERT INTO person (id, nick, code, created) VALUES (?, 'Draw Studio', ?, ?) ON CONFLICT (id) DO UPDATE SET code = excluded.code WHERE code <> excluded.code", ADMIN, ADMIN_HASH, this.now());
  }

  rows(query, ...values) {
    return this.sql.exec(query, ...values).toArray();
  }
  row(query, ...values) {
    return this.rows(query, ...values)[0];
  }

  async fetch(request) {
    const url = new URL(request.url);
    const [, , what, id] = url.pathname.split('/');
    try {
      if (request.method === 'GET') {
        if (what === 'list') return this.list(url.searchParams);
        if (what === 'post') return Response.json(this.post(Number(id)), NO_STORE);
        if (what === 'reviews') return Response.json(this.reviews(Number(url.searchParams.get('before'))), NO_STORE);
        if (what === 'brush') return this.brush(Number(id));
        if (what === 'model') return await this.model(Number(id));
      } else if (request.method === 'POST') {
        if (what === 'write') return Response.json(await this.write(await request.formData()), NO_STORE);
        if (what === 'do') return await this.act(JSON.parse(await request.text()), request.headers.get('CF-Connecting-IP') ?? '');
      }
      return new Response('Not found', { status: 404 });
    } catch (e) {
      if (e instanceof Refusal) return Response.json({ error: e.message }, { status: e.status });
      console.error(e);
      return Response.json({ error: null }, { status: 500 });
    }
  }

  // ── 읽기 ─────────────────────────────────────────

  list(params, viewer = null) {
    const kind = params.get('kind');
    const by = Number(params.get('by')) || null;
    if (!by && !KINDS.includes(kind)) throw new Refusal('없는 게시판이에요.', 404);
    const hot = !by && params.get('sort') === 'hot';
    const [likes, id] = (params.get('before') ?? '').split('.').map(Number);
    const where = [by ? 'person = ?' : 'kind = ?'];
    const values = [by ?? kind];
    // 3D 모델이 생기기 전의 앱(0.1.23까지)은 모르는 종류가 목록에 섞이면 멈춘다. 새 앱만 all을 보낸다.
    if (by && !params.get('all')) where.push("kind <> 'model'");
    const q = clean(params.get('q'), LIMITS.find);
    for (const word of q.split(' ').filter(Boolean).slice(0, LIMITS.words)) {
      where.push("(title LIKE ? ESCAPE '\\' OR body LIKE ? ESCAPE '\\' OR nick LIKE ? ESCAPE '\\')");
      values.push(...Array(3).fill(`%${word.replace(/[\\%_]/g, '\\$&')}%`));
    }
    // 숨긴 글은 쓴 사람과 운영자에게만 보인다.
    if (viewer?.id === by || viewer?.id === ADMIN) where.push(`state <> ${SENDING}`);
    else where.push(`state = ${SHOWN}`);
    if (id > 0) {
      where.push(hot ? '(likes, post.id) < (?, ?)' : 'post.id < ?');
      values.push(...(hot ? [likes || 0, id] : [id]));
    }
    const found = this.rows(
      `SELECT post.*, nick FROM post JOIN person ON person.id = post.person WHERE ${where.join(' AND ')} ORDER BY ${hot ? 'likes DESC, post.id DESC' : 'post.id DESC'} LIMIT ${PAGE + 1}`,
      ...values,
    );
    const page = found.slice(0, PAGE);
    const last = page.at(-1);
    return packed(page, { next: found.length > PAGE ? `${last.likes}.${last.id}` : null, ...(q && { q }) });
  }

  post(id, viewer = null) {
    const row = this.row('SELECT post.*, nick FROM post JOIN person ON person.id = post.person WHERE post.id = ?', id);
    const mine = viewer && (viewer.id === row?.person || viewer.id === ADMIN);
    if (!row || row.state === SENDING || (row.state !== SHOWN && !mine)) throw new Refusal('지워졌거나 볼 수 없는 글이에요.', 404);
    const comments = this.rows('SELECT comment.*, nick FROM comment JOIN person ON person.id = comment.person WHERE post = ? ORDER BY comment.id LIMIT 500', id).filter((c) => c.state === SHOWN || (viewer && (viewer.id === c.person || viewer.id === ADMIN)));
    return {
      ...open(row),
      body: row.body,
      talk: comments.map((c) => ({ id: c.id, person: c.person, nick: c.nick, body: c.body, created: c.created, ...(c.state !== SHOWN && { hidden: true }) })),
    };
  }

  /** 새것부터 열 개씩. 별점의 평균과 수는 첫 쪽에만 붙인다. */
  reviews(before = 0) {
    const found = this.rows(`SELECT review.*, nick, reply.body AS reply, reply.created AS replied FROM review JOIN person ON person.id = review.person LEFT JOIN reply ON reply.review = review.id WHERE state = 0 ${before > 0 ? 'AND review.id < ?' : ''} ORDER BY review.id DESC LIMIT ${REVIEWS + 1}`, ...(before > 0 ? [before] : []));
    const page = found.slice(0, REVIEWS);
    return {
      reviews: page.map(({ id, person, nick, stars, body, device, created, reply, replied }) => ({ id, person, nick, stars, body, device, created, ...(reply && { reply: { body: reply, created: replied } }) })),
      next: found.length > REVIEWS ? page.at(-1).id : null,
      ...(!(before > 0) && this.row('SELECT count(*) AS count, avg(stars) AS average FROM review WHERE state = 0')),
    };
  }

  brush(id) {
    const row = this.row('SELECT brush FROM post WHERE id = ? AND state = 0', id);
    if (!row?.brush) throw new Refusal('지워졌거나 볼 수 없는 브러시예요.', 404);
    this.sql.exec('UPDATE post SET saves = saves + 1 WHERE id = ?', id);
    return new Response(row.brush, { headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
  }

  async model(id) {
    const row = this.row("SELECT id FROM post WHERE id = ? AND kind = 'model' AND state = 0", id);
    const found = row && (await modelBucket(this.env, id).fetch(`https://pictures/model/${id}`));
    if (!found?.ok) throw new Refusal('지워졌거나 볼 수 없는 3D 모델이에요.', 404);
    this.sql.exec('UPDATE post SET saves = saves + 1 WHERE id = ?', id);
    return new Response(found.body, { headers: { 'content-type': 'application/zip', 'cache-control': 'no-store', 'content-security-policy': "default-src 'none'; sandbox" } });
  }

  // ── 쓰기 ─────────────────────────────────────────

  async who(code) {
    const key = readCode(code);
    const person = key && this.row('SELECT * FROM person WHERE code = ?', key.length === 25 ? await hash(`draw-studio-community:${key}`) : '');
    if (!person) throw new Refusal('닉네임을 먼저 정해 주세요.', 401);
    return person;
  }

  /** 글이나 댓글을 쓸 수 있는 사람인지 */
  writer(person) {
    if (person.banned) throw new Refusal('이용 규칙을 어겨 글을 쓸 수 없게 된 닉네임이에요.', 403);
    return person;
  }

  /** 오늘이 며칠인지. 날이 바뀌면 어제의 셈을 지우고 주소를 섞는 값도 새로 만든다. */
  day() {
    const day = today(this.now());
    if (this.row("SELECT value FROM note WHERE key = 'day'")?.value !== day) {
      this.sql.exec('DELETE FROM used WHERE day < ?', day);
      this.sql.exec("INSERT OR REPLACE INTO note VALUES ('day', ?), ('salt', ?)", day, crypto.randomUUID());
    }
    return day;
  }
  /** 인터넷 주소를 그날만 알아볼 수 있는 값으로 바꾼다. */
  async place(ip) {
    this.day();
    return hash(this.row("SELECT value FROM note WHERE key = 'salt'").value + ip);
  }

  /** 오늘 몇 번째인지 */
  tally(who, act) {
    return this.row('INSERT INTO used VALUES (?, ?, ?, 1) ON CONFLICT DO UPDATE SET n = n + 1 RETURNING n', this.day(), who, act).n;
  }
  count(who, act, max, message) {
    if (this.tally(who, act) > max) throw new Refusal(message, 429);
  }
  often(person, act) {
    if (person.id !== ADMIN) this.count(String(person.id), act, LIMITS.day[act], '오늘은 여기까지 할 수 있어요. 내일 다시 해 주세요.');
  }

  async write(form) {
    const person = this.writer(await this.who(form.get('code')));
    const kind = form.get('kind');
    if (!KINDS.includes(kind)) throw new Refusal('없는 게시판이에요.');
    const title = clean(form.get('title'), LIMITS.title);
    const body = clean(form.get('body'), LIMITS.body, true);
    if (!title) throw new Refusal('제목을 적어 주세요.');
    const picture = kind === 'brush' ? null : await pictureOf(form, 'picture', LIMITS.picture);
    const thumb = await pictureOf(form, 'thumb', LIMITS.thumb);
    if ((kind === 'art' || kind === 'model') && !picture) throw new Refusal('그림을 골라 주세요.');
    if (kind === 'tip' && !body) throw new Refusal('내용을 적어 주세요.');
    if (picture && !thumb) throw new Refusal('올릴 수 없는 그림이에요.');
    const brush = kind === 'brush' ? readBrush(form.get('brush')) : null;
    const model = kind === 'model' ? await modelOf(form) : null;
    const size = (picture?.length ?? 0) + (thumb?.length ?? 0) + (brush?.length ?? 0) + (model?.length ?? 0) + body.length * 3;
    if ((this.row("SELECT value FROM note WHERE key = 'total'")?.value ?? 0) + size > LIMITS.total) throw new Refusal('커뮤니티의 저장 공간이 가득 찼어요. 운영자가 자리를 만들 때까지 기다려 주세요.', 507);
    if (model) this.often(person, 'model');
    this.often(person, 'post');
    // 예전에 올리다 끊긴 것을 치운다.
    for (const left of this.rows('SELECT * FROM post WHERE person = ? AND state = ? AND created < ?', person.id, SENDING, this.now() - 3600e3)) await this.erase(left);
    const px = (name) => Math.max(0, Math.min(20_000, Math.round(Number(form.get(name))) || 0));
    const { id } = this.row(
      'INSERT INTO post (kind, person, title, body, created, state, w, h, size, brush, thumb) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id',
      kind, person.id, title, body, this.now(), picture ? SENDING : SHOWN, picture ? px('w') : 0, picture ? px('h') : 0, size, brush, thumb && thumb.buffer,
    );
    this.grow(size);
    if (picture) {
      try {
        const put = await bucket(this.env, id).fetch(`https://pictures/${id}`, { method: 'PUT', body: picture });
        if (!put.ok) throw new Error(`그림을 넣지 못함: ${put.status}`);
        if (model) {
          const kept = await modelBucket(this.env, id).fetch(`https://pictures/model/${id}`, { method: 'PUT', body: model });
          if (!kept.ok) throw new Error(`모델을 넣지 못함: ${kept.status}`);
        }
      } catch (e) {
        await this.erase(this.row('SELECT * FROM post WHERE id = ?', id)).catch(console.error);
        throw e;
      }
      this.sql.exec('UPDATE post SET state = ? WHERE id = ? AND state = ?', SHOWN, id, SENDING);
    }
    return { id };
  }

  grow(size) {
    this.sql.exec("INSERT INTO note VALUES ('total', max(0, ?)) ON CONFLICT DO UPDATE SET value = max(0, value + ?)", size, size);
  }

  /** 글과 거기 딸린 것을 모두 지운다. 그림과 모델을 먼저 지워, 주인 없는 그림이 남지 않게 한다. */
  async erase(post) {
    if (!post) return;
    if (post.w || post.state === SENDING) await bucket(this.env, post.id).fetch(`https://pictures/${post.id}`, { method: 'DELETE' });
    if (post.kind === 'model') await modelBucket(this.env, post.id).fetch(`https://pictures/model/${post.id}`, { method: 'DELETE' });
    for (const { id } of this.rows('SELECT id FROM comment WHERE post = ?', post.id)) this.sql.exec("DELETE FROM report WHERE what = 'comment' AND id = ?", id);
    this.sql.exec('DELETE FROM comment WHERE post = ?', post.id);
    this.sql.exec("DELETE FROM report WHERE what = 'post' AND id = ?", post.id);
    this.sql.exec('DELETE FROM likes WHERE post = ?', post.id);
    if (this.row('DELETE FROM post WHERE id = ? RETURNING id', post.id)) this.grow(-post.size);
  }

  /** 보이는 댓글의 수를 다시 센다. */
  recount(post) {
    this.sql.exec('UPDATE post SET comments = (SELECT count(*) FROM comment WHERE post = ?1 AND state = 0) WHERE id = ?1', post);
  }

  target(what, id) {
    const row = ['post', 'comment', 'review'].includes(what) && this.row(`SELECT * FROM ${what} WHERE id = ?`, Number(id));
    if (!row) throw new Refusal('이미 지워졌어요.', 404);
    return row;
  }

  async act(ask, ip) {
    const { act } = ask;
    if (act === 'join') return Response.json(await this.join(ask, ip));
    const person = await this.who(ask.code);
    const me = { id: person.id, nick: person.nick, ...(person.id === ADMIN && { admin: true }), ...(person.banned && { banned: true }) };
    const done = (more) => Response.json({ ...more }, NO_STORE);

    if (act === 'me') return done({ ...me, ...(me.admin && this.state()) });
    if (act === 'mine') return this.list(new URLSearchParams({ by: String(person.id), before: String(ask.before ?? ''), ...(ask.all && { all: '1' }) }), person);
    if (act === 'post') return done({ ...this.post(Number(ask.id), person), liked: !!this.row('SELECT 1 FROM likes WHERE person = ? AND post = ?', person.id, Number(ask.id)) });
    if (act === 'rename') {
      const nick = this.nick(ask.nick, person);
      this.writer(person);
      this.often(person, 'rename');
      this.sql.exec('UPDATE person SET nick = ? WHERE id = ?', nick, person.id);
      return done({ ...me, nick });
    }
    if (act === 'like') {
      const id = Number(ask.id);
      if (!this.row('SELECT 1 FROM post WHERE id = ? AND state = 0', id)) throw new Refusal('지워졌거나 볼 수 없는 글이에요.', 404);
      this.writer(person);
      this.often(person, 'like');
      const changed = ask.on ? this.row('INSERT OR IGNORE INTO likes VALUES (?, ?) RETURNING post', person.id, id) : this.row('DELETE FROM likes WHERE person = ? AND post = ? RETURNING post', person.id, id);
      if (changed) this.sql.exec('UPDATE post SET likes = max(0, likes + ?) WHERE id = ?', ask.on ? 1 : -1, id);
      return done({ likes: this.row('SELECT likes FROM post WHERE id = ?', id).likes });
    }
    if (act === 'comment') {
      this.writer(person);
      const body = clean(ask.body, LIMITS.comment, true);
      if (!body) throw new Refusal('댓글을 적어 주세요.');
      const post = Number(ask.id);
      if (!this.row('SELECT 1 FROM post WHERE id = ? AND state = 0', post)) throw new Refusal('지워졌거나 볼 수 없는 글이에요.', 404);
      this.often(person, 'comment');
      this.sql.exec('INSERT INTO comment (post, person, body, created) VALUES (?, ?, ?, ?)', post, person.id, body, this.now());
      this.recount(post);
      return done(this.post(post, person));
    }
    if (act === 'review') {
      this.writer(person);
      const stars = Number(ask.stars);
      const body = clean(ask.body, LIMITS.review, true);
      if (!Number.isInteger(stars) || stars < 1 || stars > 5) throw new Refusal('별점을 골라 주세요.');
      if (!body) throw new Refusal('후기를 적어 주세요.');
      this.often(person, 'review');
      // 다시 쓰면 고친다. 숨겨진 것은 고쳐도 숨겨진 채이고, 운영자가 괜찮다고 한 것도 고치면 다시 신고를 받는다.
      this.sql.exec(
        `INSERT INTO review (person, stars, body, device, created) VALUES (?, ?, ?, ?, ?)
        ON CONFLICT (person) DO UPDATE SET stars = excluded.stars, body = excluded.body, device = excluded.device, checked = 0`,
        person.id, stars, body, clean(ask.device, LIMITS.device), this.now(),
      );
      return done({ ...this.reviews(), hidden: this.row('SELECT state FROM review WHERE person = ?', person.id).state !== SHOWN });
    }
    if (act === 'myreview') {
      const row = this.row('SELECT id, stars, body, device, state FROM review WHERE person = ?', person.id);
      return done({ review: row ? { id: row.id, stars: row.stars, body: row.body, device: row.device, ...(row.state !== SHOWN && { hidden: true }) } : null });
    }
    if (act === 'remove') {
      const row = this.target(ask.what, ask.id);
      if (row.person !== person.id && !me.admin) throw new Refusal('내가 쓴 것만 지울 수 있어요.', 403);
      if (ask.what === 'post') await this.erase(row);
      else {
        this.sql.exec('DELETE FROM report WHERE what = ? AND id = ?', ask.what, row.id);
        this.sql.exec(`DELETE FROM ${ask.what} WHERE id = ?`, row.id);
        if (ask.what === 'comment') this.recount(row.post);
        if (ask.what === 'review') this.sql.exec('DELETE FROM reply WHERE review = ?', row.id);
      }
      return done();
    }
    if (act === 'report') {
      const row = this.target(ask.what, ask.id);
      this.writer(person);
      this.often(person, 'report');
      const fresh = this.row('INSERT OR IGNORE INTO report VALUES (?, ?, ?, ?, ?) RETURNING id', ask.what, row.id, person.id, clean(ask.reason, LIMITS.reason), this.now());
      // 닉네임을 여러 개 만들어 남의 글을 혼자 숨기지 못하게, 한 인터넷 주소에서는 하루에 한 번만 센다. 운영자에게는 모두 보인다.
      if (fresh && this.tally(await this.place(ip), `report ${ask.what} ${row.id}`) === 1) {
        // 운영자가 괜찮다고 한 것은 신고가 더 와도 저절로 숨기지 않는다.
        this.sql.exec(`UPDATE ${ask.what} SET reports = reports + 1, state = CASE WHEN checked = 0 AND state = 0 AND reports + 1 >= ? THEN ${REPORTED} ELSE state END WHERE id = ?`, LIMITS.reports, row.id);
        if (ask.what === 'comment') this.recount(row.post);
      }
      return done();
    }
    if (act === 'leave') {
      if (me.admin) throw new Refusal('운영자는 탈퇴할 수 없어요.');
      await this.eraseAll(person.id);
      // 막힌 사람은 기록을 남겨, 같은 코드로 다시 쓰지 못하게 한다.
      if (!person.banned) this.sql.exec('DELETE FROM person WHERE id = ?', person.id);
      return done();
    }

    if (!me.admin) throw new Refusal('없는 기능이에요.', 404);
    if (act === 'desk') return done(this.desk());
    if (act === 'reply') {
      const { id } = this.target('review', ask.id);
      const body = clean(ask.body, LIMITS.reply, true);
      if (!body) {
        this.sql.exec('DELETE FROM reply WHERE review = ?', id);
        return done({ reply: null });
      }
      // 고쳐도 처음 단 날짜는 그대로다.
      return done({ reply: this.row('INSERT INTO reply VALUES (?, ?, ?) ON CONFLICT (review) DO UPDATE SET body = excluded.body RETURNING body, created', id, body, this.now()) });
    }
    if (act === 'pass' || act === 'hide') {
      const row = this.target(ask.what, ask.id);
      this.sql.exec(`UPDATE ${ask.what} SET state = ?, checked = ?, reports = CASE WHEN ? THEN 0 ELSE reports END WHERE id = ?`, act === 'pass' ? SHOWN : REPORTED, act === 'pass' ? 1 : 0, act === 'pass' ? 1 : 0, row.id);
      if (act === 'pass') this.sql.exec('DELETE FROM report WHERE what = ? AND id = ?', ask.what, row.id);
      if (ask.what === 'comment') this.recount(row.post);
      return done();
    }
    if (act === 'ban') {
      const id = Number(ask.id);
      if (id === ADMIN) throw new Refusal('운영자는 막을 수 없어요.');
      this.sql.exec('UPDATE person SET banned = ? WHERE id = ?', ask.on ? 1 : 0, id);
      if (ask.on) await this.eraseAll(id);
      return done();
    }
    throw new Refusal('없는 기능이에요.', 404);
  }

  async eraseAll(person) {
    for (const post of this.rows('SELECT id, kind, w, state, size FROM post WHERE person = ?', person)) await this.erase(post);
    for (const { id, post } of this.rows('SELECT id, post FROM comment WHERE person = ?', person)) {
      this.sql.exec("DELETE FROM report WHERE what = 'comment' AND id = ?", id);
      this.sql.exec('DELETE FROM comment WHERE id = ?', id);
      this.recount(post);
    }
    for (const { id } of this.rows('DELETE FROM review WHERE person = ? RETURNING id', person)) {
      this.sql.exec("DELETE FROM report WHERE what = 'review' AND id = ?", id);
      this.sql.exec('DELETE FROM reply WHERE review = ?', id);
    }
    for (const { post } of this.rows('SELECT post FROM likes WHERE person = ?', person)) this.sql.exec('UPDATE post SET likes = max(0, likes - 1) WHERE id = ?', post);
    this.sql.exec('DELETE FROM likes WHERE person = ?', person);
    this.sql.exec('DELETE FROM report WHERE person = ?', person);
  }

  nick(text, person = null) {
    const nick = clean(text, LIMITS.nick + 1);
    const length = [...nick].length;
    if (length < 2 || length > LIMITS.nick || !/^[\p{L}\p{N}_ -]+$/u.test(nick) || !/[\p{L}\p{N}]/u.test(nick)) throw new Refusal(`닉네임은 한글, 영어, 숫자로 2~${LIMITS.nick}자까지 쓸 수 있어요.`);
    if (person?.id !== ADMIN && /운영자|관리자|admin|drawstudio|드로스튜디오/i.test(nick.replace(/[\s_-]/g, ''))) throw new Refusal('운영자로 헷갈릴 수 있는 닉네임은 쓸 수 없어요.');
    const same = this.row('SELECT id FROM person WHERE nick = ?', nick);
    if (same && same.id !== person?.id) throw new Refusal('다른 사람이 쓰고 있는 닉네임이에요.', 409);
    return nick;
  }

  async join({ code, nick, agree }, ip) {
    if (agree !== true) throw new Refusal('이용 규칙에 동의해 주세요.');
    const key = readCode(code);
    if (key?.length !== 25) throw new Refusal('앱을 다시 열고 해 주세요.');
    const name = this.nick(nick);
    this.count('all', 'join', 2000, '오늘은 새로 들어온 사람이 너무 많아요. 내일 다시 해 주세요.');
    this.count(await this.place(ip), 'join', LIMITS.joins, '오늘은 닉네임을 더 만들 수 없어요. 내일 다시 해 주세요.');
    const codeHash = await hash(`draw-studio-community:${key}`);
    if (this.row('SELECT 1 FROM person WHERE code = ?', codeHash)) throw new Refusal('이미 닉네임이 있어요.', 409);
    this.nick(nick); // 해시를 만드는 사이에 다른 사람이 가져갔을 수 있다
    const { id } = this.row('INSERT INTO person (nick, code, created) VALUES (?, ?, ?) RETURNING id', name, codeHash, this.now());
    return { id, nick: name };
  }

  // ── 운영자 ─────────────────────────────────────────

  state() {
    const waiting = this.row('SELECT (SELECT count(*) FROM post WHERE reports > 0 OR state = 1) + (SELECT count(*) FROM comment WHERE reports > 0 OR state = 1) + (SELECT count(*) FROM review WHERE reports > 0 OR state = 1) AS n').n;
    return { waiting };
  }

  desk() {
    const reasons = (what, id) => this.rows('SELECT reason FROM report WHERE what = ? AND id = ? LIMIT 20', what, id).map((r) => r.reason).filter(Boolean);
    const posts = this.rows('SELECT post.id, kind, title, body, person, nick, state, reports, post.created FROM post JOIN person ON person.id = post.person WHERE reports > 0 OR state = 1 ORDER BY reports DESC, post.id DESC LIMIT 100');
    const comments = this.rows('SELECT comment.id, post, body, person, nick, state, reports, comment.created FROM comment JOIN person ON person.id = comment.person WHERE reports > 0 OR state = 1 ORDER BY reports DESC, comment.id DESC LIMIT 100');
    const reviews = this.rows('SELECT review.id, body, person, nick, state, reports, review.created FROM review JOIN person ON person.id = review.person WHERE reports > 0 OR state = 1 ORDER BY reports DESC, review.id DESC LIMIT 100');
    const line = (what) => ({ state, body, ...r }) => ({ what, ...r, body: body.slice(0, 200), hidden: state === REPORTED, reasons: reasons(what, r.id) });
    return {
      items: [...posts.map(line('post')), ...comments.map(line('comment')), ...reviews.map(line('review'))],
      banned: this.rows('SELECT id, nick FROM person WHERE banned = 1 ORDER BY id DESC LIMIT 200'),
      people: this.row('SELECT count(*) AS n FROM person').n,
      posts: this.row('SELECT count(*) AS n FROM post').n,
      total: this.row("SELECT value FROM note WHERE key = 'total'")?.value ?? 0,
      room: LIMITS.total,
    };
  }
}

/** 사람이 옮겨 적은 코드도 읽는다. 헷갈리는 글자(O, I, L)는 숫자로 본다. */
function readCode(code) {
  return typeof code === 'string' ? code.toUpperCase().replace(/[^0-9A-Z]/g, '').replace(/O/g, '0').replace(/[IL]/g, '1') : null;
}

function readBrush(text) {
  if (typeof text !== 'string' || !text || text.length > LIMITS.brush) throw new Refusal('브러시를 골라 주세요.');
  try {
    const file = JSON.parse(text);
    if (file.format === 'draw-studio-brush' && file.brush && typeof file.brush === 'object') return text;
  } catch {
    // 아래에서 알린다.
  }
  throw new Refusal('올릴 수 없는 브러시예요.');
}

/** 목록에 보일 것만 고른다. */
const open = (r) => ({
  id: r.id, kind: r.kind, person: r.person, nick: r.nick, title: r.title, created: r.created, likes: r.likes, comments: r.comments, saves: r.saves, w: r.w, h: r.h,
  ...(r.kind === 'model' && { size: r.size }),
  ...(r.state !== SHOWN && { hidden: true }),
});

/** 글 목록과 작은 그림을 한 번에 보낸다. 그림마다 요청하면 무료 한도를 스무 배 넘게 쓴다. */
function packed(rows, more) {
  const thumbs = rows.map((r) => (r.thumb ? new Uint8Array(r.thumb) : null));
  const head = new TextEncoder().encode(JSON.stringify({ posts: rows.map((r, i) => ({ ...open(r), text: r.body.slice(0, 140), thumb: thumbs[i]?.length ?? 0 })), ...more }));
  const out = new Uint8Array(4 + head.length + thumbs.reduce((n, t) => n + (t?.length ?? 0), 0));
  new DataView(out.buffer).setUint32(0, head.length);
  out.set(head, 4);
  let at = 4 + head.length;
  for (const t of thumbs) if (t) (out.set(t, at), (at += t.length));
  return new Response(out, { headers: { 'content-type': 'application/octet-stream', 'cache-control': 'no-store' } });
}
