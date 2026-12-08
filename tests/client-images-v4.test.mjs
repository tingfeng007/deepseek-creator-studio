import test from 'node:test';
import assert from 'node:assert/strict';
import { createStudioModel, imageResultPages, pendingImageRun } from '../src/model.js';

const note = { id: 'note', revision: 5, title: 'Saved title', body: 'Saved body', idea: '', status: 'writing', topics: [], pages: [{ id: 'p1', heading: 'One', copy: 'Copy' }], createdAt: '2026-11-13T00:00:00Z', updatedAt: '2026-11-13T00:00:00Z' };
const run = { id: 'image-run', noteId: 'note', stage: 'images', status: 'completed', baseRevision: 5, createdAt: '2026-11-13T01:00:00Z', updatedAt: '2026-11-13T01:01:00Z', result: { pages: [{ ...note.pages[0], rawAssetId: 'raw', assetId: 'composed' }] } };

test('a legacy host prepares only the next missing paid page and leaves confirmation explicit', async () => {
  const cover = { ...note.pages[0], rawAssetId: 'cover-raw', assetId: 'cover-final' };
  let saved = { ...note, platform: 'wechat', pages: [cover, { id: 'p2', heading: 'Two', copy: 'Copy' }, { id: 'p3', heading: 'Three', copy: 'Copy' }] };
  const attempts = [], confirmations = [];
  const prepared = new Map();
  const model = createStudioModel(async payload => {
    if (['create', 'read'].includes(payload.action)) return { note: saved };
    if (payload.action === 'run.start') {
      attempts.push(payload);
      if (payload.missingOnly) throw Object.assign(new Error('request: Unrecognized key: "missingOnly"'), { code: 'invalid-input' });
      const job = { ...run, id: payload.pageId, input: { pageId: payload.pageId }, status: 'awaiting-confirm', baseRevision: saved.revision };
      prepared.set(job.id, job);
      return { run: job };
    }
    if (payload.action === 'images.confirm') {
      assert.equal(payload.userAction, true);
      confirmations.push(payload.id);
      const result = { pages: [{ ...saved.pages.find(page => page.id === payload.id), rawAssetId: 'new-raw', assetId: 'new-final' }] };
      return { run: { ...prepared.get(payload.id), status: 'completed', result } };
    }
    if (payload.action === 'run.adopt') {
      saved = { ...saved, revision: saved.revision + 1, pages: saved.pages.map(page => page.id === payload.id ? { ...page, rawAssetId: 'new-raw', assetId: 'new-final' } : page) };
      return { note: saved };
    }
    throw new Error('Unexpected action: ' + payload.action);
  });
  try {
    await model.create();
    const input = { stage: 'images', noteId: note.id, missingOnly: true };
    const first = await model.start(input);
    assert.equal(first.id, 'p2');
    assert.equal(first.status, 'awaiting-confirm');
    assert.equal(model.getSnapshot().singlePageImageFill, true);
    assert.equal(model.getSnapshot().error, null);
    assert.deepEqual(attempts.map(request => [request.missingOnly, request.pageId]), [[true, undefined], [undefined, 'p2']]);
    assert.deepEqual(confirmations, []);
    await model.confirmImages(first.id);
    await model.adopt(first.id);
    assert.deepEqual(saved.pages[0], cover);

    const next = await model.start(input);
    assert.equal(next.id, 'p3');
    assert.equal(attempts.length, 3);
    saved = { ...saved, revision: saved.revision + 1 };
    assert.equal(await model.confirmImages(next.id), null);
    assert.equal(model.getSnapshot().error.code, 'missing-page-draft-changed');
    assert.deepEqual(confirmations, ['p2']);
  } finally { model.dispose(); }
});

test('missing-page preparation does not retry an ambiguous transport failure', async () => {
  const actions = [];
  const model = createStudioModel(async payload => {
    actions.push(payload.action);
    if (payload.action === 'create') return { note };
    throw Object.assign(new Error('No response after sending missingOnly'), { code: 'connection' });
  });
  try {
    await model.create();
    assert.equal(await model.start({ stage: 'images', noteId: note.id, missingOnly: true }), null);
    assert.deepEqual(actions, ['create', 'run.start']);
    assert.equal(model.getSnapshot().singlePageImageFill, false);
  } finally { model.dispose(); }
});

test('workbench finds the saved image result independently of the selected text task', () => {
  const text = { ...run, id: 'text', stage: 'review', createdAt: '2026-11-13T02:00:00Z' };
  const summary = { ...run }; delete summary.result;
  const state = { runs: [text, summary, { ...run, id: 'other', noteId: 'other' }], runDetails: {} };
  assert.equal(pendingImageRun(state, 'note').id, run.id, 'summary can trigger a targeted read');
  state.runDetails[run.id] = run;
  assert.equal(pendingImageRun(state, 'note'), run);
  assert.equal(imageResultPages(pendingImageRun(state, 'note'))[0].assetId, 'composed');
});

test('adoption hides the completed result and does not resurrect an older pending image task', () => {
  const old = { ...run, id: 'old', createdAt: '2026-11-12T01:00:00Z' };
  const adopted = { ...run, adopted: { noteId: 'note', revision: 6 } };
  assert.equal(pendingImageRun({ runs: [old, run], runDetails: { old, [run.id]: adopted } }, 'note'), null);
  const newer = { ...run, id: 'newer', createdAt: '2026-11-14T01:00:00Z', baseRevision: 6 };
  assert.equal(pendingImageRun({ runs: [old, adopted, newer], runDetails: { newer } }, 'note').id, 'newer');
});

test('partial terminal images are discoverable; running, unconfirmed and empty results are not adoptable', () => {
  for (const status of ['failed', 'interrupted', 'unknown', 'cancelled']) assert.equal(imageResultPages({ ...run, status }).length, 1);
  for (const status of ['queued', 'running', 'awaiting-confirm']) assert.equal(imageResultPages({ ...run, status }).length, 0);
  const empty = { ...run, result: { pages: note.pages } };
  assert.equal(pendingImageRun({ runs: [empty], runDetails: { [run.id]: empty } }, 'note'), null);
  const stale = { ...run, baseRevision: 3 };
  assert.equal(pendingImageRun({ runs: [stale], runDetails: { [run.id]: stale } }, 'note'), stale, 'stale result remains inspectable; adoption is revision guarded');
});

test('applying images updates current note and preview state without starting or confirming generation', async () => {
  const calls = [], applied = { ...note, revision: 6, pages: run.result.pages };
  const model = createStudioModel(async payload => {
    calls.push(payload);
    if (payload.action === 'create') return { note };
    if (payload.action === 'run.read') return { run };
    if (payload.action === 'run.adopt') { assert.equal(payload.revision, 5); return { note: applied }; }
    throw new Error('Unexpected action: ' + payload.action);
  }, 10000);
  try {
    await model.create(); await model.readRun(run.id);
    assert.equal(model.getSnapshot().drafts.note.note.pages[0].assetId, undefined);
    await model.adopt(run.id);
    const state = model.getSnapshot();
    assert.equal(state.drafts.note.note.pages[0].assetId, 'composed');
    assert.equal(state.notes[0].thumbnail, 'composed');
    assert.equal(state.runDetails[run.id].adopted.revision, 6);
    assert.equal(pendingImageRun(state, 'note'), null);
    assert.deepEqual(calls.map(call => call.action), ['create', 'run.read', 'run.adopt']);
  } finally { model.dispose(); }
});

test('image adoption preserves a dirty draft and reports revision conflicts without generating', async () => {
  const calls = [];
  const model = createStudioModel(async payload => {
    calls.push(payload);
    if (payload.action === 'create') return { note };
    if (payload.action === 'run.read') return { run };
    if (payload.action === 'run.adopt') throw Object.assign(new Error('Changed elsewhere'), { code: 'conflict' });
    throw new Error('Unexpected action: ' + payload.action);
  }, 10000);
  try {
    await model.create(); await model.readRun(run.id);
    assert.equal(await model.adopt(run.id), null);
    assert.equal(model.getSnapshot().error.code, 'conflict');
    assert.equal(model.getSnapshot().runDetails[run.id].adopted, undefined);
    model.change('note', { body: 'Unsaved edit' });
    assert.equal(await model.adopt(run.id), null);
    assert.equal(model.getSnapshot().drafts.note.note.body, 'Unsaved edit');
    assert.equal(calls.filter(call => call.action === 'run.adopt').length, 1);
    assert.equal(calls.some(call => ['run.start', 'images.confirm'].includes(call.action)), false);
  } finally { model.dispose(); }
});
