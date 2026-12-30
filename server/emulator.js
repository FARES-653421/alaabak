/*
  تشغيل ألعاب بلايستيشن 1 و2 و3 بمحاكي على نفس الجهاز، من نسخ أقراص صاحب الجهاز.
  البرنامج ما ينزّل ألعاب ولا ملفات BIOS ولا مفاتيح ولا يدل عليها: يقرأ مجلد أقراصك ويشغّل اللي فيه.
*/
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { Router } from 'express';
import { all, db, get, run, tx } from './db.js';
import { fail } from './http.js';

db.exec('CREATE TABLE IF NOT EXISTS discs (device INTEGER NOT NULL, file TEXT NOT NULL, game_id INTEGER NOT NULL, PRIMARY KEY (device, file))');

const FULL = ['-fullscreen', '-batch', '--'];
const HOME = process.env.DISCS_DIR ?? path.join(os.homedir(), 'Alaabak Discs'), win = process.platform === 'win32';
export const EMULATORS = {
  1: { name: 'DuckStation', url: 'https://github.com/stenzek/duckstation/releases/tag/latest', exe: /^duckstation-qt.*\.exe$/i, disc: /\.(cue|chd|iso|img|m3u|bin)$/i, args: FULL },
  2: { name: 'PCSX2', url: 'https://pcsx2.net/downloads', exe: /^pcsx2-qt.*\.exe$/i, disc: /\.(iso|chd|cso|zso|bin)$/i, args: FULL },
  3: { name: 'RPCS3', url: 'https://rpcs3.net/download', exe: /^rpcs3\.exe$/i, disc: /\.iso$/i, args: ['--no-gui', '--fullscreen'] },
};
export const DISCS = HOME;
const folder = (d) => path.join(HOME, `PS${d}`);
const walk = (dir, depth, out = []) => {
  let list = []; try { list = fs.readdirSync(dir, { withFileTypes: true }); } catch { return out; }
  for (const e of list) { if (out.length > 3000) break; if (e.isDirectory()) { if (depth > 0) walk(path.join(dir, e.name), depth - 1, out); } else if (e.isFile()) out.push(path.join(dir, e.name)); }
  return out;
};

const found = {};
export function emulator(d) {
  if (found[d] && fs.existsSync(found[d])) return found[d];
  const places = process.env.DISCS_DIR ? [[path.join(HOME, 'Emulators'), 2]] : [[path.join(HOME, 'Emulators'), 2], ...[process.env.ProgramFiles, process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, 'Programs')].filter(Boolean).flatMap((p) => [[path.join(p, 'PCSX2'), 1], [path.join(p, 'DuckStation'), 1], [path.join(p, 'RPCS3'), 1]]), [path.join(os.homedir(), 'Downloads'), 2]];
  for (const [p, depth] of places) { const hit = walk(p, depth).find((f) => EMULATORS[d].exe.test(path.basename(f))); if (hit) return (found[d] = hit); }
  return null;
}

// «Tekken 3 (USA) (Disc 1).cue» يصير «tekken 3»
const ROMAN = { ii: 2, iii: 3, iv: 4, v: 5, vi: 6, vii: 7, viii: 8, ix: 9 };
export const plain = (s) => s.replace(/\([^)]*\)|\[[^\]]*\]/g, ' ').normalize('NFKD').replace(/[\u0300-\u036f'’]/g, '').toLowerCase().replace(/&/g, ' and ').replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
  .split(' ').filter((w) => w !== 'the').map((w) => ROMAN[w] ?? w).join(' ');
// لعبة بلايستيشن 3 المنسوخة مجلد فيه PS3_GAME، واسمها مكتوب في PARAM.SFO
export function sfoTitle(b) {
  try {
    if (b.toString('latin1', 0, 4) !== '\0PSF') return null;
    const keys = b.readUInt32LE(8), data = b.readUInt32LE(12), n = Math.min(200, b.readUInt32LE(16));
    for (let i = 0; i < n; i++) {
      const e = 20 + i * 16, k = keys + b.readUInt16LE(e), at = data + b.readUInt32LE(e + 12);
      if (b.toString('latin1', k, k + 6) === 'TITLE\0') return b.toString('utf8', at, at + Math.min(512, b.readUInt32LE(e + 4))).replace(/\0.*$/s, '').replace(/[\n®™©]/g, ' ').trim() || null;
    }
  } catch { /* ملف خربان */ }
  return null;
}
const EBOOT = path.join('PS3_GAME', 'USRDIR', 'EBOOT.BIN');
function ps3(root, dir = root, depth = 2, out = []) {
  let list = []; try { list = fs.readdirSync(dir, { withFileTypes: true }); } catch { return out; }
  for (const e of list) {
    const p = path.join(dir, e.name);
    if (e.isFile() && EMULATORS[3].disc.test(e.name)) out.push({ file: path.relative(root, p), title: e.name.replace(/\.\w+$/, '') });
    else if (e.isDirectory() && fs.existsSync(path.join(p, EBOOT))) {
      let title = null; try { title = sfoTitle(fs.readFileSync(path.join(p, 'PS3_GAME', 'PARAM.SFO'))); } catch { /* ناقص */ }
      out.push({ file: path.relative(root, p), title: title ?? e.name });
    } else if (e.isDirectory() && depth > 0) ps3(root, p, depth - 1, out);
  }
  return out;
}
function images(d) {
  const root = folder(d), files = walk(root, 2).filter((f) => EMULATORS[d].disc.test(f)).map((f) => path.relative(root, f));
  const has = new Set(files.map((f) => f.toLowerCase())), cues = new Set(files.filter((f) => /\.(cue|m3u)$/i.test(f)).map((f) => path.dirname(f)));
  // ملف bin جزء من cue في نفس المجلد، فما نعرضه لحاله
  return files.filter((f) => !(/\.(bin|img)$/i.test(f) && (cues.has(path.dirname(f)) || has.has(f.replace(/\.\w+$/, '.cue').toLowerCase())))).map((file) => ({ file, title: path.basename(file).replace(/\.\w+$/, '') }));
}
function discs(d) {
  const list = d === 3 ? ps3(folder(3)) : images(d);
  if (!list.length) return [];
  const chosen = new Map(all('SELECT file, game_id FROM discs WHERE device=?', d).map((x) => [x.file, x.game_id])), names = new Map();
  for (const g of all('SELECT r.id, r.title FROM retro r JOIN retro_on o ON o.game_id=r.id WHERE o.device=? ORDER BY r.fame', d)) names.set(plain(g.title), g.id); // المتشابه: الأشهر يفوز
  return list.sort((a, b) => (a.file < b.file ? -1 : 1)).map(({ file, title }) => ({ file, game: chosen.get(file) ?? names.get(plain(title)) ?? null }));
}
const start = (exe, args) => new Promise((ok, no) => {
  const p = spawn(exe, args, { detached: true, stdio: 'ignore', cwd: path.dirname(exe) });
  p.once('error', no); p.once('spawn', () => { p.unref(); ok(); });
});
const device = (req) => { const d = Number(req.params.device); if (!Object.hasOwn(EMULATORS, req.params.device)) fail(404, 'ما عندنا محاكي لهذا الجهاز.'); return d; };
export const launch = async (exe, args) => { try { await start(exe, args); } catch (e) { console.error('تشغيل المحاكي:', e.message); fail(500, 'ما قدرنا نفتحه. جرّب تفتحه بنفسك أول مرة.'); } };

export const emulatorRoutes = Router();
emulatorRoutes.get('/:device', (req, res) => { const d = device(req); res.json({ name: EMULATORS[d].name, url: EMULATORS[d].url, ready: !!emulator(d), folder: folder(d), discs: discs(d) }); });
emulatorRoutes.post('/:device/folder', async (req, res) => {
  const d = device(req), dir = folder(d);
  fs.mkdirSync(dir, { recursive: true }); fs.mkdirSync(path.join(HOME, 'Emulators'), { recursive: true });
  if (!process.env.DISCS_DIR) await launch(win ? path.join(process.env.SystemRoot ?? 'C:\\Windows', 'explorer.exe') : process.platform === 'darwin' ? '/usr/bin/open' : '/usr/bin/xdg-open', [dir]);
  res.json({ folder: dir });
});
emulatorRoutes.post('/:device/open', async (req, res) => { const d = device(req); await launch(emulator(d) ?? fail(404, `ما لقينا ${EMULATORS[d].name} على جهازك.`), []); res.json({ ok: true }); });
// ربط قرص بلعبة لما الاسم ما يتطابق لحاله
emulatorRoutes.put('/:device/game/:id', (req, res) => {
  const d = device(req), id = Number(req.params.id), { file } = req.body;
  if (!get('SELECT 1 FROM retro_on WHERE device=? AND game_id=?', d, id || 0)) fail(404, 'ما لقينا هذي اللعبة.');
  if (!discs(d).some((x) => x.file === file)) fail(404, 'ما لقينا هذا الملف في مجلد أقراصك.');
  tx(() => { run('DELETE FROM discs WHERE device=? AND game_id=?', d, id); run('INSERT INTO discs VALUES (?,?,?) ON CONFLICT DO UPDATE SET game_id=excluded.game_id', d, file, id); });
  res.json({ ok: true });
});
emulatorRoutes.post('/:device/game/:id/play', async (req, res) => {
  const d = device(req), id = Number(req.params.id), exe = emulator(d) ?? fail(404, `ثبّت ${EMULATORS[d].name} أول.`), list = discs(d).filter((x) => x.game === id);
  const disc = list.find((x) => /\.m3u$/i.test(x.file)) ?? list[0] ?? fail(404, 'ما لقينا قرص هذي اللعبة في مجلدك.');
  const target = path.join(folder(d), disc.file);
  await launch(exe, [...EMULATORS[d].args, d === 3 && !EMULATORS[3].disc.test(disc.file) ? path.join(target, EBOOT) : target]);
  res.json({ ok: true });
});
