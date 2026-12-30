import { app } from './app.js';
import { config } from './config.js';
import { seed } from './seed.js';
import { schedule } from './market.js';
import { scheduleRetro } from './retro.js';

const admin = await seed();
app.listen(config.port, config.host, () => {
  console.log(`\nألعابك شغالة: http://localhost:${config.port}`);
  if (admin) console.log(`\nحساب الإدارة (يظهر مرة وحدة، احفظه):\n  ${admin.email}\n  ${admin.password}`);
  schedule(); scheduleRetro();
  if (config.payments === 'test') console.log('\nالدفع: وضع تجريبي، ما فيه خصم حقيقي.');
});
