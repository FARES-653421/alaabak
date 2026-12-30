/*
  قوائم بلايستيشن 1 و2 و3: كل ألعاب الأجهزة القديمة من IGDB، كل جهاز لحاله.
  معلومات وصور وروابط رسمية بس، وما فيها ملفات ألعاب. ما تتغيّر كثير، فنحدّثها مرة في الأسبوع.
*/
import { Router } from 'express';
import { db, get, all, run, tx, normalize } from './db.js';
import { fail } from './http.js';
import { SHELLS } from './catalog.js';
import { freeList } from './free.js';
import { withArabic } from './arabic.js';
import { config } from './config.js';
import { ADULT, FIELDS, storesOf, cleanRelease, details, hasKeys, pause, query, setOldGames, setting, sync, store } from './market.js';

db.exec(`
CREATE TABLE IF NOT EXISTS retro (
  id INTEGER PRIMARY KEY, title TEXT NOT NULL, summary TEXT NOT NULL, studio TEXT NOT NULL, genres TEXT NOT NULL, cover TEXT, shots TEXT NOT NULL,
  stores TEXT NOT NULL, fame INTEGER NOT NULL, url TEXT NOT NULL, search TEXT NOT NULL, pc INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS retro_on (
  device INTEGER NOT NULL, game_id INTEGER NOT NULL REFERENCES retro(id) ON DELETE CASCADE, at INTEGER, PRIMARY KEY (device, game_id)
);`);
// alt: نسخة الكمبيوتر الرسمية لما يكون اسمها مختلف (ريميك أو ريماستر): {title, get}
if (!all('PRAGMA table_info(retro)').some((c) => c.name === 'alt')) db.exec('ALTER TABLE retro ADD COLUMN alt TEXT');
const VERSION = '2', KIN = ['remasters', 'remakes', 'ports', 'expanded_games'];

export const DEVICES = { 1: 7, 2: 8, 3: 9 }; // رقم الجهاز عندنا: رقمه في IGDB
const SKIP = new Set([1, 2, 5, 6, 7, 12, 13, 14]), WEEK = 7 * 86400000, PAGE = 500, MAX = 10000; // المجموعات (3) تبقى، لأنها أقراص انباعت لحالها

const PC_STORES = ['Steam', 'GOG', 'Epic Games', 'EA', 'Ubisoft'];
const pick = (list) => PC_STORES.map((n) => list.find((s) => s.name === n)).find(Boolean) ?? null;
function altOf(g) {
  const kin = KIN.flatMap((k) => g[k] ?? []).filter((x) => x.name && x.platforms?.includes(6)).map((x) => ({ title: x.name, get: pick(storesOf(x.websites)) })).filter((x) => x.get);
  return kin.find((x) => x.get.app) ?? kin[0] ?? null;
}
export function toRetro(g) {
  if (!g.name || SKIP.has(g.game_type) || g.themes?.includes(ADULT)) return null;
  const on = {};
  for (const [device, p] of Object.entries(DEVICES)) if (g.platforms?.includes(p)) {
    const dates = (g.release_dates ?? []).filter((d) => d.platform === p && d.date).map((d) => d.date * 1000);
    on[device] = dates.length ? Math.min(...dates) : null;
  }
  const d = details(g, false), pc = g.platforms?.includes(6) ? 1 : 0;
  return Object.keys(on).length ? { ...d, fame: g.total_rating_count ?? 0, pc, on, alt: pc && pick(d.stores) ? null : altOf(g) } : null;
}
function save(r) {
  run(`INSERT INTO retro (id,title,summary,studio,genres,cover,shots,stores,fame,url,search,pc,alt) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT DO UPDATE SET title=excluded.title, summary=excluded.summary, studio=excluded.studio, genres=excluded.genres, cover=excluded.cover,
    shots=excluded.shots, stores=excluded.stores, fame=excluded.fame, url=excluded.url, search=excluded.search, pc=excluded.pc, alt=excluded.alt`,
  r.id, r.title, r.summary, r.studio, JSON.stringify(r.genres), r.cover, JSON.stringify(r.shots), JSON.stringify(r.stores), r.fame, r.url, normalize(`${r.title} ${r.studio}`), r.pc, r.alt ? JSON.stringify(r.alt) : null);
  run('DELETE FROM retro_on WHERE game_id=?', r.id);
  for (const [d, at] of Object.entries(r.on)) run('INSERT INTO retro_on VALUES (?,?,?)', Number(d), r.id, at);
}
export const exportRetro = () => all('SELECT * FROM retro ORDER BY id').map((r) => ({ id: r.id, title: r.title, summary: r.summary.slice(0, 500), studio: r.studio, genres: JSON.parse(r.genres), cover: r.cover, shots: JSON.parse(r.shots), stores: JSON.parse(r.stores),
  fame: r.fame, url: r.url, pc: r.pc, ...(r.alt && { alt: JSON.parse(r.alt) }), on: Object.fromEntries(all('SELECT device, at FROM retro_on WHERE game_id=?', r.id).map((x) => [x.device, x.at])) }));
export function cleanRetro(r) {
  const c = cleanRelease({ ...r, at: 0, pc: 0 }), on = {};
  for (const d of Object.keys(DEVICES)) if (r?.on && Object.hasOwn(r.on, d)) on[d] = Number.isFinite(r.on[d]) ? r.on[d] : null;
  const get = pick(storesOf([{ url: typeof r?.alt?.get?.url === 'string' ? r.alt.get.url.slice(0, 500) : '' }])), alt = get && typeof r.alt.title === 'string' ? { title: r.alt.title.slice(0, 300), get } : null;
  return c && Object.keys(on).length ? { ...c, fame: Number(r.fame) || 0, pc: r.pc === 1 ? 1 : 0, on, alt } : null;
}

let running = null;
export const syncRetro = (force) => (running ??= doSync(force).finally(() => { running = null; }));
async function doSync(force) {
  if (!hasKeys()) {
    if (!config.catalogUrl) return 0;
    const load = async (f) => { const r = await fetch(`${config.catalogUrl}/${f}`, { signal: AbortSignal.timeout(120000) }); if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); };
    const { retro } = await load('version.json');
    if (!/^[0-9a-f]{16}$/.test(retro ?? '') || retro === setting('retro_hash')) return 0;
    const list = (await load(`retro.json?v=${retro}`)).map(cleanRetro).filter(Boolean);
    tx(() => { list.forEach(save); store('retro_hash', retro); });
    return list.length;
  }
  if (!force && setting('retro_v') === VERSION && Date.now() - Number(setting('retro_last') ?? 0) < WEEK) return 0;
  let count = 0;
  for (const p of Object.values(DEVICES)) for (let offset = 0; offset < MAX; offset += PAGE) {
    const rows = await query(`fields ${FIELDS},platforms,total_rating_count,${KIN.map((k) => `${k}.name,${k}.platforms,${k}.websites.url`).join(',')}; where platforms = (${p}) & version_parent = null; sort id asc; limit ${PAGE}; offset ${offset};`);
    const list = rows.map(toRetro).filter(Boolean);
    tx(() => list.forEach(save)); count += list.length;
    if (rows.length < PAGE) break;
    await pause(300);
  }
  store('retro_last', Date.now()); store('retro_v', VERSION);
  return count;
}
// بعد تحديث السوق، عشان ما نتعدى حد الطلبات
export function scheduleRetro() {
  const tick = () => sync().catch(() => {}).then(() => syncRetro()).then((n) => n && console.log(`قوائم بلايستيشن: ${n} لعبة`), (e) => console.error('تحديث قوائم بلايستيشن فشل:', e.message));
  if (hasKeys() || config.catalogUrl) tick();
  setInterval(() => (hasKeys() || config.catalogUrl) && tick(), 3600000).unref();
}

// وين تنزل نسخة الكمبيوتر الرسمية: Steam أول، لأن برنامجنا ينزّل منه
const card = (r) => { const alt = r.alt ? JSON.parse(r.alt) : null; return ({ get: (r.pc ? pick(JSON.parse(r.stores)) : null) ?? alt?.get ?? null, ...(alt && { alt: alt.title }), id: r.id, title: r.title, studio: r.studio, at: r.at ?? null, cover: r.cover, pc: !!r.pc, shell: SHELLS[r.id % SHELLS.length] }); };
const SIZE = 36, SORTS = { name: 'title COLLATE NOCASE, id', new: 'at IS NULL, at DESC, id', old: 'at IS NULL, at, id' };
const like = (q) => `%${normalize(q).slice(0, 80).replace(/[\\%_]/g, '\\$&')}%`;
export const retroRoutes = Router();
setOldGames((t) => all('SELECT r.*, min(o.at) at, group_concat(o.device) devices FROM retro r JOIN retro_on o ON o.game_id=r.id WHERE r.title LIKE ? GROUP BY r.id ORDER BY at IS NULL, at', t).map((r) => ({ ...card(r), devices: r.devices.split(',').map(Number).sort() })));
// بحث في الأجهزة الثلاثة مع بعض
retroRoutes.get('/playstation', (req, res) => {
  const counts = Object.fromEntries(Object.keys(DEVICES).map((d) => [d, get('SELECT count(*) n FROM retro_on WHERE device=?', Number(d)).n]));
  const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
  res.json({ counts, games: q ? all(`SELECT r.*, min(o.at) at, group_concat(o.device) devices FROM retro r JOIN retro_on o ON o.game_id=r.id WHERE r.search LIKE ? ESCAPE '\\' GROUP BY r.id ORDER BY lower(r.title)=? DESC, r.fame DESC, r.id LIMIT 12`, like(q), q.toLowerCase()).map((r) => ({ ...card(r), devices: r.devices.split(',').map(Number).sort() })) : [] });
});
retroRoutes.get('/playstation/free', (_req, res) => res.json({ games: freeList }));
retroRoutes.get('/playstation/game/:id', (req, res) => {
  const r = get('SELECT * FROM retro WHERE id=?', Number(req.params.id) || 0) ?? fail(404, 'ما لقينا هذي اللعبة.');
  res.json({ game: withArabic({ ...card(r), summary: r.summary, genres: JSON.parse(r.genres), shots: JSON.parse(r.shots), stores: JSON.parse(r.stores), url: r.url }),
    on: all('SELECT device, at FROM retro_on WHERE game_id=? ORDER BY device', r.id), release: !!get('SELECT 1 FROM releases WHERE id=?', r.id) });
});
retroRoutes.get('/playstation/:device', (req, res) => {
  const device = Number(req.params.device); if (!DEVICES[device]) fail(404, 'ما عندنا قائمة لهذا الجهاز.');
  const { q, genre, sort } = req.query, page = Math.min(500, Math.max(0, Number.parseInt(req.query.page, 10) || 0)), where = ['o.device=?'], args = [device];
  if (typeof q === 'string' && q.trim()) { where.push(`r.search LIKE ? ESCAPE '\\'`); args.push(like(q)); }
  if (typeof genre === 'string' && genre) { where.push('EXISTS (SELECT 1 FROM json_each(r.genres) WHERE value=?)'); args.push(genre); }
  if (req.query.only === 'pc') where.push(`(r.alt IS NOT NULL OR r.pc=1 AND EXISTS (SELECT 1 FROM json_each(r.stores) WHERE json_extract(value,'$.name') IN (${PC_STORES.map((n) => `'${n}'`).join(',')})))`);
  const from = `FROM retro r JOIN retro_on o ON o.game_id=r.id WHERE ${where.join(' AND ')}`;
  const rows = all(`SELECT r.*, o.at at ${from} ORDER BY ${Object.hasOwn(SORTS, sort ?? '') ? SORTS[sort] : 'fame DESC, r.id'} LIMIT ${SIZE + 1} OFFSET ${page * SIZE}`, ...args);
  res.json({ total: get(`SELECT count(*) n ${from}`, ...args).n, more: rows.length > SIZE, games: rows.slice(0, SIZE).map(card), loading: !!running,
    genres: all('SELECT DISTINCT j.value v FROM retro r JOIN retro_on o ON o.game_id=r.id, json_each(r.genres) j WHERE o.device=? ORDER BY v', device).map((x) => x.v) });
});
