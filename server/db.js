import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { config } from './config.js';

export const dirs = {
  builds: path.join(config.dataDir, 'builds'),
  covers: path.join(config.dataDir, 'covers'),
};
for (const d of Object.values(dirs)) fs.mkdirSync(d, { recursive: true });

export const db = new DatabaseSync(path.join(config.dataDir, 'alaabak.db'));
db.exec(`
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;
PRAGMA busy_timeout = 4000;

CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);

CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  password TEXT NOT NULL,
  studio TEXT,                       -- وجوده يعني أن الحساب حساب مطور
  is_admin INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS games (
  id INTEGER PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  developer_id INTEGER REFERENCES users(id),
  studio TEXT NOT NULL,
  title TEXT NOT NULL,
  tagline TEXT NOT NULL,
  description TEXT NOT NULL,
  genre TEXT NOT NULL,
  controls TEXT NOT NULL DEFAULT '',
  shell TEXT NOT NULL,               -- لون الشريط
  price INTEGER NOT NULL,            -- بالهللات
  discount INTEGER NOT NULL DEFAULT 0,
  cover TEXT,
  build TEXT,                        -- النسخة المنشورة
  pending_build TEXT,                -- نسخة تنتظر المراجعة
  is_demo INTEGER NOT NULL DEFAULT 0,-- لعبة وهمية للعرض
  featured INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL CHECK (status IN ('draft','pending','published','rejected','hidden')),
  review_note TEXT,
  plays INTEGER NOT NULL DEFAULT 0,
  search TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  published_at INTEGER
);
CREATE INDEX IF NOT EXISTS games_status ON games(status);

CREATE TABLE IF NOT EXISTS cart (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  game_id INTEGER NOT NULL REFERENCES games(id) ON DELETE CASCADE,
  added_at INTEGER NOT NULL, PRIMARY KEY (user_id, game_id)
);
CREATE TABLE IF NOT EXISTS wishlist (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  game_id INTEGER NOT NULL REFERENCES games(id) ON DELETE CASCADE,
  added_at INTEGER NOT NULL, PRIMARY KEY (user_id, game_id)
);
CREATE TABLE IF NOT EXISTS library (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  game_id INTEGER NOT NULL REFERENCES games(id),
  added_at INTEGER NOT NULL, last_played INTEGER, PRIMARY KEY (user_id, game_id)
);
CREATE TABLE IF NOT EXISTS orders (
  id INTEGER PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id),
  total INTEGER NOT NULL,
  provider TEXT NOT NULL, provider_ref TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS order_items (
  order_id INTEGER NOT NULL REFERENCES orders(id),
  game_id INTEGER NOT NULL REFERENCES games(id),
  price INTEGER NOT NULL, PRIMARY KEY (order_id, game_id)
);
CREATE TABLE IF NOT EXISTS reviews (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  game_id INTEGER NOT NULL REFERENCES games(id) ON DELETE CASCADE,
  rating INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
  body TEXT NOT NULL, created_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, game_id)
);
`);

const cache = new Map();
const stmt = (sql) => cache.get(sql) ?? (cache.set(sql, db.prepare(sql)), cache.get(sql));
export const get = (sql, ...p) => stmt(sql).get(...p);
export const all = (sql, ...p) => stmt(sql).all(...p);
export const run = (sql, ...p) => stmt(sql).run(...p);
export function tx(fn) {
  db.exec('BEGIN IMMEDIATE');
  try { const r = fn(); db.exec('COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); throw e; }
}

export function secret() {
  const row = get("SELECT value FROM settings WHERE key='secret'");
  if (row) return row.value;
  const value = crypto.randomBytes(32).toString('hex');
  run("INSERT INTO settings VALUES ('secret', ?)", value);
  return value;
}

// توحيد الحروف عشان البحث يلقى "العاب" و"ألعاب"
export const normalize = (s) => String(s).toLowerCase()
  .replace(/[\u064B-\u0652\u0640]/g, '').replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').trim();
export const searchText = (g) => normalize([g.title, g.tagline, g.genre, g.studio].join(' '));
