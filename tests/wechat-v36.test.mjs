import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { unzipSync, strFromU8 } from 'fflate';
import { StudioService, PLATFORMS, domainSpec } from '../src/store.js';
import { createMediaService } from '../src/media.js';
import { renderEditorialPage } from '../src/editorial.js';
import { ASPECT_RATIOS, aspectDimensions, defaultWeChatDesign } from '../src/visual.js';
import {
  WECHAT_THEMES,
  resolveWeChatTheme,
  renderWeChatArticleHtml,
  renderWeChatStandaloneDoc,
  extractWeChatDigest,
  analyzeWeChatReadiness,
  buildWeChatOpsKit,
  buildWeChatFromXiaohongshuBrief,
} from '../src/wechat-format.js';
import { evaluateDraft, isWeChatRun, requestedBodyLength, WECHAT_LIMITS } from '../src/writing-system.js';
import {
  STUDIO_SLASH_COMMANDS,
  parseStudioCommand,
  noteToMarkdown,
  parseMarkdownImport,
  buildWorkspaceBackup,
  parseWorkspaceBackup,
  splitBodyToPages,
  buildCalendarIcs,
} from '../src/model.js';
import { dictionaries } from '../src/locales.js';

test('WeChat figure downloads follow the copied placeholders in body order', () => {
  const figures = [];
  const html = renderWeChatArticleHtml({
    body: '段落。\n\n![先插这张](slide:3)\n\n![再插这张](slide:2)',
    pages: [{ id: 'cover' }, { id: 'first', assetId: 'ready-1' }, { id: 'second', assetId: 'ready-2' }],
  }, { onFigure: fig => figures.push([fig.id, fig.caption]) });
  assert.deepEqual(figures, [['second', '先插这张'], ['first', '再插这张']]);
  assert.doesNotMatch(html, /<img\b/);
  assert.ok(html.indexOf('先插这张') < html.indexOf('再插这张'));
});

function createMemoryDomain() {
  const tables = new Map(Object.keys(domainSpec.tables).map(name => [name, new Map()]));
  return {
    table(name) {
      const records = tables.get(name);
      return {
        get: id => structuredClone(records.get(id)),
        entries: () => structuredClone(records).entries(),
        async put(id, value) {
          const parsed = domainSpec.tables[name].valueSchema.parse(value);
          records.set(id, structuredClone(parsed));
        },
        async delete(id) { records.delete(id); },
      };
    },
    async close() {},
  };
}

test('v3.6 Store supports WeChat Official Account articles cleanly alongside Xiaohongshu', async () => {
  assert.deepEqual(PLATFORMS, ['xiaohongshu', 'wechat']);
  const service = new StudioService(createMemoryDomain());
  const { note: xhs } = await service.operate({ action: 'create', title: '小红书笔记', idea: '高效复盘' });
  assert.equal(xhs.platform, 'xiaohongshu');
  assert.equal(xhs.design?.aspectRatio, undefined);

  const { note: wc } = await service.operate({
    action: 'create',
    platform: 'wechat',
    title: '深度长文：知识库为什么越攒越焦虑',
    digest: '拆解知识管理失效的底层结构原因，附四款主流 AI 工具真实分工表。',
    author: '林舟',
    idea: '给知识工作者的长文复盘框架',
  });
  assert.equal(wc.platform, 'wechat');
  assert.equal(wc.digest, '拆解知识管理失效的底层结构原因，附四款主流 AI 工具真实分工表。');
  assert.equal(wc.author, '林舟');
  assert.equal(wc.design?.aspectRatio, '2.35:1');
  assert.equal(wc.design?.wechatTheme, 'obsidian-editorial');

  const { note: updated } = await service.operate({
    action: 'update',
    id: wc.id,
    revision: wc.revision,
    patch: {
      digest: '更新后的 60 字转发摘要内容。',
      author: '效率实验室',
      design: { ...wc.design, wechatTheme: 'celadon-classic' },
    },
  });
  assert.equal(updated.digest, '更新后的 60 字转发摘要内容。');
  assert.equal(updated.author, '效率实验室');
  assert.equal(updated.design.wechatTheme, 'celadon-classic');

  // Changing only wechatTheme must NOT invalidate rendered cover/figure PNG assetIds
  const withPage = await service.operate({
    action: 'update',
    id: wc.id,
    revision: updated.revision,
    patch: { pages: [{ id: 'cover', heading: '封面', copy: '副标题', template: 'cover' }] },
  });
  const storedRaw = service.require('notes', wc.id);
  const keepAssetUuid = '11111111-2222-4333-8444-555555555555';
  storedRaw.pages[0].assetId = keepAssetUuid;
  await service.table('notes').put(wc.id, storedRaw);
  const afterThemeSwitch = await service.operate({
    action: 'update',
    id: wc.id,
    revision: withPage.note.revision,
    patch: { design: { ...withPage.note.design, wechatTheme: 'swiss-clean' } },
  });
  assert.equal(afterThemeSwitch.note.pages[0].assetId, keepAssetUuid);

  const { note: dup } = await service.operate({ action: 'duplicate', id: wc.id });
  assert.equal(dup.platform, 'wechat');
  assert.equal(dup.digest, updated.digest);
  assert.equal(dup.author, updated.author);

  const { account: acct } = await service.operate({ action: 'account.save', account: { name: '深度周刊', field: 'AI 研究', platform: 'wechat' } });
  assert.equal(acct.platform, 'wechat');

  const listed = await service.operate({ action: 'state' });
  assert.equal(listed.notes.length, 3);
  assert.equal(listed.notes.filter(n => n.platform === 'wechat').length, 2);
  assert.equal(listed.notes.filter(n => n.platform === 'xiaohongshu').length, 1);
});

test('v3.6 WeChat rich-text HTML renderer supports all 10 inline-styled themes with zero <style> or CSS vars', () => {
  assert.equal(WECHAT_THEMES.length, 14);
  const sampleNote = {
    platform: 'wechat',
    title: '从收藏吃灰到可执行工作流的 4 个节点',
    digest: '一套每周只花 15 分钟的可执行知识管理闭环。',
    author: '林舟',
    body: [
      '开篇段落：介绍==核心问题==与**关键结论**。',
      '',
      '> 收藏 100 篇干货不等于掌握，真正拉开差距的是 24 小时内的 1 个动作。',
      '',
      '## 01 第一章：看清输入与产出的错配',
      '',
      '正文中支持 `inline code`、列表与分割线：',
      '',
      '- **DeepSeek**：拆解逻辑',
      '- **Kimi**：速读长文档',
      '',
      '### 1.1 具体动作',
      '',
      '1. 清空收件箱',
      '2. 提炼行动清单',
      '',
      '```txt',
      'Input -> Filter -> Action',
      '```',
      '',
      '---',
      '',
      '## 02 第二章：持续复盘的停止边界',
      '',
      '最后一段收口内容。',
    ].join('\n'),
    pages: [
      { id: 'cover', heading: '封面标题', copy: '副标题', template: 'cover' },
      { id: 'fig-1', heading: '四款工具分工表', copy: '工具 | 场景\nDeepSeek | 拆解', template: 'table' },
      { id: 'fig-2', heading: '15 分钟周复盘', copy: '15 分钟\n每周清零收件箱', template: 'stat' },
    ],
  };

  for (const theme of WECHAT_THEMES) {
    assert.equal(resolveWeChatTheme(theme.id).id, theme.id);
    const html = renderWeChatArticleHtml(sampleNote, {
      themeId: theme.id,
      includeTitleHeader: true,
      includeDigestBox: true,
      imageUrls: { 'fig-1': 'https://example.invalid/fig-1.png' },
    });
    assert.ok(html.includes(`data-wechat-theme="${theme.id}"`));
    assert.ok(!/<style[\s>]/i.test(html), 'WeChat rich HTML must not contain <style>');
    assert.ok(!/var\(--/i.test(html), 'WeChat rich HTML must not contain CSS variables');
    assert.ok(!/display\s*:\s*grid/i.test(html), 'WeChat rich HTML must avoid CSS grid');
    assert.ok(html.includes('<h2'), 'Should render ## chapters');
    assert.ok(html.includes('<h3'), 'Should render ### sections');
    assert.ok(html.includes('<blockquote'), 'Should render > quotes');
    assert.ok(html.includes('<pre'), 'Should render fenced code');
    assert.ok(html.includes('核心问题'), 'Should render ==highlights==');
    assert.ok(html.includes('https://example.invalid/fig-1.png'), 'Should weave figure image');
    assert.ok(html.includes('文内配图槽位'), 'Should render placeholder for unrendered figure');
  }

  const standalone = renderWeChatStandaloneDoc(sampleNote, { themeId: 'cobalt-tech' });
  assert.ok(standalone.includes('<!doctype html>'));
  assert.ok(standalone.includes('copy-wechat-btn'));
  assert.ok(standalone.includes('一键复制富文本'));
});

test('v3.6 2.35:1 WeChat cover & 16:9 inline figures render exact Retina PNGs and pack WeChat ZIP', async () => {
  assert.ok(ASPECT_RATIOS.includes('2.35:1'));
  assert.deepEqual(aspectDimensions('2.35:1'), { width: 1800, height: 766, cssRatio: '2.35 / 1' });

  const wcNote = {
    id: 'wc-test-1',
    platform: 'wechat',
    title: '为什么你的知识库越攒越焦虑？',
    digest: '从收藏吃灰到可执行工作流的 4 个关键节点，附四款工具真实分工表。',
    author: '林舟',
    body: '## 01 看清信息错配\n\n第一段深度分析内容。\n\n## 02 工具分工与边界\n\n第二段深度分析内容。',
    topics: ['知识管理', 'AI工作流'],
    design: defaultWeChatDesign(),
    pages: [
      { id: 'cover', heading: '为什么你的知识库==越攒越焦虑==？', copy: '从收藏吃灰到可执行工作流的 4 个关键节点', template: 'cover' },
      { id: 'fig-1', heading: '四款工具真实分工表', copy: '工具 | 最强场景 | 边界\nDeepSeek | 逻辑拆解 | 核对出处\nKimi | 长文档速读 | 忌泛问', template: 'table' },
      { id: 'fig-2', heading: '每周 15 分钟复盘法', copy: '15 分钟\n每周五清零收件箱\n提炼 1 条行动清单', template: 'stat' },
    ],
  };

  const coverPng = await renderEditorialPage(wcNote, wcNote.pages[0]);
  assert.equal(coverPng.readUInt32BE(16), 1800);
  assert.equal(coverPng.readUInt32BE(20), 766);

  const figTablePng = await renderEditorialPage(wcNote, wcNote.pages[1]);
  assert.equal(figTablePng.readUInt32BE(16), 1656);
  assert.equal(figTablePng.readUInt32BE(20), 932);

  const figStatPng = await renderEditorialPage(wcNote, wcNote.pages[2]);
  assert.equal(figStatPng.readUInt32BE(16), 1656);
  assert.equal(figStatPng.readUInt32BE(20), 932);

  // Full ZIP export via createMediaService
  const assets = new Map();
  const media = createMediaService({}, {
    async saveAsset(asset) {
      assets.set(asset.id, structuredClone(asset));
      return asset;
    },
    async getAsset(id) {
      return assets.get(id) || null;
    },
  });
  const a0 = await media.composePage({ note: wcNote, page: wcNote.pages[0] });
  const a1 = await media.composePage({ note: wcNote, page: wcNote.pages[1] });
  const a2 = await media.composePage({ note: wcNote, page: wcNote.pages[2] });
  assert.equal(a0.width, 1800);
  assert.equal(a0.height, 766);
  assert.equal(a1.width, 1656);
  assert.equal(a1.height, 932);

  const completedNote = {
    ...wcNote,
    pages: [
      { ...wcNote.pages[0], assetId: a0.id },
      { ...wcNote.pages[1], assetId: a1.id },
      { ...wcNote.pages[2], assetId: a2.id },
    ],
  };
  const zipBuf = await media.exportZip({ note: completedNote });
  const entries = unzipSync(new Uint8Array(zipBuf));
  const names = Object.keys(entries);
  assert.ok(names.includes('01-cover-235x1.png'), `Expected 01-cover-235x1.png, got ${names}`);
  assert.ok(names.includes('02-figure.png'));
  assert.ok(names.includes('03-figure.png'));
  assert.ok(names.includes('公众号排版.html'));
  assert.ok(names.includes('article.md'));
  assert.ok(names.includes('标题与摘要.txt'));
  assert.ok(names.includes('朋友圈转发文案.txt'));
  assert.ok(strFromU8(entries['公众号排版.html']).includes('02-figure.png'));
});

test('v3.6 Writing system applies WeChat long-form budgets without altering Xiaohongshu budgets', () => {
  assert.equal(isWeChatRun({ input: { platform: 'wechat' } }, null), true);
  assert.equal(isWeChatRun({}, { platform: 'wechat' }), true);
  assert.equal(isWeChatRun({}, { platform: 'xiaohongshu' }), false);
  const wcReq = requestedBodyLength({ input: { platform: 'wechat', instruction: '写一篇 3500 字公众号深度长文' } });
  assert.equal(wcReq?.target, 3500);
  assert.ok(wcReq.max <= 6000);
  const xhsOver = requestedBodyLength({ input: { platform: 'xiaohongshu', instruction: '写一篇 3500 字笔记' } });
  assert.equal(xhsOver, null);
  const xhsOk = requestedBodyLength({ input: { platform: 'xiaohongshu', instruction: '写一篇 1200 字笔记' } });
  assert.equal(xhsOk?.target, 1200);
  assert.equal(WECHAT_LIMITS.titleMax, 64);

  const longWeChatBody = [
    '在日常知识工作中，我们常误把收集信息当成解决问题本身。' + '很多团队把文档越堆越厚，却缺少固定回顾节奏。'.repeat(18),
    '## 01 第一部分：区分信息库存与可执行资产',
    '把零散素材转化为具体动作的关键在于限制单周目标数量，并记录清晰边界。'.repeat(22),
    '## 02 第二部分：建立每周 15 分钟复盘机制',
    '每周五固定清零收件箱，只保留真正会落地的动作，并标明不适用前提与核对标准。'.repeat(22),
  ].join('\n\n');

  const wcEval = evaluateDraft({
    title: '为什么你的知识库越攒越焦虑？从收藏吃灰到可执行工作流的四步重构法',
    digest: '拆解知识管理失效的底层结构原因，附每周 15 分钟复盘框架与清晰边界。',
    titles: ['知识库越攒越焦虑？一套每周 15 分钟重构法', '别再收藏吃灰：四步搭建可执行工作流'],
    body: longWeChatBody,
    topics: ['知识管理', 'AI工作流', '复盘方法'],
    pages: [
      { id: 'cover', heading: '知识库为什么越攒越焦虑', copy: '四步从收藏吃灰转向可执行工作流', imagePrompt: '极简书桌与光影', template: 'cover' },
      { id: 'fig-1', heading: '工具分工对比表', copy: '工具 | 场景\nDeepSeek | 拆解\nKimi | 速读', imagePrompt: '结构化表格信息图', template: 'table' },
      { id: 'fig-2', heading: '每周 15 分钟复盘法', copy: '15 分钟\n每周五固定清零收件箱', imagePrompt: '大数字极简卡片', template: 'stat' },
    ],
  }, {
    run: { input: { platform: 'wechat', pageCount: 3, brief: '写一篇 2000 字公众号深度长文，讲知识库复盘工作流' } },
    plan: {
      recipeId: 'tutorial',
      reader: '知识工作者',
      situation: '每周整理工作流',
      problem: '收藏吃灰',
      promise: '提供可执行步骤与边界',
      boundary: '适合日常知识整理',
      sections: [
        { id: 's1', heading: '信息库存与资产', keyPoint: '区分库存与动作', action: '限制单周目标' },
        { id: 's2', heading: '每周复盘机制', keyPoint: '15分钟节奏', action: '周五清零收件箱' },
      ],
      sources: [],
    },
  });

  assert.equal(wcEval.local.issues.filter(i => i.severity === 'block').length, 0, JSON.stringify(wcEval.local.issues));
});

test('v3.6 WeChat readiness, ops kit, cross-platform converters, slash commands & ZH/EN locale parity', () => {
  const digest = extractWeChatDigest('## 标题\n\n> 引语\n\n第一段真正的核心导语内容应该被完整提取出来，用来作为微信转发摘要。');
  assert.ok(digest.startsWith('第一段真正的核心导语内容'));

  const audit = analyzeWeChatReadiness({
    title: '为什么你的知识库越攒越焦虑？',
    digest: '拆解知识管理失效的底层结构原因，附四款工具分工表。',
    body: '## 01 第一节\n\n' + '内容段落一。'.repeat(90) + '\n\n## 02 第二节\n\n' + '内容段落二。'.repeat(90) + '\n\n第三段。\n\n第四段。',
    pages: [
      { id: 'cover', heading: '封面', copy: '副标题', assetId: 'a1' },
      { id: 'fig-1', heading: '图1', copy: '内容', assetId: 'a2' },
    ],
  });
  assert.equal(audit.total, 6);
  assert.equal(audit.h2Count, 2);
  assert.equal(audit.risks.hits.length, 0);

  const riskAudit = analyzeWeChatReadiness({
    title: '全网最强的转发抽奖活动',
    digest: '点在看送资料',
    body: '简单内容',
    pages: [],
  });
  assert.ok(riskAudit.risks.hits.length >= 2);

  const ops = buildWeChatOpsKit({ title: '测试长文', digest: '摘要', body: '正文' }, { name: '效率实验室' });
  assert.equal(ops.moments.length, 3);
  assert.equal(ops.endings.length, 2);
  assert.equal(ops.comments.length, 2);

  const converted = buildWeChatFromXiaohongshuBrief({
    title: '3 步核对 AI 回答',
    idea: '防止 AI 幻觉',
    body: '正文精华内容。',
    topics: ['AI工具', '核查'],
    pages: [
      { id: 'cover', heading: '封面', copy: '副标题', template: 'cover' },
      { id: 'p2', heading: '第一步', copy: '拆硬说法', template: 'steps' },
    ],
  });
  assert.equal(converted.title, '3 步核对 AI 回答');
  assert.ok(converted.pages.length >= 2);
  assert.ok(converted.aiBrief.includes('微信公众号'));

  // Slash commands & natural language
  assert.equal(STUDIO_SLASH_COMMANDS.length, 45);
  assert.deepEqual(parseStudioCommand('/platform 公众号'), [{ type: 'set-platform', platform: 'wechat' }]);
  assert.deepEqual(parseStudioCommand('/platform 小红书'), [{ type: 'set-platform', platform: 'xiaohongshu' }]);
  assert.deepEqual(parseStudioCommand('/copyhtml'), [{ type: 'copy-wechat-html' }]);
  assert.deepEqual(parseStudioCommand('/convert', { note: { platform: 'xiaohongshu' } }), [{ type: 'convert-platform', target: 'wechat' }]);
  assert.deepEqual(parseStudioCommand('/convert', { note: { platform: 'wechat' } }), [{ type: 'convert-platform', target: 'xiaohongshu' }]);
  assert.deepEqual(parseStudioCommand('切到公众号'), [{ type: 'set-platform', platform: 'wechat' }]);
  assert.deepEqual(parseStudioCommand('复制微信富文本'), [{ type: 'copy-wechat-html' }]);

  // Markdown & Backup round-trip for WeChat notes
  const md = noteToMarkdown({
    platform: 'wechat',
    title: '公众号测试文',
    digest: '文章转发摘要',
    author: '林舟',
    status: 'writing',
    body: '## 01 第一节\n\n正文内容\n\n## 02 第二节\n\n继续内容',
    topics: ['效率'],
    design: { style: 'obsidian-gold', wechatTheme: 'cobalt-tech' },
    pages: [{ id: 'cover', heading: '封面', copy: '摘要', layout: 'cover' }, { id: 'p2', heading: '图1', copy: '表格', layout: 'table' }],
  });
  const parsed = parseMarkdownImport(md);
  assert.equal(parsed.platform, 'wechat');
  assert.equal(parsed.digest, '文章转发摘要');
  assert.equal(parsed.author, '林舟');
  assert.equal(parsed.pages[1].layout, 'table');

  const splitPages = splitBodyToPages({ platform: 'wechat', title: '长文标题', digest: '摘要', body: '## 01 工具对比\n\nDeepSeek vs Kimi\n\n## 02 15分钟复盘\n\n每周 15 分钟整理清单' });
  assert.equal(splitPages.length, 3);
  assert.ok(['table', 'comparison'].includes(splitPages[1].template));
  assert.equal(splitPages[2].template, 'stat');

  const ics = buildCalendarIcs([{ id: '1', platform: 'wechat', title: '周刊头条', scheduledAt: '2026-11-28' }]);
  assert.ok(ics.includes('[公众号发布] 周刊头条'));

  const backup = buildWorkspaceBackup([{ platform: 'wechat', title: 'A', digest: 'D', author: 'L', body: 'B', design: defaultWeChatDesign(), pages: [] }], [{ name: '号', platform: 'wechat' }]);
  const restored = parseWorkspaceBackup(JSON.stringify(backup));
  assert.equal(restored.ok, true);
  assert.equal(restored.backup.notes[0].platform, 'wechat');
  assert.equal(restored.backup.notes[0].digest, 'D');
  assert.equal(restored.backup.accounts[0].platform, 'wechat');

  // Strict 100% ZH / EN locale key & placeholder parity
  const zhKeys = Object.keys(dictionaries.zh).sort();
  const enKeys = Object.keys(dictionaries.en).sort();
  assert.deepEqual(zhKeys, enKeys);
  for (const key of zhKeys) {
    const zhPh = [...String(dictionaries.zh[key]).matchAll(/\{(\w+)\}/g)].map(m => m[1]).sort();
    const enPh = [...String(dictionaries.en[key]).matchAll(/\{(\w+)\}/g)].map(m => m[1]).sort();
    assert.deepEqual(zhPh, enPh, `Placeholder mismatch on locale key "${key}"`);
  }
});
