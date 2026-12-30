import { start, rnd, circle } from './kit.js';
const GROUND = 256;
let y, vy, dist, speed, things, next, dates, hold;
start({
  title: 'درب القوافل', help: 'اقفز بالسهم الأعلى أو اللمس، واضغط أطول تقفز أعلى',
  reset() { y = 0; vy = 0; dist = 0; speed = 190; things = []; next = 260; dates = 0; hold = 0; },
  update(K, dt) {
    speed = Math.min(400, speed + dt * 4.5); dist += speed * dt;
    const held = K.keys.up || K.keys.a || K.pointer.down;
    if ((K.pressed('up') || K.pressed('a') || K.pointer.clicked) && y === 0) { vy = 330; hold = .22; }
    if (held && hold > 0 && vy > 0) { vy += 820 * dt; hold -= dt; } else hold = 0;
    vy -= 1150 * dt; y = Math.max(0, y + vy * dt); if (y === 0 && vy < 0) vy = 0;
    if ((next -= speed * dt) < 0) {
      const r = Math.random();
      things.push(r < .3 ? { x: 520, k: 'date', h: rnd(40, 105) } : { x: 520, k: r < .65 ? 'rock' : 'bush', w: r < .65 ? 30 : 20 });
      if (r > .8 && speed > 250) things.push({ x: 546, k: 'rock', w: 26 });
      next = rnd(speed * .85, speed * 1.5);
    }
    let hit = false;
    things = things.filter((o) => {
      o.x -= speed * dt;
      if (o.k === 'date') { if (Math.abs(o.x - 105) < 32 && Math.abs(o.h - y - 32) < 34) { dates++; return false; } }
      else if (Math.abs(o.x - 105) < o.w / 2 + 16 && y < 22) hit = true;
      return o.x > -40;
    });
    K.score = Math.floor(dist / 60) + dates * 10;
    if (hit) K.over('تعثّرت القافلة');
  },
  draw(K, g, t) {
    const s = g.createLinearGradient(0, 0, 0, 260); s.addColorStop(0, '#5B2A86'); s.addColorStop(.6, '#E8556D'); s.addColorStop(1, '#FFB35C'); g.fillStyle = s; g.fillRect(0, 0, 480, 320);
    circle(g, 350, 150, 44, '#FFE08A');
    [['#B8406A', 190, .12, 34, 90], ['#8E2F5C', 216, .3, 24, 60]].forEach(([c, b, f, a, w]) => { g.fillStyle = c; g.beginPath(); g.moveTo(0, 320); for (let x = 0; x <= 480; x += 8) g.lineTo(x, b + Math.sin((x + dist * f) / w) * a * .6 + Math.sin((x + dist * f) / w / 2.3) * a * .5); g.lineTo(480, 320); g.fill(); });
    g.fillStyle = '#F0A04B'; g.fillRect(0, GROUND, 480, 64); g.fillStyle = '#D9812F';
    for (let i = 0; i < 12; i++) g.fillRect(((i * 53 - dist) % 560 + 560) % 560 - 40, GROUND + 12 + i % 4 * 12, 26, 3);
    for (const o of things) {
      if (o.k === 'date') { const Y = GROUND - o.h + Math.sin(t * 5 + o.x / 40) * 2; g.fillStyle = '#7A2E12'; g.beginPath(); g.ellipse(o.x, Y, 7, 11, .4, 0, 7); g.fill(); g.fillStyle = '#FFC933'; g.fillRect(o.x - 6, Y - 13, 7, 4); }
      else if (o.k === 'rock') { g.fillStyle = '#4A2350'; g.beginPath(); g.moveTo(o.x - 17, GROUND + 3); g.lineTo(o.x - 9, GROUND - 20); g.lineTo(o.x + 5, GROUND - 25); g.lineTo(o.x + 17, GROUND + 3); g.fill(); g.fillStyle = '#6E3A72'; g.beginPath(); g.moveTo(o.x - 9, GROUND - 20); g.lineTo(o.x + 5, GROUND - 25); g.lineTo(o.x - 2, GROUND - 6); g.fill(); }
      else { g.strokeStyle = '#2F5D3A'; g.lineWidth = 8; g.lineCap = 'round'; g.beginPath(); g.moveTo(o.x, GROUND + 2); g.lineTo(o.x, GROUND - 30); g.moveTo(o.x, GROUND - 10); g.lineTo(o.x + 11, GROUND - 14); g.lineTo(o.x + 11, GROUND - 24); g.moveTo(o.x, GROUND - 14); g.lineTo(o.x - 10, GROUND - 18); g.lineTo(o.x - 10, GROUND - 27); g.stroke(); }
    }
    // الجمل
    g.save(); g.translate(105, GROUND - y); g.lineCap = 'round';
    const run = y > 0 ? .7 : Math.sin(dist / 13);
    g.strokeStyle = '#8A5526'; g.lineWidth = 5;
    [[-14, 1], [-9, -1], [13, -1], [18, 1]].forEach(([x, q]) => { g.beginPath(); g.moveTo(x, -26); g.lineTo(x + run * q * 9, 0); g.stroke(); });
    g.fillStyle = '#A86B32'; g.beginPath(); g.ellipse(0, -32, 24, 12, 0, 0, 7); g.fill(); g.beginPath(); g.moveTo(-15, -38); g.quadraticCurveTo(-1, -68, 13, -38); g.fill();
    g.fillStyle = '#C81E4A'; g.beginPath(); g.moveTo(-9, -48); g.lineTo(7, -48); g.lineTo(13, -26); g.lineTo(-14, -26); g.fill(); g.fillStyle = '#FFC933'; g.fillRect(-12, -36, 23, 4);
    g.strokeStyle = '#A86B32'; g.lineWidth = 8; g.beginPath(); g.moveTo(20, -34); g.quadraticCurveTo(36, -32, 34, -58); g.stroke();
    g.fillStyle = '#A86B32'; g.beginPath(); g.ellipse(41, -60, 11, 6, .15, 0, 7); g.fill(); circle(g, 40, -62, 1.6, '#1C1030'); g.restore();
    K.text(String(K.score), 466, 24, 30, '#fff', 'right'); K.text(`تمر ${dates}`, 14, 24, 20, '#FFE08A', 'left');
  },
});
