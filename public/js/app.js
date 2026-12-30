import { backdrop, $, $$, liveGames, bar, syncState, html, api, state, go, act, toast } from './lib.js';
import * as store from './views/store.js';
import * as account from './views/account.js';
import * as studio from './views/studio.js';
import * as market from './views/market.js';
import * as playstation from './views/playstation.js';
import { downloads } from './views/downloads.js';
backdrop();

const routes = [
  [/^\/$/, store.home, 'المتجر'], [/^\/browse$/, store.browse, 'كل الألعاب'], [/^\/releases$/, market.list, 'إصدارات السوق'], [/^\/release\/(\d+)$/, market.release], [/^\/playstation\/([123])$/, playstation.list], [/^\/playstation\/free$/, playstation.free, 'ألعاب مجانية للمحاكيات'], [/^\/playstation\/game\/(\d+)$/, playstation.game], [/^\/game\/([\w-]+)$/, store.game], [/^\/play\/([\w-]+)$/, store.play],
  [/^\/login$/, account.login, 'دخول'], [/^\/register$/, account.register, 'حساب جديد'],
  [/^\/cart$/, account.cart, 'السلة', 1], [/^\/library$/, account.library, 'مكتبتك', 1], [/^\/downloads$/, downloads, 'التنزيلات', 1], [/^\/wishlist$/, account.wishlist, 'الأمنيات', 1],
  [/^\/developer$/, studio.home, 'لوحة المطور', 1], [/^\/developer\/new$/, studio.edit, 'لعبة جديدة', 1], [/^\/developer\/(\d+)$/, studio.edit, 'تعديل اللعبة', 1], [/^\/admin$/, studio.admin, 'الإدارة', 1],
];

let dlBadge = '';
export function header() {
  const u = state.user, here = location.pathname;
  const link = (h, t, n) => html`<a href="${h}" ${here === h ? 'aria-current=page' : ''}>${t}${n ? html`<span class="count">${n}</span>` : ''}</a>`;
  $('#top').innerHTML = html`<div class="top-in"><a class="logo" href="/">ألعابك</a>
    <nav aria-label="الرئيسي">${link('/', 'المتجر')}${link('/releases', 'الجديد')}<a href="/playstation/3" ${here.startsWith('/playstation') ? 'aria-current=page' : ''}>بلايستيشن</a>${link('/library', 'مكتبتك')}${state.local ? html`<a href="/downloads" ${here === '/downloads' ? 'aria-current=page' : ''}>التنزيلات<span class="count" id="dlcount" ${dlBadge ? '' : 'hidden'}>${dlBadge}</span></a>` : ''}${link('/wishlist', 'الأمنيات')}${state.desktop ? '' : link('/cart', 'السلة', u?.cartCount)}</nav>
    <form role="search"><input type="search" name="q" aria-label="ابحث عن لعبة" placeholder="ابحث عن لعبة" value="${here === '/browse' ? new URLSearchParams(location.search).get('q') ?? '' : ''}"></form>
    <div class="end">${state.desktop ? '' : u ? html`<details class="menu"><summary class="who">${u.name}</summary><div><a href="/developer">${u.studio ? 'لوحة المطور' : 'انشر لعبتك'}</a>${u.isAdmin ? html`<a href="/admin">الإدارة</a>` : ''}<button data-logout>تسجيل الخروج</button></div></details>` : html`<a class="who" href="/login">دخول</a><a class="btn sm" href="/register">حساب جديد</a>`}</div></div>`;
  $('#top form').onsubmit = (e) => { e.preventDefault(); go(`/browse?q=${encodeURIComponent(e.target.q.value.trim())}`); };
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
render(); mini();
