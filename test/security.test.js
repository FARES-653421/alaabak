import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sec-')); process.env.DATA_DIR = dir;
const { app } = await import('../server/app.js'), server = app.listen(0); await new Promise((r) => server.once('listening', r));
const base = `http://localhost:${server.address().port}`; after(() => { server.close(); (() => { try { fs.rmSync(dir, { recursive: true, force: true }); } catch { /* ويندوز: القاعدة مفتوحة */ } })(); });
const post = (u, body, h) => fetch(`${base}/api${u}`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...h }, body: JSON.stringify(body) });
test('الحماية: الترويسات والتخمين والطلبات الغريبة', async () => {
  const r = await fetch(base); assert.match(r.headers.get('content-security-policy'), /default-src 'self'/); assert.match(r.headers.get('permissions-policy'), /camera=\(\)/);
  const reg = await post('/auth/register', { name: 'فارس', email: 'a@x.test', password: 'password-1' }), cookie = reg.headers.get('set-cookie'); assert.match(cookie, /HttpOnly/); assert.match(cookie, /SameSite=Lax/);
  assert.ok(!(await reg.text()).includes('password')); assert.ok(!fs.readFileSync(path.join(dir, fs.readdirSync(dir).find((f) => /\.(db|sqlite)$/.test(f)))).includes('password-1'), 'الرقم السري ما ينحفظ مكشوف');
  assert.equal((await post('/auth/login', { email: 'a@x.test', password: 'password-1' }, { origin: 'https://evil.test' })).status, 403);
  let last; for (let i = 0; i < 11; i++) last = (await post('/auth/login', { email: 'A@x.test ', password: 'wrong' })).status; assert.equal(last, 429, 'التخمين يتوقف');
  for (const u of ['/data/alaabak.db', '/..%2fserver%2fconfig.js', '/server/config.js', '/package.json', '/.env']) { const x = await fetch(base + u), t = await x.text(); assert.ok(x.status === 404 || t.startsWith('<!doctype html>'), u); assert.ok(!t.includes('process.env'), u); }
});
test('على الجهاز ما يستقبل إلا من نفس الجهاز', async (t) => {
  const ip = Object.values(os.networkInterfaces()).flat().find((n) => n.family === 'IPv4' && !n.internal)?.address; if (!ip) return t.skip();
  const p = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', 'server/index.js'], { env: { ...process.env, DATA_DIR: path.join(dir, 'b'), PORT: '3177', NODE_ENV: '', HOST: undefined } });
  try { await new Promise((ok) => p.stdout.on('data', (d) => String(d).includes('3177') && ok())); assert.equal((await fetch('http://localhost:3177')).status, 200); await assert.rejects(fetch(`http://${ip}:3177`)); } finally { p.kill(); }
});
