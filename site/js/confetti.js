// Lightweight canvas confetti burst
const canvas = document.getElementById('confetti');
const g = canvas.getContext('2d');
let parts = [];
let raf = 0;

function resize() {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = innerWidth * dpr;
  canvas.height = innerHeight * dpr;
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
}

export function confetti(colors = ['#3dffa8', '#3da5ff', '#ffffff', '#ffd166']) {
  resize();
  const cx = innerWidth / 2;
  for (let i = 0; i < 160; i++) {
    const a = -Math.PI / 2 + (Math.random() - 0.5) * 1.9;
    const v = 7 + Math.random() * 10;
    parts.push({
      x: cx + (Math.random() - 0.5) * 80, y: innerHeight * 0.42,
      vx: Math.cos(a) * v, vy: Math.sin(a) * v,
      w: 5 + Math.random() * 6, h: 8 + Math.random() * 8,
      r: Math.random() * 6, vr: (Math.random() - 0.5) * 0.4,
      c: colors[i % colors.length], life: 0,
    });
  }
  canvas.style.display = 'block';
  if (!raf) raf = requestAnimationFrame(step);
}

function step() {
  g.clearRect(0, 0, innerWidth, innerHeight);
  parts = parts.filter((p) => p.y < innerHeight + 40 && p.life < 260);
  for (const p of parts) {
    p.life++;
    p.vy += 0.28; p.vx *= 0.99; p.vy *= 0.99;
    p.x += p.vx; p.y += p.vy; p.r += p.vr;
    g.save();
    g.translate(p.x, p.y);
    g.rotate(p.r);
    g.scale(1, Math.cos(p.life * 0.15));
    g.fillStyle = p.c;
    g.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
    g.restore();
  }
  if (parts.length) raf = requestAnimationFrame(step);
  else { raf = 0; canvas.style.display = 'none'; }
}
