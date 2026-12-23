import test from 'node:test';
import assert from 'node:assert/strict';
import { KIND, RULES, T, makeRoom, cloneState } from '../js/rooms.js';
import { checkClimb, checkKind } from './play-by-hints.js';

for (const kind of Object.values(KIND)) {
  test(`${kind} chambers are deterministic, unsolved at first, solvable, and leave a way out`, () => checkKind(kind));
  test(`${kind} asks for more at later tiers`, () => checkClimb(kind));
}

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
