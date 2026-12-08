import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { StudioService, domainSpec } from '../src/store.js';
import { createMediaService } from '../src/media.js';
import { createAIService, parseProseMarkdown, parseStudioTurnResponse } from '../src/ai.js';
import { requestedBodyLength, requiresConcreteRecommendations, countConcreteToolMentions } from '../src/writing-system.js';
import { unzipSync } from 'fflate';
import { VISUAL_STYLES, applyVisualStyle, ASPECT_RATIOS, aspectDimensions, isCustomPalette, resolveDesignPalette, parseMarkedText, splitMarkedSegments, nativeLayout, nativeLayouts, parseMultiStats, parseTimelineItems } from '../src/visual.js';
import { extractWeChatDigest, renderWeChatArticleHtml } from '../src/wechat-format.js';
import { renderEditorialPage } from '../src/editorial.js';
import { dictionaries } from '../src/locales.js';
import { noteReviewState, reviewContentHash } from '../src/content-fingerprint.js';
import {
  createStudioModel,
  noteToMarkdown,
  parseMarkdownImport,
  buildWorkspaceBackup,
  parseWorkspaceBackup,
  parseStudioCommand,
  candidateDeltaMetrics,
  extractSuggestedTopics,
  STUDIO_SLASH_COMMANDS,
  INSPIRATION_TRACKS,
  INSPIRATION_MATRIX,
  INSPIRATION_DECK,
  buildRemixBrief,
  rollCreativeSpark,
  scanPlatformRisks,
  buildRiskFixInstruction,
  publishReadinessChecklist,
  OPENING_HOOK_PATTERNS,
  CLOSING_CTA_SNIPPETS,
  firstScreenPreview,
  enhanceXiaohongshuBody,
  REPURPOSE_PLATFORMS,
  adaptNoteForPlatform,
  buildRepurposePrompt,
  notesToMarkdownBundle,
  DEFAULT_MATERIALS,
  extractNoteTemplate,
  buildMonthCalendar,
  buildCalendarIcs,
  INLINE_EDIT_MODES,
  buildInlineEditInstruction,
  deconstructReferencePost,
  buildDeconstructPrompt,
  accountContentAnalytics,
  splitLongContentToSeries,
  buildSeriesPrompt,
  pickCoverLabStyles,
  scoreCoverStyleHeuristic,
  recommendCoverStyle,
  analyzeXiaohongshuSeo,
  buildCommentOpsKit,
  buildCommentOpsPrompt,
  analyzePostMetrics,
  buildDerivativeBrief,
  buildAccountWinningMemory,
  inspirationRadarGeometry,
  enhanceCreativeBrief,
  computeIdeaBankMetrics,
  explodeTopicToMatrix,
  planWeeklySlots,
} from '../src/model.js';

const ROOT = fileURLToPath(new URL('../', import.meta.url));
const clone = value => structuredClone(value);

function memoryDb() {
  const tables = new Map(Object.keys(domainSpec.tables).map(name => [name, new Map()]));
  return {
    table(name) {
      const records = tables.get(name);
      return {
        get: id => clone(records.get(id)),
        entries: () => clone(records).entries(),
        async put(id, value) { records.set(id, clone(domainSpec.tables[name].valueSchema.parse(value))); },
        async delete(id) { records.delete(id); },
      };
    },
    async close() {},
  };
}

function directReviseHarness(responder) {
  const calls = [];
  const db = memoryDb();
  const ctx = {
    agentDefaultModel: { currentSelection: () => ({ provider: 'deepseek', model: 'deepseek-chat' }) },
    llm: { async resolveModelInfo() { return null; } },
    sessionPersistence: { async flush() {} },
    agents: {
      async create(options) {
        const events = [];
        let payload;
        const agent = {
          model: { select() {} },
          session: { snapshotEvents: () => events },
          followup(msg) { payload = JSON.parse(msg.content[0].text); events.push({ type: 'user/message', data: msg }); },
          cancel() {},
          async whenIdle() {
            calls.push(payload);
            const out = await responder(payload, calls.length);
            events.push({ type: 'assistant/message', data: { message: { content: [{ type: 'text', text: JSON.stringify(out) }] } } });
            events.push({ type: 'turn/end', data: { reason: { kind: 'completed' } } });
          },
        };
        options.setup({ tools: { restrict() {}, guard() {} }, systemPrompt: { suppressRuntimeContext() {}, section() {} }, on() {} }, agent);
        return { agent, async dispose() {} };
      },
    },
  };
  return { service: new StudioService(db, { ai: createAIService(ctx) }), calls };
}

test('writing-system parses dynamic word count targets and detects concrete tool recommendations', () => {
  const r900 = requestedBodyLength({ input: { instruction: '重新把字数扩到900字，补充真实工具' } });
  assert.equal(r900?.target, 900);
  assert.ok(r900.min >= 700 && r900.max >= 1050);
  assert.equal(requestedBodyLength({ input: { brief: '写一篇 1200 字长文教程' } })?.target, 1200);
  assert.equal(requestedBodyLength({ input: { instruction: '精简一点' } }), null);
  assert.equal(requiresConcreteRecommendations({ input: { instruction: '要有实际的工具推荐' } }), true);
  assert.equal(requiresConcreteRecommendations({ input: { instruction: '把语气改温和一点' } }), false);
  const count = countConcreteToolMentions('日常写作可以用 DeepSeek、Claude 和秘塔AI搜索，配合飞书多维表格整理资料，再加 Kimi 读长文档。');
  assert.ok(count >= 4, `Expected >=4 concrete tool mentions, got ${count}`);
});

test('directRevise fast-track fulfills 900-char expansion + real tool requirement in 1 call and repairs vague short drafts in 2 calls', async () => {
  const richBody = [
    '收藏了十几个 AI 工具却还是用不顺手？其实普通上班族留 4 款真正能打通流程的工具就够了，不需要天天追新。下面按日常高频工作场景拆解每一款的真实定位、具体输入方式与取舍边界，帮你少走弯路：',
    '第一款：DeepSeek（中文长文案与逻辑梳理主力）。适合写周报大纲、把会议碎片整理成结构化清单、或者做复杂问题的多维度拆解。实操建议把“读者对象+现有素材+字数要求”一次喂全，输出质量最稳定；边界是涉及最新外部政策或实时报价时仍需二次核对原文，不能直接照搬。',
    '第二款：秘塔AI搜索（快速查一手来源）。比起传统搜索引擎翻半天广告，秘塔AI搜索会直接给出带参考链接的结构化答复，查政策公告、行业术语或产品规格非常省时。每次查完顺手点开 1～2 条原始引用页核对生效日期与适用范围，就能避免拿过时信息写进对外方案。',
    '第三款：Kimi（超长 PDF 与合同研报速读）。遇到几十页的标书、财报或制度文档时，直接丢进 Kimi 让它先抽目录，再按“关键数字/截止时间/风险条款”三列整理，10 分钟能省下两小时盲翻。边界是不建议拿它替代法务逐字审定，只做前置重点定位与风险提示。',
    '第四款：飞书妙记 + 飞书多维表格（会议纪要与资料沉淀）。开会录音丢进飞书妙记自动转文字并按发言人分段，再把待办同步进飞书多维表格，用状态列追踪推进节点，避免聊完就忘。如果是个人轻量整理，也可以换成 Notion 或 Obsidian 做本地长期知识库，迁移成本更低。',
    '第五步：用 3 步筛出你的个人主力组合。先列出你本周重复最多的 3 件事（比如写周报、查资料、整纪要），每件事只留 1 款顺手工具连续用满两周，记录“改了几处、省了多久、敢不敢直接发群”，把返工最少的那款定为固定主力，其余卸载或取消收藏。',
    '最后提醒两条底线：涉及客户隐私、未公开报价或内部合同时，优先走公司授权入口，不直接上传敏感原件；另外无论用哪款工具，发出去前花 2 分钟逐条核对关键数字和生效日期，才是真正省心又稳妥的做法。',
  ].join('\n\n');
  assert.ok(Array.from(richBody).length >= 760, `Fixture body should be ~900 chars, got ${Array.from(richBody).length}`);

  const pageCopies = [
    ['4 款 AI 工具够用一年', '不用天天追新\n按场景留主力\n看清每款边界'],
    ['查资料与写初稿组合', 'DeepSeek：长文案与结构拆解\n秘塔AI搜索：带来源链接速查'],
    ['长文档与会议沉淀', 'Kimi：长 PDF 抽重点列风险\n飞书妙记：转写纪要同步待办'],
  ];

  // Case A: First response satisfies length + tools -> completes in exactly 1 model call
  const h1 = directReviseHarness(payload => ({
    title: '普通人留这 4 款 AI 工具就够了',
    titles: ['普通人留这 4 款 AI 工具就够了', '别再收藏一堆 AI：4 款高频实操组合'],
    body: richBody,
    topics: ['AI工具推荐', '效率工具', '职场工作流'],
    pages: (payload.input?.pageIds || ['cover', 'p2', 'p3']).map((id, i) => ({
      id,
      heading: pageCopies[i % pageCopies.length][0],
      copy: pageCopies[i % pageCopies.length][1],
      imagePrompt: '黑金极简编辑风信息图版式，暖白宋体标题与清晰卡片分区。',
    })),
  }));
  const created = await h1.service.operate({ action: 'create', title: 'AI 工具初稿', idea: '分享普通人常用的 AI 工具' });
  await h1.service.operate({ action: 'update', id: created.note.id, revision: created.note.revision, patch: { body: '旧稿很短，只有几十个字。', pages: [{ id: 'cover', heading: '旧封面', copy: '旧文案' }, { id: 'p2', heading: '旧第二页', copy: '旧内页' }, { id: 'p3', heading: '旧第三页', copy: '旧内页3' }] } });
  const started = await h1.service.operate({ action: 'run.start', stage: 'revise', noteId: created.note.id, pageCount: 3, instruction: '重新把字数扩到900字，要有实际的工具推荐' });
  await h1.service.runner.wait(started.run.id);
  const finished = (await h1.service.operate({ action: 'run.read', id: started.run.id })).run;
  assert.equal(finished.status, 'completed', JSON.stringify(finished.writing?.report?.local?.issues || finished.error));
  assert.equal(h1.calls.length, 1, 'Satisfying direct revise must use exactly 1 model call');
  assert.equal(finished.writing.calls, 1);
  assert.ok(Array.from(finished.result.body).length >= 760);
  await h1.service.close();

  // Case B: First response returns vague short 120-char copy -> triggers targeted repair (2 calls total)
  const h2 = directReviseHarness((payload, callIdx) => callIdx === 1
    ? {
        title: 'AI 工具选择思路',
        titles: ['AI 工具选择思路', '怎么选适合自己的 AI 工具'],
        body: '选工具要看自己的需求，不要盲目跟风，适合自己的才是最好的。建议多试试不同的软件，找到顺手的留下来长期用就行。',
        topics: ['AI工具', '效率提升'],
        pages: (payload.input?.pageIds || ['cover', 'p2', 'p3']).map((id, i) => ({
          id,
          heading: i === 0 ? '怎么选工具' : `步骤 ${i}：选工具思路`,
          copy: i === 0 ? '选顺手的\n不盲目跟风' : `思路 ${i}：按需挑选合适软件\n不要盲目追新`,
          imagePrompt: '简洁信息图排版，深灰卡片与清晰层次。',
        })),
      }
    : {
        title: '普通人留这 4 款 AI 工具就够了',
        titles: ['普通人留这 4 款 AI 工具就够了', '4 款高频 AI 工具实操组合'],
        body: richBody,
        topics: ['AI工具推荐', '效率工具'],
        pages: (payload.candidate?.pages || payload.input?.candidate?.pages || [{ id: 'cover' }, { id: 'p2' }, { id: 'p3' }]).map((p, i) => ({
          id: p.id,
          heading: pageCopies[i % pageCopies.length][0],
          copy: pageCopies[i % pageCopies.length][1],
        })),
      });
  const created2 = await h2.service.operate({ action: 'create', title: 'AI 工具初稿', idea: '分享 AI 工具' });
  await h2.service.operate({ action: 'update', id: created2.note.id, revision: created2.note.revision, patch: { body: '短草稿', pages: [{ id: 'cover', heading: '旧封面', copy: '旧文案' }, { id: 'p2', heading: '旧第二页', copy: '旧内页' }, { id: 'p3', heading: '旧第三页', copy: '旧内页3' }] } });
  const started2 = await h2.service.operate({ action: 'run.start', stage: 'revise', noteId: created2.note.id, pageCount: 3, instruction: '重新把字数扩到900字，要有实际的工具推荐' });
  await h2.service.runner.wait(started2.run.id);
  const finished2 = (await h2.service.operate({ action: 'run.read', id: started2.run.id })).run;
  assert.equal(finished2.status, 'completed', JSON.stringify(finished2.error));
  assert.equal(h2.calls.length, 2, 'Short vague draft must trigger exactly 1 bounded targeted repair call');
  assert.equal(finished2.writing.repairCount, 1);
  assert.ok(countConcreteToolMentions(finished2.result.body) >= 3);
  await h2.service.close();
});

test('all 16 editorial visual styles render valid 1242x1656 PNG buffers', async () => {
  assert.equal(VISUAL_STYLES.length, 16);
  for (const style of VISUAL_STYLES) {
    const note = {
      title: `视觉风格测试 · ${style.id}`,
      design: applyVisualStyle(null, style.id),
      pages: [
        { id: 'cover', heading: '把复杂思考做成杂志级图文', copy: '定位：清晰克制\n步骤：结构化拆解\n质感：1242×1656 排版', layout: 'cover' },
        { id: 'p2', heading: '三步建立可复用骨架', copy: '01 锁定读者痛点\n02 单页聚焦单一动作\n03 明确边界与核对项', layout: 'steps' },
      ],
    };
    const png = await renderEditorialPage(note, note.pages[0], 0, 2);
    assert.ok(Buffer.isBuffer(png) && png.length > 5000, `${style.id} rendered invalid PNG buffer`);
    assert.deepEqual([...png.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10], `${style.id} missing PNG signature`);
    assert.equal(png.readUInt32BE(16), 1242, `${style.id} width must be 1242`);
    assert.equal(png.readUInt32BE(20), 1656, `${style.id} height must be 1656`);
  }
});

test('Markdown export/import round-trip and zero-secret workspace backup validation', () => {
  const original = {
    title: '普通人留 4 款 AI 工具就够了',
    idea: '按场景梳理高频 AI 工具搭配',
    body: '第一段：说明核心痛点与筛选逻辑。\n\n第二段：介绍 DeepSeek 与秘塔AI搜索的具体分工。',
    topics: ['AI工具推荐', '效率工作流'],
    status: 'ready',
    design: applyVisualStyle(null, 'klein-gallery'),
    pages: [
      { id: 'p1', heading: '4 款工具够用一年', copy: '不用天天追新\n按场景留主力', layout: 'cover' },
      { id: 'p2', heading: '查资料与写初稿分工', copy: '秘塔AI搜索查一手来源\nDeepSeek 搭逻辑框架', layout: 'steps' },
    ],
    updatedAt: '2026-11-21T12:00:00Z',
  };
  const md = noteToMarkdown(original, '效率实验室');
  assert.ok(md.includes('title: "普通人留 4 款 AI 工具就够了"'));
  assert.ok(md.includes('#AI工具推荐 #效率工作流'));
  assert.ok(md.includes('### 第 2 页 · 查资料与写初稿分工 [steps]'));

  const imported = parseMarkdownImport(md);
  assert.equal(imported.title, original.title);
  assert.equal(imported.status, 'ready');
  assert.deepEqual(imported.topics, ['AI工具推荐', '效率工作流']);
  assert.equal(imported.pages.length, 2);
  assert.equal(imported.pages[1].layout, 'steps');
  assert.ok(imported.body.includes('DeepSeek'));

  // Zero-secret backup strips any unexpected API keys/settings
  const backup = buildWorkspaceBackup(
    [{ ...original, apiKey: 'sk-secret-should-never-leak', settings: { image: { apiKey: 'sk-leak' } } }],
    [{ name: '效率实验室', field: 'AI', audience: '职场人', voice: '克制', visualStyle: '曜石黑金', pillars: ['效率'], secretToken: 'Bearer leak' }],
  );
  const serialized = JSON.stringify(backup);
  assert.ok(!serialized.includes('sk-secret'));
  assert.ok(!serialized.includes('sk-leak'));
  assert.ok(!serialized.includes('Bearer leak'));
  assert.equal(parseWorkspaceBackup(serialized).ok, true);
  assert.equal(parseWorkspaceBackup('{"format":"other"}').ok, false);
  assert.equal(parseWorkspaceBackup('not json').ok, false);
});

test('model undo/redo, duplicateNote, clearFinishedRuns, delta metrics, topics and 32 slash commands', async () => {
  const store = {
    notes: [{ id: 'n1', platform: 'xiaohongshu', revision: 1, title: '原稿标题', idea: '想法', body: '旧正文内容', topics: ['效率'], pages: [{ id: 'p1', heading: '封面', copy: '初版文案' }], status: 'writing', createdAt: '2026-11-20T00:00:00Z', updatedAt: '2026-11-20T00:00:00Z' }],
    runs: [
      { id: 'r-done', noteId: 'n1', stage: 'revise', status: 'completed', adopted: { noteId: 'n1', revision: 1 }, createdAt: '2026-11-20T01:00:00Z', updatedAt: '2026-11-20T01:00:00Z' },
      { id: 'r-active', noteId: 'n1', stage: 'full', status: 'running', createdAt: '2026-11-20T02:00:00Z', updatedAt: '2026-11-20T02:00:00Z' },
    ],
  };
  const model = createStudioModel(async payload => {
    if (payload.action === 'state') return { notes: store.notes, accounts: [], runs: store.runs, settings: { revision: 1, text: {}, image: {} } };
    if (payload.action === 'read') return { note: clone(store.notes.find(n => n.id === payload.id)) };
    if (payload.action === 'update') { const i = store.notes.findIndex(n => n.id === payload.id); store.notes[i] = { ...store.notes[i], ...payload.patch, revision: store.notes[i].revision + 1 }; return { note: clone(store.notes[i]) }; }
    if (payload.action === 'duplicate') { const src = store.notes.find(n => n.id === payload.id); const copy = { ...clone(src), id: 'n2', revision: 1, title: src.title + '（副本）' }; store.notes.unshift(copy); return { note: clone(copy) }; }
    if (payload.action === 'run.delete') { store.runs = store.runs.filter(r => r.id !== payload.id); return { deleted: true }; }
    return {};
  }, 5000);

  await model.refresh();
  model.select('n1');
  await new Promise(r => setTimeout(r, 20));
  model.change('n1', { title: '修改后标题' });
  assert.equal(model.getSnapshot().drafts.n1.note.title, '修改后标题');
  assert.equal(model.getSnapshot().drafts.n1.canUndo, true);
  assert.equal(model.undo('n1'), true);
  assert.equal(model.getSnapshot().drafts.n1.note.title, '原稿标题');
  assert.equal(model.redo('n1'), true);
  assert.equal(model.getSnapshot().drafts.n1.note.title, '修改后标题');

  const copy = await model.duplicateNote('n1');
  assert.equal(copy.id, 'n2');
  assert.equal(await model.clearFinishedRuns(), 1);
  assert.deepEqual(model.getSnapshot().runs.map(r => r.id), ['r-active']);
  model.dispose();

  const delta = candidateDeltaMetrics(store.notes[1], { title: '新标题', body: '这是一段比原来长很多的新正文', pages: [{ id: 'p1', heading: '新封面', copy: '新版文案' }] });
  assert.equal(delta.titleChanged, true);
  assert.ok(delta.bodyDelta > 0);
  assert.equal(delta.pagesChanged, 1);

  const suggested = extractSuggestedTopics({ title: 'DeepSeek 和 Claude 实测对比', body: '配合飞书多维表格与秘塔AI搜索提升职场效率', topics: [] });
  assert.ok(suggested.includes('DeepSeek') && suggested.includes('Claude'));

  assert.equal(STUDIO_SLASH_COMMANDS.length, 45);
  assert.deepEqual(parseStudioCommand('/exportmd'), [{ type: 'export-md' }]);
  assert.deepEqual(parseStudioCommand('/check'), [{ type: 'compliance-check' }]);
  assert.deepEqual(parseStudioCommand('/repurpose 口播'), [{ type: 'repurpose', platform: 'video' }]);
  assert.deepEqual(parseStudioCommand('/deconstruct 示例文本'), [{ type: 'deconstruct', text: '示例文本' }]);
  assert.deepEqual(parseStudioCommand('帮我查一下敏感词', { note: store.notes[0] }), [{ type: 'compliance-check' }]);
  assert.deepEqual(parseStudioCommand('转成公众号文章', { note: store.notes[0] }), [{ type: 'repurpose', platform: 'wechat' }]);
  assert.deepEqual(parseStudioCommand('/inspire AI提效'), [{ type: 'inspire', brief: 'AI提效' }]);
  assert.deepEqual(parseStudioCommand('/hooks 反常识'), [{ type: 'brainstorm-hooks', style: '反常识' }]);
  assert.deepEqual(parseStudioCommand('给我点灵感', { note: null }), [{ type: 'inspire', brief: '给我点灵感' }]);
  assert.deepEqual(parseStudioCommand('帮我想几个爆款标题', { note: store.notes[0] }), [{ type: 'brainstorm-hooks', style: '帮我想几个爆款标题' }]);
  assert.deepEqual(parseStudioCommand('/style 克莱因画廊'), [{ type: 'set-style', styleId: 'klein-gallery' }]);
  assert.deepEqual(parseStudioCommand('/undo'), [{ type: 'undo' }]);
  assert.deepEqual(parseStudioCommand('/duplicate'), [{ type: 'duplicate-note' }]);
  const composite = parseStudioCommand('换成宋韵青瓷风格并本地排版整套', { note: store.notes[0] });
  assert.ok(composite.some(a => a.type === 'set-style' && a.styleId === 'celadon-ink'));
  assert.ok(composite.some(a => a.type === 'compose'));
});

test('AI inspiration deck, creative mashup engine and Kanban status transitions work cleanly', async () => {
  assert.equal(INSPIRATION_TRACKS.length, 7);
  assert.ok(INSPIRATION_DECK.length >= 18);
  for (const spark of INSPIRATION_DECK) {
    assert.ok(spark.title.length >= 8 && spark.brief.length >= 20);
    assert.ok(INSPIRATION_TRACKS.includes(spark.track));
    assert.ok(VISUAL_STYLES.some(s => s.id === spark.styleId));
  }
  const rolled1 = rollCreativeSpark();
  const rolled2 = rollCreativeSpark(rolled1);
  assert.ok(rolled1.brief.includes(rolled1.audience) && rolled1.brief.includes(rolled1.angle) && rolled1.brief.includes(rolled1.domain));
  assert.ok(rolled1.audience !== rolled2.audience || rolled1.angle !== rolled2.angle || rolled1.domain !== rolled2.domain);
  const built = buildRemixBrief({ audience: INSPIRATION_MATRIX.audiences[0], angle: INSPIRATION_MATRIX.angles[1], domain: INSPIRATION_MATRIX.domains[2] });
  assert.equal(built.recipe, INSPIRATION_MATRIX.angles[1].recipe);
  assert.equal(built.styleId, INSPIRATION_MATRIX.domains[2].styleId);

  let savedStatus = null;
  const note = { id: 'n-kb', platform: 'xiaohongshu', revision: 2, title: '看板测试', idea: '', body: '', topics: [], pages: [], status: 'idea', createdAt: '2026-11-20T00:00:00Z', updatedAt: '2026-11-20T00:00:00Z' };
  const model = createStudioModel(async payload => {
    if (payload.action === 'state') return { notes: [note], accounts: [], runs: [], settings: { revision: 1, text: {}, image: {} } };
    if (payload.action === 'update') { savedStatus = payload.patch.status; return { note: { ...note, status: savedStatus, revision: 3 } }; }
    return {};
  }, 5000);
  await model.refresh();
  assert.equal(await model.setNoteStatus('n-kb', 'writing'), true);
  assert.equal(savedStatus, 'writing');
  assert.equal(model.getSnapshot().notes[0].status, 'writing');
  assert.equal(await model.setNoteStatus('n-kb', 'writing'), false, 'Same-status transition is a no-op');
  model.dispose();
});

test('adopting a clean passing review promotes a fully imaged note to ready, while missing images stay writing', async () => {
  const db = memoryDb();
  const service = new StudioService(db);
  const rawPages = [
    { id: 'cover', heading: '封面', copy: '要点一' },
    { id: 'p2', heading: '步骤一', copy: '要点二' },
    { id: 'p3', heading: '总结', copy: '要点三' },
  ];
  const fullPages = [
    { id: 'cover', heading: '封面', copy: '要点一', assetId: '22222222-3333-4444-8555-666666666661' },
    { id: 'p2', heading: '步骤一', copy: '要点二', assetId: '22222222-3333-4444-8555-666666666662' },
    { id: 'p3', heading: '总结', copy: '要点三', assetId: '22222222-3333-4444-8555-666666666663' },
  ];
  const nowIso = new Date().toISOString();

  // Case A: Fully imaged note (via compose adopt) + clean passing review -> auto-promotes to ready
  const { note: nFull } = await service.operate({ action: 'create', title: '完整图文', idea: '测试状态流转' });
  const seededFull = (await service.operate({
    action: 'update', id: nFull.id, revision: nFull.revision,
    patch: { status: 'writing', pages: rawPages },
  })).note;
  const preComposeRunId = '11111111-2222-4333-8444-555555555550';
  await service.putRun({
    id: preComposeRunId, noteId: seededFull.id, stage: 'compose', status: 'completed', progress: 100,
    message: 'Composed', baseRevision: seededFull.revision, input: { pageCount: 3 },
    inputHash: 'hash-compose-pre', snapshot: { settings: service.settings(), note: seededFull },
    result: { pages: fullPages },
    createdAt: nowIso, updatedAt: nowIso,
  });
  const imagedFull = (await service.operate({ action: 'run.adopt', id: preComposeRunId, revision: seededFull.revision })).note;
  assert.equal(imagedFull.status, 'writing', 'Compose alone without review stays writing');

  const passRunId = '11111111-2222-4333-8444-555555555551';
  await service.putRun({
    id: passRunId, noteId: imagedFull.id, stage: 'review', status: 'completed', progress: 100,
    message: 'Passed', baseRevision: imagedFull.revision, input: { pageCount: 3 },
    inputHash: 'hash-review-pass', snapshot: { settings: service.settings(), note: imagedFull },
    result: { review: { summary: '清晰准确', issues: [] } },
    createdAt: nowIso, updatedAt: nowIso,
  });
  const adoptedReady = (await service.operate({ action: 'run.adopt', id: passRunId, revision: imagedFull.revision })).note;
  assert.equal(adoptedReady.status, 'ready', 'Clean review + all finished images promotes writing -> ready');
  assert.equal(noteReviewState(adoptedReady), 'current');
  const changedAfterReview = (await service.operate({
    action: 'update', id: adoptedReady.id, revision: adoptedReady.revision,
    patch: { body: '审稿后编辑的正文', review: adoptedReady.review },
  })).note;
  assert.deepEqual(changedAfterReview.review, adoptedReady.review);
  assert.equal(noteReviewState(changedAfterReview), 'stale');

  // Case B: Unimaged note adopts clean passing review -> stays writing -> compose finishes all pages -> auto-promotes to ready
  const { note: nNoImg } = await service.operate({ action: 'create', title: '未出图笔记', idea: '测试边界' });
  const updatedNoImg = (await service.operate({
    action: 'update', id: nNoImg.id, revision: nNoImg.revision,
    patch: { status: 'writing', pages: rawPages },
  })).note;
  const noImgRunId = '11111111-2222-4333-8444-555555555552';
  await service.putRun({
    id: noImgRunId, noteId: updatedNoImg.id, stage: 'review', status: 'completed', progress: 100,
    message: 'Passed', baseRevision: updatedNoImg.revision, input: { pageCount: 3 },
    inputHash: 'hash-review-noimg', snapshot: { settings: service.settings(), note: updatedNoImg },
    result: { review: { summary: '清晰准确', issues: [] } },
    createdAt: nowIso, updatedAt: nowIso,
  });
  const adoptedStillWriting = (await service.operate({ action: 'run.adopt', id: noImgRunId, revision: updatedNoImg.revision })).note;
  assert.equal(adoptedStillWriting.status, 'writing', 'Missing finished images must stay writing even after clean review');

  const composeRunId = '11111111-2222-4333-8444-555555555553';
  await service.putRun({
    id: composeRunId, noteId: adoptedStillWriting.id, stage: 'compose', status: 'completed', progress: 100,
    message: 'Composed', baseRevision: adoptedStillWriting.revision, input: { pageCount: 3 },
    inputHash: 'hash-compose-done', snapshot: { settings: service.settings(), note: adoptedStillWriting },
    result: { pages: fullPages },
    createdAt: nowIso, updatedAt: nowIso,
  });
  const adoptedAfterCompose = (await service.operate({ action: 'run.adopt', id: composeRunId, revision: adoptedStillWriting.revision })).note;
  assert.equal(adoptedAfterCompose.status, 'ready', 'Completing images on a cleanly reviewed note promotes writing -> ready');

  // Case C: Review with unresolved issues must NOT auto-promote to ready even when all images exist
  const { note: nWarn } = await service.operate({ action: 'create', title: '有建议笔记', idea: '测试边界' });
  const seededWarn = (await service.operate({
    action: 'update', id: nWarn.id, revision: nWarn.revision,
    patch: { status: 'writing', pages: rawPages },
  })).note;
  const warnComposeId = '11111111-2222-4333-8444-555555555554';
  await service.putRun({
    id: warnComposeId, noteId: seededWarn.id, stage: 'compose', status: 'completed', progress: 100,
    message: 'Composed', baseRevision: seededWarn.revision, input: { pageCount: 3 },
    inputHash: 'hash-compose-warn', snapshot: { settings: service.settings(), note: seededWarn },
    result: { pages: fullPages },
    createdAt: nowIso, updatedAt: nowIso,
  });
  const imagedWarn = (await service.operate({ action: 'run.adopt', id: warnComposeId, revision: seededWarn.revision })).note;
  const warnReviewId = '11111111-2222-4333-8444-555555555555';
  await service.putRun({
    id: warnReviewId, noteId: imagedWarn.id, stage: 'review', status: 'completed', progress: 100,
    message: 'Review warnings', baseRevision: imagedWarn.revision, input: { pageCount: 3 },
    inputHash: 'hash-review-warn', snapshot: { settings: service.settings(), note: imagedWarn },
    result: { review: { summary: '有一条待核实建议', issues: ['正文缺少数据来源说明'] } },
    createdAt: nowIso, updatedAt: nowIso,
  });
  const adoptedWarn = (await service.operate({ action: 'run.adopt', id: warnReviewId, revision: imagedWarn.revision })).note;
  assert.equal(adoptedWarn.status, 'writing', 'Review with issues must stay writing for human sign-off');
  await service.close();
});

test('pre-publish compliance radar, 6-point readiness checklist and risk fix prompt', () => {
  const riskyNote = {
    title: '全网最强 AI 工具必买清单',
    body: '用这套方法 100% 稳赚不赔，想要模板直接加微信或者私信领，立竿见影见效。',
    topics: ['AI工具', '效率', '职场'],
    design: { template: 'black-gold-editorial-v1' },
    pages: [{ id: 'cover', heading: '第一名神器', copy: '扫码进群领取', assetId: 'a1' }],
  };
  const scan = scanPlatformRisks(riskyNote);
  assert.ok(scan.counts.extreme >= 2, 'Should flag superlatives like 全网最 / 100% / 必买');
  assert.ok(scan.counts.traffic >= 2, 'Should flag off-platform redirect terms like 加微信 / 私信领 / 扫码进群');
  assert.ok(scan.counts.medical >= 1, 'Should flag exaggerated claims like 稳赚不赔 / 立竿见影');
  const fixPrompt = buildRiskFixInstruction(scan.hits);
  assert.ok(fixPrompt.includes('全网最') && fixPrompt.includes('加微信'));

  const cleanNote = {
    title: '普通人日常用好 AI 的 3 步清单',
    body: '第一步：很多上班族每天都要处理大量文档、周报与资料核查，其实不需要安装十几个工具，第一次按明确的分工保留 3 款常用工具并对照一手原文做好边界核对，就能稳定省出时间。'.repeat(2),
    topics: ['AI工具', '效率工作流', '职场方法'],
    design: { template: 'black-gold-editorial-v1' },
    pages: [
      { id: 'cover', heading: '封面', copy: '核心要点', assetId: 'a1' },
      { id: 'p2', heading: '第一步：明确分工', copy: '具体动作', assetId: 'a2' },
    ],
    review: { summary: '清晰克制', issues: [] },
  };
  cleanNote.review.contentHash = reviewContentHash(cleanNote);
  const readiness = publishReadinessChecklist(cleanNote);
  assert.equal(readiness.total, 6);
  assert.equal(readiness.passed, 6, 'Clean complete note with 第一步/第一次 passes all 6 honest readiness items');
  assert.equal(readiness.risks.hits.length, 0, '第一步 / 第一次 must not false-positive as superlatives');
  const edited = publishReadinessChecklist({ ...cleanNote, body: cleanNote.body + '补充。' });
  assert.equal(edited.items.find(item => item.id === 'reviewed').ok, false);
});

test('copywriting toolkit, XHS rhythm formatter and 4-platform repurposing', () => {
  assert.ok(OPENING_HOOK_PATTERNS.length >= 4);
  assert.ok(CLOSING_CTA_SNIPPETS.length >= 4);
  const denseBody = '第一步：先圈出硬数字和条款。第二步：很多人每次写完方案就直接发群里，结果因为日期过时或引用了二手转述被同事挑出硬伤，其实只要花三分钟按清单先对照一手官方原文并把未核实的部分标注清楚，整份文档的专业度和可信度就会完全不一样，再也不用反复返工解释。';
  const formatted = enhanceXiaohongshuBody(denseBody);
  assert.ok(formatted.includes('1️⃣'), 'Adds clean emoji step marker');
  assert.ok(formatted.includes('\n\n'), 'Splits long dense paragraphs into mobile-friendly breaks');

  const fold = firstScreenPreview('第一行先说结论。\n第二行讲清痛点。\n第三行给出具体三步操作和适用边界，看看会不会在首屏折叠线处被自然截断提醒创作者优化前两行。', 40);
  assert.equal(fold.truncated, true);
  assert.equal(fold.chars, 40);

  const note = {
    title: '3 分钟核对 AI 方案的防错清单',
    idea: '帮上班族避免 AI 幻觉导致的汇报翻车。',
    body: '写完方案别急着发。\n\n先核对年份数字，再查一手官方原文，最后标注适用边界。',
    topics: ['AI效率', '职场防坑', '工作流'],
    pages: [
      { id: 'c', heading: '封面', copy: '三步核对' },
      { id: 'p2', heading: '核对硬数字', copy: '年份、金额、比例逐项查原文' },
      { id: 'p3', heading: '标注边界', copy: '不确定的直接注明待确认' },
    ],
  };
  for (const plat of REPURPOSE_PLATFORMS) {
    const out = adaptNoteForPlatform(note, plat);
    assert.ok(out.text.length > 30, `Platform ${plat} produces non-empty adaptation`);
    assert.ok(out.charCount > 30 && out.estSeconds >= 10);
    assert.ok(buildRepurposePrompt(note, plat).includes(note.title));
  }
  assert.ok(adaptNoteForPlatform(note, 'video').text.includes('[0-5s'));
  assert.ok(adaptNoteForPlatform(note, 'wechat').text.includes('## 01'));
});

test('library batch status, batch delete, markdown collection export and accountId summary', async () => {
  const db = [
    { id: 'b1', platform: 'xiaohongshu', revision: 1, title: '笔记一', idea: '想法一', body: '正文一', topics: ['效率'], pages: [], status: 'writing', accountId: 'acct-1', createdAt: '2026-11-20T00:00:00Z', updatedAt: '2026-11-20T00:00:00Z' },
    { id: 'b2', platform: 'xiaohongshu', revision: 1, title: '笔记二', idea: '想法二', body: '正文二', topics: ['极简'], pages: [], status: 'idea', accountId: 'acct-2', createdAt: '2026-11-21T00:00:00Z', updatedAt: '2026-11-21T00:00:00Z' },
  ];
  const accounts = [{ id: 'acct-1', name: '效率实验室' }, { id: 'acct-2', name: '极简桌面' }];
  const model = createStudioModel(async payload => {
    if (payload.action === 'state') return { notes: clone(db), accounts, runs: [], settings: { revision: 1, text: {}, image: {} } };
    if (payload.action === 'read') return { note: clone(db.find(n => n.id === payload.id)) };
    if (payload.action === 'update') { const i = db.findIndex(n => n.id === payload.id); db[i] = { ...db[i], ...payload.patch, revision: db[i].revision + 1 }; return { note: clone(db[i]) }; }
    if (payload.action === 'delete') { const i = db.findIndex(n => n.id === payload.id); if (i >= 0) db.splice(i, 1); return { deleted: true, id: payload.id }; }
    return {};
  }, 5000);
  await model.refresh();

  assert.equal(await model.batchSetStatus(['b1', 'b2'], 'published'), 2);
  assert.equal(model.getSnapshot().notes.find(n => n.id === 'b1').status, 'published');
  assert.equal(model.getSnapshot().notes.find(n => n.id === 'b1').accountId, 'acct-1', 'Summary preserves accountId');

  const bundle = await model.exportNotesMarkdownBundle(['b1', 'b2']);
  assert.ok(bundle.includes('笔记导出合集 (2 篇)') && bundle.includes('笔记一') && bundle.includes('笔记二') && bundle.includes('效率实验室'));
  assert.ok(notesToMarkdownBundle([db[0]], new Map([['acct-1', '效率实验室']])).includes('笔记一'));

  assert.equal(await model.batchDeleteNotes(['b1', 'b2']), 2);
  assert.equal(model.getSnapshot().notes.length, 0);
  model.dispose();
});

test('pillar 1: multi-aspect PNGs, custom 3-color palette, brand watermark and uploaded screenshot framing', async () => {
  const customDesign = {
    template: 'black-gold-editorial-v1',
    style: '自定义午夜靛蓝主题',
    palette: ['#1A1B26', '#E6EDF3', '#7AA2F7'],
    brandMark: '@效率实验室 · Vol.12',
  };
  assert.equal(isCustomPalette(customDesign), true);
  assert.equal(resolveDesignPalette({ design: customDesign }).dark, true);

  const page = { id: 'cover', heading: '自定义配色与多画幅实测', copy: '要点一：支持 4 种主流画幅\n要点二：支持品牌角标与自定义配色', template: 'cover' };
  const sampleNote = { title: '多画幅实测', idea: '同时覆盖小红书与公众号封面', design: customDesign, pages: [page] };
  const pngDims = buf => ({ w: buf.readUInt32BE(16), h: buf.readUInt32BE(20) });

  // Verify all 4 aspect ratios produce exact expected PNG pixel dimensions
  let sampleUploadPng = null;
  for (const ratio of ASPECT_RATIOS) {
    const buf = await renderEditorialPage({ ...sampleNote, design: { ...customDesign, aspectRatio: ratio } }, page, { brandMark: '@效率实验室 · Vol.12' });
    assert.ok(buf.length > 2000 && buf.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])));
    const dim = aspectDimensions(ratio);
    assert.deepEqual(pngDims(buf), { w: dim.width, h: dim.height }, `Aspect ratio ${ratio} renders exact ${dim.width}x${dim.height}`);
    if (ratio === '16:9') sampleUploadPng = buf;
  }

  // Verify real uploaded screenshot framing + StudioService asset.upload / asset.remove boundary
  const framedPng = await renderEditorialPage(sampleNote, page, { mediaBytes: sampleUploadPng, brandMark: '@效率实验室' });
  assert.deepEqual(pngDims(framedPng), { w: 1242, h: 1656 });

  const db = memoryDb();
  let service;
  const media = createMediaService({ credentials: { readRecord: async () => null } }, { saveAsset: a => service.saveAsset(a), getAsset: id => service.getAsset(id) });
  service = new StudioService(db, { media });
  const { note: created } = await service.operate({ action: 'create', title: '实操截图笔记', idea: '上传测试' });
  const withPages = (await service.operate({
    action: 'update', id: created.id, revision: created.revision,
    patch: { pages: [{ id: 'cover', heading: '软件实操界面', copy: '步骤说明' }] },
  })).note;
  // Forged mediaAssetId via update must be stripped
  const forged = (await service.operate({
    action: 'update', id: withPages.id, revision: withPages.revision,
    patch: { pages: [{ id: 'cover', heading: '软件实操界面', copy: '步骤说明', mediaAssetId: '99999999-9999-4999-8999-999999999999' }] },
  })).note;
  assert.equal(forged.pages[0].mediaAssetId, undefined, 'update cannot forge arbitrary mediaAssetId');

  const uploaded = await service.operate({
    action: 'asset.upload', noteId: forged.id, pageId: 'cover',
    data: 'data:image/png;base64,' + sampleUploadPng.toString('base64'),
  });
  assert.ok(uploaded.note.pages[0].mediaAssetId, 'asset.upload binds validated upload asset');
  const composed = await media.composePage({ note: uploaded.note, page: uploaded.note.pages[0] });
  assert.equal(composed.kind, 'composed');
  const removed = await service.operate({ action: 'asset.remove', noteId: uploaded.note.id, pageId: 'cover' });
  assert.equal(removed.note.pages[0].mediaAssetId, undefined, 'asset.remove cleanly removes mediaAssetId');
  await service.close();
});

test('pillar 2 & 3: custom risks, calendar .ics, templates, inline micro-edit, deconstructor and account matrix', () => {
  assert.ok(DEFAULT_MATERIALS.length >= 3);
  const customScan = scanPlatformRisks({ title: '独家内部价分享', body: '按步骤整理', pages: [] }, ['内部价', '保底']);
  assert.equal(customScan.counts.custom, 1);
  assert.equal(customScan.hits[0].category, 'custom');

  const tpl = extractNoteTemplate({ title: '高转化模板', idea: '思路', topics: ['效率'], design: applyVisualStyle(null, 'klein-gallery'), pages: [{ id: 'c', heading: '封面', copy: '要点' }] });
  assert.equal(tpl.name, '高转化模板');
  assert.equal(tpl.pages.length, 1);

  const notes = [
    { id: 'c1', title: '排期笔记 A', status: 'ready', pageCount: 4, accountId: 'acc-1', scheduledAt: '2026-11-24', excerpt: '摘要A' },
    { id: 'c2', title: '未排期笔记 B', status: 'writing', pageCount: 3, accountId: 'acc-1' },
  ];
  const cal = buildMonthCalendar(2026, 10, notes); // November 2026
  const day24 = cal.cells.find(c => !c.empty && c.dateKey === '2026-11-24');
  assert.equal(day24.notes.length, 1);
  assert.equal(cal.unscheduled.length, 1);
  const ics = buildCalendarIcs(notes);
  assert.ok(ics.includes('BEGIN:VCALENDAR') && ics.includes('DTSTART;VALUE=DATE:20261124') && ics.includes('排期笔记 A'));

  assert.equal(INLINE_EDIT_MODES.length, 4);
  const inlinePrompt = buildInlineEditInstruction('这是一段需要精简的原话', 'tighten');
  assert.ok(inlinePrompt.includes('只修改正文') && inlinePrompt.includes('这是一段需要精简的原话'));

  const analysis = deconstructReferencePost('为什么你写周报总像流水账？3 步改法\n很多人周五下班前总在记流水账？\n1. 先写推进结果\n2. 再标卡点与风险\n3. 最后列下周需拍板项\n建议点个收藏下次照着写！\n#职场周报 #效率提升');
  assert.equal(analysis.recommendedRecipe, 'tutorial');
  assert.equal(analysis.numberedSteps, 3);
  assert.equal(analysis.hasCta, true);
  assert.ok(buildDeconstructPrompt(analysis, '独居备餐指南').includes('严禁照抄'));

  const insights = accountContentAnalytics({ id: 'acc-1' }, notes);
  assert.equal(insights.total, 2);
  assert.equal(insights.totalPages, 7);
  assert.equal(insights.scheduledCount, 1);
  assert.equal(insights.readyRate, 50);
});

test('phase 2: series splitter, 3-style cover lab, XHS SEO audit, comment ops & durable post-publish metrics', async () => {
  // 1. Long-Form Series Splitter
  const longDoc = [
    '# AI 办公防错实战课',
    '## 一、先圈出容易出错的三类硬说法',
    '把日期、金额、制度条款全部圈出来单独放进核对表，避免被流畅文风带偏。',
    '## 二、用一手来源 3 分钟完成验证',
    '直接对照官网公告、产品文档和原始报表，不用二手转述互相印证。',
    '## 三、建立团队复用的核查清单与边界',
    '明确哪些内容适合 AI 辅助，哪些涉及法务或隐私必须人工把关。',
  ].join('\n\n');
  const episodes = splitLongContentToSeries(longDoc, { count: 3, styleId: 'klein-gallery', autoSchedule: true, startDate: '2026-11-24' });
  assert.equal(episodes.length, 3);
  assert.equal(episodes[0].episodeLabel, 'Vol.01');
  assert.equal(episodes[0].scheduledAt, '2026-11-24');
  assert.equal(episodes[1].scheduledAt, '2026-11-26');
  assert.equal(episodes[2].scheduledAt, '2026-11-28');
  assert.ok(episodes[0].design.brandMark.includes('Vol.01'));
  assert.ok(episodes.every(ep => ep.pages.length >= 2 && ep.body.length > 30));
  assert.ok(buildSeriesPrompt(longDoc, 3, 'AI防错课').includes('第 1 篇'));

  // 2. 3-Style Cover Lab contrast picker
  const picks = pickCoverLabStyles('obsidian-gold');
  assert.equal(picks.length, 3);
  assert.equal(picks[0], 'obsidian-gold');
  assert.equal(new Set(picks).size, 3);
  const firstStyle = VISUAL_STYLES.find(s => s.id === picks[0]);
  const secondStyle = VISUAL_STYLES.find(s => s.id === picks[1]);
  assert.notEqual(firstStyle.dark, secondStyle.dark, 'second slot contrasts light/dark polarity');

  // 3. XHS Search SEO & Comment Ops Pack (zero fake scores, zero off-platform triggers)
  const sampleNote = {
    title: 'AI 核查 3 步清单，效率翻倍',
    body: '每天用 AI 核查方案和报告，按这份 3 步清单先找一手原文，再标清边界。提醒：仅适用于日常办公整理。',
    topics: ['AI', '职场效率清单', '效率实验室'],
    design: { brandMark: '效率实验室 · Vol.01' },
    pages: [{ id: 'c', heading: '封面', copy: '要点' }, { id: 'p2', heading: '步骤', copy: '动作' }, { id: 'p3', heading: '边界', copy: '说明' }],
  };
  const seo = analyzeXiaohongshuSeo(sampleNote);
  assert.equal(seo.total, 4);
  assert.equal(seo.pyramid.broad.includes('AI'), true);
  assert.equal(seo.pyramid.niche.includes('职场效率清单'), true);
  assert.equal(seo.pyramid.series.includes('效率实验室'), true);
  assert.ok(seo.recommendedTags.length >= 1);

  const kit = buildCommentOpsKit(sampleNote, { name: '效率实验室 · 林舟' });
  assert.ok(kit.pinned.includes('效率实验室 · 林舟'));
  assert.equal(kit.prompts.length, 3);
  assert.equal(kit.faqs.length, 2);
  // Comment ops kit itself must pass platform compliance radar with zero hits!
  const commentRisk = scanPlatformRisks({ title: '评论自查', body: [kit.pinned, ...kit.prompts.map(p => p.text), ...kit.faqs.map(f => f.text)].join('\n'), pages: [] });
  assert.equal(commentRisk.hits.length, 0, 'generated comment ops pack must be 100% platform compliant');
  assert.ok(buildCommentOpsPrompt(sampleNote).includes('置顶'));

  // 4. Post-publish real metrics analysis + durable store persistence + derivative brief
  const analysisHighSave = analyzePostMetrics({ views: 5000, ctr: 9.2, likes: 200, saves: 320, comments: 40, follows: 60 });
  assert.equal(analysisHighSave.hasData, true);
  assert.equal(analysisHighSave.saveToLikeRatio, 1.6);
  assert.equal(analysisHighSave.engagementRate, 11.2);
  assert.equal(analysisHighSave.nextMove, 'sequel');
  const analysisLowCtr = analyzePostMetrics({ views: 2000, ctr: 3.1, likes: 40, saves: 25, comments: 2, follows: 4 });
  assert.equal(analysisLowCtr.nextMove, 'remake');
  assert.ok(buildDerivativeBrief(sampleNote, 'sequel').includes('Vol.2'));
  assert.ok(buildDerivativeBrief(sampleNote, 'remake').includes('封面'));

  const db = memoryDb();
  const service = new StudioService(db, {});
  const { note } = await service.operate({ action: 'create', title: '实盘复盘测试', idea: '记录真实数据' });
  const updated = await service.operate({
    action: 'update', id: note.id, revision: note.revision,
    patch: { status: 'published', metrics: { views: 6200, ctr: 8.5, likes: 260, saves: 410, comments: 32, follows: 55, memo: '高收藏，准备做续篇', recordedAt: '2026-11-22' } },
  });
  assert.equal(updated.note.metrics.saves, 410);
  const listed = await service.operate({ action: 'list' });
  assert.equal(listed.notes[0].metrics.saves, 410);
  const accStats = accountContentAnalytics({ id: 'a1' }, [{ ...listed.notes[0], accountId: 'a1' }]);
  assert.equal(accStats.trackedCount, 1);
  assert.equal(accStats.totalSaves, 410);
  await service.close();

  // 5. Phase 2 Slash Commands
  assert.ok(STUDIO_SLASH_COMMANDS.length >= 39);
  assert.equal(parseStudioCommand('/series 4')[0].type, 'series');
  assert.equal(parseStudioCommand('/series 4')[0].count, 4);
  assert.equal(parseStudioCommand('/coverlab', { note: sampleNote })[0].type, 'open-coverlab');
  assert.equal(parseStudioCommand('/seo', { note: sampleNote })[0].type, 'seo-audit');
  assert.equal(parseStudioCommand('/comments', { note: sampleNote })[0].type, 'comment-ops');
});

test('track A+B+C: highlight marks, table & stat layouts, typography fine-tuning, batch compose & series ZIP, winning memory', async () => {
  // 1. ==highlight== and **bold** parser
  const parsed = parseMarkedText('用==3步核对==避开**80%返工**坑');
  assert.equal(parsed.plain, '用3步核对避开80%返工坑');
  assert.deepEqual(parsed.marks, [
    { start: 1, end: 5, kind: 'hl' },
    { start: 7, end: 12, kind: 'bold' },
  ]);
  const segs = splitMarkedSegments('==高亮==普通**加粗**');
  assert.equal(segs.length, 3);
  assert.equal(segs[0].kind, 'hl');
  assert.equal(segs[1].kind, null);
  assert.equal(segs[2].kind, 'bold');

  // 2. 7 layouts + slash aliases + applyVisualStyle preserving typography extras
  assert.ok(nativeLayouts.includes('table') && nativeLayouts.includes('stat'));
  assert.equal(nativeLayout({ pages: [{ id: 'c' }, { id: 'p2' }] }, { id: 'p2', template: 'table', heading: '', copy: '' }), 'table');
  assert.equal(nativeLayout({ pages: [{ id: 'c' }, { id: 'p2' }] }, { id: 'p2', template: 'stat', heading: '', copy: '' }), 'stat');
  assert.equal(nativeLayout({ pages: [{ id: 'c' }, { id: 'p2' }] }, { id: 'p2', heading: '对比', copy: 'A | B | C\n1 | 2 | 3' }), 'table');
  assert.equal(parseStudioCommand('/layout 2 对比表')[0].layout, 'table');
  assert.equal(parseStudioCommand('/layout 3 数字')[0].layout, 'stat');

  const tunedDesign = { ...applyVisualStyle(null, 'obsidian-gold'), fontScale: 'large', align: 'center', showDecor: false, brandMark: '@效率实验室' };
  const switched = applyVisualStyle({ design: tunedDesign }, 'kinfolk-linen');
  assert.equal(switched.fontScale, 'large');
  assert.equal(switched.align, 'center');
  assert.equal(switched.showDecor, false);
  assert.equal(switched.brandMark, '@效率实验室');

  // 3. Render real 1242x1656 PNGs for table, stat, and centered/large/no-decor cover with ==highlight==
  const samplePages = [
    { id: 'c', heading: '让创作效率翻倍的==3 个关键==', copy: '用**结构化分镜**替代纯长文\n支持==重点词==荧光高亮', template: 'cover' },
    { id: 't', heading: '两种排版方式对比', copy: '维度 | 传统手工 | 本地引擎\n耗时 | 40 分钟 | ==3 秒出图==\n字体 | 易错位 | **宋体精准**', template: 'table' },
    { id: 's', heading: '发前自查最值得做的事', copy: '80%\n发前 60 秒自查避开==高频返工==\n核对数字：确认年份与比例\n检查边界：标清适用前提', template: 'stat' },
  ];
  const noteObj = { title: '效率对比', design: switched, pages: samplePages };
  const PNG_SIG = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  for (const pg of samplePages) {
    const buf = await renderEditorialPage(noteObj, pg);
    assert.ok(buf.length > 4000 && buf.subarray(0, 8).equals(PNG_SIG), `layout ${pg.template} renders valid PNG`);
    assert.equal(buf.readUInt32BE(16), 1242);
    assert.equal(buf.readUInt32BE(20), 1656);
  }

  // 4. StudioService designSchema persistence + exportBatchZip series bundle
  const db = memoryDb();
  let service;
  const media = createMediaService({ credentials: { readRecord: async () => null } }, { saveAsset: a => service.saveAsset(a), getAsset: id => service.getAsset(id) });
  service = new StudioService(db, { media });
  const n1 = (await service.operate({ action: 'create', title: '连载第一篇', idea: '开篇' })).note;
  const n1u = (await service.operate({
    action: 'update', id: n1.id, revision: n1.revision,
    patch: { body: '正文一', topics: ['效率'], design: switched, pages: [samplePages[0]] },
  })).note;
  assert.equal(n1u.design.fontScale, 'large');
  assert.equal(n1u.design.align, 'center');
  assert.equal(n1u.design.showDecor, false);
  const startedRun = (await service.operate({ action: 'run.start', stage: 'compose', noteId: n1u.id })).run;
  let finishedRun = startedRun;
  for (let attempt = 0; attempt < 60 && !['completed', 'failed'].includes(finishedRun.status); attempt++) {
    await new Promise(r => setTimeout(r, 50));
    finishedRun = (await service.operate({ action: 'run.read', id: startedRun.id })).run;
  }
  assert.equal(finishedRun.status, 'completed');
  await service.operate({ action: 'run.adopt', id: startedRun.id });

  const n2 = (await service.operate({ action: 'create', title: '连载第二篇', idea: '进阶' })).note;
  await service.operate({ action: 'update', id: n2.id, revision: n2.revision, patch: { body: '正文二', topics: ['工具'], pages: [samplePages[1]] } });

  const zipBytes = await service.exportBatchZip([n1.id, n2.id]);
  const entries = unzipSync(zipBytes);
  const names = Object.keys(entries);
  assert.ok(names.includes('README.txt'), 'batch ZIP includes README.txt');
  assert.ok(names.includes('series-manifest.json'), 'batch ZIP includes series-manifest.json');
  assert.ok(names.some(k => k.startsWith('01-连载第一篇/') && k.endsWith('01-cover.png')), 'batch ZIP includes composed cover PNG');
  assert.ok(names.some(k => k.startsWith('02-连载第二篇/') && k.endsWith('发布文案.txt')), 'batch ZIP includes copy even for uncomposed episodes');
  await service.close();

  // 5. model.batchComposeNotes + buildAccountWinningMemory (real logged metrics only)
  const composeCalls = [];
  const sampleNotes = [
    { id: 'w1', platform: 'xiaohongshu', revision: 1, title: '高收藏方法论', idea: 'x', body: 'y', topics: [], pages: [{ id: 'c', heading: '封面', copy: '内容' }], status: 'published', accountId: 'acc-w', metrics: { views: 8400, ctr: 9.2, likes: 380, saves: 620, memo: '清单对比很受欢迎' }, createdAt: '2026-11-20T00:00:00Z', updatedAt: '2026-11-20T00:00:00Z' },
    { id: 'w2', platform: 'xiaohongshu', revision: 1, title: '无数据草稿', idea: 'x', body: 'y', topics: [], pages: [], status: 'idea', accountId: 'acc-w', createdAt: '2026-11-21T00:00:00Z', updatedAt: '2026-11-21T00:00:00Z' },
  ];
  const model = createStudioModel(async payload => {
    if (payload.action === 'state') return { notes: clone(sampleNotes), accounts: [{ id: 'acc-w', name: '效率实验室' }], runs: [], settings: { revision: 1, text: {}, image: {} } };
    if (payload.action === 'read') return { note: clone(sampleNotes.find(n => n.id === payload.id)) };
    if (payload.action === 'run.start') {
      composeCalls.push(payload);
      return { run: { id: 'run-' + payload.noteId, noteId: payload.noteId, stage: payload.stage, status: 'completed', progress: 100, createdAt: '2026-11-22T00:00:00Z', updatedAt: '2026-11-22T00:00:00Z' } };
    }
    return {};
  }, 5000);
  await model.refresh();
  const batchRes = await model.batchComposeNotes(['w1', 'w2']);
  assert.deepEqual(batchRes, { started: 1, skipped: 1 });
  assert.equal(composeCalls.length, 1);
  assert.equal(composeCalls[0].stage, 'compose');
  model.dispose();

  const memory = buildAccountWinningMemory({ id: 'acc-w', name: '效率实验室' }, sampleNotes);
  assert.equal(memory.count, 1);
  assert.ok(memory.summaryPrompt.includes('高收藏方法论') && memory.summaryPrompt.includes('620') && memory.summaryPrompt.includes('清单对比很受欢迎'));
  assert.equal(buildAccountWinningMemory({ id: 'acc-empty', name: '新号' }, sampleNotes).count, 0);

  // 6. Stale-host forward compatibility: if an older cached backend rejects patch.design.align,
  //    model.save strips the unrecognized optional design extras, saves copy/slides cleanly, and reports host-reload-required.
  let savedPayloads = [];
  const staleNote = { id: 's1', platform: 'xiaohongshu', revision: 1, title: '旧后端测试', idea: '', body: '初始正文', topics: [], pages: [], status: 'writing', design: applyVisualStyle(null, 'cobalt-neon'), createdAt: '2026-11-22T00:00:00Z', updatedAt: '2026-11-22T00:00:00Z' };
  const compatModel = createStudioModel(async payload => {
    if (payload.action === 'state') return { notes: [clone(staleNote)], accounts: [], runs: [], settings: { revision: 1, text: {}, image: {} } };
    if (payload.action === 'read') return { note: clone(staleNote) };
    if (payload.action === 'update') {
      savedPayloads.push(clone(payload.patch));
      if (payload.patch.design && ('align' in payload.patch.design || 'fontScale' in payload.patch.design)) {
        const err = new Error('patch.design: Unrecognized key: "align"');
        err.code = 'invalid-input';
        throw err;
      }
      return { note: { ...staleNote, ...payload.patch, revision: 2, updatedAt: '2026-11-23T00:00:00Z' } };
    }
    return {};
  }, 5000);
  await compatModel.refresh();
  compatModel.select('s1');
  await new Promise(r => setTimeout(r, 30));
  compatModel.change('s1', { body: '修改后正文', design: { ...staleNote.design, align: 'center', fontScale: 'large' } });
  const savedOk = await compatModel.save('s1');
  assert.equal(savedOk, true, 'fallback save succeeds cleanly');
  assert.equal(savedPayloads.length, 2);
  assert.equal(savedPayloads[1].body, '修改后正文');
  assert.equal('align' in savedPayloads[1].design, false);
  assert.equal(compatModel.getSnapshot().drafts['s1'].error?.code, 'host-reload-required');
  compatModel.clearDraftError('s1');
  assert.equal(compatModel.getSnapshot().drafts['s1'].error, null);
  compatModel.dispose();
});

test('bilingual zh/en parity and strict Harness CSS theme token enforcement', async () => {
  const zhKeys = Object.keys(dictionaries.zh).sort();
  const enKeys = Object.keys(dictionaries.en).sort();
  assert.deepEqual(zhKeys, enKeys, 'zh and en locale dictionaries must have identical keys');
  const vars = str => [...String(str).matchAll(/\{(\w+)\}/g)].map(m => m[1]).sort();
  for (const key of zhKeys) {
    assert.deepEqual(vars(dictionaries.zh[key]), vars(dictionaries.en[key]), `Placeholder mismatch for locale key: ${key}`);
  }
  const css = await readFile(resolve(ROOT, 'src/style.css'), 'utf8');
  assert.equal(/#[\da-f]{3,8}\b|rgba?\(|hsla?\(/i.test(css), false, 'src/style.css must not contain raw color literals');
});

test('cover style recommendation, explicit publishTime slots, and timed ICS calendar export', () => {
  const sampleNote = { title: '3步掌握 AI 工作流复盘清单', body: '今天拆解一套可直接复用的方法与数据对比。' };
  const singleScore = scoreCoverStyleHeuristic(VISUAL_STYLES[0], sampleNote);
  assert.ok(singleScore >= 68 && singleScore <= 98);
  const rec = recommendCoverStyle(VISUAL_STYLES, sampleNote);
  assert.ok(VISUAL_STYLES.some(s => s.id === rec.bestStyleId));
  assert.ok(rec.bestScore >= 68 && rec.bestScore <= 98);

  const doc = '# 实战课\n\n## 一、要点一\n\n内容一。\n\n## 二、要点二\n\n内容二。';
  const timedEps = splitLongContentToSeries(doc, { count: 2, autoSchedule: true, startDate: '2026-11-24', publishTime: '20:00' });
  assert.equal(timedEps[0].scheduledAt, '2026-11-24 20:00');
  assert.equal(timedEps[1].scheduledAt, '2026-11-26 20:00');

  const ics = buildCalendarIcs([
    { id: 'n-date', platform: 'xiaohongshu', title: '仅日期排期', scheduledAt: '2026-11-24' },
    { id: 'n-time', platform: 'wechat', title: '黄金时段排期', scheduledAt: '2026-11-25 20:00' },
  ]);
  assert.ok(ics.includes('DTSTART;VALUE=DATE:20261124'));
  assert.ok(ics.includes('DTSTART:20261125T200000'));
  assert.ok(ics.includes('DTEND:20261125T203000'));
});

test('inspirationRadarGeometry computes 5 axes, 4 rings, weakestFunnel, and balancePct', () => {
  const geom = inspirationRadarGeometry({
    funnelBalance: { traffic: 3, save: 2, search: 0, trust: 1 },
  }, { total: 10, relevantCount: 4 }, 236);
  assert.equal(geom.axes.length, 5);
  assert.deepEqual(geom.axes.map(a => a.id), ['traffic', 'save', 'search', 'trust', 'hotspots']);
  assert.equal(geom.rings.length, 4);
  assert.equal(geom.weakestFunnel, 'search');
  assert.equal(geom.balancePct, 50);
  assert.ok(geom.polygon.split(' ').length === 5);
  assert.ok(geom.idealPolygon.split(' ').length === 5);

  const emptyGeom = inspirationRadarGeometry({}, {}, 236);
  assert.equal(emptyGeom.weakestFunnel, 'traffic');
  assert.equal(emptyGeom.balancePct, 0);
  assert.equal(emptyGeom.axes[4].count, 0);
});

test('enhanceCreativeBrief expands brief idempotently and DESIGN.md documents all 10 host tokens', async () => {
  const shortRes = enhanceCreativeBrief('独居晚餐省钱思路', {
    platform: 'xiaohongshu',
    account: { audience: '一线城市独居上班族', voice: '幽默接地气', visualStyle: '暖调胶片静物' },
    lang: 'zh',
  });
  assert.equal(shortRes.enhanced, true);
  assert.ok(shortRes.text.includes('独居晚餐省钱思路'));
  assert.ok(shortRes.text.includes('【创作规格】'));
  assert.ok(shortRes.text.includes('一线城市独居上班族'));
  assert.ok(shortRes.added.length >= 4);

  const secondPass = enhanceCreativeBrief(shortRes.text, { platform: 'xiaohongshu', lang: 'zh' });
  assert.equal(secondPass.enhanced, false);
  assert.equal(secondPass.text, shortRes.text);

  const enRes = enhanceCreativeBrief('Remote async standup guide', { platform: 'wechat', lang: 'en' });
  assert.equal(enRes.enhanced, true);
  assert.ok(enRes.text.includes('Creative Spec:'));
  assert.ok(enRes.text.includes('WeChat Official Account'));

  const designMd = await readFile(resolve(ROOT, 'DESIGN.md'), 'utf8');
  for (const tok of [
    '--dsw-alias-bg-base',
    '--dsw-alias-bg-layer-1',
    '--dsw-alias-bg-layer-2',
    '--dsw-alias-border-l2',
    '--dsw-alias-brand-primary',
    '--dsw-alias-label-primary',
    '--dsw-alias-label-secondary',
    '--dsw-alias-state-success-primary',
    '--dsw-alias-state-warn-primary',
    '--dsw-alias-state-error-primary',
  ]) {
    assert.ok(designMd.includes(tok), `DESIGN.md should document ${tok}`);
  }
});

test('engine regression: parseProseMarkdown digest, PATCH deletion, extractWeChatDigest & parseMultiStats', () => {
  const prose = parseProseMarkdown('# 深度复盘\n\n![封面图](slide:1)\n\n---\n\n这是[权威基准报告](https://example.com/bench?id=42)的核心结论，实测延迟下降了一半。', { platform: 'wechat' });
  assert.equal(prose.title, '深度复盘');
  assert.ok(!prose.digest.includes('!['), 'WeChat digest should skip leading image block');
  assert.ok(!prose.digest.includes('https://'), 'WeChat digest should strip markdown link URL');
  assert.ok(prose.digest.includes('权威基准报告'), 'WeChat digest should retain link label');

  const delPatch = parseStudioTurnResponse('[ACTION:PATCH]\n<<< ORIGINAL\n冗余旧段落\n===\n>>>\n已删除冗余段落', {
    currentTitle: '标题',
    currentBody: '开头段落\n\n冗余旧段落\n\n结尾段落',
  });
  assert.equal(delPatch.action, 'patch');
  assert.ok(!delPatch.body.includes('冗余旧段落'));
  assert.ok(delPatch.body.includes('开头段落') && delPatch.body.includes('结尾段落'));

  const wcDigest = extractWeChatDigest('----------------\n\n| 指标 | 数值 |\n| --- | --- |\n\n据[官方白皮书](https://example.com/whitepaper.pdf)披露，今年推理成本降幅远超预期。', '兜底标题');
  assert.ok(!wcDigest.includes('https://'), 'extractWeChatDigest should not leak raw URLs');
  assert.ok(!wcDigest.includes('---'), 'extractWeChatDigest should skip horizontal rules');
  assert.ok(wcDigest.includes('官方白皮书'));

  const stats = parseMultiStats('单日涨幅：+31%（创历史纪录）\n推理成本：-40%\n11天：复职间隔');
  assert.ok(Array.isArray(stats) && stats.length === 3);
  assert.deepEqual(stats[0], { value: '+31%', label: '单日涨幅', note: '创历史纪录' });
  assert.deepEqual(stats[1], { value: '-40%', label: '推理成本', note: '' });
  assert.deepEqual(stats[2], { value: '11天', label: '复职间隔', note: '' });
});

test('engine round-2 regression: computeIdeaBankMetrics, inspirationRadarGeometry, explodeTopicToMatrix, planWeeklySlots & buildCalendarIcs', () => {
  const metrics = computeIdeaBankMetrics([{ status: 'queued', funnel: 'traffic' }], [], null, { weeklyCadence: Number.NaN });
  assert.equal(metrics.runwayWeeks, 1);

  const radar = inspirationRadarGeometry(metrics, {}, 0);
  assert.equal(radar.size, 236);
  assert.ok(!radar.polygon.includes('NaN'));

  const wcMatrix = explodeTopicToMatrix('大模型推理降本', { platform: 'wechat' });
  assert.equal(wcMatrix.length, 8);
  assert.ok(wcMatrix[0].brief.includes('公众号深度长文'));
  assert.ok(!wcMatrix[0].brief.includes('小红书图文'));

  const slots = planWeeklySlots([{ id: 'a' }, { id: 'b' }], {
    cadenceDays: 2,
    startDate: new Date(2026, 11, 9),
    existingDates: ['2026-12-10 20:00'],
  });
  assert.equal(slots[0].scheduledAt, '2026-12-11');

  const ics = buildCalendarIcs([
    { id: 'n1', title: 'ISO Timed', platform: 'wechat', scheduledAt: '2026-12-10T20:30:00' },
    { id: 'n2', title: 'Bad Time', platform: 'xiaohongshu', scheduledAt: '2026-12-11 25:99' },
  ]);
  assert.ok(ics.includes('DTSTART:20261210T203000'));
  assert.ok(ics.includes('DTEND:20261210T210000'));
  assert.ok(ics.includes('DTSTART;VALUE=DATE:20261211'));
});

test('engine round-3 regression: parseMarkdownImport fence safety & editorial Markdown table rendering', async () => {
  const md = [
    '```bash',
    '# not-a-title-comment',
    '#not-a-topic',
    'echo "ok"',
    '```',
    '',
    '# 真实文章标题',
    '',
    '正文第一段说明。',
    '',
    '#真实话题 #工作流',
  ].join('\n');
  const imported = parseMarkdownImport(md);
  assert.equal(imported.title, '真实文章标题');
  assert.ok(imported.body.includes('# not-a-title-comment'), 'comment inside code fence must stay in body');
  assert.ok(imported.body.includes('#not-a-topic'), 'hashtag inside code fence must stay in body');
  assert.deepEqual(imported.topics, ['真实话题', '工作流']);

  const note = {
    id: 'n-table',
    title: '方案对比',
    platform: 'xiaohongshu',
    design: { template: 'black-gold-editorial-v1', palette: ['#101112', '#F4EEDF', '#FFA348'] },
    pages: [
      { id: 'cover', heading: '方案对比', copy: '核心差异', template: 'cover' },
      { id: 'p2', heading: '三维对比', copy: '| 维度 | 方案A | 方案B |\n| :--- | :---: | ---: |\n| 成本 | 12元 | 48元 |\n| 耗时 | 5分钟 | 20分钟 |', template: 'table' },
    ],
  };
  const png = await renderEditorialPage(note, note.pages[1], { pageIndex: 1, totalPages: 2 });
  assert.ok(Buffer.isBuffer(png) && png.length > 1000);
});

test('engine round-4 regression: empty WeChat fences, timeline separator skip & parseJSON stray braces', () => {
  const html = renderWeChatArticleHtml({
    title: '测试',
    body: ':::center\n:::\n\n:::aside\n:::\n\n:::qa\n:::\n\n:::steps\n:::\n\n正文段落。',
  });
  assert.ok(html.includes('正文段落。'));
  assert.ok(!html.includes('border-left:2px solid'), 'empty :::aside should not render');
  assert.ok(!html.includes('margin:26px 12px'), 'empty :::center should not render');

  const tl = parseTimelineItems('2023 | 阶段一 | 起步\n| --- | --- | --- |\n2024 | 阶段二 | 加速');
  assert.ok(Array.isArray(tl) && tl.length === 2);
  assert.ok(!tl.some(n => n.marker.includes('---')));

  const turn = parseStudioTurnResponse('[ACTION:PAGES]\n先说明：{非JSON占位}\n{"mode":"replace","pages":[{"id":"p1","heading":"新标题","copy":"核心要点"}]}', {
    currentTitle: '测试',
    currentPages: [],
  });
  assert.equal(turn.action, 'pages');
  assert.equal(turn.pages.length, 1);
  assert.equal(turn.pages[0].heading, '新标题');
});
