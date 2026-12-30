import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
const good = { id: 5, title: 'Fine', summary: 's', studio: 'x', genres: ['ألغاز'], at: 1000, cover: 'co1', shots: ['sc1'], stores: [{ url: 'https://store.steampowered.com/app/7' }], hypes: 1, url: 'https://www.igdb.com/games/x' };
let hash = 'a'.repeat(16), list = [good, { ...good, id: 6, title: 'Bad', cover: '../x', stores: [{ url: 'javascript:alert(1)' }, { url: 'https://evil.test/app/1' }], url: 'https://evil.test' }, { id: 'x' }, null], hits = 0;
const web = http.createServer((q, r) => { hits++; r.end(JSON.stringify(q.url.startsWith('/c/version') ? { parts: { 0: hash, '../x': hash } } : list)); });
await new Promise((r) => web.listen(0, r));
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'alaabak-')), KEY = 'k'.repeat(64);
Object.assign(process.env, { DATA_DIR: dir, ALAABAK_DESKTOP: '1', ALAABAK_DESKTOP_KEY: KEY, CATALOG_URL: `http://localhost:${web.address().port}/c/` });
const { app } = await import('../server/app.js'); const { seed } = await import('../server/seed.js'); const { sync } = await import('../server/market.js');
after(() => { web.close(); server.close(); (() => { try { fs.rmSync(dir, { recursive: true, force: true }); } catch { /* ويندوز: القاعدة مفتوحة */ } })(); });
assert.equal(await seed(), null);
const server = app.listen(0); await new Promise((r) => server.once('listening', r));
const get = (u, key) => fetch(`http://localhost:${server.address().port}/api${u}`, { headers: key ? { 'x-alaabak-key': key } : {} }).then((r) => r.json());
test('البرنامج ياخذ القائمة المنشورة وينظّفها', async () => {
  assert.equal(await sync(), 2);
  const bad = (await get('/releases/6')).game; assert.equal(bad.cover, null); assert.deepEqual(bad.stores, []); assert.equal(bad.url, 'https://www.igdb.com/');
  assert.equal((await get('/releases/5')).game.stores[0].app, '7');
  hits = 0; assert.equal(await sync(), 0); assert.equal(hits, 1, 'ما ينزّلها مرة ثانية إذا ما تغيّرت');
  hash = 'b'.repeat(16); list = [{ ...good, title: 'New name' }]; await sync(); assert.equal((await get('/releases/5')).game.title, 'New name');
});
test('بدون كلمة مرور، ولنافذة البرنامج فقط', async () => {
  assert.equal((await get('/auth/me', KEY)).user.isAdmin, true); assert.equal((await get('/auth/me', KEY)).desktop, true);
  assert.equal((await get('/auth/me')).user, null); assert.equal((await get('/auth/me', 'x'.repeat(64))).user, null);
});
