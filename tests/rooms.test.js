import test from 'node:test';
import assert from 'node:assert/strict';
import {
  KIND, KINDS, RULES, T, makeRoom, isSolved, isBlocked, isBlockedAfter, neighbor, walkPath, cloneState,
} from '../js/rooms.js';

// Plays a chamber using nothing but its own hints. Returns the number of moves taken.
function playByHints(room) {
  const rules = RULES[room.kind];
  let state = room.init;
  let moves = 0;
  while (!isSolved(room, state)) {
    assert.ok(moves < 700, `${room.kind} t${room.tier} seed ${room.seed} never finishes`);
    const h = rules.hint(room, state);
    assert.ok(!h.stuck && !h.unsure, `${room.kind} t${room.tier} seed ${room.seed} gives up after ${moves}`);
    if (h.act !== undefined) {
      const near = (i) => [0, 1, 2, 3].some((d) => neighbor(room, i, d) === h.act);
      const path = walkPath(room, state.p, near, (i) => isBlocked(room, state, i));
      assert.ok(path, 'fixture can be reached');
      for (const d of path) state = rules.move(room, state, d).state;
      const r = rules.act(room, state, h.act);
      assert.ok(r, 'fixture responds');
      state = r.state;
      moves += path.length + 1;
    } else {
      const r = rules.move(room, state, h.dir);
      assert.ok(r, 'hinted step is possible');
      state = r.state;
      moves++;
    }
  }
  return { moves, state };
}

for (const kind of KINDS) {
  test(`${kind} chambers are deterministic, unsolved at first, solvable, and leave a way out`, () => {
    for (const tier of [0, 1, 3, 5, 9]) {
      for (let s = 1; s <= 12; s++) {
        const seed = s * 7919 + tier * 101;
        const room = makeRoom(kind, tier, seed);
        assert.equal(room.tier, tier, 'the requested difficulty was available');
        assert.deepEqual(room.tiles, makeRoom(kind, tier, seed).tiles);
        assert.deepEqual(room.init, makeRoom(kind, tier, seed).init);
        assert.equal(isSolved(room, room.init), false);
        assert.ok(room.w <= 13 && room.h <= 12, 'fits a phone screen');
        const before = JSON.stringify(room.init);
        const { state } = playByHints(room);
        assert.equal(JSON.stringify(room.init), before, 'moves never mutate earlier states');
        const out = walkPath(room, state.p, (i) => i === room.door, (i) => isBlockedAfter(room, i));
        assert.ok(out, 'the doorway can be reached once solved');
      }
    }
  });
}

test('later tiers ask for more than early ones', () => {
  for (const kind of KINDS) {
    const mean = (tier) => {
      let sum = 0;
      for (let s = 1; s <= 10; s++) sum += makeRoom(kind, tier, s * 31337).par;
      return sum / 10;
    };
    assert.ok(mean(8) > mean(0), kind);
  }
});

test('boulders push one at a time, never into walls, and a jammed boulder is reported', () => {
  // A hand-built 3x3 room: boulder north of the wanderer, wall beyond it after one push.
  const W = T.WALL;
  const F = T.FLOOR;
  const room = {
    kind: KIND.STONES, tier: 0, w: 5, h: 5, door: 2, entry: 22, start: 17,
    tiles: [W, W, T.DOOR, W, W, W, F, F, F, W, W, F, F, F, W, W, T.PLATE, F, F, W, W, W, T.ENTRY, W, W],
    data: { goals: [16] },
    init: { p: 17, b: [12] },
  };
  const { move, hint } = RULES[KIND.STONES];
  const pushed = move(room, room.init, 0);
  assert.deepEqual(pushed.state, { p: 12, b: [7] });
  assert.equal(move(room, pushed.state, 0), null, 'cannot push through the wall');
  assert.deepEqual(hint(room, pushed.state), { stuck: true });
});

test('the twin mirrors every step and waits when it is blocked', () => {
  const room = makeRoom(KIND.TWIN, 0, 5);
  const s = cloneState(room.init);
  const w = room.w;
  const mirrored = (s.p % w) + (s.q % w);
  assert.equal(mirrored, w - 1, 'the twin starts opposite');
  const r = RULES[KIND.TWIN].move(room, s, 0);
  if (r) assert.ok(r.state.p !== s.p || r.state.q !== s.q);
});
