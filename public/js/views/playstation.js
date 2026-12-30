import { $, $$, about, loadSpecs, state, toast, bar, localGames, liveGames, wireLocal, installDialog, html, api, act, go, img, retro as tile, cover, date, number, refresh } from '../lib.js';

const emu = (device) => (state.local ? api(`/local/emulator/${device}`).then((e) => ({ ...e, device }), () => null) : null);
const NAMES = { 1: 'بلايستيشن 1', 2: 'بلايستيشن 2', 3: 'بلايستيشن 3' };
const tabs = (device) => html`<nav class="tabs" aria-label="أجهزة بلايستيشن">${[3, 2, 1].map((d) => html`<a href="/playstation/${d}" ${d === device ? 'aria-current=page' : ''}>${NAMES[d]}</a>`)}<a href="/playstation/free" ${device === 'free' ? 'aria-current=page' : ''}>مجانية</a></nav>`;

export async function list({ id, query }) {
  const device = Number(id), v = (k) => query.get(k) ?? '', [d, mine, e] = await Promise.all([api(`/playstation/${device}?${query}`), localGames(), emu(device)]), pc = { ...mine, emu: e }, filtered = v('q') || v('genre') || v('only'), card = (g) => tile(g, pc);
  const select = (name, label, opts) => html`<label class="field">${label}<select name="${name}">${opts.map(([val, t]) => html`<option value="${val}" ${v(name) === val ? 'selected' : ''}>${t}</option>`)}</select></label>`;
  return {
    title: `ألعاب ${NAMES[device]}`,
    html: html`${tabs(device)}<h1>ألعاب ${NAMES[device]}</h1>
      <form class="filters"><label class="field">ابحث في القائمة<input type="search" name="q" dir="auto" placeholder="الاسم بالإنجليزي" value="${v('q')}"></label>${select('genre', 'التصنيف', [['', 'كل التصنيفات'], ...d.genres.map((g) => [g, g])])}${select('only', 'التنزيل', [['', 'كل الألعاب'], ['pc', 'لها تنزيل على الكمبيوتر']])}${select('sort', 'الترتيب', [['', 'الأشهر'], ['name', 'حسب الاسم'], ['old', 'الأقدم'], ['new', 'الأحدث']])}</form>
      ${d.games.length ? html`<p class="muted" style="margin-bottom:16px">عدد الألعاب: ${number(d.total)}</p><div class="grid">${d.games.map(card)}</div>${d.more ? html`<p style="text-align:center;margin-top:32px"><button class="btn alt" id="more">اعرض أكثر</button></p>` : ''}`
        : html`<div class="empty" ${filtered ? '' : 'data-wait'}><h2>${filtered ? 'ما لقينا لعبة بهذي المواصفات' : 'نجهّز القائمة'}</h2><p class="muted">${filtered ? 'اكتب الاسم بالإنجليزي، أو شيل التصفية.' : 'أول مرة تاخذ دقيقة أو دقيقتين، وتطلع هنا لحالها.'}</p>${filtered ? html`<a class="btn" href="/playstation/${device}">اعرض القائمة كاملة</a>` : ''}</div>`}`,
    ready(root) {
      wireLocal(root);
      const f = $('.filters', root), apply = () => go(`/playstation/${device}?${new URLSearchParams([...new FormData(f)].filter(([, x]) => x.trim()))}`);
      f.onsubmit = (e) => { e.preventDefault(); apply(); };
      for (const s of $$('select', f)) s.onchange = apply;
      const wait = $('[data-wait]', root); if (wait) setTimeout(() => wait.isConnected && refresh(), 5000);
      let page = 0; const more = $('#more', root);
      if (more) more.onclick = () => act(more, async () => {
        const q = new URLSearchParams(query); q.set('page', ++page);
        const next = await api(`/playstation/${device}?${q}`).catch((e) => { page--; throw e; });
        $('.grid', root).insertAdjacentHTML('beforeend', html`${next.games.map(card)}`); wireLocal(root); more.hidden = !next.more;
      });
    },
  };
}

// كل محاكي وش يحتاج أول مرة، وكيف ينحط القرص
const PS3 = { first: 'أول مرة يطلب نظام بلايستيشن 3، وهو مجاني من سوني. حمّله من رابط صفحة البداية، ثم ثبّته من File ثم Install Firmware.', put: 'انسخ القرص بقارئ بلو راي متوافق، وحط مجلد اللعبة كامل أو ملف ISO في مجلد أقراصك.', how: 'https://rpcs3.net/quickstart', label: 'القارئات المتوافقة وصفحة البداية' };
const need = (device) => (device === 3 ? PS3 : { first: `أول مرة يطلب ملف BIOS، وتاخذه من جهاز ${NAMES[device]} حقك.`, put: 'انسخ القرص على الكمبيوتر، وحط الملف في مجلد أقراصك باسم اللعبة.', how: 'https://pcsx2.net/docs/setup/gather', label: 'كيف أنسخ القرص؟' });
// خطوات المحاكي جنب اللعبة: المحاكي، ثم قرصك، ثم التشغيل
async function emulatorBox(box, g) {
  const device = Number(box.dataset.device), base = `/local/emulator/${device}`, head = html`<div class="row between"><h2>محاكي ${NAMES[device]}</h2><span class="tag go">مجاني من قرصك</span></div>`;
  if (!state.local) { box.innerHTML = html`${head}<p>عندك قرص ${NAMES[device]} الأصلي؟ افتح البرنامج من جهازك وسجّل دخولك، وتطلع لك هنا خطوات تشغيله.</p>`; return; }
  const paint = async () => {
    const e = await emu(device);
    if (!box.isConnected) return;
    if (!e) { box.innerHTML = html`${head}<p>ما قدرنا نقرأ مجلد أقراصك. حدّث الصفحة وجرّب.</p>`; return; }
    const mine = e.discs.filter((x) => x.game === g.id), free = e.discs.filter((x) => x.game !== g.id);
    box.innerHTML = html`${head}${e.ready && mine.length ? html`<div class="row"><button class="btn" data-emu="${device}/game/${g.id}">شغّلها</button><button class="link" data-do="open">إعدادات ${e.name}</button></div>`
      : html`<ol class="steps"><li class="${e.ready ? 'ok' : ''}"><b>المحاكي</b><p>${e.ready ? html`${e.name} موجود على جهازك.` : html`نزّل ${e.name} من موقعه الرسمي، وهو مجاني. ثبّته، أو فك ضغطه في مجلد التنزيلات.`}</p><div class="row">${e.ready ? html`<button class="btn alt sm" data-do="open">افتحه واضبطه أول مرة</button>` : html`<a class="btn sm" href="${e.url}" target="_blank" rel="noopener">موقع ${e.name}</a>`}</div><p class="small muted">${need(device).first}</p>${device === 3 ? html`<p class="small muted">يحتاج جهاز قوي: الأفضل معالج 6 أنوية حديث ورام 16 جيجا.</p>` : ''}</li>
        <li class="${mine.length ? 'ok' : ''}"><b>قرصك الأصلي</b><p>${mine.length ? 'لقينا قرصها في مجلدك.' : need(device).put}</p><div class="row"><button class="btn alt sm" data-do="folder">افتح مجلد أقراصي</button><a class="link" href="${need(device).how}" target="_blank" rel="noopener">${need(device).label}</a></div>
        ${!mine.length && free.length ? html`<label class="field">اسم الملف مختلف؟ اختره<select data-pick><option value="">اختر ملف القرص</option>${free.map((x) => html`<option value="${x.file}">${x.file}</option>`)}</select></label>` : ''}</li></ol>`}<p class="err" role="alert"></p>`;
    wireLocal(box);
    const err = $('.err', box);
    for (const b of $$('[data-do]', box)) b.onclick = () => act(b, async () => { const r = await api(`${base}/${b.dataset.do}`, { method: 'POST' }); if (r.folder) toast('فتحنا مجلد أقراصك.'); }, err);
    const pick = $('[data-pick]', box); if (pick) pick.onchange = () => pick.value && act(pick, async () => { await api(`${base}/game/${g.id}`, { method: 'PUT', body: { file: pick.value } }); await paint(); }, err);
  };
  await paint();
  // لما يرجع للصفحة بعد ما يحط الملف
  const back = () => (box.isConnected ? !document.hidden && document.activeElement?.tagName !== 'SELECT' && paint() : removeEventListener('focus', back));
  addEventListener('focus', back);
}

export async function game({ id }) {
  const { game: g, on, release } = await api(`/playstation/game/${id}`), names = on.map((o) => NAMES[o.device]).join(' و');
  const name = g.alt ?? g.title;
  return {
    title: g.title,
    html: html`${tabs(on.length === 1 ? on[0].device : 0)}<div class="game mk">${cover(g.cover && img(g.cover, 'cover_big_2x'), g.title, true)}
      <div class="info"><h1 dir="auto">${g.title}</h1>
        <div class="buy"><div id="pc"></div>${g.pc || g.alt ? html`${g.get ? '' : html`<p><b>لها نسخة كمبيوتر</b>، بس ما لقينا لها متجر رسمي تنزل منه.</p>`}${release ? html`<a class="btn alt" href="/release/${g.id}">شف نسخة الكمبيوتر</a>` : ''}` : html`<p class="note"><b>تشتغل على جهاز ${names}.</b> ما لها نسخة كمبيوتر معروفة، بس تقدر تلعب قرصك الأصلي بالمحاكي.</p>`}
          ${g.stores.some((s) => s.name !== g.get?.name) ? html`<div class="row">${g.stores.filter((s) => s.name !== g.get?.name).map((s) => html`<a class="btn alt" href="${s.url}" target="_blank" rel="noopener">صفحتها في ${s.name}</a>`)}</div>` : ''}</div>
        ${on.map((o) => html`<section class="buy emu" data-device="${o.device}"></section>`)}
        <dl class="facts">${on.map((o) => html`<dt>${NAMES[o.device]}</dt><dd>${o.at === null ? 'التاريخ غير معروف' : date(o.at)}</dd>`)}${g.studio ? html`<dt>المطور</dt><dd><bdi>${g.studio}</bdi></dd>` : ''}${g.genres.length ? html`<dt>التصنيف</dt><dd>${g.genres.join('، ')}</dd>` : ''}</dl>
        ${about(g)}</div></div>
      <div id="specs"></div>
      ${g.shots.length ? html`<section class="sec"><header><h2>صور من اللعبة</h2></header><div class="shots">${g.shots.map((s) => html`<img src="${img(s, 'screenshot_big')}" alt="" loading="lazy">`)}</div></section>` : ''}
      <p class="small muted" style="margin-top:28px">المعلومات والصور من <a href="${g.url}" target="_blank" rel="noopener">IGDB.com</a></p>`,
    ready(root) {
      for (const s of $$('.emu', root)) emulatorBox(s, g);
      const box = $('#pc', root), app = g.get?.app; let last;
      loadSpecs($('#specs', root), app, 'مواصفات نسخة الكمبيوتر');
      if (!g.get) return;
      const paint = (pc) => {
        const has = app && pc.games.some((x) => x.id === app), dl = app && pc.downloads?.find((x) => x.id === app), own = app && pc.owned?.some((x) => x.id === app);
        const now = has ? 'play' : dl ? `dl${dl.done}${dl.paused}` : own ? 'get' : 'shop';
        if (now === last) return; last = now;
        box.innerHTML = html`${g.alt ? html`<p><b>لها نسخة كمبيوتر رسمية: <bdi>${g.alt}</bdi></b></p>` : ''}${has ? html`<button class="btn" data-launch="${app}">شغّلها</button>` : dl ? html`<b>تتنزّل الحين</b>${bar(dl)}` : own ? html`<button class="btn" id="get">نزّلها على جهازك</button><p class="small muted" style="margin-top:8px">نسخة الكمبيوتر، وهي في حسابك في Steam.</p>`
          : html`<a class="btn" href="${g.get.url}" target="_blank" rel="noopener">احصل عليها من ${g.get.name}</a><p class="small muted" style="margin-top:8px">${app && state.local ? 'هذي نسخة الكمبيوتر الرسمية. أول ما تصير في حسابك في Steam يطلع لك هنا زر التنزيل.' : 'هذي نسخة الكمبيوتر الرسمية، والتنزيل من المتجر نفسه.'}</p>`}`;
        wireLocal(box);
        const b = $('#get', box); if (b) b.onclick = () => act(b, () => installDialog(app, name, g.cover && img(g.cover, 'cover_big_2x')));
      };
      localGames().then((pc) => { if (box.isConnected) paint(pc); });
      if (state.local && app) { const t = setInterval(async () => { if (!box.isConnected) return clearInterval(t); if (!document.hidden) paint(await liveGames()); }, 2000); }
    },
  };
}

// ألعاب مجانية: تنزل من صاحبها وتشتغل بالمحاكي
export async function free() {
  const { games } = await api('/playstation/free'), load = () => (state.local ? api('/local/free').catch(() => null) : null);
  let now = await load();
  const button = (g, d) => {
    const e = now?.emulators[d], step = now?.games[g.id]?.[d];
    if (!now) return html`<a class="btn sm alt" href="${g.source}/releases" target="_blank" rel="noopener">من صفحة صاحبها</a>`;
    if (step === 'get') return html`<button class="btn sm" data-go="${d}/${g.id}/download">نزّلها</button>`;
    return html`${e.ready ? html`<button class="btn sm" data-go="${d}/${g.id}/play">${step === 'install' ? 'ثبّتها في المحاكي' : 'شغّلها'}</button>` : html`<a class="btn sm alt" href="${e.url}" target="_blank" rel="noopener">نزّل ${e.name}</a>`}<button class="link danger" data-go="${d}/${g.id}/delete">احذفها</button>`;
  };
  const rows = () => html`${games.map((g) => html`<article class="freegame"><div class="fcover"><img src="${g.cover}" alt=""></div><div class="stack">
      <div class="row between"><h2 dir="auto">${g.title}</h2><span class="tag go">مجانية</span></div><p>${g.about}</p><p class="small muted">${g.keys}</p>
      <ul class="devs">${g.devices.map((d) => html`<li><b>${NAMES[d]}</b><span class="row">${button(g, d)}</span></li>`)}</ul>
      <p class="small muted">من <bdi>${g.by}</bdi>، بترخيص <bdi>${g.license}</bdi>. <a href="${g.source}" target="_blank" rel="noopener">صفحتها الرسمية</a></p></div></article>`)}`;
  return {
    html: html`${tabs('free')}<h1>ألعاب مجانية للمحاكيات</h1><p class="lead">سواها أصحابها ونشروها مجانًا، فما تحتاج قرص. نزّل اللعبة، وشغّلها بمحاكي جهازها.</p>
      ${now ? html`<div class="emus">${[1, 2, 3].map((d) => html`<span class="tag ${now.emulators[d].ready ? 'go' : ''}">${now.emulators[d].name}: ${now.emulators[d].ready ? 'موجود' : 'ما هو مثبّت'}</span>`)}</div>
        <p class="small muted">المحاكي نفسه يحتاج إعداد أول مرة: BIOS من جهازك لبلايستيشن 1 و2، ونظام سوني المجاني لبلايستيشن 3.</p>` : html`<p class="note">افتح البرنامج من جهازك وسجّل دخولك، وتنزل الألعاب وتشتغل من هنا.</p>`}<p class="err" role="alert"></p><div id="free" class="stack">${rows()}</div>`,
    ready(root) {
      const box = $('#free', root), err = $('.err', root);
      const wire = () => { for (const b of $$('[data-go]', box)) b.onclick = () => {
        const [d, id, what] = b.dataset.go.split('/'), old = b.textContent;
        if (what === 'download') b.textContent = 'تتنزّل…';
        act(b, async () => {
          try {
            const r = await api(what === 'delete' ? `/local/free/${d}/${id}` : `/local/free/${b.dataset.go}`, { method: what === 'delete' ? 'DELETE' : 'POST' });
            toast(what === 'download' ? 'نزلت.' : what === 'delete' ? 'انحذفت.' : r.installing ? 'وافق على التثبيت في نافذة RPCS3، ثم ارجع هنا.' : 'المحاكي يفتح الحين…');
          } finally { b.textContent = old; }
          await paint();
        }, err);
      }; };
      const paint = async () => { now = await load(); if (box.isConnected) { box.innerHTML = rows(); wire(); } };
      wire();
      const back = () => (box.isConnected ? !document.hidden && !$('[data-go]:disabled', box) && paint() : removeEventListener('focus', back));
      if (state.local) addEventListener('focus', back);
    },
  };
}
