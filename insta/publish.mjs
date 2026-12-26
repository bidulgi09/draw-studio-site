// insta/publish.txt에 적힌 폴더를 인스타그램에 올린다. 열쇠(IG_TOKEN)는 GitHub Secrets에만 둔다.
// 폴더 안에 mp4가 있으면 릴스(cover.jpg는 표지), 없으면 jpg 1~10장을 이름 순서대로 올린다. 글은 caption.txt.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';

const API = process.env.IG_API ?? 'https://graph.instagram.com';
const SITE = process.env.SITE ?? 'https://bidulgi09.github.io/draw-studio-site';
const WAIT = Number(process.env.WAIT_MS ?? 5000);
const TRIES = 72;
const token = process.env.IG_TOKEN;
const sleep = () => new Promise((r) => setTimeout(r, WAIT));
const stop = (why) => {
  console.error(`오류: ${why}`);
  process.exit(1);
};

async function call(method, path, data = {}) {
  const body = new URLSearchParams({ ...data, access_token: token });
  const res = await fetch(method === 'GET' ? `${API}/${path}?${body}` : `${API}/${path}`, method === 'GET' ? {} : { method, body });
  const reply = await res.json().catch(() => ({}));
  if (reply.error?.code === 190) stop('인스타 열쇠가 틀렸거나 60일이 지났어요. IG_TOKEN을 새로 넣어 주세요.');
  if (!res.ok || reply.error) stop(`인스타가 거절했어요 (${reply.error?.code ?? res.status}): ${reply.error?.error_user_msg ?? reply.error?.message ?? ''}`);
  return reply;
}

/** 인스타는 공개된 주소에서 파일을 가져가므로, 사이트에 방금 올린 파일이 뜰 때까지 기다린다. */
async function publicUrl(file) {
  const url = `${SITE}/${file.split('/').map(encodeURIComponent).join('/')}`;
  for (let i = 0; i < TRIES; i++, await sleep()) {
    const res = await fetch(url, { method: 'HEAD', headers: { 'accept-encoding': 'identity' } }).catch(() => null);
    if (res?.ok && Number(res.headers.get('content-length')) === statSync(file).size) return url;
  }
  stop(`${url} 주소가 아직 열리지 않아요.`);
}

async function ready(id) {
  for (let i = 0; i < TRIES; i++, await sleep()) {
    const { status_code, status } = await call('GET', id, { fields: 'status_code,status' });
    if (status_code === 'FINISHED') return;
    if (status_code === 'ERROR' || status_code === 'EXPIRED') stop(`인스타가 파일을 처리하지 못했어요: ${status ?? status_code}`);
  }
  stop('인스타가 파일을 처리하는 데 너무 오래 걸려요.');
}

if (!token) stop('IG_TOKEN이 없어요. 저장소 Settings → Secrets에 넣어 주세요.');
const name = readFileSync('insta/publish.txt', 'utf8').trim();
if (!/^[\w-]+$/.test(name)) stop('insta/publish.txt에 폴더 이름을 적어 주세요.');
const folder = `insta/posts/${name}`;
if (!existsSync(folder)) stop(`${folder} 폴더가 없어요.`);
const files = readdirSync(folder).sort();
const caption = readFileSync(`${folder}/caption.txt`, 'utf8').trim();
const video = files.find((f) => f.endsWith('.mp4'));
const photos = files.filter((f) => f.endsWith('.jpg')).slice(0, 10);
if (!video && !photos.length) stop(`${folder}에 mp4나 jpg가 없어요.`);

const me = await call('GET', 'me', { fields: 'user_id,username' });
const recent = await call('GET', 'me/media', { fields: 'caption,permalink', limit: 25 });
const twin = recent.data?.find((m) => m.caption?.trim() === caption);
if (twin) stop(`같은 글이 이미 올라가 있어요: ${twin.permalink}`);

const add = (data) => call('POST', `${me.user_id}/media`, data).then((r) => r.id);
let post;
if (video) {
  const cover = files.includes('cover.jpg') ? { cover_url: await publicUrl(`${folder}/cover.jpg`) } : {};
  post = await add({ media_type: 'REELS', video_url: await publicUrl(`${folder}/${video}`), caption, share_to_feed: 'true', ...cover });
} else if (photos.length === 1) {
  post = await add({ image_url: await publicUrl(`${folder}/${photos[0]}`), caption });
} else {
  const children = [];
  for (const p of photos) children.push(await add({ image_url: await publicUrl(`${folder}/${p}`), is_carousel_item: 'true' }));
  for (const id of children) await ready(id);
  post = await add({ media_type: 'CAROUSEL', children: children.join(','), caption });
}
await ready(post);
const { id } = await call('POST', `${me.user_id}/media_publish`, { creation_id: post });
const { permalink } = await call('GET', id, { fields: 'permalink' });
console.log(`@${me.username}에 올렸어요: ${permalink}`);
