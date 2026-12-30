/*
  الألعاب المجانية رسميًا على الكمبيوتر، وهدايا Epic المؤقتة.
  الموقع يتأكد منها من المتاجر وينشر القائمة، والبرنامج يقرأها. ما ندخل فيها أي لعبة مدفوعة.
*/
import { Router } from 'express';
import { all, db, get, run, tx } from './db.js';

db.exec('CREATE TABLE IF NOT EXISTS free_games (id INTEGER PRIMARY KEY, rank INTEGER NOT NULL); CREATE TABLE IF NOT EXISTS demos (id INTEGER PRIMARY KEY, app INTEGER NOT NULL, rank INTEGER NOT NULL)');
const setting = (k) => get('SELECT value FROM settings WHERE key=?', k)?.value;
const store = (k, v) => run('INSERT INTO settings VALUES (?,?) ON CONFLICT DO UPDATE SET value=excluded.value', k, String(v));
const cleanGift = (g) => {
  const url = typeof g?.url === 'string' && /^https:\/\/store\.epicgames\.com\/[\w\-/]+$/.test(g.url) ? g.url : null;
  return url && typeof g.title === 'string' && g.title && Number.isFinite(g.from) && Number.isFinite(g.until) ? { title: g.title.slice(0, 200), url, from: g.from, until: g.until, id: Number.isSafeInteger(g.id) ? g.id : null } : null;
};
export async function pullFree(load, hash) {
  if (!/^[0-9a-f]{16}$/.test(hash ?? '') || setting('catalog_free') === hash) return;
  const d = await load(`free.json?v=${hash}`), ids = (Array.isArray(d.games) ? d.games : []).filter(Number.isSafeInteger).slice(0, 1000);
  tx(() => {
    run('DELETE FROM free_games'); ids.forEach((id, i) => run('INSERT OR IGNORE INTO free_games VALUES (?,?)', id, i));
    run('DELETE FROM demos'); (Array.isArray(d.demos) ? d.demos : []).slice(0, 1000).forEach((x, i) => { if (Number.isSafeInteger(x?.[0]) && Number.isSafeInteger(x[1])) run('INSERT OR IGNORE INTO demos VALUES (?,?,?)', x[0], x[1], i); });
    store('free_gifts', JSON.stringify((Array.isArray(d.gifts) ? d.gifts : []).map(cleanGift).filter(Boolean).slice(0, 12))); store('catalog_free', hash);
  });
}
export const isFree = (id) => !!get('SELECT 1 FROM free_games WHERE id=?', id);
export const freeList = (limit = 1000) => all('SELECT r.* FROM free_games f JOIN releases r ON r.id=f.id WHERE r.released_at<=? AND r.pc=1 ORDER BY f.rank LIMIT ?', Date.now(), limit);
export const demoList = (limit = 60) => all('SELECT r.* FROM demos d JOIN releases r ON r.id=d.id WHERE r.pc=1 ORDER BY d.rank LIMIT ?', limit);
export const gifts = () => {
  const now = Date.now();
  return JSON.parse(setting('free_gifts') ?? '[]').filter((g) => g.until > now).map((g) => ({ ...g, cover: g.id ? get('SELECT cover FROM releases WHERE id=?', g.id)?.cover ?? null : null }));
};
export const freeGamesRoutes = (card) => { const r = Router(); r.get('/free', (_req, res) => res.json({ games: freeList().map(card), demos: demoList().map(card), gifts: gifts() })); return r; };
