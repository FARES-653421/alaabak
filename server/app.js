import path from 'node:path';
import express from 'express';
import { config, ROOT } from './config.js';
import { dirs } from './db.js';
import { loadUser, authRoutes } from './auth.js';
import { storeRoutes } from './store.js';
import { devRoutes, adminRoutes } from './studio.js';
import { marketRoutes, sourceRoutes } from './market.js';
import { retroRoutes } from './retro.js';
import { specsRoutes } from './steam-specs.js';
import { localRoutes } from './local.js';
import { checkBuildUrl } from './files.js';
import { fail } from './http.js';

export const app = express();
app.disable('x-powered-by');
app.set('trust proxy', config.trustProxy);

// ملفات الألعاب: كود كتبه ناس غيرنا، فيشتغل في sandbox بأصل معزول،
// ما يوصل للكوكيز ولا لحساب اللاعب، وما يتصل بمواقع خارجية.
app.use('/builds/:token/:id', (req, res, next) => {
  if (!checkBuildUrl(req.params.token, req.params.id)) return res.status(403).type('text').send('انتهت صلاحية رابط التشغيل. ارجع لصفحة اللعبة وشغّلها من جديد.');
  res.set({
    'Content-Security-Policy': "sandbox allow-scripts allow-pointer-lock; default-src 'self' 'unsafe-inline' 'unsafe-eval' data: blob:; frame-ancestors 'self'",
    'Access-Control-Allow-Origin': '*', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'Cache-Control': 'private, max-age=3600',
  });
  express.static(path.join(dirs.builds, req.params.id), {
    cacheControl: false,
    setHeaders: (r, file) => { // ملفات Unity وGodot المضغوطة
      const enc = file.endsWith('.br') ? 'br' : file.endsWith('.gz') ? 'gzip' : null;
      if (enc) { r.set('Content-Encoding', enc); r.type(path.extname(file.replace(/\.(br|gz)$/, '')) || 'bin'); }
    },
  })(req, res, () => res.status(404).end());
});

app.use((_req, res, next) => {
  res.set({
    'Content-Security-Policy': "default-src 'self'; img-src 'self' blob: data: https://images.igdb.com; style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
    'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'same-origin', 'Cross-Origin-Opener-Policy': 'same-origin',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
    ...(config.production && { 'Strict-Transport-Security': 'max-age=31536000' }),
  });
  next();
});
app.use('/covers', express.static(dirs.covers, { immutable: true, maxAge: '30d' }), (_q, r) => r.status(404).end());

const api = express.Router();
api.use((req, _res, next) => { // حماية من الطلبات الجاية من مواقع ثانية
  if (!['GET', 'HEAD'].includes(req.method) && req.headers.origin) {
    let host; try { host = new URL(req.headers.origin).host; } catch { /* origin: null */ }
    if (host !== req.headers.host) fail(403, 'طلب من موقع غير مسموح.');
  }
  next();
});
api.use((_req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });
api.use(express.json({ limit: '50kb' }));
api.use((req, _res, next) => { req.body ??= {}; next(); });
api.use(loadUser);
api.use('/auth', authRoutes);
api.use('/local', localRoutes);
api.use('/dev', devRoutes);
api.use('/admin/source', sourceRoutes);
api.use('/admin', adminRoutes);
api.use(marketRoutes);
api.use(retroRoutes);
api.use(specsRoutes);
api.use(storeRoutes);
api.use(() => fail(404, 'المسار غير موجود.'));
app.use('/api', api);

app.use(express.static(path.join(ROOT, 'public')));
app.use((req, res, next) => (req.method === 'GET' && !path.extname(req.path) ? res.sendFile(path.join(ROOT, 'public/index.html')) : next()));

app.use((err, _req, res, _next) => {
  let { status = 500, message } = err;
  if (err.type === 'entity.too.large') message = 'حجم الملف أكبر من المسموح.';
  else if (err.type) message = 'البيانات المرسلة غير صحيحة.';
  else if (status >= 500 && err.constructor.name !== 'HttpError') { console.error(err); message = 'صار خطأ في الخادم. جرّب بعد شوي.'; }
  res.status(status).json({ error: message });
});
