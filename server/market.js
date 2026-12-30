/*
  سوق الألعاب: يجيب كل ألعاب الكمبيوتر الجديدة والقادمة من IGDB (قاعدة بيانات تابعة لـ Twitch)
  ويخزنها عندنا، ويحدّثها كل ساعة. الشراء والتنزيل يتم من المتجر الرسمي لكل لعبة.
*/
import { Router } from 'express';
import { db, get, all, run, tx, normalize } from './db.js';
import { needUser, needAdmin } from './auth.js';
import { fail, text, rateLimit } from './http.js';
import { pullArabic, withArabic } from './arabic.js';
import { dealsRoutes } from './deals.js';
import { freeGamesRoutes, freeList, gifts, isFree, pullFree } from './freegames.js';
import { SHELLS } from './catalog.js';
import { config } from './config.js';

db.exec(`
CREATE TABLE IF NOT EXISTS releases (
  id INTEGER PRIMARY KEY,            -- رقم اللعبة في IGDB
  title TEXT NOT NULL, summary TEXT NOT NULL, studio TEXT NOT NULL, genres TEXT NOT NULL,
  released_at INTEGER NOT NULL, cover TEXT, shots TEXT NOT NULL, stores TEXT NOT NULL,
  hypes INTEGER NOT NULL, url TEXT NOT NULL, search TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS releases_date ON releases(released_at);
CREATE TABLE IF NOT EXISTS my_releases (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  release_id INTEGER NOT NULL REFERENCES releases(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('own','wish')), added_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, release_id)
);`);
// 0 = اللعبة نزلت على أجهزة ثانية وما نزلت على الكمبيوتر للحين
if (!all('PRAGMA table_info(releases)').some((c) => c.name === 'pc')) db.exec('ALTER TABLE releases ADD COLUMN pc INTEGER NOT NULL DEFAULT 1');
// ألعاب نتابعها قبل ما توصل الكمبيوتر. أول ما ينزل إصدار الكمبيوتر تصير لعبة عادية لحالها
const WATCH = { 'grand-theft-auto-vi': 'gta 6 gta6 gta vi جي تي اي 6 قراند 6 قراند ٦ قراند6 قرند 6 قرنت 6 جراند 6 غراند 6 قراند ثفت اوتو 6' };
const watched = (url) => WATCH[/^https:\/\/www\.igdb\.com\/games\/([\w-]+)$/.exec(url ?? '')?.[1]];

const TOKEN_URL = process.env.IGDB_TOKEN_URL ?? 'https://id.twitch.tv/oauth2/token';
const API_URL = process.env.IGDB_API_URL ?? 'https://api.igdb.com/v4';
const DAY = 86400, HOUR = 3600 * 1000, PAGE = 500, MAX_PAGES = 60;
export const pause = (ms) => new Promise((r) => setTimeout(r, ms));

export const setting = (k) => get('SELECT value FROM settings WHERE key=?', k)?.value ?? null;
export const store = (k, v) => run('INSERT INTO settings VALUES (?,?) ON CONFLICT DO UPDATE SET value=excluded.value', k, String(v));
const keys = () => ({
  id: process.env.TWITCH_CLIENT_ID || setting('igdb_id'),
  secret: process.env.TWITCH_CLIENT_SECRET || setting('igdb_secret'),
});
export const hasKeys = () => { const k = keys(); return !!(k.id && k.secret); };
export const connected = () => hasKeys() || !!config.catalogUrl;

let token = null;
async function login({ id, secret }) {
  let res;
  try {
    res = await fetch(TOKEN_URL, { method: 'POST', signal: AbortSignal.timeout(20000), body: new URLSearchParams({ client_id: id, client_secret: secret, grant_type: 'client_credentials' }) });
  } catch { fail(502, 'ما قدرنا نوصل لـ Twitch. تأكد من اتصال الخادم بالإنترنت.'); }
  if (res.status === 400 || res.status === 401 || res.status === 403) fail(400, 'Twitch ما قبل المفاتيح. تأكد أنك نسختها كاملة.');
  if (!res.ok) fail(502, `Twitch رد بخطأ ${res.status}. جرّب بعد شوي.`);
  const data = await res.json();
  token = { value: data.access_token, id, expires: Date.now() + (data.expires_in - 300) * 1000 };
}
export async function query(body) {
  for (let attempt = 0; ; attempt++) {
    const k = keys();
    if (!token || token.id !== k.id || token.expires < Date.now()) await login(k);
    const res = await fetch(`${API_URL}/games`, { method: 'POST', signal: AbortSignal.timeout(30000), headers: { 'Client-ID': k.id, Authorization: `Bearer ${token.value}`, Accept: 'application/json' }, body });
    if (res.ok) return res.json();
    if (attempt >= 3) fail(502, `IGDB رد بخطأ ${res.status}.`);
    if (res.status === 401) token = null; else await pause(1000 * 2 ** attempt);
  }
}

const STORES = [
  ['Steam', /(^|\.)steampowered\.com$/], ['Epic Games', /(^|\.)epicgames\.com$/], ['GOG', /(^|\.)gog\.com$/],
  ['itch.io', /(^|\.)itch\.io$/], ['Xbox', /(^|\.)(xbox|microsoft)\.com$/], ['EA', /(^|\.)ea\.com$/], ['Ubisoft', /(^|\.)(ubisoft|ubi)\.com$/],
];
const CONSOLES = [['PlayStation', /(^|\.)playstation\.com$/], ['Rockstar', /(^|\.)rockstargames\.com$/]];
export function storesOf(websites = [], pc = true) {
  const found = new Map();
  for (const w of websites) {
    let u; try { u = new URL(w.url); } catch { continue; }
    if (!['https:', 'http:'].includes(u.protocol)) continue;
    const name = (pc ? STORES : [...CONSOLES, ...STORES]).find(([, re]) => re.test(u.hostname))?.[0];
    if (!name || found.has(name)) continue;
    // نتجاهل روابط المجتمع والدعم، ونقبل صفحة اللعبة بس
    const app = name === 'Steam' ? u.pathname.match(/^\/app\/(\d+)/)?.[1] : undefined;
    if (name === 'Steam' && !app) continue;
    u.protocol = 'https:';
    found.set(name, { name, url: u.href, ...(app && { app }) });
  }
  return [...found.values()];
}
const GENRES = { Adventure: 'مغامرة', 'Role-playing (RPG)': 'تقمص أدوار', Shooter: 'إطلاق نار', Puzzle: 'ألغاز', Racing: 'سباق', Simulator: 'محاكاة', Sport: 'رياضة', Strategy: 'استراتيجية', 'Real Time Strategy (RTS)': 'استراتيجية', 'Turn-based strategy (TBS)': 'استراتيجية بالأدوار', Fighting: 'قتال', Platform: 'منصات', Arcade: 'أركيد', Indie: 'مستقلة', Tactical: 'تكتيك', Music: 'موسيقى', 'Visual Novel': 'رواية مرئية', 'Card & Board Game': 'ورق وطاولة', "Hack and slash/Beat 'em up": 'أكشن', MOBA: 'موبا', 'Point-and-click': 'مغامرة', 'Quiz/Trivia': 'أسئلة', Pinball: 'بينبول' };
const SKIP_TYPES = new Set([1, 2, 3, 5, 6, 7, 12, 13, 14]); // إضافات وحزم ومودات وتحديثات
export const ADULT = 42;
const image = (v) => (/^[\w-]+$/.test(v ?? '') ? v : null);

export function details(g, pc) {
  const makers = g.involved_companies ?? [];
  return {
    id: g.id, title: g.name, summary: g.summary ?? '', studio: (makers.find((c) => c.developer) ?? makers.find((c) => c.publisher))?.company?.name ?? '',
    genres: [...new Set((g.genres ?? []).map((x) => GENRES[x.name] ?? x.name))], cover: image(g.cover?.image_id), shots: (g.screenshots ?? []).map((s) => image(s.image_id)).filter(Boolean).slice(0, 6),
    stores: storesOf(g.websites, pc), url: /^https:\/\/www\.igdb\.com\//.test(g.url ?? '') ? g.url : 'https://www.igdb.com/',
  };
}
export function toRelease(g, _i, bundle) {
  if (!g.name || !g.first_release_date || (SKIP_TYPES.has(g.game_type) && !(bundle === true && g.game_type === 3)) || g.themes?.includes(ADULT)) return null;
  // تاريخ الكمبيوتر الفعلي هو اللي يقرر، مو وجوده في القائمة
  const pcAt = watched(g.url) ? Math.min(...(g.release_dates ?? []).filter((d) => d.platform === 6 && d.date * 1000 <= Date.now()).map((d) => d.date)) : g.first_release_date, pc = Number.isFinite(pcAt);
  return { ...details(g, pc), at: (pc ? pcAt : g.first_release_date) * 1000, pc: Number(pc), hypes: g.hypes ?? 0 };
}

export const FIELDS = 'name,summary,first_release_date,game_type,hypes,url,themes,release_dates.date,release_dates.platform,genres.name,cover.image_id,screenshots.image_id,websites.url,involved_companies.developer,involved_companies.publisher,involved_companies.company.name';
const save = (r) => run(`INSERT INTO releases (id,title,summary,studio,genres,released_at,cover,shots,stores,hypes,url,search,pc) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT DO UPDATE SET title=excluded.title, summary=excluded.summary, studio=excluded.studio, genres=excluded.genres,
  released_at=excluded.released_at, cover=excluded.cover, shots=excluded.shots, stores=excluded.stores, hypes=excluded.hypes, url=excluded.url, search=excluded.search, pc=excluded.pc`,
  r.id, r.title, r.summary, r.studio, JSON.stringify(r.genres), r.at, r.cover, JSON.stringify(r.shots), JSON.stringify(r.stores), r.hypes, r.url, normalize(`${r.title} ${r.studio} ${r.genres.join(' ')} ${watched(r.url) ?? ''}`), r.pc);

// البحث يوصل لكل ألعاب الكمبيوتر، حتى القديمة: نسأل IGDB ونحفظ النتيجة عندنا
const asked = new Map();
async function searchAll(q) {
  const key = normalize(q).slice(0, 80);
  if (key.length < 2 || !hasKeys()) return [];
  const old = asked.get(key);
  if (old && old.until > Date.now()) return old.ids;
  if (asked.size > 500) asked.clear();
  try {
    const rows = await query(`search "${q.slice(0, 80).replace(/["\\\n\r;]/g, ' ')}"; fields ${FIELDS}; where platforms = (6) & version_parent = null; limit 50;`);
    const found = rows.map(toRelease).filter(Boolean);
    tx(() => found.forEach(save));
    const ids = found.map((r) => r.id);
    asked.set(key, { ids, until: Date.now() + 6 * HOUR });
    return ids;
  } catch (e) { console.error('البحث في IGDB فشل:', e.message); return []; }
}
const searchLimit = rateLimit({ max: 60, windowMs: 60 * 1000, message: 'بحث كثير ورا بعض. انتظر دقيقة.' });

let running = null;
export function sync(full = false) {
  running ??= (hasKeys() ? doSync(full) : pullCatalog()).finally(() => { running = null; });
  return running;
}
async function doSync(full) {
  const started = Date.now(), now = Math.floor(started / 1000);
  const last = Number(setting('igdb_last') ?? 0), lastFull = Number(setting('igdb_full') ?? 0);
  full ||= !last || started - lastFull > 24 * HOUR;
  // مرة في اليوم نراجع المدة كاملة، وكل ساعة نجيب اللي تغيّر فقط. 6 = كمبيوتر ويندوز
  const where = [`platforms = (6)`, `version_parent = null`, `first_release_date > ${now - 120 * DAY}`, `first_release_date < ${now + 365 * DAY}`];
  if (!full) where.push(`updated_at > ${Math.floor(last / 1000) - 600}`);
  try {
    let count = 0;
    for (let page = 0; page < MAX_PAGES; page++) {
      const rows = await query(`fields ${FIELDS}; where ${where.join(' & ')}; sort id asc; limit ${PAGE}; offset ${page * PAGE};`);
      tx(() => {
        for (const row of rows) {
          const r = toRelease(row);
          if (!r) { run('DELETE FROM releases WHERE id=?', row.id); continue; }
          save(r);
          count++;
        }
      });
      if (rows.length < PAGE) break;
      await pause(300); // الحد المسموح 4 طلبات في الثانية
    }
    try { const list = (await query(`fields ${FIELDS}; where slug = (${Object.keys(WATCH).map((s) => `"${s}"`).join(',')}); limit 10;`)).filter((g) => watched(g.url)).map(toRelease).filter(Boolean); tx(() => list.forEach(save)); } catch (e) { console.error('الألعاب المتابَعة:', e.message); }
    store('igdb_last', started); if (full) store('igdb_full', started);
    store('igdb_error', '');
    return count;
  } catch (e) { store('igdb_error', e.status ? e.message : 'انقطع الاتصال بـ IGDB.'); throw e; }
}
// ألعاب أقدم ومعروفة، عشان البحث يلقاها في النسخ اللي ما فيها مفاتيح
export async function syncPopular(minRatings = 12) {
  // مجموعات تنباع لحالها وما لها أجزاء منفصلة على الكمبيوتر
  try { const list = (await query(`fields ${FIELDS}; where name ~ "Uncharted: Legacy of Thieves"* & platforms = (6); limit 5;`)).map((g) => toRelease(g, 0, true)).filter((g) => g?.stores.length); console.log('مجموعات:', list.map((g) => `${g.title} ${g.stores.map((x) => x.name)}`).join(' | ')); tx(() => list.forEach(save)); } catch (e) { console.error('المجموعات:', e.message); }
  for (let page = 0; page < MAX_PAGES; page++) {
    const rows = await query(`fields ${FIELDS}; where platforms = (6) & version_parent = null & total_rating_count > ${minRatings}; sort id asc; limit ${PAGE}; offset ${page * PAGE};`);
    tx(() => rows.map(toRelease).filter(Boolean).forEach(save));
    if (rows.length < PAGE) return;
    await pause(300);
  }
}

// قائمة منشورة: نتحقق من كل حقل، لأنها جاية من الشبكة
const str = (v, max) => (typeof v === 'string' ? v.slice(0, max) : '');
export function cleanRelease(r) {
  if (!Number.isSafeInteger(r?.id) || !str(r.title, 1) || !Number.isFinite(r.at)) return null;
  const list = (v) => (Array.isArray(v) ? v : []);
  const pc = r.pc === 0 ? 0 : 1;
  return { id: r.id, pc, title: str(r.title, 300), summary: str(r.summary, 6000), studio: str(r.studio, 200), genres: list(r.genres).map((g) => str(g, 60)).slice(0, 8), at: r.at, cover: image(r.cover), shots: list(r.shots).map(image).filter(Boolean).slice(0, 6),
    stores: storesOf(list(r.stores).map((s) => ({ url: str(s?.url, 500) })), !!pc), hypes: Number(r.hypes) || 0, url: /^https:\/\/www\.igdb\.com\//.test(r.url ?? '') ? str(r.url, 500) : 'https://www.igdb.com/' };
}
async function pullCatalog() {
  try {
    const load = async (f) => { const r = await fetch(`${config.catalogUrl}/${f}`, { signal: AbortSignal.timeout(120000) }); if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); };
    const { parts, ar, free } = await load('version.json');
    const have = JSON.parse(setting('catalog_parts') ?? '{}');
    let count = 0;
    for (const [k, hash] of Object.entries(parts ?? {})) {
      if (!/^\d{1,6}$/.test(k) || !/^[0-9a-f]{16}$/.test(hash) || have[k] === hash) continue;
      const list = (await load(`p/${k}.json?v=${hash}`)).map(cleanRelease).filter(Boolean);
      tx(() => { list.forEach(save); have[k] = hash; store('catalog_parts', JSON.stringify(have)); }); // لو انقطع النت نكمّل من نفس المكان
      count += list.length;
    }
    await pullArabic(load, ar).catch((e) => console.error('الأوصاف العربية:', e.message));
    await pullFree(load, free).catch((e) => console.error('الألعاب المجانية:', e.message));
    store('igdb_last', Date.now()); store('igdb_error', '');
    return count;
  } catch (e) { store('igdb_error', 'ما قدرنا نحدّث قائمة الألعاب. نجرّب مرة ثانية بعد ساعة.'); throw e; }
}
export function schedule() {
  const tick = () => !!connected() && sync().then((n) => console.log(`تحديث السوق: ${n} لعبة`), (e) => console.error('تحديث السوق فشل:', e.message));
  tick(); setInterval(tick, hasKeys() ? HOUR : 3 * HOUR).unref();
}

const card = (r) => ({
  id: r.id, title: r.title, studio: r.studio, genres: JSON.parse(r.genres), at: r.released_at, cover: r.cover, pc: !!r.pc, shot: JSON.parse(r.shots)[0] ?? null,
  stores: JSON.parse(r.stores), free: isFree(r.id), shell: SHELLS[r.id % SHELLS.length],
});
export const myReleases = (userId, kind) => all('SELECT r.* FROM my_releases m JOIN releases r ON r.id=m.release_id WHERE m.user_id=? AND m.kind=? ORDER BY m.added_at DESC', userId, kind).map(card);

export function marketHome() {
  const now = Date.now();
  const top = all(`SELECT * FROM releases WHERE (released_at BETWEEN ? AND ? OR pc=0) AND shots<>'[]' AND (stores<>'[]' OR pc=0) AND cover IS NOT NULL ORDER BY pc, hypes DESC, released_at DESC LIMIT 5`, now - 45 * DAY * 1000, now);
  // لعبتين مجانية في الواجهة، تتبدّل كل يوم
  const pool = freeList(24).filter((r) => r.shots !== '[]' && r.cover && !top.some((t) => t.id === r.id)), day = Math.floor(now / 86400000), pick = pool.length > 1 ? [pool[(day * 2) % pool.length], pool[(day * 2 + 1) % pool.length]] : pool;
  return {
    connected: connected(),
    spotlight: [...top.slice(0, 5 - pick.length), ...pick].map((r) => withArabic({ ...card(r), summary: r.summary })),
    free: freeList(12).map(card), gifts: gifts(),
    fresh: all('SELECT * FROM releases WHERE released_at<=? AND cover IS NOT NULL ORDER BY released_at DESC, hypes DESC LIMIT 12', now).map(card),
    soon: all('SELECT * FROM releases WHERE released_at>? AND cover IS NOT NULL ORDER BY hypes DESC, released_at LIMIT 6', now).map(card),
  };
}

export const marketRoutes = Router();
// بطاقات بلايستيشن تجي من retro.js بعد ما يشتغل، عشان ما يستورد كل ملف الثاني
let oldGames = () => []; export const setOldGames = (f) => { oldGames = f; };
const SIZE = 36;
marketRoutes.get('/releases', (req, res, next) => (req.query.q ? searchLimit(req, res, next) : next()), async (req, res) => {
  const { when, store: shop, q, sort } = req.query, now = Date.now();
  const page = Math.min(500, Math.max(0, Number.parseInt(req.query.page, 10) || 0));
  const where = ['1'], args = [], rank = [];
  let relevance = null;
  if (when === 'new') { where.push('released_at<=?'); args.push(now); }
  if (when === 'soon') { where.push('released_at>?'); args.push(now); }
  if (STORES.some(([n]) => n === shop)) { where.push(`EXISTS (SELECT 1 FROM json_each(stores) WHERE json_extract(value,'$.name')=?)`); args.push(shop); }
  if (typeof q === 'string' && q.trim()) { const ids = await searchAll(q), t = q.trim().toLowerCase();
    // الاسم المطابق أول، ثم اللي يبدأ بالكلمة، ثم ترتيب IGDB
    relevance = `CASE WHEN pc=0 OR lower(title)=? THEN 0 WHEN substr(lower(title),1,?)=? THEN 1 ELSE 2 END, CASE instr(?, ','||id||',') WHEN 0 THEN 1e9 ELSE instr(?, ','||id||',') END, hypes DESC, id`;
    const list = `,${ids.join(',')},`; rank.push(t, t.length, t, list, list);
    where.push(`(search LIKE ? ESCAPE '\\' OR id IN (${ids.join(',') || 'NULL'}))`); args.push(`%${normalize(q).slice(0, 80).replace(/[\\%_]/g, '\\$&')}%`); }
  const order = relevance && !sort ? relevance : sort === 'hype' ? 'hypes DESC, released_at DESC, id' : when === 'soon' ? 'released_at, id' : 'released_at DESC, id';
  const w = where.join(' AND ');
  const rows = all(`SELECT * FROM releases WHERE ${w} ORDER BY ${order} LIMIT ${SIZE + 1} OFFSET ${page * SIZE}`, ...args, ...(relevance && !sort ? rank : []));
  res.json({ connected: connected(), storeNames: STORES.map(([n]) => n), total: get(`SELECT count(*) n FROM releases WHERE ${w}`, ...args).n, more: rows.length > SIZE, games: rows.slice(0, SIZE).map(card) });
});
marketRoutes.use(freeGamesRoutes(card));
marketRoutes.use(dealsRoutes(card, (id) => myReleases(id, 'wish'), (like) => oldGames(like)));
const find = (req) => get('SELECT * FROM releases WHERE id=?', Number(req.params.id) || 0) ?? fail(404, 'ما لقينا هذي اللعبة.');
marketRoutes.get('/releases/:id', (req, res) => {
  const r = find(req);
  res.json({ game: withArabic({ ...card(r), summary: r.summary, shots: JSON.parse(r.shots), url: r.url }),
    mine: req.user ? get('SELECT kind FROM my_releases WHERE user_id=? AND release_id=?', req.user.id, r.id)?.kind ?? null : null });
});
marketRoutes.put('/releases/:id/mine', needUser, (req, res) => {
  const r = find(req), { kind } = req.body;
  if (!['own', 'wish'].includes(kind)) fail(400, 'اختيار غير معروف.');
  run('INSERT INTO my_releases VALUES (?,?,?,?) ON CONFLICT DO UPDATE SET kind=excluded.kind, added_at=excluded.added_at', req.user.id, r.id, kind, Date.now());
  res.json({ ok: true });
});
marketRoutes.delete('/releases/:id/mine', needUser, (req, res) => {
  run('DELETE FROM my_releases WHERE user_id=? AND release_id=?', req.user.id, Number(req.params.id) || 0);
  res.json({ ok: true });
});

const status = () => ({ connected: connected(), fromEnv: !!process.env.TWITCH_CLIENT_ID, syncing: !!running, count: get('SELECT count(*) n FROM releases').n, last: Number(setting('igdb_last')) || null, error: setting('igdb_error') || null });
export const sourceRoutes = Router();
sourceRoutes.use(needAdmin);
sourceRoutes.get('/', (_req, res) => res.json(status()));
sourceRoutes.put('/', async (req, res) => {
  const id = text(req.body.clientId, 'Client ID', { max: 200 }), secret = text(req.body.clientSecret, 'Client Secret', { max: 200 });
  await login({ id, secret }); // نتأكد أنها تشتغل قبل الحفظ
  store('igdb_id', id); store('igdb_secret', secret);
  sync(true).catch(() => {});
  res.json(status());
});
sourceRoutes.post('/sync', (_req, res) => {
  if (!connected()) fail(409, 'اربط المصدر أول.');
  sync(true).catch(() => {});
  res.json(status());
});
