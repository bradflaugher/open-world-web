// 1:1 Game Boy / Game Boy Color pixel-art renderer for Open World (web port).
// Renders the exact original 2bpp BG tiles, autotiled water edges, 4-frame tile
// animations, 8x16 sprites (Wanderer with cloak, Watchers, birds, wisps, glow),
// 360-degree horizon band, and 4-phase CGB / 1989 DMG palettes at crisp integer scale.

import { isLost } from './screen.js';
import {
  MT, MAX_STARS, wrapCoord, wrapDelta, worldBearing,
} from './world.js';
import {
  BG_TILES, SPR_TILES, ANIM_FRAMES, ANIM_TILE,
  MT_TILES, MT_ATTR, EDGE_TILES,
  DMG_BGP, DMG_OBP0, DMG_OBP1,
  CGB_BG_PAL, CGB_OBJ_PAL,
} from './gb-assets.js';
import { ART, BAND_HOLLOW } from './hollow-assets.js';
import { DMG_MASK, HollowRenderer, drawMask } from './hollow-renderer.js';
import { FLAIR, PALS, PRINTS, drawFlair } from './flair.js';
import { ICONS } from './hollow-icons.js';

// Exact sprite tile indices from src/gb/assets.h
// Shortest way round the wrapping world, fractions and all.
const floatDelta = (from, to) => ((to - from + 98304) % 65536) - 32768;

const SPR = {
  PL_DOWN0: 0,
  PL_DOWN1: 4,
  PL_UP0: 8,
  PL_UP1: 12,
  PL_SIDE0: 16,
  PL_SIDE1: 20,
  PL_SIT: 24,
  PL_GLIDE: 32,
  BAND_BEACON: 48,
  BAND_BEACON_LIT: 50,
  BAND_HEART: 52,
  BAND_CAIRN: 54,
  GLOW0: 60,
  WATCHER: 64,
  BIRD0: 72,
  BIRD1: 74,
  WISP0: 92,
  WISP1: 94,
  BAND_WISP: 96,
  BIRD_SIT: 98,
  FIREFLY: 100,
};

const OPAL = {
  PLAYER: 0,
  WEATHER: 3,
  WATCHER: 4,
  BAND: 5,
  LIGHT: 6,
  GLOW: 7,
  WANDERER: 8, // the player's own copy of slot 0, so a dyed cloak leaves the birds alone
};

// Classic 1989 DMG Game Boy 4-shade green palette (0 lightest .. 3 darkest)
const DMG_SHADES = [
  [224, 248, 208],
  [136, 192, 112],
  [52, 104, 86],
  [8, 24, 32],
];

// Deterministic star positions on the 360-degree sky dome
const SKY_STARS = Array.from({ length: MAX_STARS }, (_, i) => ({
  angle: ((i * 2.399963229728653) % (Math.PI * 2)) - Math.PI,
  y: 2 + ((i * 7) % 10),
  phase: i * 1.7,
}));

function angleDiff(a, b) {
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

// Map dayTime in [0, 1) to Game Boy 4-phase blend (0=DAWN, 1=DAY, 2=DUSK, 3=NIGHT)
function phaseBlend(dayTime) {
  // Dawn ~0.06, Day ~0.20..0.56, Dusk ~0.68, Night ~0.82..0.98
  if (dayTime < 0.06) return { a: 3, b: 0, t: dayTime / 0.06 };
  if (dayTime < 0.18) return { a: 0, b: 1, t: (dayTime - 0.06) / 0.12 };
  if (dayTime < 0.56) return { a: 1, b: 1, t: 0 };
  if (dayTime < 0.68) return { a: 1, b: 2, t: (dayTime - 0.56) / 0.12 };
  if (dayTime < 0.80) return { a: 2, b: 3, t: (dayTime - 0.68) / 0.12 };
  return { a: 3, b: 3, t: 0 };
}

function decodeDmgPal(reg) {
  return [
    DMG_SHADES[reg & 3],
    DMG_SHADES[(reg >> 2) & 3],
    DMG_SHADES[(reg >> 4) & 3],
    DMG_SHADES[(reg >> 6) & 3],
  ];
}

// Map bg tile index -> animation index (0..8) or -1
const ANIM_BY_TILE = new Int8Array(256).fill(-1);
for (let i = 0; i < ANIM_TILE.length; i++) {
  ANIM_BY_TILE[ANIM_TILE[i]] = i;
}

// Corner neighbor offsets matching assets.h: TL(N,W,NW), TR(N,E,NE), BL(S,W,SW), BR(S,E,SE)
const CORNER_DIRS = [
  [[0, -1], [-1, 0], [-1, -1]],
  [[0, -1], [1, 0], [1, -1]],
  [[0, 1], [-1, 0], [-1, 1]],
  [[0, 1], [1, 0], [1, 1]],
];

export class Renderer {
  constructor(canvas) {
    this.adopt(canvas);
    this.horizonAngle = 0;
    this.scale = 3;
    this.vw = 320;
    this.vh = 200;
    this.horizonH = 24; // exact 24 GB pixels, just like the cartridge!
    this.bgPal = Array.from({ length: 8 }, () => [[0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0]]);
    this.hollow = new HollowRenderer(this);
    this.objPal = Array.from({ length: 9 }, () => [[0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0]]);
  }

  // Take up a canvas, with fresh framebuffers behind it. Call resize() next.
  adopt(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.fb = document.createElement('canvas'); // crisp native GB-resolution framebuffer
    this.fbCtx = this.fb.getContext('2d');
    this.imgData = null;
    this.hollow?.renew();
  }

  get lost() {
    return isLost(this.ctx) || isLost(this.fbCtx) || isLost(this.hollow.fbCtx);
  }

  resize(w, h, dpr) {
    this.width = w;
    this.height = h;
    this.dpr = Math.min(2, dpr || 1);
    this.canvas.width = Math.round(w * this.dpr);
    this.canvas.height = Math.round(h * this.dpr);

    // Choose an expansive, zoomed-out scale so the world feels vast on both phones and desktops,
    // while keeping scale * dpr an exact integer for razor-sharp, distortion-free pixel art.
    const minDim = Math.min(w, h);
    const targetScale = minDim < 600 ? 1.5 : minDim < 900 ? 2 : 2.5;
    this.scale = Math.max(1, Math.round(targetScale * this.dpr)) / this.dpr;
    this.vw = Math.ceil(w / this.scale);
    this.vh = Math.ceil(h / this.scale);
    this.horizonH = 24; // authentic 24px Game Boy horizon band

    this.fb.width = this.vw;
    this.fb.height = this.vh;
    this.imgData = this.fbCtx.createImageData(this.vw, this.vh);
  }

  screenToWorld(game, sx, sy) {
    const vy = sy / this.scale;
    if (vy <= this.horizonH) return null;
    const vx = sx / this.scale;
    const viewH = this.vh - this.horizonH;
    const cx = this.vw / 2;
    const cy = this.horizonH + viewH / 2;
    const wx = game.player.x + (vx - cx) / 16;
    const wy = game.player.y + (vy - cy) / 16;
    return { x: ((wx % 65536) + 65536) % 65536, y: ((wy % 65536) + 65536) % 65536 };
  }

  _computePalettes(game) {
    const { a, b, t } = phaseBlend(game.dayTime);
    const dmg = game.palette === 'dmg';

    if (dmg) {
      const p = t >= 0.5 ? b : a;
      const bg = decodeDmgPal(DMG_BGP[p]);
      const o0 = decodeDmgPal(DMG_OBP0[p]);
      const o1 = decodeDmgPal(DMG_OBP1[p]);
      for (let s = 0; s < 8; s++) {
        for (let c = 0; c < 4; c++) this.bgPal[s][c] = bg[c];
      }
      for (const s of [OPAL.PLAYER, OPAL.BAND]) {
        for (let c = 0; c < 4; c++) this.objPal[s][c] = o0[c];
      }
      for (const s of [OPAL.WEATHER, OPAL.WATCHER, OPAL.LIGHT, OPAL.GLOW]) {
        for (let c = 0; c < 4; c++) this.objPal[s][c] = o1[c];
      }
      this.objPal[OPAL.WANDERER] = this.objPal[OPAL.PLAYER];
      return;
    }

    for (let s = 0; s < 8; s++) {
      for (let c = 0; c < 4; c++) {
        const ca = CGB_BG_PAL[a][s][c];
        const cb = CGB_BG_PAL[b][s][c];
        this.bgPal[s][c] = [
          Math.round(lerp(ca[0], cb[0], t)),
          Math.round(lerp(ca[1], cb[1], t)),
          Math.round(lerp(ca[2], cb[2], t)),
        ];
        const oa = CGB_OBJ_PAL[a][s][c];
        const ob = CGB_OBJ_PAL[b][s][c];
        this.objPal[s][c] = [
          Math.round(lerp(oa[0], ob[0], t)),
          Math.round(lerp(oa[1], ob[1], t)),
          Math.round(lerp(oa[2], ob[2], t)),
        ];
      }
    }
    this.objPal[OPAL.WANDERER] = this.wandererPalette(game, this.objPal[OPAL.PLAYER], game.nightAmount);
  }

  _blitBgTile(buf, vw, vh, tileIdx, palSlot, dx, dy, animFrame, minY) {
    const anim = ANIM_BY_TILE[tileIdx];
    const src = anim >= 0 ? ANIM_FRAMES : BG_TILES;
    const base = anim >= 0 ? (anim * 4 + animFrame) * 16 : tileIdx * 16;
    const pal = this.bgPal[palSlot];

    for (let row = 0; row < 8; row++) {
      const py = dy + row;
      if (py < minY || py >= vh) continue;
      const lo = src[base + row * 2];
      const hi = src[base + row * 2 + 1];
      const rowOff = py * vw;
      for (let col = 0; col < 8; col++) {
        const px = dx + col;
        if (px < 0 || px >= vw) continue;
        const bit = 7 - col;
        const ci = (((hi >> bit) & 1) << 1) | ((lo >> bit) & 1);
        const rgb = pal[ci];
        const idx = (rowOff + px) * 4;
        buf[idx] = rgb[0];
        buf[idx + 1] = rgb[1];
        buf[idx + 2] = rgb[2];
        buf[idx + 3] = 255;
      }
    }
  }

  _blitSpr8x16(buf, vw, vh, tileIdx, opalSlot, dx, dy, flipX = false, flipY = false, minY = 0) {
    const pal = this.objPal[opalSlot];
    const base = tileIdx * 16;
    for (let row = 0; row < 16; row++) {
      const py = dy + row;
      if (py < minY || py >= vh) continue;
      const sr = flipY ? 15 - row : row;
      const lo = SPR_TILES[base + sr * 2];
      const hi = SPR_TILES[base + sr * 2 + 1];
      const rowOff = py * vw;
      for (let col = 0; col < 8; col++) {
        const px = dx + col;
        if (px < 0 || px >= vw) continue;
        const sc = flipX ? 7 - col : col;
        const bit = 7 - sc;
        const ci = (((hi >> bit) & 1) << 1) | ((lo >> bit) & 1);
        if (ci === 0) continue; // sprite index 0 is transparent
        const rgb = pal[ci];
        const idx = (rowOff + px) * 4;
        buf[idx] = rgb[0];
        buf[idx + 1] = rgb[1];
        buf[idx + 2] = rgb[2];
        buf[idx + 3] = 255;
      }
    }
  }

  _blitSpr16x16(buf, vw, vh, tileIdx, opalSlot, dx, dy, flipX = false, minY = 0) {
    if (flipX) {
      this._blitSpr8x16(buf, vw, vh, tileIdx + 2, opalSlot, dx, dy, true, false, minY);
      this._blitSpr8x16(buf, vw, vh, tileIdx, opalSlot, dx + 8, dy, true, false, minY);
    } else {
      this._blitSpr8x16(buf, vw, vh, tileIdx, opalSlot, dx, dy, false, false, minY);
      this._blitSpr8x16(buf, vw, vh, tileIdx + 2, opalSlot, dx + 8, dy, false, false, minY);
    }
  }

  _edgeTileFor(world, mt, tx, ty, q) {
    let cls = -1;
    let isOther = null;
    if (mt === MT.SEA || mt === MT.SEA_GLINT) {
      cls = 0;
      isOther = (m) => m !== MT.SEA && m !== MT.SEA_GLINT;
    } else if (mt === MT.SHALLOW) {
      cls = 1;
      isOther = (m) => m !== MT.SEA && m !== MT.SEA_GLINT && m !== MT.SHALLOW && m !== MT.STEPSTONE;
    } else {
      return MT_TILES[mt * 4 + q];
    }

    const dirs = CORNER_DIRS[q];
    const hOther = isOther(world.mtAt(tx + dirs[0][0], ty + dirs[0][1]));
    const vOther = isOther(world.mtAt(tx + dirs[1][0], ty + dirs[1][1]));
    if (hOther && vOther) return EDGE_TILES[(cls * 4 + q) * 4 + 2]; // OUTER
    if (hOther) return EDGE_TILES[(cls * 4 + q) * 4 + 0]; // H
    if (vOther) return EDGE_TILES[(cls * 4 + q) * 4 + 1]; // V
    const dOther = isOther(world.mtAt(tx + dirs[2][0], ty + dirs[2][1]));
    if (dOther) return EDGE_TILES[(cls * 4 + q) * 4 + 3]; // INNER
    return MT_TILES[mt * 4 + q];
  }

  // Little framed pixel-art prompt that bobs above whatever Act would use.
  drawPrompt(ctx, icon, ax, ay, dmg) {
    const bw = 20;
    const bh = 18;
    const bx = ax - 10;
    const by = ay - 10;
    // Outer dark pixel frame + hard drop shadow
    ctx.fillStyle = dmg ? '#081820' : '#101520';
    ctx.fillRect(bx - 2, by - 2, bw + 4, bh + 4);
    ctx.fillRect(ax - 2, by + bh + 2, 4, 2);
    // Inner parchment frame
    ctx.fillStyle = dmg ? '#e0f8d0' : '#f2ecd8';
    ctx.fillRect(bx, by, bw, bh);
    // Dark slate center
    ctx.fillStyle = dmg ? '#346856' : '#242c3b';
    ctx.fillRect(bx + 2, by + 2, bw - 4, bh - 4);
    // Crisp pixel glyph inside
    const p = 2;
    const gx = bx + 6;
    const gy = by + 4;
    if (icon === 'flame') {
      ctx.fillStyle = dmg ? '#88c070' : '#e07828';
      ctx.fillRect(gx + p, gy, p * 2, p * 4);
      ctx.fillRect(gx, gy + p, p * 4, p * 3);
      ctx.fillStyle = dmg ? '#e0f8d0' : '#f8d068';
      ctx.fillRect(gx + p, gy + p * 2, p * 2, p * 2);
    } else if (icon === 'stone') {
      ctx.fillStyle = dmg ? '#88c070' : '#98a6b8';
      ctx.fillRect(gx, gy + p * 2, p * 4, p * 2);
      ctx.fillStyle = dmg ? '#e0f8d0' : '#f2ecd8';
      ctx.fillRect(gx + p, gy + p, p * 2, p);
    } else if (icon === 'cloak') {
      ctx.fillStyle = dmg ? '#88c070' : '#6e84a3';
      ctx.fillRect(gx + p, gy, p * 2, p * 4);
      ctx.fillRect(gx, gy + p * 2, p * 4, p * 2);
      ctx.fillStyle = dmg ? '#e0f8d0' : '#f2ecd8';
      ctx.fillRect(gx + p, gy + p, p * 2, p);
    } else if (icon === 'door') {
      ctx.fillStyle = dmg ? '#e0f8d0' : '#f2ecd8';
      ctx.fillRect(gx, gy, p * 4, p * 5);
      ctx.fillStyle = dmg ? '#081820' : '#101520';
      ctx.fillRect(gx + p, gy + p, p * 2, p * 4);
    } else if (icon === 'bell') {
      ctx.fillStyle = dmg ? '#e0f8d0' : '#f8d068';
      ctx.fillRect(gx + p, gy, p * 2, p * 3);
      ctx.fillRect(gx, gy + p * 2, p * 4, p * 2);
      ctx.fillRect(gx + p * 1.5, gy + p * 4, p, p);
    } else if (icon === 'hook') {
      ctx.fillStyle = dmg ? '#e0f8d0' : '#cfd8e6';
      ICONS.hook.forEach((row, y) => [...row].forEach((c, x) => {
        if (c === '#') ctx.fillRect(gx - 1 + x, gy + 1 + y, 1, 1);
      }));
    } else if (icon === 'turn') {
      ctx.fillStyle = dmg ? '#e0f8d0' : '#9ccbe6';
      ctx.fillRect(gx, gy, p * 4, p);
      ctx.fillRect(gx, gy, p, p * 4);
      ctx.fillRect(gx, gy + p * 4, p * 4, p);
      ctx.fillRect(gx + p * 3, gy + p * 2, p, p * 2);
      ctx.fillRect(gx + p * 2, gy + p * 2, p * 3, p);
    } else {
      ctx.fillStyle = dmg ? '#e0f8d0' : '#f8d068';
      ctx.fillRect(gx + p, gy, p * 2, p * 4);
      ctx.fillRect(gx, gy + p, p * 4, p * 2);
    }
  }

  // Background tile and palette slot for one quarter of a cartridge metatile.
  metatile(mt, q) {
    return { tile: MT_TILES[mt * 4 + q], pal: MT_ATTR[mt * 4 + q] };
  }

  // The Wanderer's own colours: cloth dyed with a chosen sigil, softened as night falls.
  wandererPalette(game, plain, night = 0) {
    const dye = FLAIR[game.book.wear.cloak];
    if (!dye || game.palette === 'dmg') return plain;
    const soft = (c, to) => c.map((v, i) => Math.round(lerp(v, to[i], night * 0.45)));
    return [plain[0], plain[1], soft(dye.rgb[0], plain[2]), soft(dye.rgb[1], plain[3])];
  }

  // The Wanderer from the front, the side and behind, as dressed, for the Field Book.
  portrait(canvas, game) {
    const w = 72;
    const h = 24;
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    const img = ctx.createImageData(w, h);
    const put = (x, y, pw, ph, rgb) => {
      if (x < 0 || y < 0 || x >= w || y >= h) return;
      const i = (y * w + x) * 4;
      [img.data[i], img.data[i + 1], img.data[i + 2]] = rgb;
      img.data[i + 3] = 255;
    };
    const dmg = game.palette === 'dmg';
    const { wear } = game.book;
    const look = dmg ? { ink: [8, 24, 32], light: [224, 248, 208] } : {};
    [[SPR.PL_DOWN0, 2, 4], [SPR.PL_SIDE0, 1, 27], [SPR.PL_UP0, 0, 52]].forEach(([spr, facing, x]) => {
      const body = () => this._blitSpr16x16(img.data, w, h, spr, OPAL.WANDERER, x, 7, false, 0);
      if (wear.mask) drawMask(put, wear.mask, dmg ? DMG_MASK : FLAIR[wear.mask].rgb, x, 7, facing, look, body);
      else body();
    });
    ctx.putImageData(img, 0, 0);
  }

  // Footprints left behind and a companion trotting after. Purely for company.
  _followers(game, dt, put, cloth, look, toFbX, toFbY) {
    const { wear } = game.book;
    const p = game.player;
    const t = game.time;
    const far = (a) => Math.hypot(floatDelta(p.x, a.x), floatDelta(p.y, a.y));
    if (!this.prints || this.printsWorld !== game.world || (this.friend && far(this.friend) > 6)) {
      this.printsWorld = game.world;
      this.prints = [];
      this.friend = { x: p.x, y: p.y, left: false };
    }
    if (wear.trail && !game.glide) {
      const last = this.prints[this.prints.length - 1];
      if (!last || far(last) > 0.75) this.prints.push({ x: p.x, y: p.y, t });
    }
    this.prints = this.prints.filter((q) => t - q.t < 3).slice(-18);
    if (wear.trail) {
      const art = PRINTS[FLAIR[wear.trail].art];
      this.prints.forEach((q, i) => {
        const age = t - q.t;
        if (age < 0.12 || (age > 2 && (Math.floor(age * 10) & 1))) return;
        drawFlair(put, art, cloth(wear.trail), toFbX(q.x) + (i & 1 ? -4 : 1), toFbY(q.y) + 2, look);
      });
    }
    if (wear.pal) {
      const f = this.friend;
      // Behind when walking across, alongside when walking up or down, so it is never hidden.
      const across = Math.abs(p.fx) > Math.abs(p.fy);
      const dx = floatDelta(f.x, across ? p.x - p.fx * 0.95 : p.x - 0.95);
      const dy = floatDelta(f.y, across ? p.y - p.fy * 0.9 : p.y - p.fy * 0.2);
      const k = Math.min(1, dt * 4);
      if (Math.abs(dx) > 0.02) f.left = dx < 0;
      f.x = (f.x + dx * k + 65536) % 65536;
      f.y = (f.y + dy * k + 65536) % 65536;
      const frames = PALS[FLAIR[wear.pal].art];
      drawFlair(put, frames[Math.floor(t * 3) % frames.length], cloth(wear.pal), toFbX(f.x) - 4, toFbY(f.y) - 2, { ...look, flip: !f.left });
    }
  }

  // Doorways are original art rather than cartridge metatiles.
  _blitDoorway(buf, vw, vh, art, dx, dy, minY) {
    const pal = this.bgPal[5];
    const fire = this.objPal[OPAL.LIGHT];
    const lit = art === ART.HOLLOW_LIT;
    for (let y = 0; y < 16; y++) {
      const py = dy + y;
      if (py < minY || py >= vh) continue;
      for (let x = 0; x < 16; x++) {
        const px = dx + x;
        if (px < 0 || px >= vw) continue;
        const c = art[y * 16 + x];
        const rgb = c === 0 && lit ? fire[2] : pal[c];
        const i = (py * vw + px) * 4;
        buf[i] = rgb[0];
        buf[i + 1] = rgb[1];
        buf[i + 2] = rgb[2];
        buf[i + 3] = 255;
      }
    }
  }

  render(game, dt) {
    const ctx = this.ctx;
    if (!this.width || !this.height || !this.imgData) return;
    if (game.hollow) {
      this.hollow.render(game, dt);
      return;
    }

    const targetAng = Math.atan2(game.player.fx, -game.player.fy);
    this.horizonAngle += angleDiff(this.horizonAngle, targetAng) * Math.min(1, dt * 4.5);

    this._computePalettes(game);
    const buf = this.imgData.data;
    const vw = this.vw;
    const vh = this.vh;
    const hh = this.horizonH;
    const animFrame = Math.floor(game.time * 3.8) & 3;
    const t = game.time;

    // 1. Render world metatiles (exact 16x16 GB metatiles) below horizonH
    const camX = game.player.x;
    const camY = game.player.y;
    const cx = Math.floor(vw / 2);
    const cy = hh + Math.floor((vh - hh) / 2);
    const baseTx = Math.floor(camX);
    const baseTy = Math.floor(camY);
    const fracX = Math.round((camX - baseTx) * 16);
    const fracY = Math.round((camY - baseTy) * 16);

    const halfCols = Math.ceil(vw / 32) + 2;
    const halfRows = Math.ceil((vh - hh) / 32) + 2;

    for (let dy = -halfRows; dy <= halfRows; dy++) {
      for (let dx = -halfCols; dx <= halfCols; dx++) {
        const tx = wrapCoord(baseTx + dx);
        const ty = wrapCoord(baseTy + dy);
        const sx = cx + dx * 16 - fracX;
        const sy = cy + dy * 16 - fracY;
        const mt = game.world.mtAt(tx, ty);
        if (mt === MT.HOLLOW || mt === MT.HOLLOW_LIT) {
          this._blitDoorway(buf, vw, vh, mt === MT.HOLLOW ? ART.HOLLOW : ART.HOLLOW_LIT, sx, sy, hh);
          continue;
        }

        for (let q = 0; q < 4; q++) {
          const qx = sx + (q & 1) * 8;
          const qy = sy + (q >> 1) * 8;
          if (qx + 8 <= 0 || qx >= vw || qy + 8 <= hh || qy >= vh) continue;
          const tileIdx = this._edgeTileFor(game.world, mt, tx, ty, q);
          const palSlot = MT_ATTR[mt * 4 + q];
          this._blitBgTile(buf, vw, vh, tileIdx, palSlot, qx, qy, animFrame, hh);
        }
      }
    }

    const toFbX = (wx) => Math.round(cx + (wrapDelta(baseTx, Math.floor(wx)) + (wx - Math.floor(wx)) - (camX - baseTx)) * 16);
    const toFbY = (wy) => Math.round(cy + (wrapDelta(baseTy, Math.floor(wy)) + (wy - Math.floor(wy)) - (camY - baseTy)) * 16);

    // 2. Dithered 32x32 Game Boy Lantern Glow ring behind the wanderer at dusk/night!
    if (game.nightAmount > 0.25 || game.duskAmount > 0.45) {
      const gx = cx;
      const gy = cy;
      this._blitSpr8x16(buf, vw, vh, SPR.GLOW0, OPAL.GLOW, gx - 16, gy - 16, false, false, hh);
      this._blitSpr8x16(buf, vw, vh, SPR.GLOW0 + 2, OPAL.GLOW, gx - 8, gy - 16, false, false, hh);
      this._blitSpr8x16(buf, vw, vh, SPR.GLOW0 + 2, OPAL.GLOW, gx, gy - 16, true, false, hh);
      this._blitSpr8x16(buf, vw, vh, SPR.GLOW0, OPAL.GLOW, gx + 8, gy - 16, true, false, hh);
      this._blitSpr8x16(buf, vw, vh, SPR.GLOW0, OPAL.GLOW, gx - 16, gy, false, true, hh);
      this._blitSpr8x16(buf, vw, vh, SPR.GLOW0 + 2, OPAL.GLOW, gx - 8, gy, false, true, hh);
      this._blitSpr8x16(buf, vw, vh, SPR.GLOW0 + 2, OPAL.GLOW, gx, gy, true, true, hh);
      this._blitSpr8x16(buf, vw, vh, SPR.GLOW0, OPAL.GLOW, gx + 8, gy, true, true, hh);
    }

    // 3. Wisps (authentic 2-frame Game Boy wisp sprites)
    const wispFrame = (Math.floor(t * 4) & 1) ? SPR.WISP1 : SPR.WISP0;
    const baseCx = Math.floor(baseTx / 24);
    const baseCy = Math.floor(baseTy / 24);
    const chunkRadX = Math.ceil((vw / 32 + 2) / 24);
    const chunkRadY = Math.ceil(((vh - hh) / 32 + 2) / 24);
    for (let wcy = baseCy - chunkRadY; wcy <= baseCy + chunkRadY; wcy++) {
      for (let wcx = baseCx - chunkRadX; wcx <= baseCx + chunkRadX; wcx++) {
        const wisp = game.world.wispInChunk(wcx, wcy);
        if (!wisp) continue;
        const wx = toFbX(wisp.x + 0.5) - 4;
        const wy = toFbY(wisp.y + 0.5) - 10 + Math.round(Math.sin(t * 3.5 + wisp.x) * 2);
        this._blitSpr8x16(buf, vw, vh, wispFrame, OPAL.LIGHT, wx, wy, false, false, hh);
      }
    }

    // 4. Birds (exact Game Boy sitting & flapping bird sprites)
    for (const b of game.birds) {
      const bx = toFbX(b.x) - 4;
      const by = toFbY(b.y) - 10;
      const spr = b.flying ? ((Math.floor(b.flap) & 1) ? SPR.BIRD1 : SPR.BIRD0) : SPR.BIRD_SIT;
      this._blitSpr8x16(buf, vw, vh, spr, OPAL.PLAYER, bx, by, b.vx < 0, false, hh);
    }

    // 4b. The guide: the same bird, in gold, waiting to be followed
    if (game.guide) {
      const g = game.guide;
      const spr = g.flying ? ((Math.floor(g.flap) & 1) ? SPR.BIRD1 : SPR.BIRD0) : SPR.BIRD_SIT;
      const bob = g.flying ? 0 : (Math.floor(t * 3) & 1);
      this._blitSpr8x16(buf, vw, vh, spr, OPAL.LIGHT, toFbX(g.x) - 4, toFbY(g.y) - 10 - bob, g.vx < 0, false, hh);
    }

    // 5. Watchers (exact 16x32 Game Boy pale Watcher sprites)
    for (const wt of game.watchers) {
      const wx = toFbX(wt.x) - 8;
      const wy = toFbY(wt.y) - 24;
      this._blitSpr8x16(buf, vw, vh, SPR.WATCHER, OPAL.WATCHER, wx, wy, false, false, hh);
      this._blitSpr8x16(buf, vw, vh, SPR.WATCHER + 2, OPAL.WATCHER, wx + 8, wy, false, false, hh);
      this._blitSpr8x16(buf, vw, vh, SPR.WATCHER + 4, OPAL.WATCHER, wx, wy + 16, false, false, hh);
      this._blitSpr8x16(buf, vw, vh, SPR.WATCHER + 6, OPAL.WATCHER, wx + 8, wy + 16, false, false, hh);
    }

    // 6. The Wanderer (exact 16x16 Game Boy sprites with little cloak!)
    const p = game.player;
    let plSpr = SPR.PL_DOWN0;
    let plFlipX = false;
    const stepFrame = p.moving ? (Math.floor(p.anim) & 1) : 0;
    if (game.glide) {
      plSpr = SPR.PL_GLIDE;
      plFlipX = p.fx < -0.2;
    } else if (game.sitting) {
      plSpr = SPR.PL_SIT;
    } else if (Math.abs(p.fx) > Math.abs(p.fy) * 1.15) {
      plSpr = stepFrame ? SPR.PL_SIDE1 : SPR.PL_SIDE0;
      plFlipX = p.fx < 0;
    } else if (p.fy < 0) {
      plSpr = stepFrame ? SPR.PL_UP1 : SPR.PL_UP0;
    } else {
      plSpr = stepFrame ? SPR.PL_DOWN1 : SPR.PL_DOWN0;
    }
    const glideLift = game.glide ? -Math.round(Math.sin((game.glide.t / game.glide.dur) * Math.PI) * (5 + (game.glide.dist || 0))) : 0;
    const { wear } = game.book;
    const dmgNow = game.palette === 'dmg';
    const cloth = (k) => (dmgNow ? this.objPal[OPAL.PLAYER].slice(2) : FLAIR[k].rgb.map((c) => c.map((v, i) => lerp(v, this.objPal[OPAL.PLAYER][3][i], game.nightAmount * 0.45))));
    const put = (x, y, w, h, rgb) => {
      if (x < 0 || x >= vw || y < hh || y >= vh) return;
      const i = (y * vw + x) * 4;
      [buf[i], buf[i + 1], buf[i + 2]] = rgb;
    };
    const look = dmgNow ? { ink: this.objPal[OPAL.PLAYER][3], light: this.objPal[OPAL.PLAYER][1] } : {};
    this._followers(game, dt, put, cloth, look, toFbX, toFbY);
    const body = () => this._blitSpr16x16(buf, vw, vh, plSpr, OPAL.WANDERER, cx - 8, cy - 10 + glideLift, plFlipX, hh);
    if (wear.mask) {
      // Seated, the Wanderer looks out at the horizon with their back to us, a little lower.
      const across = Math.abs(p.fx) > Math.abs(p.fy) * 1.15;
      const facing = game.sitting ? 0 : across ? (p.fx < 0 ? 3 : 1) : p.fy < 0 ? 0 : 2;
      const dy = game.sitting ? 3 : 0;
      if (game.glide) body();
      else drawMask(put, wear.mask, dmgNow ? DMG_MASK : cloth(wear.mask), cx - 8, cy - 10 + dy, facing, look, body);
    } else {
      body();
    }

    // 7. Fireflies (exact Game Boy firefly sprite)
    for (const f of game.fireflies) {
      if (Math.sin(f.phase) < 0) continue;
      this._blitSpr8x16(buf, vw, vh, SPR.FIREFLY, OPAL.LIGHT, toFbX(f.x) - 4, toFbY(f.y) - 8, false, false, hh);
    }

    // 8. 360-degree Pixel-Art Horizon Band (top 24 GB pixels, PAL_SKY slot 7)
    const skyPal = this.bgPal[7];
    const skyCol = skyPal[1];
    const rimCol = skyPal[2];
    const landCol = skyPal[3];
    const lightCol = skyPal[0];
    const fov = Math.PI * 0.85;

    for (let x = 0; x < vw; x++) {
      const u = x / vw;
      const ang = this.horizonAngle + (u - 0.5) * fov;
      const ridgeH = Math.round(
        5
        + Math.sin(ang * 2.5 + game.world.seed * 0.1) * 3.2
        + Math.sin(ang * 5.7 + game.world.seed * 0.37) * 2.1
        + Math.cos(ang * 9.3) * 1.1,
      );
      const ridgeY = Math.max(8, Math.min(hh - 3, hh - Math.max(3, ridgeH)));
      for (let y = 0; y < hh; y++) {
        const rgb = y < ridgeY ? skyCol : (y === ridgeY ? rimCol : landCol);
        const idx = (y * vw + x) * 4;
        buf[idx] = rgb[0];
        buf[idx + 1] = rgb[1];
        buf[idx + 2] = rgb[2];
        buf[idx + 3] = 255;
      }
    }

    const projectBand = (bearing) => {
      const diff = angleDiff(this.horizonAngle, bearing);
      if (Math.abs(diff) > fov * 0.55) return null;
      return Math.round(vw * 0.5 + (diff / (fov * 0.5)) * (vw * 0.5));
    };

    // Collected permanent stars in the horizon sky (colour 0 = light)
    if (game.nightAmount > 0.15 || game.duskAmount > 0.35) {
      for (let i = 0; i < game.stars; i++) {
        const st = SKY_STARS[i];
        const sx = projectBand(st.angle);
        if (sx === null || sx < 1 || sx >= vw - 1) continue;
        if (Math.sin(t * 2.5 + st.phase) < -0.65) continue;
        const idx = (st.y * vw + sx) * 4;
        buf[idx] = lightCol[0];
        buf[idx + 1] = lightCol[1];
        buf[idx + 2] = lightCol[2];
        buf[idx + 3] = 255;
      }
    }

    // Horizon landmarks (exact Game Boy band sprites: wisp, cairn, 3 beacons, Heart)
    const wispNear = game.world.nearestWisp(baseTx, baseTy);
    if (wispNear && wispNear.dist > 5) {
      const bx = projectBand(worldBearing(baseTx, baseTy, wispNear.x, wispNear.y));
      if (bx !== null && (Math.floor(t * 3) & 1) === 0) {
        this._blitSpr8x16(buf, vw, vh, SPR.BAND_WISP, OPAL.LIGHT, bx - 4, hh - 10, false, false, 0);
      }
    }
    const cairnNear = game.world.nearestCairn(baseTx, baseTy);
    if (cairnNear && cairnNear.dist > 4) {
      const bx = projectBand(worldBearing(baseTx, baseTy, cairnNear.x, cairnNear.y));
      if (bx !== null) {
        this._blitSpr8x16(buf, vw, vh, SPR.BAND_CAIRN, OPAL.BAND, bx - 4, hh - 11, false, false, 0);
      }
    }
    // The nearest doorway still keeping its secret
    const door = game.world.nearestHollow(baseTx, baseTy, (h) => !game.world.clearedHollows.has(h.key), 2);
    if (door && door.dist > 6) {
      const bx = projectBand(worldBearing(baseTx, baseTy, door.x, door.y));
      if (bx !== null) {
        const ink = this.bgPal[7][3];
        const glow = (Math.floor(t * 2) & 1) ? this.objPal[OPAL.LIGHT][2] : this.objPal[OPAL.LIGHT][1];
        BAND_HOLLOW.forEach((row, y) => {
          for (let x = 0; x < 8; x++) {
            const px = bx - 4 + x;
            if (row[x] !== '#' || px < 0 || px >= vw) continue;
            const inner = y >= 4 && y <= 5 && (x === 3 || x === 4);
            const rgb = inner ? glow : ink;
            const o = ((hh - 10 + y) * vw + px) * 4;
            buf[o] = rgb[0];
            buf[o + 1] = rgb[1];
            buf[o + 2] = rgb[2];
          }
        });
      }
    }
    for (let i = 0; i < 3; i++) {
      const b = game.world.beacons[i];
      const bx = projectBand(worldBearing(baseTx, baseTy, b.x, b.y));
      if (bx === null) continue;
      const lit = game.beaconsLit[i];
      this._blitSpr8x16(buf, vw, vh, lit ? SPR.BAND_BEACON_LIT : SPR.BAND_BEACON, lit ? OPAL.LIGHT : OPAL.BAND, bx - 4, hh - 16, false, false, 0);
    }
    if (game.allBeaconsLit) {
      const hx = projectBand(worldBearing(baseTx, baseTy, game.world.heart.x, game.world.heart.y));
      if (hx !== null) {
        this._blitSpr8x16(buf, vw, vh, SPR.BAND_HEART, OPAL.LIGHT, hx - 4, hh - 16, false, false, 0);
      }
    }

    // Flush native pixel-art framebuffer to display canvas with ZERO blur!
    this.fbCtx.putImageData(this.imgData, 0, 0);

    ctx.save();
    ctx.scale(this.dpr, this.dpr);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(this.fb, 0, 0, this.vw, this.vh, 0, 0, this.vw * this.scale, this.vh * this.scale);

    // Subtle crisp overlays in screen space (tap target, particles, weather, bobbing prompt, transition)
    const S = 16 * this.scale;
    const toScreenX = (wx) => toFbX(wx) * this.scale;
    const toScreenY = (wy) => toFbY(wy) * this.scale;

    if (game.walkTarget) {
      const tx = toScreenX(game.walkTarget.x);
      const ty = toScreenY(game.walkTarget.y);
      const pulse = 0.65 + 0.35 * Math.sin(t * 7);
      ctx.strokeStyle = `rgba(255, 248, 210, ${(0.75 * pulse).toFixed(3)})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(tx, ty, 6 + pulse * 4, 0, Math.PI * 2);
      ctx.stroke();
    }

    for (const pt of game.particles) {
      const a = Math.max(0, 1 - pt.life / pt.maxLife);
      const px = toScreenX(pt.x);
      const py = toScreenY(pt.y);
      ctx.fillStyle = pt.kind === 'fire' || pt.kind === 'beacon'
        ? `rgba(255, ${Math.round(180 + a * 70)}, 110, ${a.toFixed(3)})`
        : pt.kind === 'star'
          ? `rgba(255, 250, 204, ${a.toFixed(3)})`
          : `rgba(235, 244, 250, ${(a * 0.75).toFixed(3)})`;
      const sz = Math.max(2, Math.round(pt.size * 1.4));
      ctx.fillRect(Math.round(px - sz / 2), Math.round(py - sz / 2), sz, sz);
    }

    // Bobbing pixel-art context prompt above interactable target (matches GBC/DMG style)
    const act = game.getContextAction();
    if (act && act.kind !== 'build-cairn' && !act.free) {
      const dmg = game.palette === 'dmg';
      const ax = Math.round(toScreenX(act.x + 0.5));
      const ay = Math.round(toScreenY(act.y) - 10 + Math.round(Math.sin(t * 5.2) * 2.5));
      this.drawPrompt(ctx, act.icon, ax, ay, dmg);
    }

    // Weather (crisp pixel rain / snow / light fog)
    const weather = game.currentWeather();
    const viewTop = hh * this.scale;
    const viewH = this.height - viewTop;
    if (weather === 'rain') {
      ctx.strokeStyle = 'rgba(220, 236, 250, 0.42)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      for (let i = 0; i < 38; i++) {
        const rx = ((i * 97 + t * 220) % (this.width + 60)) - 30;
        const ry = viewTop + ((i * 131 + t * 500) % viewH);
        ctx.moveTo(rx, ry);
        ctx.lineTo(rx - 4, ry + 12);
      }
      ctx.stroke();
    } else if (weather === 'snow') {
      ctx.fillStyle = 'rgba(250, 252, 255, 0.78)';
      for (let i = 0; i < 40; i++) {
        const rx = ((i * 89 + Math.sin(t + i) * 20 + t * 24) % this.width + this.width) % this.width;
        const ry = viewTop + ((i * 113 + t * 60) % viewH);
        ctx.fillRect(Math.round(rx), Math.round(ry), 3, 3);
      }
    } else if (weather === 'fog') {
      ctx.fillStyle = 'rgba(218, 224, 230, 0.18)';
      ctx.fillRect(0, viewTop, this.width, viewH);
    }

    // Transition veil (Heart rebirth or Wake at last fire)
    if (game.transition) {
      const prog = game.transition.t / game.transition.dur;
      const alpha = prog < 0.55 ? prog / 0.55 : Math.max(0, 1 - (prog - 0.55) / 0.45);
      ctx.fillStyle = `rgba(255, 250, 236, ${alpha.toFixed(3)})`;
      ctx.fillRect(0, 0, this.width, this.height);
    }

    if (game.veil > 0) this.hollow._veil(ctx, game.emergeDarkness, this.width, this.height, (cx * this.scale), (cy * this.scale));

    // Subtle tile size export for any caller
    this.tileSize = S;
    ctx.restore();
  }

  renderMap(mapCanvas, game) {
    const ctx = mapCanvas.getContext('2d');
    const size = mapCanvas.width;
    ctx.fillStyle = '#ece4d0';
    ctx.fillRect(0, 0, size, size);

    ctx.fillStyle = 'rgba(60, 56, 48, 0.22)';
    for (let y = 12; y < size; y += 14) {
      for (let x = 12; x < size; x += 14) ctx.fillRect(x, y, 2, 2);
    }

    const scale = size / 130;
    const px = game.player.x;
    const py = game.player.y;
    const toMap = (wx, wy) => [
      size / 2 + wrapDelta(Math.floor(px), Math.floor(wx)) * scale,
      size / 2 + wrapDelta(Math.floor(py), Math.floor(wy)) * scale,
    ];

    ctx.fillStyle = 'rgba(116, 128, 92, 0.65)';
    for (const key of game.visited) {
      const [vx, vy] = key.split(',').map(Number);
      const [mx, my] = toMap(vx * 2, vy * 2);
      if (mx >= 0 && mx <= size && my >= 0 && my <= size) ctx.fillRect(Math.round(mx - 2), Math.round(my - 2), 5, 5);
    }

    const drawDottedRoad = (target, color) => {
      const [ax, ay] = toMap(game.world.start.x, game.world.start.y);
      const [bx, by] = toMap(target.x, target.y);
      ctx.save();
      ctx.strokeStyle = color;
      ctx.lineWidth = 2;
      ctx.setLineDash([3, 5]);
      ctx.beginPath();
      ctx.moveTo(ax, ay);
      ctx.lineTo(bx, by);
      ctx.stroke();
      ctx.restore();
    };
    for (let i = 0; i < 3; i++) if (game.beaconsLit[i]) drawDottedRoad(game.world.beacons[i], '#242c3d');
    if (game.allBeaconsLit) drawDottedRoad(game.world.heart, '#c56b26');

    ctx.fillStyle = '#5a5f6c';
    for (const c of game.world.cairns) {
      const [cx, cy] = toMap(c.x, c.y);
      if (cx >= 4 && cx <= size - 4 && cy >= 4 && cy <= size - 4) ctx.fillRect(Math.round(cx - 2), Math.round(cy - 2), 5, 5);
    }

    // Doorways noticed so far: filled once their keepsake is found
    for (const key of game.foundHollows) {
      const h = game.world.hollowByKey(key);
      if (!h) continue;
      const [hx, hy] = toMap(h.x, h.y).map(Math.round);
      if (hx < 6 || hx > size - 6 || hy < 6 || hy > size - 6) continue;
      const cleared = game.world.clearedHollows.has(key);
      ctx.fillStyle = '#242c3d';
      ctx.fillRect(hx - 5, hy - 5, 10, 11);
      ctx.fillStyle = cleared ? '#ffb648' : '#ece4d0';
      ctx.fillRect(hx - 2, hy - 2, 4, 8);
    }

    const pin = (wx, wy, color, lit, isHeart = false) => {
      let [mx, my] = toMap(wx, wy);
      mx = Math.max(12, Math.min(size - 12, mx));
      my = Math.max(12, Math.min(size - 12, my));
      ctx.fillStyle = color;
      if (isHeart) {
        ctx.beginPath();
        ctx.moveTo(mx, my - 7);
        ctx.lineTo(mx + 6, my);
        ctx.lineTo(mx, my + 7);
        ctx.lineTo(mx - 6, my);
        ctx.closePath();
        ctx.fill();
      } else {
        ctx.fillRect(Math.round(mx - 3), Math.round(my - 6), 6, 12);
        ctx.fillRect(Math.round(mx - 5), Math.round(my - 6), 10, 3);
        if (lit) {
          ctx.fillStyle = '#ff9838';
          ctx.beginPath();
          ctx.arc(mx, my - 8, 3.5, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    };

    for (let i = 0; i < 3; i++) {
      const b = game.world.beacons[i];
      pin(b.x, b.y, game.beaconsLit[i] ? '#c86a20' : '#242c3d', game.beaconsLit[i], false);
    }
    if (game.allBeaconsLit) pin(game.world.heart.x, game.world.heart.y, '#d97a22', true, true);

    ctx.fillStyle = '#1b2230';
    ctx.fillRect(Math.round(size / 2 - 4), Math.round(size / 2 - 4), 8, 8);
    ctx.strokeStyle = '#fff8dc';
    ctx.lineWidth = 2;
    ctx.strokeRect(Math.round(size / 2 - 4), Math.round(size / 2 - 4), 8, 8);
  }
}
