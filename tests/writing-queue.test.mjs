import test from 'node:test';
import assert from 'node:assert/strict';
import { taskQueueView, createStudioModel } from '../src/model.js';

const rows = ['completed', 'failed', 'cancelled', 'awaiting-confirm', 'running', 'queued', 'interrupted'].map(
  (status, i) => ({
    id: 'run-' + i,
    title: '作品 ' + i,
    stage: 'full',
    status,
    createdAt: new Date(2026, 5, 9 - i).toISOString(),
  }),
);
const ids = (items) => items.map((x) => x.id);
test('queue orders active and confirmation tasks first without reordering stored history', () => {
  const view = taskQueueView(rows);
  assert.deepEqual(ids(view.rows), ['run-4', 'run-5', 'run-3', 'run-0', 'run-1', 'run-2', 'run-6']);
  assert.deepEqual(view.counts, {
    all: 7,
    active: 2,
    confirm: 1,
    attention: 2,
    completed: 1,
    cancelled: 1,
    unadopted: 1,
  });
  assert.deepEqual(taskQueueView(rows, { order: 'newest' }).rows, rows);
  assert.equal(taskQueueView(rows, { order: 'oldest' }).rows[0].id, 'run-6');
  assert.equal(rows[0].id, 'run-0');
});
test('search scopes counts and cleanup while protecting partial output', () => {
  const options = {
    query: '  Writer   FULL ',
    fields: (r) => [r.title, r.id === 'run-1' ? 'Other' : 'writer'],
    filter: 'attention',
    details: { 'run-6': { ...rows[6], writing: { bodyDraft: 'draft' } } },
  };
  const view = taskQueueView(rows, options);
  assert.equal(view.counts.all, 6);
  assert.equal(view.counts.attention, 1);
  assert.deepEqual(ids(view.rows), ['run-6']);
  assert.deepEqual(view.cleanable, []);
  assert.deepEqual(ids(taskQueueView(rows, { ...options, filter: 'unadopted' }).rows), ['run-0', 'run-6']);
  assert.deepEqual(ids(taskQueueView(rows, { query: 'RUN-2', filter: 'cancelled' }).cleanable), ['run-2']);
  assert.deepEqual(taskQueueView(rows, { query: 'missing' }).cleanable, []);
});
test('a refused cancellation keeps the live prose task visible', async () => {
  let cancelled = false;
  const model = createStudioModel(async (p) =>
    p.action === 'state' ? { notes: [], accounts: [], runs: [], activeProse: [{ id: 'live' }] } : { cancelled },
  );
  await model.refresh();
  assert.equal(await model.cancelProseTask('live'), false);
  assert.equal(model.getSnapshot().serverProseTasks.length, 1);
  cancelled = true;
  assert.equal(await model.cancelProseTask('live'), true);
  assert.equal(model.getSnapshot().serverProseTasks.length, 0);
});
