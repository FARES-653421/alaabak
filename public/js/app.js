import { line, quickTile, wireLocal, localGames, backdrop, $, $$, liveGames, bar, syncState, html, api, state, go, act, toast } from './lib.js';
import * as store from './views/store.js';
import * as account from './views/account.js';
import * as studio from './views/studio.js';
import * as market from './views/market.js';
import { series } from './views/series.js';
import { free } from './views/free.js';
import * as playstation from './views/playstation.js';
import { downloads } from './views/downloads.js';
backdrop();

const routes = [
  [/^\/$/, store.home, 'المتجر'], [/^\/browse$/, store.browse, 'كل الألعاب'], [/^\/series\/([\w-]+)$/, series], [/^\/free-games$/, free, 'المجانية'], [/^\/releases$/, market.list, 'إصدارات السوق'], [/^\/release\/(\d+)$/, market.release], [/^\/playstation\/([123])$/, playstation.list], [/^\/playstation\/free$/, playstation.free, 'ألعاب مجانية للمحاكيات'], [/^\/playstation\/game\/(\d+)$/, playstation.game], [/^\/game\/([\w-]+)$/, store.game], [/^\/play\/([\w-]+)$/, store.play],
  [/^\/login$/, account.login, 'دخول'], [/^\/register$/, account.register, 'حساب جديد'],
  [/^\/cart$/, account.cart, 'السلة', 1], [/^\/library$/, account.library, 'مكتبتك', 1], [/^\/downloads$/, downloads, 'التنزيلات', 1], [/^\/wishlist$/, account.wishlist, 'الأمنيات', 1],
  [/^\/developer$/, studio.home, 'لوحة المطور', 1], [/^\/developer\/new$/, studio.edit, 'لعبة جديدة', 1], [/^\/developer\/(\d+)$/, studio.edit, 'تعديل اللعبة', 1], [/^\/admin$/, studio.admin, 'الإدارة', 1],
];

let dlBadge = '', quick = [], drops = 0;
export function header() {
  const u = state.user, here = location.pathname;
  const link = (h, t, i, extra = '', on = here === h) => html`<a href="${h}" ${on ? 'aria-current=page' : ''}>${line(i)}<span>${t}</span>${extra}</a>`;
  const old = $('#top nav')?.scrollTop ?? 0;
  $('#top').innerHTML = html`<a class="logo" href="/">ألعابك</a>
    <nav aria-label="الرئيسي">${link('/', 'الرئيسية', 'home')}${link('/free-games', 'المجانية', 'gift')}${link('/releases', 'الجديد', 'spark')}${link('/library', 'مكتبتك', 'shelf')}${state.local ? link('/downloads', 'التنزيلات', 'down', html`<span class="count" id="dlcount" ${dlBadge ? '' : 'hidden'}>${dlBadge}</span>`) : ''}${link('/wishlist', 'الأمنيات', 'heart', drops ? html`<span class="count" title="نزل سعرها">${drops}</span>` : '')}${state.desktop ? '' : link('/cart', 'السلة', 'cart', u?.cartCount ? html`<span class="count">${u.cartCount}</span>` : '')}
      <h2>سلاسل</h2>${[['god-of-war', 'God of War'], ['uncharted', 'Uncharted'], ['resident-evil', 'Resident Evil']].map(([s, t]) => link(`/series/${s}`, t, 'spark'))}
      <h2>أجهزة قديمة</h2>${[3, 2, 1].map((n) => link(`/playstation/${n}`, `بلايستيشن ${n}`, 'disc'))}${link('/playstation/free', 'مجانية للمحاكي', 'pad')}
      <div id="quick">${quick.length ? html`<h2>تشغيل سريع</h2>${quick.map(quickTile)}` : ''}</div></nav>
    ${state.desktop ? '' : html`<div class="end">${u ? html`<details class="menu"><summary class="who">${line('user')}<span>${u.name}</span></summary><div><a href="/developer">${u.studio ? 'لوحة المطور' : 'انشر لعبتك'}</a>${u.isAdmin ? html`<a href="/admin">الإدارة</a>` : ''}<button data-logout>تسجيل الخروج</button></div></details>` : html`<a class="btn sm" href="/login">دخول</a><a class="link" href="/register">حساب جديد</a>`}</div>`}`;
  $('#top nav').scrollTop = old; wireLocal($('#quick'));
  const q = $('#find').q; if (document.activeElement !== q) q.value = here === '/browse' ? new URLSearchParams(location.search).get('q') ?? '' : '';
  const out = $('[data-logout]');
  if (out) out.onclick = () => act(out, async () => { await api('/auth/logout', { method: 'POST' }); state.user = null; go('/'); toast('سجّلت خروجك.'); });
}

let turn = 0;
async function render(keep) {
  const mine = ++turn, main = $('#main'), path = location.pathname;
  const found = routes.map(([re, view, title, priv]) => ({ m: path.match(re), view, title, priv })).find((x) => x.m);
  header();
  if (found?.priv && !state.user) return go(`/login?next=${encodeURIComponent(path)}`, true);
  document.title = found?.title ? `${found.title} | ألعابك` : 'ألعابك';
  try {
    if (!found) throw Object.assign(new Error('ما فيه صفحة بهذا الرابط.'), { status: 404 });
    const page = await found.view({ id: found.m[1], query: new URLSearchParams(location.search) });
    if (mine !== turn) return;
    main.innerHTML = page.html;
    if (page.title) document.title = `${page.title} | ألعابك`;
    page.ready?.(main);
  } catch (e) {
    if (mine !== turn) return;
    if (e.status === 401) { state.user = null; return go(`/login?next=${encodeURIComponent(path)}`, true); }
    main.innerHTML = html`<div class="empty"><h1>${e.status === 404 ? 'الصفحة غير موجودة' : 'ما قدرنا نفتح الصفحة'}</h1><p class="muted">${e.message}</p><a class="btn" href="/">ارجع للمتجر</a></div>`;
    if (!e.status) console.error(e);
  }
  if (!keep) { scrollTo(0, 0); main.focus({ preventScroll: true }); }
}

addEventListener('navigate', async (e) => { if (e.detail === 'keep') await syncState().catch(() => {}); render(e.detail === 'keep'); });
addEventListener('popstate', () => render());
document.addEventListener('click', (e) => {
  for (const d of $$('details.menu[open]')) if (!d.contains(e.target) || e.target.closest('.menu div')) d.open = false;
  const a = e.target.closest('a[href^="/"]');
  if (!a || e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || a.target) return;
  e.preventDefault(); go(a.getAttribute('href'));
});
// يتابع التنزيل من أي صفحة: النسبة في القائمة فوق، وشريط صغير تحت
async function mini() {
  if (state.local && !document.hidden) {
    const list = (await liveGames()).downloads ?? [], g = list.find((x) => !x.paused) ?? list[0], box = $('#mini'), badge = $('#dlcount');
    dlBadge = g ? `${Math.floor(g.percent)}%` : '';
    if (badge) { badge.textContent = dlBadge; badge.hidden = !g; }
    box.hidden = !g || ['/library', '/downloads'].includes(location.pathname);
    if (g) box.innerHTML = html`<b dir="auto">${g.title}</b>${list.length > 1 ? html`<span class="small"> ومعها ${list.length - 1}</span>` : ''}${bar(g)}`;
  }
  setTimeout(mini, 3000);
}
// زر التثبيت يظهر لما المتصفح يسمح
let prompt;
addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); prompt = e; $('#install').hidden = false; });
$('#install').onclick = async () => { await prompt?.prompt(); $('#install').hidden = true; };
await syncState().catch((e) => toast(e.message, true));
if (state.desktop) $('.foot nav').innerHTML = '<a href="/browse">ألعاب المتصفح</a>';
$('#find').onsubmit = (e) => { e.preventDefault(); const v = e.target.q.value.trim(); if (v) go(`/browse?q=${encodeURIComponent(v)}`); };
if (state.desktop) { $('#hot').hidden = false; addEventListener('keydown', (e) => { if (e.ctrlKey && e.code === 'KeyF') { e.preventDefault(); $('#find').q.select(); } }); }
// آخر الألعاب اللي لعبتها، في القائمة الجانبية
async function fillQuick() { const { games } = await localGames(); quick = games.filter((g) => g.lastPlayed).slice(0, 5); header(); }
// ينبّه مرة وحدة لكل نزول سعر في الأمنيات
async function watchPrices() {
  if (state.user) {
    const { games } = await api('/deals').catch(() => ({ games: [] })); drops = games.length;
    let seen = {}; try { seen = JSON.parse(localStorage.getItem('deals')) ?? {}; } catch { /* التخزين مقفول */ }
    const fresh = games.filter((g) => !(seen[g.id] <= g.deal.final));
    if (fresh.length) toast(fresh.length === 1 ? `نزل سعر ${fresh[0].title}: خصم ${fresh[0].deal.off}%` : `نزل سعر ${fresh.length} من أمنياتك. شفها في الأمنيات.`);
    try { localStorage.setItem('deals', JSON.stringify(Object.fromEntries(games.map((g) => [g.id, g.deal.final])))); } catch { /* التخزين مقفول */ }
    header();
  }
  setTimeout(watchPrices, 3 * 3600000);
}
setTimeout(watchPrices, 4000);
render(); mini(); if (state.local) fillQuick();
