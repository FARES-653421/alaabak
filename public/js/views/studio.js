import { $, $$, html, api, state, act, toast, go, refresh, money, number, dialog, preview, empty } from '../lib.js';

const STATUS = { draft: ['مسودة', ''], pending: ['تنتظر المراجعة', 'warn'], published: ['منشورة', 'go'], rejected: ['مرفوضة', 'bad'], hidden: ['مخفية', 'bad'] };
const status = (g) => html`<span class="tag ${STATUS[g.status][1]}">${STATUS[g.status][0]}</span>${g.updateWaiting ? html` <span class="tag warn">تحديث ينتظر المراجعة</span>` : ''}`;

export async function home() {
  if (!state.user.studio) return {
    html: html`<div class="narrow"><h1>انشر لعبتك</h1><p>ارفع لعبة ويب كملف ZIP، وتراجعها الإدارة، وبعدها تنزل في المتجر.</p><form class="panel stack"><label class="field">اسم الاستوديو<small>يطلع للاعبين في صفحة لعبتك</small><input name="studio" minlength="2" maxlength="40" required></label><p class="err" role="alert"></p><button class="btn">افتح حساب مطور</button></form></div>`,
    ready(root) { const f = $('form', root); f.onsubmit = (e) => { e.preventDefault(); act($('.btn', f), async () => { state.user = (await api('/auth/studio', { method: 'POST', body: { studio: f.studio.value } })).user; toast('حساب المطور جاهز.'); refresh(); }, $('.err', f)); }; },
  };
  const { games } = await api('/dev/games'), sum = (k) => games.reduce((s, g) => s + g[k], 0);
  return {
    html: html`<div class="row" style="justify-content:space-between"><h1>${state.user.studio}</h1><a class="btn" href="/developer/new">لعبة جديدة</a></div>
    ${games.length ? html`<div class="stats"><span><b>${number(sum('plays'))} </b>مرة لعب</span><span><b>${number(sum('sales'))} </b>عملية بيع</span><span><b>${money(sum('revenue'))} </b>مبيعات</span></div>
      <div class="panel scroll"><table><thead><tr><th>اللعبة</th><th>الحالة</th><th>اللعب</th><th>المبيعات</th><th>الإيراد</th><th>في الأمنيات</th></tr></thead><tbody>${games.map((g) => html`<tr><td class="wide"><a href="/developer/${g.id}"><b>${g.title} </b></a></td><td>${status(g)}</td><td>${number(g.plays)}</td><td>${number(g.sales)}</td><td>${money(g.revenue)}</td><td>${number(g.wishes)}</td></tr>`)}</tbody></table></div>` : html`<div style="margin-top:20px">${empty('ما عندك ألعاب للحين', 'جهّز اسم اللعبة ووصفها وغلاف وملف ZIP فيه index.html.', '/developer/new', 'أضف أول لعبة')}</div>`}`,
  };
}

export async function edit({ id }) {
  if (!state.user.studio) return go('/developer', true), { html: '' };
  const d = id ? await api(`/dev/games/${id}`) : await api('/dev/games'), g = d.game ?? { price: 0, discount: 0, shell: d.shells[0] };
  const file = (kind, title, hint, accept, has) => html`<div class="panel stack"><h3>${title}</h3>${kind === 'cover' && g.cover ? html`<img src="${g.cover}" alt="الغلاف الحالي" style="border-radius:6px">` : ''}<label class="field"><small>${hint}</small><input type="file" accept="${accept}" data-file="${kind}"></label>${has}</div>`;
  return {
    title: g.title,
    html: html`<div class="row" style="margin-bottom:20px"><h1>${g.title ?? 'لعبة جديدة'}</h1>${id ? status(g) : ''}</div>
    ${g.reviewNote ? html`<p class="note" style="margin-bottom:20px"><b>ملاحظة الإدارة: </b> ${g.reviewNote}</p>` : ''}
    <div class="edit"><form class="panel stack" id="info">
      <label class="field">اسم اللعبة<input name="title" value="${g.title ?? ''}" minlength="2" maxlength="60" required></label>
      <label class="field">الوصف القصير<small>سطر واحد يطلع في المتجر</small><input name="tagline" value="${g.tagline ?? ''}" minlength="5" maxlength="120" required></label>
      <label class="field">الوصف الكامل<textarea name="description" minlength="20" maxlength="4000" required>${g.description ?? ''}</textarea></label>
      <label class="field">طريقة التحكم<input name="controls" value="${g.controls ?? ''}" maxlength="200"></label>
      <label class="field">التصنيف<select name="genre">${d.genres.map((x) => html`<option ${x === g.genre ? 'selected' : ''}>${x}</option>`)}</select></label>
      <div class="pair"><label class="field">السعر بالريال<small>صفر يعني مجانية</small><input name="price" type="number" min="0" max="1000" step="0.01" value="${g.price / 100}" required></label><label class="field">الخصم %<small>من 0 إلى 90</small><input name="discount" type="number" min="0" max="90" step="1" value="${g.discount}" required></label></div>
      <input type="hidden" name="shell" value="${g.shell}">
      <p class="err" role="alert"></p><button class="btn">${id ? 'احفظ التعديلات' : 'احفظ وكمّل للملفات'}</button></form>
    <div class="stack">${id ? html`${file('cover', 'الغلاف', 'PNG أو JPG أو WebP، بمقاس 4:3، لحد 3 ميجا', 'image/png,image/jpeg,image/webp', '')}
      ${file('build', 'ملف اللعبة', 'ZIP فيه index.html، لحد 60 ميجا', '.zip,application/zip', g.hasBuild ? html`<button class="btn alt sm" data-preview>جرّب آخر نسخة رفعتها</button>` : '')}
      ${['draft', 'rejected'].includes(g.status) ? html`<button class="btn" data-submit>أرسلها للمراجعة</button>` : g.status === 'published' ? html`<p class="small muted">تعديل المعلومات والغلاف ينزل مباشرة. ملف اللعبة الجديد ينزل بعد موافقة الإدارة.</p>` : ''}` : html`<div class="panel"><p>بعد الحفظ تقدر ترفع الغلاف وملف اللعبة.</p></div>`}</div></div>`,
    ready(root) {
      const f = $('#info', root);
      f.onsubmit = (e) => { e.preventDefault(); act($('.btn', f), async () => {
        const b = Object.fromEntries(new FormData(f)); b.price = Math.round(Number(b.price) * 100); b.discount = Number(b.discount);
        const r = await api(id ? `/dev/games/${id}` : '/dev/games', { method: id ? 'PUT' : 'POST', body: b });
        toast('انحفظت.'); if (id) refresh(); else go(`/developer/${r.id}`, true);
      }, $('.err', f)); };
      for (const i of $$('[data-file]', root)) i.onchange = () => i.files[0] && act(i, async () => { toast('نرفع الملف…'); await api(`/dev/games/${id}/${i.dataset.file}`, { method: 'PUT', file: i.files[0] }); toast(i.dataset.file === 'cover' ? 'ارتفع الغلاف.' : 'ارتفع ملف اللعبة.'); refresh(); });
      const p = $('[data-preview]', root), s = $('[data-submit]', root);
      if (p) p.onclick = () => act(p, async () => preview(await api(`/dev/games/${id}/preview`, { method: 'POST' })));
      if (s) s.onclick = () => act(s, async () => { await api(`/dev/games/${id}/submit`, { method: 'POST' }); toast('انرسلت للمراجعة.'); refresh(); });
    },
  };
}

export async function admin() {
  const [d, src] = await Promise.all([api('/admin/games'), api('/admin/source')]), waiting = d.games.filter((g) => g.status === 'pending' || g.updateWaiting);
  return {
    html: html`<h1>الإدارة</h1><div class="stats"><span><b>${number(d.users)} </b>حساب</span><span><b>${number(d.orders)} </b>طلب</span><span><b>${money(d.revenue)} </b>مبيعات</span></div>
    <section class="panel stack" style="margin-bottom:36px"><h2>مصدر ألعاب السوق</h2>
      ${src.connected ? html`<p>${src.syncing ? 'نحدّث القائمة الحين. أول مرة تاخذ دقيقة أو أكثر.' : src.last ? `آخر تحديث: ${new Date(src.last).toLocaleString('ar-SA-u-nu-latn-ca-gregory', { dateStyle: 'medium', timeStyle: 'short' })}.` : 'مربوط وما تحدّث للحين.'} عدد الألعاب: ${number(src.count)}.</p>${src.error ? html`<p class="err">آخر محاولة فشلت: ${src.error}</p>` : ''}<div class="row"><button class="btn sm" data-sync ${src.syncing ? 'disabled' : ''}>حدّث الحين</button></div>` : html`<p>اربطه مرة وحدة، وبعدها كل لعبة كمبيوتر جديدة تنزل هنا تلقائيًا كل ساعة.</p>`}
      ${src.fromEnv ? '' : html`<details ${src.connected ? '' : 'open'}><summary>${src.connected ? 'غيّر المفاتيح' : 'طريقة الربط'}</summary><form class="stack" id="source" style="margin-top:12px"><ol style="margin:0;padding-inline-start:22px"><li>سجّل دخولك في <a href="https://dev.twitch.tv/console/apps" target="_blank" rel="noopener">لوحة مطوري Twitch</a> (مجاني، ويطلب تفعيل التحقق بخطوتين).</li><li>أنشئ تطبيق جديد، واكتب في رابط التحويل <bdi>http://localhost</bdi>، واختر النوع Confidential.</li><li>انسخ Client ID، وأنشئ Client Secret، والصقهم هنا.</li></ol>
        <div class="pair"><label class="field">Client ID<input name="clientId" dir="ltr" autocomplete="off" required></label><label class="field">Client Secret<input name="clientSecret" type="password" dir="ltr" autocomplete="off" required></label></div><p class="err" role="alert"></p><button class="btn">اربط وابدأ التحديث</button></form></details>`}</section>
    <h2 style="margin-bottom:14px">تنتظر مراجعتك</h2>${waiting.length ? html`<div class="panel">${waiting.map((g) => html`<div class="item"><img src="${g.cover}" alt=""><div><h3><a href="/game/${g.slug}">${g.title}</a></h3><p class="small muted">${g.studio}</p><p>${g.updateWaiting ? 'نسخة جديدة من لعبة منشورة' : g.tagline}</p></div><div class="row"><button class="btn alt sm" data-a="preview" data-id="${g.id}">جرّبها</button><button class="btn sm" data-a="approve" data-id="${g.id}">انشرها</button><button class="link" data-a="reject" data-id="${g.id}">ارفضها</button></div></div>`)}</div>` : html`<p class="panel">ما فيه ألعاب تنتظر.</p>`}
    <h2 style="margin:36px 0 14px">كل الألعاب</h2><div class="panel scroll"><table><thead><tr><th>اللعبة</th><th>المطور</th><th>الحالة</th><th>اللعب</th><th>المبيعات</th><th></th></tr></thead><tbody>${d.games.map((g) => html`<tr><td class="wide"><a href="/game/${g.slug}">${g.title}</a></td><td>${g.studio}</td><td>${status(g)}</td><td>${number(g.plays)}</td><td>${number(g.sales)}</td><td>${g.status === 'published' ? html`<button class="link" data-a="hide" data-id="${g.id}">أخفها</button>` : g.status === 'hidden' ? html`<button class="link" data-a="show" data-id="${g.id}">أظهرها</button>` : ''}</td></tr>`)}</tbody></table></div>`,
    ready(root) {
      const sf = $('#source', root), sb = $('[data-sync]', root);
      if (sf) sf.onsubmit = (e) => { e.preventDefault(); act($('.btn', sf), async () => { await api('/admin/source', { method: 'PUT', body: { clientId: sf.clientId.value.trim(), clientSecret: sf.clientSecret.value.trim() } }); toast('انربط المصدر، وبدأ التحديث.'); refresh(); }, $('.err', sf)); };
      if (sb) sb.onclick = () => act(sb, async () => { await api('/admin/source/sync', { method: 'POST' }); toast('بدأ التحديث.'); refresh(); });
      if (src.syncing) setTimeout(() => sb.isConnected && refresh(), 4000);
      const decide = (id, action, note) => api(`/admin/games/${id}/decision`, { method: 'POST', body: { action, note } });
      const DONE = { approve: 'انتشرت.', hide: 'انخفت من المتجر.', show: 'رجعت للمتجر.' };
      for (const b of $$('[data-a]', root)) b.onclick = () => {
        const { a, id } = b.dataset;
        if (a === 'preview') return act(b, async () => preview(await api(`/admin/games/${id}/preview`, { method: 'POST' })));
        if (a !== 'reject') return act(b, async () => { await decide(id, a); toast(DONE[a]); refresh(); });
        const dlg = dialog(html`<form class="stack"><h2>سبب الرفض</h2><label class="field"><small>يوصل للمطور عشان يعرف وش يصلّح</small><textarea name="note" minlength="5" maxlength="500" required></textarea></label><p class="err" role="alert"></p><div class="row"><button class="btn">ارفضها</button><button type="button" class="btn alt" data-close>تراجع</button></div></form>`), f = $('form', dlg);
        f.onsubmit = (e) => { e.preventDefault(); act($('.btn', f), async () => { await decide(id, 'reject', f.note.value); dlg.close(); toast('انرفضت، والسبب وصل للمطور.'); refresh(); }, $('.err', f)); };
      };
    },
  };
}
