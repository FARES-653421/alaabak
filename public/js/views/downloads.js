import { $, $$, swap, html, state, localGames, liveGames, cover, gig, rate, speedText, left, removeButton, wireRemove, wireLocal, steamOpen, refresh, finished, date } from '../lib.js';

const row = (g, first) => {
  const speed = g.paused ? 0 : rate(g);
  return html`<article class="dlrow ${first ? 'first' : ''}">${cover(g.cover, g.title, true)}<div class="stack">
    <div class="row between"><h2 dir="auto">${g.title}</h2><b class="pct">${g.percent}%</b></div>
    <div class="bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${g.percent}" aria-label="تنزيل ${g.title}"><i style="width:${g.percent}%"></i></div>
    <dl class="dlstats"><div><dt>وصل</dt><dd>${g.size ? `${gig(g.done)} من ${gig(g.size)}` : 'Steam يجهّز التنزيل'}</dd></div>
      <div><dt>باقي</dt><dd>${g.size ? gig(g.size - g.done) : 'ما ينعرف للحين'}</dd></div>
      <div><dt>السرعة</dt><dd>${g.size ? speedText(g, speed) : 'ما بدأ'}</dd></div>
      <div><dt>الوقت الباقي</dt><dd>${speed && g.size > g.done ? left((g.size - g.done) / speed) : g.percent >= 100 ? 'يثبّتها الحين' : 'ما ينعرف للحين'}</dd></div></dl>
    <div class="row"><button class="link" data-steam>إيقاف أو إلغاء</button>${removeButton(g.id)}</div></div></article>`;
};
export async function downloads() {
  const pc = await localGames();
  return {
    html: html`<h1 style="margin-bottom:20px">التنزيلات</h1><div id="dls"></div><p class="err" role="alert"></p><div id="done"></div>`,
    ready(root) {
      const box = $('#dls', root), done = $('#done', root), err = $('.err', root); let shown = '';
      const paint = (d) => {
        if ($('[data-remove]:disabled, [data-remove][data-sure]', box)) return;
        const list = [...(d.downloads ?? [])].sort((a, b) => a.paused - b.paused || b.done - a.done);
        const rows = html`${list.map((g, i) => row(g, i === 0))}`;
        if (!swap(box, rows)) box.innerHTML = list.length ? rows : html`<div class="empty"><h2>ما فيه شيء يتنزّل الحين</h2><p class="muted">${state.local ? 'اختر لعبة من مكتبتك واضغط زر التنزيل، وتلقى تقدمها هنا.' : 'تنزيلات ألعابك تطلع هنا إذا فتحت البرنامج من جهازك وسجّلت دخولك.'}</p><a class="btn" href="/library">افتح مكتبتك</a></div>`;
        for (const b of $$('[data-steam]', box)) b.onclick = () => steamOpen(b, 'downloads', 'فتحنا التنزيلات في Steam.');
        wireRemove(box, refresh, err);
        const past = finished().filter((f) => d.games.some((g) => g.id === f.id)), key = past.map((f) => f.id).join();
        if (key === shown) return;
        shown = key;
        done.innerHTML = past.length ? html`<section class="sec"><header><h2>خلصت</h2></header>${past.map((f) => { const g = d.games.find((x) => x.id === f.id); return html`<article class="dlrow small-row">${cover(g.cover, g.title, true)}<div class="row between"><div><h3 dir="auto">${g.title}</h3><p class="small muted">${date(f.at)}</p></div><button class="btn sm" data-launch="${g.id}">شغّلها</button></div></article>`; })}</section>` : '';
        wireLocal(done);
      };
      paint(pc);
      const t = setInterval(async () => { if (!box.isConnected) return clearInterval(t); if (!document.hidden) paint(await liveGames()); }, 1000);
    },
  };
}
