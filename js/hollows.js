// The Hollows: procedurally generated puzzle dungeons beneath the open world.
//
// Three kinds of run share one engine: a doorway found in the world ("hollow"), the bottomless
// well ("deep"), and a fresh set of chambers shared by everyone each day ("daily").
// Pure ES module (no DOM) so whole dungeons can be played through in Node tests.

import { mulberry32, BIOME } from './world.js';
import {
  KIND, KINDS, SANCTUM, RULES, T, MAX_TIER,
  makeRoom, cloneState, neighbor, walkPath, isSolved, isDoorOpen, isBlocked, isBlockedAfter, isFixtureTile,
} from './rooms.js';
import { SKILLS } from './trails.js';
import { hollowName, makeRelic } from './names.js';

// Three families, three verbs, for when a chamber has nothing better to say.
const VERB = { trail: ['Use', 'star'], tablet: ['Mark', 'star'], machine: ['Press', 'star'] };

export const STEP_TIME = 0.15; // seconds per tile at a walk
export const RUN_STEP_TIME = 0.105;
export const SLIDE_TIME = 0.055;
export const HOLD_DELAY = 0.2; // one tap is always exactly one tile
export const SWIPE_HOLD = 0.34; // a swipe takes longer to finish than a key press, and is still one tile
const FADE_TIME = 0.62;
const MAX_UNDO = 500;

const BIOME_KINDS = {
  [BIOME.SHORE]: [KIND.CHANNELS, KIND.TIDES],
  [BIOME.MEADOW]: [KIND.FOOTFALL],
  [BIOME.FOREST]: [KIND.TWIN],
  [BIOME.DESERT]: [KIND.MIRRORS],
  [BIOME.TUNDRA]: [KIND.ICE],
  [BIOME.ROCK]: [KIND.STONES],
  [BIOME.ASH]: [KIND.BRAZIERS],
  [BIOME.RUINS]: [KIND.CHIMES],
};

// Each new art has a kind of country it is most at home in.
const BIOME_OF = {
  S: BIOME.SHORE, M: BIOME.MEADOW, F: BIOME.FOREST, D: BIOME.DESERT, T: BIOME.TUNDRA, R: BIOME.ROCK, A: BIOME.ASH, U: BIOME.RUINS,
};
export const KIND_BIOME = {};
for (const [biome, kinds] of Object.entries(BIOME_KINDS)) for (const k of kinds) KIND_BIOME[k] = Number(biome);
for (const k of KINDS) {
  if (KIND_BIOME[k] !== undefined) continue;
  KIND_BIOME[k] = BIOME_OF[RULES[k].biome];
  BIOME_KINDS[KIND_BIOME[k]].push(k);
}

const clampTier = (t) => Math.max(0, Math.min(MAX_TIER, t));
const mixSeed = (a, b) => (Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(b + 1, 0xc2b2ae35)) >>> 0;

function shuffled(rng, arr) {
  const out = arr.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

// Describes a doorway in the world without building any chambers.
export function describeHollow({ key, seed, biome, tier, home = false }) {
  const rng = mulberry32((seed ^ 0x40110) >>> 0);
  const native = BIOME_KINDS[biome];
  let kind = native && rng() < 0.66 ? native[Math.floor(rng() * native.length)] : KINDS[Math.floor(rng() * KINDS.length)];
  const grand = !home && tier >= 2 && rng() < 0.14;
  if (home) kind = [KIND.STONES, KIND.ICE, KIND.FOOTFALL, KIND.MIRRORS][Math.floor(rng() * 4)];
  const count = home ? 2 : 2 + (tier >= 2 ? 1 : 0) + (tier >= 5 ? 1 : 0);
  const kinds = grand ? shuffled(rng, KINDS).slice(0, 5) : new Array(count).fill(kind);
  const rooms = kinds.map((k, i) => ({
    kind: k,
    tier: home ? 0 : clampTier(tier + i - (i === 0 ? 1 : 0)),
    seed: mixSeed(seed, i),
  }));
  rooms.push({ kind: SANCTUM, tier, seed: mixSeed(seed, 99) });
  return {
    type: 'hollow', key, seed, tier, kind: grand ? 'grand' : kind, name: hollowName(seed, grand ? 'grand' : kind), rooms,
  };
}

export function dailySeed(date) {
  let h = 2166136261;
  for (const ch of `open-world-daily-${date}`) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return h >>> 0;
}

// The daily is where a shared link lands, so it opens on something anyone can read at a glance:
// a goal you can see, and no counting or logic grids.
export const EASY_KINDS = [
  'stones', 'ice', 'mirrors', 'winds', 'portals', 'colours', 'crumble', 'leap', 'hook', 'burn',
  'cairns', 'planks', 'tow', 'lure', 'stride', 'mapmaker', 'symmetry', 'pairs', 'oddone', 'flood',
];

export function describeDaily(date) {
  const seed = dailySeed(date);
  const rng = mulberry32(seed);
  const kinds = shuffled(rng, KINDS).slice(0, 3);
  const easy = EASY_KINDS.filter((k) => !kinds.includes(k, 1));
  kinds[0] = easy[Math.floor(rng() * easy.length)];
  const rooms = kinds.map((kind, i) => ({ kind, tier: [0, 3, 5][i], seed: mixSeed(seed, i) }));
  rooms.push({ kind: SANCTUM, tier: 5, seed: mixSeed(seed, 99) });
  return { type: 'daily', key: `daily-${date}`, date, seed, tier: 5, kind: 'grand', name: hollowName(seed, 'grand'), rooms };
}

// Floor n (from 1) of the bottomless well. Every fifth floor is a quiet landing.
export function deepRoom(seed, floor) {
  const s = mixSeed(seed, floor);
  if (floor % 5 === 0) return { kind: SANCTUM, tier: clampTier(Math.floor(floor / 5)), seed: s };
  // Deal the kinds like a shuffled deck so the variety never clumps.
  const n = floor - 1 - Math.floor((floor - 1) / 5);
  const deal = (d) => shuffled(mulberry32(mixSeed(seed, 5000 + d)), KINDS);
  const deck = Math.floor(n / KINDS.length);
  const cards = deal(deck);
  if (deck > 0) {
    const before = deal(deck - 1);
    if (before[before.length - 1] === cards[0]) [cards[0], cards[4]] = [cards[4], cards[0]];
  }
  return { kind: cards[n % KINDS.length], tier: clampTier(Math.floor((floor - 1) / 4)), seed: s };
}

// Picks one of four directions from an analog vector. On a diagonal the newest axis wins and then
// sticks, so rolling from one key to the next never sneaks in an extra step.
export function directionFrom(mx, my, held = -1, wasDiagonal = false) {
  const ax = Math.abs(mx);
  const ay = Math.abs(my);
  if (Math.max(ax, ay) < 0.3) return { dir: -1, diagonal: false };
  const horizontal = mx > 0 ? 1 : 3;
  const vertical = my > 0 ? 2 : 0;
  if (Math.abs(ax - ay) < 0.12) {
    let dir = ax >= ay ? horizontal : vertical;
    if (held === horizontal) dir = wasDiagonal ? horizontal : vertical;
    else if (held === vertical) dir = wasDiagonal ? vertical : horizontal;
    return { dir, diagonal: true };
  }
  return { dir: ax > ay ? horizontal : vertical, diagonal: false };
}

export class HollowRun {
  /**
   * @param {object} spec    from describeHollow / describeDaily, or { type: 'deep', seed, name }
   * @param {object} opts    { index, cleared, claimed, emit }; `claimed` is the deepest landing already emptied
   */
  constructor(spec, { index = 0, cleared = false, claimed = 0, emit = () => {} } = {}) {
    this.spec = spec;
    this.type = spec.type;
    this.cleared = cleared;
    this.claimed = claimed;
    this.emit = emit;
    this.time = 0;
    this.fade = { t: FADE_TIME / 2, then: null }; // arrive out of the dark
    this.over = false; // the run has ended; the game should return to the world
    this.hintsUsed = 0;
    this._load(Math.max(0, this.type === 'deep' ? index : Math.min(index, spec.rooms.length - 1)));
  }

  get total() {
    return this.type === 'deep' ? 0 : this.spec.rooms.length;
  }

  get floor() {
    return this.index + 1;
  }

  _roomSpec(i) {
    return this.type === 'deep' ? deepRoom(this.spec.seed, i + 1) : this.spec.rooms[i];
  }

  _load(index) {
    const rs = this._roomSpec(index);
    this.index = index;
    this.room = makeRoom(rs.kind, rs.tier, rs.seed);
    this.state = cloneState(this.room.init);
    const emptied = this.type === 'deep' ? this.floor <= this.claimed : this.cleared;
    if (this.room.kind === SANCTUM && emptied) this.state.taken = 1;
    this.solved = isSolved(this.room, this.state);
    this.facing = 0;
    this.undoStack = [];
    this.anim = null;
    this.queued = -1;
    this.heldDir = -1;
    this.diagonal = false;
    this.holdT = 0;
    this.holdNeed = HOLD_DELAY;
    this.route = [];
    this.routeAct = -1;
    this.hint = null;
    this.melody = null;
    this.flash = {}; // cell -> seconds of glow left
    this.stepCount = 0;
    this.solvedT = this.solved ? 9 : 0;
    this.emit('room-enter', { kind: this.room.kind, index, run: this.type });
  }

  get kind() {
    return this.room.kind;
  }

  get busy() {
    return this.fade !== null || this.over;
  }

  get doorOpen() {
    return isDoorOpen(this.room, this.state, this.solved);
  }

  _blocked(i) {
    if (this.solved) return isBlockedAfter(this.room, i);
    if (i === this.room.door) return !this.doorOpen;
    return isBlocked(this.room, this.state, i);
  }

  // --- Input ----------------------------------------------------------------

  // A fresh press of a direction: always worth exactly one move.
  press(dir) {
    if (this.busy) return;
    this.tapped = false;
    this.route = [];
    this.routeAct = -1;
    this.queued = dir;
    this.heldDir = dir;
    this.holdT = 0;
  }

  // Tap or click on a chamber tile.
  tap(i) {
    if (this.busy || i < 0 || i >= this.room.tiles.length) return;
    this.route = [];
    this.routeAct = -1;
    this.queued = -1;
    const { room, state } = this;
    const px = state.p % room.w;
    const py = Math.floor(state.p / room.w);
    const dx = (i % room.w) - px;
    const dy = Math.floor(i / room.w) - py;
    // Tablets and machines answer to a touch from anywhere, so nobody has to jog across a crossword.
    if (room.tiles[i] === T.CELL && !this.solved) {
      if (this.anim) this._finishAnim();
      if (!this.busy) this._use(i);
      return;
    }
    if (dx === 0 && dy === 0) {
      // Touching yourself uses what is at hand. It never walks you out of the chamber.
      const a = this.action();
      if (a && room.tiles[a.cell] !== T.ENTRY) this.act();
      return;
    }
    this.tapped = false;
    const toward = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 1 : 3) : (dy > 0 ? 2 : 0);
    const t = room.tiles[i];
    // In a room that leans, the tile behind you is a direction first and the way out second.
    const leans = t === T.ENTRY && !this.solved && RULES[room.kind].steps && RULES[room.kind].move(room, state, toward);
    const usable = (t === T.ENTRY && !leans) || (!this.solved && isFixtureTile(t));
    if (usable || (!this.solved && room.kind === KIND.STONES && state.b.includes(i))) {
      if (Math.abs(dx) + Math.abs(dy) === 1) {
        if (usable) {
          this.routeAct = i;
          this._finishRoute();
        } else {
          this.queued = toward; // push it
        }
        return;
      }
      const near = walkPath(room, state.p, (c) => [0, 1, 2, 3].some((d) => neighbor(room, c, d) === i), (c) => this._blocked(c));
      if (near && this._canStroll()) {
        this.route = near;
        this.routeAct = usable ? i : -1;
        return;
      }
      if (t !== T.ENTRY) return;
    }
    if (!this._canStroll()) {
      // Every step matters here, so a tap is a direction. A straight run of tiles is walked whole.
      this.queued = toward;
      this.tapped = true;
      if (room.kind === KIND.FOOTFALL && (dx === 0 || dy === 0)) {
        this.route = new Array(Math.abs(dx) + Math.abs(dy) - 1).fill(toward);
      }
      return;
    }
    const path = walkPath(room, state.p, (c) => c === i, (c) => this._blocked(c));
    if (path) this.route = path;
    else this.emit('hollow-fx', { fx: 'bump' });
  }

  _canStroll() {
    return this.solved || (!RULES[this.room.kind].steps && ![KIND.ICE, KIND.TWIN, KIND.FOOTFALL].includes(this.room.kind));
  }

  // What Act would do right now, or null.
  action() {
    if (this.busy || (this.anim && this.anim.slide)) return null;
    const { room, state } = this;
    const front = neighbor(room, state.p, this.facing);
    const describe = (i) => {
      const t = i >= 0 ? room.tiles[i] : -1;
      if (t === T.ENTRY) return { label: this.type === 'deep' ? 'Climb' : 'Leave', icon: 'door' };
      if (this.solved) return null;
      if (t === T.PEDESTAL) return { label: 'Take', icon: 'gift' };
      if (t === T.MIRROR) return { label: 'Turn', icon: 'turn' };
      if (t === T.HUB) return { label: 'Turn', icon: 'turn' };
      if (t === T.BRAZIER) return { label: 'Light', icon: 'flame' };
      if (t === T.ALTAR) return { label: 'Listen', icon: 'bell' };
      if (t === T.BELL) return { label: 'Ring', icon: 'bell' };
      if (t === T.LEVER) return { label: 'Pull', icon: 'turn' };
      return null;
    };
    const make = (i, d) => ({ kind: 'hollow', cell: i, item: null, ...d });
    const { family, act } = RULES[room.kind];
    const direct = describe(front);
    if (direct) return make(front, direct);
    if (family) {
      if (this.solved || !act) return null;
      // Stand on a tablet's tile to use it; on a trail, face what is in the way.
      const at = family === 'trail' ? front : room.tiles[state.p] === T.CELL ? state.p : -1;
      const r = at >= 0 ? act(room, state, at) : null;
      if (!r) return null;
      const skill = r.skill === undefined ? null : SKILLS[r.skill];
      return make(at, { label: skill?.label || VERB[family][0], icon: skill?.icon || VERB[family][1] });
    }
    const around = [0, 1, 2, 3].map((d) => neighbor(room, state.p, d)).filter((i) => i >= 0 && room.tiles[i] !== T.ENTRY && describe(i));
    return around.length === 1 ? make(around[0], describe(around[0])) : null;
  }

  act() {
    const a = this.action();
    if (!a) return false;
    if (this.anim) this._finishAnim();
    return this.busy ? false : this._use(a.cell);
  }

  _use(i) {
    const { room } = this;
    for (let d = 0; d < 4; d++) if (neighbor(room, this.state.p, d) === i) this.facing = d;
    if (room.tiles[i] === T.ENTRY) {
      this.leave();
      return true;
    }
    if (this.solved) return false;
    const r = RULES[room.kind].act?.(room, this.state, i);
    if (!r) {
      this.emit('hollow-fx', { fx: 'bump' });
      return false;
    }
    if (!r.noUndo) this._remember();
    const from = this.state;
    this.state = r.state;
    this.hint = null;
    if (r.path) {
      this.route = [];
      this.anim = { t: 0, dur: Math.max(STEP_TIME, SLIDE_TIME * r.path.length), path: [from.p, ...r.path], push: null, twin: null, slide: true, got: [], prev: from };
    }
    if (r.fx === 'play') {
      this.melody = { t: 0, k: -1 };
    } else if (r.bell !== undefined) {
      this.melody = null;
      this.flash[i] = 0.4;
    }
    this.emit('hollow-fx', { fx: r.fx, bell: r.bell, cell: i });
    this._checkSolved();
    return true;
  }

  _remember() {
    this.undoStack.push({ state: cloneState(this.state), facing: this.facing });
    if (this.undoStack.length > MAX_UNDO) this.undoStack.shift();
  }

  _stopMotion() {
    this.anim = null;
    this.route = [];
    this.routeAct = -1;
    this.queued = -1;
    this.holdT = 0;
    this.hint = null;
    this.melody = null;
  }

  // Taking back a mark on a tablet leaves the Wanderer standing where they are.
  _stay(state) {
    return ['tablet', 'machine'].includes(RULES[this.room.kind].family) ? { ...state, p: this.state.p } : state;
  }

  get canUndo() {
    return !this.solved && !this.busy && this.undoStack.length > 0;
  }

  undo() {
    if (!this.canUndo) return false;
    const prev = this.undoStack.pop();
    this._stopMotion();
    this.state = this._stay(prev.state);
    this.facing = prev.facing;
    this.emit('hollow-fx', { fx: 'undo' });
    return true;
  }

  // Whether anything has changed since the chamber was entered. Some changes (a half-played tune)
  // leave no undo step behind, so this is asked separately from canUndo.
  get canReset() {
    if (this.solved || this.busy) return false;
    if (this._resetFor !== this.state) {
      this._resetFor = this.state;
      this._changed = JSON.stringify(this.state) !== JSON.stringify(this._stay(this.room.init));
    }
    return this._changed;
  }

  // Starting over can itself be undone, so it is always safe to press.
  reset() {
    if (!this.canReset) return false;
    this._remember();
    this._stopMotion();
    this.state = this._stay(cloneState(this.room.init));
    this.facing = 0;
    this.emit('hollow-fx', { fx: 'reset' });
    return true;
  }

  showHint() {
    if (this.busy) return null;
    if (this.solved) {
      this.hint = { cell: this.room.door, t: 0 };
      return this.hint;
    }
    if (this.anim) this._finishAnim();
    if (this.busy || this.solved) return null;
    const h = RULES[this.room.kind].hint(this.room, this.state);
    this.hintsUsed++;
    if (h.stuck || h.unsure) {
      this.hint = null;
      this.emit('hollow-hint', h);
      return h;
    }
    if (h.act !== undefined) this.hint = { cell: h.act, t: 0 };
    else if (h.cell !== undefined) this.hint = { cell: h.cell, dir: h.cellDir, t: 0 };
    else this.hint = { cell: this.state.p, dir: h.dir, t: 0 };
    this.emit('hollow-hint', {});
    return h;
  }

  leave() {
    if (this.fade) return;
    this._fadeTo(() => {
      this.over = true;
    });
  }

  _fadeTo(then) {
    this._stopMotion();
    this.fade = { t: 0, then };
  }

  // --- Simulation -------------------------------------------------------------

  update(dt, input = {}) {
    this.time += dt;
    for (const k of Object.keys(this.flash)) {
      this.flash[k] -= dt;
      if (this.flash[k] <= 0) delete this.flash[k];
    }
    if (this.hint) {
      this.hint.t += dt;
      if (this.hint.t > 5) this.hint = null;
    }
    if (this.solved) this.solvedT += dt;

    if (this.fade) {
      this.fade.t += dt;
      if (this.fade.then && this.fade.t >= FADE_TIME / 2) {
        const { then } = this.fade;
        this.fade.then = null;
        then();
        this.fade = this.over ? this.fade : { t: FADE_TIME / 2, then: null };
      }
      if (this.fade.t >= FADE_TIME && !this.over) this.fade = null;
      return;
    }

    this._updateMelody(dt);

    const { dir, diagonal } = directionFrom(input.mx || 0, input.my || 0, this.heldDir, this.diagonal);
    this.diagonal = diagonal;
    if (dir !== this.heldDir) {
      this.holdNeed = input.swipe && this.heldDir < 0 ? SWIPE_HOLD : HOLD_DELAY;
      if (dir >= 0) this.press(dir);
      this.heldDir = dir;
      this.holdT = 0;
    } else if (dir >= 0) {
      this.holdT += dt;
    }

    if (this.anim) {
      this.anim.t += dt;
      if (this.anim.t < this.anim.dur) return;
      const spare = this.anim.t - this.anim.dur;
      this._finishAnim();
      if (this.fade || this.over) return;
      this._next(dir, input.run);
      if (this.anim) this.anim.t = Math.min(spare, this.anim.dur * 0.5); // no hitch between steps
      return;
    }
    this._next(dir, input.run);
  }

  _next(dir, run) {
    if (this.queued >= 0) {
      const q = this.queued;
      this.queued = -1;
      const { tapped } = this;
      this.tapped = false;
      if (!this._tryMove(q, run)) {
        // Tapping something in the way spends a skill on it; merely walking into it never does.
        const wall = neighbor(this.room, this.state.p, q);
        if (tapped && !this.solved && RULES[this.room.kind].steps && RULES[this.room.kind].act?.(this.room, this.state, wall)) {
          this._use(wall);
          return;
        }
        this.route = [];
        this.emit('hollow-fx', { fx: 'bump' });
      }
    } else if (dir >= 0 && this.holdT >= this.holdNeed) {
      this._tryMove(dir, run);
    } else if (this.route.length) {
      if (!this._tryMove(this.route.shift(), true)) this.route = [];
      else return;
      if (this.routeAct >= 0) this._finishRoute();
    } else if (this.routeAct >= 0) {
      this._finishRoute();
    }
  }

  _finishRoute() {
    const i = this.routeAct;
    this.routeAct = -1;
    if (this.anim) this._finishAnim();
    if (this.busy) return;
    if ([0, 1, 2, 3].some((d) => neighbor(this.room, this.state.p, d) === i)) this._use(i);
  }

  _tryMove(dir, run) {
    this.facing = dir;
    const { room } = this;
    const from = this.state.p;
    const prev = this.state;
    let r;
    if (this.solved) {
      const n = neighbor(room, from, dir);
      if (n < 0 || this._blocked(n)) return false;
      const s = cloneState(this.state);
      s.p = n;
      r = { state: s, path: [n] };
    } else {
      r = RULES[room.kind].move(room, this.state, dir);
      if (!r) return false;
      if (r.push || !this._canStroll()) this._remember();
    }
    const path = [from, ...r.path];
    const slideMove = r.path.length > 1 || r.fx === 'slide';
    const per = slideMove ? SLIDE_TIME : run && !r.push ? RUN_STEP_TIME : STEP_TIME;
    this.anim = {
      t: 0, dur: Math.max(STEP_TIME * 0.7, per * Math.max(1, r.path.length)), path, push: r.push || null, twin: r.twin || null, slide: slideMove,
      got: r.got || [],
      prev,
    };
    this.twinFacing = r.twinDir ?? this.twinFacing;
    this.state = r.state;
    this.hint = null;
    this.stepCount++;
    this.emit('hollow-fx', { fx: r.fx || 'step' });
    if (r.got && r.got.length) this.emit('hollow-fx', { fx: 'ember' });
    return true;
  }

  _finishAnim() {
    this.anim = null;
    if (this.state.p === this.room.door) {
      this._checkSolved();
      this.advance();
      return;
    }
    this._checkSolved();
  }

  _checkSolved() {
    if (this.solved || !isSolved(this.room, this.state)) return;
    this.solved = true;
    this.solvedT = 0;
    this.undoStack = [];
    this.route = [];
    this.routeAct = -1;
    this.melody = null;
    this.hint = null;
    if (this.room.kind === SANCTUM) {
      const relic = makeRelic(this.room.seed, this.room.tier, this.type === 'deep' ? 'deep' : this.spec.kind, { p: this.hintsUsed === 0 ? 1 : 0 });
      this.emit('hollow-relic', { relic, run: this.type, floor: this.floor, spec: this.spec });
    } else {
      this.emit('room-solved', { kind: this.room.kind, index: this.index, run: this.type });
    }
  }

  advance() {
    const next = this.index + 1;
    if (this.type !== 'deep' && next >= this.spec.rooms.length) {
      this.leave();
      return;
    }
    this.emit('hollow-progress', { run: this.type, key: this.spec.key, index: next });
    this._fadeTo(() => this._load(next));
  }

  _updateMelody(dt) {
    if (!this.melody) return;
    const { seq, bells } = this.room.data;
    this.melody.t += dt;
    const k = Math.floor((this.melody.t - 0.25) / 0.46);
    if (k > this.melody.k && k >= 0) {
      this.melody.k = k;
      if (k >= seq.length) {
        this.melody = null;
        return;
      }
      this.flash[bells[seq[k]]] = 0.34;
      this.emit('hollow-fx', { fx: 'bell', bell: seq[k] });
    }
  }

  // Interpolated positions for drawing, in tiles.
  poseOf(path, k) {
    const { w } = this.room;
    const f = Math.max(0, Math.min(1, k)) * (path.length - 1);
    const a = path[Math.floor(f)];
    const b = path[Math.min(path.length - 1, Math.floor(f) + 1)];
    const m = f - Math.floor(f);
    return {
      x: (a % w) + ((b % w) - (a % w)) * m,
      y: Math.floor(a / w) + (Math.floor(b / w) - Math.floor(a / w)) * m,
    };
  }

  get progress() {
    return this.anim ? this.anim.t / this.anim.dur : 1;
  }

  playerPose() {
    return this.anim ? this.poseOf(this.anim.path, this.progress) : this.poseOf([this.state.p], 0);
  }

  twinPose() {
    if (this.room.kind !== KIND.TWIN && !RULES[this.room.kind].twin) return null;
    const tw = this.anim?.twin;
    return tw ? this.poseOf([tw.from, tw.to], this.progress) : this.poseOf([this.state.q], 0);
  }

  boxPoses() {
    if (this.room.kind !== KIND.STONES) return [];
    const push = this.anim?.push;
    return this.state.b.map((b, i) => (push && push.index === i ? this.poseOf([push.from, push.to], this.progress) : this.poseOf([b], 0)));
  }

  // 0 clear .. 1 fully dark
  get darkness() {
    if (!this.fade) return 0;
    const k = this.fade.t / (FADE_TIME / 2);
    return Math.max(0, Math.min(1, k <= 1 ? k : 2 - k));
  }
}
