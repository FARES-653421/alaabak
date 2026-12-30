/*
  يضيف للموقع مواصفات الألعاب ووصفها بالعربي. يشتغل بعد build-site على مرتين:
    prepare: يجيب اللي نشرناه قبل، ويكمّل المواصفات من Steam، ويكتب قائمة اللي يحتاج ترجمة
    finish:  يضيف الترجمة وينشر الأجزاء
  كل مرة ياخذ جزء، والأشهر أول، لين تكتمل القائمة.
*/
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';

process.env.DATA_DIR ??= fs.mkdtempSync(path.join(os.tmpdir(), 'alaabak-enrich-'));
const { steamPage } = await import('../server/steam-specs.js');
const out = '_site', work = process.env.WORK_DIR ?? '_work', DAY = 86400000, now = Date.now();
const read = (f) => JSON.parse(fs.readFileSync(f, 'utf8')), put = (f, d) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, JSON.stringify(d)); };
const sum = (t, n = 16) => crypto.createHash('sha256').update(t).digest('hex').slice(0, n);
// لعبة الواجهة: نص مكتوب باليد بدل الترجمة الآلية
const HAND = { 'grand-theft-auto-vi': 'لعبة أكشن ومغامرات في عالم مفتوح من روكستار. تدور أحداثها في ولاية ليونيدا الخيالية بأمريكا، وفيها مدينة فايس سيتي والمناطق اللي حولها. تتابع القصة جيسون دوفال ولوسيا كامينوس، مجرمين يتورطون في مؤامرة على مستوى الولاية بعد عملية سطو ما مشت زي ما خططوا. تقدر تبدّل بينهم وإنت تستكشف العالم وتكمّل مهمات القصة، بين سواقة وقتال واستكشاف.' };

function catalogue() {
  const games = new Map(), version = read(`${out}/catalog/version.json`);
  for (const k of Object.keys(version.parts)) for (const g of read(`${out}/catalog/p/${k}.json`)) games.set(g.id, { id: g.id, url: g.url, summary: g.summary, app: g.stores.find((s) => s.app)?.app, score: g.hypes + (Math.abs(now - g.at) < 60 * DAY ? 40 : 0) });
  for (const g of read(`${out}/catalog/retro.json`)) { const old = games.get(g.id), score = (g.fame ?? 0) / 4; if (old) old.score = Math.max(old.score, score); else games.set(g.id, { id: g.id, url: g.url, summary: g.summary, app: null, score }); }
  const home = read(`${out}/data/home.json`); for (const g of [...home.spotlight, ...home.fresh, ...home.soon]) if (games.has(g.id)) games.get(g.id).score += 1e6;
  return { version, games: [...games.values()].sort((a, b) => b.score - a.score || b.id - a.id) };
}
async function published() {
  const ar = {}, specs = {}, base = process.env.SITE_URL?.replace(/\/$/, '');
  if (!base) return { ar, specs };
  const load = async (f) => { const r = await fetch(`${base}/catalog/${f}`, { cache: 'no-store', signal: AbortSignal.timeout(60000) }); if (!r.ok) throw Object.assign(new Error(`${f}: HTTP ${r.status}`), { status: r.status }); return r.json(); };
  let v; try { v = await load(`version.json?t=${now}`); } catch (e) { if (e.status === 404) return { ar, specs }; throw e; }
  // لو جزء ما نزل نوقف كل شيء، عشان ما نمسح شغل المرات اللي قبل
  for (const [k, h] of Object.entries(v.ar ?? {})) Object.assign(ar, await load(`ar/${k}.json?v=${h}`));
  for (const [k, h] of Object.entries(v.specs ?? {})) Object.assign(specs, await load(`specs/${k}.json?v=${h}`));
  return { ar, specs };
}

if (process.argv[2] === 'prepare') {
  const { games } = catalogue(), { ar, specs } = await published(), limit = Number(process.env.SPECS_LIMIT ?? 190), wait = Number(process.env.SPECS_WAIT ?? 1600);
  let asked = 0, failed = 0;
  for (const g of games) {
    if (asked >= limit || failed >= 4) break;
    const old = specs[g.id]; if (!g.app || (old && now - old.t < (old.min ? 90 : 14) * DAY)) continue;
    asked++;
    try {
      const p = await steamPage(g.app); failed = 0;
      specs[g.id] = { t: now, ...(p.min.length && { min: p.min }), ...(p.rec.length && { rec: p.rec }) };
      if (p.about) ar[g.id] = [sum(g.summary, 8), p.about, 1];
    } catch (e) { failed++; console.error(e.message); if (e.status === 429 || e.status === 403) break; }
    await new Promise((r) => setTimeout(r, wait));
  }
  for (const g of games) { const t = HAND[g.url?.split('/').pop()]; if (t) ar[g.id] = [sum(g.summary, 8), t, 1]; }
  const need = games.filter((g) => g.summary?.length > 15 && !(ar[g.id]?.[2] === 1 || ar[g.id]?.[0] === sum(g.summary, 8)));
  put(`${work}/state.json`, { ar, specs });
  put(`${work}/pending.json`, need.slice(0, 15000).map((g) => ({ id: g.id, h: sum(g.summary, 8), text: g.summary })));
  console.log(`مواصفات جديدة: ${asked}، عندنا: ${Object.keys(specs).length}. باقي للترجمة: ${need.length} من ${games.length}`);
} else {
  const { version, games } = catalogue(), { ar, specs } = read(`${work}/state.json`), done = fs.existsSync(`${work}/done.json`) ? read(`${work}/done.json`) : {};
  for (const [id, v] of Object.entries(done)) if (ar[id]?.[2] !== 1) ar[id] = v;
  const share = (map, dir) => {
    const parts = {}, hashes = {};
    for (const g of [...games].sort((a, b) => a.id - b.id)) if (map[g.id]) (parts[g.id >> 12] ??= {})[g.id] = map[g.id];
    for (const [k, p] of Object.entries(parts)) { put(`${out}/catalog/${dir}/${k}.json`, p); hashes[k] = sum(JSON.stringify(p)); }
    return hashes;
  };
  put(`${out}/catalog/version.json`, { ...version, ar: share(ar, 'ar'), specs: share(specs, 'specs') });
  console.log(`نشرنا ${Object.keys(ar).length} وصف عربي و${Object.keys(specs).length} مواصفات`);
}
try { fs.rmSync(process.env.DATA_DIR, { recursive: true, force: true }); } catch { /* ويندوز: القاعدة مفتوحة */ }
process.exit(0);
