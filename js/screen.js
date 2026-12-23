// Keeps the picture alive. Phones may throw a canvas away while a page is in the background, and some
// never give it back: the buttons still work over a black screen. These notice, so main.js can mend it.

const PROBE = 8;
let probe = null;

export const isLost = (ctx) => Boolean(ctx?.isContextLost?.());

// Nothing the game draws is ever pure black or see-through all over, even in the middle of a fade.
export function isBlankPixels(data) {
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] > 0 && data[i] + data[i + 1] + data[i + 2] > 12) return false;
  }
  return true;
}

// Looks at a tiny copy, so the real canvas never has to be read back.
export function isBlank(canvas) {
  if (!canvas.width || !canvas.height) return true;
  if (!probe || isLost(probe)) {
    const small = document.createElement('canvas');
    small.width = PROBE;
    small.height = PROBE;
    probe = small.getContext('2d', { willReadFrequently: true });
  }
  if (!probe) return false; // cannot tell
  probe.clearRect(0, 0, PROBE, PROBE);
  probe.drawImage(canvas, 0, 0, PROBE, PROBE);
  return isBlankPixels(probe.getImageData(0, 0, PROBE, PROBE).data);
}

// A new canvas in the same place, since a dead one cannot always be revived.
export function replaceCanvas(old) {
  const fresh = old.cloneNode(false);
  old.replaceWith(fresh);
  return fresh;
}
