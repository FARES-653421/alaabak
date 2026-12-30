import { fillPrices, releaseOwn, $, $$, swap, bar, removeButton, wireRemove, steamOpen, localGames, liveGames, localTile, wireLocal, syncState, release, html, api, state, act, toast, go, refresh, price, tape, money, date, empty } from '../lib.js';

const nextPath = (query) => { const n = query.get('next') ?? '/'; return /^\/(?![/\\])/.test(n) ? n : '/'; };
function authPage({ title, button, path, fields, other }) {
  return ({ query }) => ({
    html: html`<div class="narrow"><h1>${title}</h1><form class="panel stack">${fields}<p class="err" role="alert"></p><button class="btn">${button}</button></form><p>${other[0]} <a href="${other[1]}?next=${encodeURIComponent(nextPath(query))}">${other[2]}</a></p></div>`,
    ready(root) {
      const form = $('form', root);
      form.onsubmit = (e) => { e.preventDefault(); act($('.btn', form), async () => { state.user = (await api(path, { method: 'POST', body: Object.fromEntries(new FormData(form)) })).user; await syncState(); go(nextPath(query), true); }, $('.err', form)); };
    },
  });
}
const email = html`<label class="field">البريد<input name="email" type="email" autocomplete="email" dir="ltr" required></label>`;
export const login = authPage({ title: 'سجّل دخولك', button: 'دخول', path: '/auth/login', other: ['ما عندك حساب؟', '/register', 'أنشئ حساب'],
  fields: [email, html`<label class="field">كلمة المرور<input name="password" type="password" autocomplete="current-password" dir="ltr" required></label>`] });
export const register = authPage({ title: 'حساب جديد', button: 'أنشئ الحساب', path: '/auth/register', other: ['عندك حساب؟', '/login', 'سجّل دخولك'],
  fields: [html`<label class="field">الاسم<small>يطلع مع مراجعاتك</small><input name="name" autocomplete="nickname" minlength="2" maxlength="40" required></label>`, email, html`<label class="field">كلمة المرور<small>8 خانات أو أكثر</small><input name="password" type="password" autocomplete="new-password" minlength="8" dir="ltr" required></label>`] });

const item = (g, actions) => html`<div class="item"><img src="${g.cover}" alt=""><div><h3><a href="/game/${g.slug}">${g.title}</a></h3><p class="small muted">${g.studio}</p></div><div class="row">${price(g)}${actions}</div></div>`;
const remover = (root, table, msg) => { for (const b of $$('[data-rm]', root)) b.onclick = () => act(b, async () => { await api(`/${table}/${b.dataset.rm}`, { method: 'DELETE' }); toast(msg); refresh(); }); };

export async function cart() {
  const d = await api('/cart');
  if (!d.games.length) return { html: html`<h1 style="margin-bottom:20px">السلة</h1>${empty('سلتك فاضية', 'الألعاب اللي تختارها تنتظرك هنا لين تدفع.', '/browse', 'تصفّح الألعاب')}` };
  const off = state.payments !== 'test' && d.total > 0;
  return {
    html: html`<h1 style="margin-bottom:20px">السلة</h1><div class="cart"><div class="panel">${d.games.map((g) => item(g, html`<button class="link" data-rm="${g.slug}">احذف</button>`))}</div>
      <aside class="panel stack"><div class="sum"><span>المجموع</span><span>${money(d.total)}</span></div><p class="note">${off ? 'الشراء موقوف حاليًا.' : 'الدفع تجريبي: ما نطلب بطاقة وما ينخصم منك شيء.'}</p><p class="err" role="alert"></p>${off ? '' : html`<button class="btn" id="pay">أكمل الشراء التجريبي</button>`}</aside></div>`,
    ready(root) {
      remover(root, 'cart', 'انحذفت من السلة.');
      const b = $('#pay', root);
      if (b) b.onclick = () => act(b, async () => {
        try { await api('/checkout', { method: 'POST', body: { total: d.total } }); } catch (e) { if (e.status === 409) { toast(e.message, true); return refresh(); } throw e; }
        state.user.cartCount = 0; toast('تم الشراء. ألعابك في مكتبتك.'); go('/library');
      }, $('.err', root));
    },
  };
}

export async function wishlist() {
  const d = await api('/wishlist');
  return {
    html: html`<h1 style="margin-bottom:20px">الأمنيات</h1>${d.releases.length ? html`<div class="grid" style="margin-bottom:32px">${d.releases.map((g) => releaseOwn(g))}</div>` : ''}${d.games.length ? html`<div class="panel">${d.games.map((g) => item(g, html`<a class="btn sm" href="/game/${g.slug}">افتح صفحتها</a><button class="link" data-rm="${g.slug}">احذف</button>`))}</div>` : d.releases.length ? '' : empty('ما عندك أمنيات للحين', 'احفظ أي لعبة ناوي عليها، وارجع لها إذا نزل سعرها.', '/browse', 'تصفّح الألعاب')}`,
    ready: (root) => { remover(root, 'wishlist', 'انشالت من الأمنيات.'); fillPrices(root); },
  };
}

export async function library() {
  const [d, pc] = await Promise.all([api('/library'), localGames()]);
  return {
    html: html`<h1 style="margin-bottom:20px">مكتبتك</h1>
    <div id="dl"></div>
    ${[['Steam', pc.games.filter((g) => !g.from)], ['GOG', pc.games.filter((g) => g.from === 'GOG')]].map(([n, l]) => l.length ? html`<section style="margin-bottom:44px"><h2 style="margin-bottom:18px">على جهازك من ${n} (${l.length})</h2><div class="grid">${l.map((g) => localTile(g))}</div></section>` : '')}${pc.owned?.length ? html`<section style="margin-bottom:44px"><h2 style="margin-bottom:18px">في حسابك وما نزّلتها (${pc.owned.length})</h2><div class="grid">${pc.owned.map((g) => localTile(g, true))}</div></section>` : ''}${pc.games.length ? html`${d.games.length || d.releases.length ? html`<h2 style="margin-bottom:18px">ألعاب أضفتها</h2>` : ''}` : ''}
    ${d.games.length || d.releases.length ? html`<div class="grid">${d.releases.map(release)}${d.games.map(tape)}</div>` : pc.games.length ? '' : empty('رفّك فاضي', 'ابدأ بلعبة مجانية تشتغل من المتصفح على طول.', '/browse?only=free', 'شف الألعاب المجانية')}
    ${d.orders.length ? html`<section class="sec"><header><h2>مشترياتك</h2></header><div class="panel scroll"><table><thead><tr><th>الطلب</th><th>التاريخ</th><th>الألعاب</th><th>المجموع</th></tr></thead><tbody>${d.orders.map((o) => html`<tr><td>${o.id}</td><td>${date(o.at)}</td><td class="wide">${o.items.map((x) => x.title).join('، ')}</td><td>${money(o.total)}${o.provider === 'test' ? ' (تجريبي)' : ''}</td></tr>`)}</tbody></table></div></section>` : ''}`,
    ready(root) {
      wireLocal(root);
      // التنزيلات تتحدّث لحالها ما دامت الصفحة مفتوحة
      const box = $('#dl', root); let had = (pc.downloads ?? []).map((g) => g.id).join();
      const paint = (list) => { if ($('[data-remove]:disabled, [data-remove][data-sure]', box)) return; const markup = list.length ? html`<section class="panel" style="margin-bottom:36px"><div class="row" style="justify-content:space-between"><h2>تتنزّل الحين</h2><button class="link" id="dls">إدارة التنزيلات في Steam</button></div>${list.map((g) => html`<div class="dl"><b dir="auto">${g.title}</b><div>${bar(g)}${removeButton(g.id)}</div></div>`)}</section>` : ''; if (swap(box, markup)) return; box.innerHTML = markup; wireRemove(box, refresh); const b = $('#dls', box); if (b) b.onclick = () => steamOpen(b, 'downloads', 'فتحنا التنزيلات في Steam.'); };
      if (!state.local) return;
      paint(pc.downloads ?? []);
      const t = setInterval(async () => {
        if (!box.isConnected) return clearInterval(t);
        const now = await liveGames(), ids = (now.downloads ?? []).map((g) => g.id).join();
        if (had && ids !== had && had.split(',').some((x) => now.games.some((g) => g.id === x))) { clearInterval(t); return refresh(); }
        had = ids; paint(now.downloads ?? []);
      }, 1500);
    },
  };
}
