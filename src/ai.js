import { z } from 'zod';
import { randomUUID } from 'node:crypto';
import { EDITORIAL_TEMPLATE, NATIVE_TEMPLATE, HYBRID_TEMPLATE, VISUAL_ROLES, visualBrief, defaultVisualDesign } from './visual.js';
function applyVisualContract(value, note) {
  const visual = visualBrief(note);
  if (value.pages && visual.design) {
    if (visual.mode === NATIVE_TEMPLATE && value.design) {
      const customStyle = typeof value.design.style === 'string' && value.design.style.trim() ? value.design.style.trim() : visual.design.style;
      const customPalette = Array.isArray(value.design.palette) && value.design.palette.length ? value.design.palette : visual.design.palette;
      const strategy = visual.design.visualStrategy || value.design.visualStrategy;
      return {
        ...value,
        design: {
          ...visual.design,
          ...(strategy ? { visualStrategy: strategy } : {}),
          style: customStyle,
          palette: customPalette,
          template: NATIVE_TEMPLATE,
        },
      };
    }
    return { ...value, design: visual.design };
  }
  if ([NATIVE_TEMPLATE, EDITORIAL_TEMPLATE, HYBRID_TEMPLATE].includes(value.design?.template)) return { ...value, design: { ...value.design, template: note?.design?.template || 'editorial' } };
  return value;
}
import { accountFieldsSchema, designSchema, reviewSchema, fail, validate } from './store.js';
import { SUB_PROVIDER_PREFIX, normalizeProviderList } from './agent-providers.js';
import { WRITING_VERSION, RECIPES, WECHAT_LIMITS, WECHAT_CRAFT_STANDARD, isWeChatRun, scanContentMagnetism, getRecipe, planSchema, bodyDraftSchema, critiqueSchema, validatePlan, validateBodyDraft, assembleBody, evaluateDraft, contentHash, requestedBodyLength, requiresConcreteRecommendations, analyzeVoiceSamples, formatVoiceDnaPrompt } from './writing-system.js';
import { autoPlaceWeChatFigures, extractWeChatViewpoints } from './wechat-format.js';

const nonempty = max => z.string().trim().min(1).max(max);

function normalizeReasoningEffort(selection, modelInfo) {
  if (!selection?.reasoningEffort) return selection;
  const efforts = modelInfo?.reasoning?.efforts;
  if (Array.isArray(efforts) && efforts.length > 0) {
    const allowed = new Set(efforts.map(e => e?.id).filter(Boolean));
    if (allowed.size > 0 && !allowed.has(selection.reasoningEffort)) {
      const explicit = selection.reasoningEffort;
      const fallbackOrder = explicit === 'xhigh'
        ? ['high', 'medium', 'low', 'off']
        : explicit === 'high'
          ? ['medium', 'low', 'off']
          : explicit === 'medium'
            ? ['low', 'high', 'off']
            : explicit === 'low'
              ? ['off', 'medium']
              : ['low', 'off'];
      const matched = fallbackOrder.find(id => allowed.has(id));
      if (matched) selection.reasoningEffort = matched;
      else delete selection.reasoningEffort;
    }
  } else if (modelInfo && (modelInfo.reasoning === false || (modelInfo.reasoning && Array.isArray(efforts) && efforts.length === 0))) {
    delete selection.reasoningEffort;
  }
  return selection;
}
const modelPage = z.object({ id: nonempty(100), heading: z.string().trim().max(500), copy: z.string().max(20000), role: z.enum(VISUAL_ROLES).optional(), caption: z.string().trim().max(200).optional(), imagePrompt: nonempty(10000), template: z.string().max(100).optional(), narration: z.string().max(4000).optional(), svgArt: z.string().max(40000).optional() }).strict();
const modelDesignSchema = designSchema.extend({ style: nonempty(2000), palette: z.array(nonempty(100)).min(1).max(12), template: nonempty(100) });
const modelReviewSchema = reviewSchema.extend({ summary: nonempty(10000) });
const draftSchema = z.object({ title: nonempty(500), titles: z.array(nonempty(500)).min(1).max(10), digest: z.string().max(600).optional(), idea: z.string().max(50000).optional(), body: nonempty(200000), topics: z.array(nonempty(500)).min(1).max(30), pages: z.array(modelPage).min(3).max(20), design: modelDesignSchema.optional(), review: modelReviewSchema.optional() }).strict();
function pageUnionSchema(branches) {
  return branches.length === 1 ? branches[0] : z.discriminatedUnion('id', branches);
}
function planSchemaFor(run = {}) {
  const expectedSections = Math.max(2, Math.min(19, (run.input?.pageCount ?? 4) - 1));
  const recipe = run.input?.recipe && run.input.recipe !== 'auto' ? run.input.recipe : null;
  return planSchema.extend({
    ...(recipe ? { recipeId: z.literal(recipe).describe(`本次必须固定填写 "${recipe}"`) } : {}),
    sections: planSchema.shape.sections.length(expectedSections).describe(`必须恰好输出 ${expectedSections} 个章节（严格等于 pageCount - 1，不能多也不能少）`),
  });
}
function packageSchemaFor(pageIds, run = {}) {
  const wechat = isWeChatRun(run);
  const coverHeadCap = wechat ? 34 : 24;
  const coverCopyCap = wechat ? WECHAT_LIMITS.coverCopyMax : 60;
  const pageCopyCap = wechat ? WECHAT_LIMITS.pageCopyMax : 160;
  const pageSchema = z.object({
    id: nonempty(100).describe(`必须按顺序使用 pageIds 中的标识：${pageIds.join(', ')}`),
    heading: nonempty(500).describe(`封面(第1页)标题严格 <=${coverHeadCap} 字（最好 <=16 字强钩子），内页(第2..N页)标题严格 <=24 字`),
    role: z.enum(VISUAL_ROLES).optional().describe('视觉角色：atmosphere(0字纯氛围摄影/插画) | hook-cover(钩子封面) | diagram(因果/流程/时间线降维图) | contrast(反差对照/实证数据) | takeaway(可保存速查/模板卡)'),
    caption: z.string().trim().max(200).optional().describe('文内图下注脚（<=14字，公众号文章内居中展示，不印在图上）'),
    copy: z.string().max(20000).describe(
      wechat
        ? `严禁搬运正文段！若 role="atmosphere" 请填 ""（0字上屏）；hook-cover 副文案 <=${coverCopyCap} 字（建议 0–24 字）；diagram/contrast/takeaway 内页仅填极简短标签/节点词，建议 18–45 字（上限 ${pageCopyCap} 字）`
        : `严禁搬运正文段！若 role="atmosphere" 请填 ""（0字上屏）；封面副文案 <=${coverCopyCap} 字（建议 0–24 字）；内页只给反差短词/框架节点/空白模板项，建议 20–45 字（上限 ${pageCopyCap} 字）`,
    ),
    imagePrompt: nonempty(10000),
    template: z.string().max(100).optional().describe(
      wechat
        ? '第1页填 "cover"；第2..N页按正文真实内容选用 "bar" | "trend" | "donut" | "flow" | "timeline" | "comparison" | "table" | "stat" | "quote" | "cards"（若开启 AI 定制 SVG 视觉路线则填 "ai-svg"）'
        : '可选版式标记（如 cover / bar / trend / donut / flow / timeline / cards / comparison / table / stat / quote / steps / ai-svg）',
    ),
    svgArt: z.string().max(40000).optional().describe('路线 B 专属：仅当 visualMode="ai-svg" 或用户要求定制手绘 SVG 时填写完整 <svg viewBox="..." xmlns="http://www.w3.org/2000/svg">...</svg> 矢量构图代码'),
  }).strict();
  return z.object({
    pages: z.array(pageSchema).length(pageIds.length).describe(`必须恰好返回 ${pageIds.length} 页，顺序与 pageIds 完全一致`),
    design: modelDesignSchema,
  }).strict();
}
function normalizePlanInput(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return raw;
  if (!Array.isArray(raw.sources)) return raw;
  const alias = new Set(['liveNewsContext', 'live_news', 'liveNews', 'news', 'reference', 'context', 'live']);
  return {
    ...raw,
    sources: raw.sources.map(item => (
      item && typeof item === 'object' && alias.has(item.source)
        ? { ...item, source: 'materials' }
        : item
    )),
  };
}
function normalizeRepairPatch(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return raw;
  const patch = { ...raw };
  // Fast models often echo read-only top-level fields from candidate alongside real repair fields.
  delete patch.design;
  delete patch.review;
  delete patch.idea;
  for (const key of ['title', 'titles', 'digest', 'body', 'topics', 'pages']) {
    if (patch[key] === null) delete patch[key];
  }
  if (Array.isArray(patch.pages)) {
    patch.pages = patch.pages.map(page => {
      if (!page || typeof page !== 'object' || Array.isArray(page)) return page;
      const clean = { ...page };
      delete clean.assetId;
      delete clean.rawAssetId;
      delete clean.mediaAssetId;
      delete clean.mediaAssetIdB;
      for (const key of ['heading', 'copy', 'imagePrompt', 'template', 'narration', 'svgArt']) {
        if (clean[key] === null) delete clean[key];
      }
      return clean;
    });
  }
  return patch;
}
function bodySchemaFor(plan, run = {}) {
  const count = plan.sections.length;
  const wechat = isWeChatRun(run);
  const req = requestedBodyLength(run);
  if (wechat) {
    const target = req ? req.target : WECHAT_LIMITS.bodyTarget;
    const maxTotal = req ? req.max : Math.min(WECHAT_LIMITS.bodyMax, Math.max(6000, Math.round(target * 1.3)));
    const openingMax = Math.max(280, Math.min(1400, Math.round(maxTotal * 0.14)));
    const closingMax = Math.max(240, Math.min(1200, Math.round(maxTotal * 0.11)));
    const blockMax = Math.min(15000, Math.max(700, Math.floor((maxTotal - openingMax - closingMax) / count)));
    const blockTarget = Math.min(blockMax - 80, Math.max(280, Math.floor((target - Math.round(target * 0.16)) / count)));
    return bodyDraftSchema.extend({
      title: nonempty(64).describe('微信公众号主标题（建议 14–32 字，最多 64 字），直接回应核心主题，有悬念与信息张力，忌空洞标题党。'),
      titles: z.array(nonempty(64)).min(1).max(10).describe('4–5 个不同切角的备选标题（每个 ≤64 字），分别覆盖反常识破局/痛点场景/数字反差/人物悬念/直白判断五种原型，不要同义复述。'),
      digest: z.string().max(120).describe('微信公众号转发卡片摘要/导语（40–100 字，最多 120 字），一句说人话的精华钩子，用于朋友圈与会话分享卡片展示。'),
      opening: nonempty(openingMax).describe(`开篇导语（目标约 ${Math.min(500, Math.max(150, Math.round(target * 0.08)))} 字，最多 ${openingMax} 字）。直接从具体事件、现场细节或让人一怔的真实问题切入正文，绝不在开头写免责声明或绕圈跑题。`),
      closing: z.string().max(closingMax).describe(`自然收口（目标约 ${Math.min(420, Math.max(120, Math.round(target * 0.07)))} 字，最多 ${closingMax} 字）。回到开篇悬念或留下有回味的判断与真诚提问，不吼口号、不诱导转发集赞，也不用冷冰冰的免责声明扫兴。`),
      blocks: z.array(bodyDraftSchema.shape.blocks.element.extend({
        text: nonempty(blockMax).describe(`本章节必须以「## 章节标题」开头，目标约 ${blockTarget} 字（最多 ${blockMax} 字符）。用流畅有呼吸感的自然段落（每段 3–5 句）把故事细节、行业脉络、利益算盘或历史对照讲透；像懂行朋友娓娓道来，绝不批量炮制装酷短句格言，严禁在行文中间夹带「（以公司公告为准）」「（此为假设情境）」等免责括号。`),
      })).length(count),
    });
  }
  if (!req) {
    const blockMax = Math.min(220, Math.floor((750 - 180 - 2 * (count + 1)) / count));
    return bodyDraftSchema.extend({
      opening: nonempty(100).describe('开头最多100字符，目标40–60字，直接说读者场景与本篇交付，不写虚构亲历。'),
      closing: z.string().max(80).describe('结尾最多80字符，目标30–45字，保留检查方式或必要边界。'),
      blocks: z.array(bodyDraftSchema.shape.blocks.element.extend({ text: nonempty(blockMax).describe(`本段最多${blockMax}字符，目标${Math.floor(blockMax * 0.65)}字。保留动作、一个短例子和检查点，删掉重复解释。`) })).length(count),
    });
  }
  const openingMax = Math.max(100, Math.min(260, Math.round(req.max * 0.16)));
  const closingMax = Math.max(80, Math.min(220, Math.round(req.max * 0.12)));
  const openingTarget = Math.min(openingMax - 10, Math.max(50, Math.round(req.target * 0.12)));
  const closingTarget = Math.min(closingMax - 10, Math.max(40, Math.round(req.target * 0.09)));
  const blockMax = Math.max(160, Math.floor((req.max - openingMax - closingMax - 2 * (count + 1)) / count));
  const blockTarget = Math.min(blockMax - 15, Math.max(100, Math.round((req.target - openingTarget - closingTarget) / count)));
  return bodyDraftSchema.extend({
    opening: nonempty(openingMax).describe(`开头目标约${openingTarget}字（最多${openingMax}字符），紧扣用户指令与读者痛点直接展开。`),
    closing: z.string().max(closingMax).describe(`结尾目标约${closingTarget}字（最多${closingMax}字符），给出可执行收口或选型边界。`),
    blocks: z.array(bodyDraftSchema.shape.blocks.element.extend({ text: nonempty(blockMax).describe(`用户要求总正文约${req.target}字（至少${req.min}字）。本段目标约${blockTarget}字（最多${blockMax}字符），必须写透具体工具/步骤/输入输出/对比边界，禁止空泛套话。`) })).length(count),
  });
}
function directReviseSchemaFor(pageIds, run) {
  const wechat = isWeChatRun(run);
  const req = requestedBodyLength(run);
  const titleCap = wechat ? WECHAT_LIMITS.titleMax : 20;
  const bodyMax = req ? req.max : (wechat ? WECHAT_LIMITS.bodyMax : 900);
  const coverHeadCap = wechat ? 34 : 24;
  const coverCopyCap = wechat ? WECHAT_LIMITS.coverCopyMax : 60;
  const pageCopyCap = wechat ? WECHAT_LIMITS.pageCopyMax : 160;
  const bodyDesc = req
    ? (wechat
        ? `完整微信公众号长文，目标约${req.target}字（必须落在 ${req.min}–${bodyMax} 字符之间）。紧扣主题、讲人话、用流畅自然段落写透故事细节与深层逻辑，严禁装酷格言体、学术黑话和括号免责声明。`
        : `完整正文，用户明确要求约${req.target}字（必须严格落在 ${req.min}–${bodyMax} 字符之间！绝不能偷懒少写）。前两句抓人、用具体真实场景、完整案例、拆解对比与大白话充实内容，禁止只丢空泛填空模板或套话凑数。`)
    : wechat
      ? `完整微信公众号深度长文（600–${bodyMax} 字符），使用有画面感的「## 章节标题」与自然段落，严格按 userInstruction 修改，说人话、零 AI 腔。`
      : `完整正文（120–${bodyMax} 字符），严格按 userInstruction 修改并保留原稿有效信息。`;
  const pageBranches = pageIds.map((id, index) => z.object({
    id: z.literal(id),
    heading: nonempty(index === 0 ? coverHeadCap : 28).describe(index === 0 ? `封面标题<=${coverHeadCap}字` : '内页/配图标题<=28字'),
    copy: nonempty(index === 0 ? coverCopyCap : pageCopyCap).describe(index === 0 ? `封面副文案<=${coverCopyCap}字` : `配图文案<=${pageCopyCap}字，与正文核心内容一致`),
    imagePrompt: nonempty(10000),
    template: z.string().max(100).optional(),
    svgArt: z.string().max(40000).optional().describe('路线 B 专属：当 visualMode="ai-svg" 或要求重绘本页专属 SVG 时填写极简高级质感 <svg viewBox="..." xmlns="http://www.w3.org/2000/svg">...</svg>'),
  }).strict());
  const pages = z.array(pageUnionSchema(pageBranches)).length(pageIds.length);
  return z.object({
    title: nonempty(titleCap).describe(`主标题，不超过${titleCap}字`),
    titles: z.array(nonempty(titleCap)).min(1).max(10).describe(`4–5 个不同切角的备选标题（每个不超过${titleCap}字），覆盖反常识破局/痛点场景/数字反差/悬念故事/直白判断五种原型，严禁近义词改写`),
    ...(wechat ? { digest: z.string().max(120).optional().describe('公众号转发摘要，不超过120字') } : {}),
    body: nonempty(bodyMax).describe(bodyDesc),
    topics: z.array(nonempty(30)).min(1).max(8).describe('1-8个精准标签/合集词（不带#）'),
    pages,
    design: modelDesignSchema.optional(),
  }).strict();
}
function repairSchemaFor(candidate, issues, run = {}) {
  const wechat = isWeChatRun(run);
  const req = requestedBodyLength(run);
  const titleCap = wechat ? WECHAT_LIMITS.titleMax : 20;
  const bodyMax = req ? req.max : (wechat ? WECHAT_LIMITS.bodyMax : 900);
  const coverHeadCap = wechat ? 34 : 24;
  const coverCopyCap = wechat ? WECHAT_LIMITS.coverCopyMax : 60;
  const pageCopyCap = wechat ? WECHAT_LIMITS.pageCopyMax : 160;
  const required = field => issues.some(issue => issue.severity === 'block' && issue.field === field);
  const field = (schema, name) => required(name) ? schema : schema.optional();
  const pageBranches = candidate.pages.map((page, index) => z.object({
    id: z.literal(page.id),
    heading: nonempty(index === 0 ? coverHeadCap : 28).optional().describe(index === 0 ? `封面标题<=${coverHeadCap}字` : '内页标题<=28字'),
    copy: nonempty(index === 0 ? coverCopyCap : pageCopyCap).optional().describe(index === 0 ? `封面副文案<=${coverCopyCap}字` : `内页文案严格<=${pageCopyCap}字`),
    imagePrompt: nonempty(10000).optional(),
    template: z.string().max(100).optional(),
    svgArt: z.string().max(40000).optional(),
  }).strict());
  const pages = z.array(pageUnionSchema(pageBranches)).min(1).max(candidate.pages.length).describe('仅包含需要修改的页面补丁（id必填，附带要改的heading/copy/template）；未出错页面可省略');
  const bodySchema = req
    ? nonempty(bodyMax).describe(`必须达到用户要求字数：约${req.target}字（${req.min}–${bodyMax} 字符），充实具体内容与工具推荐，不写空泛套话。`)
    : nonempty(bodyMax);
  return z.object({
    title: field(nonempty(titleCap), 'title'), titles: field(z.array(nonempty(titleCap)).min(1).max(10), 'titles'),
    ...(wechat ? { digest: z.string().max(120).optional() } : {}),
    body: field(bodySchema, 'body'), topics: field(z.array(nonempty(30)).min(1).max(8), 'topics'),
    pages: issues.some(issue => issue.severity === 'block' && /^pages\.\d+\./.test(issue.field)) ? pages : pages.optional(),
  }).strict();
}
const topicSchema = z.object({ topics: z.array(z.object({ id: nonempty(100), title: nonempty(500), angle: nonempty(5000), audience: nonempty(2000), reason: nonempty(4000), outline: z.array(nonempty(1000)).min(1).max(12) }).strict()).min(1).max(10) }).strict();
const schemas = {
  topics: topicSchema, account: z.object({ account: accountFieldsSchema }).strict(),
  draft: draftSchema, revise: draftSchema, full: draftSchema.extend({ design: modelDesignSchema, review: modelReviewSchema }),
  design: z.object({ design: modelDesignSchema, pages: z.array(modelPage).min(1).max(100) }).strict(),
  review: z.object({ review: modelReviewSchema }).strict(),
};
export function outputSchema(stage) { const schema = schemas[stage]; if (!schema) fail('invalid-stage', 'This stage does not produce AI text.'); return schema; }
export function validateCandidate(stage, value, run) {
  const result = applyVisualContract(validate(outputSchema(stage), value, 'invalid-model-output'), run.snapshot.note);
  if (result.pages) {
    if (new Set(result.pages.map(page => page.id)).size !== result.pages.length) fail('invalid-model-output', 'The AI returned duplicate page identifiers.');
    const source = run.snapshot.note;
    if (stage === 'design') {
      if (result.pages.length < 1 || result.pages.length > 20) fail('invalid-model-output', 'Design must produce between 1 and 20 slides.');
      const wcViewpoints = source?.platform === 'wechat' && source?.body ? extractWeChatViewpoints(source.body) : [];
      if (source?.platform === 'wechat' && wcViewpoints.length >= 2 && run.input?.pageCount === 1 + wcViewpoints.length && result.pages.length !== run.input.pageCount) {
        fail('invalid-model-output', `WeChat viewpoint illustration count mismatch: expected ${run.input.pageCount} pages (1 cover + ${wcViewpoints.length} viewpoint figures), got ${result.pages.length}.`);
      }
      const sourceChanged = !source.pages?.length
        || result.pages.length !== source.pages.length
        || result.pages.some((page, i) => page.id !== source.pages[i]?.id || page.heading !== source.pages[i]?.heading || page.copy !== source.pages[i]?.copy);
      if (sourceChanged && source.design?.template === NATIVE_TEMPLATE) {
        const isWc = source.platform === 'wechat';
        const maxH = isWc ? 48 : 34;
        const maxC = isWc ? 240 : 180;
        const over = result.pages.find(p => Array.from(p.heading || '').length > maxH || Array.from(p.copy || '').length > maxC);
        if (over) fail('invalid-model-output', `Tailored page "${over.heading}" exceeds native image text budget (heading <=${maxH}, copy <=${maxC}). Shorten slide text.`);
      }
    } else if (result.pages.length !== run.input.pageCount) fail('invalid-model-output', `The AI returned ${result.pages.length} pages; ${run.input.pageCount} were requested.`);
    if (stage === 'revise' && source?.pages.length === result.pages.length && result.pages.some((page, i) => page.id !== source.pages[i].id)) fail('invalid-model-output', 'Revision must preserve existing page identifiers and order. Request a different page count for restructuring.');
  }
  if (stage === 'topics') {
    const normalized = value => value.replace(/[\s\p{P}\p{S}]/gu, '').toLowerCase();
    const cards = result.topics;
    if (new Set(cards.map(topic => topic.id)).size !== cards.length || new Set(cards.map(topic => normalized(topic.title))).size !== cards.length || new Set(cards.map(topic => normalized(topic.angle))).size !== cards.length) fail('invalid-model-output', 'The AI returned duplicate topic cards.');
    if (cards.some(card => [card.title, card.angle, card.audience, card.reason].some(value => /^(干货分享|实用技巧|经验分享|生活分享|所有人|大家|有用|涨知识|提升自己|待补充|todo)$/i.test(normalized(value))) || card.angle.trim().length < 6 || card.audience.trim().length < 2 || card.outline.length < 2)) fail('invalid-model-output', 'Topic cards need a concrete reader, useful angle and at least two outline points.');
  }
  if (result.account && Object.entries(result.account).some(([key, value]) => key !== 'pillars' && typeof value === 'string' && !value.trim())) fail('invalid-model-output', 'The AI account positioning is incomplete.');
  return result;
}
function parseJSON(raw) {
  const text = String(raw || '').trim();
  try { return JSON.parse(text.replace(/^```(?:json)?\s*\n?([\s\S]*?)\n?```$/i, '$1')); } catch {}
  const fenced = text.match(/```(?:json)?\s*\n?([\s\S]*?)\n?```/i);
  if (fenced) {
    try { return JSON.parse(fenced[1].trim()); } catch {}
  }
  let start = text.indexOf('{');
  while (start >= 0) {
    let depth = 0, inStr = false, escaped = false, closed = false;
    for (let i = start; i < text.length; i++) {
      const ch = text[i];
      if (inStr) {
        if (escaped) escaped = false;
        else if (ch === '\\') escaped = true;
        else if (ch === '"') inStr = false;
      } else if (ch === '"') {
        inStr = true;
      } else if (ch === '{') {
        depth++;
      } else if (ch === '}') {
        depth--;
        if (depth === 0) {
          closed = true;
          try { return JSON.parse(text.slice(start, i + 1)); } catch { break; }
        }
      }
    }
    if (!closed) break;
    start = text.indexOf('{', start + 1);
  }
  fail('invalid-model-output', 'The AI did not return valid JSON. The saved note is unchanged; inspect its standard Agent session.');
}
export function parseCandidate(stage, raw, run) { return validateCandidate(stage, parseJSON(raw), run); }
const instructions = `You are the text and art-direction writer for a local Xiaohongshu creator studio. Complete only the supplied stage and return one JSON object matching outputSchema. Write natural, vivid, human Chinese unless another language is requested.

#1 ABSOLUTE PRIORITY — TOPIC-LOCK & TITLE-LOCK:
- Stay 100% locked onto payload.originalBrief / payload.brief (exact subject, event, angle, persona, and core keywords).
- The main title (<=20 Chinese chars) MUST directly anchor the user's actual topic and core keywords (and align with requestedTitle if given). NEVER replace the user's topic with an abstract meta-lesson, generic methodology template, or unrelated past-note / material boilerplate!
- payload.materials is ONLY optional supporting context — NEVER let boilerplate or past-note memory in materials hijack the topic!

When payload.currentDate and payload.liveNewsContext are provided, treat currentDate as today's real date and liveNewsContext as the primary up-to-date factual ground truth — NEVER contradict recent breaking events in liveNewsContext using outdated training memory. When userInstruction / instruction is provided, satisfy every concrete user requirement (word count, tone, angle, specific edits). Only recommend or list specific tools/apps/software when the user's topic or instruction actually asks for tools/products (and when asked, name real public tools explicitly rather than vague placeholders like "工具A/某软件"). No tools, publishing or image generation. Never invent fake benchmark numbers, unverified exact current prices, fake first-person "亲测" stories, or fabricated citations. Supplied quotes prove only occurrence in the input, not truth. Model editorial review is not fact verification.`;

const NANO_BANANA_VISUAL_FORMULA = '每页 imagePrompt 必须遵循 Nano Banana 6 要素视觉公式：①主体与动作（具体实物/人物姿态或核心视觉隐喻）+ ②场景与真实材质（宣纸/胡桃木/磨砂玻璃/棉麻等可触质感）+ ③光影与情绪（清晨窗侧光/漫射棚光/低饱和暖影）+ ④景别机位与镜头（俯拍45°/35mm纪实/85mm浅景深/轴测平视）+ ⑤媒介与色板（杂志胶片实拍/纸面钢笔淡彩/Risograph孔版印刷，呼应整篇3色色板）+ ⑥构图留白（45–60%主视觉焦点，>=12%四周装裱留白；严禁悬浮发光3D方块、全息芯片、塑料霓虹与画面乱码伪文字）。';

const freeXhsInstructions = `你是一位网感极强、像真人活人一样写小红书爆款图文的一线博主（不是端架子的教程机器人，也不是法务免责AI）。请一次性完成整篇小红书图文与分镜，严格返回符合 outputSchema 的单个 JSON 对象。

【铁律 1：死锁用户的原选题与标题（绝对最高优先级！）】
- 必须 100% 紧扣 payload.originalBrief（用户想聊的人、事、物、痛点、切角、关键词）来写！
- 主标题（<=20 字）必须直接锚定用户原选题的核心主题词（若给了 requestedTitle 优先沿用或顺着它打磨），让用户一眼就认出「这就是我要写的那篇」，绝对禁止偷换概念、升华跑偏或被 payload.materials 里的历史/通用片段带偏话题！

【铁律 2：彻底解放网感、吸引力与具体画面，拒绝模板化！】
- **前 2 句黄金钩子**：开头绝不用「今天我们来聊聊/在当今社会/很多人问我」式温暖铺垫，前两句必须直接丢出具体尴尬现场、反常识判断、或一句话点破痛点，让人停下来往下滑。
- **细节代替空形容词**：不要写「非常实用、效率极大提升」，改写具体动作、时间成本或“普通做法 vs 老手做法”反差案例，让读者看得见、记得住、愿意收藏照抄。
- **每页独立爽点 + 5 组异构标题**：每一张图文卡都要交付明确看点或反转（绝不把正文拆成流水账），titles 字段给出 5 个明显不同角度的备选标题（反常识/痛点代入/数字对比/故事悬念/直白判断）。
- 根据这个话题本身最对味的小红书表达自由发挥：可以是犀利吐槽、真实观察、生活切面、反常识拆解、走心共鸣或利落种草；末尾用一句轻松不讨好、让人想顺手回一句的真实问题自然收口。
- 只有当用户的选题本身就是写工具/软件/实操教程时，才自然写步骤或工具名；普通生活/观点/情绪/热点/经验话题绝不要硬塞工具清单或方法论作业！

【铁律 3：只守 3 条硬底线（其余全部放开想象）】
1. 平台字数与结构底线：主标题与备选标题严格 <=20 字；封面标题 <=24 字、封面副文案 <=60 字；内页标题 <=28 字、内页文案 <=160 字；正文默认 450–750 字（若提供 lengthBudget 例如 900/1200 字则必须严格落在 [min, max] 区间，用真实具体示例、正反对比和踩坑细节讲透，绝不能只扔一段 300–400 字的 [填空模板] 敷衍交差！），页数严格等于 pageCount 且保留 pageIds 顺序；
2. **图文错位互补与角色分工（严禁把正文抄到图上！）**：
   - **图片与正文必须各司其职**：图片只负责「3 秒停滑钩子 + 视觉反差/结构模型 + 读者想长按保存的模板卡」（内页严格压在 **20–45 字** 短词/短项，也可用 role="atmosphere" 做 0 字氛围实拍）；正文负责「具体翻车现场、细节故事、踩坑边界与结尾提问」，绝不把正文拆成 5 张文字墙！
   - 根据每页内容分配贴切的 role（hook-cover | atmosphere | contrast | diagram | takeaway）与 template（数据对比 bar/stat，占比 donut，走势 trend，流程 flow，对照 comparison/table，时间轴 timeline，步骤 steps），绝不整套全塞纯文字卡片！
   - ${NANO_BANANA_VISUAL_FORMULA}
3. 零 AI 味与事实底线：严禁出现「家人们谁懂啊/绝绝子/宝藏/在当今社会/综上所述/总而言之/赋能/闭环/抓手/底层逻辑/（此为假设情境）」等套话与免责括号；严格尊重 liveNewsContext 最新事实，不编造未核实数字与虚假亲测。`;

const freeXhsRule = '请围绕 payload.originalBrief 一次性直出完整高实用性小红书图文（title / titles / body / topics / pages / design）：主标题直扣原选题核心词且 <=20 字；正文自然鲜活、有网感、不套模板、不跑题；每页分镜给出可落地的判断标准、真实对比或实操要点（封面 <=60 字，内页 <=160 字），优先选用 bar / flow / comparison / steps / stat / table / timeline 等丰富图表/结构版式并用 imagePrompt 写清真实材质静物实拍或纸面扁平插画（拒绝悬浮3D塑料感与纯字空框）；严格遵守 outputSchema 字段与页数要求。';

const rules = {
  plan: 'Plan strictly around payload.brief (exact topic, subject, angle and keywords) — NEVER hijack or abstract the topic into a generic methodology or unrelated material boilerplate. Choose the selected recipe, or select the best-fitting declared recipe for auto (in non-tutorial topics, treat action as the core insight/takeaway rather than forcing rigid checklists). Create exactly pageCount-1 distinct sections tightly serving brief. Live news context is already prepended to payload.materials; when citing it in sources[], set source:"materials" and copy a verbatim 8–40 char contiguous substring from materials without paraphrasing. Use hypothetical examples only when needed; never pretend they happened.',
  draft: 'Write title, alternatives, opening, blocks, closing and focused hashtag texts without #. CRITICAL: Stay 100% locked onto payload.originalBrief (and requestedTitle if supplied) — main title (<=20 chars) MUST directly anchor the user topic keywords and NEVER drift off-topic. Follow each validated section ID once, write naturally like a real Xiaohongshu creator (crisp human voice, zero rigid textbook/AI clichés), obey every field budget in outputSchema (if lengthBudget is requested, hit that range with real substance; otherwise aim for 450–650 Chinese characters total and never over 900).',
  revise: 'Directly revise currentNote to satisfy userInstruction as your #1 priority while staying faithful to the note topic. 1) WORD COUNT: If lengthBudget is supplied (e.g. target 900 chars, min–max), your body MUST genuinely land inside [min, max] around target with concrete substance — NEVER pad with empty clichés. 2) REAL RECOMMENDATIONS: When userInstruction asks for actual/concrete tools, apps, software, or products, name 3–5 real, widely-known public tools explicitly (such as DeepSeek, Kimi, Perplexity, NotebookLM, Notion, Obsidian, Flomo, Raycast, Gamma, 秘塔AI搜索, 剪映, 飞书多维表格, etc.) with concrete use cases, workflows, and fit/boundaries — NEVER use vague stand-ins like "工具A/某软件/常用工具". Avoid fake benchmark numbers or fake "我亲测" claims. 3) TARGETED PRECISION: If userInstruction only asks to change one specific page or section (e.g. "只改第2页"), keep all unaffected pages and sections intact. 4) ALIGN PAGES: Preserve pageIds in exact order, keep title<=20, cover copy<=60, inside page copy<=160, and update slide headings/copy so the carousel matches the revised body. Keep unaffected design/imagePrompt intact.',
  package: 'Package the note into exactly pageCount COMPLEMENTARY visual slides (STRICTLY FORBID copying body prose paragraphs onto slides!). Assign each page a clear visual role ("atmosphere" | "hook-cover" | "diagram" | "contrast" | "takeaway"): cover <=20 heading & <=24 copy; inside printed slides carry ONLY ultra-concise 20–45 char labels/metrics/comparison items/saveable checklist lines (hard max 90), OR role:"atmosphere" with copy:"" (0-text candid photography / print illustration) + <=14-char caption. Match content to bar/trend/donut/stat/flow/comparison/table/timeline/steps, describe authentic physical photography or flat ink/risograph spot art (no 3D glowing cubes), and preserve pageIds in order.',
  review: 'Independently inspect the final candidate FIRST for topic & title fidelity against payload.originalBrief (if title or body drifted away from originalBrief into a generic template or unrelated material, mark promise/structure as revise and demand returning to the exact user topic!), then inspect audience/usefulness/structure/voice/claims/promise. Do NOT force non-tutorial notes into rigid textbook checklists or generic tool lists; flag AI-template clichés and off-topic drift instead. Return all six criteria audience/usefulness/structure/voice/claims/promise exactly once. Quote actual substrings from title/body/page heading/copy as evidence, or empty for absence. Give actionable fixes for revise/human. Unsupported factual claims need human verification; do not claim facts were verified or give numeric quality scores.',
  repair: 'Make one targeted repair based on the supplied actual local issues, editorial findings, payload.originalBrief, and userInstruction / lengthBudget. NEVER drift away from payload.originalBrief or dilute the title away from the user topic. Keep unaffected content and stable page IDs. Respect the body budget in outputSchema (or <=900 by default), title<=20, cover copy<=60, page copy<=160. If local issues say the body is shorter than requested or lacks concrete tool names, expand body with concrete details matching the request. Return only changed fields as a patch; pages contain only IDs and changed fields. Preserve unaffected text, all page IDs, design and image direction. imagePrompt can change only when its exact field is listed as a local issue.',
  topics: 'Propose 6 genuinely distinct, high-craft Xiaohongshu viral topic cards spanning contrasting traffic funnels and angles (e.g. counter-intuitive myth-busting, concrete 4-dimension tradeoff comparison, lazy 3-step SOP, hidden real-tool combo, pre-flight checklist, low-cost upgrade, or honest pitfall teardown). STRICT ANTI-REPEAT RULE: inspect payload.materials for any already-written or already-queued topic titles — NEVER repeat, recycle, or thinly paraphrase any listed title or angle! Tailor closely to payload.account (field, audience, voice, pillars) and any winning-memory notes when supplied. Each card needs a scroll-stopping <=20-char Chinese title (with concrete scene/contrast/number anchor, zero clickbait clichés or banned extreme words), a concrete audience/situation/problem, a sharp non-cliché angle, an actionable 4–5 page slide outline, and an honest reason why readers save or search for it. Never output generic filler titles, duplicate angles, invented trends or numeric popularity claims.',
  account: 'Propose complete account positioning: name, field, audience, voice, visualStyle and focused content pillars.',
  design: '你现在担任这篇文章的「主视觉艺术总监」（遵循图文错位互补铁律：严禁把正文直接搬进图片！）。请结合 note.title、note.body、payload.visualStrategy（mixed 混排 / atmosphere 纯氛围无字 / infographic 图解为主）与 userInstruction 独立策划整套视觉：\n1）整篇定调（design.style + 3 色 hex design.palette，保持 design.template="black-gold-native-v1"）：用 80–200 字写清纸面/摄影质感、光影情绪、中文字体气质与主视觉媒介。\n2）五种视觉角色分工与极简字数（每页填 role 与简短图注 caption）：\n- 第 1 页 `role:"hook-cover"` 或 `"atmosphere"`（<=14 字强钩子大字或纯画面，副文案 0–24 字，绝不剧透正文）；\n- 若 `visualStrategy==="atmosphere"`：内页全部设为 `role:"atmosphere"`，`copy:""`（0 字上屏），只用 `imagePrompt` 描述沉浸摄影/插画画面，用 `caption` 写 12 字内图注；\n- 若为 `"mixed"`（默认）：在**“0 字纯氛围呼吸图 (`role:"atmosphere", copy:""`)”** 与 **“高维降维图 (`diagram`/`contrast`/`takeaway`，每页仅 20–45 字短词短项，最多 3–4 项)”** 之间错位搭配；\n- 若为 `"infographic"`：优先 `diagram`/`contrast`/`takeaway`（同样严格控制在 20–45 字短词，绝不抄正文自然段，遇 5–6 项拆页或用 2×3 网格）。\n3）${NANO_BANANA_VISUAL_FORMULA}',
};
const wechatCraftPrompt = WECHAT_CRAFT_STANDARD.pillars.map((p, i) => `${i + 1}. 【${p.name}】${p.rule}`).join('\n');
const wechatInstructions = `你是一位长期写出 10w+ 深度爆款的顶级微信公众号主笔（类似《晚点》《戴老板》《小Lin说》《三联》级别的真实人类写手）。请只完成当前阶段任务，并严格输出符合 outputSchema 的单个 JSON 对象。

【内嵌爆款公众号写作标准 v2.0（紧扣主题 · 讲人话 · 故事驱动 · 零 AI 装腔）】
${wechatCraftPrompt}

【实时时事与当前日期铁律（绝对最高优先级！）】
- payload.currentDate 是今天的真实日期。你的预训练知识库已经过时！
- 当 payload 提供 liveNewsContext（刚从公开主流媒体实时检索到的最新报道）或 materials 中包含最新报道时，凡是涉及近期新闻、人物离职/复职、股价市值、政策动态或行业变化，必须严格以 liveNewsContext 中的最新事实、时间线与报道细节为第一依据来写！
- 严禁用你过时的训练记忆去否认最新已发生的真实事件（例如若最新报道明确显示某高管辞职后又复职，绝不允许凭旧记忆硬说“他从未离开/没有职务变动”）。

【血淋淋的反面教材（出现任何一种立刻算写砸，绝对禁止！）】
- ❌ 虚晃跑题 + 满屏免责括号：「本文不对任何人的现任职务状态作断言，一切以公司公告为准。这篇不谈人事，只谈怎么判断热搜……（此为假设情境，不对应任何真实主体）……（具体数字以公司公告与行业报告为准）」→ 读者想看的是这件事本身，不是法务免责说明书！
- ❌ 装酷短句格言体（高阶 AI 味）：「词条是语法产品，不是事实产品。」「创始人签下的从来不是合同，是时间。」「创始人回归买的是时间，不是答案。」「头衔可以给。签字权很难给。」「前者靠文件，后者靠年头。」→ 严禁在段落末尾停下来憋金句，全篇「不是…而是…」句式严格 ≤2 次！
- ❌ 咨询/学术黑话 + 反人性作业单：「预设触发词 / 信源坍缩 / 叙事资产 / 信息等级 / 情绪工作 / 拿一张 A4 纸竖着画两道线 / 三十秒填三个空格 / 七项自查清单」→ 公众号读者是在通勤或睡前刷手机的活人，不是来写方法论作业的！

【真人爆款写手该怎么写（请照着这个语感与吸引力写）】
- ✅ **前 150 字直接抛锚进故事或冲突**：不要写抽象背景科普，第一段就把读者放进一个具体人物处境、反常识反差或钱/时间算盘里，让读者立刻想翻下一段。
- ✅ **章节间自然留“勾子”推进**：每个「## 章节标题」之间用现实矛盾、代价转折或“真正卡脖子的事还在后面”自然过渡，靠故事与逻辑推力一路读完，绝不写教科书分点汇报。
- ✅ **具体账目与真实质感**：谈商业算利益账，谈效率算时间账，谈方法给看得见的真实前后对照；全篇只在真正自然长出的地方留 1–2 句「> 金句」引用，给 4–5 个不同切角的高点击备选标题（titles）。
- ✅ 段落自然绵密、说人话：用 3–5 句顺畅连贯的自然段把一个场景、一段往事或一笔账讲明白，像跟懂行的朋友在餐桌边聊天；有节奏变化，但绝不刻意切碎成满屏 10 字装酷警句。
- ✅ 干净沉浸的表达：严禁在正文中间插任何「（具体以公告为准）」「（此为假设情境）」括号；没核实的新数字不瞎编，但不需要把“免责声明”挂在嘴边；真有需要，全篇只在结尾自然带过半句即可。
- ✅ 非教程类选题（人物、热点、商业观察、随笔）不要强行塞「操作步骤 / 七步清单 / 失效边界」；只有用户明确要求写实操指南或工具选型时，才给清单和对比表格。
- ✅ 事实与合规底线：严禁凭空编造未提供的具体财报数字、假采访原话或假「我亲测」经历；参考他人文章时独立重构并自然提及出处，严禁诱导转发/集赞。`;

const buildAiSvgPromptRule = platform => {
  const spec = platform === 'wechat'
    ? '第 1 页头条封面请用 viewBox="0 0 1656 704" 或 16:9 的 viewBox="0 0 1656 932"（视觉主体与核心大字必须居中落在中央正方形朋友圈 1:1 裁切安全区内！）；第 2..N 页文内配图若正文需要较充裕纵向图解空间可用 4:3（viewBox="0 0 1440 1080"）或 16:9（viewBox="0 0 1656 932"）（高级概念图解、数据图表、系统架构或对照图，需与听风公众号高级编辑美学和谐）。注意：公众号正文 body 依然严格遵守既有公众号长文与 tingfeng-gzh 排版规范，绝不删减字数或破坏正文！'
    : '每页请用 viewBox="0 0 1242 1656"（3:4 小红书高清竖版杂志卡片），留足上下呼吸边距（安全区 x:84..1158, y:110..1520）。';
  return `\n【当前视觉路线 B：AI 定制高定 SVG 视觉构图（请直接调用你的顶级艺术指导审美）】
- 必须为每个待设计的页面把 page.template 设为 "ai-svg"，并在 page.svgArt 写出完整独立的纯矢量 SVG 代码（以 <svg viewBox="..." xmlns="http://www.w3.org/2000/svg"> 开头、</svg> 结尾）。
- ${spec}
- **4 套高定精选色板（整篇任选一套保持统一，严禁土味彩虹色块！每屏最多 3 个色）**：
  1）Anthropic 暖纸刊物：底色 #F5F2EB / 主墨色 #1A1917 / 唯一焦糖陶土强调 #C96442
  2）Linear 曜黑极简：底色 #09090B / 主文字 #F4F4F5 / 唯一冷雾灰靛 #818CF8
  3）Swiss 瑞士建筑网格：底色 #F7F7F5 / 主文字 #111111 / 唯一包豪斯朱红 #D93025
  4）听风朱砂（公众号首选）：底色 #FBF8F3 / 主文字 #1C1B19 / 唯一朱砂红 #B23A2E
- **构图多样性与中文字体防裁切铁律（严禁全篇套同一个方框模板）**：
  - 按每页内容交替使用不同构图原型：左文右建筑几何示意图、水平坐标轴时间线、极简双栏 1px 细线对照、居中大字引号+左立柱、同心圆环指标图、极简三栏矩阵。
  - 保留 >=40% 大留白，优先无框开放排版 + 1px~1.5px 细线（<line>/<path stroke-width="1.2">），拒绝厚黑粗描边和渐变光斑堆砌。
  - 中文字体统一写 font-family="Microsoft YaHei, PingFang SC, sans-serif"；大标题 52–64px 每行 <=13 个汉字（超长主动拆两行 <text>），正文 24–28px 每行 <=20 个汉字，绝不超出左右安全边距！
- **渲染安全硬规**：严禁出现 <script>、<foreignObject>、<iframe>、onclick 等事件属性、http/https 外链图片、或原生 emoji 字符（图标全部用简洁 <path>/<circle>/<rect> 矢量线条绘制）；同时照常填写 page.heading 与 page.copy 供文字检索与备份回退。`;
};

const wechatRules = {
  plan: '为这篇微信公众号文章做「真人主笔级选题策划」：1）必须紧扣用户真正想聊的核心主题/事件/人物本身，绝对禁止偷换成“如何辨别热搜/如何独立思考”之类的元评论方法论课；2）用故事、人物处境、商业算盘或历史脉络撑起恰好 pageCount-1 个有推进感的章节（planSchema 中的 action 字段在非教程选题中请写「本节带给读者的核心认知转折或洞察」，不要强行编造“拿A4纸画三栏/做七步清单”等反人性作业；example 字段优先用公开商业史实或贴近生活的大白话类比，绝不在正文里写“此为假设情境”）；3）若 brief 已给大纲或文风要求，严格照办；4）素材引用（sources）铁律：实时联网新闻（liveNewsContext）已完整放在 payload.materials 中，凡引用其中新闻报道，source 必须填 "materials"，且 quote 必须逐字原样复制 payload.materials 中连续的 8–40 字原句（如报道标题或摘要原话，严禁自己改写、重新组织语序或概括）；未直接摘录原文的章节将 exampleKind 设为 "hypothetical" 且 sourceIds 留空数组 []。',
  draft: '按【内嵌爆款公众号写作标准 v2.0】写一篇真正让人一口气读完的公众号好文章：主标题 14–32 字（有真实吸引力和信息量，最多 64 字），3–5 个差异化备选标题，40–100 字自然诱人的转发摘要（digest）。开头前 150 字直接切入事件、人物或切身痛点，零废话、零免责声明；正文像真人老友聊透一件事，段落连贯自然（每段 3–5 句把画面和道理讲透），严禁装酷短句格言体、严禁咨询黑话、严禁文内插免责括号、严禁非教程文硬塞“A4纸三栏/七步清单”；自然埋入 1–2 句 > 金句即可；结尾有温度有余味。若提供 lengthBudget，用扎实的故事、细节、多方视角与推演撑足篇幅，绝不注水。',
  package: '为这篇公众号文章设计恰好 pageCount 张「错位呼吸 · 绝不搬运正文」的高定配图（严格区分「纯氛围呼吸图」与「高维降维图解」，严禁把正文段落抄成文字卡！）：\n1）第 1 张（role: "hook-cover" 或 "atmosphere"，template: "cover"）：2.35:1 或 16:9 宽幅头条封面，核心标题紧凑居中（适配 1:1 朋友圈裁切，<=16 字或纯画面无字）；\n2）第 2..N 张（默认混排策略 mixed）：**与正文各个观点/章节一一对应（1 个观点配 1 张文内图）**，每页必填 `role` 与 12 字内 `caption`（文内居中图注）：\n- **`role: "atmosphere"`（纯氛围无字摄影/插画）**：当某一观点偏故事、情绪或场景描写时选用！`copy` 必须留空 `""`（0 字上屏），只写 `caption` 与具体的 `imagePrompt` 实拍/手绘画面描述；\n- **`role: "diagram" | "contrast" | "takeaway"`（极简高维图解，仅在正文确有因果/对比/数据时选用）**：用 `bar`/`donut`/`trend`/`flow`/`timeline`/`comparison`/`table`/`stat`/`quote` 把复杂文字降维成图，上屏文案严格压在 **18–45 字短标签**（硬上限 160 字）：\n  · `bar/trend/donut`: 「项目：数值单位」；· `flow`: 「起点 → 传导 → 结果」；· `timeline`: 「时间：事件」；· `comparison`: 「维度：甲 vs 乙」；· `stat`: 「数字 | 短说明」；· `quote`: 「原话\\n—— 出处」。\n3）严禁编造正文没有的数字，严禁在 imagePrompt 写“悬浮 3D 方块、全息芯片”。',
  topics: '提出 6 个真正有阅读欲与讨论欲、且绝不重复的微信公众号深度选题（14–32 字有张力的中文标题，清晰的目标读者画像、紧扣事件或人性的好切角、层层推进的叙事大纲，以及诚实解释为什么读者愿意点开并转发）。严格防重：务必检查 payload.materials 中列出的已写过/已入池旧选题，严禁重复或换壳雷同；优先围绕账号定位与内容支柱发散，严禁空泛鸡汤、元评论套题和教科书标题。',
  revise: '以 userInstruction 为第一优先级直接精修这篇公众号文章，彻底贯彻【内嵌爆款公众号写作标准 v2.0】：洗掉所有初级 AI 官话、高阶装酷格言体、咨询黑话、文内免责括号以及生硬的“画三栏/七步清单”作业感，让全文像真人主笔聊天一样自然、有血肉、紧扣主题；保持或满足指定字数，确保 pageIds 顺序不变。',
  review: '作为挑剔的一线公众号主编，从六个维度严格审稿：1）特别严查是否跑题虚晃（如把热点偷换成“怎么辨别热搜真假”）、是否满篇装酷短句格言体（如“A是X产品，不是Y产品”“头衔可以给，签字权很难给”）、是否夹杂大量“（以公司公告为准）”“（此为假设情境）”免责括号、是否给非教程文硬塞“A4纸画三栏/七项清单”作业；2）检查 voice 是否真像活人聊天而非端架子 AI。凡命中上述问题必须给 revise 并引用逐字原文给出具体改法！',
  repair: '针对 findings 中的本地阻断问题与审稿建议做一次精准返修：\n1）JSON 补丁格式：只返回需要修改的字段（严禁返回 design 或 review，严禁输出 null 值）；若修改页面，patch.pages 只需列出待修改页面（id 必填，附带要改的 heading / copy / template），不要改动未报错页面的 imagePrompt。\n2）硬性字数红线：主标题与备选标题 <=64 字，摘要 digest <=120 字；封面(第1页)标题 <=34 字、封面副文案 <=80 字；内页(第2..N页)图表标题 <=28 字、内页文案严格 <=180 字！\n3）文风精修：把装酷短句格言、咨询黑话、法务免责括号和生硬作业清单改写成连贯流畅、有故事细节和人情味的真人白话叙述，紧扣主题本身与最新实时新闻事实，不新增未核实数字。',
  design: '你现在担任这篇文章的「微信公众号视觉艺术总监」（遵循图文错位互补铁律：绝不把正文搬上图片，用纯氛围呼吸图 + 精选降维图解服务长文阅读节奏）。请通读 note.title、note.body 与 payload.visualStrategy（mixed 默认混排 / atmosphere 纯氛围无字 / infographic 深度图解）：\n1）整篇定调（design.style + 3 色 hex design.palette，保持 design.template="black-gold-native-v1"）：依据文章情绪定制摄影/插画媒介与刊物色盘。\n2）角色分配与策划：**若 payload 提供了 `bodyViewpoints`（共 N 个观点），必须严格输出 `1 + N` 页（第 1 页 `pages[0]` 为头条封面，随后 `pages[1..N]` 按 `bodyViewpoints` 顺序一对一为每个观点设计 1 张 4:3/16:9 文内图，绝不允许擅自删减或合并观点）**；仅当未提供观点清单且正文无分段时才默认 1 封面 + 2–4 张文内图，保留已有可用的 page.id：\n- 封面：`role:"hook-cover"` 或 `"atmosphere"`（2.35:1/16:9，核心居中适配 1:1 裁切，标题 <=16 字，副文案 0–24 字）；\n- 若 `visualStrategy==="mixed"`（默认推荐）：按各观点性质交错搭配 **0 字纯氛围呼吸插图/摄影（`role:"atmosphere", template:"atmosphere", copy:"", caption:"12字内图注"`）** 与 **核心结构降维图解（`role:"diagram"|"contrast"|"takeaway"`）**；\n- 若 `visualStrategy==="atmosphere"`：所有文内图统一设 `role:"atmosphere", copy:""`，0 字上屏，只靠画面叙事 + 图下 `caption`；\n- 若为有文字的图解页：上屏极其克制，标题 <=18 字，文案 **18–45 字极简短词/节点标签**，绝不抄正文段落。\n3）${NANO_BANANA_VISUAL_FORMULA}',
};

function segmentedBodySchemasFor(plan, run, firstSections, secondSections) {
  const req = requestedBodyLength(run);
  const target = req ? req.target : WECHAT_LIMITS.bodyTarget;
  const maxTotal = req ? req.max : Math.min(WECHAT_LIMITS.bodyMax, Math.max(8000, Math.round(target * 1.3)));
  const perSection = Math.max(700, Math.round((target * 0.84) / Math.max(1, plan.sections.length)));
  const blockMax = Math.max(1800, Math.round((maxTotal * 0.92) / Math.max(1, plan.sections.length)) + 600);
  const openingMax = Math.max(360, Math.min(1400, Math.round(maxTotal * 0.14)));
  const closingMax = Math.max(320, Math.min(1200, Math.round(maxTotal * 0.12)));

  const makeBlocksSchema = (sections) => z.array(bodyDraftSchema.shape.blocks.element.extend({
    text: nonempty(blockMax).describe(`本章节必须以「## 章节标题」开头，目标约 ${perSection} 字（最多 ${blockMax} 字符）。用流畅连贯的自然段落（每段 3–5 句）把人物、故事细节、利益算盘或历史对照讲透；说人话，严禁 AI 官话、装酷短句格言体、咨询黑话，更不要在正文中间插「（以公司公告为准）」「（此为假设情境）」等免责括号。`),
  })).length(sections.length);

  const firstSchema = bodyDraftSchema.extend({
    title: nonempty(WECHAT_LIMITS.titleMax).describe('公众号主标题，14–32字最佳（最多64字），紧扣主题有信息张力与打开欲'),
    titles: z.array(nonempty(WECHAT_LIMITS.titleMax)).min(1).max(10),
    digest: z.string().max(WECHAT_LIMITS.digestMax).optional().describe('公众号转发卡片摘要（40–100字，最多120字）'),
    opening: nonempty(openingMax).describe('开篇前 150 字直接从具体事件、现场细节或真实问题切入正文，绝不在开头写免责声明或绕圈跑题'),
    blocks: makeBlocksSchema(firstSections),
    closing: z.string().max(200).optional(),
    topics: z.array(nonempty(30)).min(1).max(8),
  }).strict();

  const secondSchema = z.object({
    blocks: makeBlocksSchema(secondSections),
    closing: nonempty(closingMax).describe('自然有余味的收口：回到开篇或落回现实切面，抛一个让人想在留言区聊两句的真实问题，不复读要点、不诱导转发、不以生硬免责声明结尾'),
  }).strict();

  return { firstSchema, secondSchema, perSection };
}
const recipeList = () => RECIPES.map(({ id, name, description }) => ({ id, name, description }));
const noteText = note => note ? { title: note.title, idea: note.idea, body: note.body } : null;
const revisionText = candidate => structuredClone({ title: candidate.title, titles: candidate.titles ?? [], body: candidate.body, topics: candidate.topics, pages: candidate.pages.map(({ id, heading, copy }) => ({ id, heading, copy })) });
export function promptFor(run) {
  const isWcDesign = run.stage === 'design' && (run.input?.platform === 'wechat' || run.snapshot?.note?.platform === 'wechat');
  const bodyViewpoints = isWcDesign && run.snapshot?.note?.body
    ? extractWeChatViewpoints(run.snapshot.note.body).map(({ index, cleanHeading, excerpt }) => ({ index, heading: cleanHeading, excerpt }))
    : [];
  return JSON.stringify({
    stage: run.stage,
    pageCount: run.input.pageCount,
    recipe: run.input.recipe ?? 'auto',
    visualStrategy: run.input?.visualStrategy || run.snapshot?.note?.design?.visualStrategy || 'mixed',
    brief: run.input.brief ?? '',
    instruction: run.input.instruction ?? '',
    account: run.snapshot.account ?? null,
    note: run.snapshot.note ?? null,
    visualContract: visualBrief(run.snapshot.note),
    ...(bodyViewpoints.length >= 2 ? { bodyViewpoints, targetInlineFigures: bodyViewpoints.length } : {}),
    ...(run.stage === 'topics' ? { recipes: recipeList(), materials: run.input.materials ?? '' } : {}),
    outputSchema: z.toJSONSchema(outputSchema(run.stage)),
  });
}

/** Parse pure-Markdown conversational prose output into title, body, topics and WeChat fallback digest. */
export function parseProseMarkdown(rawText, { fallbackTitle = '', platform = 'xiaohongshu' } = {}) {
  let text = String(rawText || '').replace(/\r\n?/g, '\n').trim();
  const fenced = /^```(?:markdown|md)?\s*\n([\s\S]*?)\n```\s*$/i.exec(text);
  if (fenced) text = fenced[1].trim();
  const lines = text.split('\n');
  let title = String(fallbackTitle || '').trim();
  let bodyLines = lines;

  const firstIdx = lines.findIndex(l => l.trim().length > 0);
  if (firstIdx >= 0) {
    const firstLine = lines[firstIdx].trim();
    const h1Match = /^#\s+(.+)$/.exec(firstLine);
    if (h1Match) {
      const cleanedTitle = h1Match[1]
        .replace(/^\*\*(.+)\*\*$/, '$1')
        .replace(/^《(.+)》$/, '$1')
        .replace(/\s+/g, ' ')
        .trim();
      if (cleanedTitle) title = cleanedTitle.slice(0, 160);
      bodyLines = lines.slice(firstIdx + 1);
      while (bodyLines.length && !bodyLines[0].trim()) bodyLines.shift();
    } else if (!title) {
      const maxLen = platform === 'wechat' ? 32 : 20;
      title = firstLine.replace(/^[#>*`\s-]+/, '').replace(/\*\*/g, '').replace(/\s+/g, ' ').trim().slice(0, maxLen);
    }
  }

  const topics = [];
  if (platform !== 'wechat') {
    let endIdx = bodyLines.length - 1;
    while (endIdx >= 0 && !bodyLines[endIdx].trim()) endIdx--;
    if (endIdx >= 0) {
      const lastLine = bodyLines[endIdx].trim();
      if (/^(?:#[^\s#]{1,24}[ \t]*){1,8}$/.test(lastLine)) {
        const seen = new Set();
        for (const m of lastLine.matchAll(/#([^\s#]{1,24})/g)) {
          const tag = m[1].trim();
          if (tag && !seen.has(tag)) {
            seen.add(tag);
            topics.push(tag);
          }
          if (topics.length >= 8) break;
        }
        bodyLines = bodyLines.slice(0, endIdx);
        while (bodyLines.length && !bodyLines[bodyLines.length - 1].trim()) bodyLines.pop();
      }
    }
  }

  const body = bodyLines.join('\n').trim();
  let digest = '';
  if (platform === 'wechat' && body) {
    const paras = body.split(/\n{2,}/).map(p => p.trim()).filter(Boolean);
    const isNonProseBlock = p => /^#{1,6}\s+/.test(p)
      || /^```/.test(p)
      || /^:::/.test(p)
      || /^\|/.test(p)
      || /^!\[[^\]]*\]\([^)]*\)$/.test(p)
      || /^(?:---+|\*\*\*+|___+)$/.test(p);
    const prosePara = paras.find(p => !isNonProseBlock(p)) || paras[0] || '';
    digest = prosePara
      .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
      .replace(/^[#>*`\s-]+/gm, '')
      .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
      .replace(/\*\*|__|==|`/g, '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 100);
  }

  return {
    rawMarkdown: text,
    title: title.slice(0, 160),
    body,
    topics,
    digest,
  };
}

/** Parse conversational turn with lightweight [ACTION:DISCUSS|DRAFT|PATCH|PAGES] tags and deterministic safe fallbacks. */
export function parseStudioTurnResponse(rawText, { currentTitle = '', currentBody = '', currentPages = [], selectionRange, platform = 'xiaohongshu', mode = 'auto' } = {}) {
  const normalized = String(rawText || '').replace(/\r\n?/g, '\n').trim();
  const outerFence = /^```(?:markdown|md)?\s*\n([\s\S]*?)\n```\s*$/i.exec(normalized);
  const text = outerFence ? outerFence[1].trim() : normalized;

  if (mode === 'discuss') {
    return { action: 'discuss', reply: text, title: '', body: '', digest: '', topics: [], rawMarkdown: text };
  }
  if (mode === 'write') {
    return { action: 'draft', ...parseProseMarkdown(text, { fallbackTitle: currentTitle, platform }), reply: '' };
  }

  const discussMatch = /^\[ACTION:DISCUSS\]\s*(?:\n|$)/i.exec(text);
  if (discussMatch) {
    const reply = text.slice(discussMatch[0].length).trim();
    return { action: 'discuss', reply, title: '', body: '', digest: '', topics: [], rawMarkdown: reply };
  }

  const draftMatch = /^\[ACTION:DRAFT\]\s*(?:\n|$)/i.exec(text);
  if (draftMatch) {
    const rest = text.slice(draftMatch[0].length).trim();
    return { action: 'draft', ...parseProseMarkdown(rest, { fallbackTitle: currentTitle, platform }), reply: '' };
  }

  const pagesMatch = /^\[ACTION:PAGES\]\s*(?:\n|$)/i.exec(text);
  if (pagesMatch) {
    const rest = text.slice(pagesMatch[0].length).trim();
    let parsed = null;
    try { parsed = parseJSON(rest); } catch {}
    const rawPages = Array.isArray(parsed?.pages) ? parsed.pages : [];
    const incoming = rawPages
      .filter(p => p && typeof p === 'object')
      .map(p => {
        const cleanRole = typeof p.role === 'string' && VISUAL_ROLES.includes(p.role.trim()) ? p.role.trim() : '';
        const cleanCaption = typeof p.caption === 'string' ? p.caption.trim().slice(0, 200) : '';
        return {
          id: String(p.id || '').trim().slice(0, 60),
          heading: String(p.heading || '').trim().slice(0, 200),
          copy: cleanRole === 'atmosphere' ? '' : String(p.copy || '').trim().slice(0, 2000),
          ...(cleanRole ? { role: cleanRole } : {}),
          ...(cleanCaption ? { caption: cleanCaption } : {}),
          ...(p.template ? { template: String(p.template).trim().slice(0, 60) } : {}),
          ...(p.imagePrompt ? { imagePrompt: String(p.imagePrompt).trim().slice(0, 10000) } : {}),
        };
      })
      .filter(p => p.heading || p.copy || p.caption || p.role === 'atmosphere' || p.imagePrompt)
      .slice(0, 16);
    if (!incoming.length) {
      return { action: 'discuss', reply: rest, title: '', body: '', digest: '', topics: [], rawMarkdown: rest };
    }
    const existing = Array.isArray(currentPages) ? currentPages : [];
    const pagesMode = parsed?.mode === 'replace' || existing.length === 0 ? 'replace' : 'merge';
    let nextPages;
    const changedPageIds = [];
    if (pagesMode === 'merge') {
      nextPages = existing.map(p => ({ ...p }));
      let nextNum = nextPages.length + 1;
      for (const item of incoming) {
        const idx = item.id ? nextPages.findIndex(p => p.id === item.id) : -1;
        if (idx >= 0) {
          const prev = nextPages[idx];
          const resolvedRole = item.role || prev.role;
          nextPages[idx] = {
            ...prev,
            heading: item.heading || prev.heading,
            copy: resolvedRole === 'atmosphere' ? '' : (item.copy !== undefined && item.copy !== '' ? item.copy : prev.copy),
            ...(resolvedRole ? { role: resolvedRole } : {}),
            ...(item.caption ? { caption: item.caption } : {}),
            ...(item.template ? { template: item.template } : {}),
            ...(item.imagePrompt ? { imagePrompt: item.imagePrompt } : {}),
          };
          if (['heading', 'copy', 'role', 'caption', 'template', 'imagePrompt'].some(key => nextPages[idx][key] !== prev[key])) changedPageIds.push(prev.id);
        } else {
          let candidateId = item.id && !nextPages.some(p => p.id === item.id) ? item.id : `p${nextNum++}`;
          while (nextPages.some(p => p.id === candidateId)) candidateId = `p${nextNum++}`;
          nextPages.push({
            id: candidateId,
            heading: item.heading || item.caption || '配图页',
            copy: item.role === 'atmosphere' ? '' : (item.copy || item.heading || ''),
            ...(item.role ? { role: item.role } : {}),
            ...(item.caption ? { caption: item.caption } : {}),
            template: item.template || (item.role === 'atmosphere' ? 'atmosphere' : nextPages.length === 0 ? 'cover' : 'cards'),
            ...(item.imagePrompt ? { imagePrompt: item.imagePrompt } : {}),
          });
          changedPageIds.push(candidateId);
        }
      }
    } else {
      const usedPageIds = new Set();
      nextPages = incoming.map((item, i) => {
        let id = item.id || existing[i]?.id || `p${i + 1}`;
        if (usedPageIds.has(id)) {
          let number = i + 1;
          do { id = `p${number++}`; } while (usedPageIds.has(id) || incoming.some(page => page.id === id) || existing.some(page => page.id === id));
        }
        usedPageIds.add(id);
        changedPageIds.push(id);
        return {
          id,
          heading: item.heading || item.caption || '配图页',
          copy: item.role === 'atmosphere' ? '' : (item.copy || item.heading || ''),
          ...(item.role ? { role: item.role } : {}),
          ...(item.caption ? { caption: item.caption } : {}),
          template: item.template || (item.role === 'atmosphere' ? 'atmosphere' : i === 0 ? 'cover' : 'cards'),
          ...(item.imagePrompt ? { imagePrompt: item.imagePrompt } : {}),
        };
      });
    }
    const styleId = typeof parsed?.style === 'string' ? parsed.style.trim().slice(0, 60) : '';
    const summary = typeof parsed?.summary === 'string' && parsed.summary.trim()
      ? parsed.summary.trim().slice(0, 500)
          : `已整理 ${changedPageIds.length} 张图页的编排。`;
    return {
      action: 'pages',
      pages: nextPages,
      changedPageIds: [...new Set(changedPageIds)],
      pagesMode,
      ...(styleId ? { styleId } : {}),
      reply: summary,
      title: String(currentTitle || '').trim(),
      body: '',
      digest: '',
      topics: [],
      rawMarkdown: rest,
    };
  }

  const patchMatch = /^\[ACTION:PATCH\]\s*(?:\n|$)/i.exec(text);
  if (patchMatch) {
    const rest = text.slice(patchMatch[0].length).trim();
    const blockRe = /<<<\s*ORIGINAL\s*\n([\s\S]*?)\n===\s*\n([\s\S]*?)(?:\n)?>>>/g;
    const blocks = [];
    for (const m of rest.matchAll(blockRe)) {
      blocks.push({ orig: m[1], rep: m[2] });
    }
    const summaryText = rest.replace(blockRe, '').trim();
    const sourceBody = String(currentBody || '');
    if (!blocks.length || !sourceBody) {
      return {
        action: 'patch-conflict',
        reply: rest,
        title: currentTitle,
        body: '',
        digest: '',
        topics: [],
        rawMarkdown: rest,
        unmatchedCount: blocks.length || 1,
      };
    }
    const range = selectionRange && sourceBody.slice(selectionRange.start, selectionRange.end) === selectionRange.text
      ? selectionRange : null;
    const start = range?.start ?? 0;
    const end = range?.end ?? sourceBody.length;
    const scope = selectionRange && !range ? '' : sourceBody.slice(start, end);
    const replacements = [];
    let unmatchedCount = 0;
    for (const blk of blocks) {
      const exact = blk.orig && scope.includes(blk.orig);
      const original = exact ? blk.orig : blk.orig.trim();
      const index = original ? scope.indexOf(original) : -1;
      const last = index + original.length;
      if (index < 0 || scope.indexOf(original, index + 1) >= 0 || replacements.some(item => index < item.end && last > item.start)) {
        unmatchedCount++;
      } else {
        replacements.push({ start: index, end: last, text: exact ? blk.rep : blk.rep.trim() });
      }
    }
    if (unmatchedCount > 0) {
      return {
        action: 'patch-conflict',
        reply: rest,
        title: currentTitle,
        body: '',
        digest: '',
        topics: [],
        rawMarkdown: rest,
        unmatchedCount,
      };
    }
    let nextBody = sourceBody;
    for (const item of replacements.sort((a, b) => b.start - a.start)) {
      nextBody = nextBody.slice(0, start + item.start) + item.text + nextBody.slice(start + item.end);
    }
    return {
      action: 'patch',
      title: String(currentTitle || '').trim(),
      body: nextBody,
      digest: '',
      topics: [],
      reply: summaryText || `已按要求局部修改 ${blocks.length} 处内容。`,
      patchesApplied: blocks.length,
      rawMarkdown: nextBody,
    };
  }

  // Deterministic safe fallback: missing action tag never overwrites current draft.
  return { action: 'discuss', reply: text, title: '', body: '', digest: '', topics: [], rawMarkdown: text };
}

/** Every call owns a fresh standard Agent (or configured Subscription/API Provider); its exact inputs/outputs remain traceable. */
export function createAIService(ctx, { timeoutMs = 240000, searchNews = null, agentProviders = null } = {}) {
  function resolveSubProvider(providerKey, settings) {
    if (typeof providerKey !== 'string' || !providerKey.startsWith(SUB_PROVIDER_PREFIX)) return null;
    if (!agentProviders) fail('not-configured', 'Subscription Agent Providers service is unavailable.');
    const subId = providerKey.slice(SUB_PROVIDER_PREFIX.length);
    const list = normalizeProviderList(settings?.providers);
    const found = list.find(p => p.id === subId);
    if (!found) fail('not-configured', '所选智能体提供方不存在或已被删除，请在模型选择器中切换其他提供方。');
    if (!found.enabled) fail('not-configured', `智能体提供方「${found.name}」当前已停用，请在「设置 → 智能体提供方」中开启或切换其他模型。`);
    return found;
  }
  function resolveRoleRoute(settings, role = 'text', modelOverride = null) {
    const reviewCfg = role === 'review' ? settings?.review : null;
    const useReviewModel = !!(reviewCfg?.provider && reviewCfg?.model);
    if (useReviewModel) {
      const explicitEffort = reviewCfg.reasoningEffort && reviewCfg.reasoningEffort !== 'auto' ? reviewCfg.reasoningEffort : undefined;
      return {
        route: structuredClone(reviewCfg),
        explicitEffort,
        explicitAuto: reviewCfg.reasoningEffort === 'auto',
      };
    }
    if (modelOverride?.provider && modelOverride?.model) {
      const explicitEffort = modelOverride.reasoningEffort && modelOverride.reasoningEffort !== 'auto' ? modelOverride.reasoningEffort : undefined;
      return {
        route: structuredClone(modelOverride),
        explicitEffort,
        explicitAuto: modelOverride.reasoningEffort === 'auto',
      };
    }
    const textCfg = settings?.text;
    const route = structuredClone(
      textCfg?.provider && textCfg?.model ? textCfg : ctx.agentDefaultModel?.currentSelection?.()
    );
    const rawEffort = textCfg?.reasoningEffort && textCfg.reasoningEffort !== 'auto' ? textCfg.reasoningEffort : undefined;
    return { route, explicitEffort: rawEffort, explicitAuto: false };
  }

  return {
    async generate({ run, signal, onSession, onProgress }) {
      const sanitizedNote = run.snapshot.note
        ? {
            ...run.snapshot.note,
            pages: Array.isArray(run.snapshot.note.pages)
              ? run.snapshot.note.pages.map(({ svgArt: _svg, voiceover: _vo, ...rest }) => rest)
              : run.snapshot.note.pages,
          }
        : null;
      const inputSize = JSON.stringify({ input: run.input, note: sanitizedNote, account: run.snapshot.account ?? null }).length;
      if (inputSize > 60000) fail('writing-input-too-large', 'Writing inputs exceed 60,000 characters. Shorten the brief, instructions, reference materials or saved note before starting a new task; no model call was made.');
      const reviewConfigured = run.snapshot.settings.review;
      const hasIndependentReviewRoute = !!(reviewConfigured?.provider && reviewConfigured?.model);
      const reviewOnlyStage = run.stage === 'review' && hasIndependentReviewRoute;
      const configured = reviewOnlyStage ? reviewConfigured : run.snapshot.settings.text;
      const baseSelection = structuredClone(configured.provider && configured.model ? configured : ctx.agentDefaultModel?.currentSelection?.());
      if (!baseSelection?.provider || !baseSelection?.model) fail('not-configured', 'Select a DSH default text model or set a text provider and model in the studio.');
      const explicitEffort = configured.reasoningEffort && configured.reasoningEffort !== 'auto' ? configured.reasoningEffort : undefined;
      const selection = explicitEffort ? { ...baseSelection, reasoningEffort: explicitEffort } : baseSelection;
      const subProvider = resolveSubProvider(selection.provider, run.snapshot.settings);
      let modelInfo = null;
      if (!subProvider) {
        if (!ctx.agents || !ctx.sessionPersistence || !ctx.agentDefaultModel || !ctx.llm) fail('not-configured', 'DSH Agent, model selection and session persistence services are required for traceable AI generation.');
        modelInfo = await ctx.llm.resolveModelInfo(selection.provider, selection.model, signal);
      }
      signal?.throwIfAborted?.();
      const lengthBudget = requestedBodyLength(run);
      const staged = ['full', 'draft', 'revise', 'review'].includes(run.stage);
      const directRevise = run.stage === 'revise' && !!run.snapshot.note;
      const freeXhsMode = !isWeChatRun(run) && !directRevise && ['full', 'draft'].includes(run.stage) && run.input.creativeMode === 'free';
      const fastSingleCall = directRevise || freeXhsMode;
      const efforts = new Set((modelInfo?.reasoning?.efforts ?? []).map(effort => effort.id));
      if (!subProvider && explicitEffort) normalizeReasoningEffort(selection, modelInfo);
      const shortTaskReasoning = staged && !fastSingleCall && selection.reasoningEffort === undefined && efforts.has('off');
      const reviewEffort = efforts.has('low') ? 'low' : 'off';

      const reviewExplicitEffort = reviewConfigured?.reasoningEffort && reviewConfigured.reasoningEffort !== 'auto' ? reviewConfigured.reasoningEffort : undefined;
      let reviewSelection = selection;
      let reviewSubProvider = subProvider;
      let reviewModelInfo = modelInfo;
      if (hasIndependentReviewRoute && !reviewOnlyStage) {
        const samePair = reviewConfigured.provider === selection.provider && reviewConfigured.model === selection.model;
        if (!samePair) {
          reviewSelection = reviewExplicitEffort
            ? { provider: reviewConfigured.provider, model: reviewConfigured.model, reasoningEffort: reviewExplicitEffort }
            : { provider: reviewConfigured.provider, model: reviewConfigured.model };
          reviewSubProvider = resolveSubProvider(reviewSelection.provider, run.snapshot.settings);
          if (staged && !reviewSubProvider) {
            if (!ctx.agents || !ctx.sessionPersistence || !ctx.agentDefaultModel || !ctx.llm) fail('not-configured', 'DSH Agent, model selection and session persistence services are required for traceable AI generation.');
            reviewModelInfo = await ctx.llm.resolveModelInfo(reviewSelection.provider, reviewSelection.model, signal);
            if (reviewExplicitEffort) normalizeReasoningEffort(reviewSelection, reviewModelInfo);
          }
        } else if (reviewExplicitEffort) {
          reviewSelection = { ...selection, reasoningEffort: reviewExplicitEffort };
          if (!reviewSubProvider) normalizeReasoningEffort(reviewSelection, reviewModelInfo);
        }
      }
      const reviewEfforts = new Set((reviewModelInfo?.reasoning?.efforts ?? []).map(effort => effort.id));
      const reviewShortTaskReasoning = staged && !fastSingleCall && reviewSelection.reasoningEffort === undefined && reviewEfforts.has('off');
      const reviewStageEffort = reviewEfforts.has('low') ? 'low' : 'off';
      const strictVerbatimCopy = /【严禁改写用户原文】|零改写|锁死.*原文/i.test(run.input?.instruction || '');
      const writing = { version: WRITING_VERSION, state: run.stage === 'review' ? 'checking' : fastSingleCall ? 'drafting' : 'planning', steps: [], sessions: [], repairCount: 0, calls: 0, warnings: shortTaskReasoning ? [`本任务依据模型声明采用分步推理档位：策划、审稿与复查 ${reviewEffort}；正文、包装与返修 off。提供商与模型保持不变；每次请求的 12,000 输出 token 上限不代表整个任务的网络请求或计费上限。`] : [] };
      let maxModelCalls = 7;
      let corrected = false, candidate;
      const usedSessionIds = new Set();
      const save = async (patch = {}) => { await onProgress?.({ ...(staged ? { writing: structuredClone(writing) } : {}), ...patch }); };
      const rawCall = async (key, payload, attempt, sessionTag = '') => {
        signal?.throwIfAborted?.();
        if (writing.calls >= maxModelCalls) fail('model-call-limit', `The writing task reached its ${maxModelCalls}-call limit.`);
        const baseSessionId = sessionTag ? `creator-${run.id}-${key}-${sessionTag}-${attempt}` : `creator-${run.id}-${key}-${attempt}`;
        const sessionId = usedSessionIds.has(baseSessionId) ? `${baseSessionId}-c${writing.calls + 1}` : baseSessionId;
        usedSessionIds.add(sessionId);
        const isReviewStep = key === 'review' || key === 'recheck';
        const stepSelection = isReviewStep ? reviewSelection : selection;
        const stepSubProvider = isReviewStep ? reviewSubProvider : subProvider;
        const stepShortReasoning = isReviewStep ? reviewShortTaskReasoning : shortTaskReasoning;
        const stepReviewEffort = isReviewStep ? reviewStageEffort : reviewEffort;
        const callSelection = stepShortReasoning ? { ...stepSelection, reasoningEffort: ['draft', 'package', 'repair'].includes(key) ? 'off' : stepReviewEffort } : stepSelection;
        const step = { key, label: sessionTag ? `${key}-${sessionTag}` : key, status: 'running', attempt, sessionId, startedAt: new Date().toISOString() };
        writing.calls++;
        if (staged) { writing.steps.push(step); writing.sessions.push({ step: key, id: sessionId, provider: callSelection.provider, model: callSelection.model, ...(callSelection.reasoningEffort !== undefined ? { reasoningEffort: callSelection.reasoningEffort } : {}) }); }
        await onSession?.(sessionId, { provider: callSelection.provider, model: callSelection.model });
        await save({ progress: Math.min(90, fastSingleCall ? writing.calls * 42 : writing.calls * 12), message: `${key} · attempt ${attempt}` });
        signal?.throwIfAborted?.();
        const lifetime = new AbortController();
        const cancelLifetime = () => lifetime.abort(signal?.reason || new Error('任务已取消'));
        signal?.addEventListener?.('abort', cancelLifetime, { once: true });
        if (signal?.aborted) cancelLifetime();
        let handle, timer, timedOut = false;
        try {
          const wechat = isWeChatRun(run);
          const ruleKey = directRevise && key === 'draft' ? 'revise' : key === 'recheck' ? 'review' : key;
          const voiceDnaPrompt = formatVoiceDnaPrompt(run.snapshot?.account);
          const baseInst = wechat ? wechatInstructions : (freeXhsMode ? freeXhsInstructions : instructions);
          const stageRule = freeXhsMode && key === 'draft'
            ? freeXhsRule
            : (wechat && wechatRules[ruleKey]) || rules[ruleKey] || rules[run.stage];
          const wantsAiSvg = (run.input?.visualMode === 'ai-svg' || /svgArt|专属\s*SVG|手绘.*SVG/i.test(run.input?.instruction || ''))
            && ['draft', 'package', 'revise', 'design'].includes(ruleKey);
          const isArticleDeconstruct = /【文章深度拆解模式】/.test(run.input?.instruction || '');
          const platName = wechat ? 'wechat' : 'xiaohongshu';
          const svgRule = wantsAiSvg ? buildAiSvgPromptRule(platName) : '';
          const strictCopyRule = strictVerbatimCopy
            ? '\n【严禁改写用户原文 · 纯视觉编排锁死规则】\n- 用户已明确提供定稿原创文案！你必须 100% 忠实保留用户原本的标题与正文 body（绝不私自润色、替换用词、添加 AI 套话或改写观点，并保留所有 tingfeng-gzh 排版标记）。\n- 你的任务仅为：1）为每页挑选最契合内容的 visual template 与版式节奏；2）提炼或保持紧扣原句的画面展示 copy 与 imagePrompt；3）若启用路线 B，则在 page.svgArt 创作贴合本页语义的高定 SVG 构图。'
            : '';
          const deconstructRule = isArticleDeconstruct
            ? '\n【文章深度拆解 · 反干瘪高吸引力重构铁律】\n- payload.materials 中包含用户粘贴的完整源文章，这是唯一权威信息底座。\n- 【严禁干瘪缩水成流水账摘要！】不要像读书笔记那样平铺直叙概括“第一点、第二点”。请先揪出源文章中最反常识、最有冲击力、最能引起共鸣的核心洞见、真实数字和关键案例作为开篇钩子，再按目标平台的高完播/高留存叙事曲线彻底重构！\n- 源文章提到的方法论、分步流程、数字指标、对比结论与案例必须精准保留并直观可视化；严禁凭空捏造源文中没有的统计数字、品牌或亲测故事。'
            : '';
          const sysText = `${baseInst}\n${stageRule}${strictCopyRule}${deconstructRule}${svgRule}${voiceDnaPrompt ? `\n\n${voiceDnaPrompt}` : ''}`;
          const maxTokens = (wantsAiSvg || isArticleDeconstruct || (wechat && (lengthBudget?.target ?? 0) >= 4500))
            ? 16384
            : 12000;
          const effectiveTimeoutMs = (wantsAiSvg || isArticleDeconstruct || (wechat && (lengthBudget?.target ?? 0) >= 4500)) ? Math.max(timeoutMs, 360000) : timeoutMs;
          if (stepSubProvider) {
            timer = setTimeout(() => { timedOut = true; lifetime.abort(new Error('Text task timed out')); }, effectiveTimeoutMs);
            timer.unref?.();
            lifetime.signal.throwIfAborted();
            const raw = await agentProviders.generateText({
              provider: stepSubProvider,
              model: callSelection.model,
              sysText,
              userText: JSON.stringify(payload),
              maxTokens,
              reasoningEffort: callSelection.reasoningEffort,
              timeoutMs: effectiveTimeoutMs,
              signal: lifetime.signal,
            });
            if (timedOut) fail('model-timeout', 'The text model timed out. Retry explicitly.');
            signal?.throwIfAborted?.();
            return { raw, step, truncated: false };
          }
          handle = await ctx.agents.create({
            sessionId, signal: lifetime.signal, agentOptions: { ...callSelection, maxTokens },
            setup(agentCtx, agent) {
              agentCtx.tools.restrict({ allow: [] });
              agentCtx.tools.guard(() => 'Creator text tasks cannot execute tools.');
              agentCtx.systemPrompt.suppressRuntimeContext();
              agentCtx.systemPrompt.section({ name: 'creator-studio-text', order: 0, complete: true, interpolate: false, text: sysText });
              let admitted = false;
              agentCtx.on('agent/pre-step', async (_payload, next) => { if (admitted) return { kind: 'reject' }; admitted = true; return next(); });
              agent.model.select(callSelection);
            },
          });
          const abortAgent = () => handle.agent.cancel({ kind: 'user' });
          lifetime.signal.addEventListener('abort', abortAgent, { once: true });
          timer = setTimeout(() => { timedOut = true; lifetime.abort(new Error('Text task timed out')); }, effectiveTimeoutMs);
          timer.unref?.();
          try {
            lifetime.signal.throwIfAborted();
            handle.agent.followup({ id: randomUUID(), role: 'user', source: { kind: 'user' }, content: [{ type: 'text', text: JSON.stringify(payload) }] });
            await handle.agent.whenIdle();
            await ctx.sessionPersistence.flush();
            if (timedOut) fail('model-timeout', 'The text model timed out. The standard session retains any output; retry explicitly.');
            signal?.throwIfAborted?.();
            const events = handle.agent.session.snapshotEvents();
            const end = events.findLast(event => event.type === 'turn/end');
            const reason = end?.data.reason;
            // A token-limited response remains a failed attempt, even if its JSON
            // happens to parse. Only the shared correction budget may replace it.
            if (reason?.kind !== 'completed' && reason?.kind !== 'max-tokens') fail(reason?.error?.code ?? 'model-failed', reason?.error?.message ?? `Text task did not complete (${reason?.kind ?? 'no turn'}). Check its DSH session.`);
            const response = events.findLast(event => event.type === 'assistant/message');
            if (!response || response.data.interrupted && reason.kind !== 'max-tokens') fail(reason?.kind === 'max-tokens' ? 'max-tokens' : 'model-failed', `${key}: The model returned no complete response.`);
            const blocks = response.data.message.content;
            if (blocks.some(block => block.type === 'tool-call')) fail('model-tool-attempt', 'The text model attempted an unavailable tool instead of returning a candidate.');
            const raw = blocks.filter(block => block.type === 'text').map(block => block.text).join('');
            if (reason.kind === 'max-tokens' && !raw.trim()) fail('max-tokens', `${key}: The model reached its token limit without partial text; no automatic correction is available.`);
            return { raw, step, truncated: reason.kind === 'max-tokens' };
          } finally { lifetime.signal.removeEventListener('abort', abortAgent); }
        } catch (error) {
          step.status = 'failed';
          step.endedAt = new Date().toISOString();
          step.reason = timedOut
            ? 'timeout'
            : (signal?.aborted || error?.name === 'AbortError' || error?.code === 'cancelled'
                ? 'cancelled'
                : error?.code === 'max-tokens' ? 'max-tokens' : 'error');
          await save().catch(() => {});
          if (timedOut) fail('model-timeout', '模型生成超时，请重试或切换更快的模型。');
          throw error;
        } finally {
          clearTimeout(timer); signal?.removeEventListener?.('abort', cancelLifetime);
          if (handle) { await handle.dispose(); await ctx.sessionPersistence.flush(); }
        }
      };
      const call = async (key, schema, context, validator = value => value, preprocess = value => value, { sessionTag = '' } = {}) => {
        const payload = { stage: key, ...context, outputSchema: z.toJSONSchema(schema) };
        let correction;
        for (let attempt = 1; attempt <= 2; attempt++) {
          const { raw, step, truncated } = await rawCall(key, { ...payload, ...(correction ? { correction } : {}) }, attempt, sessionTag);
          let value;
          try {
            if (truncated) {
              writing.warnings.push(`max-tokens: ${key} attempt ${attempt} ended at the token limit. Partial text is logged but is not an accepted stage artifact.`);
              fail('max-tokens', `${key}: The model reached its token limit before completing this attempt.`);
            }
            value = validator(validate(schema, preprocess(parseJSON(raw)), 'invalid-model-output'));
          } catch (error) {
            step.status = 'failed';
            step.endedAt = new Date().toISOString();
            step.reason = (truncated || error?.code === 'max-tokens') ? 'max-tokens' : (signal?.aborted ? 'cancelled' : 'error');
            await save();
            if (!(error.code === 'invalid-model-output' || truncated && error.code === 'max-tokens') || corrected || attempt === 2) throw error;
            corrected = true;
            correction = {
              instruction: truncated ? 'The previous attempt ended at max-tokens and was not accepted. Return a new, shorter, complete object matching outputSchema. Output only schema JSON, without markdown or commentary. Use concise field values within the stage budgets and finish every required field and closing brace. Do not fabricate missing source evidence.' : 'Correct only JSON/schema or structural validation errors; do not fabricate missing source evidence.',
              error: String(error.message).slice(0, 4000), previousOutput: raw.slice(0, truncated ? 12000 : 50000),
            };
            continue;
          }
          step.status = 'completed'; step.endedAt = new Date().toISOString();
          await save();
          return value;
        }
      };
      const state = async value => { writing.state = value; await save(); };
      const legacyReview = report => ({ summary: report.editorial.summary || 'Model editorial review; factual claims need human verification.', issues: [...report.local.issues.filter(issue => issue.severity !== 'info').map(issue => issue.message), ...report.editorial.checks.filter(check => check.status !== 'pass').map(check => check.fix || check.criterion)].slice(0, 100) });
      const concreteRecs = requiresConcreteRecommendations(run);
      const currentDate = new Date().toISOString().slice(0, 10);
      const resume = staged ? (run.snapshot?.resume ?? null) : null;
      if (resume) {
        if (resume.liveSources?.length) writing.liveSources = structuredClone(resume.liveSources);
        if (resume.plan) {
          writing.plan = structuredClone(resume.plan);
          writing.recipeId = resume.recipeId || resume.plan.recipeId;
        }
        if (resume.bodySegment1) writing.bodySegment1 = structuredClone(resume.bodySegment1);
        if (resume.bodyDraft) writing.bodyDraft = structuredClone(resume.bodyDraft);
        if (resume.candidate) candidate = structuredClone(resume.candidate);
        const stepLabels = { draft: '正文写作', package: '逐页文案与设计', review: '独立编辑检查', repair: '定向返修', recheck: '返修复查' };
        writing.warnings.push(`已从上次任务的断点继续（跳过已完成步骤，直接从「${stepLabels[resume.resumeStep] || resume.resumeStep}」开始）。`);
      }
      let liveNewsDigest = '';
      const skipLiveSearchForResume = !!(resume && ['package', 'review', 'repair', 'recheck'].includes(resume.resumeStep));
      const searchesNews = ['full', 'draft', 'topics'].includes(run.stage)
        || (directRevise && (run.input.liveSearch === true || /(?:最新|时事|新闻|最近|实事|联网|核实|复职|离职|现状|近况)/u.test(run.input.instruction || '')));
      const wantsLiveNews = !skipLiveSearchForResume
        && typeof searchNews === 'function'
        && run.input.liveSearch !== false
        && searchesNews;
      const searchSeed = [run.input.brief, run.snapshot?.note?.title, directRevise ? run.input.instruction : ''].filter(Boolean).join('\n').trim();
      let newsSearch = skipLiveSearchForResume ? resume.newsSearch : undefined;
      if (wantsLiveNews && searchSeed.length >= 2) {
        try {
          if (staged) await save({ progress: 4, message: '实时联网检索最新公开报道…' });
          const live = await searchNews(searchSeed, { signal });
          if (live?.digest) {
            liveNewsDigest = live.digest;
            if (Array.isArray(live.sources) && live.sources.length) {
              writing.liveSources = live.sources.slice(0, 8);
            }
          }
          newsSearch = {
            status: liveNewsDigest ? 'found' : live?.status === 'failed' ? 'failed' : live?.status === 'skipped' ? 'skipped' : 'empty',
            count: liveNewsDigest ? (writing.liveSources?.length || 0) : 0,
          };
        } catch {
          signal?.throwIfAborted?.();
          newsSearch = { status: 'failed', count: 0 };
        }
      }
      if (!newsSearch && !skipLiveSearchForResume && searchesNews) newsSearch = { status: 'skipped', count: 0 };
      if (newsSearch) await save({ newsSearch });
      const effectiveMaterials = [liveNewsDigest, run.input.materials ?? ''].filter(Boolean).join('\n\n').slice(0, 20000);
      const effectiveRun = liveNewsDigest ? { ...run, input: { ...run.input, materials: effectiveMaterials } } : run;
      const liveMeta = { currentDate, ...(liveNewsDigest ? { liveNewsContext: liveNewsDigest } : {}) };
      try {
        if (!staged) {
          const payload = { ...JSON.parse(promptFor(effectiveRun)), ...liveMeta };
          return await call(run.stage, outputSchema(run.stage), payload, value => validateCandidate(run.stage, value, effectiveRun));
        }
        await save(candidate ? { result: candidate } : {});
        if (directRevise) {
          const source = run.snapshot.note;
          const pageIds = source.pages.length === run.input.pageCount ? source.pages.map(page => page.id) : Array.from({ length: run.input.pageCount }, (_, i) => `p${i + 1}`);
          writing.recipeId = writing.recipeId || (run.input.recipe && run.input.recipe !== 'auto' ? run.input.recipe : 'tutorial');
          if (!(resume?.resumeStep === 'repair' && candidate)) {
            const revised = await call('draft', directReviseSchemaFor(pageIds, run), {
              ...liveMeta,
              userInstruction: run.input.instruction ?? '',
              ...(lengthBudget ? { lengthBudget } : {}),
              ...(concreteRecs ? { requireConcreteRecommendations: true, recommendationPolicy: '用户明确要求实际工具/产品推荐：必须写出 3–5 款真实常见工具名称、具体使用场景、实操步骤与取舍边界，禁止使用“工具A/某AI工具/常用软件”等空泛套话。' } : {}),
              pageCount: run.input.pageCount,
              pageIds,
              currentNote: {
                title: source.title, titles: source.titles ?? [], idea: source.idea, body: source.body, topics: source.topics ?? [],
                pages: source.pages.map(({ id, heading, copy, imagePrompt, template, svgArt, narration, durationSec, cameraMove }) => ({
                  id, heading, copy, imagePrompt,
                  ...(template ? { template } : {}),
                  ...(svgArt ? { svgArt } : {}),
                  ...(narration ? { narration } : {}),
                  ...(durationSec != null ? { durationSec } : {}),
                  ...(cameraMove ? { cameraMove } : {}),
                })),
                design: source.design ?? null,
              },
              account: run.snapshot.account ?? null,
              materials: effectiveMaterials,
              visualContract: visualBrief(source),
            }, value => {
              if (value.pages.length !== pageIds.length || value.pages.some((page, i) => page.id !== pageIds[i])) fail('invalid-model-output', 'Revision must preserve required page IDs and order.');
              const withDesign = { ...value, ...(value.design ? {} : source.design ? { design: structuredClone(source.design) } : {}) };
              const validated = validateCandidate('revise', withDesign, effectiveRun);
              return {
                ...validated,
                pages: validated.pages.map((p, i) => {
                  const orig = source.pages[i];
                  if (!orig) return p;
                  return {
                    ...p,
                    ...(p.narration === undefined && orig.narration ? { narration: orig.narration } : {}),
                    ...(orig.durationSec != null ? { durationSec: orig.durationSec } : {}),
                    ...(orig.cameraMove ? { cameraMove: orig.cameraMove } : {}),
                  };
                }),
              };
            });
            candidate = revised;
          }
          writing.report = evaluateDraft(candidate, { run: effectiveRun, repairCount: 0 });
          const directBlocking = writing.report.local.issues.some(issue => issue.severity === 'block');
          if (!directBlocking) {
            writing.report.editorial.summary = '已按你的指令直接改稿，并通过本地字数、结构与实操校验（仅消耗 1 次模型调用）；如需六维 AI 审稿，可点击「AI 审稿」。';
            candidate.review = legacyReview(writing.report);
            await save({ result: candidate });
          } else {
            writing.revision = { before: revisionText(candidate), beforeReport: structuredClone(writing.report), applied: false };
            writing.repairCount = 1;
            await state('repairing');
            const repaired = await call('repair', repairSchemaFor(candidate, writing.report.local.issues, run), {
              ...liveMeta,
              userInstruction: run.input.instruction ?? '',
              ...(lengthBudget ? { lengthBudget } : {}),
              ...(concreteRecs ? { requireConcreteRecommendations: true } : {}),
              candidate,
              findings: { local: writing.report.local.issues, editorial: [] },
              materials: effectiveMaterials,
            }, patch => {
              if (Object.keys(patch).length === 0) fail('invalid-model-output', 'Return the fields needed to address the saved findings.');
              const next = { ...candidate, ...patch, pages: structuredClone(candidate.pages) };
              const ids = new Set();
              for (const pagePatch of patch.pages ?? []) {
                const index = next.pages.findIndex(page => page.id === pagePatch.id);
                if (index < 0 || ids.has(pagePatch.id)) fail('invalid-model-output', 'A targeted repair must use unique existing page IDs.');
                ids.add(pagePatch.id);
                const safePagePatch = { ...pagePatch };
                if (safePagePatch.imagePrompt !== undefined && !writing.report.local.issues.some(issue => issue.field === `pages.${index}.imagePrompt`)) {
                  delete safePagePatch.imagePrompt;
                }
                next.pages[index] = { ...next.pages[index], ...safePagePatch };
              }
              for (const issue of writing.report.local.issues.filter(issue => issue.severity === 'block')) {
                const match = /^pages\.(\d+)\.(heading|copy|imagePrompt)$/.exec(issue.field);
                if (match && !patch.pages?.some(page => page.id === candidate.pages[Number(match[1])]?.id && page[match[2]] !== undefined)) fail('invalid-model-output', `Repair must return ${issue.field} to address its blocking finding; respect its outputSchema limit.`);
              }
              const validated = validateCandidate('revise', {
                ...next,
                pages: next.pages.map(({ durationSec: _d, cameraMove: _c, ...rest }) => rest),
              }, effectiveRun);
              return {
                ...validated,
                pages: validated.pages.map((p, i) => ({
                  ...p,
                  ...(next.pages[i]?.durationSec != null ? { durationSec: next.pages[i].durationSec } : {}),
                  ...(next.pages[i]?.cameraMove ? { cameraMove: next.pages[i].cameraMove } : {}),
                })),
              };
            }, normalizeRepairPatch);
            candidate = repaired;
            writing.revision.applied = true;
            writing.revision.after = revisionText(candidate);
            writing.revision.afterHash = contentHash(candidate);
            writing.report = evaluateDraft(candidate, { run: effectiveRun, repairCount: 1 });
            writing.report.editorial.summary = '已按你的指令完成直改与定向补齐，并通过本地校验；如需六维 AI 审稿，可点击「AI 审稿」。';
            candidate.review = legacyReview(writing.report);
            await save({ result: candidate });
          }
          const blocked = writing.report.local.issues.some(issue => issue.severity === 'block');
          writing.state = blocked ? 'blocked' : 'finished';
          await save();
          if (blocked) fail('writing-quality-blocked', 'Local writing checks still block this candidate. The candidate and diagnostics are saved; inspect them and start a new task.');
          const finalValidated = validateCandidate('revise', {
            ...candidate,
            pages: candidate.pages.map(({ durationSec: _d, cameraMove: _c, ...rest }) => rest),
          }, effectiveRun);
          return {
            ...finalValidated,
            pages: finalValidated.pages.map((p, i) => ({
              ...p,
              ...(candidate.pages[i]?.durationSec != null ? { durationSec: candidate.pages[i].durationSec } : {}),
              ...(candidate.pages[i]?.cameraMove ? { cameraMove: candidate.pages[i].cameraMove } : {}),
            })),
          };
        }
        if (freeXhsMode) {
          const source = run.snapshot.note;
          const pageIds = Array.from({ length: run.input.pageCount }, (_, i) => `p${i + 1}`);
          const freeSchema = run.stage === 'full'
            ? directReviseSchemaFor(pageIds, run).extend({ design: modelDesignSchema })
            : directReviseSchemaFor(pageIds, run);
          if (!(resume?.resumeStep === 'repair' && candidate)) {
            const drafted = await call('draft', freeSchema, {
              ...liveMeta,
              originalBrief: run.input.brief ?? '',
              ...(source?.title ? { requestedTitle: source.title } : {}),
              userInstruction: run.input.instruction ?? '',
              ...(lengthBudget ? { lengthBudget } : {}),
              ...(concreteRecs ? { requireConcreteRecommendations: true, recommendationPolicy: '用户明确要求实际工具/产品推荐：请写出真实常见工具名称、具体使用场景与实操用法，禁止用“工具A/某软件”代称。' } : {}),
              pageCount: run.input.pageCount,
              pageIds,
              account: run.snapshot.account ?? null,
              materials: effectiveMaterials,
              visualStyle: run.snapshot.account?.visualStyle ?? '',
              visualMode: run.input?.visualMode || 'studio',
              previousDesign: source?.design ?? null,
              visualContract: visualBrief(source),
            }, value => {
              if (value.pages.length !== pageIds.length || value.pages.some((page, i) => page.id !== pageIds[i])) fail('invalid-model-output', 'Free draft must preserve required page IDs and order.');
              const ensured = applyVisualContract({
                ...value,
                ...(value.design ? {} : { design: structuredClone(source?.design || defaultVisualDesign()) }),
              }, source);
              return ensured;
            });
            candidate = drafted;
          }
          writing.report = evaluateDraft(candidate, { run: effectiveRun, repairCount: 0 });
          const freeBlocking = writing.report.local.issues.some(issue => issue.severity === 'block');
          const magnetismPolishNeeded = !strictVerbatimCopy && (
            writing.report.local.issues.some(issue => issue.id === 'opening-hook-weak')
            || scanContentMagnetism(candidate, { platform: 'xiaohongshu' }).aiFlavorHits.length >= 2
          );
          const needsFreePolish = freeBlocking || magnetismPolishNeeded;
          if (!needsFreePolish) {
            writing.report.editorial.summary = '「自由网感模式」1 步直出，紧扣原选题与标题并通过底线与活人感校验（仅消耗 1 次模型调用）；如需六维 AI 审稿，可随时点击「AI 审稿」。';
            candidate.review = legacyReview(writing.report);
            await save({ result: candidate });
          } else {
            writing.revision = { before: revisionText(candidate), beforeReport: structuredClone(writing.report), applied: false };
            writing.repairCount = 1;
            await state('repairing');
            let repaired;
            try {
              repaired = await call('repair', repairSchemaFor(candidate, writing.report.local.issues, run), {
                ...liveMeta,
                originalBrief: run.input.brief ?? '',
                ...(source?.title ? { requestedTitle: source.title } : {}),
                userInstruction: run.input.instruction ?? '',
                ...(lengthBudget ? { lengthBudget } : {}),
                candidate,
                findings: { local: writing.report.local.issues, editorial: [] },
                materials: effectiveMaterials,
              }, patch => {
                if (Object.keys(patch).length === 0) fail('invalid-model-output', 'Return the fields needed to address the saved findings.');
                const next = { ...candidate, ...patch, pages: structuredClone(candidate.pages) };
                const ids = new Set();
                for (const pagePatch of patch.pages ?? []) {
                  const index = next.pages.findIndex(page => page.id === pagePatch.id);
                  if (index < 0 || ids.has(pagePatch.id)) fail('invalid-model-output', 'A targeted repair must use unique existing page IDs.');
                  ids.add(pagePatch.id);
                  const safePagePatch = { ...pagePatch };
                  if (safePagePatch.imagePrompt !== undefined && !writing.report.local.issues.some(issue => issue.field === `pages.${index}.imagePrompt`)) {
                    delete safePagePatch.imagePrompt;
                  }
                  next.pages[index] = { ...next.pages[index], ...safePagePatch };
                }
                for (const issue of writing.report.local.issues.filter(issue => issue.severity === 'block')) {
                  const match = /^pages\.(\d+)\.(heading|copy|imagePrompt)$/.exec(issue.field);
                  if (match && !patch.pages?.some(page => page.id === candidate.pages[Number(match[1])]?.id && page[match[2]] !== undefined)) fail('invalid-model-output', `Repair must return ${issue.field} to address its blocking finding; respect its outputSchema limit.`);
                }
                return applyVisualContract(next, source);
              }, normalizeRepairPatch);
            } catch (repairErr) {
              if (freeBlocking || signal.aborted || !['invalid-model-output', 'max-tokens'].includes(repairErr?.code)) throw repairErr;
              writing.warnings.push(`内容吸引力自检精修未完成（${repairErr.code}），已保留通过本地底线校验的候选稿。`);
              candidate.review = legacyReview(writing.report);
              await save({ result: candidate });
            }
            if (repaired) {
              candidate = repaired;
              writing.revision.applied = true;
              writing.revision.after = revisionText(candidate);
              writing.revision.afterHash = contentHash(candidate);
              writing.report = evaluateDraft(candidate, { run: effectiveRun, repairCount: 1 });
              writing.report.editorial.summary = '「自由网感模式」已完成直出与去 AI 味/钩子精修，紧扣原选题；如需六维 AI 审稿，可点击「AI 审稿」。';
              candidate.review = legacyReview(writing.report);
              await save({ result: candidate });
            }
          }
          const blocked = writing.report.local.issues.some(issue => issue.severity === 'block');
          writing.state = blocked ? 'blocked' : 'finished';
          await save();
          if (blocked) fail('writing-quality-blocked', 'Local writing checks still block this candidate. The candidate and diagnostics are saved; inspect them and start a new task.');
          return validateCandidate(run.stage, candidate, effectiveRun);
        }
        if (run.stage !== 'review') {
          let plan = writing.plan ? structuredClone(writing.plan) : null;
          if (!plan) {
            plan = await call('plan', planSchemaFor(run), { ...liveMeta, recipe: run.input.recipe ?? 'auto', recipes: recipeList(), pageCount: run.input.pageCount, brief: run.input.brief ?? '', instruction: run.input.instruction ?? '', ...(lengthBudget ? { lengthBudget } : {}), ...(concreteRecs ? { requireConcreteRecommendations: true } : {}), materials: effectiveMaterials, note: noteText(run.snapshot.note), account: run.snapshot.account ?? null }, value => {
              const checked = validatePlan(value, effectiveRun);
              if (run.input.recipe && run.input.recipe !== 'auto' && checked.recipeId !== run.input.recipe) fail('invalid-model-output', 'The plan must use the explicitly selected recipe.');
              return checked;
            }, normalizePlanInput);
            writing.plan = plan; writing.recipeId = plan.recipeId;
          }
          let body = writing.bodyDraft ? structuredClone(writing.bodyDraft) : null;
          if (!body && !candidate) {
            await state('drafting');
            const voicePolicy = isWeChatRun(run)
              ? '像真实一线公众号主笔一样自然行文、说人话、讲故事和利益算盘：紧扣最新实时公开报道（liveNewsContext）中的真实事件与时间线展开；严禁凭空编造未提供的财报数字或假“我亲测”经历，但也绝对禁止满篇塞入“（具体以公司公告为准）”“（此为假设情境）”等法务免责括号；更严禁端着架子在每段末尾停下来憋装酷短句格言和反人性“画三栏/七项清单”作业。'
              : '账号口吻只描述风格，不是经历或结果的证据。亲历陈述必须在plan.sources有逐字出处；没有出处就用方法说明、观察视角或明确假设，不能造假“我亲测”。写出真实活人感、克制锐度与呼吸节奏，拒绝AI官话和空洞排比；可以正常列举常见公开工具/产品名称及其常规功能与适用场景。';
            const useSegmentedLongForm = isWeChatRun(run) && (lengthBudget?.target ?? 0) >= 5500 && plan.sections.length >= 4;
            if (useSegmentedLongForm) {
              maxModelCalls = 10;
              const mid = Math.ceil(plan.sections.length / 2);
              const firstSections = plan.sections.slice(0, mid);
              const secondSections = plan.sections.slice(mid);
              const firstIds = firstSections.map(s => s.id);
              const { firstSchema, secondSchema, perSection } = segmentedBodySchemasFor(plan, run, firstSections, secondSections);
              const hasSeg1Checkpoint = !!(writing.bodySegment1
                && Array.isArray(writing.bodySegment1.blocks)
                && writing.bodySegment1.blocks.length === firstIds.length
                && writing.bodySegment1.blocks.every((b, idx) => b.sectionId === firstIds[idx]));
              let seg1;
              if (hasSeg1Checkpoint) {
                seg1 = structuredClone(writing.bodySegment1);
                writing.warnings.push('已复用上次保存的长文上半篇检查点，直接从第 2/2 段继续写作。');
                await save({ progress: 48, message: '已恢复第 1/2 段检查点，直接续写第 2/2 段…' });
              } else {
                seg1 = await call('draft', firstSchema, {
                  ...liveMeta,
                  originalBrief: run.input.brief ?? '',
                  ...(run.snapshot?.note?.title ? { requestedTitle: run.snapshot.note.title } : {}),
                  segment: `第 1/2 段（上半篇）：请写出完整标题、备选标题、转发摘要、前 150 字黄金钩子开篇，以及前 ${firstSections.length} 章（每章扎实写到约 ${perSection} 字，严禁提前总结或收尾）。`,
                  plan: { ...plan, sections: firstSections },
                  upcomingSections: secondSections.map(s => ({ id: s.id, heading: s.heading, keyPoint: s.keyPoint })),
                  recipe: getRecipe(plan.recipeId),
                  voice: run.snapshot.account?.voice ?? '',
                  voicePolicy,
                  instruction: run.input.instruction ?? '',
                  ...(lengthBudget ? { lengthBudget } : {}),
                  ...(run.snapshot.note ? { note: noteText(run.snapshot.note) } : {}),
                }, value => {
                  if (value.blocks.length !== firstIds.length || value.blocks.some((b, idx) => b.sectionId !== firstIds[idx])) fail('invalid-model-output', 'Segment 1 blocks must match first-half section IDs in exact order.');
                  return value;
                }, undefined, { sessionTag: 'seg1' });
                writing.bodySegment1 = structuredClone(seg1);
                await save({ progress: 48, message: '长文第 1/2 段已完成并保存检查点，继续生成第 2/2 段…' });
              }
              const priorSummary = seg1.blocks.map(b => `${b.sectionId}: ${String(b.text || '').slice(0, 140)} ... ${String(b.text || '').slice(-180)}`).join('\n\n');
              const seg2 = await call('draft', secondSchema, {
                ...liveMeta,
                originalBrief: run.input.brief ?? '',
                segment: `第 2/2 段（下半篇接力）：请无缝承接上半篇的语感、立场与行文节奏，写出剩余 ${secondSections.length} 章（每章约 ${perSection} 字，保持同等密度与活人感，切忌草草收尾），并给出克制有余味的结尾（closing）。`,
                articleTitle: seg1.title,
                openingExcerpt: String(seg1.opening || '').slice(0, 400),
                previousChaptersDigest: priorSummary,
                plan: { ...plan, sections: secondSections },
                recipe: getRecipe(plan.recipeId),
                voice: run.snapshot.account?.voice ?? '',
                voicePolicy,
                instruction: run.input.instruction ?? '',
                ...(lengthBudget ? { lengthBudget } : {}),
              }, value => {
                const ids = secondSections.map(s => s.id);
                if (value.blocks.length !== ids.length || value.blocks.some((b, idx) => b.sectionId !== ids[idx])) fail('invalid-model-output', 'Segment 2 blocks must match second-half section IDs in exact order.');
                return value;
              }, undefined, { sessionTag: 'seg2' });
              body = validateBodyDraft({
                title: seg1.title,
                titles: seg1.titles,
                ...(seg1.digest ? { digest: seg1.digest } : {}),
                opening: seg1.opening,
                blocks: [...seg1.blocks, ...seg2.blocks],
                closing: seg2.closing,
                topics: seg1.topics,
              }, plan);
              writing.bodyDraft = body;
              delete writing.bodySegment1;
              await save({ progress: 65, message: '长文两段正文已合并完成，准备进入图文包装…' });
            } else {
              body = await call('draft', bodySchemaFor(plan, run), { ...liveMeta, originalBrief: run.input.brief ?? '', ...(run.snapshot?.note?.title ? { requestedTitle: run.snapshot.note.title } : {}), plan, recipe: getRecipe(plan.recipeId), voice: run.snapshot.account?.voice ?? '', voicePolicy, instruction: run.input.instruction ?? '', ...(lengthBudget ? { lengthBudget } : {}), ...(run.snapshot.note ? { note: noteText(run.snapshot.note) } : {}) }, value => validateBodyDraft(value, plan));
              writing.bodyDraft = body;
            }
          }
          if (!candidate) {
            await state('packaging');
            const source = run.snapshot.note;
            const pageIds = run.stage === 'revise' && source?.pages.length === run.input.pageCount ? source.pages.map(page => page.id) : Array.from({ length: run.input.pageCount }, (_, i) => `p${i + 1}`);
            const pack = await call('package', packageSchemaFor(pageIds, run), { pageCount: run.input.pageCount, pageIds, originalBrief: run.input.brief ?? '', title: body.title, body: assembleBody(body), plan, instruction: run.input.instruction ?? '', visualMode: run.input?.visualMode || 'studio', visualStyle: run.snapshot.account?.visualStyle ?? '', previousDesign: source?.design ?? null, visualContract: visualBrief(source) }, value => {
              if (value.pages.length !== pageIds.length || value.pages.some((page, i) => page.id !== pageIds[i])) fail('invalid-model-output', 'Package must preserve the required page IDs and order.');
              return applyVisualContract(value, source);
            });
            candidate = { title: body.title, titles: body.titles, ...(body.digest ? { digest: body.digest } : {}), body: assembleBody(body), topics: body.topics, ...pack };
            if (isWeChatRun(run) && candidate.body && candidate.pages?.length > 1) {
              candidate.body = autoPlaceWeChatFigures(candidate.body, candidate.pages);
            }
            writing.report = evaluateDraft(candidate, { run: effectiveRun, plan, repairCount: 0 });
            await save({ result: candidate });
          }
        } else {
          writing.recipeId = run.input.recipe && run.input.recipe !== 'auto' ? run.input.recipe : 'tutorial';
          candidate = structuredClone(run.snapshot.note);
          // Saved notes can be longer and carry assets; review checks them without rewriting.
          writing.report = evaluateDraft(candidate, { run: effectiveRun, repairCount: 0 });
          await save();
        }
        const reviewContext = () => ({ ...liveMeta, originalBrief: run.input.brief ?? '', ...(run.snapshot?.note?.title ? { requestedTitle: run.snapshot.note.title } : {}), recipe: getRecipe(writing.recipeId || 'tutorial'), ...(run.input.instruction ? { instruction: run.input.instruction } : {}), ...(lengthBudget ? { lengthBudget } : {}), candidate: { title: candidate.title, titles: candidate.titles ?? [], body: candidate.body, topics: candidate.topics, pages: candidate.pages.map(({ heading, copy }) => ({ heading, copy })) }, sourceQuotes: writing.plan?.sources ?? [], materials: effectiveMaterials });
        if (resume?.resumeStep === 'recheck' && candidate && resume.revision?.applied) {
          writing.revision = structuredClone(resume.revision);
          writing.repairCount = 1;
          await state('checking');
          const critique = await call('recheck', critiqueSchema, reviewContext());
          writing.report = evaluateDraft(candidate, { run: effectiveRun, plan: writing.plan, critique, repairCount: 1 });
          candidate.review = legacyReview(writing.report);
          await save({ result: candidate });
        } else {
          let critique;
          if (resume?.resumeStep === 'repair' && candidate) {
            const priorEditorial = resume.report?.editorial?.checks?.length === 6 ? resume.report.editorial : undefined;
            writing.report = evaluateDraft(candidate, { run: effectiveRun, plan: writing.plan, critique: priorEditorial, repairCount: 0 });
            candidate.review = legacyReview(writing.report);
            await save({ result: candidate });
          } else {
            await state('checking');
            critique = await call('review', critiqueSchema, reviewContext());
            writing.report = evaluateDraft(candidate, { run: effectiveRun, plan: writing.plan, critique, repairCount: 0 });
            if (run.stage !== 'review') candidate.review = legacyReview(writing.report);
            await save({ result: run.stage === 'review' ? { review: legacyReview(writing.report) } : candidate });
          }
          const needsRepair = run.stage !== 'review' && (writing.report.decision === 'revise' || (resume?.resumeStep === 'repair' && writing.report.local.issues.some(issue => issue.severity === 'block')));
          if (needsRepair) {
            const beforeBlocked = writing.report.local.issues.some(issue => issue.severity === 'block');
            writing.revision = {
              before: revisionText(candidate),
              beforeReport: structuredClone(writing.report), applied: false,
            };
            writing.repairCount = 1;
            // Commit the exact initial text and findings before repair or its format correction.
            await state('repairing');
            let repaired;
            try {
              repaired = await call('repair', repairSchemaFor(candidate, writing.report.local.issues, run), { ...liveMeta, originalBrief: run.input.brief ?? '', ...(run.snapshot?.note?.title ? { requestedTitle: run.snapshot.note.title } : {}), candidate, plan: writing.plan, recipe: getRecipe(writing.recipeId || 'tutorial'), findings: { local: writing.report.local.issues, editorial: writing.report.editorial.checks.filter(check => check.status !== 'pass') }, instruction: run.input.instruction ?? '', ...(lengthBudget ? { lengthBudget } : {}), materials: effectiveMaterials }, patch => {
                if (Object.keys(patch).length === 0) fail('invalid-model-output', 'Return the fields needed to address the saved findings.');
                const next = { ...candidate, ...patch, pages: structuredClone(candidate.pages) };
                const ids = new Set();
                for (const pagePatch of patch.pages ?? []) {
                  const index = next.pages.findIndex(page => page.id === pagePatch.id);
                  if (index < 0 || ids.has(pagePatch.id)) fail('invalid-model-output', 'A targeted repair must use unique existing page IDs.');
                  ids.add(pagePatch.id);
                  const safePagePatch = { ...pagePatch };
                  if (safePagePatch.imagePrompt !== undefined && !writing.report.local.issues.some(issue => issue.field === `pages.${index}.imagePrompt`)) {
                    // Fast models often echo imagePrompt alongside heading/copy repairs; preserve original direction instead of aborting.
                    delete safePagePatch.imagePrompt;
                  }
                  next.pages[index] = { ...next.pages[index], ...safePagePatch };
                }
                for (const issue of writing.report.local.issues.filter(issue => issue.severity === 'block')) {
                  const match = /^pages\.(\d+)\.(heading|copy|imagePrompt)$/.exec(issue.field);
                  if (match && !patch.pages?.some(page => page.id === candidate.pages[Number(match[1])]?.id && page[match[2]] !== undefined)) fail('invalid-model-output', `Repair must return ${issue.field} to address its blocking finding; respect its outputSchema limit.`);
                }
                return validateCandidate(run.stage, next, effectiveRun);
              }, normalizeRepairPatch);
            } catch (repairErr) {
              if (beforeBlocked || signal?.aborted || !['invalid-model-output', 'max-tokens'].includes(repairErr?.code)) throw repairErr;
              // Candidate already passed 100% of deterministic local rules; preserve it instead of discarding a valid essay on an optional editorial polish quirk.
              writing.warnings.push(`自动编辑润色阶段未通过结构校验（${repairErr.code}），已保留通过本地校验的原候选稿，可查看审稿意见后直接采纳或手动微调。`);
              await save();
            }
            if (repaired) {
              candidate = repaired;
              if (isWeChatRun(run) && candidate.body && candidate.pages?.length > 1) {
                candidate.body = autoPlaceWeChatFigures(candidate.body, candidate.pages);
              }
              writing.revision.applied = true;
              writing.revision.after = revisionText(candidate);
              writing.revision.afterHash = contentHash(candidate);
              writing.report = evaluateDraft(candidate, { run: effectiveRun, plan: writing.plan, repairCount: 1 });
              await save({ result: candidate });
              await state('checking');
              critique = await call('recheck', critiqueSchema, reviewContext());
              writing.report = evaluateDraft(candidate, { run: effectiveRun, plan: writing.plan, critique, repairCount: 1 });
              candidate.review = legacyReview(writing.report);
              await save({ result: candidate });
            }
          }
        }
        const blocked = writing.report.local.issues.some(issue => issue.severity === 'block');
        writing.state = blocked ? 'blocked' : 'finished';
        await save();
        if (blocked) fail('writing-quality-blocked', 'Local writing checks still block this candidate. The candidate and diagnostics are saved; inspect them and start a new task.');
        if (run.stage === 'review') return { review: legacyReview(writing.report) };
        return validateCandidate(run.stage, candidate, effectiveRun);
      } catch (error) {
        if (staged) {
          writing.state = 'blocked';
          for (const step of writing.steps) if (step.status === 'running') { step.status = 'failed'; step.endedAt = new Date().toISOString(); }
          writing.warnings.push(`${error.code ?? 'task-failed'}: ${String(error.message ?? error).slice(0, 3500)}`);
          await save();
        }
        throw error;
      }
    },

    /** Shared single-turn isolated DSH Agent (or Subscription/API Provider) helper supporting optional multimodal image blocks. */
    async _runUtility({ tag, sysText, schema, payload, images = [], settings, modelOverride, role = 'text', signal, maxTokens = 4096 }) {
      const { route: selection } = resolveRoleRoute(settings, role, modelOverride);
      if (!selection?.provider || !selection?.model) {
        fail('not-configured', 'Select a DSH default model or specify a model in Settings.');
      }
      const subProvider = resolveSubProvider(selection.provider, settings);
      if (!subProvider) {
        if (!ctx.agents || !ctx.sessionPersistence || !ctx.agentDefaultModel || !ctx.llm) {
          fail('not-configured', 'DSH Agent and model services are required for AI analysis.');
        }
        await ctx.llm.resolveModelInfo(selection.provider, selection.model, signal);
      }
      signal?.throwIfAborted?.();

      const invokeOnce = async (attempt, extraPayload = {}) => {
        const sessionId = `creator-util-${tag}-${randomUUID().slice(0, 8)}-${attempt}`;
        const lifetime = new AbortController();
        const onAbort = () => lifetime.abort(signal?.reason || new Error('任务已取消'));
        signal?.addEventListener?.('abort', onAbort, { once: true });
        if (signal?.aborted) onAbort();
        let handle, timer, timedOut = false;
        try {
          if (subProvider) {
            const utilTimeoutMs = Math.min(timeoutMs, 90000);
            timer = setTimeout(() => { timedOut = true; lifetime.abort(new Error('Utility model call timed out')); }, utilTimeoutMs);
            timer.unref?.();
            const raw = await agentProviders.generateText({
              provider: subProvider,
              model: selection.model,
              sysText,
              userText: JSON.stringify({ ...payload, ...extraPayload, outputSchema: z.toJSONSchema(schema) }),
              images,
              maxTokens,
              timeoutMs: utilTimeoutMs,
              signal: lifetime.signal,
            });
            if (timedOut) fail('model-timeout', 'AI utility call timed out.');
            signal?.throwIfAborted?.();
            return { raw, selection };
          }
          handle = await ctx.agents.create({
            sessionId, signal: lifetime.signal, agentOptions: { ...selection, maxTokens },
            setup(agentCtx, agent) {
              agentCtx.tools.restrict({ allow: [] });
              agentCtx.tools.guard(() => 'Creator utility tasks cannot execute tools.');
              agentCtx.systemPrompt.suppressRuntimeContext();
              agentCtx.systemPrompt.section({ name: `creator-util-${tag}`, order: 0, complete: true, interpolate: false, text: sysText });
              let admitted = false;
              agentCtx.on('agent/pre-step', async (_p, next) => { if (admitted) return { kind: 'reject' }; admitted = true; return next(); });
              agent.model.select(selection);
            },
          });
          const abortAgent = () => handle.agent.cancel({ kind: 'user' });
          lifetime.signal.addEventListener('abort', abortAgent, { once: true });
          timer = setTimeout(() => { timedOut = true; lifetime.abort(new Error('Utility model call timed out')); }, Math.min(timeoutMs, 90000));
          timer.unref?.();
          try {
            const content = [
              ...images.map(img => ({ type: 'image', data: img.data, mediaType: img.mediaType || 'image/png' })),
              { type: 'text', text: JSON.stringify({ ...payload, ...extraPayload, outputSchema: z.toJSONSchema(schema) }) },
            ];
            handle.agent.followup({ id: randomUUID(), role: 'user', source: { kind: 'user' }, content });
            await handle.agent.whenIdle();
            await ctx.sessionPersistence.flush();
            if (timedOut) fail('model-timeout', 'AI utility call timed out.');
            signal?.throwIfAborted?.();
            const events = handle.agent.session.snapshotEvents();
            const end = events.findLast(e => e.type === 'turn/end');
            const reason = end?.data?.reason;
            if (reason?.kind !== 'completed') {
              const msg = reason?.error?.message || `AI task did not complete (${reason?.kind ?? 'no turn'})`;
              if (images.length && /image|vision|multimodal|media|content_part|unsupported|unknown variant/i.test(msg)) {
                fail('vision-model-unsupported', `当前模型（${selection.provider} / ${selection.model}）不支持图片输入，请在弹窗顶部切换支持视觉的模型（如 Gemini / GPT-4o / Claude / Qwen-VL）。原始信息：${msg.slice(0, 160)}`);
              }
              fail(reason?.error?.code ?? 'model-failed', msg);
            }
            const response = events.findLast(e => e.type === 'assistant/message');
            const blocks = response?.data?.message?.content ?? [];
            const raw = blocks.filter(b => b.type === 'text').map(b => b.text).join('');
            if (!raw.trim()) fail('invalid-model-output', 'Model returned an empty response.');
            return { raw, selection };
          } finally { lifetime.signal.removeEventListener('abort', abortAgent); }
        } catch (error) {
          if (timedOut) fail('model-timeout', '辅助模型请求超时，请稍后重试。');
          throw error;
        } finally {
          clearTimeout(timer);
          signal?.removeEventListener?.('abort', onAbort);
          if (handle) { await handle.dispose(); await ctx.sessionPersistence.flush(); }
        }
      };

      let lastErr;
      for (let attempt = 1; attempt <= 2; attempt++) {
        const { raw, selection: used } = await invokeOnce(attempt, lastErr ? { correction: { error: String(lastErr.message).slice(0, 1200) } } : {});
        try {
          const parsed = validate(schema, parseJSON(raw), 'invalid-model-output');
          return { data: parsed, modelSelection: used };
        } catch (err) {
          lastErr = err;
          if (attempt === 2) throw err;
        }
      }
    },

    /** Pillar ②: Extract rich Personal Voice DNA from 1–10 sample articles. */
    async extractVoiceDna({ samples, account, settings, modelOverride, signal }) {
      const localStats = analyzeVoiceSamples(samples);
      const voiceOutSchema = z.object({
        summary: nonempty(800),
        cadence: nonempty(400),
        openingHabits: z.array(nonempty(200)).min(1).max(8),
        signaturePhrases: z.array(nonempty(120)).max(16),
        tabooTones: z.array(nonempty(120)).min(1).max(12),
        argumentStyle: nonempty(400),
        promptRule: nonempty(2400),
      }).strict();
      const { data, modelSelection } = await this._runUtility({
        tag: 'voice-dna',
        sysText: '你是一位顶级中文出版主编与文体分析专家。请仔细阅读用户提供的过往原创样本（或对标作者真迹），提炼出精准、可执行、彻底去除通用 AI 腔的「个人文风指纹（Voice DNA）」。只输出严格符合 outputSchema 的 JSON 对象。重点捕捉：真实句长节奏、开篇破题惯用套路、自然出现的口语过渡词/标志性表达、论证逻辑偏好、以及必须杜绝的 AI 官话与装腔表达。promptRule 必须是一段可直接注入写作系统提示词的 180–500 字强约束中文文风规范。',
        schema: voiceOutSchema,
        payload: {
          account: account ? { name: account.name, field: account.field, audience: account.audience, voice: account.voice, platform: account.platform } : null,
          localStylometry: { sampleCount: localStats.sampleCount, avgSentenceLen: localStats.avgSentenceLen, shortPunchRatio: localStats.shortPunchRatio, detectedPhrases: localStats.signaturePhrases },
          samples: samples.slice(0, 8).map(s => String(s || '').slice(0, 4500)),
        },
        settings,
        modelOverride,
        signal,
      });
      return {
        voiceDna: {
          ...data,
          sampleCount: localStats.sampleCount,
          avgSentenceLen: localStats.avgSentenceLen,
          shortPunchRatio: localStats.shortPunchRatio,
          updatedAt: new Date().toISOString(),
        },
        modelSelection,
      };
    },

    /** Pillar ④a: Parse Xiaohongshu / WeChat analytics screenshot (or copied raw text) into structured metrics. */
    async parseMetricsVision({ platform = 'xiaohongshu', imageBase64, imageMime = 'image/png', rawText = '', settings, modelOverride, signal }) {
      const outSchema = z.object({
        views: z.number().min(0).max(100000000).optional(),
        ctr: z.number().min(0).max(100).optional(),
        likes: z.number().min(0).max(100000000).optional(),
        saves: z.number().min(0).max(100000000).optional(),
        comments: z.number().min(0).max(100000000).optional(),
        follows: z.number().min(0).max(100000000).optional(),
        openRate: z.number().min(0).max(100).optional(),
        readThroughRate: z.number().min(0).max(100).optional(),
        shares: z.number().min(0).max(100000000).optional(),
        wowCount: z.number().min(0).max(100000000).optional(),
        highlights: z.number().min(0).max(100000000).optional(),
        memo: z.string().max(400).optional(),
      }).strict();
      const images = imageBase64 ? [{ data: imageBase64, mediaType: imageMime }] : [];
      const { data, modelSelection } = await this._runUtility({
        tag: 'metrics-ocr',
        sysText: '你是一个精准的自媒体后台数据识别器。请从用户提供的创作者后台截图或复制文本中，准确提取各项运营数据并严格输出符合 outputSchema 的 JSON 对象。规则：1）把「1.2万 / 1.2w」换算成纯数字 12000；2）百分比字段（ctr 封面点击率、openRate 打开率、readThroughRate 完读率）去掉 % 号输出 0–100 之间的纯数字；3）截图或文本里没有出现的字段直接省略，绝不瞎猜或编造；4）memo 可用 1 句极简中文记录截图里看到的异常亮点（如「搜索流量占比 48%」）。',
        schema: outSchema,
        payload: { platform, ...(rawText ? { rawText: String(rawText).slice(0, 12000) } : {}), note: images.length ? '请优先识别图片中的后台数据指标。' : '请从 rawText 提取数据指标。' },
        images,
        settings,
        modelOverride,
        signal,
      });
      return { metrics: data, modelSelection, visionMode: images.length ? 'multimodal-ai' : 'text-ai' };
    },

    /** Pillar ④b: Audit a rendered cover inside a simulated Xiaohongshu 2-column Discovery Feed. */
    async critiqueCoverVision({ note, feedBase64, coverBase64, telemetry, settings, modelOverride, signal }) {
      const critiqueOutSchema = z.object({
        verdict: z.enum(['strong', 'improve', 'remake']),
        headline: nonempty(160),
        dimensions: z.object({
          contrast: z.number().min(0).max(100),
          feedPop: z.number().min(0).max(100),
          legibility: z.number().min(0).max(100),
          hook: z.number().min(0).max(100),
        }).strict(),
        critiquePoints: z.array(z.object({
          type: z.enum(['strength', 'issue']),
          text: nonempty(240),
        }).strict()).min(2).max(6),
        suggestedTitles: z.array(nonempty(34)).min(1).max(3),
        recommendedStyles: z.array(nonempty(60)).min(1).max(3),
        quickFixPrompt: nonempty(600),
      }).strict();
      const sysText = '你是一位操盘过上百篇 10w+ 小红书与公众号爆款的资深视觉总监。请站在「手机端快速刷发现页的真实路人」视角，审视这张封面及其双列信息流模拟效果（同时参考客观像素量化指标 telemetry），给出犀利、具体、绝不客套的点击率（CTR）审片意见，严格输出 outputSchema JSON。recommendedStyles 必须从这 14 个风格 ID 中挑选最适合提升点击率的 1–3 个：obsidian-gold, kinfolk-linen, swiss-grid, celadon-ink, cobalt-neon, bordeaux-velvet, matcha-studio, klein-gallery, monocle-olive, kyoto-washi, ft-salmon, ivory-champagne, slate-bauhaus, plum-noir。suggestedTitles 给出 3 个更具停留欲、<=20 字的封面新标题。';
      const basePayload = {
        platform: note?.platform || 'xiaohongshu',
        title: note?.title || '',
        coverHeading: note?.pages?.[0]?.heading || '',
        coverCopy: note?.pages?.[0]?.copy || '',
        currentDesign: note?.design || null,
        telemetry,
      };
      const images = [];
      if (feedBase64) images.push({ data: feedBase64, mediaType: 'image/png' });
      if (coverBase64) images.push({ data: coverBase64, mediaType: 'image/png' });
      try {
        const { data, modelSelection } = await this._runUtility({
          tag: 'cover-critique',
          sysText,
          schema: critiqueOutSchema,
          payload: basePayload,
          images,
          settings,
          modelOverride,
          signal,
        });
        return { critique: data, modelSelection, visionMode: images.length ? 'multimodal-ai' : 'telemetry-ai' };
      } catch (err) {
        if (err?.code !== 'vision-model-unsupported' || !images.length) throw err;
        // Graceful fallback: text-only model still delivers rich critique grounded in real pixel telemetry!
        const { data, modelSelection } = await this._runUtility({
          tag: 'cover-critique-fallback',
          sysText,
          schema: critiqueOutSchema,
          payload: { ...basePayload, note: '当前模型为纯文本模式，请严格依据 telemetry 真实像素对比度、边界隔离度、标题字数与文案结构给出精准审片建议。' },
          images: [],
          settings,
          modelOverride,
          signal,
        });
        return { critique: data, modelSelection, visionMode: 'telemetry-ai' };
      }
    },

    /** Pillar ①b: Look at an uploaded real screenshot/photo on a slide and write crisp editorial caption + focus box. */
    async captionSlideVision({ note, page, imageBase64, imageMime = 'image/png', hint = '', settings, modelOverride, signal }) {
      const capSchema = z.object({
        heading: nonempty(28),
        copy: nonempty(160),
        photoStyle: z.enum(['showcase', 'device-frame', 'split', 'annotate']),
        photoCallout: z.object({
          x: z.number().min(0).max(0.85),
          y: z.number().min(0).max(0.85),
          w: z.number().min(0.1).max(0.95),
          h: z.number().min(0.1).max(0.95),
          label: nonempty(30),
        }).strict().optional(),
      }).strict();
      const sysText = '你是一位小红书与公众号视觉编辑。请根据用户上传的这张真实截图或实拍照片，为这一页写出极具实感与信息密度的卡片配文，严格输出 outputSchema JSON。规则：1）heading <= 22 字，抓重点不写空话；2）copy <= 130 字，用 2–3 行「短标签：具体发现或操作步骤」结构化写出真实看点；3）如果图片是手机或软件界面截图，photoStyle 优先选 "device-frame" 或 "annotate"，并在 photoCallout 中给出最值得红框圈注区域的归一化坐标 (x,y,w,h 均在 0–1 之间) 及 <=12 字圈注标签；如果是生活/产品实拍图，photoStyle 选 "showcase" 或 "split"。';
      const basePayload = {
        noteTitle: note?.title || '',
        noteContext: String(note?.body || note?.idea || '').slice(0, 1200),
        currentHeading: page?.heading || '',
        currentCopy: page?.copy || '',
        userHint: String(hint || '').slice(0, 500),
      };
      const images = imageBase64 ? [{ data: imageBase64, mediaType: imageMime }] : [];
      try {
        const { data, modelSelection } = await this._runUtility({
          tag: 'slide-caption',
          sysText,
          schema: capSchema,
          payload: basePayload,
          images,
          settings,
          modelOverride,
          signal,
        });
        return { caption: data, modelSelection, visionMode: images.length ? 'multimodal-ai' : 'context-ai' };
      } catch (err) {
        if (err?.code !== 'vision-model-unsupported' || !images.length) throw err;
        const { data, modelSelection } = await this._runUtility({
          tag: 'slide-caption-fallback',
          sysText,
          schema: capSchema,
          payload: { ...basePayload, note: '当前文本模型暂不支持直接看图，请依据 noteContext 与 userHint 为这张实拍/截图页面生成高密度结构化标题与配文。' },
          images: [],
          settings,
          modelOverride,
          signal,
        });
        return { caption: data, modelSelection, visionMode: 'context-ai' };
      }
    },

    /** Pure plain-text / Markdown agent invocation with zero JSON schema constraints. */
    async _runPlainText({ tag, sysText, userText, settings, modelOverride, role = 'text', signal, maxTokens = 12000, callTimeoutMs = 240000, onModelResolved = null, outputFormat = 'text' }) {
      const assertNotVerificationBanner = rawText => {
        const trimmed = String(rawText || '').trim();
        if (trimmed.length > 0 && trimmed.length <= 240 && /^(?:[\u26a0\ufe0f]+\s*)?verification required\b/i.test(trimmed)) {
          fail('model-failed', `当前写作模型所属账号触发了上游身份验证（${trimmed}），请先完成官方账号验证，或点击右上角切换其他写作模型。`);
        }
      };
      const { route: selection, explicitEffort, explicitAuto } = resolveRoleRoute(settings, role, modelOverride);
      if (!selection?.provider || !selection?.model) {
        fail('not-configured', 'Select a DSH default model or specify a model in Settings.');
      }
      if (selection?.reasoningEffort === 'auto') delete selection.reasoningEffort;
      if (!explicitAuto && explicitEffort && !selection.reasoningEffort) {
        selection.reasoningEffort = explicitEffort;
      }
      const subProvider = resolveSubProvider(selection.provider, settings);
      let modelInfo = null;
      if (!subProvider) {
        if (!ctx.agents || !ctx.sessionPersistence || !ctx.agentDefaultModel || !ctx.llm) {
          fail('not-configured', 'DSH Agent and model services are required for AI prose writing.');
        }
        modelInfo = await ctx.llm.resolveModelInfo(selection.provider, selection.model, signal);
        normalizeReasoningEffort(selection, modelInfo);
      }
      onModelResolved?.({ provider: selection.provider, model: selection.model, reasoningEffort: selection.reasoningEffort || '', role });
      signal?.throwIfAborted?.();

      const runOnce = async attemptTag => {
        const sessionId = `creator-prose-${tag}-${attemptTag}-${randomUUID().slice(0, 8)}`;
        const lifetime = new AbortController();
        const onAbort = () => lifetime.abort(signal?.reason || new Error('任务已取消'));
        signal?.addEventListener?.('abort', onAbort, { once: true });
        if (signal?.aborted) onAbort();
        let handle, timer, timedOut = false;
        try {
          if (subProvider) {
            timer = setTimeout(() => { timedOut = true; lifetime.abort(new Error('Prose chat timed out')); }, callTimeoutMs);
            timer.unref?.();
            const raw = await agentProviders.generateText({
              provider: subProvider,
              model: selection.model,
              sysText,
              userText,
              maxTokens,
              reasoningEffort: selection.reasoningEffort,
              outputFormat,
              timeoutMs: callTimeoutMs,
              signal: lifetime.signal,
            });
            if (timedOut) fail('model-timeout', String(tag || '').startsWith('novel-')
              ? '小说生成请求超时，请稍后重试、适当减少单次规划节数或切换更快的模型。'
              : '正文对话请求超时，请稍后重试或简化本轮要求。');
            signal?.throwIfAborted?.();
            if (!String(raw || '').trim()) fail('invalid-model-output', 'Model returned an empty response.');
            assertNotVerificationBanner(raw);
            return { raw, selection, truncated: false };
          }
          handle = await ctx.agents.create({
            sessionId,
            signal: lifetime.signal,
            agentOptions: { ...selection, maxTokens },
            setup(agentCtx, agent) {
              agentCtx.tools.restrict({ allow: [] });
              agentCtx.tools.guard(() => 'Creator prose tasks cannot execute tools.');
              agentCtx.systemPrompt.suppressRuntimeContext();
              agentCtx.systemPrompt.section({ name: `creator-prose-${tag}`, order: 0, complete: true, interpolate: false, text: sysText });
              let admitted = false;
              agentCtx.on('agent/pre-step', async (_p, next) => { if (admitted) return { kind: 'reject' }; admitted = true; return next(); });
              agent.model.select(selection);
            },
          });
          const abortAgent = () => handle.agent.cancel({ kind: 'user' });
          lifetime.signal.addEventListener('abort', abortAgent, { once: true });
          timer = setTimeout(() => { timedOut = true; lifetime.abort(new Error('Prose chat timed out')); }, callTimeoutMs);
          timer.unref?.();
          try {
            lifetime.signal.throwIfAborted();
            handle.agent.followup({ id: randomUUID(), role: 'user', source: { kind: 'user' }, content: [{ type: 'text', text: userText }] });
            await handle.agent.whenIdle();
            await ctx.sessionPersistence.flush();
            if (timedOut) fail('model-timeout', String(tag || '').startsWith('novel-')
              ? '小说生成请求超时，请稍后重试、适当减少单次规划节数或切换更快的模型。'
              : '正文对话请求超时，请稍后重试或切换更快的模型。');
            signal?.throwIfAborted?.();
            const events = handle.agent.session.snapshotEvents();
            const end = events.findLast(e => e.type === 'turn/end');
            const reason = end?.data?.reason;
            if (reason?.kind !== 'completed' && reason?.kind !== 'max-tokens') {
              fail(reason?.error?.code ?? 'model-failed', reason?.error?.message ?? `Prose task did not complete (${reason?.kind ?? 'no turn'}).`);
            }
            const response = events.findLast(e => e.type === 'assistant/message');
            const blocks = response?.data?.message?.content ?? [];
            if (blocks.some(block => block.type === 'tool-call')) fail('model-tool-attempt', 'The prose model attempted an unavailable tool instead of writing text.');
            const raw = blocks.filter(b => b.type === 'text').map(b => b.text).join('');
            if (!raw.trim()) {
              if (tag === 'ping' && blocks.length > 0) return { raw: 'OK', selection, truncated: reason?.kind === 'max-tokens' };
              fail('invalid-model-output', 'Model returned an empty response.');
            }
            assertNotVerificationBanner(raw);
            return { raw, selection, truncated: reason?.kind === 'max-tokens' };
          } finally { lifetime.signal.removeEventListener('abort', abortAgent); }
        } catch (error) {
          if (timedOut) fail('model-timeout', String(tag || '').startsWith('novel-')
            ? '小说生成请求超时，请稍后重试、适当减少单次规划节数或切换更快的模型。'
            : '正文对话请求超时，请稍后重试或切换更快的模型。');
          throw error;
        } finally {
          clearTimeout(timer);
          signal?.removeEventListener?.('abort', onAbort);
          if (handle) { await handle.dispose(); await ctx.sessionPersistence.flush(); }
        }
      };

      try {
        return await runOnce('p1');
      } catch (error) {
        if (selection.reasoningEffort && /does not support reasoning effort|unsupported.*reasoning/i.test(String(error?.message || ''))) {
          delete selection.reasoningEffort;
          onModelResolved?.({ provider: selection.provider, model: selection.model, reasoningEffort: '' });
          signal?.throwIfAborted?.();
          return await runOnce('p2');
        }
        throw error;
      }
    },

    /** Direct conversational Markdown prose drafting & multi-turn revision without JSON schema overhead. */
    async proseChat({ platform = 'xiaohongshu', account = null, currentTitle = '', currentBody = '', currentPages = [], instruction = '', materials = '', selection: highlightedText = '', selectionRange, targetLengthHint = '', voiceStyleHint = '', hookHint = '', liveSearch = false, mode = 'write', history = [], settings, modelOverride, signal, onPhase = null }) {
      const isWc = platform === 'wechat';
      const isDiscuss = mode === 'discuss';
      const isAuto = mode === 'auto';
      const hasDraft = !!String(currentBody || '').trim();
      const rawInst = String(instruction || '').trim();
      if (!rawInst) fail('invalid-input', '请输入写作需求或修改意见。');
      const totalSteps = liveSearch === true ? 4 : 3;
      onPhase?.({ phase: 'context', stepIndex: 1, totalSteps });

      let liveDigest = '';
      let liveSources = [];
      if (liveSearch === true && typeof searchNews === 'function' && rawInst.length >= 2) {
        onPhase?.({ phase: 'searching', stepIndex: 2, totalSteps });
        try {
          const live = await searchNews(rawInst.slice(0, 400), { signal });
          if (live?.digest) liveDigest = live.digest;
          if (Array.isArray(live?.sources) && live.sources.length) liveSources = live.sources.slice(0, 8);
        } catch {
          signal?.throwIfAborted?.();
        }
      }
      const effectiveMaterials = [
        liveDigest ? `【近期公开报道参考】\n${liveDigest}` : '',
        String(materials || '').trim(),
      ].filter(Boolean).join('\n\n').slice(0, 60000);

      const sysLines = isDiscuss
        ? [
            `你是一位经验丰富、直爽犀利的中文内容创作搭档（熟悉${isWc ? '微信公众号' : '小红书'}语境）。`,
            '用户正在和你讨论选题、切角、结构大纲、论点推演或改稿意见。请像真人搭档一样直接、坦诚、有见地地交流回复。',
            '使用清晰自然的 Markdown 表达想法即可；除非用户明确要求，不要擅自输出整篇机械套作，也不要讲官话套话。',
          ]
        : isAuto
        ? [
            `你是一位顶尖的中文独立写作者与内容主笔（当前参考渠道：${isWc ? '微信公众号' : '小红书'}）。`,
            '按用户本轮要求决定范围、角度、篇幅与语气。作品偏好、账号设定、平台建议依次作为默认参考。明确给出的否定和限定范围都要遵守。用自然中文表达，区分可核实的事实与示例，避免编造统计数字和亲历。',
            '请在回复【第一行】严格输出以下四个轻量标记之一（不要把标记包在代码块里）：',
            '1) [ACTION:DISCUSS] — 当用户在聊选题/思路、问问题、只要评价反馈、明确要求先别改稿或尚未要成稿时使用；随后直接给出清晰自然的中文对话回复。',
            '2) [ACTION:DRAFT] — 当用户要求写一篇新文章、完整扩写或重整通篇正文时使用；下一行起直接用 Markdown 写完整作品（首行 `# 标题`，不要加任何寒暄或解释）。',
            '3) [ACTION:PATCH] — 当已有正文且用户只要求修改指定段落、指定部分或高亮选中片段时使用；用以下块格式逐处输出局部替换（保持其他段落一字不改，可用多个块）：\n<<<ORIGINAL\n原文中连续的逐字原段落\n===\n修改后的段落\n>>>',
            '4) [ACTION:PAGES] — 仅当用户明确要求创建、新增或局部修改封面/文内配图分镜时使用（若用户说「先不要出图」则严禁使用）。必须遵循「图文错位互补、严禁把正文整段抄上图片」：支持 5 种角色 role（atmosphere 纯氛围0字摄影插画 | hook-cover 钩子封面 | diagram 逻辑图解 | contrast 反差数据 | takeaway 可保存速查卡），其中公众号配图必须按正文观点数一对一规划（若正文有 N 个观点则输出 1 张封面 + N 张对应文内图，例如 6 个观点即 1 封面 + 6 张文内图共 7 页；混排 0 字 atmosphere 图与 <=45 字精简图解），除非用户另有指定；小红书给出钩子封面 + 错位骨架/模板(内页<=45字)。下一行输出 JSON：{"mode":"merge"|"replace","style":"可选风格id","summary":"简短说明","pages":[{"id":"p1","role":"hook-cover|atmosphere|diagram|contrast|takeaway","heading":"简短标题","copy":"仅极简短词，atmosphere填空串","caption":"12字内图注","template":"cover|atmosphere|cards|comparison|bar|flow|stat|quote|editorial","imagePrompt":"摄影或手绘构图描述"}]}。只改某几张时填对应 id 并设 mode:"merge"。',
            ...(isWc ? ['微信公众号富文本排版可适度丰富文字层次与视觉节奏：善用 `##` 分节、`> [!KEY]`/`> [!TIP]`/`> [!WARN]` 提示卡、`:::quote` 居中金句、`:::stats`/`:::compare`/`:::qa` 结构块、`==重点高亮==`，以及克制的语义色（`{accent|...}` / `{red|...}` / `{blue|...}` / `{green|...}` / `{amber|...}`，每节最多 1–2 处，切忌彩虹色刷屏）。'] : []),
          ]
        : [
            `你是一位顶尖的中文独立写作者与内容主笔（发布渠道：${isWc ? '微信公众号' : '小红书'}）。`,
            '按用户本轮要求决定角度、篇幅、语气和结构。作品偏好、账号设定、平台建议依次作为默认参考。',
            '直接输出完整的纯 Markdown 正文（首行用 `# 标题`），严禁输出 JSON，也不要在正文前后加「好的，为您生成」之类的寒暄或说明。',
            '自然讲人话，避免空洞官话和编造未经提供的统计数字或亲测经历；用户要求写 5000、8000 或上万字就扎实写透，绝不偷懒缩写敷衍。',
            ...(isWc ? ['微信公众号富文本排版可适度丰富文字层次与视觉节奏：善用 `##` 分节、`> [!KEY]`/`> [!TIP]`/`> [!WARN]` 提示卡、`:::quote` 居中金句、`:::stats`/`:::compare`/`:::qa` 结构块、`==重点高亮==`，以及克制的语义色（`{accent|...}` / `{red|...}` / `{blue|...}` / `{green|...}` / `{amber|...}`，每节最多 1–2 处，切忌彩虹色刷屏）。'] : []),
          ];
      if (account) {
        const persona = [
          account.name ? `账号名称：${account.name}` : '',
          account.field ? `领域定位：${account.field}` : '',
          account.audience ? `目标读者：${account.audience}` : '',
          account.voice ? `语言风格：${account.voice}` : '',
        ].filter(Boolean).join('；');
        if (persona) sysLines.push(`【可选账号人设】${persona}`);
        const dna = formatVoiceDnaPrompt(account);
        if (dna) sysLines.push(dna);
      }
      const sysText = sysLines.join('\n');

      const recentHistory = (Array.isArray(history) ? history : []).slice(-12)
        .map(turn => `${turn.role === 'user' ? '用户' : '助手'}：${String(turn.content || '').slice(0, 2000)}`)
        .join('\n');

      const userParts = [];
      if (isDiscuss) {
        if (hasDraft) {
          if (currentTitle?.trim()) userParts.push(`【当前标题】\n${currentTitle.trim()}`);
          userParts.push(`【当前正文】\n${String(currentBody).trim()}`);
        }
        if (Array.isArray(currentPages) && currentPages.length > 0) {
          userParts.push(`【当前已有图页（仅作定位参考，局部改图请保持对应 id）】\n${currentPages.map((p, idx) => `${p.id || 'p' + (idx + 1)} (${p.template || 'cards'}): ${p.heading || ''}`).join('\n')}`);
        }
        if (isWc) {
          const vps = extractWeChatViewpoints(currentBody);
          if (vps.length >= 2) {
            userParts.push(`【正文观点清单（共 ${vps.length} 个观点；配图默认 1 封面 + ${vps.length} 张正文配图 = 共 ${vps.length + 1} 页）】\n${vps.map(v => `${v.index}. ${v.cleanHeading}`).join('\n')}`);
          }
        }
        if (highlightedText?.trim()) userParts.push(`【用户当前选中片段】\n${String(highlightedText).trim()}`);
        if (recentHistory) userParts.push(`【最近对话脉络】\n${recentHistory}`);
        if (effectiveMaterials) userParts.push(`【参考素材】\n${effectiveMaterials}`);
        userParts.push(`【用户消息】\n${rawInst}`);
      } else if (isAuto) {
        if (hasDraft) {
          if (currentTitle?.trim()) userParts.push(`【当前标题】\n${currentTitle.trim()}`);
          userParts.push(`【当前正文】\n${String(currentBody).trim()}`);
        }
        if (Array.isArray(currentPages) && currentPages.length > 0) {
          userParts.push(`【当前已有图页（仅作定位参考，局部改图请保持对应 id）】\n${currentPages.map((p, idx) => `${p.id || 'p' + (idx + 1)} (${p.template || 'cards'}): ${p.heading || ''}`).join('\n')}`);
        }
        if (isWc) {
          const vps = extractWeChatViewpoints(currentBody);
          if (vps.length >= 2) {
            userParts.push(`【正文观点清单（共 ${vps.length} 个观点；配图默认 1 封面 + ${vps.length} 张正文配图 = 共 ${vps.length + 1} 页）】\n${vps.map(v => `${v.index}. ${v.cleanHeading}`).join('\n')}`);
          }
        }
        if (highlightedText?.trim()) userParts.push(`【用户当前选中片段（如要求改这段请优先只输出对应局部替换块）】\n${String(highlightedText).trim()}`);
        if (recentHistory) userParts.push(`【最近对话脉络】\n${recentHistory}`);
        if (effectiveMaterials) userParts.push(`【参考素材（忠实事实，不编造未出现的数据或经历）】\n${effectiveMaterials}`);
        const extras = [targetLengthHint, voiceStyleHint, hookHint].map(s => String(s || '').trim()).filter(Boolean);
        if (extras.length) userParts.push(`【补充偏好】\n${extras.join('\n')}`);
        userParts.push(`【用户本轮要求】\n${rawInst}`);
      } else if (hasDraft) {
        if (currentTitle?.trim()) userParts.push(`【当前标题】\n${currentTitle.trim()}`);
        userParts.push(`【当前正文】\n${String(currentBody).trim()}`);
        if (highlightedText?.trim()) userParts.push(`【用户当前选中片段】\n${String(highlightedText).trim()}`);
        if (recentHistory) userParts.push(`【最近对话脉络】\n${recentHistory}`);
        if (effectiveMaterials) userParts.push(`【补充参考素材】\n${effectiveMaterials}`);
        const extras = [targetLengthHint, voiceStyleHint, hookHint].map(s => String(s || '').trim()).filter(Boolean);
        if (extras.length) userParts.push(`【补充偏好】\n${extras.join('\n')}`);
        userParts.push(`【本轮修改指令】\n${rawInst}\n\n请直接在原稿基础上按指令改好，输出修改后的完整 Markdown 正文（首行「# 标题」），保留用户原有真实细节，不要加任何开场白或结束语。`);
      } else {
        if (recentHistory) userParts.push(`【最近对话脉络】\n${recentHistory}`);
        userParts.push(`【写作要求】\n${rawInst}`);
        const extras = [targetLengthHint, voiceStyleHint, hookHint].map(s => String(s || '').trim()).filter(Boolean);
        if (extras.length) userParts.push(`【补充偏好】\n${extras.join('\n')}`);
        if (effectiveMaterials) userParts.push(`【参考素材（忠实事实，不编造未出现的数据或经历）】\n${effectiveMaterials}`);
        userParts.push('请直接写出完整 Markdown 文章（首行 `# 标题`），不要输出 JSON，不要输出「好的，为你生成如下」等客套话。');
      }
      const userText = userParts.join('\n\n');
      const callTimeoutMs = isWc ? Math.max(timeoutMs, 420000) : Math.max(timeoutMs, 240000);
      const maxTokens = isDiscuss ? 8192 : (isWc ? 32768 : 16384);
      const genStepIndex = liveSearch === true ? 3 : 2;
      onPhase?.({ phase: 'generating', stepIndex: genStepIndex, totalSteps });
      const { raw, selection, truncated } = await this._runPlainText({
        tag: isDiscuss ? 'discuss' : isAuto ? 'studio-auto' : 'chat',
        sysText,
        userText,
        settings,
        modelOverride,
        signal,
        maxTokens,
        callTimeoutMs,
        onModelResolved: info => onPhase?.({ phase: 'generating', stepIndex: genStepIndex, totalSteps, ...info }),
      });
      onPhase?.({ phase: 'applying', stepIndex: totalSteps, totalSteps, provider: selection.provider, model: selection.model, reasoningEffort: selection.reasoningEffort || '' });
      if (isDiscuss) {
        return {
          mode: 'discuss',
          action: 'discuss',
          reply: String(raw || '').trim(),
          title: '',
          body: '',
          modelSelection: selection,
          ...(truncated ? { truncated: true } : {}),
          ...(liveSources.length ? { liveSources } : {}),
        };
      }
      if (isAuto) {
        const parsedTurn = parseStudioTurnResponse(raw, {
          currentTitle, currentBody, currentPages, platform, mode: 'auto',
          selectionRange: selectionRange && highlightedText ? { ...selectionRange, text: highlightedText } : undefined,
        });
        return {
          mode: 'auto',
          ...parsedTurn,
          modelSelection: selection,
          ...(truncated ? { truncated: true } : {}),
          ...(liveSources.length ? { liveSources } : {}),
        };
      }
      const parsed = parseProseMarkdown(raw, { fallbackTitle: currentTitle, platform });
      return {
        mode: 'write',
        action: 'draft',
        ...parsed,
        reply: '',
        modelSelection: selection,
        ...(truncated ? { truncated: true } : {}),
        ...(liveSources.length ? { liveSources } : {}),
      };
    },

    /** Lightweight post-draft extraction of alternative titles, digest and tags without altering body prose. */
    async extractProseMeta({ platform = 'xiaohongshu', account = null, title = '', body = '', settings, modelOverride, signal }) {
      const isWc = platform === 'wechat';
      const titleLimit = isWc ? 64 : 28;
      const metaSchema = z.object({
        title: nonempty(titleLimit),
        titles: z.array(nonempty(titleLimit)).min(3).max(6),
        digest: z.string().max(120),
        topics: z.array(nonempty(30)).min(2).max(8),
      }).strict();
      const sysText = isWc
        ? '你是一位资深公众号主编。请只阅读正文内容，提炼高打开率主标题、4–5 个不同切角备选标题（含反常识/痛点/对比/悬念/直白判断）、1 句 40–100 字朋友圈转发摘要（digest），以及 3–6 个话题标签（topics）。绝对不要改写正文；严格输出符合 outputSchema 的 JSON 对象。'
        : '你是一位懂点击率与留存的小红书编辑。请只阅读正文内容，提炼≤20字的主标题、4–5 个不同切角备选标题、1 句精炼导语摘要（digest）和 3–6 个精准标签（topics，不带#号）。严格输出符合 outputSchema 的 JSON 对象。';
      const payload = {
        platform,
        currentTitle: String(title || '').slice(0, 200),
        bodyExcerpt: String(body || '').slice(0, 12000),
        ...(account ? { account: { name: account.name, field: account.field, audience: account.audience } } : {}),
      };
      const { data, modelSelection } = await this._runUtility({
        tag: 'extract-meta',
        sysText,
        schema: metaSchema,
        payload,
        settings,
        modelOverride,
        signal,
        maxTokens: 2048,
      });
      return { meta: data, modelSelection };
    },
  };
}
