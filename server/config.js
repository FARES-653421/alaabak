import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const production = process.env.NODE_ENV === 'production';

export const config = {
  production,
  // نسخة البرنامج: مستخدم واحد على جهازه، بدون كلمة مرور. المفتاح يثبت أن الطلب من نافذة البرنامج نفسها
  desktop: process.env.ALAABAK_DESKTOP === '1',
  desktopKey: process.env.ALAABAK_DESKTOP_KEY ?? '',
  // قائمة ألعاب جاهزة ينشرها الموقع، للنسخ اللي ما فيها مفاتيح IGDB
  catalogUrl: (process.env.CATALOG_URL ?? '').replace(/\/$/, ''),
  // على جهازك: ما يستقبل إلا من نفس الجهاز. على خادم عام: من الكل
  host: process.env.HOST ?? (production ? '0.0.0.0' : '127.0.0.1'),
  port: Number(process.env.PORT ?? 3000),
  dataDir: path.resolve(process.env.DATA_DIR ?? path.join(ROOT, 'data')),
  // test = شراء تجريبي بدون فلوس. off = الشراء موقوف (الافتراضي في الإنتاج).
  payments: process.env.PAYMENTS ?? (production ? 'off' : 'test'),
  // عدد البروكسيات قدام الخادم (nginx وغيره). صفر يعني ما فيه.
  trustProxy: Number(process.env.TRUST_PROXY ?? 0),
  adminEmail: process.env.ADMIN_EMAIL ?? 'admin@alaabak.test',
  adminPassword: process.env.ADMIN_PASSWORD,
  limits: { zip: 60 * 1024 * 1024, unzipped: 200 * 1024 * 1024, files: 2000, cover: 3 * 1024 * 1024 },
};
