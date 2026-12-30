import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { zipSync, strToU8 } from 'fflate';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'alaabak-'));
Object.assign(process.env, { DATA_DIR: dir, ADMIN_EMAIL: 'admin@x.test', ADMIN_PASSWORD: 'admin-test-pass', PAYMENTS: 'test' });
const { app } = await import('../server/app.js');
const { seed } = await import('../server/seed.js');
let server, base;
before(async () => { await seed(); server = app.listen(0); await new Promise((r) => server.once('listening', r)); base = `http://localhost:${server.address().port}`; });
after(() => { server.close(); (() => { try { fs.rmSync(dir, { recursive: true, force: true }); } catch { /* ويندوز: القاعدة مفتوحة */ } })(); });

function client() {
  let cookie = '';
  return async (method, url, body, headers = {}) => {
    const raw = body instanceof Uint8Array;
    const res = await fetch(base + url, { method, body: body && (raw ? body : JSON.stringify(body)), headers: { cookie, ...(body && { 'Content-Type': raw ? 'application/octet-stream' : 'application/json' }), ...headers } });
    const set = res.headers.get('set-cookie'); if (set) cookie = set.split(';')[0];
    const type = res.headers.get('content-type') ?? '';
    return { status: res.status, headers: res.headers, body: type.includes('json') ? await res.json() : await res.text() };
  };
}
const join = async (name) => { const c = client(); const r = await c('POST', '/api/auth/register', { name, email: `${name}@x.test`, password: 'password-1' }); assert.equal(r.status, 201); return c; };
const info = { title: 'لعبة تجربة', tagline: 'وصف قصير للعبة', description: 'وصف كامل وطويل بما يكفي للعبة التجربة.', controls: '', genre: 'ألغاز', shell: '#C81E4A', price: 1000, discount: 10 };
const PNG = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 0, 0]);
const zip = (o) => zipSync(Object.fromEntries(Object.entries(o).map(([k, v]) => [k, strToU8(v)])));

test('المتجر والبحث', async () => {
  const c = client();
  const h = (await c('GET', '/api/home')).body;
  assert.equal(h.featured.slug, 'pearl-diver'); assert.equal(h.browser.length, 4);
  assert.equal((await c('GET', `/api/games?q=${encodeURIComponent('اللولؤ')}`)).body.games.length, 0);
  assert.equal((await c('GET', `/api/games?q=${encodeURIComponent('قلعه')}`)).body.games.length, 1);
  assert.equal((await c('GET', '/api/games?q=%25')).body.games.length, 0);
  assert.equal((await c('GET', '/api/games/none')).status, 404);
  assert.match((await c('GET', '/library')).body, /<html/);
});

test('الحسابات', async () => {
  await join('sara'); const c = client();
  assert.equal((await c('POST', '/api/auth/register', { name: 'sara', email: 'SARA@x.test', password: 'password-1' })).status, 409);
  assert.equal((await c('POST', '/api/auth/login', { email: 'sara@x.test', password: 'wrong-pass' })).status, 401);
  assert.equal((await c('GET', '/api/library')).status, 401);
  assert.equal((await c('POST', '/api/auth/login', { email: 'sara@x.test', password: 'password-1' })).status, 200);
  assert.equal((await c('GET', '/api/library')).status, 200);
  assert.equal((await c('GET', '/api/admin/games')).status, 403);
  assert.equal((await c('POST', '/api/auth/logout', {}, { origin: 'https://evil.test' })).status, 403);
  await c('POST', '/api/auth/logout'); assert.equal((await c('GET', '/api/library')).status, 401);
});

test('الشراء واللعب والمراجعة', async () => {
  const c = await join('omar');
  assert.equal((await c('POST', '/api/games/mud-fort/play')).status, 403);
  assert.equal((await c('POST', '/api/library/mud-fort')).status, 409, 'المدفوعة ما تنضاف مجانًا');
  assert.equal((await c('PUT', '/api/games/mud-fort/review', { rating: 5, body: 'حلوة' })).status, 403);
  await c('POST', '/api/cart/mud-fort'); await c('POST', '/api/wishlist/mud-fort');
  const cart = (await c('GET', '/api/cart')).body; assert.equal(cart.total, 900);
  assert.equal((await c('POST', '/api/checkout', { total: 1 })).status, 409);
  assert.equal((await c('POST', '/api/checkout', { total: cart.total })).status, 201);
  assert.equal((await c('POST', '/api/checkout', { total: cart.total })).status, 409, 'ما ينشرى مرتين');
  assert.equal((await c('GET', '/api/library')).body.games.length, 1);
  assert.equal((await c('GET', '/api/wishlist')).body.games.length, 0);
  const p = await c('POST', '/api/games/mud-fort/play'); assert.equal(p.status, 200);
  const page = await c('GET', p.body.url); assert.equal(page.status, 200); assert.match(page.headers.get('content-security-policy'), /^sandbox allow-scripts/);
  assert.equal((await c('GET', p.body.url.replace(/\.[^/]+/, '.bad'))).status, 403);
  assert.equal((await c('PUT', '/api/games/mud-fort/review', { rating: 9, body: 'حلوة' })).status, 400);
  await c('PUT', '/api/games/mud-fort/review', { rating: 2, body: 'عادية' }); await c('PUT', '/api/games/mud-fort/review', { rating: 4, body: 'حلوة' });
  const g = (await c('GET', '/api/games/mud-fort')).body; assert.equal(g.game.rating, 4); assert.equal(g.game.reviews, 1); assert.equal(g.reviewList[0].mine, true);
});

test('رحلة المطور والإدارة', async () => {
  const dev = await join('dev'), other = await join('other'), admin = client();
  await admin('POST', '/api/auth/login', { email: 'admin@x.test', password: 'admin-test-pass' });
  assert.equal((await dev('POST', '/api/dev/games', info)).status, 403);
  assert.equal((await dev('POST', '/api/auth/studio', { studio: 'استوديو ألعابك' })).status, 409);
  await dev('POST', '/api/auth/studio', { studio: 'استوديو تجربة' }); await other('POST', '/api/auth/studio', { studio: 'ثاني' });
  assert.equal((await dev('POST', '/api/dev/games', { ...info, price: -5 })).status, 400);
  const { id } = (await dev('POST', '/api/dev/games', info)).body, u = `/api/dev/games/${id}`;
  assert.equal((await other('PUT', u, info)).status, 404, 'مطور ثاني ما يوصل للعبة');
  assert.equal((await dev('POST', `${u}/submit`)).status, 409);
  assert.equal((await dev('PUT', `${u}/cover`, strToU8('<svg onload=alert(1)>'))).status, 400);
  assert.equal((await dev('PUT', `${u}/cover`, PNG)).status, 200);
  for (const bad of [strToU8('not zip'), zip({ 'a.html': 'x' }), zip({ 'index.html': 'x', '../../evil.js': 'x' }), zip({ 'index.html': 'x', 'run.exe': 'x' })]) assert.equal((await dev('PUT', `${u}/build`, bad)).status, 400);
  assert.equal(fs.existsSync(path.join(dir, 'evil.js')), false);
  assert.equal((await dev('PUT', `${u}/build`, zip({ 'game/index.html': 'v1', 'game/js/a.js': '1' }))).status, 200);
  assert.equal((await dev('POST', `${u}/submit`)).status, 200);
  const { slug } = (await dev('GET', u)).body.game;
  assert.equal((await client()('GET', `/api/games/${slug}`)).status, 404, 'ما تطلع قبل الموافقة');
  const decide = (action, note) => admin('POST', `/api/admin/games/${id}/decision`, { action, note });
  assert.equal((await decide('reject', '')).status, 400);
  await decide('reject', 'الغلاف مو واضح'); assert.equal((await dev('GET', u)).body.game.reviewNote, 'الغلاف مو واضح');
  await dev('POST', `${u}/submit`); assert.equal((await decide('approve')).status, 200);
  assert.equal((await client()('GET', `/api/games/${slug}`)).status, 200);
  const read = async () => (await dev('GET', (await dev('POST', `/api/games/${slug}/play`)).body.url)).body;
  assert.equal(await read(), 'v1');
  await dev('PUT', `${u}/build`, zip({ 'index.html': 'v2' })); assert.equal(await read(), 'v1', 'التحديث ينتظر الموافقة');
  await decide('approve'); assert.equal(await read(), 'v2');
  await other('POST', `/api/cart/${slug}`); await other('POST', '/api/checkout', { total: 900 });
  const s = (await dev('GET', u)).body.game; assert.equal(s.sales, 1); assert.equal(s.revenue, 900);
  await decide('hide'); assert.equal((await client()('GET', `/api/games/${slug}`)).status, 404);
  assert.equal((await other('GET', `/api/games/${slug}`)).status, 200, 'اللي اشتراها تبقى له');
});
