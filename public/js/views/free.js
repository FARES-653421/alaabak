import { html, api, release, img, cover, date } from '../lib.js';

// هدايا Epic: ألعاب مدفوعة يوزعها المتجر نفسه مجانًا لفترة
export const giftRow = (gifts) => (gifts?.length ? html`<section class="sec"><header><h2>هدايا Epic الرسمية</h2></header><p class="muted lead">ألعاب مدفوعة يعطيها متجر Epic مجانًا لفترة. خذها في وقتها وتبقى لك على طول.</p><div class="gifts">${gifts.map((g) => { const now = g.from <= Date.now(); return html`<a class="gift" href="${g.url}" target="_blank" rel="noopener">${cover(g.cover && img(g.cover, 'cover_big'), g.title)}<span class="wtxt"><b dir="auto">${g.title}</b><span class="small muted">${now ? `مجانية لين ${date(g.until)}` : `تصير مجانية ${date(g.from)}`}</span><span class="btn sm ${now ? '' : 'alt'}">${now ? 'خذها من Epic' : 'صفحتها في Epic'}</span></span></a>`; })}</div></section>` : '');
export async function free() {
  const d = await api('/free');
  return { html: html`<h1>ألعاب مجانية</h1><p class="lead">أصحابها ناشرينها مجانًا، فتنزّلها وتلعبها بدون ما تدفع. بعضها فيه مشتريات اختيارية داخل اللعبة.</p>${giftRow(d.gifts)}
    ${d.games.length ? html`<section class="sec"><header><h2>مجانية على طول (${d.games.length})</h2></header><div class="grid">${d.games.map(release)}</div></section>` : html`<div class="empty" style="margin-top:24px"><h2>القائمة ما وصلت للحين</h2><p class="muted">توصل مع أول تحديث للألعاب. تأكد من النت وارجع بعد شوي.</p><a class="btn" href="/">ارجع للرئيسية</a></div>`}
    ${d.demos?.length ? html`<section class="sec"><header><h2>جرّبها قبل تشتري (${d.demos.length})</h2></header><p class="muted lead">ألعاب مدفوعة لها نسخة تجريبية رسمية، تلعب جزء منها ببلاش. افتح اللعبة واضغط «جرّبها مجانًا».</p><div class="grid">${d.demos.map(release)}</div></section>` : ''}` };
}
