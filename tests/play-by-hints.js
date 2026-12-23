// Shared by the chamber tests: solves rooms using nothing but their own hints.
import assert from 'node:assert/strict';
import { RULES, makeRoom, isSolved, isBlocked, isBlockedAfter, neighbor, walkPath, T } from '../js/rooms.js';

// Plays a chamber using nothing but its own hints. Returns the number of moves taken.
export function playByHints(room) {
  const rules = RULES[room.kind];
  let state = room.init;
  let moves = 0;
  while (!isSolved(room, state)) {
    assert.ok(moves < 700, `${room.kind} t${room.tier} seed ${room.seed} never finishes`);
    const h = rules.hint(room, state);
    assert.ok(!h.stuck && !h.unsure, `${room.kind} t${room.tier} seed ${room.seed} gives up after ${moves}`);
    if (h.act !== undefined && (rules.steps || room.tiles[h.act] === T.CELL)) {
      // Tiles answer from anywhere; a skill works on whatever is right in front.
      if (rules.steps) assert.ok([0, 1, 2, 3].some((d) => neighbor(room, state.p, d) === h.act), 'the obstacle is beside the wanderer');
      const r = rules.act(room, state, h.act);
      assert.ok(r, `${room.kind} t${room.tier} seed ${room.seed}: the hinted touch does something`);
      state = r.state;
      moves++;
    } else if (h.act !== undefined) {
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

const TIERS = [0, 1, 3, 5, 9];

export function checkKind(kind, seeds = 12) {
  for (const tier of TIERS) {
    for (let s = 1; s <= seeds; s++) {
      const seed = s * 7919 + tier * 101;
      const room = makeRoom(kind, tier, seed);
      const twin = makeRoom(kind, tier, seed);
      assert.equal(room.tier, tier, 'the requested difficulty was available');
      assert.deepEqual(room.tiles, twin.tiles);
      assert.deepEqual(room.init, twin.init);
      assert.equal(isSolved(room, room.init), false);
      assert.ok(room.w <= 13 && room.h <= 12, 'fits a phone screen');
      const before = JSON.stringify([room.tiles, room.data, room.init]);
      const { state } = playByHints(room);
      assert.equal(JSON.stringify([room.tiles, room.data, room.init]), before, 'moves never mutate the room or earlier states');
      const out = walkPath(room, state.p, (i) => i === room.door, (i) => isBlockedAfter(room, i));
      assert.ok(out, 'the doorway can be reached once solved');
    }
  }
}

export function checkClimb(kind) {
  const mean = (tier) => {
    let sum = 0;
    for (let s = 1; s <= 10; s++) sum += makeRoom(kind, tier, s * 31337).par;
    return sum / 10;
  };
  const [easy, hard] = [mean(0), mean(8)];
  assert.ok(hard > easy, `${kind}: ${easy} then ${hard}`);
}
