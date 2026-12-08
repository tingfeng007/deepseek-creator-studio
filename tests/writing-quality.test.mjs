import test from 'node:test';
import assert from 'node:assert/strict';
import { getWritingGuide, validatePlan, validateBodyDraft, assembleBody, evaluateDraft, contentHash } from '../src/writing-system.js';

const run = { input: { brief: '为普通上班族整理截图里的待办，说明如何回到原图核对。', materials: '', pageCount: 4, recipe: 'tutorial' }, snapshot: {} };
const plan = () => ({ recipeId: 'tutorial', reader: '普通上班族', situation: '聊天截图分散在相册和消息中', problem: '很难找到下一步要做的事项', promise: '整理出能够核对来源的待办清单', boundary: '日期与负责人仍由本人核对，不让AI猜测缺失信息', sections: [
  { id: 'collect', heading: '选择一组材料', keyPoint: '范围先缩小', action: '选择同一项目的截图并脱敏', example: '假设你在准备周会，只选这一次周会相关通知。', exampleKind: 'hypothetical', sourceIds: [] },
  { id: 'sort', heading: '统一清单字段', keyPoint: '保留来源', action: '要求列出事项、动作、日期和来源', example: '假设一条通知没有日期，把日期列写成待确认。', exampleKind: 'hypothetical', sourceIds: [] },
  { id: 'check', heading: '回到原图核对', keyPoint: '人工判断冲突', action: '逐项核对并保存确认后的清单', example: '假设两张通知时间不同，保留两条来源并询问相关人。', exampleKind: 'hypothetical', sourceIds: [] },
], sources: [] });
const bodyDraft = () => ({ title: '截图待办整理成一页纸', titles: ['截图待办整理成一页纸', '先整理，再决定做什么'], opening: '聊天截图分散在相册和消息里，临时任务又写在便签上。需要执行时，可以先整理出一张带来源的清单，再决定今天从哪里开始。下面只处理同一项目的一组材料，不把整个相册一次交给工具。', blocks: [
  { sectionId: 'collect', text: '先选择同一个项目的截图，按消息出现的顺序排好，裁掉无关对话。涉及姓名、电话或内部信息，先确认工具使用权限并完成脱敏。比如准备一次周会，只放与这次会议有关的通知，保留原图供后面核对。' },
  { sectionId: 'sort', text: '输入材料时，要求按事项、下一步动作、负责人、截止时间和来源整理。可以这样描述任务：“只依据材料，合并重复事项并保留来源，缺少信息标待确认，不补写日期和承诺。”没有负责人时，先留出待确认字段。' },
  { sectionId: 'check', text: '检查清单时，逐条回看原图，重点核对日期、负责人和通知变更。遇到两条说法冲突，不让工具自行选择，先保留两个来源，再找相关人员确认。核对后把清单保存到常用任务工具，有新消息时更新对应条目。' },
], closing: '清单的作用是让下一步更清楚。内容太多时，缩小整理范围，不要为了塞进一页删掉执行条件。先完成一组材料，再判断这套字段是否适合自己的日常安排。', topics: ['信息整理', '待办清单', '职场方法'] });
const candidate = () => {
  const draft = bodyDraft();
  return { title: draft.title, titles: draft.titles, body: assembleBody(draft), topics: draft.topics, pages: [
    { id: 'cover', heading: '截图待办整理成一页纸', copy: '收集、归类、核对，整理出带来源的行动清单。', imagePrompt: 'Warm paper and blank checklist illustration' },
    { id: 'collect', heading: '先选同一项目的材料', copy: '按消息顺序整理截图，裁掉无关对话，先脱敏，再保留原图供核对。', imagePrompt: 'Blank screenshot cards collected into a folder' },
    { id: 'sort', heading: '让清单保留来源', copy: '列出事项、动作、负责人、截止时间与来源。缺少的写待确认，不补写材料里没有的信息。', imagePrompt: 'A paper grid with empty cells and source cards' },
    { id: 'check', heading: '回看原图再执行', copy: '逐项核对日期和通知变更。冲突的保留来源并询问相关人，确认后保存到常用任务工具。', imagePrompt: 'Magnifying glass and a blank checklist' },
  ], design: { style: 'editorial paper', palette: ['#F7F5EF', '#173D32'], template: 'editorial' } };
};
const positiveReview = () => ({ summary: '受控测试的辅助审稿，不代表真实模型质量结论。', checks: ['audience', 'usefulness', 'structure', 'voice', 'claims', 'promise'].map(criterion => ({ criterion, status: 'pass', evidence: '先选择同一个项目的截图', fix: '' })) });
const report = (value, options = {}) => evaluateDraft(value, { run, plan: plan(), critique: positiveReview(), ...options });

test('writing method is a versioned, bounded handbook with genre-specific structures and examples', () => {
  const guide = getWritingGuide();
  assert.equal(guide.version, '1.1.0'); assert.equal(guide.recipes.length, 5);
  assert.equal(new Set(guide.recipes.map(recipe => recipe.id)).size, 5);
  assert.ok(guide.recipes.every(recipe => recipe.criteria.length >= 3 && recipe.example.weak && recipe.example.better));
  assert.equal(guide.limits.maxContentRepairs, 1); assert.equal(guide.limits.maxModelCalls, 7);
});

test('a complete candidate passes deterministic rules without inventing a numerical quality score', () => {
  const value = report(candidate());
  assert.equal(value.decision, 'pass', JSON.stringify(value));
  assert.equal(value.local.passed, value.local.total); assert.equal(value.score, undefined);
  assert.ok(value.limitations.some(item => item.includes('不能证明')));
});

test('planner must ground a quotation in its declared input, not fabricate evidence', () => {
  const value = plan(); value.sources = [{ id: 'fake-source', source: 'materials', quote: '实测效率提升百分之八十' }];
  assert.throws(() => validatePlan(value, run), error => error.code === 'invalid-model-output' && error.message.includes('不存在'));
  value.sources = [{ id: 'actual', source: 'brief', quote: '普通上班族整理截图里的待办' }];
  value.sections[0].sourceIds = ['actual']; value.sections[0].exampleKind = 'supplied';
  assert.equal(validatePlan(value, run).sources[0].id, 'actual');
});

test('a supplied case requires a real source reference; hypothetical examples do not masquerade as experiences', () => {
  const value = plan(); value.sections[0].exampleKind = 'supplied';
  assert.throws(() => validatePlan(value, run), /真实案例没有输入来源/);
  value.sections[0].exampleKind = 'hypothetical'; assert.equal(validatePlan(value, run).sections[0].exampleKind, 'hypothetical');
});

test('planning respects the selected method and requested number of content pages', () => {
  assert.throws(() => validatePlan({ ...plan(), recipeId: 'experience' }, run), /指定的写作方法/);
  const value = plan(); value.sections.pop(); assert.throws(() => validatePlan(value, run), /内页数量/);
});

test('body production cannot silently omit a planned section or duplicate a block', () => {
  const draft = bodyDraft(); draft.blocks[1].sectionId = 'collect';
  assert.throws(() => validateBodyDraft(draft, plan()), /不能重复/);
  const unordered = bodyDraft(); unordered.blocks.reverse();
  assert.deepEqual(validateBodyDraft(unordered, plan()).blocks.map(block => block.sectionId), ['collect', 'sort', 'check']);
});

test('weak, extremely short output is blocked despite a positive model self-assessment', () => {
  const value = candidate(); value.body = '先选择同一个项目的截图。用AI整理，提高效率。';
  const checked = report(value); assert.equal(checked.decision, 'revise');
  assert.ok(checked.local.issues.some(issue => issue.id === 'body-length' && issue.severity === 'block'));
});

test('long, duplicated and unfinished output cannot pass purely by returning correct JSON', () => {
  const long = candidate(); long.body += '说明'.repeat(600);
  assert.ok(report(long).local.issues.some(issue => issue.id === 'body-length' && issue.severity === 'block'));
  const duplicate = candidate(); duplicate.body += '\n\n' + bodyDraft().blocks[0].text;
  assert.ok(report(duplicate).local.issues.some(issue => issue.id === 'no-duplicate-paragraphs'));
  const unfinished = candidate(); unfinished.pages[1].copy = '此处补充具体步骤';
  assert.ok(report(unfinished).local.issues.some(issue => issue.id === 'no-placeholders'));
});

test('page budgets and distinct information tasks are enforced independently from prose review', () => {
  const value = candidate(); value.pages[2].copy = value.pages[1].copy;
  assert.ok(report(value).local.issues.some(issue => issue.id === 'no-duplicate-pages'));
  value.pages[0].copy = '封面文字'.repeat(30);
  assert.ok(report(value).local.issues.some(issue => issue.field === 'pages.0.copy'));
});

test('instructional fill-in prompts are preserved and not mistaken for unfinished output', () => {
  const value = candidate(); value.body += '\n\n示例输入：[粘贴已脱敏材料]，缺失信息标待确认。';
  assert.equal(report(value).local.issues.some(issue => issue.id === 'no-placeholders'), false);
});

test('review with nonexistent citations or empty pass claims becomes human review, never verified quality', () => {
  const critique = positiveReview(); critique.checks[0].evidence = '这句话不在候选稿中'; critique.checks[1].evidence = '';
  const checked = report(candidate(), { critique });
  assert.equal(checked.decision, 'human-review');
  assert.equal(checked.editorial.checks[0].status, 'human');
  assert.equal(checked.local.issues.some(issue => issue.id.startsWith('editorial-')), false, 'subjective review is separate from local checks');
});

test('several genuinely quoted excerpts can be located without discarding an actionable editorial revision', () => {
  const critique = positiveReview();
  critique.checks[0].evidence = '正文写“先选择同一个项目的截图”，并说明“缺少信息标待确认”。';
  critique.checks[1] = { criterion: 'usefulness', status: 'revise', evidence: '“列出事项、动作、负责人、截止时间与来源。”', fix: '补充一个更短的输出示例，帮助读者照着填写。' };
  const checked = report(candidate(), { critique });
  assert.equal(checked.editorial.checks[0].status, 'pass');
  assert.equal(checked.editorial.checks[1].status, 'revise');
  assert.ok(checked.editorial.checks[1].fix.includes('补充一个更短'));
  assert.equal(checked.decision, 'revise');
});

test('one real quote cannot legitimize a fake quote, and an unlocated revision keeps its original suggestion', () => {
  const critique = positiveReview();
  critique.checks[0].evidence = '“先选择同一个项目的截图”；“原文不存在的夸张承诺”。';
  critique.checks[1] = { criterion: 'usefulness', status: 'revise', evidence: '无法定位的总结性引文', fix: '给出输入与输出的对应关系。' };
  const checked = report(candidate(), { critique });
  assert.equal(checked.editorial.checks[0].status, 'human');
  assert.equal(checked.editorial.checks[1].status, 'revise');
  assert.ok(checked.editorial.checks[1].fix.includes('给出输入与输出'));
  assert.ok(checked.editorial.checks[1].fix.includes('人工检查'));
});

test('repeating one review dimension cannot conceal the five missing editorial checks', () => {
  const critique = positiveReview(); critique.checks = Array.from({ length: 6 }, () => critique.checks[0]);
  assert.equal(report(candidate(), { critique }).decision, 'human-review');
});

test('a source found in input still carries an explicit external-fact-verification limitation', () => {
  const value = plan(); value.sources = [{ id: 'input', source: 'brief', quote: '普通上班族整理截图里的待办' }];
  const checked = report(candidate(), { plan: value });
  assert.equal(checked.decision, 'pass');
  assert.ok(checked.local.issues.some(issue => issue.id === 'source-occurrence-only' && issue.severity === 'info'));
  assert.equal(checked.local.passed, checked.local.total);
  assert.ok(checked.limitations.some(item => item.includes('外部事实核验')));
});

test('explicitly denied experience and guarantees do not become affirmative claim warnings', () => {
  for (const sentence of ['本文为虚构演示，不声称亲测效果。', '尚未亲测，效果仍待验证。', '没有任何亲测记录，不能作为推荐依据。', '未经实际亲测，请按示例理解。', '这不是亲测结果。', '不代表实测提升。', '不能保证百分之百有效。', '不保证100%成功。', '不要编造亲测经历。', '不要写成“亲测有效，稳赚不赔”。', '反例：“亲测有效，100%成功”。', '错误示例："亲测有效，100%成功"。']) {
    const value = candidate(); value.body += '\n\n' + sentence;
    const checked = report(value);
    assert.equal(checked.local.issues.some(issue => issue.id === 'claims-signal'), false, sentence);
    assert.equal(checked.decision, 'pass', sentence);
  }
});

test('negation and quoted counterexamples do not hide later positive promises or double negatives', () => {
  for (const sentence of ['我亲测有效。', '我试过这个方法。', '我不是没有亲测。', '并非没有亲测。', '无不亲测。', '没有亲测，但保证有效。', '不声称亲测，不过100%成功。', '反例：“亲测有效”。实际保证成功。', '不要写成“100%成功”，但这次稳赚不赔。', '产品介绍说“亲测有效”。']) {
    const value = candidate(); value.body += '\n\n' + sentence;
    const checked = report(value);
    assert.ok(checked.local.issues.some(issue => issue.id === 'claims-signal' && issue.severity === 'warn' && issue.field === 'body'), sentence);
    assert.equal(checked.decision, 'human-review', sentence);
  }
});

test('hypothetical personal experiences are context, while absolute promises still need review', () => {
  const value = candidate(); value.body += '\n\n假设我试过这个流程，这只是虚构情境。';
  const checked = report(value);
  assert.equal(checked.decision, 'pass');
  assert.ok(checked.local.issues.some(issue => issue.id === 'hypothetical-claim-context' && issue.severity === 'info'));
  assert.equal(checked.local.passed, checked.local.total);
  value.body += '\n\n假设产品保证有效。';
  assert.ok(report(value).local.issues.some(issue => issue.id === 'claims-signal' && issue.severity === 'warn'));
});

test('alternative titles are checked and can supply locatable editorial evidence', () => {
  const value = candidate(), initial = contentHash(value);
  value.titles[0] = '我亲测有效';
  assert.notEqual(contentHash(value), initial);
  const checked = report(value);
  assert.ok(checked.local.issues.some(issue => issue.id === 'claims-signal' && issue.field === 'titles.0'));
  const critique = positiveReview(); critique.checks[0].evidence = '先整理，再决定做什么';
  assert.equal(report(candidate(), { critique }).editorial.checks[0].status, 'pass');
});

test('stable page identities are part of the checked content fingerprint', () => {
  const value = candidate(), initial = contentHash(value);
  value.pages[0].id = 'different-page';
  assert.notEqual(contentHash(value), initial);
});

test('claim diagnostics remain bounded even with many repeated risk expressions', () => {
  const value = candidate(); value.body = '我亲测有效。'.repeat(80);
  const checked = report(value);
  assert.ok(checked.local.issues.filter(issue => issue.id === 'claims-signal').length <= 12);
  assert.notEqual(checked.decision, 'pass');
});

test('checks expire when content changes while image asset attachment does not alter the text report fingerprint', () => {
  const value = candidate(), initial = contentHash(value);
  value.pages[0].assetId = 'local-image'; value.pages[0].rawAssetId = 'local-raw'; value.revision = 25;
  assert.equal(contentHash(value), initial);
  value.pages[1].copy += '增加一个核对条件。'; assert.notEqual(contentHash(value), initial);
});
