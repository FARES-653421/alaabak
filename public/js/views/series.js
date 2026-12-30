import { html, api, fillPrices, localGames, releaseOwn, retro, wireLocal } from '../lib.js';

// كل أجزاء السلسلة: اللي عندك تشغّلها، والباقي بسعره الرسمي
export async function series({ id }) {
  const [d, pc] = await Promise.all([api(`/series/${id}`), localGames()]);
  return {
    title: d.title,
    html: html`<h1>${d.title}</h1><p class="lead">اللي عندك تشغّلها من هنا، والباقي بسعره الحالي في Steam. افتح اللعبة وأضفها للأمنيات، ونعلمك إذا نزل سعرها.</p>
      ${d.pc.length ? html`<section class="sec"><header><h2>على الكمبيوتر (${d.pc.length})</h2></header><div class="grid">${d.pc.map((g) => releaseOwn(g, pc))}</div></section>` : ''}
      ${d.old.length ? html`<section class="sec"><header><h2>على بلايستيشن 1 و2 و3 (${d.old.length})</h2></header><p class="muted lead">تشتغل بالمحاكي من أقراصك أنت.</p><div class="grid">${d.old.map((g) => retro(g, pc))}</div></section>` : ''}
      ${d.pc.length || d.old.length ? '' : html`<div class="empty"><h2>القائمة ما وصلت للحين</h2><p class="muted">توصل مع أول تحديث للألعاب.</p></div>`}`,
    ready(root) { wireLocal(root); fillPrices(root); },
  };
}
