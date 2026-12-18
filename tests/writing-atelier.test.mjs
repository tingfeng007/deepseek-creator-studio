import { editComposer, deskAccounts } from '../src/studio-desk.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { StudioService, domainSpec } from '../src/store.js';
import { novelDomainSpec } from '../src/novel.js';
import { createStudioModel, buildWorkspaceBackup, parseWorkspaceBackup } from '../src/model.js';
import { shelfItems, findClippings, proseSignals, publicationTotals } from '../src/atelier.js';

function memory(spec) {
  const tables = new Map(Object.keys(spec.tables).map((name) => [name, new Map()]));
  return {
    table(name) {
      const table = tables.get(name);
      return {
        get: (id) => structuredClone(table.get(id)),
        entries: () => structuredClone(table).entries(),
        put: async (id, v) => table.set(id, spec.tables[name].valueSchema.parse(v)),
        delete: async (id) => table.delete(id),
      };
    },
    async close() {},
  };
}
function studio(t, ai) {
  const host = new StudioService(memory(domainSpec), { ai, openNovelDomain: async () => memory(novelDomainSpec) });
  const call = ({ userAction, ...input }) => host.operate(input, { caller: 'ui', userAction });
  const model = createStudioModel(call);
  t.after(async () => {
    model.dispose();
    await host.close();
  });
  return { host, model, call };
}
const brief = {
  title: '夏日来信',
  genre: '家庭',
  premise: '一封寄错的信',
  voice: '自然',
  pov: 'first',
  language: 'zh',
  chapterCount: 12,
  target: 600,
  canon: '',
};

test('portable drafts retain long requirements, source, account identity and WeChat metrics without secrets', () => {
  const metrics = { views: 0, shares: 2, openRate: 3.14, readThroughRate: 0, wowCount: 5, highlights: 3 };
  const data = buildWorkspaceBackup(
    [
      {
        title: '标题',
        platform: 'wechat',
        accountId: 'old',
        sourceUrl: 'https://example.org',
        idea: '春'.repeat(50000),
        metrics,
        metricsHistory: [metrics],
      },
    ],
    [{ id: 'old', name: '作者', wechatAppSecret: 'omit-me', voiceDna: { summary: 'ok', secret: 'omit-me' } }],
  );
  assert.ok(!JSON.stringify(data).includes('omit-me'));
  const parsed = parseWorkspaceBackup(JSON.stringify(data)).backup;
  assert.equal(parsed.notes[0].accountRef, parsed.accounts[0].ref);
  assert.equal(parsed.notes[0].sourceUrl, 'https://example.org');
  assert.equal(parsed.notes[0].idea.length, 50000);
  assert.deepEqual(parsed.notes[0].metrics, metrics);
  assert.deepEqual(parsed.notes[0].metricsHistory, [metrics]);
  assert.ok(parseWorkspaceBackup({ ...data, version: '1.0' }).ok);
  assert.equal(parseWorkspaceBackup({ ...data, version: '9.0' }).ok, false);
});

test('real store writes snapshot once per recording and restores new account bindings', async (t) => {
  const { call, model } = studio(t);
  const { account } = await call({ action: 'account.save', account: { name: '茶话', platform: 'wechat' } });
  const { note } = await call({ action: 'create', platform: 'wechat', title: '故事', accountId: account.id });
  const one = await model.recordMetrics(note, { views: 0, openRate: 2, recordedAt: '2026-12-01' });
  const two = await model.recordMetrics(one, { views: 10, openRate: 12, recordedAt: '2026-12-02' });
  assert.deepEqual(two.metricsHistory, [one.metrics]);
  await assert.rejects(model.recordMetrics(one, { views: 9 }), /changed/);
  await call({
    action: 'update',
    id: two.id,
    revision: two.revision,
    patch: { metrics: two.metrics, sourceUrl: 'https://example.org' },
  });
  await model.refresh();
  const backup = parseWorkspaceBackup(await model.exportWorkspaceData()).backup;
  const next = studio(t);
  const result = await next.model.importWorkspaceData(backup);
  assert.deepEqual(result.failures, []);
  assert.equal(result.notes, 1);
  const saved = await next.model.inspectNote(next.model.getSnapshot().notes[0].id);
  assert.equal(saved.accountId, next.model.getSnapshot().accounts[0].id);
  assert.notEqual(saved.accountId, account.id);
  assert.equal(saved.sourceUrl, 'https://example.org');
  assert.deepEqual(saved.metricsHistory, [one.metrics]);
});

test('novel backup restores multi-batch chapters and rejects rearranged references before publishing', async (t) => {
  const { call, model } = studio(t);
  const manuscript = Array.from(
    { length: 11 },
    (_, i) => '第' + (i + 1) + '章 雨天' + i + '\n\n今天是第' + (i + 1) + '天。',
  ).join('\n\n');
  const { book } = await call({ action: 'novel.import', brief, manuscript });
  assert.equal(book.chapters.length, 11);
  const data = parseWorkspaceBackup(JSON.stringify(await model.exportWorkspaceData())).backup;
  assert.equal(data.novels[0].rows.length, 11);
  const restored = await model.importWorkspaceData(data);
  assert.deepEqual(restored.failures, []);
  assert.equal(restored.books, 1);
  const other = (await call({ action: 'novel.list' })).books.find((b) => b.id !== book.id);
  const { chapter } = await call({ action: 'novel.read', id: other.id, chapterId: book.chapters.at(-1).id });
  assert.match(chapter.body, /第11天/);
  data.novels[0].rows.reverse();
  assert.equal((await model.importWorkspaceData(data)).failures.length, 1);
  assert.equal((await call({ action: 'novel.list' })).books.length, 2);
});

test('model samples require author intent, use independent routes and never create notes', async (t) => {
  const { host, model, call } = studio(t, {
    proseChat: async ({ modelOverride }) => ({ title: 'test', body: modelOverride.model }),
  });
  const route = { provider: 'demo', model: 'A' };
  const payload = { action: 'prose.sample', instruction: 'hello', platform: 'wechat', model: route };
  await assert.rejects(host.operate(payload), { code: 'user-action-required' });
  await assert.rejects(call(payload), { code: 'user-action-required' });
  const result = await Promise.all(
    ['A', 'B'].map((m) => model.compareDraft('wechat', 'hello', { ...route, model: m })),
  );
  assert.deepEqual(
    result.map((r) => r.body),
    ['A', 'B'],
  );
  assert.equal((await call({ action: 'state' })).notes.length, 0);
});

test('local clippings, style review and analytics handle real zeroes and missing observations', () => {
  const items = shelfItems([
    { title: '松树', text: '第一篇' },
    { title: '山林', text: '风'.repeat(2000) + '茶园' },
    null,
  ]);
  assert.match(findClippings(items, '茶园')[0].excerpt, /茶园/);
  assert.equal(findClippings(items, '松树')[0].item.title, '松树');
  assert.deepEqual(
    proseSignals('众所周知，这是好事。所有人都在用。').issues.map((x) => x.reason),
    ['filler', 'claim'],
  );
  const report = publicationTotals([
    { metrics: { views: 0 } },
    { metrics: { views: 100, likes: 2 }, metricsHistory: [{ views: 50 }] },
    {},
  ]);
  assert.equal(report.rows.length, 2);
  assert.equal(report.views, 100);
});

import { createMediaService } from '../src/media.js';
import { packWorkspace, unpackWorkspace, archiveBase64 } from '../src/workspace-zip.js';
import { unzipSync, zipSync } from 'fflate';
import { createCanvas } from '@napi-rs/canvas';

test('ZIP roundtrip checks hashes and reattaches decoded images with fresh IDs', async (t) => {
  const { host, model, call } = studio(t);
  const savedImages = new Map();
  const media = createMediaService(
    {},
    {
      saveAsset: async (a) => {
        savedImages.set(a.id, a);
        await host.saveAsset(a);
      },
      getAsset: async (id) => host.getAsset(id),
    },
  );
  host.media = { importImage: media.importImage, hasKey: async () => false };
  const png = createCanvas(12, 14).toBuffer('image/png');
  const post = await model.importNoteDraft({
    title: '一幅画',
    platform: 'wechat',
    body: '正文',
    pages: [{ id: 'p1', heading: '题', copy: '文字' }],
  });
  const upload = {
    action: 'asset.restore',
    noteId: post.id,
    revision: post.revision,
    pageId: 'p1',
    slot: 'assetId',
    data: archiveBase64(png),
  };
  await assert.rejects(call(upload), { code: 'user-action-required' });
  await assert.rejects(call({ ...upload, userAction: true, data: btoa('<svg/>') }), { code: 'invalid-image-result' });
  const { note } = await call({ ...upload, userAction: true });
  const snapshot = await model.exportWorkspaceData(true);
  const zip = await packWorkspace(
    snapshot,
    async (id) => new Uint8Array(Buffer.from(savedImages.get(id).data, 'base64')),
  );
  const parsed = await unpackWorkspace(zip, parseWorkspaceBackup);
  const counts = await model.importWorkspaceData(parsed.backup);
  assert.deepEqual(counts.failures, []);
  assert.equal(counts.notes, 1);
  const restored = await model.inspectNote(model.getSnapshot().notes.find((n) => n.id !== note.id).id);
  const asset = savedImages.get(restored.pages[0].assetId);
  assert.notEqual(asset.id, note.pages[0].assetId);
  assert.equal(asset.data, upload.data);
  assert.equal(asset.width, 12);
  const files = unzipSync(zip);
  files['images/0.png'][0] ^= 1;
  await assert.rejects(unpackWorkspace(zipSync(files), parseWorkspaceBackup), /checksum/);
});

test('quick find matches body beyond the summary without modifying the selected work', async (t) => {
  const { host, model } = studio(t);
  const post = await model.importNoteDraft({ title: '潮汐', platform: 'wechat', body: '海'.repeat(500) + '白帆' });
  const [match] = await model.searchText('白帆');
  assert.deepEqual(await model.searchLibrary('白帆'), new Set([post.id]));
  assert.equal((await model.searchLibrary('未出现的字眼')).size, 0);
  assert.equal(match.id, post.id);
  assert.match(match.excerpt, /白帆/);
  assert.equal(model.getSnapshot().selectedId, post.id);
  await assert.rejects(host.operate({ action: 'notes.search', query: '白帆' }), { code: 'forbidden' });
});

test('switching between the desk and two drafts keeps unsent text and sources isolated', () => {
  const home = editComposer({}, 'new-0', { text: '想法', mode: 'discuss', url: 'https://example.org' });
  const article = editComposer(home, 'article', { text: '草稿', materials: '资料' });
  const updated = editComposer(article, 'article', prev => ({ text: prev.text + '更新' }));
  const other = editComposer(updated, 'second', { sources: [{ title: 'reference' }] });
  assert.deepEqual(other['new-0'], home['new-0']);
  assert.equal(article.article.text, '草稿');
  assert.deepEqual(other.article, { text: '草稿更新', materials: '资料' });
  assert.equal(other.second.text, undefined);
  let cache = other;
  for (let i = 0; i < 45; i++) cache = editComposer(cache, 'blank' + i, { text: '' });
  assert.equal(Object.keys(cache).length, 32);
  for (const key of Object.keys(other)) assert.deepEqual(cache[key], other[key]);
});

test('drafts without a linked account never inherit the home selection', () => {
  const accounts = [{ id: 'x' }, { id: 'w', platform: 'wechat' }, { id: 'g', platform: 'all' }];
  const current = deskAccounts(accounts, 'wechat', null, 'x');
  assert.deepEqual(current.options.map(a => a.id), ['w', 'g']);
  assert.equal(current.account, null);
  assert.equal(deskAccounts(accounts, 'wechat', {}, 'w').account, null);
  assert.equal(deskAccounts(accounts, 'wechat', { accountId: 'w' }, 'g').account.id, 'w');
  assert.equal(deskAccounts(accounts, 'xiaohongshu', null, 'g').account.id, 'g');
});
