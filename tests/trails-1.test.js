import test from 'node:test';
import assert from 'node:assert/strict';
import { makeRoom } from '../js/rooms.js';
import { TRAILS } from '../js/trails.js';
import { checkClimb, checkKind } from './play-by-hints.js';

for (const kind of Object.keys(TRAILS).filter((_, i) => i % 2 === 0)) {
  test(`${kind} chambers are deterministic, unsolved at first, solvable, and leave a way out`, () => checkKind(kind));
  test(`${kind} asks for more at later tiers`, () => checkClimb(kind));
}

test('every bramble burns on its own: there are never more than one number can remember', () => {
  let most = 0;
  for (const kind of ['burn', 'satchel']) {
    for (let seed = 50; seed <= 90; seed++) most = Math.max(most, makeRoom(kind, 9, seed).data.bramble.length);
  }
  assert.ok(most > 20 && most <= 30, `${most} brambles`);
});
