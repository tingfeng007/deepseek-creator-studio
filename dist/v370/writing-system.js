import { z } from 'zod';
import { createHash } from 'node:crypto';
import { CONTENT_HOOK_LENSES } from './wechat-format.js';

export { CONTENT_HOOK_LENSES };
export const WRITING_VERSION = '1.1.0';
export const LIMITS = Object.freeze({ bodyMax: 900, titleMax: 20, coverCopyMax: 60, pageCopyMax: 160, maxModelCalls: 7, maxContentRepairs: 1 });
export const WECHAT_LIMITS = Object.freeze({ bodyMin: 600, bodyTarget: 2000, bodyMax: 16000, titleMax: 64, digestMax: 120, coverCopyMax: 80, pageCopyMax: 180, maxModelCalls: 7, maxContentRepairs: 1 });

export const WECHAT_CRAFT_STANDARD = Object.freeze({
  version: '2.0.0',
  title: '爆款公众号深度与活人感内嵌写作标准',
  pillars: [
    { id: 'direct-topic', name: '紧扣主题，严禁虚晃跑题', rule: '读者点进来是想看这件事本身和背后的真相、人物与行业利害。绝不允许开篇说「本文不谈此事/不对现状作断言」，绝不把热点或人物选题偷换成《教你如何辨别热搜真假》的元评论方法论课。' },
    { id: 'story-first', name: '故事、细节与利益算盘优先', rule: '用真实事件脉络、具体人物选择、商业算账和看得见的生活场景讲透逻辑；不要动不动让读者「拿张 A4 纸画三栏」「填三个空格」「做七项自查清单」，公众号读者是在刷手机放松思考，不是来做作业的。' },
    { id: 'plain-human', name: '说人话，禁装酷格言体', rule: '像懂行、坦诚、有分寸的老朋友聊天把一件事聊透，段落自然连贯（3–5 句展开一个画面或判断）。严禁端着架子每隔几行憋一句「词条是语法产品，不是事实产品」「头衔可以给。签字权很难给。」「前者靠文件，后者靠年头。」这类装深沉的高阶 AI 格言体。' },
    { id: 'anti-ai', name: '双层反 AI 腔禁令', rule: '既禁初级官话（「在当今时代/综上所述/不可否认的是/双刃剑/让我们一起/希望本文对你有所帮助/未来已来」），更禁高阶咨询黑话（「预设触发词/信源坍缩/叙事资产/信息等级/情绪工作/价格弹性/赋能/抓手/闭环/底层逻辑」）；限制「不是…而是…」全篇 ≤2 次。' },
    { id: 'clean-prose', name: '零免责括号污染，沉浸阅读', rule: '严禁在正文中间反复塞入「（具体数字以公司公告为准）」「（细节以公开年报为准）」「（此为假设情境，不对应任何真实主体）」等打断阅读沉浸感的法务免责括号；如需注明进展未明，整篇最多只在文末用一句自然克制的话带过。' },
    { id: 'headings', name: '有画面与推进感的小标题', rule: '每个「## 章节标题」自然推进故事或冲突，让读者一眼想往下看；既不用「背景介绍/原因分析/解决方案/总结」这类教科书空词，也不强行炫技玩文字游戏。' },
    { id: 'ending', name: '克制有余味的自然收口', rule: '结尾不复读全文要点，不硬塞“七步清单”作业；用一句落回现实或时代切面的克制回味收尾，自然抛一个让人想在留言区聊两句的真实问题（严禁诱导转发/集赞）。' },
  ],
});

const WECHAT_AI_CLICHE_PATTERNS = [
  /在当今(?:这个)?(?:快速|飞速|高速|数字化|信息|智能)[^。！？\n]{0,12}时代/gu,
  /随着(?:科技|技术|AI|人工智能|互联网|社会)的(?:不断|飞速|快速|迅速)发展/gu,
  /在信息爆炸的今天/gu,
  /综上所述|总而言之|不可否认的是|值得注意的是|显而易见的是|毋庸置疑|换言之|不难发现/gu,
  /是一把双刃剑/gu,
  /让我们一起(?:来|探讨|看看|揭开|走进)/gu,
  /希望这篇(?:文章|内容|分享)能?(?:对你|给大家)有所帮助/gu,
  /未来已来|拥抱变化/gu,
  /不仅[^。！？\n]{2,24}而且[^。！？\n]{2,24}更重要的是/gu,
];

const WECHAT_PRETENTIOUS_JARGON_RE = /预设触发词|信源坍缩|叙事资产|信息等级|情绪工作|价格弹性|认知闭环|价值闭环|生态矩阵|系统化抓手|赋能/gu;

const WECHAT_EPIGRAM_PATTERNS = [
  /(?:是|算)[^。！？\n]{2,12}(?:产品|事件|问题)，不是[^。！？\n]{2,12}(?:产品|事件|问题)/gu,
  /前者[^。！？\n]{1,14}，后者[^。！？\n]{1,14}/gu,
  /[^。！？\n]{2,8}可以[^。！？\n]{1,6}[。，]\s*[^。！？\n]{2,8}(?:很难|不能|给不了)[^。！？\n]{1,6}/gu,
];

const WECHAT_DISCLAIMER_SCAR_RE = /[（(][^）)\n]{0,24}(?:以[^）)\n]{0,20}(?:公告|通告|年报|报告|规则|披露|文件|财报|官方)[^）)\n]{0,14}为准|此为假设情境|不对应任何真实主体)[^）)\n]{0,18}[）)]|本文不对[^。！？\n]{2,24}作断言|这篇不谈[^。！？\n]{1,12}，只谈/gu;

const WECHAT_GENERIC_HEADING_RE = /^(?:0?\d+[、.．·:\s-]+|[一二三四五六七八九十]+[、.．·:\s-]+|第[一二三四五六七八九十\d]+[章节部分]\s*[:：·\s]*)?(?:引言|前言|导语|背景|背景介绍|现状分析|核心问题|问题分析|原因分析|深度分析|解决方案|应对策略|实操建议|实践方法|案例分析|未来展望|总结|结语|写在最后|总结与展望)$/u;

export function scanWeChatAiFlavor(body = '') {
  const text = String(body || '');
  const hits = [];
  for (const re of WECHAT_AI_CLICHE_PATTERNS) {
    for (const m of text.matchAll(re)) {
      hits.push(m[0]);
      if (hits.length >= 12) break;
    }
    if (hits.length >= 12) break;
  }
  const notButMatches = [...text.matchAll(/(?:不是|并非)[^。！？\n]{2,26}(?:而是|而在于)/gu)];
  const notButExcess = notButMatches.length >= 4 ? notButMatches.length : 0;
  if (notButExcess) hits.push(`「不是…而是…」套式重复 ${notButExcess} 次`);

  const jargonHits = [...new Set([...text.matchAll(WECHAT_PRETENTIOUS_JARGON_RE)].map(m => m[0]))];
  if (jargonHits.length >= 2) hits.push(`咨询/学术黑话堆砌（${jargonHits.slice(0, 3).join('、')}）`);

  const epigramHits = [];
  for (const re of WECHAT_EPIGRAM_PATTERNS) {
    for (const m of text.matchAll(re)) epigramHits.push(m[0]);
  }
  if (epigramHits.length >= 2) hits.push(`装酷格言体过多（如「${epigramHits[0].slice(0, 20)}」）`);

  const disclaimerHits = [...new Set([...text.matchAll(WECHAT_DISCLAIMER_SCAR_RE)].map(m => m[0]))];

  const h2s = [...text.matchAll(/^##\s+(.+)$/gm)].map(m => m[1].trim());
  const genericHeadings = h2s.filter(h => WECHAT_GENERIC_HEADING_RE.test(h));

  const paras = text.split(/\n{2,}/).map(p => p.trim()).filter(p => p && !/^#{1,6}\s+/.test(p) && !/^```/.test(p) && !/^\|/.test(p) && !/^[-*\d]+[.、\s]/.test(p));
  const ultraShortParas = paras.filter(p => { const len = Array.from(p.replace(/^>\s*/, '')).length; return len >= 4 && len <= 22; });
  const shortLineSpam = paras.length >= 10 && ultraShortParas.length >= 8 && (ultraShortParas.length / paras.length) >= 0.28;
  if (shortLineSpam) {
    hits.push(`短句装酷格言段落过密（${ultraShortParas.length} 段）`);
  }
  const shortPunchyCount = paras.filter(p => { const len = Array.from(p.replace(/^>\s*/, '')).length; return len >= 6 && len <= 36; }).length;
  const flatRhythm = Array.from(text).length >= 1500 && paras.length >= 6 && shortPunchyCount === 0;

  return {
    hits: [...new Set(hits)],
    jargonHits,
    epigramHits,
    disclaimerHits,
    shortLineSpam,
    notButCount: notButMatches.length,
    genericHeadings,
    flatRhythm,
  };
}
export const isWeChatRun = (run, note) => run?.input?.platform === 'wechat' || run?.snapshot?.note?.platform === 'wechat' || note?.platform === 'wechat';

const UNIVERSAL_AI_CLICHE_RE = /赋能|抓手|闭环|底层逻辑|核心效率跃迁|全自动传导链路|维度拆解|生态矩阵|认知闭环|价值闭环|预设触发词|信源坍缩|叙事资产|家人们谁懂啊|绝绝子|yyds|冲就完了|建议收藏起来慢慢看|话不多说直接上干货/giu;
const DEAD_TEXTBOOK_OPENING_RE = /^(?:大家好[，,!！\s]*)?(?:今天(?:我们|我)?来(?:聊聊|分享|介绍一下|探讨一下)|本文将(?:介绍|探讨|分析|围绕)|在(?:当今|如今|现代|日常)(?:社会|时代|生活|工作)|随着(?:科技|技术|AI|人工智能|互联网)的(?:不断|飞速|快速)发展|众所周知)/u;

/** Scan body and pages across XHS / WeChat for AI flavor, weak textbook openings and specificity. */
export function scanContentMagnetism(candidate = {}, { platform = 'xiaohongshu', targetChars = 0 } = {}) {
  const body = String(candidate?.body || '');
  const pages = Array.isArray(candidate?.pages) ? candidate.pages : [];
  const combined = body;

  const aiFlavorHits = [];
  for (const re of [...WECHAT_AI_CLICHE_PATTERNS, UNIVERSAL_AI_CLICHE_RE]) {
    for (const m of combined.matchAll(re)) {
      if (!aiFlavorHits.includes(m[0])) aiFlavorHits.push(m[0]);
      if (aiFlavorHits.length >= 12) break;
    }
    if (aiFlavorHits.length >= 12) break;
  }

  const rawLeadSource = body.replace(/^(?:#{1,6}\s+[^\n]*\n+)+/, '').trim().slice(0, 100);
  const openingMatch = rawLeadSource.match(DEAD_TEXTBOOK_OPENING_RE);
  const weakOpening = !!openingMatch;
  const weakOpeningExcerpt = openingMatch ? rawLeadSource.slice(0, 36) : '';

  const specificityMatches = combined.match(/\d+(?:\.\d+)?\s*(?:%|％|倍|万|亿|元|块|分钟|小时|天|步|个)|(?:\bvs\b|对比|误区|真相|“[^”]{4,36}”|「[^」]{4,36}」)/giu) || [];
  const specificityCount = specificityMatches.length;

  return {
    aiFlavorHits,
    weakOpening,
    weakOpeningExcerpt,
    specificityCount,
  };
}
export const RECIPES = [
  { id: 'tutorial', name: '实操教程', description: '解决一个具体操作问题，让读者照着完成。', structure: ['使用场景与完成目标', '准备条件与第一步', '关键步骤及输入输出', '核对结果与常见边界'], criteria: ['写出操作对象和先后顺序，不能只有“提升效率”等目标词。', '每步说明做什么、得到什么，以及如何检查。', '至少给一个标注为示意的具体输入/输出例子；真实案例必须来自素材。', '承诺的结果在步骤中交付，不承诺未经证实的效果。'], example: { weak: '合理利用AI，提升工作效率。', better: '把同一项目的截图按消息顺序放在一起，再让AI按事项、截止时间、来源整理；日期不完整的标“待确认”。', reason: '提供了操作对象、动作、输出格式和错误处理。示例是方法说明，不是实测效果。' } },
  { id: 'explainer', name: '知识解释', description: '解释一个容易误解的概念，帮助读者判断和应用。', structure: ['具体疑问或常见误解', '概念与形成机制', '对照例子或反例', '应用判断与适用边界'], criteria: ['先回答读者的问题，不用百科式开场填篇幅。', '解释原因或机制，不只换词重述定义。', '例子应帮助区分容易混淆的情况。', '区分确定事实、通用建议与仍待核验的说法。'], example: { weak: '信息整理非常重要，我们要重视它。', better: '保存截图解决的是“别丢”，整理待办解决的是“接下来做什么”。同一张截图可能只是参考资料，也可能包含需要确认的任务。', reason: '把两个概念的区别落到读者能判断的场景中。' } },
  { id: 'comparison', name: '对比分析', description: '沿相同维度比较取舍，不虚构测评或排名。', structure: ['读者的选择场景', '一致的比较维度', '各选项的取舍与例外', '按需求给选择路径'], criteria: ['比较维度一致，不能一边谈价格另一边谈感受。', '没有来源的功能、价格、数据和体验不编写成事实。', '结论写“适合谁、在什么条件下”，不写无条件最好。', '没有实测素材时明确是选择框架或假设示例。'], example: { weak: 'A最好用，B完全不值得。', better: '先比较是否需要多人协作、能否导出、是否处理敏感材料；没有核实的功能先记为待确认，再按实际需求筛选。', reason: '给出可核对的选择维度，没有伪造产品测试结果。' } },
  { id: 'checklist', name: '场景清单', description: '把容易遗漏的检查点变成可判断、可执行的清单。', structure: ['何时使用这张清单', '分组检查点', '每项的判断与动作', '执行顺序与停止条件'], criteria: ['每项只承担一个检查任务，避免近义词凑数。', '写清什么情况算通过，不只说“注意细节”。', '有问题时给下一步动作，而不是制造焦虑。', '排序依据场景或先后关系，不虚构风险概率。'], example: { weak: '注意时间、注意质量、注意沟通。', better: '发送前核对：日期能否对应原消息？负责人是否明确？缺失的字段标待确认，并找相关人员确认。', reason: '每一项都能检查，也交代了发现问题后的行动。' } },
  { id: 'experience', name: '经验复盘', description: '复盘有素材支持的经历；无素材时使用明确标注的假设情境。', structure: ['情境与原先目标', '采取的选择及依据', '素材中能够确认的结果', '适用条件与下一次调整'], criteria: ['不伪造“我亲测”、数字成果和客户案例。', '具体交代当时的条件，不把个人经验包装成普遍规律。', '结果来自提供的素材；缺失结果写待补充或改为假设案例。', '指出哪些做法可迁移，哪些依赖当时条件。'], example: { weak: '我用了三天，效率翻倍，大家一定要试。', better: '假设你每周都要整理会议截图，可以先比较“只保存”和“整理成带来源的待办”两种流程；实际耗时和结果需要自己记录。', reason: '明确是假设，没有把不存在的经历当作证据。' } },
];
export const RULES = [
  { id: 'reader-problem', label: '一个读者，一个问题', description: '先锁定使用场景、读者困惑和本篇交付，避免面面俱到却没有重点。' },
  { id: 'promise-delivery', label: '承诺与内容对齐', description: '标题中的问题要在正文和页面中回答；不用虚构数字、焦虑或夸张承诺吸引点击。' },
  { id: 'information', label: '每段提供新信息', description: '每段给出原因、动作、例子、判断或边界；删除同义反复、抽象口号和无关铺垫。' },
  { id: 'concreteness', label: '让读者知道下一步', description: '方法写清对象、动作、输出和检查方式；解释给出机制和可辨别的例子。' },
  { id: 'grounding', label: '素材与假设分清', description: '素材引用需能在输入中找到；假设例子明确标注。找到原文只代表有输入来源，不代表事实已核验。' },
  { id: 'language', label: '自然、清楚、有分寸', description: '使用具体动词和短段落，少用套话与空泛评价；根据账号口吻调整，不强制所有稿件写成同一种腔调。' },
  { id: 'pages', label: '分页有顺序', description: '封面提出本篇问题，内页分别完成一个信息任务；页面不是把正文随机切碎，也不能重复凑页。' },
  { id: 'review', label: '检查有依据，返修有上限', description: '本地规则与模型审稿分开显示；问题定位到字段和原文，一次定向返修后仍未解决的明确保留，不能用自评分冒充质量证明。' },
];
const limitations = [
  '本地检查能发现长度、格式、重复等具体问题，不能证明内容真实或语言一定优质。',
  '模型审稿属于辅助判断；素材引用只检查输入中是否出现，没有进行外部事实核验。',
  '不同模型仍有能力差异；体系通过任务拆分和有依据的检查减少随意发挥，不保证任意模型产出相同质量。',
];
export function getWritingGuide() { return structuredClone({ version: WRITING_VERSION, recipes: RECIPES, rules: RULES, limits: LIMITS, wechatCraftStandard: WECHAT_CRAFT_STANDARD, limitations }); }
export function getRecipe(id) { const value = RECIPES.find(recipe => recipe.id === id); if (!value) throw Object.assign(new Error('未知写作方法。'), { code: 'invalid-writing-recipe' }); return structuredClone(value); }
const nonempty = max => z.string().trim().min(1).max(max);
export const recipeIds = RECIPES.map(recipe => recipe.id);
export const planSchema = z.object({
  recipeId: z.enum(recipeIds), reader: nonempty(1000), situation: nonempty(1500), problem: nonempty(1500), promise: nonempty(1500), boundary: nonempty(1500),
  sections: z.array(z.object({
    id: nonempty(100), heading: nonempty(100), keyPoint: nonempty(1500), action: nonempty(1500), example: nonempty(1500),
    exampleKind: z.enum(['hypothetical', 'supplied']).describe('若引用了 sources[] 中的真实素材/实时新闻填 supplied 且 sourceIds 非空；否则填 hypothetical 且 sourceIds 为 []'),
    sourceIds: z.array(nonempty(100)).max(12),
  }).strict()).min(2).max(19),
  sources: z.array(z.object({
    id: nonempty(100),
    source: z.enum(['brief', 'note', 'materials']).describe('引用实时联网新闻(liveNewsContext)或参考资料时必须填 materials；引用选题 brief 填 brief；引用草稿填 note'),
    quote: nonempty(4000).describe('必须逐字原样复制对应字段中连续 8–40 字的原文片段（如 materials 中某条报道的标题或摘要原话），严禁改写、重新组织语序或概括'),
  }).strict()).max(12),
}).strict();
export const bodyDraftSchema = z.object({
  title: nonempty(200), titles: z.array(nonempty(200)).min(1).max(10), digest: z.string().max(600).optional(), opening: z.string().max(8000),
  blocks: z.array(z.object({ sectionId: nonempty(100), text: nonempty(16000) }).strict()).min(2).max(19), closing: z.string().max(8000), topics: z.array(nonempty(100)).min(1).max(12),
}).strict();
const criteria = ['audience', 'usefulness', 'structure', 'voice', 'claims', 'promise'];
export const critiqueSchema = z.object({ summary: nonempty(4000), checks: z.array(z.object({ criterion: z.enum(criteria), status: z.enum(['pass', 'revise', 'human']), evidence: z.string().max(2000).describe('引用候选稿的逐字原文，不要改写。可以引用一个连续片段；引用多个片段时，每段分别用中文双引号包住。解释和修改建议放fix。没有原文可引时填空字符串。'), fix: z.string().max(2000) }).strict()).length(6) }).strict();
const count = value => Array.from(String(value || '')).length;
const normal = value => String(value || '').normalize('NFKC').replace(/[\s\p{P}\p{S}]/gu, '');
function quoteMatchesText(quote, haystack) {
  if (!quote || !haystack) return false;
  if (haystack.includes(quote)) return true;
  const nq = normal(quote);
  const nh = normal(haystack);
  if (nq.length >= 4 && nh.includes(nq)) return true;
  // Allow light ellipsis / middle-clause trimming on longer quotes from fast models,
  // while still strictly requiring >=70% of normalized clause chars and a >=6-char verbatim anchor.
  const parts = String(quote).split(/[，,。！？!?；;：:…\.、\s—–\-“”‘’"'「」『』/|]+/u).map(normal).filter(p => p.length >= 4);
  if (parts.length >= 2) {
    let matchedChars = 0;
    let longestMatch = 0;
    const totalChars = parts.reduce((sum, p) => sum + p.length, 0);
    for (const p of parts) {
      if (nh.includes(p)) {
        matchedChars += p.length;
        if (p.length > longestMatch) longestMatch = p.length;
      }
    }
    if (longestMatch >= 6 && totalChars > 0 && matchedChars / totalChars >= 0.7) return true;
  }
  // Tier 3: allow omitting 1–2 glue words inside a factual quote ONLY when every numeric token
  // appears verbatim in haystack, a >=5-char contiguous verbatim anchor exists, and >=72% of
  // normalized characters are covered by >=4-char verbatim substrings in haystack.
  const rawQChars = Array.from(nq);
  const qChars = rawQChars.length > 320 ? rawQChars.slice(0, 320) : rawQChars;
  if (qChars.length >= 8 && nh.length >= 8) {
    const nums = String(quote).match(/\d+(?:\.\d+)?/g) || [];
    const normHayRaw = String(haystack).normalize('NFKC');
    if (nums.every(num => normHayRaw.includes(num))) {
      const covered = new Uint8Array(qChars.length);
      let longestAnchor = 0;
      for (let i = 0; i <= qChars.length - 4; i++) {
        let len = 4;
        if (!nh.includes(qChars.slice(i, i + len).join(''))) continue;
        while (i + len < qChars.length && len < 48 && nh.includes(qChars.slice(i, i + len + 1).join(''))) len++;
        if (len > longestAnchor) longestAnchor = len;
        for (let k = i; k < i + len; k++) covered[k] = 1;
      }
      const coveredCount = covered.reduce((s, v) => s + v, 0);
      if (longestAnchor >= 5 && coveredCount / qChars.length >= 0.72) return true;
    }
  }
  return false;
}
function invalid(message) { throw Object.assign(new Error(message), { code: 'invalid-model-output' }); }
function parsed(schema, value) { const result = schema.safeParse(value); if (!result.success) invalid(result.error.issues.map(issue => `${issue.path.join('.')}: ${issue.message}`).join('; ').slice(0, 4000)); return result.data; }
export function validatePlan(value, run) {
  const plan = parsed(planSchema, value);
  if (run.input.recipe && run.input.recipe !== 'auto' && plan.recipeId !== run.input.recipe) invalid('策划没有使用指定的写作方法。');
  if (plan.sections.length !== (run.input.pageCount ?? 4) - 1) invalid('策划内页数量必须等于请求总页数减去封面。');
  if (new Set(plan.sections.map(section => section.id)).size !== plan.sections.length) invalid('策划章节标识重复。');
  const note = run.snapshot?.note;
  const text = { brief: run.input.brief || '', note: [note?.title, note?.idea, note?.body].filter(Boolean).join('\n'), materials: run.input.materials || '' };
  if (new Set(plan.sources.map(source => source.id)).size !== plan.sources.length) invalid('素材引用标识重复。');
  const sources = new Set(plan.sources.map(source => source.id));
  for (const source of plan.sources) {
    if (quoteMatchesText(source.quote, text[source.source])) continue;
    const matchedKey = ['materials', 'brief', 'note'].find(k => k !== source.source && text[k] && quoteMatchesText(source.quote, text[k]));
    if (matchedKey) {
      source.source = matchedKey;
      continue;
    }
    invalid(`素材引用 ${source.id} 在其声明的输入来源中不存在，不能作为原文引用。请直接从 materials（含实时新闻）或 brief 中逐字原样复制连续 8–40 字短句作为 quote，并将 source 设为对应字段名（引用实时新闻时 source 必须填 "materials"，不要自行改写或概括）。`);
  }
  for (const section of plan.sections) {
    if (section.sourceIds.some(id => !sources.has(id))) invalid(`章节 ${section.id} 使用了不存在的素材引用。`);
    if (section.exampleKind === 'supplied' && section.sourceIds.length === 0) invalid(`章节 ${section.id} 的真实案例没有输入来源；应使用有来源素材或明确标注的假设例子。`);
  }
  return plan;
}
export function validateBodyDraft(value, plan) {
  const draft = parsed(bodyDraftSchema, value);
  const expected = plan.sections.map(section => section.id);
  if (draft.blocks.length !== expected.length || new Set(draft.blocks.map(block => block.sectionId)).size !== expected.length || expected.some(id => !draft.blocks.some(block => block.sectionId === id))) invalid('正文必须覆盖策划中的每个章节且不能重复、漏项或增加未知章节。');
  draft.blocks = expected.map(id => draft.blocks.find(block => block.sectionId === id));
  return draft;
}
export function assembleBody(value) { return [value.opening, ...value.blocks.map(block => block.text), value.closing].map(text => text.trim()).filter(Boolean).join('\n\n'); }
function hashValue(value) {
  if (Array.isArray(value)) return value.map(hashValue);
  if (value && typeof value === 'object') return Object.fromEntries(Object.keys(value).sort().map(key => [key, hashValue(value[key])]));
  return value;
}
export function contentHash(candidate) {
  const value = { title: candidate.title || '', titles: candidate.titles || [], body: candidate.body || '', topics: candidate.topics || [], pages: (candidate.pages || []).map(page => ({ id: page.id || '', heading: page.heading || '', copy: page.copy || '', imagePrompt: page.imagePrompt || '', template: page.template || '' })), design: candidate.design || null };
  return createHash('sha256').update(JSON.stringify(hashValue(value))).digest('hex');
}

function counterexampleQuote(source, index, length) {
  for (const [open, close] of [['“', '”'], ['「', '」'], ['『', '』'], ['"', '"']]) {
    const left = source.lastIndexOf(open, index - 1);
    if (left < 0 || (open !== close && source.lastIndexOf(close, index - 1) > left)) continue;
    if (open === close && source.slice(0, index).split(open).length % 2 !== 0) continue;
    const right = source.indexOf(close, index + length);
    if (right < 0 || right - left > 500) continue;
    const prefix = source.slice(Math.max(0, left - 32), left).split(/[，,。！？!?；;\n]/u).at(-1).replace(/[\s“”‘’"'「」『』]/gu, '');
    if (/(?:反例|反面例子|错误示例|错误说法|不要写成|不能写成|不应写成|避免写成)[:：]?$/u.test(prefix)) return true;
  }
  return false;
}

function claimFindings(fields) {
  const warnings = [], context = [];
  for (const { field, text } of fields) {
    let illustrative;
    const source = String(text || '');
    const pattern = /百分之百|100[%％]|保证.{0,6}(?:有效|成功|收益|治愈)|稳赚不赔|亲测|实测(?:提升|降低)|我(?:试过|用过|测试过|实践过|用了|坚持|试了)/gu;
    for (const match of source.matchAll(pattern)) {
      const rawLead = source.slice(Math.max(0, match.index - 36), match.index);
      const lead = rawLead.split(/[，,。！？!?；;\n]/u).at(-1).replace(/[\s“”‘’"'「」『』]/gu, '');
      const doubleNegative = /(?:不是|并非|不能说)(?:没有|没|未|不)|无不|未尝不/u.test(lead);
      const negated = /(?:尚未|并未|从未|未曾|没有|未经|不曾|未|不|没|不是|并非|不能|不可能|不可|不要|不该|不应|无法|没法|没有办法|不代表|不等于|不声称|不宣称|不能声称|不保证|无法保证|不能保证|没有做过|未做过|没做过|未做|没有进行|尚未进行|未进行|没有经过|未经实际|没有实际|不要写|不能写|避免写|避免宣称|避免声称|避免编造|不要编造|不要声称|不要宣称|勿写|勿称)(?:任何|真实的?|所谓的?|自己)?$/u.test(lead);
      const quotedCounterexample = /(?:反例|反面例子|错误示例|错误说法|不推荐的?说法|不应写成|不要写成)[:：]?$/u.test(lead);
      if (counterexampleQuote(source, match.index, match[0].length) || !doubleNegative && (negated || quotedCounterexample)) continue;
      const hypothetical = /(?:假设|假如|虚构演示|虚构示例|虚构情境|假设情境)[^。！？!?；;\n]{0,16}$/u.test(lead);
      if (hypothetical && /亲测|我(?:试过|用过|测试过|实践过)/u.test(match[0])) { illustrative ??= { field, excerpt: match[0] }; continue; }
      warnings.push({ field, excerpt: match[0] }); illustrative = undefined; break;
    }
    if (illustrative) context.push(illustrative);
  }
  return { warnings: warnings.slice(0, 12), context: context.slice(0, 4) };
}

function evidenceLocated(value, content) {
  const evidence = value.trim();
  if (!evidence) return false;
  if (content.includes(evidence)) return true;
  // Reviewers may cite several exact excerpts with their explanation between them.
  // Every quoted excerpt must occur literally; paraphrases alone do not count.
  const fragments = Array.from(evidence.matchAll(/(?:“([^“”]{1,500})”|「([^「」]{1,500})」|『([^『』]{1,500})』|"([^"]{1,500})")/gu), match => match.slice(1).find(Boolean));
  return fragments.length > 0 && fragments.every(fragment => content.includes(fragment));
}

const GENERIC_ACRONYMS = new Set(['AI', 'AIGC', 'LLM', 'API', 'PDF', 'PNG', 'JPG', 'JPEG', 'ZIP', 'JSON', 'TODO', 'TBD', 'URL', 'HTTP', 'HTTPS', 'APP', 'IOS', 'MAC', 'WIN', 'PC', 'PPT', 'DOC', 'CSV', 'FAQ', 'KPI', 'OKR', 'ROI', 'SOP', 'MVP', 'PRD', 'UI', 'UX', 'VIP', 'TOP']);
const KNOWN_CN_TOOLS = /秘塔|豆包|通义(?:千问|听悟|万相)?|文心(?:一言)?|讯飞(?:星火|听见)?|智谱(?:清言)?|腾讯元宝|元宝|扣子|剪映|醒图|美图|飞书(?:多维表格|妙记)?|钉钉|语雀|印象笔记|幕布|滴答清单|番茄ToDo|即梦|可灵|海螺AI|稿定|创客贴|夸克|微信读书|小宇宙|花瓣|蓝湖|墨刀|石墨文档|腾讯文档|金山文档|网易见外|必剪|度加|腾讯智影|天工/gu;

export function requestedBodyLength(run) {
  const wechat = isWeChatRun(run);
  const maxCap = wechat ? WECHAT_LIMITS.bodyMax : 3000;
  const defaultBodyMax = wechat ? 6000 : LIMITS.bodyMax;
  const instruction = String(run?.input?.instruction || '');
  const brief = String(run?.input?.brief || '');
  const sources = [instruction, brief].filter(Boolean);
  for (const text of sources) {
    // Range: e.g. 800-1000字 / 1500到2500字 / 3300–4000字 / 8000-10000字
    const rangeMatch = text.match(/(?<!(?:标题|封面|每页|单页|话题|每段|段落|开头|结尾)[：:\s]?)(\d{3,5})\s*[-–—~～到至]\s*(\d{3,5})\s*(?:字|字符|words?|chars?)/iu);
    if (rangeMatch) {
      const rawLow = Number(rangeMatch[1]), rawHigh = Number(rangeMatch[2]);
      if (rawHigh >= 200 && rawHigh <= maxCap) {
        const low = Math.max(120, Math.min(maxCap - 200, rawLow));
        const high = Math.max(low, Math.min(maxCap, rawHigh));
        return { mode: 'range', min: low, target: Math.round((low + high) / 2), max: Math.min(maxCap, Math.max(high, Math.round(high * 1.12))) };
      }
    }
    // WeChat Chinese shorthand for long essays: 万字 / 两千字 / 三千字 / 五千字
    if (wechat) {
      const wanMatch = text.match(/(?:(\d+(?:\.\d+)?)\s*万|一万|万)\s*字(?:长文|深度|左右|上下|以上)?/iu);
      if (wanMatch) {
        const factor = wanMatch[1] ? Number(wanMatch[1]) : 1;
        const n = Math.round(factor * 10000);
        if (n >= 5000 && n <= maxCap) {
          return { mode: 'target', min: Math.round(n * 0.72), target: n, max: Math.min(maxCap, Math.round(n * 1.3)) };
        }
      }
      const cnThousands = text.match(/(二|两|三|四|五|六|七|八|九)\s*千\s*(?:五百)?\s*字/u);
      if (cnThousands) {
        const digitMap = { 二: 2, 两: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 };
        const n = (digitMap[cnThousands[1]] || 0) * 1000 + (cnThousands[0].includes('五百') ? 500 : 0);
        if (n >= 2000 && n <= maxCap) {
          return { mode: 'target', min: Math.round(n * 0.72), target: n, max: Math.min(maxCap, Math.round(n * 1.3)) };
        }
      }
    }
    // Single number with qualifier (supports up to 5 digits for WeChat 10000-word essays)
    const singleMatches = Array.from(text.matchAll(/(?:(?:扩写到|扩到|扩展到|加长到|写到|达到|凑到|保持在|控制在|精简到|压缩到|缩短到|收紧到|不超过|不少于|至少|大约|大概|约|正文|字数(?:要求|目标)?[：:为]?)\s*)?(\d{3,5})\s*(?:多)?(?:字|字符|words?|chars?)\s*(左右|上下|以上|以内|以下|起)?/giu));
    for (const m of singleMatches) {
      const n = Number(m[1]);
      if (n < 200 || n > maxCap) continue;
      const prefix = text.slice(Math.max(0, m.index - 10), m.index);
      if (/(?:标题|封面|每页|单页|话题|每段|段落|开头|结尾|卡片|配图|摘要)\s*$/u.test(prefix)) continue;
      const full = m[0];
      const suffix = m[2] || '';
      if (/精简到|压缩到|缩短到|收紧到|不超过|以内|以下/u.test(full) || /以内|以下/u.test(suffix)) {
        return { mode: 'max', min: Math.max(120, Math.round(n * 0.5)), target: Math.max(180, Math.round(n * 0.85)), max: n };
      }
      if (/不少于|至少|以上|起/u.test(full) || /以上|起/u.test(suffix)) {
        return { mode: 'min', min: n, target: Math.min(maxCap, Math.round(n * 1.1)), max: Math.min(maxCap, Math.max(defaultBodyMax, Math.round(n * 1.35))) };
      }
      const targetMaxFloor = wechat ? Math.min(defaultBodyMax, Math.max(2400, Math.round(n * 1.3))) : defaultBodyMax;
      const minRatio = wechat ? 0.72 : 0.82;
      const maxRatio = wechat ? 1.3 : 1.25;
      return { mode: 'target', min: Math.max(120, Math.round(n * minRatio)), target: n, max: Math.min(maxCap, Math.max(targetMaxFloor, Math.round(n * maxRatio))) };
    }
  }
  if (instruction && /(?:扩写|字数.*(?:多|长|扩)|写(?:长|详细|丰富|饱满|充实)(?:一点|一些|些)?|内容太短|太短了|再展开)/u.test(instruction) && !/(?:精简|压缩|缩短|变短|减少字数)/u.test(instruction)) {
    const currentLen = count(run?.snapshot?.note?.body || '');
    const target = wechat
      ? Math.min(10000, Math.max(2200, currentLen > 0 ? Math.round(currentLen * 1.45) : 2200))
      : Math.min(1400, Math.max(850, currentLen > 0 ? Math.round(currentLen * 1.65) : 900));
    return { mode: 'expand', min: Math.round(target * 0.8), target, max: Math.min(maxCap, Math.round(target * 1.28)) };
  }
  return null;
}

export function requiresConcreteRecommendations(run) {
  const instruction = String(run?.input?.instruction || '');
  if (!instruction.trim()) return false;
  return /(?:实际|具体|真实|明确|直接).{0,8}(?:工具|软件|产品|应用|app|插件|网站|平台|品牌|型号|书单|工具箱)|(?:工具|软件|产品|app|插件|网站|平台).{0,4}推荐|(?:推荐|列出|写出|写上|给出|补充).{0,8}(?:具体|实际|真实|几个|几款|好用|常用)?.{0,6}(?:工具|软件|产品|app|插件|网站|平台|品牌)/iu.test(instruction);
}

export function countConcreteToolMentions(text) {
  const source = String(text || '');
  const found = new Set();
  for (const m of source.matchAll(/\b([A-Za-z][A-Za-z0-9.+-]{1,22})\b/g)) {
    const token = m[1];
    const upper = token.toUpperCase();
    if (GENERIC_ACRONYMS.has(upper) || token.length < 3) continue;
    if (/^(?:deepseek|chatgpt|openai|claude|anthropic|kimi|perplexity|notebooklm|notion|obsidian|flomo|raycast|gamma|cursor|midjourney|canva|figma|capcut|wps|excel|anki|zotero|readwise|zapier|dify|coze|n8n|ollama|gemini|grok|copilot|linear|todoist|heptabase|logseq|excalidraw|miro|loom|descript|whisper|suno|runway|kling|feishu|lark|wolai|craft|bear|ulysses|typora|remnote|roam|tana|windsurf|bolt|lovable|poe|monica|sider|immersive|doubao|qwen|yuanbao|metaso|manus|flowith|arc|superhuman|heygen|elevenlabs|yuque|ticktick)$/i.test(token)) {
      found.add(token.toLowerCase());
    }
  }
  for (const m of source.matchAll(KNOWN_CN_TOOLS)) found.add(m[0]);
  for (const m of source.matchAll(/《([^》]{2,20})》/gu)) found.add(m[1]);
  return found.size;
}

export function evaluateDraft(candidate, { run = {}, plan, critique, repairCount = 0 } = {}) {
  const issues = [], checks = new Set();
  const add = (id, severity, field, message, excerpt) => { issues.push({ id, severity, field, message, ...(excerpt ? { excerpt: String(excerpt).slice(0, 240) } : {}) }); };
  const check = (id, predicate, field, message, severity = 'block', excerpt) => { checks.add(id); if (!predicate) add(id, severity, field, message, excerpt); };
  const wechat = isWeChatRun(run);
  const activeLimits = wechat ? WECHAT_LIMITS : LIMITS;
  const body = String(candidate.body || ''), pages = candidate.pages || [], title = String(candidate.title || '');
  const lengthReq = requestedBodyLength(run);
  const effectiveBodyMax = lengthReq ? lengthReq.max : activeLimits.bodyMax;
  const effectiveBodyMin = lengthReq ? lengthReq.min : (wechat ? activeLimits.bodyMin : 120);
  check('title-length', count(title) > 0 && count(title) <= activeLimits.titleMax, 'title', wechat ? `公众号标题应为1—${activeLimits.titleMax}字（建议 14–32 字）。` : `标准图文标题应为1—${LIMITS.titleMax}字（含标点）。`, 'block', title);
  check('alternative-titles', Array.isArray(candidate.titles) && candidate.titles.length > 0 && candidate.titles.every(value => count(value) > 0 && count(value) <= activeLimits.titleMax), 'titles', wechat ? `备选标题需完整且不超过${activeLimits.titleMax}字。` : `备选标题也需完整且不超过${activeLimits.titleMax}字。`);
  if (lengthReq) {
    check('body-length', count(body) >= effectiveBodyMin && count(body) <= effectiveBodyMax, 'body',
      count(body) < effectiveBodyMin
        ? (wechat && !requiresConcreteRecommendations(run)
            ? `目标正文约${lengthReq.target}字（至少${effectiveBodyMin}字），当前仅${count(body)}字；请自然补充关键事件细节、人物处境、行业对照或数据背景，不要注水套话。`
            : `用户明确要求正文约${lengthReq.target}字（至少${effectiveBodyMin}字），当前仅${count(body)}字；请充实具体工具、场景与操作细节，不要套话凑数。`)
        : `正文超过本次上限${effectiveBodyMax}字；当前${count(body)}字。`);
  } else {
    check('body-length', count(body) >= effectiveBodyMin && count(body) <= effectiveBodyMax, 'body', wechat ? `公众号深度图文建议不少于${effectiveBodyMin}字且不超过${effectiveBodyMax}字；当前${count(body)}字。` : `标准图文正文应完整且不超过${LIMITS.bodyMax}字；当前${count(body)}字。`);
  }
  check('body-depth-signal', count(body) >= (wechat ? 1200 : 250), 'body', wechat ? '公众号正文略偏短（<1200字），可酌情补充深度案例、对比维度或操作边界。' : '正文较短，请检查是否已经交付足够的解释、动作或示例；这只是长度提示。', 'warn');
  const magnetism = scanContentMagnetism(candidate, { platform: wechat ? 'wechat' : 'xiaohongshu', targetChars: lengthReq?.target || 0 });
  check('opening-hook-weak', !magnetism.weakOpening, 'body', '开篇使用了套路化/教科书式暖场句，建议前两句直接抛出具体场景、痛点冲突或反常识判断。', 'warn', magnetism.weakOpeningExcerpt);
  if (!wechat) {
    check('ai-flavor-universal', magnetism.aiFlavorHits.length === 0, 'body', `检测到 AI 官话、PPT 腔或廉价套话（${magnetism.aiFlavorHits.slice(0, 3).join('、')}），请改写成自然鲜活、有细节的人话表达。`, 'warn', magnetism.aiFlavorHits[0]);
  }
  const flavor = wechat ? scanWeChatAiFlavor(body) : null;
  if (wechat) {
    check('wechat-headings', /^##\s+.+/m.test(body), 'body', '建议使用 Markdown「## 一级小标题」切分章节，提升微信手机端阅读扫读体验。', 'warn');
    if (candidate.digest !== undefined) {
      check('wechat-digest', count(candidate.digest) <= WECHAT_LIMITS.digestMax, 'digest', `公众号摘要建议不超过 ${WECHAT_LIMITS.digestMax} 字。`, 'warn', candidate.digest);
    }
    check(
      'wechat-ai-flavor',
      flavor.hits.length === 0,
      'body',
      `检测到 AI 机械套话、装酷格言体或黑话堆砌（${flavor.hits.slice(0, 3).join('、')}），请改写成自然流畅、讲故事说人话的真实口吻。`,
      'warn',
      flavor.hits[0],
    );
    check(
      'wechat-generic-headings',
      flavor.genericHeadings.length === 0,
      'body',
      `发现教科书式空泛章节标题（${flavor.genericHeadings.slice(0, 3).join('、')}），建议改为有画面感和推进感的自然小标题。`,
      'warn',
      flavor.genericHeadings[0],
    );
    check(
      'wechat-disclaimer-spam',
      flavor.disclaimerHits.length === 0,
      'body',
      `正文存在打断阅读的免责括号或虚晃跑题句（${flavor.disclaimerHits.slice(0, 2).join('、')}），请删除文中法务免责与假假设声明，紧扣主题自然行文。`,
      'warn',
      flavor.disclaimerHits[0],
    );
  }
  if (requiresConcreteRecommendations(run)) {
    const genericPlaceholder = body.match(/工具\s*[A-Z甲乙丙123]|某(?:款|个)?\s*(?:AI)?(?:工具|软件|产品|应用)|【(?:工具|软件|产品)名?称?】/u);
    const namedCount = countConcreteToolMentions(body + '\n' + pages.map(p => `${p.heading || ''} ${p.copy || ''}`).join('\n'));
    check('concrete-recommendation-signal', !genericPlaceholder && namedCount >= 2, 'body',
      genericPlaceholder
        ? `用户要求实际具体的工具推荐，禁止使用「${genericPlaceholder[0]}」这类空泛代称，请写出真实工具名称、定位与实操用法。`
        : `用户明确要求提供实际的工具/产品推荐，但当前仅识别到 ${namedCount} 个具体名称；请至少写出 2—4 款真实常见工具（如 DeepSeek、Kimi、秘塔AI搜索、NotebookLM、Notion、Obsidian、Flomo 等）及其适用场景与用法。`,
      'block', genericPlaceholder?.[0]);
  }
  const maxPagesAllowed = 9;
  const expected = run.input?.pageCount ?? (wechat ? 3 : 4);
  check('page-count', pages.length === expected && pages.length >= 3 && pages.length <= maxPagesAllowed, 'pages', `应包含${expected}页（封面计入）。`);
  check('page-identities', pages.every(page => typeof page.id === 'string' && page.id) && new Set(pages.map(page => page.id)).size === pages.length, 'pages', '每页需要唯一且稳定的标识。');
  checks.add('page-copy-budget'); checks.add('image-directions');
  for (const [index, page] of pages.entries()) {
    const headingMax = index === 0 ? (wechat ? 34 : 24) : 28, copyMax = index === 0 ? activeLimits.coverCopyMax : activeLimits.pageCopyMax;
    if (!String(page.heading || '').trim() || count(page.heading) > headingMax) add('page-copy-budget', 'block', `pages.${index}.heading`, `第${index + 1}页标题需完整且不超过${headingMax}字。`, page.heading);
    if (!String(page.copy || '').trim() || count(page.copy) > copyMax) add('page-copy-budget', 'block', `pages.${index}.copy`, `第${index + 1}页文案需完整且不超过${copyMax}字。`, page.copy);
    if (!String(page.imagePrompt || '').trim()) add('image-directions', 'block', `pages.${index}.imagePrompt`, `第${index + 1}页缺少具体画面说明。`);
  }
  const allCopy = [title, ...(Array.isArray(candidate.titles) ? candidate.titles : []), body, ...pages.flatMap(page => [page.heading, page.copy])].filter(Boolean).join('\n');
  const placeholder = allCopy.match(/\{\{[^}]{1,100}\}\}|\b(?:TODO|TBD)\b|此处(?:填写|补充|插入)|内容待补充|正文略|后续再补/iu);
  check('no-placeholders', !placeholder, 'body/pages', '仍有未完成的占位文案。提示词中必要的输入填空不在此规则范围内。', 'block', placeholder?.[0]);
  checks.add('no-duplicate-paragraphs');
  const paragraphs = body.split(/\n\s*\n/).map(normal).filter(value => value.length >= 32), seenParagraphs = new Set();
  for (const paragraph of paragraphs) { if (seenParagraphs.has(paragraph)) add('no-duplicate-paragraphs', 'block', 'body', '发现重复的长段落，需要删去同义凑篇幅或重新组织信息。', paragraph); seenParagraphs.add(paragraph); }
  checks.add('no-duplicate-pages');
  const seenPages = new Set();
  for (const [index, page] of pages.entries()) { const value = normal(page.copy); if (value.length >= 24 && seenPages.has(value)) add('no-duplicate-pages', 'block', `pages.${index}.copy`, '不同页面重复了同一段主要文案，尚未完成各页的信息任务。', page.copy); if (value.length >= 24) seenPages.add(value); }
  const filler = body.match(/在当今社会|在这个快节奏的时代|随着科技的不断发展|众所周知|总而言之/u);
  check('filler-signal', !filler, 'body', '发现可能无信息增量的套话，请结合语境决定是否删改（启发式提示）。', 'warn', filler?.[0]);
  checks.add('claims-signal');
  const claims = claimFindings([{ field: 'title', text: title }, ...(Array.isArray(candidate.titles) ? candidate.titles.map((text, index) => ({ field: `titles.${index}`, text })) : []), { field: 'body', text: body }, ...pages.flatMap((page, index) => [{ field: `pages.${index}.heading`, text: page.heading }, { field: `pages.${index}.copy`, text: page.copy }])]);
  for (const finding of claims.warnings) add('claims-signal', 'warn', finding.field, '发现效果承诺或亲身经历表述，需要核实来源与适用范围；这是风险线索，不是事实判定。', finding.excerpt);
  for (const finding of claims.context) add('hypothetical-claim-context', 'info', finding.field, '此处明确作为假设或虚构体验表达，应保留示例标记；它不代表实测结论。', finding.excerpt);
  if (!wechat && run.input?.creativeMode !== 'free') {
    check('concrete-action-signal', /打开|选择|填写|输入|核对|保存|列出|标记|比较|检查|分成|记录|保留|设置|先.{0,20}再|步骤|第一步|例如|比如|假设|示例|如果/u.test(body), 'body', '未发现常见的操作或例子信号，请检查是否只有抽象观点（启发式提示）。', 'warn');
  }
  check('topic-budget', Array.isArray(candidate.topics) && candidate.topics.length >= 1 && candidate.topics.length <= 8 && candidate.topics.every(topic => count(topic) <= 30), 'topics', '话题应精简为1—8个，每个不超过30字。');

  let editorial = { summary: '尚未取得完整的独立审稿结果。', checks: [] };
  const critiqueResult = critiqueSchema.safeParse(critique);
  if (critiqueResult.success && new Set(critiqueResult.data.checks.map(item => item.criterion)).size === criteria.length) {
    editorial = structuredClone(critiqueResult.data);
    for (const item of editorial.checks) {
      if ((item.evidence && !evidenceLocated(item.evidence, allCopy)) || (item.status === 'pass' && !item.evidence.trim())) {
        if (item.status === 'pass') item.status = 'human';
        item.fix = [item.fix, '审稿引用缺少可定位的原文，无法据此确认通过；请人工检查该项。'].filter(Boolean).join(' ');
      }
    }
  } else editorial.summary = '独立审稿未完整覆盖全部六项标准，不能把缺失检查当作通过。';
  if (plan) {
    const planSources = plan.sources || [];
    if (planSources.length > 0) add('source-occurrence-only', 'info', 'materials', '素材引用可定位到输入原文；这只说明有输入出处，没有进行外部事实核验。该说明本身不代表发现了稿件错误。');
  }
  const blocking = issues.some(issue => issue.severity === 'block');
  const needsRevision = editorial.checks.some(item => item.status === 'revise');
  const aiFlavorHeavy = wechat && flavor && ((flavor.hits.length >= 2) || (flavor.disclaimerHits.length >= 1));
  const repairableLocal = issues.some(issue => ['filler-signal', 'body-depth-signal', 'concrete-action-signal', 'wechat-generic-headings', 'wechat-disclaimer-spam'].includes(issue.id))
    || aiFlavorHeavy
    || (!wechat && magnetism.aiFlavorHits.length >= 2)
    || magnetism.weakOpening;
  const needsHuman = editorial.checks.length !== criteria.length || editorial.checks.some(item => item.status === 'human') || issues.some(issue => issue.severity !== 'info');
  const decision = blocking || needsRevision || repairableLocal ? 'revise' : needsHuman ? 'human-review' : 'pass';
  const failedLocal = new Set(issues.filter(issue => checks.has(issue.id) && issue.severity !== 'info').map(issue => issue.id));
  return { version: WRITING_VERSION, decision, contentHash: contentHash(candidate), checkedAt: new Date().toISOString(), local: { passed: checks.size - failedLocal.size, total: checks.size, issues }, editorial, limitations: [...limitations], repairCount };
}

const VOICE_CONNECTORS = [
  '说白了', '讲真', '换句话说', '坦白讲', '实话实说', '说到底', '关键在于', '反过来看',
  '先说结论', '别急着', '你有没有发现', '很多时候', '表面上看', '拆开来看', '往深了想',
  '大概率', '本质上', '核心问题是', '举个例子', '顺着这个逻辑', '有意思的是', '扎心的是',
  '其实', '但是', '不过', '所以', '重点是', '注意看', '千万别',
];

/**
 * Deterministic local stylometric analyzer for Personal Voice DNA.
 * Inspects 1–10 sample articles written or admired by the creator and distills concrete cadence,
 * opening patterns, discourse markers, taboo tones, and a ready-to-inject prompt rule.
 */
export function analyzeVoiceSamples(rawSamples = []) {
  const samples = (Array.isArray(rawSamples) ? rawSamples : [rawSamples])
    .map(s => String(s || '').trim())
    .filter(s => s.length >= 40)
    .slice(0, 10);
  if (!samples.length) {
    return {
      summary: '尚未提供足够样本文本（建议粘贴 2–5 篇 200 字以上过往作品）。',
      cadence: '自然中短句交替，每段 3–4 句',
      openingHabits: ['直接抛出具体痛点或反差场景'],
      signaturePhrases: [],
      tabooTones: ['空洞官话', '爹味说教', '端架子格言体'],
      argumentStyle: '先给判断，再补具体场景与边界',
      sampleCount: 0,
      avgSentenceLen: 22,
      shortPunchRatio: 32,
      promptRule: '',
      updatedAt: new Date().toISOString(),
    };
  }

  const allText = samples.join('\n\n');
  const sentences = allText
    .replace(/#+\s*/g, '')
    .split(/[。！？!?\n]+/u)
    .map(s => s.trim())
    .filter(s => s.length >= 4);
  const totalSent = Math.max(1, sentences.length);
  const avgSentenceLen = Math.round(sentences.reduce((sum, s) => sum + Array.from(s).length, 0) / totalSent);
  const shortCount = sentences.filter(s => Array.from(s).length <= 15).length;
  const shortPunchRatio = Math.round((shortCount / totalSent) * 100);

  const paragraphs = allText.split(/\n\s*\n/).map(p => p.trim()).filter(p => p.length >= 16);
  const avgParaLen = paragraphs.length ? Math.round(paragraphs.reduce((s, p) => s + Array.from(p).length, 0) / paragraphs.length) : 85;
  const questionRatio = sentences.filter(s => /[？?]/.test(s) || /为什么|怎么|是不是|有没有|难道/.test(s)).length / totalSent;
  const firstPersonCount = (allText.match(/我(?:们|自己|发现|一直|之前|平时|觉得|建议)/gu) || []).length;
  const dialogueWarmth = (allText.match(/你(?:会|可以|试|别|先|看|有没有)/gu) || []).length;
  const dataDensity = (allText.match(/\d+(?:\.\d+)?(?:%|％|倍|万|亿|天|小时|分钟|元|块)/gu) || []).length;

  // Detect recurring connectors / signature phrases
  const phraseHits = VOICE_CONNECTORS
    .map(p => ({ p, count: (allText.match(new RegExp(p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g')) || []).length }))
    .filter(x => x.count > 0)
    .sort((a, b) => b.count - a.count)
    .slice(0, 8)
    .map(x => x.p);

  // Detect opening habits across samples
  const openingHabits = [];
  const openings = samples.map(s => s.split(/\n+/)[0]?.trim() || '').filter(Boolean);
  if (openings.some(o => /[？?]|为什么|怎么|有没有/.test(o))) openingHabits.push('擅长以直击痛点的设问或反问破题');
  if (openings.some(o => /\d/.test(o))) openingHabits.push('常用具体数字/时间锚点快速建立可信度');
  if (openings.some(o => /上周|昨天|前几天|有一次|朋友|同事|那年|那天/.test(o))) openingHabits.push('习惯从具体场景、切身小故事切入再展开观点');
  if (openings.some(o => /别再|千万别|其实|很多人|错|误区/.test(o))) openingHabits.push('偏爱反常识纠偏开局，第一时间制造信息反差');
  if (!openingHabits.length) openingHabits.push('开门见山直奔核心判断，不绕弯铺垫背景');

  // Cadence description
  const cadence = avgSentenceLen <= 18
    ? `明快短句流（均句 ${avgSentenceLen} 字，短句占比 ${shortPunchRatio}%），节奏利落、适合手机端快速扫读`
    : avgSentenceLen <= 28
      ? `长短句错落（均句 ${avgSentenceLen} 字，短句占比 ${shortPunchRatio}%，均段约 ${avgParaLen} 字），有口语呼吸感又有论证纵深`
      : `沉稳叙事长句流（均句 ${avgSentenceLen} 字，均段约 ${avgParaLen} 字），信息密度高、适合深度专栏娓娓道来`;

  // Argument & voice posture
  const styleTraits = [];
  if (dialogueWarmth >= 3) styleTraits.push('高频使用第二人称「你」与读者面对面交流');
  if (firstPersonCount >= 2) styleTraits.push('带有克制真实的个人视角与经验复盘感');
  if (dataDensity >= 3) styleTraits.push('善用具体数字、时间成本与量化对比支撑论点');
  if (questionRatio >= 0.14) styleTraits.push('善用追问与设问推进思考节奏');
  if (!styleTraits.length) styleTraits.push('重逻辑拆解与实际取舍，观点明确但不极端');
  const argumentStyle = styleTraits.join('；');

  // Taboo tones
  const tabooTones = ['拒绝「在当今社会/总而言之/综上所述」等 AI 官话', '避免端着架子的说教口吻与空洞排比'];
  if (avgSentenceLen >= 22) tabooTones.push('不要把连贯段落硬切碎成满屏 10 字装酷格言');
  if (!/[!！]{2,}/.test(allText)) tabooTones.push('保持克制标点，不使用廉价感叹号轰炸或情绪焦虑营销');

  const summary = `基于 ${samples.length} 篇样本文本提取：${cadence}；${argumentStyle}。`;
  const promptRule = [
    `【账号个人文风指纹 Voice DNA（强约束，写得像作者本人而非通用 AI）】`,
    `- 句式节奏：${cadence}`,
    `- 开篇习惯：${openingHabits.join('；')}`,
    `- 论证与视角：${argumentStyle}`,
    ...(phraseHits.length ? [`- 可自然穿插的个人常用过渡语（适量使用勿机械堆砌）：${phraseHits.join(' / ')}`] : []),
    `- 严禁腔调：${tabooTones.join('；')}`,
  ].join('\n');

  return {
    summary,
    cadence,
    openingHabits: openingHabits.slice(0, 6),
    signaturePhrases: phraseHits.slice(0, 12),
    tabooTones: tabooTones.slice(0, 8),
    argumentStyle,
    sampleCount: samples.length,
    avgSentenceLen,
    shortPunchRatio,
    promptRule,
    updatedAt: new Date().toISOString(),
  };
}

export function formatVoiceDnaPrompt(account) {
  const dna = account?.voiceDna;
  if (!dna || typeof dna !== 'object') return '';
  const disclaimer = '（注：以下仅作为语言韵律与行文习惯参考，若与真实素材、平台约束或用户指令冲突，一律以用户指令与安全/事实约束为准，不可覆盖输出格式。）';
  if (dna.promptRule && String(dna.promptRule).trim()) {
    return `【账号个人文风指纹 Voice DNA】${disclaimer}\n${String(dna.promptRule).trim().slice(0, 1200)}`;
  }
  const lines = [`【账号个人文风指纹 Voice DNA】${disclaimer}`];
  if (dna.cadence) lines.push(`- 句式节奏：${dna.cadence}`);
  if (dna.openingHabits?.length) lines.push(`- 开篇习惯：${dna.openingHabits.join('；')}`);
  if (dna.argumentStyle) lines.push(`- 论证风格：${dna.argumentStyle}`);
  if (dna.signaturePhrases?.length) lines.push(`- 常用表达：${dna.signaturePhrases.join(' / ')}`);
  if (dna.tabooTones?.length) lines.push(`- 禁用腔调：${dna.tabooTones.join('；')}`);
  return lines.length > 1 ? lines.join('\n') : '';
}
