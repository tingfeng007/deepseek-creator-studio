import test from 'node:test';
import assert from 'node:assert/strict';
import { createStudioModel } from '../src/model.js';
const deferred = () => { let resolve, reject; const promise = new Promise((yes, no) => { resolve = yes; reject = no; }); return { promise, resolve, reject }; };
const tick = () => new Promise(resolve => setTimeout(resolve, 0));
const note = () => ({ id: 'test-note', platform: 'xiaohongshu', revision: 1, title: 'Saved title', idea: '', body: 'Saved body', topics: [], pages: [], status: 'writing', createdAt: '2026-11-09T00:00:00Z', updatedAt: '2026-11-09T00:00:00Z' });
const run = () => ({ id: 'test-run', noteId: 'test-note', stage: 'full', status: 'completed', createdAt: '2026-11-09T00:01:00Z', result: { title: 'AI candidate' } });
const summary = n => ({ ...n, pages: undefined });
const state = n => ({ notes: [summary(n)], accounts: [], runs: [], settings: { image: { hasKey: false }, text: {} } });

test('refresh and a delayed read preserve unsaved content; adoption is blocked until it is saved', async () => {
  const saved = note(), calls = [], readGate = deferred(); let reads = 0;
  const model = createStudioModel(async payload => {
    calls.push(payload);
    if (payload.action === 'create') return { note: structuredClone(saved) };
    if (payload.action === 'state') return state(saved);
    if (payload.action === 'run.read') return { run: run() };
    if (payload.action === 'read') { reads++; return readGate.promise; }
    throw new Error('Unexpected call ' + payload.action);
  }, 10000);
  try {
    await model.create();
    await model.readRun('test-run');
    const loading = model.refresh(); await tick();
    assert.equal(reads, 1);
    model.change(saved.id, { body: 'My unsaved change' });
    readGate.resolve({ note: structuredClone(saved) }); await loading;
    assert.equal(model.getSnapshot().drafts[saved.id].note.body, 'My unsaved change');
    assert.equal(await model.adopt('test-run'), null);
    assert.equal(calls.some(call => call.action === 'run.adopt'), false);
  } finally { model.dispose(); }
});

test('double confirmation sends only one explicit UI action and never exposes a paid authority tool', async () => {
  const gate = deferred(), calls = [];
  const model = createStudioModel(async payload => { calls.push(payload); return gate.promise; });
  try {
    const first = model.confirmImages('image-run');
    const second = model.confirmImages('image-run');
    assert.equal(await second, null);
    assert.equal(calls.length, 1);
    assert.deepEqual(calls[0], { action: 'images.confirm', id: 'image-run', userAction: true });
    gate.resolve({ run: { ...run(), id: 'image-run', stage: 'images', status: 'queued' } });
    await first;
  } finally { model.dispose(); }
});

test('AI startup waits for a successful save and never starts from an uncommitted conflicting draft', async () => {
  const calls = [], saved = note();
  const model = createStudioModel(async payload => {
    calls.push(payload);
    if (payload.action === 'create') return { note: saved };
    if (payload.action === 'update') throw Object.assign(new Error('Changed elsewhere'), { code: 'conflict' });
    throw new Error('A task must not be started');
  }, 10000);
  try {
    await model.create(); model.change(saved.id, { body: 'Local draft' });
    assert.equal(await model.start({ stage: 'design', noteId: saved.id }), null);
    assert.equal(calls.some(call => call.action === 'run.start'), false);
    assert.equal(model.getSnapshot().drafts[saved.id].dirty, true);
    assert.equal(model.getSnapshot().drafts[saved.id].note.body, 'Local draft');
  } finally { model.dispose(); }
});

test('plugin disposal aborts outstanding client reads and prevents late state publication', async () => {
  let signal;
  const model = createStudioModel((_payload, received) => {
    signal = received;
    return new Promise((_resolve, reject) => received.addEventListener('abort', () => reject(new Error('Aborted')), { once: true }));
  });
  const pending = model.refresh();
  assert.equal(signal.aborted, false);
  const before = model.getSnapshot(); model.dispose();
  await pending;
  assert.equal(signal.aborted, true);
  assert.equal(model.getSnapshot(), before);
});
