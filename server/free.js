/*
  ألعاب مجانية للمحاكيات: سواها أصحابها ونشروها بترخيص يسمح بتوزيعها.
  كل ملف من صفحة صاحبه الرسمية في GitHub، وبصمته محفوظة هنا: لو تغيّر الملف ما نقبله.
*/
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { Router } from 'express';
import { unzipSync } from 'fflate';
import { fail } from './http.js';
import { DISCS, EMULATORS, emulator, launch } from './emulator.js';

const joy = (slug, Name, titleId, hashes, info) => ({
  id: slug, by: 'Willems Davy (joyrider3774)', license: 'MIT', source: `https://github.com/joyrider3774/${slug}_embedded`, ...info,
  files: Object.fromEntries([[1, `PSX_${Name}.exe`, 'psexe'], [2, `PS2_${Name}.zip`, 'elf', `APPS/${Name}/${Name}.ELF`], [3, `PS3_${Name}.pkg`, 'pkg']].map(([d, file, ext, inside], i) => [d,
    { url: `https://github.com/joyrider3774/${slug}_embedded/releases/download/v1.1/${file}`, sha: hashes[i], ext, inside, titleId: d === 3 ? titleId : undefined }])),
});
export const GAMES = [
  { id: 'supertux', title: 'SuperTux', kind: 'منصات', by: 'فريق SuperTux، ونسخة بلايستيشن 2 من Headshotnoby', license: 'GPL 2', source: 'https://github.com/headshot2017/supertux-ps2',
    about: 'اركض واقفز مع البطريق تكس وأنقذ صديقته بيني. لعبة منصات مفتوحة المصدر ومعروفة، وهذي نسختها الأولى.', keys: 'مربع للركض، وإكس للقفز.',
    files: { 2: { url: 'https://github.com/headshot2017/supertux-ps2/releases/download/v0.1.1a/supertux-ps2-cd.zip', sha: '27829aaf15efc44744c9e55b758407f4d96386d2707659e2995e821aa04da9e0', ext: 'iso', inside: 'supertux.iso' } } },
  joy('waternet', 'Waternet', 'JOYR00007', ['e12dfaf3ee42b3ed91c061e07431bc3c0094f367669e1849250366eeef0ae0f9', 'c1ef8c59b01a4f3f6515a5881581779ae0daaa4ebd4a3c5112f041561186008e', '9ec03c0795fb9266e20ccb1357e2d81752bd3fed087571124f5a9ebdbf27b5c7'],
    { title: 'Waternet', kind: 'ألغاز', about: 'وصّل المواسير لين يمشي الموي فيها كلها. فيها 375 مرحلة بثلاث طرق لعب، ومراحل عشوائية ما تخلص.', keys: 'إكس يلف الماسورة، ودائرة للرجوع.' }),
  joy('rubido', 'Rubido', 'JOYR00005', ['1000902f154f1c70fa211ccfb310fca7313cd4af1c7494db38131898dcad4950', '12c01755795f5217e2286a426a50c750f394bc8af6560a34aee717602636057e', '9bdc2b806a788e555409cf3e85b0ad6d0aa1098b909e9d3cb095f1a4c0145a3a'],
    { title: 'Rubido', kind: 'ألغاز', about: 'انقز بالحبّات فوق بعض لين تبقى وحدة بس على اللوح. فيها أربع مستويات صعوبة.', keys: 'إكس يختار الحبّة، ودائرة للرجوع.' }),
  joy('mazethingie', 'Mazethingie', 'JOYR00009', ['1711c70e1c5cba74bb4106e3562c74291fd2c9ad8128c9403c581c3d70290912', 'cd1c9c0ea12178a32e4bae37dece4f00eb4eee28f7655ca48e8fd7859846261a', 'add082069ec90daa4788d7b17af2cd4b45264ca85652bd09746b49e0aa204bef'],
    { title: 'Mazethingie', kind: 'متاهات', about: 'اطلع من المتاهة. كل متاهة تنرسم من جديد، وإنت تختار حجمها.', keys: 'الأسهم للحركة، ودائرة للرجوع.' }),
];
const MAX = 64 * 1024 * 1024;
const place = (g, d) => path.join(DISCS, 'Free', `PS${d}`, `${g.id}.${g.files[d].ext}`);
const find = (req) => {
  const g = GAMES.find((x) => x.id === req.params.id), f = g && Object.hasOwn(g.files, req.params.device) ? g.files[req.params.device] : null;
  if (!f) fail(404, 'ما لقينا هذي اللعبة.');
  return { g, d: Number(req.params.device), f, file: place(g, req.params.device) };
};
// يتأكد من البصمة قبل ما يكتب أي شيء على القرص
export async function fetchGame({ url, sha, inside }) {
  let data;
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(180000) });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const parts = []; let size = 0;
    for await (const c of r.body) { if ((size += c.length) > MAX) throw new Error('كبير'); parts.push(c); }
    data = Buffer.concat(parts);
  } catch (e) { console.error('تنزيل لعبة مجانية:', e.message); fail(502, 'ما قدرنا ننزّلها الحين. تأكد من النت وجرّب بعد شوي.'); }
  if (crypto.createHash('sha256').update(data).digest('hex') !== sha) fail(502, 'الملف عند صاحبه تغيّر عن النسخة اللي فحصناها، فما نزّلناه.');
  if (!inside) return data;
  return Buffer.from(unzipSync(data, { filter: (f) => f.name === inside && f.originalSize <= MAX })[inside] ?? fail(502, 'ملف اللعبة ناقص.'));
}

const busy = new Set();
export const freeRoutes = Router();
// RPCS3 يثبّت اللعبة جنبه في dev_hdd0
const installed = (exe, f) => { const p = exe && f.titleId ? path.join(path.dirname(exe), 'dev_hdd0', 'game', f.titleId, 'USRDIR', 'EBOOT.BIN') : null; return p && fs.existsSync(p) ? p : null; };
freeRoutes.get('/', (_req, res) => res.json({
  emulators: Object.fromEntries(Object.entries(EMULATORS).map(([d, e]) => [d, { name: e.name, url: e.url, ready: !!emulator(Number(d)) }])),
  games: Object.fromEntries(GAMES.map((g) => [g.id, Object.fromEntries(Object.keys(g.files).map((d) => [d, fs.existsSync(place(g, d)) ? (g.files[d].titleId && !installed(emulator(3), g.files[d]) ? 'install' : 'play') : 'get']))])),
}));
freeRoutes.post('/:device/:id/download', async (req, res) => {
  const { f, file } = find(req);
  if (busy.has(file)) fail(409, 'تتنزّل الحين.');
  busy.add(file);
  try {
    const data = await fetchGame(f);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(`${file}.part`, data); fs.renameSync(`${file}.part`, file);
  } finally { busy.delete(file); }
  res.json({ ok: true });
});
freeRoutes.post('/:device/:id/play', async (req, res) => {
  const { d, f, file } = find(req), exe = emulator(d) ?? fail(404, `ثبّت ${EMULATORS[d].name} أول.`);
  if (!fs.existsSync(file)) fail(404, 'نزّل اللعبة أول.');
  const boot = installed(exe, f);
  if (f.titleId && !boot) { await launch(exe, ['--installpkg', file]); return res.json({ installing: true }); }
  await launch(exe, [...EMULATORS[d].args, boot ?? file]);
  res.json({ ok: true });
});
freeRoutes.delete('/:device/:id', (req, res) => { fs.rmSync(find(req).file, { force: true }); res.json({ ok: true }); });
export const freeList = GAMES.map(({ files, ...g }) => ({ ...g, cover: `/free/${g.id}.png`, devices: Object.keys(files).map(Number) }));
