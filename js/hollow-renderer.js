// Draws puzzle chambers into the same crisp Game Boy framebuffer style as the open world.

import { CGB_BG_PAL, CGB_OBJ_PAL } from './gb-assets.js';
import { MT } from './world.js';
import { ART, MARKS } from './hollow-assets.js';
import { Painter } from './hollow-paint.js';
import { FLAIR, PALS, PRINTS, drawFlair } from './flair.js';
import { maskOn } from './masks.js';
import { KIND, RULES, T, DX, DY, traceBeams, wetHubs, tideHigh, neighbor } from './rooms.js';

const DMG = [[224, 248, 208], [136, 192, 112], [52, 104, 86], [8, 24, 32]];
const DMG_OBP0 = [DMG[0], DMG[0], DMG[2], DMG[3]];
const DMG_OBP1 = [DMG[0], DMG[0], DMG[1], DMG[2]];

// A gentle wash of colour gives each art its own mood.
const TINT = {
  [KIND.STONES]: [1, 0.96, 0.9],
  [KIND.ICE]: [0.86, 0.97, 1.08],
  [KIND.MIRRORS]: [1.02, 0.94, 0.8],
  [KIND.BRAZIERS]: [0.92, 0.82, 0.8],
  [KIND.FOOTFALL]: [0.92, 1.02, 0.88],
  [KIND.CHIMES]: [0.96, 0.9, 1.06],
  [KIND.CHANNELS]: [0.86, 0.98, 1.02],
  [KIND.TWIN]: [0.86, 0.88, 1],
  [KIND.TIDES]: [0.9, 1.02, 0.98],
  sanctum: [1.05, 1, 0.92],
};

const FAMILY_TINT = { trail: [0.98, 0.97, 0.9], tablet: [1, 0.96, 0.92], machine: [0.93, 0.94, 0.98] };

const BELL_HUES = [
  [[232, 178, 72], [112, 60, 24]],
  [[120, 176, 208], [28, 56, 96]],
  [[208, 112, 112], [92, 28, 40]],
  [[136, 180, 104], [36, 68, 36]],
  [[176, 136, 200], [64, 36, 92]],
  [[190, 184, 170], [66, 62, 60]],
];
const MARK_HUES = [[255, 214, 110], [150, 214, 255], [255, 158, 158], [190, 240, 160], [224, 190, 255]];

const STONE_OBJ = 2;
const FIRE_OBJ = 1;
const LIGHT_OBJ = 6;

// The four greens a mask is carved in on the old palette.
export const DMG_MASK = [DMG[0], DMG[1], DMG[1], DMG[2]];

// Wears a mask over the Wanderer at (px, py). From behind it goes on before the body,
// so only the ears, horns and antlers show past the hood.
export function drawMask(put, kind, rgb, px, py, facing, look, body) {
  const { art, x, y, flip, behind } = maskOn(FLAIR[kind].art, facing);
  if (!behind) body();
  drawFlair(put, art, rgb, px + x, py + y, { ...look, flip });
  if (behind) body();
}

export class HollowRenderer {
  constructor(base) {
    this.base = base; // the overworld Renderer: shares its canvas, sprites and blitters
    this.renew();
    this.layout = null;
    this.aim = null; // { cell, touch }: the tile under a finger that has not lifted yet
    this.particles = [];
    this.bg = null;
    this.obj = null;
  }

  renew() {
    this.fb = document.createElement('canvas');
    this.fbCtx = this.fb.getContext('2d');
    this.img = null; // made to measure on the next frame
  }

  // Largest crisp scale at which the whole chamber fits between the caption and the controls.
  _measure(room) {
    const { width: w, height: h, dpr } = this.base;
    const landscapePhone = h < 460;
    const top = landscapePhone ? 32 : 58;
    const bottom = landscapePhone ? 6 : w > 900 ? 40 : 104;
    // On a sideways phone the buttons sit either side of the chamber.
    const availW = landscapePhone ? w - 230 : w;
    const availH = Math.max(80, h - top - bottom);
    // The outer walls may run off a narrow screen a little: bigger tiles are easier to tap.
    const trim = w < 600 ? 28 : 0;
    const fit = Math.min(availW / (room.w * 16 - trim), availH / (room.h * 16));
    const scale = Math.max(1, Math.min(5 * dpr, Math.floor(fit * dpr))) / dpr;
    const vw = Math.ceil(w / scale);
    const vh = Math.ceil(h / scale);
    const ox = Math.floor((vw - room.w * 16) / 2);
    const oy = Math.max(0, Math.floor((top + (availH - room.h * 16 * scale) / 2) / scale));
    if (this.fb.width !== vw || this.fb.height !== vh || !this.img) {
      this.fb.width = vw;
      this.fb.height = vh;
      this.img = this.fbCtx.createImageData(vw, vh);
    }
    this.layout = { scale, vw, vh, ox, oy, room };
  }

  // Which chamber tile a tap at (sx, sy) CSS pixels lands on, or -1.
  screenToCell(sx, sy) {
    if (!this.layout) return -1;
    const { scale, ox, oy, room } = this.layout;
    const x = Math.floor((sx / scale - ox) / 16);
    const y = Math.floor((sy / scale - oy) / 16);
    // Forgive taps that land just past the edge.
    if (x < -1 || y < -1 || x > room.w || y > room.h) return -1;
    return Math.max(0, Math.min(room.h - 1, y)) * room.w + Math.max(0, Math.min(room.w - 1, x));
  }

  burst(cell, kind = 'star', count = 14) {
    if (!this.layout) return;
    const { room } = this.layout;
    const x = (cell % room.w) + 0.5;
    const y = Math.floor(cell / room.w) + 0.5;
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + Math.random() * 0.6;
      const v = 1 + Math.random() * 2.4;
      this.particles.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 0.8, t: 0, max: 0.35 + Math.random() * 0.45, kind });
    }
  }

  _palettes(room, dmg) {
    if (dmg) {
      this.bg = Array.from({ length: 8 }, () => DMG);
      this.obj = Array.from({ length: 9 }, (_, i) => (i === STONE_OBJ ? DMG : i === 0 || i === 5 || i === 8 ? DMG_OBP0 : DMG_OBP1));
      return;
    }
    const tint = TINT[room.kind] || FAMILY_TINT[RULES[room.kind].family] || TINT.sanctum;
    const wash = (c) => [Math.min(255, c[0] * tint[0]), Math.min(255, c[1] * tint[1]), Math.min(255, c[2] * tint[2])];
    this.bg = CGB_BG_PAL[1].map((slot) => slot.map(wash));
    // Sprite colour 0 is see-through on hardware; our own tiles use it as their brightest shade.
    this.obj = [...CGB_OBJ_PAL[1], CGB_OBJ_PAL[1][0]].map((p) => [[255, 252, 234], ...p.slice(1)]);
    this.obj[STONE_OBJ] = [[250, 242, 226], [204, 194, 182], [140, 130, 124], [41, 41, 49]];
  }

  _art(a, pal, dx, dy, { flipX = false, rot = 0, lift = 0 } = {}) {
    const { vw, vh } = this.layout;
    const buf = this.img.data;
    for (let y = 0; y < a.length / 16; y++) {
      const py = dy + y;
      if (py < 0 || py >= vh) continue;
      for (let x = 0; x < 16; x++) {
        const px = dx + x;
        if (px < 0 || px >= vw) continue;
        let sx = flipX ? 15 - x : x;
        let sy = y;
        for (let r = rot; r > 0; r--) [sx, sy] = [sy, 15 - sx];
        const c = a[sy * 16 + sx];
        if (c === 255) continue;
        const rgb = pal[Math.max(0, c - lift)];
        const i = (py * vw + px) * 4;
        buf[i] = rgb[0];
        buf[i + 1] = rgb[1];
        buf[i + 2] = rgb[2];
      }
    }
  }

  _rect(x, y, w, h, rgb) {
    const { vw, vh } = this.layout;
    const buf = this.img.data;
    for (let py = Math.max(0, y); py < Math.min(vh, y + h); py++) {
      for (let px = Math.max(0, x); px < Math.min(vw, x + w); px++) {
        const i = (py * vw + px) * 4;
        buf[i] = rgb[0];
        buf[i + 1] = rgb[1];
        buf[i + 2] = rgb[2];
      }
    }
  }

  _mix(x, y, rgb, k) {
    const { vw, vh } = this.layout;
    if (x < 0 || y < 0 || x >= vw || y >= vh) return;
    const buf = this.img.data;
    const i = (y * vw + x) * 4;
    for (let c = 0; c < 3; c++) buf[i + c] += (rgb[c] - buf[i + c]) * k;
  }

  _mark(k, x, y, dmg, dim = false) {
    const m = MARKS[k % MARKS.length];
    const ink = dmg ? DMG[dim ? 1 : 0] : MARK_HUES[k % MARK_HUES.length];
    this._rect(x - 1, y - 1, 7, 7, dmg ? DMG[3] : [28, 32, 44]);
    for (let r = 0; r < 5; r++) for (let c = 0; c < 5; c++) if (m[r][c] === '#') this._rect(x + c, y + r, 1, 1, ink);
  }

  // Water channel cut from the middle of a tile out to the edges named in `mask`.
  _groove(mask, dx, dy, wet, frame) {
    const [light, base, , dark] = this.bg[2];
    const fill = wet ? base : this.bg[5][2];
    const rim = wet ? dark : this.bg[5][3];
    const arms = [[6, 0, 4, 10], [6, 6, 10, 4], [6, 6, 4, 10], [0, 6, 10, 4]];
    for (let d = 0; d < 4; d++) {
      if (!(mask & (1 << d))) continue;
      const [x, y, w, h] = arms[d];
      if (d & 1) this._rect(dx + x, dy + y - 1, w, h + 2, rim);
      else this._rect(dx + x - 1, dy + y, w + 2, h, rim);
    }
    if (mask) this._rect(dx + 5, dy + 5, 6, 6, rim);
    for (let d = 0; d < 4; d++) {
      if (!(mask & (1 << d))) continue;
      const [x, y, w, h] = arms[d];
      this._rect(dx + x, dy + y, w, h, fill);
      if (wet) {
        const k = (frame * 3 + d * 2) % 8;
        this._rect(dx + 7 + DX[d] * k * 0.8 | 0, dy + 7 + DY[d] * k * 0.8 | 0, 2, 1, light);
      }
    }
  }

  _metatile(mt, dx, dy, frame) {
    const { vw, vh } = this.layout;
    for (let q = 0; q < 4; q++) {
      const { tile, pal } = this.base.metatile(mt, q);
      this.base._blitBgTile(this.img.data, vw, vh, tile, pal, dx + (q & 1) * 8, dy + (q >> 1) * 8, frame, 0);
    }
  }

  render(game, dt) {
    const run = game.hollow;
    const { room, state } = run;
    this._measure(room);
    const { scale, vw, vh, ox, oy } = this.layout;
    const dmg = game.palette === 'dmg';
    this._palettes(room, dmg);
    const base = this.base;
    const saved = [base.bgPal, base.objPal];
    base.bgPal = this.bg;
    base.objPal = this.obj;
    if (!dmg) this.obj[8] = base.wandererPalette(game, this.obj[0]);

    const buf = this.img.data;
    const t = run.time;
    const frame = Math.floor(t * 3.8) & 3;
    const deep = dmg ? DMG[3] : [16, 18, 28];
    for (let i = 0; i < buf.length; i += 4) {
      buf[i] = deep[0];
      buf[i + 1] = deep[1];
      buf[i + 2] = deep[2];
      buf[i + 3] = 255;
    }
    const at = (i) => [ox + (i % room.w) * 16, oy + Math.floor(i / room.w) * 16];
    const stone = this.bg[5];
    const solved = run.solved;
    const shown = run.anim?.slide ? this._slideState(run) : state;

    // A ring of light rolls outward from the Wanderer when a chamber opens.
    const px0 = state.p % room.w;
    const py0 = Math.floor(state.p / room.w);
    const glowing = (i) => {
      if (!solved || run.solvedT > 1.2) return 0;
      const d = Math.hypot((i % room.w) - px0, Math.floor(i / room.w) - py0);
      return Math.abs(d - run.solvedT * 15) < 1.3 ? 1 : 0;
    };

    const beams = room.kind === KIND.MIRRORS ? traceBeams(room, state) : null;
    const wet = room.kind === KIND.CHANNELS ? wetHubs(room, state) : null;
    const gone = room.kind === KIND.FOOTFALL && !solved ? new Set(state.v) : null;
    const isPit = (i) => i >= 0 && ((room.tiles[i] === T.PIT && !(solved && gone === null && room.kind === KIND.FOOTFALL))
      || (gone !== null && gone.has(i) && i !== state.p));
    const isWall = (i) => i < 0 || room.tiles[i] === T.WALL || room.tiles[i] === T.ROCK;

    // --- Ground -------------------------------------------------------------
    for (let i = 0; i < room.tiles.length; i++) {
      const tile = room.tiles[i];
      const [x, y] = at(i);
      const cx = i % room.w;
      const cy = Math.floor(i / room.w);
      const lift = glowing(i);
      const floor = ART.FLOOR[(cx * 3 + cy * 5) % 3];
      if (tile === T.WALL || (tile === T.ROCK && room.kind !== KIND.ICE)) {
        const below = neighbor(room, i, 2);
        const face = cy === 0 || (below >= 0 && !isWall(below) && tile === T.ROCK);
        this._art(face ? ART.WALL : ART.WALL_TOP, stone, x, y);
        continue;
      }
      if (tile === T.DOOR) {
        this._art(run.doorOpen ? ART.DOOR_OPEN : ART.DOOR_SHUT, run.doorOpen && Math.floor(t * 3) % 2 === 0 ? this.bg[6] : stone, x, y);
        continue;
      }
      if (tile === T.ENTRY) {
        this._art(ART.ENTRY, stone, x, y);
        continue;
      }
      if (room.kind === KIND.ICE) {
        this._art(tile === T.SNOW ? ART.SNOW : ART.ICE, this.bg[4], x, y);
        if (tile === T.ROCK) this._art(ART.BOULDER, this.obj[STONE_OBJ], x, y);
        continue;
      }
      if (isPit(i)) {
        if (room.kind === KIND.TWIN || room.data.sea) {
          this._metatile(MT.SEA, x, y, frame);
        } else {
          this._art(ART.PIT, stone, x, y);
          const up = neighbor(room, i, 0);
          if (up >= 0 && !isPit(up)) this._art(ART.PIT_LIP, stone, x, y);
        }
        continue;
      }
      if (tile === T.CELL) {
        this._art(ART.FADING, stone, x, y, { lift });
        continue;
      }
      if (tile === T.FADING || (tile === T.PIT && room.kind === KIND.FOOTFALL)) {
        this._art(ART.FADING, stone, x, y, { lift });
        continue;
      }
      if (tile === T.TIDE) {
        const high = !solved && tideHigh(room, state, i);
        this._metatile(high ? MT.SHALLOW : MT.SAND, x, y, frame);
        this._mark(room.data.tide[i].g, x + 5, y + 5, dmg, !high);
        continue;
      }
      if (tile === T.PILLAR) {
        this._metatile(MT.PILLAR, x, y, frame);
        continue;
      }
      if (tile === T.PEDESTAL) {
        this._metatile(MT.SHRINE_EMPTY, x, y, frame);
        if (!state.taken) this._art(ART.EMBER, this.bg[6].map((c, n) => (n === 1 ? this.obj[LIGHT_OBJ][2] : c)), x, y - 7 - (Math.floor(t * 2.5) & 1));
        continue;
      }
      if (tile === T.EMITTER) {
        const e = room.data.emitters.find((m) => m.i === i);
        this._art(ART.EMITTER, this.bg[6], x, y, { flipX: e.d === 3 });
        continue;
      }
      if (tile === T.SOURCE) {
        this._art(ART.SOURCE, this.bg[2], x, y);
        continue;
      }
      this._art(floor, stone, x, y, { lift });
      if (tile === T.PLATE) this._art(ART.PLATE, solved || state.p === i || state.b?.includes(i) ? this.bg[6] : stone, x, y);
      if (tile === T.TWIN_PLATE) this._art(ART.STAR_PLATE, solved || state.q === i ? this.bg[6] : stone, x, y);
    }

    // --- Floor inlays ---------------------------------------------------------
    if (room.kind === KIND.BRAZIERS) {
      for (const j of room.data.joins) {
        const [x, y] = at(j.i);
        if (j.v) this._rect(x + 7, y - 4, 2, 24, stone[2]);
        else this._rect(x - 4, y + 8, 24, 2, stone[2]);
      }
    }
    if (room.kind === KIND.CHANNELS) {
      for (const j of room.data.joins) {
        const [x, y] = at(j.i);
        const need = j.v ? [4, 1] : [2, 8];
        const aOpen = j.a < 0 || (state.m[j.a] & need[0]) !== 0;
        const bOpen = (state.m[j.b] & need[1]) !== 0;
        const isWet = (j.a < 0) || (aOpen && wet.has(j.a)) || (bOpen && wet.has(j.b));
        this._groove(j.v ? 5 : 10, x, y, isWet, frame);
      }
    }

    // --- Fixtures ---------------------------------------------------------------
    const flame = (x, y, k) => this._art(ART.FLAME[(Math.floor(t * 7) + k) & 1], this.obj[FIRE_OBJ], x, y);
    for (let i = 0; i < room.tiles.length; i++) {
      const tile = room.tiles[i];
      const [x, y] = at(i);
      if (tile === T.BRAZIER) {
        this._art(ART.BOWL, this.obj[STONE_OBJ], x, y);
        if (state.lit[room.data.fires.indexOf(i)]) flame(x, y - 1, i);
      } else if (tile === T.MIRROR) {
        const k = room.data.mirrors.indexOf(i);
        this._art(ART.MIRROR, this.bg[4], x, y, { flipX: state.o[k] === 1 });
      } else if (tile === T.BELL) {
        const k = room.data.bells.indexOf(i);
        const hot = run.flash[i] > 0;
        const [mid, dark] = BELL_HUES[k % BELL_HUES.length];
        const pal = dmg ? (hot ? DMG_OBP1 : DMG) : hot ? this.obj[LIGHT_OBJ] : [null, this.obj[STONE_OBJ][1], mid, dark];
        this._art(ART.BELL, dmg ? pal : [pal[1], pal[1], pal[2], pal[3]], x, y - (hot ? 2 : 0));
        if (dmg) this._mark(k, x + 6, y + 6, dmg);
      } else if (tile === T.ALTAR) {
        this._art(ART.ALTAR, this.bg[5], x, y);
      } else if (tile === T.HUB) {
        const k = room.data.hubs.indexOf(i);
        this._art(ART.HUB, stone, x, y);
        this._groove(state.m[k], x, y, wet.has(k), frame);
      } else if (tile === T.LEVER) {
        const mask = room.data.levers[i];
        this._art(ART.LEVER, this.obj[STONE_OBJ], x, y, { flipX: (state.w & mask) !== 0 });
        let n = 0;
        for (let g = 0; g < 3; g++) if (mask & (1 << g)) this._mark(g, x + (n++ ? 1 : 9), y + 9, dmg);
      }
    }
    if (room.kind === KIND.CHIMES) this._score(run, at(room.data.altar), dmg);

    // The newer arts each bring their own brushwork.
    const rules = RULES[room.kind];
    if (rules.paint) rules.paint(new Painter(this, run, dmg), room, state);

    if (beams) this._drawBeams(beams, at, t, dmg);
    for (let i = 0; i < room.tiles.length; i++) {
      if (room.tiles[i] !== T.CRYSTAL) continue;
      const [x, y] = at(i);
      this._art(ART.CRYSTAL, beams.lit.has(i) ? this.obj[LIGHT_OBJ].map((c, k) => (k ? c : this.obj[LIGHT_OBJ][1])) : this.bg[2], x, y);
    }
    if (beams) {
      const { mirrors, group } = room.data;
      mirrors.forEach((i, k) => {
        if (group.filter((g) => g === group[k]).length < 2) return;
        const [x, y] = at(i);
        const names = [...new Set(group.filter((g) => group.filter((o) => o === g).length > 1))];
        this._mark(names.indexOf(group[k]), x + 9, y + 9, dmg);
      });
    }
    if (room.kind === KIND.ICE) {
      room.data.embers.forEach((i, k) => {
        if (shown.m & (1 << k)) return;
        const [x, y] = at(i);
        this._art(ART.EMBER, this.bg[6].map((c, n) => (n === 1 ? this.obj[LIGHT_OBJ][2] : c)), x, y - (Math.floor(t * 3 + k) & 1));
      });
    }

    // --- Those who move ------------------------------------------------------------
    if (room.kind === KIND.STONES) {
      run.boxPoses().forEach((b, k) => {
        const seated = room.data.goals.includes(state.b[k]) && (!run.anim?.push || run.anim.push.index !== k);
        const x = ox + Math.round(b.x * 16);
        const y = oy + Math.round(b.y * 16);
        if (solved) this._rect(x + 4, y + 4, 8, 8, this.obj[LIGHT_OBJ][dmg ? 1 : 2]);
        else this._art(ART.BOULDER, seated ? this.bg[6] : this.obj[STONE_OBJ], x, y - 1);
      });
    }
    const pose = run.playerPose();
    const step = run.anim && !run.anim.slide ? (run.stepCount + (run.progress > 0.5 ? 1 : 0)) & 1 : 0;
    const tw = run.twinPose();
    if (tw && !(solved && run.solvedT > 0.8)) {
      this._figure(run.twinFacing ?? 0, step, 4, ox + Math.round(tw.x * 16), oy + Math.round(tw.y * 16) - 2);
    }
    const px = ox + Math.round(pose.x * 16);
    const py = oy + Math.round(pose.y * 16) - 2;
    const under = !solved && room.tiles[state.p] === T.CELL ? this._lift(px - 4, py - 8, 24, 26) : null;
    this._wearing(game, run, pose, px, py, step, dt);
    if (under) this._sheer(under);

    base.bgPal = saved[0];
    base.objPal = saved[1];
    this.fbCtx.putImageData(this.img, 0, 0);

    // --- Crisp overlays in screen space ------------------------------------------
    const ctx = base.ctx;
    ctx.save();
    ctx.scale(base.dpr, base.dpr);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(this.fb, 0, 0, vw, vh, 0, 0, vw * scale, vh * scale);
    const S = 16 * scale;
    const sx = (cx) => (ox + cx * 16) * scale;
    const sy = (cy) => (oy + cy * 16) * scale;
    const gold = dmg ? '#e0f8d0' : '#f8d068';

    if (this.aim && this.aim.cell >= 0) {
      const ax = this.aim.cell % room.w;
      const ay = Math.floor(this.aim.cell / room.w);
      if (this.aim.touch) {
        // A fingertip hides its own tile, so mark the whole row and column too.
        ctx.fillStyle = dmg ? 'rgba(224, 248, 208, 0.3)' : 'rgba(248, 208, 104, 0.26)';
        ctx.fillRect(sx(1), sy(ay), S * (room.w - 2), S);
        ctx.fillRect(sx(ax), sy(1), S, S * (room.h - 2));
      }
      this._brackets(ctx, sx(ax), sy(ay), S, gold, 3);
    }
    if (run.hint) {
      const hx = run.hint.cell % room.w;
      const hy = Math.floor(run.hint.cell / room.w);
      if (Math.floor(run.hint.t * 5) % 2 === 0) this._brackets(ctx, sx(hx), sy(hy), S, gold, 3);
      if (run.hint.dir !== undefined) this._arrow(ctx, sx(hx) + S / 2, sy(hy) + S / 2, run.hint.dir, S, gold, run.hint.t);
    }
    const act = run.action();
    if (act) {
      const ax = act.cell % room.w;
      const ay = Math.floor(act.cell / room.w);
      this._brackets(ctx, sx(ax), sy(ay), S, dmg ? '#e0f8d0' : '#fff6d8', 2);
      if (!run.anim) base.drawPrompt(ctx, act.icon, Math.round(sx(ax) + S / 2), Math.round(sy(ay) - 10 + Math.sin(t * 5.2) * 2.5), dmg);
    }

    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.t += dt;
      if (p.t >= p.max) {
        this.particles.splice(i, 1);
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      const a = 1 - p.t / p.max;
      ctx.fillStyle = dmg ? `rgba(224,248,208,${a.toFixed(2)})`
        : p.kind === 'dust' ? `rgba(226,218,204,${(a * 0.8).toFixed(2)})`
          : p.kind === 'water' ? `rgba(190,232,240,${a.toFixed(2)})`
            : p.kind === 'fire' ? `rgba(255,176,90,${a.toFixed(2)})` : `rgba(255,240,180,${a.toFixed(2)})`;
      const z = Math.max(2, Math.round(scale * 1.5));
      ctx.fillRect(Math.round(sx(p.x) - z / 2), Math.round(sy(p.y) - z / 2), z, z);
    }

    this._veil(ctx, run.darkness, base.width, base.height, sx(pose.x + 0.5), sy(pose.y + 0.5));
    ctx.restore();
  }

  // Stepped circle closing on the Wanderer, the way old cartridges changed rooms.
  _veil(ctx, k, w, h, x, y) {
    if (k <= 0) return;
    ctx.fillStyle = '#0a0d15';
    if (k >= 0.99) {
      ctx.fillRect(0, 0, w, h);
      return;
    }
    const max = Math.hypot(Math.max(x, w - x), Math.max(y, h - y));
    const r = Math.round(((1 - k) * max) / 12) * 12;
    ctx.beginPath();
    ctx.rect(0, 0, w, h);
    ctx.arc(x, y, Math.max(0, r), 0, Math.PI * 2, true);
    ctx.fill();
  }

  // While sliding, sparks vanish as they are passed rather than all at once.
  _slideState(run) {
    const { room, state, anim } = run;
    if (!anim.got.length) return state;
    const reached = anim.path.slice(0, 1 + Math.floor(run.progress * (anim.path.length - 1)));
    let m = state.m;
    for (const g of anim.got) if (!reached.includes(g)) m &= ~(1 << room.data.embers.indexOf(g));
    return { ...state, m };
  }

  _figure(facing, step, pal, x, y) {
    const { vw, vh } = this.layout;
    const spr = facing === 0 ? 8 + step * 4 : facing === 2 ? step * 4 : 16 + step * 4;
    this.base._blitSpr16x16(this.img.data, vw, vh, spr, pal, x, y, facing === 3, 0);
  }

  // On a tablet the Wanderer is drawn see-through, every other pixel, so the tile beneath stays legible.
  _lift(x, y, w, h) {
    const { vw, vh } = this.layout;
    const x0 = Math.max(0, x);
    const y0 = Math.max(0, y);
    const x1 = Math.min(vw, x + w);
    const y1 = Math.min(vh, y + h);
    const rows = [];
    for (let r = y0; r < y1; r++) rows.push(this.img.data.slice((r * vw + x0) * 4, (r * vw + x1) * 4));
    return { x0, y0, rows };
  }

  _sheer({ x0, y0, rows }) {
    const { vw } = this.layout;
    rows.forEach((row, r) => {
      for (let c = 0; c < row.length / 4; c++) {
        if ((r + c) & 1) continue;
        const i = ((y0 + r) * vw + x0 + c) * 4;
        for (let q = 0; q < 3; q++) this.img.data[i + q] = row[c * 4 + q];
      }
    });
  }

  // Everything chosen from the Field Book: footprints beneath, a friend behind, a mask in front.
  _wearing(game, run, pose, px, py, step, dt) {
    const { ox, oy } = this.layout;
    const { wear } = game.book;
    const put = (x, y, w, h, rgb) => this._rect(x, y, w, h, rgb);
    const tone = (k) => (game.palette === 'dmg' ? [DMG[1], DMG[2]] : FLAIR[k].rgb);
    const look = game.palette === 'dmg' ? { ink: DMG[3], light: DMG[0] } : {};
    if (this.walkRoom !== run.room) {
      this.walkRoom = run.room;
      this.prints = [];
      this.friend = { x: pose.x, y: pose.y };
    }
    const last = this.prints[this.prints.length - 1];
    if (wear.trail && (!last || Math.hypot(last.x - pose.x, last.y - pose.y) > 0.7)) this.prints.push({ x: pose.x, y: pose.y, t: run.time });
    this.prints = this.prints.filter((p) => run.time - p.t < 2.4).slice(-14);
    if (wear.trail) {
      const art = PRINTS[FLAIR[wear.trail].art];
      this.prints.forEach((p, i) => {
        const age = run.time - p.t;
        if (age < 0.12 || (age > 1.6 && (Math.floor(age * 10) & 1))) return;
        drawFlair(put, art, tone(wear.trail), ox + Math.round(p.x * 16) + (i & 1 ? 4 : 8), oy + Math.round(p.y * 16) + 10, look);
      });
    }
    if (wear.pal) {
      const f = this.friend;
      const [bx, by] = [pose.x - (DX[run.facing] || 1) * 0.8, pose.y - DY[run.facing] * 0.2];
      const k = Math.min(1, dt * 5);
      f.left = Math.abs(bx - f.x) > 0.02 ? bx < f.x : f.left;
      f.x += (bx - f.x) * k;
      f.y += (by - f.y) * k;
      const frames = PALS[FLAIR[wear.pal].art];
      drawFlair(put, frames[Math.floor(run.time * 3) % frames.length], tone(wear.pal), ox + Math.round(f.x * 16) + 4, oy + Math.round(f.y * 16) + 6, { ...look, flip: !f.left });
    }
    const body = () => this._figure(run.facing, step, 8, px, py);
    if (wear.mask) drawMask(put, wear.mask, game.palette === 'dmg' ? DMG_MASK : FLAIR[wear.mask].rgb, px, py, run.facing, look, body);
    else body();
  }

  _drawBeams({ segs }, at, t, dmg) {
    const core = dmg ? DMG[0] : [255, 250, 214];
    const halo = dmg ? DMG[1] : [250, 206, 104];
    for (const s of segs) {
      const [x, y] = at(s.i);
      const half = (d, near) => {
        // From the tile edge facing `d` to its middle
        const vertical = d === 0 || d === 2;
        const start = d === 0 || d === 3 ? 0 : 8;
        const wob = near && Math.floor(t * 8) % 2 ? 1 : 0;
        if (vertical) {
          this._rect(x + 6 - wob, y + start, 4 + wob * 2, 8, halo);
          this._rect(x + 7, y + start, 2, 8, core);
        } else {
          this._rect(x + start, y + 6 - wob, 8, 4 + wob * 2, halo);
          this._rect(x + start, y + 7, 8, 2, core);
        }
      };
      if (s.out < 0) continue;
      half((s.in + 2) & 3, false);
      half(s.out, false);
    }
  }

  // How much of the tune has been played back, as a row of little lamps over the altar.
  _score(run, [x, y], dmg) {
    const { seq, reverse } = run.room.data;
    const done = run.solved ? seq.length : run.state.k;
    const w = seq.length * 5 + 1;
    const left = x + 8 - (w >> 1);
    this._rect(left - 1, y - 7, w + 2, 7, dmg ? DMG[3] : [28, 32, 44]);
    for (let k = 0; k < seq.length; k++) {
      const slot = reverse ? seq.length - 1 - k : k;
      const on = k < done;
      this._rect(left + 1 + slot * 5, y - 5, 4, 3, on ? (dmg ? DMG[0] : [255, 214, 110]) : (dmg ? DMG[2] : [92, 98, 118]));
    }
  }

  _brackets(ctx, x, y, s, color, lw) {
    const k = Math.round(s * 0.28);
    ctx.fillStyle = color;
    for (const [cx, cy, ux, uy] of [[x, y, 1, 1], [x + s, y, -1, 1], [x, y + s, 1, -1], [x + s, y + s, -1, -1]]) {
      ctx.fillRect(ux > 0 ? cx : cx - k, uy > 0 ? cy : cy - lw, k, lw);
      ctx.fillRect(ux > 0 ? cx : cx - lw, uy > 0 ? cy : cy - k, lw, k);
    }
  }

  _arrow(ctx, x, y, dir, s, color, t) {
    const out = s * (0.85 + 0.12 * Math.sin(t * 9));
    const cx = x + DX[dir] * out;
    const cy = y + DY[dir] * out;
    const p = Math.max(2, Math.round(s / 12));
    for (const [grow, fill] of [[p, '#101520'], [0, color]]) {
      ctx.fillStyle = fill;
      for (let k = 0; k < 4; k++) {
        const half = (3 - k) * p + p / 2 + grow;
        const along = k * p - 2 * p;
        const ax = cx + DX[dir] * along;
        const ay = cy + DY[dir] * along;
        if (dir & 1) ctx.fillRect(Math.round(ax - p / 2 - grow), Math.round(ay - half), p + grow * 2, half * 2);
        else ctx.fillRect(Math.round(ax - half), Math.round(ay - p / 2 - grow), half * 2, p + grow * 2);
      }
    }
  }
}
