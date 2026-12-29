/**
 * 소개 페이지의 후기. 서버는 server/community.js다.
 * 웹앱(app/)과 주소가 같아서 커뮤니티의 닉네임을 같이 쓴다. 적어 두는 모양은 앱의 src/community/api.ts와 같아야 한다.
 */
(() => {
  const SERVER = 'https://draw-studio-room.bidulgi09.workers.dev/community/';
  const KEY = 'draw-studio.community';
  /** 서버가 정해 둔 운영자의 번호 */
  const ADMIN = 1;
  const FAILED = '연결하지 못했어요. 인터넷을 확인하고 잠시 뒤에 다시 해 주세요.';

  const $ = (query, from = document) => from.querySelector(query);
  const section = $('#reviews'), score = $('#score'), writeButton = $('#write'), said = $('#said'), form = $('#review'), list = $('#reviews ul'), more = $('#more'), dialog = $('#report');
  let next = null;

  let me = null;
  try {
    me = JSON.parse(localStorage.getItem(KEY));
  } catch {
    // 저장한 것을 읽을 수 없으면 닉네임을 새로 정한다.
  }

  async function call(path, body) {
    let response;
    try {
      // 머리말을 더하지 않는다. 더하면 브라우저가 미리 한 번 더 물어 무료 한도를 두 배로 쓴다.
      response = await fetch(SERVER + path, { ...(body && { method: 'POST', body: JSON.stringify(body) }), signal: AbortSignal.timeout(20_000) });
    } catch {
      throw new Error(FAILED);
    }
    const answer = await response.json().catch(() => ({}));
    if (!response.ok) throw Object.assign(new Error(answer.error || FAILED), { status: response.status });
    return answer;
  }
  const act = (name, more) => call('do', { code: me.code, act: name, ...more });

  /** 헷갈리는 글자(I, L, O, U)를 뺀 25자 */
  function newCode() {
    const letters = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
    return [...crypto.getRandomValues(new Uint8Array(25))].map((b) => letters[b & 31]).join('').replace(/.{5}(?=.)/g, '$&-');
  }

  /** 닉네임이 없는 사람에게만 닉네임 칸을 보여 준다. */
  function askNick(form) {
    $('.join', form).replaceChildren(...(me ? [] : [$('#join').content.cloneNode(true)]));
  }

  /** 닉네임이 없으면 먼저 정한다. */
  async function join(nick) {
    if (me) return;
    const code = newCode();
    const { id, nick: name } = await call('do', { code, act: 'join', nick, agree: true });
    me = { id, nick: name, code };
    try {
      localStorage.setItem(KEY, JSON.stringify(me));
    } catch {
      // 저장할 수 없는 브라우저에서는 이번에만 기억한다.
    }
  }

  /** 보내는 동안 다시 누르지 못하게 하고, 안 되면 이유를 폼 안에 보여 준다. */
  function onSend(form, send) {
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const fields = Object.fromEntries(new FormData(form));
      const box = $('fieldset', form), bad = $('.bad', form);
      box.disabled = true;
      bad.textContent = '';
      try {
        await join(fields.nick);
        await send(fields);
      } catch (error) {
        // 다른 기기에서 탈퇴한 닉네임이면 새로 정한다.
        if (error.status === 401) me = null;
        if (me || error.status === 401) askNick(form);
        bad.textContent = error.message;
      } finally {
        box.disabled = false;
      }
    });
  }

  function make(tag, text, props) {
    return Object.assign(document.createElement(tag), { textContent: text, type: tag === 'button' ? 'button' : undefined }, props);
  }

  /** 후기 하나. 남이 쓴 글이라 글자로만 넣는다. */
  function item(r) {
    const li = make('li', '');
    const stars = make('p', '★'.repeat(r.stars), { className: 'stars' });
    stars.append(make('span', '★'.repeat(5 - r.stars)));
    stars.setAttribute('role', 'img');
    stars.setAttribute('aria-label', `별 다섯 개 중 ${r.stars}개`);
    const by = make('p', '', { className: 'by' });
    by.append(make('b', r.nick), ...[r.device, new Date(r.created).toLocaleDateString('ko-KR', { dateStyle: 'long' })].filter(Boolean).map((t) => make('span', t)));
    if (r.person === me?.id || me?.id === ADMIN) {
      const remove = make('button', '지우기');
      remove.onclick = async () => {
        if (remove.textContent === '지우기') return void (remove.textContent = '한 번 더 누르면 지워요');
        remove.disabled = true;
        try {
          await act('remove', { what: 'review', id: r.id });
          show(await call('reviews'));
          said.textContent = '후기를 지웠어요.';
        } catch (e) {
          said.textContent = e.message;
          remove.disabled = false;
        }
      };
      by.append(remove);
    }
    if (r.person !== me?.id) {
      const report = make('button', '신고');
      report.setAttribute('aria-label', `${r.nick} 님의 후기 신고`);
      report.onclick = () => {
        dialog.dataset.id = r.id;
        $('form', dialog).reset();
        $('.bad', dialog).textContent = '';
        askNick(dialog);
        dialog.showModal();
      };
      by.append(report);
    }
    li.append(stars, make('p', r.body, { className: 'words' }), by);
    return li;
  }

  function show(page, add = false) {
    if (!add) {
      list.replaceChildren();
      score.textContent = page.count ? `별점 ${page.average.toFixed(1)} · 후기 ${page.count}개` : '아직 후기가 없어요. 첫 후기를 남겨 주세요!';
      writeButton.textContent = page.reviews.some((r) => r.person === me?.id) ? '내 후기 고치기' : '후기 남기기';
    }
    list.append(...page.reviews.map(item));
    next = page.next;
    more.hidden = !next;
  }

  function open(on) {
    form.hidden = !on;
    writeButton.hidden = on;
    if (on) ($('[name=stars]:checked', form) ?? $('[name=stars]', form)).focus();
    else writeButton.focus();
  }

  writeButton.onclick = async () => {
    said.textContent = '';
    writeButton.disabled = true;
    let mine = null;
    if (me) {
      try {
        mine = (await act('myreview')).review;
      } catch (e) {
        if (e.status === 401) me = null;
        else said.textContent = e.message;
      }
    }
    writeButton.disabled = false;
    if (said.textContent) return;
    if (mine) {
      form.elements.stars.value = mine.stars;
      form.elements.body.value = mine.body;
      form.elements.device.value = mine.device;
      if (mine.hidden) said.textContent = '신고가 쌓여 숨겨진 후기예요. 운영자가 확인할 때까지 나에게만 보여요.';
    }
    $('.bad', form).textContent = '';
    askNick(form);
    open(true);
  };
  $('.cancel', form).onclick = () => {
    said.textContent = '';
    open(false);
  };
  onSend(form, async ({ stars, body, device }) => {
    const page = await act('review', { stars, body, device });
    show(page);
    form.reset();
    open(false);
    said.textContent = page.hidden ? '고쳤어요. 신고가 쌓여 숨겨진 후기라서, 운영자가 확인하면 다시 보여요.' : '올렸어요. 고마워요!';
  });

  $('.cancel', dialog).onclick = () => dialog.close();
  onSend($('form', dialog), async ({ reason }) => {
    await act('report', { what: 'review', id: Number(dialog.dataset.id), reason });
    dialog.close();
    said.textContent = '신고했어요. 운영자가 확인할게요.';
  });

  more.onclick = async () => {
    more.disabled = true;
    try {
      const before = list.childElementCount;
      show(await call(`reviews?before=${next}`), true);
      list.children[before]?.scrollIntoView({ block: 'nearest' });
    } catch (e) {
      said.textContent = e.message;
    }
    more.disabled = false;
  };

  // 여기까지 내려온 사람에게만 불러와 서버의 무료 한도를 아낀다.
  new IntersectionObserver(
    (seen, watch) => {
      if (!seen.some((s) => s.isIntersecting)) return;
      watch.disconnect();
      call('reviews').then(show, () => (score.textContent = '지금은 후기를 불러오지 못했어요. 잠시 뒤에 다시 열어 주세요.'));
    },
    { rootMargin: '500px' },
  ).observe(section);
})();
