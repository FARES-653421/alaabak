import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gog-')), exe = path.join(dir, 'My Game.exe'), out = path.join(dir, 'ran');
fs.writeFileSync(exe, `#!/bin/sh\nprintf '%s|' "$PWD" "$@" > "${out}"\n`, { mode: 0o755 });
const K = 'HKEY_LOCAL_MACHINE\\SOFTWARE\\WOW6432Node\\GOG.com\\Games';
const block = (id, v) => `[${K}\\${id}]\r\n${Object.entries(v).map(([k, x]) => `"${k}"="${x.replace(/[\\"]/g, '\\$&')}"`).join('\r\n')}\r\n\r\n`;
const reg = path.join(dir, 'reg.txt');
fs.writeFileSync(reg, `Windows Registry Editor Version 5.00\r\n\r\n[${K}]\r\n\"x\"=\"y\"\r\n\r\n` + block('1207658924', { gameName: 'Salt Harbor™', exe, workingDir: dir, launchParam: '-a "b c"', dependsOn: '' }) + block('5', { gameName: 'Extra Pack', exe, dependsOn: '1207658924' }) + block('6', { gameName: 'Gone', exe: path.join(dir, 'no.exe') }));
const real = process.platform === 'win32' && process.env.CI; // على ويندوز في الخادم نجرّب سجل ويندوز الحقيقي
Object.assign(process.env, { DATA_DIR: path.join(dir, 'data'), ...(!real && { GOG_REG: reg }) });
await import('../server/market.js');
const { gogGames, launchGog } = await import('../server/gog.js');
test('ألعاب GOG من سجل ويندوز', { skip: !real }, async () => {
  const key = 'HKCU\\SOFTWARE\\GOG.com\\Games\\999999';
  try {
    for (const [k, v] of [['gameName', 'لعبة تجربة'], ['exe', 'C:\\Windows\\System32\\whoami.exe'], ['launchParam', '/user']]) execFileSync('reg', ['add', key, '/v', k, '/t', 'REG_SZ', '/d', v, '/f']);
    const g = (await gogGames()).find((x) => x.id === 'gog-999999'); assert.ok(g, 'ما طلعت'); assert.equal(g.title, 'لعبة تجربة'); await launchGog('gog-999999');
  } finally { try { execFileSync('reg', ['delete', key, '/f']); } catch { /* ما انكتب */ } }
});
test('ألعاب GOG المثبّتة: تطلع وتشتغل', { skip: real }, async () => {
  const list = await gogGames(); assert.deepEqual(list.map((g) => [g.id, g.title, g.from, g.lastPlayed]), [['gog-1207658924', 'Salt Harbor', 'GOG', 0]], 'بدون الإضافات والمحذوفة');
  await assert.rejects(launchGog('gog-6'), /ما لقينا/);
  if (process.platform === 'win32') return;
  assert.equal(await launchGog('gog-1207658924'), 'Salt Harbor');
  for (let i = 0; i < 40 && !fs.existsSync(out); i++) await new Promise((r) => setTimeout(r, 50));
  await new Promise((r) => setTimeout(r, 50)); assert.equal(fs.readFileSync(out, 'utf8').replace(fs.realpathSync(dir), 'D').replace(dir, 'D'), 'D|-a|b c|');
  assert.ok((await gogGames())[0].lastPlayed > 0);
});
