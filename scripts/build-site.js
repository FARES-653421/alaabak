/*
  يبني الموقع العام في _site: صفحات ثابتة + قائمة الألعاب اللي يقرأها البرنامج.
  يحتاج TWITCH_CLIENT_ID و TWITCH_CLIENT_SECRET، وما يكتبهم في أي ملف منشور.
*/
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'alaabak-site-'));
const { ROOT } = await import('../server/config.js');
const { all } = await import('../server/db.js');
const { sync, syncPopular } = await import('../server/market.js');
const { syncRetro, exportRetro } = await import('../server/retro.js');
const { games: own } = await import('../seed/catalog.js');
const { covers } = await import('../seed/covers.js');
if (!process.env.TWITCH_CLIENT_ID || !process.env.TWITCH_CLIENT_SECRET) { console.error('ناقص TWITCH_CLIENT_ID أو TWITCH_CLIENT_SECRET'); process.exit(1); }

await syncPopular();
await sync(true);
await syncRetro(true);
const list = all('SELECT * FROM releases ORDER BY id').map((r) => ({ id: r.id, title: r.title, summary: r.summary, studio: r.studio, genres: JSON.parse(r.genres), at: r.released_at, cover: r.cover, shots: JSON.parse(r.shots), stores: JSON.parse(r.stores), hypes: r.hypes, url: r.url, ...(r.pc ? {} : { pc: 0 }) }));
if (!list.length) { console.error('ما وصلت أي لعبة، فما نبني موقع فاضي.'); process.exit(1); }

const out = path.join(ROOT, '_site'), put = (f, data) => { const p = path.join(out, f); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, typeof data === 'string' ? data : JSON.stringify(data)); };
fs.rmSync(out, { recursive: true, force: true });
fs.cpSync(path.join(ROOT, 'site'), out, { recursive: true });
for (const f of ['css', 'fonts', 'favicon.svg', 'icon-192.png', 'icon-512.png']) fs.cpSync(path.join(ROOT, 'public', f), path.join(out, f), { recursive: true });
fs.copyFileSync(path.join(ROOT, 'public/js/lib.js'), path.join(out, 'lib.js'));
// الخطوط بروابط نسبية، لأن الموقع ممكن يكون داخل مجلد
const css = path.join(out, 'css/app.css'); fs.writeFileSync(css, fs.readFileSync(css, 'utf8').replaceAll('url(/fonts/', 'url(../fonts/'));

// رقم في روابط الملفات يتغيّر مع كل تعديل، عشان المتصفح ما يعرض الشكل القديم من ذاكرته
const text = (f) => fs.readFileSync(path.join(out, f), 'utf8'), stamp = crypto.createHash('sha256').update(['css/app.css', 'site.css', 'site.js', 'lib.js'].map(text).join()).digest('hex').slice(0, 8);
fs.writeFileSync(path.join(out, 'site.js'), text('site.js').replace("'./lib.js'", `'./lib.js?v=${stamp}'`));
fs.writeFileSync(path.join(out, 'index.html'), text('index.html').replace(/(css\/app\.css|site\.css|site\.js)"/g, `$1?v=${stamp}"`));

// قائمة البرنامج: أجزاء حسب رقم اللعبة. القديم ما يتغيّر تقريبًا، فالبرنامج ينزّل الأجزاء الجديدة فقط
const sum = (t) => crypto.createHash('sha256').update(t).digest('hex').slice(0, 16), parts = {}, hashes = {};
const calm = (n) => (n < 10 ? n : Number(n.toPrecision(1))); // عدد المترقبين يتغيّر كل ساعة، فنقرّبه
for (const g of list) (parts[g.id >> 12] ??= []).push({ ...g, hypes: calm(g.hypes), summary: g.summary.slice(0, 1200) });
for (const [k, v] of Object.entries(parts)) { const t = JSON.stringify(v); hashes[k] = sum(t); put(`catalog/p/${k}.json`, t); }
const old = JSON.stringify(exportRetro()); put('catalog/retro.json', old);
put('catalog/version.json', { count: list.length, parts: hashes, retro: sum(old) });
// قوائم الموقع: فهرس خفيف، والتفاصيل من أجزاء القائمة نفسها
const now = Date.now(), light = ({ id, title, at, cover, stores, hypes, pc }) => ({ ...(pc === 0 && { pc }), id, title, at, cover, hypes, stores: stores.map((s) => ({ name: s.name })) });
const pic = list.filter((g) => g.cover), out45 = now - 45 * 86400000;
put('data/home.json', { updated: now, count: list.length,
  spotlight: pic.filter((g) => (g.pc === 0 || (g.at <= now && g.at > out45)) && g.shots.length && g.stores.length).sort((a, b) => (a.pc ?? 1) - (b.pc ?? 1) || b.hypes - a.hypes).slice(0, 5).map((g) => ({ ...light(g), shot: g.shots[0], summary: g.summary })),
  fresh: pic.filter((g) => g.at <= now).sort((a, b) => b.at - a.at || b.hypes - a.hypes).slice(0, 12).map(light),
  soon: pic.filter((g) => g.at > now).sort((a, b) => b.hypes - a.hypes).slice(0, 12).map(light),
  own: own.map((g) => ({ slug: g.slug, title: g.title, tagline: g.tagline, controls: g.controls, dir: g.dir })) });
put('data/index.json', list.map(light));
// ألعاب المتصفح
for (const g of own) { for (const d of ['_kit', g.dir]) fs.cpSync(path.join(ROOT, 'seed/games', d), path.join(out, 'games', g.dir), { recursive: true }); put(`covers/${g.slug}.svg`, covers[g.slug]); }
// زر التنزيل يظهر فقط إذا فيه نسخة منشورة فعلًا
const repo = process.env.GITHUB_REPOSITORY, url = process.env.DOWNLOAD_URL ?? (repo ? `https://github.com/${repo}/releases/latest/download/Alaabak-Setup.exe` : null);
const ready = url && await fetch(url, { method: 'HEAD', signal: AbortSignal.timeout(20000) }).then((r) => r.ok, () => false);
put('data/config.json', { download: ready ? url : null });
put('.nojekyll', '');
fs.rmSync(process.env.DATA_DIR, { recursive: true, force: true });
console.log(`الموقع جاهز: ${list.length} لعبة، في ${Object.keys(parts).length} جزء`);
process.exit(0);
