// Draws grids of characters on a canvas and keeps them moving.
// The pictures are in art.js, and what they do on this site is in scene.js.

const LETTERS = Array.from({ length: 95 }, (_, i) => String.fromCharCode(32 + i));
const TALL = 1.5; // a cell is this much taller than it is wide
const NOISE = '#%&*+=<>/\\|!;:';
export const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

// The same "random" number for the same spot every time.
export const hash = (a, b = 0, c = 0) => { const s = Math.sin(a * 127.1 + b * 311.7 + c * 74.7) * 43758.5453; return s - Math.floor(s); };
export const pick = (text, n) => text[Math.floor(n * text.length) % text.length];

let palette = [];
const pointer = { x: 0, y: 0, on: false };
for (const type of ['pointermove', 'pointerdown']) addEventListener(type, e => { pointer.x = e.clientX; pointer.y = e.clientY; pointer.on = true; });
document.documentElement.addEventListener('pointerleave', () => { pointer.on = false; });

// Drawing text is slow, so each letter is drawn once in every color on a hidden
// sheet, and then stamped from there.
const sheets = new Map();
function sheet(w, h) {
  const key = w + 'x' + h;
  if (!sheets.has(key)) {
    const c = document.createElement('canvas');
    c.width = w * 95; c.height = h * palette.length;
    const pen = c.getContext('2d');
    pen.font = `700 ${h * 1.02}px "JetBrains Mono", Consolas, Menlo, monospace`;
    pen.textAlign = 'center';
    palette.forEach((color, row) => {
      pen.fillStyle = color;
      LETTERS.forEach((letter, i) => pen.fillText(letter, (i + 0.5) * w, row * h + h * 0.78));
    });
    sheets.set(key, c);
  }
  return sheets.get(key);
}

// Only cells that changed are drawn again.
export class Grid {
  constructor(canvas, cols, rows, cssWidth) {
    const dpr = Math.min(devicePixelRatio || 1, 2);
    this.canvas = canvas; this.cols = cols; this.rows = rows;
    this.w = Math.max(3, Math.round((cssWidth * dpr) / cols));
    this.h = Math.round(this.w * TALL);
    canvas.width = this.w * cols; canvas.height = this.h * rows;
    canvas.style.width = canvas.width / dpr + 'px';
    this.pen = canvas.getContext('2d');
    this.old = new Int32Array(cols * rows);
    this.heat = new Float32Array(cols * rows); // how recently the pointer passed by
  }
  put(i, letter, color) {
    const code = letter.charCodeAt(0) - 32;
    const value = code <= 0 ? 0 : code * 32 + color + 1;
    if (this.old[i] === value) return;
    this.old[i] = value;
    const { w, h } = this;
    const x = (i % this.cols) * w, y = Math.floor(i / this.cols) * h;
    this.pen.clearRect(x, y, w, h);
    if (value) this.pen.drawImage(sheet(w, h), code * w, color * h, w, h, x, y, w, h);
  }
  // Where the pointer is on this grid, or null.
  pointer() {
    if (!pointer.on) return null;
    const box = this.canvas.getBoundingClientRect();
    return { c: ((pointer.x - box.left) / box.width) * this.cols, r: ((pointer.y - box.top) / box.height) * this.rows };
  }
  // Warms the cells near the pointer and cools the rest.
  touch(size) {
    for (let i = 0; i < this.heat.length; i++) this.heat[i] *= 0.92;
    const p = this.pointer();
    if (!p) return;
    for (let r = Math.max(0, Math.floor(p.r - size)); r < Math.min(this.rows, p.r + size); r++) {
      for (let c = Math.max(0, Math.floor(p.c - size * TALL)); c < Math.min(this.cols, p.c + size * TALL); c++) {
        const d = Math.hypot((c - p.c) / TALL, r - p.r) / size, i = r * this.cols + c;
        if (d < 1) this.heat[i] = Math.max(this.heat[i], 1 - d);
      }
    }
  }
  // One cell of a picture. It falls into place from noise, then sits still apart
  // from the odd glitch. "warm" and "hot" are the colors it takes near the pointer.
  cell(i, letter, color, t, warm, hot) {
    const c = i % this.cols, r = Math.floor(i / this.cols);
    const arrives = 0.2 + (r / this.rows) * 0.9 + hash(c, r) * 0.4;
    if (t < arrives) return this.put(i, letter !== ' ' && t > arrives - 0.5 ? pick(NOISE, hash(c, r, Math.floor(t * 18))) : ' ', warm);
    if (letter !== ' ') {
      const heat = this.heat[i];
      if (heat > 0.2) color = heat > 0.55 ? hot : warm;
      else if (!calm && hash(c, r, Math.floor(t * 1.5)) > 0.9988) return this.put(i, pick(NOISE, hash(c, t)), warm);
    }
    this.put(i, letter, color);
  }
}

// Reads one character of a picture, or a space if that spot is outside it.
export const at = (art, c, r) => (c < 0 || r < 0 || c >= art.cols || r >= art.rows ? -1 : r * art.cols + c);

// "make" builds the scenes. Each one is { grid, draw(seconds) }.
export async function start(colors, make) {
  palette = colors;
  // Wait for the font, but not forever.
  await Promise.race([document.fonts.load('700 20px "JetBrains Mono"'), new Promise(done => setTimeout(done, 1500))]).catch(() => {});
  let scenes = make(), last = 0;
  const still = () => scenes.forEach(s => s.draw(99));
  const visible = s => { const b = s.grid.canvas.getBoundingClientRect(); return b.bottom > -50 && b.top < innerHeight + 50; };
  if (calm) {
    still();
    // Nothing moves on its own, so draw again only when the page changes something.
    for (const s of scenes) new MutationObserver(still).observe(s.grid.canvas, { attributes: true, attributeFilter: ['data-burrow'] });
  } else {
    requestAnimationFrame(function frame(now) {
      requestAnimationFrame(frame);
      if (now - last < 32) return; // about 30 times a second is plenty
      last = now;
      for (const s of scenes) if (visible(s)) { s.began ??= now; s.draw((now - s.began) / 1000); }
    });
  }
  let width = innerWidth, wait;
  addEventListener('resize', () => {
    clearTimeout(wait);
    // Phones change height while scrolling, so only a new width counts.
    wait = setTimeout(() => {
      if (innerWidth === width) return;
      width = innerWidth;
      scenes = make();
      scenes.forEach(s => { s.began = performance.now() - 20000; s.draw(20); });
    }, 200);
  });
}
