import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { get, run, tx, dirs, searchText } from './db.js';
import { config, ROOT } from './config.js';
import { hashPassword } from './auth.js';
import { games } from '../seed/catalog.js';
import { covers } from '../seed/covers.js';

export async function seed() {
  let admin = null;
  if (!get('SELECT 1 FROM users WHERE is_admin=1')) {
    const password = config.adminPassword ?? crypto.randomBytes(9).toString('base64url');
    run('INSERT INTO users (email,name,password,is_admin,created_at) VALUES (?,?,?,1,?)', config.adminEmail.toLowerCase(), 'الإدارة', await hashPassword(password), Date.now());
    if (!config.adminPassword && !config.desktop) admin = { email: config.adminEmail, password };
  }
  run("UPDATE games SET status='hidden' WHERE is_demo=1 AND status='published'"); // من نسخة أقدم فيها ألعاب وهمية
  if (get("SELECT 1 FROM settings WHERE key='seeded'")) return admin;
  const kit = path.join(ROOT, 'seed/games/_kit');
  tx(() => {
    games.forEach((g, i) => {
      const cover = `${g.slug}.svg`;
      fs.writeFileSync(path.join(dirs.covers, cover), covers[g.slug]);
      let build = null;
      if (g.dir) {
        build = crypto.randomBytes(16).toString('hex');
        const to = path.join(dirs.builds, build);
        fs.cpSync(kit, to, { recursive: true });
        fs.cpSync(path.join(ROOT, 'seed/games', g.dir), to, { recursive: true });
      }
      const at = Date.now() - i * 86400000;
      run(`INSERT INTO games (slug,studio,title,tagline,description,controls,genre,shell,price,discount,cover,build,is_demo,featured,status,search,created_at,published_at)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,'published',?,?,?)`,
        g.slug, g.studio, g.title, g.tagline, g.description, g.controls ?? '', g.genre, g.shell, config.desktop ? 0 : g.price * 100, g.discount ?? 0, cover, build, g.dir ? 0 : 1, g.featured ? 1 : 0, searchText(g), at, at);
    });
    run("INSERT INTO settings VALUES ('seeded','1')");
  });
  return admin;
}
