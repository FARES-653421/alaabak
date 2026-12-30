import crypto from 'node:crypto';
import { promisify } from 'node:util';
import { Router } from 'express';
import { get, run } from './db.js';
import { config } from './config.js';
import { isOwnerHere } from './local.js';
import { fail, text, rateLimit } from './http.js';

const scrypt = promisify(crypto.scrypt);
const COOKIE = 'alaabak_session';
const MAX_AGE = 30 * 24 * 3600 * 1000;
const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');

export async function hashPassword(pw) {
  const salt = crypto.randomBytes(16);
  return `${salt.toString('hex')}:${(await scrypt(pw, salt, 64)).toString('hex')}`;
}
async function verify(pw, stored) {
  const [salt, hash] = stored.split(':');
  return crypto.timingSafeEqual(await scrypt(pw, Buffer.from(salt, 'hex'), 64), Buffer.from(hash, 'hex'));
}
// نتحقق من هاش وهمي لو البريد غير موجود، عشان وقت الرد ما يكشف وجود الحساب
const dummy = await hashPassword(crypto.randomBytes(12).toString('hex'));

function readCookie(req) {
  for (const part of (req.headers.cookie ?? '').split(';')) {
    const i = part.indexOf('=');
    if (part.slice(0, i).trim() === COOKIE) return part.slice(i + 1).trim();
  }
}
const cookieOptions = { httpOnly: true, sameSite: 'lax', secure: config.production, path: '/' };

function startSession(res, userId) {
  const token = crypto.randomBytes(32).toString('base64url');
  run('DELETE FROM sessions WHERE expires_at < ?', Date.now());
  run('INSERT INTO sessions VALUES (?,?,?)', sha(token), userId, Date.now() + MAX_AGE);
  res.cookie(COOKIE, token, { ...cookieOptions, maxAge: MAX_AGE });
}

const isWindow = (req) => {
  const a = Buffer.from(String(req.headers['x-alaabak-key'] ?? '')), b = Buffer.from(config.desktopKey);
  return b.length > 20 && a.length === b.length && crypto.timingSafeEqual(a, b);
};
export function loadUser(req, _res, next) {
  if (config.desktop) { req.user = isWindow(req) ? get('SELECT * FROM users WHERE is_admin=1 ORDER BY id LIMIT 1') ?? null : null; return next(); }
  const token = readCookie(req);
  req.user = token
    ? get('SELECT u.* FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=? AND s.expires_at>?', sha(token), Date.now()) ?? null
    : null;
  next();
}
export const needUser = (req, _res, next) => { if (!req.user) fail(401, 'سجّل دخولك أول.'); next(); };
export const needDeveloper = (req, _res, next) => { if (!req.user) fail(401, 'سجّل دخولك أول.'); if (!req.user.studio) fail(403, 'هذي الصفحة لحسابات المطورين.'); next(); };
export const needAdmin = (req, _res, next) => { if (!req.user) fail(401, 'سجّل دخولك أول.'); if (!req.user.is_admin) fail(403, 'هذي الصفحة للإدارة فقط.'); next(); };

export const publicUser = (u) => u && {
  name: u.name, email: u.email, studio: u.studio, isAdmin: !!u.is_admin,
  cartCount: get('SELECT count(*) n FROM cart WHERE user_id=?', u.id).n,
};

export const authRoutes = Router();
const limiter = rateLimit({ max: 20, windowMs: 10 * 60 * 1000, message: 'محاولات كثيرة. انتظر عشر دقايق وجرّب.' });
// حد ثاني لكل حساب، عشان ما ينخمّن الرقم السري من أجهزة كثيرة
const perAccount = rateLimit({ max: 10, windowMs: 10 * 60 * 1000, message: 'محاولات كثيرة على هذا الحساب. انتظر عشر دقايق وجرّب.', key: (req) => String(req.body.email ?? '').trim().toLowerCase().slice(0, 200) });
const emailOf = (v) => {
  const e = text(v, 'البريد', { max: 200 }).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) fail(400, 'البريد مو مكتوب صح. مثال: name@mail.com');
  return e;
};
const passOf = (v) => {
  if (typeof v !== 'string' || v.length < 8) fail(400, 'كلمة المرور لازم تكون 8 خانات أو أكثر.');
  if (v.length > 200) fail(400, 'كلمة المرور طويلة جدًا.');
  return v;
};

authRoutes.post('/register', limiter, async (req, res) => {
  const name = text(req.body.name, 'الاسم', { min: 2, max: 40 });
  const email = emailOf(req.body.email);
  const password = await hashPassword(passOf(req.body.password));
  if (get('SELECT 1 FROM users WHERE email=?', email)) fail(409, 'فيه حساب بهذا البريد. سجّل دخولك بدل ما تنشئ حساب.');
  const { lastInsertRowid: id } = run('INSERT INTO users (email,name,password,created_at) VALUES (?,?,?,?)', email, name, password, Date.now());
  startSession(res, id);
  res.status(201).json({ user: publicUser(get('SELECT * FROM users WHERE id=?', id)) });
});

authRoutes.post('/login', limiter, perAccount, async (req, res) => {
  const email = emailOf(req.body.email);
  const u = get('SELECT * FROM users WHERE email=?', email);
  const pw = typeof req.body.password === 'string' ? req.body.password.slice(0, 200) : '';
  const ok = await verify(pw, u?.password ?? dummy);
  if (!u || !ok) fail(401, 'البريد أو كلمة المرور غلط.');
  startSession(res, u.id);
  res.json({ user: publicUser(u) });
});

authRoutes.post('/logout', (req, res) => {
  const token = readCookie(req);
  if (token) run('DELETE FROM sessions WHERE token_hash=?', sha(token));
  res.clearCookie(COOKIE, cookieOptions).json({ user: null });
});

authRoutes.get('/me', (req, res) => res.json({ user: publicUser(req.user), payments: config.payments, local: isOwnerHere(req), desktop: config.desktop }));

authRoutes.post('/studio', needUser, (req, res) => {
  const studio = text(req.body.studio, 'اسم الاستوديو', { min: 2, max: 40 });
  if (get('SELECT 1 FROM users WHERE studio=? AND id<>?', studio, req.user.id) || get('SELECT 1 FROM games WHERE studio=? AND developer_id IS NOT ?', studio, req.user.id))
    fail(409, 'هذا الاسم مستخدم. اختر اسم ثاني.');
  run('UPDATE users SET studio=? WHERE id=?', studio, req.user.id);
  run('UPDATE games SET studio=? WHERE developer_id=?', studio, req.user.id);
  res.json({ user: publicUser(get('SELECT * FROM users WHERE id=?', req.user.id)) });
});
