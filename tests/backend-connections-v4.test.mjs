import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { StudioService, domainSpec, DEFAULT_SETTINGS, settingsSchema, runSchema, inputHash, toolParameters } from '../src/store.js';
import { createMediaService, imageCredentialKey } from '../src/media.js';
import { createConnectionsService, checkImageDirectory } from '../src/connections.js';

const ui = { caller: 'ui', userAction: true };
const legacyKey = '@dsh-local/view-ddb4f4db-af94-4322-a17f-a5fa90ae9aa6/image-api';
const oldImage = { ...DEFAULT_SETTINGS.image, baseUrl: 'https://first.invalid/team/v1/' };
const newImage = { ...oldImage, baseUrl: 'https://second.invalid/team/v1' };
const settings = { revision: 7, text: { provider: '', model: '' }, image: oldImage };
const gate = () => { let resolve; const promise = new Promise(yes => { resolve = yes; }); return { promise, resolve }; };
function database(config = settings) {
  const tables = new Map(Object.keys(domainSpec.tables).map(name => [name, new Map()]));
  tables.get('settings').set('config', structuredClone(config));
  return { tables, table(name) { const values = tables.get(name); return { get: id => structuredClone(values.get(id)), entries: () => structuredClone(values).entries(), async put(id, value) { values.set(id, domainSpec.tables[name].valueSchema.parse(value)); } }; }, async close() {} };
}
function fixture({ seed = [], fetchImpl = async () => { assert.fail('unexpected network'); }, config = settings, deleteFails = false } = {}) {
  const records = new Map(seed), db = database(config), calls = [];
  const credentials = {
    async readRecord(key) { calls.push(['read', key]); return records.get(key); },
    async describeRecord(key) { const value = records.get(key); return { configured: !!value, kind: value?.kind }; },
    async modifyRecord(key, mutate) { const next = await mutate(records.get(key)); if (next !== undefined) records.set(key, next); return records.get(key); },
    async deleteRecord(key) { if (deleteFails) throw new Error('credential path secret-token'); records.delete(key); },
  };
  const media = createMediaService({ credentials }, { saveAsset: async () => {}, getAsset: async () => {}, fetchImpl });
  const service = new StudioService(db, { media });
  return { records, db, calls, credentials, media, service };
}

test('V4 settings normalize revision while historical frozen records retain exact hashes', async () => {
  assert.equal(domainSpec.version, 6); assert.deepEqual(domainSpec.compatibleVersions, [1, 2, 3, 4, 5]);
  const historicalSettings = { image: oldImage, text: { provider: '', model: '' } };
  assert.deepEqual(settingsSchema.parse(historicalSettings), historicalSettings);
  const historical = { id: randomUUID(), stage: 'images', status: 'awaiting-confirm', progress: 0, message: 'pending', input: {}, snapshot: { settings: historicalSettings }, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), inputHash: '' };
  historical.inputHash = inputHash({ snapshot: historical.snapshot, input: historical.input });
  assert.deepEqual(runSchema.parse(historical), historical);
  const { service, db } = fixture({ config: historicalSettings });
  db.tables.get('runs').set(historical.id, historical);
  await service.initialize();
  assert.deepEqual(db.tables.get('runs').get(historical.id), historical);
  assert.equal((await service.operate({ action: 'settings.read' })).settings.revision, 1);
  assert.deepEqual(db.tables.get('settings').get('config'), historicalSettings);
  await service.close();
});

test('legacy key binds once to full saved endpoint; endpoint switches cannot reuse secrets and clear survives restart', async () => {
  const f = fixture({ seed: [[legacyKey, { kind: 'api-key', key: 'legacy-secret' }]] });
  await f.service.initialize();
  assert.equal(f.records.has(legacyKey), false);
  assert.equal(await f.media.hasKey(oldImage), true);
  assert.equal(await f.media.hasKey({ ...oldImage, baseUrl: 'https://first.invalid/other/v1' }), false);
  assert.equal(await f.media.hasKey(newImage), false);
  assert.equal(imageCredentialKey(oldImage), imageCredentialKey({ ...oldImage, baseUrl: 'https://FIRST.invalid/team/v1' }));
  const switched = await f.service.operate({ action: 'settings.save', settingsRevision: 7, image: { baseUrl: newImage.baseUrl } });
  assert.equal(switched.settings.image.hasKey, false); assert.equal(switched.settings.revision, 8);
  await f.service.operate({ action: 'settings.save', settingsRevision: 8, image: { apiKey: 'second-secret' } }, ui);
  const back = await f.service.operate({ action: 'settings.save', image: { baseUrl: oldImage.baseUrl } });
  assert.equal(back.settings.image.hasKey, true);
  await f.service.operate({ action: 'settings.save', image: { apiKey: '' } }, ui);
  assert.equal(f.records.get(imageCredentialKey(oldImage)).key, 'legacy-secret');
  await f.service.operate({ action: 'settings.save', image: { clearKey: true } }, ui);
  await f.service.close();
  const next = new StudioService(f.db, { media: f.media }); await next.initialize();
  assert.equal((await next.operate({ action: 'settings.read' })).settings.image.hasKey, false);
  assert.equal(await f.media.hasKey(newImage), true);
  assert.equal(f.records.has(legacyKey), false);
  assert.ok(!JSON.stringify(await next.operate({ action: 'state' })).includes('secret'));
  await next.close();
});

test('failed legacy deletion blocks mutation; restart safely retains existing scoped key before deletion', async () => {
  const f = fixture({ seed: [[legacyKey, { kind: 'api-key', key: 'old-secret' }], [imageCredentialKey(oldImage), { kind: 'api-key', key: 'scoped-secret' }]], deleteFails: true });
  await assert.rejects(f.service.operate({ action: 'settings.save', image: { baseUrl: newImage.baseUrl } }), error => error.code === 'image-key-migration-failed' && !error.message.includes('secret-token'));
  assert.deepEqual(f.service.settings(), settings); assert.equal(f.records.get(imageCredentialKey(oldImage)).key, 'scoped-secret');
  f.credentials.deleteRecord = async key => { f.records.delete(key); };
  const restarted = new StudioService(f.db, { media: f.media }); await restarted.initialize();
  await restarted.operate({ action: 'settings.save', image: { clearKey: true } }, ui);
  assert.equal(f.records.has(legacyKey), false); assert.equal(await f.media.hasKey(oldImage), false);
  await restarted.close(); await f.service.close();
});

test('optimistic settings conflicts, key authority, ambiguous clear and header controls fail before mutation', async () => {
  const f = fixture(); await f.service.initialize();
  await assert.rejects(f.service.operate({ action: 'settings.save', settingsRevision: 6, image: { apiKey: 'key' } }, ui), { code: 'conflict' });
  await assert.rejects(f.service.operate({ action: 'settings.save', image: { clearKey: false } }), { code: 'user-action-required' });
  for (const image of [{ apiKey: 'new', clearKey: true }, { clearKey: true, baseUrl: newImage.baseUrl }, { apiKey: 'x\ny' }]) await assert.rejects(f.service.operate({ action: 'settings.save', image }, ui));
  assert.equal(f.records.size, 0); assert.equal(f.service.settings().revision, 7);
  assert.ok(!('clearKey' in toolParameters.properties.image.properties)); assert.ok(!('apiKey' in toolParameters.properties.image.properties));
  assert.ok(toolParameters.properties.action.enum.includes('connections.catalog'));
  const writes = await Promise.allSettled(['a', 'b'].map(model => f.service.operate({ action: 'settings.save', settingsRevision: 7, image: { model } })));
  assert.equal(writes.filter(value => value.status === 'fulfilled').length, 1); assert.equal(writes.find(value => value.status === 'rejected').reason.code, 'conflict');
  await f.service.close();
});

test('registered catalog is bounded public metadata; text readiness is local and honest', async () => {
  let resolutions = 0;
  const ctx = { llm: { listProviders: () => [{ id: 'registered', name: 'Display', secret: 'raw-secret' }], async listModels() { return Array.from({ length: 1001 }, (_, i) => ({ id: 'm' + i, name: 'Name' + i, rawConfig: 'raw-secret' })); }, async resolveModelInfo() { resolutions++; } }, agentDefaultModel: { currentSelection: () => ({ provider: 'registered', model: 'm0', other: 'raw-secret' }) } };
  const connections = createConnectionsService(ctx), catalog = await connections.catalog();
  assert.equal(catalog.providers[0].models.length, 300); assert.equal(catalog.truncated, true); assert.ok(!JSON.stringify(catalog).includes('raw-secret'));
  const ready = await connections.checkText(settings); assert.equal(ready.status, 'ready'); assert.equal(ready.kind, 'registry'); assert.match(ready.message, /No generation/); assert.equal(resolutions, 1);
  const absent = await connections.checkText({ ...settings, text: { provider: 'registered', model: 'manual' } }); assert.equal(absent.status, 'warning'); assert.equal(resolutions, 1);
  assert.equal((await connections.checkText({ ...settings, text: { provider: 'missing', model: 'm0' } })).status, 'error');
  ctx.llm.listProviders = () => Array.from({ length: 101 }, (_, i) => ({ id: 'p' + i, name: 'x'.repeat(400) })); ctx.llm.listModels = async () => [];
  const many = await connections.catalog(); assert.equal(many.providers.length, 100); assert.equal(many.providers[0].name.length, 300); assert.equal(many.truncated, true);
});

test('bounded catalogs retain actual saved/default routes and saved image model without inventing IDs', async () => {
  const ctx = { agentDefaultModel: { currentSelection: () => ({ provider: 'p100', model: 'm399' }) }, llm: { listProviders: () => Array.from({ length: 102 }, (_, i) => ({ id: 'p' + i, name: 'P' + i })), async listModels() { return Array.from({ length: 400 }, (_, i) => ({ id: 'm' + i, name: 'M' + i })); } } };
  const catalog = await createConnectionsService(ctx).catalog({ ...settings, text: { provider: 'p101', model: 'm398' } });
  assert.equal(catalog.providers.length, 100); assert.equal(catalog.providers.flatMap(provider => provider.models).length, 300);
  assert.ok(catalog.providers.find(provider => provider.id === 'p101').models.some(model => model.id === 'm398'));
  assert.ok(catalog.providers.find(provider => provider.id === 'p100').models.some(model => model.id === 'm399'));
  const check = await checkImageDirectory({ settings, apiKey: 'fixture-key', fetchImpl: async () => Response.json({ data: [...Array.from({ length: 210 }, (_, i) => ({ id: 'other' + i })), { id: oldImage.model }] }) });
  assert.equal(check.status, 'ready'); assert.equal(check.models.length, 200); assert.equal(check.models[0].id, oldImage.model); assert.equal(check.truncated, true);
});

test('image directory performs one GET, bounds/redacts data and never forwards bearer on redirects', async () => {
  const calls = [];
  const check = await checkImageDirectory({ settings, apiKey: 'secret-key', fetchImpl: async (url, init) => { calls.push([url, init]); return Response.json({ data: [{ id: oldImage.model, name: 'Bearer secret-key' }, { id: 'x'.repeat(400) }, { id: oldImage.model }] }); } });
  assert.equal(check.status, 'ready'); assert.equal(check.models.length, 2); assert.equal(check.models[1].id.length, 300); assert.ok(!JSON.stringify(check).includes('secret-key'));
  assert.equal(calls.length, 1); assert.equal(calls[0][0], 'https://first.invalid/team/v1/models'); assert.equal(calls[0][1].method, 'GET'); assert.equal(calls[0][1].redirect, 'manual'); assert.equal(calls[0][1].body, undefined);
  let redirected = 0;
  const redirect = await checkImageDirectory({ settings, apiKey: 'secret-key', fetchImpl: async () => { redirected++; return new Response('secret-key', { status: 302, headers: { location: 'https://attacker.invalid' } }); } });
  assert.equal(redirect.code, 'image-redirect-refused'); assert.equal(redirected, 1); assert.ok(!JSON.stringify(redirect).includes('attacker'));
  for (const httpStatus of [401, 403, 429, 500]) {
    let count = 0;
    const result = await checkImageDirectory({ settings, apiKey: 'secret-key', fetchImpl: async () => { count++; return new Response('provider error secret-key', { status: httpStatus }); } });
    assert.equal(result.status, 'error'); assert.equal(result.httpStatus, httpStatus); assert.equal(count, 1); assert.ok(!JSON.stringify(result).includes('secret-key'));
  }
});

test('image directory handles unsupported/empty/unlisted catalogs, oversize bodies, timeout and cancellation', async () => {
  for (const [body, code] of [[{ data: [] }, 'image-directory-empty'], [{ data: [{ id: 'manual' }] }, 'image-model-unlisted'], [{ models: [] }, 'image-directory-unsupported']]) {
    const result = await checkImageDirectory({ settings, apiKey: 'key', fetchImpl: async () => Response.json(body) }); assert.equal(result.status, 'warning'); assert.equal(result.code, code);
  }
  const large = await checkImageDirectory({ settings, apiKey: 'key', fetchImpl: async () => new Response('x'.repeat(1024 * 1024 + 1)) }); assert.equal(large.code, 'image-directory-too-large');
  const timed = await checkImageDirectory({ settings, apiKey: 'key', timeoutMs: 5, fetchImpl: async () => new Promise(() => {}) }); assert.equal(timed.code, 'image-check-timeout');
  const controller = new AbortController(), entered = gate();
  const cancelled = checkImageDirectory({ settings, apiKey: 'key', signal: controller.signal, fetchImpl: async () => { entered.resolve(); return new Promise(() => {}); } });
  await entered.promise; controller.abort(); assert.equal((await cancelled).code, 'check-aborted');
  assert.equal((await checkImageDirectory({ settings, fetchImpl: async () => assert.fail('no key') })).code, 'image-not-configured');
});

test('directory cleanup never waits for a stalled cancel; unsupported HTTP statuses remain manual-entry warnings', async () => {
  for (const status of [404, 405, 501]) {
    const response = new Response(new ReadableStream({ cancel() { return new Promise(() => {}); } }), { status });
    const check = await checkImageDirectory({ settings, apiKey: 'key', fetchImpl: async () => response, timeoutMs: 20 });
    assert.equal(check.code, 'image-directory-unsupported'); assert.equal(check.status, 'warning');
  }
  const oversized = new Response(new ReadableStream({ start(controller) { controller.enqueue(new Uint8Array(1024 * 1024 + 1)); }, cancel() { return new Promise(() => {}); } }));
  assert.equal((await checkImageDirectory({ settings, apiKey: 'key', fetchImpl: async () => oversized, timeoutMs: 20 })).code, 'image-directory-too-large');
  const catalog = await createConnectionsService({ llm: { listProviders: () => [{ id: 'bad', name: 'Bad' }, { id: 'good', name: 'Good' }], async listModels(id) { if (id === 'bad') throw new Error('private config'); return [{ id: 'model', name: 'Model' }]; } } }).catalog();
  assert.equal(catalog.truncated, true); assert.deepEqual(catalog.providers[0].models, []); assert.equal(catalog.providers[1].models[0].id, 'model');
});

test('malformed legacy credentials cannot be rebound or cleared ambiguously', async () => {
  for (const record of [{ kind: 'grant', payload: 'secret' }, { kind: 'api-key', key: '' }, { kind: 'api-key', key: 'x\ny' }]) {
    const f = fixture({ seed: [[legacyKey, record]] });
    await assert.rejects(f.service.operate({ action: 'settings.save', image: { clearKey: true } }, ui), { code: 'image-key-migration-failed' });
    assert.equal(f.records.has(legacyKey), true); assert.equal(f.records.size, 1); assert.deepEqual(f.service.settings(), settings); await f.service.close();
  }
});

test('image checks leave global lock available; saved revision marks stale results and unload aborts pending I/O', async () => {
  const entered = gate(), finish = gate();
  const f = fixture({ seed: [[imageCredentialKey(oldImage), { kind: 'api-key', key: 'fixture-key' }]], fetchImpl: async () => { entered.resolve(); return finish.promise; } });
  const pending = f.service.operate({ action: 'connections.check', target: 'image' }); await entered.promise;
  const note = await f.service.operate({ action: 'create', title: 'while checking' }); assert.equal(note.note.title, 'while checking');
  const saved = await f.service.operate({ action: 'settings.save', settingsRevision: 7, image: { model: 'new' } }); assert.equal(saved.settings.revision, 8);
  finish.resolve(Response.json({ data: [{ id: oldImage.model }] }));
  assert.equal((await pending).check.settingsRevision, 7);
  const enteredAgain = gate();
  const media = createMediaService({ credentials: f.credentials }, { fetchImpl: async () => { enteredAgain.resolve(); return new Promise(() => {}); } });
  const second = new StudioService(f.db, { media });
  const aborted = second.operate({ action: 'connections.check', target: 'image' }); await enteredAgain.promise;
  await second.close(); assert.equal((await aborted).check.code, 'check-aborted'); await f.service.close();
});
