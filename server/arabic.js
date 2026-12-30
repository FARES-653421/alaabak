// أوصاف الألعاب بالعربي. الموقع يجهّزها وينشرها، والبرنامج ينزّل الأجزاء اللي تغيّرت بس
import { db, get, run, tx } from './db.js';

db.exec('CREATE TABLE IF NOT EXISTS arabic (id INTEGER PRIMARY KEY, text TEXT NOT NULL, machine INTEGER NOT NULL)');
export async function pullArabic(load, parts) {
  const key = 'catalog_ar', have = JSON.parse(get('SELECT value FROM settings WHERE key=?', key)?.value ?? '{}');
  for (const [k, hash] of Object.entries(parts ?? {})) {
    if (!/^\d{1,6}$/.test(k) || !/^[0-9a-f]{16}$/.test(hash) || have[k] === hash) continue;
    const list = Object.entries(await load(`ar/${k}.json?v=${hash}`));
    tx(() => {
      for (const [id, v] of list) if (/^\d{1,9}$/.test(id) && Array.isArray(v) && typeof v[1] === 'string' && v[1]) run('INSERT INTO arabic VALUES (?,?,?) ON CONFLICT DO UPDATE SET text=excluded.text, machine=excluded.machine', Number(id), v[1].slice(0, 6000), v[2] === 1 ? 0 : 1);
      have[k] = hash; run('INSERT INTO settings VALUES (?,?) ON CONFLICT DO UPDATE SET value=excluded.value', key, JSON.stringify(have));
    });
  }
}
// يضيف ar (النص) و arMachine (ترجمة آلية أو لا)
export const withArabic = (g) => { const a = get('SELECT text, machine FROM arabic WHERE id=?', g.id); return a ? { ...g, ar: a.text, arMachine: !!a.machine } : g; };
