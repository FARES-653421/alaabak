import { $, $$, about, loadSpecs, isPc, bar, installDialog, localGames, wireLocal, html, api, state, act, toast, go, refresh, release as tile, img, cover, date, number } from '../lib.js';

const buy = (g) => g.stores.map((s, i) => html`<a class="btn ${i || state.local ? 'alt' : ''}" href="${s.url}" target="_blank" rel="noopener">${g.at > Date.now() || !isPc(g) ? 'صفحتها' : 'احصل عليها'} في ${s.name}</a>`);

// واجهة المتجر: أبرز الألعاب اللي نزلت آخر شهر ونص
const big = (g) => html`<img src="${img(g.shot, 'screenshot_big')}" alt=""><div class="txt"><h1 dir="auto">${g.title}</h1><p class="small">نزلت ${date(g.at)}${isPc(g) ? '' : ' على بلايستيشن 5 وإكس بوكس'}</p><p class="small clamp" dir="auto">${g.ar || g.summary}</p><a class="btn" href="/release/${g.id}">صفحة اللعبة</a></div>`;
let shown = [];
export const spotlight = (games) => { shown = games; return games.length ? html`<section class="spot" aria-label="أبرز الجديد"><div class="big">${big(games[0])}</div><div class="pick">${games.map((g, i) => html`<button data-i="${i}" aria-pressed="${i === 0}" aria-label="${g.title}"><img src="${img(g.cover, 'cover_small')}" alt=""><span dir="auto">${g.title}</span></button>`)}</div></section>` : ''; };
spotlight.wire = (root) => {
  const buttons = $$('.spot .pick button', root);
  for (const b of buttons) b.onclick = () => { $('.spot .big', root).innerHTML = big(shown[b.dataset.i]); for (const x of buttons) x.setAttribute('aria-pressed', x === b); };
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
        <div class="buy"><div id="pc"></div>${isPc(g) ? '' : html`<p class="note"><b>ما نزلت على الكمبيوتر للحين.</b> موجودة على بلايستيشن 5 وإكس بوكس بس. أول ما تنزل نسخة الكمبيوتر الرسمية تتحدّث هذي الصفحة لحالها. أي موقع يعطيك تنزيل لها على الكمبيوتر الحين لا تثق فيه.</p>`}${g.stores.length ? html`<div class="row">${buy(g)}</div><p class="small muted">${isPc(g) ? 'السعر والدفع والتنزيل في المتجر نفسه.' : 'صفحات رسمية للأجهزة.'}</p>` : html`<p>ما فيه رابط متجر لهذي اللعبة للحين.</p>`}
          <div class="row">${mine === 'own' ? html`<button class="btn alt" data-k="">شيلها من مكتبتك</button>` : html`${out ? html`<button class="btn alt" data-k="own">عندي اللعبة، أضفها لمكتبتي</button>` : ''}<button class="btn alt" data-k="${mine === 'wish' ? '' : 'wish'}">${mine === 'wish' ? 'شيلها من الأمنيات' : 'أضف للأمنيات'}</button>`}</div></div>
        <dl class="facts"><dt>${out ? 'نزلت' : 'تنزل'}</dt><dd>${date(g.at)}</dd>${g.studio ? html`<dt>المطور</dt><dd><bdi>${g.studio}</bdi></dd>` : ''}${g.genres.length ? html`<dt>التصنيف</dt><dd>${g.genres.join('، ')}</dd>` : ''}</dl>
        ${about(g)}</div></div>
      <div id="specs"></div>
      ${g.shots.length ? html`<section class="sec"><header><h2>صور من اللعبة</h2></header><div class="shots">${g.shots.map((s) => html`<img src="${img(s, 'screenshot_big')}" alt="" loading="lazy">`)}</div></section>` : ''}
      <p class="small muted" style="margin-top:28px">المعلومات والصور من <a href="${g.url}" target="_blank" rel="noopener">IGDB.com</a></p>`,
    ready(root) {
      const app = g.stores.find((s) => s.app)?.app, box = $('#pc', root);
      loadSpecs($('#specs', root), app);
      if (state.local && app && out) {
        let last;
        const paint = async () => {
          const pc = await localGames(), has = pc.games.find((x) => x.id === app), dl = pc.downloads?.find((x) => x.id === app);
          const now = JSON.stringify([!!has, dl?.done, dl?.paused, !!dl && Math.floor(Date.now() / 4000)]);
          if (!pc.steam || now === last || !box.isConnected) return;
          last = now;
          box.innerHTML = has ? html`<button class="btn" data-launch="${app}">شغّلها</button>` : dl ? html`<b>تتنزّل الحين</b>${bar(dl)}` : html`<button class="btn" id="get">نزّلها على جهازك</button><p class="small muted" style="margin-top:8px">يبدأ التنزيل إذا اللعبة في حسابك في Steam أو مجانية. غير كذا، خذها من المتجر أول.</p>`;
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
