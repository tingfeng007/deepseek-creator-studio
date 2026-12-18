import test from 'node:test';
import assert from 'node:assert/strict';
import {
  performanceReport,
  performanceRank,
  performanceValue,
  snapshotPoints,
  performanceCsv,
} from '../src/data-center.js';
const base = { platform: 'wechat', status: 'published', accountId: 'a' };
const notes = [
  {
    ...base,
    id: 'new',
    createdAt: '2026-12-17',
    metrics: { views: 100, follows: 5, likes: 0 },
    metricsHistory: [{ views: 40 }],
  },
  { ...base, id: 'old', createdAt: '2026-12-11', metrics: { views: 300, follows: 3 } },
  { ...base, id: 'prior', createdAt: '2026-12-10', metrics: { views: 10 } },
  { ...base, id: 'empty', createdAt: '2026-12-16', status: 'writing', accountId: undefined },
  { ...base, id: 'zero', createdAt: '2026-12-15', platform: 'xiaohongshu', metrics: { views: 0, follows: 0 } },
];
const now = '2026-12-17';
test('filters use creation days and compare equal windows in local time', () => {
  const r = performanceReport(notes, { now, days: 7 });
  assert.equal(r.posts.length, 4);
  assert.equal(r.previous, 1);
  assert.equal(r.published, 3);
  assert.equal(r.trend.length, 7);
  assert.equal(r.trend[0].from, '2026-12-11');
  assert.equal(r.trend.at(-1).to, now);
  assert.equal(
    r.trend.reduce((s, x) => s + x.count, 0),
    4,
  );
  assert.equal(performanceReport(notes, { now, owner: '_', days: 7 }).posts[0].id, 'empty');
  assert.equal(performanceReport(notes, { now, platform: 'wechat', owner: 'a', days: 7 }).posts.length, 2);
});
test('uses one cumulative snapshot per post, pairs denominators and distinguishes missing and zero', () => {
  const r = performanceReport(notes, { now });
  assert.equal(r.views, 410);
  assert.equal(r.conversion, 2);
  assert.equal(r.paired, 2);
  assert.equal(r.measured.length, 4);
  assert.equal(performanceReport(notes, { owner: '_', now }).views, null);
  assert.equal(performanceReport(notes, { platform: 'xiaohongshu', now }).views, 0);
  assert.equal(performanceValue(notes[4], 'conversion'), null);
  assert.deepEqual(
    performanceRank(notes, 'likes').map((n) => n.id),
    ['new'],
  );
  assert.deepEqual(
    performanceRank(notes, 'views').map((n) => n.id),
    ['old', 'new', 'prior', 'zero'],
  );
});
test('snapshot changes compare adjacent observations without filling missing values', () => {
  const h = [{ likes: 2 }, { likes: 0 }, { views: 10 }, { likes: 5 }];
  const points = snapshotPoints(h, 'likes');
  assert.deepEqual(
    points.map((x) => x.change),
    [null, null, -2, null],
  );
  assert.equal(h[0].likes, 2);
});
test('CSV preserves Chinese, quotes and prevents formula evaluation', () => {
  assert.equal(
    performanceCsv([
      ['标题', '值'],
      ['  =x"y', 0],
    ]),
    '\ufeff"标题","值"\r\n"\'  =x""y","0"',
  );
});
