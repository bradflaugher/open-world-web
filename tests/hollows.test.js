import test from 'node:test';
import assert from 'node:assert/strict';
import { World, MT, MTF, MT_FLAGS, worldDist } from '../js/world.js';
import { Game } from '../js/game.js';
import { EASY_KINDS, deepRoom, describeDaily, describeHollow, directionFrom, dailySeed } from '../js/hollows.js';
import { KIND, KINDS, SANCTUM, RULES, makeRoom, neighbor } from '../js/rooms.js';
import { playByHints } from './play-by-hints.js';
import { createBook, addRelic, finishDaily, currentStreak, toggleFlair, MAX_RELICS } from '../js/book.js';
import { hollowName, makeRelic, relicGlyph } from '../js/names.js';
import { FLAIR, SLOTS } from '../js/flair.js';
import { dailyNote } from '../js/share.js';
import { swipeDir, trail } from '../js/touch.js';

const DT = 1 / 60;
const VEC = [[0, -1], [1, 0], [0, 1], [-1, 0]];
const REST = { mx: 0, my: 0, run: false, actHeld: false };

const settle = (g, seconds = 1.6) => {
  for (let t = 0; t < seconds && g.hollow; t += DT) g.update(DT, REST);
};
const push = (g, dir) => {
  g.update(DT, { ...REST, mx: VEC[dir][0], my: VEC[dir][1] });
  do g.update(DT, REST); while (g.hollow && (g.hollow.anim || g.hollow.queued >= 0));
};

// Plays the current chamber through real input, following hints, then walks out of the door.
function playChamber(g) {
  const run = g.hollow;
  const index = run.index;
  for (let n = 0; n < 900 && g.hollow === run && run.index === index && !run.solved && !run.fade; n++) {
    const h = RULES[run.kind].hint(run.room, run.state);
    assert.ok(!h.stuck && !h.unsure);
    if (h.act !== undefined) {
      run.tap(h.act); // walk over and use it, as a finger would
      for (let k = 0; k < 600 && (run.route.length || run.routeAct >= 0 || run.anim); k++) g.update(DT, REST);
    } else {
      push(g, h.dir);
    }
  }
  if (g.hollow === run && run.index === index && !run.fade) {
    assert.equal(run.solved, true);
    run.tap(run.room.door);
    for (let k = 0; k < 900 && !run.fade; k++) g.update(DT, REST);
  }
  settle(g, 0.8);
}

test('every world has a hollow by the first fire, on open ground, reachable by its own path', () => {
  for (let seed = 1; seed < 60; seed += 3) {
    const w = new World(seed);
    const h = w.homeHollow;
    assert.equal(w.mtAt(h.x, h.y), MT.HOLLOW);
    const d = worldDist(w.start.x, w.start.y, h.x, h.y);
    assert.ok(d > 8 && d < 14);
    // Flood from the fire: the ground in front of the doorway must connect without any item.
    const seen = new Set();
    const stack = [[w.start.x, w.start.y + 1]];
    let found = false;
    while (stack.length && !found) {
      const [x, y] = stack.pop();
      const k = `${x},${y}`;
      if (seen.has(k) || worldDist(x, y, w.start.x, w.start.y) > 24 || (MT_FLAGS[w.mtAt(x, y)] & MTF.SOLID)) continue;
      seen.add(k);
      found = x === h.x && y === h.y + 1;
      for (const [dx, dy] of VEC) stack.push([x + dx, y + dy]);
    }
    assert.ok(found, `seed ${seed}: the first doorway can be walked to`);
  }
});

test('hollows are scattered endlessly, clear of the beacons and the Heart', () => {
  const w = new World(77);
  let count = 0;
  for (let cy = 1000; cy < 1024; cy++) {
    for (let cx = 1000; cx < 1024; cx++) {
      const h = w.hollowInCell(cx, cy);
      if (!h) continue;
      count++;
      assert.equal(w.mtAt(h.x, h.y), MT.HOLLOW);
      assert.equal(MT_FLAGS[w.mtAt(h.x, h.y + 1)] & MTF.SOLID, 0, 'standing room outside');
      assert.deepEqual(w.hollowByKey(h.key), h);
      for (const b of [...w.beacons, w.heart]) assert.ok(worldDist(h.x, h.y, b.x, b.y) > 12);
    }
  }
  assert.ok(count > 200, `expected plenty of doorways, found ${count}`);
});

test('a whole hollow can be entered, solved, and left with a keepsake, a star and a sigil', () => {
  const g = new Game({ seed: 4242 });
  const h = g.world.homeHollow;
  g.player.x = h.x + 0.5;
  g.player.y = h.y + 1.5;
  g.player.fx = 0;
  g.player.fy = -1;
  assert.equal(g.getContextAction().kind, 'enter-hollow');
  assert.equal(g.performAction(), true);
  settle(g, 0.8);
  const { spec } = g.hollow;
  playChamber(g);
  assert.equal(g.hollow.index, 1);
  assert.equal(g.hollowProgress.home, 1);

  // Leaving half way keeps the chambers already opened, even across a reload.
  g.hollow.leave();
  settle(g);
  assert.equal(g.hollow, null);
  const again = new Game(JSON.parse(JSON.stringify(g.serialize())));
  again.enterHollow(again.world.homeHollow);
  assert.equal(again.hollow.index, 1);
  settle(again, 0.8);
  while (again.hollow) playChamber(again);

  assert.ok(again.world.clearedHollows.has('home'));
  assert.equal(again.world.mtAt(h.x, h.y), MT.HOLLOW_LIT);
  assert.equal(again.stars, 4);
  assert.equal(again.book.relics.length, 1);
  assert.equal(again.book.sigils[spec.kind], 1);
  assert.equal(Math.floor(again.player.y), h.y + 1, 'back outside the doorway');

  // Revisiting is welcome but gives nothing twice.
  again.enterHollow(again.world.homeHollow);
  settle(again, 0.8);
  while (again.hollow) playChamber(again);
  assert.equal(again.book.relics.length, 1);
  assert.equal(again.stars, 4);
});

test('the Deep remembers its floor, rests every fifth, and never deals the same art twice running', () => {
  const kinds = [];
  for (let f = 1; f <= 600; f++) {
    const r = deepRoom(99, f);
    if (f % 5 === 0) assert.equal(r.kind, SANCTUM);
    else kinds.push(r.kind);
  }
  assert.equal(new Set(kinds).size, KINDS.length);
  kinds.forEach((k, i) => assert.notEqual(k, kinds[i - 1]));

  const g = new Game({ seed: 5, book: { deep: { seed: 1234 } } });
  g.enterDeep();
  settle(g, 0.8);
  for (let f = 1; f <= 6; f++) {
    assert.equal(g.hollow.floor, f);
    playChamber(g);
  }
  assert.equal(g.book.deep.floor, 6);
  assert.equal(g.book.relics.length, 1);
  g.hollow.leave();
  settle(g);
  g.newWorld(9, false);
  g.enterDeep();
  assert.equal(g.hollow.floor, 7, 'the well is the same one in every world');
});

test('a deep landing gives its keepsake once, and later landings still have theirs', () => {
  const g = new Game({ seed: 5, book: { deep: { seed: 1234, floor: 4 } } });
  g.enterDeep();
  settle(g, 0.8);
  g.hollow.tap(g.hollow.room.data.pedestal);
  settle(g, 3);
  assert.equal(g.book.relics.length, 1);
  g.hollow.leave();
  settle(g);
  g.enterDeep();
  assert.equal(g.hollow.solved, true, 'already emptied');
  g.hollow._load(9);
  assert.equal(g.hollow.solved, false, 'floor 10 is untouched');
});

test('the daily hollow is the same for everyone and pays out once', () => {
  assert.equal(dailySeed('2026-12-23'), dailySeed('2026-12-23'));
  assert.notEqual(dailySeed('2026-12-23'), dailySeed('2026-12-24'));
  const g = new Game({ seed: 5 });
  const twin = new Game({ seed: 900 });
  g.enterDaily('2026-12-23');
  twin.enterDaily('2026-12-23');
  assert.deepEqual(g.hollow.spec, twin.hollow.spec);
  assert.equal(new Set(g.hollow.spec.rooms.map((r) => r.kind)).size, 4);
  settle(g, 0.8);
  while (g.hollow) playChamber(g);
  assert.equal(g.book.daily.last, '2026-12-23');
  assert.equal(g.book.relics.length, 1);
  g.enterDaily('2026-12-23');
  assert.equal(g.hollow.index, 0);
  settle(g, 0.8);
  while (g.hollow) playChamber(g);
  assert.equal(g.book.relics.length, 1);
});

test('daily streaks grow on consecutive days, across month ends, and lapse gently', () => {
  const b = createBook();
  assert.equal(finishDaily(b, '2026-02-27'), true);
  assert.equal(finishDaily(b, '2026-02-28'), true);
  assert.equal(finishDaily(b, '2026-02-28'), false);
  assert.equal(finishDaily(b, '2026-03-01'), true);
  assert.equal(b.daily.streak, 3);
  assert.equal(currentStreak(b, '2026-03-02'), 3);
  assert.equal(currentStreak(b, '2026-03-03'), 0);
  finishDaily(b, '2026-03-09');
  assert.equal(b.daily.streak, 1);
  assert.equal(b.daily.best, 3);
});

test('one tap is one tile; holding walks on; undo and reset give everything back', () => {
  const g = new Game({ seed: 5 });
  g._startRun({
    type: 'hollow', key: 'x', seed: 1, name: 'x', kind: KIND.FOOTFALL, rooms: [{ kind: KIND.FOOTFALL, tier: 2, seed: 3 }],
  }, {});
  settle(g, 0.8);
  const run = g.hollow;
  const start = run.state.p;
  for (let i = 0; i < 6; i++) g.update(DT, { ...REST, my: -1 }); // a 100 ms tap
  settle(g, 0.6);
  assert.equal(run.state.p, start - run.room.w);
  assert.equal(run.undo(), true);
  assert.equal(run.state.p, start);
  assert.equal(run.undo(), false);

  push(g, 0);
  const moved = run.state.p;
  assert.equal(run.reset(), true);
  assert.equal(run.state.p, start);
  assert.equal(run.undo(), true, 'even a reset can be undone');
  assert.equal(run.state.p, moved);
});

test('rolling between two arrow keys turns once and never sneaks in an extra step', () => {
  let held = directionFrom(1, 0, -1, false);
  assert.deepEqual(held, { dir: 1, diagonal: false });
  held = directionFrom(0.71, -0.71, held.dir, held.diagonal); // up joins right
  assert.equal(held.dir, 0);
  held = directionFrom(0.71, -0.71, held.dir, held.diagonal); // both still down
  assert.equal(held.dir, 0);
  assert.equal(directionFrom(0.1, 0.1).dir, -1);
});

test('hollow descriptions scale with distance and always end in a sanctum', () => {
  const kinds = new Set();
  for (let s = 0; s < 6000; s++) {
    const d = describeHollow({ key: 'k', seed: s * 7717, biome: s % 10, tier: s % 10 });
    kinds.add(d.kind);
    assert.equal(d.rooms[d.rooms.length - 1].kind, SANCTUM);
    assert.ok(d.rooms.length >= 3 && d.rooms.length <= 6);
  }
  assert.equal(kinds.size, KINDS.length + 1, 'every art and the grand hollows');
});

test('old saves load, and the book survives a brand-new world', () => {
  const old = {
    v: 1, seed: 321, worldNumber: 3, stars: 28, items: [true, true, false], beaconsLit: [true, false, false],
  };
  const g = new Game(old);
  assert.equal(g.stars, 28);
  assert.equal(g.worldNumber, 3);
  assert.equal(g.book.relics.length, 0);
  addRelic(g.book, makeRelic(5, 1, KIND.ICE));
  g.world.markHollowCleared('home');
  g.newWorld(8, false);
  assert.equal(g.book.relics.length, 1);
  assert.equal(g.world.clearedHollows.size, 0);

  // Damaged book data never stops the game from starting.
  const odd = new Game({ seed: 3, book: { relics: [null, { n: 5 }, 'x'], sigils: { ice: -4 }, dye: 'ice', deep: 7, daily: null } });
  assert.equal(odd.book.relics.length, 0);
  assert.equal(odd.book.wear.cloak, null);

  // A cloak dyed before there was any other flair is still being worn.
  const dyed = new Game({ seed: 3, book: { sigils: { ice: 2 }, dye: 'ice' } });
  assert.equal(dyed.book.wear.cloak, 'ice');
  assert.deepEqual(new Game(JSON.parse(JSON.stringify(dyed.serialize()))).book.wear, dyed.book.wear);
});

test('keepsakes: names and portraits are endless, stable, and capped without losing the fabled', () => {
  const names = new Set();
  for (let s = 0; s < 3000; s++) names.add(makeRelic(s * 104729, 3, KIND.ICE).n);
  assert.ok(names.size > 2500);
  assert.deepEqual(relicGlyph(42), relicGlyph(42));
  assert.notDeepEqual(relicGlyph(42), relicGlyph(43));
  for (const k of KINDS) {
    assert.ok(SLOTS.includes(FLAIR[k]?.slot), `${k} has something to wear`);
    assert.ok(hollowName(7, k).length > 4);
  }
  const b = createBook();
  for (let s = 0; s < MAX_RELICS + 50; s++) addRelic(b, { s, n: 'x', r: s === 3 ? 3 : 0 });
  assert.equal(b.relics.length, MAX_RELICS);
  assert.ok(b.relics.some((r) => r.r === 3));
  assert.equal(b.found, MAX_RELICS + 50);
});

test('discoveries in the open: rings of fire, stone hands, named places and the golden bird', () => {
  const g = new Game({ seed: 11 });
  const w = g.world;
  let ring = null;
  let hand = null;
  for (let cy = 2040; cy < 2075; cy++) {
    for (let cx = 2040; cx < 2075; cx++) {
      const p = w.poiInCell(cx, cy);
      if (p?.type === 'ring' && !ring) {
        const r = w.ringAt(p.x + 2, p.y);
        if (r.fires.every((f) => w.mtAt(f.x, f.y) === MT.FIRE_COLD)) ring = r;
      }
      if (p?.type === 'hand' && !hand && w.mtAt(p.x, p.y) === MT.STATUE_HAND) hand = p;
    }
  }
  assert.ok(ring && hand);
  for (const f of ring.fires) {
    assert.equal(g.stars, 3);
    g.player.x = f.x + 0.5;
    g.player.y = f.y + 1.5;
    g.player.fx = 0;
    g.player.fy = -1;
    assert.equal(g.getContextAction().kind, 'light-fire');
    g.performAction();
  }
  assert.equal(g.stars, 4);

  const known = g.foundHollows.size;
  assert.equal(g._touchHand(hand.x, hand.y), true);
  assert.equal(g.foundHollows.size, known + 1);

  g.player.x = w.start.x + 0.5;
  g.player.y = w.start.y + 1.5;
  for (let i = 0; i < 60; i++) g.update(0.05, REST);
  assert.ok(g.book.places >= 1);

  // Follow the bird: it leads to a doorway nobody had found yet.
  const target = w.nearestHollow(g.player.x, g.player.y, (h) => !g.foundHollows.has(h.key), 2);
  g._summonGuide(target);
  for (let i = 0; i < 3000 && g.guide; i++) {
    g.player.x = g.guide.x;
    g.player.y = g.guide.y;
    g.watchers = [];
    g.update(0.05, REST);
  }
  assert.ok(g.foundHollows.has(target.key));
});

test('a level of the tap interface: tapping a boulder beside you pushes it', () => {
  const g = new Game({ seed: 5 });
  g._startRun({
    type: 'hollow', key: 'x', seed: 1, name: 'x', kind: KIND.STONES, rooms: [{ kind: KIND.STONES, tier: 0, seed: 21 }],
  }, {});
  settle(g, 0.8);
  const run = g.hollow;
  for (let n = 0; n < 60 && !run.solved; n++) {
    const h = RULES[run.kind].hint(run.room, run.state);
    const ahead = neighbor(run.room, run.state.p, h.dir);
    run.tap(ahead);
    do g.update(DT, REST); while (run.anim || run.queued >= 0 || run.route.length);
  }
  assert.equal(run.solved, true);
});

test('Reset is offered for changes that leave no undo step, such as a half-played tune', () => {
  const g = new Game({ seed: 5 });
  g._startRun({
    type: 'hollow', key: 'x', seed: 1, name: 'x', kind: KIND.CHIMES, rooms: [{ kind: KIND.CHIMES, tier: 2, seed: 3 }],
  }, {});
  settle(g, 0.8);
  const run = g.hollow;
  assert.equal(run.canReset, false);
  run._use(RULES[KIND.CHIMES].hint(run.room, run.state).act);
  assert.equal(run.canUndo, false);
  assert.equal(run.canReset, true);
  assert.equal(run.reset(), true);
  assert.equal(run.state.k, 0);
  assert.equal(run.canReset, false);
});

test('no chamber can hold you: the way out is always open and leaves you where you came in', () => {
  for (const kind of KINDS) {
    const g = new Game({ seed: 5 });
    const { items } = JSON.parse(JSON.stringify(g.serialize()));
    const at = [g.player.x, g.player.y];
    g._startRun({ type: 'hollow', key: 'x', seed: 1, name: 'x', kind, rooms: [{ kind, tier: 2, seed: 9 }] }, {});
    settle(g, 0.8);
    for (const d of [0, 1, 0, 3, 0]) push(g, d); // wander about without a thought
    g.hollow.leave();
    settle(g);
    assert.equal(g.hollow, null, kind);
    assert.ok(Math.hypot(g.player.x - at[0], g.player.y - at[1]) < 2, kind);
    assert.deepEqual(g.serialize().items, items, 'borrowed skills stay behind');
  }
});

test('flair arrives with the keepsake, is worn at once if the slot is empty, and can be swapped', () => {
  const g = new Game({ seed: 5 });
  g._startRun({
    type: 'hollow', key: 'home', seed: 1, name: 'x', kind: 'keys', rooms: [{ kind: 'keys', tier: 0, seed: 1 }, { kind: 'bridges', tier: 0, seed: 1 }, { kind: 'switches', tier: 0, seed: 1 }, { kind: SANCTUM, tier: 0, seed: 1 }],
  }, {});
  settle(g, 0.8);
  playChamber(g);
  assert.equal(g.book.sigils.keys, 0, 'not until the hollow is finished');
  const again = new Game(JSON.parse(JSON.stringify(g.serialize())));
  assert.deepEqual(again.book.pending, ['keys'], 'and never forgotten on the way');
  while (g.hollow) playChamber(g);
  assert.deepEqual(g.book.wear, { cloak: null, mask: 'keys', trail: 'bridges', pal: null });
  toggleFlair(g.book, 'switches');
  assert.equal(g.book.wear.mask, 'switches');
  toggleFlair(g.book, 'switches');
  assert.equal(g.book.wear.mask, null);
  toggleFlair(g.book, 'ice');
  assert.equal(g.book.wear.cloak, null, 'only what has been earned');
});

test('a tap in a leaning room leans, even where the stair is; elsewhere the stair still leads out', () => {
  const start = (kind) => {
    const g = new Game({ seed: 5 });
    g._startRun({ type: 'hollow', key: 'x', seed: 1, name: 'x', kind, rooms: [{ kind, tier: 1, seed: 50 }] }, {});
    settle(g, 0.8);
    return g;
  };
  const lean = start('tilt');
  RULES.tilt.move(lean.hollow.room, lean.hollow.state, 2) && lean.hollow.tap(lean.hollow.room.entry);
  settle(lean, 1.6);
  assert.ok(lean.hollow, 'still inside');
  const plain = start('keys');
  plain.hollow.tap(plain.hollow.room.entry);
  settle(plain, 1.6);
  assert.equal(plain.hollow, null);
});

test('touching yourself while facing the stair never walks you out', () => {
  for (const kind of KINDS) {
    const g = new Game({ seed: 5 });
    g._startRun({ type: 'hollow', key: 'x', seed: 1, name: 'x', kind, rooms: [{ kind, tier: 2, seed: 9 }, { kind: SANCTUM, tier: 0, seed: 1 }] }, {});
    settle(g, 1.1);
    g.hollow.facing = 2; // turned back toward the way out
    const run = g.hollow;
    run.tap(run.state.p);
    settle(g, 1.1);
    assert.equal(g.hollow, run, `${kind} left the chamber`);
  }
});

test('a swipe is one tile even when the thumb lingers, and a held one keeps walking', () => {
  const g = new Game({ seed: 5 });
  g._startRun({ type: 'hollow', key: 'x', seed: 1, name: 'x', kind: 'fill', rooms: [{ kind: SANCTUM, tier: 0, seed: 1 }] }, {});
  settle(g, 1.1);
  const run = g.hollow;
  const { p } = run.state;
  for (let t = 0; t < 0.3; t += DT) g.update(DT, { my: -1, mx: 0, swipe: true });
  settle(g, 0.4);
  assert.equal(run.state.p, p - run.room.w);
  for (let t = 0; t < 0.6; t += DT) g.update(DT, { my: 1, mx: 0, swipe: true });
  settle(g, 0.4);
  assert.ok(run.state.p >= p);
});

test('a thumb near the diagonal keeps its direction, and the stick trails behind it', () => {
  assert.equal(swipeDir(10, 2), 1);
  assert.equal(swipeDir(-10, 11, 3), 3);
  assert.equal(swipeDir(-10, 14, 3), 2);
  assert.equal(swipeDir(11, -10, 0), 0);
  assert.equal(swipeDir(14, -10, 0), 1);
  assert.deepEqual(trail(0, 0, 100, 0, 30), [70, 0]);
  assert.deepEqual(trail(0, 0, 10, 0, 30), [0, 0]);
});

test('the daily note counts hints by chamber, survives a save, and a replay leaves it alone', () => {
  let g = new Game({ seed: 3 });
  g.enterDaily('2026-12-23');
  for (let t = 0; t < 70; t++) g.update(1 / 60, {});
  assert.ok(g.hollow.showHint());
  g = new Game(JSON.parse(JSON.stringify(g.serialize())));
  assert.deepEqual(g.book.daily.hints, [1, 0, 0]);
  g.book.daily.last = '2026-12-23';
  g.enterDaily('2026-12-23');
  for (let t = 0; t < 70; t++) g.update(1 / 60, {});
  g.hollow.showHint();
  assert.deepEqual(g.book.daily.hints, [1, 0, 0]);
  const note = dailyNote({ name: 'The Low Hall', date: '2026-12-23', hints: g.book.daily.hints, streak: 4 });
  assert.equal(note, 'Open World · Daily Hollow, December 23\nThe Low Hall\n💡🔥🔥 1 hint · 4 days running\nhttps://open-world.win/#daily');
  g.enterDaily('2026-12-24');
  assert.deepEqual(g.book.daily.hints, []);
});

test('a damaged save still opens', () => {
  const g = new Game({ seed: 3, mods: [null, 4, [1, 2, 'x']], oldCairns: [null, { dx: 'a' }, { dx: 1, dy: 2 }], book: { daily: { hints: 'x' } } });
  assert.equal(g.world.oldCairns.length, 1);
  g.update(1 / 60, { mx: 1 });
});

test('every daily opens with a short, easy chamber, and they all take their turn', () => {
  const seen = new Set();
  for (let day = 0; day < 300; day++) {
    const date = new Date(Date.UTC(2026, 11, 23 + day)).toISOString().slice(0, 10);
    const { rooms } = describeDaily(date);
    assert.ok(EASY_KINDS.includes(rooms[0].kind), `${date} opens on ${rooms[0].kind}`);
    assert.equal(new Set(rooms.map((r) => r.kind)).size, 4, `${date} repeats a kind`);
    const { moves } = playByHints(makeRoom(rooms[0].kind, rooms[0].tier, rooms[0].seed));
    assert.ok(moves > 0 && moves <= 30, `${date} ${rooms[0].kind} takes ${moves}`);
    seen.add(rooms[0].kind);
  }
  assert.deepEqual([...seen].sort(), [...EASY_KINDS].sort());
});
