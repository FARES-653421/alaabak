export class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
export const fail = (status, message) => { throw new HttpError(status, message); };

export function text(value, label, { min = 1, max }) {
  const s = typeof value === 'string' ? value.trim() : '';
  if (s.length < min) fail(400, min > 1 ? `${label}: اكتب ${min} حروف على الأقل.` : `${label} مطلوب.`);
  if (s.length > max) fail(400, `${label}: الحد الأعلى ${max} حرف.`);
  return s;
}

// محدد محاولات بسيط في الذاكرة. لو شغلت أكثر من خادم انقله إلى Redis.
export function rateLimit({ max, windowMs, message, key = (req) => req.ip }) {
  const hits = new Map();
  setInterval(() => { const now = Date.now(); for (const [k, v] of hits) if (v.reset < now) hits.delete(k); }, windowMs).unref();
  return (req, _res, next) => {
    const now = Date.now();
    let h = hits.get(key(req));
    if (!h || h.reset < now) hits.set(key(req), h = { n: 0, reset: now + windowMs });
    if (++h.n > max) throw new HttpError(429, message);
    next();
  };
}
