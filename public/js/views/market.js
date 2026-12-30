import { fillPrices, priceBox, $, $$, about, loadSpecs, isPc, bar, installDialog, localGames, wireLocal, html, api, state, act, toast, go, refresh, release as tile, img, cover, date, number } from '../lib.js';

const buy = (g) => g.stores.map((s, i) => html`<a class="btn ${i || state.local ? 'alt' : ''}" href="${s.url}" target="_blank" rel="noopener">${g.at > Date.now() || !isPc(g) ? 'صفحتها' : 'احصل عليها'} في ${s.name}</a>`);

// الواجهة الكبيرة: تتبدّل لحالها كل 9 ثواني، وتوقف لما تحط الماوس عليها أو توقف الحركة
const big = (g, pc) => {
  const app = g.stores.find((s) => s.app)?.app, has = pc.games.some((x) => x.id === app || x.release === g.id);
  return html`<img src="${img(g.shot, '1080p')}" alt=""><div class="txt"><p class="tags">${g.free ? html`<span class="tag go">مجانية</span>` : ''}${g.genres.slice(0, 3).map((x) => html`<span>${x}</span>`)}</p><h1 dir="auto">${g.title}</h1><p class="small muted">${g.at > Date.now() ? 'تنزل' : 'نزلت'} ${date(g.at)}${isPc(g) ? '' : ' على بلايستيشن 5 وإكس بوكس'}</p><p class="clamp" dir="auto">${g.ar || g.summary}</p>
    <div class="row">${has ? html`<button class="btn" data-launch="${pc.games.find((x) => x.id === app || x.release === g.id).id}">شغّلها</button>` : g.free && app && state.local ? html`<button class="btn" data-free="${app}">ثبّتها مجانًا</button>` : ''}<a class="btn ${has || (g.free && app && state.local) ? 'alt' : ''}" href="/release/${g.id}">صفحة اللعبة</a></div></div>`;
};
let shown = [], mineNow = { games: [] };
export const spotlight = (games, pc) => { shown = games; mineNow = pc; return games.length ? html`<section class="spot" aria-label="أبرز الألعاب"><div class="big">${big(games[0], pc)}</div><div class="pick">${games.map((g, i) => html`<button data-i="${i}" aria-pressed="${i === 0}" aria-label="${g.title}"><img src="${img(g.shot, 'screenshot_med')}" alt=""><span dir="auto">${g.title}</span><i></i></button>`)}</div></section>` : ''; };
export const installFree = (b, app, g) => act(b, () => installDialog(app, g.title, g.cover && img(g.cover, 'cover_big_2x')));
spotlight.wire = (root) => {
  const box = $('.spot', root); if (!box) return;
  const buttons = $$('.pick button', box); let at = 0;
  const wire = () => { wireLocal($('.big', box)); const f = $('[data-free]', box); if (f) f.onclick = () => installFree(f, f.dataset.free, shown[at]); };
  const show = (i) => { at = i; $('.big', box).innerHTML = big(shown[i], mineNow); buttons.forEach((x, n) => x.setAttribute('aria-pressed', n === i)); wire(); };
  for (const b of buttons) { b.onclick = () => show(Number(b.dataset.i)); $('i', b).addEventListener('animationend', () => show((at + 1) % shown.length)); }
  wire();
};

export async function list({ query }) {
  const v = (k) => query.get(k) ?? '', q = new URLSearchParams(query);
  if (!q.has('when') && !q.get('q')) q.set('when', 'new');
  const d = await api(`/releases?${q}`), when = q.get('when') ?? '';
  const select = (name, label, opts, cur) => html`<label class="field">${label}<select name="${name}">${opts.map(([val, t]) => html`<option value="${val}" ${cur === val ? 'selected' : ''}>${t}</option>`)}</select></label>`;
  return {
    html: html`<h1>${v('q') ? `«${v('q')}» في السوق` : when === 'soon' ? 'ألعاب جاية' : 'نزلت في السوق'}</h1>
      <form class="filters">${select('when', 'الموعد', [['new', 'نزلت'], ['soon', 'جاية'], ['', 'الكل']], when)}${select('store', 'المتجر', [['', 'كل المتاجر'], ...d.storeNames.map((s) => [s, s])], v('store'))}${select('sort', 'الترتيب', [['', when === 'soon' ? 'الأقرب' : 'الأحدث'], ['hype', 'الأكثر ترقّبًا']], v('sort'))}</form>
      ${d.games.length ? html`<p class="muted" style="margin-bottom:16px">عدد الألعاب: ${number(d.total)}</p><div class="grid">${d.games.map(tile)}</div>${d.more ? html`<p style="text-align:center;margin-top:32px"><button class="btn alt" id="more">اعرض أكثر</button></p>` : ''}`
        : html`<div class="empty"><h2>${d.connected ? 'ما فيه ألعاب بهذي المواصفات' : 'قائمة الألعاب ما وصلت للحين'}</h2><p class="muted">${d.connected ? 'غيّر التصفية، أو انتظر التحديث الجاي إذا توك ربطت المصدر.' : 'أول ما توصل تطلع هنا كل لعبة كمبيوتر جديدة.'}</p>${!d.connected && state.user?.isAdmin ? html`<a class="btn" href="/admin">اربط المصدر</a>` : html`<a class="btn" href="/">ارجع للمتجر</a>`}</div>`}`,
    ready(root) {
      $('.filters', root).onchange = (e) => { const n = new URLSearchParams(new FormData(e.currentTarget)); if (v('q')) n.set('q', v('q')); go(`/releases?${n}`); };
      let page = 0; const more = $('#more', root);
      if (more) more.onclick = () => act(more, async () => {
        q.set('page', ++page); const next = await api(`/releases?${q}`).catch((e) => { page--; throw e; });
        $('.grid', root).insertAdjacentHTML('beforeend', html`${next.games.map(tile)}`); more.hidden = !next.more;
      });
    },
  };
}

export async function release({ id }) {
  const { game: g, mine } = await api(`/releases/${id}`), out = g.at <= Date.now();
  return {
    title: g.title,
    html: html`<div class="game mk">${cover(g.cover && img(g.cover, 'cover_big_2x'), g.title, true)}
      <div class="info"><h1 dir="auto">${g.title}</h1>
        <div class="buy"><div id="pc"></div><div id="demo"></div>${priceBox(g)}${isPc(g) ? '' : html`<p class="note"><b>ما نزلت على الكمبيوتر للحين.</b> موجودة على بلايستيشن 5 وإكس بوكس بس. أول ما تنزل نسخة الكمبيوتر الرسمية تتحدّث هذي الصفحة لحالها. أي موقع يعطيك تنزيل لها على الكمبيوتر الحين لا تثق فيه.</p>`}${g.stores.length ? html`<div class="row">${buy(g)}</div><p class="small muted">${g.free ? 'تنزيلها من المتجر الرسمي.' : isPc(g) ? 'السعر والدفع والتنزيل في المتجر نفسه.' : 'صفحات رسمية للأجهزة.'}</p>` : html`<p>ما فيه رابط متجر لهذي اللعبة للحين.</p>`}
          <div class="row">${mine === 'own' ? html`<button class="btn alt" data-k="">شيلها من مكتبتك</button>` : html`${out ? html`<button class="btn alt" data-k="own">عندي اللعبة، أضفها لمكتبتي</button>` : ''}<button class="btn alt" data-k="${mine === 'wish' ? '' : 'wish'}">${mine === 'wish' ? 'شيلها من الأمنيات' : 'أضف للأمنيات ونبّهني إذا نزل سعرها'}</button>`}</div></div>
        <dl class="facts"><dt>${out ? 'نزلت' : 'تنزل'}</dt><dd>${date(g.at)}</dd>${g.studio ? html`<dt>المطور</dt><dd><bdi>${g.studio}</bdi></dd>` : ''}${g.genres.length ? html`<dt>التصنيف</dt><dd>${g.genres.join('، ')}</dd>` : ''}</dl>
        ${about(g)}</div></div>
      <div id="specs"></div>
      ${g.shots.length ? html`<section class="sec"><header><h2>صور من اللعبة</h2></header><div class="shots">${g.shots.map((s) => html`<img src="${img(s, 'screenshot_big')}" alt="" loading="lazy">`)}</div></section>` : ''}
      <p class="small muted" style="margin-top:28px">المعلومات والصور من <a href="${g.url}" target="_blank" rel="noopener">IGDB.com</a></p>`,
    ready(root) {
      const app = g.stores.find((s) => s.app)?.app, box = $('#pc', root);
      fillPrices(root);
      loadSpecs($('#specs', root), app, undefined, (s) => {
        const d = $('#demo', root); if (!s.demo || g.free) return;
        d.innerHTML = state.local ? html`<button class="btn" id="try">جرّبها مجانًا</button><p class="small muted" style="margin-top:8px">نسخة تجريبية رسمية، فيها جزء من اللعبة. تنزل من Steam لأي حساب.</p>` : html`<a class="btn" href="https://store.steampowered.com/app/${Number(s.demo)}/" target="_blank" rel="noopener">جرّبها مجانًا في Steam</a>`;
        const b = $('#try', d); if (b) b.onclick = () => act(b, () => installDialog(s.demo, `${g.title} (تجريبية)`, g.cover && img(g.cover, 'cover_big_2x')));
      });
      if (state.local && out && !app) localGames().then((pc) => { const m = pc.games.find((x) => x.release === g.id); if (m && box.isConnected) { box.innerHTML = html`<button class="btn" data-launch="${m.id}">شغّلها</button>`; wireLocal(box); } });
      if (state.local && app && out) {
        let last;
        const paint = async () => {
          const pc = await localGames(), has = pc.games.find((x) => x.id === app) ?? pc.games.find((x) => x.release === g.id), dl = pc.downloads?.find((x) => x.id === app);
          const now = JSON.stringify([!!has, dl?.done, dl?.paused, !!dl && Math.floor(Date.now() / 4000)]);
          if ((!pc.steam && !has) || now === last || !box.isConnected) return;
          last = now;
          box.innerHTML = has ? html`<button class="btn" data-launch="${has.id}">شغّلها</button>` : dl ? html`<b>تتنزّل الحين</b>${bar(dl)}` : html`<button class="btn" id="get">${g.free ? 'ثبّتها مجانًا' : 'نزّلها على جهازك'}</button><p class="small muted" style="margin-top:8px">${g.free ? 'لعبة مجانية رسميًا، وتنزل من حسابك في Steam.' : 'يبدأ التنزيل إذا اللعبة في حسابك في Steam. غير كذا، خذها من المتجر أول.'}</p>`;
          wireLocal(box);
          const b = $('#get', box); if (b) b.onclick = () => act(b, () => installDialog(app, g.title, g.cover && img(g.cover, 'cover_big_2x')));
        };
        paint(); const t = setInterval(() => (box.isConnected ? paint() : clearInterval(t)), 4000);
      }
      for (const b of $$('[data-k]', root)) b.onclick = () => act(b, async () => {
        const kind = b.dataset.k;
        await api(`/releases/${id}/mine`, kind ? { method: 'PUT', body: { kind } } : { method: 'DELETE' });
        toast(kind === 'own' ? 'انضافت لمكتبتك.' : kind ? 'انضافت للأمنيات.' : 'انشالت.'); refresh();
      });
    },
  };
}
