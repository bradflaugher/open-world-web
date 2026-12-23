// Tablets: logic set into the floor (pure ES module, no DOM).
//
// Each one is built backwards from an answer, so it can always be finished. Any arrangement that
// obeys the rule opens the door, not only the one the chamber was built from.

import { T, int, pick, shuffle, makeShell, wellConnected, walkStep } from './kit.js';

export const range = (n) => Array.from({ length: n }, (_, i) => i);
const sum = (a) => a.reduce((x, y) => x + y, 0);
const on = (v) => v === 1; // 2 is the player's own "not here" note

// A grid of touchable tiles with an aisle all the way round for walking and for clues.
export function tablet(tier, C, R, side = 0) {
  const room = makeShell('', tier, C + side * 2, R + 2);
  const o = 2 * room.w + 1 + side;
  const g = [];
  for (let r = 0; r < R; r++) for (let c = 0; c < C; c++) g.push(o + r * room.w + c);
  for (const i of g) room.tiles[i] = T.CELL;
  room.data = { C, R, g, o };
  return room;
}

export const orth = (d, k) => {
  const c = k % d.C;
  const r = Math.floor(k / d.C);
  const out = [];
  if (r > 0) out.push(k - d.C);
  if (c < d.C - 1) out.push(k + 1);
  if (r < d.R - 1) out.push(k + d.C);
  if (c > 0) out.push(k - 1);
  return out;
};
const around = (d, k) => {
  const c = k % d.C;
  const r = Math.floor(k / d.C);
  const out = [];
  for (let y = Math.max(0, r - 1); y <= Math.min(d.R - 1, r + 1); y++) {
    for (let x = Math.max(0, c - 1); x <= Math.min(d.C - 1, c + 1); x++) if (y * d.C + x !== k) out.push(y * d.C + x);
  }
  return out;
};
const rows = (d) => range(d.R).map((r) => range(d.C).map((c) => r * d.C + c));
const cols = (d) => range(d.C).map((c) => range(d.R).map((r) => r * d.C + c));
const lines = (d) => [...rows(d), ...cols(d)];
const cr = (d, k) => [k % d.C, Math.floor(k / d.C)];

function connected(d, cells, next = orth) {
  if (!cells.length) return true;
  const all = new Set(cells);
  const queue = [cells[0]];
  all.delete(cells[0]);
  for (let q = 0; q < queue.length; q++) for (const n of next(d, queue[q])) if (all.delete(n)) queue.push(n);
  return all.size === 0;
}

// Splits a grid into connected regions grown from seeds; `max` caps their size.
function grow(rng, d, seeds, max = 99) {
  const reg = new Array(d.C * d.R).fill(-1);
  const size = seeds.map(() => 1);
  seeds.forEach((k, i) => {
    reg[k] = i;
  });
  for (let left = reg.length - seeds.length; left > 0; left--) {
    const edge = [];
    reg.forEach((v, k) => v < 0 && orth(d, k).forEach((n) => reg[n] >= 0 && size[reg[n]] < max && edge.push([k, reg[n]])));
    if (!edge.length) return null;
    const [k, v] = pick(rng, edge);
    reg[k] = v;
    size[v]++;
  }
  return reg;
}

// Random filling of a grid by backtracking. `fits(v, k)` checks the value just placed at k.
function fillGrid(rng, n, values, fits, budget = 6000) {
  const v = new Array(n).fill(0);
  let left = budget;
  const place = (k) => {
    if (k === n) return true;
    for (const x of shuffle(rng, values.slice())) {
      if (--left < 0) return false;
      v[k] = x;
      if (fits(v, k) && place(k + 1)) return true;
    }
    v[k] = 0;
    return false;
  };
  return place(0) ? v : null;
}

const latinFits = (d) => (v, k) => {
  const [c, r] = cr(d, k);
  for (let x = 0; x < c; x++) if (v[r * d.C + x] === v[k]) return false;
  for (let y = 0; y < r; y++) if (v[y * d.C + c] === v[k]) return false;
  return true;
};
const latin = (rng, d) => fillGrid(rng, d.C * d.R, range(d.C).map((x) => x + 1), latinFits(d));
const allDifferent = (v, group) => new Set(group.map((k) => v[k])).size === group.length;
const latinOk = (d, v) => v.every((x) => x > 0) && lines(d).every((g) => allDifferent(v, g));
const givens = (rng, n, count) => shuffle(rng, range(n)).slice(0, count);

const balanced = (d, v) => lines(d).every((g) => sum(g.map((k) => v[k] === 1)) * 2 === g.length && g.every((k) => v[k] > 0));
const noThrees = (d, v) => lines(d).every((g) => g.every((k, i) => i < 2 || !v[k] || v[k] !== v[g[i - 1]] || v[k] !== v[g[i - 2]]));
function binaryGrid(rng, d, threes) {
  const half = d.C / 2;
  return fillGrid(rng, d.C * d.R, [1, 2], (v, k) => {
    const [c, r] = cr(d, k);
    const row = range(c + 1).map((x) => v[r * d.C + x]);
    const col = range(r + 1).map((y) => v[y * d.C + c]);
    return [row, col].every((l) => {
      const n = l.length;
      return l.filter((x) => x === v[k]).length <= half && (threes || n < 3 || l[n - 1] !== l[n - 2] || l[n - 2] !== l[n - 3]);
    });
  });
}

// --- Clues drawn round the edge ----------------------------------------------------

const countClues = (d, sol) => ({ rc: rows(d).map((g) => sum(g.map((k) => sol[k] === 1))), cc: cols(d).map((g) => sum(g.map((k) => sol[k] === 1))) });
const countsMet = (d, v) => rows(d).every((g, r) => sum(g.map((k) => on(v[k]))) === d.rc[r]) && cols(d).every((g, c) => sum(g.map((k) => on(v[k]))) === d.cc[c]);
function paintCounts(g, d, v) {
  rows(d).forEach((l, r) => g.num(-1, r, d.rc[r], { tone: sum(l.map((k) => on(v[k]))) === d.rc[r] ? 'gold' : 'light' }));
  cols(d).forEach((l, c) => g.num(c, -1, d.cc[c], { tone: sum(l.map((k) => on(v[k]))) === d.cc[c] ? 'gold' : 'light' }));
}
const marks = (g, d, v, icon, opts) => v.forEach((x, k) => {
  if (d.fixed?.includes(k)) return;
  if (x === 1) g.icon(...cr(d, k), icon, opts);
  else if (x === 2) g.icon(...cr(d, k), 'nope');
});
function paintRegions(g, d, reg = d.reg) {
  reg.forEach((v, k) => {
    const [c, r] = cr(d, k);
    if (c < d.C - 1 && reg[k + 1] !== v) g.edge(c, r, 1);
    if (r < d.R - 1 && reg[k + d.C] !== v) g.edge(c, r, 2);
  });
  g.frame(0, 0, d.C, d.R);
}
const numbers = (g, d, v) => v.forEach((x, k) => x > 0 && g.num(...cr(d, k), x, { big: true, tone: d.fixed?.includes(k) ? 'dark' : 1 }));

const runs = (line) => {
  const out = [];
  let n = 0;
  for (const x of [...line, false]) {
    if (x) n++;
    else if (n) {
      out.push(n);
      n = 0;
    }
  }
  return out.length ? out : [0];
};

const NOTE = 3; // blank, filled, noted

const RULES = {
  nonogram: {
    label: 'Woven Picture', biome: 'M', rule: 'The numbers count the threads in each run', vals: NOTE, side: 1,
    make(rng, t) {
      const n = t < 2 ? 4 : t < 5 ? 5 : t < 8 ? 6 : 7;
      const d = { C: n, R: n };
      const sol = range(n * n).map(() => (rng() < 0.58 ? 1 : 0));
      return { d, sol, more: { row: rows(d).map((g) => runs(g.map((k) => sol[k]))), col: cols(d).map((g) => runs(g.map((k) => sol[k]))) } };
    },
    ok: (d, v) => rows(d).every((g, r) => runs(g.map((k) => on(v[k]))).join() === d.row[r].join())
      && cols(d).every((g, c) => runs(g.map((k) => on(v[k]))).join() === d.col[c].join()),
    paint(g, d, v) {
      rows(d).forEach((l, r) => g.num(-1, r, d.row[r].join(' '), { tone: runs(l.map((k) => on(v[k]))).join() === d.row[r].join() ? 'gold' : 'light', wide: true }));
      cols(d).forEach((l, c) => g.stack(c, -1, d.col[c], runs(l.map((k) => on(v[k]))).join() === d.col[c].join() ? 'gold' : 'light'));
      v.forEach((x, k) => (x === 1 ? g.slab(...cr(d, k), 1) : x === 2 && g.icon(...cr(d, k), 'nope')));
    },
  },
  buried: {
    label: 'Buried Bells', biome: 'S', rule: 'A number counts the bells in the tiles around it', vals: NOTE,
    make(rng, t) {
      const n = t < 2 ? 4 : t < 5 ? 5 : 6;
      const d = { C: n, R: n };
      const sol = range(n * n).map(() => (rng() < 0.24 ? 1 : 0));
      if (sum(sol) < n - 1) return null;
      const safe = shuffle(rng, range(n * n).filter((k) => !sol[k]));
      const fixed = safe.slice(0, Math.round(safe.length * (0.75 - t * 0.02)));
      const num = {};
      for (const k of fixed) num[k] = sum(around(d, k).map((i) => sol[i]));
      return { d, sol, fixed, more: { num } };
    },
    ok: (d, v) => d.fixed.every((k) => sum(around(d, k).map((i) => on(v[i]))) === d.num[k]),
    paint(g, d, v) {
      for (const k of d.fixed) {
        const n = sum(around(d, k).map((i) => on(v[i])));
        g.num(...cr(d, k), d.num[k], { big: true, tone: n === d.num[k] ? 'gold' : n > d.num[k] ? 'bad' : 'dark' });
      }
      marks(g, d, v, 'bell', { hue: 2 });
    },
  },
  suns: {
    label: 'Suns and Moons', biome: 'T', rule: 'As many suns as moons in every line, and never three alike in a row', vals: 3,
    make(rng, t) {
      const n = t < 3 ? 4 : 6;
      const d = { C: n, R: n };
      const sol = binaryGrid(rng, d);
      return sol && { d, sol, fixed: givens(rng, n * n, Math.round(n * n * (0.42 - t * 0.012))) };
    },
    ok: (d, v) => balanced(d, v) && noThrees(d, v),
    paint: (g, d, v) => v.forEach((x, k) => x && g.icon(...cr(d, k), x === 1 ? 'sun' : 'moon', { fixed: d.fixed.includes(k) })),
  },
  kin: {
    label: 'Alike and Unlike', biome: 'M', rule: '= joins two alike, × joins two unlike. Every line holds as many of each', vals: 3,
    make(rng, t) {
      const n = t < 4 ? 4 : 6;
      const d = { C: n, R: n };
      const sol = binaryGrid(rng, d, true);
      if (!sol) return null;
      const pairs = [];
      range(n * n).forEach((k) => {
        const [c, r] = cr(d, k);
        if (c < n - 1) pairs.push([k, k + 1, 1]);
        if (r < n - 1) pairs.push([k, k + n, 2]);
      });
      const signs = shuffle(rng, pairs).slice(0, Math.round(n * n * 0.62)).map(([a, b, e]) => [a, b, e, sol[a] === sol[b] ? 1 : 0]);
      return { d, sol, fixed: givens(rng, n * n, n - 2), more: { signs } };
    },
    ok: (d, v) => balanced(d, v) && d.signs.every(([a, b, , same]) => (v[a] === v[b]) === Boolean(same)),
    paint(g, d, v) {
      v.forEach((x, k) => x && g.icon(...cr(d, k), x === 1 ? 'sun' : 'moon', { fixed: d.fixed.includes(k) }));
      for (const [a, b, e, same] of d.signs) g.between(...cr(d, a), e, same ? '=' : 'x', v[a] && v[b] && (v[a] === v[b]) !== Boolean(same) ? 'bad' : 'gold');
    },
  },
  camps: {
    label: 'Campsite', biome: 'F', rule: 'Pitch one tent beside each tree. No two tents may touch, even at a corner', vals: NOTE, side: 1,
    make(rng, t) {
      const n = t < 2 ? 4 : t < 6 ? 5 : 6;
      const d = { C: n, R: n };
      const sol = new Array(n * n).fill(0);
      const fixed = [];
      for (const k of shuffle(rng, range(n * n))) {
        if (fixed.length > n - 1 + (t > 4) || fixed.includes(k) || around(d, k).some((i) => sol[i])) continue;
        const tree = orth(d, k).filter((i) => !sol[i] && !fixed.includes(i));
        if (!tree.length) continue;
        sol[k] = 1;
        fixed.push(pick(rng, tree));
      }
      return fixed.length < n - 1 ? null : { d, sol, fixed, more: countClues(d, sol) };
    },
    ok(d, v) {
      const tents = range(v.length).filter((k) => on(v[k]));
      if (tents.length !== d.fixed.length || !countsMet(d, v) || tents.some((k) => around(d, k).some((i) => on(v[i])))) return false;
      // Every tree must be able to claim a tent of its own.
      const owner = {};
      const claim = (tree, seen) => orth(d, tree).some((k) => {
        if (!on(v[k]) || seen.has(k)) return false;
        seen.add(k);
        if (owner[k] !== undefined && !claim(owner[k], seen)) return false;
        owner[k] = tree;
        return true;
      });
      return d.fixed.every((tree) => claim(tree, new Set()));
    },
    paint(g, d, v) {
      paintCounts(g, d, v);
      for (const k of d.fixed) g.icon(...cr(d, k), 'tree');
      marks(g, d, v, 'tent');
    },
  },
  crowns: {
    label: 'Crowns', biome: 'R', rule: 'One crown in every row, column and court. Crowns never touch', vals: NOTE,
    make(rng, t) {
      const n = t < 2 ? 5 : t < 6 ? 6 : 7;
      const d = { C: n, R: n };
      let at = null;
      for (let q = 0; q < 200 && !at; q++) {
        const p = shuffle(rng, range(n));
        if (p.every((c, i) => !i || Math.abs(c - p[i - 1]) > 1)) at = p;
      }
      const seeds = at.map((c, r) => r * n + c);
      const sol = range(n * n).map((k) => (seeds.includes(k) ? 1 : 0));
      return { d, sol, more: { reg: grow(rng, d, seeds) } };
    },
    ok(d, v) {
      const at = range(v.length).filter((k) => on(v[k]));
      return at.length === d.C && new Set(at.map((k) => k % d.C)).size === d.C && new Set(at.map((k) => Math.floor(k / d.C))).size === d.C
        && new Set(at.map((k) => d.reg[k])).size === d.C && at.every((k) => !around(d, k).some((i) => on(v[i])));
    },
    paint(g, d, v) {
      d.reg.forEach((x, k) => g.wash(...cr(d, k), x));
      paintRegions(g, d);
      marks(g, d, v, 'crown');
    },
  },
  echoes: {
    label: 'No Echoes', biome: 'U', rule: 'Cover repeats until no line says a number twice. Covers never touch, and never cut the floor in two', vals: 2,
    make(rng, t) {
      const n = t < 3 ? 4 : t < 7 ? 5 : 6;
      const d = { C: n, R: n };
      const base = latin(rng, d);
      const sol = new Array(n * n).fill(0);
      const num = base.slice();
      const open = () => range(n * n).filter((k) => !sol[k]);
      for (const k of shuffle(rng, range(n * n))) {
        if (sum(sol) >= n + (t > 4)) break;
        if (orth(d, k).some((i) => sol[i])) continue;
        sol[k] = 1;
        const line = shuffle(rng, open().filter((i) => i % n === k % n || Math.floor(i / n) === Math.floor(k / n)));
        if (!connected(d, open()) || !line.length) sol[k] = 0;
        else num[k] = base[line[0]];
      }
      return sum(sol) < n - 1 ? null : { d, sol, more: { num } };
    },
    ok(d, v) {
      const open = range(v.length).filter((k) => !v[k]);
      return v.every((x, k) => !x || !orth(d, k).some((i) => v[i])) && connected(d, open)
        && lines(d).every((g) => allDifferent(d.num, g.filter((k) => !v[k])));
    },
    paint: (g, d, v) => d.num.forEach((n, k) => {
      if (v[k]) g.slab(...cr(d, k), 5);
      g.num(...cr(d, k), n, { big: true, tone: v[k] ? 'dim' : 'dark' });
    }),
  },
  islands: {
    label: 'Archipelago', biome: 'S', rule: 'Each number is an island of that many tiles. The sea is all one, and never fills a square of four', vals: NOTE, tries: 60,
    make(rng, t) {
      const n = t < 3 ? 4 : t < 7 ? 5 : 6;
      const d = { C: n, R: n };
      const land = new Array(n * n).fill(-1);
      const seeds = [];
      for (const k of shuffle(rng, range(n * n))) {
        const isle = seeds.length;
        const free = (i) => land[i] < 0 && orth(d, i).every((j) => land[j] < 0 || land[j] === isle);
        if (!free(k) || rng() < 0.2) continue;
        const cells = [k];
        land[k] = isle;
        const size = int(rng, 1, 4 + (t > 6));
        while (cells.length < size) {
          const more = cells.flatMap((c) => orth(d, c)).filter((i) => free(i));
          if (!more.length) break;
          const i = pick(rng, more);
          land[i] = isle;
          cells.push(i);
        }
        seeds.push({ k: pick(rng, cells), n: cells.length });
      }
      const sol = land.map((x) => (x < 0 ? 1 : 0));
      const num = {};
      for (const s of seeds) num[s.k] = s.n;
      const out = { d, sol, fixed: seeds.map((s) => s.k), more: { num } };
      return this.ok({ ...d, num, fixed: out.fixed }, sol) ? out : null;
    },
    ok(d, v) {
      const sea = range(v.length).filter((k) => on(v[k]));
      if (!connected(d, sea)) return false;
      for (let r = 0; r < d.R - 1; r++) for (let c = 0; c < d.C - 1; c++) if ([0, 1, d.C, d.C + 1].every((q) => on(v[r * d.C + c + q]))) return false;
      const left = new Set(range(v.length).filter((k) => !on(v[k])));
      for (const k of d.fixed) {
        if (!left.delete(k)) return false;
        const isle = [k];
        for (let q = 0; q < isle.length; q++) for (const i of orth(d, isle[q])) if (left.delete(i)) isle.push(i);
        if (isle.length !== d.num[k]) return false;
      }
      return left.size === 0;
    },
    paint(g, d, v) {
      v.forEach((x, k) => (x === 1 ? g.icon(...cr(d, k), 'water') : x === 2 && g.icon(...cr(d, k), 'nope')));
      for (const k of d.fixed) g.num(...cr(d, k), d.num[k], { big: true });
    },
  },
  quilt: {
    label: 'Patchwork Numbers', biome: 'M', rule: 'Every row, column and patch holds each number once', latin: 1, tries: 40,
    make(rng, t) {
      const n = t < 4 ? 4 : 5;
      const d = { C: n, R: n };
      const reg = grow(rng, d, shuffle(rng, range(n * n)).slice(0, n), n);
      if (!reg) return null;
      const fits = latinFits(d);
      const sol = fillGrid(rng, n * n, range(n).map((x) => x + 1), (v, k) => fits(v, k) && range(k).every((i) => reg[i] !== reg[k] || v[i] !== v[k]), 1500);
      return sol && { d, sol, fixed: givens(rng, n * n, Math.round(n * n * (0.4 - t * 0.015))), more: { reg } };
    },
    ok: (d, v) => latinOk(d, v) && range(d.C).every((x) => allDifferent(v, range(v.length).filter((k) => d.reg[k] === x))),
    paint(g, d, v) {
      d.reg.forEach((x, k) => g.wash(...cr(d, k), x));
      paintRegions(g, d);
      numbers(g, d, v);
    },
  },
  towers: {
    label: 'Rooftops', biome: 'D', rule: 'Heights never repeat in a line. An edge number says how many roofs you can see from there', latin: 1, side: 1,
    make(rng, t) {
      const n = t < 5 ? 4 : 5;
      const d = { C: n, R: n };
      const sol = latin(rng, d);
      const see = this.see(d, sol).map((side) => side.map((x) => (rng() < 0.95 - t * 0.03 ? x : 0)));
      return { d, sol, fixed: givens(rng, n * n, Math.max(1, n - 1 - (t >> 2))), more: { edge: see } };
    },
    see(d, v) {
      const count = (line) => {
        let top = 0;
        let n = 0;
        for (const k of line) {
          if (v[k] > top) {
            top = v[k];
            n++;
          }
        }
        return n;
      };
      return [cols(d).map(count), rows(d).map((l) => count(l.slice().reverse())), cols(d).map((l) => count(l.slice().reverse())), rows(d).map(count)];
    },
    ok(d, v) {
      const now = RULES.towers.see(d, v);
      return latinOk(d, v) && d.edge.every((side, s) => side.every((x, i) => !x || now[s][i] === x));
    },
    paint(g, d, v) {
      d.edge.forEach((side, s) => side.forEach((x, i) => {
        if (x) g.num(s === 1 ? d.C : s === 3 ? -1 : i, s === 0 ? -1 : s === 2 ? d.R : i, x, { tone: 'light' });
      }));
      v.forEach((x, k) => x && g.tower(...cr(d, k), x));
      numbers(g, d, v);
    },
  },
  lessmore: {
    label: 'Greater, Lesser', biome: 'R', rule: 'No number repeats in a line, and every arrowhead points to the smaller', latin: 1,
    make(rng, t) {
      const n = t < 5 ? 4 : 5;
      const d = { C: n, R: n };
      const sol = latin(rng, d);
      const pairs = range(n * n).flatMap((k) => [...(k % n < n - 1 ? [[k, k + 1, 1]] : []), ...(k + n < n * n ? [[k, k + n, 2]] : [])]);
      const signs = shuffle(rng, pairs).slice(0, Math.round(n * n * 0.6)).map(([a, b, e]) => [a, b, e, sol[a] > sol[b] ? 1 : 0]);
      return { d, sol, fixed: givens(rng, n * n, Math.max(1, n - 1 - (t >> 2))), more: { signs } };
    },
    ok: (d, v) => latinOk(d, v) && d.signs.every(([a, b, , more]) => (v[a] > v[b]) === Boolean(more)),
    paint(g, d, v) {
      numbers(g, d, v);
      for (const [a, b, e, more] of d.signs) g.between(...cr(d, a), e, e === 1 ? (more ? '>' : '<') : more ? 'v' : '^', v[a] && v[b] && (v[a] > v[b]) !== Boolean(more) ? 'bad' : 'gold');
    },
  },
  cages: {
    label: 'Cages', biome: 'A', rule: 'No number repeats in a line. Each cage adds up to the number in its corner', latin: 1,
    make(rng, t) {
      const n = t < 5 ? 4 : 5;
      const d = { C: n, R: n };
      const sol = latin(rng, d);
      const reg = grow(rng, d, shuffle(rng, range(n * n)).slice(0, Math.round((n * n) / 2.4)), 4);
      if (!reg) return null;
      const tot = range(Math.max(...reg) + 1).map((x) => sum(sol.filter((_, k) => reg[k] === x)));
      return { d, sol, fixed: givens(rng, n * n, t < 3 ? 3 : 1), more: { reg, tot } };
    },
    ok: (d, v) => latinOk(d, v) && d.tot.every((x, i) => sum(v.filter((_, k) => d.reg[k] === i)) === x),
    paint(g, d, v) {
      paintRegions(g, d);
      d.tot.forEach((x, i) => g.corner(...cr(d, d.reg.indexOf(i)), x));
      v.forEach((x, k) => x && g.num(...cr(d, k), x, { big: true, dy: 2, dx: 2, tone: d.fixed.includes(k) ? 'dark' : 1 }));
    },
  },
  beads: {
    label: 'Beads', biome: 'S', rule: 'No number repeats in a line. A pale bead joins neighbours one apart, a dark bead joins a number and its double', latin: 1,
    make(rng, t) {
      const n = t < 5 ? 4 : 5;
      const d = { C: n, R: n };
      const sol = latin(rng, d);
      const pairs = range(n * n).flatMap((k) => [...(k % n < n - 1 ? [[k, k + 1, 1]] : []), ...(k + n < n * n ? [[k, k + n, 2]] : [])]);
      const signs = pairs.flatMap(([a, b, e]) => {
        const [x, y] = [Math.min(sol[a], sol[b]), Math.max(sol[a], sol[b])];
        return y === x * 2 && (x > 1 || rng() < 0.5) ? [[a, b, e, 1]] : y - x === 1 ? [[a, b, e, 0]] : [];
      });
      return { d, sol, fixed: givens(rng, n * n, Math.max(2, n - (t >> 2))), more: { signs } };
    },
    ok: (d, v) => latinOk(d, v) && d.signs.every(([a, b, , twice]) => (twice ? Math.max(v[a], v[b]) === 2 * Math.min(v[a], v[b]) : Math.abs(v[a] - v[b]) === 1)),
    paint(g, d, v) {
      numbers(g, d, v);
      for (const [a, , e, twice] of d.signs) g.bead(...cr(d, a), e, twice);
    },
  },
  sums: {
    label: 'Make Weight', biome: 'D', rule: 'Cross out numbers until every line adds up to the total beside it', vals: 2, side: 1,
    make(rng, t) {
      const n = t < 2 ? 3 : t < 5 ? 4 : t < 8 ? 5 : 6;
      const d = { C: n, R: n };
      const num = range(n * n).map(() => int(rng, 1, 9));
      const sol = num.map(() => (rng() < 0.42 ? 1 : 0));
      const add = (g) => sum(g.map((k) => (sol[k] ? 0 : num[k])));
      return { d, sol, more: { num, rt: rows(d).map(add), ct: cols(d).map(add) } };
    },
    ok: (d, v) => rows(d).every((g, r) => sum(g.map((k) => (v[k] ? 0 : d.num[k]))) === d.rt[r]) && cols(d).every((g, c) => sum(g.map((k) => (v[k] ? 0 : d.num[k]))) === d.ct[c]),
    paint(g, d, v) {
      const add = (l) => sum(l.map((k) => (v[k] ? 0 : d.num[k])));
      rows(d).forEach((l, r) => g.num(-1, r, d.rt[r], { tone: add(l) === d.rt[r] ? 'gold' : 'light' }));
      cols(d).forEach((l, c) => g.num(c, -1, d.ct[c], { tone: add(l) === d.ct[c] ? 'gold' : 'light' }));
      d.num.forEach((n, k) => {
        g.num(...cr(d, k), n, { big: true, tone: v[k] ? 'dim' : 'dark' });
        if (v[k]) g.icon(...cr(d, k), 'strike');
      });
    },
  },
  lanterns: {
    label: 'Lamplighter', biome: 'A', rule: 'Light every tile. No lamp may shine on another. A number counts the lamps beside it', vals: NOTE,
    make(rng, t) {
      const n = t < 2 ? 4 : t < 5 ? 5 : t < 8 ? 6 : 7;
      const d = { C: n, R: n };
      const fixed = shuffle(rng, range(n * n)).slice(0, Math.round(n * n * 0.24));
      const sol = new Array(n * n).fill(0);
      for (const k of shuffle(rng, range(n * n))) {
        if (!fixed.includes(k) && !this.lit({ ...d, fixed }, sol).has(k)) sol[k] = 1;
      }
      const num = {};
      for (const k of fixed) if (rng() < 0.85 - t * 0.03) num[k] = sum(orth(d, k).map((i) => sol[i]));
      return { d, sol, fixed, rock: true, more: { num } };
    },
    beam(d, k) {
      const out = [];
      const [c, r] = cr(d, k);
      for (const [dx, dy] of [[0, -1], [1, 0], [0, 1], [-1, 0]]) {
        for (let x = c + dx, y = r + dy; x >= 0 && y >= 0 && x < d.C && y < d.R && !d.fixed.includes(y * d.C + x); x += dx, y += dy) out.push(y * d.C + x);
      }
      return out;
    },
    lit(d, v) {
      const out = new Set();
      v.forEach((x, k) => {
        if (!on(x)) return;
        out.add(k);
        for (const i of RULES.lanterns.beam(d, k)) out.add(i);
      });
      return out;
    },
    ok(d, v) {
      const lit = RULES.lanterns.lit(d, v);
      return v.every((x, k) => d.fixed.includes(k) || lit.has(k))
        && v.every((x, k) => !on(x) || !RULES.lanterns.beam(d, k).some((i) => on(v[i])))
        && Object.entries(d.num).every(([k, n]) => sum(orth(d, Number(k)).map((i) => on(v[i]))) === n);
    },
    paint(g, d, v) {
      for (const k of RULES.lanterns.lit(d, v)) g.wash(...cr(d, k), 2);
      for (const [k, n] of Object.entries(d.num)) g.num(...cr(d, Number(k)), n, { tone: sum(orth(d, Number(k)).map((i) => on(v[i]))) === n ? 'gold' : 'light', big: true });
      marks(g, d, v, 'lamp');
    },
  },
  cisterns: {
    label: 'Glass Cisterns', biome: 'S', rule: 'Each tank fills level from the bottom. The numbers count the wet tiles in a line', side: 1, group: 1,
    make(rng, t) {
      const n = t < 3 ? 4 : t < 7 ? 5 : 6;
      const d = { C: n, R: n };
      const reg = grow(rng, d, shuffle(rng, range(n * n)).slice(0, n + (t > 4)));
      const groups = range(Math.max(...reg) + 1).map((x) => {
        const cells = range(n * n).filter((k) => reg[k] === x);
        const levels = [...new Set(cells.map((k) => Math.floor(k / n)))].sort((a, b) => b - a);
        return levels.map((r) => cells.filter((k) => Math.floor(k / n) === r));
      });
      return { d, groups, lv: groups.map((l) => int(rng, 0, l.length)), more: { reg } };
    },
    paint(g, d, v) {
      paintCounts(g, d, v);
      v.forEach((x, k) => x && g.icon(...cr(d, k), 'water'));
      paintRegions(g, d);
    },
  },
  stalks: {
    label: 'Sap Rising', biome: 'F', rule: 'Each stem fills from its bulb upward. The numbers count the green tiles in a line', side: 1, group: 1,
    make(rng, t) {
      const n = t < 3 ? 4 : t < 7 ? 5 : 6;
      const d = { C: n, R: n };
      const used = new Set();
      const groups = [];
      for (const k of shuffle(rng, range(n * n))) {
        if (used.has(k)) continue;
        let best = [k];
        for (const [dx, dy] of shuffle(rng, [[0, -1], [1, 0], [0, 1], [-1, 0]])) {
          const run = [k];
          let [c, r] = cr(d, k);
          for (let q = 1; q < 4; q++) {
            c += dx;
            r += dy;
            if (c < 0 || r < 0 || c >= n || r >= n || used.has(r * n + c)) break;
            run.push(r * n + c);
          }
          if (run.length > best.length) best = run;
        }
        if (best.length < 2) continue;
        best.forEach((i) => used.add(i));
        groups.push(best.map((i) => [i]));
      }
      const dead = range(n * n).filter((k) => !used.has(k));
      return { d, groups, lv: groups.map((l) => int(rng, 0, l.length)), fixed: dead };
    },
    paint(g, d, v) {
      paintCounts(g, d, v);
      for (const l of d.groups) {
        const cells = l.map(([k]) => k);
        const last = cells[cells.length - 1];
        g.stem(...cr(d, cells[0]), ...cr(d, last), 'dark', 5);
        const full = cells.filter((k) => v[k]);
        if (full.length) g.stem(...cr(d, cells[0]), ...cr(d, full[full.length - 1]), 3, 3);
        g.icon(...cr(d, cells[0]), 'bulb', { hue: v[cells[0]] ? 3 : 5 });
      }
      for (const k of d.fixed) g.icon(...cr(d, k), 'dots');
    },
  },
  vanes: {
    label: 'Weathervanes', biome: 'D', rule: 'Turn the arrows until each number is pointed at by exactly that many', vals: 4, tries: 30,
    make(rng, t) {
      const n = t < 3 ? 4 : t < 7 ? 5 : 6;
      const d = { C: n, R: n };
      const fixed = shuffle(rng, range(n * n)).slice(0, n + 1 + (t >> 2));
      const sol = range(n * n).map(() => int(rng, 0, 3));
      const init = range(n * n).map(() => int(rng, 0, 3));
      const num = {};
      for (const k of fixed) num[k] = this.aim({ ...d, fixed }, sol, k);
      return { d, sol, init, fixed, more: { num } };
    },
    aim: (d, v, k) => {
      const [c, r] = cr(d, k);
      return sum(v.map((x, i) => {
        if (d.fixed.includes(i)) return 0;
        const [a, b] = cr(d, i);
        return Number((a === c && (x === 2 ? b < r : x === 0 && b > r)) || (b === r && (x === 1 ? a < c : x === 3 && a > c)));
      }));
    },
    ok: (d, v) => d.fixed.every((k) => RULES.vanes.aim(d, v, k) === d.num[k]),
    paint(g, d, v) {
      v.forEach((x, k) => !d.fixed.includes(k) && g.icon(...cr(d, k), 'arrow', { rot: x, hue: 1 }));
      for (const k of d.fixed) g.num(...cr(d, k), d.num[k], { big: true, plate: true, tone: RULES.vanes.aim(d, v, k) === d.num[k] ? 'gold' : 'light' });
    },
  },
  mapmaker: {
    label: 'Mapmaker', biome: 'M', rule: 'Colour the map so that no two neighbouring lands match', tries: 30,
    make(rng, t) {
      const n = t < 3 ? 5 : t < 7 ? 6 : 7;
      const d = { C: n, R: n };
      const count = 6 + Math.round(t * 0.8);
      const reg = grow(rng, d, shuffle(rng, range(n * n)).slice(0, count));
      const joins = range(count).map((x) => [...new Set(range(n * n).filter((k) => reg[k] === x).flatMap((k) => orth(d, k).map((i) => reg[i])))].filter((y) => y !== x));
      const hues = 3;
      const land = fillGrid(rng, count, range(hues).map((x) => x + 1), (v, k) => joins[k].every((j) => j > k || v[j] !== v[k]), 3000);
      if (!land || new Set(land).size < 3) return null;
      const known = shuffle(rng, range(count)).slice(0, 2);
      return { d, sol: reg.map((x) => land[x]), fixed: range(n * n).filter((k) => known.includes(reg[k])), more: { reg, joins, hues } };
    },
    act(d, v, k) {
      const x = (v[k] + 1) % (d.hues + 1);
      return v.map((y, i) => (d.reg[i] === d.reg[k] ? x : y));
    },
    ok: (d, v) => v.every((x, k) => x > 0 && orth(d, k).every((i) => d.reg[i] === d.reg[k] || v[i] !== x)),
    paint(g, d, v) {
      v.forEach((x, k) => {
        if (x) g.slab(...cr(d, k), x - 1, { full: true });
      });
      paintRegions(g, d);
      range(d.joins.length).forEach((x) => {
        const k = d.reg.indexOf(x);
        if (v[k]) g.gem(...cr(d, k), v[k] - 1, { small: true });
        if (d.fixed.includes(k)) g.icon(cr(d, k)[0] + 0.3, cr(d, k)[1] - 0.22, 'pin');
      });
    },
  },
  sightlines: {
    label: 'Long Sight', biome: 'T', rule: 'A number counts the tiles seen from it, itself included. Pillars never touch, and never cut the floor in two', vals: NOTE,
    make(rng, t) {
      const n = t < 3 ? 4 : t < 7 ? 5 : 6;
      const d = { C: n, R: n };
      const sol = new Array(n * n).fill(0);
      for (const k of shuffle(rng, range(n * n))) {
        if (sum(sol) > n - 1 || orth(d, k).some((i) => sol[i])) continue;
        sol[k] = 1;
        if (!connected(d, range(n * n).filter((i) => !sol[i]))) sol[k] = 0;
      }
      const fixed = shuffle(rng, range(n * n).filter((k) => !sol[k])).slice(0, Math.round(n * 1.6) + 1);
      const num = {};
      for (const k of fixed) num[k] = this.seen(d, sol, k);
      return { d, sol, fixed, more: { num } };
    },
    seen(d, v, k) {
      const [c, r] = cr(d, k);
      let n = 1;
      for (const [dx, dy] of [[0, -1], [1, 0], [0, 1], [-1, 0]]) {
        for (let x = c + dx, y = r + dy; x >= 0 && y >= 0 && x < d.C && y < d.R && !on(v[y * d.C + x]); x += dx, y += dy) n++;
      }
      return n;
    },
    ok: (d, v) => v.every((x, k) => !on(x) || !orth(d, k).some((i) => on(v[i]))) && connected(d, range(v.length).filter((k) => !on(v[k])))
      && d.fixed.every((k) => RULES.sightlines.seen(d, v, k) === d.num[k]),
    paint(g, d, v) {
      marks(g, d, v, 'pillar');
      for (const k of d.fixed) {
        const n = RULES.sightlines.seen(d, v, k);
        g.num(...cr(d, k), d.num[k], { big: true, tone: n === d.num[k] ? 'gold' : n < d.num[k] ? 'bad' : 'dark' });
      }
    },
  },
  symmetry: {
    label: 'Looking-Glass', biome: 'T', rule: 'Finish the pattern so that it mirrors itself across the bright line',
    make(rng, t) {
      const n = t < 3 ? 4 : 6;
      const d = { C: n, R: n };
      const mode = t < 1 ? 0 : t < 4 ? int(rng, 0, 1) : int(rng, 0, 3);
      const twin = (k) => {
        const [c, r] = cr(d, k);
        return mode === 0 ? r * n + (n - 1 - c) : mode === 1 ? (n - 1 - r) * n + c : mode === 2 ? n * n - 1 - k : c * n + r;
      };
      const hues = 2 + (t > 4);
      const sol = new Array(n * n).fill(0);
      range(n * n).forEach((k) => {
        if (k <= twin(k)) {
          sol[k] = rng() < 0.55 ? int(rng, 1, hues) : 0;
          sol[twin(k)] = sol[k];
        }
      });
      // One of each pair is given; which side it is on is up to the dice.
      const fixed = range(n * n).filter((k) => k <= twin(k)).map((k) => (t > 1 && rng() < 0.5 ? twin(k) : k));
      return { d, sol, vals: hues + 1, fixed: [...new Set(fixed)], more: { mode, want: sol } };
    },
    caption: (room) => (room.data.mode === 2 ? 'Finish the pattern so that it looks the same upside down' : null),
    ok: (d, v) => v.every((x, k) => x === d.want[k]),
    paint(g, d, v) {
      v.forEach((x, k) => (x ? g.gem(...cr(d, k), x - 1) : null));
      for (const k of d.fixed) g.wash(...cr(d, k), 5, { rim: true });
      const n = d.C;
      if (d.mode === 0) g.stem(n / 2 - 0.5, 0, n / 2 - 0.5, n - 1, 'gold', 2);
      if (d.mode === 1) g.stem(0, n / 2 - 0.5, n - 1, n / 2 - 0.5, 'gold', 2);
      if (d.mode === 2) g.icon(n / 2 - 0.5, n / 2 - 0.5, 'spin');
      if (d.mode === 3) for (let k = 0; k < n * 2 - 1; k++) g.dot(k / 2, k / 2, 'gold');
    },
  },
  threads: {
    label: 'Loose Threads', biome: 'F', rule: 'Join each pair with one unbroken thread of its own, and leave no tile bare', side: 0, tries: 40,
    make(rng, t) {
      const n = t < 3 ? 4 : t < 8 ? 5 : 6;
      const d = { C: n, R: n };
      let path = [];
      for (let r = 0; r < n; r++) path.push(...(r & 1 ? range(n).reverse() : range(n)).map((c) => r * n + c));
      for (let q = 0; q < 300; q++) {
        if (rng() < 0.5) path.reverse();
        const at = path.indexOf(pick(rng, orth(d, path[0])));
        if (at > 1) path = [...path.slice(0, at).reverse(), ...path.slice(at)];
      }
      const count = t < 3 ? 3 : t < 8 ? 5 : 7;
      // Cut it into threads that never brush against themselves, which would read as a tangle.
      const clean = (from, to) => to - from > 2 && path.slice(from, to).every((k, i, bit) => orth(d, k).every((o) => {
        const j = bit.indexOf(o);
        return j < 0 || Math.abs(i - j) === 1;
      }));
      const dead = new Set();
      const cut = (from, left) => {
        if (left === 0) return from === path.length ? [] : null;
        if (dead.has(from * 10 + left)) return null;
        for (const len of shuffle(rng, range(n * 2).map((x) => x + 3))) {
          if (from + len > path.length || !clean(from, from + len)) continue;
          const rest = cut(from + len, left - 1);
          if (rest) return [path.slice(from, from + len), ...rest];
        }
        dead.add(from * 10 + left);
        return null;
      };
      const bits = cut(0, count);
      if (!bits) return null;
      const sol = new Array(n * n).fill(0);
      bits.forEach((b, i) => b.forEach((k) => {
        sol[k] = i + 1;
      }));
      const out = { d, sol, vals: count + 1, fixed: bits.flatMap((b) => [b[0], b[b.length - 1]]) };
      return this.ok({ ...d, fixed: out.fixed }, sol) ? out : null;
    },
    ok(d, v) {
      return v.every((x, k) => x > 0 && orth(d, k).filter((i) => v[i] === x).length === (d.fixed.includes(k) ? 1 : 2))
        && range(d.fixed.length / 2).every((h) => connected(d, range(v.length).filter((k) => v[k] === h + 1)));
    },
    paint(g, d, v) {
      v.forEach((x, k) => {
        if (!x) return;
        const [c, r] = cr(d, k);
        for (const i of orth(d, k)) if (i > k && v[i] === x) g.stem(c, r, ...cr(d, i), x - 1, 6);
        g.dot(c, r, x - 1, 6);
      });
      for (const k of d.fixed) g.gem(...cr(d, k), v[k] - 1);
    },
  },
  bridges: {
    label: 'Footbridges', biome: 'S', rule: 'Join every island. Each number counts the planks that meet there, never more than two abreast', tries: 60, sparse: 1,
    make(rng, t) {
      const C = t < 3 ? 5 : 7;
      const R = t < 6 ? 5 : 7;
      const d = { C, R };
      const spots = [int(rng, 0, C >> 1) * 2 + int(rng, 0, R >> 1) * 2 * C];
      const links = [];
      const want = 4 + (t > 1) + (t > 3) + (t > 5) + (t > 7);
      const span = (a, b) => {
        const step = Math.floor(a / C) === Math.floor(b / C) ? 1 : C;
        return range(Math.abs(b - a) / step - 1).map((q) => Math.min(a, b) + step * (q + 1));
      };
      const busy = () => new Set([...spots, ...links.flatMap((l) => l.cells)]);
      for (let q = 0; q < 80 && spots.length < want; q++) {
        const a = pick(rng, spots);
        const [c, r] = cr(d, a);
        const [dx, dy] = pick(rng, [[0, -1], [1, 0], [0, 1], [-1, 0]]);
        const len = 2 * int(rng, 1, 2);
        const x = c + dx * len;
        const y = r + dy * len;
        if (x < 0 || y < 0 || x >= C || y >= R) continue;
        const b = y * C + x;
        const cells = span(a, b);
        const no = busy();
        if (no.has(b) || cells.some((k) => no.has(k))) continue;
        spots.push(b);
        links.push({ a, b, cells, n: int(rng, 1, 2) });
      }
      if (spots.length < want) return null;
      // Offer every crossing a player might try, not only the ones that were used.
      const all = [];
      for (const a of spots) {
        for (const b of spots) {
          if (b <= a || (a % C !== b % C && Math.floor(a / C) !== Math.floor(b / C))) continue;
          const cells = span(a, b);
          if (cells.some((k) => spots.includes(k))) continue;
          const used = links.find((l) => Math.min(l.a, l.b) === a && Math.max(l.a, l.b) === b);
          all.push({ a, b, cells, n: used ? used.n : 0 });
        }
      }
      const seen = new Set();
      for (const l of all) for (const k of l.cells) seen.has(k) ? (seen.clash = true) : seen.add(k);
      if (seen.clash || all.length < spots.length) return null;
      const sol = new Array(C * R).fill(0);
      for (const l of all) for (const k of l.cells) sol[k] = l.n;
      const num = {};
      for (const s of spots) num[s] = sum(all.filter((l) => l.a === s || l.b === s).map((l) => l.n));
      return { d, sol, fixed: range(C * R).filter((k) => !seen.has(k)), more: { spots, num, all: all.map(({ a, b, cells }) => ({ a, b, cells })) } };
    },
    act(d, v, k) {
      const l = d.all.find((x) => x.cells.includes(k));
      return v.map((x, i) => (l.cells.includes(i) ? (x + 1) % 3 : x));
    },
    meets: (d, v, s) => sum(d.all.filter((l) => l.a === s || l.b === s).map((l) => v[l.cells[0]])),
    ok(d, v) {
      if (!d.spots.every((s) => RULES.bridges.meets(d, v, s) === d.num[s])) return false;
      return connected(d, d.spots, (_, s) => d.all.filter((l) => v[l.cells[0]] && (l.a === s || l.b === s)).map((l) => (l.a === s ? l.b : l.a)));
    },
    paint(g, d, v) {
      range(d.C * d.R).forEach((k) => g.icon(...cr(d, k), 'water'));
      for (const l of d.all) {
        const n = v[l.cells[0]];
        for (const k of l.cells) if (!n) g.dot(...cr(d, k), 'light');
        if (n) g.stem(...cr(d, l.a), ...cr(d, l.b), 'gold', n === 2 ? 8 : 4, n === 2);
      }
      for (const s of d.spots) {
        g.icon(...cr(d, s), 'isle');
        const n = RULES.bridges.meets(d, v, s);
        g.num(...cr(d, s), d.num[s], { big: true, tone: n === d.num[s] ? 1 : n > d.num[s] ? 'bad' : 'dark' });
      }
    },
  },
  fleet: {
    label: 'Moored Boats', biome: 'S', rule: 'Find the boats: the numbers count their tiles. Boats lie straight and never touch', vals: NOTE, side: 1, tries: 30,
    make(rng, t) {
      const n = t < 3 ? 5 : t < 7 ? 6 : 7;
      const d = { C: n, R: n };
      const ships = t < 3 ? [3, 2, 1] : t < 7 ? [3, 2, 2, 1, 1] : [4, 3, 2, 2, 1, 1];
      const sol = new Array(n * n).fill(0);
      for (const len of ships) {
        const fits = [];
        for (const step of [1, n]) {
          range(n * n).forEach((k) => {
            const [c, r] = cr(d, k);
            if ((step === 1 ? c : r) + len > n) return;
            const cells = range(len).map((q) => k + q * step);
            if (cells.every((i) => !sol[i] && !around(d, i).some((j) => sol[j]))) fits.push(cells);
          });
        }
        if (!fits.length) return null;
        for (const k of pick(rng, fits)) sol[k] = 1;
      }
      const wet = shuffle(rng, range(n * n).filter((k) => !sol[k])).slice(0, 3);
      return { d, sol, fixed: wet, more: { ships, ...countClues(d, sol) } };
    },
    ok(d, v) {
      if (!countsMet(d, v)) return false;
      const left = new Set(range(v.length).filter((k) => on(v[k])));
      const found = [];
      for (const k of [...left]) {
        if (!left.delete(k)) continue;
        const boat = [k];
        for (let q = 0; q < boat.length; q++) for (const i of around(d, boat[q])) if (left.delete(i)) boat.push(i);
        if (new Set(boat.map((i) => i % d.C)).size > 1 && new Set(boat.map((i) => Math.floor(i / d.C))).size > 1) return false;
        found.push(boat.length);
      }
      return found.sort().join() === d.ships.slice().sort().join();
    },
    paint(g, d, v) {
      paintCounts(g, d, v);
      for (const k of d.fixed) g.icon(...cr(d, k), 'water');
      marks(g, d, v, 'boat');
      let x = 0;
      for (const len of d.ships) {
        g.ship(x, d.R, len);
        x += len * 0.36 + 0.28;
      }
    },
  },
  slant: {
    label: 'Leaning Slates', biome: 'R', rule: 'Lean every slate. A number counts the slates that touch its corner, and no slates may form a ring', vals: 3,
    make(rng, t) {
      const n = t < 2 ? 3 : t < 5 ? 4 : t < 8 ? 5 : 6;
      const d = { C: n, R: n };
      const sol = new Array(n * n).fill(0);
      for (const k of shuffle(rng, range(n * n))) {
        sol[k] = int(rng, 1, 2);
        if (!this.treeOk(d, sol)) sol[k] = 3 - sol[k];
      }
      const num = this.corners(d, sol).map((x) => (rng() < 0.72 - t * 0.02 ? x : -1));
      return { d, sol, more: { num } };
    },
    ends: (d, v, k) => {
      const [c, r] = cr(d, k);
      const w = d.C + 1;
      return v[k] === 1 ? [r * w + c + 1, (r + 1) * w + c] : [r * w + c, (r + 1) * w + c + 1];
    },
    corners(d, v) {
      const out = new Array((d.C + 1) * (d.R + 1)).fill(0);
      v.forEach((x, k) => x && RULES.slant.ends(d, v, k).forEach((e) => {
        out[e]++;
      }));
      return out;
    },
    treeOk(d, v) {
      const up = range((d.C + 1) * (d.R + 1));
      const root = (i) => (up[i] === i ? i : root(up[i]));
      return v.every((x, k) => {
        if (!x) return true;
        const [a, b] = RULES.slant.ends(d, v, k).map(root);
        up[a] = b;
        return a !== b;
      });
    },
    ok(d, v) {
      const now = RULES.slant.corners(d, v);
      return v.every((x) => x > 0) && d.num.every((x, i) => x < 0 || now[i] === x) && RULES.slant.treeOk(d, v);
    },
    paint(g, d, v) {
      v.forEach((x, k) => x && g.icon(...cr(d, k), 'slash', { flip: x === 2, hue: 1 }));
      const now = RULES.slant.corners(d, v);
      d.num.forEach((x, i) => x >= 0 && g.num((i % (d.C + 1)) - 0.5, Math.floor(i / (d.C + 1)) - 0.5, x, { plate: true, tone: now[i] === x ? 'gold' : now[i] > x ? 'bad' : 'light' }));
    },
  },
  blankets: {
    label: 'Two to a Blanket', biome: 'T', rule: 'Two sleepers in every room, and every sleeper beside exactly one other', vals: NOTE, tries: 60,
    make(rng, t) {
      const n = t < 2 ? 4 : t < 6 ? 5 : 6;
      const d = { C: n, R: n };
      const sol = new Array(n * n).fill(0);
      for (const k of shuffle(rng, range(n * n))) {
        const b = pick(rng, orth(d, k));
        if ([k, b].every((i) => !sol[i] && !orth(d, i).some((j) => sol[j]))) sol[k] = sol[b] = 1;
      }
      const at = range(n * n).filter((k) => sol[k]);
      const reg = grow(rng, d, at);
      const mate = {};
      const near = (x) => shuffle(rng, [...new Set(range(n * n).filter((k) => reg[k] === x).flatMap((k) => orth(d, k).map((i) => reg[i])))].filter((y) => y !== x && mate[y] === undefined));
      for (const x of shuffle(rng, range(at.length))) {
        if (mate[x] !== undefined) continue;
        const [y] = near(x);
        if (y === undefined) return null;
        mate[x] = x;
        mate[y] = x;
      }
      return { d, sol, more: { reg: reg.map((x) => mate[x]) } };
    },
    ok: (d, v) => v.every((x, k) => !on(x) || orth(d, k).filter((i) => on(v[i])).length === 1)
      && [...new Set(d.reg)].every((x) => v.filter((y, k) => d.reg[k] === x && on(y)).length === 2),
    paint(g, d, v) {
      d.reg.forEach((x, k) => g.wash(...cr(d, k), x));
      paintRegions(g, d);
      marks(g, d, v, 'sleeper');
    },
  },
  pyramid: {
    label: 'Cornerstones', biome: 'D', rule: 'Each stone is the sum of the two it rests on. Set the bottom row',
    make(rng, t) {
      const n = t < 2 ? 3 : t < 6 ? 4 : 5;
      const d = { C: n * 2 - 1, R: n };
      const base = range(n).map(() => int(rng, 1, 6));
      const all = this.build(d, base);
      const upper = shuffle(rng, range(all.length).filter((i) => i >= n));
      // Enough of the upper stones are carved to pin the bottom row down.
      const known = upper.slice(0, n - 1 + (t < 4 ? 1 : 0));
      const sol = new Array(d.C * d.R).fill(0);
      base.forEach((x, i) => {
        sol[(n - 1) * d.C + i * 2] = x;
      });
      const live = range(n).map((i) => (n - 1) * d.C + i * 2);
      const hold = pick(rng, live);
      return { d, sol, vals: 7, fixed: range(sol.length).filter((k) => !live.includes(k) || (t > 1 && k === hold)), more: { n, live, all, known } };
    },
    // Stones listed row by row from the bottom.
    build(d, base) {
      const out = base.slice();
      let row = base;
      while (row.length > 1) {
        row = row.slice(1).map((x, i) => x + row[i]);
        out.push(...row);
      }
      return out;
    },
    ok(d, v) {
      const now = RULES.pyramid.build(d, d.live.map((k) => v[k]));
      return d.live.every((k) => v[k] > 0) && d.known.every((i) => now[i] === d.all[i]);
    },
    paint(g, d, v) {
      const now = RULES.pyramid.build(d, d.live.map((k) => v[k]));
      let i = 0;
      for (let r = 0; r < d.n; r++) {
        for (let c = 0; c < d.n - r; c++, i++) {
          const x = r + c * 2;
          const y = d.n - 1 - r;
          g.slab(x, y, r ? 5 : 1);
          if (!r) {
            if (now[i]) g.num(x, y, now[i], { big: true, tone: 'light' });
          } else if (d.known.includes(i)) g.num(x, y, d.all[i], { big: true, tone: now[i] === d.all[i] ? 'gold' : 'light' });
        }
      }
    },
  },
};

// --- One engine for all of them ------------------------------------------------------

const plain = (x, spec) => (spec.vals === NOTE && x === 2 ? 0 : x);

function wrap(kind, spec) {
  // In sun-and-moon puzzles 2 is a real value; elsewhere it is only a pencil mark.
  const noted = !['suns', 'kin', 'slant'].includes(kind);
  const norm = (x) => (noted ? plain(x, spec) : x);
  const levelOf = (d, v, i) => d.groups[i].filter((cells) => v[cells[0]]).length;
  const okay = spec.group
    ? (d, v) => countsMet(d, v)
    : (d, v) => spec.ok(d, v);
  return {
    label: spec.label,
    rule: spec.rule,
    biome: spec.biome,
    caption: spec.caption,
    family: 'tablet',
    paint: (g, room, s) => spec.paint(g, room.data, s.v),
    generate(rng, tier) {
      for (let q = 0; q < (spec.tries || 12); q++) {
        const m = spec.make(rng, tier);
        if (!m) continue;
        const { d } = m;
        const fixed = m.fixed || [];
        const room = tablet(tier, d.C, d.R, spec.side || 0);
        room.kind = kind;
        const vals = m.vals || spec.vals || (spec.latin ? d.C + 1 : 4);
        let { sol } = m;
        if (spec.group) {
          sol = new Array(d.C * d.R).fill(0);
          m.groups.forEach((g, i) => g.slice(0, m.lv[i]).forEach((cells) => cells.forEach((k) => {
            sol[k] = 1;
          })));
          Object.assign(room.data, countClues(d, sol), { groups: m.groups, lv: m.lv });
        }
        Object.assign(room.data, m.more, { fixed, sol, vals });
        const v = m.init ? m.init.slice() : new Array(d.C * d.R).fill(0);
        for (const k of fixed) v[k] = m.init ? v[k] : sol[k];
        if (kind === 'islands' || kind === 'buried') for (const k of fixed) v[k] = 0;
        room.init = { p: room.start, v };
        for (const k of fixed) room.tiles[room.data.g[k]] = m.rock ? T.ROCK : T.FLOOR;
        if (okay(room.data, v) || !okay(room.data, sol) || !wellConnected(room)) continue;
        room.par = 1 + v.filter((x, k) => x !== sol[k]).length + d.C;
        return room;
      }
      return null;
    },
    act(room, s, i) {
      const d = room.data;
      const k = d.g.indexOf(i);
      if (k < 0 || d.fixed.includes(k)) return null;
      let v;
      if (spec.group) {
        const gi = d.groups.findIndex((g) => g.some((cells) => cells.includes(k)));
        const at = d.groups[gi].findIndex((cells) => cells.includes(k));
        const now = levelOf(d, s.v, gi);
        const want = now === at + 1 ? at : at + 1;
        v = s.v.slice();
        d.groups[gi].forEach((cells, l) => cells.forEach((c) => {
          v[c] = l < want ? 1 : 0;
        }));
      } else if (spec.act) {
        v = spec.act(d, s.v, k);
      } else {
        v = s.v.slice();
        v[k] = (v[k] + 1) % d.vals;
      }
      return { state: { ...s, v }, fx: 'lever' };
    },
    move: walkStep,
    solved: (room, s) => okay(room.data, s.v),
    hint(room, s) {
      const d = room.data;
      if (spec.group) {
        const gi = d.groups.findIndex((_, i) => levelOf(d, s.v, i) !== d.lv[i]);
        const top = levelOf(d, s.v, gi);
        return { act: d.g[d.groups[gi][d.lv[gi] ? d.lv[gi] - 1 : top - 1][0]] };
      }
      const k = d.sol.findIndex((x, i) => !d.fixed.includes(i) && norm(s.v[i]) !== norm(x));
      return k < 0 ? { unsure: true } : { act: d.g[k] };
    },
  };
}

export const TABLETS = Object.fromEntries(Object.entries(RULES).map(([k, spec]) => [k, wrap(k, spec)]));
