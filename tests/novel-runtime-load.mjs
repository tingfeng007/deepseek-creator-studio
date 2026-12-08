import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import * as studio from '../dist/v370/index.js';
import { ENDPOINT } from '../dist/v370/store.js';
import { novelDomainSpec } from '../dist/v370/novel.js';

// Run with the installed DSH Electron in Node mode and DSH_TEST_RUNTIME set.
const runtime = process.env.DSH_TEST_RUNTIME;
assert.ok(runtime, 'Set DSH_TEST_RUNTIME to the installed DSH directory.');
const load = name => import(pathToFileURL(path.join(runtime, 'node_modules', '@deepseek-ai', name, 'lib', 'index.js')).href);
const [{ Context }, { default: WebServer }, { default: Storage }, json, domain, connection] = await Promise.all([
  load('cordis'), load('dsh-host-webserver'), load('dsh-storage'), load('dsh-storage-json'), load('dsh-storage-domain'), load('dsh-client-connection'),
]);
const temp = path.resolve(tmpdir());
const directory = await mkdtemp(path.join(temp, 'studio-long-load-'));
const app = new Context();
let plugin;
try {
  await app.plugin(WebServer, { host: '127.0.0.1', port: 0 });
  await app.plugin(Storage);
  await app.plugin(json, { root: directory });
  await app.plugin(domain, { backend: 'json' });
  app.provide('tools', { register() { return () => {}; } });
  let grant;
  app.provide('credentials', { async modifyRecord(_key, change) { const next = await change(grant); if (next !== undefined) grant = next; return grant; } });
  for (const name of ['agents', 'agentDefaultModel', 'llm', 'systemPrompt', 'sessionPersistence']) app.provide(name, {});
  await app.plugin(connection, {});
  const transport = app.get('connection');
  const server = app.get('webServer');
  const origin = server.getOrigin();
  server.register({ kind: 'exact', path: '/', handler(request, response) {
    if (transport.authorizeIndex(request, response)) { response.writeHead(200); response.end('test'); }
  } });
  const authenticated = await fetch(transport.authenticatedUrl(origin + '/'), { redirect: 'manual' });
  assert.equal(authenticated.status, 303);
  const cookie = authenticated.headers.get('set-cookie').split(';', 1)[0];
  async function send(payload) {
    const rpcId = randomUUID();
    const response = await fetch(origin + '/api/' + ENDPOINT, {
      method: 'POST', signal: AbortSignal.timeout(60000), headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify({ type: 'client-request', rpcId, method: ENDPOINT, payload }),
    });
    assert.equal(response.status, 200);
    const envelope = await response.json();
    assert.equal(envelope.rpcId, rpcId);
    assert.equal(envelope.result.ok, true, JSON.stringify(envelope.result.error));
    return envelope.result.value;
  }
  plugin = app.plugin(studio);
  await plugin;
  const brief = { title: '长稿测试', premise: '人物从陌生港城出发。', genre: '冒险', voice: '克制', canon: '', pov: 'third-limited', language: 'zh', chapterCount: 12, target: 2200 };
  const base = '过了桥再往西走，市集上的几家铺子逐渐醒来。有人把木门挪到路口，有人收拾起门口的杂物。'.repeat(56);
  const manuscript = [brief.title];
  for (let volume = 1; volume <= 6; volume++) {
    manuscript.push(`第${volume}卷`);
    for (let chapter = 1; chapter <= 90; chapter++) {
      const number = (volume - 1) * 90 + chapter;
      manuscript.push(`第${number}章`, base + number);
    }
  }
  const start = performance.now();
  const { book } = await send({ action: 'novel.import', brief, manuscript: manuscript.join('\n\n') });
  const importMs = Math.round(performance.now() - start);
  assert.equal(book.chapters.length, 540);
  assert.equal(book.volumes.length, 6);
  const { books } = await send({ action: 'novel.list' });
  assert.ok(books[0].units > 1000000);
  const baseDir = path.join(directory, novelDomainSpec.name);
  const manifestPath = path.join(baseDir, 'books', book.id + '.json');
  const { record } = JSON.parse(await readFile(manifestPath, 'utf8'));
  assert.ok(record.chapters.every(ref => ref.recordId && !Object.hasOwn(ref, 'body')));
  const lastChapter = book.chapters.at(-1).id;
  const update = await send({ action: 'novel.update', id: book.id, revision: book.revision, patch: { kind: 'chapter', chapterId: lastChapter, patch: { body: base + '终章修改。' } } });
  assert.ok(update.chapter.body.endsWith('终章修改。'));
  await plugin.dispose();
  plugin = app.plugin(studio);
  await plugin;
  const reopened = await send({ action: 'novel.read', id: book.id, chapterId: lastChapter });
  assert.equal(reopened.chapter.body, update.chapter.body);
  assert.equal(reopened.book.chapters.length, 540);
  assert.equal((await readdir(path.join(baseDir, 'chapters'))).filter(name => name.endsWith('.json')).length, 540);
  const { content } = await send({ action: 'novel.export', id: book.id, format: 'txt' });
  assert.ok(content.endsWith('终章修改。'));
  assert.equal(content.match(/第\d+章/g).length, 540);
  const manifestBytes = (await readFile(manifestPath)).length;
  const exportBytes = Buffer.byteLength(content);
  assert.ok(manifestBytes < exportBytes / 10);
  console.log(JSON.stringify({ nativeRPC: true, volumes: 6, chapters: 540, units: books[0].units, importMs, exportBytes, manifestBytes }));
} finally {
  if (plugin) await plugin.dispose();
  await app.fiber.dispose();
  assert.equal(path.dirname(directory), temp);
  assert.ok(path.basename(directory).startsWith('studio-long-load-'));
  await rm(directory, { recursive: true, force: true });
}
