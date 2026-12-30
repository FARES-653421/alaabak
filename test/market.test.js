import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// خادم يمثّل Twitch وIGDB
const now = Math.floor(Date.now() / 1000), DAY = 86400;
const mk = (id, extra) => ({ id, name: `Game ${id}`, first_release_date: now - DAY * (id % 100), game_type: 0, cover: { image_id: `co${id}` }, websites: [{ url: `https://store.steampowered.com/app/${id}` }], ...extra });
let data, bodies = [], failNext = 0, logins = 0;
let gta = null;
const fake = http.createServer(async (req, res) => {
  let b = ''; for await (const c of req) b += c;
  const send = (s, j) => { res.writeHead(s, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(j)); };
  if (req.url === '/token') { logins++; return b.includes('client_secret=good') ? send(200, { access_token: 't', expires_in: 5000 }) : send(403, {}); }
  if (failNext) return send(failNext, (failNext = 0, {}));
  if (b.includes('where slug =')) return send(200, gta ? [gta] : []);
  bodies.push(b); if (b.startsWith('search')) return send(200, [mk(7777, { name: 'Old Classic', first_release_date: now - 5000 * DAY })]); const off = Number(b.match(/offset (\d+)/)[1]);
  send(200, data.slice(off, off + 500));
});
await new Promise((r) => fake.listen(0, r));
const origin = `http://localhost:${fake.address().port}`, dir = fs.mkdtempSync(path.join(os.tmpdir(), 'alaabak-'));
Object.assign(process.env, { DATA_DIR: dir, ADMIN_EMAIL: 'admin@x.test', ADMIN_PASSWORD: 'admin-test-pass', IGDB_TOKEN_URL: `${origin}/token`, IGDB_API_URL: origin });
const { app } = await import('../server/app.js');
const { seed } = await import('../server/seed.js');
const { sync, storesOf } = await import('../server/market.js');
let server, base, cookie = '';
const call = async (method, url, body, c = cookie) => { const r = await fetch(base + url, { method, headers: { cookie: c, 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) }); if (r.headers.get('set-cookie')) cookie = r.headers.get('set-cookie').split(';')[0]; return { status: r.status, body: await r.json() }; };
before(async () => { await seed(); server = app.listen(0); await new Promise((r) => server.once('listening', r)); base = `http://localhost:${server.address().port}/api`; });
after(() => { server.close(); fake.close(); (() => { try { fs.rmSync(dir, { recursive: true, force: true }); } catch { /* ويندوز: القاعدة مفتوحة */ } })(); });

test('روابط المتاجر', () => {
  assert.deepEqual(storesOf([{ url: 'https://store.steampowered.com/app/10/x' }, { url: 'https://www.epicgames.com/store/p/x' }, { url: 'https://evilsteampowered.com/app/1' }, { url: 'javascript:alert(1)' }, { url: 'https://steampowered.com/' }]).map((s) => [s.name, s.app]), [['Steam', '10'], ['Epic Games', undefined]]);
});
test('الربط والمزامنة', async () => {
  data = [...Array.from({ length: 700 }, (_, i) => mk(i + 1)), mk(5001, { name: 'DLC', game_type: 1 }), mk(5002, { name: 'Adult', themes: [42] }),
    mk(5003, { name: 'Coming', first_release_date: now + 9 * DAY, hypes: 50, websites: [{ url: 'https://www.epicgames.com/store/p/coming' }] })];
  assert.equal((await call('PUT', '/admin/source', { clientId: 'a', clientSecret: 'good' })).status, 401);
  await call('POST', '/auth/login', { email: 'admin@x.test', password: 'admin-test-pass' });
  assert.equal((await call('PUT', '/admin/source', { clientId: 'a', clientSecret: 'bad' })).status, 400);
  assert.equal((await call('GET', '/admin/source')).body.connected, false, 'المفتاح الغلط ما ينحفظ');
  const saved = await call('PUT', '/admin/source', { clientId: 'a', clientSecret: 'good' });
  assert.equal(saved.status, 200); assert.ok(!JSON.stringify(saved.body).includes('good'));
  await sync();
  const l = (await call('GET', '/releases?when=new')).body;
  assert.equal(l.total, 700, 'تعدد الصفحات، وبدون الإضافات ومحتوى البالغين'); assert.equal(l.games.length, 36); assert.equal(l.more, true);
  assert.equal((await call('GET', '/releases?when=soon')).body.games[0].title, 'Coming');
  assert.equal((await call('GET', '/releases?store=Epic%20Games')).body.total, 1);
  assert.equal((await call('GET', '/home')).body.market.fresh.length, 12);
});
test('التحديث الدوري يضيف الجديد ويعدّل القديم ويتحمل الأعطال', async () => {
  bodies = []; data = [mk(9001, { name: 'Brand New', first_release_date: now }), mk(1, { name: 'Renamed' })]; failNext = 429;
  await sync();
  assert.match(bodies[0], /updated_at >/); assert.equal(bodies.length, 1);
  assert.equal((await call('GET', '/releases?when=new')).body.total, 701);
  assert.equal((await call('GET', '/releases/1')).body.game.title, 'Renamed');
  const n = logins; failNext = 401; await sync(); assert.equal(logins, n + 1, 'يجدد التصريح');
});
test('البحث يلقى الألعاب القديمة', async () => {
  bodies = []; const r = (await call('GET', '/releases?q=' + encodeURIComponent('clasic"; limit 1'))).body;
  assert.deepEqual(r.games.map((g) => g.title), ['Old Classic']); assert.ok(!/search "[^"]*"[^;]/.test(bodies[0]));
  await call('GET', '/releases?q=' + encodeURIComponent('clasic"; limit 1')); assert.equal(bodies.length, 1, 'النتيجة محفوظة');
});
test('ترتيب نتائج البحث', async () => {
  data = [mk(8001, { name: 'Zed Portals', hypes: 90 }), mk(8002, { name: 'Zed 2', hypes: 0 }), mk(8003, { name: 'Zed 2 Deluxe', hypes: 5 }), mk(8004, { name: 'The Zed 2', hypes: 99 })]; await sync();
  assert.deepEqual((await call('GET', '/releases?q=zed%202')).body.games.slice(0, 3).map((g) => g.title), ['Zed 2', 'Zed 2 Deluxe', 'Old Classic']);
  assert.equal((await call('GET', '/releases?q=zed%202&sort=hype')).status, 200);
});
test('المكتبة والأمنيات', async () => {
  await call('PUT', '/releases/9001/mine', { kind: 'wish' }); assert.equal((await call('GET', '/wishlist')).body.releases.length, 1);
  await call('PUT', '/releases/9001/mine', { kind: 'own' }); assert.equal((await call('GET', '/wishlist')).body.releases.length, 0);
  assert.equal((await call('GET', '/library')).body.releases[0].stores[0].app, '9001');
  assert.equal((await call('PUT', '/releases/9001/mine', { kind: 'x' })).status, 400); assert.equal((await call('PUT', '/releases/9001/mine', { kind: 'own' }, 'x=1')).status, 401);
});

test('قراند 6: تنضاف بحالتها، وتصير لعبة كمبيوتر لما تنزل', async () => {
  gta = mk(52189, { screenshots: [{ image_id: 'sc1' }], name: 'Grand Theft Auto VI', url: 'https://www.igdb.com/games/grand-theft-auto-vi', first_release_date: now - 40 * DAY, release_dates: [{ platform: 167, date: now - 40 * DAY }, { platform: 6, date: now + 60 * DAY }, { platform: 6 }], websites: [{ url: 'https://www.rockstargames.com/VI' }, { url: 'https://evil.test/gta' }] });
  await sync();
  for (const q of ['قراند 6', 'قرنت 6', 'gta 6', 'Grand Theft Auto']) assert.equal((await call('GET', '/releases?q=' + encodeURIComponent(q))).body.games[0].id, 52189, q);
  let g = (await call('GET', '/releases/52189')).body.game; assert.equal(g.pc, false); assert.deepEqual(g.stores.map((s) => s.name), ['Rockstar']);
  assert.equal((await call('GET', '/home')).body.market.spotlight[0].id, 52189);
  gta.release_dates[1].date = now - DAY; gta.websites.push({ url: 'https://store.steampowered.com/app/5' }); await sync();
  g = (await call('GET', '/releases/52189')).body.game; assert.equal(g.pc, true); assert.equal(g.at, (now - DAY) * 1000); assert.deepEqual(g.stores.map((s) => s.name), ['Steam']);
});
