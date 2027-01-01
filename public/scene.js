// The burrow. Every room is one subnet, and a rabbit is a packet on its way to
// the right one. app.js puts the rooms in the canvas's data-burrow.
import { Grid, start, at, hash, calm } from './ascii.js';
import { ART } from './art.js';

const COLORS = ['#4a2312', '#7a4526', '#ffb02e', '#f9eed8', '#3f7a2c', '#c9762f', '#2b1409', '#5d9c3f', '#63331b'];
const SOIL = 0, EARTH = 1, LAMP = 2, BONE = 3, GRASS = 4, ORANGE = 5, DARK = 6, LEAF = 7, MID = 8;
const SKY = 'linear-gradient(#f0a95a,#f7d58c';

const snap = size => { const dpr = Math.min(devicePixelRatio || 1, 2); return Math.max(3, Math.round(size * dpr)) / dpr; }; // whole pixels, so there's no gap at the edge

function burrow(canvas) {
  const width = document.documentElement.clientWidth, small = width < 760;
  const cell = snap(small ? width / 64 : Math.max(7, Math.min(8.4, width / 160)));
  const cols = Math.ceil(width / cell), name = small ? ART.titleSmall : ART.title, hare = ART.rabbit;
  const ground = small ? 33 : 22, rows = ground + (small ? 34 : 29);
  const grid = new Grid(canvas, cols, rows, cols * cell);
  canvas.style.background = `${SKY} ${(ground / rows) * 100}%,#2b1409 ${(ground / rows) * 100}%)`;
  const left = small ? 3 : Math.round(Math.max(18, (width - 1180) / 2, width * 0.04) / cell), nameTop = small ? 3 : 5;
  const hareLeft = small ? cols - hare.cols - 3 : cols - left - hare.cols, hareTop = ground - hare.rows + 1;
  const shaft = left + 1, begin = shaft + 5, end = cols - (small ? 2 : left);
  const letters = new Array(cols * rows), inks = new Uint8Array(cols * rows);
  const set = (c, r, letter, ink) => { c = Math.round(c); r = Math.round(r); if (c >= 0 && r >= 0 && c < cols && r < rows) { letters[r * cols + c] = letter; inks[r * cols + c] = ink; } };
  const write = (c, r, text, ink) => [...text].forEach((ch, i) => set(c + i, r, ch, ink));
  let text, data = { rooms: [] }, shown = new Map(), rooms = [], changed = 0, hop = 0, hopAt = -99;

  // Bigger networks get wider rooms, but not in proportion, or a /30 would vanish.
  function lay() {
    const n = data.rooms.length, levels = Math.min(small ? 4 : 3, Math.max(1, Math.ceil((n * (small ? 13 : 15)) / (end - begin)))), each = Math.ceil(n / levels), tall = Math.floor((rows - ground - 3) / levels);
    return data.rooms.map((room, i) => {
      const level = Math.floor(i / each), mates = data.rooms.slice(level * each, (level + 1) * each), weight = r => 34 - r.prefix + 2, all = mates.reduce((s, r) => s + weight(r), 0);
      const before = mates.slice(0, i - level * each).reduce((s, r) => s + weight(r), 0), w = ((end - begin) * weight(room)) / all, top = ground + 3 + level * tall;
      return { ...room, x: begin + ((end - begin) * before) / all, w, top, tall: tall - 3, hall: top };
    });
  }
  const pathTo = room => [[hareLeft - 2, ground - 2], [shaft - 2, ground - 2], ...(room ? [[shaft - 2, room.hall - 1], [room.x + room.w / 2 - 3, room.hall - 1], [room.x + room.w / 2 - 3, room.hall + room.tall - 1]] : [])];
  const click = e => { const box = canvas.getBoundingClientRect(), c = ((e.clientX - box.left) / box.width) * cols, r = ((e.clientY - box.top) / box.height) * rows; return rooms.findIndex(m => c >= m.x && c < m.x + m.w && r >= m.hall + 1 && r <= m.hall + 2 + m.tall); };
  canvas.onclick = e => { const i = click(e); if (i >= 0) canvas.dispatchEvent(new CustomEvent('room', { detail: i })); };
  canvas.onpointermove = e => { canvas.style.cursor = click(e) >= 0 ? 'pointer' : ''; };

  return { grid, draw(t) {
    grid.touch(6);
    if (canvas.dataset.burrow !== text) {
      text = canvas.dataset.burrow; data = JSON.parse(text || '{"rooms":[]}'); rooms = lay(); changed = t;
      if (data.hop && data.hop.n !== hop) { hop = data.hop.n; hopAt = t; }
    }
    letters.fill(' ');
    for (let r = ground; r < rows; r++) for (let c = 0; c < cols; c++) {
      const h = hash(c, r), deep = (r - ground) / (rows - ground);
      if (h > 0.25) { letters[r * cols + c] = h > 0.985 ? 'O' : h > 0.8 ? '%' : h > 0.55 ? '#' : h > 0.4 ? '*' : ':'; inks[r * cols + c] = hash(c, r, 5) > 0.55 + deep * 0.4 ? EARTH : hash(c, r, 6) > 0.5 ? MID : SOIL; }
    }
    // Grass leans a little in the wind.
    for (let c = 0; c < cols; c++) {
      const lean = Math.sin(c * 0.15 + (calm ? 0 : t * 1.3)) + hash(c) - 0.5;
      set(c, ground, hash(c, 1) > 0.5 ? 'W' : 'w', GRASS);
      set(c, ground - 1, lean > 0.5 ? '/' : lean < -0.5 ? '\\' : '|', hash(c, 2) > 0.4 ? GRASS : LEAF);
      if (hash(c, 9) > 0.82) set(c, ground - 2, lean > 0 ? '/' : '\\', LEAF);
      if (hash(c, 11) > 0.985) set(c, ground - 2, '*', BONE);
    }
    const dig = (x1, x2, y1, y2) => { for (let r = Math.round(y1); r <= y2; r++) for (let c = Math.round(x1); c <= x2; c++) set(c, r, ' ', 0); };
    if (rooms.length) dig(shaft - 2, shaft + 2, ground - 2, Math.max(...rooms.map(m => m.hall)));
    const keep = new Map();
    rooms.forEach((m, i) => {
      const key = m.net, old = shown.get(key) || { x: m.x + m.w / 2, w: 0, top: m.hall }, ease = calm ? 1 : 0.16;
      const now = { x: old.x + (m.x - old.x) * ease, w: old.w + (m.w - old.w) * ease, top: old.top + (m.hall - old.top) * ease };
      keep.set(key, now);
      const mid = now.x + now.w / 2, half = Math.max(0, now.w / 2 - 0.8), top = now.top + 2, tall = m.tall, picked = i === data.pick;
      dig(shaft, mid, now.top - 1, now.top);
      dig(mid - 1, mid + 1, now.top, top + 1);
      for (let r = 0; r <= tall; r++) for (let c = Math.floor(mid - half); c <= mid + half; c++) {
        const x = Math.abs(c - mid) / (half || 1), y = Math.abs((r / tall) * 2 - 1), d = Math.pow(x, 5) + Math.pow(y, 4);
        if (d > 1) continue;
        const rim = d > 0.62, glow = Math.hypot((c - mid) / (half * 1.1), (r - 1) / tall);
        if (rim) set(c, top + r, picked ? '#' : '=', picked ? LAMP : ORANGE);
        else set(c, top + r, picked && hash(c, r, calm ? 0 : Math.floor(t * 3)) > 0.55 + glow * 0.45 ? '.' : ' ', LAMP);
      }
      const room = Math.floor(half * 2 - 4), center = top + Math.floor(tall / 2), lines = [m.name, m.net, m.note].filter(Boolean).map(s => (s.length <= room ? s : s === m.net && room > 2 ? '/' + m.prefix : s === m.name && room > 3 ? s.slice(0, room) : '')).filter(Boolean).slice(0, Math.max(1, tall - 2));
      if (Math.abs(now.w - m.w) < 2) lines.forEach((s, n) => write(Math.round(mid - s.length / 2) - 1, center - Math.floor(lines.length / 2) + n, ` ${s} `, s === m.name ? LAMP : BONE));
      // A few sleepy rabbits if there's space for them.
      if (tall > 9 && room > 7 && Math.abs(now.w - m.w) < 2) { const many = Math.min(Math.floor(room / 8), Math.max(1, Math.floor((32 - m.prefix) / 2))); for (let k = 0; k < many; k++) { const c = Math.round(mid - many * 3.5 + k * 7 + 0.5), up = !calm && hash(i, k, Math.floor(t / 2)) > 0.9; write(c, top + tall - 3, '(\\(\\', EARTH); write(c, top + tall - 2, up ? '(o.o)' : '(-.-)', EARTH); } }
    });
    shown = keep;
    for (let r = 0; r < hare.rows; r++) for (let c = 0; c < hare.cols; c++) { const a = at(hare, c, r); if (hare.chars[a] !== ' ') set(hareLeft + c, hareTop + r, hare.chars[a], parseInt(hare.tint[a], 36)); }
    for (let r = 0; r < name.rows; r++) for (let c = 0; c < name.cols; c++) { const a = at(name, c, r); if (name.chars[a] !== ' ') set(left + c, nameTop + r, name.chars[a], DARK); }
    // The packet runs along the grass, down the shaft and into its room.
    if (data.hop && hop === data.hop.n) {
      const path = pathTo(rooms[data.hop.to]), legs = path.slice(1).map((p, i) => Math.hypot((p[0] - path[i][0]) / 1.5, p[1] - path[i][1]));
      let gone = calm ? 1e9 : (t - hopAt) * 34, leg = 0;
      while (leg < legs.length && gone > legs[leg]) gone -= legs[leg++];
      const a = path[Math.min(leg, path.length - 1)], b = path[Math.min(leg + 1, path.length - 1)], k = leg < legs.length ? gone / (legs[leg] || 1) : 0, run = leg < legs.length;
      const c = a[0] + (b[0] - a[0]) * k, r = a[1] + (b[1] - a[1]) * k - (run && Math.floor(t * 9) % 2 ? 1 : 0), lost = !run && data.hop.to < 0, ink = r < ground - 1 ? DARK : LAMP;
      write(c, r - 1, '(\\(\\', ink); write(c, r, lost ? '(o.o)?' : '(^.^)', ink);
    }
    for (let i = 0; i < cols * rows; i++) { const sky = i < ground * cols; grid.cell(i, letters[i], inks[i], t, sky ? ORANGE : LAMP, sky ? BONE : BONE); }
  } };
}

start(COLORS, () => [burrow(document.getElementById('burrow'))]);
