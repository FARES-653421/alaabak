/*
  ألعاب Steam المثبّتة على نفس الجهاز اللي يشغّل البرنامج.
  لأي حساب داخل من نفس الجهاز فقط: ما أحد يقدر يشغّل شيء على جهازك من برّا.
*/
import fs from 'node:fs';
import path from 'node:path';
import { execFile, spawn } from 'node:child_process';
import { promisify } from 'node:util';
import { Router } from 'express';
import { config } from './config.js';
import { HttpError, fail } from './http.js';
import { get } from './db.js';
import { ownedGames, steamDepots, steamFolder, steamName, steamSize } from './steam-owned.js';
import { measure } from './steam-progress.js';
import { freeRoutes } from './free.js';
import { gogGames, launchGog } from './gog.js';
import { emulatorRoutes } from './emulator.js';
import { SHELLS } from './catalog.js';

const run = promisify(execFile);
const LOOPBACK = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);
export const isOwnerHere = (req) => config.desktop ? !!req.user : !!req.user && !config.production && LOOPBACK.has(req.socket.remoteAddress)
  && !req.headers['x-forwarded-for'] && ['localhost', '127.0.0.1', '[::1]'].includes((req.headers.host ?? '').replace(/:\d+$/, ''));

let steamDir;
async function findSteam() {
  if (steamDir && fs.existsSync(steamDir)) return steamDir;
  const tries = [process.env.STEAM_DIR];
  if (process.platform === 'win32' && !process.env.STEAM_DIR) {
    for (const [key, name] of [['HKCU\\Software\\Valve\\Steam', 'SteamPath'], ['HKLM\\SOFTWARE\\WOW6432Node\\Valve\\Steam', 'InstallPath']]) {
      try { tries.push((await run('reg', ['query', key, '/v', name], { windowsHide: true })).stdout.match(/REG_SZ\s+(.+?)\s*$/m)?.[1]); } catch { /* غير موجود */ }
    }
    tries.push('C:\\Program Files (x86)\\Steam');
  } else if (process.platform === 'darwin') tries.push(path.join(process.env.HOME ?? '', 'Library/Application Support/Steam'));
  steamDir = tries.find((d) => d && fs.existsSync(path.join(d, 'steamapps'))) ?? null;
  return steamDir;
}

const read = (f) => { try { return fs.readFileSync(f, 'utf8'); } catch { return ''; } };
const field = (txt, k) => txt.match(new RegExp(`"${k}"\\s+"((?:[^"\\\\]|\\\\.)*)"`, 'i'))?.[1].replace(/\\(.)/g, '$1');
const TOOLS = /^(Steamworks Common|Steam Linux Runtime|Proton\b)|Dedicated Server$|\bSDK$/i;

const libraries = (dir) => {
  const libs = [dir, ...[...read(path.join(dir, 'steamapps/libraryfolders.vdf')).matchAll(/"path"\s+"((?:[^"\\]|\\.)*)"/gi)].map((m) => m[1].replace(/\\(.)/g, '$1'))];
  const seen = new Set();
  return libs.map((l) => path.normalize(l)).filter((l) => { const k = process.platform === 'win32' ? l.toLowerCase() : l; return !seen.has(k) && seen.add(k); });
};
async function manifests() {
  const dir = await findSteam();
  if (!dir) return [];
  const libs = libraries(dir);
  const games = new Map();
  for (const lib of libs) {
    let files; try { files = fs.readdirSync(path.join(lib, 'steamapps')); } catch { continue; }
    for (const f of files) {
      const id = f.match(/^appmanifest_(\d+)\.acf$/)?.[1];
      if (!id || games.has(id)) continue;
      const txt = read(path.join(lib, 'steamapps', f)), title = field(txt, 'name'), n = (k) => Number(field(txt, k)) || 0;
      if (!title || TOOLS.test(title)) continue;
      const flags = n('StateFlags'), total = n('BytesToDownload');
      games.set(id, { id, lib, title, installed: !!(flags & 4), paused: !!(flags & 512), size: total, stage: n('BytesToStage'), done: Math.min(total, n('BytesDownloaded')), percent: total ? Math.min(100, Math.floor(n('BytesDownloaded') / total * 100)) : 0, // 4 = مثبّتة بالكامل، 512 = موقّفة
        lastPlayed: n('LastPlayed') * 1000, shell: SHELLS[id % SHELLS.length], cover: `/api/local/cover/${id}` });
    }
  }
  return [...games.values()].sort((a, b) => b.lastPlayed - a.lastPlayed || a.title.localeCompare(b.title));
}
// التنزيلات الناقصة بحسابنا نحن: كم وصل القرص فعلًا
async function downloads(list) {
  const dir = await findSteam();
  if (!dir) return [];
  ownedGames(dir); // يجهّز أحجام الأجزاء
  return (list ?? await manifests()).filter((g) => !g.installed).map((g) => {
    const m = measure(dir, g, steamDepots(g.id));
    return { ...g, done: m.done, live: m.live, paused: m.running === undefined ? g.paused : !m.running, percent: g.size ? Math.min(100, Math.floor(m.done / g.size * 1000) / 10) : 0 };
  });
}
export const installedGames = async () => (await manifests()).filter((g) => g.installed);

async function openSteam(url) {
  const dir = await findSteam();
  if (!dir) fail(404, 'ما لقينا Steam على هذا الجهاز.');
  const [cmd, args] = process.env.STEAM_LAUNCHER ? [process.env.STEAM_LAUNCHER, [url]]
    : process.platform === 'win32' ? [path.join(dir, 'steam.exe'), [url]] : ['open', [url]];
  await new Promise((ok, no) => {
    const p = spawn(cmd, args, { detached: true, stdio: 'ignore' });
    p.once('spawn', () => { p.unref(); ok(); });
    p.once('error', () => no(new HttpError(502, 'ما قدرنا نشغّل Steam.')));
  });
}

// الصورة العريضة لبطاقة «تابع اللعب»
const WIDE = [/library_hero(?!.*blur).*\.jpg$/i, /header.*\.jpg$/i];
// الأغلفة من ذاكرة Steam المحلية. مكانها يختلف بين النسخ، فنجرّب الشكلين
const ART = [/library_600x900.*\.jpg$/i, /library_capsule.*\.jpg$/i, /header.*\.jpg$/i];
function coverFile(dir, id, kinds = ART) {
  const cache = path.join(dir, 'appcache/librarycache');
  let files = [];
  try { files = fs.readdirSync(path.join(cache, id), { recursive: true }).map((f) => path.join(cache, id, f)); } catch { /* الشكل القديم */ }
  files.push(...['library_600x900.jpg', 'library_hero.jpg', 'header.jpg'].map((n) => path.join(cache, `${id}_${n}`)).filter((f) => fs.existsSync(f)));
  for (const re of kinds) { const hit = files.find((f) => re.test(f) && !/blur/i.test(f)); if (hit) return hit; }
}

export const localRoutes = Router();
localRoutes.use((req, _res, next) => { if (!isOwnerHere(req)) fail(403, 'ألعاب الجهاز تطلع بعد الدخول ومن نفس الجهاز فقط.'); next(); });
localRoutes.use('/emulator', emulatorRoutes);
localRoutes.use('/free', freeRoutes);
localRoutes.get('/games', async (_req, res) => {
  const dir = await findSteam(), owned = dir ? ownedGames(dir) : [], list = await manifests(), here = new Set(list.map((g) => g.id));
  for (const g of list) if (/^appid_\d+$/.test(g.title)) g.title = steamName(g.id) ?? g.title;
  const pending = await downloads(list);
  for (const g of [...list, ...pending]) delete g.lib;
  const gog = await gogGames().catch((e) => { console.error('GOG:', e.message); return []; });
  res.json({ steam: !!dir, games: [...list.filter((g) => g.installed), ...gog].sort((a, b) => b.lastPlayed - a.lastPlayed), downloads: pending,
    // على الحساب وما هي مثبّتة
    owned: owned.filter((g) => !here.has(g.id)).sort((a, b) => a.title.localeCompare(b.title)).map((g) => ({ ...g, shell: SHELLS[g.id % SHELLS.length], cover: `/api/local/cover/${g.id}` })) });
});
// خفيف، للقراءة كل ثانية
localRoutes.get('/progress', async (_req, res) => { const list = await downloads(); for (const g of list) delete g.lib; res.json({ downloads: list }); });
localRoutes.get('/:kind/:id', async (req, res, next) => {
  if (!['cover', 'wide'].includes(req.params.kind)) return next();
  const dir = await findSteam(), file = dir && /^\d+$/.test(req.params.id) && coverFile(dir, req.params.id, req.params.kind === 'wide' ? WIDE : ART);
  if (!file) return res.status(404).end();
  res.set('Cache-Control', 'private, max-age=86400').type('jpg').send(fs.readFileSync(file));
});
localRoutes.post('/launch/:id', async (req, res) => {
  if (/^gog-\d{1,20}$/.test(req.params.id)) return res.json({ ok: true, title: await launchGog(req.params.id) });
  const game = (await installedGames()).find((g) => g.id === req.params.id);
  if (!game) fail(404, 'اللعبة مو مثبّتة على هذا الجهاز.');
  await openSteam(`steam://rungameid/${game.id}`);
  res.json({ ok: true, title: game.title, from: 'Steam' });
});
/*
  التنزيل المباشر بدون نافذة Steam:
  نكتب ملف appmanifest للعبة تملكها في المكتبة اللي اخترتها، وSteam يقرأه وقت التشغيل ويبدأ التنزيل بنفسه وبحسابك.
  Steam ما يشوف الملف وهو شغال، فنقفله بأمره الرسمي ونفتحه مرة ثانية. الترخيص يتحقق منه Steam كالعادة.
*/
const fake = process.env.STEAM_LAUNCHER; // للاختبارات
const launcher = (dir) => fake ?? path.join(dir, 'steam.exe');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function steamRunning() {
  if (fake) return fs.existsSync(`${fake}.on`);
  return /steam\.exe/i.test((await run('tasklist', ['/FI', 'IMAGENAME eq steam.exe', '/NH'], { windowsHide: true })).stdout);
}
async function gameRunning() {
  if (fake) return fs.existsSync(`${fake}.game`);
  try { return parseInt((await run('reg', ['query', 'HKCU\\Software\\Valve\\Steam', '/v', 'RunningAppID'], { windowsHide: true })).stdout.match(/0x([0-9a-f]+)/i)?.[1] ?? '0', 16) > 0; } catch { return false; }
}
// هل Steam يدخل لحاله بعد ما نفتحه؟ لو لا، بيطلب كلمة المرور
function remembersLogin(dir) {
  const users = [...read(path.join(dir, 'config/loginusers.vdf')).matchAll(/"\d{17}"\s*\{([^}]*)\}/g)].map((m) => m[1]), me = users.find((u) => field(u, 'MostRecent') === '1') ?? (users.length === 1 ? users[0] : null);
  return !me || field(me, 'RememberPassword') !== '0'; // ننبّه فقط إذا Steam كاتب صراحة أنه ما يتذكر
}
const direct = () => !!fake || process.platform === 'win32';
const start = (dir, args) => new Promise((ok, no) => { const p = spawn(launcher(dir), args, { detached: true, stdio: 'ignore' }); p.once('spawn', () => { p.unref(); ok(); }); p.once('error', () => no(new HttpError(502, 'ما قدرنا نفتح Steam. افتحه بنفسك.'))); });
const vdf = (s) => String(s).replace(/[\\"]/g, '\\$&').replace(/[\r\n]/g, ' ');
let busy = false;
async function installDirect(id, wantedLib) {
  const dir = await findSteam(), lib = libraries(dir).find((l) => l === wantedLib), folder = steamFolder(id), size = steamSize(id);
  if (!lib) fail(400, 'اختر قرص من القائمة.');
  if (!folder) fail(409, 'ما قدرنا نجهّز هذي اللعبة. نزّلها بنافذة Steam.');
  if (busy) fail(409, 'فيه تنزيل ثاني يتجهّز. انتظر ثواني وجرّب.');
  if ((await manifests()).some((g) => g.id === id)) fail(409, 'اللعبة مثبّتة أو تتنزّل من قبل.');
  const disk = await fs.promises.statfs(lib);
  if (size && disk.bavail * disk.bsize < size.size * 1.02) fail(409, 'المساحة في هذا القرص ما تكفي.');
  if (await gameRunning()) fail(409, 'فيه لعبة شغالة من Steam. اقفلها أول، لأننا نحتاج نعيد فتح Steam.');
  await whileClosed(dir, () => {
    // wx: ما نكتب فوق ملف موجود أبدًا
    fs.writeFileSync(path.join(lib, 'steamapps', `appmanifest_${id}.acf`), `"AppState"\n{\n\t"appid"\t\t"${id}"\n\t"universe"\t\t"1"\n\t"name"\t\t"${vdf(steamName(id) ?? id)}"\n\t"StateFlags"\t\t"1026"\n\t"installdir"\t\t"${vdf(folder)}"\n}\n`, { flag: 'wx' });
  }, true);
}
// يقفل Steam، وينفّذ التعديل، ويرجّعه مثل ما كان حتى لو فشل
async function whileClosed(dir, change, open) {
  busy = true;
  let closed = false;
  try {
    if (await steamRunning()) {
      closed = true;
      await start(dir, ['-shutdown']);
      const until = Date.now() + 60000;
      while (await steamRunning()) { if (Date.now() > until) fail(504, 'Steam ما قفل. اقفله بنفسك وجرّب مرة ثانية.'); await sleep(fake ? 50 : 1000); }
      if (!fake) await sleep(1500);
    }
    await change();
    if (open || closed) { closed = false; await start(dir, ['-silent']); }
  } catch (e) {
    if (closed && !(await steamRunning())) await start(dir, ['-silent']).catch(() => {});
    if (e instanceof HttpError) throw e;
    console.error('تعديل تنزيلات Steam:', e.message);
    fail(500, 'ما قدرنا نكمّل. جرّبها من صفحة التنزيلات في Steam.');
  } finally { busy = false; }
}
// حذف تنزيل ما اكتمل. ما يلمس لعبة مثبّتة أبدًا
async function removeDownload(id) {
  const dir = await findSteam(), pending = async () => (await manifests()).find((g) => g.id === id && !g.installed);
  if (!(await pending())) fail(404, 'ما فيه تنزيل ناقص لهذي اللعبة.');
  if (busy) fail(409, 'فيه تنزيل ثاني يتجهّز. انتظر ثواني وجرّب.');
  if (await gameRunning()) fail(409, 'فيه لعبة شغالة من Steam. اقفلها أول، لأننا نحتاج نعيد فتح Steam.');
  await whileClosed(dir, async () => {
    const g = await pending(); // نتأكد مرة ثانية: ممكن اكتملت وقت ما قفل Steam
    if (!g) fail(409, 'اكتمل التنزيل قبل الحذف، واللعبة صارت مثبّتة.');
    const apps = path.join(g.lib, 'steamapps'), partial = path.join(apps, 'downloading');
    fs.rmSync(path.join(partial, id), { recursive: true, force: true });
    for (const f of fs.existsSync(partial) ? fs.readdirSync(partial) : []) if (f.startsWith(`state_${id}_`)) fs.rmSync(path.join(partial, f), { force: true });
    fs.rmSync(path.join(apps, `appmanifest_${id}.acf`));
    const folder = steamFolder(id);
    if (folder) try { fs.rmdirSync(path.join(apps, 'common', folder)); } catch { /* فيه ملفات: نتركها */ }
  });
}

// كل اللي تحتاجه نافذة التنزيل: حجم اللعبة، ومكتبات Steam ومساحتها
localRoutes.get('/install/:id', async (req, res) => {
  const dir = await findSteam();
  if (!dir) fail(404, 'ما لقينا Steam على هذا الجهاز.');
  ownedGames(dir); // يجهّز معلومات الأحجام
  const drives = [];
  for (const lib of libraries(dir)) {
    try { const s = await fs.promises.statfs(lib); drives.push({ path: lib, free: s.bavail * s.bsize, total: s.blocks * s.bsize }); } catch { /* قرص مفصول */ }
  }
  res.json({ ...(steamSize(req.params.id) ?? { size: null, download: null }), drives, direct: direct() && !!steamFolder(req.params.id) && ownedGames(dir).some((g) => g.id === req.params.id), remembers: !!fake || remembersLogin(dir) });
});
// التنزيل نفسه يسويه Steam بحساب صاحب الجهاز: يشتغل للألعاب اللي في حسابه والمجانية
localRoutes.post('/install/:id', async (req, res) => {
  const { id } = req.params;
  const dir = await findSteam(), mine = dir && ownedGames(dir).some((g) => g.id === id);
  if (!mine && (!/^\d{1,10}$/.test(id) || !get("SELECT 1 FROM releases, json_each(releases.stores) s WHERE json_extract(s.value,'$.app')=? UNION SELECT 1 FROM retro, json_each(retro.stores) s WHERE retro.pc=1 AND json_extract(s.value,'$.app')=? UNION SELECT 1 FROM retro WHERE json_extract(alt,'$.get.app')=? UNION SELECT 1 FROM demos WHERE app=? UNION SELECT 1 FROM specs WHERE json_extract(data,'$.demo')=?", id, id, id, Number(id), Number(id)))) fail(404, 'ما لقينا هذي اللعبة في Steam.');
  if (req.body.library) {
    if (!mine || !direct()) fail(409, 'التنزيل المباشر للألعاب اللي في حسابك.');
    await installDirect(id, req.body.library);
    return res.json({ ok: true });
  }
  await openSteam(`steam://install/${id}`);
  res.json({ ok: true });
});
localRoutes.delete('/download/:id', async (req, res) => { await removeDownload(req.params.id); res.json({ ok: true }); });
localRoutes.post('/downloads', async (_req, res) => { await openSteam('steam://open/downloads'); res.json({ ok: true }); });
