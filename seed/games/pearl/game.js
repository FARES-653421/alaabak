import { start, rnd, circle } from './kit.js';
const SEA = 62, BED = 292;
let d, pearls, jelly, air, held, hearts, hurt, time, pops;
const pearl = () => ({ x: rnd(24, 456), y: BED - rnd(0, 12) });
const newJelly = (x = Math.random() < .5 ? -20 : 500) => ({ x, y: rnd(110, 262), v: (x < 240 ? 1 : -1) * rnd(26, 48), p: rnd(0, 6) });

start({
  title: 'صيّاد اللؤلؤ', help: 'اجمع اللؤلؤ وارجع للسنبوك قبل يخلص نَفَسك',
  reset() {
    d = { x: 240, y: SEA, vx: 0, vy: 0, dir: 1 };
    pearls = Array.from({ length: 5 }, pearl); jelly = [newJelly(40), newJelly(430)];
    air = 1; held = 0; hearts = 3; hurt = 0; time = 0; pops = [];
  },
  update(K, dt) {
    const k = K.keys, p = K.pointer;
    let ax = (k.right ? 1 : 0) - (k.left ? 1 : 0), ay = (k.down || k.a ? 1 : 0) - (k.up ? 1 : 0);
    if (p.down) { const dx = p.x - d.x, dy = p.y - d.y, m = Math.hypot(dx, dy); if (m > 8) { ax = dx / m; ay = dy / m; } }
    const m = Math.hypot(ax, ay) || 1;
    d.vx += (ax / m * 170 - d.vx) * dt * 5; d.vy += (ay / m * 170 - d.vy) * dt * 5;
    d.x = Math.max(14, Math.min(466, d.x + d.vx * dt)); d.y = Math.max(SEA, Math.min(BED, d.y + d.vy * dt));
    if (Math.abs(d.vx) > 8) d.dir = Math.sign(d.vx);
    time += dt; hurt -= dt;

    if (d.y < SEA + 6) {
      air = Math.min(1, air + dt * 1.6);
      if (held) { K.score += held * (held > 2 ? 15 : 10); pops.push({ x: d.x, y: 40, s: `+${held * (held > 2 ? 15 : 10)}`, t: 1 }); held = 0; }
    } else air -= dt / Math.max(8, 15 - time / 25);
    pearls = pearls.map((q) => (Math.hypot(q.x - d.x, q.y - d.y) < 20 ? (held++, pearl()) : q));
    if (jelly.length < Math.min(9, 2 + time / 12)) jelly.push(newJelly());
    jelly = jelly.map((j) => { j.x += j.v * dt; j.p += dt * 2; return j.x < -30 || j.x > 510 ? newJelly() : j; });
    if (hurt < 0 && jelly.some((j) => Math.hypot(j.x - d.x, j.y + Math.sin(j.p) * 14 - d.y) < 21)) { hearts--; hurt = 1.4; held = 0; d.vy = -160; }
    pops = pops.filter((o) => (o.t -= dt, o.y -= dt * 22, o.t > 0));
    if (hearts <= 0) K.over('لسعتك القناديل'); else if (air <= 0) K.over('خلص نَفَسك');
  },
  draw(K, g, t) {
    g.fillStyle = '#FFD9A0'; g.fillRect(0, 0, 480, SEA); circle(g, 400, 34, 20, '#FF8A5C');
    const s = g.createLinearGradient(0, SEA, 0, 320); s.addColorStop(0, '#16A3A0'); s.addColorStop(1, '#123A6B'); g.fillStyle = s;
    g.beginPath(); g.moveTo(0, 320); for (let x = 0; x <= 480; x += 12) g.lineTo(x, SEA + Math.sin(x / 28 + t * 2) * 3); g.lineTo(480, 320); g.fill();
    // السنبوك
    const by = SEA - 4 + Math.sin(t * 2) * 2;
    g.fillStyle = '#6B3420'; g.beginPath(); g.moveTo(178, by - 14); g.quadraticCurveTo(240, by + 24, 306, by - 22); g.lineTo(292, by + 8); g.lineTo(196, by + 8); g.fill();
    g.fillRect(238, by - 48, 4, 46); g.fillStyle = '#FFF6E4'; g.beginPath(); g.moveTo(242, by - 48); g.lineTo(284, by - 14); g.lineTo(242, by - 10); g.fill();
    g.fillStyle = '#D9B36C'; g.beginPath(); g.moveTo(0, 320); for (let x = 0; x <= 480; x += 20) g.lineTo(x, 300 + Math.sin(x / 40) * 5); g.lineTo(480, 320); g.fill();
    for (let i = 0; i < 9; i++) { g.strokeStyle = '#2E8B57'; g.lineWidth = 4; g.beginPath(); const x = 30 + i * 53; g.moveTo(x, 306); g.quadraticCurveTo(x + Math.sin(t + i) * 9, 285, x + Math.sin(t + i) * 13, 268 - i % 3 * 8); g.stroke(); }
    for (const q of pearls) { g.fillStyle = '#B0567A'; g.beginPath(); g.ellipse(q.x, q.y + 5, 13, 7, 0, 0, 7); g.fill(); circle(g, q.x, q.y, 6, '#FFFDF6'); circle(g, q.x - 2, q.y - 2, 2, '#FFD6E6'); }
    for (const j of jelly) {
      const y = j.y + Math.sin(j.p) * 14; g.fillStyle = 'rgba(255,120,190,.9)'; g.beginPath(); g.arc(j.x, y, 13, Math.PI, 0); g.fill();
      g.strokeStyle = 'rgba(255,170,215,.85)'; g.lineWidth = 2; for (let i = -9; i <= 9; i += 6) { g.beginPath(); g.moveTo(j.x + i, y); g.quadraticCurveTo(j.x + i + Math.sin(j.p * 2 + i) * 5, y + 10, j.x + i, y + 18); g.stroke(); }
    }
    if (hurt < 0 || Math.sin(t * 40) > 0) {
      g.save(); g.translate(d.x, d.y); g.scale(d.dir, 1); g.rotate(Math.max(-.6, Math.min(.6, d.vy / 260)));
      g.fillStyle = '#F2F2F2'; g.fillRect(-11, -4, 9, 9); g.fillStyle = '#A8653C'; g.fillRect(-3, -5, 13, 9); circle(g, 14, -2, 6, '#A8653C'); g.fillStyle = '#2A1A3A'; g.fillRect(9, -9, 9, 4);
      g.strokeStyle = '#A8653C'; g.lineWidth = 4; const w = Math.sin(t * 12) * 5; g.beginPath(); g.moveTo(-10, 0); g.lineTo(-22, w); g.moveTo(-10, 2); g.lineTo(-22, -w + 2); g.stroke(); g.restore();
      for (let i = 0; i < held; i++) circle(g, d.x - 10 + i * 6, d.y - 16, 3, '#FFFDF6');
    }
    g.fillStyle = 'rgba(18,12,38,.75)'; g.fillRect(14, 12, 124, 14); g.fillStyle = air < .3 ? '#FF4D6D' : '#58E0D8'; g.fillRect(16, 14, 120 * Math.max(0, air), 10);
    for (let i = 0; i < 3; i++) circle(g, 22 + i * 18, 40, 6, i < hearts ? '#E0264F' : 'rgba(18,12,38,.3)');
    K.text(String(K.score), 466, 22, 28, '#231942', 'right');
    for (const o of pops) K.text(o.s, o.x, o.y, 22, '#C81E4A');
  },
});
