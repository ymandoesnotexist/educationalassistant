// Decides whether two camera frames show the same page, so Live mode doesn't pay to read a page twice.
export const SIZE = 96;
const BLUR = 4;    // radius of the local average that gets removed
const SHIFT = 8;   // how far (in pixels) the page may have moved between frames

/**
 * Turn RGBA pixels (SIZE x SIZE) into a map of fine detail. Subtracting the local average removes
 * lighting and the outline of the paper, which look alike on every page, and leaves the text pattern.
 */
export function signature(rgba) {
  const grey = new Float32Array(SIZE * SIZE);
  for (let i = 0; i < grey.length; i++) grey[i] = rgba[i * 4] * 0.299 + rgba[i * 4 + 1] * 0.587 + rgba[i * 4 + 2] * 0.114;

  const W = SIZE + 1; // summed-area table, for a fast local average
  const sum = new Float64Array(W * W);
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) sum[(y + 1) * W + x + 1] = grey[y * SIZE + x] + sum[y * W + x + 1] + sum[(y + 1) * W + x] - sum[y * W + x];
  }
  const out = new Float32Array(grey.length);
  for (let y = 0; y < SIZE; y++) {
    const y0 = Math.max(0, y - BLUR), y1 = Math.min(SIZE, y + BLUR + 1);
    for (let x = 0; x < SIZE; x++) {
      const x0 = Math.max(0, x - BLUR), x1 = Math.min(SIZE, x + BLUR + 1);
      const mean = (sum[y1 * W + x1] - sum[y0 * W + x1] - sum[y1 * W + x0] + sum[y0 * W + x0]) / ((y1 - y0) * (x1 - x0));
      out[y * SIZE + x] = Math.max(-25, Math.min(25, grey[y * SIZE + x] - mean)); // the limit stops hard edges dominating
    }
  }
  return out;
}

/** 1 = identical, around 0 = unrelated. Tries small shifts so a slightly moved hand still counts as the same page. */
export function similarity(a, b) {
  let best = -1;
  for (let dy = -SHIFT; dy <= SHIFT; dy++) {
    for (let dx = -SHIFT; dx <= SHIFT; dx++) {
      let dot = 0, aa = 0, bb = 0;
      for (let y = Math.max(0, dy); y < Math.min(SIZE, SIZE + dy); y++) {
        for (let x = Math.max(0, dx); x < Math.min(SIZE, SIZE + dx); x++) {
          const p = a[y * SIZE + x], q = b[(y - dy) * SIZE + (x - dx)];
          dot += p * q; aa += p * p; bb += q * q;
        }
      }
      best = Math.max(best, dot / (Math.sqrt(aa * bb) || 1));
    }
  }
  return best;
}
