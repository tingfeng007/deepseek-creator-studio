/**
 * Standalone Browser Dev Preview for Creator Studio.
 * Runs the real compiled dist/client.js + real local 1242x1656 PNG renderer (src/editorial.js)
 * without requiring DeepSeek Harness Desktop.
 *
 * Usage:
 *   npm run build && npm run preview
 *   PORT=4800 npm run preview
 *   Open http://127.0.0.1:47831/?theme=dark&lang=zh
 */
import http from 'node:http';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { zipSync, strToU8 } from 'fflate';
import { contentFingerprint, reviewContentHash } from '../src/content-fingerprint.js';
import { NovelWorkspace, novelDomainSpec } from '../src/novel.js';
import { defaultNovelCover } from '../src/novel-cover.js';
import { renderNovelCoverPng } from '../src/novel-cover-render.js';

const ROOT = fileURLToPath(new URL('../', import.meta.url));
const PORT = Number(process.env.PORT || 47831);
import { planBook, interviewBook } from '../src/book-plan.js';
import { assistBook } from '../src/book-assist.js';
import { createBooks } from '../src/books.js';
const shelf = new Map();
const booksPreview = createBooks(async () => ({table: () => ({
  get: id => shelf.get(id), entries: () => shelf.entries(), put: (id,value) => shelf.set(id,value), delete: id => shelf.delete(id),
})}));
const previewNovelTables = new Map(Object.keys(novelDomainSpec.tables).map(name => [name, new Map()]));
const novelPreview = new NovelWorkspace(async () => ({
  table(name) {
    const table = previewNovelTables.get(name);
    return { get: id => table.get(id), entries: () => table.entries(), put: (id, value) => table.set(id, value), delete: id => table.delete(id) };
  },
  close() {},
}));

const { renderEditorialPage } = await import(pathToFileURL(resolve(ROOT, 'src/editorial.js')).href);
const { applyVisualStyle, selectRenderPages } = await import(pathToFileURL(resolve(ROOT, 'src/visual.js')).href);
const { WECHAT_CRAFT_STANDARD } = await import(pathToFileURL(resolve(ROOT, 'src/writing-system.js')).href);
const WECHAT_CRAFT_JSON = JSON.stringify(WECHAT_CRAFT_STANDARD);

const DYNAMIC_ASSETS = new Map();

const seedVisuals = [
  {
    key: 'obsidian-1',
    note: {
      title: 'AI 说得越肯定，越要按这 3 步先核对',
      design: applyVisualStyle(null, 'obsidian-gold'),
      pages: [
        { id: 'cover', heading: 'AI 说得肯定，就能信吗？', copy: '回答写得像回事，数字和规定也可能错。\n跟着一个虚构例子练：\n拆说法 → 找原文 → 逐条对照。', layout: 'cover' },
        { id: 'p2', heading: '第一步：先圈出 3 类硬说法', copy: '数字比例：年份、金额、百分比\n制度条款：政策名称、生效日期\n因果结论：明确断言“一定/必然”', layout: 'steps' },
        { id: 'p3', heading: '两种核对方式的效果对比', copy: '只看语气：容易被流畅排版说服\n对照原文：3 分钟定位过时条款\n盲目复用：群里翻车返工成本高\n标清边界：专业度反而更可信', layout: 'comparison' },
      ],
    },
  },
  {
    key: 'kinfolk-1',
    note: {
      title: '独居上班族 5 天不重样省钱晚餐清单',
      design: applyVisualStyle(null, 'kinfolk-linen'),
      pages: [{ id: 'cover', heading: '25 分钟一锅出暖胃晚餐', copy: '周一：番茄肥牛滑蛋烩饭\n周二：蒜香黑椒鸡胸时蔬\n周三：菌菇豆腐鲜虾煲', layout: 'cover' }],
    },
  },
  {
    key: 'swiss-1',
    note: {
      title: '周末 2 小时桌面与电子文件大扫除',
      design: applyVisualStyle(null, 'swiss-grid'),
      pages: [{ id: 'cover', heading: '数字极简：3 步重建文件秩序', copy: '01 清空桌面临时混杂区\n02 按项目周期归档四级目录\n03 建立每周五 10 分钟清空律', layout: 'steps' }],
    },
  },
  {
    key: 'celadon-1',
    note: {
      title: '宋代器物美学与东方书房布置指南',
      design: applyVisualStyle(null, 'celadon-ink'),
      pages: [{ id: 'cover', heading: '宋韵书斋：留白与器物秩序', copy: '色调：天青与宣纸微黄相衬\n陈设：一几一榻，少即是多\n光线：漫射自然光营造静气', layout: 'cover' }],
    },
  },
  {
    key: 'wc-obs',
    note: {
      platform: 'wechat',
      title: '为什么你的知识库越攒越焦虑？从收藏吃灰到可执行工作流的 4 个节点',
      digest: '收藏 800 篇干货不等于掌握。拆解知识管理失效的底层结构原因，附四款主流 AI 工具真实分工表与 15 分钟周复盘闭环。',
      design: { ...applyVisualStyle(null, 'obsidian-gold'), aspectRatio: '2.35:1', wechatTheme: 'tingfeng-vermilion', brandMark: '效率实验室 · 深度周刊' },
      pages: [
        { id: 'cover', heading: '为什么你的知识库==越攒越焦虑==？', copy: '从收藏吃灰到可执行工作流的 4 个关键节点', template: 'cover' },
        { id: 'fig-1', heading: '知识库效率痛点与工作流收益实测对比', copy: '30天未二次翻开率：72%\n跨软件切换耗时占比：41%\n周五15分钟收口复用率：84%\n固定4工具分工检索命中：68%', template: 'bar' },
        { id: 'fig-2', heading: '四周重建个人可执行知识工作流演进轴', copy: '第1周：清理存量，归档 30 天未翻开的纯焦虑收藏\n第2周：锁定分工，拆解/速读/溯源/沉淀各留1款主力\n第3周：固定节律，每周五15分钟只留1条下周行动\n第4周：沉淀资产，把零散笔记转成可复用检查清单', template: 'timeline' },
        { id: 'fig-3', heading: '从收藏吃灰到稳定交付的三个核心指标', copy: '72% | 30天收藏吃灰率 | 未建立输出闭环的常态\n15分钟 | 每周五收口耗时 | 远低于重搭复杂软件\n3倍 | 方案复用率提升 | 围绕30天交付目标筛选', template: 'stat' },
      ],
    },
  },
  {
    key: 'wc-cel',
    note: {
      platform: 'wechat',
      title: '三人小团队如何用 AI 重构每周复盘与知识沉淀',
      digest: '不买昂贵 SaaS、不堆复杂自动化，一套用飞书妙记 + DeepSeek + 本地模板就能跑通的小团队周复盘实践。',
      design: { ...applyVisualStyle(null, 'celadon-ink'), aspectRatio: '2.35:1', wechatTheme: 'tingfeng-vermilion', brandMark: '青瓷书斋 · 方法志' },
      pages: [
        { id: 'cover', heading: '小团队如何用 AI ==重构每周复盘==？', copy: '少开 40% 同步会，把讨论变成可检索的团队资产', template: 'cover' },
        { id: 'fig-1', heading: '推行异步复盘后四个季度的有效决策复用率走势', copy: '2025 Q4：34%\n2026 Q1：49%\n2026 Q2：64%\n2026 Q3：78%\n2026 Q4：87%', template: 'trend' },
        { id: 'fig-2', heading: '同步会议前后的时间结构对比', copy: '会前准备：现场轮流念流水账 vs 会前异步5分钟写清卡点\n会中讨论：漫无目的同步近1小时 vs 只拍板3个关键分歧\n会后沉淀：聊天记录沉底难查 vs 自动归档进决策日志', template: 'comparison' },
      ],
    },
  },
];

for (const item of seedVisuals) {
  for (let i = 0; i < item.note.pages.length; i++) {
    const key = i === 0 ? item.key : `${item.key}-${i + 1}`;
    const buf = await renderEditorialPage(item.note, item.note.pages[i]);
    DYNAMIC_ASSETS.set(key, buf);
  }
}

const previewMedia = {
  async renderNovelCover({ bookId, cover }) {
    const rendered = await renderNovelCoverPng(cover, {});
    const id = randomUUID();
    DYNAMIC_ASSETS.set(id, rendered.bytes);
    return {
      id,
      noteId: bookId,
      pageId: 'novel-cover',
      kind: 'composed',
      mime: rendered.mime,
      width: rendered.width,
      height: rendered.height,
      createdAt: new Date().toISOString(),
    };
  },
};

const SEEDED_NOVEL_IDS = [];
{
  const book1 = await novelPreview.operate({
    action: 'novel.create',
    brief: {
      title: '沧海归墟录',
      genre: '仙侠修真',
      premise: '潮落之后，沉睡三千年的海底古殿重现人间，少年持一柄残剑踏入归墟禁海。',
      voice: '古典冷冽，重意象与人物克制锋芒',
      pov: 'third-limited',
      language: 'zh',
      chapterCount: 8,
      target: 2400,
      canon: '归墟每逢甲子大潮方才显形；海渊古剑不可连续动用三次灵压。',
    },
  });
  let b1Rev = book1.book.revision;
  const ch1 = await novelPreview.operate({ action: 'novel.update', id: book1.book.id, revision: b1Rev, patch: { kind: 'append', title: '第一章 潮落见古碑' } });
  b1Rev = ch1.book.revision;
  const ch1Body = await novelPreview.operate({
    action: 'novel.update',
    id: book1.book.id,
    revision: b1Rev,
    patch: {
      kind: 'chapter',
      chapterId: ch1.chapter.id,
      patch: {
        body: '亥时的东海风声忽然停了。\n\n沈砚站在礁石崖边，看着退潮线一路往深海褪去，裸露出底下青黑色的玄武岩台阶。三百年来渔民只当那是海底暗礁，直到今夜月华压海，石阶尽头那座刻满篆文的镇海碑缓缓浮出水面。\n\n腰间那柄缺了半寸刃口的残剑微微一颤，剑柄暗纹透出一点淡青微光。他知道，师门等了一甲子的归墟门，今夜开了。',
      },
    },
  });
  b1Rev = ch1Body.book.revision;
  const ch2 = await novelPreview.operate({ action: 'novel.update', id: book1.book.id, revision: b1Rev, patch: { kind: 'append', title: '第二章 无名剑匣' } });
  b1Rev = ch2.book.revision;
  await novelPreview.operate({
    action: 'novel.cover.render',
    id: book1.book.id,
    revision: b1Rev,
    cover: {
      ...defaultNovelCover(ch2.book, 'zh'),
      subtitle: '潮落之后，海底古殿重新浮出水面',
      author: '沈墨 · 著',
      badge: '仙侠',
      styleId: 'ink-xianxia',
      layout: 'vertical-calligraphy',
      ratio: '3:4',
      showFrame: true,
    },
  }, { media: previewMedia });
  SEEDED_NOVEL_IDS.push(book1.book.id);

  const book2 = await novelPreview.operate({
    action: 'novel.create',
    brief: {
      format: 'short',
      title: '零点最后一班地铁',
      genre: '悬疑推理',
      premise: '午夜末班车广播提醒不要回应穿红衣的乘客，而那个空座上坐着失踪三年的我自己。',
      voice: '第一人称强代入，节奏紧凑',
      pov: 'first',
      language: 'zh',
      chapterCount: 4,
      target: 2000,
      canon: '末班车只在站台停留九十秒',
    },
  });
  await novelPreview.operate({
    action: 'novel.cover.render',
    id: book2.book.id,
    revision: book2.book.revision,
    cover: {
      ...defaultNovelCover(book2.book, 'zh'),
      subtitle: '不要回应红衣乘客，空座上坐着三年前的自己',
      author: '林深 · 短篇',
      badge: '悬疑短故事',
      styleId: 'neon-thriller',
      layout: 'bottom-poster',
      ratio: '3:4',
      showFrame: true,
    },
  }, { media: previewMedia });
  SEEDED_NOVEL_IDS.push(book2.book.id);
}

// The preview uses local React. The installed plugin continues to use host React.
const reactScripts = new Map();
for (const name of ['react', 'react-dom']) {
  const file = new URL('./umd/' + name + '.production.min.js', import.meta.resolve(name + '/package.json'));
  reactScripts.set('/preview/' + name + '.js', await readFile(file));
}
const HTML = `<!doctype html>
<html lang="zh">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>Creator Studio · Open-Source Preview</title>
  <style>
    :root {
      --dsw-alias-bg-base: #ffffff;
      --dsw-alias-bg-layer-1: #f7f7f8;
      --dsw-alias-bg-layer-2: #eceef2;
      --dsw-alias-label-primary: #181a1f;
      --dsw-alias-label-secondary: #636976;
      --dsw-alias-border-l2: #d8dce3;
      --dsw-alias-brand-primary: #3b5bfd;
      --dsw-alias-state-success-primary: #178a54;
      --dsw-alias-state-warn-primary: #c97a16;
      --dsw-alias-state-error-primary: #d13d49;
    }
    html[data-theme="dark"] {
      --dsw-alias-bg-base: #141518;
      --dsw-alias-bg-layer-1: #1c1e23;
      --dsw-alias-bg-layer-2: #252830;
      --dsw-alias-label-primary: #f1f3f6;
      --dsw-alias-label-secondary: #9aa1ae;
      --dsw-alias-border-l2: #343946;
      --dsw-alias-brand-primary: #6c8cff;
      --dsw-alias-state-success-primary: #38c17f;
      --dsw-alias-state-warn-primary: #f0a944;
      --dsw-alias-state-error-primary: #f06772;
    }
    html, body, #root { margin: 0; padding: 0; width: 100%; height: 100%; font-family: -apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", sans-serif; background: var(--dsw-alias-bg-base); color: var(--dsw-alias-label-primary); }
    #theme-bar { position: fixed; right: 12px; bottom: 12px; z-index: 9999; display: flex; gap: 6px; padding: 5px; border-radius: 999px; background: var(--dsw-alias-bg-layer-1); border: 1px solid var(--dsw-alias-border-l2); box-shadow: 0 4px 12px rgba(0,0,0,.12); }
    #theme-bar button { border: 0; border-radius: 999px; padding: 4px 10px; font-size: 11px; cursor: pointer; background: var(--dsw-alias-bg-base); color: var(--dsw-alias-label-primary); }
  </style>
</head>
<body>
  <div id="root"></div>
  <div id="theme-bar">
    <button id="toggle-theme">切换深/浅色</button>
    <button id="toggle-lang">中 / EN</button>
  </div>
  <script src="/preview/react.js"></script>
  <script src="/preview/react-dom.js"></script>
  <script type="module">
    const { React, ReactDOM: { createRoot } } = window;
    ${contentFingerprint.toString()}
    ${reviewContentHash.toString()}
    const previewDesigns = ${JSON.stringify({ xiaohongshu: applyVisualStyle(null, 'obsidian-gold'), wechat: { ...applyVisualStyle(null, 'obsidian-gold'), aspectRatio: '2.35:1', wechatTheme: 'tingfeng-vermilion' } })};

    const params = new URLSearchParams(location.search);
    if (params.get('theme') === 'dark') document.documentElement.dataset.theme = 'dark';
    if (params.get('clean') === '1') document.getElementById('theme-bar').style.display = 'none';

    let lang = params.get('lang') === 'en' ? 'en' : 'zh';
    const localeListeners = new Set();
    const dicts = {};

    const savedCovers = new Map();
    const sampleNotes = [
      {
        id: '11111111-1111-4111-8111-111111111111',
        platform: 'xiaohongshu',
        revision: 4,
        title: 'AI 说得越肯定，越要按这 3 步先核对',
        titles: [
          '别被 AI 的笃定语气骗了：3 步快速核实清单',
          '大模型一本正经胡说？我每天都在用的 3 步防错法',
        ],
        idea: '给每天用 AI 查资料和写方案的上班族，一套 3 分钟可执行的事前核对清单。',
        body: '用 AI 写完方案、查完规定，看着条理清晰、语气笃定，结果一发群里就被指出数字过时？\\n\\n问题不在 AI 不能用，而在我们常把“说得像真的”当成“已经核实”。分享一套 3 步核对清单（以教学虚构例子演示）：\\n\\n第一步：拆出硬说法。把日期、比例、条款、来源单独圈出来，不急着改文风。\\n第二步：只找一手原文。优先查官网公告、产品文档或原始报表，不拿二次转述互相印证。\\n第三步：标清边界。核不准的就删掉或注明“待确认”，宁可少一句，也别留下硬伤。\\n\\n提醒：这套流程适合日常办公核对，不能替代专业法务或医疗审查。',
        topics: ['AI效率工具', '职场防坑指南', '信息核查', '小红书创作'],
        status: 'writing',
        accountId: '22222222-2222-4222-8222-222222222222',
        design: {
          template: 'black-gold-editorial-v1',
          style: '曜石黑金（obsidian-gold）：炭黑微纹理、暖白宋体、橙金数字、琥珀玻璃与精细金属边光。',
          palette: ['#101112', '#F4EEDF', '#FFA348'],
        },
        pages: [
          { id: 'cover', heading: 'AI 说得肯定，就能信吗？', copy: '回答写得像回事，数字和规定也可能错。\\n跟着一个虚构例子练：\\n拆说法 → 找原文 → 逐条对照。', template: 'cover', assetId: 'obsidian-1' },
          { id: 'p2', heading: '第一步：先圈出 3 类硬说法', copy: '数字比例：年份、金额、百分比\\n制度条款：政策名称、生效日期\\n因果结论：明确断言“一定/必然”', template: 'steps', assetId: 'obsidian-1-2' },
          { id: 'p3', heading: '两种核对方式的效果对比', copy: '只看语气：容易被流畅排版说服\\n对照原文：3 分钟定位过时条款\\n盲目复用：群里翻车返工成本高\\n标清边界：专业度反而更可信', template: 'comparison', assetId: 'obsidian-1-3' },
          { id: 'p4', heading: '发出去前最后 3 项自查', copy: '来源可溯：关键数字都能点到原文\\n日期有效：确认是最新版本\\n边界明确：未核实的直接注明待确认', template: 'cards' },
        ],
        review: { summary: '整体结构清晰，步骤具体，明确区分了教学示例与适用边界。', issues: [] },
        createdAt: '2026-11-18T08:00:00Z',
        updatedAt: '2026-11-19T10:20:00Z',
      },
      {
        id: '33333333-3333-4333-8333-333333333333',
        platform: 'xiaohongshu',
        revision: 2,
        title: '独居上班族 5 天不重样省钱晚餐清单',
        idea: '给下班只有 25 分钟做饭的独居上班族，准备 5 顿高蛋白低预算晚餐。',
        body: '下班到家 8 点，点外卖又贵又油，自己做又怕洗一堆锅。整理了一套 25 分钟一锅出晚餐清单。',
        topics: ['独居晚餐', '省钱做饭'],
        status: 'ready',
        scheduledAt: new Date().toISOString().slice(0, 8) + '24',
        design: { template: 'black-gold-editorial-v1', style: '杂志暖宣（kinfolk-linen）：暖米亚麻纸纹、深棕衬线墨字、陶土赤褐点缀与画册留白画框。', palette: ['#F6F1E7', '#1E1A17', '#C85A32'] },
        pages: [{ id: 'cover', heading: '25 分钟一锅出暖胃晚餐', copy: '周一：番茄肥牛滑蛋烩饭\\n周二：蒜香黑椒鸡胸时蔬\\n周三：菌菇豆腐鲜虾煲', template: 'cover', assetId: 'kinfolk-1' }],
        createdAt: '2026-11-17T08:00:00Z',
        updatedAt: '2026-11-18T14:00:00Z',
      },
      {
        id: '44444444-4444-4444-8444-444444444444',
        platform: 'xiaohongshu',
        revision: 1,
        title: '周末 2 小时桌面与电子文件大扫除',
        idea: '按顺序分 3 组清理桌面、下载文件夹和云盘。',
        body: '每次找文件都要翻半天？按这套瑞士网格法用 2 小时彻底理顺。',
        topics: ['整理收纳', '数字极简'],
        status: 'ready',
        design: { template: 'black-gold-editorial-v1', style: '瑞士极简（swiss-grid）：包豪斯精密网格、冷灰白纸面、纯黑几何排版与朱红秩序标尺。', palette: ['#F3F5F8', '#111317', '#E63946'] },
        pages: [{ id: 'cover', heading: '数字极简：3 步重建文件秩序', copy: '01 清空桌面临时混杂区\\n02 按项目周期归档四级目录\\n03 建立每周五 10 分钟清空律', template: 'steps', assetId: 'swiss-1' }],
        createdAt: '2026-11-16T08:00:00Z',
        updatedAt: '2026-11-16T08:00:00Z',
      },
      {
        id: '66666666-6666-4666-8666-666666666666',
        platform: 'xiaohongshu',
        revision: 1,
        title: '宋代器物美学与东方书房布置指南',
        idea: '用天青色与宣纸留白打造安静耐看的阅读角落。',
        body: '书房不必堆满昂贵摆件，掌握天青色与木质纹理的比例就能静下心来。',
        topics: ['东方美学', '书房布置'],
        status: 'published',
        scheduledAt: new Date().toISOString().slice(0, 8) + '19',
        accountId: '77777777-7777-4777-8777-777777777777',
        metrics: { views: 8420, ctr: 9.4, likes: 412, saves: 638, comments: 47, follows: 89, memo: '收藏点赞比 1.55x，书房布局细节很受欢迎，适合延伸做灯具与收纳续篇。', recordedAt: '2026-11-20' },
        design: { template: 'black-gold-editorial-v1', style: '宋韵青瓷（celadon-ink）：天青宣纸肌理、松烟墨宋体、朱砂印章点睛与古典双线栏框。', palette: ['#ECF2EE', '#162420', '#B84A39'] },
        pages: [{ id: 'cover', heading: '宋韵书斋：留白与器物秩序', copy: '色调：天青与宣纸微黄相衬\\n陈设：一几一榻，少即是多\\n光线：漫射自然光营造静气', template: 'cover', assetId: 'celadon-1' }],
        createdAt: '2026-11-15T08:00:00Z',
        updatedAt: '2026-11-15T08:00:00Z',
      },
      {
        id: '88888888-8888-4888-8888-888888888888',
        platform: 'wechat',
        revision: 3,
        title: '为什么你的知识库越攒越焦虑？从收藏吃灰到可执行工作流的 4 个节点',
        titles: [
          '收藏了 800 篇干货还是没成长？问题出在缺少这 1 个收口动作',
          '别再给知识库打工了：一套每周只花 15 分钟的可执行工作流',
        ],
        digest: '收藏 800 篇干货不等于掌握。拆解知识管理失效的底层结构原因，附四款主流 AI 工具真实分工表与 15 分钟周复盘闭环。',
        author: '林舟',
        idea: '面向长期被信息过载困扰的知识工作者，深度拆解如何用 4 个清晰节点把“资料堆积”重构为“可执行工作流”。',
        body: '很多人打开手机或电脑的收藏夹，里面躺着几百篇“必看干货”“深度长文”“保姆级模板”，但真到写方案、做决策的那一刻，却一篇也用不上。\\n\\n> 收藏 100 篇干货不等于掌握，真正拉开差距的，是 24 小时内从 1 篇里挑出 1 个动作做完。\\n\\n## 01 为什么“越整理越焦虑”？看清输入与产出的错配\\n\\n大多数知识库失效，不是因为工具不够高级，而是我们把**“占有资料的确定感”**误当成了**“解决问题的能力”**。根据[知识工作流效率观察报告](https://example.com/workflow-report)的长期跟踪，当你没有明确当前 30 天内要解决的 3 个真实问题时，所有收藏都只是没有索引的库存。\\n\\n在开始整理之前，先用一句话写清本周真正要交付的成果，把==信息筛选权==从算法手里拿回自己手里。\\n\\n## 02 四款主流研究工具的真实分工与边界\\n\\n与其不停收藏新工具，不如为“拆解、速读、溯源、沉淀”四个固定动作各留一款主力工具，并明确它们各自不擅长的边界：\\n\\n| 主力工具 | 最强场景 | 边界提醒 |\\n| --- | --- | --- |\\n| DeepSeek | 深度逻辑拆解与长文初稿 | 需人工核对一手出处 |\\n| Kimi | 百页 PDF 财报与论文速读 | 提问须带对比维度 |\\n| 秘塔AI搜索 | 公开政策与一手引用溯源 | 核查发布日期与版本 |\\n| Obsidian | 长期本地卡片与双链沉淀 | 忌过度折腾插件 |\\n\\n![四款高频研究工具真实分工表](slide:2)\\n\\n## 03 每周五 15 分钟：让收藏真正变成肌肉记忆\\n\\n把复杂的年度整理拆解成每周五下班前的 15 分钟固定节律：\\n\\n1. 清空本周临时收件箱，超过 14 天未打开的链接直接归档或删除。\\n2. 从本周读过的长文中，只挑选 **1 条能直接改善下周工作流的具体动作** 写入行动清单。\\n3. 为每条动作补上一句“适用边界与停止条件”，防止机械照搬。\\n\\n![每周只需 15 分钟让收藏真正变现](slide:3)\\n\\n---\\n\\n补充说明：以上分工与节律更适合个人知识工作与小团队协作，涉及法务、财务或医疗决策请以专业一手来源为准。',
        topics: ['知识管理', 'AI工作流', '深度复盘'],
        status: 'writing',
        accountId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
        sourceUrl: 'https://mp.weixin.qq.com/s/demo-knowledge-workflow',
        design: {
          template: 'black-gold-editorial-v1',
          style: '曜石黑金（obsidian-gold）：炭黑微纹理、暖白宋体、橙金数字、琥珀玻璃与精细金属边光。',
          palette: ['#101112', '#F4EEDF', '#FFA348'],
          aspectRatio: '2.35:1',
          wechatTheme: 'tingfeng-vermilion',
          brandMark: '效率实验室 · 深度周刊',
        },
        pages: [
          { id: 'cover', heading: '为什么你的知识库==越攒越焦虑==？', copy: '从收藏吃灰到可执行工作流的 4 个关键节点', template: 'cover', assetId: 'wc-obs' },
          { id: 'fig-1', heading: '知识库效率痛点与工作流收益实测对比', copy: '30天未二次翻开率：72%\\n跨软件切换耗时占比：41%\\n周五15分钟收口复用率：84%\\n固定4工具分工检索命中：68%', template: 'bar', assetId: 'wc-obs-2' },
          { id: 'fig-2', heading: '四周重建个人可执行知识工作流演进轴', copy: '第1周：清理存量，归档 30 天未翻开的纯焦虑收藏\\n第2周：锁定分工，拆解/速读/溯源/沉淀各留1款主力\\n第3周：固定节律，每周五15分钟只留1条下周行动\\n第4周：沉淀资产，把零散笔记转成可复用检查清单', template: 'timeline', assetId: 'wc-obs-3' },
          { id: 'fig-3', heading: '从收藏吃灰到稳定交付的三个核心指标', copy: '72% | 30天收藏吃灰率 | 未建立输出闭环的常态\\n15分钟 | 每周五收口耗时 | 远低于重搭复杂软件\\n3倍 | 方案复用率提升 | 围绕30天交付目标筛选', template: 'stat', assetId: 'wc-obs-4' },
        ],
        chatHistory: [
          {
            id: 'h-u1', role: 'user', kind: 'write',
            sources: [{ title: '知识工作流效率观察报告', url: 'https://mp.weixin.qq.com/s/demo-knowledge-workflow' }],
            text: '根据这份资料写一篇公众号深度分析：为什么收藏夹越攒越焦虑？先给正文，不用套模板。',
            createdAt: '2026-11-23T11:20:00Z',
          },
          {
            id: 'h-a1', role: 'assistant', kind: 'write',
            text: '已将初稿同步放到右侧 **当前作品** 画布：\\n\\n- 开头用 **收藏吃灰与真实交付错配** 切入，去掉空话\\n- 中段加入 4 款常用工具的分工边界对比表\\n- 结尾收敛成周五 **15 分钟收口动作**',
            createdAt: '2026-11-23T11:22:00Z',
          },
          { id: 'h-u2', role: 'user', kind: 'pages', text: '把封面和内图配齐，1 张黑金风格封面 + 3 张数据卡片内图。', createdAt: '2026-11-23T11:25:00Z' },
          { id: 'h-a2', role: 'assistant', kind: 'pages', text: '已生成 1 张封面与 3 张 4:3 高清晰内图，正文下方可直接悬停重做或单独下载 PNG。', createdAt: '2026-11-23T11:27:00Z' },
        ],
        createdAt: '2026-11-22T09:00:00Z',
        updatedAt: '2026-11-23T11:30:00Z',
      },
      {
        id: '99999999-9999-4999-8999-999999999999',
        platform: 'wechat',
        revision: 2,
        title: '三人小团队如何用 AI 重构每周复盘与知识沉淀',
        digest: '不买昂贵 SaaS、不堆复杂自动化，一套用飞书妙记 + DeepSeek + 本地模板就能跑通的小团队周复盘实践。',
        author: '念安',
        idea: '拆解三人小团队从低效同步会转向异步文档 + AI 结构化复盘的完整 SOP。',
        body: '小团队最宝贵的不是工具预算，而是成员整块不被打断的深度工作时间。\\n\\n> 好的团队复盘不是为了追责，而是把每个人的隐性踩坑变成全队共享的显性检查清单。\\n\\n## 01 把 1 小时例会拆成“会前异步 + 20 分钟拍板”\\n\\n在开会前 2 小时，每人只用 3 行模板写清：本周推进了哪一步结果、卡在哪个具体边界、下周需要谁配合。会议本身只讨论有分歧的决策项，不再轮流朗读流水账。\\n\\n## 02 用轻量化工具链沉淀团队决策日志\\n\\n每次重要讨论结束后，把逐字纪要交给 AI 抽取「决策结论 / 放弃方案及原因 / 复查日期」三栏，存入团队共享文档。三个月后你会发现，新人入职的上手成本下降了一半。',
        topics: ['团队协作', '复盘方法', 'AI效率'],
        status: 'published',
        scheduledAt: new Date().toISOString().slice(0, 8) + '21',
        accountId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
        metrics: { views: 6840, openRate: 11.4, readThroughRate: 48.6, shares: 312, wowCount: 184, highlights: 42, comments: 62, follows: 146, memo: '朋友圈转发率很高，读者在留言区最想看“飞书复盘模板原文”。', recordedAt: '2026-11-22' },
        design: {
          template: 'black-gold-editorial-v1',
          style: '宋韵青瓷（celadon-ink）：天青宣纸肌理、松烟墨宋体、朱砂印章点睛与古典双线栏框。',
          palette: ['#ECF2EE', '#162420', '#B84A39'],
          aspectRatio: '2.35:1',
          wechatTheme: 'celadon-classic',
          brandMark: '青瓷书斋 · 方法志',
        },
        pages: [
          { id: 'cover', heading: '小团队如何用 AI ==重构每周复盘==？', copy: '少开 40% 同步会，把讨论变成可检索的团队资产', template: 'cover', assetId: 'wc-cel' },
          { id: 'fig-1', heading: '同步会议前后的时间结构对比', copy: '会前异步：每人 5 分钟写清进展与卡点 vs 现场念流水账\\n会中决策：只讨论需要拍板的 3 个分歧 vs 漫无目的同步\\n会后沉淀：自动归档到项目决策日志 vs 聊天记录沉底', template: 'comparison', assetId: 'wc-cel-2' },
        ],
        createdAt: '2026-11-20T08:00:00Z',
        updatedAt: '2026-11-22T15:00:00Z',
      },
    ];

    const sampleAccounts = [
      {
        id: '22222222-2222-4222-8222-222222222222',
        revision: 2,
        platform: 'xiaohongshu',
        name: '效率实验室 · 林舟',
        field: 'AI 工作流与职场效率',
        audience: '每天用 AI 写方案、查资料的 25-35 岁职场人',
        voice: '克制、清晰、少说教，多给可直接照做的步骤与核对标准',
        visualStyle: '曜石黑金（obsidian-gold）：炭黑微纹 · 暖白宋体 · 琥珀流金',
        signature: '@效率实验室 · 林舟',
        pillars: ['AI 核查防错', '职场清单法', '工具对比评测', '工作流复盘'],
      },
      {
        id: '77777777-7777-4777-8777-777777777777',
        revision: 1,
        platform: 'xiaohongshu',
        name: '青瓷书斋 · 念安',
        field: '东方书房美学与深度阅读',
        audience: '喜欢安静质感、器物陈设与系统阅读的都市读者',
        voice: '温润克制、有画面感与留白节奏',
        visualStyle: '宋韵青瓷（celadon-ink）：汝窑天青 · 松烟墨宋 · 丹砂朱印',
        signature: '@青瓷书斋',
        pillars: ['书房陈设', '器物与茶席', '阅读笔记拆解'],
      },
      {
        id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
        revision: 1,
        platform: 'wechat',
        name: '效率实验室 · 深度周刊',
        field: 'AI 组织协作与万字方法论研究',
        audience: '关注工作流重构与工具选型的团队负责人与知识工作者',
        voice: '深度冷静、论据扎实、注重结构框架与真实适用边界',
        visualStyle: '曜石黑金（obsidian-gold）：2.35:1 杂志头条封面与琥珀金刊物版式',
        signature: '效率实验室 · 深度周刊',
        wechatAppId: 'wx9988776655443322',
        hasWechatSecret: true,
        wechatHeaderNote: '全文约 3500 字，读完约需 7 分钟；文末附工具分工对照表与每周 15 分钟检查清单。',
        wechatFooterNote: '本文首发于「效率实验室 · 深度周刊」· 每周拆解 3 篇可落地的 AI 工作流与组织协作实操。',
        pillars: ['AI 深度拆解', '万字专题研究', '工具选型矩阵', '团队复盘 SOP'],
      },
      {
        id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
        revision: 1,
        platform: 'wechat',
        name: '青瓷书斋 · 方法志',
        field: '深度书评、好文对话与人文观察',
        audience: '热爱深度长文阅读与独立思辨的都市订阅读者',
        voice: '温润克制、文本细读、注重留白与独立批判视角',
        visualStyle: '宋韵青瓷（celadon-ink）：月白宣纸与墨黛宋体长文视觉',
        signature: '青瓷书斋 · 方法志',
        pillars: ['好文批判性对话', '经典书单精读', '长期主义随笔'],
      },
    ];

    for (const note of sampleNotes) {
      if (note.review) note.review.contentHash = reviewContentHash(note);
    }
    const sampleRuns = [
      {
        id: '55555555-5555-4555-8555-555555555555',
        noteId: sampleNotes[0].id,
        stage: 'full',
        status: 'completed',
        progress: 100,
        message: '已完成规划、正文写作、逐页打包与独立编辑检查。',
        baseRevision: 4,
        createdAt: '2026-11-19T09:55:00Z',
        updatedAt: '2026-11-19T09:57:00Z',
        modelSelection: { provider: 'deepseek', model: 'deepseek-chat' },
        input: { brief: sampleNotes[0].idea, recipe: 'checklist', pageCount: 4 },
        writing: {
          version: '1.1.0', recipeId: 'checklist', state: 'finished', calls: 5, repairCount: 1,
          steps: [
            { key: 'plan', label: 'Plan', status: 'completed', attempt: 1, sessionId: 's1' },
            { key: 'draft', label: 'Draft', status: 'completed', attempt: 1, sessionId: 's2' },
            { key: 'package', label: 'Package', status: 'completed', attempt: 1, sessionId: 's3' },
            { key: 'review', label: 'Review', status: 'completed', attempt: 1, sessionId: 's4' },
            { key: 'repair', label: 'Repair', status: 'completed', attempt: 1, sessionId: 's5' },
          ],
          sessions: [
            { step: 'plan', id: 's1', provider: 'deepseek', model: 'deepseek-chat', reasoningEffort: 'low' },
            { step: 'draft', id: 's2', provider: 'deepseek', model: 'deepseek-chat', reasoningEffort: 'off' },
            { step: 'package', id: 's3', provider: 'deepseek', model: 'deepseek-chat', reasoningEffort: 'off' },
            { step: 'review', id: 's4', provider: 'deepseek', model: 'deepseek-chat', reasoningEffort: 'low' },
            { step: 'repair', id: 's5', provider: 'deepseek', model: 'deepseek-chat', reasoningEffort: 'off' },
          ],
          plan: {
            reader: '每天使用 AI 辅助查资料与写方案的职场人',
            situation: '拿到 AI 输出准备发群或写入汇报前的 3 分钟',
            problem: '容易被流畅笃定的语气说服，漏查过时数字或条款',
            promise: '提供一套 3 步快速核对清单，明确每步动作与停止边界',
            boundary: '日常办公核对，不替代专业法务、财务或医疗审查',
            sections: [
              { id: 'sec-1', heading: '拆出硬说法', keyPoint: '先分离数字、日期和条款，不急着改措辞', action: '用高亮标出所有具体数据与政策名称', exampleKind: 'hypothetical', example: '教学虚构示例：标出“2025 年补贴比例 15%”' },
              { id: 'sec-2', heading: '只找一手原文', keyPoint: '用官方原文验证，不用二次转述互相证明', action: '检索官网公告或原始文档核对生效日期' },
            ],
          },
          report: {
            version: '1.1.0', decision: 'pass', contentHash: 'hash-after', checkedAt: '2026-11-19T09:57:00Z', repairCount: 1,
            local: { passed: 12, total: 12, issues: [{ id: 'src-info', severity: 'info', field: 'body', message: '检测到教学虚构标识，外部事实仍需作者发布前人工核对。' }] },
            editorial: {
              summary: '读者与问题聚焦明确，步骤可执行且边界诚实，建议发布前补充一个真实工作场景截图。',
              checks: [
                { criterion: 'audience', status: 'pass', evidence: '给每天用 AI 查资料和写方案的上班族', fix: '' },
                { criterion: 'usefulness', status: 'revise', evidence: '第一步：拆出硬说法…第三步：标清边界', fix: '建议在第 2 步补充具体的核查工具与 1 条可直接复制的核查提示词模板。' },
                { criterion: 'structure', status: 'revise', evidence: '封面引出痛点，内页分步骤、对比、清单展开', fix: '建议在正文第 3 步末尾补一句明确收口动作，说明遇到不确定数据时如何标「待确认」。' },
                { criterion: 'voice', status: 'pass', evidence: '克制实用，无夸张营销口号', fix: '' },
                { criterion: 'claims', status: 'human', evidence: '以教学虚构例子演示', fix: '确认文中没有混入未核实的真实机构数据' },
                { criterion: 'promise', status: 'pass', evidence: '开篇承诺 3 步核对，正文与图页完整对应', fix: '' },
              ],
            },
            limitations: ['外部事实和时效性仍需作者发布前亲自核对。'],
          },
        },
        result: {
          title: sampleNotes[0].title, titles: sampleNotes[0].titles, body: sampleNotes[0].body,
          topics: sampleNotes[0].topics, design: sampleNotes[0].design,
          pages: sampleNotes[0].pages.map(({ id, heading, copy, template }) => ({ id, heading, copy, template })),
        },
      },
      {
        id: '77777777-7777-4777-8777-777777777777',
        noteId: sampleNotes[4].id,
        stage: 'full',
        status: 'completed',
        progress: 100,
        message: '已结合 3 篇最新公开报道完成深度规划、正文写作与审稿。',
        newsSearch: { status: 'found', count: 3 },
        baseRevision: 3,
        createdAt: '2026-11-24T05:10:00Z',
        updatedAt: '2026-11-24T05:13:00Z',
        modelSelection: { provider: 'deepseek', model: 'deepseek-chat' },
        input: { platform: 'wechat', brief: sampleNotes[4].idea, recipe: 'explainer', pageCount: 3, liveSearch: true },
        writing: {
          version: '1.1.0', recipeId: 'explainer', state: 'finished', calls: 5, repairCount: 0,
          liveSources: [
            { title: '知识工作流 2026 年度效率调研：高产团队如何避免信息过载', source: '华尔街见闻', url: 'https://wallstreetcn.com/articles/demo-1', publishedAt: '2026-11-24', snippet: '调研指出，超过 72% 的收藏夹内容在 30 天内从未被二次翻开，真正提升交付效率的是每周固定 15 分钟收口动作。' },
            { title: 'AI 工具泛滥之后，一线知识工作者开始做减法', source: '澎湃新闻', url: 'https://www.thepaper.cn/newsDetail_forward_demo-2', publishedAt: '2026-11-23', snippet: '多家团队复盘显示，将主力工具压缩至拆解、速读、溯源、沉淀四类后，决策复用率显著提升。' },
            { title: '深度长文与可执行工作流如何形成复利？', source: 'Google News', url: 'https://news.google.com/articles/demo-3', publishedAt: '2026-11-23', snippet: '从被动收藏转向主动输出检查清单，是拉开个人知识管理差距的分水岭。' },
          ],
          steps: [
            { key: 'plan', label: 'Plan', status: 'completed', attempt: 1, sessionId: 'ws1' },
            { key: 'draft', label: 'Draft', status: 'completed', attempt: 1, sessionId: 'ws2' },
            { key: 'package', label: 'Package', status: 'completed', attempt: 1, sessionId: 'ws3' },
            { key: 'review', label: 'Review', status: 'completed', attempt: 1, sessionId: 'ws4' },
          ],
          plan: {
            reader: '长期被收藏夹和信息过载困扰的知识工作者与小团队负责人',
            situation: '周末清理几百条未读收藏却一篇也用不上方案时的疲惫时刻',
            problem: '把“占有资料的确定感”误当成了“解决问题的能力”',
            promise: '给出 4 类 AI 工具的真实分工表与每周五 15 分钟可执行复盘节律',
            boundary: '面向日常研究与方案写作，不替代专业法务、财务或医疗审查',
            sections: [
              { id: 'sec-1', heading: '01 为什么“越整理越焦虑”？', keyPoint: '拆解输入与产出的结构性错配', action: '先写清本周要交付的 1 个真实成果' },
              { id: 'sec-2', heading: '02 四款主流研究工具真实分工与边界', keyPoint: '用固定角色分工替代追新工具', action: '对照表格明确每款工具的不适用边界' },
              { id: 'sec-3', heading: '03 每周五 15 分钟肌肉记忆闭环', keyPoint: '只留 1 条能改善下周工作流的动作', action: '14 天未打开的链接直接归档' },
            ],
          },
          report: {
            version: '1.1.0', decision: 'revise', contentHash: 'wc-hash-1', checkedAt: '2026-11-24T05:13:00Z', repairCount: 0,
            local: { passed: 19, total: 19, issues: [] },
            editorial: {
              summary: '文章切入痛点真实、节奏克制，无空洞金句堆砌；建议在第二节补充一个 3 分钟实测案例以增强说服力。',
              checks: [
                { criterion: 'audience', status: 'pass', evidence: '精准击中收藏夹吃灰与方案交付场景', fix: '' },
                { criterion: 'usefulness', status: 'revise', evidence: '四款工具分工表与周五 15 分钟节律清晰', fix: '建议在 02 节表格后补一段真实项目选型反例，说明同时开 5 个软件为什么反而变慢。' },
                { criterion: 'structure', status: 'pass', evidence: '三段式递进清晰，起承转合自然', fix: '' },
                { criterion: 'voice', status: 'pass', evidence: '口吻克制自然，有活人感，无机械排比', fix: '' },
                { criterion: 'claims', status: 'pass', evidence: '已结合最新公开调研并注明适用边界', fix: '' },
                { criterion: 'promise', status: 'pass', evidence: '标题与正文交付完全一致', fix: '' },
              ],
            },
            limitations: ['外部统计口径以原始调研原文为准。'],
          },
        },
        result: {
          title: sampleNotes[4].title, titles: sampleNotes[4].titles, digest: sampleNotes[4].digest,
          body: sampleNotes[4].body, topics: sampleNotes[4].topics, design: sampleNotes[4].design,
          pages: sampleNotes[4].pages.map(({ id, heading, copy, template }) => ({ id, heading, copy, template })),
        },
      },
    ];

    let mockProviders = [
      { id: 'codex-default', kind: 'codex', name: 'Codex', enabled: true, executable: 'codex', homeDir: '~/.codex', isolatedHomeDir: '~/.codex-studio/personal', launchArgs: '', apiBaseUrl: '', envText: '', models: ['gpt-5.4', 'gpt-5.3-codex', 'gpt-5-mini'], hasApiKey: false },
      { id: 'claude-default', kind: 'claude', name: 'Claude', enabled: true, executable: 'claude', homeDir: '~/.claude', isolatedHomeDir: '', launchArgs: '', apiBaseUrl: 'https://api.anthropic.com', envText: '', models: ['claude-sonnet-4-5', 'claude-opus-4-1'], hasApiKey: true },
      { id: 'gemini-default', kind: 'gemini', name: 'Google AI · Gemini', enabled: true, executable: 'gemini', homeDir: '~/.gemini', isolatedHomeDir: '', launchArgs: '', apiBaseUrl: 'https://generativelanguage.googleapis.com/v1beta', envText: '', models: ['gemini-2.5-pro', 'gemini-2.5-flash'], hasApiKey: false },
    ];
    const mockProviderStatus = p => ({
      id: p.id,
      status: 'ready',
      version: p.kind === 'codex' ? 'v0.171.0' : p.kind === 'claude' ? 'v2.1.332' : p.kind === 'gemini' ? 'v1.5.16' : 'API',
      authenticated: true,
      identity: p.kind === 'codex' ? 'demo***@example.com' : p.kind === 'gemini' ? 'demo***@example.com' : '',
      plan: p.kind === 'codex' ? 'ChatGPT Plus Subscription' : p.kind === 'claude' ? '自定义 API 端点' : p.kind === 'gemini' ? 'Google account' : '自定义 API 端点',
      summary: p.kind === 'codex' ? '已认证 · ChatGPT Plus Subscription' : p.kind === 'claude' ? '已认证 · 自定义 API 端点' : p.kind === 'gemini' ? '已认证 · Google account' : '已认证 · 自定义 API 端点',
      checkedAt: new Date().toISOString(),
    });
    let settings = {
      revision: 2,
      text: { provider: '', model: '' },
      image: { baseUrl: 'https://api.openai.com/v1', model: 'gpt-image-1', size: '1024x1536', quality: 'auto', hasKey: true },
      wechat: { appId: 'wx8888demo123456', apiBaseUrl: '', defaultAuthor: '林舟', contentSourceUrl: '', needOpenComment: true, onlyFansCanComment: false, hasSecret: true },
      agentProviders: mockProviders,
      capabilities: { text: true, images: true, export: true, wechat: params.get('stale') !== '1', splitReviewModel: params.get('stale') !== '1', agentProviders: true, proseChat: true, wechatDraftBox: true },
    };
    let previewProseStatus = null;
    const summarize = n => ({ id: n.id, platform: n.platform, title: n.title, ...(n.digest ? { digest: n.digest } : {}), ...(n.author ? { author: n.author } : {}), ...(n.sourceUrl ? { sourceUrl: n.sourceUrl } : {}), ...(n.wechatDraft ? { wechatDraft: n.wechatDraft } : {}), status: n.status, revision: n.revision, createdAt: n.createdAt, updatedAt: n.updatedAt, excerpt: (n.digest || n.idea || n.body || '').slice(0, 160), pageCount: n.pages.length, ...(n.accountId ? { accountId: n.accountId } : {}), ...(n.scheduledAt ? { scheduledAt: n.scheduledAt } : {}), ...(n.metrics ? { metrics: n.metrics } : {}), thumbnail: n.pages.find(p => p.assetId)?.assetId });

    let loadedModule = null;
    window.__ModuleLoader__ = { load(entry) { loadedModule = entry; } };
    await new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = '/dist/client.js';
      script.onload = resolve;
      script.onerror = () => reject(new Error('Failed to load /dist/client.js'));
      document.head.appendChild(script);
    });
    const plugin = loadedModule.factory(() => React);

    let StudioComponent = null;
    const ctx = {
      effect(fn) { return fn(); },
      locale: {
        register(pkg, d) { dicts[pkg] = d; },
        subscribe(fn) { localeListeners.add(fn); return () => localeListeners.delete(fn); },
        getSnapshot() { return lang; },
        bind(pkg) {
          return (key, params = {}) => {
            const raw = dicts[pkg]?.[lang]?.[key] ?? key;
            return String(raw).replace(/\\{(\\w+)\\}/g, (_, k) => params[k] ?? '');
          };
        },
      },
      layout: { panelInfo: { getSnapshot: () => ({ activePanelId: null }) }, selectPanel() {} },
      slots: {
        inject(_name, fn) { fn(); },
        register(spec, comp) { if (spec.name === 'main') StudioComponent = comp; return () => {}; },
      },
      connection: {
        rpc: {
          async call(_ch, _ep, payload, signal) {
            if (payload.action.startsWith('novel.') || payload.action.startsWith('books.')) {
              const response = await fetch('/api/novel', {
                method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload), signal,
              });
              return response.json();
            }
            switch (payload.action) {
              case 'state': return { ok: true, value: { notes: sampleNotes.map(summarize), accounts: sampleAccounts, runs: sampleRuns, settings } };
              case 'notes.search': {const hits=sampleNotes.filter(n=>[n.title,n.body,n.idea,...(n.topics||[])].some(v=>v?.toLowerCase().includes(payload.query)));return {ok:true,value:payload.idsOnly?{ids:hits.map(n=>n.id)}:{notes:hits.map(summarize)}};}
              case 'read': return { ok: true, value: { note: structuredClone(sampleNotes.find(n => n.id === payload.id)) } };
              case 'run.read': return { ok: true, value: { run: structuredClone(sampleRuns.find(r => r.id === payload.id)) } };
              case 'writing.guide': return { ok: true, value: { guide: { version: '1.1.0', limits: { maxModelCalls: 7 }, recipes: ['tutorial','explainer','comparison','checklist','experience'].map(id => ({ id })), wechatCraftStandard: ${WECHAT_CRAFT_JSON} } } };
              case 'connections.catalog': return { ok: true, value: { catalog: { defaultSelection: { provider: 'deepseek', model: 'deepseek-chat' }, providers: [
                { id: 'deepseek', name: 'DeepSeek', models: [{ id: 'deepseek-chat', name: 'DeepSeek Chat' }, { id: 'deepseek-reasoner', name: 'DeepSeek Reasoner' }] },
                { id: 'openai', name: 'OpenAI', models: [{ id: 'gpt-5.4', name: 'GPT-5.4' }, { id: 'gpt-4.1', name: 'GPT-4.1' }, { id: 'gpt-4o', name: 'GPT-4o' }] },
                { id: 'anthropic', name: 'Anthropic', models: [{ id: 'claude-sonnet-4-5', name: 'Claude Sonnet 4.5' }] },
                ...mockProviders.filter(p => p.enabled && p.models?.length).map(p => ({ id: 'sub:' + p.id, name: p.name + ' · ' + (p.kind === 'custom-api' ? 'API' : '订阅'), subscription: true, kind: p.kind, models: p.models.map(m => ({ id: m, name: m })) })),
              ], truncated: false } } };
              case 'providers.list': return { ok: true, value: { providers: structuredClone(mockProviders) } };
              case 'providers.check': {
                const targets = payload.id ? mockProviders.filter(p => p.id === payload.id) : mockProviders;
                return { ok: true, value: { statuses: Object.fromEntries(targets.map(p => [p.id, mockProviderStatus(p)])), checkedAt: new Date().toISOString() } };
              }
              case 'providers.login': return { ok: true, value: { started: true, message: '预览模式：在真实 DSH 环境中会直接拉起官方浏览器订阅授权登录。' } };
              case 'providers.save': {
                const { apiKey, clearApiKey, ...p } = payload.provider;
                const idx = mockProviders.findIndex(x => x.id === p.id);
                const nextP = { ...p, hasApiKey: clearApiKey ? false : apiKey ? true : (idx >= 0 ? !!mockProviders[idx].hasApiKey : false) };
                if (idx >= 0) mockProviders[idx] = nextP; else mockProviders.push(nextP);
                settings = { ...settings, revision: settings.revision + 1, agentProviders: structuredClone(mockProviders) };
                return { ok: true, value: { providers: structuredClone(mockProviders), status: mockProviderStatus(nextP), settings: structuredClone(settings) } };
              }
              case 'providers.delete': {
                mockProviders = mockProviders.filter(x => x.id !== payload.id);
                settings = { ...settings, revision: settings.revision + 1, agentProviders: structuredClone(mockProviders) };
                return { ok: true, value: { deleted: true, id: payload.id, providers: structuredClone(mockProviders), settings: structuredClone(settings) } };
              }
              case 'connections.check': return { ok: true, value: { check: { target: payload.target, status: 'ready', code: payload.target === 'text' ? 'text-registry-ready' : payload.target === 'wechat' ? 'wechat-credentials-ready' : 'image-directory-ready', latencyMs: 18, settingsRevision: settings.revision, checkedAt: new Date().toISOString() } } };
              case 'settings.save': {
                const { apiKey, clearKey, ...img } = payload.image || {};
                const { appSecret, clearSecret, ...wc } = payload.wechat || {};
                settings = {
                  revision: settings.revision + 1,
                  text: { ...settings.text, ...(payload.text || {}) },
                  image: { ...settings.image, ...img, hasKey: clearKey ? false : apiKey ? true : settings.image.hasKey },
                  wechat: { ...settings.wechat, ...wc, hasSecret: clearSecret ? false : appSecret ? true : settings.wechat.hasSecret },
                  capabilities: { text: true, images: true, export: true, wechat: params.get('stale') !== '1' },
                };
                return { ok: true, value: { settings: structuredClone(settings) } };
              }
              case 'hotspots.fetch': {
                const nowIso = new Date().toISOString();
                const allMockHotspots = [
                  { id: 'weibo-1', source: 'weibo', sourceLabel: '微博热搜', rank: 1, title: '多模态 AI 助手正在重塑白领日常办公流程', heat: '248万', tag: '热', summary: '周报、会议纪要与资料调研耗时明显缩短，职场人更关心工作流边界与信息核查。', url: 'https://s.weibo.com/weibo?q=AI办公' },
                  { id: 'weibo-2', source: 'weibo', sourceLabel: '微博热搜', rank: 2, title: '年轻人开始流行“数字极简”与断舍离收藏夹', heat: '162万', tag: '新', summary: '超过六成受访者表示收藏夹吃灰严重，只保留每周真正会执行的 3 个清单动作。', url: 'https://s.weibo.com/weibo?q=数字极简' },
                  { id: 'zhihu-1', source: 'zhihu', sourceLabel: '知乎热榜', rank: 1, title: '为什么越是信息爆炸的时代，深度长文公众号反而重新变值钱了？', heat: '1480万热度', tag: '热议', summary: '短视频提供情绪脉冲，但做复杂决策、行业复盘和系统学习仍需要结构化长文与可查出处。', url: 'https://www.zhihu.com/question/demo-longform' },
                  { id: 'zhihu-2', source: 'zhihu', sourceLabel: '知乎热榜', rank: 2, title: '三人小团队如何零代码搭出稳定可复用的 AI 内容工作台？', heat: '820万热度', tag: '', summary: '关键不是堆砌 20 个插件，而是把选题、拆解、核查与发布 4 个节点固化下来。', url: 'https://www.zhihu.com/question/demo-workflow' },
                  { id: 'douyin-1', source: 'douyin', sourceLabel: '抖音热点', rank: 1, title: '下班 25 分钟极简高蛋白一锅出晚餐火了', heat: '1190万', tag: '热', summary: '低洗碗成本 + 稳定营养搭配成为独居上班族搜索增长最快的实用内容。', url: 'https://www.douyin.com/search/极简晚餐' },
                  { id: 'douyin-2', source: 'douyin', sourceLabel: '抖音热点', rank: 2, title: '普通人如何用手机拍出杂志级书房与桌面秩序感', heat: '785万', tag: '新', summary: '光线方向、低饱和材质与留白比例比昂贵设备更能决定画面质感。', url: 'https://www.douyin.com/search/桌面美学' },
                  { id: 'xhs-1', source: 'xiaohongshu', sourceLabel: '小红书热议', rank: 1, title: '“一人公司”工具栈减法：从 12 个付费 App 精简到 3 个主力工具', heat: '小红书热议', tag: '热议', summary: '高收藏笔记都在讨论如何避免为工具付费却从不交付成品。', url: 'https://www.xiaohongshu.com/search_result?keyword=一人公司' },
                  { id: 'xhs-2', source: 'xiaohongshu', sourceLabel: '小红书热议', rank: 2, title: '公众号与小红书“一鱼两吃”：长文拆图文的实操节奏', heat: '小红书热议', tag: '', summary: '先在公众号把思考写透，再提炼 5 张高密度分镜发小红书反哺订阅。', url: 'https://www.xiaohongshu.com/search_result?keyword=公众号小红书' },
                  { id: 'x-1', source: 'x', sourceLabel: 'X / 海外科技', rank: 1, title: 'Open-weight reasoning models cross new efficiency frontier on local laptops', heat: 'HN 642 pts', tag: 'Tech', summary: 'Developers share real benchmarks comparing local quantized agents vs cloud APIs for long-document synthesis.', url: 'https://news.ycombinator.com/' },
                  { id: 'x-2', source: 'x', sourceLabel: 'X / 海外科技', rank: 2, title: 'Why independent newsletters are beating algorithmic feeds on reader retention', heat: 'X Trending', tag: 'Creator', summary: 'Writers report 3x higher conversion when pairing original research frameworks with weekly synthesis.', url: 'https://x.com/' },
                  { id: 'toutiao-1', source: 'toutiao', sourceLabel: '今日头条', rank: 1, title: '2026 内容创作者生态报告：垂类深度解析商业变现效率提升', heat: '930万', tag: '热', summary: '泛娱乐搬运流量持续稀释，具备专业视角与一手案例的专栏更受品牌方青睐。', url: 'https://www.toutiao.com/' },
                  { id: 'bilibili-1', source: 'bilibili', sourceLabel: 'B站热门', rank: 1, title: '【万字深扒】我用 30 天实测 6 套 AI 知识库工作流，最终只留下这一套', heat: '184万播放', tag: '知识', summary: '硬核对比检索准确率、维护成本与长期沉淀体验，弹幕直呼“省下三个月折腾时间”。', url: 'https://www.bilibili.com/' },
                ];
                if (payload.customFeedUrl) {
                  allMockHotspots.unshift({ id: 'custom-1', source: 'custom', sourceLabel: '自定义订阅', rank: 1, title: '自定义订阅热点示例：来自 ' + String(payload.customFeedUrl).slice(0, 36), heat: 'RSS', tag: '订阅', summary: '已按自定义订阅源解析最新热点条目。', url: String(payload.customFeedUrl) });
                }
                return {
                  ok: true,
                  value: {
                    hotspots: {
                      fetchedAt: nowIso,
                      cached: false,
                      sources: [
                        { id: 'weibo', label: '微博热搜', status: 'ok', count: 2 },
                        { id: 'zhihu', label: '知乎热榜', status: 'ok', count: 2 },
                        { id: 'douyin', label: '抖音热点', status: 'ok', count: 2 },
                        { id: 'xiaohongshu', label: '小红书热议', status: 'ok', count: 2 },
                        { id: 'x', label: 'X / 海外科技', status: 'ok', count: 2 },
                        { id: 'toutiao', label: '今日头条', status: 'ok', count: 1 },
                        { id: 'bilibili', label: 'B站热门', status: 'ok', count: 1 },
                      ],
                      items: allMockHotspots,
                    },
                  },
                };
              }
              case 'hotspots.context': {
                const topicList = Array.isArray(payload.topics) ? payload.topics : [];
                const firstTitle = String(topicList[0]?.title || '当前热点').trim();
                return {
                  ok: true,
                  value: {
                    snippets: [
                      {
                        title: firstTitle + '：业内人士还原来龙去脉与关键节点',
                        snippet: '围绕「' + firstTitle + '」，多家行业媒体梳理了近半年的核心背景、利益各方表态与上下游连锁反应，指出真正决定走向的不是表面热搜词，而是背后的业务周期与成本结构。',
                        source: '财经观察',
                        url: 'https://example.com/news/context-1',
                        publishedAt: new Date().toISOString(),
                      },
                      {
                        title: '深度追踪｜' + firstTitle + ' 背后，普通人和从业者最该关注的三件事',
                        snippet: '对比同类历史事件可以看到，舆论情绪往往在前 48 小时见顶，而真正改变行业格局的变量会在接下来两个季度的订单、预算与产品节奏里逐步显形。',
                        source: '科技前沿',
                        url: 'https://example.com/news/context-2',
                        publishedAt: new Date().toISOString(),
                      },
                    ],
                  },
                };
              }
              case 'reference.fetch': {
                const rawUrl = String(payload.url || '').trim();
                return {
                  ok: true,
                  value: {
                    reference: {
                      url: rawUrl,
                      sourceType: rawUrl.includes('mp.weixin.qq.com') ? 'wechat' : 'web',
                      title: 'AI 时代个体创作者如何建立长期内容复利（示例解析好文）',
                      author: '深思观察室',
                      siteName: rawUrl.includes('mp.weixin.qq.com') ? '微信公众号' : '专栏好文',
                      excerpt: '当内容生产成本趋近于零，稀缺的不再是信息搬运，而是稳定的一手视角、可验证的框架与持续对话能力。',
                      headings: ['一、为什么信息搬运正在失去复利', '二、建立个人一手视角的三层过滤网', '三、把单篇爆款沉淀为长期专栏系统'],
                      content: '当内容生产成本趋近于零，稀缺的不再是信息搬运，而是稳定的一手视角、可验证的框架与持续对话能力。\\n\\n## 一、为什么信息搬运正在失去复利\\n\\n过去只要比别人更快翻译或拼凑资料就能拿到流量，但现在读者 30 秒内就能用大模型总结同一份公开报告。\\n\\n## 二、建立个人一手视角的三层过滤网\\n\\n真正值得收藏的长文，通常至少具备三者之一：亲历场景的具体约束、跨案例的对比维度，以及诚实写明的反例与边界。\\n\\n## 三、把单篇爆款沉淀为长期专栏系统\\n\\n每写完一篇深度长文，把其中可复用的判断矩阵沉淀成母版，才能形成真正的账号复利。',
                      charCount: 312,
                      fetchedAt: new Date().toISOString(),
                    },
                  },
                };
              }
              case 'wechat.pushDraft': {
                const i = sampleNotes.findIndex(n => n.id === payload.noteId);
                if (i < 0) return { ok: false, error: { code: 'not-found', message: 'Note not found' } };
                const acct = sampleAccounts.find(a => a.id === sampleNotes[i].accountId);
                const targetAppId = (acct?.wechatAppId && acct?.hasWechatSecret) ? acct.wechatAppId : settings.wechat.appId;
                const prevCount = sampleNotes[i].wechatDraft?.updatedCount || 0;
                const updated = !!payload.updateExisting && !!sampleNotes[i].wechatDraft?.mediaId;
                const articleCount = updated ? 1 : 1 + (Array.isArray(payload.extraNoteIds) ? payload.extraNoteIds.length : 0);
                const receipt = {
                  mediaId: updated ? sampleNotes[i].wechatDraft.mediaId : 'draft_' + Date.now().toString(36),
                  appId: targetAppId,
                  pushedAt: new Date().toISOString(),
                  updatedCount: updated ? prevCount + 1 : 1,
                  uploadedImages: Math.max(1, (sampleNotes[i].pages || []).length),
                };
                sampleNotes[i] = { ...sampleNotes[i], wechatDraft: receipt, ...(payload.contentSourceUrl ? { sourceUrl: payload.contentSourceUrl } : {}), revision: sampleNotes[i].revision + 1, updatedAt: new Date().toISOString() };
                return { ok: true, value: { note: structuredClone(sampleNotes[i]), draft: { ...receipt, updated, articleCount } } };
              }
              case 'xhs.status':
              case 'novel.fanqie.status':
                return { ok: true, value: { browserAvailable: true, browserName: 'Preview Browser', running: false, loggedIn: false, onEditorPage: false } };
              case 'xhs.open':
              case 'novel.fanqie.open':
                return { ok: true, value: { browserAvailable: true, browserName: 'Preview Browser', running: true, loggedIn: false, onEditorPage: false, opened: true } };
              case 'xhs.pushDraft':
              case 'novel.fanqie.pushDraft':
                return { ok: true, value: { status: 'browser-not-running', titleFilled: false, bodyFilled: false, filledChars: 0, savedClicked: false } };
              case 'account.save': {
                const { wechatAppSecret, clearWechatSecret, ...incoming } = payload.account || {};
                delete incoming.hasWechatSecret;
                const idx = incoming.id ? sampleAccounts.findIndex(a => a.id === incoming.id) : -1;
                const nextHasSecret = clearWechatSecret ? false : wechatAppSecret ? true : (idx >= 0 ? !!sampleAccounts[idx].hasWechatSecret : false);
                if (idx >= 0) { sampleAccounts[idx] = { ...sampleAccounts[idx], ...incoming, hasWechatSecret: nextHasSecret, revision: (sampleAccounts[idx].revision || 1) + 1 }; return { ok: true, value: { account: structuredClone(sampleAccounts[idx]) } }; }
                const created = { id: crypto.randomUUID(), revision: 1, platform: incoming.platform || 'xiaohongshu', name: incoming.name || '新账号', field: incoming.field || '', audience: incoming.audience || '', voice: incoming.voice || '', visualStyle: incoming.visualStyle || '', signature: incoming.signature || '', wechatAppId: incoming.wechatAppId || '', wechatHeaderNote: incoming.wechatHeaderNote || '', wechatFooterNote: incoming.wechatFooterNote || '', hasWechatSecret: nextHasSecret, pillars: incoming.pillars || [] };
                sampleAccounts.unshift(created);
                return { ok: true, value: { account: structuredClone(created) } };
              }
              case 'duplicate': {
                const src = sampleNotes.find(n => n.id === payload.id);
                if (!src) return { ok: false, error: { code: 'not-found', message: 'Not found' } };
                const copy = { ...structuredClone(src), id: crypto.randomUUID(), revision: 1, status: 'writing', title: (src.title || '未命名') + '（副本）', updatedAt: new Date().toISOString(), createdAt: new Date().toISOString(), pages: (src.pages || []).map((p, i) => ({ id: 'p' + (i + 1) + '-' + Date.now().toString(36).slice(-4), heading: p.heading, copy: p.copy, template: p.template })) };
                sampleNotes.unshift(copy);
                return { ok: true, value: { note: structuredClone(copy) } };
              }
              case 'delete': { const i = sampleNotes.findIndex(n => n.id === payload.id); if (i >= 0) sampleNotes.splice(i, 1); return { ok: true, value: { deleted: true, id: payload.id } }; }
              case 'account.delete': { const i = sampleAccounts.findIndex(a => a.id === payload.id); if (i >= 0) sampleAccounts.splice(i, 1); for (const n of sampleNotes) if (n.accountId === payload.id) delete n.accountId; return { ok: true, value: { deleted: true, id: payload.id } }; }
              case 'run.delete': { const i = sampleRuns.findIndex(r => r.id === payload.id); if (i >= 0) sampleRuns.splice(i, 1); return { ok: true, value: { deleted: true, id: payload.id } }; }
              case 'update': { const i = sampleNotes.findIndex(n => n.id === payload.id);
                if (payload.patch.metrics && sampleNotes[i].metrics && !payload.patch.metricsHistory) {
                  payload.patch.metricsHistory = [...(sampleNotes[i].metricsHistory || []),sampleNotes[i].metrics].slice(-90);
                }
                sampleNotes[i] = { ...sampleNotes[i], ...payload.patch, revision: sampleNotes[i].revision + 1, updatedAt: new Date().toISOString() }; return { ok: true, value: { note: structuredClone(sampleNotes[i]) } }; }
              case 'asset.coverRead': return {ok:true,value:savedCovers.get(payload.assetId)||{style:null}};
              case 'asset.cover':
              case 'asset.restore':
              case 'asset.upload': {
                const i = sampleNotes.findIndex(n => n.id === payload.noteId);
                if (i < 0) return { ok: false, error: { code: 'not-found', message: 'Not found' } };
                const res = await fetch('/api/upload', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ data: payload.data }) });
                const up = await res.json();
                if (payload.action==='asset.cover') savedCovers.set(up.id,{style:payload.style,
                  background:payload.reuseBackground?savedCovers.get(sampleNotes[i].pages[0].assetId)?.background:payload.background});
                sampleNotes[i] = {
                  ...sampleNotes[i],
                  pages: payload.action==='asset.cover' ? [
                    {...(sampleNotes[i].pages[0]||{id:'cover'}), template:'cover',heading:payload.heading,copy:payload.copy,assetId:up.id,rawAssetId:up.id},
                    ...sampleNotes[i].pages.slice(1)] : sampleNotes[i].pages.map(p => p.id === payload.pageId ? (payload.action==='asset.restore' ? {...p,[payload.slot]:up.id} : { ...p, mediaAssetId: up.id, assetId: undefined }) : p),
                  revision: sampleNotes[i].revision + 1,
                  updatedAt: new Date().toISOString(),
                };
                return { ok: true, value: { note: structuredClone(sampleNotes[i]), asset: up } };
              }
              case 'asset.remove': {
                const i = sampleNotes.findIndex(n => n.id === payload.noteId);
                if (i < 0) return { ok: false, error: { code: 'not-found', message: 'Not found' } };
                sampleNotes[i] = {
                  ...sampleNotes[i],
                  pages: sampleNotes[i].pages.map(p => { if (p.id !== payload.pageId) return p; const next = { ...p }; delete next.mediaAssetId; delete next.assetId; return next; }),
                  revision: sampleNotes[i].revision + 1,
                  updatedAt: new Date().toISOString(),
                };
                return { ok: true, value: { note: structuredClone(sampleNotes[i]) } };
              }
              case 'run.adopt': {
                const run = sampleRuns.find(r => r.id === payload.id);
                const i = run ? sampleNotes.findIndex(n => n.id === run.noteId) : -1;
                if (run && i >= 0 && run.result) {
                  const next = { ...sampleNotes[i], ...run.result, revision: sampleNotes[i].revision + 1, updatedAt: new Date().toISOString() };
                  if (run.result.review) next.review = { ...next.review, contentHash: reviewContentHash(next) };
                  const allImaged = next.pages?.length > 0 && next.pages.every(p => p.assetId);
                  if (['idea', 'writing'].includes(next.status) && allImaged && ((run.stage === 'review' && !(run.result.review?.issues?.length)) || (['images', 'compose'].includes(run.stage) && next.review && !(next.review.issues?.length)))) {
                    next.status = 'ready';
                  }
                  sampleNotes[i] = next;
                  run.adopted = { noteId: sampleNotes[i].id, revision: sampleNotes[i].revision };
                  return { ok: true, value: { note: structuredClone(sampleNotes[i]) } };
                }
                return { ok: false, error: { code: 'not-found', message: 'Run not adoptable' } };
              }
              case 'run.start': {
                const noteId = payload.noteId || payload.input?.noteId;
                const stage = payload.stage || payload.input?.stage;
                const pageId = payload.pageId || payload.input?.pageId || null;
                const idx = sampleNotes.findIndex(n => n.id === noteId);
                if (idx >= 0 && stage === 'compose') {
                  const acct = sampleAccounts.find(a => a.id === sampleNotes[idx].accountId);
                  const res = await fetch('/api/compose', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ note: sampleNotes[idx], pageId, missingOnly: payload.missingOnly, brandMark: sampleNotes[idx].design?.brandMark || acct?.signature || '' }) });
                  const data = await res.json();
                  sampleNotes[idx] = { ...sampleNotes[idx], pages: data.pages, revision: sampleNotes[idx].revision + 1, updatedAt: new Date().toISOString() };
                  const run = { id: crypto.randomUUID(), noteId: sampleNotes[idx].id, stage: 'compose', status: 'completed', progress: 100, message: '已完成 1242×1656 本地高定排版并应用到笔记。', input: { pageId }, result: { pages: data.pages }, adopted: { noteId: sampleNotes[idx].id, revision: sampleNotes[idx].revision }, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() };
                  sampleRuns.unshift(run);
                  return { ok: true, value: { run, note: structuredClone(sampleNotes[idx]) } };
                }
                if (stage === 'topics') {
                  const seed = (payload.brief || '效率与工作流').slice(0, 26);
                  const run = {
                    id: crypto.randomUUID(),
                    ...(noteId ? { noteId } : {}),
                    stage: 'topics',
                    status: 'completed',
                    progress: 100,
                    message: '已发散 4 个高收藏差异化创意切角，挑一个直接生成整篇。',
                    newsSearch: { status: 'skipped', count: 0 },
                    input: { brief: payload.brief || seed, pageCount: payload.pageCount || 4, recipe: payload.recipe || 'auto' },
                    result: {
                      topics: [
                        { id: 't1', title: '删掉 90% 收藏夹，只留这 3 个动作', angle: '反常识纠偏：用减法思维打破“工具焦虑”，从真实高频场景反推主力方案', audience: '每天忙到没空整理但总收藏干货的上班族', reason: '自带强情绪反差，封面 2 行即有共鸣，极易引发收藏复看。', outline: ['拆穿“工具越多越高效”的伪命题', '按写/查/存三类高频场景做减法', '给出一周实测筛选 3 步标准', '明确隐私与数据核对边界'] },
                        { id: 't2', title: '同样花 1 小时，新手 vs 老手的做法对比', angle: '双栏强对比：按相同 4 个维度直观呈现低效盲干与结构化方法的落差', audience: '刚入职 1–3 年、希望快速提升产出质感的职场人', reason: '对比信息图在小红书发现页停留时长最高，逻辑一目了然。', outline: ['开头抛出同一个真实卡点场景', '4 维对比：输入方式、拆分颗粒度、核对节奏、沉淀复用', '给出一张可直接抄走的模板卡', '标注不适用边界避免盲从'] },
                        { id: 't3', title: '下班 15 分钟懒人 SOP：从碎片到成品', angle: '低门槛 3 步清单：压缩执行阻力，每步明确输入、动作与通过条件', audience: '下班只剩零碎时间、怕复杂流程半途而废的创作者', reason: '强调“15 分钟可完成”，极大降低行动心理门槛。', outline: ['触发时机：碎片素材如何先落收件箱', '第 1 步：用一句话定死读者与单点承诺', '第 2 步：3 段式展开动作与边界', '第 3 步：发前 60 秒自检打勾'] },
                        { id: 't4', title: '发出去前必查这 4 处，少踩 80% 返工坑', angle: '防错自查清单：把隐性翻车点变成发前可逐项勾选的安全网', audience: '经常对外发方案、发内容但担心留硬伤的职场与自媒体人', reason: '“防翻车清单”兼具工具属性与转发价值，适合长期反复查阅。', outline: ['为什么流畅的初稿反而最容易藏错', '4 组发前硬核自查：数字/日期/边界/排版', '未核实项的标准标注写法', '可直接保存的封面体检卡'] },
                      ],
                    },
                    createdAt: new Date().toISOString(),
                    updatedAt: new Date().toISOString(),
                  };
                  sampleRuns.unshift(run);
                  return { ok: true, value: { run } };
                }
                if (idx >= 0) {
                  const n = sampleNotes[idx];
                  const run = { id: crypto.randomUUID(), noteId: n.id, stage: stage || 'revise', status: 'completed', progress: 100, baseRevision: n.revision, message: payload.instruction ? '已按指令生成改稿候选：' + payload.instruction.slice(0, 48) : '已完成模拟 AI 任务，请预览后采纳。', input: { instruction: payload.instruction || '', brief: payload.brief || n.idea }, result: { title: n.title, titles: n.titles || [], body: n.body + (payload.instruction ? '\\n\\n【预览演示改稿】' + payload.instruction.slice(0, 80) : ''), topics: n.topics, design: n.design, pages: n.pages }, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() };
                  if (stage === 'review') run.result = { review: { summary: '预览演示审稿', issues: [] } };
                  if (['full', 'draft'].includes(stage)) run.newsSearch = { status: 'skipped', count: 0 };
                  sampleRuns.unshift(run);
                  return { ok: true, value: { run } };
                }
                return { ok: true, value: {} };
              }
              case 'create': {
                const platform = payload.platform === 'wechat' ? 'wechat' : 'xiaohongshu';
                const design = platform === 'wechat'
                  ? { template: 'black-gold-editorial-v1', style: '曜石黑金（obsidian-gold）', palette: ['#101112', '#F4EEDF', '#FFA348'], aspectRatio: '2.35:1', wechatTheme: 'obsidian-editorial' }
                  : { template: 'black-gold-editorial-v1', style: '曜石黑金（obsidian-gold）', palette: ['#101112', '#F4EEDF', '#FFA348'] };
                const note = { id: crypto.randomUUID(), platform, revision: 1, title: payload.title || '', ...(payload.accountId ? {accountId:payload.accountId} : {}), ...(payload.digest ? { digest: payload.digest } : {}), ...(payload.author ? { author: payload.author } : {}), idea: payload.idea || '', body: '', topics: [], pages: [], design, status: 'idea', ...(payload.accountId ? { accountId: payload.accountId } : {}), createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() };
                sampleNotes.unshift(note);
                return { ok: true, value: { note: structuredClone(note) } };
              }
              case 'versions.list': return { ok: true, value: { versions: [{ id: 'v1', label: 'Before edit', createdAt: '2026-11-19T09:50:00Z' }] } };
              case 'prose.status': return { ok: true, value: { status: previewProseStatus } };
              case 'prose.cancel': { previewProseStatus = null; return { ok: true, value: { cancelled: true } }; }
              case 'prose.extractMeta': {
                const body = String(payload.body || '');
                const digest = body.replace(/[#>*\`]/g, '').trim().slice(0, 96);
                return { ok: true, value: { meta: { title: payload.title || '示例提炼标题', titles: [payload.title || '示例标题 A', '换个更抓人的切入角看这个问题'], digest, topics: ['深度工作流', 'AI实战'] } } };
              }
              case 'note.applyProse': {
                let idx = payload.noteId ? sampleNotes.findIndex(n => n.id === payload.noteId) : -1;
                if (idx < 0) {
                  const fresh = { id: crypto.randomUUID(), platform: payload.platform || 'xiaohongshu', revision: 1, title: payload.title || '新作品', body: payload.body || '', topics: payload.topics || [], pages: [], design: structuredClone(previewDesigns[payload.platform === 'wechat' ? 'wechat' : 'xiaohongshu']), status: 'writing', chatHistory: payload.history || [], createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() };
                  sampleNotes.unshift(fresh);
                  return { ok: true, value: { note: structuredClone(fresh) } };
                }
                sampleNotes[idx] = { ...sampleNotes[idx], ...(payload.title ? { title: payload.title } : {}), body: payload.body || sampleNotes[idx].body, revision: sampleNotes[idx].revision + 1, updatedAt: new Date().toISOString() };
                return { ok: true, value: { note: structuredClone(sampleNotes[idx]) } };
              }
              case 'account.extractVoiceDna': return {ok:true,value:{mode:'ai',voiceDna:{promptRule:'从读者熟悉的日常场景切入，再给出一个可操作的建议。'}}};
              case 'series.plan': return {ok:true,value:{name:'一周效率实验',audience:'希望减少重复工作的职场人',direction:'从识别重复劳动到建立自动化流程',items:payload.channels.map((channel,i)=>({title:'第 '+(i+1)+' 篇 · '+['找出重复劳动','记录时间开销','设计提示词','搭建资料库','校对结果','验证节省时间','复盘关键步骤','制定长期计划'][i],outline:'记录一个真实场景，拆解具体步骤，给出可复用清单。',cover:'桌面俯拍，留白放短标题'}))}};
              case 'cover.ideas': return {ok:true,value:{ideas:[
                {angle:'实用方法',title:'把收藏变成可用的知识',heading:'收藏之后',copy:'从一篇文章开始整理',visual:'俯拍浅色书桌，手写卡片与铅笔在右侧，左侧留白。'},
                {angle:'读者提问',title:'为什么收藏越多，写作越难？',heading:'收藏有用吗？',copy:'重新审视你的知识库',visual:'深色背景，一摞纸张与单张亮色卡片形成对比，上方留白。'},
                {angle:'具体场景',title:'从一张笔记卡开始写作',heading:'一张卡片',copy:'让资料回到写作现场',visual:'午后自然光照在书桌上，中央一张卡片，暖灰色调。'}
              ]}};
              case 'prose.sample': return {ok:true,value:{
                title:'预览示例 · '+payload.instruction.slice(0,35),
                body:'本地模拟结果，未调用真实模型。\\n\\n'+(payload.model.model === 'deepseek-chat' ? '从一次具体的实践写起，记录过程和意外。' : '先提出一个问题，再对照两种方法各自的取舍。')
              }};
              case 'prose.chat': {
                const idx = payload.noteId ? sampleNotes.findIndex(n => n.id === payload.noteId) : -1;
                const prompt = String(payload.instruction || '').trim();
                const totalSteps = payload.liveSearch ? 4 : 3;
                const waitMs = ms => new Promise(r => setTimeout(r, ms));
                try {
                  previewProseStatus = { phase: 'context', stepIndex: 1, totalSteps, liveSearch: !!payload.liveSearch, startedAt: new Date().toISOString(), noteId: payload.noteId || null, model: settings.text?.model || 'default-model' };
                  await waitMs(450);
                  if (payload.liveSearch) {
                    previewProseStatus = { ...previewProseStatus, phase: 'searching', stepIndex: 2 };
                    await waitMs(550);
                  }
                  previewProseStatus = { ...previewProseStatus, phase: 'generating', stepIndex: payload.liveSearch ? 3 : 2 };
                  await waitMs(700);
                  previewProseStatus = { ...previewProseStatus, phase: 'applying', stepIndex: totalSteps };
                  await waitMs(250);
                  const userTurn = { id: 'u-' + Date.now(), role: 'user', kind: payload.mode === 'discuss' ? 'discuss' : 'write', text: prompt, createdAt: new Date().toISOString() };
                  if (payload.mode === 'discuss' || /只给判断|别写全文|先聊/.test(prompt)) {
                    const aiTurn = { id: 'a-' + Date.now(), role: 'assistant', kind: 'discuss', text: '这里建议从 **真实摩擦场景** 切入，不用泛泛谈概念：\\n- 先用一个具体翻车细节抓住共鸣\\n- 再拆成 2–3 条对照规则，最后补上适用边界。', createdAt: new Date().toISOString() };
                    if (idx >= 0) sampleNotes[idx].chatHistory = [...(sampleNotes[idx].chatHistory || []), userTurn, aiTurn];
                    return { ok: true, value: { action: 'discuss', applied: false, reply: aiTurn.text, turns: [userTurn, aiTurn], ...(idx >= 0 ? { note: structuredClone(sampleNotes[idx]) } : {}) } };
                  }
                  const nextBody = payload.selection
                    ? String(payload.currentBody || '').replace(payload.selection, payload.selection + '（已按指令局部润色）')
                    : (payload.currentBody
                      ? payload.currentBody + '\\n\\n> 按指令新增补充：' + prompt
                      : '# ' + prompt.slice(0, 22) + '\\n\\n这是预览生成的示例正文，可在右侧继续编辑。');
                  if (payload.applyToNote === false) return { ok: true, value: { action: payload.selection ? 'patch' : 'draft', body: nextBody } };
                  const aiTurn = { id: 'a-' + Date.now(), role: 'assistant', kind: payload.selection ? 'patch' : 'write', text: payload.selection ? '已按选中片段完成局部改写，并保留其余段落不动。' : '正文已生成并同步到右侧画布，你可以直接划词局部修改或切换排版预览。', createdAt: new Date().toISOString() };
                  if (idx >= 0) {
                    sampleNotes[idx] = { ...sampleNotes[idx], body: nextBody, revision: sampleNotes[idx].revision + 1, chatHistory: [...(sampleNotes[idx].chatHistory || []), userTurn, aiTurn], updatedAt: new Date().toISOString() };
                    return { ok: true, value: { action: payload.selection ? 'patch' : 'draft', applied: true, body: nextBody, turns: [userTurn, aiTurn], note: structuredClone(sampleNotes[idx]) } };
                  }
                  const created = { id: crypto.randomUUID(), platform: payload.platform || 'wechat', revision: 1, title: prompt.slice(0, 24), body: nextBody, topics: ['深度观察'], pages: [], design: structuredClone(previewDesigns[payload.platform === 'wechat' ? 'wechat' : 'xiaohongshu']), status: 'writing', chatHistory: [userTurn, aiTurn], createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() };
                  sampleNotes.unshift(created);
                  return { ok: true, value: { action: 'draft', applied: true, created: true, body: nextBody, turns: [userTurn, aiTurn], note: structuredClone(created) } };
                } finally {
                  previewProseStatus = null;
                }
              }
              default: return { ok: true, value: {} };
            }
          },
        },
      },
    };
    plugin.apply(ctx);
    const shotParams = new URLSearchParams(location.search);
    if (shotParams.get('clean') === '1') {
      const bar = document.getElementById('theme-bar');
      if (bar) bar.style.display = 'none';
    }
    const shot = shotParams.get('shot') || '';
    const seededBookId = ${JSON.stringify(SEEDED_NOVEL_IDS[0] || '')};
    if (shot === 'novel-chat' && seededBookId) {
      try {
        localStorage.setItem('cs-ddb4-novel-chat-v1:' + seededBookId, JSON.stringify([
          { id: 'c1', role: 'user', content: '第一章结尾把镇海碑和残剑共振放一起，会不会太早揭露归墟秘密？', createdAt: Date.now() - 12000 },
          { id: 'c2', role: 'assistant', content: '### 节奏与伏笔建议\\n\\n放在第一章结尾**刚刚好**，能稳住开篇钩子，但建议保留一层信息差：\\n\\n- **只亮信号不给答案**：残剑轻颤、镇海碑浮现即可，不要在第一章点破「归墟」二字与师门渊源。\\n- **拉高代价感**：可在第二章顺势交代“剑柄微光每亮一次便折损一分灵脉”，让后续入海更有悬念。', createdAt: Date.now() - 6000 },
        ]));
      } catch {}
    }

    createRoot(document.getElementById('root')).render(React.createElement(StudioComponent));

    if (shot) {
      const wait = ms => new Promise(r => setTimeout(r, ms));
      const clickByText = txt => {
        const btns = Array.from(document.querySelectorAll('button'));
        const hit = btns.find(b => b.textContent && b.textContent.trim().includes(txt));
        if (hit) hit.click();
        return hit;
      };
      (async () => {
        await wait(280);
        if (shot === 'create') {
          clickByText('AI 说得越肯定');
        } else if (shot === 'inspire') {
          clickByText('灵感中心');
        } else if (shot === 'library') {
          clickByText('内容库');
        } else if (shot === 'novel-cover' || shot === 'novel-chat') {
          clickByText('小说');
          await wait(350);
          clickByText('沧海归墟录');
          await wait(450);
          if (shot === 'novel-cover') clickByText('封面设计');
          if (shot === 'novel-chat') clickByText('AI 顾问');
        }
      })();
    }

    document.getElementById('toggle-theme').onclick = () => {
      document.documentElement.dataset.theme = document.documentElement.dataset.theme === 'dark' ? '' : 'dark';
    };
    document.getElementById('toggle-lang').onclick = () => {
      lang = lang === 'zh' ? 'en' : 'zh';
      localeListeners.forEach(fn => fn());
    };
  </script>
</body>
</html>`;

const MAX_DYNAMIC_ASSETS = 100;
function setDynamicAsset(id, buf) {
  while (DYNAMIC_ASSETS.size >= MAX_DYNAMIC_ASSETS) {
    const oldest = DYNAMIC_ASSETS.keys().next().value;
    if (oldest === undefined) break;
    DYNAMIC_ASSETS.delete(oldest);
  }
  DYNAMIC_ASSETS.set(id, buf);
}

async function readPreviewJson(req, maxBytes = 20 * 1024 * 1024) {
  const lenHeader = Number(req.headers['content-length'] || 0);
  if (Number.isFinite(lenHeader) && lenHeader > maxBytes) {
    const err = new Error('Payload too large');
    err.status = 413;
    throw err;
  }
  const chunks = [];
  let total = 0;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += buf.byteLength;
    if (total > maxBytes) {
      const err = new Error('Payload too large');
      err.status = 413;
      throw err;
    }
    chunks.push(buf);
  }
  try {
    return JSON.parse(Buffer.concat(chunks, total).toString('utf8'));
  } catch {
    const err = new Error('Invalid JSON payload');
    err.status = 400;
    throw err;
  }
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://127.0.0.1');
  if (reactScripts.has(url.pathname)) {
    res.writeHead(200, { 'content-type': 'application/javascript; charset=utf-8' });
    res.end(reactScripts.get(url.pathname));
    return;
  }
  if (url.pathname === '/') {
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    res.end(HTML);
    return;
  }
  if (url.pathname === '/dist/client.js') {
    res.writeHead(200, { 'content-type': 'application/javascript; charset=utf-8' });
    res.end(await readFile(resolve(ROOT, 'dist/client.js'), 'utf8'));
    return;
  }
  if (url.pathname === '/api/novel' && req.method === 'POST') {
    res.writeHead(200, { 'content-type': 'application/json; charset=utf-8' });
    try {
      const input = await readPreviewJson(req);
      const {userAction, ...previewInput} = input;
      const value = input.action === 'books.interview' ? await interviewBook(previewInput,async()=>({raw:input.skip?'你最想把这本书送给谁？':input.interview.length?'你提到的「'+input.interview.at(-1).answer.slice(0,20)+'」让你对父亲有了什么新的理解？':'如果只能写一顿晚饭，你最想留住哪一个瞬间？'})) : input.action === 'books.plan' ? await planBook(previewInput,async()=>({raw:JSON.stringify({
        title:input.feedback?'同桌的日子':'饭桌上的三年',audience:'写给开始照护父母，却不知道如何谈论衰老的成年子女。',premise:'以一顿顿晚饭为线索，写父女如何从互不理解走向平等相处。',
        approach:'第一人称纪实散文。用动作和对话代替说理，让两个人都保有自己的声音。',structure:'从回家时的生疏，到日常里的分歧，最后用一次角色互换回应开篇。',
        firstStep:'回忆第一顿晚饭，列出桌上三样东西，写下第一句对话。',questions:['哪一顿饭最让你意外？','你希望故事停在哪个时间点？'],
        chapters:[...input.original,'重逢的饭桌','厨房里的分歧','换我盛一碗汤'].map((title,i)=>({title,source:i<input.original.length?i+1:0,guide:{part:i<2?'回到家中':'重新认识',goal:'用一件小事展示关系的变化。',notes:'从摆碗筷写起，记录两次欲言又止，核对当年的日记。',bridge:'用未说完的那句话，引出第二天的选择。'}}))})})) : input.action === 'books.assist' ? await assistBook(previewInput, async () => ({
        selection: { model: '本地模拟' },
        raw: ({
          chapter:'天刚亮，我就听见厨房里的响声。父亲把碗筷摆到桌上，特意给我留了靠窗的位置。\n\n我坐下来，想起了那一天。',
          outline: '出发之前\n沿河而行\n远方的来信',
          continue: '沿着河岸走了很久，我才意识到，这条路和记忆里的一样长。',
          polish: '天刚亮，我便离开了小城。',
          expand: '清晨，我从小城出发。街巷里还留着昨夜的雨水，屋檐下传来细碎的滴答声。',
          check:'模拟检查完成，请对照所选章节核实细节。',
          review: '建议补充出发的动机，让读者理解这趟旅程的意义。',
          ask: '可以从一次具体的告别写起，再引出全书的问题。',
        })[input.task],
      })) : input.action.startsWith("books.") ? await booksPreview.run(input) : await novelPreview.operate(input, {
        media: previewMedia,
        generate: async ({ tag }) => {
          if (tag === 'novel-chat') {
            return {
              raw: '### 预览模式提示\n\n当前处于本地无宿主预览，已在右侧展示上下文对话效果；在 DeepSeek Harness 中连接写作模型即可实时多轮讨论剧情。',
              truncated: false,
            };
          }
          const error = new Error('小说生成需在创作台宿主内连接模型。Use a connected model in the desktop host to generate fiction.');
          error.code = 'model-unavailable';
          throw error;
        },
      });
      res.end(JSON.stringify({ ok: true, value }));
    } catch (error) {
      res.end(JSON.stringify({ ok: false, error: { code: error.code || 'preview-error', message: error.message } }));
    }
    return;
  }
  if (url.pathname === '/api/upload' && req.method === 'POST') {
    try {
      const { data } = await readPreviewJson(req);
      const cleaned = String(data || '').replace(/^data:image\/[a-z0-9.+-]+;base64,/i, '');
      const id = 'up-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6);
      setDynamicAsset(id, Buffer.from(cleaned, 'base64'));
      res.writeHead(200, { 'content-type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ id }));
    } catch (err) {
      res.writeHead(err.status || 400, { 'content-type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ error: err.message || 'Upload failed' }));
    }
    return;
  }
  if (url.pathname === '/api/compose' && req.method === 'POST') {
    try {
      const { note, pageId, missingOnly, brandMark } = await readPreviewJson(req);
      const selected = new Set(selectRenderPages(note, 'compose', { pageId, missingOnly }).map(page => page.id));
      const pages = [];
      for (let i = 0; i < (note.pages || []).length; i++) {
        const p = note.pages[i];
        if (selected.has(p.id)) {
          const mediaBytes = p.mediaAssetId && DYNAMIC_ASSETS.has(p.mediaAssetId) ? DYNAMIC_ASSETS.get(p.mediaAssetId) : null;
          const buf = await renderEditorialPage(note, p, { mediaBytes, brandMark });
          const id = 'dyn-' + Date.now() + '-' + p.id + '-' + Math.random().toString(36).slice(2, 6);
          setDynamicAsset(id, buf);
          pages.push({ ...p, assetId: id });
        } else {
          pages.push(p);
        }
      }
      res.writeHead(200, { 'content-type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ pages }));
    } catch (err) {
      res.writeHead(err.status || 500, { 'content-type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ error: err.message || 'Compose failed' }));
    }
    return;
  }
  if (url.pathname.endsWith('/style-preview')) {
    const id = url.searchParams.get('id') || '';
    if (/^[a-z0-9-]{2,40}$/.test(id)) {
      try {
        const jpg = await readFile(resolve(ROOT, 'src/style-previews', `${id}.jpg`));
        res.writeHead(200, { 'content-type': 'image/jpeg', 'cache-control': 'public, max-age=3600' });
        res.end(jpg);
        return;
      } catch {}
    }
    res.writeHead(404);
    res.end('Style preview not found');
    return;
  }
  if (url.pathname.endsWith('/asset')) {
    const id = url.searchParams.get('id') || '';
    if (id.startsWith('style-preview:')) {
      const styleId = id.slice('style-preview:'.length);
      if (/^[a-z0-9-]{2,40}$/.test(styleId)) {
        try {
          const jpg = await readFile(resolve(ROOT, 'src/style-previews', `${styleId}.jpg`));
          res.writeHead(200, { 'content-type': 'image/jpeg', 'cache-control': 'public, max-age=3600' });
          res.end(jpg);
          return;
        } catch {}
      }
      res.writeHead(404);
      res.end('Style preview not found');
      return;
    }
    if (DYNAMIC_ASSETS.has(id)) {
      res.writeHead(200, { 'content-type': 'image/png' });
      res.end(DYNAMIC_ASSETS.get(id));
      return;
    }
  }
  if (url.pathname.endsWith('/export')) {
    const ids = (url.searchParams.get('ids') || url.searchParams.get('id') || '').split(',').map(s => s.trim()).filter(Boolean);
    const files = { 'README.txt': strToU8(`Creator Studio Preview ZIP Export (${ids.length} note(s))\nIDs: ${ids.join(', ')}\n`) };
    let idx = 1;
    for (const [k, buf] of DYNAMIC_ASSETS.entries()) {
      if (idx > 6) break;
      files[`sample-${String(idx++).padStart(2, '0')}-${k}.png`] = [buf, { level: 0 }];
    }
    const zipped = zipSync(files, { level: 6 });
    res.writeHead(200, { 'content-type': 'application/zip', 'content-disposition': `attachment; filename="creator-series-${Math.max(1, ids.length)}.zip"` });
    res.end(Buffer.from(zipped));
    return;
  }
  res.writeHead(404);
  res.end('Not found');
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`Creator Studio preview ready at http://127.0.0.1:${PORT}/`);
});
