import test from 'node:test';
import { TABLETS } from '../js/tablets.js';
import { checkClimb, checkKind } from './play-by-hints.js';

for (const kind of Object.keys(TABLETS)) {
  test(`${kind} chambers are deterministic, unsolved at first, solvable, and leave a way out`, () => checkKind(kind));
  test(`${kind} asks for more at later tiers`, () => checkClimb(kind));
}
