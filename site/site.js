import { backdrop, $, about, specs, html, paths, img, cover, release, tape, date, number, device, load, wirePad } from './lib.js';
backdrop();

Object.assign(paths, { release: (id) => `#/g/${id}`, game: (s) => `#/play/${s}`, play: (s) => `#/play/${s}` });
const cache = new Map();
const get = (f) => cache.get(f) ?? cache.set(f, fetch(f, { cache: 'no-cache' }).then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); }).catch((e) => { cache.delete(f); throw e; })).get(f);
const fold = (s) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f\u064B-\u0652]/g, '').replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const grid = (list) => html`<div class="grid">${list.map(release)}</div>`;
const own = (g) => ({ ...g, cover: `covers/${g.slug}.svg`, finalPrice: 0, playable: true });
const row = (title, href, list) => html`<section class="sec"><header><h2>${title}</h2>${href ? html`<a href="${href}">شف الكل</a>` : ''}</header>${list}</section>`;
const button = (c) => c.download ? html`<a class="btn" href="${c.download}">نزّل البرنامج لويندوز</a>` : html`<p class="note">البرنامج ينزل هنا قريب.</p>`;

const freeNow = async () => { const v = await get('catalog/version.json'); if (!v.free) return { games: [], gifts: [] }; const [f, all] = await Promise.all([get(`catalog/free.json?v=${v.free}`), get('data/index.json')]), by = new Map(all.map((g) => [g.id, g])); return { games: f.games.map((id) => by.get(id)).filter(Boolean).map((g) => ({ ...g, free: true })), gifts: f.gifts.filter((g) => g.until > Date.now() && /^https:\/\/store\.epicgames\.com\//.test(g.url)).map((g) => ({ ...g, cover: by.get(g.id)?.cover })) }; };
const giftList = (l) => (l.length ? row('هدايا Epic الرسمية', null, html`<div class="gifts">${l.map((g) => html`<a class="gift" href="${g.url}" target="_blank" rel="noopener">${cover(g.cover && img(g.cover, 'cover_big'), g.title)}<span class="wtxt"><b dir="auto">${g.title}</b><span class="small muted">${g.from <= Date.now() ? `مجانية لين ${date(g.until)}` : `تصير مجانية ${date(g.from)}`}</span></span></a>`)}</div>`) : '');

const pages = {
  async free() { const f = await freeNow(); return html`<h1>ألعاب مجانية</h1><p class="lead">أصحابها ناشرينها مجانًا، فتنزّلها وتلعبها بدون ما تدفع. بعضها فيه مشتريات اختيارية داخل اللعبة.</p>${giftList(f.gifts)}${f.games.length ? row(`مجانية على طول (${f.games.length})`, null, grid(f.games)) : html`<p class="muted">القائمة تتجهّز، ارجع بعد شوي.</p>`}`; },
  async home() {
    const [d, c, f] = await Promise.all([get('data/home.json'), get('data/config.json'), freeNow().catch(() => ({ games: [], gifts: [] }))]);
    return html`<section class="get-app"><div class="say"><h1>ألعابك كلها في برنامج واحد</h1>
      <p>برنامج عربي مجاني لويندوز. يطلّع ألعاب Steam وGOG اللي على جهازك وفي حسابك، ويعرض كل لعبة كمبيوتر جديدة أول ما تنزل.</p>
      ${button(c)}
      <ul class="small"><li>شغّل ألعابك ونزّل اللي في حسابك بضغطة.</li><li>بدون تسجيل، وقائمة ألعابك تبقى على جهازك.</li><li>يحتاج ويندوز 10 أو أحدث، وبرنامج Steam لألعاب Steam.</li></ul></div>
      <div class="fan">${(d.spotlight.length >= 4 ? d.spotlight : d.fresh).slice(0, 4).map((g) => html`<a href="${paths.release(g.id)}" aria-label="${g.title}">${cover(img(g.cover, 'cover_big_2x'), g.title, true)}</a>`)}</div></section>
      ${f.games.length ? row('مجانية', '#/free', grid(f.games.slice(0, 12))) : ''}${giftList(f.gifts)}${row('نزلت الحين', '#/new', grid(d.fresh))}${row('الناس تنتظرها', '#/soon', grid(d.soon))}
      ${row('العبها من المتصفح', null, html`<div class="grid">${d.own.map((g) => tape(own(g)))}</div>`)}
      <section class="sec steps stack"><h2>تثبيت البرنامج</h2><p>افتح الملف بعد التنزيل. ممكن يطلع لك تنبيه من ويندوز اسمه SmartScreen، لأن البرنامج جديد وما عليه توقيع رقمي مدفوع. كود البرنامج منشور وتقدر تراجعه، والقرار لك إذا تكمّل.</p></section>
      <p class="small muted" style="margin-top:32px">عدد الألعاب في القائمة: ${number(d.count)}. آخر تحديث: ${date(d.updated)}. الترجمة الآلية بنموذج OPUS-MT من جامعة هلسنكي (CC BY 4.0).</p>`;
  },
  async list(when, q) {
    const all = await get('data/index.json'), now = Date.now();
    let list, title;
    if (q) {
      const k = fold(q), rank = (g) => { const t = fold(g.title); return t === k ? 0 : t.startsWith(k) ? 1 : ` ${t}`.includes(` ${k}`) ? 2 : 3; };
      list = k ? all.filter((g) => fold(g.title).includes(k)).map((g) => [rank(g), g]).sort((a, b) => a[0] - b[0] || b[1].hypes - a[1].hypes || b[1].at - a[1].at).map((x) => x[1]) : [];
      title = `نتائج «${q}»`;
    } else if (when === 'soon') { list = all.filter((g) => g.at > now).sort((a, b) => a.at - b.at); title = 'ألعاب جاية'; }
    else { list = all.filter((g) => g.at <= now).sort((a, b) => b.at - a.at); title = 'نزلت في السوق'; }
    let n = 48;
    return { html: html`<h1>${title}</h1><p class="muted" style="margin:8px 0 20px">عدد الألعاب: ${number(list.length)}</p>${list.length ? grid(list.slice(0, n)) : html`<div class="empty"><h2>ما لقينا لعبة بهذا الاسم</h2><p class="muted">جرّب كلمة أقصر، أو اكتب الاسم بالإنجليزي.</p></div>`}${list.length > n ? html`<p style="text-align:center;margin-top:32px"><button class="btn alt" id="more">اعرض أكثر</button></p>` : ''}`,
      ready() { const b = $('#more'); if (b) b.onclick = () => { $('.grid').insertAdjacentHTML('beforeend', html`${list.slice(n, n += 48).map(release)}`); b.hidden = n >= list.length; }; } };
  },
  async game(id) {
    const k = id >> 12, v = await get('catalog/version.json'), extra = (dir) => (v[dir]?.[k] ? get(`catalog/${dir}/${k}.json?v=${v[dir][k]}`).then((x) => x[id], () => null) : null);
    const [d, c, ar, sp] = await Promise.all([get(`catalog/p/${k}.json`), get('data/config.json'), extra('ar'), extra('specs')]), g = d.find((x) => x.id === id);
    if (!g) throw new Error('404');
    document.title = `${g.title} | ألعابك`;
    const store = (s) => (/^https:\/\//.test(s.url) ? html`<a class="btn" href="${s.url}" target="_blank" rel="noopener">${g.at > Date.now() ? 'صفحتها' : 'احصل عليها'} في ${s.name}</a>` : '');
    return html`<div class="game mk">${cover(g.cover && img(g.cover, 'cover_big_2x'), g.title, true)}<div class="info"><h1 dir="auto">${g.title}</h1>
      <div class="buy">${g.pc === 0 ? html`<p class="note"><b>ما نزلت على الكمبيوتر للحين.</b> موجودة على بلايستيشن 5 وإكس بوكس بس.</p>` : ''}${g.stores.length ? html`<div class="row">${g.stores.map(store)}</div>` : html`<p>ما فيه رابط متجر لهذي اللعبة للحين.</p>`}${c.download ? html`<p class="small">تبغى تنزّلها وتشغّلها من مكان واحد؟ <a href="${c.download}">نزّل برنامج ألعابك</a></p>` : ''}</div>
      <dl class="facts"><dt>${g.at > Date.now() ? 'تنزل' : 'نزلت'}</dt><dd>${date(g.at)}</dd>${g.studio ? html`<dt>المطور</dt><dd><bdi>${g.studio}</bdi></dd>` : ''}${g.genres.length ? html`<dt>التصنيف</dt><dd>${g.genres.join('، ')}</dd>` : ''}</dl>${about({ ...g, ar: ar?.[1], arMachine: ar?.[2] !== 1 })}</div></div>
      ${sp?.d && !sp.f ? html`<p style="margin-top:24px"><a class="btn" href="https://store.steampowered.com/app/${Number(sp.d)}/" target="_blank" rel="noopener">جرّبها مجانًا في Steam</a> <span class="small muted">نسخة تجريبية رسمية</span></p>` : ''}${specs(sp)}
      ${g.shots.length ? html`<section class="sec"><header><h2>صور من اللعبة</h2></header><div class="shots">${g.shots.map((s) => html`<img src="${img(s, 'screenshot_big')}" alt="" loading="lazy">`)}</div></section>` : ''}`;
  },
  async play(slug) {
    const g = (await get('data/home.json')).own.find((x) => x.slug === slug);
    if (!g) throw new Error('404');
    document.title = `${g.title} | ألعابك`;
    return { html: html`<div class="play"><h1>${g.title}</h1>${device('')}<p class="muted" style="text-align:center">${g.controls}</p></div>`, ready(root) { wirePad(root); load(root, { url: `games/${g.dir}/index.html`, title: g.title }); } };
  },
  privacy: async () => html`<div class="steps stack"><h1>الخصوصية</h1><p>الموقع ما يطلب حساب وما يستخدم كوكيز ولا أدوات تتبّع.</p><p>البرنامج يقرأ قائمة ألعابك من ملفات Steam ومن ألعاب GOG المثبّتة على جهازك، ويعرضها لك فقط. القائمة ما تنرسل لنا ولا لأي أحد.</p><p>يتصل البرنامج بهذا الموقع عشان يجيب الألعاب الجديدة والتحديثات، وبخدمة IGDB عشان الصور، وبمتجر Steam عشان مواصفات اللعبة اللي تفتحها، وبصفحة صاحب اللعبة في GitHub إذا نزّلت لعبة مجانية للمحاكي. مثل أي موقع، هذي الخدمات وGitHub اللي تستضيفنا تشوف عنوان الإنترنت (IP) وقت الاتصال.</p></div>`,
};
let turn = 0;
async function render() {
  const mine = ++turn, [, page = '', arg = ''] = location.hash.split('/'), q = decodeURIComponent(arg);
  document.title = 'ألعابك: كل ألعابك في مكان واحد';
  for (const a of $('#nav').children) a.toggleAttribute('aria-current', a.getAttribute('href') === `#/${page}`);
  let out;
  try {
    out = await (page === '' ? pages.home() : page === 'free' ? pages.free() : page === 'new' || page === 'soon' ? pages.list(page) : page === 's' ? pages.list('', q) : page === 'g' && /^\d+$/.test(arg) ? pages.game(Number(arg)) : page === 'play' ? pages.play(arg) : page === 'privacy' ? pages.privacy() : Promise.reject(new Error('404')));
  } catch (e) { out = html`<div class="empty"><h1>${e.message === '404' ? 'الصفحة غير موجودة' : 'ما قدرنا نفتح الصفحة'}</h1><p class="muted">${e.message === '404' ? 'الرابط قديم أو مكتوب غلط.' : 'تأكد من اتصالك وحدّث الصفحة.'}</p><a class="btn" href="#/">ارجع للرئيسية</a></div>`; }
  if (mine !== turn) return;
  $('#main').innerHTML = out.html ?? out; out.ready?.($('#main')); scrollTo(0, 0);
}
$('#search').onsubmit = (e) => { e.preventDefault(); const v = e.target.q.value.trim(); if (v) location.hash = `#/s/${encodeURIComponent(v)}`; };
addEventListener('hashchange', render); render();
