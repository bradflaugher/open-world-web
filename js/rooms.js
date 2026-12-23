// Puzzle chambers for the Hollows (pure ES module, no DOM).
//
// Every chamber is a small tile grid plus a plain-JSON state. Each kind of chamber knows how to
// generate itself from a seed, move, act, tell when it is solved, and find a hint from *any*
// state the player has got it into. Generators only return chambers that are proven solvable.

import { mulberry32 } from './world.js';

export const KIND = Object.freeze({
  STONES: 'stones', // push boulders onto plates
  ICE: 'ice', // slide until something stops you
  MIRRORS: 'mirrors', // turn mirrors to carry light to crystals
  BRAZIERS: 'braziers', // each flame also flips its neighbours
  FOOTFALL: 'footfall', // cross every tile exactly once
  CHIMES: 'chimes', // listen, then play it back
  CHANNELS: 'channels', // turn stones until the water runs everywhere
  TWIN: 'twin', // a reflection walks when you walk
  TIDES: 'tides', // levers raise and lower the water
});

export const KINDS = Object.freeze(Object.values(KIND));
export const SANCTUM = 'sanctum';

export const T = Object.freeze({
  VOID: 0,
  WALL: 1,
  FLOOR: 2,
  ROCK: 3,
  PIT: 4,
  DOOR: 5,
  ENTRY: 6,
  PLATE: 7,
  ICE: 8,
  SNOW: 9,
  MIRROR: 10,
  CRYSTAL: 11,
  EMITTER: 12,
  BRAZIER: 13,
  BELL: 14,
  ALTAR: 15,
  HUB: 16,
  GROOVE: 17,
  SOURCE: 18,
  FADING: 19,
  TWIN_PLATE: 20,
  TIDE: 21,
  LEVER: 22,
  PEDESTAL: 23,
  PILLAR: 24,
});

const SOLID = new Set([
  T.VOID, T.WALL, T.ROCK, T.PIT, T.DOOR, T.ENTRY, T.MIRROR, T.CRYSTAL, T.EMITTER, T.BRAZIER,
  T.BELL, T.ALTAR, T.HUB, T.SOURCE, T.LEVER, T.PEDESTAL, T.PILLAR,
]);

// Tiles the player can press Act on.
const FIXTURE = new Set([T.MIRROR, T.BRAZIER, T.BELL, T.ALTAR, T.HUB, T.LEVER, T.PEDESTAL]);

export const DX = [0, 1, 0, -1]; // up, right, down, left
export const DY = [-1, 0, 1, 0];

export const isSolidTile = (t) => SOLID.has(t);
export const isFixtureTile = (t) => FIXTURE.has(t);

export function neighbor(room, i, dir) {
  const x = (i % room.w) + DX[dir];
  const y = Math.floor(i / room.w) + DY[dir];
  if (x < 0 || y < 0 || x >= room.w || y >= room.h) return -1;
  return y * room.w + x;
}

export function cloneState(s) {
  const out = {};
  for (const k of Object.keys(s)) out[k] = Array.isArray(s[k]) ? s[k].slice() : s[k];
  return out;
}

// --- Small seeded helpers --------------------------------------------------

const int = (rng, lo, hi) => lo + Math.floor(rng() * (hi - lo + 1));
const pick = (rng, arr) => arr[Math.floor(rng() * arr.length)];

function shuffle(rng, arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

// Walled box with an interior of iw x ih, a doorway in the north wall and the way in to the south.
function makeShell(kind, tier, iw, ih, floor = T.FLOOR, doorX = -1, entryX = -1) {
  const w = iw + 2;
  const h = ih + 2;
  const tiles = new Array(w * h).fill(floor);
  for (let x = 0; x < w; x++) {
    tiles[x] = T.WALL;
    tiles[(h - 1) * w + x] = T.WALL;
  }
  for (let y = 0; y < h; y++) {
    tiles[y * w] = T.WALL;
    tiles[y * w + w - 1] = T.WALL;
  }
  const dx = doorX > 0 ? doorX : (w - 1) >> 1;
  const ex = entryX > 0 ? entryX : (w - 1) >> 1;
  const door = dx;
  const entry = (h - 1) * w + ex;
  tiles[door] = T.DOOR;
  tiles[entry] = T.ENTRY;
  return {
    kind, tier, w, h, tiles, door, entry, start: entry - w, data: {}, init: null,
  };
}

function interior(room) {
  const out = [];
  for (let y = 1; y < room.h - 1; y++) {
    for (let x = 1; x < room.w - 1; x++) out.push(y * room.w + x);
  }
  return out;
}

function flood(room, from, solid = (i) => SOLID.has(room.tiles[i])) {
  const seen = new Uint8Array(room.w * room.h);
  const queue = [from];
  seen[from] = 1;
  for (let q = 0; q < queue.length; q++) {
    for (let d = 0; d < 4; d++) {
      const n = neighbor(room, queue[q], d);
      if (n < 0 || seen[n] || solid(n)) continue;
      seen[n] = 1;
      queue.push(n);
    }
  }
  return seen;
}

// Every fixture can be touched and the doorway can be walked to.
function wellConnected(room) {
  const seen = flood(room, room.start);
  if (!seen[room.door + room.w]) return false;
  for (let i = 0; i < room.tiles.length; i++) {
    if (!SOLID.has(room.tiles[i]) && !seen[i]) return false;
    if (!FIXTURE.has(room.tiles[i])) continue;
    let touched = false;
    for (let d = 0; d < 4; d++) {
      const n = neighbor(room, i, d);
      if (n >= 0 && seen[n]) touched = true;
    }
    if (!touched) return false;
  }
  return true;
}

// Shortest walk (list of directions) from a to any cell accepted by `goal`, or null.
export function walkPath(room, from, goal, solid) {
  if (goal(from)) return [];
  const prev = new Map([[from, null]]);
  const queue = [from];
  for (let q = 0; q < queue.length; q++) {
    for (let d = 0; d < 4; d++) {
      const n = neighbor(room, queue[q], d);
      if (n < 0 || prev.has(n) || solid(n)) continue;
      prev.set(n, { from: queue[q], d });
      if (goal(n)) {
        const out = [];
        for (let c = n; prev.get(c); c = prev.get(c).from) out.push(prev.get(c).d);
        return out.reverse();
      }
      queue.push(n);
    }
  }
  return null;
}

function walkStep(room, state, dir) {
  const n = neighbor(room, state.p, dir);
  if (n < 0 || SOLID.has(room.tiles[n])) return null;
  const s = cloneState(state);
  s.p = n;
  return { state: s, path: [n] };
}

// Generic breadth-first search over (state -> [move, nextState]); returns the first move.
function bfsFirst(start, keyOf, expand, isGoal, cap = 60000) {
  if (isGoal(start)) return { first: null, depth: 0 };
  const seen = new Set([keyOf(start)]);
  const queue = [{ s: start, first: null, depth: 0 }];
  for (let q = 0; q < queue.length && q < cap; q++) {
    const node = queue[q];
    for (const [move, next] of expand(node.s)) {
      const k = keyOf(next);
      if (seen.has(k)) continue;
      seen.add(k);
      const first = node.first ?? move;
      if (isGoal(next)) return { first, depth: node.depth + 1 };
      queue.push({ s: next, first, depth: node.depth + 1 });
    }
  }
  return null;
}

// --- 1. STONES: push boulders onto plates ----------------------------------

const regionQueue = new Int16Array(512);

function regionOf(room, boxes, from) {
  // Flood fill of where the player can walk, plus its smallest cell as a canonical name.
  // This is the solver's inner loop, so it works on flat arrays; the outer wall bounds it.
  if (!room._walls) room._walls = Uint8Array.from(room.tiles, (t) => (SOLID.has(t) ? 2 : 0));
  const seen = room._walls.slice();
  for (const b of boxes) seen[b] = 2;
  const { w } = room;
  let id = from;
  let tail = 0;
  regionQueue[tail++] = from;
  seen[from] = 1;
  for (let q = 0; q < tail; q++) {
    const c = regionQueue[q];
    if (c < id) id = c;
    if (seen[c - w] === 0) { seen[c - w] = 1; regionQueue[tail++] = c - w; }
    if (seen[c + 1] === 0) { seen[c + 1] = 1; regionQueue[tail++] = c + 1; }
    if (seen[c + w] === 0) { seen[c + w] = 1; regionQueue[tail++] = c + w; }
    if (seen[c - 1] === 0) { seen[c - 1] = 1; regionQueue[tail++] = c - 1; }
  }
  return { seen, id };
}

const stonesKey = (boxes, id) => boxes.reduce((k, b) => k * 256 + b, id);
const byNumber = (a, b) => a - b;

function genStones(rng, tier) {
  const n = tier < 1 ? 1 + int(rng, 0, 1) : tier < 4 ? 2 : tier < 8 ? 3 : int(rng, 3, 4);
  const iw = int(rng, 5, tier < 2 ? 6 : 7);
  const ih = int(rng, 5, tier < 3 ? 5 : 6);
  const room = makeShell(KIND.STONES, tier, iw, ih);
  const keep = new Set([room.start, room.start - room.w, room.door + room.w]);
  const cells = interior(room);
  // Scatter some small walls so pushes need thought.
  const blocks = int(rng, 2, 3 + Math.min(4, tier >> 1));
  for (let b = 0; b < blocks; b++) {
    const c = pick(rng, cells);
    if (!keep.has(c)) room.tiles[c] = T.ROCK;
    if (rng() < 0.4) {
      const c2 = neighbor(room, c, int(rng, 0, 3));
      if (c2 >= 0 && !keep.has(c2) && room.tiles[c2] === T.FLOOR) room.tiles[c2] = T.ROCK;
    }
  }
  if (!wellConnected(room)) return null;
  const spots = shuffle(rng, cells.filter((c) => room.tiles[c] === T.FLOOR && !keep.has(c)));
  if (spots.length < n + 8) return null;
  const goals = spots.slice(0, n).sort(byNumber);

  // Walk backwards from the solved position by pulling; breadth-first, so `depth` is the
  // true number of pushes the player will need.
  const target = 3 + Math.round(tier * 2.2);
  const queue = [];
  const seen = new Set();
  const enqueue = (boxes, from, depth) => {
    const { seen: reach, id } = regionOf(room, boxes, from);
    const k = stonesKey(boxes, id);
    if (seen.has(k)) return;
    seen.add(k);
    queue.push({ boxes, reach, depth });
  };
  for (const c of cells) {
    if (!SOLID.has(room.tiles[c]) && !goals.includes(c)) enqueue(goals, c, 0);
  }
  let best = null;
  const cap = 1800;
  for (let q = 0; q < queue.length && q < cap; q++) {
    const { boxes, reach, depth } = queue[q];
    if (depth > 0 && reach[room.start] === 1 && !boxes.includes(room.start)) {
      const off = boxes.filter((b) => !goals.includes(b)).length;
      if (off === n && (!best || depth > best.depth || (depth === best.depth && rng() < 0.35))) {
        best = { boxes, depth };
      }
    }
    if (depth >= target) continue;
    for (let bi = 0; bi < boxes.length; bi++) {
      for (let d = 0; d < 4; d++) {
        const stand = neighbor(room, boxes[bi], d);
        if (stand < 0 || reach[stand] !== 1) continue;
        const back = neighbor(room, stand, d);
        if (back < 0 || SOLID.has(room.tiles[back]) || boxes.includes(back)) continue;
        const next = boxes.slice();
        next[bi] = stand;
        next.sort(byNumber);
        enqueue(next, back, depth + 1);
      }
    }
  }
  if (!best || best.depth < Math.min(target, 2 + tier)) return null;
  for (const g of goals) room.tiles[g] = T.PLATE;
  room.data = { goals };
  room.par = best.depth;
  room.init = { p: room.start, b: best.boxes.slice() };
  return room;
}

function liveSquares(room) {
  // Squares from which a lone boulder can still reach some plate.
  if (room._live) return room._live;
  const live = new Uint8Array(room.tiles.length);
  const queue = [...room.data.goals];
  for (const g of queue) live[g] = 1;
  for (let q = 0; q < queue.length; q++) {
    for (let d = 0; d < 4; d++) {
      const from = neighbor(room, queue[q], d);
      if (from < 0 || live[from] || SOLID.has(room.tiles[from])) continue;
      const stand = neighbor(room, from, d);
      if (stand < 0 || SOLID.has(room.tiles[stand])) continue;
      live[from] = 1;
      queue.push(from);
    }
  }
  room._live = live;
  return live;
}

function hintStones(room, state) {
  const goals = room.data.goals;
  const live = liveSquares(room);
  const done = (boxes) => boxes.every((b) => goals.includes(b));
  const start = state.b.slice().sort(byNumber);
  const r0 = regionOf(room, start, state.p);
  const seen = new Set([stonesKey(start, r0.id)]);
  const queue = [{ boxes: start, reach: r0.seen, first: null }];
  const cap = 30000;
  let q = 0;
  for (; q < queue.length && q < cap; q++) {
    const { boxes, reach, first } = queue[q];
    for (let bi = 0; bi < boxes.length; bi++) {
      for (let d = 0; d < 4; d++) {
        const to = neighbor(room, boxes[bi], d);
        const stand = neighbor(room, boxes[bi], (d + 2) & 3);
        if (to < 0 || stand < 0 || reach[stand] !== 1 || !live[to] || boxes.includes(to)) continue;
        const next = boxes.slice();
        next[bi] = to;
        next.sort(byNumber);
        const { seen: nReach, id } = regionOf(room, next, boxes[bi]);
        const k = stonesKey(next, id);
        if (seen.has(k)) continue;
        seen.add(k);
        const f = first || { box: boxes[bi], d, stand };
        if (done(next)) {
          const walk = walkPath(room, state.p, (i) => i === f.stand, (i) => SOLID.has(room.tiles[i]) || start.includes(i));
          return { dir: walk && walk.length ? walk[0] : f.d, cell: f.box, cellDir: f.d };
        }
        queue.push({ boxes: next, reach: nReach, first: f });
      }
    }
  }
  return q >= cap ? { unsure: true } : { stuck: true };
}

const stones = {
  generate: genStones,
  move(room, state, dir) {
    const n = neighbor(room, state.p, dir);
    if (n < 0 || SOLID.has(room.tiles[n])) return null;
    const s = cloneState(state);
    const bi = state.b.indexOf(n);
    if (bi < 0) {
      s.p = n;
      return { state: s, path: [n] };
    }
    const to = neighbor(room, n, dir);
    if (to < 0 || SOLID.has(room.tiles[to]) || state.b.includes(to)) return null;
    s.p = n;
    s.b[bi] = to;
    return { state: s, path: [n], push: { index: bi, from: n, to }, fx: room.data.goals.includes(to) ? 'seat' : 'push' };
  },
  blocks: (room, state, i) => state.b.includes(i),
  solved: (room, state) => state.b.every((b) => room.data.goals.includes(b)),
  hint: hintStones,
};

// --- 2. ICE: slide until something stops you --------------------------------

const iceOpen = (room, state) => state.m === (1 << room.data.embers.length) - 1;

function slide(room, state, dir) {
  const s = cloneState(state);
  const path = [];
  const got = [];
  for (;;) {
    const n = neighbor(room, s.p, dir);
    if (n < 0) break;
    if (room.tiles[n] === T.DOOR && iceOpen(room, s)) {
      s.p = n;
      path.push(n);
      break;
    }
    if (SOLID.has(room.tiles[n])) break;
    s.p = n;
    path.push(n);
    const e = room.data.embers.indexOf(n);
    if (e >= 0 && !(s.m & (1 << e))) {
      s.m |= 1 << e;
      got.push(n);
    }
    if (room.tiles[n] === T.SNOW) break;
  }
  if (!path.length) return null;
  return { state: s, path, got, fx: 'slide' };
}

const iceKey = (s) => s.p * 16 + s.m;
const iceExpand = (room) => (s) => {
  const out = [];
  for (let d = 0; d < 4; d++) {
    const r = slide(room, s, d);
    if (r) out.push([d, r.state]);
  }
  return out;
};

function genIce(rng, tier) {
  const iw = Math.min(11, 7 + int(rng, 0, 1) * 2 + (tier > 3 ? 2 : 0));
  const ih = Math.min(9, 7 + (tier > 2 ? int(rng, 0, 2) : 0));
  const target = 3 + Math.min(11, Math.round(tier * 1.3));
  let best = null;
  for (let attempt = 0; attempt < 70; attempt++) {
    const dx = int(rng, 1, iw);
    const ex = int(rng, 1, iw);
    const room = makeShell(KIND.ICE, tier, iw, ih, T.ICE, dx, ex);
    const density = 0.1 + rng() * 0.12;
    for (const c of interior(room)) {
      if (c === room.start || c === room.door + room.w) continue;
      const r = rng();
      if (r < density) room.tiles[c] = T.ROCK;
      else if (r > 0.985) room.tiles[c] = T.SNOW;
    }
    const open = interior(room).filter((c) => room.tiles[c] === T.ICE && c !== room.start);
    const embers = tier < 1 ? 0 : tier < 4 ? int(rng, 0, 1) : int(rng, 1, 3);
    room.data = { embers: shuffle(rng, open).slice(0, embers) };
    room.init = { p: room.start, m: 0 };
    // Explore everything reachable; insist the way out can be found from (nearly) everywhere.
    const nodes = new Map();
    const queue = [{ s: room.init, depth: 0 }];
    nodes.set(iceKey(room.init), { depth: 0, back: [] });
    let goal = null;
    for (let q = 0; q < queue.length; q++) {
      const { s, depth } = queue[q];
      if (s.p === room.door) {
        if (!goal) goal = { depth, key: iceKey(s) };
        continue;
      }
      for (const [, next] of iceExpand(room)(s)) {
        const k = iceKey(next);
        if (!nodes.has(k)) {
          nodes.set(k, { depth: depth + 1, back: [] });
          queue.push({ s: next, depth: depth + 1 });
        }
        nodes.get(k).back.push(iceKey(s));
      }
    }
    if (!goal || goal.depth < 2) continue;
    const alive = new Set([goal.key]);
    const stack = [goal.key];
    while (stack.length) {
      for (const k of nodes.get(stack.pop()).back) {
        if (!alive.has(k)) {
          alive.add(k);
          stack.push(k);
        }
      }
    }
    const dead = 1 - alive.size / nodes.size;
    const score = -Math.abs(goal.depth - target) - dead * 4;
    if (!best || score > best.score) best = { room, score, par: goal.depth };
    if (best.score > -0.4) break;
  }
  if (!best) return null;
  best.room.par = best.par;
  return best.room;
}

const ice = {
  generate: genIce,
  move: slide,
  solved: (room, state) => state.p === room.door,
  doorOpen: iceOpen,
  hint(room, state) {
    const r = bfsFirst(state, iceKey, iceExpand(room), (s) => s.p === room.door);
    return r ? { dir: r.first } : { stuck: true };
  },
};

// --- 3. MIRRORS: carry the light to every crystal ---------------------------

// Orientation 0 is "/" and 1 is "\". Directions: 0 up, 1 right, 2 down, 3 left.
const bounce = (dir, o) => (o === 0 ? [1, 0, 3, 2][dir] : [3, 2, 1, 0][dir]);

export function traceBeams(room, state) {
  const { emitters, crystals, mirrors } = room.data;
  const segs = [];
  const lit = new Set();
  for (const e of emitters) {
    let i = e.i;
    let dir = e.d;
    for (let guard = 0; guard < 400; guard++) {
      const n = neighbor(room, i, dir);
      if (n < 0) break;
      const t = room.tiles[n];
      if (t === T.CRYSTAL) lit.add(n); // light passes straight through crystal
      const mi = mirrors.indexOf(n);
      const blocked = SOLID.has(t) && t !== T.CRYSTAL && mi < 0;
      segs.push({ i: n, in: dir, out: blocked ? -1 : mi >= 0 ? bounce(dir, state.o[mi]) : dir });
      if (blocked) break;
      if (mi >= 0) dir = bounce(dir, state.o[mi]);
      i = n;
      if (guard > 60 && n === neighbor(room, e.i, e.d) && dir === e.d) break; // closed loop
    }
  }
  return { segs, lit, done: crystals.every((c) => lit.has(c)) };
}

function genMirrors(rng, tier) {
  const iw = tier < 2 ? 7 : 9 + (tier > 4 ? 2 : 0);
  const ih = tier < 2 ? 7 : 8 + (tier > 6 ? 1 : 0);
  const room = makeShell(KIND.MIRRORS, tier, iw, ih);
  const keep = new Set([room.start, room.start - room.w, room.door + room.w]);
  const lightPath = new Set();
  const mirrors = [];
  const solution = [];
  const crystals = [];
  const emitters = [];
  const beams = tier < 5 ? 1 : 2;
  for (let b = 0; b < beams; b++) {
    const left = b === 0 ? rng() < 0.5 : emitters[0].d === 3;
    const row = int(rng, 2, room.h - 3);
    const e = { i: row * room.w + (left ? 0 : room.w - 1), d: left ? 1 : 3 };
    if (room.tiles[e.i] !== T.WALL) return null;
    let i = e.i;
    let dir = e.d;
    const bends = (beams === 2 ? 2 : 2 + (tier > 0 ? 1 : 0)) + int(rng, 0, Math.min(3, tier >> 1));
    for (let m = 0; m <= bends; m++) {
      const cells = [];
      for (let n = neighbor(room, i, dir); n >= 0 && room.tiles[n] === T.FLOOR; n = neighbor(room, n, dir)) cells.push(n);
      const last = m === bends;
      const spots = cells.map((c, k) => k).filter((k) => k >= 1 && !lightPath.has(cells[k]) && !keep.has(cells[k]));
      if (!spots.length) return null;
      const k = last ? spots[spots.length - 1] : pick(rng, spots);
      for (let j = 0; j < k; j++) lightPath.add(cells[j]);
      if (last) {
        room.tiles[cells[k]] = T.CRYSTAL;
        crystals.push(cells[k]);
      } else {
        const o = int(rng, 0, 1);
        room.tiles[cells[k]] = T.MIRROR;
        mirrors.push(cells[k]);
        solution.push(o);
        i = cells[k];
        dir = bounce(dir, o);
      }
    }
    room.tiles[e.i] = T.EMITTER;
    emitters.push(e);
  }
  const real = mirrors.length;
  // A second crystal somewhere along the light, which passes through it.
  if (tier >= 3) {
    const mid = shuffle(rng, [...lightPath]).find((c) => !keep.has(c) && room.tiles[c] === T.FLOOR);
    if (mid !== undefined) {
      room.tiles[mid] = T.CRYSTAL;
      crystals.push(mid);
    }
  }
  // Decoy mirrors away from the true path.
  const spare = shuffle(rng, interior(room).filter((c) => room.tiles[c] === T.FLOOR && !lightPath.has(c) && !keep.has(c)));
  for (const c of spare.slice(0, 1 + Math.min(4, tier >> 1))) {
    room.tiles[c] = T.MIRROR;
    mirrors.push(c);
    solution.push(int(rng, 0, 1));
  }
  // Linked mirrors share a mark and turn together.
  const group = mirrors.map((_, k) => k);
  if (tier >= 2) {
    const order = shuffle(rng, mirrors.map((_, k) => k));
    const links = Math.min(3, 1 + (tier >> 2));
    for (let g = 0; g < links && order.length >= 2; g++) {
      const [a, b] = [order.pop(), order.pop()];
      group[b] = group[a];
      if (tier >= 5 && order.length && rng() < 0.5) group[order.pop()] = group[a];
    }
  }
  room.data = { mirrors, crystals, emitters, group, solution };
  if (!wellConnected(room)) return null;
  const flips = mirrors.map(() => (rng() < 0.6 ? 1 : 0));
  const o = solution.map((v, k) => v ^ flips[group[k]]);
  room.init = { p: room.start, o };
  if (traceBeams(room, room.init).done) return null;
  const wrong = new Set(group.filter((g, k) => k < real && flips[g]));
  if (tier > 0 && wrong.size < 2) return null;
  room.par = wrong.size;
  return room;
}

const mirrorsKind = {
  generate: genMirrors,
  move: walkStep,
  act(room, state, i) {
    const k = room.data.mirrors.indexOf(i);
    if (k < 0) return null;
    const s = cloneState(state);
    const before = traceBeams(room, state).lit.size;
    s.o = s.o.map((v, j) => (room.data.group[j] === room.data.group[k] ? v ^ 1 : v));
    const after = traceBeams(room, s).lit.size;
    return { state: s, fx: after > before ? 'crystal' : 'turn' };
  },
  solved: (room, state) => traceBeams(room, state).done,
  hint(room, state) {
    const { mirrors, solution, group } = room.data;
    // Prefer the first wrong mirror the light actually meets.
    const met = traceBeams(room, state).segs.map((s) => mirrors.indexOf(s.i)).filter((k) => k >= 0);
    for (const k of [...met, ...mirrors.keys()]) {
      if (state.o[k] !== solution[k]) return { act: mirrors[k] };
    }
    return { act: mirrors[group[0]] };
  },
};

// --- 4. BRAZIERS: every flame flips its neighbours ---------------------------

function genBraziers(rng, tier) {
  const [nx, ny] = tier < 1 ? [2, 2] : tier < 2 ? [3, 2] : tier < 5 ? [3, 3] : tier < 7 ? [4, 3] : [4, 4];
  const room = makeShell(KIND.BRAZIERS, tier, nx * 2 + 1, ny * 2 + 1);
  const at = (x, y) => (2 + y * 2) * room.w + 2 + x * 2;
  const fires = [];
  for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) fires.push(at(x, y));
  const links = fires.map(() => []);
  const joins = [];
  const keepLink = tier < 2 ? 1 : 0.72 + rng() * 0.25;
  for (let y = 0; y < ny; y++) {
    for (let x = 0; x < nx; x++) {
      const a = y * nx + x;
      for (const [ox, oy] of [[1, 0], [0, 1]]) {
        if (x + ox >= nx || y + oy >= ny || rng() > keepLink) continue;
        const b = (y + oy) * nx + x + ox;
        links[a].push(b);
        links[b].push(a);
        joins.push({ i: at(x, y) + ox + oy * room.w, v: oy === 1 });
      }
    }
  }
  for (const f of fires) room.tiles[f] = T.BRAZIER;
  const total = fires.length;
  const k = Math.min(total, tier < 1 ? 2 : 2 + Math.round(tier * 0.7));
  const presses = shuffle(rng, fires.map((_, i) => i)).slice(0, k);
  const need = fires.map((_, i) => (presses.includes(i) ? 1 : 0));
  const lit = fires.map(() => 1);
  for (const p of presses) for (const j of [p, ...links[p]]) lit[j] ^= 1;
  if (lit.every(Boolean)) return null;
  room.data = { fires, links, joins };
  room.init = { p: room.start, lit, need };
  room.par = k;
  return wellConnected(room) ? room : null;
}

const braziers = {
  generate: genBraziers,
  move: walkStep,
  act(room, state, i) {
    const k = room.data.fires.indexOf(i);
    if (k < 0) return null;
    const s = cloneState(state);
    for (const j of [k, ...room.data.links[k]]) s.lit[j] ^= 1;
    s.need[k] ^= 1;
    return { state: s, fx: 'flame' };
  },
  solved: (room, state) => state.lit.every(Boolean),
  hint: (room, state) => ({ act: room.data.fires[state.need.indexOf(1)] }),
};

// --- 5. FOOTFALL: cross every tile exactly once ------------------------------

function genFootfall(rng, tier) {
  const n = 4 + Math.min(3, Math.round(tier * 0.45));
  const iw = n + (tier > 1 ? int(rng, 0, 1) : 0);
  const ih = n + 1; // last row only holds the safe landing
  const ex = int(rng, 1, iw);
  const dx = int(rng, 1, iw);
  let best = null;
  const holes = 0.06 + rng() * 0.16;
  for (let attempt = 0; attempt < 24; attempt++) {
    const room = makeShell(KIND.FOOTFALL, tier, iw, ih, T.FADING, dx, ex);
    for (let x = 1; x < room.w - 1; x++) {
      const i = (room.h - 2) * room.w + x;
      room.tiles[i] = i === room.start ? T.FLOOR : T.PIT;
    }
    for (const c of interior(room)) {
      if (room.tiles[c] === T.FADING && c !== room.start - room.w && c !== room.door + room.w && rng() < holes) {
        room.tiles[c] = T.PIT;
      }
    }
    // Wander, preferring cells with few ways out, and keep the longest walk.
    const seen = new Set();
    const path = [];
    let at = room.start - room.w;
    const exits = (c) => [0, 1, 2, 3].map((d) => neighbor(room, c, d)).filter((m) => room.tiles[m] === T.FADING && !seen.has(m));
    let forks = 0;
    while (at !== undefined) {
      seen.add(at);
      path.push(at);
      const opts = exits(at);
      if (opts.length > 1) forks++;
      opts.sort((a, b) => exits(a).length - exits(b).length || a - b);
      at = opts.length > 1 && rng() < 0.22 ? pick(rng, opts) : opts[0];
    }
    if (!seen.has(room.door + room.w)) continue;
    const score = path.length + forks * 0.4;
    if (!best || score > best.score) best = { room, path, score };
  }
  if (!best || best.path.length < iw * n * 0.66) return null;
  const { room, path } = best;
  const walked = new Set(path);
  room.tiles.forEach((t, i) => {
    if (t === T.FADING && !walked.has(i)) room.tiles[i] = T.PIT;
  });
  room.data = { path, total: path.length };
  room.init = { p: room.start, v: [] };
  room.par = path.length;
  return room;
}

function hintFootfall(room, state) {
  const { path, total } = room.data;
  const v = state.v;
  const dirTo = (from, to) => [0, 1, 2, 3].find((d) => neighbor(room, from, d) === to);
  if (v.every((c, i) => c === path[i])) return { dir: dirTo(state.p, path[v.length]) };
  // Off the known walk: search for another one from here.
  const seen = new Set(v);
  let budget = 40000;
  const exits = (c) => [0, 1, 2, 3].map((d) => neighbor(room, c, d)).filter((m) => m >= 0 && room.tiles[m] === T.FADING && !seen.has(m));
  const reachable = (from) => {
    const mark = new Set([from]);
    const stack = [from];
    while (stack.length) for (const m of exits(stack.pop())) if (!mark.has(m)) { mark.add(m); stack.push(m); }
    return mark.size - 1;
  };
  const search = (at, count) => {
    if (count === total) return true;
    if (budget-- <= 0 || reachable(at) !== total - count) return false;
    const opts = exits(at).sort((a, b) => exits(a).length - exits(b).length);
    for (const m of opts) {
      seen.add(m);
      if (search(m, count + 1)) return m;
      seen.delete(m);
    }
    return false;
  };
  const m = search(state.p, v.length);
  if (m) return { dir: dirTo(state.p, m) };
  return budget <= 0 ? { unsure: true } : { stuck: true };
}

const footfall = {
  generate: genFootfall,
  move(room, state, dir) {
    const n = neighbor(room, state.p, dir);
    if (n < 0 || room.tiles[n] !== T.FADING || state.v.includes(n)) return null;
    const s = cloneState(state);
    s.p = n;
    s.v.push(n);
    return { state: s, path: [n], fx: 'crumble' };
  },
  blocks: (room, state, i) => state.v.includes(i) && i !== state.p,
  solved: (room, state) => state.v.length === room.data.total,
  hint: hintFootfall,
};

// --- 6. CHIMES: listen, then play it back -------------------------------------

function genChimes(rng, tier) {
  const room = makeShell(KIND.CHIMES, tier, 7, 7);
  const c = 4 * room.w + 4;
  const slots = [[-2, -1], [2, -1], [-2, 1], [2, 1], [-1, -3], [1, -3]];
  const n = Math.min(6, 3 + Math.floor((tier + 1) / 2));
  const bells = slots.slice(0, n).map(([x, y]) => c + y * room.w + x);
  for (const b of bells) room.tiles[b] = T.BELL;
  room.tiles[c] = T.ALTAR;
  const len = Math.min(9, 3 + Math.round(tier * 0.7));
  const seq = [];
  while (seq.length < len) {
    const b = int(rng, 0, n - 1);
    if (seq.length && seq[seq.length - 1] === b && rng() < 0.8) continue;
    seq.push(b);
  }
  if (new Set(seq).size < 2) return null;
  // From the deeper tiers on, some altars want the tune backwards.
  const reverse = tier >= 4 && rng() < 0.4;
  room.data = { bells, altar: c, seq, reverse };
  room.init = { p: room.start, k: 0 };
  room.par = len;
  return room;
}

const wanted = (room, k) => {
  const { seq, reverse } = room.data;
  return reverse ? seq[seq.length - 1 - k] : seq[k];
};

const chimes = {
  generate: genChimes,
  move: walkStep,
  act(room, state, i) {
    if (i === room.data.altar) return { state, fx: 'play', noUndo: true };
    const b = room.data.bells.indexOf(i);
    if (b < 0) return null;
    const s = cloneState(state);
    const right = wanted(room, s.k) === b;
    s.k = right ? s.k + 1 : wanted(room, 0) === b ? 1 : 0;
    return { state: s, fx: right ? 'bell' : 'wrong', bell: b, noUndo: true };
  },
  solved: (room, state) => state.k >= room.data.seq.length,
  hint: (room, state) => ({ act: room.data.bells[wanted(room, state.k)] }),
};

// --- 7. CHANNELS: turn the stones until the water runs everywhere --------------

// Mouths are bit flags: 1 north, 2 east, 4 south, 8 west.
const turnMask = (m) => ((m << 1) | (m >> 3)) & 15;

export function wetHubs(room, state) {
  const { hubs, nx, ny, root } = room.data;
  const wet = new Set();
  if (!(state.m[root] & 8)) return wet;
  wet.add(root);
  const stack = [root];
  while (stack.length) {
    const k = stack.pop();
    const x = k % nx;
    const y = Math.floor(k / nx);
    for (let d = 0; d < 4; d++) {
      if (!(state.m[k] & (1 << d))) continue;
      const ox = x + DX[d];
      const oy = y + DY[d];
      if (ox < 0 || oy < 0 || ox >= nx || oy >= ny) continue;
      const o = oy * nx + ox;
      if (wet.has(o) || !(state.m[o] & (1 << ((d + 2) & 3)))) continue;
      wet.add(o);
      stack.push(o);
    }
  }
  return hubs.length ? wet : new Set();
}

function genChannels(rng, tier) {
  const [nx, ny] = tier < 1 ? [2, 2] : tier < 2 ? [3, 2] : tier < 5 ? [3, 3] : tier < 8 ? [4, 3] : [4, 4];
  const room = makeShell(KIND.CHANNELS, tier, nx * 2 + 1, ny * 2 + 1);
  const at = (x, y) => (2 + y * 2) * room.w + 2 + x * 2;
  const hubs = [];
  for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) hubs.push(at(x, y));
  const rootRow = int(rng, 0, ny - 1);
  const root = rootRow * nx;
  const sol = hubs.map(() => 0);
  sol[root] = 8;
  // Random spanning tree: grow from a random tip so channels wind.
  const tree = [root];
  const inTree = new Set(tree);
  const order = [root];
  while (inTree.size < hubs.length) {
    const k = rng() < 0.65 ? tree[tree.length - 1] : pick(rng, tree);
    const opts = [];
    for (let d = 0; d < 4; d++) {
      const x = (k % nx) + DX[d];
      const y = Math.floor(k / nx) + DY[d];
      if (x >= 0 && y >= 0 && x < nx && y < ny && !inTree.has(y * nx + x)) opts.push([d, y * nx + x]);
    }
    if (!opts.length) {
      tree.splice(tree.indexOf(k), 1);
      continue;
    }
    const [d, o] = pick(rng, opts);
    sol[k] |= 1 << d;
    sol[o] |= 1 << ((d + 2) & 3);
    inTree.add(o);
    tree.push(o);
    order.push(o);
  }
  for (const h of hubs) room.tiles[h] = T.HUB;
  const joins = [];
  for (let y = 0; y < ny; y++) {
    for (let x = 0; x < nx; x++) {
      if (x + 1 < nx) joins.push({ i: at(x, y) + 1, v: false, a: y * nx + x, b: y * nx + x + 1 });
      if (y + 1 < ny) joins.push({ i: at(x, y) + room.w, v: true, a: y * nx + x, b: (y + 1) * nx + x });
    }
  }
  const src = at(0, rootRow) - 2;
  room.tiles[src] = T.SOURCE;
  joins.push({ i: src + 1, v: false, a: -1, b: root });
  for (const j of joins) room.tiles[j.i] = T.GROOVE;
  const m = sol.map((v) => {
    let r = v;
    for (let k = int(rng, 0, 3); k > 0; k--) r = turnMask(r);
    return r;
  });
  room.data = { hubs, nx, ny, root, sol, order, joins };
  room.init = { p: room.start, m };
  if (m.filter((v, k) => v !== sol[k]).length < hubs.length * 0.5) return null;
  if (wetHubs(room, room.init).size === hubs.length) return null;
  room.par = m.reduce((n, v, k) => {
    let r = v;
    let c = 0;
    while (r !== sol[k]) { r = turnMask(r); c++; }
    return n + c;
  }, 0);
  return wellConnected(room) ? room : null;
}

const channels = {
  generate: genChannels,
  move: walkStep,
  act(room, state, i) {
    const k = room.data.hubs.indexOf(i);
    if (k < 0) return null;
    const s = cloneState(state);
    const before = wetHubs(room, state).size;
    s.m[k] = turnMask(s.m[k]);
    return { state: s, fx: wetHubs(room, s).size > before ? 'flow' : 'turn' };
  },
  solved: (room, state) => wetHubs(room, state).size === room.data.hubs.length,
  hint(room, state) {
    const k = room.data.order.find((j) => state.m[j] !== room.data.sol[j]);
    return { act: room.data.hubs[k] };
  },
};

// --- 8. TWIN: a reflection walks when you walk ----------------------------------

export const TWIN_MAPS = {
  flipX: [0, 3, 2, 1],
  flipY: [2, 1, 0, 3],
  both: [2, 3, 0, 1],
};

function twinMove(room, state, dir) {
  const n = neighbor(room, state.p, dir);
  const td = TWIN_MAPS[room.data.mode][dir];
  const q = neighbor(room, state.q, td);
  const pOk = n >= 0 && !SOLID.has(room.tiles[n]);
  const qOk = q >= 0 && !SOLID.has(room.tiles[q]);
  if (!pOk && !qOk) return null;
  const s = cloneState(state);
  if (pOk) s.p = n;
  if (qOk) s.q = q;
  return { state: s, path: pOk ? [n] : [], twin: qOk ? { from: state.q, to: q } : null, twinDir: td, fx: 'twin' };
}

const twinKey = (s) => s.p * 256 + s.q;
const twinExpand = (room) => (s) => {
  const out = [];
  for (let d = 0; d < 4; d++) {
    const r = twinMove(room, s, d);
    if (r) out.push([d, r.state]);
  }
  return out;
};

function genTwin(rng, tier) {
  const half = tier < 2 ? 4 : 5;
  const ih = tier < 3 ? 5 : tier < 6 ? 6 : 7;
  const iw = half * 2 + 1;
  const mineLeft = rng() < 0.5;
  const mid = half + 1;
  const col = mineLeft ? int(rng, 1, half) : int(rng, mid + 1, iw);
  const col2 = mineLeft ? int(rng, 1, half) : int(rng, mid + 1, iw);
  const target = 5 + Math.round(tier * 2);
  let best = null;
  for (let attempt = 0; attempt < 14; attempt++) {
    const room = makeShell(KIND.TWIN, tier, iw, ih, T.FLOOR, col2, col);
    for (let y = 1; y <= ih; y++) room.tiles[y * room.w + mid] = T.PIT;
    const twinStart = Math.floor(room.start / room.w) * room.w + (iw + 1 - (room.start % room.w));
    const density = 0.1 + rng() * 0.14;
    for (const c of interior(room)) {
      if (room.tiles[c] === T.FLOOR && c !== room.start && c !== twinStart && c !== room.door + room.w && rng() < density) {
        room.tiles[c] = T.ROCK;
      }
    }
    if (!flood(room, room.start)[room.door + room.w]) continue;
    room.data = { mode: tier < 2 ? 'flipX' : pick(rng, ['flipX', 'flipY', 'both']), mineLeft };
    room.init = { p: room.start, q: twinStart };
    const seen = new Set([twinKey(room.init)]);
    const queue = [{ s: room.init, depth: 0 }];
    for (let q = 0; q < queue.length; q++) {
      for (const [, next] of twinExpand(room)(queue[q].s)) {
        const k = twinKey(next);
        if (seen.has(k)) continue;
        seen.add(k);
        queue.push({ s: next, depth: queue[q].depth + 1 });
      }
    }
    const reach = Math.min(target, queue[queue.length - 1].depth);
    const goal = pick(rng, queue.filter((e) => e.depth === reach));
    if (reach < 3) continue;
    if (!best || reach > best.reach) best = { room, reach, goal: goal.s };
    if (reach === target) break;
  }
  if (!best || best.reach < Math.min(target, 4)) return null;
  const { room, goal, reach } = best;
  room.tiles[goal.p] = T.PLATE;
  room.tiles[goal.q] = T.TWIN_PLATE;
  room.data.plates = [goal.p, goal.q];
  room.par = reach;
  return room;
}

const twin = {
  generate: genTwin,
  move: twinMove,
  solved: (room, state) => state.p === room.data.plates[0] && state.q === room.data.plates[1],
  hint(room, state) {
    const r = bfsFirst(state, twinKey, twinExpand(room), (s) => twin.solved(room, s));
    return r ? { dir: r.first } : { stuck: true };
  },
};

// --- 9. TIDES: levers raise and lower the water ----------------------------------

export function tideHigh(room, state, i) {
  const t = room.data.tide[i];
  return t ? (((state.w >> t.g) & 1) ^ t.f) === 1 : false;
}

function tideMove(room, state, dir) {
  const n = neighbor(room, state.p, dir);
  if (n < 0) return null;
  if (n !== room.door && (SOLID.has(room.tiles[n]) || tideHigh(room, state, n))) return null;
  const s = cloneState(state);
  s.p = n;
  return { state: s, path: [n] };
}

function tideAct(room, state, i) {
  const mask = room.data.levers[i];
  if (!mask) return null;
  const s = cloneState(state);
  s.w ^= mask;
  if (tideHigh(room, s, s.p)) return null; // never wash the wanderer away
  return { state: s, fx: 'tide' };
}

const tideKey = (s) => s.p * 8 + s.w;
const tideExpand = (room) => (s) => {
  const out = [];
  for (let d = 0; d < 4; d++) {
    const r = tideMove(room, s, d);
    if (r) out.push([{ dir: d }, r.state]);
    const n = neighbor(room, s.p, d);
    if (n >= 0 && room.data.levers[n]) {
      const a = tideAct(room, s, n);
      if (a) out.push([{ act: n }, a.state]);
    }
  }
  return out;
};

// Fewest lever pulls to reach the doorway (0-1 search: walking is free).
function tidePulls(room) {
  const seen = new Set();
  let layer = [room.init];
  for (let pulls = 0; pulls < 40 && layer.length; pulls++) {
    const next = [];
    const stack = layer;
    while (stack.length) {
      const s = stack.pop();
      const k = tideKey(s);
      if (seen.has(k)) continue;
      seen.add(k);
      if (s.p === room.door) return pulls;
      for (const [m, n] of tideExpand(room)(s)) (m.act === undefined ? stack : next).push(n);
    }
    layer = next;
  }
  return -1;
}

function genTides(rng, tier) {
  const cx = tier < 2 ? 2 : 3;
  const cy = tier < 1 ? 2 : 3;
  const groups = tier < 1 ? 1 : tier < 4 ? 2 : 3;
  const target = 2 + Math.round(tier * 0.8);
  const iw = cx * 4 - 1;
  const ih = cy * 3 - 1;
  let best = null;
  for (let attempt = 0; attempt < (tier < 4 ? 160 : 600); attempt++) {
    const doorC = int(rng, 0, cx - 1);
    const entryC = int(rng, 0, cx - 1);
    const room = makeShell(KIND.TIDES, tier, iw, ih, T.FLOOR, doorC * 4 + 2, entryC * 4 + 2);
    const tide = {};
    const levers = {};
    for (let y = 1; y <= ih; y++) {
      for (let x = 1; x <= iw; x++) if (x % 4 === 0 || y % 3 === 0) room.tiles[y * room.w + x] = T.ROCK;
    }
    const gate = (i) => {
      const r = rng();
      if (r < 0.12) return;
      if (r < 0.24) {
        room.tiles[i] = T.FLOOR;
        return;
      }
      room.tiles[i] = T.TIDE;
      tide[i] = { g: int(rng, 0, groups - 1), f: int(rng, 0, 1) };
    };
    for (let y = 0; y < cy; y++) {
      for (let x = 0; x < cx; x++) {
        const ox = x * 4 + 1;
        const oy = y * 3 + 1;
        const upper = int(rng, 0, 1);
        if (x + 1 < cx) gate((oy + upper) * room.w + ox + 3);
        if (y + 1 < cy) gate((oy + 2) * room.w + ox + 1);
        if (rng() < 0.62) {
          const i = (oy + (1 - upper)) * room.w + ox + (rng() < 0.5 ? 0 : 2);
          if (i === room.start) continue;
          room.tiles[i] = T.LEVER;
          let mask = 1 << int(rng, 0, groups - 1);
          if (tier >= 5 && rng() < 0.4) mask |= 1 << int(rng, 0, groups - 1);
          levers[i] = mask;
        }
      }
    }
    room.data = { tide, levers };
    room.init = { p: room.start, w: 0 };
    const pulls = tidePulls(room);
    if (pulls < 1) continue;
    const score = -Math.abs(pulls - target);
    if (!best || score > best.score) best = { room, score, pulls };
    if (score === 0) break;
  }
  if (!best) return null;
  best.room.par = best.pulls;
  return best.room;
}

const tides = {
  generate: genTides,
  move: tideMove,
  act: tideAct,
  blocks: (room, state, i) => tideHigh(room, state, i),
  solved: (room, state) => state.p === room.door,
  doorOpen: () => true,
  hint(room, state) {
    const r = bfsFirst(state, tideKey, tideExpand(room), (s) => s.p === room.door);
    return r ? r.first : { stuck: true };
  },
};

// --- SANCTUM: a quiet place at the end, with a keepsake -----------------------------

const sanctum = {
  generate(rng, tier) {
    const room = makeShell(SANCTUM, tier, 7, 7);
    const c = 4 * room.w + 4;
    room.tiles[c] = T.PEDESTAL;
    for (const [x, y] of [[-2, -2], [2, -2], [-2, 2], [2, 2]]) room.tiles[c + y * room.w + x] = T.PILLAR;
    room.data = { pedestal: c };
    room.init = { p: room.start, taken: 0 };
    room.par = 1;
    return room;
  },
  move: walkStep,
  act(room, state, i) {
    if (i !== room.data.pedestal || state.taken) return null;
    const s = cloneState(state);
    s.taken = 1;
    return { state: s, fx: 'relic', noUndo: true };
  },
  solved: (room, state) => state.taken === 1,
  hint: (room) => ({ act: room.data.pedestal }),
};

export const RULES = {
  [KIND.STONES]: stones,
  [KIND.ICE]: ice,
  [KIND.MIRRORS]: mirrorsKind,
  [KIND.BRAZIERS]: braziers,
  [KIND.FOOTFALL]: footfall,
  [KIND.CHIMES]: chimes,
  [KIND.CHANNELS]: channels,
  [KIND.TWIN]: twin,
  [KIND.TIDES]: tides,
  [SANCTUM]: sanctum,
};

export const MAX_TIER = 9;

export function makeRoom(kind, tier, seed) {
  const rules = RULES[kind];
  const rng = mulberry32(seed >>> 0);
  for (let t = Math.max(0, Math.min(MAX_TIER, tier)); t >= 0; t--) {
    for (let attempt = 0; attempt < 120; attempt++) {
      const room = rules.generate(rng, t);
      if (room) {
        room.seed = seed >>> 0;
        return room;
      }
    }
  }
  throw new Error(`could not build a ${kind} chamber from seed ${seed}`);
}

export const isSolved = (room, state) => RULES[room.kind].solved(room, state);

export function isDoorOpen(room, state, solved) {
  if (solved) return true;
  return RULES[room.kind].doorOpen ? RULES[room.kind].doorOpen(room, state) : false;
}

// What stands in the way when simply walking about (before the chamber is solved).
export function isBlocked(room, state, i) {
  if (SOLID.has(room.tiles[i])) return true;
  const { blocks } = RULES[room.kind];
  return blocks ? blocks(room, state, i) : false;
}

// Once solved, the floor settles: boulders sink flush, faded tiles return.
export function isBlockedAfter(room, i) {
  const t = room.tiles[i];
  if (t === T.DOOR) return false;
  if (t === T.PIT && room.kind === KIND.FOOTFALL) return false;
  return SOLID.has(t);
}
