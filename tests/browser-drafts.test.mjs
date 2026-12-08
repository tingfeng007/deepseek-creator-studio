import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  sanitizeForFanqie,
  splitFanqieChapterTitle,
  formatFanqieBatchTxt,
  formatXhsDraftPayload,
  validateFanqieUrl,
  validateXhsUrl,
  createBrowserDraftsService,
} from '../src/browser-drafts.js';
import { StudioService, domainSpec } from '../src/store.js';

function createMemDomain() {
  const tables = new Map(Object.keys(domainSpec.tables).map(n => [n, new Map()]));
  return {
    table(name) {
      const t = tables.get(name);
      return {
        get: id => t.get(id),
        entries: () => t.entries(),
        put: (id, v) => t.set(id, v),
        delete: id => t.delete(id),
      };
    },
    close() {},
  };
}

function makeMockWsFactory(handler) {
  return url => {
    const listeners = new Map();
    const ws = {
      url,
      addEventListener(type, fn) {
        if (!listeners.has(type)) listeners.set(type, new Set());
        listeners.get(type).add(fn);
      },
      removeEventListener(type, fn) {
        listeners.get(type)?.delete(fn);
      },
      send(raw) {
        const msg = JSON.parse(raw);
        Promise.resolve(handler(msg, url)).then(result => {
          const payload = JSON.stringify({ id: msg.id, result });
          for (const fn of [...(listeners.get('message') || [])]) fn({ data: payload });
        });
      },
      close() {},
    };
    queueMicrotask(() => {
      for (const fn of [...(listeners.get('open') || [])]) fn({});
    });
    return ws;
  };
}

test('browser-drafts: Fanqie sanitization, title split, batch TXT, and URL allowlist', () => {
  const cleaned = sanitizeForFanqie('# 第一章 破晓\r\n\r\n> 引子\r\n\r\n**加粗**与`代码`以及[链接](https://example.com)   \n\n\n\n「你确定？」他问。');
  assert.equal(cleaned, '第一章 破晓\n\n引子\n\n加粗与代码以及链接\n\n「你确定？」他问。');

  assert.deepEqual(splitFanqieChapterTitle('第12章：破晓之刃', 1), {
    chapterNumber: 12,
    title: '破晓之刃',
    fullHeading: '第12章 破晓之刃',
  });
  assert.deepEqual(splitFanqieChapterTitle('第十二章 暗流涌动', 1), {
    chapterNumber: 12,
    title: '暗流涌动',
    fullHeading: '第12章 暗流涌动',
  });
  assert.deepEqual(splitFanqieChapterTitle('破晓之刃', 3), {
    chapterNumber: 3,
    title: '破晓之刃',
    fullHeading: '第3章 破晓之刃',
  });

  const book = {
    volumes: [{ id: 'v1', title: '第一卷' }, { id: 'v2', title: '第二卷' }],
    chapters: [
      { id: 'c1', volumeId: 'v1', recordId: 'r1', title: '第一章 初入', hasBody: true },
      { id: 'c2', volumeId: 'v2', recordId: 'r2', title: '第二章 暗涌', hasBody: true },
      { id: 'c3', volumeId: 'v2', recordId: 'r3', title: '第三章 空章', hasBody: false },
    ],
  };
  const chapters = new Map([
    ['r1', { title: '第1章 初入', body: '## 场景一\n\n**风雪**夜归。' }],
    ['r2', { title: '暗涌', body: '第二章正文。' }],
  ]);
  const all = formatFanqieBatchTxt(book, chapters);
  assert.equal(all.format, 'fanqie-txt');
  assert.equal(all.chapterCount, 2);
  assert.equal(all.content, '第1章 初入\n\n场景一\n\n风雪夜归。\n\n\n第2章 暗涌\n\n第二章正文。');

  const vol2 = formatFanqieBatchTxt(book, chapters, 'v2');
  assert.equal(vol2.chapterCount, 1);
  assert.equal(vol2.content, '第2章 暗涌\n\n第二章正文。');

  assert.equal(validateFanqieUrl(''), 'https://fanqienovel.com/main/writer/');
  assert.equal(validateFanqieUrl('https://fanqienovel.com/main/writer/123/publish/'), 'https://fanqienovel.com/main/writer/123/publish/');
  assert.throws(() => validateFanqieUrl('http://fanqienovel.com/main/writer/'), { code: 'invalid-input' });
  assert.throws(() => validateFanqieUrl('https://evil.example.com/'), { code: 'invalid-input' });
});

test('browser-drafts: XHS payload formatting and URL allowlist', () => {
  const payload = formatXhsDraftPayload({
    id: 'n1',
    title: '  **周末效率复盘**：3个立竿见影的超级实用小习惯分享给大家  ',
    body: '### 第一步\n\n先做减法，每天只留3件事。\n\n#效率工具',
    topics: ['效率工具', '#复盘清单', '小红书创作'],
    pages: [
      { id: 'p1', composedAssetId: 'a1', assetId: 'raw1' },
      { id: 'p2', assetId: 'a2' },
      { id: 'p3', composedAssetId: 'a1' },
    ],
  });
  assert.equal(payload.titleOverLimit, true);
  assert.deepEqual(payload.assetIds, ['a1', 'a2']);
  assert.ok(payload.body.includes('#复盘清单 #小红书创作'));
  assert.equal((payload.body.match(/#效率工具/g) || []).length, 1);

  assert.equal(validateXhsUrl(''), 'https://creator.xiaohongshu.com/publish/publish?from=tab_switch&target=image');
  assert.throws(() => validateXhsUrl('https://xiaohongshu.com/explore'), { code: 'invalid-input' });
});

test('browser-drafts: mocked CDP handles Fanqie & XHS image staging, fill, save-draft, login, and captcha pauses', async () => {
  const tempRoot = await mkdtemp(join(tmpdir(), 'dsh-bd-test-'));
  try {
    let running = false;
    let currentTargets = [];
    const cdpCalls = [];
    let evalResult = { status: 'saved', titleFilled: true, bodyFilled: true, filledChars: 10, savedClicked: true };
    const onePxPng = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64').toString('base64');

    const service = createBrowserDraftsService({
      browserPathOverride: 'C:\\mock\\msedge.exe',
      profileDir: join(tempRoot, 'profile'),
      stagingRoot: join(tempRoot, 'staging'),
      getAsset: id => (id === 'a1' ? { id: 'a1', mime: 'image/png', data: onePxPng } : undefined),
      spawnImpl: () => {
        running = true;
        return { unref() {} };
      },
      fetchImpl: async url => {
        if (!running) throw new Error('ECONNREFUSED');
        if (url.endsWith('/json/version')) return { ok: true, json: async () => ({ Browser: 'MockEdge' }) };
        if (url.endsWith('/json/list')) return { ok: true, json: async () => currentTargets };
        if (url.includes('/json/new')) return { ok: true, json: async () => currentTargets[0] || {} };
        return { ok: false };
      },
      wsFactory: makeMockWsFactory(msg => {
        cdpCalls.push(msg);
        if (msg.method === 'DOM.getDocument') return { root: { nodeId: 1 } };
        if (msg.method === 'DOM.querySelector') return { nodeId: 42 };
        if (msg.method === 'Runtime.evaluate') {
          if (msg.params.expression.includes('hasFileInput')) return { result: { value: { status: 'ready', hasFileInput: true } } };
          return { result: { value: evalResult } };
        }
        return {};
      }),
    });

    const preStatus = await service.fanqieStatus();
    assert.equal(preStatus.running, false);

    const notRunningRes = await service.fanqiePushDraft({ chapterNumber: 1, title: '第一章', body: '正文' });
    assert.equal(notRunningRes.status, 'browser-not-running');

    currentTargets = [{ type: 'page', url: 'https://fanqienovel.com/main/writer/1/publish/', title: '番茄写作', webSocketDebuggerUrl: 'ws://127.0.0.1:19222/page/1' }];
    const opened = await service.fanqieOpen({});
    assert.equal(opened.opened, true);
    assert.equal(opened.onEditorPage, true);

    const fanqieSaved = await service.fanqiePushDraft({ chapterNumber: 1, title: '第1章 起航', body: '**正文**内容', autoClickSave: true });
    assert.equal(fanqieSaved.status, 'saved');
    assert.equal(fanqieSaved.savedClicked, true);

    evalResult = { status: 'captcha-required', url: 'https://fanqienovel.com/main/writer/1/publish/' };
    const captchaRes = await service.fanqiePushDraft({ chapterNumber: 1, title: '第1章 起航', body: '正文' });
    assert.equal(captchaRes.status, 'captcha-required');

    // Xiaohongshu image staging + DOM.setFileInputFiles + save draft
    currentTargets = [{ type: 'page', url: 'https://creator.xiaohongshu.com/publish/publish?target=image', title: '小红书创作', webSocketDebuggerUrl: 'ws://127.0.0.1:19222/page/2' }];
    evalResult = { status: 'saved', titleFilled: true, bodyFilled: true, filledChars: 12, savedClicked: true };
    const xhsSaved = await service.xhsPushDraft({
      note: { id: 'note-1', title: '测试标题', body: '测试正文', topics: ['效率'], pages: [{ id: 'p1', composedAssetId: 'a1' }] },
      autoClickSave: true,
    });
    assert.equal(xhsSaved.status, 'saved');
    assert.equal(xhsSaved.uploadedImages, 1);
    const setFilesCall = cdpCalls.find(c => c.method === 'DOM.setFileInputFiles');
    assert.ok(setFilesCall, 'Expected DOM.setFileInputFiles to be called');
    assert.equal(setFilesCall.params.files.length, 1);
    const stagedStat = await stat(setFilesCall.params.files[0]);
    assert.ok(stagedStat.size > 0);
  } finally {
    await rm(tempRoot, { recursive: true, force: true });
  }
});

test('browser-drafts: StudioService blocks AI tools and requires userAction for browser open/pushDraft', async () => {
  const domain = createMemDomain();
  let called = 0;
  const mockDrafts = {
    fanqieStatus: async () => ({ running: false }),
    fanqieOpen: async () => { called++; return { opened: true }; },
    fanqiePushDraft: async () => { called++; return { status: 'saved' }; },
    xhsStatus: async () => ({ running: false }),
    xhsOpen: async () => { called++; return { opened: true }; },
    xhsPushDraft: async () => { called++; return { status: 'saved' }; },
  };
  const service = new StudioService(domain, { browserDrafts: mockDrafts });
  await service.initialize();

  await assert.rejects(() => service.operate({ action: 'novel.fanqie.status' }, { caller: 'tool', userAction: false }), { code: 'forbidden' });
  await assert.rejects(() => service.operate({ action: 'xhs.status' }, { caller: 'tool', userAction: false }), { code: 'forbidden' });
  await assert.rejects(() => service.operate({ action: 'novel.fanqie.open' }, { caller: 'ui', userAction: false }), { code: 'user-action-required' });
  await assert.rejects(() => service.operate({ action: 'novel.fanqie.pushDraft', title: 'A', body: 'B' }, { caller: 'ui', userAction: false }), { code: 'user-action-required' });
  await assert.rejects(() => service.operate({ action: 'xhs.open' }, { caller: 'ui', userAction: false }), { code: 'user-action-required' });
  assert.equal(called, 0);

  const okStatus = await service.operate({ action: 'xhs.status' }, { caller: 'ui', userAction: false });
  assert.equal(okStatus.running, false);
  const okOpen = await service.operate({ action: 'novel.fanqie.open' }, { caller: 'ui', userAction: true });
  assert.equal(okOpen.opened, true);
  assert.equal(called, 1);
  service.close();
});
