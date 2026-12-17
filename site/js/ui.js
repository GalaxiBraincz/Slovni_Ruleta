// Small UI helpers shared by the game modules
import { icon } from './icons.js';
import { state } from './store.js';

export const $ = (id) => document.getElementById(id);
export const fmt = (n) => String(n).replace('.', ',');
export const num = (n) => Math.round(n).toLocaleString('cs');

export function plural(n, one, few, many) {
  if (n === 1) return one;
  if (n >= 2 && n <= 4) return few;
  return many;
}

export function pulse(node, cls) {
  if (!node) return;
  node.classList.remove(cls);
  void node.offsetWidth;
  node.classList.add(cls);
}

export function haptic(pattern) {
  if (state.settings.haptics && navigator.vibrate) navigator.vibrate(pattern);
}

export const cssVar = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
export const palette = () => [cssVar('--accent'), cssVar('--accent2'), '#ffffff', '#ffd36b'];

// Animated number: counts from the current value to `to`
const tweens = new WeakMap();
export function tween(node, to, { dur = 450, from, format = num, onStep } = {}) {
  const start = from ?? (tweens.get(node) ?? (parseFloat(String(node.textContent).replace(/\s/g, '')) || 0));
  tweens.set(node, to);
  const t0 = performance.now();
  const id = (node._tw = (node._tw || 0) + 1);
  const frame = (now) => {
    if (node._tw !== id) return;
    const k = Math.min(1, (now - t0) / dur);
    const e = 1 - (1 - k) ** 3;
    const v = start + (to - start) * e;
    node.textContent = format(v);
    onStep?.(v);
    if (k < 1) requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

// ── sheets ───────────────────────────────────────────────────────────────
const stack = [];
export function openSheet(s, { keep = false } = {}) {
  if (!keep) closeSheets();
  s.hidden = false;
  stack.push(s);
  requestAnimationFrame(() => s.classList.add('open'));
}
export function closeSheets() {
  while (stack.length) closeSheet(stack[stack.length - 1]);
  document.querySelectorAll('.sheet-backdrop').forEach((s) => { s.classList.remove('open'); s.hidden = true; });
}
export function closeSheet(s) {
  s.classList.remove('open');
  s.hidden = true;
  const i = stack.indexOf(s);
  if (i >= 0) stack.splice(i, 1);
}
export const anySheetOpen = () => stack.length > 0;
export const topSheet = () => stack[stack.length - 1];

// Tabs inside a sheet: [data-tabs] with [data-tab] buttons, panes [data-pane]
export function bindTabs(root, onChange) {
  root.querySelectorAll('[data-tabs]').forEach((bar) => {
    bar.addEventListener('click', (e) => {
      const t = e.target.closest('[data-tab]');
      if (!t) return;
      selectTab(bar, t.dataset.tab);
      onChange?.(bar.dataset.tabs, t.dataset.tab);
    });
  });
}
export function selectTab(bar, name) {
  bar.querySelectorAll('[data-tab]').forEach((x) => x.classList.toggle('active', x.dataset.tab === name));
  const sheet = bar.closest('.sheet');
  sheet.querySelectorAll('[data-pane]').forEach((p) => { p.hidden = p.dataset.pane !== name; });
}

// ── toasts + announcer ───────────────────────────────────────────────────
export function toast({ title, text = '', ico = 'trophy', kind = '' }) {
  const box = $('toasts');
  const t = document.createElement('div');
  t.className = `toast glass ${kind}`;
  t.innerHTML = `<span class="toast-ico">${icon(ico)}</span><span><b>${title}</b>${text ? `<small>${text}</small>` : ''}</span>`;
  box.append(t);
  while (box.children.length > 3) box.firstElementChild.remove();
  setTimeout(() => {
    t.classList.add('out');
    t.addEventListener('animationend', () => t.remove(), { once: true });
  }, 3400);
}

let announceTimer;
export function announce(text, kind = '', sub = '') {
  const a = $('announcer');
  a.innerHTML = `<span class="ann ${kind}"><b>${text}</b>${sub ? `<small>${sub}</small>` : ''}</span>`;
  clearTimeout(announceTimer);
  announceTimer = setTimeout(() => { a.innerHTML = ''; }, 1500);
}

// Fly a small chip from one element to another (word → list)
export function fly(text, fromEl, toEl, cls = '') {
  if (!fromEl || !toEl || state.settings.motion === 'calm') return;
  const a = fromEl.getBoundingClientRect();
  const b = toEl.getBoundingClientRect();
  if (!b.width) return;
  const chip = document.createElement('span');
  chip.className = `fly-chip ${cls}`;
  chip.textContent = text;
  document.body.append(chip);
  const x0 = a.left + 16;
  const y0 = a.top + a.height / 2 - 16;
  const x1 = b.left + 16;
  const y1 = b.top + 20;
  chip.animate([
    { transform: `translate(${x0}px, ${y0}px) scale(1)`, opacity: 1 },
    { transform: `translate(${(x0 + x1) / 2}px, ${Math.min(y0, y1) - 40}px) scale(1.12)`, opacity: 1, offset: 0.45 },
    { transform: `translate(${x1}px, ${y1}px) scale(.7)`, opacity: 0 },
  ], { duration: 560, easing: 'cubic-bezier(.4,0,.2,1)' }).onfinish = () => chip.remove();
}
