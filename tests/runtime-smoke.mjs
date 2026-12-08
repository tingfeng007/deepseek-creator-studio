import assert from 'node:assert/strict';
import { mkdtemp, rm, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { randomUUID } from 'node:crypto';
import * as studio from '../dist/http.js';
import { CHANNEL, ENDPOINT, DOMAIN } from '../dist/store.js';

// Uses installed DSH modules through Electron's Node mode. All HTTP listeners,
// credentials and persisted content belong to this temporary test application.
const runtime = process.env.DSH_TEST_RUNTIME;
assert.ok(runtime);
const load = name => import(pathToFileURL(path.join(runtime, 'node_modules', '@deepseek-ai', name, 'lib', 'index.js')).href);
const [{ Context }, { default: WebServer }, { default: Storage }, json, domain, connection] = await Promise.all([
  load('cordis'), load('dsh-host-webserver'), load('dsh-storage'), load('dsh-storage-json'), load('dsh-storage-domain'), load('dsh-client-connection'),
]);
const directory = await mkdtemp(path.join(tmpdir(), 'creator-runtime-'));
const app = new Context();
const tools = new Map();
let plugin;
try {
  await app.plugin(WebServer, { host: '127.0.0.1', port: 0 });
  await app.plugin(Storage);
  await app.plugin(json, { root: directory });
  await app.plugin(domain, { backend: 'json' });
  app.provide('tools', { register(tool) { tools.set(tool.name, tool); return () => tools.delete(tool.name); } });
  let grant;
  app.provide('credentials', { async modifyRecord(_key, mutate) { const next = await mutate(grant); if (next !== undefined) grant = next; return grant; } });
  await app.plugin(connection, {});
  // Occupy the same sole /api interceptor as DSH's generated API gateway.
  await app.plugin({ inject: ['connection'], apply(ctx) {
    ctx.effect(() => ctx.connection.rpc.intercept('/api', () => true, async () => ({ ok: false, error: { code: 'gateway/not-found', message: 'Unknown endpoint', details: {} } })));
  } });
  const transport = app.get('connection');
  const server = app.get('webServer');
  const origin = server.getOrigin();
  server.register({ kind: 'exact', path: '/', handler(request, response) { if (transport.authorizeIndex(request, response)) { response.writeHead(200); response.end('test'); } } });
  const exchange = await fetch(transport.authenticatedUrl(origin + '/'), { redirect: 'manual', signal: AbortSignal.timeout(5000) });
  assert.equal(exchange.status, 303);
  const cookie = exchange.headers.get('set-cookie')?.split(';', 1)[0];
  assert.ok(cookie);
  const url = origin + CHANNEL + '/' + ENDPOINT;
  const send = async (payload, authenticated = true) => {
    const rpcId = randomUUID();
    const response = await fetch(url, { method: 'POST', signal: AbortSignal.timeout(5000), headers: { 'content-type': 'application/json', ...(authenticated ? { cookie } : {}) }, body: JSON.stringify({ type: 'client-request', rpcId, method: ENDPOINT, payload }) });
    if (!authenticated) return response;
    assert.equal(response.status, 200, await response.clone().text());
    const envelope = await response.json();
    assert.equal(envelope.rpcId, rpcId);
    return envelope.result;
  };
  plugin = app.plugin(studio);
  await plugin;
  assert.equal((await send({ action: 'list' })).value.total, 0);
  assert.equal((await send({ action: 'list' }, false)).status, 401);
  const created = await send({ action: 'create', title: 'HTTP smoke topic' });
  assert.equal(created.ok, true);
  const id = created.value.note.id;
  const updated = await send({ action: 'update', id, revision: 1, patch: { idea: 'Saved over real HTTP', title: 'Verified note', body: 'Body saved', status: 'writing' } });
  assert.equal(updated.ok, true);
  const tool = [...tools.values()][0];
  assert.ok(tool);
  assert.equal((await tool.execute({ action: 'read', id })).note.body, 'Body saved');
  const conflict = await send({ action: 'update', id, revision: 1, patch: { title: 'stale' } });
  assert.equal(conflict.error.code, 'conflict');
  const disk = JSON.parse(await readFile(path.join(directory, DOMAIN, 'notes', id + '.json'), 'utf8'));
  assert.equal(disk.record.idea, 'Saved over real HTTP');
  console.log('PASS: real DSH authentication, occupied gateway, HTTP list/create/save, tool parity, conflicts and durable JSON');
  await plugin.dispose(); plugin = undefined;
  assert.equal(tools.size, 0);
  assert.equal((await send({ action: 'list' })).error.code, 'gateway/not-found');
  plugin = app.plugin({ ...studio });
  await plugin;
  const restored = await send({ action: 'read', id });
  assert.equal(restored.value.note.title, 'Verified note');
  assert.equal(restored.value.note.body, 'Body saved');
  console.log('PASS: unload removes only plugin route and tool; reload reads saved note from disk');
} finally {
  if (plugin) await plugin.dispose();
  await app.fiber.dispose();
  assert.equal(path.dirname(directory), path.resolve(tmpdir()));
  assert.ok(path.basename(directory).startsWith('creator-runtime-'));
  await rm(directory, { recursive: true, force: true });
}
