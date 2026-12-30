import crypto from 'node:crypto';
import express, { Router } from 'express';
import { all, get, run, searchText } from './db.js';
import { needDeveloper, needAdmin } from './auth.js';
import { fail, text } from './http.js';
import { config } from './config.js';
import { saveBuild, removeBuild, saveCover, removeCover, buildUrl } from './files.js';
import { GENRES, SHELLS, GAME_SQL, card } from './catalog.js';

const full = (g) => ({
  ...card(g), id: g.id, description: g.description, controls: g.controls, status: g.status, reviewNote: g.review_note,
  hasBuild: !!(g.build || g.pending_build), updateWaiting: g.status === 'published' && !!g.pending_build, plays: g.plays,
  ...get('SELECT count(*) sales, coalesce(sum(i.price),0) revenue FROM order_items i WHERE i.game_id=?', g.id),
  wishes: get('SELECT count(*) n FROM wishlist WHERE game_id=?', g.id).n,
});

function readFields(b) {
  const g = {
    title: text(b.title, 'اسم اللعبة', { min: 2, max: 60 }),
    tagline: text(b.tagline, 'الوصف القصير', { min: 5, max: 120 }),
    description: text(b.description, 'الوصف الكامل', { min: 20, max: 4000 }),
    controls: text(b.controls ?? '', 'طريقة التحكم', { min: 0, max: 200 }),
    genre: b.genre, shell: b.shell, price: b.price, discount: b.discount ?? 0,
  };
  if (!GENRES.includes(g.genre)) fail(400, 'اختر تصنيف من القائمة.');
  if (!SHELLS.includes(g.shell)) fail(400, 'اختر لون من القائمة.');
  if (!Number.isInteger(g.price) || g.price < 0 || g.price > 100000) fail(400, 'السعر لازم يكون بين 0 و1000 ريال.');
  if (!Number.isInteger(g.discount) || g.discount < 0 || g.discount > 90) fail(400, 'الخصم لازم يكون بين 0 و90 بالمئة.');
  return g;
}

export const devRoutes = Router();
devRoutes.use(needDeveloper);
const mine = (req) => get(`${GAME_SQL} WHERE g.id=? AND g.developer_id=?`, Number(req.params.id) || 0, req.user.id) ?? fail(404, 'ما لقينا هذي اللعبة في حسابك.');

devRoutes.get('/games', (req, res) => res.json({ genres: GENRES, shells: SHELLS, games: all(`${GAME_SQL} WHERE g.developer_id=? ORDER BY g.id DESC`, req.user.id).map(full) }));
devRoutes.get('/games/:id', (req, res) => res.json({ genres: GENRES, shells: SHELLS, game: full(mine(req)) }));

devRoutes.post('/games', (req, res) => {
  const g = readFields(req.body);
  const slug = `g-${crypto.randomBytes(5).toString('hex')}`;
  const { lastInsertRowid: id } = run(`INSERT INTO games (slug,developer_id,studio,title,tagline,description,controls,genre,shell,price,discount,status,search,created_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,'draft',?,?)`, slug, req.user.id, req.user.studio, g.title, g.tagline, g.description, g.controls, g.genre, g.shell, g.price, g.discount,
    searchText({ ...g, studio: req.user.studio }), Date.now());
  res.status(201).json({ id: Number(id) });
});
devRoutes.put('/games/:id', (req, res) => {
  const old = mine(req), g = readFields(req.body);
  run('UPDATE games SET title=?,tagline=?,description=?,controls=?,genre=?,shell=?,price=?,discount=?,search=? WHERE id=?',
    g.title, g.tagline, g.description, g.controls, g.genre, g.shell, g.price, g.discount, searchText({ ...g, studio: old.studio }), old.id);
  res.json({ ok: true });
});

const raw = (limit) => express.raw({ type: () => true, limit });
const body = (req) => (Buffer.isBuffer(req.body) && req.body.length ? req.body : fail(400, 'ما وصلنا ملف.'));

devRoutes.put('/games/:id/cover', raw(config.limits.cover), (req, res) => {
  const g = mine(req), name = saveCover(body(req));
  run('UPDATE games SET cover=? WHERE id=?', name, g.id);
  removeCover(g.cover);
  res.json({ cover: `/covers/${name}` });
});
devRoutes.put('/games/:id/build', raw(config.limits.zip), (req, res) => {
  const g = mine(req), id = saveBuild(body(req));
  run('UPDATE games SET pending_build=? WHERE id=?', id, g.id);
  removeBuild(g.pending_build);
  res.json({ ok: true });
});
devRoutes.post('/games/:id/preview', (req, res) => {
  const g = mine(req), b = g.pending_build ?? g.build;
  if (!b) fail(409, 'ارفع ملف اللعبة أول.');
  res.json({ url: buildUrl(b), title: g.title, controls: g.controls });
});
devRoutes.post('/games/:id/submit', (req, res) => {
  const g = mine(req);
  if (!['draft', 'rejected'].includes(g.status)) fail(409, 'اللعبة مرسلة أو منشورة من قبل.');
  if (!g.cover) fail(409, 'ارفع غلاف اللعبة أول.');
  if (!g.pending_build && !g.build) fail(409, 'ارفع ملف اللعبة أول.');
  run("UPDATE games SET status='pending', review_note=NULL WHERE id=?", g.id);
  res.json({ ok: true });
});

export const adminRoutes = Router();
adminRoutes.use(needAdmin);
const any = (req) => get(`${GAME_SQL} WHERE g.id=?`, Number(req.params.id) || 0) ?? fail(404, 'ما لقينا هذي اللعبة.');

adminRoutes.get('/games', (_req, res) => {
  const games = all(`${GAME_SQL} WHERE g.status<>'draft' ORDER BY g.id DESC`).map(full);
  res.json({ games, users: get('SELECT count(*) n FROM users').n, ...get('SELECT count(*) orders, coalesce(sum(total),0) revenue FROM orders') });
});
adminRoutes.post('/games/:id/preview', (req, res) => {
  const g = any(req), b = g.pending_build ?? g.build;
  if (!b) fail(409, 'هذي اللعبة ما لها ملف تشغيل.');
  res.json({ url: buildUrl(b), title: g.title, controls: g.controls });
});
adminRoutes.post('/games/:id/decision', (req, res) => {
  const g = any(req), { action } = req.body;
  const waiting = g.status === 'pending' || (g.status === 'published' && g.pending_build);
  if (action === 'approve') {
    if (!waiting) fail(409, 'ما فيه شيء ينتظر المراجعة في هذي اللعبة.');
    run("UPDATE games SET status='published', build=coalesce(pending_build,build), pending_build=NULL, review_note=NULL, published_at=coalesce(published_at,?) WHERE id=?", Date.now(), g.id);
    if (g.pending_build && g.build) removeBuild(g.build);
  } else if (action === 'reject') {
    if (!waiting) fail(409, 'ما فيه شيء ينتظر المراجعة في هذي اللعبة.');
    const note = text(req.body.note, 'سبب الرفض', { min: 5, max: 500 });
    if (g.status === 'published') { // رفض تحديث: النسخة المنشورة تبقى
      run('UPDATE games SET pending_build=NULL, review_note=? WHERE id=?', note, g.id);
      removeBuild(g.pending_build);
    } else run("UPDATE games SET status='rejected', review_note=? WHERE id=?", note, g.id);
  } else if (action === 'hide') {
    if (g.status !== 'published') fail(409, 'اللعبة مو منشورة.');
    run("UPDATE games SET status='hidden' WHERE id=?", g.id);
  } else if (action === 'show') {
    if (g.status !== 'hidden') fail(409, 'اللعبة مو مخفية.');
    run("UPDATE games SET status='published' WHERE id=?", g.id);
  } else fail(400, 'إجراء غير معروف.');
  res.json({ ok: true });
});
