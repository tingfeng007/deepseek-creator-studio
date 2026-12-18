import test from 'node:test';
import assert from 'node:assert/strict';
import { createCanvas } from '@napi-rs/canvas';
import { coverDimensions, fitCoverText, drawCoverLayout } from '../src/cover-layout.js';

test('typography keeps punctuation, words and emoji together', () => {
  const ctx = { measureText: (s) => ({ width: Array.from(s).length * parseInt(ctx.font.split(' ')[1]) }) };
  const fit = (s, w) => fitCoverText(ctx, s, { w, h: 500 }, 40, 'sans-serif', 400).lines;
  assert.ok(fit('一二三四五六，七八九', 240).every((s) => !s.startsWith('，')));
  assert.deepEqual(fit('Sample text', 320), ['Sample', 'text']);
  assert.deepEqual(fit('A👩‍💻B', 120), ['A', '👩‍💻', 'B']);
});
test('both aspect ratios support all three PNG layouts and long text', () => {
  for (const wide of [false, true]) {
    const outputs = new Set();
    for (const layout of [0, 1, 2]) {
      const cv = createCanvas(1, 1);
      drawCoverLayout(cv, wide, layout, '标题'.repeat(30), '正文'.repeat(70));
      assert.deepEqual([cv.width, cv.height], coverDimensions(wide));
      const data = cv.toBuffer('image/png');
      assert.equal(data.readUInt32BE(16), wide ? 1880 : 1242);
      assert.equal(data.readUInt32BE(20), wide ? 800 : 1656);
      outputs.add(data.length);
    }
    assert.equal(outputs.size, 3);
  }
});
