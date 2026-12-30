import crypto from 'node:crypto';
import { config } from './config.js';
import { fail } from './http.js';

/*
  نقطة الربط الوحيدة مع بوابة الدفع.

  الوضع الحالي تجريبي: يوافق على كل طلب بدون ما يطلب بطاقة أو يسحب فلوس.

  للربط الحقيقي: أنشئ الطلب بحالة "معلّق"، حوّل اللاعب لصفحة الدفع عند البوابة،
  ولا تضف الألعاب للمكتبة إلا بعد ما يتأكد الخادم من البوابة نفسها (webhook موقّع
  أو استعلام مباشر) أن المبلغ والعملة مطابقة. لا تثق في أي "تم الدفع" جاي من المتصفح.
*/
export function charge(total) {
  if (total === 0) return { provider: 'free', ref: crypto.randomUUID() };
  if (config.payments === 'test') return { provider: 'test', ref: crypto.randomUUID() };
  fail(503, 'الشراء موقوف حاليًا.');
}
