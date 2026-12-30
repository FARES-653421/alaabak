import { Router } from 'express';
import { all, get, run, tx, normalize } from './db.js';
import { needUser } from './auth.js';
import { charge } from './payments.js';
import { buildUrl } from './files.js';
import { marketHome, myReleases } from './market.js';
import { fail, text } from './http.js';
import { GENRES, GAME_SQL, card, finalPrice, relation } from './catalog.js';

export const storeRoutes = Router();
const published = (slug) => get(`${GAME_SQL} WHERE g.slug=? AND g.status='published'`, slug) ?? fail(404, 'ما لقينا هذي اللعبة.');

// اللي يشوف صفحة لعبة غير منشورة: صاحبها، والإدارة، واللي يملكها من قبل
function visible(slug, user) {
  const g = get(`${GAME_SQL} WHERE g.slug=?`, slug);
  if (g && (g.status === 'published' || (user && (user.is_admin || g.developer_id === user.id ||
    get('SELECT 1 FROM library WHERE user_id=? AND game_id=?', user.id, g.id))))) return g;
  fail(404, 'ما لقينا هذي اللعبة.');
}

const SORTS = {
  new: 'g.published_at DESC, g.id DESC',
  price: 'g.price*(100-g.discount), g.id',
  rating: 'coalesce(r.avg,0) DESC, coalesce(r.n,0) DESC, g.id',
  plays: 'g.plays DESC, g.id',
};

storeRoutes.get('/games', (req, res) => {
  const { q, genre, sort, only } = req.query;
  const where = ["g.status='published'"], args = [];
  if (typeof q === 'string' && q.trim()) {
    where.push("g.search LIKE ? ESCAPE '\\'");
    args.push(`%${normalize(q).slice(0, 80).replace(/[\\%_]/g, '\\$&')}%`);
  }
  if (GENRES.includes(genre)) { where.push('g.genre=?'); args.push(genre); }
  if (only === 'browser') where.push('g.build IS NOT NULL');
  if (only === 'free') where.push('g.price*(100-g.discount)=0');
  if (only === 'sale') where.push('g.discount>0');
  const order = Object.hasOwn(SORTS, sort) ? SORTS[sort] : SORTS.new;
  res.json({ genres: GENRES, games: all(`${GAME_SQL} WHERE ${where.join(' AND ')} ORDER BY ${order}`, ...args).map(card) });
});

storeRoutes.get('/home', (_req, res) => {
  const list = (w, n) => all(`${GAME_SQL} WHERE g.status='published' AND ${w} LIMIT ${n}`).map(card);
  const browser = list('g.build IS NOT NULL ORDER BY g.plays DESC, g.id', 8);
  const shown = new Set(browser.map((g) => g.slug));
  res.json({
    // لعبة الواجهة تشتغل لأي زائر، فلازم تكون مجانية
    featured: list('g.build IS NOT NULL AND g.price*(100-g.discount)=0 ORDER BY g.featured DESC, g.plays DESC', 1)[0] ?? null,
    browser,
    sale: list('g.discount>0 ORDER BY g.discount DESC', 4),
    fresh: list('1 ORDER BY g.published_at DESC, g.id DESC', 16).filter((g) => !shown.has(g.slug)).slice(0, 8),
    genres: GENRES,
    market: marketHome(),
  });
});

storeRoutes.get('/games/:slug', (req, res) => {
  const g = visible(req.params.slug, req.user);
  const reviews = all(`SELECT u.name, r.rating, r.body, r.created_at at, r.user_id FROM reviews r JOIN users u ON u.id=r.user_id
    WHERE r.game_id=? ORDER BY r.created_at DESC LIMIT 100`, g.id)
    .map(({ user_id, ...r }) => ({ ...r, mine: user_id === req.user?.id }));
  res.json({ game: { ...card(g), description: g.description, controls: g.controls, publishedAt: g.published_at, status: g.status },
    ...relation(req.user, g), reviewList: reviews });
});

storeRoutes.post('/games/:slug/play', (req, res) => {
  const g = visible(req.params.slug, req.user);
  if (!g.build) fail(409, g.is_demo ? 'هذي لعبة للعرض وما لها ملف تشغيل.' : 'ما فيه نسخة جاهزة للعب من هذي اللعبة.');
  const rel = relation(req.user, g);
  if (finalPrice(g) > 0 && !rel.owned && !rel.mine && !req.user?.is_admin) fail(403, 'اشترِ اللعبة أول عشان تلعبها.');
  run('UPDATE games SET plays=plays+1 WHERE id=?', g.id);
  if (rel.owned) run('UPDATE library SET last_played=? WHERE user_id=? AND game_id=?', Date.now(), req.user.id, g.id);
  res.json({ url: buildUrl(g.build), title: g.title, controls: g.controls, owned: rel.owned });
});

// المكتبة
storeRoutes.get('/library', needUser, (req, res) => {
  const games = all(`SELECT x.*, l.added_at, l.last_played FROM library l JOIN (${GAME_SQL}) x ON x.id=l.game_id
    WHERE l.user_id=? ORDER BY coalesce(l.last_played,l.added_at) DESC`, req.user.id)
    .map((g) => ({ ...card(g), addedAt: g.added_at, lastPlayed: g.last_played }));
  const orders = all('SELECT id,total,provider,created_at at FROM orders WHERE user_id=? ORDER BY id DESC', req.user.id)
    .map((o) => ({ ...o, items: all('SELECT g.title, i.price FROM order_items i JOIN games g ON g.id=i.game_id WHERE i.order_id=?', o.id) }));
  res.json({ games, orders, releases: myReleases(req.user.id, 'own') });
});
storeRoutes.post('/library/:slug', needUser, (req, res) => {
  const g = published(req.params.slug);
  if (finalPrice(g) > 0) fail(409, 'هذي اللعبة مدفوعة. أضفها للسلة.');
  tx(() => {
    run('INSERT OR IGNORE INTO library (user_id,game_id,added_at) VALUES (?,?,?)', req.user.id, g.id, Date.now());
    run('DELETE FROM wishlist WHERE user_id=? AND game_id=?', req.user.id, g.id);
    run('DELETE FROM cart WHERE user_id=? AND game_id=?', req.user.id, g.id);
  });
  res.status(201).json({ ok: true });
});

// السلة والأمنيات
for (const table of ['cart', 'wishlist']) {
  storeRoutes.get(`/${table}`, needUser, (req, res) => {
    const games = all(`SELECT x.* FROM ${table} c JOIN (${GAME_SQL}) x ON x.id=c.game_id WHERE c.user_id=? AND x.status='published' ORDER BY c.added_at DESC`, req.user.id).map(card);
    res.json({ games, ...(table === 'wishlist' && { releases: myReleases(req.user.id, 'wish') }), total: games.reduce((s, g) => s + g.finalPrice, 0) });
  });
  storeRoutes.post(`/${table}/:slug`, needUser, (req, res) => {
    const g = published(req.params.slug), rel = relation(req.user, g);
    if (rel.owned) fail(409, 'اللعبة موجودة في مكتبتك.');
    if (table === 'cart' && rel.mine) fail(409, 'هذي لعبتك، تقدر تلعبها بدون شراء.');
    if (table === 'cart' && finalPrice(g) === 0) fail(409, 'اللعبة مجانية. أضفها لمكتبتك مباشرة.');
    run(`INSERT OR IGNORE INTO ${table} VALUES (?,?,?)`, req.user.id, g.id, Date.now());
    res.status(201).json({ ok: true });
  });
  storeRoutes.delete(`/${table}/:slug`, needUser, (req, res) => {
    run(`DELETE FROM ${table} WHERE user_id=? AND game_id=(SELECT id FROM games WHERE slug=?)`, req.user.id, req.params.slug);
    res.json({ ok: true });
  });
}

storeRoutes.post('/checkout', needUser, (req, res) => {
  const order = tx(() => {
    const items = all(`SELECT g.* FROM cart c JOIN games g ON g.id=c.game_id WHERE c.user_id=? AND g.status='published'
      AND NOT EXISTS (SELECT 1 FROM library l WHERE l.user_id=c.user_id AND l.game_id=g.id)`, req.user.id);
    if (!items.length) fail(409, 'سلتك فاضية.');
    const total = items.reduce((s, g) => s + finalPrice(g), 0);
    if (req.body.total !== total) fail(409, 'تغيّر سعر شيء في سلتك. راجع المجموع الجديد وأكّد مرة ثانية.');
    const pay = charge(total), now = Date.now();
    const { lastInsertRowid: id } = run('INSERT INTO orders (user_id,total,provider,provider_ref,created_at) VALUES (?,?,?,?,?)', req.user.id, total, pay.provider, pay.ref, now);
    for (const g of items) {
      run('INSERT INTO order_items VALUES (?,?,?)', id, g.id, finalPrice(g));
      run('INSERT INTO library (user_id,game_id,added_at) VALUES (?,?,?)', req.user.id, g.id, now);
      run('DELETE FROM wishlist WHERE user_id=? AND game_id=?', req.user.id, g.id);
    }
    run('DELETE FROM cart WHERE user_id=?', req.user.id);
    return { id: Number(id), total, count: items.length };
  });
  res.status(201).json({ order });
});

// المراجعات: بس للي اللعبة في مكتبته
storeRoutes.put('/games/:slug/review', needUser, (req, res) => {
  const g = visible(req.params.slug, req.user), rel = relation(req.user, g);
  if (rel.mine) fail(403, 'ما تقدر تقيّم لعبتك.');
  if (!rel.owned) fail(403, 'أضف اللعبة لمكتبتك أول عشان تقيّمها.');
  const rating = req.body.rating;
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) fail(400, 'اختر تقييم من 1 إلى 5.');
  const body = text(req.body.body, 'المراجعة', { min: 3, max: 1000 });
  run(`INSERT INTO reviews VALUES (?,?,?,?,?) ON CONFLICT DO UPDATE SET rating=excluded.rating, body=excluded.body, created_at=excluded.created_at`,
    req.user.id, g.id, rating, body, Date.now());
  res.json({ ok: true });
});
storeRoutes.delete('/games/:slug/review', needUser, (req, res) => {
  run('DELETE FROM reviews WHERE user_id=? AND game_id=(SELECT id FROM games WHERE slug=?)', req.user.id, req.params.slug);
  res.json({ ok: true });
});
