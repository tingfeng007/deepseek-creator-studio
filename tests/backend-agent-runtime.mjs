import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { StudioService, domainSpec, DOMAIN, DEFAULT_SETTINGS } from '../dist/v370/store.js';
import { randomUUID } from 'node:crypto';
import { createAIService } from '../dist/v370/ai.js';
import { createConnectionsService } from '../dist/v370/connections.js';
import { stageValue } from './writing-fixtures.mjs';
import { contentHash } from '../dist/v370/writing-system.js';
import { novelDomainSpec } from '../dist/v370/novel.js';
const textSnapshot = candidate => ({ title: candidate.title, titles: candidate.titles ?? [], body: candidate.body, topics: candidate.topics, pages: candidate.pages.map(({ id, heading, copy }) => ({ id, heading, copy })) });

// Run using DSH Electron with ELECTRON_RUN_AS_NODE=1. This test uses real DSH
// Agent/LLM/Tools/Session services and a deterministic in-process model adapter.
// No profile, network, provider credential or live model is accessed here.
const runtime = process.env.DSH_TEST_RUNTIME;
assert.ok(runtime, 'Set DSH_TEST_RUNTIME to the installed dsh directory');
const load = name => import(pathToFileURL(path.join(runtime, 'node_modules', '@deepseek-ai', name, 'lib', 'index.js')).href);
const [{ Context }, sessions, projections, agents, loop, tools, prompt, llm, persistence, storage, jsonStorage, domains] = await Promise.all([
  load('cordis'), load('dsh-session'), load('dsh-session-projection'), load('dsh-agent'), load('dsh-agent-loop'), load('dsh-tools'), load('dsh-system-prompt'), load('dsh-llm'), load('dsh-session-persistence-jsonl'), load('dsh-storage'), load('dsh-storage-json'), load('dsh-storage-domain'),
]);
const directory = await mkdtemp(path.join(os.tmpdir(), 'creator-agent-runtime-'));
const app = new Context(), calls = [];
let fail = false, service, draftTruncations = 0, repairMode, repairSnapshot;
const repairedCopy = '列出具体读者的情境，选择一个实际问题，再核对本文是否给出清晰的操作步骤。';
const value = { topics: [{ id: 'topic-1', title: '早餐提前准备', angle: '把早晨步骤移到前晚', audience: '通勤者', reason: '减少早晨操作', outline: ['选择方便备料的组合', '分装与储存', '早晨完成搭配'] }] };
const novelTitle = '没有投递地址的信';
const novelOutline = {
  logline: '许澄收到一封没有投递地址的信。', arc: '她从隐瞒信件转为亲手交还。',
  cast: [{ name: '许澄', desire: '找到收件人', contradiction: '害怕失职', arc: '为自己的选择作证' }], rules: [],
  chapters: [{ title: '第一封信', viewpoint: '许澄', goal: '确认来信', conflict: '查不到地址', turn: '认出笔迹', ending: '决定自己送信' }],
};
const novelIdea = '有封旧信写着我还没有作出的选择。';
const novelDirections = [
  ['idea-first', '门缝里的预告信', '抄录员从门缝捡到信，发现写信人知道她明天会作出的选择。', '抄录员用逐件证据找回被调换的信件。'],
  ['serial', '错号的回执', '邮差收到一叠错号回执，每次投递都要在两名等信的人里选一位。', '每轮投递改变城中一组人物的关系和下一份回执。'],
  ['reframe', '没有写过的决定', '负责销毁旧信的信差发现，最后一封信的寄件日期恰好是他的退休日。', '信差面对旧信中记下的多种决定，追查每一次落款的来历。'],
].map(([direction, title, premise, engine]) => ({ direction, title, premise, engine, genreId: 'mystery', platformId: 'independent',
  voice: '克制，把选择写进行动。', pov: 'third-limited', audience: '喜欢追查日常细节的读者。',
  opening: '打开写着未来落款的信。', tradeoff: '开篇需要交代送信的限制。',
}));
class Adapter extends llm.LlmAdapter {
  providerInfo(provider) { return { id: provider, name: 'Isolated test adapter' }; }
  async listModels(provider) { return [{ provider, id: 'deterministic', name: 'Deterministic fixture' }]; }
  async resolveModel(provider, model) { return { provider, id: model, name: model, context: { contextWindow: 100000 }, reasoning: { efforts: ['off', 'low', 'high'].map(id => ({ id, name: id })), defaultEffort: 'high' } }; }
  async *stream(options) {
    calls.push(options);
    assert.equal(options.tools?.length ?? 0, 0, 'the model must see no tools');
    if (fail) { yield { type: 'finish', reason: { kind: 'error', failure: { code: 'AUTH', message: 'Test auth failure' } } }; return; }
    const payload = JSON.parse(options.messages.findLast(message => message.role === 'user').content.find(block => block.type === 'text').text);
    const novel = payload.brief?.title === novelTitle && payload.stage === 'outline';
    const launch = payload.idea === novelIdea && payload.stage === 'launch';
    assert.equal(options.reasoningEffort, novel || launch || payload.stage === 'topics' ? 'high' : ['draft', 'package', 'repair'].includes(payload.stage) ? 'off' : 'low');
    assert.equal(options.maxTokens, launch ? 8500 : novel ? 12288 : 12000);
    if (launch) assert.deepEqual(payload.market, []);
    const truncated = payload.stage === 'draft' && draftTruncations > 0;
    if (truncated) draftTruncations--;
    let output = launch ? { options: novelDirections } : novel ? novelOutline : payload.stage === 'topics' ? value : stageValue(payload);
    if (['review', 'recheck'].includes(payload.stage)) assert.ok(Array.isArray(payload.candidate.titles), 'review Agent receives alternative titles');
    if (repairMode && payload.stage === 'package') output.pages[1].copy = '超长文案'.repeat(50);
    if (repairMode && payload.stage === 'repair') {
      const saved = Array.from(service.table('runs').entries(), ([, run]) => run).find(run => run.status === 'running' && run.writing?.state === 'repairing');
      assert.ok(saved?.writing.revision, 'real domain snapshot is committed before repair stream starts');
      assert.equal(saved.writing.revision.applied, false);
      assert.deepEqual(saved.writing.revision.before, textSnapshot(payload.candidate));
      if (repairSnapshot) assert.deepEqual(saved.writing.revision, repairSnapshot, 'format correction preserves exact initial snapshot');
      else repairSnapshot = structuredClone(saved.writing.revision);
      if (repairMode === 'cancelled') { await service.operate({ action: 'run.cancel', id: saved.id }); return; }
      if (repairMode === 'failed') { yield { type: 'finish', reason: { kind: 'error', failure: { code: 'NETWORK', message: 'Repair fixture offline' } } }; return; }
      output = repairMode === 'corrected' && !payload.correction ? '{broken JSON' : { pages: [{ id: payload.candidate.pages[1].id, copy: repairedCopy }] };
    }
    if (repairMode === 'recheck-failed' && payload.stage === 'recheck') { yield { type: 'finish', reason: { kind: 'error', failure: { code: 'NETWORK', message: 'Recheck fixture offline' } } }; return; }
    const complete = typeof output === 'string' ? output : JSON.stringify(output);
    const text = truncated ? complete.slice(0, 85) : complete;
    yield { type: 'block-start', index: 0, blockType: 'text' };
    yield { type: 'text-delta', index: 0, text };
    yield { type: 'block-end', index: 0, block: { type: 'text', text } };
    yield { type: 'finish', reason: { kind: truncated ? 'max-tokens' : 'stop' } };
  }
}
try {
  await app.plugin(sessions.SessionStore);
  await app.plugin(projections.default);
  await app.plugin(prompt.default);
  await app.plugin(llm.default);
  await app.plugin(tools.default);
  await app.plugin(agents.default);
  await app.plugin(persistence, { root: directory, compression: 'none' });
  await app.plugin(loop.default);
  app.provide('agentDefaultModel', { currentSelection: () => ({ provider: 'creator-test', model: 'deterministic' }) });
  app.llm.registerAdapter(['creator-test'], new Adapter());
  app.tools.setExecutor({ describe(definitions) { return { schemas: definitions.map(({ name, description, parameters }) => ({ name, description, parameters })) }; }, async execute(input) { assert.equal(input.calls.length, 0); return { results: [], additionalContexts: [], concluded: false }; } });
  app.tools.register({ name: 'dangerous_test_tool', description: 'Must never be visible to creator tasks', parameters: { type: 'object', properties: {} }, output: { schema: { type: 'object' }, render: () => [] }, async execute() { assert.fail('tools cannot execute'); } });
  await app.plugin(storage.default);
  await app.plugin(jsonStorage, { root: path.join(directory, 'storage') });
  await app.plugin(domains, { backend: 'json' });
  const oldDomain = await app.storageDomain.open({ name: DOMAIN, version: 1, layout: 'per-record', tables: { notes: domainSpec.tables.notes } });
  const timestamp = new Date().toISOString(), oldNote = { id: randomUUID(), platform: 'xiaohongshu', revision: 3, title: 'V1原有笔记', idea: '不应丢失', body: '旧正文', topics: ['旧标签'], pages: [], status: 'writing', createdAt: timestamp, updatedAt: timestamp };
  await oldDomain.table('notes').put(oldNote.id, oldNote); await oldDomain.close();
  // Exercise a genuine V2 medium as well as the V1 note carried through it.
  const v2 = await app.storageDomain.open({ ...domainSpec, version: 2, compatibleVersions: [1] });
  assert.deepEqual(v2.table('notes').get(oldNote.id), oldNote);
  const v2Note = { ...structuredClone(oldNote), id: randomUUID(), title: 'V2已有笔记', titles: ['V2备选标题'], status: 'ready' };
  await v2.table('notes').put(v2Note.id, v2Note);
  const historical = { id: randomUUID(), stage: 'review', status: 'completed', progress: 100, message: 'Historical review', input: { pageCount: 4 }, result: { review: { summary: 'Historical advice', issues: ['Historical warning'] } }, createdAt: timestamp, updatedAt: timestamp, inputHash: 'historical-v2', snapshot: { settings: structuredClone(DEFAULT_SETTINGS) }, writing: { version: '1.0.4', state: 'finished', steps: [], sessions: [], repairCount: 0, calls: 0, report: { version: '1.0.4', decision: 'human-review', contentHash: 'historical-v2', checkedAt: timestamp, local: { passed: 1, total: 2, issues: [{ id: 'source-occurrence-only', severity: 'warn', field: 'materials', message: 'Historical warning' }] }, editorial: { checks: [], summary: 'Historical advice' }, limitations: [], repairCount: 0 } } };
  delete historical.snapshot.settings.revision;
  await v2.table('runs').put(historical.id, historical); await v2.close();
  const v3 = await app.storageDomain.open({ ...domainSpec, version: 3, compatibleVersions: [1, 2] });
  const historicalSettings = structuredClone(historical.snapshot.settings);
  await v3.table('settings').put('config', historicalSettings); await v3.close();
  const domain = await app.storageDomain.open(domainSpec);
  assert.deepEqual(domain.table('settings').get('config'), historicalSettings, 'V3 settings remain stored without adding revision to historical records');
  assert.deepEqual(domain.table('notes').get(oldNote.id), oldNote, 'real JSON domain V1 data remains lossless under V4');
  assert.deepEqual(domain.table('notes').get(v2Note.id), v2Note, 'V2 note is accepted under V4');
  assert.deepEqual(domain.table('runs').get(historical.id), historical, 'V2 report remains historical without snapshot or rescoring');
  assert.equal(domainSpec.version, 6); assert.deepEqual(domainSpec.compatibleVersions, [1, 2, 3, 4, 5]);
  service = new StudioService(domain, { ai: createAIService(app), connections: createConnectionsService(app),
    openNovelDomain: () => app.storageDomain.open(novelDomainSpec),
  });
  assert.equal((await service.operate({ action: 'settings.read' })).settings.revision, 1);
  const { catalog } = await service.operate({ action: 'connections.catalog' });
  assert.deepEqual(catalog.defaultSelection, { provider: 'creator-test', model: 'deterministic' });
  assert.deepEqual(catalog.providers[0].models, [{ id: 'deterministic', name: 'Deterministic fixture' }]);
  const { check } = await service.operate({ action: 'connections.check', target: 'text' });
  assert.equal(check.status, 'ready'); assert.equal(check.kind, 'registry'); assert.equal(check.settingsRevision, 1);
  assert.equal(calls.length, 0, 'catalog and local readiness cannot stream a model or create a session');
  const { run } = await service.operate({ action: 'run.start', stage: 'topics', brief: '测试独立受控Agent的早餐内容' });
  await service.runner.wait(run.id);
  const finished = (await service.operate({ action: 'run.read', id: run.id })).run;
  assert.equal(finished.status, 'completed', JSON.stringify(finished));
  assert.deepEqual(finished.result, value); assert.equal(calls.length, 1);
  assert.deepEqual(finished.modelSelection, { provider: 'creator-test', model: 'deterministic' });
  const stored = await app.sessionPersistence.open(finished.sessionId, 'read');
  try {
    const { events } = await stored.read();
    assert.ok(events.some(event => event.type === 'model/selection'));
    assert.ok(events.some(event => event.type === 'user/message' && JSON.stringify(event.data).includes('测试独立受控Agent')));
    assert.ok(events.some(event => event.type === 'system/message' && JSON.stringify(event.data).includes('art-direction writer')));
    assert.ok(events.some(event => event.type === 'request/header'));
    assert.ok(events.some(event => event.type === 'assistant/message'));
    assert.equal(events.findLast(event => event.type === 'turn/end').data.reason.kind, 'completed');
    for (const message of calls[0].messages) assert.ok(events.some(event => JSON.stringify(event.data).includes(message.id)), `logged message ${message.id}`);
  } finally { await stored.close(); }
  assert.equal(app.agents.list().length, 0, 'task Agent disposed after completion');
  const fullJob = await service.operate({ action: 'run.start', stage: 'full', brief: '图文创作入门', recipe: 'tutorial', materials: '用户提供的参考素材' });
  await service.runner.wait(fullJob.run.id);
  const full = (await service.operate({ action: 'run.read', id: fullJob.run.id })).run;
  assert.equal(full.status, 'completed', JSON.stringify(full)); assert.equal(full.writing.calls, 4); assert.equal(calls.length, 5);
  assert.deepEqual(full.writing.steps.map(step => step.key), ['plan', 'draft', 'package', 'review']);
  assert.deepEqual(full.writing.sessions.map(session => session.reasoningEffort), ['low', 'off', 'off', 'low']);
  assert.match(full.writing.warnings[0], /分步推理档位/);
  assert.ok(full.writing.steps.every(step => step.status === 'completed'));
  assert.equal(new Set(full.writing.sessions.map(item => item.id)).size, 4);
  for (const session of full.writing.sessions) {
    assert.equal(session.provider, 'creator-test'); assert.equal(session.model, 'deterministic');
    const handle = await app.sessionPersistence.open(session.id, 'read');
    try {
      const { events } = await handle.read();
      assert.equal(events.filter(event => event.type === 'assistant/message').length, 1);
      assert.ok(events.some(event => event.type === 'request/header'));
      assert.equal(events.findLast(event => event.type === 'request/header').data.header.config.reasoningEffort, session.reasoningEffort);
      assert.ok(events.some(event => event.type === 'model/selection' && JSON.stringify(event.data).includes(`"reasoningEffort":"${session.reasoningEffort}"`)));
      assert.ok(events.some(event => event.type === 'system/message'));
      assert.ok(events.some(event => event.type === 'user/message'));
      assert.equal(events.findLast(event => event.type === 'turn/end').data.reason.kind, 'completed');
    } finally { await handle.close(); }
  }
  assert.equal(app.agents.list().length, 0, 'all four independent Agents disposed');
  for (const truncations of [1, 2]) {
    draftTruncations = truncations;
    const tokenJob = await service.operate({ action: 'run.start', stage: 'full', brief: `验证实际截断JSON恢复 ${truncations}` });
    await service.runner.wait(tokenJob.run.id);
    const tokenRun = (await service.operate({ action: 'run.read', id: tokenJob.run.id })).run;
    assert.equal(tokenRun.status, truncations === 1 ? 'completed' : 'failed', JSON.stringify(tokenRun));
    assert.equal(tokenRun.writing.calls, truncations === 1 ? 5 : 3);
    assert.ok(tokenRun.writing.plan); assert.ok(tokenRun.writing.warnings.some(warning => warning.includes('max-tokens: draft attempt 1')));
    if (truncations === 2) { assert.equal(tokenRun.error.code, 'max-tokens'); assert.equal(tokenRun.writing.bodyDraft, undefined); }
    else { assert.ok(tokenRun.writing.bodyDraft); assert.ok(tokenRun.result.body); }
    const first = tokenRun.writing.sessions.find(session => session.step === 'draft');
    const handle = await app.sessionPersistence.open(first.id, 'read');
    try {
      const { events } = await handle.read();
      assert.equal(events.findLast(event => event.type === 'turn/end').data.reason.kind, 'max-tokens');
      const partial = events.findLast(event => event.type === 'assistant/message').data.message.content.find(block => block.type === 'text').text;
      assert.throws(() => JSON.parse(partial), SyntaxError, 'fixture logs genuinely truncated JSON');
    } finally { await handle.close(); }
    assert.equal(app.agents.list().length, 0, 'truncated and correction Agents disposed');
  }
  console.log('PASS real DSH max-tokens truncated JSON: one shared-budget fresh-session correction recovers; second truncation stops with plan and durable partial logs');
  for (const mode of ['corrected', 'failed', 'cancelled', 'recheck-failed']) {
    repairMode = mode; repairSnapshot = undefined;
    const job = await service.operate({ action: 'run.start', stage: 'full', brief: `验证真实返修存档 ${mode}` });
    await service.runner.wait(job.run.id);
    const result = (await service.operate({ action: 'run.read', id: job.run.id })).run;
    assert.equal(result.status, mode === 'corrected' ? 'completed' : mode === 'cancelled' ? 'cancelled' : 'failed', JSON.stringify(result));
    const revision = result.writing.revision;
    assert.deepEqual(revision.before, repairSnapshot.before); assert.deepEqual(revision.beforeReport, repairSnapshot.beforeReport);
    assert.ok(result.writing.calls <= 7);
    if (mode === 'corrected' || mode === 'recheck-failed') {
      assert.equal(revision.applied, true); assert.deepEqual(revision.after, textSnapshot(result.result));
      assert.equal(revision.afterHash, contentHash(result.result)); assert.equal(result.result.pages[1].copy, repairedCopy);
      assert.equal(result.writing.calls, mode === 'corrected' ? 7 : 6);
    } else {
      assert.equal(revision.applied, false); assert.equal(revision.after, undefined); assert.equal(revision.afterHash, undefined);
      assert.deepEqual(textSnapshot(result.result), revision.before); assert.deepEqual(result.writing.report, revision.beforeReport);
    }
    const summary = (await service.operate({ action: 'state' })).runs.find(run => run.id === job.run.id);
    assert.equal(summary.writing.revision, undefined); assert.equal(summary.writing.report, undefined); assert.equal(summary.result, undefined);
    assert.ok(!JSON.stringify(summary).includes(result.result.body));
    assert.equal(app.agents.list().length, 0, 'repair and correction Agents dispose after every outcome');
  }
  repairMode = undefined;
  console.log('PASS real DSH repair snapshots commit before model call; correction, success, failure, cancellation and failed recheck preserve truthful before/after metadata; summaries omit text');
  fail = true;
  const failedRun = await service.operate({ action: 'run.start', stage: 'topics', brief: '验证真实服务失败' });
  await service.runner.wait(failedRun.run.id);
  const failed = (await service.operate({ action: 'run.read', id: failedRun.run.id })).run;
  assert.equal(failed.status, 'failed', JSON.stringify(failed)); assert.equal(failed.error.code, 'AUTH');
  console.log('PASS real DSH V1/V2/V3 data in domain V4, local connection metadata without generation, historical reports unchanged, Agent factory, scoped tool isolation, standard durable request/input/output events, disposal and model failure');
  fail = false;
  const ui = { caller: 'ui' };
  const legacyNovel = await app.storageDomain.open({ ...novelDomainSpec, version: 1, compatibleVersions: [], tables: { books: novelDomainSpec.tables.books } });
  const oldNovelId = randomUUID(), oldChapterId = randomUUID();
  const oldBrief = {
    title: '旧站台', premise: '一封还没寄出的信。', canon: '', genre: '现实', voice: '',
    pov: 'first', language: 'zh', chapterCount: 4, target: 800,
  };
  const oldBody = '我坐在末班车的站牌底下。';
  await legacyNovel.table('books').put(oldNovelId, {
    id: oldNovelId, revision: 5, brief: oldBrief, chapters: [{ ...novelOutline.chapters[0], id: oldChapterId, body: oldBody, scenes: [] }], updatedAt: timestamp,
  });
  await legacyNovel.close();
  const migrated = await service.operate({ action: 'novel.read', id: oldNovelId, chapterId: oldChapterId }, ui);
  assert.equal(migrated.chapter.body, oldBody);
  assert.equal(migrated.book.revision, 5);
  assert.equal(migrated.book.volumes[0].id, oldNovelId);
  const awaitNovel = async (id, generationId) => {
    for (let attempt = 0; attempt < 100; attempt++) {
      const outcome = await service.operate({ action: 'novel.status', id, generationId }, ui);
      if (outcome.status !== 'running') return outcome;
      await new Promise(resolve => setTimeout(resolve, 20));
    }
    assert.fail('novel job did not complete');
  };
  const ideationId = randomUUID();
  const setup = { action: 'novel.launch.generate', id: ideationId, idea: novelIdea, platformId: 'independent', genreId: 'mystery', language: 'zh', useMarket: false };
  await assert.rejects(service.operate(setup), { code: 'forbidden' });
  const launchRun = await service.operate(setup, ui);
  const prepared = await awaitNovel(ideationId, launchRun.generationId);
  assert.equal(prepared.status, 'completed', JSON.stringify(prepared.error));
  assert.deepEqual(prepared.result.proposals.map(item => item.brief.title), novelDirections.map(item => item.title));
  const { book: prompted } = await service.operate({ action: 'novel.create', brief: prepared.result.proposals[1].brief }, ui);
  const { book } = await service.operate({ action: 'novel.create', brief: {
    title: novelTitle, premise: novelOutline.logline, canon: '', genre: '悬疑', voice: '克制',
    pov: 'third-limited', language: 'zh', chapterCount: 1, target: 600,
  } }, ui);
  const client = new AbortController();
  const { generationId } = await service.operate({ action: 'novel.generate', id: book.id, revision: book.revision, step: 'outline' }, { ...ui, signal: client.signal });
  client.abort();
  const outcome = await awaitNovel(book.id, generationId);
  assert.equal(outcome.status, 'completed', JSON.stringify(outcome));
  assert.deepEqual(outcome.result.outline, novelOutline);
  assert.equal((await service.operate({ action: 'novel.read', id: book.id }, ui)).book.chapters.length, 0);
  const { book: adopted } = await service.operate({ action: 'novel.update', id: book.id, revision: outcome.revision, patch: { kind: 'outline', outline: outcome.result.outline } }, ui);
  await service.close();
  const reopened = await app.storageDomain.open(novelDomainSpec);
  try {
    const saved = reopened.table('books').get(book.id);
    assert.equal(saved.revision, adopted.revision);
    assert.deepEqual(saved.volumes, adopted.volumes);
    const [ref] = saved.chapters;
    assert.equal(ref.id, adopted.chapters[0].id);
    assert.equal(reopened.table('chapters').get(ref.recordId).title, novelOutline.chapters[0].title);
    assert.equal(reopened.table('books').get(prompted.id).brief.launch.engine, novelDirections[1].engine);
  }
  finally { await reopened.close(); }
  assert.equal(app.agents.list().length, 0, 'novel Agent disposes after completing its turn');
  console.log('PASS real DSH novel launch and outline jobs restrict model tools and preserve selected brief and outline fields across a reopen');
} finally {
  await service?.close(); await app.fiber.dispose();
  assert.equal(path.dirname(directory), path.resolve(os.tmpdir()));
  assert.ok(path.basename(directory).startsWith('creator-agent-runtime-'));
  await rm(directory, { recursive: true, force: true });
}
