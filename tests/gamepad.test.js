import test from 'node:test';
import assert from 'node:assert/strict';
import {
  GP_BUTTON,
  STICK_DEADZONE,
  STICK_SPRINT_THRESHOLD,
  GamepadInput,
  readLeftStick,
  readDpad,
} from '../js/gamepad.js';
import { Game } from '../js/game.js';
import { ITEM } from '../js/world.js';

function makePad({ index = 0, connected = true, mapping = 'standard', axes = [0, 0, 0, 0], pressed = [], values = {} } = {}) {
  const buttons = Array.from({ length: 16 }, (_, i) => {
    const isDown = pressed.includes(i);
    const value = Object.prototype.hasOwnProperty.call(values, i) ? values[i] : (isDown ? 1 : 0);
    return { pressed: isDown || value >= 0.5, value };
  });
  return { index, connected, mapping, axes, buttons };
}

test('readLeftStick applies deadzone, 360-degree clamping, and rim sprint threshold', () => {
  // Inside deadzone -> zero
  const idle = readLeftStick([0.12, -0.14]);
  assert.equal(idle.mx, 0);
  assert.equal(idle.my, 0);
  assert.equal(idle.run, false);

  // Mid deflection -> walking (not sprinting)
  const walk = readLeftStick([0.5, 0]);
  assert.ok(Math.abs(walk.mx - 0.5) < 1e-9);
  assert.equal(walk.my, 0);
  assert.equal(walk.run, false);

  // Just below sprint threshold -> still walking
  const brisk = readLeftStick([STICK_SPRINT_THRESHOLD - 0.02, 0]);
  assert.equal(brisk.run, false);

  // At/above sprint threshold -> sprinting
  const sprint = readLeftStick([0, -STICK_SPRINT_THRESHOLD]);
  assert.equal(sprint.mx, 0);
  assert.ok(Math.abs(sprint.my + STICK_SPRINT_THRESHOLD) < 1e-9);
  assert.equal(sprint.run, true);

  // Square corner (1, 1) clamps magnitude to 1.0 and sprints
  const diag = readLeftStick([1, 1]);
  assert.ok(Math.abs(Math.hypot(diag.mx, diag.my) - 1) < 1e-9);
  assert.ok(Math.abs(diag.mx - Math.SQRT1_2) < 1e-9);
  assert.ok(Math.abs(diag.my - Math.SQRT1_2) < 1e-9);
  assert.equal(diag.run, true);

  // Non-finite axes degrade safely
  const bad = readLeftStick([Number.NaN, undefined]);
  assert.deepEqual(bad, { mx: 0, my: 0, run: false });
  assert.ok(STICK_DEADZONE >= 0.15 && STICK_DEADZONE <= 0.25);
});

test('readDpad returns normalized cardinal and diagonal walk vectors', () => {
  const right = readDpad(makePad({ pressed: [GP_BUTTON.DPAD_RIGHT] }).buttons);
  assert.deepEqual(right, { mx: 1, my: 0 });

  const upLeft = readDpad(makePad({ pressed: [GP_BUTTON.DPAD_UP, GP_BUTTON.DPAD_LEFT] }).buttons);
  assert.ok(Math.abs(upLeft.mx + Math.SQRT1_2) < 1e-9);
  assert.ok(Math.abs(upLeft.my + Math.SQRT1_2) < 1e-9);

  // Opposing directions cancel out
  const cancel = readDpad(makePad({ pressed: [GP_BUTTON.DPAD_LEFT, GP_BUTTON.DPAD_RIGHT] }).buttons);
  assert.deepEqual(cancel, { mx: 0, my: 0 });
});

test('GamepadInput detects rising edges once per press and tracks actHeld', () => {
  let pads = [];
  const gp = new GamepadInput(() => pads);

  // No controller connected
  let snap = gp.poll();
  assert.equal(snap.connected, false);
  assert.equal(snap.active, false);
  assert.equal(snap.anyPressed, false);
  assert.equal(snap.actHeld, false);

  // Press A on first connected frame (e.g. waking controller)
  pads = [makePad({ pressed: [GP_BUTTON.A] })];
  snap = gp.poll();
  assert.equal(snap.connected, true);
  assert.equal(snap.active, true);
  assert.equal(snap.anyPressed, true);
  assert.equal(snap.actHeld, true);
  assert.equal(snap.justPressed.act, true);

  // Holding A on next frame keeps actHeld true, but justPressed.act is false
  snap = gp.poll();
  assert.equal(snap.active, true);
  assert.equal(snap.anyPressed, false);
  assert.equal(snap.actHeld, true);
  assert.equal(snap.justPressed.act, false);

  // Release A
  pads = [makePad()];
  snap = gp.poll();
  assert.equal(snap.connected, true);
  assert.equal(snap.active, false);
  assert.equal(snap.actHeld, false);
  assert.equal(snap.justPressed.act, false);

  // Press A again -> new rising edge
  pads = [makePad({ pressed: [GP_BUTTON.A] })];
  snap = gp.poll();
  assert.equal(snap.justPressed.act, true);
  assert.equal(snap.anyPressed, true);
});

test('GamepadInput maps LB/RB/X/B, Y/Select, LT/RT triggers, Start, and D-Pad', () => {
  let pads = [makePad()];
  const gp = new GamepadInput(() => pads);
  gp.poll(); // baseline idle

  // LB & X -> prevItem; RB & B -> nextItem (and B -> cancel)
  pads = [makePad({ pressed: [GP_BUTTON.LB] })];
  assert.equal(gp.poll().justPressed.prevItem, true);

  pads = [makePad({ pressed: [GP_BUTTON.X] })];
  assert.equal(gp.poll().justPressed.prevItem, true);

  pads = [makePad({ pressed: [GP_BUTTON.RB] })];
  let snap = gp.poll();
  assert.equal(snap.justPressed.nextItem, true);
  assert.equal(snap.justPressed.cancel, false);

  pads = [makePad({ pressed: [GP_BUTTON.B] })];
  snap = gp.poll();
  assert.equal(snap.justPressed.nextItem, true);
  assert.equal(snap.justPressed.cancel, true);

  // Y & Select -> map
  pads = [makePad({ pressed: [GP_BUTTON.Y] })];
  assert.equal(gp.poll().justPressed.map, true);

  pads = [makePad({ pressed: [GP_BUTTON.SELECT] })];
  assert.equal(gp.poll().justPressed.map, true);

  // Analog LT/RT: light touch below threshold does NOT trigger palette
  pads = [makePad({ values: { [GP_BUTTON.LT]: 0.2, [GP_BUTTON.RT]: 0.1 } })];
  assert.equal(gp.poll().justPressed.palette, false);

  // Full LT pull triggers palette
  pads = [makePad({ values: { [GP_BUTTON.LT]: 0.8 } })];
  assert.equal(gp.poll().justPressed.palette, true);

  // Full RT pull triggers palette
  pads = [makePad({ values: { [GP_BUTTON.RT]: 0.9 } })];
  assert.equal(gp.poll().justPressed.palette, true);

  // Start -> start
  pads = [makePad({ pressed: [GP_BUTTON.START] })];
  assert.equal(gp.poll().justPressed.start, true);

  // D-Pad walks (run = false)
  pads = [makePad({ pressed: [GP_BUTTON.DPAD_DOWN] })];
  snap = gp.poll();
  assert.equal(snap.mx, 0);
  assert.equal(snap.my, 1);
  assert.equal(snap.run, false);
  assert.equal(snap.active, true);
});

test('GamepadInput handles null slots, disconnects, and reset cleanly', () => {
  let pads = [null, makePad({ index: 1, axes: [0.9, 0] })];
  const gp = new GamepadInput(() => pads);

  let snap = gp.poll();
  assert.equal(snap.connected, true);
  assert.equal(snap.run, true);
  assert.ok(snap.mx > 0.85);

  // Disconnect pad 1
  pads = [null, null];
  snap = gp.poll();
  assert.equal(snap.connected, false);
  assert.equal(snap.active, false);
  assert.equal(gp.active, false);

  // Reconnect and reset
  pads = [makePad({ index: 0, pressed: [GP_BUTTON.A] })];
  gp.poll();
  assert.equal(gp.active, true);
  gp.reset();
  assert.equal(gp.active, false);
});

test('GamepadInput ignores pads without standard mapping', () => {
  const nonStandard = makePad({ index: 0, mapping: '', axes: [1, 0], pressed: [GP_BUTTON.A, GP_BUTTON.START] });
  const gp = new GamepadInput(() => [nonStandard]);

  const snap = gp.poll();
  assert.equal(snap.connected, false);
  assert.equal(snap.active, false);
  assert.equal(snap.anyPressed, false);
  assert.equal(snap.mx, 0);
  assert.equal(snap.my, 0);
  assert.equal(snap.actHeld, false);
  assert.equal(snap.justPressed.act, false);
  assert.equal(snap.justPressed.start, false);
});

test('GamepadInput baselines held buttons after reset without firing false rising edges', () => {
  let pads = [makePad({ index: 0, pressed: [GP_BUTTON.A, GP_BUTTON.START] })];
  const gp = new GamepadInput(() => pads);

  // Initial press triggers rising edges
  let snap = gp.poll();
  assert.equal(snap.justPressed.act, true);
  assert.equal(snap.justPressed.start, true);

  // Blur / background reset while buttons remain physically held
  gp.reset();
  assert.equal(gp.active, false);

  // First poll after reset records held buttons as baseline without firing rising edges
  snap = gp.poll();
  assert.equal(snap.connected, true);
  assert.equal(snap.anyPressed, false);
  assert.equal(snap.justPressed.act, false);
  assert.equal(snap.justPressed.start, false);

  // Subsequent frame while still held also does not fire rising edges
  snap = gp.poll();
  assert.equal(snap.justPressed.act, false);
  assert.equal(snap.justPressed.start, false);

  // Releasing and pressing again fires a fresh rising edge
  pads = [makePad({ index: 0 })];
  gp.poll();
  pads = [makePad({ index: 0, pressed: [GP_BUTTON.A] })];
  snap = gp.poll();
  assert.equal(snap.justPressed.act, true);
  assert.equal(snap.anyPressed, true);
});

test('GamepadInput.consumeActUntilRelease suppresses held A until released', () => {
  let pads = [makePad({ index: 0, pressed: [GP_BUTTON.A] })];
  const gp = new GamepadInput(() => pads);

  // A pressed to confirm a modal -> caller consumes A until release
  let snap = gp.poll();
  assert.equal(snap.justPressed.act, true);
  gp.consumeActUntilRelease();

  // While A remains held on subsequent frames, actHeld stays false
  snap = gp.poll();
  assert.equal(snap.actHeld, false);
  assert.equal(snap.justPressed.act, false);

  // Release A -> clears suppression
  pads = [makePad({ index: 0 })];
  snap = gp.poll();
  assert.equal(snap.actHeld, false);

  // Next press of A works normally
  pads = [makePad({ index: 0, pressed: [GP_BUTTON.A] })];
  snap = gp.poll();
  assert.equal(snap.actHeld, true);
  assert.equal(snap.justPressed.act, true);
});

test('Game.cycleItem supports cycling forward (RB/B) and backward (LB/X)', () => {
  const game = new Game();
  game.items = [true, true, true];
  game.selectedItem = ITEM.LANTERN;

  assert.equal(game.cycleItem(1), ITEM.STONES);
  assert.equal(game.cycleItem(1), ITEM.CLOAK);
  assert.equal(game.cycleItem(1), ITEM.LANTERN);

  assert.equal(game.cycleItem(-1), ITEM.CLOAK);
  assert.equal(game.cycleItem(-1), ITEM.STONES);
  assert.equal(game.cycleItem(-1), ITEM.LANTERN);
});
