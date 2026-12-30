import { spotlight } from './market.js';
import { giftRow } from './free.js';
import { $, $$, localGames, wideTile, wireLocal, release, retro, html, api, state, act, toast, go, refresh, price, tape, cover, stars, number, date, device, load, wirePad } from '../lib.js';

const section = (title, games, href) => games.length ? html`<section class="sec"><header><h2>${title}</h2>${href ? html`<a href="${href}">شف الكل</a>` : ''}</header><div class="grid">${games.map(tape)}</div></section>` : '';

export async function home() {
  const [d, pc] = await Promise.all([api('/home'), localGames()]), m = d.market, live = m.fresh.length > 0, f = live ? null : d.featured;
  const shelf = (title, games, href) => games.length ? html`<section class="sec"><header><h2>${title}</h2><a href="${href}">شف الكل</a></header><div class="grid">${games.map(release)}</div></section>` : '';
  return {
    html: html`${!m.connected && state.user?.isAdmin && !state.desktop ? html`<p class="note" style="margin-bottom:20px">باقي خطوة عشان تنزل ألعاب السوق هنا تلقائيًا: <a href="/admin">اربط مصدر الألعاب من صفحة الإدارة</a>.</p>` : ''}${pc.games.length ? html`<section class="sec first"><header><h2>تابع اللعب</h2><a href="/library">افتح مكتبتك</a></header><div class="wide-row">${pc.games.slice(0, 8).map(wideTile)}</div></section>` : ''}${spotlight(m.spotlight, pc)}${shelf('مجانية، نزّلها والعبها', m.free, '/free-games')}${giftRow(m.gifts)}${shelf('نزلت الحين', m.fresh, '/releases?when=new')}${shelf('الناس تنتظرها', m.soon, '/releases?when=soon&sort=hype')}${f ? html`<section class="hero"><div class="say"><h1>جرّبها هنا، ولو عجبتك خذها معك</h1><p><b>${f.title}.</b> ${f.tagline}</p><a class="btn alt" href="/game/${f.slug}">صفحة اللعبة</a></div>
      ${device(html`<button class="poster" aria-label="شغّل ${f.title}"><img src="${f.cover}" alt=""><span class="btn">شغّلها الحين</span></button>`)}</section>` : ''}
      ${section('العبها من المتصفح', d.browser, '/browse?only=browser')}${section('عليها خصم', d.sale, '/browse?only=sale')}${section('جديد المنصة', d.fresh, '/browse')}`,
    ready(root) {
      spotlight.wire(root); wireLocal(root);
      if (!f) return;
      const box = $('.device', root); wirePad(box);
      $('.poster', box).onclick = (e) => act(e.currentTarget, async () => load(box, await api(`/games/${f.slug}/play`, { method: 'POST' })));
    },
  };
}

export async function browse({ query }) {
  const v = (k) => query.get(k) ?? '';
  const [d, m, ps] = await Promise.all([api(`/games?${query}`), v('q') ? api(`/releases?q=${encodeURIComponent(v('q'))}`) : { games: [] }, v('q') ? api(`/playstation?q=${encodeURIComponent(v('q'))}`) : { games: [] }]);
  const select = (name, label, opts) => html`<label class="field">${label}<select name="${name}">${opts.map(([val, t]) => html`<option value="${val}" ${v(name) === val ? 'selected' : ''}>${t}</option>`)}</select></label>`;
  return {
    html: html`<h1>${v('q') ? `نتائج «${v('q')}»` : 'ألعاب المنصة'}</h1>${m.games.length ? html`<section class="sec" style="margin-top:20px"><header><h2>من السوق (${number(m.total)})</h2><a href="/releases?q=${encodeURIComponent(v('q'))}">شف الكل</a></header><div class="grid">${m.games.slice(0, 12).map(release)}</div></section>` : ''}${ps.games.length ? html`<section class="sec"><header><h2>من بلايستيشن 1 و2 و3</h2></header><div class="grid">${ps.games.map((g) => retro(g))}</div></section>` : ''}${m.games.length || ps.games.length ? html`<h2 style="margin-top:44px">من ألعاب المنصة</h2>` : ''}
      <form class="filters">${select('genre', 'التصنيف', [['', 'كل التصنيفات'], ...d.genres.map((g) => [g, g])])}${select('only', 'النوع', [['', 'الكل'], ['browser', 'تُلعب من المتصفح'], ['free', 'مجانية'], ['sale', 'عليها خصم']])}${select('sort', 'الترتيب', [['', 'الأحدث'], ['plays', 'الأكثر لعبًا'], ['rating', 'الأعلى تقييمًا'], ['price', 'الأرخص']])}</form>
      ${d.games.length ? html`<div class="grid">${d.games.map(tape)}</div>` : html`<div class="empty"><h2>ما لقينا شيء بهذي المواصفات</h2><p class="muted">جرّب كلمة أقصر، أو شيل التصفية.</p><a class="btn" href="/browse">اعرض كل الألعاب</a></div>`}`,
    ready(root) {
      $('.filters', root).onchange = (e) => {
        const q = new URLSearchParams([...new FormData(e.currentTarget)].filter(([, x]) => x));
        if (v('q')) q.set('q', v('q'));
        go(`/browse?${q}`);
      };
    },
  };
}

export async function game({ id }) {
  const d = await api(`/games/${id}`), g = d.game, free = g.finalPrice === 0, mine = d.reviewList.find((r) => r.mine);
  const can = g.playable && (free || d.owned || d.mine || state.user?.isAdmin);
  const main = d.owned
    ? html`${g.playable ? '' : html`<p class="tag go">في مكتبتك</p>`}`
    : d.mine ? '' : free ? html`<button class="btn ${can ? 'alt' : ''}" data-do="claim">أضفها لمكتبتك</button>`
    : d.inCart ? html`<a class="btn" href="/cart">كمّل من السلة</a>` : html`<button class="btn" data-do="cart">أضف للسلة</button>`;
  return {
    title: g.title,
    html: html`${g.status !== 'published' ? html`<p class="note" style="margin-bottom:18px">هذي اللعبة غير معروضة في المتجر حاليًا.</p>` : ''}
    <div class="game">${cover(g.cover, g.title, true)}
      <div class="info"><div><h1>${g.title}</h1><p>${g.tagline}</p></div>
        <div class="buy">${d.owned || d.mine ? '' : price(g)}<div class="row">${can ? html`<a class="btn" href="/play/${g.slug}">العبها</a>` : ''}${g.status === 'published' ? main : ''}${!d.owned && !d.mine && g.status === 'published' ? html`<button class="btn alt" data-do="wish" aria-pressed="${d.wished}">${d.wished ? 'شيلها من الأمنيات' : 'أضف للأمنيات'}</button>` : ''}</div>
          ${g.isDemo ? html`<p class="note">لعبة وهمية لعرض شكل المتجر، وما لها ملف تشغيل.</p>` : ''}</div>
        <dl class="facts"><dt>المطور</dt><dd>${g.studio}</dd><dt>التصنيف</dt><dd>${g.genre}</dd>${g.publishedAt ? html`<dt>نُشرت</dt><dd>${date(g.publishedAt)}</dd>` : ''}<dt>التقييم</dt><dd>${g.reviews ? `${number(g.rating)} من 5 (عدد المراجعات: ${g.reviews})` : 'ما قيّمها أحد للحين'}</dd></dl></div></div>
    <div class="two"><section class="stack"><h2>عن اللعبة</h2><p class="prose">${g.description}</p>${g.controls ? html`<h3>التحكم</h3><p class="prose">${g.controls}</p>` : ''}</section>
      <section class="stack" ${state.desktop ? 'hidden' : ''}><h2>المراجعات</h2>
        ${state.desktop ? '' : d.owned ? html`<form class="panel stack" id="review"><fieldset class="rate"><legend>تقييمك</legend>${[5, 4, 3, 2, 1].map((n) => html`<input type="radio" name="rating" id="r${n}" value="${n}" ${mine?.rating === n ? 'checked' : ''} required><label for="r${n}" title="${n} من 5">★<span class="skip">${n} من 5</span></label>`)}</fieldset>
          <label class="field">مراجعتك<textarea name="body" maxlength="1000" required>${mine?.body ?? ''}</textarea></label><p class="err" role="alert"></p><div class="row"><button class="btn">${mine ? 'حدّث المراجعة' : 'انشر المراجعة'}</button>${mine ? html`<button type="button" class="link" data-do="unreview">احذفها</button>` : ''}</div></form>` : html`<p class="muted">${d.mine ? 'هنا تطلع مراجعات اللاعبين.' : 'التقييم للي اللعبة في مكتبته.'}</p>`}
        <div>${d.reviewList.map((r) => html`<article class="review"><div class="row"><b>${r.name}</b>${stars(r.rating)}<span class="small muted">${date(r.at)}</span></div><p class="prose">${r.body}</p></article>`)}</div></section></div>`,
    ready(root) {
      const send = (path, method, msg) => async () => { await api(path, { method }); toast(msg); refresh(); };
      const jobs = {
        claim: send(`/library/${id}`, 'POST', 'انضافت لمكتبتك.'), cart: send(`/cart/${id}`, 'POST', 'انضافت للسلة.'),
        wish: send(`/wishlist/${id}`, d.wished ? 'DELETE' : 'POST', d.wished ? 'انشالت من الأمنيات.' : 'انضافت للأمنيات.'),
        unreview: send(`/games/${id}/review`, 'DELETE', 'انحذفت المراجعة.'),
      };
      for (const b of $$('[data-do]', root)) b.onclick = () => act(b, jobs[b.dataset.do]);
      const form = $('#review', root);
      if (form) form.onsubmit = (e) => { e.preventDefault(); act($('.btn', form), async () => { await api(`/games/${id}/review`, { method: 'PUT', body: { rating: Number(form.rating.value), body: form.body.value } }); toast('انتشرت مراجعتك.'); refresh(); }, $('.err', form)); };
    },
  };
}

export async function play({ id }) {
  const info = await api(`/games/${id}/play`, { method: 'POST' });
  return {
    title: info.title,
    html: html`<div class="play"><div class="row" style="justify-content:space-between"><h1>${info.title}</h1><div class="row"><button class="btn sm" id="full">ملء الشاشة</button><a class="btn alt sm" href="/game/${id}">صفحة اللعبة</a></div></div>${device('')}<p class="muted" style="text-align:center">${info.controls}</p></div>`,
    ready(root) {
      wirePad(root); load(root, info);
      const full = $('#full', root), s = $('.screen', root);
      if (!s.requestFullscreen) full.hidden = true;
      full.onclick = () => s.requestFullscreen().then(() => $('iframe', s)?.focus()).catch(() => toast('المتصفح ما سمح بملء الشاشة.', true));
    },
  };
}
