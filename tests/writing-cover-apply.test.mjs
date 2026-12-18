import test from 'node:test';
import assert from 'node:assert/strict';
import { StudioService, domainSpec } from '../src/store.js';
import { novelDomainSpec } from '../src/novel.js';
import { createStudioModel } from '../src/model.js';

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

import { createCanvas } from '@napi-rs/canvas';
import { createMediaService } from '../src/media.js';
import { archiveBase64 } from '../src/workspace-zip.js';
import { drawCoverLayout } from '../src/cover-layout.js';

test('cover settings render locally and leave template defaults intact', () => {
  const canvas = createCanvas(1, 1);
  const photo = createCanvas(40, 20);
  const ctx = photo.getContext('2d');
  ctx.fillStyle = '#ff0000';
  ctx.fillRect(0, 0, 40, 20);
  const draw = (options) => drawCoverLayout(canvas, true, 0, 'Test', 'Text', options);
  draw();
  const before = canvas.toBuffer('image/png');
  draw({ photo, tint: 0, align: 'right', y: 75, font: 'sans', ink: '#000000' });
  assert.deepEqual([...canvas.getContext('2d').getImageData(2, 2, 1, 1).data], [255, 0, 0, 255]);
  draw({ photo, tint: 100, paper: '#00ff00' });
  assert.deepEqual([...canvas.getContext('2d').getImageData(2, 2, 1, 1).data], [0, 255, 0, 255]);
  draw();
  assert.ok(before.equals(canvas.toBuffer('image/png')));
});
test('applying a cover needs consent, preserves content and allows rollback', async (t) => {
  const { host, model, call } = studio(t);
  const media = createMediaService({}, { saveAsset: (a) => host.saveAsset(a), getAsset: (id) => host.getAsset(id) });
  host.media = { importImage: media.importImage, hasKey: async () => false };
  const post = await model.importNoteDraft({ title: '标题', platform: 'wechat', body: '正文', pages: [] });
  const bytes = createCanvas(12, 14).toBuffer('image/png');
  const action = {
    action: 'asset.cover',
    noteId: post.id,
    revision: post.revision,
    heading: '新图',
    copy: '副标题',
    data: archiveBase64(bytes),
  };
  await assert.rejects(call(action), { code: 'user-action-required' });
  const first = await model.applyCover(post, '新图', '副标题', bytes);
  assert.ok(first.pages[0].assetId);
  assert.equal(first.title, post.title);
  assert.equal(first.body, post.body);
  await assert.rejects(call({ ...action, userAction: true }));
  assert.equal(await model.applyCover(post, '过期', '', bytes), null);
  const next = await model.applyCover(first, '第二张', '', bytes);
  assert.equal(next.pages[0].heading, '第二张');
  const { versions } = await call({ action: 'versions.list', noteId: post.id });
  const previous = versions.find((v) => host.require('versions', v.id).note.revision === first.revision);
  const { note } = await call({
    action: 'versions.restore',
    id: previous.id,
    revision: next.revision,
    userAction: true,
  });
  assert.deepEqual(note.pages, first.pages);
});

test('saved cover style and photo follow versions and reuse the local source', async (t) => {
  const { host, model, call } = studio(t);
  const media = createMediaService({}, { saveAsset: (a) => host.saveAsset(a), getAsset: (id) => host.getAsset(id) });
  host.media = { importImage: media.importImage, hasKey: async () => false };
  const post = await model.importNoteDraft({ title: '标题', platform: 'wechat', body: '正文', pages: [] });
  const bytes = createCanvas(12, 14).toBuffer('image/png');
  const photo = createCanvas(20, 10).toBuffer('image/png');
  const style = { layout: 2, align: 'right', font: 'kai', ink: '#112233', tint: 0, y: 80 };
  const first = await model.applyCover(post, '封面', '', bytes, style, photo);
  const id = first.pages[0].assetId;
  assert.deepEqual(await model.readCover(post.id, id), { style, background: archiveBase64(photo) });
  await assert.rejects(model.applyCover(first, '封面', '', bytes, { ...style, tint: 101 }));
  const second = await model.applyCover(first, '新版', '', bytes, { ...style, y: 20 }, undefined, true);
  const nextId = second.pages[0].assetId;
  assert.equal(host.getAsset(nextId).backgroundId, host.getAsset(id).backgroundId);
  await assert.rejects(model.readCover(post.id, id));
  await assert.rejects(model.applyCover(second, '无效', '', bytes, style, Buffer.from('bad image')));
  const changed = await model.applyCover(second, '换图', '', bytes, style, bytes);
  assert.deepEqual(await model.readCover(post.id, changed.pages[0].assetId), {
    style,
    background: archiveBase64(bytes),
  });
  const third = await model.applyCover(changed, '清空', '', bytes, { layout: 0 });
  assert.deepEqual(await model.readCover(post.id, third.pages[0].assetId), { style: { layout: 0 } });
  const { versions } = await call({ action: 'versions.list', noteId: post.id });
  const v = versions.find((item) => host.require('versions', item.id).note.revision === second.revision);
  const { note } = await call({ action: 'versions.restore', id: v.id, revision: third.revision, userAction: true });
  assert.equal(note.pages[0].assetId, nextId);
  assert.deepEqual(await model.readCover(post.id, nextId), {
    style: { ...style, y: 20 },
    background: archiveBase64(photo),
  });
});
