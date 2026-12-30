/*
  الألعاب المملوكة في Steam، من ملفاته المحلية وبدون مفتاح:
  packageinfo.vdf   التراخيص اللي على الحساب، وكل ترخيص فيه أرقام تطبيقاته
  appinfo           أسماء التطبيقات وأنواعها (ملف واحد في النسخ القديمة، ومجلد ملفات من الإصدار 42)
*/
import fs from 'node:fs';
import path from 'node:path';

// KeyValues الثنائية. key يقرأ المفتاح: نص داخل الملف، أو رقم في جدول النصوص
function parse(buf, pos, key) {
  const str = () => { const end = buf.indexOf(0, pos); const s = buf.toString('utf8', pos, end); pos = end + 1; return s; };
  const name = () => { if (!key) return str(); const s = key[buf.readUInt32LE(pos)]; pos += 4; return s; };
  const object = (depth) => {
    if (depth > 60) throw new Error('vdf depth');
    const o = {};
    for (;;) {
      const type = buf[pos++];
      if (type === 8 || type === undefined) return o;
      const k = name();
      if (type === 0) o[k] = object(depth + 1);
      else if (type === 1) o[k] = str();
      else if (type === 2) { o[k] = buf.readInt32LE(pos); pos += 4; }
      else if (type === 3 || type === 4 || type === 6) { o[k] = 0; pos += 4; }
      else if (type === 7 || type === 10) { o[k] = 0; pos += 8; }
      else throw new Error(`vdf type ${type}`);
    }
  };
  return { value: object(0), end: () => pos };
}
const strings = (buf, pos, count) => { const out = []; for (let i = 0; i < count; i++) { const end = buf.indexOf(0, pos); out.push(buf.toString('utf8', pos, end)); pos = end + 1; } return out; };

export function readPackages(buf) {
  const magic = buf.readUInt32LE(0), list = [];
  if (magic !== 0x06565528 && magic !== 0x06565527) throw new Error('packageinfo version');
  for (let pos = 8; pos + 4 <= buf.length;) {
    const id = buf.readUInt32LE(pos);
    if (id === 0xffffffff) break;
    const r = parse(buf, pos + 4 + 20 + 4 + (magic === 0x06565528 ? 8 : 0));
    const p = Object.values(r.value)[0] ?? {};
    list.push({ id, billing: p.billingtype, status: p.status, apps: Object.values(p.appids ?? {}) });
    pos = r.end();
  }
  return list;
}

// ملفات ويندوز للعبة: بدون الأدوات المشتركة، وبدون اللغات غير الإنجليزية. تقدير قريب، لأن Steam ينزّل لغتك أنت
function filesOf(depots = {}) {
  const list = Object.values(depots).filter((d) => d && typeof d === 'object' && d.manifests?.public && !d.sharedinstall && !d.depotfromapp
    && (!d.config?.oslist || String(d.config.oslist).includes('windows')) && (!d.config?.language || d.config.language === 'english') && !d.config?.lowviolence);
  const has64 = list.some((d) => String(d.config?.osarch) === '64' && Number(d.manifests.public.size) > 0);
  return list.filter((d) => !(has64 && String(d.config?.osarch) === '32')).map((d) => {
    const size = Number(d.manifests.public.size) || 0, download = Number(d.manifests.public.download) || 0;
    return { dlc: Number(d.dlcappid) || 0, size, download: download > size * 1.2 + 1e6 ? size : download }; // أرقام Steam أحيانًا غلط واضح
  });
}
const pick = (id, kv) => { const app = kv.appinfo ?? Object.values(kv)[0] ?? {}, c = app.common; return c?.name ? { id, name: c.name, type: String(c.type ?? '').toLowerCase(), dir: String(app.config?.installdir ?? ''), files: filesOf(app.depots), depots: Object.fromEntries(Object.entries(app.depots ?? {}).filter(([k, d]) => /^\d+$/.test(k) && d?.manifests?.public).map(([k, d]) => [k, Number(d.manifests.public.download) || 0])) } : null; };

// الإصدار 42: رأس 44 بايت، ثم الفهرس، ثم جدول النصوص، ثم البيانات
export function readShard(buf, out = new Map()) {
  if (buf.readUInt32LE(0) !== 0x0756442a) throw new Error('appinfo version');
  const count = buf.readUInt32LE(16), index = buf.readUInt32LE(20), keys = strings(buf, 44 + index, buf.readUInt32LE(24)), data = 44 + index + buf.readUInt32LE(28);
  // طول الخانة 80 بايت، ويزيد إذا فيها قائمة تطبيقات مرتبطة. بيانات كل تطبيق تبدأ من نهاية اللي قبله، فنتأكد بها
  let e = 44, next = 0;
  const starts = (p) => p + 12 <= 44 + index && buf.readUInt32LE(p + 4) === next && data + next + buf.readUInt32LE(p + 8) <= buf.length;
  for (let i = 0; i < count; i++) {
    if (!starts(e)) { const from = e - 80; for (e = Math.max(44, from + 1); e < 44 + index && !starts(e); e++); if (!starts(e)) throw new Error('appinfo index'); }
    const id = buf.readUInt32LE(e), size = buf.readUInt32LE(e + 8);
    try { const a = pick(id, parse(buf, data + next + 20, keys).value); if (a) out.set(id, a); } catch { /* تطبيق تالف نتخطاه */ }
    next += size;
    const extra = e + 66 <= 44 + index ? buf.readUInt32LE(e + 62) : 0;
    e += 80 + (extra < 1000 ? 4 * extra : 0);
  }
  return out;
}
export function readAppinfo(buf, wanted, out = new Map()) {
  const magic = buf.readUInt32LE(0), v41 = magic === 0x07564429;
  if (!v41 && magic !== 0x07564428) throw new Error('appinfo version');
  let keys;
  if (v41) { const t = Number(buf.readBigInt64LE(8)); keys = strings(buf, t + 4, buf.readUInt32LE(t)); }
  for (let pos = v41 ? 16 : 8; pos + 8 <= buf.length;) {
    const id = buf.readUInt32LE(pos);
    if (!id) break;
    if (wanted.has(id)) try { const a = pick(id, parse(buf, pos + 68, keys).value); if (a) out.set(id, a); } catch { /* تالف */ }
    pos += 8 + buf.readUInt32LE(pos + 4);
  }
  return out;
}

let cache = { key: null, games: [], names: new Map(), wanted: new Set() };
// {size, download} بالبايت، ومعها الإضافات اللي تملكها. null إذا Steam ما عنده معلومات عنها
export function steamSize(id) {
  const files = cache.names.get(Number(id))?.files.filter((f) => !f.dlc || cache.wanted.has(f.dlc)) ?? [];
  const size = files.reduce((n, f) => n + f.size, 0), download = files.reduce((n, f) => n + f.download, 0);
  return size ? { size, download: download || size } : null;
}
// اسم مجلد التثبيت كما يحدده Steam. نرفض أي اسم يطلع برّا مجلد الألعاب
export const steamFolder = (id) => { const d = cache.names.get(Number(id))?.dir ?? ''; return d && d.length < 200 && !/[\\/:*?"<>|\x00-\x1f]/.test(d) && !/^\.+$/.test(d.trim()) ? d : null; };
export const steamDepots = (id) => cache.names.get(Number(id))?.depots ?? {};
export const steamName = (id) => cache.names.get(Number(id))?.name;
// قائمة [{id, title}] لكل لعبة على الحساب. تتعاد القراءة فقط لو Steam غيّر الملفات
export function ownedGames(steam) {
  const pkgFile = path.join(steam, 'appcache/packageinfo.vdf'), dir = path.join(steam, 'appcache/appinfo'), single = path.join(steam, 'appcache/appinfo.vdf');
  try {
    const shards = fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => /^appinfo_[0-9a-f]+\.vdf$/i.test(f)).map((f) => path.join(dir, f)) : [];
    const files = shards.length ? shards : [single];
    const key = [pkgFile, ...files].map((f) => fs.statSync(f).mtimeMs).join();
    if (key === cache.key) return cache.games;
    // الترخيص 0 يملكه الجميع (أدوات وألعاب مجانية قديمة)، فما نعدّه
    const wanted = new Set(readPackages(fs.readFileSync(pkgFile)).filter((p) => p.id !== 0).flatMap((p) => p.apps));
    const apps = new Map();
    for (const f of files) { try { const b = fs.readFileSync(f); shards.length ? readShard(b, apps) : readAppinfo(b, wanted, apps); } catch (e) { console.error('ملف Steam ما انقرأ:', path.basename(f), e.message); } }
    const games = [...apps.values()].filter((a) => wanted.has(a.id) && a.type === 'game').map((a) => ({ id: String(a.id), title: a.name }));
    cache = { key, games, names: apps, wanted };
    return games;
  } catch (e) { if (e.code !== 'ENOENT') console.error('قائمة ألعاب Steam:', e.message); return []; }
}
