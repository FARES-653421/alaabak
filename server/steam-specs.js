/*
  مواصفات تشغيل اللعبة من صفحتها في Steam، بالعربي زي ما يكتبها Steam نفسه.
  نحفظها عندنا شهر، عشان ما نسأل كل مرة.
*/
import { Router } from 'express';
import { db, get, run } from './db.js';
import { fail, rateLimit } from './http.js';

db.exec('CREATE TABLE IF NOT EXISTS specs (app INTEGER PRIMARY KEY, data TEXT NOT NULL, at INTEGER NOT NULL)');
const URL_ = process.env.STEAM_STORE_URL ?? 'https://store.steampowered.com/api/appdetails';
const MONTH = 30 * 86400000, DAY = 86400000;

const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', reg: '®', trade: '™' };
const plain = (s) => s.replace(/<[^>]*>/g, ' ').replace(/&(#x?[0-9a-f]+|\w+);/gi, (m, e) => (e[0] === '#' ? String.fromCodePoint(Math.min(0x10ffff, (/^#x/i.test(e) ? parseInt(e.slice(2), 16) : Number(e.slice(1))) || 32)) : ENT[e.toLowerCase()] ?? ' ')).replace(/[\u200e\u200f]/g, '').replace(/\s+/g, ' ').trim();
// كل سطر: [الاسم، القيمة]. السطر اللي ما له اسم ملاحظة
export function parseSpecs(htmlText) {
  if (typeof htmlText !== 'string') return [];
  const body = htmlText.slice(0, 20000), out = [];
  for (const line of body.includes('<li') ? body.split(/<li[^>]*>/i).slice(1) : body.split(/<br\s*\/?>/i)) {
    const m = line.match(/^\s*(?:<\/?\w+[^>]*>\s*)*?<strong>([\s\S]{1,120}?)<\/strong>([\s\S]*)$/i);
    const label = m && plain(m[1]).replace(/[\s:*]+$/, '').slice(0, 40), value = plain(m ? m[2] : line).replace(/^[:\s]+/, '').slice(0, 400);
    if (value) out.push([label || '', value]);
  }
  return out.slice(0, 14);
}
const arabic = (s) => (s.match(/[\u0621-\u064a]/g) ?? []).length;
// يرجع {min, rec, about}. about وصف عربي رسمي إذا المطور كتبه
export async function steamPage(app) {
  const r = await fetch(`${URL_}?appids=${app}&l=arabic&filters=basic,demos`, { signal: AbortSignal.timeout(15000), headers: { 'Accept-Language': 'ar' } });
  if (!r.ok) throw Object.assign(new Error(`Steam HTTP ${r.status}`), { status: r.status });
  const d = (await r.json())?.[app], x = d?.success ? d.data : null, about = plain(String(x?.short_description ?? '')).slice(0, 1200);
  return { min: parseSpecs(x?.pc_requirements?.minimum), rec: parseSpecs(x?.pc_requirements?.recommended), about: arabic(about) > 25 ? about : null, free: x?.type === 'game' && x.is_free === true, demo: Number.isSafeInteger(x?.demos?.[0]?.appid) ? x.demos[0].appid : null };
}
export const specsRoutes = Router();
const limit = rateLimit({ max: 60, windowMs: 60000, message: 'طلبات كثيرة. انتظر دقيقة.' });
specsRoutes.get('/specs/:app', limit, async (req, res) => {
  if (!/^\d{1,8}$/.test(req.params.app)) fail(404, 'ما لقينا هذي اللعبة.');
  const app = Number(req.params.app), old = get('SELECT * FROM specs WHERE app=?', app), had = old && JSON.parse(old.data);
  if (old && had.demo !== undefined && Date.now() - old.at < (had.min.length ? MONTH : DAY)) return res.json(had);
  let data;
  try { data = await steamPage(app); } catch (e) { console.error('مواصفات Steam:', e.message); if (had) return res.json(had); fail(502, 'ما قدرنا نجيب المواصفات من Steam الحين.'); }
  run('INSERT INTO specs VALUES (?,?,?) ON CONFLICT DO UPDATE SET data=excluded.data, at=excluded.at', app, JSON.stringify(data), Date.now());
  res.json(data);
});
