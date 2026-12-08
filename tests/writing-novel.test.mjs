import assert from 'node:assert/strict';
import test from 'node:test';
import { randomUUID } from 'node:crypto';
import { NovelWorkspace, novelDimensions, novelDomainSpec, novelLengthBudget, localNovelChecks } from '../src/novel.js';
import { StudioService, domainSpec } from '../src/store.js';
import { createAgentProvidersService } from '../src/agent-providers.js';
import { continuityForChapter, continuityLedger, lostPayoffs, retainedContinuity } from '../src/novel-continuity.js';
import { novelBuildModelCatalog, novelComputeProgress, novelCountUnits, novelLengthStatus, novelModelPayload, novelReadingMinutes } from '../src/novel-client.js';
import { novelParagraphDiff } from '../src/novel-diff.js';
import { novelHasShortCanonMarker, novelInjectShortCanonMarker, novelStripShortCanonMarker } from '../src/novel-presets.js';

const brief = {
  title: '潮落之前', genre: '悬疑奇幻', premise: '失踪姐姐寄来一封日期在明天的信。',
  voice: '冷静克制', pov: 'third-limited', language: 'zh', chapterCount: 2, target: 600,
  canon: '旧票背面须由收件人亲笔签名，代签无效。',
};
const outline = {
  logline: brief.premise, arc: '许澄从等待姐姐的消息，到亲手把船票交还。',
  cast: [{ name: '许澄', desire: '找到姐姐', contradiction: '回避失踪当天的事', arc: '主动承认姐姐的选择' }],
  rules: ['最低潮后，邮筒开启十分钟。'],
  chapters: ['昨天的船票', '最后一班船'].map(title => ({
    title, viewpoint: '许澄', goal: '找到老邮差', conflict: '他拒绝下楼', turn: '以邮票换到地址', ending: '渡船鸣笛',
  })),
};
const scenes = [
  { locationTime: '邮局，退潮之后', intent: '找回旧票', friction: '邮筒仍然上锁', change: '在打孔钳里找到一张票' },
  { locationTime: '码头，涨潮之前', intent: '交还旧票', friction: '周良不肯签名', change: '把签与不签的选择交给周良' },
];
const prose = [
  '许澄把封门的铁丝绞开，手背擦着了钉子。她甩了甩手，等血珠停在指节上，再把门往里推。门后堆了五只装邮票的纸箱，最上面那只开着口。姐姐总说箱口要向墙，省得风穿过来，把没钉牢的认领单吹进海里。',
  '最薄的那张纸没有飞走。它压在打孔钳底下，比许澄的拇指长一点，露出一排褪色的小洞。许澄认出了船名。票房还开着的时候，晚班总把乘客少的一边靠向码头，姐姐放学迟了，不知从哪边下船，就提前把一只鞋伸出栏杆。',
  '周良在对面铺子修伞。他用尖嘴钳夹住一截伞骨，抬眼看见许澄，手上停了一下。许澄说找到了票。周良说放在炉边烤一烤，湿东西容易卷角。他们隔着整条街说话，谁也没有走下自己那一级台阶。远处有人在甲板上冲洗绳子。',
  '许澄把信摊在窗台。信纸写过又晒干，薄得能看见木纹，右下角还有那笔姐姐写坏了总往回勾一下的捺。她用指甲从上面轻轻划过去，划到日期才停。楼上或许还有旧印台，她想了想，没有去找。',
  '她走完这条街，只花了三十六步。第十二步的时候周良低头，第三十一步，他把打孔钳收到了柜台下面。许澄把票反面朝上，压在他的茶碟下。她沿着指节上的伤拿纸巾擦过一次，说如果你愿意，就从空白的地方往下签。',
  '周良把茶碟移开，票背面露出一个早先写好又划掉的名字。许澄等着他问是谁写的。周良没问，指甲顺着那条旧划痕压下去。外面的铁链忽然扯直，渡船撞着码头，铃声把他们之间没说的话摇了两下。',
].join('\n\n');
const anchor = '许澄把信摊在窗台';
const thread = '旧票背面的旧名字被谁划掉';
const revisedProse = prose.replace(anchor, '许澄把信扣在窗台，背对街上展开');
const nextProse = prose.split('\n\n').map((paragraph, index) => `第${index + 1}次察看以后，${paragraph}`).join('\n\n');

function report(issues = {}, handoff = {}) {
  return {
    summary: '确认了信的日期，并留下签字的悬念。',
    checks: novelDimensions.map(dimension => issues[dimension]
      ? { dimension, verdict: 'revise', evidence: issues[dimension], fix: '以动作交代许澄为什么避开周良的目光。' }
      : { dimension, verdict: 'pass', evidence: '', fix: '' }),
    handoff: {
      summary: '许澄交还旧票。她仍不清楚已被划掉的签名属于谁。',
      characterState: ['许澄：已把旧票交给周良'], newThreads: [], resolvedThreads: [], canonChanges: [], ...handoff,
    },
    continuity: { facts: [], threads: [] },
  };
}

function memoryDomain(spec) {
  const tables = new Map(Object.keys(spec.tables).map(name => [name, new Map()]));
  return {
    table(name) {
      const table = tables.get(name);
      return {
        get: id => structuredClone(table.get(id)), entries: () => structuredClone(table).entries(),
        async put(id, value) { table.set(id, spec.tables[name].valueSchema.parse(value)); },
        async delete(id) { return table.delete(id); },
      };
    },
    async close() {},
  };
}

function generator(output) {
  return async ({ userText, sysText, outputFormat, signal }) => {
    signal.throwIfAborted();
    const input = JSON.parse(userText);
    assert.match(sysText, /Simplified Chinese/);
    assert.equal(outputFormat, input.outputSchema ? 'json' : 'text');
    const value = await output(input);
    return { raw: typeof value === 'string' ? value : JSON.stringify(value), truncated: false };
  };
}

async function waitForResult(call, id, generationId) {
  for (let attempt = 0; attempt < 20; attempt++) {
    const status = await call({ action: 'novel.status', id, generationId });
    if (status.status !== 'running') return status;
    await new Promise(resolve => setImmediate(resolve));
  }
  assert.fail('novel generation did not complete');
}

test('novel UI route keeps candidates separate and carries adopted chapters into the next chapter', async () => {
  const domain = memoryDomain(novelDomainSpec);
  const stages = [];
  const generate = generator(input => {
    const { stage, chapterNumber, body } = input;
    stages.push(stage);
    if (stage === 'outline') return outline;
    if (chapterNumber === 2) {
      assert.equal(input.priorEnding, revisedProse);
      assert.deepEqual(input.activeThreads, [[thread, outline.chapters[0].title]]);
      assert.match(input.characterState[0], /已把旧票交给周良/);
      assert.deepEqual(input.priorCanon, ['信的日期属于明天']);
    }
    if (stage === 'scenes') return { scenes };
    if (stage === 'draft') return chapterNumber === 2 ? nextProse : prose;
    if (stage === 'polish') {
      assert.deepEqual(input.issues.map(issue => issue.dimension), ['language']);
      return { edits: [{ before: anchor, after: '许澄把信扣在窗台，背对街上展开' }] };
    }
    if (chapterNumber === 2) return report({}, { newThreads: [thread], resolvedThreads: [thread, '编造的新伏笔'] });
    if (body === revisedProse) return report({}, { newThreads: [thread, thread], canonChanges: ['信的日期属于明天'] });
    return report({ language: anchor, continuity: '正文里不存在的句子' });
  });
  const service = new StudioService(memoryDomain(domainSpec), {
    ai: { _runPlainText: generate }, openNovelDomain: async () => domain,
  });
  const call = input => service.operate(input, { caller: 'ui' });
  try {
    await assert.rejects(service.operate({ action: 'novel.list' }), { code: 'forbidden' });
    let { book } = await call({ action: 'novel.create', brief });
    const go = async (step, chapterId) => {
      const { generationId } = await call({ action: 'novel.generate', id: book.id, revision: book.revision, step, ...(chapterId ? { chapterId } : {}) });
      const status = await waitForResult(call, book.id, generationId);
      assert.equal(status.status, 'completed', JSON.stringify(status.error));
      return status;
    };
    const adopt = async patch => { ({ book } = await call({ action: 'novel.update', id: book.id, revision: book.revision, patch })); };
    const plan = await go('outline');
    assert.equal((await call({ action: 'novel.read', id: book.id })).book.chapters.length, 0);
    await adopt({ kind: 'outline', outline: plan.result.outline });
    const [first, second] = book.chapters;
    const candidate = await go('draft', first.id);
    assert.deepEqual(stages, ['outline', 'scenes', 'draft', 'review', 'polish', 'review']);
    assert.equal(candidate.result.revised, true);
    assert.deepEqual(candidate.result.report.local, []);
    const blank = await call({ action: 'novel.read', id: book.id, chapterId: first.id });
    assert.equal(blank.chapter.body, '');
    assert.ok(blank.book.chapters.every(ref => !Object.hasOwn(ref, 'body')));
    await adopt({ kind: 'draft', chapterId: first.id, ...candidate.result });
    await assert.rejects(call({ action: 'novel.update', id: book.id, revision: candidate.revision, patch: { kind: 'draft', chapterId: first.id, ...candidate.result } }), { code: 'novel-conflict' });
    const nextDraft = await go('draft', second.id);
    assert.deepEqual(nextDraft.result.report.handoff.resolvedThreads, [thread]);
    assert.deepEqual(nextDraft.result.report.handoff.newThreads, []);
    await adopt({ kind: 'draft', chapterId: second.id, ...nextDraft.result });
    assert.equal((await call({ action: 'novel.list' })).books[0].drafted, 2);

    await adopt({ kind: 'bible', bible: { ...book.bible, rules: ['邮筒只在冬季开启。'] } });
    const kept = await call({ action: 'novel.read', id: book.id, chapterId: first.id });
    assert.equal(kept.chapter.body, revisedProse);
    assert.equal(kept.chapter.report, undefined);
    assert.ok(book.chapters.every(chapter => chapter.reviewStale));
    assert.deepEqual(book.bible.rules, ['邮筒只在冬季开启。']);
    const reopened = new NovelWorkspace(async () => domain);
    assert.deepEqual((await reopened.operate({ action: 'novel.read', id: book.id })).book, book);
    await reopened.close();
  } finally {
    await service.close();
  }
});

test('chapter candidates and previous drafts survive reopening and cannot overwrite another editor', async () => {
  const storage = memoryDomain(novelDomainSpec);
  let workspace = new NovelWorkspace(async () => storage);
  const generate = generator(({ stage }) => {
    if (stage === 'scenes') return { scenes };
    if (stage === 'draft') return prose;
    return report();
  });
  const call = input => workspace.operate(input, { generate });
  const restart = async () => {
    await workspace.close();
    workspace = new NovelWorkspace(async () => storage);
  };
  try {
    const manuscript = Array.from({ length: 13 }, (_, index) => `第${index + 1}章 港口\n\n原有正文 ${index + 1}。`).join('\n\n');
    let { book } = await call({ action: 'novel.import', brief, manuscript });
    const { id } = book;
    const chapterId = book.chapters.at(-1).id;
    const target = { id, chapterId };
    const readChapter = () => call({ action: 'novel.read', ...target });
    const readCandidate = () => call({ action: 'novel.candidate.read', ...target });
    const update = (revision, patch) => call({ action: 'novel.update', id, revision, patch: { chapterId, ...patch } });
    const generateCandidate = async revision => {
      const { generationId } = await call({ action: 'novel.generate', ...target, revision, step: 'draft' });
      const status = await waitForResult(call, id, generationId);
      assert.equal(status.status, 'completed', JSON.stringify(status.error));
      return generationId;
    };
    const edit = (revision, body) => update(revision, { kind: 'chapter', patch: { body } });
    const adopt = (revision, generationId) => update(revision, { kind: 'candidate.adopt', generationId });

    const editorA = await readChapter();
    const oldCandidate = await generateCandidate(editorA.book.revision);
    const manual = '另一个窗口写下的正文。';
    const editorB = await readChapter();
    ({ book } = await edit(editorB.book.revision, manual));
    await assert.rejects(edit(editorA.book.revision, '窗口 A 尚未提交的正文。'), { code: 'novel-conflict' });
    await call({ action: 'novel.read', id, chapterId: book.chapters[0].id });
    await restart();

    assert.equal((await readChapter()).chapter.body, manual);
    assert.equal((await readCandidate()).candidate.generationId, oldCandidate);
    assert.equal((await readCandidate()).candidate.result.body, prose);
    await assert.rejects(adopt(book.revision, oldCandidate), { code: 'novel-conflict' });

    const freshCandidate = await generateCandidate(book.revision);
    await assert.rejects(call({ action: 'novel.candidate.discard', ...target, generationId: oldCandidate }), { code: 'novel-candidate-changed' });
    let adopted;
    ({ book, chapter: adopted } = await adopt(book.revision, freshCandidate));
    assert.equal(adopted.body, prose);
    assert.equal(adopted.hasPreviousDraft, true);
    assert.equal((await readCandidate()).candidate, null);

    const edited = '采纳后继续编辑的正文。';
    ({ book } = await edit(book.revision, edited));
    await restart();
    assert.equal((await readChapter()).chapter.hasPreviousDraft, true);
    let restored;
    ({ book, chapter: restored } = await update(book.revision, { kind: 'draft.restore' }));
    assert.equal(restored.body, manual);
    assert.deepEqual(restored.scenes, []);
    assert.equal(restored.report, undefined);
    assert.equal((await update(book.revision, { kind: 'draft.restore' })).chapter.body, edited);
  } finally {
    await workspace.close();
  }
});

test('first draft is readable during review and a restart resumes only unfinished generation stages', async () => {
  const storage = memoryDomain(novelDomainSpec);
  let workspace = new NovelWorkspace(async () => storage);
  let enterReview;
  let releaseReview;
  const reviewStarted = new Promise(resolve => { enterReview = resolve; });
  const reviewGate = new Promise(resolve => { releaseReview = resolve; });
  const firstChange = '许澄摸到门上的铁丝，慢慢把它拧开';
  const drafted = prose.replace('许澄把封门的铁丝绞开', firstChange);
  const newAnchor = '许澄把信扣在窗台，背对街上展开';
  const polished = drafted.replace(anchor, newAnchor);
  const stages = [];
  let failReview = true;
  let failRecheck = true;
  const generate = generator(async input => {
    stages.push(input.priorFindings ? 'recheck' : input.stage);
    if (input.stage === 'scenes') return { scenes };
    if (input.stage === 'draft') return drafted;
    if (input.stage === 'polish') return { edits: [{ before: anchor, after: newAnchor }] };
    if (input.priorFindings && failRecheck) throw new Error('Review connection interrupted');
    if (input.priorFindings) return report();
    if (failReview) {
      enterReview();
      await reviewGate;
      throw new Error('Review connection interrupted');
    }
    return report({ language: anchor });
  });
  const call = input => workspace.operate(input, { generate });
  const restart = async () => {
    await workspace.close();
    workspace = new NovelWorkspace(async () => storage);
  };
  try {
    const { book, chapter } = await call({ action: 'novel.import', brief, manuscript: prose });
    const target = { id: book.id, chapterId: chapter.id };
    const readCandidate = () => call({ action: 'novel.candidate.read', ...target });
    const start = options => call({ action: 'novel.generate', ...target, revision: book.revision, step: 'draft', ...options });
    const first = await start();
    await reviewStarted;
    const live = await call({ action: 'novel.status', id: book.id, generationId: first.generationId });
    assert.equal(live.phase, 'review');
    assert.equal(live.checkpoint.body, drafted);
    assert.equal(live.progress, undefined);
    releaseReview();
    assert.equal((await waitForResult(call, book.id, first.generationId)).status, 'failed');
    await restart();
    const { checkpoint } = await readCandidate();
    assert.equal(checkpoint.body, drafted);
    assert.equal(checkpoint.next, 'review');
    assert.equal((await call({ action: 'novel.read', ...target })).chapter.body, prose);

    failReview = false;
    const reviewed = await start({ resumeGenerationId: checkpoint.generationId, stopAfter: 'review' });
    const reviewResult = await waitForResult(call, book.id, reviewed.generationId);
    assert.equal(reviewResult.result.paused, 'review');
    const revised = await start({ resumeGenerationId: reviewed.generationId });
    assert.equal((await waitForResult(call, book.id, revised.generationId)).result.repairFailed, true);
    assert.equal((await readCandidate()).checkpoint.next, 'recheck');
    await restart();
    failRecheck = false;
    const finished = await start({ resumeGenerationId: revised.generationId });
    assert.equal((await waitForResult(call, book.id, finished.generationId)).result.body, polished);
    assert.equal((await readCandidate()).checkpoint, undefined);
    assert.deepEqual(stages, ['scenes', 'draft', 'review', 'review', 'polish', 'recheck', 'recheck']);

    const changes = novelParagraphDiff(prose, polished).filter(block => block.id !== undefined);
    assert.equal(changes.length, 2);
    const adopt = selectedChanges => call({
      action: 'novel.update', id: book.id, revision: book.revision,
      patch: { kind: 'candidate.adopt', chapterId: chapter.id, generationId: finished.generationId, selectedChanges },
    });
    await assert.rejects(adopt([50]), { code: 'invalid-input' });
    const adopted = await adopt([changes[0].id]);
    assert.equal(adopted.chapter.body, drafted);
    assert.equal(adopted.chapter.report, undefined);
    assert.equal(adopted.chapter.hasPreviousDraft, true);
  } finally {
    releaseReview();
    await workspace.close();
  }
});

test('draft-only retry pauses before review and can be adopted without an audit', async () => {
  const workspace = new NovelWorkspace(async () => memoryDomain(novelDomainSpec));
  const stages = [];
  let failDraft = true;
  const generate = generator(input => {
    stages.push(input.stage);
    if (input.stage === 'scenes') return { scenes };
    if (failDraft) throw new Error('Draft connection interrupted');
    return prose;
  });
  const call = input => workspace.operate(input, { generate });
  try {
    const { book, chapter } = await call({ action: 'novel.import', brief, manuscript: '这是一段旧稿。' });
    const target = { id: book.id, chapterId: chapter.id };
    const base = { action: 'novel.generate', ...target, revision: book.revision, step: 'draft' };
    const first = await call({ ...base, stopAfter: 'draft' });
    assert.equal((await waitForResult(call, book.id, first.generationId)).status, 'failed');
    failDraft = false;
    const { generationId } = await call({ ...base, resumeGenerationId: first.generationId });
    const status = await waitForResult(call, book.id, generationId);
    assert.equal(status.result.paused, 'draft');
    assert.deepEqual(stages, ['scenes', 'draft', 'draft']);
    const adopted = await call({
      action: 'novel.update', id: book.id, revision: book.revision,
      patch: { kind: 'candidate.adopt', chapterId: chapter.id, generationId },
    });
    assert.equal(adopted.chapter.body, prose);
    assert.equal(adopted.chapter.report, undefined);
    assert.deepEqual(await call({ action: 'novel.candidate.read', ...target }), { candidate: null });
    assert.equal(novelComputeProgress(null), null);
    assert.equal(novelComputeProgress({ done: 0, total: 1 }), 0);
    assert.equal(novelComputeProgress({ done: 4, total: 4 }), 100);
    const diff = novelParagraphDiff('甲段\r\n\r\n乙段\r\n \r\n丙段', '修改甲段\r\n\r\n修改乙段\r\n \r\n丙段');
    assert.equal(diff.filter(block => block.id !== undefined).length, 2);
    assert.equal(diff.map(block => block.id === 1 ? block.after : block.before).join(''), '甲段\r\n\r\n修改乙段\r\n \r\n丙段');
  } finally { await workspace.close(); }
});

test('automatic repair keeps the first draft when revision introduces a new verified defect', async () => {
  const workspace = new NovelWorkspace(async () => memoryDomain(novelDomainSpec));
  try {
    let { book } = await workspace.operate({ action: 'novel.create', brief });
    ({ book } = await workspace.operate({ action: 'novel.update', id: book.id, revision: book.revision, patch: { kind: 'outline', outline } }));
    const { generationId } = await workspace.operate({ action: 'novel.generate', id: book.id, revision: book.revision, step: 'draft', chapterId: book.chapters[0].id }, {
      generate: generator(({ stage, body }) => {
        if (stage === 'scenes') return { scenes };
        if (stage === 'draft') return prose;
        if (stage === 'polish') return { edits: [{ before: anchor, after: '许澄把信扣在窗台，背对街上展开' }] };
        return body === prose ? report({ language: anchor, pace: '她走完这条街，只花了三十六步' })
          : report({ continuity: '许澄把信扣在窗台，背对街上展开' });
      }),
    });
    const { result } = await waitForResult(input => workspace.operate(input), book.id, generationId);
    assert.equal(result.body, prose);
    assert.equal(result.repairRejected, true);
    assert.equal(result.revised, false);
  } finally { await workspace.close(); }
});

test('a novel can cancel a live generation without committing partial content', async () => {
  const workspace = new NovelWorkspace(async () => memoryDomain(novelDomainSpec));
  try {
    const { book } = await workspace.operate({ action: 'novel.create', brief });
    const request = { action: 'novel.generate', id: book.id, revision: book.revision, step: 'outline' };
    let entered;
    const live = new Promise(resolve => { entered = resolve; });
    const { generationId } = await workspace.operate(request, {
      generate: ({ signal }) => new Promise((resolve, reject) => {
        signal.addEventListener('abort', () => reject(signal.reason), { once: true });
        entered();
      }),
    });
    await live;
    const liveStatus = await workspace.operate({ action: 'novel.status', id: book.id, generationId });
    assert.equal(liveStatus.status, 'running');
    assert.equal(liveStatus.phase, 'outline');
    assert.equal(typeof liveStatus.updatedAt, 'number');
    assert.equal(typeof liveStatus.phaseStartedAt, 'number');
    await assert.rejects(workspace.operate(request, { generate: generator(() => outline) }), { code: 'novel-busy' });
    await workspace.operate({ action: 'novel.cancel', id: book.id, generationId });
    const result = await waitForResult(input => workspace.operate(input), book.id, generationId);
    assert.equal(result.status, 'failed');
    assert.equal(result.error.code, 'novel-cancelled');
    assert.deepEqual((await workspace.operate({ action: 'novel.read', id: book.id })).book, book);
  } finally { await workspace.close(); }
});

test('Gemini subscription provider requests plain text for prose and preserves JSON mode for structured stages', async () => {
  const formats = [];
  const credentials = { async readRecord() { return { kind: 'api-key', key: 'test-token' }; } };
  const provider = { id: 'gemini-test', kind: 'gemini' };
  const service = createAgentProvidersService({ credentials }, {
    async fetchImpl(_url, request) {
      formats.push(JSON.parse(request.body).generationConfig.responseMimeType);
      return Response.json({ candidates: [{ content: { parts: [{ text: '模组响应' }] } }] });
    },
  });
  const input = { provider, model: 'gemini-fixture', sysText: 'System', userText: 'Content' };
  assert.equal(await service.generateText({ ...input, outputFormat: 'text' }), '模组响应');
  assert.equal(await service.generateText(input), '模组响应');
  assert.deepEqual(formats, ['text/plain', 'application/json']);
});

test('legacy works migrate after durable chapter staging and retain confirmed prose and revisions', async () => {
  const storage = memoryDomain(novelDomainSpec);
  const books = storage.table('books');
  const id = randomUUID(), chapterId = randomUUID();
  const old = { id, revision: 7, brief, chapters: [{ ...outline.chapters[0], id: chapterId, body: prose, scenes }], updatedAt: new Date().toISOString() };
  await books.put(id, old);
  const table = storage.table.bind(storage);
  let failCommit = true;
  storage.table = name => name !== 'books' ? table(name) : { ...books, async put(key, value) {
    if (failCommit) { failCommit = false; throw new Error('book manifest did not commit'); }
    await books.put(key, value);
  } };
  const workspace = new NovelWorkspace(async () => storage);
  const read = () => workspace.operate({ action: 'novel.read', id, chapterId });
  try {
    await assert.rejects(read(), /manifest did not commit/);
    assert.deepEqual(books.get(id), old);
    const migrated = await read();
    assert.equal(migrated.book.revision, 7);
    assert.equal(migrated.book.volumes[0].id, id);
    assert.equal(migrated.chapter.body, prose);
    assert.equal(books.get(id).chapters[0].recordId, chapterId);
    assert.deepEqual(await read(), migrated);
  } finally { await workspace.close(); }
});

test('a million-character project opens by chapter, retrieves old evidence and exports in volume order', async () => {
  const domain = memoryDomain(novelDomainSpec);
  const id = randomUUID();
  const volumes = Array.from({ length: 6 }, (_, i) => ({ id: randomUUID(), title: `卷 ${i + 1}`, arc: '多线叙事。', chapterCount: 10 }));
  const refs = [];
  const chapterTable = domain.table('chapters'), memoryTable = domain.table('memory');
  const outlineBeat = outline.chapters[0];
  const keyQuote = '许澄把刻着北港的拱钥匙藏进阁楼的铜盒。';
  const stableTitle = '北港拱钥匙由谁取走';
  const units = body => [...body].filter(char => /[\p{L}\p{N}]/u.test(char)).length;
  for (let index = 0; index <= 540; index++) {
    const chapterId = randomUUID(), recordId = randomUUID();
    const body = index === 540 ? '' : (index === 0 ? keyQuote + '\n\n' : '') +
      ('长街旧灯一盏盏亮起来，店主推开窗，把货签夹在窗框上。'.repeat(105) + String(index));
    const hit = index === 540;
    const chapter = { ...outlineBeat, id: chapterId, title: hit ? '北港拱钥匙' : `档案 ${index + 1}`,
      goal: hit ? '许澄取回北港拱钥匙' : outlineBeat.goal, body, scenes: [] };
    const volumeId = volumes[Math.min(5, Math.floor(index / 90))].id;
    refs.push({ id: chapterId, recordId, volumeId, title: chapter.title, units: units(body), hasBody: !!body, reviewStale: false });
    await chapterTable.put(recordId, chapter);
    const related = index === 0;
    const evidence = related ? keyQuote : '长街旧灯一盏盏亮起来';
    const facts = body ? [{ kind: 'object', subjects: [related ? '北港拱钥匙' : '旧货签'], field: '位置',
      statement: related ? '北港拱钥匙在阁楼的铜盒中' : '货签夹在窗框上', storyTime: '冬季', evidence }] : [];
    const threads = index < 42 ? [{ action: 'plant', title: related ? stableTitle : `不相关的店主 ${index}`, subjects: [related ? '北港拱钥匙' : '店主'], evidence }] : [];
    await memoryTable.put(recordId, { turn: chapter.turn, continuity: { facts, threads } });
  }
  const bookRevision = 2;
  await domain.table('books').put(id, { id, revision: bookRevision, brief, volumes, chapters: refs, updatedAt: new Date().toISOString() });
  let chapterReads = 0;
  const original = domain.table.bind(domain);
  domain.table = name => name === 'chapters' ? { ...chapterTable, get(key) { chapterReads++; return chapterTable.get(key); } } : original(name);
  const workspace = new NovelWorkspace(async () => domain);
  const call = input => workspace.operate(input);
  try {
    const { books } = await call({ action: 'novel.list' });
    assert.ok(books[0].units > 1_000_000);
    assert.equal(books[0].drafted, 540);
    const { book } = await call({ action: 'novel.read', id });
    assert.equal(chapterReads, 0);
    assert.equal(book.chapters.length, 541);
    assert.ok(JSON.stringify(book).length < 105000);
    assert.ok(book.chapters.every(ref => !Object.hasOwn(ref, 'recordId') && !Object.hasOwn(ref, 'body')));
    const chapterId = refs.at(-1).id;
    const { generationId } = await workspace.operate({ action: 'novel.generate', id, revision: bookRevision, chapterId, step: 'scenes' }, {
      generate: generator(input => {
        const { facts, openThreads, openThreadCount } = input.storyMemory;
        assert.equal(input.chapterNumber, 541);
        assert.equal(openThreadCount, 42);
        assert.ok(facts.some(item => item.evidence === keyQuote && item.source.number === 1));
        assert.ok(openThreads.some(item => item.title === stableTitle && item.source.volumeId === volumes[0].id));
        assert.ok(chapterReads <= 3, 'generation should only read the requested chapter and nearby prose');
        assert.ok(JSON.stringify(input).length < 28000);
        return { scenes };
      }),
    });
    const generated = await waitForResult(call, id, generationId);
    assert.equal(generated.status, 'completed', JSON.stringify(generated.error));
    const archive = await call({ action: 'novel.memory', id, kind: 'open', query: '北港拱钥匙', offset: 0 });
    assert.equal(archive.total, 1);
    assert.equal(archive.items[0].source.chapterId, refs[0].id);
    const whole = await call({ action: 'novel.export', id, format: 'txt' });
    assert.ok(units(whole.content) > 1_000_000);
    assert.match(whole.content, /第1卷 卷 1\n\n第1章 档案 1\n\n许澄/);
    assert.ok(whole.content.indexOf('卷 4') < whole.content.indexOf('卷 5'));
    assert.ok(!whole.content.includes('##') && !whole.content.includes('第541章'));
    const part = await call({ action: 'novel.export', id, volumeId: volumes[0].id });
    assert.match(part.content, /## 卷 1\n\n### 档案 1/);
    assert.ok(!part.content.includes('## 卷 2'));
  } finally { await workspace.close(); }
});

test('volume planning retrieves pinned canon and validates cross-volume payoff citations', async () => {
  const domain = memoryDomain(novelDomainSpec);
  const workspace = new NovelWorkspace(async () => domain);
  const call = input => workspace.operate(input);
  try {
    let { book } = await call({ action: 'novel.create', brief });
    const update = async patch => {
      const result = await call({ action: 'novel.update', id: book.id, revision: book.revision, patch });
      book = result.book;
      return result.chapter;
    };
    const first = await update({ kind: 'append', title: '藏票' });
    const fact = { kind: 'object', subjects: ['许澄', '船票'], field: '归属', statement: '船票由许澄保管', storyTime: '周一', evidence: anchor };
    const falseFact = { ...fact, statement: '船票已被毁', evidence: '这句引文并未出现在本章正文。' };
    const firstReport = { ...report(), local: [], unverified: [], continuity: {
      facts: [fact, falseFact], threads: [{ action: 'plant', title: thread, subjects: ['船票', '许澄'], evidence: anchor }],
    } };
    await update({ kind: 'draft', chapterId: first.id, body: prose, scenes, revised: false, report: firstReport });
    const evidence = await call({ action: 'novel.memory', id: book.id, kind: 'facts', query: '', offset: 0 });
    assert.equal(evidence.total, 1);
    assert.equal(evidence.items[0].statement, fact.statement);
    const open = await call({ action: 'novel.memory', id: book.id, kind: 'open', query: thread, offset: 0 });
    const [seed] = open.items;
    await update({ kind: 'pin.add', pin: { subject: '收件人', statement: brief.canon } });
    await update({ kind: 'volume.add', volume: { title: '交还', arc: '揭开旧船票的用途，交还给周良。', chapterCount: 1 } });
    const volumeId = book.volumes[1].id;
    const { generationId } = await workspace.operate({ action: 'novel.generate', id: book.id, revision: book.revision, step: 'volume-outline', volumeId }, {
      generate: generator(input => {
        assert.equal(input.volume.id, volumeId);
        assert.equal(input.storyMemory.openThreads[0].id, seed.id);
        assert.deepEqual(input.authorPins.map(pin => pin.statement), [brief.canon]);
        return { chapters: [outline.chapters[1]] };
      }),
    });
    const generated = await waitForResult(call, book.id, generationId);
    assert.equal(generated.status, 'completed', JSON.stringify(generated.error));
    const second = await update({ kind: 'volume.outline', volumeId, outline: generated.result.outline });
    const payoff = '压在他的茶碟下';
    const secondReport = { ...report(), local: [], unverified: [], continuity: { facts: [], threads: [
      { action: 'resolve', threadId: seed.id, evidence: payoff },
      { action: 'resolve', threadId: '0123456789abcdef01234567', evidence: payoff },
    ] } };
    const adopted = await update({ kind: 'draft', chapterId: second.id, body: nextProse, scenes, revised: false, report: secondReport });
    assert.equal(adopted.report.continuity.threads.length, 1);
    const closed = await call({ action: 'novel.memory', id: book.id, kind: 'threads', query: thread, offset: 0 });
    assert.equal(closed.items[0].resolution.source.volumeId, volumeId);
    assert.equal(closed.items[0].resolution.evidence, payoff);
    await update({ kind: 'chapter', chapterId: first.id, patch: { body: revisedProse } });
    const removed = await call({ action: 'novel.memory', id: book.id, kind: 'threads', query: thread, offset: 0 });
    assert.equal(removed.total, 0);
    assert.equal(book.chapters[1].reviewStale, true);
  } finally { await workspace.close(); }
});

test('edited evidence leaves unaffected records intact and rebuilds dependent payoffs in volume order', async () => {
  const domain = memoryDomain(novelDomainSpec);
  const workspace = new NovelWorkspace(async () => domain);
  const indexed = [];
  const generate = generator(input => {
    assert.equal(input.stage, 'index');
    indexed.push(input.beat.title);
    if (input.beat.title === '藏票') assert.deepEqual(input.previousThreadTitles, [thread]);
    return { handoff: report().handoff, continuity: { facts: [], threads: [] } };
  });
  const call = input => workspace.operate(input, { generate });
  try {
    let { book } = await call({ action: 'novel.create', brief });
    const { id } = book;
    const update = async patch => {
      const result = await call({ action: 'novel.update', id, revision: book.revision, patch });
      book = result.book;
      return result.chapter;
    };
    const memory = (kind, query = '') => call({ action: 'novel.memory', id, kind, query, offset: 0 });
    const write = (chapterId, body, facts = [], threads = []) => update({
      kind: 'draft', chapterId, body, scenes, revised: false,
      report: { ...report(), local: [], unverified: [], continuity: { facts, threads } },
    });
    const rebuild = async volumeId => {
      const { generationId } = await call({ action: 'novel.generate', id, revision: book.revision, step: 'index-volume', volumeId });
      const status = await waitForResult(call, id, generationId);
      assert.equal(status.status, 'completed', JSON.stringify(status.error));
      ({ book } = await call({ action: 'novel.read', id }));
      return status.result.indexed;
    };

    const [firstVolume] = book.volumes;
    const seedChapter = await update({ kind: 'append', title: '藏票' });
    const plan = await update({ kind: 'append', title: '未写的暗门' });
    assert.equal((await memory('plans', '未写的暗门')).items[0].source.chapterId, plan.id);
    assert.equal((await memory('facts', '未写的暗门')).total, 0);
    const object = { kind: 'object', subjects: ['船票'], field: '归属', statement: '船票由许澄保管', storyTime: '周一', evidence: anchor };
    const knowledge = { kind: 'knowledge', subjects: ['许澄'], field: '票箱摆放', statement: '许澄知道箱口应该朝墙。', storyTime: '周一', evidence: '姐姐总说箱口要向墙' };
    await write(seedChapter.id, prose, [object, knowledge], [{ action: 'plant', title: thread, subjects: ['船票'], evidence: anchor }]);
    const [seed] = (await memory('open')).items;
    await update({ kind: 'volume.add', volume: { title: '回到码头', arc: '接回兄长', chapterCount: 2 } });
    const secondVolume = book.volumes.at(-1);
    const payoffChapter = await update({ kind: 'append', title: '回收船票', volumeId: secondVolume.id });
    const unrelated = await update({ kind: 'append', title: '无关章节', volumeId: secondVolume.id });
    const payoff = { action: 'resolve', threadId: seed.id, evidence: '压在他的茶碟下' };
    await write(payoffChapter.id, nextProse, [], [payoff]);
    await write(unrelated.id, '他关了门，吹熄桌角那盏灯。');
    assert.equal((await memory('threads')).items[0].resolution.source.chapterId, payoffChapter.id);

    // The words of the old quote still occur, but the changed paragraph no longer supports the same fact.
    const edited = prose.replace(anchor, `这是梦里反复出现的场景：${anchor}`);
    await update({ kind: 'chapter', chapterId: seedChapter.id, patch: { body: edited } });
    assert.equal(book.chapters[0].archiveStale, true);
    assert.equal((await memory('object')).total, 0);
    assert.deepEqual((await memory('knowledge')).items.map(item => item.statement), [knowledge.statement]);
    const blocked = (await memory('review')).items;
    assert.ok(blocked.some(item => item.statement === object.statement && item.reason === 'changed'));
    const dependent = blocked.find(item => item.source.chapterId === payoffChapter.id);
    assert.equal(dependent.reason, 'seed-pending');
    assert.equal(dependent.related.chapterId, seedChapter.id);
    assert.equal(dependent.relatedEvidence, anchor);
    assert.equal(await rebuild(secondVolume.id), 0);

    assert.equal(await rebuild(firstVolume.id), 1);
    assert.equal(book.chapters[0].archiveStale, undefined);
    assert.equal((await memory('knowledge')).total, 1);
    assert.equal((await memory('review')).items[0].reason, 'seed-missing');
    assert.equal((await memory('review')).items[0].related.chapterId, seedChapter.id);
    assert.equal(await rebuild(secondVolume.id), 1);
    assert.deepEqual(indexed, ['藏票', '回收船票']);
    assert.equal((await memory('review')).total, 0);
    assert.equal((await call({ action: 'novel.read', id, chapterId: payoffChapter.id })).chapter.body, nextProse);
  } finally { await workspace.close(); }
});

test('text and Markdown import preserve chapters and roll through the ordinary export route', async () => {
  const domain = memoryDomain(novelDomainSpec);
  const workspace = new NovelWorkspace(async () => domain);
  const call = input => workspace.operate(input);
  try {
    const text = '# 潮落之前\n\n## 暗巷\n\n### 门前\n\n我把门推开。\n\n屋里没有人。\n\n## 回程\n\n### 巷尾\n\n我在巷尾见到他。';
    const { book, chapter } = await call({ action: 'novel.import', brief, manuscript: text });
    assert.deepEqual(book.volumes.map(volume => volume.title), ['暗巷', '回程']);
    assert.equal(chapter.body, '我把门推开。\n\n屋里没有人。');
    assert.equal((await call({ action: 'novel.export', id: book.id })).content, text);
    const plain = '潮落之前\r\n第一卷 风雨\r\n第一章 塘边\r\n\r\n船没有靠岸。\r\n\r\n第二卷 雨后\r\n第二章 早市\r\n人很多。';
    const imported = await call({ action: 'novel.import', brief, manuscript: plain });
    assert.deepEqual(imported.book.volumes.map(volume => volume.title), ['第一卷 风雨', '第二卷 雨后']);
    assert.deepEqual(imported.book.chapters.map(chapter => chapter.title), ['第一章 塘边', '第二章 早市']);
    assert.equal(imported.chapter.body, '船没有靠岸。');
    await assert.rejects(call({ action: 'novel.import', brief, manuscript: '字'.repeat(24001) }), { code: 'novel-import-chapter-size' });
    assert.equal((await call({ action: 'novel.list' })).books.length, 2);
  } finally { await workspace.close(); }
});

test('volume indexing checkpoints imported chapters and resumes without rewriting prose', async () => {
  const domain = memoryDomain(novelDomainSpec);
  const workspace = new NovelWorkspace(async () => domain);
  const call = input => workspace.operate(input);
  try {
    const { book } = await call({ action: 'novel.import', brief: { ...brief, premise: '' }, manuscript: '第一章 门后\n门后原来留着一把铜钥匙。\n第二章 交还\n她把铜钥匙交还给了周良。' });
    const id = book.id, volumeId = book.volumes[0].id;
    const request = revision => ({ action: 'novel.generate', id, revision, volumeId, step: 'index-volume' });
    let reachedSecond;
    const secondStarted = new Promise(resolve => { reachedSecond = resolve; });
    const handoff = report().handoff;
    const first = await workspace.operate(request(book.revision), { generate: ({ userText, signal }) => {
      const { chapterNumber } = JSON.parse(userText);
      if (chapterNumber === 2) return new Promise((_, reject) => {
        signal.addEventListener('abort', () => reject(signal.reason), { once: true });
        reachedSecond();
      });
      return { raw: JSON.stringify({ handoff, continuity: { facts: [], threads: [{
        action: 'plant', title: '铜钥匙归给谁', subjects: ['铜钥匙'], evidence: '门后原来留着一把铜钥匙。',
      }] } }) };
    } });
    await secondStarted;
    assert.deepEqual((await call({ action: 'novel.status', id, generationId: first.generationId })).progress, { done: 1, total: 2 });
    await call({ action: 'novel.cancel', id, generationId: first.generationId });
    assert.equal((await waitForResult(call, id, first.generationId)).error.code, 'novel-cancelled');
    const stopped = (await call({ action: 'novel.read', id })).book;
    assert.deepEqual(stopped.chapters.map(chapter => chapter.indexed), [true, false]);
    const resumed = await workspace.operate(request(stopped.revision), { generate: generator(input => {
      assert.equal(input.stage, 'index');
      assert.equal(input.chapterNumber, 2);
      const [seed] = input.storyMemory.openThreads;
      return { handoff, continuity: { facts: [], threads: [{ action: 'resolve', threadId: seed.id, evidence: '她把铜钥匙交还给了周良。' }] } };
    }) });
    const finished = await waitForResult(call, id, resumed.generationId);
    assert.equal(finished.result.indexed, 1);
    const archive = await call({ action: 'novel.memory', id, kind: 'threads', query: '铜钥匙', offset: 0 });
    assert.equal(archive.items[0].resolution.source.number, 2);
    const second = await call({ action: 'novel.read', id, chapterId: book.chapters[1].id });
    assert.equal(second.chapter.body, '她把铜钥匙交还给了周良。');
    assert.equal(second.chapter.report, undefined);
  } finally { await workspace.close(); }
});

test('restated continuity preserves cited payoffs and does not make a flashback the current state', () => {
  const threadId = 'ea8f20128a808a5ac86d3399';
  const payoff = { action: 'resolve', evidence: '她把铜钥匙交还给了周良。', threadId };
  const valid = new Set([threadId]);
  const empty = { facts: [], threads: [] };
  const first = { ...empty, threads: [payoff] };
  assert.deepEqual(retainedContinuity(first, empty, '她把铜钥匙交还给了周良。\n\n天色暗下来。', valid), first);
  const changed = retainedContinuity(first, empty, '她仍然拿着铜钥匙。', valid);
  assert.ok(lostPayoffs(first, changed));
  const current = { kind: 'state', subjects: ['许澄'], field: '去向', statement: '在北港', storyTime: '次年春', timeline: 'current', evidence: '许澄在北港等开船。' };
  const flashback = { ...current, statement: '在南港', storyTime: '前一年冬', timeline: 'earlier', evidence: '那年她在南港见过周良。' };
  const imagined = { ...current, statement: '在东港', timeline: 'hypothetical', evidence: '要是在东港就好了。' };
  const ledger = continuityLedger([current, flashback, imagined].map((fact, i) => ({
    id: randomUUID(), title: `第 ${i + 1} 章`, number: i + 1, volumeId: randomUUID(), continuity: { ...empty, facts: [fact] },
  })));
  assert.deepEqual(ledger.latest.map(item => item.statement), ['在北港']);
  assert.deepEqual(continuityForChapter(ledger, '许澄 明天的去向').facts.map(item => item.timeline), ['current', 'earlier']);
});

test('active novel generation is exposed in novel.read, novel.list, and state for reattachment and optional-id cancel', async () => {
  let entered;
  const live = new Promise(resolve => { entered = resolve; });
  const service = new StudioService(memoryDomain(domainSpec), {
    ai: {
      _runPlainText: ({ signal }) => new Promise((_resolve, reject) => {
        signal.addEventListener('abort', () => reject(signal.reason), { once: true });
        entered();
      }),
    },
    openNovelDomain: async () => memoryDomain(novelDomainSpec),
  });
  const call = input => service.operate(input, { caller: 'ui', userAction: true });
  try {
    let { book } = await call({ action: 'novel.create', brief });
    ({ book } = await call({ action: 'novel.update', id: book.id, revision: book.revision, patch: { kind: 'outline', outline } }));
    const targetChapter = book.chapters[0];
    const { generationId } = await call({
      action: 'novel.generate',
      id: book.id,
      revision: book.revision,
      step: 'draft',
      chapterId: targetChapter.id,
    });
    await live;

    const readRes = await call({ action: 'novel.read', id: book.id });
    assert.ok(readRes.activeGeneration);
    assert.equal(readRes.activeGeneration.generationId, generationId);
    assert.equal(readRes.activeGeneration.step, 'draft');
    assert.equal(readRes.activeGeneration.phase, 'scenes');
    assert.equal(readRes.activeGeneration.chapterId, targetChapter.id);
    assert.equal(readRes.activeGeneration.chapterTitle, targetChapter.title);
    assert.equal(readRes.activeGeneration.bookTitle, brief.title);
    assert.ok(typeof readRes.activeGeneration.startedAt === 'number');

    const listRes = await call({ action: 'novel.list' });
    assert.equal(listRes.books[0].activeGeneration.generationId, generationId);

    const stateRes = await call({ action: 'state' });
    assert.equal(stateRes.activeNovels.length, 1);
    assert.equal(stateRes.activeNovels[0].generationId, generationId);

    // Cancel without passing generationId (reattached / global Tasks fallback)
    await call({ action: 'novel.cancel', id: book.id });
    const done = await waitForResult(call, book.id, generationId);
    assert.equal(done.status, 'failed');
    assert.equal(done.error.code, 'novel-cancelled');

    const idleRead = await call({ action: 'novel.read', id: book.id });
    assert.equal(idleRead.activeGeneration, undefined);
    const idleList = await call({ action: 'novel.list' });
    assert.equal(idleList.books[0].activeGeneration, undefined);
    const idleState = await call({ action: 'state' });
    assert.equal(idleState.activeNovels.length, 0);
  } finally {
    await service.close();
  }
});

test('novel model override forwards to generate/launch, exposes model metadata on active jobs, and validates sub providers', async () => {
  const seenOverrides = [];
  let entered;
  const live = new Promise(resolve => { entered = resolve; });
  const service = new StudioService(memoryDomain(domainSpec), {
    ai: {
      _runPlainText: ({ modelOverride, signal }) => {
        seenOverrides.push(modelOverride);
        return new Promise((_resolve, reject) => {
          signal.addEventListener('abort', () => reject(signal.reason), { once: true });
          entered();
        });
      },
    },
    openNovelDomain: async () => memoryDomain(novelDomainSpec),
  });
  const call = input => service.operate(input, { caller: 'ui', userAction: true });
  try {
    let { book } = await call({ action: 'novel.create', brief });
    const chosenModel = { provider: 'openai', model: 'gpt-5', reasoningEffort: 'high' };
    await assert.rejects(call({
      action: 'novel.generate',
      id: book.id,
      revision: book.revision,
      step: 'outline',
      model: { provider: 'sub:bad', model: 'bad model name with spaces' },
    }), { code: 'invalid-input' });

    const { generationId } = await call({
      action: 'novel.generate',
      id: book.id,
      revision: book.revision,
      step: 'outline',
      model: chosenModel,
    });
    await live;
    assert.deepEqual(seenOverrides[0], chosenModel);
    const readRes = await call({ action: 'novel.read', id: book.id });
    assert.equal(readRes.activeGeneration.provider, 'openai');
    assert.equal(readRes.activeGeneration.model, 'gpt-5');
    const stateRes = await call({ action: 'state' });
    assert.equal(stateRes.activeNovels[0].model, 'gpt-5');
    assert.equal(stateRes.activeNovels[0].provider, 'openai');

    await call({ action: 'novel.cancel', id: book.id, generationId });
    await waitForResult(call, book.id, generationId);

    const launchId = randomUUID();
    const launchRes = await call({
      action: 'novel.launch.generate',
      id: launchId,
      idea: '一个雨夜收到明日来信的驿站故事',
      platformId: 'independent',
      genreId: 'auto',
      language: 'zh',
      useMarket: false,
      model: { provider: 'sub:custom', model: 'deepseek-reasoner' },
    });
    assert.ok(launchRes.generationId);
    await call({ action: 'novel.cancel', id: launchId, generationId: launchRes.generationId });
    await waitForResult(call, launchId, launchRes.generationId);
  } finally {
    await service.close();
  }
});

test('novelModelPayload and novelBuildModelCatalog merge catalog and enabled subscription models cleanly', () => {
  assert.equal(novelModelPayload(null), undefined);
  assert.equal(novelModelPayload({ mode: 'default', provider: 'a', model: 'b' }), undefined);
  assert.deepEqual(
    novelModelPayload({ mode: 'custom', provider: 'sub:ds', model: 'deepseek-chat', reasoningEffort: 'medium' }),
    { provider: 'sub:ds', model: 'deepseek-chat', reasoningEffort: 'medium' },
  );

  const merged = novelBuildModelCatalog(
    {
      providers: [
        { id: 'builtin', name: '内置', models: [{ id: 'm1', name: 'Model 1' }] },
        { id: 'sub:s1', name: '已合并订阅', subscription: true, models: [{ id: 's1-a', name: 's1-a' }] },
        { id: 'empty', name: '空提供方', models: [] },
      ],
    },
    {
      providers: [
        { id: 's1', name: '订阅1', enabled: true, kind: 'custom-api', models: ['s1-a'] },
        { id: 's2', name: '订阅2', enabled: true, kind: 'custom-api', models: ['s2-a'] },
        { id: 's3', name: '未启用', enabled: false, kind: 'custom-api', models: ['s3-a'] },
      ],
    },
    '订阅',
  );
  assert.deepEqual(merged.map(p => p.id), ['builtin', 'sub:s1', 'sub:s2']);
  assert.equal(merged[2].name, '订阅2 · API');
  assert.deepEqual(merged[2].models, [{ id: 's2-a', name: 's2-a' }]);
});

test('step revise tolerates same-paragraph polish edits and falls back to full-chapter revise when polish cannot anchor', async () => {
  const workspace = new NovelWorkspace(async () => memoryDomain(novelDomainSpec));
  try {
    let { book } = await workspace.operate({ action: 'novel.create', brief });
    ({ book } = await workspace.operate({ action: 'novel.update', id: book.id, revision: book.revision, patch: { kind: 'outline', outline } }));
    const chapter = book.chapters[0];
    const initialReport = {
      ...report({ language: anchor }),
      local: [],
      unverified: [],
    };
    ({ book } = await workspace.operate({
      action: 'novel.update',
      id: book.id,
      revision: book.revision,
      patch: { kind: 'draft', chapterId: chapter.id, body: prose, scenes, report: initialReport, revised: false },
    }));

    // 1. Same-paragraph edit (next sentence after `anchor` inside same paragraph) succeeds via polish
    const sameParaBefore = '楼上或许还有旧印台，她想了想，没有去找。';
    const sameParaAfter = '楼上或许还有旧印台，她握紧指节，终究没有上楼。';
    const polishStages = [];
    const sameParaJob = await workspace.operate({
      action: 'novel.generate',
      id: book.id,
      revision: book.revision,
      step: 'revise',
      chapterId: chapter.id,
    }, {
      generate: generator(({ stage }) => {
        polishStages.push(stage);
        if (stage === 'polish') {
          return { edits: [{ before: `  ${sameParaBefore}\r\n`, after: sameParaAfter }] };
        }
        return report();
      }),
    });
    const sameParaRes = await waitForResult(input => workspace.operate(input), book.id, sameParaJob.generationId);
    assert.equal(sameParaRes.status, 'completed', JSON.stringify(sameParaRes.error));
    assert.deepEqual(polishStages, ['polish', 'review']);
    assert.ok(sameParaRes.result.body.includes(sameParaAfter));

    // 2. Unanchored/hallucinated polish edits fall back seamlessly to stage: revise
    const fallbackStages = [];
    const fallbackBody = prose.replace(anchor, '许澄把信扣在窗台，目光避开街角');
    const fallbackJob = await workspace.operate({
      action: 'novel.generate',
      id: book.id,
      revision: book.revision,
      step: 'revise',
      chapterId: chapter.id,
    }, {
      generate: generator(({ stage }) => {
        fallbackStages.push(stage);
        if (stage === 'polish') {
          return { edits: [{ before: '正文里根本不存在的一段改写原文', after: '替换内容' }] };
        }
        if (stage === 'revise') return fallbackBody;
        return report();
      }),
    });
    const fallbackRes = await waitForResult(input => workspace.operate(input), book.id, fallbackJob.generationId);
    assert.equal(fallbackRes.status, 'completed', JSON.stringify(fallbackRes.error));
    assert.deepEqual(fallbackStages, ['polish', 'revise', 'review']);
    assert.equal(fallbackRes.result.body, fallbackBody);
    assert.equal(fallbackRes.result.revised, true);
  } finally {
    await workspace.close();
  }
});

test('modelJson extracts prose-wrapped JSON, respond strips prose fences, and novel.delete removes records safely', async () => {
  const domain = memoryDomain(novelDomainSpec);
  const workspace = new NovelWorkspace(async () => domain);
  try {
    let { book } = await workspace.operate({ action: 'novel.create', brief });
    const planJob = await workspace.operate({ action: 'novel.generate', id: book.id, revision: book.revision, step: 'outline' }, {
      generate: async () => ({
        raw: `好的，以下为您设计的大纲：\n\`\`\`json\n${JSON.stringify(outline)}\n\`\`\`\n希望满意。`,
        truncated: false,
      }),
    });
    const planRes = await waitForResult(input => workspace.operate(input), book.id, planJob.generationId);
    assert.equal(planRes.status, 'completed', JSON.stringify(planRes.error));
    assert.equal(planRes.result.outline.chapters.length, 2);

    ({ book } = await workspace.operate({ action: 'novel.update', id: book.id, revision: book.revision, patch: { kind: 'outline', outline } }));
    const first = book.chapters[0];
    let entered;
    const live = new Promise(resolve => { entered = resolve; });
    const fencedJob = await workspace.operate({
      action: 'novel.generate',
      id: book.id,
      revision: book.revision,
      step: 'draft',
      chapterId: first.id,
    }, {
      generate: async ({ userText, signal }) => {
        const { stage } = JSON.parse(userText);
        if (stage === 'scenes') return { raw: JSON.stringify({ scenes }), truncated: false };
        if (stage === 'draft') {
          entered();
          await new Promise(resolve => setImmediate(resolve));
          signal.throwIfAborted();
          return { raw: `\`\`\`markdown\n${prose}\n\`\`\``, truncated: false };
        }
        return { raw: JSON.stringify(report()), truncated: false };
      },
    });
    await live;
    await assert.rejects(workspace.operate({ action: 'novel.delete', id: book.id }), { code: 'novel-busy' });
    const draftRes = await waitForResult(input => workspace.operate(input), book.id, fencedJob.generationId);
    assert.equal(draftRes.status, 'completed', JSON.stringify(draftRes.error));
    assert.equal(draftRes.result.body, prose);

    ({ book } = await workspace.operate({
      action: 'novel.update',
      id: book.id,
      revision: book.revision,
      patch: { kind: 'draft', chapterId: first.id, body: prose, scenes, report: draftRes.result.report, revised: false },
    }));
    const delRes = await workspace.operate({ action: 'novel.delete', id: book.id });
    assert.deepEqual(delRes, { deleted: true, id: book.id });
    assert.equal((await workspace.operate({ action: 'novel.list' })).books.length, 0);
    assert.equal(domain.table('chapters').get(first.id), undefined);
  } finally {
    await workspace.close();
  }
});

test('novelCountUnits and novelReadingMinutes compute accurate Zh and En metrics', () => {
  assert.equal(novelCountUnits('许澄推门，看见雨停了。', 'zh'), 9);
  assert.equal(novelCountUnits('Rain stopped outside the posthouse door.', 'en'), 6);
  assert.equal(novelReadingMinutes(0, 'zh'), 0);
  assert.equal(novelReadingMinutes(900, 'zh'), 2);
  assert.equal(novelReadingMinutes(440, 'en'), 2);
});

test('novel length budget, stage directives, mandatory compression repair, and client length status work end-to-end', async () => {
  // 1. Deterministic 0.75x–1.25x budget & localNovelChecks
  const budget = novelLengthBudget(3500, 'zh');
  assert.deepEqual(budget, { target: 3500, min: 2625, max: 4375, unit: '字' });
  const okBody = '许澄推门走进雨夜里的旧邮局。'.repeat(250); // ~3250 zh units
  const bloatedBody = '许澄在灯下反复擦拭那张旧船票。'.repeat(530); // ~7420 zh units
  const shortBody = '许澄推门。'.repeat(120); // ~480 zh units
  assert.deepEqual(localNovelChecks(okBody, { target: 3500, language: 'zh' }), []);
  assert.ok(localNovelChecks(bloatedBody, { target: 3500, language: 'zh' }).includes('too-long'));
  assert.ok(localNovelChecks(shortBody, { target: 3500, language: 'zh' }).includes('too-short'));

  // 2. Client status badge helper distinguishes empty / short / ok / over
  assert.equal(novelLengthStatus(0, 3500).status, 'empty');
  assert.equal(novelLengthStatus(1800, 3500).status, 'short');
  assert.equal(novelLengthStatus(3400, 3500).status, 'ok');
  assert.equal(novelLengthStatus(7446, 3500).status, 'over');

  // 3. Full draft -> overlong review -> mandatory compression revise -> accepted compressed draft
  const domain = memoryDomain(novelDomainSpec);
  const calls = [];
  const makeUniqueProse = (prefix, countParas) => Array.from(
    { length: countParas },
    (_, i) => `${prefix}第${i + 1}段，许澄沿着潮湿的石阶往下走，手里攥着那张印着编号${100 + i}的旧船票，耳边只有渡口铁链撞击木桩的声音。`,
  ).join('\n\n');
  const bloatedDraft = makeUniqueProse('冗长描写', 135); // ~7400+ zh units
  const compressedDraft = makeUniqueProse('精简正文', 65); // ~3500 zh units

  const generate = async ({ userText, sysText }) => {
    const input = JSON.parse(userText);
    calls.push({ stage: input.stage, sysText, input });
    if (input.stage === 'outline') return { raw: JSON.stringify(outline), truncated: false };
    if (input.stage === 'scenes') return { raw: JSON.stringify({ scenes }), truncated: false };
    if (input.stage === 'draft') return { raw: bloatedDraft, truncated: false };
    if (input.stage === 'review') {
      const isCompressed = input.body.includes('精简正文');
      const excerpt = isCompressed ? '' : bloatedDraft.slice(0, 28);
      return {
        raw: JSON.stringify(report(isCompressed ? {} : { pace: excerpt })),
        truncated: false,
      };
    }
    if (input.stage === 'revise') return { raw: compressedDraft, truncated: false };
    return { raw: '{}', truncated: false };
  };

  const workspace = new NovelWorkspace(async () => domain);
  const call = (payload, ctx) => workspace.operate(payload, { generate, ...ctx });
  try {
    const longBrief = { ...brief, target: 3500 };
    let { book } = await call({ action: 'novel.create', brief: longBrief });
    const outRes = await call({ action: 'novel.generate', id: book.id, revision: book.revision, step: 'outline' });
    const outDone = await waitForResult(call, book.id, outRes.generationId);
    ({ book } = await call({ action: 'novel.update', id: book.id, revision: book.revision, patch: { kind: 'outline', outline: outDone.result.outline } }));

    const draftJob = await call({ action: 'novel.generate', id: book.id, chapterId: book.chapters[0].id, revision: book.revision, step: 'draft' });
    const draftDone = await waitForResult(call, book.id, draftJob.generationId);
    assert.equal(draftDone.status, 'completed');
    assert.equal(draftDone.result.revised, true);
    assert.equal(draftDone.result.body, compressedDraft);
    assert.deepEqual(draftDone.result.report.local, []);

    const draftCall = calls.find(c => c.stage === 'draft');
    assert.match(draftCall.sysText, /字数硬约束/);
    assert.match(draftCall.sysText, /2625–4375/);
    assert.equal(draftCall.input.lengthBudget.max, 4375);

    const firstReviewCall = calls.find(c => c.stage === 'review');
    assert.match(firstReviewCall.sysText, /字数超标审查/);
    assert.equal(firstReviewCall.input.lengthBudget.status, 'long');

    const reviseCall = calls.find(c => c.stage === 'revise');
    assert.match(reviseCall.sysText, /强制精简控字/);
    assert.ok(reviseCall.input.local.includes('too-long'));
  } finally {
    await workspace.close();
  }
});

test('short-story mode supports 8000-word section cap, short-story directives, bookSummary.format, and clean short-txt export', async () => {
  const domain = memoryDomain(novelDomainSpec);
  const calls = [];
  const shortProse = '领证前夜十一点，我听见顾沉心里默念着明天送我去精神病院的倒计时。'.repeat(55); // ~1870 zh units
  const shortOutline = {
    logline: '领证前夜听见未婚夫心声后的反杀短故事。',
    arc: '听见心声 -> 收集证据 -> 当众反转反杀 -> 彻底抽身。',
    cast: outline.cast,
    rules: ['必须在4节内彻底闭环'],
    chapters: [
      { ...outline.chapters[0], title: '心声倒计时' },
      { ...outline.chapters[1], title: '当众反转收网' },
    ],
  };
  const generate = async ({ userText, sysText }) => {
    const input = JSON.parse(userText);
    calls.push({ stage: input.stage, sysText });
    if (input.stage === 'outline') return { raw: JSON.stringify(shortOutline), truncated: false };
    if (input.stage === 'scenes') return { raw: JSON.stringify({ scenes }), truncated: false };
    if (input.stage === 'draft') return { raw: shortProse, truncated: false };
    if (input.stage === 'review') return { raw: JSON.stringify(report()), truncated: false };
    return { raw: '{}', truncated: false };
  };
  const workspace = new NovelWorkspace(async () => domain);
  const call = (payload, ctx) => workspace.operate(payload, { generate, ...ctx });
  try {
    await assert.rejects(
      call({ action: 'novel.create', brief: { ...brief, format: 'short', target: 10500, chapterCount: 1 } }),
      /target/i,
    );
    await assert.rejects(
      call({ action: 'novel.create', brief: { ...brief, format: 'short', target: 450, chapterCount: 1 } }),
      /target/i,
    );
    let { book } = await call({
      action: 'novel.create',
      brief: { ...brief, title: '听见心声后我反杀了', format: 'short', pov: 'first', chapterCount: 2, target: 2000 },
    });
    const listRes = await call({ action: 'novel.list' });
    assert.equal(listRes.books[0].format, 'short');

    const outJob = await call({ action: 'novel.generate', id: book.id, revision: book.revision, step: 'outline' });
    const outDone = await waitForResult(call, book.id, outJob.generationId);
    assert.equal(outDone.status, 'completed', JSON.stringify(outDone.error));
    ({ book } = await call({ action: 'novel.update', id: book.id, revision: book.revision, patch: { kind: 'outline', outline: outDone.result.outline } }));

    for (const ch of book.chapters) {
      const job = await call({ action: 'novel.generate', id: book.id, chapterId: ch.id, revision: book.revision, step: 'draft' });
      const done = await waitForResult(call, book.id, job.generationId);
      assert.equal(done.status, 'completed', JSON.stringify(done.error));
      ({ book } = await call({
        action: 'novel.update',
        id: book.id,
        revision: book.revision,
        patch: { kind: 'candidate.adopt', generationId: done.generationId, chapterId: ch.id },
      }));
    }

    assert.match(calls.find(c => c.stage === 'outline').sysText, /短故事闭环规划/);
    assert.match(calls.find(c => c.stage === 'scenes').sysText, /短故事快节奏分场/);
    assert.match(calls.find(c => c.stage === 'draft').sysText, /短故事行文规范/);
    assert.match(calls.find(c => c.stage === 'review').sysText, /短故事专项审读/);

    const exported = await call({ action: 'novel.export', id: book.id, format: 'short-txt' });
    assert.equal(exported.format, 'short-txt');
    assert.ok(exported.content.startsWith('听见心声后我反杀了\n\n'));
    assert.ok(!/第[12]章/.test(exported.content));

    // Also verify 500–10000 custom section target range is allowed
    const singleBook = await call({ action: 'novel.create', brief: { ...brief, title: '一镜到底单篇', format: 'short', chapterCount: 1, target: 10000 } });
    assert.equal(singleBook.book.brief.target, 10000);
    const microBook = await call({ action: 'novel.create', brief: { ...brief, title: '极微短篇', format: 'short', chapterCount: 1, target: 500 } });
    assert.equal(microBook.book.brief.target, 500);

    // Verify novel.short.package strips brackets and # tags cleanly
    const pkg = await call({ action: 'novel.short.package', id: book.id }, {
      generate: async ({ userText }) => {
        const payload = JSON.parse(userText);
        assert.equal(payload.brief.title, '听见心声后我反杀了');
        assert.ok(payload.openingExcerpt.length > 0);
        return {
          raw: JSON.stringify({
            titles: [
              { title: '《领证前夜听见未婚夫倒计时送我进精神病院》', angle: '悬念直给' },
              { title: '他以为我是猎物，却不知我早就打开了录音笔', angle: '爽感反杀' },
              { title: '结婚前夜读心后，我亲手把渣男送进局子', angle: '第一人称' },
            ],
            blurbs: ['领证前夜我突然能听见未婚夫心声，他正盘算把我关进三院吞掉家产。这一次，我笑着把局布进了婚礼现场。'],
            tags: ['#读心术', '#反转爽文', '#番茄短故事'],
          }),
        };
      },
    });
    assert.equal(pkg.titles.length, 3);
    assert.equal(pkg.titles[0].title, '领证前夜听见未婚夫倒计时送我进精神病院');
    assert.deepEqual(pkg.tags, ['读心术', '反转爽文', '番茄短故事']);

    // Verify 12-section short-story outline scales maxTokens and passes 420s timeout
    const bigBook = await call({
      action: 'novel.create',
      brief: { ...brief, title: '三万字十二节短篇', format: 'short', chapterCount: 12, target: 2500 },
    });
    const bigChapters = Array.from({ length: 12 }, (_, i) => ({
      ...outline.chapters[i % 2],
      title: `第${i + 1}节`,
    }));
    let seenOpts = null;
    const bigOutJob = await call({ action: 'novel.generate', id: bigBook.book.id, revision: bigBook.book.revision, step: 'outline' }, {
      generate: async opts => {
        seenOpts = opts;
        return { raw: JSON.stringify({ ...shortOutline, chapters: bigChapters }), truncated: false };
      },
    });
    const bigOutDone = await waitForResult(call, bigBook.book.id, bigOutJob.generationId);
    assert.equal(bigOutDone.status, 'completed', JSON.stringify(bigOutDone.error));
    assert.equal(seenOpts.callTimeoutMs, 420000);
    assert.ok(seenOpts.maxTokens >= 15000);

    // Verify stale-host fallback marker in canon preserves format: 'short' and short-story directives
    const markedCanon = novelInjectShortCanonMarker('原设定', { chapterCount: 4, target: 2000, language: 'zh' });
    assert.equal(novelHasShortCanonMarker(markedCanon), true);
    assert.equal(novelStripShortCanonMarker(markedCanon), '原设定');
    const legacyShort = await call({
      action: 'novel.create',
      brief: { ...brief, title: '旧宿主保活短篇', chapterCount: 2, target: 2000, canon: markedCanon },
    });
    const listAfterLegacy = await call({ action: 'novel.list' });
    assert.equal(listAfterLegacy.books.find(b => b.id === legacyShort.book.id)?.format, 'short');
    let legacyOutlineSys = '';
    const legacyJob = await call({ action: 'novel.generate', id: legacyShort.book.id, revision: legacyShort.book.revision, step: 'outline' }, {
      generate: async opts => {
        legacyOutlineSys = opts.sysText;
        return { raw: JSON.stringify(shortOutline), truncated: false };
      },
    });
    await waitForResult(call, legacyShort.book.id, legacyJob.generationId);
    assert.match(legacyOutlineSys, /短故事闭环规划/);
  } finally {
    await workspace.close();
  }
});

test('short-story outline normalizes wrapped/sections/extra-key/trailing-comma model JSON on first try', async () => {
  const domain = memoryDomain(novelDomainSpec);
  const workspace = new NovelWorkspace(async () => domain);
  const call = (payload, generate) => workspace.operate(payload, { generate });
  const wrappedPayload = `{
    "outline": {
      "logline": "七界尊主封修入凡第一天被仙门债主堵门。",
      "arc": "封修入凡还债并查出旧日因果闭环。",
      "characters": [
        { "name": "司命玄", "role": "隐忍装病的落魄药徒", "contradiction": "既不能动神力又要护住阿木", "arc": "在凡尘以凡智破局", "age": 90000 }
      ],
      "rules": ["", "十二日内不得动用神力"],
      "sections": [
        { "number": 1, "section": 1, "title": "债主堵门", "goal": "守住破落药铺", "conflict": "赤霞观限时索债", "turn": "发现契约漏洞", "ending": "决定以药抵债", },
        { "number": 2, "section": 2, "title": "假病破局", "goal": "逼退执事周奎", "conflict": "哑巴伙计被扣", "turn": "借凡间律法反制", "ending": "周奎吃瘪暂退", },
      ],
    }
  }`;
  try {
    let { book } = await call({
      action: 'novel.create',
      brief: { ...brief, title: '七界尊主封修入凡', format: 'short', pov: 'third-omniscient', chapterCount: 2, target: 2500 },
    });
    const job = await call({ action: 'novel.generate', id: book.id, revision: book.revision, step: 'outline' }, async () => ({ raw: wrappedPayload, truncated: false }));
    const done = await waitForResult(call, book.id, job.generationId);
    assert.equal(done.status, 'completed', JSON.stringify(done.error));
    assert.equal(done.result.outline.chapters.length, 2);
    assert.equal(done.result.outline.chapters[0].viewpoint, '第三人称全知');
    assert.equal(done.result.outline.rules.length, 1);
    ({ book } = await call({ action: 'novel.update', id: book.id, revision: book.revision, patch: { kind: 'outline', outline: done.result.outline } }));
    assert.equal(book.chapters.length, 2);
  } finally {
    await workspace.close();
  }
});

test('short-story outline retries once with correction hint when chapter count differs on first attempt', async () => {
  const domain = memoryDomain(novelDomainSpec);
  const workspace = new NovelWorkspace(async () => domain);
  const call = (payload, generate) => workspace.operate(payload, { generate });
  const sysTexts = [];
  let outlineCalls = 0;
  const makeBeat = i => ({
    title: `第${i}节`, viewpoint: '第一人称', goal: `推进目标${i}`, conflict: `正面冲突${i}`, turn: `意外反转${i}`, ending: `留下钩子${i}`,
  });
  const generate = async ({ sysText }) => {
    sysTexts.push(sysText);
    outlineCalls += 1;
    const count = outlineCalls === 1 ? 2 : 3;
    return {
      raw: JSON.stringify({
        logline: '三节短故事闭环。',
        arc: '开端危机 -> 中段加压 -> 结局反转。',
        cast: outline.cast,
        rules: ['三节内闭环'],
        chapters: Array.from({ length: count }, (_, idx) => makeBeat(idx + 1)),
      }),
      truncated: false,
    };
  };
  try {
    const { book } = await call({
      action: 'novel.create',
      brief: { ...brief, title: '三节试错短故事', format: 'short', pov: 'first', chapterCount: 3, target: 2000 },
    });
    const job = await call({ action: 'novel.generate', id: book.id, revision: book.revision, step: 'outline' }, generate);
    const done = await waitForResult(call, book.id, job.generationId);
    assert.equal(done.status, 'completed', JSON.stringify(done.error));
    assert.equal(outlineCalls, 2);
    assert.equal(done.result.outline.chapters.length, 3);
    assert.match(sysTexts[1], /CORRECTION REQUIRED:/);
    assert.match(sysTexts[1], /EXACTLY 3 items/);
  } finally {
    await workspace.close();
  }
});

test('scenes stage normalizes extra sceneNumber keys and trailing commas', async () => {
  const domain = memoryDomain(novelDomainSpec);
  const workspace = new NovelWorkspace(async () => domain);
  const call = (payload, generate) => workspace.operate(payload, { generate });
  const rawScenes = `{
    "scenes": [
      { "sceneNumber": 1, "locationTime": "深夜药铺", "intent": "稳住债主", "friction": "周奎强闯", "change": "发现欠条破绽", },
      { "sceneNumber": 2, "locationTime": "破院门外", "intent": "反客为主", "friction": "乡邻围观起哄", "change": "迫使周奎签字画押", },
    ]
  }`;
  try {
    let { book } = await call({
      action: 'novel.create',
      brief: { ...brief, title: '分场清洗测试', format: 'short', chapterCount: 1, target: 2000 },
    });
    ({ book } = await call({
      action: 'novel.update',
      id: book.id,
      revision: book.revision,
      patch: { kind: 'outline', outline: { ...outline, chapters: [outline.chapters[0]] } },
    }));
    const job = await call(
      { action: 'novel.generate', id: book.id, chapterId: book.chapters[0].id, revision: book.revision, step: 'scenes' },
      async () => ({ raw: rawScenes, truncated: false }),
    );
    const done = await waitForResult(call, book.id, job.generationId);
    assert.equal(done.status, 'completed', JSON.stringify(done.error));
    assert.equal(done.result.scenes.length, 2);
    assert.equal('sceneNumber' in done.result.scenes[0], false);
  } finally {
    await workspace.close();
  }
});

test('outline parser strips <think> blocks, ignores decoy braces, and repairs unescaped Chinese quotes and literal newlines', async () => {
  const domain = memoryDomain(novelDomainSpec);
  const workspace = new NovelWorkspace(async () => domain);
  const call = (payload, generate) => workspace.operate(payload, { generate });
  const noisyPayload = `<think>需要先构造 {logline, arc} 结构。</think>
这里先给你一个说明{请核对}，下面是正式 JSON：
\`\`\`json
{
  "logline": "七界尊主封修入凡被堵门。",
  "arc": "第一段：封修入凡压制修为
第二段：巧破赤霞观死局",
  "cast": [
    { "name": "封修", "desire": "熬过十二日契约", "contradiction": "绝不能动半丝神力", "arc": "从冷漠到护短" }
  ],
  "rules": ["不可动用神力"],
  "chapters": [
    {
      "title": "债主堵门",
      "viewpoint": "第三人称全知",
      "goal": "保住药铺与阿木",
      "conflict": "执事冷笑"三日不还就拘魂",还要砸了招牌",
      "turn": "封修反查契约漏洞",
      "ending": "当场反将一军"
    }
  ]
}
\`\`\``;
  try {
    const { book } = await call({
      action: 'novel.create',
      brief: { ...brief, title: '思考块与未转义引号修复测试', format: 'short', pov: 'third-omniscient', chapterCount: 1, target: 2500 },
    });
    const job = await call({ action: 'novel.generate', id: book.id, revision: book.revision, step: 'outline' }, async () => ({ raw: noisyPayload, truncated: false }));
    const done = await waitForResult(call, book.id, job.generationId);
    assert.equal(done.status, 'completed', JSON.stringify(done.error));
    assert.equal(done.result.outline.chapters.length, 1);
    assert.match(done.result.outline.chapters[0].conflict, /三日不还就拘魂/);
  } finally {
    await workspace.close();
  }
});

test('non-JSON outline failure reports diagnostic length and head preview', async () => {
  const domain = memoryDomain(novelDomainSpec);
  const workspace = new NovelWorkspace(async () => domain);
  const call = (payload, generate) => workspace.operate(payload, { generate });
  try {
    const { book } = await call({
      action: 'novel.create',
      brief: { ...brief, title: '非JSON诊断测试', format: 'short', chapterCount: 1, target: 2500 },
    });
    const job = await call(
      { action: 'novel.generate', id: book.id, revision: book.revision, step: 'outline' },
      async () => ({ raw: '抱歉，我无法按此格式输出，直接写一段正文故事吧……', truncated: false }),
    );
    const done = await waitForResult(call, book.id, job.generationId);
    assert.equal(done.status, 'failed');
    assert.equal(done.error?.code, 'invalid-model-output');
    assert.match(done.error?.message || '', /len=\d+/);
    assert.match(done.error?.message || '', /head=/);
  } finally {
    await workspace.close();
  }
});

test('agent-providers surfaces upstream Verification Required banner as model-failed instead of invalid-model-output', async () => {
  const { EventEmitter } = await import('node:events');
  const fakeSpawn = () => {
    const child = new EventEmitter();
    child.stdout = new EventEmitter();
    child.stderr = new EventEmitter();
    child.stdin = { write() {}, end() {} };
    queueMicrotask(() => {
      child.stdout.emit('data', Buffer.from('⚠ Verification Required', 'utf8'));
      child.emit('close', 0);
    });
    return child;
  };
  const svc = createAgentProvidersService({}, { spawnImpl: fakeSpawn });
  await assert.rejects(
    svc.generateText({
      provider: { id: 'antigravity-test', kind: 'antigravity', name: 'Antigravity', executable: 'agy', homeDir: '' },
      model: 'gemini-4-neon-high',
      sysText: 'sys',
      userText: 'user',
      outputFormat: 'json',
    }),
    err => err?.code === 'model-failed' && /身份验证|Verification Required/.test(err?.message || ''),
  );
});
