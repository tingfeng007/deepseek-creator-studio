import test from 'node:test';
import assert from 'node:assert/strict';
import { deskAgenda } from '../src/studio-desk.js';

const now = new Date(2026, 11, 16, 0, 15);
const run = (id, status, noteId, offset = 0) => ({
  id,
  status,
  noteId,
  stage: 'full',
  createdAt: new Date(now.getTime() + offset).toISOString(),
});
const agenda = (notes, runs = [], details = {}, date = now) =>
  deskAgenda(notes, runs, details, (id) => id === 'busy', date);
const note = (id, status = 'writing', scheduledAt) => ({ id, status, scheduledAt });

test('home prioritizes billing and today’s earliest available post, leaving the calendar intact', () => {
  const posts = [
    note('late', 'ready', '2026-12-16 15:30'),
    note('busy', 'writing', '2026-12-16 08:30'),
    note('early', 'writing', '2026-12-16 10:00'),
    note('done', 'published', '2026-12-16'),
    note('draft'),
  ];
  const { actions, counts } = agenda(posts, [
    run('bill', 'awaiting-confirm'),
    run('fail', 'failed'),
    run('result', 'completed'),
  ]);
  assert.deepEqual(
    actions.map((a) => a.kind),
    ['confirm', 'schedule', 'attention', 'unadopted', 'writing', 'ready'],
  );
  assert.equal(actions[1].note.id, 'early');
  assert.equal(actions[4].note.id, 'draft');
  assert.equal(counts.schedule, 3);
  assert.equal(counts.ready, 1);
  assert.equal(posts[0].id, 'late');
});
test('home skips published, uploaded and running drafts, and does not repeat the scheduled draft', () => {
  const posts = [
    note('published', 'published'),
    note('busy'),
    { ...note('pushed'), wechatDraft: { mediaId: 'sent' } },
    note('draft', 'writing', '2026-12-16'),
  ];
  const { actions } = agenda(posts, [
    run('a', 'failed', 'busy'),
    run('b', 'completed', 'published'),
    run('c', 'failed', 'pushed'),
  ]);
  assert.deepEqual(
    actions.map((a) => a.kind),
    ['schedule'],
  );
});
test('successful retry supersedes the old failure, prior days stay in history and adopted work is excluded', () => {
  const rows = [
    run('old', 'failed', 'article', -100),
    run('new', 'completed', 'article'),
    run('past', 'failed', null, -3600000),
  ];
  const { actions, counts } = agenda([note('article')], rows, {
    new: { ...rows[1], adopted: { noteId: 'article' } },
  });
  assert.equal(counts.attention, 2);
  assert.equal(counts.unadopted, 0);
  assert.deepEqual(
    actions.map((a) => a.kind),
    ['writing'],
  );
});
test('task-only workspaces have actionable reminders and roll over on local midnight', () => {
  const rows = [run('topics', 'failed')];
  assert.equal(agenda([], rows).actions[0].run.id, 'topics');
  const tomorrow = agenda([], rows, {}, new Date(2026, 11, 17, 0, 1));
  assert.equal(tomorrow.actions.length, 0);
  assert.equal(tomorrow.counts.attention, 1);
  assert.equal(agenda([]).actions.length, 0);
});
