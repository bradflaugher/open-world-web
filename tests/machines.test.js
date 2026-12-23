import test from 'node:test';
import { MACHINES } from '../js/machines.js';
import { checkClimb, checkKind } from './play-by-hints.js';

for (const kind of Object.keys(MACHINES)) {
  test(`${kind} chambers are deterministic, unsolved at first, solvable, and leave a way out`, () => checkKind(kind));
  test(`${kind} asks for more at later tiers`, () => checkClimb(kind));
}
