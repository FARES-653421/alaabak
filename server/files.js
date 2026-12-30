import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { unzipSync } from 'fflate';
import { dirs, secret } from './db.js';
import { config } from './config.js';
import { fail } from './http.js';

const ALLOWED = new Set(('html htm js mjs css json txt xml csv map wasm data pck unityweb br gz mem bin glb gltf atlas fnt frag vert glsl ' +
  'png jpg jpeg gif webp avif svg ico mp3 ogg wav m4a mp4 webm woff woff2 ttf otf').split(' '));

export function saveBuild(zip) {
  const { files: maxFiles, unzipped } = config.limits;
  let total = 0, count = 0, entries;
  try {
    entries = unzipSync(zip, {
      filter: (f) => {
        if (f.name.endsWith('/') || /(^|\/)(__MACOSX\/|\.DS_Store$|Thumbs\.db$)/.test(f.name)) return false;
        total += f.originalSize;
        if (++count > maxFiles) fail(400, `الملف فيه أكثر من ${maxFiles} ملف.`);
        if (total > unzipped) fail(400, `حجم اللعبة بعد فك الضغط أكبر من ${unzipped / 1048576} ميجا.`);
        return true;
      },
    });
  } catch (e) {
    if (e.status) throw e;
    fail(400, 'ما قدرنا نفتح الملف. تأكد أنه ZIP سليم.');
  }
  let names = Object.keys(entries);
  // لو كل شيء داخل مجلد واحد، نشيل المجلد
  const top = names[0]?.split('/')[0] + '/';
  const strip = names.length && !entries['index.html'] && names.every((n) => n.startsWith(top)) ? top.length : 0;
  if (!names.some((n) => n.slice(strip) === 'index.html')) fail(400, 'ما لقينا index.html في بداية الملف المضغوط.');

  const id = crypto.randomBytes(16).toString('hex');
  const base = path.join(dirs.builds, id);
  for (const n of names) {
    const rel = n.slice(strip);
    const target = path.resolve(base, rel);
    if (rel.includes('\\') || rel.includes('\0') || !target.startsWith(base + path.sep)) fail(400, `مسار غير مسموح داخل الملف: ${n}`);
    if (!ALLOWED.has(path.extname(rel).slice(1).toLowerCase())) fail(400, `نوع ملف غير مسموح: ${rel}`);
  }
  try {
    for (const n of names) {
      const target = path.join(base, n.slice(strip));
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.writeFileSync(target, entries[n]);
    }
  } catch (e) { fs.rmSync(base, { recursive: true, force: true }); throw e; }
  return id;
}
export const removeBuild = (id) => id && fs.rmSync(path.join(dirs.builds, id), { recursive: true, force: true });

// نتأكد من نوع الصورة من محتواها، مو من اسمها. SVG مرفوض لأنه يقدر يحمل سكربت.
export function saveCover(buf) {
  const ext = buf.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) ? 'png'
    : buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff ? 'jpg'
    : buf.toString('latin1', 0, 4) === 'RIFF' && buf.toString('latin1', 8, 12) === 'WEBP' ? 'webp' : null;
  if (!ext) fail(400, 'الغلاف لازم يكون PNG أو JPG أو WebP.');
  const name = `${crypto.randomBytes(12).toString('hex')}.${ext}`;
  fs.writeFileSync(path.join(dirs.covers, name), buf);
  return name;
}
export const removeCover = (name) => name && fs.rmSync(path.join(dirs.covers, name), { force: true });

// رابط تشغيل موقّع ومؤقت، عشان اللعبة المدفوعة ما تنفتح برابط منسوخ للأبد
const sign = (id, exp) => crypto.createHmac('sha256', secret()).update(`${id}.${exp}`).digest('base64url');
export function buildUrl(id) {
  const exp = (Date.now() + 12 * 3600 * 1000).toString(36);
  return `/builds/${exp}.${sign(id, exp)}/${id}/index.html`;
}
export function checkBuildUrl(token, id) {
  const [exp, sig] = token.split('.');
  if (!/^[a-f0-9]{32}$/.test(id) || !sig || !(parseInt(exp, 36) > Date.now())) return false;
  const a = Buffer.from(sig), b = Buffer.from(sign(id, exp));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
