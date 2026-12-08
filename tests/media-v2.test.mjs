import test from 'node:test';
import assert from 'node:assert/strict';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { unzipSync, strFromU8 } from 'fflate';
import { createMediaService } from '../src/media.js';

function fixture(fetchImpl) {
  const records = new Map();
  const assets = new Map();
  const credentials = {
    async readRecord(key) { return records.get(key); },
    async describeRecord(key) { const record = records.get(key); return { configured: Boolean(record), kind: record?.kind }; },
    async modifyRecord(key, mutate) { const next = await mutate(records.get(key)); if (next !== undefined) records.set(key, next); return records.get(key); },
    async deleteRecord(key) { records.delete(key); },
  };
  const media = createMediaService({ get: name => name === 'credentials' ? credentials : undefined }, {
    saveAsset: async asset => { assets.set(asset.id, structuredClone(asset)); },
    getAsset: async id => assets.get(id), fetchImpl,
  });
  return { media, assets };
}
const page = { id: 'cover', heading: '把一个想法写成一篇笔记', copy: '先找到读者的真实问题。\n再把答案拆成简单、清楚的步骤。', imagePrompt: 'A notebook, one pencil, daylight, quiet desk' };
const note = { id: 'note-1', platform: 'xiaohongshu', title: '创作的第一步', body: '从一个真实问题开始。', topics: ['创作', '小红书'], pages: [page], design: { style: 'calm editorial', palette: ['#173C42', '#F5F1E8', '#E1B66B'] } };
const settings = { baseUrl: 'https://example.invalid/v1', model: 'test-image', size: '1024x1536', quality: 'standard' };
function sample() {
  const canvas = createCanvas(300, 400), ctx = canvas.getContext('2d');
  ctx.fillStyle = '#cddfe1'; ctx.fillRect(0, 0, 300, 400); ctx.fillStyle = '#52787d'; ctx.fillRect(80, 70, 150, 170);
  return canvas.toBuffer('image/png');
}

test('actual image bytes become durable raw and Chinese PNG assets and an ordered export', async () => {
  const submitted = [], bytes = sample();
  const { media, assets } = fixture(async (_url, init) => {
    submitted.push(JSON.parse(init.body));
    return Response.json({ data: [{ b64_json: bytes.toString('base64') }] });
  });
  assert.equal(await media.hasKey(settings), false);
  await media.setKey('local-test-only-key', settings);
  assert.equal(await media.hasKey(settings), true);
  const consent = media.describePage({ note, page, settings });
  const raw = await media.generatePage({ note, page, settings, requestId: 'run-page-1' });
  assert.deepEqual(submitted, [consent]);
  assert.equal(raw.data, undefined); assert.equal(raw.width, 300); assert.equal(raw.kind, 'raw');
  const composed = await media.composePage({ note, page, rawAssetId: raw.id });
  assert.equal(composed.width, 1242); assert.equal(composed.height, 1656);
  const image = await loadImage(Buffer.from(assets.get(composed.id).data, 'base64'));
  assert.equal(image.width, 1242); assert.equal(image.height, 1656);
  if (process.env.CREATOR_TEST_ARTIFACTS) {
    await mkdir(process.env.CREATOR_TEST_ARTIFACTS, { recursive: true });
    await writeFile(path.join(process.env.CREATOR_TEST_ARTIFACTS, 'media-cover.png'), Buffer.from(assets.get(composed.id).data, 'base64'));
  }
  for (const template of ['cards', 'steps', 'comparison', 'editorial']) {
    const variant = await media.composePage({ note, page: { ...page, template }, rawAssetId: raw.id });
    assert.equal(variant.width, 1242);
    if (process.env.CREATOR_TEST_ARTIFACTS) await writeFile(path.join(process.env.CREATOR_TEST_ARTIFACTS, `media-${template}.png`), Buffer.from(assets.get(variant.id).data, 'base64'));
  }
  const exported = await media.exportZip({ note: { ...note, pages: [{ ...page, rawAssetId: raw.id, assetId: composed.id }] } });
  const files = unzipSync(exported);
  assert.ok(files['01-cover.png']); assert.equal(strFromU8(files['标题.txt']), note.title);
  assert.ok(strFromU8(files['发布文案.txt']).includes('#创作'));
  assert.equal(JSON.parse(strFromU8(files['manifest.json'])).pages[0].heading, page.heading);
  assert.equal(strFromU8(files['manifest.json']).includes('local-test-only-key'), false);
  const response = await media.assetResponse(composed.id);
  assert.equal(response.headers.get('content-type'), 'image/png');
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.equal((await media.assetResponse('../secrets')).status, 400);
  assert.equal((await media.assetResponse('unknown')).status, 404);
});

test('no image API, no raw asset or incomplete composed pages cannot masquerade as ready', async () => {
  let calls = 0;
  const { media } = fixture(async () => { calls++; throw new Error('should not call'); });
  await assert.rejects(media.generatePage({ note, page, settings }), error => error.code === 'image-not-configured');
  await assert.rejects(media.composePage({ note, page }), error => error.code === 'missing-assets');
  await assert.rejects(media.exportZip({ note }), error => error.code === 'missing-assets');
  assert.equal(calls, 0);
});

test('a lost paid response is marked unknown and never automatically resubmitted', async () => {
  let calls = 0;
  const { media } = fixture(async () => { calls++; throw new TypeError('socket closed'); });
  await media.setKey('test-key', settings);
  await assert.rejects(media.generatePage({ note, page, settings }), error => error.code === 'image-outcome-unknown');
  assert.equal(calls, 1);
});

test('explicit model permission errors are returned without exposing the secret or retrying', async () => {
  let calls = 0;
  const { media } = fixture(async () => { calls++; return Response.json({ error: { message: 'Forbidden for key super-secret-test' } }, { status: 403 }); });
  await media.setKey('super-secret-test', settings);
  await assert.rejects(media.generatePage({ note, page, settings }), error => error.code === 'image-provider-error' && !error.message.includes('super-secret-test'));
  assert.equal(calls, 1);
});

test('oversized text reports overflow instead of silently clipping content', async () => {
  const bytes = sample();
  const { media } = fixture(async () => Response.json({ data: [{ b64_json: bytes.toString('base64') }] }));
  await media.setKey('test-key', settings);
  const raw = await media.generatePage({ note, page, settings });
  await assert.rejects(media.composePage({ note, page: { ...page, copy: '内容过多'.repeat(1500) }, rawAssetId: raw.id }), error => error.code === 'text-overflow');
});

test('model palettes with Chinese labels and background-first ordering retain readable paper and ink', async () => {
  const bytes = sample();
  const { media, assets } = fixture(async () => Response.json({ data: [{ b64_json: bytes.toString('base64') }] }));
  await media.setKey('test-key', settings);
  const raw = await media.generatePage({ note, page, settings });
  const design = { ...note.design, palette: ['暖白纸面 #F7F4EC', '#DCE8E2 浅鼠尾草绿', '柔和青绿 #7FA79A', '#E8B98F 杏色', '深墨绿 #2F3A36'] };
  const composed = await media.composePage({ note: { ...note, design }, page, rawAssetId: raw.id });
  const image = await loadImage(Buffer.from(assets.get(composed.id).data, 'base64'));
  const canvas = createCanvas(1242, 1656), context = canvas.getContext('2d'); context.drawImage(image, 0, 0);
  assert.deepEqual(Array.from(context.getImageData(0, 1655, 1, 1).data), [247, 244, 236, 255]);
  const footer = context.getImageData(70, 1570, 220, 65).data;
  let hasDarkInk = false;
  for (let offset = 0; offset < footer.length; offset += 4) if (footer[offset] === 47 && footer[offset + 1] === 58 && footer[offset + 2] === 54) hasDarkInk = true;
  assert.equal(hasDarkInk, true, 'text must use contrasting dark ink rather than the first pale color');
});

test('foreign assets cannot be used as another note page or exported as that note', async () => {
  const bytes = sample();
  const { media } = fixture(async () => Response.json({ data: [{ b64_json: bytes.toString('base64') }] }));
  await media.setKey('test-key', settings);
  const raw = await media.generatePage({ note, page, settings });
  await assert.rejects(media.composePage({ note: { ...note, id: 'other-note' }, page, rawAssetId: raw.id }), error => error.code === 'missing-assets');
});
