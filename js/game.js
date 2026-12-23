// Core simulation for Open World (web port).
// Pure ES module (no DOM dependency) so all mechanics are testable in Node.

import {
  World, MT, MTF, BIOME, ITEM, MAX_STARS, MAX_OLD_CAIRNS,
  wrapCoord, wrapDelta, worldDist, worldBearing,
} from './world.js';
import { HollowRun, describeHollow, describeDaily } from './hollows.js';
import { createBook, addRelic, addPlace, finishDaily, localDate } from './book.js';
import { placeName } from './names.js';
import { KIND, KINDS } from './rooms.js';

export const DAY_DURATION_SEC = 480; // 8-minute day/night cycle
export const WALK_SPEED = 4.2; // tiles/sec
export const RUN_SPEED = 7.0; // tiles/sec
export const GLIDE_SPEED = 11.5; // tiles/sec
export const PLAYER_RADIUS = 0.28; // generous kid-friendly collision radius

export const HOLLOW_NOTICE = 7.5; // tiles at which a doorway is noticed and marked on the map
const EMERGE_TIME = 0.35;

// Which biome's music a chamber borrows.
const KIND_MOOD = {
  [KIND.STONES]: BIOME.ROCK,
  [KIND.ICE]: BIOME.TUNDRA,
  [KIND.MIRRORS]: BIOME.DESERT,
  [KIND.BRAZIERS]: BIOME.ASH,
  [KIND.FOOTFALL]: BIOME.MEADOW,
  [KIND.CHIMES]: BIOME.RUINS,
  [KIND.CHANNELS]: BIOME.SHORE,
  [KIND.TWIN]: BIOME.FOREST,
  [KIND.TIDES]: BIOME.SHORE,
};

const COMPASS = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];

export class Game {
  constructor(saved = null) {
    this.events = []; // transient events consumed by renderer/audio each frame
    this.particles = [];
    this.birds = [];
    this.fireflies = [];
    this.watchers = [];
    this.footprints = [];
    this.walkTarget = null; // optional tap-to-walk { x, y }
    this.glide = null; // active glide { sx, sy, ex, ey, t, dur }
    this.glideBuffer = 0; // input buffer so pressing/holding Act near landing chains glides
    this.actCooldown = 0; // brief cooldown for continuous run-and-place rocks/brambles
    this.transition = null; // { kind: 'wake' | 'heart', t, dur, swapped }
    this.idleSec = 0;
    this.sitting = false;
    this.stepAccum = 0;
    this.dayCount = 0;
    this.time = 0;
    this.palette = 'color'; // 'color' | 'dmg'
    this.hollow = null; // the HollowRun being explored, if any
    this.book = createBook(saved?.book); // keepsakes and sigils, kept across every world

    if (saved) {
      this._loadState(saved);
    } else {
      this._startFreshWorld((Math.floor(Math.random() * 65535) + 1) & 0xffff, 3, [], 1);
    }
  }

  _startFreshWorld(seed, stars, oldCairns, worldNumber) {
    this.world = new World(seed, oldCairns);
    this.worldNumber = worldNumber;
    this.stars = Math.min(MAX_STARS, Math.max(3, stars));
    this.player = {
      x: this.world.start.x + 0.5,
      y: this.world.start.y + 1.5,
      fx: 0,
      fy: -1, // facing north toward the cold fire & horizon
      moving: false,
      running: false,
      anim: 0,
    };
    this.lastFire = { x: this.world.start.x + 0.5, y: this.world.start.y + 1.5 };
    this.items = [true, false, false]; // [Lantern, Stones, Cloak]
    this.selectedItem = ITEM.LANTERN;
    this.beaconsLit = [false, false, false];
    this.shrinesClaimed = [false, false];
    this.warmth = 4.0;
    this.dayTime = 0.22; // bright morning
    this.visited = new Set();
    this.visited.add(`${Math.floor(this.player.x) >> 1},${Math.floor(this.player.y) >> 1}`);
    this.walkTarget = null;
    this.glide = null;
    this.sitting = false;
    this.idleSec = 0;
    this.birds = [];
    this.fireflies = [];
    this.watchers = [];
    this.footprints = [];
    this.hollow = null;
    this.hollowProgress = {}; // hollow key -> chambers already opened
    this.foundHollows = new Set(); // doorways noticed in this world
    this.regions = new Set(); // named places already walked in this world
    this.ringsLit = new Set();
    this.guide = null; // a golden bird that knows the way to a hollow
    this.guideWait = 25;
    this.regionT = 0;
    this.regionKey = '';
    this.veil = 0;
  }

  _loadState(s) {
    const oldCairns = Array.isArray(s.oldCairns) ? s.oldCairns.slice(0, MAX_OLD_CAIRNS) : [];
    const seed = typeof s.seed === 'number' ? (s.seed & 0xffff) : 1;
    this._startFreshWorld(seed, typeof s.stars === 'number' ? s.stars : 3, oldCairns, s.worldNumber || 1);
    if (Array.isArray(s.mods)) {
      for (const [x, y, mt] of s.mods) {
        if (typeof x === 'number' && typeof y === 'number' && typeof mt === 'number') {
          this.world.setMod(x, y, mt);
        }
      }
    }
    if (Array.isArray(s.cairns)) {
      this.world.cairns = s.cairns.filter((c) => c && typeof c.x === 'number' && typeof c.y === 'number');
    }
    if (Array.isArray(s.collectedWisps)) {
      this.world.collectedWisps = new Set(s.collectedWisps.filter((k) => typeof k === 'string'));
    }
    if (s.player && typeof s.player.x === 'number' && typeof s.player.y === 'number') {
      this.player.x = s.player.x;
      this.player.y = s.player.y;
      if (typeof s.player.fx === 'number') this.player.fx = s.player.fx;
      if (typeof s.player.fy === 'number') this.player.fy = s.player.fy;
    }
    if (s.lastFire && typeof s.lastFire.x === 'number' && typeof s.lastFire.y === 'number') {
      this.lastFire = { x: s.lastFire.x, y: s.lastFire.y };
    }
    if (Array.isArray(s.items) && s.items.length === 3) {
      this.items = [true, Boolean(s.items[1]), Boolean(s.items[2])];
    }
    if (typeof s.selectedItem === 'number' && this.items[s.selectedItem]) {
      this.selectedItem = s.selectedItem;
    }
    if (Array.isArray(s.beaconsLit) && s.beaconsLit.length === 3) {
      this.beaconsLit = s.beaconsLit.map(Boolean);
    }
    if (Array.isArray(s.shrinesClaimed) && s.shrinesClaimed.length === 2) {
      this.shrinesClaimed = s.shrinesClaimed.map(Boolean);
    }
    if (typeof s.warmth === 'number') this.warmth = Math.max(0.5, Math.min(4, s.warmth));
    if (typeof s.dayTime === 'number') this.dayTime = ((s.dayTime % 1) + 1) % 1;
    if (Array.isArray(s.visited)) {
      this.visited = new Set(s.visited.slice(-3000).filter((k) => typeof k === 'string'));
    }
    if (s.palette === 'dmg' || s.palette === 'color') this.palette = s.palette;
    const strings = (v) => (Array.isArray(v) ? v.filter((k) => typeof k === 'string') : []);
    this.world.clearedHollows = new Set(strings(s.clearedHollows));
    this.world._cache.clear();
    this.foundHollows = new Set(strings(s.foundHollows));
    this.regions = new Set(strings(s.regions));
    this.ringsLit = new Set(strings(s.ringsLit));
    if (s.hollowProgress && typeof s.hollowProgress === 'object') {
      for (const [k, v] of Object.entries(s.hollowProgress)) {
        if (Number.isInteger(v) && v > 0) this.hollowProgress[k] = v;
      }
    }
  }

  serialize() {
    const mods = [];
    for (const [k, mt] of this.world.mods) {
      const [x, y] = k.split(',').map(Number);
      mods.push([x, y, mt]);
    }
    return {
      v: 1,
      seed: this.world.seed,
      worldNumber: this.worldNumber,
      stars: this.stars,
      oldCairns: this.world.oldCairns,
      mods,
      cairns: this.world.cairns,
      collectedWisps: [...this.world.collectedWisps],
      player: { x: this.player.x, y: this.player.y, fx: this.player.fx, fy: this.player.fy },
      lastFire: this.lastFire,
      items: this.items,
      selectedItem: this.selectedItem,
      beaconsLit: this.beaconsLit,
      shrinesClaimed: this.shrinesClaimed,
      warmth: this.warmth,
      dayTime: this.dayTime,
      visited: [...this.visited].slice(-3000),
      palette: this.palette,
      clearedHollows: [...this.world.clearedHollows],
      foundHollows: [...this.foundHollows],
      regions: [...this.regions],
      ringsLit: [...this.ringsLit],
      hollowProgress: this.hollowProgress,
      book: this.book,
    };
  }

  newWorld(seed = ((Math.floor(Math.random() * 65535) + 1) & 0xffff), carryLegacy = false) {
    const newCairns = carryLegacy
      ? this.world.cairns.map((c) => ({
        dx: Math.max(-120, Math.min(120, wrapDelta(this.world.start.x, c.x))),
        dy: Math.max(-120, Math.min(120, wrapDelta(this.world.start.y, c.y))),
      }))
      : [];
    const oldCairns = carryLegacy
      ? [...this.world.oldCairns, ...newCairns].slice(-MAX_OLD_CAIRNS)
      : [];
    const nextStars = carryLegacy ? this.stars : 3;
    const nextNum = carryLegacy ? this.worldNumber + 1 : 1;
    this._startFreshWorld(seed, nextStars, oldCairns, nextNum);
    this.emit('world-reset', { seed, worldNumber: nextNum });
  }

  emit(type, payload = {}) {
    this.events.push({ type, ...payload });
  }

  drainEvents() {
    const out = this.events;
    this.events = [];
    return out;
  }

  get allBeaconsLit() {
    return this.beaconsLit[0] && this.beaconsLit[1] && this.beaconsLit[2];
  }

  get litBeaconCount() {
    return (this.beaconsLit[0] ? 1 : 0) + (this.beaconsLit[1] ? 1 : 0) + (this.beaconsLit[2] ? 1 : 0);
  }

  get nightAmount() {
    // 0 during bright day, 1 at deep night, smooth transitions at dawn & dusk.
    const t = this.dayTime;
    if (t >= 0.16 && t <= 0.58) return 0;
    if (t >= 0.76 || t <= 0.04) return 1;
    if (t > 0.58 && t < 0.76) return (t - 0.58) / 0.18;
    return 1 - (t - 0.04) / 0.12;
  }

  get duskAmount() {
    const t = this.dayTime;
    if (t > 0.55 && t < 0.78) return Math.sin(((t - 0.55) / 0.23) * Math.PI);
    if (t > 0.02 && t < 0.18) return Math.sin(((t - 0.02) / 0.16) * Math.PI) * 0.85;
    return 0;
  }

  currentBiome() {
    if (this.hollow) return KIND_MOOD[this.hollow.kind] ?? BIOME.RUINS;
    return this.world.biomeAt(Math.floor(this.player.x), Math.floor(this.player.y));
  }

  currentWeather() {
    const b = this.currentBiome();
    const wx = Math.floor(this.player.x) >> 5;
    const wy = Math.floor(this.player.y) >> 5;
    const h = ((wx * 73 + wy * 151 + this.dayCount * 37 + this.world.seed) & 255);
    if (b === BIOME.TUNDRA) return h < 140 ? 'snow' : 'clear';
    if (b === BIOME.DESERT) return 'clear';
    if (b === BIOME.ASH) return h < 120 ? 'fog' : 'clear';
    if (h < 42) return 'rain';
    if (h < 68) return 'fog';
    return 'clear';
  }

  isSolid(tx, ty) {
    return (this.world.flagsAt(tx, ty) & MTF.SOLID) !== 0;
  }

  isNearWarmth(px = this.player.x, py = this.player.y) {
    const cx = Math.floor(px);
    const cy = Math.floor(py);
    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -2; dx <= 2; dx++) {
        if (this.world.flagsAt(cx + dx, cy + dy) & MTF.WARM) return true;
      }
    }
    return false;
  }

  isHidden() {
    return (this.world.flagsAt(Math.floor(this.player.x), Math.floor(this.player.y)) & MTF.HIDE) !== 0;
  }

  cycleItem(dir = 1) {
    const owned = [0, 1, 2].filter((i) => this.items[i]);
    if (owned.length <= 1) return this.selectedItem;
    const idx = owned.indexOf(this.selectedItem);
    const step = dir < 0 ? -1 : 1;
    this.selectedItem = owned[(idx + step + owned.length) % owned.length];
    this.emit('item-switch', { item: this.selectedItem });
    return this.selectedItem;
  }

  selectItem(item) {
    if (this.items[item]) {
      this.selectedItem = item;
      this.emit('item-switch', { item });
    }
  }

  // Finds where a cloak jump lands. With `free` (Cloak selected) the Wanderer can jump at any
  // time and over anything, trees included: only the landing cell has to be open. Without it
  // (Cloak carried but not selected) Act only glides over water, crags, and thorns ahead.
  _findGlideLanding(fx, fy, free = false) {
    // Facing unit step (8-way), plus fallback to cardinal axes if diagonal is blocked.
    const dirs = [[Math.round(fx), Math.round(fy)]];
    if (dirs[0][0] !== 0 && dirs[0][1] !== 0) {
      dirs.push([dirs[0][0], 0], [0, dirs[0][1]]);
    }
    const px = Math.floor(this.player.x);
    const py = Math.floor(this.player.y);

    for (const [dx, dy] of dirs) {
      if (dx === 0 && dy === 0) continue;
      const t1x = wrapCoord(px + dx);
      const t1y = wrapCoord(py + dy);
      if (!free && !(this.world.flagsAt(t1x, t1y) & MTF.GLIDE)) continue;
      // Try 3 cells, then 2, then 4 (faithful to the Game Boy cloak!).
      for (const dist of [3, 2, 4]) {
        const lx = wrapCoord(px + dx * dist);
        const ly = wrapCoord(py + dy * dist);
        if (this.isSolid(lx, ly)) continue;
        // Make sure intermediate cells are glideable or open
        let clear = true;
        for (let s = 1; s < dist && !free; s++) {
          const ix = wrapCoord(px + dx * s);
          const iy = wrapCoord(py + dy * s);
          const f = this.world.flagsAt(ix, iy);
          if ((f & MTF.SOLID) && !(f & MTF.GLIDE)) {
            clear = false;
            break;
          }
        }
        if (clear) return { x: lx, y: ly, dx, dy, dist };
      }
    }
    if (!free) return null;
    // Nowhere to land further out: take a short hop forward, or failing that hop on the spot.
    for (const [dx, dy] of dirs) {
      if (dx === 0 && dy === 0) continue;
      const lx = wrapCoord(px + dx);
      const ly = wrapCoord(py + dy);
      if (!this.isSolid(lx, ly)) return { x: lx, y: ly, dx, dy, dist: 1 };
    }
    return { x: wrapCoord(px), y: wrapCoord(py), dx: 0, dy: 0, dist: 0 };
  }

  // Kid-friendly smart context resolver: inspects the tile in front of the player
  // (plus immediate neighbors for forgiving touch targeting) and returns the best action.
  getContextAction() {
    if (this.hollow) return this.hollow.action();
    if (this.glide || this.transition) return null;
    const px = Math.floor(this.player.x);
    const py = Math.floor(this.player.y);
    const fx = Math.round(this.player.fx);
    const fy = Math.round(this.player.fy);
    const frontX = wrapCoord(px + fx);
    const frontY = wrapCoord(py + fy);

    // Candidate cells ordered by priority: directly in front first, then adjacent cardinals.
    const candidates = [
      { x: frontX, y: frontY, direct: true },
      { x: wrapCoord(px), y: wrapCoord(py - 1), direct: false },
      { x: wrapCoord(px), y: wrapCoord(py + 1), direct: false },
      { x: wrapCoord(px - 1), y: wrapCoord(py), direct: false },
      { x: wrapCoord(px + 1), y: wrapCoord(py), direct: false },
    ];

    const seen = new Set();
    let secondary = null;
    // With the Cloak selected, Act is a jump: only the big interactions (shrine, beacon, fire,
    // Heart) take priority over it.
    const cloakSelected = this.items[ITEM.CLOAK] && this.selectedItem === ITEM.CLOAK;

    for (const c of candidates) {
      const k = `${c.x},${c.y}`;
      if (seen.has(k)) continue;
      seen.add(k);
      const mt = this.world.mtAt(c.x, c.y);

      if (mt === MT.SHRINE) {
        return { kind: 'shrine', x: c.x, y: c.y, item: null, label: 'Claim', icon: 'gift' };
      }
      if (mt === MT.BEACON) {
        return { kind: 'light-beacon', x: c.x, y: c.y, item: ITEM.LANTERN, label: 'Light', icon: 'flame' };
      }
      if (mt === MT.HEART && this.allBeaconsLit) {
        return { kind: 'heart', x: c.x, y: c.y, item: null, label: 'Heart', icon: 'star' };
      }
      if (mt === MT.FIRE_COLD) {
        return { kind: 'light-fire', x: c.x, y: c.y, item: ITEM.LANTERN, label: 'Light', icon: 'flame' };
      }
      if (mt === MT.HOLLOW || mt === MT.HOLLOW_LIT) {
        return { kind: 'enter-hollow', x: c.x, y: c.y, item: null, label: 'Enter', icon: 'door' };
      }
      if (mt === MT.WELL) {
        return { kind: 'enter-deep', x: c.x, y: c.y, item: null, label: 'Descend', icon: 'door' };
      }
      if (mt === MT.STATUE_HAND) {
        return { kind: 'hand', x: c.x, y: c.y, item: null, label: 'Touch', icon: 'star' };
      }
      if (cloakSelected) continue;
      if (mt === MT.BRAMBLE && c.direct) {
        return { kind: 'burn', x: c.x, y: c.y, item: ITEM.LANTERN, label: 'Burn', icon: 'flame' };
      }
      if (mt === MT.SHALLOW && this.items[ITEM.STONES] && c.direct) {
        return { kind: 'stepstone', x: c.x, y: c.y, item: ITEM.STONES, label: 'Stone', icon: 'stone' };
      }
      if (mt === MT.CAIRN && this.items[ITEM.STONES] && c.direct) {
        return { kind: 'pickup-cairn', x: c.x, y: c.y, item: ITEM.STONES, label: 'Take', icon: 'stone' };
      }
      if (!secondary && (mt === MT.BRAMBLE)) {
        secondary = { kind: 'burn', x: c.x, y: c.y, item: ITEM.LANTERN, label: 'Burn', icon: 'flame' };
      }
      if (!secondary && mt === MT.SHALLOW && this.items[ITEM.STONES]) {
        secondary = { kind: 'stepstone', x: c.x, y: c.y, item: ITEM.STONES, label: 'Stone', icon: 'stone' };
      }
      if (!secondary && (mt === MT.FIRE_LIT || mt === MT.BEACON_LIT || mt === MT.TABLE)) {
        secondary = { kind: 'sit', x: c.x, y: c.y, item: null, label: 'Rest', icon: 'rest' };
      }
    }

    if (this.items[ITEM.CLOAK]) {
      const landing = this._findGlideLanding(this.player.fx, this.player.fy, cloakSelected);
      if (landing) {
        return {
          kind: 'glide', x: landing.x, y: landing.y, landing, item: ITEM.CLOAK,
          label: cloakSelected ? 'Jump' : 'Glide', icon: 'cloak', free: cloakSelected,
        };
      }
    }

    if (secondary) return secondary;

    // Building a cairn on open ground when Stones is manually selected.
    if (this.selectedItem === ITEM.STONES && this.items[ITEM.STONES] && !this.isSolid(frontX, frontY)) {
      const mt = this.world.mtAt(frontX, frontY);
      if (mt !== MT.ROAD && mt !== MT.STEPSTONE) {
        return { kind: 'build-cairn', x: frontX, y: frontY, item: ITEM.STONES, label: 'Cairn', icon: 'stone' };
      }
    }

    return null;
  }

  performAction(continuous = false) {
    if (this.hollow) return continuous ? false : this.hollow.act();
    // Buffer glide input when Act is pressed mid-glide so players can chain glides seamlessly!
    if (this.glide) {
      this.glideBuffer = 0.24;
      return false;
    }
    const act = this.getContextAction();
    if (!act) return false;
    // Continuous hold only auto-fires traversal actions (stepping stones, burning brambles, gliding)
    // so holding Act while sprinting never accidentally sits down or picks up cairns.
    if (continuous && act.kind !== 'stepstone' && act.kind !== 'burn' && act.kind !== 'glide') {
      return false;
    }
    // Keep movement/walkTarget flowing when placing rocks, burning brambles, or gliding!
    if (act.kind !== 'stepstone' && act.kind !== 'burn' && act.kind !== 'glide' && act.kind !== 'build-cairn') {
      this.walkTarget = null;
    }
    this.sitting = false;
    this.idleSec = 0;
    this.actCooldown = 0.14;

    // Auto-select the appropriate carried item so kids never get stuck switching items.
    // A contextual glide (Cloak carried, not selected) keeps the current item: selecting the
    // Cloak there would turn a held Act into free jumps across open ground after landing.
    if (act.item !== null && this.items[act.item] && !(act.kind === 'glide' && !act.free)) {
      this.selectedItem = act.item;
    }

    switch (act.kind) {
      case 'light-fire': {
        this.world.setMod(act.x, act.y, MT.FIRE_LIT);
        this.lastFire = { x: this.player.x, y: this.player.y };
        this.warmth = 4.0;
        this._burstParticles(act.x + 0.5, act.y + 0.5, 16, 'fire');
        this.emit('fire-lit', { x: act.x, y: act.y });
        this._checkRing(act.x, act.y);
        return true;
      }
      case 'light-beacon': {
        this.world.setMod(act.x, act.y, MT.BEACON_LIT);
        this.lastFire = { x: this.player.x, y: this.player.y };
        this.warmth = 4.0;
        const idx = this.world.beacons.findIndex((b) => b.x === act.x && b.y === act.y);
        if (idx >= 0) this.beaconsLit[idx] = true;
        this._burstParticles(act.x + 0.5, act.y + 0.3, 36, 'beacon');
        this.emit('beacon-lit', { index: idx, count: this.litBeaconCount, allLit: this.allBeaconsLit });
        return true;
      }
      case 'burn': {
        this.world.setMod(act.x, act.y, MT.ASH);
        this._burstParticles(act.x + 0.5, act.y + 0.5, 18, 'fire');
        this.emit('bramble-burnt', { x: act.x, y: act.y });
        return true;
      }
      case 'shrine': {
        this.world.setMod(act.x, act.y, MT.SHRINE_EMPTY);
        const idx = this.world.shrines.findIndex((s) => s.x === act.x && s.y === act.y);
        const granted = idx === 1 ? ITEM.CLOAK : ITEM.STONES;
        this.items[granted] = true;
        this.selectedItem = granted;
        if (idx >= 0 && idx < 2) this.shrinesClaimed[idx] = true;
        this._burstParticles(act.x + 0.5, act.y + 0.4, 28, 'star');
        this.emit('item-found', { item: granted });
        return true;
      }
      case 'stepstone': {
        this.world.setMod(act.x, act.y, MT.STEPSTONE);
        this._burstParticles(act.x + 0.5, act.y + 0.5, 12, 'splash');
        this.emit('stepstone', { x: act.x, y: act.y });
        return true;
      }
      case 'build-cairn': {
        this.world.placeCairn(act.x, act.y);
        this._pushOutOfTile(act.x, act.y);
        this._burstParticles(act.x + 0.5, act.y + 0.5, 10, 'dust');
        this.emit('cairn-built', { x: act.x, y: act.y });
        return true;
      }
      case 'pickup-cairn': {
        this.world.removeCairn(act.x, act.y);
        this._burstParticles(act.x + 0.5, act.y + 0.5, 8, 'dust');
        this.emit('cairn-removed', { x: act.x, y: act.y });
        return true;
      }
      case 'glide': {
        const { x, y, dist } = act.landing;
        const sx = this.player.x;
        const sy = this.player.y;
        // A hop on the spot (dist 0) lands exactly where it took off.
        const ex = dist ? sx + wrapDelta(Math.floor(sx), x) + (0.5 - (sx - Math.floor(sx))) : sx;
        const ey = dist ? sy + wrapDelta(Math.floor(sy), y) + (0.5 - (sy - Math.floor(sy))) : sy;
        this.glide = { sx, sy, ex, ey, t: 0, dist, dur: Math.max(0.26, dist / GLIDE_SPEED) };
        this._burstParticles(sx, sy, 14, 'wind');
        this.emit('glide', { dist });
        return true;
      }
      case 'enter-hollow': {
        const h = this.world.nearestHollow(act.x, act.y, (e) => e.x === act.x && e.y === act.y, 1);
        return h ? this.enterHollow(h) : false;
      }
      case 'enter-deep':
        return this.enterDeep();
      case 'hand':
        return this._touchHand(act.x, act.y);
      case 'sit': {
        this.sitting = true;
        this.warmth = Math.min(4, this.warmth + 0.8);
        this.emit('sit');
        return true;
      }
      case 'heart': {
        this.sitting = true;
        this.transition = { kind: 'heart', t: 0, dur: 2.8, swapped: false };
        this._burstParticles(act.x + 0.5, act.y + 0.5, 50, 'star');
        this.emit('heart-reached', { worldNumber: this.worldNumber });
        return true;
      }
      default:
        return false;
    }
  }

  _burstParticles(x, y, count, kind) {
    for (let i = 0; i < count; i++) {
      const ang = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.5;
      const spd = 0.6 + Math.random() * 2.2;
      this.particles.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - (kind === 'fire' || kind === 'beacon' || kind === 'star' ? 1.4 : 0.2),
        life: 0,
        maxLife: 0.45 + Math.random() * 0.6,
        kind,
        size: 1.5 + Math.random() * 2.2,
      });
    }
  }

  // Nudges the Wanderer back so their collision box no longer overlaps tile (tx, ty).
  // Used when a cairn is built on a tile the player is already partly standing on.
  _pushOutOfTile(tx, ty) {
    const r = PLAYER_RADIUS + 0.01;
    const p = this.player;
    // Player position relative to the tile's origin (the tile spans 0..1 on both axes).
    const ox = wrapDelta(tx, Math.floor(p.x)) + (p.x - Math.floor(p.x));
    const oy = wrapDelta(ty, Math.floor(p.y)) + (p.y - Math.floor(p.y));
    if (ox + r <= 0 || ox - r >= 1 || oy + r <= 0 || oy - r >= 1) return;
    const pushX = ox < 0.5 ? -(ox + r) : 1 - (ox - r);
    const pushY = oy < 0.5 ? -(oy + r) : 1 - (oy - r);
    if (Math.abs(pushX) <= Math.abs(pushY)) {
      p.x = (((p.x + pushX) % 65536) + 65536) % 65536;
    } else {
      p.y = (((p.y + pushY) % 65536) + 65536) % 65536;
    }
  }

  _tryMove(dx, dy) {
    const r = PLAYER_RADIUS;
    const nx = this.player.x + dx;
    const ny = this.player.y + dy;
    const corners = (px, py) => [
      [Math.floor(px - r), Math.floor(py - r)],
      [Math.floor(px + r), Math.floor(py - r)],
      [Math.floor(px - r), Math.floor(py + r)],
      [Math.floor(px + r), Math.floor(py + r)],
    ];
    // A solid tile the player already overlaps (e.g. wedged in an old save) only blocks moves
    // that go deeper into it, so the Wanderer can always back out but never walk through.
    const overlap = (px, py, cx, cy) => (
      Math.max(0, Math.min(px + r, cx + 1) - Math.max(px - r, cx))
      * Math.max(0, Math.min(py + r, cy + 1) - Math.max(py - r, cy))
    );
    const inside = new Map();
    for (const [cx, cy] of corners(this.player.x, this.player.y)) {
      if (this.isSolid(cx, cy)) inside.set(`${cx},${cy}`, overlap(this.player.x, this.player.y, cx, cy));
    }
    const blocked = (px, py) => corners(px, py).some(([cx, cy]) => {
      if (!this.isSolid(cx, cy)) return false;
      const was = inside.get(`${cx},${cy}`);
      return was === undefined || overlap(px, py, cx, cy) > was + 1e-9;
    });

    if (!blocked(nx, ny)) {
      this.player.x = ((nx % 65536) + 65536) % 65536;
      this.player.y = ((ny % 65536) + 65536) % 65536;
      return true;
    }
    // Slide along X or Y axis so players glide smoothly around corners.
    let moved = false;
    if (dx !== 0 && !blocked(nx, this.player.y)) {
      this.player.x = ((nx % 65536) + 65536) % 65536;
      moved = true;
    }
    if (dy !== 0 && !blocked(this.player.x, ny)) {
      this.player.y = ((ny % 65536) + 65536) % 65536;
      moved = true;
    }
    return moved;
  }

  update(dt, input = { mx: 0, my: 0, run: false, actHeld: false }) {
    const step = Math.min(0.05, Math.max(0, dt));
    this.time += step;
    if (this.hollow) {
      this.hollow.update(step, input);
      if (this.hollow.over) this._leaveHollow();
      return;
    }
    if (this.veil > 0) this.veil = Math.max(0, this.veil - step);
    if (this.actCooldown > 0) this.actCooldown = Math.max(0, this.actCooldown - step);
    if (this.glideBuffer > 0) this.glideBuffer = Math.max(0, this.glideBuffer - step);
    if (input.actHeld && this.glide) this.glideBuffer = 0.16;

    // 1. Handle transitions (Heart world rebirth or Wake at last fire)
    if (this.transition) {
      this.transition.t += step;
      if (!this.transition.swapped && this.transition.t >= this.transition.dur * 0.55) {
        this.transition.swapped = true;
        if (this.transition.kind === 'heart') {
          const nextSeed = ((this.world.seed * 25173 + 13849) & 0xffff) || 1;
          this.newWorld(nextSeed, true);
        } else if (this.transition.kind === 'wake') {
          this.player.x = this.lastFire.x;
          this.player.y = this.lastFire.y;
          this.warmth = 4.0;
          this.watchers = [];
          this.walkTarget = null;
          this.glide = null;
          this.emit('woke-at-fire');
        }
      }
      if (this.transition.t >= this.transition.dur) {
        this.transition = null;
      }
      this._updateParticles(step);
      return;
    }

    // 2. Active cloak glide, or 3. movement. The rest of the simulation (wisps, day clock,
    // warmth, ambient life) keeps running either way, so chained jumps never freeze the world.
    if (this.glide) this._updateGlide(step, input);
    else this._updateMovement(step, input);

    // 4. Collect nearby wisps -> permanent sky stars!
    const wisp = this.world.nearestWisp(this.player.x, this.player.y);
    if (wisp && wisp.dist < 0.95) {
      this.world.collectedWisps.add(wisp.key);
      this._addStar();
      this._burstParticles(wisp.x + 0.5, wisp.y + 0.5, 22, 'star');
      this.emit('wisp-collected', { stars: this.stars, x: wisp.x, y: wisp.y });
    }

    // 5. Day/night clock (passes faster when sitting near a fire)
    const nearFire = this.isNearWarmth();
    const timeScale = (this.sitting && (nearFire || this._atTable())) ? 14 : 1;
    const prevDay = this.dayTime;
    this.dayTime = (this.dayTime + (step * timeScale) / DAY_DURATION_SEC) % 1;
    if (this.dayTime < prevDay) this.dayCount++;

    // 6. Warmth (gentle & forgiving for kids)
    if (nearFire) {
      this.warmth = Math.min(4, this.warmth + step * 0.95);
    } else {
      const night = this.nightAmount;
      const flags = this.world.flagsAt(Math.floor(this.player.x), Math.floor(this.player.y));
      const weather = this.currentWeather();
      if (night > 0.35) {
        let drain = 0.032 * night;
        if (flags & MTF.COLD) drain += 0.025;
        if (weather === 'rain' || weather === 'snow') drain += 0.02;
        this.warmth = Math.max(0, this.warmth - drain * step);
      } else {
        // Day slowly warms you back up.
        this.warmth = Math.min(4, this.warmth + step * 0.05);
      }
    }
    if (this.warmth <= 0 && !this.transition) {
      this.transition = { kind: 'wake', t: 0, dur: 1.4, swapped: false };
      this.emit('warmth-out');
    }

    // 7. Ambient life (birds by day, fireflies & Watchers at night)
    this._updateAmbientLife(step, nearFire);
    this._updateParticles(step);
    this._updateDiscovery(step);
    this._updateGuide(step);
  }

  _addStar() {
    if (this.stars < MAX_STARS) this.stars++;
  }

  _atTable() {
    const px = Math.floor(this.player.x);
    const py = Math.floor(this.player.y);
    return [[0, -1], [0, 1], [-1, 0], [1, 0]].some(([ox, oy]) => this.world.mtAt(px + ox, py + oy) === MT.TABLE);
  }

  // --- Hollows ----------------------------------------------------------------

  // How demanding a doorway's chambers are: gentle near home, stranger further out and later on.
  hollowTier(h) {
    return h.home ? 0 : Math.min(9, h.reach + this.worldNumber - 1);
  }

  _startRun(spec, options) {
    this.walkTarget = null;
    this.sitting = false;
    this.guide = null;
    this.hollow = new HollowRun(spec, { ...options, emit: (type, data) => this._onHollowEvent(type, data) });
    this.emit('hollow-enter', { run: spec.type, name: spec.name, index: this.hollow.index });
    return true;
  }

  enterHollow(h) {
    this.foundHollows.add(h.key);
    const spec = describeHollow({ key: h.key, seed: h.seed, biome: h.biome, home: h.home, tier: this.hollowTier(h) });
    const cleared = this.world.clearedHollows.has(h.key);
    return this._startRun(spec, { cleared, index: cleared ? 0 : this.hollowProgress[h.key] || 0 });
  }

  // Every well in every world opens on the same bottomless place, and it remembers your floor.
  enterDeep() {
    const { deep } = this.book;
    const spec = { type: 'deep', key: 'deep', seed: deep.seed, name: 'The Deep' };
    return this._startRun(spec, { index: deep.floor, claimed: deep.claimed });
  }

  enterDaily(date = localDate()) {
    const { daily } = this.book;
    if (daily.on !== date) {
      daily.on = date;
      daily.index = 0;
    }
    const cleared = daily.last === date;
    return this._startRun(describeDaily(date), { cleared, index: cleared ? 0 : daily.index });
  }

  _onHollowEvent(type, data) {
    const { book } = this;
    if (type === 'room-solved') {
      book.rooms++;
    } else if (type === 'hollow-progress') {
      if (data.run === 'hollow' && !this.world.clearedHollows.has(data.key)) {
        this.hollowProgress[data.key] = data.index;
      } else if (data.run === 'daily' && book.daily.last !== book.daily.on) {
        book.daily.index = data.index;
      } else if (data.run === 'deep') {
        book.deep.floor = data.index;
        book.deep.best = Math.max(book.deep.best, data.index);
      }
    } else if (type === 'hollow-relic') {
      this._claimRelic(data);
    }
    this.emit(type, data);
  }

  _claimRelic(data) {
    const { book } = this;
    const { relic, spec } = data;
    relic.w = this.worldNumber;
    relic.at = data.run === 'deep' ? `The Deep, floor ${data.floor}` : spec.name;
    if (data.run === 'hollow') {
      this.world.markHollowCleared(spec.key);
      delete this.hollowProgress[spec.key];
      book.hollows++;
      // A grand hollow teaches whichever of its arts is still missing from the book.
      const kind = spec.kind === 'grand'
        ? spec.rooms.map((r) => r.kind).find((k) => book.sigils[k] === 0)
        : spec.kind;
      if (KINDS.includes(kind)) {
        book.sigils[kind]++;
        if (book.sigils[kind] === 1) data.sigil = kind;
      }
    } else if (data.run === 'daily') {
      finishDaily(book, spec.date);
      data.streak = book.daily.streak;
    } else {
      book.deep.claimed = Math.max(book.deep.claimed, data.floor);
    }
    addRelic(book, relic);
    this._addStar();
    data.stars = this.stars;
  }

  _leaveHollow() {
    const { type, spec } = this.hollow;
    this.hollow = null;
    this.veil = EMERGE_TIME;
    this.idleSec = 0;
    this.warmth = 4;
    if (type === 'hollow') {
      const h = this.world.hollowByKey(spec.key);
      if (h) {
        this.player.x = h.x + 0.5;
        this.player.y = h.y + 1.5;
        this.player.fx = 0;
        this.player.fy = 1;
        this.lastFire = { x: this.player.x, y: this.player.y };
      }
    }
    this.emit('hollow-exit', { from: type });
  }

  get emergeDarkness() {
    return this.veil / EMERGE_TIME;
  }

  // --- Things to come across ------------------------------------------------------

  _updateDiscovery(dt) {
    const px = Math.floor(this.player.x);
    const py = Math.floor(this.player.y);
    const h = this.world.nearestHollow(px, py, (e) => !this.foundHollows.has(e.key), 1);
    if (h && h.dist < HOLLOW_NOTICE) {
      this.foundHollows.add(h.key);
      this.emit('hollow-found', { key: h.key });
    }

    // Lingering a moment in new country gives it a name.
    const biome = this.world.biomeAt(px, py);
    const key = `${px >> 6},${py >> 6},${biome}`;
    if (key !== this.regionKey) {
      this.regionKey = key;
      this.regionT = 0;
    }
    this.regionT += dt;
    if (this.regionT > 1.6 && !this.regions.has(key)) {
      const name = placeName(this.world.seed, px >> 6, py >> 6, biome);
      if (name) {
        this.regions.add(key);
        addPlace(this.book, name);
        this.emit('place-found', { name });
      }
    }
  }

  // A golden bird sometimes offers to lead the way to an unfound doorway.
  _summonGuide(target) {
    const ang = worldBearing(this.player.x, this.player.y, target.x, target.y);
    this.guide = {
      x: this.player.x + Math.sin(ang) * 3,
      y: this.player.y - Math.cos(ang) * 3,
      tx: this.player.x + Math.sin(ang) * 3,
      ty: this.player.y - Math.cos(ang) * 3,
      flying: false,
      flap: 0,
      vx: Math.sin(ang),
      key: target.key,
      gx: target.x + 0.5,
      gy: target.y + 2,
    };
    this.emit('guide-appears');
  }

  _updateGuide(dt) {
    const p = this.player;
    if (!this.guide) {
      this.guideWait -= dt;
      if (this.guideWait > 0 || this.nightAmount > 0.4) return;
      this.guideWait = 40;
      const h = this.world.nearestHollow(p.x, p.y, (e) => !this.foundHollows.has(e.key), 2);
      if (h && h.dist > 12) this._summonGuide(h);
      return;
    }
    const g = this.guide;
    const away = Math.hypot(g.x - p.x, g.y - p.y);
    if (g.flying) {
      const dx = g.tx - g.x;
      const dy = g.ty - g.y;
      const d = Math.hypot(dx, dy);
      const hop = Math.min(d, 9 * dt);
      g.flap += dt * 15;
      if (d < 0.15) g.flying = false;
      else {
        g.x += (dx / d) * hop;
        g.y += (dy / d) * hop;
        g.vx = dx;
      }
      return;
    }
    if (away > 26 || this.foundHollows.has(g.key)) {
      this._burstParticles(g.x, g.y, 14, 'star');
      this.guide = null;
      this.guideWait = 75;
      return;
    }
    if (away < 3.2) {
      const dx = g.gx - g.x;
      const dy = g.gy - g.y;
      const d = Math.hypot(dx, dy);
      const hop = Math.min(d, 6.5);
      if (d < 0.5) return;
      g.tx = g.x + (dx / d) * hop;
      g.ty = g.y + (dy / d) * hop;
      g.flying = true;
      this.emit('guide-hop');
    }
  }

  // Great stone hands remember where the doorways are.
  _touchHand(x, y) {
    const h = this.world.nearestHollow(x, y, (e) => !this.foundHollows.has(e.key), 3);
    this._burstParticles(x + 0.5, y + 0.3, 18, 'star');
    if (!h) {
      this.emit('hand-points', { direction: null });
      return true;
    }
    this.foundHollows.add(h.key);
    const turn = worldBearing(x, y, h.x, h.y) / (Math.PI / 4);
    this.emit('hand-points', { direction: COMPASS[((Math.round(turn) % 8) + 8) % 8], dist: Math.round(worldDist(x, y, h.x, h.y)) });
    return true;
  }

  // Four fires around a standing stone, all burning: the stone gives up a star.
  _checkRing(x, y) {
    const ring = this.world.ringAt(x, y);
    if (!ring || this.ringsLit.has(ring.key)) return;
    if (ring.fires.some((f) => this.world.mtAt(f.x, f.y) === MT.FIRE_COLD)) return;
    this.ringsLit.add(ring.key);
    this._addStar();
    this._burstParticles(ring.x + 0.5, ring.y + 0.2, 44, 'star');
    this.emit('ring-lit', { stars: this.stars });
  }

  _updateGlide(step, input) {
    this.glide.t += step;
    const k = Math.min(1, this.glide.t / this.glide.dur);
    this.player.x = ((this.glide.sx + (this.glide.ex - this.glide.sx) * k) % 65536 + 65536) % 65536;
    this.player.y = ((this.glide.sy + (this.glide.ey - this.glide.sy) * k) % 65536 + 65536) % 65536;
    if (Math.random() < 0.6) {
      this.particles.push({
        x: this.player.x, y: this.player.y, vx: 0, vy: 0, life: 0, maxLife: 0.35, kind: 'wind', size: 2.2,
      });
    }
    if (k >= 1) {
      this.glide = null;
      this._markVisited();
      // Update facing from current stick/keyboard before checking buffered chained glide
      if (Math.hypot(input.mx || 0, input.my || 0) > 0.12) {
        const m = Math.hypot(input.mx, input.my);
        this.player.fx = input.mx / m;
        this.player.fy = input.my / m;
      }
      if (this.glideBuffer > 0 || input.actHeld) {
        this.glideBuffer = 0;
        this.performAction(true);
      }
    }
  }

  _updateMovement(step, input) {
    // 3. Movement from joystick/keyboard or tap-to-walk
    let mx = input.mx || 0;
    let my = input.my || 0;
    let run = Boolean(input.run);

    // Run-and-place rocks / burn brambles / glide continuously while holding Act!
    if (input.actHeld && this.actCooldown <= 0) {
      if (Math.hypot(mx, my) > 0.12) {
        const m = Math.hypot(mx, my);
        this.player.fx = mx / m;
        this.player.fy = my / m;
      }
      if (this.performAction(true)) {
        this.actCooldown = 0.12;
        if (this.glide) return;
      }
    }

    if (Math.hypot(mx, my) > 0.12) {
      this.walkTarget = null;
    } else if (this.walkTarget) {
      const dx = wrapDelta(Math.floor(this.player.x), Math.floor(this.walkTarget.x))
        + (this.walkTarget.x - Math.floor(this.walkTarget.x)) - (this.player.x - Math.floor(this.player.x));
      const dy = wrapDelta(Math.floor(this.player.y), Math.floor(this.walkTarget.y))
        + (this.walkTarget.y - Math.floor(this.walkTarget.y)) - (this.player.y - Math.floor(this.player.y));
      const d = Math.hypot(dx, dy);
      if (d < 0.25) {
        this.walkTarget = null;
      } else {
        mx = dx / d;
        my = dy / d;
        run = d > 2.2;
      }
    }

    const mag = Math.hypot(mx, my);
    if (mag > 0.12) {
      const nx = mx / Math.max(1, mag);
      const ny = my / Math.max(1, mag);
      const sprinting = run;
      const underFlags = this.world.flagsAt(Math.floor(this.player.x), Math.floor(this.player.y));
      const slowMul = (underFlags & MTF.SLOW) ? 0.62 : 1;
      const spd = (sprinting ? RUN_SPEED : WALK_SPEED) * Math.min(1, mag) * slowMul;

      this.player.fx = nx;
      this.player.fy = ny;
      this.player.moving = true;
      this.player.running = sprinting;
      this.sitting = false;
      this.idleSec = 0;

      const moved = this._tryMove(nx * spd * step, ny * spd * step);
      if (!moved && this.walkTarget) this.walkTarget = null;
      this.player.anim += step * (sprinting ? 10 : 6.5);

      this.stepAccum += spd * step;
      if (this.stepAccum >= 1.05) {
        this.stepAccum = 0;
        const mt = this.world.mtAt(Math.floor(this.player.x), Math.floor(this.player.y));
        if (mt === MT.SAND || mt === MT.SNOW || mt === MT.DUNE || mt === MT.ASH) {
          this.footprints.push({ x: this.player.x, y: this.player.y, life: 0, maxLife: 4.5 });
          if (this.footprints.length > 48) this.footprints.shift();
        }
        this.emit('step', { biome: this.currentBiome() });
      }
      this._markVisited();
    } else {
      this.player.moving = false;
      this.player.running = false;
      this.idleSec += step;
      if (this.idleSec > 4.5) this.sitting = true;
    }
  }

  _markVisited() {
    const key = `${Math.floor(this.player.x) >> 1},${Math.floor(this.player.y) >> 1}`;
    this.visited.add(key);
  }

  _updateAmbientLife(dt, nearFire) {
    const night = this.nightAmount;
    const px = this.player.x;
    const py = this.player.y;

    // Birds by day
    if (night < 0.3 && this.birds.length < 4 && Math.random() < dt * 0.45) {
      const bx = px + (Math.random() - 0.5) * 16;
      const by = py + (Math.random() - 0.5) * 12;
      if (!this.isSolid(Math.floor(bx), Math.floor(by)) && Math.hypot(bx - px, by - py) > 4) {
        this.birds.push({ x: bx, y: by, flying: false, vx: 0, vy: 0, flap: Math.random() * 6 });
      }
    }
    for (let i = this.birds.length - 1; i >= 0; i--) {
      const b = this.birds[i];
      const d = Math.hypot(b.x - px, b.y - py);
      if (!b.flying && d < 3.4) {
        b.flying = true;
        const ang = Math.atan2(b.y - py, b.x - px) + (Math.random() - 0.5) * 0.6;
        b.vx = Math.cos(ang) * 7.5;
        b.vy = Math.sin(ang) * 7.5 - 2.2;
      }
      if (b.flying) {
        b.x += b.vx * dt;
        b.y += b.vy * dt;
        b.flap += dt * 16;
      }
      if (d > 22) this.birds.splice(i, 1);
    }

    // Fireflies on clear nights
    if (night > 0.4 && this.fireflies.length < 18 && Math.random() < dt * 2.5) {
      this.fireflies.push({
        x: px + (Math.random() - 0.5) * 18,
        y: py + (Math.random() - 0.5) * 14,
        phase: Math.random() * Math.PI * 2,
        life: 0,
        maxLife: 5 + Math.random() * 5,
      });
    }
    for (let i = this.fireflies.length - 1; i >= 0; i--) {
      const f = this.fireflies[i];
      f.life += dt;
      f.phase += dt * 2.4;
      f.x += Math.cos(f.phase * 0.7) * 0.45 * dt;
      f.y += Math.sin(f.phase) * 0.35 * dt;
      if (f.life >= f.maxLife || Math.hypot(f.x - px, f.y - py) > 22) this.fireflies.splice(i, 1);
    }

    // Pale Watchers at night (or in Ash biome) — shy of fire and blind to tall grass
    const inAsh = this.currentBiome() === BIOME.ASH;
    if ((night > 0.65 || inAsh) && this.watchers.length < 2 && Math.random() < dt * 0.18) {
      const ang = Math.random() * Math.PI * 2;
      const dist = 10 + Math.random() * 5;
      const wx = px + Math.cos(ang) * dist;
      const wy = py + Math.sin(ang) * dist;
      if (!this.isNearWarmth(wx, wy)) {
        this.watchers.push({ x: wx, y: wy, phase: Math.random() * 6 });
      }
    }
    const hidden = this.isHidden();
    for (let i = this.watchers.length - 1; i >= 0; i--) {
      const w = this.watchers[i];
      w.phase += dt * 1.8;
      const d = Math.hypot(w.x - px, w.y - py);
      if ((night < 0.35 && !inAsh) || d > 24) {
        this.watchers.splice(i, 1);
        continue;
      }
      if (!nearFire && !hidden && d > 0.4) {
        const spd = 1.25; // slow, eerie, easy for kids to outrun or hide from
        const nx = w.x + ((px - w.x) / d) * spd * dt;
        const ny = w.y + ((py - w.y) / d) * spd * dt;
        if (!this.isNearWarmth(nx, ny)) {
          w.x = nx;
          w.y = ny;
        }
      }
      if (d < 0.65 && !nearFire && !hidden && !this.transition) {
        this.warmth = Math.max(0, this.warmth - 1.5);
        this.watchers.splice(i, 1);
        this.emit('watcher-touch');
      }
    }
  }

  _updateParticles(dt) {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life += dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.kind === 'fire' || p.kind === 'beacon' || p.kind === 'star') p.vy -= 0.8 * dt;
      if (p.life >= p.maxLife) this.particles.splice(i, 1);
    }
    for (let i = this.footprints.length - 1; i >= 0; i--) {
      this.footprints[i].life += dt;
      if (this.footprints[i].life >= this.footprints[i].maxLife) this.footprints.splice(i, 1);
    }
  }
}
