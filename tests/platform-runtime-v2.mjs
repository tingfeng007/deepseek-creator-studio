import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { randomUUID } from 'node:crypto';
import { createCanvas } from '@napi-rs/canvas';
import { unzipSync, strFromU8 } from 'fflate';
import * as studio from '../dist/v370/index.js';
import { DOMAIN, noteSchema, domainSpec, ENDPOINT } from '../dist/v370/store.js';
import { stageValue } from './writing-fixtures.mjs';
import { EDITORIAL_TEMPLATE, NATIVE_TEMPLATE, defaultVisualDesign } from '../dist/v370/visual.js';

// Whole-plugin integration: genuine installed DSH HTTP/authentication, Agent,
// session logs and JSON domains. The model and image provider are deterministic
// local fixtures; no user profile, secret or paid remote service is used.
const runtime = process.env.DSH_TEST_RUNTIME;
assert.ok(runtime);
const load = name => import(pathToFileURL(path.join(runtime, 'node_modules', '@deepseek-ai', name, 'lib', 'index.js')).href);
const names = ['cordis', 'dsh-host-webserver', 'dsh-client-connection', 'dsh-storage', 'dsh-storage-json', 'dsh-storage-domain', 'dsh-session', 'dsh-session-projection', 'dsh-agent', 'dsh-agent-loop', 'dsh-tools', 'dsh-system-prompt', 'dsh-llm', 'dsh-session-persistence-jsonl'];
const loaded = await Promise.all(names.map(load));
const modules = Object.fromEntries(names.map((name, index) => [name, loaded[index]]));
const app = new modules.cordis.Context();
const directory = await mkdtemp(path.join(tmpdir(), 'creator-platform-'));
const grants = new Map();
let plugin, imageCalls = 0, modelCalls = 0, directoryCalls = 0;
const sample = createCanvas(300, 400), brush = sample.getContext('2d');
brush.fillStyle = '#cddfe1'; brush.fillRect(0, 0, 300, 400); brush.fillStyle = '#52787d'; brush.fillRect(80, 70, 150, 170);
const imageBase64 = sample.toBuffer('image/png').toString('base64');
const nativeCanvas = createCanvas(768, 1024), nativeBrush = nativeCanvas.getContext('2d');
nativeBrush.fillStyle = '#101112'; nativeBrush.fillRect(0, 0, 768, 1024); nativeBrush.fillStyle = '#ffa348'; nativeBrush.fillRect(0, 0, 11, 19); nativeBrush.fillRect(757, 1005, 11, 19);
const nativeBytes = nativeCanvas.toBuffer('image/png');
class Model extends modules['dsh-llm'].LlmAdapter {
  providerInfo(provider) { return { id: provider, name: 'Isolated platform model' }; }
  async listModels(provider) { return [{ provider, id: 'deterministic', name: 'Deterministic fixture' }]; }
  async resolveModel(provider, model) { return { provider, id: model, name: model, context: { contextWindow: 100000 } }; }
  async *stream(options) {
    assert.equal(options.tools?.length ?? 0, 0);
    const prompt = JSON.parse(options.messages.findLast(message => message.role === 'user').content.find(block => block.type === 'text').text);
    modelCalls++;
    const value = stageValue(prompt);
    const text = JSON.stringify(value);
    yield { type: 'block-start', index: 0, blockType: 'text' };
    yield { type: 'text-delta', index: 0, text };
    yield { type: 'block-end', index: 0, block: { type: 'text', text } };
    yield { type: 'finish', reason: { kind: 'stop' } };
  }
}
try {
  await app.plugin(modules['dsh-host-webserver'].default, { host: '127.0.0.1', port: 0 });
  await app.plugin(modules['dsh-storage'].default);
  await app.plugin(modules['dsh-storage-json'], { root: path.join(directory, 'data') });
  await app.plugin(modules['dsh-storage-domain'], { backend: 'json' });
  await app.plugin(modules['dsh-session'].SessionStore);
  await app.plugin(modules['dsh-session-projection'].default);
  await app.plugin(modules['dsh-system-prompt'].default);
  await app.plugin(modules['dsh-llm'].default);
  await app.plugin(modules['dsh-tools'].default);
  await app.plugin(modules['dsh-agent'].default);
  await app.plugin(modules['dsh-session-persistence-jsonl'], { root: path.join(directory, 'sessions'), compression: 'none' });
  await app.plugin(modules['dsh-agent-loop'].default);
  app.provide('agentDefaultModel', { currentSelection: () => ({ provider: 'platform-test', model: 'deterministic' }) });
  app.llm.registerAdapter(['platform-test'], new Model());
  app.tools.setExecutor({ describe(definitions) { return { schemas: definitions.map(({ name, description, parameters }) => ({ name, description, parameters })) }; }, async execute(input) { assert.equal(input.calls.length, 0); return { results: [], additionalContexts: [], concluded: false }; } });
  app.provide('credentials', {
    async modifyRecord(key, mutate) { const next = await mutate(grants.get(key)); if (next !== undefined) grants.set(key, next); return grants.get(key); },
    async readRecord(key) { return grants.get(key); },
    async deleteRecord(key) { grants.delete(key); },
    async describeRecord(key) { const value = grants.get(key); return { configured: Boolean(value), kind: value?.kind }; },
  });
  await app.plugin(modules['dsh-client-connection'], {});
  await app.plugin({ inject: ['connection'], apply(ctx) {
    ctx.effect(() => ctx.connection.rpc.intercept('/api', () => true, async () => ({ ok: false, error: { code: 'gateway/not-found', message: 'Unknown endpoint', details: {} } })));
  } });
  const transport = app.get('connection'), server = app.get('webServer');
  const origin = server.getOrigin();
  server.register({ kind: 'exact', path: '/', handler(req, res) { if (transport.authorizeIndex(req, res)) { res.writeHead(200); res.end('test'); } } });
  server.register({ kind: 'exact', path: '/fixture/models', handler(req, res) {
    assert.equal(req.method, 'GET'); assert.equal(req.headers.authorization, 'Bearer isolated-test-key'); directoryCalls++;
    res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify({ data: [{ id: 'isolated-image' }] }));
  } });
  server.register({ kind: 'exact', path: '/fixture/images/generations', async handler(req, res) {
    assert.equal(req.method, 'POST'); assert.equal(req.headers.authorization, 'Bearer isolated-test-key');
    const chunks = []; for await (const chunk of req) chunks.push(chunk);
    const body = JSON.parse(Buffer.concat(chunks).toString()); assert.equal(body.n, 1); assert.equal(body.model, 'isolated-image');
    const native = body.prompt.includes('ART SYSTEM black-gold-native-v1');
    if (native) assert.equal(body.size, '1024x1536', 'exact frozen portrait request reaches provider');
    imageCalls++; res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify({ data: [{ b64_json: native ? nativeBytes.toString('base64') : imageBase64 }] }));
  } });
  const exchange = await fetch(transport.authenticatedUrl(origin + '/'), { redirect: 'manual', signal: AbortSignal.timeout(5000) });
  const cookie = exchange.headers.get('set-cookie')?.split(';', 1)[0]; assert.ok(cookie);
  const endpoint = origin + '/api/' + ENDPOINT;
  async function send(payload) {
    const rpcId = randomUUID();
    const response = await fetch(endpoint, { method: 'POST', signal: AbortSignal.timeout(10000), headers: { cookie, 'content-type': 'application/json' }, body: JSON.stringify({ type: 'client-request', rpcId, method: ENDPOINT, payload }) });
    assert.equal(response.status, 200, await response.clone().text());
    const envelope = await response.json(); assert.equal(envelope.rpcId, rpcId);
    assert.equal(envelope.result.ok, true, JSON.stringify(envelope.result)); return envelope.result.value;
  }
  async function settled(id) {
    for (let turn = 0; turn < 200; turn++) {
      const { run } = await send({ action: 'run.read', id });
      if (!['queued', 'running'].includes(run.status)) { assert.equal(run.status, 'completed', JSON.stringify(run)); return run; }
      await new Promise(resolve => setTimeout(resolve, 10));
    }
    assert.fail('run did not settle');
  }

  const oldDomain = await app.storageDomain.open({ name: DOMAIN, version: 1, layout: 'per-record', tables: { notes: { valueSchema: noteSchema } } });
  const legacy = { id: randomUUID(), platform: 'xiaohongshu', revision: 1, title: 'Existing V1 note', idea: '旧数据保留', body: '已有正文', topics: [], pages: [], status: 'idea', createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() };
  await oldDomain.table('notes').put(legacy.id, legacy); await oldDomain.close();
  const v2Domain = await app.storageDomain.open({ ...domainSpec, version: 2, compatibleVersions: [1] });
  assert.deepEqual(v2Domain.table('notes').get(legacy.id), legacy);
  const v2Legacy = { ...structuredClone(legacy), id: randomUUID(), title: 'Existing V2 note', titles: ['V2 alternative title'], status: 'ready' };
  await v2Domain.table('notes').put(v2Legacy.id, v2Legacy); await v2Domain.close();
  assert.equal(domainSpec.version, 6); assert.deepEqual(domainSpec.compatibleVersions, [1, 2, 3, 4, 5]);
  plugin = app.plugin(studio); await plugin;
  const initial = await send({ action: 'state' }); assert.ok(initial.notes.some(note => note.id === legacy.id)); assert.ok(initial.notes.some(note => note.id === v2Legacy.id));
  assert.deepEqual((await send({ action: 'read', id: legacy.id })).note, legacy);
  assert.deepEqual((await send({ action: 'read', id: v2Legacy.id })).note, v2Legacy);
  const { catalog } = await send({ action: 'connections.catalog' });
  assert.equal(catalog.providers[0].id, 'platform-test');
  const localCheck = await send({ action: 'connections.check', target: 'text' });
  assert.equal(localCheck.check.status, 'ready'); assert.equal(localCheck.check.kind, 'registry'); assert.equal(modelCalls, 0);
  const noKey = await send({ action: 'connections.check', target: 'image' });
  assert.equal(noKey.check.code, 'image-not-configured'); assert.equal(imageCalls, 0);
  const topicJob = await send({ action: 'run.start', stage: 'topics', brief: '图文创作入门' });
  const topics = await settled(topicJob.run.id); assert.equal(topics.result.topics.length, 1);
  const draftJob = await send({ action: 'run.start', stage: 'full', noteId: legacy.id, pageCount: 4 });
  const draft = await settled(draftJob.run.id); assert.equal(draft.result.pages.length, 4);
  assert.equal(draft.writing.calls, 4); assert.equal(draft.writing.repairCount, 0);
  assert.deepEqual(draft.writing.steps.map(step => step.key), ['plan', 'draft', 'package', 'review']);
  assert.equal(new Set(draft.writing.sessions.map(session => session.id)).size, 4);
  assert.ok(draft.writing.sessions.every(session => session.provider === 'platform-test' && session.model === 'deterministic'));
  const summary = (await send({ action: 'state' })).runs.find(run => run.id === draft.id);
  assert.deepEqual(Object.keys(summary.writing).sort(), ['calls', 'recipeId', 'repairCount', 'state', 'version']);
  assert.equal(summary.input, undefined); assert.equal(summary.result, undefined);
  assert.equal((await send({ action: 'read', id: legacy.id })).note.title, 'Existing V1 note', 'candidate must not overwrite saved note');
  let { note } = await send({ action: 'run.adopt', id: draft.id, revision: 1 });
  assert.equal(note.pages.length, 4); assert.equal(note.status, 'writing'); assert.equal(note.design.template, EDITORIAL_TEMPLATE, 'new full design follows platform visual contract');
  const localJob = await send({ action: 'run.start', stage: 'compose', noteId: note.id });
  const localRun = await settled(localJob.run.id);
  assert.equal(localRun.result.pages.length, 4);
  assert.ok(localRun.result.pages.every(page => page.assetId && !page.rawAssetId));
  assert.equal(imageCalls, 0, 'local composition works before configuring an image key');
  assert.ok((await send({ action: 'read', id: note.id })).note.pages.every(page => !page.assetId));
  ({ note } = await send({ action: 'run.adopt', id: localRun.id, revision: note.revision }));
  const localExportPath = origin + '/api/' + ENDPOINT.slice(0, ENDPOINT.lastIndexOf('/')) + '/export?id=' + note.id;
  const localExport = await fetch(localExportPath, { headers: { cookie }, signal: AbortSignal.timeout(10000) });
  assert.equal(localExport.status, 200);
  const localFiles = unzipSync(new Uint8Array(await localExport.arrayBuffer()));
  const localManifest = JSON.parse(strFromU8(localFiles['manifest.json']));
  assert.equal(Object.keys(localFiles).filter(name => name.endsWith('.png')).length, 4);
  assert.ok(localManifest.pages.every(page => page.mode === EDITORIAL_TEMPLATE && page.width === 1242 && page.height === 1656));
  const localPages = note.pages;
  ({ note } = await send({ action: 'update', id: note.id, revision: note.revision, patch: { pages: localPages.map((page, i) => i === 1 ? { ...page, copy: page.copy + '。' } : page) } }));
  assert.equal(note.pages[1].assetId, undefined);
  assert.equal(note.pages[0].assetId, localPages[0].assetId);
  assert.equal(imageCalls, 0);
  console.log('PASS black/gold local composition, explicit adoption, PNG/ZIP export and copy-edit invalidation with zero image requests');
  ({ note } = await send({ action: 'update', id: note.id, revision: note.revision, patch: { design: { template: 'editorial', style: 'legacy illustration', palette: ['#173C42', '#F5F1E8'] } } }));
  assert.ok(note.pages.every(page => !page.assetId && !page.rawAssetId), 'switching composition modes invalidates current images');
  await send({ action: 'settings.save', image: { baseUrl: origin + '/fixture', model: 'isolated-image', size: '1024x1536', quality: 'auto', apiKey: 'isolated-test-key' }, userAction: true });
  const imageCheck = await send({ action: 'connections.check', target: 'image' });
  assert.equal(imageCheck.check.status, 'ready'); assert.equal(directoryCalls, 1); assert.equal(imageCalls, 0, 'directory GET cannot generate a paid image');
  const prepared = await send({ action: 'run.start', stage: 'images', noteId: note.id });
  assert.equal(prepared.run.status, 'awaiting-confirm'); assert.equal(imageCalls, 0);
  assert.equal(prepared.run.input.snapshot.requests.length, 4);
  await send({ action: 'images.confirm', id: prepared.run.id, userAction: true });
  await send({ action: 'images.confirm', id: prepared.run.id, userAction: true });
  const images = await settled(prepared.run.id); assert.equal(imageCalls, 4); assert.equal(images.result.pages.length, 4);
  ({ note } = await send({ action: 'run.adopt', id: images.id, revision: note.revision }));
  assert.ok(note.pages.every(page => page.rawAssetId && page.assetId));
  const exportPath = origin + '/api/' + ENDPOINT.slice(0, ENDPOINT.lastIndexOf('/')) + '/export?id=' + note.id;
  const exported = await fetch(exportPath, { headers: { cookie }, signal: AbortSignal.timeout(10000) });
  assert.equal(exported.status, 200); assert.equal(exported.headers.get('content-type'), 'application/zip');
  const files = unzipSync(new Uint8Array(await exported.arrayBuffer()));
  assert.equal(Object.keys(files).filter(name => name.endsWith('.png')).length, 4);
  assert.ok(strFromU8(files['正文.txt']).includes('明确读者'));
  const oldRaw = note.pages[0].rawAssetId;
  ({ note } = await send({ action: 'update', id: note.id, revision: note.revision, patch: { pages: note.pages.map((page, index) => index === 0 ? { ...page, heading: '新封面标题' } : page) } }));
  assert.equal(note.pages[0].assetId, undefined); assert.equal(note.pages[0].rawAssetId, oldRaw);
  const compose = await send({ action: 'run.start', stage: 'compose', noteId: note.id, pageId: note.pages[0].id });
  await settled(compose.run.id);
  ({ note } = await send({ action: 'run.adopt', id: compose.run.id, revision: note.revision }));
  assert.equal(imageCalls, 4, 'editing typography must not submit another paid image');
  const history = await send({ action: 'versions.list', noteId: note.id }); assert.ok(history.versions.length >= 3);
  assert.equal(modelCalls, 5);
  assert.equal(app.agents.list().length, 0);
  console.log('PASS V1/V2 data -> domain V6 -> actual HTTP AI topics/full candidate -> adoption -> explicit frozen image confirmation -> classic PNG/ZIP -> edit/compose without another image call');
  let nativeNote = (await send({ action: 'create', title: '整页设计测试' })).note;
  assert.equal(nativeNote.design.template, EDITORIAL_TEMPLATE);
  nativeNote = (await send({ action: 'update', id: nativeNote.id, revision: nativeNote.revision, patch: { design: defaultVisualDesign(), pages: [{ id: 'native-cover', heading: '先核对原文', copy: '教学虚构。找到原文，再核对日期与条件。', imagePrompt: '文件证据关系' }] } })).note;
  await send({ action: 'settings.save', image: { size: '1536x1024' } });
  const nativePrepared = await send({ action: 'run.start', stage: 'images', noteId: nativeNote.id, pageId: 'native-cover' });
  assert.equal(nativePrepared.run.status, 'awaiting-confirm'); assert.equal(imageCalls, 4);
  assert.equal(nativePrepared.run.input.snapshot.requests[0].size, '1024x1536');
  assert.equal(nativePrepared.run.snapshot.settings.image.size, '1536x1024', 'saved settings and effective request remain distinct');
  await send({ action: 'images.confirm', id: nativePrepared.run.id, userAction: true });
  const nativeRun = await settled(nativePrepared.run.id); assert.equal(imageCalls, 5);
  nativeNote = (await send({ action: 'run.adopt', id: nativeRun.id, revision: nativeNote.revision })).note;
  const nativeExport = await fetch(exportPath.replace(note.id, nativeNote.id), { headers: { cookie }, signal: AbortSignal.timeout(10000) });
  assert.equal(nativeExport.status, 200);
  const nativeFiles = unzipSync(new Uint8Array(await nativeExport.arrayBuffer()));
  assert.deepEqual(Buffer.from(nativeFiles['01-cover.png']), nativeBytes);
  const nativeManifest = JSON.parse(strFromU8(nativeFiles['manifest.json'])); assert.equal(nativeManifest.width, 768); assert.equal(nativeManifest.height, 1024); assert.equal(nativeManifest.pages[0].mode, NATIVE_TEMPLATE);
  nativeNote = (await send({ action: 'update', id: nativeNote.id, revision: nativeNote.revision, patch: { pages: [{ ...nativeNote.pages[0], copy: '修改后的教学虚构文字。' }] } })).note;
  assert.equal(nativeNote.pages[0].rawAssetId, undefined); assert.equal(nativeNote.pages[0].assetId, undefined); assert.equal(imageCalls, 5);
  console.log('PASS native default -> frozen portrait UI confirmation -> exact complete PNG bytes -> real ZIP dimensions -> printed-copy invalidation without another paid request');
  await plugin.dispose(); plugin = undefined;
  const reopened = await app.storageDomain.open(domainSpec);
  assert.equal(reopened.table('notes').get(note.id).pages[0].heading, '新封面标题');
  assert.equal(reopened.table('assets').get(note.pages[0].assetId).width, 1242);
  await reopened.close();
  console.log('PASS domain assets/versions/runs persist, standard Agent sessions close, plugin teardown permits clean domain reopen');
} finally {
  if (plugin) await plugin.dispose();
  await app.fiber.dispose();
  assert.equal(path.dirname(directory), path.resolve(tmpdir())); assert.ok(path.basename(directory).startsWith('creator-platform-'));
  await rm(directory, { recursive: true, force: true });
}
