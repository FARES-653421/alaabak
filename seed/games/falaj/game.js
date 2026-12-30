import { start, circle } from './kit.js';
// الاتجاهات: 0 فوق، 1 يمين، 2 تحت، 3 يسار
const DX = [0, 1, 0, -1], DY = [-1, 0, 1, 0];
const C = 7, R = 4, S = 56, X0 = 44, Y0 = 70;
const SHAPES = { I: [0, 2], L: [0, 1], T: [0, 1, 3] };
let grid, wet, cur, level, left, won, inRow, outRow;
const ports = (c) => SHAPES[c.s].map((p) => (p + c.r) % 4);
const pick = (a) => a[Math.floor(Math.random() * a.length)];

function flow() {
  wet = new Set();
  const go = [[C - 1, inRow, 1]]; let done = false;
  while (go.length) {
    const [x, y, from] = go.pop();
    if (x === -1 && y === outRow && from === 1) { done = true; continue; }
    if (x < 0 || y < 0 || x >= C || y >= R || wet.has(y * C + x)) continue;
    const p = ports(grid[y][x]);
    if (!p.includes(from)) continue;
    wet.add(y * C + x);
    for (const o of p) if (o !== from) go.push([x + DX[o], y + DY[o], (o + 2) % 4]);
  }
  return done;
}
function build() {
  do {
    inRow = Math.floor(Math.random() * R);
    grid = Array.from({ length: R }, () => Array.from({ length: C }, () => ({ s: pick(['I', 'L', 'L', 'T']), r: 0, a: 0 })));
    // نرسم مجرى صحيح من اليمين لليسار، وبعدين نلف القطع
    let x = C - 1, y = inRow, from = 1;
    while (x >= 0) {
      const target = Math.floor(Math.random() * R);
      while (y !== target) { const o = target > y ? 2 : 0; grid[y][x].s = (from + 2) % 4 === o ? 'I' : 'L'; y += DY[o]; from = (o + 2) % 4; }
      grid[y][x].s = from === 1 ? 'I' : 'L'; x--; from = 1;
    }
    outRow = y;
    for (const row of grid) for (const c of row) c.r = c.a = Math.floor(Math.random() * 4);
  } while (flow());
}
start({
  title: 'مجرى الفلج', help: 'لف القنوات لين يوصل الماء من العين للنخلة',
  reset() { level = 1; left = 60; won = 0; cur = { x: 3, y: 1, on: false }; build(); },
  update(K, dt) {
    for (const row of grid) for (const c of row) c.a += (c.r - c.a) * Math.min(1, dt * 16);
    if (won > 0) { if ((won -= dt) <= 0) { level++; left = Math.max(25, 60 - level * 4); build(); } return; }
    if ((left -= dt) <= 0) return K.over('جفّت المزرعة');
    for (const [k, x, y] of [['left', -1, 0], ['right', 1, 0], ['up', 0, -1], ['down', 0, 1]]) if (K.pressed(k)) { cur.x = (cur.x + x + C) % C; cur.y = (cur.y + y + R) % R; cur.on = true; }
    let hit = K.pressed('a') ? cur : null;
    if (K.pointer.clicked) { const x = Math.floor((K.pointer.x - X0) / S), y = Math.floor((K.pointer.y - Y0) / S); if (x >= 0 && y >= 0 && x < C && y < R) { cur.x = x; cur.y = y; hit = cur; } }
    if (hit) { grid[hit.y][hit.x].r++; if (flow()) { K.score += 50 + Math.floor(left); won = 1.4; } }
  },
  draw(K, g, t) {
    g.fillStyle = '#E3B26B'; g.fillRect(0, 0, 480, 320);
    g.fillStyle = '#2D6A2E'; g.fillRect(0, 0, 480, 48); g.fillStyle = '#3F8A3E'; for (let i = 0; i < 24; i++) g.fillRect(i * 21, 40 + i % 2 * 4, 12, 8);
    for (let y = 0; y < R; y++) for (let x = 0; x < C; x++) {
      const c = grid[y][x], cx = X0 + x * S + S / 2, cy = Y0 + y * S + S / 2, w = wet.has(y * C + x);
      g.fillStyle = (x + y) % 2 ? '#C98F4C' : '#D39A56'; g.fillRect(cx - S / 2 + 1, cy - S / 2 + 1, S - 2, S - 2);
      g.save(); g.translate(cx, cy); g.rotate(c.a * Math.PI / 2);
      for (const [lw, col] of [[22, '#7B4A22'], [13, w ? '#22B8CF' : '#55331A']]) { g.strokeStyle = col; g.lineWidth = lw; g.lineJoin = 'round'; for (const p of SHAPES[c.s]) { g.beginPath(); g.moveTo(0, 0); g.lineTo(DX[p] * (S / 2 - 1), DY[p] * (S / 2 - 1)); g.stroke(); } circle(g, 0, 0, lw / 2, col); }
      g.restore();
      if (w) circle(g, cx + Math.sin(t * 4 + x) * 3, cy + Math.cos(t * 3 + y) * 3, 2.5, '#D8FAFF');
      if (cur.on && cur.x === x && cur.y === y) { g.strokeStyle = '#fff'; g.lineWidth = 3; g.strokeRect(cx - S / 2 + 2, cy - S / 2 + 2, S - 4, S - 4); }
    }
    const iy = Y0 + inRow * S + S / 2, oy = Y0 + outRow * S + S / 2;
    circle(g, 458, iy, 17, '#7B4A22'); circle(g, 458, iy, 12 + Math.sin(t * 5), '#22B8CF');
    g.fillStyle = '#6B3F1D'; g.fillRect(18, oy - 12, 7, 32); g.strokeStyle = won > 0 ? '#2D8A35' : '#7E8A3A'; g.lineWidth = 5; g.lineCap = 'round';
    for (let i = 0; i < 6; i++) { const a = -Math.PI * i / 5; g.beginPath(); g.moveTo(21, oy - 12); g.quadraticCurveTo(21 + Math.cos(a) * 14, oy - 24 + Math.sin(a) * 9, 21 + Math.cos(a) * 20, oy - 10 + Math.sin(a) * 12); g.stroke(); }
    K.text(`المستوى ${level}`, 466, 22, 22, '#fff', 'right'); K.text(String(K.score), 240, 22, 28, '#FFD75A'); K.text(`${Math.ceil(Math.max(0, left))} ث`, 14, 22, 22, left < 10 ? '#FFB3A0' : '#fff', 'left');
    if (won > 0) K.text('وصل الماء!', 240, 180, 54, '#fff');
  },
});
