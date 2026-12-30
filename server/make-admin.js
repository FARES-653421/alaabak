// npm run make-admin -- email@example.com
import { run } from './db.js';
const email = (process.argv[2] ?? '').trim().toLowerCase();
const { changes } = run('UPDATE users SET is_admin=1 WHERE email=?', email);
console.log(changes
  ? `Done: ${email} is now an admin. Refresh the page in your browser.`
  : `No account found for "${email}". Create it in the app first (http://localhost:3000/register), then run this file again.`);
