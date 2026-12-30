import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'emu-')), D = path.join(dir, 'discs');
Object.assign(process.env, { DATA_DIR: dir, DISCS_DIR: D });
const { app } = await import('../server/app.js'), { db } = await import('../server/db.js'), { plain, sfoTitle } = await import('../server/emulator.js');
const server = app.listen(0); await new Promise((r) => server.once('listening', r));
after(() => { server.close(); (() => { try { fs.rmSync(dir, { recursive: true, force: true }); } catch { /* ويندوز: القاعدة مفتوحة */ } })(); });
let cookie = '';
const call = async (method, url, body, h = {}) => { const r = await fetch(`http://localhost:${server.address().port}/api${url}`, { method, headers: { cookie, 'Content-Type': 'application/json', ...h }, body: body && JSON.stringify(body) }); cookie = r.headers.get('set-cookie')?.split(';')[0] ?? cookie; return { status: r.status, body: await r.json() }; };
test('المحاكي يشغّل أقراص صاحب الجهاز بس', { skip: process.platform === 'win32' && 'يحتاج برامج وهمية بنظام لينكس' }, async () => {
  assert.equal(plain('Final Fantasy VII (USA) (Disc 1)'), plain('Final Fantasy 7')); assert.equal(plain('The Legend of Dragoon'), 'legend of dragoon');
  assert.equal((await call('GET', '/local/emulator/1')).status, 403, 'لازم دخول');
  await call('POST', '/auth/register', { name: 'فارس', email: 'a@x.test', password: 'password-1' });
  assert.equal((await call('GET', '/local/emulator/1', undefined, { 'x-forwarded-for': '1.1.1.1' })).status, 403);
  for (const [id, t] of [[1, 'Tekken 3'], [2, 'Other Game']]) { db.prepare("INSERT INTO retro VALUES (?,?,'','','[]',NULL,'[]','[]',0,'u','x',0,NULL)").run(id, t); db.prepare('INSERT INTO retro_on VALUES (1,?,NULL)').run(id); }
  assert.equal((await call('POST', '/local/emulator/1/game/1/play')).status, 404, 'ما فيه محاكي');
  await call('POST', '/local/emulator/1/folder');
  for (const f of ['Tekken 3 (USA).cue', 'Tekken 3 (USA).bin', 'weird; name.chd', 'notes.txt']) fs.writeFileSync(path.join(D, 'PS1', f), '');
  const log = path.join(dir, 'log'), exe = path.join(D, 'Emulators/duckstation-qt-x64.exe'); fs.writeFileSync(exe, `#!/bin/sh\nprintf '%s|' "$@" > ${log}\n`, { mode: 0o755 });
  const s = (await call('GET', '/local/emulator/1')).body; assert.equal(s.ready, true); assert.deepEqual(s.discs, [{ file: 'Tekken 3 (USA).cue', game: 1 }, { file: 'weird; name.chd', game: null }]);
  const args = async () => { await new Promise((r) => setTimeout(r, 300)); return fs.readFileSync(log, 'utf8'); };
  assert.equal((await call('POST', '/local/emulator/1/game/1/play')).status, 200); assert.equal(await args(), `-fullscreen|-batch|--|${path.join(D, 'PS1/Tekken 3 (USA).cue')}|`);
  assert.equal((await call('POST', '/local/emulator/1/game/2/play')).status, 404);
  assert.equal((await call('PUT', '/local/emulator/1/game/2', { file: '../../log' })).status, 404, 'بس ملفات المجلد');
  assert.equal((await call('PUT', '/local/emulator/1/game/2', { file: 'weird; name.chd' })).status, 200);
  await call('POST', '/local/emulator/1/game/2/play'); assert.match(await args(), /weird; name\.chd\|$/);
  assert.equal((await call('GET', '/local/emulator/4')).status, 404); assert.equal((await call('POST', '/local/emulator/1/game/1/play', undefined, { origin: 'https://evil.test' })).status, 403);
});

test('بلايستيشن 3: مجلد اللعبة وملف ISO', { skip: process.platform === 'win32' && 'يحتاج برامج وهمية بنظام لينكس' }, async () => {
  const sfo = (t) => { const v = Buffer.from(`${t}\0`), b = Buffer.alloc(44); b.write('\0PSF', 0, 'latin1'); b.writeUInt32LE(36, 8); b.writeUInt32LE(44, 12); b.writeUInt32LE(1, 16); b.writeUInt32LE(v.length, 24); b.writeUInt32LE(0, 32); b.write('TITLE\0', 36); return Buffer.concat([b, v]); };
  assert.equal(sfoTitle(sfo('Ninja Gaiden™ Σ')), 'Ninja Gaiden  Σ'); assert.equal(sfoTitle(Buffer.from('x')), null); assert.equal(sfoTitle(sfo('x').subarray(0, 30)), null);
  for (const [id, t] of [[31, 'The Last of Us'], [32, 'Demo Game']]) { db.prepare("INSERT INTO retro VALUES (?,?,'','','[]',NULL,'[]','[]',0,'u','x',0,NULL)").run(id, t); db.prepare('INSERT INTO retro_on VALUES (3,?,NULL)').run(id); }
  const root = path.join(D, 'PS3'), game = path.join(root, 'BCUS98174/PS3_GAME'); fs.mkdirSync(path.join(game, 'USRDIR'), { recursive: true }); fs.writeFileSync(path.join(game, 'USRDIR/EBOOT.BIN'), ''); fs.writeFileSync(path.join(game, 'USRDIR/inner.iso'), ''); fs.writeFileSync(path.join(game, 'PARAM.SFO'), sfo('The Last of Us™')); fs.writeFileSync(path.join(root, 'Demo Game (Europe).iso'), '');
  const log = path.join(dir, 'log3'), exe = path.join(D, 'Emulators/rpcs3.exe'); fs.writeFileSync(exe, `#!/bin/sh\nprintf '%s|' "$@" > ${log}\n`, { mode: 0o755 });
  assert.deepEqual((await call('GET', '/local/emulator/3')).body.discs, [{ file: 'BCUS98174', game: 31 }, { file: 'Demo Game (Europe).iso', game: 32 }]);
  const play = async (id) => { assert.equal((await call('POST', `/local/emulator/3/game/${id}/play`)).status, 200); await new Promise((r) => setTimeout(r, 300)); return fs.readFileSync(log, 'utf8'); };
  assert.equal(await play(31), `--no-gui|--fullscreen|${path.join(game, 'USRDIR/EBOOT.BIN')}|`); assert.match(await play(32), /Europe\)\.iso\|$/);
});
