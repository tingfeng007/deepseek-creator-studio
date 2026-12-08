import test from 'node:test';
import assert from 'node:assert/strict';
import { StudioService, domainSpec, CHANNEL, ENDPOINT, PACKAGE } from '../src/store.js';
import { createStudioModel } from '../src/model.js';
import { apply } from '../src/index.js';
import { dictionaries } from '../src/locales.js';
import { readFile } from 'node:fs/promises';

// Isolated backend double: committed records survive handle recreation. No profile or user data is accessed.
function backend() {
  const tables = new Map(Object.keys(domainSpec.tables).map(name => [name, new Map()]));
  let rejectWrite = false;
  let closeCount = 0;
  const open = () => ({
    table(name) {
      assert.ok(Object.hasOwn(domainSpec.tables, name), `Unexpected table: ${name}`);
      const committed = tables.get(name);
      const schema = domainSpec.tables[name].valueSchema;
      return {
        entries: () => committed.entries(),
        get: id => committed.get(id),
        async put(id, value) { if (rejectWrite) throw new Error('Disk unavailable'); committed.set(id, structuredClone(schema.parse(value))); },
        async delete(id) { if (rejectWrite) throw new Error('Disk unavailable'); return committed.delete(id); },
      };
    },
    async close() { closeCount++; },
  });
  return { open, committed: tables.get('notes'), tables, setFailure: value => { rejectWrite = value; }, get closeCount() { return closeCount; } };
}
const deferred = () => { let resolve, reject; const promise = new Promise((yes, no) => { resolve = yes; reject = no; }); return { promise, resolve, reject }; };
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
async function settle(check) { for (let i = 0; i < 40; i++) { if (check()) return; await wait(5); } assert.ok(check(), 'condition settled'); }

test('blank start, local persistence boundary, complete editorial round trip and platform dimension', async () => {
  const db = backend();
  let service = new StudioService(db.open());
  assert.deepEqual(await service.operate({ action: 'list' }), { notes: [], total: 0, nextOffset: null });
  let { note } = await service.operate({ action: 'create' });
  assert.equal(note.platform, 'xiaohongshu');
  assert.equal(note.title, ''); assert.equal(note.body, ''); assert.equal(note.idea, '');
  assert.deepEqual(note.pages, []); assert.deepEqual(note.topics, []); assert.equal(note.status, 'idea');
  const patch = { title: '空白开始的一篇笔记', body: '第一段\n第二段', idea: '选题切入点', topics: ['创作', '日常'], pages: [{ id: 'cover', heading: '封面标题', copy: '封面文字' }, { id: 'p2', heading: '第二页', copy: '第二页配图文案' }], status: 'writing' };
  ({ note } = await service.operate({ action: 'update', id: note.id, revision: note.revision, patch }));
  for (const status of ['ready', 'published', 'idea']) ({ note } = await service.operate({ action: 'update', id: note.id, revision: note.revision, patch: { status } }));
  await service.close();
  service = new StudioService(db.open());
  const reopened = (await service.operate({ action: 'read', id: note.id })).note;
  assert.deepEqual(reopened, note);
  assert.equal(reopened.body, patch.body); assert.deepEqual(reopened.pages, patch.pages); assert.deepEqual(reopened.topics, patch.topics);
  const list = await service.operate({ action: 'list' });
  assert.equal(list.notes[0].id, note.id); assert.equal(list.notes[0].body, undefined);
  await service.close(); assert.equal(db.closeCount, 2);
});

test('concurrent updates are serialized and stale revisions cannot overwrite content', async () => {
  const db = backend(), service = new StudioService(db.open());
  const { note } = await service.operate({ action: 'create' });
  const results = await Promise.allSettled(['A', 'B'].map(title => service.operate({ action: 'update', id: note.id, revision: 1, patch: { title } })));
  assert.equal(results.filter(result => result.status === 'fulfilled').length, 1);
  assert.equal(results.find(result => result.status === 'rejected').reason.code, 'conflict');
  assert.equal((await service.operate({ action: 'read', id: note.id })).note.title, 'A');
  await service.close();
});

test('storage failures never become saved state; unrequested fields and operations are refused', async () => {
  const db = backend(), service = new StudioService(db.open());
  const { note } = await service.operate({ action: 'create' });
  db.setFailure(true);
  await assert.rejects(service.operate({ action: 'update', id: note.id, revision: 1, patch: { body: 'unsaved' } }), /Disk unavailable/);
  assert.equal((await service.operate({ action: 'read', id: note.id })).note.body, '');
  for (const request of [
    { action: 'delete' },
    { action: 'update', id: note.id, revision: 1, patch: { platform: 'other' } },
    { action: 'update', id: note.id, revision: 1, patch: { status: 'uploading' } },
    { action: 'create', path: 'elsewhere' },
  ]) await assert.rejects(service.operate(request), error => error.code === 'invalid-input');
  db.setFailure(false);
  await assert.rejects(service.operate({ action: 'update', id: note.id, revision: 1, patch: { pages: [{ id: 'same', heading: '', copy: '' }, { id: 'same', heading: '', copy: '' }] } }), error => error.code === 'invalid-input');
  await service.close();
});

test('list pagination has bounded summaries and a reliable next offset', async () => {
  const service = new StudioService(backend().open());
  for (let i = 0; i < 5; i++) await service.operate({ action: 'create', title: String(i) });
  const first = await service.operate({ action: 'list', limit: 3 });
  const second = await service.operate({ action: 'list', limit: 3, offset: first.nextOffset });
  assert.equal(first.total, 5); assert.equal(first.notes.length, 3); assert.equal(second.notes.length, 2); assert.equal(second.nextOffset, null);
  assert.equal(new Set([...first.notes, ...second.notes].map(note => note.id)).size, 5);
  await service.close();
});

test('autosave coalesces edits and preserves edits made while a save is in flight', async () => {
  const service = new StudioService(backend().open());
  const gate = deferred(); let block = true; let updates = 0;
  const model = createStudioModel(async request => {
    if (request.action === 'update') { updates++; if (block) { block = false; await gate.promise; } }
    return service.operate(request);
  }, 10);
  const { id } = await model.create();
  model.change(id, { title: 'first' });
  const saving = model.save(id);
  model.change(id, { title: 'second', body: 'latest text', pages: [{ id: 'cover', heading: '', copy: 'saved page' }] });
  gate.resolve(); await saving;
  await settle(() => !model.hasUnsaved());
  assert.equal(updates, 2);
  const { note } = await service.operate({ action: 'read', id });
  assert.equal(note.title, 'second'); assert.equal(note.body, 'latest text'); assert.equal(note.pages[0].copy, 'saved page');
  assert.equal(model.getSnapshot().drafts[id].note.revision, 3);
  model.dispose(); await service.close();
});

test('conflicts preserve the draft until explicit reload, and failed saves can be retried', async () => {
  const db = backend(), service = new StudioService(db.open());
  const model = createStudioModel(request => service.operate(request), 100000);
  const { id } = await model.create();
  await service.operate({ action: 'update', id, revision: 1, patch: { title: 'other window' } });
  model.change(id, { title: 'local draft' }); await model.save(id);
  assert.equal(model.getSnapshot().drafts[id].error.code, 'conflict');
  assert.equal(model.getSnapshot().drafts[id].note.title, 'local draft'); assert.equal(model.hasUnsaved(), true);
  await model.reload(id);
  assert.equal(model.getSnapshot().drafts[id].note.title, 'other window'); assert.equal(model.hasUnsaved(), false);
  db.setFailure(true); model.change(id, { body: 'retry me' }); await model.save(id);
  assert.equal(model.hasUnsaved(), true); assert.ok(model.getSnapshot().drafts[id].error);
  db.setFailure(false); await model.save(id);
  assert.equal(model.hasUnsaved(), false); assert.equal((await service.operate({ action: 'read', id })).note.body, 'retry me');
  model.dispose(); await service.close();
});

test('model survives page selection changes and refresh includes every summary page', async () => {
  const service = new StudioService(backend().open());
  for (let i = 0; i < 201; i++) await service.operate({ action: 'create', title: String(i) });
  const model = createStudioModel(request => service.operate(request), 100000);
  await model.refresh(); assert.equal(model.getSnapshot().notes.length, 201);
  const { id } = await model.create(); model.change(id, { title: 'navigation draft' });
  model.select(null); await settle(() => !model.hasUnsaved()); model.select(id);
  await settle(() => model.getSnapshot().drafts[id]?.note.title === 'navigation draft');
  model.dispose(); await service.close();
});

test('exact HTTP route coexists with the occupied RPC dispatcher and shares data with the agent tool', async () => {
  const db = backend(), cleanups = [];
  let route, tool, routeRemoved = 0, toolRemoved = 0;
  const secrets = new Map();
  const credentials = {
    readRecord: async key => secrets.get(key) ?? null,
    describeRecord: async key => (secrets.has(key) ? { configured: true, kind: secrets.get(key).kind } : { configured: false }),
    modifyRecord: async (key, fn) => { const next = await fn(secrets.get(key) ?? null); if (next == null) secrets.delete(key); else secrets.set(key, next); return next; },
    deleteRecord: async key => secrets.delete(key),
  };
  const ctx = {
    fiber: { uid: 1 }, effect(factory) { cleanups.push(factory()); },
    credentials,
    storageDomain: { async open(spec) { assert.equal(spec.name, domainSpec.name); return db.open(); } },
    connection: {
      rpc: { intercept() { throw new Error('shared RPC channel already occupied'); }, handle() { throw new Error('Do not register a separate RPC channel'); } },
      fetch: { register(value) { route = value; return async () => { routeRemoved++; }; } },
    },
    tools: { register(definition) { tool = definition; return () => { toolRemoved++; }; } },
  };
  await apply(ctx);
  assert.equal(route.path, CHANNEL + '/' + ENDPOINT);
  assert.deepEqual(route.methods, ['POST']);
  const send = async payload => {
    const response = await route.fetch(new Request('http://localhost' + route.path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ type: 'client-request', rpcId: 'test', method: ENDPOINT, payload }) }));
    assert.equal(response.status, 200);
    const envelope = await response.json();
    assert.equal(envelope.rpcId, 'test');
    return envelope.result;
  };
  const created = await send({ action: 'create' });
  assert.equal(created.ok, true);
  assert.equal((await tool.execute({ action: 'read', id: created.value.note.id })).note.id, created.value.note.id);
  await send({ action: 'update', id: created.value.note.id, revision: 1, patch: { title: 'UI edit', status: 'ready' } });
  assert.equal((await tool.execute({ action: 'read', id: created.value.note.id })).note.title, 'UI edit');
  const malformed = await route.fetch(new Request('http://localhost' + route.path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{' }));
  assert.equal(malformed.status, 400);
  const invalid = await send({ action: 'delete' });
  assert.equal(invalid.error.code, 'invalid-input');
  for (const cleanup of cleanups.reverse()) await cleanup();
  assert.equal(routeRemoved, 3); assert.equal(toolRemoved, 2); assert.equal(db.closeCount, 1);
});

test('locale keys match and distributable references only its own built entry points', async () => {
  assert.deepEqual(Object.keys(dictionaries.zh).sort(), Object.keys(dictionaries.en).sort());
  const manifest = JSON.parse(await readFile(new URL('../package.json', import.meta.url)));
  const patch = JSON.parse(await readFile(new URL('../cordis.patch.yml', import.meta.url)));
  assert.equal(manifest.name, PACKAGE); assert.equal(patch[0].insert[0].name, PACKAGE);
  assert.ok(patch[0].insert[0].id.startsWith(PACKAGE + ':'));
  for (const target of Object.values(manifest.exports).filter(target => !target.includes('*'))) await readFile(new URL('../' + target, import.meta.url));
  const client = await readFile(new URL('../dist/client.js', import.meta.url), 'utf8');
  assert.ok(client.includes('window.__ModuleLoader__.load(')); assert.ok(client.includes(PACKAGE));
  assert.equal(/require\(['"]@deepseek-ai\//.test(client), false);
  assert.equal(client.includes('__STUDIO_CSS__'), false);
});
