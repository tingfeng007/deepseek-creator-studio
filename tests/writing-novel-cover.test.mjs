import test from 'node:test';
import assert from 'node:assert/strict';
import { createCanvas } from '@napi-rs/canvas';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { domainSpec, StudioService } from '../src/store.js';
import { novelDomainSpec } from '../src/novel.js';
import { createMediaService } from '../src/media.js';
import {
  NOVEL_COVER_STYLE_IDS,
  NOVEL_COVER_LAYOUT_IDS,
  NOVEL_COVER_RATIO_IDS,
  splitVerticalTitleColumns,
  defaultNovelCover,
  inferNovelCoverDefaults,
  buildNovelCoverArtPrompt,
  renderNovelCoverPreviewSvg,
} from '../src/novel-cover.js';
import { renderNovelCoverPng } from '../src/novel-cover-render.js';

function makeMemoryDomain(spec) {
  const tables = new Map(Object.keys(spec.tables).map(n => [n, new Map()]));
  return {
    table: name => {
      const m = tables.get(name);
      return {
        get: k => m.get(k),
        put: async (k, v) => { m.set(k, v); },
        delete: async k => { m.delete(k); },
        entries: () => m.entries(),
      };
    },
    close: async () => {},
  };
}

function makeTestCredentials(apiKey = 'sk-test-cover-key') {
  const records = new Map();
  return {
    async describeRecord(key) {
      const rec = records.get(key);
      return rec ? { configured: true, kind: rec.kind } : { configured: false };
    },
    async readRecord(key) { return records.get(key); },
    async modifyRecord(key, fn) {
      const next = await fn(records.get(key));
      records.set(key, next);
      return next;
    },
    async deleteRecord(key) { records.delete(key); },
    records,
    apiKey,
  };
}

test('novel-cover spec: infers genre styles, escapes SVG safely, and enforces text-free art prompt', () => {
  const xianxiaBook = {
    brief: { title: '青冥剑歌', genre: '仙侠修真', premise: '少年持一柄残剑踏入九重天阙', language: 'zh', format: 'serial' },
  };
  const inferred = inferNovelCoverDefaults(xianxiaBook);
  assert.equal(inferred.styleId, 'ink-xianxia');
  assert.equal(inferred.layout, 'vertical-calligraphy');
  assert.equal(inferred.ratio, '3:4');

  const cover = defaultNovelCover(xianxiaBook, 'zh');
  assert.equal(cover.title, '青冥剑歌');
  const prompt = buildNovelCoverArtPrompt(cover, xianxiaBook);
  assert.match(prompt, /100% TEXT-FREE/i);
  assert.match(prompt, /ZERO text/i);

  const svg = renderNovelCoverPreviewSvg(
    { ...cover, title: '测试<script>alert(1)</script>标题' },
    { artUrl: 'javascript:alert(1)' },
  );
  assert.ok(svg.startsWith('<svg '));
  assert.doesNotMatch(svg, /<script>/);
  assert.doesNotMatch(svg, /javascript:alert/);
  assert.match(svg, /&lt;script&gt;/);

  const safeSvg = renderNovelCoverPreviewSvg(cover, { artUrl: '/api/creator/asset?id=123' });
  assert.match(safeSvg, /<image href="\/api\/creator\/asset\?id=123"/);

  // Long title with punctuation in vertical calligraphy splits naturally without truncating characters
  const longTitle = '七界尊主封修入凡，先被仙门债主堵了门';
  const cols = splitVerticalTitleColumns(longTitle, 9, 3);
  assert.deepEqual(cols.map(c => c.join('')), ['七界尊主封修入凡', '先被仙门债主堵了门']);
  const vertSvg = renderNovelCoverPreviewSvg({ ...cover, title: longTitle, layout: 'vertical-calligraphy' });
  for (const ch of ['七', '界', '主', '凡', '堵', '了', '门']) {
    assert.ok(vertSvg.includes(ch), `Expected vertical SVG to include "${ch}" without truncation`);
  }
});

test('novel-cover-render: renders valid PNG buffers across ratios, styles, layouts, and background artwork', async () => {
  const artCanvas = createCanvas(320, 240);
  const actx = artCanvas.getContext('2d');
  actx.fillStyle = '#2B4C7E';
  actx.fillRect(0, 0, 320, 240);
  const artBytes = Buffer.from(await artCanvas.encode('png'));

  for (const ratioId of NOVEL_COVER_RATIO_IDS) {
    const out = await renderNovelCoverPng({
      title: '沧海归墟录',
      subtitle: '潮落之后，海底古殿重新浮出水面',
      author: '沈墨',
      badge: '奇幻',
      styleId: 'obsidian-noir',
      layout: 'classic-center',
      ratio: ratioId,
      showFrame: true,
    });
    assert.equal(out.mime, 'image/png');
    assert.deepEqual(out.bytes.subarray(0, 8), Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
    if (ratioId === '3:4') { assert.equal(out.width, 900); assert.equal(out.height, 1200); }
    if (ratioId === '2:3') { assert.equal(out.width, 900); assert.equal(out.height, 1350); }
    if (ratioId === '16:9') { assert.equal(out.width, 1280); assert.equal(out.height, 720); }
  }

  for (const layout of NOVEL_COVER_LAYOUT_IDS) {
    const out = await renderNovelCoverPng({
      title: '七界尊主封修入凡，先被仙门债主堵了门',
      subtitle: '当太阳不再升起',
      author: '林深',
      badge: '悬疑',
      styleId: NOVEL_COVER_STYLE_IDS[0],
      layout,
      ratio: '3:4',
      overlayOpacity: 40,
    }, { artBytes });
    assert.equal(out.width, 900);
    assert.equal(out.height, 1200);
    assert.ok(out.bytes.length > 2000);
  }
});

test('StudioService novel cover actions: plan, render, uploadArt, generateArt authority, and coverAssetId in list', async () => {
  const domain = makeMemoryDomain(domainSpec);
  const novelDomain = makeMemoryDomain(novelDomainSpec);
  const creds = makeTestCredentials();

  const artCanvas = createCanvas(200, 300);
  const actx = artCanvas.getContext('2d');
  actx.fillStyle = '#8B2635';
  actx.fillRect(0, 0, 200, 300);
  const samplePng = Buffer.from(await artCanvas.encode('png'));

  let service;
  const media = createMediaService({ credentials: creds }, {
    saveAsset: asset => service.saveAsset(asset),
    getAsset: id => (id ? service.getAsset(id) : undefined),
    fetchImpl: async () => new Response(JSON.stringify({
      data: [{ b64_json: samplePng.toString('base64') }],
    }), { status: 200, headers: { 'content-type': 'application/json' } }),
  });

  const ai = {
    async _runPlainText({ tag }) {
      assert.equal(tag, 'novel-cover-plan');
      return {
        truncated: false,
        raw: JSON.stringify({
          styleId: 'cyber-scifi',
          layout: 'bottom-poster',
          subtitle: '轨 道 失 联 前 的 最 后 七 分 钟',
          badge: '硬科幻',
          artPrompt: 'Lonely orbital station silhouette above glowing cyan planet rim, deep space mist, zero text',
          conceptNote: '采用深空蓝与冷青光强化孤立感与硬科幻气质。',
        }),
      };
    },
  };

  service = new StudioService(domain, {
    ai,
    media,
    openNovelDomain: async () => novelDomain,
  });
  await service.initialize();
  await media.setKey('sk-cover-secret', { baseUrl: 'https://api.openai.com/v1' });
  await service.operate({
    action: 'settings.save',
    settingsRevision: 1,
    image: { baseUrl: 'https://api.openai.com/v1', model: 'gpt-image-1', size: '1024x1536', quality: 'auto' },
  }, { caller: 'ui', userAction: true });

  const created = await service.operate({
    action: 'novel.create',
    brief: {
      title: '木卫四信号',
      genre: '科幻未来',
      premise: '深空监听站收到来自三百年前的求救回波',
      voice: '冷静克制',
      pov: 'third-limited',
      language: 'zh',
      chapterCount: 6,
      target: 2200,
      canon: '',
    },
  }, { caller: 'ui', userAction: true });

  const bookId = created.book.id;
  let rev = created.book.revision;

  // 1. AI cover plan
  const plan = await service.operate({ action: 'novel.cover.plan', id: bookId }, { caller: 'ui', userAction: true });
  assert.equal(plan.styleId, 'cyber-scifi');
  assert.equal(plan.layout, 'bottom-poster');

  // 2. Render HD cover PNG without AI art
  const coverDraft = {
    ...defaultNovelCover(created.book, 'zh'),
    styleId: plan.styleId,
    layout: plan.layout,
    subtitle: plan.subtitle,
    badge: plan.badge,
    artPrompt: plan.artPrompt,
    conceptNote: plan.conceptNote,
  };
  const rendered = await service.operate({
    action: 'novel.cover.render',
    id: bookId,
    revision: rev,
    cover: coverDraft,
  }, { caller: 'ui', userAction: true });
  assert.ok(rendered.asset?.id);
  assert.equal(rendered.book.cover?.assetId, rendered.asset.id);
  rev = rendered.book.revision;

  const assetRes = await service.assetResponse(rendered.asset.id);
  assert.equal(assetRes.status, 200);
  assert.equal(assetRes.headers.get('content-type'), 'image/png');

  // 3. novel.list includes coverAssetId
  const listed = await service.operate({ action: 'novel.list' }, { caller: 'ui', userAction: true });
  assert.equal(listed.books[0].coverAssetId, rendered.asset.id);

  // 4. Upload local artwork & compose cover PNG
  const uploaded = await service.operate({
    action: 'novel.cover.uploadArt',
    id: bookId,
    revision: rev,
    data: `data:image/png;base64,${samplePng.toString('base64')}`,
    cover: rendered.book.cover,
  }, { caller: 'ui', userAction: true });
  assert.equal(uploaded.book.cover?.artSource, 'upload');
  assert.ok(uploaded.book.cover?.artAssetId);
  assert.ok(uploaded.book.cover?.assetId);
  rev = uploaded.book.revision;

  // 5. Paid AI art generation rejects tool callers and unconfirmed UI callers
  await assert.rejects(
    () => service.operate({ action: 'novel.cover.generateArt', id: bookId, revision: rev, cover: uploaded.book.cover }, { caller: 'tool', userAction: false }),
    err => err.code === 'forbidden',
  );
  await assert.rejects(
    () => service.operate({ action: 'novel.cover.generateArt', id: bookId, revision: rev, cover: uploaded.book.cover }, { caller: 'ui', userAction: false }),
    err => err.code === 'user-action-required',
  );

  const generated = await service.operate({
    action: 'novel.cover.generateArt',
    id: bookId,
    revision: rev,
    cover: uploaded.book.cover,
    prompt: 'Deep space nebula around icy moon horizon',
  }, { caller: 'ui', userAction: true });
  assert.equal(generated.book.cover?.artSource, 'ai');
  assert.ok(generated.book.cover?.artAssetId);
  assert.ok(generated.book.cover?.assetId);

  // 6. Client UI explicitly passes userAction: true for AI art and wraps model payload as { model: ... }
  const rootDir = fileURLToPath(new URL('../', import.meta.url));
  const novelClientSrc = await readFile(resolve(rootDir, 'src/novel-client.js'), 'utf8');
  assert.match(novelClientSrc, /action:\s*'novel\.cover\.generateArt'[\s\S]{0,180}userAction:\s*true/);
  assert.doesNotMatch(novelClientSrc, /\.\.\.novelModelPayload\(/);

  await service.close();
});
