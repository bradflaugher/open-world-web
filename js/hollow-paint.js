// The brush puzzle chambers paint with. Positions are in tiles, measured from the puzzle's own
// corner, and may be fractional; everything lands on whole framebuffer pixels.

import { FONT, GEMS, HUES, ICONS, TINY_GEMS } from './hollow-icons.js';
import { mulberry32 } from './world.js';

const DMG = [[224, 248, 208], [136, 192, 112], [52, 104, 86], [8, 24, 32]];
const INK = [30, 30, 42];
const TONES = { dark: INK, light: [250, 244, 226], gold: [255, 214, 96], dim: [146, 138, 134], bad: [255, 128, 104] };
const DMG_TONES = { dark: DMG[3], light: DMG[0], gold: DMG[0], dim: DMG[2], bad: DMG[1] };
const DEFAULT_HUE = { arrow: 1, tree: 3, tent: 0, water: 1, pad: 3, plank: 7, raft: 7, bramble: 3, boat: 7, sleeper: 1, bulb: 3, moon: 1, marble: 1, candle: 5, cape: 1, bell: 7, crown: 7, lamp: 7, hoop: 2, clock: 5, eye: 1, tinymoon: 1, gate: 5 };

const advance = (ch) => (ch === ' ' ? 2 : FONT[ch][0].length + 1);

export class Painter {
  constructor(renderer, run, dmg) {
    this.r = renderer;
    this.run = run;
    this.dmg = dmg;
    this.t = run.time;
    const { room, ox, oy } = renderer.layout;
    const o = room.data.o || 0;
    this.x0 = ox + (o % room.w) * 16;
    this.y0 = oy + Math.floor(o / room.w) * 16;
    this.w = room.w;
  }

  _x(c) { return Math.round(this.x0 + c * 16); }

  _y(r) { return Math.round(this.y0 + r * 16); }

  _hue(h, dark = 0) {
    if (this.dmg) return DMG[Math.min(3, [1, 2, 0, 1, 2, 2, 0, 1][h & 7] + dark)];
    return HUES[h & 7][dark];
  }

  _tone(t) {
    return typeof t === 'number' ? this._hue(t) : (this.dmg ? DMG_TONES : TONES)[t];
  }

  _pic(rows, x, y, hue, { rot = 0, flip = false } = {}) {
    const h = rows.length;
    const w = rows[0].length;
    const ink = {
      '#': this._tone('dark'), o: this._tone('light'), '-': this.dmg ? DMG[1] : [204, 194, 182], '+': this.dmg ? DMG[2] : [140, 130, 124],
      a: this._hue(hue), b: this._hue(hue, 1), g: this._tone('gold'), f: this.dmg ? DMG[1] : [238, 112, 56],
    };
    for (let py = 0; py < h; py++) {
      for (let px = 0; px < w; px++) {
        const c = ink[rows[py][flip ? w - 1 - px : px]];
        if (!c) continue;
        let [qx, qy] = [px, py];
        if (rot === 1) [qx, qy] = [h - 1 - py, px];
        else if (rot === 2) [qx, qy] = [w - 1 - px, h - 1 - py];
        else if (rot === 3) [qx, qy] = [py, w - 1 - px];
        this.r._rect(x + qx, y + qy, 1, 1, c);
      }
    }
  }

  _centred(rows, c, r, hue, opts = {}) {
    const turned = (opts.rot || 0) & 1;
    const w = turned ? rows.length : rows[0].length;
    const h = turned ? rows[0].length : rows.length;
    this._pic(rows, this._x(c) + 8 - Math.ceil(w / 2), this._y(r) + 8 - Math.ceil(h / 2), hue, opts);
  }

  icon(c, r, name, o = {}) {
    const hue = o.hue ?? DEFAULT_HUE[name] ?? 5;
    let y = r;
    if (o.bob !== undefined) y -= (Math.floor(this.t * 3 + o.bob) & 1) / 16;
    if (o.lift) y -= 0.25;
    if (o.fixed) this.r._rect(this._x(c) + 1, this._y(r) + 1, 13, 13, this.dmg ? DMG[2] : [150, 142, 136]);
    if (name === 'jug') this._jug(c, y, o.fill);
    else if (name === 'vial') this._vial(c, r);
    else if (name === 'night') this.r._rect(this._x(c), this._y(r), 16, 16, this.dmg ? DMG[3] : [26, 28, 52]);
    else this._centred(ICONS[name], c, y, hue, o);
  }

  // A piece that glides from where it was to where it is now.
  mover(key, k, icon, o = {}) {
    const { run, w } = this;
    const to = run.state[key][k];
    const was = run.anim?.prev?.[key]?.[k] ?? to;
    if (to < 0 && (was < 0 || run.progress >= 1)) return;
    const from = was < 0 ? to : was;
    const end = to < 0 ? from : to;
    // Slides go at an even pace however long the walk they belong to.
    const f = run.anim ? run.progress : 1;
    const c = (from % w) + ((end % w) - (from % w)) * f;
    const r = Math.floor(from / w) + (Math.floor(end / w) - Math.floor(from / w)) * f;
    if (icon === 'cube') {
      this._cube(c, r, o.face);
      return;
    }
    this.icon(c, r, icon, { hue: o.lit && f >= 1 ? 2 : icon === 'raft' ? 7 : 1 });
    if (o.lit && f >= 1) this.dot(c, r - 0.05, 'gold', 4);
  }

  _cube(c, r, face) {
    const x = this._x(c) + 1;
    const y = this._y(r) + 1;
    this.r._rect(x, y, 14, 14, this._tone('dark'));
    this.r._rect(x + 1, y + 1, 12, 12, this.dmg ? DMG[2] : [120, 118, 132]);
    this.r._rect(x + 3, y + 3, 8, 8, this.dmg ? DMG[1] : [178, 172, 174]);
    const gold = this._tone('gold');
    if (face === 0) this.r._rect(x + 4, y + 4, 6, 6, gold);
    if (face === 1) this.r._rect(x + 3, y + 1, 8, 2, gold);
    if (face === 2) this.r._rect(x + 11, y + 3, 2, 8, gold);
    if (face === 3) this.r._rect(x + 3, y + 11, 8, 2, gold);
    if (face === 4) this.r._rect(x + 1, y + 3, 2, 8, gold);
  }

  _jug(c, r, fill) {
    const x = this._x(c) + 2;
    const y = this._y(r);
    this.r._rect(x, y + 1, 12, 15, this._tone('dark'));
    this.r._rect(x + 1, y + 2, 10, 13, this._tone('light'));
    const h = Math.round(13 * fill);
    this.r._rect(x + 1, y + 15 - h, 10, h, this._hue(1));
    if (h) this.r._rect(x + 1, y + 15 - h, 10, 1, this._hue(1, 1));
    this.r._rect(x + 12, y + 4, 3, 1, this._tone('dark'));
    this.r._rect(x + 14, y + 4, 1, 6, this._tone('dark'));
    this.r._rect(x + 12, y + 9, 3, 1, this._tone('dark'));
  }

  // Three tiles tall, drawn around its middle one.
  _vial(c, r) {
    const x = this._x(c) + 1;
    const y = this._y(r) - 17;
    this.r._rect(x, y, 14, 50, this._tone('dark'));
    this.r._rect(x + 1, y, 12, 49, this.dmg ? DMG[1] : [206, 214, 222]);
  }

  gem(c, r, h, { small = false } = {}) {
    const set = small ? TINY_GEMS : GEMS;
    this._centred(set[h % set.length], c, r, h);
  }

  _text(str, x, y, tone, z, flat = false) {
    const ink = this._tone(tone);
    const pale = tone !== 'dark' && tone !== 'dim';
    const put = (dx, dy, rgb) => {
      let at = 0;
      for (const ch of str) {
        if (ch !== ' ') FONT[ch].forEach((row, py) => [...row].forEach((p, px) => p === '#' && this.r._rect(x + (at + px) * z + dx, y + py * z + dy, z, z, rgb)));
        at += advance(ch);
      }
    };
    // Pale lettering gets a dark edge so it reads on any floor.
    if (pale && !flat) for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) put(dx, dy, this._tone('dark'));
    put(0, 0, ink);
  }

  static width(str, z) {
    let w = -1;
    for (const ch of str) w += advance(ch);
    return w * z;
  }

  num(c, r, n, { tone = 'dark', big = false, plate = false, wide = false, flat = false, dx = 0, dy = 0 } = {}) {
    const str = String(n);
    const z = big ? 2 : 1;
    const w = Painter.width(str, z);
    let x = this._x(c) + 8 - Math.ceil(w / 2) + dx;
    if (wide && w > 15) x = this._x(c) + 15 - w; // long clues grow outward over the wall
    const y = this._y(r) + 8 - Math.ceil((5 * z) / 2) + dy;
    if (plate) this.r._rect(x - 2, y - 2, w + 4, 5 * z + 4, this._tone('dark'));
    this._text(str, x, y, plate && tone === 'dark' ? 'light' : tone, z, flat);
  }

  // Clues above a column, reading downward.
  stack(c, r, list, tone) {
    list.forEach((n, i) => this.num(c, r, n, { tone, dy: 5 - (list.length - 1 - i) * 7 }));
  }

  corner(c, r, n) {
    this._text(String(n), this._x(c) + 2, this._y(r) + 2, 'dark', 1);
  }

  slab(c, r, h, { full = false } = {}) {
    const x = this._x(c) + (full ? 0 : 1);
    const y = this._y(r) + (full ? 0 : 1);
    const s = full ? 16 : 14;
    if (!full) this.r._rect(x - 1, y - 1, s + 2, s + 2, this._tone('dark'));
    this.r._rect(x, y, s, s, this._hue(h));
    this.r._rect(x, y + s - 2, s, 2, this._hue(h, 1));
    if (!full) this.r._rect(x + 1, y + 1, 3, 1, this._tone('light'));
  }

  // A thin tint of colour that leaves the flagstones showing.
  wash(c, r, h, { rim = false } = {}) {
    const x = this._x(c);
    const y = this._y(r);
    const ink = this._hue(h);
    for (let py = 0; py < 15; py++) {
      for (let px = 0; px < 15; px++) {
        if (rim && px > 0 && py > 0 && px < 14 && py < 14) continue;
        if (this.dmg ? (px + py + h) % 4 === 0 : true) this.r._mix(x + px, y + py, ink, this.dmg ? 1 : 0.34);
      }
    }
  }

  edge(c, r, d) {
    if (d === 1) this.r._rect(this._x(c + 1) - 1, this._y(r) - 1, 2, 18, this._tone('dark'));
    else this.r._rect(this._x(c) - 1, this._y(r + 1) - 1, 18, 2, this._tone('dark'));
  }

  frame(c, r, w, h) {
    const ink = this._tone('dark');
    this.r._rect(this._x(c) - 1, this._y(r) - 1, w * 16 + 2, 2, ink);
    this.r._rect(this._x(c) - 1, this._y(r + h) - 1, w * 16 + 2, 2, ink);
    this.r._rect(this._x(c) - 1, this._y(r) - 1, 2, h * 16 + 2, ink);
    this.r._rect(this._x(c + w) - 1, this._y(r) - 1, 2, h * 16 + 2, ink);
  }

  between(c, r, d, sign, tone) {
    const x = d === 1 ? this._x(c + 1) : this._x(c) + 8;
    const y = d === 1 ? this._y(r) + 8 : this._y(r + 1);
    this.r._rect(x - 3, y - 4, 6, 8, this._tone('dark'));
    this._text(sign, x - 2, y - 3, tone, 1);
  }

  bead(c, r, d, dark) {
    const x = d === 1 ? this._x(c + 1) : this._x(c) + 8;
    const y = d === 1 ? this._y(r) + 8 : this._y(r + 1);
    this.r._rect(x - 3, y - 2, 6, 4, this._tone('dark'));
    this.r._rect(x - 2, y - 3, 4, 6, this._tone('dark'));
    if (!dark) this.r._rect(x - 2, y - 2, 4, 4, this._tone('light'));
  }

  dot(c, r, tone, s = 2) {
    this.r._rect(this._x(c) + 8 - (s >> 1), this._y(r) + 8 - (s >> 1), s, s, this._tone(tone));
  }

  // A rod between the middles of two tiles.
  stem(c1, r1, c2, r2, tone, z = 2, split = false) {
    const ink = this._tone(tone);
    const [x1, y1, x2, y2] = [this._x(c1) + 8, this._y(r1) + 8, this._x(c2) + 8, this._y(r2) + 8];
    const n = Math.max(1, Math.abs(x2 - x1), Math.abs(y2 - y1));
    const h = z >> 1;
    for (let k = 0; k <= n; k++) this.r._rect(Math.round(x1 + ((x2 - x1) * k) / n) - h, Math.round(y1 + ((y2 - y1) * k) / n) - h, z, z, ink);
    if (!split) return;
    const gap = this._tone('dark');
    if (y1 === y2) this.r._rect(Math.min(x1, x2), y1 - 1, n, 2, gap);
    else this.r._rect(x1 - 1, Math.min(y1, y2), 2, n, gap);
  }

  thread(c1, r1, c2, r2, h) {
    this.stem(c1, r1, c2, r2, 'dark', 6);
    this.stem(c1, r1, c2, r2, h, 4);
  }

  bar(c, r, w, h, tone) {
    const pw = Math.round(w * 16);
    const ph = Math.round(h * 16);
    const x = this._x(c) + 8 - (pw >> 1);
    const y = this._y(r) + 8 - (ph >> 1);
    this.r._rect(x, y, pw, ph, this._tone('dark'));
    this.r._rect(x + 1, y + 1, pw - 2, ph - 2, this._tone(tone));
  }

  // Rooftops rise as little stacked blocks behind their number.
  tower(c, r, n) {
    const x = this._x(c) + 1;
    const y = this._y(r) + 14;
    this.r._rect(x, y - n * 2 - 1, 13, n * 2 + 1, this.dmg ? DMG[1] : [232, 206, 160]);
    for (let k = 0; k < n; k++) this.r._rect(x, y - 1 - k * 2, 13, 1, this.dmg ? DMG[2] : [178, 140, 96]);
  }

  ship(x, r, len) {
    const px = this._x(x) + 2;
    const y = this._y(r) + 5;
    this.r._rect(px - 1, y - 1, len * 6, 7, this._tone('dark'));
    for (let k = 0; k < len; k++) this.r._rect(px + k * 6, y, 5, 5, this._tone('gold'));
  }

  pane(c, r, h, { want = false, met = false } = {}) {
    if (!want) {
      this.r._rect(this._x(c), this._y(r), 16, 16, this._tone('dark'));
      this.r._rect(this._x(c) + 1, this._y(r) + 1, 14, 14, this._hue(h));
      this.r._rect(this._x(c) + 2, this._y(r) + 2, 1, 6, this._tone('light'));
      return;
    }
    this.r._rect(this._x(c) + 3, this._y(r) + 3, 10, 10, met ? this._tone('gold') : this._tone('dark'));
    this.gem(c, r, h);
  }

  // A carved symmetric sign, unique to its seed. `flaw` spoils one small stroke.
  sigil(c, r, seed, flaw = -1) {
    const rng = mulberry32(seed >>> 0);
    const cells = Array.from({ length: 15 }, () => rng() < 0.55);
    cells[7] = true;
    cells[2] = true;
    const x = this._x(c) + 3;
    const y = this._y(r) + 3;
    this.r._rect(x - 1, y - 1, 12, 12, this._tone('light'));
    for (let k = 0; k < 25; k++) {
      const px = k % 5;
      const py = Math.floor(k / 5);
      let on = cells[py * 3 + Math.min(px, 4 - px)];
      if (flaw >= 0 && k === [0, 1, 3, 4, 5, 6, 8, 9, 15, 16, 18, 19, 20, 21, 23][flaw]) on = !on;
      if (on) this.r._rect(x + px * 2, y + py * 2, 2, 2, this._tone('dark'));
    }
  }
}
