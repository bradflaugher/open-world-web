// Shared foundations for every puzzle chamber (pure ES module, no DOM).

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
  CELL: 25, // part of a tablet: walk on it, or touch it from anywhere
});

export const SOLID = new Set([
  T.VOID, T.WALL, T.ROCK, T.PIT, T.DOOR, T.ENTRY, T.MIRROR, T.CRYSTAL, T.EMITTER, T.BRAZIER,
  T.BELL, T.ALTAR, T.HUB, T.SOURCE, T.LEVER, T.PEDESTAL, T.PILLAR,
]);

// Tiles the player can press Act on.
export const FIXTURE = new Set([T.MIRROR, T.BRAZIER, T.BELL, T.ALTAR, T.HUB, T.LEVER, T.PEDESTAL]);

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

export const int = (rng, lo, hi) => lo + Math.floor(rng() * (hi - lo + 1));
export const pick = (rng, arr) => arr[Math.floor(rng() * arr.length)];

export function shuffle(rng, arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

// Walled box with an interior of iw x ih, a doorway in the north wall and the way in to the south.
export function makeShell(kind, tier, iw, ih, floor = T.FLOOR, doorX = -1, entryX = -1) {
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

export function interior(room) {
  const out = [];
  for (let y = 1; y < room.h - 1; y++) {
    for (let x = 1; x < room.w - 1; x++) out.push(y * room.w + x);
  }
  return out;
}

export function flood(room, from, solid = (i) => SOLID.has(room.tiles[i])) {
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
export function wellConnected(room) {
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

export function walkStep(room, state, dir) {
  const n = neighbor(room, state.p, dir);
  if (n < 0 || SOLID.has(room.tiles[n])) return null;
  const s = cloneState(state);
  s.p = n;
  return { state: s, path: [n] };
}

// Generic breadth-first search over (state -> [move, nextState]); returns the first move.
export function bfsFirst(start, keyOf, expand, isGoal, cap = 60000) {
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
