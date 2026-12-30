import { start, rnd, circle } from './kit.js';
const COLS = 10, BW = 44, BH = 19, X0 = 20, Y0 = 48;
let px, balls, bricks, lives, level, stuck, bits, wide;
const newBall = () => ({ x: px, y: 280, vx: 0, vy: 0 });
function wall() {
  bricks = [];
  for (let r = 0; r < 5; r++) for (let c = 0; c < COLS; c++) {
    if (r === 0 && c % 2) continue;                       // شرفات القلعة
    if (r >= 3 && (c === 4 || c === 5)) continue;         // البوابة
    bricks.push({ x: X0 + c * BW, y: Y0 + r * BH, hp: r === 1 && level > 1 ? 2 : 1, gift: Math.random() < .12, r });
  }
}
start({
  title: 'قلعة الطين', help: 'حرّك اللوح يمين ويسار، واضغط عشان ترمي الكورة',
  reset() { px = 240; level = 1; lives = 3; balls = [newBall()]; stuck = true; bits = []; wide = 0; wall(); },
  update(K, dt) {
    const half = wide > 0 ? 52 : 35, old = px; wide -= dt;
    if (K.pointer.down || Math.abs(K.pointer.x - (K.lastX ?? K.pointer.x)) > .5) px = K.pointer.x;
    K.lastX = K.pointer.x;
    px += ((K.keys.right ? 1 : 0) - (K.keys.left ? 1 : 0)) * 370 * dt; px = Math.max(half + 4, Math.min(476 - half, px));
    if (stuck) { balls[0].x = px; balls[0].y = 280; if (K.pressed('a') || K.pressed('up') || K.pointer.clicked) { stuck = false; const v = 215 + level * 20; balls[0].vx = v * .4 * (Math.random() < .5 ? -1 : 1); balls[0].vy = -v * .9; } }
    else for (const b of balls) for (let n = 0; n < 3; n++) {
      const h = dt / 3; b.x += b.vx * h;
      if (b.x < 7 || b.x > 473) { b.vx *= -1; b.x = Math.max(7, Math.min(473, b.x)); }
      const hitX = strike(K, b); if (hitX) { b.x -= b.vx * h; b.vx *= -1; }
      b.y += b.vy * h; if (b.y < 37) { b.y = 37; b.vy = Math.abs(b.vy); }
      if (strike(K, b)) { b.y -= b.vy * h; b.vy *= -1; }
      if (b.vy > 0 && b.y > 280 && b.y < 296 && Math.abs(b.x - px) < half + 6) {
        const v = Math.hypot(b.vx, b.vy) * 1.012, a = (b.x - px) / half * 1.05; b.vx = Math.sin(a) * v; b.vy = -Math.cos(a) * v; b.y = 280;
      }
    }
    bits = bits.filter((o) => {
      o.x += (o.vx ?? 0) * dt; o.y += o.vy * dt;
      if (!o.gift) { o.vy += 400 * dt; return (o.t -= dt) > 0; }
      if (o.y > 280 && o.y < 300 && Math.abs(o.x - px) < half + 10) { wide = 12; if (!stuck) balls.push({ x: px, y: 278, vx: -90, vy: -230 }); return false; }
      return o.y < 330;
    });
    balls = balls.filter((b) => b.y < 330);
    if (!balls.length) { if (--lives <= 0) return K.over('صمدت القلعة'); balls = [newBall()]; stuck = true; }
    if (!bricks.length) { level++; K.score += 100; balls = [newBall()]; stuck = true; bits = []; wall(); }
  },
  draw(K, g, t) {
    const s = g.createLinearGradient(0, 0, 0, 320); s.addColorStop(0, '#1E4E8C'); s.addColorStop(1, '#8FD0E8'); g.fillStyle = s; g.fillRect(0, 0, 480, 320);
    g.fillStyle = '#E0B070'; g.fillRect(0, 302, 480, 18); g.fillStyle = '#12305C'; g.fillRect(0, 0, 480, 30);
    const col = ['#D08A4A', '#C07A3C', '#B36C32', '#A6602A', '#985424'];
    for (const b of bricks) { g.fillStyle = b.hp > 1 ? '#6E4526' : col[b.r]; g.fillRect(b.x + 1, b.y + 1, BW - 2, BH - 2); g.fillStyle = 'rgba(255,255,255,.18)'; g.fillRect(b.x + 1, b.y + 1, BW - 2, 3); if (b.gift) { g.fillStyle = '#FFC933'; g.fillRect(b.x + BW / 2 - 5, b.y + 6, 10, 7); } }
    for (const o of bits) { if (o.gift) { circle(g, o.x, o.y, 9, '#C81E4A'); circle(g, o.x, o.y, 5, '#FFC933'); } else { g.fillStyle = '#B87840'; g.fillRect(o.x, o.y, 5, 5); } }
    const half = wide > 0 ? 52 : 35; g.fillStyle = '#5A2D14'; g.beginPath(); g.roundRect(px - half, 286, half * 2, 11, 5); g.fill(); g.fillStyle = '#FFC933'; g.fillRect(px - half + 9, 286, 6, 11); g.fillRect(px + half - 15, 286, 6, 11);
    for (const b of balls) { circle(g, b.x, b.y, 7, '#fff'); circle(g, b.x - 2, b.y - 2, 3, '#CFEAF5'); }
    K.text(String(K.score), 240, 16, 24, '#FFD75A'); K.text(`المستوى ${level}`, 466, 16, 18, '#fff', 'right'); for (let i = 0; i < lives; i++) circle(g, 20 + i * 16, 15, 5, '#fff');
    if (stuck) K.text('اضغط وارمِ الكورة', 240, 215, 22, '#12305C');
  },
});
function strike(K, b) {
  const i = bricks.findIndex((q) => b.x > q.x - 6 && b.x < q.x + BW + 6 && b.y > q.y - 6 && b.y < q.y + BH + 6);
  if (i < 0) return false;
  const q = bricks[i];
  if (--q.hp <= 0) { bricks.splice(i, 1); K.score += 10; const x = q.x + BW / 2, y = q.y + BH / 2; if (q.gift) bits.push({ gift: true, x, y, vy: 95 }); for (let n = 0; n < 5; n++) bits.push({ x, y, vx: rnd(-90, 90), vy: rnd(-130, 0), t: .6 }); }
  return true;
}
