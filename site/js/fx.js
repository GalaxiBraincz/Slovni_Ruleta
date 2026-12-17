// Canvas particle layer: confetti for records, word bursts in several styles
const canvas = document.getElementById('fx');
const g = canvas.getContext('2d');
let parts = [];
let raf = 0;
let calm = false;

export function setCalm(v) { calm = v; }

function resize() {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const w = Math.round(innerWidth * dpr);
  const h = Math.round(innerHeight * dpr);
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
}

function run() {
  if (!raf) raf = requestAnimationFrame(step);
}

export function confetti(colors = ['#3dffa8', '#3da5ff', '#ffffff', '#ffd166']) {
  resize();
  const n = calm ? 60 : 180;
  for (let i = 0; i < n; i++) {
    const side = i % 2 ? 1 : -1;
    const a = -Math.PI / 2 + side * (0.25 + Math.random() * 0.55);
    const v = 9 + Math.random() * 11;
    parts.push({
      kind: 'rect',
      x: side < 0 ? innerWidth * 0.08 : innerWidth * 0.92, y: innerHeight * 0.92,
      vx: Math.cos(a) * v * (innerWidth > 700 ? 1.3 : 0.8), vy: Math.sin(a) * v * 1.25,
      w: 5 + Math.random() * 6, h: 8 + Math.random() * 8,
      r: Math.random() * 6, vr: (Math.random() - 0.5) * 0.4,
      c: colors[i % colors.length], life: 0, max: 280, grav: 0.3, drag: 0.985,
    });
  }
  run();
}

const STAR = (s) => {
  g.beginPath();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 ? s * 0.45 : s;
    const a = (i * Math.PI) / 5 - Math.PI / 2;
    g.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  g.closePath();
};
const HEART = (s) => {
  g.beginPath();
  g.moveTo(0, s * 0.35);
  g.bezierCurveTo(-s * 1.2, -s * 0.4, -s * 0.5, -s * 1.1, 0, -s * 0.45);
  g.bezierCurveTo(s * 0.5, -s * 1.1, s * 1.2, -s * 0.4, 0, s * 0.35);
  g.closePath();
};

// Burst at (x, y). style: sparks | bubbles | stars | hearts | letters | fire
export function burst(x, y, style = 'sparks', { colors = ['#3dffa8', '#3da5ff', '#fff'], word = '', power = 1 } = {}) {
  resize();
  const n = Math.round((calm ? 8 : 22) * power);
  if (style === 'letters' && word) {
    [...word].forEach((ch, i) => {
      const a = -Math.PI / 2 + (i / Math.max(1, word.length - 1) - 0.5) * 2.2;
      const v = 5 + Math.random() * 4;
      parts.push({ kind: 'letter', ch, x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 2, r: 0, vr: (Math.random() - 0.5) * 0.25, s: 18 + Math.random() * 8, c: colors[i % colors.length], life: 0, max: 70, grav: 0.22, drag: 0.98 });
    });
    return run();
  }
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2;
    const v = (2 + Math.random() * 6) * (0.7 + power * 0.3);
    const p = { x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, r: Math.random() * 6, vr: (Math.random() - 0.5) * 0.3, c: colors[i % colors.length], life: 0, max: 46 + Math.random() * 20, grav: 0.12, drag: 0.94 };
    if (style === 'sparks') Object.assign(p, { kind: 'spark', s: 2 + Math.random() * 2 });
    else if (style === 'stars') Object.assign(p, { kind: 'star', s: 4 + Math.random() * 5, c: i % 3 ? '#ffd36b' : p.c });
    else if (style === 'hearts') Object.assign(p, { kind: 'heart', s: 5 + Math.random() * 6, c: ['#ff5b8a', '#ff8fb1', '#ff3d6e'][i % 3], grav: -0.05, vy: p.vy - 2 });
    else if (style === 'bubbles') Object.assign(p, { kind: 'bubble', s: 3 + Math.random() * 9, grav: -0.09, drag: 0.96, max: 70 });
    else if (style === 'fire') Object.assign(p, { kind: 'fire', s: 4 + Math.random() * 7, vx: (Math.random() - 0.5) * 3, vy: -2 - Math.random() * 4, grav: -0.08, drag: 0.97, max: 40 + Math.random() * 20 });
    parts.push(p);
  }
  run();
}

// Ring shockwave (used when the letter lands)
export function shockwave(x, y, color = '#fff', radius = 160) {
  resize();
  parts.push({ kind: 'ring', x, y, s: 10, grow: radius / 30, c: color, life: 0, max: 30, vx: 0, vy: 0, grav: 0, drag: 1, r: 0, vr: 0 });
  run();
}

function step() {
  g.clearRect(0, 0, innerWidth, innerHeight);
  parts = parts.filter((p) => p.life < p.max && p.y < innerHeight + 60 && p.y > -120);
  for (const p of parts) {
    p.life++;
    p.vy += p.grav;
    p.vx *= p.drag; p.vy *= p.drag;
    p.x += p.vx; p.y += p.vy; p.r += p.vr;
    const k = p.life / p.max;
    g.save();
    g.globalAlpha = p.kind === 'rect' ? Math.min(1, (1 - k) * 3) : 1 - k * k;
    g.translate(p.x, p.y);
    g.rotate(p.r);
    g.fillStyle = p.c;
    g.strokeStyle = p.c;
    switch (p.kind) {
      case 'rect':
        g.scale(1, Math.cos(p.life * 0.15));
        g.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
        break;
      case 'spark':
        g.rotate(Math.atan2(p.vy, p.vx) - p.r);
        g.lineWidth = p.s;
        g.lineCap = 'round';
        g.shadowColor = p.c;
        g.shadowBlur = 8;
        g.beginPath(); g.moveTo(0, 0); g.lineTo(-Math.hypot(p.vx, p.vy) * 2.4, 0); g.stroke();
        break;
      case 'star': STAR(p.s); g.shadowColor = p.c; g.shadowBlur = 10; g.fill(); break;
      case 'heart': HEART(p.s); g.fill(); break;
      case 'bubble':
        g.lineWidth = 1.2;
        g.beginPath(); g.arc(0, 0, p.s, 0, Math.PI * 2); g.stroke();
        g.globalAlpha *= 0.5; g.fillStyle = '#fff';
        g.beginPath(); g.arc(-p.s * 0.35, -p.s * 0.35, p.s * 0.25, 0, Math.PI * 2); g.fill();
        break;
      case 'fire': {
        const c = k < 0.3 ? '#fff3b0' : k < 0.6 ? '#ffb13d' : '#ff4d2e';
        g.fillStyle = c; g.shadowColor = '#ff7a2e'; g.shadowBlur = 14;
        g.beginPath(); g.arc(0, 0, p.s * (1 - k * 0.7), 0, Math.PI * 2); g.fill();
        break;
      }
      case 'letter':
        g.font = `800 ${p.s}px "Bricolage Grotesque", system-ui, sans-serif`;
        g.textAlign = 'center'; g.textBaseline = 'middle';
        g.shadowColor = p.c; g.shadowBlur = 10;
        g.fillText(p.ch, 0, 0);
        break;
      case 'ring':
        p.s += p.grow * (1 - k);
        g.lineWidth = 3 * (1 - k);
        g.shadowColor = p.c; g.shadowBlur = 16;
        g.beginPath(); g.arc(0, 0, p.s, 0, Math.PI * 2); g.stroke();
        break;
    }
    g.restore();
  }
  if (parts.length) raf = requestAnimationFrame(step);
  else { raf = 0; g.clearRect(0, 0, innerWidth, innerHeight); }
}
