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
  const section = $('#reviews'), state = $('#state'), score = $('#score'), night = $('.night', section), writeButton = $('#write'), said = $('#said'), list = $('ul', section), more = $('#more');
  const writing = $('#review'), form = $('form', writing), reporting = $('#report'), answering = $('#answer');
  const WORDS = ['별을 눌러 주세요', '많이 아쉬워요', '조금 아쉬워요', '괜찮아요', '좋아요', '아주 좋아요'];
  let next = null;
  /** 답글 창에서 올리기를 누르면 할 일 */
  let send = null;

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

  const day = (time) => new Date(time).toLocaleDateString('ko-KR', { dateStyle: 'medium' });

  /** 두 번 눌러야 지우는 단추 */
  function eraser(label, erase) {
    const button = make('button', '지우기');
    button.setAttribute('aria-label', label);
    button.onclick = async () => {
      if (button.textContent === '지우기') {
        button.removeAttribute('aria-label');
        return void (button.textContent = '한 번 더 누르면 지워요');
      }
      button.disabled = true;
      try {
        await erase();
      } catch (e) {
        said.textContent = e.message;
        button.disabled = false;
      }
    };
    return button;
  }

  /** 만든 사람의 답글. 운영자에게는 고치고 지우는 단추도 보인다. */
  function answer(r, redraw) {
    const box = make('div', '', { className: 'reply' });
    const by = make('p', '', { className: 'by' });
    by.append(make('b', '드로 스튜디오'), make('span', day(r.reply.created)));
    if (me?.id === ADMIN) {
      by.append(eraser('답글 지우기', async () => {
        redraw((await act('reply', { id: r.id, body: '' })).reply);
        said.textContent = '답글을 지웠어요.';
      }));
    }
    box.append(by, make('p', r.reply.body, { className: 'words' }));
    return box;
  }

  /** 후기 하나. 남이 쓴 글이라 글자로만 넣는다. */
  function item(r) {
    const li = make('li', '');
    const mine = r.person === me?.id;
    li.classList.toggle('mine', mine);
    const stars = make('p', '', { className: 'stars' });
    fill(stars, r.stars);
    const by = make('p', '', { className: 'by' });
    by.append(make('b', r.nick), ...[r.device, day(r.created)].filter(Boolean).map((t) => make('span', t)));
    if (mine || me?.id === ADMIN) {
      by.append(eraser(`${r.nick} 님의 후기 지우기`, async () => {
        await act('remove', { what: 'review', id: r.id });
        show(await call('reviews'));
        said.textContent = '후기를 지웠어요.';
      }));
    }
    if (!mine) {
      const report = make('button', '신고');
      report.setAttribute('aria-label', `${r.nick} 님의 후기 신고`);
      report.onclick = () => {
        reporting.dataset.id = r.id;
        $('form', reporting).reset();
        $('.bad', reporting).textContent = '';
        askNick(reporting);
        reporting.showModal();
      };
      by.append(report);
    }
    /** 답글이 바뀌면 이 후기만 다시 그린다. 이어서 불러온 아래쪽 후기들이 접히지 않는다. */
    const redraw = (reply) => {
      const fresh = item({ ...r, reply });
      li.replaceWith(fresh);
      return fresh;
    };
    if (me?.id === ADMIN) {
      const reply = make('button', r.reply ? '답글 고치기' : '답글 달기');
      reply.setAttribute('aria-label', `${r.nick} 님의 후기에 ${reply.textContent}`);
      reply.onclick = () => {
        said.textContent = '';
        send = async (body) => {
          const fresh = redraw((await act('reply', { id: r.id, body })).reply);
          answering.close();
          said.textContent = '답글을 올렸어요.';
          $('.by button', fresh)?.focus({ preventScroll: true });
        };
        $('textarea', answering).value = r.reply?.body ?? '';
        $('.quote', answering).textContent = r.body;
        $('.bad', answering).textContent = '';
        answering.showModal();
      };
      by.insertBefore(reply, $('button', by));
    }
    li.append(stars, make('p', r.body, { className: 'words' }), by);
    if (r.reply) li.append(answer(r, redraw));
    return li;
  }

  /** 별 다섯 개 가운데 n개만큼 칠한다. 4.5처럼 나누어떨어지지 않아도 된다. */
  function fill(stars, n) {
    stars.style.setProperty('--n', n);
    stars.setAttribute('role', 'img');
    stars.setAttribute('aria-label', `별 다섯 개 중 ${n}개`);
  }

  /** 후기의 수만큼 밤하늘에 별을 띄운다. 자리는 순서로 정해져서, 다시 열어도 같은 별은 같은 곳에 있다. */
  function light(count) {
    const before = night.childElementCount;
    const all = Math.min(count, 80);
    const part = (i, by, from) => (from + i * by) % 1;
    const shake = (i) => part(Math.abs(Math.sin(i * 12.9898)), 43758.5453, 0) - 0.5;
    night.replaceChildren(
      ...Array.from({ length: all }, (_, i) => {
        const star = document.createElement('i');
        Object.assign(star.style, { left: `${5 + part(i, 0.7549, 0.62) * 88 + shake(i + 1) * 8}%`, top: `${20 + part(i, 0.5698, 0.25) * 62 + shake(i + 40) * 26}%`, scale: 0.55 + part(i, 0.7321, 0.5) * 0.75, rotate: `${part(i, 0.27, 0.4) * 50 - 25}deg` });
        if (before && i >= before) star.className = 'new';
        return star;
      }),
    );
  }

  function show(page, add = false) {
    if (!add) {
      list.replaceChildren();
      section.classList.toggle('empty', !page.count);
      state.textContent = page.count ? '후기 하나마다 밤하늘에 별이 하나씩 떠요.' : '아직 후기가 없어요. 밤하늘에 첫 별을 띄워 주세요!';
      score.hidden = !page.count;
      if (page.count) {
        const [average, stars, count] = score.children;
        average.textContent = page.average.toFixed(1);
        fill(stars, Number(average.textContent));
        count.textContent = `후기 ${page.count}개`;
      }
      light(page.count);
      writeButton.textContent = page.reviews.some((r) => r.person === me?.id) ? '내 후기 고치기' : '후기 남기기';
    }
    list.append(...page.reviews.map(item));
    next = page.next;
    more.hidden = !next;
  }

  /** 고른 별과 적은 글자 수에 맞춰 폼의 안내를 바꾼다. */
  function hint() {
    $('#word').textContent = WORDS[Number(form.elements.stars.value)];
    $('#length').textContent = `${form.elements.body.value.length}/500`;
  }
  form.addEventListener('input', hint);
  for (const chip of $('.chips', form).children) {
    chip.onclick = () => {
      form.elements.device.value = chip.textContent;
      form.elements.device.focus();
    };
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
    }
    $('.bad', form).textContent = mine?.hidden ? '신고가 쌓여 숨겨진 후기예요. 운영자가 확인하면 다시 보여요.' : '';
    $('h3', form).textContent = mine ? '내 후기 고치기' : '써 보니 어땠나요?';
    hint();
    askNick(form);
    writing.showModal();
    $('[name=stars]:checked', form)?.focus();
    writing.scrollTop = 0;
  };
  $('.cancel', form).onclick = () => writing.close();
  // 폰의 자판이 올라오면 남은 높이에 폼을 맞추고, 쓰던 칸이 보이게 한다.
  const view = window.visualViewport;
  const fit = () => {
    if (!writing.open) return;
    writing.style.setProperty('--vh', `${view.height}px`);
    writing.style.setProperty('--vt', `${view.offsetTop}px`);
    if (writing.contains(document.activeElement)) document.activeElement.scrollIntoView({ block: 'nearest' });
  };
  view?.addEventListener('resize', fit);
  view?.addEventListener('scroll', fit);
  onSend(form, async ({ stars, body, device }) => {
    const page = await act('review', { stars, body, device });
    form.reset();
    writing.close();
    show(page);
    said.textContent = page.hidden ? '고쳤어요. 신고가 쌓여 숨겨진 후기라서, 운영자가 확인하면 다시 보여요.' : '올렸어요. 고마워요!';
  });

  $('.cancel', reporting).onclick = () => reporting.close();
  onSend($('form', reporting), async ({ reason }) => {
    await act('report', { what: 'review', id: Number(reporting.dataset.id), reason });
    reporting.close();
    said.textContent = '신고했어요. 운영자가 확인할게요.';
  });

  $('.cancel', answering).onclick = () => answering.close();
  onSend($('form', answering), ({ body }) => send(body));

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
      call('reviews').then(show, () => (state.textContent = '지금은 후기를 불러오지 못했어요. 잠시 뒤에 다시 열어 주세요.'));
    },
    { rootMargin: '500px' },
  ).observe(section);
})();
