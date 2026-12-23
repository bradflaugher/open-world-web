// Machines: things to operate, outwit, remember or put in order (pure ES module, no DOM).
//
// Every entry lists what can be pressed and what pressing does. Most find their own hints by
// searching the very same rules the player uses, so a hint can never disagree with the machine.

import { T, int, pick, shuffle, wellConnected, walkStep } from './kit.js';
import { range, tablet, orth } from './tablets.js';
import { search } from './trails.js';

const sum = (a) => a.reduce((x, y) => x + y, 0);
const cr = (d, k) => [k % d.C, Math.floor(k / d.C)];
const same = (a, b) => a.every((x, i) => x === b[i]);
const swapAt = (v, a, b) => {
  const out = v.slice();
  [out[a], out[b]] = [out[b], out[a]];
  return out;
};

// Solves "press each button x times (mod m)" so that every light ends at 0. m must be prime.
function linear(columns, v, m) {
  const n = columns.length;
  const inv = (a) => range(m).find((x) => (x * a) % m === 1);
  const rows = v.map((x, r) => [...columns.map((c) => c[r] % m), (m - (x % m)) % m]);
  const pivots = [];
  let r = 0;
  for (let c = 0; c < n && r < rows.length; c++) {
    const p = rows.findIndex((row, i) => i >= r && row[c]);
    if (p < 0) continue;
    [rows[r], rows[p]] = [rows[p], rows[r]];
    const k = inv(rows[r][c]);
    rows[r] = rows[r].map((x) => (x * k) % m);
    rows.forEach((row, i) => {
      if (i !== r && row[c]) rows[i] = row.map((x, j) => (((x - row[c] * rows[r][j]) % m) + m) % m);
    });
    pivots.push(c);
    r++;
  }
  if (rows.some((row, i) => i >= r && row[n])) return null;
  const out = new Array(n).fill(0);
  pivots.forEach((c, i) => {
    out[c] = rows[i][n];
  });
  return out;
}

// Machines whose buttons can be pressed in any order share one solver.
function buttons(d) {
  return {
    press(s, k) {
      const b = d.live.indexOf(k);
      return { v: s.v.map((x, i) => (x + d.fx[b][i]) % d.m) };
    },
    done: (s) => s.v.every((x) => x === 0),
    solve(s) {
      const x = linear(d.fx, s.v, d.m);
      return x && d.live[x.findIndex((n) => n > 0)];
    },
  };
}
function scramble(rng, d, presses) {
  let v = new Array(d.fx[0].length).fill(0);
  for (const b of shuffle(rng, range(d.live.length)).slice(0, presses)) {
    for (let q = int(rng, 1, d.m - 1); q > 0; q--) v = v.map((x, i) => (x + d.fx[b][i]) % d.m);
  }
  return v;
}

const presses = (x) => (typeof x === 'number' && x > 0 ? x : 1);
const pow = (n) => 2 ** n;

const RULES = {
  crossfire: {
    label: 'Crossfire', biome: 'A', rule: 'Each lamp also flips its whole row and column. Light them all',
    make(rng, t) {
      const n = t < 2 ? 3 : t < 7 ? 4 : 5;
      const d = { C: n, R: n, m: 2, live: range(n * n) };
      d.fx = d.live.map((k) => d.live.map((i) => Number(i % n === k % n || Math.floor(i / n) === Math.floor(k / n))));
      const count = 2 + Math.round(t * 0.7);
      return { d, init: { v: scramble(rng, d, count) }, par: count };
    },
    ...lazy(buttons),
    paint: (g, d, s) => s.v.forEach((x, k) => g.icon(...cr(d, k), x ? 'lampOff' : 'lamp')),
  },
  seasons: {
    label: 'Four Seasons', biome: 'F', rule: 'Turning one leaf also turns its neighbours. Bring them all to leaf',
    make(rng, t) {
      const n = t < 4 ? 3 : 4;
      const d = { C: n, R: n, m: 3, live: range(n * n) };
      d.fx = d.live.map((k) => d.live.map((i) => Number(i === k || orth(d, k).includes(i))));
      const count = 2 + Math.round(t * 0.7);
      return { d, init: { v: scramble(rng, d, count) }, par: count };
    },
    ...lazy(buttons),
    paint: (g, d, s) => s.v.forEach((x, k) => g.icon(...cr(d, k), ['leaf', 'bud', 'bare'][x], { hue: [3, 2, 5][x] })),
  },
  shutters: {
    label: 'Shutters', biome: 'U', rule: 'A lever turns over its whole line. Match the small picture in every tile',
    make(rng, t) {
      const n = t < 3 ? 3 : t < 7 ? 4 : 5;
      const d = { C: n + 1, R: n + 1, m: 2, n };
      d.live = [...range(n).map((r) => r * d.C), ...range(n).map((c) => n * d.C + c + 1)];
      d.fx = range(n * 2).map((b) => range(n * n).map((i) => Number(b < n ? Math.floor(i / n) === b : i % n === b - n)));
      d.want = range(n * n).map(() => int(rng, 0, 1));
      const count = 2 + (t > 2) + (t > 5);
      return { d, init: { v: scramble(rng, d, count) }, par: count + n };
    },
    ...lazy(buttons),
    paint(g, d, s) {
      d.live.forEach((k, b) => g.icon(...cr(d, k), 'lever', { hue: 5, flip: b >= d.n }));
      s.v.forEach((x, i) => {
        const c = (i % d.n) + 1;
        const r = Math.floor(i / d.n);
        g.slab(c, r, (x ^ d.want[i]) ? 2 : 5);
        g.dot(c, r, d.want[i] ? 'gold' : 'dark', 5);
      });
    },
  },
  sliding: {
    label: 'Sliding Stones', biome: 'R', rule: 'Slide the stones into order',
    make(rng, t) {
      const d = { C: 3, R: t < 3 ? 2 : 3 };
      const n = d.C * d.R;
      let v = range(n).map((i) => (i + 1) % n);
      let last = -1;
      const count = 6 + t * 5;
      for (let q = 0; q < count; q++) {
        const hole = v.indexOf(0);
        const k = pick(rng, orth(d, hole).filter((i) => i !== last));
        v = swapAt(v, hole, k);
        last = hole;
      }
      return { d, init: { v } };
    },
    press(d, s, k) {
      const hole = s.v.indexOf(0);
      return orth(d, hole).includes(k) ? { v: swapAt(s.v, hole, k) } : null;
    },
    done: (d, s) => s.v.every((x, i) => x === (i + 1) % s.v.length),
    // A* with walking distance: always the shortest answer, so hints never go in circles.
    path(d, s) {
      const far = (v) => sum(v.map((x, i) => (x ? Math.abs(((x - 1) % d.C) - (i % d.C)) + Math.abs(Math.floor((x - 1) / d.C) - Math.floor(i / d.C)) : 0)));
      const best = new Map([[s.v.join(), 0]]);
      const open = [];
      const add = (n) => (open[n.g + n.h] ||= []).push(n);
      add({ v: s.v, g: 0, h: far(s.v), up: null, k: -1 });
      for (let f = 0; f < 60; f++) {
        while (open[f]?.length) {
          const node = open[f].pop();
          if (node.h === 0) {
            const out = [];
            for (let q = node; q.up; q = q.up) out.push(q.k);
            return out.reverse();
          }
          if (best.get(node.v.join()) < node.g) continue;
          const hole = node.v.indexOf(0);
          for (const k of orth(d, hole)) {
            const v = swapAt(node.v, hole, k);
            const id = v.join();
            if ((best.get(id) ?? 99) <= node.g + 1) continue;
            best.set(id, node.g + 1);
            add({ v, g: node.g + 1, h: far(v), up: node, k });
          }
        }
      }
      return null;
    },
    paint: (g, d, s) => s.v.forEach((x, k) => {
      if (!x) {
        g.icon(...cr(d, k), 'pit');
        return;
      }
      g.slab(...cr(d, k), x === k + 1 ? 2 : 5);
      g.num(...cr(d, k), x, { big: true, tone: x === k + 1 ? 'dark' : 'light' });
    }),
  },
  carpets: {
    label: 'Carpet Loom', biome: 'D', rule: 'A knob rolls its whole line along by one. Give every row a single colour',
    make(rng, t) {
      const d = { C: 4, R: 4, live: [3, 7, 11, 12, 13, 14], goal: shuffle(rng, [0, 1, 2]) };
      let s = { v: range(9).map((i) => Math.floor(i / 3)) };
      const count = 3 + t;
      for (let q = 0; q < count * 3; q++) s = this.press(d, s, pick(rng, d.live));
      return { d, init: s, near: count };
    },
    press(d, s, k) {
      const b = d.live.indexOf(k);
      const line = b < 3 ? [0, 1, 2].map((c) => b * 3 + c) : [0, 1, 2].map((r) => r * 3 + b - 3);
      const v = s.v.slice();
      line.forEach((i, q) => {
        v[line[(q + 1) % 3]] = s.v[i];
      });
      return { v };
    },
    done: (d, s) => [0, 3, 6].every((i) => s.v[i] === s.v[i + 1] && s.v[i] === s.v[i + 2]),
    paint(g, d, s) {
      s.v.forEach((x, i) => {
        g.slab(i % 3, Math.floor(i / 3), x);
        g.gem(i % 3, Math.floor(i / 3), x, { small: true });
      });
      d.live.forEach((k, b) => g.icon(...cr(d, k), 'arrow', { rot: b < 3 ? 1 : 2, hue: 2 }));
    },
  },
  turntables: {
    label: 'Turntables', biome: 'M', rule: 'A knob turns the four tiles around it. Give every row a single colour',
    make(rng, t) {
      const d = { C: 5, R: 5, live: [6, 8, 16, 18] };
      let s = { v: range(9).map((i) => Math.floor(i / 3)) };
      for (let q = 0; q < 12 + t * 3; q++) s = this.press(d, s, pick(rng, d.live));
      return { d, init: s, near: 2 + t };
    },
    press(d, s, k) {
      const i = [0, 1, 3, 4][d.live.indexOf(k)];
      const ring = [i, i + 1, i + 4, i + 3];
      const v = s.v.slice();
      ring.forEach((c, q) => {
        v[ring[(q + 1) % 4]] = s.v[c];
      });
      return { v };
    },
    done: (d, s) => [0, 3, 6].every((i) => s.v[i] === s.v[i + 1] && s.v[i] === s.v[i + 2]),
    paint(g, d, s) {
      s.v.forEach((x, i) => {
        const c = (i % 3) * 2;
        const r = Math.floor(i / 3) * 2;
        g.slab(c, r, x);
        g.gem(c, r, x, { small: true });
      });
      for (const k of d.live) g.icon(...cr(d, k), 'knob', { hue: 2 });
    },
  },
  clocks: {
    label: 'Stopped Clocks', biome: 'U', rule: 'Winding a clock also winds the ones marked beneath it. Bring every hand to the top',
    make(rng, t) {
      const n = t < 2 ? 3 : t < 6 ? 4 : 5;
      const d = { C: n * 2 - 1, R: 3, live: range(n).map((i) => i * 2) };
      d.pull = range(n).map((i) => shuffle(rng, range(n).filter((j) => j !== i)).slice(0, int(rng, 1, t < 4 ? 1 : 2)));
      let s = { v: new Array(n).fill(0) };
      for (let q = 0; q < 14; q++) s = this.press(d, s, pick(rng, d.live));
      return { d, init: s, near: 3 + t };
    },
    press(d, s, k) {
      const b = d.live.indexOf(k);
      return { v: s.v.map((x, i) => (i === b || d.pull[b].includes(i) ? (x + 1) % 4 : x)) };
    },
    done: (d, s) => s.v.every((x) => !x),
    paint: (g, d, s) => s.v.forEach((x, i) => {
      g.icon(i * 2, 0, 'clock', { hue: x ? 5 : 2 });
      g.stem(i * 2, 0, i * 2 + [0, 0.3, 0, -0.3][x], [-0.3, 0, 0.3, 0][x], 'dark', 2);
      g.gem(i * 2, 1, i);
      d.pull[i].forEach((j, q) => g.gem(i * 2 + (d.pull[i].length > 1 ? q * 0.6 - 0.3 : 0), 2, j, { small: true }));
    }),
  },
  pancakes: {
    label: 'Griddle', biome: 'A', rule: 'Lift any plate and everything above it turns over. Smallest on top',
    make(rng, t) {
      const n = t < 2 ? 4 : t < 6 ? 5 : 6;
      const v = shuffle(rng, range(n).map((i) => i + 1));
      return { d: { C: 3, R: n, live: range(n).map((r) => r * 3 + 1) }, init: { v }, near: 2 + Math.round(t * 0.6) };
    },
    press(d, s, k) {
      const r = Math.floor(k / 3);
      return r ? { v: [...s.v.slice(0, r + 1).reverse(), ...s.v.slice(r + 1)] } : null;
    },
    done: (d, s) => s.v.every((x, i) => x === i + 1),
    paint: (g, d, s) => s.v.forEach((x, r) => {
      g.bar(1, r, 0.55 + (x / d.R) * 2.2, 0.62, x === r + 1 ? 2 : 1);
      g.num(1, r, x, { tone: 'dark' });
    }),
  },
  shunting: {
    label: 'Shunting Yard', biome: 'R', rule: 'Roll the row round, or flip the three on the turntable. Put it in order',
    make(rng, t) {
      const n = t < 4 ? 5 : 6;
      const d = { C: n, R: 3, live: [n * 2, n * 2 + ((n - 1) >> 1), n * 3 - 1] };
      let s = { v: range(n).map((i) => i + 1) };
      for (let q = 0; q < 14 + t * 4; q++) s = this.press(d, s, pick(rng, d.live));
      return { d, init: s, near: 3 + t };
    },
    press(d, s, k) {
      const b = d.live.indexOf(k);
      const v = s.v.slice();
      if (b === 0) v.push(v.shift());
      else if (b === 2) v.unshift(v.pop());
      else {
        const i = ((d.C - 1) >> 1) - 1;
        [v[i], v[i + 2]] = [v[i + 2], v[i]];
      }
      return { v };
    },
    done: (d, s) => s.v.every((x, i) => x === i + 1),
    paint(g, d, s) {
      const mid = (d.C - 1) >> 1;
      g.bar(mid, 0, 2.95, 0.95, 'gold');
      s.v.forEach((x, i) => {
        g.slab(i, 0, x === i + 1 ? 2 : 5);
        g.num(i, 0, x, { big: true, tone: x === i + 1 ? 'dark' : 'light' });
      });
      g.icon(0, 2, 'arrow', { rot: 3, hue: 1 });
      g.icon(mid, 2, 'spin');
      g.icon(d.C - 1, 2, 'arrow', { rot: 1, hue: 1 });
    },
  },
  hanoi: {
    label: 'Three Pegs', biome: 'U', rule: 'Move the tower to the gold peg. A wide ring never rests on a narrow one',
    make(rng, t) {
      const n = t < 2 ? 3 : t < 7 ? 4 : 5;
      const d = { C: 5, R: n + 1, n };
      d.live = range((n + 1) * 5).filter((k) => !(k % 5 & 1));
      const far = pick(rng, [0, 1]);
      const v = range(n).map(() => (t > 2 && rng() < 0.35 ? 1 - far : far));
      return { d, init: { v, h: -1 } };
    },
    press(d, s, k) {
      const peg = (k % 5) >> 1;
      const top = (p) => s.v.indexOf(p);
      if (s.h < 0) return top(peg) < 0 ? null : { ...s, h: peg };
      if (s.h === peg) return { ...s, h: -1 };
      const ring = top(s.h);
      if (top(peg) >= 0 && top(peg) < ring) return null;
      const v = s.v.slice();
      v[ring] = peg;
      return { v, h: -1 };
    },
    canon: (d) => range(3).map((p) => d.n * 5 + p * 2),
    done: (d, s) => s.v.every((x) => x === 2),
    paint(g, d, s) {
      for (let p = 0; p < 3; p++) {
        g.stem(p * 2, 0, p * 2, d.n, p === 2 ? 'gold' : 'dark', 2);
        g.bar(p * 2, d.n, 1.7, 0.3, p === 2 ? 'gold' : 'dark');
        const stack = range(d.n).filter((i) => s.v[i] === p);
        stack.forEach((x, i) => {
          const up = s.h === p && i === 0 ? 0.6 : 0;
          g.bar(p * 2, d.n - stack.length + i - up, 0.6 + (x / d.n) * 1.25, 0.62, x % 5);
        });
      }
    },
  },
  vials: {
    label: 'Dye Vials', biome: 'S', rule: 'Pour onto the same dye, or into an empty vial, until each holds one dye',
    make(rng, t) {
      const hues = t < 3 ? 3 : 4;
      const n = hues + (t > 5 ? 1 : 2);
      const d = { C: n, R: 3, hues };
      const mix = shuffle(rng, range(hues * 3).map((i) => 1 + (i % hues)));
      const v = range(n).map((i) => mix.slice(i * 3, i * 3 + 3).join(''));
      return { d, init: { v, h: -1 } };
    },
    press(d, s, k) {
      const i = k % d.C;
      const from = s.v[s.h];
      if (s.h < 0) return s.v[i] ? { ...s, h: i } : null;
      if (s.h === i) return { ...s, h: -1 };
      const hue = from[from.length - 1];
      let a = from;
      let b = s.v[i];
      if (b && b[b.length - 1] !== hue) return null;
      while (a && a[a.length - 1] === hue && b.length < 3) {
        a = a.slice(0, -1);
        b += hue;
      }
      if (a === from) return null;
      const v = s.v.slice();
      v[s.h] = a;
      v[i] = b;
      return { v, h: -1 };
    },
    canon: (d) => range(d.C).map((c) => d.C * 2 + c),
    // The order the vials stand in makes no difference to the search.
    key: (s) => `${s.v.slice().sort().join()}|${s.h < 0 ? '' : s.v[s.h]}`,
    done: (d, s) => s.h < 0 && s.v.every((x) => !x || (x.length === 3 && x[0] === x[1] && x[1] === x[2])),
    paint(g, d, s) {
      s.v.forEach((x, c) => {
        const up = s.h === c ? 0.25 : 0;
        g.icon(c, 1 - up, 'vial', { tall: 3 });
        [...x].forEach((h, i) => {
          g.bar(c, 2 - i - up, 0.62, 0.95, Number(h) - 1);
          g.gem(c, 2 - i - up, Number(h) - 1, { small: true });
        });
      });
    },
  },
  pitchers: {
    label: 'Pitchers', biome: 'S', rule: 'Pour one jug into another until it is full or empty. Measure out the gold amount',
    make(rng, t) {
      const caps = [int(rng, 7, 9 + (t > 4) * 3), int(rng, 4, 6), int(rng, 2, 4)];
      const d = { C: 5, R: 2, live: [0, 2, 4, 5, 7, 9], caps, goal: int(rng, 1, caps[0] - 1) };
      return caps[1] === caps[2] ? null : { d, init: { v: [caps[0], 0, 0], h: -1 }, near: 3 + t, exact: 1 };
    },
    press(d, s, k) {
      const i = (k % 5) >> 1;
      if (s.h < 0) return s.v[i] ? { ...s, h: i } : null;
      if (s.h === i) return { ...s, h: -1 };
      const n = Math.min(s.v[s.h], d.caps[i] - s.v[i]);
      if (!n) return null;
      const v = s.v.slice();
      v[s.h] -= n;
      v[i] += n;
      return { v, h: -1 };
    },
    canon: () => [0, 2, 4],
    done: (d, s) => s.v.includes(d.goal),
    paint(g, d, s) {
      g.num(-0.2, -1, d.goal, { tone: 'gold', big: true, plate: true });
      s.v.forEach((x, i) => {
        const up = s.h === i ? 0.3 : 0;
        g.icon(i * 2, 0 - up, 'jug', { hue: 1, fill: x / d.caps[i] });
        g.num(i * 2, 1, `${x}/${d.caps[i]}`, { tone: 'light', wide: true });
      });
    },
  },
  ferry: {
    label: 'The Ferry', biome: 'S', rule: 'Bring everyone across. Those paired at the side cannot be left together without you',
    make(rng, t) {
      const n = t < 2 ? 3 : t < 6 ? 4 : 5;
      const d = { C: n + 2, R: 3, n, cap: n < 4 ? 1 : 2 };
      d.live = [...range(n), ...range(n).map((c) => d.C + c), ...range(n).map((c) => d.C * 2 + c)];
      const pairs = range(n).flatMap((a) => range(a).map((b) => [b, a]));
      d.foes = shuffle(rng, pairs).slice(0, n < 4 ? 2 : n < 5 ? 4 : 5);
      return { d, init: { v: new Array(n).fill(0), a: 0, b: 0 }, near: n < 4 ? 8 : 9 };
    },
    // v: which bank each stands on (0 near, 1 far). a: who is aboard, as bits. b: where the boat is.
    press(d, s, k) {
      const i = k % d.C;
      const row = Math.floor(k / d.C);
      const aboard = s.a & (1 << i);
      if (row === 1 && !aboard) {
        const left = range(d.n).filter((c) => !(s.a & (1 << c)) && s.v[c] === s.b);
        if (d.foes.some(([x, y]) => left.includes(x) && left.includes(y))) return null;
        return { v: s.v.map((x, c) => (s.a & (1 << c) ? 1 - s.b : x)), a: 0, b: 1 - s.b };
      }
      if (s.v[i] !== s.b) return null;
      if (!aboard && range(d.n).filter((c) => s.a & (1 << c)).length >= d.cap) return null;
      return { ...s, a: s.a ^ (1 << i) };
    },
    moves: (d, s) => [...range(d.n).map((c) => (s.a & (1 << c) ? d.C + c : (s.b ? 0 : d.C * 2) + c)), ...range(d.n).filter((c) => !(s.a & (1 << c))).slice(0, 1).map((c) => d.C + c)],
    done: (d, s) => s.v.every((x) => x === 1),
    paint(g, d, s) {
      range(d.n).forEach((c) => g.icon(c, 1, 'water'));
      g.bar((d.n - 1) / 2, 1 + (s.b ? -0.26 : 0.26), d.n * 0.92, 0.42, 1);
      g.icon((d.n - 1) / 2, 1, 'arrow', { rot: s.b ? 2 : 0, hue: 2 });
      s.v.forEach((x, c) => g.gem(c, s.a & (1 << c) ? 1 : x ? 0 : 2, c));
      d.foes.forEach(([a, b], i) => {
        g.gem(d.n + 0.1, i * 0.62, a, { small: true });
        g.icon(d.n + 0.5, i * 0.62, 'tinyx');
        g.gem(d.n + 0.9, i * 0.62, b, { small: true });
      });
    },
  },
  scales: {
    label: 'The Scales', biome: 'D', rule: 'Send each weight left or right until the pans balance',
    make(rng, t) {
      const n = 4 + (t > 1) + (t > 4) + (t > 7);
      const v = range(n).map(() => int(rng, 1, 6 + t));
      const sol = v.map(() => int(rng, 0, 1));
      const gap = sum(v.map((x, i) => (sol[i] ? x : -x)));
      if (!sol.includes(0) || !sol.includes(1) || !gap) return null;
      v[sol.indexOf(gap > 0 ? 0 : 1)] += Math.abs(gap);
      return Math.max(...v) > 20 ? null : { d: { C: n, R: 3, live: range(n * 3), w: v, sol }, init: { v: v.map(() => 0) }, par: n * 2 };
    },
    press: (d, s, k) => ({ v: s.v.map((x, i) => (i === k % d.C ? 1 - x : x)) }),
    done: (d, s) => sum(d.w.map((x, i) => (s.v[i] ? x : -x))) === 0,
    solve: (d, s) => d.C + d.sol.findIndex((x, i) => x !== s.v[i]),
    paint(g, d, s) {
      const total = (side) => sum(d.w.filter((_, i) => s.v[i] === side));
      const lean = Math.sign(total(1) - total(0));
      g.stem(0, 1 - lean * -0.14, d.C - 1, 1 + lean * -0.14 * -1, 'dark', 2);
      d.w.forEach((x, i) => {
        g.slab(i, s.v[i] ? 2 : 0, s.v[i] ? 1 : 0);
        g.num(i, s.v[i] ? 2 : 0, x, { big: true, tone: 'light', wide: true });
      });
      g.num(-1, 0, total(0), { tone: lean ? 'light' : 'gold', wide: true });
      g.num(-1, 2, total(1), { tone: lean ? 'light' : 'gold', wide: true });
    },
    side: 1,
  },
  seesaw: {
    label: 'The Beam', biome: 'R', rule: 'Hang every lantern so the beam sits level. Further out pulls harder',
    make(rng, t) {
      const n = t < 4 ? 7 : 9;
      const mid = n >> 1;
      const held = shuffle(rng, range(n).filter((i) => i !== mid)).slice(0, 2 + (t > 3));
      const w = range(n).map((i) => (held.includes(i) ? int(rng, 1, 3 + (t > 5)) : 0));
      const spare = range(n).filter((i) => !held.includes(i) && i !== mid);
      const k = 2 + (t > 2) + (t > 6);
      const turn = sum(w.map((x, i) => x * (i - mid)));
      const sol = this.pickSet(spare, k, -turn, mid);
      if (!turn || !sol) return null;
      const d = { C: n, R: 3, live: spare.map((i) => n + i), w, k, mid, sol };
      return { d, init: { v: new Array(n).fill(0) }, par: k * 2 + n };
    },
    pickSet(from, k, want, mid) {
      if (!k) return want ? null : [];
      for (let i = 0; i <= from.length - k; i++) {
        const rest = this.pickSet(from.slice(i + 1), k - 1, want - (from[i] - mid), mid);
        if (rest) return [from[i], ...rest];
      }
      return null;
    },
    press(d, s, k) {
      const i = k % d.C;
      if (!s.v[i] && sum(s.v) >= d.k) return null;
      return { v: s.v.map((x, q) => (q === i ? 1 - x : x)) };
    },
    turn: (d, s) => sum(s.v.map((x, i) => (x + d.w[i]) * (i - d.mid))),
    done: (d, s) => sum(s.v) === d.k && RULES.seesaw.turn(d, s) === 0,
    solve(d, s) {
      const wrong = s.v.findIndex((x, i) => x && !d.sol.includes(i));
      return d.C + (wrong >= 0 ? wrong : d.sol.find((i) => !s.v[i]));
    },
    paint(g, d, s) {
      const lean = Math.sign(RULES.seesaw.turn(d, s)) * 0.2;
      const y = (i) => 1 + ((i - d.mid) / d.mid) * lean;
      g.stem(0, y(0) - 0.3, d.C - 1, y(d.C - 1) - 0.3, 'dark', 3);
      g.icon(d.mid, 1.4, 'post');
      d.w.forEach((x, i) => {
        if (x) {
          g.slab(i, y(i) + 0.2, 5);
          g.num(i, y(i) + 0.2, x, { big: true, tone: 'light' });
        } else if (s.v[i]) g.icon(i, y(i) + 0.2, 'lamp');
        else if (i !== d.mid) g.dot(i, y(i) + 0.2, 'dark', 3);
      });
      for (let q = 0; q < d.k - sum(s.v); q++) g.icon(q, 2, 'lamp');
    },
  },
  pegs: {
    label: 'Leapfrog', biome: 'F', rule: 'A marble leaps its neighbour and takes it away. Leave just one',
    make(rng, t) {
      const d = { C: 4 + (t > 3), R: 4 };
      const n = d.C * d.R;
      let v = new Array(n).fill(0);
      v[int(rng, 0, n - 1)] = 1;
      const want = 3 + Math.round(t * 0.7);
      for (let q = 0; q < want; q++) {
        const ways = [];
        range(n).forEach((k) => v[k] && this.jumps(d, k).forEach(([mid, to]) => !v[mid] && !v[to] && ways.push([k, mid, to])));
        if (!ways.length) return null;
        const [k, mid, to] = pick(rng, ways);
        v = v.slice();
        v[k] = 0;
        v[mid] = 1;
        v[to] = 1;
      }
      return { d, init: { v, h: -1 } };
    },
    jumps(d, k) {
      const [c, r] = cr(d, k);
      return [[0, -1], [1, 0], [0, 1], [-1, 0]].filter(([x, y]) => c + x * 2 >= 0 && c + x * 2 < d.C && r + y * 2 >= 0 && r + y * 2 < d.R)
        .map(([x, y]) => [k + x + y * d.C, k + x * 2 + y * 2 * d.C]);
    },
    press(d, s, k) {
      if (s.h === k) return { ...s, h: -1 };
      if (s.v[k]) return RULES.pegs.jumps(d, k).some(([mid, to]) => s.v[mid] && !s.v[to]) ? { ...s, h: k } : null;
      if (s.h < 0) return null;
      const hop = RULES.pegs.jumps(d, s.h).find(([mid, to]) => to === k && s.v[mid]);
      if (!hop) return null;
      const v = s.v.slice();
      v[s.h] = 0;
      v[hop[0]] = 0;
      v[k] = 1;
      return { v, h: -1 };
    },
    done: (d, s) => sum(s.v) === 1,
    paint: (g, d, s) => s.v.forEach((x, k) => {
      if (x) g.icon(...cr(d, k), 'marble', { lift: s.h === k });
      else if (s.h >= 0 && RULES.pegs.press(d, s, k)) g.dot(...cr(d, k), 'gold', 4);
      else g.dot(...cr(d, k), 'dark', 3);
    }),
  },
  cipher: {
    label: 'The Cipher', biome: 'U', rule: 'Set the signs, then ring the bell. Gold: right sign, right place. Pale: right sign, wrong place',
    make(rng, t) {
      const n = t < 4 ? 3 : 4;
      const hues = 4 + (t > 2) + (t > 6);
      const code = range(n).map(() => int(rng, 0, hues - 1));
      const d = { C: n + 2, R: 6, n, hues, code };
      d.live = [...range(n).map((c) => 5 * d.C + c), 5 * d.C + n];
      return { d, init: { v: new Array(n).fill(0), log: [] }, par: n * 2 + hues };
    },
    press(d, s, k) {
      const c = k % d.C;
      if (c < d.n) return { ...s, v: s.v.map((x, i) => (i === c ? (x + 1) % d.hues : x)) };
      const hit = s.v.filter((x, i) => x === d.code[i]).length;
      const all = sum(range(d.hues).map((h) => Math.min(s.v.filter((x) => x === h).length, d.code.filter((x) => x === h).length)));
      return { ...s, log: [...s.log, [...s.v, hit, all - hit]].slice(-5) };
    },
    done: (d, s) => s.log.length > 0 && s.log[s.log.length - 1][d.n] === d.n,
    solve(d, s) {
      const c = s.v.findIndex((x, i) => x !== d.code[i]);
      return 5 * d.C + (c < 0 ? d.n : c);
    },
    paint(g, d, s) {
      s.log.forEach((line, q) => {
        const r = 5 - s.log.length + q;
        for (let c = 0; c < d.n; c++) g.gem(c, r, line[c]);
        for (let i = 0; i < line[d.n] + line[d.n + 1]; i++) g.dot(d.n + (i % 2) * 0.4, r - 0.2 + (i >> 1) * 0.4, i < line[d.n] ? 'gold' : 'light', 4);
      });
      s.v.forEach((x, c) => {
        g.slab(c, 5, 5);
        g.gem(c, 5, x);
      });
      g.icon(d.n, 5, 'bell', { hue: 2 });
    },
  },
  dowsing: {
    label: 'Dowsing', biome: 'D', rule: 'Something is buried here. Each hole tells you how many steps away the nearest is', small: 1,
    make(rng, t) {
      const n = t < 3 ? 5 : t < 7 ? 6 : 7;
      const d = { C: n, R: n, at: shuffle(rng, range(n * n)).slice(0, 1 + (t > 1) + (t > 5)) };
      return { d, init: { v: new Array(n * n).fill(0) }, par: n + d.at.length * 3 };
    },
    press: (d, s, k) => (s.v[k] ? null : { v: s.v.map((x, i) => (i === k ? 1 : x)), fx: d.at.includes(k) ? 'ember' : 'push' }),
    done: (d, s) => d.at.every((k) => s.v[k]),
    solve: (d, s) => d.at.find((k) => !s.v[k]),
    paint(g, d, s) {
      const left = d.at.filter((k) => !s.v[k]);
      s.v.forEach((x, k) => {
        if (!x) return;
        const [c, r] = cr(d, k);
        g.icon(c, r, d.at.includes(k) ? 'ember' : 'pit');
        // Holes keep up to date as things are found.
        if (!d.at.includes(k) && left.length) g.num(c, r, Math.min(...left.map((i) => Math.abs((i % d.C) - c) + Math.abs(Math.floor(i / d.C) - r))), { tone: 'gold', big: true });
      });
    },
  },
  afterimage: {
    label: 'Afterimage', biome: 'T', rule: 'The eye shows you a pattern. Look away, and set it out from memory',
    make(rng, t) {
      const n = t < 3 ? 3 : t < 7 ? 4 : 5;
      const d = { C: n, R: n + 2, live: [...range(n * n), n * (n + 1) + ((n - 1) >> 1)] };
      d.want = new Array(n * n).fill(0);
      for (const k of shuffle(rng, range(n * n)).slice(0, 3 + Math.round(t * 0.7))) d.want[k] = 1;
      return { d, init: { v: new Array(n * n).fill(0), e: 1 }, par: sum(d.want) * 2 };
    },
    press(d, s, k) {
      if (k >= d.want.length) return s.e ? { ...s, e: 0 } : { v: s.v.map(() => 0), e: 1 };
      return { v: s.v.map((x, i) => (i === k ? 1 - x : x)), e: 0 };
    },
    done: (d, s) => !s.e && same(s.v, d.want),
    solve: (d, s) => s.v.findIndex((x, i) => x !== d.want[i]),
    paint(g, d, s) {
      (s.e ? d.want : s.v).forEach((x, k) => x && g.slab(...cr(d, k), s.e ? 2 : 1));
      g.icon(...cr(d, d.live[d.live.length - 1]), s.e ? 'eye' : 'eyeShut', { hue: 2 });
    },
  },
  pairs: {
    label: 'Pairs', biome: 'M', rule: 'Turn over two at a time and find the ones that match',
    make(rng, t) {
      const [C, R] = t < 2 ? [4, 2] : t < 4 ? [4, 3] : t < 7 ? [4, 4] : [5, 4];
      const n = C * R;
      const d = { C, R, face: shuffle(rng, range(n).map((i) => i >> 1)) };
      return { d, init: { v: new Array(n).fill(0), a: -1, b: -1 }, par: n };
    },
    press(d, s, k) {
      if (s.v[k] || (s.b < 0 && s.a === k)) return null;
      if (s.a < 0 || s.b >= 0) return { ...s, a: k, b: -1 };
      if (d.face[s.a] !== d.face[k]) return { ...s, b: k, fx: 'wrong' };
      return { v: s.v.map((x, i) => (i === k || i === s.a ? 1 : x)), a: -1, b: -1, fx: 'ember' };
    },
    done: (d, s) => s.v.every((x) => x),
    solve(d, s) {
      if (s.a >= 0 && s.b < 0) return range(d.face.length).find((k) => k !== s.a && d.face[k] === d.face[s.a]);
      return s.v.findIndex((x) => !x);
    },
    paint: (g, d, s) => s.v.forEach((x, k) => {
      const up = x || s.a === k || s.b === k;
      g.slab(...cr(d, k), x ? 2 : up ? 6 : 5);
      if (up) g.sigil(...cr(d, k), 7001 + d.face[k] * 13);
      else g.icon(...cr(d, k), 'dots');
    }),
  },
  oddone: {
    label: 'The Odd One', biome: 'F', rule: 'All the carvings are the same but one. Find it, three times over',
    make(rng, t) {
      const n = t < 2 ? 3 : t < 5 ? 4 : 5;
      const d = { C: n, R: n };
      d.rounds = range(3).map(() => ({ s: int(rng, 1, 1e6), at: int(rng, 0, n * n - 1), flaw: int(rng, 0, 14) }));
      return { d, init: { r: 0, miss: 0 }, par: n * n };
    },
    press(d, s, k) {
      if (d.rounds[s.r].at === k) return { ...s, r: s.r + 1, fx: 'ember' };
      return { ...s, miss: s.miss + 1, fx: 'wrong' };
    },
    done: (d, s) => s.r >= d.rounds.length,
    solve: (d, s) => d.rounds[s.r].at,
    paint(g, d, s) {
      const round = d.rounds[Math.min(s.r, d.rounds.length - 1)];
      range(d.C * d.R).forEach((k) => g.sigil(...cr(d, k), round.s, k === round.at ? round.flaw : -1));
      d.rounds.forEach((_, i) => g.dot(i * 0.6, -1, i < s.r ? 'gold' : 'dim', 5));
    },
  },
  nim: {
    label: 'The Polite Game', biome: 'U', rule: 'Take any number from one pile; then the Watcher does. Whoever takes the last stone wins',
    make(rng, t) {
      const n = t < 5 ? 3 : 4;
      const tall = 3 + (t > 1) + (t > 3) + (t > 7);
      const d = { C: n, R: tall };
      const v = range(n).map(() => int(rng, 1, tall));
      return v.reduce((a, b) => a ^ b) && sum(v) > 4 + t ? { d, init: { v }, par: sum(v) } : null;
    },
    press(d, s, k) {
      const [c, r] = cr(d, k);
      const left = d.R - 1 - r;
      if (left >= s.v[c]) return null;
      const v = s.v.slice();
      v[c] = left;
      if (!sum(v)) return { v };
      const x = v.reduce((a, b) => a ^ b);
      const j = x ? v.findIndex((q) => (q ^ x) < q) : v.indexOf(Math.max(...v));
      v[j] = x ? v[j] ^ x : v[j] - 1;
      // Beaten, the piles are set out again and nobody minds.
      return sum(v) ? { v, fx: 'push' } : { v: d.fresh.slice(), fx: 'wrong' };
    },
    ready(d, init) {
      d.fresh = init.v.slice();
    },
    done: (d, s) => sum(s.v) === 0,
    solve(d, s) {
      const x = s.v.reduce((a, b) => a ^ b);
      const c = x ? s.v.findIndex((q) => (q ^ x) < q) : s.v.indexOf(Math.max(...s.v));
      const left = x ? s.v[c] ^ x : 0;
      return (d.R - 1 - left) * d.C + c;
    },
    paint: (g, d, s) => range(d.C * d.R).forEach((k) => {
      const [c, r] = cr(d, k);
      if (d.R - 1 - r < s.v[c]) g.icon(c, r, 'boulder');
    }),
  },
  abacus: {
    label: 'Counting House', biome: 'D', rule: 'Use the three signs to turn the number into the gold one',
    make(rng, t) {
      const d = { C: 5, R: 3, live: [10, 12, 14] };
      d.ops = [['+', int(rng, 1, 5)], ['x', int(rng, 2, 3)], ['-', int(rng, 2, 7)]];
      const start = int(rng, 1, 5);
      let n = start;
      const steps = 3 + Math.round(t * 0.6);
      for (let q = 0; q < steps * 2; q++) n = this.press(d, { n }, pick(rng, d.live))?.n ?? n;
      d.goal = n;
      return { d, init: { n: start }, near: steps, exact: 1 };
    },
    press(d, s, k) {
      const [op, x] = d.ops[d.live.indexOf(k)];
      const n = op === '+' ? s.n + x : op === 'x' ? s.n * x : s.n - x;
      return n < 1 || n > 99 ? null : { n };
    },
    done: (d, s) => s.n === d.goal,
    paint(g, d, s) {
      g.slab(1, 0, 5);
      g.num(1, 0, s.n, { big: true, flat: true, tone: 'light', wide: true });
      g.icon(2, 0, 'arrow', { rot: 1, hue: 5 });
      g.slab(3, 0, 5);
      g.num(3, 0, d.goal, { big: true, flat: true, tone: 'gold', wide: true });
      d.ops.forEach(([op, x], i) => {
        g.slab(i * 2, 2, 1);
        g.num(i * 2, 2, `${op}${x}`, { big: true, flat: true, tone: 'light', wide: true });
      });
    },
  },
  liars: {
    label: 'Honest Stones', biome: 'U', rule: 'Honest stones (sun) say only true things, liars (moon) only false. Mark each one',
    make(rng, t) {
      const n = t < 2 ? 3 : t < 6 ? 4 : 5;
      const d = { C: n, R: 3, live: range(n).map((c) => n * 2 + c) };
      const sol = range(n).map(() => int(rng, 1, 2));
      // A claim is about one other stone, or about how many are honest.
      d.say = range(n).map((i) => {
        const honest = sol[i] === 1;
        if (rng() < 0.35) {
          const m = sol.filter((x) => x === 1).length;
          return honest ? [-1, m] : [-1, pick(rng, range(n + 1).filter((x) => x !== m))];
        }
        const j = pick(rng, range(n).filter((x) => x !== i));
        return [j, honest ? sol[j] : 3 - sol[j]];
      });
      const fits = range(pow(n)).filter((b) => this.true(d, range(n).map((i) => ((b >> i) & 1) + 1)));
      d.sol = sol;
      return fits.length === 1 && sol.includes(1) && sol.includes(2) ? { d, init: { v: new Array(n).fill(0) }, par: n * 3 } : null;
    },
    true: (d, v) => d.say.every(([j, x], i) => (j < 0 ? v.filter((q) => q === 1).length === x : v[j] === x) === (v[i] === 1)),
    press: (d, s, k) => ({ v: s.v.map((x, i) => (i === k % d.C ? (x + 1) % 3 : x)) }),
    done: (d, s) => s.v.every((x) => x) && RULES.liars.true(d, s.v),
    solve: (d, s) => d.C * 2 + s.v.findIndex((x, i) => x !== d.sol[i]),
    tries: 200,
    paint(g, d, s) {
      d.say.forEach(([j, x], i) => {
        g.bar(i, 0, 0.94, 0.94, 'light');
        if (j < 0) {
          g.num(i - 0.2, 0, x, { tone: 'dark', big: true });
          g.icon(i + 0.22, 0, 'tinysun');
        } else {
          g.gem(i - 0.2, 0, j, { small: true });
          g.icon(i + 0.22, 0, x === 1 ? 'tinysun' : 'tinymoon');
        }
        g.icon(i, 1, 'statue');
        g.gem(i, 1.1, i, { small: true });
        if (s.v[i]) g.icon(i, 2, s.v[i] === 1 ? 'sun' : 'moon');
        else g.dot(i, 2, 'dark', 3);
      });
    },
  },
  glass: {
    label: 'Stained Glass', biome: 'T', rule: 'Each pane mixes the light from its row with the light from its column. Match the pictures',
    make(rng, t) {
      const n = t < 3 ? 3 : t < 7 ? 4 : 5;
      const d = { C: n + 1, R: n + 1, n };
      d.live = [...range(n).map((r) => r * d.C), ...range(n).map((c) => n * d.C + c + 1)];
      d.sol = d.live.map(() => int(rng, 0, 2));
      d.show = range(n * n).map(() => rng() < 0.95 - t * 0.055);
      const v = d.live.map(() => 0);
      return new Set(d.sol.slice(0, n)).size > 1 && new Set(d.sol.slice(n)).size > 1 ? { d, init: { v }, par: sum(d.sol) + n } : null;
    },
    mix: (a, b) => (a === b ? a : 2 + a + b),
    pane: (d, v, i) => RULES.glass.mix(v[Math.floor(i / d.n)], v[d.n + (i % d.n)]),
    press: (d, s, k) => ({ v: s.v.map((x, i) => (i === d.live.indexOf(k) ? (x + 1) % 3 : x)) }),
    done: (d, s) => d.show.every((on, i) => !on || RULES.glass.pane(d, s.v, i) === RULES.glass.pane(d, d.sol, i)),
    solve: (d, s) => d.live[s.v.findIndex((x, i) => x !== d.sol[i])],
    paint(g, d, s) {
      d.live.forEach((k, i) => {
        g.icon(...cr(d, k), 'beamer', { hue: s.v[i], rot: i < d.n ? 1 : 0 });
        g.gem(...cr(d, k), s.v[i], { small: true });
      });
      d.show.forEach((on, i) => {
        const c = (i % d.n) + 1;
        const r = Math.floor(i / d.n);
        const now = RULES.glass.pane(d, s.v, i);
        g.pane(c, r, now);
        if (on) g.pane(c, r, RULES.glass.pane(d, d.sol, i), { want: true, met: now === RULES.glass.pane(d, d.sol, i) });
      });
    },
  },
  gates: {
    label: 'Clockwork Logic', biome: 'A', rule: '× wants both lit, + wants either, ≠ wants just one. Light the bottom row as shown',
    make(rng, t) {
      const n = t < 3 ? 4 : t < 7 ? 5 : 6;
      const deep = t < 5 ? 2 : 3;
      const d = { C: n * 2 - 1, R: deep + 2, n, deep, live: range(n).map((i) => i * 2) };
      d.ops = range(deep).map((l) => range(n - 1 - l).map(() => int(rng, 0, 2)));
      d.sol = range(n).map(() => int(rng, 0, 1));
      const rows = this.run(d, d.sol);
      d.want = rows[rows.length - 1];
      const works = range(pow(n)).filter((b) => same(this.run(d, range(n).map((i) => (b >> i) & 1)).pop(), d.want)).length;
      return works > 1 + Math.max(0, 5 - t) ? null : { d, init: { v: new Array(n).fill(0) }, par: n * 2 + sum(d.sol) };
    },
    run(d, v) {
      const out = [v];
      for (const ops of d.ops) {
        const a = out[out.length - 1];
        out.push(ops.map((op, i) => (op === 0 ? a[i] & a[i + 1] : op === 1 ? a[i] | a[i + 1] : a[i] ^ a[i + 1])));
      }
      return out;
    },
    press: (d, s, k) => ({ v: s.v.map((x, i) => (i === k >> 1 ? 1 - x : x)) }),
    done: (d, s) => same(RULES.gates.run(d, s.v).pop(), d.want),
    solve: (d, s) => 2 * s.v.findIndex((x, i) => x !== d.sol[i]),
    tries: 80,
    paint(g, d, s) {
      const rows = RULES.gates.run(d, s.v);
      rows.forEach((row, l) => row.forEach((x, i) => {
        const c = i * 2 + l;
        if (l < d.deep) {
          if (i < row.length - 1) g.stem(c, l, c + 1, l + 1, x ? 'gold' : 'dark', 2);
          if (i) g.stem(c, l, c - 1, l + 1, x ? 'gold' : 'dark', 2);
        }
      }));
      rows.forEach((row, l) => row.forEach((x, i) => {
        const c = i * 2 + l;
        if (!l) g.icon(c, 0, x ? 'lamp' : 'lampOff');
        else {
          g.slab(c, l, x ? 2 : 5);
          g.num(c, l, 'X+n'[d.ops[l - 1][i]], { big: true, flat: true, tone: x ? 'dark' : 'light' });
        }
        if (l === d.deep) g.icon(c, l + 1, d.want[i] ? 'lamp' : 'lampOff');
      }));
    },
  },
  shadows: {
    label: 'Two Shadows', biome: 'D', rule: 'Stack blocks to cast both shadows. The gold number is every block you have', side: 1,
    make(rng, t) {
      const n = t < 4 ? 3 : 4;
      const d = { C: n, R: n };
      const raw = range(n * n).map(() => (rng() < 0.55 ? int(rng, 1, 3) : 0));
      d.row = range(n).map((r) => Math.max(...raw.slice(r * n, r * n + n)));
      d.col = range(n).map((c) => Math.max(...range(n).map((r) => raw[r * n + c])));
      if (sum(d.row) < 4) return null;
      // The thriftiest arrangement: let one stack serve a row and a column whenever it can.
      const sol = new Array(n * n).fill(0);
      const rows = shuffle(rng, range(n)).filter((r) => d.row[r]);
      const cols = shuffle(rng, range(n)).filter((c) => d.col[c]);
      for (const r of rows.slice()) {
        const c = cols.find((x) => d.col[x] === d.row[r]);
        if (c === undefined) continue;
        sol[r * n + c] = d.row[r];
        cols.splice(cols.indexOf(c), 1);
        rows.splice(rows.indexOf(r), 1);
      }
      for (const r of rows) {
        const k = shuffle(rng, range(n)).filter((c) => d.col[c] >= d.row[r]).map((c) => r * n + c).find((q) => !sol[q]);
        if (k === undefined) return null;
        sol[k] = d.row[r];
      }
      for (const c of cols) {
        const k = shuffle(rng, range(n)).filter((r) => d.row[r] >= d.col[c]).map((r) => r * n + c).find((q) => !sol[q]);
        if (k === undefined) return null;
        sol[k] = d.col[c];
      }
      d.sol = sol;
      d.total = sum(sol);
      return { d, init: { v: new Array(n * n).fill(0) }, par: d.total + n };
    },
    press: (d, s, k) => ({ v: s.v.map((x, i) => (i === k ? (x + 1) % 4 : x)) }),
    tall: (d, v) => [range(d.R).map((r) => Math.max(...v.slice(r * d.C, r * d.C + d.C))), range(d.C).map((c) => Math.max(...range(d.R).map((r) => v[r * d.C + c])))],
    done(d, s) {
      const [row, col] = RULES.shadows.tall(d, s.v);
      return same(row, d.row) && same(col, d.col) && sum(s.v) === d.total;
    },
    solve: (d, s) => s.v.findIndex((x, i) => x !== d.sol[i]),
    paint(g, d, s) {
      const [row, col] = RULES.shadows.tall(d, s.v);
      d.row.forEach((x, r) => g.num(-1, r, x, { tone: row[r] === x ? 'gold' : 'light' }));
      d.col.forEach((x, c) => g.num(c, -1, x, { tone: col[c] === x ? 'gold' : 'light' }));
      g.num(d.C, d.R, `${sum(s.v)}/${d.total}`, { tone: sum(s.v) > d.total ? 'bad' : 'gold', wide: true });
      s.v.forEach((x, k) => {
        if (!x) return;
        g.tower(...cr(d, k), x);
        g.num(...cr(d, k), x, { big: true });
      });
    },
  },
  frogs: {
    label: 'Lily Pads', biome: 'F', rule: 'Frogs only go the way they face: one hop, or over one other. Swap the two sides',
    make(rng, t) {
      const a = t < 2 ? 2 : t < 6 ? 3 : 4;
      const b = Math.max(1, a - int(rng, 0, t > 1 ? 1 : 0));
      const gaps = t < 1 ? 2 : 1;
      const v = [...new Array(a).fill(1), ...new Array(gaps).fill(0), ...new Array(b).fill(2)];
      return { d: { C: v.length, R: 1, a, b }, init: { v: rng() < 0.5 ? v : v.slice().reverse().map((x) => (x ? 3 - x : 0)) } };
    },
    press(d, s, k) {
      const x = s.v[k];
      const step = x === 1 ? 1 : -1;
      const to = x ? [k + step, k + step * 2].find((i) => s.v[i] === 0) : undefined;
      return to === undefined || (to === k + step * 2 && !s.v[k + step]) ? null : { v: swapAt(s.v, k, to) };
    },
    done: (d, s) => s.v.lastIndexOf(2) < s.v.indexOf(1) && s.v.slice(0, s.v.lastIndexOf(2) + 1).every((x) => x === 2) && s.v.slice(s.v.indexOf(1)).every((x) => x === 1),
    paint: (g, d, s) => s.v.forEach((x, k) => {
      g.icon(k, 0, 'water');
      g.icon(k, 0, 'pad');
      if (x) g.icon(k, 0, 'frog', { flip: x === 2, hue: x === 1 ? 3 : 0 });
    }),
  },
  magic: {
    label: 'Magic Square', biome: 'R', rule: 'Swap any two stones until every line, corner lines too, adds to fifteen', side: 1,
    make(rng, t) {
      const all = range(8).map((q) => {
        let v = [2, 7, 6, 9, 5, 1, 4, 3, 8];
        for (let i = 0; i < (q & 3); i++) v = range(9).map((k) => v[(2 - (k % 3)) * 3 + Math.floor(k / 3)]);
        return q > 3 ? range(9).map((k) => v[Math.floor(k / 3) * 3 + 2 - (k % 3)]) : v;
      });
      let v = pick(rng, all);
      const count = 1 + Math.ceil(t * 0.6);
      for (let q = 0; q < count; q++) v = swapAt(v, ...shuffle(rng, range(9)).slice(0, 2));
      return { d: { C: 3, R: 3, all }, init: { v, h: -1 }, par: count * 2 };
    },
    press(d, s, k) {
      if (s.h < 0) return { ...s, h: k };
      return s.h === k ? { ...s, h: -1 } : { v: swapAt(s.v, s.h, k), h: -1 };
    },
    done: (d, s) => s.h < 0 && d.all.some((v) => same(v, s.v)),
    solve(d, s) {
      const miss = (v) => v.filter((x, i) => x !== s.v[i]).length;
      const goal = d.all.reduce((a, b) => (miss(b) < miss(a) ? b : a));
      if (s.h < 0) return goal.findIndex((x, i) => x !== s.v[i]);
      return s.v[s.h] === goal[s.h] ? s.h : s.v.indexOf(goal[s.h]);
    },
    paint(g, d, s) {
      const sums = (l) => sum(l.map((k) => s.v[k]));
      [0, 1, 2].forEach((i) => {
        const r = sums([i * 3, i * 3 + 1, i * 3 + 2]);
        const c = sums([i, i + 3, i + 6]);
        g.num(-1, i, r, { tone: r === 15 ? 'gold' : 'light', wide: true });
        g.num(i, -1, c, { tone: c === 15 ? 'gold' : 'light', wide: true });
      });
      s.v.forEach((x, k) => {
        g.slab(...cr(d, k), s.h === k ? 2 : 5);
        g.num(...cr(d, k), x, { big: true, tone: s.h === k ? 'dark' : 'light' });
      });
      const a = sums([0, 4, 8]);
      const b = sums([2, 4, 6]);
      g.num(3, 3, a, { tone: a === 15 ? 'gold' : 'light', wide: true });
      g.num(3, -1, b, { tone: b === 15 ? 'gold' : 'light', wide: true });
    },
  },
  linkedrings: {
    label: 'Linked Rings', biome: 'T', rule: 'The first ring moves freely. Any other moves only when the one before it is on and all before that are off',
    make(rng, t) {
      const n = t < 2 ? 3 : t < 6 ? 4 : 5;
      const v = range(n).map((i) => (i === n - 1 ? 1 : int(rng, 0, 1)));
      return { d: { C: n, R: 2, live: range(n * 2) }, init: { v } };
    },
    press(d, s, k) {
      const i = k % d.C;
      if (i && (!s.v[i - 1] || s.v.slice(0, i - 1).some((x) => x))) return null;
      return { v: s.v.map((x, q) => (q === i ? 1 - x : x)) };
    },
    canon: (d) => range(d.C),
    done: (d, s) => s.v.every((x) => !x),
    paint(g, d, s) {
      g.stem(-0.4, 0, d.C - 0.6, 0, 'gold', 3);
      s.v.forEach((x, i) => g.icon(i, x ? 0 : 1, 'hoop', { hue: x ? 2 : 5 }));
    },
  },
  flood: {
    label: 'Spilled Dye', biome: 'M', rule: 'Dye spreads from the corner. Make the floor one colour before the jar runs dry',
    make(rng, t) {
      const n = t < 3 ? 4 : t < 7 ? 5 : 6;
      const hues = 3 + (t > 1) + (t > 5);
      const d = { C: Math.max(n, hues), R: n + 2, n, hues };
      d.live = range(hues).map((c) => (n + 1) * d.C + c);
      const v = range(n * n).map(() => int(rng, 0, hues - 1));
      let s = { v, left: 99 };
      let used = 0;
      while (!this.done(d, s)) {
        s = this.press(d, s, this.greedy(d, s));
        used++;
      }
      return { d, init: { v, left: used + (t < 4 ? 2 : t < 8 ? 1 : 0) }, par: used };
    },
    pool(d, v) {
      const box = { C: d.n, R: d.n };
      const out = [0];
      for (let q = 0; q < out.length; q++) for (const k of orth(box, out[q])) if (v[k] === v[0] && !out.includes(k)) out.push(k);
      return out;
    },
    press(d, s, k) {
      const h = k - (d.n + 1) * d.C;
      if (h === s.v[0] || s.left < 1) return null;
      const wet = RULES.flood.pool(d, s.v);
      return { v: s.v.map((x, i) => (wet.includes(i) ? h : x)), left: s.left - 1, fx: 'tide' };
    },
    greedy(d, s) {
      let best = -1;
      let most = -1;
      for (const k of d.live) {
        const r = RULES.flood.press(d, s, k);
        const size = r ? RULES.flood.pool(d, r.v).length : -1;
        if (size > most) {
          most = size;
          best = k;
        }
      }
      return best;
    },
    done: (d, s) => s.v.every((x) => x === s.v[0]),
    solve(d, s) {
      // Follow the plan only while there is dye enough to see it through.
      let left = s;
      while (!RULES.flood.done(d, left)) {
        if (left.left < 1) return -1;
        left = RULES.flood.press(d, left, RULES.flood.greedy(d, left));
      }
      return RULES.flood.greedy(d, s);
    },
    paint(g, d, s) {
      s.v.forEach((x, i) => {
        g.slab(i % d.n, Math.floor(i / d.n), x, { full: true });
        g.gem(i % d.n, Math.floor(i / d.n), x, { small: true });
      });
      d.live.forEach((k, h) => {
        g.slab(...cr(d, k), h);
        g.gem(...cr(d, k), h, { small: true });
      });
      g.num(0, -1, s.left, { tone: s.left < 3 ? 'bad' : 'gold' });
    },
  },
};

// Binds a rule set that needs its data to the plain (d, s) shape used everywhere else.
function lazy(build) {
  return {
    press: (d, s, k) => build(d).press(s, k),
    done: (d, s) => build(d).done(s),
    solve: (d, s) => build(d).solve(s),
  };
}

// --- One engine for all of them ------------------------------------------------------

function wrap(kind, spec) {
  const strip = ({ p: _p, ...s }) => s;
  const press = (d, s, k) => {
    const r = d.live.includes(k) ? spec.press(d, s, k) : null;
    if (!r) return null;
    const { fx, ...next } = r;
    return { s: { ...s, ...next }, fx };
  };
  const find = (d, s, cap) => {
    if (spec.path) {
      const path = spec.path(d, s);
      return path ? { path } : { stuck: true };
    }
    // Presses that amount to the same thing are only tried once.
    const keys = spec.canon ? spec.canon(d) : d.live;
    return search(s, (q) => (spec.moves ? spec.moves(d, q) : keys).flatMap((k) => {
      const r = press(d, q, k);
      return r ? [[k, r.s]] : [];
    }), (q) => spec.done(d, q), { key: spec.key, cap });
  };
  return {
    label: spec.label,
    rule: spec.rule,
    biome: spec.biome,
    family: 'machine',
    paint: (g, room, s) => spec.paint(g, room.data, s),
    generate(rng, tier) {
      const found = [];
      for (let q = 0; q < (spec.tries || 12); q++) {
        const m = spec.make(rng, tier);
        if (!m) continue;
        const { d } = m;
        d.live ||= range(d.C * d.R);
        spec.ready?.(d, m.init);
        if (spec.done(d, m.init)) continue;
        let { par } = m;
        if (!par) {
          const r = find(d, m.init, 9000);
          if (!r.path) continue;
          par = r.path.length;
        }
        const room = tablet(tier, d.C, d.R, spec.side || 0);
        room.kind = kind;
        Object.assign(room.data, d);
        room.data.g.forEach((i, k) => {
          if (!d.live.includes(k)) room.tiles[i] = T.FLOOR;
        });
        room.init = { p: room.start, ...m.init };
        room.par = presses(par);
        if (!wellConnected(room)) continue;
        if (!m.near) return room;
        found.push({ room, off: Math.abs(par - m.near), par });
      }
      // Of a handful, keep the one whose answer is nearest the length this tier asks for.
      found.sort((a, b) => a.off - b.off);
      return found.length ? found[0].room : null;
    },
    act(room, s, i) {
      const { p } = s;
      const r = press(room.data, strip(s), room.data.g.indexOf(i));
      return r && { state: { p, ...r.s }, fx: r.fx || 'lever' };
    },
    move: walkStep,
    solved: (room, s) => spec.done(room.data, s),
    hint(room, s) {
      const d = room.data;
      if (spec.solve) {
        const k = spec.solve(d, s);
        return k === undefined || k === null || k < 0 ? { unsure: true } : { act: d.g[k] };
      }
      const r = find(d, strip(s), 60000);
      if (r.path) return { act: d.g[r.path[0]] };
      return r.capped ? { unsure: true } : { stuck: true };
    },
  };
}

export const MACHINES = Object.fromEntries(Object.entries(RULES).map(([k, spec]) => [k, wrap(k, spec)]));
