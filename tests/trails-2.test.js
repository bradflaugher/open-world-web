import test from 'node:test';
import { TRAILS } from '../js/trails.js';
import { checkClimb, checkKind } from './play-by-hints.js';

for (const kind of Object.keys(TRAILS).filter((_, i) => i % 2 === 1)) {
  test(`${kind} chambers are deterministic, unsolved at first, solvable, and leave a way out`, () => checkKind(kind));
  test(`${kind} asks for more at later tiers`, () => checkClimb(kind));
}
