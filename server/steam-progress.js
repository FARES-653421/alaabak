/*
  حاسبة التنزيل الخاصة بنا. Steam يحدّث ملف appmanifest كل كم دقيقة، فالأرقام فيه تتأخر.
  بدلها نعدّ القطع اللي وصلت القرص فعلًا:
  downloading/state_<لعبة>_<جزء>.patch   ينضاف له سجل 24 بايت مع كل قطعة، بعد رأس 24 بايت
  logs/content_log.txt                   فيه عدد القطع الكلي لكل جزء، وهل التنزيل شغال أو موقّف
*/
import fs from 'node:fs';
import path from 'node:path';

const RECORD = 24, KEEP = 12 * 1024 * 1024;
let log = null;
function readLog(steam) {
  const file = path.join(steam, 'logs/content_log.txt');
  let size; try { size = fs.statSync(file).size; } catch { return log ?? {}; }
  if (!log || log.file !== file || size < log.pos) log = { file, pos: Math.max(0, size - KEEP), tail: '', totals: new Map(), order: [], running: new Map() };
  if (size > log.pos) {
    const fd = fs.openSync(file, 'r'), buf = Buffer.alloc(size - log.pos);
    try { log.pos += fs.readSync(fd, buf, 0, buf.length, log.pos); } finally { fs.closeSync(fd); }
    const lines = (log.tail + buf.toString('latin1')).split('\n'); log.tail = lines.pop();
    for (const l of lines) {
      let m;
      if ((m = l.match(/\] Downloading (\d+) chunks for depot (\d+) \((\d+)\)/))) {
        // بعد التوقف يكتب Steam الباقي بس، فناخذ أكبر رقم لنفس النسخة
        const old = log.totals.get(m[2]), n = Number(m[1]);
        log.totals.set(m[2], { manifest: m[3], n: old?.manifest === m[3] ? Math.max(old.n, n) : n });
        log.order.push(m[2]);
      } else if ((m = l.match(/\] AppID (\d+) state changed : (.*)/))) log.running.set(m[1], m[2].includes('Update Running'));
      else if (/\] AppID \d+ (update started : download 0\/|finished uninstall)/.test(l)) log.order.push(`reset:${l.match(/AppID (\d+)/)[1]}`);
    }
    if (log.order.length > 4000) log.order = log.order.slice(-2000);
  }
  return log;
}

// g من appmanifest: {id, lib, size, stage, done}. depots: {رقم الجزء: حجم تنزيله} من معلومات Steam
export function measure(steam, g, depots = {}) {
  const dir = path.join(g.lib, 'steamapps/downloading'), got = new Map();
  let names = []; try { names = fs.readdirSync(dir); } catch { /* ما بدأ */ }
  for (const f of names) {
    const m = f.match(/^state_(\d+)_(\d+)\.patch$/);
    // نفتح الملف بدل ما نقرأ القائمة: ويندوز ما يحدّث الحجم في القائمة والملف مفتوح
    if (m?.[1] === g.id) try { const fd = fs.openSync(path.join(dir, f), 'r'); try { got.set(m[2], Math.max(0, Math.floor(fs.fstatSync(fd).size / RECORD) - 1)); } finally { fs.closeSync(fd); } } catch { /* انحذف الحين */ }
  }
  const l = readLog(steam), running = l.running?.get(g.id);
  const order = l.order?.slice(l.order.lastIndexOf(`reset:${g.id}`) + 1).filter((d) => d in depots || got.has(d)) ?? [], current = order.at(-1);
  const all = new Set([...got.keys(), ...order]);
  if (!all.size || !g.size) return { done: g.done, live: false, running };
  const average = g.stage ? Math.min(1048576, g.size / (g.stage / 1048576)) : 1048576;
  let done = 0;
  for (const d of all) {
    const total = l.totals?.get(d)?.n, full = depots[d] || (all.size === 1 ? g.size : total ? total * average : 0), have = got.get(d);
    if (have === undefined) { if (d !== current) done += full; } // جزء خلص وانشال ملفه
    else done += total && full ? full * Math.min(1, have / total) : have * average;
  }
  return { done: Math.min(g.size, Math.max(Math.round(done), g.done)), live: true, running };
}
