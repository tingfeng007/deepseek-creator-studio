import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createCanvas } from '@napi-rs/canvas';
import { unzipSync, strFromU8 } from 'fflate';
import { createMediaService, imageRequest } from '../src/media.js';
import { defaultVisualDesign, nativeImagePrompt, nativeLayout, NATIVE_TEMPLATE, portraitImageSize } from '../src/visual.js';
import { StudioService, domainSpec } from '../src/store.js';
import { createStudioModel } from '../src/model.js';
import { validateCandidate, promptFor } from '../src/ai.js';

const page = { id: 'p1', heading: 'AI说得肯定，先查3件事', copy: '教学虚构。\n原始出处、日期版本、适用条件。', imagePrompt: '文件与证据的关系' };
const note = { id: randomUUID(), platform: 'xiaohongshu', title: 'AI核实方法', body: '从原始出处开始核实。', topics: ['AI'], design: defaultVisualDesign(), pages: [page] };
const settings = { baseUrl: 'https://fixture.invalid/v1', model: 'configured-image-model', size: '1536x1024', quality: 'high' };
function bytes(width = 768, height = 1024, format = 'image/png') {
  const canvas = createCanvas(width, height), context = canvas.getContext('2d');
  context.fillStyle = '#141315'; context.fillRect(0, 0, width, height);
  context.fillStyle = '#ff9933'; context.fillRect(0, 0, 19, 31); context.fillRect(width - 11, height - 23, 11, 23);
  context.fillStyle = '#faf0df'; context.fillRect(100, 100, 120, 37);
  return canvas.toBuffer(format);
}
function fixture(output = bytes(), options = {}) {
  const records = new Map(), assets = new Map(), calls = [];
  const credentials = { async readRecord(key) { return records.get(key); }, async modifyRecord(key, mutate) { const next = await mutate(records.get(key)); if (next !== undefined) records.set(key, next); return records.get(key); }, async deleteRecord(key) { records.delete(key); } };
  const media = createMediaService({ credentials }, { saveAsset: async value => assets.set(value.id, value), getAsset: async id => assets.get(id), fetchImpl: async (url, init) => { calls.push({ url, request: JSON.parse(init.body) }); if (options.unknown) throw new TypeError('lost response'); return Response.json({ data: [{ b64_json: output.toString('base64') }] }); } });
  return { media, calls, assets };
}
async function generated(f) { await f.media.setKey('isolated-test-key', settings); return f.media.generatePage({ note, page, settings }); }
function database() {
  const tables = new Map(Object.keys(domainSpec.tables).map(key => [key, new Map()]));
  return { tables, table(key) { const records = tables.get(key); return { get: id => structuredClone(records.get(id)), entries: () => structuredClone(records).entries(), async put(id, value) { records.set(id, domainSpec.tables[key].valueSchema.parse(value)); } }; }, async close() {} };
}

test('full-page request contains exact Chinese and frozen portrait dimensions without changing saved model or quality', () => {
  const original = structuredClone(settings), request = imageRequest(note, page, settings);
  assert.equal(request.model, settings.model); assert.equal(request.quality, 'high'); assert.equal(request.size, '1024x1536'); assert.equal(request.n, 1);
  assert.deepEqual(settings, original); assert.ok(request.prompt.includes(JSON.stringify({ heading: page.heading, copy: page.copy, folio: '1/1' })));
  assert.ok(request.prompt.includes('Songti')); assert.ok(request.prompt.includes('without cropping'));
  assert.equal(portraitImageSize('1024x1024'), '1024x1536'); assert.equal(portraitImageSize('auto'), 'auto');
  const classic = imageRequest({ ...note, design: { template: 'editorial' } }, page, settings);
  assert.equal(classic.size, '1536x1024'); assert.ok(classic.prompt.includes('No text'));
});

test('visual policy chooses content-specific layouts and cannot be downgraded by a weaker design response', () => {
  for (const template of ['steps', 'comparison', 'cards', 'editorial']) assert.equal(nativeLayout({ pages: [page, { id: 'p2' }] }, { id: 'p2', template }), template);
  const run = { stage: 'design', input: {}, snapshot: { note } };
  const response = { pages: [page], design: { template: 'editorial', style: 'generic blank cards', palette: ['white'] } };
  assert.equal(validateCandidate('design', response, run).design.template, NATIVE_TEMPLATE);
  const classic = { ...note, design: { template: 'editorial', style: 'original', palette: ['white'] } };
  assert.equal(validateCandidate('design', { ...response, design: defaultVisualDesign() }, { ...run, snapshot: { note: classic } }).design.template, 'editorial');
  assert.equal(JSON.parse(promptFor(run)).visualContract.mode, NATIVE_TEMPLATE);
});

test('native PNG preserves every source byte and edge, and ZIP reports actual provider dimensions', async () => {
  const output = bytes(), f = fixture(output), raw = await generated(f);
  assert.equal(raw.generation.mode, NATIVE_TEMPLATE); assert.match(raw.generation.contentHash, /^[a-f0-9]{64}$/);
  const composed = await f.media.composePage({ note, page, rawAssetId: raw.id });
  assert.equal(composed.width, 768); assert.equal(composed.height, 1024);
  assert.deepEqual(Buffer.from(f.assets.get(composed.id).data, 'base64'), output, 'no crop, overlay, scaling or PNG re-encoding');
  const files = unzipSync(await f.media.exportZip({ note: { ...note, pages: [{ ...page, rawAssetId: raw.id, assetId: composed.id }] } }));
  assert.deepEqual(Buffer.from(files['01-cover.png']), output);
  const manifest = JSON.parse(strFromU8(files['manifest.json']));
  assert.equal(manifest.width, 768); assert.equal(manifest.height, 1024); assert.equal(manifest.pages[0].mode, NATIVE_TEMPLATE);
  assert.equal(f.calls.length, 1); assert.deepEqual(f.calls[0].request, f.media.describePage({ note, page, settings }));
});

test('native JPEG conversion retains source dimensions instead of the old cropped header', async () => {
  const f = fixture(bytes(800, 1200, 'image/jpeg')), raw = await generated(f);
  const composed = await f.media.composePage({ note, page, rawAssetId: raw.id });
  assert.equal(composed.width, 800); assert.equal(composed.height, 1200); assert.equal(composed.mime, 'image/png'); assert.equal(f.calls.length, 1);
});

test('old illustrations and native text images cannot be mixed across composition modes', async () => {
  const f = fixture(), raw = await generated(f), legacy = { ...f.assets.get(raw.id), id: randomUUID() }; delete legacy.generation; f.assets.set(legacy.id, legacy);
  await assert.rejects(f.media.composePage({ note, page, rawAssetId: legacy.id }), { code: 'native-image-required' });
  await assert.rejects(f.media.composePage({ note: { ...note, design: { template: 'editorial' } }, page, rawAssetId: raw.id }), { code: 'image-mode-mismatch' });
  const fakeComposed = { ...legacy, id: randomUUID(), kind: 'composed' }; f.assets.set(fakeComposed.id, fakeComposed);
  await assert.rejects(f.media.exportZip({ note: { ...note, pages: [{ ...page, assetId: fakeComposed.id }] } }), { code: 'image-text-stale' });
  assert.equal(f.calls.length, 1);
});

test('text, design and page-order edits invalidate native raw reuse and exports', async () => {
  const f = fixture(), raw = await generated(f), composed = await f.media.composePage({ note, page, rawAssetId: raw.id });
  const variants = [
    { ...note, title: '新主题' }, { ...note, design: { ...note.design, style: 'new style' } },
    { ...note, pages: [page, { ...page, id: 'p2' }] },
    { ...note, pages: [{ ...page, copy: '改过的文字' }] },
  ];
  for (const next of variants) {
    const nextPage = next.pages[0];
    await assert.rejects(f.media.composePage({ note: next, page: nextPage, rawAssetId: raw.id }), { code: 'image-text-stale' });
    await assert.rejects(f.media.exportZip({ note: { ...next, pages: [{ ...nextPage, assetId: composed.id }, ...next.pages.slice(1)] } }), { code: 'image-text-stale' });
  }
  assert.equal(f.calls.length, 1);
});

test('wrong-orientation or undersized paid output remains durable raw without another request', async () => {
  for (const output of [bytes(1024, 768), bytes(600, 900)]) {
    const f = fixture(output), raw = await generated(f);
    await assert.rejects(f.media.composePage({ note, page, rawAssetId: raw.id }), { code: 'image-layout-review' });
    assert.equal(f.assets.size, 1); assert.deepEqual(Buffer.from(f.assets.get(raw.id).data, 'base64'), output); assert.equal(f.calls.length, 1);
  }
});

test('unreadable copy budgets and known-small settings fail before any paid request', async () => {
  const f = fixture(); await f.media.setKey('isolated-test-key', settings);
  const long = { ...page, copy: '多'.repeat(181) };
  assert.throws(() => nativeImagePrompt(note, long), { code: 'image-copy-too-long' });
  await assert.rejects(f.media.generatePage({ note, page: long, settings }), { code: 'image-copy-too-long' });
  assert.throws(() => imageRequest(note, page, { ...settings, size: '512x768' }), { code: 'native-image-size' });
  assert.equal(f.calls.length, 0); assert.equal(f.assets.size, 0);
});

test('ambiguous native paid responses never auto-retry or fabricate a finished page', async () => {
  const f = fixture(undefined, { unknown: true }); await f.media.setKey('isolated-test-key', settings);
  await assert.rejects(f.media.generatePage({ note, page, settings }), { code: 'image-outcome-unknown' });
  assert.equal(f.calls.length, 1); assert.equal(f.assets.size, 0);
});

test('Host invalidates printed native images, downgrades ready and retains a restorable historical version', async () => {
  const db = database(), service = new StudioService(db);
  try {
    const created = (await service.operate({ action: 'create' })).note;
    const saved = { ...created, design: defaultVisualDesign(), title: note.title, status: 'ready', pages: [{ ...page, rawAssetId: randomUUID(), assetId: randomUUID() }] };
    await db.table('notes').put(saved.id, saved);
    const updated = (await service.operate({ action: 'update', id: saved.id, revision: saved.revision, patch: { pages: [{ ...saved.pages[0], copy: '新的正文' }] } })).note;
    assert.equal(updated.status, 'writing'); assert.equal(updated.pages[0].rawAssetId, undefined); assert.equal(updated.pages[0].assetId, undefined);
    const versions = Array.from(db.tables.get('versions').values()); assert.equal(versions[0].note.pages[0].rawAssetId, saved.pages[0].rawAssetId);
    const restored = (await service.operate({ action: 'versions.restore', id: versions[0].id, revision: updated.revision })).note;
    assert.equal(restored.pages[0].assetId, saved.pages[0].assetId); assert.equal(restored.design.template, NATIVE_TEMPLATE);
  } finally { await service.close(); }
});

test('Client invalidation matches native printed text while classic copy can retain its illustration', async () => {
  for (const native of [true, false]) {
    const saved = { ...note, revision: 6, status: 'ready', design: native ? defaultVisualDesign() : { template: 'editorial' }, pages: [{ ...page, rawAssetId: 'raw-saved', assetId: 'finished-saved' }] };
    const calls = [], model = createStudioModel(async payload => { calls.push(payload); if (payload.action === 'create') return { note: structuredClone(saved) }; throw new Error('unexpected RPC'); }, 10000);
    try { await model.create(); model.change(note.id, { pages: [{ ...saved.pages[0], copy: '新的正文' }] });
      const draft = model.getSnapshot().drafts[note.id]; assert.equal(draft.note.pages[0].assetId, undefined); assert.equal(draft.note.pages[0].rawAssetId, native ? undefined : 'raw-saved'); assert.equal(draft.note.status, 'writing'); assert.deepEqual(calls.map(call => call.action), ['create']);
    } finally { model.dispose(); }
  }
});
