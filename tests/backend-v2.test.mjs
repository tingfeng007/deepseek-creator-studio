import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { StudioService, domainSpec, noteSchema, toolParameters, legacyToolParameters, ENDPOINT } from '../src/store.js';
import { createAIService, parseCandidate } from '../src/ai.js';
import { apply, inject } from '../src/index.js';
import { stageValue } from './writing-fixtures.mjs';
import { defaultEditorialDesign } from '../src/visual.js';

const ui = { caller: 'ui', userAction: true };
const deferred = () => { let resolve, reject; const promise = new Promise((yes, no) => { resolve = yes; reject = no; }); return { promise, resolve, reject }; };
function database(seed = {}) {
  const tables = new Map(Object.keys(domainSpec.tables).map(name => [name, new Map(Object.entries(seed[name] ?? {}))]));
  const db = { closed: 0, reject: undefined, commits: [],
    table(name) {
      assert.ok(tables.has(name), name);
      const records = tables.get(name);
      return { get: id => structuredClone(records.get(id)), entries: () => structuredClone(records).entries(),
        async put(id, value) { const parsed = domainSpec.tables[name].valueSchema.parse(value); if (db.reject?.(name, id)) throw new Error('Disk unavailable'); records.set(id, structuredClone(parsed)); db.commits.push([name, id]); },
      };
    },
    async close() { db.closed++; }, tables,
  };
  return db;
}
function candidate(count = 4) {
  return { title: '通勤早餐提前准备', titles: ['提前十分钟准备早餐', '三个早餐组合'], body: '先准备食材，再按自己的食量组合；冷藏食物及时食用。', topics: ['早餐准备', '通勤生活'], pages: Array.from({ length: count }, (_, index) => ({ id: `p${index + 1}`, heading: `早餐步骤 ${index + 1}`, copy: `第 ${index + 1} 步的完整可操作说明`, imagePrompt: `自然晨光中整洁餐桌的第 ${index + 1} 种早餐，无文字` })), design: { style: '温暖自然', palette: ['#17443A', '#EFEADF'], template: 'editorial' }, review: { summary: '检查完成，建议依据真实个人经验补充。', issues: [] } };
}
function mediaDouble(overrides = {}) {
  const calls = [], keys = [];
  return { calls, keys,
    async hasKey() { return true; }, async setKey(value) { keys.push(value); },
    describePage({ page, settings }) { return { model: settings.model, prompt: page.imagePrompt || page.heading, n: 1, ...(settings.size ? { size: settings.size } : {}), ...(settings.quality ? { quality: settings.quality } : {}) }; },
    async generatePage(args) { calls.push(['generate', structuredClone({ note: args.note, page: args.page, settings: args.settings, requestId: args.requestId })]); return { id: randomUUID(), kind: 'raw' }; },
    async composePage(args) { calls.push(['compose', args.page.id]); return { id: randomUUID(), kind: 'composed' }; },
    ...overrides,
  };
}
async function savedNote(service, count = 4) {
  let { note } = await service.operate({ action: 'create', title: 'Breakfast', idea: '实用早餐准备' });
  ({ note } = await service.operate({ action: 'update', id: note.id, revision: 1, patch: { pages: candidate(count).pages, design: candidate(count).design } }));
  return note;
}
async function started(service, request) { const { run } = await service.operate({ action: 'run.start', ...request }); await service.runner.wait(run.id); return (await service.operate({ action: 'run.read', id: run.id })).run; }

test('domain V4 accepts V1 notes losslessly, including historical 2-page notes; restores preserve versions', async () => {
  const time = new Date().toISOString(), id = randomUUID();
  const old = { id, platform: 'xiaohongshu', revision: 7, title: '旧笔记', idea: '原选题', body: '原正文', topics: ['旧标签'], pages: [{ id: 'cover', heading: '旧封面', copy: '旧内容' }, { id: '2', heading: '', copy: '' }], status: 'published', createdAt: time, updatedAt: time };
  assert.deepEqual(noteSchema.parse(old), old); assert.equal(domainSpec.version, 6); assert.deepEqual(domainSpec.compatibleVersions, [1, 2, 3, 4, 5]);
  const db = database({ notes: { [id]: old } }), service = new StudioService(db);
  await service.initialize(); assert.deepEqual((await service.operate({ action: 'read', id })).note, old);
  const { note } = await service.operate({ action: 'update', id, revision: 7, patch: { body: '新版正文', titles: ['标题候选'] } });
  const { versions } = await service.operate({ action: 'versions.list', noteId: id });
  assert.equal(versions.length, 1); assert.equal(versions[0].note, undefined);
  const restored = (await service.operate({ action: 'versions.restore', id: versions[0].id, revision: note.revision })).note;
  assert.equal(restored.body, old.body); assert.equal(restored.status, 'published'); assert.equal(restored.revision, 9); assert.equal(restored.titles, undefined);
  assert.equal((await service.operate({ action: 'versions.list', noteId: id })).versions.length, 2);
  await assert.rejects(service.operate({ action: 'update', id, revision: 7, patch: { body: 'stale' } }), { code: 'conflict' });
  await service.close(); assert.equal(db.closed, 1);
});

test('writes await durable commit, serialize conflicts, and validate all nested input before mutation', async () => {
  const db = database(), service = new StudioService(db);
  const { note } = await service.operate({ action: 'create' });
  db.reject = name => name === 'notes';
  await assert.rejects(service.operate({ action: 'update', id: note.id, revision: 1, patch: { body: 'unsaved' } }), /Disk unavailable/);
  assert.equal((await service.operate({ action: 'read', id: note.id })).note.body, ''); db.reject = undefined;
  const results = await Promise.allSettled(['A', 'B'].map(title => service.operate({ action: 'update', id: note.id, revision: 1, patch: { title } })));
  assert.equal(results.filter(result => result.status === 'fulfilled').length, 1);
  assert.equal(results.find(result => result.status === 'rejected').reason.code, 'conflict');
  for (const request of [
    { action: 'create', accountId: 'not-an-id' }, { action: 'run.start', stage: 'full', brief: 'x', pageCount: 2 },
    { action: 'run.start', stage: 'full', brief: 'x', snapshot: {} },
    { action: 'update', id: note.id, revision: 2, patch: { pages: [{ id: 'p', heading: '', copy: '', ignored: true }] } },
    { action: 'update', id: note.id, revision: 2, patch: { pages: [{ id: 'p', heading: '', copy: '' }, { id: 'p', heading: '', copy: '' }] } },
    { action: 'settings.save', image: { baseUrl: 'https://secret:password@example.com/v1' } },
    { action: 'settings.save', image: { baseUrl: 'https://example.com/v1?apiKey=secret' } },
    { action: 'settings.save', text: { provider: 'codex' } },
  ]) await assert.rejects(service.operate(request), { code: 'invalid-input' });
  await service.close();
});

test('account revisions and masked settings preserve keys; authority cannot be provided by a tool', async () => {
  const db = database(), media = mediaDouble(), service = new StudioService(db, { media });
  const { account } = await service.operate({ action: 'account.save', account: { name: '早餐账号', field: '日常饮食', pillars: ['省时', '真实体验'] } });
  await assert.rejects(service.operate({ action: 'account.save', account: { id: account.id, name: 'overwrite' } }), { code: 'conflict' });
  const saved = await service.operate({ action: 'account.save', account: { id: account.id, revision: account.revision, voice: '自然具体' } });
  assert.equal(saved.account.revision, 2); assert.equal(saved.account.field, '日常饮食');
  await assert.rejects(service.operate({ action: 'settings.save', image: { apiKey: 'secret' } }), { code: 'user-action-required' });
  await assert.rejects(service.operate({ action: 'settings.save', image: { apiKey: 'secret' }, userAction: true }), { code: 'invalid-input' });
  await service.operate({ action: 'settings.save', image: { apiKey: 'a-secret', model: 'image-model' } }, ui);
  await service.operate({ action: 'settings.save', image: { apiKey: '' } }, ui);
  assert.deepEqual(media.keys, ['a-secret']);
  const state = await service.operate({ action: 'state' });
  assert.equal(state.settings.image.hasKey, true); assert.equal(state.settings.image.apiKey, undefined);
  assert.equal(JSON.stringify(state).includes('a-secret'), false);
  assert.equal(JSON.stringify([...db.tables.get('settings').values()]).includes('a-secret'), false);
  await service.close();
});

test('full stops at a validated text/design candidate and requires explicit adoption with source revisions', async () => {
  const media = mediaDouble(), service = new StudioService(database(), { ai: { async generate() { return candidate(); } }, media });
  const note = await savedNote(service);
  const run = await started(service, { stage: 'full', noteId: note.id });
  assert.equal(run.status, 'completed'); assert.equal(media.calls.length, 0);
  assert.equal((await service.operate({ action: 'read', id: note.id })).note.title, 'Breakfast');
  const { note: adopted } = await service.operate({ action: 'run.adopt', id: run.id, revision: note.revision });
  assert.equal(adopted.title, candidate().title); assert.equal(adopted.status, 'writing');
  assert.equal((await service.operate({ action: 'run.adopt', id: run.id })).note.revision, adopted.revision);
  const next = await started(service, { stage: 'draft', noteId: adopted.id });
  await service.operate({ action: 'update', id: adopted.id, revision: adopted.revision, patch: { body: '用户新增内容' } });
  await assert.rejects(service.operate({ action: 'run.adopt', id: next.id }), { code: 'conflict' });
  assert.equal((await service.operate({ action: 'read', id: adopted.id })).note.body, '用户新增内容');
  const state = await service.operate({ action: 'state' });
  assert.ok(state.runs.every(run => run.result === undefined && run.input === undefined));
  assert.equal(state.notes[0].pageCount, 4); await service.close();
});

test('all text stages validate nested JSON; invalid output never becomes a completed candidate', async () => {
  let output;
  const service = new StudioService(database(), { ai: { async generate() { return output; } } });
  const note = await savedNote(service);
  output = { topics: [{ id: 't1', title: '十分钟早餐', angle: '周末提前准备', audience: '通勤人', reason: '步骤容易复用', outline: ['备料', '组合'] }] };
  const topic = await started(service, { stage: 'topics', brief: '日常早餐' });
  assert.equal(topic.status, 'completed'); await assert.rejects(service.operate({ action: 'run.adopt', id: topic.id }), { code: 'choose-topic' });
  output = { account: { name: '实用早餐', field: '早餐', audience: '通勤者', voice: '亲切具体', visualStyle: '自然光', pillars: ['省时'] } };
  const accountRun = await started(service, { stage: 'account', brief: '准备早餐的普通上班族' });
  assert.ok((await service.operate({ action: 'run.adopt', id: accountRun.id })).account.id);
  output = { design: candidate().design, pages: candidate().pages };
  assert.equal((await started(service, { stage: 'design', noteId: note.id })).status, 'completed');
  output = { review: candidate().review };
  assert.equal((await started(service, { stage: 'review', noteId: note.id })).status, 'completed');
  output = candidate(); output.pages[0].id = output.pages[1].id;
  const failed = await started(service, { stage: 'revise', noteId: note.id, instruction: '更具体' });
  assert.equal(failed.status, 'failed'); assert.equal(failed.error.code, 'invalid-model-output');
  assert.throws(() => parseCandidate('full', 'not json', { input: { pageCount: 4 } }), { code: 'invalid-model-output' });
  assert.throws(() => parseCandidate('review', '{"review":{"summary":"","issues":[]}}', { input: {}, snapshot: {} }), { code: 'invalid-model-output' });
  output = { title: 'only title' };
  assert.equal((await started(service, { stage: 'full', brief: '早餐' })).status, 'failed');
  await service.close();
});

test('images preparation freezes exact requests; only UI confirms and repeat confirmations start one sequential job', async () => {
  const gate = deferred(), entered = deferred();
  const media = mediaDouble({ async generatePage(args) { this.calls.push(['generate', { settings: args.settings, requestId: args.requestId, page: args.page }]); entered.resolve(); await gate.promise; return { id: randomUUID(), kind: 'raw' }; } });
  const service = new StudioService(database(), { media });
  const note = await savedNote(service, 3);
  const { run } = await service.operate({ action: 'run.start', stage: 'images', noteId: note.id });
  assert.equal(run.status, 'awaiting-confirm'); assert.equal(media.calls.length, 0);
  assert.equal(run.input.snapshot.requests.length, 3); assert.equal(run.input.snapshot.note.revision, note.revision);
  const frozenModel = run.input.snapshot.image.model;
  await service.operate({ action: 'settings.save', text: { provider: 'codex', model: 'changed-text-only' } });
  await assert.rejects(service.operate({ action: 'images.confirm', id: run.id }), { code: 'user-action-required' });
  await Promise.all([service.operate({ action: 'images.confirm', id: run.id }, ui), service.operate({ action: 'images.confirm', id: run.id }, ui)]);
  await entered.promise; assert.equal(media.calls.length, 1); gate.resolve();
  await service.runner.wait(run.id);
  const done = (await service.operate({ action: 'run.read', id: run.id })).run;
  assert.equal(done.status, 'completed'); assert.equal(done.result.pages.length, 3);
  assert.equal(media.calls.filter(call => call[0] === 'generate').length, 3);
  assert.equal(media.calls[0][1].settings.model, frozenModel);
  assert.deepEqual(media.calls.map(call => call[0]), ['generate', 'compose', 'generate', 'compose', 'generate', 'compose']);
  assert.equal(new Set(media.calls.filter(call => call[0] === 'generate').map(call => call[1].requestId)).size, 3);
  await service.operate({ action: 'images.confirm', id: run.id }, ui); assert.equal(media.calls.length, 6);
  const adopted = (await service.operate({ action: 'run.adopt', id: run.id })).note;
  assert.ok(adopted.pages.every(page => page.rawAssetId && page.assetId));
  const single = await service.operate({ action: 'run.start', stage: 'images', noteId: adopted.id, pageId: 'p2' });
  assert.equal(single.run.input.snapshot.requests.length, 1);
  await service.close();
});

test('image API changes invalidate pending confirmations and are blocked until active or cancelling paid jobs settle', async () => {
  const entered = deferred(), gate = deferred(), media = mediaDouble({ async generatePage() { entered.resolve(); await gate.promise; return { id: randomUUID(), kind: 'raw' }; } });
  const db = database(), service = new StudioService(db, { media }), note = await savedNote(service, 3);
  const pending = await service.operate({ action: 'run.start', stage: 'images', noteId: note.id });
  await service.operate({ action: 'settings.save', image: { baseUrl: 'https://new-provider.example/v1', apiKey: 'new-provider-key' } }, ui);
  const invalidated = (await service.operate({ action: 'run.read', id: pending.run.id })).run;
  assert.equal(invalidated.status, 'cancelled'); assert.equal(invalidated.error.code, 'snapshot-stale');
  await service.operate({ action: 'images.confirm', id: pending.run.id }, ui); assert.equal(media.calls.length, 0);
  const fresh = await service.operate({ action: 'run.start', stage: 'images', noteId: note.id, pageId: 'p1' });
  assert.equal(fresh.run.input.snapshot.image.baseUrl, 'https://new-provider.example/v1');
  await service.operate({ action: 'images.confirm', id: fresh.run.id }, ui); await entered.promise;
  await assert.rejects(service.operate({ action: 'settings.save', image: { apiKey: 'blocked-key' } }, ui), { code: 'busy' });
  await assert.rejects(service.operate({ action: 'settings.save', image: { clearKey: true } }, ui), { code: 'busy' });
  await service.operate({ action: 'settings.save', text: { provider: 'codex', model: 'still-allowed' } });
  await service.operate({ action: 'run.cancel', id: fresh.run.id });
  await assert.rejects(service.operate({ action: 'settings.save', image: { model: 'blocked-model' } }), { code: 'busy' });
  gate.resolve(); await service.runner.wait(fresh.run.id);
  await service.operate({ action: 'settings.save', image: { model: 'allowed-after-settlement' } });
  assert.deepEqual(media.keys, ['new-provider-key']); await service.close();
});

test('raw and composed successes persist per page before later failure; partial adoption preserves other pages', async () => {
  const media = mediaDouble({ async generatePage(args) { this.calls.push(['generate', args.page.id]); if (args.page.id === 'p2') throw Object.assign(new Error('quota'), { code: 'image-provider-error' }); return { id: randomUUID(), kind: 'raw' }; } });
  const db = database(), service = new StudioService(db, { media }), note = await savedNote(service, 3);
  const { run } = await service.operate({ action: 'run.start', stage: 'images', noteId: note.id });
  await service.operate({ action: 'images.confirm', id: run.id }, ui); await service.runner.wait(run.id);
  const failed = (await service.operate({ action: 'run.read', id: run.id })).run;
  assert.equal(failed.status, 'failed'); assert.equal(failed.result.pages.length, 1); assert.ok(failed.result.pages[0].assetId);
  assert.equal(failed.currentPageId, 'p2');
  assert.ok(db.commits.filter(([table, id]) => table === 'runs' && id === run.id).length >= 7);
  const { note: adopted } = await service.operate({ action: 'run.adopt', id: run.id });
  assert.equal(adopted.pages.length, 3); assert.ok(adopted.pages[0].assetId); assert.equal(adopted.pages[1].copy, note.pages[1].copy);
  await service.close();
});

test('missing-page jobs keep completed assets and reuse raw images without a paid request', async () => {
  const db = database(), media = mediaDouble(), service = new StudioService(db, { media });
  const note = await savedNote(service, 3);
  const [cover, second, third] = note.pages;
  const savedAsset = randomUUID();
  await db.table('notes').put(note.id, {
    ...note,
    pages: [{ ...cover, assetId: savedAsset, rawAssetId: randomUUID() }, { ...second, rawAssetId: randomUUID() }, third],
  });
  const restored = await started(service, { stage: 'compose', noteId: note.id, missingOnly: true });
  assert.deepEqual(restored.result.pages.map(page => page.id), ['p2']);
  assert.deepEqual(media.calls, [['compose', 'p2']]);
  const preparedBeforeAdoption = (await service.operate({ action: 'run.start', stage: 'images', noteId: note.id, missingOnly: true })).run;
  const { note: partiallyFinished } = await service.operate({ action: 'run.adopt', id: restored.id });
  assert.equal(partiallyFinished.pages[0].assetId, savedAsset);
  await assert.rejects(service.operate({ action: 'images.confirm', id: preparedBeforeAdoption.id }, ui), { code: 'snapshot-stale' });
  assert.equal(media.calls.length, 1);
  await service.operate({ action: 'run.cancel', id: preparedBeforeAdoption.id });
  const { run } = await service.operate({ action: 'run.start', stage: 'images', noteId: note.id, missingOnly: true });
  assert.equal(run.status, 'awaiting-confirm');
  assert.deepEqual(run.input.snapshot.requests.map(request => request.pageId), ['p3']);
  assert.equal(media.calls.length, 1);
  await service.operate({ action: 'images.confirm', id: run.id }, ui);
  await service.runner.wait(run.id);
  const { note: completed } = await service.operate({ action: 'run.adopt', id: run.id });
  assert.deepEqual(completed.pages.slice(0, 2), partiallyFinished.pages.slice(0, 2));
  assert.equal(media.calls[1][1].page.id, 'p3');

  const local = await savedNote(service, 3);
  await db.table('notes').put(local.id, { ...local, design: defaultEditorialDesign(), pages: [{ ...cover, assetId: savedAsset }, second, third] });
  const localRun = await started(service, { stage: 'compose', noteId: local.id, missingOnly: true });
  assert.deepEqual(localRun.result.pages.map(page => page.id), ['p2', 'p3']);
  const { note: localDone } = await service.operate({ action: 'run.adopt', id: localRun.id });
  assert.equal(localDone.pages[0].assetId, savedAsset);
  await assert.rejects(service.operate({ action: 'run.start', stage: 'compose', noteId: local.id, missingOnly: true }), { code: 'missing-pages' });
  await service.close();
});

test('unknown paid outcomes never auto replay, even after cancellation and restart', async () => {
  const gate = deferred(), entered = deferred(), db = database(); let calls = 0;
  const media = mediaDouble({ async generatePage() { calls++; entered.resolve(); await gate.promise; throw Object.assign(new Error('Cannot verify provider outcome'), { code: 'image-outcome-unknown' }); } });
  let service = new StudioService(db, { media }); const note = await savedNote(service, 3);
  const { run } = await service.operate({ action: 'run.start', stage: 'images', noteId: note.id });
  await service.operate({ action: 'images.confirm', id: run.id }, ui); await entered.promise;
  await service.operate({ action: 'run.cancel', id: run.id }); gate.resolve(); await service.runner.wait(run.id);
  assert.equal((await service.operate({ action: 'run.read', id: run.id })).run.status, 'unknown');
  await service.operate({ action: 'images.confirm', id: run.id }, ui); assert.equal(calls, 1); await service.close();
  service = new StudioService(db, { media }); await service.initialize();
  assert.equal((await service.operate({ action: 'run.read', id: run.id })).run.status, 'unknown'); assert.equal(calls, 1);
  await service.close();
});

test('compose is render-only and cancellation retains a raw success; unload waits for job persistence', async () => {
  const composeEntered = deferred(), media = mediaDouble({
    async composePage({ signal }) { composeEntered.resolve(); await new Promise(resolve => signal.addEventListener('abort', resolve, { once: true })); signal.throwIfAborted(); },
  });
  const db = database(), service = new StudioService(db, { media }), note = await savedNote(service, 3);
  const { run } = await service.operate({ action: 'run.start', stage: 'images', noteId: note.id, pageId: 'p1' });
  await service.operate({ action: 'images.confirm', id: run.id }, ui); await composeEntered.promise;
  const before = (await service.operate({ action: 'run.read', id: run.id })).run;
  assert.ok(before.result.pages[0].rawAssetId); assert.equal(before.result.pages[0].assetId, undefined);
  await service.close(); assert.equal(db.closed, 1);
  assert.equal(db.tables.get('runs').get(run.id).status, 'interrupted'); assert.ok(db.tables.get('runs').get(run.id).result.pages[0].rawAssetId);
  const renderMedia = mediaDouble(), next = new StudioService(db, { media: renderMedia });
  const composed = await started(next, { stage: 'compose', noteId: note.id });
  assert.equal(composed.status, 'completed'); assert.ok(renderMedia.calls.every(call => call[0] === 'compose'));
  await next.close();
});

test('restart marks queued/running interrupted, preserves outputs, and leaves awaiting-confirm untouched', async () => {
  const db = database(), media = mediaDouble(), service = new StudioService(db, { media }); const note = await savedNote(service, 3);
  const { run } = await service.operate({ action: 'run.start', stage: 'images', noteId: note.id });
  const crashed = structuredClone(db.tables.get('runs').get(run.id)); crashed.id = randomUUID(); crashed.status = 'running'; crashed.result = { pages: [note.pages[0]] };
  await db.table('runs').put(crashed.id, crashed); await service.close();
  const next = new StudioService(db, { media }); await next.initialize();
  assert.equal((await next.operate({ action: 'run.read', id: run.id })).run.status, 'awaiting-confirm');
  const interrupted = (await next.operate({ action: 'run.read', id: crashed.id })).run;
  assert.equal(interrupted.status, 'interrupted'); assert.deepEqual(interrupted.result, crashed.result); assert.equal(media.calls.length, 0);
  await next.close();
});

test('active tasks deduplicate identical requests and reject changed requests for the same note stage', async () => {
  const gate = deferred(), entered = deferred(); let calls = 0;
  const service = new StudioService(database(), { ai: { async generate() { calls++; entered.resolve(); await gate.promise; return candidate(); } }, media: mediaDouble() });
  const note = await savedNote(service);
  const first = await service.operate({ action: 'run.start', stage: 'full', noteId: note.id });
  await entered.promise;
  const duplicate = await service.operate({ action: 'run.start', stage: 'full', noteId: note.id });
  assert.equal(duplicate.run.id, first.run.id); assert.equal(calls, 1);
  await assert.rejects(service.operate({ action: 'run.start', stage: 'full', noteId: note.id, instruction: 'changed' }), { code: 'busy' });
  const images = await service.operate({ action: 'run.start', stage: 'images', noteId: note.id });
  assert.equal((await service.operate({ action: 'run.start', stage: 'images', noteId: note.id })).run.id, images.run.id);
  await assert.rejects(service.operate({ action: 'run.start', stage: 'images', noteId: note.id, pageId: 'p1' }), { code: 'busy' });
  gate.resolve(); await service.runner.wait(first.run.id); await service.close();
  const topicGate = deferred(), topicService = new StudioService(database(), { ai: { async generate() { await topicGate.promise; return { topics: [{ id: 't', title: '早餐', angle: '准备', audience: '上班族', reason: '省时', outline: ['准备'] }] }; } } });
  const a = await topicService.operate({ action: 'run.start', stage: 'topics', brief: '早餐' });
  const b = await topicService.operate({ action: 'run.start', stage: 'topics', brief: '早餐' });
  assert.equal(a.run.id, b.run.id); topicGate.resolve(); await topicService.runner.wait(a.run.id); await topicService.close();
});

test('text edits invalidate composed images without resurrecting old IDs; body-only AI revisions preserve stable page assets', async () => {
  let revised;
  const service = new StudioService(database(), { media: mediaDouble(), ai: { async generate() { return revised; } } });
  let note = await savedNote(service);
  const prep = await service.operate({ action: 'run.start', stage: 'images', noteId: note.id });
  await service.operate({ action: 'images.confirm', id: prep.run.id }, ui); await service.runner.wait(prep.run.id);
  ({ note } = await service.operate({ action: 'run.adopt', id: prep.run.id }));
  const original = structuredClone(note), originalAsset = note.pages[0].assetId;
  revised = candidate(); revised.body = '仅修改正文';
  const run = await started(service, { stage: 'revise', noteId: note.id });
  assert.equal(run.status, 'completed'); ({ note } = await service.operate({ action: 'run.adopt', id: run.id }));
  assert.equal(note.pages[0].assetId, originalAsset);
  ({ note } = await service.operate({ action: 'update', id: note.id, revision: note.revision, patch: { pages: note.pages.map((page, index) => index === 1 ? { ...page, template: 'minimal' } : page) } }));
  assert.equal(note.pages[1].assetId, undefined); assert.equal(note.pages[1].rawAssetId, original.pages[1].rawAssetId); assert.equal(note.pages[0].assetId, originalAsset);
  ({ note } = await service.operate({ action: 'update', id: note.id, revision: note.revision, patch: { pages: note.pages.map((page, index) => index ? page : { ...page, heading: '用户新标题' }) } }));
  assert.equal(note.pages[0].assetId, undefined); assert.equal(note.pages[0].rawAssetId, original.pages[0].rawAssetId);
  ({ note } = await service.operate({ action: 'update', id: note.id, revision: note.revision, patch: { pages: note.pages.map((page, index) => index ? page : { ...page, assetId: originalAsset }) } }));
  assert.equal(note.pages[0].assetId, undefined);
  ({ note } = await service.operate({ action: 'update', id: note.id, revision: note.revision, patch: { pages: note.pages.map((page, index) => index ? page : { ...page, imagePrompt: '新的背景画面' }) } }));
  assert.equal(note.pages[0].rawAssetId, undefined); assert.equal(note.pages[0].assetId, undefined);
  const beforeReorder = note.pages[1].rawAssetId;
  ({ note } = await service.operate({ action: 'update', id: note.id, revision: note.revision, patch: { pages: [...note.pages].reverse() } }));
  assert.ok(note.pages.every(page => !page.assetId)); assert.ok(note.pages.some(page => page.rawAssetId === beforeReorder));
  const { versions } = await service.operate({ action: 'versions.list', noteId: note.id });
  const originalVersion = versions.find(version => service.table('versions').get(version.id).note.revision === original.revision);
  assert.ok(originalVersion, 'the fully generated historical note was preserved before revising');
  const restored = (await service.operate({ action: 'versions.restore', id: originalVersion.id, revision: note.revision })).note;
  assert.deepEqual(restored.pages, original.pages, 'trusted restore preserves historical raw and composed assets with their exact copy, prompts and order');
  assert.equal(restored.revision, note.revision + 1);
  assert.equal((await service.operate({ action: 'versions.list', noteId: note.id })).versions.length, versions.length + 1);
  await service.close();
});

test('standard Agent producer isolates tools, logs exact prompt, records selection and validates terminal failure', async () => {
  const registrations = [], events = [], lifecycle = [], selections = [];
  let options, failModel = false;
  const ctx = {
    agentDefaultModel: { currentSelection() { return { provider: 'codex', model: 'default-model', reasoningEffort: 'medium' }; } },
    llm: { async resolveModelInfo(provider, model) { lifecycle.push(['resolve', provider, model]); } },
    sessionPersistence: { async flush() { lifecycle.push('flush'); } },
    agents: { async create(value) {
      options = value;
      const scoped = { tools: { restrict(filter) { registrations.push(['restrict', filter]); }, guard(fn) { registrations.push(['guard', fn()]); } }, systemPrompt: { suppressRuntimeContext() { registrations.push('suppress'); }, section(section) { registrations.push(['section', section]); } }, on(name, fn) { registrations.push(['event', name, fn]); } };
      let payload;
      const localEvents = [];
      const agent = { model: { select(selection) { selections.push(selection); } }, session: { snapshotEvents() { return localEvents; } },
        followup(message) { lifecycle.push(['followup', message]); localEvents.push({ type: 'user/message', data: message }); payload = JSON.parse(message.content[0].text); },
        async whenIdle() { localEvents.push({ type: 'assistant/message', data: { message: { content: [{ type: 'text', text: JSON.stringify(stageValue(payload)) }] } } }); localEvents.push({ type: 'turn/end', data: { reason: failModel ? { kind: 'error', error: { code: 'AUTH', message: 'Sign in again' } } : { kind: 'completed' } } }); events.push(...localEvents); }, cancel() {},
      };
      value.setup(scoped, agent); return { agent, async dispose() { lifecycle.push('dispose'); } };
    } },
  };
  const service = new StudioService(database(), { ai: createAIService(ctx) });
  const run = await started(service, { stage: 'full', brief: '真正的早餐选题' });
  assert.equal(run.status, 'completed', JSON.stringify(run)); assert.equal(options.sessionId, `creator-${run.id}-review-1`); assert.equal(run.sessionId, options.sessionId);
  assert.equal(run.writing.calls, 4); assert.equal(run.writing.steps.length, 4); assert.equal(new Set(run.writing.sessions.map(item => item.id)).size, 4);
  assert.deepEqual(registrations.find(value => value[0] === 'restrict')[1], { allow: [] });
  assert.ok(registrations.find(value => value[0] === 'guard')[1]);
  const section = registrations.find(value => value[0] === 'section')[1]; assert.equal(section.complete, true);
  const submitted = lifecycle.find(value => value[0] === 'followup')[1]; assert.equal(submitted.source.kind, 'user'); assert.ok(submitted.id);
  assert.ok(submitted.content[0].text.includes('真正的早餐选题')); assert.ok(submitted.content[0].text.includes('outputSchema'));
  assert.deepEqual(selections[0], { provider: 'codex', model: 'default-model', reasoningEffort: 'medium' });
  assert.ok(lifecycle.indexOf('dispose') > lifecycle.indexOf('flush'));
  failModel = true;
  const failed = await started(service, { stage: 'full', brief: '失败验证' }); assert.equal(failed.status, 'failed'); assert.equal(failed.error.code, 'AUTH');
  await service.close();
});

test('exact HTTP routes avoid occupied RPC/WebServer; tools and UI share operate but keys/paid confirmation stay user-only', async () => {
  const db = database(), routes = new Map(), tools = new Map(), cleanups = [];
  const records = new Map();
  const ctx = { fiber: { uid: 1 }, effect(factory) { const cleanup = factory(); cleanups.push(cleanup); return cleanup; },
    storageDomain: { async open() { return db; } },
    connection: { rpc: { intercept() { assert.fail('shared RPC is occupied'); }, handle() { assert.fail('shared RPC is occupied'); } }, fetch: { register(route) { routes.set(route.path, route); return async () => routes.delete(route.path); } } },
    credentials: { async describeRecord(key) { const record = records.get(key); return { configured: !!record, kind: record?.kind }; }, async readRecord(key) { return records.get(key); }, async modifyRecord(key, mutate) { const next = await mutate(records.get(key)); if (next !== undefined) records.set(key, next); return records.get(key); }, async deleteRecord(key) { records.delete(key); } },
    tools: { register(tool) { tools.set(tool.name, tool); return () => tools.delete(tool.name); } },
  };
  await apply(ctx); assert.equal(routes.size, 3); assert.ok(!inject.includes('webServer'));
  const route = routes.get('/api/' + ENDPOINT), tool = tools.get('creator_studio_ai_ddb4f4db');
  assert.deepEqual(routes.get('/api/' + ENDPOINT.replace('/operate', '/asset')).methods, ['GET']);
  const send = async payload => (await (await route.fetch(new Request('http://localhost' + route.path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ type: 'client-request', rpcId: 'test', method: ENDPOINT, payload }) }))).json()).result;
  const created = await send({ action: 'create', title: 'UI保存' });
  assert.equal((await tool.execute({ action: 'read', id: created.value.note.id })).note.title, 'UI保存');
  assert.equal((await send({ action: 'settings.save', image: { apiKey: 'never-echo-this' } })).error.code, 'user-action-required');
  assert.equal((await send({ action: 'settings.save', image: { apiKey: 'never-echo-this' }, userAction: true })).ok, true);
  await assert.rejects(tool.execute({ action: 'settings.save', image: { apiKey: 'denied' } }), { code: 'user-action-required' });
  assert.equal(JSON.stringify(await tool.execute({ action: 'settings.read' })).includes('never-echo-this'), false);
  assert.ok(!toolParameters.properties.action.enum.includes('images.confirm')); assert.ok(!('apiKey' in toolParameters.properties.image.properties));
  assert.deepEqual(legacyToolParameters.properties.action.enum, ['list', 'read', 'create', 'update']);
  const uiCatalog = (await send({ action: 'connections.catalog' })).value.catalog;
  const toolCatalog = (await tool.execute({ action: 'connections.catalog' })).catalog;
  assert.deepEqual(uiCatalog.providers, toolCatalog.providers); assert.deepEqual(uiCatalog.defaultSelection, toolCatalog.defaultSelection);
  const uiCheck = (await send({ action: 'connections.check', target: 'text' })).value.check;
  const toolCheck = (await tool.execute({ action: 'connections.check', target: 'text' })).check;
  assert.equal(uiCheck.code, toolCheck.code); assert.equal(uiCheck.settingsRevision, toolCheck.settingsRevision);
  assert.equal(uiCheck.kind, 'registry');
  await assert.rejects(tool.execute({ action: 'settings.save', image: { clearKey: true } }), { code: 'user-action-required' });
  const cleared = await send({ action: 'settings.save', image: { clearKey: true }, userAction: true });
  assert.equal(cleared.value.settings.image.hasKey, false);
  assert.equal((await send({ action: 'connections.check', target: 'image' })).value.check.code, 'image-not-configured');
  for (const cleanup of cleanups.reverse()) await cleanup(); assert.equal(db.closed, 1); assert.equal(routes.size, 0); assert.equal(tools.size, 0);
});
