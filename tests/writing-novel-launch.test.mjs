import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { decodeHtmlEntities, extractArticleFromHtml } from '../src/article-extract.js';
import { validateFanqieUrl, validateXhsUrl } from '../src/browser-drafts.js';
import { checkImageDirectory } from '../src/connections.js';
import { reviewContentHash } from '../src/content-fingerprint.js';
import { fetchHotspots, parseRssItems } from '../src/hotspots.js';
import { createMediaService } from '../src/media.js';
import { splitManuscript } from '../src/novel-manuscript.js';
import { NovelMarket } from '../src/novel-market.js';
import { canCleanRun, hasUnadoptedRunOutput, protectRunOutput } from '../src/run-cleanup.js';
import { createWeChatService } from '../src/wechat-api.js';
import { NovelWorkspace, novelDomainSpec } from '../src/novel.js';
import { analyzeShortStoryHook, buildShortVariantBrief, novelPlanShortLength, novelPresetDefaults, rankNovelGenres } from '../src/novel-presets.js';

const qidianPage = names => new Response('<script id="vite-plugin-ssr_pageContext" type="application/json">' + JSON.stringify({
  pageContext: { pageProps: { pageData: { records: names.map((cat, i) => ({ bid: String(i + 1), rankNum: i + 1, cat, subCat: cat })) } } },
}) + '</script>');

test('platform market samples refresh dynamically, coalesce calls and retain dated stale sources', async () => {
  const requests = [];
  let now = Date.parse('2026-12-01T06:00:00Z');
  let mode = '科幻';
  const service = new NovelMarket({ now: () => now, async fetchImpl(url, options) {
    requests.push({ url, options });
    if (mode === 'offline') throw new Error('temporarily unavailable');
    return qidianPage([mode, mode, mode, '都市']);
  } });
  try {
    const [first, concurrent] = await Promise.all([service.read({ platformId: 'qidian' }), service.read({ platformId: 'qidian' })]);
    assert.equal(requests.length, 1);
    assert.deepEqual(first, concurrent);
    const [chart] = first.sources;
    assert.equal(chart.status, 'live');
    assert.equal(chart.sampleSize, 4);
    assert.equal(chart.categories[0].genreId, 'scifi');
    assert.equal(rankNovelGenres({ platformId: 'qidian', sources: first.sources })[0], 'scifi');
    assert.equal(requests[0].url, 'https://m.qidian.com/rank/yuepiao/');
    assert.equal(requests[0].options.redirect, 'error');
    mode = '仙侠';
    const cached = (await service.read({ platformId: 'qidian' })).sources[0];
    assert.equal(cached.status, 'cached');
    assert.equal(cached.categories[0].genreId, 'scifi');
    now += 60000;
    const latest = await service.read({ platformId: 'qidian', refresh: true });
    assert.equal(rankNovelGenres({ platformId: 'qidian', sources: latest.sources })[0], 'xianxia');
    assert.equal(rankNovelGenres({ platformId: 'qidian', idea: '我想写一个刑侦推理档案', sources: latest.sources })[0], 'mystery');
    const recommended = rankNovelGenres({ idea: '想写悬疑和亲情，不加爱情线。', sources: [{ ...chart, platformId: 'jinjiang',
      categories: [{ genreId: 'romance', count: 4, labels: ['言情'] }],
    }] });
    assert.equal(recommended[0], 'mystery');
    assert.ok(!recommended.slice(0, 4).includes('romance'));
    mode = 'offline';
    now += 60000;
    const stale = (await service.read({ platformId: 'qidian', refresh: true })).sources[0];
    assert.equal(stale.status, 'stale');
    assert.equal(stale.observedAt, latest.sources[0].observedAt);
    now += 8 * 24 * 60 * 60 * 1000;
    const unavailable = (await service.read({ platformId: 'qidian' })).sources[0];
    assert.equal(unavailable.status, 'unavailable');
    assert.equal(unavailable.observedAt, undefined);
    assert.deepEqual((await service.read({ platformId: 'independent', refresh: true })).sources, []);
    assert.equal(requests.length, 4);
  } finally { service.close(); }
});

test('public market parsers distinguish ranked titles, category menus and publisher intake', async () => {
  const fanqie = `<script>window.__INITIAL_STATE__={"rank":{"book_list":[{"bookId":"a","curent_category_id":1},{"bookId":"b","curent_category_id":1},{"bookId":"c","curent_category_id":1}],"rankCategoryTypeList":{"male":[{"id":1,"name":"历史架空"}],"female":[{"id":2,"name":"现代言情"}]},"rankVersion":undefined}}; })()</script><p>统计时间截止至12-01 24:00</p>`;
  const jj = '<h1>月度排行榜</h1><th>作品积分</th>' + ['原创-言情-近代现代-爱情', '原创-言情-架空历史-爱情', '原创-纯爱-古色古香-奇幻'].map(label => `<td class="rank">${label}</td>`).join('');
  const qimao = '<div class="rank-list-wrap">大热榜' + ['都市高武', '架空历史', '东方玄幻'].map(label => `<span class="s-book-info clearfix"><a href="/zuozhe/a/">作者</a><a href="/shuku/a-201-a-1/">${label}</a></span>`).join('') + '</div>';
  let qimaoBlocked = false;
  const service = new NovelMarket({ async fetchImpl(url) {
    if (url.includes('fanqienovel')) return new Response(fanqie);
    if (url.includes('qidian')) return qidianPage(['仙侠', '现实', '玄幻']);
    if (url.includes('jjwxc')) return new Response(jj);
    if (url.includes('welfare-police')) return new Response('<title>签约政策</title><p>主收都市、玄幻、历史、网游。</p>');
    return qimaoBlocked ? new Response('unavailable', { status: 503 }) : new Response(qimao);
  } });
  try {
    const { sources } = await service.read();
    assert.deepEqual(sources.map(item => item.id), ['fanqie-rank', 'fanqie-catalog', 'qidian-rank', 'jinjiang-rank', 'qimao-rank']);
    assert.ok(sources.every(item => item.status === 'live'));
    assert.equal(sources[0].withinCategory, true);
    assert.equal(sources[0].period, '12-01 24:00');
    assert.equal(sources[1].kind, 'catalog');
    assert.ok(sources[3].categories.some(item => item.genreId === 'period'));
    assert.ok(sources[4].categories.every(item => item.labels.every(label => label !== '作者')));
    qimaoBlocked = true;
    const backup = (await service.read({ platformId: 'qimao', refresh: true })).sources;
    assert.equal(backup.find(item => item.id === 'qimao-rank').status, 'stale');
    assert.equal(backup.find(item => item.id === 'qimao-commission').kind, 'catalog');
  } finally { service.close(); }
});

function storage() {
  const values = new Map(Object.keys(novelDomainSpec.tables).map(name => [name, new Map()]));
  return {
    table(name) {
      const rows = values.get(name);
      return { get: id => rows.get(id), entries: () => rows.entries(), delete: id => rows.delete(id),
        put: async (id, value) => rows.set(id, novelDomainSpec.tables[name].valueSchema.parse(value)) };
    },
    close() {},
  };
}

const initialIdea = '一间旧钟表铺能借出一天时间，女儿想知道父亲为什么把某日留在店里。主线是亲情与悬疑。';
const pitches = [
  ['idea-first', '找不回的星期五', '女儿拆下父亲停在星期五的旧表，指针拨过十二点时发现购货小票多出一笔借给她的时间。', '从父亲留下的顾客欠条倒查他逐次放弃的一天。'],
  ['serial', '借一天的钟表铺', '女儿继承铺面，接到三位请求借同一天的客人。留下任何一位的订单，就会使另一段旧账到期。', '每位借时客人带来新代价，订单最终拼成父亲留下的年月表。'],
  ['reframe', '未被拆开的机芯', '返乡替父亲销户的女儿先接到一份钟表铺给自己的死亡证明，签字会让过去一日失效。', '女儿在每个被改写的日期里重判自己与父亲的责任。'],
].map(([direction, title, premise, engine], i) => ({
  direction, title, premise, engine, genreId: 'mystery', platformId: 'qidian',
  voice: '克制叙述，用手部动作和停顿表现亲人分歧。', pov: i === 1 ? 'third-limited' : 'first',
  audience: '喜欢在家庭关系里追踪证据和隐瞒的读者。', opening: `女儿当面核对第${i + 1}张旧票，发现父亲签名的位置发生变化。`,
  tradeoff: '开篇要用具体事件说明借时规则，保留足够篇幅交代父女关系。',
}));

async function complete(workspace, id, generationId) {
  for (let n = 0; n < 80; n++) {
    const outcome = await workspace.operate({ action: 'novel.status', id, generationId });
    if (outcome.status !== 'running') return outcome;
    await new Promise(resolve => setImmediate(resolve));
  }
  assert.fail('novel generation did not complete');
}

test('three directions respect locked choices, support editorial comparison and survive as a new novel brief', async () => {
  const data = storage();
  const sample = { id: 'qidian-rank', platformId: 'qidian', status: 'live', kind: 'rank', scope: '主站月票榜', sampleSize: 20,
    observedAt: '2026-12-01T05:00:00Z', categories: [{ genreId: 'mystery', count: 3, labels: ['悬疑'] }] };
  const marketReads = [];
  const market = { async read(input) { marketReads.push(input); return { sources: [sample], checkedAt: sample.observedAt }; } };
  const workspace = new NovelWorkspace(async () => data, { market });
  const id = randomUUID();
  const input = { action: 'novel.launch.generate', id, idea: initialIdea, platformId: 'qidian', genreId: 'mystery', language: 'zh', useMarket: true };
  try {
    let calls = 0;
    const { generationId } = await workspace.operate(input, { async generate(options) {
      calls++;
      const payload = JSON.parse(options.userText);
      assert.equal(options.outputFormat, 'json');
      assert.equal(payload.idea, initialIdea);
      assert.equal(payload.lockedGenre, 'mystery');
      assert.equal(payload.lockedPlatform, 'qidian');
      assert.ok(payload.market.some(item => item.id === 'qidian-rank' && item.scope === '主站月票榜'));
      return { raw: JSON.stringify({ options: calls === 1 ? [pitches[0], pitches[0], pitches[2]] : pitches }) };
    } });
    const ready = await complete(workspace, id, generationId);
    assert.equal(ready.status, 'completed', JSON.stringify(ready.error));
    assert.equal(calls, 2);
    assert.deepEqual(marketReads, [{ platformId: 'qidian' }]);
    assert.deepEqual((await workspace.operate({ action: 'novel.list' })).books, []);
    assert.equal(ready.result.proposals.length, 3);
    const chosen = ready.result.proposals[1];
    assert.deepEqual(chosen.sourceLinks, [{ id: 'qidian-rank', labels: ['悬疑'], count: 3 }]);
    assert.equal(chosen.brief.title, pitches[1].title);
    assert.equal(chosen.brief.target, 2500);
    const { book } = await workspace.operate({ action: 'novel.create', brief: { ...chosen.brief, title: '已修改书名' } });
    assert.equal(book.brief.title, '已修改书名');
    assert.deepEqual(book.brief.launch, chosen.brief.launch);
    const read = await workspace.operate({ action: 'novel.read', id: book.id });
    assert.deepEqual(read.book.brief, book.brief);
    const outline = await workspace.operate({ action: 'novel.generate', id: book.id, revision: book.revision, step: 'outline' }, { async generate({ userText }) {
      const { brief } = JSON.parse(userText);
      assert.equal(brief.launch.engine, pitches[1].engine);
      return { raw: JSON.stringify({ logline: '旧表停在一个秘密的日期。', arc: '从订出借时规矩开始，写到归还最后一日。',
        cast: [{ name: '女儿', desire: '找回父亲留下的时间', contradiction: '害怕知道父亲的决定', arc: '主动承担决定' }], rules: [],
        chapters: Array.from({ length: brief.chapterCount }, (_, i) => ({ title: `第${i + 1}章`, viewpoint: '女儿', goal: '找到旧票', conflict: '来客不承认旧账', turn: '欠账显示在机芯上', ending: '选中一张旧票' })),
      }) };
    } });
    assert.equal((await complete(workspace, book.id, outline.generationId)).status, 'completed');
  } finally { await workspace.close(); }
});

test('independent creation skips source requests and a completed set can be regenerated safely', async () => {
  const data = storage();
  const workspace = new NovelWorkspace(async () => data, { market: { read() { assert.fail('independent writing must not contact market sources'); } } });
  const id = randomUUID();
  const input = { action: 'novel.launch.generate', id, idea: initialIdea, platformId: 'independent', genreId: 'auto', language: 'zh', useMarket: true,
    previous: [{ title: pitches[0].title, engine: pitches[0].engine }] };
  let attempts = 0;
  try {
    const { generationId } = await workspace.operate(input, { async generate({ userText }) {
      const payload = JSON.parse(userText);
      assert.deepEqual(payload.market, []);
      assert.equal(payload.readership, undefined);
      assert.deepEqual(payload.previousDirections, input.previous);
      const proposals = pitches.map((pitch, i) => ({ ...pitch, platformId: 'independent',
        ...(attempts > 0 && i === 0 ? { title: '没有去过的雨天', engine: '借走记忆里的一天会使尚在的人忘记某个称呼。' } : {}),
      }));
      attempts++;
      return { raw: JSON.stringify({ options: proposals }) };
    } });
    const ready = await complete(workspace, id, generationId);
    assert.equal(ready.status, 'completed');
    assert.equal(attempts, 2);
    assert.ok(ready.result.proposals.every(item => item.brief.launch.platformId === 'independent' && !item.sourceLinks.length));
  } finally { await workspace.close(); }
});

test('a manual project can save genre and platform defaults without invoking a model', async () => {
  const workspace = new NovelWorkspace(async () => storage());
  try {
    const preset = { genreId: 'period-life', platformId: 'fanqie' };
    const fields = novelPresetDefaults({ ...preset, language: 'zh' });
    const { book } = await workspace.operate({ action: 'novel.create', brief: { ...fields, title: '街坊里的盐铺',
      premise: '盐铺交给姐弟两人一起管理。', canon: '', language: 'zh', preset,
    } });
    assert.deepEqual(book.brief.preset, preset);
    assert.equal(book.brief.genre, '古风世情');
    assert.equal(book.brief.target, 1900);
    assert.match(book.brief.voice, /礼俗/);
    assert.match(book.brief.voice, /移动端/);
  } finally { await workspace.close(); }
});

test('runNovelLaunch accepts optional creativeNote and extracts JSON wrapped in prose or fences', async () => {
  const data = storage();
  const workspace = new NovelWorkspace(async () => data, { market: { async read() { return { sources: [], checkedAt: null }; } } });
  const id = randomUUID();
  try {
    const { generationId } = await workspace.operate({
      action: 'novel.launch.generate',
      id,
      idea: initialIdea,
      platformId: 'qidian',
      genreId: 'mystery',
      language: 'zh',
      useMarket: false,
      creativeNote: '快节奏强钩子、无CP',
    }, {
      async generate({ userText }) {
        const parsed = JSON.parse(userText);
        assert.equal(parsed.creativePreference, '快节奏强钩子、无CP');
        return {
          raw: `以下是三个构思方向：\n\`\`\`json\n${JSON.stringify({ options: pitches })}\n\`\`\`\n希望符合预期。`,
        };
      },
    });
    const ready = await complete(workspace, id, generationId);
    assert.equal(ready.status, 'completed');
    assert.equal(ready.result.proposals.length, 3);
  } finally { await workspace.close(); }
});

test('novel error notice forces row layout and client includes stale-Host fallback + legacy brief compatibility', async () => {
  const css = await fs.readFile(path.resolve(process.cwd(), 'src/style.css'), 'utf8');
  assert.match(css, /\.cs-ddb4-novel-error\{[^}]*flex-direction:row/);
  const client = await fs.readFile(path.resolve(process.cwd(), 'src/novel-client.js'), 'utf8');
  assert.ok(client.includes('novelLaunchIsStaleActionError'));
  assert.ok(client.includes('novelLaunchIsStaleBriefError'));
  assert.ok(client.includes('novelLaunchStripLegacyBrief'));
  assert.ok(client.includes('novelLaunchParseFallback'));
});

test('short-story presets and launch pipeline support Fanqie/Qimao scales and multi-round infinite rerolls', async () => {
  const stdFanqie = novelPresetDefaults({ platformId: 'fanqie', genreId: 'speculative', language: 'zh', format: 'short', shortScale: 'standard' });
  assert.equal(stdFanqie.format, 'short');
  assert.equal(stdFanqie.chapterCount, 4);
  assert.equal(stdFanqie.target, 2000);
  assert.equal(stdFanqie.pov, 'first');
  assert.match(stdFanqie.voice, /番茄短故事/);

  const singleQimao = novelPresetDefaults({ platformId: 'qimao', genreId: 'romance', language: 'zh', format: 'short', shortScale: 'single' });
  assert.equal(singleQimao.format, 'short');
  assert.equal(singleQimao.chapterCount, 1);
  assert.equal(singleQimao.target, 6000);
  assert.match(singleQimao.voice, /七猫短故事/);

  const data = storage();
  const workspace = new NovelWorkspace(async () => data, { market: { async read() { return { sources: [], checkedAt: null }; } } });
  const id = randomUUID();
  const shortOptions = [
    { ...pitches[0], genreId: 'speculative', platformId: 'fanqie', pov: 'first', title: '零点退婚倒计时' },
    { ...pitches[1], genreId: 'speculative', platformId: 'fanqie', pov: 'first', title: '读心婚礼反杀指南' },
    { ...pitches[2], genreId: 'speculative', platformId: 'fanqie', pov: 'first', title: '她听见了伴郎的心声' },
  ];
  const previous = Array.from({ length: 6 }, (_, i) => ({ title: `旧脑洞${i + 1}`, engine: `旧反转引擎${i + 1}` }));
  try {
    const { generationId } = await workspace.operate({
      action: 'novel.launch.generate',
      id,
      idea: '领证前夜听见未婚夫心声发现他在倒数送我进精神病院，我要反杀。',
      platformId: 'fanqie',
      genreId: 'speculative',
      language: 'zh',
      useMarket: false,
      format: 'short',
      shortScale: 'standard',
      previous,
    }, {
      async generate({ sysText, userText }) {
        assert.match(sysText, /short-fiction commissioning editor/i);
        const parsed = JSON.parse(userText);
        assert.equal(parsed.format, 'short');
        assert.equal(parsed.shortScale, 'standard');
        assert.equal(parsed.targetTotalLength, 8000);
        assert.equal(parsed.previousDirections.length, 6);
        return { raw: JSON.stringify({ options: shortOptions }) };
      },
    });
    const ready = await complete(workspace, id, generationId);
    assert.equal(ready.status, 'completed', JSON.stringify(ready.error));
    assert.equal(ready.result.proposals.length, 3);
    assert.equal(ready.result.proposals[0].brief.format, 'short');
    assert.equal(ready.result.proposals[0].brief.chapterCount, 4);
    assert.equal(ready.result.proposals[0].brief.target, 2000);
  } finally { await workspace.close(); }
});

test('novelPlanShortLength and customTarget/customChapterCount honor user-specified word counts', async () => {
  assert.deepEqual(novelPlanShortLength(3000, 'zh'), { chapterCount: 1, target: 3000, total: 3000 });
  assert.deepEqual(novelPlanShortLength(15000, 'zh'), { chapterCount: 6, target: 2500, total: 15000 });
  assert.deepEqual(novelPlanShortLength(10000, 'zh', 1), { chapterCount: 1, target: 10000, total: 10000 });

  const data = storage();
  const workspace = new NovelWorkspace(async () => data, { market: { async read() { return { sources: [], checkedAt: null }; } } });
  const id = randomUUID();
  const customOptions = [
    { ...pitches[0], genreId: 'speculative', platformId: 'fanqie', pov: 'first', title: '自定义一万五千字短篇' },
    { ...pitches[1], genreId: 'speculative', platformId: 'fanqie', pov: 'first', title: '六节高能反转' },
    { ...pitches[2], genreId: 'speculative', platformId: 'fanqie', pov: 'first', title: '自控节奏试错版' },
  ];
  try {
    const { generationId } = await workspace.operate({
      action: 'novel.launch.generate',
      id,
      idea: initialIdea,
      platformId: 'fanqie',
      genreId: 'speculative',
      language: 'zh',
      useMarket: false,
      format: 'short',
      customChapterCount: 6,
      customTarget: 2500,
    }, {
      async generate({ userText }) {
        const parsed = JSON.parse(userText);
        assert.equal(parsed.sectionCount, 6);
        assert.equal(parsed.perSectionTarget, 2500);
        assert.equal(parsed.targetTotalLength, 15000);
        return { raw: JSON.stringify({ options: customOptions }) };
      },
    });
    const ready = await complete(workspace, id, generationId);
    assert.equal(ready.status, 'completed', JSON.stringify(ready.error));
    assert.equal(ready.result.proposals[0].brief.chapterCount, 6);
    assert.equal(ready.result.proposals[0].brief.target, 2500);
  } finally { await workspace.close(); }
});

test('analyzeShortStoryHook and buildShortVariantBrief support hook diagnostics and 6 directed trial mutations', () => {
  const hookBody = [
    '“明天十点，把她直接送进三院，别留任何通话记录。”',
    '民政局门口的风吹得我指尖发凉，顾沉正低头替我整理围巾，嘴角还挂着温柔的笑。可我耳边却清清楚楚响着他心里的倒计时：还有十二小时，林家的股份和房子就全是他的了。',
    '我垂下眼，把包里的录音笔按进更深的位置，笑着挽住他的手臂：“好啊，不过进去之前，你猜我包里装了什么？”',
  ].join('\n\n').repeat(3);
  const stats = analyzeShortStoryHook(hookBody, 'zh');
  assert.equal(stats.openingReady, true);
  assert.equal(stats.hasDialogueInHook, true);
  assert.equal(stats.hasTensionPunctuation, true);
  assert.equal(stats.hookScore, 'strong');
  assert.equal(stats.pacingGrade, 'crisp');
  assert.ok(stats.openingUnits >= 260 && stats.openingUnits <= 340);

  const weakStats = analyzeShortStoryHook('很久以前有一个安静的小镇。'.repeat(12), 'zh');
  assert.equal(weakStats.hasDialogueInHook, false);
  assert.equal(weakStats.hookScore, 'weak');

  const baseShort = {
    format: 'short', title: '零点退婚', genre: '脑洞幻想', premise: '听见未婚夫心声后反杀。',
    voice: '快节奏直给。', pov: 'third-limited', language: 'zh', chapterCount: 4, target: 2000,
    canon: '', preset: { platformId: 'fanqie', genreId: 'speculative' },
  };
  const vFirst = buildShortVariantBrief(baseShort, 'first-pov', '零点退婚（第一人称）');
  assert.equal(vFirst.pov, 'first');
  assert.match(vFirst.voice, /第一人称/);

  const vSwitch = buildShortVariantBrief(baseShort, 'switch-platform', '零点退婚（跨平台）');
  assert.equal(vSwitch.preset.platformId, 'qimao');
  assert.match(vSwitch.voice, /七猫短故事/);

  const vDark = buildShortVariantBrief(baseShort, 'darker-twist', '零点退婚（反转加倍）');
  assert.match(vDark.canon, /底牌/);

  const vFast = buildShortVariantBrief(baseShort, 'tight-fast', '零点退婚（精炼提速）');
  assert.ok(vFast.chapterCount * vFast.target < baseShort.chapterCount * baseShort.target);
});

test('backend hardening: article meta quotes, RSS alternate/long URLs, malformed JSON diagnostics, H1 chapter & fenced JSON', async () => {
  // 1. article-extract: meta content with apostrophes + surrogate/uppercase entity handling
  assert.equal(decodeHtmlEntities('A &AMP; B &#55296;'), 'A & B &#55296;');
  const html = `<html><head><meta property="og:title" content="Apple's M4 Era"><meta name="description" content='He said "hello" to the world'></head><body><article><p>${'这是一段足够长用于通过正文提取阈值校验的中文测试段落内容。'.repeat(3)}</p></article></body></html>`;
  const extracted = extractArticleFromHtml(html, 'https://example.com/post');
  assert.equal(extracted.title, "Apple's M4 Era");
  assert.equal(extracted.excerpt, 'He said "hello" to the world');

  // 2. hotspots: Atom rel="alternate" + long URL (>500 chars) + non-JSON diagnostic
  const longQuery = 'x'.repeat(620);
  const atomXml = `<feed><entry><title>Atom Entry Title</title><link rel="self" href="https://example.com/feed.xml"/><link rel="alternate" href="https://example.com/article?q=${longQuery}"/><summary>Summary text</summary></entry></feed>`;
  const rssItems = parseRssItems(atomXml, 'x', 'X / 海外科技', 5);
  assert.equal(rssItems.length, 1);
  assert.equal(rssItems[0].url, `https://example.com/article?q=${longQuery}`);
  const badJsonRes = await fetchHotspots({
    sources: ['zhihu'],
    force: true,
    fetchImpl: async () => new Response('<html>blocked</html>', { status: 200 }),
  });
  assert.equal(badJsonRes.sources[0].status, 'error');
  assert.equal(badJsonRes.sources[0].message, '响应格式异常（非有效 JSON）');

  // 3. novel-manuscript: H1 chapter heading on first line is preserved
  const volumes = splitManuscript('# 第一章 雨夜\n\n雨点打在窗棂上。', {
    bookTitle: '未命名长篇', firstVolume: '第一卷', unnumberedChapter: '序章',
  });
  assert.equal(volumes[0].chapters[0].title, '第一章 雨夜');
  assert.equal(volumes[0].chapters[0].body, '雨点打在窗棂上。');

  // 4. novel-launch: fenced JSON with trailing prose containing braces
  const data = storage();
  const workspace = new NovelWorkspace(async () => data, { market: { async read() { return { sources: [], checkedAt: null }; } } });
  const id = randomUUID();
  try {
    const { generationId } = await workspace.operate({
      action: 'novel.launch.generate', id, idea: initialIdea, platformId: 'qidian', genreId: 'mystery', language: 'zh', useMarket: false,
    }, {
      async generate() {
        return { raw: `建议如下：\n\`\`\`json\n${JSON.stringify({ options: pitches })}\n\`\`\`\n（注：如需调整 {字数} 请告知）` };
      },
    });
    const ready = await complete(workspace, id, generationId);
    assert.equal(ready.status, 'completed', JSON.stringify(ready.error));
    assert.equal(ready.result.proposals.length, 3);
  } finally { await workspace.close(); }
});

test('round 3 backend hardening: wechat non-JSON gateway error, connections text() fallback, browser-drafts credential rejection', async () => {
  // 1. wechat-api: non-JSON response on upload/draft reports wechat-invalid-response instead of fake errcode 200/502
  const wechat = createWeChatService({
    credentials: {
      async readRecord() { return { kind: 'api-key', key: 'secret-123' }; },
      async describeRecord() { return { configured: true, kind: 'api-key' }; },
    },
  }, {
    async fetchImpl(url) {
      if (String(url).includes('/cgi-bin/stable_token')) {
        return new Response(JSON.stringify({ access_token: 'tok-1', expires_in: 7200 }), { status: 200 });
      }
      return new Response('<html>Bad Gateway</html>', { status: 502 });
    },
  });
  await assert.rejects(
    () => wechat.pushDraft({
      note: {
        id: 'n1', title: '测试标题', body: '正文内容'.repeat(20),
        pages: [{ id: 'cover', heading: '测试标题', copy: '摘要', template: 'cover' }],
      },
      settings: { wechat: { appId: 'wx123456' } },
    }),
    err => err?.code === 'wechat-invalid-response' && /502/.test(err.message),
  );

  // 2. connections: checkImageDirectory falls back to response.text() when body.getReader is absent
  const dirRes = await checkImageDirectory({
    settings: { revision: 2, image: { baseUrl: 'https://img.example.com/v1', model: 'flux-pro' } },
    apiKey: 'k-test',
    fetchImpl: async () => ({
      ok: true,
      status: 200,
      headers: { get: () => null },
      body: null,
      text: async () => JSON.stringify({ data: [{ id: 'flux-pro', name: 'Flux Pro' }] }),
    }),
  });
  assert.equal(dirRes.status, 'ready');
  assert.equal(dirRes.code, 'image-directory-ready');

  // 3. browser-drafts: reject embedded credentials in official URLs
  assert.throws(() => validateFanqieUrl('https://user:pass@fanqienovel.com/main/writer/'), err => err?.code === 'invalid-input');
  assert.throws(() => validateXhsUrl('https://user@creator.xiaohongshu.com/publish'), err => err?.code === 'invalid-input');
});

test('round 4 backend hardening: run-cleanup null guards, reviewContentHash nullish pages & media non-streaming body fallback', async () => {
  // 1. run-cleanup: nullish run entries never throw
  assert.equal(hasUnadoptedRunOutput(null), false);
  assert.equal(protectRunOutput(undefined), false);
  assert.equal(canCleanRun(null), false);

  // 2. content-fingerprint: nullish page entry in note.pages does not throw
  const hashWithNullPage = reviewContentHash({ title: 'T', pages: [null, { id: 'p1', heading: 'H', copy: 'C' }] });
  assert.ok(hashWithNullPage.startsWith('review1-'));

  // 3. media: generatePage reads non-streaming response via text() fallback
  const saved = [];
  const tinyPngB64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
  const media = createMediaService({
    credentials: {
      async readRecord() { return { kind: 'api-key', key: 'img-key' }; },
      async modifyRecord(_k, fn) { return fn(null); },
      async deleteRecord() {},
    },
  }, {
    async saveAsset(asset) { const rec = { ...asset, id: randomUUID() }; saved.push(rec); return rec; },
    async getAsset() { return null; },
    async fetchImpl() {
      return {
        ok: true,
        status: 200,
        headers: { get: () => null },
        body: null,
        text: async () => JSON.stringify({ data: [{ b64_json: tinyPngB64 }] }),
      };
    },
  });
  const asset = await media.generatePage({
    note: { id: randomUUID(), platform: 'xiaohongshu', title: 'T', body: 'B', design: { style: 'minimal', template: 'classic', palette: ['#F5F1E8', '#173C42'] }, pages: [{ id: 'p1', heading: 'H', copy: 'C' }] },
    page: { id: 'p1', heading: 'H', copy: 'C', imagePrompt: 'clean desk' },
    settings: { baseUrl: 'https://img.example.com/v1', model: 'gpt-image-1', size: '1024x1536', quality: 'auto' },
    requestId: 'req-1',
  });
  assert.equal(asset.kind, 'raw');
  assert.equal(asset.width, 1);
  assert.equal(saved.length, 1);
});
