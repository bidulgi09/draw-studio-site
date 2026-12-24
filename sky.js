// 첫 화면의 하늘에 그려 보는 작은 붓. 빠르게 그을수록 가늘어진다.
const canvas = document.querySelector('#sky');
const hero = canvas.parentElement;
const hint = document.querySelector('#hint');
const wipe = document.querySelector('#wipe');
const ctx = canvas.getContext('2d');
let last = null;

function fit() {
  const k = Math.min(2, devicePixelRatio);
  const [w, h] = [Math.round(hero.clientWidth * k), Math.round(hero.clientHeight * k)];
  if (canvas.width === w && canvas.height === h) return;
  const old = canvas.width && document.createElement('canvas');
  if (old) {
    [old.width, old.height] = [canvas.width, canvas.height];
    old.getContext('2d').drawImage(canvas, 0, 0);
  }
  [canvas.width, canvas.height] = [w, h];
  if (old) ctx.drawImage(old, 0, 0);
  ctx.scale(k, k);
  ctx.lineCap = 'round';
  ctx.strokeStyle = '#fff1cf';
}
new ResizeObserver(fit).observe(hero);

const spot = (e) => {
  const r = canvas.getBoundingClientRect();
  return { x: e.clientX - r.left, y: e.clientY - r.top, t: e.timeStamp, size: 7 };
};
hero.addEventListener('pointerdown', (e) => {
  if (e.button || e.target.closest('a, button')) return;
  last = spot(e);
  hero.setPointerCapture(e.pointerId);
});
hero.addEventListener('pointermove', (e) => {
  if (!last) return;
  for (const c of e.getCoalescedEvents?.() ?? [e]) {
    const p = spot(c);
    const speed = Math.hypot(p.x - last.x, p.y - last.y) / Math.max(1, p.t - last.t);
    p.size = last.size + (Math.max(2, 9 - speed * 3) - last.size) * 0.2;
    ctx.lineWidth = p.size;
    ctx.beginPath();
    ctx.moveTo(last.x, last.y);
    ctx.lineTo(p.x, p.y);
    ctx.stroke();
    last = p;
  }
  hint.hidden = true;
  wipe.hidden = false;
});
for (const type of ['pointerup', 'pointercancel']) hero.addEventListener(type, () => (last = null));
wipe.addEventListener('click', () => {
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  wipe.hidden = true;
  hint.hidden = false;
});
