// Trails: chambers where the puzzle is how you are allowed to move (pure ES module, no DOM).
//
// Each entry is one rule of motion. A shared breadth-first search proves every chamber can be
// finished, measures how deep it is, and finds hints from wherever the player has got to.

import {
  T, DX, DY, SOLID, neighbor, int, pick, shuffle, makeShell, interior, walkPath,
} from './kit.js';

const opp = (d) => (d + 2) & 3;
const keyOf = (s) => Object.values(s).join('|');
const xy = (room, i) => [i % room.w, Math.floor(i / room.w)];

export function search(start, expand, goal, { key = keyOf, cap = 60000 } = {}) {
  if (goal(start)) return { path: [] };
  const seen = new Set([key(start)]);
  const queue = [{ s: start, up: -1, move: null }];
  for (let q = 0; q < queue.length; q++) {
    if (q >= cap) return { capped: true };
    for (const [move, next] of expand(queue[q].s)) {
      const k = key(next);
      if (seen.has(k)) continue;
      seen.add(k);
      queue.push({ s: next, up: q, move });
      if (goal(next)) {
        const path = [];
        for (let i = queue.length - 1; queue[i].up >= 0; i = queue[i].up) path.push(queue[i].move);
        return { path: path.reverse() };
      }
    }
  }
  return { stuck: true };
}

// --- Building blocks ---------------------------------------------------------

function field(rng, t, iw, ih, rocks = 0, { ends = true } = {}) {
  const room = makeShell('', t, iw, ih, T.FLOOR, ends ? int(rng, 1, iw) : -1, ends ? int(rng, 1, iw) : -1);
  room.keep = new Set([room.start, room.door + room.w]);
  const cells = shuffle(rng, interior(room).filter((i) => !room.keep.has(i)));
  for (const i of cells.slice(0, rocks)) room.tiles[i] = T.ROCK;
  room.free = cells.slice(rocks);
  room.init = { p: room.start };
  return room;
}

// Corridors carved as a tree, with a few loops knocked through.
function maze(rng, t, iw, ih, loops = 0) {
  const room = makeShell('', t, iw, ih, T.FLOOR, 1 + 2 * int(rng, 0, (iw - 1) >> 1), 1 + 2 * int(rng, 0, (iw - 1) >> 1));
  for (const i of interior(room)) {
    const [x, y] = xy(room, i);
    if (!(x & 1) || !(y & 1)) room.tiles[i] = T.ROCK;
  }
  const seen = new Set([room.start]);
  const stack = [room.start];
  while (stack.length) {
    const c = stack[stack.length - 1];
    const ways = [0, 1, 2, 3].filter((d) => {
      const [x, y] = xy(room, c);
      const nx = x + DX[d] * 2;
      const ny = y + DY[d] * 2;
      return nx > 0 && ny > 0 && nx < room.w - 1 && ny < room.h - 1 && !seen.has(ny * room.w + nx);
    });
    if (!ways.length) {
      stack.pop();
      continue;
    }
    const d = pick(rng, ways);
    const mid = neighbor(room, c, d);
    room.tiles[mid] = T.FLOOR;
    const n = neighbor(room, mid, d);
    seen.add(n);
    stack.push(n);
  }
  const walls = shuffle(rng, interior(room).filter((i) => {
    const [x, y] = xy(room, i);
    return room.tiles[i] === T.ROCK && ((x & 1) !== (y & 1));
  }));
  for (const i of walls.slice(0, loops)) room.tiles[i] = T.FLOOR;
  room.keep = new Set([room.start, room.door + room.w]);
  room.free = shuffle(rng, interior(room).filter((i) => room.tiles[i] === T.FLOOR && !room.keep.has(i)));
  room.init = { p: room.start };
  return room;
}

const take = (room, n) => room.free.splice(0, n);
const everyCell = (room, f) => {
  const out = new Array(room.tiles.length).fill(-1);
  for (const i of interior(room)) out[i] = f(i);
  return out;
};

// The tile ahead, or -1 when something solid is there. The door counts as solid until it opens.
function ahead(room, s, d, open = true, from = s.p) {
  const n = neighbor(room, from, d);
  if (n < 0) return -1;
  if (n === room.door) return open ? n : -1;
  return SOLID.has(room.tiles[n]) ? -1 : n;
}
const go = (s, n, more = {}, extra = {}) => ({ state: { ...s, ...more, p: n }, path: [n], ...extra });
const allOf = (room) => (1 << room.data.embers.length) - 1;
const gather = (room, m, n) => {
  const e = room.data.embers.indexOf(n);
  return e >= 0 ? m | (1 << e) : m;
};
const gathered = (room, s) => s.m === allOf(room);
const onPlates = (room, s) => room.data.goals.every((g) => s.b.includes(g));
const seat = (room, n) => {
  room.data.goals = take(room, n);
  for (const g of room.data.goals) room.tiles[g] = T.PLATE;
  room.init.b = take(room, n);
};

// Plays a chamber outward from its start and puts the plates somewhere the stones really can get
// to, and only after a good deal of work.
function seatFar(room, expand, rng, tier) {
  for (const g of room.data.goals) room.tiles[g] = T.FLOOR;
  const seen = new Set([keyOf(room.init)]);
  const queue = [{ s: room.init, depth: 0 }];
  const spots = new Map();
  for (let q = 0; q < queue.length && q < 5000; q++) {
    const { s, depth } = queue[q];
    const b = s.b.slice().sort((x, y) => x - y);
    if (!spots.has(b.join()) && b.every((c) => !room.init.b.includes(c) && c !== room.start)) spots.set(b.join(), { b, depth });
    for (const [, next] of expand(s)) {
      const k = keyOf(next);
      if (seen.has(k)) continue;
      seen.add(k);
      queue.push({ s: next, depth: depth + 1 });
    }
  }
  const list = [...spots.values()].sort((x, y) => x.depth - y.depth);
  if (!list.length) return false;
  const reach = 0.35 + 0.065 * tier;
  room.data.goals = list[Math.floor((list.length - 1) * Math.min(1, reach + rng() * 0.05))].b;
  for (const g of room.data.goals) room.tiles[g] = T.PLATE;
  return true;
}
const embers = (g, room, s) => room.data.embers.forEach((i, k) => {
  if (!(s.m & (1 << k))) g.icon(...xy(room, i), 'ember', { bob: k });
});
const boulders = (g, room, s, icon = 'boulder') => s.b.forEach((b, k) => {
  if (b >= 0) g.mover('b', k, icon, { lit: room.data.goals?.includes(b) });
});

// Pushes boulder k one tile, unless it is wedged. Pits can be allowed as a landing place.
function shove(room, s, k, d, ok = () => true) {
  const to = neighbor(room, s.b[k], d);
  if (to < 0 || s.b.includes(to) || SOLID.has(room.tiles[to]) || !ok(to)) return -1;
  return to;
}

const RULES = {
  winds: {
    label: 'Winds', biome: 'D', rule: 'Arrows carry you along. Gather the embers, then find the door', door: 1,
    make(rng, t) {
      const room = field(rng, t, int(rng, 6, 7), int(rng, 5, 6 + (t > 4)), 4 + (t >> 1));
      room.data = { a: everyCell(room, () => -1), embers: take(room, 1 + (t > 2) + (t > 5)) };
      for (const i of take(room, 9 + t)) room.data.a[i] = int(rng, 0, 3);
      room.init.m = 0;
      return room;
    },
    open: gathered,
    step(room, s, d) {
      let n = ahead(room, s, d, gathered(room, s));
      if (n < 0) return null;
      const path = [n];
      let m = gather(room, s.m, n);
      for (let k = 0; room.data.a[n] >= 0; k++) {
        if (k > 40) return null; // an endless gyre: the wind will not let you in
        const on = ahead(room, { ...s, m }, room.data.a[n], m === allOf(room), n);
        if (on < 0) break;
        n = on;
        path.push(n);
        m = gather(room, m, n);
      }
      return { state: { ...s, p: n, m }, path };
    },
    paint(g, room, s) {
      room.data.a.forEach((d, i) => d >= 0 && g.icon(...xy(room, i), 'arrow', { rot: d, hue: 1 }));
      embers(g, room, s);
    },
  },
  keys: {
    label: 'Keys', biome: 'U', rule: 'Every key opens one gate of its shape, once', door: 1, tries: 5,
    make(rng, t) {
      const room = maze(rng, t, 9, 7, 1);
      const route = [];
      let c = room.start;
      for (const d of walkPath(room, room.start, (i) => i === room.door + room.w, (i) => SOLID.has(room.tiles[i])) || []) {
        c = neighbor(room, c, d);
        route.push(c);
      }
      const on = shuffle(rng, route.slice(1, -1)).slice(0, 1 + (t > 1) + (t > 5));
      if (!on.length) return null;
      room.free = room.free.filter((i) => !on.includes(i));
      const gates = [...on, ...take(room, 1 + (t > 3))];
      room.data = { gates, gh: gates.map(() => int(rng, 0, t > 2 ? 1 : 0)) };
      room.data.keys = take(room, gates.length - (t > 4 ? 1 : 0));
      room.data.kh = room.data.keys.map((_, i) => room.data.gh[i]);
      Object.assign(room.init, { k: 0, o: 0, h: [0, 0] });
      return room;
    },
    step(room, s, d) {
      const n = ahead(room, s, d);
      if (n < 0) return null;
      const { gates, gh, keys, kh } = room.data;
      const h = s.h.slice();
      const gi = gates.indexOf(n);
      let { k, o } = s;
      let fx;
      if (gi >= 0 && !(o & (1 << gi))) {
        if (!h[gh[gi]]) return null;
        h[gh[gi]]--;
        o |= 1 << gi;
        fx = 'lever';
      }
      const ki = keys.indexOf(n);
      if (ki >= 0 && !(k & (1 << ki))) {
        k |= 1 << ki;
        h[kh[ki]]++;
        fx = 'ember';
      }
      return go(s, n, { k, o, h }, { fx });
    },
    shortcut: (room) => (i) => room.data.gates.includes(i),
    paint(g, room, s) {
      const { gates, gh, keys, kh } = room.data;
      gates.forEach((i, k) => !(s.o & (1 << k)) && (g.icon(...xy(room, i), 'gate'), g.gem(...xy(room, i), gh[k], { small: true })));
      keys.forEach((i, k) => !(s.k & (1 << k)) && (g.icon(...xy(room, i), 'key', { hue: kh[k] })));
      const [x, y] = xy(room, room.entry);
      let n = 0;
      s.h.forEach((c, h) => {
        for (let j = 0; j < c; j++) g.icon(x + (x > room.w / 2 ? -1 - n++ : 1 + n++), y, 'key', { hue: h });
      });
    },
  },
  crumble: {
    label: 'Cobweb Floor', biome: 'A', rule: 'The floor falls away behind you. Gather every ember before the door', door: 1, tries: 6, cap: 2500,
    make(rng, t) {
      const room = field(rng, t, 5, 4 + (t > 3) + (t > 7), 2 + (t > 5));
      room.data = { embers: take(room, 3 + (t > 1) + (t > 4) + (t > 7)) };
      Object.assign(room.init, { m: 0, v: [] });
      return room;
    },
    key(s) {
      const bits = [0, 0, 0]; // which floor is gone, one bit a tile
      for (const i of s.v) bits[i >> 5] |= 1 << (i & 31);
      return `${s.p}|${bits}`;
    },
    open: gathered,
    step(room, s, d) {
      const n = ahead(room, s, d, gathered(room, s));
      if (n < 0 || s.v.includes(n)) return null;
      return go(s, n, { m: gather(room, s.m, n), v: [...s.v, s.p] });
    },
    paint(g, room, s) {
      for (const i of s.v) g.icon(...xy(room, i), 'pit');
      embers(g, room, s);
    },
  },
  portals: {
    label: 'Doorways', biome: 'U', rule: 'Each ring leads to its double', door: 1,
    make(rng, t) {
      const room = field(rng, t, 7, 6, 13 + (t >> 1));
      room.data = { rings: take(room, 4 + 2 * (t > 0) + 2 * (t > 3) + 2 * (t > 6)) };
      return room;
    },
    step(room, s, d) {
      const n = ahead(room, s, d);
      if (n < 0) return null;
      const k = room.data.rings.indexOf(n);
      return k < 0 ? go(s, n) : { state: { ...s, p: room.data.rings[k ^ 1] }, path: [n, room.data.rings[k ^ 1]], fx: 'lever' };
    },
    shortcut: (room) => (i) => room.data.rings.includes(i),
    paint: (g, room) => room.data.rings.forEach((i, k) => {
      g.icon(...xy(room, i), 'ring', { hue: k >> 1 });
      g.gem(...xy(room, i), k >> 1, { small: true });
    }),
  },
  switches: {
    label: 'Two Minds', biome: 'R', rule: 'Stepping on a switch swaps which stones stand up', door: 1,
    make(rng, t) {
      const room = field(rng, t, 6 + (t > 2), 6, 7);
      room.data = { up: [take(room, 6 + (t >> 1)), take(room, 6 + (t >> 1))], sw: take(room, 2 + (t > 4)) };
      room.init.w = 0;
      return room;
    },
    step(room, s, d) {
      const n = ahead(room, s, d);
      if (n < 0 || room.data.up[s.w].includes(n)) return null;
      return room.data.sw.includes(n) ? go(s, n, { w: 1 - s.w }, { fx: 'lever' }) : go(s, n);
    },
    paint(g, room, s) {
      room.data.up.forEach((list, k) => list.forEach((i) => {
        if (s.w === k) g.icon(...xy(room, i), 'block', { hue: k });
        else g.icon(...xy(room, i), 'socket', { hue: k });
      }));
      for (const i of room.data.sw) g.icon(...xy(room, i), 'switch', { hue: 1 - s.w });
    },
  },
  stride: {
    label: 'Long Strides', biome: 'M', rule: 'You leap exactly as far as the number underfoot. Land on the gold plate', free: 1,
    make(rng, t) {
      const n = t < 2 ? 4 : t < 6 ? 5 : 6;
      const room = field(rng, t, n, n);
      const goal = pick(rng, room.free);
      room.tiles[goal] = T.PLATE;
      room.data = { n: everyCell(room, (i) => (i === goal ? 0 : int(rng, 1, Math.min(4, n - 1)))), goal };
      return room;
    },
    done: (room, s) => s.p === room.data.goal,
    step(room, s, d) {
      const k = room.data.n[s.p];
      const [x, y] = xy(room, s.p);
      const nx = x + DX[d] * k;
      const ny = y + DY[d] * k;
      if (!k || nx < 1 || ny < 1 || nx > room.w - 2 || ny > room.h - 2) return null;
      return go(s, ny * room.w + nx);
    },
    paint: (g, room) => room.data.n.forEach((n, i) => n > 0 && g.num(...xy(room, i), n, { big: true })),
  },
  colours: {
    label: 'Three Colours', biome: 'M', rule: 'Step circle, square, triangle, then round again', door: 1,
    make(rng, t) {
      const room = field(rng, t, 5 + (t > 1) + (t > 4), 5 + (t > 3));
      const k = t > 5 ? 4 : 3;
      room.data = { k, c: everyCell(room, () => int(rng, 0, k - 1)) };
      // Lay one winding answer through the noise.
      const route = [room.start];
      while (route[route.length - 1] !== room.door + room.w) {
        const c = route[route.length - 1];
        const next = [0, 1, 2, 3].map((d) => ahead(room, null, d, false, c)).filter((n) => n >= 0 && !route.includes(n));
        if (!next.length) return null;
        route.push(pick(rng, next));
      }
      route.forEach((i, n) => {
        room.data.c[i] = n % k;
      });
      return room;
    },
    step(room, s, d) {
      const n = ahead(room, s, d);
      if (n < 0) return null;
      const { c, k } = room.data;
      return n === room.door || c[n] === (c[s.p] + 1) % k ? go(s, n) : null;
    },
    caption: (room) => (room.data.k === 4 ? 'Step circle, square, triangle, diamond, then round again' : null),
    paint: (g, room) => room.data.c.forEach((c, i) => c >= 0 && g.gem(...xy(room, i), c)),
  },
  noleft: {
    label: 'Right of Way', biome: 'U', rule: 'You may never turn left, or turn back', door: 1,
    make(rng, t) {
      const room = field(rng, t, 6 + (t > 3), 6, 10 + (t >> 1));
      room.init.d = -1;
      return room;
    },
    step(room, s, d) {
      const n = ahead(room, s, d);
      if (n < 0 || (s.d >= 0 && (d === opp(s.d) || d === ((s.d + 3) & 3)))) return null;
      return go(s, n, { d });
    },
    paint: (g, room, s) => s.d >= 0 && [0, 1].forEach((k) => {
      const d = (s.d + k) & 3;
      if (ahead(room, s, d) >= 0) g.icon(...xy(room, neighbor(room, s.p, d)), 'arrow', { rot: d, hue: 2 });
    }),
  },
  zigzag: {
    label: 'Zigzag', biome: 'D', rule: 'You must turn at every single step', door: 1,
    make(rng, t) {
      const room = field(rng, t, 6 + (t > 4), 5 + (t > 2), 7 + (t >> 1));
      room.init.d = -1;
      return room;
    },
    step(room, s, d) {
      const n = ahead(room, s, d);
      return n < 0 || (s.d >= 0 && (d & 1) === (s.d & 1)) ? null : go(s, n, { d });
    },
    paint: (g, room, s) => s.d >= 0 && [1, 3].forEach((k) => {
      const d = (s.d + k) & 3;
      if (ahead(room, s, d) >= 0) g.icon(...xy(room, neighbor(room, s.p, d)), 'arrow', { rot: d, hue: 2 });
    }),
  },
  cube: {
    label: 'Rolling Cube', biome: 'R', rule: 'Roll the cube onto the plate with its lit face on top', tries: 4,
    make(rng, t) {
      const room = field(rng, t, 5 + (t > 2), 5 + (t > 5), 3 + (t >> 2));
      room.data = {};
      seat(room, 1);
      room.init.f = int(rng, 0, 5);
      return room;
    },
    done: (room, s) => s.b[0] === room.data.goals[0] && s.f === 0,
    step(room, s, d) {
      const n = ahead(room, s, d, false);
      if (n < 0) return null;
      if (n !== s.b[0]) return go(s, n);
      const to = shove(room, s, 0, d);
      if (to < 0) return null;
      // Faces: 0 top, 1..4 facing up/right/down/left, 5 underneath.
      const f = s.f === 0 ? 1 + d : s.f === 5 ? 1 + opp(d) : s.f === 1 + d ? 5 : s.f === 1 + opp(d) ? 0 : s.f;
      return go(s, n, { b: [to], f }, { push: true, fx: 'push' });
    },
    paint: (g, room, s) => g.mover('b', 0, 'cube', { face: s.f }),
  },
  tow: {
    label: 'Tow', biome: 'S', rule: 'Stones cannot be pushed. Walk away from one and it follows', tries: 4,
    reach: 1,
    make(rng, t) {
      const room = field(rng, t, 5 + (t > 5), 5, 3 + (t >> 1));
      room.data = {};
      seat(room, t < 3 ? 1 : 2);
      return room;
    },
    done: onPlates,
    step(room, s, d) {
      const n = ahead(room, s, d, false);
      if (n < 0 || s.b.includes(n)) return null;
      const k = s.b.indexOf(neighbor(room, s.p, opp(d)));
      if (k < 0) return go(s, n);
      const b = s.b.slice();
      b[k] = s.p;
      return go(s, n, { b }, { push: true, fx: 'push' });
    },
    paint: boulders,
  },
  skate: {
    label: 'Curling', biome: 'T', rule: 'A pushed stone slides until something stops it', tries: 4,
    reach: 1,
    make(rng, t) {
      const room = field(rng, t, 6, 5 + (t > 4), 4 + (t >> 1));
      room.data = {};
      seat(room, t < 3 ? 1 : 2);
      return room;
    },
    done: onPlates,
    step(room, s, d) {
      const n = ahead(room, s, d, false);
      if (n < 0) return null;
      const k = s.b.indexOf(n);
      if (k < 0) return go(s, n);
      let to = shove(room, s, k, d);
      if (to < 0) return null;
      const b = s.b.slice();
      for (; to >= 0; to = shove(room, { b }, k, d)) b[k] = to;
      return { state: { ...s, b }, path: [s.p], push: true, fx: 'slide' };
    },
    paint: boulders,
  },
  blink: {
    label: 'Heartbeat', biome: 'A', rule: 'The floor beats in time with your steps. Dotted tiles are about to fall', door: 1,
    make(rng, t) {
      const room = field(rng, t, 6 + (t > 5), 5 + (t > 2), 3);
      const keep = room.keep;
      room.data = { c: everyCell(room, (i) => (keep.has(i) || rng() < 0.12 ? -1 : int(rng, 0, 2))) };
      room.init.t = 0;
      return room;
    },
    step(room, s, d) {
      const n = ahead(room, s, d);
      const t = (s.t + 1) % 3;
      return n < 0 || room.data.c[n] === t ? null : go(s, n, { t });
    },
    paint: (g, room, s) => room.data.c.forEach((c, i) => {
      if (c < 0 || SOLID.has(room.tiles[i])) return;
      if (c === s.t && i !== s.p) g.icon(...xy(room, i), 'pit');
      else if (c === (s.t + 1) % 3) g.icon(...xy(room, i), 'dots');
    }),
  },
  lure: {
    label: 'The Follower', biome: 'F', rule: 'It only wants to be near you. Lead it onto the star', twin: 1,
    make(rng, t) {
      const room = field(rng, t, 6 + (t > 3), 6, 6 + (t >> 1));
      room.data = { goal: take(room, 1)[0] };
      room.tiles[room.data.goal] = T.TWIN_PLATE;
      [room.init.q] = take(room, 1);
      return room;
    },
    done: (room, s) => s.q === room.data.goal,
    step(room, s, d) {
      const n = ahead(room, s, d, false);
      if (n < 0 || n === s.q) return null;
      const [px, py] = xy(room, n);
      const [qx, qy] = xy(room, s.q);
      const dx = px - qx;
      const dy = py - qy;
      const hor = dx > 0 ? 1 : 3;
      const ver = dy > 0 ? 2 : 0;
      const wants = Math.abs(dx) >= Math.abs(dy) ? [hor, dy ? ver : -1] : [ver, dx ? hor : -1];
      let { q } = s;
      let twinDir;
      for (const w of wants) {
        const to = w < 0 ? -1 : ahead(room, s, w, false, s.q);
        if (to >= 0 && to !== n) {
          q = to;
          twinDir = w;
          break;
        }
      }
      return go(s, n, { q }, { twin: { from: s.q, to: q }, twinDir });
    },
    paint() {},
  },
  tilt: {
    label: 'Tilting Room', biome: 'T', rule: 'Lean, and every marble rolls. Rest them all on the plates', tries: 5, free: 1,
    reach: 1,
    make(rng, t) {
      const room = field(rng, t, 5 + (t > 3), 6 + (t > 6), 6 + (t >> 2), { ends: false });
      const row = room.start - (room.start % room.w);
      for (let x = 1; x < room.w - 1; x++) room.tiles[row + x] = T.FLOOR;
      room.free = room.free.filter((i) => i < row);
      room.data = { row };
      seat(room, 1 + (t > 1) + (t > 6));
      return room;
    },
    done: onPlates,
    step(room, s, d) {
      const b = s.b.slice();
      let any = true;
      let moved = false;
      while (any) {
        any = false;
        for (let k = 0; k < b.length; k++) {
          const to = shove(room, { b }, k, d, (i) => i < room.data.row);
          if (to < 0) continue;
          b[k] = to;
          any = true;
          moved = true;
        }
      }
      return moved ? { state: { ...s, b }, path: [s.p], push: true, fx: 'slide' } : null;
    },
    paint: (g, room, s) => boulders(g, room, s, 'marble'),
  },
  ink: {
    label: 'Ink', biome: 'S', rule: 'Pools dye your boots. Only matching boots may cross a dyed gate', door: 1,
    make(rng, t) {
      const room = field(rng, t, 7, 6, 11);
      const hues = 2 + (t > 2);
      room.data = { pools: take(room, hues + (t > 5)), gates: take(room, 9 + t), hues };
      room.init.c = 0;
      return room;
    },
    step(room, s, d) {
      const n = ahead(room, s, d);
      const { pools, gates, hues } = room.data;
      if (n < 0) return null;
      const gi = gates.indexOf(n);
      if (gi >= 0 && 1 + (gi % hues) !== s.c) return null;
      const w = pools.indexOf(n);
      return w >= 0 ? go(s, n, { c: 1 + (w % hues) }, { fx: 'tide' }) : go(s, n);
    },
    shortcut: (room) => (i) => room.data.gates.includes(i),
    paint(g, room, s) {
      const { pools, gates, hues } = room.data;
      pools.forEach((i, k) => {
        g.icon(...xy(room, i), 'pool', { hue: k % hues });
        g.gem(...xy(room, i), k % hues, { small: true });
      });
      gates.forEach((i, k) => {
        g.icon(...xy(room, i), 'gate');
        g.gem(...xy(room, i), k % hues, { small: true });
      });
      if (s.c) g.gem(...xy(room, room.entry), s.c - 1);
    },
  },
  candle: {
    label: 'Candle End', biome: 'A', rule: 'Your candle burns with each step. Fresh candles are on the floor', door: 1,
    make(rng, t) {
      const room = maze(rng, t, 9, 7, 2 + (t < 3 ? 2 : 0));
      const f = 9 - (t > 5);
      room.data = { embers: take(room, 5), f };
      Object.assign(room.init, { m: 0, f });
      return room;
    },
    extra: 3,
    step(room, s, d) {
      const n = ahead(room, s, d);
      if (n < 0 || s.f <= 0) return null;
      const m = gather(room, s.m, n);
      return go(s, n, { m, f: m !== s.m ? room.data.f : s.f - 1 }, m !== s.m ? { fx: 'ember' } : {});
    },
    paint(g, room, s) {
      room.data.embers.forEach((i, k) => !(s.m & (1 << k)) && g.icon(...xy(room, i), 'candle'));
      g.num(...xy(room, room.entry), s.f, { tone: s.f < 3 ? 'bad' : 'gold' });
    },
  },
  planks: {
    label: 'Planks', biome: 'S', rule: 'Pick up planks; each one bridges a single gap', door: 1, tries: 6,
    make(rng, t) {
      const room = field(rng, t, 6 + (t > 4), 7, 3);
      const rows = t < 3 ? [3, 5] : [2, 4, 6];
      for (const y of rows) {
        for (let x = 1; x < room.w - 1; x++) if (rng() < 0.9) room.tiles[y * room.w + x] = T.PIT;
      }
      for (const k of room.keep) room.tiles[k] = T.FLOOR;
      room.free = room.free.filter((i) => room.tiles[i] === T.FLOOR);
      room.data = { embers: take(room, rows.length + 1 + (t > 6)) };
      if (room.data.embers.length < rows.length) return null;
      Object.assign(room.init, { m: 0, n: 0, h: [] });
      return room;
    },
    step(room, s, d) {
      let n = neighbor(room, s.p, d);
      if (n >= 0 && room.tiles[n] === T.PIT && !s.h.includes(n)) {
        return s.n ? go(s, n, { n: s.n - 1, h: [...s.h, n].sort((a, b) => a - b) }, { fx: 'push' }) : null;
      }
      if (n < 0 || !s.h.includes(n)) n = ahead(room, s, d);
      if (n < 0) return null;
      const m = gather(room, s.m, n);
      return go(s, n, { m, n: s.n + (m !== s.m ? 1 : 0) }, m !== s.m ? { fx: 'ember' } : {});
    },
    paint(g, room, s) {
      for (const i of s.h) g.icon(...xy(room, i), 'plank', { flat: true });
      room.data.embers.forEach((i, k) => !(s.m & (1 << k)) && g.icon(...xy(room, i), 'plank'));
      const [x, y] = xy(room, room.entry);
      for (let k = 0; k < s.n; k++) g.icon(x + (x > room.w / 2 ? -1 - k : 1 + k), y, 'plank');
    },
  },
  toll: {
    label: 'Exact Change', biome: 'D', rule: 'Each step adds its number. Reach the door on exactly the total', door: 1,
    make(rng, t) {
      const room = field(rng, t, 4 + (t > 3), 4 + (t > 1), 2);
      room.data = { n: everyCell(room, () => int(rng, 1, 3 + (t > 4) * 2)), sum: 0 };
      // Wander a little, and ask for whatever that came to.
      let c = room.start;
      let sum = 0;
      for (let k = 0; k < 60; k++) {
        const d = int(rng, 0, 3);
        const n = ahead(room, { p: c }, d, k > 7 + t);
        if (n < 0) continue;
        if (n === room.door) break;
        c = n;
        sum += room.data.n[n];
      }
      room.data.sum = sum;
      room.init.n = 0;
      return sum < 9 || sum > 60 ? null : room;
    },
    extra: 1,
    open: (room, s) => s.n === room.data.sum,
    step(room, s, d) {
      const n = ahead(room, s, d, s.n === room.data.sum);
      if (n < 0) return null;
      if (n === room.door) return go(s, n);
      const sum = s.n + room.data.n[n];
      return sum > room.data.sum ? null : go(s, n, { n: sum });
    },
    paint(g, room, s) {
      room.data.n.forEach((n, i) => n > 0 && !SOLID.has(room.tiles[i]) && g.num(...xy(room, i), n, { big: true }));
      g.num(...xy(room, room.entry), s.n, { tone: 'gold' });
      const [x, y] = xy(room, room.door);
      g.num(x + (x > room.w / 2 ? -1 : 1), y, room.data.sum, { tone: 'gold' });
    },
  },
  procession: {
    label: 'Procession', biome: 'U', rule: 'Cross every tile once, meeting the numbers in order', tries: 1, free: 1,
    make(rng, t) {
      const iw = 4 + (t > 2) + (t > 7);
      const ih = 4 + (t > 5);
      const room = field(rng, t, iw, ih, 0, { ends: false });
      const cells = interior(room);
      // A random path over every tile, found by "backbiting" a plain back-and-forth one.
      let path = [];
      for (let y = 1; y <= ih; y++) {
        const row = cells.slice((y - 1) * iw, y * iw);
        path.push(...(y & 1 ? row : row.reverse()));
      }
      for (let k = 0; k < 400 || (path[0] !== room.start && k < 4000); k++) {
        if (rng() < 0.5) path.reverse();
        const n = neighbor(room, path[0], int(rng, 0, 3));
        const at = path.indexOf(n);
        if (at > 1) path = [...path.slice(0, at).reverse(), ...path.slice(at)];
      }
      if (path[path.length - 1] === room.start) path.reverse();
      if (path[0] !== room.start) return null;
      const marks = [path.length - 1];
      const count = 3 + (t > 3) + (t > 6);
      for (let k = 1; k < count; k++) marks.push(Math.round((k * (path.length - 1)) / count) + int(rng, -1, 1));
      room.data = { path, marks: marks.sort((a, b) => a - b).map((k) => path[k]) };
      room.init.v = [];
      return room;
    },
    done: (room, s) => s.v.length === room.data.path.length - 1,
    step(room, s, d) {
      const n = ahead(room, s, d, false);
      if (n < 0 || s.v.includes(n)) return null;
      const { marks } = room.data;
      const k = marks.indexOf(n);
      if (k > 0 && marks.slice(0, k).some((m) => m !== s.p && !s.v.includes(m))) return null;
      return go(s, n, { v: [...s.v, s.p] });
    },
    solve(room, s) {
      const { path } = room.data;
      if (s.v.every((c, i) => c === path[i]) && s.p === path[s.v.length]) {
        const out = [];
        for (let k = s.v.length; k < path.length - 1; k++) out.push([0, 1, 2, 3].find((d) => neighbor(room, path[k], d) === path[k + 1]));
        return { path: out };
      }
      // Off the known path: look for another way to finish, trying the tightest corners first.
      let budget = 20000;
      const out = [];
      const walk = (st) => {
        if (this.done(room, st)) return true;
        if (--budget < 0) return false;
        const next = [0, 1, 2, 3].map((d) => [d, this.step(room, st, d)]).filter(([, r]) => r);
        const exits = (r) => [0, 1, 2, 3].filter((d) => this.step(room, r.state, d)).length;
        next.sort((a, b) => exits(a[1]) - exits(b[1]));
        for (const [d, r] of next) {
          out.push(d);
          if (walk(r.state)) return true;
          out.pop();
        }
        return false;
      };
      if (walk(s)) return { path: out };
      return budget < 0 ? { capped: true } : { stuck: true };
    },
    paint(g, room, s) {
      s.v.forEach((i, k) => g.thread(...xy(room, i), ...xy(room, s.v[k + 1] ?? s.p), 2));
      room.data.marks.forEach((i, k) => g.num(...xy(room, i), k + 1, { tone: s.v.includes(i) ? 'gold' : 'dark', plate: true }));
    },
  },
  fill: {
    label: 'Causeway', biome: 'R', rule: 'Push boulders into the chasm to make a crossing', door: 1, tries: 3,
    make(rng, t) {
      const room = field(rng, t, 5 + (t > 5), 6, 1 + (t >> 2));
      const deep = t > 2 ? 2 : 1;
      for (let y = 2; y < 2 + deep; y++) for (let x = 1; x < room.w - 1; x++) room.tiles[y * room.w + x] = T.PIT;
      room.free = room.free.filter((i) => room.tiles[i] === T.FLOOR && i > (2 + deep) * room.w);
      room.data = {};
      room.init.b = take(room, deep + (t < 1 || t > 6 ? 1 : 0) + (t > 3 ? 1 : 0));
      room.init.h = [];
      return room;
    },
    step(room, s, d) {
      const n = neighbor(room, s.p, d);
      if (n < 0 || (SOLID.has(room.tiles[n]) && n !== room.door && !s.h.includes(n))) return null;
      const k = s.b.indexOf(n);
      if (k < 0) return go(s, n);
      const to = neighbor(room, n, d);
      if (to < 0 || s.b.includes(to)) return null;
      const b = s.b.slice();
      if (room.tiles[to] === T.PIT && !s.h.includes(to)) {
        b[k] = -1;
        return go(s, n, { b, h: [...s.h, to].sort((a, c) => a - c) }, { push: true, fx: 'push' });
      }
      if (SOLID.has(room.tiles[to]) && !s.h.includes(to)) return null;
      b[k] = to;
      return go(s, n, { b }, { push: true, fx: 'push' });
    },
    paint(g, room, s) {
      for (const i of s.h) g.icon(...xy(room, i), 'sunk');
      boulders(g, room, s);
    },
  },
  swap: {
    label: 'Changing Places', biome: 'F', rule: 'Walk into a statue and you trade places. Seat them all', tries: 4,
    reach: 1,
    make(rng, t) {
      const room = field(rng, t, 5 + (t > 4), 5, 7 + (t >> 1));
      room.data = {};
      seat(room, 1 + (t > 1));
      return room;
    },
    done: onPlates,
    step(room, s, d) {
      const n = ahead(room, s, d, false);
      if (n < 0) return null;
      const k = s.b.indexOf(n);
      if (k < 0) return go(s, n);
      const b = s.b.slice();
      b[k] = s.p;
      return go(s, n, { b }, { push: true, fx: 'push' });
    },
    paint: (g, room, s) => boulders(g, room, s, 'statue'),
  },
  serpent: {
    label: 'The Long Scarf', biome: 'T', rule: 'Your scarf trails behind and grows with each ember. Never cross it', door: 1, tries: 2,
    make(rng, t) {
      const room = field(rng, t, 6, 5 + (t > 4), 7);
      room.data = { embers: take(room, 2 + (t > 2) + (t > 7)), len: 2 + (t > 5) };
      Object.assign(room.init, { m: 0, v: [] });
      return room;
    },
    open: gathered,
    step(room, s, d) {
      const n = ahead(room, s, d, gathered(room, s));
      if (n < 0 || s.v.includes(n)) return null;
      const m = gather(room, s.m, n);
      let grown = room.data.len;
      for (let k = 0; k < room.data.embers.length; k++) if (m & (1 << k)) grown += 2;
      return go(s, n, { m, v: [s.p, ...s.v].slice(0, grown) }, m !== s.m ? { fx: 'ember' } : {});
    },
    paint(g, room, s) {
      s.v.forEach((i, k) => g.thread(...xy(room, i), ...xy(room, k ? s.v[k - 1] : s.p), 0));
      embers(g, room, s);
    },
  },
  updown: {
    label: 'Rise and Fall', biome: 'R', rule: 'Step to a higher number, then a lower one, and so on', door: 1,
    make(rng, t) {
      const room = field(rng, t, 5 + (t > 2), 5 + (t > 5), 3 + (t >> 1));
      room.data = { n: everyCell(room, () => int(rng, 1, 7)) };
      room.init.u = 1;
      return room;
    },
    step(room, s, d) {
      const n = ahead(room, s, d);
      if (n < 0) return null;
      const { n: num } = room.data;
      if (n !== room.door && (s.u ? num[n] <= num[s.p] : num[n] >= num[s.p])) return null;
      return go(s, n, { u: 1 - s.u });
    },
    paint(g, room, s) {
      room.data.n.forEach((n, i) => n > 0 && !SOLID.has(room.tiles[i]) && g.num(...xy(room, i), n, { big: true }));
      g.icon(...xy(room, room.entry), 'arrow', { rot: s.u ? 0 : 2, hue: 2 });
    },
  },
  rafts: {
    label: 'Rafts', biome: 'S', rule: 'A raft drifts until it touches something, with you aboard', door: 1,
    make(rng, t) {
      const room = field(rng, t, 7, 6 + (t > 4), 0);
      room.data = { water: [] };
      const land = new Set(room.keep);
      for (const i of take(room, 9)) land.add(i);
      for (const i of interior(room)) if (!land.has(i)) room.tiles[i] = T.PIT;
      room.data.sea = true;
      const water = shuffle(rng, interior(room).filter((i) => room.tiles[i] === T.PIT));
      for (const i of water.splice(0, 2)) room.tiles[i] = T.ROCK;
      room.init.b = water.slice(0, 2 + (t > 3));
      return room;
    },
    step(room, s, d) {
      const n = neighbor(room, s.p, d);
      if (n < 0) return null;
      if (s.b.includes(n) || n === room.door || room.tiles[n] === T.FLOOR) return go(s, n);
      const k = s.b.indexOf(s.p);
      if (k < 0 || room.tiles[n] !== T.PIT) return null;
      const path = [];
      const b = s.b.slice();
      for (let c = n; c >= 0 && room.tiles[c] === T.PIT && !b.includes(c); c = neighbor(room, c, d)) {
        path.push(c);
        b[k] = c;
      }
      return { state: { ...s, p: b[k], b }, path, fx: 'tide', push: true };
    },
    paint: (g, room, s) => s.b.forEach((_, k) => g.mover('b', k, 'raft')),
  },
  unseen: {
    label: 'Unseen Walls', biome: 'F', rule: 'There are walls here you cannot see until you touch them', door: 1,
    make(rng, t) {
      const room = maze(rng, t, 7 + 2 * (t > 1), 5 + 2 * (t > 4), 2);
      room.data = { hid: [] };
      room.tiles.forEach((tile, i) => {
        if (tile === T.ROCK) {
          room.data.hid.push(i);
          room.tiles[i] = T.FLOOR;
        }
      });
      room.init.k = [];
      return room;
    },
    extra: 2,
    key: (s) => String(s.p),
    step(room, s, d) {
      const n = ahead(room, s, d);
      if (n < 0) return null;
      if (!room.data.hid.includes(n)) return go(s, n);
      return s.k.includes(n) ? null : { state: { ...s, k: [...s.k, n] }, path: [s.p], fx: 'wrong' };
    },
    paint: (g, room, s) => s.k.forEach((i) => g.icon(...xy(room, i), 'block', { hue: 5 })),
  },
  constellation: {
    label: 'Constellation', biome: 'T', rule: 'Trace every line between the stars exactly once', tries: 4, free: 1,
    make(rng, t) {
      const nx = 3 + (t > 1);
      const ny = 3 + (t > 5);
      const room = makeShell('', t, nx * 2 - 1, ny * 2 - 1, T.FLOOR, -1, 1 + 2 * int(rng, 0, nx - 1));
      room.init = { p: room.start, e: 0 };
      const lines = [];
      let c = room.start;
      const want = 7 + Math.min(9, t);
      for (let k = 0; k < 200 && lines.length < want; k++) {
        const d = int(rng, 0, 3);
        const mid = neighbor(room, c, d);
        const to = mid < 0 ? -1 : neighbor(room, mid, d);
        if (to < 0 || room.tiles[mid] !== T.FLOOR || room.tiles[to] !== T.FLOOR || lines.includes(mid)) continue;
        lines.push(mid);
        c = to;
      }
      if (lines.length < want - 1) return null;
      room.data = { lines: lines.sort((a, b) => a - b) };
      return room;
    },
    done: (room, s) => s.e === (1 << room.data.lines.length) - 1,
    step(room, s, d) {
      const mid = neighbor(room, s.p, d);
      const k = room.data.lines.indexOf(mid);
      if (k < 0 || s.e & (1 << k)) return null;
      const n = neighbor(room, mid, d);
      return { state: { ...s, p: n, e: s.e | (1 << k) }, path: [mid, n] };
    },
    paint(g, room, s) {
      for (const i of interior(room)) g.icon(...xy(room, i), 'night');
      room.data.lines.forEach((i, k) => {
        const [x, y] = xy(room, i);
        const flat = (x & 1) === 0;
        g.thread(x - (flat ? 1 : 0), y - (flat ? 0 : 1), x + (flat ? 1 : 0), y + (flat ? 0 : 1), s.e & (1 << k) ? 2 : 6);
      });
      for (const i of interior(room)) {
        const [x, y] = xy(room, i);
        if (x & 1 && y & 1) g.icon(x, y, 'star', { hue: 2 });
      }
    },
  },
};

// --- Skills: spend what you carry, wisely -----------------------------------------

export const SKILLS = [
  { name: 'Fire', icon: 'flame', label: 'Burn', tip: 'fire clears brambles and spreads', sfx: 'flame' },
  { name: 'Stone', icon: 'stone', label: 'Fill', tip: 'a stone fills a gap', sfx: 'push' },
  { name: 'Leap', icon: 'cloak', label: 'Leap', tip: 'the cloak clears a low wall', sfx: 'slide' },
  { name: 'Hook', icon: 'hook', label: 'Hook', tip: 'the hook pulls you to a post', sfx: 'slide' },
];

const SKILL_ICON = ['fire', 'cairn', 'cape', 'hook'];

// Bands of obstacles lie across the way, and there is never quite enough of anything to be careless.
function skillful(label, biome, rule, choose) {
  return {
    label, biome, rule, door: 1, tries: 12, free: 1, cap: 2500,
    make(rng, t) {
      const have = choose(rng, t);
      const bands = 2 + (t > 2) + (t > 6);
      const hooks = have.includes(3);
      const ih = bands * 2 + 1 + (hooks ? 1 : 0);
      const room = field(rng, t, 6 + (t > 4), ih, 0);
      const { w } = room;
      const bramble = [];
      const low = [];
      const posts = [];
      const floor = [];
      for (let y = 1; y <= ih; y++) {
        for (let x = 1; x < w - 1; x++) {
          const i = y * w + x;
          if (hooks ? y < 3 || !(y & 1) : y & 1) {
            floor.push(i);
            continue;
          }
          const k = rng() < 0.16 ? -1 : pick(rng, have);
          if (k === 0) bramble.push(i);
          else if (k === 1) room.tiles[i] = T.PIT;
          else if (k === 2) low.push(i);
          else if (k === 3 && rng() < 0.35) posts.push(i);
          else if (k === 3) room.tiles[i] = T.PIT;
          else room.tiles[i] = T.ROCK;
        }
      }
      const spots = shuffle(rng, floor.filter((i) => !room.keep.has(i)));
      for (const i of spots.splice(0, 1 + (t > 3) + (have.length < 2))) room.tiles[i] = T.ROCK;
      // Thorns creep off the bands too, so where a fire starts matters.
      // Burnt ones are remembered as bits in one number, which has room for thirty.
      if (have.includes(0)) bramble.push(...spots.splice(0, Math.min(2 + (t >> 1), 30 - bramble.length)));
      if (hooks) {
        const top = spots.filter((i) => i < w * 2);
        posts.push(...top.slice(0, 2 + (have.length < 2)));
        for (const i of posts) if (spots.includes(i)) spots.splice(spots.indexOf(i), 1);
      }
      const c = [0, 0, 0, 0];
      const total = bands + (t < 2 ? 1 : 0) - (t > 3 ? 1 : 0);
      for (let k = 0; k < total; k++) c[have[k % have.length]]++;
      const extra = t > 1 ? spots.splice(0, 1 + (t > 5)) : [];
      room.data = { bramble, low, posts, have, embers: extra, ek: extra.map(() => pick(rng, have)) };
      Object.assign(room.init, { c, b: 0, h: [], m: 0 });
      return room;
    },
    key: (s) => `${s.p}|${s.c}|${s.b}|${s.m}|${s.h.slice().sort((a, b) => a - b)}`,
    shortcut: (room) => (i) => room.data.bramble.includes(i) || room.data.low.includes(i) || room.data.posts.includes(i),
    solid(room, s, i) {
      const { bramble, low, posts } = room.data;
      const k = bramble.indexOf(i);
      return low.includes(i) || posts.includes(i) || (k >= 0 && !(s.b & (1 << k)));
    },
    step(room, s, d) {
      let n = neighbor(room, s.p, d);
      if (n >= 0 && room.tiles[n] === T.PIT) {
        if (!s.h.includes(n)) return null;
      } else {
        n = ahead(room, s, d);
      }
      if (n < 0 || this.solid(room, s, n)) return null;
      return this.land(room, go(s, n));
    },
    land(room, r) {
      const { state: s } = r;
      const k = room.data.embers.indexOf(s.p);
      if (k < 0 || s.m & (1 << k)) return r;
      const c = s.c.slice();
      c[room.data.ek[k]]++;
      return { ...r, state: { ...s, c, m: s.m | (1 << k) }, fx: 'ember' };
    },
    act(room, s, i) {
      const { bramble, low, posts } = room.data;
      const d = [0, 1, 2, 3].find((q) => neighbor(room, s.p, q) === i);
      if (d === undefined) return null;
      const spend = (k, more, extra) => {
        const c = s.c.slice();
        c[k]--;
        return { state: { ...s, c, ...more }, skill: k, fx: SKILLS[k].sfx, ...extra };
      };
      const thorn = bramble.indexOf(i);
      if (thorn >= 0 && !(s.b & (1 << thorn))) {
        if (!s.c[0]) return null;
        let b = s.b | (1 << thorn);
        const hot = [i];
        for (let q = 0; q < hot.length; q++) {
          for (let e = 0; e < 4; e++) {
            const k = bramble.indexOf(neighbor(room, hot[q], e));
            if (k >= 0 && !(b & (1 << k))) {
              b |= 1 << k;
              hot.push(bramble[k]);
            }
          }
        }
        return spend(0, { b });
      }
      const open = (n) => n >= 0 && n !== room.door && !this.solid(room, s, n) && (!SOLID.has(room.tiles[n]) || s.h.includes(n));
      if (low.includes(i) && s.c[2]) {
        const to = neighbor(room, i, d);
        return open(to) ? this.land(room, spend(2, { p: to }, { path: [i, to] })) : null;
      }
      if (s.c[3]) {
        const path = [];
        for (let n = i; n >= 0; n = neighbor(room, n, d)) {
          if (posts.includes(n)) {
            const to = path[path.length - 1];
            if (path.length > 1 && open(to)) return this.land(room, spend(3, { p: to }, { path }));
            break;
          }
          if (room.tiles[n] !== T.PIT && !low.includes(n) && !open(n)) break;
          path.push(n);
        }
      }
      if (room.tiles[i] === T.PIT && !s.h.includes(i) && s.c[1]) return spend(1, { h: [...s.h, i].sort((a, b) => a - b) });
      return null;
    },
    caption(room) {
      const tips = room.data.have.map((k) => SKILLS[k].tip).join('; ');
      return tips[0].toUpperCase() + tips.slice(1);
    },
    paint(g, room, s) {
      const { bramble, low, posts, embers: extra, ek } = room.data;
      for (const i of s.h) g.icon(...xy(room, i), 'sunk');
      bramble.forEach((i, k) => g.icon(...xy(room, i), s.b & (1 << k) ? 'dots' : 'bramble'));
      for (const i of low) g.icon(...xy(room, i), 'low');
      for (const i of posts) g.icon(...xy(room, i), 'post');
      extra.forEach((i, k) => !(s.m & (1 << k)) && g.icon(...xy(room, i), SKILL_ICON[ek[k]], { bob: k }));
      // What you are carrying waits beside the way in.
      const [x, y] = xy(room, room.entry);
      const left = x > room.w / 2;
      room.data.have.forEach((k, n) => {
        const at = left ? n * 1.5 : room.w - 1.5 * (room.data.have.length - n);
        g.icon(at, y, SKILL_ICON[k]);
        g.num(at + 0.72, y, s.c[k], { tone: s.c[k] ? 'gold' : 'dim' });
      });
    },
  };
}

Object.assign(RULES, {
  burn: skillful('Lantern Oil', 'F', 'Fire clears brambles and spreads', () => [0]),
  cairns: skillful('Stepping Stones', 'S', 'A stone fills a gap', () => [1]),
  leap: skillful('Cloak and Wall', 'R', 'The cloak clears a low wall', () => [2]),
  hook: skillful('Grapple', 'D', 'The hook pulls you to a post', () => [3]),
  satchel: skillful('Satchel', 'U', 'Spend what you carry wisely', (rng, t) => shuffle(rng, [0, 1, 2, 3]).slice(0, t > 3 ? 3 : 2).sort()),
});

// --- One engine for all of them --------------------------------------------------

function wrap(kind, spec) {
  const done = spec.done || ((room, s) => s.p === room.door);
  const expand = (room) => (s) => {
    const out = [];
    for (let d = 0; d < 4; d++) {
      const r = spec.step(room, s, d);
      if (r) out.push([d, r.state]);
      const i = spec.act ? neighbor(room, s.p, d) : -1;
      const used = i >= 0 && spec.act(room, s, i);
      if (used) out.push([{ act: i }, used.state]);
    }
    return out;
  };
  const solve = (room, s, cap) => (spec.solve ? spec.solve(room, s)
    : search(s, expand(room), (n) => done(room, n), { key: spec.key, cap }));
  return {
    label: spec.label,
    rule: spec.rule,
    biome: spec.biome,
    caption: spec.caption,
    paint: spec.paint,
    family: 'trail',
    steps: true, // every step matters: taps are directions, and each can be undone
    twin: Boolean(spec.twin),
    generate(rng, tier) {
      const found = [];
      const least = (spec.free ? 3 : 5) + Math.min(tier, 5);
      for (let n = 0; n < (spec.tries || 14); n++) {
        const room = spec.make(rng, tier);
        if (!room) continue;
        room.kind = kind;
        if (spec.reach && !seatFar(room, expand(room), rng, tier)) continue;
        if (done(room, room.init)) continue;
        const { path } = solve(room, room.init, spec.cap || 6000);
        if (!path) continue;
        const walls = (i) => i !== room.door && SOLID.has(room.tiles[i]);
        const plain = walkPath(room, room.start, (i) => i === room.door, walls);
        if (!spec.done) {
          // A chamber nobody has to think about is not a puzzle.
          if (spec.shortcut && walkPath(room, room.start, (i) => i === room.door, (i) => walls(i) || spec.shortcut(room)(i))) continue;
          if (!spec.shortcut && plain && path.length < plain.length + (spec.extra ?? 2)) continue;
        } else if (!plain) {
          continue;
        }
        room.par = path.length;
        if (room.par >= least) found.push(room);
      }
      if (!found.length) return null;
      // Early chambers take a gentle candidate, later ones the longest.
      found.sort((a, b) => a.par - b.par);
      const best = found[Math.round((found.length - 1) * Math.min(1, tier / 8))];
      delete best.keep;
      delete best.free;
      return best;
    },
    move: (room, s, d) => spec.step(room, s, d),
    act: spec.act && ((room, s, i) => spec.act(room, s, i)),
    solved: done,
    doorOpen: spec.done ? undefined : (room, s) => (spec.open ? spec.open(room, s) : true),
    hint(room, s) {
      const r = solve(room, s, 60000);
      if (r.path) return typeof r.path[0] === 'number' ? { dir: r.path[0] } : r.path[0];
      return r.capped ? { unsure: true } : { stuck: true };
    },
  };
}

export const TRAILS = Object.fromEntries(Object.entries(RULES).map(([k, spec]) => [k, wrap(k, spec)]));
