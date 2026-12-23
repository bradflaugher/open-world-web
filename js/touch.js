// Reading a thumb. Chambers are played one tile at a time, so a drag there means one of four ways.

export const DRAG_START = 12; // CSS pixels before a touch counts as a drag

// Which way a drag points (0 up, 1 right, 2 down, 3 left), holding on to `held` near the diagonals.
export function swipeDir(dx, dy, held = -1) {
  if (!dx && !dy) return held;
  const ax = Math.abs(dx);
  const ay = Math.abs(dy);
  const lean = held < 0 ? 1 : held % 2 ? 1.3 : 1 / 1.3;
  return ax * lean >= ay ? (dx > 0 ? 1 : 3) : (dy > 0 ? 2 : 0);
}

// The stick's centre trails the thumb, so turning back never means crossing the whole stick again.
export function trail(x0, y0, x, y, reach) {
  const d = Math.hypot(x - x0, y - y0);
  if (d <= reach) return [x0, y0];
  return [x - ((x - x0) / d) * reach, y - ((y - y0) / d) * reach];
}
