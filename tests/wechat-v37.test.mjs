import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { randomBytes } from 'node:crypto';
import { StudioService, designSchema, settingsSchema, DEFAULT_SETTINGS, resolveResumeStep } from '../src/store.js';
import { promptFor, validateCandidate } from '../src/ai.js';
import { createWeChatService, wechatCredentialKey, canonicalWeChatBase } from '../src/wechat-api.js';
import { validateReferenceUrl, extractArticleFromHtml, fetchArticleReference } from '../src/article-extract.js';
import {
  HOTSPOT_SOURCES,
  parseRssItems,
  parseWeiboPayload,
  parseZhihuPayload,
  parseDouyinPayload,
  parseToutiaoPayload,
  parseBilibiliPayload,
  parseHackerNewsPayload,
  fetchHotspots,
  fetchHotspotContext,
  fetchTopicLiveNews,
  extractSearchQueries,
  clearHotspotsCache,
} from '../src/hotspots.js';
import { requestedBodyLength, evaluateDraft, validatePlan, WECHAT_LIMITS, WECHAT_CRAFT_STANDARD, getWritingGuide, scanWeChatAiFlavor, analyzeVoiceSamples, formatVoiceDnaPrompt } from '../src/writing-system.js';
import { createAIService } from '../src/ai.js';
import {
  WECHAT_LENGTH_TIERS,
  WECHAT_VOICE_STYLES,
  WECHAT_REFERENCE_ANGLES,
  WECHAT_HOTSPOT_SOURCES,
  WECHAT_HOTSPOT_ANGLES,
  analyzeWeChatReferenceArticle,
  buildWeChatFromReferencesBrief,
  buildWeChatFromHotspotsBrief,
  renderWeChatArticleHtml,
  resolveWeChatTheme,
  validateWeChatHtmlFragment,
  wrapWeChatMobilePreview,
  WECHAT_THEMES,
  extractWeChatChapters,
  buildWeChatChapterRevisePrompt,
  buildWeChatOutlineTemplate,
  WECHAT_HOTSPOT_PRESET_FEEDS,
  scoreHotspotForAccount,
  analyzeWeChatMetrics,
  buildAiDeepBreakdownPrompt,
  splitWeChatToXiaohongshuSeries,
  autoPlaceWeChatFigures,
  extractWeChatViewpoints,
  recommendedWeChatPageCount,
  wechatDraftContentHash,
  isWeChatDraftOutOfSync,
} from '../src/wechat-format.js';
import { createStudioModel, settingsDraft, wechatSettingsDraft, validateConnectionSettings, imageConfigStatus, parseStudioCommand, STUDIO_SLASH_COMMANDS, WECHAT_ACCOUNT_STARTER_PRESETS, buildAccountWinningMemory, splitBodyToPages, XHS_CONTENT_FUNNELS, XHS_HOTSPOT_ANGLES, normalizeIdeaBankItem, topicCardToIdeaItem, findSimilarPublishedNote, computeIdeaBankMetrics, explodeTopicToMatrix, buildInfiniteXhsTopicPrompt, buildXhsFromHotspotsBrief, buildNoteMultiplicationIdeas, planWeeklySlots, analyzeVoiceSamplesLocal, recallRelevantMaterials, formatRecalledMaterialsBlock, buildOmniChannelPackage, parseAnalyticsText, diagnoseNotePerformance, buildAccountAttributionReport } from '../src/model.js';
import { createMediaService, imageRequest, imageCredentialKey } from '../src/media.js';
import { EDITORIAL_TEMPLATE, NATIVE_TEMPLATE, VISUAL_STYLES, PHOTO_STYLES, applyVisualStyle, landscapeImageSize, nativeLayouts, nativeLayout, parseChartSeries, parseTimelineItems, parseMultiStats, parseDonutSeries, parseFlowSteps, parseQuoteCard, resolveWeChatFigurePalette } from '../src/visual.js';
import { renderEditorialPage, auditCoverVisualTelemetry, renderFeedSimulationPng } from '../src/editorial.js';
import { createCanvas } from '@napi-rs/canvas';
import { dictionaries } from '../src/locales.js';

function memoryDomain() {
  const tables = new Map();
  const table = name => {
    if (!tables.has(name)) tables.set(name, new Map());
    const map = tables.get(name);
    return {
      get: id => map.get(id),
      put: async (id, value) => { map.set(id, structuredClone(value)); },
      delete: async id => { map.delete(id); },
      entries: () => map.entries(),
    };
  };
  return { table, close: async () => {} };
}

function memoryCredentials() {
  const secrets = new Map();
  return {
    secrets,
    readRecord: async key => secrets.get(key) ?? null,
    describeRecord: async key => {
      const rec = secrets.get(key);
      return rec ? { configured: true, kind: rec.kind } : { configured: false };
    },
    modifyRecord: async (key, fn) => {
      const next = await fn(secrets.get(key) ?? null);
      if (next == null) secrets.delete(key);
      else secrets.set(key, structuredClone(next));
      return next;
    },
    deleteRecord: async key => { secrets.delete(key); },
  };
}

test('WeChat API credentials stay bound per AppID, never echo, and handle IP whitelist / errcodes accurately', async () => {
  const creds = memoryCredentials();
  const received = [];
  const server = http.createServer(async (req, res) => {
    const chunks = [];
    for await (const ch of req) chunks.push(ch);
    const body = Buffer.concat(chunks).toString('utf8');
    received.push({ method: req.method, url: req.url, body });
    if (req.url === '/cgi-bin/stable_token') {
      const parsed = JSON.parse(body);
      if (parsed.appid === 'wx_ip_blocked') {
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ errcode: 40164, errmsg: 'invalid ip 203.0.113.42 ipv6 ::ffff:203.0.113.42, not in whitelist rid: abc' }));
        return;
      }
      if (parsed.secret === 'bad_secret') {
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ errcode: 40125, errmsg: 'invalid appsecret' }));
        return;
      }
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ access_token: 'tok_demo_12345', expires_in: 7200 }));
      return;
    }
    res.writeHead(404);
    res.end();
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  try {
    const service = createWeChatService({ credentials: creds });
    assert.equal(canonicalWeChatBase(baseUrl + '/'), baseUrl);
    assert.notEqual(wechatCredentialKey('wx_a'), wechatCredentialKey('wx_b'));

    await service.setSecret('super-secret-xyz', { appId: 'wx_demo_ok' });
    assert.equal(await service.hasSecret({ appId: 'wx_demo_ok' }), true);
    assert.equal(await service.hasSecret({ appId: 'wx_other' }), false);

    const ok = await service.checkConnection({ revision: 3, wechat: { appId: 'wx_demo_ok', apiBaseUrl: baseUrl } });
    assert.equal(ok.status, 'ready');
    assert.equal(ok.code, 'wechat-credentials-ready');
    assert.equal(ok.settingsRevision, 3);

    await service.setSecret('sec_ip', { appId: 'wx_ip_blocked' });
    const ipErr = await service.checkConnection({ revision: 4, wechat: { appId: 'wx_ip_blocked', apiBaseUrl: baseUrl } });
    assert.equal(ipErr.status, 'warning');
    assert.equal(ipErr.code, 'wechat-ip-whitelist');
    assert.equal(ipErr.ip, '203.0.113.42');
    assert.ok(ipErr.message.includes('203.0.113.42'));

    await service.setSecret('bad_secret', { appId: 'wx_bad_sec' });
    const secErr = await service.checkConnection({ revision: 5, wechat: { appId: 'wx_bad_sec', apiBaseUrl: baseUrl } });
    assert.equal(secErr.status, 'error');
    assert.equal(secErr.code, 'wechat-invalid-secret');

    await service.clearSecret({ appId: 'wx_demo_ok' });
    assert.equal(await service.hasSecret({ appId: 'wx_demo_ok' }), false);
  } finally {
    server.close();
  }
});

test('StudioService pushes WeChat draft E2E (cover add_material + inline uploadimg + draft/add + draft/update) with UI authority enforcement', async () => {
  const creds = memoryCredentials();
  const domain = memoryDomain();
  const calls = [];
  const server = http.createServer(async (req, res) => {
    const chunks = [];
    for await (const ch of req) chunks.push(ch);
    const buf = Buffer.concat(chunks);
    const url = new URL(req.url, 'http://127.0.0.1');
    calls.push({ path: url.pathname, query: Object.fromEntries(url.searchParams.entries()), len: buf.length, text: url.pathname.includes('draft') || url.pathname.includes('token') ? buf.toString('utf8') : '' });
    res.writeHead(200, { 'content-type': 'application/json' });
    if (url.pathname === '/cgi-bin/stable_token') {
      res.end(JSON.stringify({ access_token: 'tok_live_999', expires_in: 7200 }));
      return;
    }
    if (url.pathname === '/cgi-bin/material/add_material') {
      assert.equal(url.searchParams.get('type'), 'image');
      assert.ok(buf.includes(Buffer.from('name="media"')));
      res.end(JSON.stringify({ media_id: 'thumb_media_001', url: 'https://mmbiz.qpic.cn/cover.png' }));
      return;
    }
    if (url.pathname === '/cgi-bin/media/uploadimg') {
      assert.ok(buf.includes(Buffer.from('name="media"')));
      res.end(JSON.stringify({ url: 'https://mmbiz.qpic.cn/inline-fig-1.png' }));
      return;
    }
    if (url.pathname === '/cgi-bin/draft/add') {
      const payload = JSON.parse(buf.toString('utf8'));
      assert.equal(payload.articles.length, 1);
      assert.equal(payload.articles[0].thumb_media_id, 'thumb_media_001');
      assert.ok(payload.articles[0].content.includes('https://mmbiz.qpic.cn/inline-fig-1.png'));
      assert.equal(payload.articles[0].need_open_comment, 1);
      res.end(JSON.stringify({ media_id: 'draft_media_abc123' }));
      return;
    }
    if (url.pathname === '/cgi-bin/draft/update') {
      const payload = JSON.parse(buf.toString('utf8'));
      assert.equal(payload.media_id, 'draft_media_abc123');
      assert.equal(payload.index, 0);
      assert.equal(payload.articles.thumb_media_id, 'thumb_media_001');
      res.end(JSON.stringify({ errcode: 0, errmsg: 'ok' }));
      return;
    }
    res.writeHead(404);
    res.end();
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  try {
    let studio;
    const wechat = createWeChatService({ credentials: creds }, { getAsset: id => studio.getAsset(id) });
    studio = new StudioService(domain, { wechat });

    // Tool caller MUST be rejected when trying to save AppSecret or push draft
    await assert.rejects(
      () => studio.operate({ action: 'settings.save', wechat: { appId: 'wx12345', appSecret: 'sec' } }, { caller: 'tool', userAction: false }),
      err => err.code === 'user-action-required',
    );

    const saved = await studio.operate({
      action: 'settings.save',
      wechat: { appId: 'wx_push_test', appSecret: 'my_real_secret_42', apiBaseUrl: baseUrl, defaultAuthor: '林舟', needOpenComment: true },
    }, { caller: 'ui', userAction: true });
    assert.equal(saved.settings.wechat.appId, 'wx_push_test');
    assert.equal(saved.settings.wechat.hasSecret, true);
    assert.equal(JSON.stringify(saved).includes('my_real_secret_42'), false);

    // Create a WeChat article with cover + 1 inline figure
    const { note: created } = await studio.operate({ action: 'create', platform: 'wechat', title: '公众号直连推送测试文章' }, { caller: 'ui', userAction: true });
    const { note: edited } = await studio.operate({
      action: 'update', id: created.id, revision: created.revision,
      patch: {
        digest: '这是一篇测试直连推送到微信公众号后台草稿箱的摘要。',
        body: '开篇导语段落。\n\n## 01 第一部分\n\n详细拆解内容与真实边界。\n\n## 02 第二部分\n\n实操步骤与复盘清单。',
        pages: [
          { id: 'cover', heading: '公众号直连测试封面', copy: '自动上传 2.35:1 封面', template: 'cover' },
          { id: 'fig-1', heading: '流程示意图', copy: '01 配置 AppID\n02 一键推送草稿箱', template: 'steps' },
        ],
      },
    }, { caller: 'ui', userAction: true });

    // Tool caller cannot push to WeChat Draft Box
    await assert.rejects(
      () => studio.operate({ action: 'wechat.pushDraft', noteId: edited.id }, { caller: 'tool', userAction: false }),
      err => err.code === 'user-action-required',
    );

    // First push -> draft/add
    const firstPush = await studio.operate({
      action: 'wechat.pushDraft', noteId: edited.id, contentSourceUrl: 'https://example.com/ref-article', needOpenComment: true,
    }, { caller: 'ui', userAction: true });
    assert.equal(firstPush.draft.mediaId, 'draft_media_abc123');
    assert.equal(firstPush.draft.updated, false);
    assert.equal(firstPush.draft.uploadedImages, 2);
    assert.equal(firstPush.note.wechatDraft.mediaId, 'draft_media_abc123');
    assert.equal(firstPush.note.sourceUrl, 'https://example.com/ref-article');

    // Second push with updateExisting -> draft/update
    const secondPush = await studio.operate({
      action: 'wechat.pushDraft', noteId: edited.id, updateExisting: true,
    }, { caller: 'ui', userAction: true });
    assert.equal(secondPush.draft.updated, true);
    assert.equal(secondPush.draft.updatedCount, 2);
    assert.equal(secondPush.note.wechatDraft.updatedCount, 2);
    assert.ok(calls.some(c => c.path === '/cgi-bin/draft/add'));
    assert.ok(calls.some(c => c.path === '/cgi-bin/draft/update'));
  } finally {
    server.close();
  }
});

test('Article extractor blocks SSRF hosts, detects CAPTCHA honestly, and parses WeChat / web HTML cleanly', async () => {
  // SSRF blocks
  for (const bad of ['http://localhost:8080/a', 'http://127.0.0.1/secret', 'http://192.168.1.5/admin', 'http://10.0.0.1/x', 'ftp://example.com/file', 'not-a-url']) {
    assert.throws(() => validateReferenceUrl(bad));
  }

  // WeChat article HTML extraction
  const wechatHtml = `<!doctype html><html><head><title>ignored</title><meta property="og:site_name" content="效率实验室"/></head><body>
    <h1 id="activity-name">为什么 90% 的知识库最终都在吃灰？</h1>
    <a id="js_name">效率实验室 · 林舟</a>
    <div id="js_content">
      <p>很多人收藏了上千篇文章，但真正用上的不到 5%。</p>
      <h2>01 问题不在工具，而在缺少输出闭环</h2>
      <p>只收集不改写，收藏夹只会成为焦虑仓库。</p>
      <blockquote>好内容只有转化为具体检查清单，才算真正消化。</blockquote>
      <ul><li>每周五固定清理收件箱</li><li>每篇长文只留 1 个可执行动作</li></ul>
    </div></body></html>`;
  const extracted = extractArticleFromHtml(wechatHtml, 'https://mp.weixin.qq.com/s/test123');
  assert.equal(extracted.domain, 'mp.weixin.qq.com');
  assert.equal(extracted.title, '为什么 90% 的知识库最终都在吃灰？');
  assert.equal(extracted.author, '效率实验室 · 林舟');
  assert.ok(extracted.headings.includes('01 问题不在工具，而在缺少输出闭环'));
  assert.ok(extracted.content.includes('## 01 问题不在工具，而在缺少输出闭环'));
  assert.ok(extracted.content.includes('> 好内容只有转化为具体检查清单'));

  // CAPTCHA / verification page MUST be detected cleanly with zero bypass
  const captchaHtml = `<!doctype html><html><head><title>环境异常</title></head><body><p>当前环境异常，完成验证后即可继续访问</p></body></html>`;
  assert.throws(() => extractArticleFromHtml(captchaHtml, 'https://mp.weixin.qq.com/s/blocked'), err => err.code === 'reference-blocked-or-captcha');

  // Local test server with allowPrivate: true
  const server = http.createServer((_req, res) => {
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    res.end(wechatHtml);
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  try {
    const fetched = await fetchArticleReference(`http://127.0.0.1:${server.address().port}/post`, { allowPrivate: true });
    assert.equal(fetched.title, '为什么 90% 的知识库最终都在吃灰？');
    assert.ok(fetched.charCount > 40);
  } finally {
    server.close();
  }

  // Official X/Twitter oEmbed extraction for public status URLs
  const xRef = await fetchArticleReference('https://x.com/kobeissiletter/status/2123789428862660980?a=test&s=46', {
    fetchImpl: async url => {
      assert.ok(url.startsWith('https://publish.twitter.com/oembed?url='));
      assert.ok(url.includes(encodeURIComponent('https://x.com/kobeissiletter/status/2123789428862660980')));
      return {
        ok: true,
        status: 200,
        json: async () => ({
          author_name: 'The Kobeissi Letter',
          html: '<blockquote class="twitter-tweet"><p lang="en">BREAKING: Global macro shift accelerates.<br><br>Key takeaway for investors.</p>&mdash; The Kobeissi Letter</blockquote>',
        }),
      };
    },
  });
  assert.equal(xRef.domain, 'x.com');
  assert.equal(xRef.siteName, 'X (Twitter)');
  assert.ok(xRef.author.includes('The Kobeissi Letter'));
  assert.ok(xRef.content.includes('Global macro shift accelerates.'));

  // Stale-host discriminator error maps to friendly host-reload-required
  const staleModel = createStudioModel(async payload => {
    if (payload.action === 'reference.fetch' || payload.action === 'wechat.pushDraft') {
      throw Object.assign(new Error("action: Invalid discriminator value. Expected 'list' | 'read'"), { code: 'invalid-input' });
    }
    return {};
  });
  try {
    const refErr = await staleModel.fetchReference('https://example.com/a');
    assert.equal(refErr.error?.code, 'host-reload-required');
    assert.ok(refErr.error?.message.includes('v3.7.0'));
    const pushErr = await staleModel.pushWeChatDraft('11111111-1111-4111-8111-111111111111');
    assert.equal(pushErr.error?.code, 'host-reload-required');
  } finally {
    staleModel.dispose();
  }

  // Stale v3.5 backend rejecting account.platform degrades gracefully without losing user's new WeChat account
  let accountCalls = 0;
  const staleAcctModel = createStudioModel(async payload => {
    if (payload.action === 'account.save') {
      accountCalls++;
      if (payload.account.platform !== undefined) {
        throw Object.assign(new Error('account: Unrecognized key: "platform"'), { code: 'invalid-input' });
      }
      return { account: { id: '33333333-3333-4333-8333-333333333333', revision: 1, ...payload.account } };
    }
    return {};
  });
  try {
    const res = await staleAcctModel.saveAccount({ name: '听风的文明切片', field: '科技与历史', audience: '喜欢科技', voice: '克制清晰', visualStyle: '', signature: '', platform: 'wechat', pillars: [] });
    assert.equal(accountCalls, 2);
    assert.equal(res?.account?.name, '听风的文明切片');
    assert.equal(res?.account?.platform, 'wechat');
    assert.equal(res?.hostReloadRequired, true);
    assert.equal(staleAcctModel.getSnapshot().error, null);
  } finally {
    staleAcctModel.dispose();
  }
});

test('WeChat length options support 1500 to 10,000-char flagship essays (万字长文) while XHS remains strictly bounded', () => {
  assert.equal(WECHAT_LENGTH_TIERS.length, 7);
  assert.equal(WECHAT_LENGTH_TIERS.at(-1).id, 'wc10000');
  assert.equal(WECHAT_LENGTH_TIERS.at(-1).chars, 10000);
  assert.equal(WECHAT_LIMITS.bodyMax, 16000);

  // Chinese & numeric long-form recognition for WeChat
  assert.equal(requestedBodyLength({ input: { platform: 'wechat', brief: '写一篇万字长文深度拆解 AI 协作演进' } })?.target, 10000);
  assert.equal(requestedBodyLength({ input: { platform: 'wechat', instruction: '扩写到 10000 字深度专题' } })?.target, 10000);
  assert.equal(requestedBodyLength({ input: { platform: 'wechat', brief: '写一篇 8000 字行业专题' } })?.target, 8000);
  assert.equal(requestedBodyLength({ input: { platform: 'wechat', brief: '写一篇五千字复盘专栏' } })?.target, 5000);
  assert.equal(requestedBodyLength({ input: { platform: 'wechat', brief: '写一篇 6500 字研究文章' } })?.target, 6500);

  // Xiaohongshu still rejects >3000 chars
  assert.equal(requestedBodyLength({ input: { platform: 'xiaohongshu', brief: '写一篇万字长文' } }), null);
  assert.equal(requestedBodyLength({ input: { platform: 'xiaohongshu', brief: '写一篇 8000 字笔记' } }), null);

  // Reference brief builder respects 20,000-char materials ceiling & includes anti-plagiarism framing
  assert.equal(WECHAT_REFERENCE_ANGLES.length, 4);
  const built = buildWeChatFromReferencesBrief([
    { title: '参考好文 A', author: '作者甲', url: 'https://example.com/a', headings: ['背景', '方法'], content: '内容段落。'.repeat(500) },
    { title: '参考好文 B', author: '作者乙', url: 'https://example.com/b', headings: ['反例'], content: '对比内容。'.repeat(500) },
  ], { angle: 'critique', targetLength: 'wc10000', customNote: '结合小团队真实约束' });
  assert.ok(built.materials.length <= 19200);
  assert.ok(built.brief.includes('10000'));
  assert.ok(built.brief.includes('严禁整段照搬洗稿'));
  assert.equal(built.pageCount, 8);
  assert.equal(built.sourceUrl, 'https://example.com/a');

  // Evaluate a 9500-char WeChat draft passes body-length check
  const chapter = i => `## 0${i} 第${i}章深度拆解\n\n` + `本节通过具体步骤与核对边界说明第${i}个关键环节，例如先列出输入输出，再检查停止条件。`.repeat(30);
  const bigBody = Array.from({ length: 7 }, (_, i) => chapter(i + 1)).join('\n\n');
  const res = evaluateDraft({
    title: '万字深研：小团队如何用结构化工作流构建长期内容复利体系',
    digest: '系统拆解从碎片收集到可复用方法论资产的完整七步框架，附工具边界与反例清单。',
    titles: ['万字深度复盘：建立个人与团队的内容复利工作流'],
    body: bigBody,
    topics: ['深度研究', '知识管理', 'AI工作流'],
    pages: Array.from({ length: 8 }, (_, idx) => ({
      id: idx === 0 ? 'cover' : `fig-${idx}`,
      heading: idx === 0 ? '万字深研：内容复利体系' : `第${idx}章结构图解`,
      copy: idx === 0 ? '七大核心模块拆解' : `核心动作 ${idx}：明确输入、动作与核对边界`,
      imagePrompt: `极简排版信息图 ${idx}`,
      template: idx === 0 ? 'cover' : 'cards',
    })),
  }, { run: { input: { platform: 'wechat', pageCount: 8, brief: '写一篇 10000 字万字长文' } } });
  assert.equal(res.local.issues.filter(i => i.severity === 'block').length, 0, JSON.stringify(res.local.issues));
});

test('Stale-host save fallback strips unrecognized design keys cleanly (fixing align/aspectRatio/brandMark mismatch)', async () => {
  const patches = [];
  const baseNote = {
    id: '11111111-1111-4111-8111-111111111111',
    platform: 'xiaohongshu',
    revision: 2,
    title: '测试笔记',
    idea: '想法',
    body: '正文内容',
    topics: ['AI'],
    pages: [{ id: 'p1', heading: '封面', copy: '副标题', mediaAssetId: '22222222-2222-4222-8222-222222222222' }],
    status: 'writing',
    design: { template: 'black-gold-editorial-v1', style: '曜石黑金', palette: ['#101112', '#F4EEDF', '#FFA348'], aspectRatio: '3:4', brandMark: '胡说AI', fontScale: 'normal', align: 'left', showDecor: true },
    createdAt: '2026-11-20T00:00:00Z',
    updatedAt: '2026-11-20T00:00:00Z',
  };
  const model = createStudioModel(async payload => {
    if (payload.action === 'state') return { notes: [], accounts: [], runs: [], settings: DEFAULT_SETTINGS };
    if (payload.action === 'read') return { note: structuredClone(baseNote) };
    if (payload.action === 'update') {
      patches.push(structuredClone(payload.patch));
      // Simulate a very old cached host that rejects align, fontScale, showDecor, aspectRatio, brandMark, AND mediaAssetId
      if (payload.patch.design?.align !== undefined) {
        throw Object.assign(new Error('patch.design: Unrecognized key: "align"'), { code: 'invalid-input' });
      }
      if (payload.patch.design?.aspectRatio !== undefined || payload.patch.design?.brandMark !== undefined) {
        throw Object.assign(new Error('patch.design: Unrecognized keys in object: "aspectRatio", "brandMark"'), { code: 'invalid-input' });
      }
      return { note: { ...baseNote, ...payload.patch, revision: 3, updatedAt: '2026-11-23T00:00:00Z' } };
    }
    return {};
  }, 5000);
  try {
    await model.refresh();
    model.select(baseNote.id);
    await new Promise(r => setTimeout(r, 20));
    model.change(baseNote.id, { design: { ...baseNote.design, align: 'center' } });
    const ok = await model.save(baseNote.id);
    assert.equal(ok, true);
    assert.equal(patches.length, 3); // initial -> strip v3.5 -> strip v3.4 -> succeeds!
    const draft = model.getSnapshot().drafts[baseNote.id];
    assert.equal(draft.dirty, false);
    assert.equal(draft.note.revision, 3);
    assert.equal(draft.note.design.align, 'center'); // local preference preserved
    assert.equal(draft.error?.code, 'host-reload-required'); // friendly reload notice, not red failure
  } finally {
    model.dispose();
  }
});

test('WeChat saves preserve the legacy black-gold theme and keep saving text with an unsupported theme', async () => {
  const design = { template: EDITORIAL_TEMPLATE, style: '', palette: [], wechatTheme: 'celadon-classic' };
  let saved = { id: 'mock-wechat', platform: 'wechat', revision: 1, body: '', pages: [], design };
  const allowed = ['tingfeng-vermilion', 'obsidiana-editorial', 'kinfolk-serif', 'celadon-classic', 'swiss-clean'];
  const attempts = [];
  const model = createStudioModel(async payload => {
    if (payload.action === 'create') return { note: saved };
    assert.equal(payload.action, 'update');
    assert.equal(payload.revision, saved.revision);
    const theme = payload.patch.design?.wechatTheme;
    attempts.push(theme);
    if (theme && !allowed.includes(theme)) {
      const options = allowed.map(name => `"${name}"`).join('|');
      throw Object.assign(new Error(`patch.design.wechatTheme: 错误选项：期望为 ${options} 中的一个`), { code: 'invalid-input' });
    }
    saved = { ...saved, ...payload.patch, revision: saved.revision + 1 };
    return { note: saved };
  }, 5000);
  try {
    const { id } = await model.create({ platform: 'wechat' });
    model.change(id, { design: { ...design, wechatTheme: 'obsidian-editorial' }, body: '第一版正文' });
    assert.equal(await model.save(id), true);
    assert.deepEqual(attempts, ['obsidian-editorial', 'obsidiana-editorial']);
    assert.equal(saved.body, '第一版正文');
    assert.equal(resolveWeChatTheme(saved.design.wechatTheme).id, 'obsidian-editorial');
    assert.equal(designSchema.parse(saved.design).wechatTheme, 'obsidiana-editorial');
    assert.equal(model.getSnapshot().drafts[id].unavailableTheme, undefined);

    model.change(id, { design: { ...design, wechatTheme: 'kyoto-indigo' }, body: '第二版正文' });
    assert.equal(await model.save(id), true);
    assert.deepEqual(attempts.slice(2), ['kyoto-indigo', 'obsidiana-editorial']);
    assert.equal(saved.body, '第二版正文');
    assert.equal(model.getSnapshot().drafts[id].note.design.wechatTheme, 'obsidiana-editorial');
    assert.equal(model.getSnapshot().drafts[id].unavailableTheme, 'kyoto-indigo');
    assert.equal(model.getSnapshot().drafts[id].dirty, false);
    assert.equal(model.getSnapshot().drafts[id].error, null);

    model.change(id, { body: '第三版正文' });
    assert.equal(await model.save(id), true);
    assert.equal(saved.body, '第三版正文');
    assert.equal(attempts.at(-1), 'obsidiana-editorial');
  } finally {
    model.dispose();
  }
});

test('Slash commands (/pushdraft, /ref <url>, /hot), settings validation, WeChat presets, and ZH/EN locale parity', () => {
  assert.equal(STUDIO_SLASH_COMMANDS.length, 45);
  assert.equal(parseStudioCommand('/human')[0]?.type, 'revise');
  assert.ok(parseStudioCommand('/deai 加强案例')[0]?.instruction.includes('加强案例'));
  assert.deepEqual(parseStudioCommand('/pushdraft'), [{ type: 'push-wechat-draft' }]);
  assert.deepEqual(parseStudioCommand('帮我推送到公众号草稿箱'), [{ type: 'push-wechat-draft' }]);
  assert.deepEqual(parseStudioCommand('/ref https://mp.weixin.qq.com/s/demo123'), [{ type: 'fetch-reference', url: 'https://mp.weixin.qq.com/s/demo123' }]);
  assert.equal(parseStudioCommand('参考这篇文章 https://example.com/post 写一篇公众号').some(a => a.type === 'fetch-reference' && a.url === 'https://example.com/post'), true);
  assert.deepEqual(parseStudioCommand('/hot'), [{ type: 'fetch-hotspots', query: '' }]);
  assert.deepEqual(parseStudioCommand('/hot AI芯片'), [{ type: 'fetch-hotspots', query: 'AI芯片' }]);
  assert.equal(parseStudioCommand('帮我抓一下今天微博知乎热搜').some(a => a.type === 'fetch-hotspots'), true);

  // Settings schema preserves historical snapshots without wechat field
  const historical = { revision: 1, image: { baseUrl: 'https://api.openai.com/v1', model: 'gpt-image-1', size: '1024x1536', quality: 'auto' }, text: { provider: '', model: '' } };
  assert.deepEqual(settingsSchema.parse(historical), historical);

  // WeChat settings validation
  const base = { ...settingsDraft(DEFAULT_SETTINGS), wechat: wechatSettingsDraft(DEFAULT_SETTINGS) };
  assert.deepEqual(validateConnectionSettings(base), {});
  assert.equal(validateConnectionSettings({ ...base, wechat: { ...base.wechat, apiBaseUrl: 'ftp://bad' } }).wechatApiBaseUrl, 'invalidWechatEndpoint');
  assert.equal(validateConnectionSettings(base, { hasNewWechatSecret: true }).wechatAppId, 'wechatAppIdRequired');
  assert.equal(validateConnectionSettings({ ...base, wechat: { ...base.wechat, appId: 'wx123' } }, { hasNewWechatSecret: true, clearWechatSecret: true }).wechatSecret, 'keyIntentConflict');

  // WeChat account starter presets
  assert.equal(WECHAT_ACCOUNT_STARTER_PRESETS.length, 4);
  assert.ok(WECHAT_ACCOUNT_STARTER_PRESETS.every(p => p.platform === 'wechat'));

  // 100% ZH / EN locale key & placeholder parity
  const zhKeys = Object.keys(dictionaries.zh).sort();
  const enKeys = Object.keys(dictionaries.en).sort();
  assert.deepEqual(zhKeys, enKeys);
  const placeholders = str => Array.from(String(str).matchAll(/\{(\w+)\}/g), m => m[1]).sort();
  for (const key of zhKeys) {
    assert.deepEqual(placeholders(dictionaries.zh[key]), placeholders(dictionaries.en[key]), `Placeholder mismatch on key: ${key}`);
  }
});

test('Multi-platform Hotspot Radar parses all sources cleanly, supports StudioService RPC + custom RSS/JSON, and blocks private SSRF feeds', async () => {
  assert.equal(HOTSPOT_SOURCES.length, 7);
  assert.equal(WECHAT_HOTSPOT_SOURCES.length, 8);
  assert.equal(WECHAT_HOTSPOT_ANGLES.length, 4);

  // Unit-check each source parser
  const weibo = parseWeiboPayload({ ok: 1, data: { realtime: [{ note: 'AI 助手重塑办公', num: 2480000, label_name: '热', is_ad: 0 }, { note: '广告条目', num: 10, is_ad: 1 }] } });
  assert.equal(weibo.length, 1);
  assert.equal(weibo[0].source, 'weibo');
  assert.equal(weibo[0].heat, '248万');

  const zhihu = parseZhihuPayload({ data: [{ target: { title: '为什么深度长文重新值钱了？', excerpt: '结构化复盘更有复利', id: 12345 }, detail_text: '1480 万热度' }] });
  assert.equal(zhihu.length, 1);
  assert.equal(zhihu[0].source, 'zhihu');
  assert.ok(zhihu[0].url.includes('12345'));

  const douyin = parseDouyinPayload({ word_list: [{ word: '极简高蛋白晚餐', hot_value: 11900000, label: 1 }] });
  assert.equal(douyin.length, 1);
  assert.equal(douyin[0].source, 'douyin');

  const toutiao = parseToutiaoPayload({ data: [{ Title: '2026 创作者生态观察', HotValue: '9300000', LabelDesc: '热', Url: 'https://www.toutiao.com/trending/1' }] });
  assert.equal(toutiao.length, 1);
  assert.equal(toutiao[0].source, 'toutiao');

  const bili = parseBilibiliPayload({ data: { list: [{ title: '万字实测 6 套 AI 工作流', stat: { view: 1840000 }, tname: '知识', bvid: 'BV1xx411c7mD', owner: { name: '测验君' } }] } });
  assert.equal(bili.length, 1);
  assert.ok(bili[0].url.includes('BV1xx411c7mD'));

  const hn = parseHackerNewsPayload({ hits: [{ title: 'Open-weight reasoning models on laptops', points: 642, url: 'https://example.com/hn1', objectID: '99' }] });
  assert.equal(hn.length, 1);
  assert.equal(hn[0].source, 'x');

  const rssXml = `<rss><channel><item><title><![CDATA[小红书热议：一人公司精简工具栈]]></title><link>https://example.com/xhs1</link><description>告别收藏吃灰</description></item></channel></rss>`;
  const rssItems = parseRssItems(rssXml, 'xiaohongshu', '小红书热议');
  assert.equal(rssItems.length, 1);
  assert.equal(rssItems[0].title, '小红书热议：一人公司精简工具栈');

  // StudioService hotspots.fetch with mocked fetchImpl (including custom JSON feed)
  clearHotspotsCache();
  const mockFetch = async url => {
    const u = String(url);
    if (u.includes('weibo.com')) return { ok: true, status: 200, text: async () => JSON.stringify({ ok: 1, data: { realtime: [{ note: '微博热点一', num: 520000 }] } }) };
    if (u.includes('api.zhihu.com')) return { ok: true, status: 200, text: async () => JSON.stringify({ data: [{ target: { title: '知乎热点一', excerpt: '摘要', id: 77 }, detail_text: '820 万热度' }] }) };
    if (u.includes('iesdouyin.com')) return { ok: true, status: 200, text: async () => JSON.stringify({ word_list: [{ word: '抖音热点一', hot_value: 3100000 }] }) };
    if (u.includes('toutiao.com')) return { ok: true, status: 200, text: async () => JSON.stringify({ data: [{ Title: '头条热点一', HotValue: '4000000', Url: 'https://www.toutiao.com/1' }] }) };
    if (u.includes('bilibili.com')) return { ok: true, status: 200, text: async () => JSON.stringify({ data: { list: [{ title: 'B站热点一', stat: { view: 900000 }, bvid: 'BV1demo' }] } }) };
    if (u.includes('news.google.com') && u.includes('x.com')) return { ok: true, status: 200, text: async () => `<rss><channel><item><title>X Trending AI Agents</title><link>https://x.com/demo</link></item></channel></rss>` };
    if (u.includes('news.google.com')) return { ok: true, status: 200, text: async () => rssXml };
    if (u.includes('custom-feed.example.com')) return { ok: true, status: 200, text: async () => JSON.stringify({ items: [{ title: '自定义订阅深度话题', url: 'https://custom-feed.example.com/p1', summary: '自定义来源摘要' }] }) };
    return { ok: false, status: 404, text: async () => '' };
  };

  const studio = new StudioService(memoryDomain(), {
    credentials: memoryCredentials(),
    fetchHotspots: opts => fetchHotspots({ ...opts, fetchImpl: mockFetch }),
  });
  const res = await studio.operate({
    action: 'hotspots.fetch',
    force: true,
    customFeedUrl: 'https://custom-feed.example.com/feed.json',
  }, { caller: 'ui', userAction: true });
  assert.ok(res.hotspots.items.length >= 8);
  assert.ok(res.hotspots.items.some(i => i.source === 'weibo'));
  assert.ok(res.hotspots.items.some(i => i.source === 'zhihu'));
  assert.ok(res.hotspots.items.some(i => i.source === 'douyin'));
  assert.ok(res.hotspots.items.some(i => i.source === 'xiaohongshu'));
  assert.ok(res.hotspots.items.some(i => i.source === 'x'));
  assert.ok(res.hotspots.items.some(i => i.source === 'custom' && i.title.includes('自定义订阅深度话题')));

  // Private/localhost custom feed URL MUST be rejected (SSRF protection)
  const badFeedRes = await fetchHotspots({
    sources: ['weibo'],
    force: true,
    customFeedUrl: 'http://127.0.0.1:8080/internal-feed',
    fetchImpl: mockFetch,
  });
  const customStatus = badFeedRes.sources.find(s => s.id === 'custom');
  assert.equal(customStatus.status, 'error');
  assert.ok(!badFeedRes.items.some(i => i.source === 'custom'));

  // Stale-host fetchHotspots maps discriminator error to friendly host-reload-required
  const staleModel = createStudioModel(async payload => {
    if (payload.action === 'hotspots.fetch') {
      throw Object.assign(new Error("action: Invalid discriminator value. Expected 'list' | 'read'"), { code: 'invalid-input' });
    }
    return {};
  });
  try {
    const staleHot = await staleModel.fetchHotspots({ force: true });
    assert.equal(staleHot.error?.code, 'host-reload-required');
  } finally {
    staleModel.dispose();
  }
});

test('Article structural breakdown & hotspot brief builder produce rich, bounded WeChat briefs', () => {
  const sampleArticle = `为什么 90% 的知识库最终都在吃灰？

很多人花钱买了 5 个笔记软件，收藏了 800 篇深度长文，但真到写方案时却一篇也用不上。

> 收藏 100 篇干货不等于掌握，真正拉开差距的，是 24 小时内把其中 1 个动作落地。

## 01 问题不在工具，而在缺少输出闭环
根据 2026 年 300 位知识工作者的调研，超过 72% 的收藏链接在 30 天内从未被二次打开。核心原因在于我们把“占有资料”当成了“解决问题”。

## 02 建立每周 15 分钟的可执行工作流
第一步：周五下班前清空收件箱。第二步：每读一篇长文只提炼 1 条具体动作与边界条件。

总结：别再为工具焦虑买单，今晚就挑 1 篇收藏夹里的文章写下你的行动清单。`;

  const analyzed = analyzeWeChatReferenceArticle(sampleArticle, { title: '', author: '林舟' });
  assert.equal(analyzed.detectedTitle, '为什么 90% 的知识库最终都在吃灰？');
  assert.ok(analyzed.hook.includes('800 篇深度长文'));
  assert.equal(analyzed.outline.length, 2);
  assert.ok(analyzed.outline[0].includes('缺少输出闭环'));
  assert.ok(analyzed.quotes.some(q => q.includes('收藏 100 篇干货')));
  assert.ok(analyzed.evidencePoints.some(e => e.includes('72%')));
  assert.ok(analyzed.closing.includes('行动清单'));
  assert.ok(analyzed.breakdownSummary.includes('【原文拆解报告】'));
  assert.ok(analyzed.estReadMinutes >= 1);

  const built = buildWeChatFromHotspotsBrief([
    { sourceLabel: '知乎热榜', rank: 1, title: '为什么深度长文重新值钱了？', heat: '1480万热度', summary: '结构化复盘成为稀缺资产', url: 'https://www.zhihu.com/question/1' },
    { sourceLabel: '微博热搜', rank: 2, title: '年轻人流行数字极简', heat: '162万', summary: '减少收藏焦虑', url: 'https://s.weibo.com/weibo?q=数字极简' },
  ], { angle: 'deep_dive', targetLength: 'wc10000', customNote: '结合小团队复盘案例' });
  assert.ok(built.brief.includes('10000'));
  assert.ok(built.brief.includes('严禁凭空编造'));
  assert.ok(built.materials.includes('知乎热榜'));
  assert.ok(built.materials.includes('微博热搜'));
  assert.ok(built.materials.length <= 19200);
  assert.equal(built.pageCount, 8);
});

test('imageConfigStatus reports exact missing pieces and saveSettings falls back cleanly when stale host rejects wechat', async () => {
  assert.deepEqual(imageConfigStatus(null).missing, ['settings']);
  assert.equal(imageConfigStatus({ image: { baseUrl: 'https://api.openai.com/v1', model: 'gpt-image-1', hasKey: true } }).ready, true);
  const missKey = imageConfigStatus({ image: { baseUrl: 'https://api.siliconflow.cn/v1', model: 'Qwen/Qwen-Image', hasKey: false } });
  assert.equal(missKey.ready, false);
  assert.equal(missKey.host, 'api.siliconflow.cn');
  assert.deepEqual(missKey.missing, ['apiKey']);
  const missModel = imageConfigStatus({ image: { baseUrl: 'https://api.openai.com/v1', model: '', hasKey: true } });
  assert.equal(missModel.ready, false);
  assert.deepEqual(missModel.missing, ['model']);

  // Stale v3.5 host rejecting `wechat` during settings.save still saves image API key cleanly!
  let saveCalls = 0;
  const staleModel = createStudioModel(async payload => {
    if (payload.action === 'state') return { notes: [], accounts: [], runs: [], settings: { ...DEFAULT_SETTINGS, image: { ...DEFAULT_SETTINGS.image, hasKey: false } } };
    if (payload.action === 'settings.save') {
      saveCalls++;
      if (payload.wechat !== undefined) {
        throw Object.assign(new Error('request: Unrecognized key: "wechat"'), { code: 'invalid-input' });
      }
      return { settings: { revision: 2, text: payload.text || DEFAULT_SETTINGS.text, image: { baseUrl: payload.image.baseUrl, model: payload.image.model, size: payload.image.size || '1024x1536', quality: payload.image.quality || 'auto', hasKey: true } } };
    }
    return {};
  });
  try {
    await staleModel.refresh();
    const res = await staleModel.saveSettings({
      text: { provider: '', model: '' },
      image: { baseUrl: 'https://api.siliconflow.cn/v1', model: 'Qwen/Qwen-Image', size: '1024x1536', quality: 'auto', apiKey: 'sk-test-demo' },
      wechat: { appId: '', apiBaseUrl: '', defaultAuthor: '', contentSourceUrl: '', needOpenComment: true, onlyFansCanComment: false },
      settingsRevision: 1,
    });
    assert.equal(saveCalls, 2);
    assert.equal(res?.hostReloadRequired, true);
    assert.equal(staleModel.getSnapshot().settings.image.hasKey, true);
    assert.equal(staleModel.getSnapshot().settingsError, null);
  } finally {
    staleModel.dispose();
  }
});

test('WeChat paid AI modes (native & classic) request landscape sizes and compose flat 2.35:1 covers & 16:9 figures', async () => {
  assert.equal(landscapeImageSize('1024x1536'), '1536x1024');
  assert.equal(landscapeImageSize('1024x1024'), '1536x1024');
  assert.equal(landscapeImageSize('1792x1024'), '1792x1024');

  const wcNote = {
    id: '99999999-9999-4999-8999-999999999999',
    platform: 'wechat',
    title: '消费新动能，到底换在哪一层',
    design: { template: NATIVE_TEMPLATE, style: '曜石黑金（obsidian-gold）', palette: ['#101112', '#F4EEDF', '#FFA348'], aspectRatio: '2.35:1' },
    pages: [
      { id: 'cover', heading: '消费新动能，到底换在哪一层', copy: '支出结构 / 渠道场景 / 供给效率', template: 'cover' },
      { id: 'fig-1', heading: '三栏盘点：已知与下一步', copy: '左栏核验事实，中栏列边界，右栏定动作', template: 'cards' },
    ],
  };

  // Even with Xiaohongshu portrait default in settings (1024x1536), WeChat requests landscape 1536x1024!
  const coverReq = imageRequest(wcNote, wcNote.pages[0], { model: 'gpt-image-1', size: '1024x1536', quality: 'auto' });
  assert.equal(coverReq.size, '1536x1024');
  assert.ok(coverReq.prompt.includes('2.35:1'));
  assert.ok(coverReq.prompt.includes('WIDE HORIZONTAL'));
  const figReq = imageRequest(wcNote, wcNote.pages[1], { model: 'gpt-image-1', size: '1024x1536', quality: 'auto' });
  assert.equal(figReq.size, '1536x1024');
  assert.ok(figReq.prompt.includes('16:9'));

  // Test generate + compose in native mode -> trims 1536x1024 to flat 2.35:1 cover (1536x654) & 16:9 figure (1536x864)
  const makePng = async (w, h) => {
    const c = createCanvas(w, h);
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#121316'; ctx.fillRect(0, 0, w, h);
    return Buffer.from(await c.encode('png'));
  };
  const landscapePng = await makePng(1536, 1024);
  const portraitPng = await makePng(1024, 1536);

  const assets = new Map();
  const creds = memoryCredentials();
  const media = createMediaService({ credentials: creds }, {
    saveAsset: async a => { assets.set(a.id, a); },
    getAsset: id => assets.get(id),
    fetchImpl: async () => ({
      ok: true, status: 200, headers: new Headers({ 'content-type': 'application/json' }),
      body: new ReadableStream({ start(ctrl) { ctrl.enqueue(Buffer.from(JSON.stringify({ data: [{ b64_json: landscapePng.toString('base64') }] }))); ctrl.close(); } }),
    }),
  });
  const settings = { baseUrl: 'https://api.openai.com/v1', model: 'gpt-image-1', size: '1024x1536', quality: 'auto' };
  await media.setKey('sk-demo-key', settings);

  const rawCover = await media.generatePage({ note: wcNote, page: wcNote.pages[0], settings });
  const composedCover = await media.composePage({ note: wcNote, page: wcNote.pages[0], rawAssetId: rawCover.id });
  assert.equal(composedCover.width, 1536);
  assert.equal(composedCover.height, 654); // exact 2.35:1 flat banner!

  const rawFig = await media.generatePage({ note: wcNote, page: wcNote.pages[1], settings });
  const composedFig = await media.composePage({ note: wcNote, page: wcNote.pages[1], rawAssetId: rawFig.id });
  assert.equal(composedFig.width, 1536);
  assert.equal(composedFig.height, 864); // exact 16:9 widescreen figure!

  // Reject portrait raw image in WeChat native mode
  const badRawId = '11111111-1111-4111-8111-111111111112';
  assets.set(badRawId, { ...assets.get(rawCover.id), id: badRawId, width: 1024, height: 1536, data: portraitPng.toString('base64') });
  await assert.rejects(() => media.composePage({ note: wcNote, page: wcNote.pages[0], rawAssetId: badRawId }), err => err.code === 'image-layout-review');

  // Test classic mode (AI illustration + local typography) for WeChat -> 1800x766 cover & 1600x900 figure
  const classicWcNote = { ...wcNote, design: { template: 'editorial', style: 'modern editorial', palette: ['#101112', '#F4EEDF', '#FFA348'], aspectRatio: '2.35:1' } };
  const classicRawCover = await media.generatePage({ note: classicWcNote, page: classicWcNote.pages[0], settings });
  const classicComposedCover = await media.composePage({ note: classicWcNote, page: classicWcNote.pages[0], rawAssetId: classicRawCover.id });
  assert.equal(classicComposedCover.width, 1800);
  assert.equal(classicComposedCover.height, 766);

  const classicRawFig = await media.generatePage({ note: classicWcNote, page: classicWcNote.pages[1], settings });
  const classicComposedFig = await media.composePage({ note: classicWcNote, page: classicWcNote.pages[1], rawAssetId: classicRawFig.id });
  assert.equal(classicComposedFig.width, 1600);
  assert.equal(classicComposedFig.height, 900);
});

test('v3.8 Embedded Hit-WeChat Craft Standard detects AI clichés and generic headings cleanly', () => {
  assert.equal(WECHAT_CRAFT_STANDARD.pillars.length, 7);
  const guide = getWritingGuide();
  assert.equal(guide.wechatCraftStandard.pillars.length, 7);

  const aiSlopBody = [
    '在当今数字化浪潮的背景下，随着科技的飞速发展，不可否认，AI 是一把双刃剑。它不是简单的工具，而是底层重构；不是效率叠加，而是思维跃迁；不是可选项，而是必选项；不是锦上添花，而是雪中送炭。',
    '## 一、背景介绍',
    '总而言之，综上所述，我们要实现赋能与闭环，打通抓手形成生态，这是一个值得深思的问题。',
    '## 二、解决方案',
    '让我们一起来看看如何通过系统化思维来打造属于你的核心竞争力。',
  ].join('\n\n');

  const scan = scanWeChatAiFlavor(aiSlopBody);
  assert.ok(scan.hits.length >= 4, `expected >=4 AI clichés, got ${scan.hits.length}`);
  assert.ok(scan.genericHeadings.length >= 2, `expected generic headings caught, got ${scan.genericHeadings.length}`);

  const evalRes = evaluateDraft({
    title: '为什么团队 AI 落地容易失败',
    titles: ['为什么团队 AI 落地容易失败'],
    body: aiSlopBody,
    topics: ['AI'],
    pages: [
      { id: 'p1', heading: '封面', copy: '要点' },
      { id: 'p2', heading: '第一章', copy: '要点一' },
      { id: 'p3', heading: '第二章', copy: '要点二' },
    ],
  }, { run: { input: { platform: 'wechat', pageCount: 3 }, snapshot: { note: { platform: 'wechat' } } } });
  assert.ok(evalRes.local.issues.some(i => i.id === 'wechat-ai-flavor'));
  assert.ok(evalRes.local.issues.some(i => i.id === 'wechat-generic-headings'));
  assert.equal(evalRes.decision, 'revise');

  // Authentic human-voice prose passes cleanly
  const humanBody = [
    '上周五晚上九点，朋友发来一张截图：他花两周搭好的知识库，打开率只有 3%。\n\n这事挺扎心。',
    '## 01 收藏夹越满，动手门槛反而越高',
    '很多人以为缺的是更好的插件，其实你只是把“存下来”当成了“学会了”。打开 Obsidian 看到三百条未读链接时，大脑第一反应不是学习，而是关掉窗口。',
    '> 真正拉开差距的，不是存了多少篇干货，而是今晚删掉了哪 90% 不会看的东西。',
    '## 02 用 15 分钟周五收口替代年度大扫除',
    '把复杂整理缩成一个固定动作：每周五下班前，只留三条下周真会用到的检查项，其余全部归档。',
  ].join('\n\n');
  const cleanScan = scanWeChatAiFlavor(humanBody);
  assert.equal(cleanScan.hits.length, 0);
  assert.equal(cleanScan.genericHeadings.length, 0);
});

test('v3.8 Segmented Long-Form WeChat writer uses 2 draft calls within 7-call budget for 8000-char essays', async () => {
  const mkSectionProse = (seed, topic, count = 28) => Array.from({ length: count }, (_, i) => `第 ${seed}-${i + 1} 个具体场景观察：围绕${topic}，团队在执行第 ${i + 1} 项核对动作时，先记录原始前提与适用范围，再对照历史决策判断取舍边界。`).join('\n\n');
  const responses = [
    // 1. plan (5 sections for pageCount: 6 -> triggers segmented long-form!)
    {
      recipeId: 'explainer',
      reader: '3-20人中小团队负责人',
      situation: '搭建完团队知识库三周后活跃度骤降',
      problem: '工具越重越没人录入和翻看',
      promise: '给出可执行的 15 分钟周五收口机制与方案取舍边界',
      boundary: '仅适用于中小团队日常协作沉淀，不替代法务档案系统',
      sections: [
        { id: 's1', heading: '01 失效真相：为什么工具越重越没人用', keyPoint: '录入摩擦大于复用收益', action: '删减多余字段', example: '假设每周例会纪要仅保留3行结论', exampleKind: 'hypothetical', sourceIds: [] },
        { id: 's2', heading: '02 结构对比：四种主流协作方案的真实代价', keyPoint: '不同规模团队适配不同工具', action: '按人数选轻量方案', example: '假设5人团队用共享文档+目录表', exampleKind: 'hypothetical', sourceIds: [] },
        { id: 's3', heading: '03 反例复盘：我们常见到的三个典型翻车坑', keyPoint: '模板字段膨胀导致流于形式', action: '设置字段上限', example: '假设周报超5栏就开始敷衍复制', exampleKind: 'hypothetical', sourceIds: [] },
        { id: 's4', heading: '04 落地手册：每周 15 分钟的可执行收口机制', keyPoint: '固定时间记录决策日志', action: '每周五只留三条决策', example: '假设周五17点集中整理本周拍板项', exampleKind: 'hypothetical', sourceIds: [] },
        { id: 's5', heading: '05 停止条件：什么团队根本不该上复杂知识库', keyPoint: '高速试错期不需要重沉淀', action: '只留单页共享白板', example: '假设3人初创探索期每周改方向', exampleKind: 'hypothetical', sourceIds: [] },
      ],
      sources: [],
    },
    // 2. draft segment 1 (first 3 sections)
    {
      title: '为什么团队知识库总是建完就吃灰？8000 字实操复盘',
      titles: ['建完三周没人看：团队知识库失效的真正卡点', '别再给知识库打工：小团队 15 分钟沉淀法'],
      digest: '拆解团队知识库建完吃灰的 3 个真实卡点，附四方案代价对照表与每周 15 分钟收口清单。',
      opening: '周五晚上九点，朋友发来一张后台截图：团队花三周搭好的知识库，最近三十天活跃页面只有两个。\n\n这事挺常见，也挺扎心。',
      blocks: [
        { sectionId: 's1', text: '## 01 失效真相：为什么工具越重越没人用\n\n多数团队把“搭结构”当成了“建习惯”，忽略了每次录入的隐性摩擦力。\n\n' + mkSectionProse('A', '录入摩擦与权限阻力', 24) },
        { sectionId: 's2', text: '## 02 结构对比：四种主流协作方案的真实代价\n\n| 方案 | 适用规模 | 隐性成本 |\n| --- | --- | --- |\n| 共享文档 | 3-8人 | 检索弱 |\n| 维基系统 | 20人+ | 维护重 |\n\n' + mkSectionProse('B', '工具分工与迁移成本', 24) },
        { sectionId: 's3', text: '## 03 反例复盘：常见到的三个典型翻车坑\n\n第一个坑是要求全员写长复盘，结果两周后全变敷衍流水账。\n\n' + mkSectionProse('C', '模板膨胀与维护失控', 24) },
      ],
      topics: ['知识管理', '团队协作', '工作流'],
    },
    // 3. draft segment 2 (last 2 sections + closing)
    {
      blocks: [
        { sectionId: 's4', text: '## 04 落地手册：每周 15 分钟的可执行收口机制\n\n别再指望全员自觉维护，每周五固定留 15 分钟只记三条决策日志。\n\n> 好的知识库不是存得最全的档案馆，而是新人三天能直接抄作业的工作台。\n\n' + mkSectionProse('D', '周五异步收口节奏', 24) },
        { sectionId: 's5', text: '## 05 停止条件：什么团队根本不该上复杂知识库\n\n如果团队还处在每周业务方向剧烈调整的探索期，请只保留一张共享白板。\n\n这套轻沉淀方式仅适用日常协作，不替代专业法务或财务归档。\n\n' + mkSectionProse('E', '退出信号与适用边界', 24) },
      ],
      closing: '说到底，工具永远只负责省事，不负责替人做决定。你们团队现在最头疼的沉淀环节是哪一步？欢迎在留言区聊聊。',
    },
    // 4. package (6 pages: p1..p6)
    {
      design: { template: 'black-gold-editorial-v1', style: '曜石黑金', palette: ['#101112', '#F4EEDF', '#FFA348'], aspectRatio: '2.35:1', wechatTheme: 'obsidian-editorial' },
      pages: [
        { id: 'p1', heading: '团队知识库为什么建完就吃灰？', copy: '从录入摩擦到每周 15 分钟收口清单', imagePrompt: 'Wide 2.35:1 obsidian gold magazine banner', template: 'cover' },
        { id: 'p2', heading: '录入摩擦高于复用收益的真相', copy: '每次填八个标签，三天后就会跳过', imagePrompt: '16:9 infographic friction chart', template: 'editorial' },
        { id: 'p3', heading: '四种协作方案真实代价矩阵', copy: '方案 | 适用规模 | 隐性成本\n文档 | 3-8人 | 检索弱', imagePrompt: '16:9 comparison matrix diagram', template: 'table' },
        { id: 'p4', heading: '知识库失效的三个典型反例', copy: '字段膨胀 · 强制长复盘 · 无人清理', imagePrompt: '16:9 three pitfalls visual', template: 'cards' },
        { id: 'p5', heading: '每周五 15 分钟收口三步法', copy: '01 只记决策结论\n02 写明放弃理由\n03 月底归档旧页', imagePrompt: '16:9 three step flowchart', template: 'steps' },
        { id: 'p6', heading: '停止条件与适用边界提醒', copy: '3人探索期只留单页白板，不替法务归档', imagePrompt: '16:9 boundary reminder card', template: 'stat' },
      ],
    },
    // 5. review (6 checks with verbatim evidence)
    {
      summary: '分段长文结构扎实，活人感强，表格与停止边界清楚。',
      checks: [
        { criterion: 'audience', status: 'pass', evidence: '3-20人中小团队', fix: '' },
        { criterion: 'usefulness', status: 'pass', evidence: '每周五固定留 15 分钟只记三条决策日志', fix: '' },
        { criterion: 'structure', status: 'pass', evidence: '## 01 失效真相：为什么工具越重越没人用', fix: '' },
        { criterion: 'voice', status: 'pass', evidence: '这事挺常见，也挺扎心。', fix: '' },
        { criterion: 'claims', status: 'pass', evidence: '这套轻沉淀方式仅适用日常协作，不替代专业法务或财务归档。', fix: '' },
        { criterion: 'promise', status: 'pass', evidence: '团队知识库为什么建完就吃灰', fix: '' },
      ],
    },
  ];
  let idx = 0;
  let lastProgress = null;
  const mockCtx = {
    agentDefaultModel: { currentSelection: () => ({ provider: 'deepseek', model: 'deepseek-chat' }) },
    llm: { resolveModelInfo: async () => ({ reasoning: { efforts: [{ id: 'off' }, { id: 'low' }] } }) },
    sessionPersistence: { flush: async () => {} },
    agents: {
      create: async ({ setup }) => {
        const reply = JSON.stringify(responses[idx++]);
        const agent = {
          model: { select: () => {} },
          cancel: () => {},
          followup: () => {},
          whenIdle: async () => {},
          session: {
            snapshotEvents: () => [
              { type: 'assistant/message', data: { interrupted: false, message: { content: [{ type: 'text', text: reply }] } } },
              { type: 'turn/end', data: { reason: { kind: 'completed' } } },
            ],
          },
        };
        setup({
          tools: { restrict: () => {}, guard: () => {} },
          systemPrompt: { suppressRuntimeContext: () => {}, section: () => {} },
          on: () => {},
        }, agent);
        return { agent, dispose: async () => {} };
      },
    },
  };

  const ai = createAIService(mockCtx);
  const run = {
    id: 'run-seg-8000',
    stage: 'full',
    input: {
      platform: 'wechat',
      brief: '写一篇 8000 字微信公众号深度长文，拆解小团队知识库为什么总是建完就吃灰',
      pageCount: 6,
      recipe: 'explainer',
      instruction: '请写一篇约 8000 字的旗舰深度专题',
    },
    snapshot: {
      note: { id: 'n1', platform: 'wechat', title: '', idea: '', body: '', pages: [], topics: [] },
      account: null,
      settings: { text: { provider: 'deepseek', model: 'deepseek-chat' } },
    },
  };
  const result = await ai.generate({
    run,
    signal: new AbortController().signal,
    onProgress: patch => { if (patch.writing) lastProgress = patch.writing; },
  });
  assert.equal(idx, 5);
  assert.equal(lastProgress.calls, 5);
  assert.ok(lastProgress.calls <= 7);
  assert.equal(lastProgress.steps.filter(s => s.key === 'draft').length, 2);
  assert.ok(result.body.includes('## 01 失效真相'));
  assert.ok(result.body.includes('## 04 落地手册'));
  assert.ok(result.body.includes('## 05 停止条件'));
  assert.ok(result.digest.includes('知识库'));
});

test('v3.8 Rich WeChat HTML renders Markdown tables, external footnote links, custom brand header/footer & inline figures', () => {
  const note = {
    platform: 'wechat',
    title: '工具对比与外链脚注演示',
    body: [
      '请看这份[公开效率调研报告](https://example.com/report)和[工具基准测试](https://example.com/bench)。',
      '## 01 对比矩阵',
      '| 工具 | 强项 | 边界 |\n| --- | --- | --- |\n| DeepSeek | 深度拆解 | 需核出处 |\n| Obsidian | 本地双链 | 忌折腾插件 |',
      '![工具矩阵图](slide:2)',
    ].join('\n\n'),
    pages: [
      { id: 'cover', heading: '封面', copy: '摘要' },
      { id: 'fig-1', heading: '工具矩阵图', copy: '内容' },
    ],
  };
  const account = {
    name: '效率实验室',
    wechatHeaderNote: '全文约 3000 字，文末附工具对比矩阵。',
    wechatFooterNote: '欢迎关注「效率实验室」· 每周深拆工作流。',
  };
  const html = renderWeChatArticleHtml(note, {
    themeId: 'obsidian-editorial',
    account,
    imageUrls: { 'fig-1': 'https://cdn.example.com/fig1.png', 1: 'https://cdn.example.com/fig1.png' },
    includeTitleHeader: false,
    includeDigestBox: false,
  });
  assert.ok(html.includes('<table '), 'should render inline-styled HTML table');
  assert.ok(html.includes('<th ') && html.includes('DeepSeek'), 'should render table header & rows');
  assert.ok(html.includes('[1]') && html.includes('[2]'), 'should convert external links to superscript footnote indices');
  assert.ok(html.includes('参考来源与延伸阅读') && html.includes('https://example.com/report'), 'should append WeChat footnote block');
  assert.ok(html.includes('全文约 3000 字'), 'should include account custom header note');
  assert.ok(html.includes('欢迎关注「效率实验室」'), 'should include account custom footer note');
  assert.ok(html.includes('https://cdn.example.com/fig1.png'), 'should embed inline figure image URL');
});

test('v3.8 Per-Account WeChat credentials, >1.8MB auto-JPEG compression, and multi-article draft push', async () => {
  const creds = memoryCredentials();
  const capturedDraftPayloads = [];
  const uploadedThumbTypes = [];

  const server = http.createServer(async (req, res) => {
    const u = new URL(req.url, 'http://127.0.0.1');
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const bodyBuf = Buffer.concat(chunks);
    res.setHeader('content-type', 'application/json; charset=utf-8');
    if (u.pathname === '/cgi-bin/stable_token') {
      const parsed = JSON.parse(bodyBuf.toString('utf8'));
      res.end(JSON.stringify({ access_token: `tok_${parsed.appid}_${parsed.secret}`, expires_in: 7200 }));
      return;
    }
    if (u.pathname === '/cgi-bin/token') {
      const appid = u.searchParams.get('appid');
      const secret = u.searchParams.get('secret');
      res.end(JSON.stringify({ access_token: `tok_${appid}_${secret}`, expires_in: 7200 }));
      return;
    }
    if (u.pathname === '/cgi-bin/material/add_material') {
      uploadedThumbTypes.push(bodyBuf.includes(Buffer.from('image/jpeg')) ? 'jpeg' : 'png');
      res.end(JSON.stringify({ media_id: `thumb_${uploadedThumbTypes.length}` }));
      return;
    }
    if (u.pathname === '/cgi-bin/media/uploadimg') {
      res.end(JSON.stringify({ url: 'https://mmbiz.qpic.cn/demo_inline.png' }));
      return;
    }
    if (u.pathname === '/cgi-bin/draft/add') {
      capturedDraftPayloads.push({ token: u.searchParams.get('access_token'), body: JSON.parse(bodyBuf.toString('utf8')) });
      res.end(JSON.stringify({ media_id: 'multi_draft_media_1' }));
      return;
    }
    res.statusCode = 404;
    res.end(JSON.stringify({ errcode: 404 }));
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  try {
    const domain = memoryDomain();
    const wechatSvc = createWeChatService({ credentials: creds }, { getAsset: id => domain.table('assets').get(id) });
    const studio = new StudioService(domain, { credentials: creds, wechat: wechatSvc });
    // Global settings point to global appId
    await studio.operate({
      action: 'settings.save',
      settingsRevision: 1,
      wechat: { apiBaseUrl: baseUrl, appId: 'wxGlobal1111', appSecret: 'global_secret_0001' },
    }, { caller: 'ui', userAction: true });

    // Non-UI caller MUST NOT save per-account WeChat secret
    await assert.rejects(() => studio.operate({
      action: 'account.save',
      account: { name: '恶意写入', platform: 'wechat', wechatAppId: 'wxAcct2222', wechatAppSecret: 'stolen_secret' },
    }, { caller: 'agent', userAction: false }), err => err.code === 'user-action-required');

    // UI caller saves dedicated per-account AppID + encrypted AppSecret + header/footer notes
    const savedAcct = await studio.operate({
      action: 'account.save',
      account: {
        name: '科技商业专栏',
        platform: 'wechat',
        wechatAppId: 'wxAcct2222',
        wechatAppSecret: 'acct_secret_9999',
        wechatHeaderNote: '专栏头部导读卡',
        wechatFooterNote: '专栏尾部关注卡',
        pillars: ['AI 工作流', '组织协作'],
      },
    }, { caller: 'ui', userAction: true });
    assert.equal(savedAcct.account.hasWechatSecret, true);
    assert.equal(savedAcct.account.wechatAppSecret, undefined); // never echoes secret!

    // Create 2 WeChat articles bound to that account
    const n1 = (await studio.operate({ action: 'create', platform: 'wechat', title: '头条主文章', accountId: savedAcct.account.id })).note;
    const n2 = (await studio.operate({ action: 'create', platform: 'wechat', title: '次条配文章', accountId: savedAcct.account.id })).note;
    await studio.operate({ action: 'update', id: n1.id, revision: n1.revision, patch: { body: '## 01 主文章正文\n\n带[外链](https://example.com)的头条内容。', pages: [{ id: 'cover', heading: '主封面', copy: '副标题' }] } });
    await studio.operate({ action: 'update', id: n2.id, revision: n2.revision, patch: { body: '## 01 次条正文\n\n次条详细说明。', pages: [{ id: 'cover', heading: '次条封面', copy: '次条副标题' }] } });

    // Attach an oversized (>1.85MB) synthetic noisy PNG cover to verify auto-JPEG compression!
    const canvas = createCanvas(1600, 700);
    const ctx = canvas.getContext('2d');
    const imgData = ctx.createImageData(1600, 700);
    const noise = randomBytes(imgData.data.length);
    for (let i = 0; i < imgData.data.length; i += 4) {
      imgData.data[i] = noise[i];
      imgData.data[i + 1] = noise[i + 1];
      imgData.data[i + 2] = noise[i + 2];
      imgData.data[i + 3] = 255;
    }
    ctx.putImageData(imgData, 0, 0);
    const hugePng = Buffer.from(await canvas.encode('png'));
    assert.ok(hugePng.length > 1_800_000, `expected >1.8MB raw PNG, got ${hugePng.length}`);
    const bigAssetId = '99999999-1111-4111-8111-111111111111';
    await domain.table('assets').put(bigAssetId, { id: bigAssetId, mimeType: 'image/png', data: hugePng.toString('base64') });
    const latest1 = (await studio.operate({ action: 'read', id: n1.id })).note;
    await domain.table('notes').put(n1.id, { ...latest1, pages: [{ id: 'cover', heading: '主封面', copy: '副标题', assetId: bigAssetId }] });

    // Push multi-article draft (primary + 1 extra)
    const pushed = await studio.operate({
      action: 'wechat.pushDraft',
      noteId: n1.id,
      extraNoteIds: [n2.id],
    }, { caller: 'ui', userAction: true });

    assert.equal(pushed.draft.articleCount, 2);
    assert.equal(pushed.draft.appId, 'wxAcct2222'); // used account's dedicated AppID!
    assert.equal(capturedDraftPayloads.length, 1);
    assert.equal(capturedDraftPayloads[0].token, 'tok_wxAcct2222_acct_secret_9999');
    assert.equal(capturedDraftPayloads[0].body.articles.length, 2);
    assert.equal(capturedDraftPayloads[0].body.articles[0].title, '头条主文章');
    assert.equal(capturedDraftPayloads[0].body.articles[1].title, '次条配文章');
    assert.ok(capturedDraftPayloads[0].body.articles[0].content.includes('专栏头部导读卡'));
    assert.equal(uploadedThumbTypes[0], 'jpeg', 'oversized >1.8MB cover should auto-compress to JPEG');
  } finally {
    await new Promise(r => server.close(r));
  }
});

test('v3.8 Chapter TOC, Outline Builder, Smart Hotspot Scoring, WeChat Metrics, AI Deep Breakdown & 3-Post XHS Splitter', () => {
  const sampleBody = '引子段落。\n\n## 01 第一章核心\n\n这里是第一章内容。\n\n## 02 第二章对比\n\n这里是第二章内容。\n\n## 03 第三章清单\n\n这里是第三章落地清单。';
  const chapters = extractWeChatChapters(sampleBody);
  assert.equal(chapters.length, 3);
  assert.equal(chapters[0].shortTitle, '第一章核心');
  assert.ok(buildWeChatChapterRevisePrompt({ title: '测试长文' }, chapters[1], 'expand').includes('02 第二章对比'));
  assert.ok(buildWeChatChapterRevisePrompt({ title: '测试长文' }, chapters[1], 'rewrite').includes('重写'));

  assert.equal(buildWeChatOutlineTemplate('AI 工作流', 'wc8000').length, 6);
  assert.equal(buildWeChatOutlineTemplate('AI 工作流', 'wc3500').length, 5);
  assert.equal(buildWeChatOutlineTemplate('AI 工作流', 'wc2500').length, 3);

  assert.equal(WECHAT_HOTSPOT_PRESET_FEEDS.length, 4);
  const acct = { name: '效率实验室', field: 'AI 工作流与组织协作', pillars: ['深度拆解', '工具选型'] };
  const hitRel = scoreHotspotForAccount({ title: '小团队如何搭出 AI 工作流工具选型矩阵', summary: '组织协作提效' }, acct);
  const missRel = scoreHotspotForAccount({ title: '周末家常红烧排骨做法', summary: '厨房菜谱' }, acct);
  assert.ok(hitRel.score >= 2);
  assert.equal(missRel.score, 0);

  const wcMetrics = analyzeWeChatMetrics({ views: 4000, openRate: 9.2, readThroughRate: 48, shares: 160, wowCount: 80, highlights: 15, follows: 64 });
  assert.equal(wcMetrics.hasData, true);
  assert.equal(wcMetrics.shareRate, 4);
  assert.ok(wcMetrics.insights.some(i => i.id === 'wcStrongOpen'));
  assert.ok(wcMetrics.insights.some(i => i.id === 'wcStrongRead'));
  assert.ok(wcMetrics.insights.some(i => i.id === 'wcHighShare'));

  const mem = buildAccountWinningMemory({ id: 'a1', name: '效率周刊' }, [
    { id: 'n1', platform: 'wechat', accountId: 'a1', title: '高完读深度文', metrics: { views: 5000, openRate: 10.5, readThroughRate: 51, shares: 220, wowCount: 95 } },
  ]);
  assert.equal(mem.count, 1);
  assert.ok(mem.summaryPrompt.includes('打开率 10.5%') && mem.summaryPrompt.includes('完读率 51%'));

  const deepPrompt = buildAiDeepBreakdownPrompt([
    { title: '原文一', author: '作者A', content: '这是原文一核心论证内容。' },
    { title: '原文二', author: '作者B', content: '这是原文二反方观点内容。' },
  ]);
  assert.ok(deepPrompt.includes('2 篇文章') && deepPrompt.includes('原文一') && deepPrompt.includes('原文二'));

  const xhsSeries = splitWeChatToXiaohongshuSeries({ title: '团队知识库深度复盘', body: sampleBody, topics: ['知识管理', 'AI'] }, { count: 3 });
  assert.equal(xhsSeries.length, 3);
  assert.ok(xhsSeries.every(ep => ep.platform === 'xiaohongshu' && ep.design.aspectRatio === '3:4' && ep.pages.length >= 2));
});

test('DSH strict <scope>/<id> credential key contract holds for both Image API and WeChat secrets', async () => {
  // Exact segment rule enforced by @deepseek-ai/dsh-credentials: /^[a-z][a-z0-9-]*$/
  const segRe = /^[a-z][a-z0-9-]*$/;
  const assertStrictKey = key => {
    if (typeof key !== 'string') throw new TypeError(`credential key "${key}" must be "<scope>/<id>"`);
    const parts = key.split('/');
    if (parts.length !== 2) throw new TypeError(`credential key "${key}" must be "<scope>/<id>"`);
    for (const seg of parts) {
      if (!segRe.test(seg)) throw new TypeError(`credential key segment "${seg}" must match /^[a-z][a-z0-9-]*$/`);
    }
  };
  // Verify across 30 varied inputs (including hashes that start with digits 0-9!)
  for (let i = 0; i < 30; i++) {
    assertStrictKey(imageCredentialKey({ baseUrl: `https://api-${i}.example.com/v1` }));
    assertStrictKey(wechatCredentialKey(`wx_demo_appid_${i}`));
  }

  // Strict credential store mirroring @deepseek-ai/dsh-credentials parseCredentialKey
  const secrets = new Map();
  const strictCreds = {
    readRecord: async key => { assertStrictKey(key); return secrets.get(key) ?? null; },
    describeRecord: async key => { assertStrictKey(key); const r = secrets.get(key); return r ? { configured: true, kind: r.kind } : { configured: false }; },
    modifyRecord: async (key, fn) => {
      assertStrictKey(key);
      const next = await fn(secrets.get(key) ?? null);
      if (next == null) secrets.delete(key);
      else secrets.set(key, structuredClone(next));
      return next;
    },
    deleteRecord: async key => { assertStrictKey(key); secrets.delete(key); },
  };

  const domain = memoryDomain();
  const media = createMediaService({ credentials: strictCreds }, { saveAsset: async () => {}, getAsset: () => null });
  const wechat = createWeChatService({ credentials: strictCreds });
  const studio = new StudioService(domain, { credentials: strictCreds, media, wechat });

  // Must initialize & save Image + WeChat keys cleanly on strict DSH 0.2.2+ host without throwing!
  await studio.initialize();
  const saved = await studio.operate({
    action: 'settings.save',
    settingsRevision: 1,
    image: { baseUrl: 'https://api.openai.com/v1', model: 'gpt-image-1', apiKey: 'sk-strict-test' },
    wechat: { appId: 'wxStrict1234', appSecret: 'sec_strict_5678' },
  }, { caller: 'ui', userAction: true });
  assert.equal(saved.settings.image.hasKey, true);
  assert.equal(saved.settings.wechat.hasSecret, true);
  assert.equal(secrets.size, 2);
  for (const k of secrets.keys()) assertStrictKey(k);
});

test('WeChat Craft v2.0 catches pretentious epigrams, jargon, meta-dodge & disclaimers while freeing narrative prose from XHS checklists', () => {
  assert.equal(WECHAT_CRAFT_STANDARD.version, '2.0.0');
  assert.equal(WECHAT_VOICE_STYLES.length, 4);
  for (const style of WECHAT_VOICE_STYLES) {
    assert.ok(dictionaries.zh[style.labelKey], `missing zh key ${style.labelKey}`);
    assert.ok(dictionaries.en[style.labelKey], `missing en key ${style.labelKey}`);
  }

  // Reproduce exact anti-patterns from the user's bad generated WeChat article
  const badEssay = [
    '边界先说清楚：本文不对任何人的现任职务状态作断言，一切以公司公告与监管文件为准。',
    '这篇不谈人事，只谈一件更耐用的事：当热搜把原因端到面前怎么判断。',
    '## 一个动词，替你把判断做完了',
    '逻辑学里管它们叫预设触发词。',
    '词条是语法产品，不是事实产品。',
    '界限就这么细。',
    '信息等级差着一整层楼。',
    '头衔可以给。签字权很难给。',
    '职务可查，权力不可查。前者靠文件，后者靠年头。',
    '## 叙事的信源坍缩与情绪工作',
    '这个叙事在替谁完成什么情绪工作？',
    '投资规模与产能爬坡动辄以年计（具体数字以公司公告与行业报告为准）。',
    '某芯片公司创始人复职（此为假设情境，不对应任何真实主体）。',
    '苹果与台积电结构一模一样（细节以公司公告与公开年报为准）。',
    '热度不来自事情本身。',
    '来自它牵动的预期。',
    '价格弹性就是这么来的。',
  ].join('\n\n');

  const scan = scanWeChatAiFlavor(badEssay);
  assert.ok(scan.jargonHits.length >= 3, `expected jargon hits, got ${JSON.stringify(scan.jargonHits)}`);
  assert.ok(scan.epigramHits.length >= 2, `expected epigram hits, got ${JSON.stringify(scan.epigramHits)}`);
  assert.ok(scan.disclaimerHits.length >= 4, `expected disclaimer hits, got ${JSON.stringify(scan.disclaimerHits)}`);
  assert.ok(scan.shortLineSpam, 'expected shortLineSpam to be flagged');

  const badReport = evaluateDraft({
    body: badEssay,
    title: '黄仁勋复职原因刷屏背后',
    titles: ['黄仁勋复职原因刷屏背后'],
    topics: ['半导体', '英伟达', '科技商业'],
    pages: [
      { id: 'cover', heading: '黄仁勋复职原因刷屏背后', copy: '复盘背后的行业博弈' },
      { id: 'p2', heading: '产业链脉络', copy: '代工与设计分工' },
      { id: 'p3', heading: '历史先例', copy: '科技巨头传承难题' },
    ],
  }, { run: { input: { platform: 'wechat', brief: '黄仁勋复职原因深度分析' } } });
  const badIds = badReport.local.issues.map(f => f.id);
  assert.ok(badIds.includes('wechat-ai-flavor'), `expected wechat-ai-flavor in ${JSON.stringify(badIds)}`);
  assert.ok(badIds.includes('wechat-disclaimer-spam'), `expected wechat-disclaimer-spam in ${JSON.stringify(badIds)}`);
  assert.equal(badReport.decision, 'revise');

  // Clean, grounded narrative WeChat essay (NO XHS checklist/tutorial verbs like 步骤/打开/填写)
  const cleanEssay = [
    '周末刷到那条热搜的时候，我刚好在翻英伟达过去十年的几份年报。很多人点进去第一反应是吃惊，但如果你顺着芯片行业的周期和这家公司自己的组织脾气往回看，就会发现真正让市场神经紧绷的，其实是一种早就存在的不安：一家市值数万亿美元的公司，到底有多依赖创始人个人的判断。',
    '## 一、从图形芯片到算力底座，这条路为什么绕不开创始人',
    '三十多年前硅谷一家不起眼的图形芯片小公司刚成立时，很少有人能想到，当年在丹尼餐厅里画在餐巾纸上的并行计算构想，后来会变成全球人工智能基础设施的核心底座。过去二十多年里，这家公司先后熬过了显卡价格战、移动端转型失利以及两次加密周期的剧烈起伏。',
    '真正把护城河越挖越深的，靠的从来不只是某一代显卡的实验室跑分，而是从 2006 年就开始咬牙砸钱铺下去的软件工具链与开发者习惯。那个年代华尔街几乎没人看得懂这笔投入，每季度财报电话会都在追问研发费用什么时候能砍下来，只有掌舵人顶着股价腰斩的压力硬扛了整整十年。',
    '> 一家硬科技公司最值钱的资产，往往藏在它当年最不被市场理解的那笔长线押注里。',
    '## 二、华尔街真正担心的，是下一代产品切换的窗口期',
    '走到今天，芯片行业最残酷的地方在于，一代产品的领先红利最多只能管两三年。从晶圆厂先进封装排期、HBM 内存良率爬坡，到几家云巨头自研芯片的正面分流，每一个环节都容不得半点战略犹豫。资本市场对高层变动的任何风吹草动反应剧烈，说穿了都是在给未来三年的路线图连贯性重新定价。',
    '## 三、回头看乔布斯与张忠谋，硬科技公司的交棒为何格外漫长',
    '把视线拉长一点就会发现，这种焦虑在科技史上反复上演过。1997 年苹果请回乔布斯，2009 年台积电迎回张忠谋，两次转折都发生在技术路线与组织文化同时吃紧的节点上。消费品牌换了掌门人，货架和配方还在那里，而重资产、长周期的硬科技巨头，往往需要把创始人的判断力一点点沉淀进制度和工程梯队里，交棒才能真正落地。',
  ].join('\n\n');

  const cleanScan = scanWeChatAiFlavor(cleanEssay);
  assert.equal(cleanScan.jargonHits.length, 0);
  assert.equal(cleanScan.epigramHits.length, 0);
  assert.equal(cleanScan.disclaimerHits.length, 0);
  assert.equal(cleanScan.shortLineSpam, false);

  const cleanReport = evaluateDraft({
    body: cleanEssay,
    title: '为什么一条传闻就能让英伟达牵动整个芯片圈的神经？',
    titles: ['为什么一条传闻就能让英伟达牵动整个芯片圈的神经？'],
    digest: '顺着芯片周期与软件生态的二十年演进，聊透为什么硬科技公司的灵魂人物总是格外牵动市场预期。',
    topics: ['英伟达', '芯片行业', '商业深度'],
    pages: [
      { id: 'cover', heading: '为什么一条传闻就能牵动芯片圈神经', copy: '聊聊英伟达二十年生态护城河与接班难题', imagePrompt: 'Minimal editorial silicon wafer light study' },
      { id: 'p2', heading: '硬件之外的真正壁垒', copy: '软件工具链与开发者习惯的长期复利', imagePrompt: 'Architectural diagram of chip and software stack' },
      { id: 'p3', heading: '硬科技公司的交棒难题', copy: '技术路线图与创始人信用的深度绑定', imagePrompt: 'Warm editorial photography of semiconductor timeline' },
    ],
  }, { run: { input: { platform: 'wechat', brief: '黄仁勋与英伟达组织护城河深度拆解' } } });
  const cleanFailIds = cleanReport.local.issues.map(f => f.id);
  assert.ok(!cleanFailIds.includes('concrete-action-signal'), 'WeChat narrative prose must NOT require Xiaohongshu action words');
  assert.ok(!cleanFailIds.includes('wechat-ai-flavor'), `unexpected AI flavor fail: ${JSON.stringify(cleanFailIds)}`);
  assert.ok(!cleanFailIds.includes('wechat-disclaimer-spam'), `unexpected disclaimer fail: ${JSON.stringify(cleanFailIds)}`);
  assert.equal(cleanReport.local.issues.filter(i => i.severity === 'block').length, 0, `expected zero blocking issues, got ${JSON.stringify(cleanReport.local.issues)}`);
});

test('Hotspot news context enrichment fetches RSS snippets, feeds buildWeChatFromHotspotsBrief, and handles RPC cleanly', async () => {
  const bingRss = `<?xml version="1.0" encoding="utf-8"?><rss version="2.0"><channel>
    <item>
      <title>英伟达最新架构路线图公布，供应链聚焦下一代算力交付 - 界面新闻</title>
      <link>https://news.example.com/nv-1</link>
      <description><![CDATA[业内梳理英伟达近两年在数据中心与芯片封装上的核心进展，市场关注高管团队稳定性与产品迭代节奏。]]></description>
      <pubDate>Tue, 24 Nov 2026 03:00:00 GMT</pubDate>
      <source>界面新闻</source>
    </item>
    <item>
      <title>从财报看硬科技巨头护城河：软件生态为何比单季营收更关键</title>
      <link>https://news.example.com/nv-2</link>
      <description><![CDATA[多位芯片分析师指出，长周期研发投入决定了头部企业在周期波动时的抗压能力。]]></description>
      <pubDate>Tue, 24 Nov 2026 02:30:00 GMT</pubDate>
      <source>财新网</source>
    </item>
  </channel></rss>`;

  const mockFetch = async url => {
    const u = String(url);
    if (u.includes('bing.com/news/search')) return { ok: true, status: 200, text: async () => bingRss };
    return { ok: false, status: 404, text: async () => '' };
  };

  const ctx = await fetchHotspotContext([{ title: '英伟达新架构路线图' }], { fetchImpl: mockFetch });
  assert.equal(ctx.snippets.length, 2);
  assert.ok(ctx.snippets[0].title.includes('英伟达最新架构路线图公布'));
  assert.ok(ctx.snippets[0].snippet.includes('数据中心'));

  const studio = new StudioService(memoryDomain(), {
    credentials: memoryCredentials(),
    fetchHotspotContext: (topics, opts) => fetchHotspotContext(topics, { ...opts, fetchImpl: mockFetch }),
  });
  const rpcRes = await studio.operate({
    action: 'hotspots.context',
    topics: [{ title: '英伟达新架构路线图' }],
  }, { caller: 'ui', userAction: true });
  assert.equal(rpcRes.snippets.length, 2);

  const built = buildWeChatFromHotspotsBrief(
    [{ sourceLabel: '微博热搜', rank: 1, title: '英伟达新架构路线图', heat: '320万' }],
    { angle: 'deep_dive', targetLength: 'wc3500', contextSnippets: rpcRes.snippets },
  );
  assert.ok(built.materials.includes('--- 公开新闻检索背景 ---'));
  assert.ok(built.materials.includes('数据中心与芯片封装'));
  assert.ok(built.brief.includes('绝不要') || built.brief.includes('绝对不要'));
  assert.ok(!built.brief.includes('任何尚未在公开材料中确认的传闻都必须标注'));

  // Graceful fallback on stale host for model.fetchHotspotContext
  const staleModel = createStudioModel(async payload => {
    if (payload.action === 'hotspots.context') throw new Error('Invalid discriminator');
    return {};
  });
  try {
    const fallback = await staleModel.fetchHotspotContext([{ title: '测试热点' }]);
    assert.deepEqual(fallback.snippets, []);
  } finally {
    staleModel.dispose();
  }
});

test('v4.0 Live Multi-Source News Engine extracts clean queries, scrubs HTML, ranks newest deep leads, and grounds createAIService', async () => {
  // 1. Boilerplate stripping & compact entity extraction
  const queries = extractSearchQueries('请帮我写一篇关于黄仁勋重新执掌英伟达的深度公众号文章');
  assert.ok(queries.length >= 1, `expected queries, got ${JSON.stringify(queries)}`);
  assert.equal(queries[0], '黄仁勋重新执掌英伟达');
  assert.ok(queries.some(q => q.includes('黄仁勋') && q.includes('英伟达')));

  const shortQueries = extractSearchQueries('写一篇：OpenAI 最新推理模型发布深度复盘');
  assert.ok(shortQueries[0].startsWith('OpenAI'));

  // 2. Multi-source parallel retrieval (WSCN article + full lead detail + 7x24 live + ThePaper POST + Google News RSS)
  const mockNewsFetch = async (url, init) => {
    const u = String(url);
    if (u.includes('api-one-wscn.awtmt.com/apiv1/search/article')) {
      return {
        ok: true, status: 200,
        text: async () => JSON.stringify({
          data: {
            items: [{
              id: 3777001,
              title: '<em>黄仁勋</em>强势回归<em>英伟达</em>，市值单日飙升近万亿美元',
              content_short: '简短摘要',
              uri: 'https://wallstreetcn.com/articles/3777001?from=search',
              display_time: Math.floor(new Date('2026-11-24T02:00:00Z').getTime() / 1000),
            }],
          },
        }),
      };
    }
    if (u.includes('api-one-wscn.awtmt.com/apiv1/content/articles/3777001')) {
      return {
        ok: true, status: 200,
        text: async () => JSON.stringify({
          data: {
            content: '<p>美东时间 2026 年 11 月 23 日，在离职十一天后，黄仁勋正式重新出任英伟达首席执行官，当日英伟达股价暴涨超 31%，单日市值激增逾 9500 亿美元，创美股历史纪录。</p><p>业内人士分析，市场最看重的是下一代芯片量产窗口期的路线图连续性。</p>',
          },
        }),
      };
    }
    if (u.includes('api-one-wscn.awtmt.com/apiv1/search/live')) {
      return {
        ok: true, status: 200,
        text: async () => JSON.stringify({
          data: {
            items: [{
              content_text: '英伟达盘中大涨逾 30%，创始人黄仁勋确认重返管理一线主持供应链与架构决策。',
              display_time: Math.floor(new Date('2026-11-24T01:30:00Z').getTime() / 1000),
            }],
          },
        }),
      };
    }
    if (u.includes('api.thepaper.cn/search/web/news')) {
      assert.equal(init?.method, 'POST');
      return {
        ok: true, status: 200,
        text: async () => JSON.stringify({
          data: {
            list: [{
              contId: '30998877',
              name: '离职 11 天后火速回归：黄仁勋为何重新掌舵英伟达？',
              summary: '澎湃记者梳理 2026 年 11 月 12 日离职公告至 11 月 23 日复职全过程。',
              pubTimeNew: '2026-11-24 08:30',
            }],
          },
        }),
      };
    }
    if (u.includes('news.google.com/rss/search')) {
      return {
        ok: true, status: 200,
        text: async () => `<?xml version="1.0" encoding="utf-8"?><rss version="2.0"><channel><item>
          <title>英伟达股价大涨 31% 欢迎黄仁勋回归 - 财联社</title>
          <link>https://news.google.com/rss/articles/demo123</link>
          <description>&lt;a href="https://news.google.com/x"&gt;英伟达股价大涨 31% 欢迎黄仁勋回归&lt;/a&gt;&amp;nbsp;&lt;font color="#6f6f6f"&gt;财联社&lt;/font&gt;</description>
          <pubDate>Mon, 23 Nov 2026 22:00:00 GMT</pubDate>
          <source>财联社</source>
        </item></channel></rss>`,
      };
    }
    return { ok: false, status: 404, text: async () => '' };
  };

  const live = await fetchTopicLiveNews('请写一篇关于黄仁勋重新执掌英伟达的深度公众号文章', {
    fetchImpl: mockNewsFetch,
    now: new Date('2026-11-24T06:00:00Z'),
  });
  assert.equal(live.currentDate, '2026-11-24');
  assert.equal(live.status, 'found');
  assert.ok(live.snippets.length >= 3, `expected >=3 live snippets, got ${live.snippets.length}`);
  assert.ok(live.sources.every(s => !s.title.includes('<em>') && s.title.length <= 180));
  assert.ok(live.snippets.every(s => !s.snippet.includes('<a ') && !s.snippet.includes('&lt;')));
  // Top-ranked snippet should have the full WSCN lead excerpt (not just '简短摘要')
  assert.ok(live.snippets[0].snippet.includes('2026 年 11 月 23 日') && live.snippets[0].snippet.includes('9500 亿美元'));
  assert.ok(live.digest.includes('2026-11-24'));
  assert.ok(live.digest.includes('澎湃新闻') || live.sources.some(s => s.source === '澎湃新闻'));

  // 3. End-to-end createAIService live-news grounding + writing.liveSources persistence through strict StudioService schema
  const capturedPrompts = [];
  const fakeAgentCtx = {
    agentDefaultModel: { currentSelection: () => ({ provider: 'deepseek', model: 'deepseek-chat' }) },
    llm: { resolveModelInfo: async () => ({ reasoning: { efforts: [{ id: 'off' }, { id: 'low' }] } }) },
    sessionPersistence: { flush: async () => {} },
    agents: {
      create: async ({ setup }) => {
        let sysPrompt = '';
        const agentCtxMock = {
          tools: { restrict() {}, guard() {} },
          systemPrompt: {
            suppressRuntimeContext() {},
            section({ text }) { sysPrompt = text; },
          },
          on() {},
        };
        let lastReply = '{}';
        const agentMock = {
          model: { select() {} },
          cancel() {},
          followup(msg) {
            const payload = JSON.parse(msg.content[0].text);
            capturedPrompts.push({ stage: payload.stage, payload, sysPrompt });
            if (payload.stage === 'plan') {
              lastReply = JSON.stringify({
                recipeId: 'explainer',
                reader: '关注科技商业与芯片产业格局的公众号读者',
                situation: '看到黄仁勋离职十一天后重回英伟达的热点新闻，想知道背后真实逻辑',
                problem: '市面上只剩情绪化惊叹，缺少对时间线与硬科技路线连续性的拆解',
                promise: '结合 2026 年 11 月最新事件时间线，讲清创始人回归为何牵动近万亿美元市值',
                boundary: '基于公开媒体报道与行业结构分析，不构成投资建议',
                sources: [{
                  id: 'src1',
                  source: 'materials',
                  quote: '2026 年 11 月 23 日，在离职十一天后，黄仁勋正式重新出任英伟达首席执行官',
                }],
                sections: [
                  { id: 's1', heading: '离职十一天后重回桌前', keyPoint: '复盘 11 月 12 日至 23 日关键节点与市值波动', action: '回看公开报道时间线', exampleKind: 'supplied', example: '2026 年 11 月 23 日重返 CEO 岗位当日股价大涨超 31%', sourceIds: ['src1'] },
                  { id: 's2', heading: '万亿市值背后的路线图信用', keyPoint: '为什么半导体巨头格外看重掌舵人连续性', action: '对比消费品与芯片制造的交付周期', exampleKind: 'hypothetical', example: '先进封装排期与客户验证动辄跨度两年以上', sourceIds: [] },
                  { id: 's3', heading: '接班难题的真正解题窗口', keyPoint: '如何把创始人判断力沉淀进工程梯队', action: '观察未来两季度的核心产品交付节奏', exampleKind: 'hypothetical', example: '从个人背书走向制度化研发决策体系', sourceIds: [] },
                ],
              });
            } else if (payload.stage === 'draft') {
              lastReply = JSON.stringify({
                title: '离职十一天后重掌英伟达：为什么市场用近万亿美元投票给黄仁勋？',
                titles: ['黄仁勋火速回归背后：硬科技巨头的路线图信用是如何定价的？'],
                digest: '复盘 2026 年 11 月黄仁勋离职十一天后重返英伟达 CEO 岗位的来龙去脉，拆解芯片行业为何如此依赖掌舵人连续性。',
                opening: '美东时间 2026 年 11 月 23 日，仅仅离开十一天之后，黄仁勋重新坐回了英伟达首席执行官的位置。资本市场给出的反馈简单粗暴：股价单日暴涨超过 31%，市值一口气涨出逾 9500 亿美元。这笔创纪录的涨幅，与其说是给一个人鼓掌，不如说是整个芯片供应链长出了一口气。',
                blocks: [
                  { sectionId: 's1', text: '## 01 离职十一天后重回桌前\n\n把时间拨回 2026 年 11 月 12 日离职消息传出那几天，华尔街与上下游晶圆厂的焦虑几乎写在盘面上。彼时外界传言四起，从下一代架构的交付排期到大型云厂商的年度采购意向，几乎所有与英伟达挂钩的预期都在短短一周内剧烈摇摆。等到 11 月 23 日黄仁勋正式复职，单日超过三成的涨幅立刻说明了一件事：投资者真正担心的从来不是日常行政交接，而是正处在关键量产爬坡期的下一代芯片路线图会不会因为最高决策层换血而出现哪怕一个季度的犹豫。\n\n在硅谷三十多年的科技史里，很少有哪一次高管去留能在如此短的时间窗口里牵动接近一万亿美元的市值起伏。这恰恰折射出英伟达今天在全球人工智能产业链里的特殊位置——它已经不只是卖硬件的芯片设计公司，而是无数大模型实验室与云计算中心提前三年排产的底座。' },
                  { sectionId: 's2', text: '## 02 万亿市值背后的路线图信用\n\n卖消费品的企业换掉首席执行官，货架还在、配方还在，营收不会在一周内崩塌。但半导体行业完全是另一套残酷游戏。一座先进制程晶圆厂的产能排期、先进封装良率爬坡以及几家云大厂的集群采购计划，动辄提前两三年锁死。过去二十年里，黄仁勋亲手熬过软件工具链无人看懂的十年寒冬，顶着华尔街年年追问研发费用的压力硬扛下来，早已把个人判断力和公司长期信用深度绑在了一起。\n\n> 当一家硬科技公司的核心护城河需要跨度三到五年的豪赌才能看清结果时，资本市场最昂贵的资产其实是掌舵人的路线图信用。\n\n也正因为如此，每一次产品切换窗口期，台积电的封装产能、存储芯片供应商的良率以及下游数据中心的机柜改造方案，都需要有人在关键分歧点上拍板兜底。职业经理人擅长优化存量财报，却极难在技术路线分岔口替整条供应链背负十年的不确定性。' },
                  { sectionId: 's3', text: '## 03 接班难题的真正解题窗口\n\n这场十一天闪电风波给所有科技巨头敲响了同一个警钟：当一家公司的护城河越来越庞大，仅仅靠一位灵魂人物硬扛是不够的。回头看 1997 年苹果请回乔布斯、2009 年台积电迎回张忠谋，硬科技公司的交棒之所以格外漫长，是因为技术判断与组织文化很难靠一纸任命书瞬间完成转移。\n\n黄仁勋此次重返一线稳住了军心，但未来两三个季度真正决定英伟达能走多远的，是他能否借着这轮难得的市场信任窗口，把过去装在自己脑子里的架构直觉、客户谈判经验与供应链决断，一步步沉淀成一套离了任何个人都能稳定运转的工程机制。本篇仅作商业观察，不构成任何投资建议。' },
                ],
                closing: '风波暂时画上了逗号，但芯片战争的下一轮切换期已经摆在桌面上。市场用近万亿美元买回来的，其实是一段极其昂贵的过渡时间。',
                topics: ['英伟达', '黄仁勋', '芯片商业'],
              });
            } else if (payload.stage === 'package') {
              const pageSpecs = [
                { heading: '黄仁勋十一天闪电回归背后', copy: '近万亿美元市值重估的底层算盘', template: 'cover' },
                { heading: '十一天风波全时间线复盘', copy: '11 月 12 日离职至 23 日复职，单日涨幅超三成', template: 'editorial' },
                { heading: '硬科技巨头的路线图信用', copy: '先进封装排期与三年产品窗口的隐性绑定', template: 'comparison' },
                { heading: '从灵魂人物走向工程机制', copy: '复盘乔布斯与张忠谋回归后的长周期交棒课题', template: 'cards' },
              ];
              lastReply = JSON.stringify({
                pages: payload.pageIds.map((id, idx) => ({
                  id,
                  ...pageSpecs[idx],
                  imagePrompt: `Minimal editorial silicon visual ${idx + 1}, clean obsidian gold layout`,
                })),
                design: { template: 'black-gold-editorial-v1', style: '曜石黑金编辑刊物风', palette: ['#101112', '#F4EEDF', '#FFA348'], aspectRatio: '2.35:1', wechatTheme: 'obsidian-editorial' },
              });
            } else if (payload.stage === 'review') {
              lastReply = JSON.stringify({
                summary: '紧扣 2026 年 11 月最新真实报道时间线，节奏扎实自然，无 AI 官话。',
                checks: [
                  { criterion: 'audience', status: 'pass', evidence: '美东时间 2026 年 11 月 23 日，仅仅离开十一天之后', fix: '' },
                  { criterion: 'usefulness', status: 'pass', evidence: '一步步沉淀成一套离了任何个人都能稳定运转的工程机制', fix: '' },
                  { criterion: 'structure', status: 'pass', evidence: '## 01 离职十一天后重回桌前', fix: '' },
                  { criterion: 'voice', status: 'pass', evidence: '这笔创纪录的涨幅，与其说是给一个人鼓掌，不如说是整个芯片供应链长出了一口气。', fix: '' },
                  { criterion: 'claims', status: 'pass', evidence: '股价单日暴涨超过 31%，市值一口气涨出逾 9500 亿美元', fix: '' },
                  { criterion: 'promise', status: 'pass', evidence: '离职十一天后重掌英伟达：为什么市场用近万亿美元投票给黄仁勋？', fix: '' },
                ],
              });
            }
          },
          whenIdle: async () => {},
          session: {
            snapshotEvents: () => [
              { type: 'assistant/message', data: { interrupted: false, message: { content: [{ type: 'text', text: lastReply }] } } },
              { type: 'turn/end', data: { reason: { kind: 'completed' } } },
            ],
          },
        };
        setup(agentCtxMock, agentMock);
        return { agent: agentMock, dispose: async () => {} };
      },
    },
  };

  const domain = memoryDomain();
  const ai = createAIService(fakeAgentCtx, {
    searchNews: (seed, opts) => fetchTopicLiveNews(seed, { ...opts, fetchImpl: mockNewsFetch, now: new Date('2026-11-24T06:00:00Z') }),
  });
  const studio = new StudioService(domain, { credentials: memoryCredentials(), ai });
  await studio.initialize();

  const started = await studio.operate({
    action: 'run.start',
    stage: 'full',
    platform: 'wechat',
    brief: '请写一篇关于黄仁勋重新执掌英伟达的深度公众号文章',
    pageCount: 4,
  }, { caller: 'ui', userAction: true });

  // Wait for background runner to finish
  let finalRun;
  for (let i = 0; i < 60; i++) {
    finalRun = (await studio.operate({ action: 'run.read', id: started.run.id })).run;
    if (['completed', 'failed', 'cancelled'].includes(finalRun.status)) break;
    await new Promise(r => setTimeout(r, 25));
  }

  assert.equal(finalRun.status, 'completed', `run failed: ${JSON.stringify(finalRun.error)}`);
  assert.deepEqual(finalRun.newsSearch, { status: 'found', count: finalRun.writing.liveSources.length });
  assert.ok(finalRun.writing?.liveSources?.length >= 3, `expected persisted liveSources, got ${JSON.stringify(finalRun.writing?.liveSources)}`);
  assert.ok(finalRun.result?.body?.includes('2026 年 11 月 23 日'));

  const planCall = capturedPrompts.find(p => p.stage === 'plan');
  const draftCall = capturedPrompts.find(p => p.stage === 'draft');
  assert.ok(planCall?.payload?.currentDate, 'plan prompt must include currentDate');
  assert.ok(planCall?.payload?.liveNewsContext?.includes('9500 亿美元'), 'plan prompt must inject liveNewsContext');
  assert.ok(draftCall?.payload?.liveNewsContext?.includes('2026 年 11 月 23 日'), 'draft prompt must inject liveNewsContext');
  assert.ok(planCall?.sysPrompt?.includes('liveNewsContext'), 'WeChat system prompt must instruct prioritizing liveNewsContext');

  // 4. validatePlan handles real flash-model punctuation/space normalization, clause trimming & cross-field mislabeling while strictly rejecting fabrication
  const liveRun = {
    input: {
      platform: 'wechat',
      brief: '写一篇关于黄仁勋重新执掌英伟达的深度公众号文章',
      materials: '【实时联网检索结果】\n1. [2026-11-24 · 华尔街见闻] 特朗普力促黄仁勋复职、万斯介入给出保证，英伟达董事会“周日提前告知白宫”\n   摘要：美东时间2026年11月23日，离职十一天后黄仁勋正式复职，英伟达股价暴涨超31%。\n2. [2026-11-24 · 澎湃新闻] 美民主党人：将“动用全部权力”调查 黄仁勋 、特朗普政府',
      pageCount: 3,
      recipe: 'explainer',
    },
    snapshot: {},
  };
  const basePlan = quotes => ({
    recipeId: 'explainer',
    reader: '科技商业读者',
    situation: '看到黄仁勋复职热搜',
    problem: '不了解十一天风波全貌',
    promise: '梳理复职背后的多方博弈',
    boundary: '基于公开报道分析，不构成投资建议',
    sources: quotes,
    sections: [
      { id: 's1', heading: '十一天风波', keyPoint: '复盘复职节点', action: '看清各方表态', example: '周日提前告知白宫', exampleKind: 'supplied', sourceIds: [quotes[0].id] },
      { id: 's2', heading: '市场逻辑', keyPoint: '芯片路线连续性', action: '理解估值变化', example: '股价暴涨超三成', exampleKind: 'hypothetical', sourceIds: [] },
    ],
  });
  // Smart quotes -> straight quotes & space normalization
  assert.equal(validatePlan(basePlan([{ id: 's1', source: 'materials', quote: '英伟达董事会"周日提前告知白宫"' }]), liveRun).sources[0].source, 'materials');
  assert.equal(validatePlan(basePlan([{ id: 's1', source: 'materials', quote: '美民主党人：将动用全部权力调查黄仁勋、特朗普政府' }]), liveRun).sources[0].source, 'materials');
  // Middle-clause trimmed headline
  assert.equal(validatePlan(basePlan([{ id: 's1', source: 'materials', quote: '特朗普力促黄仁勋复职，英伟达董事会“周日提前告知白宫”' }]), liveRun).sources[0].source, 'materials');
  // Cross-field auto-alignment (model cited live news from materials but labeled source:'brief')
  assert.equal(validatePlan(basePlan([{ id: 's1', source: 'brief', quote: '离职十一天后黄仁勋正式复职，英伟达股价暴涨超31%' }]), liveRun).sources[0].source, 'materials');
  // Fabricated quote or half-fabricated claim MUST still throw!
  assert.throws(() => validatePlan(basePlan([{ id: 's1', source: 'materials', quote: '黄仁勋承诺今年派发特别分红两百亿美元' }]), liveRun), /不存在/);
  assert.throws(() => validatePlan(basePlan([{ id: 's1', source: 'materials', quote: '特朗普力促黄仁勋复职，实测今年营收直接翻三倍创造神话' }]), liveRun), /不存在/);
});

test('live news distinguishes an empty feed from unavailable providers', async () => {
  const offline = async () => { throw new Error('network unavailable'); };
  const emptyFeeds = async url => String(url).includes('news.google.com')
    ? new Response('<rss><channel></channel></rss>')
    : new Response('', { status: 503 });
  assert.equal((await fetchTopicLiveNews('工作流', { fetchImpl: offline })).status, 'failed');
  assert.equal((await fetchTopicLiveNews('工作流', { fetchImpl: emptyFeeds })).status, 'empty');
  assert.equal((await fetchTopicLiveNews([], { fetchImpl: offline })).status, 'skipped');
});

test('Tingfeng公众号 skill integration (tingfeng-vermilion theme, paste-safety validator, 430px mobile preview) & real 16:9 HD data chart engines', async () => {
  // 1. Tingfeng Vermilion theme + restrained formatting & 100% paste safety across ALL 6 themes
  const tfTheme = WECHAT_THEMES.find(t => t.id === 'tingfeng-vermilion');
  assert.ok(tfTheme && tfTheme.accent === '#A83B2D' && tfTheme.restrained === true);

  const sampleNote = {
    platform: 'wechat',
    title: '黄仁勋十一天闪电复职背后的数据与时间线复盘',
    digest: '结合公开报道时间线与市值波动数据，拆解硬科技巨头掌舵人不可替代性的真实来源。',
    author: '听风观察',
    body: '## 01 十一天闪电风波的关键节点\n\n从 11 月 12 日意外离职到 11 月 23 日重新执掌英伟达，市场在短短十一天里完成了剧烈重估。\n\n![十一天风波时间线](slide:2)\n\n## 02 市场投票的真实数字\n\n复职消息公布当日，股价与市值同步创下历史级单日波动。\n\n> 当路线图周期以年计，掌舵人的连续性本身就是硬通货。\n\n![核心数据条形图](slide:3)',
    pages: [
      { id: 'cover', heading: '黄仁勋十一天复职背后', copy: '市值重估与路线图信用的底层逻辑', template: 'cover' },
      { id: 'p2', heading: '十一天风波演进时间线', copy: '11月12日：意外离职，盘后估值承压\n11月18日：供应链观望，路线图传出分歧\n11月23日：正式复职，单日股价暴涨超31%', template: 'timeline' },
      { id: 'p3', heading: '核心指标对比图', copy: '复职当日涨幅：+31%\n盘中峰值涨幅：+35%\n离职期间回撤：-14%', template: 'bar' },
    ],
  };

  for (const theme of WECHAT_THEMES) {
    const frag = renderWeChatArticleHtml(sampleNote, {
      themeId: theme.id,
      imageUrls: { p2: 'https://example.com/02-timeline.png', p3: 'https://example.com/03-bar.png' },
      includeTitleHeader: false,
      includeDigestBox: false,
    });
    const check = validateWeChatHtmlFragment(frag);
    assert.equal(check.passed, true, `Theme ${theme.id} failed Tingfeng validation: ${JSON.stringify(check.errors)}`);
    assert.equal(check.errors.length, 0);
    assert.equal(check.imageCount, 2);
  }

  const tfHtml = renderWeChatArticleHtml(sampleNote, { themeId: 'tingfeng-vermilion', imageUrls: { p2: '02-timeline.png' } });
  assert.ok(tfHtml.includes('#A83B2D'));
  assert.ok(tfHtml.includes('16px'));
  assert.ok(!tfHtml.includes('点个「赞」与「在看」'), 'Tingfeng restrained theme must not inject promotional CTA');

  // Validator catches real WeChat paste hazards (mirroring tingfeng-gzh/scripts/validate_gzh_html.py)
  const badCheck = validateWeChatHtmlFragment('<!doctype html><script>alert(1)</script><div class="x" style="display:flex;position:fixed;"><img src="data:image/png;base64,AAA" onclick="x()"/></div>');
  assert.equal(badCheck.passed, false);
  assert.ok(badCheck.errors.length >= 5, `expected >=5 errors, got ${JSON.stringify(badCheck.errors)}`);
  assert.ok(badCheck.warnings.some(w => w.includes('class')));

  // 430px Mobile preview wrapper
  const previewDoc = wrapWeChatMobilePreview(tfHtml, sampleNote.title);
  assert.ok(previewDoc.includes('max-width: 430px') && previewDoc.includes('#f3efe9') && previewDoc.includes(tfHtml));

  // 2. Real data chart parsers & auto layout detection
  assert.ok(nativeLayouts.includes('bar') && nativeLayouts.includes('trend') && nativeLayouts.includes('timeline'));
  const barParsed = parseChartSeries('复职当日涨幅：+31%\n盘中峰值涨幅：+35%\n离职期间回撤：-14%');
  assert.equal(barParsed.items.length, 3);
  assert.equal(barParsed.hasNegative, true);
  assert.equal(barParsed.isTimeSeries, false);

  const trendParsed = parseChartSeries('2023 Q4：34%\n2024 Q2：49%\n2025 Q1：68%\n2026 Q4：87%');
  assert.equal(trendParsed.items.length, 4);
  assert.equal(trendParsed.isTimeSeries, true);
  assert.equal(nativeLayout({ pages: [{ id: 'c' }, { id: 'p2' }] }, { id: 'p2', heading: '季度复用率走势', copy: '2023 Q4：34%\n2024 Q2：49%\n2025 Q1：68%\n2026 Q4：87%' }), 'trend');

  const tlParsed = parseTimelineItems('11月12日：宣布离职，股价承压\n11月18日：白宫介入，董事会沟通\n11月23日：正式复职，单日暴涨31%');
  assert.equal(tlParsed.length, 3);
  assert.equal(tlParsed[0].marker, '11月12日');

  const kpis = parseMultiStats('+31% | 单日股价涨幅 | 创历史纪录\n9520亿 | 单日市值增量 | 美元口径\n11天 | 复职间隔 | 闪电回归');
  assert.equal(kpis.length, 3);

  // 3. Render ALL new 16:9 HD chart engines (1656x932 PNGs) cleanly via renderEditorialPage
  const chartNote = {
    platform: 'wechat',
    title: '真实数据图表实测',
    design: { template: 'black-gold-editorial-v1', palette: ['#101112', '#F4EEDF', '#FFA348'], aspectRatio: '2.35:1', wechatTheme: 'tingfeng-vermilion', brandMark: '听风数据志' },
    pages: [
      { id: 'cover', heading: '数据驱动的公众号插图引擎', copy: '让每一张图都有信息增量', template: 'cover' },
      { id: 'bar1', heading: '涨跌幅对比条形图（含正负轴）', copy: '复职当日涨幅：+31%\n盘中峰值涨幅：+35%\n离职期间回撤：-14%\n行业均值波动：+4.2%', template: 'bar' },
      { id: 'trend1', heading: '四个季度决策复用率趋势曲线', copy: '2025 Q4：34%\n2026 Q1：49%\n2026 Q2：64%\n2026 Q3：78%\n2026 Q4：87%', template: 'trend' },
      { id: 'tl1', heading: '十一天闪电复职关键节点时间线', copy: '11月12日：意外离职，盘后估值大幅承压\n11月18日：多方斡旋，董事会提前沟通\n11月23日：重返一线，单日涨幅超三成', template: 'timeline' },
      { id: 'kpi1', heading: '三大核心财务与时间指标看板', copy: '+31% | 单日股价涨幅 | 创历史纪录\n9520亿美元 | 单日市值增量 | 市场重新定价\n11天 | 离职到复职 | 闪电回归窗口', template: 'stat' },
      { id: 'cmp1', heading: '传统装饰图 vs 内容驱动数据图', copy: '信息密度：空洞氛围插画 vs 真实数据与逻辑结构\n阅读停留：一眼划走无记忆 vs 3秒看懂核心论点\n转发价值：纯美观无复用 vs 读者主动保存转发', template: 'comparison' },
      { id: 'tbl1', heading: '四列主流芯片环节敏感度矩阵', copy: '环节 | 核心资产 | 敏感度 | 决定变量\n代工 | 先进产能 | 高 | 资本开支节奏\n设备 | 认证周期 | 高 | 扩产排期\n设计 | 团队密度 | 中 | IP与架构迭代', template: 'table' },
    ],
  };
  for (let i = 1; i < chartNote.pages.length; i++) {
    const png = await renderEditorialPage(chartNote, chartNote.pages[i]);
    assert.ok(Buffer.isBuffer(png) && png.length > 20_000, `chart ${chartNote.pages[i].id} produced tiny buffer ${png?.length}`);
    // Verify PNG header & 1656x932 dimensions (IHDR bytes 16..24)
    assert.equal(png.readUInt32BE(16), 1656, `${chartNote.pages[i].id} width`);
    assert.equal(png.readUInt32BE(20), 932, `${chartNote.pages[i].id} height`);
  }

  // 4. Smart splitBodyToPages extracts bar/trend/timeline/table directly from chapter text
  const autoSplit = splitBodyToPages({
    platform: 'wechat',
    title: '智能数据分镜提取测试',
    body: '## 01 四个季度指标走势\n\n- 2025 Q4：30%\n- 2026 Q1：48%\n- 2026 Q2：66%\n- 2026 Q3：82%\n\n## 02 三大关键时间节点\n\n1997年苹果请回乔布斯重塑产品线，2009年台积电迎回张忠谋稳住先进制程，2026年11月23日英伟达重迎黄仁勋稳住芯片路线图。',
  });
  assert.equal(autoSplit[1]?.template, 'trend');
  assert.equal(autoSplit[2]?.template, 'timeline');
});

test('WeChat full pipeline repair resilience: template/design/imagePrompt echo, plan liveNewsContext alias, glue-trimmed quotes, and editorial-only fallback', async () => {
  // 1. Tier-3 glue-trimmed factual quote matching preserves strict numeric grounding
  const stockRun = {
    input: {
      platform: 'wechat',
      brief: '写一篇黄仁勋复职英伟达的深度文章',
      materials: '【实时联网检索结果】\n1. [2026-11-24 · 华尔街见闻] 11月6日收盘186.64美元，11月9日跌至178.67美元，单日蒸发约1930亿美元；11天后复职盘前涨近30%。',
      pageCount: 3,
      recipe: 'explainer',
    },
    snapshot: {},
  };
  const mkPlan = (quote, source = 'materials') => ({
    recipeId: 'explainer',
    reader: '科技商业读者',
    situation: '关注英伟达近11天股价巨震',
    problem: '不理解为何一人去留撬动千亿市值',
    promise: '复盘11天股价与路线图信用定价逻辑',
    boundary: '仅作商业分析，不构成投资建议',
    sources: [{ id: 's1', source, quote }],
    sections: [
      { id: 'sec1', heading: '十一天巨震复盘', keyPoint: '回顾离职到复职股价变化', action: '看清市值定价锚点', example: '11月6日至9日市值单日蒸发约1930亿美元', exampleKind: 'supplied', sourceIds: ['s1'] },
      { id: 'sec2', heading: '硬科技路线图信用', keyPoint: '剖析关键人溢价来源', action: '区分产品周期与人事波动', example: '芯片代工与封装排期跨越数年', exampleKind: 'hypothetical', sourceIds: [] },
    ],
  });
  assert.equal(validatePlan(mkPlan('11月6日186.64美元，11月9日178.67美元，一天蒸发约1930亿美元'), stockRun).sources[0].source, 'materials');
  // Fabricated number MUST still be rejected!
  assert.throws(() => validatePlan(mkPlan('11月6日199.99美元，11月9日178.67美元，一天蒸发约1930亿美元'), stockRun), /不存在/);

  // 2. Full WeChat run reproducing the exact screenshot failure:
  //    - plan uses source:'liveNewsContext' alias -> accepted on Attempt 1 (0 correction wasted)
  //    - package returns pages with template:'cover'|'timeline'|'bar' and one overlong copy (forces repair)
  //    - repair echoes template, imagePrompt, read-only design & review, and digest:null -> succeeds on Attempt 1!
  const buildStudio = (handler) => {
    const captured = [];
    const fakeCtx = {
      agentDefaultModel: { currentSelection: () => ({ provider: 'workbuddy', model: 'deepseek-v4.1-flash' }) },
      llm: { resolveModelInfo: async () => ({ reasoning: { efforts: [{ id: 'off' }, { id: 'low' }] } }) },
      sessionPersistence: { flush: async () => {} },
      agents: {
        create: async ({ setup }) => {
          let lastReply = '{}';
          const agentMock = {
            model: { select() {} },
            cancel() {},
            followup(msg) {
              const payload = JSON.parse(msg.content[0].text);
              captured.push(payload);
              lastReply = JSON.stringify(handler(payload));
            },
            whenIdle: async () => {},
            session: {
              snapshotEvents: () => [
                { type: 'assistant/message', data: { interrupted: false, message: { content: [{ type: 'text', text: lastReply }] } } },
                { type: 'turn/end', data: { reason: { kind: 'completed' } } },
              ],
            },
          };
          setup({ tools: { restrict() {}, guard() {} }, systemPrompt: { suppressRuntimeContext() {}, section() {} }, on() {} }, agentMock);
          return { agent: agentMock, dispose: async () => {} };
        },
      },
    };
    const domain = memoryDomain();
    const ai = createAIService(fakeCtx, {
      searchNews: async () => ({
        digest: '【实时联网检索结果】\n1. [2026-11-24 · 华尔街见闻] 11月6日收盘186.64美元，11月9日跌至178.67美元，单日蒸发约1930亿美元；11天后复职盘前涨近30%。',
        sources: [{ title: '黄仁勋11天闪电复职', source: '华尔街见闻', publishedAt: '2026-11-24' }],
      }),
    });
    const studio = new StudioService(domain, { credentials: memoryCredentials(), ai });
    return { studio, captured };
  };

  const validBody = {
    title: '黄仁勋只离开了11天，英伟达就露出了底牌',
    titles: ['11天蒸发近两千亿美元：英伟达的关键人风险到底有多贵？'],
    digest: '11月6日186.64美元，11月9日178.67美元，一天蒸发约1930亿美元；11天后复职盘前涨近30%。',
    opening: '11月6日收盘186.64美元，11月9日跌至178.67美元，短短一个交易日市值蒸发约1930亿美元。等到十一天后黄仁勋重新执掌英伟达的消息落地，盘前直接拉涨近30%。这十一天像是一场被资本市场强行按下的压力测试，把这家全球最昂贵芯片巨头藏在财报下面的底牌照得一清二楚。',
    blocks: [
      { sectionId: 'sec1', text: '## 01 十一天巨震背后，市场在给什么定价\n\n如果把这十一天的走势摊开看，你会发现华尔街的恐慌并不是针对某一款显卡的短期出货量，而是针对未来三年算力平台路线图的确定性。过去十年里，英伟达靠软硬件深度耦合把全世界的云巨头绑在了同一套开发框架里，从先进制程排期、封装良率爬坡到数据中心机柜交付，几乎每一个跨年度的大赌注都带着强烈的创始人决断烙印。一旦这位签字拍板的人突然离场，下游客户和上游晶圆厂第一时间要重新评估的不是下季度利润，而是未来两年已经排进去的资本开支会不会出现方向摇摆。' },
      { sectionId: 'sec2', text: '## 02 硬科技巨头的路线图信用，为什么很难瞬间交接\n\n消费品巨头换掉掌门人，渠道还在、配方还在，财报曲线不会在一周内断崖式改写。可先进半导体行业偏偏是时间周期最长的制造业之一，一代架构从立项到大规模量产动辄跨越三年以上。历史已经给过不止一次对照：无论是当年苹果迎回乔布斯，还是台积电请回张忠谋，市场用真金白银买单的从来不是怀旧故事，而是避免在技术代际切换的紧要关口出现决策空窗。对今天的英伟达来说，十一天风波暂时稳住了阵脚，但如何把个人判断力逐步沉淀为组织化的工程决策制度，才是接下来几年真正的硬考题。' },
    ],
    closing: '风波暂告一段落，可资本市场给出的这道溢价题还没有最终答案：当一家硬科技公司大到牵动全球算力供给，它究竟该怎样平滑走出关键人时代？',
    topics: ['黄仁勋', '英伟达', 'AI算力', '关键人风险'],
  };
  const passReview = {
    summary: '紧扣实时新闻与硬科技产业逻辑，行文自然扎实。',
    checks: [
      { criterion: 'audience', status: 'pass', evidence: '这十一天像是一场被资本市场强行按下的压力测试', fix: '' },
      { criterion: 'usefulness', status: 'pass', evidence: '如何把个人判断力逐步沉淀为组织化的工程决策制度', fix: '' },
      { criterion: 'structure', status: 'pass', evidence: '## 01 十一天巨震背后，市场在给什么定价', fix: '' },
      { criterion: 'voice', status: 'pass', evidence: '消费品巨头换掉掌门人，渠道还在、配方还在', fix: '' },
      { criterion: 'claims', status: 'pass', evidence: '11月6日收盘186.64美元，11月9日跌至178.67美元', fix: '' },
      { criterion: 'promise', status: 'pass', evidence: '黄仁勋只离开了11天，英伟达就露出了底牌', fix: '' },
    ],
  };

  // Case A: blocking overlong timeline page -> repair echoes template + imagePrompt + design + review + null digest -> SUCCEEDS!
  const caseA = buildStudio(payload => {
    if (payload.stage === 'plan') {
      assert.equal(payload.outputSchema.properties.sections.minItems, 2);
      assert.equal(payload.outputSchema.properties.sections.maxItems, 2);
      return mkPlan('11月6日186.64美元，11月9日178.67美元，一天蒸发约1930亿美元', 'liveNewsContext');
    }
    if (payload.stage === 'draft') return validBody;
    if (payload.stage === 'package') {
      assert.equal(payload.outputSchema.properties.pages.minItems, 3);
      assert.equal(payload.outputSchema.properties.pages.maxItems, 3);
      return {
        pages: [
          { id: 'p1', heading: '黄仁勋只离开了11天，英伟达就露出了底牌', copy: '11天股价巨震背后的硬科技关键人定价逻辑', template: 'cover', imagePrompt: 'cover prompt orig' },
          { id: 'p2', heading: '十一天风波演进时间线', copy: '11月6日：收盘186.64美元，市场仍维持高预期；'.repeat(10), template: 'timeline', imagePrompt: 'timeline prompt orig' },
          { id: 'p3', heading: '复职前后核心涨跌对比', copy: '复职盘前涨幅：+30%\n离职单日蒸发：-1930亿美元', template: 'bar', imagePrompt: 'bar prompt orig' },
        ],
        design: { template: 'black-gold-editorial-v1', style: '极简财经黑金', palette: ['#101112', '#F4EEDF', '#FFA348'], aspectRatio: '2.35:1', wechatTheme: 'tingfeng-vermilion' },
      };
    }
    if (payload.stage === 'review' || payload.stage === 'recheck') return passReview;
    if (payload.stage === 'repair') {
      // Simulate flash model echoing template, imagePrompt, read-only design/review, and null digest!
      return {
        digest: null,
        design: { template: 'mutated-ignored', style: 'ignored', palette: ['#000000'] },
        review: { summary: 'ignored', issues: [] },
        pages: [
          { id: 'p1', heading: '黄仁勋只离开了11天，英伟达就露出了底牌', copy: '11天股价巨震背后的硬科技关键人定价逻辑', template: 'cover', imagePrompt: 'mutated cover prompt' },
          { id: 'p2', heading: '十一天风波演进时间线', copy: '11月6日：收于186.64美元\n11月9日：跌至178.67美元，单日蒸发1930亿美元\n11月23日：复职消息落地，盘前拉涨近30%', template: 'timeline', imagePrompt: 'mutated timeline prompt' },
          { id: 'p3', heading: '复职前后核心涨跌对比', copy: '复职盘前涨幅：+30%\n离职单日蒸发：-1930亿美元', template: 'bar', imagePrompt: 'mutated bar prompt' },
        ],
      };
    }
    throw new Error(`unexpected stage ${payload.stage}`);
  });
  await caseA.studio.initialize();
  const startedA = await caseA.studio.operate({ action: 'run.start', stage: 'full', platform: 'wechat', brief: '黄仁勋复职英伟达', pageCount: 3 }, { caller: 'ui', userAction: true });
  await caseA.studio.runner.wait(startedA.run.id);
  const doneA = (await caseA.studio.operate({ action: 'run.read', id: startedA.run.id })).run;
  assert.equal(doneA.status, 'completed', `Case A failed: ${JSON.stringify(doneA.error)}`);
  assert.equal(doneA.writing.calls, 6, 'plan + draft + package + review + repair + recheck = 6 calls with 0 wasted retries');
  assert.equal(doneA.writing.revision.applied, true);
  assert.equal(doneA.result.design.template, 'black-gold-editorial-v1', 'read-only design must remain untouched');
  assert.equal(doneA.result.pages[0].imagePrompt, 'cover prompt orig', 'unflagged imagePrompt must be preserved');
  assert.equal(doneA.result.pages[1].template, 'timeline', 'template must be preserved cleanly');

  // Case B: 0 local blocking issues, editorial-only revise, repair fails schema -> gracefully preserves valid passing candidate!
  const caseB = buildStudio(payload => {
    if (payload.stage === 'plan') return mkPlan('11月6日收盘186.64美元，11月9日跌至178.67美元');
    if (payload.stage === 'draft') return validBody;
    if (payload.stage === 'package') {
      return {
        pages: [
          { id: 'p1', heading: '黄仁勋只离开了11天，英伟达就露出了底牌', copy: '11天股价巨震背后的硬科技关键人定价逻辑', template: 'cover', imagePrompt: 'cover prompt' },
          { id: 'p2', heading: '十一天风波演进时间线', copy: '11月6日：收于186.64美元\n11月9日：蒸发1930亿美元\n11月23日：盘前拉涨近30%', template: 'timeline', imagePrompt: 'timeline prompt' },
          { id: 'p3', heading: '核心指标对照', copy: '复职盘前涨幅：+30%\n离职单日蒸发：-1930亿美元', template: 'bar', imagePrompt: 'bar prompt' },
        ],
        design: { template: 'black-gold-editorial-v1', style: '极简财经黑金', palette: ['#101112', '#F4EEDF', '#FFA348'], aspectRatio: '2.35:1', wechatTheme: 'tingfeng-vermilion' },
      };
    }
    if (payload.stage === 'review') {
      return {
        ...passReview,
        checks: passReview.checks.map((c, idx) => idx === 3 ? { ...c, status: 'revise', fix: '结尾语气可以更收一点' } : c),
      };
    }
    if (payload.stage === 'repair') return {}; // Triggers empty-patch invalid-model-output twice
    throw new Error(`unexpected stage ${payload.stage}`);
  });
  await caseB.studio.initialize();
  const startedB = await caseB.studio.operate({ action: 'run.start', stage: 'full', platform: 'wechat', brief: '黄仁勋复职英伟达', pageCount: 3 }, { caller: 'ui', userAction: true });
  await caseB.studio.runner.wait(startedB.run.id);
  const doneB = (await caseB.studio.operate({ action: 'run.read', id: startedB.run.id })).run;
  assert.equal(doneB.status, 'completed', `Case B should preserve valid 19/19 candidate on optional editorial repair quirk: ${JSON.stringify(doneB.error)}`);
  assert.equal(doneB.writing.revision.applied, false);
  assert.ok(doneB.writing.warnings.some(w => w.includes('已保留通过本地校验的原候选稿')));
  const adoptedB = await caseB.studio.operate({ action: 'run.adopt', id: doneB.id });
  assert.ok(adoptedB.note?.body?.includes('1930亿美元'));
});

test('WeChat draft push automatically marks primary and bundled extra articles as uploaded (without downgrading published) and UI labels are clean', async () => {
  const domain = memoryDomain();
  const credentials = memoryCredentials();
  const wechatStub = {
    async pushDraft({ note, extraNotes = [] }) {
      return {
        mediaId: 'draft_auto_uploaded_001',
        appId: 'wx1234567890abcdef',
        pushedAt: '2026-11-24T10:30:00.000Z',
        updatedCount: 1,
        uploadedImages: 2,
        articleCount: 1 + extraNotes.length,
        updated: false,
      };
    },
  };
  const studio = new StudioService(domain, { credentials, wechat: wechatStub });
  await studio.initialize();

  const { note: mainNote } = await studio.operate({ action: 'create', platform: 'wechat', title: '头条深度文章' }, { caller: 'ui', userAction: true });
  const { note: extraNote } = await studio.operate({ action: 'create', platform: 'wechat', title: '次条配文' }, { caller: 'ui', userAction: true });
  const { note: pubNote } = await studio.operate({ action: 'create', platform: 'wechat', title: '已发布文章' }, { caller: 'ui', userAction: true });
  await studio.operate({ action: 'update', id: pubNote.id, revision: pubNote.revision, patch: { status: 'published' } }, { caller: 'ui', userAction: true });

  assert.equal(mainNote.status, 'idea');
  assert.equal(extraNote.status, 'idea');

  const pushed = await studio.operate({
    action: 'wechat.pushDraft',
    noteId: mainNote.id,
    extraNoteIds: [extraNote.id],
  }, { caller: 'ui', userAction: true });

  assert.equal(pushed.note.status, 'uploaded', 'primary article must auto-mark as uploaded');
  assert.equal(pushed.note.wechatDraft.mediaId, 'draft_auto_uploaded_001');
  assert.equal(pushed.extraNotes?.length, 1);
  assert.equal(pushed.extraNotes[0].status, 'uploaded', 'bundled extra article must also auto-mark as uploaded');

  const reloadedExtra = (await studio.operate({ action: 'read', id: extraNote.id })).note;
  assert.equal(reloadedExtra.status, 'uploaded');
  assert.equal(reloadedExtra.wechatDraft.mediaId, 'draft_auto_uploaded_001');

  // Already-published article stays 'published' even if re-synced to draft box
  const repushedPub = await studio.operate({ action: 'wechat.pushDraft', noteId: pubNote.id }, { caller: 'ui', userAction: true });
  assert.equal(repushedPub.note.status, 'published');

  // Clean UI labels: no "弹窗" jargon in prose action buttons, and 'uploaded' exists in both locales
  for (const key of ['openProseModalBtn', 'openProseEditModalBtn', 'openCandidateModalBtn', 'openCandidateDiffBtn', 'candidateProseCardHint']) {
    assert.ok(!dictionaries.zh[key].includes('弹窗'), `${key} should not contain 弹窗: ${dictionaries.zh[key]}`);
  }
  assert.equal(dictionaries.zh.uploaded, '已上传');
  assert.equal(dictionaries.en.uploaded, 'Uploaded');
  assert.deepEqual(parseStudioCommand('/status 已上传')[0], { type: 'set-status', status: 'uploaded' });
});

test('Task panel platform tagging (publicRun) and one-click bulk deleteRuns for failed runs work cleanly', async () => {
  const domain = memoryDomain();
  const credentials = memoryCredentials();
  const aiStub = {
    async generate({ run }) {
      if (run.input.brief?.includes('FAIL')) {
        const err = new Error('Simulated failure');
        err.code = 'model-failed';
        throw err;
      }
      return { topics: [{ id: 't1', title: '测试选题标题', angle: '切入视角具体且清晰', audience: '科技读者', reason: '具备实操参考价值', outline: ['第一部分拆解', '第二部分总结'] }] };
    },
  };
  const studio = new StudioService(domain, { credentials, ai: aiStub });
  await studio.initialize();

  const r1 = await studio.operate({ action: 'run.start', stage: 'topics', platform: 'wechat', brief: 'FAIL 公众号失败任务1' }, { caller: 'ui', userAction: true });
  const r2 = await studio.operate({ action: 'run.start', stage: 'topics', platform: 'wechat', brief: '公众号成功任务' }, { caller: 'ui', userAction: true });
  const r3 = await studio.operate({ action: 'run.start', stage: 'topics', platform: 'xiaohongshu', brief: 'FAIL 小红书失败任务' }, { caller: 'ui', userAction: true });
  await Promise.all([studio.runner.wait(r1.run.id), studio.runner.wait(r2.run.id), studio.runner.wait(r3.run.id)]);

  const stateRes = await studio.operate({ action: 'state' });
  const byId = new Map(stateRes.runs.map(r => [r.id, r]));
  assert.equal(byId.get(r1.run.id)?.platform, 'wechat');
  assert.equal(byId.get(r1.run.id)?.status, 'failed');
  assert.equal(byId.get(r2.run.id)?.platform, 'wechat');
  assert.equal(byId.get(r2.run.id)?.status, 'completed');
  assert.equal(byId.get(r2.run.id)?.hasUnadoptedOutput, true);
  assert.equal(byId.get(r3.run.id)?.platform, 'xiaohongshu');
  assert.equal(byId.get(r3.run.id)?.status, 'failed');

  // Test model.deleteRuns deleting ONLY failed WeChat runs while keeping succeeded WeChat & failed XHS runs
  const model = createStudioModel(({ userAction, ...payload }) => studio.operate(payload, { caller: 'ui', userAction }));
  await model.refresh();
  const failedWechatIds = model.getSnapshot().runs.filter(r => r.platform === 'wechat' && r.status === 'failed').map(r => r.id);
  assert.deepEqual(failedWechatIds, [r1.run.id]);
  const removed = await model.deleteRuns(failedWechatIds);
  assert.equal(removed, 1);
  const remainingIds = model.getSnapshot().runs.map(r => r.id);
  assert.ok(!remainingIds.includes(r1.run.id), 'deleted failed WeChat run must be gone');
  assert.ok(remainingIds.includes(r2.run.id), 'succeeded WeChat run must remain');
  assert.ok(remainingIds.includes(r3.run.id), 'other platform run must remain untouched');
  assert.equal(await model.clearFinishedRuns(), 1);
  assert.deepEqual(model.getSnapshot().runs.map(run => run.id), [r2.run.id]);
  await assert.rejects(studio.operate({ action: 'run.delete', id: r2.run.id }, { caller: 'ui' }), { code: 'unadopted-run-output' });
  await assert.rejects(studio.operate({ action: 'run.delete', id: r2.run.id, discardOutput: true }, { caller: 'tool', userAction: true }), { code: 'unadopted-run-output' });
  assert.equal((await model.deleteRun(r2.run.id, { discardOutput: true })).deleted, true);
  model.dispose();
  await studio.close();
});

test('Checkpoint resume (resumeFromRunId) picks up at exact failed/blocked step without rewriting completed stages', async () => {
  const validPlan = {
    recipeId: 'explainer',
    reader: '历史商业读者',
    situation: '对马邑之谋背后的商人聂壹充满好奇',
    problem: '教科书只给一句话，缺少多方利益算盘拆解',
    promise: '讲透三十万汉军扑空背后的历史细节',
    boundary: '依据史记汉书公开记载解读',
    sources: [],
    sections: [
      { id: 'sec1', heading: '边地商人的豪赌', keyPoint: '聂壹如何说动汉武帝与匈奴', action: '看清双方信息不对称', example: '公元前133年马邑城下的伏击设计', exampleKind: 'hypothetical', sourceIds: [] },
      { id: 'sec2', heading: '一场未打成的仗', keyPoint: '为何三十万汉军扑空却改写八十年格局', action: '理解威慑与战略拐点', example: '雁门尉史泄密导致单于撤军', exampleKind: 'hypothetical', sourceIds: [] },
    ],
  };
  const validBody = {
    title: '三十万汉军扑空的那天，一个商人的名字从史书里消失了',
    titles: ['马邑之谋：一场没打成的仗如何改写汉匈八十年格局'],
    digest: '公元前133年，一个边地商人把匈奴单于骗到马邑城下，三十万汉军却扑了个空。',
    opening: '公元前133年夏天，马邑城外的山谷里埋伏着三十万汉军主力。把匈奴单于一步步引到这口口袋阵里的人，不是将军，也不是谋士，而是一个叫聂壹的边地商人。这场最终没打成的伏击，意外改写了此后八十年的汉匈格局，也在史书里留下了一连串耐人寻味的空白。',
    blocks: [
      { sectionId: 'sec1', text: '## 01 边地商人的豪赌\n\n汉武帝继位之初，长安朝堂上关于和亲还是开战的争论已经持续了数十年。马邑商人聂壹常年往来汉匈边境做互市买卖，对草原部落的贪利心理和边境守军的虚实都摸得一清二楚。他通过大行令王恢递上去的方案极其大胆：由自己出面假称斩杀马邑县令献城投降，把军臣单于和十万骑兵诱入城下，再由三十万汉军合围一举解决边患。对年轻气盛的汉武帝而言，这是一笔以极低代价换取决定性战果的诱人算盘。而站在聂壹自己的角度，这何尝不是一次押上全族性命的惊天筹码——赢了是开疆功臣，输了则连名字都未必能安稳留在边郡册籍之中。' },
      { sectionId: 'sec2', text: '## 02 一场未打成的仗，改写了八十年格局\n\n计划执行得几乎严丝合缝，军臣单于带着十万精骑一路南下，距离马邑城只剩最后百余里。可偏偏就在临门一脚，单于看见沿途满山牛羊却不见放牧之人，心生警觉并攻破一座亭障，从被俘的雁门尉史口中套出了汉军埋伏的全部实情。匈奴骑兵连夜撤回漠北，三十万汉军无功而返，主谋王恢被迫自尽，而设局的边地商人聂壹也从此在正史里彻底失去下文。尽管一箭未发，和亲默契却自此彻底破裂，边境互市随之关闭，大汉朝廷彻底放弃了被动求和的幻想，卫青与霍去病主导的大规模反击时代正式拉开序幕。' },
    ],
    closing: '历史常常记住冲锋陷阵的名将，却很少给撬动齿轮的普通人留下结局。马邑之谋没有决出胜负，却替整个大汉帝国按下了转向开关。',
    topics: ['马邑之谋', '聂壹', '汉武帝', '汉匈战争'],
  };
  const cleanPages = [
    { id: 'p1', heading: '三十万汉军扑空的那天', copy: '边地商人聂壹设局马邑之谋，改写汉匈八十年格局', template: 'cover', imagePrompt: 'ancient Han frontier pass visual' },
    { id: 'p2', heading: '马邑之谋关键节点时间线', copy: '前133年春：聂壹献策获准\n前133年夏：三十万汉军设伏\n临城百里：单于察觉异样连夜北撤', template: 'timeline', imagePrompt: 'historical timeline visual' },
    { id: 'p3', heading: '马邑之谋前后格局对比', copy: '战略路线：被动和亲 vs 主动反击\n边境态势：互市维稳 vs 全面开战', template: 'comparison', imagePrompt: 'strategic comparison visual' },
  ];
  const passReview = {
    summary: '叙事紧凑自然，历史脉络清晰。',
    checks: [
      { criterion: 'audience', status: 'pass', evidence: '公元前133年夏天，马邑城外的山谷里埋伏着三十万汉军主力', fix: '' },
      { criterion: 'usefulness', status: 'pass', evidence: '尽管一箭未发，和亲默契却自此彻底破裂', fix: '' },
      { criterion: 'structure', status: 'pass', evidence: '## 01 边地商人的豪赌', fix: '' },
      { criterion: 'voice', status: 'pass', evidence: '历史常常记住冲锋陷阵的名将，却很少给撬动齿轮的普通人留下结局', fix: '' },
      { criterion: 'claims', status: 'pass', evidence: '马邑商人聂壹常年往来汉匈边境做互市买卖', fix: '' },
      { criterion: 'promise', status: 'pass', evidence: '三十万汉军扑空的那天，一个商人的名字从史书里消失了', fix: '' },
    ],
  };

  let mode = 'block-on-first-run';
  const stageLog = [];
  const fakeCtx = {
    agentDefaultModel: { currentSelection: () => ({ provider: 'workbuddy', model: 'deepseek-v4.1-flash' }) },
    llm: { resolveModelInfo: async () => ({ reasoning: { efforts: [{ id: 'off' }, { id: 'low' }] } }) },
    sessionPersistence: { flush: async () => {} },
    agents: {
      create: async ({ setup }) => {
        let lastReply = '{}';
        const agentMock = {
          model: { select() {} },
          cancel() {},
          followup(msg) {
            const payload = JSON.parse(msg.content[0].text);
            stageLog.push(payload.stage);
            if (payload.stage === 'plan') lastReply = JSON.stringify(validPlan);
            else if (payload.stage === 'draft') {
              if (mode === 'fail-at-draft') throw new Error('boom');
              lastReply = JSON.stringify(validBody);
            } else if (payload.stage === 'package') {
              const badPages = cleanPages.map((p, i) => i === 1 ? { ...p, copy: '超长文案需要压缩'.repeat(30) } : p);
              lastReply = JSON.stringify({
                pages: mode === 'block-on-first-run' ? badPages : cleanPages,
                design: { template: 'black-gold-editorial-v1', style: '极简历史黑金', palette: ['#101112', '#F4EEDF', '#FFA348'], aspectRatio: '2.35:1', wechatTheme: 'tingfeng-vermilion' },
              });
            } else if (payload.stage === 'review' || payload.stage === 'recheck') {
              lastReply = JSON.stringify(passReview);
            } else if (payload.stage === 'repair') {
              if (mode === 'block-on-first-run') {
                // Simulate first run failing in repair (over 180-char page cap) -> run1 fails with candidate preserved
                lastReply = JSON.stringify({ pages: [{ id: 'p2', heading: '马邑之谋关键节点', copy: '仍未达标'.repeat(60), template: 'timeline' }] });
              } else {
                // Resumed run cleanly repairs ONLY the blocking page!
                lastReply = JSON.stringify({ pages: [{ id: 'p2', copy: cleanPages[1].copy, template: 'timeline' }] });
              }
            }
          },
          whenIdle: async () => {},
          session: {
            snapshotEvents: () => [
              { type: 'assistant/message', data: { interrupted: false, message: { content: [{ type: 'text', text: lastReply }] } } },
              { type: 'turn/end', data: { reason: { kind: 'completed' } } },
            ],
          },
        };
        setup({ tools: { restrict() {}, guard() {} }, systemPrompt: { suppressRuntimeContext() {}, section() {} }, on() {} }, agentMock);
        return { agent: agentMock, dispose: async () => {} };
      },
    },
  };

  const domain = memoryDomain();
  const studio = new StudioService(domain, { credentials: memoryCredentials(), ai: createAIService(fakeCtx) });
  await studio.initialize();

  // First run fails at repair -> blocked with 1 local issue while keeping the completed essay
  const run1Start = await studio.operate({ action: 'run.start', stage: 'full', platform: 'wechat', brief: '写马邑之谋聂壹', pageCount: 3 }, { caller: 'ui', userAction: true });
  await studio.runner.wait(run1Start.run.id);
  const run1 = (await studio.operate({ action: 'run.read', id: run1Start.run.id })).run;
  assert.equal(run1.status, 'failed');
  assert.ok(run1.result?.body?.includes('公元前133年'));
  assert.equal(resolveResumeStep(run1), 'repair', 'blocked run with packaged candidate must resume directly at repair');

  // Resume from checkpoint -> MUST skip plan, draft, package, and review! Only runs repair + recheck (2 calls)!
  stageLog.length = 0;
  mode = 'resume-succeed';
  const run2Start = await studio.operate({ action: 'run.start', stage: 'full', resumeFromRunId: run1.id }, { caller: 'ui', userAction: true });
  await studio.runner.wait(run2Start.run.id);
  const run2 = (await studio.operate({ action: 'run.read', id: run2Start.run.id })).run;
  assert.equal(run2.status, 'completed', `resumed run failed: ${JSON.stringify(run2.error)}`);
  assert.deepEqual(stageLog, ['repair', 'recheck'], `expected only repair + recheck, got ${JSON.stringify(stageLog)}`);
  assert.equal(run2.writing.calls, 2);
  assert.ok(run2.result.body.includes('公元前133年'), 'preserved original completed prose');
  assert.equal(run2.result.pages[1].copy, cleanPages[1].copy);
  const adopted = await studio.operate({ action: 'run.adopt', id: run2.id });
  assert.ok(adopted.note?.body?.includes('马邑'));

  // 2. Stale-host fallback: if an older cached backend rejects resumeFromRunId with "Unrecognized key",
  //    model.start automatically preserves the candidate on a blank draft note and continues via 1-call revise!
  const calls = [];
  const staleModel = createStudioModel(async payload => {
    calls.push(payload);
    if (payload.action === 'state') return { notes: [], accounts: [], runs: [run1], settings: DEFAULT_SETTINGS };
    if (payload.action === 'run.read') return { run: run1 };
    if (payload.action === 'run.start' && payload.resumeFromRunId) {
      const err = new Error('request: Unrecognized key: "resumeFromRunId"');
      err.code = 'invalid-input';
      throw err;
    }
    if (payload.action === 'create') return { note: { id: 'fallback-note', platform: 'wechat', title: payload.title || '', idea: '', body: '', topics: [], pages: [], status: 'writing', revision: 1, createdAt: '2026-11-24T10:00:00.000Z', updatedAt: '2026-11-24T10:00:00.000Z' } };
    if (payload.action === 'update') return { note: { id: 'fallback-note', platform: 'wechat', ...payload.patch, status: 'writing', revision: 2, createdAt: '2026-11-24T10:00:00.000Z', updatedAt: '2026-11-24T10:00:00.000Z' } };
    if (payload.action === 'run.start' && payload.stage === 'revise') {
      return { run: { id: 'fallback-revise-run', noteId: payload.noteId, stage: 'revise', status: 'queued', progress: 0, message: 'Queued', input: payload, createdAt: '2026-11-24T10:00:00.000Z', updatedAt: '2026-11-24T10:00:00.000Z' } };
    }
    return {};
  });
  await staleModel.refresh();
  const revived = await staleModel.start({ stage: 'full', resumeFromRunId: run1.id });
  assert.equal(revived?.id, 'fallback-revise-run', 'stale host must seamlessly fall back to 1-call revise');
  assert.equal(staleModel.getSnapshot().error, null, 'fallback must clear error');
  assert.ok(calls.some(c => c.action === 'update' && c.patch?.body?.includes('公元前133年')), 'must preserve original completed prose');
  staleModel.dispose();

  // 3. WeChat 2500-char target tolerance comfortably accepts a crisp 2028-char essay (min = 1800, not 2050)
  const wc2500 = requestedBodyLength({ input: { platform: 'wechat', instruction: '写一篇约 2500 字的深度公众号文章' } });
  assert.equal(wc2500.target, 2500);
  assert.equal(wc2500.min, 1800);
  assert.ok(2028 >= wc2500.min && 2028 <= wc2500.max);

  await studio.close();
});

test('v4.1 New 16:9 HD chart engines (donut, flow, quote) + WeChat light theme palette syncing', async () => {
  assert.ok(nativeLayouts.includes('donut') && nativeLayouts.includes('flow') && nativeLayouts.includes('quote'));

  const donut = parseDonutSeries('数据中心：78%\n游戏业务：12%\n专业可视化：6%\n汽车及其他：4%');
  assert.equal(donut?.items.length, 4);
  assert.equal(donut?.top.label, '数据中心');
  assert.equal(donut?.top.pctLabel, '78%');

  const flowInline = parseFlowSteps('财报超预期 → 空头回补 → 机构加仓 → 估值重估');
  assert.equal(flowInline?.nodes.length, 4);
  assert.equal(flowInline?.nodes[0].title, '财报超预期');
  assert.equal(flowInline?.nodes[3].title, '估值重估');

  const quote = parseQuoteCard('“决定一家算力公司上限的，从来不是某一张卡的峰值参数，而是整套软件生态的迁移成本。”\n—— 某北美云厂商基础设施负责人\n解读：生态锁定才是毛利率护城河。');
  assert.ok(quote?.quote.includes('整套软件生态'));
  assert.equal(quote?.attribution, '某北美云厂商基础设施负责人');
  assert.ok(quote?.takeaway.includes('生态锁定'));

  // WeChat light theme auto-syncs inline figure palettes while preserving explicit custom palettes
  const tingfengNote = {
    id: 'wc-v41-charts',
    platform: 'wechat',
    title: '算力龙头护城河拆解',
    design: { template: EDITORIAL_TEMPLATE, style: '黑金信息图', palette: ['#101112', '#F4EEDF', '#FFA348'], aspectRatio: '2.35:1', wechatTheme: 'tingfeng-vermilion' },
    pages: [
      { id: 'c1', template: 'cover', heading: '算力龙头护城河拆解', copy: '四组结构图看懂底层逻辑' },
      { id: 'p2', template: 'donut', heading: '营收结构占比分布', copy: '数据中心：78%\n游戏业务：12%\n专业可视化：6%\n汽车及其他：4%' },
      { id: 'p3', template: 'flow', heading: '情绪反转到估值重估链路', copy: '财报超预期：指引抬升\n空头回补：被动买盘涌入\n长线加仓：资金重新定价' },
      { id: 'p4', template: 'quote', heading: '产业链一线核心证言', copy: '决定算力公司上限的，是整套软件生态的迁移成本。\n—— 北美云厂商负责人\n解读：软件栈锁定支撑高毛利。' },
    ],
  };
  const syncedPal = resolveWeChatFigurePalette(tingfengNote, 1);
  assert.equal(syncedPal.dark, false);
  assert.equal(syncedPal.bg, '#FAF7F2');
  assert.equal(syncedPal.accent, '#A83B2D');
  const coverPal = resolveWeChatFigurePalette(tingfengNote, 0);
  assert.equal(coverPal.dark, true, 'cover retains user visual style');
  const customNote = { ...tingfengNote, design: { ...tingfengNote.design, palette: ['#123456', '#FFFFFF', '#00FFAA'] } };
  assert.equal(resolveWeChatFigurePalette(customNote, 1).bg, '#123456', 'explicit custom palette must never be overridden');

  for (let i = 1; i <= 3; i++) {
    const png = await renderEditorialPage(tingfengNote, tingfengNote.pages[i]);
    assert.ok(Buffer.isBuffer(png) && png.length > 5000);
    const w = png.readUInt32BE(16);
    const h = png.readUInt32BE(20);
    assert.equal(w, 1656);
    assert.equal(h, 932);
  }
});

test('v4.1 autoPlaceWeChatFigures binds figures to matching chapters & renders paste-safe inline preview cards', () => {
  const body = [
    '开篇先看今年算力行业的真实变化。',
    '',
    '## 一、营收结构高度集中于数据中心',
    '从最新季度披露来看，数据中心贡献了近八成收入，游戏与汽车板块占比继续缩小。',
    '',
    '## 二、市场估值重估的因果传导机制',
    '当财报指引超预期后，空头回补与长线资金加仓形成共振，推动整体估值重估。',
    '',
    '## 三、产业链一线如何看待软件栈护城河',
    '多位北美云厂商负责人提到，软件生态迁移成本决定了算力巨头的真正壁垒。',
  ].join('\n');
  const pages = [
    { id: 'c1', template: 'cover', heading: '算力龙头深度拆解', copy: '三大图表看懂核心壁垒' },
    { id: 'p2', template: 'donut', heading: '营收结构占比分布', copy: '数据中心：78%\n游戏业务：12%\n其他：10%' },
    { id: 'p3', template: 'flow', heading: '估值重估的因果传导机制', copy: '指引超预期 → 空头回补 → 长线加仓 → 估值重估' },
    { id: 'p4', template: 'quote', heading: '北美云厂商软件栈证言', copy: '软件生态迁移成本决定上限。\n—— 北美云厂商负责人' },
  ];

  const placed = autoPlaceWeChatFigures(body, pages);
  assert.ok(placed.includes('![营收结构占比分布](slide:2)'));
  assert.ok(placed.includes('![估值重估的因果传导机制](slide:3)'));
  assert.ok(placed.includes('![北美云厂商软件栈证言](slide:4)'));
  assert.ok(placed.indexOf('## 一、营收结构') < placed.indexOf('slide:2') && placed.indexOf('slide:2') < placed.indexOf('## 二、市场估值'));
  assert.ok(placed.indexOf('## 二、市场估值') < placed.indexOf('slide:3') && placed.indexOf('slide:3') < placed.indexOf('## 三、产业链一线'));
  assert.equal(autoPlaceWeChatFigures(placed, pages), placed, 'autoPlaceWeChatFigures must be idempotent');

  const html = renderWeChatArticleHtml({ platform: 'wechat', title: '算力龙头深度拆解', body: placed, pages, design: { wechatTheme: 'tingfeng-vermilion' } });
  const check = validateWeChatHtmlFragment(html);
  assert.equal(check.passed, true, `rich inline preview cards must stay 100% WeChat paste-safe: ${JSON.stringify(check.errors)}`);
  assert.equal(check.errors.length, 0);
  assert.ok(html.includes('占比环形图') && html.includes('因果流程图') && html.includes('证言金句卡'));
  assert.ok(html.includes('数据中心') && html.includes('78%'));
});

test('v4.1 WeChat draft contentHash detects unsynced local edits & capabilities handshake exposes v4.1 flags', async () => {
  const domain = memoryDomain();
  const fakeWechat = {
    async hasSecret() { return true; },
    async pushDraft() {
      return { mediaId: 'draft_sync_001', appId: 'wx_sync', pushedAt: '2026-11-24T12:00:00.000Z', updatedCount: 1, uploadedImages: 1 };
    },
  };
  const studio = new StudioService(domain, { wechat: fakeWechat });
  await studio.initialize();
  const settingsRes = await studio.operate({ action: 'settings.read' });
  assert.equal(settingsRes.settings.capabilities.wechat, true);
  assert.equal(settingsRes.settings.capabilities.resume, true);
  assert.equal(settingsRes.settings.capabilities.uploadedStatus, true);
  assert.equal(settingsRes.settings.capabilities.chartsV2, true);

  const created = await studio.operate({ action: 'create', platform: 'wechat', title: '同步检测文章' });
  await studio.operate({
    action: 'update', id: created.note.id, revision: created.note.revision,
    patch: { body: '这是一篇用于测试草稿同步哈希检测的完整公众号文章正文。'.repeat(10) },
  });
  const pushed = await studio.operate({ action: 'wechat.pushDraft', noteId: created.note.id }, { caller: 'ui', userAction: true });
  assert.ok(pushed.note.wechatDraft.contentHash?.startsWith('wc1-'));
  assert.equal(isWeChatDraftOutOfSync(pushed.note), false, 'freshly pushed draft must be in sync');

  const edited = await studio.operate({
    action: 'update', id: pushed.note.id, revision: pushed.note.revision,
    patch: { body: pushed.note.body + '\n\n新增的一段本地修订内容。' },
  });
  assert.equal(isWeChatDraftOutOfSync(edited.note), true, 'editing body after push must flag draft out-of-sync');
  assert.notEqual(wechatDraftContentHash(edited.note), pushed.note.wechatDraft.contentHash);

  const repushed = await studio.operate({ action: 'wechat.pushDraft', noteId: edited.note.id, updateExisting: true }, { caller: 'ui', userAction: true });
  assert.equal(isWeChatDraftOutOfSync(repushed.note), false, 're-pushing must clear out-of-sync flag');
  await studio.close();
});

test('v4.1 One-click adoptAndPrepareImages streamlines paid AI images (preserving confirm gate) and auto-adopts local compose', async () => {
  const baseNote = {
    id: '11111111-1111-4111-8111-111111111111',
    platform: 'wechat',
    title: '算力周期复盘',
    idea: '算力周期',
    body: '完整正文内容。',
    topics: ['算力'],
    pages: [
      { id: 'p1', template: 'cover', heading: '算力周期复盘', copy: '看懂资本开支拐点' },
      { id: 'p2', template: 'bar', heading: '资本开支对比', copy: '厂商A：420亿\n厂商B：310亿' },
    ],
    design: { template: EDITORIAL_TEMPLATE, style: '黑金信息图', palette: ['#101112', '#F4EEDF', '#FFA348'], aspectRatio: '2.35:1', wechatTheme: 'obsidian-editorial' },
    status: 'writing',
    revision: 1,
    createdAt: '2026-11-24T10:00:00.000Z',
    updatedAt: '2026-11-24T10:00:00.000Z',
  };
  const textRun = {
    id: '22222222-2222-4222-8222-222222222222',
    noteId: baseNote.id,
    stage: 'full',
    status: 'completed',
    progress: 100,
    message: 'Done',
    baseRevision: 1,
    result: { title: baseNote.title, body: baseNote.body, pages: baseNote.pages, design: baseNote.design },
    createdAt: '2026-11-24T10:00:00.000Z',
    updatedAt: '2026-11-24T10:00:00.000Z',
  };
  const aiCalls = [];
  let noteState = structuredClone(baseNote);
  const aiModel = createStudioModel(async payload => {
    aiCalls.push(payload);
    if (payload.action === 'state') {
      return {
        notes: [noteState],
        accounts: [],
        runs: [textRun],
        settings: { ...DEFAULT_SETTINGS, image: { baseUrl: 'https://api.example.invalid/v1', model: 'gpt-image-1', size: '1536x1024', quality: 'high', hasKey: true } },
      };
    }
    if (payload.action === 'read') return { note: noteState, versions: [] };
    if (payload.action === 'run.adopt' && payload.id === textRun.id) {
      noteState = { ...noteState, revision: noteState.revision + 1 };
      return { note: noteState };
    }
    if (payload.action === 'update') {
      noteState = { ...noteState, ...payload.patch, revision: noteState.revision + 1 };
      return { note: noteState };
    }
    if (payload.action === 'run.start' && payload.stage === 'images') {
      return { run: { id: '33333333-3333-4333-8333-333333333333', noteId: payload.noteId, stage: 'images', status: 'awaiting-confirm', progress: 0, message: 'Awaiting confirm', createdAt: '2026-11-24T10:01:00.000Z', updatedAt: '2026-11-24T10:01:00.000Z' } };
    }
    if (payload.action === 'run.start' && payload.stage === 'compose') {
      return { run: { id: '44444444-4444-4444-8444-444444444444', noteId: payload.noteId, stage: 'compose', status: 'completed', progress: 100, message: 'Composed', baseRevision: noteState.revision, result: { pages: noteState.pages.map(p => ({ ...p, assetId: '55555555-5555-4555-8555-555555555555' })) }, createdAt: '2026-11-24T10:02:00.000Z', updatedAt: '2026-11-24T10:02:00.000Z' } };
    }
    if (payload.action === 'run.adopt' && payload.id === '44444444-4444-4444-8444-444444444444') {
      noteState = { ...noteState, pages: noteState.pages.map(p => ({ ...p, assetId: '55555555-5555-4555-8555-555555555555' })), revision: noteState.revision + 1 };
      return { note: noteState };
    }
    return {};
  });
  await aiModel.refresh();
  await aiModel.select(baseNote.id);
  const aiRes = await aiModel.adoptAndPrepareImages(textRun.id, { mode: 'ai' });
  assert.equal(aiRes.mode, 'ai');
  assert.equal(aiRes.run.status, 'awaiting-confirm', 'AI flow must land on explicit paid confirmation without bypassing confirm');
  assert.equal(noteState.design.template, NATIVE_TEMPLATE, 'switches cleanly to native AI full-page mode when page copy fits limits');
  assert.ok(!aiCalls.some(c => c.action === 'images.confirm'), 'never auto-confirms paid requests');

  // Local mode switches back to editorial, runs compose, and auto-adopts finished local PNGs
  const localRes = await aiModel.adoptAndPrepareImages(textRun.id, { mode: 'local' });
  assert.equal(localRes.mode, 'local');
  assert.ok(localRes.adopted.pages.every(p => p.assetId), 'local compose PNGs are auto-adopted onto the note');
  aiModel.dispose();
});

test('v4.1 fetchTopicLiveNews enriches short snippets with deep full-text paragraphs while safely skipping blocked pages', async () => {
  const mockFetch = async url => {
    const s = String(url);
    if (s.includes('api.thepaper.cn')) {
      return {
        ok: true,
        status: 200,
        text: async () => JSON.stringify({
          data: {
            list: [
              { contId: '998877', name: '算力芯片迎来新架构突破', summary: '最新公开消息。', pubTimeNew: '2026-11-24' },
              { contId: '998878', name: '防爬拦截测试文章', summary: '简短摘要。', pubTimeNew: '2026-11-24' },
            ],
          },
        }),
      };
    }
    if (s.includes('newsDetail_forward_998877')) {
      return {
        ok: true,
        status: 200,
        text: async () => `<!doctype html><html><head><title>算力芯片迎来新架构突破</title></head><body><article><p>2026年11月24日，新一代推理芯片正式公布实测数据，集群互联带宽较上一代提升2.4倍，单瓦特推理吞吐显著提高。</p><p>产业链分析师指出，这一架构变化直接压缩了云厂商的推理单价，加速多模态模型在企业内部的规模化部署。</p></article></body></html>`,
      };
    }
    if (s.includes('newsDetail_forward_998878')) {
      return { ok: true, status: 200, text: async () => '<html><body>Please verify you are human - captcha required</body></html>' };
    }
    return { ok: false, status: 404, text: async () => '' };
  };

  const live = await fetchTopicLiveNews('算力芯片新架构突破', { fetchImpl: mockFetch, now: new Date('2026-11-24T12:00:00Z') });
  assert.equal(live.snippets.length, 2);
  const enriched = live.snippets.find(it => it.title.includes('新架构突破'));
  assert.ok(enriched.snippet.includes('提升2.4倍'), `expected deep full-text enrichment, got: ${enriched.snippet}`);
  assert.ok(live.digest.includes('提升2.4倍'));
  const blocked = live.snippets.find(it => it.title.includes('防爬拦截'));
  assert.equal(blocked.snippet, '简短摘要。', 'CAPTCHA-gated pages must degrade gracefully to original snippet without throwing');
});

test('v4.2 Infinite Xiaohongshu Inspiration Center: 1->8 matrix, anti-repeat AI prompts, hotspot brief, note multiplication, runway & calendar slots', () => {
  const account = {
    id: 'acc-xhs-1',
    name: '独居效率研究所',
    platform: 'xiaohongshu',
    field: 'AI 效率与独居生活',
    audience: '每天下班只有 1 小时的年轻上班族',
    voice: '真诚克制、少废话',
    pillars: ['AI 提效工作流', '租房小空间改造', '消费避坑对比'],
  };
  const notes = [
    {
      id: 'n-win',
      platform: 'xiaohongshu',
      accountId: account.id,
      title: '普通人删掉 90% AI 工具，只留这 4 款',
      status: 'published',
      updatedAt: '2026-11-23T10:00:00Z',
      scheduledAt: '2026-11-26',
      metrics: { views: 8200, ctr: 10.5, likes: 310, saves: 520, memo: '读者评论区都在问飞书妙记怎么配模板' },
    },
    {
      id: 'n-lowctr',
      platform: 'xiaohongshu',
      accountId: account.id,
      title: '出租屋书桌整理与灯光布置思路',
      status: 'published',
      updatedAt: '2026-11-22T10:00:00Z',
      metrics: { views: 1200, ctr: 3.1, likes: 40, saves: 68 },
    },
  ];

  // 1. 1 -> 8 Viral Matrix spans all 4 funnels with distinct titles & outlines
  const matrix = explodeTopicToMatrix('租房小厨房收纳', { account });
  assert.equal(matrix.length, 8);
  const funnelsCovered = new Set(matrix.map(it => it.funnel));
  assert.deepEqual([...funnelsCovered].sort(), ['save', 'search', 'traffic', 'trust']);
  assert.equal(new Set(matrix.map(it => it.title)).size, 8);
  assert.ok(matrix.every(it => it.outline.length >= 3 && it.brief.includes('租房小厨房收纳')));

  // 2. Anti-repeat similarity detector catches overlapping notes & ignores unrelated ones
  const dup = findSimilarPublishedNote('普通人删掉 90% AI 工具只留 4 款够用', notes);
  assert.equal(dup?.noteId, 'n-win');
  assert.equal(findSimilarPublishedNote('极简周末备餐 5 顿不重样', notes), null);

  // 3. Runway metrics & starving pillar detection
  const queuedIdeas = [
    normalizeIdeaBankItem({ title: 'AI 写周报 3 步懒人 SOP', pillar: 'AI 提效工作流', funnel: 'save', status: 'queued' }),
    normalizeIdeaBankItem({ title: 'DeepSeek vs Kimi 读长文档怎么选', pillar: 'AI 提效工作流', funnel: 'search', status: 'queued' }),
    normalizeIdeaBankItem({ title: '为什么你的提示词越长越像套话', pillar: 'AI 提效工作流', funnel: 'traffic', status: 'queued' }),
  ];
  const metrics = computeIdeaBankMetrics(queuedIdeas, notes, account, { weeklyCadence: 3 });
  assert.equal(metrics.queuedCount, 3);
  assert.equal(metrics.runwayWeeks, 1);
  assert.equal(metrics.funnelBalance.save, 1);
  assert.equal(metrics.funnelBalance.search, 1);
  assert.equal(metrics.funnelBalance.traffic, 1);
  assert.ok(metrics.starvingPillars.includes('租房小空间改造'));
  assert.ok(metrics.starvingPillars.includes('消费避坑对比'));

  // 4. Infinite AI topic prompt carries account pillars, winning memory & anti-repeat blacklist
  const prompt1 = buildInfiniteXhsTopicPrompt({ account, notes, ideaBank: queuedIdeas, batchIndex: 1 });
  const prompt2 = buildInfiniteXhsTopicPrompt({ account, notes, ideaBank: queuedIdeas, batchIndex: 2 });
  assert.ok(prompt1.brief.includes('AI 提效工作流'));
  assert.ok(prompt2.brief.includes('租房小空间改造'), 'auto-rotates across account pillars across batches');
  assert.ok(prompt1.materials.includes('严格防重黑名单'));
  assert.ok(prompt1.materials.includes('普通人删掉 90% AI 工具，只留这 4 款'));
  assert.ok(prompt1.materials.includes('AI 写周报 3 步懒人 SOP'));
  assert.ok(prompt1.materials.includes('实盘高表现作品记忆'));

  // 5. Xiaohongshu live hotspot brief builder
  assert.equal(XHS_HOTSPOT_ANGLES.length, 4);
  const hotBuilt = buildXhsFromHotspotsBrief(
    [{ id: 'h1', source: 'xiaohongshu', sourceLabel: '小红书热议', title: '打工人下班 1 小时副业实录', heat: '280万' }],
    { angle: 'xhs-action', account, contextSnippets: [{ source: '澎湃新闻', publishedAt: '2026-11-24', title: '轻副业趋势报告', snippet: '调研显示超四成职场人关注下班轻副业。' }] },
  );
  assert.ok(hotBuilt.brief.includes('打工人下班 1 小时副业实录'));
  assert.ok(hotBuilt.materials.includes('轻副业趋势报告'));
  assert.equal(hotBuilt.recipe, 'checklist');

  // 6. Existing note multiplication prioritizes winners & low-CTR remakes, producing 3 derivatives each
  const mult = buildNoteMultiplicationIdeas(notes, { platform: 'xiaohongshu' });
  assert.equal(mult.length, 2);
  assert.equal(mult[0].note.id, 'n-win');
  assert.equal(mult[0].isWinner, true);
  assert.equal(mult[1].isLowCtr, true);
  assert.equal(mult[0].derivatives.length, 3);
  assert.ok(mult[0].derivatives.some(d => d.angle.includes('续篇')));
  assert.ok(mult[0].derivatives.some(d => d.angle.includes('避坑')));

  // 7. Weekly calendar slot planner skips already-occupied dates
  const slots = planWeeklySlots(queuedIdeas, { cadenceDays: 2, startDate: new Date(2026, 10, 25), existingDates: ['2026-11-26'] });
  assert.equal(slots.length, 3);
  assert.equal(slots[0].scheduledAt, '2026-11-27', 'skips occupied 2026-11-26 cleanly');
  assert.equal(slots[1].scheduledAt, '2026-11-29');
  assert.equal(slots[2].scheduledAt, '2026-12-01');

  // 8. Topic card converter & /goto inspire command
  const converted = topicCardToIdeaItem({ title: '人体工学椅 4 维对比', angle: '真实取舍对比', audience: '久坐党', outline: ['结论', '对比表', '避坑'] });
  assert.equal(converted.funnel, 'search');
  assert.equal(converted.recipe, 'comparison');
  assert.deepEqual(parseStudioCommand('/goto 灵感'), [{ type: 'goto', tab: 'inspire' }]);
  assert.equal(XHS_CONTENT_FUNNELS.length, 4);
});

test('curated theme collection: 16 visual styles, 10 WeChat reading themes with synced figure palettes, and 5 workspace atmospheres', async () => {
  // 1. All 16 visual styles have unique primary background hexes and complete ZH/EN locale metadata
  assert.equal(VISUAL_STYLES.length, 16);
  const bgSet = new Set(VISUAL_STYLES.map(s => s.palette[0].toUpperCase()));
  assert.equal(bgSet.size, 16, 'every visual style must have a distinct primary background color');
  const newVisualIds = ['monocle-olive', 'kyoto-washi', 'ft-salmon', 'ivory-champagne', 'slate-bauhaus', 'plum-noir'];
  for (const id of newVisualIds) {
    assert.ok(VISUAL_STYLES.some(s => s.id === id), `missing visual style ${id}`);
    for (const prefix of ['style_', 'styleTag_', 'styleDesc_']) {
      assert.ok(dictionaries.zh[prefix + id], `missing zh.${prefix + id}`);
      assert.ok(dictionaries.en[prefix + id], `missing en.${prefix + id}`);
    }
  }

  // 2. All 4 new WeChat reading themes validate cleanly and auto-sync figure palettes for 16:9 landscape charts
  assert.equal(WECHAT_THEMES.length, 14);
  const newWeChatIds = ['ft-newsprint', 'monocle-pine', 'kyoto-indigo', 'champagne-luxe'];
  const sampleNote = {
    platform: 'wechat',
    title: '质感主题排版与图表联动测试',
    digest: '验证新主题的内联样式安全与文内图配色同步。',
    author: '专栏主理人',
    body: '## 01 核心结构拆解\n\n正文支持**强调**与==高亮==。\n\n> 克制的留白比堆砌装饰更耐读。\n\n![趋势数据图](slide:2)',
    pages: [
      { id: 'cover', heading: '质感主题排版', copy: '四套新阅读主题联动测试', template: 'cover' },
      { id: 'p2', heading: '内容复用率季度走势', copy: 'Q1：38%\nQ2：54%\nQ3：71%\nQ4：86%', template: 'trend' },
    ],
  };
  for (const themeId of newWeChatIds) {
    assert.ok(WECHAT_THEMES.some(t => t.id === themeId), `missing WeChat theme ${themeId}`);
    assert.ok(dictionaries.zh['wcTheme_' + themeId], `missing zh.wcTheme_${themeId}`);
    assert.ok(dictionaries.en['wcTheme_' + themeId], `missing en.wcTheme_${themeId}`);

    const html = renderWeChatArticleHtml(sampleNote, {
      themeId,
      imageUrls: { p2: 'https://example.com/chart.png' },
      includeTitleHeader: false,
      includeDigestBox: false,
    });
    const check = validateWeChatHtmlFragment(html);
    assert.equal(check.passed, true, `WeChat theme ${themeId} failed validation: ${JSON.stringify(check.errors)}`);

    const synced = resolveWeChatFigurePalette({ platform: 'wechat', design: { wechatTheme: themeId } }, 1);
    assert.equal(synced.syncedTheme, themeId, `resolveWeChatFigurePalette did not sync ${themeId}`);
    assert.equal(synced.dark, false, `${themeId} should sync to a bright reading-matched figure palette`);
    assert.ok(synced.bg && synced.ink && synced.accent, `resolveWeChatFigurePalette missing colors for ${themeId}`);

    const chartNote = {
      ...sampleNote,
      design: { ...applyVisualStyle(null, 'obsidian-gold'), aspectRatio: '2.35:1', wechatTheme: themeId },
    };
    const png = await renderEditorialPage(chartNote, chartNote.pages[1], 1, 2);
    assert.ok(Buffer.isBuffer(png) && png.length > 15_000, `${themeId} landscape chart PNG too small`);
    assert.equal(png.readUInt32BE(16), 1656);
    assert.equal(png.readUInt32BE(20), 932);
  }

  // 3. All 5 workspace atmospheres have complete ZH/EN locale labels, descriptions & switch toasts
  for (const cap of ['Scifi', 'Editorial', 'Porcelain', 'Atelier', 'Monochrome']) {
    for (const key of ['atmosphere' + cap, 'atmosphere' + cap + 'Desc', 'toastAtmosphere' + cap]) {
      assert.ok(dictionaries.zh[key], `missing zh.${key}`);
      assert.ok(dictionaries.en[key], `missing en.${key}`);
    }
  }
});

test('v4.3 Pillar 1: Photo-Editorial 5-mode compositor (device-frame phone/macOS, split, annotate, compare) & dual-slot upload security', async () => {
  assert.deepEqual(PHOTO_STYLES, ['showcase', 'device-frame', 'split', 'annotate', 'compare']);
  const makeTestPng = async (w, h, fill) => {
    const cv = createCanvas(w, h);
    const ctx = cv.getContext('2d');
    ctx.fillStyle = fill;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(24, 24, w - 48, 48);
    return Buffer.from(await cv.encode('png'));
  };
  const phoneShot = await makeTestPng(420, 820, '#1D4ED8');
  const desktopShot = await makeTestPng(960, 560, '#0F172A');
  const afterShot = await makeTestPng(420, 820, '#16A34A');

  // Render all 5 Photo-Editorial modes in 3:4 Xiaohongshu portrait (1242x1656)
  for (const photoStyle of PHOTO_STYLES) {
    const note = {
      platform: 'xiaohongshu',
      title: '实拍截图混排实测',
      design: applyVisualStyle(null, 'monocle-olive'),
      pages: [{
        id: 'p1',
        heading: `模式测试：${photoStyle}`,
        copy: '要点一：真实截图提升信任感\n要点二：高定排版突出重点区域\n要点三：手机端一眼读懂结论',
        photoStyle,
        photoCallout: { x: 0.12, y: 0.15, w: 0.65, h: 0.32, label: '核心开关在这里' },
        photoLabels: ['改造前 BEFORE', '改造后 AFTER'],
      }],
    };
    const png = await renderEditorialPage(note, note.pages[0], {
      mediaBytes: photoStyle === 'device-frame' ? desktopShot : phoneShot,
      mediaBytesB: photoStyle === 'compare' ? afterShot : null,
      brandMark: '@效率实测室',
    });
    assert.ok(Buffer.isBuffer(png) && png.length > 15_000, `portrait ${photoStyle} produced tiny buffer`);
    assert.equal(png.readUInt32BE(16), 1242);
    assert.equal(png.readUInt32BE(20), 1656);
  }
  // Also verify Phone bezel auto-detect for tall screenshot + 16:9 WeChat landscape dual-compare
  const wcNote = {
    platform: 'wechat',
    title: '横版双图前后对比实测',
    design: { ...applyVisualStyle(null, 'ft-salmon'), aspectRatio: '2.35:1', wechatTheme: 'ft-newsprint' },
    pages: [
      { id: 'c', heading: '封面', copy: '副标题', template: 'cover' },
      { id: 'p2', heading: '改造前后桌面对比', copy: '效率提升明显', photoStyle: 'compare', photoLabels: ['旧版', '新版'] },
    ],
  };
  const wcPng = await renderEditorialPage(wcNote, wcNote.pages[1], { mediaBytes: desktopShot, mediaBytesB: afterShot });
  assert.equal(wcPng.readUInt32BE(16), 1656);
  assert.equal(wcPng.readUInt32BE(20), 932);

  // Backend dual-slot upload security: forged mediaAssetIdB is stripped, secondary upload binds cleanly, remove clears slot B only
  const domain = memoryDomain();
  let service;
  const media = createMediaService({ credentials: memoryCredentials() }, {
    saveAsset: asset => service.saveAsset(asset),
    getAsset: id => service.getAsset(id),
  });
  service = new StudioService(domain, { media });
  await service.initialize();
  const created = await service.operate({ action: 'create', platform: 'wechat', title: '主题与双图校验' }, { caller: 'ui', userAction: true });
  // Also verifies all 10 WeChat themes (including ft-newsprint) save cleanly in StudioService!
  const withPage = await service.operate({
    action: 'update', id: created.note.id, revision: created.note.revision,
    patch: {
      design: { ...created.note.design, wechatTheme: 'ft-newsprint' },
      pages: [{ id: 'p1', heading: '双图测试', copy: '前后对比', mediaAssetIdB: '99999999-9999-4999-8999-999999999999', photoStyle: 'compare', photoCallout: { x: 0.1, y: 0.2, w: 0.5, h: 0.3, label: '重点' } }],
    },
  }, { caller: 'ui', userAction: true });
  assert.equal(withPage.note.design.wechatTheme, 'ft-newsprint');
  assert.equal(withPage.note.pages[0].mediaAssetIdB, undefined, 'update must strip forged mediaAssetIdB');

  const upA = await service.operate({ action: 'asset.upload', noteId: withPage.note.id, pageId: 'p1', data: `data:image/png;base64,${phoneShot.toString('base64')}` }, { caller: 'ui', userAction: true });
  assert.ok(upA.note.pages[0].mediaAssetId);
  const upB = await service.operate({ action: 'asset.upload', noteId: withPage.note.id, pageId: 'p1', slot: 'secondary', data: `data:image/png;base64,${afterShot.toString('base64')}` }, { caller: 'ui', userAction: true });
  assert.ok(upB.note.pages[0].mediaAssetId && upB.note.pages[0].mediaAssetIdB, 'both primary and secondary assets bound');
  const rmB = await service.operate({ action: 'asset.remove', noteId: withPage.note.id, pageId: 'p1', slot: 'secondary' }, { caller: 'ui', userAction: true });
  assert.ok(rmB.note.pages[0].mediaAssetId, 'removing slot B preserves slot A');
  assert.equal(rmB.note.pages[0].mediaAssetIdB, undefined, 'slot B cleanly removed');
  await service.close();
});

test('v4.3 Pillar 2: Personal Voice DNA stylometry/persistence & local semantic RAG auto-recall', async () => {
  const samples = [
    '你有没有发现，很多人收藏了 300 篇效率干货，真到写周报时还是抓瞎？说白了，不是工具不够多，是你缺一个 15 分钟能跑完的最小闭环。先说结论：只留 DeepSeek 和 Flomo 就够了。',
    '讲真，别再迷信那些动辄 20 步的复杂笔记系统了。上周我帮 3 位同事清理知识库，删掉 80% 吃灰标签后，他们每天检索资料省了 25 分钟。关键在于把输入和输出拆成两张表。',
  ];
  const dna = analyzeVoiceSamples(samples);
  const localDna = analyzeVoiceSamplesLocal(samples);
  assert.equal(dna.sampleCount, 2);
  assert.equal(localDna.sampleCount, 2);
  assert.ok(dna.avgSentenceLen >= 10 && dna.avgSentenceLen <= 45);
  assert.ok(dna.signaturePhrases.includes('说白了') && dna.signaturePhrases.includes('讲真'));
  assert.ok(dna.promptRule.includes('Voice DNA'));
  assert.ok(formatVoiceDnaPrompt({ voiceDna: dna }).includes('说白了'));

  // StudioService persists voiceDna on account & supports local extractVoiceDna action
  const domain = memoryDomain();
  const service = new StudioService(domain, {});
  await service.initialize();
  const extracted = await service.operate({ action: 'account.extractVoiceDna', samples, mode: 'local' }, { caller: 'ui', userAction: true });
  assert.equal(extracted.mode, 'local');
  assert.equal(extracted.voiceDna.sampleCount, 2);
  const savedAcct = await service.operate({
    action: 'account.save',
    account: { name: '林舟实测志', field: 'AI工作流', audience: '职场人', voice: '克制犀利', visualStyle: 'monocle-olive', pillars: ['效率闭环'], voiceDna: extracted.voiceDna },
  }, { caller: 'ui', userAction: true });
  assert.ok(savedAcct.account.voiceDna?.promptRule?.includes('Voice DNA'));
  const st = await service.operate({ action: 'settings.read' });
  assert.equal(st.settings.capabilities.photoEditorial, true);
  assert.equal(st.settings.capabilities.voiceDna, true);
  assert.equal(st.settings.capabilities.omniRepurpose, true);
  assert.equal(st.settings.capabilities.visionLab, true);
  await service.close();

  // Local semantic RAG material auto-recall matches relevant verified personal cases
  const vault = [
    { id: 'm1', category: 'case', title: '帮 3 位同事清理飞书与 Flomo 知识库', content: '删掉 80% 吃灰标签后，每周五复盘耗时从 1 小时降到 15 分钟。' },
    { id: 'm2', category: 'tool', title: '租房小书桌 300 元极简灯光方案', content: '落日灯 + 屏幕挂灯 + 免打孔理线槽，适合 10 平米出租屋。' },
    { id: 'm3', category: 'quote', title: 'DeepSeek 核对三步法原则', content: '先圈数字和制度，再查原文出处，不确定就标清边界。' },
  ];
  const matched = recallRelevantMaterials('写一篇普通人怎么用 Flomo 和 DeepSeek 做 15 分钟周五知识库复盘', vault, { limit: 3 });
  assert.ok(matched.length >= 2);
  assert.equal(matched[0].item.id, 'm1', 'most relevant case ranks #1');
  assert.ok(!matched.some(m => m.item.id === 'm2'), 'unrelated rental desk card is filtered out');
  const block = formatRecalledMaterialsBlock(matched);
  assert.ok(block.includes('自动召回') && block.includes('Flomo'));
});

test('v4.3 Pillar 3: Omni-Channel Repurpose Factory produces 3 XHS carousels, 60s spoken script, 3 Moments posts & throttle-safe DM funnel', () => {
  const masterNote = {
    platform: 'wechat',
    title: '从收藏吃灰到可执行工作流的 4 个节点',
    digest: '收藏 800 篇干货不等于掌握，每周五 15 分钟闭环才是分水岭。',
    author: '林舟',
    body: [
      '## 01 清空 30 天未翻开的焦虑收藏',
      '大多数人把收藏当成学会，结果知识库变成焦虑仓库。',
      '## 02 锁定 4 款工具分工避免切换内耗',
      'DeepSeek 负责拆解逻辑，Kimi 速读长文档，Flomo 随手记闪念。',
      '## 03 每周五 15 分钟只留 1 条下周行动',
      '没有落成具体动作的笔记一律归档，下周复盘直接对照打勾。',
    ].join('\n\n'),
    topics: ['知识管理', 'AI工作流', '效率提升'],
    pages: [
      { id: 'c', heading: '知识库不吃灰 4 节点', copy: '每周 15 分钟闭环', template: 'cover' },
      { id: 'p2', heading: '清空吃灰收藏', copy: '30 天未看直接归档', template: 'steps' },
    ],
  };
  const pkg = buildOmniChannelPackage(masterNote, { name: '林舟实验室', signature: '@林舟实验室' });
  assert.equal(pkg.xhsVariants.length, 3);
  for (const v of pkg.xhsVariants) {
    assert.ok(Array.from(v.title).length <= 20, `XHS variant title must be <=20 chars: ${v.title}`);
    assert.ok(v.pages.length >= 4);
    assert.ok(VISUAL_STYLES.some(s => s.id === v.styleId), `valid curated styleId ${v.styleId}`);
  }
  assert.equal(pkg.videoScript.beats.length, 4);
  assert.ok(pkg.videoScript.fullText.includes('00:00–00:04') && pkg.videoScript.estSeconds >= 25);
  assert.equal(pkg.momentsPosts.length, 3);
  assert.ok(pkg.commentFunnel.pinned.length > 20);
  assert.equal(pkg.commentFunnel.prompts.length, 3);
  assert.equal(pkg.commentFunnel.safeDmGuides.length, 3);
  // Anti-throttle guarantee: zero raw WeChat/vx solicitation words in safe DM funnel
  const funnelAll = [pkg.commentFunnel.pinned, ...pkg.commentFunnel.safeDmGuides.map(g => g.text)].join('\n');
  assert.ok(!/加我微信|加vx|微信号|扫码加群/i.test(funnelAll), 'safe DM funnel must scrub throttled phrases');
});

test('v4.3 Pillar 4: Analytics parser, Post-Publish Attribution & Rescue archetypes, Feed Simulator PNG & Cover Vision Critique', async () => {
  // 1. Deterministic analytics parser handles 万/w, %, commas & both XHS + WeChat labels
  const xhsMetrics = parseAnalyticsText('曝光 1.2万  封面点击率 4.2%  点赞 280  收藏 410  评论 36  涨粉 48', 'xiaohongshu');
  assert.equal(xhsMetrics.views, 12000);
  assert.equal(xhsMetrics.ctr, 4.2);
  assert.equal(xhsMetrics.likes, 280);
  assert.equal(xhsMetrics.saves, 410);
  assert.equal(xhsMetrics.follows, 48);

  const wcMetrics = parseAnalyticsText('阅读人数 8,650 · 打开率 3.8% · 完读率 52.4% · 转发 310 · 在看 92 · 划线 45', 'wechat');
  assert.equal(wcMetrics.views, 8650);
  assert.equal(wcMetrics.openRate, 3.8);
  assert.equal(wcMetrics.readThroughRate, 52.4);
  assert.equal(wcMetrics.shares, 310);
  assert.equal(wcMetrics.highlights, 45);

  // 2. Attribution archetypes & rescue plays
  const hiddenGemNote = { id: 'n1', accountId: 'a1', platform: 'xiaohongshu', title: '普通人删掉 90% 工具只留 4 款', metrics: xhsMetrics };
  const hiddenDiag = diagnoseNotePerformance(hiddenGemNote);
  assert.equal(hiddenDiag.archetype, 'hidden-gem');
  assert.equal(hiddenDiag.actionType, 'remake-cover');

  const breakoutNote = { id: 'n2', accountId: 'a1', platform: 'xiaohongshu', title: '3步搭好周五 15 分钟复盘表', metrics: { views: 25000, ctr: 9.8, likes: 620, saves: 980, comments: 84, follows: 210 } };
  assert.equal(diagnoseNotePerformance(breakoutNote).archetype, 'breakout-winner');

  const report = buildAccountAttributionReport({ id: 'a1', name: '林舟' }, [hiddenGemNote, breakoutNote]);
  assert.equal(report.trackedCount, 2);
  assert.equal(report.breakouts.length, 1);
  assert.equal(report.rescues.length, 1);
  assert.ok(report.rules.length >= 2);

  // 3. Real cover pixel telemetry + 1080x1440 Discovery Feed Simulation PNG + vision.critiqueCover RPC
  const domain = memoryDomain();
  const service = new StudioService(domain, {});
  await service.initialize();
  const created = await service.operate({ action: 'create', platform: 'xiaohongshu', title: '3步搭好周五 15 分钟复盘系统' }, { caller: 'ui', userAction: true });
  await service.operate({
    action: 'update', id: created.note.id, revision: created.note.revision,
    patch: {
      pages: [{ id: 'cover', heading: '3步搭好周五 15 分钟复盘系统', copy: '删掉 80% 吃灰标签，只留可执行清单', template: 'cover' }],
      design: applyVisualStyle(null, 'monocle-olive'),
    },
  }, { caller: 'ui', userAction: true });

  const critiqueRes = await service.operate({
    action: 'vision.critiqueCover',
    noteId: created.note.id,
    styleId: 'ft-salmon',
    useAi: false,
  }, { caller: 'ui', userAction: true });
  assert.equal(critiqueRes.visionMode, 'local-telemetry');
  assert.ok(critiqueRes.telemetry.overallScore >= 40 && critiqueRes.telemetry.overallScore <= 100);
  assert.ok(critiqueRes.feedPreviewDataUrl.startsWith('data:image/png;base64,'));
  const feedBuf = Buffer.from(critiqueRes.feedPreviewDataUrl.replace('data:image/png;base64,', ''), 'base64');
  assert.equal(feedBuf.readUInt32BE(16), 1080, 'Discovery Feed simulation width must be 1080');
  assert.equal(feedBuf.readUInt32BE(20), 1440, 'Discovery Feed simulation height must be 1440');
  await service.close();
});

test('WeChat rich typography diversity: multi-color palettes, font/tone/emphasis/paragraph presets, rich blocks, auto-enrich & paste-safety', async () => {
  const {
    WECHAT_LAYOUTS,
    WECHAT_STYLE_RECIPES,
    WECHAT_FONT_PRESETS,
    WECHAT_COLOR_TONES,
    WECHAT_EMPHASIS_STYLES,
    WECHAT_PARAGRAPH_STYLES,
    WECHAT_INLINE_COLORS,
    stripWeChatMarkup,
    enrichWeChatBodyDiversity,
    extractWeChatDigest,
  } = await import('../src/wechat-format.js');
  const { formatCopyText } = await import('../src/model.js');

  // 1. All 14 themes have secondary accent & highlight tokens
  assert.equal(WECHAT_THEMES.length, 14);
  for (const th of WECHAT_THEMES) {
    assert.ok(/^#[0-9A-F]{6}$/i.test(th.accentAlt), `${th.id} missing accentAlt`);
    assert.ok(/^#[0-9A-F]{6}$/i.test(th.accentAltSoft), `${th.id} missing accentAltSoft`);
    assert.ok(/^#[0-9A-F]{6}$/i.test(th.accentAltBorder), `${th.id} missing accentAltBorder`);
    assert.ok(/^#[0-9A-F]{6}$/i.test(th.highlightBg), `${th.id} missing highlightBg`);
  }

  // 2. All 10 curated recipes are valid across every typography dimension
  assert.equal(WECHAT_STYLE_RECIPES.length, 10);
  for (const r of WECHAT_STYLE_RECIPES) {
    assert.ok(WECHAT_LAYOUTS.includes(r.layout), `invalid recipe layout ${r.layout}`);
    assert.ok(WECHAT_THEMES.some(t => t.id === r.theme), `invalid recipe theme ${r.theme}`);
    assert.ok(WECHAT_FONT_PRESETS.includes(r.font), `invalid recipe font ${r.font}`);
    assert.ok(WECHAT_COLOR_TONES.includes(r.colorTone), `invalid recipe colorTone ${r.colorTone}`);
    assert.ok(WECHAT_EMPHASIS_STYLES.includes(r.emphasis), `invalid recipe emphasis ${r.emphasis}`);
    assert.ok(WECHAT_PARAGRAPH_STYLES.includes(r.paragraph), `invalid recipe paragraph ${r.paragraph}`);
  }
  assert.ok(WECHAT_INLINE_COLORS.length >= 6);

  // 3. Rich inline syntax + XSS escaping + all rich block components render valid WeChat HTML
  const richBody = [
    '这是开篇第一段，包含 **加粗强调**、==荧光重点==、++下划线++、~~删除线~~、{tag:新指标} 和 {big|48%}。',
    '',
    '语义颜色测试：{red|朱砂警示}、{blue|冷静数据}、{green|正向增长}、{amber|琥珀提醒}、{purple|洞察视角}、{accent|主色}、{alt|辅色}、{muted|注释}、{bg:amber|暖黄底}、{red|<script>alert(1)</script>}。',
    '',
    '## 01 结构化模块测试',
    '',
    '> [!KEY] 核心结论',
    '> 真正拉开差距的不是工具数量，而是输出闭环。',
    '',
    '> [!TIP] 实操贴士',
    '> 每周五花 15 分钟清理一次收件箱。',
    '',
    '> [!WARN] 避坑提醒',
    '> 切忌在没有边界说明的情况下直接照搬模板。',
    '',
    '> [!INFO] 背景补充',
    '> 以上结论基于 2026 年创作者工作流调研。',
    '',
    ':::quote',
    '好排版只是好内容的放大器。',
    '—— 编辑部手记',
    ':::',
    '',
    '>> 另一句居中引语，用于测试双尖括号语法。',
    '',
    ':::stats 核心数据',
    '48% | 完读率提升',
    '3.2倍 | 分享转化',
    '15分钟 | 单次耗时',
    ':::',
    '',
    ':::compare',
    '常见误区 | 高阶做法',
    '堆砌空泛概念 | 用真实场景说话',
    '段落密密麻麻 | 善用留白与色阶',
    ':::',
    '',
    ':::qa',
    'Q：为什么要区分文字色阶？',
    'A：让重点数字与正文主干拉开清晰层次。',
    ':::',
    '',
    ':::steps 执行步骤',
    '01 选定主题与色阶',
    '02 插入结构化对比块',
    ':::',
    '',
    ':::center',
    '留白本身就是质感。',
    ':::',
    '',
    ':::aside',
    '注：以上数据为示例口径。',
    ':::',
    '',
    '短句过渡测试',
  ].join('\n');

  const richNote = {
    title: '公众号文字与排版多样性测试',
    digest: '验证多色阶、多字体、重点样式与富文本模块。',
    author: '林舟',
    platform: 'wechat',
    body: richBody,
    pages: [{ id: 'cover', heading: '封面' }],
  };

  const renderedVariants = new Set();
  for (const fontId of WECHAT_FONT_PRESETS) {
    for (const colorTone of WECHAT_COLOR_TONES) {
      const html = renderWeChatArticleHtml(richNote, {
        themeId: 'obsidian-editorial',
        layoutId: 'magazine',
        fontId,
        colorTone,
        emphasis: 'marker',
        paragraphStyle: 'dropcap',
        fontScale: 'large',
        includeTitleHeader: true,
        includeDigestBox: true,
      });
      renderedVariants.add(html);
      const check = validateWeChatHtmlFragment(html);
      assert.equal(check.passed, true, `Failed WeChat HTML validation for ${fontId}/${colorTone}: ${JSON.stringify(check.errors)}`);
      assert.equal(html.includes('<script>'), false, 'Raw <script> must be escaped');
      assert.equal(/float\s*:/i.test(html), false, 'dropcap must never use forbidden float:');
      assert.equal(/display\s*:\s*(?:flex|grid)/i.test(html), false, 'must never use forbidden flex/grid');
    }
  }
  assert.equal(renderedVariants.size, WECHAT_FONT_PRESETS.length * WECHAT_COLOR_TONES.length);

  for (const emphasis of WECHAT_EMPHASIS_STYLES) {
    for (const paragraphStyle of WECHAT_PARAGRAPH_STYLES) {
      const html = renderWeChatArticleHtml(richNote, { emphasis, paragraphStyle });
      const check = validateWeChatHtmlFragment(html);
      assert.equal(check.passed, true, `Failed WeChat HTML validation for ${emphasis}/${paragraphStyle}: ${JSON.stringify(check.errors)}`);
    }
  }

  // 4. stripWeChatMarkup, extractWeChatDigest, and formatCopyText never leak raw markup tokens
  const stripped = stripWeChatMarkup(richBody);
  assert.equal(stripped.includes(':::'), false);
  assert.equal(stripped.includes('[!KEY]'), false);
  assert.equal(stripped.includes('{red|'), false);
  assert.equal(stripped.includes('{bg:amber|'), false);
  assert.ok(stripped.includes('朱砂警示'));
  assert.ok(stripped.includes('48%'));
  const plainCopied = formatCopyText(richNote);
  assert.equal(plainCopied.includes(':::stats'), false);
  assert.equal(plainCopied.includes('{blue|'), false);
  assert.ok(extractWeChatDigest(richBody, richNote.title).length > 10);

  // 5. enrichWeChatBodyDiversity enriches plain Markdown idempotently and passes validation
  const plainArticle = [
    '## 01 为什么大家总觉得排版单调',
    '',
    '很多文章通篇只有黑白段落，读者看到一半就失去重点。其实只要把核心数据 48% 标出来，阅读体验就会明显不同。',
    '',
    '> 注意：不要把整篇文章都涂满高饱和颜色。',
    '',
    '## 02 实操对照与问答',
    '',
    '完读率提升：48%',
    '分享率增长：2.5倍',
    '',
    'Q：初学者应该从哪一步开始？',
    'A：先选一套主题，再用一到两个对比块拉开结构。',
    '',
    '> 真正打动读者的，是清晰克制的表达节奏。',
  ].join('\n');

  const enrichedOnce = enrichWeChatBodyDiversity(plainArticle);
  const enrichedTwice = enrichWeChatBodyDiversity(enrichedOnce);
  assert.equal(enrichedTwice, enrichedOnce, 'enrichWeChatBodyDiversity must be idempotent');
  assert.ok(enrichedOnce.includes('> [!WARN]'));
  assert.ok(enrichedOnce.includes(':::stats'));
  assert.ok(enrichedOnce.includes(':::qa'));
  assert.ok(enrichedOnce.includes(':::quote'));
  assert.ok(/\{(?:accent|amber)\|48%\}/.test(enrichedOnce));
  const enrichedHtml = renderWeChatArticleHtml({ title: '自动丰富排版', body: enrichedOnce, platform: 'wechat' });
  assert.equal(validateWeChatHtmlFragment(enrichedHtml).passed, true);

  // 6. Schema validation, content hash sensitivity, and asset preservation when only typography changes
  const parsedDesign = designSchema.parse({
    style: 'obsidian',
    palette: ['#101112', '#F4EEDF', '#FFA348'],
    template: EDITORIAL_TEMPLATE,
    wechatTheme: 'obsidian-editorial',
    textLayout: 'magazine',
    wechatFont: 'editorial',
    wechatColorTone: 'duotone',
    wechatEmphasis: 'marker',
    wechatParagraph: 'dropcap',
  });
  assert.equal(parsedDesign.wechatFont, 'editorial');
  assert.equal(parsedDesign.wechatColorTone, 'duotone');

  const h1 = wechatDraftContentHash({ title: 't', body: 'b', design: { wechatTheme: 'obsidian-editorial', wechatColorTone: 'theme' }, pages: [] });
  const h2 = wechatDraftContentHash({ title: 't', body: 'b', design: { wechatTheme: 'obsidian-editorial', wechatColorTone: 'vibrant' }, pages: [] });
  assert.notEqual(h1, h2);

  const domain = memoryDomain();
  const studio = new StudioService(domain, {});
  await studio.initialize();
  const { note: wcCreated } = await studio.operate({ action: 'create', platform: 'wechat', title: '排版资产保留测试' }, { caller: 'ui', userAction: true });
  const dummyPng = Buffer.from(await (await import('@napi-rs/canvas')).createCanvas(16, 16).encode('png')).toString('base64');
  const savedAsset = await studio.saveAsset({
    id: '44444444-4444-4444-8444-444444444444', noteId: wcCreated.id, pageId: 'cover', kind: 'composed', mime: 'image/png', width: 16, height: 16, createdAt: new Date().toISOString(), data: dummyPng,
  });
  const withAsset = await studio.operate({
    action: 'update', id: wcCreated.id, revision: wcCreated.revision,
    patch: { pages: [{ id: 'cover', heading: '封面', copy: '副标题', template: 'cover' }] },
  }, { caller: 'ui', userAction: true });
  await domain.table('notes').put(wcCreated.id, {
    ...withAsset.note,
    pages: [{ ...withAsset.note.pages[0], assetId: savedAsset.id }],
  });
  const afterTypo = await studio.operate({
    action: 'update', id: wcCreated.id, revision: withAsset.note.revision,
    patch: {
      design: {
        ...withAsset.note.design,
        wechatFont: 'serif',
        wechatColorTone: 'vibrant',
        wechatEmphasis: 'pill',
        wechatParagraph: 'rhythm',
      },
    },
  }, { caller: 'ui', userAction: true });
  assert.equal(afterTypo.note.pages[0].assetId, savedAsset.id, 'Changing WeChat text typography must not invalidate cover assetId');
  await studio.close();
});

test('WeChat viewpoint-matched illustrations: 6 viewpoints yield 1 cover + 6 inline figures across split, placement, AI design & adopt', async () => {
  const sixH2Body = [
    '导语：今年团队协作方式发生根本改变。',
    '',
    '## 一、异步文档替代冗长会议',
    '先写清结论与背景，再开短会拍板，能把无效沟通时间砍掉一半。',
    '',
    '## 二、单人负责制消灭推诿',
    '每个交付节点只落到唯一负责人，避免多人共管导致无人兜底。',
    '',
    '## 三、小步快跑取代半年憋大招',
    '每周上线可验证的小闭环，让真实用户反馈尽早介入修正方向。',
    '',
    '## 四、工具链尽量做减法',
    '统一信息入口比堆砌十几个效率软件更重要，减少上下文切换损耗。',
    '',
    '## 五、复盘只看事实不甩锅',
    '把每次线上事故沉淀成自动化检查，而不是口头承诺下次注意。',
    '',
    '## 六、留出深度思考的无打扰时段',
    '每天保留两小时免打扰窗口，核心架构和长文才有机会打磨到位。',
    '',
    '## 结语',
    '以上六条落地后，团队节奏会明显变轻。',
  ].join('\n');

  const vpsH2 = extractWeChatViewpoints(sixH2Body);
  assert.equal(vpsH2.length, 6, 'extracts 6 H2 viewpoints and excludes trailing 结语');
  assert.equal(recommendedWeChatPageCount(sixH2Body), 7, 'recommends 1 cover + 6 inline figures = 7 pages');

  const vpsH3 = extractWeChatViewpoints([1, 2, 3, 4, 5, 6].map(i => `### 观点${i}：关键判断${i}\n对应展开说明${i}。`).join('\n\n'));
  assert.equal(vpsH3.length, 6, 'extracts 6 H3 viewpoints');

  const vpsCn = extractWeChatViewpoints(['一', '二', '三', '四', '五', '六'].map((n, idx) => `${n}、核心原则${idx + 1}\n详细阐述内容${idx + 1}。`).join('\n\n'));
  assert.equal(vpsCn.length, 6, 'extracts 6 Chinese-ordinal viewpoints');

  // Local splitBodyToPages removes old 4-figure cap and outputs 1 cover + 6 inline figures = 7 pages
  const splitPages = splitBodyToPages({ platform: 'wechat', title: '高效团队的六个习惯', digest: '六条实战原则', body: sixH2Body });
  assert.equal(splitPages.length, 7);

  // autoPlaceWeChatFigures binds all 6 inline figures 1-to-1 (slide:2 .. slide:7) without piling up
  const placed = autoPlaceWeChatFigures(sixH2Body, splitPages);
  for (let s = 2; s <= 7; s++) {
    assert.ok(placed.includes(`(slide:${s})`), `expected inline figure slide:${s} to be placed`);
  }
  const rePlaced = autoPlaceWeChatFigures(`${placed}\n\n![旧图](slide:99)`, splitPages, { replaceExisting: true });
  assert.ok(!rePlaced.includes('slide:99') && rePlaced.includes('(slide:7)'));

  // StudioService design run auto-sets pageCount=7, injects bodyViewpoints(6), enforces 7 pages in validateCandidate, and auto-places on adopt
  const svc = new StudioService(memoryDomain(), {});
  await svc.initialize();
  try {
    const { note: emptyWc } = await svc.operate({
      action: 'create',
      platform: 'wechat',
      title: '高效团队的六个习惯',
    }, { caller: 'ui', userAction: true });
    const { note } = await svc.operate({
      action: 'update',
      id: emptyWc.id,
      revision: emptyWc.revision,
      patch: { body: sixH2Body },
    }, { caller: 'ui', userAction: true });

    const started = await svc.operate({
      action: 'run.start',
      stage: 'design',
      noteId: note.id,
      visualStrategy: 'mixed',
    }, { caller: 'ui', userAction: true });
    assert.equal(started.run.input.pageCount, 7, 'WeChat design run auto-derives pageCount = 1 + 6 = 7');

    const storedRun = await svc.table('runs').get(started.run.id);
    const parsedPrompt = JSON.parse(promptFor(storedRun));
    assert.equal(parsedPrompt.targetInlineFigures, 6);
    assert.equal(parsedPrompt.bodyViewpoints.length, 6);

    const makePages = count => Array.from({ length: count }, (_, idx) => ({
      id: `p${idx + 1}`,
      template: idx === 0 ? 'cover' : (idx % 2 === 1 ? 'atmosphere' : 'cards'),
      role: idx === 0 ? 'hook-cover' : (idx % 2 === 1 ? 'atmosphere' : 'diagram'),
      heading: idx === 0 ? '高效团队六个习惯' : vpsH2[idx - 1]?.cleanHeading || `观点 ${idx}`,
      copy: idx === 0 ? '告别内耗的实用指南' : (idx % 2 === 1 ? '' : `要点 ${idx}`),
      caption: idx === 0 ? '封面' : `图${idx}`,
      imagePrompt: '简洁杂志风插画配图，留白15%',
    }));
    const baseDesign = { style: 'ink-wash', palette: ['#111111', '#222222', '#c84b31'], template: NATIVE_TEMPLATE };

    assert.throws(
      () => validateCandidate('design', { design: baseDesign, pages: makePages(4) }, storedRun),
      err => err?.code === 'invalid-model-output' && /expected 7 pages/.test(err?.message || ''),
    );

    const validSeven = validateCandidate('design', { design: baseDesign, pages: makePages(7) }, storedRun);
    assert.equal(validSeven.pages.length, 7);

    // Persist completed candidate and adopt -> auto-places all 6 inline figures into note.body
    await svc.table('runs').put(started.run.id, { ...storedRun, status: 'completed', progress: 100, result: validSeven });
    const adopted = await svc.operate({ action: 'run.adopt', id: started.run.id }, { caller: 'ui', userAction: true });
    assert.equal(adopted.note.pages.length, 7);
    for (let s = 2; s <= 7; s++) {
      assert.ok(adopted.note.body.includes(`(slide:${s})`), `adopted note.body should contain slide:${s}`);
    }
  } finally {
    await svc.close();
  }
});
