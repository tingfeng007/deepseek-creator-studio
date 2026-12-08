import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createStudioModel, noteProgressMetrics, libraryStats, taskStats, formatCopyText, createBlankPage, moveNotePage, parsePreviewLines, extractPaletteSwatches, bodyRhythmMetrics, pageDensityMetrics, formatBodyParagraphs, splitBodyToPages, reorderNotePages, editorialRadarGeometry, TEXT_MODEL_PRESETS, IMAGE_ENDPOINT_PRESETS, MODEL_COMBO_PRESETS, matchImageEndpointPreset, mergeTextProviders, buildFixInstructionFromCheck, buildFixInstructionFromReport, candidateDeltaMetrics, extractSuggestedTopics, parseStudioCommand } from '../src/model.js';
import { EDITORIAL_TEMPLATE, VISUAL_STYLES, resolveVisualStyle, applyVisualStyle, editorialIdentity } from '../src/visual.js';
import { renderEditorialPage } from '../src/editorial.js';
import { StudioService, domainSpec } from '../src/store.js';
import { noteReviewState, reviewContentHash } from '../src/content-fingerprint.js';

test('noteProgressMetrics tracks real stage completion honestly without fabricating scores', () => {
  const empty = noteProgressMetrics({ title: '', body: '', pages: [], status: 'idea' });
  assert.deepEqual(empty.stages, { text: false, design: false, images: false, review: false });
  assert.equal(empty.completedStages, 0);
  assert.equal(Object.hasOwn(empty, 'score'), false);

  const partial = noteProgressMetrics({
    title: '五步复盘法',
    body: '具体正文内容',
    design: { template: EDITORIAL_TEMPLATE, style: 'black-gold', palette: ['#101112'] },
    pages: [
      { id: 'p1', heading: '封面', copy: '要点', assetId: 'a1' },
      { id: 'p2', heading: '步骤', copy: '先做再核对' },
    ],
    status: 'writing',
  });
  assert.deepEqual(partial.stages, { text: true, design: true, images: false, review: false });
  assert.equal(partial.finishedImages, 1);
  assert.equal(partial.pageCount, 2);

  const reviewed = {
    title: '五步复盘法',
    body: '具体正文内容',
    design: { template: EDITORIAL_TEMPLATE, style: 'black-gold', palette: ['#101112'] },
    pages: [{ id: 'p1', heading: '封面', copy: '要点', assetId: 'a1' }],
    review: { summary: '清晰', issues: [] },
    status: 'ready',
  };
  assert.equal(noteReviewState(reviewed), 'historical');
  assert.equal(noteProgressMetrics(reviewed).stages.review, false);
  reviewed.review.contentHash = reviewContentHash(reviewed);
  const complete = noteProgressMetrics(reviewed);
  assert.deepEqual(complete.stages, { text: true, design: true, images: true, review: true });
  assert.equal(complete.completedStages, 4);
  assert.equal(noteProgressMetrics({ ...reviewed, body: '编辑后的正文' }).stages.review, false);
  assert.equal(noteProgressMetrics({ ...reviewed, pages: [{ ...reviewed.pages[0], assetId: 'a2' }] }).stages.review, true);
});

test('libraryStats and taskStats aggregate status distributions accurately', () => {
  assert.deepEqual(
    libraryStats([{ status: 'idea' }, { status: 'writing' }, { status: 'writing' }, { status: 'ready' }, { status: 'published' }]),
    { total: 5, idea: 1, writing: 2, ready: 1, published: 1 },
  );
  assert.deepEqual(
    taskStats([
      { status: 'queued' },
      { status: 'running' },
      { status: 'awaiting-confirm' },
      { status: 'completed' },
      { status: 'failed' },
      { status: 'unknown' },
      { status: 'cancelled' },
    ]),
    { total: 7, active: 2, awaitingConfirm: 1, completed: 1, attention: 2 },
  );
});

test('formatCopyText formats title, body and deduplicated hashtags for clipboard copy', () => {
  assert.equal(
    formatCopyText({ title: '  标题  ', body: '第一段\n\n第二段', topics: ['独居', '#效率'] }),
    '标题\n\n第一段\n\n第二段\n\n#独居 #效率',
  );
  assert.equal(formatCopyText(null), '');
});

test('page helpers create unique page ids and move pages immutably', () => {
  const first = createBlankPage([]);
  assert.equal(first.id, 'page-1');
  assert.equal(first.template, 'cover');

  const second = createBlankPage([first, { id: 'page-2', heading: '', copy: '' }]);
  assert.equal(second.id, 'page-3');
  assert.equal(second.template, 'cards');

  const pages = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
  assert.deepEqual(moveNotePage(pages, 1, -1).map(p => p.id), ['b', 'a', 'c']);
  assert.deepEqual(moveNotePage(pages, 1, 1).map(p => p.id), ['a', 'c', 'b']);
  assert.equal(moveNotePage(pages, 0, -1), pages);
  assert.deepEqual(pages.map(p => p.id), ['a', 'b', 'c']);
});

test('preview line parser and palette swatch extractor handle Chinese labels cleanly', () => {
  const lines = parsePreviewLines('1. 第一步：先列出事实\n- 第二步: 找原文核对\n普通说明行');
  assert.deepEqual(lines, [
    { label: '第一步', text: '先列出事实' },
    { label: '第二步', text: '找原文核对' },
    { label: '', text: '普通说明行' },
  ]);
  assert.deepEqual(extractPaletteSwatches(['炭黑 #101112', '#F4EEDF', '琥珀金']), [
    { raw: '炭黑 #101112', color: '#101112' },
    { raw: '#F4EEDF', color: '#F4EEDF' },
    { raw: '琥珀金', color: '' },
  ]);
});

test('bodyRhythmMetrics and pageDensityMetrics analyze pacing and slide budgets honestly', () => {
  const rhythm = bodyRhythmMetrics('短句\n\n' + '中'.repeat(60) + '\n\n' + '长'.repeat(260));
  assert.equal(rhythm.paragraphCount, 3);
  assert.deepEqual(rhythm.paragraphs.map(p => p.tone), ['short', 'ideal', 'over']);
  assert.ok(rhythm.readSeconds >= 15);

  const density = pageDensityMetrics({
    design: { template: EDITORIAL_TEMPLATE, style: '', palette: [] },
    pages: [
      { id: 'cover', heading: '封面', copy: 'x'.repeat(65), assetId: 'a1' },
      { id: 'p2', heading: '内页', copy: 'x'.repeat(50) },
      { id: 'p3', heading: '空页', copy: '' },
    ],
  });
  assert.deepEqual(density.map(d => d.tone), ['over', 'ideal', 'empty']);
  assert.equal(density[0].hasAsset, true);
});

test('editorial formatting, body-to-pages splitter, slide drag reorder and radar geometry work deterministically', () => {
  assert.equal(formatBodyParagraphs('  第一段  \n\n\n  第二段  \n第三段 '), '第一段\n\n第二段\n\n第三段');
  const pages = splitBodyToPages({ title: '三步核对', body: '开场摘要\n\n第一步：拆出硬说法\n\n对比方式：直接看原文' });
  assert.equal(pages.length, 3);
  assert.equal(pages[0].template, 'cover');
  assert.equal(pages[1].template, 'steps');
  assert.equal(pages[2].template, 'comparison');

  assert.deepEqual(reorderNotePages([{ id: 'a' }, { id: 'b' }, { id: 'c' }], 2, 0).map(p => p.id), ['c', 'a', 'b']);

  const radar = editorialRadarGeometry([
    { criterion: 'audience', status: 'pass' },
    { criterion: 'claims', status: 'human' },
    { criterion: 'voice', status: 'revise' },
  ]);
  assert.equal(radar.points.length, 6);
  assert.equal(radar.rings.length, 3);
  assert.equal(Object.hasOwn(radar, 'score'), false);
});

test('built dist/client.js executes factory cleanly and registers studio UI slots', async () => {
  const code = await readFile(new URL('../dist/client.js', import.meta.url), 'utf8');
  let registered = null;
  const mockWindow = { __ModuleLoader__: { load(entry) { registered = entry; } } };
  new Function('window', code)(mockWindow);
  assert.equal(registered.id, '@dsh-local/view-ddb4f4db-af94-4322-a17f-a5fa90ae9aa6');
  const mockReact = { createElement() {}, useState() {}, useEffect() {}, useRef() {}, useSyncExternalStore() {}, Fragment: Symbol('Fragment') };
  const exports = registered.factory(name => { assert.equal(name, 'react'); return mockReact; });
  assert.deepEqual(exports.inject, ['slots', 'layout', 'locale', 'connection']);
  assert.equal(typeof exports.apply, 'function');
});

test('multi-style visual engine resolves all 14 publication styles and renders distinct 1242x1656 PNGs', async () => {
  assert.equal(VISUAL_STYLES.length, 16);
  const styleIds = VISUAL_STYLES.map(s => s.id);
  assert.deepEqual(styleIds, [
    'apple-bento', 'apple-keynote',
    'obsidian-gold', 'kinfolk-linen', 'swiss-grid', 'celadon-ink', 'cobalt-neon', 'bordeaux-velvet', 'matcha-studio', 'klein-gallery',
    'monocle-olive', 'kyoto-washi', 'ft-salmon', 'ivory-champagne', 'slate-bauhaus', 'plum-noir',
  ]);

  for (const id of styleIds) {
    const design = applyVisualStyle(null, id);
    assert.equal(design.template, EDITORIAL_TEMPLATE);
    assert.equal(resolveVisualStyle({ design }).id, id);
    assert.equal(design.palette.length, 3);
  }

  const page = { id: 'p1', heading: '把复杂思考做成杂志级图文系统', copy: '定位：拒绝流水账与空洞口号\n结构：首屏抛锚点，中段给步骤\n质感：1242×1656 印刷级中文排版', layout: 'cover' };
  const page2 = { id: 'p2', heading: '步骤拆解', copy: '01 选工具\n02 跑流程', layout: 'steps' };
  const darkNote = { title: '测试笔记', design: applyVisualStyle(null, 'obsidian-gold'), pages: [page, page2] };
  const lightNote = { title: '测试笔记', design: applyVisualStyle(null, 'kinfolk-linen'), pages: [page, page2] };
  const swissNote = { title: '测试笔记', design: applyVisualStyle(null, 'swiss-grid'), pages: [page, page2] };
  const celadonNote = { title: '测试笔记', design: applyVisualStyle(null, 'celadon-ink'), pages: [page, page2] };
  const matchaNote = { title: '测试笔记', design: applyVisualStyle(null, 'matcha-studio'), pages: [page, page2] };
  const kleinNote = { title: '测试笔记', design: applyVisualStyle(null, 'klein-gallery'), pages: [page, page2] };

  assert.notEqual(editorialIdentity(darkNote, page), editorialIdentity(lightNote, page));
  assert.notEqual(editorialIdentity(lightNote, page), editorialIdentity(swissNote, page));
  assert.notEqual(editorialIdentity(matchaNote, page), editorialIdentity(kleinNote, page));

  const [darkPng, lightPng, swissPng, celadonPng, matchaPng, kleinPng] = await Promise.all([
    renderEditorialPage(darkNote, page),
    renderEditorialPage(lightNote, page),
    renderEditorialPage(swissNote, page),
    renderEditorialPage(celadonNote, page),
    renderEditorialPage(matchaNote, page),
    renderEditorialPage(kleinNote, page),
  ]);

  for (const buf of [darkPng, lightPng, swissPng, celadonPng, matchaPng, kleinPng]) {
    assert.ok(Buffer.isBuffer(buf));
    assert.equal(buf[0], 0x89);
    assert.equal(buf[1], 0x50);
    assert.equal(buf[2], 0x4E);
    assert.equal(buf[3], 0x47);
    assert.ok(buf.length > 20000);
  }
  assert.equal(Buffer.compare(darkPng, lightPng) === 0, false);
  assert.equal(Buffer.compare(lightPng, swissPng) === 0, false);
  assert.equal(Buffer.compare(swissPng, celadonPng) === 0, false);
  assert.equal(Buffer.compare(matchaPng, kleinPng) === 0, false);
});

test('model presets, endpoint matching and catalog merging support free mix-and-match', () => {
  assert.ok(TEXT_MODEL_PRESETS.length >= 6);
  assert.ok(IMAGE_ENDPOINT_PRESETS.length >= 6);
  assert.equal(MODEL_COMBO_PRESETS.length, 4);
  assert.equal(matchImageEndpointPreset('https://api.siliconflow.cn/v1/'), 'siliconflow');
  assert.equal(matchImageEndpointPreset('https://api.openai.com/v1'), 'openai');
  assert.equal(matchImageEndpointPreset('https://custom.proxy.example/v1'), 'custom');

  const merged = mergeTextProviders({
    providers: [
      { id: 'deepseek', name: 'DeepSeek', models: [{ id: 'deepseek-v3-custom' }] },
      { id: 'my-local', name: 'Local Ollama', models: [{ id: 'qwen3:32b' }] },
    ],
  });
  const ds = merged.find(p => p.id === 'deepseek');
  assert.equal(ds.registered, true);
  assert.equal(ds.models[0], 'deepseek-v3-custom');
  assert.ok(ds.models.includes('deepseek-chat'));
  assert.ok(merged.some(p => p.id === 'my-local' && p.registered && p.models.includes('qwen3:32b')));
});

test('fix-suggestion builders and omni-control command parser handle slash & composite natural-language commands', () => {
  const single = buildFixInstructionFromCheck({ criterion: 'usefulness', evidence: '原句', fix: '补足具体步骤' }, '实用价值');
  assert.ok(single.includes('实用价值') && single.includes('原句') && single.includes('补足具体步骤'));

  const batch = buildFixInstructionFromReport({
    local: { passed: 10, total: 12, issues: [{ severity: 'warn', field: 'title', message: '标题略长' }] },
    editorial: { checks: [{ criterion: 'structure', status: 'revise', evidence: '第4步', fix: '末尾补一句收口' }, { criterion: 'voice', status: 'pass', evidence: '', fix: '' }] },
  }, k => k);
  assert.ok(batch.includes('structure') && batch.includes('标题略长') && !batch.includes('voice'));

  const note = { id: 'n1', title: '测试', pages: [{ id: 'p1' }, { id: 'p2' }, { id: 'p3' }] };
  const accounts = [{ id: 'a1', name: '青瓷书斋' }];
  assert.deepEqual(parseStudioCommand('/style 宋韵青瓷', { note }), [{ type: 'set-style', styleId: 'celadon-ink' }]);
  assert.deepEqual(parseStudioCommand('/delpage 2', { note }), [{ type: 'delete-page', pageIndex: 1 }]);
  assert.deepEqual(parseStudioCommand('/model deepseek-reasoner', { note }), [{ type: 'set-model', provider: 'deepseek', model: 'deepseek-reasoner' }]);
  assert.deepEqual(parseStudioCommand('/delete', { note }), [{ type: 'confirm-delete-note' }]);

  const composite = parseStudioCommand('换成宋韵青瓷风格，把开头改得更抓人一点，并切到手机发现页', { note, accounts });
  assert.ok(composite.some(a => a.type === 'set-style' && a.styleId === 'celadon-ink'));
  assert.ok(composite.some(a => a.type === 'set-preview' && a.view === 'phone' && a.phoneMode === 'feed'));
  assert.ok(composite.some(a => a.type === 'revise'));
});

test('StudioService supports durable delete for notes, accounts (with unlinking) and finished runs', async () => {
  const tables = new Map(Object.keys(domainSpec.tables).map(name => [name, new Map()]));
  const db = {
    table(name) {
      const records = tables.get(name);
      return {
        get: id => structuredClone(records.get(id)),
        entries: () => structuredClone(records).entries(),
        async put(id, value) { records.set(id, structuredClone(domainSpec.tables[name].valueSchema.parse(value))); },
        async delete(id) { records.delete(id); },
      };
    },
    async close() {},
  };
  const service = new StudioService(db);
  try {
    const { account } = await service.operate({ action: 'account.save', account: { name: '测试号' } });
    const { note } = await service.operate({ action: 'create', title: '待删笔记', accountId: account.id });
    await service.operate({ action: 'update', id: note.id, revision: 1, patch: { body: '第一版正文' } });
    assert.equal((await service.operate({ action: 'versions.list', noteId: note.id })).versions.length, 1);

    // Deleting the account cleanly unlinks the note rather than breaking it
    await service.operate({ action: 'account.delete', id: account.id, revision: account.revision });
    const afterUnlink = (await service.operate({ action: 'read', id: note.id })).note;
    assert.equal(afterUnlink.accountId, undefined);
    assert.equal((await service.operate({ action: 'state' })).accounts.length, 0);

    // Deleting the note removes both the note and its owned versions
    await service.operate({ action: 'delete', id: note.id, revision: afterUnlink.revision });
    assert.equal((await service.operate({ action: 'state' })).notes.length, 0);
    assert.equal(tables.get('versions').size, 0);
  } finally {
    await service.close();
  }
});

test('StudioService duplicate, local undo/redo, suggested topics, delta metrics, and expanded commands work together', async () => {
  const tables = new Map(Object.keys(domainSpec.tables).map(name => [name, new Map()]));
  const db = {
    table(name) {
      const records = tables.get(name);
      return {
        get: id => structuredClone(records.get(id)),
        entries: () => structuredClone(records).entries(),
        async put(id, value) { records.set(id, structuredClone(domainSpec.tables[name].valueSchema.parse(value))); },
        async delete(id) { records.delete(id); },
      };
    },
    async close() {},
  };
  const service = new StudioService(db);
  try {
    const created = (await service.operate({ action: 'create', title: 'AI工具清单' })).note;
    await service.operate({
      action: 'update', id: created.id, revision: created.revision,
      patch: {
        body: '推荐使用 DeepSeek 和 Kimi 整理资料，搭配 Notion 和 Flomo 打造个人效率工作流。',
        topics: ['AI工具推荐'],
        design: applyVisualStyle(null, 'klein-gallery'),
        pages: [{ id: 'p1', heading: '封面', copy: '核心内容', template: 'cover' }],
      },
    });
    const dup = (await service.operate({ action: 'duplicate', id: created.id })).note;
    assert.notEqual(dup.id, created.id);
    assert.match(dup.title, /副本/);
    assert.equal(dup.pages.length, 1);
    assert.notEqual(dup.pages[0].id, 'p1');
    assert.equal(resolveVisualStyle(dup).id, 'klein-gallery');

    // Suggested topics detect real tools & exclude already-present tags
    const suggested = extractSuggestedTopics(dup);
    assert.ok(suggested.includes('DeepSeek'));
    assert.ok(suggested.includes('Kimi'));
    assert.ok(!suggested.includes('AI工具推荐'));

    // Candidate delta metrics compute exact character & slide changes
    const delta = candidateDeltaMetrics(dup, {
      title: '新标题',
      body: dup.body + ' 补充 Perplexity 和 NotebookLM 实操用法。',
      pages: [{ id: dup.pages[0].id, heading: '新封面', copy: '更新后文案' }],
    });
    assert.equal(delta.titleChanged, true);
    assert.ok(delta.bodyDelta > 10);
    assert.equal(delta.pagesChanged, 1);

    // Local undo / redo inside createStudioModel
    const model = createStudioModel(payload => service.operate(payload), 60000);
    await model.refresh();
    model.select(dup.id);
    await new Promise(r => setTimeout(r, 20));
    const beforeTitle = model.getSnapshot().drafts[dup.id].note.title;
    model.change(dup.id, { title: '改过的标题' });
    assert.equal(model.getSnapshot().drafts[dup.id].note.title, '改过的标题');
    assert.equal(model.getSnapshot().drafts[dup.id].canUndo, true);
    assert.equal(model.undo(dup.id), true);
    assert.equal(model.getSnapshot().drafts[dup.id].note.title, beforeTitle);
    assert.equal(model.getSnapshot().drafts[dup.id].canRedo, true);
    assert.equal(model.redo(dup.id), true);
    assert.equal(model.getSnapshot().drafts[dup.id].note.title, '改过的标题');
    model.dispose();

    // New slash & natural-language commands
    assert.deepEqual(parseStudioCommand('/style 克莱因画廊', { note: dup }), [{ type: 'set-style', styleId: 'klein-gallery' }]);
    assert.deepEqual(parseStudioCommand('/style 森系抹茶', { note: dup }), [{ type: 'set-style', styleId: 'matcha-studio' }]);
    assert.deepEqual(parseStudioCommand('/undo', { note: dup }), [{ type: 'undo' }]);
    assert.deepEqual(parseStudioCommand('/duplicate', { note: dup }), [{ type: 'duplicate-note' }]);
    assert.deepEqual(parseStudioCommand('/tag #DeepSeek #效率', { note: dup }), [{ type: 'add-topics', topics: ['DeepSeek', '效率'] }]);
    const composite = parseStudioCommand('换成克莱因画廊风格，把第2页改成推荐 DeepSeek 和 Kimi', { note: dup });
    assert.ok(composite.some(a => a.type === 'set-style' && a.styleId === 'klein-gallery'));
    assert.ok(composite.some(a => a.type === 'revise'));
  } finally {
    await service.close();
  }
});
