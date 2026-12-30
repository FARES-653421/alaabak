/*
  ألعاب GOG المثبّتة على الجهاز. مثبّت GOG الرسمي (وبرنامج Galaxy) يسجّل كل لعبة في سجل ويندوز،
  فنقرأها منه ونشغّل ملفها مباشرة. ما ننزّل شيء ولا نعدّل على اللعبة.
*/
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile, spawn } from 'node:child_process';
import { promisify } from 'node:util';
import { all, db, get, run } from './db.js';
import { HttpError, fail } from './http.js';
import { SHELLS } from './catalog.js';

db.exec('CREATE TABLE IF NOT EXISTS gog_played (id TEXT PRIMARY KEY, at INTEGER NOT NULL)');
const exec = promisify(execFile);
const KEYS = ['HKLM\\SOFTWARE\\WOW6432Node\\GOG.com\\Games', 'HKLM\\SOFTWARE\\GOG.com\\Games', 'HKCU\\SOFTWARE\\GOG.com\\Games'];

// صيغة reg export: "الاسم"="القيمة"، والشرطة مكررة
export function parseGog(text) {
  const games = new Map(); let cur = null;
  for (const line of text.split(/\r?\n/)) {
    if (line[0] === '[') { const id = line.match(/\\GOG\.com\\Games\\(\d{1,20})\]$/i)?.[1]; cur = id ? { id } : null; if (cur) games.set(id, cur); continue; }
    const v = cur && line.match(/^"([^"]+)"="(.*)"$/); if (v) cur[v[1].toLowerCase()] = v[2].replace(/\\(.)/g, '$1');
  }
  // الإضافات تعتمد على لعبة أساسية، وما لها ملف تشغيل
  return [...games.values()].filter((g) => g.gamename && g.exe && !g.dependson && /\.exe$/i.test(g.exe));
}
// «-a "b c"» تصير قائمة، بدون ما تمر على سطر أوامر
export const splitArgs = (s = '') => [...s.matchAll(/"([^"]*)"|(\S+)/g)].map((m) => m[1] ?? m[2]);

let cache = { at: 0, list: [] };
async function installed() {
  if (Date.now() - cache.at < 10000) return cache.list;
  let text = '';
  if (process.env.GOG_REG) text = fs.readFileSync(process.env.GOG_REG, 'utf8');
  else if (process.platform === 'win32') {
    // reg export يكتب الملف بترميز يحفظ العربي والرموز، والطباعة العادية تخرّبها
    const file = path.join(os.tmpdir(), `alaabak-gog-${process.pid}.reg`);
    for (const k of KEYS) { try { await exec('reg', ['export', k, file, '/y'], { windowsHide: true }); text += `${fs.readFileSync(file, 'utf16le')}\n`; } catch { /* ما فيه ألعاب GOG هنا */ } }
    fs.rmSync(file, { force: true });
  }
  cache = { at: Date.now(), list: parseGog(text).filter((g) => fs.existsSync(g.exe)) };
  return cache.list;
}
const clean = (t) => t.replace(/[®™©]/g, '').replace(/\s+/g, ' ').trim();
export async function gogGames() {
  const list = await installed(), played = new Map(all('SELECT * FROM gog_played').map((x) => [x.id, x.at]));
  return list.map((g) => {
    const title = clean(g.gamename), r = get('SELECT id, cover FROM releases WHERE lower(title)=lower(?) ORDER BY hypes DESC LIMIT 1', title);
    return { id: `gog-${g.id}`, from: 'GOG', title, installed: true, lastPlayed: played.get(g.id) ?? 0, release: r?.id ?? null, art: r?.cover ?? null, shell: SHELLS[Number(g.id.slice(-6)) % SHELLS.length], cover: null };
  });
}
export async function launchGog(id) {
  const g = (await installed()).find((x) => `gog-${x.id}` === id);
  if (!g) fail(404, 'ما لقينا اللعبة على هذا الجهاز. تأكد أنها مثبّتة.');
  const cwd = g.workingdir && fs.existsSync(g.workingdir) ? g.workingdir : path.dirname(g.exe);
  const start = (cmd, args, opts) => new Promise((ok, no) => { const p = spawn(cmd, args, { cwd, detached: true, stdio: 'ignore', ...opts }); p.once('spawn', () => { p.unref(); ok(); }); p.once('error', no); });
  try { await start(g.exe, splitArgs(g.launchparam)); } catch (e) {
    // بعض الألعاب القديمة تطلب إذن المسؤول: نخلي ويندوز يسألك هو
    if (process.platform !== 'win32' || !['EACCES', 'UNKNOWN'].includes(e.code)) throw new HttpError(502, 'ما قدرنا نشغّل اللعبة. جرّب تشغّلها من اختصارها على سطح المكتب.');
    await start('powershell.exe', ['-NoProfile', '-Command', 'Start-Process -FilePath $env:ALAABAK_EXE -WorkingDirectory $env:ALAABAK_DIR'], { windowsHide: true, env: { ...process.env, ALAABAK_EXE: g.exe, ALAABAK_DIR: cwd } }).catch(() => fail(502, 'ما قدرنا نشغّل اللعبة.'));
  }
  run('INSERT INTO gog_played VALUES (?,?) ON CONFLICT DO UPDATE SET at=excluded.at', g.id, Date.now());
  return clean(g.gamename);
}
