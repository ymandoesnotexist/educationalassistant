import test from 'node:test';
import assert from 'node:assert/strict';
import { SIZE, signature, similarity } from '../public/frames.js';

// A fake page: light paper with paragraphs whose line lengths, gaps and words depend on the seed.
function page(seed, { shift = 0, light = 1 } = {}) {
  let n = seed;
  const random = () => (n = (n * 16807) % 2147483647) / 2147483647;
  const grey = new Float32Array(SIZE * SIZE).fill(240);
  for (let y = 4; y < SIZE - 4; y += random() < 0.3 ? 9 : 4) {
    const end = SIZE * (0.4 + random() * 0.55);
    for (let x = 6; x < end;) {
      const word = 3 + Math.floor(random() * 8);
      for (let i = 0; i < word && x + i < end; i++) grey[y * SIZE + x + i] = grey[(y + 1) * SIZE + x + i] = 120;
      x += word + 2;
    }
  }
  const px = new Uint8ClampedArray(SIZE * SIZE * 4);
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) px.fill((grey[y * SIZE + x + shift] ?? 240) * light, (y * SIZE + x) * 4, (y * SIZE + x) * 4 + 3);
  }
  return signature(px);
}

test('same page still matches after a small move and a lighting change', () => {
  assert.ok(similarity(page(1234), page(1234, { shift: 3, light: 0.8 })) > 0.7);
});
test('different pages do not match', () => {
  assert.ok(similarity(page(1234), page(98765)) < 0.5);
});
test('a blank view never counts as a steady page', () => {
  const blank = signature(new Uint8ClampedArray(SIZE * SIZE * 4).fill(200));
  assert.ok(similarity(blank, blank) < 0.5);
});
