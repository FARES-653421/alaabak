import { get } from './db.js';

export const GENRES = ['مغامرة', 'أكشن', 'ألغاز', 'سباق', 'محاكاة', 'استراتيجية', 'رعب', 'أركيد'];
export const SHELLS = ['#C81E4A', '#0B7A75', '#E07A00', '#4B3BA6', '#2D6A2E', '#8A3FA0', '#1F5FA8', '#7A4A2B'];

export const finalPrice = (g) => Math.round(g.price * (100 - g.discount) / 100);

export const GAME_SQL = `SELECT g.*, r.avg rating, coalesce(r.n,0) reviews FROM games g
  LEFT JOIN (SELECT game_id, avg(rating) avg, count(*) n FROM reviews GROUP BY game_id) r ON r.game_id=g.id`;

export const card = (g) => ({
  slug: g.slug, title: g.title, tagline: g.tagline, genre: g.genre, studio: g.studio, shell: g.shell,
  cover: g.cover ? `/covers/${g.cover}` : null,
  price: g.price, discount: g.discount, finalPrice: finalPrice(g),
  playable: !!g.build, isDemo: !!g.is_demo,
  rating: g.rating == null ? null : Math.round(g.rating * 10) / 10, reviews: g.reviews ?? 0,
});

export function relation(user, g) {
  if (!user) return { owned: false, inCart: false, wished: false, mine: false };
  const has = (t) => !!get(`SELECT 1 FROM ${t} WHERE user_id=? AND game_id=?`, user.id, g.id);
  return { owned: has('library'), inCart: has('cart'), wished: has('wishlist'), mine: g.developer_id === user.id };
}
