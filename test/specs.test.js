import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'specs-')), root = process.cwd();
const MIN = '<strong>الحد الأدنى:</strong><br><ul class="bb_ul"><li>تتطلب معالجًا ونظام تشغيل بقدرة 64 بت<br></li><li><strong>نظام التشغيل *:</strong> Windows 10<br></li><li><strong>المعالج:</strong> INTEL &amp; AMD &lt;x&gt;<br></li><li><strong>ملحوظات إضافية:</strong> </li></ul>';
const page = { 10: { short_description: 'لعبة أكشن ومغامرات عربية ممتعة جدا لكل الناس', pc_requirements: { minimum: MIN, recommended: MIN.replace('10', '11') } }, 20: { type: 'game', is_free: true, short_description: 'English only', pc_requirements: [] } };
const gift = (title, pct, a, b) => ({ title, productSlug: 'g-x/home', promotions: { promotionalOffers: [{ promotionalOffers: [{ startDate: new Date(Date.now() + a * 864e5), endDate: new Date(Date.now() + b * 864e5), discountSetting: { discountPercentage: pct } }] }] } });
let hits = 0, down = false, files = {};
const web = http.createServer((q, r) => { const u = new URL(q.url, 'http://x'); if (u.pathname === '/search') return r.end(JSON.stringify({ results_html: '<a data-ds-appid="20"></a><a data-ds-appid="99"></a>' })); if (u.pathname === '/epic') return r.end(JSON.stringify({ data: { Catalog: { searchStore: { elements: [gift('Game 2', 0, -1, 1), gift('Paid', 50, -1, 1), gift('Old', 0, -3, -1)] } } } })); if (u.pathname.startsWith('/site/')) { const f = files[u.pathname.slice(6)]; if (!f) { r.statusCode = 404; return r.end(); } return r.end(JSON.stringify(f)); } hits++; if (down) { r.statusCode = 429; return r.end(); } const id = u.searchParams.get('appids'); r.end(JSON.stringify({ [id]: page[id] ? { success: true, data: page[id] } : { success: false } })); });
await new Promise((r) => web.listen(0, r)); const o = `http://127.0.0.1:${web.address().port}`;
Object.assign(process.env, { DATA_DIR: path.join(dir, 'data'), STEAM_STORE_URL: `${o}/api` });
const { app } = await import('../server/app.js'), { parseSpecs } = await import('../server/steam-specs.js'), { pullArabic, withArabic } = await import('../server/arabic.js'), { pullFree, isFree, gifts } = await import('../server/freegames.js');
const server = app.listen(0); await new Promise((r) => server.once('listening', r));
after(() => { web.close(); server.close(); try { fs.rmSync(dir, { recursive: true, force: true }); } catch { /* ويندوز */ } });
const get = async (u) => { const r = await fetch(`http://localhost:${server.address().port}/api${u}`); return { status: r.status, ...(await r.json()) }; };
test('المواصفات من Steam', async () => {
  assert.deepEqual(parseSpecs(MIN), [['', 'تتطلب معالجًا ونظام تشغيل بقدرة 64 بت'], ['نظام التشغيل', 'Windows 10'], ['المعالج', 'INTEL & AMD <x>']]);
  assert.deepEqual(parseSpecs('<strong>Minimum:</strong><br><strong>OS:</strong> XP<br>Old card'), [['OS', 'XP'], ['', 'Old card']]); assert.deepEqual(parseSpecs([]), []);
  const s = await get('/specs/10'); assert.equal(s.rec[1][1], 'Windows 11'); await get('/specs/10'); assert.equal(hits, 1, 'محفوظة');
  assert.deepEqual((await get('/specs/20')).min, []); assert.equal((await get('/specs/x')).status, 404); down = true; assert.equal((await get('/specs/30')).status, 502); assert.equal((await get('/specs/10')).status, 200); down = false;
});
test('الوصف العربي في البرنامج', async () => {
  await pullArabic(async () => ({ 5: ['h', 'وصف', 0], 6: ['h', 'رسمي', 1], 7: ['h', '', 0], x: ['h', 'y', 0], 8: 'z' }), { 0: 'a'.repeat(16), '../x': 'b'.repeat(16) });
  assert.deepEqual(withArabic({ id: 5 }), { id: 5, ar: 'وصف', arMachine: true }); assert.equal(withArabic({ id: 6 }).arMachine, false); assert.deepEqual(withArabic({ id: 7 }), { id: 7 }); assert.deepEqual(withArabic({ id: 8 }), { id: 8 });
});
test('تجهيز الموقع: يكمّل وما يضيّع القديم', async () => {
  const w = path.join(dir, 'w'), put = (f, d) => { const p = path.join(w, f); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, JSON.stringify(d)); }, json = (f) => JSON.parse(fs.readFileSync(path.join(w, f), 'utf8'));
  const g = (id, x) => ({ id, title: `Game ${id}`, url: `https://www.igdb.com/games/g${id}`, summary: `A long enough summary ${id}`, stores: [], hypes: id, at: 1, ...x });
  put('_site/catalog/version.json', { count: 3, parts: { 0: 'x' } }); put('_site/catalog/p/0.json', [g(1, { stores: [{ app: '10' }] }), g(2, { stores: [{ app: '20' }] }), g(3, { url: 'https://www.igdb.com/games/grand-theft-auto-vi' })]); put('_site/catalog/retro.json', [{ ...g(4), fame: 400 }]); put('_site/data/home.json', { spotlight: [], fresh: [], soon: [] });
  const go = (what) => new Promise((ok) => { const p = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', path.join(root, 'scripts/enrich.js'), what], { cwd: w, env: { ...process.env, DATA_DIR: path.join(w, 'db'), SITE_URL: `${o}/site`, STEAM_SEARCH_URL: `${o}/search`, EPIC_FREE_URL: `${o}/epic`, SPECS_WAIT: '1' } }); let t = ''; p.stdout.on('data', (d) => { t += d; }); p.stderr.on('data', (d) => { t += d; }); p.on('exit', (code) => ok({ code, t })); });
  let r = await go('prepare'); assert.equal(r.code, 0, r.t);
  assert.deepEqual(json('_work/pending.json').map((x) => x.id), [4, 2], 'الأشهر أول، والرسمي ما ينترجم'); const h = json('_work/pending.json')[0].h;
  put('_work/done.json', { 4: [h, 'ترجمة', 0] }); r = await go('finish'); assert.equal(r.code, 0, r.t);
  const v = json('_site/catalog/version.json'), ar = json('_site/catalog/ar/0.json'); assert.equal(v.count, 3); assert.equal(ar[1][2], 1); assert.match(ar[3][1], /روكستار/); assert.equal(ar[4][1], 'ترجمة'); assert.equal(json('_site/catalog/specs/0.json')[1].min.length, 3);
  const free = json('_site/catalog/free.json'); assert.deepEqual(free.games, [2], 'بس اللي أكّدها Steam'); assert.deepEqual(free.gifts.map((x) => [x.title, x.id]), [['Game 2', 2]]);
  await pullFree(async () => ({ games: [2, 'x'], gifts: [...free.gifts, { ...free.gifts[0], url: 'https://bad.example/x' }] }), v.free); assert.ok(isFree(2)); assert.equal(gifts().length, 1); assert.equal((await get('/free')).games.length, 0);
  // المرة الجاية: يرجّع المنشور وما يسأل Steam من جديد
  files = { 'catalog/version.json': v, 'catalog/ar/0.json': ar, 'catalog/specs/0.json': json('_site/catalog/specs/0.json') }; hits = 0; r = await go('prepare'); assert.equal(r.code, 0, r.t); assert.equal(hits, 0); assert.deepEqual(json('_work/pending.json').map((x) => x.id), [2]);
  delete files['catalog/ar/0.json']; r = await go('prepare'); assert.notEqual(r.code, 0, 'ما نمسح الترجمة لو النت انقطع');
});
