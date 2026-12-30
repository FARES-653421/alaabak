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
const { seriesOf } = await import('../server/deals.js');
const { steamPage } = await import('../server/steam-specs.js');
const out = '_site', work = process.env.WORK_DIR ?? '_work', DAY = 86400000, now = Date.now();
const read = (f) => JSON.parse(fs.readFileSync(f, 'utf8')), put = (f, d) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, JSON.stringify(d)); };
const sum = (t, n = 16) => crypto.createHash('sha256').update(t).digest('hex').slice(0, n);
// لعبة الواجهة: نص مكتوب باليد بدل الترجمة الآلية
const HAND = { 'grand-theft-auto-vi': 'لعبة أكشن ومغامرات في عالم مفتوح من روكستار. تدور أحداثها في ولاية ليونيدا الخيالية بأمريكا، وفيها مدينة فايس سيتي والمناطق اللي حولها. تتابع القصة جيسون دوفال ولوسيا كامينوس، مجرمين يتورطون في مؤامرة على مستوى الولاية بعد عملية سطو ما مشت زي ما خططوا. تقدر تبدّل بينهم وإنت تستكشف العالم وتكمّل مهمات القصة، بين سواقة وقتال واستكشاف.' };

function catalogue() {
  const games = new Map(), version = read(`${out}/catalog/version.json`);
  for (const k of Object.keys(version.parts)) for (const g of read(`${out}/catalog/p/${k}.json`)) games.set(g.id, { id: g.id, title: g.title, at: g.at, pc: g.pc, url: g.url, summary: g.summary, app: g.stores.find((s) => s.app)?.app, score: g.hypes + (Math.abs(now - g.at) < 60 * DAY ? 40 : 0) });
  for (const g of read(`${out}/catalog/retro.json`)) { const old = games.get(g.id), score = (g.fame ?? 0) / 4; if (old) old.score = Math.max(old.score, score); else games.set(g.id, { id: g.id, url: g.url, summary: g.summary, app: null, score }); }
  const home = read(`${out}/data/home.json`); for (const g of [...home.spotlight, ...home.fresh, ...home.soon]) if (games.has(g.id)) games.get(g.id).score += 1e6;
  return { version, games: [...games.values()].sort((a, b) => b.score - a.score || b.id - a.id) };
}
// المجانية: نسأل Steam عن قائمته، ونتأكد من كل لعبة من صفحتها. وهدايا Epic من متجرهم
const json = async (u) => { const r = await fetch(u, { signal: AbortSignal.timeout(20000) }); if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); };
async function freeApps() {
  const base = process.env.STEAM_SEARCH_URL ?? 'https://store.steampowered.com/search/results/', ids = new Set();
  for (const [sort, start] of [['filter=topsellers', 0], ['filter=topsellers', 100], ['sort_by=Reviews_DESC', 0], ['sort_by=Reviews_DESC', 100]]) {
    try { const d = await json(`${base}?query=&start=${start}&count=100&maxprice=free&category1=998&${sort}&infinite=1&cc=us&l=english`); for (const m of String(d.results_html).matchAll(/data-ds-appid="(\d+)"/g)) ids.add(m[1]); } catch (e) { console.error('قائمة المجانية:', e.message); }
    await new Promise((r) => setTimeout(r, Number(process.env.SPECS_WAIT ?? 1600)));
  }
  return [...ids];
}
const fold = (t) => t.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
async function epicGifts(games) {
  const d = await json(process.env.EPIC_FREE_URL ?? 'https://store-site-backend-static.ak.epicgames.com/freeGamesPromotions?locale=en-US&country=US&allowCountries=US'), out = [];
  for (const e of d.data?.Catalog?.searchStore?.elements ?? []) {
    const offers = [...(e.promotions?.promotionalOffers ?? []), ...(e.promotions?.upcomingPromotionalOffers ?? [])].flatMap((x) => x.promotionalOffers ?? []).filter((o) => o.discountSetting?.discountPercentage === 0 && Date.parse(o.endDate) > now).sort((a, b) => Date.parse(a.startDate) - Date.parse(b.startDate));
    const slug = [...(e.catalogNs?.mappings ?? []), ...(e.offerMappings ?? [])].find((m) => m.pageType === 'productHome')?.pageSlug ?? e.productSlug?.replace(/\/home$/, '');
    if (!offers.length || !slug || !/^[\w-]+$/.test(slug)) continue;
    out.push({ title: e.title, url: `https://store.epicgames.com/p/${slug}`, from: Date.parse(offers[0].startDate), until: Date.parse(offers[0].endDate), id: games.find((g) => g.title && fold(g.title) === fold(e.title))?.id ?? null });
  }
  return out.sort((a, b) => a.from - b.from);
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
  const rank = new Map((await freeApps()).map((a, i) => [a, i])), first = games.filter((g) => rank.has(g.app)).sort((a, b) => rank.get(a.app) - rank.get(b.app));
  let asked = 0, failed = 0;
  const picked = games.filter((g) => g.title && seriesOf(g.title));
  for (const g of new Set([...picked, ...first, ...games])) {
    if (asked >= limit || failed >= 4) break;
    const old = specs[g.id]; if (!g.app || (old && old.d !== undefined && now - old.t < (rank.has(g.app) || old.f ? 7 : old.min ? 90 : 14) * DAY)) continue;
    asked++;
    try {
      const p = await steamPage(g.app); failed = 0;
      specs[g.id] = { t: now, f: p.free ? 1 : 0, d: p.demo ?? 0, ...(p.min.length && { min: p.min }), ...(p.rec.length && { rec: p.rec }) };
      if (p.about) ar[g.id] = [sum(g.summary, 8), p.about, 1];
    } catch (e) { failed++; console.error(e.message); if (e.status === 429 || e.status === 403) break; }
    await new Promise((r) => setTimeout(r, wait));
  }
  for (const g of games) { const t = HAND[g.url?.split('/').pop()]; if (t) ar[g.id] = [sum(g.summary, 8), t, 1]; }
  const need = games.filter((g) => g.summary?.length > 15 && !(ar[g.id]?.[2] === 1 || ar[g.id]?.[0] === sum(g.summary, 8)));
  const free = [...new Set([...first, ...games])].filter((g) => specs[g.id]?.f === 1 && g.pc !== 0 && g.at <= now).map((g) => g.id).slice(0, 1000);
  const demos = [...new Set([...picked, ...games])].filter((g) => specs[g.id]?.d && g.pc !== 0).map((g) => [g.id, specs[g.id].d]).slice(0, 300);
  const gifts = await epicGifts(games).catch((e) => { console.error('هدايا Epic:', e.message); return []; });
  console.log(`مجانية: ${free.length}، من قائمة Steam عندنا: ${first.length} من ${rank.size}، تجريبية: ${demos.length}، هدايا: ${gifts.map((g) => g.title).join('، ')}`);
  put(`${work}/state.json`, { ar, specs, free: { games: free, demos, gifts } });
  put(`${work}/pending.json`, need.slice(0, 15000).map((g) => ({ id: g.id, h: sum(g.summary, 8), text: g.summary })));
  console.log(`مواصفات جديدة: ${asked}، عندنا: ${Object.keys(specs).length}. باقي للترجمة: ${need.length} من ${games.length}`);
} else {
  const { version, games } = catalogue(), { ar, specs, free } = read(`${work}/state.json`), done = fs.existsSync(`${work}/done.json`) ? read(`${work}/done.json`) : {};
  for (const [id, v] of Object.entries(done)) if (ar[id]?.[2] !== 1) ar[id] = v;
  const share = (map, dir) => {
    const parts = {}, hashes = {};
    for (const g of [...games].sort((a, b) => a.id - b.id)) if (map[g.id]) (parts[g.id >> 12] ??= {})[g.id] = map[g.id];
    for (const [k, p] of Object.entries(parts)) { put(`${out}/catalog/${dir}/${k}.json`, p); hashes[k] = sum(JSON.stringify(p)); }
    return hashes;
  };
  put(`${out}/catalog/free.json`, free);
  put(`${out}/catalog/version.json`, { ...version, free: sum(JSON.stringify(free)), ar: share(ar, 'ar'), specs: share(specs, 'specs') });
  console.log(`نشرنا ${Object.keys(ar).length} وصف عربي و${Object.keys(specs).length} مواصفات`);
}
try { fs.rmSync(process.env.DATA_DIR, { recursive: true, force: true }); } catch { /* ويندوز: القاعدة مفتوحة */ }
process.exit(0);
