import test from 'node:test';
import assert from 'node:assert/strict';
import { monthDays, reschedule, reviewedEdit, storedInputs, memoryContext } from '../src/organizer.js';

test('calendar uses Monday rows and local dates across leap days and years', () => {
  const feb = monthDays(new Date(2024, 1, 1));
  assert.deepEqual([feb[0], feb.at(-1)], ['2024-01-29', '2024-03-03']);
  assert.ok(feb.includes('2024-02-29'));
  assert.equal(monthDays(new Date(2025, 0, 1))[0], '2024-12-30');
});

test('moving a scheduled work keeps its time and supports clearing', () => {
  const note = { scheduledAt: '2026-12-25 18:30' };
  assert.equal(reschedule(note, '2027-01-02'), '2027-01-02 18:30');
  assert.equal(reschedule(note, ''), '');
  assert.equal(reschedule({}, '2027-01-02'), '2027-01-02');
});

test('suggestions are restricted to the exact selection including repeated text', () => {
  const body = 'ABC ABC!',
    range = { start: 4, end: 7 };
  const ok = { action: 'patch', body: 'ABC 示例!' };
  assert.equal(reviewedEdit(body, range, ok).after, '示例');
  for (const patch of [{ action: 'draft' }, { truncated: true }, { body: '示例 ABC!' }, { body: 'ABC ABC?' }]) {
    assert.equal(reviewedEdit(body, range, { ...ok, ...patch }), null);
  }
});

test('recovery only restores the current home draft and does not enable search', () => {
  const rows = storedInputs(
    {
      'new-0': { text: 'old' },
      'new-2': { text: 'current', live: true },
      x: { materials: 'source' },
      y: { mode: 'write' },
    },
    2,
  );
  assert.deepEqual(Object.keys(rows), ['new-0', 'x']);
  assert.equal(rows['new-0'].text, 'current');
  assert.equal(rows['new-0'].live, undefined);
});

test('memory must be enabled and combined material fits host limits', () => {
  const record = { text: '少用形容词' };
  assert.equal(memoryContext(record, '素材'), '素材');
  const enabled = memoryContext({ ...record, enabled: true }, '文'.repeat(60000));
  assert.equal(enabled.length, 60000);
  assert.ok(enabled.endsWith(record.text));
});

import { deskResults } from '../src/studio-desk.js';

test('desk filters isolate favorites and sort pending schedules without changing recency order', () => {
  const posts = [
    { id: 'a', scheduledAt: '2026-12-15', platform: 'wechat' },
    { id: 'b', scheduledAt: '2026-12-12', status: 'published' },
    { id: 'c', scheduledAt: '2026-12-14 19:00' },
    { id: 'd' },
  ];
  const pick = filter => deskResults(posts, filter, { b: { star: true } }).map(n => n.id);
  assert.deepEqual(pick('favorites'), ['b']);
  assert.deepEqual(pick('schedule'), ['c', 'a']);
  assert.deepEqual(pick('wechat'), ['a']);
  assert.deepEqual(pick('all'), ['a', 'b', 'c', 'd']);
});
