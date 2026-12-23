// Web Gamepad API input module for Open World.
// Pure ES module (zero DOM dependencies) so all mappings and deadzones are testable in Node.

export const GP_BUTTON = Object.freeze({
  A: 0,
  B: 1,
  X: 2,
  Y: 3,
  LB: 4,
  RB: 5,
  LT: 6,
  RT: 7,
  SELECT: 8,
  START: 9,
  DPAD_UP: 12,
  DPAD_DOWN: 13,
  DPAD_LEFT: 14,
  DPAD_RIGHT: 15,
});

export const STICK_DEADZONE = 0.20;
export const STICK_SPRINT_THRESHOLD = 0.85;
export const TRIGGER_THRESHOLD = 0.5;

const BUTTON_COUNT = 16;

function defaultGetGamepads() {
  if (typeof navigator !== 'undefined' && typeof navigator.getGamepads === 'function') {
    return navigator.getGamepads();
  }
  return [];
}

export function isButtonPressed(buttons, index, triggerThreshold = TRIGGER_THRESHOLD) {
  const btn = buttons?.[index];
  if (!btn) return false;
  if (index === GP_BUTTON.LT || index === GP_BUTTON.RT) {
    if (typeof btn.value === 'number') return btn.value >= triggerThreshold;
    return Boolean(btn.pressed);
  }
  if (Boolean(btn.pressed)) return true;
  return typeof btn.value === 'number' && btn.value >= triggerThreshold;
}

export function readLeftStick(axes, deadzone = STICK_DEADZONE, sprintThreshold = STICK_SPRINT_THRESHOLD) {
  const ax = Number.isFinite(axes?.[0]) ? axes[0] : 0;
  const ay = Number.isFinite(axes?.[1]) ? axes[1] : 0;
  const rawMag = Math.hypot(ax, ay);
  if (rawMag < deadzone) {
    return { mx: 0, my: 0, run: false };
  }
  const clamped = Math.min(1, rawMag);
  return {
    mx: (ax / rawMag) * clamped,
    my: (ay / rawMag) * clamped,
    run: rawMag >= sprintThreshold,
  };
}

export function readDpad(buttons) {
  let dx = 0;
  let dy = 0;
  if (isButtonPressed(buttons, GP_BUTTON.DPAD_LEFT)) dx -= 1;
  if (isButtonPressed(buttons, GP_BUTTON.DPAD_RIGHT)) dx += 1;
  if (isButtonPressed(buttons, GP_BUTTON.DPAD_UP)) dy -= 1;
  if (isButtonPressed(buttons, GP_BUTTON.DPAD_DOWN)) dy += 1;
  if (dx === 0 && dy === 0) return { mx: 0, my: 0 };
  const len = Math.hypot(dx, dy);
  return { mx: dx / len, my: dy / len };
}

export class GamepadInput {
  constructor(getGamepads = defaultGetGamepads) {
    this._getGamepads = getGamepads;
    this._prevByIndex = new Map();
    this._needsBaseline = false;
    this._suppressActUntilRelease = false;
    this.active = false;
  }

  consumeActUntilRelease() {
    this._suppressActUntilRelease = true;
  }

  reset() {
    this._prevByIndex.clear();
    this._needsBaseline = true;
    this._suppressActUntilRelease = false;
    this.active = false;
  }

  poll() {
    let rawPads;
    try {
      rawPads = this._getGamepads?.() || [];
    } catch {
      rawPads = [];
    }

    const baselining = this._needsBaseline;
    this._needsBaseline = false;

    const connectedIndices = new Set();
    let connected = false;
    let active = false;
    let anyPressed = false;
    let mx = 0;
    let my = 0;
    let run = false;
    let actHeld = false;

    const justPressed = {
      act: false,
      cancel: false,
      prevItem: false,
      nextItem: false,
      map: false,
      palette: false,
      start: false,
      // The same presses under the names the puzzle chambers use
      undo: false,
      reset: false,
      hint: false,
      select: false,
    };

    for (let slot = 0; slot < rawPads.length; slot++) {
      const pad = rawPads[slot];
      if (!pad || pad.connected === false || pad.mapping !== 'standard') continue;
      connected = true;

      const idx = typeof pad.index === 'number' ? pad.index : slot;
      connectedIndices.add(idx);

      const prev = this._prevByIndex.get(idx) || new Array(BUTTON_COUNT).fill(false);
      const curr = new Array(BUTTON_COUNT).fill(false);
      const rising = new Array(BUTTON_COUNT).fill(false);

      for (let b = 0; b < BUTTON_COUNT; b++) {
        const down = isButtonPressed(pad.buttons, b);
        curr[b] = down;
        if (down) active = true;
        if (down && !prev[b] && !baselining) {
          rising[b] = true;
          anyPressed = true;
        }
      }
      this._prevByIndex.set(idx, curr);

      if (curr[GP_BUTTON.A]) actHeld = true;

      if (rising[GP_BUTTON.A]) justPressed.act = true;
      if (rising[GP_BUTTON.B]) justPressed.cancel = true;
      if (rising[GP_BUTTON.LB] || rising[GP_BUTTON.X]) justPressed.prevItem = true;
      if (rising[GP_BUTTON.RB] || rising[GP_BUTTON.B]) justPressed.nextItem = true;
      if (rising[GP_BUTTON.Y] || rising[GP_BUTTON.SELECT]) justPressed.map = true;
      if (rising[GP_BUTTON.LT] || rising[GP_BUTTON.RT]) justPressed.palette = true;
      if (rising[GP_BUTTON.START]) justPressed.start = true;
      if (rising[GP_BUTTON.B] || rising[GP_BUTTON.LB]) justPressed.undo = true;
      if (rising[GP_BUTTON.X]) justPressed.reset = true;
      if (rising[GP_BUTTON.Y]) justPressed.hint = true;
      if (rising[GP_BUTTON.SELECT]) justPressed.select = true;

      if (mx === 0 && my === 0) {
        const stick = readLeftStick(pad.axes);
        if (stick.mx !== 0 || stick.my !== 0) {
          mx = stick.mx;
          my = stick.my;
          run = stick.run;
          active = true;
        } else {
          const dpad = readDpad(pad.buttons);
          if (dpad.mx !== 0 || dpad.my !== 0) {
            mx = dpad.mx;
            my = dpad.my;
            run = false;
            active = true;
          }
        }
      }
    }

    for (const idx of this._prevByIndex.keys()) {
      if (!connectedIndices.has(idx)) {
        this._prevByIndex.delete(idx);
      }
    }

    if (this._suppressActUntilRelease) {
      if (!actHeld) {
        this._suppressActUntilRelease = false;
      } else {
        actHeld = false;
        justPressed.act = false;
      }
    }

    this.active = active;
    return {
      connected,
      active,
      anyPressed,
      mx,
      my,
      run,
      actHeld,
      justPressed,
    };
  }
}
