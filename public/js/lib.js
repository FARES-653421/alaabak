class Raw { constructor(s) { this.s = s; } toString() { return this.s; } }
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const out = (v) => (v == null || v === false ? '' : Array.isArray(v) ? v.map(out).join('') : v instanceof Raw ? v.s : esc(v));
// كل قيمة داخل القالب تتعقّم تلقائيًا
export const html = (parts, ...vals) => new Raw(parts.reduce((a, p, i) => a + out(vals[i - 1]) + p));

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
export const state = { user: null, payments: 'test', local: false, desktop: false };
// الموقع العام يستخدم نفس البطاقات بروابط مختلفة
export const paths = { release: (id) => `/release/${id}`, retro: (id) => `/playstation/game/${id}`, game: (s) => `/game/${s}`, play: (s) => `/play/${s}` };

export async function api(path, { method = 'GET', body, file } = {}) {
  let res;
  try {
    res = await fetch(`/api${path}`, { method, headers: file ? { 'Content-Type': 'application/octet-stream' } : body ? { 'Content-Type': 'application/json' } : {}, body: file ?? (body ? JSON.stringify(body) : undefined) });
  } catch { throw new Error('ما قدرنا نوصل للخادم. تأكد من اتصالك وجرّب.'); }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.error ?? 'صار خطأ. جرّب مرة ثانية.'), { status: res.status });
  return data;
}

export async function syncState() { const me = await api('/auth/me'); state.user = me.user; state.payments = me.payments; state.local = me.local; state.desktop = me.desktop; }

const num = new Intl.NumberFormat('ar-SA-u-nu-latn', { maximumFractionDigits: 2 });
export const number = (n) => num.format(n);
export const money = (h) => `${num.format(h / 100)} ريال`;
export const date = (t) => new Intl.DateTimeFormat('ar-SA-u-nu-latn-ca-gregory', { dateStyle: 'medium' }).format(t);
export const stars = (n) => html`<span class="stars" role="img" aria-label="${n} من 5">${'★'.repeat(n)}${'☆'.repeat(5 - n)}</span>`;

// الصور اللي ما تنفتح تنشال ويبقى الاسم، والصور العريضة تنعرض كاملة بدون قص
const found = new Map(); let queue = Promise.resolve();
// غلاف مو محفوظ عند Steam: ندوّر عليه في IGDB برقم اللعبة، ثم بالاسم. وحدة وحدة عشان ما نضغط على المصدر
function findCover(id, title) {
  const clean = (t) => t.replace(/[®™©]/g, '').replace(/[’]/g, "'").replace(/\s+/g, ' ').trim(), key = (t) => clean(t).toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
  if (!found.has(id)) found.set(id, queue = queue.then(async () => {
    const { games } = await api(`/releases?q=${encodeURIComponent(clean(title))}`);
    const g = games.find((x) => x.cover && x.stores.some((s) => s.app === id)) ?? games.find((x) => x.cover && key(x.title) === key(title));
    return g ? img(g.cover, 'cover_big_2x') : null;
  }).catch(() => null));
  return found.get(id);
}
document.addEventListener('error', async (e) => {
  const i = e.target;
  if (!i.matches?.('.cover img')) return;
  const box = i.parentElement, id = i.getAttribute('src').match(/^\/api\/local\/(?:cover|wide)\/([\w-]+)$/)?.[1];
  i.remove();
  const src = id && await findCover(id, $('span', box).textContent || box.closest('button')?.querySelector('b, bdi')?.textContent || '');
  if (src && box.isConnected) { const n = new Image(); n.alt = ''; n.src = src; box.append(n); }
}, true);
document.addEventListener('load', (e) => { const i = e.target; if (i.matches?.('.cover img') && i.src.includes('/api/local/') && i.naturalWidth > i.naturalHeight) i.parentElement.classList.add('wide'); }, true);

let timer;
export function toast(msg, bad = false) {
  const t = $('#toast'); t.textContent = msg; t.className = `toast on${bad ? ' bad' : ''}`;
  clearTimeout(timer); timer = setTimeout(() => t.classList.remove('on'), 3800);
}
// يشغّل إجراء ويقفل الزر لين يخلص، ويعرض الخطأ
export async function act(btn, fn, errorBox) {
  if (btn) btn.disabled = true;
  if (errorBox) errorBox.textContent = '';
  try { return await fn(); } catch (e) {
    if (e.status === 401 && !location.pathname.startsWith('/login')) return go(`/login?next=${encodeURIComponent(location.pathname + location.search)}`);
    if (errorBox) errorBox.textContent = e.message; else toast(e.message, true);
  } finally { if (btn) btn.disabled = false; }
}
export const go = (path, replace = false) => { history[replace ? 'replaceState' : 'pushState']({}, '', path); dispatchEvent(new Event('navigate')); };
export const refresh = () => dispatchEvent(new CustomEvent('navigate', { detail: 'keep' }));

export function price(g) {
  if (g.finalPrice === 0) return html`<span class="price">مجانية</span>`;
  return html`<span class="price">${g.discount ? html`<s>${money(g.price)}</s>` : ''}<span>${money(g.finalPrice)}</span>${g.discount ? html`<span class="off">خصم ${g.discount}%</span>` : ''}</span>`;
}
const safe = (c) => (/^#[0-9A-F]{6}$/i.test(c) ? c : '#231942');
export const shell = (g) => `--shell:${safe(g.shell)}`;
const ICON = { play: 'M8 5v14l11-7z', shop: 'M7 8V7a5 5 0 0 1 10 0v1h3l-1 13H5L4 8zm2 0h6V7a3 3 0 0 0-6 0z', get: 'M11 4h2v8h3.500L12 17l-4.500-5H11zM5 18h14v2H5z' };
export const icon = (n) => html`<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path fill="currentColor" d="${ICON[n]}"/></svg>`;
// الغلاف: صورة اللعبة نفسها. لو ما لها صورة يطلع اسمها مكانها
export const cover = (src, title, eager) => html`<div class="cover"><span dir="auto" aria-hidden="true">${title}</span>${src ? html`<img src="${src}" alt="" ${eager ? '' : 'loading=lazy'}>` : ''}</div>`;
// أيقونات القائمة، خطوط مرسومة هنا
const LINES = {
  home: 'M4 11l8-7 8 7v9h-5v-6H9v6H4z', gift: 'M4 11h16v9H4zM3 7h18v4H3zM12 7v13M12 7c-2-5-7-4-5 0M12 7c2-5 7-4 5 0', spark: 'M12 3l2.200 6.800L21 12l-6.800 2.200L12 21l-2.200-6.800L3 12l6.800-2.200z', shelf: 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z',
  down: 'M12 4v11M7 11l5 5 5-5M4 20h16', heart: 'M12 20C5 15 3 11 4 8c1.300-3.500 6-3.500 8 0 2-3.500 6.700-3.500 8 0 1 3-1 7-8 12z', disc: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 9.500a2.500 2.500 0 1 0 0 5 2.500 2.500 0 0 0 0-5z', pad: 'M7 7h10c3 0 4 4 4.500 8 .200 3-2.500 3-4 1l-1.500-2H8l-1.500 2c-1.500 2-4.200 2-4-1C3 11 4 7 7 7zM8 9.500v3M6.500 11h3M16 11h.01', cart: 'M4 5h2l2 10h9l2-7H7M9 19h.01M16 19h.01', user: 'M12 4a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM5 20c1-5 13-5 14 0',
};
export const line = (n) => html`<svg class="ln" viewBox="0 0 24 24" width="21" height="21" aria-hidden="true"><path d="${LINES[n]}"/></svg>`;
const gcard = ({ href, src, title, meta, action }) => html`<article class="gcard">${href ? html`<a href="${href}" aria-label="${title}">${cover(src, title)}</a>` : cover(src, title)}
  <div class="under"><div class="words"><h3 dir="auto" title="${title}">${href ? html`<a href="${href}" tabindex="-1">${title}</a>` : title}</h3><div class="small muted">${meta}</div></div>${action ?? ''}</div></article>`;
const round = (kind, attr, label) => html`<button class="round ${kind}" ${attr} title="${label}" aria-label="${label}">${icon(kind)}</button>`;
export const tape = (g) => gcard({ href: paths.game(g.slug), src: g.cover, title: g.title, meta: price(g), action: g.playable && g.finalPrice === 0 ? html`<a class="round play" href="${paths.play(g.slug)}" title="العب ${g.title}" aria-label="العب ${g.title}">${icon('play')}</a>` : '' });

// ألعاب السوق (صورها من IGDB)
export const img = (id, size) => `https://images.igdb.com/igdb/image/upload/t_${size}/${id}.jpg`;
export const isPc = (g) => g.pc !== false && g.pc !== 0;
const steamApp = (g) => new Raw(String(g.stores?.find((s) => /^\d{1,8}$/.test(s.app ?? ''))?.app ?? ''));
// السعر يتعبّى بعد ما تفتح الصفحة
const tag = (p) => html`${p.off ? html`<s>${money(p.price)}</s> ` : ''}<b>${money(p.final)}</b>${p.off ? html` <span class="off">خصم ${p.off}%</span>` : ''}`;
export const priceBox = (g) => (g.free || !String(steamApp(g)) ? '' : html`<span class="price" data-price="${steamApp(g)}"></span>`);
export async function fillPrices(root) {
  const boxes = $$('[data-price]:empty', root); if (!boxes.length) return;
  const p = await api(`/prices?apps=${[...new Set(boxes.map((b) => b.dataset.price))].join(',')}`).catch(() => ({}));
  for (const b of boxes) if (p[b.dataset.price]) { b.innerHTML = tag(p[b.dataset.price]); b.title = 'السعر في Steam، المتجر السعودي'; }
}
// بطاقة لعبة مع سعرها، وزر تشغيل أو تنزيل إذا هي عندك
export const releaseOwn = (g, pc) => {
  const app = String(steamApp(g)), here = pc?.games?.find((x) => x.id === app || x.release === g.id), mine = !here && app && pc?.owned?.some((x) => x.id === app);
  return gcard({ href: paths.release(g.id), src: g.cover && img(g.cover, 'cover_big_2x'), title: g.title, meta: here ? html`<b class="free">عندك ومثبّتة</b>` : mine ? html`<b class="free">في حسابك</b>` : html`${g.at > Date.now() ? 'تنزل ' : ''}${date(g.at)}<br>${g.free ? html`<b class="free">مجانية</b>` : priceBox(g)}`,
    action: here ? round('play', new Raw(`data-launch="${lid(here)}"`), `شغّل ${g.title}`) : mine ? round('get', new Raw(`data-install="${app}"`), `نزّل ${g.title}`) : '' });
};
export const release = (g) => gcard({ href: paths.release(g.id), src: g.cover && img(g.cover, 'cover_big_2x'), title: g.title, meta: isPc(g) ? html`${g.free ? html`<b class="free">مجانية</b> ` : ''}${date(g.at)}${g.stores.length ? html`<br><bdi>${g.stores.slice(0, 2).map((s) => s.name).join('، ')}</bdi>` : ''}` : 'بلايستيشن 5 وإكس بوكس بس' });

// وصف اللعبة بالعربي، والأصل تحته لمن يبغاه
export const about = (g) => (g.ar ? html`<div class="prose"><p dir="rtl">${g.ar}</p>${g.summary ? html`<details class="orig"><summary>${g.arMachine ? 'ترجمة آلية، شف النص الأصلي' : 'النص الأصلي بالإنجليزي'}</summary><p dir="auto">${g.summary}</p></details>` : ''}</div>` : g.summary ? html`<p class="prose" dir="auto">${g.summary}</p>` : '');
// مواصفات التشغيل: الأقل والمناسب جنب بعض
export const specs = (s, title = 'مواصفات تشغيل اللعبة') => {
  const min = s?.min ?? [], rec = s?.rec ?? []; if (!min.length && !rec.length) return '';
  // الرقم مع وحدته ما ينعكس داخل الكلام العربي
  const tidy = (v) => v.replace(/ or | ?\|\| ?/gi, ' / ').replace(/(\d[\d.,]*)\s*(GB|MB|TB|GHz|MHz)\b/gi, '\u2066$1 $2\u2069');
  const names = [...new Set([...min, ...rec].map((x) => x[0]).filter(Boolean))], of = (l, n) => l.filter((x) => x[0] === n).map((x) => tidy(x[1])).join('، '), notes = [...new Set([...min, ...rec].filter((x) => !x[0]).map((x) => x[1]))];
  return html`<section class="sec specs"><header><h2>${title}</h2></header><div class="panel scroll"><table><thead><tr><th></th><th>الحد الأدنى</th>${rec.length ? html`<th>الموصى بها</th>` : ''}</tr></thead><tbody>${names.map((n) => html`<tr><th scope="row">${n}</th><td dir="auto">${of(min, n) || 'ما ذكروه'}</td>${rec.length ? html`<td dir="auto">${of(rec, n) || 'ما ذكروه'}</td>` : ''}</tr>`)}</tbody></table></div>${notes.length ? html`<p class="small muted">${notes.join('. ')}.</p>` : ''}<p class="small muted">المواصفات من صفحة اللعبة في Steam.</p></section>`;
};
// يعبّي المواصفات بعد ما تفتح الصفحة، عشان ما تتأخر
export const loadSpecs = (box, app, title, also) => { if (box && app) api(`/specs/${Number(app)}`).then((s) => { if (box.isConnected) { box.innerHTML = specs(s, title); also?.(s); } }, () => {}); };

// ألعاب بلايستيشن القديمة
// pc: ألعاب جهازه من Steam. المثبّتة تشتغل، واللي في حسابه تنزل، والباقي يروح لمتجرها الرسمي
// emu: الأقراص اللي في مجلده، والمحاكي جاهز
const retroAction = (g, pc) => {
  if (pc?.emu?.ready && pc.emu.discs.some((x) => x.game === g.id)) return round('play', new Raw(`data-emu="${Number(pc.emu.device)}/game/${Number(g.id)}"`), `شغّل ${g.title} بالمحاكي`);
  const app = g.get?.app, has = (l) => app && l?.some((x) => x.id === app);
  if (!g.get) return '';
  if (has(pc?.games)) return round('play', new Raw(`data-launch="${Number(app)}"`), `شغّل ${g.title}`);
  if (has(pc?.owned)) return round('get', new Raw(`data-install="${Number(app)}"`), `نزّل ${g.title}`);
  return html`<a class="round shop" href="${g.get.url}" target="_blank" rel="noopener" title="احصل على ${g.title} من ${g.get.name}" aria-label="احصل على ${g.title} من ${g.get.name}">${icon('shop')}</a>`;
};
export const retro = (g, pc) => gcard({ action: retroAction(g, pc), href: paths.retro(g.id), src: g.cover && img(g.cover, 'cover_big_2x'), title: g.title, meta: html`${g.devices ? g.devices.map((d) => `بلايستيشن ${d}`).join('، ') : g.at === null ? 'التاريخ غير معروف' : String(new Date(g.at).getUTCFullYear())}${g.alt ? html`<br>على الكمبيوتر: <bdi>${g.alt}</bdi>` : g.pc ? html`<br>ولها نسخة كمبيوتر` : ''}` });

// ألعاب Steam المثبّتة على جهاز صاحب البرنامج
// نتذكر التنزيلات اللي مرّت علينا، عشان نعرف اللي خلصت منها. تبقى آخر 20 في هذا المتصفح
const memory = (k, v) => { try { if (v === undefined) return JSON.parse(localStorage.getItem(k)) ?? []; localStorage.setItem(k, JSON.stringify(v)); } catch { /* التخزين مقفول */ } return []; };
export const finished = () => memory('alaabak-done');
function remember(d) {
  const open = (d.downloads ?? []).map((g) => g.id), ended = memory('alaabak-open').filter((id) => !open.includes(id) && d.games.some((g) => g.id === id));
  if (ended.length) memory('alaabak-done', [...ended.map((id) => ({ id, at: Date.now() })), ...finished().filter((f) => !ended.includes(f.id))].slice(0, 20));
  memory('alaabak-open', open);
  return ended;
}
export const localGames = async () => {
  if (!state.local) return { games: [] };
  const d = await api('/local/games').catch(() => null);
  if (!d) return { games: [] };
  for (const id of remember(d)) toast(`خلص تنزيل ${d.games.find((g) => g.id === id).title}.`);
  return d;
};
// رقم Steam، أو gog- ورقمها
const lid = (g) => new Raw(String(g.id).match(/^(?:gog-)?\d{1,20}$/)?.[0] ?? '0');
const localArt = (g) => (g.art ? img(g.art, 'cover_big_2x') : g.cover ?? `/api/local/cover/${lid(g)}`);
// بطاقة «تابع اللعب»: صورة اللعبة العريضة، والغلاف واسمها فوقها
export const wideTile = (g) => html`<article class="wcard"><button data-launch="${lid(g)}" aria-label="شغّل ${g.title}"><span class="cover back"><span></span><img src="${g.from ? localArt(g) : `/api/local/wide/${lid(g)}`}" alt=""></span><span class="cover front"><span aria-hidden="true"></span><img src="${localArt(g)}" alt=""></span><span class="wtxt"><b dir="auto">${g.title}</b><span class="small">${g.lastPlayed ? `لعبتها ${date(g.lastPlayed)}` : 'ما لعبتها للحين'}${g.from ? ` · ${g.from}` : ''}</span></span><span class="go">${icon('play')}</span></button></article>`;
export const quickTile = (g) => html`<button class="quick" data-launch="${lid(g)}" title="شغّل ${g.title}"><span class="cover"><span></span><img src="${localArt(g)}" alt=""></span><bdi>${g.title}</bdi></button>`;
export const localTile = (g, install) => gcard({ src: localArt(g), title: g.title, meta: install ? 'في حسابك' : g.lastPlayed ? `لعبتها ${date(g.lastPlayed)}` : 'ما لعبتها للحين',
  action: install ? round('get', new Raw(`data-install="${Number(g.id)}"`), `نزّل ${g.title}`) : round('play', new Raw(`data-launch="${lid(g)}"`), `شغّل ${g.title}`) });
export const gig = (b) => (b >= 1073741824 ? `${(b / 1073741824).toFixed(b < 107374182400 ? 2 : 1).replace(/\.?0+$/, '')} جيجا` : `${number(b ? Math.max(1, Math.round(b / 1048576)) : 0)} ميجا`);
// السرعة من عدد البايتات اللي وصلت في آخر 10 ثواني
const track = new Map();
export function rate(g) {
  const now = Date.now(), t = track.get(g.id) ?? track.set(g.id, []).get(g.id), last = t.at(-1);
  if (last && g.done < last.b) t.length = 0;
  if (!last || now - last.at > 700) t.push({ at: now, b: g.done });
  while (t.length > 2 && now - t[1].at > 10000) t.shift();
  const f = t[0], e = t.at(-1);
  return e.at - f.at > 1500 ? (e.b - f.b) / ((e.at - f.at) / 1000) : null; // null: للحين نقيس
}
export const speedText = (g, r) => (g.paused ? 'متوقفة' : r === null ? 'نقيسها' : r > 0 ? `${(r / 1048576).toFixed(1)} ميجا في الثانية` : 'ما يوصل شيء الحين');
// نبدّل الأرقام بس ونترك الأزرار مكانها، عشان ما تضيع الضغطة. ترجع false إذا القائمة نفسها تغيّرت
export function swap(root, markup) {
  const t = document.createElement('template'); t.innerHTML = markup;
  const ids = (n) => $$('[data-remove]', n).map((b) => b.dataset.remove).join(), sel = '.pct, .bar, .dlstats, .dlfacts', a = $$(sel, root), b = $$(sel, t.content);
  if (!a.length || a.length !== b.length || ids(root) !== ids(t.content)) return false;
  a.forEach((n, i) => { if (n.matches('.bar')) { n.setAttribute('aria-valuenow', b[i].getAttribute('aria-valuenow')); n.firstElementChild.style.width = b[i].firstElementChild.style.width; } else n.innerHTML = b[i].innerHTML; });
  return true;
}
// قراءة سريعة كل ثانية. لما تختفي لعبة من التنزيلات نرجع للقائمة الكاملة عشان نعرف خلصت أو انحذفت
let lastFull = null;
export async function liveGames() {
  if (!state.local) return { games: [] };
  if (lastFull) { const p = await api('/local/progress').catch(() => null), ids = (l) => l.map((g) => g.id).sort().join(); if (p?.downloads.length && ids(p.downloads) === ids(lastFull.downloads ?? [])) return (lastFull = { ...lastFull, downloads: p.downloads }); }
  return (lastFull = await localGames());
}
const many = (n, one, two, few) => (n === 1 ? one : n === 2 ? two : n <= 10 ? `${n} ${few}` : `${n} ${one}`);
export const left = (s) => { const m = Math.max(1, Math.round(s / 60)), h = Math.floor(m / 60), r = m % 60, mins = many(r, 'دقيقة', 'دقيقتين', 'دقايق'); return s < 60 ? 'أقل من دقيقة' : !h ? mins : `${many(h, 'ساعة', 'ساعتين', 'ساعات')}${r ? ` و${mins}` : ''}`; };
export const bar = (g) => { const r = g.paused ? 0 : rate(g); return html`<div class="bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${g.percent}" aria-label="تنزيل ${g.title}"><i style="width:${g.percent}%"></i></div>
  <div class="dlfacts small"><b>${g.percent}%</b><span>${g.size ? `${gig(g.done)} من ${gig(g.size)}` : 'Steam يجهّز التنزيل'}</span><span>${g.size ? speedText(g, r) : ''}</span><span>${r && g.size > g.done ? `باقي ${left((g.size - g.done) / r)}` : ''}</span></div>`; };
const diskName = (p) => (/^[a-z]:/i.test(p) ? `القرص ${p[0].toUpperCase()}` : p);
// زر حذف التنزيل: ضغطة تسأل، والثانية تحذف
export const removeButton = (id) => html`<button class="link danger" data-remove="${id}">حذف التنزيل</button>`;
export function wireRemove(root, done, err) {
  for (const b of $$('[data-remove]', root)) b.onclick = () => {
    if (!b.dataset.sure) { b.dataset.sure = 1; b.textContent = 'متأكد؟ احذف اللي نزل'; setTimeout(() => { if (b.isConnected && !b.disabled) { delete b.dataset.sure; b.textContent = 'حذف التنزيل'; } }, 6000); return; }
    b.textContent = 'نحذف ونعيد فتح Steam…';
    act(b, async () => { try { await api(`/local/download/${b.dataset.remove}`, { method: 'DELETE' }); } catch (e) { delete b.dataset.sure; b.textContent = 'حذف التنزيل'; throw e; } toast('انحذف التنزيل ورجعت المساحة.'); done(); }, err);
  };
}
// نافذة التنزيل: الحجم والمساحة قبل، والتقدم بعد
export async function installDialog(id, title, src) {
  const info = await api(`/local/install/${id}`), need = info.size, dlSize = info.download > need * 1.2 ? need : info.download, best = [...info.drives].sort((a, b) => b.free - a.free)[0];
  const fits = (d) => !need || d.free > need * 1.02;
  const d = dialog(html`<div class="inst"><div class="side">${cover(src, title, true)}</div><div class="stack"><h2 dir="auto">${title}</h2><div id="ibody" class="stack">
    <dl class="facts"><dt>حجم التنزيل</dt><dd>${dlSize ? `تقريبًا ${gig(dlSize)}` : 'يطلع في Steam'}</dd><dt>تاخذ من القرص</dt><dd>${need ? `تقريبًا ${gig(need)}` : 'تطلع في Steam'}</dd></dl>
    <div class="stack drives" ${info.direct ? 'role=radiogroup aria-label=القرص' : ''}>${info.drives.map((x) => html`<label class="drive"><div class="row between"><span class="row">${info.direct ? html`<input type="radio" name="lib" value="${x.path}" ${x === best && fits(x) ? 'checked' : ''} ${fits(x) ? '' : 'disabled'}>` : ''}<b>${diskName(x.path)}</b></span><span class="tag ${fits(x) ? 'go' : 'bad'}">${need ? (fits(x) ? (x === best ? 'أوسع قرص' : 'تكفي') : 'ما تكفي') : x === best ? 'أوسع قرص' : ''}</span></div>
      <div class="bar disk"><i style="width:${Math.round((1 - x.free / x.total) * 100)}%"></i>${need && fits(x) ? html`<u style="width:${Math.max(1, Math.round(need / x.total * 100))}%"></u>` : ''}</div><p class="small muted">فاضي ${gig(x.free)} من ${gig(x.total)}${need && fits(x) ? `، ويبقى ${gig(x.free - need)} بعد التنزيل` : ''}</p></label>`)}</div>
    ${info.direct ? html`<p class="small muted">${info.remembers ? 'نقفل Steam ونفتحه لحاله ثواني، ثم يبدأ التنزيل.' : 'بنقفل Steam ونفتحه، وممكن يطلب منك كلمة المرور لأنه ما يتذكر دخولك.'}</p>` : ''}
    ${need && !info.drives.some(fits) ? html`<p class="note">ما فيه قرص فيه مساحة تكفي. احذف شيء أول، وبعدها نزّلها.</p>` : ''}
    <div class="row"><button class="btn" id="igo">ابدأ التنزيل</button><button class="btn alt" data-close>إلغاء</button>${info.direct ? html`<button class="link" id="iold">نزّلها بنافذة Steam</button>` : ''}</div><p class="err" role="alert"></p></div></div></div>`, true);
  const body = $('#ibody', d);
  const begin = (library) => async () => {
    if (library) body.insertAdjacentHTML('beforeend', html`<p id="iwait"><b>نجهّز التنزيل ونعيد فتح Steam.</b> ياخذ أقل من دقيقة.</p>`);
    try { await api(`/local/install/${id}`, { method: 'POST', body: library ? { library } : undefined }); } catch (e) { $('#iwait', d)?.remove(); throw e; }
    let seen = false;
    body.innerHTML = html`<p>${library ? html`<b>انضافت للتنزيل.</b> Steam يفتح في الخلفية، والتقدم يطلع هنا لحاله.` : html`<b>باقي موافقتك في نافذة Steam.</b> اختر القرص واضغط تثبيت، والتقدم يطلع هنا لحاله.`}</p><div class="row"><button class="btn alt" id="iclose">إغلاق</button></div>`;
    $('#iclose', d).onclick = () => d.close();
    const tick = async () => {
      if (!d.isConnected) return;
      if ($('[data-remove]:disabled, [data-remove][data-sure]', body)) return setTimeout(tick, 1500); // لا نبدّل الزر وهو يسأل أو يحذف
      const pc = await liveGames(), g = pc.downloads?.find((x) => x.id === String(id)), ok = pc.games.some((x) => x.id === String(id));
      if (ok) { body.innerHTML = html`<p><b>خلص التنزيل، واللعبة جاهزة.</b></p><div class="row"><button class="btn" data-launch="${id}">شغّلها</button><button class="btn alt" id="iclose">إغلاق</button></div>`; wireLocal(body); $('#iclose', d).onclick = () => { d.close(); refresh(); }; return; }
      if (!g && seen) { body.innerHTML = html`<p class="note">Steam شال اللعبة من التنزيلات. تأكد أنها في الحساب اللي داخل به الحين.</p><div class="row"><button class="btn alt" id="iclose">إغلاق</button></div>`; $('#iclose', d).onclick = () => d.close(); return; }
      if (g && seen && swap(body, html`${bar(g)}${removeButton(id)}`)) { /* تحدّثت الأرقام */ }
      else if (g) { seen = true; body.innerHTML = html`<div>${bar(g)}</div><p class="small muted">تقدر تقفل هذي النافذة، والتنزيل يكمّل.</p><div class="row"><button class="btn alt" id="iclose">كمّل في الخلفية</button><a class="link" href="/downloads" id="iall">كل التنزيلات</a><button class="link" id="ist">إيقاف أو إلغاء</button>${removeButton(id)}</div>`; wireRemove(body, () => { d.close(); refresh(); }, err); $('#iclose', d).onclick = () => { d.close(); refresh(); }; $('#iall', d).onclick = () => d.close(); $('#ist', d).onclick = (x) => steamOpen(x.currentTarget, 'downloads', 'فتحنا التنزيلات في Steam.'); }
      setTimeout(tick, g ? 1000 : 2000);
    };
    setTimeout(tick, 2000);
  };
  const go = $('#igo', d), old = $('#iold', d), err = $('.err', d);
  go.onclick = () => { const lib = info.direct ? $('[name=lib]:checked', d)?.value : null; if (info.direct && !lib) { err.textContent = 'اختر قرص فيه مساحة تكفي.'; return; } act(go, begin(lib), err); };
  if (old) old.onclick = () => act(old, begin(null), err);
}
export const steamOpen = (b, path, msg) => act(b, async () => { await api(`/local/${path}`, { method: 'POST' }); toast(msg); await new Promise((ok) => setTimeout(ok, 2000)); });
export function wireLocal(root) {
  for (const b of $$('[data-emu]', root)) b.onclick = () => act(b, async () => { await api(`/local/emulator/${b.dataset.emu}/play`, { method: 'POST' }); toast('المحاكي يفتح الحين…'); await new Promise((ok) => setTimeout(ok, 3000)); });
  for (const b of $$('[data-install]', root)) b.onclick = () => act(b, () => installDialog(b.dataset.install, $('h3', b.closest('.gcard')).textContent, $('.cover img', b.closest('.gcard'))?.getAttribute('src')));
  for (const b of $$('[data-launch]', root)) b.onclick = () => act(b, async () => { const r = await api(`/local/launch/${b.dataset.launch}`, { method: 'POST' }); toast(r.from ? `${r.from} يشغّل ${r.title}…` : `تشتغل الحين: ${r.title}`); await new Promise((ok) => setTimeout(ok, 3000)); });
}
export const empty = (title, text, href, label) => html`<div class="empty"><h2>${title}</h2><p class="muted">${text}</p><a class="btn" href="${href}">${label}</a></div>`;

// جهاز اللعب: الأزرار ترسل رسائل للعبة داخل الإطار
export const device = (inner) => html`<div class="device"><div class="pad">${[['up', 'فوق'], ['left', 'يسار'], ['right', 'يمين'], ['down', 'تحت']].map(([k, l]) => html`<button class="${k}" data-pad="${k}" aria-label="${l}"></button>`)}<i></i></div><div class="screen">${inner}</div><button class="abtn" data-pad="a">اضغط</button></div>`;
export function load(root, { url, title }) {
  const f = document.createElement('iframe');
  f.setAttribute('sandbox', 'allow-scripts allow-pointer-lock');
  f.allow = 'autoplay; fullscreen; gamepad'; f.title = title; f.src = url;
  f.onload = () => f.focus();
  $('.screen', root).replaceChildren(f);
}
export function wirePad(root) {
  for (const b of $$('[data-pad]', root)) {
    const send = (down) => $('iframe', root)?.contentWindow.postMessage({ type: 'pad', key: b.dataset.pad, down }, '*');
    b.onpointerdown = (e) => { e.preventDefault(); b.setPointerCapture(e.pointerId); send(true); };
    b.onpointerup = b.onpointercancel = () => send(false);
    b.onkeydown = (e) => { if ([' ', 'Enter'].includes(e.key)) { e.preventDefault(); if (!e.repeat) send(true); } };
    b.onkeyup = (e) => { if ([' ', 'Enter'].includes(e.key)) send(false); };
    b.oncontextmenu = (e) => e.preventDefault();
  }
}
export function dialog(content, wide) {
  const d = document.createElement('dialog');
  if (wide) d.className = 'wide';
  d.innerHTML = content; document.body.append(d);
  d.addEventListener('close', () => d.remove()); d.showModal();
  $('[data-close]', d)?.addEventListener('click', () => d.close());
  return d;
}
export const preview = (info) => {
  const d = dialog(html`<div class="stack"><div class="row" style="justify-content:space-between"><h2>${info.title}</h2><button class="btn alt sm" data-close>إغلاق</button></div>${device('')}<p class="muted small">${info.controls}</p></div>`, true);
  wirePad(d); load(d, info);
};

// الخلفية المتحركة: أشكال أجهزة تحكم مرسومة هنا، مو من أي لعبة أو شركة
const SHAPES = [
  '<path d="M20 20h24c10 0 14 9 16 20 1 8-8 11-13 4l-5-7H22l-5 7c-5 7-14 4-13-4 2-11 6-20 16-20zM17 25v8M13 29h8M43 27h.1M48 31h.1"/>',
  '<path d="M24 6h16v18h18v16H40v18H24V40H6V24h18z"/><path d="M32 13v2M32 49v2M13 32h2M49 32h2"/>',
  '<circle cx="32" cy="14" r="9"/><path d="M32 23v20M12 43h40l4 14H8zM44 43v-4h6v4"/>',
  '<path d="M12 10h12v6h16v-6h12v6h6v18h-6v6h-6v6h-6v6h-6v6h-4v-6h-6v-6h-6v-6h-6v-6H6V16h6z"/>',
  '<rect x="8" y="8" width="48" height="48" rx="9"/><rect x="16" y="13" width="32" height="32" rx="6"/><path d="M26 33l6-8 6 8"/>',
];
export function backdrop() {
  const el = document.createElement('div'); el.className = 'sky'; el.setAttribute('aria-hidden', 'true');
  // [الشكل، المكان، الحجم، المدة، اللون]
  const bits = [[0, 4, 92, 34, 0], [3, 13, 44, 25, 1], [1, 23, 60, 30, 1], [4, 34, 50, 38, 0], [2, 45, 64, 33, 1], [3, 55, 36, 23, 0], [0, 64, 74, 36, 1], [1, 74, 46, 27, 0], [2, 84, 76, 40, 0], [4, 92, 56, 29, 1]];
  el.innerHTML = `<b></b><b></b><b></b><div class="floor"><i></i></div>${bits.map(([n, x, w, t, c], i) => `<svg viewBox="0 0 64 64" style="--x:${x}%;--w:${w}px;--t:${t}s;--d:-${(i * 7.3) % t}s;--c:${c ? '#A56BFF' : '#4F9BFF'};--o:${w > 60 ? 0.36 : 0.28}">${SHAPES[n]}</svg>`).join('')}`;
  document.body.prepend(el);
  const button = document.querySelector('#motion'), root = document.documentElement;
  let calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  try { const saved = localStorage.getItem('motion'); if (saved) calm = saved === 'off'; } catch { /* التخزين مقفول */ }
  const show = () => { root.classList.toggle('calm', calm); if (button) button.textContent = calm ? 'شغّل حركة الخلفية' : 'وقّف حركة الخلفية'; };
  button?.addEventListener('click', () => { calm = !calm; show(); try { localStorage.setItem('motion', calm ? 'off' : 'on'); } catch { /* التخزين مقفول */ } });
  show();
}
