// أدوات صغيرة مشتركة بين ألعاب المنصة: الرسم، التحكم، وشاشات البداية والنهاية.
export function start({ title, help, reset, update, draw }) {
  const W = 480, H = 320;
  const canvas = document.body.appendChild(document.createElement('canvas'));
  canvas.tabIndex = 0;
  const g = canvas.getContext('2d');
  let scale = 1;
  const fit = () => {
    const s = Math.min(innerWidth / W, innerHeight / H), d = Math.min(devicePixelRatio || 1, 2);
    canvas.style.width = `${W * s}px`; canvas.style.height = `${H * s}px`;
    canvas.width = Math.max(1, Math.round(W * s * d)); canvas.height = Math.max(1, Math.round(H * s * d));
    scale = canvas.width / W;
  };
  addEventListener('resize', fit); fit();

  const keys = {}, pressed = new Set(), pointer = { x: W / 2, y: H / 2, down: false, clicked: false };
  const MAP = { ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down', Space: 'a', Enter: 'a' };
  const set = (k, on) => { if (on && !keys[k]) pressed.add(k); keys[k] = on; };
  addEventListener('keydown', (e) => { const k = MAP[e.code]; if (k) { e.preventDefault(); if (!e.repeat) set(k, true); } });
  addEventListener('keyup', (e) => { const k = MAP[e.code]; if (k) set(k, false); });
  addEventListener('blur', () => { for (const k in keys) keys[k] = false; pointer.down = false; });
  // أزرار الجهاز في صفحة المنصة توصلنا كرسائل
  addEventListener('message', (e) => { const m = e.data; if (m?.type === 'pad' && ['left', 'right', 'up', 'down', 'a'].includes(m.key)) set(m.key, !!m.down); });
  const at = (e) => { const r = canvas.getBoundingClientRect(); pointer.x = (e.clientX - r.left) / r.width * W; pointer.y = (e.clientY - r.top) / r.height * H; };
  canvas.addEventListener('pointerdown', (e) => { at(e); pointer.down = pointer.clicked = true; canvas.setPointerCapture(e.pointerId); canvas.focus(); });
  canvas.addEventListener('pointermove', at);
  for (const n of ['pointerup', 'pointercancel']) canvas.addEventListener(n, () => { pointer.down = false; });

  const K = { W, H, keys, pointer, pressed: (k) => pressed.has(k), score: 0, best: 0, over(msg) { K.message = msg; state = 'over'; wait = 0.5; K.best = Math.max(K.best, K.score); },
    text(s, x, y, size, color = '#fff', align = 'center') { g.font = `${size}px Lalezar, sans-serif`; g.textAlign = align; g.textBaseline = 'middle'; g.direction = 'rtl'; g.fillStyle = color; g.fillText(s, x, y); } };
  let state = 'title', wait = 0, last = 0;
  reset(K);
  const panel = (head, sub, action) => {
    g.fillStyle = 'rgba(22,12,46,.78)'; g.fillRect(0, 0, W, H);
    K.text(head, W / 2, 112, 50, '#FFC933'); K.text(sub, W / 2, 168, 19);
    g.fillStyle = '#C81E4A'; g.beginPath(); g.roundRect(W / 2 - 80, 208, 160, 46, 8); g.fill(); K.text(action, W / 2, 232, 24);
  };
  requestAnimationFrame(function frame(t) {
    const dt = Math.min((t - last) / 1000, 0.033); last = t; wait -= dt;
    const go = pressed.has('a') || pointer.clicked;
    if (state === 'play') update(K, dt);
    else if (go && wait <= 0) { if (state === 'over') { K.score = 0; reset(K); } state = 'play'; }
    pressed.clear(); pointer.clicked = false;
    g.setTransform(scale, 0, 0, scale, 0, 0); g.clearRect(0, 0, W, H);
    g.save(); g.beginPath(); g.rect(0, 0, W, H); g.clip();
    draw(K, g, t / 1000);
    if (state === 'title') panel(title, help, 'ابدأ');
    if (state === 'over') panel(K.message, `نتيجتك ${K.score}، وأعلى نتيجة ${K.best}`, 'مرة ثانية');
    g.restore();
    requestAnimationFrame(frame);
  });
}
export const rnd = (a, b) => a + Math.random() * (b - a);
export const circle = (g, x, y, r, c) => { g.fillStyle = c; g.beginPath(); g.arc(x, y, Math.max(0, r), 0, 7); g.fill(); };
