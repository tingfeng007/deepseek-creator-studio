import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import { VISUAL_STYLES, VISUAL_ROLES, VISUAL_STRATEGIES, inferVisualRole, auditSlideBodyEcho, applyVisualStyle, nativeImagePrompt, hybridArtPrompt, nativeLayout, pageNeedsAiArt, selectRenderPages, deriveVisualGraphicPlan, isBespokeDesign, ASPECT_RATIOS, aspectDimensions, resolveWeChatPageRatio, NATIVE_TEMPLATE, EDITORIAL_TEMPLATE, HYBRID_TEMPLATE } from '../src/visual.js';
import { renderWeChatArticleHtml, validateWeChatHtmlFragment, WECHAT_LAYOUTS, resolveWeChatLayout } from '../src/wechat-format.js';
import { imageRequest } from '../src/media.js';
import { renderEditorialPage } from '../src/editorial.js';
import { EventEmitter } from 'node:events';
import { createAgentProvidersService, readCodexCachedModels, extractAuthUrl, parseAgyModelsOutput } from '../src/agent-providers.js';
import { createCanvas } from '@napi-rs/canvas';
import { createMediaService } from '../src/media.js';
import { createAIService, validateCandidate, parseProseMarkdown, parseStudioTurnResponse } from '../src/ai.js';
import { StudioService, domainSpec, pageSchema, designSchema, requestSchema, PLATFORMS, resolveResumeStep } from '../src/store.js';
import { createStudioModel, parseStudioCommand, matchImageEndpointPreset, CONTENT_HOOK_LENSES, buildSpokenStoryboardMarkdown, retryRunInput, XHS_TEXT_LAYOUTS, formatXiaohongshuBodyByLayout, getTextLayoutPromptHint, buildWorkspaceBackup, parseWorkspaceBackup } from '../src/model.js';
import { requestedBodyLength, evaluateDraft, scanContentMagnetism, WECHAT_LIMITS } from '../src/writing-system.js';
import { dictionaries } from '../src/locales.js';

function createMemoryStorageDomain() {
  const tables = new Map();
  for (const name of Object.keys(domainSpec.tables)) tables.set(name, new Map());
  return {
    table(name) {
      const map = tables.get(name);
      return {
        get: key => map.get(key),
        entries: () => map.entries(),
        list: () => Array.from(map.values()),
        put: async (key, val) => { map.set(key, structuredClone(val)); },
        delete: async key => { map.delete(key); },
      };
    },
    async close() {},
  };
}

function createMemoryCredentials() {
  const records = new Map();
  return {
    async describeRecord(key) {
      const rec = records.get(key);
      return { configured: !!rec, kind: rec?.kind };
    },
    async readRecord(key) {
      return records.get(key);
    },
    async modifyRecord(key, mutate) {
      const next = await mutate(records.get(key));
      if (next !== undefined) records.set(key, next);
      return records.get(key);
    },
    async deleteRecord(key) {
      records.delete(key);
    },
    dump: () => records,
  };
}

test('all 16 visual styles have distinct archetypes, typography metadata, canvas renders, and bundled JPEG showcases', async () => {
  assert.equal(VISUAL_STYLES.length, 16);
  const ids = new Set();
  const archetypes = new Set();
  const validMoods = new Set(['apple-studio', 'dark-avant', 'editorial-paper', 'oriental-luxury']);
  const validFonts = new Set(['sans', 'serif']);

  for (const style of VISUAL_STYLES) {
    assert.ok(!ids.has(style.id), `duplicate style id: ${style.id}`);
    ids.add(style.id);
    assert.ok(style.archetype && !archetypes.has(style.archetype), `duplicate or missing archetype on ${style.id}`);
    archetypes.add(style.archetype);
    assert.ok(validMoods.has(style.moodGroup), `invalid moodGroup on ${style.id}`);
    assert.ok(validFonts.has(style.fontKind), `invalid fontKind on ${style.id}`);
    assert.ok(typeof style.promptDesc === 'string' && style.promptDesc.length > 30, `missing promptDesc on ${style.id}`);
    assert.ok(typeof style.nativeStyle === 'string' && style.nativeStyle.length > 15, `missing nativeStyle on ${style.id}`);
  }

  // Verify Canvas editorial renderer produces distinct PNGs across different archetypes
  const samplePages = [
    { id: 'cover', heading: '把复杂思考做成杂志级图文系统', copy: '定位：高密度视觉表达\n结构：14套独立版式骨架', template: 'cover' },
    { id: 'p2', heading: '四种截然不同的卡片几何', copy: '骨架：独立刊头与线框\n字体：黑体与衬线分明\n细节：专属符号与留白', template: 'cards' },
  ];
  const hashes = new Set();
  for (const styleId of ['obsidian-gold', 'swiss-grid', 'celadon-ink', 'klein-gallery', 'ft-salmon', 'slate-bauhaus']) {
    const note = {
      id: 'n1',
      platform: 'xiaohongshu',
      title: '把复杂思考做成杂志级图文系统',
      design: applyVisualStyle(null, styleId),
      pages: samplePages,
    };
    const png = await renderEditorialPage(note, samplePages[0]);
    assert.equal(png[0], 0x89);
    assert.equal(png[1], 0x50);
    assert.ok(png.byteLength > 15000);
    const sha = crypto.createHash('sha256').update(png).digest('hex');
    assert.ok(!hashes.has(sha), `style ${styleId} rendered identical bytes to another style`);
    hashes.add(sha);
  }

  // Verify stylePreviewResponse and StudioService.assetResponse('style-preview:<id>') serve real JPEGs for all 14 styles
  const credentials = createMemoryCredentials();
  const media = createMediaService({ credentials }, { saveAsset: async () => {}, getAsset: () => undefined });
  const service = new StudioService(createMemoryStorageDomain(), { media });
  await service.initialize();
  for (const style of VISUAL_STYLES) {
    const res = await service.assetResponse(`style-preview:${style.id}`);
    assert.equal(res.status, 200, `missing preview for ${style.id}`);
    assert.equal(res.headers.get('Content-Type'), 'image/jpeg');
    const bytes = new Uint8Array(await res.arrayBuffer());
    assert.equal(bytes[0], 0xff);
    assert.equal(bytes[1], 0xd8);
    assert.ok(bytes.byteLength > 8000, `preview too small for ${style.id}`);
  }
  const missing = await service.assetResponse('style-preview:non-existent-style');
  assert.equal(missing.status, 404);
  const invalid = await service.assetResponse('style-preview:../bad');
  assert.equal(invalid.status, 400);
  await service.close();
});

test('agent providers hub enforces UI authority, isolates homes, injects catalog models, and routes AI generation', async () => {
  const credentials = createMemoryCredentials();
  const tmpRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'cs-ddb4-prov-test-'));
  try {
    const baseHome = path.join(tmpRoot, 'codex-base');
    const isolatedHome = path.join(tmpRoot, 'codex-personal');
    await fs.mkdir(baseHome, { recursive: true });
    await fs.writeFile(path.join(baseHome, 'config.toml'), 'model = "gpt-6.2-sol"\n', 'utf8');
    await fs.writeFile(path.join(baseHome, 'models_cache.json'), JSON.stringify({
      models: [
        { slug: 'gpt-6.2-sol', visibility: 'list' },
        { slug: 'gpt-6.2-astra', visibility: 'list' },
        { slug: 'gpt-reserve', visibility: 'hide' },
        { slug: 'gpt-6.1-terra', visibility: 'list' },
      ],
    }), 'utf8');
    await fs.writeFile(path.join(baseHome, 'auth.json'), JSON.stringify({ email: 'work@example.com', plan_type: 'plus' }), 'utf8');

    const cachedCodexModels = await readCodexCachedModels(baseHome);
    assert.deepEqual(cachedCodexModels, ['gpt-6.2-sol', 'gpt-6.2-astra', 'gpt-6.1-terra']);

    let lastFetchCall = null;
    const mockFetch = async (url, init) => {
      const urlStr = String(url);
      if (urlStr.endsWith('/models')) {
        return new Response(JSON.stringify({ data: [{ id: 'gpt-5.4' }, { id: 'claude-sonnet-4-5' }] }), { status: 200, headers: { 'content-type': 'application/json' } });
      }
      lastFetchCall = { url: urlStr, headers: init?.headers, body: init?.body ? JSON.parse(init.body) : null };
      return new Response(JSON.stringify({
        choices: [{ message: { content: JSON.stringify({ views: 18400, likes: 520, saves: 910, ctr: 9.6 }) } }],
      }), { status: 200, headers: { 'content-type': 'application/json' } });
    };

    const agentProviders = createAgentProvidersService({ credentials }, { fetchImpl: mockFetch });

    const preparedDir = await agentProviders.prepareIsolatedHome({ kind: 'codex', homeDir: baseHome, isolatedHomeDir: isolatedHome });
    assert.equal(preparedDir, isolatedHome);
    const copiedCfg = await fs.readFile(path.join(isolatedHome, 'config.toml'), 'utf8');
    assert.match(copiedCfg, /gpt-6\.2-sol/);
    await assert.rejects(() => fs.access(path.join(isolatedHome, 'auth.json')));

    const ai = createAIService({ agents: null, agentDefaultModel: null }, { agentProviders });
    const media = createMediaService({ credentials }, { saveAsset: async () => {}, getAsset: () => undefined });
    const service = new StudioService(createMemoryStorageDomain(), {
      ai,
      media,
      connections: { catalog: async () => ({ capturedAt: new Date().toISOString(), defaultSelection: null, providers: [], truncated: false }) },
      agentProviders,
    });
    await service.initialize();

    // Tool caller cannot mutate providers or trigger subscription login
    await assert.rejects(
      () => service.operate({ action: 'providers.save', provider: { id: 'custom-1', kind: 'custom-api', name: 'My API', enabled: true, models: ['gpt-4.1'] } }, { caller: 'tool', userAction: false }),
      err => err.code === 'user-action-required',
    );
    await assert.rejects(
      () => service.operate({ action: 'providers.login', id: 'codex-default' }, { caller: 'tool', userAction: false }),
      err => err.code === 'user-action-required',
    );

    // UI caller saves custom API provider with encrypted key
    const saved = await service.operate({
      action: 'providers.save',
      provider: {
        id: 'my-gateway',
        kind: 'custom-api',
        name: 'Sub Gateway',
        enabled: true,
        apiBaseUrl: 'https://api.example.com/v1',
        models: ['gpt-5.4', 'claude-sonnet-4-5'],
        apiKey: 'sk-test-secret-999',
      },
    }, { caller: 'ui', userAction: true });

    assert.equal(saved.status.status, 'ready');
    const myProv = saved.providers.find(p => p.id === 'my-gateway');
    assert.equal(myProv.hasApiKey, true);
    assert.equal(myProv.apiKey, undefined);

    // Catalog merges enabled sub:* provider
    const { catalog } = await service.operate({ action: 'connections.catalog' }, { caller: 'ui', userAction: false });
    const subEntry = catalog.providers.find(p => p.id === 'sub:my-gateway');
    assert.ok(subEntry);
    assert.equal(subEntry.subscription, true);
    assert.deepEqual(subEntry.models.map(m => m.id), ['gpt-5.4', 'claude-sonnet-4-5']);

    // AI service routes sub:my-gateway calls through AgentProvidersService with stored key
    const visionOut = await ai.parseMetricsVision({
      platform: 'xiaohongshu',
      imageBase64: 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
      settings: {
        text: { provider: 'sub:my-gateway', model: 'gpt-5.4' },
        providers: saved.providers,
      },
    });
    assert.equal(visionOut.metrics.views, 18400);
    assert.equal(visionOut.metrics.saves, 910);
    assert.equal(visionOut.visionMode, 'multimodal-ai');
    assert.equal(lastFetchCall.url, 'https://api.example.com/v1/chat/completions');
    assert.equal(lastFetchCall.headers.authorization, 'Bearer sk-test-secret-999');

    await service.close();
  } finally {
    await fs.rm(tmpRoot, { recursive: true, force: true });
  }
});

test('Google AI preset, hotspot client model unwrapping, and all 14 slash style aliases work end-to-end', async () => {
  assert.equal(matchImageEndpointPreset('https://generativelanguage.googleapis.com/v1beta/openai'), 'google');

  // Verify all 6 newer styles resolve via /style slash commands
  assert.equal(parseStudioCommand('/style 包豪斯石板')[0]?.styleId, 'slate-bauhaus');
  assert.equal(parseStudioCommand('/style 财经粉纸')[0]?.styleId, 'ft-salmon');
  assert.equal(parseStudioCommand('/style 京都和纸')[0]?.styleId, 'kyoto-washi');
  assert.equal(parseStudioCommand('/style 高定香槟白')[0]?.styleId, 'ivory-champagne');
  assert.equal(parseStudioCommand('/style 摩登松绿')[0]?.styleId, 'monocle-olive');
  assert.equal(parseStudioCommand('/style 暗夜紫檀')[0]?.styleId, 'plum-noir');

  // Verify createStudioModel.fetchHotspots and provider methods
  const mockHotspots = {
    fetchedAt: new Date().toISOString(),
    sources: [{ id: 'weibo', ok: true, count: 2 }],
    items: [
      { id: 'wb-1', source: 'weibo', sourceLabel: '微博热搜', rank: 1, title: 'AI 创作工具新趋势', hotScore: '128万' },
      { id: 'zh-1', source: 'zhihu', sourceLabel: '知乎热榜', rank: 2, title: '如何建立高质感个人专栏', hotScore: '86万' },
    ],
  };
  const model = createStudioModel(async payload => {
    if (payload.action === 'hotspots.fetch') return { hotspots: mockHotspots };
    if (payload.action === 'providers.check') return { statuses: { 'codex-default': { id: 'codex-default', status: 'ready', summary: 'ChatGPT Plus Subscription', version: 'v0.171.0' } }, checkedAt: '2026-11-25T04:00:00Z' };
    return {};
  });
  const res = await model.fetchHotspots({ force: true });
  assert.equal(res.hotspots.items.length, 2);
  assert.equal(model.getSnapshot().hotspots.items[0].title, 'AI 创作工具新趋势');

  const checkRes = await model.checkAgentProviders();
  assert.equal(checkRes.statuses['codex-default'].status, 'ready');
  assert.equal(model.getSnapshot().agentProviderStatuses['codex-default'].version, 'v0.171.0');
  model.dispose();

  // Verify WeChat native cover accepts 31-char widescreen headlines cleanly without false 28-char block
  const wcNote = {
    id: 'wc-1',
    platform: 'wechat',
    title: '特朗普称黄仁勋「国家瑰宝」：一句赞美，三笔账，一张打不出去的牌',
    design: applyVisualStyle(null, 'celadon-ink', 'black-gold-native-v1'),
    pages: [{
      id: 'cover',
      heading: '特朗普称黄仁勋「国家瑰宝」：一句赞美，三笔账，一张打不出去的牌',
      copy: '特朗普在镜头前称黄仁勋是「国家瑰宝」，还说你若在美国受不公可以去中国。这几天英伟达市值暴增近万亿美元，德国外长说从未见过',
      template: 'cover',
    }],
  };
  const prompt = nativeImagePrompt(wcNote, wcNote.pages[0]);
  assert.match(prompt, /WIDE HORIZONTAL WeChat Official Account/);
  assert.match(prompt, /celadon-ink/);
});

test('subscription login captures OAuth URLs, opens system browser directly, and strips ANSI codes', async () => {
  assert.equal(
    extractAuthUrl('Opening browser...\n\x1b[36mhttps://claude.ai/oauth/authorize?code=abc123&state=xyz.\x1b[0m\nPaste code >'),
    'https://claude.ai/oauth/authorize?code=abc123&state=xyz',
  );
  assert.equal(
    extractAuthUrl('Starting local login server on https://localhost:1455.\nVisit https://auth.openai.com/oauth/authorize?client_id=test&scope=openid'),
    'https://auth.openai.com/oauth/authorize?client_id=test&scope=openid',
  );

  const tmpHome = await fs.mkdtemp(path.join(os.tmpdir(), 'cs-login-unit-'));
  try {
    const openedUrls = [];
    const spawnCalls = [];
    const fakeSpawn = (cmd, args, opts) => {
      spawnCalls.push({ cmd, args, opts });
      const child = new EventEmitter();
      child.stdout = new EventEmitter();
      child.stderr = new EventEmitter();
      child.stdin = { write() {}, end() {} };
      child.pid = 42424;
      child.kill = () => {};
      child.unref = () => {};
      setTimeout(() => {
        if (args.includes('auth') && args.includes('login')) {
          child.stdout.emit('data', Buffer.from('Opening browser to sign in…\nIf the browser didn\'t open, visit:\nhttps://claude.ai/oauth/authorize?test-token-123\nPaste code here if prompted > '));
        } else {
          child.stderr.emit('data', Buffer.from('Starting local login server on http://localhost:1455.\nIf your browser did not open, navigate to:\nhttps://auth.openai.com/oauth/authorize?client_id=app_test&state=ok\n'));
        }
      }, 15);
      return child;
    };

    const svc = createAgentProvidersService({}, {
      spawnImpl: fakeSpawn,
      openUrlImpl: url => { openedUrls.push(url); return true; },
    });

    const codexRes = await svc.startSubscriptionLogin({
      id: 'codex-unit',
      kind: 'codex',
      name: 'Codex',
      executable: 'codex',
      homeDir: path.join(tmpHome, 'codex-home'),
      isolatedHomeDir: '',
    });
    assert.equal(codexRes.started, true);
    assert.equal(codexRes.browserOpened, true);
    assert.equal(codexRes.authUrl, 'https://auth.openai.com/oauth/authorize?client_id=app_test&state=ok');
    assert.equal(openedUrls[0], codexRes.authUrl);

    const claudeRes = await svc.startSubscriptionLogin({
      id: 'claude-unit',
      kind: 'claude',
      name: 'Claude',
      executable: 'claude',
      homeDir: path.join(tmpHome, 'claude-home'),
      isolatedHomeDir: '',
    });
    assert.equal(claudeRes.started, true);
    assert.equal(claudeRes.browserOpened, true);
    assert.equal(claudeRes.authUrl, 'https://claude.ai/oauth/authorize?test-token-123');
    assert.equal(openedUrls[1], claudeRes.authUrl);
    assert.equal(spawnCalls[1].opts.env.BROWSER, 'echo');

    svc.close();
  } finally {
    await fs.rm(tmpHome, { recursive: true, force: true });
  }
});

test('reasoningEffort persists in settings.save, normalizes auto to omitted, and forwards to provider APIs', async () => {
  const domain = createMemoryStorageDomain();
  const credentials = createMemoryCredentials();
  let capturedBody = null;
  const fakeFetch = async (_url, opts) => {
    capturedBody = JSON.parse(opts.body);
    return { ok: true, status: 200, json: async () => ({ choices: [{ message: { content: '{"ok":true}' } }] }) };
  };
  const agentProviders = createAgentProvidersService({ credentials }, { fetchImpl: fakeFetch });
  const service = new StudioService(domain, { agentProviders });
  await service.initialize();

  const savedHigh = await service.operate({
    action: 'settings.save',
    text: { provider: '', model: '', reasoningEffort: 'high' },
  }, { caller: 'ui', userAction: true });
  assert.equal(savedHigh.settings.text.reasoningEffort, 'high');

  const savedAuto = await service.operate({
    action: 'settings.save',
    text: { provider: '', model: '', reasoningEffort: 'auto' },
  }, { caller: 'ui', userAction: true });
  assert.equal(Object.hasOwn(savedAuto.settings.text, 'reasoningEffort'), false);

  await agentProviders.setApiKey('effort-test', 'sk-effort-123');
  const out = await agentProviders.generateText({
    provider: { id: 'effort-test', kind: 'custom-api', name: 'Test', enabled: true, apiBaseUrl: 'https://api.example.com/v1', models: ['gpt-6.2-sol'] },
    model: 'gpt-6.2-sol',
    sysText: 'sys',
    userText: 'hi',
    reasoningEffort: 'high',
  });
  assert.equal(out, '{"ok":true}');
  assert.equal(capturedBody.reasoning_effort, 'high');

  await service.close();
});

test('Store duplicate clones existing API images across Xiaohongshu and WeChat', async () => {
  const domain = createMemoryStorageDomain();
  const service = new StudioService(domain, {});
  await service.initialize();
  const { note: xhs } = await service.operate({ action: 'create', platform: 'xiaohongshu', title: '图文原稿' }, { caller: 'ui', userAction: true });
  const { note: updated } = await service.operate({
    action: 'update',
    id: xhs.id,
    revision: xhs.revision,
    patch: { pages: [{ id: 'p1', heading: '第一页', copy: '要点一\n要点二', imagePrompt: 'clean desk' }] },
  }, { caller: 'ui', userAction: true });
  const dummyPng = Buffer.from(await createCanvas(16, 16).encode('png')).toString('base64');
  const savedAsset = await service.saveAsset({
    id: crypto.randomUUID(), noteId: updated.id, pageId: 'p1', kind: 'raw', mime: 'image/png', width: 16, height: 16, createdAt: new Date().toISOString(), data: dummyPng,
  });
  await domain.table('notes').put(updated.id, { ...updated, pages: [{ ...updated.pages[0], rawAssetId: savedAsset.id }] });

  const { note: wechatCopy } = await service.operate({
    action: 'duplicate',
    id: updated.id,
    targetPlatform: 'wechat',
    keepMedia: true,
  }, { caller: 'ui', userAction: true });
  assert.equal(wechatCopy.platform, 'wechat');
  assert.ok(wechatCopy.pages[0].rawAssetId && wechatCopy.pages[0].rawAssetId !== savedAsset.id);
  const clonedAsset = service.getAsset(wechatCopy.pages[0].rawAssetId);
  assert.equal(clonedAsset.noteId, wechatCopy.id);
  await service.close();
});

test('Xiaohongshu free creative mode runs in 1 single call with topic-lock and structured mode forwards originalBrief to every stage', async () => {
  const capturedPayloads = [];
  const fakeAgents = {
    async create({ sessionId, setup }) {
      let sysText = '';
      const events = [];
      const agentCtx = {
        tools: { restrict() {}, guard() {} },
        systemPrompt: { suppressRuntimeContext() {}, section(s) { sysText = s.text; } },
        on() {},
      };
      const agent = {
        model: { select() {} },
        session: { snapshotEvents: () => events },
        cancel() {},
        followup(msg) {
          const payload = JSON.parse(msg.content[0].text);
          capturedPayloads.push({ sessionId, stage: payload.stage, sysText, payload });
          let out;
          if (payload.stage === 'draft' && payload.pageIds) {
            // Free creative mode single-call response
            out = {
              title: '冬天去哈尔滨穿什么不臃肿',
              titles: ['冬天去哈尔滨穿什么不臃肿', '零下20度哈尔滨穿搭实测'],
              body: '很多人一听去哈尔滨就恨不得套三件毛衣，其实东北室内暖气足到能穿短袖，真正冻人的只有室外等车那二十分钟。最舒服的穿法就是洋葱式叠穿：贴身一层速干保暖衣，中间抓绒或轻薄羊绒衫，最外层直接上高蓬松度长款防风羽绒服，进商场脱掉外套一点不闷汗。鞋子别只图好看，鞋底必须防滑加厚，不然中央大街的冰面走两步就打滑。耳朵和手指最先冻麻，毛线护耳帽配触屏防风手套比多穿一条秋裤管用得多。',
              topics: ['哈尔滨旅游', '冬天穿搭', '东北旅游攻略'],
              pages: [
                { id: 'p1', heading: '哈尔滨怎么穿不臃肿', copy: '室内穿短袖，室外零下20度，叠穿最省心', imagePrompt: 'Winter street in Harbin at sunset, cozy stylish down jacket, editorial photography, no text' },
                { id: 'p2', heading: '三层洋葱叠穿法', copy: '速干打底+轻薄抓绒+防风长羽绒，进屋一脱不闷汗', imagePrompt: 'Neatly laid out winter layering outfit on warm linen surface, clean flatlay, no text' },
                { id: 'p3', heading: '鞋子护具别省钱', copy: '防滑厚底雪地靴+护耳帽+触屏手套，比套三条秋裤顶用', imagePrompt: 'Winter snow boots and wool earmuffs on clean studio backdrop, warm lighting, no text' },
              ],
              design: { style: 'clean editorial travel lookbook', palette: ['#FAF8F5', '#1F2937', '#C2410C'], template: 'editorial' },
            };
          } else if (payload.stage === 'plan') {
            out = {
              recipeId: 'explainer',
              reader: '第一次冬天去哈尔滨的南方游客',
              situation: '出发前打包行李不知道怎么抗寒又显瘦',
              problem: '穿太多进屋热、穿太少室外冻耳朵',
              promise: '给一套室内外温差都能舒服应对的叠穿思路',
              boundary: '仅针对常规市区观光，不含极限冰雪徒步',
              sources: [],
              sections: [
                { id: 's1', heading: '三层洋葱叠穿', keyPoint: '贴身排汗中间锁温外层防风', action: '按三层结构准备衣物', example: '速干衣加抓绒加长款羽绒服', exampleKind: 'hypothetical', sourceIds: [] },
                { id: 's2', heading: '鞋帽手套重点', keyPoint: '鞋底防滑与护耳最重要', action: '优先选防滑厚底鞋和防风手套', example: '中央大街冰面需要防滑底', exampleKind: 'hypothetical', sourceIds: [] },
              ],
            };
          } else if (payload.stage === 'draft') {
            out = {
              title: '冬天去哈尔滨穿搭指南',
              titles: ['冬天去哈尔滨穿搭指南'],
              opening: '冬天去哈尔滨旅游最怕室内暖气热到出汗、室外零下二十度冻僵耳朵，真正实用又不臃肿的核心在于洋葱式三层穿衣。',
              blocks: [
                { sectionId: 's1', text: '先按三层结构准备上衣：贴身选择吸湿排汗的速干保暖衣，不要穿纯棉秋衣否则出汗后更冷；中间层搭一件轻薄抓绒衣或羊绒衫锁住空气；最外层直接穿高蓬松度、过膝且防风防水的长款羽绒服。这样走进商场、地铁或饭馆时，脱掉外层羽绒服就能舒服逛街，完全不会闷热出汗。' },
                { sectionId: 's2', text: '再重点检查鞋帽和手套：雪地靴一定选鞋底纹路深、防滑加厚的款式，不然中央大街踩实的冰面走两步就会打滑；头部和手指最容易冻麻，备一顶包住耳朵的毛线帽和防风触屏手套，室外拍雪景不用摘手套。注意这套思路适合常规市区观光，如果去雪乡或亚布力长时间户外活动，还需要额外贴暖宝宝并加穿防风雪裤。' },
              ],
              closing: '出发前一晚照着这个清单核对一遍行李，既不用塞满大箱子，也能暖暖和和玩满一整天。',
              topics: ['哈尔滨旅游', '冬天穿搭'],
            };
          } else if (payload.stage === 'package') {
            out = {
              pages: [
                { id: 'p1', heading: '哈尔滨冬天怎么穿', copy: '室内外温差大，三层叠穿暖和不臃肿', imagePrompt: 'Harbin winter street scene, warm editorial light, no text' },
                { id: 'p2', heading: '三层叠穿公式', copy: '贴身速干打底、中间抓绒锁温、外层长羽绒防风，进屋脱外套不闷汗', imagePrompt: 'Winter layering flatlay, minimalist editorial style, no text' },
                { id: 'p3', heading: '防滑鞋与护具', copy: '厚底防滑靴配护耳帽与防风手套，市区逛冰雕不冻脚不冻手', imagePrompt: 'Snow boots and knit hat on warm backdrop, no text' },
              ],
              design: { style: 'clean winter editorial', palette: ['#FAF8F5', '#1F2937', '#C2410C'], template: 'editorial' },
            };
          } else {
            out = {
              summary: '紧扣哈尔滨穿搭原选题，内容实用清晰。',
              checks: ['audience', 'usefulness', 'structure', 'voice', 'claims', 'promise'].map(criterion => ({
                criterion, status: 'pass', evidence: '冬天去哈尔滨穿搭指南', fix: '',
              })),
            };
          }
          events.push(
            { type: 'assistant/message', data: { interrupted: false, message: { content: [{ type: 'text', text: JSON.stringify(out) }] } } },
            { type: 'turn/end', data: { reason: { kind: 'completed' } } },
          );
        },
        async whenIdle() {},
      };
      setup(agentCtx, agent);
      return { agent, async dispose() {} };
    },
  };
  const ai = createAIService({
    agents: fakeAgents,
    sessionPersistence: { async flush() {} },
    agentDefaultModel: { currentSelection: () => ({ provider: 'openai', model: 'gpt-5.4' }) },
    llm: { async resolveModelInfo() { return { reasoning: { efforts: [{ id: 'low' }, { id: 'high' }] } }; } },
  });

  // 1) Free creative mode: 1 single call, originalBrief passed verbatim, free instructions used
  const freeBrief = '冬天去哈尔滨旅游到底怎么穿才不臃肿还抗冻，别写一堆废话';
  let freeProgress = null;
  const freeResult = await ai.generate({
    run: {
      id: 'run-free-xhs',
      stage: 'full',
      input: { platform: 'xiaohongshu', brief: freeBrief, pageCount: 3, creativeMode: 'free', recipe: 'auto', materials: '', liveSearch: false },
      snapshot: { settings: { text: { provider: 'openai', model: 'gpt-5.4' }, image: { baseUrl: 'https://api.openai.com/v1', model: 'gpt-image-1', size: '1024x1536', quality: 'auto' } } },
    },
    signal: new AbortController().signal,
    onProgress: patch => { if (patch.writing) freeProgress = patch.writing; },
  });
  assert.equal(capturedPayloads.length, 1, 'Free XHS mode should complete in 1 single LLM call');
  assert.equal(capturedPayloads[0].payload.originalBrief, freeBrief);
  assert.match(capturedPayloads[0].sysText, /死锁用户的原选题与标题/);
  assert.equal(freeResult.title, '冬天去哈尔滨穿什么不臃肿');
  assert.equal(freeProgress.calls, 1);
  assert.equal(freeProgress.state, 'finished');

  // 2) Structured mode: draft, package, and review ALL receive originalBrief so topic never drifts
  capturedPayloads.length = 0;
  await ai.generate({
    run: {
      id: 'run-structured-xhs',
      stage: 'full',
      input: { platform: 'xiaohongshu', brief: freeBrief, pageCount: 3, creativeMode: 'structured', recipe: 'auto', materials: '', liveSearch: false },
      snapshot: { settings: { text: { provider: 'openai', model: 'gpt-5.4' }, image: { baseUrl: 'https://api.openai.com/v1', model: 'gpt-image-1', size: '1024x1536', quality: 'auto' } } },
    },
    signal: new AbortController().signal,
  });
  assert.equal(capturedPayloads.length, 4);
  const byStage = Object.fromEntries(capturedPayloads.map(c => [c.stage, c.payload]));
  assert.equal(byStage.plan.brief, freeBrief);
  assert.equal(byStage.draft.originalBrief, freeBrief);
  assert.equal(byStage.package.originalBrief, freeBrief);
  assert.equal(byStage.review.originalBrief, freeBrief);
});

test('Dual-Route visual aesthetics: SVG sanitizer, XHS + WeChat Route B & tingfeng-gzh preservation', async () => {
  const { sanitizeSceneSvg, svgToDataUrl } = await import('../src/visual.js');
  const { resolveWeChatTheme, renderWeChatArticleHtml, validateWeChatHtmlFragment, autoPlaceWeChatFigures } = await import('../src/wechat-format.js');

  // 1. sanitizeSceneSvg security stripping & metadata normalization
  const dirtySvg = `<svg onload="alert(1)" viewBox="0 0 1280 720"><script>evil()</script><foreignObject><div>x</div></foreignObject><iframe src="https://x.com"/><rect width="1280" height="720" fill="#F5F2EB"/><a href="javascript:alert(2)"><text x="100" y="200" onclick="hack()">Clean Title</text></a></svg>`;
  const cleanSvg = sanitizeSceneSvg(dirtySvg, { width: 1280, height: 720 });
  assert.ok(cleanSvg.startsWith('<svg '), 'Sanitized output should start with <svg');
  assert.ok(cleanSvg.includes('xmlns="http://www.w3.org/2000/svg"'));
  assert.ok(!/script|foreignObject|iframe|onload|onclick|javascript:/i.test(cleanSvg), 'Dangerous SVG constructs must be stripped');
  assert.ok(svgToDataUrl(cleanSvg).startsWith('data:image/svg+xml;charset=utf-8,'));
  assert.equal(sanitizeSceneSvg('<div>not svg</div>'), '');

  // 2. Xiaohongshu (3:4) & WeChat (2.35:1 cover + 16:9 figure) Route B renderEditorialPage
  const xhsSvg = sanitizeSceneSvg(`<svg viewBox="0 0 1242 1656"><rect width="1242" height="1656" fill="#FAF7F2"/><circle cx="621" cy="680" r="240" fill="#D97757"/><text x="120" y="1320" font-size="64" fill="#1A1917">XHS Minimal</text></svg>`, { width: 1242, height: 1656 });
  const xhsNote = {
    id: 'xhs-svg-test',
    platform: 'xiaohongshu',
    title: '极简审美卡片',
    design: { aspectRatio: '3:4', style: 'warm-paper' },
    pages: [{ id: 'p1', template: 'ai-svg', heading: '极简卡片', copy: '少即是多', svgArt: xhsSvg }],
  };
  const xhsPng = await renderEditorialPage(xhsNote, xhsNote.pages[0]);
  assert.equal(xhsPng[0], 0x89);
  assert.equal(xhsPng[1], 0x50);

  const wcCoverSvg = sanitizeSceneSvg(`<svg viewBox="0 0 1656 704"><rect width="1656" height="704" fill="#FBF9F5"/><rect x="520" y="120" width="616" height="464" rx="24" fill="#B23A2E"/></svg>`, { width: 1656, height: 704 });
  const wcFigSvg = sanitizeSceneSvg(`<svg viewBox="0 0 1656 932"><rect width="1656" height="932" fill="#121417"/><circle cx="828" cy="466" r="210" fill="#7C5CFF"/></svg>`, { width: 1656, height: 932 });
  const wcNote = {
    id: 'wc-svg-test',
    platform: 'wechat',
    title: '公众号深度好文',
    design: { aspectRatio: '2.35:1', style: 'tingfeng-vermilion', template: 'editorial' },
    pages: [
      { id: 'c1', template: 'auto', heading: '主封面标题', copy: '封面导语', svgArt: wcCoverSvg },
      { id: 'f1', template: 'ai-svg', heading: '文内插图', copy: '关键结构图', svgArt: wcFigSvg },
    ],
  };
  const wcCoverPng = await renderEditorialPage(wcNote, wcNote.pages[0]);
  const wcFigPng = await renderEditorialPage(wcNote, wcNote.pages[1]);
  assert.equal(wcCoverPng[0], 0x89);
  assert.equal(wcFigPng[0], 0x89);

  // 5. Built-in tingfeng-gzh skill preservation check
  const tfTheme = resolveWeChatTheme('tingfeng-vermilion');
  assert.equal(tfTheme.id, 'tingfeng-vermilion');
  const wcPages = [{ id: 'c1', heading: '封面' }, { id: 'f1', heading: '插图一', mediaAssetId: 'demo-fig-1' }];
  const wcBody = autoPlaceWeChatFigures(
    '## 一、克制留白才高级\n\n好的版式像呼吸一样自然，重点数据用高亮标出。\n\n## 二、图文并茂读得顺\n\n- 第一条结论\n- 第二条实践',
    wcPages,
  );
  assert.ok(wcBody.includes('(slide:2)'), 'autoPlaceWeChatFigures should inject inline figure slot');
  const wcHtml = renderWeChatArticleHtml({ title: '听风公众号排版校验', body: wcBody, digest: '克制与节奏并存。', themeId: 'tingfeng-vermilion', pages: wcPages });
  const wcValid = validateWeChatHtmlFragment(wcHtml);
  assert.equal(wcValid.passed, true, `tingfeng-gzh HTML validation should pass cleanly: ${JSON.stringify(wcValid)}`);

  // 6. Store schema & capabilities verification
  const domain = createMemoryStorageDomain();
  const studio = new StudioService(domain, {});
  await studio.initialize();
  const pub = await studio.publicSettings();
  assert.equal(pub.capabilities.dualVisualMode, true);
  const { note: created } = await studio.operate({ action: 'create', platform: 'wechat', title: 'Dual Route Note' }, { caller: 'ui', userAction: true });
  const { note: saved } = await studio.operate({
    action: 'update',
    id: created.id,
    revision: created.revision,
    patch: { pages: [{ id: 'p-svg', heading: 'SVG Page', copy: '内容', template: 'ai-svg', svgArt: wcFigSvg }] },
  }, { caller: 'ui', userAction: true });
  assert.equal(saved.pages[0].svgArt, wcFigSvg);
  await studio.close();
});

test('Bring-Your-Own-Copy zero-rewrite visual builder: XHS & WeChat (tingfeng-gzh intact)', async () => {
  const { buildDraftFromUserCopy, extractCleanHeading } = await import('../src/model.js');
  assert.equal(extractCleanHeading('好的标题应该在标点前自然收口，不要从中间截断', 16), '好的标题应该在标点前自然收口');
  const { autoPlaceWeChatFigures, renderWeChatArticleHtml, validateWeChatHtmlFragment } = await import('../src/wechat-format.js');
  const { renderEditorialPage } = await import('../src/editorial.js');

  // 1. Xiaohongshu verbatim preservation + PNG render
  const xhsCopy = '# 写给创作者的克制排版权威指南\n\n第一条：先把你想说的话一字不漏写完。\n\n第二条：好内容不需要堆砌彩虹边框，留白本身就是质感。\n\n#极简排版 #效率工具';
  const xhsDraft = buildDraftFromUserCopy(xhsCopy, { platform: 'xiaohongshu', pageCount: 4 });
  assert.equal(xhsDraft.title, '写给创作者的克制排版权威指南');
  assert.ok(xhsDraft.body.includes('先把你想说的话一字不漏写完'));
  assert.deepEqual(xhsDraft.topics, ['极简排版', '效率工具']);
  assert.ok(xhsDraft.pages.length >= 3);
  const xhsPng = await renderEditorialPage({ id: 'byo-xhs', platform: 'xiaohongshu', title: xhsDraft.title, design: { aspectRatio: '3:4', style: 'kinfolk-linen' }, pages: xhsDraft.pages }, xhsDraft.pages[0]);
  assert.equal(xhsPng[0], 0x89);

  // 3. WeChat verbatim + tingfeng-gzh compatibility check
  const wcCopy = '# 为什么好文案比好模型更值钱\n\n## 一、先把观点讲透\n\n真正打动读者的从来不是华丽词藻，而是你亲手写下的一句大白话。\n\n## 二、数据说明问题\n\n完读率提升：48%\n转发分享增长：65%\n\n> 好排版只是好内容的放大器。';
  const wcDraft = buildDraftFromUserCopy(wcCopy, { platform: 'wechat', pageCount: 4 });
  assert.equal(wcDraft.title, '为什么好文案比好模型更值钱');
  assert.ok(wcDraft.digest.length > 0);
  const placedWcBody = autoPlaceWeChatFigures(wcDraft.body, wcDraft.pages);
  assert.ok(placedWcBody.includes('(slide:2)'), 'BYO WeChat copy should integrate inline figures seamlessly');
  const wcHtml = renderWeChatArticleHtml({ title: wcDraft.title, body: placedWcBody, digest: wcDraft.digest, themeId: 'tingfeng-vermilion', pages: wcDraft.pages });
  const wcValid = validateWeChatHtmlFragment(wcHtml);
  assert.equal(wcValid.passed, true, `WeChat BYO copy must pass tingfeng-gzh HTML validation: ${JSON.stringify(wcValid)}`);
});

test('Article Deep Deconstruction engine: multi-format XHS/WeChat catalog, source analyzer & grounded prompts', async () => {
  const { ARTICLE_DECONSTRUCT_FORMATS, analyzeSourceArticle, buildArticleDeconstructRequest } = await import('../src/model.js');
  const { dictionaries } = await import('../src/locales.js');

  assert.equal(ARTICLE_DECONSTRUCT_FORMATS.xiaohongshu.length, 4);
  assert.equal(ARTICLE_DECONSTRUCT_FORMATS.wechat.length, 4);
  for (const list of Object.values(ARTICLE_DECONSTRUCT_FORMATS)) {
    for (const fmt of list) {
      assert.ok(dictionaries.zh[fmt.labelKey], `Missing zh locale for ${fmt.labelKey}`);
      assert.ok(dictionaries.en[fmt.labelKey], `Missing en locale for ${fmt.labelKey}`);
      assert.ok(dictionaries.zh[fmt.descKey], `Missing zh locale for ${fmt.descKey}`);
      assert.ok(dictionaries.en[fmt.descKey], `Missing en locale for ${fmt.descKey}`);
    }
  }

  // Tutorial article -> auto-suggests step-by-step tutorial across XHS / WeChat
  const tutorialArticle = `# 四步搭建不落灰的团队知识库\n\n第一步：先确定三个高频任务入口，别建十层空目录。\n第二步：每篇文档先写三句结论，节省团队 60% 查阅时间。\n第三步：群聊高频问答直接沉淀入库。`;
  assert.equal(analyzeSourceArticle(tutorialArticle, 'xiaohongshu').suggestedFormatId, 'xhs-tutorial');
  assert.equal(analyzeSourceArticle(tutorialArticle, 'wechat').suggestedFormatId, 'wc-playbook');

  // Build XHS Tutorial request + Route B SVG
  const xhsReq = buildArticleDeconstructRequest(tutorialArticle, {
    platform: 'xiaohongshu',
    formatId: 'xhs-tutorial',
    visualMode: 'ai-svg',
  });
  assert.equal(xhsReq.format.id, 'xhs-tutorial');
  assert.ok(xhsReq.materials.includes('第一步：先确定三个高频任务入口'));
  assert.ok(xhsReq.instruction.includes('【文章深度拆解模式】'));
  assert.ok(xhsReq.instruction.includes('AI 定制 SVG'));

  // Build WeChat Tingfeng Deep Read request preserving tingfeng-gzh
  const wcReq = buildArticleDeconstructRequest(tutorialArticle, {
    platform: 'wechat',
    formatId: 'wc-deep-read',
  });
  assert.equal(wcReq.format.id, 'wc-deep-read');
  assert.ok(wcReq.instruction.includes('tingfeng-gzh'));
  assert.ok(wcReq.materials.includes('四步搭建不落灰的团队知识库'));
});

test('humanizeRpcError and explicit abort reasons eliminate raw "signal is aborted without reason"', async () => {
  const { humanizeRpcError } = await import('../src/model.js');
  const rawDomAbort = new DOMException('signal is aborted without reason', 'AbortError');
  const humanized = humanizeRpcError(rawDomAbort);
  assert.equal(humanized.code, 'aborted');
  assert.ok(humanized.message.includes('超时') && !humanized.message.includes('signal is aborted without reason'));

  // Verify no bare `.abort()` calls without reason exist in core backend/model files
  for (const rel of ['src/article-extract.js', 'src/hotspots.js', 'src/wechat-api.js', 'src/connections.js', 'src/store.js', 'src/model.js']) {
    const code = await fs.readFile(path.join(process.cwd(), rel), 'utf8');
    assert.equal(/\.abort\(\s*\)/.test(code), false, `${rel} contains bare .abort() without explicit reason`);
  }
});

test('v4.4 Content Magnetism engine: hook lenses, AI-cliché & weak-opening detection, WeChat/XHS evaluateDraft & anti-summary deconstruction', async () => {
  assert.equal(CONTENT_HOOK_LENSES.length, 5);
  for (const lens of CONTENT_HOOK_LENSES) {
    assert.ok(dictionaries.zh[lens.labelKey], `missing zh key ${lens.labelKey}`);
    assert.ok(dictionaries.en[lens.labelKey], `missing en key ${lens.labelKey}`);
  }
  for (const key of ['hookLensLabel', 'quickPolishDetail', 'quickPolishDetailText', 'quickPolishDeAi', 'quickPolishDeAiText']) {
    assert.ok(dictionaries.zh[key], `missing zh key ${key}`);
    assert.ok(dictionaries.en[key], `missing en key ${key}`);
  }

  // 1. Weak XHS draft (dead opener + AI jargon) -> flagged by evaluateDraft & marked revise
  const cleanReview = {
    summary: '结构检查',
    checks: ['audience', 'usefulness', 'structure', 'voice', 'claims', 'promise'].map(c => ({
      criterion: c,
      status: 'pass',
      evidence: '实测数据说明问题',
      fix: '',
    })),
  };
  const weakXhsPages = [
    { id: 'cover', template: 'cover', heading: '提升团队效率的方法', copy: '全方位效率跃迁分享', imagePrompt: 'clean desk' },
    { id: 'p2', template: 'bento', heading: '认知闭环构建', copy: '第一步：赋能抓手', imagePrompt: 'nodes' },
    { id: 'p3', template: 'cards', heading: '总结与展望', copy: '综上所述很有帮助', imagePrompt: 'chart' },
  ];
  const weakXhsEval = evaluateDraft(
    { title: '团队效率提升指南', titles: ['团队效率提升指南'], body: '大家好，今天我们来聊聊团队效率。在这个快节奏的时代，我们需要底层逻辑、赋能抓手与核心效率跃迁。综上所述，希望本文对你有所帮助。'.repeat(3), topics: ['效率'], pages: weakXhsPages },
    { run: { input: { platform: 'xiaohongshu', pageCount: 3 } }, critique: cleanReview },
  );
  const weakIds = weakXhsEval.local.issues.map(i => i.id);
  assert.ok(weakIds.includes('opening-hook-weak'), `expected opening-hook-weak in ${JSON.stringify(weakIds)}`);
  assert.ok(weakIds.includes('ai-flavor-universal'), `expected ai-flavor-universal in ${JSON.stringify(weakIds)}`);
  assert.equal(weakXhsEval.decision, 'revise');

  // 2. Xiaohongshu AI hype & cliché detection triggers hits
  const xhsScan = scanContentMagnetism({ body: '家人们谁懂啊，今天我们来聊聊如何用底层逻辑赋能你的工作闭环！' }, { platform: 'xiaohongshu' });
  assert.ok(xhsScan.aiFlavorHits.length >= 3);

  // 3. Article deconstruction injects hookLens & anti-summary directive while preserving tingfeng-gzh on WeChat
  const { buildArticleDeconstructRequest } = await import('../src/model.js');
  const sourceArt = '# 从 3 小时整理变成 20 分钟\n\n第一步先砍掉 70% 无用文件夹，只留每周用得上的 3 个任务入口，实测每周省下 2.5 小时。'.repeat(15);
  const xhsLensReq = buildArticleDeconstructRequest(sourceArt, {
    platform: 'xiaohongshu',
    formatId: 'xhs-tutorial',
    hookLens: 'counterintuitive',
  });
  assert.ok(xhsLensReq.instruction.includes('【反干瘪缩写 · 高吸引力叙事重构】'));
  assert.ok(xhsLensReq.instruction.includes('【内容吸引力引擎 · 反常识破局】'));

  const wcReq = buildArticleDeconstructRequest(sourceArt, {
    platform: 'wechat',
    formatId: 'wc-deep-read',
    hookLens: 'story-tension',
  });
  assert.ok(wcReq.instruction.includes('tingfeng-gzh'));
  assert.ok(wcReq.instruction.includes('【内容吸引力引擎 · 故事张力与现场感】'));

  // 4. Host bundle dist/v370 entry imports cleanly without ERR_MODULE_NOT_FOUND
  const hostEntry = await import('../dist/v370/index.js');
  assert.ok(typeof hostEntry.apply === 'function');
});

test('paid AI image art direction eliminates sci-fi HUD/neon slop and syncs WeChat reading themes', () => {
  const bannedSlop = /HUD telemetry|corner reticle brackets|laser-edge|glowing spline|orbital rim light|glowing wave|smoked amber translucent glass|glassmorphic|frosted-glass iconic|optical precision glass prisms|conceptual studio 3D|glowing circular|neon glow/i;
  for (const style of VISUAL_STYLES) {
    assert.equal(bannedSlop.test(style.promptDesc), false, `style ${style.id} contains cheap CGI/HUD/neon trigger: ${style.promptDesc}`);
  }

  // XHS comparison native prompt preserves authentic Songti print craft & bans synthetic CGI triggers
  const xhsNote = {
    id: 'xhs-art-test',
    platform: 'xiaohongshu',
    title: '思考档位怎么选',
    design: applyVisualStyle(null, 'obsidian-gold', NATIVE_TEMPLATE),
    pages: [
      { id: 'cover', heading: '思考档位怎么选', copy: '按任务复杂度选对档位，省时又省预算。', template: 'cover' },
      { id: 'p2', heading: '三档适用边界对照', copy: 'medium：你在旁盯着改\nhigh：日常默认主力\nxhigh：复杂架构深推（成本约+72%）', template: 'comparison' },
    ],
  };
  const xhsPrompt = nativeImagePrompt(xhsNote, xhsNote.pages[1]);
  assert.match(xhsPrompt, /AUTHENTIC PRINT & EDITORIAL CRAFT MANDATE/);
  assert.match(xhsPrompt, /Leica Monograph|Stripe Press/);
  assert.equal(bannedSlop.test(xhsPrompt), false);
  assert.equal(/Apple\.com Product Bento Grid/.test(xhsPrompt), false, 'obsidian-gold must not be hijacked by Apple Bento wording');
  assert.match(xhsPrompt, /Songti/);
  assert.match(xhsPrompt, /without cropping/);

  // WeChat inline native figure syncs to tingfeng-vermilion warm light paper palette when default obsidian-gold is active
  const wcNote = {
    id: 'wc-art-test',
    platform: 'wechat',
    title: '工作流复盘',
    design: { ...applyVisualStyle(null, 'obsidian-gold', NATIVE_TEMPLATE), aspectRatio: '2.35:1', wechatTheme: 'tingfeng-vermilion' },
    pages: [
      { id: 'cover', heading: '把复杂思考做成杂志系统', copy: '封面测试', template: 'cover' },
      { id: 'fig-1', heading: '三层对比与真实成本', copy: 'medium：快速来回\nhigh：日常主力\nxhigh：深推架构 +72%', template: 'comparison' },
    ],
  };
  const wcFigPrompt = nativeImagePrompt(wcNote, wcNote.pages[1]);
  assert.match(wcFigPrompt, /WIDE HORIZONTAL 16:9 WeChat Official Account/);
  assert.match(wcFigPrompt, /#FAF7F2/);
  assert.match(wcFigPrompt, /#A83B2D/);
  assert.equal(bannedSlop.test(wcFigPrompt), false);
});

test('chart-driven auto-layouts and deriveVisualGraphicPlan enrich visual variety across covers, charts, flows, and tiered comparisons', () => {
  // 1. 2-item numeric comparison auto-upgrades from text card to proportional bar chart
  const twoBarNote = {
    platform: 'xiaohongshu',
    pages: [
      { id: 'cover', heading: '封面' },
      { id: 'p2', heading: '耗时实测对照', copy: '手工整理：45分钟\n结构化工作流：8分钟' },
    ],
  };
  assert.equal(nativeLayout(twoBarNote, twoBarNote.pages[1]), 'bar');
  const barPlan = deriveVisualGraphicPlan(twoBarNote, twoBarNote.pages[1], 'bar');
  assert.match(barPlan, /proportionally scaled.*bar chart/i);
  assert.match(barPlan, /45分钟/);

  // 2. Workflow pipeline copy auto-detects as flow schematic
  const flowNote = {
    platform: 'wechat',
    pages: [
      { id: 'cover', heading: '封面' },
      { id: 'p2', heading: '双角色协同机制', copy: 'Neon 规划拆解 → Hydrogen 并行执行 → 陌生人检查验收' },
    ],
  };
  assert.equal(nativeLayout(flowNote, flowNote.pages[1]), 'flow');
  const flowPlan = deriveVisualGraphicPlan(flowNote, flowNote.pages[1], 'flow');
  assert.match(flowPlan, /system diagram/i);

  // 3. Tiered escalation comparison (medium / high / xhigh +72%) generates rising visual intensity meters rather than empty boxes
  const tierNote = {
    platform: 'xiaohongshu',
    design: applyVisualStyle(null, 'obsidian-gold', NATIVE_TEMPLATE),
    pages: [
      { id: 'cover', heading: '思考档位怎么选', copy: '三档清晰对照', imagePrompt: 'Three escalating mechanical brass dial gauges on dark matte slate paper' },
      { id: 'p2', heading: 'medium / high / xhigh 档位怎么选', copy: 'medium：人在旁边盯着改\nhigh：日常默认主力档\nxhigh：架构与深推（单任务成本 +72%）' },
    ],
  };
  assert.equal(nativeLayout(tierNote, tierNote.pages[1]), 'comparison');
  const cmpPlan = deriveVisualGraphicPlan(tierNote, tierNote.pages[1], 'comparison');
  assert.match(cmpPlan, /tiered comparison grid/i);
  assert.match(cmpPlan, /\+72%/);

  const cmpPrompt = nativeImagePrompt(tierNote, tierNote.pages[1]);
  assert.match(cmpPrompt, /VISUAL GRAPHIC & CHART BLUEPRINT:/);
  assert.match(cmpPrompt, /AUTHENTIC PRINT & EDITORIAL CRAFT MANDATE/);

  // 4. Cover plan requires 45-55% sculptural editorial illustration grounded in subject
  const coverPlan = deriveVisualGraphicPlan(tierNote, tierNote.pages[0], 'cover');
  assert.match(coverPlan, /45–55%/);
  assert.match(coverPlan, /brass dial gauges/);
});

test('WeChat supports 16:9 or 2.35:1 cover alongside 4:3 inline body figures end-to-end', async () => {
  assert.ok(ASPECT_RATIOS.includes('4:3'));
  assert.deepEqual(aspectDimensions('4:3'), { width: 1440, height: 1080, cssRatio: '4 / 3' });
  for (const key of ['aspect_4_3', 'wechatCoverRatioLabel', 'wechatFigureRatioLabel', 'wcFigRatio_4_3', 'wcFigRatio_16_9']) {
    assert.ok(dictionaries.zh[key], `missing zh key ${key}`);
    assert.ok(dictionaries.en[key], `missing en key ${key}`);
  }

  // Ratio resolution: cover 16:9 + inline 4:3, cover 2.35:1 + inline 4:3, legacy cover 2.35:1 -> inline 16:9
  assert.equal(resolveWeChatPageRatio({ design: { aspectRatio: '16:9', wechatFigureRatio: '4:3' } }, 0), '16:9');
  assert.equal(resolveWeChatPageRatio({ design: { aspectRatio: '16:9', wechatFigureRatio: '4:3' } }, 1), '4:3');
  assert.equal(resolveWeChatPageRatio({ design: { aspectRatio: '2.35:1', wechatFigureRatio: '4:3' } }, 0), '2.35:1');
  assert.equal(resolveWeChatPageRatio({ design: { aspectRatio: '2.35:1', wechatFigureRatio: '4:3' } }, 2), '4:3');
  assert.equal(resolveWeChatPageRatio({ design: { aspectRatio: '2.35:1' } }, 1), '16:9');

  // Local editorial PNG rendering: 16:9 cover (1656x932) + 4:3 body figure (1440x1080)
  const wcEditorialNote = {
    id: 'wc-ratio-ed',
    platform: 'wechat',
    title: '4:3 正文配图测试',
    design: { ...applyVisualStyle(null, 'obsidian-gold', EDITORIAL_TEMPLATE), aspectRatio: '16:9', wechatFigureRatio: '4:3', wechatTheme: 'tingfeng-vermilion' },
    pages: [
      { id: 'cover', heading: '为什么公众号正文用 4:3 图更合适', copy: '封面 16:9 横屏视觉更稳，文内 4:3 图表手机阅读不局促', template: 'cover' },
      { id: 'fig-1', heading: '三种常用工作流耗时对比', copy: '手工拼装：45分钟\n半自动模板：18分钟\n一体化流程：7分钟', template: 'bar' },
    ],
  };
  const coverBuf = await renderEditorialPage(wcEditorialNote, wcEditorialNote.pages[0]);
  assert.equal(coverBuf.readUInt32BE(16), 1656);
  assert.equal(coverBuf.readUInt32BE(20), 932);
  const figBuf = await renderEditorialPage(wcEditorialNote, wcEditorialNote.pages[1]);
  assert.equal(figBuf.readUInt32BE(16), 1440);
  assert.equal(figBuf.readUInt32BE(20), 1080);

  // Native prompt + media composePage preserves full 1536x1024 content without slicing left/right text when adapting to 4:3 (1365x1024)
  const wcNativeNote = {
    ...wcEditorialNote,
    id: '22222222-2222-4222-8222-222222222222',
    design: { ...applyVisualStyle(null, 'obsidian-gold', NATIVE_TEMPLATE), aspectRatio: '16:9', wechatFigureRatio: '4:3', wechatTheme: 'tingfeng-vermilion' },
  };
  const coverPrompt = nativeImagePrompt(wcNativeNote, wcNativeNote.pages[0]);
  assert.match(coverPrompt, /16:9/);
  const figPrompt = nativeImagePrompt(wcNativeNote, wcNativeNote.pages[1]);
  assert.match(figPrompt, /4:3/);
  assert.match(figPrompt, />=10% empty margin/);

  const c = createCanvas(1536, 1024);
  const cctx = c.getContext('2d');
  cctx.fillStyle = '#F5F5F7';
  cctx.fillRect(0, 0, 1536, 1024);
  // Paint crimson sentinel ink bars at far left (x=18..42) and far right (x=1494..1518) near vertical middle
  cctx.fillStyle = '#D92D20';
  cctx.fillRect(18, 490, 24, 44);
  cctx.fillRect(1494, 490, 24, 44);
  const landscapePng = Buffer.from(await c.encode('png'));
  const assets = new Map();
  const creds = createMemoryCredentials();
  const media = createMediaService({ credentials: creds }, {
    saveAsset: async a => { assets.set(a.id, a); },
    getAsset: async id => assets.get(id),
    fetchImpl: async () => ({
      ok: true,
      status: 200,
      headers: new Headers({ 'content-type': 'application/json' }),
      body: new ReadableStream({ start(ctrl) { ctrl.enqueue(Buffer.from(JSON.stringify({ data: [{ b64_json: landscapePng.toString('base64') }] }))); ctrl.close(); } }),
    }),
  });
  await media.setKey('sk-test-wechat-43', { baseUrl: 'https://api.example.com/v1' });
  const raw = await media.generatePage({
    note: wcNativeNote,
    page: wcNativeNote.pages[1],
    settings: { baseUrl: 'https://api.example.com/v1', model: 'gpt-image-1', size: '1536x1024', quality: 'auto' },
  });
  const composed = await media.composePage({ note: wcNativeNote, page: wcNativeNote.pages[1], rawAssetId: raw.id });
  assert.equal(composed.width, 1365);
  assert.equal(composed.height, 1024);
  const { loadImage } = await import('@napi-rs/canvas');
  const outImg = await loadImage(Buffer.from(assets.get(composed.id).data, 'base64'));
  const checkCanvas = createCanvas(1365, 1024);
  const checkCtx = checkCanvas.getContext('2d');
  checkCtx.drawImage(outImg, 0, 0);
  const leftPx = checkCtx.getImageData(Math.round(18 * (1365 / 1536)) + 8, 512, 1, 1).data;
  const rightPx = checkCtx.getImageData(Math.round(1494 * (1365 / 1536)) + 8, 512, 1, 1).data;
  assert.ok(leftPx[0] > 180 && leftPx[1] < 90, 'Far-left native content must be preserved without horizontal crop');
  assert.ok(rightPx[0] > 180 && rightPx[1] < 90, 'Far-right native content must be preserved without horizontal crop');
});

test('Apple Bento & Keynote styles render clean multi-ratio Bento layouts and send native 4:3 Gemini aspectRatio', async () => {
  for (const key of ['style_apple-bento', 'style_apple-keynote', 'styleMood_apple-studio', 'aiChartPage', 'syncCoverTitleBtn']) {
    assert.ok(dictionaries.zh[key], `missing zh key ${key}`);
    assert.ok(dictionaries.en[key], `missing en key ${key}`);
  }

  // Multi-tier comparison (medium / high / xhigh +72% + bottom 配对 bar) in Apple Bento 4:3 and Apple Keynote 16:9
  for (const [styleId, ratio, expW, expH] of [
    ['apple-bento', '4:3', 1440, 1080],
    ['apple-keynote', '16:9', 1656, 932],
  ]) {
    const note = {
      id: `apple-${styleId}`,
      platform: 'wechat',
      title: '思考档位怎么选',
      design: { ...applyVisualStyle(null, styleId, EDITORIAL_TEMPLATE), aspectRatio: '16:9', wechatFigureRatio: ratio },
      pages: [
        { id: 'cover', heading: '把复杂决策做成 Apple 级清晰视觉', copy: '封面测试', template: 'cover' },
        {
          id: 'fig-1',
          heading: '思考档位：medium、high、xhigh 怎么选',
          copy: 'medium：人在旁边快速来回，盯着改\nhigh：日常编码与 agent 工具，默认档\nxhigh：架构、调试、深度推理，单任务成本约 +72%\n配对：Neon 规划，Hydrogen 执行',
          template: 'comparison',
        },
      ],
    };
    const figPng = await renderEditorialPage(note, note.pages[1]);
    assert.equal(figPng.readUInt32BE(16), expW);
    assert.equal(figPng.readUInt32BE(20), expH);
    assert.ok(figPng.byteLength > 20000);
  }

  // Native prompt for Apple Bento emphasizes squircle Bento cards, PingFang SC, and zero HUD/neon
  const appleNativePrompt = nativeImagePrompt(
    {
      id: 'apple-prompt-1',
      platform: 'wechat',
      title: '思考档位对照',
      design: { ...applyVisualStyle(null, 'apple-bento', NATIVE_TEMPLATE), aspectRatio: '16:9', wechatFigureRatio: '4:3' },
      pages: [
        { id: 'cover', heading: '封面', copy: '引言' },
        { id: 'fig-1', heading: '三档适用范围对照', copy: 'medium：快速来回\nhigh：日常默认\nxhigh：深度架构 +72%', template: 'comparison' },
      ],
    },
    { id: 'fig-1', heading: '三档适用范围对照', copy: 'medium：快速来回\nhigh：日常默认\nxhigh：深度架构 +72%', template: 'comparison' },
  );
  assert.match(appleNativePrompt, /4:3/);
  assert.match(appleNativePrompt, /Apple\.com Product Bento Grid/);
  assert.match(appleNativePrompt, /PingFang SC/);
  assert.match(appleNativePrompt, /stepped horizontal capability\/compute progress meter/i);

  // Native Google Gemini API request receives exact aspectRatio: '4:3' when WeChat inline figure ratio is 4:3
  const c43 = createCanvas(1408, 1056);
  c43.getContext('2d').fillRect(0, 0, 1408, 1056);
  const png43 = Buffer.from(await c43.encode('png'));
  let capturedGoogleBody = null;
  const creds = createMemoryCredentials();
  const assets = new Map();
  const googleMedia = createMediaService({ credentials: creds }, {
    saveAsset: async a => { assets.set(a.id, a); },
    getAsset: async id => assets.get(id),
    fetchImpl: async (_url, init) => {
      capturedGoogleBody = JSON.parse(init.body);
      return Response.json({ candidates: [{ content: { parts: [{ inlineData: { mimeType: 'image/png', data: png43.toString('base64') } }] } }] });
    },
  });
  const googleSettings = { baseUrl: 'https://generativelanguage.googleapis.com/v1beta', model: 'gemini-3-pro-image-preview', size: '1536x1024', quality: 'auto' };
  await googleMedia.setKey('AIza-test-key', googleSettings);
  const wcGoogleNote = {
    id: '33333333-3333-4333-8333-333333333333',
    platform: 'wechat',
    title: 'Google 4:3 原生比例测试',
    design: { ...applyVisualStyle(null, 'apple-bento', NATIVE_TEMPLATE), aspectRatio: '16:9', wechatFigureRatio: '4:3' },
    pages: [
      { id: 'cover', heading: '封面' },
      { id: 'fig-1', heading: '柱状数据对比', copy: '人工耗时：45分钟\n自动流程：8分钟', template: 'bar' },
    ],
  };
  await googleMedia.generatePage({ note: wcGoogleNote, page: wcGoogleNote.pages[1], settings: googleSettings });
  assert.match(capturedGoogleBody?.contents?.[0]?.parts?.[0]?.text || '', /Target aspect ratio: 4:3\./);
  assert.equal(capturedGoogleBody?.generationConfig?.imageConfig?.aspectRatio, '4:3');

  // 6-item timeline / card anti-crowding + zero-duplication guardrails
  const sixItemNote = {
    id: 'six-item-1',
    platform: 'wechat',
    design: { ...applyVisualStyle(null, 'apple-bento', NATIVE_TEMPLATE), aspectRatio: '2.35:1', wechatFigureRatio: '4:3' },
    pages: [
      { id: 'c', heading: '封面' },
      {
        id: 't6',
        heading: '六次降本，六次换人',
        copy: '汉代算筹：摆棍练数年\n明清钱庄：口诀标准化\n1614年：纳皮尔对数表\n17世纪：帕斯卡机械机\n1890年：穿孔卡片普查\n1946年后：电子管到集成电路',
        template: 'timeline',
      },
    ],
  };
  const sixPrompt = nativeImagePrompt(sixItemNote, sixItemNote.pages[1]);
  assert.ok(sixPrompt.includes('OUTER UNPRINTED GALLERY MAT BORDER'));
  assert.ok(sixPrompt.includes('ZERO DUPLICATION'));
  assert.ok(sixPrompt.includes('2-row × 3-column (2×3) grid'));
});

test('Apple Bento Dual-Layer Hybrid mode smartly routes cover/concept vs data charts and composites squircle AI art across 3:4/4:3/2.35:1', async () => {
  for (const key of ['modeHybridShort', 'modeHybridBadge', 'hybridModeHelp', 'hybridRouteAiArt', 'hybridRouteLocalChart', 'hybridGenerateArtBtn', 'hybridArtReadyBadge', 'hybridComposeAllBtn', 'hybridGenerateMissingBtn', 'hybridGenerateNextBtn']) {
    assert.ok(dictionaries.zh[key], `missing zh key ${key}`);
    assert.ok(dictionaries.en[key], `missing en key ${key}`);
  }

  // 1. Smart per-page routing: cover + cards need AI hero art; bar/comparison/flow stay $0 local charts unless targeted explicitly
  const hybridNote = {
    id: '44444444-4444-4444-8444-444444444444',
    platform: 'xiaohongshu',
    title: 'Apple Bento 双层合成本测试',
    design: applyVisualStyle(null, 'apple-bento', HYBRID_TEMPLATE),
    pages: [
      { id: 'p1', heading: '把复杂思考装进极简模块', copy: '定位：少即是多\n结构：40% 留白秩序', template: 'cover', imagePrompt: 'Frosted white ceramic cube balanced on brushed aluminum cylinder in soft studio light' },
      { id: 'p2', heading: '核心指标对比', copy: '手工拼装：45分钟\nApple 工作流：7分钟', template: 'bar' },
      { id: 'p3', heading: '三档适用边界', copy: 'medium：人在旁边改\nhigh：默认主力\nxhigh：架构深推 +72%', template: 'comparison' },
      { id: 'p4', heading: '为什么这套工作流更稳', copy: '结构清晰：一页一个核心观点\n视觉统一：零崩字苹方排版', template: 'cards', imagePrompt: 'Minimalist glass prism refracting soft blue beam on matte studio paper' },
    ],
  };

  assert.equal(pageNeedsAiArt(hybridNote, hybridNote.pages[0]), true);
  assert.equal(pageNeedsAiArt(hybridNote, hybridNote.pages[1]), false);
  assert.equal(pageNeedsAiArt(hybridNote, hybridNote.pages[2]), false);
  assert.equal(pageNeedsAiArt(hybridNote, hybridNote.pages[3]), true);

  const imgQueue = selectRenderPages(hybridNote, 'images', { missingOnly: true });
  assert.deepEqual(imgQueue.map(p => p.id), ['p1', 'p4']);
  const explicitOverride = selectRenderPages(hybridNote, 'images', { pageId: 'p2', missingOnly: true });
  assert.deepEqual(explicitOverride.map(p => p.id), ['p2']);
  const composeQueue = selectRenderPages(hybridNote, 'compose', { missingOnly: true });
  assert.equal(composeQueue.length, 4);

  // 2. Hybrid art prompt strictly forbids text & 3D CGI and describes authentic optical daylight photography
  const artPrompt = hybridArtPrompt(hybridNote, hybridNote.pages[0]);
  assert.match(artPrompt, /No text/i);
  assert.match(artPrompt, /#F5F5F7/);
  assert.match(artPrompt, /Hasselblad X2D/);
  assert.equal(/3D|glassmorphic|prism/i.test(artPrompt.replace('no 3D CGI renders', '')), false);

  // 3. End-to-end dual-layer compose across XHS 3:4, WeChat 2.35:1 cover, and WeChat 4:3 inline figure + local chart without rawAssetId
  const artCanvas = createCanvas(1536, 1024);
  const actx = artCanvas.getContext('2d');
  actx.fillStyle = '#E8EEF5';
  actx.fillRect(0, 0, 1536, 1024);
  actx.fillStyle = '#0071E3';
  actx.beginPath();
  actx.arc(768, 512, 220, 0, Math.PI * 2);
  actx.fill();
  const artPng = Buffer.from(await artCanvas.encode('png'));

  const creds = createMemoryCredentials();
  const assets = new Map();
  const media = createMediaService({ credentials: creds }, {
    saveAsset: async a => { assets.set(a.id, a); },
    getAsset: async id => assets.get(id),
    fetchImpl: async () => Response.json({ data: [{ b64_json: artPng.toString('base64') }] }),
  });
  const imgSettings = { baseUrl: 'https://api.example.com/v1', model: 'gpt-image-1', size: '1024x1536', quality: 'auto' };
  await media.setKey('sk-hybrid-test', imgSettings);

  // Generate AI hero art for p1 (cover) and composite into 3:4 XHS Bento plate (1242x1656)
  const rawCover = await media.generatePage({ note: hybridNote, page: hybridNote.pages[0], settings: imgSettings });
  assert.equal(rawCover.generation.mode, HYBRID_TEMPLATE);
  const compCover = await media.composePage({ note: hybridNote, page: { ...hybridNote.pages[0], rawAssetId: rawCover.id } });
  assert.equal(compCover.width, 1242);
  assert.equal(compCover.height, 1656);
  assert.equal(compCover.generation.mode, HYBRID_TEMPLATE);

  // Compose p2 (bar chart) locally with ZERO rawAssetId
  const compChart = await media.composePage({ note: hybridNote, page: hybridNote.pages[1] });
  assert.equal(compChart.width, 1242);
  assert.equal(compChart.height, 1656);

  // WeChat 2.35:1 cover + 4:3 inline artwork composite cleanly via renderEditorialPage
  const wcHybrid = {
    ...hybridNote,
    platform: 'wechat',
    design: { ...applyVisualStyle(null, 'apple-bento', HYBRID_TEMPLATE), aspectRatio: '2.35:1', wechatFigureRatio: '4:3', wechatTheme: 'tingfeng-vermilion' },
  };
  const wcCoverBuf = await renderEditorialPage(wcHybrid, wcHybrid.pages[0], { aiArtBytes: artPng });
  assert.equal(wcCoverBuf.readUInt32BE(16), 1800);
  assert.equal(wcCoverBuf.readUInt32BE(20), 766);
  const wcFigBuf = await renderEditorialPage(wcHybrid, wcHybrid.pages[3], { aiArtBytes: artPng });
  assert.equal(wcFigBuf.readUInt32BE(16), 1440);
  assert.equal(wcFigBuf.readUInt32BE(20), 1080);

  // 4. store.js create accepts optional Apple Bento design and exposes appleBentoHybrid capability
  const storeCreds = createMemoryCredentials();
  const svc = new StudioService(createMemoryStorageDomain(), { credentials: storeCreds, media });
  await svc.initialize();
  const stateOut = await svc.operate({ action: 'state' });
  assert.equal(stateOut.settings?.capabilities?.appleBentoHybrid, true);
  const createdRes = await svc.operate({
    action: 'create',
    platform: 'wechat',
    title: 'Apple 默认体验测试',
    design: { ...applyVisualStyle(null, 'apple-bento', HYBRID_TEMPLATE), aspectRatio: '2.35:1', wechatFigureRatio: '4:3', wechatTheme: 'tingfeng-vermilion' },
  });
  assert.equal(createdRes.note.design.template, HYBRID_TEMPLATE);
  assert.equal(createdRes.note.design.wechatFigureRatio, '4:3');
});

test('editorial.js anti-overflow: dense Apple Bento 4:3/16:9/3:4 comparisons, cards, flows, and dense reading never throw text-overflow', async () => {
  const denseComparisonNote = {
    id: 'cmp-overflow-1',
    platform: 'wechat',
    title: '思考档位与架构选择全指南',
    design: { ...applyVisualStyle(null, 'apple-bento', EDITORIAL_TEMPLATE), aspectRatio: '4:3', wechatFigureRatio: '4:3', brandMark: 'AI Engineering Lab' },
    pages: [
      { id: 'c0', heading: '封面' },
      {
        id: 'c1',
        heading: '思考档位：medium、high、xhigh 怎么选？附长文本极限防溢出边界压力测试',
        copy: 'medium（快速迭代档）：人在旁边快速来回、盯着改边界条件和单文件样式微调时最省时，通常不需要长时间深推。\nhigh（日常编码默认档）：适合日常代码开发、Tool Calling、多文件联动修改与常规 PR 审查，成本与准确率最均衡。\nxhigh（深度架构推理档）：架构重构、疑难并发 Bug 调试、复杂评测体系搭建，单任务成本约 +72% 但一次做对。\n配对：规划者 Neon · 执行者 Hydrogen（高频任务默认 high，复杂重构切 xhigh）',
        template: 'comparison',
      },
      {
        id: 'c2',
        heading: '四张极高密度对比卡片：Apple Keynote Dark + 截断保护验证',
        copy: '核心引擎：本地百万像素级 Canvas 引擎直接绘制矢量图形与中英混排，彻底告别端到端生图常见的糊字、缺笔画与错位。\n双层合成：仅在封面与概念配图页请求无字 3D/磨砂苹果主视觉，数据与对比页坚持零成本高清本地图表。\n一步出片：确认付费扣款后自动接管轮询、自动采纳原图并触发双层合成，再也不用手动跳转多个标签页来回点击。\n全端适配：同一套文稿无缝输出小红书 3:4 竖版卡片与公众号 2.35:1 封面 + 4:3 内文插图，开箱即发。',
        template: 'cards',
      },
      {
        id: 'c3',
        heading: '五步自动化闭环链路：从灵感触发到 ZIP 与公众号草稿箱全链路直通',
        copy: '01 · 选题灵感\n捕捉热点趋势、竞品爆文与个人素材库观点，提炼反常识强钩子\n02 · 正文精编\n生成长文与分镜大纲，自动去 AI 味、注入真实细节并检查字数节奏\n03 · 视觉统一\n一排直选 Apple Bento 等 16 套高审美风格，实时调整留白、比例与配色\n04 · 智能出图\n数据图零费秒出，主视觉一键 AI 生成并在单次确认后自动采纳合成\n05 · 审稿发布\n对照平台清单一键导出高清 ZIP、复制富文本或直推公众号草稿箱',
        template: 'flow',
      },
    ],
  };

  for (let i = 1; i < denseComparisonNote.pages.length; i++) {
    const png = await renderEditorialPage(denseComparisonNote, denseComparisonNote.pages[i], { aspectRatio: '4:3' });
    assert.ok(Buffer.isBuffer(png) && png.length > 20_000, `Expected non-empty 4:3 PNG for dense page ${i}`);
    assert.equal(png.subarray(0, 4).toString('hex'), '89504e47');
  }

  // Test 16:9 flow diagram
  const flow169 = await renderEditorialPage({
    ...denseComparisonNote,
    design: { ...applyVisualStyle(null, 'apple-keynote', EDITORIAL_TEMPLATE), aspectRatio: '16:9', wechatFigureRatio: '16:9' },
  }, denseComparisonNote.pages[3], { aspectRatio: '16:9' });
  assert.ok(Buffer.isBuffer(flow169) && flow169.length > 20_000);

  // Test 3:4 dense portrait comparison + ultra-dense reading paragraph fallback (no text-overflow throw!)
  const portraitNote = {
    id: 'xhs-dense-1',
    platform: 'xiaohongshu',
    title: '3:4 极密文本防溢出测试',
    design: applyVisualStyle(null, 'apple-bento', EDITORIAL_TEMPLATE),
    pages: [
      { id: 'p1', heading: '高密度小红书竖版极限压力测试（标题超长时自动缩字换行不报错）', copy: '第一条极端超长文案测试：很多朋友问为什么以前用固定字号排版经常报错或者文字直接掉出边框，核心原因是当正文超过两百字时，字号只降到三十二像素根本放不下。\n第二条极端超长文案测试：现在我们给排版引擎加入了多级弹性字号下探、局部图框裁切保护以及超长文本末位优雅省略号截断，确保无论文案有多长都不会撑破白色圆角卡片。\n第三条极端超长文案测试：同时在多栏比较卡片和四宫格卡片里也会预留底部统计指标区与胶囊标签左右内边距，再也不会把右边的“选”字和边缘卡片切掉。', template: 'editorial' },
    ],
  };
  const xhsPng = await renderEditorialPage(portraitNote, portraitNote.pages[0], { aspectRatio: '3:4' });
  assert.ok(Buffer.isBuffer(xhsPng) && xhsPng.length > 20_000);
});

test('model.confirmAndFinishImages executes strict userAction confirm -> poll -> adopt -> auto-compose in one click', async () => {
  const note = {
    id: 'note-fin-1',
    revision: 1,
    platform: 'xiaohongshu',
    status: 'writing',
    title: '一步出片测试',
    titles: [],
    idea: '测试',
    body: '正文内容',
    topics: [],
    design: applyVisualStyle(null, 'apple-bento', HYBRID_TEMPLATE),
    pages: [{ id: 'p1', heading: '封面', copy: '核心内容', template: 'cover', imagePrompt: 'clean cube' }],
  };
  const calls = [];
  let imgReadCount = 0;
  let compReadCount = 0;
  const imgRunAwaiting = {
    id: 'run-img-1',
    noteId: note.id,
    stage: 'images',
    status: 'awaiting-confirm',
    baseRevision: 1,
    createdAt: '2026-11-27T05:00:00.000Z',
    updatedAt: '2026-11-27T05:00:00.000Z',
    input: { snapshot: { note, image: { model: 'gemini-test', baseUrl: 'https://api.test', quality: 'auto' }, requests: [{ pageId: 'p1', prompt: 'cube', model: 'gemini-test', size: '1024x1365', n: 1 }] } },
  };
  const compRunQueued = { id: 'run-comp-1', noteId: note.id, stage: 'compose', status: 'running', baseRevision: 2, createdAt: '2026-11-27T05:01:00.000Z', updatedAt: '2026-11-27T05:01:00.000Z' };
  const fakeWindow = {
    addEventListener() {},
    removeEventListener() {},
    setInterval: () => 0,
    clearInterval() {},
  };
  const prevWin = globalThis.window;
  globalThis.window = fakeWindow;
  try {
    const model = createStudioModel(async body => {
      calls.push(body);
      if (body.action === 'state') {
        return { notes: [note], accounts: [], runs: [imgRunAwaiting], settings: { capabilities: { appleBentoHybrid: true } }, secrets: { imageApiKey: true } };
      }
      if (body.action === 'read' && body.id === note.id) {
        return { note: structuredClone(note) };
      }
      if (body.action === 'images.confirm') {
        assert.equal(body.userAction, true);
        return { run: { ...imgRunAwaiting, status: 'running' } };
      }
      if (body.action === 'run.read' && body.id === 'run-img-1') {
        imgReadCount++;
        if (imgReadCount >= 2) {
          return {
            run: {
              ...imgRunAwaiting,
              status: 'completed',
              result: { pages: [{ id: 'p1', heading: '封面', copy: '核心内容', rawAssetId: 'raw-1' }] },
            },
          };
        }
        return { run: imgRunAwaiting };
      }
      if (body.action === 'run.adopt' && body.id === 'run-img-1') {
        note.revision = 2;
        note.pages[0].rawAssetId = 'raw-1';
        return { note: structuredClone(note) };
      }
      if (body.action === 'run.start' && body.stage === 'compose') {
        return { run: compRunQueued };
      }
      if (body.action === 'run.read' && body.id === 'run-comp-1') {
        compReadCount++;
        return {
          run: {
            ...compRunQueued,
            status: 'completed',
            result: { pages: [{ id: 'p1', heading: '封面', copy: '核心内容', rawAssetId: 'raw-1', assetId: 'final-1' }] },
          },
        };
      }
      if (body.action === 'run.adopt' && body.id === 'run-comp-1') {
        note.revision = 3;
        note.pages[0].assetId = 'final-1';
        return { note: structuredClone(note) };
      }
      return {};
    });
    await model.refresh();
    const out = await model.confirmAndFinishImages('run-img-1');
    assert.ok(out?.note, 'Expected finished note after confirmAndFinishImages');
    assert.equal(out.note.pages[0].rawAssetId, 'raw-1');
    assert.equal(out.note.pages[0].assetId, 'final-1');
    assert.ok(calls.some(c => c.action === 'images.confirm' && c.userAction === true));
    assert.ok(calls.some(c => c.action === 'run.start' && c.stage === 'compose'));
    model.dispose();
  } finally {
    if (prevWin === undefined) delete globalThis.window;
    else globalThis.window = prevWin;
  }
});

test('bespoke AI art direction tailors visual identity & slides from prose without stock template collisions', async () => {
  const stockNote = {
    id: 'stock-1',
    platform: 'xiaohongshu',
    design: applyVisualStyle(null, 'apple-bento', NATIVE_TEMPLATE),
    pages: [{ id: 'p1', heading: '测试标题', copy: '常规文案', template: 'comparison' }],
  };
  assert.equal(isBespokeDesign(stockNote), false);

  const bespokeStyleText = '温暖胶片纪实摄影搭配无涂布棉纸质感，低饱和焦糖褐与米白留白，自然窗光侧影与清瘦宋体排字，像《Kinfolk》纸本食谱特辑。';
  const bespokeNote = {
    id: 'bespoke-1',
    platform: 'xiaohongshu',
    title: '周末慢炖一锅冬阴功汤的小确幸',
    design: {
      template: NATIVE_TEMPLATE,
      style: bespokeStyleText,
      palette: ['#F7F2EA', '#231F1D', '#C45A32'],
    },
    pages: [
      {
        id: 'b1',
        heading: '周末慢炖一锅热汤',
        copy: '备料清单：南姜、香茅、柠檬叶、草菇与鲜虾',
        imagePrompt: '斜上方自然晨光落在浅米色棉纸排版与一只手工粗陶炖锅旁的新鲜柠檬叶上，顶部留40%干净负空间摆放大字标题',
      },
    ],
  };
  assert.equal(isBespokeDesign(bespokeNote), true);

  const bespokePrompt = nativeImagePrompt(bespokeNote, bespokeNote.pages[0]);
  assert.ok(bespokePrompt.includes(bespokeStyleText));
  assert.ok(bespokePrompt.includes('#C45A32'));
  assert.ok(bespokePrompt.includes('斜上方自然晨光落在浅米色棉纸排版'));
  assert.ok(bespokePrompt.includes('>=10% empty outer frame margins'));
  assert.ok(bespokePrompt.includes('PRINTED TEXT IS DATA'));
  assert.equal(bespokePrompt.includes('stepped horizontal'), false);
  assert.equal(bespokePrompt.includes('Apple.com Product Bento Grid'), false);

  // validateCandidate('design') preserves bespoke style/palette and lets AI tailor slides from body-only note
  const bodyOnlyNote = {
    id: 'body-only-1',
    platform: 'xiaohongshu',
    title: '为什么老工程师写代码从不急着开写',
    body: '先画清数据流向和边界异常，再动手写第一行代码，往往能省掉 80% 的返工。',
    design: applyVisualStyle(null, 'apple-bento', NATIVE_TEMPLATE),
    pages: [],
  };
  const aiDesignCandidate = {
    design: {
      template: NATIVE_TEMPLATE,
      style: '冷静工程师手稿纸质感：暖灰方格草图纸面、深石板墨色铅笔示意图与单一钴蓝荧光标注，像高级工程架构笔记本。',
      palette: ['#F4F3EF', '#1C2026', '#2457D6'],
    },
    pages: [
      {
        id: 't1',
        heading: '先画图，再写第一行代码',
        copy: '资深工程师开写前只花 10 分钟做 3 个动作，省掉 80% 返工',
        imagePrompt: '暖灰建筑工程方格草图纸上方大字标题，下半部占50%画一张手绘钴蓝钢笔系统流程图：输入约束→状态机→边界校验，四周留足12%呼吸空白',
      },
      {
        id: 't2',
        heading: '三步开写前检查清单',
        copy: '01 画清状态流转\n02 列出最坏失败路径\n03 约定函数输入输出契约',
        imagePrompt: '左侧三行铅笔编号清单带手绘勾选框，右侧占45%配钢笔特写与方格笔记本实拍小景，极简干净无多余边框',
      },
    ],
  };
  const validated = validateCandidate('design', aiDesignCandidate, { stage: 'design', input: {}, snapshot: { note: bodyOnlyNote } });
  assert.equal(validated.design.template, NATIVE_TEMPLATE);
  assert.equal(validated.design.style, aiDesignCandidate.design.style);
  assert.deepEqual(validated.design.palette, aiDesignCandidate.design.palette);
  assert.equal(validated.pages.length, 2);

  // Store accepts stage: 'design' on a saved body-only note (pages: []), while still rejecting completely empty note
  const svc = new StudioService(createMemoryStorageDomain(), { credentials: createMemoryCredentials() });
  await svc.initialize();
  const emptyRes = await svc.operate({ action: 'create', title: '' });
  await assert.rejects(svc.operate({ action: 'run.start', stage: 'design', noteId: emptyRes.note.id }), { code: 'invalid-input' });
  const richCreated = await svc.operate({ action: 'create', title: '有正文即可策划' });
  const richUpdated = await svc.operate({ action: 'update', id: richCreated.note.id, revision: richCreated.note.revision, patch: { body: '真实的一手思考正文内容，足够 AI 直接策划整组图文排版。' } });
  const runStarted = await svc.operate({ action: 'run.start', stage: 'design', noteId: richUpdated.note.id });
  assert.equal(runStarted.run.stage, 'design');
});

test('Option 2 convergence: removes video modules, migrates legacy video notes/accounts, and builds spoken storyboard Markdown', async () => {
  await assert.rejects(fs.stat(path.join(process.cwd(), 'src', 'video.js')));
  await assert.rejects(fs.stat(path.join(process.cwd(), 'src', 'tts.js')));

  assert.deepEqual(PLATFORMS, ['xiaohongshu', 'wechat']);
  assert.equal(requestSchema.safeParse({ action: 'video.tts', text: 'hello' }).success, false);
  assert.equal(requestSchema.safeParse({ action: 'create', platform: 'video', title: 'legacy' }).success, false);
  assert.equal(requestSchema.safeParse({ action: 'run.start', stage: 'full', platform: 'video', brief: 'legacy' }).success, false);
  assert.equal(requestSchema.safeParse({ action: 'account.save', account: { platform: 'video' } }).success, false);

  const domain = createMemoryStorageDomain();
  const legacyNoteId = crypto.randomUUID();
  const legacyAcctId = crypto.randomUUID();
  const legacyRunId = crypto.randomUUID();
  const legacyVersionId = crypto.randomUUID();
  const nowIso = new Date().toISOString();
  const legacyNoteRecord = {
    id: legacyNoteId,
    platform: 'video',
    title: '历史视频草稿',
    idea: 'old idea',
    body: '第一段口播内容。\n\n第二段行动建议。',
    digest: '',
    author: '',
    status: 'writing',
    revision: 1,
    createdAt: nowIso,
    updatedAt: nowIso,
    topics: [],
    titles: [],
    design: { template: 'motion-video-v1', style: 'obsidian-gold', palette: ['#101112', '#F4EEDF', '#FFA348'], aspectRatio: '16:9' },
    pages: [
      { id: 'p1', heading: '为什么做口播脚本', copy: '三句话讲清', narration: '先抛痛点再给动作。' },
      { id: 'p2', heading: '实操清单', copy: '第一步列提纲\n第二步直接开拍' },
    ],
  };
  const legacyAcctRecord = {
    id: legacyAcctId,
    name: 'Video Legacy',
    field: 'AI',
    audience: 'Creators',
    voice: 'Direct',
    visualStyle: 'Clean',
    pillars: ['AI'],
    revision: 1,
    platform: 'video',
    signature: '点赞收藏，我们下期见。',
  };
  const legacyRunRecord = {
    id: legacyRunId,
    noteId: legacyNoteId,
    accountId: legacyAcctId,
    stage: 'full',
    status: 'running',
    progress: 35,
    message: 'Legacy video run in progress',
    createdAt: nowIso,
    updatedAt: nowIso,
    inputHash: 'legacy-hash',
    input: { platform: 'video', brief: '旧视频任务' },
    snapshot: {
      note: legacyNoteRecord,
      account: legacyAcctRecord,
      settings: { revision: 1, image: { baseUrl: 'https://api.openai.com/v1', model: 'gpt-image-1', size: '1024x1536', quality: 'auto' }, text: { provider: '', model: '' } },
    },
  };
  const legacyVersionRecord = {
    id: legacyVersionId,
    noteId: legacyNoteId,
    note: legacyNoteRecord,
    createdAt: nowIso,
    label: 'Legacy Video Checkpoint',
  };

  assert.equal(domainSpec.tables.notes.valueSchema.safeParse(legacyNoteRecord).success, true);
  assert.equal(domainSpec.tables.accounts.valueSchema.safeParse(legacyAcctRecord).success, true);
  assert.equal(domainSpec.tables.runs.valueSchema.safeParse(legacyRunRecord).success, true);
  assert.equal(domainSpec.tables.versions.valueSchema.safeParse(legacyVersionRecord).success, true);

  await domain.table('notes').put(legacyNoteId, legacyNoteRecord);
  await domain.table('accounts').put(legacyAcctId, legacyAcctRecord);
  await domain.table('runs').put(legacyRunId, legacyRunRecord);
  await domain.table('versions').put(legacyVersionId, legacyVersionRecord);

  const svc = new StudioService(domain, { credentials: createMemoryCredentials() });
  await svc.initialize();
  try {
    const stateOut = await svc.operate({ action: 'state' });
    const { note: migratedNote } = await svc.operate({ action: 'read', id: legacyNoteId });
    const migratedAcct = stateOut.accounts.find(a => a.id === legacyAcctId);
    const migratedRun = stateOut.runs.find(r => r.id === legacyRunId);
    assert.equal(migratedNote.platform, 'xiaohongshu');
    assert.equal(migratedNote.design.template, NATIVE_TEMPLATE);
    assert.equal(migratedNote.design.aspectRatio, '3:4');
    assert.equal(migratedAcct.platform, 'all');
    assert.equal(migratedRun.status, 'interrupted');
    assert.equal(migratedRun.platform, 'xiaohongshu');

    const restoredLegacy = await svc.operate({
      action: 'versions.restore',
      id: legacyVersionId,
      revision: migratedNote.revision,
    }, { caller: 'ui', userAction: true });
    assert.equal(restoredLegacy.note.platform, 'xiaohongshu');
    assert.equal(restoredLegacy.note.design.template, NATIVE_TEMPLATE);
    assert.equal(restoredLegacy.note.design.aspectRatio, '3:4');

    const { settings } = await svc.operate({ action: 'settings.read' });
    assert.equal(settings.capabilities.motionVideo, undefined);
    assert.equal(settings.capabilities.longVideo, undefined);
    assert.equal(settings.capabilities.videoTts, undefined);

    const spoken = buildSpokenStoryboardMarkdown(migratedNote, migratedAcct);
    assert.equal(spoken.title, '历史视频草稿');
    assert.ok(spoken.beats.length >= 2);
    assert.ok(spoken.charCount > 0 && spoken.estSeconds > 0);
    assert.match(spoken.markdown, /^# 《历史视频草稿》60 秒口播分镜稿/);
    assert.match(spoken.markdown, /## 分镜节奏表/);
    assert.match(spoken.spokenText, /第一步列提纲/);
  } finally {
    await svc.close();
  }
});

test('Conversational prose mode (prose.chat & prose.extractMeta) writes pure Markdown without JSON handcuffs and supports 8000+ word WeChat articles', async () => {
  assert.equal(WECHAT_LIMITS.bodyMax, 16000);
  const wc8000Req = requestedBodyLength({ input: { platform: 'wechat', brief: '写一篇 8000 字深度公众号长文' } });
  assert.ok(wc8000Req && wc8000Req.target === 8000 && wc8000Req.max >= 10000);

  // 1. parseProseMarkdown handles fenced markdown, # title, trailing XHS tags & WeChat fallback digest
  const parsedXhs = parseProseMarkdown('```markdown\n# 别再盲目存书签\n\n第一件事先把本周用得上的三条拎出来。\n\n#知识管理 #效率工具\n```', { platform: 'xiaohongshu' });
  assert.equal(parsedXhs.title, '别再盲目存书签');
  assert.equal(parsedXhs.body, '第一件事先把本周用得上的三条拎出来。');
  assert.deepEqual(parsedXhs.topics, ['知识管理', '效率工具']);

  const parsedWc = parseProseMarkdown('# 深度：工具越少越高效\n\n## 一、缘起\n\n很多团队的文件夹越建越厚，真正能检索到答案的时间却翻倍了。', { platform: 'wechat' });
  assert.equal(parsedWc.title, '深度：工具越少越高效');
  assert.ok(parsedWc.digest.includes('很多团队的文件夹越建越厚'));

  // 2. Mock DSH Agents: verify prose.chat sends ZERO outputSchema / JSON rules, supports 8500+ char WeChat & multi-turn revision
  const calls = [];
  const fakeAgents = {
    async create({ sessionId, setup, agentOptions }) {
      let sysText = '';
      let reply = '';
      const agentCtx = {
        tools: { restrict() {}, guard() {} },
        systemPrompt: { suppressRuntimeContext() {}, section(s) { sysText = s.text; } },
        on() {},
      };
      const fakeAgent = { model: { select() {} }, followup(msg) {}, async whenIdle() {}, cancel() {}, session: {} };
      setup(agentCtx, fakeAgent);
      return {
        agent: {
          ...fakeAgent,
          followup(msg) {
            const userText = msg.content[0].text;
            calls.push({ sessionId, sysText, userText, maxTokens: agentOptions?.maxTokens });
            if (sessionId.includes('extract-meta')) {
              reply = JSON.stringify({
                title: '为什么 8000 字长文总卡在半路',
                titles: ['为什么 8000 字长文总卡在半路', '真正写透一件事，其实不能填表格', '别让模板扼杀你的表达欲'],
                digest: '把正文写作和结构化拆解彻底分开，长文才能写得既透彻又有活人感。',
                topics: ['长文写作', '公众号排版', '内容创作'],
              });
            } else if (userText.includes('【当前正文】')) {
              reply = '# 优化后的深透长文\n\n第一段直接改得更锋利了。\n\n' + '细节展开。'.repeat(120);
            } else {
              reply = '# 为什么工具越多反而越焦虑\n\n## 一、真实场景里的失控\n\n' + '当团队每天新增上百条碎片文档时，真正稀缺的不是存储空间，而是可信的一句话结论。'.repeat(210);
            }
          },
          session: {
            snapshotEvents() {
              return [
                { type: 'assistant/message', data: { interrupted: false, message: { content: [{ type: 'text', text: reply }] } } },
                { type: 'turn/end', data: { reason: { kind: 'completed' } } },
              ];
            },
          },
        },
        async dispose() {},
      };
    },
  };
  const ai = createAIService({
    agents: fakeAgents,
    agentDefaultModel: { currentSelection: () => ({ provider: 'mock', model: 'mock-text' }) },
    llm: { async resolveModelInfo() { return { reasoning: { efforts: [{ id: 'high' }] } }; } },
    sessionPersistence: { async flush() {} },
  });

  const svc = new StudioService(createMemoryStorageDomain(), { ai, credentials: createMemoryCredentials() });
  await svc.initialize();
  try {
    const { settings } = await svc.operate({ action: 'settings.read' });
    assert.equal(settings.capabilities.proseChat, true);

    const { note } = await svc.operate({ action: 'create', platform: 'wechat', title: '' }, { caller: 'ui', userAction: true });
    const model = createStudioModel(payload => svc.operate(payload, { caller: 'ui', userAction: true }));

    // Turn 1: fresh 8500+ word WeChat essay via proseChat
    const draft1 = await model.proseChat({
      noteId: note.id,
      platform: 'wechat',
      instruction: '写一篇 8000 字公众号深度长文分析工具焦虑',
    });
    assert.equal(calls.length, 1);
    assert.equal(/outputSchema|JSON\.stringify/.test(calls[0].sysText), false, 'proseChat system prompt must not mandate JSON');
    assert.equal(/outputSchema/.test(calls[0].userText), false, 'proseChat user prompt must be plain text without JSON schema');
    assert.ok(calls[0].maxTokens >= 24576);
    assert.equal(draft1.title, '为什么工具越多反而越焦虑');
    assert.ok(Array.from(draft1.body).length > 8000, `Expected >8000 chars body, got ${Array.from(draft1.body).length}`);

    // Turn 2: multi-turn refinement on user's current body
    const draft2 = await model.proseChat({
      noteId: note.id,
      platform: 'wechat',
      currentTitle: draft1.title,
      currentBody: draft1.body,
      instruction: '把开头改得更锋利一点',
      history: [{ role: 'user', content: '写一篇 8000 字公众号深度长文分析工具焦虑' }],
    });
    assert.equal(calls.length, 2, 'Refinement runs in 1 single call without silent auto-repair');
    assert.ok(calls[1].userText.includes('【当前正文】'));
    assert.equal(draft2.title, '优化后的深透长文');

    // Step 1 post-draft meta extraction leaves body prose 100% untouched
    const metaRes = await model.extractProseMeta(note.id, {
      platform: 'wechat',
      title: draft2.title,
      body: draft2.body,
    });
    assert.equal(metaRes.meta.titles.length, 3);
    assert.ok(metaRes.meta.digest.includes('长文'));
    assert.equal(metaRes.meta.body, undefined);
    model.dispose();
  } finally {
    await svc.close();
  }
});

test('Task prompt transparency: retryRunInput preserves platform/modes and applies overrides cleanly', () => {
  const baseRun = {
    id: 'run-base-1',
    stage: 'full',
    platform: 'wechat',
    noteId: 'note-1',
    accountId: 'acct-1',
    input: {
      stage: 'full',
      platform: 'wechat',
      brief: '原选题：为什么 8000 字长文容易写散',
      instruction: '第一版语气更克制',
      materials: '原始参考资料 A',
      pageCount: 6,
      recipe: 'explainer',
      liveSearch: true,
      creativeMode: 'free',
      visualMode: 'hybrid',
    },
  };

  const preserved = retryRunInput(baseRun);
  assert.equal(preserved.stage, 'full');
  assert.equal(preserved.platform, 'wechat');
  assert.equal(preserved.brief, '原选题：为什么 8000 字长文容易写散');
  assert.equal(preserved.instruction, '第一版语气更克制');
  assert.equal(preserved.materials, '原始参考资料 A');
  assert.equal(preserved.pageCount, 6);
  assert.equal(preserved.recipe, 'explainer');
  assert.equal(preserved.liveSearch, true);
  assert.equal(preserved.creativeMode, 'free');
  assert.equal(preserved.visualMode, 'hybrid');

  const edited = retryRunInput(baseRun, {
    brief: '新选题：为什么 8000 字深度长文不要填表格',
    instruction: '加入真实案例并保持口语化',
    materials: '',
    pageCount: 8,
  });
  assert.equal(edited.brief, '新选题：为什么 8000 字深度长文不要填表格');
  assert.equal(edited.instruction, '加入真实案例并保持口语化');
  assert.equal(edited.materials, '');
  assert.equal(edited.pageCount, 8);
  assert.equal(edited.platform, 'wechat');
  assert.equal(edited.recipe, 'explainer');
  assert.equal(edited.creativeMode, 'free');
  assert.equal(edited.visualMode, 'hybrid');

  // Falls back to top-level run.platform if run.input omitted platform
  const topLevelPlat = retryRunInput({ stage: 'draft', platform: 'xiaohongshu', input: { stage: 'draft', brief: '测试' } });
  assert.equal(topLevelPlat.platform, 'xiaohongshu');
});

test('Task prompt transparency: cancel queued/running task -> readRun exposes initial input -> edit & re-run succeeds', async () => {
  const storage = createMemoryStorageDomain();
  const capturedTopics = [];
  let releaseFirstCall = null;
  let firstCallStartedResolve = null;
  const firstCallStarted = new Promise(resolve => { firstCallStartedResolve = resolve; });
  let callIdx = 0;

  const fakeAgents = {
    async create({ setup }) {
      const agentCtx = {
        tools: { restrict() {}, guard() {} },
        systemPrompt: { suppressRuntimeContext() {}, section() {} },
        on() {},
      };
      let reply = '';
      const fakeAgent = {
        model: { select() {} },
        followup(msg) {
          callIdx += 1;
          const userText = msg.content[0].text;
          capturedTopics.push(userText);
          if (callIdx === 1) {
            firstCallStartedResolve?.();
            return;
          }
          reply = JSON.stringify({
            topics: [
              {
                id: 'topic-rerun-1',
                title: '为什么对话式写作比填表更好',
                angle: '对比结构化填空与对话式长文在8000字创作中的真实手感差异',
                audience: '公众号深度作者',
                reason: '直接拆解创作者卡壳根源，给出可落地的写作流程对比',
                outline: ['先讲真实创作中的卡壳场景', '对比对话模式与分步约束差异'],
              },
            ],
          });
        },
        async whenIdle() {
          if (callIdx === 1) {
            await new Promise((resolve, reject) => {
              releaseFirstCall = { resolve, reject };
            });
          }
        },
        async cancel() {
          releaseFirstCall?.resolve();
        },
        session: {
          snapshotEvents() {
            return [
              { type: 'assistant/message', data: { interrupted: false, message: { content: [{ type: 'text', text: reply }] } } },
              { type: 'turn/end', data: { reason: { kind: 'completed' } } },
            ];
          },
        },
      };
      setup(agentCtx, fakeAgent);
      return { agent: fakeAgent, async dispose() {} };
    },
  };
  const ai = createAIService({
    agents: fakeAgents,
    agentDefaultModel: { currentSelection: () => ({ provider: 'mock', model: 'mock-text' }) },
    llm: { async resolveModelInfo() { return { reasoning: { efforts: [{ id: 'high' }] } }; } },
    sessionPersistence: { async flush() {} },
  });
  const svc = new StudioService(storage, {
    ai,
    credentials: createMemoryCredentials(),
  });
  await svc.initialize();

  try {
    const model = createStudioModel(payload => svc.operate(payload, { caller: 'ui', userAction: true }));
    await model.refresh();

    const firstStartPromise = model.start({
      stage: 'topics',
      platform: 'wechat',
      brief: '初始选题：AI 写作为什么总有模板味',
      instruction: '避免套话，强调真实工作流',
      materials: '附带素材：上周访谈记录',
      recipe: 'explainer',
      pageCount: 6,
    });
    const run1 = await firstStartPromise;
    assert.ok(run1?.id);

    // Wait briefly until first AI invocation starts so run is live, then cancel it
    await Promise.race([firstCallStarted, new Promise(r => setTimeout(r, 150))]);
    await model.cancelRun(run1.id);
    await svc.runner.wait(run1.id);

    // Read full run detail via run.read and poll briefly until cancelled settles
    let detail = (await model.readRun(run1.id))?.run || model.getState().runDetails[run1.id];
    for (let i = 0; i < 15 && detail?.status !== 'cancelled'; i += 1) {
      await new Promise(r => setTimeout(r, 30));
      detail = (await model.readRun(run1.id))?.run || model.getState().runDetails[run1.id];
    }
    assert.equal(detail?.status, 'cancelled');
    assert.equal(detail.input?.brief, '初始选题：AI 写作为什么总有模板味');
    assert.equal(detail.input?.instruction, '避免套话，强调真实工作流');
    assert.equal(detail.input?.materials, '附带素材：上周访谈记录');
    assert.equal(detail.input?.platform, 'wechat');

    // Edit & Re-run with overrides from the cancelled run detail
    const rerunInput = retryRunInput(detail, {
      brief: '修改后选题：为什么对话式写作比填表更好',
      instruction: '重点对比 8000 字长文控盘感',
    });
    const run2 = await model.start(rerunInput);
    assert.ok(run2?.id && run2.id !== run1.id);

    // Poll until second run settles
    let settled = (await model.readRun(run2.id))?.run || model.getState().runDetails[run2.id];
    for (let i = 0; i < 30 && !['completed', 'failed', 'cancelled'].includes(settled?.status); i += 1) {
      await new Promise(r => setTimeout(r, 40));
      settled = (await model.readRun(run2.id))?.run || model.getState().runDetails[run2.id];
    }
    assert.equal(settled?.status, 'completed');
    assert.equal(settled?.input?.brief, '修改后选题：为什么对话式写作比填表更好');
    assert.equal(settled?.input?.instruction, '重点对比 8000 字长文控盘感');
    assert.equal(settled?.input?.materials, '附带素材：上周访谈记录');
    assert.equal(settled?.input?.platform, 'wechat');
    model.dispose();
  } finally {
    await svc.close();
  }
});

test('Agent-first writing: prose.chat discuss mode, 32k headroom, and prose.cancel mid-flight', async () => {
  const storage = createMemoryStorageDomain();
  const captured = [];
  let releasePending = null;
  let startedResolve = null;
  const pendingStarted = new Promise(resolve => { startedResolve = resolve; });

  const fakeAgents = {
    async create({ sessionId, setup, agentOptions, signal }) {
      let sysText = '';
      let userText = '';
      let reply = '';
      let aborted = false;
      const agentCtx = {
        tools: { restrict() {}, guard() {} },
        systemPrompt: { suppressRuntimeContext() {}, section(s) { sysText = s.text; } },
        on() {},
      };
      const fakeAgent = {
        model: { select() {} },
        followup(msg) {
          userText = msg.content[0].text;
          captured.push({ sessionId, sysText, userText, maxTokens: agentOptions?.maxTokens });
          if (userText.includes('TRIGGER_CANCEL')) {
            startedResolve?.();
            return;
          }
          if (sessionId.includes('discuss')) {
            reply = '我们可以从这三个真实痛点切入：\n1. 先拆开流程耗时\n2. 给出对比决策树';
          } else {
            reply = '# 告别模板化的长文实验\n\n' + '真实叙事细节推演。'.repeat(120);
          }
        },
        async whenIdle() {
          if (userText.includes('TRIGGER_CANCEL')) {
            await new Promise((resolve, reject) => {
              releasePending = { resolve, reject };
              signal?.addEventListener?.('abort', () => { aborted = true; resolve(); }, { once: true });
            });
          }
        },
        cancel() {
          aborted = true;
          releasePending?.resolve();
        },
        session: {
          snapshotEvents() {
            return aborted
              ? []
              : [
                  { type: 'assistant/message', data: { interrupted: false, message: { content: [{ type: 'text', text: reply }] } } },
                  { type: 'turn/end', data: { reason: { kind: 'completed' } } },
                ];
          },
        },
      };
      setup(agentCtx, fakeAgent);
      return { agent: fakeAgent, async dispose() {} };
    },
  };

  const ai = createAIService({
    agents: fakeAgents,
    agentDefaultModel: { currentSelection: () => ({ provider: 'mock', model: 'mock-text' }) },
    llm: { async resolveModelInfo() { return { reasoning: { efforts: [{ id: 'high' }] } }; } },
    sessionPersistence: { async flush() {} },
  });
  const svc = new StudioService(storage, { ai, credentials: createMemoryCredentials() });
  await svc.initialize();

  try {
    const { settings } = await svc.operate({ action: 'settings.read' });
    assert.equal(settings.capabilities.proseDiscuss, true);
    assert.equal(settings.capabilities.proseCancel, true);

    const { note } = await svc.operate({ action: 'create', platform: 'wechat', title: '' }, { caller: 'ui', userAction: true });
    const model = createStudioModel(payload => svc.operate(payload, { caller: 'ui', userAction: true }));

    // 1. Discuss mode returns freeform reply without overwriting body or forcing JSON
    const discussRes = await model.proseChat({
      noteId: note.id,
      platform: 'wechat',
      mode: 'discuss',
      instruction: '先帮我梳理一下大纲角度',
      history: [{ role: 'user', content: '上一轮背景介绍' }],
    });
    assert.equal(discussRes.mode, 'discuss');
    assert.ok(discussRes.reply.includes('三个真实痛点'));
    assert.equal(discussRes.body, '');
    assert.ok(captured[0].userText.includes('【最近对话脉络】'));
    assert.equal(/outputSchema|JSON/.test(captured[0].sysText), false);

    // 2. Write mode uses 32k token budget for WeChat & passes long materials cleanly
    const writeRes = await model.proseChat({
      noteId: note.id,
      platform: 'wechat',
      mode: 'write',
      instruction: '按刚才的讨论写出正文',
      materials: '素材片段。'.repeat(5000),
    });
    assert.equal(writeRes.mode, 'write');
    assert.ok(captured[1].maxTokens >= 32768);
    assert.equal(writeRes.title, '告别模板化的长文实验');

    // 3. In-flight prose.chat can be cancelled cleanly via model.cancelProseChat
    const pendingPromise = model.proseChat({
      noteId: note.id,
      platform: 'wechat',
      mode: 'write',
      instruction: 'TRIGGER_CANCEL 长文请求',
    });
    await Promise.race([pendingStarted, new Promise(r => setTimeout(r, 150))]);
    const cancelledOk = await model.cancelProseChat(note.id);
    assert.equal(cancelledOk, true);
    const pendingRes = await pendingPromise;
    assert.equal(pendingRes?.cancelled, true);

    model.dispose();
  } finally {
    await svc.close();
  }
});

test('P0 segmented 6500-word WeChat long-form: distinct session IDs, Segment 1 checkpoint, resume from Segment 2 without duplicate generation, and explicit failure reasons', async () => {
  const storage = createMemoryStorageDomain();
  const seenSessionIds = new Set();
  const stageLog = [];
  let failSeg2 = true;

  const fakeAgents = {
    async create({ sessionId, setup }) {
      if (seenSessionIds.has(sessionId)) {
        throw new Error(`Duplicate sessionId: ${sessionId}`);
      }
      seenSessionIds.add(sessionId);

      let reply = '';
      let truncatedReply = false;
      const agentCtx = {
        tools: { restrict() {}, guard() {} },
        systemPrompt: { suppressRuntimeContext() {}, section() {} },
        on() {},
      };
      const fakeAgent = {
        model: { select() {} },
        followup(msg) {
          const parsed = JSON.parse(msg.content[0].text);
          const stage = parsed.stage;
          if (stage === 'plan') {
            stageLog.push({ stage: 'plan', sessionId });
            reply = JSON.stringify({
              recipeId: 'explainer',
              reader: '关注组织协同与效率工具的团队负责人',
              situation: '团队规模超过30人后沟通链路拉长',
              problem: '为什么人数翻倍后交付速度反而下降',
              promise: '拆解协同成本指数上升的机制并给出可核对的减负清单',
              boundary: '只依据用户提供的情景推演，不虚构未提供企业财报数字',
              sections: [
                { id: 's1', heading: '一、信息链路从线性变成网状', keyPoint: '人数增加后点对点确认呈平方级增长', action: '画出现有审批节点清单', example: '假设10人团队有45条通道', exampleKind: 'hypothetical', sourceIds: [] },
                { id: 's2', heading: '二、隐性上下文频繁丢失', keyPoint: '文档分散导致新人与跨组理解错位', action: '把结论写回统一单一事实源', example: '假设两次会议对同一需求定义不一致', exampleKind: 'hypothetical', sourceIds: [] },
                { id: 's3', heading: '三、局部最优拖垮整体节奏', keyPoint: '每个小组各自加校验反而拉长端到端周期', action: '统计单次交付等待时长', example: '假设设计等研发排期耗时三天', exampleKind: 'hypothetical', sourceIds: [] },
                { id: 's4', heading: '四、把口头对齐改成书面契约', keyPoint: '用固定问题模板减少来回追问', action: '发布前先自检边界与交付物', example: '假设需求单写清截止时间与验收口径', exampleKind: 'hypothetical', sourceIds: [] },
                { id: 's5', heading: '五、定期砍掉不再产生信息的流程', keyPoint: '制度只增不减是组织衰老的主因', action: '每月废止一项无效周报或同步会', example: '假设停掉无人阅读的抄送邮件', exampleKind: 'hypothetical', sourceIds: [] },
              ],
              sources: [],
            });
          } else if (stage === 'draft' && String(parsed.segment || '').includes('第 1/2 段')) {
            stageLog.push({ stage: 'draft-seg1', sessionId });
            const secBody = label => (`${label}：组织人数上升之后，真正吞噬时间的往往不是一线执行本身，而是围绕同一件事情反复对齐、确认、补齐前提条件的隐性消耗。`).repeat(14);
            reply = JSON.stringify({
              title: '为什么团队越扩张，做事反而越慢',
              titles: ['为什么团队越扩张，做事反而越慢', '组织变大以后，真正拖垮效率的其实是沟通税'],
              digest: '拆解组织扩张期协同成本暴涨的真实原因与可行减负办法。',
              opening: '很多团队都有过这种困惑：十个人时一天能拍板上线，扩到五十人后一件事却要走两周流程。'.repeat(2),
              blocks: [
                { sectionId: 's1', text: secBody('第一部分正文标记_SEG1') },
                { sectionId: 's2', text: secBody('第二部分正文标记_SEG1') },
                { sectionId: 's3', text: secBody('第三部分正文标记_SEG1') },
              ],
              topics: ['组织管理', '团队协同'],
            });
          } else if (stage === 'draft' && String(parsed.segment || '').includes('第 2/2 段')) {
            stageLog.push({ stage: 'draft-seg2', sessionId, failSeg2 });
            if (failSeg2) {
              truncatedReply = true;
              reply = '{"blocks":[';
              return;
            }
            const secBody = label => (`${label}：要把这种隐性内耗压下来，核心不是再加一层监工或看板，而是把责任边界和书面结论放到所有人第一时间看得到的地方。`).repeat(14);
            reply = JSON.stringify({
              blocks: [
                { sectionId: 's4', text: secBody('第四部分正文标记_SEG2') },
                { sectionId: 's5', text: secBody('第五部分正文标记_SEG2') },
              ],
              closing: '规模本身不是问题，没有随规模一起重塑信息流转方式才是问题。'.repeat(2),
            });
          } else if (stage === 'package') {
            stageLog.push({ stage: 'package', sessionId });
            reply = JSON.stringify({
              pages: [
                { id: 'p1', heading: '团队越大越慢？', copy: '拆解组织协同成本为何指数上升', imagePrompt: 'Minimal linen desk notebook editorial cover', template: 'cover' },
                { id: 'p2', heading: '链路变网状', copy: '人数翻倍后对齐通道呈平方级增长', imagePrompt: 'Clean minimalist node connection chart', template: 'flow' },
                { id: 'p3', heading: '上下文丢失', copy: '把关键结论写进单一事实源减少反复问询', imagePrompt: 'Clean comparison cards editorial visual', template: 'comparison' },
                { id: 'p4', heading: '书面契约替代口头', copy: '明确边界与验收口径大幅压降返工', imagePrompt: 'Minimalist structured checklist card visual', template: 'cards' },
                { id: 'p5', heading: '定期清理冗余流程', copy: '每月废止一项无效同步机制', imagePrompt: 'Minimalist clean quote summary slide', template: 'quote' },
                { id: 'p6', heading: '让信息直达决策者', copy: '减少中转层才能保持小团队敏捷度', imagePrompt: 'Minimalist editorial closing card', template: 'stat' },
              ],
              design: { template: 'editorial-apple-bento-v1', style: 'apple-bento', palette: ['#FBFBFD', '#1D1D1F', '#0071E3'], aspectRatio: '2.35:1', wechatFigureRatio: '4:3', wechatTheme: 'tingfeng-vermilion' },
            });
          } else if (stage === 'review') {
            stageLog.push({ stage: 'review', sessionId });
            reply = JSON.stringify({
              summary: '结构完整，两段衔接自然。',
              checks: [
                { criterion: 'audience', status: 'pass', evidence: '', fix: '' },
                { criterion: 'usefulness', status: 'pass', evidence: '', fix: '' },
                { criterion: 'structure', status: 'pass', evidence: '', fix: '' },
                { criterion: 'voice', status: 'pass', evidence: '', fix: '' },
                { criterion: 'claims', status: 'pass', evidence: '', fix: '' },
                { criterion: 'promise', status: 'pass', evidence: '', fix: '' },
              ],
            });
          }
        },
        async whenIdle() {},
        cancel() {},
        session: {
          snapshotEvents() {
            return [
              { type: 'assistant/message', data: { interrupted: false, message: { content: [{ type: 'text', text: reply }] } } },
              { type: 'turn/end', data: { reason: { kind: truncatedReply ? 'max-tokens' : 'completed' } } },
            ];
          },
        },
      };
      setup(agentCtx, fakeAgent);
      return { agent: fakeAgent, async dispose() {} };
    },
  };

  const ai = createAIService({
    agents: fakeAgents,
    agentDefaultModel: { currentSelection: () => ({ provider: 'mock', model: 'mock-text' }) },
    llm: { async resolveModelInfo() { return { reasoning: { efforts: [{ id: 'high' }] } }; } },
    sessionPersistence: { async flush() {} },
  });
  const svc = new StudioService(storage, { ai, credentials: createMemoryCredentials() });
  await svc.initialize();

  try {
    // Run 1: 6500-word WeChat long-form where seg1 succeeds and seg2 hits max-tokens
    const { run: run1 } = await svc.operate({
      action: 'run.start',
      stage: 'full',
      platform: 'wechat',
      brief: '写一篇6500字公众号深度商业分析：为什么团队越扩张协同成本反而指数上升',
      pageCount: 6,
      recipe: 'explainer',
      liveSearch: false,
    }, { caller: 'ui', userAction: true });
    await svc.runner.wait(run1.id);

    const { run: failedRun } = await svc.operate({ action: 'run.read', id: run1.id });
    assert.equal(failedRun.status, 'failed');
    assert.ok(failedRun.writing?.bodySegment1?.blocks?.length === 3, 'Segment 1 checkpoint must persist on failure');
    assert.equal(failedRun.writing.bodySegment1.title, '为什么团队越扩张，做事反而越慢');
    const failedSeg2Step = failedRun.writing.steps.findLast(s => s.status === 'failed');
    assert.equal(failedSeg2Step?.label, 'draft-seg2');
    assert.equal(failedSeg2Step?.reason, 'max-tokens');
    assert.equal(resolveResumeStep(failedRun), 'draft');

    // Run 2: resume from Segment 1 checkpoint without re-running plan or draft-seg1
    failSeg2 = false;
    const { run: run2 } = await svc.operate({
      action: 'run.start',
      stage: 'full',
      resumeFromRunId: run1.id,
    }, { caller: 'ui', userAction: true });
    await svc.runner.wait(run2.id);

    const { run: completedRun } = await svc.operate({ action: 'run.read', id: run2.id });
    assert.equal(completedRun.status, 'completed');
    assert.equal(completedRun.writing?.bodySegment1, undefined);
    assert.ok(completedRun.result?.body?.includes('第一部分正文标记_SEG1'));
    assert.ok(completedRun.result?.body?.includes('第四部分正文标记_SEG2'));
    assert.equal(stageLog.filter(entry => entry.stage === 'plan').length, 1, 'plan must run once across run1+resume');
    assert.equal(stageLog.filter(entry => entry.stage === 'draft-seg1').length, 1, 'draft-seg1 must NOT rerun on resume');
    assert.ok(stageLog.some(entry => entry.stage === 'draft-seg2' && !entry.failSeg2));
  } finally {
    await svc.close();
  }
});

test('P1 dual-pane auto conversation: action markers + deterministic fallbacks, lazy note creation, persisted chatHistory, partial paragraph patch, and baseRevision conflict guard', async () => {
  // 1. Deterministic parser unit assertions
  const discussParsed = parseStudioTurnResponse('[ACTION:DISCUSS]\n这三个选题里第三个切角最好。', { currentBody: '原文第一段\n\n原文第二段', mode: 'auto' });
  assert.equal(discussParsed.action, 'discuss');
  assert.ok(discussParsed.reply.includes('第三个切角最好'));
  assert.equal(discussParsed.body, '');

  const untaggedSafe = parseStudioTurnResponse('模型忘记输出动作标记，只给了一条常规反馈。', { currentBody: '原文保持不动', mode: 'auto' });
  assert.equal(untaggedSafe.action, 'discuss', 'Untagged response must safely fall back to discuss, never overwrite');
  assert.ok(untaggedSafe.reply.includes('常规反馈'));

  const patchApplied = parseStudioTurnResponse('[ACTION:PATCH]\n<<<ORIGINAL\n旧第一段需要改写。\n===\n新第一段用具体商业场景开场。\n>>>', {
    currentTitle: '测试标题',
    currentBody: '旧第一段需要改写。\n\n保留的第二段一字不动。\n\n保留的第三段也一字不动。',
    mode: 'auto',
  });
  assert.equal(patchApplied.action, 'patch');
  assert.ok(patchApplied.body.includes('新第一段用具体商业场景开场。'));
  assert.ok(patchApplied.body.includes('保留的第二段一字不动。'));
  assert.ok(patchApplied.body.includes('保留的第三段也一字不动。'));
  assert.equal(patchApplied.body.includes('旧第一段需要改写。'), false);

  const patchMismatch = parseStudioTurnResponse('[ACTION:PATCH]\n<<<ORIGINAL\n不存在的原段落内容\n===\n替换后文本\n>>>', {
    currentBody: '真实存在的正文内容',
    mode: 'auto',
  });
  assert.equal(patchMismatch.action, 'patch-conflict', 'Unmatched patch must not overwrite existing body');
  assert.equal(patchMismatch.body, '');

  // 2. End-to-end backend + model lifecycle
  const storage = createMemoryStorageDomain();
  let phase = 'discuss';
  const fakeAgents = {
    async create({ setup }) {
      let reply = '';
      const agentCtx = {
        tools: { restrict() {}, guard() {} },
        systemPrompt: { suppressRuntimeContext() {}, section() {} },
        on() {},
      };
      const fakeAgent = {
        model: { select() {} },
        followup() {
          if (phase === 'discuss') {
            reply = '[ACTION:DISCUSS]\n建议先不要出图，把焦点收拢到「为什么团队文档越多越找不到答案」。';
          } else if (phase === 'draft') {
            reply = '[ACTION:DRAFT]\n# 为什么工具越多，团队效率越低\n\n开头第一段原本写法平淡。\n\n中段核心论点：工具分散带来了高昂的上下文切换税。\n\n结尾总结保持克制。';
          } else if (phase === 'patch') {
            reply = '[ACTION:PATCH]\n<<<ORIGINAL\n开头第一段原本写法平淡。\n===\n周一早上十点，二十人团队在四个软件里同时找同一个需求文档。\n>>>\n已只改写开头第一段，其余段落原封不动。';
          }
        },
        async whenIdle() {},
        cancel() {},
        session: {
          snapshotEvents() {
            return [
              { type: 'assistant/message', data: { interrupted: false, message: { content: [{ type: 'text', text: reply }] } } },
              { type: 'turn/end', data: { reason: { kind: 'completed' } } },
            ];
          },
        },
      };
      setup(agentCtx, fakeAgent);
      return { agent: fakeAgent, async dispose() {} };
    },
  };
  const ai = createAIService({
    agents: fakeAgents,
    agentDefaultModel: { currentSelection: () => ({ provider: 'mock', model: 'mock-text' }) },
    llm: { async resolveModelInfo() { return { reasoning: { efforts: [{ id: 'high' }] } }; } },
    sessionPersistence: { async flush() {} },
  });
  const svc = new StudioService(storage, { ai, credentials: createMemoryCredentials() });
  await svc.initialize();

  try {
    const model = createStudioModel(payload => svc.operate(payload, { caller: 'ui', userAction: true }));
    await model.refresh();

    // Turn 1: pure discussion -> zero notes created in storage!
    phase = 'discuss';
    const d1 = await model.proseChat({
      platform: 'wechat',
      mode: 'auto',
      applyToNote: true,
      instruction: '帮我看看这个选题，先别写正文，先不要出图',
    });
    assert.equal(d1.action, 'discuss');
    assert.equal(d1.created, false);
    assert.equal(storage.table('notes').entries().next().done, true, 'Pure discussion must NOT create a blank note');

    // Turn 2: first usable draft -> lazy creates note & persists prior conversation turns!
    phase = 'draft';
    const d2 = await model.proseChat({
      platform: 'wechat',
      mode: 'auto',
      applyToNote: true,
      instruction: '按刚才定好的方向写出正文',
      history: [{ role: 'user', content: '帮我看看这个选题' }, { role: 'assistant', content: d1.reply }],
    });
    assert.equal(d2.action, 'draft');
    assert.equal(d2.created, true);
    assert.ok(d2.note?.id);
    assert.equal(d2.note.title, '为什么工具越多，团队效率越低');
    assert.equal(d2.note.chatHistory.length, 4, 'Created note retains both prior discussion turns and draft turn');
    const createdId = d2.note.id;
    const revBeforePatch = d2.note.revision;

    // Turn 3: partial patch with matching baseRevision -> updates only target paragraph & writes version snapshot
    phase = 'patch';
    const d3 = await model.proseChat({
      noteId: createdId,
      platform: 'wechat',
      mode: 'auto',
      applyToNote: true,
      baseRevision: revBeforePatch,
      currentTitle: d2.note.title,
      currentBody: d2.note.body,
      instruction: '只改开头第一段，后面别动',
    });
    assert.equal(d3.action, 'patch');
    assert.equal(d3.applied, true);
    assert.ok(d3.note.body.includes('周一早上十点'));
    assert.ok(d3.note.body.includes('中段核心论点：工具分散带来了高昂的上下文切换税。'));
    assert.ok(d3.note.body.includes('结尾总结保持克制。'));
    const { versions } = await svc.operate({ action: 'versions.list', noteId: createdId });
    assert.ok(versions.length >= 1, 'Partial patch creates restorable version snapshot');

    // Turn 4: concurrent edit conflict -> stale baseRevision never overwrites manual edits!
    await svc.operate({
      action: 'update',
      id: createdId,
      revision: d3.note.revision,
      patch: { body: d3.note.body + '\n\n用户手动补充的真实结尾案例。' },
    }, { caller: 'ui', userAction: true });

    phase = 'draft';
    const d4 = await model.proseChat({
      noteId: createdId,
      platform: 'wechat',
      mode: 'auto',
      applyToNote: true,
      baseRevision: d3.note.revision, // stale!
      currentTitle: d3.note.title,
      currentBody: d3.note.body,
      instruction: '重写全文',
    });
    assert.equal(d4.conflict, true);
    assert.equal(d4.applied, false);
    const { note: freshAfterConflict } = await svc.operate({ action: 'read', id: createdId });
    assert.ok(freshAfterConflict.body.includes('用户手动补充的真实结尾案例。'), 'Manual edits must stay intact on conflict');

    model.dispose();
  } finally {
    await svc.close();
  }
});

test('P2 conversational visual delivery: [ACTION:PAGES] selective single-page merge preserves untouched slide assets & exports clean ZIP', async () => {
  // 1. Parser unit checks for [ACTION:PAGES] merge & malformed fallback
  const existingPages = [
    { id: 'p1', heading: '封面标题', copy: '封面导语', template: 'cover', assetId: '00000000-0000-4000-8000-000000000101' },
    { id: 'p2', heading: '旧第二页', copy: '旧内页文案', template: 'cards', assetId: '00000000-0000-4000-8000-000000000102' },
    { id: 'p3', heading: '第三页对比', copy: '对比要点', template: 'comparison', assetId: '00000000-0000-4000-8000-000000000103' },
  ];
  const merged = parseStudioTurnResponse('[ACTION:PAGES]\n```json\n{"mode":"merge","summary":"已按要求更新第 2 张配图","pages":[{"id":"p2","heading":"新第二页对比","copy":"换成了更直接的数据对比","template":"stat","imagePrompt":"Clean bento stat graphic"}]}\n```', {
    currentTitle: '组织协同长文',
    currentPages: existingPages,
    mode: 'auto',
  });
  assert.equal(merged.action, 'pages');
  assert.deepEqual(merged.changedPageIds, ['p2']);
  assert.equal(merged.pages.length, 3);
  assert.equal(merged.pages[0].heading, '封面标题');
  assert.equal(merged.pages[1].heading, '新第二页对比');
  assert.equal(merged.pages[1].template, 'stat');
  assert.equal(merged.pages[2].heading, '第三页对比');

  const malformedPages = parseStudioTurnResponse('[ACTION:PAGES]\n这不是合法 JSON 的说明回复', {
    currentPages: existingPages,
    mode: 'auto',
  });
  assert.equal(malformedPages.action, 'discuss', 'Malformed [ACTION:PAGES] must fall back cleanly to discuss');

  // 2. End-to-end backend + media selective page compose & ZIP export
  const storage = createMemoryStorageDomain();
  const fakeAgents = {
    async create({ setup }) {
      const agentCtx = {
        tools: { restrict() {}, guard() {} },
        systemPrompt: { suppressRuntimeContext() {}, section() {} },
        on() {},
      };
      const fakeAgent = {
        model: { select() {} },
        followup() {},
        async whenIdle() {},
        cancel() {},
        session: {
          snapshotEvents() {
            return [
              {
                type: 'assistant/message',
                data: {
                  interrupted: false,
                  message: {
                    content: [{
                      type: 'text',
                      text: '[ACTION:PAGES]\n{"mode":"merge","style":"obsidian-gold","summary":"已重排第 2 张图页为黑金数据对比页，其余两页保持不动。","pages":[{"id":"p2","heading":"协作成本拆解","copy":"50 人团队每周会议对齐耗时增长 3.4 倍","template":"stat","imagePrompt":"Obsidian gold editorial stat card"}]}',
                    }],
                  },
                },
              },
              { type: 'turn/end', data: { reason: { kind: 'completed' } } },
            ];
          },
        },
      };
      setup(agentCtx, fakeAgent);
      return { agent: fakeAgent, async dispose() {} };
    },
  };
  const ai = createAIService({
    agents: fakeAgents,
    agentDefaultModel: { currentSelection: () => ({ provider: 'mock', model: 'mock-text' }) },
    llm: { async resolveModelInfo() { return { reasoning: { efforts: [{ id: 'high' }] } }; } },
    sessionPersistence: { async flush() {} },
  });
  let svc;
  const media = createMediaService(
    { credentials: { async describeRecord() { return { configured: false }; } } },
    {
      saveAsset: async asset => svc.saveAsset(asset),
      getAsset: async id => (id ? svc.getAsset(id) : undefined),
    },
  );
  svc = new StudioService(storage, { ai, media, credentials: createMemoryCredentials() });
  await svc.initialize();

  try {
    const { note: initialNote } = await svc.operate({ action: 'create', platform: 'xiaohongshu', title: '黑金对比测试' }, { caller: 'ui', userAction: true });
    const seedPages = [
      { id: 'p1', heading: '黑金封面', copy: '第一页保持原样', template: 'cover' },
      { id: 'p2', heading: '旧第二页', copy: '等待重做', template: 'cards' },
      { id: 'p3', heading: '总结行动', copy: '第三页保持原样', template: 'checklist' },
    ];
    const { note: withPages } = await svc.operate({
      action: 'update',
      id: initialNote.id,
      revision: initialNote.revision,
      patch: { body: '正文内容测试，包含多段实质分析。', pages: seedPages },
    }, { caller: 'ui', userAction: true });

    // Render all 3 initial pages locally
    const { run: initialCompose } = await svc.operate({ action: 'run.start', stage: 'compose', noteId: withPages.id }, { caller: 'ui', userAction: true });
    await svc.runner.wait(initialCompose.id);
    const { note: renderedNote } = await svc.operate({ action: 'run.adopt', id: initialCompose.id }, { caller: 'ui', userAction: true });
    const oldP1Asset = renderedNote.pages[0].assetId;
    const oldP2Asset = renderedNote.pages[1].assetId;
    const oldP3Asset = renderedNote.pages[2].assetId;
    assert.ok(oldP1Asset && oldP2Asset && oldP3Asset);

    // Ask AI via unified prose.chat to update ONLY p2
    const model = createStudioModel(payload => svc.operate(payload, { caller: 'ui', userAction: true }));
    const res = await model.proseChat({
      noteId: renderedNote.id,
      platform: 'xiaohongshu',
      mode: 'auto',
      applyToNote: true,
      baseRevision: renderedNote.revision,
      currentTitle: renderedNote.title,
      currentBody: renderedNote.body,
      instruction: '只重改第 2 张图页，换成黑金风数据对比卡片',
    });
    assert.equal(res.action, 'pages');
    assert.equal(res.applied, true);
    assert.equal(res.composeTarget, 'p2');
    assert.equal(res.note.pages[1].heading, '协作成本拆解');

    // Compose ONLY page p2
    const { run: singleRedo } = await svc.operate({ action: 'run.start', stage: 'compose', noteId: renderedNote.id, pageId: res.composeTarget }, { caller: 'ui', userAction: true });
    await svc.runner.wait(singleRedo.id);
    const { note: afterRedo } = await svc.operate({ action: 'run.adopt', id: singleRedo.id }, { caller: 'ui', userAction: true });
    assert.notEqual(afterRedo.pages[1].assetId, oldP2Asset, 'Changed page p2 must receive a freshly rendered asset');
    assert.ok(afterRedo.pages[1].assetId, 'Fresh p2 asset must exist');
    assert.equal(afterRedo.pages.length, 3);

    // Export full ZIP cleanly with all rendered pages
    const zipBytes = await svc.exportZip(afterRedo.id);
    assert.ok(zipBytes && zipBytes.length > 0, 'exportZip produces non-empty ZIP archive');

    model.dispose();
  } finally {
    await svc.close();
  }
});

test('P3 parseStudioCommand negation guard: never misroutes "先不要出图" / "暂时不要排版渲染" into compose', async () => {
  const { parseStudioCommand } = await import('../src/model.js');
  const note = { id: 'n-neg', platform: 'wechat', title: '测试长文', body: '正文', pages: [{ id: 'p1', heading: 'h1' }] };

  const neg1 = parseStudioCommand('先写正文，先不要出图', { note });
  assert.equal(neg1.some(a => a.type === 'compose'), false, 'Expected no compose action when user says 先不要出图');
  assert.ok(neg1.some(a => a.type === 'revise'), 'Expected prose revise fallback');

  const neg2 = parseStudioCommand('写一篇深度文章，暂时不要排版渲染', { note });
  assert.equal(neg2.some(a => a.type === 'compose'), false, 'Expected no compose action when user says 暂时不要排版渲染');

  const positive = parseStudioCommand('现在帮我本地排版并出图', { note });
  assert.ok(positive.some(a => a.type === 'compose'), 'Positive image compose command still triggers compose');
});

test('Dual-pane UI production upgrade: bilingual parity for all new keys across zh & en', () => {
  const newKeys = [
    'dualRecentWorksBtn', 'dualStarterLinkTitle', 'dualReceiptWrite', 'dualReceiptPatch',
    'dualReceiptPages', 'dualFollowupHookLabel', 'dualFollowDefaultModel', 'dualManageModelsBtn',
    'dualViewEdit', 'dualViewPreview', 'dualViewPhone', 'dualSelBarLabel', 'dualMetaToggleOpen',
    'dualOutlineHeading', 'dualHeroZoom', 'dualSetAsCover', 'dualMediaEmptyHint', 'toastStyleSwitched',
    'navTabCreate', 'dualPanelProse', 'dualPanelPreview', 'dualPanelVisual', 'dualPanelReview',
    'dualPreviewDesktop', 'dualPreviewMobile', 'dualQuickCopyWeChat', 'dualQuickPushWeChat', 'dualAltTitlesLabel', 'dualManageAllSlidesBtn',
    'dualStatusContext', 'dualStatusApplying', 'dualStepFetch', 'dualStepContext', 'dualStepSearch',
    'dualStepGenerate', 'dualStepApply', 'dualLiveCardTitle', 'dualLiveStepRatio', 'dualLiveBannerRunning',
    'dualLiveViewTasks', 'dualLiveAwaitConfirm', 'dualTopbarActive', 'dualChatErrorRetry',
  ];
  for (const k of newKeys) {
    assert.ok(dictionaries.zh[k], `Missing zh locale key ${k}`);
    assert.ok(dictionaries.en[k], `Missing en locale key ${k}`);
  }
});

test('proseChat downgrades or strips unsupported reasoningEffort and reports live step phases via prose.status', async () => {
  const selectedEfforts = [];
  const fakeAgents = {
    async create({ agentOptions, setup }) {
      selectedEfforts.push(agentOptions.reasoningEffort);
      const agentCtx = {
        tools: { restrict() {}, guard() {} },
        systemPrompt: { suppressRuntimeContext() {}, section() {} },
        on() {},
      };
      const fakeAgent = {
        model: { select() {} },
        followup() {},
        async whenIdle() {},
        cancel() {},
        session: {
          snapshotEvents() {
            return [
              { type: 'assistant/message', data: { interrupted: false, message: { content: [{ type: 'text', text: '# 测试标题\n\n第一段扎实内容。' }] } } },
              { type: 'turn/end', data: { reason: { kind: 'completed' } } },
            ];
          },
        },
      };
      setup(agentCtx, fakeAgent);
      return { agent: fakeAgent, async dispose() {} };
    },
  };

  let mockEfforts = [{ id: 'low' }, { id: 'medium' }];
  const ai = createAIService({
    agents: fakeAgents,
    agentDefaultModel: { currentSelection: () => ({ provider: 'workbuddy', model: 'deepseek-v4.1-flash', reasoningEffort: 'xhigh' }) },
    llm: { async resolveModelInfo() { return { reasoning: { efforts: mockEfforts } }; } },
    sessionPersistence: { async flush() {} },
  });

  const phases = [];
  const resDowngrade = await ai.proseChat({
    platform: 'xiaohongshu',
    instruction: '写一篇真实感强的复盘笔记',
    mode: 'write',
    settings: { text: { provider: '', model: '', reasoningEffort: 'xhigh' } },
    onPhase: p => phases.push(p),
  });
  assert.equal(resDowngrade.title, '测试标题');
  assert.equal(selectedEfforts[0], 'medium', 'Unsupported xhigh must downgrade to highest supported effort (medium)');
  assert.deepEqual(phases.map(p => p.phase), ['context', 'generating', 'generating', 'applying']);
  assert.equal(phases.find(p => p.model === 'deepseek-v4.1-flash')?.stepIndex, 2);

  mockEfforts = [];
  const resStrip = await ai.proseChat({
    platform: 'xiaohongshu',
    instruction: '再来一篇',
    mode: 'write',
    settings: { text: { provider: '', model: '', reasoningEffort: 'xhigh' } },
  });
  assert.equal(resStrip.title, '测试标题');
  assert.equal(selectedEfforts[1], undefined, 'Empty efforts list must strip reasoningEffort completely');

  // Verify store prose.status returns live multi-step status while prose.chat is running
  let releaseCall;
  const gate = new Promise(r => { releaseCall = r; });
  const slowAi = {
    async proseChat({ onPhase }) {
      onPhase?.({ phase: 'generating', stepIndex: 2, totalSteps: 3, provider: 'workbuddy', model: 'deepseek-v4.1-flash' });
      await gate;
      onPhase?.({ phase: 'applying', stepIndex: 3, totalSteps: 3, provider: 'workbuddy', model: 'deepseek-v4.1-flash' });
      return { mode: 'write', action: 'draft', title: '实时进度验证', body: '正文内容。', reply: '' };
    },
  };
  const svc = new StudioService(createMemoryStorageDomain(), { ai: slowAi, credentials: createMemoryCredentials() });
  await svc.initialize();
  try {
    const inflight = svc.operate({
      action: 'prose.chat',
      requestId: 'req-live-1',
      platform: 'xiaohongshu',
      instruction: '测试实时状态查询',
      mode: 'write',
      applyToNote: true,
    }, { caller: 'ui', userAction: true });
    await new Promise(r => setTimeout(r, 15));
    const stRes = await svc.operate({ action: 'prose.status', requestId: 'req-live-1' }, { caller: 'ui' });
    assert.equal(stRes.status?.phase, 'generating');
    assert.equal(stRes.status?.stepIndex, 2);
    assert.equal(stRes.status?.totalSteps, 3);
    assert.equal(stRes.status?.model, 'deepseek-v4.1-flash');
    releaseCall();
    const doneRes = await inflight;
    assert.equal(doneRes.applied, true);
    const afterRes = await svc.operate({ action: 'prose.status', requestId: 'req-live-1' }, { caller: 'ui' });
    assert.equal(afterRes.status, null);
  } finally {
    await svc.close();
  }
});

test('Complementary Text-Image Architecture: 5 visual roles, text-free atmosphere prompts, anti-echo audit & WeChat figcaptions', () => {
  assert.deepEqual(VISUAL_ROLES, ['atmosphere', 'hook-cover', 'diagram', 'contrast', 'takeaway']);
  assert.deepEqual(VISUAL_STRATEGIES, ['mixed', 'atmosphere', 'infographic']);
  assert.equal(domainSpec.version, 6);

  // Schemas accept role, caption & visualStrategy safely
  assert.equal(pageSchema.safeParse({ id: 'p1', heading: '', copy: '', role: 'atmosphere', caption: '深夜工位一角', template: 'atmosphere' }).success, true);
  assert.equal(designSchema.safeParse({ style: 'Editorial warm film photography', palette: ['#FAF7F2', '#1F1C19', '#A83B2D'], template: NATIVE_TEMPLATE, visualStrategy: 'mixed' }).success, true);

  // Bilingual locale check for new visual role & strategy keys
  for (const k of [
    'visualRole_atmosphere', 'visualRole_hook-cover', 'visualRole_diagram', 'visualRole_contrast', 'visualRole_takeaway',
    'visualStrategyLabel', 'visualStrategy_mixed', 'visualStrategy_atmosphere', 'visualStrategy_infographic',
    'dualAiPlanVisualsBtn', 'dualAiGenImagesBtn', 'dualLocalSplitFallbackBtn', 'dualCardRedoAiOne',
    'dualEchoWarnBanner', 'dualRoleCycleHint', 'dualCaptionPlaceholder', 'toastAiDesignStarted', 'toastRoleSwitched', 'toastStrategySwitched',
    'visStrategyShort_mixed', 'visStrategyShort_atmosphere', 'visStrategyShort_infographic', 'visAiGenAllBtn',
    'visAiReplanBtn', 'visAddPageBtn', 'visEditCardBtn', 'visDoneEditBtn', 'visMoveUpBtn', 'visMoveDownBtn',
    'visDeleteCardBtn', 'visAtmoNoCopyHint', 'visHeadingLabel', 'visCopyLabel', 'visCaptionLabel',
    'visImagePromptLabel', 'visMoreActionsBtn', 'visImageApiSettingsBtn', 'dualImageApiNotReady',
    'toastAiImagesStarted', 'visApiMissingTip', 'visOpenSettingsLink',
  ]) {
    assert.ok(dictionaries.zh[k], `Missing zh locale key ${k}`);
    assert.ok(dictionaries.en[k], `Missing en locale key ${k}`);
  }

  // nativeImagePrompt renders 100% TEXT-FREE prompt for role:'atmosphere' (XHS 3:4 & WeChat 4:3)
  const xhsAtmoNote = {
    platform: 'xiaohongshu',
    design: applyVisualStyle(null, 'kinfolk-linen', NATIVE_TEMPLATE),
    pages: [
      { id: 'p1', heading: '每周15分钟复盘', copy: '', role: 'hook-cover' },
      { id: 'p2', heading: '', copy: '', role: 'atmosphere', caption: '周五傍晚桌面', imagePrompt: 'Afternoon window light over an open linen notebook and ceramic mug' },
    ],
  };
  const atmoPrompt = nativeImagePrompt(xhsAtmoNote, xhsAtmoNote.pages[1]);
  assert.ok(atmoPrompt.includes('TEXT-FREE 3:4 PORTRAIT'));
  assert.ok(atmoPrompt.includes('STRICT ZERO-TEXT RULE'));
  assert.equal(atmoPrompt.includes('PRINTED TEXT IS DATA'), false);

  const wcAtmoNote = {
    platform: 'wechat',
    design: { ...applyVisualStyle(null, 'kinfolk-linen', NATIVE_TEMPLATE), aspectRatio: '2.35:1', wechatFigureRatio: '4:3' },
    pages: [
      { id: 'c', heading: '头条', copy: '', role: 'atmosphere', imagePrompt: 'Wide dusk skyline' },
      { id: 'f1', heading: '', copy: '', role: 'atmosphere', caption: '旧式打印票据细节', imagePrompt: 'Vintage paper receipts on dark oak desk' },
    ],
  };
  assert.ok(nativeImagePrompt(wcAtmoNote, wcAtmoNote.pages[0]).includes('TEXT-FREE 2.35:1 WIDE HORIZONTAL'));
  assert.ok(nativeImagePrompt(wcAtmoNote, wcAtmoNote.pages[1]).includes('TEXT-FREE HORIZONTAL 4:3'));

  // Anti-echo audit detects verbatim prose duplication & ignores atmosphere slides
  const sampleBody = '真正拉开效率差距的不是每天多工作两小时，而是周五下班前花十五分钟做完三件具体动作：第一件是删除下周不该再做的重复事项，第二件是把本周围绕沟通返工的模板固化成固定格式，第三件是只锁定周一早上的第一件事。';
  const echoingPages = [
    { id: 'p1', heading: '复盘动作', copy: '少废话', role: 'hook-cover' },
    { id: 'p2', heading: '复盘细节', copy: '真正拉开效率差距的不是每天多工作两小时，而是周五下班前花十五分钟做完三件具体动作：第一件是删除下周不该再做的重复事项', role: 'diagram' },
    { id: 'p3', heading: '工位实拍', copy: '', role: 'atmosphere' },
  ];
  const echoRes = auditSlideBodyEcho(sampleBody, echoingPages, 'xiaohongshu');
  assert.equal(echoRes.echoCount, 1);
  assert.deepEqual(echoRes.flaggedPageIds, ['p2']);

  const cleanPages = [
    { id: 'p1', heading: '每周15分钟止损', copy: '', role: 'hook-cover' },
    { id: 'p2', heading: '三步闭环骨架', copy: '删一件杂事 → 留一套模板 → 锁周一首件事', role: 'diagram' },
    { id: 'p3', heading: '', copy: '', role: 'atmosphere', caption: '周五傍晚咖啡桌' },
  ];
  assert.equal(auditSlideBodyEcho(sampleBody, cleanPages, 'xiaohongshu').echoCount, 0);

  // parseStudioTurnResponse preserves role, caption, and empty copy for atmosphere
  const parsedTurn = parseStudioTurnResponse(
    '[ACTION:PAGES]\n{"mode":"replace","summary":"已生成混合配图方案","pages":[{"id":"p1","role":"hook-cover","heading":"为什么越忙越焦虑","copy":"别抄清单"},{"id":"p2","role":"atmosphere","heading":"","copy":"","caption":"加班后的地铁站灯光","imagePrompt":"Quiet late night subway platform photography"}]}',
    { currentTitle: '焦虑拆解', platform: 'wechat', mode: 'auto' },
  );
  assert.equal(parsedTurn.action, 'pages');
  assert.equal(parsedTurn.pages.length, 2);
  assert.equal(parsedTurn.pages[1].role, 'atmosphere');
  assert.equal(parsedTurn.pages[1].copy, '');
  assert.equal(parsedTurn.pages[1].caption, '加班后的地铁站灯光');

  // WeChat HTML renders caption & clean atmosphere slot and stays paste-safe
  const wcHtml = renderWeChatArticleHtml({
    platform: 'wechat',
    title: '算力账单背后的人',
    body: '## 01 现场\n\n机柜温度比想象中更滚烫。',
    pages: [
      { id: 'p1', heading: '算力账单', copy: '', role: 'atmosphere' },
      { id: 'p2', heading: '机房通道', copy: '', role: 'atmosphere', caption: '深夜机房的真实散热风声', imagePrompt: 'Server corridor bokeh dusk light' },
    ],
  }, { themeId: 'tingfeng-vermilion', imageUrls: { p2: 'https://example.com/atmo.png' } });
  assert.ok(wcHtml.includes('深夜机房的真实散热风声'));
  assert.equal(validateWeChatHtmlFragment(wcHtml).passed, true);
});

test('model.waitAndAdoptRun automatically adopts completed design runs without manual clicks', async () => {
  const prevWin = globalThis.window;
  globalThis.window = {
    location: { protocol: 'http:' },
    addEventListener() {},
    removeEventListener() {},
  };
  const plannedPages = [
    { id: 'p1', heading: '为什么总是越忙越乱', copy: '', role: 'hook-cover', template: 'cover' },
    { id: 'p2', heading: '', copy: '', role: 'atmosphere', caption: '周五傍晚工位灯光', template: 'atmosphere', imagePrompt: 'Warm dusk lamp on tidy desk' },
  ];
  const note = {
    id: crypto.randomUUID(),
    platform: 'xiaohongshu',
    revision: 1,
    title: '复盘三件事',
    idea: '复盘',
    body: '正文详情',
    topics: [],
    pages: [],
    design: applyVisualStyle(null, 'obsidian-gold', NATIVE_TEMPLATE),
    status: 'writing',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
  const runningDesign = { id: 'run-des-1', noteId: note.id, stage: 'design', status: 'running', progress: 50, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() };
  let readCount = 0;
  try {
    const model = createStudioModel(async body => {
      if (body.action === 'state') return { notes: [note], accounts: [], runs: [runningDesign], settings: {} };
      if (body.action === 'read' && body.id === note.id) return { note: structuredClone(note) };
      if (body.action === 'run.read' && body.id === 'run-des-1') {
        readCount++;
        return {
          run: readCount >= 1
            ? { ...runningDesign, status: 'completed', progress: 100, result: { pages: plannedPages, design: note.design } }
            : runningDesign,
        };
      }
      if (body.action === 'run.adopt' && body.id === 'run-des-1') {
        note.revision = 2;
        note.pages = plannedPages;
        return { note: structuredClone(note) };
      }
      return {};
    });
    await model.refresh();
    await model.select(note.id);
    const out = await model.waitAndAdoptRun('run-des-1', { intervalMs: 10 });
    assert.equal(out?.run?.status, 'completed');
    assert.equal(out?.note?.pages?.length, 2);
    assert.equal(out?.note?.pages?.[1]?.role, 'atmosphere');
    model.dispose();
  } finally {
    if (prevWin === undefined) delete globalThis.window;
    else globalThis.window = prevWin;
  }
});

test('run.start persists visualStrategy in store and gracefully degrades when stale host rejects visualStrategy', async () => {
  // 1. Fresh backend accepts visualStrategy on run.start
  const svc = new StudioService(createMemoryStorageDomain(), { credentials: createMemoryCredentials() });
  await svc.initialize();
  try {
    const { note } = await svc.operate({ action: 'create', platform: 'xiaohongshu', title: '风格测试' }, { caller: 'ui', userAction: true });
    const started = await svc.operate({ action: 'run.start', stage: 'design', noteId: note.id, visualStrategy: 'atmosphere' }, { caller: 'ui', userAction: true });
    assert.equal(started.run.input.visualStrategy, 'atmosphere');
  } finally {
    await svc.close();
  }

  // 2. Client model transparently retries without visualStrategy and embeds strategy into instruction when stale host throws Unrecognized key
  const prevWin = globalThis.window;
  globalThis.window = { location: { protocol: 'http:' }, addEventListener() {}, removeEventListener() {} };
  const sampleNote = {
    id: crypto.randomUUID(), platform: 'xiaohongshu', revision: 1, title: '旧后端兼容测试', idea: '测试',
    body: '真实细节内容。', topics: [], pages: [], design: applyVisualStyle(null, 'obsidian-gold', NATIVE_TEMPLATE),
    status: 'writing', createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
  };
  const calls = [];
  try {
    const model = createStudioModel(async body => {
      calls.push(body);
      if (body.action === 'state') return { notes: [sampleNote], accounts: [], runs: [], settings: {} };
      if (body.action === 'read') return { note: structuredClone(sampleNote) };
      if (body.action === 'run.start') {
        if ('visualStrategy' in body) {
          const err = new Error('request: Unrecognized key: "visualStrategy"');
          err.code = 'invalid-request';
          throw err;
        }
        return { run: { id: 'run-compat-1', noteId: sampleNote.id, stage: 'design', status: 'queued', progress: 0, input: body, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() } };
      }
      return {};
    });
    await model.refresh();
    const run = await model.start({ stage: 'design', noteId: sampleNote.id, visualStrategy: 'atmosphere' });
    assert.ok(run, 'Should succeed transparently on fallback retry');
    assert.equal(run.id, 'run-compat-1');
    const retryCall = calls.filter(c => c.action === 'run.start').pop();
    assert.equal('visualStrategy' in retryCall, false);
    assert.ok(retryCall.instruction.includes('纯氛围摄影/插画'));
    model.dispose();
  } finally {
    if (prevWin === undefined) delete globalThis.window;
    else globalThis.window = prevWin;
  }
});

test('All 10 WeChat text layouts render distinct inline-styled HTML and pass paste-safety validation', () => {
  assert.deepEqual(WECHAT_LAYOUTS, ['magazine', 'minimal', 'report', 'letter', 'handbook', 'newspaper', 'dialogue', 'apple-note', 'guofeng', 'spotlight']);
  assert.equal(resolveWeChatLayout('unknown-layout'), 'magazine');
  const note = {
    title: '深度效率复盘法',
    digest: '把一周的工作动作拆解为可验证的反馈闭环。',
    platform: 'wechat',
    body: [
      '## 核心结论',
      '很多人忙了一周却没有积累，真正缺的不是时间而是可复用的复盘模板。',
      '> 好系统的标准只有一个：下周一可以直接省掉一半试错成本。',
      '- 每周五留 20 分钟做错题本',
      '1. 先记卡点',
      '2. 再写动作',
      '---',
      '## 执行清单',
      '把每周最重要的一件事写成三条可验证规则。',
    ].join('\n\n'),
  };
  const rendered = new Set();
  for (const layoutId of WECHAT_LAYOUTS) {
    const html = renderWeChatArticleHtml(note, {
      themeId: 'obsidian-editorial',
      layoutId,
      includeTitleHeader: true,
      includeDigestBox: true,
    });
    assert.ok(html.includes(`data-wechat-layout="${layoutId}"`), `Expected data-wechat-layout="${layoutId}"`);
    const audit = validateWeChatHtmlFragment(html);
    assert.equal(audit.passed, true, `Layout ${layoutId} failed validation: ${audit.errors.join('; ')}`);
    rendered.add(html);
  }
  assert.equal(rendered.size, 10, 'All 10 WeChat layouts should produce distinct HTML output');
});

test('All 8 Xiaohongshu text layouts format distinctly, remain idempotent, and switch without stacking markers', () => {
  assert.deepEqual(XHS_TEXT_LAYOUTS, ['airy', 'checklist', 'editorial', 'story', 'card', 'soft-emoji', 'pitfall', 'qa-thread']);
  const raw = [
    '## 三个打工人每周复盘动作',
    '很多人周五关电脑时觉得忙了一整周，其实只要固定留出十五分钟记录三个最容易踩坑的判断瞬间，下周就能直接少走很多弯路。',
    '> 复盘不是写检讨，而是给下周的自己留一份避坑路标。',
    '- 记录本周最耗时的沟通成本',
    '1. 写清触发场景',
    '2. 约定下周替代动作',
    '---',
    '#效率提升 #打工人复盘',
  ].join('\n\n');

  const formattedSet = new Set();
  for (const layoutId of XHS_TEXT_LAYOUTS) {
    const once = formatXiaohongshuBodyByLayout(raw, layoutId);
    const twice = formatXiaohongshuBodyByLayout(once, layoutId);
    assert.equal(once, twice, `XHS layout ${layoutId} must be idempotent`);
    assert.ok(once.includes('#效率提升 #打工人复盘'), `Layout ${layoutId} must preserve hashtags`);
    formattedSet.add(once);
  }
  assert.equal(formattedSet.size, 8, 'All 8 XHS text layouts should format distinctly');

  // Switch repeatedly across all 8 layouts without stacking emoji/bracket prefixes
  let chained = raw;
  for (const lid of ['checklist', 'editorial', 'story', 'card', 'soft-emoji', 'pitfall', 'qa-thread', 'airy', 'checklist']) {
    chained = formatXiaohongshuBodyByLayout(chained, lid);
  }
  assert.equal(chained, formatXiaohongshuBodyByLayout(raw, 'checklist'));
  assert.equal(/✅\s*✅|💡\s*💡|🌿\s*🌿|⚡\s*⚡|💭\s*💭|【【|「「/.test(chained), false);
});

test('getTextLayoutPromptHint returns distinct hints across platforms and designSchema accepts textLayout', () => {
  const wcHints = new Set(WECHAT_LAYOUTS.map(id => getTextLayoutPromptHint('wechat', id)));
  const xhsHints = new Set(XHS_TEXT_LAYOUTS.map(id => getTextLayoutPromptHint('xiaohongshu', id)));
  assert.equal(wcHints.size, 10);
  assert.equal(xhsHints.size, 8);
  for (const h of [...wcHints, ...xhsHints]) assert.ok(h.length > 12);

  const parsed = designSchema.parse({
    style: 'Editorial warm minimalism',
    palette: ['#FAF7F2', '#A83B2D'],
    template: 'editorial-v1',
    textLayout: 'handbook',
  });
  assert.equal(parsed.textLayout, 'handbook');
});

test('InspirationHub allows switching back to generic mode (empty accountId without fallback)', async () => {
  const clientSrc = await fs.readFile(path.resolve(process.cwd(), 'src/client.js'), 'utf8');
  assert.equal(
    clientSrc.includes('const activeAccount = state.accounts.find(a => a.id === accountId) || platformAccounts[0] || null;'),
    false,
    'InspirationHub activeAccount must not fall back to platformAccounts[0] when accountId is empty',
  );
  assert.ok(
    clientSrc.includes('const activeAccount = accountId ? (state.accounts.find(a => a.id === accountId) || null) : null;'),
    'InspirationHub activeAccount must resolve to null when accountId is empty (通用模式)',
  );
});

test('Live proseChat tasks are tracked in model state, exposed in backend state.activeProse, and cancellable from Tasks', async () => {
  const prevWin = globalThis.window;
  globalThis.window = {
    location: { origin: 'http://127.0.0.1:3000', protocol: 'http:', host: '127.0.0.1:3000', href: 'http://127.0.0.1:3000' },
  };
  let releaseChat;
  let cancelledId = null;
  let capturedReqId = null;
  const note = {
    id: '00000000-0000-4000-8000-000000000901',
    platform: 'xiaohongshu',
    title: '对话写作测试笔记',
    body: '',
    topics: [],
    pages: [],
    status: 'draft',
    revision: 1,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
  try {
    const model = createStudioModel(async body => {
      if (body.action === 'state') {
        return {
          notes: [note],
          accounts: [],
          runs: [],
          activeProse: capturedReqId ? [{ id: capturedReqId, phase: 'generating', stepIndex: 2, totalSteps: 3 }] : [],
          settings: {},
        };
      }
      if (body.action === 'read') return { note };
      if (body.action === 'prose.status') {
        return { status: capturedReqId ? { phase: 'generating', stepIndex: 2, totalSteps: 3, model: 'deepseek-chat', provider: 'test' } : null };
      }
      if (body.action === 'prose.cancel') {
        cancelledId = body.requestId;
        releaseChat?.({ reply: 'cancelled' });
        return { cancelled: true };
      }
      if (body.action === 'prose.chat') {
        capturedReqId = body.requestId;
        return await new Promise(resolve => { releaseChat = resolve; });
      }
      return {};
    });
    const unsub = model.subscribe(() => {});
    try {
      await model.refresh();
      const pendingPromise = model.proseChat({ noteId: note.id, platform: 'xiaohongshu', instruction: '帮我扩写成小红书文案', applyToNote: false });
      await new Promise(r => setTimeout(r, 20));
      const snapDuring = model.getSnapshot();
      assert.ok(capturedReqId);
      assert.equal(snapDuring.pending['prose-chat:' + note.id], true);
      assert.ok(snapDuring.proseTasks[capturedReqId], 'proseTasks should expose in-flight prose.chat');
      assert.equal(snapDuring.proseTasks[capturedReqId].instruction, '帮我扩写成小红书文案');

      const cancelled = await model.cancelProseTask(capturedReqId, note.id);
      assert.equal(cancelled, true);
      assert.equal(cancelledId, capturedReqId);
      await pendingPromise;
      const snapAfter = model.getSnapshot();
      assert.equal(snapAfter.pending['prose-chat:' + note.id], false);
      assert.equal(Object.keys(snapAfter.proseTasks).length, 0);
    } finally {
      unsub();
      model.dispose();
    }
  } finally {
    if (prevWin === undefined) delete globalThis.window;
    else globalThis.window = prevWin;
  }
});

test('StudioService state includes activeProse at rest and Tasks UI merges live prose tasks', async () => {
  const svc = new StudioService(createMemoryStorageDomain(), { credentials: createMemoryCredentials() });
  await svc.initialize();
  try {
    const res = await svc.operate({ action: 'state' }, { caller: 'ui', userAction: true });
    assert.ok(Array.isArray(res.activeProse));
    assert.equal(res.activeProse.length, 0);
    assert.ok(Array.isArray(res.activeNovels));
    assert.equal(res.activeNovels.length, 0);
  } finally {
    await svc.close();
  }
  const clientSrc = await fs.readFile(path.resolve(process.cwd(), 'src/client.js'), 'utf8');
  assert.ok(clientSrc.includes('const allRuns = [...liveProseRuns, ...liveNovelRuns, ...state.runs];'));
  assert.ok(clientSrc.includes('const totalActiveCount = busyCount + liveProseTasks.length + liveNovelTasks.length;'));
});

test('Header dropdown stacking contexts prevent export/version menus from being occluded by workspace tabs or content', async () => {
  const css = await fs.readFile(path.resolve(process.cwd(), 'src/style.css'), 'utf8');
  assert.match(css, /\.cs-ddb4-dual-work-head\{[^}]*position:relative;z-index:40/);
  assert.match(css, /\.cs-ddb4-dual-panel-tabs\{[^}]*position:relative;z-index:10/);
  assert.match(css, /\.cs-ddb4-dual-doc-workspace\{[^}]*position:relative;z-index:1/);
  assert.match(css, /\.cs-ddb4-studio-silver \.cs-ddb4-topbar\{[^}]*z-index:60/);
});

test('DualPaneStudio renders persistent collapsible left works rail for 1-click work switching', async () => {
  const clientSrc = await fs.readFile(path.resolve(process.cwd(), 'src/client.js'), 'utf8');
  const css = await fs.readFile(path.resolve(process.cwd(), 'src/style.css'), 'utf8');
  assert.ok(clientSrc.includes("WORKS_RAIL_KEY = 'cs-ddb4-works-rail-v1'"));
  assert.ok(clientSrc.includes("className: c('works-rail')"));
  assert.ok(clientSrc.includes("className: c('studio-frame')"));
  assert.match(css, /\.cs-ddb4-works-rail\{[^}]*width:244px/);
  assert.match(css, /\.cs-ddb4-studio-frame\{[^}]*display:flex/);
});

test('InspirationHub Hotspots panel removes 312px cap, renders full list, and provides persistent vertical resize handle', async () => {
  const clientSrc = await fs.readFile(path.resolve(process.cwd(), 'src/client.js'), 'utf8');
  const css = await fs.readFile(path.resolve(process.cwd(), 'src/style.css'), 'utf8');
  assert.ok(clientSrc.includes("HOTSPOT_HEIGHT_KEY = 'cs-ddb4-hot-panel-h-v1'"));
  assert.ok(clientSrc.includes("className: c('inspire-hot-resizer')"));
  assert.ok(!clientSrc.includes('visibleHotItems.slice(0, 24)'));
  assert.match(css, /\.cs-ddb4-inspire-hot-panel \.cs-ddb4-wc-hotspots-grid\{[^}]*max-height:none[^}]*resize:vertical/);
  assert.match(css, /\.cs-ddb4-inspire-hot-resizer\{[^}]*cursor:ns-resize/);
  assert.match(css, /\.cs-ddb4-novel-reading\{[^}]*resize:vertical/);
});

test('audit: paragraph edits require an unambiguous original range', () => {
  const body = '重复段落\n\n中间一段\n\n重复段落';
  const patch = '[ACTION:PATCH]\n<<<ORIGINAL\n重复段落\n===\n第二处的新内容\n>>>';
  assert.equal(parseStudioTurnResponse(patch, { currentBody: body }).action, 'patch-conflict');
  const start = body.lastIndexOf('重复段落');
  const result = parseStudioTurnResponse(patch, { currentBody: body, selectionRange: { start, end: body.length, text: '重复段落' } });
  assert.equal(result.body, '重复段落\n\n中间一段\n\n第二处的新内容');
  const overlapping = '[ACTION:PATCH]\n<<<ORIGINAL\n中间一段\n===\n新中间\n>>>\n<<<ORIGINAL\n新中间\n===\n二次覆盖\n>>>';
  assert.equal(parseStudioTurnResponse(overlapping, { currentBody: body }).action, 'patch-conflict');
});

test('audit: single-page edits keep all legacy slides and identical replies do not regenerate them', () => {
  const pages = Array.from({ length: 15 }, (_, i) => ({ id: `p${i + 1}`, heading: `Page ${i + 1}`, copy: 'A short caption' }));
  const response = items => '[ACTION:PAGES]\n' + JSON.stringify({ mode: 'merge', pages: items });
  const updated = parseStudioTurnResponse(response([{ id: 'p2', heading: 'New heading' }]), { currentPages: pages });
  assert.deepEqual(updated.changedPageIds, ['p2']);
  assert.equal(updated.pages.length, 15);
  assert.deepEqual(updated.pages[14], pages[14]);
  const identical = parseStudioTurnResponse(response([pages[1]]), { currentPages: pages });
  assert.deepEqual(identical.changedPageIds, []);
});

test('audit: AI response preserves local edits made before autosave and retains its own version', async () => {
  const storage = createMemoryStorageDomain();
  let start, finish;
  const started = new Promise(resolve => { start = resolve; });
  const response = new Promise(resolve => { finish = resolve; });
  const service = new StudioService(storage, { ai: { proseChat() { start(); return response; } } });
  await service.initialize();
  const model = createStudioModel(payload => service.operate(payload, { caller: 'ui' }), 10000);
  try {
    const note = await model.create({ title: '初稿' });
    const job = model.proseChat({ noteId: note.id, instruction: '改一下', applyToNote: true, baseRevision: note.revision,
      sourceMeta: [{ url: 'https://example.test/source', title: '材料', ok: true }] });
    await started;
    model.change(note.id, { body: '本地未落盘的手改' });
    finish({ action: 'draft', body: 'AI 的完整正文' });
    const result = await job;
    assert.equal(result.conflict, true);
    assert.equal(model.getSnapshot().drafts[note.id].note.body, '本地未落盘的手改');
    assert.equal(await model.save(note.id), true);
    const saved = storage.table('notes').get(note.id);
    assert.equal(saved.body, '本地未落盘的手改');
    assert.equal(saved.chatHistory[0].sources[0].title, '材料');
    assert.ok(Array.from(storage.table('versions').entries()).some(([, version]) => version.note?.body === 'AI 的完整正文'));
  } finally {
    model.dispose();
    await service.close();
  }
});

test('audit: workspace backup round-trips long drafts, slide plans and conversation sources', () => {
  const body = '要保留到最后一个字'.repeat(3000);
  const note = {
    body,
    design: { style: 'Editorial', palette: ['#112233'], template: EDITORIAL_TEMPLATE },
    pages: Array.from({ length: 14 }, (_, i) => ({ id: `p${i + 1}`, heading: '图页', copy: '文案', imagePrompt: '纸上插图', role: 'diagram' })),
    chatHistory: [{ id: 'first', role: 'user', text: '写一整篇', createdAt: new Date().toISOString(), sources: [{ title: '材料', ok: true }] }],
  };
  const restored = parseWorkspaceBackup(JSON.stringify(buildWorkspaceBackup([note]))).backup.notes[0];
  assert.equal(restored.body, body);
  assert.deepEqual(restored.design.palette, note.design.palette);
  assert.deepEqual(restored.pages, note.pages);
  assert.deepEqual(restored.chatHistory, note.chatHistory);
});

test('audit: a completed first draft does not take over a newly opened blank conversation', async () => {
  const storage = createMemoryStorageDomain();
  let finish;
  const response = new Promise(resolve => { finish = resolve; });
  const service = new StudioService(storage, { ai: { proseChat: () => response } });
  await service.initialize();
  const model = createStudioModel(payload => service.operate(payload, { caller: 'ui' }));
  try {
    const job = model.proseChat({ instruction: '开始写作', applyToNote: true });
    model.select(null);
    finish({ action: 'draft', title: '之前开始的草稿', body: '新稿内容' });
    const result = await job;
    assert.equal(result.created, true);
    assert.equal(model.getSnapshot().selectedId, null);
    assert.equal(storage.table('notes').get(result.note.id).body, '新稿内容');
  } finally {
    model.dispose();
    await service.close();
  }
});

test('Warm Editorial redesign uses collapsible left app rail, full-bleed novel desk, and clean canvas tokens', async () => {
  const clientSrc = await fs.readFile(path.resolve(process.cwd(), 'src/client.js'), 'utf8');
  const novelSrc = await fs.readFile(path.resolve(process.cwd(), 'src/novel-client.js'), 'utf8');
  const css = await fs.readFile(path.resolve(process.cwd(), 'src/style.css'), 'utf8');
  assert.ok(clientSrc.includes("APP_RAIL_KEY = 'cs-ddb4-app-rail-v1'"));
  assert.ok(clientSrc.includes("c('app-rail')"));
  assert.ok(clientSrc.includes("c('app-shell')"));
  assert.ok(novelSrc.includes("c('novel-desk-scroll')"));
  assert.ok(novelSrc.includes("c('novel-rail-head')"));
  assert.ok(novelSrc.includes('modelControl()'));
  assert.match(css, /\.cs-ddb4-root\.cs-ddb4-studio-silver\{[^}]*--cs-ddb4-ed-paper:/);
  assert.match(css, /\.cs-ddb4-root\.cs-ddb4-studio-silver\{[^}]*--cs-ddb4-ed-hairline:/);
  assert.match(css, /\.cs-ddb4-studio-silver \.cs-ddb4-dual-studio\{[^}]*5px minmax\(0,1fr\)/);
  assert.match(css, /\.cs-ddb4-studio-silver \.cs-ddb4-dual-resizer\{[^}]*--cs-ddb4-ed-hairline/);
  assert.match(css, /\.cs-ddb4-app-rail\{[^}]*width:80px/);
  assert.match(css, /\.cs-ddb4-app-rail-btn\{[^}]*flex-direction:column/);
  assert.match(css, /\.cs-ddb4-app-rail-new\{[^}]*background:var\(--dsw-alias-brand-primary\)/);
  assert.ok(!css.includes('radial-gradient(ellipse at 10% 0%'));
});

test('adoptRun safely merges completed image assets onto matching pages even after note body edits', async () => {
  const storage = createMemoryStorageDomain();
  const service = new StudioService(storage, {});
  await service.initialize();
  try {
    const created = await service.operate({ action: 'create', platform: 'xiaohongshu', title: '原标题' }, { caller: 'ui' });
    const pageId = crypto.randomUUID();
    const withPage = await service.operate({
      action: 'update',
      id: created.note.id,
      revision: created.note.revision,
      patch: { body: '初版正文', pages: [{ id: pageId, heading: '封页', copy: '核心观点', imagePrompt: '极简暖调插画' }] },
    }, { caller: 'ui' });
    const edited = await service.operate({
      action: 'update',
      id: created.note.id,
      revision: withPage.note.revision,
      patch: { body: '等待生图期间新增并保存的正文段落' },
    }, { caller: 'ui' });
    const runId = crypto.randomUUID();
    const rawAssetId = crypto.randomUUID();
    const assetId = crypto.randomUUID();
    const ts = new Date().toISOString();
    await service.putRun({
      id: runId,
      noteId: created.note.id,
      stage: 'images',
      status: 'completed',
      progress: 100,
      message: 'Images completed',
      baseRevision: withPage.note.revision,
      input: { pageId },
      inputHash: 'hash-images-merge-1',
      snapshot: { note: withPage.note, settings: service.settings() },
      result: { pages: [{ id: pageId, heading: '封页', copy: '核心观点', imagePrompt: '极简暖调插画', rawAssetId, assetId }] },
      createdAt: ts,
      updatedAt: ts,
    });
    const adopted = await service.operate({ action: 'run.adopt', id: runId }, { caller: 'ui' });
    assert.equal(adopted.note.body, edited.note.body);
    assert.equal(adopted.note.pages[0].rawAssetId, rawAssetId);
    assert.equal(adopted.note.pages[0].assetId, assetId);
  } finally {
    await service.close();
  }
});

test('Client auto-adopts finished image runs globally and renders clear per-image regenerate button', async () => {
  const modelSrc = await fs.readFile(path.resolve(process.cwd(), 'src/model.js'), 'utf8');
  const clientSrc = await fs.readFile(path.resolve(process.cwd(), 'src/client.js'), 'utf8');
  const css = await fs.readFile(path.resolve(process.cwd(), 'src/style.css'), 'utf8');
  assert.match(modelSrc, /async confirmAndFinishImages\(id,\s*\{\s*timeoutMs\s*=\s*600_000/);
  assert.ok(clientSrc.includes('autoAdoptedImageRunsRef'));
  assert.ok(clientSrc.includes("t('toastImagesAutoApplied')"));
  assert.ok(clientSrc.includes("c('vis-regen-btn')"));
  assert.ok(clientSrc.includes("visRegenerateImageBtn"));
  assert.match(css, /\.cs-ddb4-vis-regen-btn\{/);
  assert.match(css, /\.cs-ddb4-vis-live-bar\{/);
});

test('Editorial craftsmanship polish eliminates chatbot avatars, emojis, and heavy AI card chrome', async () => {
  const clientSrc = await fs.readFile(path.resolve(process.cwd(), 'src/client.js'), 'utf8');
  const css = await fs.readFile(path.resolve(process.cwd(), 'src/style.css'), 'utf8');
  for (const emoji of ['✨', '🎨', '🪶']) {
    assert.ok(!dictionaries.zh.dualFollowupHookLabel.includes(emoji));
    assert.ok(!dictionaries.zh.dualFollowupVisualLabel.includes(emoji));
    assert.ok(!dictionaries.zh.dualFollowupDeAiLabel.includes(emoji));
    assert.ok(!dictionaries.en.dualFollowupHookLabel.includes(emoji));
    assert.ok(!dictionaries.en.dualFollowupVisualLabel.includes(emoji));
    assert.ok(!dictionaries.en.dualFollowupDeAiLabel.includes(emoji));
  }
  assert.ok(clientSrc.includes("className: c('brand-icon') + ' ' + c('brand-icon-solid') }, h(Icon, { kind: 'studio'"));
  assert.match(css, /\.cs-ddb4-studio-silver \.cs-ddb4-dual-avatar\{display:none\}/);
  assert.match(css, /\.cs-ddb4-studio-silver \.cs-ddb4-dual-bubble-assistant\{/);
  assert.match(css, /--cs-ddb4-ed-accent:/);
  assert.match(css, /--cs-ddb4-ed-card-shadow:/);
  assert.match(css, /--cs-ddb4-lg-fill:/);
  assert.match(css, /--cs-ddb4-lg-rim:/);
  assert.match(css, /--cs-ddb4-lg-spring:/);
  assert.match(css, /\.cs-ddb4-studio-silver :is\([^)]*\.cs-ddb4-vis-regen-btn[^)]*\)\{[^}]*backdrop-filter:blur/);
  assert.match(css, /\.cs-ddb4-studio-silver \.cs-ddb4-dual-composer\{[^}]*var\(--cs-ddb4-lg-fill-strong\)/);
  assert.match(css, /\.cs-ddb4-studio-silver \.cs-ddb4-note-card\{[^}]*var\(--cs-ddb4-ed-card-shadow\)/);
  assert.ok(!css.includes('linear-gradient(145deg,var(--cs-ddb4-brand-subtle)'));
});

test('Antigravity CLI (agy) provider discovers models, launches browser login terminal, and handles standard + >22k prompts', async () => {
  const sampleModelsOut = [
    'Fetching available models...',
    'gemini-4-neon-high\tGemini 4 Neon (High)',
    'gemini-4-carbon-high\tGemini 4 Carbon (High)',
    'claude-sonnet-5-5-high\tClaude Sonnet 5.5 (High)',
  ].join('\n');
  assert.deepEqual(parseAgyModelsOutput(sampleModelsOut), [
    'gemini-4-neon-high',
    'gemini-4-carbon-high',
    'claude-sonnet-5-5-high',
  ]);

  const calls = [];
  let modelsAuthenticated = true;
  const fakeSpawn = (cmd, args) => {
    calls.push({ cmd, args });
    const child = new EventEmitter();
    child.stdout = new EventEmitter();
    child.stderr = new EventEmitter();
    child.stdin = {
      write(chunk) {
        const text = String(chunk || '').trim();
        if (args.includes('--login') && text === 'test-auth-code-123') {
          process.nextTick(() => {
            child.stdout.emit('data', Buffer.from('Logged in successfully!\n'));
            child.emit('close', 0);
          });
        }
      },
      end() {},
    };
    child.pid = 4242;
    process.nextTick(() => {
      if (args.includes('--version')) {
        child.stdout.emit('data', Buffer.from('1.5.21\n'));
        child.emit('close', 0);
        return;
      }
      if (args.includes('--login')) {
        child.stdout.emit('data', Buffer.from('Open this link in a browser to log in with Google:\n\n  https://accounts.google.com/o/oauth2/auth?redirect_uri=https%3A%2F%2Fantigravity.google%2Foauth-callback&response_type=code&state=state-xyz\n\nThen paste the authorization code:\n'));
        return;
      }
      if (args.includes('models')) {
        if (modelsAuthenticated) {
          child.stdout.emit('data', Buffer.from(sampleModelsOut + '\n'));
          child.emit('close', 0);
        } else {
          child.stderr.emit('data', Buffer.from('Please sign in first.\n'));
          child.emit('close', 1);
        }
        return;
      }
      if (args.includes('--output-format')) {
        child.stdout.emit('data', Buffer.from('{"ok":true}\n'));
        child.emit('close', 0);
        return;
      }
      child.emit('close', 0);
    });
    return child;
  };

  const mgr = createAgentProvidersService({ credentials: null }, { spawnImpl: fakeSpawn });
  const provider = {
    id: 'antigravity-default',
    kind: 'antigravity',
    name: 'Google Antigravity (AI Pro)',
    enabled: true,
    executable: 'agy',
    homeDir: '~/.gemini/antigravity-cli',
    isolatedHomeDir: '',
    launchArgs: '',
    apiBaseUrl: '',
    envText: '',
    models: ['gemini-4-neon-high'],
  };

  const statusReady = await mgr.checkProvider(provider);
  assert.equal(statusReady.status, 'ready');
  assert.equal(statusReady.authenticated, true);
  assert.equal(statusReady.plan, 'Google Antigravity');
  assert.deepEqual(statusReady.discoveredModels, [
    'gemini-4-neon-high',
    'gemini-4-carbon-high',
    'claude-sonnet-5-5-high',
  ]);

  modelsAuthenticated = false;
  const statusNeedAuth = await mgr.checkProvider(provider);
  assert.equal(statusNeedAuth.status, 'needs-attention');
  assert.equal(statusNeedAuth.authenticated, false);

  const openedUrls = [];
  const mgr2 = createAgentProvidersService({ credentials: null }, { spawnImpl: fakeSpawn, openUrlImpl: u => { openedUrls.push(u); return true; } });
  const loginRes = await mgr2.startSubscriptionLogin(provider);
  assert.equal(loginRes.started, true);
  assert.equal(loginRes.needsCode, true);
  assert.equal(loginRes.terminalOpened, undefined);
  assert.ok(loginRes.authUrl.includes('accounts.google.com/o/oauth2/auth'));
  const submitRes = await mgr2.submitSubscriptionLoginCode(provider.id, 'test-auth-code-123');
  assert.equal(submitRes.completed, true);
  assert.equal(openedUrls.length, 1);
  mgr2.close();

  const shortOut = await mgr.generateText({
    provider,
    model: 'gemini-4-neon-high',
    reasoningEffort: 'high',
    sysText: 'Write clearly.',
    userText: 'Draft an opening paragraph.',
    outputFormat: 'text',
  });
  assert.equal(shortOut.trim(), '{"ok":true}');
  const shortCall = calls.find(c => c.args.includes('--output-format') && !c.args.includes('--add-dir'));
  assert.ok(shortCall, 'expected direct -p call for short prompt');
  assert.ok(shortCall.args.includes('--disable-slash-commands'));
  assert.ok(shortCall.args.includes('--effort'));

  const hugePrompt = '长文素材内容。'.repeat(5000);
  const longOut = await mgr.generateText({
    provider,
    model: 'gemini-4-neon-high',
    reasoningEffort: 'medium',
    sysText: 'Write clearly.',
    userText: hugePrompt,
    outputFormat: 'text',
  });
  assert.equal(longOut.trim(), '{"ok":true}');
  const longCall = calls.find(c => c.args.includes('--add-dir'));
  assert.ok(longCall, 'expected --add-dir temp file call for >22000 char prompt');

  await mgr.close();
});

test('independent review model: settings validation, connection check, ai.generate routing and novel role routing', async () => {
  const { StudioService, domainSpec } = await import('../src/store.js');
  const { createConnectionsService } = await import('../src/connections.js');
  const { createAIService } = await import('../src/ai.js');
  const { runNovelStage } = await import('../src/novel.js');
  const { settingsDraft, validateConnectionSettings } = await import('../src/model.js');

  const tables = new Map(Object.keys(domainSpec.tables).map(n => [n, new Map()]));
  const domain = {
    table(name) {
      const m = tables.get(name);
      return {
        entries: () => m.entries(),
        get: id => m.get(id),
        async put(id, val) { m.set(id, structuredClone(val)); },
        async delete(id) { return m.delete(id); },
      };
    },
    async close() {},
  };

  const registry = {
    listProviders: () => [
      { id: 'writer-prov', name: 'Writer Prov' },
      { id: 'critic-prov', name: 'Critic Prov' },
    ],
    listModels: async pid => pid === 'writer-prov'
      ? [{ id: 'writer-model', name: 'Writer' }]
      : [{ id: 'critic-model', name: 'Critic' }],
    resolveModelInfo: async () => ({ reasoning: { efforts: [{ id: 'off' }, { id: 'low' }, { id: 'high' }] } }),
  };

  const connections = createConnectionsService({
    llm: registry,
    agentDefaultModel: { currentSelection: () => ({ provider: 'writer-prov', model: 'writer-model' }) },
  });
  const service = new StudioService(domain, { connections });
  const ui = { caller: 'ui', userAction: true };

  // Save independent review model
  const saved = await service.operate({
    action: 'settings.save',
    text: { provider: 'writer-prov', model: 'writer-model' },
    review: { provider: 'critic-prov', model: 'critic-model', reasoningEffort: 'high' },
  }, ui);
  assert.deepEqual(saved.settings.text, { provider: 'writer-prov', model: 'writer-model' });
  assert.deepEqual(saved.settings.review, { provider: 'critic-prov', model: 'critic-model', reasoningEffort: 'high' });

  // Partial review pair fails
  await assert.rejects(
    service.operate({ action: 'settings.save', settingsRevision: saved.settings.revision, review: { provider: 'critic-prov', model: '' } }, ui),
    err => err.code === 'invalid-input',
  );
  // Non-UI sub: review provider fails
  await assert.rejects(
    service.operate({ action: 'settings.save', settingsRevision: saved.settings.revision, review: { provider: 'sub:agy', model: 'gemini-3-pro' } }),
    err => err.code === 'user-action-required',
  );

  // connections.check target='review' inspects review route
  const { check } = await service.operate({ action: 'connections.check', target: 'review' }, ui);
  assert.equal(check.target, 'review');
  assert.equal(check.status, 'ready');
  assert.equal(check.provider, 'critic-prov');
  assert.equal(check.model, 'critic-model');

  // Frontend settingsDraft & validateConnectionSettings
  const draft = settingsDraft(saved.settings);
  assert.deepEqual(draft.review, { provider: 'critic-prov', model: 'critic-model', reasoningEffort: 'high' });
  assert.deepEqual(validateConnectionSettings(draft), {});
  assert.equal(validateConnectionSettings({ ...draft, review: { provider: 'critic-prov', model: '' } }).reviewModel, 'routePairRequired');

  // ai.generate routes review/recheck to settings.review while plan/draft/package use settings.text
  const recorded = [];
  const ai = createAIService({
    llm: registry,
    agentDefaultModel: { currentSelection: () => ({ provider: 'writer-prov', model: 'writer-model' }) },
    sessionPersistence: { flush: async () => {} },
    agents: {
      create: async ({ agentOptions }) => {
        recorded.push({ provider: agentOptions.provider, model: agentOptions.model });
        let session = null;
        return {
          dispose: async () => {},
          agent: {
            followup: ({ content }) => {
              const payload = JSON.parse(content[0].text);
              let reply;
              if (payload.candidate === undefined) {
                reply = {
                  title: '独立审稿测试标题',
                  titles: ['备选标题一', '备选标题二'],
                  body: '这是一段紧扣双模型独立审稿工作流主题的真实正文，说明为什么写作模型与审核模型必须彻底分开，避免同一模型自写自审导致盲区。'.repeat(4),
                  topics: ['AI写作', '工作流', '效率工具'],
                  pages: [
                    { id: 'p1', template: 'cover', heading: '双模型独立审稿指南', copy: '写作与审核彻底分离', imagePrompt: 'Minimalist studio flat illustration on warm cream paper' },
                    { id: 'p2', template: 'steps', heading: '第一步：写作模型起草', copy: '先由写作模型完成结构展开与正文撰写', imagePrompt: 'Minimalist studio flat illustration on warm cream paper' },
                    { id: 'p3', template: 'cards', heading: '第二步：独立模型审核', copy: '再由独立审核模型交叉把关与复查', imagePrompt: 'Minimalist studio flat illustration on warm cream paper' },
                  ],
                };
              } else {
                reply = {
                  checks: [
                    { criterion: 'audience', status: 'pass', evidence: '写作模型和独立审核模型', fix: '' },
                    { criterion: 'usefulness', status: 'pass', evidence: '避免同一个模型自写自审', fix: '' },
                    { criterion: 'structure', status: 'pass', evidence: '双模型独立审稿工作流实战', fix: '' },
                    { criterion: 'voice', status: 'pass', evidence: '确保成稿更扎实', fix: '' },
                    { criterion: 'claims', status: 'pass', evidence: '', fix: '' },
                    { criterion: 'promise', status: 'pass', evidence: '双模型独立审稿工作流实战', fix: '' },
                  ],
                  summary: 'Independent review passed cleanly.',
                };
              }
              session = [
                { type: 'assistant/message', data: { message: { content: [{ type: 'text', text: JSON.stringify(reply) }] } } },
                { type: 'turn/end', data: { reason: { kind: 'completed' } } },
              ];
            },
            whenIdle: async () => {},
            cancel: async () => {},
            session: { snapshotEvents: () => session },
          },
        };
      },
    },
  });

  const progressUpdates = [];
  const runObj = {
    id: 'run-split-1',
    stage: 'revise',
    input: { platform: 'xiaohongshu', brief: '双模型独立审稿工作流实战', instruction: '优化正文与配图结构', pageCount: 3 },
    snapshot: {
      settings: saved.settings,
      note: {
        id: 'n-split-1',
        platform: 'xiaohongshu',
        revision: 1,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        title: '双模型独立审稿工作流实战',
        titles: ['双模型独立审稿工作流实战', '写作和审核模型分开怎么配'],
        idea: '双模型独立审稿工作流实战',
        body: '为什么很多人用 AI 写稿总觉得最后一段套话多、逻辑偶尔自相矛盾？核心原因往往在于同一个模型既当作者又当审稿人，很难跳出自己刚生成的思维惯性去挑刺。\n\n在这次实践里，我们把写作模型和独立审核模型彻底分开：写作模型专注于把观点、故事和场景写透，保持语言流畅自然；审核模型则站在主编视角逐条核对跑题、结构与表达节奏，避免同一个模型自写自审的盲区。\n\n实际跑通之后你会发现，交叉审核不仅能更敏锐地揪出空洞套话，还能针对标题与正文承诺的一致性给出具体的修改建议，从而确保成稿更扎实。欢迎在评论区聊聊你平时最喜欢的双模型搭配。',
        topics: ['AI写作', '工作流', '效率工具'],
        status: 'draft',
        pages: [
          { id: 'p1', heading: '双模型独立审稿指南', copy: '写作模型与审核模型彻底分离，避免自写自审', imagePrompt: 'Minimalist studio flat illustration on warm cream paper', template: 'cover' },
          { id: 'p2', heading: '第一步：写作模型起草', copy: '先由写作模型完成结构展开与正文撰写', imagePrompt: 'Minimalist studio flat illustration on warm cream paper', template: 'steps' },
          { id: 'p3', heading: '第二步：独立模型审核', copy: '再由独立审核模型交叉把关与质量复查', imagePrompt: 'Minimalist studio flat illustration on warm cream paper', template: 'cards' },
        ],
      },
    },
  };
  await ai.generate({ run: runObj, onProgress: async patch => { progressUpdates.push(patch); } });
  const writeWriting = [...progressUpdates].reverse().find(p => p.writing)?.writing;
  assert.ok(writeWriting?.sessions?.length >= 1, 'expected draft session');
  for (const s of writeWriting.sessions) { assert.equal(s.provider, 'writer-prov'); assert.equal(s.model, 'writer-model'); }

  const reviewUpdates = [];
  await ai.generate({
    run: { ...runObj, id: 'run-split-2', stage: 'review' },
    onProgress: async patch => { reviewUpdates.push(patch); },
  });
  const reviewWriting = [...reviewUpdates].reverse().find(p => p.writing)?.writing;
  assert.ok(reviewWriting?.sessions?.length >= 1, 'expected review session');
  for (const s of reviewWriting.sessions) { assert.equal(s.provider, 'critic-prov'); assert.equal(s.model, 'critic-model'); }

  // novel.js runNovelStage passes role='review' for review step
  const novelRoles = [];
  await runNovelStage(
    {
      brief: { title: '测试小说', genre: '都市', premise: '主角在旧书店发现时间线索', voice: '克制', language: 'zh', pov: 'third-limited', chapterCount: 4, target: 1200 },
      volumes: [{ id: 'v1', title: '第一卷', arc: '起', chapterCount: 4 }],
      chapters: [{ id: 'c1', volumeId: 'v1', title: '第一章', goal: '发现线索', conflict: '时间停滞', turn: '收到匿名信', ending: '决定调查', viewpoint: '林深', scenes: [{ locationTime: '雨夜旧书店', intent: '发现怀表' }], body: '林深推开木门，柜台上的铜怀表正在倒转。' }],
      priorParagraphs: [],
    },
    { step: 'review', chapterId: 'c1' },
    async opts => {
      novelRoles.push(opts.role);
      return {
        raw: JSON.stringify({
          summary: '节奏稳健，因果连贯。',
          checks: [
            { dimension: 'cause', verdict: 'pass', evidence: '', fix: '' },
            { dimension: 'character', verdict: 'pass', evidence: '', fix: '' },
            { dimension: 'continuity', verdict: 'pass', evidence: '', fix: '' },
            { dimension: 'viewpoint', verdict: 'pass', evidence: '', fix: '' },
            { dimension: 'pace', verdict: 'pass', evidence: '', fix: '' },
            { dimension: 'language', verdict: 'pass', evidence: '', fix: '' },
          ],
          handoff: { summary: '林深决定追查怀表来源', characterState: ['林深: 调查旧书店怀表'], newThreads: [], resolvedThreads: [], canonChanges: [] },
          continuity: { facts: [], threads: [] },
        }),
        truncated: false,
      };
    },
    () => {},
  );
  assert.deepEqual(novelRoles, ['review']);

  // Clear review back to empty -> follows writing model cleanly
  const cleared = await service.operate({
    action: 'settings.save',
    settingsRevision: saved.settings.revision,
    review: { provider: '', model: '', reasoningEffort: 'auto' },
  }, ui);
  assert.equal(cleared.settings.review, undefined);
});

test('groupModelsByVendor, classifyTaskHealth and aggregateGlobalTaskHealth work deterministically', async () => {
  const { groupModelsByVendor, classifyTaskHealth, aggregateGlobalTaskHealth, formatDurationCompact } = await import('../src/model.js');

  // Vendor grouping for prefixed and flat IDs
  const grouped = groupModelsByVendor([
    'anthropic/claude-sonnet-4-5',
    'openai/gpt-5',
    'anthropic/claude-opus-4-1',
    'gemini-2.5-pro',
    'deepseek-r1',
    'qwen3-max',
    'my-custom-lora',
  ]);
  assert.deepEqual(grouped.map(g => g.vendor), ['Anthropic (Claude)', 'OpenAI', 'Google (Gemini)', 'DeepSeek', 'Qwen / 通义', 'Other']);
  assert.deepEqual(grouped[0].models, ['anthropic/claude-sonnet-4-5', 'anthropic/claude-opus-4-1']);

  // Traffic-light classification & aggregation
  const now = 1_700_000_000_000;
  const healthy = classifyTaskHealth({ id: 'r1', stage: 'draft', status: 'running', createdAt: new Date(now - 20_000).toISOString(), updatedAt: new Date(now - 10_000).toISOString() }, now);
  assert.equal(healthy.light, 'green');
  assert.equal(healthy.reason, 'running-healthy');

  const slow = classifyTaskHealth({ id: 'r2', stage: 'draft', status: 'running', createdAt: new Date(now - 80_000).toISOString(), updatedAt: new Date(now - 50_000).toISOString() }, now);
  assert.equal(slow.light, 'amber');
  assert.equal(slow.reason, 'running-slow');

  const stalled = classifyTaskHealth({ id: 'r3', stage: 'draft', status: 'running', createdAt: new Date(now - 200_000).toISOString(), updatedAt: new Date(now - 130_000).toISOString() }, now);
  assert.equal(stalled.light, 'red');
  assert.equal(stalled.reason, 'running-stalled');

  // Heavy novel task uses 60s/180s thresholds so 130s is amber, not red
  const novelAmber = classifyTaskHealth({ _liveNovel: true, id: 'novel:g1', phase: 'draft', startedAt: now - 130_000, updatedAt: now - 130_000 }, now);
  assert.equal(novelAmber.light, 'amber');

  const confirm = classifyTaskHealth({ id: 'r4', stage: 'images', status: 'awaiting-confirm', createdAt: new Date(now - 10_000).toISOString(), updatedAt: new Date(now - 10_000).toISOString() }, now);
  assert.equal(confirm.light, 'amber');
  assert.equal(confirm.reason, 'awaiting-confirm');

  const aggRed = aggregateGlobalTaskHealth({
    runs: [
      { id: 'r1', stage: 'draft', status: 'running', createdAt: new Date(now - 20_000).toISOString(), updatedAt: new Date(now - 10_000).toISOString() },
      { id: 'r3', stage: 'review', status: 'running', createdAt: new Date(now - 200_000).toISOString(), updatedAt: new Date(now - 130_000).toISOString() },
    ],
    now,
  });
  assert.equal(aggRed.light, 'red');
  assert.equal(aggRed.reason, 'stalled');
  assert.equal(aggRed.headlineTask.id, 'r3');
  assert.equal(formatDurationCompact(65_000), '1m 05s');
});

test('Google headless ACP browser login and isolated multi-account Gemini paths', async () => {
  const { resolveGeminiPaths, createAgentProvidersService } = await import('../src/agent-providers.js');
  const osMod = await import('node:os');

  const defPaths = resolveGeminiPaths({ kind: 'gemini', homeDir: '~/.gemini', isolatedHomeDir: '' });
  assert.equal(defPaths.geminiCliHome, '');
  assert.equal(defPaths.configDir, path.join(osMod.default.homedir(), '.gemini'));

  const tmpRoot = await fs.mkdtemp(path.join(osMod.default.tmpdir(), 'cs-gem-multi-'));
  try {
    const acct1Home = path.join(tmpRoot, 'acct-1');
    const acct2Home = path.join(tmpRoot, 'acct-2');
    await fs.mkdir(path.join(acct1Home, '.gemini'), { recursive: true });
    await fs.mkdir(path.join(acct2Home, '.gemini'), { recursive: true });
    await fs.writeFile(path.join(acct1Home, '.gemini', 'google_accounts.json'), JSON.stringify({ active: 'alice.writer@gmail.com' }), 'utf8');
    await fs.writeFile(path.join(acct1Home, '.gemini', 'oauth_creds.json'), JSON.stringify({ refresh_token: 'rt-1' }), 'utf8');
    await fs.writeFile(path.join(acct2Home, '.gemini', 'google_accounts.json'), JSON.stringify({ active: 'bob.editor@gmail.com' }), 'utf8');
    await fs.writeFile(path.join(acct2Home, '.gemini', 'oauth_creds.json'), JSON.stringify({ refresh_token: 'rt-2' }), 'utf8');

    const isoPaths = resolveGeminiPaths({ kind: 'gemini', homeDir: '~/.gemini', isolatedHomeDir: acct2Home });
    assert.equal(isoPaths.geminiCliHome, acct2Home);
    assert.equal(isoPaths.configDir, path.join(acct2Home, '.gemini'));

    const spawnCalls = [];
    const openedUrls = [];
    const fakeSpawn = (cmd, args, opts) => {
      spawnCalls.push({ cmd, args, env: opts?.env || {} });
      const child = new EventEmitter();
      child.stdout = new EventEmitter();
      child.stderr = new EventEmitter();
      child.pid = 5151;
      child.stdin = {
        write(chunk) {
          const text = String(chunk || '');
          if (args.includes('--acp') && text.includes('"method":"initialize"')) {
            process.nextTick(() => {
              child.stdout.emit('data', Buffer.from('{"jsonrpc":"2.0","id":1,"result":{"protocolVersion":1}}\n'));
            });
          } else if (args.includes('--acp') && text.includes('"method":"authenticate"')) {
            process.nextTick(() => {
              child.stderr.emit('data', Buffer.from('Visit https://accounts.google.com/o/oauth2/v2/auth?state=gem2\n'));
            });
          }
        },
        end() {},
      };
      process.nextTick(() => {
        if (args.includes('--version')) {
          child.stdout.emit('data', Buffer.from('0.67.0\n'));
          child.emit('close', 0);
        }
      });
      return child;
    };

    const mgr = createAgentProvidersService(
      { credentials: null },
      { spawnImpl: fakeSpawn, openUrlImpl: u => { openedUrls.push(u); return true; } },
    );

    const p1 = { id: 'gemini-1', kind: 'gemini', name: 'Google #1', enabled: true, executable: 'gemini', homeDir: '~/.gemini', isolatedHomeDir: acct1Home, models: ['gemini-4-carbon'] };
    const p2 = { id: 'gemini-2', kind: 'gemini', name: 'Google #2', enabled: true, executable: 'gemini', homeDir: '~/.gemini', isolatedHomeDir: acct2Home, models: ['gemini-4-carbon'] };

    const st1 = await mgr.checkProvider(p1);
    const st2 = await mgr.checkProvider(p2);
    assert.equal(st1.status, 'ready');
    assert.equal(st2.status, 'ready');
    assert.ok(st1.identity.startsWith('al'));
    assert.ok(st2.identity.startsWith('bo'));
    assert.notEqual(st1.identity, st2.identity);

    const loginRes = await mgr.startSubscriptionLogin(p2, { relogin: true });
    assert.equal(loginRes.started, true);
    assert.equal(loginRes.terminalOpened, undefined);
    assert.ok(loginRes.authUrl.includes('accounts.google.com/o/oauth2/v2/auth?state=gem2'));
    assert.equal(openedUrls.length, 1);
    assert.ok(spawnCalls.some(c => c.args.includes('--acp') && c.env.GEMINI_CLI_HOME === acct2Home));
    await assert.rejects(fs.stat(path.join(acct2Home, '.gemini', 'oauth_creds.json')));
    mgr.close();
  } finally {
    await fs.rm(tmpRoot, { recursive: true, force: true });
  }
});

test('t3code-style Antigravity code-paste login, isolated acp_token.json multi-account, and providers.loginSubmit guard', async () => {
  const { validateAntigravityLoginResponse, resolveAntigravityPaths, createAgentProvidersService } = await import('../src/agent-providers.js');
  const { StudioService } = await import('../src/store.js');
  const osMod = await import('node:os');

  // 1. validateAntigravityLoginResponse checks
  const pending = { redirectUri: 'https://antigravity.google/oauth-callback', state: 'st-123' };
  assert.equal(validateAntigravityLoginResponse(pending, '  4/0AeanS0_abc-123  '), '4/0AeanS0_abc-123');
  assert.equal(
    validateAntigravityLoginResponse(pending, 'https://antigravity.google/oauth-callback?state=st-123&code=mycode'),
    'https://antigravity.google/oauth-callback?state=st-123&code=mycode',
  );
  assert.equal(validateAntigravityLoginResponse(pending, 'https://antigravity.google/oauth-callback?state=wrong&code=mycode'), '');
  assert.equal(validateAntigravityLoginResponse(pending, 'bad\ncode'), '');

  // 2. Isolated multi-account Antigravity status + ACP text generation
  const tmpRoot = await fs.mkdtemp(path.join(osMod.default.tmpdir(), 'cs-agy-multi-'));
  try {
    const iso1 = path.join(tmpRoot, 'acct-1');
    const iso2 = path.join(tmpRoot, 'acct-2');
    const paths2 = resolveAntigravityPaths({ id: 'antigravity-2', isolatedHomeDir: iso2 });
    assert.equal(paths2.isIsolated, true);
    assert.equal(paths2.tokenPath, path.join(iso2, 'antigravity-acp', 'antigravity-oauth-token'));

    await fs.mkdir(path.dirname(paths2.tokenPath), { recursive: true });
    await fs.writeFile(paths2.tokenPath, 'OPAQUE_ENCRYPTED_TOKEN_PAYLOAD', 'utf8');
    await fs.mkdir(path.dirname(paths2.authStatePath), { recursive: true });
    await fs.writeFile(paths2.authStatePath, JSON.stringify({ email: 'second.user@gmail.com' }), 'utf8');

    const spawnCalls = [];
    const fakeSpawn = (cmd, args, opts) => {
      spawnCalls.push({ cmd, args, env: opts?.env || {} });
      const child = new EventEmitter();
      child.stdout = new EventEmitter();
      child.stderr = new EventEmitter();
      child.pid = 6161;
      child.stdin = {
        write(chunk) {
          const text = String(chunk || '').trim();
          if (args.includes('acp') && text.includes('"method":"initialize"')) {
            process.nextTick(() => child.stdout.emit('data', Buffer.from('{"jsonrpc":"2.0","id":1,"result":{"protocolVersion":1}}\n')));
          } else if (args.includes('acp') && text.includes('"method":"session/new"')) {
            process.nextTick(() => child.stdout.emit('data', Buffer.from('{"jsonrpc":"2.0","id":2,"result":{"sessionId":"sid-2","models":{"availableModels":[{"modelId":"gemini-4-neon-high"}]}}}\n')));
          } else if (args.includes('acp') && text.includes('"method":"session/set_model"')) {
            process.nextTick(() => child.stdout.emit('data', Buffer.from('{"jsonrpc":"2.0","id":3,"result":{}}\n')));
          } else if (args.includes('acp') && text.includes('"method":"session/prompt"')) {
            process.nextTick(() => {
              child.stdout.emit('data', Buffer.from('{"jsonrpc":"2.0","method":"session/update","params":{"sessionId":"sid-2","update":{"sessionUpdate":"agent_message_chunk","content":{"type":"text","text":"ACP_OK"}}}}\n'));
              child.stdout.emit('data', Buffer.from('{"jsonrpc":"2.0","id":4,"result":{"stopReason":"end_turn"}}\n'));
            });
          }
        },
        end() {},
      };
      process.nextTick(() => {
        if (args.includes('--version')) {
          child.stdout.emit('data', Buffer.from('1.5.21\n'));
          child.emit('close', 0);
        }
      });
      return child;
    };

    const mgr = createAgentProvidersService({ credentials: null }, { spawnImpl: fakeSpawn });
    const p1Unauth = { id: 'antigravity-1', kind: 'antigravity', name: 'Agy #1', enabled: true, executable: 'agy', isolatedHomeDir: iso1, models: ['gemini-4-neon-high'] };
    const p2Auth = { id: 'antigravity-2', kind: 'antigravity', name: 'Agy #2', enabled: true, executable: 'agy', isolatedHomeDir: iso2, models: ['gemini-4-neon-high'] };

    const st1 = await mgr.checkProvider(p1Unauth);
    assert.equal(st1.status, 'needs-attention');
    assert.equal(st1.authenticated, false);
    await assert.rejects(() => mgr.generateText({ provider: p1Unauth, model: 'gemini-4-neon-high', sysText: 's', userText: 'u' }), { code: 'not-configured' });

    const st2 = await mgr.checkProvider(p2Auth);
    assert.equal(st2.status, 'ready');
    assert.equal(st2.authenticated, true);
    assert.ok(st2.identity.startsWith('se'));
    assert.deepEqual(st2.discoveredModels, ['gemini-4-neon-high']);

    const out = await mgr.generateText({ provider: p2Auth, model: 'gemini-4-neon-high', sysText: 's', userText: 'u', outputFormat: 'text' });
    assert.equal(out, 'ACP_OK');
    assert.ok(spawnCalls.some(c => c.env.GEMINI_HOME === iso2 && c.env.AGY_ACP_FORCE_FILE_STORAGE === '1' && c.env.SSH_CONNECTION));
    mgr.close();
  } finally {
    await fs.rm(tmpRoot, { recursive: true, force: true });
  }

  // 3. StudioService rejects non-UI providers.loginSubmit
  const service = new StudioService(createMemoryStorageDomain(), {});
  await assert.rejects(
    () => service.operate({ action: 'providers.loginSubmit', id: 'antigravity-default', code: 'abc' }, { caller: 'tool', userAction: false }),
    { code: 'user-action-required' },
  );
});
