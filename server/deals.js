/*
  السلاسل المختارة، وأسعار Steam الرسمية، وتنبيه نزول السعر لألعاب الأمنيات.
*/
import { Router } from 'express';
import { all, db, get, run } from './db.js';
import { needUser } from './auth.js';
import { fail, rateLimit } from './http.js';

db.exec('CREATE TABLE IF NOT EXISTS prices (app INTEGER PRIMARY KEY, initial INTEGER, final INTEGER, pct INTEGER NOT NULL, at INTEGER NOT NULL)');
const URL_ = process.env.STEAM_STORE_URL ?? 'https://store.steampowered.com/api/appdetails', FRESH = 6 * 3600000;

export const SERIES = [
  { slug: 'god-of-war', title: 'God of War', re: /^god of war\b/i },
  { slug: 'uncharted', title: 'Uncharted', re: /^uncharted\b(?! waters| tides)/i },
  { slug: 'resident-evil', title: 'Resident Evil', re: /^resident evil\b/i },
];
export const seriesOf = (title) => SERIES.find((s) => s.re.test(title));

// بالهللة. null: ما لها سعر (مجانية أو ما نزلت)
export async function prices(apps) {
  const list = [...new Set(apps.map(Number))].filter((n) => Number.isSafeInteger(n) && n > 0).slice(0, 120), row = (a) => get('SELECT * FROM prices WHERE app=?', a), old = list.filter((a) => !(Date.now() - (row(a)?.at ?? 0) < FRESH));
  for (let i = 0; i < old.length; i += 40) {
    const part = old.slice(i, i + 40);
    try {
      const r = await fetch(`${URL_}?appids=${part.join(',')}&filters=price_overview&cc=sa`, { signal: AbortSignal.timeout(15000) }); if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const d = await r.json();
      for (const a of part) { if (!d?.[a]) continue; const p = d[a].data?.price_overview, ok = p?.currency === 'SAR' && Number.isSafeInteger(p.final) && Number.isSafeInteger(p.initial); run('INSERT INTO prices VALUES (?,?,?,?,?) ON CONFLICT DO UPDATE SET initial=excluded.initial, final=excluded.final, pct=excluded.pct, at=excluded.at', a, ok ? p.initial : null, ok ? p.final : null, ok ? Math.min(100, Math.max(0, p.discount_percent | 0)) : 0, Date.now()); }
    } catch (e) { console.error('أسعار Steam:', e.message); break; }
  }
  return Object.fromEntries(list.map((a) => [a, row(a)]).filter(([, p]) => p && p.final !== null && Date.now() - p.at < 2 * 86400000).map(([a, p]) => [a, { price: p.initial, final: p.final, off: p.pct }]));
}
const appOf = (g) => g.stores.find((s) => s.app)?.app;
// card: بطاقة لعبة السوق، old: بطاقة لعبة بلايستيشن
export function dealsRoutes(card, wished, old) {
  const r = Router(), limit = rateLimit({ max: 60, windowMs: 60000, message: 'طلبات كثيرة. انتظر دقيقة.' });
  r.get('/prices', limit, async (req, res) => res.json(await prices(String(req.query.apps ?? '').split(',').filter((x) => /^\d{1,8}$/.test(x)))));
  r.get('/series', (_req, res) => res.json({ series: SERIES.map(({ slug, title }) => ({ slug, title })) }));
  r.get('/series/:slug', (req, res) => {
    const s = SERIES.find((x) => x.slug === req.params.slug) ?? fail(404, 'ما عندنا هذي السلسلة.'), like = `${s.title}%`;
    const pc = all('SELECT * FROM releases WHERE title LIKE ? AND pc=1 ORDER BY released_at DESC', like).filter((g) => s.re.test(g.title)).map(card).filter((g) => g.stores.length), have = new Set(pc.map((g) => g.id));
    res.json({ title: s.title, pc, old: old(like).filter((g) => s.re.test(g.title) && !have.has(g.id)) });
  });
  r.get('/deals', needUser, async (req, res) => {
    const list = wished(req.user.id).filter(appOf), p = await prices(list.map(appOf));
    res.json({ games: list.filter((g) => p[appOf(g)]?.off > 0).map((g) => ({ ...g, deal: p[appOf(g)] })) });
  });
  return r;
}
