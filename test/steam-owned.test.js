import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ownedGames, steamName, steamSize } from '../server/steam-owned.js';
const u = (...n) => { const b = Buffer.alloc(n.length * 4); n.forEach((v, i) => b.writeUInt32LE(v >>> 0, i * 4)); return b; };
const z = (s) => Buffer.from(`${s}\0`);
const kv = (o, key) => Buffer.concat([...Object.entries(o).flatMap(([k, v]) => typeof v === 'object' ? [Buffer.from([0]), key(k), kv(v, key)] : typeof v === 'number' ? [Buffer.from([2]), key(k), u(v)] : [Buffer.from([1]), key(k), z(v)]), Buffer.from([8])]);
const table = () => { const t = []; return { t, key: (k) => { if (!t.includes(k)) t.push(k); return u(t.indexOf(k)); }, bytes: () => Buffer.concat(t.map(z)) }; };
const APPS = [[10, 'لعبة عندي', 'game'], [20, 'Extra', 'DLC'], [30, 'Not Mine', 'game'], [40, 'Wallpaper Tool', 'Application'], [50, 'Free Base', 'game']];
const depot = (size, extra = {}) => ({ ...extra, manifests: { public: { size: String(size), download: String(size / 2) } } });
const info = ([id, name, type]) => ({ appinfo: { appid: id, common: { name, type }, config: { installdir: id === 20 ? '..' : `Dir ${id}` }, depots: { 1: depot(8e9), 2: depot(100, { config: { oslist: 'macos' } }), 3: depot(200, { config: { language: 'french' } }), 4: depot(40, { config: { language: 'english' } }), 5: depot(6, { dlcappid: 20 }), 6: depot(900, { dlcappid: 30 }), 7: depot(700, { sharedinstall: 1 }), baselanguages: 'english' } } });
const pkg = (id, apps) => Buffer.concat([u(id), Buffer.alloc(32), kv({ [id]: { packageid: id, billingtype: 10, status: 0, appids: Object.fromEntries(apps.map((a, i) => [i, a])) } }, z)]);
const packages = Buffer.concat([u(0x06565528, 1), pkg(0, [50]), pkg(7, [10, 20]), pkg(8, [40]), u(0xffffffff)]);
const root = () => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'steam-')); fs.mkdirSync(path.join(d, 'appcache/appinfo'), { recursive: true }); fs.writeFileSync(path.join(d, 'appcache/packageinfo.vdf'), packages); return d; };
const mine = [{ id: '10', title: 'لعبة عندي' }];

test('الصيغة الجديدة: مجلد ملفات', () => {
  const d = root(), t = table(), body = APPS.map((a) => Buffer.concat([Buffer.alloc(20), kv(info(a), t.key)]));
  let off = 0; const index = Buffer.concat(APPS.map((a, i) => { const extra = i % 2, e = Buffer.concat([u(a[0], off, body[i].length), Buffer.alloc(68 + 4 * extra)]); e.writeUInt32LE(extra, 62); off += body[i].length; return e; })), s = t.bytes();
  fs.writeFileSync(path.join(d, 'appcache/appinfo/appinfo_00.vdf'), Buffer.concat([u(0x0756442a, 1, 0, 256, APPS.length, index.length, t.t.length, s.length, off, 0, 0), index, s, ...body]));
  fs.writeFileSync(path.join(d, 'appcache/appinfo/appinfo_01.vdf'), 'تالف وما ينقرأ');
  assert.deepEqual(ownedGames(d), mine); assert.equal(steamName('40'), 'Wallpaper Tool'); assert.deepEqual(steamSize('10'), { size: 8e9 + 46, download: 4e9 + 23 }); assert.equal(steamSize('999'), null); fs.rmSync(d, { recursive: true });
});
test('الصيغة القديمة: ملف واحد', () => {
  const d = root(), t = table(); fs.rmdirSync(path.join(d, 'appcache/appinfo'));
  const entries = Buffer.concat(APPS.map((a) => { const b = Buffer.concat([Buffer.alloc(60), kv(info(a), t.key)]); return Buffer.concat([u(a[0], b.length), b]); }));
  fs.writeFileSync(path.join(d, 'appcache/appinfo.vdf'), Buffer.concat([u(0x07564429, 1, 16 + entries.length + 4, 0), entries, u(0), u(t.t.length), t.bytes()]));
  assert.deepEqual(ownedGames(d), mine); fs.rmSync(d, { recursive: true });
});
test('بدون ملفات', () => assert.deepEqual(ownedGames('/لا/يوجد'), []));
