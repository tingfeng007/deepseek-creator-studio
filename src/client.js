import { createSmartShelf } from './smart-shelf.js';
import { coverPalettes, coverDimensions, drawCoverLayout } from './cover-layout.js';
import { packWorkspace, unpackWorkspace } from './workspace-zip.js';
import { createQuickFind } from './quick-find.js';
import { createAtelier } from './atelier-client.js';
import { createOrganizer, reviewedEdit, memoryContext } from './organizer.js';
import { createStudioDesk, editComposer, deskAccounts } from './studio-desk.js';
import { inkLandscape } from './atelier.js';
import { canCleanRun, protectRunOutput } from './run-cleanup.js';
import { createNovelPanel, novelComputeProgress, novelFormatElapsed, novelCountMatches, novelReplaceText } from './novel-client.js';
import { createStudioModel, humanizeRpcError, isImageRun, imageResultPages, pendingImageRun, writingBlocked, writingNeedsReview, retryRunInput, resolveResumeStep, groupWritingDiagnostics, writingDiagnosticCounts, writingAdoptionReasons, writingRevisionComparison, settingsDraft, wechatSettingsDraft, settingsEqual, validateConnectionSettings, catalogRoute, connectionCheckCurrent, resetSettingsPassword, resetWechatSecret, wechatSecretForAppId, normalizedImageEndpoint, passwordForEndpoint, imageConfigStatus, validateNewSettingsPassword, validateNewWechatSecret, noteProgressMetrics, libraryStats, taskQueueView, formatCopyText, coverIdeaDraft, createBlankPage, moveNotePage, parsePreviewLines, extractPaletteSwatches, bodyRhythmMetrics, pageDensityMetrics, formatBodyParagraphs, splitBodyToPages, buildDraftFromUserCopy, ARTICLE_DECONSTRUCT_FORMATS, CONTENT_HOOK_LENSES, analyzeSourceArticle, buildArticleDeconstructRequest, reorderNotePages, editorialRadarGeometry, inspirationRadarGeometry, enhanceCreativeBrief, TEXT_MODEL_PRESETS, REASONING_EFFORT_OPTIONS, IMAGE_ENDPOINT_PRESETS, AGENT_PROVIDER_TEMPLATES, LAYOUT_GROUPS, AI_ART_BOOSTERS, MODEL_COMBO_PRESETS, matchImageEndpointPreset, mergeTextProviders, groupModelsByVendor, classifyTaskHealth, aggregateGlobalTaskHealth, formatDurationCompact, modelLatencyKey, formatLatencyMs, isFavoriteModel, summarizeProviderLatency, findFastestOnlineModel, formatProviderModelDisplay, ACCOUNT_STARTER_PRESETS, WECHAT_ACCOUNT_STARTER_PRESETS, buildFixInstructionFromCheck, buildFixInstructionFromReport, candidateDeltaMetrics, extractSuggestedTopics, STUDIO_SLASH_COMMANDS, parseStudioCommand, noteToMarkdown, parseMarkdownImport, buildWorkspaceBackup, parseWorkspaceBackup, INSPIRATION_TRACKS, INSPIRATION_MATRIX, INSPIRATION_DECK, buildRemixBrief, rollCreativeSpark, XHS_CONTENT_FUNNELS, XHS_HOTSPOT_ANGLES, normalizeIdeaBankItem, topicCardToIdeaItem, findSimilarPublishedNote, computeIdeaBankMetrics, explodeTopicToMatrix, buildInfiniteXhsTopicPrompt, buildXhsFromHotspotsBrief, buildNoteMultiplicationIdeas, planWeeklySlots, scanPlatformRisks, buildRiskFixInstruction, publishReadinessChecklist, OPENING_HOOK_PATTERNS, CLOSING_CTA_SNIPPETS, firstScreenPreview, enhanceXiaohongshuBody, REPURPOSE_PLATFORMS, adaptNoteForPlatform, buildRepurposePrompt, MATERIAL_CATEGORIES, DEFAULT_MATERIALS, readLocalVault, writeLocalVault, extractNoteTemplate, buildMonthCalendar, buildCalendarIcs, INLINE_EDIT_MODES, buildInlineEditInstruction, deconstructReferencePost, buildDeconstructPrompt, accountContentAnalytics, splitLongContentToSeries, buildSeriesPrompt, pickCoverLabStyles, recommendCoverStyle, RECOMMENDED_PUBLISH_SLOTS, analyzeXiaohongshuSeo, buildCommentOpsKit, buildCommentOpsPrompt, analyzePostMetrics, buildDerivativeBrief, buildAccountWinningMemory, analyzeVoiceSamplesLocal, recallRelevantMaterials, formatRecalledMaterialsBlock, buildOmniChannelPackage, buildOmniAiRefinementPrompt, buildSpokenStoryboardMarkdown, parseAnalyticsText, diagnoseNotePerformance, buildAccountAttributionReport, XHS_TEXT_LAYOUTS, resolveXhsTextLayout, formatXiaohongshuBodyByLayout, getTextLayoutPromptHint } from './model.js';
import { dictionaries } from './locales.js';
import { EDITORIAL_TEMPLATE, NATIVE_TEMPLATE, HYBRID_TEMPLATE, PHOTO_STYLES, VISUAL_ROLES, VISUAL_STRATEGIES, inferVisualRole, auditSlideBodyEcho, isEditorialDesign, isNativeDesign, isHybridDesign, isBespokeDesign, pageNeedsAiArt, nativeLayout, hasFinishedPages, defaultEditorialDesign, defaultWeChatDesign, defaultVisualDesign, VISUAL_STYLES, resolveVisualStyle, applyVisualStyle, ASPECT_RATIOS, aspectDimensions, isCustomPalette, resolveDesignPalette, resolveWeChatFigurePalette, resolveWeChatPageRatio, splitMarkedSegments, parseChartSeries, parseDonutSeries, parseTimelineItems, parseFlowSteps, parseMultiStats, parseQuoteCard, sanitizeSceneSvg, svgToDataUrl } from './visual.js';
import { isFinishedPage, selectRenderPages } from './visual.js';

const PAGE_LAYOUT_SHORT_ZH = {
  cover: '封面', bar: '柱图', trend: '折线', donut: '环图', stat: '指标',
  flow: '流程', comparison: '对比', timeline: '时间线', quote: '金句',
  cards: '卡片', steps: '步骤', table: '表格', editorial: '杂志', bento: '多宫格', 'ai-svg': 'AI图',
};

function safeHref(raw) {
  const text = String(raw || '').trim();
  if (!text) return '';
  try {
    const parsed = new URL(text);
    return (parsed.protocol === 'http:' || parsed.protocol === 'https:') ? parsed.href : '';
  } catch {
    return '';
  }
}

function fnv1aHash(str) {
  let h = 0x811c9dc5;
  const s = String(str || '');
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16);
}

function defaultStudioAppleDesign(platform = 'xiaohongshu', { useHybrid = true, hostSupportsHybrid = true } = {}) {
  const base = applyVisualStyle(null, 'apple-bento', NATIVE_TEMPLATE);
  if (platform === 'wechat') {
    return { ...base, wechatTheme: 'tingfeng-vermilion', aspectRatio: '2.35:1', wechatFigureRatio: '4:3' };
  }
  return base;
}
import { noteReviewState } from './content-fingerprint.js';
import { WECHAT_THEMES, resolveWeChatTheme, renderWeChatArticleHtml, validateWeChatHtmlFragment, wrapWeChatMobilePreview, extractWeChatDigest, analyzeWeChatReadiness, buildWeChatOpsKit, buildWeChatFromXiaohongshuBrief, WECHAT_LENGTH_TIERS, WECHAT_VOICE_STYLES, WECHAT_REFERENCE_ANGLES, buildWeChatFromReferencesBrief, WECHAT_HOTSPOT_SOURCES, WECHAT_HOTSPOT_ANGLES, analyzeWeChatReferenceArticle, buildWeChatFromHotspotsBrief, extractWeChatChapters, extractWeChatViewpoints, buildWeChatChapterRevisePrompt, buildWeChatOutlineTemplate, WECHAT_HOTSPOT_PRESET_FEEDS, scoreHotspotForAccount, analyzeWeChatMetrics, buildAiDeepBreakdownPrompt, splitWeChatToXiaohongshuSeries, autoPlaceWeChatFigures, isWeChatDraftOutOfSync, WECHAT_LAYOUTS, resolveWeChatLayout, WECHAT_STYLE_RECIPES, WECHAT_FONT_PRESETS, WECHAT_COLOR_TONES, WECHAT_EMPHASIS_STYLES, WECHAT_PARAGRAPH_STYLES, WECHAT_INLINE_COLORS, resolveWeChatFont, resolveWeChatColorTone, resolveWeChatEmphasis, resolveWeChatParagraphStyle, enrichWeChatBodyDiversity } from './wechat-format.js';

const MATERIALS_KEY = 'cs-ddb4-materials-v1';
const TEMPLATES_KEY = 'cs-ddb4-templates-v1';
const CUSTOM_RISKS_KEY = 'cs-ddb4-custom-risks-v1';
const ATMOSPHERE_KEY = 'cs-ddb4-atmosphere-v1';
const COPILOT_CHAT_KEY = 'cs-ddb4-copilot-chat-v1';
const PROSE_CHAT_KEY = 'cs-ddb4-prose-chat-v1';
const PLATFORM_KEY = 'cs-ddb4-platform-v1';
const XHS_CREATIVE_MODE_KEY = 'cs-ddb4-xhs-creative-mode-v1';
const VISUAL_MODE_KEY = 'cs-ddb4-visual-mode-v1';
const COMPOSER_MODE_KEY = 'cs-ddb4-composer-mode-v1';
const WORKS_RAIL_KEY = 'cs-ddb4-works-rail-v1';
const BYO_COPY_SAMPLES = {
  xiaohongshu: `# 写给创作者：用自己的文案直接出高定图

好内容其实不缺 AI 帮你编故事，真正缺的是把你的金句顺手排成好看的高定卡片。
---
## 为什么自有文案更耐看
表达质感：自带真人生活气息与真实细节，零 AI 味套话
阅读速度：每页只留一个清晰重点，三秒抓住核心结论
---
## 三步直接出图
第一步：把平时写好的随笔或攻略粘进来，需要换页处加一条 ---
第二步：顶部选路线 A（克制高定）或路线 B（AI 定制 SVG）
第三步：点一键直出，系统自动按高定刊物风排好全部图文卡片！

#高效创作 #极简排版 #自媒体工具`,
  wechat: `# 为什么我越来越喜欢先写完人话文案，再让工具配画面

读者在通勤路上刷开公众号，一眼就能分辨出哪篇是真人在聊天，哪篇是模型凑的套话。

## 一、好内容的底气永远来自真实表达

当你自己把故事和观点理顺，系统要做的其实很简单：把长文里最关键的结构抽成清晰配图，而不是篡改你的语气。

## 二、真实数据比空洞形容更有说服力

读者完读率提升：48%
平均转发率增长：62%
人工二次改稿耗时：-75%

> 先把人话说透，再让视觉克制地服务内容，这才是长久可复制的创作方式。`,
};
const DECONSTRUCT_ARTICLE_SAMPLE = `# 为什么 90% 的团队做了知识库却没人用？一套能落地的 4 步搭建法

很多团队花三个月搭完飞书或 Notion 知识库，最后却变成“数字坟场”。问题从来不是软件不够强，而是把「存资料」当成了「做知识管理」。

## 一、传统做法 vs 真正好用的知识库

- 归档视角：按部门或日期建几十层深文件夹，找一条规范要翻 5 分钟；
- 任务视角：只围绕正在做的具体项目与高频问题组织入口，30 秒内直达结论。
- 实测效果：切换到任务视角后，团队新成员上手周期从 14 天缩短到 4 天（提速 71%），重复提问下降 65%。

## 二、手把手 4 步搭建法（本周就能上线）

1. 第一步：只建三个顶层入口——「新人必看」「项目实战」「工具清单」，禁止提前建空文件夹。
2. 第二步：每篇文档开头强制写 3 句「一分钟结论」，先给答案再放细节，方便手机快速扫读。
3. 第三步：每次在群里回答完一个高频问题，直接把聊天结论贴进文档并附上日期，让文档随真实工作自然生长。
4. 第四步：每月固定清理一次超过 90 天零访问的僵尸页面，宁少毋滥。

## 三、最容易踩的 3 个大坑

- 误区一：一上来追求完美模板，要求全员按 8 个字段填表，结果一周就没人填了；
- 误区二：只收不删，过期方案和新方案混在一起，导致同事不敢信知识库，只能继续私聊问人。`;

function insertDividerAtCursor(el, value, setValue) {
  if (!el) {
    const clean = String(value || '').trimEnd();
    setValue(clean ? `${clean}\n---\n` : '---\n');
    return;
  }
  const start = el.selectionStart ?? value.length;
  const end = el.selectionEnd ?? start;
  const before = value.slice(0, start).replace(/\n*$/, '');
  const after = value.slice(end).replace(/^\n*/, '');
  const snippet = (before ? '\n---\n' : '---\n') + after;
  const next = before + snippet;
  setValue(next);
  requestAnimationFrame(() => {
    try {
      el.focus();
      const pos = before.length + (before ? 5 : 4);
      el.setSelectionRange(pos, pos);
    } catch {}
  });
}
const WECHAT_REFS_KEY = 'cs-ddb4-wechat-refs-v1';
const WECHAT_HOTSPOT_STARS_KEY = 'cs-ddb4-wc-stars-v1';
const IDEA_BANK_KEY = 'cs-ddb4-idea-bank-v1';

const WC_BLOCK_PRESETS = ['quote', 'key', 'tip', 'warn', 'info', 'stats', 'compare', 'qa', 'steps', 'center', 'aside'];

function wcRichSnippet(kind, sel = '', needLead = '') {
  if (kind === 'bold') return `**${sel || '强调词'}**`;
  if (kind === 'hl') return `==${sel || '重点词'}==`;
  if (kind === 'ul') return `++${sel || '下划线重点'}++`;
  if (kind === 'strike') return `~~${sel || '删除线内容'}~~`;
  if (kind === 'tag') return `{tag:${sel || '关键词'}}`;
  if (kind === 'big') return `{big|${sel || '48%'}}`;
  if (kind === 'bg:amber') return `{bg:amber|${sel || '荧光高亮文字'}}`;
  if (kind.startsWith('color:')) {
    const tok = kind.slice(6);
    return `{${tok}|${sel || '彩色重点文字'}}`;
  }
  if (kind === 'quote') return `${needLead}:::quote\n${sel || '把最想让读者记住的一句话，单独放在这里居中呼吸。'}\n—— 出处或作者\n:::\n\n`;
  if (kind === 'key') return `${needLead}> [!KEY] 核心结论\n> ${sel || '一句话点出本节最值得带走的判断。'}\n\n`;
  if (kind === 'tip') return `${needLead}> [!TIP] 实操贴士\n> ${sel || '补充一条可以直接照做的具体建议或细节。'}\n\n`;
  if (kind === 'warn') return `${needLead}> [!WARN] 避坑提醒\n> ${sel || '提醒读者容易踩坑的前提条件或常见误区。'}\n\n`;
  if (kind === 'info') return `${needLead}> [!INFO] 背景补充\n> ${sel || '补充这段背景脉络、时间线或数据口径说明。'}\n\n`;
  if (kind === 'stats') return `${needLead}:::stats 核心数据\n48% | 完读率提升\n3.2倍 | 分享转化\n15分钟 | 单次落地耗时\n:::\n\n`;
  if (kind === 'compare') return `${needLead}:::compare\n常见误区 | 高阶做法\n堆砌空泛概念 | 用具体场景和数字说话\n整段密密麻麻 | 善用短句与留白节奏\n:::\n\n`;
  if (kind === 'qa') return `${needLead}:::qa\nQ：大家最容易忽略的关键问题是什么？\nA：${sel || '把最核心的回答用两三句大白话讲透。'}\n:::\n\n`;
  if (kind === 'steps') return `${needLead}:::steps 执行步骤\n01 明确目标与边界：先写清这一步要解决什么问题\n02 搭建最小闭环：用最低成本验证一次真实效果\n03 复盘沉淀模板：把有效动作固定下来复用\n:::\n\n`;
  if (kind === 'center') return `${needLead}:::center\n${sel || '真正拉开差距的，往往是这一步的克制与留白。'}\n:::\n\n`;
  if (kind === 'aside') return `${needLead}:::aside\n${sel || '注：此处为补充说明或延伸背景信息。'}\n:::\n\n`;
  if (kind === 'table') return `${needLead}| 对比维度 | 方案 A | 方案 B |\n| --- | --- | --- |\n| 适用场景 | ${sel || '轻量起步'} | 深度长期使用 |\n\n`;
  return sel;
}

async function copyWeChatRichHtml(note, { themeId, account } = {}) {
  if (!note) return false;
  let count = 0;
  const html = renderWeChatArticleHtml(note, {
    themeId: themeId || note.design?.wechatTheme,
    layoutId: note.design?.textLayout,
    account,
    includeTitleHeader: false,
    includeDigestBox: false,
    onFigure: () => { count++; },
  });
  const plain = formatCopyText(note);
  const copiedRich = { kind: 'rich', count };
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.write && typeof ClipboardItem !== 'undefined') {
      await navigator.clipboard.write([
        new ClipboardItem({
          'text/html': new Blob([html], { type: 'text/html' }),
          'text/plain': new Blob([plain], { type: 'text/plain' }),
        }),
      ]);
      return copiedRich;
    }
  } catch {}
  try {
    const host = document.createElement('div');
    host.contentEditable = 'true';
    host.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0;pointer-events:none;';
    host.innerHTML = html;
    document.body.appendChild(host);
    const selection = window.getSelection();
    const previous = Array.from({ length: selection?.rangeCount || 0 }, (_, index) => selection.getRangeAt(index));
    try {
      const range = document.createRange();
      range.selectNodeContents(host);
      selection.removeAllRanges();
      selection.addRange(range);
      if (document.execCommand('copy')) return copiedRich;
    } finally {
      host.remove();
      selection?.removeAllRanges();
      for (const range of previous) selection?.addRange(range);
    }
  } catch {}
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(html);
      return { kind: 'source' };
    }
  } catch {}
  return false;
}

function wechatCopyMessage(result, t) {
  if (!result) return t('copyFailed');
  if (result.kind === 'source') return t('toastWeChatHtmlSourceCopied');
  return result.count ? t('toastWeChatHtmlCopiedFigures', { count: result.count }) : t('toastWeChatHtmlCopied');
}

function WeChatFigureDownloads({ note, t }) {
  if (!note.body?.trim() || (note.pages?.length || 0) < 2) return null;
  const figures = [];
  renderWeChatArticleHtml(note, { onFigure: fig => figures.push(fig) });
  if (!figures.length) return null;
  const pages = new Map(note.pages.map(page => [page.id, page]));
  return h('details', { className: c('compact-disclosure') + ' ' + c('wechat-figure-downloads') },
    h('summary', null, t('wechatDownloadFigures')),
    h('ol', { className: c('compact-disclosure-body') }, ...figures.map((fig, index) => {
      const page = pages.get(fig.id);
      const title = t('wechatDownloadFigure', { number: fig.index - 1, title: fig.caption });
      return h('li', { key: fig.id + ':' + index },
        isFinishedPage(note, page)
          ? h('a', { href: assetUrl(page.assetId), download: `figure-${String(fig.index - 1).padStart(2, '0')}.png` }, title)
          : h('span', { className: c('muted') }, title, ' · ', t('imagePageMissing')));
    })));
}
function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('read-failed'));
    reader.readAsDataURL(file);
  });
}
async function compressImageFileToDataUrl(file, maxDim = 1800) {
  const rawUrl = await readFileAsDataUrl(file);
  if (rawUrl.length <= 2_400_000 || typeof Image === 'undefined' || typeof document === 'undefined') return rawUrl;
  return new Promise(resolve => {
    const img = new Image();
    img.onload = () => {
      try {
        const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
        const cw = Math.max(1, Math.round((img.width || 1) * scale));
        const ch = Math.max(1, Math.round((img.height || 1) * scale));
        const cv = document.createElement('canvas');
        cv.width = cw; cv.height = ch;
        cv.getContext('2d')?.drawImage(img, 0, 0, cw, ch);
        const out = cv.toDataURL('image/jpeg', 0.88);
        resolve(out && out.length < rawUrl.length ? out : rawUrl);
      } catch { resolve(rawUrl); }
    };
    img.onerror = () => resolve(rawUrl);
    img.src = rawUrl;
  });
}
function extractImageFromClipboard(e) {
  const items = e?.clipboardData?.items;
  if (!items) return null;
  for (const item of items) {
    if (item.kind === 'file' && /^image\/(png|jpeg|jpg|webp)$/i.test(item.type || '')) {
      const f = item.getAsFile?.();
      if (f) return f;
    }
  }
  return null;
}
function collectCatalogModelOptions(catalog) {
  const out = [];
  const providers = catalog?.providers || [];
  for (const p of providers) {
    for (const m of (p.models || [])) {
      const id = `${p.id}::${m.id}`;
      const isVisionLikely = /gemini|gpt-4|gpt-5|claude|vl|vision|qvq|4o|pixtral|omni|doubao/i.test(m.id);
      out.push({ id, provider: p.id, model: m.id, label: `${p.name || p.id} / ${m.name || m.id}${isVisionLikely ? ' 👁' : ''}`, isVisionLikely });
    }
  }
  return out.sort((a, b) => Number(b.isVisionLikely) - Number(a.isVisionLikely));
}

const PACKAGE = '@dsh-local/view-ddb4f4db-af94-4322-a17f-a5fa90ae9aa6';
const PANEL = PACKAGE + ':studio';
const CHANNEL = '/api';
const ENDPOINT = 'creator-ddb4f4db-af94-4322-a17f-a5fa90ae9aa6/operate';
const MEDIA = 'api/creator-ddb4f4db-af94-4322-a17f-a5fa90ae9aa6/';
const CSS = '__STUDIO_CSS__';
const h = React.createElement;
const { useState, useEffect, useRef, useMemo, useSyncExternalStore } = React;
const useModalLayoutEffect = React.useLayoutEffect || useEffect;

function createModalPortalStore() {
  const entries = new Map();
  const listeners = new Set();
  let version = 0;
  const emit = () => { version++; listeners.forEach(fn => fn()); };
  return {
    mount(id, entry) { entries.set(id, entry); emit(); },
    update(id) { if (entries.has(id)) emit(); },
    unmount(id) { if (entries.delete(id)) emit(); },
    subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    getVersion() { return version; },
    list() { return Array.from(entries.entries()); },
  };
}
const rootModalPortalStore = createModalPortalStore();
let nextPortalId = 0;

function ModalPortalOutlet({ store }) {
  useSyncExternalStore(store.subscribe, store.getVersion);
  const items = store.list();
  const top = items.at(-1);
  const outletRef = useRef(null);
  const previousRef = useRef(null);
  useModalLayoutEffect(() => {
    const outlet = outletRef.current;
    const previous = previousRef.current;
    const wrapper = outlet.lastElementChild;
    const restored = previous && !previous.wrapper.isConnected && previous.trigger?.isConnected ? previous.trigger : null;
    previousRef.current = top ? { wrapper, trigger: top[1].trigger?.isConnected ? top[1].trigger : restored } : null;
    if (!top) {
      restored?.focus();
      return;
    }
    const dialog = wrapper.querySelector('[role="dialog"]');
    if (!dialog) return;
    const inactive = [...outlet.parentElement.children, ...outlet.children]
      .filter(element => element !== outlet && element !== wrapper && !element.inert);
    inactive.forEach(element => { element.inert = true; });
    const focusable = () => {
      const controls = Array.from(dialog.querySelectorAll('a[href], button, input, select, textarea, summary, [tabindex], [contenteditable="true"]'))
        .filter(element => (element.tabIndex >= 0 || element.isContentEditable) && !element.matches(':disabled') && element.getClientRects().length > 0 && getComputedStyle(element).visibility === 'visible');
      return controls.filter(element => {
        if (element.type !== 'radio' || !element.name) return true;
        const group = controls.filter(other => other.type === 'radio' && other.name === element.name && other.form === element.form);
        return element === (group.find(radio => radio.checked) || group[0]);
      });
    };
    dialog.tabIndex = -1;
    const focusStart = () => (focusable()[0] || dialog).focus({ preventScroll: true });
    if (restored && dialog.contains(restored) && !restored.matches(':disabled')) restored.focus({ preventScroll: true });
    else focusStart();
    const keepFocus = event => { if (!dialog.contains(event.target)) focusStart(); };
    const onKey = event => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        top[1].escape();
      } else if (event.key === 'Tab') {
        const elements = focusable();
        const edge = event.shiftKey ? elements[0] : elements.at(-1);
        const target = event.shiftKey ? elements.at(-1) : elements[0];
        if (document.activeElement === edge || !elements.includes(document.activeElement)) {
          event.preventDefault();
          (target || dialog).focus();
        }
      }
    };
    document.addEventListener('focusin', keepFocus);
    document.addEventListener('keydown', onKey, true);
    return () => {
      document.removeEventListener('focusin', keepFocus);
      document.removeEventListener('keydown', onKey, true);
      inactive.forEach(element => { element.inert = false; });
    };
  }, [top?.[0]]);
  return h('div', { className: c('modal-portal'), ref: outletRef },
    ...items.map(([id, entry]) => h('div', { className: c('modal-portal'), key: id }, entry.render())));
}

function RootModalPortal({ open = true, render, onEscape }) {
  const idRef = useRef(null);
  if (idRef.current === null) idRef.current = 'p-' + (++nextPortalId);
  const id = idRef.current;
  const renderRef = useRef(render);
  renderRef.current = render;
  const escapeRef = useRef(onEscape);
  escapeRef.current = onEscape;
  useModalLayoutEffect(() => {
    if (!open) { rootModalPortalStore.unmount(id); return; }
    rootModalPortalStore.mount(id, {
      render: () => renderRef.current(),
      trigger: document.activeElement,
      escape: () => escapeRef.current?.(),
    });
    return () => rootModalPortalStore.unmount(id);
  }, [id, open]);
  useModalLayoutEffect(() => {
    if (open) rootModalPortalStore.update(id);
  });
  return null;
}
const c = name => 'cs-ddb4-' + name;
const activeRun = run => ['queued', 'running'].includes(run?.status);
const textCount = value => Array.from(value || '').length;
const assetUrl = id => MEDIA + 'asset?id=' + encodeURIComponent(id);
const stylePreviewUrl = id => MEDIA + 'asset?id=' + encodeURIComponent('style-preview:' + id);
const exportUrl = id => MEDIA + 'export?id=' + encodeURIComponent(id);
const exportBatchUrl = ids => MEDIA + 'export?ids=' + encodeURIComponent((ids || []).join(','));
function localizeRunMessage(msg, t) {
  const raw = String(msg || '').trim();
  if (!raw) return '';
  if (raw.startsWith('Draft needs human review.')) return t('runMsg_humanReview');
  if (raw.startsWith('Candidate complete.')) return t('runMsg_candidateComplete');
  if (raw.startsWith('Images complete.')) return t('runMsg_imagesComplete');
  if (raw === 'Running') return t('runMsg_running');
  if (raw === 'Queued') return t('runMsg_queued');
  if (raw.startsWith('Cancelled.')) return t('runMsg_cancelled');
  if (raw.startsWith('Review the saved prompts')) return t('runMsg_awaitingConfirm');
  if (raw.startsWith('Host stopped.')) return t('runMsg_hostInterrupted');
  if (raw.startsWith('Note deleted.')) return t('runMsg_noteDeleted');
  if (raw.startsWith('Image API configuration or credentials changed')) return t('runMsg_imageConfigChanged');
  if (raw.startsWith('Confirmed. Starting the stored image request')) return t('runMsg_confirmedStarting');
  if (raw.startsWith('The image provider outcome is unknown')) return t('runMsg_imageUnknown');
  const attemptMatch = /^(plan|draft|package|review|repair|recheck|revise|topics|account|design)\s*·\s*attempt\s*(\d+)$/i.exec(raw);
  if (attemptMatch) {
    const sk = attemptMatch[1].toLowerCase();
    return t('runMsg_stepAttempt', { step: t(writingStepKeys[sk] || sk), attempt: attemptMatch[2] });
  }
  return raw;
}
function formatRunError(run, t, { prefix = false } = {}) {
  if (!run?.error) return '';
  if (run.error.code === 'writing-quality-blocked') {
    const blocks = (run.writing?.report?.local?.issues || []).filter(i => i.severity === 'block');
    if (blocks.length > 0) {
      return t('writingBlockedSummary', { count: blocks.length, detail: blocks.slice(0, 2).map(b => b.message).join('；') });
    }
    return t('writingBlocked');
  }
  const cleanMsg = humanizeRpcError(run.error).message;
  return prefix ? t('taskError', { message: cleanMsg }) : cleanMsg;
}
function renderMarkedInline(text) {
  const segs = splitMarkedSegments(text || '');
  if (segs.length === 1 && !segs[0].kind) return segs[0].text;
  return segs.map((seg, i) => seg.kind === 'hl'
    ? h('mark', { key: i, className: c('mock-hl') }, seg.text)
    : seg.kind === 'bold'
      ? h('strong', { key: i, className: c('mock-bold') }, seg.text)
      : seg.text);
}
const parseTopics = value => [...new Set(value.split(/[#＃,，\s]+/u).map(v => v.trim()).filter(Boolean))];
const stageKey = { full: 'stageFull', account: 'stageAccount', topics: 'stageTopics', draft: 'stageDraft', revise: 'stageRevise', compose: 'stageCompose', design: 'design', review: 'review', images: 'images', prose: 'stageProseChat', novel: 'stageNovel' };
const recipeIds = ['tutorial', 'explainer', 'comparison', 'checklist', 'experience'];
const writingStepKeys = { plan: 'writingPlan', draft: 'writingDraft', package: 'writingPackage', review: 'writingCheck', repair: 'writingRepair', recheck: 'writingRecheck' };

function TrafficLight({ light = 'idle', variant = 'dot', label = '', title = '' }) {
  if (variant === 'tri') {
    return h('span', { className: c('traffic-tri'), title: title || label || undefined, 'aria-label': title || label || undefined },
      h('i', { className: c('traffic-lamp') + ' ' + c('traffic-lamp-red') + (light === 'red' ? ' ' + c('traffic-lamp-on') : '') }),
      h('i', { className: c('traffic-lamp') + ' ' + c('traffic-lamp-amber') + (light === 'amber' ? ' ' + c('traffic-lamp-on') : '') }),
      h('i', { className: c('traffic-lamp') + ' ' + c('traffic-lamp-green') + (light === 'green' ? ' ' + c('traffic-lamp-on') : '') }));
  }
  if (variant === 'pill') {
    return h('span', { className: c('traffic-pill') + ' ' + c('traffic-pill-' + light), title: title || label || undefined },
      h('i', { className: c('traffic-dot') + ' ' + c('traffic-dot-' + light), 'aria-hidden': true }),
      h('span', null, label));
  }
  return h('i', { className: c('traffic-dot') + ' ' + c('traffic-dot-' + light), title: title || label || undefined, 'aria-hidden': true });
}

function describeTaskStep(task, health, t) {
  if (!health) return '';
  const key = health.stepKey;
  let base = '';
  if (task?._liveProse) {
    const proseKey = 'prosePhase_' + (key || 'generate');
    base = Object.hasOwn(dictionaries.zh, proseKey) ? t(proseKey) : t('dualStatusGenerating');
  } else if (task?._liveNovel) {
    const novelKey = 'novelPhase_' + (key || 'draft');
    base = Object.hasOwn(dictionaries.zh, novelKey) ? t(novelKey) : t(stageKey[task.stage] || 'stageNovel');
  } else if (key && writingStepKeys[key]) {
    base = t(writingStepKeys[key]);
  } else {
    base = t(stageKey[task?.stage] || key || 'running');
  }
  const ratio = health.stepIndex && health.totalSteps ? ` (${t('taskStepRatio', { current: health.stepIndex, total: health.totalSteps })})` : '';
  const retry = health.attempt > 1 ? ` · ${t('writingAttempt', { count: health.attempt })}` : '';
  return `${base}${ratio}${retry}`;
}

function TaskHealthBanner({ task, health, t, settings = null, catalog = null }) {
  if (!health) return null;
  const reasonText = t('trafficReason_' + health.reason.replace(/-/g, '_'));
  const stepText = describeTaskStep(task, health, t);
  const roleTag = health.isReviewStep ? t('modelRoleReview') : t('modelRoleWriting');
  const activeModelText = health.activeModel ? formatProviderModelDisplay(health.activeModel, '', settings, catalog) : '';
  const sessions = Array.isArray(task?.writing?.sessions) ? task.writing.sessions : [];
  const writeSession = sessions.find(s => !['review', 'recheck'].includes(s.step));
  const reviewSession = sessions.findLast?.(s => ['review', 'recheck'].includes(s.step)) || [...sessions].reverse().find(s => ['review', 'recheck'].includes(s.step));
  const splitUsed = writeSession && reviewSession && (writeSession.provider !== reviewSession.provider || writeSession.model !== reviewSession.model);
  return h('div', { className: c('task-health-banner') + ' ' + c('task-health-' + health.light), role: 'status' },
    h('div', { className: c('task-health-head') },
      h('div', { className: c('row') },
        h(TrafficLight, { light: health.light, variant: 'tri', title: reasonText }),
        h('strong', null, reasonText)),
      h(TrafficLight, { light: health.light, variant: 'pill', label: t('trafficLight_' + health.light) })),
    h('div', { className: c('task-health-grid') },
      h('div', null, h('small', null, t('taskProgressStep')), h('strong', { title: stepText }, stepText || '—')),
      h('div', null, h('small', null, t('taskProgressElapsed')), h('strong', null, formatDurationCompact(health.elapsedMs))),
      h('div', null, h('small', null, t('taskProgressIdle')), h('strong', null, formatDurationCompact(health.idleMs))),
      h('div', null, h('small', null, t('taskProgressModel')), h('strong', { title: activeModelText }, activeModelText ? `${roleTag} · ${activeModelText}` : '—'))),
    splitUsed && h('div', { className: c('model-route-chips') },
      h('span', { className: c('chip') }, t('modelRoleWriting'), ' · ', writeSession.model),
      h('span', { className: c('chip') }, t('modelRoleReview'), ' · ', reviewSession.model)),
    health.light === 'red' && health.active && h('p', { className: c('task-health-stall') }, t('taskStallHint')));
}

function renderGroupedModelOptions(models, t) {
  const groups = groupModelsByVendor(models);
  if (groups.length <= 1 && (models?.length || 0) < 8) {
    return (models || []).map(item => {
      const id = typeof item === 'string' ? item : item.id;
      const label = typeof item === 'string' ? item : (item.name || item.id);
      return h('option', { key: id, value: id }, label);
    });
  }
  return groups.map(group => h('optgroup', {
    key: group.vendor,
    label: group.vendor === 'Other' ? t('modelVendorOther') : `${group.vendor} (${group.models.length})`,
  }, ...group.models.map(item => {
    const id = typeof item === 'string' ? item : item.id;
    const label = typeof item === 'string' ? item : (item.name || item.id);
    return h('option', { key: id, value: id }, label);
  })));
}

function collectLiveProseTasks(state) {
  const byId = new Map();
  for (const item of Object.values(state?.proseTasks || {})) {
    if (item?.id) byId.set(item.id, item);
  }
  for (const item of (Array.isArray(state?.serverProseTasks) ? state.serverProseTasks : [])) {
    if (item?.id && !byId.has(item.id)) byId.set(item.id, item);
  }
  const coveredKeys = new Set(Array.from(byId.values(), item => item.key || ('prose-chat:' + (item.noteId || 'new'))));
  for (const [k, active] of Object.entries(state?.pending || {})) {
    if (!active || !k.startsWith('prose-chat:') || coveredKeys.has(k)) continue;
    const rawNote = k.slice('prose-chat:'.length);
    byId.set(k, {
      id: k,
      key: k,
      noteId: rawNote && rawNote !== 'new' ? rawNote : null,
      platform: 'xiaohongshu',
      title: '',
      instruction: '',
      phase: 'generating',
      stepIndex: 2,
      totalSteps: 3,
      startedAt: Date.now(),
    });
  }
  return Array.from(byId.values()).sort((a, b) => Number(b.startedAt || 0) - Number(a.startedAt || 0));
}

function collectLiveNovelTasks(state) {
  const list = Array.isArray(state?.serverNovelTasks) ? state.serverNovelTasks : [];
  return [...list].filter(item => item?.generationId).sort((a, b) => Number(b.startedAt || 0) - Number(a.startedAt || 0));
}

function downloadTextFile(filename, content, mime = 'text/plain;charset=utf-8') {
  const safeName = String(filename || 'export.txt').replace(/[\\/:*?"<>|]+/g, '-').trim() || 'export.txt';
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = safeName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const ReactComponentBase = React.Component || class { constructor(props) { this.props = props; } };
class StudioErrorBoundary extends ReactComponentBase {
  constructor(props) { super(props); this.state = { error: null }; }
  static getDerivedStateFromError(error) { return { error }; }
  render() {
    if (!this.state.error) return this.props.children;
    const t = this.props.t || (k => k);
    return h('main', { className: c('root') },
      h('style', null, CSS),
      h('div', { className: c('error-boundary') },
        h('span', { className: c('empty-icon') }, h(Icon, { kind: 'alert', size: 22 })),
        h('h2', null, t('errorBoundaryTitle')),
        h('p', null, t('errorBoundaryBody')),
        h('details', { className: c('compact-disclosure') },
          h('summary', null, String(this.state.error?.message || this.state.error || t('errorBoundaryTitle'))),
          h('pre', null, String(this.state.error?.stack || this.state.error?.message || this.state.error))),
        h(Button, { primary: true, onClick: () => this.setState({ error: null }) }, h(Icon, { kind: 'refresh', size: 15 }), t('errorBoundaryReload'))));
  }
}

function ToastStack({ toasts, onDismiss, t = k => k }) {
  if (!toasts.length) return null;
  return h('div', { className: c('toast-stack'), role: 'status', 'aria-live': 'polite' },
    ...toasts.map(item => h('div', { key: item.id, className: c('toast') + ' ' + c('toast-' + (item.tone || 'ok')) },
      h(Icon, { kind: item.tone === 'error' ? 'alert' : 'check', size: 14 }),
      h('span', null, item.message),
      h('button', { type: 'button', className: c('toast-close'), 'aria-label': t('dismiss'), title: t('dismiss'), onClick: () => onDismiss(item.id) }, h(Icon, { kind: 'close', size: 11 })))));
}

function Icon({ kind = 'studio', size = 18 }) {
  const paths = {
    calendar:'M4 5h16v16H4zM4 10h16M8 3v4m8-4v4M8 14h2m4 0h2M8 17h2',
    focusOn:'M4 10V4h6m4 0h6v6m0 4v6h-6m-4 0H4v-6',
    focusOff:'M10 4v6H4m10-6v6h6m0 4h-6v6m-4 0v-6H4',
    qaFind:'M16 16l5 5 M18 10.5a7.5 7.5 0 1 1-15 0a7.5 7.5 0 1 1 15 0',
    trend: 'M4 4v16h16M7 15l5-5 3 3 5-7',
    studio: 'M12 2.5 18.5 12 15.5 19.5h-7L5.5 12 12 2.5Zm0 0V11m0 2.5a1.2 1.2 0 1 0 0-2.4 1.2 1.2 0 0 0 0 2.4ZM8.5 21.5h7',
    spark: 'm12 3 2.3 6.7L21 12l-6.7 2.3L12 21l-2.3-6.7L3 12l6.7-2.3L12 3Zm7 0v4m-2-2h4',
    inspire: 'M12 2a7 7 0 0 0-4 12.7V17a1 1 0 0 0 1 1h6a1 1 0 0 0 1-1v-2.3A7 7 0 0 0 12 2ZM9 21h6',
    create: 'm15 4 5 5M4 20l4-1 12-12-4-4L4 15v5Z',
    library: 'M4 4h6v16H4V4Zm10 0h6v16h-6V4ZM4 8h6m4 0h6',
    accounts: 'M16 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2m6-10a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm10 10v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8',
    tasks: 'M9 5h11M9 12h11M9 19h11M3 5h1m-1 7h1m-1 7h1',
    settings: 'M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6Zm7.4 6a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33 1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82 1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z',
    back: 'M14 6l-6 6 6 6M8 12h12',
    refresh: 'M20 7v5h-5M4 17v-5h5M5.4 7a8 8 0 0 1 13-2L20 8M4 16l1.6 3a8 8 0 0 0 13-2',
    check: 'M5 12l4 4L19 6',
    close: 'M6 6l12 12M6 18L18 6',
    arrow: 'M5 12h14m-6-6 6 6-6 6',
    send: 'M12 19V5m-6 6 6-6 6 6',
    images: 'M3 3h18v18H3V3Zm0 14 6-6 5 5 3-3 4 4M15 7h1',
    video: 'M3 6a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6Zm13 4 5-3v10l-5-3v-4Z',
    play: 'M7 5v14l12-7-12-7Z',
    pause: 'M7 5h4v14H7V5Zm6 0h4v14h-4V5Z',
    audio: 'M11 5 6 9H3v6h3l5 4V5Zm4.5 3.5a5 5 0 0 1 0 7M18 6a8.5 8.5 0 0 1 0 12',
    review: 'M9 3H4v18h16V8l-5-5H9Zm5 0v6h6M8 15l3 3 5-6',
    design: 'M3 3h18v18H3V3Zm0 6h18M9 9v12',
    text: 'M4 5h16M12 5v15M8 20h8',
    manuscript: 'M6 3h12a2 2 0 0 1 2 2v16H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Zm-2 16q0-2 2-2h14M8 3v14m4-9h4',
    book: 'M12 6C9 4 6 4 3 5v14c3-1 6-1 9 1 3-2 6-2 9-1V5c-3-1-6-1-9 1Zm0 0v14',
    download: 'M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5',
    clock: 'M12 7v5l3 2M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Z',
    copy: 'M9 9h10v11H9V9ZM5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1',
    plus: 'M12 5v14M5 12h14',
    trash: 'M4 7h16M9 7V4h6v3m-8 0 1 13h8l1-13',
    up: 'M18 15l-6-6-6 6',
    down: 'M6 9l6 6 6-6',
    left: 'M15 18l-6-6 6-6',
    right: 'M9 18l6-6-6-6',
    grid: 'M4 4h7v7H4V4Zm9 0h7v7h-7V4ZM4 13h7v7H4v-7Zm9 0h7v7h-7v-7Z',
    kanban: 'M4 5h4v14H4V5Zm6 0h4v10h-4V5Zm6 0h4v12h-4V5Z',
    phone: 'M7 3h10a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Zm5 14h.01',
    zoom: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14Zm9 16-4.35-4.35M11 8v6M8 11h6',
    panel: 'M4 5h16v14H4V5Zm5 0v14',
    alert: 'M12 9v4m0 4h.01M10.3 3.9 2.6 17.3A2 2 0 0 0 4.3 20h15.4a2 2 0 0 0 1.7-2.7L13.7 3.9a2 2 0 0 0-3.4 0Z',
    info: 'M12 16v-4m0-4h.01M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Z',
    layers: 'm12 3 9 4.5-9 4.5-9-4.5L12 3Zm-9 9 9 4.5 9-4.5m-18 4.5 9 4.5 9-4.5',
    heart: 'M12 20s-7-4.4-9-8.5C1.5 8.5 3.6 5 7 5c2 0 3.7 1.1 5 2.8C13.3 6.1 15 5 17 5c3.4 0 5.5 3.5 4 6.5-2 4.1-9 8.5-9 8.5Z',
    bookmark: 'M6 4h12v17l-6-4-6 4V4Z',
    comment: 'M21 11.5a8.5 8.5 0 0 1-12.4 7.5L3 20l1.3-4.6A8.5 8.5 0 1 1 21 11.5Z',
    wand: 'm15 4-1 3-3 1 3 1 1 3 1-3 3-1-3-1-1-3ZM4 20l9-9m2-2 1-1',
    list: 'M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01',
    grip: 'M9 6h.01M9 12h.01M9 18h.01M15 6h.01M15 12h.01M15 18h.01',
    undo: 'M9 14 4 9l5-5M4 9h10.5a5.5 5.5 0 0 1 0 11H11',
    redo: 'm15 14 5-5-5-5M20 9H9.5a5.5 5.5 0 0 0 0 11H13',
    orbit: 'M12 10a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5Zm7.2-1.8c1.3 1.3.3 4.3-2.5 7.1-2.8 2.8-6.2 4.1-7.7 2.6-1.5-1.5-.2-4.9 2.6-7.7 1.3-1.3 2.7-2.2 4-2.7M18.5 3.5v4m-2-2h4',
    bot: 'M12 3v3M7 8h10a3 3 0 0 1 3 3v5a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3v-5a3 3 0 0 1 3-3Zm-3 5H2m20 0h-2M9.5 13h.01M14.5 13h.01',
    user: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm-7 8a7 7 0 0 1 14 0',
    paperclip: 'm21.44 11.05-9.19 9.19a6 6 0 0 1-8.49-8.49l8.57-8.57A4 4 0 1 1 18 8.84l-8.59 8.57a2 2 0 0 1-2.83-2.83l8.49-8.48',
    more: 'M5 12h.01M12 12h.01M19 12h.01',
    zap: 'M13 2 4 14h7l-1 8 9-12h-7l1-8Z',
    star: 'm12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2L12 17.3 6.4 20.2l1.1-6.2L3 9.6l6.2-.9L12 3Z',
    cube: 'M12 3 4 7.5v9L12 21l8-4.5v-9L12 3Zm0 9 8-4.5M12 12v9M12 12 4 7.5',
    wechat: 'M9 11a5 5 0 1 1 5-5 5 5 0 0 1-5 5Zm0 0-2.5 1.5.5-2.3M15.5 19a4.5 4.5 0 1 0-4.5-4.5 4.5 4.5 0 0 0 4.5 4.5Zm0 0 2 1.2-.4-1.9',
  };
  return h('svg', { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.65, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true }, h('path', { d: paths[kind] || paths.studio }));
}

function Button({ children, primary, subtle, small, className = '', ...props }) {
  return h('button', {
    type: 'button', ...props,
    className: c('button') + (primary ? ' ' + c('primary') : '') + (subtle ? ' ' + c('subtle') : '') + (small ? ' ' + c('small') : '') + (className ? ' ' + className : ''),
  }, children);
}

function Field({ label, hint, children, count, meta }) {
  return h('label', { className: c('field') },
    h('span', { className: c('field-label') }, h('span', null, label), (count !== undefined || meta) && h('span', { className: c('field-label-meta') }, count !== undefined && h('small', null, count), meta)),
    children,
    hint && h('small', { className: c('muted') }, hint));
}

function Empty({ title, detail, children, icon = 'spark', artwork = '' }) {
  return h('div', { className: c('empty') },
    artwork
      ? h('div', { className: c('empty-art') },
          h('img', {
            className: c('empty-art-img'),
            src: stylePreviewUrl(artwork),
            alt: '',
            loading: 'lazy',
            onError: e => { e.currentTarget.style.display = 'none'; },
          }),
          h('span', { className: c('empty-art-badge'), 'aria-hidden': true }, h(Icon, { kind: icon, size: 16 })))
      : h('span', { className: c('empty-orb'), 'aria-hidden': true },
          h('svg', { viewBox: '0 0 64 64', className: c('empty-orb-svg'), 'aria-hidden': true },
            h('circle', { cx: 32, cy: 32, r: 28, fill: 'none', stroke: 'currentColor', strokeWidth: 1, strokeDasharray: '4 4', opacity: 0.28 }),
            h('circle', { cx: 32, cy: 32, r: 21, fill: 'none', stroke: 'currentColor', strokeWidth: 1, opacity: 0.14 })),
          h('span', { className: c('empty-icon') }, h(Icon, { kind: icon, size: 22 }))),
    h('h3', null, title),
    detail && h('p', null, detail),
    children);
}

function SectionHead({ title, detail, children }) {
  return h('div', { className: c('section-head') },
    h('div', null, h('h2', null, title), detail && h('p', null, detail)),
    children);
}

function BudgetMeter({ count, limit, warnAt, sweetMin, t }) {
  const ratio = limit > 0 ? Math.min(100, Math.round((count / limit) * 100)) : 0;
  const threshold = warnAt ?? Math.round(limit * 0.85);
  const state = count > limit ? 'over' : count >= threshold ? 'warn' : 'safe';
  const label = state === 'over' ? t('budgetOver', { limit }) : state === 'warn' ? t('budgetWarn', { limit }) : t('budgetSafe', { limit });
  return h('div', { className: c('budget') + ' ' + c('budget-' + state) },
    h('div', { className: c('budget-track') },
      sweetMin && h('span', { className: c('budget-sweet'), style: { left: Math.round((sweetMin / limit) * 100) + '%', width: Math.round(((threshold - sweetMin) / limit) * 100) + '%' } }),
      h('span', { className: c('budget-fill'), style: { width: ratio + '%' } })),
    h('div', { className: c('budget-meta') }, h('span', null, label), h('strong', null, count, ' / ', limit)));
}

function ProgressRing({ value = 0, max = 100, size = 48, stroke = 4, tone = 'brand', label, sublabel }) {
  const safeMax = max > 0 ? max : 1;
  const pct = Math.min(1, Math.max(0, value / safeMax));
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference * (1 - pct);
  return h('div', { className: c('ring') + ' ' + c('ring-' + tone), style: { width: size, height: size } },
    h('svg', { width: size, height: size, viewBox: `0 0 ${size} ${size}`, 'aria-hidden': true },
      h('circle', { className: c('ring-bg'), cx: size / 2, cy: size / 2, r: radius, strokeWidth: stroke }),
      h('circle', { className: c('ring-fg'), cx: size / 2, cy: size / 2, r: radius, strokeWidth: stroke, strokeDasharray: circumference, strokeDashoffset: offset })),
    label !== undefined && h('span', { className: c('ring-label') }, h('b', null, label), sublabel && h('small', null, sublabel)));
}

function LayoutSvg({ id }) {
  if (id === 'cover') return h('svg', { viewBox: '0 0 36 46', className: c('layout-svg'), 'aria-hidden': true },
    h('rect', { x: 4, y: 6, width: 20, height: 5, rx: 1.5, className: c('svg-accent') }),
    h('rect', { x: 4, y: 13, width: 28, height: 5, rx: 1.5, className: c('svg-ink') }),
    h('rect', { x: 4, y: 23, width: 28, height: 15, rx: 3, className: c('svg-panel') }),
    h('rect', { x: 8, y: 27, width: 16, height: 2.5, rx: 1, className: c('svg-muted') }),
    h('rect', { x: 8, y: 32, width: 11, height: 2.5, rx: 1, className: c('svg-muted') }));
  if (id === 'bar') return h('svg', { viewBox: '0 0 36 46', className: c('layout-svg'), 'aria-hidden': true },
    h('rect', { x: 4, y: 5, width: 20, height: 3.5, rx: 1, className: c('svg-ink') }),
    h('rect', { x: 4, y: 14, width: 28, height: 5.5, rx: 2, className: c('svg-accent') }),
    h('rect', { x: 4, y: 23, width: 21, height: 5.5, rx: 2, className: c('svg-panel') }),
    h('rect', { x: 4, y: 32, width: 14, height: 5.5, rx: 2, className: c('svg-panel') }));
  if (id === 'trend') return h('svg', { viewBox: '0 0 36 46', className: c('layout-svg'), 'aria-hidden': true },
    h('rect', { x: 4, y: 5, width: 20, height: 3.5, rx: 1, className: c('svg-ink') }),
    h('line', { x1: 4, y1: 37, x2: 32, y2: 37, className: c('svg-line') }),
    h('polyline', { points: '5,33 13,26 21,29 31,15', fill: 'none', strokeWidth: 2, className: c('svg-line') }),
    h('circle', { cx: 13, cy: 26, r: 2, className: c('svg-accent') }),
    h('circle', { cx: 31, cy: 15, r: 2.5, className: c('svg-accent') }));
  if (id === 'donut') return h('svg', { viewBox: '0 0 36 46', className: c('layout-svg'), 'aria-hidden': true },
    h('rect', { x: 4, y: 5, width: 20, height: 3.5, rx: 1, className: c('svg-ink') }),
    h('circle', { cx: 18, cy: 25, r: 10, fill: 'none', strokeWidth: 5, className: c('svg-panel') }),
    h('path', { d: 'M18 15 A10 10 0 1 1 9 29', fill: 'none', strokeWidth: 5, className: c('svg-accent') }));
  if (id === 'flow') return h('svg', { viewBox: '0 0 36 46', className: c('layout-svg'), 'aria-hidden': true },
    h('rect', { x: 4, y: 5, width: 22, height: 3.5, rx: 1, className: c('svg-ink') }),
    h('rect', { x: 3, y: 18, width: 8, height: 14, rx: 2, className: c('svg-accent') }),
    h('line', { x1: 11, y1: 25, x2: 14, y2: 25, className: c('svg-line') }),
    h('rect', { x: 14, y: 18, width: 8, height: 14, rx: 2, className: c('svg-panel') }),
    h('line', { x1: 22, y1: 25, x2: 25, y2: 25, className: c('svg-line') }),
    h('rect', { x: 25, y: 18, width: 8, height: 14, rx: 2, className: c('svg-accent') }));
  if (id === 'quote') return h('svg', { viewBox: '0 0 36 46', className: c('layout-svg'), 'aria-hidden': true },
    h('rect', { x: 4, y: 10, width: 2.5, height: 26, rx: 1, className: c('svg-accent') }),
    h('rect', { x: 10, y: 13, width: 20, height: 4, rx: 1.5, className: c('svg-ink') }),
    h('rect', { x: 10, y: 20, width: 16, height: 3.5, rx: 1.5, className: c('svg-muted') }),
    h('rect', { x: 10, y: 29, width: 10, height: 2.5, rx: 1, className: c('svg-accent') }));
  if (id === 'timeline') return h('svg', { viewBox: '0 0 36 46', className: c('layout-svg'), 'aria-hidden': true },
    h('rect', { x: 4, y: 5, width: 22, height: 3.5, rx: 1, className: c('svg-ink') }),
    h('line', { x1: 6, y1: 16, x2: 30, y2: 16, className: c('svg-line') }),
    ...[8, 18, 28].map((x, i) => h('g', { key: i },
      h('circle', { cx: x, cy: 16, r: 2.3, className: c('svg-accent') }),
      h('rect', { x: x - 4, y: 22, width: 8, height: 15, rx: 1.5, className: c('svg-panel') }))));
  if (id === 'steps') return h('svg', { viewBox: '0 0 36 46', className: c('layout-svg'), 'aria-hidden': true },
    h('rect', { x: 4, y: 5, width: 22, height: 3.5, rx: 1, className: c('svg-ink') }),
    h('line', { x1: 8, y1: 14, x2: 8, y2: 39, className: c('svg-line') }),
    ...[14, 25, 36].map((y, i) => h('g', { key: i },
      h('circle', { cx: 8, cy: y, r: 2.5, className: c('svg-accent') }),
      h('rect', { x: 14, y: y - 2.5, width: 18, height: 5, rx: 1.5, className: c('svg-panel') }))));
  if (id === 'comparison') return h('svg', { viewBox: '0 0 36 46', className: c('layout-svg'), 'aria-hidden': true },
    h('rect', { x: 4, y: 5, width: 22, height: 3.5, rx: 1, className: c('svg-ink') }),
    h('rect', { x: 4, y: 13, width: 13, height: 24, rx: 2.5, className: c('svg-panel') }),
    h('rect', { x: 19, y: 13, width: 13, height: 24, rx: 2.5, className: c('svg-panel') }),
    h('rect', { x: 6.5, y: 16, width: 8, height: 2.5, rx: 1, className: c('svg-accent') }),
    h('rect', { x: 21.5, y: 16, width: 8, height: 2.5, rx: 1, className: c('svg-ink') }),
    h('rect', { x: 4, y: 40, width: 28, height: 2.5, rx: 1, className: c('svg-muted') }));
  if (id === 'cards') return h('svg', { viewBox: '0 0 36 46', className: c('layout-svg'), 'aria-hidden': true },
    h('rect', { x: 4, y: 5, width: 20, height: 3.5, rx: 1, className: c('svg-ink') }),
    ...[12, 22, 32].map((y, i) => h('g', { key: i },
      h('rect', { x: 4, y, width: 28, height: 7.5, rx: 2, className: c('svg-panel') }),
      h('rect', { x: 7, y: y + 2.5, width: i === 0 ? 14 : 18, height: 2.5, rx: 1, className: i === 0 ? c('svg-accent') : c('svg-muted') }))));
  if (id === 'table') return h('svg', { viewBox: '0 0 36 46', className: c('layout-svg'), 'aria-hidden': true },
    h('rect', { x: 4, y: 5, width: 22, height: 3.5, rx: 1, className: c('svg-ink') }),
    h('rect', { x: 4, y: 12, width: 28, height: 28, rx: 2.5, className: c('svg-panel') }),
    h('rect', { x: 4, y: 12, width: 28, height: 6.5, rx: 2, className: c('svg-accent') }),
    h('line', { x1: 14, y1: 12, x2: 14, y2: 40, className: c('svg-line') }),
    h('line', { x1: 23.5, y1: 12, x2: 23.5, y2: 40, className: c('svg-line') }),
    h('line', { x1: 4, y1: 25.5, x2: 32, y2: 25.5, className: c('svg-line') }),
    h('line', { x1: 4, y1: 33, x2: 32, y2: 33, className: c('svg-line') }));
  if (id === 'stat') return h('svg', { viewBox: '0 0 36 46', className: c('layout-svg'), 'aria-hidden': true },
    h('rect', { x: 4, y: 5, width: 20, height: 3.5, rx: 1, className: c('svg-ink') }),
    h('rect', { x: 4, y: 12, width: 28, height: 17, rx: 2.5, className: c('svg-panel') }),
    h('rect', { x: 10, y: 16, width: 16, height: 6, rx: 1.5, className: c('svg-accent') }),
    h('rect', { x: 12, y: 24.5, width: 12, height: 2, rx: 1, className: c('svg-muted') }),
    h('rect', { x: 4, y: 32, width: 28, height: 8, rx: 2, className: c('svg-panel') }),
    h('rect', { x: 7, y: 34.8, width: 18, height: 2.4, rx: 1, className: c('svg-muted') }));
  return h('svg', { viewBox: '0 0 36 46', className: c('layout-svg'), 'aria-hidden': true },
    h('rect', { x: 4, y: 5, width: 22, height: 4, rx: 1, className: c('svg-ink') }),
    h('rect', { x: 4, y: 12, width: 28, height: 14, rx: 2.5, className: c('svg-panel') }),
    h('rect', { x: 4, y: 30, width: 28, height: 2.5, rx: 1, className: c('svg-muted') }),
    h('rect', { x: 4, y: 35, width: 23, height: 2.5, rx: 1, className: c('svg-muted') }),
    h('rect', { x: 4, y: 40, width: 16, height: 2.5, rx: 1, className: c('svg-accent') }));
}

function StyleOrnamentSvg({ kind = 'orbital' }) {
  if (kind === 'swiss') return h('svg', { className: c('mock-ornament'), viewBox: '0 0 180 240', preserveAspectRatio: 'none', 'aria-hidden': true },
    h('line', { x1: 0, y1: 42, x2: 180, y2: 42, className: c('mock-arc') }),
    h('line', { x1: 0, y1: 198, x2: 180, y2: 198, className: c('mock-arc') }),
    h('line', { x1: 90, y1: 0, x2: 90, y2: 240, className: c('mock-arc') }),
    h('rect', { x: 12, y: 10, width: 28, height: 4, className: c('mock-fill-accent') }),
    h('path', { d: 'M86 42h8M90 38v8M86 198h8M90 194v8', className: c('mock-arc-strong') }));
  if (kind === 'klein') return h('svg', { className: c('mock-ornament'), viewBox: '0 0 180 240', preserveAspectRatio: 'none', 'aria-hidden': true },
    h('rect', { x: 0, y: 0, width: 180, height: 18, className: c('mock-fill-accent') }),
    h('line', { x1: 12, y1: 28, x2: 168, y2: 28, className: c('mock-arc') }),
    h('line', { x1: 12, y1: 222, x2: 168, y2: 222, className: c('mock-arc') }));
  if (kind === 'bauhaus') return h('svg', { className: c('mock-ornament'), viewBox: '0 0 180 240', preserveAspectRatio: 'none', 'aria-hidden': true },
    h('rect', { x: 8, y: 8, width: 164, height: 224, className: c('mock-arc') }),
    h('polygon', { points: '140,8 172,8 172,40', className: c('mock-fill-accent') }),
    h('circle', { cx: 146, cy: 196, r: 18, className: c('mock-arc-strong') }),
    h('line', { x1: 8, y1: 180, x2: 172, y2: 180, className: c('mock-arc') }));
  if (kind === 'broadsheet') return h('svg', { className: c('mock-ornament'), viewBox: '0 0 180 240', preserveAspectRatio: 'none', 'aria-hidden': true },
    h('rect', { x: 10, y: 8, width: 160, height: 3, className: c('mock-fill-accent') }),
    h('line', { x1: 10, y1: 14, x2: 170, y2: 14, className: c('mock-arc-strong') }),
    h('line', { x1: 90, y1: 42, x2: 90, y2: 220, className: c('mock-arc') }),
    h('line', { x1: 10, y1: 224, x2: 170, y2: 224, className: c('mock-arc-strong') }));
  if (kind === 'botanical') return h('svg', { className: c('mock-ornament'), viewBox: '0 0 180 240', preserveAspectRatio: 'none', 'aria-hidden': true },
    h('rect', { x: 8, y: 8, width: 164, height: 224, rx: 14, className: c('mock-arc') }),
    h('circle', { cx: 150, cy: 36, r: 22, className: c('mock-arc') }),
    h('circle', { cx: 30, cy: 206, r: 16, className: c('mock-arc') }));
  if (kind === 'seal') return h('svg', { className: c('mock-ornament'), viewBox: '0 0 180 240', preserveAspectRatio: 'none', 'aria-hidden': true },
    h('rect', { x: 7, y: 7, width: 166, height: 226, rx: 3, className: c('mock-arc') }),
    h('rect', { x: 11, y: 11, width: 158, height: 218, rx: 2, className: c('mock-arc') }),
    h('rect', { x: 144, y: 194, width: 18, height: 18, rx: 2, className: c('mock-fill-accent') }));
  if (kind === 'washi') return h('svg', { className: c('mock-ornament'), viewBox: '0 0 180 240', preserveAspectRatio: 'none', 'aria-hidden': true },
    h('rect', { x: 8, y: 14, width: 4, height: 212, className: c('mock-fill-accent') }),
    h('circle', { cx: 142, cy: 186, r: 26, className: c('mock-arc-strong') }),
    h('line', { x1: 18, y1: 222, x2: 166, y2: 222, className: c('mock-arc') }));
  if (kind === 'arch') return h('svg', { className: c('mock-ornament'), viewBox: '0 0 180 240', preserveAspectRatio: 'none', 'aria-hidden': true },
    h('path', { d: 'M14 228 V74 A76 76 0 0 1 166 74 V228 Z', className: c('mock-arc') }),
    h('line', { x1: 24, y1: 218, x2: 156, y2: 218, className: c('mock-arc-strong') }));
  if (kind === 'brass') return h('svg', { className: c('mock-ornament'), viewBox: '0 0 180 240', preserveAspectRatio: 'none', 'aria-hidden': true },
    h('rect', { x: 9, y: 9, width: 162, height: 222, rx: 4, className: c('mock-arc') }),
    h('circle', { cx: 148, cy: 40, r: 16, className: c('mock-arc-strong') }),
    h('path', { d: 'M148 20v40M128 40h40', className: c('mock-arc') }));
  if (kind === 'frame') return h('svg', { className: c('mock-ornament'), viewBox: '0 0 180 240', preserveAspectRatio: 'none', 'aria-hidden': true },
    h('rect', { x: 7, y: 7, width: 166, height: 226, rx: 6, className: c('mock-arc') }),
    h('rect', { x: 11, y: 11, width: 158, height: 218, rx: 4, className: c('mock-arc-strong') }));
  return h('svg', { className: c('mock-ornament'), viewBox: '0 0 180 240', preserveAspectRatio: 'none', 'aria-hidden': true },
    h('ellipse', { cx: 158, cy: 136, rx: 46, ry: 30, className: c('mock-arc') }),
    h('ellipse', { cx: 158, cy: 136, rx: 28, ry: 18, className: c('mock-arc') }),
    h('path', { d: 'M-10 228 Q 95 204 195 196', className: c('mock-arc-strong') }));
}

function LivePageMockup({ page, index, total, note, t, compact = false, micro = false }) {
  const layout = index === 0 ? 'cover' : nativeLayout(note || { pages: [] }, page);
  const items = parsePreviewLines(page.copy);
  const pal = resolveWeChatFigurePalette(note, index);
  const preset = pal.preset;
  const isSans = preset.fontKind === 'sans';
  const bulletGlyph = preset.ornament === 'apple'
    ? '•'
    : ['swiss', 'bauhaus', 'klein'].includes(preset.ornament)
      ? '■'
      : ['broadsheet', 'brass'].includes(preset.ornament)
        ? '◆'
        : ['seal', 'washi'].includes(preset.ornament)
          ? '◈'
          : '◇';
  const isWeChat = note?.platform === 'wechat';
  const effectiveRatio = isWeChat ? resolveWeChatPageRatio(note, index) : (note?.design?.aspectRatio || '3:4');
  const dim = aspectDimensions(effectiveRatio);
  const fontScale = note?.design?.fontScale || 'normal';
  const alignCenter = note?.design?.align === 'center';
  const showDecor = note?.design?.showDecor !== false;
  const paletteStyle = { '--cs-mock-bg': pal.bg, '--cs-mock-ink': pal.ink, '--cs-mock-accent': pal.accent, ...((isWeChat || note?.design?.aspectRatio) && !micro ? { aspectRatio: dim.cssRatio } : {}) };
  const rawLines = String(page.copy || '').split(/\r?\n/u).map(s => s.trim()).filter(Boolean);
  const tableRows = layout === 'table' ? rawLines.slice(0, 5).map(ln => {
    if (/[|｜]/.test(ln)) return ln.split(/[|｜]/).map(s => s.trim()).filter(Boolean).slice(0, 3);
    const col = ln.search(/[：:]/u);
    if (col > 0 && col < ln.length - 1) return [ln.slice(0, col).trim(), ln.slice(col + 1).trim()];
    return [ln];
  }) : [];
  const statMatch = layout === 'stat' ? (rawLines[0] || '').match(/([0-9０-９]+(?:\.[0-9０-９]+)?\s*(?:%|％|倍|[xX]|步|天|分钟|小时|min|万|千|元|款|条|项|处|个|页|次|\+)?)/u) : null;
  const statHero = layout === 'stat' ? (rawLines[0] && Array.from(rawLines[0]).length <= 10 ? rawLines[0] : (statMatch ? statMatch[1] : (items[0]?.label || '01'))) : '';
  const cleanPageSvg = !micro && page.svgArt && (!page.template || page.template === 'auto' || page.template === 'ai-svg')
    ? sanitizeSceneSvg(page.svgArt, { width: dim.width, height: dim.height })
    : '';
  return h('div', {
    style: paletteStyle,
    className: c('live-mock') + ' ' + c('mock-' + layout) + ' ' + c('mock-style-' + preset.id)
      + ' ' + c(isSans ? 'mock-font-sans' : 'mock-font-serif')
      + (pal.dark ? ' ' + c('mock-dark') : ' ' + c('mock-light'))
      + (isWeChat && index === 0 ? ' ' + c('mock-wechat-cover') : '')
      + (isWeChat && index > 0 ? ' ' + c('mock-wechat-fig') : '')
      + (compact ? ' ' + c('mock-compact') : '')
      + (micro ? ' ' + c('mock-micro') : '')
      + (fontScale !== 'normal' ? ' ' + c('mock-scale-' + fontScale) : '')
      + (alignCenter ? ' ' + c('mock-align-center') : ''),
  },
    cleanPageSvg
      ? h('img', { className: c('mock-svg-img'), src: svgToDataUrl(cleanPageSvg), alt: page.heading || '' })
      : h(React.Fragment, null,
          showDecor && h(StyleOrnamentSvg, { kind: preset.ornament }),
          h('div', { className: c('mock-top') },
            !micro && h('span', { className: c('mock-tag') }, pal.custom ? t('customPaletteTitle') : t('style_' + preset.id), ' · ', t('template' + layout[0].toUpperCase() + layout.slice(1))),
            showDecor && h('span', { className: c('mock-folio') }, String(index + 1), '/', String(total || 1))),
          h('div', { className: c('mock-head') },
            h('strong', null, renderMarkedInline(page.heading || (index === 0 ? note?.title : '') || t('page', { number: index + 1 }))),
            h('span', { className: c('mock-rule') })),
          !micro && (page.mediaAssetId
      ? h('div', { className: c('mock-media-frame') + (page.photoStyle ? ' ' + c('mock-photo-' + page.photoStyle) : '') },
          page.photoStyle === 'compare' && page.mediaAssetIdB
            ? h('div', { className: c('mock-media-compare') },
                h('div', { className: c('mock-compare-half') },
                  h('span', { className: c('mock-compare-tag') }, page.photoLabels?.[0] || 'BEFORE'),
                  h('img', { src: assetUrl(page.mediaAssetId), alt: '' })),
                h('div', { className: c('mock-compare-half') },
                  h('span', { className: c('mock-compare-tag') + ' ' + c('mock-compare-tag-after') }, page.photoLabels?.[1] || 'AFTER'),
                  h('img', { src: assetUrl(page.mediaAssetIdB), alt: '' })))
            : h('div', { className: c('mock-media-stage') },
                h('img', { src: assetUrl(page.mediaAssetId), alt: page.heading || '' }),
                page.photoStyle === 'annotate' && h('div', {
                  className: c('mock-callout-box'),
                  style: {
                    left: `${Math.round((page.photoCallout?.x ?? 0.12) * 100)}%`,
                    top: `${Math.round((page.photoCallout?.y ?? 0.18) * 100)}%`,
                    width: `${Math.round((page.photoCallout?.w ?? 0.6) * 100)}%`,
                    height: `${Math.round((page.photoCallout?.h ?? 0.35) * 100)}%`,
                  },
                }, page.photoCallout?.label && h('span', null, page.photoCallout.label))),
          items.length > 0 && h('p', { className: c('mock-media-cap') }, renderMarkedInline(items[0].text)))
      : h('div', { className: c('mock-body') },
          !items.length ? h('p', { className: c('mock-empty') }, t('liveWireframeHint'))
            : layout === 'table' && tableRows.length >= 2
              ? h('div', { className: c('mock-table') },
                  ...tableRows.map((cells, ri) => h('div', { key: ri, className: c('mock-tr') + (ri === 0 ? ' ' + c('mock-tr-head') : '') },
                    ...cells.map((cell, ci) => h('span', { key: ci, className: c('mock-td') }, renderMarkedInline(cell))))))
            : layout === 'stat'
              ? h('div', { className: c('mock-stat-wrap') },
                  h('div', { className: c('mock-stat-hero') },
                    h('strong', { className: c('mock-stat-num') }, statHero),
                    rawLines[1] && h('p', null, renderMarkedInline(rawLines[1]))),
                  rawLines.slice(2, 5).length > 0 && h('div', { className: c('mock-stat-list') },
                    ...rawLines.slice(2, 5).map((ln, i) => h('p', { key: i }, h('span', { className: c('mock-diamond') }, bulletGlyph), renderMarkedInline(ln)))))
            : layout === 'comparison' ? h('div', { className: c('mock-cols') }, ...items.slice(0, 4).map((item, i) => h('div', { key: i, className: c('mock-box') }, item.label && h('b', null, renderMarkedInline(item.label)), h('span', null, renderMarkedInline(item.text)))))
              : layout === 'steps' ? h('ol', { className: c('mock-steps') }, ...items.slice(0, 4).map((item, i) => h('li', { key: i }, h('b', null, String(i + 1).padStart(2, '0')), h('div', null, item.label && h('em', null, renderMarkedInline(item.label)), h('span', null, renderMarkedInline(item.text))))))
                : layout === 'cards' ? h('div', { className: c('mock-cards') }, ...items.slice(0, 4).map((item, i) => h('div', { key: i, className: c('mock-box') + (i === 0 ? ' ' + c('mock-box-lead') : '') }, h('span', { className: c('mock-diamond') }, bulletGlyph), h('div', null, item.label && h('b', null, renderMarkedInline(item.label)), h('span', null, renderMarkedInline(item.text))))))
                  : h('div', { className: c('mock-editorial-lines') }, ...items.slice(0, 4).map((item, i) => h('p', { key: i }, h('span', { className: c('mock-diamond') }, bulletGlyph), item.label && h('b', null, renderMarkedInline(item.label), '：'), renderMarkedInline(item.text))))))),
    !micro && note?.design?.brandMark && h('span', { className: c('mock-brand') }, '● ', note.design.brandMark),
    !micro && h('span', { className: c('mock-badge') }, t('liveWireframe')));
}

const FEATURED_VISUAL_STYLE_IDS = ['apple-bento', 'apple-keynote', 'kinfolk-linen', 'swiss-grid', 'klein-gallery', 'celadon-ink'];

function StylePreviewPanel({ note, active, hoverId, setHoverId, onSelect, onComposeStyle, busy, t }) {
  const [showAllStyles, setShowAllStyles] = useState(() => !FEATURED_VISUAL_STYLE_IDS.includes(active.id));
  const previewStyle = VISUAL_STYLES.find(s => s.id === hoverId) || active;
  const local = isEditorialDesign(note);
  const displayedStyles = showAllStyles ? VISUAL_STYLES : VISUAL_STYLES.filter(s => FEATURED_VISUAL_STYLE_IDS.includes(s.id));
  const hiddenCount = VISUAL_STYLES.length - FEATURED_VISUAL_STYLE_IDS.length;
  return h('div', { className: c('style-preview-panel') },
    h('div', { className: c('style-list'), role: 'radiogroup', 'aria-label': t('styleGalleryTitle') },
      ...displayedStyles.map(preset => {
        const selected = active.id === preset.id;
        return h('button', {
          type: 'button', key: preset.id, role: 'radio', 'aria-checked': selected,
          className: c('style-list-item') + (selected ? ' ' + c('style-list-active') : ''),
          onMouseEnter: () => setHoverId(preset.id),
          onFocus: () => setHoverId(preset.id),
          onClick: () => onSelect(preset.id),
        },
          h('span', { className: c('style-pill-dots'), 'aria-hidden': true },
            h('i', { style: { backgroundColor: preset.palette[0] } }),
            h('i', { style: { backgroundColor: preset.palette[2] } })),
          h('span', { className: c('style-list-copy') },
            h('strong', null, t('style_' + preset.id)),
            h('small', null, t('styleTag_' + preset.id), ' · ', t('lookbookFont_' + (preset.fontKind || 'serif')))),
          selected && h('span', { className: c('style-check') }, h(Icon, { kind: 'check', size: 10 })));
      }),
      hiddenCount > 0 && h('button', {
        type: 'button',
        className: c('text-link-btn'),
        onClick: () => setShowAllStyles(v => !v),
      }, t(showAllStyles ? 'lookbookCollapseStylesBtn' : 'lookbookShowAllStylesBtn', { count: hiddenCount }))),
    h('div', { className: c('style-live-stage') },
      h('div', { className: c('style-live-card') },
        h('img', { className: c('lookbook-sample-img'), src: stylePreviewUrl(previewStyle.id), alt: t('style_' + previewStyle.id) })),
      h('div', { className: c('style-live-foot') },
        h('div', { className: c('poster-swatches') }, ...previewStyle.palette.map((hex, i) => h('i', { key: i, title: hex, style: { backgroundColor: hex } }))),
        local && note?.pages?.length > 0 && onComposeStyle && h(Button, { primary: true, small: true, disabled: busy, onClick: () => onComposeStyle(previewStyle.id) }, h(Icon, { kind: 'spark', size: 12 }), t('editorialAll')))));
}

function StylePopoverTrigger({ note, onSelectStyle, onComposeStyle, busy, t, align = 'left' }) {
  const [open, setOpen] = useState(false);
  const [hoverId, setHoverId] = useState(null);
  const wrapRef = useRef(null);
  const active = resolveVisualStyle(note);
  useEffect(() => { setOpen(false); setHoverId(null); }, [note?.id]);
  useEffect(() => {
    if (!open) return;
    const onDown = e => { if (wrapRef.current && !wrapRef.current.contains(e.target)) setOpen(false); };
    const onKey = e => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('mousedown', onDown); window.removeEventListener('keydown', onKey); };
  }, [open]);
  return h('div', { ref: wrapRef, className: c('style-popover-wrap') },
    h('button', {
      type: 'button',
      className: c('style-trigger') + (open ? ' ' + c('style-trigger-open') : ''),
      'aria-expanded': open,
      onClick: () => { setHoverId(null); setOpen(v => !v); },
    },
      h('span', { className: c('style-pill-dots'), 'aria-hidden': true },
        h('i', { style: { backgroundColor: active.palette[0] } }),
        h('i', { style: { backgroundColor: active.palette[2] } })),
      h('span', null, t('style_' + active.id)),
      h('span', { className: c('style-caret'), 'aria-hidden': true }, open ? '▴' : '▾')),
    open && h('div', { className: c('style-popover') + (align === 'right' ? ' ' + c('style-popover-right') : '') },
      h(StylePreviewPanel, {
        note, active, hoverId, setHoverId, busy, t,
        onComposeStyle: onComposeStyle ? id => { onSelectStyle(id); setOpen(false); onComposeStyle(id); } : null,
        onSelect: id => { onSelectStyle(id); setOpen(false); },
      })));
}

function VisualStyleLookbook({ note, activeSlideIndex = 0, onSelectStyle, onComposePage, onComposeAll, onTestAiPage, imageReady = false, onOpenImageSettings, busy, t }) {
  const [galleryOpen, setGalleryOpen] = useState(false);
  const [mood, setMood] = useState('all');
  const [hoverId, setHoverId] = useState(null);
  const [stageMode, setStageMode] = useState('sample');
  const [zoomStyleId, setZoomStyleId] = useState(null);
  const active = resolveVisualStyle(note);
  const [showAllStyles, setShowAllStyles] = useState(() => !FEATURED_VISUAL_STYLE_IDS.includes(active.id));
  const local = isEditorialDesign(note);
  const hybrid = isHybridDesign(note);
  const hiddenCount = VISUAL_STYLES.length - FEATURED_VISUAL_STYLE_IDS.length;
  const visibleStyles = useMemo(() => (mood === 'all'
    ? (showAllStyles ? VISUAL_STYLES : VISUAL_STYLES.filter(s => FEATURED_VISUAL_STYLE_IDS.includes(s.id)))
    : VISUAL_STYLES.filter(s => s.moodGroup === mood)), [mood, showAllStyles]);
  const focusedStyle = VISUAL_STYLES.find(s => s.id === hoverId) || active;
  const coverRec = useMemo(() => recommendCoverStyle(visibleStyles, note), [visibleStyles, note?.title, note?.body]);
  const safeIdx = note?.pages?.length ? Math.min(note.pages.length - 1, Math.max(0, activeSlideIndex)) : 0;
  const sampleNote = {
    ...(note || {}),
    title: note?.title || '把复杂思考做成杂志级图文系统',
    design: applyVisualStyle(note, focusedStyle.id),
    pages: note?.pages?.length ? note.pages : [{ id: 'sample', heading: '把复杂经验拆成高密度图文分镜', copy: '定位：拒绝流水账与空洞口号\n结构：首屏抛锚点，中段给步骤\n质感：1242×1656 印刷级中文排版', template: 'cover' }],
  };
  const samplePage = sampleNote.pages[safeIdx] || sampleNote.pages[0];
  const zoomedPreset = zoomStyleId ? VISUAL_STYLES.find(s => s.id === zoomStyleId) : null;
  const quickStyles = FEATURED_VISUAL_STYLE_IDS.map(id => VISUAL_STYLES.find(s => s.id === id)).filter(Boolean);

  return h('section', { className: c('style-strip-card') },
    h('button', {
      type: 'button',
      className: c('style-strip-thumb'),
      title: t('lookbookZoomSample'),
      onClick: () => setZoomStyleId(active.id),
    }, h('img', { src: stylePreviewUrl(active.id), alt: t('style_' + active.id) })),
    h('div', { className: c('style-strip-info') },
      h('div', { className: c('style-strip-head') },
        h('strong', null, t('style_' + active.id)),
        h('span', { className: c('badge') }, t('lookbookFont_' + (active.fontKind || 'serif'))),
        h('div', { className: c('poster-swatches'), 'aria-hidden': true }, ...active.palette.map((hex, i) => h('i', { key: i, style: { backgroundColor: hex } })))),
      h('small', null, t('styleDesc_' + active.id))),
    h('div', { className: c('actions') + ' ' + c('style-strip-actions') },
      h(Button, { small: true, subtle: true, onClick: () => setGalleryOpen(true) },
        h(Icon, { kind: 'design', size: 13 }), t('lookbookOpenGalleryBtn', { count: FEATURED_VISUAL_STYLE_IDS.length }))),
    h('div', { className: c('style-quick-strip'), role: 'radiogroup', 'aria-label': t('quickStylesLabel') },
      h('small', { className: c('muted') }, t('quickStylesLabel')),
      ...quickStyles.map(preset => {
        const selected = active.id === preset.id;
        return h('button', {
          type: 'button',
          key: preset.id,
          role: 'radio',
          'aria-checked': selected,
          className: c('style-quick-pill') + (selected ? ' ' + c('style-quick-pill-active') : ''),
          onClick: () => onSelectStyle(preset.id),
        },
          h('i', { className: c('style-quick-dot'), style: { backgroundColor: preset.palette[2] || preset.palette[0] }, 'aria-hidden': true }),
          h('span', null, t('style_' + preset.id)));
      })),

    galleryOpen && h(RootModalPortal, {
      open: true,
      onEscape: () => setGalleryOpen(false),
      render: () => h('div', {
        className: c('lightbox') + ' ' + c('prose-modal-backdrop'),
        role: 'dialog', 'aria-modal': true, 'aria-label': t('lookbookTitle'),
        onClick: e => { if (e.target === e.currentTarget) setGalleryOpen(false); },
      },
      h('div', { className: c('prose-modal-card') + ' ' + c('lookbook-modal-card') },
        h('header', { className: c('prose-modal-head') },
          h('div', { className: c('prose-modal-title-group') },
            h(Icon, { kind: 'design', size: 16 }),
            h('strong', null, t('lookbookTitle')),
            h('span', { className: c('badge') }, t('style_' + active.id), ' · ', t('lookbookFont_' + (active.fontKind || 'serif')))),
          h('div', { className: c('prose-modal-controls') },
            h('div', { className: c('segmented-mini'), role: 'tablist' },
            ...[['all', t(showAllStyles ? 'styleMood_all' : 'lookbookFeaturedBadge', { count: VISUAL_STYLES.length })], ['apple-studio', t('styleMood_apple-studio')], ['dark-avant', t('styleMood_dark-avant')], ['editorial-paper', t('styleMood_editorial-paper')], ['oriental-luxury', t('styleMood_oriental-luxury')]].map(([id, label]) =>
              h('button', { type: 'button', key: id, 'aria-pressed': mood === id, onClick: () => setMood(id) }, label))),
            mood === 'all' && hiddenCount > 0 && h(Button, { small: true, subtle: true, onClick: () => setShowAllStyles(v => !v) }, t(showAllStyles ? 'lookbookCollapseStylesBtn' : 'lookbookShowAllStylesBtn', { count: hiddenCount })),
            h(Button, { small: true, subtle: true, 'aria-label': t('proseModalClose'), onClick: () => setGalleryOpen(false) }, h(Icon, { kind: 'close', size: 15 })))),
        h('div', { className: c('detail-modal-body') + ' ' + c('lookbook-modal-body') },
          h('div', { className: c('lookbook-body') },
            h('div', { className: c('lookbook-grid'), role: 'radiogroup', 'aria-label': t('lookbookTitle') },
              ...visibleStyles.map(preset => {
                const selected = active.id === preset.id;
                const styleScore = coverRec.scores[preset.id] || 80;
                const isRecommended = coverRec.bestStyleId === preset.id;
                return h('button', {
                  type: 'button', key: preset.id, role: 'radio', 'aria-checked': selected,
                  className: c('lookbook-card') + (selected ? ' ' + c('lookbook-card-active') : '') + (isRecommended ? ' ' + c('lookbook-card-recommended') : ''),
                  onMouseEnter: () => setHoverId(preset.id),
                  onMouseLeave: () => setHoverId(prev => prev === preset.id ? null : prev),
                  onFocus: () => setHoverId(preset.id),
                  onClick: () => onSelectStyle(preset.id),
                },
                  h('div', { className: c('lookbook-thumb') },
                    h('img', { src: stylePreviewUrl(preset.id), alt: t('style_' + preset.id), loading: 'lazy' }),
                    isRecommended && h('span', { className: c('lookbook-recommended-pill') }, h(Icon, { kind: 'spark', size: 10 }), t('lookbookRecommendedBadge', { score: styleScore })),
                    selected && h('span', { className: c('lookbook-selected-pill') }, h(Icon, { kind: 'check', size: 11 }))),
                  h('div', { className: c('lookbook-card-meta') },
                    h('strong', null, t('style_' + preset.id)),
                    h('small', null, t('styleTag_' + preset.id), ' · ', t('lookbookScoreLabel', { score: styleScore }))));
              })),
            h('aside', { className: c('lookbook-stage') },
              h('div', { className: c('row') },
                h('div', { className: c('segmented-mini') },
                  h('button', { type: 'button', 'aria-pressed': stageMode === 'sample', onClick: () => setStageMode('sample') }, t('lookbookTabSample')),
                  h('button', { type: 'button', 'aria-pressed': stageMode === 'live', onClick: () => setStageMode('live') }, t('lookbookTabLive'))),
                h('div', { className: c('poster-swatches') }, ...focusedStyle.palette.map((hex, i) => h('i', { key: i, title: hex, style: { backgroundColor: hex } })))),
              h('div', { className: c('lookbook-stage-frame') },
                stageMode === 'sample'
                  ? h('button', {
                      type: 'button',
                      className: c('lookbook-zoom-btn'),
                      title: t('lookbookZoomSample'),
                      onClick: () => setZoomStyleId(focusedStyle.id),
                    },
                      h('img', { className: c('lookbook-sample-img'), src: stylePreviewUrl(focusedStyle.id), alt: t('style_' + focusedStyle.id) }),
                      h('span', { className: c('lookbook-zoom-badge') }, h(Icon, { kind: 'zoom', size: 12 }), t('zoomImage')))
                  : h('div', { className: c('lookbook-live-wrap') },
                      h(LivePageMockup, { page: samplePage, index: safeIdx, total: sampleNote.pages.length, note: sampleNote, t, compact: true }))),
              h('div', { className: c('lookbook-stage-info') },
                h('strong', null, t('style_' + focusedStyle.id), ' · ', t('lookbookFont_' + (focusedStyle.fontKind || 'serif'))),
                h('small', null, t('styleDesc_' + focusedStyle.id)))))),
        h('footer', { className: c('prose-modal-foot') },
          h('small', { className: c('muted') }, t('lookbookSub')),
          h('div', { className: c('actions') },
            note?.pages?.length > 0 && (local
              ? h(React.Fragment, null,
                  onComposePage && h(Button, { small: true, disabled: busy, onClick: () => { if (focusedStyle.id !== active.id) onSelectStyle(focusedStyle.id); setGalleryOpen(false); onComposePage(); } }, h(Icon, { kind: 'design', size: 13 }), t('lookbookApplyPageBtn')),
                  onComposeAll && h(Button, { primary: true, small: true, disabled: busy, onClick: () => { if (focusedStyle.id !== active.id) onSelectStyle(focusedStyle.id); setGalleryOpen(false); onComposeAll(); } }, h(Icon, { kind: 'spark', size: 13 }), t('lookbookApplyAllBtn', { count: note.pages.length })))
              : imageReady
                ? onTestAiPage && h(Button, { primary: true, small: true, disabled: busy, onClick: () => { if (focusedStyle.id !== active.id) onSelectStyle(focusedStyle.id); setGalleryOpen(false); onTestAiPage(); } }, h(Icon, { kind: 'images', size: 13 }), t('lookbookTestAiCoverBtn'))
                : onOpenImageSettings && h(Button, { small: true, onClick: () => { setGalleryOpen(false); onOpenImageSettings(); } }, h(Icon, { kind: 'settings', size: 13 }), t('goSettings'))),
            h(Button, { small: true, subtle: true, onClick: () => setGalleryOpen(false) }, t('proseModalClose')))))),
    }),

    zoomedPreset && h(RootModalPortal, {
      open: true,
      onEscape: () => setZoomStyleId(null),
      render: () => h('div', {
        className: c('lightbox'), role: 'dialog', 'aria-modal': true, 'aria-label': t('style_' + zoomedPreset.id),
        onClick: e => { if (e.target === e.currentTarget) setZoomStyleId(null); },
      },
        h('div', { className: c('lightbox-card') },
          h('div', { className: c('lightbox-head') },
            h('strong', null, t('style_' + zoomedPreset.id), ' · ', t('styleDesc_' + zoomedPreset.id)),
            h(Button, { small: true, subtle: true, 'aria-label': t('closeLightbox'), title: t('closeLightbox'), onClick: () => setZoomStyleId(null) }, h(Icon, { kind: 'close', size: 15 }))),
          h('div', { className: c('lightbox-stage') },
            h('img', { src: stylePreviewUrl(zoomedPreset.id), alt: t('style_' + zoomedPreset.id) })))),
    }));
}

function CollapsibleStyleBar(props) {
  return h(VisualStyleLookbook, props);
}

function ImagePreview({ page, index = 0, total = 1, note, t, compact = false, local = false, onZoom }) {
  const id = page.assetId || page.rawAssetId;
  const [failed, setFailed] = useState(false);
  const [selfZoom, setSelfZoom] = useState(false);
  useEffect(() => { setFailed(false); setSelfZoom(false); }, [id]);
  const isWeChat = note?.platform === 'wechat';
  const ratioClass = isWeChat ? ' ' + c(index === 0 ? 'image-preview-wc-cover' : 'image-preview-wc-fig') : '';
  return h('div', { className: c('image-preview') + (compact ? ' ' + c('compact-preview') : '') + ratioClass },
    id && !failed
      ? h('button', {
          type: 'button',
          className: c('image-trigger'),
          title: t('zoomImage'),
          onClick: e => {
            e.stopPropagation();
            if (onZoom) onZoom(index);
            else setSelfZoom(true);
          },
        },
          h('img', { src: assetUrl(id), alt: page.heading || t('composedImage'), loading: 'lazy', onError: () => setFailed(true) }),
          h('span', { className: c('image-zoom-hint') }, h(Icon, { kind: 'zoom', size: 13 }), t('zoomImage')))
      : failed
        ? h('div', { className: c('image-empty') }, h(Icon, { kind: 'images', size: 24 }), h('strong', null, t('imageFailed')))
        : h(LivePageMockup, { page, index, total, note, t, compact }),
    id && !failed && h('span', { className: c('image-label') }, t(page.assetId ? 'composedImage' : 'rawImage')),
    selfZoom && h(LightboxModal, { pages: [page], index: 0, note, t, onClose: () => setSelfZoom(false), onSelect: () => {} }));
}

function LightboxModal({ pages, index, note, t, onClose, onSelect }) {
  const [actualSize, setActualSize] = useState(false);
  useEffect(() => setActualSize(false), [index]);
  useEffect(() => {
    const onKey = event => {
      if (event.key === 'ArrowLeft' && index > 0) onSelect(index - 1);
      if (event.key === 'ArrowRight' && index < pages.length - 1) onSelect(index + 1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [index, pages.length]);
  const page = pages[index];
  if (!page) return null;
  const id = page.assetId || page.rawAssetId;
  return h(RootModalPortal, {
    open: true,
    onEscape: onClose,
    render: () => h('div', { className: c('lightbox'), role: 'dialog', 'aria-modal': true, 'aria-label': page.heading || t('previewTitle'), onClick: e => { if (e.target === e.currentTarget) onClose(); } },
      h('div', { className: c('lightbox-card') },
        h('header', { className: c('lightbox-head') },
          h('div', null,
            h('span', { className: c('badge') }, String(index + 1).padStart(2, '0'), ' / ', String(pages.length).padStart(2, '0')),
            h('strong', null, page.heading || t('page', { number: index + 1 }))),
          h('div', { className: c('actions') },
            id && h('a', { className: c('button') + ' ' + c('small'), href: assetUrl(id), download: `slide-${index + 1}.png` }, h(Icon, { kind: 'download', size: 14 }), t('downloadSlidePng')),
            id && h(Button, { small: true, primary: actualSize, onClick: () => setActualSize(v => !v) }, h(Icon, { kind: 'zoom', size: 14 }), t(actualSize ? 'fitToWindow' : 'viewFullImage')),
            h(Button, { small: true, 'aria-label': t('closeLightbox'), onClick: onClose }, h(Icon, { kind: 'close', size: 15 })))),
        h('div', { className: c('lightbox-stage') },
          h(Button, { small: true, className: c('lightbox-nav'), disabled: index <= 0, 'aria-label': t('prevPage'), onClick: () => onSelect(index - 1) }, h(Icon, { kind: 'left', size: 18 })),
          h('div', { className: c('lightbox-media') + (actualSize ? ' ' + c('lightbox-actual') : '') },
            id ? h('img', {
                src: assetUrl(id),
                alt: page.heading || t('composedImage'),
                title: t(actualSize ? 'fitToWindow' : 'viewFullImage'),
                onClick: () => setActualSize(v => !v),
              })
              : h(LivePageMockup, { page, index, total: pages.length, note, t })),
          h(Button, { small: true, className: c('lightbox-nav'), disabled: index >= pages.length - 1, 'aria-label': t('nextPage'), onClick: () => onSelect(index + 1) }, h(Icon, { kind: 'right', size: 18 }))),
        h('footer', { className: c('lightbox-caption') },
          pages.length > 1 && h('div', { className: c('carousel-dots') }, ...pages.map((p, i) => h('button', { type: 'button', key: p.id || i, 'aria-pressed': i === index, 'aria-label': t('page', { number: i + 1 }), onClick: () => onSelect(i) }))),
          page.copy && h('p', null, page.copy)))),
  });
}

function stripProseLead(raw = '', maxChars = 150) {
  const cleaned = String(raw || '')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/^>\s*/gm, '')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/[*_`=~]+/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return '';
  const chars = Array.from(cleaned);
  return chars.length > maxChars ? chars.slice(0, maxChars).join('') + '…' : cleaned;
}

function buildWeChatImageUrls(pages) {
  const urls = {};
  (Array.isArray(pages) ? pages : []).forEach((p, idx) => {
    const aid = p?.assetId || p?.rawAssetId;
    if (aid) {
      const url = assetUrl(aid);
      if (p.id) urls[p.id] = url;
      urls[idx] = url;
    }
  });
  return urls;
}

function ArticlePreviewModal({
  open,
  onClose,
  initialMode = 'read',
  platform = 'xiaohongshu',
  title = '',
  titles = [],
  digest = '',
  author = '',
  body = '',
  topics = [],
  pages = [],
  design = null,
  account = null,
  updatedAt = null,
  editable = false,
  dirty = false,
  saving = false,
  canUndo = false,
  canRedo = false,
  onChangeBody,
  onChangeTitle,
  onChangeTheme,
  onUndo,
  onRedo,
  onSave,
  beforeTitle = '',
  beforeBody = '',
  beforePages = [],
  onCopyRich,
  onCopyPlain,
  onDeAi,
  onAdopt,
  adoptDisabled = false,
  adoptLabel = '',
  busy = false,
  badgeText = '',
  t,
  onNotify,
}) {
  const isWeChat = platform === 'wechat';
  const [tab, setTab] = useState(initialMode);
  const [widthMode, setWidthMode] = useState('wide');
  const [localTheme, setLocalTheme] = useState(() => resolveWeChatTheme(design?.wechatTheme).id);
  const [copyState, setCopyState] = useState('idle');
  const [wechatCopyStatus, setWechatCopyStatus] = useState('');
  const editorRef = useRef(null);
  const paperRef = useRef(null);

  useEffect(() => {
    if (open) {
      setTab(initialMode);
      setLocalTheme(resolveWeChatTheme(design?.wechatTheme).id);
      setCopyState('idle');
      setWechatCopyStatus('');
    }
  }, [open, initialMode, design?.wechatTheme]);

  useEffect(() => {
    if (!open) return;
    const onKey = e => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's' && editable && onSave) {
        e.preventDefault();
        void onSave();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, editable, onClose, onSave]);

  const canDiff = !!(beforeBody && beforeBody !== body) || !!(beforeTitle && beforeTitle !== title);
  const bodyLen = textCount(body);
  const rhythm = useMemo(() => (open ? bodyRhythmMetrics(body) : { readSeconds: 0 }), [open, body]);
  const readLabel = rhythm.readSeconds >= 90
    ? t('readTimeMin', { count: Math.round(rhythm.readSeconds / 60) })
    : rhythm.readSeconds > 0 ? t('readTimeSec', { count: rhythm.readSeconds }) : '';
  const chapters = useMemo(() => (open && isWeChat ? extractWeChatChapters(body) : []), [open, isWeChat, body]);
  const activeThemeId = editable ? resolveWeChatTheme(design?.wechatTheme).id : localTheme;
  const imageUrls = useMemo(() => (open && isWeChat ? buildWeChatImageUrls(pages) : {}), [open, isWeChat, pages]);
  const pseudoNote = useMemo(() => ({ title, digest, author, body, topics, pages, design: { ...(design || {}), wechatTheme: activeThemeId }, updatedAt }), [title, digest, author, body, topics, pages, design, activeThemeId, updatedAt]);
  const wechatHtml = useMemo(() => (open && isWeChat && body?.trim()
    ? renderWeChatArticleHtml(pseudoNote, { themeId: activeThemeId, layoutId: design?.textLayout, account, imageUrls, includeTitleHeader: false, includeDigestBox: false })
    : ''), [open, isWeChat, body, pseudoNote, activeThemeId, design?.textLayout, account, imageUrls]);
  const tingfengCheck = useMemo(() => (open && isWeChat && wechatHtml ? validateWeChatHtmlFragment(wechatHtml) : null), [open, isWeChat, wechatHtml]);

  if (!open) return null;
  const exportMobilePreview = () => {
    if (!wechatHtml) return;
    const html = wrapWeChatMobilePreview(
      renderWeChatArticleHtml(pseudoNote, { themeId: activeThemeId, layoutId: design?.textLayout, account, imageUrls, includeTitleHeader: true, includeDigestBox: true }),
      title || '公众号预览',
    );
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${String(title || 'wechat-preview').replace(/[\\/:*?"<>|]+/g, '').slice(0, 32) || 'wechat-preview'}-preview.html`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  };
  const authorLine = author || account?.signature || account?.name || t(isWeChat ? 'platformWechat' : 'feedAuthorFallback');

  const insertSyntax = (kind, extraArg = null) => {
    if (!onChangeBody) return;
    const el = editorRef.current;
    const raw = String(body || '');
    const s = el && typeof el.selectionStart === 'number' ? el.selectionStart : raw.length;
    const end = el && typeof el.selectionEnd === 'number' ? el.selectionEnd : raw.length;
    const sel = raw.slice(s, end);
    const needLead = s > 0 && raw[s - 1] !== '\n' ? '\n\n' : '';
    let rep = '';
    if (kind === 'h2') rep = `${needLead}## ${sel || '章节标题'}\n\n`;
    else if (kind === 'h3') rep = `${needLead}### ${sel || '小节标题'}\n\n`;
    else if (kind === 'figure' && Number.isFinite(Number(extraArg))) {
      const figNum = Number(extraArg);
      const figPage = pages[figNum];
      const cap = (figPage?.heading || `图 ${figNum}`).replace(/[\[\]]/g, '').trim();
      rep = `${needLead}![${cap}](slide:${figNum + 1})\n\n`;
    } else {
      rep = wcRichSnippet(kind, sel, needLead);
    }
    onChangeBody(raw.slice(0, s) + rep + raw.slice(end));
    setTimeout(() => { try { el?.focus(); el?.setSelectionRange(s + rep.length, s + rep.length); } catch {} }, 15);
  };

  const scrollToHeading = idx => {
    const container = paperRef.current;
    if (!container) return;
    const h2s = container.querySelectorAll('h2');
    if (h2s[idx]) h2s[idx].scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const jumpEditorChapter = ch => {
    const el = editorRef.current;
    if (!el || !ch) return;
    try {
      el.focus();
      el.setSelectionRange(ch.start, Math.min(el.value.length, ch.start + ch.heading.length + 3));
      const ratio = el.value.length > 0 ? ch.start / el.value.length : 0;
      el.scrollTop = Math.max(0, Math.round(el.scrollHeight * ratio) - 48);
    } catch {}
  };

  const handleCopy = async () => {
    try {
      if (isWeChat && onCopyRich) {
        const result = await onCopyRich(pseudoNote, activeThemeId);
        setCopyState(result ? 'ok' : 'fail');
        setWechatCopyStatus(wechatCopyMessage(result, t));
      } else if (onCopyPlain) {
        await onCopyPlain();
        setCopyState('ok');
      } else {
        await navigator.clipboard?.writeText(body || '');
        setCopyState('ok');
        onNotify?.(t('toastCopied'));
      }
    } catch { setCopyState('fail'); }
    setTimeout(() => setCopyState('idle'), 2000);
  };

  const effectiveTab = (tab === 'edit' && !editable) ? 'read' : (tab === 'diff' && !canDiff) ? 'read' : tab;

  return h(RootModalPortal, {
    open: true,
    onEscape: onClose,
    render: () => h('div', {
      className: c('lightbox') + ' ' + c('prose-modal-backdrop'),
      role: 'dialog',
      'aria-modal': true,
      'aria-label': title || t('openProseModalBtn'),
      onClick: e => { if (e.target === e.currentTarget) onClose(); },
    },
    h('div', { className: c('prose-modal-card') },
      h('header', { className: c('prose-modal-head') },
        h('div', { className: c('prose-modal-title-group') },
          h('span', { className: c('platform-pill') + ' ' + c('platform-pill-' + (isWeChat ? 'wechat' : 'xhs')) }, badgeText || t(isWeChat ? 'platformWechat' : 'platformXhs')),
          h('strong', null, title || t('untitled')),
          h('small', { className: c('muted') },
            t('chars', { count: bodyLen }),
            readLabel ? ' · ' + readLabel : '',
            chapters.length > 0 ? ` · ${chapters.length} 节` : '')),
        h('div', { className: c('prose-modal-controls') },
          (editable || canDiff) && h('div', { className: c('segmented-mini') },
            h('button', { type: 'button', 'aria-pressed': effectiveTab === 'read', onClick: () => setTab('read') }, t('proseModalTabRead')),
            editable && h('button', { type: 'button', 'aria-pressed': effectiveTab === 'edit', onClick: () => setTab('edit') }, t('proseModalTabEdit')),
            canDiff && h('button', { type: 'button', 'aria-pressed': effectiveTab === 'diff', onClick: () => setTab('diff') }, t('proseModalTabDiff'))),
          effectiveTab === 'read' && h('div', { className: c('segmented-mini') },
            h('button', { type: 'button', 'aria-pressed': widthMode === 'wide', onClick: () => setWidthMode('wide') }, t('proseModalWidthWide')),
            h('button', { type: 'button', 'aria-pressed': widthMode === 'phone', onClick: () => setWidthMode('phone') }, t('proseModalWidthPhone'))),
          h(Button, { small: true, subtle: true, 'aria-label': t('proseModalClose'), onClick: onClose }, h(Icon, { kind: 'close', size: 15 })))),

      effectiveTab === 'read' && isWeChat && h('div', { className: c('prose-modal-subbar') },
        h('div', { className: c('wc-theme-dots-bar'), role: 'radiogroup', 'aria-label': t('wechatThemeTitle') },
          ...WECHAT_THEMES.map(theme => h('button', {
            type: 'button', key: theme.id, role: 'radio', 'aria-checked': activeThemeId === theme.id,
            className: c('wc-theme-dot') + (activeThemeId === theme.id ? ' ' + c('wc-theme-dot-active') : ''),
            onClick: () => { setLocalTheme(theme.id); onChangeTheme?.(theme.id); },
          },
            h('i', { style: { backgroundColor: theme.swatches[1] } }),
            h('span', null, t('wcTheme_' + theme.id))))),
        tingfengCheck && h('span', {
          className: c('badge') + ' ' + c(tingfengCheck.passed ? 'status-completed' : 'status-awaiting-confirm'),
          title: tingfengCheck.passed
            ? `${tingfengCheck.tagCount} tags · ${tingfengCheck.imageCount} images`
            : [...tingfengCheck.errors, ...tingfengCheck.warnings].join('\n'),
        }, h(Icon, { kind: tingfengCheck.passed ? 'check' : 'alert', size: 11 }), tingfengCheck.passed
          ? t('tingfengCheckPass')
          : t('tingfengCheckWarn', { errors: tingfengCheck.errors.length, warnings: tingfengCheck.warnings.length }))),

      effectiveTab === 'edit' && editable && h('div', { className: c('prose-modal-subbar') },
        isWeChat
          ? h('div', { className: c('md-toolbar'), role: 'toolbar', 'aria-label': t('bodyLabel') },
              ...[['h2', 'mdH2Btn'], ['h3', 'mdH3Btn'], ['quote', 'mdQuoteBtn'], ['hl', 'mdHlBtn'], ['bold', 'mdBoldBtn'], ['ul', 'wcFmtUnderline'], ['tag', 'wcFmtTag'], ['table', 'wcInsertTableBtn']].map(([k, lbl]) =>
                h('button', { type: 'button', key: k, className: c('md-tool-btn'), onClick: () => insertSyntax(k) }, t(lbl))),
              h('select', {
                className: c('md-tool-select'), 'aria-label': t('wcToolbarBlockLabel'), value: '',
                onChange: e => { if (e.target.value) insertSyntax(e.target.value); },
              },
                h('option', { value: '' }, '+ ', t('wcToolbarBlockLabel')),
                ...WC_BLOCK_PRESETS.map(bk => h('option', { key: bk, value: bk }, t('wcBlock_' + bk)))),
              pages.length > 1 && h('select', {
                className: c('md-tool-select'), 'aria-label': t('wcInsertFigureBtn'), value: '',
                onChange: e => { if (e.target.value) insertSyntax('figure', Number(e.target.value)); },
              },
                h('option', { value: '' }, '+ ', t('wcInsertFigureBtn')),
                ...pages.slice(1).map((p, i) => h('option', { key: p.id || i, value: String(i + 1) }, `${t('wechatFigureRole', { number: i + 1 })} · ${(p.heading || '').slice(0, 14)}`))))
          : h('small', { className: c('muted') }, t('bodyLabel')),
        h('div', { className: c('actions') },
          onUndo && h('button', { type: 'button', className: c('icon-btn'), disabled: !canUndo, title: t('undo'), 'aria-label': t('undo'), onClick: onUndo }, h(Icon, { kind: 'undo', size: 13 })),
          onRedo && h('button', { type: 'button', className: c('icon-btn'), disabled: !canRedo, title: t('redo'), 'aria-label': t('redo'), onClick: onRedo }, h(Icon, { kind: 'redo', size: 13 })))),

      h('div', { className: c('prose-modal-stage') + (effectiveTab === 'read' && widthMode === 'wide' && chapters.length >= 2 ? ' ' + c('prose-modal-has-toc') : '') },
        effectiveTab === 'read' && widthMode === 'wide' && chapters.length >= 2 && h('aside', { className: c('prose-modal-toc') },
          h('small', { className: c('eyebrow') }, t('wcTocTitle')),
          ...chapters.map((ch, idx) => h('button', { type: 'button', key: ch.index + ':' + idx, onClick: () => scrollToHeading(idx) },
            h('span', null, String(ch.index).padStart(2, '0')),
            h('b', null, ch.shortTitle)))),

        effectiveTab === 'read' && h('div', { className: c('prose-modal-scroll'), ref: paperRef },
          h('article', { className: c('prose-paper') + ' ' + c(widthMode === 'phone' ? 'prose-paper-phone' : 'prose-paper-wide') },
            h('header', { className: c('prose-paper-head') },
              h('h1', null, title || t('untitled')),
              h('div', { className: c('prose-paper-meta') },
                isWeChat && h('span', { className: c('wc-origin-tag') }, '原创'),
                h('strong', null, authorLine),
                h('span', null, new Date(updatedAt || Date.now()).toLocaleDateString()),
                readLabel && h('span', null, '· ', readLabel)),
              digest?.trim() && h('p', { className: c('prose-paper-digest') }, digest)),
            !body?.trim()
              ? h('p', { className: c('muted') + ' ' + c('prose-paper-empty') }, t('proseModalEmptyBody'))
              : isWeChat
                ? h('div', { className: c('wc-reader-body') + ' ' + c('prose-paper-wechat'), dangerouslySetInnerHTML: { __html: wechatHtml } })
                : h('div', { className: c('prose-paper-plain') },
                    ...String(body).split(/\n{2,}/).filter(Boolean).map((para, i) => h('p', { key: i }, para))),
            topics?.length > 0 && h('div', { className: c('prose-paper-topics') }, ...topics.map(tag => h('span', { key: tag }, '#' + tag))),
            titles?.length > 1 && h('details', { className: c('prose-paper-alts') },
              h('summary', null, t('candidateAltTitlesToggle', { count: titles.length })),
              h('ul', null, ...titles.map((alt, i) => h('li', { key: i }, alt)))))),

        effectiveTab === 'edit' && editable && h('div', { className: c('prose-modal-editor-wrap') },
          onChangeTitle && h('input', {
            className: c('prose-modal-title-input'),
            value: title, maxLength: 500, placeholder: t('untitled'),
            onChange: e => onChangeTitle(e.target.value),
          }),
          chapters.length >= 2 && h('div', { className: c('prose-modal-edit-toc') },
            ...chapters.map((ch, idx) => h('button', { type: 'button', key: idx, className: c('quick-chip'), onClick: () => jumpEditorChapter(ch) },
              String(ch.index).padStart(2, '0'), ' ', ch.shortTitle.slice(0, 14)))),
          h('textarea', {
            ref: editorRef,
            className: c('prose-modal-textarea'),
            value: body, maxLength: 200000,
            placeholder: t('proseModalEmptyBody'),
            onChange: e => onChangeBody?.(e.target.value),
          })),

        effectiveTab === 'diff' && canDiff && h('div', { className: c('prose-modal-diff-wrap') },
          beforeTitle !== title && h('div', { className: c('diff-block') },
            h('strong', null, t('titleLabel')),
            h('div', { className: c('comparison-pair') },
              h('div', { className: c('diff-pane-old') }, h('small', null, t('writingBefore')), h('p', null, beforeTitle || t('writingComparisonEmpty'))),
              h('div', { className: c('diff-pane-new') }, h('small', null, t('writingAfter')), h('p', null, title || t('writingComparisonEmpty'))))),
          beforeBody !== body && h('div', { className: c('diff-block') },
            h('div', { className: c('row') },
              h('strong', null, t('bodyLabel')),
              h('small', null, `${textCount(beforeBody)} → ${textCount(body)} 字`)),
            h('div', { className: c('comparison-pair') },
              h('div', { className: c('diff-pane-old') }, h('small', null, t('writingBefore')), h('p', { className: c('prose') }, beforeBody || t('writingComparisonEmpty'))),
              h('div', { className: c('diff-pane-new') }, h('small', null, t('writingAfter')), h('p', { className: c('prose') }, body || t('writingComparisonEmpty'))))),
          pages?.length > 0 && pages.map((page, idx) => {
            const prev = beforePages?.find(p => p.id === page.id) || beforePages?.[idx];
            if (prev && prev.heading === page.heading && prev.copy === page.copy) return null;
            return h('div', { key: page.id || idx, className: c('diff-block') },
              h('strong', null, t('page', { number: idx + 1 })),
              h('div', { className: c('comparison-pair') },
                h('div', { className: c('diff-pane-old') }, h('small', null, t('writingBefore')), h('h4', null, prev?.heading || '—'), h('p', { className: c('prose') }, prev?.copy || t('writingComparisonEmpty'))),
                h('div', { className: c('diff-pane-new') }, h('small', null, t('writingAfter')), h('h4', null, page.heading || '—'), h('p', { className: c('prose') }, page.copy || t('writingComparisonEmpty')))));
          }))),

      h('footer', { className: c('prose-modal-foot') },
        isWeChat && wechatCopyStatus && h('p', { className: c('wechat-copy-status'), role: 'status' }, wechatCopyStatus),
        h('div', { className: c('prose-modal-foot-meta') },
          rhythm.paragraphCount > 0 && h('span', null, t('paragraphsCount', { count: rhythm.paragraphCount })),
          editable && h('span', { className: c('muted') }, rhythm.paragraphCount > 0 ? '· ' : '', t(saving ? 'saving' : dirty ? 'unsaved' : 'saved'))),
        h('div', { className: c('actions') },
          isWeChat && h(WeChatFigureDownloads, { note: pseudoNote, t }),
          isWeChat && body?.trim() && onDeAi && h(Button, {
            small: true, subtle: true, disabled: busy,
            onClick: () => { onDeAi(); onClose(); },
          }, h(Icon, { kind: 'wand', size: 13 }), t('wcDeAiBtn')),
          isWeChat && body?.trim() && h(Button, {
            small: true, subtle: true,
            onClick: exportMobilePreview,
          }, h(Icon, { kind: 'download', size: 13 }), t('exportMobilePreviewBtn')),
          body?.trim() && h(Button, {
            small: true, subtle: !!(onAdopt || (editable && dirty)),
            onClick: () => void handleCopy(),
          }, h(Icon, { kind: copyState === 'ok' ? 'check' : 'copy', size: 13 }), t(copyState === 'ok' ? 'copied' : copyState === 'fail' ? 'copyFailed' : isWeChat ? 'copyWeChatHtmlBtn' : 'copyAll')),
          editable && onSave && (dirty || saving) && h(Button, {
            small: true, primary: true, disabled: saving,
            onClick: () => void onSave(),
          }, h(Icon, { kind: 'check', size: 13 }), t(saving ? 'saving' : 'save')),
          onAdopt && h(Button, {
            small: true, primary: true, className: c('confirm-cta'), disabled: adoptDisabled,
            onClick: async () => { await onAdopt(); onClose(); },
          }, h(Icon, { kind: 'check', size: 14 }), adoptLabel || t('adopt')))))),
  });
}

function Progress({ run, t, awaitingAdoption = false, state = null }) {
  const progress = Math.min(100, Math.max(0, Number(run.progress) || 0));
  const writing = run.writing;
  const calls = writing?.calls ?? 0;
  const topRoute = run.modelSelection ? `${run.modelSelection.provider || ''}/${run.modelSelection.model || ''}` : '';
  const telemetryNode = writing && h('div', { className: c('writing-telemetry') },
    h('div', { className: c('call-meter') },
      h('div', { className: c('row') }, h('small', null, t('writingCalls', { count: calls })), h('small', { className: c('badge') }, t('writingState_' + writing.state))),
      h('div', { className: c('call-segments'), 'aria-hidden': true }, ...Array.from({ length: 7 }, (_, i) => h('i', { key: i, className: i < calls ? c('seg-used') : '' })))),
    writing.steps?.length > 0 && h('ol', { className: c('stage-flow') }, ...writing.steps.map((step, index) => {
      const session = writing.sessions?.find(item => item.id === step.sessionId) || writing.sessions?.filter(item => item.step === step.key).at(-1);
      const supersededRetry = step.status === 'failed' && writing.steps.slice(index + 1).some(later => later.key === step.key && later.status === 'completed');
      const stepRoute = session ? `${session.provider || ''}/${session.model || ''}` : '';
      const showStepModel = !!(session && (!topRoute || stepRoute !== topRoute));
      const metaParts = [
        showStepModel ? `${session.provider} / ${session.model}` : '',
        session?.reasoningEffort ? t('writingReasoningEffort', { effort: session.reasoningEffort }) : '',
      ].filter(Boolean);
      return h('li', { key: step.key + ':' + index, className: c(supersededRetry ? 'status-retried' : 'status-' + step.status) },
        h('span', { className: c('step-node'), 'aria-hidden': true }, step.status === 'completed' ? h(Icon, { kind: 'check', size: 11 }) : supersededRetry ? h(Icon, { kind: 'refresh', size: 10 }) : step.status === 'failed' ? h(Icon, { kind: 'close', size: 11 }) : h('i')),
        h('div', { className: c('step-body') },
          h('div', { className: c('row') },
            h('strong', null, t(writingStepKeys[step.key] || step.key)),
            h('small', null, supersededRetry ? t('writingStepRetried') : t(step.status), !supersededRetry && step.attempt > 1 ? ' · ' + t('writingAttempt', { count: step.attempt }) : '')),
          metaParts.length > 0 && h('small', { className: c('muted') }, metaParts.join(' · '))));
    })));
  const isDone = run.status === 'completed' && !activeRun(run);
  const showProgressMessage = !!(run.message && !(run.status === 'failed' && run.error));
  const health = classifyTaskHealth(run);
  const showHealthBanner = activeRun(run) || run.status === 'awaiting-confirm' || run.status === 'failed' || writing?.state === 'blocked';
  return h('div', { className: c('run-progress'), role: 'status', 'aria-live': 'polite' },
    showHealthBanner && h(TaskHealthBanner, { task: run, health, t, settings: state?.settings, catalog: state?.connectionCatalog }),
    h('div', { className: c('row') },
      h('span', { className: c('badge') + ' ' + c('status-' + (awaitingAdoption ? 'awaiting-confirm' : run.status)) }, activeRun(run) && h('i', { className: c('pulse-dot') }), t(awaitingAdoption ? 'candidateAwaitingAdoption' : run.status)),
      h('span', { className: c('muted') }, t('progress', { count: Math.round(progress) }))),
    h('div', { className: c('progress-track'), role: 'progressbar', 'aria-valuenow': Math.round(progress), 'aria-valuemin': 0, 'aria-valuemax': 100 },
      h('span', { className: c('progress-bar') + ' ' + c('status-' + run.status), style: { width: progress + '%' } })),
    showProgressMessage && h('p', null, isImageRun(run) && run.status === 'completed' ? t(run.adopted ? 'imageResultAppliedMessage' : 'imageResultPendingMessage') : localizeRunMessage(run.message, t)),
    run.newsSearch && h('p', { className: c('muted') }, t(
      run.newsSearch.status === 'found' && !run.newsSearch.count ? 'newsSearchFoundWithoutCount' : 'newsSearch_' + run.newsSearch.status,
      { count: run.newsSearch.count })),
    !isDone && run.modelSelection && h('div', { className: c('meta-chips') }, h('span', { className: c('chip') }, t('model'), ' · ', run.modelSelection.provider, ' / ', run.modelSelection.model)),
    writing && (isDone
      ? h('details', { className: c('compact-disclosure') },
          h('summary', null, t('writingCalls', { count: calls }), run.modelSelection ? ` · ${run.modelSelection.model}` : ''),
          h('div', { className: c('compact-disclosure-body') }, telemetryNode))
      : telemetryNode));
}

function LocalDiagnostics({ report, t, onFixSuggestion, busy }) {
  const groups = groupWritingDiagnostics(report), counts = writingDiagnosticCounts(report);
  const passed = report.local?.passed ?? 0, total = report.local?.total ?? 0;
  const tone = counts.block > 0 ? 'error' : counts.warn > 0 ? 'warn' : 'success';
  return h('section', { className: c('writing-local') },
    h('div', { className: c('diag-hero') },
      h(ProgressRing, { value: passed, max: total || 1, size: 58, stroke: 5, tone, label: `${passed}/${total}` }),
      h('div', { className: c('diag-hero-copy') },
        h('h4', null, t('writingLocal')),
        h('p', { className: c('muted') }, t('writingLocalCount', { passed, total })))),
    h('div', { className: c('diag-kpis') }, ...['block', 'warn', 'info'].map(severity => h('div', { key: severity, className: c('diag-kpi') + ' ' + c('kpi-' + severity) + (counts[severity] > 0 ? ' ' + c('kpi-nonzero') : '') },
      h('strong', null, counts[severity]),
      h('span', null, t('writingGroup_' + severity))))),
    ...['block', 'warn', 'info'].map(severity => h('details', { key: severity, className: c('diagnostic-group') + ' ' + c('diagnostic-' + severity), open: severity !== 'info' && groups[severity].length > 0 },
      h('summary', null, h('span', null, t('writingGroup_' + severity)), h('span', { className: c('badge') }, groups[severity].length)),
      h('p', { className: c('muted') }, t('writingGroupHelp_' + severity)),
      groups[severity].length > 0 && h('ul', null, ...groups[severity].map((issue, index) => h('li', { key: issue.id + ':' + index },
        h('div', { className: c('row') },
          h('strong', null, issue.field),
          onFixSuggestion && severity !== 'info' && h(Button, {
            small: true, subtle: true, disabled: busy,
            onClick: () => onFixSuggestion(`请修复规则检查问题（字段：${issue.field}）：${issue.message}${issue.excerpt ? `\n原文摘录：${issue.excerpt}` : ''}`),
          }, h(Icon, { kind: 'wand', size: 12 }), t('fixThisIssue'))),
        h('p', null, issue.message),
        issue.excerpt && h('blockquote', null, issue.excerpt)))))));
}

function EditorialFindings({ report, t, onFixSuggestion, onFillCopilot, busy }) {
  const checks = report.editorial?.checks || [];
  const [selectedCriterion, setSelectedCriterion] = useState(null);
  const actionable = checks.filter(check => check.status !== 'pass' && (check.fix || check.evidence));
  const fixAll = () => {
    const prompt = buildFixInstructionFromReport(report, key => t('criterion_' + key));
    if (prompt && onFixSuggestion) onFixSuggestion(prompt);
  };
  return h('section', { className: c('writing-editorial') },
    h('div', { className: c('row') },
      h('div', null, h('h4', null, t('editorialMatrixTitle')), h('small', { className: c('muted') }, t('writingEditorial'))),
      onFixSuggestion && actionable.length > 0 && h(Button, { primary: true, small: true, disabled: busy, onClick: fixAll }, h(Icon, { kind: 'wand', size: 13 }), t('fixAllFindings', { count: actionable.length }))),
    h('p', { className: c('muted') }, t('writingEditorialLimit')),
    report.editorial?.summary && h('p', { className: c('editorial-summary-box') }, report.editorial.summary),
    checks.length > 0 && h('div', { className: c('editorial-matrix') }, ...checks.map(check => {
      const iconKind = check.status === 'pass' ? 'check' : check.status === 'revise' ? 'alert' : 'info';
      const hasDetail = !!(check.evidence || check.fix);
      const focused = selectedCriterion === check.criterion;
      const fixPrompt = buildFixInstructionFromCheck(check, t('criterion_' + check.criterion));
      return h('article', { key: check.criterion, className: c('matrix-card') + ' ' + c('finding-' + check.status) + (focused ? ' ' + c('matrix-focused') : ''), role: 'button', tabIndex: 0, onClick: () => setSelectedCriterion(check.criterion), onKeyDown: e => { if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); setSelectedCriterion(check.criterion); } } },
        h('div', { className: c('matrix-head') },
          h('span', { className: c('matrix-icon') }, h(Icon, { kind: iconKind, size: 13 })),
          h('strong', null, t('criterion_' + check.criterion))),
        h('span', { className: c('matrix-status') }, t('finding_' + check.status)),
        hasDetail && h('details', { open: check.status !== 'pass' || focused },
          h('summary', null, t('inspectRun')),
          check.evidence && h('blockquote', null, check.evidence),
          check.fix && h('p', null, h('strong', null, t('writingFix'), ' · '), check.fix),
          check.status !== 'pass' && (onFixSuggestion || onFillCopilot) && h('div', { className: c('finding-actions'), onClick: e => e.stopPropagation() },
            onFixSuggestion && h(Button, { primary: true, small: true, disabled: busy, onClick: () => onFixSuggestion(fixPrompt) }, h(Icon, { kind: 'wand', size: 12 }), t('fixThisFinding')),
            onFillCopilot && h(Button, { small: true, subtle: true, onClick: () => onFillCopilot(fixPrompt) }, h(Icon, { kind: 'create', size: 12 }), t('fillIntoCopilot')))));
    })));
}

function RevisionComparison({ run, t }) {
  const comparison = writingRevisionComparison(run);
  if (comparison.status === 'none') return null;
  const labels = { title: 'titleLabel', titles: 'titleOptions', body: 'bodyLabel', topics: 'topicsLabel', heading: 'pageHeading', copy: 'pageCopy' };
  return h('div', { className: c('revision-comparison') },
    comparison.status !== 'available' && h('p', { className: c(comparison.status === 'not-applied' ? 'notice' : 'muted') }, t('writingComparison_' + comparison.status)),
    comparison.status === 'available' && h('details', null,
      h('summary', null, t('writingComparison', { count: comparison.fields.length })),
      h('p', { className: c('muted') }, t('writingComparisonScope')),
      h('div', { className: c('comparison-delta') },
        h('small', null, t('repairDeltaLabel')),
        h('div', { className: c('delta-chips') }, ...['block', 'warn', 'info'].map(key => {
          const before = comparison.beforeCounts[key];
          const after = comparison.afterCounts ? comparison.afterCounts[key] : '—';
          return h('span', { key, className: c('delta-chip') + ' ' + c('kpi-' + key) }, t('writingGroup_' + key), ' ', before, ' → ', after);
        })),
        !comparison.afterCounts && h('small', { className: c('muted') }, t('writingComparisonReportUnavailable'))),
      !comparison.fields.length && h('p', { className: c('muted') }, t('writingComparisonUnchanged')),
      h('div', { className: c('comparison-fields') }, ...comparison.fields.map(field => h('details', { key: field.key, className: c('comparison-field') },
        h('summary', null, field.pageId ? t('writingComparisonPage', { id: field.pageId, field: t(labels[field.field]) }) : t(labels[field.field])),
        h('div', { className: c('comparison-pair') }, ...['before', 'after'].map(side => h('section', { key: side }, h('h4', null, t(side === 'before' ? 'writingBefore' : 'writingAfter')), h('p', { className: c('comparison-text'), tabIndex: 0 }, field[side] || t('writingComparisonEmpty'))))))))),
    comparison.status === 'not-applied' && run.writing.revision.beforeReport && h('details', null, h('summary', null, t('writingInitialFindings')), h('p', { className: c('muted') }, t('writingDiagnosticCounts', comparison.beforeCounts)), h(LocalDiagnostics, { report: run.writing.revision.beforeReport, t }), h(EditorialFindings, { report: run.writing.revision.beforeReport, t })));
}

function QualityReportModal({ open, initialTab = 'editorial', onClose, run, entry, t, onFixSuggestion, onFillCopilot, busy }) {
  const [tab, setTab] = useState(initialTab);
  useEffect(() => {
    if (!open) return;
    setTab(run?.writing?.report ? initialTab : 'plan');
  }, [open, initialTab, run?.id]);
  if (!open || !run?.writing) return null;
  const writing = run.writing;
  const { plan, report } = writing;
  const liveSources = Array.isArray(writing.liveSources) ? writing.liveSources : [];
  const passed = report?.local?.passed ?? 0;
  const total = report?.local?.total ?? 0;
  const blocked = writingBlocked(run);
  const limitations = [...new Set([...(report?.limitations || []), ...(writing.warnings || [])])];

  return h(RootModalPortal, {
    open: true,
    onEscape: onClose,
    render: () => h('div', {
      className: c('lightbox') + ' ' + c('prose-modal-backdrop'),
      role: 'dialog', 'aria-modal': true, 'aria-label': t('qualityReportBtn'),
      onClick: e => { if (e.target === e.currentTarget) onClose(); },
    },
    h('div', { className: c('prose-modal-card') + ' ' + c('quality-modal-card') },
      h('header', { className: c('prose-modal-head') },
        h('div', { className: c('prose-modal-title-group') },
          h('strong', null, t('qualityReportBtn')),
          writing.recipeId && h('span', { className: c('badge') }, t('recipe_' + writing.recipeId)),
          liveSources.length > 0 && h('span', { className: c('badge') + ' ' + c('status-completed') }, t('liveSourcesBadge', { count: liveSources.length }))),
        h('div', { className: c('prose-modal-controls') },
          h('div', { className: c('segmented-mini') },
            report && h('button', { type: 'button', 'aria-pressed': tab === 'editorial', onClick: () => setTab('editorial') }, t('qualityTabEditorial')),
            report && h('button', { type: 'button', 'aria-pressed': tab === 'local', onClick: () => setTab('local') }, t('qualityTabLocal', { passed, total })),
            h('button', { type: 'button', 'aria-pressed': tab === 'plan', onClick: () => setTab('plan') }, t('qualityTabPlan'))),
          h(Button, { small: true, subtle: true, 'aria-label': t('proseModalClose'), onClick: onClose }, h(Icon, { kind: 'close', size: 15 })))),

      h('div', { className: c('quality-modal-body') },
        tab === 'editorial' && report && h(React.Fragment, null,
          (blocked || writingNeedsReview(run)) && h('div', { className: c('notice') },
            h('p', null, t(blocked ? 'writingBlocked' : 'writingHumanReview')),
            writingAdoptionReasons(run).length > 0 && h('ul', null, ...writingAdoptionReasons(run).map(reason => h('li', { key: reason.key }, t(reason.key, reason))))),
          h(EditorialFindings, {
            report, t, busy,
            onFixSuggestion: onFixSuggestion ? prompt => { onFixSuggestion(prompt); onClose(); } : null,
            onFillCopilot: onFillCopilot ? prompt => { onFillCopilot(prompt); onClose(); } : null,
          })),

        tab === 'local' && report && h(React.Fragment, null,
          h(LocalDiagnostics, {
            report, t, busy,
            onFixSuggestion: onFixSuggestion ? prompt => { onFixSuggestion(prompt); onClose(); } : null,
          }),
          h(RevisionComparison, { run, t })),

        tab === 'plan' && h('div', { className: c('quality-plan-stack') },
          liveSources.length > 0 && h('section', { className: c('live-sources-box') },
            h('strong', null, h(Icon, { kind: 'orbit', size: 14 }), ' ', t('liveSourcesBadge', { count: liveSources.length })),
            h('ul', { className: c('live-sources-list') }, ...liveSources.map((src, idx) => h('li', { key: idx },
              h('div', { className: c('live-source-meta') },
                src.publishedAt && h('span', { className: c('badge') }, src.publishedAt),
                h('small', null, src.source)),
              safeHref(src.url)
                ? h('a', { href: safeHref(src.url), target: '_blank', rel: 'noopener noreferrer' }, src.title, ' ↗')
                : h('span', null, src.title))))),
          plan && h('div', { className: c('plan-grid') }, ...['reader', 'situation', 'problem', 'promise', 'boundary'].map(key => h('div', { key, className: c('plan-cell') }, h('small', null, t('plan_' + key)), h('p', null, plan[key] || '—')))),
          plan?.sections?.length > 0 && h('details', { className: c('compact-disclosure') },
            h('summary', null, t('outline'), ' · ', plan.sections.length),
            h('ol', { className: c('writing-outline') }, ...plan.sections.map((section, idx) => h('li', { key: section.id },
              h('strong', null, String(idx + 1).padStart(2, '0'), ' · ', section.heading),
              h('p', null, section.keyPoint))))),
          limitations.length > 0 && h('details', { className: c('compact-disclosure') },
            h('summary', null, t('writingLimitations')),
            h('div', { className: c('compact-disclosure-body') },
              h('ul', null, ...limitations.map((limit, idx) => h('li', { key: idx }, limit))))),
          h('details', { className: c('compact-disclosure') },
            h('summary', null, t('writingDiagnostics')),
            h('div', { className: c('compact-disclosure-body') },
              h('code', null, run.id),
              run.error && h('pre', null, JSON.stringify(run.error, null, 2)),
              h('pre', null, JSON.stringify({ state: writing.state, calls: writing.calls, repairCount: writing.repairCount, steps: writing.steps, sessions: writing.sessions }, null, 2)))))),

      h('footer', { className: c('prose-modal-foot') },
        h('small', { className: c('muted') }, report?.checkedAt ? t('writingCheckedAt', { time: new Date(report.checkedAt).toLocaleString() }) : ''),
        h(Button, { small: true, subtle: true, onClick: onClose }, t('proseModalClose'))))),
  });
}

function WritingChecks({ run, entry, t, onFixSuggestion, onFillCopilot, busy }) {
  const [reportTab, setReportTab] = useState(null);
  useEffect(() => { setReportTab(null); }, [run?.id]);
  const writing = run.writing;
  if (!writing) return null;
  const { report } = writing;
  const liveSources = Array.isArray(writing.liveSources) ? writing.liveSources : [];
  if (!report && !writing.plan && liveSources.length === 0) return null;
  const blocked = writingBlocked(run);
  const counts = report ? writingDiagnosticCounts(report) : { block: 0, warn: 0, info: 0 };
  const passed = report?.local?.passed ?? 0;
  const total = report?.local?.total ?? 0;
  const actionable = (report?.editorial?.checks || []).filter(check => check.status !== 'pass' && (check.fix || check.evidence));
  const fixAll = () => {
    const prompt = report ? buildFixInstructionFromReport(report, key => t('criterion_' + key)) : '';
    if (prompt && onFixSuggestion) onFixSuggestion(prompt);
  };
  const summaryText = !report
    ? (liveSources.length > 0 ? '' : t('writingReportPending'))
    : blocked
      ? t('qualitySummaryBlock', { blocks: Math.max(1, counts.block) })
      : (counts.warn > 0 || actionable.length > 0)
        ? t('qualitySummaryWarn', { passed, total, issues: counts.warn + actionable.length })
        : t('qualitySummaryPass', { passed, total });
  const toneClass = !report
    ? 'quality-tone-ok'
    : blocked ? 'quality-tone-error' : (counts.warn > 0 || actionable.length > 0) ? 'quality-tone-warn' : 'quality-tone-ok';

  return h('section', { className: c('quality-compact-bar') + ' ' + c(toneClass) },
    h('div', { className: c('quality-compact-main') },
      summaryText && h(React.Fragment, null,
        h('i', { className: c('conn-dot') + ' ' + c(blocked ? 'conn-err' : (counts.warn > 0 || actionable.length > 0) ? 'conn-warn' : 'conn-ok') }),
        h('span', null, summaryText)),
      liveSources.length > 0 && h('button', { type: 'button', className: c('badge') + ' ' + c('status-completed') + ' ' + c('badge-btn'), onClick: () => setReportTab('plan') }, h(Icon, { kind: 'orbit', size: 11 }), t('liveSourcesBadge', { count: liveSources.length }))),
    h('div', { className: c('actions') },
      onFixSuggestion && actionable.length > 0 && h(Button, { small: true, subtle: true, disabled: busy, onClick: fixAll }, h(Icon, { kind: 'wand', size: 12 }), t('fixAllFindings', { count: actionable.length })),
      h(Button, { small: true, subtle: true, onClick: () => setReportTab(report ? 'editorial' : 'plan') }, t('qualityReportBtn'))),
    h(QualityReportModal, { open: !!reportTab, initialTab: reportTab || 'editorial', onClose: () => setReportTab(null), run, entry, t, onFixSuggestion, onFillCopilot, busy }));
}

function ImageResultActions({ run, entry, state, model, t, gallery = false }) {
  const [resultZoomIdx, setResultZoomIdx] = useState(null);
  useEffect(() => setResultZoomIdx(null), [run?.id]);
  const pages = imageResultPages(run);
  if (!pages.length) return null;
  const adopted = !!run.adopted, dirty = entry?.dirty || entry?.saving;
  const stale = !!entry && run.baseRevision !== undefined && run.baseRevision !== entry.note.revision;
  return h('section', { className: c('image-result') + (adopted ? ' ' + c('image-result-done') : ''), 'aria-label': t(adopted ? 'imageResultApplied' : 'imageResultTitle', { count: pages.length }) },
    h('div', { className: c('row') },
      h('strong', null, !adopted && h('i', { className: c('pulse-dot') + ' ' + c('dot-completed') }), h(Icon, { kind: adopted ? 'check' : 'images', size: 16 }), t(adopted ? 'imageResultApplied' : 'imageResultTitle', { count: pages.length })),
      !adopted && h(Button, { primary: true, className: c('confirm-cta'), disabled: dirty || stale || state.pending['adopt:' + run.id], onClick: () => void (model.adoptAndComposeImages ? model.adoptAndComposeImages(run.id) : model.adopt(run.id)) }, h(Icon, { kind: 'check', size: 16 }), t(state.pending['adopt:' + run.id] ? 'imageResultApplying' : 'imageResultAdopt'))),
    h('p', { className: c('muted') }, t(adopted ? 'imageResultAppliedMessage' : 'imageResultHelp')),
    !adopted && dirty && h('p', { className: c('notice') }, t('dirtyCandidate')),
    !adopted && stale && h('p', { className: c('notice') }, t('candidateConflict')),
    gallery && h('details', { open: true }, h('summary', null, t('imageResultPreview', { count: pages.length })),
      h('div', { className: c('image-result-grid') }, ...pages.map((page, idx) => h('article', { key: page.id || idx }, h(ImagePreview, { page, index: idx, total: pages.length, note: entry?.note, t, compact: true, onZoom: setResultZoomIdx }), h('small', null, page.heading))))),
    resultZoomIdx !== null && h(LightboxModal, { pages, index: resultZoomIdx, note: entry?.note, t, onClose: () => setResultZoomIdx(null), onSelect: setResultZoomIdx }));
}

function DesignSummary({ design, t }) {
  if (!design) return null;
  const swatches = extractPaletteSwatches(design.palette);
  return h('div', { className: c('design-summary-card') },
    h('div', { className: c('design-summary-row') },
      h('div', null, h('small', null, t('style')), h('p', null, design.style || '—')),
      h('div', null, h('small', null, t('template')), h('span', { className: c('badge') }, design.template || '—'))),
    swatches.length > 0 && h('div', { className: c('palette-bar') },
      h('small', null, t('paletteVisual')),
      h('div', { className: c('swatch-list') }, ...swatches.map((swatch, index) => h('span', { key: swatch.raw + index, className: c('swatch-chip') },
        swatch.color && h('i', { className: c('swatch-dot'), style: { backgroundColor: swatch.color }, 'aria-hidden': true }),
        h('span', null, swatch.raw))))));
}

function ModeSelector({ mode, onChange, t }) {
  const options = [
    { id: HYBRID_TEMPLATE, title: 'modeHybridShort', badge: 'modeHybridBadge', help: 'hybridModeHelp', icon: 'spark' },
    { id: EDITORIAL_TEMPLATE, title: 'modeLocalShort', badge: 'modeLocalBadge', help: 'editorialModeHelp', icon: 'design' },
    { id: NATIVE_TEMPLATE, title: 'modeNativeShort', badge: 'modeNativeBadge', help: 'nativeModeHelp', icon: 'images' },
  ];
  const active = options.find(item => item.id === mode) || options[0];
  return h('div', { className: c('mode-selector') },
    h('span', { className: c('field-label') }, t('renderMode')),
    h('div', { className: c('mode-cards'), role: 'radiogroup', 'aria-label': t('renderMode') }, ...options.map(item => h('button', {
      type: 'button', key: item.id, role: 'radio', 'aria-checked': mode === item.id,
      className: c('mode-card') + (mode === item.id ? ' ' + c('mode-card-active') : ''),
      onClick: () => onChange(item.id),
    },
      h('div', { className: c('row') }, h(Icon, { kind: item.icon, size: 15 }), h('span', { className: c('badge') }, t(item.badge))),
      h('strong', null, t(item.title))))),
    h('p', { className: c('muted') }, t(active.help)));
}

function ReviewSummary({ review, t, onFixSuggestion, onFillCopilot, busy }) {
  const [detailOpen, setDetailOpen] = useState(false);
  if (!review) return null;
  const issues = review.issues || [];
  const hasOverflow = issues.length > 2 || textCount(review.summary) > 120;
  const renderIssueRow = (issue, index, inModal = false) => h('li', { key: index },
    h('span', null, issue),
    (onFixSuggestion || onFillCopilot) && h('div', { className: c('actions') },
      onFixSuggestion && h(Button, { small: true, subtle: true, disabled: busy, onClick: () => { if (inModal) setDetailOpen(false); onFixSuggestion(`请按这条审稿意见修改：${issue}`); } }, h(Icon, { kind: 'wand', size: 12 }), t('fixThisIssue')),
      onFillCopilot && h(Button, { small: true, subtle: true, onClick: () => { if (inModal) setDetailOpen(false); onFillCopilot(`请按这条审稿意见修改：${issue}`); } }, h(Icon, { kind: 'create', size: 12 }), t('fillIntoCopilot'))));
  return h('div', { className: c('review-summary') },
    h('div', { className: c('row'), style: { width: '100%' } },
      h('p', { className: hasOverflow ? c('review-summary-clamp') : undefined }, review.summary),
      h('div', { className: c('actions') },
        hasOverflow && h(Button, { small: true, subtle: true, onClick: () => setDetailOpen(true) }, h(Icon, { kind: 'review', size: 13 }), t('openReviewDetailModalBtn', { count: issues.length })),
        onFixSuggestion && issues.length > 0 && h(Button, {
          primary: true, small: true, disabled: busy,
          onClick: () => onFixSuggestion('请按以下审稿问题逐项修改正文和图页：\n' + issues.map((item, i) => `${i + 1}. ${item}`).join('\n')),
        }, h(Icon, { kind: 'wand', size: 13 }), t('fixAllFindings', { count: issues.length })))),
    issues.length ? h('ul', { className: c('review-issue-list') }, ...issues.slice(0, 2).map((issue, index) => renderIssueRow(issue, index, false)))
      : h('p', { className: c('success') }, h(Icon, { kind: 'check', size: 14 }), t('reviewClear')),
    detailOpen && h(RootModalPortal, {
      open: true,
      onEscape: () => setDetailOpen(false),
      render: () => h('div', {
        className: c('lightbox') + ' ' + c('prose-modal-backdrop'),
        role: 'dialog', 'aria-modal': true, 'aria-label': t('openReviewDetailModalBtn', { count: issues.length }),
        onClick: e => { if (e.target === e.currentTarget) setDetailOpen(false); },
      },
      h('div', { className: c('prose-modal-card') + ' ' + c('detail-modal-card') },
        h('header', { className: c('prose-modal-head') },
          h('div', { className: c('prose-modal-title-group') },
            h(Icon, { kind: 'review', size: 15 }),
            h('strong', null, t('openReviewDetailModalBtn', { count: issues.length }))),
          h(Button, { small: true, subtle: true, 'aria-label': t('proseModalClose'), onClick: () => setDetailOpen(false) }, h(Icon, { kind: 'close', size: 15 }))),
        h('div', { className: c('detail-modal-body') },
          review.summary && h('div', { className: c('prompt-card') }, h('p', { className: c('prose') }, review.summary)),
          issues.length > 0 && h('ul', { className: c('review-issue-list') }, ...issues.map((issue, index) => renderIssueRow(issue, index, true)))),
        h('footer', { className: c('prose-modal-foot') },
          h('span', null),
          h('div', { className: c('actions') },
            onFixSuggestion && issues.length > 0 && h(Button, { primary: true, small: true, disabled: busy, onClick: () => { setDetailOpen(false); onFixSuggestion('请按以下审稿问题逐项修改正文和图页：\n' + issues.map((item, i) => `${i + 1}. ${item}`).join('\n')); } }, h(Icon, { kind: 'wand', size: 13 }), t('fixAllFindings', { count: issues.length })),
            h(Button, { small: true, subtle: true, onClick: () => setDetailOpen(false) }, t('proseModalClose')))))),
    }));
}

const STRUCTURED_CHART_LAYOUTS = new Set(['bar', 'trend', 'donut', 'timeline', 'flow', 'stat', 'comparison', 'table', 'quote']);

function parseStructuredChartRows(layout, copy) {
  const lines = String(copy || '').replace(/\r\n?/g, '\n').split('\n').map(l => l.replace(/^[-*•\s]+/, '').trim()).filter(Boolean);
  if (layout === 'quote') {
    const q = parseQuoteCard(copy) || { quote: lines.join('\n'), attribution: '', takeaway: '' };
    return { quote: q.quote, attribution: q.attribution, takeaway: q.takeaway };
  }
  if (layout === 'bar' || layout === 'trend' || layout === 'donut') {
    const parsed = parseChartSeries(copy);
    if (parsed?.items?.length) return parsed.items.map(it => ({ c1: it.label, c2: it.rawValue, c3: it.note || '' }));
    return lines.slice(0, 6).map(line => {
      const idx = line.search(/[：:]/u);
      return idx > 0 ? { c1: line.slice(0, idx).trim(), c2: line.slice(idx + 1).trim(), c3: '' } : { c1: line, c2: '', c3: '' };
    });
  }
  if (layout === 'stat') {
    const parsed = parseMultiStats(copy);
    if (parsed?.length) return parsed.map(st => ({ c1: st.value, c2: st.label, c3: st.note || '' }));
    return lines.slice(0, 4).map(line => {
      const cols = line.split(/[|｜]/).map(s => s.trim());
      return cols.length >= 2 ? { c1: cols[0], c2: cols[1], c3: cols[2] || '' } : { c1: line, c2: '', c3: '' };
    });
  }
  if (layout === 'timeline') {
    const parsed = parseTimelineItems(copy);
    if (parsed?.length) return parsed.map(nd => ({ c1: nd.marker, c2: nd.title, c3: nd.detail || '' }));
    return lines.slice(0, 5).map(line => ({ c1: '', c2: line, c3: '' }));
  }
  if (layout === 'flow') {
    const parsed = parseFlowSteps(copy);
    if (parsed?.nodes?.length) return parsed.nodes.map(nd => ({ c1: nd.title, c2: nd.detail || '', c3: '' }));
    return lines.slice(0, 5).map(line => ({ c1: line, c2: '', c3: '' }));
  }
  if (layout === 'comparison') {
    return lines.slice(0, 6).map(line => {
      const col = line.search(/[：:]/u);
      const dim = col > 0 && col <= 14 ? line.slice(0, col).trim() : '';
      const rest = dim ? line.slice(col + 1).trim() : line;
      const vs = rest.split(/\s*(?:vs\.?|VS\.?|｜|\||对比|而非)\s*/u).map(s => s.trim());
      return { c1: dim, c2: vs[0] || '', c3: vs.slice(1).join(' / ') || '' };
    });
  }
  if (layout === 'table') {
    return lines.filter(l => !/^\|?\s*:?-{2,}:?\s*\|/.test(l)).slice(0, 6).map(line => {
      const cols = line.replace(/^[|｜]|[|｜]$/g, '').split(/[|｜]/).map(s => s.trim());
      return { c1: cols[0] || '', c2: cols[1] || '', c3: cols[2] || '' };
    });
  }
  return [];
}

function serializeStructuredChartRows(layout, data) {
  if (layout === 'quote') {
    return [
      String(data.quote || '').trim(),
      String(data.attribution || '').trim() ? `—— ${String(data.attribution).trim()}` : '',
      String(data.takeaway || '').trim(),
    ].filter(Boolean).join('\n');
  }
  const rows = (Array.isArray(data) ? data : []).filter(r => (r.c1 || r.c2 || r.c3 || '').trim());
  if (layout === 'bar' || layout === 'trend' || layout === 'donut') {
    return rows.map(r => {
      const a = (r.c1 || '').trim(), b = (r.c2 || '').trim(), d = (r.c3 || '').trim();
      if (!a && !b) return '';
      return d ? `${a}：${b}（${d}）` : `${a}：${b}`;
    }).filter(Boolean).join('\n');
  }
  if (layout === 'stat') {
    return rows.map(r => [r.c1, r.c2, r.c3].map(v => (v || '').trim()).filter(Boolean).join(' | ')).filter(Boolean).join('\n');
  }
  if (layout === 'timeline') {
    return rows.map(r => {
      const a = (r.c1 || '').trim(), b = (r.c2 || '').trim(), d = (r.c3 || '').trim();
      const head = a ? `${a}：${b}` : b;
      return d ? `${head}，${d}` : head;
    }).filter(Boolean).join('\n');
  }
  if (layout === 'flow') {
    return rows.map(r => {
      const a = (r.c1 || '').trim(), b = (r.c2 || '').trim();
      return b ? `${a}：${b}` : a;
    }).filter(Boolean).join('\n');
  }
  if (layout === 'comparison') {
    return rows.map(r => {
      const dim = (r.c1 || '').trim(), l = (r.c2 || '').trim(), rt = (r.c3 || '').trim();
      const body = rt ? `${l} vs ${rt}` : l;
      return dim ? `${dim}：${body}` : body;
    }).filter(Boolean).join('\n');
  }
  if (layout === 'table') {
    const useThird = rows.some(r => (r.c3 || '').trim());
    return rows.map(r => (useThird ? [r.c1, r.c2, r.c3] : [r.c1, r.c2]).map(v => (v || '').trim()).join(' | ')).filter(Boolean).join('\n');
  }
  return '';
}

function SlideChartCopyEditor({ page, index, note, local, inputRef, onChange, onWrapHighlight, t }) {
  const layout = index === 0 ? 'cover' : nativeLayout(note || { pages: [] }, page);
  const supportsTable = index > 0 && STRUCTURED_CHART_LAYOUTS.has(layout);
  const [editorMode, setEditorMode] = useState('raw');
  const [tableRows, setTableRows] = useState(() => [{ c1: '', c2: '', c3: '' }, { c1: '', c2: '', c3: '' }]);
  const [quoteData, setQuoteData] = useState(() => ({ quote: '', attribution: '', takeaway: '' }));
  useEffect(() => {
    if (!supportsTable) setEditorMode('raw');
  }, [supportsTable, page.id]);
  useEffect(() => {
    if (editorMode !== 'table' || !supportsTable) return;
    if (layout === 'quote') {
      setQuoteData(parseStructuredChartRows('quote', page.copy));
    } else {
      const parsed = parseStructuredChartRows(layout, page.copy);
      setTableRows(parsed.length ? parsed : [{ c1: '', c2: '', c3: '' }, { c1: '', c2: '', c3: '' }]);
    }
  }, [editorMode, page.id, layout]);

  const colConfig = {
    bar: ['chartColLabel', 'chartColValue', 'chartColNote'],
    trend: ['chartColTime', 'chartColValue', 'chartColNote'],
    donut: ['chartColCategory', 'chartColShare', 'chartColNote'],
    stat: ['chartColMetric', 'chartColDesc', 'chartColNote'],
    timeline: ['chartColTime', 'chartColEvent', 'chartColImpact'],
    flow: ['chartColStage', 'chartColAction'],
    comparison: ['chartColDim', 'chartColLeft', 'chartColRight'],
    table: ['chartCol1', 'chartCol2', 'chartCol3'],
  };

  const rows = tableRows;
  const cols = colConfig[layout] || [];
  const maxRows = layout === 'stat' ? 4 : layout === 'timeline' || layout === 'flow' ? 5 : 6;

  const updateRow = (rowIdx, field, value) => {
    const next = rows.map((r, i) => i === rowIdx ? { ...r, [field]: value } : r);
    setTableRows(next);
    onChange(serializeStructuredChartRows(layout, next));
  };
  const addRow = () => {
    if (!rows || rows.length >= maxRows) return;
    setTableRows([...rows, { c1: '', c2: '', c3: '' }]);
  };
  const removeRow = rowIdx => {
    if (!rows || rows.length <= 1) return;
    const next = rows.filter((_, i) => i !== rowIdx);
    setTableRows(next);
    onChange(serializeStructuredChartRows(layout, next));
  };
  const updateQuote = patch => {
    const next = { ...quoteData, ...patch };
    setQuoteData(next);
    onChange(serializeStructuredChartRows('quote', next));
  };

  return h('div', { className: c('field') },
    h('div', { className: c('field-top') },
      h('span', { className: c('field-label') }, t('pageCopy')),
      h('div', { className: c('actions') },
        supportsTable && h('div', { className: c('segmented-mini') },
          h('button', { type: 'button', 'aria-pressed': editorMode === 'table', onClick: () => setEditorMode('table') }, t('chartEditorTable')),
          h('button', { type: 'button', 'aria-pressed': editorMode === 'raw', onClick: () => setEditorMode('raw') }, t('chartEditorRaw'))),
        local && editorMode === 'raw' && h('button', { type: 'button', className: c('hl-mark-btn'), title: t('highlightMarkHint'), onClick: onWrapHighlight }, t('highlightMarkBtn')),
        h('small', null, t('chars', { count: textCount(page.copy) })))),
    supportsTable && editorMode === 'table'
      ? (layout === 'quote'
          ? h('div', { className: c('chart-table-editor') },
              h('textarea', {
                rows: 3, value: quoteData.quote, placeholder: t('chartQuotePlaceholder'),
                onChange: e => updateQuote({ quote: e.target.value }),
              }),
              h('div', { className: c('chart-quote-meta') },
                h('input', {
                  value: quoteData.attribution, placeholder: t('chartQuoteAttrPlaceholder'),
                  onChange: e => updateQuote({ attribution: e.target.value }),
                }),
                h('input', {
                  value: quoteData.takeaway, placeholder: t('chartQuoteNotePlaceholder'),
                  onChange: e => updateQuote({ takeaway: e.target.value }),
                })))
          : h('div', { className: c('chart-table-editor') },
              h('div', { className: c('chart-table-head') + (cols.length === 2 ? ' ' + c('chart-table-2col') : '') },
                ...cols.map(k => h('small', { key: k }, t(k))),
                h('span', null)),
              ...rows.map((row, ri) => h('div', { key: ri, className: c('chart-table-row') + (cols.length === 2 ? ' ' + c('chart-table-2col') : '') + (layout === 'table' && ri === 0 ? ' ' + c('chart-table-header-row') : '') },
                h('input', { value: row.c1, placeholder: t(cols[0]), onChange: e => updateRow(ri, 'c1', e.target.value) }),
                h('input', { value: row.c2, placeholder: t(cols[1]), onChange: e => updateRow(ri, 'c2', e.target.value) }),
                cols.length === 3 && h('input', { value: row.c3, placeholder: t(cols[2]), onChange: e => updateRow(ri, 'c3', e.target.value) }),
                h('button', { type: 'button', className: c('icon-btn'), disabled: rows.length <= 1, 'aria-label': t('deleteRow'), onClick: () => removeRow(ri) }, h(Icon, { kind: 'close', size: 12 })))),
              rows.length < maxRows && h(Button, { small: true, subtle: true, onClick: addRow }, h(Icon, { kind: 'plus', size: 12 }), t('chartAddRow'))))
      : h(React.Fragment, null,
          h('textarea', {
            ref: inputRef,
            rows: 4, value: page.copy, maxLength: 20000,
            onChange: e => onChange(e.target.value),
          }),
          local && h('small', { className: c('muted') }, t('highlightMarkHint'))),
    h(BudgetMeter, { count: textCount(page.copy), limit: index === 0 ? 60 : (note?.platform === 'wechat' ? 180 : 160), warnAt: index === 0 ? 48 : 140, t }));
}

function LayoutPicker({ page, index, update, t, native = false, local = false }) {
  const [group, setGroup] = useState('all');
  const layouts = [
    ['cover', 'templateCover'],
    ['editorial', 'templateEditorial'],
    ['quote', 'templateQuote'],
    ['cards', 'templateCards'],
    ['steps', 'templateSteps'],
    ['flow', 'templateFlow'],
    ['timeline', 'templateTimeline'],
    ['comparison', 'templateComparison'],
    ['bar', 'templateBar'],
    ['trend', 'templateTrend'],
    ['donut', 'templateDonut'],
    ['stat', 'templateStat'],
    ['table', 'templateTable'],
  ];
  if ((local || native) && index === 0) return h('p', { className: c('muted') }, t('heroCoverLayout'));
  const options = local || native ? layouts.slice(1) : layouts;
  const current = options.some(([id]) => id === page.template) ? page.template : index === 0 ? 'cover' : local || native ? nativeLayout({ pages: [] }, page) : 'editorial';
  const allowedSet = group === 'all' ? null : new Set([...(LAYOUT_GROUPS[group] || []), current]);
  const visibleOptions = allowedSet ? options.filter(([id]) => allowedSet.has(id)) : options;
  const formatHintKey = ['bar', 'trend', 'donut', 'flow', 'timeline', 'quote'].includes(current) ? 'chartFormatHint_' + current : '';
  return h('div', { className: c('layout-picker') },
    h('div', { className: c('row') },
      h('span', { className: c('field-label') }, t('layoutTitle')),
      h('div', { className: c('segmented-mini') },
        ...['all', 'hero', 'logic', 'data'].map(g => h('button', {
          type: 'button', key: g, 'aria-pressed': group === g,
          onClick: () => setGroup(g),
        }, t('layoutGroup_' + g))))),
    h('div', { className: c('layout-options') }, ...visibleOptions.map(([id, label]) => h('button', { type: 'button', key: id, 'aria-pressed': current === id, onClick: () => update({ template: id }) },
      h(LayoutSvg, { id }),
      h('span', null, t(label))))),
    h('p', { className: c('muted') }, formatHintKey ? t(formatHintKey) : t(local ? 'editorialLayoutHelp' : native ? 'nativeLayoutHelp' : 'layoutHelp')));
}

function SvgCodeModal({ open, onClose, title, svgArt, onChange, onClear, width = 1280, height = 720, t }) {
  const [copied, setCopied] = useState(false);
  if (!open) return null;
  const clean = svgArt?.trim() ? sanitizeSceneSvg(svgArt, { width, height }) : '';
  const dataUrl = clean ? svgToDataUrl(clean) : '';
  const copySvg = async () => {
    if (!svgArt?.trim()) return;
    try {
      await navigator.clipboard?.writeText(svgArt);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {}
  };
  return h(RootModalPortal, {
    open: true,
    onEscape: onClose,
    render: () => h('div', {
      className: c('lightbox') + ' ' + c('prose-modal-backdrop'),
      role: 'dialog', 'aria-modal': true, 'aria-label': title || t('aiSvgBoxTitle'),
      onClick: e => { if (e.target === e.currentTarget) onClose(); },
    },
    h('div', { className: c('prose-modal-card') + ' ' + c('svg-modal-card') },
      h('header', { className: c('prose-modal-head') },
        h('div', { className: c('prose-modal-title-group') },
          h(Icon, { kind: 'spark', size: 15 }),
          h('strong', null, title || t('aiSvgBoxTitle')),
          h('span', { className: c('badge') }, `${width}×${height}`)),
        h(Button, { small: true, subtle: true, 'aria-label': t('proseModalClose'), onClick: onClose }, h(Icon, { kind: 'close', size: 15 }))),
      h('div', { className: c('svg-modal-split') },
        h('div', { className: c('svg-modal-preview-pane') },
          h('small', { className: c('eyebrow') }, t('svgModalPreviewTitle')),
          dataUrl
            ? h('div', { className: c('svg-modal-stage'), style: { aspectRatio: `${width} / ${height}` } },
                h('img', { src: dataUrl, alt: title || 'SVG preview' }))
            : h('div', { className: c('svg-modal-empty') }, h('p', { className: c('muted') }, t('svgModalEmptyPreview')))),
        h('div', { className: c('svg-modal-code-pane') },
          h('small', { className: c('eyebrow') }, t('svgModalCodeTitle')),
          h('textarea', {
            maxLength: 40000,
            spellCheck: false,
            value: svgArt || '',
            placeholder: `<svg viewBox="0 0 ${width} ${height}" xmlns="http://www.w3.org/2000/svg">...</svg>`,
            onChange: e => onChange(e.target.value),
          }))),
      h('footer', { className: c('prose-modal-foot') },
        h('div', { className: c('actions') },
          svgArt?.trim() && h(Button, { small: true, subtle: true, onClick: () => void copySvg() }, h(Icon, { kind: copied ? 'check' : 'copy', size: 13 }), t(copied ? 'copiedShort' : 'copySvgBtn')),
          onClear && svgArt?.trim() && h(Button, { small: true, subtle: true, onClick: () => { onClear(); onClose(); } }, t('aiSvgClearBtn'))),
        h(Button, { small: true, primary: true, onClick: onClose }, t('proseModalClose'))))),
  });
}

function BillingConfirmation({ run, model, state, t }) {
  const [promptsOpen, setPromptsOpen] = useState(false);
  const [copiedIdx, setCopiedIdx] = useState(null);
  const snapshot = run.input?.snapshot;
  const requests = snapshot?.requests;
  const image = snapshot?.image;
  const valid = !!(image && Array.isArray(requests) && requests.length && requests.every(r => r.pageId && r.prompt && r.model));
  const copyPrompt = async (text, idx) => {
    try {
      await navigator.clipboard?.writeText(text);
      setCopiedIdx(idx);
      setTimeout(() => setCopiedIdx(prev => (prev === idx ? null : prev)), 1500);
    } catch {}
  };
  return h('section', { className: c('billing'), 'aria-label': t('billingTitle') },
    h('h3', null, h(Icon, { kind: 'alert', size: 17 }), t('billingTitle')),
    h('p', { className: c('billing-warning') }, t('billingHelp')),
    valid ? h(React.Fragment, null,
      h('strong', null, t('billingCount', { count: requests.length })),
      h('dl', { className: c('facts') }, ...[['provider', image.baseUrl], ['model', image.model], ['size', requests.every(r => r.size === requests[0].size) ? requests[0].size : t('variousSizes')], ['quality', image.quality]].map(([key, value]) => h('div', { key }, h('dt', null, t(key)), h('dd', null, value || '—')))),
      h('div', { className: c('modal-trigger-card') },
        h('div', { className: c('modal-trigger-copy') },
          h('strong', null, t('frozenPrompts')),
          h('small', null, t('frozenPromptsSummary', { count: requests.length }))),
        h(Button, { small: true, onClick: () => setPromptsOpen(true) }, h(Icon, { kind: 'text', size: 13 }), t('openPromptsModalBtn'))),
      h('p', { className: c('muted') }, t('billingFrozen')),
      h(Button, { primary: true, className: c('confirm-cta') + ' ' + c('confirm-cta-warn'), disabled: state.pending['confirm:' + run.id], onClick: () => void (model.confirmAndFinishImages ? model.confirmAndFinishImages(run.id) : model.confirmImages(run.id)) }, h(Icon, { kind: 'images' }), t(state.pending['confirm:' + run.id] ? 'starting' : 'confirmPaidAndFinish')))
      : h('p', { role: 'status' }, t('billingSnapshotMissing')),
    h('div', { className: c('actions') }, !valid && h(Button, { onClick: () => void model.readRun(run.id), disabled: state.pending['read:' + run.id] }, t('refresh')), h(Button, { onClick: () => void model.cancelRun(run.id), disabled: state.pending['cancel:' + run.id] }, t('cancelRun'))),
    valid && promptsOpen && h(RootModalPortal, {
      open: true,
      onEscape: () => setPromptsOpen(false),
      render: () => h('div', {
        className: c('lightbox') + ' ' + c('prose-modal-backdrop'),
        role: 'dialog', 'aria-modal': true, 'aria-label': t('frozenPrompts'),
        onClick: e => { if (e.target === e.currentTarget) setPromptsOpen(false); },
      },
      h('div', { className: c('prose-modal-card') + ' ' + c('detail-modal-card') },
        h('header', { className: c('prose-modal-head') },
          h('div', { className: c('prose-modal-title-group') },
            h(Icon, { kind: 'images', size: 16 }),
            h('strong', null, t('frozenPrompts')),
            h('span', { className: c('badge') }, t('billingCount', { count: requests.length }))),
          h(Button, { small: true, subtle: true, 'aria-label': t('proseModalClose'), onClick: () => setPromptsOpen(false) }, h(Icon, { kind: 'close', size: 15 }))),
        h('div', { className: c('detail-modal-body') },
          isNativeDesign(snapshot.note) && h('p', { className: c('notice') }, t('nativeBillingHelp')),
          ...requests.map((request, index) => h('article', { key: request.pageId, className: c('prompt-card') },
            h('div', { className: c('row') },
              h('div', null,
                h('strong', null, t('page', { number: index + 1 }), snapshot.note?.pages?.find(p => p.id === request.pageId)?.heading ? ' · ' + snapshot.note.pages.find(p => p.id === request.pageId).heading : ''),
                h('div', null, h('small', { className: c('muted') }, [request.model, request.size || image.size, request.quality || image.quality, 'n=' + request.n].filter(Boolean).join(' · ')))),
              h(Button, { small: true, subtle: true, onClick: () => void copyPrompt(request.prompt, index) },
                h(Icon, { kind: copiedIdx === index ? 'check' : 'copy', size: 12 }), t(copiedIdx === index ? 'copiedShort' : 'copyPromptBtn'))),
            h('pre', { className: c('prompt-pre') }, request.prompt)))),
        h('footer', { className: c('prose-modal-foot') },
          h('small', { className: c('muted') }, t('billingFrozen')),
          h('div', { className: c('actions') },
            h(Button, { small: true, subtle: true, onClick: () => setPromptsOpen(false) }, t('proseModalClose')),
            h(Button, { primary: true, small: true, disabled: state.pending['confirm:' + run.id], onClick: () => { setPromptsOpen(false); void (model.confirmAndFinishImages ? model.confirmAndFinishImages(run.id) : model.confirmImages(run.id)); } }, h(Icon, { kind: 'images', size: 14 }), t(state.pending['confirm:' + run.id] ? 'starting' : 'confirmPaidAndFinish')))))),
    }));
}

function Candidate({ run, state, model, t, onTopic, onNewRun, onFixSuggestion, onFillCopilot, onSaveIdeas, onEditRunInComposer = null, onNotify = null, taskTitle = '' }) {
  const taskInspector = Boolean(taskTitle);
  const [adopted, setAdopted] = useState(false);
  const [modalMode, setModalMode] = useState(null);
  const [slidesModalTab, setSlidesModalTab] = useState(null);
  const [zoomIdx, setZoomIdx] = useState(null);
  const [editingPrompt, setEditingPrompt] = useState(false);
  const [editBrief, setEditBrief] = useState('');
  const [editInstruction, setEditInstruction] = useState('');
  const [editMaterials, setEditMaterials] = useState('');
  const [promptBusy, setPromptBusy] = useState(false);
  useEffect(() => { setAdopted(false); setModalMode(null); setSlidesModalTab(null); setZoomIdx(null); setEditingPrompt(false); setPromptBusy(false); }, [run?.id]);
  useEffect(() => { if (run && !state.runDetails[run.id]) void model.readRun(run.id); }, [run?.id]);
  if (!run) return h('aside', { className: c('candidate') }, h(Empty, { title: t('noCandidate'), detail: t('noCandidateBody') }));
  const fullRun = state.runDetails[run.id] || run;
  const detailLoaded = !!state.runDetails[run.id];
  const result = run.result;
  const partialImages = imageResultPages(run).length > 0;
  const entry = state.drafts[run.noteId];
  const currentNote = entry?.note;
  const dirty = entry?.dirty || entry?.saving;
  const isAdopted = adopted || !!run.adopted;
  const stale = run.baseRevision !== undefined && entry && run.baseRevision !== entry.note.revision;
  const adopt = async () => { const value = await model.adopt(run.id); if (value) setAdopted(true); };
  const adoptAndImage = async mode => {
    const value = await model.adoptAndPrepareImages(run.id, { mode });
    if (value?.adopted) setAdopted(true);
  };
  const imageApiReady = imageConfigStatus(state.settings).ready;
  const canAdoptAndImage = !isAdopted && !dirty && !stale && !!currentNote && Array.isArray(result?.pages) && result.pages.length > 0 && run.stage !== 'account' && run.stage !== 'review';
  const busy = !!state.pending.start;
  const fixHandler = run.noteId ? (onFixSuggestion || (instruction => void model.start({ stage: 'revise', noteId: run.noteId, instruction }))) : null;
  const canDiff = !!(currentNote && result && (result.body !== undefined || result.pages?.length) && run.stage !== 'topics' && run.stage !== 'account' && !isImageRun(run));
  const delta = canDiff ? candidateDeltaMetrics(currentNote, result) : null;
  const showDelta = !!(delta && delta.bodyBefore > 0);
  const deltaSign = delta ? (delta.bodyDelta > 0 ? '+' + delta.bodyDelta : String(delta.bodyDelta)) : '0';
  const layoutLabelMap = {
    cover: 'templateCover', bar: 'templateBar', trend: 'templateTrend', donut: 'templateDonut', flow: 'templateFlow', timeline: 'templateTimeline',
    table: 'templateTable', stat: 'templateStat', comparison: 'templateComparison', quote: 'templateQuote',
    cards: 'templateCards', steps: 'templateSteps', editorial: 'templateEditorial',
  };
  const labelForTemplate = tmpl => (tmpl && layoutLabelMap[tmpl] ? t(layoutLabelMap[tmpl]) : tmpl);
  const candidatePlatform = run.platform || fullRun?.input?.platform || currentNote?.platform || 'xiaohongshu';
  const canAdoptAndImageXhs = canAdoptAndImage;
  const account = state.accounts.find(a => a.id === (run.accountId || currentNote?.accountId)) || null;
  const partialDraft = !result ? (run.writing?.bodyDraft || run.writing?.bodySegment1 || null) : null;
  const partialBody = partialDraft
    ? [partialDraft.opening, ...(partialDraft.blocks || []).map(block => block.text), partialDraft.closing].filter(Boolean).join('\n\n')
    : '';
  const modalBody = result?.body || partialBody;
  const modalTitle = result?.title || partialDraft?.title || currentNote?.title || '';
  const bodyLen = textCount(modalBody);
  const bodyRhythm = bodyRhythmMetrics(modalBody);
  const readTimeLabel = bodyRhythm.readSeconds >= 90 ? t('readTimeMin', { count: Math.round(bodyRhythm.readSeconds / 60) }) : bodyRhythm.readSeconds > 0 ? t('readTimeSec', { count: bodyRhythm.readSeconds }) : '';
  const leadExcerpt = stripProseLead(modalBody, 130);
  const canAdoptNow = (run.status === 'completed' || partialImages) && !isImageRun(run) && !writingBlocked(run) && result && run.stage !== 'topics';

  const runInput = fullRun?.input || {};
  const linkedNoteIdea = currentNote?.idea || state.notes.find(n => n.id === run.noteId)?.idea || '';
  const initialBrief = runInput.brief || (!runInput.instruction && run.stage === 'full' ? linkedNoteIdea : '');
  const initialInstruction = runInput.instruction || '';
  const initialMaterials = runInput.materials || '';
  const imageRequests = Array.isArray(runInput.requests) ? runInput.requests.filter(Boolean) : [];
  const hasAnyPromptContent = !!(initialBrief || initialInstruction || initialMaterials || imageRequests.length);
  const isLiveRun = activeRun(run);
  const canPromptRerun = run.stage !== 'images' && run.stage !== 'account';
  const recipeLabel = runInput.recipe ? ({
    auto: t('recipe_auto'), tutorial: t('recipe_tutorial'), explainer: t('recipe_explainer'),
    comparison: t('recipe_comparison'), checklist: t('recipe_checklist'), experience: t('recipe_experience'),
  }[runInput.recipe] || runInput.recipe) : '';

  const openPromptEditor = async () => {
    setPromptBusy(true);
    try {
      const loaded = state.runDetails[run.id]?.input ? state.runDetails[run.id] : ((await model.readRun(run.id))?.run || state.runDetails[run.id] || fullRun);
      const inp = loaded?.input || {};
      const fallbackBrief = !inp.brief && !inp.instruction && run.stage === 'full' ? linkedNoteIdea : '';
      setEditBrief(inp.brief || fallbackBrief || '');
      setEditInstruction(inp.instruction || '');
      setEditMaterials(inp.materials || '');
      setEditingPrompt(true);
    } finally {
      setPromptBusy(false);
    }
  };
  const handleCancelAndEdit = async () => {
    setPromptBusy(true);
    try {
      await model.cancelRun(run.id);
      await openPromptEditor();
    } finally {
      setPromptBusy(false);
    }
  };
  const copyPromptText = async () => {
    const sections = [];
    if (initialBrief) sections.push(`[${t('runPromptBriefLabel')}]\n${initialBrief}`);
    if (initialInstruction) sections.push(`[${t('runPromptInstLabel')}]\n${initialInstruction}`);
    if (initialMaterials) sections.push(`[${t('runPromptMaterialsLabel')}]\n${initialMaterials}`);
    if (imageRequests.length) {
      sections.push(`[${t('runPromptImageReqsLabel')}]\n${imageRequests.map((req, idx) => `${req.slideTitle || req.pageId || '#' + (idx + 1)}: ${req.prompt || ''}`).join('\n')}`);
    }
    const text = sections.join('\n\n');
    if (!text) return;
    try {
      await navigator.clipboard?.writeText(text);
      onNotify?.(t('toastPromptCopied'));
    } catch {}
  };
  const submitEditedRerun = async () => {
    if (!onNewRun) return;
    const overrides = {
      ...(editBrief.trim() || initialBrief ? { brief: editBrief.trim() } : {}),
      ...(editInstruction.trim() || initialInstruction ? { instruction: editInstruction.trim() } : {}),
      ...(editMaterials.trim() || initialMaterials ? { materials: editMaterials.trim() } : {}),
    };
    await onNewRun(fullRun, { overrides });
    setEditingPrompt(false);
  };
  const runPromptCard = h('section', { className: c('run-prompt-card') },
    h('div', { className: c('run-prompt-head') },
      h('div', { className: c('row') },
        h('strong', null, t('runPromptTitle')),
        h('div', { className: c('run-prompt-meta') },
          h('span', { className: c('platform-pill') + ' ' + c('platform-pill-' + (candidatePlatform === 'wechat' ? 'wechat' : 'xhs')) }, t(candidatePlatform === 'wechat' ? 'platformWechat' : 'platformXhs')),
          runInput.recipe && runInput.recipe !== 'auto' && h('span', { className: c('badge') }, recipeLabel),
          runInput.pageCount && h('span', { className: c('badge') }, t('runPromptPagesBadge', { count: runInput.pageCount })))),
      h('div', { className: c('actions') },
        hasAnyPromptContent && h(Button, { small: true, subtle: true, onClick: () => void copyPromptText() }, h(Icon, { kind: 'copy', size: 12 }), t('runPromptCopyBtn')),
        !isLiveRun && run.status !== 'awaiting-confirm' && !editingPrompt && canPromptRerun && h(Button, { small: true, subtle: true, disabled: busy || promptBusy, onClick: () => void openPromptEditor() }, h(Icon, { kind: 'create', size: 12 }), t('runEditRerunBtn')),
        !isLiveRun && !editingPrompt && canPromptRerun && onEditRunInComposer && h(Button, { small: true, subtle: true, disabled: promptBusy, onClick: () => void onEditRunInComposer(fullRun) }, h(Icon, { kind: 'arrow', size: 12 }), t('runLoadComposerBtn')))),
    editingPrompt
      ? h('div', { className: c('run-prompt-editor') },
          h(Field, { label: t('runPromptBriefLabel') },
            h('textarea', { rows: 3, maxLength: 50000, value: editBrief, onChange: e => setEditBrief(e.target.value) })),
          (initialInstruction || run.stage !== 'full') && h(Field, { label: t('runPromptInstLabel') },
            h('textarea', { rows: 3, maxLength: 50000, value: editInstruction, onChange: e => setEditInstruction(e.target.value) })),
          h(Field, { label: t('runPromptMaterialsEditLabel') },
            h('textarea', { rows: 2, maxLength: 50000, value: editMaterials, onChange: e => setEditMaterials(e.target.value) })),
          h('div', { className: c('actions') },
            onNewRun && h(Button, { primary: true, small: true, disabled: busy || promptBusy || (!editBrief.trim() && !editInstruction.trim()), onClick: () => void submitEditedRerun() }, h(Icon, { kind: 'refresh', size: 12 }), t('runSubmitEditedBtn')),
            onEditRunInComposer && h(Button, { subtle: true, small: true, disabled: promptBusy, onClick: () => void onEditRunInComposer(fullRun, { brief: editBrief.trim(), instruction: editInstruction.trim(), materials: editMaterials.trim() }) }, t('runLoadEditedComposerBtn')),
            h(Button, { subtle: true, small: true, onClick: () => setEditingPrompt(false) }, t('runPromptCancelBtn'))))
      : (!detailLoaded && !hasAnyPromptContent
          ? h('p', { className: c('muted') }, t('runPromptLoading'))
          : !hasAnyPromptContent
            ? h('p', { className: c('muted') }, t('runPromptEmpty'))
            : h('div', { className: c('run-prompt-blocks') },
                initialBrief && h('div', { className: c('run-prompt-block') },
                  h('small', null, t('runPromptBriefLabel')),
                  h('pre', { className: c('run-prompt-pre') }, initialBrief)),
                initialInstruction && h('div', { className: c('run-prompt-block') },
                  h('small', null, t('runPromptInstLabel')),
                  h('pre', { className: c('run-prompt-pre') }, initialInstruction)),
                initialMaterials && h('div', { className: c('run-prompt-block') },
                  h('small', null, t('runPromptMaterialsLabel')),
                  h('pre', { className: c('run-prompt-pre') }, initialMaterials)),
                imageRequests.length > 0 && h('div', { className: c('run-prompt-block') },
                  h('small', null, t('runPromptImageReqsLabel')),
                  h('pre', { className: c('run-prompt-pre') }, imageRequests.map((req, idx) => `${req.slideTitle || req.pageId || '#' + (idx + 1)}: ${req.prompt || ''}`).join('\n\n'))))));

  const runProgress = h(Progress, { run, t, state, awaitingAdoption: !!canAdoptNow && !isAdopted && !stale });
  return h('aside', { className: c('candidate') },
    !taskInspector && h('div', { className: c('candidate-head') },
      h('div', { className: c('row') },
        h('span', { className: c('eyebrow') }, h(Icon, { kind: 'spark', size: 13 }), t('candidateTitle')),
        h('span', { className: c('badge') }, t(stageKey[run.stage] || run.stage)))),
    (!taskInspector || activeRun(run)) && runProgress,
    !taskInspector && runPromptCard,
    showDelta && h('div', { className: c('delta-bar') },
      h('div', { className: c('delta-pills') },
        result.body !== undefined && h('span', { className: c('badge') + (delta.bodyDelta > 0 ? ' ' + c('status-completed') : delta.bodyDelta < 0 ? ' ' + c('status-awaiting-confirm') : '') }, t('deltaChars', { before: delta.bodyBefore, after: delta.bodyAfter, delta: deltaSign })),
        delta.totalPages > 0 && h('span', { className: c('badge') }, t('deltaPagesChanged', { changed: delta.pagesChanged, total: delta.totalPages })),
        delta.titleChanged && h('span', { className: c('badge') + ' ' + c('status-running') }, t('deltaTitleUpdated')))),
    isImageRun(run) && h(ImageResultActions, { run, entry, state, model, t }),
    activeRun(run) && h('div', { className: c('callout') },
      h('p', null, t('workingHint')),
      h('div', { className: c('actions') },
        h(Button, { small: true, disabled: state.pending['cancel:' + run.id] || promptBusy, onClick: () => void model.cancelRun(run.id) }, t('cancelRun')),
        canPromptRerun && h(Button, { small: true, subtle: true, disabled: state.pending['cancel:' + run.id] || promptBusy, onClick: () => void handleCancelAndEdit() }, h(Icon, { kind: 'create', size: 12 }), t('runCancelAndEditBtn')))),
    run.status === 'awaiting-confirm' && h(BillingConfirmation, { run, state, model, t }),
    run.error && h('p', { className: c('error'), role: 'alert' }, formatRunError(run, t, { prefix: true })),
    ['unknown', 'interrupted'].includes(run.status) && h('p', { className: c('notice') }, t(run.status === 'unknown' ? 'unknownHelp' : 'interruptedHelp')),
    h(WritingChecks, { run, entry, t, onFixSuggestion: fixHandler, onFillCopilot, busy }),

    !result && partialBody && h('div', { className: c('prose-launcher-card') },
      h('div', { className: c('row') },
        h('strong', null, partialDraft?.title || t('writingPartial')),
        h('span', { className: c('badge') }, t('chars', { count: bodyLen }))),
      leadExcerpt && h('p', { className: c('prose-launcher-excerpt') }, leadExcerpt),
      h('div', { className: c('actions') },
        h(Button, { small: true, primary: true, onClick: () => setModalMode('read') }, h(Icon, { kind: 'text', size: 13 }), t('openCandidateModalBtn')))),

    result && h('div', { className: c('candidate-content') },
      run.stage === 'topics' ? h('div', { className: c('topic-cards') },
        onSaveIdeas && result.topics?.length > 1 && h('div', { className: c('topic-cards-toolbar') },
          h('small', { className: c('muted') }, t('topicBatchCount', { count: result.topics.length })),
          h(Button, {
            small: true, subtle: true,
            onClick: () => onSaveIdeas(result.topics.map(tp => topicCardToIdeaItem(tp, { platform: candidatePlatform, source: 'ai', sourceLabel: t('ideaSource_ai'), recipe: run.input?.recipe || 'auto' }))),
          }, h(Icon, { kind: 'bookmark', size: 13 }), t('ideaSaveAllBtn', { count: result.topics.length }))),
        ...result.topics.map((topic, index) => h('article', { key: topic.id || index, className: c('topic-card') },
          h('div', { className: c('row') }, h('span', { className: c('eyebrow') }, String(index + 1).padStart(2, '0')), topic.audience && h('span', { className: c('badge') }, topic.audience)),
          h('h3', null, topic.title),
          h('p', null, topic.angle),
          topic.outline?.length > 0 && h('ol', null, ...topic.outline.slice(0, 4).map((item, i) => h('li', { key: i }, item))),
          h('div', { className: c('actions') },
            h(Button, { primary: true, small: true, disabled: !!state.pending.create || !!state.pending.start, onClick: () => onTopic(topic, run) }, t('topicUse'), h(Icon, { kind: 'arrow', size: 14 })),
            onSaveIdeas && h(Button, {
              small: true, subtle: true,
              onClick: () => onSaveIdeas([topicCardToIdeaItem(topic, { platform: candidatePlatform, source: 'ai', sourceLabel: t('ideaSource_ai'), recipe: run.input?.recipe || 'auto' })]),
            }, h(Icon, { kind: 'bookmark', size: 13 }), t('ideaSaveOneBtn'))))))
        : run.stage === 'account' ? h('div', { className: c('account-candidate') },
            h('h3', null, result.account?.name),
            h('dl', { className: c('facts') }, ...['field', 'audience', 'voice', 'visualStyle'].map(key => h('div', { key }, h('dt', null, t(key)), h('dd', null, result.account?.[key] || '—')))),
            result.account?.pillars?.length > 0 && h('div', { className: c('topics') }, ...result.account.pillars.map((pillar, i) => h('span', { key: i }, pillar))))
          : h(React.Fragment, null,
              result.body && h('div', { className: c('prose-launcher-card') + ' ' + c('prose-launcher-candidate') },
                h('div', { className: c('prose-launcher-top') },
                  h('span', { className: c('eyebrow') }, t('candidateProseCardTitle')),
                  h('div', { className: c('prose-launcher-pills') },
                    h('span', { className: c('badge') }, t('chars', { count: bodyLen })),
                    readTimeLabel && h('span', { className: c('badge') }, readTimeLabel))),
                result.title && result.title !== taskTitle && h('h3', { className: c('candidate-title') }, result.title),
                result.digest && h('p', { className: c('prose-launcher-digest') }, result.digest),
                !result.digest && leadExcerpt && h('p', { className: c('prose-launcher-excerpt') }, leadExcerpt),
                result.topics?.length > 0 && h('div', { className: c('topics') }, ...result.topics.slice(0, 5).map(topic => h('span', { key: topic }, '#' + topic))),
                h('div', { className: c('prose-launcher-actions') },
                  h(Button, { primary: true, small: true, onClick: () => setModalMode('read') }, h(Icon, { kind: 'text', size: 14 }), t('openCandidateModalBtn')),
                  canDiff && h(Button, { small: true, onClick: () => setModalMode('diff') }, h(Icon, { kind: 'layers', size: 13 }), t('openCandidateDiffBtn')))),
              !result.body && result.title && result.title !== taskTitle && h('h3', { className: c('candidate-title') }, result.title),
              (result.pages?.length > 0 || result.titles?.length > 0) && h('div', { className: c('modal-trigger-card') },
                h('div', { className: c('modal-trigger-copy') },
                  h('strong', null, result.pages?.length > 0 ? t('candidateSlidesSummary', { count: result.pages.length }) : t('candidateAltTitlesToggle', { count: result.titles.length })),
                  result.pages?.length > 0 && h('small', null, result.pages.slice(0, 3).map(p => p.heading || '').filter(Boolean).join(' / '))),
                h('div', { className: c('actions') },
                  result.pages?.length > 0 && h(Button, { small: true, primary: !result.body, onClick: () => setSlidesModalTab('slides') },
                    h(Icon, { kind: 'layers', size: 13 }), t('openCandidateSlidesModalBtn', { count: result.pages.length })),
                  result.titles?.length > 0 && h(Button, { small: true, subtle: true, onClick: () => setSlidesModalTab('titles') },
                    t('candidateAltTitlesToggle', { count: result.titles.length })))))),

    writingBlocked(run) && h('p', { className: c('notice') }, t('writingBlockedHelp')),
    canAdoptNow && h('div', { className: c('adopt-bar') },
      dirty && h('div', { className: c('notice') },
        h('p', null, t('dirtyCandidate')),
        currentNote && h(Button, { small: true, disabled: entry?.saving, onClick: () => void model.save(currentNote.id) }, h(Icon, { kind: 'check', size: 13 }), t('saveDraftNow'))),
      !isAdopted && stale && h('div', { className: c('notice') },
        h('p', null, t('candidateConflict')),
        currentNote && (result.body || result.title || result.pages?.length) && h('div', { className: c('actions') },
          h(Button, {
            small: true, primary: true,
            onClick: () => {
              const patch = {};
              if (result.title) patch.title = result.title;
              if (result.titles?.length) patch.titles = result.titles;
              if (result.body) patch.body = result.body;
              if (result.topics?.length) patch.topics = result.topics;
              if (result.pages?.length) patch.pages = result.pages;
              model.change(currentNote.id, patch);
              setAdopted(true);
            },
          }, h(Icon, { kind: 'check', size: 13 }), t('applyCandidateText')),
          result.body && h(Button, { small: true, onClick: () => void navigator.clipboard?.writeText(result.body) }, h(Icon, { kind: 'copy', size: 13 }), t('copyCandidateBody')))),
      h('div', { className: c('adopt-bar-actions') },
        h(Button, { primary: true, className: isAdopted ? '' : c('confirm-cta'), disabled: isAdopted || dirty || stale || state.pending['adopt:' + run.id], onClick: () => void adopt() }, h(Icon, { kind: 'check', size: 16 }), t(isAdopted ? 'adopted' : writingNeedsReview(run) ? 'adoptDraftReview' : partialImages && run.status !== 'completed' ? 'adoptPartial' : 'adopt')),
        canAdoptAndImageXhs && imageApiReady && h(Button, { primary: true, className: c('confirm-cta') + ' ' + c('confirm-cta-warn'), disabled: busy || state.pending['adopt:' + run.id], onClick: () => void adoptAndImage('ai') }, h(Icon, { kind: 'images', size: 15 }), t('adoptAndAiImages')),
        canAdoptAndImageXhs && h(Button, { subtle: true, disabled: busy || state.pending['adopt:' + run.id], onClick: () => void adoptAndImage('local') }, h(Icon, { kind: 'design', size: 14 }), t('adoptAndLocalCompose')))),
    run.status === 'completed' && !result && h('p', { className: c('muted') }, t('emptyResult')),
    taskInspector && (!activeRun(run) || runPromptCard) && h('details', { className: c('management-run-log') },
      h('summary', null, t('studioRunLog')),
      !activeRun(run) && runProgress,
      runPromptCard),
    taskInspector && run.stage === 'images' && ['failed','interrupted','cancelled'].includes(run.status)
      && run.noteId && h('div', { className: c('retry-actions') },
        h(Button, { disabled: busy || !detailLoaded || !fullRun.input, onClick: () => onNewRun(fullRun) },
          h(Icon, { kind: 'refresh', size: 14 }), t('taskRetryImages'))),
    ['failed', 'interrupted', 'cancelled'].includes(run.status) && run.stage !== 'images' && (() => {
      const resumeStep = resolveResumeStep(run);
      const resumeStepLabel = resumeStep ? t(writingStepKeys[resumeStep] || resumeStep) : '';
      return h('div', { className: c('retry-actions') },
        resumeStep && h(Button, { primary: true, className: c('confirm-cta'), onClick: () => onNewRun(run, { resume: true }), disabled: state.pending.start }, h(Icon, { kind: 'spark', size: 15 }), t('resumeFromStep', { step: resumeStepLabel })),
        h(Button, { subtle: !!resumeStep, onClick: () => onNewRun(run), disabled: state.pending.start }, t(resumeStep ? 'retryFromScratch' : 'retryFresh')));
    })(),

    h(ArticlePreviewModal, {
      open: !!modalMode,
      onClose: () => setModalMode(null),
      initialMode: modalMode || 'read',
      platform: candidatePlatform,
      badgeText: t('aiCandidate'),
      title: modalTitle,
      titles: result?.titles || [],
      digest: result?.digest || '',
      author: currentNote?.author || account?.signature || account?.name || '',
      body: modalBody,
      topics: result?.topics || [],
      pages: result?.pages || currentNote?.pages || [],
      design: result?.design || currentNote?.design || null,
      account,
      beforeTitle: currentNote?.title || '',
      beforeBody: currentNote?.body || '',
      beforePages: currentNote?.pages || [],
      onCopyRich: candidatePlatform === 'wechat' ? async (pseudoNote, themeId) => copyWeChatRichHtml(pseudoNote, { themeId, account }) : null,
      onDeAi: candidatePlatform === 'wechat' && fixHandler ? () => { const cmd = parseStudioCommand('/human')[0]; if (cmd?.instruction) fixHandler(cmd.instruction); } : null,
      onAdopt: canAdoptNow && !isAdopted && !dirty && !stale ? adopt : null,
      adoptDisabled: isAdopted || dirty || stale || !!state.pending['adopt:' + run.id],
      adoptLabel: t(isAdopted ? 'adopted' : writingNeedsReview(run) ? 'adoptDraftReview' : 'adopt'),
      busy,
      t,
    }),
    slidesModalTab && result && h(RootModalPortal, {
      open: true,
      onEscape: () => setSlidesModalTab(null),
      render: () => h('div', {
        className: c('lightbox') + ' ' + c('prose-modal-backdrop'),
        role: 'dialog', 'aria-modal': true, 'aria-label': t('candidateSlidesSummary', { count: result.pages?.length || 0 }),
        onClick: e => { if (e.target === e.currentTarget) setSlidesModalTab(null); },
      },
      h('div', { className: c('prose-modal-card') + ' ' + c('slides-modal-card') },
        h('header', { className: c('prose-modal-head') },
          h('div', { className: c('prose-modal-title-group') },
            h(Icon, { kind: 'layers', size: 15 }),
            h('strong', null, result.title || modalTitle || t('candidateTitle'))),
          h('div', { className: c('prose-modal-controls') },
            h('div', { className: c('segmented-mini') },
              result.pages?.length > 0 && h('button', { type: 'button', 'aria-pressed': slidesModalTab === 'slides', onClick: () => setSlidesModalTab('slides') }, t('candidateModalTabSlides', { count: result.pages.length })),
              result.titles?.length > 0 && h('button', { type: 'button', 'aria-pressed': slidesModalTab === 'titles', onClick: () => setSlidesModalTab('titles') }, t('candidateModalTabTitles', { count: result.titles.length }))),
            h(Button, { small: true, subtle: true, 'aria-label': t('proseModalClose'), onClick: () => setSlidesModalTab(null) }, h(Icon, { kind: 'close', size: 15 })))),
        h('div', { className: c('detail-modal-body') },
          slidesModalTab === 'slides' && result.pages?.length > 0 && h('div', { className: c('modal-slides-grid') },
            ...result.pages.map((page, index) => h('article', { key: page.id || index, className: c('prompt-card') },
              h('div', { className: c('row') },
                h('span', { className: c('eyebrow') }, t('page', { number: index + 1 })),
                page.template && h('span', { className: c('badge') }, labelForTemplate(page.template))),
              (page.assetId || page.rawAssetId) && h(ImagePreview, { page, index, total: result.pages.length, note: entry?.note, t, compact: true, onZoom: idx => { setSlidesModalTab(null); setZoomIdx(idx); } }),
              h('h4', null, page.heading),
              h('p', { className: c('prose') }, page.copy)))),
          slidesModalTab === 'titles' && result.titles?.length > 0 && h('div', { className: c('modal-titles-list') },
            ...result.titles.map((altTitle, idx) => h('div', { key: idx, className: c('modal-title-row') },
              h('span', { className: c('eyebrow') }, String(idx + 1).padStart(2, '0')),
              h('strong', null, altTitle),
              h(Button, { small: true, subtle: true, onClick: () => { try { void navigator.clipboard?.writeText(altTitle); } catch {} } }, h(Icon, { kind: 'copy', size: 12 }), t('copyPromptBtn')))))),
        h('footer', { className: c('prose-modal-foot') },
          h('small', { className: c('muted') }, result.pages?.length ? t('candidateSlidesSummary', { count: result.pages.length }) : ''),
          h('div', { className: c('actions') },
            canAdoptNow && !isAdopted && !dirty && !stale && h(Button, { small: true, primary: true, disabled: !!state.pending['adopt:' + run.id], onClick: () => { setSlidesModalTab(null); void adopt(); } },
              h(Icon, { kind: 'check', size: 13 }), t(writingNeedsReview(run) ? 'adoptDraftReview' : 'adopt')),
            h(Button, { small: true, subtle: true, onClick: () => setSlidesModalTab(null) }, t('proseModalClose')))))),
    }),

    zoomIdx !== null && result?.pages?.length > 0 && h(LightboxModal, {
      pages: result.pages,
      index: zoomIdx,
      note: currentNote,
      t,
      onClose: () => setZoomIdx(null),
      onSelect: setZoomIdx,
    }));
}

function BriefComposer({ platform = 'xiaohongshu', brief, setBrief, accountId, setAccountId, pageCount, setPageCount, targetLength, setTargetLength, wechatVoiceStyle = 'auto', setWechatVoiceStyle, contentHookStyle = 'auto', setContentHookStyle, recipe, setRecipe, xhsCreativeMode = 'free', setXhsCreativeMode, visualMode = 'studio', setVisualMode, liveSearchEnabled = false, setLiveSearchEnabled = null, composerMode = 'ai', setComposerMode, deconstructFormatId = '', setDeconstructFormatId, onDeconstructArticle, onCreateFromCopy, materials, setMaterials, useWinningMemory = false, setUseWinningMemory, state, t, onStart, onBlank, onRollSpark, onSettings, onNotify = null, compact = false, accentColor = null }) {
  const [drawer, setDrawer] = useState(null);
  const [outlineChapters, setOutlineChapters] = useState([]);
  const [excludedRecallIds, setExcludedRecallIds] = useState([]);
  const briefInputRef = useRef(null);
  const articleFileRef = useRef(null);
  const isWeChat = platform === 'wechat';
  const disabled = !brief.trim() || !!state.pending.start || !!state.pending.create;
  const textRoute = catalogRoute(state.connectionCatalog, state.settings?.text).selection;
  const modelCheck = state.connectionChecks?.text;
  const modelStatus = state.settings && !state.online ? 'composerModelOffline'
    : connectionCheckCurrent(modelCheck, state.settings) && modelCheck.status === 'error' ? 'composerModelCheck'
    : textRoute?.model ? 'composerModelSelected'
    : state.connectionCatalog ? 'composerModelMissing'
    : !state.settings || state.pending.catalog ? 'composerModelLoading' : 'composerModelUnknown';
  const activeOutline = isWeChat ? outlineChapters.map(s => s.trim()).filter(Boolean) : [];
  const defaultMaterialIds = new Set(DEFAULT_MATERIALS.map(m => m.id));
  const localVault = readLocalVault(MATERIALS_KEY, []).filter(item => !defaultMaterialIds.has(item?.id));
  const recalledMatches = recallRelevantMaterials(brief, localVault, { limit: 3, minScore: 0.22 });
  const activeRecalled = recalledMatches.filter(m => !excludedRecallIds.includes(m.item.id));
  const toggleRecalled = id => setExcludedRecallIds(prev => prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]);
  const launchWithOutline = (stage, opts = {}) => {
    const outlineInstruction = activeOutline.length > 0
      ? `【用户参考大纲】\n${activeOutline.map(ch => `## ${ch}`).join('\n')}`
      : '';
    const recalledBlock = formatRecalledMaterialsBlock(activeRecalled);
    onStart(stage, outlineInstruction, recalledBlock, opts);
  };
  const updateOutlineChapter = (idx, value) => setOutlineChapters(prev => prev.map((item, i) => i === idx ? value : item));
  const moveOutlineChapter = (idx, dir) => setOutlineChapters(prev => {
    const nextIdx = idx + dir;
    if (nextIdx < 0 || nextIdx >= prev.length) return prev;
    const copy = [...prev];
    [copy[idx], copy[nextIdx]] = [copy[nextIdx], copy[idx]];
    return copy;
  });
  const removeOutlineChapter = idx => setOutlineChapters(prev => prev.filter((_, i) => i !== idx));
  const platformAccounts = state.accounts.filter(a => {
    const p = a.platform || 'xiaohongshu';
    return p === platform || p === 'all' || a.id === accountId;
  });
  const selectedAccount = state.accounts.find(a => a.id === accountId) || null;
  const winningMemory = selectedAccount ? buildAccountWinningMemory(selectedAccount, state.notes) : { count: 0, topNotes: [], summaryPrompt: '' };
  const starters = isWeChat
    ? [
        { id: 'explainer', label: 'wechatStarter1Title', prompt: 'wechatStarter1Prompt' },
        { id: 'comparison', label: 'wechatStarter2Title', prompt: 'wechatStarter2Prompt' },
        { id: 'tutorial', label: 'wechatStarter3Title', prompt: 'wechatStarter3Prompt' },
      ]
    : [
        { id: 'tutorial', label: 'starterTutorialTitle', prompt: 'starterTutorialPrompt' },
        { id: 'comparison', label: 'starterComparisonTitle', prompt: 'starterComparisonPrompt' },
        { id: 'checklist', label: 'starterChecklistTitle', prompt: 'starterChecklistPrompt' },
      ];
  const lengthOptions = isWeChat
    ? WECHAT_LENGTH_TIERS.map(tier => ({ id: tier.id, label: tier.labelKey, recommendedPages: tier.recommendedPages }))
    : [
        { id: 'standard', label: 'lenStandard' },
        { id: 'deep900', label: 'lenDeep900' },
        { id: 'long1200', label: 'lenLong1200' },
      ];
  const pageChoices = Array.from({ length: isWeChat ? 11 : 7 }, (_, index) => index + 3);
  const toggleDrawer = key => setDrawer(prev => prev === key ? null : key);
  const materialsChars = textCount(materials);
  const extraOptionsCount = (accountId ? 1 : 0)
    + (activeOutline.length > 0 ? 1 : 0)
    + (targetLength && targetLength !== 'auto' ? 1 : 0)
    + (isWeChat && wechatVoiceStyle && wechatVoiceStyle !== 'auto' ? 1 : 0)
    + (contentHookStyle && contentHookStyle !== 'auto' ? 1 : 0)
    + (!isWeChat && xhsCreativeMode === 'structured' ? 1 : 0)
    + (visualMode && visualMode !== 'studio' ? 1 : 0);
  const isByoCopy = composerMode === 'byo-copy';
  const isDeconstruct = composerMode === 'deconstruct';
  const isSourceTextMode = isByoCopy || isDeconstruct;
  const copyPreview = isByoCopy && brief.trim() ? buildDraftFromUserCopy(brief, { platform, pageCount }) : null;
  const deconstructFormats = ARTICLE_DECONSTRUCT_FORMATS[platform] || ARTICLE_DECONSTRUCT_FORMATS.xiaohongshu;
  const articleAnalysis = isDeconstruct && brief.trim() ? analyzeSourceArticle(brief, platform) : null;
  const activeDeconstructFormat = deconstructFormats.find(f => f.id === deconstructFormatId)
    || (articleAnalysis ? deconstructFormats.find(f => f.id === articleAnalysis.suggestedFormatId) : null)
    || deconstructFormats[0];
  return h('section', {
    className: c('hero-composer-zone') + ' ' + c('zen-composer-zone') + (compact ? ' ' + c('brief-compact') : ''),
    style: accentColor ? { '--cs-hero-accent': accentColor } : undefined,
  },
    h('div', { className: c('hero-masthead') + ' ' + c('zen-masthead') },
      h('h2', { className: c('hero-display-title') }, t(compact ? 'assistantTitle' : isWeChat ? 'zenHeroTitleWechat' : 'zenHeroTitleXhs'))),

    h('div', { className: c('omni-composer') },
      setComposerMode && h('div', { className: c('composer-head-row') },
        h('div', { className: c('composer-mode-bar'), role: 'tablist', 'aria-label': t('composerModeAi') },
          h('button', {
            type: 'button', role: 'tab', 'aria-selected': !isByoCopy && !isDeconstruct,
            className: c('composer-mode-btn') + (!isByoCopy && !isDeconstruct ? ' ' + c('composer-mode-active') : ''),
            onClick: () => setComposerMode('ai'),
          }, h(Icon, { kind: 'spark', size: 12 }), t('composerModeAi')),
          h('button', {
            type: 'button', role: 'tab', 'aria-selected': isDeconstruct,
            className: c('composer-mode-btn') + (isDeconstruct ? ' ' + c('composer-mode-active') : ''),
            onClick: () => setComposerMode('deconstruct'),
          }, h(Icon, { kind: 'layers', size: 12 }), t('composerModeDeconstruct')),
          h('button', {
            type: 'button', role: 'tab', 'aria-selected': isByoCopy,
            className: c('composer-mode-btn') + (isByoCopy ? ' ' + c('composer-mode-active') : ''),
            onClick: () => setComposerMode('byo-copy'),
          }, h(Icon, { kind: 'text', size: 12 }), t('composerModeByoCopy'))),
        h('small', { className: c('composer-mode-caption') },
          t(isDeconstruct ? 'composerModeHintDeconstruct' : isByoCopy ? 'composerModeHintByo' : 'composerModeHintAi'))),
      h('textarea', {
        id: 'cs-ddb4-brief-input',
        ref: briefInputRef,
        className: c('omni-input'), rows: isSourceTextMode ? 7 : (compact ? 3 : 3), maxLength: 50000,
        'aria-label': t(isDeconstruct ? 'composerModeDeconstruct' : isByoCopy ? 'composerModeByoCopy' : 'brief'),
        value: brief,
        placeholder: t(isDeconstruct ? 'deconstructHint' : isByoCopy ? (isWeChat ? 'byoCopyHintWechat' : 'byoCopyHintXhs') : (isWeChat ? 'wechatBriefHint' : 'briefHint')),
        onChange: e => setBrief(e.target.value),
        onDragOver: isDeconstruct ? e => { e.preventDefault(); } : undefined,
        onDrop: isDeconstruct ? e => {
          const f = e.dataTransfer?.files?.[0];
          if (f && /\.(txt|md|markdown)$/i.test(f.name || '')) {
            e.preventDefault();
            void f.text().then(txt => { if (txt) setBrief(txt.slice(0, 50000)); }).catch(() => {});
          }
        } : undefined,
        onKeyDown: e => {
          if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && !disabled) {
            e.preventDefault();
            if (isDeconstruct) onDeconstructArticle?.({ text: brief, formatId: activeDeconstructFormat?.id });
            else if (isByoCopy) onCreateFromCopy?.({ text: brief, aiVisualOnly: false });
            else launchWithOutline('full');
          }
        },
      }),
      isDeconstruct && h('div', { className: c('byo-tools') },
        h('input', {
          ref: articleFileRef, type: 'file', accept: '.txt,.md,.markdown,text/plain,text/markdown',
          style: { display: 'none' },
          onChange: e => {
            const f = e.target.files?.[0];
            e.target.value = '';
            if (f) void f.text().then(txt => { if (txt) setBrief(txt.slice(0, 50000)); }).catch(() => {});
          },
        }),
        h('button', {
          type: 'button', className: c('quick-chip'),
          onClick: () => articleFileRef.current?.click(),
        }, '+ ', t('deconstructUploadBtn')),
        h('button', {
          type: 'button', className: c('quick-chip'),
          onClick: () => setBrief(DECONSTRUCT_ARTICLE_SAMPLE),
        }, '+ ', t('deconstructLoadSampleBtn')),
        brief.trim() && h('button', {
          type: 'button', className: c('quick-chip'),
          onClick: () => setBrief(''),
        }, t('byoClearBtn'))),
      isDeconstruct && articleAnalysis && h('div', { className: c('copy-preview-strip') },
        h(Icon, { kind: 'check', size: 12 }),
        h('span', null, t('deconstructAnalysisStrip', {
          chars: articleAnalysis.charCount,
          paras: articleAnalysis.paragraphCount,
          metrics: articleAnalysis.metricCount,
          suggested: t((deconstructFormats.find(f => f.id === articleAnalysis.suggestedFormatId) || deconstructFormats[0]).labelKey),
        }))),
      isDeconstruct && h('div', { className: c('byo-preview') },
        h('div', { className: c('byo-preview-head') },
          h('small', { className: c('field-label') }, t('deconstructFormatTitle'))),
        h('div', { className: c('format-grid') + ' ' + c(deconstructFormats.length >= 5 ? 'format-grid-3' : 'format-grid-2'), role: 'radiogroup', 'aria-label': t('deconstructFormatTitle') },
          ...deconstructFormats.map(fmt => {
            const selected = activeDeconstructFormat?.id === fmt.id;
            const recommended = articleAnalysis?.suggestedFormatId === fmt.id;
            return h('button', {
              type: 'button', key: fmt.id, role: 'radio', 'aria-checked': selected,
              className: c('format-card') + (selected ? ' ' + c('format-card-active') : ''),
              onClick: () => {
                setDeconstructFormatId?.(fmt.id);
                if (fmt.defaultPages) setPageCount?.(fmt.defaultPages);
              },
            },
              h('div', { className: c('row') },
                h('strong', null, t(fmt.labelKey)),
                recommended && h('span', { className: c('format-rec') }, t('deconstructRecBadge'))),
              h('small', null, t(fmt.descKey)));
          }))),
      isByoCopy && h('div', { className: c('byo-tools') },
        h('button', {
          type: 'button', className: c('quick-chip'),
          onClick: () => insertDividerAtCursor(briefInputRef.current, brief, setBrief),
        }, '+ ', t('byoInsertDividerBtn')),
        h('button', {
          type: 'button', className: c('quick-chip'),
          onClick: () => setBrief(BYO_COPY_SAMPLES[platform] || BYO_COPY_SAMPLES.xiaohongshu),
        }, '+ ', t('byoLoadSampleBtn')),
        brief.trim() && h('button', {
          type: 'button', className: c('quick-chip'),
          onClick: () => setBrief(''),
        }, t('byoClearBtn'))),
      isByoCopy && copyPreview && copyPreview.pages?.length > 0 && h('div', { className: c('byo-preview') },
        h('div', { className: c('byo-preview-head') },
          h('span', { className: c('copy-preview-strip') },
            h(Icon, { kind: 'check', size: 12 }),
            h('span', null, t('byoCopyPreviewBadge', { title: copyPreview.title, count: copyPreview.pages.length })))),
        h('div', { className: c('byo-chips') },
          ...copyPreview.pages.map((pg, idx) => h('span', { key: pg.id || idx, className: c('byo-chip') },
            h('b', { className: c('byo-chip-idx') }, String(idx + 1).padStart(2, '0')),
            h('em', { className: c('byo-chip-tag') }, PAGE_LAYOUT_SHORT_ZH[pg.template] || pg.template || '卡片'),
            h('span', null, Array.from(pg.heading || '').slice(0, 12).join('')))))),
      (recalledMatches.length > 0 || selectedAccount?.voiceDna?.promptRule) && h('div', { className: c('rag-recall-strip') },
        selectedAccount?.voiceDna?.promptRule && h('span', { className: c('rag-dna-pill'), title: selectedAccount.voiceDna.summary || '' },
          h(Icon, { kind: 'spark', size: 11 }), t('voiceDnaActiveBadge', { name: selectedAccount.name || '' })),
        recalledMatches.length > 0 && h(React.Fragment, null,
          h('small', { className: c('rag-recall-label') }, t('ragRecalledLabel', { count: activeRecalled.length })),
          ...recalledMatches.map(m => {
            const on = !excludedRecallIds.includes(m.item.id);
            return h('button', {
              type: 'button', key: m.item.id,
              className: c('rag-recall-chip') + (on ? ' ' + c('rag-recall-on') : ''),
              title: `${m.item.content}\n${t('ragMatchedWords')}: ${m.matchedKeywords.join(', ')}`,
              onClick: () => toggleRecalled(m.item.id),
            }, on ? '✓ ' : '+ ', m.item.title, m.matchedKeywords[0] && h('em', null, m.matchedKeywords[0]));
          }))),
      drawer === 'options' && h('div', { className: c('omni-drawer') + ' ' + c('omni-options-drawer') },
        h('div', { className: c('omni-options-grid') },
          h(Field, { label: t('account') },
            h('select', { className: c('omni-select'), value: accountId, onChange: e => setAccountId(e.target.value) },
              h('option', { value: '' }, t('general')),
              ...platformAccounts.map(account => h('option', { key: account.id, value: account.id }, account.name + (account.platform === 'all' ? ' · ' + t('platformTag_all') : ''))))),
          setTargetLength && h(Field, { label: t('targetLengthLabel') },
            h('select', {
              className: c('omni-select'),
              value: targetLength === 'auto' || lengthOptions.some(o => o.id === targetLength) ? targetLength : 'auto',
              onChange: e => {
                const nextLen = e.target.value;
                setTargetLength(nextLen);
                const opt = lengthOptions.find(o => o.id === nextLen);
                if (opt?.recommendedPages) setPageCount(opt.recommendedPages);
              },
            },
              h('option', { value: 'auto' }, t('optAutoFree')),
              ...lengthOptions.map(opt => h('option', { key: opt.id, value: opt.id }, t(opt.label))))),
          isWeChat && setWechatVoiceStyle && h(Field, { label: t('wcVoiceLabel') },
            h('select', {
              className: c('omni-select'),
              value: wechatVoiceStyle === 'auto' || WECHAT_VOICE_STYLES.some(v => v.id === wechatVoiceStyle) ? wechatVoiceStyle : 'auto',
              onChange: e => setWechatVoiceStyle(e.target.value),
            },
              h('option', { value: 'auto' }, t('optAutoFree')),
              ...WECHAT_VOICE_STYLES.map(v => h('option', { key: v.id, value: v.id }, t(v.labelKey))))),
          setContentHookStyle && h(Field, { label: t('hookLensLabel') },
            h('select', { className: c('omni-select'), value: CONTENT_HOOK_LENSES.some(item => item.id === contentHookStyle) ? contentHookStyle : 'auto', onChange: e => setContentHookStyle(e.target.value) },
              ...CONTENT_HOOK_LENSES.map(lens => h('option', { key: lens.id, value: lens.id }, t(lens.labelKey))))),
          h(Field, { label: t(isWeChat ? 'wechatPageCountLabel' : 'pageCount') },
            h('select', { className: c('omni-select'), value: pageChoices.includes(pageCount) ? pageCount : pageChoices[0], onChange: e => setPageCount(Number(e.target.value)) },
              ...pageChoices.map(count => h('option', { key: count, value: count }, isWeChat ? t('wechatFigsCount', { count: count - 1 }) : t('pagesCount', { count }))))),
          setVisualMode && h(Field, { label: t('visualModeLabel') },
            h('select', { className: c('omni-select'), value: visualMode === 'ai-svg' ? 'ai-svg' : 'studio', onChange: e => setVisualMode(e.target.value) },
              h('option', { value: 'studio' }, t('visualModeStudio')),
              h('option', { value: 'ai-svg' }, t('visualModeAiSvg')))),
          !isWeChat && setXhsCreativeMode && h(Field, { label: t('xhsModeLabel') },
            h('select', { className: c('omni-select'), value: xhsCreativeMode === 'structured' ? 'structured' : 'free', onChange: e => setXhsCreativeMode(e.target.value) },
              h('option', { value: 'free' }, t('xhsModeFree')),
              h('option', { value: 'structured' }, t('xhsModeStructured')))),
          !isWeChat && xhsCreativeMode === 'structured' && h(Field, { label: t('writingMethod') },
            h('select', { className: c('omni-select'), value: recipe, onChange: e => setRecipe(e.target.value) },
              ...['auto', ...recipeIds].map(id => h('option', { key: id, value: id }, t('recipe_' + id)))))),
        h('div', { className: c('actions') },
          isWeChat && h(Button, { small: true, subtle: true, onClick: () => toggleDrawer('outline') }, h(Icon, { kind: 'layers', size: 12 }), t('wcOutlineBtn'), activeOutline.length > 0 ? ` (${activeOutline.length})` : ''),
          winningMemory.count > 0 && setUseWinningMemory && h(Button, { small: true, subtle: !useWinningMemory, className: useWinningMemory ? c('chip-active') : '', onClick: () => setUseWinningMemory(v => !v) }, h(Icon, { kind: 'orbit', size: 12 }), t('winningMemoryToggle', { count: winningMemory.count })),
          h(Button, { small: true, subtle: true, onClick: () => toggleDrawer('guide') }, h(Icon, { kind: 'info', size: 12 }), t('homeMethodBtn')))),
      drawer === 'outline' && isWeChat && h('div', { className: c('omni-drawer') + ' ' + c('wc-outline-drawer') },
        h('div', { className: c('row') },
          h('strong', null, h(Icon, { kind: 'layers', size: 13 }), ' ', t('wcOutlineTitle')),
          h('div', { className: c('actions') },
            h(Button, {
              small: true, primary: outlineChapters.length === 0,
              onClick: () => setOutlineChapters(buildWeChatOutlineTemplate(brief, targetLength)),
            }, h(Icon, { kind: 'wand', size: 12 }), t('wcOutlineGenerateBtn')),
            h(Button, {
              small: true, subtle: true,
              onClick: () => setOutlineChapters(prev => [...prev, `${String(prev.length + 1).padStart(2, '0')} `]),
            }, h(Icon, { kind: 'plus', size: 12 }), t('wcOutlineAddChapter')),
            outlineChapters.length > 0 && h(Button, { small: true, subtle: true, onClick: () => setOutlineChapters([]) }, t('wcOutlineClearBtn')))),
        outlineChapters.length > 0 && h('div', { className: c('wc-outline-list') },
          ...outlineChapters.map((ch, idx) => h('div', { key: idx, className: c('wc-outline-row') },
            h('span', { className: c('wc-outline-prefix') }, '##'),
            h('input', {
              value: ch, maxLength: 120,
              placeholder: t('wcOutlinePlaceholder'),
              onChange: e => updateOutlineChapter(idx, e.target.value),
            }),
            h('button', { type: 'button', className: c('icon-btn'), disabled: idx === 0, onClick: () => moveOutlineChapter(idx, -1), 'aria-label': t('moveUp') }, '↑'),
            h('button', { type: 'button', className: c('icon-btn'), disabled: idx === outlineChapters.length - 1, onClick: () => moveOutlineChapter(idx, 1), 'aria-label': t('moveDown') }, '↓'),
            h('button', { type: 'button', className: c('icon-btn'), onClick: () => removeOutlineChapter(idx), 'aria-label': t('deletePage') }, '×'))))),
      drawer === 'guide' && h(RootModalPortal, {
        open: true,
        onEscape: () => setDrawer(null),
        render: () => h('div', {
          className: c('lightbox') + ' ' + c('prose-modal-backdrop'),
          role: 'dialog', 'aria-modal': true, 'aria-label': t('homeMethodBtn'),
          onClick: e => { if (e.target === e.currentTarget) setDrawer(null); },
        },
        h('div', { className: c('prose-modal-card') + ' ' + c('compact-modal-card') },
          h('header', { className: c('prose-modal-head') },
            h('div', { className: c('prose-modal-title-group') },
              h(Icon, { kind: 'info', size: 15 }),
              h('strong', null, t('homeMethodBtn')),
              state.writingGuide && h('span', { className: c('badge') }, t('writingGuideVersion', { version: state.writingGuide.version }))),
            h(Button, { small: true, subtle: true, 'aria-label': t('proseModalClose'), onClick: () => setDrawer(null) }, h(Icon, { kind: 'close', size: 15 }))),
          h('div', { className: c('detail-modal-body') },
            state.writingGuide ? h(React.Fragment, null,
              h('div', { className: c('row') },
                h('strong', null, t('recipe_' + recipe)),
                h('small', { className: c('muted') }, t('writingCallBudget', { count: state.writingGuide.limits?.maxModelCalls ?? 7 }))),
              h('p', { className: c('muted') }, t('recipeHelp_' + recipe)),
              isWeChat && state.writingGuide.wechatCraftStandard?.pillars?.length > 0 && h('div', { className: c('wc-craft-box') },
                h('div', { className: c('row') },
                  h('strong', null, h(Icon, { kind: 'spark', size: 13 }), ' ', t('wcCraftStandardTitle')),
                  h('span', { className: c('badge') }, state.writingGuide.wechatCraftStandard.pillars.length, ' 条')),
                h('ul', { className: c('wc-craft-list') },
                  ...state.writingGuide.wechatCraftStandard.pillars.map(item => h('li', { key: item.id },
                    h('b', null, item.name, '：'),
                    h('span', null, item.rule))))))
              : h('p', { className: c('muted') }, t(state.guideError ? 'writingGuideUnavailable' : 'writingGuideLoading'))),
          h('footer', { className: c('prose-modal-foot') },
            h('span', null),
            h(Button, { small: true, primary: true, onClick: () => setDrawer(null) }, t('proseModalClose'))))),
      }),
      drawer === 'materials' && h('div', { className: c('omni-drawer') },
        (() => {
          const vault = readLocalVault(MATERIALS_KEY, DEFAULT_MATERIALS);
          return vault.length > 0 && h('div', { className: c('vault-chip-bar') },
            h('small', null, t('materialsVaultTitle')),
            h('div', { className: c('chip-row') }, ...vault.slice(0, 6).map(item => h('button', {
              type: 'button', key: item.id, className: c('quick-chip'),
              onClick: () => setMaterials(prev => (prev.trim() ? prev.trim() + '\n\n' : '') + `【${item.title}】${item.content}`),
            }, '+ ', item.title))));
        })(),
        h(Field, { label: t('writingMaterialsLabel'), hint: t('writingMaterialsHelp') },
          h('textarea', { rows: 3, maxLength: 20000, value: materials, placeholder: t('writingMaterialsHint'), onChange: e => setMaterials(e.target.value) }))),
      h('div', { className: c('omni-dock') },
        h('div', { className: c('omni-pills') },
          !isSourceTextMode ? h(React.Fragment, null,
            h('button', {
              type: 'button',
              className: c('omni-micro-btn') + ' ' + c('enhance-pill'),
              disabled: disabled || !brief.trim(),
              title: t('enhancePromptTitle'),
              'aria-label': t('enhancePromptTitle'),
              onClick: () => {
                const lang = t('platformXhs') === '小红书' ? 'zh' : 'en';
                const res = enhanceCreativeBrief(brief, { platform, account: selectedAccount, lang });
                if (res.enhanced) {
                  setBrief(res.text);
                  onNotify?.(t('enhancePromptDone'));
                  requestAnimationFrame(() => briefInputRef.current?.focus());
                } else {
                  onNotify?.(t('enhancePromptAlreadyRich'));
                }
              },
            }, h(Icon, { kind: 'wand', size: 12 }), t('enhancePromptBtn')),
            setLiveSearchEnabled && h('button', {
              type: 'button',
              className: c('omni-micro-btn') + (liveSearchEnabled ? ' ' + c('omni-micro-active') : ''),
              'aria-pressed': liveSearchEnabled,
              onClick: () => setLiveSearchEnabled(v => !v),
            }, h(Icon, { kind: 'orbit', size: 12 }), t('composerLiveSearch')),
            h('button', {
              type: 'button',
              className: c('omni-micro-btn') + (drawer === 'materials' || materialsChars > 0 ? ' ' + c('omni-micro-active') : ''),
              'aria-expanded': drawer === 'materials',
              onClick: () => toggleDrawer('materials'),
            }, h(Icon, { kind: 'text', size: 12 }), t('homeMaterialsBtn'), materialsChars > 0 ? ` (${materialsChars})` : ''),
            h('button', {
              type: 'button',
              className: c('omni-micro-btn') + (drawer === 'options' || extraOptionsCount > 0 ? ' ' + c('omni-micro-active') : ''),
              'aria-expanded': drawer === 'options',
              onClick: () => toggleDrawer('options'),
            }, h(Icon, { kind: 'settings', size: 12 }), t('zenMoreOptions'), extraOptionsCount > 0 ? ` (${extraOptionsCount})` : ''))
          : h(React.Fragment, null,
            setVisualMode && h('select', {
              className: c('omni-select'),
              'aria-label': t('visualModeLabel'),
              value: visualMode === 'ai-svg' ? 'ai-svg' : 'studio',
              onChange: e => setVisualMode(e.target.value),
            },
              h('option', { value: 'studio' }, t('visualModeStudio')),
              h('option', { value: 'ai-svg' }, t('visualModeAiSvg'))),
            h('select', { className: c('omni-select') + ' ' + c('omni-select-xs'), 'aria-label': t('pageCount'), value: pageChoices.includes(pageCount) ? pageCount : pageChoices[0], onChange: e => setPageCount(Number(e.target.value)) },
              ...pageChoices.map(count => h('option', { key: count, value: count }, t(isWeChat ? 'wechatFigsCount' : 'pagesCount', { count: isWeChat ? Math.max(1, count - 1) : count })))),
            !isByoCopy && h('button', {
              type: 'button',
              className: c('omni-micro-btn') + (drawer === 'options' || extraOptionsCount > 0 ? ' ' + c('omni-micro-active') : ''),
              'aria-expanded': drawer === 'options',
              onClick: () => toggleDrawer('options'),
            }, h(Icon, { kind: 'settings', size: 12 }), t('zenMoreOptions'), extraOptionsCount > 0 ? ` (${extraOptionsCount})` : ''))),
        h('div', { className: c('omni-actions') },
          onBlank && h(Button, { small: true, subtle: true, disabled: !!state.pending.create, onClick: onBlank }, t(isWeChat ? 'wechatBlankBtn' : 'blankNote')),
          isDeconstruct
            ? h(Button, {
                primary: true, small: true, disabled,
                onClick: () => onDeconstructArticle?.({ text: brief, formatId: activeDeconstructFormat?.id }),
              }, h(Icon, { kind: 'layers', size: 14 }), t(state.pending.start || state.pending.create ? 'starting' : 'deconstructSubmitBtn', { format: t(activeDeconstructFormat?.labelKey || 'fmt_xhs_tutorial') }))
            : isByoCopy
            ? h(React.Fragment, null,
                h(Button, { small: true, subtle: true, disabled, onClick: () => onCreateFromCopy?.({ text: brief, aiVisualOnly: true }) }, t('byoCopyAiVisualBtn')),
                h(Button, { primary: true, small: true, disabled, onClick: () => onCreateFromCopy?.({ text: brief, aiVisualOnly: false }) },
                  h(Icon, { kind: 'design', size: 14 }), t(state.pending.start || state.pending.create ? 'starting' : visualMode === 'ai-svg' ? 'byoCopyBuildSvgBtn' : 'byoCopyBuildDirectBtn')))
            : h(React.Fragment, null,
                h(Button, { small: true, subtle: true, disabled, onClick: () => launchWithOutline('full', { mode: 'discuss' }) }, h(Icon, { kind: 'comment', size: 13 }), t('composerDiscussBtn')),
                h(Button, { primary: true, small: true, disabled, onClick: () => launchWithOutline('full', { mode: 'write' }) },
                   h(Icon, { kind: 'spark', size: 14 }), t(state.pending.start || state.pending.create ? 'starting' : 'composerGenerateDraft'))))),
      (!isByoCopy || visualMode === 'ai-svg') && h('div', { className: c('composer-model-status') },
        h('small', { role: 'status' }, t(modelStatus, { model: textRoute?.model || '' })),
        onSettings && h(Button, { small: true, subtle: true, onClick: () => onSettings('text') }, t(modelStatus === 'composerModelSelected' ? 'composerSwitchModelBtn' : 'textSettings')))),

    !isSourceTextMode && h('div', { className: c('hero-starters-row') + ' ' + c('zen-starters-row') },
      ...starters.map(item => h('button', {
        type: 'button', key: item.id, className: c('ghost-starter'),
        onClick: () => { setBrief(t(item.prompt)); setRecipe(item.id); },
      }, t(item.label)))));
}

function Versions({ note, model, state, t, compact = false }) {
  const [open, setOpen] = useState(false);
  const [restoreId, setRestoreId] = useState(null);
  const openModal = () => {
    setOpen(true);
    setRestoreId(null);
    void model.loadVersions(note.id);
  };
  return h(React.Fragment, null,
    compact
      ? h('button', { type: 'button', className: c('dual-head-link'), onClick: openModal }, t('dualVersionsBtn'))
      : h('div', { className: c('modal-trigger-card') },
          h('div', { className: c('modal-trigger-copy') },
            h('strong', null, h(Icon, { kind: 'clock', size: 14 }), ' ', t('versions')),
            h('small', null, t('versionsHelp'))),
          h(Button, { small: true, subtle: true, onClick: openModal }, h(Icon, { kind: 'clock', size: 13 }), t('openVersionsModalBtn'))),
    open && h(RootModalPortal, {
      open: true,
      onEscape: () => setOpen(false),
      render: () => h('div', {
        className: c('lightbox') + ' ' + c('prose-modal-backdrop'),
        role: 'dialog', 'aria-modal': true, 'aria-label': t('versions'),
        onClick: e => { if (e.target === e.currentTarget) setOpen(false); },
      },
      h('div', { className: c('prose-modal-card') + ' ' + c('compact-modal-card') },
        h('header', { className: c('prose-modal-head') },
          h('div', { className: c('prose-modal-title-group') },
            h(Icon, { kind: 'clock', size: 15 }),
            h('strong', null, t('versions'))),
          h(Button, { small: true, subtle: true, 'aria-label': t('proseModalClose'), onClick: () => setOpen(false) }, h(Icon, { kind: 'close', size: 15 }))),
        h('div', { className: c('detail-modal-body') },
          h('p', { className: c('muted') }, t('versionsHelp')),
          state.pending['versions:' + note.id]
            ? h('p', null, t('busy'))
            : !state.versions[note.id]?.length
              ? h('p', { className: c('muted') }, t('noVersions'))
              : state.versions[note.id].map(version => h('div', { key: version.id, className: c('version-row') },
                  h('span', null, version.label, h('small', null, new Date(version.createdAt).toLocaleString())),
                  h('div', { className: c('actions') },
                    h(Button, { small: true, primary: restoreId === version.id, disabled: state.pending['restore:' + version.id], onClick: async () => {
                      if (restoreId !== version.id) setRestoreId(version.id);
                      else if (await model.restoreVersion(version.id, note.id)) { setRestoreId(null); setOpen(false); }
                    } }, t(restoreId === version.id ? 'restoreConfirm' : 'restore')),
                    restoreId === version.id && h(Button, { small: true, subtle: true, onClick: () => setRestoreId(null) }, t('cancel')))))),
        h('footer', { className: c('prose-modal-foot') },
          h('span', null),
          h(Button, { small: true, subtle: true, onClick: () => setOpen(false) }, t('proseModalClose'))))),
    }));
}

function InteractiveAnnotateThumb({ src, callout, onChange, t }) {
  const stageRef = useRef(null);
  const [dragStart, setDragStart] = useState(null);
  const box = callout || { x: 0.12, y: 0.18, w: 0.62, h: 0.36, label: '核心重点' };
  const relPos = e => {
    const rect = stageRef.current?.getBoundingClientRect();
    if (!rect || !rect.width || !rect.height) return null;
    return {
      x: Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width)),
      y: Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height)),
    };
  };
  const onDown = e => {
    const pt = relPos(e);
    if (!pt) return;
    e.preventDefault();
    setDragStart(pt);
  };
  const onMove = e => {
    if (!dragStart) return;
    const pt = relPos(e);
    if (!pt) return;
    const x = Number(Math.min(dragStart.x, pt.x).toFixed(3));
    const y = Number(Math.min(dragStart.y, pt.y).toFixed(3));
    const w = Number(Math.max(0.08, Math.abs(pt.x - dragStart.x)).toFixed(3));
    const h = Number(Math.max(0.08, Math.abs(pt.y - dragStart.y)).toFixed(3));
    onChange({ ...box, x, y, w: Math.min(1 - x, w), h: Math.min(1 - y, h) });
  };
  const onUp = () => setDragStart(null);
  return h('div', { className: c('annotate-editor') },
    h('div', {
      ref: stageRef,
      className: c('annotate-stage'),
      title: t('photoAnnotateDragHint'),
      onMouseDown: onDown,
      onMouseMove: onMove,
      onMouseUp: onUp,
      onMouseLeave: onUp,
    },
      h('img', { src, alt: '', draggable: false }),
      h('div', {
        className: c('annotate-rect'),
        style: {
          left: `${Math.round(box.x * 100)}%`,
          top: `${Math.round(box.y * 100)}%`,
          width: `${Math.round(box.w * 100)}%`,
          height: `${Math.round(box.h * 100)}%`,
        },
      }, box.label && h('span', null, box.label))),
    h('div', { className: c('annotate-controls') },
      h('small', { className: c('muted') }, t('photoAnnotateDragHint')),
      h('input', {
        value: box.label || '',
        maxLength: 40,
        placeholder: t('photoAnnotateLabelHint'),
        onChange: e => onChange({ ...box, label: e.target.value }),
      })));
}

function NoteEditor({ entry, model, state, t, start, onSettings, step, setStep, activeSlide, setActiveSlide, onPreviewPage, onZoom, onOpenProseModal, onFixSuggestion, onFillCopilot, onBrainstormHooks, onStartDerivative, onCopyWeChatHtml, onOpenPushWeChat, onConvertPlatform, onNotify, proseTurns = [], onAppendProseTurn = null, onClearProseTurns = null, hideRevision = false, hideStepTabs = false }) {
  const { note, dirty, saving, error, canUndo, canRedo } = entry;
  const isWeChat = note.platform === 'wechat';
  const [inlineBodyOpen, setInlineBodyOpen] = useState(() => !note.body?.trim());
  const [prosePrompt, setProsePrompt] = useState('');
  const [proseMode, setProseMode] = useState('write');
  const [proseLiveSearch, setProseLiveSearch] = useState(false);
  const [moreToolsOpen, setMoreToolsOpen] = useState(false);
  useEffect(() => { setInlineBodyOpen(!note.body?.trim()); setProsePrompt(''); setMoreToolsOpen(false); }, [note.id]);
  const [instruction, setInstruction] = useState(''), [discard, setDiscard] = useState(false), [deletePageId, setDeletePageId] = useState(null), [confirmSyncPages, setConfirmSyncPages] = useState(false);
  const [artCue, setArtCue] = useState('');
  const [designView, setDesignView] = useState('all');
  useEffect(() => setArtCue(''), [note.id]);
  const [dragIndex, setDragIndex] = useState(null);
  const [materialsOpen, setMaterialsOpen] = useState(false);
  const [refDrawerOpen, setRefDrawerOpen] = useState(false);
  const [activeChapterIdx, setActiveChapterIdx] = useState(0);
  const [selectionText, setSelectionText] = useState('');
  const bodyInputRef = useRef(null);
  const copyInputRefs = useRef({});
  const slideCardRefs = useRef({});
  const [materialsVault, setMaterialsVault] = useState(() => readLocalVault(MATERIALS_KEY, DEFAULT_MATERIALS));
  const [newMatCat, setNewMatCat] = useState('case');
  const [newMatTitle, setNewMatTitle] = useState('');
  const [newMatContent, setNewMatContent] = useState('');
  const [customRiskInput, setCustomRiskInput] = useState(() => readLocalVault(CUSTOM_RISKS_KEY, []).join(', '));
  const customRisks = customRiskInput.split(/[,，、\n]+/).map(v => v.trim()).filter(v => v.length >= 2);
  const saveCustomRisks = val => {
    setCustomRiskInput(val);
    writeLocalVault(CUSTOM_RISKS_KEY, val.split(/[,，、\n]+/).map(v => v.trim()).filter(v => v.length >= 2));
  };
  const addMaterialCard = () => {
    if (!newMatTitle.trim() || !newMatContent.trim()) return;
    const next = [{ id: 'mat-' + Date.now().toString(36), category: newMatCat, title: newMatTitle.trim().slice(0, 60), content: newMatContent.trim().slice(0, 1200) }, ...materialsVault].slice(0, 40);
    setMaterialsVault(next); writeLocalVault(MATERIALS_KEY, next);
    setNewMatTitle(''); setNewMatContent('');
    onNotify?.(t('toastMaterialSaved'));
  };
  const removeMaterialCard = id => {
    const next = materialsVault.filter(m => m.id !== id);
    setMaterialsVault(next); writeLocalVault(MATERIALS_KEY, next);
  };
  const handleUploadSlideMediaFile = async (pageId, file, slot = 'primary') => {
    if (!file) return;
    try {
      const dataUrl = await compressImageFileToDataUrl(file, 1800);
      const updated = await model.uploadPageMedia(note.id, pageId, dataUrl, slot);
      if (updated) onNotify?.(t(slot === 'secondary' ? 'toastMediaUploadedB' : 'toastMediaUploaded'));
    } catch {}
  };
  const handleUploadSlideMedia = async (pageId, e, slot = 'primary') => {
    const file = e.target.files?.[0];
    e.target.value = '';
    await handleUploadSlideMediaFile(pageId, file, slot);
  };
  const handleRemoveSlideMedia = async (pageId, slot = 'primary') => {
    const updated = await model.removePageMedia(note.id, pageId, slot);
    if (updated) onNotify?.(t('toastMediaRemoved'));
  };
  const handleVisionCaptionSlide = async (index, page) => {
    if (!page?.mediaAssetId) return;
    const res = await model.captionSlideVision({ noteId: note.id, pageId: page.id });
    if (res?.error) {
      onNotify?.(res.error.message || t('error', { message: res.error.code || 'failed' }));
      return;
    }
    if (res?.caption) {
      const cap = res.caption;
      updatePage(index, {
        heading: cap.heading || page.heading,
        copy: cap.copy || page.copy,
        ...(cap.photoStyle ? { photoStyle: cap.photoStyle } : {}),
        ...(cap.photoCallout ? { photoCallout: cap.photoCallout } : {}),
      });
      onNotify?.(t(res.visionMode === 'multimodal-ai' ? 'toastSlideCaptionedVision' : 'toastSlideCaptionedContext'));
    }
  };
  const [topics, setTopics] = useState(note.topics.map(v => '#' + v).join(' '));
  const topicsFocused = useRef(false);
  useEffect(() => { if (!topicsFocused.current) setTopics(note.topics.map(v => '#' + v).join(' ')); }, [note.topics]);
  useEffect(() => setConfirmSyncPages(false), [note.id]);
  useEffect(() => {
    const onUndoKey = e => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
      const tag = document.activeElement?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      const k = e.key.toLowerCase();
      if (k === 'z' && !e.shiftKey) { if (model.undo(note.id)) e.preventDefault(); }
      else if ((k === 'z' && e.shiftKey) || k === 'y') { if (model.redo(note.id)) e.preventDefault(); }
    };
    window.addEventListener('keydown', onUndoKey);
    return () => window.removeEventListener('keydown', onUndoKey);
  }, [note.id]);
  const safeSlide = note.pages.length ? Math.min(activeSlide, note.pages.length - 1) : 0;
  const change = patch => model.change(note.id, patch);
  const updatePage = (index, patch) => change({ pages: note.pages.map((page, i) => i === index ? { ...page, ...patch } : page) });
  const addPage = () => {
    const next = [...note.pages, createBlankPage(note.pages)];
    change({ pages: next });
    setActiveSlide(next.length - 1);
  };
  const duplicateSlide = index => {
    const src = note.pages[index];
    if (!src) return;
    const copy = { ...createBlankPage(note.pages), heading: src.heading, copy: src.copy, ...(src.imagePrompt ? { imagePrompt: src.imagePrompt } : {}), ...(src.template ? { template: src.template } : {}) };
    const next = [...note.pages];
    next.splice(index + 1, 0, copy);
    change({ pages: next });
    setActiveSlide(index + 1);
  };
  const movePage = (index, direction) => {
    const target = index + direction;
    if (target < 0 || target >= note.pages.length) return;
    change({ pages: moveNotePage(note.pages, index, direction) });
    setActiveSlide(target);
  };
  const removePage = id => {
    const next = note.pages.filter(page => page.id !== id);
    change({ pages: next });
    setDeletePageId(null);
    setActiveSlide(Math.max(0, Math.min(safeSlide, next.length - 1)));
  };
  const imgStatus = imageConfigStatus(state.settings);
  const imageReady = imgStatus.ready;
  const complete = hasFinishedPages(note);
  const imagesCount = note.pages.filter(page => isFinishedPage(note, page)).length;
  const native = isNativeDesign(note);
  const local = isEditorialDesign(note);
  const hybrid = isHybridDesign(note);
  const mode = local ? EDITORIAL_TEMPLATE : hybrid ? HYBRID_TEMPLATE : native ? NATIVE_TEMPLATE : 'classic';
  const changeMode = value => {
    const preset = resolveVisualStyle(note);
    const wechatExtras = {
      ...(note.design?.aspectRatio ? { aspectRatio: note.design.aspectRatio } : {}),
      ...(note.design?.wechatFigureRatio ? { wechatFigureRatio: note.design.wechatFigureRatio } : {}),
      ...(note.design?.wechatTheme ? { wechatTheme: note.design.wechatTheme } : {}),
      ...(note.design?.brandMark ? { brandMark: note.design.brandMark } : {}),
    };
    const design = value === EDITORIAL_TEMPLATE
      ? applyVisualStyle(note, preset.id, EDITORIAL_TEMPLATE)
      : value === HYBRID_TEMPLATE
        ? applyVisualStyle(note, preset.id, HYBRID_TEMPLATE)
        : value === NATIVE_TEMPLATE
          ? applyVisualStyle(note, preset.id, NATIVE_TEMPLATE)
          : { template: 'editorial', style: 'clean modern editorial illustration', palette: [...preset.palette], ...wechatExtras };
    change({ design });
  };
  const effectiveStep = step === 'design' ? 'images' : step;
  const selectStyle = styleId => {
    change({ design: applyVisualStyle(note, styleId, NATIVE_TEMPLATE) });
  };
  const pendingImages = pendingImageRun(state, note.id);
  const proseChatBusy = !!state.pending['prose-chat:' + note.id];
  const proseMetaBusy = !!state.pending['prose-meta:' + note.id];
  const handleProseChat = async (rawPrompt, { modeOverride = null } = {}) => {
    const prompt = String(rawPrompt !== undefined ? rawPrompt : prosePrompt).trim();
    if (!prompt || proseChatBusy) return;
    const activeMode = modeOverride || proseMode;
    if (rawPrompt === undefined) setProsePrompt('');
    const wasEmpty = !String(note.body || '').trim();
    onAppendProseTurn?.(note.id, { role: 'user', mode: activeMode, text: prompt });
    const history = (Array.isArray(proseTurns) ? proseTurns : []).slice(-16).map(item => ({ role: item.role, content: String(item.text || '').slice(0, 2000) }));
    const res = await model.proseChat({
      noteId: note.id,
      platform: note.platform || 'xiaohongshu',
      ...(note.accountId ? { accountId: note.accountId } : {}),
      currentTitle: note.title || '',
      currentBody: note.body || '',
      instruction: prompt,
      liveSearch: proseLiveSearch,
      mode: activeMode,
      history,
    });
    if (res?.cancelled) {
      if (rawPrompt === undefined) setProsePrompt(prompt);
      onAppendProseTurn?.(note.id, { role: 'assistant', mode: 'discuss', text: t('toastProseCancelled') });
      onNotify?.(t('toastProseCancelled'), 'warn');
      return;
    }
    if (!res || res.error) {
      const msg = res?.error?.message || t('error', { message: 'failed' });
      onAppendProseTurn?.(note.id, { role: 'assistant', mode: 'discuss', text: msg });
      onNotify?.(msg, 'error');
      return;
    }
    if (res.mode === 'discuss') {
      onAppendProseTurn?.(note.id, {
        role: 'assistant',
        mode: 'discuss',
        text: res.reply || '',
      });
      return;
    }
    change({
      ...(res.title ? { title: res.title } : {}),
      body: res.body || note.body,
      ...(res.topics?.length ? { topics: res.topics } : {}),
      ...(isWeChat && res.digest ? { digest: res.digest } : {}),
      status: 'writing',
    });
    setInlineBodyOpen(true);
    onAppendProseTurn?.(note.id, {
      role: 'assistant',
      mode: 'write',
      text: t(res.truncated ? 'proseChatTruncatedSummary' : 'proseChatDoneSummary', { count: textCount(res.body || '') }),
    });
    onNotify?.(t(wasEmpty ? 'toastProseWritten' : 'toastProseUpdated'));
  };
  const adoptDiscussReply = replyText => {
    const raw = String(replyText || '').trim();
    if (!raw) return;
    const parsed = parseMarkdownImport(raw, note.title || '') || { title: note.title || '', body: raw, topics: [] };
    change({
      ...(parsed.title && parsed.title !== note.title ? { title: parsed.title } : {}),
      body: parsed.body || raw,
      ...(parsed.topics?.length ? { topics: parsed.topics } : {}),
      ...(isWeChat && parsed.digest ? { digest: parsed.digest } : {}),
      status: 'writing',
    });
    setInlineBodyOpen(true);
    onNotify?.(t('toastProseAdoptedReply'));
  };
  const writeFromDiscussReply = () => {
    void handleProseChat(t('proseWriteFromDiscussPrompt'), { modeOverride: 'write' });
  };
  const handleExtractMeta = async () => {
    if (!String(note.body || '').trim() || proseMetaBusy) return;
    const res = await model.extractProseMeta(note.id, {
      platform: note.platform || 'xiaohongshu',
      ...(note.accountId ? { accountId: note.accountId } : {}),
      title: note.title || '',
      body: note.body || '',
    });
    if (!res || res.error) {
      onNotify?.(res?.error?.message || t('error', { message: 'failed' }), 'error');
      return;
    }
    const meta = res.meta || {};
    change({
      ...(!String(note.title || '').trim() && meta.title ? { title: meta.title } : {}),
      ...(Array.isArray(meta.titles) && meta.titles.length ? { titles: meta.titles } : {}),
      ...(meta.digest ? { digest: meta.digest } : {}),
      ...(Array.isArray(meta.topics) && meta.topics.length ? { topics: meta.topics } : {}),
    });
    onNotify?.(t('toastMetaExtracted'));
  };
  const launch = (stage, extra = {}) => start({ stage, noteId: note.id, ...(note.accountId ? { accountId: note.accountId } : {}), ...extra });
  const launchPaidImages = (extra = {}) => {
    if (!isNativeDesign(note)) {
      const preset = resolveVisualStyle(note);
      change({ design: applyVisualStyle(note, preset.id, NATIVE_TEMPLATE) });
    }
    return launch('images', extra);
  };
  const launchTailoredDesign = () => {
    if (!isNativeDesign(note)) {
      const preset = resolveVisualStyle(note);
      change({ design: applyVisualStyle(note, preset.id, NATIVE_TEMPLATE) });
    }
    const cue = artCue.trim();
    return launch('design', cue ? { instruction: cue } : {});
  };
  const paidMissingCount = note.pages.filter(p => !isFinishedPage(note, p)).length;
  const bespokeActive = isBespokeDesign(note);
  const canTailorDesign = !!(note.body?.trim() || note.title?.trim() || note.pages.length);
  const renderMissingCount = selectRenderPages(note, 'compose', { missingOnly: true }).length;
  const generateMissingCount = selectRenderPages(note, 'images', { missingOnly: true }).length;
  const imageRuns = state.runs.filter(run => run.noteId === note.id && isImageRun(run));
  const latestImage = imageRuns[0];
  const awaitingImageRun = imageRuns.find(run => run.status === 'awaiting-confirm') || null;
  const activeImageRun = imageRuns.find(run => activeRun(run)) || null;
  useEffect(() => {
    if (effectiveStep !== 'images') return;
    if (pendingImages && !state.runDetails[pendingImages.id]) void model.readRun(pendingImages.id);
    if (awaitingImageRun && !state.runDetails[awaitingImageRun.id]) void model.readRun(awaitingImageRun.id);
  }, [effectiveStep, pendingImages?.id, awaitingImageRun?.id]);
  const pendingApplicable = pendingImages && (pendingImages.baseRevision === undefined || pendingImages.baseRevision === note.revision);
  const imageBusy = state.pending.start || !!pendingApplicable || imageRuns.some(run => activeRun(run) || run.status === 'awaiting-confirm');
  const failedImage = ['failed', 'unknown', 'interrupted'].includes(latestImage?.status)
    && (latestImage.baseRevision === undefined || [latestImage.baseRevision, latestImage.adopted?.revision].includes(note.revision))
    ? latestImage : null;
  const uncertainImage = failedImage?.stage === 'images' && (
    ['unknown', 'interrupted'].includes(failedImage.status) || failedImage.error?.code === 'image-download-failed'
  );
  const renderVisualCommandDeck = () => {
    const pct = note.pages.length ? Math.round((imagesCount / note.pages.length) * 100) : 0;
    const awaitingDetail = awaitingImageRun ? (state.runDetails[awaitingImageRun.id] || awaitingImageRun) : null;
    const activeSwatches = Array.isArray(note.design?.palette) && note.design.palette.length ? note.design.palette.slice(0, 4) : palInfo.preset.palette;
    return h('section', { className: c('visual-command-deck'), 'aria-label': t('visualDeckTitle') },
      h('div', { className: c('art-cue-row') },
        h('input', {
          value: artCue,
          maxLength: 500,
          placeholder: t('artCuePlaceholder'),
          onChange: e => setArtCue(e.target.value),
          onKeyDown: e => { if (e.key === 'Enter' && !e.shiftKey && canTailorDesign && !state.pending.start) { e.preventDefault(); void launchTailoredDesign(); } },
        }),
        h(Button, {
          primary: !note.pages.length || !bespokeActive,
          small: true,
          disabled: !!state.pending.start || !canTailorDesign,
          onClick: launchTailoredDesign,
        }, h(Icon, { kind: 'spark', size: 13 }), t(bespokeActive ? 'redesignLayoutBtn' : 'tailorLayoutBtn'))),
      note.design?.style && h('div', { className: c('art-brief-card') },
        h('div', { className: c('row') },
          h('div', { className: c('visual-deck-meta') },
            h('strong', null, t('artBriefLabel')),
            h('span', { className: c('badge') + (bespokeActive ? ' ' + c('status-completed') : '') }, t(bespokeActive ? 'artBriefBespokeBadge' : 'artBriefPresetBadge'))),
          h('div', { className: c('art-brief-swatches'), 'aria-hidden': true },
            ...activeSwatches.map((hex, i) => h('i', { key: i, title: hex, style: { backgroundColor: hex } })))),
        h('p', null, note.design.style)),
      h('div', { className: c('visual-deck-head') },
        h('div', { className: c('visual-deck-meta') },
          h('strong', null, t('visualDeckTitle')),
          h('span', { className: c('badge') + (complete ? ' ' + c('status-completed') : '') }, t('pageAssets', { count: imagesCount, total: note.pages.length })),
          complete && h('span', { className: c('badge') + ' ' + c('status-completed') }, h(Icon, { kind: 'check', size: 11 }), t('visualDeckAllDone'))),
        h('div', { className: c('actions') },
          !imageReady
            ? h(Button, { primary: true, small: true, onClick: () => onSettings?.('image') }, h(Icon, { kind: 'settings', size: 13 }), t('goSettings'))
            : note.pages.length > 0 && h(React.Fragment, null,
                paidMissingCount > 0
                  ? h(React.Fragment, null,
                      h(Button, { primary: true, small: true, disabled: imageBusy || uncertainImage, onClick: () => launchPaidImages({ missingOnly: true }) },
                        h(Icon, { kind: 'images', size: 14 }), t('paidGenerateAllBtn', { count: paidMissingCount })),
                      note.pages[0] && !isFinishedPage(note, note.pages[0]) && h(Button, { small: true, subtle: true, disabled: imageBusy || uncertainImage, onClick: () => launchPaidImages({ pageId: note.pages[0].id }) }, t('coverFirstShort')))
                  : h(Button, { small: true, disabled: imageBusy || uncertainImage, onClick: () => launchPaidImages() }, h(Icon, { kind: 'refresh', size: 13 }), t('paidRegenerateAllBtn'))),
          h(Button, { small: true, subtle: true, onClick: addPage }, h(Icon, { kind: 'plus', size: 13 }), t('addPage')))),
      note.pages.length > 0 && h('div', { className: c('progress-track') },
        h('span', { className: c('progress-bar') + (complete ? ' ' + c('status-completed') : ''), style: { width: pct + '%' } })),
      !imageReady && h('div', { className: c('notice') },
        h('p', null, t(!imgStatus.loaded ? 'imageSetupLoading' : (imgStatus.baseUrl && imgStatus.model && !imgStatus.hasKey) ? 'imageSetupMissingKey' : (imgStatus.hasKey && !imgStatus.model) ? 'imageSetupMissingModel' : 'imageSetupBody')),
        imgStatus.loaded && h('div', { className: c('setup-diag-list') },
          h('span', { className: c('setup-diag-pill') + ' ' + c(imgStatus.baseUrl ? 'setup-diag-ok' : 'setup-diag-miss') }, t('imageDiagEndpoint'), '：', imgStatus.host || t('imageDiagUnset')),
          h('span', { className: c('setup-diag-pill') + ' ' + c(imgStatus.model ? 'setup-diag-ok' : 'setup-diag-miss') }, t('imageDiagModel'), '：', imgStatus.model || t('imageDiagUnset')),
          h('span', { className: c('setup-diag-pill') + ' ' + c(imgStatus.hasKey ? 'setup-diag-ok' : 'setup-diag-miss') }, t('imageDiagKey'), '：', t(imgStatus.hasKey ? 'imageDiagSet' : 'imageDiagUnset'))),
        h('div', { className: c('actions') },
          h(Button, { small: true, primary: true, onClick: () => onSettings?.('image') }, t('goSettings')),
          h(Button, { small: true, subtle: true, disabled: state.loading, onClick: () => void model.refresh() }, h(Icon, { kind: 'refresh', size: 12 }), t('imageRefreshStatus')))),
      activeImageRun && h('div', { className: c('callout') },
        h('p', null, t('workingHint')),
        h(Button, { small: true, disabled: state.pending['cancel:' + activeImageRun.id], onClick: () => void model.cancelRun(activeImageRun.id) }, t('cancelRun'))),
      awaitingDetail && (awaitingDetail.input?.snapshot
        ? h(BillingConfirmation, { run: awaitingDetail, state, model, t })
        : h('div', { className: c('image-result') },
            h('strong', null, t('billingTitle')),
            h('p', { className: c('muted') }, t('imageResultLoading')),
            h(Button, { small: true, disabled: state.pending['read:' + awaitingImageRun.id], onClick: () => void model.readRun(awaitingImageRun.id) }, t('refresh')))),
      pendingImages && (state.runDetails[pendingImages.id]
        ? h(ImageResultActions, { run: pendingImages, entry, state, model, t, gallery: true, onZoom })
        : h('div', { className: c('image-result') },
            h('strong', null, t('imageResultFound')),
            h('p', { className: c('muted') }, t('imageResultLoading')),
            h(Button, { small: true, disabled: state.pending['read:' + pendingImages.id], onClick: () => void model.readRun(pendingImages.id) }, t('refresh')))));
  };
  const reviewState = noteReviewState(note);
  const metrics = noteProgressMetrics(note);
  const densities = pageDensityMetrics(note);
  const readiness = useMemo(() => (isWeChat ? analyzeWeChatReadiness(note, customRisks) : publishReadinessChecklist(note, customRisks)), [isWeChat, note, customRisks]);
  const linkedAccount = state.accounts.find(a => a.id === note.accountId) || null;
  const activeWeChatTheme = resolveWeChatTheme(note.design?.wechatTheme);
  const wechatChapters = useMemo(() => (isWeChat ? extractWeChatChapters(note.body) : []), [isWeChat, note.body]);
  const safeChapterIdx = wechatChapters.length ? Math.min(activeChapterIdx, wechatChapters.length - 1) : 0;
  const activeWeChatChapter = wechatChapters[safeChapterIdx] || null;
  const jumpToChapter = (chapter, idx) => {
    setActiveChapterIdx(idx);
    const el = bodyInputRef.current;
    if (!el || !chapter) return;
    try {
      el.focus();
      const headEnd = Math.min(el.value.length, chapter.start + chapter.heading.length + 3);
      el.setSelectionRange(chapter.start, headEnd);
      const ratio = el.value.length > 0 ? chapter.start / el.value.length : 0;
      el.scrollTop = Math.max(0, Math.round(el.scrollHeight * ratio) - 48);
    } catch {}
  };
  const insertMarkdownSyntax = (kind, extraArg = null) => {
    const el = bodyInputRef.current;
    const raw = String(note.body || '');
    const s = el && typeof el.selectionStart === 'number' ? el.selectionStart : raw.length;
    const end = el && typeof el.selectionEnd === 'number' ? el.selectionEnd : raw.length;
    const sel = raw.slice(s, end);
    const needLead = s > 0 && raw[s - 1] !== '\n' ? '\n\n' : '';
    let replacement = '';
    if (kind === 'h2') replacement = `${needLead}## ${sel || '01 观点型章节标题'}\n\n`;
    else if (kind === 'h3') replacement = `${needLead}### ${sel || '小节标题'}\n\n`;
    else if (kind === 'quote') replacement = `${needLead}> ${sel || '用一句话提炼本节核心金句或结论。'}\n\n`;
    else if (kind === 'hl') replacement = `==${sel || '重点高亮词'}==`;
    else if (kind === 'bold') replacement = `**${sel || '关键强调词'}**`;
    else if (kind === 'hr') replacement = `${needLead}---\n\n`;
    else if (kind === 'table') replacement = `${needLead}| 对比维度 | 方案 A | 方案 B |\n| --- | --- | --- |\n| 适用场景 | ${sel || '轻量起步'} | 深度长期使用 |\n| 核心代价 | 扩展上限低 | 需要维护成本 |\n\n`;
    else if (kind === 'link') replacement = `[${sel || '参考来源名称'}](https://example.com)`;
    else if (kind === 'figure' && Number.isFinite(Number(extraArg))) {
      const figNum = Number(extraArg);
      const figPage = note.pages[figNum];
      const cap = (figPage?.heading || `图 ${figNum}`).replace(/[\[\]]/g, '').trim();
      replacement = `${needLead}![${cap}](slide:${figNum + 1})\n\n`;
    }
    const nextBody = raw.slice(0, s) + replacement + raw.slice(end);
    change({ body: nextBody });
    setTimeout(() => { try { el?.focus(); el?.setSelectionRange(s + replacement.length, s + replacement.length); } catch {} }, 15);
  };
  const palInfo = resolveDesignPalette(note);
  const currentRatio = note.design?.aspectRatio || '3:4';
  const currentFontScale = note.design?.fontScale || 'normal';
  const currentAlign = note.design?.align || 'left';
  const currentShowDecor = note.design?.showDecor !== false;
  useEffect(() => {
    if (effectiveStep !== 'images' || note.pages.length <= 1) return;
    const onSlideKey = e => {
      if (!e.altKey || e.ctrlKey || e.metaKey) return;
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        const prevIdx = Math.max(0, activeSlide - 1);
        setActiveSlide(prevIdx);
        onPreviewPage?.(prevIdx);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        const nextIdx = Math.min(note.pages.length - 1, activeSlide + 1);
        setActiveSlide(nextIdx);
        onPreviewPage?.(nextIdx);
      }
    };
    window.addEventListener('keydown', onSlideKey);
    return () => window.removeEventListener('keydown', onSlideKey);
  }, [step, activeSlide, note.pages.length]);
  const wrapSlideHighlight = (index, page) => {
    const el = copyInputRefs.current[page.id];
    const value = String(page.copy || '');
    if (el && typeof el.selectionStart === 'number' && el.selectionEnd > el.selectionStart) {
      const s = el.selectionStart, end = el.selectionEnd;
      const selected = value.slice(s, end);
      const already = selected.startsWith('==') && selected.endsWith('==') && selected.length > 4;
      const replacement = already ? selected.slice(2, -2) : `==${selected}==`;
      updatePage(index, { copy: value.slice(0, s) + replacement + value.slice(end) });
      setTimeout(() => { try { el.focus(); el.setSelectionRange(s, s + replacement.length); } catch {} }, 15);
    } else {
      const prefix = value && !value.endsWith('\n') && !value.endsWith(' ') ? value + ' ' : value;
      updatePage(index, { copy: prefix + '==重点词==' });
    }
    onNotify?.(t('toastHighlightWrapped'));
  };
  const updateDesignExtra = patch => {
    const base = note.design || applyVisualStyle(note, palInfo.preset.id);
    change({ design: { ...base, ...patch } });
  };
  const updateCustomColor = (slotIndex, hex) => {
    const nextPal = [palInfo.bg, palInfo.ink, palInfo.accent];
    nextPal[slotIndex] = hex.toUpperCase();
    updateDesignExtra({ palette: nextPal });
  };
  const suggestedTags = extractSuggestedTopics(note);
  const bodyLen = textCount(note.body);
  const bodyLimit = isWeChat ? (bodyLen > 10000 ? 16000 : bodyLen > 6000 ? 10000 : bodyLen > 3500 ? 6000 : 3500) : (bodyLen > 1000 ? 1200 : 1000);
  const rhythm = useMemo(() => bodyRhythmMetrics(note.body), [note.body]);
  const readLabel = rhythm.readSeconds >= 90 ? t('readTimeMin', { count: Math.round(rhythm.readSeconds / 60) }) : rhythm.readSeconds > 0 ? t('readTimeSec', { count: rhythm.readSeconds }) : '';

  const renderPageCard = (page, index) => {
    const finished = isFinishedPage(note, page);
    const failed = failedImage?.currentPageId === page.id;
    return h('article', {
      key: page.id,
      ref: el => { if (el) slideCardRefs.current[index] = el; else delete slideCardRefs.current[index]; },
      'data-slide-idx': index,
      className: c('page-editor') + (safeSlide === index && designView === 'all' ? ' ' + c('page-editor-active') : ''),
    },
      h('div', { className: c('page-editor-head') },
        h('div', { className: c('page-label') },
          h('b', null, String(index + 1).padStart(2, '0')),
          h('span', null, isWeChat ? (index === 0 ? t('wechatCoverRole') : t('wechatFigureRole', { number: index })) : (index === 0 ? t('cover') : t('page', { number: index + 1 }))),
          failed
            ? h('small', { className: c('badge') + ' ' + c('status-failed') }, formatRunError(failedImage, t))
            : finished
              ? h('span', { className: c('badge') + ' ' + c('status-completed') }, h(Icon, { kind: 'check', size: 11 }), t('composedImage'))
              : h('span', { className: c('badge') + ' ' + c('status-awaiting-confirm') }, t('imagePageMissing'))),
        h('div', { className: c('page-tools') },
          h(Button, { small: true, subtle: true, disabled: index === 0, title: t('moveUp'), 'aria-label': t('moveUp'), onClick: () => movePage(index, -1) }, h(Icon, { kind: 'up', size: 13 })),
          h(Button, { small: true, subtle: true, disabled: index === note.pages.length - 1, title: t('moveDown'), 'aria-label': t('moveDown'), onClick: () => movePage(index, 1) }, h(Icon, { kind: 'down', size: 13 })),
          h(Button, { small: true, subtle: true, title: t('duplicateSlide'), 'aria-label': t('duplicateSlide'), onClick: () => duplicateSlide(index) }, h(Icon, { kind: 'copy', size: 13 })),
          deletePageId === page.id
            ? h(React.Fragment, null, h(Button, { small: true, onClick: () => removePage(page.id) }, t('confirmDeletePage')), h(Button, { small: true, subtle: true, onClick: () => setDeletePageId(null) }, t('cancel')))
            : h(Button, { small: true, subtle: true, title: t('deletePage'), 'aria-label': t('deletePage'), onClick: () => setDeletePageId(page.id) }, h(Icon, { kind: 'trash', size: 13 })))),
      h('div', { className: c('slide-preview-box') },
        h(ImagePreview, { page, index, total: note.pages.length, note, t, local: false, onZoom })),
      h(Field, { label: t('pageHeading'), count: t('chars', { count: textCount(page.heading) }) },
        h('input', { value: page.heading, maxLength: 500, onChange: e => updatePage(index, { heading: e.target.value }) })),
      h(Field, { label: t('pageCopy'), count: t('chars', { count: textCount(page.copy) }) },
        h('textarea', {
          ref: el => { if (el) copyInputRefs.current[page.id] = el; else delete copyInputRefs.current[page.id]; },
          rows: 3, value: page.copy || '', maxLength: 5000,
          onChange: e => updatePage(index, { copy: e.target.value }),
        })),
      h('details', { className: c('compact-disclosure') },
        h('summary', null, h(Icon, { kind: 'settings', size: 12 }), ' ', t('slideAdvancedDrawer')),
        h(LayoutPicker, { page, index, update: patch => updatePage(index, patch), t, native: true, local: false }),
        h('div', { className: c('ai-prompt-block') },
          h(Field, { label: t('imagePrompt') },
            h('textarea', { rows: 3, value: page.imagePrompt || '', maxLength: 10000, onChange: e => updatePage(index, { imagePrompt: e.target.value }) })),
          h('div', { className: c('ai-booster-row') },
            h('small', { className: c('muted') }, t('aiArtBoosterLabel')),
            h('div', { className: c('chip-row') },
              ...AI_ART_BOOSTERS.map(b => h('button', {
                type: 'button', key: b.id, className: c('quick-chip'),
                onClick: () => {
                  const cur = String(page.imagePrompt || '').trim();
                  if (cur.includes(b.snippet)) return;
                  updatePage(index, { imagePrompt: cur ? `${cur}；${b.snippet}` : b.snippet });
                },
              }, '+ ', t(b.labelKey))))))),
      h('div', { className: c('row') },
        h('div', { className: c('actions') },
          imageReady
            ? h(Button, { small: true, primary: true, disabled: imageBusy, onClick: () => launchPaidImages({ pageId: page.id }) }, h(Icon, { kind: 'images', size: 13 }), t(finished ? 'regenerateSlideShort' : 'generateSlideShort'))
            : h(Button, { small: true, onClick: () => onSettings?.('image') }, h(Icon, { kind: 'settings', size: 13 }), t('goSettings')),
          (page.assetId || page.rawAssetId) && h('a', { className: c('button') + ' ' + c('small'), href: assetUrl(page.assetId || page.rawAssetId), download: `slide-${index + 1}.png` }, h(Icon, { kind: 'download', size: 13 }), t('downloadSlidePng'))),
        designView === 'focus' && note.pages.length > 1 && h('div', { className: c('actions') },
          h(Button, { small: true, subtle: true, disabled: index <= 0, onClick: () => { setActiveSlide(index - 1); onPreviewPage?.(index - 1); } }, h(Icon, { kind: 'left', size: 13 }), t('prevPage')),
          h(Button, { small: true, subtle: true, disabled: index >= note.pages.length - 1, onClick: () => { setActiveSlide(index + 1); onPreviewPage?.(index + 1); } }, t('nextPage'), h(Icon, { kind: 'right', size: 13 })))));
  };

  return h('section', { className: c('editor') },
    !hideStepTabs && h('div', { className: c('step-ribbon') },
      h('div', { className: c('step-ribbon-left') },
        h('span', { className: c('step-ribbon-icon') }, h(Icon, { kind: effectiveStep, size: 14 })),
        h('strong', null, t('stepLabel_' + effectiveStep)))),
    error && (error.code === 'host-reload-required'
      ? h('div', { className: c('notice'), role: 'status' }, h('p', null, t('hostReloadNotice')), h(Button, { small: true, onClick: () => model.clearDraftError?.(note.id) }, t('dismiss')))
      : h('div', { className: c('error'), role: 'alert' }, h('p', null, error.code === 'conflict' ? t('conflict') : t('error', { message: error.message })), error.code === 'conflict' ? h(Button, { small: true, onClick: () => setDiscard(true) }, t('reload')) : h(Button, { small: true, onClick: () => void model.save(note.id) }, t('retry')))),
    entry.unavailableTheme && h('div', { className: c('notice'), role: 'status' },
      h('p', null, t('wechatThemeUnavailableOnHost', { theme: t('wcTheme_' + entry.unavailableTheme) })),
      h(Button, { small: true, onClick: () => model.dismissThemeNotice(note.id) }, t('dismiss'))),
    discard && h('div', { className: c('notice') }, h('p', null, t('discardWarning')), h('div', { className: c('actions') }, h(Button, { small: true, onClick: () => { void model.reload(note.id); setDiscard(false); } }, t('discard')), h(Button, { small: true, onClick: () => setDiscard(false) }, t('cancel')))),
    !hideStepTabs && h('nav', { className: c('step-tabs'), 'aria-label': t('currentNote') }, ...['text', 'images', 'review'].map((key, index) => h('button', { type: 'button', key, 'aria-pressed': effectiveStep === key, onClick: () => setStep(key) },
      h('span', { className: c('step-num') + (metrics.stages[key] ? ' ' + c('step-done') : '') }, metrics.stages[key] ? h(Icon, { kind: 'check', size: 11 }) : index + 1),
      h(Icon, { kind: key, size: 15 }),
      h('b', null, t(key))))),
    h('div', { className: c('step-content') },
      effectiveStep === 'text' && h('div', { className: c('doc-canvas') },
        h('section', { className: c('prose-chat-card') },
          h('div', { className: c('prose-chat-head') },
            h('div', { className: c('visual-deck-meta') },
              h(Icon, { kind: 'spark', size: 14 }),
              h('strong', null, t('proseChatTitle')),
              h('div', { className: c('prose-mode-toggle'), role: 'tablist', 'aria-label': t('proseChatTitle') },
                ...[
                  ['write', 'proseModeWrite'],
                  ['discuss', 'proseModeDiscuss'],
                ].map(([mKey, lblKey]) => h('button', {
                  type: 'button', key: mKey, role: 'tab',
                  'aria-selected': proseMode === mKey,
                  className: c('prose-mode-btn') + (proseMode === mKey ? ' ' + c('prose-mode-active') : ''),
                  disabled: proseChatBusy,
                  onClick: () => setProseMode(mKey),
                }, t(lblKey))))),
            h('div', { className: c('actions') },
              canUndo && h(Button, { small: true, subtle: true, disabled: proseChatBusy, onClick: () => model.undo(note.id) },
                h(Icon, { kind: 'undo', size: 12 }), t('proseChatUndoBtn')),
              proseTurns.length > 0 && onClearProseTurns && h(Button, { small: true, subtle: true, disabled: proseChatBusy, onClick: () => onClearProseTurns(note.id) },
                h(Icon, { kind: 'trash', size: 12 }), t('proseClearBtn')))),
          proseTurns.length > 0 && h('div', { className: c('prose-chat-log') },
            ...proseTurns.slice(-12).map((turn, idx) => h('div', {
              key: idx,
              className: c('prose-chat-turn') + ' ' + c(turn.role === 'user' ? 'prose-chat-turn-user' : turn.mode === 'discuss' ? 'prose-chat-turn-discuss' : 'prose-chat-turn-ai'),
            },
              h('div', { className: c('prose-chat-turn-text') }, turn.text),
              turn.role === 'assistant' && turn.mode === 'discuss' && String(turn.text || '').trim().length >= 20 && h('div', { className: c('prose-turn-actions') },
                h(Button, { small: true, subtle: true, disabled: proseChatBusy, onClick: () => adoptDiscussReply(turn.text) }, h(Icon, { kind: 'check', size: 12 }), t('proseAdoptReplyBtn')),
                h(Button, { small: true, primary: true, disabled: proseChatBusy, onClick: writeFromDiscussReply }, h(Icon, { kind: 'spark', size: 12 }), t('proseWriteFromReplyBtn')))))),
          h('div', { className: c('prose-chat-input-row') },
            h('textarea', {
              rows: 2,
              maxLength: 10000,
              value: prosePrompt,
              placeholder: t('proseChatPlaceholder'),
              disabled: proseChatBusy,
              onChange: e => setProsePrompt(e.target.value),
              onKeyDown: e => { if (e.key === 'Enter' && !e.shiftKey && prosePrompt.trim() && !proseChatBusy) { e.preventDefault(); void handleProseChat(); } },
            }),
            h('div', { className: c('prose-chat-controls') },
              h('button', {
                type: 'button',
                className: c('omni-micro-btn') + (proseLiveSearch ? ' ' + c('omni-micro-active') : ''),
                'aria-pressed': proseLiveSearch,
                disabled: proseChatBusy,
                onClick: () => setProseLiveSearch(v => !v),
              }, h(Icon, { kind: 'orbit', size: 12 }), t('composerLiveSearch')),
              proseChatBusy
                ? h(Button, {
                    small: true,
                    className: c('prose-stop-btn'),
                    onClick: () => void model.cancelProseChat(note.id),
                  }, h(Icon, { kind: 'close', size: 13 }), t('proseStopBtn'))
                : h(Button, {
                    primary: true,
                    small: true,
                    disabled: !prosePrompt.trim(),
                    onClick: () => void handleProseChat(),
                  }, h(Icon, { kind: proseMode === 'discuss' ? 'comment' : 'spark', size: 13 }), t(proseMode === 'discuss' ? 'proseModeDiscuss' : 'proseChatSendBtn')))),
          h('div', { className: c('chip-row') },
            ...[
              ['proseChipHook', 'proseChipHookPrompt'],
              ['proseChipHuman', 'proseChipHumanPrompt'],
              ['proseChipDetail', 'proseChipDetailPrompt'],
              ['proseChipTight', 'proseChipTightPrompt'],
            ].map(([labelKey, promptKey]) => h('button', {
              type: 'button',
              key: labelKey,
              className: c('quick-chip'),
              disabled: proseChatBusy || (!String(note.body || '').trim() && !String(note.title || '').trim()),
              onClick: () => void handleProseChat(t(promptKey), { modeOverride: 'write' }),
            }, t(labelKey))))),
        h('div', { className: c('step-toolbar') + ' ' + c('zen-editor-bar') },
          h('div', { className: c('actions') },
            note.body?.trim() && h(Button, { small: true, subtle: true, onClick: () => void handleExtractMeta(), disabled: proseMetaBusy || proseChatBusy }, h(Icon, { kind: 'wand', size: 13 }), t(proseMetaBusy ? 'extractMetaWorking' : 'extractMetaBtn')),
            h(Button, { small: true, subtle: !materialsOpen, className: materialsOpen ? c('chip-active') : '', onClick: () => setMaterialsOpen(v => !v) }, h(Icon, { kind: 'bookmark', size: 12 }), t('materialsDrawerBtn'), materialsVault.length > 0 ? ` (${materialsVault.length})` : ''),
            h(Button, { small: true, subtle: !moreToolsOpen, className: moreToolsOpen ? c('chip-active') : '', onClick: () => setMoreToolsOpen(v => !v) }, h(Icon, { kind: 'settings', size: 12 }), t('proseMoreToolsBtn'))),
          h('div', { className: c('step-ribbon-history') },
            h('button', { type: 'button', className: c('icon-btn'), disabled: !canUndo, title: t('undo') + ' (Ctrl+Z)', 'aria-label': t('undo'), onClick: () => model.undo(note.id) }, h(Icon, { kind: 'undo', size: 12 })),
            h('button', { type: 'button', className: c('icon-btn'), disabled: !canRedo, title: t('redo') + ' (Ctrl+Shift+Z)', 'aria-label': t('redo'), onClick: () => model.redo(note.id) }, h(Icon, { kind: 'redo', size: 12 })))),
        moreToolsOpen && h('div', { className: c('more-tools-tray') },
          isWeChat && h(Button, { small: true, subtle: !refDrawerOpen, className: refDrawerOpen ? c('chip-active') : '', onClick: () => setRefDrawerOpen(v => !v) }, t('refEditorToggleBtn')),
          (note.title?.trim() || note.body?.trim()) && (
            confirmSyncPages
              ? h(React.Fragment, null,
                  h(Button, { small: true, primary: true, onClick: () => {
                    const useSplitFirst = isWeChat && extractWeChatViewpoints(note.body || '').length >= 2;
                    const built = useSplitFirst ? null : buildDraftFromUserCopy(note.body || '', { platform: note.platform, pageCount: isWeChat ? undefined : Math.max(3, note.pages.length || 5), fallbackTitle: note.title });
                    const nextPages = built?.pages?.length ? built.pages : splitBodyToPages(note);
                    const nextBody = (isWeChat && nextPages.length > 1) ? autoPlaceWeChatFigures(note.body || '', nextPages, { replaceExisting: true }) : note.body;
                    change({ pages: nextPages, ...(nextBody !== note.body ? { body: nextBody } : {}) });
                    setConfirmSyncPages(false);
                    setStep('images');
                    onNotify?.(t('toastBuiltFromCopy', { count: nextPages.length }));
                  } }, t('syncPagesConfirm')),
                  h(Button, { small: true, subtle: true, onClick: () => setConfirmSyncPages(false) }, t('cancel')))
              : h(Button, { small: true, subtle: true, onClick: () => {
                  if (!note.pages.length) {
                    const useSplitFirst = isWeChat && extractWeChatViewpoints(note.body || '').length >= 2;
                    const built = useSplitFirst ? null : buildDraftFromUserCopy(note.body || '', { platform: note.platform, pageCount: isWeChat ? undefined : 5, fallbackTitle: note.title });
                    const nextPages = built?.pages?.length ? built.pages : splitBodyToPages(note);
                    const nextBody = (isWeChat && nextPages.length > 1) ? autoPlaceWeChatFigures(note.body || '', nextPages, { replaceExisting: true }) : note.body;
                    change({ pages: nextPages, ...(nextBody !== note.body ? { body: nextBody } : {}) });
                    setStep('images');
                    onNotify?.(t('toastBuiltFromCopy', { count: nextPages.length }));
                  } else setConfirmSyncPages(true);
                } }, t(note.pages.length ? 'syncPagesFromBody' : 'splitToPages'))),
          !isWeChat && onBrainstormHooks && h(Button, { small: true, subtle: true, disabled: state.pending.start || proseChatBusy, onClick: () => onBrainstormHooks() }, h(Icon, { kind: 'wand', size: 13 }), t('aiHooksBtn')),
          note.body?.trim() && h(Button, {
            small: true, subtle: true, disabled: state.pending.start || proseChatBusy,
            onClick: () => {
              if (state.settings?.capabilities?.proseChat) void handleProseChat(t('proseChipHumanPrompt'), { modeOverride: 'write' });
              else { const cmd = parseStudioCommand('/human')[0]; if (cmd?.instruction) onFixSuggestion?.(cmd.instruction); }
            },
          }, h(Icon, { kind: 'wand', size: 13 }), t(isWeChat ? 'wcDeAiBtn' : 'quickPolishDeAi')),
          h(Button, { small: true, subtle: true, onClick: () => launch('draft'), disabled: state.pending.start || proseChatBusy }, h(Icon, { kind: 'spark', size: 13 }), t('aiDraft'))),
        materialsOpen && h('div', { className: c('toolkit-drawer') },
          h('div', { className: c('row') },
            h('strong', null, h(Icon, { kind: 'bookmark', size: 13 }), ' ', t('materialsDrawerBtn'), materialsVault.length > 0 ? ` (${materialsVault.length})` : ''),
            h('button', { type: 'button', className: c('icon-btn'), 'aria-label': t('dismiss'), onClick: () => setMaterialsOpen(false) }, h(Icon, { kind: 'close', size: 13 }))),
          h('div', { className: c('vault-pane') },
            h('div', { className: c('vault-add-row') },
              h('select', { value: newMatCat, onChange: e => setNewMatCat(e.target.value) }, ...MATERIAL_CATEGORIES.map(cat => h('option', { key: cat, value: cat }, t('matCat_' + cat)))),
              h('input', { value: newMatTitle, maxLength: 60, placeholder: t('materialsTitlePlaceholder'), onChange: e => setNewMatTitle(e.target.value) }),
              h(Button, { small: true, primary: true, disabled: !newMatTitle.trim() || !newMatContent.trim(), onClick: addMaterialCard }, h(Icon, { kind: 'plus', size: 12 }), t('materialsAddBtn'))),
            h('textarea', { rows: 2, maxLength: 1200, value: newMatContent, placeholder: t('materialsContentPlaceholder'), onChange: e => setNewMatContent(e.target.value) }),
            materialsVault.length
              ? h('div', { className: c('toolkit-grid') }, ...materialsVault.map(item => h('div', { key: item.id, className: c('toolkit-card') },
                  h('div', { className: c('row') },
                    h('span', { className: c('badge') }, t('matCat_' + (item.category || 'case'))),
                    h('button', { type: 'button', className: c('icon-btn'), 'aria-label': t('deleteNote'), onClick: () => removeMaterialCard(item.id) }, h(Icon, { kind: 'trash', size: 11 }))),
                  h('strong', null, item.title),
                  h('p', null, item.content),
                  h('div', { className: c('actions') },
                    h(Button, { small: true, subtle: true, onClick: () => { const cur = (note.body || '').trimEnd(); change({ body: cur ? cur + '\n\n' + item.content : item.content }); onNotify?.(t('toastSnippetInserted')); } }, h(Icon, { kind: 'plus', size: 12 }), t('materialsInsert'))))))
              : h('p', { className: c('muted') }, t('materialsEmpty')))),
        isWeChat && refDrawerOpen && h(WeChatArticleBreakdown, {
          state, model, t, compact: true, onFillCopilot, onNotify,
          onFillComposer: (built, count) => {
            if (built.sourceUrl && !note.sourceUrl) change({ sourceUrl: built.sourceUrl });
            change({ idea: built.brief.slice(0, 5000) });
            onFillCopilot?.(built.brief + '\n\n请参考以下原文拆解与要点（独立视角原创，标注出处）：\n' + built.materials.slice(0, 4000));
            onNotify?.(t('toastRefFilled', { count }));
            setRefDrawerOpen(false);
          },
          onGenerateFromRefs: built => {
            if (built.sourceUrl && !note.sourceUrl) change({ sourceUrl: built.sourceUrl });
            void launch('revise', { instruction: built.brief, materials: built.materials });
            setRefDrawerOpen(false);
          },
        }),
        (() => {
          const titleLen = textCount(note.title);
          const sweetMin = 14;
          const sweetMax = isWeChat ? 32 : 20;
          const inSweet = titleLen >= sweetMin && titleLen <= sweetMax;
          return h('div', { className: c('doc-title-block') },
            h('div', { className: c('row') },
              h('span', { className: c('field-label') }, t('titleLabel')),
              h('div', { className: c('field-label-meta') },
                h('span', { className: c('badge') + (inSweet ? ' ' + c('status-completed') : '') },
                  inSweet ? t('titleSweetSpotOk') : t(isWeChat ? 'titleSweetSpotHintWechat' : 'titleSweetSpotHintXhs')),
                h('small', null, t('chars', { count: titleLen })))),
            h('textarea', {
              className: c('doc-title-input') + ' ' + c('doc-title-textarea'),
              rows: Math.min(3, Math.max(1, Math.ceil(Math.max(1, titleLen) / 26))),
              value: note.title,
              maxLength: 500,
              placeholder: t('untitled'),
              onChange: e => change({ title: e.target.value.replace(/\r?\n+/g, ' ') }),
            }));
        })(),
        note.titles?.length > 0 && h('details', { className: c('alternative-titles') },
          h('summary', null, t('titleOptions'), ' · ', note.titles.length),
          ...note.titles.map((title, index) => h('button', {
            type: 'button', key: index, title: t('useTitle'),
            onClick: () => {
              const firstHeading = note.pages?.[0]?.heading || '';
              const shouldSyncCover = note.pages?.length > 0 && (!firstHeading.trim() || firstHeading === note.title);
              change({
                title,
                ...(shouldSyncCover ? { pages: note.pages.map((p, pi) => pi === 0 ? { ...p, heading: title } : p) } : {}),
              });
            },
          },
            h('span', null, title),
            h('small', null, t('chars', { count: textCount(title) }), ' ', h(Icon, { kind: 'arrow', size: 12 })))),
          note.pages?.length > 0 && note.title && note.pages[0]?.heading !== note.title && h('button', {
            type: 'button',
            onClick: () => change({ pages: note.pages.map((p, pi) => pi === 0 ? { ...p, heading: note.title } : p) }),
          }, h('span', null, t('syncCoverTitleBtn')), h('small', null, h(Icon, { kind: 'arrow', size: 12 })))),

        h('div', { className: c('prose-launcher-card') },
          h('div', { className: c('prose-launcher-top') },
            h('span', { className: c('field-label') }, t('bodyLabel')),
            h('div', { className: c('prose-launcher-pills') },
              h('span', { className: c('badge') }, t('chars', { count: bodyLen })),
              readLabel && h('span', { className: c('badge') }, readLabel),
              isWeChat && wechatChapters.length > 0 && h('span', { className: c('badge') }, wechatChapters.length, ' 节'))),
          !inlineBodyOpen && (note.body?.trim()
            ? h('p', { className: c('prose-launcher-excerpt'), role: 'button', tabIndex: 0, onClick: () => onOpenProseModal?.('read'), onKeyDown: e => { if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); onOpenProseModal?.('read'); } } }, stripProseLead(note.body, 175))
            : h('p', { className: c('muted') + ' ' + c('prose-launcher-empty') }, t('proseModalEmptyBody'))),
          isWeChat && wechatChapters.length > 0 && !inlineBodyOpen && h('div', { className: c('wc-toc-chips') },
            ...wechatChapters.slice(0, 6).map((ch, idx) => h('button', {
              type: 'button', key: ch.index + ':' + idx,
              className: c('quick-chip'),
              onClick: () => { setActiveChapterIdx(idx); onOpenProseModal?.('read'); },
            }, String(ch.index).padStart(2, '0'), ' ', ch.shortTitle.slice(0, 14)))),
          h('div', { className: c('prose-launcher-actions') },
            onOpenProseModal && h(Button, { primary: true, small: true, onClick: () => onOpenProseModal('edit') }, h(Icon, { kind: 'create', size: 13 }), t('openProseEditModalBtn')),
            onOpenProseModal && h(Button, { small: true, onClick: () => onOpenProseModal('read') }, h(Icon, { kind: 'text', size: 14 }), t('openProseModalBtn')),
            h(Button, { small: true, subtle: true, onClick: () => setInlineBodyOpen(v => !v) }, t(inlineBodyOpen ? 'proseInlineEditHide' : 'proseInlineEditShow')))),

        inlineBodyOpen && h('div', { className: c('doc-body-block') + ' ' + c('doc-body-inline-drawer') },
          isWeChat && wechatChapters.length > 0 && h('div', { className: c('wc-toc-bar') },
            h('div', { className: c('wc-toc-head') },
              h('small', { className: c('eyebrow') }, h(Icon, { kind: 'list', size: 12 }), ' ', t('wcTocTitle'), ' · ', wechatChapters.length),
              activeWeChatChapter && onFixSuggestion && h('div', { className: c('actions') },
                h(Button, {
                  small: true, subtle: true, disabled: !!state.pending.start,
                  onClick: () => onFixSuggestion(buildWeChatChapterRevisePrompt(note, activeWeChatChapter, 'expand')),
                }, h(Icon, { kind: 'plus', size: 12 }), t('wcTocExpandBtn')),
                h(Button, {
                  small: true, subtle: true, disabled: !!state.pending.start,
                  onClick: () => onFixSuggestion(buildWeChatChapterRevisePrompt(note, activeWeChatChapter, 'rewrite')),
                }, h(Icon, { kind: 'wand', size: 12 }), t('wcTocRewriteBtn')))),
            h('div', { className: c('wc-toc-chips') },
              ...wechatChapters.map((ch, idx) => h('button', {
                type: 'button', key: ch.index + ':' + ch.heading,
                className: c('quick-chip') + (safeChapterIdx === idx ? ' ' + c('chip-active') : ''),
                onClick: () => jumpToChapter(ch, idx),
              }, String(ch.index).padStart(2, '0'), ' ', ch.shortTitle.slice(0, 16), h('small', null, ' ', ch.charCount, '字'))))),
          isWeChat && h('div', { className: c('md-toolbar'), role: 'toolbar', 'aria-label': t('bodyLabel') },
            ...[
              ['h2', 'mdH2Btn'],
              ['h3', 'mdH3Btn'],
              ['quote', 'mdQuoteBtn'],
              ['hl', 'mdHlBtn'],
              ['bold', 'mdBoldBtn'],
              ['table', 'wcInsertTableBtn'],
              ['link', 'wcInsertLinkBtn'],
              ['hr', 'mdHrBtn'],
            ].map(([kind, lbl]) => h('button', { type: 'button', key: kind, className: c('md-tool-btn'), onClick: () => insertMarkdownSyntax(kind) }, t(lbl))),
            note.pages.length > 1 && h('select', {
              className: c('md-tool-select'),
              'aria-label': t('wcInsertFigureBtn'),
              value: '',
              onChange: e => { if (e.target.value) insertMarkdownSyntax('figure', Number(e.target.value)); },
            },
              h('option', { value: '' }, '+ ', t('wcInsertFigureBtn')),
              ...note.pages.slice(1).map((p, i) => h('option', { key: p.id, value: String(i + 1) }, `${t('wechatFigureRole', { number: i + 1 })} · ${(p.heading || '').slice(0, 14)}`))),
            note.pages.length > 1 && h('button', {
              type: 'button',
              className: c('md-tool-btn'),
              title: t('wcAutoPlaceFiguresHint'),
              onClick: () => {
                const placed = autoPlaceWeChatFigures(note.body, note.pages);
                if (placed !== note.body) {
                  change({ body: placed });
                  onNotify?.(t('wcAutoPlaceFiguresDone'));
                } else {
                  onNotify?.(t('wcAutoPlaceFiguresAlready'));
                }
              },
            }, t('wcAutoPlaceFiguresBtn'))),
          selectionText.length >= 4 && (state.settings?.capabilities?.proseChat || onFixSuggestion) && h('div', { className: c('inline-edit-bar') },
            h('span', null, h(Icon, { kind: 'wand', size: 12 }), t('inlineEditSelected', { count: textCount(selectionText) })),
            h('div', { className: c('actions') },
              ...INLINE_EDIT_MODES.map(modeKey => h(Button, {
                key: modeKey, small: true, disabled: !!state.pending.start || proseChatBusy,
                onClick: () => {
                  const inst = buildInlineEditInstruction(selectionText, modeKey);
                  if (state.settings?.capabilities?.proseChat) void handleProseChat(inst);
                  else onFixSuggestion?.(inst);
                  setSelectionText('');
                },
              }, t('inlineMode_' + modeKey))),
              h('button', { type: 'button', className: c('icon-btn'), 'aria-label': t('dismiss'), onClick: () => setSelectionText('') }, h(Icon, { kind: 'close', size: 12 })))),
          h('textarea', {
            ref: bodyInputRef,
            className: c('doc-body-input'), rows: isWeChat ? 11 : 9, value: note.body, maxLength: 200000,
            onChange: e => change({ body: e.target.value }),
            onSelect: e => { const el = e.currentTarget; const picked = el.value.slice(el.selectionStart, el.selectionEnd).trim(); setSelectionText(picked.length >= 4 ? picked : ''); },
            onMouseUp: e => { const el = e.currentTarget; const picked = el.value.slice(el.selectionStart, el.selectionEnd).trim(); setSelectionText(picked.length >= 4 ? picked : ''); },
            onKeyUp: e => { const el = e.currentTarget; const picked = el.value.slice(el.selectionStart, el.selectionEnd).trim(); setSelectionText(picked.length >= 4 ? picked : ''); },
          })),

        h(Field, { label: t('topicsLabel'), count: note.topics.length ? note.topics.length : undefined },
          h('input', { value: topics, maxLength: 20000, placeholder: t('topicsHint'), onFocus: () => { topicsFocused.current = true; }, onBlur: () => { topicsFocused.current = false; setTopics(note.topics.map(v => '#' + v).join(' ')); }, onChange: e => { setTopics(e.target.value); change({ topics: parseTopics(e.target.value) }); } }),
          note.topics.length > 0 && h('div', { className: c('topics') }, ...note.topics.map(tag => h('button', { type: 'button', key: tag, className: c('topic-removable'), onClick: () => change({ topics: note.topics.filter(item => item !== tag) }) }, '#' + tag, h(Icon, { kind: 'close', size: 11 })))),
          note.topics.length < 3 && suggestedTags.length > 0 && h('div', { className: c('suggested-topics') },
            h('div', { className: c('chip-row') }, ...suggestedTags.slice(0, 4).map(tag => h('button', { type: 'button', key: tag, className: c('quick-chip'), onClick: () => change({ topics: [...new Set([...note.topics, tag])] }) }, '+ #', tag))))),

        h('details', { className: c('compact-disclosure') },
          h('summary', null,
            h('span', null, t('articleMetaDrawerTitle')),
            isWeChat && note.digest?.trim() && h('small', { className: c('muted') }, note.digest.trim().slice(0, 34) + (note.digest.trim().length > 34 ? '…' : ''))),
          h('div', { className: c('compact-disclosure-body') },
            isWeChat && h('div', { className: c('wc-digest-block') },
              h('div', { className: c('row') },
                h('span', { className: c('field-label') }, t('digestLabel')),
                h('div', { className: c('actions') },
                  note.body?.trim() && h('button', {
                    type: 'button', className: c('text-link-btn'),
                    onClick: () => { change({ digest: extractWeChatDigest(note.body, note.title) }); onNotify?.(t('toastDigestExtracted')); },
                  }, h(Icon, { kind: 'wand', size: 12 }), ' ', t('extractDigestBtn')),
                  h('small', null, t('chars', { count: textCount(note.digest || '') })))),
              h('textarea', {
                rows: 2, maxLength: 300, value: note.digest || '',
                placeholder: t('digestHint'),
                onChange: e => change({ digest: e.target.value }),
              })),
            isWeChat && h('div', { className: c('two-fields') },
              h(Field, { label: t('authorLabel') },
                h('input', { value: note.author || '', maxLength: 80, placeholder: linkedAccount?.signature || linkedAccount?.name || t('authorHint'), onChange: e => change({ author: e.target.value }) })),
              h(Field, { label: t('sourceUrlLabel') },
                h('input', { value: note.sourceUrl || '', maxLength: 2048, spellCheck: false, placeholder: 'https://...', onChange: e => change({ sourceUrl: e.target.value }) }))),
            h(Field, { label: t('ideaLabel') }, h('textarea', { rows: 2, value: note.idea, maxLength: 50000, onChange: e => change({ idea: e.target.value }) })))),
        note.body?.trim() && h('div', { className: c('prose-next-bar') },
          h('small', { className: c('muted') }, t('proseNextHint')),
          h(Button, { primary: true, small: true, disabled: proseChatBusy, onClick: () => setStep('images') },
            h(Icon, { kind: 'images', size: 14 }), t('proseNextToImagesBtn')))),

      effectiveStep === 'images' && h('div', { className: c('form') },
        renderVisualCommandDeck(),
        h('details', { className: c('compact-disclosure') + ' ' + c('visual-pro-drawer') },
          h('summary', null, h(Icon, { kind: 'design', size: 13 }), ' ', t('styleReferenceDrawer')),
          h(VisualStyleLookbook, {
            note,
            activeSlideIndex: safeSlide,
            onSelectStyle: selectStyle,
            imageReady,
            onOpenImageSettings: () => onSettings?.('image'),
            busy: !!state.pending.start || imageBusy,
            t,
          })),
        isWeChat && h('details', { className: c('compact-disclosure') + ' ' + c('visual-pro-drawer') },
          h('summary', null, h(Icon, { kind: 'settings', size: 13 }), ' ', t('wechatThemeRatioDrawer'), ' · ', t('wcTheme_' + activeWeChatTheme.id)),
          h('section', { className: c('wc-theme-picker') },
            h('div', { className: c('wc-theme-grid'), role: 'radiogroup', 'aria-label': t('wechatThemeTitle') },
              ...WECHAT_THEMES.map(theme => {
                const selected = activeWeChatTheme.id === theme.id;
                return h('button', {
                  type: 'button', key: theme.id, role: 'radio', 'aria-checked': selected,
                  className: c('wc-theme-card') + (selected ? ' ' + c('wc-theme-active') : ''),
                  onClick: () => updateDesignExtra({ wechatTheme: theme.id }),
                },
                  h('span', { className: c('wc-theme-swatches'), 'aria-hidden': true },
                    ...theme.swatches.map((hex, i) => h('i', { key: i, style: { backgroundColor: hex } }))),
                  h('strong', null, t('wcTheme_' + theme.id)),
                  selected && h(Icon, { kind: 'check', size: 12 }));
              })),
            h('div', { className: c('visual-pro-row') },
              h('span', { className: c('field-label') }, t('wechatCoverRatioLabel')),
              h('div', { className: c('chip-row') },
                ...['2.35:1', '16:9'].map(r => h('button', {
                  type: 'button', key: r,
                  className: c('quick-chip') + ((currentRatio === '16:9' ? '16:9' : '2.35:1') === r ? ' ' + c('chip-active') : ''),
                  onClick: () => updateDesignExtra({ aspectRatio: r }),
                }, t('aspect_' + r.replace(/[:.]/g, '_'))))),
              h('span', { className: c('field-label') }, t('wechatFigureRatioLabel')),
              h('div', { className: c('chip-row') },
                ...['4:3', '16:9'].map(fr => {
                  const activeFig = note.design?.wechatFigureRatio || (currentRatio === '4:3' ? '4:3' : '16:9');
                  return h('button', {
                    type: 'button', key: fr,
                    className: c('quick-chip') + (activeFig === fr ? ' ' + c('chip-active') : ''),
                    onClick: () => updateDesignExtra({ wechatFigureRatio: fr }),
                  }, t(fr === '4:3' ? 'wcFigRatio_4_3' : 'wcFigRatio_16_9'));
                }))))),
        !note.pages.length
          ? h(Empty, { title: t('noPages'), detail: t('noPagesBody'), icon: 'images', artwork: 'scene-visual-craft' },
              h('div', { className: c('actions') },
                h(Button, { primary: true, small: true, onClick: addPage }, h(Icon, { kind: 'plus', size: 14 }), t('addPage')),
                note.body?.trim() && h(Button, { small: true, onClick: () => change({ pages: splitBodyToPages(note) }) }, h(Icon, { kind: 'wand', size: 14 }), t('splitToPages'))))
          : h(React.Fragment, null,
              h('div', { className: c('deck-strip-wrap') },
                h('div', { className: c('row') },
                  h('span', { className: c('field-label') }, t('pagesCount', { count: note.pages.length })),
                  h('div', { className: c('segmented-mini') },
                    h('button', { type: 'button', 'aria-pressed': designView === 'all', onClick: () => setDesignView('all') }, h(Icon, { kind: 'list', size: 12 }), t('slideListMode')),
                    h('button', { type: 'button', 'aria-pressed': designView === 'focus', onClick: () => setDesignView('focus') }, h(Icon, { kind: 'layers', size: 12 }), t('slideFocusMode')))),
                h('div', { className: c('deck-strip') },
                  ...note.pages.map((page, index) => {
                    const density = densities[index];
                    return h('button', {
                      type: 'button', key: page.id, draggable: true,
                      'aria-pressed': safeSlide === index,
                      className: c('deck-slide') + (safeSlide === index ? ' ' + c('deck-slide-active') : '') + (dragIndex === index ? ' ' + c('deck-dragging') : ''),
                      onClick: () => { setActiveSlide(index); onPreviewPage?.(index); },
                      onDragStart: () => setDragIndex(index),
                      onDragOver: e => e.preventDefault(),
                      onDrop: () => {
                        if (dragIndex !== null && dragIndex !== index) {
                          change({ pages: reorderNotePages(note.pages, dragIndex, index) });
                          setActiveSlide(index);
                        }
                        setDragIndex(null);
                      },
                      onDragEnd: () => setDragIndex(null),
                    },
                      h('div', { className: c('deck-slide-thumb') },
                        (page.assetId || page.rawAssetId)
                          ? h('img', { src: assetUrl(page.assetId || page.rawAssetId), alt: '', loading: 'lazy' })
                          : h(LivePageMockup, { page, index, total: note.pages.length, note, t, micro: true })),
                      h('div', { className: c('deck-slide-foot') },
                        h('span', null, String(index + 1).padStart(2, '0')),
                        density && h('i', { className: c('density-dot') + ' ' + c('density-' + density.tone) })));
                  }),
                  h('button', { type: 'button', className: c('deck-add'), onClick: addPage }, h(Icon, { kind: 'plus', size: 18 }), h('span', null, t('addPage'))))),
              designView === 'focus'
                ? renderPageCard(note.pages[safeSlide], safeSlide)
                : h('div', { className: c('unified-slide-grid') }, ...note.pages.map((page, index) => renderPageCard(page, index))))),

      step === 'review' && h('div', { className: c('form') },
        /* Top Persistent Publish & Export Console */
        h('section', { className: c('export-card') + ' ' + c('publish-console') + (complete ? ' ' + c('export-ready') : '') },
          h('div', { className: c('row') },
            h('div', { className: c('export-card-head') },
              h(ProgressRing, { value: imagesCount, max: note.pages.length || 1, size: 48, stroke: 4, tone: complete ? 'success' : 'brand', label: `${imagesCount}/${note.pages.length}` }),
              h('div', null,
                h('div', { className: c('row') },
                  h('strong', null, t('publishConsoleTitle')),
                  h('span', { className: c('badge') + ' ' + c(complete ? 'status-completed' : 'status-awaiting-confirm') }, t(complete ? 'completeImages' : 'missingImages'))),
                h('p', null, t(isWeChat ? 'wechatExportHint' : local ? 'editorialExportHelp' : native ? 'nativeExportHelp' : 'exportHint')))),
            h(Button, { small: true, subtle: !!note.review, primary: !note.review && complete && !isWeChat, disabled: state.pending.start, onClick: () => launch('review') }, h(Icon, { kind: 'spark', size: 13 }), t('aiReview'))),
          h('div', { className: c('actions') },
            isWeChat && onOpenPushWeChat && h(Button, { primary: true, className: isWeChatDraftOutOfSync(note) ? c('confirm-cta') + ' ' + c('confirm-cta-warn') : '', disabled: !note.title?.trim() || !note.body?.trim() || !!state.pending['push-draft:' + note.id], onClick: () => onOpenPushWeChat() }, h(Icon, { kind: 'send', size: 15 }), t(isWeChatDraftOutOfSync(note) ? 'pushWeChatDraftSyncNowBtn' : note.wechatDraft?.mediaId ? 'pushWeChatDraftUpdateBtn' : 'pushWeChatDraftBtn')),
            isWeChat && onCopyWeChatHtml && h(Button, { disabled: !note.body?.trim(), onClick: () => void onCopyWeChatHtml(note) }, h(Icon, { kind: 'copy', size: 15 }), t('copyWeChatHtmlBtn')),
            complete && !dirty && !saving
              ? h('a', { className: c('button') + (!isWeChat ? ' ' + c('primary') : ''), href: exportUrl(note.id), download: true }, h(Icon, { kind: 'download', size: 16 }), t('export'))
              : h(React.Fragment, null,
                  !complete && note.pages.length > 0 && h(Button, { primary: !isWeChat, onClick: () => setStep('images') }, h(Icon, { kind: 'design', size: 15 }), t('finishRemainingPages', { count: note.pages.length - imagesCount })),
                  h(Button, { disabled: true }, h(Icon, { kind: 'download', size: 16 }), t('export'))),
            complete && ['idea', 'writing'].includes(note.status) && h(Button, { onClick: async () => { change({ status: 'ready' }); if (await model.save(note.id)) onNotify?.(t('statusChangedToast', { status: t('ready') })); } }, h(Icon, { kind: 'check', size: 15 }), t('markReady')),
            note.status === 'ready' && h(Button, { onClick: async () => { change({ status: 'published' }); if (await model.save(note.id)) onNotify?.(t('statusChangedToast', { status: t('published') })); } }, h(Icon, { kind: 'check', size: 15 }), t('markPublished')),
            onConvertPlatform && h(Button, { disabled: !!state.pending.create, onClick: () => void onConvertPlatform(note, isWeChat ? 'xiaohongshu' : 'wechat') }, h(Icon, { kind: 'orbit', size: 14 }), t(isWeChat ? 'wcSplitToXhsBtn' : 'convertToWeChatBtn'))),
          isWeChat && h(WeChatFigureDownloads, { note, t }),
          isWeChat && note.wechatDraft?.mediaId && h('div', { className: c('wc-draft-receipt') + (isWeChatDraftOutOfSync(note) ? ' ' + c('wc-draft-receipt-dirty') : '') },
            h(Icon, { kind: isWeChatDraftOutOfSync(note) ? 'alert' : 'check', size: 14 }),
            h('div', null,
              h('strong', null, isWeChatDraftOutOfSync(note) ? t('wechatDraftOutOfSyncTitle') : t('pushWeChatDraftReceipt', { time: new Date(note.wechatDraft.pushedAt).toLocaleString() })),
              h('small', null, isWeChatDraftOutOfSync(note) ? t('wechatDraftOutOfSyncHint', { time: new Date(note.wechatDraft.pushedAt).toLocaleString() }) : (t('pushWeChatDraftReceiptId', { id: note.wechatDraft.mediaId }) + (note.wechatDraft.uploadedImages ? ` · ${note.wechatDraft.uploadedImages} 张文内图` : ''))))),
          h('div', { className: c('two-fields') + ' ' + c('publish-meta-inline') },
            h(Field, { label: t('statusLabel'), hint: t('publishHelp') }, h('select', { value: note.status, onChange: async e => { const nextStatus = e.target.value; change({ status: nextStatus }); if (await model.save(note.id)) onNotify?.(t('statusChangedToast', { status: t(nextStatus) })); } }, ...['idea', 'writing', 'ready', 'published'].map(status => h('option', { key: status, value: status, disabled: status === 'ready' && !complete }, status === 'ready' && !complete ? t('statusReadyNeedImages') : t(status))))),
            h(Field, { label: t('scheduleLabel'), hint: t('scheduleHint') }, (() => {
              const rawSched = String(note.scheduledAt || '').trim();
              const dateVal = rawSched.slice(0, 10);
              const timeVal = /^\d{4}-\d{2}-\d{2}\s+(\d{2}:\d{2})/.exec(rawSched)?.[1] || '';
              return h('div', { className: c('schedule-slot-row') },
                h('input', {
                  type: 'date', value: dateVal,
                  onChange: async e => {
                    const nextDate = e.target.value;
                    const nextFull = nextDate ? (timeVal ? `${nextDate} ${timeVal}` : `${nextDate} 20:00`) : '';
                    change({ scheduledAt: nextFull });
                    if (await model.save(note.id)) onNotify?.(t('toastScheduleUpdated'));
                  },
                }),
                h('select', {
                  className: c('schedule-time-select'),
                  value: timeVal,
                  disabled: !dateVal,
                  onChange: async e => {
                    const nextSlot = e.target.value;
                    const nextFull = dateVal ? (nextSlot ? `${dateVal} ${nextSlot}` : dateVal) : '';
                    change({ scheduledAt: nextFull });
                    if (await model.save(note.id)) onNotify?.(t('toastScheduleUpdated'));
                  },
                },
                  h('option', { value: '' }, t('scheduleTimeSlotNone')),
                  ...RECOMMENDED_PUBLISH_SLOTS.map(slot => h('option', { key: slot, value: slot }, t('scheduleTimeSlot_' + slot.replace(':', ''))))));
            })()))),

        h('div', { className: c('review-tab-pane') },
          h('section', { className: c('radar-card') },
            h('div', { className: c('row') },
              h('div', { className: c('home-card-title') },
                h('span', {
                  className: c('radar-scanner')
                    + (state.pending.start ? ' ' + c('radar-scanner-active') : '')
                    + (readiness.risks.hits.length > 0 ? ' ' + c('radar-scanner-warn') : ' ' + c('radar-scanner-safe')),
                  'aria-hidden': true,
                },
                  h('i', { className: c('radar-sweep') }),
                  h('i', { className: c('radar-blip') })),
                h('strong', null, t(isWeChat ? 'wechatReadinessTitle' : 'radarTitle')),
                h('small', { className: c('radar-live-status') },
                  state.pending.start
                    ? t('radarScanningLive')
                    : (readiness.risks.hits.length > 0
                      ? t('radarAlertLive', { count: readiness.risks.hits.length })
                      : t('radarSafeLive')))),
              h('div', { className: c('vis-radar-right') },
                h(ReadinessRingSvg, { passed: readiness.passed, total: readiness.total, t }),
                h('span', { className: c('badge') + ' ' + c(readiness.passed === readiness.total ? 'status-completed' : 'status-running') }, t('radarPassedCount', { passed: readiness.passed, total: readiness.total })))),
            h('div', { className: c('readiness-grid') }, ...[...readiness.items].sort((a, b) => Number(a.ok) - Number(b.ok)).map(item => h('div', { key: item.id, className: c('readiness-item') + (item.ok ? ' ' + c('readiness-ok') : '') },
              h('span', { className: c('readiness-mark') }, item.ok ? h(Icon, { kind: 'check', size: 11 }) : '○'),
              h('span', { className: c('readiness-label') }, t((isWeChat ? 'wcCheck_' : 'checkItem_') + item.id)),
              !item.ok && item.step !== 'review'
                ? h('button', { type: 'button', className: c('readiness-jump'), onClick: () => setStep(item.step) }, t('checkGoFix'))
                : !item.ok && item.id === 'reviewed'
                  ? h('button', { type: 'button', className: c('readiness-jump'), disabled: !!state.pending.start, onClick: () => launch('review') }, t('aiReview'))
                  : h('small', null, item.meta)))),
            readiness.risks.hits.length === 0
              ? h('div', { className: c('radar-clear') }, h(Icon, { kind: 'check', size: 14 }), h('span', null, t('radarAllClear')))
              : h('div', { className: c('radar-alert') },
                  h('div', { className: c('row') },
                    h('strong', null, t('radarHitsFound', { count: readiness.risks.hits.length })),
                    onFixSuggestion && h(Button, { small: true, primary: true, disabled: !!state.pending.start, onClick: () => onFixSuggestion(buildRiskFixInstruction(readiness.risks.hits)) }, h(Icon, { kind: 'wand', size: 13 }), t('radarFixBtn'))),
                  h('div', { className: c('radar-hit-list') }, ...readiness.risks.hits.map((hit, idx) => h('div', { key: idx, className: c('radar-hit-row') },
                    h('span', { className: c('badge') + ' ' + c('status-failed') }, t('riskCat_' + hit.category)),
                    h('strong', null, '「', hit.term, '」'),
                    h('span', { className: c('badge') }, hit.locationLabel),
                    h('small', null, hit.tip))))),
            h(Field, { label: t('customRisksLabel') },
              h('input', { value: customRiskInput, maxLength: 600, placeholder: t('customRisksPlaceholder'), onChange: e => saveCustomRisks(e.target.value) }))),
          (() => {
            const spokenPack = buildSpokenStoryboardMarkdown(note, linkedAccount);
            const safeSlug = (note.title || t('untitled')).replace(/[\\/:*?"<>|]/g, '_').slice(0, 60);
            return h('details', { className: c('compact-disclosure') + ' ' + c('spoken-script-card') },
              h('summary', null,
                h('span', { className: c('home-card-title') },
                  h(Icon, { kind: 'video', size: 14 }),
                  h('strong', null, t('spokenScriptDrawerTitle'))),
                h('small', { className: c('muted') }, t('spokenScriptMeta', { secs: spokenPack.estSeconds, count: spokenPack.charCount }))),
              h('div', { className: c('compact-disclosure-body') },
                h('p', { className: c('muted') }, t('spokenScriptHint')),
                h('div', { className: c('actions') },
                  h(Button, {
                    small: true, primary: true,
                    onClick: async () => {
                      try { await navigator.clipboard?.writeText(spokenPack.markdown); onNotify?.(t('toastSpokenMdCopied')); } catch {}
                    },
                  }, h(Icon, { kind: 'copy', size: 13 }), t('spokenCopyMdBtn')),
                  h(Button, {
                    small: true,
                    onClick: async () => {
                      try { await navigator.clipboard?.writeText(spokenPack.spokenText); onNotify?.(t('toastSpokenTextCopied')); } catch {}
                    },
                  }, h(Icon, { kind: 'text', size: 13 }), t('spokenCopyTextBtn')),
                  h(Button, {
                    small: true,
                    onClick: () => {
                      downloadTextFile(`${safeSlug}-60秒口播分镜.md`, spokenPack.markdown, 'text/markdown;charset=utf-8');
                      onNotify?.(t('toastSpokenMdDownloaded'));
                    },
                  }, h(Icon, { kind: 'download', size: 13 }), t('spokenDownloadMdBtn')),
                  onFillCopilot && h(Button, {
                    small: true, subtle: true,
                    onClick: () => onFillCopilot(buildOmniAiRefinementPrompt(note, 'video')),
                  }, h(Icon, { kind: 'spark', size: 13 }), t('spokenAiRefineBtn'))),
                h('div', { className: c('spoken-beats') },
                  ...spokenPack.beats.map((b, i) => h('div', { key: b.id || i, className: c('spoken-beat-row') },
                    h('div', { className: c('spoken-beat-head') },
                      h('span', { className: c('badge') }, b.time),
                      h('strong', null, b.label)),
                    b.visual && h('small', { className: c('spoken-beat-visual') }, b.visual),
                    h('p', { className: c('spoken-beat-spoken') }, b.spoken))))));
          })(),
          note.review
            ? h(React.Fragment, null,
                reviewState !== 'current' && h('p', { className: c('notice') }, t('savedReview_' + reviewState)),
                h(ReviewSummary, { review: note.review, t, onFixSuggestion: reviewState === 'current' ? onFixSuggestion : null, onFillCopilot: reviewState === 'current' ? onFillCopilot : null, busy: !!state.pending.start }))
            : h(Empty, { title: t('reviewMissing'), detail: t('reviewHint'), icon: 'review' },
                h(Button, { small: true, primary: true, disabled: state.pending.start, onClick: () => launch('review') }, h(Icon, { kind: 'spark', size: 13 }), t('aiReview'))),
          h(Versions, { note, state, model, t })))),
    !hideRevision && h('div', { className: c('revise-box') }, h(Field, { label: t('reviseLabel') }, h('textarea', { rows: 2, maxLength: 10000, value: instruction, placeholder: t('reviseHint'), onChange: e => setInstruction(e.target.value) })), h(Button, { primary: true, disabled: !instruction.trim() || state.pending.start, onClick: () => launch('revise', { instruction }) }, h(Icon, { kind: 'spark', size: 16 }), t('revise'))),
    step !== 'review' && h(Versions, { note, state, model, t }));
}

function WeChatDraftPushDialog({ open, onClose, note, state, model, t, onSettings, onNotify }) {
  const wcSettings = state.settings?.wechat || {};
  const account = state.accounts.find(a => a.id === note?.accountId) || null;
  const hasOwnAccountCreds = !!(account?.wechatAppId?.trim() && account?.hasWechatSecret);
  const activeAppId = hasOwnAccountCreds ? account.wechatAppId.trim() : (wcSettings.appId || '').trim();
  const configured = hasOwnAccountCreds || (!!wcSettings.appId?.trim() && !!wcSettings.hasSecret);
  const hasExisting = !!note?.wechatDraft?.mediaId && (!note.wechatDraft.appId || note.wechatDraft.appId === activeAppId);
  const [updateExisting, setUpdateExisting] = useState(hasExisting);
  const [sourceUrl, setSourceUrl] = useState(note?.sourceUrl || wcSettings.contentSourceUrl || '');
  const [needOpenComment, setNeedOpenComment] = useState(wcSettings.needOpenComment !== false);
  const [onlyFansCanComment, setOnlyFansCanComment] = useState(wcSettings.onlyFansCanComment === true);
  const [extraNoteIds, setExtraNoteIds] = useState([]);
  const [pushError, setPushError] = useState(null);
  const busy = !!state.pending['push-draft:' + note?.id];

  useEffect(() => {
    if (!open || !note) return;
    setUpdateExisting(!!note.wechatDraft?.mediaId && (!note.wechatDraft.appId || note.wechatDraft.appId === activeAppId));
    setSourceUrl(note.sourceUrl || wcSettings.contentSourceUrl || '');
    setNeedOpenComment(wcSettings.needOpenComment !== false);
    setOnlyFansCanComment(wcSettings.onlyFansCanComment === true);
    setExtraNoteIds([]);
    setPushError(null);
  }, [open, note?.id, note?.wechatDraft?.mediaId, activeAppId]);

  if (!open || !note) return null;
  const theme = resolveWeChatTheme(note.design?.wechatTheme);
  const authorDisplay = (note.author || wcSettings.defaultAuthor || account?.signature || account?.name || '').trim() || '—';
  const digestDisplay = (note.digest || extractWeChatDigest(note.body || '', note.title || '')).trim();
  const inlineCount = Math.max(0, (note.pages || []).length - 1);
  const candidateExtras = (state.notes || []).filter(n => n.id !== note.id && n.platform === 'wechat' && n.title?.trim()).slice(0, 8);
  const toggleExtraNote = id => setExtraNoteIds(prev => prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id].slice(-2));
  const isUpdating = hasExisting && updateExisting;

  const handleConfirm = async () => {
    setPushError(null);
    const res = await model.pushWeChatDraft(note.id, {
      updateExisting: isUpdating,
      contentSourceUrl: sourceUrl.trim(),
      needOpenComment,
      onlyFansCanComment: needOpenComment && onlyFansCanComment,
      ...(!isUpdating && extraNoteIds.length ? { extraNoteIds } : {}),
    });
    if (!res) return;
    if (res.error) {
      setPushError(res.error);
      return;
    }
    const d = res.draft || {};
    onNotify?.(d.updated
      ? t('pushWeChatDraftUpdated', { count: d.updatedCount || 1, images: d.uploadedImages || 0 })
      : (d.articleCount > 1
          ? t('pushWeChatDraftDoneMulti', { articles: d.articleCount, images: d.uploadedImages || 0 })
          : t('pushWeChatDraftDone', { images: d.uploadedImages || 0 })));
    onClose();
  };

  return h(RootModalPortal, {
    open: true,
    onEscape: () => { if (!busy) onClose(); },
    render: () => h('div', { className: c('modal-backdrop'), role: 'dialog', 'aria-modal': true, 'aria-label': t('pushWeChatDraftTitle'), onClick: () => !busy && onClose() },
    h('div', { className: c('modal-card') + ' ' + c('wc-push-modal'), onClick: e => e.stopPropagation() },
      h('header', { className: c('modal-head') },
        h('div', { className: c('home-card-title') },
          h(Icon, { kind: 'send', size: 17 }),
          h('h3', null, t('pushWeChatDraftTitle'))),
        h('button', { type: 'button', className: c('icon-btn'), disabled: busy, 'aria-label': t('dismiss'), onClick: onClose }, h(Icon, { kind: 'close', size: 14 }))),
      h('p', { className: c('muted') }, t('pushWeChatDraftHint')),
      !configured
        ? h('div', { className: c('notice') },
            h('p', null, t('pushWeChatDraftNeedSetup')),
            h('div', { className: c('actions') },
              h(Button, { primary: true, onClick: () => { onClose(); onSettings?.('wechat'); } }, h(Icon, { kind: 'settings', size: 14 }), t('pushWeChatDraftGoSettings')),
              h(Button, { onClick: onClose }, t('cancel'))))
        : h(React.Fragment, null,
            h('div', { className: c('wc-push-summary') },
              h('div', { className: c('wc-push-row') },
                h('small', null, t('account')),
                h('span', { className: c('badge') + ' ' + c(hasOwnAccountCreds ? 'status-completed' : 'status-running') },
                  t('pushTargetAccountBadge', {
                    target: hasOwnAccountCreds
                      ? t('pushTargetAccountOwn', { appId: activeAppId })
                      : t('pushTargetAccountGlobal', { appId: activeAppId }),
                  }))),
              h('div', { className: c('wc-push-row') }, h('small', null, t('titleLabel')), h('strong', null, note.title || t('untitled'))),
              h('div', { className: c('wc-push-row') }, h('small', null, t('authorLabel')), h('span', null, authorDisplay)),
              h('div', { className: c('wc-push-row') }, h('small', null, t('wechatThemeTitle')), h('span', { className: c('badge') }, t('wcTheme_' + theme.id)), h('span', { className: c('badge') }, t('wcLayout_' + resolveWeChatLayout(note.design?.textLayout))), h('span', { className: c('badge') }, t('wechatFigsCount', { count: inlineCount }))),
              digestDisplay && h('div', { className: c('wc-push-row') }, h('small', null, t('digestLabel')), h('span', { className: c('muted') }, digestDisplay.slice(0, 120)))),
            hasExisting && h('div', { className: c('segmented-full') },
              h('button', { type: 'button', 'aria-pressed': updateExisting, onClick: () => setUpdateExisting(true) }, t('pushWeChatDraftModeUpdate')),
              h('button', { type: 'button', 'aria-pressed': !updateExisting, onClick: () => setUpdateExisting(false) }, t('pushWeChatDraftModeNew'))),
            !isUpdating && candidateExtras.length > 0 && h('div', { className: c('wc-push-extras') },
              h('div', { className: c('row') },
                h('strong', null, t('pushExtraArticlesTitle')),
                extraNoteIds.length > 0 && h('span', { className: c('badge') }, `+${extraNoteIds.length}`)),
              h('small', { className: c('muted') }, t('pushExtraArticlesHint')),
              h('div', { className: c('wc-push-extras-list') },
                ...candidateExtras.map(item => {
                  const picked = extraNoteIds.includes(item.id);
                  return h('label', { key: item.id, className: c('wc-push-extra-item') + (picked ? ' ' + c('wc-push-extra-active') : '') },
                    h('input', { type: 'checkbox', checked: picked, onChange: () => toggleExtraNote(item.id) }),
                    h('span', null, item.title),
                    h('small', { className: c('muted') }, t(item.status)));
                }))),
            h(Field, { label: t('sourceUrlLabel'), hint: t('sourceUrlHint') },
              h('input', { value: sourceUrl, maxLength: 2048, spellCheck: false, placeholder: 'https://...', onChange: e => setSourceUrl(e.target.value) })),
            h('div', { className: c('wechat-settings-toggles') },
              h('label', { className: c('inline-check') },
                h('input', { type: 'checkbox', checked: needOpenComment, onChange: e => setNeedOpenComment(e.target.checked) }),
                h('span', null, t('wechatNeedOpenComment'))),
              h('label', { className: c('inline-check') },
                h('input', { type: 'checkbox', checked: onlyFansCanComment, disabled: !needOpenComment, onChange: e => setOnlyFansCanComment(e.target.checked) }),
                h('span', null, t('wechatOnlyFansComment')))),
            pushError && h('div', { className: c('error'), role: 'alert' },
              h('p', null, pushError.message),
              pushError.code === 'wechat-not-configured' || pushError.code === 'wechat-secret-missing' || pushError.code === 'wechat-ip-whitelist'
                ? h(Button, { small: true, onClick: () => { onClose(); onSettings?.('wechat'); } }, t('pushWeChatDraftGoSettings'))
                : null),
            h('footer', { className: c('modal-foot') },
              h(Button, { disabled: busy, onClick: onClose }, t('cancel')),
              h(Button, { primary: true, className: c('confirm-cta'), disabled: busy || !note.title?.trim() || !note.body?.trim(), onClick: () => void handleConfirm() },
                h(Icon, { kind: 'send', size: 14 }),
                t(busy ? 'pushWeChatDraftPushing' : 'pushWeChatDraftConfirm')))))),
  });
}

function XhsDraftPushDialog({ open, onClose, note, state, model, t, onNotify, requestStudio }) {
  const [browserStatus, setBrowserStatus] = useState(null);
  const [editorUrl, setEditorUrl] = useState('');
  const [autoClickSave, setAutoClickSave] = useState(true);
  const [busyAction, setBusyAction] = useState('');
  const [feedback, setFeedback] = useState(null);
  const [previewOpen, setPreviewOpen] = useState(false);

  const isStaleHost = err => /invalid discriminator|unknown action/i.test(String(err?.message || ''));

  const refreshStatus = async () => {
    if (!requestStudio) return;
    setBusyAction('status');
    try {
      const res = await requestStudio({ action: 'xhs.status' });
      setBrowserStatus(res || null);
    } catch (err) {
      if (isStaleHost(err)) setFeedback({ tone: 'warn', text: t('xhsDraftStaleHost') });
      else setFeedback({ tone: 'warn', text: err?.message || String(err) });
    } finally {
      setBusyAction('');
    }
  };

  useEffect(() => {
    if (!open || !note) return;
    setFeedback(null);
    setPreviewOpen(false);
    void refreshStatus();
  }, [open, note?.id]);

  if (!open || !note) return null;
  const cleanTitle = (note.title || '').replace(/\s+/g, ' ').trim();
  const titleLen = Array.from(cleanTitle).length;
  const activeXhsLayout = resolveXhsTextLayout(note.design?.textLayout);
  const formattedBase = formatXiaohongshuBodyByLayout(note.body || '', activeXhsLayout);
  const missingTags = (note.topics || [])
    .map(tg => String(tg || '').replace(/^#+/, '').trim())
    .filter(tg => tg && !formattedBase.includes('#' + tg))
    .map(tg => '#' + tg);
  const cleanBody = missingTags.length ? (formattedBase ? `${formattedBase}\n\n${missingTags.join(' ')}` : missingTags.join(' ')) : formattedBase;
  const readyImages = (note.pages || []).filter(p => !!(p.composedAssetId || p.assetId)).length;
  const statusKey = !browserStatus?.running ? 'xhsDraftStatusOff'
    : browserStatus.onEditorPage ? 'xhsDraftStatusReady'
      : browserStatus.loggedIn ? 'xhsDraftStatusNav'
        : 'xhsDraftStatusLogin';

  const handleOpenBrowser = async () => {
    if (!requestStudio) return;
    setBusyAction('open');
    setFeedback(null);
    try {
      const res = await requestStudio({ action: 'xhs.open', userAction: true, ...(editorUrl.trim() ? { url: editorUrl.trim() } : {}) });
      setBrowserStatus(res || null);
    } catch (err) {
      if (isStaleHost(err)) setFeedback({ tone: 'warn', text: t('xhsDraftStaleHost') });
      else setFeedback({ tone: 'warn', text: err?.message || String(err) });
    } finally {
      setBusyAction('');
    }
  };

  const handlePushDraft = async () => {
    if (!requestStudio) return;
    setBusyAction('push');
    setFeedback(null);
    try {
      const entry = state?.entries?.[note.id];
      if (entry?.dirty && model?.save) await model.save(note.id);
      const res = await requestStudio({
        action: 'xhs.pushDraft',
        userAction: true,
        noteId: note.id,
        ...(editorUrl.trim() ? { editorUrl: editorUrl.trim() } : {}),
        autoClickSave,
      });
      if (res?.status === 'saved') {
        const msg = t('xhsDraftResSaved', { images: res.uploadedImages || 0, chars: res.filledChars || 0 });
        setFeedback({ tone: 'ok', text: msg });
        onNotify?.(msg);
      } else if (res?.status === 'filled') {
        setFeedback({ tone: 'ok', text: t('xhsDraftResFilled', { images: res.uploadedImages || 0, chars: res.filledChars || 0 }) });
      } else if (res?.status === 'login-required') {
        setFeedback({ tone: 'warn', text: t('xhsDraftResLogin') });
      } else if (res?.status === 'captcha-required') {
        setFeedback({ tone: 'warn', text: t('xhsDraftResCaptcha') });
      } else if (res?.status === 'navigate-editor') {
        setFeedback({ tone: 'warn', text: t('xhsDraftResNavigate') });
      } else {
        setFeedback({ tone: 'warn', text: t('xhsDraftResNotRunning') });
      }
      await refreshStatus();
    } catch (err) {
      if (isStaleHost(err)) setFeedback({ tone: 'warn', text: t('xhsDraftStaleHost') });
      else setFeedback({ tone: 'warn', text: err?.message || String(err) });
    } finally {
      setBusyAction('');
    }
  };

  return h(RootModalPortal, {
    open: true,
    onEscape: () => { if (!busyAction) onClose(); },
    render: () => h('div', {
      className: c('modal-backdrop'),
      role: 'dialog', 'aria-modal': true, 'aria-label': t('xhsDraftDialogTitle'),
      onClick: e => { if (e.target === e.currentTarget && !busyAction) onClose(); },
    },
      h('div', { className: c('modal-card') },
        h('header', { className: c('modal-head') },
          h('div', { className: c('row') },
            h('h3', null, t('xhsDraftDialogTitle')),
            h('span', { className: c('badge') + ' ' + c(browserStatus?.onEditorPage ? 'status-completed' : browserStatus?.running ? 'status-awaiting-confirm' : 'status-unknown') },
              t(statusKey))),
          h('div', { className: c('actions') },
            h(Button, { small: true, subtle: true, disabled: !!busyAction, onClick: () => void refreshStatus() },
              h(Icon, { kind: 'refresh', size: 12 }), t('novelFanqieCheckBtn')),
            h(Button, { small: true, subtle: true, disabled: !!busyAction, 'aria-label': t('close'), onClick: onClose },
              h(Icon, { kind: 'close', size: 15 })))),
        h('p', { className: c('muted') }, t('xhsDraftDialogDesc')),
        h('div', { className: c('wc-push-summary') },
          h('div', { className: c('wc-push-row') },
            h('small', null, t('titleLabel')),
            h('strong', null, cleanTitle || t('untitled')),
            h('span', { className: c('badge') + ' ' + c(titleLen > 20 ? 'status-awaiting-confirm' : 'status-completed') }, `${titleLen}/20`)),
          h('div', { className: c('wc-push-row') },
            h('small', null, t('images')),
            h('span', null, readyImages > 0 ? t('xhsDraftImagesReady', { count: readyImages }) : t('xhsDraftImagesEmpty'))),
          (note.topics || []).length > 0 && h('div', { className: c('wc-push-row') },
            h('small', null, t('topicsLabel')),
            h('div', { className: c('chip-row') }, ...(note.topics || []).slice(0, 8).map((tag, i) => h('span', { key: i, className: c('chip') }, '#' + String(tag).replace(/^#+/, '')))))),
        titleLen > 20 && h('p', { className: c('muted') }, t('xhsDraftTitleLimitWarn', { count: titleLen })),
        h('div', { className: c('fanqie-actions') },
          h(Button, {
            small: true, subtle: true, disabled: !cleanTitle,
            onClick: async () => { await navigator.clipboard?.writeText(cleanTitle).catch(() => {}); onNotify?.(t('toastCopied')); },
          }, h(Icon, { kind: 'copy', size: 12 }), t('xhsDraftCopyTitleBtn')),
          h(Button, {
            small: true, subtle: true, disabled: !cleanBody,
            onClick: async () => { await navigator.clipboard?.writeText(cleanBody).catch(() => {}); onNotify?.(t('toastCopied')); },
          }, h(Icon, { kind: 'copy', size: 12 }), t('xhsDraftCopyBodyBtn')),
          cleanBody && h('button', { type: 'button', className: c('dual-inline-link'), onClick: () => setPreviewOpen(v => !v) }, t('xhsDraftPreviewToggle'))),
        previewOpen && cleanBody && h('pre', { className: c('fanqie-preview') }, cleanBody),
        h('div', { className: c('fanqie-url-row') },
          h('input', {
            type: 'url',
            value: editorUrl,
            placeholder: t('xhsDraftUrlPlaceholder'),
            'aria-label': t('xhsDraftUrlLabel'),
            onChange: e => setEditorUrl(e.target.value),
          })),
        h('label', { className: c('fanqie-check') },
          h('input', { type: 'checkbox', checked: autoClickSave, onChange: e => setAutoClickSave(e.target.checked) }),
          h('span', null, t('xhsDraftAutoSaveLabel'))),
        feedback && h('div', {
          role: 'status',
          className: c('fanqie-feedback') + ' ' + c(feedback.tone === 'ok' ? 'fanqie-feedback-ok' : 'fanqie-feedback-warn'),
        }, feedback.text),
        h('small', { className: c('muted') }, t('xhsDraftSafetyNote')),
        h('footer', { className: c('modal-foot') },
          h(Button, { disabled: !!busyAction, onClick: () => void handleOpenBrowser() },
            h(Icon, { kind: 'globe', size: 14 }), t(busyAction === 'open' ? 'novelFanqieOpening' : 'xhsDraftOpenBtn')),
          h(Button, { primary: true, className: c('confirm-cta'), disabled: !!busyAction || (!cleanTitle && !cleanBody), onClick: () => void handlePushDraft() },
            h(Icon, { kind: 'send', size: 14 }), t(busyAction === 'push' ? 'novelFanqiePushing' : 'xhsDraftPushBtn'))))),
  });
}

function ProjectSummary({ entry, state, model, t, step, setStep, onComposeAll, onZoom, onOpenProseModal, onNotify, onHome, onCopyWeChatHtml, onOpenPushWeChat }) {
  const { note, dirty, saving } = entry;
  const isWeChat = note.platform === 'wechat';
  const [copyState, setCopyState] = useState('idle');
  const [moreOpen, setMoreOpen] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const moreRef = useRef(null);
  useEffect(() => { setConfirmDelete(false); setMoreOpen(false); }, [note.id]);
  useEffect(() => {
    if (!moreOpen) return;
    const onOutside = e => { if (moreRef.current && !moreRef.current.contains(e.target)) { setMoreOpen(false); setConfirmDelete(false); } };
    window.addEventListener('mousedown', onOutside);
    return () => window.removeEventListener('mousedown', onOutside);
  }, [moreOpen]);
  const metrics = noteProgressMetrics(note);
  const rhythm = useMemo(() => bodyRhythmMetrics(note.body), [note.body]);
  const local = isEditorialDesign(note);
  const native = isNativeDesign(note);
  const account = state.accounts.find(item => item.id === note.accountId);
  const copyPost = async () => {
    const content = formatCopyText(note);
    if (!content) return;
    try { await navigator.clipboard.writeText(content); setCopyState('ok'); onNotify?.(t('toastCopied')); setTimeout(() => setCopyState('idle'), 2000); }
    catch { setCopyState('fail'); setTimeout(() => setCopyState('idle'), 2000); }
  };
  const copyRichHtml = async () => {
    if (!onCopyWeChatHtml) return;
    const ok = await onCopyWeChatHtml(note);
    setCopyState(ok ? 'ok' : 'fail');
    setTimeout(() => setCopyState('idle'), 2000);
  };
  const exportMarkdown = () => {
    const md = noteToMarkdown(note, account?.name || '');
    downloadTextFile((note.title || t('untitled')) + '.md', md, 'text/markdown;charset=utf-8');
    onNotify?.(t('toastMarkdownExported'));
    setMoreOpen(false);
  };
  const pipelineSteps = [
    { key: 'text', label: 'text', done: metrics.stages.text, meta: t('chars', { count: metrics.bodyChars }) },
    { key: 'images', label: 'images', done: metrics.stages.images, meta: `${metrics.finishedImages}/${metrics.pageCount}` },
    { key: 'review', label: 'review', done: metrics.stages.review, meta: t(metrics.stages.review ? 'reviewedBadge' : 'pipelineReview_' + noteReviewState(note)) },
  ];
  const activeStyle = resolveVisualStyle(note);
  const selectStyle = styleId => {
    model.change(note.id, { design: applyVisualStyle(note, styleId, NATIVE_TEMPLATE) });
  };
  const deleteBusy = !!state.pending['delete-note:' + note.id];
  return h('header', { className: c('studio-bar') + ' ' + c('project-summary-wrap'), style: { '--cs-hero-accent': activeStyle.palette[2] } },
    h('div', { className: c('studio-bar-top') },
      h('div', { className: c('studio-bar-left') + ' ' + c('project-heading') },
        onHome && h('button', { type: 'button', className: c('studio-back-btn'), onClick: onHome, title: t('backToHome') },
          h(Icon, { kind: 'back', size: 14 }), h('span', null, t('backToHome'))),
        h('div', { className: c('studio-title-stack') },
          h('div', { className: c('studio-title-row') },
            h('span', { className: c('platform-pill') + ' ' + c('platform-pill-' + (isWeChat ? 'wechat' : 'xhs')) }, t(isWeChat ? 'platformWechat' : 'platformXhs')),
            h('h2', null, note.title || t('untitled')),
            h('select', {
              'aria-label': t('statusLabel'),
              title: note.wechatDraft?.pushedAt ? t('wechatUploadedAt', { time: new Date(note.wechatDraft.pushedAt).toLocaleString() }) : (!metrics.complete ? t('statusReadyNeedImages') : t('statusLabel')),
              className: c('status-select') + ' ' + c(['ready', 'uploaded', 'published'].includes(note.status) || note.wechatDraft?.mediaId ? 'status-completed' : 'status-running'),
              value: note.status === 'published' ? 'published' : (note.status === 'uploaded' || note.wechatDraft?.mediaId) ? 'uploaded' : note.status,
              onChange: async e => {
                const nextStatus = e.target.value;
                model.change(note.id, { status: nextStatus });
                if (await model.save(note.id)) onNotify?.(t('statusChangedToast', { status: t(nextStatus) }));
              },
            }, ...['idea', 'writing', 'ready', 'uploaded', 'published'].map(st => h('option', { key: st, value: st, disabled: st === 'ready' && !metrics.complete }, t(st)))),
            isWeChat && isWeChatDraftOutOfSync(note) && h('span', { className: c('badge') + ' ' + c('status-awaiting-confirm'), title: t('wechatDraftOutOfSyncHint', { time: new Date(note.wechatDraft.pushedAt).toLocaleString() }) }, t('wechatDraftOutOfSyncPill'))))),
      h('nav', { className: c('studio-step-rail') + ' ' + c('pipeline-bar'), 'aria-label': t('pipelineLabel') },
        ...pipelineSteps.map((item, idx) => h('button', { type: 'button', key: item.key, className: c('studio-step-tab') + ' ' + c('pipeline-step') + ((step === item.key || (item.key === 'images' && step === 'design')) ? ' ' + c('pipeline-active') : '') + (item.done ? ' ' + c('pipeline-done') : ''), onClick: () => setStep(item.key) },
          h('span', { className: c('studio-step-idx') }, item.done ? h(Icon, { kind: 'check', size: 11 }) : '0' + (idx + 1)),
          h('strong', null, t(item.label)),
          h('small', null, item.meta)))),
      h('div', { className: c('studio-bar-actions') },
        (dirty || saving)
          ? h(Button, { small: true, disabled: saving || entry.error?.code === 'conflict', onClick: () => void model.save(note.id) }, h(Icon, { kind: 'check', size: 13 }), t(saving ? 'saving' : 'save'))
          : h('span', { className: c('saved-pill'), role: 'status' }, h('i', { className: c('conn-dot') + ' ' + c('conn-ok') }), t('saved')),
        isWeChat
          ? h(React.Fragment, null,
              onOpenPushWeChat && h(Button, {
                small: true,
                primary: isWeChatDraftOutOfSync(note),
                subtle: !isWeChatDraftOutOfSync(note),
                className: isWeChatDraftOutOfSync(note) ? c('confirm-cta') + ' ' + c('confirm-cta-warn') : '',
                disabled: !note.title?.trim() || !note.body?.trim() || !!state.pending['push-draft:' + note.id],
                onClick: () => onOpenPushWeChat(),
              },
                h(Icon, { kind: isWeChatDraftOutOfSync(note) ? 'alert' : note.wechatDraft?.mediaId ? 'check' : 'send', size: 13 }),
                t(isWeChatDraftOutOfSync(note) ? 'pushWeChatDraftSyncNowBtn' : note.wechatDraft?.mediaId ? 'pushWeChatDraftUpdateBtn' : 'pushWeChatDraftBtn')),
              h(Button, { primary: true, small: true, disabled: !note.body?.trim(), onClick: () => void copyRichHtml() }, h(Icon, { kind: copyState === 'ok' ? 'check' : 'copy', size: 13 }), t(copyState === 'ok' ? 'copied' : copyState === 'fail' ? 'copyFailed' : 'copyWeChatHtmlBtn')))
          : h(Button, { primary: true, small: true, disabled: !formatCopyText(note), onClick: () => void copyPost() }, h(Icon, { kind: copyState === 'ok' ? 'check' : 'copy', size: 13 }), t(copyState === 'ok' ? 'copied' : copyState === 'fail' ? 'copyFailed' : 'copyAll')),
        h('div', { className: c('studio-more-wrap'), ref: moreRef },
          h('button', { type: 'button', className: c('icon-btn'), 'aria-expanded': moreOpen, 'aria-label': t('moreActions'), title: t('moreActions'), onClick: () => setMoreOpen(v => !v) }, '⋯'),
          moreOpen && h('div', { className: c('studio-more-menu') },
            metrics.complete && !dirty && !saving && h('a', { href: exportUrl(note.id), download: true }, h(Icon, { kind: 'download', size: 13 }), t('export')),
            isWeChat && h('button', { type: 'button', onClick: () => { void copyPost(); setMoreOpen(false); } }, h(Icon, { kind: 'copy', size: 13 }), t('copyAll')),
            isWeChat && h(WeChatFigureDownloads, { note, t }),
            h('button', { type: 'button', onClick: exportMarkdown }, h(Icon, { kind: 'download', size: 13 }), t('exportMarkdown')),
            h('button', {
              type: 'button',
              onClick: () => {
                const pack = buildSpokenStoryboardMarkdown(note, account);
                const safeSlug = (note.title || t('untitled')).replace(/[\\/:*?"<>|]/g, '_').slice(0, 60);
                downloadTextFile(`${safeSlug}-60秒口播分镜.md`, pack.markdown, 'text/markdown;charset=utf-8');
                onNotify?.(t('toastSpokenMdDownloaded'));
                setMoreOpen(false);
              },
            }, h(Icon, { kind: 'video', size: 13 }), t('exportSpokenMdMenu')),
            h('button', {
              type: 'button',
              onClick: () => {
                const tpl = extractNoteTemplate(note);
                if (!tpl) return;
                const existing = readLocalVault(TEMPLATES_KEY, []);
                writeLocalVault(TEMPLATES_KEY, [tpl, ...existing.filter(item => item.name !== tpl.name)].slice(0, 16));
                onNotify?.(t('toastTemplateSaved'));
                setMoreOpen(false);
              },
            }, h(Icon, { kind: 'bookmark', size: 13 }), t('saveAsTemplate')),
            h('button', { type: 'button', disabled: !!state.pending['duplicate:' + note.id], onClick: () => { void model.duplicateNote(note.id); setMoreOpen(false); } }, h(Icon, { kind: 'copy', size: 13 }), t('duplicateNote')),
            h('hr', null),
            confirmDelete
              ? h('button', { type: 'button', className: c('menu-danger'), disabled: deleteBusy, onClick: async () => { await model.deleteNote(note.id, note.revision); setConfirmDelete(false); setMoreOpen(false); } }, h(Icon, { kind: 'trash', size: 13 }), t('deleteNoteConfirm'))
              : h('button', { type: 'button', className: c('menu-danger'), disabled: deleteBusy, onClick: () => setConfirmDelete(true) }, h(Icon, { kind: 'trash', size: 13 }), t('deleteNote')))))));
}

function PreviewRail({ note, run, state, model, t, start, onTopic, onNewRun, onSettings, onNotify, onCopyWeChatHtml, previewRequest = 0, previewCommand = null, focusPageIndex = null, onZoom, onOpenProseModal, onSelectEditorStep, onSelectSlide, onFixSuggestion, onFillCopilot, onEditRunInComposer = null }) {
  const isWeChat = note.platform === 'wechat';
  const defaultTab = isWeChat ? 'card' : 'storyboard';
  const [view, setView] = useState(run && !run.adopted ? 'candidate' : defaultTab);
  const [phoneMode, setPhoneMode] = useState('detail');
  const [pageIndex, setPageIndex] = useState(0);
  const [wcSafeZone, setWcSafeZone] = useState(false);
  const [wcSceneModalOpen, setWcSceneModalOpen] = useState(false);
  useEffect(() => { setWcSceneModalOpen(false); setView(run && !run.adopted ? 'candidate' : (note.platform === 'wechat' ? 'card' : 'storyboard')); }, [note.id]);
  useEffect(() => { if (run) setView(run.adopted ? defaultTab : 'candidate'); }, [run?.id]);
  useEffect(() => {
    if (!run?.adopted) return;
    setView(defaultTab);
    if (run.input?.pageId) {
      const index = note.pages.findIndex(item => item.id === run.input.pageId);
      if (index >= 0) { setPageIndex(index); setView(isWeChat ? 'card' : 'phone'); }
    }
  }, [run?.id, run?.adopted?.revision]);
  useEffect(() => { if (previewRequest) setView('candidate'); }, [previewRequest]);
  useEffect(() => {
    if (!previewCommand) return;
    if (previewCommand.view) {
      if (isWeChat && previewCommand.view === 'article') onOpenProseModal?.('read');
      else if (isWeChat && (previewCommand.view === 'storyboard' || previewCommand.view === 'phone')) setView('card');
      else setView(previewCommand.view);
    }
    if (previewCommand.phoneMode) setPhoneMode(previewCommand.phoneMode);
  }, [previewCommand?.seq]);
  useEffect(() => { if (focusPageIndex !== null && focusPageIndex >= 0 && focusPageIndex < note.pages.length) setPageIndex(focusPageIndex); }, [focusPageIndex]);
  useEffect(() => setPageIndex(0), [note.id]);
  const page = note.pages[pageIndex] || note.pages[0];
  const coverPage = note.pages[0];
  const account = state.accounts.find(a => a.id === note.accountId);
  const configured = imageConfigStatus(state.settings).ready;
  const local = isEditorialDesign(note);
  const native = isNativeDesign(note);
  const launch = (stage, targetPage = page) => start({ stage, noteId: note.id, pageId: targetPage.id, ...(note.accountId ? { accountId: note.accountId } : {}) });
  const hasPendingCandidate = !!(run && !run.adopted && (activeRun(run) || run.status === 'completed' || run.status === 'awaiting-confirm' || imageResultPages(run).length > 0));
  const selectStyle = styleId => {
    const tmpl = local ? EDITORIAL_TEMPLATE : native ? NATIVE_TEMPLATE : 'editorial';
    model.change(note.id, { design: applyVisualStyle(note, styleId, tmpl) });
  };
  const selectWeChatTheme = themeId => {
    const base = note.design || defaultWeChatDesign();
    model.change(note.id, { design: { ...base, wechatTheme: themeId } });
  };
  const activeWcTheme = isWeChat ? resolveWeChatTheme(note.design?.wechatTheme) : null;
  const wcImageUrls = useMemo(() => (isWeChat ? buildWeChatImageUrls(note.pages) : {}), [isWeChat, note.pages]);
  const wechatBodyHtml = useMemo(() => (isWeChat ? renderWeChatArticleHtml(note, {
    themeId: activeWcTheme.id,
    layoutId: note.design?.textLayout,
    account,
    imageUrls: wcImageUrls,
    includeTitleHeader: false,
    includeDigestBox: false,
  }) : ''), [isWeChat, note, activeWcTheme?.id, account, wcImageUrls]);

  if (isWeChat) {
    const authorLine = note.author || account?.signature || account?.name || t('platformWechat');
    const shareDigest = note.digest?.trim() || extractWeChatDigest(note.body || '', note.title || '');
    const inlineFigures = note.pages.slice(1);

    const wcArticleView = h('div', { className: c('wc-article-sim-wrap') },
      h('div', { className: c('preview-heading') },
        h('div', { className: c('wc-theme-dots-bar'), role: 'radiogroup', 'aria-label': t('wechatThemeTitle') },
          ...WECHAT_THEMES.map(theme => h('button', {
            type: 'button', key: theme.id, role: 'radio', 'aria-checked': activeWcTheme.id === theme.id,
            title: t('wcTheme_' + theme.id),
            className: c('wc-theme-dot') + (activeWcTheme.id === theme.id ? ' ' + c('wc-theme-dot-active') : ''),
            onClick: () => selectWeChatTheme(theme.id),
          },
            h('i', { style: { backgroundColor: theme.swatches[1] } }),
            h('span', null, t('wcTheme_' + theme.id)))))),
      h('div', { className: c('phone-frame') + ' ' + c('wc-phone-frame') },
        h('div', { className: c('phone-notch'), 'aria-hidden': true },
          h('span', null, '9:41'),
          h('i', { className: c('phone-island') }),
          h('span', null, '5G 100%')),
        h('div', { className: c('wc-reader-topbar') },
          h(Icon, { kind: 'left', size: 14 }),
          h('span', null, account?.name || t('platformWechat')),
          h('span', null, '···')),
        h('div', { className: c('wc-reader-scroll') },
          h('header', { className: c('wc-reader-header') },
            h('h1', null, note.title || t('untitled')),
            h('div', { className: c('wc-reader-meta') },
              h('span', { className: c('wc-origin-tag') }, '原创'),
              h('strong', null, authorLine),
              h('span', null, new Date(note.updatedAt || Date.now()).toLocaleDateString()))),
          h('div', { className: c('wc-reader-body'), dangerouslySetInnerHTML: { __html: wechatBodyHtml } })),
        h('div', { className: c('wc-reader-foot'), 'aria-hidden': true },
          h('span', { className: c('wc-reader-input') }, '写留言…'),
          h('span', null, h(Icon, { kind: 'heart', size: 13 }), t('wechatReaderLike')),
          h('span', null, h(Icon, { kind: 'arrow', size: 13 }), t('wechatReaderShare')),
          h('span', null, h(Icon, { kind: 'spark', size: 13 }), t('wechatReaderWow'))),
        h('div', { className: c('phone-home-bar'), 'aria-hidden': true })));

    const wcCardView = h('div', { className: c('wc-cards-sim-wrap') },
      h('div', { className: c('preview-heading') },
        h('label', { className: c('tuner-toggle') },
          h('input', { type: 'checkbox', checked: wcSafeZone, onChange: e => setWcSafeZone(e.target.checked) }),
          h('span', null, t('wechatSafeZoneToggle'))),
        h('div', { className: c('actions') },
          h(StylePopoverTrigger, { note, onSelectStyle: selectStyle, onComposeStyle: () => start({ stage: 'compose', noteId: note.id }), busy: !!state.pending.start, t, align: 'right' }))),
      wcSafeZone && h('p', { className: c('muted') + ' ' + c('wc-safe-hint') }, t('wechatSafeZoneHint')),

      h('section', { className: c('wc-sim-section') },
        h('div', { className: c('row') },
          h('small', { className: c('eyebrow') }, t('wechatFeedCardTitle')),
          coverPage && local && h(Button, { small: true, subtle: true, disabled: state.pending.start, onClick: () => launch('compose', coverPage) }, h(Icon, { kind: 'design', size: 12 }), t('editorialCover'))),
        h('article', { className: c('wc-feed-card') },
          h('div', { className: c('wc-feed-head') },
            h('span', { className: c('wc-feed-avatar') }, (account?.name || '公').slice(0, 1)),
            h('strong', null, account?.name || t('platformWechat')),
            h('small', null, '刚刚')),
          h('div', { className: c('wc-feed-cover-box'), role: coverPage ? 'button' : undefined, tabIndex: coverPage ? 0 : undefined, onClick: () => coverPage && (coverPage.assetId ? onZoom(0) : onSelectEditorStep?.('images')), onKeyDown: e => { if (coverPage && e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); if (coverPage.assetId) onZoom(0); else onSelectEditorStep?.('images'); } } },
            coverPage
              ? h(ImagePreview, { page: coverPage, index: 0, total: note.pages.length, note, t, compact: true, local, onZoom })
              : h('div', { className: c('wc-cover-empty') }, t('noPages')),
            wcSafeZone && h('div', { className: c('safezone-guide'), 'aria-hidden': true },
              h('span', null, '1:1'))),
          h('div', { className: c('wc-feed-title') }, note.title || t('untitled')))),

      h('div', { className: c('modal-trigger-card') },
        h('div', { className: c('modal-trigger-copy') },
          h('strong', null, t('wcSceneFeed'), ' · ', t('wcSceneMoments'), ' · ', t('wcSceneChat'))),
        h(Button, { small: true, subtle: true, onClick: () => setWcSceneModalOpen(true) }, h(Icon, { kind: 'orbit', size: 12 }), t('openWc3SceneModalBtn'))),
      wcSceneModalOpen && h(RootModalPortal, {
        open: true,
        onEscape: () => setWcSceneModalOpen(false),
        render: () => h('div', {
          className: c('lightbox') + ' ' + c('prose-modal-backdrop'),
          role: 'dialog', 'aria-modal': true, 'aria-label': t('openWc3SceneModalBtn'),
          onClick: e => { if (e.target === e.currentTarget) setWcSceneModalOpen(false); },
        },
        h('div', { className: c('prose-modal-card') + ' ' + c('slides-modal-card') },
          h('header', { className: c('prose-modal-head') },
            h('div', { className: c('prose-modal-title-group') },
              h(Icon, { kind: 'orbit', size: 15 }),
              h('strong', null, t('openWc3SceneModalBtn'))),
            h(Button, { small: true, subtle: true, 'aria-label': t('proseModalClose'), onClick: () => setWcSceneModalOpen(false) }, h(Icon, { kind: 'close', size: 15 }))),
          h('div', { className: c('detail-modal-body') },
            h('p', { className: c('muted') }, t('wc3SceneModalDesc')),
            h('div', { className: c('wc-3scene-modal-grid') },
              h('div', { className: c('wc-3scene-card') },
                h('small', null, t('wcSceneFeed')),
                h('div', { className: c('wc-3scene-feed') },
                  coverPage && (coverPage.assetId || coverPage.rawAssetId)
                    ? h('img', { src: assetUrl(coverPage.assetId || coverPage.rawAssetId), alt: '' })
                    : coverPage
                      ? h(LivePageMockup, { page: coverPage, index: 0, total: note.pages.length, note, t, micro: true })
                      : h(Icon, { kind: 'images', size: 16 }))),
              h('div', { className: c('wc-3scene-card') },
                h('small', null, t('wcSceneMoments')),
                h('div', { className: c('wc-3scene-moments') },
                  coverPage && (coverPage.assetId || coverPage.rawAssetId)
                    ? h('img', { src: assetUrl(coverPage.assetId || coverPage.rawAssetId), alt: '' })
                    : coverPage
                      ? h(LivePageMockup, { page: coverPage, index: 0, total: note.pages.length, note, t, micro: true })
                      : h(Icon, { kind: 'images', size: 16 }))),
              h('div', { className: c('wc-3scene-card') },
                h('small', null, t('wcSceneChat')),
                h('div', { className: c('wc-3scene-chat') },
                  h('span', null, (note.title || t('untitled')).slice(0, 22)),
                  h('div', { className: c('wc-3scene-chat-thumb') },
                    coverPage && (coverPage.assetId || coverPage.rawAssetId)
                      ? h('img', { src: assetUrl(coverPage.assetId || coverPage.rawAssetId), alt: '' })
                      : coverPage
                        ? h(LivePageMockup, { page: coverPage, index: 0, total: note.pages.length, note, t, micro: true })
                        : h(Icon, { kind: 'images', size: 14 })))))),
          h('footer', { className: c('prose-modal-foot') },
            h('span', null),
            h(Button, { small: true, primary: true, onClick: () => setWcSceneModalOpen(false) }, t('proseModalClose'))))),
      }),

      h('section', { className: c('wc-sim-section') },
        h('small', { className: c('eyebrow') }, t('wechatShareCardTitle')),
        h('article', { className: c('wc-share-card') },
          h('strong', { className: c('wc-share-title') }, note.title || t('untitled')),
          h('div', { className: c('wc-share-row') },
            h('p', { className: c('wc-share-digest') }, shareDigest || t('digestHint')),
            h('div', { className: c('wc-share-thumb') },
              coverPage && (coverPage.assetId || coverPage.rawAssetId)
                ? h('img', { src: assetUrl(coverPage.assetId || coverPage.rawAssetId), alt: '' })
                : coverPage
                  ? h(LivePageMockup, { page: coverPage, index: 0, total: note.pages.length, note, t, micro: true })
                  : h(Icon, { kind: 'images', size: 18 }))),
          h('div', { className: c('wc-share-foot') },
            h('span', null, (account?.name || t('platformWechat'))),
            h('span', null, '微信公众号')))),

      inlineFigures.length > 0 && h('section', { className: c('wc-sim-section') },
        h('div', { className: c('row') },
          h('small', { className: c('eyebrow') }, t('wechatFigsCount', { count: inlineFigures.length })),
          h('span', { className: c('badge') }, inlineFigures.filter(p => p.assetId).length, ' / ', inlineFigures.length)),
        h('div', { className: c('wc-fig-list') },
          ...inlineFigures.map((fig, i) => {
            const idx = i + 1;
            return h('article', { key: fig.id, className: c('wc-fig-card') },
              h('div', { className: c('wc-fig-thumb'), role: 'button', tabIndex: 0, onClick: () => { setPageIndex(idx); onSelectSlide?.(idx); if (fig.assetId || fig.rawAssetId) onZoom(idx); else onSelectEditorStep?.('images'); }, onKeyDown: e => { if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); setPageIndex(idx); onSelectSlide?.(idx); if (fig.assetId || fig.rawAssetId) onZoom(idx); else onSelectEditorStep?.('images'); } } },
                h(ImagePreview, { page: fig, index: idx, total: note.pages.length, note, t, compact: true, local, onZoom })),
              h('div', { className: c('row') },
                h('button', { type: 'button', className: c('storyboard-title-btn'), onClick: () => { setPageIndex(idx); onSelectSlide?.(idx); onSelectEditorStep?.('images'); } },
                  t('wechatFigureRole', { number: idx }), ' · ', fig.heading || ''),
                local && h(Button, { small: true, subtle: true, disabled: state.pending.start, onClick: () => launch('compose', fig) }, h(Icon, { kind: 'design', size: 12 }), t('editorialPage'))));
          }))));

    return h('section', { className: c('preview-rail') },
      h('div', { className: c('preview-switch') },
        ...[['card', 'wechatPreviewCard', 'images'], ['article', 'proseModalTabRead', 'phone'], ['candidate', 'aiCandidate', 'spark']].map(([key, label, icon]) => h('button', { type: 'button', key, 'aria-pressed': view === key, onClick: () => setView(key) },
          h(Icon, { kind: icon, size: 14 }),
          h('span', null, t(label)),
          key === 'candidate' && hasPendingCandidate && h('i', { className: c('activity-dot') + (activeRun(run) ? ' ' + c('pulse-dot') : '') })))),
      view !== 'candidate' && hasPendingCandidate && h('div', { className: c('pending-banner') },
        h('span', null, h(Icon, { kind: 'spark', size: 14 }), t(activeRun(run) ? 'workingHint' : 'pendingRunBanner')),
        h('div', { className: c('actions') },
          !activeRun(run) && isImageRun(run) && imageResultPages(run).length > 0 && !state.drafts[note.id]?.dirty && h(Button, { small: true, primary: true, className: c('confirm-cta'), disabled: !!state.pending['adopt:' + run.id], onClick: () => void model.adopt(run.id) }, h(Icon, { kind: 'check', size: 13 }), t('applyImagesNow', { count: imageResultPages(run).length })),
          h(Button, { small: true, primary: !activeRun(run) && !(isImageRun(run) && imageResultPages(run).length > 0), onClick: () => setView('candidate') }, t('viewPendingRun')))),
      view === 'candidate' ? h(Candidate, { run, state, model, t, onTopic, onNewRun, onFixSuggestion, onFillCopilot, onEditRunInComposer, onNotify }) : view === 'article' ? wcArticleView : wcCardView);
  }

  const storyboardView = h('div', { className: c('storyboard-view') },
    h('div', { className: c('preview-heading') },
      h('div', null, h('h3', null, t('previewStoryboard')), h('p', null, t('previewSubtitle'))),
      h('div', { className: c('actions') },
        h(StylePopoverTrigger, { note, onSelectStyle: selectStyle, onComposeStyle: () => start({ stage: 'compose', noteId: note.id }), busy: !!state.pending.start, t, align: 'right' }),
        h('span', { className: c('badge') }, note.pages.filter(p => isFinishedPage(note, p)).length, ' / ', note.pages.length))),
    !note.pages.length
      ? h(Empty, { title: t('noPages'), detail: t('noPagesBody'), icon: 'grid' }, onSelectEditorStep && h(Button, { small: true, onClick: () => onSelectEditorStep('images') }, t('images')))
      : h('div', { className: c('storyboard-grid') }, ...note.pages.map((item, idx) => h('article', { key: item.id, className: c('storyboard-card') + (idx === pageIndex ? ' ' + c('storyboard-selected') : '') },
          h('div', { className: c('storyboard-thumb'), role: 'button', tabIndex: 0, onClick: () => { setPageIndex(idx); onSelectSlide?.(idx); if (item.assetId || item.rawAssetId) onZoom(idx); else setView('phone'); }, onKeyDown: e => { if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); setPageIndex(idx); onSelectSlide?.(idx); if (item.assetId || item.rawAssetId) onZoom(idx); else setView('phone'); } } },
            h(ImagePreview, { page: item, index: idx, total: note.pages.length, note, t, compact: true, local, onZoom })),
          h('div', { className: c('storyboard-meta') },
            h('div', { className: c('row') },
              h('button', {
                type: 'button', className: c('storyboard-title-btn'),
                onClick: () => { setPageIndex(idx); onSelectSlide?.(idx); onSelectEditorStep?.('images'); },
              }, String(idx + 1).padStart(2, '0'), ' · ', item.heading || t('page', { number: idx + 1 })),
              h('div', { className: c('actions') },
                (item.assetId || item.rawAssetId) && h('a', { className: c('icon-btn'), href: assetUrl(item.assetId || item.rawAssetId), download: `slide-${idx + 1}.png`, title: t('downloadSlidePng'), 'aria-label': t('downloadSlidePng') }, h(Icon, { kind: 'download', size: 12 })),
                h('button', { type: 'button', className: c('icon-btn'), title: t('images'), 'aria-label': t('images'), onClick: () => { setPageIndex(idx); onSelectSlide?.(idx); onSelectEditorStep?.('images'); } }, h(Icon, { kind: 'images', size: 12 })),
                h('button', { type: 'button', className: c('icon-btn'), title: t('previewPhone'), 'aria-label': t('previewPhone'), onClick: () => { setPageIndex(idx); onSelectSlide?.(idx); setView('phone'); } }, h(Icon, { kind: 'phone', size: 13 })))),
            h('div', { className: c('storyboard-actions') },
              (local || item.rawAssetId) && h(Button, { small: true, subtle: true, title: t(local ? 'editorialPage' : native ? 'nativeRestorePage' : 'recomposePage'), disabled: state.pending.start, onClick: () => launch('compose', item) }, h(Icon, { kind: 'design', size: 12 }), t(local ? 'editorialPage' : native ? 'nativeRestoreShort' : 'recomposePage')),
              !local && h(Button, { small: true, subtle: true, disabled: state.pending.start, onClick: () => configured ? launch('images', item) : onSettings?.('image') }, h(Icon, { kind: 'images', size: 12 }), t(!configured ? 'goSettings' : item.rawAssetId ? 'regenerate' : 'generateThisPage'))))))));

  const phoneView = h('div', { className: c('live-preview') },
    h('div', { className: c('preview-heading') },
      h('div', null, h('h3', null, t('phonePostPreview')), h('p', null, t(phoneMode === 'feed' ? 'feedPreviewHint' : 'previewSubtitle'))),
      h('div', { className: c('actions') },
        h(StylePopoverTrigger, { note, onSelectStyle: selectStyle, t, align: 'right' }),
        h('div', { className: c('segmented-mini') },
          h('button', { type: 'button', 'aria-pressed': phoneMode === 'detail', onClick: () => setPhoneMode('detail') }, t('phoneDetailMode')),
          h('button', { type: 'button', 'aria-pressed': phoneMode === 'feed', onClick: () => setPhoneMode('feed') }, t('phoneFeedMode'))))),
    !page ? h(Empty, { title: t('noPages'), detail: t('noPagesBody'), icon: 'images' })
      : phoneMode === 'feed'
        ? h('div', { className: c('feed-sim') },
            h('div', { className: c('feed-col') },
              h('article', { className: c('feed-card') + ' ' + c('feed-card-mine'), role: 'button', tabIndex: 0, onClick: () => setPhoneMode('detail'), onKeyDown: e => { if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); setPhoneMode('detail'); } } },
                h('div', { className: c('feed-cover') },
                  h(ImagePreview, { page: coverPage, index: 0, total: note.pages.length, note, t, compact: true, local, onZoom }),
                  note.pages.length > 1 && h('span', { className: c('feed-multi-badge') }, '1/', note.pages.length)),
                h('div', { className: c('feed-body') },
                  h('strong', null, note.title || coverPage?.heading || t('untitled')),
                  h('div', { className: c('feed-foot') },
                    h('span', { className: c('feed-author') }, h('i', null, (account?.name || '我').slice(0, 1)), account?.name || t('feedAuthorFallback')),
                    h('span', { className: c('feed-likes') }, h(Icon, { kind: 'heart', size: 11 }), '128')))),
              h('div', { className: c('feed-ghost'), 'aria-hidden': true }, h('div', { className: c('ghost-img') }), h('i'), h('i'))),
            h('div', { className: c('feed-col') },
              h('div', { className: c('feed-ghost') + ' ' + c('ghost-short'), 'aria-hidden': true }, h('div', { className: c('ghost-img') }), h('i'), h('i')),
              h('div', { className: c('feed-ghost'), 'aria-hidden': true }, h('div', { className: c('ghost-img') }), h('i'), h('i'))))
        : h(React.Fragment, null,
            h('div', { className: c('phone-frame') },
              h('div', { className: c('phone-notch'), 'aria-hidden': true },
                h('span', null, '9:41'),
                h('i', { className: c('phone-island') }),
                h('span', null, '5G 100%')),
              h('div', { className: c('phone-topbar') },
                h('span', { className: c('feed-author') }, h('i', null, (account?.name || '我').slice(0, 1)), account?.name || t('feedAuthorFallback')),
                h('span', { className: c('badge') }, String(pageIndex + 1).padStart(2, '0'), ' / ', String(note.pages.length).padStart(2, '0'))),
              h('div', { className: c('phone-media') },
                h(ImagePreview, { page, index: pageIndex, total: note.pages.length, note, t, local, onZoom }),
                note.pages.length > 1 && h(React.Fragment, null,
                  h('button', { type: 'button', className: c('carousel-arrow') + ' ' + c('arrow-left'), disabled: pageIndex <= 0, 'aria-label': t('prevPage'), onClick: () => { const next = Math.max(0, pageIndex - 1); setPageIndex(next); onSelectSlide?.(next); } }, h(Icon, { kind: 'left', size: 15 })),
                  h('button', { type: 'button', className: c('carousel-arrow') + ' ' + c('arrow-right'), disabled: pageIndex >= note.pages.length - 1, 'aria-label': t('nextPage'), onClick: () => { const next = Math.min(note.pages.length - 1, pageIndex + 1); setPageIndex(next); onSelectSlide?.(next); } }, h(Icon, { kind: 'right', size: 15 })))),
              note.pages.length > 1 && h('div', { className: c('carousel-dots') }, ...note.pages.map((item, idx) => h('button', { type: 'button', key: item.id, 'aria-pressed': idx === pageIndex, 'aria-label': t('page', { number: idx + 1 }), onClick: () => { setPageIndex(idx); onSelectSlide?.(idx); } }))),
              h('div', { className: c('phone-post-body') },
                h('h4', null, note.title || page.heading || t('untitled')),
                note.body && h('p', { role: onOpenProseModal ? 'button' : undefined, tabIndex: onOpenProseModal ? 0 : undefined, onClick: () => onOpenProseModal?.('read'), onKeyDown: e => { if (onOpenProseModal && e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); onOpenProseModal('read'); } }, style: { cursor: onOpenProseModal ? 'pointer' : undefined } }, stripProseLead(note.body, 110)),
                note.topics?.length > 0 && h('div', { className: c('phone-tags') }, ...note.topics.slice(0, 6).map(tag => h('span', { key: tag }, '#' + tag)))),
              h('div', { className: c('phone-bar'), 'aria-hidden': true },
                h('span', null, h(Icon, { kind: 'heart', size: 14 }), t('phoneLike')),
                h('span', null, h(Icon, { kind: 'bookmark', size: 14 }), t('phoneCollect')),
                h('span', null, h(Icon, { kind: 'comment', size: 14 }), t('phoneComment'))),
              h('div', { className: c('phone-home-bar'), 'aria-hidden': true })),
            h('div', { className: c('page-filmstrip'), 'aria-label': t('previewPage') }, ...note.pages.map((item, index) => h('button', { type: 'button', key: item.id, 'aria-pressed': index === pageIndex, title: item.heading || t('page', { number: index + 1 }), onClick: () => { setPageIndex(index); onSelectSlide?.(index); } }, (item.assetId || item.rawAssetId) ? h('img', { src: assetUrl(item.assetId || item.rawAssetId), alt: '', loading: 'lazy' }) : h(Icon, { kind: 'images', size: 15 }), h('span', null, String(index + 1).padStart(2, '0'))))),
            h('div', { className: c('preview-actions') },
              !local && h(Button, { small: true, disabled: state.pending.start, onClick: () => configured ? launch('images') : onSettings?.('image') }, h(Icon, { kind: page.rawAssetId ? 'refresh' : 'images', size: 14 }), t(!configured ? 'goSettings' : page.rawAssetId ? 'regenerate' : 'generateThisPage')),
              (local || page.rawAssetId) && h(Button, { small: true, primary: local, disabled: state.pending.start, onClick: () => launch('compose') }, h(Icon, { kind: 'design', size: 14 }), t(local ? 'editorialPage' : native ? 'nativeRestorePage' : 'recomposePage')))));

  return h('section', { className: c('preview-rail') },
    h('div', { className: c('preview-switch') },
      ...[['storyboard', 'previewStoryboard', 'grid'], ['phone', 'previewPhone', 'phone'], ['candidate', 'aiCandidate', 'spark']].map(([key, label, icon]) => h('button', { type: 'button', key, 'aria-pressed': view === key, onClick: () => setView(key) },
        h(Icon, { kind: icon, size: 14 }),
        h('span', null, t(label)),
        key === 'candidate' && hasPendingCandidate && h('i', { className: c('activity-dot') + (activeRun(run) ? ' ' + c('pulse-dot') : '') })))),
    view !== 'candidate' && hasPendingCandidate && h('div', { className: c('pending-banner') },
      h('span', null, h(Icon, { kind: 'spark', size: 14 }), t(activeRun(run) ? 'workingHint' : 'pendingRunBanner')),
      h('div', { className: c('actions') },
        !activeRun(run) && isImageRun(run) && imageResultPages(run).length > 0 && !state.drafts[note.id]?.dirty && h(Button, { small: true, primary: true, disabled: !!state.pending['adopt:' + run.id], onClick: () => void model.adopt(run.id) }, h(Icon, { kind: 'check', size: 13 }), t('applyImagesNow', { count: imageResultPages(run).length })),
        h(Button, { small: true, primary: !activeRun(run) && !(isImageRun(run) && imageResultPages(run).length > 0), onClick: () => setView('candidate') }, t('viewPendingRun')))),
    view === 'storyboard' ? storyboardView : view === 'phone' ? phoneView : h(Candidate, { run, state, model, t, onTopic, onNewRun, onFixSuggestion, onFillCopilot, onEditRunInComposer, onNotify }));
}

function WeChatArticleBreakdown({ state, model, t, targetLength = 'wc2500', onFillComposer, onGenerateFromRefs, onFillCopilot, onNotify, pendingRefUrl = null, compact = false }) {
  const [refs, setRefs] = useState(() => readLocalVault(WECHAT_REFS_KEY, []));
  const [selectedRefIds, setSelectedRefIds] = useState([]);
  const [pasteTitle, setPasteTitle] = useState('');
  const [pasteAuthor, setPasteAuthor] = useState('');
  const [pasteUrl, setPasteUrl] = useState('');
  const [pasteBody, setPasteBody] = useState('');
  const [urlInput, setUrlInput] = useState('');
  const [fetchError, setFetchError] = useState(null);
  const [angle, setAngle] = useState('breakdown');
  const [customNote, setCustomNote] = useState('');
  const fetching = !!state.pending['reference:fetch'];

  const persistRefs = next => {
    const trimmed = next.slice(0, 10);
    setRefs(trimmed);
    setSelectedRefIds(prev => prev.filter(id => trimmed.some(x => x.id === id)));
    writeLocalVault(WECHAT_REFS_KEY, trimmed);
  };
  const toggleSelectRef = id => {
    setSelectedRefIds(prev => {
      const next = prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id].slice(-4);
      if (next.length >= 2) setAngle('synthesis');
      return next;
    });
  };

  const handleFetchUrl = async (overrideUrl) => {
    const targetUrl = String(overrideUrl ?? urlInput).trim();
    if (!targetUrl || fetching) return;
    setFetchError(null);
    const res = await model.fetchReference(targetUrl);
    if (!res) return;
    if (res.error) {
      setFetchError(res.error);
      setPasteUrl(targetUrl);
      return;
    }
    const r = res.reference;
    setPasteTitle(r.title || '');
    setPasteAuthor(r.author || r.siteName || '');
    setPasteUrl(r.url || targetUrl);
    setPasteBody(r.content || '');
    const item = { id: 'ref-' + Date.now().toString(36), ...r };
    persistRefs([item, ...refs.filter(x => x.url !== item.url || !item.url)]);
    setUrlInput('');
    onNotify?.(t('toastRefFetched', { title: item.title, count: item.charCount || textCount(item.content) }));
  };

  useEffect(() => {
    if (!pendingRefUrl?.url) return;
    setUrlInput(pendingRefUrl.url);
    void handleFetchUrl(pendingRefUrl.url);
  }, [pendingRefUrl?.seq]);

  const analysis = analyzeWeChatReferenceArticle(pasteBody, { title: pasteTitle, author: pasteAuthor, url: pasteUrl });
  const hasContent = analysis.charCount >= 20;
  const selectedPoolRefs = refs.filter(r => selectedRefIds.includes(r.id));
  const hasPayloadTarget = hasContent || selectedPoolRefs.length > 0;

  const saveCurrentToPool = () => {
    if (!hasContent) return;
    const item = {
      id: 'ref-' + Date.now().toString(36),
      url: pasteUrl.trim(),
      title: analysis.detectedTitle || '未命名原文',
      author: pasteAuthor.trim(),
      siteName: pasteAuthor.trim() || '粘贴原文',
      excerpt: analysis.hook.slice(0, 160),
      headings: analysis.outline,
      content: pasteBody.trim().slice(0, 14000),
      charCount: analysis.charCount,
      fetchedAt: new Date().toISOString(),
    };
    persistRefs([item, ...refs.filter(x => x.title !== item.title)]);
    onNotify?.(t('toastRefAdded', { title: item.title }));
  };

  const loadFromPool = item => {
    setPasteTitle(item.title || '');
    setPasteAuthor(item.author || item.siteName || '');
    setPasteUrl(item.url || '');
    setPasteBody(item.content || '');
  };

  const collectTargetRefs = () => {
    if (selectedPoolRefs.length > 0) {
      const list = selectedPoolRefs.map(r => ({
        title: r.title || '参考原文',
        author: r.author || r.siteName || '',
        url: r.url || '',
        headings: r.headings || [],
        content: r.content || r.excerpt || '',
      }));
      if (hasContent && !selectedPoolRefs.some(r => r.title === analysis.detectedTitle)) {
        list.unshift({
          title: analysis.detectedTitle || '参考原文',
          author: pasteAuthor.trim(),
          url: pasteUrl.trim(),
          headings: analysis.outline,
          content: (analysis.breakdownSummary + '\n\n【原文节选】\n' + pasteBody.trim()).slice(0, 14000),
        });
      }
      return list.slice(0, 4);
    }
    if (!hasContent) return [];
    return [{
      title: analysis.detectedTitle || '参考原文',
      author: pasteAuthor.trim(),
      url: pasteUrl.trim(),
      headings: analysis.outline,
      content: (analysis.breakdownSummary + '\n\n【原文节选】\n' + pasteBody.trim()).slice(0, 14000),
    }];
  };

  const buildPayload = () => {
    const targetRefs = collectTargetRefs();
    if (!targetRefs.length) { onNotify?.(t('toastRefNeedSelect'), 'error'); return null; }
    return {
      built: buildWeChatFromReferencesBrief(targetRefs, { angle, targetLength, customNote }),
      count: targetRefs.length,
    };
  };

  return h('div', { className: c('wc-breakdown-wrap') + (compact ? ' ' + c('wc-breakdown-compact') : '') },
    h('div', { className: c('wc-breakdown-url-mini') },
      h('input', {
        type: 'url', value: urlInput, maxLength: 2048, spellCheck: false,
        placeholder: t('breakdownUrlMiniPlaceholder'),
        onChange: e => setUrlInput(e.target.value),
        onKeyDown: e => { if (e.key === 'Enter' && urlInput.trim() && !fetching) { e.preventDefault(); void handleFetchUrl(); } },
      }),
      h(Button, { small: true, subtle: true, disabled: !urlInput.trim() || fetching, onClick: () => void handleFetchUrl() },
        h(Icon, { kind: fetching ? 'refresh' : 'orbit', size: 12 }),
        t(fetching ? 'refFetchingBtn' : 'refFetchBtn'))),

    fetchError && h('div', { className: c('notice') + ' ' + c('wc-ref-alert'), role: 'alert' },
      h('p', null, fetchError.message),
      h(Button, { small: true, subtle: true, onClick: () => setFetchError(null) }, t('dismiss'))),

    refs.length > 0 && h('div', { className: c('wc-ref-chips-bar') },
      ...refs.slice(0, 8).map(item => {
        const checked = selectedRefIds.includes(item.id);
        return h('span', { key: item.id, className: c('wc-ref-chip') + (checked ? ' ' + c('wc-ref-chip-selected') : '') },
          h('input', { type: 'checkbox', checked, onChange: () => toggleSelectRef(item.id), 'aria-label': item.title }),
          h('button', { type: 'button', onClick: () => loadFromPool(item) }, item.title.slice(0, 22), ' · ', item.charCount || textCount(item.content), '字'),
          h('button', { type: 'button', className: c('wc-ref-chip-del'), 'aria-label': t('refRemoveBtn'), onClick: () => persistRefs(refs.filter(x => x.id !== item.id)) }, '×'));
      }),
      selectedPoolRefs.length >= 2 && h('span', { className: c('badge') + ' ' + c('status-completed') }, t('breakdownMultiSelected', { count: selectedPoolRefs.length }))),

    h('div', { className: c('wc-breakdown-grid') },
      h('div', { className: c('wc-breakdown-input-col') },
        h('div', { className: c('wc-breakdown-meta-row') },
          h('input', { value: pasteTitle, maxLength: 160, placeholder: t('refManualTitlePlaceholder'), onChange: e => setPasteTitle(e.target.value) }),
          h('input', { value: pasteAuthor, maxLength: 80, placeholder: t('refManualAuthorPlaceholder'), onChange: e => setPasteAuthor(e.target.value) })),
        h('textarea', {
          rows: compact ? 5 : 6, maxLength: 16000, value: pasteBody,
          placeholder: t('breakdownPastePlaceholder'),
          onChange: e => setPasteBody(e.target.value),
        })),

      h('aside', { className: c('wc-breakdown-result-col') },
        h('div', { className: c('row') },
          h('strong', null, h(Icon, { kind: 'layers', size: 13 }), ' ', t('breakdownLiveTitle')),
          hasContent && h('small', { className: c('muted') }, t('breakdownStats', { chars: analysis.charCount, paras: analysis.paragraphCount, mins: analysis.estReadMinutes }))),
        !hasContent
          ? h('p', { className: c('muted') + ' ' + c('wc-breakdown-empty') }, t('breakdownEmptyHint'))
          : h('div', { className: c('wc-breakdown-cards') },
              analysis.hook && h('div', { className: c('wc-bd-item') },
                h('small', null, t('breakdownHookLabel')),
                h('p', null, analysis.hook)),
              analysis.outline.length > 0 && h('div', { className: c('wc-bd-item') },
                h('small', null, t('breakdownOutlineLabel'), ' (', analysis.outline.length, ')'),
                h('ol', { className: c('wc-bd-list') }, ...analysis.outline.slice(0, 5).map((item, idx) => h('li', { key: idx }, item)))),
              analysis.quotes.length > 0 && h('div', { className: c('wc-bd-item') },
                h('small', null, t('breakdownQuotesLabel')),
                h('ul', { className: c('wc-bd-list') }, ...analysis.quotes.slice(0, 3).map((q, idx) => h('li', { key: idx }, q)))),
              analysis.evidencePoints.length > 0 && h('div', { className: c('wc-bd-item') },
                h('small', null, t('breakdownEvidenceLabel')),
                h('ul', { className: c('wc-bd-list') }, ...analysis.evidencePoints.slice(0, 3).map((e, idx) => h('li', { key: idx }, e))))))),

    h('div', { className: c('wc-ref-controls') },
      h('div', { className: c('wc-ref-angles') },
        h('small', null, t('refAngleLabel')),
        h('div', { className: c('chip-row') },
          ...WECHAT_REFERENCE_ANGLES.map(a => h('button', {
            type: 'button', key: a.id,
            className: c('quick-chip') + (angle === a.id ? ' ' + c('chip-active') : ''),
            onClick: () => setAngle(a.id),
          }, t(a.labelKey))))),
      h('div', { className: c('wc-hub-action-row') },
        h('input', { value: customNote, maxLength: 600, placeholder: t('refNotePlaceholder'), onChange: e => setCustomNote(e.target.value) }),
        h('div', { className: c('actions') },
          hasContent && h(Button, { small: true, subtle: true, onClick: saveCurrentToPool }, h(Icon, { kind: 'bookmark', size: 12 }), t('breakdownSaveToPoolBtn')),
          onFillCopilot && h(Button, {
            small: true, subtle: true, disabled: !hasPayloadTarget,
            onClick: () => {
              const targetRefs = collectTargetRefs();
              const prompt = buildAiDeepBreakdownPrompt(targetRefs);
              if (prompt) { onFillCopilot(prompt); onNotify?.(t('toastAiBreakdownSent')); }
            },
          }, h(Icon, { kind: 'wand', size: 12 }), t('breakdownAiDeepBtn')),
          onFillComposer && h(Button, {
            small: true, disabled: !hasPayloadTarget,
            onClick: () => { const payload = buildPayload(); if (payload) onFillComposer(payload.built, payload.count); },
          }, h(Icon, { kind: 'arrow', size: 13 }), t('breakdownFillNowBtn')),
          onGenerateFromRefs && h(Button, {
            primary: true, small: true, disabled: !hasPayloadTarget || !!state.pending.start || !!state.pending.create,
            onClick: () => { const payload = buildPayload(); if (payload) onGenerateFromRefs(payload.built); },
          }, h(Icon, { kind: 'spark', size: 13 }), t('breakdownRewriteNowBtn'))))));
}

function WeChatIntelligenceHub({ state, model, t, targetLength = 'wc2500', activeAccount = null, initialTab = 'hotspots', startExpanded = false, onFillComposer, onGenerateFromRefs, onFillCopilot, onNotify, pendingRefUrl = null, pendingHotspotTrigger = null }) {
  const [activeTab, setActiveTab] = useState(initialTab);
  const [collapsed, setCollapsed] = useState(!startExpanded);
  const [sourceFilter, setSourceFilter] = useState('all');
  const [onlyRelevant, setOnlyRelevant] = useState(false);
  const [starredTopics, setStarredTopics] = useState(() => readLocalVault(WECHAT_HOTSPOT_STARS_KEY, []));
  const [keyword, setKeyword] = useState('');
  const [selectedTopicIds, setSelectedTopicIds] = useState([]);
  const [hotAngle, setHotAngle] = useState('deep_dive');
  const [hotNote, setHotNote] = useState('');
  const [hotError, setHotError] = useState(null);
  const [customFeedOpen, setCustomFeedOpen] = useState(false);
  const [customFeedUrl, setCustomFeedUrl] = useState('');
  const autoFetchedRef = useRef(false);
  const fetchingHot = !!state.pending['hotspots:fetch'];
  const enrichingHot = !!state.pending['hotspots:context'];
  const hotspots = state.hotspots;

  const loadHotspots = async (force = false, overrideFeedUrl = null) => {
    setHotError(null);
    const feedUrl = String(overrideFeedUrl ?? customFeedUrl).trim();
    const res = await model.fetchHotspots({ force, ...(feedUrl ? { customFeedUrl: feedUrl } : {}) });
    if (!res) return;
    if (res.error) { setHotError(res.error); return; }
    if (force && res.hotspots?.items?.length) {
      onNotify?.(t('toastHotspotsLoaded', { count: res.hotspots.items.length }));
    }
  };

  const toggleStar = (item, e) => {
    e?.stopPropagation?.();
    const exists = starredTopics.some(s => s.id === item.id || s.title === item.title);
    const next = exists
      ? starredTopics.filter(s => s.id !== item.id && s.title !== item.title)
      : [{ ...item, starredAt: new Date().toISOString() }, ...starredTopics].slice(0, 40);
    setStarredTopics(next);
    writeLocalVault(WECHAT_HOTSPOT_STARS_KEY, next);
    onNotify?.(t(exists ? 'toastHotspotUnstarred' : 'toastHotspotStarred'));
  };

  useEffect(() => {
    if (autoFetchedRef.current) return;
    if (state.settings?.capabilities?.wechat && !hotspots && !fetchingHot) {
      autoFetchedRef.current = true;
      void loadHotspots(false);
    }
  }, [state.settings?.capabilities?.wechat]);

  useEffect(() => {
    if (!pendingRefUrl?.url) return;
    setActiveTab('breakdown');
    setCollapsed(false);
  }, [pendingRefUrl?.seq]);

  useEffect(() => {
    if (!pendingHotspotTrigger?.seq) return;
    setActiveTab('hotspots');
    setCollapsed(false);
    if (pendingHotspotTrigger.query) setKeyword(pendingHotspotTrigger.query);
    void loadHotspots(true);
  }, [pendingHotspotTrigger?.seq]);

  const allItems = hotspots?.items || [];
  const sourceCounts = {};
  for (const it of allItems) sourceCounts[it.source] = (sourceCounts[it.source] || 0) + 1;
  const q = keyword.trim().toLowerCase();
  const basePool = sourceFilter === 'starred' ? starredTopics : allItems;
  const scoredItems = basePool.map(it => {
    const rel = activeAccount ? scoreHotspotForAccount(it, activeAccount) : { score: 0, matched: [] };
    return { item: it, rel };
  });
  const visibleItems = scoredItems
    .filter(({ item: it, rel }) => {
      if (sourceFilter !== 'all' && sourceFilter !== 'starred' && it.source !== sourceFilter) return false;
      if (onlyRelevant && activeAccount && rel.score <= 0) return false;
      if (q && !(it.title.toLowerCase().includes(q) || (it.summary || '').toLowerCase().includes(q) || (it.sourceLabel || '').toLowerCase().includes(q))) return false;
      return true;
    })
    .sort((a, b) => (b.rel.score - a.rel.score) || ((a.item.rank || 99) - (b.item.rank || 99)));
  const combinedPool = [...allItems, ...starredTopics.filter(s => !allItems.some(a => a.id === s.id))];
  const selectedTopics = combinedPool.filter(it => selectedTopicIds.includes(it.id));
  const toggleTopic = id => setSelectedTopicIds(prev => prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id].slice(-3));

  const buildHotspotPayload = async () => {
    if (!selectedTopics.length) { onNotify?.(t('toastHotspotNeedSelect'), 'error'); return null; }
    let contextSnippets = [];
    try {
      const ctx = await model.fetchHotspotContext(selectedTopics);
      contextSnippets = Array.isArray(ctx?.snippets) ? ctx.snippets : [];
      if (contextSnippets.length > 0) {
        onNotify?.(t('toastHotspotContextLoaded', { count: contextSnippets.length }));
      }
    } catch {}
    return buildWeChatFromHotspotsBrief(selectedTopics, { angle: hotAngle, targetLength, customNote: hotNote, contextSnippets });
  };

  const activeSourceMeta = sourceFilter !== 'all' && sourceFilter !== 'starred' ? (hotspots?.sources || []).find(s => s.id === sourceFilter) : null;

  return h('section', { className: c('wc-intel-hub') + (collapsed ? ' ' + c('wc-intel-hub-collapsed') : ''), 'aria-label': t('hotspotTitle') },
    h('header', { className: c('wc-intel-head') },
      h('div', { className: c('wc-intel-tabs'), role: 'tablist' },
        h('button', {
          type: 'button', role: 'tab', 'aria-selected': activeTab === 'hotspots', 'aria-pressed': activeTab === 'hotspots',
          onClick: () => { setActiveTab('hotspots'); setCollapsed(false); },
        },
          h(Icon, { kind: 'orbit', size: 13 }),
          h('span', null, t('wcHubTabHotspots')),
          allItems.length > 0 && h('small', { className: c('tab-meta') }, allItems.length)),
        h('button', {
          type: 'button', role: 'tab', 'aria-selected': activeTab === 'breakdown', 'aria-pressed': activeTab === 'breakdown',
          onClick: () => { setActiveTab('breakdown'); setCollapsed(false); },
        },
          h(Icon, { kind: 'layers', size: 13 }),
          h('span', null, t('wcHubTabBreakdown')))),
      h('div', { className: c('actions') },
        collapsed && h('small', { className: c('muted') + ' ' + c('wc-hub-collapsed-hint') }, t('wcHubCollapsedHint')),
        activeTab === 'hotspots' && !collapsed && hotspots?.fetchedAt && h('small', { className: c('muted') }, t('hotspotUpdatedAt', { time: new Date(hotspots.fetchedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) })),
        activeTab === 'hotspots' && !collapsed && h(Button, { small: true, primary: !allItems.length, disabled: fetchingHot, onClick: () => void loadHotspots(true) },
          h(Icon, { kind: 'refresh', size: 12 }),
          t(fetchingHot ? 'hotspotRefreshingBtn' : 'hotspotRefreshBtn')),
        h(Button, { small: true, subtle: true, onClick: () => setCollapsed(v => !v) },
          t(collapsed ? 'wcHubExpand' : 'wcHubCollapse'), collapsed ? ' ▾' : ' ▴'))),

    !collapsed && (activeTab === 'hotspots'
      ? h('div', { className: c('wc-hotspots-body') },
          h('div', { className: c('wc-hotspots-toolbar') },
            h('div', { className: c('chip-row') },
              ...WECHAT_HOTSPOT_SOURCES.map(src => {
                const count = src.id === 'all' ? allItems.length : (sourceCounts[src.id] || 0);
                const statusInfo = (hotspots?.sources || []).find(s => s.id === src.id);
                return h('button', {
                  type: 'button', key: src.id,
                  className: c('quick-chip') + (sourceFilter === src.id ? ' ' + c('chip-active') : ''),
                  title: statusInfo?.message || statusInfo?.note || '',
                  onClick: () => setSourceFilter(src.id),
                }, t(src.labelKey), count > 0 ? ` ${count}` : '');
              }),
              h('button', {
                type: 'button',
                className: c('quick-chip') + (sourceFilter === 'starred' ? ' ' + c('chip-active') : ''),
                onClick: () => setSourceFilter('starred'),
              }, t('hotStarredTab'), starredTopics.length > 0 ? ` ${starredTopics.length}` : ''),
              sourceCounts.custom > 0 && h('button', {
                type: 'button',
                className: c('quick-chip') + (sourceFilter === 'custom' ? ' ' + c('chip-active') : ''),
                onClick: () => setSourceFilter('custom'),
              }, '自定义 ', sourceCounts.custom)),
            h('div', { className: c('wc-hotspots-search') },
              activeAccount && h('button', {
                type: 'button',
                className: c('quick-chip') + (onlyRelevant ? ' ' + c('chip-active') : ''),
                'aria-pressed': onlyRelevant,
                onClick: () => setOnlyRelevant(v => !v),
              }, h(Icon, { kind: 'spark', size: 11 }), t('hotOnlyRelevant')),
              h('input', { value: keyword, maxLength: 60, placeholder: t('hotspotSearchPlaceholder'), onChange: e => setKeyword(e.target.value) }),
              h(Button, { small: true, subtle: !customFeedOpen, className: customFeedOpen ? c('chip-active') : '', onClick: () => setCustomFeedOpen(v => !v) }, t('hotspotCustomFeedToggle')))),

          customFeedOpen && h('div', { className: c('wc-custom-feed-box') },
            h('div', { className: c('wc-preset-row') },
              h('small', { className: c('muted') }, t('hotPresetsLabel')),
              ...WECHAT_HOTSPOT_PRESET_FEEDS.map(preset => h('button', {
                type: 'button', key: preset.id,
                className: c('quick-chip') + (customFeedUrl === preset.url ? ' ' + c('chip-active') : ''),
                onClick: () => { setCustomFeedUrl(preset.url); setSourceFilter('custom'); void loadHotspots(true, preset.url); },
              }, t(preset.labelKey)))),
            h('div', { className: c('wc-breakdown-url-mini') },
              h('input', {
                type: 'url', value: customFeedUrl, maxLength: 2048, spellCheck: false,
                placeholder: t('hotspotCustomFeedPlaceholder'),
                onChange: e => setCustomFeedUrl(e.target.value),
              }),
              h(Button, { small: true, disabled: !customFeedUrl.trim() || fetchingHot, onClick: () => void loadHotspots(true) }, t('hotspotRefreshBtn')))),

          hotError && h('div', { className: c('notice') + ' ' + c('wc-ref-alert'), role: 'alert' },
            h('p', null, hotError.message),
            h(Button, { small: true, subtle: true, onClick: () => setHotError(null) }, t('dismiss'))),

          activeSourceMeta && activeSourceMeta.status !== 'ok' && activeSourceMeta.message && h('div', { className: c('notice') + ' ' + c('wc-ref-alert') },
            h('p', null, `${activeSourceMeta.label}：${activeSourceMeta.message}`)),

          sourceFilter === 'starred' && starredTopics.length === 0
            ? h('p', { className: c('muted') + ' ' + c('wc-breakdown-empty') }, t('hotStarredEmpty'))
            : allItems.length === 0 && !fetchingHot && sourceFilter !== 'starred'
              ? h('div', { className: c('wc-hotspots-empty') },
                  h('p', { className: c('muted') }, t('hotspotEmpty')),
                  h(Button, { primary: true, small: true, onClick: () => void loadHotspots(true) }, h(Icon, { kind: 'refresh', size: 13 }), t('hotspotRefreshBtn')))
              : visibleItems.length === 0 && !fetchingHot
                ? h('p', { className: c('muted') + ' ' + c('wc-breakdown-empty') }, t('hotspotNoMatch'))
                : h('div', { className: c('wc-hotspots-grid') },
                    ...visibleItems.slice(0, 30).map(({ item, rel }) => {
                      const checked = selectedTopicIds.includes(item.id);
                      const starred = starredTopics.some(s => s.id === item.id || s.title === item.title);
                      return h('article', {
                        key: item.id,
                        className: c('wc-hotspot-item') + (checked ? ' ' + c('wc-hotspot-active') : ''),
                        onClick: () => toggleTopic(item.id),
                      },
                        h('input', { type: 'checkbox', checked, onChange: () => toggleTopic(item.id), onClick: e => e.stopPropagation(), 'aria-label': item.title }),
                        h('span', { className: c('wc-hotspot-rank') + (item.rank <= 3 ? ' ' + c('wc-hotspot-rank-top') : '') }, String(item.rank || 1).padStart(2, '0')),
                        h('div', { className: c('wc-hotspot-copy') },
                          h('div', { className: c('wc-hotspot-title-row') },
                            h('strong', null, item.title),
                            rel.score > 0 && h('span', { className: c('wc-hotspot-match'), title: rel.matched.join(' · ') }, t('hotRelevantTag')),
                            item.tag && h('span', { className: c('wc-hotspot-tag') }, item.tag)),
                          h('div', { className: c('wc-hotspot-meta') },
                            h('span', { className: c('badge') }, item.sourceLabel || item.source),
                            item.heat && h('small', null, item.heat),
                            item.summary && h('small', { className: c('wc-hotspot-sum') }, item.summary))),
                        h('button', {
                          type: 'button',
                          className: c('icon-btn') + ' ' + c('wc-hotspot-star') + (starred ? ' ' + c('wc-hotspot-starred') : ''),
                          'aria-pressed': starred,
                          'aria-label': t('hotStarredTab'),
                          title: t('hotStarredTab'),
                          onClick: e => toggleStar(item, e),
                        }, starred ? '★' : '☆'),
                        safeHref(item.url) && h('a', {
                          href: safeHref(item.url), target: '_blank', rel: 'noopener noreferrer',
                          className: c('icon-btn'), 'aria-label': item.title || item.url, title: item.url, onClick: e => e.stopPropagation(),
                        }, '↗'));
                    })),

          selectedTopics.length > 0 && h('div', { className: c('wc-ref-controls') },
            h('div', { className: c('wc-ref-angles') },
              h('span', { className: c('badge') + ' ' + c('status-completed') }, t('hotspotSelectedCount', { count: selectedTopics.length })),
              h('div', { className: c('chip-row') },
                ...WECHAT_HOTSPOT_ANGLES.map(a => h('button', {
                  type: 'button', key: a.id,
                  className: c('quick-chip') + (hotAngle === a.id ? ' ' + c('chip-active') : ''),
                  onClick: () => setHotAngle(a.id),
                }, t(a.labelKey))))),
            h('div', { className: c('wc-hub-action-row') },
              h('input', { value: hotNote, maxLength: 500, placeholder: t('refNotePlaceholder'), onChange: e => setHotNote(e.target.value) }),
              h('div', { className: c('actions') },
                onFillComposer && h(Button, {
                  small: true, disabled: enrichingHot,
                  onClick: async () => {
                    const built = await buildHotspotPayload();
                    if (!built) return;
                    onFillComposer(built, selectedTopics.length, true);
                  },
                }, h(Icon, { kind: enrichingHot ? 'refresh' : 'arrow', size: 13 }), t(enrichingHot ? 'hotspotEnrichingBtn' : 'hotspotFillBtn')),
                onGenerateFromRefs && h(Button, {
                  primary: true, small: true, disabled: enrichingHot || !!state.pending.start || !!state.pending.create,
                  onClick: async () => {
                    const built = await buildHotspotPayload();
                    if (!built) return;
                    onGenerateFromRefs(built);
                  },
                }, h(Icon, { kind: enrichingHot ? 'refresh' : 'spark', size: 13 }), t(enrichingHot ? 'hotspotEnrichingBtn' : 'hotspotWriteNowBtn'))))))
      : h(WeChatArticleBreakdown, { state, model, t, targetLength, onFillComposer, onGenerateFromRefs, onFillCopilot, onNotify, pendingRefUrl })));
}

function WelcomeCanvas({ platform = 'xiaohongshu', onSwitchPlatform, composer, candidate, state, model, t, onBlank, onOpen, onSettings, onLibrary, onNotify, onTopic, onNewRun, onFixSuggestion, onFillCopilot, onGenerateFromRefs, pendingRefUrl = null, pendingHotspotTrigger = null, onOpenInspireHub, queuedIdeaCount = 0, onSaveIdeas, onEditRunInComposer = null }) {
  const isWeChat = platform === 'wechat';
  const [showcaseStyleId] = useState(VISUAL_STYLES[0].id);
  const [templates, setTemplates] = useState(() => readLocalVault(TEMPLATES_KEY, []));
  const removeTemplate = id => {
    const next = templates.filter(item => item.id !== id);
    setTemplates(next); writeLocalVault(TEMPLATES_KEY, next);
  };
  const useTemplate = async tpl => {
    const created = await model.importNoteDraft({
      title: tpl.name + ' · 新稿',
      idea: tpl.ideaHint || '',
      body: '',
      topics: tpl.topics || [],
      status: 'writing',
      design: tpl.design,
      pages: (tpl.pages || []).map((p, idx) => ({ id: p.id || `p${idx + 1}`, heading: p.heading, copy: p.copy, ...(p.template ? { template: p.template } : {}) })),
    });
    if (created) onOpen(created.id);
  };
  const showcaseStyle = VISUAL_STYLES.find(s => s.id === showcaseStyleId) || VISUAL_STYLES[0];
  const platformNotes = state.notes.filter(n => (n.platform || 'xiaohongshu') === platform);
  const stats = libraryStats(platformNotes);
  const [homeHubOpen, setHomeHubOpen] = useState(null);
  useEffect(() => { if (pendingRefUrl?.url) setHomeHubOpen('breakdown'); }, [pendingRefUrl?.seq]);
  useEffect(() => { if (pendingHotspotTrigger?.seq) setHomeHubOpen('hotspots'); }, [pendingHotspotTrigger?.seq]);
  const toggleHomeTool = key => {
    setHomeHubOpen(prev => prev === key ? null : key);
  };
  const focusWritingMode = composer.composerMode && composer.composerMode !== 'ai' && (composer.brief || '').trim().length > 0;
  return h('div', { className: c('creation-home') + ' ' + c('zen-home'), style: { '--cs-hero-accent': showcaseStyle.palette[2] } },
    h('section', { className: c('zen-hero-stage') },
      onSwitchPlatform && h('div', { className: c('atelier-channel-bar') },
        h('div', { className: c('platform-switch'), role: 'tablist', 'aria-label': t('accountPlatformLabel') },
          ...[
            ['xiaohongshu', 'images', 'platformXhs'],
            ['wechat', 'text', 'platformWechat'],
          ].map(([pid, ic, lbl]) => h('button', {
            type: 'button', key: pid, role: 'tab',
            'aria-selected': platform === pid,
            'aria-pressed': platform === pid,
            className: c('platform-tab') + (platform === pid ? ' ' + c('platform-tab-active') : ''),
            onClick: () => onSwitchPlatform(pid),
          }, h(Icon, { kind: ic, size: 13 }), h('span', null, t(lbl)))))),
      h(BriefComposer, { platform, ...composer, state, t, onBlank, onSettings, onNotify, accentColor: showcaseStyle.palette[2] }),
      !focusWritingMode && h('div', { className: c('zen-discovery-bar') },
        !isWeChat && onOpenInspireHub && h('button', {
          type: 'button',
          className: c('zen-pill') + ' ' + c('zen-pill-accent'),
          onClick: () => onOpenInspireHub('bank'),
        }, h(Icon, { kind: 'inspire', size: 13 }), t('inspire'), queuedIdeaCount > 0 && h('small', { className: c('tab-meta') }, queuedIdeaCount)),
        !isWeChat && onOpenInspireHub && h('button', {
          type: 'button',
          className: c('zen-pill'),
          onClick: () => onOpenInspireHub('hotspots'),
        }, h(Icon, { kind: 'orbit', size: 13 }), t('zenDiscoveryHotspots')),
        isWeChat && h('button', {
          type: 'button',
          className: c('zen-pill') + (homeHubOpen === 'hotspots' ? ' ' + c('zen-pill-active') : ''),
          onClick: () => toggleHomeTool('hotspots'),
        }, h(Icon, { kind: 'orbit', size: 13 }), t('zenDiscoveryHotspots')),
        isWeChat && h('button', {
          type: 'button',
          className: c('zen-pill') + (homeHubOpen === 'breakdown' ? ' ' + c('zen-pill-active') : ''),
          onClick: () => toggleHomeTool('breakdown'),
        }, h(Icon, { kind: 'layers', size: 13 }), t('zenDiscoveryBreakdown')))),

    isWeChat && homeHubOpen && h(WeChatIntelligenceHub, {
      key: homeHubOpen,
      state, model, t,
      initialTab: homeHubOpen,
      startExpanded: true,
      targetLength: composer.targetLength,
      activeAccount: state.accounts.find(a => a.id === composer.accountId) || state.accounts.find(a => a.platform === 'wechat') || null,
      pendingRefUrl,
      pendingHotspotTrigger,
      onFillCopilot,
      onNotify,
      onFillComposer: (built, count, isHotspot = false) => {
        composer.setBrief(built.brief);
        composer.setMaterials(built.materials);
        if (built.pageCount) composer.setPageCount(built.pageCount);
        setHomeHubOpen(null);
        onNotify?.(t(isHotspot ? 'toastHotspotFilled' : 'toastRefFilled', { count }));
        const el = document.getElementById('cs-ddb4-brief-input');
        if (el) { el.focus(); el.scrollIntoView({ behavior: 'smooth', block: 'center' }); }
      },
      onGenerateFromRefs: built => { setHomeHubOpen(null); onGenerateFromRefs(built); },
    }),

    candidate
      ? h('div', { className: c('topic-workbench') + ' ' + c('zen-candidate-wrap') },
          h('div', { className: c('candidate-only') }, h(Candidate, { run: candidate, state, model, t, onTopic, onNewRun, onFixSuggestion, onFillCopilot, onSaveIdeas, onEditRunInComposer, onNotify })))
      : h(React.Fragment, null,
          platformNotes.length > 0 && h('section', { className: c('filmstrip-section') + ' ' + c('zen-recent-section') },
            h('div', { className: c('editorial-section-head') },
              h('h3', null, t('recentWork'), ' ', h('small', null, stats.total)),
              onLibrary && h('button', { type: 'button', className: c('text-link-btn'), onClick: onLibrary }, t('homeViewLibrary'))),
            h('div', { className: c('filmstrip-grid') }, ...platformNotes.slice(0, 4).map(note => h('button', { type: 'button', key: note.id, className: c('filmstrip-tile') + ' ' + c('recent-card'), onClick: () => onOpen(note.id) },
              h('div', { className: c('filmstrip-art') + (isWeChat ? ' ' + c('filmstrip-art-wide') : '') },
                (note.thumbnail || note.thumbnailAssetId)
                  ? h('img', { src: assetUrl(note.thumbnail || note.thumbnailAssetId), alt: '', loading: 'lazy' })
                  : h('div', { className: c('recent-card-art') }, h('span', null, String(note.pageCount || 0).padStart(2, '0')), h(Icon, { kind: 'studio', size: 22 })),
                h('span', { className: c('filmstrip-status') }, t(note.status))),
              h('div', { className: c('filmstrip-caption') },
                h('strong', null, note.title || t('untitled')),
                h('small', null, new Date(note.updatedAt).toLocaleDateString())))))),

          templates.length > 0 && h('section', { className: c('templates-strip') },
            h('div', { className: c('editorial-section-head') },
              h('h3', null, t('templatesTitle'), ' ', h('small', null, templates.length))),
            h('div', { className: c('atelier-columns') }, ...templates.slice(0, 6).map((tpl, idx) => h('article', { key: tpl.id, className: c('atelier-card') },
              h('div', { className: c('row') },
                h('span', { className: c('atelier-num') }, 'T' + String(idx + 1).padStart(2, '0')),
                h('span', { className: c('badge') }, t('pagesCount', { count: tpl.pageCount || 4 })),
                h('button', { type: 'button', className: c('icon-btn'), 'aria-label': t('deleteNote'), onClick: () => removeTemplate(tpl.id) }, h(Icon, { kind: 'trash', size: 11 }))),
              h('h4', null, tpl.name),
              tpl.ideaHint && h('p', null, tpl.ideaHint),
              h('div', { className: c('inspire-card-actions') },
                h(Button, { small: true, primary: true, onClick: () => void useTemplate(tpl) }, h(Icon, { kind: 'create', size: 12 }), t('templatesUse')))))))));
}

function StudioCoPilotPane({
  activePlatform = 'xiaohongshu', note, state, model, t, instruction, setInstruction, chatLog, setChatLog,
  paneTab, setPaneTab, side, setSide, width, setWidth,
  onClose, inputRef, onExecute, candidate, onSelectRun, onAdoptRun, onOpenNote, onNew, onNotify,
}) {
  const scrollRef = useRef(null);
  const [historyCursor, setHistoryCursor] = useState(-1);
  const [resizing, setResizing] = useState(false);
  const local = isEditorialDesign(note);
  const account = note ? state.accounts.find(a => a.id === note.accountId) : null;
  const recentRuns = state.runs.filter(run => note ? run.noteId === note.id : ['topics', 'full'].includes(run.stage)).slice(0, 8);
  const activeCount = recentRuns.filter(r => activeRun(r)).length;
  const hasReviewFixes = !!(candidate?.writing?.report?.editorial?.checks?.some(ch => ch.status !== 'pass') || note?.review?.issues?.length);
  const userPrompts = chatLog.map(turn => turn.user).filter(Boolean);

  useEffect(() => { setHistoryCursor(-1); }, [chatLog.length]);
  useEffect(() => {
    if (paneTab === 'chat' && scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
  }, [chatLog.length, paneTab]);

  const startResize = e => {
    e.preventDefault();
    const startX = e.clientX;
    const startW = width;
    setResizing(true);
    const onMove = ev => {
      const dx = side === 'left' ? ev.clientX - startX : startX - ev.clientX;
      setWidth(Math.max(280, Math.min(520, startW + dx)));
    };
    const onUp = () => {
      setResizing(false);
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const isWeChatCtx = (note?.platform || activePlatform) === 'wechat';
  const currentStyleId = note ? resolveVisualStyle(note).id : VISUAL_STYLES[0].id;
  const quickChips = note
    ? (isWeChatCtx
        ? [
            { key: 'human', label: t('wcDeAiBtn'), run: '/human', immediate: true },
            { key: 'hooks', label: t('aiHooksBtn'), run: '/hooks', immediate: true },
            { key: 'copyhtml', label: t('copyWeChatHtmlBtn'), run: '/copyhtml', immediate: true },
            { key: 'render', label: t('copilotRenderQuick'), run: '/render', immediate: true },
          ]
        : [
            { key: 'deai', label: t('quickPolishDeAi'), text: t('quickPolishDeAiText') },
            { key: 'hooks', label: t('aiHooksBtn'), run: '/hooks', immediate: true },
            { key: 'apple-chart', label: t('copilotQuickAppleChart'), text: '把当前图页的零散要点升级为最匹配的苹果风 Bento 信息图表（bar / trend / donut / comparison / stat），写出高信息密度且可直接绘图的画面描述。' },
            currentStyleId === 'apple-keynote'
              ? { key: 'style', label: t('copilotQuickSwitchLight'), run: '/style 苹果极简白', immediate: true }
              : { key: 'style', label: t('copilotQuickSwitchDark'), run: '/style 苹果深空黑', immediate: true },
          ])
    : [
        { key: 'new', label: t(isWeChatCtx ? 'wechatBlankBtn' : 'blankNote'), run: '/new', immediate: true },
        { key: 'platform', label: t(isWeChatCtx ? 'platformXhs' : 'platformWechat'), run: isWeChatCtx ? '/platform 小红书' : '/platform 公众号', immediate: true },
        { key: 'settings', label: t('settings'), run: '/goto settings', immediate: true },
      ];

  const starters = note
    ? (isWeChatCtx
        ? [
            { title: t('wcDeAiBtn'), prompt: '/human', icon: 'wand' },
            { title: t('copyWeChatHtmlBtn'), prompt: '/copyhtml', icon: 'copy' },
            { title: t('wcSplitToXhsBtn'), prompt: '/convert', icon: 'orbit' },
            { title: hasReviewFixes ? t('copilotFixQuick') : t('copilotStarter4Title'), prompt: hasReviewFixes ? '/fix' : t('copilotStarter4Prompt'), icon: 'review' },
          ]
        : [
            { title: t('copilotStarter1Title'), prompt: t('copilotStarter1Prompt'), icon: 'wand' },
            { title: t('aiHooksBtn'), prompt: '/hooks', icon: 'spark' },
            { title: t('copilotStarter2Title'), prompt: t('copilotStarter2Prompt'), icon: 'design' },
            { title: hasReviewFixes ? t('copilotFixQuick') : t('copilotStarter4Title'), prompt: hasReviewFixes ? '/fix' : t('copilotStarter4Prompt'), icon: 'review' },
          ])
    : isWeChatCtx
      ? [
          { title: t('wechatStarter1Title'), prompt: t('wechatStarter1Prompt'), icon: 'spark' },
          { title: t('wechatStarter2Title'), prompt: t('wechatStarter2Prompt'), icon: 'wand' },
          { title: t('wechatBlankBtn'), prompt: '/new', icon: 'plus' },
          { title: t('settings'), prompt: '/goto settings', icon: 'settings' },
        ]
      : [
          { title: t('inspireTitle'), prompt: '/inspire AI提效与职场工作流', icon: 'wand' },
          { title: t('copilotStarter1Title'), prompt: '帮我写一篇5页小红书教程：普通人留哪4款AI工具就够了，900字，要有实际工具推荐', icon: 'spark' },
          { title: t('blankNote'), prompt: '/new', icon: 'plus' },
          { title: t('settings'), prompt: '/goto settings', icon: 'settings' },
        ];

  return h(React.Fragment, null,
    h('aside', {
      className: c('copilot-pane') + (side === 'right' ? ' ' + c('copilot-pane-right') : ''),
      style: { '--cs-copilot-w': width + 'px' },
      'aria-label': t('copilotChatTitle'),
    },
      h('header', { className: c('copilot-pane-head') },
        h('div', { className: c('copilot-pane-title') },
          h('span', { className: c('copilot-avatar') }, h(Icon, { kind: 'spark', size: 15 })),
          h('strong', null, t('copilotLabel')),
          h('em', { className: c('power-badge') }, t('copilotPowerBadge'))),
        h('div', { className: c('actions') },
          h('button', {
            type: 'button', className: c('icon-btn'),
            title: t(side === 'left' ? 'copilotDockRight' : 'copilotDockLeft'),
            'aria-label': t(side === 'left' ? 'copilotDockRight' : 'copilotDockLeft'),
            onClick: () => setSide(s => s === 'left' ? 'right' : 'left'),
          }, side === 'left' ? '⇥' : '⇤'),
          chatLog.length > 0 && h('button', { type: 'button', className: c('icon-btn'), title: t('copilotClearChat'), 'aria-label': t('copilotClearChat'), onClick: () => setChatLog([]) }, h(Icon, { kind: 'trash', size: 12 })),
          h('button', { type: 'button', className: c('icon-btn'), title: t('collapseRail'), 'aria-label': t('collapseRail'), onClick: onClose }, h(Icon, { kind: 'close', size: 13 })))),

      h('div', { className: c('copilot-context-bar') },
        state.notes.length > 0
          ? h('select', {
              'aria-label': t('switchNote'),
              value: note?.id || '',
              onChange: e => { if (e.target.value) onOpenNote(e.target.value); else onNew(); },
            },
              h('option', { value: '' }, '✨ ' + t('copilotGlobalScope')),
              ...state.notes.map(item => h('option', { key: item.id, value: item.id }, (item.title || t('untitled')) + ' · ' + t(item.status))))
          : h('span', { className: c('muted') }, t('copilotGlobalScope')),
        h(Button, { small: true, subtle: true, title: t('newProject'), onClick: onNew }, h(Icon, { kind: 'plus', size: 13 }), t('newProject'))),

      h('div', { className: c('copilot-pane-tabs'), role: 'tablist' },
        h('button', { type: 'button', role: 'tab', 'aria-selected': paneTab === 'chat', 'aria-pressed': paneTab === 'chat', onClick: () => setPaneTab('chat') },
          h(Icon, { kind: 'comment', size: 13 }), t('copilotTabChat'), chatLog.length > 0 && h('small', null, chatLog.length)),
        h('button', { type: 'button', role: 'tab', 'aria-selected': paneTab === 'context', 'aria-pressed': paneTab === 'context', onClick: () => setPaneTab('context') },
          h(Icon, { kind: 'tasks', size: 13 }), t('copilotTabContext'), activeCount > 0 ? h('span', { className: c('tab-count') }, activeCount) : recentRuns.length > 0 && h('small', null, recentRuns.length))),

      paneTab === 'context'
        ? h('div', { className: c('copilot-pane-body') },
            note ? h(React.Fragment, null,
              (note.idea || account) && h('div', { className: c('brief-bubble') },
                h('div', { className: c('row') }, h('strong', null, t('currentBrief')), account && h('span', { className: c('badge') }, account.name)),
                note.idea && h('p', null, note.idea)),
              h('div', { className: c('quick-stage-box') },
                h('small', null, t('quickStagesLabel')),
                h('div', { className: c('quick-stage-grid') },
                  h(Button, { small: true, subtle: true, disabled: state.pending.start, onClick: () => void onExecute('/draft') }, h(Icon, { kind: 'text', size: 13 }), t('aiDraft')),
                  h(Button, { small: true, subtle: true, disabled: state.pending.start, onClick: () => void onExecute('/design') }, h(Icon, { kind: 'design', size: 13 }), t('aiDesign')),
                  local && note.pages.length > 0 && h(Button, { small: true, subtle: true, disabled: state.pending.start, onClick: () => void onExecute('/render') }, h(Icon, { kind: 'images', size: 13 }), t('editorialAll')),
                  h(Button, { small: true, subtle: true, disabled: state.pending.start, onClick: () => void onExecute('/review') }, h(Icon, { kind: 'review', size: 13 }), t('aiReview')))))
              : h('p', { className: c('muted') }, t('copilotNoHistory')),
            recentRuns.length > 0 && h('div', { className: c('activity-stream') },
              h('small', null, t('activityLogTitle')),
              ...recentRuns.map(run => h('div', { key: run.id, className: c('activity-row') },
                h('button', { type: 'button', className: c('activity-item') + (candidate?.id === run.id ? ' ' + c('task-pill-active') : ''), onClick: () => onSelectRun(run.id) },
                  h('span', { className: c('activity-check') + ' ' + c('status-' + run.status) }, run.status === 'completed' ? h(Icon, { kind: 'check', size: 11 }) : h('i', { className: c('conn-dot') + ' ' + c('dot-' + run.status) })),
                  h('div', { className: c('activity-copy') },
                    h('strong', null, t(stageKey[run.stage] || run.stage)),
                    h('small', null, run.adopted ? t('adopted') : t(run.status), ' · ', new Date(run.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }))),
                  h(Icon, { kind: 'arrow', size: 12 })),
                !activeRun(run) && run.status !== 'awaiting-confirm' && h(RunDeleteButton, { run, state, model, t, compact: true })))))
        : h('div', { className: c('copilot-pane-body'), ref: scrollRef },
            !chatLog.length
              ? h('div', { className: c('copilot-welcome') },
                  h('div', { className: c('copilot-welcome-head') },
                    h('h4', null, t('copilotWelcomeTitle')),
                    h('p', null, t('copilotWelcomeSub'))),
                  h('div', { className: c('copilot-starter-list') },
                    ...starters.map((item, idx) => h('button', {
                      type: 'button', key: idx, className: c('copilot-starter-card'),
                      disabled: state.pending.start,
                      onClick: () => void onExecute(item.prompt),
                    },
                      h('span', { className: c('copilot-starter-icon') }, h(Icon, { kind: item.icon, size: 14 })),
                      h('div', null,
                        h('strong', null, item.title),
                        h('small', null, item.prompt))))))
              : h('div', { className: c('chat-timeline') },
                  ...chatLog.map(turn => {
                    const tracked = turn.extra?.kind === 'run-track' ? (state.runDetails[turn.extra.runId] || state.runs.find(r => r.id === turn.extra.runId)) : null;
                    const bodyLen = tracked?.result?.body ? Array.from(tracked.result.body).length : 0;
                    const trackedImgs = tracked ? imageResultPages(tracked) : [];
                    const imgPages = trackedImgs.length;
                    const trackedTitles = tracked?.status === 'completed' && Array.isArray(tracked.result?.titles) ? tracked.result.titles.filter(Boolean).slice(0, 4) : [];
                    return h('div', { key: turn.id, className: c('chat-turn') },
                      h('div', { className: c('chat-user-msg') }, turn.user),
                      h('div', { className: c('chat-bot-msg') },
                        ...turn.results.map((line, i) => h('p', { key: i }, line)),
                        tracked && h(React.Fragment, null,
                          trackedImgs.length > 0 && h('div', { className: c('copilot-thumb-strip') },
                            ...trackedImgs.slice(0, 4).map((pg, idx) => h('img', { key: pg.id || idx, src: assetUrl(pg.assetId || pg.rawAssetId), alt: '', loading: 'lazy' }))),
                          trackedTitles.length > 0 && note && h('div', { className: c('copilot-inline-card') },
                            h('small', null, t('copilotTitlePick')),
                            h('div', { className: c('chip-row') },
                              ...trackedTitles.map((tt, idx) => h('button', {
                                type: 'button', key: idx, className: c('quick-chip'),
                                onClick: () => { model.change(note.id, { title: tt }); onNotify?.(t('toastTitleAdopted')); },
                              }, tt)))),
                          h('div', { className: c('actions') },
                            h('span', { className: c('badge') + ' ' + c('status-' + tracked.status) },
                              tracked.adopted ? t('adopted')
                                : activeRun(tracked) ? `${t(tracked.status)} · ${Math.round(tracked.progress || 0)}%`
                                : tracked.status === 'completed' && bodyLen ? `${t('completed')} · ${bodyLen} 字`
                                : tracked.status === 'completed' && imgPages ? `${t('completed')} · ${imgPages} 张成图`
                                : t(tracked.status)),
                            tracked.status === 'failed' && tracked.error?.message && h('small', { className: c('error') }, tracked.error.message),
                            h(Button, { small: true, subtle: true, onClick: () => onSelectRun?.(tracked.id) }, t('inspectRun')),
                            tracked.status === 'completed' && !tracked.adopted && !tracked.writing?.report?.local?.issues?.some(i => i.severity === 'block') && h(Button, { small: true, primary: true, disabled: !!state.pending['adopt:' + tracked.id], onClick: () => void onAdoptRun?.(tracked.id) }, t(imgPages ? 'imageResultAdopt' : 'adopt')),
                            !tracked.adopted && !activeRun(tracked) && h(Button, {
                              small: true, subtle: true,
                              disabled: !!state.pending['delete-run:' + tracked.id],
                              onClick: () => {
                                setChatLog(prev => prev.filter(item => item.id !== turn.id));
                                void model.deleteRun?.(tracked.id, { discardOutput: true });
                                onNotify?.(t('copilotCandidateDiscarded'));
                              },
                            }, t('copilotDiscardBtn')),
                            tracked.adopted && note && state.drafts[note.id]?.canUndo && h(Button, { small: true, subtle: true, onClick: () => { model.undo(note.id); } }, h(Icon, { kind: 'undo', size: 11 }), t('copilotUndoAdopted')))),
                        turn.extra?.kind === 'seo-card' && h('div', { className: c('copilot-inline-card') },
                          h('div', { className: c('row') },
                            h('strong', null, t('seoPassedCount', { passed: turn.extra.passed, total: turn.extra.total })),
                            h('small', null, `${turn.extra.broad}/${turn.extra.niche}/${turn.extra.series}`)),
                          h(SeoPyramidSvg, { broad: turn.extra.broad, niche: turn.extra.niche, series: turn.extra.series, t }),
                          note && Array.isArray(turn.extra.recommendedTags) && turn.extra.recommendedTags.length > 0 && h('div', { className: c('chip-row') },
                            ...turn.extra.recommendedTags.map(tag => {
                              const exists = (note.topics || []).includes(tag);
                              return h('button', {
                                type: 'button', key: tag,
                                className: c('quick-chip') + (exists ? ' ' + c('chip-active') : ''),
                                disabled: exists,
                                onClick: () => { model.change(note.id, { topics: [...new Set([...(note.topics || []), tag])] }); onNotify?.(t('toastSeoTagAdded', { tag })); },
                              }, exists ? '✓ #' : '+ #', tag);
                            }))),
                        turn.extra?.kind === 'comment-card' && h('div', { className: c('copilot-inline-card') },
                          h('p', { className: c('copilot-quote') }, turn.extra.pinned),
                          h('div', { className: c('actions') },
                            h(Button, {
                              small: true, subtle: true,
                              onClick: async () => { try { await navigator.clipboard?.writeText(turn.extra.pinned); onNotify?.(t('toastCommentCopied')); } catch {} },
                            }, h(Icon, { kind: 'copy', size: 12 }), t('copilotCopyPinned')))),
                        turn.extra?.kind === 'confirm-delete-note' && h('div', { className: c('actions') },
                          h(Button, { small: true, className: c('danger-btn'), onClick: async () => { await model.deleteNote(turn.extra.noteId, turn.extra.revision); setChatLog([]); } }, h(Icon, { kind: 'trash', size: 12 }), t('deleteNoteConfirm')),
                          h(Button, { small: true, subtle: true, onClick: () => setChatLog(prev => prev.map(item => item.id === turn.id ? { ...item, extra: null, results: ['已取消删除'] } : item)) }, t('cancel')))));
                  }))),

      h('div', { className: c('copilot-composer') },
        h('div', { className: c('omni-quick-strip') },
          ...quickChips.map(chip => h('button', {
            type: 'button', key: chip.key, className: c('omni-chip'),
            disabled: chip.immediate && state.pending.start,
            onClick: () => chip.immediate ? void onExecute(chip.run) : (setInstruction(chip.text), inputRef.current?.focus()),
          }, chip.label))),
        h('div', { className: c('copilot-input-card') },
          h('textarea', {
            ref: inputRef,
            rows: 3, value: instruction, maxLength: 10000, placeholder: t('copilotOmniPlaceholder'),
            onChange: e => { setInstruction(e.target.value); setHistoryCursor(-1); },
            onKeyDown: e => {
              if (e.key === 'ArrowUp' && !instruction.includes('\n') && userPrompts.length > 0 && e.currentTarget.selectionStart === 0) {
                e.preventDefault();
                const nextCursor = historyCursor < 0 ? userPrompts.length - 1 : Math.max(0, historyCursor - 1);
                setHistoryCursor(nextCursor);
                setInstruction(userPrompts[nextCursor]);
                return;
              }
              if (e.key === 'ArrowDown' && historyCursor >= 0 && !instruction.includes('\n')) {
                e.preventDefault();
                if (historyCursor >= userPrompts.length - 1) { setHistoryCursor(-1); setInstruction(''); }
                else { const nextCursor = historyCursor + 1; setHistoryCursor(nextCursor); setInstruction(userPrompts[nextCursor]); }
                return;
              }
              const composing = e.nativeEvent?.isComposing || e.keyCode === 229;
              if (!composing && e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                setPaneTab('chat');
                void onExecute();
              }
            },
          }),
          h('div', { className: c('copilot-input-foot') },
            h('small', null, t('copilotPromptHint')),
            h('button', { type: 'button', className: c('dock-send'), disabled: !instruction.trim() || state.pending.start, title: t('revise'), 'aria-label': t('revise'), onClick: () => { setPaneTab('chat'); void onExecute(); } }, h(Icon, { kind: 'send', size: 15 })))))),
    h('div', {
      className: c('pane-resizer') + (resizing ? ' ' + c('pane-resizer-active') : ''),
      role: 'separator', 'aria-orientation': 'vertical',
      onMouseDown: startResize,
    }));
}

function CreateWorkspace({
  platform = 'xiaohongshu', onSwitchPlatform, entry, state, model, t, composer, candidate, start, onTopic, onNewRun, onSettings, onLibrary, onNotify, onInspire, onBrainstormHooks,
  onBlank, onOpen, onHome, onCopyWeChatHtml, onConvertPlatform, onGenerateFromRefs, pendingRefUrl = null, pendingHotspotTrigger = null, previewRequest,
  step, setStep, activeSlide, setActiveSlide, focusPageIndex, setFocusPageIndex,
  lightboxIndex, setLightboxIndex, previewCommand, onFixSuggestion, onFillCopilot,
  pushDraftOpen, setPushDraftOpen, onStartDerivative,
  onOpenInspireHub, queuedIdeaCount = 0, onSaveIdeas, proseTurns = [], onAppendProseTurn = null, onClearProseTurns = null, onEditRunInComposer = null,
}) {
  const note = entry?.note;
  const [proseModalMode, setProseModalMode] = useState(null);
  useEffect(() => {
    setProseModalMode(null);
    try { document.querySelector('.cs-ddb4-content')?.scrollTo?.({ top: 0 }); } catch {}
  }, [note?.id]);
  if (note) {
    const account = state.accounts.find(a => a.id === note.accountId) || null;
    const isWc = note.platform === 'wechat';
    return h('div', { className: c('creation-workbench') + ' ' + c('creation-workbench-wide') },
      h(ProjectSummary, { entry, state, model, t, step, setStep, onComposeAll: () => start({ stage: 'compose', noteId: note.id }), onZoom: idx => setLightboxIndex(idx), onOpenProseModal: mode => setProseModalMode(mode || 'read'), onNotify, onHome, onCopyWeChatHtml, onOpenPushWeChat: () => setPushDraftOpen?.(true) }),
      h('div', { className: c('studio-grid') },
        h(NoteEditor, { key: note.id, entry, state, model, t, start, onSettings, step, setStep, activeSlide, setActiveSlide, onPreviewPage: idx => setFocusPageIndex(idx), onZoom: idx => setLightboxIndex(idx), onOpenProseModal: mode => setProseModalMode(mode || 'read'), onFixSuggestion, onFillCopilot, onBrainstormHooks, onStartDerivative, onCopyWeChatHtml, onOpenPushWeChat: () => setPushDraftOpen?.(true), onConvertPlatform, onNotify, proseTurns, onAppendProseTurn, onClearProseTurns, hideRevision: true, hideStepTabs: true }),
        h(PreviewRail, { key: note.id, note, run: candidate, state, model, t, start, onTopic, onNewRun, onSettings, onNotify, onCopyWeChatHtml, previewRequest, previewCommand, focusPageIndex, onZoom: idx => setLightboxIndex(idx), onOpenProseModal: mode => setProseModalMode(mode || 'read'), onSelectEditorStep: setStep, onSelectSlide: setActiveSlide, onFixSuggestion, onFillCopilot, onEditRunInComposer })),
      lightboxIndex !== null && h(LightboxModal, { pages: note.pages, index: lightboxIndex, note, t, onClose: () => setLightboxIndex(null), onSelect: setLightboxIndex }),
      h(ArticlePreviewModal, {
        open: !!proseModalMode,
        onClose: () => setProseModalMode(null),
        initialMode: proseModalMode || 'read',
        platform: note.platform || 'xiaohongshu',
        title: note.title,
        titles: note.titles || [],
        digest: note.digest || '',
        author: note.author || '',
        body: note.body || '',
        topics: note.topics || [],
        pages: note.pages || [],
        design: note.design || null,
        account,
        updatedAt: note.updatedAt,
        editable: true,
        dirty: !!entry?.dirty,
        saving: !!entry?.saving,
        canUndo: !!entry?.canUndo,
        canRedo: !!entry?.canRedo,
        onChangeBody: nextBody => model.change(note.id, { body: nextBody }),
        onChangeTitle: nextTitle => model.change(note.id, { title: nextTitle }),
        onChangeTheme: themeId => model.change(note.id, { design: { ...(note.design || defaultWeChatDesign()), wechatTheme: themeId } }),
        onUndo: () => model.undo(note.id),
        onRedo: () => model.redo(note.id),
        onSave: async () => { if (await model.save(note.id)) onNotify?.(t('toastSaved')); },
        onCopyRich: isWc ? (pseudoNote, themeId) => copyWeChatRichHtml({ ...note, body: pseudoNote.body, title: pseudoNote.title }, { themeId, account }) : null,
        onCopyPlain: async () => {
          const content = formatCopyText(note);
          if (content) { await navigator.clipboard?.writeText(content); onNotify?.(t('toastCopied')); }
        },
        onDeAi: isWc && onFixSuggestion ? () => { const cmd = parseStudioCommand('/human')[0]; if (cmd?.instruction) onFixSuggestion(cmd.instruction); } : null,
        busy: !!state.pending.start,
        t,
        onNotify,
      }),
      h(WeChatDraftPushDialog, {
        open: !!pushDraftOpen, onClose: () => setPushDraftOpen?.(false),
        note, state, model, t, onSettings, onNotify,
      }));
  }
  return h(WelcomeCanvas, { platform, onSwitchPlatform, composer, candidate, state, model, t, onBlank, onOpen, onSettings, onLibrary, onNotify, onInspire, onTopic, onNewRun, onFixSuggestion, onFillCopilot, onGenerateFromRefs, pendingRefUrl, pendingHotspotTrigger, onOpenInspireHub, queuedIdeaCount, onSaveIdeas, onEditRunInComposer });
}

const DUAL_SPLIT_KEY = 'cs-ddb4-dual-split-v1';
const UNFILED_CHAT_KEY = 'cs-ddb4-unfiled-chat-v1';
const CURATED_DUAL_STYLES = ['obsidian-gold', 'apple-bento', 'kinfolk-linen', 'celadon-ink', 'apple-keynote', 'klein-gallery'];

function renderInlineMd(rawText) {
  const text = String(rawText || '');
  const nodes = [];
  const tokenRe = /(\*\*[^*\n]+\*\*|`[^`\n]+`|\[[^\]\n]+\]\(https?:\/\/[^)\s]+\))/g;
  let last = 0, match, k = 0;
  while ((match = tokenRe.exec(text)) !== null) {
    if (match.index > last) nodes.push(text.slice(last, match.index));
    const tok = match[0];
    if (tok.startsWith('**') && tok.endsWith('**')) {
      nodes.push(h('strong', { key: 'b-' + k++ }, tok.slice(2, -2)));
    } else if (tok.startsWith('`') && tok.endsWith('`')) {
      nodes.push(h('code', { key: 'c-' + k++, className: c('dual-md-code') }, tok.slice(1, -1)));
    } else {
      const mLink = /^\[([^\]]+)\]\((https?:\/\/[^)]+)\)$/.exec(tok);
      const href = mLink ? safeHref(mLink[2]) : '';
      if (href) {
        nodes.push(h('a', { key: 'a-' + k++, href, target: '_blank', rel: 'noopener noreferrer', className: c('dual-md-link') }, mLink[1]));
      } else {
        nodes.push(tok);
      }
    }
    last = match.index + tok.length;
  }
  if (last < text.length) nodes.push(text.slice(last));
  return nodes.length ? nodes : text;
}

function renderChatMarkdown(rawText) {
  const lines = String(rawText || '').replace(/\r\n?/g, '\n').split('\n');
  const blocks = [];
  let i = 0, bk = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) { i++; continue; }
    if (/^---+$/.test(line.trim())) {
      blocks.push(h('hr', { key: 'hr-' + bk++, className: c('dual-md-hr') }));
      i++;
      continue;
    }
    const hMatch = /^(#{1,3})\s+(.+)$/.exec(line.trim());
    if (hMatch) {
      const tag = hMatch[1].length === 1 ? 'h4' : 'h5';
      blocks.push(h(tag, { key: 'h-' + bk++, className: c('dual-md-h') }, renderInlineMd(hMatch[2])));
      i++;
      continue;
    }
    if (line.trim().startsWith('> ')) {
      const qLines = [];
      while (i < lines.length && lines[i].trim().startsWith('> ')) {
        qLines.push(lines[i].trim().slice(2));
        i++;
      }
      blocks.push(h('blockquote', { key: 'q-' + bk++, className: c('dual-md-quote') }, renderInlineMd(qLines.join(' '))));
      continue;
    }
    if (/^[-*+]\s+/.test(line.trim()) || /^\d+\.\s+/.test(line.trim())) {
      const ordered = /^\d+\.\s+/.test(line.trim());
      const items = [];
      while (i < lines.length && (ordered ? /^\d+\.\s+/.test(lines[i].trim()) : /^[-*+]\s+/.test(lines[i].trim()))) {
        const clean = lines[i].trim().replace(/^([-*+]|\d+\.)\s+/, '');
        items.push(h('li', { key: 'li-' + items.length }, renderInlineMd(clean)));
        i++;
      }
      blocks.push(h(ordered ? 'ol' : 'ul', { key: 'l-' + bk++, className: c('dual-md-list') }, items));
      continue;
    }
    const pLines = [];
    while (i < lines.length && lines[i].trim() && !/^(#{1,3}\s+|> |[-*+]\s+|\d+\.\s+|---+$)/.test(lines[i].trim())) {
      pLines.push(lines[i]);
      i++;
    }
    blocks.push(h('p', { key: 'p-' + bk++, className: c('dual-md-p') }, pLines.map((pl, idx) => h(React.Fragment, { key: idx }, idx > 0 ? h('br') : null, renderInlineMd(pl)))));
  }
  return h('div', { className: c('dual-md') }, blocks);
}

function extractDocHeadings(body) {
  const lines = String(body || '').replace(/\r\n?/g, '\n').split('\n');
  const out = [];
  let offset = 0;
  for (let i = 0; i < lines.length; i++) {
    const m = /^(#{1,3})\s+(.+)$/.exec(lines[i].trim());
    if (m) out.push({ index: i, level: m[1].length, text: m[2].trim(), offset });
    offset += lines[i].length + 1;
  }
  return out;
}

const QuickFind = createQuickFind(React, {c,Icon,RootModalPortal});
const SmartShelf = createSmartShelf(React,{RootModalPortal,readLocalVault,c,Icon});
const AtelierPanel = createAtelier(React, { c, Icon, RootModalPortal, readLocalVault, analyzeVoiceSamplesLocal, downloadTextFile });
const Organizer = createOrganizer(React,{ c, Icon, RootModalPortal, readLocalVault });
const Desk = createStudioDesk(React,{ c, Icon, assetUrl, inkLandscape, useIndex:Organizer.useIndex });

function DualPaneStudio({
  toolRequest, composerCache = {}, setComposerCache, lastFill = {}, onHome, focused, toggleFocus,
  showDesk = false, setShowDesk, recoveryStatus, session:sharedSession, backLabel='deskBack',
  platform = 'xiaohongshu', onSwitchPlatform = null, entry = null, state, model, t,
  accountId = '', setAccountId = null, pendingTurns = [], setPendingTurns = null, creationEpoch = 0,
  onSelectNote = null, onBlank = null, onSettings = null, onOpenLibrary = null, onOpenTasks = null, onNotify = null,
  onCopyWeChatHtml = null, onConvertPlatform = null, onExecuteSlash = null,
  start = null, candidate = null, activeSlide = 0, setActiveSlide = null,
  focusPageIndex = null, setFocusPageIndex = null, lightboxIndex = null, setLightboxIndex = null,
  previewRequest = 0, previewCommand = null, pushDraftOpen = false, setPushDraftOpen = null, requestStudio = null,
  onFixSuggestion = null, onFillCopilot = null, onBrainstormHooks = null, onStartDerivative = null, onEditRunInComposer = null,
  chatLog = [], setChatLog = null, dualFillSeq = null, onNewCreation = null, onSelectRun = null, onAdoptRun = null,
}) {
  const localSession=useRef({});
  const session=sharedSession||localSession;
  const note = entry?.note || null;
  const effectivePlatform = note?.platform || platform || 'xiaohongshu';
  const isWeChat = effectivePlatform === 'wechat';
  const attachmentKey = note?.id || 'new-' + creationEpoch;
  const buffer = composerCache[attachmentKey] || {};
  const updateBuffer = change => setComposerCache(prev=>editComposer(prev, attachmentKey, old => ({
    ...(!note ? {platform: effectivePlatform, accountId} : {}),
    ...(typeof change === 'function' ? change(old) : change)
  })));
  useEffect(() => {
    if (!note && composerCache[attachmentKey] && (buffer.platform!==effectivePlatform || buffer.accountId!==accountId)) {
      updateBuffer({platform:effectivePlatform,accountId});
    }
  }, [attachmentKey,effectivePlatform,accountId]);
  const inputText = buffer.text || '';
  const setInputText = text => updateBuffer({text});
  const chatMode = buffer.mode || 'auto';
  const setChatMode = mode => updateBuffer({mode});
  const liveSearch = !!buffer.live;
  const setLiveSearch = fn => updateBuffer(prev=>({live:typeof fn==='function'?fn(!!prev.live):fn}));
  const urlInput = buffer.url || '';
  const setUrlInput = url => updateBuffer(prev => ({url: typeof url === 'function' ? url(prev.url || '') : url}));
  const [atelier, setAtelier] = useState('');
  const [shelfClip,setShelfClip]=useState('');
  const [aiPaneTab, setAiPaneTab] = useState('chat');
  const [attachOpen, setAttachOpen] = useState(false);
  const [platformMenuOpen, setPlatformMenuOpen] = useState(false);
  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const [modelMenuOpen, setModelMenuOpen] = useState(false);
  const [modelMenuRole, setModelMenuRole] = useState('text');
  const [modelSearchQuery, setModelSearchQuery] = useState('');
  const [onlineOnlyFilter, setOnlineOnlyFilter] = useState(false);
  const [expandedModelProviders, setExpandedModelProviders] = useState(() => ({}));
  const [proseFindOpen, setProseFindOpen] = useState(false);
  const [proseFindQuery, setProseFindQuery] = useState('');
  const [proseReplaceQuery, setProseReplaceQuery] = useState('');
  useEffect(() => {
    if (!modelMenuOpen) {
      setModelSearchQuery('');
      setOnlineOnlyFilter(false);
    }
  }, [modelMenuOpen]);
  const [recentMenuOpen, setRecentMenuOpen] = useState(false);
  const [styleMenuOpen, setStyleMenuOpen] = useState(false);
  const [coverSource, setCoverSource] = useState(null);
  const [infoOpen, setInfoOpen] = useState(false);
  const [xhsDraftOpen, setXhsDraftOpen] = useState(false);
  const [formatOpen,setFormatOpen]=useState(false);
  const [chatCollapsed, setChatCollapsed] = useState(false);
  useEffect(() => {
    if (!dualFillSeq?.seq || dualFillSeq.seq===lastFill.current) return;
    lastFill.current=dualFillSeq.seq;
    if (dualFillSeq.toggle && !dualFillSeq.text && note && !focused) {
      setChatCollapsed(prev => {
        const next = !prev;
        if (!next) setTimeout(() => chatInputRef.current?.focus(), 30);
        return next;
      });
      return;
    }
    setChatCollapsed(false);
    if (dualFillSeq.tab) setAiPaneTab(dualFillSeq.tab);
    if (dualFillSeq.text) {
      const next = [inputText, dualFillSeq.text].filter(Boolean).join('\n\n');
      if (next.length <= 50000) setInputText(next);
      else onNotify?.(t('deskTooLong'), 'warn');
    }
    setMobilePane('chat');
    setTimeout(() => chatInputRef.current?.focus(), 30);
  }, [dualFillSeq?.seq]);
  const [worksRailOpen, setWorksRailOpen] = useState(() => {
    if (typeof window !== 'undefined' && window.innerWidth <= 980) return false;
    const saved = readLocalVault(WORKS_RAIL_KEY, false);
    return saved !== false;
  });
  const [worksFilter, setWorksFilter] = useState('all');
  const [worksQuery, setWorksQuery] = useState('');
  const [worksDeleteId, setWorksDeleteId] = useState(null);
  const toggleWorksRail = next => {
    const val = typeof next === 'boolean' ? next : !worksRailOpen;
    setWorksRailOpen(val);
    writeLocalVault(WORKS_RAIL_KEY, val);
  };
  const [splitPct, setSplitPct] = useState(() => {
    const v = Number(readLocalVault(DUAL_SPLIT_KEY, 28));
    return Number.isFinite(v) ? Math.min(45, Math.max(23, v)) : 28;
  });
  const [draggingSplit, setDraggingSplit] = useState(false);
  const [fetchingUrl, setFetchingUrl] = useState(false);
  const activeAttachmentKey = useRef(attachmentKey);
  activeAttachmentKey.current = attachmentKey;
  const sources = buffer.sources || [];
  const materialsText = buffer.materials || '';
  const setSources = value => updateBuffer(prev=>({sources:typeof value==='function'?value(prev.sources || []):value}));
  const setMaterialsText = materials => updateBuffer({materials});
  const [selectionText, setSelectionText] = useState('');
  const [workTab, setWorkTab] = useState(()=>session.current.editors?.[attachmentKey]?.tab||'prose');
  const [previewMode, setPreviewMode] = useState('desktop');
  const [mobilePane, setMobilePane] = useState('work');
  const [proseModalMode, setProseModalMode] = useState(null);
  const [conflictDraft, setConflictDraft] = useState(null);
  const [showConflictPreview, setShowConflictPreview] = useState(false);
  const [liveStatus, setLiveStatus] = useState(null);
  const [inflightTurn, setInflightTurn] = useState(null);
  const [inflightMeta, setInflightMeta] = useState(null);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [lastChatError, setLastChatError] = useState(null);
  const [editingPageId, setEditingPageId] = useState(null);
  const [visMoreOpen, setVisMoreOpen] = useState(false);
  const [draftTextLayout, setDraftTextLayout] = useState({ wechat: 'magazine', xiaohongshu: 'airy' });
  const composingRef = useRef(false);
  const studioRef = useRef(null);
  const logRef = useRef(null);
  const docScrollRef = useRef(null);
  const chatInputRef = useRef(null);
  const urlInputRef = useRef(null);
  const platformMenuRef = useRef(null);
  const exportMenuRef = useRef(null);
  const modelMenuRef = useRef(null);
  const recentMenuRef = useRef(null);
  const styleMenuRef = useRef(null);
  const visMoreRef = useRef(null);
  const titleInputRef = useRef(null);
  const bodyTextareaRef = useRef(null);
  const selectionRangeRef = useRef(null);

  useEffect(() => {
    setSelectionText('');
    setRemember(false);
    setReview(null);
    selectionRangeRef.current = null;
    setConflictDraft(null);
    setShowConflictPreview(false);
    setProseModalMode(null);
    setLastChatError(null);
    setEditingPageId(null);
    setVisMoreOpen(false);
    setExportMenuOpen(false);
    setStyleMenuOpen(false);
    setRecentMenuOpen(false);
    setPlatformMenuOpen(false);
    setModelMenuOpen(false);
    setWorksDeleteId(null);
    setCoverSource(null);
    setInfoOpen(false);
    setMobilePane('work');
    setAiPaneTab('chat');
    const savedView=session.current.editors?.[attachmentKey];
    setWorkTab(savedView?.tab||'prose');
    setPreviewMode(savedView?.preview||'desktop');
    setAttachOpen(false);
    setAtelier('');setShelfClip('');
    if (!note) setChatCollapsed(false);
    setProseFindOpen(false);
  }, [attachmentKey]);

  useEffect(() => {
    const anyMenuOpen = platformMenuOpen || exportMenuOpen || modelMenuOpen || recentMenuOpen || styleMenuOpen || visMoreOpen || attachOpen || proseFindOpen;
    if (!anyMenuOpen && !note) return;
    const onDown = e => {
      if (platformMenuOpen && platformMenuRef.current && !platformMenuRef.current.contains(e.target)) setPlatformMenuOpen(false);
      if (exportMenuOpen && exportMenuRef.current && !exportMenuRef.current.contains(e.target)) setExportMenuOpen(false);
      if (modelMenuOpen && modelMenuRef.current && !modelMenuRef.current.contains(e.target)) setModelMenuOpen(false);
      if (recentMenuOpen && recentMenuRef.current && !recentMenuRef.current.contains(e.target)) setRecentMenuOpen(false);
      if (styleMenuOpen && styleMenuRef.current && !styleMenuRef.current.contains(e.target)) setStyleMenuOpen(false);
      if (visMoreOpen && visMoreRef.current && !visMoreRef.current.contains(e.target)) setVisMoreOpen(false);
    };
    const onKey = e => {
      if (e.key === 'Escape') {
        setPlatformMenuOpen(false); setExportMenuOpen(false); setModelMenuOpen(false);
        setRecentMenuOpen(false); setStyleMenuOpen(false); setVisMoreOpen(false); setAttachOpen(false); setProseFindOpen(false);
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's' && note && entry?.dirty) {
        e.preventDefault();
        void model.save(note.id).then(ok => ok && onNotify?.(t('toastSaved')));
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'h' && note && workTab === 'prose') {
        e.preventDefault();
        setProseFindOpen(v => !v);
      }
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey); };
  }, [platformMenuOpen, exportMenuOpen, modelMenuOpen, recentMenuOpen, styleMenuOpen, visMoreOpen, attachOpen, proseFindOpen, workTab, note?.id, entry?.dirty]);

  useEffect(() => {
    const fields = [titleInputRef.current, bodyTextareaRef.current].filter(Boolean);
    const fit = () => {
      for (const el of fields) {
        if (!el.clientWidth) continue;
        el.style.height = 'auto';
        el.style.height = el.scrollHeight + 'px';
      }
    };
    fit();
    const sheet = titleInputRef.current?.parentElement;
    if (!sheet || typeof ResizeObserver === 'undefined') return;
    let lastWidth = sheet.clientWidth;
    const observer = new ResizeObserver(() => {
      if (sheet.clientWidth === lastWidth) return;
      lastWidth = sheet.clientWidth;
      fit();
    });
    observer.observe(sheet);
    return () => observer.disconnect();
  }, [note?.title, note?.body, workTab, splitPct, mobilePane, chatCollapsed]);

  const startSplitDrag = e => {
    e.preventDefault();
    const container = studioRef.current;
    if (!container) return;
    setDraggingSplit(true);
    let latestPct = splitPct;
    const onMove = ev => {
      const rect = container.getBoundingClientRect();
      if (!rect.width) return;
      const next = Math.round(((ev.clientX - rect.left) / rect.width) * 100);
      latestPct = Math.min(45, Math.max(23, next));
      setSplitPct(latestPct);
    };
    const onUp = () => {
      setDraggingSplit(false);
      writeLocalVault(DUAL_SPLIT_KEY, latestPct);
      document.removeEventListener('mousemove', onMove);
      document.removeEventListener('mouseup', onUp);
    };
    document.addEventListener('mousemove', onMove);
    document.addEventListener('mouseup', onUp);
  };

  const noteId = note?.id || null;
  const busy = !!state.pending['prose-chat:' + (noteId || 'new')];
  const isProseActive = busy || fetchingUrl;
  const metaBusy = !!state.pending['prose-meta:' + (noteId || 'tmp')];
  const turns = note ? (Array.isArray(note.chatHistory) ? note.chatHistory : []) : pendingTurns;
  const showInflightTurn = !!(note && inflightTurn && inflightTurn.noteId === note.id
    && !(turns.length > 0 && turns[turns.length - 1]?.role === 'user' && turns[turns.length - 1]?.text === inflightTurn.text));
  const displayTurns = showInflightTurn ? [...turns, inflightTurn] : turns;

  useEffect(() => {
    if (logRef.current) logRef.current.scrollTop = logRef.current.scrollHeight;
  }, [displayTurns.length, isProseActive, liveStatus?.phase]);

  useEffect(() => {
    if (!busy) { setLiveStatus(null); return; }
    let cancelled = false;
    const tick = async () => {
      const st = await model.getProseStatus?.(noteId);
      if (!cancelled && st) setLiveStatus(st);
    };
    void tick();
    const timer = setInterval(() => void tick(), 600);
    return () => { cancelled = true; clearInterval(timer); };
  }, [busy, noteId]);

  useEffect(() => {
    if (!isProseActive) { setElapsedSec(0); return; }
    const origin = inflightMeta?.startedAt || (liveStatus?.startedAt ? Date.parse(liveStatus.startedAt) : 0) || Date.now();
    const update = () => setElapsedSec(Math.max(0, Math.floor((Date.now() - origin) / 1000)));
    update();
    const timer = setInterval(update, 1000);
    return () => clearInterval(timer);
  }, [isProseActive, inflightMeta?.startedAt, liveStatus?.startedAt]);

  const textRoute = catalogRoute(state.connectionCatalog, state.settings?.text).selection;
  const catalogProviders = state.connectionCatalog?.providers || [];
  const activeEffort = REASONING_EFFORT_OPTIONS.includes(state.settings?.text?.reasoningEffort) ? state.settings.text.reasoningEffort : 'auto';
  const {options: platformAccounts, account} = deskAccounts(state.accounts, effectivePlatform, note, accountId);
  const memory = Organizer.useMemory(account,effectivePlatform);
  const [remember,setRemember] = useState(false);
  useModalLayoutEffect(()=>{
    if(!note)return;
    const editors=session.current.editors??={};
    const editor=editors[attachmentKey]??={};
    const node=docScrollRef.current,body=bodyTextareaRef.current;
    const top=editor[workTab]||0,inner=editor.bodyTop||0;
    const frame=requestAnimationFrame(()=>{
      if(node)node.scrollTop=top;
      if(body&&workTab==='prose')body.scrollTop=inner;
    });
    return ()=>{
      cancelAnimationFrame(frame);
      editor.tab=workTab;editor.preview=previewMode;
      if(node)editor[workTab]=node.scrollTop;
      if(body&&workTab==='prose')editor.bodyTop=body.scrollTop;
    };
  },[attachmentKey,workTab,previewMode]);
  useEffect(()=>{
    if(!toolRequest||session.current.consumedTool===toolRequest||state.selectedId&&!note)return;
    session.current.consumedTool=toolRequest;
    const {tool}=toolRequest;
    setExportMenuOpen(false);setModelMenuOpen(false);
    if(tool==='memory')setRemember(true);
    else if(tool==='cover'&&note?.body?.trim())setCoverSource(note);
    else if(tool==='info'&&note)setInfoOpen(true);
    else if(['series','shelf','style','compare'].includes(tool))setAtelier(tool);
  },[toolRequest,attachmentKey]);
  const [review,setReview] = useState(null);
  const allRecentNotes = [...state.notes].sort((a, b) => (Date.parse(b.updatedAt) || 0) - (Date.parse(a.updatedAt) || 0)).slice(0, 8);
  const railQueryNorm = worksQuery.trim().toLowerCase();
  const railNotes = [...(state.notes || [])]
    .sort((a, b) => String(b.updatedAt || b.createdAt || '').localeCompare(String(a.updatedAt || a.createdAt || '')))
    .filter(item => {
      if (worksFilter !== 'all' && (item.platform || 'xiaohongshu') !== worksFilter) return false;
      if (!railQueryNorm) return true;
      return `${item.title || ''} ${item.excerpt || ''}`.toLowerCase().includes(railQueryNorm);
    });
  const activeProseNoteIds = new Set(Object.values(state.proseTasks || {}).map(item => item?.noteId).filter(Boolean));
  const isNoteRunning = id => !!(
    id && (
      state.pending?.['prose-chat:' + id]
      || activeProseNoteIds.has(id)
      || (state.runs || []).some(r => r.noteId === id && activeRun(r))
    )
  );
  const formatRailDate = iso => {
    if (!iso) return '';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    const now = new Date();
    if (d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth() && d.getDate() === now.getDate()) {
      return `${t('worksRailToday')} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
    }
    return `${String(d.getMonth() + 1).padStart(2, '0')}/${String(d.getDate()).padStart(2, '0')}`;
  };
  const startEmpty = !note && (showDesk || displayTurns.length === 0) && !isProseActive && !lastChatError;
  const resumeTopic = startEmpty && displayTurns.find(turn => turn.role === 'user')?.text;
  const activeStyle = resolveVisualStyle(note);
  const activeWeChatTheme = resolveWeChatTheme(note?.design?.wechatTheme);
  const activeWeChatFont = resolveWeChatFont(note?.design?.wechatFont);
  const activeWeChatTone = resolveWeChatColorTone(note?.design?.wechatColorTone);
  const activeWeChatEmphasis = resolveWeChatEmphasis(note?.design?.wechatEmphasis);
  const activeWeChatPara = resolveWeChatParagraphStyle(note?.design?.wechatParagraph);
  const activeWeChatScale = note?.design?.fontScale || 'normal';
  const activeVisualStrategy = note?.design?.visualStrategy || 'mixed';
  const wechatViewpoints = React.useMemo(() => (isWeChat && note?.body ? extractWeChatViewpoints(note.body) : []), [isWeChat, note?.body]);
  const activeTextLayout = isWeChat
    ? resolveWeChatLayout(note?.design?.textLayout || draftTextLayout.wechat)
    : resolveXhsTextLayout(note?.design?.textLayout || draftTextLayout.xiaohongshu);
  const textLayoutChoices = isWeChat ? WECHAT_LAYOUTS : XHS_TEXT_LAYOUTS;
  const textLayoutKeyPrefix = isWeChat ? 'wcLayout_' : 'xhsLayout_';
  const updateWeChatDesign = patch => {
    if (!note) return;
    const baseDesign = note.design || defaultWeChatDesign();
    model.change(note.id, { design: { ...baseDesign, ...patch } });
  };
  const enrichWeChatBody = () => {
    if (!note || !isWeChat || !note.body?.trim()) return;
    const nextBody = enrichWeChatBodyDiversity(note.body, { layout: activeTextLayout, colorTone: activeWeChatTone });
    if (nextBody && nextBody !== note.body) {
      model.change(note.id, { body: nextBody });
      onNotify?.(t('toastWeChatLayoutEnriched'));
    } else {
      onNotify?.(t('toastWeChatLayoutAlreadyRich'));
    }
  };
  const insertWeChatSyntax = kind => {
    if (!note) return;
    const el = bodyTextareaRef.current;
    const raw = String(note.body || '');
    const s = el && typeof el.selectionStart === 'number' ? el.selectionStart : raw.length;
    const end = el && typeof el.selectionEnd === 'number' ? el.selectionEnd : raw.length;
    const sel = raw.slice(s, end);
    const needLead = s > 0 && raw[s - 1] !== '\n' ? '\n\n' : '';
    const rep = wcRichSnippet(kind, sel, needLead);
    model.change(note.id, { body: raw.slice(0, s) + rep + raw.slice(end) });
    setTimeout(() => { try { el?.focus(); el?.setSelectionRange(s + rep.length, s + rep.length); } catch {} }, 15);
  };
  const selectTextLayout = (nextLayout, { silent = false } = {}) => {
    const resolved = isWeChat ? resolveWeChatLayout(nextLayout) : resolveXhsTextLayout(nextLayout);
    setDraftTextLayout(prev => ({ ...prev, [effectivePlatform]: resolved }));
    if (note) {
      const baseDesign = note.design || (isWeChat ? defaultWeChatDesign() : defaultVisualDesign(activeStyle.id));
      model.change(note.id, { design: { ...baseDesign, textLayout: resolved } });
    }
    if (!silent) onNotify?.(t('toastTextLayoutSelected'));
  };
  const notePagesList = Array.isArray(note?.pages) ? note.pages : [];
  const formattedXhsBody = useMemo(() => (!isWeChat && note?.body ? formatXiaohongshuBodyByLayout(note.body, activeTextLayout) : ''), [isWeChat, note?.body, activeTextLayout]);
  const wechatImageUrls = useMemo(() => (isWeChat ? buildWeChatImageUrls(notePagesList) : null), [isWeChat, notePagesList]);
  const wechatPreviewHtml = useMemo(() => {
    if (!isWeChat || !note || workTab !== 'preview') return '';
    return renderWeChatArticleHtml(note, {
      themeId: activeWeChatTheme.id,
      layoutId: activeTextLayout,
      account,
      imageUrls: wechatImageUrls,
      includeTitleHeader: true,
      includeDigestBox: true,
    });
  }, [isWeChat, note, workTab, activeWeChatTheme.id, activeTextLayout, account, wechatImageUrls]);
  const applyXhsLayoutToBody = () => {
    if (!note || isWeChat || !note.body?.trim()) return;
    const nextBody = formatXiaohongshuBodyByLayout(note.body, activeTextLayout);
    if (nextBody && nextBody !== note.body) {
      model.change(note.id, { body: nextBody });
      onNotify?.(t('toastTextLayoutApplied'));
    }
  };
  const copyFormattedXhsCopy = async () => {
    if (!note || isWeChat) return;
    const formatted = formatCopyText({ ...note, body: formattedXhsBody || note.body || '' });
    if (!formatted) return;
    try {
      await navigator.clipboard?.writeText(formatted);
      onNotify?.(t('toastFormattedCopied'));
    } catch {}
  };
  const imageApiReady = imageConfigStatus(state.settings).ready;
  const echoAudit = useMemo(() => (note && notePagesList.length > 0 ? auditSlideBodyEcho(note.body || '', notePagesList, effectivePlatform) : null), [note?.body, notePagesList, effectivePlatform]);

  const ensureNativeForAi = async () => {
    if (!note) return false;
    if (!isNativeDesign(note) && !isHybridDesign(note)) {
      model.change(note.id, {
        design: { ...applyVisualStyle(note, activeStyle.id, NATIVE_TEMPLATE), visualStrategy: activeVisualStrategy },
      });
    }
    if (entry?.dirty || !isNativeDesign(note)) {
      const ok = await model.save(note.id);
      if (!ok) return false;
    }
    return true;
  };

  const handleAiPlanVisuals = async () => {
    if (!note || !start || state.pending.start) return;
    if (!(await ensureNativeForAi())) return;
    const started = await start({
      stage: 'design',
      noteId: note.id,
      visualStrategy: activeVisualStrategy,
      ...(isWeChat && wechatViewpoints.length >= 2 ? { pageCount: Math.min(20, 1 + wechatViewpoints.length) } : {}),
      ...(note.accountId ? { accountId: note.accountId } : {}),
    });
    if (started) {
      setWorkTab('visual');
      onNotify?.(t('toastAiDesignStarted'));
      void model.waitAndAdoptRun?.(started.id);
    }
  };

  const handleAiGenerateImages = async (pageId = null) => {
    if (!note || !start || state.pending.start) return;
    if (!imageApiReady) {
      onNotify?.(t('dualImageApiNotReady'), 'warn');
      onSettings?.('image');
      return;
    }
    if (!(await ensureNativeForAi())) return;
    if (entry?.dirty) {
      const ok = await model.save(note.id);
      if (!ok) return;
    }
    const started = await start({
      stage: 'images',
      noteId: note.id,
      ...(pageId ? { pageId } : {}),
      ...(note.accountId ? { accountId: note.accountId } : {}),
    });
    if (started) {
      setWorkTab('visual');
      onNotify?.(t('toastAiImagesStarted'));
    }
  };

  const handleLocalCompose = async (pageId = null) => {
    if (!note || !start || state.pending.start) return;
    if (entry?.dirty) {
      const ok = await model.save(note.id);
      if (!ok) return;
    }
    const started = await start({
      stage: 'compose',
      noteId: note.id,
      ...(pageId ? { pageId } : {}),
      ...(note.accountId ? { accountId: note.accountId } : {}),
    });
    if (started) void model.waitAndAdoptRun?.(started.id);
  };

  const setPageRoleDirect = (idx, nextRole) => {
    if (!note) return;
    const nextPages = notePagesList.map((item, i) => (
      i === idx
        ? {
            ...item,
            role: nextRole,
            ...(nextRole === 'atmosphere' ? { template: 'atmosphere', copy: '' } : (item.template === 'atmosphere' ? { template: nextRole === 'contrast' ? 'comparison' : nextRole === 'diagram' ? 'flow' : nextRole === 'hook-cover' ? 'cover' : 'cards' } : {})),
          }
        : item
    ));
    model.change(note.id, { pages: nextPages });
    onNotify?.(t('toastRoleSwitched', { role: t('visualRole_' + nextRole) }));
  };

  const cyclePageVisualRole = (pg, idx) => {
    if (!note) return;
    const curRole = inferVisualRole(pg, idx, effectivePlatform);
    const nextRole = VISUAL_ROLES[(VISUAL_ROLES.indexOf(curRole) + 1) % VISUAL_ROLES.length];
    setPageRoleDirect(idx, nextRole);
  };

  const switchVisualStrategy = nextStrategy => {
    if (!note) return;
    const baseDesign = note.design || (isWeChat ? defaultWeChatDesign() : defaultVisualDesign());
    model.change(note.id, { design: { ...baseDesign, visualStrategy: nextStrategy } });
    onNotify?.(t('toastStrategySwitched', { name: t('visualStrategy_' + nextStrategy) }));
  };

  const fetchAndRecordUrl = async (targetUrl, currentList) => {
    const clean = String(targetUrl || '').trim().replace(/[),.;!?，。；！？]+$/, '');
    if (!clean) return currentList;
    try {
      const res = await model.fetchReference(clean);
      if (!res || res.error || !res.content) {
        const reason = res?.error?.message || res?.message || t('dualFetchFailedTag');
        onNotify?.(`${t('dualFetchFailedTag')}: ${reason}`, 'warn');
        return [...currentList.filter(s => s.url !== clean), { url: clean, title: clean, ok: false, error: reason }];
      }
      const nextItem = { url: res.finalUrl || clean, title: res.title || clean, content: String(res.content).slice(0, 20000), ok: true };
      return [...currentList.filter(s => s.url !== clean && s.url !== nextItem.url), nextItem];
    } catch (err) {
      const reason = humanizeRpcError(err).message || t('dualFetchFailedTag');
      onNotify?.(`${t('dualFetchFailedTag')}: ${reason}`, 'warn');
      return [...currentList.filter(s => s.url !== clean), { url: clean, title: clean, ok: false, error: reason }];
    }
  };

  const handleFetchSource = async () => {
    const targetUrl = urlInput.trim();
    if (!targetUrl || fetchingUrl) return;
    setFetchingUrl(true);
    try {
      const next = await fetchAndRecordUrl(targetUrl, sources);
      setSources(next);
      if (next.at(-1)?.ok) setUrlInput(current => current === targetUrl ? '' : current);
    } finally {
      setFetchingUrl(false);
    }
  };

  const formatMaterials = list => [
    ...list.filter(s => s.ok && s.content).map(s => `【参考来源：${s.title || s.url} (${s.url})】\n${s.content}`),
    materialsText.trim(),
  ].filter(Boolean).join('\n\n').slice(0, 60000);

  const attachFromShelf = text => {
    const joined = [materialsText,text].filter(Boolean).join('\n\n');
    const total = formatMaterials(sources).length + text.length + 2;
    if (total>60000 || joined.length>60000 || memoryContext(memory.record,'').length+total+2>60000) return false;
    setMaterialsText(joined);
    setChatCollapsed(false); setMobilePane('chat'); setAiPaneTab('chat'); setAttachOpen(true);
    return true;
  };

  const sendMessage = async (rawOverride = null, { modeOverride = null } = {}) => {
    const raw = String(rawOverride !== null ? rawOverride : inputText).trim();
    if (!raw || busy || fetchingUrl) return;
    if (!note) setShowDesk?.(false);
    if (raw.startsWith('/') && onExecuteSlash) {
      if (rawOverride === null) setInputText('');
      await onExecuteSlash(raw);
      return;
    }
    if (rawOverride === null) setInputText('');
    setAttachOpen(false);
    setPlatformMenuOpen(false);
    setModelMenuOpen(false);
    setLastChatError(null);

    let resolvedSources = sources;
    const inlineUrls = Array.from(new Set((raw.match(/https?:\/\/[^\s"'<>]+/gi) || []).map(u => u.replace(/[),.;!?，。；！？]+$/, ''))))
      .filter(u => !resolvedSources.some(s => s.url === u))
      .slice(0, 3);
    const activeMode = modeOverride || chatMode;
    const optimisticUser = {
      id: 'tmp-u-' + Date.now(), role: 'user', kind: 'discuss', text: raw,
      createdAt: new Date().toISOString(),
    };
    setInflightMeta({ id: optimisticUser.id, startedAt: Date.now(), liveSearch, urlCount: inlineUrls.length, noteId: note?.id || null });
    if (note) setInflightTurn({ ...optimisticUser, noteId: note.id });
    else setPendingTurns?.(prev => [...prev, optimisticUser]);

    try {
      if (inlineUrls.length && typeof model.fetchReference === 'function') {
        setFetchingUrl(true);
        try {
          for (const u of inlineUrls) resolvedSources = await fetchAndRecordUrl(u, resolvedSources);
          setSources(resolvedSources);
        } finally {
          setFetchingUrl(false);
        }
      }

      const okSourceBadges = resolvedSources.filter(s => s.ok).map(s => ({ url: s.url, title: s.title || s.url }));
      if (okSourceBadges.length) {
        if (note) setInflightTurn(prev => (prev ? { ...prev, sources: okSourceBadges } : prev));
        else setPendingTurns?.(prev => prev.map((item, i) => (i === prev.length - 1 && item.id === optimisticUser.id ? { ...item, sources: okSourceBadges } : item)));
      }
      const historyPayload = turns.slice(-16).map(item => ({
        role: item.role, content: String(item.text || '').slice(0, 4000),
        ...(item.sources?.length ? { sources: item.sources } : {}),
      }));
      const range = selectionRangeRef.current;
      const validRange = range && selectionText && note?.body?.slice(range.start, range.end) === selectionText;
      const res = await model.proseChat({
        ...(note ? { noteId: note.id } : {}),
        platform: effectivePlatform,
        ...(account ? { accountId: account.id } : {}),
        currentTitle: note?.title || '',
        currentBody: note?.body || '',
        instruction: raw,
        materials: memoryContext(memory.record,formatMaterials(resolvedSources)),
        ...(validRange ? { selection: selectionText, selectionRange: range } : {}),
        ...(note ? { baseRevision: note.revision } : {}),
        applyToNote: true,
        ...(resolvedSources.length ? { sourceMeta: resolvedSources.map(s => ({ url: s.url.slice(0, 2048), title: String(s.title || s.url).slice(0, 300), ok: s.ok, ...(s.error ? { error: String(s.error).slice(0, 500) } : {}) })) } : {}),
        liveSearch,
        mode: activeMode,
        voiceStyleHint: getTextLayoutPromptHint(effectivePlatform, activeTextLayout),
        history: historyPayload,
      });
      if (res?.cancelled) {
        if (rawOverride === null) updateBuffer(prev => ({text: prev.text || inputText}));
        if (!note) setPendingTurns?.(prev => prev.filter(item => item.id !== optimisticUser.id));

        onNotify?.(t('toastProseCancelled'), 'warn');
        return;
      }
      if (!res || res.error) {
        const msg = res?.error?.message || t('error', { message: 'failed' });
        if (!note) setPendingTurns?.(prev => prev.filter(turn => turn.id !== optimisticUser.id));
        if (rawOverride === null) updateBuffer(prev => ({text: prev.text || inputText}));
        if (activeAttachmentKey.current === attachmentKey) setLastChatError({ message: msg, prompt: raw, noteId: note?.id || null });
        onNotify?.(msg, 'error');
        return;
      }
      if (!note && res.created) {
        setPendingTurns?.(prev => prev.some(turn => turn.id === optimisticUser.id) ? [] : prev);
        setComposerCache(prev => {
          const next = { ...prev, [res.note.id]: { sources: resolvedSources, materials: materialsText } };
          delete next[attachmentKey];
          return next;
        });
      } else if (!note && Array.isArray(res.turns) && res.turns.length) {
        setPendingTurns?.(prev => prev.some(turn => turn.id === optimisticUser.id)
          ? [...prev.filter(turn => turn.id !== optimisticUser.id), ...res.turns] : prev);
      }
      if (res.conflict) {
        setConflictDraft({
          noteId: note?.id,
          ...(res.action === 'pages' ? { pages: res.pages } : {
            title: res.title || note?.title || '', body: res.body ?? '',
            digest: res.digest || '', topics: res.topics || [],
          }),
          truncated: !!res.truncated,
          summary: res.reply || t('dualConflictBadge'),
        });
        setShowConflictPreview(!!res.truncated);
        onNotify?.(t(res.truncated ? 'dualTruncatedCandidate' : 'dualConflictTitle'), 'warn');
        return;
      }
      if (res.action === 'patch-conflict') {
        onNotify?.(t('dualPatchConflictNote'), 'warn');
        return;
      }
      if (res.action === 'pages' && res.applied && res.note) {
        if (model.getSnapshot().selectedId === res.note.id) {
          setWorkTab('prose');
          setMobilePane('work');
        }
        const targetPage = res.composeTarget !== 'all' ? res.composeTarget : null;
        const eligible = selectRenderPages(res.note, 'compose', { missingOnly: true });
        if (start && eligible.some(page => !targetPage || page.id === targetPage)) {
          const started = await start({
            stage: 'compose',
            noteId: res.note.id,
            ...(targetPage ? { pageId: targetPage } : { missingOnly: true }),
            ...(res.note.accountId ? { accountId: res.note.accountId } : {}),
          });
          if (started) void model.waitAndAdoptRun?.(started.id);
        }
        onNotify?.(t('toastDualPagesUpdated', { count: (res.changedPageIds || res.pages || []).length }));
        return;
      }
      if (res.applied) {
        setSelectionText('');
        selectionRangeRef.current = null;
        if (workTab !== 'prose') setWorkTab('prose');
        onNotify?.(t(note ? 'toastProseUpdated' : 'toastProseWritten'));
      }
    } finally {
      setInflightTurn(prev => prev?.id === optimisticUser.id ? null : prev);
      setInflightMeta(prev => prev?.id === optimisticUser.id ? null : prev);
    }
  };

  const adoptTurnToBody = async turnText => {
    const raw = String(turnText || '').trim();
    if (!raw) return;
    const parsed = parseMarkdownImport(raw, note?.title || '') || { title: note?.title || '', body: raw, topics: [] };
    const updated = await model.applyProseDraft(note?.id || null, {
      platform: effectivePlatform,
      accountId: account?.id,
      title: parsed.title || note?.title || '',
      body: parsed.body || raw,
      ...(parsed.digest ? { digest: parsed.digest } : {}),
      ...(parsed.topics?.length ? { topics: parsed.topics } : {}),
      history: turns,
    });
    if (updated) {
      if (!note) setPendingTurns?.([]);
      onNotify?.(t('toastProseAdoptedReply'));
    }
  };

  const downloadWorkZip = async () => {
    if (!note) return;
    if (!await model.save(note.id)) {
      onNotify?.(t('dualExportSaveFirst'), 'warn');
      return;
    }
    const saved = model.getSnapshot().drafts[note.id]?.note;
    if (!saved || !hasFinishedPages(saved)) {
      onNotify?.(t('dualExportImagesPending'), 'warn');
      return;
    }
    const link = document.createElement('a');
    link.href = exportUrl(saved.id);
    link.download = `${(saved.title || 'studio-note').slice(0, 32)}.zip`;
    document.body.appendChild(link);
    try { link.click(); } finally { link.remove(); }
  };

  const handleBodySelect = e => {
    const el = e.target;
    if (!el || typeof el.selectionStart !== 'number') return;
    const s = el.selectionStart, end = el.selectionEnd;
    if (end - s >= 4) {
      selectionRangeRef.current = { start: s, end: Math.min(end, s + 12000) };
      setSelectionText(el.value.slice(s, selectionRangeRef.current.end));
    } else if (selectionText) {
      selectionRangeRef.current = null;
      setSelectionText('');
    }
  };

  const previewSelection = async instruction => {
    const range = selectionRangeRef.current;
    const body = note?.body;
    if (!range || !body || busy || body.slice(range.start,range.end)!==selectionText) return;
    const res = await model.proseChat({
      noteId: note.id, accountId:account?.id, platform:effectivePlatform,
      currentTitle:note.title,currentBody:body, selection:selectionText,selectionRange:range,
      mode:'write', instruction, applyToNote:false, materials:memoryContext(memory.record,formatMaterials(sources))
    });
    if (res?.cancelled || activeAttachmentKey.current!==note.id) return;
    const edit = reviewedEdit(body,range,res);
    if (!edit) return onNotify?.(res?.error?.message||t('orgInvalid'),'warn');
    setReview(edit);
  };
  const acceptSelection = draft => {
    if (model.getSnapshot().drafts[note.id]?.note.body!==review.body) {
      setReview(null);
      return onNotify?.(t('orgChanged'),'warn');
    }
    const {start,end}=review.range;
    model.change(note.id,{body:review.body.slice(0,start)+draft+review.body.slice(end)});
    setReview(null);
    setSelectionText('');
    selectionRangeRef.current=null;
  };

  const applySelectionFormat = kind => {
    if (!note) return;
    const range = selectionRangeRef.current;
    const bodyVal = note.body || '';
    if (!range || range.end <= range.start || range.end > bodyVal.length) return;
    const selected = bodyVal.slice(range.start, range.end);
    let wrapped;
    if (kind === 'bold') {
      wrapped = selected.startsWith('**') && selected.endsWith('**') ? selected.slice(2, -2) : `**${selected}**`;
    } else if (kind === 'hl') {
      wrapped = selected.startsWith('==') && selected.endsWith('==') ? selected.slice(2, -2) : `==${selected}==`;
    } else if (kind === 'ul') {
      wrapped = selected.startsWith('++') && selected.endsWith('++') ? selected.slice(2, -2) : `++${selected}++`;
    } else if (kind.startsWith('color:')) {
      const tok = kind.slice(6);
      wrapped = `{${tok}|${selected}}`;
    } else {
      wrapped = selected.split('\n').map(l => (l.startsWith('> ') ? l.slice(2) : `> ${l}`)).join('\n');
    }
    const nextBody = bodyVal.slice(0, range.start) + wrapped + bodyVal.slice(range.end);
    model.change(note.id, { body: nextBody });
    setSelectionText('');
    selectionRangeRef.current = null;
  };

  const switchModelRoute = async ({ provider = '', modelId = '', effort = null, label = '', target = modelMenuRole } = {}) => {
    if (typeof model.saveSettings !== 'function') {
      setModelMenuOpen(false);
      onSettings?.('text');
      return;
    }
    const routePatch = effort !== null
      ? { reasoningEffort: effort }
      : { provider, model: modelId };
    const saved = await model.saveSettings(target === 'review' ? { review: routePatch } : { text: routePatch });
    setModelMenuOpen(false);
    if (saved) {
      onNotify?.(t('toastModelSwitched', { name: label || modelId || t(target === 'review' ? 'dualReviewFollowWriting' : 'dualFollowDefaultModel') }));
    } else {
      const errCode = model.getSnapshot?.().settingsError?.code;
      onNotify?.(t(errCode === 'host-reload-required' ? 'settingsHostReloadNeeded' : 'settingsSaveFailed'), 'error');
    }
  };

  const jumpToHeading = hd => {
    const ta = bodyTextareaRef.current;
    const sc = docScrollRef.current;
    if (!ta || !sc) return;
    ta.focus();
    ta.setSelectionRange(hd.offset, hd.offset);
    const ratio = (note?.body?.length || 1) > 0 ? hd.offset / note.body.length : 0;
    sc.scrollTo({ top: Math.max(0, ta.offsetTop + ta.scrollHeight * ratio - 90), behavior: 'smooth' });
  };

  const safeSlug = (note?.title || 'slide').replace(/[\\/:*?"<>|]/g, '').slice(0, 24) || 'slide';
  const notePages = Array.isArray(note?.pages) ? note.pages : [];
  const heroPage = notePages[0]?.assetId ? notePages[0] : null;
  const visualIndex = Math.min(Math.max(0, activeSlide), notePages.length - 1);
  const attachHasContent = attachOpen || sources.length > 0 || !!materialsText.trim() || liveSearch || !!urlInput;
  const docCharCount = textCount(note?.body || '');
  const readMinutes = Math.max(1, Math.round(docCharCount / 400));
  const docHeadings = note ? extractDocHeadings(note.body || '') : [];
  const showFollowups = !!(note && !busy && !selectionText && !attachOpen && turns.length > 0 && turns.length <= 6);

  const activeNoteRuns = (state.runs || [])
    .filter(r => (activeRun(r) || r.status === 'awaiting-confirm') && (!note || !r.noteId || r.noteId === note.id))
    .map(r => state.runDetails?.[r.id] || r);

  const liveActivePhase = fetchingUrl
    ? 'fetching'
    : (liveStatus?.phase || (inflightMeta?.liveSearch ? 'searching' : 'generating'));
  const liveHasFetch = fetchingUrl || (inflightMeta?.urlCount || 0) > 0;
  const liveHasSearch = !!(inflightMeta?.liveSearch || liveStatus?.liveSearch);
  const liveModelName = liveStatus?.model || textRoute?.model || t('defaultModel');
  const liveSteps = [
    { key: liveHasFetch ? 'fetching' : 'context', label: t(liveHasFetch ? 'dualStepFetch' : 'dualStepContext') },
    ...(liveHasSearch ? [{ key: 'searching', label: t('dualStepSearch') }] : []),
    { key: 'generating', label: t('dualStepGenerate'), detail: liveModelName },
    { key: 'applying', label: t('dualStepApply') },
  ];
  const matchedStepIdx = liveSteps.findIndex(st => st.key === liveActivePhase || (liveActivePhase === 'context' && st.key === 'fetching'));
  const activeStepIdx = matchedStepIdx >= 0 ? matchedStepIdx : Math.min(liveSteps.length - 1, liveHasSearch ? 2 : 1);
  const activeStepHeadline = fetchingUrl
    ? t('dualAutoFetchingUrl')
    : liveActivePhase === 'context'
      ? t('dualStatusContext')
      : liveActivePhase === 'searching'
        ? t('dualStatusSearching')
        : liveActivePhase === 'applying'
          ? t('dualStatusApplying')
          : t('dualStatusGenerating');
  const formatElapsed = sec => {
    const s = Math.max(0, Math.floor(sec || 0));
    return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
  };
  const elapsedLabel = formatElapsed(elapsedSec);
  const stepRatioText = t('dualLiveStepRatio', { current: activeStepIdx + 1, total: liveSteps.length });

  const openChat = () => {
    setChatCollapsed(false);
    setMobilePane('chat');
    requestAnimationFrame(() => chatInputRef.current?.focus());
  };
  const recentRuns = note
    ? state.runs.filter(r => r.noteId === note.id && r.stage !== 'account').slice(0, 8)
    : state.runs.filter(r => r.stage !== 'account').slice(0, 8);
  const activeRunsCount = recentRuns.filter(r => activeRun(r) || r.status === 'awaiting-confirm').length;
  const totalChatBadge = displayTurns.length + chatLog.length;
  const chatPane = h('section', { key: 'chat', className: c('dual-chat-pane') + (note && mobilePane !== 'chat' ? ' ' + c('dual-hidden-mobile') : '') },
    startEmpty ? h(Desk.Heading,{t})
      : h('header', { className: c('dual-chat-head') },
      h('div', { className: c('dual-chat-head-left') },
        !note && h('button', {
          type: 'button', className: c('desk-back'), onClick: onHome, disabled: busy,
          title: t('deskBack'), 'aria-label': t('deskBack'),
        }, h(Icon, {kind:'back',size:16})),
        note && !worksRailOpen && h('button', {
          type: 'button',
          className: c('works-rail-toggle'),
          title: t('worksRailToggleOpen'),
          'aria-label': t('worksRailToggleOpen'),
          onClick: () => toggleWorksRail(true),
        }, h(Icon, { kind: 'panel', size: 14 })),
        h('h2', { className: c('dual-pane-title') }, t('dualChatHeading')),
        account && h('span', { className: c('dual-chat-account-tag') }, account.name)),
      h('div', { className: c('dual-chat-head-right') },
        !worksRailOpen && allRecentNotes.length > 0 && h('div', { className: c('dual-recent-wrap'), ref: recentMenuRef },
          h('button', {
            type: 'button',
            className: c('dual-recent-btn'),
            'aria-expanded': recentMenuOpen,
            onClick: () => setRecentMenuOpen(v => !v),
          }, h('span', null, t('dualRecentWorksBtn')), h(Icon, { kind: 'down', size: 12 })),
          recentMenuOpen && h('div', { className: c('dual-recent-menu'), role: 'menu' },
            h('button', {
              type: 'button', className: c('topbar-more-item'),
              onClick: () => { setRecentMenuOpen(false); onSelectNote?.(null); },
            }, h(Icon, { kind: 'plus', size: 13 }), h('span', null, t('navNewChat'))),
            h('div', { className: c('topbar-more-divider') }),
            ...allRecentNotes.map(item => h('button', {
              type: 'button', key: item.id,
              className: c('dual-recent-item') + (note?.id === item.id ? ' ' + c('dual-recent-active') : ''),
              onClick: () => { setRecentMenuOpen(false); onSelectNote?.(item.id); },
            },
              h(Icon, { kind: item.platform === 'wechat' ? 'wechat' : 'images', size: 13 }),
              h('span', null, item.title || t('untitled')))))),
        chatLog.length > 0 && setChatLog && h('button', {
          type: 'button',
          className: c('icon-btn'),
          title: t('copilotClearChat'),
          'aria-label': t('copilotClearChat'),
          onClick: () => setChatLog([]),
        }, h(Icon, { kind: 'trash', size: 12 })),
        note && h('button', {
          type: 'button',
          className: c('dual-collapse-btn'),
          title: t('aiAssistantCollapseBtn'),
          'aria-label': t('aiAssistantCollapseBtn'),
          onClick: () => setChatCollapsed(true),
        }, h(Icon, { kind: 'left', size: 13 }), h('span', null, t('aiAssistantCollapseBtn'))))),

    !startEmpty && h('div', { className: c('dual-chat-tabs'), role: 'tablist', 'aria-label': t('dualChatHeading') },
      h('button', {
        type: 'button', role: 'tab',
        'aria-selected': aiPaneTab === 'chat',
        className: c('dual-chat-tab') + (aiPaneTab === 'chat' ? ' ' + c('dual-chat-tab-active') : ''),
        onClick: () => setAiPaneTab('chat'),
      }, h(Icon, { kind: 'comment', size: 13 }), h('span', null, t('copilotTabChat')), totalChatBadge > 0 && h('small', null, totalChatBadge)),
      h('button', {
        type: 'button', role: 'tab',
        'aria-selected': aiPaneTab === 'context',
        className: c('dual-chat-tab') + (aiPaneTab === 'context' ? ' ' + c('dual-chat-tab-active') : ''),
        onClick: () => setAiPaneTab('context'),
      }, h(Icon, { kind: 'tasks', size: 13 }), h('span', null, t('copilotTabContext')),
        activeRunsCount > 0 ? h('span', { className: c('tab-count') }, activeRunsCount) : recentRuns.length > 0 && h('small', null, recentRuns.length))),

    !startEmpty && aiPaneTab === 'context' && h('div', { className: c('dual-chat-log') },
      note
        ? h(React.Fragment, null,
            (note.idea || account) && h('div', { className: c('brief-bubble') },
              h('div', { className: c('row') }, h('strong', null, t('currentBrief')), account && h('span', { className: c('badge') }, account.name)),
              note.idea && h('p', null, note.idea)),
            h('div', { className: c('quick-stage-box') },
              h('small', null, t('quickStagesLabel')),
              h(Button,{small:true,subtle:true,onClick:()=>setAtelier('style')},h(Icon,{kind:'studio',size:13}),t('qaStyle')),
              h('div', { className: c('quick-stage-grid') },
                h(Button, { small: true, subtle: true, disabled: state.pending.start, onClick: () => void onExecuteSlash?.('/draft') }, h(Icon, { kind: 'text', size: 13 }), t('aiDraft')),
                h(Button, { small: true, subtle: true, disabled: state.pending.start, onClick: () => void onExecuteSlash?.('/design') }, h(Icon, { kind: 'design', size: 13 }), t('aiDesign')),
                isEditorialDesign(note) && note.pages.length > 0 && h(Button, { small: true, subtle: true, disabled: state.pending.start, onClick: () => void onExecuteSlash?.('/render') }, h(Icon, { kind: 'images', size: 13 }), t('editorialAll')),
                h(Button, { small: true, subtle: true, disabled: state.pending.start, onClick: () => void onExecuteSlash?.('/review') }, h(Icon, { kind: 'review', size: 13 }), t('aiReview')))))
        : h('p', { className: c('muted') }, t('copilotNoHistory')),
      recentRuns.length > 0 && h('div', { className: c('activity-stream') },
        h('small', null, t('activityLogTitle')),
        ...recentRuns.map(run => h('div', { key: run.id, className: c('activity-row') },
          h('button', { type: 'button', className: c('activity-item') + (candidate?.id === run.id ? ' ' + c('task-pill-active') : ''), onClick: () => onSelectRun?.(run.id) },
            h('span', { className: c('activity-check') + ' ' + c('status-' + run.status) }, run.status === 'completed' ? h(Icon, { kind: 'check', size: 11 }) : h('i', { className: c('conn-dot') + ' ' + c('dot-' + run.status) })),
            h('div', { className: c('activity-copy') },
              h('strong', null, t(stageKey[run.stage] || run.stage)),
              h('small', null, run.adopted ? t('adopted') : t(run.status), ' · ', new Date(run.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }))),
            h(Icon, { kind: 'arrow', size: 12 })),
          !activeRun(run) && run.status !== 'awaiting-confirm' && h(RunDeleteButton, { run, state, model, t, compact: true }))))),

    h('div', { className: c('dual-chat-log'), ref: logRef, hidden: startEmpty || aiPaneTab !== 'chat' },
      displayTurns.length === 0 && chatLog.length === 0 && !isProseActive && !lastChatError
        ? !startEmpty && h('div',{className:c('desk-assistant')},
            h('p', { className: c('studio-chat-empty') }, t('studioChatEmpty')),
            h(Desk.ToolStrip,{t,open:setAtelier,compact:true}))
        : h(React.Fragment, null,
            ...displayTurns.map((turn, idx) => {
              const isUser = turn.role === 'user';
              const turnSources = Array.isArray(turn.sources) ? turn.sources : (Array.isArray(turn.sourceMeta) ? turn.sourceMeta.filter(s => s.ok) : []);
              const hasReceipt = !isUser && !turn.truncated && ['write', 'draft', 'patch', 'pages'].includes(turn.kind);
              const canContinueDraft = note && turn.kind === 'draft' && turn.truncated;
              const canUseReply = turn.kind === 'discuss' && String(turn.text || '').trim().length >= 16;
              const hasAssistantActions = !isUser && !busy && (canContinueDraft || canUseReply);
              return h('div', {
                key: turn.id || idx,
                className: c('dual-msg-row') + ' ' + c(isUser ? 'dual-msg-user' : 'dual-msg-assistant'),
              },
                h('span', { className: c('dual-avatar') + ' ' + c(isUser ? 'dual-avatar-user' : 'dual-avatar-ai'), 'aria-hidden': true },
                  h(Icon, { kind: isUser ? 'user' : 'bot', size: 15 })),
                h('div', {
                  className: c('dual-bubble') + ' ' + c(isUser ? 'dual-bubble-user' : turn.kind === 'patch-conflict' ? 'dual-bubble-conflict' : 'dual-bubble-assistant'),
                },
                  turnSources.length > 0 && h('div', { className: c('dual-bubble-refs') },
                    ...turnSources.slice(0, 3).map((src, sIdx) => h('span', { key: src.url || sIdx, className: c('dual-bubble-ref-pill'), title: src.error || src.url || '' },
                      h(Icon, { kind: 'paperclip', size: 11 }),
                      h('span', null, src.ok === false ? t('dualFetchFailedTag') : (src.title || t('dualRefChipLabel')))))),
                  isUser
                    ? h('div', { className: c('dual-turn-body') }, turn.text)
                    : renderChatMarkdown(turn.text),
                  hasReceipt && h('div', { className: c('dual-receipt') },
                    h('span', { className: c('dual-receipt-ok') },
                      h(Icon, { kind: 'check', size: 12 }),
                      h('span', null, t(turn.kind === 'pages' ? 'dualReceiptPages' : turn.kind === 'patch' ? 'dualReceiptPatch' : 'dualReceiptWrite'))),
                    turn.kind === 'pages'
                      ? h('button', { type: 'button', className: c('dual-inline-link'), onClick: () => { setWorkTab('visual'); setMobilePane('work'); } }, t('dualReceiptJumpMedia'))
                      : (entry?.canUndo && h('button', { type: 'button', className: c('dual-inline-link'), onClick: () => model.undo(note.id) }, t('undo')))),
                  isUser && !busy && h('div', { className: c('dual-bubble-actions-quiet') },
                    h('button', { type: 'button', className: c('dual-inline-link'), onClick: () => setInputText(turn.text) }, t('dualResendPrompt'))),
                  !isUser && !busy && String(turn.text || '').trim() && h('div', { className: c('dual-bubble-actions-quiet') },
                    h('button', {
                      type: 'button',
                      className: c('dual-inline-link'),
                      onClick: async () => {
                        try {
                          await navigator.clipboard.writeText(String(turn.text || ''));
                          onNotify?.(t('toastCopied'));
                        } catch {
                          onNotify?.(t('copyFailed'), 'error');
                        }
                      },
                    }, t('copyReplyBtn'))),
                  hasAssistantActions && h('div', { className: c('dual-turn-actions') },
                    canContinueDraft && h(Button, { small: true, primary: true, onClick: () => void sendMessage(t('dualContinuePromptText'), { modeOverride: 'write' }) }, h(Icon, { kind: 'arrow', size: 12 }), t('dualContinueTruncated')),
                    canUseReply && h(React.Fragment, null,
                      h(Button, { small: true, subtle: true, onClick: () => void adoptTurnToBody(turn.text) }, h(Icon, { kind: 'check', size: 12 }), t('proseAdoptReplyBtn')),
                      h(Button, { small: true, subtle: true, onClick: () => void sendMessage(t('proseWriteFromDiscussPrompt'), { modeOverride: 'write' }) }, h(Icon, { kind: 'spark', size: 12 }), t('proseWriteFromReplyBtn'))))));
            }),
            isProseActive && (() => {
              const proseHealth = classifyTaskHealth({
                _liveProse: true,
                status: 'running',
                mode: inflightMeta?.mode || 'write',
                phase: liveActivePhase === 'searching' ? 'search' : liveActivePhase === 'applying' ? 'save' : liveActivePhase === 'generating' ? 'generate' : 'context',
                stepIndex: activeStepIdx + 1,
                totalSteps: liveSteps.length,
                provider: liveStatus?.provider || textRoute?.provider || '',
                model: liveModelName,
                startedAt: liveStatus?.startedAt || (Date.now() - elapsedSec * 1000),
                updatedAt: liveStatus?.updatedAt || liveStatus?.startedAt || (Date.now() - elapsedSec * 1000),
              });
              return h('div', { className: c('dual-msg-row') + ' ' + c('dual-msg-assistant') + ' ' + c('dual-msg-live') },
                h('span', { className: c('dual-avatar') + ' ' + c('dual-avatar-ai') + ' ' + c('dual-avatar-live'), 'aria-hidden': true },
                  h(Icon, { kind: 'bot', size: 15 })),
                h('div', { className: c('dual-live-card'), role: 'status', 'aria-live': 'polite' },
                  h('div', { className: c('dual-live-head') },
                    h('div', { className: c('dual-live-title') },
                      h(TrafficLight, { light: proseHealth.light, variant: 'dot', title: t('trafficReason_' + proseHealth.reason.replace(/-/g, '_')) }),
                      h('strong', null, liveSteps[activeStepIdx]?.label || t('dualLiveCardTitle'))),
                    h('div', { className: c('dual-live-badges') },
                      h(TrafficLight, { light: proseHealth.light, variant: 'pill', label: t('trafficLight_' + proseHealth.light) }),
                      h('span', { className: c('dual-live-step-pill') }, stepRatioText),
                      h('span', { className: c('dual-live-timer') }, elapsedLabel),
                      busy && h('button', {
                        type: 'button', className: c('dual-live-stop'),
                        onClick: () => void model.cancelProseChat(noteId),
                      }, t('proseStopBtn')))),
                  h('div', { className: c('dual-live-meta') },
                    h('span', { className: c('dual-live-model') },
                      h(Icon, { kind: 'cube', size: 12 }),
                      h('span', null, liveModelName)),
                    h('small', null, activeStepHeadline)),
                  proseHealth.light === 'red' && h('p', { className: c('task-health-stall') }, t('taskStallHint')),
                  h('ol', { className: c('dual-live-stepper') },
                    ...liveSteps.map((st, sIdx) => {
                      const stState = sIdx < activeStepIdx ? 'done' : sIdx === activeStepIdx ? 'active' : 'pending';
                      return h('li', {
                        key: st.key,
                        className: c('dual-step-item') + ' ' + c('dual-step-' + stState),
                      },
                        h('span', { className: c('dual-step-dot'), 'aria-hidden': true },
                          stState === 'done' ? h(Icon, { kind: 'check', size: 11 }) : stState === 'active' ? h('i', { className: c('pulse-dot') }) : null),
                        h('span', null, st.label),
                        st.detail && h('small', { className: c('dual-step-detail') }, st.detail));
                    })),
                  h('div', { className: c('dual-live-progress-track'), 'aria-hidden': true },
                    h('div', { className: c('dual-live-progress-fill') }))));
            })(),
            !isProseActive && lastChatError && (!note || lastChatError.noteId === note.id) && h('div', { className: c('dual-chat-error'), role: 'alert' },
              h('p', null, lastChatError.message),
              h('div', { className: c('actions') },
                h(Button, { small: true, primary: true, onClick: () => void sendMessage(lastChatError.prompt) }, t('dualChatErrorRetry')),
                h(Button, { small: true, subtle: true, onClick: () => setLastChatError(null) }, t('dismiss')))),
            chatLog.length > 0 && h('div', { className: c('chat-timeline') },
              ...chatLog.map(turn => {
                const tracked = turn.extra?.kind === 'run-track' ? (state.runDetails[turn.extra.runId] || state.runs.find(r => r.id === turn.extra.runId)) : null;
                const bodyLen = tracked?.result?.body ? Array.from(tracked.result.body).length : 0;
                const trackedImgs = tracked ? imageResultPages(tracked) : [];
                const imgPages = trackedImgs.length;
                const trackedTitles = tracked?.status === 'completed' && Array.isArray(tracked.result?.titles) ? tracked.result.titles.filter(Boolean).slice(0, 4) : [];
                return h('div', { key: turn.id, className: c('chat-turn') },
                  h('div', { className: c('chat-user-msg') }, turn.user),
                  h('div', { className: c('chat-bot-msg') },
                    ...turn.results.map((line, i) => h('p', { key: i }, line)),
                    tracked && h(React.Fragment, null,
                      trackedImgs.length > 0 && h('div', { className: c('copilot-thumb-strip') },
                        ...trackedImgs.slice(0, 4).map((pg, idx) => h('img', { key: pg.id || idx, src: assetUrl(pg.assetId || pg.rawAssetId), alt: '', loading: 'lazy' }))),
                      trackedTitles.length > 0 && note && h('div', { className: c('copilot-inline-card') },
                        h('small', null, t('copilotTitlePick')),
                        h('div', { className: c('chip-row') },
                          ...trackedTitles.map((tt, idx) => h('button', {
                            type: 'button', key: idx, className: c('quick-chip'),
                            onClick: () => { model.change(note.id, { title: tt }); onNotify?.(t('toastTitleAdopted')); },
                          }, tt)))),
                      h('div', { className: c('actions') },
                        h('span', { className: c('badge') + ' ' + c('status-' + tracked.status) },
                          tracked.adopted ? t('adopted')
                            : activeRun(tracked) ? `${t(tracked.status)} · ${Math.round(tracked.progress || 0)}%`
                            : tracked.status === 'completed' && bodyLen ? `${t('completed')} · ${bodyLen} 字`
                            : tracked.status === 'completed' && imgPages ? `${t('completed')} · ${imgPages} 张成图`
                            : t(tracked.status)),
                        tracked.status === 'failed' && tracked.error?.message && h('small', { className: c('error') }, tracked.error.message),
                        h(Button, { small: true, subtle: true, onClick: () => onSelectRun?.(tracked.id) }, t('inspectRun')),
                        tracked.status === 'completed' && !tracked.adopted && !tracked.writing?.report?.local?.issues?.some(i => i.severity === 'block') && h(Button, { small: true, primary: true, disabled: !!state.pending['adopt:' + tracked.id], onClick: () => void onAdoptRun?.(tracked.id) }, t(imgPages ? 'imageResultAdopt' : 'adopt')),
                        !tracked.adopted && !activeRun(tracked) && setChatLog && h(Button, {
                          small: true, subtle: true,
                          disabled: !!state.pending['delete-run:' + tracked.id],
                          onClick: () => {
                            setChatLog(prev => prev.filter(item => item.id !== turn.id));
                            void model.deleteRun?.(tracked.id, { discardOutput: true });
                            onNotify?.(t('copilotCandidateDiscarded'));
                          },
                        }, t('copilotDiscardBtn')),
                        tracked.adopted && note && state.drafts[note.id]?.canUndo && h(Button, { small: true, subtle: true, onClick: () => { model.undo(note.id); } }, h(Icon, { kind: 'undo', size: 11 }), t('copilotUndoAdopted')))),
                    turn.extra?.kind === 'seo-card' && h('div', { className: c('copilot-inline-card') },
                      h('div', { className: c('row') },
                        h('strong', null, t('seoPassedCount', { passed: turn.extra.passed, total: turn.extra.total })),
                        h('small', null, `${turn.extra.broad}/${turn.extra.niche}/${turn.extra.series}`)),
                      note && Array.isArray(turn.extra.recommendedTags) && turn.extra.recommendedTags.length > 0 && h('div', { className: c('chip-row') },
                        ...turn.extra.recommendedTags.map(tag => {
                          const exists = (note.topics || []).includes(tag);
                          return h('button', {
                            type: 'button', key: tag,
                            className: c('quick-chip') + (exists ? ' ' + c('chip-active') : ''),
                            disabled: exists,
                            onClick: () => { model.change(note.id, { topics: [...new Set([...(note.topics || []), tag])] }); onNotify?.(t('toastSeoTagAdded', { tag })); },
                          }, exists ? '✓ #' : '+ #', tag);
                        }))),
                    turn.extra?.kind === 'comment-card' && h('div', { className: c('copilot-inline-card') },
                      h('p', { className: c('copilot-quote') }, turn.extra.pinned),
                      h('div', { className: c('actions') },
                        h(Button, {
                          small: true, subtle: true,
                          onClick: async () => { try { await navigator.clipboard?.writeText(turn.extra.pinned); onNotify?.(t('toastCommentCopied')); } catch {} },
                        }, h(Icon, { kind: 'copy', size: 12 }), t('copilotCopyPinned')))),
                    turn.extra?.kind === 'confirm-delete-note' && setChatLog && h('div', { className: c('actions') },
                      h(Button, { small: true, className: c('danger-btn'), onClick: async () => { await model.deleteNote(turn.extra.noteId, turn.extra.revision); setChatLog([]); } }, h(Icon, { kind: 'trash', size: 12 }), t('deleteNoteConfirm')),
                      h(Button, { small: true, subtle: true, onClick: () => setChatLog(prev => prev.map(item => item.id === turn.id ? { ...item, extra: null, results: ['已取消删除'] } : item)) }, t('cancel')))));
              })))),

    h('div', { className: c('dual-composer-wrap'), hidden: !startEmpty && aiPaneTab !== 'chat' },
      startEmpty && h(Desk.Destination,{t,platform:effectivePlatform,switchTo:onSwitchPlatform,
        accounts:platformAccounts,accountId:account?.id || '',selectAccount:setAccountId}),
      resumeTopic && h('div', {className:c('desk-refs')},
        h('button', {type:'button', onClick:()=>{setAiPaneTab('chat');setShowDesk?.(false);}},
          h(Icon,{kind:'chat',size:14}), t('deskResume'), ' · ', String(resumeTopic).slice(0,36),
          h(Icon,{kind:'right',size:13}))),
      !attachOpen && materialsText.trim() && h('div',{className:c('desk-refs')},
        h('button',{type:'button',onClick:()=>setAttachOpen(true)},h(Icon,{kind:'paperclip',size:13}),t('deskRefs'),' · ',materialsText.slice(0,45)),
        h('button',{type:'button','aria-label':t('close'),onClick:()=>setMaterialsText('')},h(Icon,{kind:'close',size:13}))),
      sources.length > 0 && h('div', { className: c('dual-source-chips') },
        ...sources.map(src => h('span', { key: src.url, className: c('dual-source-chip') + ' ' + c(src.ok ? 'dual-source-ok' : 'dual-source-err'), title: src.error || src.url },
          src.ok ? '✓ ' + (src.title || src.url) : `✕ ${t('dualFetchFailedTag')}: ${src.error || src.url}`,
          h('button', { type: 'button', className: c('icon-btn'), 'aria-label': t('close'), onClick: () => setSources(prev => prev.filter(s => s.url !== src.url)) }, '×')))),

      showFollowups && h('div', { className: c('dual-followups') },
        ...[
          ['dualFollowupHookLabel', 'dualFollowupHookPrompt'],
          ['dualFollowupVisualLabel', 'dualFollowupVisualPrompt'],
          ['dualFollowupDeAiLabel', 'dualFollowupDeAiPrompt'],
        ].map(([lblKey, prKey]) => h('button', {
          type: 'button', key: lblKey, className: c('dual-followup-chip'),
          onClick: () => void sendMessage(t(prKey)),
        }, t(lblKey)))),

      attachOpen && h('div', { className: c('dual-attach-drawer') },
        h('div', { className: c('row') },
          h('input', {
            ref: urlInputRef,
            value: urlInput, maxLength: 2048, placeholder: t('dualUrlPlaceholder'),
            onChange: e => setUrlInput(e.target.value),
            onKeyDown: e => { if (e.key === 'Enter' && !e.nativeEvent?.isComposing && !composingRef.current) { e.preventDefault(); void handleFetchSource(); } },
          }),
          h(Button, { small: true, primary: !!urlInput.trim(), disabled: !urlInput.trim() || fetchingUrl, onClick: () => void handleFetchSource() }, t(fetchingUrl ? 'dualFetchingUrl' : 'dualFetchUrlBtn'))),
        h('textarea', {
          rows: 3, maxLength: 60000, value: materialsText,
          placeholder: t('writingMaterialsHint'),
          onChange: e => setMaterialsText(e.target.value),
        }),
        h('div', { className: c('dual-attach-options') },
          h('button', {
            type: 'button',
            className: c('omni-micro-btn') + (liveSearch ? ' ' + c('omni-micro-active') : ''),
            'aria-pressed': liveSearch,
            onClick: () => setLiveSearch(v => !v),
          }, h(Icon, { kind: 'orbit', size: 12 }), t('composerLiveSearch')),
          !startEmpty && platformAccounts.length > 0 && h('select', {
            className: c('omni-select'),
            'aria-label': t('account'),
            value: account?.id || '',
            onChange: e => {
              const val = e.target.value;
              if (note) model.change(note.id, { accountId: val || undefined });
              else setAccountId?.(val);
            },
          },
            h('option', { value: '' }, t('general')),
            ...platformAccounts.map(a => h('option', { key: a.id, value: a.id }, a.name))))),

      h('div', { className: c('dual-composer') },
        selectionText && h('div', { className: c('dual-selection-bar') },
          h('small', null, t('dualSelectionHint', { count: selectionText.length })),
          h('button', { type: 'button', className: c('dual-inline-link'), onClick: () => { setSelectionText(''); selectionRangeRef.current = null; } }, t('dualClearSelectionBtn'))),
        isProseActive && h('div', { className: c('dual-busy-status'), role: 'status' },
          h('i', { className: c('pulse-dot') }),
          h('span', null, `${stepRatioText} · ${activeStepHeadline}`),
          h('span', { className: c('dual-live-timer') }, elapsedLabel)),
        h('textarea', {
          ref: chatInputRef,
          className: c('dual-composer-input'),
          rows: 2, maxLength: 50000, value: inputText, disabled: busy,
          placeholder: t(chatMode==='discuss'?'deskDiscussHint':note?'dualComposerPlaceholder':chatMode==='write'?'deskWriteHint':'studioStartPlaceholder'),
          'aria-label': t(note ? 'dualComposerPlaceholder' : 'studioStartPlaceholder'),
          onChange: e => setInputText(e.target.value),
          onCompositionStart: () => { composingRef.current = true; },
          onCompositionEnd: () => { composingRef.current = false; },
          onKeyDown: e => {
            if (e.key === 'Enter' && !e.shiftKey && !composingRef.current && !e.nativeEvent?.isComposing && e.keyCode !== 229) {
              e.preventDefault();
              void sendMessage();
            }
          },
        }),
        !attachOpen && !busy && h(SmartShelf,{
          key:attachmentKey+':'+memory.id,t,accountId:account?.id,attached:materialsText,body:note?.body||'',busy,
          brief:[inputText.trim().slice(0,150),selectionText.trim().slice(0,110),note?.title?.slice(0,75),
            !selectionText && !inputText.trim() ? note?.body?.slice(-130) : ''].filter(Boolean).join(' '),
          attach:attachFromShelf,openShelf:()=>setAtelier('shelf')}),
        !startEmpty && h('div',{className:c('org-controls')},
          h(Desk.Mode,{t,value:chatMode,choose:setChatMode,disabled:busy}),
          h('button',{type:'button',title:t('orgMemory'),'aria-label':t('orgMemory'),'aria-pressed':!!(memory.record.enabled||memory.record.voice?.enabled),onClick:()=>setRemember(true)},h(Icon,{kind:'bookmark',size:15}))),
        !startEmpty && recoveryStatus && (inputText||attachHasContent) && h('small',null,t(recoveryStatus)),
        h('div', { className: c('dual-composer-foot') },
          h('div', { className: c('dual-composer-tools') },
            startEmpty && h(Desk.Mode,{t,value:chatMode,choose:setChatMode,disabled:busy}),
            !startEmpty && h('button', {
              type: 'button',
              className: c('dual-composer-icon-btn') + (attachHasContent ? ' ' + c('dual-composer-icon-active') : ''),
              'aria-expanded': attachOpen,
              'aria-label': t('dualAttachBtn'),
              title: t('dualAttachBtn'),
              onClick: () => setAttachOpen(v => !v),
            }, h(Icon, { kind: 'paperclip', size: 15 }), sources.length > 0 && h('span', { className: c('dual-attach-count') }, sources.length)),
            !startEmpty && h('button',{type:'button',className:c('dual-composer-icon-btn'),title:t('qaShelf'),'aria-label':t('qaShelf'),
              onClick:()=>setAtelier('shelf')},h(Icon,{kind:'book',size:16})),
            !note && h('button', {
              type: 'button',
              className: c('dual-composer-pill') + ' ' + c('enhance-pill'),
              disabled: busy || !inputText.trim(),
              title: t('enhancePromptTitle'),
              'aria-label': t('enhancePromptTitle'),
              onClick: () => {
                const currentAcct = account;
                const lang = t('platformXhs') === '小红书' ? 'zh' : 'en';
                const res = enhanceCreativeBrief(inputText, { platform: effectivePlatform, account: currentAcct, lang });
                if (res.enhanced) {
                  setInputText(res.text);
                  onNotify?.(t('enhancePromptDone'));
                  requestAnimationFrame(() => chatInputRef.current?.focus());
                } else {
                  onNotify?.(t('enhancePromptAlreadyRich'));
                }
              },
            }, h(Icon, { kind: 'wand', size: 13 }), h('span', null, t('enhancePromptBtn'))),
            !note && !startEmpty && h('div', { className: c('dual-composer-pill-wrap'), ref: platformMenuRef },
              h('button', {
                type: 'button',
                className: c('dual-composer-pill'),
                'aria-expanded': platformMenuOpen,
                'aria-label': t('accountPlatformLabel'),
                onClick: () => setPlatformMenuOpen(v => !v),
              },
                h(Icon, { kind: isWeChat ? 'wechat' : 'images', size: 14 }),
                h('span', null, t(isWeChat ? 'platformWechat' : 'platformXhs')),
                h(Icon, { kind: 'down', size: 12 })),
              platformMenuOpen && h('div', { className: c('dual-composer-popover'), role: 'menu' },
                ...[
                  ['wechat', 'wechat', 'platformWechat'],
                  ['xiaohongshu', 'images', 'platformXhs'],
                ].map(([pid, ic, lbl]) => h('button', {
                  type: 'button', key: pid, role: 'menuitemradio',
                  'aria-checked': effectivePlatform === pid,
                  className: c('topbar-more-item') + (effectivePlatform === pid ? ' ' + c('dual-popover-active') : ''),
                  onClick: () => {
                    setPlatformMenuOpen(false);
                    onSwitchPlatform?.(pid);
                  },
                }, h(Icon, { kind: ic, size: 14 }), h('span', null, t(lbl)))))),
            h('div', { className: c('dual-composer-pill-wrap'), ref: modelMenuRef },
              (() => {
                const activeLatency = state.modelLatencies?.[modelLatencyKey(textRoute?.provider, textRoute?.model)]
                  || state.modelLatencies?.[modelLatencyKey('', '')];
                const reviewCfg = state.settings?.review || {};
                const hasSplitReview = !!(reviewCfg.provider && reviewCfg.model && (reviewCfg.provider !== textRoute?.provider || reviewCfg.model !== textRoute?.model));
                return h('button', {
                  type: 'button',
                  className: c('dual-composer-pill'),
                  'aria-expanded': modelMenuOpen,
                  onClick: () => setModelMenuOpen(v => !v),
                  title: hasSplitReview
                    ? `${textRoute?.model || t('defaultModel')} / ${t('modelRoleReview')}: ${reviewCfg.model}`
                    : (textRoute?.model || t('settingsTitle')),
                },
                  h(Icon, { kind: 'cube', size: 14 }),
                  h('span', null, textRoute?.model || t('defaultModel')),
                  activeLatency && h(LatencyPill, { entry: activeLatency, t, compact: true }),
                  hasSplitReview && h('span', { className: c('novel-model-tag') }, `${t('modelRoleReview')} · ${reviewCfg.model}`),
                  h(Icon, { kind: 'down', size: 12 }));
              })(),
              modelMenuOpen && (() => {
                const roleCfg = modelMenuRole === 'review' ? (state.settings?.review || { provider: '', model: '' }) : (state.settings?.text || { provider: '', model: '' });
                const activeRoleProv = roleCfg.provider || textRoute?.provider || '';
                const activeRoleModel = roleCfg.model || textRoute?.model || '';
                const activeRoleLatency = state.modelLatencies?.[modelLatencyKey(activeRoleProv, activeRoleModel)]
                  || (!roleCfg.provider && !roleCfg.model ? state.modelLatencies?.[modelLatencyKey('', '')] : null);
                const q = modelSearchQuery.trim().toLowerCase();
                const hasAnyLatency = Object.values(state.modelLatencies || {}).some(v => v?.status === 'online' || v?.status === 'offline');
                const matchesOnline = (provId, modelId) => !onlineOnlyFilter || state.modelLatencies?.[modelLatencyKey(provId, modelId)]?.status === 'online';
                const filteredProviders = (!q && !onlineOnlyFilter)
                  ? catalogProviders
                  : catalogProviders.map(prov => ({
                      ...prov,
                      models: (prov.models || []).filter(m => (!q || `${prov.name} ${m.id} ${m.name || ''}`.toLowerCase().includes(q)) && matchesOnline(prov.id, m.id)),
                    })).filter(prov => prov.models.length > 0);
                const pinnedList = (state.favoriteModels || []).filter(fav => {
                  const provExists = catalogProviders.some(p => p.id === fav.provider && (p.models || []).some(m => m.id === fav.model));
                  if (!provExists) return false;
                  if (q && !`${fav.provider} ${fav.model} ${fav.name || ''}`.toLowerCase().includes(q)) return false;
                  return matchesOnline(fav.provider, fav.model);
                });
                const fastestOnline = findFastestOnlineModel(state.modelLatencies, catalogProviders);
                const roleEffort = roleCfg.reasoningEffort || 'auto';
                const renderModelItemRow = (provId, provName, m, keyPrefix = '') => {
                  const isSelected = roleCfg.provider === provId && roleCfg.model === m.id;
                  const rowLatency = state.modelLatencies?.[modelLatencyKey(provId, m.id)];
                  const pinned = isFavoriteModel(state.favoriteModels, provId, m.id);
                  return h('div', { key: keyPrefix + m.id, className: c('model-row-wrap') },
                    h('button', {
                      type: 'button',
                      className: c('topbar-more-item') + (isSelected ? ' ' + c('dual-popover-active') : ''),
                      onClick: () => void switchModelRoute({ provider: provId, modelId: m.id, label: m.name || m.id, target: modelMenuRole }),
                    },
                      h('span', null, m.name || m.id),
                      rowLatency && h(LatencyPill, { entry: rowLatency, t, compact: true })),
                    h('button', {
                      type: 'button',
                      className: c('model-ping-btn'),
                      title: t('modelLatencyTooltip'),
                      'aria-label': `${t('modelLatencyTestBtn')} ${m.name || m.id}`,
                      disabled: rowLatency?.status === 'testing',
                      onClick: e => {
                        e.stopPropagation();
                        void model.pingModel(provId, m.id).then(res => {
                          if (res?.status === 'reload') onNotify?.(res.error, 'warn');
                          else if (res?.status === 'offline' && res.error) onNotify?.(t('modelLatencyCheckedFail', { reason: res.error }), 'error');
                        });
                      },
                    }, h(Icon, { kind: 'zap', size: 11 })),
                    h('button', {
                      type: 'button',
                      className: c('model-star-btn') + (pinned ? ' ' + c('model-star-active') : ''),
                      title: t(pinned ? 'modelUnpinTooltip' : 'modelPinTooltip'),
                      'aria-label': t(pinned ? 'modelUnpinTooltip' : 'modelPinTooltip'),
                      'aria-pressed': pinned,
                      onClick: e => {
                        e.stopPropagation();
                        model.toggleFavoriteModel(provId, m.id, m.name || m.id);
                      },
                    }, h(Icon, { kind: 'star', size: 11 })));
                };
                return h('div', { className: c('dual-model-popover'), role: 'menu' },
                  h('div', { className: c('model-popover-head') },
                    h('div', { className: c('model-role-tabs') },
                      h('button', {
                        type: 'button',
                        className: c('model-role-tab') + (modelMenuRole === 'text' ? ' ' + c('model-role-tab-active') : ''),
                        onClick: () => setModelMenuRole('text'),
                      }, t('dualModelTabWriting')),
                      h('button', {
                        type: 'button',
                        className: c('model-role-tab') + (modelMenuRole === 'review' ? ' ' + c('model-role-tab-active') : ''),
                        onClick: () => setModelMenuRole('review'),
                      }, t('dualModelTabReview'))),
                    h('button', {
                      type: 'button',
                      className: c('model-ping-btn'),
                      title: t('modelLatencyTooltip'),
                      disabled: activeRoleLatency?.status === 'testing',
                      onClick: () => void model.pingModel(activeRoleProv, activeRoleModel).then(res => {
                        if (res?.status === 'reload') onNotify?.(res.error, 'warn');
                        else if (res?.status === 'offline' && res.error) onNotify?.(t('modelLatencyCheckedFail', { reason: res.error }), 'error');
                      }),
                    }, h(Icon, { kind: 'zap', size: 12 }), h('span', null, t('modelLatencyTestBtn')))),
                  h('div', { className: c('model-search-row') },
                    h('input', {
                      type: 'search',
                      autoFocus: true,
                      className: c('model-search-input'),
                      value: modelSearchQuery,
                      placeholder: t('modelSearchPlaceholder'),
                      'aria-label': t('modelSearchPlaceholder'),
                      onChange: e => setModelSearchQuery(e.target.value),
                    }),
                    hasAnyLatency && h('button', {
                      type: 'button',
                      className: c('model-filter-pill') + (onlineOnlyFilter ? ' ' + c('model-filter-pill-active') : ''),
                      'aria-pressed': onlineOnlyFilter,
                      onClick: () => setOnlineOnlyFilter(v => !v),
                    }, t('modelFilterOnlineOnly'))),
                  fastestOnline && !(roleCfg.provider === fastestOnline.provider && roleCfg.model === fastestOnline.model) && h('button', {
                    type: 'button',
                    className: c('model-fastest-btn'),
                    onClick: () => void switchModelRoute({ provider: fastestOnline.provider, modelId: fastestOnline.model, label: fastestOnline.name, target: modelMenuRole }),
                  }, h(Icon, { kind: 'zap', size: 12 }), h('span', null, t('modelPickFastest', { model: fastestOnline.name, latency: formatLatencyMs(fastestOnline.latencyMs) }))),
                  h('button', {
                    type: 'button',
                    className: c('topbar-more-item') + (!roleCfg.provider && !roleCfg.model ? ' ' + c('dual-popover-active') : ''),
                    onClick: () => void switchModelRoute({ provider: '', modelId: '', label: t(modelMenuRole === 'review' ? 'dualReviewFollowWriting' : 'dualFollowDefaultModel'), target: modelMenuRole }),
                  }, h(Icon, { kind: 'spark', size: 13 }), h('span', null, t(modelMenuRole === 'review' ? 'dualReviewFollowWriting' : 'dualFollowDefaultModel'))),
                  pinnedList.length > 0 && h('div', { className: c('model-pinned-section') },
                    h('small', { className: c('model-pinned-head') }, h(Icon, { kind: 'star', size: 11 }), ' ', t('modelPinnedHeading')),
                    ...pinnedList.map(fav => renderModelItemRow(fav.provider, '', { id: fav.model, name: fav.name || fav.model }, 'fav::' + fav.provider + '::'))),
                  ...(filteredProviders.length === 0
                    ? [h('p', { key: 'empty', className: c('muted') }, t('novelModelEmpty'))]
                    : filteredProviders.map((prov, pIdx) => {
                    const isActiveProv = roleCfg.provider === prov.id;
                    const defaultOpen = isActiveProv || (!roleCfg.provider && pIdx === 0);
                    const isOpen = !!q || onlineOnlyFilter || (Object.hasOwn(expandedModelProviders, prov.id) ? !!expandedModelProviders[prov.id] : defaultOpen);
                    const groupSummary = summarizeProviderLatency(state.modelLatencies, prov.id, prov.models || []);
                    const groupBusy = !!state.pending['pingGroup:' + prov.id];
                    return h('div', { key: prov.id, className: c('dual-model-group') },
                      h('div', { className: c('model-accordion-row') },
                        h('button', {
                          type: 'button',
                          className: c('model-accordion-btn'),
                          'aria-expanded': isOpen,
                          onClick: () => setExpandedModelProviders(prev => {
                            const cur = Object.hasOwn(prev, prov.id) ? !!prev[prov.id] : defaultOpen;
                            return { ...prev, [prov.id]: !cur };
                          }),
                        },
                          h('span', null, prov.name),
                          groupSummary.tested > 0 && h('span', { className: c('model-group-health') }, t('modelGroupOnlineSummary', { online: groupSummary.online, total: (prov.models || []).length })),
                          h('span', { className: c('model-accordion-count') }, t('modelGroupCount', { count: (prov.models || []).length })),
                          h(Icon, { kind: isOpen ? 'down' : 'right', size: 11 })),
                        h('button', {
                          type: 'button',
                          className: c('model-group-ping-btn'),
                          title: t('modelGroupPingTooltip'),
                          disabled: groupBusy,
                          onClick: e => {
                            e.stopPropagation();
                            void model.pingProviderModels(prov.id, (prov.models || []).map(m => m.id)).then(res => {
                              if (res?.reload) onNotify?.('当前后台仍缓存着旧版插件代码，请彻底退出并重新打开 DeepSeek Harness 后再测速。', 'warn');
                              else if (res?.tested > 0) onNotify?.(t('modelGroupPingDone', { name: prov.name, online: res.online, total: (prov.models || []).length }));
                            });
                          },
                        }, h(Icon, { kind: 'zap', size: 11 }), h('span', null, t('modelGroupPingBtn')))),
                      isOpen && (prov.models || []).map(m => renderModelItemRow(prov.id, prov.name, m)));
                  })),
                  h('div', { className: c('topbar-more-divider') }),
                  h('div', { className: c('dual-model-effort-row') },
                    ...['auto', 'low', 'medium', 'high'].map(opt => h('button', {
                      type: 'button', key: opt,
                      className: c('dual-effort-pill') + (roleEffort === opt ? ' ' + c('dual-effort-active') : ''),
                      onClick: () => void switchModelRoute({ effort: opt, label: t('effortShort_' + opt), target: modelMenuRole }),
                    }, t('effortShort_' + opt)))),
                  onSettings && h('button', {
                    type: 'button',
                    className: c('topbar-more-item'),
                    onClick: () => { setModelMenuOpen(false); onSettings('text'); },
                  }, h(Icon, { kind: 'settings', size: 13 }), h('span', null, t('dualManageModelsBtn'))));
              })())),
          busy
            ? h('button', {
                type: 'button',
                className: c('dual-composer-stop-btn'),
                title: t('proseStopBtn'),
                'aria-label': t('proseStopBtn'),
                onClick: () => void model.cancelProseChat(noteId),
              }, h(Icon, { kind: 'close', size: 15 }))
            : h('button', {
                type: 'button',
                className: c('dual-composer-send-btn') + (!note ? ' ' + c('studio-send-labeled') : ''),
                disabled: !inputText.trim() || fetchingUrl,
                title: t('dualSendBtn'),
                'aria-label': t('dualSendBtn'),
                onClick: () => void sendMessage(),
              }, !note && h('span', null, t(chatMode==='write'?'deskDraft':chatMode==='discuss'?'deskAsk':'dualSendBtn')), h(Icon, { kind: 'send', size: 16 }))))),
    startEmpty && h('div', { className: c('studio-start-extras') },
      h('div',{className:c('desk-quick')},
        h('button',{type:'button','aria-expanded':attachOpen,onClick:()=>{setAttachOpen(!attachOpen);requestAnimationFrame(()=>urlInputRef.current?.focus());}},
          h(Icon,{kind:'paperclip',size:14}),t('deskLink'),liveSearch && h(Icon,{kind:'orbit',size:14})),
        h('button',{type:'button','aria-pressed':!!(memory.record.enabled||memory.record.voice?.enabled),onClick:()=>setRemember(true)},h(Icon,{kind:'bookmark',size:14}),t('orgMemory')),
        onBlank && h('button',{type:'button',disabled:!!state.pending.create,onClick:onBlank},
          h(Icon,{kind:'text',size:14}),t('deskBlank')),h('small',null,t(recoveryStatus && (inputText||attachHasContent) ? recoveryStatus : 'deskSendHelp'))),
      h(Desk.ToolStrip,{t,open:setAtelier}),
      h(Desk.Recents,{t,posts:[...state.notes].sort((a,b)=>Date.parse(b.updatedAt)-Date.parse(a.updatedAt)),
        runs:state.runs,details:state.runDetails,openTasks:onOpenTasks,stageLabel:stage=>t(stageKey[stage]||stage),
        session,open:onSelectNote,showAll:onOpenLibrary,formatDate:formatRailDate,isRunning:isNoteRunning})));

  const workPane = note && h('section', { key: 'work', className: c('dual-work-pane') + (mobilePane !== 'work' ? ' ' + c('dual-hidden-mobile') : '') },
    h('header', { className: c('dual-work-head') },
      h('div', { className: c('studio-work-context') },
        h('button',{type:'button',className:c('desk-back'),onClick:onHome,title:t(backLabel),'aria-label':t(backLabel)},h(Icon,{kind:'back',size:17})),
        chatCollapsed && !worksRailOpen && h('button', {
          type: 'button',
          className: c('works-rail-toggle'),
          title: t('worksRailToggleOpen'),
          'aria-label': t('worksRailToggleOpen'),
          onClick: () => toggleWorksRail(true),
        }, h(Icon, { kind: 'panel', size: 14 })),
        h('button', {
          type: 'button',
          className: c('studio-chat-toggle'),
          'aria-pressed': !chatCollapsed,
          onClick: () => chatCollapsed ? openChat() : setChatCollapsed(true),
          title: t(chatCollapsed ? 'aiAssistantExpandBtn' : 'aiAssistantCollapseBtn'),
          'aria-label': t(chatCollapsed ? 'aiAssistantExpandBtn' : 'aiAssistantCollapseBtn'),
        }, h(Icon, { kind: 'chat', size: 15 }), chatCollapsed && h('span', null, t('aiAssistantExpandBtn'))),
        h('h2', { className: c('dual-pane-title'),title:note.title }, note.title || t('untitled')),
        h('span', { className: c('studio-platform-label') + ' ' + c(isWeChat ? 'studio-platform-wechat' : 'studio-platform-xhs') }, t(isWeChat ? 'platformWechat' : 'platformXhs'))),
      h('div', { className: c('dual-work-head-right') },
        h('button',{type:'button',className:c('desk-focus'),onClick:toggleFocus,
          title:t(focused?'deskExitFocus':'deskFocus'),'aria-label':t(focused?'deskExitFocus':'deskFocus'),'aria-pressed':focused},
          h(Icon,{kind:focused?'focusOff':'focusOn',size:16}),h('span',null,t(focused?'deskExitFocus':'deskFocus'))),
        (entry?.dirty || entry?.error)
          ? h('button', {
              type: 'button',
              className: c('dual-save-status') + ' ' + c(entry?.error ? 'studio-save-error' : 'dual-save-dirty'),
              title: entry?.error?.message,
              disabled: !!entry?.saving,
              onClick: () => void model.save(note.id).then(ok => ok && onNotify?.(t('toastSaved'))),
            }, h('i', { className: c('dual-save-dot') }), h('span', null, t(entry?.saving ? 'saving' : entry?.error ? 'studioSaveRetry' : 'unsaved')))
          : h('span', { className: c('dual-save-status') + ' ' + c('dual-save-ok') },
              h('i', { className: c('dual-save-dot') }),
              h('span', null, t(entry?.saving ? 'saving' : 'saved'))),
        h('span', { className: c('dual-head-sep'), 'aria-hidden': true }),
        h(Versions, { note, model, state, t, compact: true }),
        h('div', { className: c('dual-export-wrap'), ref: exportMenuRef },
          h('button', {
            type: 'button',
            className: c('dual-export-btn'),
            'aria-expanded': exportMenuOpen,
            onClick: () => setExportMenuOpen(v => !v),
          }, h('span', null, t('dualExportMenuBtn')), h(Icon, { kind: 'down', size: 13 })),
          exportMenuOpen && h('div', { className: c('dual-export-menu'), role: 'menu' },
            isWeChat && note.body?.trim() && h('button', { type: 'button', className: c('topbar-more-item'), onClick: () => { setExportMenuOpen(false); void onCopyWeChatHtml?.(note); } }, h(Icon, { kind: 'copy', size: 14 }), t('copyWeChatHtmlBtn')),
            isWeChat && h('button', { type: 'button', className: c('topbar-more-item'), disabled: !note.title?.trim() || !note.body?.trim(), onClick: () => { setExportMenuOpen(false); setPushDraftOpen?.(true); } }, h(Icon, { kind: 'send', size: 14 }), t(isWeChatDraftOutOfSync(note) ? 'pushWeChatDraftSyncNowBtn' : note.wechatDraft?.mediaId ? 'pushWeChatDraftUpdateBtn' : 'pushWeChatDraftBtn')),
            !isWeChat && h('button', { type: 'button', className: c('topbar-more-item'), disabled: !note.title?.trim() && !note.body?.trim(), onClick: () => { setExportMenuOpen(false); setXhsDraftOpen(true); } }, h(Icon, { kind: 'send', size: 14 }), t('pushXhsDraftBtn')),
            note.body?.trim() && h('button', {
              type: 'button', className: c('topbar-more-item'),
              onClick: async () => {
                try {
                  await navigator.clipboard.writeText(formatCopyText(note));
                  setExportMenuOpen(false);
                  onNotify?.(t('toastCopied'));
                } catch {
                  onNotify?.(t('copyFailed'), 'error');
                }
              },
            }, h(Icon, { kind: 'copy', size: 14 }), t('copyAll')),
            hasFinishedPages(note) && h('a', {
              className: c('topbar-more-item'),
              href: exportUrl(note.id),
              download: `${(note.title || 'studio-note').slice(0, 32)}.zip`,
              onClick: e => { setExportMenuOpen(false); if (entry?.dirty || entry?.saving) { e.preventDefault(); void downloadWorkZip(); } },
            }, h(Icon, { kind: 'download', size: 14 }), t('dualDeliveryExportZip')),
            h('button', {
              type: 'button', className: c('topbar-more-item'),
              onClick: () => {
                setExportMenuOpen(false);
                downloadTextFile((note.title || t('untitled')) + '.md', noteToMarkdown(note, account?.name || ''), 'text/markdown;charset=utf-8');
                onNotify?.(t('toastMarkdownExported'));
              },
            }, h(Icon, { kind: 'download', size: 14 }), t('dualDeliveryExportMd')),
            h('div', { className: c('topbar-more-divider') }),
            note.body?.trim() && h('button', {
              type:'button', className:c('topbar-more-item'), onClick:()=>{ setExportMenuOpen(false); setCoverSource(note); },
            },h(Icon,{kind:'spark',size:14}),t('coverPlanner')),
            note.body?.trim() && onConvertPlatform && h('button', {
              type: 'button', className: c('topbar-more-item'), disabled: !!state.pending.create,
              onClick: () => { setExportMenuOpen(false); void onConvertPlatform(note); },
            }, h(Icon, { kind: 'refresh', size: 14 }), t(isWeChat ? 'studioConvertXhs' : 'studioConvertWechat')),
            entry?.canUndo && h('button', {
              type: 'button', className: c('topbar-more-item'),
              onClick: () => { setExportMenuOpen(false); model.undo(note.id); },
            }, h(Icon, { kind: 'undo', size: 14 }), t('undo')))))),

    note && h('nav', { className: c('dual-panel-tabs'), role: 'tablist', 'aria-label': t('dualWorkHeading') },
      ...[
        ['prose', 'text', 'dualPanelProse', 0],
        ['preview', 'phone', 'dualPanelPreview', 0],
        ['visual', 'images', 'dualPanelVisual', notePages.length],
        ['review', 'review', 'dualPanelReview', 0],
      ].map(([tabId, ic, lbl, cnt]) => h('button', {
        type: 'button', key: tabId, role: 'tab',
        'aria-selected': workTab === tabId,
        className: c('dual-panel-tab') + (workTab === tabId ? ' ' + c('dual-panel-tab-active') : ''),
        onClick: () => setWorkTab(tabId),
      },
        h(Icon, { kind: ic, size: 13 }),
        h('span', null, t(lbl)),
        cnt > 0 && h('span', { className: c('dual-panel-count') }, cnt)))),

    (isProseActive || activeNoteRuns.length > 0) && h('div', { className: c('dual-live-banner'), role: 'status', 'aria-live': 'polite' },
      isProseActive && h('div', { className: c('dual-live-banner-row') },
        h('div', { className: c('dual-live-banner-top') },
          h('div', { className: c('dual-live-banner-main') },
            h('span', { className: c('dual-live-banner-pill') }, h('i', { className: c('pulse-dot') }), h('span', null, t('dualLiveBannerRunning'))),
            h('strong', null, liveSteps[activeStepIdx]?.label || activeStepHeadline),
            h('span', { className: c('dual-live-step-pill') }, stepRatioText),
            h('small', null, liveModelName)),
          h('div', { className: c('dual-live-banner-actions') },
            h('span', { className: c('dual-live-timer') }, elapsedLabel),
            busy && h('button', { type: 'button', className: c('dual-inline-link'), onClick: () => void model.cancelProseChat(noteId) }, t('proseStopBtn')))),
        h('div', { className: c('dual-live-progress-track'), 'aria-hidden': true },
          h('div', { className: c('dual-live-progress-fill') }))),
      ...activeNoteRuns.map(run => {
        const runningStep = [...(run.writing?.steps || [])].reverse().find(st => st.status === 'running');
        const runStepLabel = runningStep ? t(writingStepKeys[runningStep.key] || runningStep.key) : '';
        const runMsg = run.message ? localizeRunMessage(run.message, t) : '';
        const pct = Math.max(0, Math.min(100, Math.round(Number(run.progress || 0))));
        return h('div', { key: run.id, className: c('dual-live-banner-row') },
          h('div', { className: c('dual-live-banner-top') },
            h('div', { className: c('dual-live-banner-main') },
              h('span', { className: c('dual-live-banner-pill') },
                h('i', { className: c('pulse-dot') }),
                h('span', null, run.status === 'awaiting-confirm' ? t('dualLiveAwaitConfirm') : t('dualLiveBannerRunning'))),
              h('strong', null, t(stageKey[run.stage] || run.stage)),
              runStepLabel && h('span', { className: c('dual-live-step-pill') }, runStepLabel),
              runMsg && h('small', null, runMsg)),
            h('div', { className: c('dual-live-banner-actions') },
              h('span', { className: c('dual-live-timer') }, `${pct}%`),
              onOpenTasks && h('button', { type: 'button', className: c('dual-inline-link'), onClick: () => onOpenTasks() }, t('dualLiveViewTasks')),
              activeRun(run) && h('button', { type: 'button', className: c('dual-inline-link'), onClick: () => void model.cancelRun(run.id) }, t('cancel')))),
          h('div', { className: c('dual-live-progress-track'), 'aria-hidden': true },
            h('div', { className: c('dual-live-bar-det'), style: { width: `${Math.max(4, pct)}%` } })));
      })),

    h(React.Fragment, null,
          h('div', { className: c('dual-doc-workspace') },
            workTab === 'prose' && docHeadings.length >= 2 && h('aside', { className: c('dual-outline'), 'aria-label': t('dualOutlineHeading') },
              h('div', { className: c('dual-outline-ticks') },
                ...docHeadings.map(hd => h('span', { key: hd.index, className: c('dual-outline-tick') + (hd.level === 1 ? ' ' + c('dual-outline-tick-lg') : '') }))),
              h('nav', { className: c('dual-outline-panel') },
                h('small', null, t('dualOutlineHeading')),
                ...docHeadings.map(hd => h('button', {
                  type: 'button', key: hd.index,
                  className: c('dual-outline-item') + (hd.level >= 3 ? ' ' + c('dual-outline-sub') : ''),
                  onClick: () => jumpToHeading(hd),
                }, hd.text)))),
            h('div', { className: c('dual-doc-scroll'), ref: docScrollRef },
              conflictDraft?.noteId === note.id && h('div', { className: c('dual-conflict-banner'), role: 'alert' },
                h('p', null, t(conflictDraft.truncated ? 'dualTruncatedCandidate' : 'dualConflictTitle')),
                h('div', { className: c('actions') },
                  h(Button, { small: true, primary: true, onClick: async () => {
                    const updated = await model.applyProseDraft(note.id, conflictDraft);
                    if (!updated) return;
                    setConflictDraft(null); setShowConflictPreview(false);
                    onNotify?.(t('toastProseUpdated'));
                  } }, t('dualConflictUseAi')),
                  h(Button, { small: true, subtle: true, onClick: () => setShowConflictPreview(v => !v) }, t('dualConflictToggleDiff')),
                  h(Button, { small: true, subtle: true, onClick: () => { setConflictDraft(null); setShowConflictPreview(false); } }, t('dualConflictKeepMine'))),
                showConflictPreview && h('pre', { className: c('dual-conflict-diff') }, conflictDraft.body ?? conflictDraft.pages?.map(page => page.heading).join('\n'))),

              workTab === 'prose'
                ? h('article', { className: c('dual-doc-sheet') },
                    h('div', { className: c('dual-doc-channel'),'data-open':formatOpen||!isWeChat },
                      h('div', { className: c('dual-doc-channel-left') },
                        account && h('span', { className: c('dual-doc-channel-badge') }, account.name),
                        h('span', { className: c('dual-doc-chars') },
                          t('chars', { count: docCharCount }),
                          docCharCount > 0 ? ` · ${t('dualReadMinutes', { min: readMinutes })}` : '',
                          notePages.length > 0 ? ` · ${t('pagesCount', { count: notePages.length })}` : '')),
                      h('div', { className: c('actions') },
                        isWeChat&&h('button',{type:'button',className:c('qa-format'),'aria-expanded':formatOpen,onClick:()=>setFormatOpen(v=>!v)},t('qaFormat')),
                        h('button', {
                          type: 'button',
                          className: c('studio-info-btn'),
                          'aria-pressed': proseFindOpen,
                          onClick: () => setProseFindOpen(v => !v),
                        }, h(Icon, { kind: 'zoom', size: 13 }), t('novelFindReplaceBtn')),
                        h('button', {
                          type: 'button',
                          className: c('studio-info-btn'),
                          disabled: !note.body?.trim(),
                          onClick: () => {
                            const formatted = formatBodyParagraphs(note.body || '');
                            if (formatted !== (note.body || '')) {
                              model.change(note.id, { body: formatted });
                              onNotify?.(t('toastBodyFormatted'));
                            } else {
                              onNotify?.(t('toastBodyAlreadyClean'));
                            }
                          },
                        }, h(Icon, { kind: 'wand', size: 13 }), t('proseFormatBtn')),
                        h('button', { type: 'button', className: c('studio-info-btn'), 'aria-haspopup': 'dialog', onClick: () => setInfoOpen(true) }, t('studioWorkInfo'), h(Icon, { kind: 'settings', size: 14 })))),

                    h('textarea', {
                      ref: titleInputRef,
                      rows: 1,
                      className: c('dual-doc-title'),
                      value: note.title || '',
                      maxLength: 500,
                      placeholder: t('untitled'),
                      onChange: e => model.change(note.id, { title: e.target.value }),
                      onKeyDown: e => { if (e.key === 'Enter') { e.preventDefault(); bodyTextareaRef.current?.focus(); } },
                    }),

                    selectionText && h('div', { className: c('dual-sel-toolbar'), role: 'toolbar' },
                      h('button',{type:'button',className:c('dual-sel-btn'),disabled:busy,onClick:()=>void previewSelection(t('orgPolishPrompt'))},t('orgPolish')),
                      h('button',{type:'button',className:c('dual-sel-btn'),onClick:()=>setRemember(true)},t('orgMemory')),
                      h('button',{type:'button',className:c('dual-sel-btn'),disabled:selectionText.length>60000,
                        onClick:()=>{
                          const el=bodyTextareaRef.current;
                          const clip=el?.value.slice(el.selectionStart,el.selectionEnd);
                          const zh=t('platformXhs')==='小红书';
                          if(!clip?.trim()||clip.length>60000)return onNotify?.(zh?'请选择 1 至 60000 字。':'Select up to 60,000 characters.','warn');
                          setShelfClip(clip);setAtelier('shelf');
                        }},t('platformXhs')==='小红书'?'收藏选段':'Save excerpt'),
                      h('span', { className: c('dual-sel-count') }, t('dualSelBarLabel', { count: selectionText.length })),
                      h('button', { type: 'button', className: c('dual-sel-btn') + ' ' + c('dual-sel-primary'), onClick: openChat }, h(Icon, { kind: 'spark', size: 12 }), t('dualSelRewrite')),
                      h('button', { type: 'button', className: c('dual-sel-btn'), disabled: busy, onClick: () => void previewSelection(t('dualSelShortenPrompt')) }, t('dualSelShorten')),
                      h('button', { type: 'button', className: c('dual-sel-btn'), disabled: busy, onClick: () => void previewSelection(t('dualSelExpandPrompt')) }, t('dualSelExpand')),
                      h('button', { type: 'button', className: c('dual-sel-btn'), disabled: busy, onClick: () => void previewSelection(t('dualSelDeAiPrompt')) }, t('dualSelDeAi')),
                      h('span', { className: c('dual-head-sep'), 'aria-hidden': true }),
                      h('button', { type: 'button', className: c('dual-sel-btn'), onClick: () => applySelectionFormat('bold'), title: 'Bold' }, 'B'),
                      isWeChat && h('button', { type: 'button', className: c('dual-sel-btn'), onClick: () => applySelectionFormat('hl'), title: t('mdHlBtn') }, '=='),
                      isWeChat && h('button', { type: 'button', className: c('dual-sel-btn'), onClick: () => applySelectionFormat('ul'), title: t('wcFmtUnderline') }, 'U'),
                      isWeChat && h('button', { type: 'button', className: c('dual-sel-btn'), onClick: () => applySelectionFormat('color:accent'), title: t('wcColor_accent') }, 'A'),
                      h('button', { type: 'button', className: c('dual-sel-btn'), onClick: () => applySelectionFormat('quote'), title: 'Quote' }, '“'),
                      h('button', { type: 'button', className: c('dual-sel-btn'), 'aria-label': t('close'), onClick: () => { setSelectionText(''); selectionRangeRef.current = null; } }, '×')),

                    isWeChat && h('div', { className: c('wc-rich-toolbar'),'data-open':formatOpen, role: 'toolbar', 'aria-label': t('wcToolbarColorLabel') },
                      h('div', { className: c('wc-rich-group') },
                        ...[['bold', 'B', 'mdBoldBtn'], ['hl', '==', 'mdHlBtn'], ['ul', 'U', 'wcFmtUnderline'], ['strike', 'S', 'wcFmtStrike'], ['tag', 'Tag', 'wcFmtTag'], ['big', 'A+', 'wcFmtBig']].map(([k, txt, lbl]) =>
                          h('button', { type: 'button', key: k, className: c('wc-rich-btn'),'aria-label':t(lbl), title: t(lbl), onClick: () => insertWeChatSyntax(k) }, txt))),
                      h('span', { className: c('wc-rich-sep'), 'aria-hidden': true }),
                      h('details', { className: c('org-colors') },
                        h('summary',null,t('orgColors')),
                        h('div',{className:c('wc-rich-group')},
                        ...WECHAT_INLINE_COLORS.map(col => {
                          const sw = col.swatch === 'theme' ? activeWeChatTheme.accent : col.swatch === 'alt' ? (activeWeChatTheme.accentAlt || activeWeChatTheme.accent) : col.swatch === 'muted' ? activeWeChatTheme.muted : col.color;
                          return h('button', {
                            type: 'button', key: col.id, className: c('wc-color-dot'),
                            title: t('wcColor_' + col.id), 'aria-label': t('wcColor_' + col.id),
                            style: { '--cs-swatch-c': sw },
                            onClick: e => {e.currentTarget.closest('details').open=false;insertWeChatSyntax('color:' + col.id);},
                          });
                        }),
                        h('button', {
                          type: 'button', className: c('wc-rich-btn'),
                          title: t('wcColor_bgAmber'), onClick: () => insertWeChatSyntax('bg:amber'),
                        }, '荧光'))),
                      h('span', { className: c('wc-rich-sep'), 'aria-hidden': true }),
                      h('select', {
                        className: c('wc-block-select'), 'aria-label': t('wcToolbarBlockLabel'), value: '',
                        onChange: e => { if (e.target.value) insertWeChatSyntax(e.target.value); },
                      },
                        h('option', { value: '' }, '+ ', t('wcToolbarBlockLabel')),
                        ...WC_BLOCK_PRESETS.map(bk => h('option', { key: bk, value: bk }, t('wcBlock_' + bk))),
                        h('option', { value: 'table' }, t('wcInsertTableBtn')))),

                    proseFindOpen && (() => {
                      const matchCount = novelCountMatches(note.body || '', proseFindQuery);
                      return h('div', { className: c('novel-find-bar') },
                        h('input', {
                          type: 'search',
                          autoFocus: true,
                          value: proseFindQuery,
                          placeholder: t('novelFindPlaceholder'),
                          'aria-label': t('novelFindPlaceholder'),
                          onChange: e => setProseFindQuery(e.target.value),
                          onKeyDown: e => { if (e.key === 'Escape') setProseFindOpen(false); },
                        }),
                        h('span', { className: c('novel-find-count') },
                          proseFindQuery
                            ? (matchCount > 0 ? t('novelFindCount', { count: matchCount }) : t('novelFindNoMatch'))
                            : '0'),
                        h('input', {
                          value: proseReplaceQuery,
                          placeholder: t('novelReplacePlaceholder'),
                          'aria-label': t('novelReplacePlaceholder'),
                          onChange: e => setProseReplaceQuery(e.target.value),
                          onKeyDown: e => { if (e.key === 'Escape') setProseFindOpen(false); },
                        }),
                        h(Button, {
                          small: true, subtle: true,
                          disabled: !proseFindQuery || matchCount === 0,
                          onClick: () => {
                            const res = novelReplaceText(note.body || '', proseFindQuery, proseReplaceQuery, 'one');
                            if (res.count > 0) {
                              model.change(note.id, { body: res.text });
                              onNotify?.(t('novelReplacedToast', { count: res.count }));
                            }
                          },
                        }, t('novelReplaceOne')),
                        h(Button, {
                          small: true, primary: true,
                          disabled: !proseFindQuery || matchCount === 0,
                          onClick: () => {
                            const res = novelReplaceText(note.body || '', proseFindQuery, proseReplaceQuery, 'all');
                            if (res.count > 0) {
                              model.change(note.id, { body: res.text });
                              onNotify?.(t('novelReplacedToast', { count: res.count }));
                            }
                          },
                        }, t('novelReplaceAll')),
                        h('button', {
                          type: 'button',
                          className: c('icon-btn'),
                          'aria-label': t('close'),
                          onClick: () => setProseFindOpen(false),
                        }, h(Icon, { kind: 'close', size: 13 })));
                    })(),

                    h('textarea', {
                      ref: bodyTextareaRef,
                      rows: 8,
                      className: c('dual-doc-body'),
                      value: note.body || '',
                      maxLength: 200000,
                      placeholder: t('dualBodyPlaceholder'),
                      onChange: e => model.change(note.id, { body: e.target.value }),
                      onSelect: handleBodySelect,
                      onMouseUp: handleBodySelect,
                    }),

                    h('div', { className: c('studio-paper-foot') },
                      h('span', null, 'Markdown'),
                      h('button', { type: 'button', className: c('studio-cover-jump'), onClick: () => { setActiveSlide?.(0); setWorkTab('visual'); } },
                        heroPage && h('img', { src: assetUrl(heroPage.assetId), alt: '', loading: 'lazy' }),
                        h('span', null, t('dualManageAllSlidesBtn')))))
                : workTab === 'preview'
                  ? h('div', { className: c('dual-preview-panel') },
                      h('div', { className: c('dual-preview-head') },
                        h('div', { className: c('dual-view-switch'), role: 'tablist' },
                          ...[
                            ['desktop', 'dualPreviewDesktop'],
                            ['phone', 'dualPreviewMobile'],
                            ...(isWeChat ? [['cover', 'studioPreviewCover']] : []),
                          ].map(([pk, plbl]) => h('button', {
                            type: 'button', key: pk, role: 'tab',
                            'aria-selected': previewMode === pk,
                            className: c('dual-view-btn') + (previewMode === pk ? ' ' + c('dual-view-active') : ''),
                            onClick: () => setPreviewMode(pk),
                          }, t(plbl)))),
                        note.body?.trim() && h('div', { className: c('preview-actions') },
                          isWeChat
                            ? h(React.Fragment, null,
                                h(Button, { small: true, subtle: true, onClick: enrichWeChatBody }, h(Icon, { kind: 'wand', size: 12 }), t('wcEnrichLayoutBtn')),
                                h(Button, { small: true, primary: true, onClick: () => void onCopyWeChatHtml?.(note) }, h(Icon, { kind: 'copy', size: 12 }), t('copyWeChatHtmlBtn')))
                            : h(React.Fragment, null,
                                h(Button, { small: true, subtle: true, onClick: applyXhsLayoutToBody }, h(Icon, { kind: 'wand', size: 12 }), t('xhsApplyLayoutBtn')),
                                h(Button, { small: true, primary: true, onClick: () => void copyFormattedXhsCopy() }, h(Icon, { kind: 'copy', size: 12 }), t('xhsCopyFormattedBtn'))))),
                      h('div', { className: c('layout-strip'), role: 'radiogroup', 'aria-label': t('textLayoutLabel') },
                        h('span', { className: c('layout-strip-label') }, t('textLayoutLabel')),
                        ...textLayoutChoices.map(lid => h('button', {
                          type: 'button', key: lid, role: 'radio', 'aria-checked': activeTextLayout === lid,
                          className: c('layout-pill') + (activeTextLayout === lid ? ' ' + c('layout-pill-active') : ''),
                          onClick: () => selectTextLayout(lid, { silent: true }),
                        }, t(textLayoutKeyPrefix + lid))),
                        h(Button, {
                          small: true, subtle: true,
                          onClick: () => {
                            if (isWeChat) {
                              const curIdx = WECHAT_STYLE_RECIPES.findIndex(r => r.layout === activeTextLayout && r.theme === activeWeChatTheme.id);
                              const next = WECHAT_STYLE_RECIPES[(curIdx + 1) % WECHAT_STYLE_RECIPES.length];
                              const baseDesign = note?.design || defaultWeChatDesign();
                              model.change(note.id, {
                                design: {
                                  ...baseDesign,
                                  textLayout: next.layout,
                                  wechatTheme: next.theme,
                                  wechatFont: next.font,
                                  wechatColorTone: next.colorTone,
                                  wechatEmphasis: next.emphasis,
                                  wechatParagraph: next.paragraph,
                                },
                              });
                              onNotify?.(t('toastStyleCycled', { name: `${t('wcLayout_' + next.layout)} · ${t('wcTheme_' + next.theme)}` }));
                            } else {
                              const curIdx = XHS_TEXT_LAYOUTS.indexOf(activeTextLayout);
                              const nextId = XHS_TEXT_LAYOUTS[(curIdx + 1) % XHS_TEXT_LAYOUTS.length];
                              selectTextLayout(nextId, { silent: true });
                              onNotify?.(t('toastStyleCycled', { name: t('xhsLayout_' + nextId) }));
                            }
                          },
                        }, h(Icon, { kind: 'spark', size: 12 }), t('cycleLayoutStyleBtn'))),
                      isWeChat && h('div', { className: c('dual-theme-strip'), role: 'radiogroup', 'aria-label': t('dualMetaThemeLabel') },
                        ...WECHAT_THEMES.map(th => h('button', {
                          type: 'button', key: th.id, role: 'radio', 'aria-checked': activeWeChatTheme.id === th.id,
                          className: c('dual-theme-pill') + (activeWeChatTheme.id === th.id ? ' ' + c('dual-theme-pill-active') : ''),
                          onClick: () => updateWeChatDesign({ wechatTheme: th.id }),
                        },
                          h('span', { className: c('dual-swatch-pair') },
                            h('i', { className: c('dual-swatch-dot'), style: { '--cs-swatch-c': th.swatches?.[1] || th.swatches?.[0] } }),
                            th.accentAlt && h('i', { className: c('dual-swatch-dot'), style: { '--cs-swatch-c': th.accentAlt } })),
                          h('span', null, t('wcTheme_' + th.id))))),
                      isWeChat && h('div', { className: c('wc-typo-strip') },
                        h('label', { className: c('wc-typo-field') },
                          h('span', null, t('wcTypoFontLabel')),
                          h('select', { className: c('wc-typo-select'), value: activeWeChatFont, onChange: e => updateWeChatDesign({ wechatFont: e.target.value }) },
                            ...WECHAT_FONT_PRESETS.map(fid => h('option', { key: fid, value: fid }, t('wcFont_' + fid))))),
                        h('label', { className: c('wc-typo-field') },
                          h('span', null, t('wcTypoToneLabel')),
                          h('select', { className: c('wc-typo-select'), value: activeWeChatTone, onChange: e => updateWeChatDesign({ wechatColorTone: e.target.value }) },
                            ...WECHAT_COLOR_TONES.map(tid => h('option', { key: tid, value: tid }, t('wcTone_' + tid))))),
                        h('label', { className: c('wc-typo-field') },
                          h('span', null, t('wcTypoEmphasisLabel')),
                          h('select', { className: c('wc-typo-select'), value: activeWeChatEmphasis, onChange: e => updateWeChatDesign({ wechatEmphasis: e.target.value }) },
                            ...WECHAT_EMPHASIS_STYLES.map(eid => h('option', { key: eid, value: eid }, t('wcEmphasis_' + eid))))),
                        h('label', { className: c('wc-typo-field') },
                          h('span', null, t('wcTypoParagraphLabel')),
                          h('select', { className: c('wc-typo-select'), value: activeWeChatPara, onChange: e => updateWeChatDesign({ wechatParagraph: e.target.value }) },
                            ...WECHAT_PARAGRAPH_STYLES.map(pid => h('option', { key: pid, value: pid }, t('wcPara_' + pid))))),
                        h('label', { className: c('wc-typo-field') },
                          h('span', null, t('wcTypoSizeLabel')),
                          h('select', { className: c('wc-typo-select'), value: activeWeChatScale, onChange: e => updateWeChatDesign({ fontScale: e.target.value }) },
                            ...['compact', 'normal', 'large'].map(sid => h('option', { key: sid, value: sid }, t('wcSize_' + sid)))))),
                      previewMode === 'cover' && isWeChat
                        ? h('div', { className: c('studio-cover-preview') },
                            heroPage ? h(React.Fragment, null,
                              h('button', { type: 'button', className: c('studio-cover-wide'), onClick: () => setLightboxIndex?.(0) },
                                h('img', { src: assetUrl(heroPage.assetId), alt: heroPage.heading || note.title }),
                                h('span', { className: c('studio-cover-safe'), 'aria-label': t('studioCropSafe') })),
                              h('figure', { className: c('studio-cover-square') },
                                h('img', { src: assetUrl(heroPage.assetId), alt: '' }),
                                h('figcaption', null, t('studioCropSafe'))))
                              : h(Empty, { title: t('dualCardNotRendered'), icon: 'images' },
                                  h(Button, { small: true, onClick: () => setWorkTab('visual') }, t('dualManageAllSlidesBtn'))))
                        : previewMode === 'desktop'
                        ? (isWeChat
                            ? h('div', { className: c('dual-doc-preview'), dangerouslySetInnerHTML: { __html: wechatPreviewHtml } })
                            : h('div', { className: c('dual-doc-preview') },
                                h('h2', { className: c('dual-doc-title') }, note.title || t('untitled')),
                                h('div', { className: c('xhs-formatted-preview') }, formattedXhsBody || note.body || '')))
                        : h('div', { className: c('dual-phone-wrap') },
                            h('div', { className: c('dual-phone-frame') },
                              h('div', { className: c('dual-phone-bar') },
                                h('span', null, t(isWeChat ? 'platformWechat' : 'platformXhs')),
                                h('span', null, isWeChat ? `${t('wcTheme_' + activeWeChatTheme.id)} · ${t('wcLayout_' + activeTextLayout)}` : t('xhsLayout_' + activeTextLayout))),
                              h('div', { className: c('dual-phone-body') },
                                !isWeChat && notePages.some(p => p.assetId) && h('div', { className: c('dual-phone-xhs-strip') },
                                  ...notePages.map((pg, idx) => pg.assetId && h('button', { type: 'button', key: pg.id || idx, onClick: () => setLightboxIndex?.(idx) }, h('img', { src: assetUrl(pg.assetId), alt: pg.heading || t('page', { number: idx + 1 }) })))),
                                isWeChat
                                  ? h('div', { dangerouslySetInnerHTML: { __html: wechatPreviewHtml } })
                                  : h('div', null,
                                      h('h3', { className: c('dual-phone-xhs-title') }, note.title || t('untitled')),
                                      h('div', { className: c('xhs-formatted-preview') }, formattedXhsBody || note.body || ''))))))
                  : workTab === 'visual'
                    ? h('div', { className: c('vis-studio') },
                        h('div', { className: c('vis-toolbar') },
                          h('div', { className: c('vis-toolbar-left') },
                            h('div', { className: c('vis-seg'), role: 'radiogroup', 'aria-label': t('visualStrategyLabel') },
                              ...VISUAL_STRATEGIES.map(sid => h('button', {
                                type: 'button', key: sid, role: 'radio', 'aria-checked': activeVisualStrategy === sid,
                                className: c('vis-seg-btn') + (activeVisualStrategy === sid ? ' ' + c('vis-seg-active') : ''),
                                title: t('visualStrategy_' + sid),
                                onClick: () => switchVisualStrategy(sid),
                              }, t('visStrategyShort_' + sid)))),
                            h('div', { className: c('dual-style-wrap'), ref: styleMenuRef },
                              h('button', {
                                type: 'button', className: c('dual-style-btn'),
                                'aria-expanded': styleMenuOpen,
                                onClick: () => setStyleMenuOpen(v => !v),
                              },
                                h('span', { className: c('dual-swatch-dots') },
                                  ...(activeStyle.palette || []).slice(0, 3).map((hex, i) => h('i', { key: i, className: c('dual-swatch-dot'), style: { '--cs-swatch-c': hex } }))),
                                h('span', null, t('style_' + activeStyle.id)),
                                h(Icon, { kind: 'down', size: 11 })),
                              styleMenuOpen && h('div', { className: c('vis-style-popover'), role: 'menu' },
                                ...CURATED_DUAL_STYLES.map(sid => {
                                  const st = VISUAL_STYLES.find(v => v.id === sid) || activeStyle;
                                  return h('button', {
                                    type: 'button', key: sid,
                                    className: c('dual-style-item') + (activeStyle.id === sid ? ' ' + c('dual-popover-active') : ''),
                                    onClick: () => {
                                      setStyleMenuOpen(false);
                                      const tmpl = isEditorialDesign(note) ? EDITORIAL_TEMPLATE : NATIVE_TEMPLATE;
                                      model.change(note.id, { design: { ...applyVisualStyle(note, sid, tmpl), visualStrategy: activeVisualStrategy } });
                                      onNotify?.(t('toastStyleSwitched', { name: t('style_' + sid) }));
                                    },
                                  },
                                    h('img', { className: c('studio-style-thumb'), src: stylePreviewUrl(sid), alt: '', loading: 'lazy' }),
                                    h('span', null, t('style_' + sid)));
                                }))),
                            notePages.length > 0 && h('span', { className: c('vis-count') }, t('dualRenderedProgress', { done: notePages.filter(p => p.assetId).length, total: notePages.length })),
                            isWeChat && wechatViewpoints.length >= 2 && h('span', { className: c('vis-count') }, t('wechatViewpointsMatchBadge', { count: wechatViewpoints.length }))),
                          h('div', { className: c('vis-toolbar-right') },
                            notePages.length > 0
                              ? start && h(Button, {
                                  small: true, primary: true, disabled: !!state.pending.start,
                                  onClick: () => void handleAiGenerateImages(),
                                }, h(Icon, { kind: 'images', size: 13 }), t('visAiGenAllBtn'))
                              : note.body?.trim() && start && h(Button, {
                                  small: true, primary: true, disabled: !!state.pending.start,
                                  onClick: () => void handleAiPlanVisuals(),
                                }, h(Icon, { kind: 'spark', size: 13 }), t('dualAiPlanVisualsBtn')),
                            notePages.length > 0 && note.body?.trim() && start && h(Button, {
                              small: true, subtle: true, disabled: !!state.pending.start,
                              onClick: () => void handleAiPlanVisuals(),
                            }, h(Icon, { kind: 'spark', size: 12 }), t('visAiReplanBtn')),
                            h('div', { className: c('vis-more-wrap'), ref: visMoreRef },
                              h('button', {
                                type: 'button',
                                className: c('topbar-more-btn'),
                                'aria-expanded': visMoreOpen,
                                'aria-label': t('visMoreActionsBtn'),
                                title: t('visMoreActionsBtn'),
                                onClick: () => setVisMoreOpen(v => !v),
                              }, h(Icon, { kind: 'more', size: 15 })),
                              visMoreOpen && h('div', { className: c('vis-more-menu'), role: 'menu' },
                                h('button', {
                                  type: 'button', className: c('topbar-more-item'),
                                  onClick: () => {
                                    setVisMoreOpen(false);
                                    const fresh = createBlankPage(notePages);
                                    model.change(note.id, { pages: [...notePages, { ...fresh, role: isWeChat ? 'atmosphere' : 'takeaway' }] });
                                    setEditingPageId(fresh.id);
                                    setActiveSlide?.(notePages.length);
                                  },
                                }, h(Icon, { kind: 'plus', size: 14 }), t('visAddPageBtn')),
                                notePages.length > 0 && start && h('button', {
                                  type: 'button', className: c('topbar-more-item'), disabled: !!state.pending.start,
                                  onClick: () => { setVisMoreOpen(false); void handleLocalCompose(); },
                                }, h(Icon, { kind: 'layers', size: 14 }), t('dualDeliveryComposeAll')),
                                note.body?.trim() && h('button', {
                                  type: 'button', className: c('topbar-more-item'),
                                  onClick: () => {
                                    setVisMoreOpen(false);
                                    const useSplitFirst = isWeChat && wechatViewpoints.length >= 2;
                                    const built = useSplitFirst ? null : buildDraftFromUserCopy(note.body || '', { platform: effectivePlatform, pageCount: isWeChat ? undefined : 5, fallbackTitle: note.title });
                                    const nextPages = built?.pages?.length ? built.pages : splitBodyToPages(note);
                                    const nextBody = (isWeChat && nextPages.length > 1) ? autoPlaceWeChatFigures(note.body || '', nextPages, { replaceExisting: true }) : note.body;
                                    model.change(note.id, { pages: nextPages, ...(nextBody !== note.body ? { body: nextBody } : {}) });
                                    onNotify?.(t('toastBuiltFromCopy', { count: nextPages.length }));
                                  },
                                }, h(Icon, { kind: 'layers', size: 14 }), t('dualLocalSplitFallbackBtn')),
                                hasFinishedPages(note) && h('a', {
                                  className: c('topbar-more-item'),
                                  href: exportUrl(note.id),
                                  download: `${(note.title || 'studio-note').slice(0, 32)}.zip`,
                                  onClick: e => { setVisMoreOpen(false); if (entry?.dirty || entry?.saving) { e.preventDefault(); void downloadWorkZip(); } },
                                }, h(Icon, { kind: 'download', size: 14 }), t('dualDeliveryExportZip')),
                                h('button', {
                                  type: 'button', className: c('topbar-more-item'),
                                  onClick: () => {
                                    setVisMoreOpen(false);
                                    downloadTextFile((note.title || t('untitled')) + '.md', noteToMarkdown(note, account?.name || ''), 'text/markdown;charset=utf-8');
                                    onNotify?.(t('toastMarkdownExported'));
                                  },
                                }, h(Icon, { kind: 'download', size: 14 }), t('dualDeliveryExportMd')),
                                h('div', { className: c('topbar-more-divider') }),
                                onSettings && h('button', {
                                  type: 'button', className: c('topbar-more-item'),
                                  onClick: () => { setVisMoreOpen(false); onSettings('image'); },
                                }, h(Icon, { kind: 'settings', size: 14 }), t('visImageApiSettingsBtn')))))),

                        !imageApiReady && h('div', { className: c('vis-tip'), role: 'status' },
                          h('span', null, t('visApiMissingTip')),
                          onSettings && h('button', { type: 'button', className: c('dual-inline-link'), onClick: () => onSettings('image') }, t('visOpenSettingsLink'))),

                        echoAudit && echoAudit.echoCount > 0 && h('div', { className: c('dual-echo-warn'), role: 'status' },
                          h('span', null, t('dualEchoWarnBanner', { count: echoAudit.echoCount })),
                          start && h('button', {
                            type: 'button', className: c('dual-inline-link'), disabled: !!state.pending.start,
                            onClick: () => void handleAiPlanVisuals(),
                          }, t('visAiReplanBtn'))),

                        (() => {
                          const activeImageRun = Array.isArray(state.runs)
                            ? state.runs.find(r => r.noteId === note.id && ['images', 'compose'].includes(r.stage) && (activeRun(r) || r.status === 'awaiting-confirm'))
                            : null;
                          return h(React.Fragment, null,
                            activeImageRun && (() => {
                              const imgHealth = classifyTaskHealth(activeImageRun);
                              return h('div', { className: c('vis-live-bar'), role: 'status' },
                                h(TrafficLight, { light: imgHealth.light, variant: 'dot', title: t('trafficReason_' + imgHealth.reason.replace(/-/g, '_')) }),
                                h('span', null, t('visImageAutoApplyRunning')),
                                imgHealth.progress !== null && h('span', { className: c('muted') }, `${imgHealth.progress}%`),
                                h('span', { className: c('muted') }, formatDurationCompact(imgHealth.elapsedMs)),
                                h(TrafficLight, { light: imgHealth.light, variant: 'pill', label: t('trafficLight_' + imgHealth.light) }));
                            })(),
                            notePages.length === 0
                              ? h('div', { className: c('vis-empty') },
                                  h('div', { className: c('vis-empty-art') },
                                    h('img', {
                                      className: c('vis-empty-img'),
                                      src: stylePreviewUrl('scene-visual-craft'),
                                      alt: '',
                                      loading: 'lazy',
                                      onError: e => { e.currentTarget.style.display = 'none'; },
                                    }),
                                    h('div', { className: c('vis-fan'), 'aria-hidden': true },
                                      ...['apple-bento', 'kinfolk-linen', 'obsidian-gold'].map((sid, fi) =>
                                        h('img', { key: sid, className: c('vis-fan-card') + ' ' + c('vis-fan-card-' + fi), src: stylePreviewUrl(sid), alt: '', loading: 'lazy' })))),
                                  h('p', null, t('dualMediaEmptyHint')),
                                  h('div', { className: c('actions') },
                                    note.body?.trim() && start && h(Button, {
                                      primary: true, small: true, disabled: !!state.pending.start,
                                      onClick: () => void handleAiPlanVisuals(),
                                    }, h(Icon, { kind: 'spark', size: 13 }), t('dualAiPlanVisualsBtn')),
                                    h(Button, {
                                      small: true, subtle: true,
                                      onClick: () => {
                                        const fresh = createBlankPage([]);
                                        model.change(note.id, { pages: [{ ...fresh, role: isWeChat ? 'atmosphere' : 'hook-cover' }] });
                                        setEditingPageId(fresh.id);
                                      },
                                    }, h(Icon, { kind: 'plus', size: 13 }), t('visAddPageBtn'))))
                              : h('div', { className: c('studio-visual-board') },
                                  (() => {
                                    const idx = visualIndex;
                                    const pg = notePages[idx];
                                    const pgRole = inferVisualRole(pg, idx, effectivePlatform);
                                    const isEditing = editingPageId === pg.id;
                                    const pageImageBusy = !!(state.pending.start || (activeImageRun && (!activeImageRun.input?.pageId || activeImageRun.input.pageId === pg.id)));
                                    const ratioCls = isWeChat ? (idx === 0 ? 'vis-ratio-cover' : 'vis-ratio-wc') : 'vis-ratio-xhs';
                                    const updatePg = patch => model.change(note.id, { pages: notePages.map((it, i) => (i === idx ? { ...it, ...patch } : it)) });
                                    return h('article', {
                                      key: pg.id || idx,
                                      className: c('vis-card') + (isEditing ? ' ' + c('vis-card-editing') : ''),
                                    },
                                      h('div', { className: c('vis-frame') + ' ' + c(ratioCls) },
                                        pg.assetId
                                          ? h('button', {
                                              type: 'button', className: c('vis-thumb'),
                                              onClick: () => setLightboxIndex?.(idx),
                                            }, h('img', { src: assetUrl(pg.assetId), alt: pg.heading || pg.caption || '', loading: 'lazy' }))
                                          : h('div', { className: c('vis-placeholder') },
                                              h(Icon, { kind: 'images', size: 22 }),
                                              start && h(Button, {
                                                small: true, primary: true, disabled: pageImageBusy,
                                                onClick: () => void handleAiGenerateImages(pg.id),
                                              }, h(Icon, { kind: 'spark', size: 12 }), t(pageImageBusy ? 'visImageGenerating' : 'dualAiGenImagesBtn'))),
                                        h('div', { className: c('vis-top-left') },
                                          h('span', { className: c('vis-idx') }, String(idx + 1).padStart(2, '0')),
                                          h('button', {
                                            type: 'button',
                                            className: c('dual-role-badge') + (pgRole === 'atmosphere' ? ' ' + c('dual-role-atmo') : ''),
                                            title: t('dualRoleCycleHint'),
                                            onClick: () => cyclePageVisualRole(pg, idx),
                                          }, t('visualRole_' + pgRole))),
                                        h('div', { className: c('vis-float-actions') },
                                          start && h('button', {
                                            type: 'button', className: c('vis-regen-btn'), disabled: pageImageBusy,
                                            title: t(pg.assetId ? 'visRegenerateImageBtn' : 'visGenerateImageBtn'),
                                            onClick: () => void handleAiGenerateImages(pg.id),
                                          }, h(Icon, { kind: pg.assetId ? 'refresh' : 'spark', size: 13 }),
                                            h('span', null, t(pageImageBusy ? 'visImageGenerating' : (pg.assetId ? 'visRegenerateImageBtn' : 'visGenerateImageBtn')))),
                                          pg.assetId && h('a', {
                                            className: c('vis-icon-btn'),
                                            href: assetUrl(pg.assetId),
                                            download: `${safeSlug}-${String(idx + 1).padStart(2, '0')}.png`,
                                            title: t('dualHeroDownload'), 'aria-label': t('dualHeroDownload'),
                                          }, h(Icon, { kind: 'download', size: 13 })),
                                          notePages.length > 1 && h('button', {
                                            type: 'button', className: c('vis-icon-btn'),
                                            title: t('visDeleteCardBtn'), 'aria-label': t('visDeleteCardBtn'),
                                            onClick: () => {
                                              if (isEditing) setEditingPageId(null);
                                              model.change(note.id, { pages: notePages.filter((_, i) => i !== idx) });
                                              setActiveSlide?.(Math.min(idx, notePages.length - 2));
                                            },
                                          }, h(Icon, { kind: 'trash', size: 13 })))),
                                  h('div', { className: c('vis-foot') },
                                    h('strong', { className: c('vis-foot-title') }, pg.caption || pg.heading || pg.id),
                                    h('div', { className: c('vis-foot-actions') },
                                      h('button', {
                                        type: 'button', className: c('dual-inline-link'),
                                        onClick: () => {
                                          setInputText(t('dualCardChatEditPrefix', { index: idx + 1, id: pg.id || ('p' + (idx + 1)) }));
                                          openChat();
                                        },
                                      }, t('dualCardChatEditOne')),
                                      h('button', {
                                        type: 'button', className: c('dual-inline-link'),
                                        'aria-expanded': isEditing,
                                        onClick: () => setEditingPageId(prev => (prev === pg.id ? null : pg.id)),
                                      }, t(isEditing ? 'visDoneEditBtn' : 'studioPageSettings')))),
                                  isEditing && h('div', { className: c('vis-drawer') },
                                    h(LayoutPicker, { page: pg, index: idx, update: updatePg, t, native: isNativeDesign(note), local: isEditorialDesign(note) }),
                                    h('div', { className: c('vis-drawer-roles') },
                                      ...VISUAL_ROLES.map(r => h('button', {
                                        type: 'button', key: r,
                                        className: c('vis-seg-btn') + (pgRole === r ? ' ' + c('vis-seg-active') : ''),
                                        onClick: () => setPageRoleDirect(idx, r),
                                      }, t('visualRole_' + r)))),
                                    h('div', { className: c('vis-drawer-grid') },
                                      h('label', { className: c('vis-drawer-field') },
                                        h('small', null, t('visHeadingLabel')),
                                        h('input', { value: pg.heading || '', maxLength: 80, onChange: e => updatePg({ heading: e.target.value }) })),
                                      h('label', { className: c('vis-drawer-field') },
                                        h('small', null, t('visCaptionLabel')),
                                        h('input', { value: pg.caption || '', maxLength: 60, placeholder: t('dualCaptionPlaceholder'), onChange: e => updatePg({ caption: e.target.value }) }))),
                                    pgRole === 'atmosphere'
                                      ? h('p', { className: c('vis-drawer-hint') }, t('visAtmoNoCopyHint'))
                                      : h('label', { className: c('vis-drawer-field') },
                                          h('small', null, t('visCopyLabel')),
                                          h('textarea', { rows: 2, value: pg.copy || '', maxLength: 240, onChange: e => updatePg({ copy: e.target.value }) })),
                                    h('label', { className: c('vis-drawer-field') },
                                      h('small', null, t('visImagePromptLabel')),
                                      h('textarea', { rows: 2, value: pg.imagePrompt || '', maxLength: 2000, onChange: e => updatePg({ imagePrompt: e.target.value }) })),
                                    h('div', { className: c('vis-drawer-foot') },
                                      idx > 0 && h('button', { type: 'button', className: c('dual-inline-link'), onClick: () => { model.change(note.id, { pages: moveNotePage(notePages, idx, 0) }); setActiveSlide?.(0); } }, t('dualSetAsCover')),
                                      idx > 0 && h('button', { type: 'button', className: c('dual-inline-link'), onClick: () => { model.change(note.id, { pages: moveNotePage(notePages, idx, idx - 1) }); setActiveSlide?.(idx - 1); } }, t('visMoveUpBtn')),
                                      idx < notePages.length - 1 && h('button', { type: 'button', className: c('dual-inline-link'), onClick: () => { model.change(note.id, { pages: moveNotePage(notePages, idx, idx + 1) }); setActiveSlide?.(idx + 1); } }, t('visMoveDownBtn')),
                                      start && h('button', { type: 'button', className: c('dual-inline-link'), disabled: !!state.pending.start, onClick: () => void handleLocalCompose(pg.id) }, t('dualCardRedoOne')),
                                      h('button', { type: 'button', className: c('dual-inline-link'), onClick: () => setEditingPageId(null) }, t('visDoneEditBtn')))));
                                  })(),
                                  h('div', { className: c('studio-filmstrip'), role: 'group', 'aria-label': t('dualPanelVisual') },
                                    ...notePages.map((pg, idx) => h('button', {
                                      type: 'button', key: pg.id || idx, 'aria-pressed': idx === visualIndex,
                                      onClick: () => setActiveSlide?.(idx),
                                    },
                                      pg.assetId ? h('img', { src: assetUrl(pg.assetId), alt: '', loading: 'lazy' }) : h(Icon, { kind: 'images', size: 18 }),
                                      h('span', { title: pg.heading || pg.id }, t('page', { number: idx + 1 })),
                                      h('span', { className: c(pg.assetId ? 'studio-film-ready' : 'studio-film-pending'), title: t(pg.assetId ? 'studioPageReady' : 'dualCardNotRendered'), 'aria-label': t(pg.assetId ? 'studioPageReady' : 'dualCardNotRendered') }))))));
                        })())
                    : h('div', { className: c('dual-images-stage') + ' ' + c('studio-review-stage') },
                        h('div', { className: c('studio-grid') },
                          h(NoteEditor, {
                            key: `${note.id}-${workTab}`, entry, model, state, t, start, onSettings,
                            step: 'review',
                            setStep: s => setWorkTab(s === 'text' ? 'prose' : s === 'review' ? 'review' : 'visual'),
                            activeSlide, setActiveSlide,
                            onPreviewPage: idx => setFocusPageIndex?.(idx),
                            onZoom: idx => setLightboxIndex?.(idx),
                            onOpenProseModal: mode => setProseModalMode(mode || 'read'),
                            onFixSuggestion, onFillCopilot, onBrainstormHooks, onStartDerivative,
                            onCopyWeChatHtml, onOpenPushWeChat: () => setPushDraftOpen?.(true), onConvertPlatform, onNotify,
                            hideRevision: true, hideStepTabs: true,
                          }),
                          h(PreviewRail, {
                            key: note.id + '-rail', note, run: candidate, state, model, t, start,
                            onTopic: () => {}, onNewRun: () => {}, onSettings, onNotify, onCopyWeChatHtml,
                            previewRequest, previewCommand, focusPageIndex,
                            onZoom: idx => setLightboxIndex?.(idx),
                            onOpenProseModal: mode => setProseModalMode(mode || 'read'),
                            onSelectEditorStep: s => setWorkTab(s === 'text' ? 'prose' : s === 'review' ? 'review' : 'visual'),
                            onSelectSlide: setActiveSlide, onFixSuggestion, onFillCopilot, onEditRunInComposer,
                          }))))),
          infoOpen && h(RootModalPortal, {
            onEscape: () => setInfoOpen(false),
            render: () => h('div', { className: c('lightbox') + ' ' + c('prose-modal-backdrop'), role: 'dialog', 'aria-modal': true, 'aria-label': t('studioWorkInfo'), onClick: e => { if (e.target === e.currentTarget) setInfoOpen(false); } },
              h('div', { className: c('prose-modal-card') + ' ' + c('studio-info-panel') },
                h('header', { className: c('prose-modal-head') },
                  h('h2', null, t('studioWorkInfo')),
                  h(Button, { small: true, subtle: true, 'aria-label': t('close'), onClick: () => setInfoOpen(false) }, h(Icon, { kind: 'close', size: 15 }))),
                h('div', { className: c('studio-info-fields') },
                  note.body?.trim() && h(Button,{small:true,onClick:()=>{setInfoOpen(false);setCoverSource(note);}},h(Icon,{kind:'spark',size:14}),t('coverPlanner')),
                  Array.isArray(note.titles) && note.titles.length > 0 && h('div', { className: c('dual-alt-titles') },
                    h('small', null, t('dualAltTitlesLabel')),
                    ...note.titles.slice(0, 4).map((altTitle, aIdx) => h('button', {
                      type: 'button', key: aIdx,
                      className: c('dual-alt-title-chip') + (note.title === altTitle ? ' ' + c('dual-popover-active') : ''),
                      onClick: () => model.change(note.id, { title: altTitle }),
                    }, altTitle))),

                  h('div', { className: c('dual-quick-meta') },
                    h('label', { className: c('dual-quick-meta-field') },
                      h('small', null, t('dualMetaDigestLabel')),
                      h('input', {
                        value: note.digest || '', maxLength: 240,
                        placeholder: t('dualMetaDigestLabel'),
                        onChange: e => model.change(note.id, { digest: e.target.value }),
                      })),
                    h('label', { className: c('dual-quick-meta-field') },
                      h('small', null, t('dualMetaTopicsLabel')),
                      h('input', {
                        value: (note.topics || []).join(', '), maxLength: 200,
                        placeholder: t('dualMetaTopicsPlaceholder'),
                        onChange: e => model.change(note.id, { topics: e.target.value.split(/[,，\s#]+/).map(x => x.trim()).filter(Boolean).slice(0, 10) }),
                      }))),

                  h('div', { className: c('dual-doc-channel-right') },
                      h('select', {
                        className: c('layout-select'),
                        'aria-label': t('textLayoutLabel'),
                        value: activeTextLayout,
                        onChange: e => selectTextLayout(e.target.value),
                      }, ...textLayoutChoices.map(lid => h('option', { key: lid, value: lid }, t(textLayoutKeyPrefix + lid)))),
                      note.body?.trim() && h('button', {
                        type: 'button', className: c('dual-inline-link'), disabled: metaBusy || busy,
                        onClick: async () => {
                          const r = await model.extractProseMeta(note.id, { platform: effectivePlatform, accountId: note.accountId, title: note.title, body: note.body });
                          if (r?.meta) {
                            model.change(note.id, { ...(!note.title?.trim() && r.meta.title ? { title: r.meta.title } : {}), ...(r.meta.titles?.length ? { titles: r.meta.titles } : {}), ...(r.meta.digest ? { digest: r.meta.digest } : {}), ...(r.meta.topics?.length ? { topics: r.meta.topics } : {}) });
                            onNotify?.(t('toastMetaExtracted'));
                          }
                        },
                      }, h(Icon, { kind: 'wand', size: 12 }), t(metaBusy ? 'extractMetaWorking' : 'extractMetaBtn')))
                ))),
          }),
          lightboxIndex !== null && h(LightboxModal, { pages: note.pages, index: lightboxIndex, note, t, onClose: () => setLightboxIndex?.(null), onSelect: setLightboxIndex }),
          h(ArticlePreviewModal, {
            open: !!proseModalMode,
            onClose: () => setProseModalMode(null),
            initialMode: proseModalMode || 'read',
            platform: effectivePlatform,
            title: note.title, titles: note.titles || [], digest: note.digest || '', author: note.author || '',
            body: note.body || '', topics: note.topics || [], pages: note.pages || [], design: note.design || null,
            account, updatedAt: note.updatedAt, editable: true,
            dirty: !!entry?.dirty, saving: !!entry?.saving, canUndo: !!entry?.canUndo, canRedo: !!entry?.canRedo,
            onChangeBody: nextBody => model.change(note.id, { body: nextBody }),
            onChangeTitle: nextTitle => model.change(note.id, { title: nextTitle }),
            onChangeTheme: themeId => model.change(note.id, { design: { ...(note.design || defaultWeChatDesign()), wechatTheme: themeId } }),
            onUndo: () => model.undo(note.id), onRedo: () => model.redo(note.id),
            onSave: async () => { if (await model.save(note.id)) onNotify?.(t('toastSaved')); },
            onCopyRich: isWeChat ? (pseudoNote, themeId) => copyWeChatRichHtml({ ...note, body: pseudoNote.body, title: pseudoNote.title }, { themeId, account }) : null,
            onCopyPlain: async () => { const text = formatCopyText(note); if (text) { await navigator.clipboard?.writeText(text); onNotify?.(t('toastCopied')); } },
            busy: !!state.pending.start, t, onNotify,
          }),
          h(WeChatDraftPushDialog, { open: !!pushDraftOpen, onClose: () => setPushDraftOpen?.(false), note, state, model, t, onSettings, onNotify }),
          h(XhsDraftPushDialog, { open: !!xhsDraftOpen, onClose: () => setXhsDraftOpen(false), note, state, model, t, onNotify, requestStudio })));

  const worksRail = !startEmpty && worksRailOpen && h('aside', { className: c('works-rail'), 'aria-label': t('worksRailTitle') },
    h('div', { className: c('works-rail-head') },
      h('div', { className: c('works-rail-title') },
        h(Icon, { kind: 'panel', size: 14 }),
        h('strong', null, t('worksRailTitle')),
        h('span', { className: c('works-rail-count') }, state.notes.length)),
      h('div', { className: c('works-rail-head-actions') },
        h('button', {
          type: 'button',
          className: c('works-rail-new'),
          title: t('worksRailNewWork'),
          'aria-label': t('worksRailNewWork'),
          onClick: () => { setWorksDeleteId(null); onSelectNote?.(null); },
        }, h(Icon, { kind: 'plus', size: 13 }), h('span', null, t('navNewChat'))),
        h('button', {
          type: 'button',
          className: c('works-rail-toggle'),
          title: t('worksRailToggleClose'),
          'aria-label': t('worksRailToggleClose'),
          onClick: () => toggleWorksRail(false),
        }, h(Icon, { kind: 'left', size: 14 })))),
    h('div', { className: c('works-rail-tools') },
      h('input', {
        type: 'search',
        className: c('works-rail-search'),
        value: worksQuery,
        placeholder: t('worksRailSearch'),
        'aria-label': t('worksRailSearch'),
        onChange: e => setWorksQuery(e.target.value),
      }),
      h('div', { className: c('works-rail-tabs'), role: 'tablist', 'aria-label': t('accountPlatformLabel') },
        ...[['all', 'platformAll'], ['xiaohongshu', 'platformXhs'], ['wechat', 'platformWechat']].map(([pid, plbl]) => h('button', {
          type: 'button', key: pid, role: 'tab', 'aria-selected': worksFilter === pid,
          className: c('works-rail-tab') + (worksFilter === pid ? ' ' + c('works-rail-tab-active') : ''),
          onClick: () => setWorksFilter(pid),
        }, t(plbl))))),
    h('div', { className: c('works-rail-list') },
      railNotes.length === 0
        ? h('p', { className: c('works-rail-empty') }, t(state.notes.length ? 'worksRailNoMatch' : 'worksRailEmpty'))
        : railNotes.map(item => {
            const active = note?.id === item.id;
            const running = isNoteRunning(item.id);
            const confirming = worksDeleteId === item.id;
            const itemIsWc = item.platform === 'wechat';
            return h('div', { key: item.id, className: c('works-rail-row') },
              confirming
                ? h('div', { className: c('works-rail-confirm') },
                    h(Button, {
                      small: true, className: c('danger-btn'),
                      disabled: !!state.pending['delete:' + item.id],
                      onClick: async () => {
                        await model.deleteNote(item.id, item.revision);
                        setWorksDeleteId(null);
                      },
                    }, t('deleteNoteConfirm')),
                    h(Button, { small: true, subtle: true, onClick: () => setWorksDeleteId(null) }, t('cancel')))
                : h(React.Fragment, null,
                    h('button', {
                      type: 'button',
                      className: c('works-rail-item'),
                      'aria-pressed': active,
                      onClick: () => {
                        setWorksDeleteId(null);
                        onSelectNote?.(item.id);
                        setMobilePane('work');
                      },
                    },
                      h(Icon, { kind: itemIsWc ? 'wechat' : 'images', size: 14 }),
                      h('span', null,
                        h('strong', { title: item.title || t('untitled') }, item.title || t('untitled')),
                        h('small', { className: c('works-rail-item-meta') },
                          running && h('i', { className: c('pulse-dot') }),
                          h('span', null, [t(itemIsWc ? 'platformWechat' : 'platformXhs'), formatRailDate(item.updatedAt || item.createdAt)].filter(Boolean).join(' · '))))),
                    h('button', {
                      type: 'button',
                      className: c('works-rail-del'),
                      title: t('deleteNote'),
                      'aria-label': t('deleteNote'),
                      onClick: e => { e.stopPropagation(); setWorksDeleteId(item.id); },
                    }, h(Icon, { kind: 'trash', size: 12 }))));
          })));

  const dualStudio = h('div', {
    ref: studioRef,
    className: c('dual-studio') + (!note ? ' ' + c('studio-single') : '') + (startEmpty ? ' ' + c('studio-start') : '') + (chatCollapsed ? ' ' + c('studio-chat-collapsed') : '') + (draggingSplit ? ' ' + c('dual-dragging') : ''),
    style: { '--cs-dual-left-w': splitPct + '%' },
  },
    remember && h(Organizer.Memory,{key:memory.id,t,account,platform:effectivePlatform,memory,selection:selectionText,learn:()=>analyzeVoiceSamplesLocal([note?.body||'']).promptRule,canLearn:note?.body?.trim().length>=40,close:()=>setRemember(false)}),
    review && note && h(Organizer.Review,{t,edit:review,accept:acceptSelection,close:()=>setReview(null)}),
    coverSource && h(CoverIdeas,{note:coverSource,model,t,applied:()=>{
      setCoverSource(null);
      onNotify?.(t('platformXhs')==='小红书'?'已应用封面，可从版本历史恢复。':'Cover applied. Previous version saved.');
    },close:()=>setCoverSource(null),finish:draft=>{
      setCoverSource(null);
      onSelectNote(draft.id);
      onNotify?.(t('coverDraftSaved'));
    }}),
    h(AtelierPanel,{clip:shelfClip,memory,onOpenNote:onSelectNote,pane:atelier,open:setAtelier,close:()=>{setShelfClip('');setAtelier('');},t,note,state,model,input:inputText,account,platform:effectivePlatform,
      onPrompt:text=>{
        const next=[inputText,text].filter(Boolean).join('\n\n');
        if (next.length>50000) return false;
        setChatCollapsed(false); setMobilePane('chat'); setAiPaneTab('chat'); setInputText(next);
        requestAnimationFrame(()=>chatInputRef.current?.focus());
        return true;
      },
      onAttach:attachFromShelf,
    }),
    note && h('div', { key: 'mobile', className: c('dual-mobile-switch'), role: 'group', 'aria-label': t('dualWorkHeading') },
      ...[
        ['work', 'dualPaneWorkTab'],
        ['chat', 'dualPaneChatTab'],
      ].map(([k, lbl]) => h('button', {
        type: 'button', key: k,
        'aria-pressed': mobilePane === k,
        className: c('prose-mode-btn') + (mobilePane === k ? ' ' + c('prose-mode-active') : ''),
        onClick: () => setMobilePane(k),
      }, t(lbl)))),
    chatPane,
    note && !chatCollapsed && h('div', {
      key: 'split', role: 'separator', tabIndex: 0,
      'aria-orientation': 'vertical', 'aria-label': t('dualChatHeading'),
      'aria-valuemin': 23, 'aria-valuemax': 45, 'aria-valuenow': splitPct,
      className: c('dual-resizer') + (draggingSplit ? ' ' + c('dual-resizer-active') : ''),
      onMouseDown: startSplitDrag,
      onKeyDown: e => {
        if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
        e.preventDefault();
        const next = Math.max(23, Math.min(45, splitPct + (e.key === 'ArrowRight' ? 2 : -2)));
        setSplitPct(next);
        writeLocalVault(DUAL_SPLIT_KEY, next);
      },
      onDoubleClick: () => { setSplitPct(28); writeLocalVault(DUAL_SPLIT_KEY, 28); },
    }),
    workPane);

  return h('div', { className: c('studio-frame') + (worksRail ? ' ' + c('studio-frame-rail-open') : '') }, worksRail, dualStudio);
}

    function InspirationHub({
      activePlatform = 'xiaohongshu',
      onSwitchPlatform,
      state,
      model,
      t,
      ideaBank = [],
      onAddIdeas,
      onUpdateIdea,
      onRemoveIdea,
      onWriteIdea,
      onFillIdea,
      onTopic,
      onOpenNote,
      onNotify,
      initialSubTab = 'bank',
      accountId = '',
      setAccountId,
      topicRunId = null,
      setTopicRunId,
      start,
    }) {
      const normalizeTab = val => (val === 'hotspots' ? 'hotspots' : 'bank');
      const isWeChat = activePlatform === 'wechat';
      const [subTab, setSubTab] = useState(() => normalizeTab(initialSubTab));
      const [captureText, setCaptureText] = useState('');
      const [bankStatus, setBankStatus] = useState('all');
      const [bankFunnel, setBankFunnel] = useState('all');
      const [bankQuery, setBankQuery] = useState('');

      // AI Topic Generator state
      const [focusPillar, setFocusPillar] = useState('');
      const [focusFunnel, setFocusFunnel] = useState('all');
      const [aiSeed, setAiSeed] = useState('');
      const [batchIndex, setBatchIndex] = useState(1);
      const [engineOpen, setEngineOpen] = useState(false);

      // Live Multi-Platform Hotspot Radar state
      const [hotspots, setHotspots] = useState(null);
      const [fetchingHot, setFetchingHot] = useState(false);
      const [hotError, setHotError] = useState(null);
      const [hotSource, setHotSource] = useState('all');
      const [hotQuery, setHotQuery] = useState('');
      const [onlyRelevant, setOnlyRelevant] = useState(false);
      const [selectedHotIds, setSelectedHotIds] = useState([]);
      const [hotAngle, setHotAngle] = useState(XHS_HOTSPOT_ANGLES[0].id);
      const [hotNote, setHotNote] = useState('');
      const [enrichingHot, setEnrichingHot] = useState(false);
      const [customFeedOpen, setCustomFeedOpen] = useState(false);
      const [customFeedUrl, setCustomFeedUrl] = useState('');
      const HOTSPOT_HEIGHT_KEY = 'cs-ddb4-hot-panel-h-v1';
      const [hotPanelHeight, setHotPanelHeight] = useState(() => {
        try {
          const v = Number(typeof localStorage !== 'undefined' ? localStorage.getItem(HOTSPOT_HEIGHT_KEY) : 0);
          return Number.isFinite(v) && v >= 220 && v <= 1600 ? Math.round(v) : null;
        } catch {
          return null;
        }
      });
      const [hotDragging, setHotDragging] = useState(false);
      const hotGridRef = useRef(null);
      const hotResizeCleanupRef = useRef(null);

      useEffect(() => () => hotResizeCleanupRef.current?.(), []);

      const resetHotResize = () => {
        setHotPanelHeight(null);
        try { if (typeof localStorage !== 'undefined') localStorage.removeItem(HOTSPOT_HEIGHT_KEY); } catch {}
      };
      const startHotResize = event => {
        if (event.button && event.button !== 0) return;
        event.preventDefault();
        hotResizeCleanupRef.current?.();
        const startY = event.clientY;
        const startH = hotGridRef.current?.getBoundingClientRect().height || hotPanelHeight || 520;
        let lastH = Math.round(startH);
        setHotDragging(true);
        const onMove = ev => {
          lastH = Math.round(Math.min(1600, Math.max(220, startH + (ev.clientY - startY))));
          setHotPanelHeight(lastH);
        };
        const cleanup = () => {
          window.removeEventListener('pointermove', onMove);
          window.removeEventListener('pointerup', onUp);
          window.removeEventListener('pointercancel', onUp);
          hotResizeCleanupRef.current = null;
        };
        const onUp = () => {
          cleanup();
          setHotDragging(false);
          try { if (typeof localStorage !== 'undefined') localStorage.setItem(HOTSPOT_HEIGHT_KEY, String(lastH)); } catch {}
        };
        hotResizeCleanupRef.current = cleanup;
        window.addEventListener('pointermove', onMove);
        window.addEventListener('pointerup', onUp);
        window.addEventListener('pointercancel', onUp);
      };

      useEffect(() => {
        if (initialSubTab) setSubTab(normalizeTab(initialSubTab));
      }, [initialSubTab]);

      const platformAccounts = state.accounts.filter(a => {
        const p = a.platform || 'xiaohongshu';
        return p === activePlatform || p === 'all' || a.id === accountId;
      });
      const activeAccount = accountId ? (state.accounts.find(a => a.id === accountId) || null) : null;
      const platformNotes = useMemo(() => state.notes.filter(n => (n.platform || 'xiaohongshu') === activePlatform), [state.notes, activePlatform]);
      const platformIdeas = useMemo(() => ideaBank.filter(it => (it.platform || 'xiaohongshu') === activePlatform), [ideaBank, activePlatform]);
      const metrics = useMemo(() => computeIdeaBankMetrics(platformIdeas, platformNotes, activeAccount, { weeklyCadence: 3 }), [platformIdeas, platformNotes, activeAccount]);

      const savedTitleSet = useMemo(() => new Set(platformIdeas.map(it => it.title.trim())), [platformIdeas]);

      // Latest topics run for this platform
      const latestTopicsRun = (topicRunId && (state.runDetails[topicRunId] || state.runs.find(r => r.id === topicRunId)))
        || state.runs.find(r => r.stage === 'topics' && (r.platform || r.input?.platform || 'xiaohongshu') === activePlatform)
        || null;
      const detailedTopicsRun = latestTopicsRun ? (state.runDetails[latestTopicsRun.id] || latestTopicsRun) : null;
      useEffect(() => {
        if (latestTopicsRun && !state.runDetails[latestTopicsRun.id]) void model.readRun(latestTopicsRun.id);
      }, [latestTopicsRun?.id]);

      const launchInfiniteTopics = async ({ pillarOverride = null, funnelOverride = null, seedOverride = null, nextBatch = false } = {}) => {
        const nextIdx = nextBatch ? batchIndex + 1 : batchIndex;
        if (nextBatch) setBatchIndex(nextIdx);
        const built = buildInfiniteXhsTopicPrompt({
          account: activeAccount,
          notes: platformNotes,
          ideaBank: platformIdeas,
          focusPillar: pillarOverride !== null ? pillarOverride : focusPillar,
          focusFunnel: funnelOverride !== null ? funnelOverride : focusFunnel,
          customSeed: seedOverride !== null ? seedOverride : aiSeed,
          batchIndex: nextIdx,
          platform: activePlatform,
        });
        setSubTab('bank');
        setEngineOpen(true);
        const run = await start({
          stage: 'topics',
          platform: activePlatform,
          brief: built.brief,
          recipe: built.recipe,
          materials: built.materials,
          pageCount: isWeChat ? 4 : 5,
          ...(activeAccount?.id ? { accountId: activeAccount.id } : {}),
        });
        if (run) {
          setTopicRunId?.(run.id);
          onNotify?.(t('inspireHubAiStarted'));
        }
      };

      const handleQuickCapture = () => {
        const raw = captureText.trim();
        if (!raw) return;
        const item = normalizeIdeaBankItem({
          platform: activePlatform,
          title: Array.from(raw).slice(0, 26).join(''),
          brief: raw,
          pillar: focusPillar || activeAccount?.pillars?.[0] || '',
          funnel: focusFunnel === 'all' ? 'save' : focusFunnel,
          source: 'manual',
          sourceLabel: t('ideaSource_manual'),
        });
        onAddIdeas?.([item]);
        setCaptureText('');
        setSubTab('bank');
        setBankStatus('queued');
      };

      const handleSeedStarterIdeas = () => {
        const seeded = INSPIRATION_DECK.slice(0, 6).map(sp => normalizeIdeaBankItem({
          platform: activePlatform,
          title: sp.title,
          brief: sp.brief,
          angle: sp.angle,
          recipe: sp.recipe,
          styleId: sp.styleId,
          funnel: sp.recipe === 'comparison' ? 'search' : sp.recipe === 'explainer' ? 'traffic' : 'save',
          source: 'matrix',
          sourceLabel: t('ideaSource_starter'),
        }));
        onAddIdeas?.(seeded);
      };

      const loadHotspots = async (force = false, feedOverride = null) => {
        if (fetchingHot) return;
        setFetchingHot(true);
        setHotError(null);
        try {
          const feed = feedOverride !== null ? feedOverride : customFeedUrl;
          const res = await model.fetchHotspots({ force, ...(feed.trim() ? { customFeedUrl: feed.trim() } : {}) });
          if (res?.error) {
            setHotError(res.error);
          } else if (res?.hotspots) {
            setHotspots(res.hotspots);
            if (force && res.hotspots.items?.length) {
              onNotify?.(t('toastHotspotsLoaded', { count: res.hotspots.items.length }));
            }
          }
        } catch (err) {
          setHotError({ code: err?.code, message: err?.message || t('hotspotFetchFailed') });
        } finally {
          setFetchingHot(false);
        }
      };
      useEffect(() => {
        if (subTab === 'hotspots' && !(hotspots || state.hotspots) && !fetchingHot) void loadHotspots(false);
      }, [subTab]);

      const activeHotData = hotspots || state.hotspots;
      const allHotItems = activeHotData?.items || [];
      const hotSourceCounts = allHotItems.reduce((acc, it) => { acc[it.source] = (acc[it.source] || 0) + 1; return acc; }, {});
      const hotQ = hotQuery.trim().toLowerCase();
      const visibleHotItems = allHotItems
        .map(it => ({ item: it, rel: scoreHotspotForAccount(it, activeAccount) }))
        .filter(({ item: it, rel }) => {
          if (hotSource !== 'all' && it.source !== hotSource) return false;
          if (onlyRelevant && activeAccount && rel.score <= 0) return false;
          if (hotQ && !(it.title.toLowerCase().includes(hotQ) || (it.summary || '').toLowerCase().includes(hotQ) || (it.sourceLabel || '').toLowerCase().includes(hotQ))) return false;
          return true;
        })
        .sort((a, b) => (b.rel.score - a.rel.score) || ((a.item.rank || 99) - (b.item.rank || 99)));
      const selectedHotTopics = allHotItems.filter(it => selectedHotIds.includes(it.id));
      const toggleHotTopic = id => setSelectedHotIds(prev => prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id].slice(-3));

      const buildHotspotIdea = async () => {
        if (!selectedHotTopics.length) return null;
        setEnrichingHot(true);
        try {
          let contextSnippets = [];
          try {
            const ctx = await model.fetchHotspotContext(selectedHotTopics);
            contextSnippets = Array.isArray(ctx?.snippets) ? ctx.snippets : [];
          } catch {}
          if (activePlatform === 'wechat') {
            const wcBuilt = buildWeChatFromHotspotsBrief(selectedHotTopics, { angle: 'deep_dive', customNote: hotNote, account: activeAccount, contextSnippets });
            return { ...wcBuilt, title: selectedHotTopics[0]?.title || '', angle: hotAngle, recipe: 'explainer', funnel: 'trust' };
          }
          return buildXhsFromHotspotsBrief(selectedHotTopics, { angle: hotAngle, customNote: hotNote, account: activeAccount, contextSnippets });
        } finally {
          setEnrichingHot(false);
        }
      };

      // Filtered Backlog
      const bankQ = bankQuery.trim().toLowerCase();
      const visibleIdeas = platformIdeas.filter(it => {
        if (bankStatus !== 'all' && it.status !== bankStatus) return false;
        if (bankFunnel !== 'all' && it.funnel !== bankFunnel) return false;
        if (bankQ && !(it.title.toLowerCase().includes(bankQ) || it.brief.toLowerCase().includes(bankQ) || it.angle.toLowerCase().includes(bankQ) || it.pillar.toLowerCase().includes(bankQ))) return false;
        return true;
      });

      return h('section', { className: c('page') + ' ' + c('management-page') + ' ' + c('inspire-hub-page') },
        h(SectionHead, { title: t('inspireHubTitle') },
          h('div', { className: c('management-context') },
            onSwitchPlatform && h('div', { className: c('segmented-mini'), role: 'group', 'aria-label': t('accountPlatformLabel') },
              ...[['xiaohongshu', 'platformXhs'], ['wechat', 'platformWechat']].map(([id, label]) => h('button', {
                type: 'button', key: id, 'aria-pressed': activePlatform === id,
                onClick: () => onSwitchPlatform(id),
              }, t(label)))),
            platformAccounts.length > 0 && h('select', {
              className: c('inspire-acct-select'),
              'aria-label': t('account'),
              value: activeAccount?.id || '',
              onChange: e => { setAccountId?.(e.target.value); setFocusPillar(''); },
            }, h('option', { value: '' }, t('noAccount')),
              ...platformAccounts.map(a => h('option', { key: a.id, value: a.id }, a.name))))),

        h('nav', { className: c('inspire-hub-tabs'), role: 'tablist', 'aria-label': t('inspireHubTitle') },
          ...[
            { id: 'bank', icon: 'bookmark', label: 'inspireSubTabBankAndAi', count: metrics.queuedCount + metrics.scheduledCount },
            { id: 'hotspots', icon: 'orbit', label: 'inspireSubTabHotspots', count: allHotItems.length },
          ].map(item => h('button', {
            type: 'button', key: item.id, role: 'tab',
            'aria-selected': subTab === item.id,
            'aria-pressed': subTab === item.id,
            className: c('inspire-hub-tab') + (subTab === item.id ? ' ' + c('inspire-hub-tab-active') : ''),
            onClick: () => setSubTab(item.id),
          },
            h(Icon, { kind: item.icon, size: 14 }),
            h('span', null, t(item.label)),
            item.count > 0 && h('small', { className: c('tab-meta') }, item.count)))),

        h(InspirationRadarCockpit, {
          metrics,
          hotspotTotal: allHotItems.length,
          hotspotRelevant: allHotItems.filter(it => scoreHotspotForAccount(it, activeAccount).score > 0).length,
          bankFunnel,
          subTab,
          busy: detailedTopicsRun?.status === 'running' || detailedTopicsRun?.status === 'queued',
          t,
          onSelectAxis: axisId => {
            if (axisId === 'hotspots') {
              setSubTab('hotspots');
              if (!allHotItems.length && !fetchingHot) void loadHotspots(false);
            } else {
              setSubTab('bank');
              setBankFunnel(prev => (prev === axisId ? 'all' : axisId));
            }
          },
          onFillGap: weakest => {
            setFocusFunnel(weakest);
            setBankFunnel('all');
            void launchInfiniteTopics({ funnelOverride: weakest });
          },
        }),

        subTab === 'bank' && h('div', { className: c('inspire-hub-section') },
          h('section', { className: c('management-panel') + ' ' + c('inspire-capture-panel') },
            h('form', {
              className: c('inspire-capture-bar'),
              onSubmit: e => { e.preventDefault(); handleQuickCapture(); },
            },
              h('input', {
                value: captureText, maxLength: 300,
                'aria-label': t('studioIdeaCapture'),
                placeholder: t('studioIdeaCapture'),
                onChange: e => setCaptureText(e.target.value),
              }),
              h(Button, { type: 'submit', primary: true, disabled: !captureText.trim() }, h(Icon, { kind: 'plus', size: 14 }), t('inspireCaptureSaveBtn'))),
            h('details', {
              className: c('inspire-engine-card'), open: engineOpen,
              onToggle: e => setEngineOpen(e.currentTarget.open),
            },
              h('summary', null,
                h(Icon, { kind: 'spark', size: 15 }),
                h('strong', null, t('inspireAiEngineTitle')),
                detailedTopicsRun && h('small', null, t(activeRun(detailedTopicsRun) ? 'tasksMetricActive' : detailedTopicsRun.status))),
              h('div', { className: c('studio-engine-body') },
                activeAccount?.pillars?.length > 0 && h('div', { className: c('picker-group') },
                  h('small', null, t('inspireFocusPillarLabel')),
                  h('div', { className: c('chip-row') },
                    h('button', { type: 'button', className: c('quick-chip') + (!focusPillar ? ' ' + c('chip-active') : ''), onClick: () => setFocusPillar('') }, t('all')),
                    ...activeAccount.pillars.map(p => h('button', {
                      type: 'button', key: p,
                      className: c('quick-chip') + (focusPillar === p ? ' ' + c('chip-active') : ''),
                      onClick: () => setFocusPillar(focusPillar === p ? '' : p),
                    }, p)))),

                h('div', { className: c('picker-group') },
                  h('small', null, t('inspireFocusFunnelLabel')),
                  h('div', { className: c('chip-row') },
                    h('button', { type: 'button', className: c('quick-chip') + (focusFunnel === 'all' ? ' ' + c('chip-active') : ''), onClick: () => setFocusFunnel('all') }, t('inspireFunnelBalanced')),
                    ...XHS_CONTENT_FUNNELS.map(f => h('button', {
                      type: 'button', key: f.id,
                      className: c('quick-chip') + (focusFunnel === f.id ? ' ' + c('chip-active') : ''),
                      title: t(f.descKey),
                      onClick: () => setFocusFunnel(f.id),
                    }, t(f.labelKey))))),

                h('div', { className: c('inspire-seed-row') },
                  h('input', { value: aiSeed, maxLength: 200, 'aria-label': t('inspireAiSeedPlaceholder'), placeholder: t('inspireAiSeedPlaceholder'), onChange: e => setAiSeed(e.target.value) }),
                  h(Button, {
                    small: true, primary: true, disabled: !!state.pending.start,
                    onClick: () => void launchInfiniteTopics({
                      seedOverride: aiSeed.trim() || captureText.trim(), nextBatch: !!detailedTopicsRun,
                    }),
                  }, h(Icon, { kind: 'spark', size: 14 }), t(state.pending.start ? 'starting' : 'studioGenerateIdeas'))),

                detailedTopicsRun && h('div', { className: c('inspire-ai-results') },
                  activeRun(detailedTopicsRun)
                    ? h(Progress, { run: detailedTopicsRun, t, state })
                    : detailedTopicsRun.result?.topics?.length > 0
                      ? h(React.Fragment, null,
                          h('div', { className: c('row') },
                            h('strong', null, t('topicBatchCount', { count: detailedTopicsRun.result.topics.length })),
                            h('div', { className: c('actions') },
                              h(Button, {
                                small: true, primary: true,
                                onClick: () => onAddIdeas?.(detailedTopicsRun.result.topics.map(tp => topicCardToIdeaItem(tp, { platform: activePlatform, pillar: focusPillar, funnel: focusFunnel === 'all' ? undefined : focusFunnel, source: 'ai', sourceLabel: t('ideaSource_ai') }))),
                              }, h(Icon, { kind: 'bookmark', size: 13 }), t('ideaSaveAllBtn', { count: detailedTopicsRun.result.topics.length })),
                              h(Button, { small: true, disabled: !!state.pending.start, onClick: () => void launchInfiniteTopics({ nextBatch: true }) }, h(Icon, { kind: 'refresh', size: 13 }), t('inspireAiRerollBtn')))),
                          h('div', { className: c('idea-bank-grid') },
                            ...detailedTopicsRun.result.topics.map((tp, idx) => {
                              const alreadySaved = savedTitleSet.has(tp.title.trim());
                              const dup = findSimilarPublishedNote(tp.title, platformNotes);
                              return h('article', { key: tp.id || idx, className: c('idea-bank-card') },
                                h('div', { className: c('idea-card-top') },
                                  h('span', { className: c('eyebrow') }, String(idx + 1).padStart(2, '0')),
                                  tp.audience && h('span', { className: c('badge') }, tp.audience)),
                                h('h4', null, tp.title),
                                h('p', { className: c('idea-card-brief') }, tp.angle),
                                tp.outline?.length > 0 && h('ul', { className: c('idea-card-outline') }, ...tp.outline.slice(0, 4).map((l, i) => h('li', { key: i }, l))),
                                tp.reason && h('small', { className: c('muted') }, tp.reason),
                                dup && h('div', { className: c('idea-dup-warn') }, h(Icon, { kind: 'alert', size: 12 }), h('span', null, t('ideaDuplicateWarn', { title: dup.title }))),
                                h('div', { className: c('idea-card-actions') },
                                  h(Button, { primary: true, small: true, disabled: !!state.pending.create || !!state.pending.start, onClick: () => onTopic?.(tp, detailedTopicsRun) }, t('topicUse'), h(Icon, { kind: 'arrow', size: 13 })),
                                  h(Button, {
                                    small: true, subtle: !alreadySaved, disabled: alreadySaved,
                                    onClick: () => onAddIdeas?.([topicCardToIdeaItem(tp, { platform: activePlatform, pillar: focusPillar, funnel: focusFunnel === 'all' ? undefined : focusFunnel, source: 'ai', sourceLabel: t('ideaSource_ai') })]),
                                  }, h(Icon, { kind: alreadySaved ? 'check' : 'bookmark', size: 12 }), t(alreadySaved ? 'ideaSavedTag' : 'ideaSaveOneBtn'))));
                            })))
                      : detailedTopicsRun.error && h('p', { className: c('error') }, formatRunError(detailedTopicsRun, t)))))),

          h('section', { className: c('management-panel') + ' ' + c('inspire-saved-panel') },
          h('div', { className: c('inspire-bank-toolbar') },
            h('div', { className: c('segmented-mini'), role: 'group', 'aria-label': t('studioFilterStatus') },
              ...[
                ['all', 'all', metrics.total],
                ['queued', 'ideaStatus_queued', metrics.queuedCount],
                ['scheduled', 'ideaStatus_scheduled', metrics.scheduledCount],
                ['used', 'ideaStatus_used', metrics.usedCount],
              ].map(([id, lbl, cnt]) => h('button', {
                type: 'button', key: id,
                'aria-pressed': bankStatus === id,
                onClick: () => setBankStatus(id),
              }, t(lbl), h('small', null, cnt)))),
            h('div', { className: c('inspire-bank-right') },
              bankFunnel !== 'all' && h('button', {
                type: 'button',
                className: c('inspire-active-filter'),
                'aria-label': t('inspireClearFiltersBtn'),
                title: t('inspireClearFiltersBtn'),
                onClick: () => setBankFunnel('all'),
              }, t('funnel_' + bankFunnel), h(Icon, { kind: 'close', size: 11 })),
              h('select', { value: bankFunnel, 'aria-label': t('inspireFunnelFilter'), onChange: e => setBankFunnel(e.target.value) },
                h('option', { value: 'all' }, t('inspireFunnelAll')),
                ...XHS_CONTENT_FUNNELS.map(f => h('option', { key: f.id, value: f.id }, t(f.labelKey)))),
              h('input', { type: 'search', value: bankQuery, 'aria-label': t('inspireBankSearch'), placeholder: t('inspireBankSearch'), onChange: e => setBankQuery(e.target.value) }))),

          visibleIdeas.length === 0
            ? h(Empty, { title: t(metrics.total ? 'studioIdeasNoMatches' : 'ideaBankEmptyTitle'), detail: metrics.total ? undefined : t('studioIdeasEmptyHelp'), icon: 'inspire', artwork: metrics.total ? '' : 'scene-inspire-atlas' },
                metrics.total > 0
                  ? h(Button, { onClick: () => { setBankFunnel('all'); setBankStatus('all'); setBankQuery(''); } }, h(Icon, { kind: 'refresh', size: 14 }), t('inspireClearFiltersBtn'))
                  : h(Button, { onClick: handleSeedStarterIdeas }, h(Icon, { kind: 'plus', size: 14 }), t('ideaSeedStarterBtn')))
            : h('div', { className: c('inspire-idea-list') },
                ...visibleIdeas.map(item => {
                  const dup = item.status === 'queued' ? findSimilarPublishedNote(item.title, platformNotes) : null;
                  const fId = ['traffic', 'save', 'search', 'trust'].includes(item.funnel) ? item.funnel : 'traffic';
                  const fIcon = fId === 'save' ? 'bookmark' : fId === 'search' ? 'search' : fId === 'trust' ? 'shield' : 'zap';
                  const metaLine = [item.sourceLabel, item.scheduledAt].filter(Boolean).join(' · ');
                  return h('article', { key: item.id, className: c('inspire-idea-row') + ' ' + c('idea-row-' + fId) },
                    h('div', { className: c('idea-row-head') },
                      h('div', { className: c('idea-row-head-left') },
                        h('span', { className: c('idea-funnel-pill') + ' ' + c('idea-funnel-' + fId) },
                          h(Icon, { kind: fIcon, size: 12 }),
                          h('span', null, t('funnel_' + fId)))),
                      h('div', { className: c('idea-row-head-right') },
                        metaLine && h('small', { title: metaLine }, metaLine),
                        h('button', { type: 'button', className: c('icon-btn'), title: t('deleteRun'), 'aria-label': t('deleteRun'), onClick: () => onRemoveIdea?.(item.id) }, h(Icon, { kind: 'trash', size: 13 })))),
                    h('div', { className: c('inspire-idea-copy') },
                      h('h4', null, item.title),
                      item.brief && h('p', { className: c('idea-card-brief') }, item.brief),
                      (item.angle || item.outline?.length > 0) && h('details', { className: c('inspire-idea-details') },
                        h('summary', null, t('inspectRun')),
                        item.angle && h('small', null, item.angle, item.audience ? ' · ' + item.audience : ''),
                        item.outline?.length > 0 && h('ul', { className: c('idea-card-outline') }, ...item.outline.slice(0, 3).map((line, idx) => h('li', { key: idx }, line)))),
                      dup && h('div', { className: c('idea-dup-warn') }, h(Icon, { kind: 'alert', size: 12 }), h('span', null, t('ideaDuplicateWarn', { title: dup.title })))),
                    h('div', { className: c('idea-card-actions') },
                      item.noteId && item.status !== 'queued'
                        ? h(Button, { small: true, onClick: () => onOpenNote?.(item.noteId) }, t('openNote'))
                        : h(Button, { primary: true, small: true, disabled: !!state.pending.create || !!state.pending.start, onClick: () => void onWriteIdea?.(item, activeAccount?.id || '') }, t('ideaWriteNowBtn')),
                      h(Button, { small: true, subtle: true, onClick: () => onFillIdea?.(item, activeAccount?.id || '') }, t('inspireUseBrief'))));
                })))),

        /* SUB-TAB 2: Live Multi-Platform Hotspots */
        subTab === 'hotspots' && h('div', { className: c('inspire-hub-section') },
          h('section', { className: c('management-panel') + ' ' + c('inspire-hot-panel') },
            h('div', { className: c('inspire-hot-toolbar') },
              h('input', { type: 'search', 'aria-label': t('hotspotSearchPlaceholder'), value: hotQuery, maxLength: 60, placeholder: t('hotspotSearchPlaceholder'), onChange: e => setHotQuery(e.target.value) }),
              h('select', { value: hotSource, 'aria-label': t('studioHotSource'), onChange: e => setHotSource(e.target.value) },
                ...WECHAT_HOTSPOT_SOURCES.map(src => {
                  const count = src.id === 'all' ? allHotItems.length : (hotSourceCounts[src.id] || 0);
                  return h('option', { value: src.id, key: src.id }, t(src.labelKey), count > 0 ? ' (' + count + ')' : '');
                })),
              activeAccount && h(Button, { small: true, 'aria-pressed': onlyRelevant, onClick: () => setOnlyRelevant(v => !v), className: onlyRelevant ? c('chip-active') : '' }, t('hotOnlyRelevant')),
              h(Button, { small: true, subtle: !customFeedOpen, 'aria-expanded': customFeedOpen, onClick: () => setCustomFeedOpen(v => !v) }, t('hotspotCustomFeedToggle')),
              h(Button, { small: true, primary: !allHotItems.length, disabled: fetchingHot, onClick: () => void loadHotspots(true) }, h(Icon, { kind: 'refresh', size: 13 }), t(fetchingHot ? 'hotspotRefreshingBtn' : 'hotspotRefreshBtn'))),
            activeHotData?.fetchedAt && h('small', { className: c('inspire-hot-time') }, t('hotspotUpdatedAt', { time: new Date(activeHotData.fetchedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) })),

            customFeedOpen && h('div', { className: c('wc-custom-feed-box') },
              h('div', { className: c('wc-breakdown-url-mini') },
                h('input', { type: 'url', value: customFeedUrl, maxLength: 2048, placeholder: t('hotspotCustomFeedPlaceholder'), onChange: e => setCustomFeedUrl(e.target.value) }),
                h(Button, { small: true, disabled: !customFeedUrl.trim() || fetchingHot, onClick: () => void loadHotspots(true) }, t('hotspotRefreshBtn')))),

            hotError && h('div', { className: c('notice'), role: 'alert' }, h('p', null, hotError.message)),

            allHotItems.length > 0 && h('div', { className: c('hot-source-strip'), role: 'group', 'aria-label': t('studioHotSource') },
              ...WECHAT_HOTSPOT_SOURCES.filter(src => src.id === 'all' || (hotSourceCounts[src.id] || 0) > 0).map(src => {
                const count = src.id === 'all' ? allHotItems.length : (hotSourceCounts[src.id] || 0);
                const pct = allHotItems.length > 0 ? Math.max(8, Math.round((count / allHotItems.length) * 100)) : 0;
                const active = hotSource === src.id;
                return h('button', {
                  type: 'button',
                  key: src.id,
                  className: c('hot-source-pill') + (active ? ' ' + c('hot-source-pill-active') : ''),
                  onClick: () => setHotSource(src.id),
                },
                  h('span', null, t(src.labelKey)),
                  h('strong', null, count),
                  h('i', { className: c('hot-source-mini-bar'), style: { width: pct + '%' } }));
              })),

            allHotItems.length === 0 && fetchingHot
              ? h(Empty, { title: t('hotspotRefreshingBtn'), detail: t('hotspotFetchingHint'), icon: 'orbit', artwork: 'scene-inspire-atlas' })
              : allHotItems.length === 0
                ? h(Empty, { title: t('hotspotEmpty'), detail: t('hotspotEmptyRetryHint'), icon: 'orbit', artwork: 'scene-inspire-atlas' })
                : visibleHotItems.length === 0 ? h(Empty, { title: t('studioIdeasNoMatches'), icon: 'orbit', artwork: 'scene-inspire-atlas' })
                : h(React.Fragment, null,
                  h('div', {
                    ref: hotGridRef,
                    className: c('wc-hotspots-grid'),
                    style: hotPanelHeight ? { height: hotPanelHeight + 'px' } : undefined,
                  },
                    ...visibleHotItems.map(({ item, rel }, idx) => {
                      const checked = selectedHotIds.includes(item.id);
                      const sigPct = Math.min(100, Math.max(18, rel.score > 0 ? 45 + rel.score * 18 : Math.max(18, 84 - idx * 4)));
                      return h('article', {
                        key: item.id,
                        className: c('wc-hotspot-item') + (checked ? ' ' + c('wc-hotspot-active') : ''),
                        onClick: () => toggleHotTopic(item.id),
                      },
                        h('input', { type: 'checkbox', checked, onChange: () => toggleHotTopic(item.id), onClick: e => e.stopPropagation(), 'aria-label': item.title }),
                        h('span', { className: c('hot-rank') + (idx < 3 ? ' ' + c('hot-rank-top') : '') }, String(idx + 1).padStart(2, '0')),
                        h('div', { className: c('wc-hotspot-copy') },
                          h('div', { className: c('wc-hotspot-title-row') },
                            h('strong', null, item.title),
                            rel.score > 0 && h('span', { className: c('wc-hotspot-match'), title: rel.matched.join(' · ') }, t('hotRelevantTag'))),
                          h('div', { className: c('wc-hotspot-meta') },
                            h('small', null, item.sourceLabel || item.source),
                            item.heat && h('small', null, item.heat),
                            item.summary && (() => {
                              const cleanSum = String(item.summary).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
                              return cleanSum && cleanSum !== item.title ? h('small', { className: c('wc-hotspot-sum') }, cleanSum) : null;
                            })()),
                          h('div', { className: c('hot-signal-bar'), 'aria-hidden': true },
                            h('i', { className: c('hot-signal-fill'), style: { width: sigPct + '%' } }))));
                    })),
                  h('div', {
                    className: c('inspire-hot-resizer') + (hotDragging ? ' ' + c('inspire-hot-resizer-active') : ''),
                    role: 'separator',
                    'aria-orientation': 'horizontal',
                    'aria-label': t('hotspotResizeHint'),
                    title: t('hotspotResizeHint'),
                    onPointerDown: startHotResize,
                    onDoubleClick: resetHotResize,
                  }, h('span', { className: c('inspire-hot-resizer-bar') }))),

            selectedHotTopics.length > 0 && h('div', { className: c('wc-ref-controls') },
              h('div', { className: c('wc-ref-angles') },
                h('span', { className: c('badge') + ' ' + c('status-completed') }, t('hotspotSelectedCount', { count: selectedHotTopics.length })),
                h('div', { className: c('chip-row') },
                  ...XHS_HOTSPOT_ANGLES.map(a => h('button', {
                    type: 'button', key: a.id,
                    className: c('quick-chip') + (hotAngle === a.id ? ' ' + c('chip-active') : ''),
                    onClick: () => setHotAngle(a.id),
                  }, t(a.labelKey))))),
              h('div', { className: c('wc-hub-action-row') },
                h('input', { value: hotNote, maxLength: 400, placeholder: t('refNotePlaceholder'), onChange: e => setHotNote(e.target.value) }),
                h('div', { className: c('actions') },
                  h(Button, {
                    small: true, disabled: enrichingHot,
                    onClick: async () => {
                      const built = await buildHotspotIdea();
                      if (!built) return;
                      onAddIdeas?.([normalizeIdeaBankItem({
                        platform: activePlatform,
                        title: built.title,
                        brief: built.brief,
                        materials: built.materials,
                        angle: t(XHS_HOTSPOT_ANGLES.find(a => a.id === built.angle)?.labelKey || 'xhsHotAngle_guide'),
                        recipe: built.recipe,
                        funnel: built.funnel,
                        source: 'hotspot',
                        sourceLabel: t('ideaSource_hotspot'),
                      })]);
                      setSelectedHotIds([]);
                      setSubTab('bank');
                    },
                  }, h(Icon, { kind: 'bookmark', size: 13 }), t(enrichingHot ? 'hotspotEnrichingBtn' : 'ideaSaveOneBtn')),
                  h(Button, {
                    primary: true, small: true, className: c('confirm-cta'),
                    disabled: enrichingHot || !!state.pending.start || !!state.pending.create,
                    onClick: async () => {
                      const built = await buildHotspotIdea();
                      if (!built) return;
                      setSelectedHotIds([]);
                      void onWriteIdea?.(normalizeIdeaBankItem({
                        platform: activePlatform,
                        title: built.title,
                        brief: built.brief,
                        materials: built.materials,
                        recipe: built.recipe,
                        funnel: built.funnel,
                        source: 'hotspot',
                      }), activeAccount?.id || '', { skipMarkUsed: true });
                    },
                  }, h(Icon, { kind: enrichingHot ? 'refresh' : 'spark', size: 13 }), t(enrichingHot ? 'hotspotEnrichingBtn' : activePlatform === 'wechat' ? 'hotspotWriteNowBtn' : 'xhsHotspotWriteNowBtn'))))))));
    }

function Library({ session, activePlatform = 'xiaohongshu', state, model, t, onOpen, onCreate, onBlank, onNotify }) {
  const saved=session?.current.library || {};
  const [query,setQuery]=useState(saved.query||'');
  const [filter,setFilter]=useState(saved.filter||'all');
  const [platformFilter,setPlatformFilter]=useState(saved.platformFilter||'all');
  const [accountFilter,setAccountFilter]=useState(saved.accountFilter||'all');
  const [sortBy,setSortBy]=useState(saved.sortBy||'updated');
  const [view,setView] = Organizer.useLocal('view','gallery');
  const listView = view==='list';
  const index = Organizer.useIndex();
  const [editing,edit] = useState(null);
  const [folder,setFolder] = useState(saved.folder||'');
  const [stars,setStars] = useState(!!saved.stars);
  const [extraOpen,showExtra]=useState(false);
  const extraCount=Number(stars)+Number(!!folder)+Number(accountFilter!=='all');
  const clearFilters=()=>{setQuery('');setStars(false);setFolder('');setAccountFilter('all');setPlatformFilter('all');setFilter('all');};
  const pageRef=useRef(null);
  useEffect(()=>{
    if(session)session.current.library={query,filter,platformFilter,accountFilter,sortBy,folder,stars};
  },[session,query,filter,platformFilter,accountFilter,sortBy,folder,stars]);
  useEffect(()=>{
    const scroller=pageRef.current?.parentElement;
    if(!scroller || !session)return;
    scroller.scrollTop=session.current.scroll||0;
    const remember=()=>{session.current.scroll=scroller.scrollTop};
    scroller.addEventListener('scroll',remember);
    return ()=>scroller.removeEventListener('scroll',remember);
  },[session]);
  const folders = [...new Set(state.notes.map(n=>index.items[n.id]?.folder).filter(Boolean))];
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);
  const [batchMode, setBatchMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState([]);
  const [confirmBatchDelete, setConfirmBatchDelete] = useState(false);
  const [batchBusy, setBatchBusy] = useState(false);
  const mdInputRef = useRef(null);
  useEffect(() => {
    setSelectedIds(prev => prev.filter(id => state.notes.some(n => n.id === id)));
  }, [state.notes]);
  useEffect(() => {
    setConfirmDeleteId(null);
    setConfirmBatchDelete(false);
  }, [filter, platformFilter, accountFilter, query]);
  const toggleSelect = id => setSelectedIds(prev => prev.includes(id) ? prev.filter(item => item !== id) : [...prev, id]);
  const accountById = new Map((state.accounts || []).map(a => [a.id, a.name]));
  const handleImportMarkdown = async e => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = parseMarkdownImport(text, file.name.replace(/\.(md|markdown|txt)$/i, ''));
      if (!parsed) { onNotify?.(t('importMarkdownFailed'), 'error'); return; }
      const created = await model.importNoteDraft(parsed);
      if (created) {
        onNotify?.(t('importMarkdownDone', { title: created.title || t('untitled') }));
        onOpen(created.id);
      }
    } catch {
      onNotify?.(t('importMarkdownFailed'), 'error');
    }
  };
  const needle = query.trim().toLowerCase();
  const [hits,setHits]=useState(null);
  useEffect(()=>{
    if(!needle){setHits(null);return;}
    let ignore=false;
    const timer=setTimeout(async()=>{
      try{const ids=await model.searchLibrary(needle);if(!ignore)setHits({needle,ids});}
      catch{if(!ignore)setHits({needle,error:true});}
    },200);
    return ()=>{ignore=true;clearTimeout(timer);};
  },[needle,model,state.notes]);
  const scopedNotes = state.notes.filter(note => {
    const notePlat = note.platform === 'wechat' ? 'wechat' : 'xiaohongshu';
    const platMatch = platformFilter === 'all' ? true : notePlat === platformFilter;
    const acctMatch = accountFilter === 'all' ? true : accountFilter === 'none' ? !note.accountId : note.accountId === accountFilter;
    const meta=index.items[note.id];
    return platMatch && acctMatch && (!stars||meta?.star) && (!folder||meta?.folder===folder);
  });
  const effectiveStatus = note => (note.status === 'published' ? 'published' : (note.status === 'uploaded' || note.wechatDraft?.mediaId) ? 'uploaded' : note.status);
  const rawStats = libraryStats(scopedNotes);
  const stats = {
    total: rawStats.total,
    idea: scopedNotes.filter(n => effectiveStatus(n) === 'idea').length,
    writing: scopedNotes.filter(n => effectiveStatus(n) === 'writing').length,
    ready: scopedNotes.filter(n => effectiveStatus(n) === 'ready').length,
    uploaded: scopedNotes.filter(n => effectiveStatus(n) === 'uploaded').length,
    published: scopedNotes.filter(n => effectiveStatus(n) === 'published').length,
  };
  const notes = scopedNotes
    .filter(note => (filter === 'all' || effectiveStatus(note) === filter) && (!needle || (hits?.needle===needle&&hits.ids?.has(note.id)) || [note.title, note.excerpt, state.drafts?.[note.id]?.note?.body, accountById.get(note.accountId), index.items[note.id]?.folder,...(index.items[note.id]?.tags||[])].some(v => (v || '').toLocaleLowerCase().includes(needle))))
    .sort((a, b) => sortBy === 'title' ? (a.title || '').localeCompare(b.title || '', 'zh-Hans') : sortBy === 'pages' ? (b.pageCount || 0) - (a.pageCount || 0) : String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')));
  const statusItems = ['idea', 'writing', 'ready', 'uploaded', 'published'];
  const handleBatchStatus = async nextStatus => {
    if (!nextStatus || !selectedIds.length || batchBusy) return;
    setBatchBusy(true);
    try {
      const updated = await model.batchSetStatus(selectedIds, nextStatus);
      if (updated > 0) onNotify?.(t('toastBatchUpdated', { count: updated }));
    } finally { setBatchBusy(false); }
  };
  const handleBatchExportMd = async () => {
    if (!selectedIds.length || batchBusy) return;
    setBatchBusy(true);
    try {
      const md = await model.exportNotesMarkdownBundle(selectedIds);
      if (md) {
        const stamp = new Date().toISOString().slice(0, 10);
        downloadTextFile(`creator-studio-collection-${stamp}.md`, md, 'text/markdown;charset=utf-8');
        onNotify?.(t('toastBatchExported', { count: selectedIds.length }));
      }
    } finally { setBatchBusy(false); }
  };
  const handleBatchCompose = async () => {
    if (!selectedIds.length || batchBusy) return;
    setBatchBusy(true);
    try {
      const res = await model.batchComposeNotes(selectedIds);
      if (res.started > 0) onNotify?.(t('toastBatchComposed', { count: res.started }));
      else onNotify?.(t('toastBatchComposeNone'), 'warn');
    } finally { setBatchBusy(false); }
  };
  const handleBatchExportZip = () => {
    if (!selectedIds.length || batchBusy) return;
    const link = document.createElement('a');
    link.href = exportBatchUrl(selectedIds.slice(0, 20));
    link.download = true;
    link.click();
    onNotify?.(t('toastBatchExported', { count: Math.min(20, selectedIds.length) }));
  };
  const handleBatchDelete = async () => {
    if (!selectedIds.length || batchBusy) return;
    setBatchBusy(true);
    try {
      const removed = await model.batchDeleteNotes([...selectedIds]);
      setSelectedIds([]);
      setConfirmBatchDelete(false);
      if (removed > 0) onNotify?.(t('toastBatchDeleted', { count: removed }));
    } finally { setBatchBusy(false); }
  };
  const renderCard = (note, compact = false) => {
    const meta=index.items[note.id]||{};
    const confirming = confirmDeleteId === note.id;
    const busy = !!state.pending['delete-note:' + note.id];
    const isChecked = selectedIds.includes(note.id);
    const acctName = note.accountId ? accountById.get(note.accountId) : '';
    return h('article', {
      key: note.id,
      className: c('note-card') + (compact ? ' ' + c('note-card-compact') : '') + (batchMode && isChecked ? ' ' + c('note-card-selected') : ''),
      onClick: () => batchMode ? toggleSelect(note.id) : onOpen(note.id),
    },
      h('div', { className: c('note-cover') },
        batchMode && h('button', {
          type: 'button',
          className: c('batch-check') + (isChecked ? ' ' + c('batch-check-on') : ''),
          'aria-pressed': isChecked,
          'aria-label': note.title || t('untitled'),
          onClick: e => { e.stopPropagation(); toggleSelect(note.id); },
        }, isChecked && h(Icon, { kind: 'check', size: 12 })),
        (note.thumbnail || note.thumbnailAssetId)
          ? (note.platform === 'wechat'
              ? h('div', { className: c('note-thumb-wechat') },
                  h('img', { src: assetUrl(note.thumbnail || note.thumbnailAssetId), alt: '', loading: 'lazy' }))
              : h('img', { src: assetUrl(note.thumbnail || note.thumbnailAssetId), alt: '', loading: 'lazy' }))
          : h('div', { className: c('note-art') },
              h('svg', { viewBox: '0 0 180 110', className: c('note-art-motif'), preserveAspectRatio: 'xMidYMid slice', 'aria-hidden': true },
                note.platform === 'wechat'
                  ? h(React.Fragment, null,
                      h('path', { d: 'M-10 86 Q 45 58 95 76 T 195 62', fill: 'none', stroke: 'currentColor', strokeWidth: 1.5, opacity: 0.22 }),
                      h('path', { d: 'M-10 98 Q 55 72 110 88 T 195 74', fill: 'none', stroke: 'currentColor', strokeWidth: 1, opacity: 0.14 }),
                      h('circle', { cx: 146, cy: 24, r: 16, fill: 'none', stroke: 'currentColor', strokeWidth: 1.2, strokeDasharray: '3 3', opacity: 0.24 }))
                  : h(React.Fragment, null,
                      h('rect', { x: 112, y: 12, width: 54, height: 34, rx: 6, fill: 'none', stroke: 'currentColor', strokeWidth: 1.3, opacity: 0.2 }),
                      h('rect', { x: 120, y: 54, width: 46, height: 40, rx: 6, fill: 'none', stroke: 'currentColor', strokeWidth: 1.2, strokeDasharray: '3 3', opacity: 0.18 }),
                      h('circle', { cx: 28, cy: 84, r: 18, fill: 'currentColor', opacity: 0.06 }))),
              h('span', { className: c('note-art-num') }, String(note.pageCount || 0).padStart(2, '0')),
              h('strong', null, note.title || t('untitled')),
              h('small', null, t(note.status))),
        h('div', { className: c('note-cover-top') },
          h('span', { className: c('platform-pill') + ' ' + c('platform-pill-' + (note.platform === 'wechat' ? 'wechat' : 'xhs')) }, t(note.platform === 'wechat' ? 'platformWechat' : 'platformXhs')),
          !compact && h('span', { className: c('note-cover-count') }, t('pagesCount', { count: note.pageCount || 0 })))),
      h('div', { className: c('note-card-body') },
        h('div', { className: c('row') + ' ' + c('note-card-meta-row'), onClick: e => e.stopPropagation() },
          h('select', {
            'aria-label': t('statusLabel'),
            title: note.wechatDraft?.pushedAt ? t('wechatUploadedAt', { time: new Date(note.wechatDraft.pushedAt).toLocaleString() }) : t('statusLabel'),
            className: c('status-select-mini') + ' ' + c(['ready', 'uploaded', 'published'].includes(effectiveStatus(note)) ? 'status-completed' : 'status-running'),
            value: effectiveStatus(note),
            onChange: async e => {
              const nextStatus = e.target.value;
              if (await model.setNoteStatus(note.id, nextStatus)) onNotify?.(t('statusChangedToast', { status: t(nextStatus) }));
            },
          }, ...statusItems.map(st => h('option', { key: st, value: st }, t(st)))),
          acctName && h('span', { className: c('card-acct-tag') }, acctName)),
        h('h3', null, note.title || t('untitled')),
        h('div',{className:c('org-controls'),onClick:e=>e.stopPropagation()},
          h('button',{type:'button','aria-label':t('orgStar'),title:t('orgStar'),'aria-pressed':!!meta.star,onClick:()=>index.update(note.id,{star:!meta.star})},h(Icon,{kind:'bookmark',size:15})),
          h('button',{type:'button',title:t('orgFile'),'aria-label':t('orgFile'),onClick:()=>edit(note)},h(Icon,{kind:'calendar',size:14}),
            [note.scheduledAt,meta.folder,...(meta.tags||[]).map(x=>'#'+x)].filter(Boolean).join(' · ') || t('orgFile'))),
        note.metrics && (note.metrics.views > 0 || note.metrics.saves > 0 || note.metrics.likes > 0) && h('div', { className: c('card-metrics-strip') },
          note.metrics.views > 0 && h('span', null, note.metrics.views, ' ', t('metricsViews').split('/')[0].trim()),
          note.metrics.likes > 0 && h('span', null, h(Icon, { kind: 'heart', size: 10 }), note.metrics.likes),
          note.metrics.saves > 0 && h('span', null, h(Icon, { kind: 'bookmark', size: 10 }), note.metrics.saves)),
      note.metrics && h(MetricsFunnelMini, { metrics: note.metrics, t }),
        !compact && note.excerpt?.trim() && h('p', null, note.excerpt),
        h('div', { className: c('card-link'), onClick: e => e.stopPropagation() },
          h('small', null, new Date(note.updatedAt).toLocaleDateString()),
          confirming
            ? h('div', { className: c('actions') },
                h(Button, { small: true, className: c('danger-btn'), disabled: busy, onClick: async () => { await model.deleteNote(note.id, note.revision); setConfirmDeleteId(null); } }, t('deleteNoteConfirm')),
                h(Button, { small: true, subtle: true, onClick: () => setConfirmDeleteId(null) }, t('cancel')))
            : h('div', { className: c('actions') + ' ' + c('note-card-actions') },
                h('button', { type: 'button', className: c('icon-btn'), title: t('duplicateNote'), 'aria-label': t('duplicateNote'), disabled: !!state.pending['duplicate:' + note.id], onClick: async () => { const copy = await model.duplicateNote(note.id); if (copy) onOpen(copy.id); } }, h(Icon, { kind: 'copy', size: 12 })),
                h('button', { type: 'button', className: c('icon-btn'), title: t('deleteNote'), 'aria-label': t('deleteNote'), disabled: busy, onClick: () => setConfirmDeleteId(note.id) }, h(Icon, { kind: 'trash', size: 12 })),
                h('button', { type: 'button', className: c('card-open-btn'), onClick: () => onOpen(note.id) }, t('openNote'), h(Icon, { kind: 'arrow', size: 13 }))))));
  };

  return h('section', { ref:pageRef, className: c('page')+' '+c('org-library') },
    editing && h(Organizer.Filing,{t,index,model,note:editing,close:()=>edit(null)}),
    index.failed && h('p',{role:'alert'},t('orgFailed')),
    h(SectionHead, { title: t('deskLibrary') },
      h('div', { className: c('actions') },
        state.notes.length > 0 && h(Button, { className: batchMode ? c('chip-active') : '', onClick: () => { setBatchMode(v => !v); setSelectedIds([]); setConfirmBatchDelete(false); } }, h(Icon, { kind: 'layers', size: 14 }), t(batchMode ? 'batchModeExit' : 'batchModeBtn')),
        h('input', { ref: mdInputRef, type: 'file', accept: '.md,.markdown,.txt,text/markdown,text/plain', style: { display: 'none' }, onChange: e => void handleImportMarkdown(e) }),
        h(Button, { onClick: () => mdInputRef.current?.click() }, h(Icon, { kind: 'text', size: 15 }), t('importMarkdown')),
        h(Button, { onClick: onBlank }, h(Icon, { kind: 'plus', size: 15 }), t('blankNote')),
        h(Button, { primary: true, onClick: onCreate }, h(Icon, { kind: 'spark', size: 15 }), t('create')))),
    h('div', { className: c('studio-library-tools') },
    h('div', { className: c('lib-kpi-bar') },
      h('div', { className: c('lib-kpi-pills') },
        ...[['all', stats.total], ...statusItems.map(status => [status, stats[status]])].map(([status, count]) => h('button', {
          type: 'button', key: status, 'aria-pressed': filter === status,
          className: c('lib-kpi-pill') + (filter === status ? ' ' + c('lib-kpi-active') : ''),
          onClick: () => setFilter(status),
        }, h('span', null, t(status)), h('strong', null, count)))),
      stats.total > 0 && h('div', { className: c('status-dist-bar') + ' ' + c('dist-tall'), 'aria-hidden': true }, ...statusItems.map(status => stats[status] > 0 && h('span', { key: status, className: c('dist-' + status), style: { flex: stats[status] } })))),
    h('div', { className: c('library-tools') },
      h('div', { className: c('segmented-mini'), role: 'tablist', 'aria-label': t('accountPlatformLabel') },
        ...[
          ['all', 'platformAll'],
          ['xiaohongshu', 'platformXhs'],
          ['wechat', 'platformWechat'],
        ].map(([k, lbl]) => h('button', { type: 'button', key: k, role: 'tab', 'aria-selected': platformFilter === k, 'aria-pressed': platformFilter === k, onClick: () => setPlatformFilter(k) }, t(lbl)))),
      h('input', { type: 'search', maxLength:160,placeholder: t('search'), 'aria-label': t('search'), value: query, onChange: e => setQuery(e.target.value) }),
      h('button',{className:c('qa-filter'),type:'button','aria-expanded':extraOpen,onClick:()=>showExtra(v=>!v)},t('qaFilters'),extraCount?' · '+extraCount:'',h(Icon,{kind:'down',size:13})),
      h('select', { className: c('library-sort'),'aria-label':t('qaSort'), value: sortBy, onChange: e => setSortBy(e.target.value) },
        h('option', { value: 'updated' }, t('sortUpdated')),
        h('option', { value: 'title' }, t('sortTitle')),
        h('option', { value: 'pages' }, t('sortPages'))),
      h('select',{className:c('qa-view'),'aria-label':t('qaView'),value:view,onChange:e=>setView(e.target.value)},
        ...[['gallery','studioGallery'],['wall','orgWall'],['list','studioCompactList']].map(([id,key])=>h('option',{key:id,value:id},t(key)))),
      h('div', { className: c('segmented-mini'), role: 'group', 'aria-label': t('library') },
        h('button', { type: 'button', 'aria-pressed': view==='gallery', onClick: () => setView('gallery') }, t('studioGallery')),
        h('button',{type:'button','aria-pressed':view==='wall',onClick:()=>setView('wall')},t('orgWall')),
        h('button', { type: 'button', 'aria-pressed': listView, onClick: () => setView('list') }, t('studioCompactList')))),
    extraOpen&&h('div',{className:c('qa-more')},
      h('button',{type:'button','aria-pressed':stars,onClick:()=>setStars(!stars)},h(Icon,{kind:'bookmark',size:14}),t('orgFavorites')),
      h('select',{'aria-label':t('orgFolders'),value:folder,onChange:e=>setFolder(e.target.value)},
        h('option',{value:''},t('orgFolders')),...folders.map(f=>h('option',{key:f,value:f},f))),
      state.accounts.length > 0 && h('select', { className: c('library-sort'), 'aria-label': t('accountFilterAll'), value: accountFilter, onChange: e => setAccountFilter(e.target.value) },
        h('option', { value: 'all' }, t('accountFilterAll')),
        ...state.accounts.map(acct => h('option', { key: acct.id, value: acct.id }, acct.name)),
        h('option', { value: 'none' }, t('accountFilterUnassigned'))),

    ),
    (extraCount>0||query||platformFilter!=='all'||filter!=='all')&&h('div',{className:c('qa-applied')},
      needle&&hits?.needle!==needle&&h('span',{role:'status'},t('qaSearching')),
      needle&&hits?.needle===needle&&hits.error&&h('span',{role:'alert'},t('qaPartial')),
      !extraOpen&&stars&&h('span',null,t('orgFavorites')),
      !extraOpen&&folder&&h('span',null,folder),
      !extraOpen&&accountFilter!=='all'&&h('span',null,state.accounts.find(a=>a.id===accountFilter)?.name||t('accountFilterUnassigned')),
      h('button',{type:'button',onClick:clearFilters},t('qaReset'),' ×'))),
    batchMode && h('div', { className: c('batch-bar') },
      h('div', { className: c('actions') },
        h('strong', null, t('batchSelectedCount', { count: selectedIds.length })),
        h(Button, { small: true, subtle: true, onClick: () => setSelectedIds(notes.map(n => n.id)) }, t('batchSelectAll')),
        selectedIds.length > 0 && h(Button, { small: true, subtle: true, onClick: () => { setSelectedIds([]); setConfirmBatchDelete(false); } }, t('batchClearSel'))),
      h('div', { className: c('actions') },
        h('select', {
          className: c('library-sort'),
          disabled: !selectedIds.length || batchBusy,
          value: '',
          onChange: e => { const val = e.target.value; e.target.value = ''; void handleBatchStatus(val); },
        },
          h('option', { value: '' }, t('batchStatusApply')),
          ...statusItems.map(st => h('option', { key: st, value: st }, t(st)))),
        h(Button, { small: true, primary: true, disabled: !selectedIds.length || batchBusy, onClick: () => void handleBatchCompose() }, h(Icon, { kind: 'design', size: 13 }), t('batchComposeBtn')),
        h(Button, { small: true, disabled: !selectedIds.length || batchBusy, onClick: handleBatchExportZip }, h(Icon, { kind: 'download', size: 13 }), t('batchExportZipBtn')),
        h(Button, { small: true, subtle: true, disabled: !selectedIds.length || batchBusy, onClick: () => void handleBatchExportMd() }, h(Icon, { kind: 'text', size: 13 }), t('batchExportMd')),
        confirmBatchDelete
          ? h(React.Fragment, null,
              h(Button, { small: true, className: c('danger-btn'), disabled: batchBusy, onClick: () => void handleBatchDelete() }, t('batchDeleteConfirm', { count: selectedIds.length })),
              h(Button, { small: true, subtle: true, onClick: () => setConfirmBatchDelete(false) }, t('cancel')))
          : h(Button, { small: true, subtle: true, disabled: !selectedIds.length || batchBusy, onClick: () => setConfirmBatchDelete(true) }, h(Icon, { kind: 'trash', size: 13 }), t('batchDeleteBtn')))),
    !notes.length
      ? (state.notes.length > 0
          ? h(Empty, { title: t('libraryNoMatchesTitle'), detail: t('libraryNoMatchesDetail'), icon: 'library' },
              h(Button, { onClick: () => { setQuery(''); setFilter('all'); setPlatformFilter('all'); setAccountFilter('all'); setFolder(''); setStars(false); } }, h(Icon, { kind: 'refresh', size: 14 }), t('inspireClearFiltersBtn')),
              h(Button, { primary: true, onClick: onCreate }, t('create')))
          : h(Empty, { title: t('emptyLibrary'), detail: t('emptyLibraryBody'), icon: 'library', artwork: 'scene-studio-hero' }, h(Button, { primary: true, onClick: onCreate }, t('create'))))
      : h('div', { className: c(listView ? 'studio-list-view' : 'note-grid')+(view==='wall'?' '+c('org-wall'):'') }, ...notes.map(note => renderCard(note, listView))));
}

function AccountEdit({ account, isNew = false, defaultPlatform = 'xiaohongshu', linkedNotes = [], subTab = 'identity', setSubTab, state, model, t, onSaved, onUseAccount, onOpenNote, onRefineAI, hasPendingCandidate = false, aiPanel = null }) {
  const initialPlatform = account?.platform || defaultPlatform || 'xiaohongshu';
  const [draft, setDraft] = useState(() => ({ name: '', field: '', audience: '', voice: '', visualStyle: '', signature: '', pillars: [], ...account, platform: initialPlatform }));
  const [pillarInput, setPillarInput] = useState('');
  const [saved, setSaved] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [wcSecretInput, setWcSecretInput] = useState('');
  const [wcSecretClear, setWcSecretClear] = useState(false);
  const [voiceSamplesInput, setVoiceSamplesInput] = useState('');
  const [voiceDnaError, setVoiceDnaError] = useState('');
  useEffect(() => {
    setDraft({ name: '', field: '', audience: '', voice: '', visualStyle: '', signature: '', wechatAppId: '', wechatHeaderNote: '', wechatFooterNote: '', pillars: [], ...account, platform: account?.platform || defaultPlatform || 'xiaohongshu' });
    setPillarInput('');
    setWcSecretInput('');
    setWcSecretClear(false);
    setVoiceDnaError('');
    setSaved(false);
    setConfirmDelete(false);
  }, [account?.id, account?.revision, isNew, defaultPlatform]);
  const acctPlatform = draft.platform || 'xiaohongshu';
  const isWeChatAccount = acctPlatform === 'wechat';
  const change = (key, value) => { setSaved(false); setDraft(prev => ({ ...prev, [key]: value })); };
  const dirty = isNew
    ? !!(draft.name.trim() || draft.field.trim() || draft.audience.trim() || draft.voice.trim() || draft.visualStyle.trim() || (draft.signature || '').trim() || (draft.wechatAppId || '').trim() || (draft.wechatHeaderNote || '').trim() || (draft.wechatFooterNote || '').trim() || wcSecretInput.trim() || draft.pillars.length || draft.voiceDna?.promptRule)
    : !!(wcSecretInput.trim() || wcSecretClear) || JSON.stringify({ name: draft.name, field: draft.field, audience: draft.audience, voice: draft.voice, visualStyle: draft.visualStyle, signature: draft.signature || '', platform: draft.platform || 'xiaohongshu', wechatAppId: draft.wechatAppId || '', wechatHeaderNote: draft.wechatHeaderNote || '', wechatFooterNote: draft.wechatFooterNote || '', pillars: draft.pillars, voiceDna: draft.voiceDna || null }) !== JSON.stringify({ name: account.name || '', field: account.field || '', audience: account.audience || '', voice: account.voice || '', visualStyle: account.visualStyle || '', signature: account.signature || '', platform: account.platform || 'xiaohongshu', wechatAppId: account.wechatAppId || '', wechatHeaderNote: account.wechatHeaderNote || '', wechatFooterNote: account.wechatFooterNote || '', pillars: account.pillars || [], voiceDna: account.voiceDna || null });
  const splitVoiceSamples = raw => String(raw || '').split(/\n\s*---+\s*\n|\n{3,}/).map(s => s.trim()).filter(s => s.length >= 40).slice(0, 10);
  const importOwnNotesAsSamples = async () => {
    setVoiceDnaError('');
    const candidates = linkedNotes.slice(0, 5);
    const texts = [];
    for (const item of candidates) {
      let full = state.drafts?.[item.id]?.note;
      if (!full?.body) {
        try { full = await model.read(item.id); } catch {}
      }
      if (full?.body && full.body.trim().length >= 40) {
        texts.push(`${full.title || ''}\n${full.body.trim()}`.slice(0, 3500));
      }
    }
    if (!texts.length) {
      setVoiceDnaError(t('voiceDnaNoOwnNotes'));
      return;
    }
    setVoiceSamplesInput(texts.join('\n\n---\n\n'));
  };
  const runExtractVoiceDna = async (mode = 'local') => {
    setVoiceDnaError('');
    const samples = splitVoiceSamples(voiceSamplesInput);
    if (!samples.length) {
      setVoiceDnaError(t('voiceDnaNeedSamples'));
      return;
    }
    if (mode === 'local') {
      const dna = analyzeVoiceSamplesLocal(samples);
      change('voiceDna', dna);
      return;
    }
    const res = await model.extractVoiceDna({ accountId: !isNew ? account.id : undefined, samples, mode: 'ai' });
    if (res?.error) {
      setVoiceDnaError(res.error.message || t('error', { message: res.error.code || 'failed' }));
      return;
    }
    if (res?.voiceDna) change('voiceDna', res.voiceDna);
  };
  const addPillar = () => {
    const val = pillarInput.trim();
    if (!val) return;
    if (!draft.pillars.includes(val)) change('pillars', [...draft.pillars, val]);
    setPillarInput('');
  };
  const activePresets = isWeChatAccount ? WECHAT_ACCOUNT_STARTER_PRESETS : ACCOUNT_STARTER_PRESETS;
  const applyPreset = preset => {
    const style = VISUAL_STYLES.find(s => s.id === preset.styleId);
    const isWc = preset.platform === 'wechat';
    setSaved(false);
    setDraft(prev => ({
      ...prev,
      platform: preset.platform || prev.platform,
      name: isWc ? t('wcAcctPreset_' + preset.id) : t('acctPresetName_' + preset.id),
      field: isWc ? t('wcAcctPresetField_' + preset.id) : t('acctPresetField_' + preset.id),
      audience: isWc ? t('wcAcctPresetAudience_' + preset.id) : t('acctPresetAudience_' + preset.id),
      voice: isWc ? t('wcAcctPresetVoice_' + preset.id) : t('acctPresetVoice_' + preset.id),
      visualStyle: isWc ? t('wcAcctPresetVisual_' + preset.id) : (style ? `${t('style_' + style.id)}（${style.id}）：${t('styleDesc_' + style.id)}` : prev.visualStyle),
      signature: isWc ? t('wcAcctPreset_' + preset.id) : '@' + t('acctPresetName_' + preset.id),
      pillars: [...preset.pillars],
    }));
  };
  const matchedStyle = VISUAL_STYLES.find(s => (draft.visualStyle || '').includes(s.id) || (draft.visualStyle || '').includes(t('style_' + s.id))) || VISUAL_STYLES[0];
  const insights = useMemo(() => (!isNew ? accountContentAnalytics(account, state.notes) : null), [isNew, account, state.notes]);
  const winningMemory = useMemo(() => (!isNew ? buildAccountWinningMemory(account, state.notes) : { count: 0, topNotes: [], summaryPrompt: '' }), [isNew, account, state.notes]);
  const attribution = useMemo(() => (!isNew ? buildAccountAttributionReport(account, state.notes) : null), [isNew, account, state.notes]);
  const voiceExtractBusy = !!state.pending['voice:extract'];
  const save = async () => {
    if (!draft.name.trim() || state.pending.account) return;
    const payload = {
      ...draft,
      platform: draft.platform || 'xiaohongshu',
      wechatAppId: (draft.wechatAppId || '').trim(),
      wechatHeaderNote: (draft.wechatHeaderNote || '').trim(),
      wechatFooterNote: (draft.wechatFooterNote || '').trim(),
      pillars: draft.pillars.map(p => p.trim()).filter(Boolean),
    };
    if (!payload.voiceDna?.promptRule?.trim()) delete payload.voiceDna;
    delete payload.hasWechatSecret;
    if (isNew) { delete payload.id; delete payload.revision; }
    const extras = {};
    if (wcSecretInput.trim()) extras.wechatAppSecret = wcSecretInput.trim();
    if (wcSecretClear) extras.clearWechatSecret = true;
    const value = await model.saveAccount({ ...payload, ...extras });
    if (value?.account) {
      setDraft({ name: '', field: '', audience: '', voice: '', visualStyle: '', signature: '', wechatAppId: '', wechatHeaderNote: '', wechatFooterNote: '', pillars: [], ...value.account });
      setWcSecretInput('');
      setWcSecretClear(false);
      setSaved(true);
      onSaved?.(value.account);
    }
  };

  const previewNote = {
    platform: isWeChatAccount ? 'wechat' : 'xiaohongshu',
    title: draft.name || t('accountNewDraftTitle'),
    design: {
      ...applyVisualStyle(null, matchedStyle.id),
      ...(isWeChatAccount ? { aspectRatio: '2.35:1', wechatTheme: 'obsidian-editorial' } : {}),
      ...(draft.signature?.trim() ? { brandMark: draft.signature.trim() } : draft.name?.trim() ? { brandMark: isWeChatAccount ? draft.name.trim() : '@' + draft.name.trim() } : {}),
    },
    pages: [{
      id: 'brand-preview',
      heading: draft.field || draft.name || t('accountNewDraftTitle'),
      copy: (draft.pillars?.length ? draft.pillars.slice(0, 3) : (isWeChatAccount ? ['深度行业拆解与结构框架', '2.35:1 头条封面统一视觉语言', '高质感刊物级排版与长期专栏'] : ['聚焦真实痛点与可落地步骤', '保持克制清晰的账号表达口吻', '统一视觉风格强化主页辨识度'])).join('\n'),
      template: 'cover',
    }],
  };

  const tabItems = [
    { key: 'identity', icon: 'accounts', label: t('accountTabIdentity') },
    { key: 'voice', icon: 'text', label: t('studioAccountVoice') },
    { key: 'brand', icon: 'design', label: t('accountTabBrand') },
    ...(!isNew ? [{ key: 'works', icon: 'library', label: t('accountTabWorks'), count: linkedNotes.length }] : []),
    { key: 'ai', icon: 'spark', label: t('accountTabAI'), dot: hasPendingCandidate },
  ];
  const activeTab = (isNew && subTab === 'works') ? 'identity' : subTab;

  return h('div', { className: c('account-studio-card') },
    h('header', { className: c('account-masthead') },
      h('div', { className: c('account-masthead-top') },
        h('span', { className: c('persona-avatar-lg'), style: { backgroundColor: matchedStyle.palette[0], color: matchedStyle.palette[2], borderColor: matchedStyle.palette[2] } }, (draft.name || t('accountNewDraftTitle')).slice(0, 1)),
        h('div', { className: c('persona-hero-copy') },
          h('div', { className: c('account-title-line') },
            h('h3', null, draft.name || t('studioNewAccount')),
            h('span', { className: c('platform-pill') + ' ' + c('platform-pill-' + (isWeChatAccount ? 'wechat' : acctPlatform === 'all' ? 'all' : 'xhs')) }, t('platformTag_' + acctPlatform))),
          draft.field && h('p', { className: c('muted') }, draft.field),
          (draft.voice || draft.pillars.length > 0) && h('div', { className: c('account-masthead-pills') },
            draft.voice && h('span', { className: c('account-masthead-pill') }, draft.voice),
            ...draft.pillars.slice(0, 4).map((pillar, idx) => h('span', { key: pillar + ':' + idx, className: c('account-masthead-pill') }, pillar)))),
        !isNew && h('div', { className: c('actions') },
          h(Button, { small: true, subtle: true, onClick: onRefineAI }, h(Icon, { kind: 'spark', size: 13 }), t('refineAccountWithAI')),
          h(Button, { primary: true, small: true, onClick: () => onUseAccount(account.id) }, h(Icon, { kind: 'create', size: 13 }), t('useAccountToCreate'))))),
    h('nav', { className: c('account-subtabs'), role: 'tablist' },
      ...tabItems.map(item => h('button', {
        type: 'button', key: item.key, role: 'tab',
        'aria-selected': activeTab === item.key,
        'aria-pressed': activeTab === item.key,
        onClick: () => setSubTab(item.key),
      },
        h(Icon, { kind: item.icon, size: 14 }),
        h('span', null, item.label),
        item.count !== undefined && h('small', { className: c('tab-meta') }, item.count),
        item.dot && h('i', { className: c('activity-dot') })))),

    activeTab === 'ai'
      ? aiPanel
      : activeTab === 'works'
        ? h('div', { className: c('account-tab-body') },
            insights && h('div', { className: c('account-masthead-metrics') },
              h('span', null, h('b', null, insights.totalPages), t('totalPagesSum')),
              h('span', null, h('b', null, insights.scheduledCount), t('accountInsightsScheduled')),
              insights.trackedCount > 0 && h('span', null, h('b', null, insights.totalSaves), t('accountInsightsSaves'))),
            insights && h('div', { className: c('account-works-summary') },
              h('div', { className: c('welcome-metric') },
                h(ProgressRing, { value: insights.readyRate, max: 100, size: 46, stroke: 4, tone: 'success', label: insights.readyRate + '%' }),
                h('div', null, h('strong', null, t('accountInsightsTitle')), h('small', null, t('accountNotesCount', { count: insights.total })))),
              insights.total > 0 && h('div', { className: c('account-works-dist') },
                h('div', { className: c('status-dist-bar') + ' ' + c('dist-tall'), 'aria-hidden': true },
                  ...['idea', 'writing', 'ready', 'published'].map(st => insights.stats[st] > 0 && h('span', { key: st, className: c('dist-' + st), style: { flex: insights.stats[st] } }))),
                h('div', { className: c('home-status-inline') },
                  ...['idea', 'writing', 'ready', 'published'].map(st => h('span', { key: st }, h('i', { className: c('legend-dot') + ' ' + c('dist-' + st) }), t(st), ' ', h('b', null, insights.stats[st])))))),
            h('section', { className: c('account-section-card') + ' ' + c('winning-memory-box') },
              h('div', { className: c('account-section-head') },
                h('h4', null, h(Icon, { kind: 'orbit', size: 13 }), ' ', t('accountWinningTitle')),
                h('span', { className: c('badge') }, winningMemory.count)),
              winningMemory.count > 0
                ? h('div', { className: c('winning-memory-list') },
                    ...winningMemory.topNotes.map(item => h('button', { type: 'button', key: item.id, className: c('winning-memory-row'), onClick: () => onOpenNote(item.id) },
                      h('div', null,
                        h('strong', null, item.title),
                        item.memo && h('small', null, item.memo)),
                      h('div', { className: c('winning-memory-stats') },
                        item.views > 0 && h('span', null, item.views, ' 阅读'),
                        item.openRate > 0 && h('span', null, item.openRate, '% 打开率'),
                        item.readThroughRate > 0 && h('span', null, item.readThroughRate, '% 完读'),
                        item.shares > 0 && h('span', null, item.shares, ' 转发'),
                        !item.openRate && item.ctr > 0 && h('span', null, item.ctr, '% CTR'),
                        !item.shares && item.saves > 0 && h('span', null, item.saves, ' 收藏')))))
                : h('p', { className: c('muted') }, t('accountWinningEmpty'))),
            attribution && attribution.trackedCount > 0 && h('section', { className: c('account-section-card') + ' ' + c('attribution-card') },
              h('div', { className: c('account-section-head') },
                h('h4', null, h(Icon, { kind: 'spark', size: 13 }), ' ', t('attributionTitle')),
                h('div', { className: c('actions') },
                  h('span', { className: c('badge') + ' ' + c('status-completed') }, t('attributionBreakouts', { count: attribution.breakouts.length })),
                  attribution.rescues.length > 0 && h('span', { className: c('badge') + ' ' + c('status-running') }, t('attributionRescues', { count: attribution.rescues.length })),
                  attribution.bestTitleBand && h('span', { className: c('badge') }, t('attributionTitleBand', { band: attribution.bestTitleBand })))),
              attribution.rules.length > 0 && h('ul', { className: c('attribution-rules') },
                ...attribution.rules.map((r, i) => h('li', { key: i }, r))),
              attribution.rescues.length > 0 && h('div', { className: c('attribution-rescue-list') },
                h('small', { className: c('muted') }, t('attributionRescueQueueLabel')),
                ...attribution.rescues.slice(0, 4).map(({ note: rNote, diag }) => h('button', {
                  type: 'button', key: rNote.id, className: c('winning-memory-row'),
                  onClick: () => onOpenNote(rNote.id),
                },
                  h('div', null,
                    h('strong', null, rNote.title || t('untitled')),
                    h('small', null, diag.diagnosis.slice(0, 90))),
                  h('span', { className: c('badge') + ' ' + c('status-running') }, diag.badge))))),
            !linkedNotes.length
              ? h(Empty, { title: t('accountNotesTitle'), detail: t('accountNotesEmpty'), icon: 'library' },
                  h(Button, { primary: true, small: true, onClick: () => onUseAccount(account.id) }, h(Icon, { kind: 'create', size: 14 }), t('useAccountToCreate')))
              : h('div', { className: c('linked-notes-grid-2') }, ...linkedNotes.map(note => h('button', { type: 'button', key: note.id, className: c('linked-note-row'), onClick: () => onOpenNote(note.id) },
                  h('div', null,
                    h('strong', null, note.title || t('untitled')),
                    h('small', null, t('pagesCount', { count: note.pageCount || 0 }), ' · ', new Date(note.updatedAt).toLocaleDateString())),
                  h('span', { className: c('badge') + ' ' + c(note.status === 'ready' || note.status === 'published' ? 'status-completed' : 'status-running') }, t(note.status)),
                  h(Icon, { kind: 'arrow', size: 13 })))))
        : h(React.Fragment, null,
            h('div', { className: c('account-tab-body') },
              activeTab === 'identity' && h(React.Fragment, null,
                isNew && h('details', { className: c('persona-presets-bar') },
                  h('summary', null, t('accountStarterTitle')),
                  h('div', { className: c('chip-row') },
                    ...activePresets.map(preset => h('button', { type: 'button', key: preset.id, className: c('quick-chip'), onClick: () => applyPreset(preset) }, t((preset.platform === 'wechat' ? 'wcAcctPreset_' : 'acctPreset_') + preset.id))))),
                h('section', { className: c('account-section-card') },
                  h('div', { className: c('account-section-head') }, h('h4', null, t('accountSectionBasic'))),
                  h('div', { className: c('account-form-grid') },
                    h(Field, { label: t('accountName') },
                      h('input', { value: draft.name, maxLength: 300, placeholder: t('newAccountDefaultName'), onChange: e => change('name', e.target.value) })),
                    h(Field, { label: t('field') },
                      h('input', { value: draft.field, maxLength: 2000, placeholder: t(isWeChatAccount ? 'wcAcctPresetField_wc_tech' : 'acctPresetField_efficiency'), onChange: e => change('field', e.target.value) }))),
                  h(Field, { label: t('accountPlatformLabel'), hint: t(isWeChatAccount ? 'accountPlatformWechatNote' : 'accountPlatformXhsNote') },
                    h('div', { className: c('segmented-mini') }, ...['xiaohongshu', 'wechat', 'all'].map(pl => h('button', {
                      type: 'button', key: pl, 'aria-pressed': acctPlatform === pl,
                      onClick: () => change('platform', pl),
                    }, t('platformTag_' + pl))))),
                  h(Field, { label: t('audience') },
                    h('input', { value: draft.audience, maxLength: 4000, placeholder: t('acctPresetAudience_efficiency'), onChange: e => change('audience', e.target.value) })),
                  h(Field, { label: t('voice') },
                    h('input', { value: draft.voice, maxLength: 4000, placeholder: t('voiceTone_1'), onChange: e => change('voice', e.target.value) }),
                    h('div', { className: c('chip-row') }, ...[1, 2, 3, 4].map(n => h('button', { type: 'button', key: n, className: c('quick-chip'), onClick: () => change('voice', t('voiceTone_' + n)) }, t('voiceTone_' + n)))))),
                h('section', { className: c('account-section-card') },
                  h('div', { className: c('account-section-head') },
                    h('h4', null, t('pillars')),
                    h('span', { className: c('badge') }, draft.pillars.length)),
                  h('div', { className: c('pillar-input-row') },
                    h('input', {
                      value: pillarInput, maxLength: 200, placeholder: t('pillarInputHint'),
                      onChange: e => setPillarInput(e.target.value),
                      onKeyDown: e => { if (e.key === 'Enter') { e.preventDefault(); addPillar(); } },
                    }),
                    h(Button, { small: true, disabled: !pillarInput.trim(), onClick: addPillar }, h(Icon, { kind: 'plus', size: 13 }), t('addPillar'))),
                  draft.pillars.length > 0 && h('div', { className: c('topics') },
                    ...draft.pillars.map((pillar, i) => h('button', {
                      type: 'button', key: pillar + ':' + i, className: c('topic-removable'),
                      onClick: () => change('pillars', draft.pillars.filter((_, idx) => idx !== i)),
                    }, pillar, h(Icon, { kind: 'close', size: 11 })))))),
              activeTab === 'voice' && h('section', { className: c('account-section-card') + ' ' + c('voice-dna-card') },
                h('div', { className: c('account-section-head') },
                  h('h4', null, h(Icon, { kind: 'spark', size: 13 }), ' ', t('voiceDnaTitle')),
                  draft.voiceDna?.promptRule
                    ? h('span', { className: c('badge') + ' ' + c('status-completed') }, t('voiceDnaReadyBadge', { avg: draft.voiceDna.avgSentenceLen || 22 }))
                    : h('span', { className: c('badge') }, t('voiceDnaUnsetBadge'))),
                h('p', { className: c('muted') }, t('voiceDnaSub')),
                h(Field, { label: t('voiceDnaSamplesLabel') },
                  h('textarea', {
                    rows: 4, value: voiceSamplesInput,
                    placeholder: t('voiceDnaSamplesPlaceholder'),
                    onChange: e => setVoiceSamplesInput(e.target.value),
                  })),
                h('div', { className: c('actions') },
                  !isNew && linkedNotes.length > 0 && h(Button, { small: true, subtle: true, onClick: () => void importOwnNotesAsSamples() }, h(Icon, { kind: 'library', size: 12 }), t('voiceDnaImportOwnBtn')),
                  h(Button, { small: true, subtle: true, disabled: voiceExtractBusy, onClick: () => void runExtractVoiceDna('local') }, h(Icon, { kind: 'wand', size: 12 }), t('voiceDnaLocalBtn')),
                  h(Button, { small: true, primary: true, disabled: voiceExtractBusy, onClick: () => void runExtractVoiceDna('ai') }, h(Icon, { kind: 'spark', size: 12 }), voiceExtractBusy ? t('voiceDnaExtracting') : t('voiceDnaAiBtn')),
                  draft.voiceDna?.promptRule && h(Button, { small: true, subtle: true, onClick: () => change('voiceDna', undefined) }, h(Icon, { kind: 'trash', size: 12 }), t('voiceDnaClearBtn'))),
                voiceDnaError && h('small', { className: c('metrics-ocr-err') }, voiceDnaError),
                draft.voiceDna?.promptRule && h('div', { className: c('voice-dna-result') },
                  h('p', { className: c('voice-dna-summary') }, draft.voiceDna.summary),
                  h('div', { className: c('voice-dna-stats') },
                    draft.voiceDna.avgSentenceLen > 0 && h('span', null, h('small', null, t('voiceDnaAvgLen')), h('b', null, draft.voiceDna.avgSentenceLen, ' 字')),
                    draft.voiceDna.shortPunchRatio !== undefined && h('span', null, h('small', null, t('voiceDnaShortRatio')), h('b', null, draft.voiceDna.shortPunchRatio, '%')),
                    draft.voiceDna.sampleCount > 0 && h('span', null, h('small', null, t('voiceDnaSampleCount')), h('b', null, draft.voiceDna.sampleCount, ' 篇'))),
                  draft.voiceDna.signaturePhrases?.length > 0 && h('div', { className: c('chip-row') },
                    h('small', { className: c('muted') }, t('voiceDnaPhrasesLabel')),
                    ...draft.voiceDna.signaturePhrases.slice(0, 8).map(p => h('span', { key: p, className: c('badge') }, p))),
                  h(Field, { label: t('voiceDnaPromptRuleLabel') },
                    h('textarea', {
                      rows: 4, maxLength: 2400, value: draft.voiceDna.promptRule || '',
                      onChange: e => change('voiceDna', { ...draft.voiceDna, promptRule: e.target.value }),
                    })))),

              activeTab === 'brand' && h('div', { className: c('account-brand-grid') },
                h('div', { className: c('account-brand-controls') },
                  h('section', { className: c('account-section-card') },
                    h('div', { className: c('account-section-head') },
                      h('h4', null, t('visualStyle')),
                      h('span', { className: c('badge') }, t('style_' + matchedStyle.id))),
                    h('div', { className: c('account-style-cards') },
                      ...VISUAL_STYLES.map(preset => {
                        const active = matchedStyle.id === preset.id;
                        return h('button', {
                          type: 'button', key: preset.id,
                          className: c('account-style-card') + (active ? ' ' + c('account-style-active') : ''),
                          onClick: () => change('visualStyle', `${t('style_' + preset.id)}（${preset.id}）：${t('styleDesc_' + preset.id)}`),
                        },
                          h('span', { className: c('account-style-swatch'), 'aria-hidden': true },
                            h('i', { style: { backgroundColor: preset.palette[0] } }),
                            h('i', { style: { backgroundColor: preset.palette[1] } }),
                            h('i', { style: { backgroundColor: preset.palette[2] } })),
                          h('div', null,
                            h('strong', null, t('style_' + preset.id)),
                            h('small', null, t('styleTag_' + preset.id))));
                      })),
                    h(Field, { label: t('accountStyleNoteLabel') },
                      h('input', { value: draft.visualStyle, maxLength: 4000, onChange: e => change('visualStyle', e.target.value) }))),
                  h('section', { className: c('account-section-card') },
                    h(Field, { label: t('accountSignatureLabel'), hint: t('accountSignatureHint') },
                      h('input', { value: draft.signature || '', maxLength: 120, placeholder: draft.name ? '@' + draft.name : '@效率实验室 · 林舟', onChange: e => change('signature', e.target.value) }))),
                  (isWeChatAccount || acctPlatform === 'all') && h('section', { className: c('account-section-card') + ' ' + c('acct-wechat-card') },
                    h('div', { className: c('account-section-head') },
                      h('h4', null, h(Icon, { kind: 'send', size: 13 }), ' ', t('acctWechatSectionTitle')),
                      h('span', { className: c('badge') + ' ' + c(account?.hasWechatSecret && !wcSecretClear ? 'status-completed' : 'status-running') },
                        t(account?.hasWechatSecret && !wcSecretClear ? 'acctWechatSecretSet' : 'acctWechatSecretUnset'))),
                    h('p', { className: c('muted') }, t('acctWechatSectionHint')),
                    h('div', { className: c('account-form-grid') },
                      h(Field, { label: t('acctWechatAppId'), hint: t('acctWechatAppIdHint') },
                        h('input', { value: draft.wechatAppId || '', maxLength: 64, spellCheck: false, placeholder: 'wx1234567890abcdef', onChange: e => change('wechatAppId', e.target.value) })),
                      h(Field, { label: t('acctWechatSecret') },
                        h('input', {
                          type: 'password', autoComplete: 'new-password', value: wcSecretInput, maxLength: 160, spellCheck: false,
                          placeholder: account?.hasWechatSecret ? '••••••••••••••••' : 'AppSecret',
                          onChange: e => { setSaved(false); setWcSecretInput(e.target.value); if (e.target.value) setWcSecretClear(false); },
                        }))),
                    account?.hasWechatSecret && h('label', { className: c('inline-check') },
                      h('input', { type: 'checkbox', checked: wcSecretClear, onChange: e => { setSaved(false); setWcSecretClear(e.target.checked); if (e.target.checked) setWcSecretInput(''); } }),
                      h('span', null, t('acctWechatSecretClear'))),
                    h(Field, { label: t('acctWechatHeaderNote') },
                      h('textarea', { rows: 2, maxLength: 600, value: draft.wechatHeaderNote || '', placeholder: t('acctWechatHeaderNoteHint'), onChange: e => change('wechatHeaderNote', e.target.value) })),
                    h(Field, { label: t('acctWechatFooterNote') },
                      h('textarea', { rows: 2, maxLength: 800, value: draft.wechatFooterNote || '', placeholder: t('acctWechatFooterNoteHint'), onChange: e => change('wechatFooterNote', e.target.value) })))),
                h('aside', { className: c('account-brand-preview') + (isWeChatAccount ? ' ' + c('account-brand-preview-wechat') : '') },
                  h('span', { className: c('eyebrow') }, t(isWeChatAccount ? 'accountBrandPreviewWechat' : 'accountBrandPreviewTitle')),
                  h(LivePageMockup, { page: previewNote.pages[0], index: 0, total: isWeChatAccount ? 3 : 4, note: previewNote, t, compact: true })))),

            h('footer', { className: c('account-save-bar') },
              h('div', { className: c('actions') },
                !isNew && (confirmDelete
                  ? h(React.Fragment, null,
                      h(Button, { small: true, className: c('danger-btn'), disabled: !!state.pending['delete-account:' + account.id], onClick: async () => { await model.deleteAccount(account.id, account.revision); setConfirmDelete(false); } }, h(Icon, { kind: 'trash', size: 13 }), t('deleteAccountConfirm')),
                      h(Button, { small: true, subtle: true, onClick: () => setConfirmDelete(false) }, t('cancel')))
                  : h(Button, { small: true, subtle: true, disabled: !!state.pending['delete-account:' + account.id], onClick: () => setConfirmDelete(true) }, h(Icon, { kind: 'trash', size: 13 }), t('deleteAccount'))),
                h('span', { className: c('account-save-status') },
                  h('i', { className: c('conn-dot') + ' ' + c(dirty ? 'dot-awaiting-confirm' : 'conn-ok') }),
                  dirty ? t('accountDirtyHint') : saved ? t('saved') : t('editAccount'))),
              h('div', { className: c('actions') },
                dirty && !isNew && h(Button, { small: true, subtle: true, onClick: () => { setDraft({ name: '', field: '', audience: '', voice: '', visualStyle: '', signature: '', wechatAppId: '', wechatHeaderNote: '', wechatFooterNote: '', pillars: [], ...account }); setWcSecretInput(''); setWcSecretClear(false); setSaved(false); } }, t('cancel')),
                h(Button, { primary: true, small: true, disabled: !draft.name.trim() || state.pending.account || (!dirty && !isNew), onClick: () => void save() }, h(Icon, { kind: 'check', size: 14 }), t(saved && !dirty ? 'saved' : 'accountSave'))))));
}

function Accounts({ activePlatform = 'xiaohongshu', state, model, t, onRun, candidate, onTopic, onNewRun, onUseAccount, onOpenNote, onEditRunInComposer = null, onNotify = null }) {
  const [selectedId, setSelectedId] = useState(() => state.accounts[0]?.id || ('new:' + activePlatform));
  const [showDetails, setShowDetails] = useState(false);
  const listRef = useRef(null);
  const backRef = useRef(null);
  const [subTab, setSubTab] = useState('identity');
  const [brief, setBrief] = useState('');
  const [aiTarget, setAiTarget] = useState('new');
  const [aiPlatform, setAiPlatform] = useState(activePlatform === 'wechat' ? 'wechat' : 'xiaohongshu');
  const isNewMode = selectedId === 'new:xiaohongshu' || selectedId === 'new:wechat' || selectedId === 'new';
  const newPlatform = selectedId === 'new:wechat' ? 'wechat' : 'xiaohongshu';
  useEffect(() => {
    if (selectedId && !isNewMode && selectedId !== 'general' && !state.accounts.some(a => a.id === selectedId)) {
      setSelectedId(state.accounts[0]?.id || ('new:' + (activePlatform === 'wechat' ? 'wechat' : 'xiaohongshu')));
    }
  }, [state.accounts]);
  useEffect(() => {
    if (candidate && !candidate.adopted) setSubTab('ai');
  }, [candidate?.id]);
  const selected = state.accounts.find(a => a.id === selectedId);
  const xhsAccounts = state.accounts.filter(a => !a.platform || a.platform === 'xiaohongshu');
  const wechatAccounts = state.accounts.filter(a => a.platform === 'wechat');
  const sharedAccounts = state.accounts.filter(a => a.platform === 'all');
  const selectAccount = id => {
    setSelectedId(id);
    setSubTab('identity');
    setShowDetails(true);
    requestAnimationFrame(() => backRef.current?.focus());
  };
  const notesByAccount = id => state.notes.filter(n => n.accountId === id);
  const hasPendingCandidate = !!(candidate && !candidate.adopted);
  const startAiPositioning = () => {
    if (!brief.trim() || state.pending.start) return;
    const targetId = aiTarget === 'refine' && selected ? selected.id : '';
    const plat = targetId && selected?.platform ? selected.platform : aiPlatform;
    onRun({ stage: 'account', platform: plat === 'wechat' ? 'wechat' : 'xiaohongshu', brief: brief.trim(), ...(targetId ? { accountId: targetId } : {}) });
    setSubTab('ai');
  };
  const activeAiPresets = aiPlatform === 'wechat' ? WECHAT_ACCOUNT_STARTER_PRESETS : ACCOUNT_STARTER_PRESETS;
  const aiPanel = h('div', { className: c('account-ai-panel') },
    h('div', { className: c('account-ai-composer') },
      h('div', { className: c('row') },
        h('div', { className: c('segmented-mini') },
          h('button', { type: 'button', 'aria-pressed': aiTarget === 'new', onClick: () => setAiTarget('new') }, t('accountTargetNew')),
          selected && h('button', { type: 'button', 'aria-pressed': aiTarget === 'refine', onClick: () => setAiTarget('refine') }, t('accountTargetRefine', { name: selected.name }))),
        aiTarget === 'new' && h('div', { className: c('segmented-mini') },
          h('button', { type: 'button', 'aria-pressed': aiPlatform === 'xiaohongshu', onClick: () => setAiPlatform('xiaohongshu') }, t('platformXhs')),
          h('button', { type: 'button', 'aria-pressed': aiPlatform === 'wechat', onClick: () => setAiPlatform('wechat') }, t('platformWechat')))),
      h('div', { className: c('chip-row') },
        ...activeAiPresets.map(preset => {
          const isWc = preset.platform === 'wechat';
          return h('button', {
            type: 'button', key: preset.id, className: c('quick-chip'),
            onClick: () => setBrief(isWc
              ? `我想做一个${t('wcAcctPresetField_' + preset.id)}方向的微信公众号，面向${t('wcAcctPresetAudience_' + preset.id)}，风格偏${t('wcAcctPresetVoice_' + preset.id)}。`
              : `我想做一个${t('acctPresetField_' + preset.id)}方向的小红书账号，面向${t('acctPresetAudience_' + preset.id)}，风格偏${t('acctPresetVoice_' + preset.id)}。`),
          }, t((isWc ? 'wcAcctPreset_' : 'acctPreset_') + preset.id));
        })),
      h(Field, { label: t('accountBrief') },
        h('textarea', {
          rows: 4, maxLength: 50000, value: brief, placeholder: t('accountBriefHint'),
          onChange: e => setBrief(e.target.value),
          onKeyDown: e => {
            if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && brief.trim() && !state.pending.start) {
              e.preventDefault();
              startAiPositioning();
            }
          },
        })),
      h(Button, { primary: true, disabled: !brief.trim() || state.pending.start, onClick: startAiPositioning }, h(Icon, { kind: 'spark', size: 15 }), t('aiAccount'))),
    candidate && h(Candidate, { run: candidate, state, model, t, onTopic, onNewRun, onEditRunInComposer, onNotify }));

  const renderAccountItem = item => {
    const count = notesByAccount(item.id).length;
    return h('button', {
      type: 'button', key: item.id, className: c('management-record'),
      'aria-pressed': selectedId === item.id, onClick: () => selectAccount(item.id),
    },
      h('span', { className: c('avatar') }, (item.name || '?').slice(0, 1)),
      h('span', { className: c('account-persona') },
        h('strong', { title: item.name }, item.name),
        item.field && h('small', null, item.field)),
      h('small', { className: c('management-record-count'), title: t('accountNotesCount', { count }) }, count));
  };

  return h('section', { className: c('page') + ' ' + c('management-page') + ' ' + c('accounts-page') },
    h(SectionHead, { title: t('accountsTitle') },
      h(Button, { primary: true, onClick: () => selectAccount('new:' + activePlatform) }, h(Icon, { kind: 'plus', size: 15 }), t('studioNewAccount'))),
    h('div', { className: c('management-split') + ' ' + c('accounts-layout'), 'data-view': showDetails ? 'detail' : 'list' },
      h('aside', { className: c('management-panel') + ' ' + c('management-rail') + ' ' + c('accounts-rail'), 'aria-label': t('accountsDirectory'), ref: listRef },
        h('header', { className: c('management-rail-heading') }, h('span', null, t('accountsDirectory')), h('small', null, state.accounts.length)),
        hasPendingCandidate && h('button', { type: 'button', className: c('ai-candidate-pill'), onClick: () => {
          if (selectedId === 'general') setSelectedId('new:' + activePlatform);
          setShowDetails(true);
          setSubTab('ai');
          requestAnimationFrame(() => backRef.current?.focus());
        } }, h('span', null, t('accountAiCandidateBanner')), h(Icon, { kind: 'arrow', size: 13 })),
        h('div', { className: c('account-list') },
          ...[
            ['xiaohongshu', 'platformXhs', xhsAccounts],
            ['wechat', 'platformWechat', wechatAccounts],
            ['all', 'platformTag_all', sharedAccounts],
          ].filter(([, , accounts]) => accounts.length > 0).map(([id, label, accounts]) => h('section', { key: id, className: c('management-account-group') },
            h('h3', null, t(label)),
            ...accounts.map(renderAccountItem))),
          h('button', {
            type: 'button', className: c('management-record') + ' ' + c('account-general-btn'),
            'aria-pressed': selectedId === 'general', onClick: () => selectAccount('general'),
          }, h('span', { className: c('avatar') }, h(Icon, { kind: 'spark', size: 15 })),
            h('span', { className: c('account-persona') }, h('strong', null, t('general')))))),

      h('div', { className: c('account-workspace') + ' ' + c('management-detail') },
        h('button', { type: 'button', className: c('management-back'), ref: backRef, onClick: () => {
          setShowDetails(false);
          requestAnimationFrame(() => listRef.current?.querySelector('button[aria-pressed=true]')?.focus());
        } }, h(Icon, { kind: 'back', size: 15 }), t('accountsDirectory')),
        selectedId === 'general'
          ? h('div', { className: c('account-general-card') },
              h(Empty, { title: t('general'), detail: t('generalHelp'), icon: 'spark' },
                h('div', { className: c('actions') },
                  h(Button, { primary: true, onClick: () => onUseAccount('') }, h(Icon, { kind: 'create', size: 14 }), t('useAccountToCreate')))))
          : h(AccountEdit, {
              key: selected ? selected.id : ('new:' + newPlatform),
              account: selected || { name: '', field: '', audience: '', voice: '', visualStyle: '', signature: '', platform: newPlatform, pillars: [] },
              isNew: !selected,
              defaultPlatform: newPlatform,
              linkedNotes: selected ? notesByAccount(selected.id) : [],
              subTab, setSubTab,
              state, model, t,
              onSaved: savedAcc => setSelectedId(savedAcc.id),
              onUseAccount,
              onOpenNote,
              onRefineAI: () => { setAiTarget('refine'); setSubTab('ai'); },
              hasPendingCandidate,
              aiPanel,
            }))));
}

function RunDeleteButton({ run, state, model, t, compact = false }) {
  const [confirming, setConfirming] = useState(false);
  const busy = !!state.pending['delete-run:' + run.id];
  const close = () => setConfirming(false);
  return h(React.Fragment, null,
    h('button', {
      type: 'button', className: c(compact ? 'activity-del' : 'icon-btn'),
      title: t('deleteRun'), 'aria-label': t('deleteRun'), disabled: busy,
      onClick: () => {
        if (protectRunOutput(run)) setConfirming(true);
        else void model.deleteRun(run.id);
      },
    }, h(Icon, { kind: 'trash', size: compact ? 12 : 14 })),
    confirming && h(RootModalPortal, {
      onEscape: close,
      render: () => h('div', {
        className: c('modal-backdrop'), role: 'alertdialog', 'aria-modal': true,
        'aria-label': t('discardRunOutput'), onClick: e => { if (e.target === e.currentTarget) close(); },
      }, h('div', { className: c('modal-card') },
        h('h3', null, t('discardRunOutput')),
        h('p', null, t('discardRunOutputHint')),
        h('div', { className: c('actions') },
          h(Button, { onClick: close }, t('cancel')),
          h(Button, { className: c('danger-btn'), onClick: () => { close(); void model.deleteRun(run.id, { discardOutput: true }); } }, t('deleteRun'))))),
    }));
}

function CoverLayoutPreview({ options, wide, layout, heading, copy }) {
  const ref = useRef(null);
  useEffect(() => {
    if (ref.current) drawCoverLayout(ref.current, wide, layout, heading, copy, options);
  }, [wide, layout, heading, copy, options]);
  return h('canvas', {ref, className:c('cover-layout'), 'aria-label':[heading,copy].join(' · '), role:'img'});
}

function CoverIdeas({ applied, note, model, t, close, finish }) {
  const english = t('platformXhs') !== '小红书';
  const tr = (zh, en) => (english ? en : zh);
  const [direction, setDirection] = useState('');
  const layouts=[tr('远山','Hills'),tr('星轨','Orbit'),tr('潮汐','Tide')];
  const [generated, setGenerated] = useState(false);
  const [ideas, setIdeas] = useState(() => {
    const page = note.pages?.[0];
    const shorten = (value, max) => {
      const text = value.trim().replace(/^#{1,6}\s+/u,'').replace(/(==|\*\*|~~|__|\x60)(.+?)\1/gu,'$2').replace(/\s+/gu,' ');
      if (text.length <= max) return text;
      const part = text.slice(0,max-1).replace(/[\uD800-\uDBFF]$/u,'');
      const stop = Math.max(part.lastIndexOf('。'),part.lastIndexOf('！'),part.lastIndexOf('？'));
      return stop >= max/3 ? part.slice(0,stop+1) : part.replace(/[，,、：: ]+$/u,'')+'…';
    };
    const title = shorten(note.title?.trim() || page?.heading || note.body,120);
    const subtitle = page?.copy || note.digest || note.body.trim().split(/\n/)[0];
    const visuals = [
      tr('暖白纸面，层叠远山和一轮朱红落日，留出文字空间','Warm paper, layered hills, vermilion sun, room for text'),
      tr('深青色背景，金色星轨围绕一颗行星，留出文字空间','Deep teal with gold orbital lines, room for text'),
      tr('浅灰绿背景，细线交织成潮汐曲线，留出文字空间','Pale sage and fine tidal curves, room for text'),
    ];
    return layouts.map((angle, layout) => ({
      angle, layout, title, heading:shorten(page?.heading || title,60),
      copy:shorten(subtitle,36), visual:visuals[layout],
    }));
  });
  const [selected, choose] = useState(0);
  const [busy, setBusy] = useState('');
  const [error, report] = useState('');
  const [edited, mark] = useState(false);
  const [question, ask] = useState('');
  const lock = useRef(false);
  const pick = ideas[selected];
  const wc = note.platform === 'wechat';
  const heading = tr('AI 标题与封面', 'AI titles & covers');
  const [savedLook, setSavedLook] = useState(null);
  const options = pick.options || {};
  const decodePhoto = async file => {
    const bitmap=await createImageBitmap(file);
    try {
      const canvas=document.createElement('canvas');
      const [width,height]=coverDimensions(wc);
      canvas.width=width;
      canvas.height=height;
      const scale=Math.max(width/bitmap.width,height/bitmap.height);
      const w=bitmap.width*scale, h=bitmap.height*scale;
      canvas.getContext('2d').drawImage(bitmap,(width-w)/2,(height-h)/2,w,h);
      return canvas;
    } finally { bitmap.close(); }
  };
  useEffect(()=>{
    const page=note.pages?.[0];
    if (!page?.assetId) return;
    let cancelled=false;
    lock.current=true;
    setBusy('read');
    (async()=>{
      try {
        const saved=await model.readCover(note.id,page.assetId);
        if (!saved.style || cancelled) return;
        const {layout,...settings}=saved.style;
        if (saved.background) {
          const bytes=Uint8Array.from(atob(saved.background),ch=>ch.charCodeAt(0));
          settings.photo=await decodePhoto(new Blob([bytes],{type:'image/png'}));
          settings.reuse=true;
        }
        if (cancelled) return;
        const look={layout,options:settings};
        setSavedLook(look);
        setIdeas(items=>items.map((item,i)=>i===layout
          ? {...item,...look,heading:page.heading,copy:page.copy} : item));
        choose(layout);
      } catch {
        if (!cancelled) report(tr('未能读取原封面样式，可重新排版。','Could not load saved style. You can create a new layout.'));
      } finally {
        if (!cancelled) {lock.current=false;setBusy('');}
      }
    })();
    return ()=>{cancelled=true;};
  },[note.id,note.pages?.[0]?.assetId]);
  const customize = change => modify('options',{...options,...change});
  const loadPhoto = async file => {
    if (!file || lock.current) return;
    lock.current=true;
    setBusy('photo');
    report('');
    try {
      if (!['image/jpeg','image/png','image/webp'].includes(file.type) || file.size>12*1024*1024) throw Error();
      customize({photo:await decodePhoto(file),reuse:false});
    } catch {
      report(tr('请选择 12 MB 以内的 JPG、PNG 或 WebP 图片。','Choose a valid JPG, PNG or WebP up to 12 MB.'));
    } finally {
      lock.current=false;
      setBusy('');
    }
  };
  const renderPng = async () => {
    const canvas=document.createElement('canvas');
    drawCoverLayout(canvas,wc,pick.layout,pick.heading,pick.copy,options);
    const png=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));
    if (!png) throw Error(tr('封面生成失败','Could not render cover'));
    return png;
  };
  const exportPng = async () => {
    if (lock.current) return;
    lock.current=true;
    setBusy('png');
    report('');
    try {
      const png=await renderPng();
      downloadTextFile((pick.title.trim().slice(0,64)||'cover')+'-'+layouts[pick.layout]+'.png',png,'image/png');
    } catch {
      report(tr('导出失败，请重试。','Export failed. Try again.'));
    } finally {lock.current=false;setBusy('');}
  };
  const valid = pick && ['title', 'heading', 'visual'].every((k) => pick[k].trim());
  const modify = (key, value) => {
    setIdeas(ideas.map((item, i) => (i === selected ? { ...item, [key]: value } : item)));
    mark(true);
    ask('');
  };
  const run = async (action) => {
    if (lock.current) return;
    if ((action === 'apply' || (edited && action !== 'save')) && question !== action) {
      ask(action);
      return;
    }
    ask('');
    if (action === 'close') return close();
    lock.current = true;
    setBusy(action);
    report('');
    try {
      if (action === 'apply') {
        const png=await renderPng();
        const {photo,reuse,...settings}=options;
        let background;
        if (photo && !reuse) {
          const blob=await new Promise(resolve=>photo.toBlob(resolve,'image/png'));
          if (!blob) throw Error(tr('背景图保存失败','Could not encode background'));
          background=new Uint8Array(await blob.arrayBuffer());
        }
        const saved=await model.applyCover(note,pick.heading,pick.copy,new Uint8Array(await png.arrayBuffer()),
          {layout:pick.layout,...settings},background,!!photo && reuse);
        if (!saved) throw Error(tr('作品已变化或保存失败，请导出 PNG 后重新打开。','Post changed or save failed. Export PNG and reopen.'));
        applied();
      } else if (action === 'save') {
        const draft = await model.importNoteDraft(coverIdeaDraft(note, pick, ideas), { select: false });
        if (!draft) throw Error(tr('保存失败，方案仍在，可重试。', 'Save failed. Your ideas remain available.'));
        finish(draft);
      } else {
        const result = await model.coverIdeas(note, direction, english);
        setIdeas(result.ideas.map((item,layout)=>({...item,layout})));
        setGenerated(true);
        choose(0);
        mark(false);
      }
    } catch (e) {
      report(e.message || tr('请检查写作模型设置后重试。', 'Check the writing model settings.'));
    } finally {
      lock.current = false;
      setBusy('');
    }
  };
  const btn = (name, click, props = {}) =>
    h('button', { type: 'button', onClick: click, disabled: !!busy, ...props }, name);
  const edit = (name, key, max, rows) =>
    h(
      'label',
      null,
      name + ' · ' + pick[key].length,
      h(rows ? 'textarea' : 'input', {
        value: pick[key],
        maxLength: max,
        rows,
        disabled: !!busy,
        onChange: (e) => modify(key, e.target.value),
      }),
    );
  return h(RootModalPortal, {
    onEscape: () => run('close'),
    render: () =>
      h(
        'div',
        { className: c('modal-backdrop') },
        h(
          'section',
          { className: c('qa-panel'), role: 'dialog', 'aria-modal': true, 'aria-label': heading },
          h(
            'header',
            null,
            h('strong', null, heading),
            h('span', null, wc ? 'WECHAT  2.35 : 1' : 'XHS  3 : 4'),
            btn(h(Icon, { kind: 'close', size: 16 }), () => run('close'), {
              'aria-label': t('close'),
              disabled: busy === 'save',
            }),
          ),
          h(
            'div',
            { className: c('qa-body') },
            h(
              'section',
              { className: c('adapt-editor') },
              h('strong', null, note.title || t('untitled')),
              h(
                'small',
                null,
                tr(
                  '将标题和正文交给写作模型，超过 12000 字时摘取开头、中段与结尾。每次生成可能计费，不自动生图。',
                  'The writing model gets the title and text, sampled at start, middle and end above 12,000 characters. Generation may cost money. No images are generated.',
                ),
              ),
              h(
                'div',
                { className: c('qa-line') },
                h('input', {
                  value: direction,
                  onChange: (e) => setDirection(e.target.value),
                  maxLength: 500,
                  disabled: !!busy,
                  'aria-label': tr('策划偏好', 'Preferences'),
                  placeholder: tr('可选 · 目标读者、语气、画面偏好…', 'Audience, tone or visual preferences…'),
                }),
                btn(
                  busy === 'generate'
                    ? tr('策划中…', 'Working…')
                    : generated
                      ? tr('重新生成', 'Regenerate')
                      : tr('生成三套方案', 'Generate 3 ideas'),
                  () => run('generate'),
                  { className: c('qa-primary') },
                ),
              ),
              error && h('p', { role: 'alert' }, error),
              busy==='read' ? h('small',null,tr('正在读取封面…','Loading cover…')) :
              savedLook ? h('div',{className:c('qa-line')},
                h('small',null,tr('已读取作品封面，可将原样式套用到任意方案。','Saved style available for any idea.')),
                btn(tr('套用原样式','Use saved style'),()=>{
                  setIdeas(items=>items.map((item,i)=>i===selected?{...item,...savedLook}:item));
                  mark(true);
                  ask('');
                })) :
              h('small',null,generated
                ? tr('本地排版只预览标题与副文案，画面描述供后续 AI 生图。','Local layouts show the headline and subtitle only. Visual prompts are for later image generation.')
                : tr('原稿排版 · 选一款即可编辑、导出，无需调用 AI。','Local layouts from your draft. Edit and export without AI.')),
              pick &&
                h(
                  React.Fragment,
                  null,
                  h(
                    'div',
                    { className: c('cover-options') },
                    ...ideas.map((item, i) =>
                      btn(
                        h(
                          React.Fragment,
                          null,
                          h('small', null, '0' + (i + 1) + ' · ' + (generated ? item.angle : layouts[item.layout])),
                          h(CoverLayoutPreview, {wide:wc,layout:item.layout,heading:item.heading,copy:item.copy,options:item.options}),
                          h('strong', null, item.title),
                          generated && h('small', null, item.visual),
                        ),
                        () => choose(i),
                        { key: i, 'aria-pressed': selected === i },
                      ),
                    ),
                  ),
                  h('div',{className:c('qa-line')},
                    h('select',{'aria-label':tr('封面排版','Layout'),value:pick.layout,disabled:!!busy,
                      onChange:e=>modify('layout',Number(e.target.value))},
                      ...layouts.map((label,i)=>h('option',{key:i,value:i},label))),
                    btn(tr('导出 PNG','Export PNG')+' · '+coverDimensions(wc).join(' × '),exportPng,{disabled:!!busy||!pick.heading.trim()})),
                  h('div',{className:c('cover-custom')},
                    h('div',{className:c('qa-line')},
                      ...[
                        ['font',tr('字体','Font'),['','sans','serif','kai'],[tr('模板字体','Default font'),tr('黑体','Sans'),tr('宋体','Serif'),tr('楷体','Kai')]],
                        ['align',tr('对齐','Align'),['left','center','right'],[tr('左对齐','Left'),tr('居中','Center'),tr('右对齐','Right')]]
                      ].map(([key,label,values,labels])=>h('select',{key,'aria-label':label,disabled:!!busy,value:options[key]||values[0],
                        onChange:e=>customize({[key]:e.target.value})},...values.map((v,i)=>h('option',{key:v,value:v},labels[i])))),
                      ...['paper','ink','accent'].map((key,i)=>h('label',{key},[tr('底色','Paper'),tr('文字','Text'),tr('点缀','Accent')][i],
                        h('input',{type:'color',disabled:!!busy,value:options[key]||coverPalettes[pick.layout][i],
                          onChange:e=>customize({[key]:e.target.value})}))),
                      btn(tr('重置样式','Reset style'),()=>modify('options',{}))),
                    h('div',{className:c('qa-line')},
                      h('label',{className:c('cover-upload')},options.photo?tr('更换背景','Change photo'):tr('本地背景图','Local photo'),
                        h('input',{type:'file',disabled:!!busy,accept:'image/jpeg,image/png,image/webp',
                          onChange:e=>{loadPhoto(e.target.files[0]);e.target.value='';}})),
                      options.photo && btn(tr('移除','Remove'),()=>customize({photo:null,reuse:false})),
                      ...[['y',tr('文字高度','Position'),wc?50:33],['tint',tr('蒙版','Tint'),45]].map(([key,label,value])=>
                        (key==='y'||options.photo) && h('label',{key},label,
                          h('input',{type:'range',min:0,max:100,disabled:!!busy,value:options[key]??value,
                            onChange:e=>customize({[key]:Number(e.target.value)})}))))),
                  h('details',{className:c('cover-large')},h('summary',null,tr('放大预览','Enlarge preview')),
                    h(CoverLayoutPreview,{wide:wc,layout:pick.layout,heading:pick.heading,copy:pick.copy,options})),
                  edit(tr('文章标题', 'Post title'), 'title', 120),
                  edit(tr('封面短标题', 'Headline'), 'heading', 60),
                  edit(tr('封面副文案', 'Subtitle'), 'copy', 140),
                  edit(tr('画面描述 · 写入封面提示词', 'Visual direction · Cover prompt'), 'visual', 800, 3),
                ),
            ),
          ),
          h(
            'footer',
            { className: c('adapt-footer') },
            question
              ? h(
                  React.Fragment,
                  null,
                  h('small', null, question==='apply' ? tr('将替换首图和封面文案，保留文章标题与正文。旧版可恢复，其他方案会关闭。','Replace first image and cover text? Previous version saved. Other ideas will close.') : tr('将丢弃未保存的修改，继续吗？', 'Discard edits?')),
                  btn(t('cancel'), () => ask('')),
                  btn(tr('继续', 'Continue'), () => run(question)),
                )
              : h(
                  React.Fragment,
                  null,
                  h(
                    'small',
                    null,
                    tr(
                      '应用后可继续编辑封面。另存新稿仅保存文案与提示词。',
                      'Applied covers stay editable. Drafts save text and prompts only.',
                    ),
                  ),
                  pick &&
                    btn(
                      busy === 'save' ? tr('保存中…', 'Saving…') : tr('采用并另存新稿', 'Save as new draft'),
                      () => run('save'),
                      { disabled: !!busy || !valid },
                    ),
                  btn(busy==='apply'?tr('应用中…','Applying…'):tr('应用到当前作品','Apply to post'),
                      ()=>run('apply'),{className:c('qa-primary'),disabled:!!busy||!pick.heading.trim()},
                    ),
                ),
          ),
        ),
      ),
  });
}

function AdaptPreview({ source, platform, accounts, model, t, close, finish }) {
  const tr = (zh,en) => t('platformXhs') === '小红书' ? zh : en;
  const wechat = platform === 'wechat';
  const title = t(wechat ? 'studioConvertWechat' : 'studioConvertXhs');
  const available = accounts.filter(a => a.platform === 'all' || (a.platform || 'xiaohongshu') === platform);
  const [accountId, setAccount] = useState('');
  const generate = count => {
    const drafts = wechat ? [buildWeChatFromXiaohongshuBrief(source)]
      : splitWeChatToXiaohongshuSeries(source, { count });
    return drafts.map(draft => ({ ...draft, include:true, tags:draft.topics.join('，') }));
  };
  const [rows,setRows] = useState(() => generate(wechat ? 1 : Math.min(6, Math.ceil(source.body.length / 850))));
  const [index,select] = useState(0);
  const [dirty,mark] = useState(false);
  const [confirm,ask] = useState(null);
  const [error,report] = useState('');
  const [busy,wait] = useState(false);
  const locked = useRef(false);
  const row = rows[index];
  const saved = rows.filter(r=>r.saved);
  const pending = rows.filter(r=>r.include && !r.saved);
  const validAccount = !accountId || available.some(a=>a.id===accountId);
  const invalid = pending.some(r=>!r.title.trim() || !r.body.trim() || r.body.length>200000);
  const update = patch => {
    setRows(rows.map(r=>r===row?{...r,...patch}:r));
    mark(true);
    ask(null);
  };
  const change = value => {
    ask(null);
    if(value==='close') return close();
    const drafts=generate(value);
    setRows(drafts); select(0); mark(false);
    report(drafts.length<value ? tr('原稿可拆分的段落较少，已按实际篇数生成。','Fewer sections are available than requested.') : '');
  };
  const request = value => {
    if (locked.current) return;
    if (dirty && rows.some(r=>!r.saved)) ask(value);
    else change(value);
  };
  function adaptedDraft(part,platform,accountId) {
    const title=part.title.trim(), body=part.body.trim();
    const topics=[...new Set(part.tags.split(/[,，、\n]/).map(tag=>tag.trim().replace(/^#+/,'')).filter(Boolean))];
    const pages=wechat?part.pages:splitWeChatToXiaohongshuSeries({title,body},{count:1})[0]?.pages || part.pages;
    const design=wechat?{...defaultWeChatDesign(),...applyVisualStyle(null,resolveVisualStyle(source).id),
      aspectRatio:'2.35:1',wechatFigureRatio:'4:3',wechatTheme:'obsidian-editorial'}:part.design;
    return {title,body,topics,platform,design,status:'writing',idea:part.idea,
      ...(wechat?{digest:part.digest.trim()}:{}),...(accountId?{accountId}:{}),
      pages:pages.map((page,i)=>i?page:{...page,heading:title,copy:(wechat?part.digest:body).slice(0,60)})};
  }
  const save = async () => {
    if (locked.current || invalid || !pending.length || !validAccount) return;
    locked.current=true;wait(true);report('');
    const completed=rows.slice();
    try {
      for(const part of pending){
        const i=rows.indexOf(part);
        const created=await model.importNoteDraft(adaptedDraft(part,platform,accountId),{select:false});
        if(!created) throw Error();
        completed[i]={...part,saved:created};
        setRows(completed.slice());
      }
      const all=completed.filter(r=>r.saved);
      finish(all[0].saved,all.length);
    } catch {
      select(Math.max(0,completed.findIndex(r=>r.include&&!r.saved)));
      report(tr('保存中断。已保存的草稿留在作品库，重试只处理剩余勾选项。','Save interrupted. Saved drafts remain in the library. Retry skips them.'));
    } finally {locked.current=false;wait(false)}
  };
  const field=(label,key,max,lines)=>h('label',null,label,h(lines?'textarea':'input',{
    value:row[key]||'',rows:lines,maxLength:max,disabled:busy||!!row.saved,onChange:e=>update({[key]:e.target.value})
  }));
  const button=(label,onClick,props={})=>h('button',{type:'button',onClick,disabled:busy,...props},label);
  return h(RootModalPortal,{onEscape:()=>request('close'),render:()=>h('div',{className:c('modal-backdrop')},
    h('section',{className:c('qa-panel'),role:'dialog','aria-modal':true,'aria-label':title},
      h('header',null,h('strong',null,title),h('span',null,'QUILLAXIS'),
        button(h(Icon,{kind:'close',size:16}),()=>request('close'),{'aria-label':t('close')})),
      h('div',{className:c('qa-body')},h('section',{className:c('adapt-editor')},
        h('div',{className:c('qa-line')},
          !wechat && h('select',{'aria-label':tr('拆分篇数','Post count'),value:rows.length,disabled:busy||!!saved.length,
            onChange:e=>request(Number(e.target.value))},
            ...[1,2,3,4,5,6].map(n=>h('option',{key:n,value:n},n===1?tr('单篇笔记','Single post'):tr('连载 ','Series · ')+n+tr(' 篇',' posts')))),
          h('select',{value:accountId,disabled:busy,'aria-label':tr('目标账号','Target account'),onChange:e=>setAccount(e.target.value)},
            h('option',{value:''},tr('不绑定账号','No linked account')),
            ...available.map(a=>h('option',{key:a.id,value:a.id},a.name)))),
        h('details',null,h('summary',null,tr('对照原文 · ','Original · '),source.title||t('untitled')),h('p',null,source.body)),
        rows.length>1 && h('div',{className:c('review-tabs')},...rows.map((r,i)=>button((r.saved?'✓ ':r.include?'':'– ')+tr('第 ','Part ')+(i+1)+tr(' 篇',''),()=>select(i),{key:i,'aria-pressed':index===i}))),
        row && h(React.Fragment,null,
          field(tr('标题','Title'),'title',500),
          wechat && field(tr('分享摘要','Digest'),'digest',600,2),
          field(tr('正文','Body')+' · '+row.body.length+tr(' 字',' characters'),'body',200000,7),
          !wechat && row.body.length>1000 && h('small',null,tr('本篇较长，建议精简或增加篇数。正文已保留。','Long post. Consider trimming or splitting. Nothing was cut.')),
          field(tr('话题（逗号分隔）','Topics (comma separated)'),'tags',2000),
          rows.length>1 && h('label',null,h('input',{type:'checkbox',checked:row.include,disabled:busy||!!row.saved,onChange:e=>update({include:e.target.checked})}),row.saved?tr('已保存','Saved'):tr('保存本篇','Include this post'))),
        error && h('p',{role:'alert'},error))),
      h('footer',{className:c('adapt-footer')},confirm!==null?
        h(React.Fragment,null,h('small',null,tr('未保存的编辑将丢失，继续吗？','Discard unsaved edits?')),button(t('cancel'),()=>ask(null)),button(tr('继续','Continue'),()=>change(confirm))):
        h(React.Fragment,null,h('small',null,invalid?tr('请检查标题与正文，正文最多 20 万字。','Check titles and bodies (200,000 characters max).'):tr('本地改编 · 原稿保留，不复制图片或发布记录','Local adaptation · Original kept. Images and publishing history excluded.')),
          button(busy?tr('保存中…','Saving…'):tr('新建草稿','Create drafts')+' ('+pending.length+')',save,{className:c('qa-primary'),disabled:busy||invalid||!pending.length||!validAccount})))) )});
}


function Tasks({ state, model, t, onSelect, selected, entry, onTopic, onNewRun, onFixSuggestion, onFillCopilot, onOpenNote, onOpenCreate = null, onOpenNovel = null, onNotify, onSaveIdeas, onEditRunInComposer = null }) {
  const [platformFilter, setPlatformFilter] = useState('all');
  const [filter, setFilter] = useState(entry?.filter || 'all');
  const [showDetails, setShowDetails] = useState(!!entry?.id);
  const [, setLiveTick] = useState(0);
  const listRef = useRef(null);
  const backRef = useRef(null);
  const noteById = new Map(state.notes.map(item => [item.id, item]));
  const accountById = new Map(state.accounts.map(item => [item.id, item]));
  const liveProseRuns = collectLiveProseTasks(state).map(item => {
    const linked = item.noteId ? noteById.get(item.noteId) : null;
    const totalSteps = Math.max(2, Number(item.totalSteps) || (item.liveSearch ? 4 : 3));
    const stepIndex = Math.min(totalSteps, Math.max(1, Number(item.stepIndex) || 1));
    const startedMs = Number(item.startedAt) || Date.now();
    return {
      id: item.id,
      _liveProse: true,
      stage: 'prose',
      status: 'running',
      platform: item.platform || linked?.platform || 'xiaohongshu',
      noteId: item.noteId || null,
      title: linked?.title || item.title || '',
      instruction: item.instruction || item.instructionPreview || '',
      phase: item.phase || 'generating',
      stepIndex,
      totalSteps,
      progress: Math.min(95, Math.max(12, Math.round((stepIndex / totalSteps) * 90))),
      model: item.model || '',
      provider: item.provider || '',
      liveSearch: !!item.liveSearch,
      startedAt: startedMs,
      updatedAt: Number(item.updatedAt) || startedMs,
      createdAt: new Date(startedMs).toISOString(),
    };
  });
  const liveNovelRuns = collectLiveNovelTasks(state).map(item => {
    const startedMs = Number(item.startedAt) || Date.now();
    const step = item.step || item.phase || 'draft';
    const phase = item.phase || step;
    return {
      id: 'novel:' + item.generationId,
      _liveNovel: true,
      bookId: item.id,
      generationId: item.generationId,
      stage: 'novel',
      platform: 'novel',
      status: 'running',
      title: item.bookTitle || '',
      chapterTitle: item.chapterTitle || '',
      volumeTitle: item.volumeTitle || '',
      step,
      phase,
      provider: item.provider || '',
      model: item.model || '',
      activeRole: item.activeRole || '',
      rawProgress: item.progress || null,
      progress: novelComputeProgress(item.progress),
      startedAt: startedMs,
      updatedAt: Number(item.updatedAt) || startedMs,
      phaseStartedAt: Number(item.phaseStartedAt) || startedMs,
      createdAt: new Date(startedMs).toISOString(),
    };
  });
  const allRuns = [...liveProseRuns, ...liveNovelRuns, ...state.runs];
  const runPlatform = run => {
    if (run._liveNovel || run.platform === 'novel') return 'novel';
    const detail = state.runDetails[run.id];
    const p = run.platform || detail?.platform || detail?.input?.platform
      || noteById.get(run.noteId)?.platform || accountById.get(run.accountId)?.platform;
    return p === 'wechat' ? 'wechat' : 'xiaohongshu';
  };
  const runLabel = run => {
    if (run._liveNovel) {
      return [run.title, run.chapterTitle || run.volumeTitle].filter(Boolean).join(' · ') || t('stageNovel');
    }
    if (run._liveProse) {
      return noteById.get(run.noteId)?.title || run.title || (run.instruction ? run.instruction.slice(0, 32) : '') || t('stageProseChat');
    }
    return noteById.get(run.noteId)?.title || state.runDetails[run.id]?.result?.title
      || run.result?.title || accountById.get(run.accountId)?.name
      || (run.input?.brief || state.runDetails[run.id]?.input?.brief || '').slice(0, 44)
      || t(stageKey[run.stage] || run.stage);
  };
  const [query, setQuery] = useState('');
  const [order, setOrder] = useState('priority');
  const [deletion, setDeletion] = useState(null);
  const [cancelling, setCancelling] = useState('');
  const retryLock = useRef(false);
  const resetFilters = () => {
    setQuery('');
    setPlatformFilter('all');
    setFilter('all');
    setOrder('priority');
    setDeletion(null);
  };
  const retry = async (run, options) => {
    if (retryLock.current) return;
    retryLock.current = true;
    try {
      const next = await onNewRun(run, options);
      if (next?.id) {
        resetFilters();
        setShowDetails(true);
        listRef.current?.scrollTo({ top: 0 });
      }
      return next;
    } finally { retryLock.current = false; }
  };
  const cancelLive = async run => {
    if (cancelling) return;
    setCancelling(run.id);
    try {
      const ok = run._liveProse ? await model.cancelProseTask(run.id, run.noteId)
        : await model.cancelNovelTask(run.bookId, run.generationId);
      if (!ok) { onNotify?.(t('taskCancelFailed')); void model.refresh(false); }
    } finally { setCancelling(''); }
  };
  const renderStatus = run => h('span', { className: c('badge') + ' ' + c('status-' + run.status) }, activeRun(run) && h('i', { className: c('pulse-dot') }), t(run.status));
  const platformRuns = platformFilter === 'all' ? allRuns : allRuns.filter(run => runPlatform(run) === platformFilter);
  const { rows: runs, counts, cleanable: cleanableTargets, failed: failedTargets, pending: hasPendingOutput } =
    taskQueueView(platformRuns, { query, order, filter, details: state.runDetails, fields: run => [
      runLabel(run), t(stageKey[run.stage] || run.stage), accountById.get(run.accountId || noteById.get(run.noteId)?.accountId)?.name,
      run.modelSelection?.model, run.model, run.chapterTitle,
    ] });
  const filters = [
    ['all','tasksFilterAll'], ['active','tasksMetricActive'], ['confirm','taskConfirm'],
    ['unadopted','taskPending'], ['attention','taskAttention'], ['completed','tasksMetricDone'], ['cancelled','cancelled'],
  ];
  const matched = runs.find(run => run.id === selected?.id) || runs[0];
  const activeSelected = matched ? ((matched._liveProse || matched._liveNovel) ? matched : (state.runDetails[matched.id] || matched)) : null;
  const linkedNote = activeSelected?.noteId ? noteById.get(activeSelected.noteId) : null;
  const hasAnyActiveTask = allRuns.some(r => activeRun(r));
  useEffect(() => {
    if (!hasAnyActiveTask) return;
    const timer = setInterval(() => setLiveTick(n => n + 1), 1000);
    return () => clearInterval(timer);
  }, [hasAnyActiveTask]);
  const clearBusy = !!state.pending['clear-runs'];
  const prepareClear = (event, targets) => {
    event.currentTarget.closest('details').open = false;
    setDeletion(targets.map(run => run.id));
  };
  const clearRecords = async () => {
    if (!deletion?.length || clearBusy) return;
    const allowed = new Set(cleanableTargets.map(run => run.id));
    const ids = deletion.filter(id => allowed.has(id));
    setDeletion(null);
    const removed = await model.deleteRuns(ids);
    onNotify?.(t('taskClearDone', { count: removed, skipped: deletion.length - removed }));
  };
  useEffect(() => { setDeletion(null); }, [platformFilter, filter, query, order]);
  useEffect(() => {
    if (showDetails && matched?.id !== selected?.id) setShowDetails(false);
  }, [showDetails, matched?.id, selected?.id]);

  return h('section', { className: c('page') + ' ' + c('management-page') + ' ' + c('management-tasks-page') },
    h(SectionHead, { title: t('tasksTitle') },
      h('div', { className: c('actions') },
        cleanableTargets.length > 0 && h('details', { className: c('management-menu') },
          h('summary', null, h(Icon, { kind: 'more', size: 17 }), h('span', null, t('studioTaskManage'))),
          h('div', { className: c('management-menu-body') },
            failedTargets.length > 0 && h(Button, { small: true, subtle: true, disabled: clearBusy, onClick: e => prepareClear(e, failedTargets) }, t('clearFailedRunsBtn', { count: failedTargets.length })),
            h(Button, { small: true, subtle: true, disabled: clearBusy, onClick: e => prepareClear(e, cleanableTargets) }, t('clearFinishedRuns'), ' (' + cleanableTargets.length + ')'))),
        h(Button, { small: true, onClick: () => void model.refresh(), disabled: state.loading }, h(Icon, { kind: 'refresh', size: 15 }), t('refresh')))),
    h('div', { className: c('queue-tabs'), role: 'group', 'aria-label': t('studioFilterStatus') },
      ...filters.map(([id, key]) => h('button', { key: id, type: 'button', 'aria-pressed': filter === id,
        onClick: () => { setFilter(id); setShowDetails(false); if (listRef.current) listRef.current.scrollTop = 0; } },
        h('span', null, t(key)), h('strong', null, counts[id])))),
    deletion && h('div', { className: c('queue-confirm'), role: 'alert' },
      h('span', null, t('taskClearCheck', { count: deletion.length })),
      h(Button, { small: true, onClick: () => setDeletion(null) }, t('cancel')),
      h(Button, { small: true, primary: true, disabled: clearBusy, onClick: clearRecords }, t('taskClearYes'))),
    h('div', { className: c('management-split'), 'data-view': showDetails && activeSelected ? 'detail' : 'list' },
      h('aside', { className: c('management-panel') + ' ' + c('management-rail'), 'aria-label': t('studioTaskList'), ref: listRef },
        h('div', { className: c('management-task-filters') },
          h('input', { type: 'search', className: c('queue-search'), value: query, placeholder: t('taskSearchHint'),
            'aria-label': t('taskSearchHint'), onChange: e => setQuery(e.target.value) }),
          h('select', { value: platformFilter, 'aria-label': t('accountPlatformLabel'), onChange: e => setPlatformFilter(e.target.value) },
            ...[['all', 'platformAll'], ['xiaohongshu', 'platformXhs'], ['wechat', 'platformWechat'], ['novel', 'platformNovel']].map(([id, label]) => h('option', { value: id, key: id }, t(label)))),
          h('select', { value: order, 'aria-label': t('taskSort'), onChange: e => setOrder(e.target.value) },
            ...[['priority','taskPriority'],['newest','taskNewest'],['oldest','taskOldest']].map(([id,key]) =>
              h('option', { key: id, value: id }, t(key))))),
        runs.length === 0 ? h(Empty, { title: t(allRuns.length ? 'tasksEmptyFiltered' : 'noTasks'), icon: 'tasks' },
          !!allRuns.length && h(Button, { small: true, onClick: resetFilters }, t('taskReset')))
          : h('div', { className: c('management-task-list') }, ...runs.map(run => {
              const live = activeRun(run);
              const progress = Math.min(100, Math.max(0, Number(run.progress) || 0));
              const stage = t(stageKey[run.stage] || run.stage);
              const title = runLabel(run);
              const rp = runPlatform(run);
              const meta = [t(rp === 'wechat' ? 'platformWechat' : rp === 'novel' ? 'platformNovel' : 'platformXhs'), title !== stage ? stage : '',
                run.createdAt ? new Date(run.createdAt).toLocaleString(undefined, {month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'}) : ''].filter(Boolean).join(' · ');
              const health = classifyTaskHealth(run);
              const stepText = describeTaskStep(run, health, t);
              return h('button', {
                type: 'button', key: run.id, className: c('management-record') + ' ' + c('management-task-row'),
                'aria-pressed': activeSelected?.id === run.id,
                onClick: () => { onSelect(run.id); setShowDetails(true); requestAnimationFrame(() => backRef.current?.focus()); },
              },
                h('span', { className: c('management-task-summary') },
                  h('span', { className: c('management-task-title-row') },
                    h(TrafficLight, { light: health.light, variant: 'dot', title: t('trafficReason_' + health.reason.replace(/-/g, '_')) }),
                    h('strong', { title }, title)),
                  h('small', null, meta)),
                run.status==='completed'&&hasPendingOutput(run)?h('span',{className:c('qa-pending')},t('qaPending')):renderStatus(run),
                (live || run.status === 'awaiting-confirm') && h('div', { className: c('management-task-live-meta') },
                  h('span', null, stepText),
                  h('span', null, formatDurationCompact(health.elapsedMs), health.light !== 'green' && health.idleMs >= 15000 ? ` · ${t('taskProgressIdle')} ${formatDurationCompact(health.idleMs)}` : '')),
                live && (run.progress !== null && run.progress !== undefined
                  ? h('progress', { value: progress, max: 100, 'aria-label': t('progress', { count: progress }) })
                  : h('div', { className: c('task-indeterminate-bar') + ' ' + c('task-indeterminate-' + health.light), 'aria-hidden': true })));
            }))),
      h('div', { className: c('management-panel') + ' ' + c('management-detail') + ' ' + c('management-task-detail') },
        h('button', { type: 'button', className: c('management-back'), ref: backRef, onClick: () => {
          setShowDetails(false);
          requestAnimationFrame(() => listRef.current?.querySelector('.' + c('management-task-row') + '[aria-pressed=true]')?.focus());
        } }, h(Icon, { kind: 'back', size: 15 }), t('studioTaskList')),
        activeSelected
          ? h(React.Fragment, null,
              h('header', { className: c('management-task-heading') },
                h('div', null,
                  h('div', { className: c('management-task-meta') },
                    h('small', null, t(stageKey[activeSelected.stage] || activeSelected.stage)),
                    renderStatus(activeSelected)),
                  h('h3', null, runLabel(activeSelected)),
                  activeSelected.createdAt && h('small', null, new Date(activeSelected.createdAt).toLocaleString())),
                h('div', { className: c('actions') },
                  linkedNote && onOpenNote && h(Button, { small: true, onClick: () => onOpenNote(linkedNote.id) }, h(Icon, { kind: 'arrow', size: 13 }), t('tasksOpenLinkedNote')),
                  activeSelected._liveProse && !linkedNote && onOpenCreate && h(Button, { small: true, onClick: onOpenCreate }, h(Icon, { kind: 'arrow', size: 13 }), t('tasksGoToCreate')),
                  activeSelected._liveNovel && onOpenNovel && h(Button, { small: true, onClick: onOpenNovel }, h(Icon, { kind: 'arrow', size: 13 }), t('tasksGoToNovel')),
                  (activeSelected._liveProse || activeSelected._liveNovel) && h(Button, {
                    small: true, subtle: true, disabled: !!cancelling, onClick: () => void cancelLive(activeSelected),
                  }, t(cancelling === activeSelected.id ? 'taskCancelling' : 'cancelRun')),
                  activeSelected.status === 'awaiting-confirm' && h(Button, { small: true, subtle: true, disabled: !!state.pending['cancel:' + activeSelected.id], onClick: () => void model.cancelRun(activeSelected.id) }, t('cancelRun')),
                  !activeSelected._liveProse && !activeSelected._liveNovel && !activeRun(activeSelected) && activeSelected.status !== 'awaiting-confirm'
                    && h(RunDeleteButton, { key: activeSelected.id, run: activeSelected, state, model, t }))),
              activeSelected._liveNovel
                ? (() => {
                    const elapsedMs = activeSelected.startedAt ? Math.max(0, Date.now() - activeSelected.startedAt) : 0;
                    const pct = activeSelected.progress;
                    const modelMeta = formatProviderModelDisplay(activeSelected.provider, activeSelected.model, state?.settings, state?.connectionCatalog);
                    const novelHealth = classifyTaskHealth(activeSelected);
                    return h('div', { className: c('live-prose-card') },
                      h(TaskHealthBanner, { task: activeSelected, health: novelHealth, t, settings: state?.settings, catalog: state?.connectionCatalog }),
                      h('div', { className: c('row') },
                        h('strong', null, t('tasksNovelRunning')),
                        h('span', { className: c('muted') }, pct === null ? novelFormatElapsed(elapsedMs)
                          : `${t('novelIndexProgress', activeSelected.rawProgress)} · ${novelFormatElapsed(elapsedMs)}`)),
                      pct !== null && h('div', { className: c('progress-track') },
                        h('span', { className: c('progress-bar'), style: { width: pct + '%' } })),
                      h('div', { className: c('live-prose-step') + ' ' + c('live-prose-step-active') },
                        h(Icon, { kind: 'spark', size: 13 }), t('novelPhase_' + activeSelected.phase)),
                      modelMeta && h('small', { className: c('muted') }, `${t('tasksModelRoute')}: ${modelMeta}`));
                  })()
                : activeSelected._liveProse
                ? (() => {
                    const stepKeys = activeSelected.liveSearch
                      ? ['tasksProseStepContext', 'tasksProseStepSearch', 'tasksProseStepGenerate', 'tasksProseStepApply']
                      : ['tasksProseStepContext', 'tasksProseStepGenerate', 'tasksProseStepApply'];
                    const curIdx = Math.min(stepKeys.length, Math.max(1, Number(activeSelected.stepIndex) || 1));
                    const elapsedSec = activeSelected.startedAt ? Math.max(0, Math.floor((Date.now() - activeSelected.startedAt) / 1000)) : 0;
                    const modelMeta = formatProviderModelDisplay(activeSelected.provider, activeSelected.model, state?.settings, state?.connectionCatalog);
                    const proseHealth = classifyTaskHealth(activeSelected);
                    return h('div', { className: c('live-prose-card') },
                      h(TaskHealthBanner, { task: activeSelected, health: proseHealth, t, settings: state?.settings, catalog: state?.connectionCatalog }),
                      h('div', { className: c('row') },
                        h('strong', null, t('dualLiveCardTitle')),
                        h('span', { className: c('muted') }, [t('dualLiveStepRatio', { current: curIdx, total: stepKeys.length }), `${elapsedSec}s`].join(' · '))),
                      h('div', { className: c('progress-track') },
                        h('span', { className: c('progress-bar'), style: { width: activeSelected.progress + '%' } })),
                      h('div', { className: c('live-prose-steps') }, ...stepKeys.map((sk, idx) => {
                        const done = idx + 1 < curIdx;
                        const current = idx + 1 === curIdx;
                        return h('div', {
                          key: sk,
                          className: c('live-prose-step') + (done ? ' ' + c('live-prose-step-done') : current ? ' ' + c('live-prose-step-active') : ''),
                        },
                          h(Icon, { kind: done ? 'check' : current ? 'spark' : 'clock', size: 13 }),
                          h('span', null, t(sk)));
                      })),
                      modelMeta && h('small', { className: c('muted') }, `${t('tasksModelRoute')}: ${modelMeta}`),
                      activeSelected.instruction && h('div', { className: c('live-prose-inst') },
                        h('small', null, t('tasksProseInstruction')),
                        h('p', null, activeSelected.instruction)));
                  })()
                : h(Candidate, {
                    key: activeSelected.id, taskTitle: runLabel(activeSelected), run: activeSelected, state, model, t,
                    onTopic, onNewRun: retry, onFixSuggestion, onFillCopilot, onSaveIdeas, onEditRunInComposer, onNotify,
                  }))
          : h(Empty, { title: t('studioTaskDetailEmpty'), icon: 'tasks' }))));
}

function ChoiceField({ label, value, choices, onChange, t, issue, hint }) {
  const custom = !choices.includes(value);
  const [manual, setManual] = useState(custom);
  useEffect(() => { if (!choices.includes(value)) setManual(true); }, [value]);
  return h(Field, { label, hint: issue ? t(issue) : hint },
    h('select', { value: manual ? '__manual' : value, 'aria-invalid': !!issue, onChange: e => { const next = e.target.value; setManual(next === '__manual'); if (next !== '__manual') onChange(next); } }, ...choices.map(item => h('option', { key: item, value: item }, item || t('providerDefault'))), h('option', { value: '__manual' }, t('customValue'))),
    manual && h('input', { value, maxLength: 100, 'aria-label': label + ' · ' + t('customValue'), 'aria-invalid': !!issue, onChange: e => onChange(e.target.value) }));
}


function ReadinessRingSvg({ passed = 0, total = 1, t }) {
  const safeTotal = Math.max(1, Number(total) || 1);
  const pct = Math.max(0, Math.min(100, Math.round((Number(passed) || 0) * 100 / safeTotal)));
  const r = 14, circ = 2 * Math.PI * r;
  const offset = circ * (1 - pct / 100);
  return h('span', { className: c('vis-ring-wrap'), title: t('visReadinessRingTitle', { pct }) },
    h('svg', { width: 34, height: 34, viewBox: '0 0 36 36', className: c('vis-ring-svg'), 'aria-hidden': true },
      h('circle', { cx: 18, cy: 18, r, className: c('vis-ring-bg') }),
      h('circle', {
        cx: 18, cy: 18, r,
        className: c('vis-ring-fg') + (pct >= 100 ? ' ' + c('vis-ring-done') : ''),
        style: { strokeDasharray: circ.toFixed(1), strokeDashoffset: offset.toFixed(1) },
      })),
    h('b', { className: c('vis-ring-txt') }, pct + '%'));
}

function SeoPyramidSvg({ broad = 0, niche = 0, series = 0, t }) {
  const b = Number(broad) || 0, n = Number(niche) || 0, s = Number(series) || 0;
  return h('div', { className: c('vis-seo-pyramid') },
    h('svg', { width: 112, height: 54, viewBox: '0 0 112 54', className: c('vis-pyramid-svg'), 'aria-hidden': true },
      h('polygon', { points: '56,3 74,18 38,18', className: c('vis-pyr-tier') + (b > 0 ? ' ' + c('vis-pyr-on') : ' ' + c('vis-pyr-empty')) }),
      h('polygon', { points: '35,21 77,21 91,35 21,35', className: c('vis-pyr-tier') + (n > 0 ? ' ' + c('vis-pyr-on') : ' ' + c('vis-pyr-empty')) }),
      h('polygon', { points: '18,38 94,38 108,52 4,52', className: c('vis-pyr-tier') + (s > 0 ? ' ' + c('vis-pyr-on') : ' ' + c('vis-pyr-empty')) })),
    h('div', { className: c('vis-pyramid-legend') },
      h('span', { className: c('vis-pyr-chip') + (b > 0 ? ' ' + c('vis-pyr-chip-on') : '') }, t('visSeoPyramidBroad', { count: b })),
      h('span', { className: c('vis-pyr-chip') + (n > 0 ? ' ' + c('vis-pyr-chip-on') : '') }, t('visSeoPyramidNiche', { count: n })),
      h('span', { className: c('vis-pyr-chip') + (s > 0 ? ' ' + c('vis-pyr-chip-on') : '') }, t('visSeoPyramidSeries', { count: s }))));
}

function MetricsFunnelMini({ metrics, t }) {
  if (!metrics) return null;
  const views = Math.max(0, Number(metrics.views) || 0);
  const likes = Math.max(0, Number(metrics.likes) || 0);
  const saves = Math.max(0, Number(metrics.saves) || 0);
  if (!views && !likes && !saves) return null;
  const maxVal = Math.max(1, views, likes, saves);
  const wV = views ? Math.max(18, Math.round((views / maxVal) * 100)) : 0;
  const wL = likes ? Math.max(14, Math.round((likes / maxVal) * 100)) : 0;
  const wS = saves ? Math.max(14, Math.round((saves / maxVal) * 100)) : 0;
  const ratio = likes > 0 ? Math.round((saves / likes) * 100) : 0;
  return h('div', { className: c('vis-funnel-mini') },
    h('div', { className: c('vis-funnel-bars') },
      wV > 0 && h('span', { className: c('vis-funnel-row'), title: `${t('visFunnelViews')} ${views}` },
        h('i', { className: c('vis-funnel-bar') + ' ' + c('vis-funnel-v'), style: { width: wV + '%' } }),
        h('small', null, views)),
      wL > 0 && h('span', { className: c('vis-funnel-row'), title: `${t('visFunnelLikes')} ${likes}` },
        h('i', { className: c('vis-funnel-bar') + ' ' + c('vis-funnel-l'), style: { width: wL + '%' } }),
        h('small', null, likes)),
      wS > 0 && h('span', { className: c('vis-funnel-row'), title: `${t('visFunnelSaves')} ${saves}` },
        h('i', { className: c('vis-funnel-bar') + ' ' + c('vis-funnel-s'), style: { width: wS + '%' } }),
        h('small', null, saves))),
    likes > 0 && saves > 0 && h('span', { className: c('vis-funnel-ratio') }, t('visFunnelSaveRatio', { pct: ratio })));
}

function LibraryVisualStrip({ allNotes = [], t }) {
  if (!allNotes.length) return null;
  const now = Date.now();
  const dayCounts = Array.from({ length: 14 }, () => 0);
  let xhsCount = 0, wcCount = 0;
  for (const n of allNotes) {
    if (n.platform === 'wechat') wcCount++;
    else xhsCount++;
    const ts = Date.parse(n.updatedAt || n.createdAt || '');
    if (Number.isFinite(ts)) {
      const diffDays = Math.floor((now - ts) / 86400000);
      if (diffDays >= 0 && diffDays < 14) dayCounts[13 - diffDays]++;
    }
  }
  const maxDay = Math.max(1, ...dayCounts);
  const totalP = Math.max(1, xhsCount + wcCount);
  const r = 11, circ = 2 * Math.PI * r;
  const xhsArc = circ * (xhsCount / totalP);
  return h('div', { className: c('vis-lib-strip') },
    h('div', { className: c('vis-lib-heat') },
      h('small', { className: c('vis-lib-label') }, t('visLibHeatmapTitle')),
      h('div', { className: c('vis-heat-grid'), 'aria-hidden': true },
        ...dayCounts.map((cnt, idx) => {
          const lvl = cnt === 0 ? 0 : cnt >= maxDay ? 3 : cnt * 2 >= maxDay ? 2 : 1;
          const d = new Date(now - (13 - idx) * 86400000);
          const dateLabel = `${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
          return h('i', { key: idx, className: c('vis-heat-cell') + ' ' + c('vis-heat-l' + lvl), title: `${dateLabel}: ${cnt}` });
        }))),
    h('div', { className: c('vis-lib-donut-box') },
      h('svg', { width: 28, height: 28, viewBox: '0 0 28 28', className: c('vis-donut-svg'), 'aria-hidden': true },
        h('circle', { cx: 14, cy: 14, r, className: c('vis-donut-wc') }),
        h('circle', { cx: 14, cy: 14, r, className: c('vis-donut-xhs'), style: { strokeDasharray: `${xhsArc.toFixed(1)} ${circ.toFixed(1)}` } })),
      h('small', { className: c('vis-lib-label') }, `${t('visLibPlatformMix')} ${xhsCount}/${wcCount}`)));
}

function InspirationRadarCockpit({ metrics, hotspotTotal = 0, hotspotRelevant = 0, bankFunnel = 'all', subTab = 'bank', busy = false, t, onSelectAxis, onFillGap }) {
  const geom = useMemo(() => inspirationRadarGeometry(metrics, { total: hotspotTotal, relevantCount: hotspotRelevant }, 188), [metrics, hotspotTotal, hotspotRelevant]);
  const queued = metrics?.queuedCount || 0;
  const scheduled = metrics?.scheduledCount || 0;
  const used = metrics?.usedCount || 0;
  const pipeTotal = Math.max(1, queued + scheduled + used);
  const qPct = Math.round((queued / pipeTotal) * 100);
  const sPct = Math.round((scheduled / pipeTotal) * 100);
  const uPct = Math.max(0, 100 - qPct - sPct);
  const weakest = geom.weakestFunnel || 'traffic';
  const weakCount = metrics?.funnelBalance?.[weakest] || 0;
  const funnelList = geom.axes.slice(0, 4);

  if (!queued&&!scheduled&&!used) return subTab==='bank'?h('div',{className:c('qa-first-idea')},
    h(Icon,{kind:'inspire',size:18}),h('span',null,t('qaStartIdea')),h(Button,{small:true,onClick:()=>onSelectAxis('hotspots')},t('qaBrowse'))):null;
  return h('section', { className: c('inspire-cockpit'), 'aria-label': t('inspireRadarTitle') },
    h('div', { className: c('inspire-radar-card') },
      h('div', { className: c('iradar-head') },
        h('strong', null, t('inspireRadarTitle')),
        h('span', { className: c('badge') }, `${geom.balancePct}%`)),
      h('svg', { viewBox: `-28 -4 ${geom.size + 56} ${geom.size + 8}`, className: c('iradar-svg'), role: 'group', 'aria-label': t('inspireRadarTitle') },
        ...geom.rings.map((pts, idx) => h('polygon', { key: 'r' + idx, points: pts, className: c('iradar-grid') })),
        ...geom.axes.map(ax => h('line', { key: 's-' + ax.id, x1: geom.cx, y1: geom.cy, x2: ax.ax, y2: ax.ay, className: c('iradar-spoke') })),
        h('polygon', { points: geom.idealPolygon, className: c('iradar-ideal') }),
        h('polygon', { points: geom.polygon, className: c('iradar-poly') }),
        ...geom.axes.map(ax => {
          const isActive = ax.id === 'hotspots' ? subTab === 'hotspots' : bankFunnel === ax.id;
          const isWeak = ax.id === weakest && ax.count < 2;
          return h('g', { key: 'a-' + ax.id },
            h('circle', {
              cx: ax.x, cy: ax.y, r: isActive ? 5 : 3.8,
              className: c('iradar-dot') + (isWeak ? ' ' + c('iradar-dot-weak') : '') + (isActive ? ' ' + c('iradar-dot-active') : ''),
            }),
            h('circle', {
              cx: ax.x, cy: ax.y, r: 18,
              className: c('iradar-hit'),
              role: 'button',
              tabIndex: 0,
              'aria-pressed': isActive,
              'aria-label': `${t('inspireRadarAxis_' + ax.id)} (${ax.count})`,
              onClick: () => onSelectAxis?.(ax.id),
              onKeyDown: e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onSelectAxis?.(ax.id); } },
            }),
            h('text', {
              x: ax.lx, y: ax.ly,
              textAnchor: Math.abs(ax.lx - geom.cx) < 12 ? 'middle' : ax.lx > geom.cx ? 'start' : 'end',
              dominantBaseline: 'central',
              className: c('iradar-label'),
            }, `${t('inspireRadarAxis_' + ax.id)} ${ax.count}`));
        })),
      h('small', { className: c('iradar-foot') }, t('inspireRadarClickTip'))),

    h('div', { className: c('inspire-cockpit-right') },
      h('div', { className: c('inspire-atlas-banner') },
        h('img', { src: stylePreviewUrl('scene-inspire-atlas'), alt: '', className: c('inspire-atlas-img') }),
        h('div', { className: c('inspire-atlas-glass') },
          h('div', { className: c('inspire-stat-pill') },
            h('small', null, t('inspireRadarRunway')),
            h('strong', null, t('inspireRunwayWeeks', { weeks: metrics?.runwayWeeks || 0 }))),
          h('div', { className: c('inspire-stat-pill') },
            h('small', null, t('inspireRadarBalance')),
            h('strong', null, `${geom.balancePct}%`)),
          h('div', { className: c('inspire-stat-pill') },
            h('small', null, t('inspireRadarHotCount')),
            h('strong', null, `${hotspotTotal}${hotspotRelevant > 0 ? ` · ${hotspotRelevant}` : ''}`)))),

      h('div', { className: c('inspire-funnel-grid') },
        ...funnelList.map(ax => {
          const active = bankFunnel === ax.id;
          return h('button', {
            type: 'button',
            key: ax.id,
            className: c('inspire-funnel-tile') + (active ? ' ' + c('inspire-funnel-tile-active') : ''),
            onClick: () => onSelectAxis?.(ax.id),
          },
            h('div', { className: c('inspire-funnel-tile-top') },
              h('span', null, t('inspireRadarAxis_' + ax.id)),
              h('strong', null, ax.count)),
            h('div', { className: c('inspire-funnel-bar'), 'aria-hidden': true },
              h('i', { className: c('inspire-funnel-fill'), style: { width: Math.max(8, ax.pct) + '%' } })));
        })),

      h('div', { className: c('inspire-pipeline-box') },
        h('div', { className: c('inspire-pipeline-bar'), 'aria-hidden': true },
          qPct > 0 && h('i', { className: c('inspire-pipe-q'), style: { width: qPct + '%' } }),
          sPct > 0 && h('i', { className: c('inspire-pipe-s'), style: { width: sPct + '%' } }),
          uPct > 0 && h('i', { className: c('inspire-pipe-u'), style: { width: uPct + '%' } })),
        h('div', { className: c('inspire-pipe-legend') },
          h('span', null, `${t('ideaStatus_queued')} ${queued}`),
          h('span', null, `${t('ideaStatus_scheduled')} ${scheduled}`),
          h('span', null, `${t('ideaStatus_used')} ${used}`)))),

    h('div', { className: c('inspire-gap-cta') },
      h('span', null, t('inspireRadarShortfallHint', { funnel: t('funnel_' + weakest), count: weakCount })),
      h(Button, {
        small: true, primary: true, disabled: busy,
        onClick: () => onFillGap?.(weakest),
      }, h(Icon, { kind: 'sparkles', size: 13 }), t('inspireRadarFillGapBtn'))));
}

function LatencyPill({ entry, t, compact = false }) {
  if (!entry || !entry.status) return null;
  if (entry.status === 'testing') {
    return h('span', { className: c('latency-pill') + ' ' + c('latency-testing') },
      h('i', { className: c('latency-dot') }),
      !compact && h('span', { className: c('latency-bar-track') }, h('i', { className: c('latency-bar-fill') + ' ' + c('latency-bar-pulse') })),
      h('span', null, t('modelLatencyTesting')));
  }
  if (entry.status === 'reload') {
    return h('span', {
      className: c('latency-pill') + ' ' + c('latency-slow'),
      title: entry.error || t('modelLatencyReload'),
    },
      h('i', { className: c('latency-dot') }),
      h('span', null, t('modelLatencyReload')));
  }
  if (entry.status === 'offline') {
    return h('span', {
      className: c('latency-pill') + ' ' + c('latency-offline'),
      title: entry.error ? t('modelLatencyCheckedFail', { reason: entry.error }) : t('modelLatencyOffline'),
    },
      h('i', { className: c('latency-dot') }),
      h('span', null, t('modelLatencyOffline')));
  }
  const ms = Number(entry.latencyMs) || 0;
  const msText = formatLatencyMs(ms);
  const speedCls = ms < 1500 ? 'latency-fast' : 'latency-slow';
  const speedLabel = ms < 700 ? t('modelLatencySpeedFast') : ms < 1800 ? t('modelLatencySpeedGood') : t('modelLatencySpeedSlow');
  const barPct = ms <= 0 ? 50 : Math.max(16, Math.min(96, Math.round(100 - (ms / 38))));
  return h('span', {
    className: c('latency-pill') + ' ' + c(speedCls),
    title: t('modelLatencyCheckedOk', { latency: msText || '—' }),
  },
    h('i', { className: c('latency-dot') }),
    !compact && h('span', { className: c('latency-bar-track'), 'aria-hidden': true },
      h('i', { className: c('latency-bar-fill'), style: { width: barPct + '%' } })),
    h('span', null, compact ? (msText || speedLabel) : `${speedLabel} · ${msText || '—'}`));
}

function ConnectionDiagnostic({ target, state, model, dirty, t }) {
  const check = state.connectionChecks[target], pending = state.pending['check:' + target];
  const current = connectionCheckCurrent(check, state.settings, dirty);
  const titleKey = target === 'text' ? 'registryCheck' : target === 'review' ? 'reviewRegistryCheck' : target === 'wechat' ? 'wechatCheckTitle' : 'directoryCheck';
  const showDetailMessage = check && (['wechat-ip-whitelist', 'wechat-api-error', 'wechat-network-error'].includes(check.code) || !Object.hasOwn(dictionaries.en, 'connectionCode_' + check.code));
  return h('div', { className: c('connection-diagnostic'), 'aria-live': 'polite' },
    h('div', { className: c('diagnostic-title') },
      h('div', { className: c('diagnostic-label') },
        h('strong', null, t(titleKey)),
        dirty && h('small', { className: c('muted') }, t('saveBeforeCheck'))),
      h(Button, { small: true, disabled: dirty || state.pending.settings || pending, onClick: () => void model.checkConnection(target) }, h(Icon, { kind: 'refresh', size: 13 }), t(pending ? 'checkingConnection' : 'checkSaved'))),
    current && h('div', { className: c('check-result') + ' ' + c('check-' + check.status), role: check.status === 'error' ? 'alert' : 'status' },
      h('div', { className: c('row') },
        h('strong', null, t('connection_' + check.status)),
        h('small', null, Number.isFinite(check.latencyMs) && t('checkLatency', { count: check.latencyMs }))),
      h('p', null, showDetailMessage ? (check.code === 'check-unavailable' ? t('checkUnavailable') : check.message) : t('connectionCode_' + check.code)),
      h('details', null,
        h('summary', null, t('connectionEvidence'), ' · v', check.settingsRevision),
        h('code', null, check.code),
        check.httpStatus && h('small', null, 'HTTP ' + check.httpStatus),
        check.models?.length > 0 && h('p', null, check.models.map(item => item.id).join(' · ')))));
}

function SettingsModal({ open, initialSection = 'text', onClose, state, model, t, onNotify }) {
  const backupInputRef = useRef(null);
  const [backupBusy, setBackupBusy] = useState(false);
  const [pendingBackup, setPendingBackup] = useState(null);
  const [backupReport, setBackupReport] = useState('');
  useEffect(() => { if (!open) { setPendingBackup(null); setBackupReport(''); } }, [open]);
  const [section, setSection] = useState(initialSection || 'text');
  const [modelQuery, setModelQuery] = useState('');
  const [providerFilter, setProviderFilter] = useState('');

  useEffect(() => {
    if (open) {
      setSection(initialSection || 'text');
      setModelQuery('');
      void model.loadConnectionsCatalog();
    }
  }, [open, initialSection]);


  const Lb = (zh, en) => t('platformXhs') === '小红书' ? zh : en;
  const choices = {
    manuscripts: Lb('独立书稿','Manuscripts'), plans: Lb('规划草稿','Planning drafts'),
    filing: Lb('收藏、文件夹与标签','Stars, folders & tags'), memories: Lb('写作记忆','Writing memory'),
  };
  const [scope, setScope] = useState({manuscripts:true,plans:true,filing:true,memories:true});
  const [history, setHistory] = useState([]);
  const [removeId, setRemoveId] = useState(null);
  useEffect(() => {
    if (!open || section !== 'general') return;
    let active = true;
    setRemoveId(null);
    localSnapshots().then(rows => { if (active) setHistory(rows); }, () => { if (active) setHistory(null); });
    return () => { active = false; };
  }, [open, section]);
  const extraSummary = counts => Object.entries(choices).map(([key,label]) =>
    label+' '+(counts?.[key]?.length ?? counts?.[key] ?? 0)).join(' · ');
  const snapshotError = Lb('本机快照不可用，请检查可用空间或导出文件。','Snapshot unavailable. Check storage or export a file.');
  const handleExportBackup = async (withImages=false, snapshot=false) => {
    setBackupBusy(true);
    setBackupReport('');
    try {
      const data = await model.exportWorkspaceData(withImages,scope);
      if (snapshot) {
        const summary = [data.notes.length, data.novels.length, data.extras.manuscripts.length, data.extras.plans.length];
        setHistory(await localSnapshots('save',{summary,data}));
        setBackupReport(Lb('已保存本机快照','Local snapshot saved')+' · '+extraSummary(data.extras));
        return;
      }
      const stamp = new Date().toISOString().slice(0, 10);
      if (withImages) {
        const zip = await packWorkspace(data, async id => {
          const response = await fetch(assetUrl(id));
          if (!response.ok) throw new Error('Missing image');
          return new Uint8Array(await response.arrayBuffer());
        });
        downloadTextFile('quillaxis-'+stamp+'.zip',zip,'application/zip');
      } else downloadTextFile(`creator-studio-backup-${stamp}.json`, JSON.stringify(data, null, 2), 'application/json;charset=utf-8');
      const report=t('backupExported', { notes: data.notes.length, accounts: data.accounts.length, books:data.novels.length });
      setBackupReport(report+' · '+extraSummary(data.extras));
      onNotify?.(report);
    } catch { setBackupReport(snapshot?snapshotError:t('qaExportFailed')); } finally { setBackupBusy(false); }
  };
  const deleteSnapshot = async id => {
    setBackupBusy(true);
    try { setHistory(await localSnapshots('remove',id)); setBackupReport(''); }
    catch { setBackupReport(snapshotError); }
    finally { setRemoveId(null); setBackupBusy(false); }
  };
  const handleImportBackup = async (file, id) => {
    if (!file && !id) return;
    setRemoveId(null);
    setBackupBusy(true);
    try {
      const parsed = id ? parseWorkspaceBackup(await localSnapshots('read',id)) : /\.zip$/i.test(file.name)
        ? await unpackWorkspace(new Uint8Array(await file.arrayBuffer()),parseWorkspaceBackup)
        : parseWorkspaceBackup(await file.text());
      if (!parsed.ok) throw new Error('Invalid backup');
      await model.validateBackup(parsed.backup);
      setPendingBackup(parsed.backup);
      setBackupReport('');
    } catch { setBackupReport(t('backupInvalid')); }
    finally { setBackupBusy(false); }
  };
  const restoreBackup = async () => {
    if (!pendingBackup || backupBusy) return;
    setBackupBusy(true);
    try {
      const counts = await model.importWorkspaceData(pendingBackup);
      const report = t('backupImported',counts)+' · '+t('qaReport',{reused:counts.reused,failed:counts.failures.length});
      const kept = counts.kept ? Lb('保留本机记录 ','Kept local records ')+counts.kept : '';
      setBackupReport([report,pendingBackup.extras && extraSummary(counts),kept,...counts.failures].filter(Boolean).join('\n'));
      setPendingBackup(null);
    } catch { setBackupReport(t('backupInvalid')); }
    finally { setBackupBusy(false); }
  };

  const settings = state.settings || { revision: 1, text: { provider: '', model: '' }, image: { baseUrl: '', model: '', size: '1024x1536', quality: 'auto' }, wechat: {} };
  const initialDraft = () => ({ ...settingsDraft(settings), wechat: wechatSettingsDraft(settings) });
  const [draft, setDraft] = useState(initialDraft);
  const baseline = useRef(initialDraft());
  const [revision, setRevision] = useState(settings.revision || 1);
  const [password, setPassword] = useState(resetSettingsPassword), [saved, setSaved] = useState(false);
  const [wechatSecret, setWechatSecret] = useState(resetWechatSecret);
  const [wcGuideOpen, setWcGuideOpen] = useState(false);
  const { image, text, review = { provider: '', model: '', reasoningEffort: 'auto' } } = draft;
  const wechat = draft.wechat || wechatSettingsDraft(settings);
  const dirty = JSON.stringify(draft) !== JSON.stringify(baseline.current) || !!password.apiKey || password.clearKey || !!wechatSecret.appSecret || wechatSecret.clearSecret;
  const wechatDirty = JSON.stringify(draft.wechat) !== JSON.stringify(baseline.current.wechat) || !!wechatSecret.appSecret || wechatSecret.clearSecret;
  const remoteChanged = revision !== (settings.revision || 1);
  const sameEndpoint = normalizedImageEndpoint(image.baseUrl) === normalizedImageEndpoint(settings.image?.baseUrl || '');
  const imageReady = sameEndpoint && !!settings.image?.hasKey && !password.clearKey && !!image.model?.trim();
  const sameWechatAppId = String(wechat.appId || '').trim() === String(settings.wechat?.appId || '').trim() && !!String(wechat.appId || '').trim();
  const wechatReady = sameWechatAppId && !!settings.wechat?.hasSecret && !wechatSecret.clearSecret;
  const issues = validateConnectionSettings(draft, {
    hasNewKey: !!password.apiKey.trim(),
    clearKey: password.clearKey,
    hasNewWechatSecret: !!wechatSecret.appSecret.trim(),
    clearWechatSecret: wechatSecret.clearSecret,
  });
  if (validateNewSettingsPassword(password.apiKey)) issues.apiKey = 'invalidApiKey';
  if (validateNewWechatSecret(wechatSecret.appSecret)) issues.wechatSecret = 'invalidApiKey';

  const catalog = state.connectionCatalog;
  const fallbackSubProviders = (state.settings?.agentProviders || state.settings?.providers || [])
    .filter(p => p.enabled && Array.isArray(p.models) && p.models.length > 0)
    .map(p => ({
      id: 'sub:' + p.id,
      name: `${p.name} · ${p.kind === 'custom-api' ? 'API' : t('subscriptionBadge')}`,
      subscription: true,
      kind: p.kind,
      models: p.models.map(m => ({ id: m, name: m })),
    }));
  const catalogWithSubs = {
    ...(catalog || { providers: [] }),
    providers: [
      ...(catalog?.providers || []),
      ...fallbackSubProviders.filter(sp => !(catalog?.providers || []).some(cp => cp.id === sp.id)),
    ],
  };
  const mergedProviders = mergeTextProviders(catalogWithSubs);
  const endpointPresetId = matchImageEndpointPreset(image.baseUrl);
  const endpointPreset = IMAGE_ENDPOINT_PRESETS.find(item => item.id === endpointPresetId) || IMAGE_ENDPOINT_PRESETS.at(-1);
  const discoveredImageModels = connectionCheckCurrent(state.connectionChecks.image, settings, dirty) ? (state.connectionChecks.image.models || []).map(item => item.id) : [];
  const quickImageModels = [...new Set([...discoveredImageModels, ...(endpointPreset.models || [])])];

  useEffect(() => {
    if (!dirty && state.settings) {
      baseline.current = initialDraft();
      setDraft(baseline.current);
      setRevision(state.settings.revision || 1);
    }
  }, [state.settings]);
  useEffect(() => {
    const guard = event => { if (dirty) { event.preventDefault(); event.returnValue = ''; } };
    window.addEventListener('beforeunload', guard); return () => window.removeEventListener('beforeunload', guard);
  }, [dirty]);

  if (!open) return null;

  const change = (target, patch) => {
    setSaved(false);
    model.invalidateConnectionChecks();
    setDraft(old => ({ ...old, [target]: { ...(old[target] || {}), ...patch } }));
    if (target === 'image' && patch.baseUrl !== undefined) {
      setPassword(old => {
        const next = passwordForEndpoint(old, image.baseUrl, patch.baseUrl);
        if (old.apiKey && !next.apiKey) onNotify?.(t('toastEndpointClearedKey'), 'warn');
        return next;
      });
    }
    if (target === 'wechat' && patch.appId !== undefined) setWechatSecret(old => wechatSecretForAppId(old, wechat.appId, patch.appId));
  };
  const changePassword = patch => { setSaved(false); model.invalidateConnectionChecks(); setPassword(old => ({ ...old, ...patch })); };
  const changeWechatSecret = patch => { setSaved(false); model.invalidateConnectionChecks('wechat'); setWechatSecret(old => ({ ...old, ...patch })); };
  const reset = () => {
    const next = initialDraft();
    baseline.current = next; setDraft(next); setRevision(settings.revision || 1);
    setPassword(resetSettingsPassword()); setWechatSecret(resetWechatSecret()); setSaved(false);
    model.invalidateConnectionChecks(); model.clearSettingsError();
  };
  const applyCombo = combo => {
    setSaved(false);
    model.invalidateConnectionChecks();
    setDraft(old => ({
      ...old,
      text: { ...combo.text },
      image: combo.image ? { ...old.image, ...combo.image } : old.image,
    }));
    if (combo.image?.baseUrl) setPassword(old => passwordForEndpoint(old, image.baseUrl, combo.image.baseUrl));
  };
  const save = async () => {
    setSaved(false);
    const wechatPayload = {
      appId: String(wechat.appId || '').trim(),
      apiBaseUrl: String(wechat.apiBaseUrl || '').trim(),
      defaultAuthor: String(wechat.defaultAuthor || '').trim(),
      contentSourceUrl: String(wechat.contentSourceUrl || '').trim(),
      needOpenComment: wechat.needOpenComment !== false,
      onlyFansCanComment: wechat.onlyFansCanComment === true,
      ...(wechatSecret.appSecret.trim() ? { appSecret: wechatSecret.appSecret.trim() } : {}),
      ...(wechatSecret.clearSecret ? { clearSecret: true } : {}),
    };
    const result = await model.saveSettings({
      text: Object.fromEntries(Object.entries(text).map(([key, value]) => [key, value.trim()])),
      review: Object.fromEntries(Object.entries(review).map(([key, value]) => [key, String(value ?? '').trim()])),
      image: { ...Object.fromEntries(Object.entries(image).map(([key, value]) => [key, value.trim()])), ...(password.apiKey.trim() ? { apiKey: password.apiKey.trim() } : {}), ...(password.clearKey ? { clearKey: true } : {}) },
      ...(wechatDirty || !!settings.wechat ? { wechat: wechatPayload } : {}),
      settingsRevision: revision,
    });
    if (result) {
      const next = { ...settingsDraft(result.settings), wechat: wechatSettingsDraft(result.settings) };
      baseline.current = next; setDraft(next); setRevision(result.settings.revision || 1);
      setPassword(resetSettingsPassword()); setWechatSecret(resetWechatSecret()); setSaved(true);
      onNotify?.(t('settingsSaved'));
    }
  };
  const field = (key, target, label, placeholder) => {
    const fieldName = key === 'textProvider' || key === 'reviewProvider'
      ? 'provider'
      : key === 'textModel' || key === 'reviewModel' || key === 'imageModel'
        ? 'model'
        : key;
    return h(Field, { label: t(label), hint: issues[key] && t(issues[key]) }, h('input', { value: (draft[target] || {})[fieldName] || '', maxLength: key === 'baseUrl' ? 2000 : 300, placeholder: placeholder && t(placeholder), 'aria-invalid': !!issues[key], onChange: e => change(target, { [fieldName]: e.target.value }) }));
  };

  const isDefaultModel = !text.provider?.trim() && !text.model?.trim();
  const defaultModelDisplay = catalog?.defaultSelection ? `${catalog.defaultSelection.provider} / ${catalog.defaultSelection.model}` : t('defaultModel');
  const effortValue = REASONING_EFFORT_OPTIONS.includes(text.reasoningEffort) ? text.reasoningEffort : 'auto';
  const effortSuffix = effortValue !== 'auto' ? ` · ${t('effortShort_' + effortValue)}` : '';
  const subProvidersGroup = mergedProviders.filter(p => p.subscription);
  const hostProvidersGroup = mergedProviders.filter(p => !p.subscription);
  const registeredHostProviders = hostProvidersGroup.filter(p => p.registered);
  const presetHostProviders = hostProvidersGroup.filter(p => !p.registered);
  const selectedProviderObj = mergedProviders.find(p => p.id === text.provider) || null;
  const activeModelDisplay = (isDefaultModel ? defaultModelDisplay : `${selectedProviderObj?.name || text.provider} · ${text.model || '…'}`) + effortSuffix;
  const selectedProviderModels = selectedProviderObj
    ? [...new Set([...(selectedProviderObj.models || []), ...(text.model?.trim() ? [text.model.trim()] : [])])]
    : (text.model?.trim() ? [text.model.trim()] : []);

  const reviewFollowsWriting = !review.provider?.trim() && !review.model?.trim();
  const reviewEffortValue = REASONING_EFFORT_OPTIONS.includes(review.reasoningEffort) ? review.reasoningEffort : 'auto';
  const reviewProviderObj = mergedProviders.find(p => p.id === review.provider) || null;
  const reviewProviderModels = reviewProviderObj
    ? [...new Set([...(reviewProviderObj.models || []), ...(review.model?.trim() ? [review.model.trim()] : [])])]
    : (review.model?.trim() ? [review.model.trim()] : []);
  const effectiveWriteProvider = isDefaultModel ? (catalog?.defaultSelection?.provider || '') : text.provider.trim();
  const effectiveWriteModel = isDefaultModel ? (catalog?.defaultSelection?.model || '') : text.model.trim();
  const isIndependentReview = !reviewFollowsWriting && (review.provider.trim() !== effectiveWriteProvider || review.model.trim() !== effectiveWriteModel);

  const navItems = [
    { id: 'text', label: 'settingsTabModel', icon: 'spark', ready: true },
    { id: 'providers', label: 'settingsTabProviders', icon: 'orbit', ready: (state.settings?.agentProviders || state.settings?.providers || []).some(p => p.enabled) || null },
    { id: 'image', label: 'settingsTabImage', icon: 'images', ready: imageReady },
    { id: 'wechat', label: 'settingsTabWechat', icon: 'send', ready: wechatReady },
    { id: 'general', label: 'settingsTabGeneral', icon: 'layers', ready: null },
  ];

  return h(RootModalPortal, {
    open: true,
    onEscape: () => { if (!state.pending.settings) onClose(); },
    render: () => h('div', {
      className: c('modal-backdrop') + ' ' + c('settings-modal-backdrop'),
      role: 'dialog', 'aria-modal': true, 'aria-label': t('settingsTitle'),
      onClick: e => { if (e.target === e.currentTarget && !state.pending.settings) onClose(); },
    },
      h('div', { className: c('settings-modal') + (section === 'providers' ? ' ' + c('settings-modal-wide') : '') },
        h('header', { className: c('settings-modal-head') },
          h('div', { className: c('settings-modal-title') },
            h('span', { className: c('settings-modal-icon') }, h(Icon, { kind: 'settings', size: 16 })),
            h('h2', null, t('settingsTitle')),
            (() => {
              const writeHeaderLatency = state.modelLatencies?.[modelLatencyKey(effectiveWriteProvider, effectiveWriteModel)]
                || (isDefaultModel ? state.modelLatencies?.[modelLatencyKey('', '')] : null);
              const reviewHeaderLatency = isIndependentReview
                ? state.modelLatencies?.[modelLatencyKey(review.provider.trim(), review.model.trim())]
                : null;
              return h(React.Fragment, null,
                h('span', { className: c('settings-active-chip') },
                  !writeHeaderLatency && h('i', { className: c('conn-dot') + ' ' + c('conn-ok') }),
                  h('span', null, activeModelDisplay),
                  h(LatencyPill, { entry: writeHeaderLatency, t, compact: true })),
                isIndependentReview && h('span', { className: c('settings-active-chip') },
                  !reviewHeaderLatency && h('i', { className: c('conn-dot') + ' ' + c('conn-ok') }),
                  h('span', null, t('reviewActiveChip', { model: review.model.trim() })),
                  h(LatencyPill, { entry: reviewHeaderLatency, t, compact: true })));
            })()),
          h(Button, { small: true, subtle: true, disabled: !!state.pending.settings, 'aria-label': t('close'), onClick: onClose }, h(Icon, { kind: 'close', size: 15 }))),

        !state.settings
          ? h('div', { className: c('settings-modal-empty') },
              h(Empty, { title: t('settingsLoading'), detail: state.error?.message || '', icon: 'settings' },
                h(Button, { disabled: state.loading, onClick: () => void model.refresh() }, t('refresh'))))
          : h('div', { className: c('settings-modal-body') },
              h('nav', { className: c('settings-modal-nav'), 'aria-label': t('settingsTitle') },
                ...navItems.map(item => h('button', {
                  type: 'button', key: item.id, 'aria-pressed': section === item.id,
                  className: c('settings-nav-item') + (section === item.id ? ' ' + c('settings-nav-active') : ''),
                  onClick: () => setSection(item.id),
                },
                  h(Icon, { kind: item.icon, size: 15 }),
                  h('span', null, t(item.label)),
                  item.ready !== null && h('i', { className: c('conn-dot') + ' ' + c(item.ready ? 'conn-ok' : 'conn-idle') })))),

              h('div', { className: c('settings-modal-pane') },
                (remoteChanged || state.settingsError?.code === 'settings-conflict') && h('div', { className: c('notice'), role: 'alert' },
                  h('p', null, t('settingsConflict')),
                  h(Button, { small: true, disabled: state.loading, onClick: () => void model.refresh() }, t('refreshSaved'))),
                state.settingsError && state.settingsError.code !== 'settings-conflict' && h('p', { className: c(state.settingsError.code === 'host-reload-required' ? 'notice' : 'error'), role: 'alert' }, t(state.settingsError.code === 'settings-validation' ? 'settingsValidation' : state.settingsError.code === 'host-reload-required' ? 'settingsHostReloadNeeded' : 'settingsSaveFailed')),

                h('fieldset', { className: c('connection-fields'), disabled: !!state.pending.settings },
                  section === 'text' && h('div', { className: c('settings-pane-stack') },
                    h('div', { className: c('settings-pane-head') },
                      h('div', null,
                        h('h3', null, t('textSettings')),
                        h('small', { className: c('muted') }, t('dshManaged'))),
                      h('div', { className: c('actions') },
                        h(Button, { small: true, subtle: true, onClick: () => setSection('providers') }, h(Icon, { kind: 'orbit', size: 13 }), t('providersManageSubBtn')),
                        h(Button, { small: true, subtle: true, disabled: state.pending.catalog, onClick: () => void model.loadConnectionsCatalog() }, h(Icon, { kind: 'refresh', size: 13 }), t('refreshCatalog')))),

                    h('div', { className: c('model-select-card') },
                      h('div', { className: c('model-role-head') },
                        h('div', null,
                          h('h4', null, t('writingModelTitle')),
                          h('small', null, t('writingModelDesc')))),
                      h('div', { className: c('model-select-grid') },
                        h(Field, { label: t('textProviderSelect') },
                          h('select', {
                            value: isDefaultModel ? '' : text.provider,
                            'aria-label': t('textProviderSelect'),
                            onChange: e => {
                              const nextProvId = e.target.value;
                              if (!nextProvId) {
                                change('text', { provider: '', model: '' });
                                return;
                              }
                              const provObj = mergedProviders.find(p => p.id === nextProvId);
                              const firstModel = provObj?.models?.[0] || '';
                              change('text', { provider: nextProvId, model: firstModel });
                            },
                          },
                            h('option', { value: '' }, `${t('routeTabDefault')} (${defaultModelDisplay})`),
                            subProvidersGroup.length > 0 && h('optgroup', { label: t('providerGroupSub') },
                              ...subProvidersGroup.map(p => h('option', { key: p.id, value: p.id }, p.name))),
                            registeredHostProviders.length > 0 && h('optgroup', { label: t('providerGroupHostRegistered') },
                              ...registeredHostProviders.map(p => h('option', { key: p.id, value: p.id }, `${p.name} · ${t('registeredTag')}`))),
                            presetHostProviders.length > 0 && h('optgroup', { label: t('providerGroupHostPresets') },
                              ...presetHostProviders.map(p => h('option', { key: p.id, value: p.id }, p.name))),
                            !isDefaultModel && !selectedProviderObj && text.provider && h('option', { value: text.provider }, text.provider))),

                        h(Field, { label: t('textModelSelect') },
                          h('select', {
                            value: isDefaultModel ? '' : text.model,
                            disabled: isDefaultModel,
                            'aria-label': t('textModelSelect'),
                            onChange: e => change('text', { model: e.target.value }),
                          },
                            isDefaultModel
                              ? h('option', { value: '' }, defaultModelDisplay)
                              : selectedProviderModels.length > 0
                                ? renderGroupedModelOptions(selectedProviderModels, t)
                                : h('option', { value: '' }, t('noMatchingModels')))),

                        h(Field, { label: t('reasoningEffortLabel') },
                          h('select', {
                            value: effortValue,
                            'aria-label': t('reasoningEffortLabel'),
                            onChange: e => change('text', { reasoningEffort: e.target.value }),
                          },
                            ...REASONING_EFFORT_OPTIONS.map(opt => h('option', { key: opt, value: opt }, t('effortOption_' + opt)))))),

                      h('p', { className: c('muted') + ' ' + c('model-route-note') }, t('reasoningEffortHint')),
                      h('p', { className: c('muted') + ' ' + c('model-route-note') }, t('modelRouteUnifiedHint')),

                      h('details', { className: c('compact-disclosure') },
                        h('summary', null, t('settingsManualModelId')),
                        h('div', { className: c('two-fields') + ' ' + c('settings-manual-box') },
                          field('textProvider', 'text', 'textProvider', 'providerIdHint'),
                          field('textModel', 'text', 'textModel', 'modelIdHint'))),

                      (() => {
                        const writeLatency = state.modelLatencies?.[modelLatencyKey(effectiveWriteProvider, effectiveWriteModel)]
                          || (isDefaultModel ? state.modelLatencies?.[modelLatencyKey('', '')] : null);
                        return h(React.Fragment, null,
                          h('div', { className: c('row') },
                            h(Button, {
                              small: true, subtle: true,
                              disabled: dirty || writeLatency?.status === 'testing',
                              onClick: () => void model.pingModel(effectiveWriteProvider, effectiveWriteModel).then(res => {
                                if (res?.status === 'reload') onNotify?.(res.error, 'warn');
                                else if (res?.status === 'offline' && res.error) onNotify?.(t('modelLatencyCheckedFail', { reason: res.error }), 'error');
                              }),
                            }, h(Icon, { kind: 'zap', size: 12 }), t(writeLatency?.status === 'testing' ? 'modelLatencyTesting' : 'modelLatencyTestActive')),
                            h(LatencyPill, { entry: writeLatency, t })),
                          (writeLatency?.status === 'offline' || writeLatency?.status === 'reload') && writeLatency?.error
                            && h('small', { className: c('muted') }, writeLatency.error));
                      })(),

                      h(ConnectionDiagnostic, { target: 'text', state, model, dirty, t })),

                    h('div', { className: c('model-select-card') },
                      h('div', { className: c('model-role-head') },
                        h('div', null,
                          h('h4', null, t('reviewModelTitle')),
                          h('small', null, t('reviewModelDesc'))),
                        h('span', { className: c('model-split-badge') + ' ' + c(isIndependentReview ? 'model-split-ok' : 'model-split-same') },
                          h(Icon, { kind: isIndependentReview ? 'check' : 'refresh', size: 11 }),
                          h('span', null, t(isIndependentReview ? 'reviewSplitIndependent' : 'reviewSplitSameModel')))),
                      h('div', { className: c('model-select-grid') },
                        h(Field, { label: t('reviewProviderSelect') },
                          h('select', {
                            value: reviewFollowsWriting ? '' : review.provider,
                            'aria-label': t('reviewProviderSelect'),
                            onChange: e => {
                              const nextProvId = e.target.value;
                              if (!nextProvId) {
                                change('review', { provider: '', model: '' });
                                return;
                              }
                              const provObj = mergedProviders.find(p => p.id === nextProvId);
                              const firstModel = provObj?.models?.[0] || '';
                              change('review', { provider: nextProvId, model: firstModel });
                            },
                          },
                            h('option', { value: '' }, t('reviewFollowWriting', { model: activeModelDisplay })),
                            subProvidersGroup.length > 0 && h('optgroup', { label: t('providerGroupSub') },
                              ...subProvidersGroup.map(p => h('option', { key: p.id, value: p.id }, p.name))),
                            registeredHostProviders.length > 0 && h('optgroup', { label: t('providerGroupHostRegistered') },
                              ...registeredHostProviders.map(p => h('option', { key: p.id, value: p.id }, `${p.name} · ${t('registeredTag')}`))),
                            presetHostProviders.length > 0 && h('optgroup', { label: t('providerGroupHostPresets') },
                              ...presetHostProviders.map(p => h('option', { key: p.id, value: p.id }, p.name))),
                            !reviewFollowsWriting && !reviewProviderObj && review.provider && h('option', { value: review.provider }, review.provider))),

                        h(Field, { label: t('reviewModelSelect') },
                          h('select', {
                            value: reviewFollowsWriting ? '' : review.model,
                            disabled: reviewFollowsWriting,
                            'aria-label': t('reviewModelSelect'),
                            onChange: e => change('review', { model: e.target.value }),
                          },
                            reviewFollowsWriting
                              ? h('option', { value: '' }, activeModelDisplay)
                              : reviewProviderModels.length > 0
                                ? renderGroupedModelOptions(reviewProviderModels, t)
                                : h('option', { value: '' }, t('noMatchingModels')))),

                        h(Field, { label: t('reviewEffortLabel') },
                          h('select', {
                            value: reviewEffortValue,
                            'aria-label': t('reviewEffortLabel'),
                            onChange: e => change('review', { reasoningEffort: e.target.value }),
                          },
                            ...REASONING_EFFORT_OPTIONS.map(opt => h('option', { key: opt, value: opt }, t('effortOption_' + opt)))))),
                      h('p', { className: c('muted') + ' ' + c('model-route-note') }, t('reviewEffortHint')),
                      h('details', { className: c('compact-disclosure') },
                        h('summary', null, t('reviewManualModelId')),
                        h('div', { className: c('two-fields') + ' ' + c('settings-manual-box') },
                          field('reviewProvider', 'review', 'reviewProvider', 'providerIdHint'),
                          field('reviewModel', 'review', 'reviewModel', 'modelIdHint'))),

                      (() => {
                        const rProv = reviewFollowsWriting ? effectiveWriteProvider : review.provider.trim();
                        const rModel = reviewFollowsWriting ? effectiveWriteModel : review.model.trim();
                        const reviewLatency = state.modelLatencies?.[modelLatencyKey(rProv, rModel)]
                          || (reviewFollowsWriting && isDefaultModel ? state.modelLatencies?.[modelLatencyKey('', '')] : null);
                        return h(React.Fragment, null,
                          h('div', { className: c('row') },
                            h(Button, {
                              small: true, subtle: true,
                              disabled: dirty || reviewLatency?.status === 'testing',
                              onClick: () => void model.pingModel(rProv, rModel).then(res => {
                                if (res?.status === 'reload') onNotify?.(res.error, 'warn');
                                else if (res?.status === 'offline' && res.error) onNotify?.(t('modelLatencyCheckedFail', { reason: res.error }), 'error');
                              }),
                            }, h(Icon, { kind: 'zap', size: 12 }), t(reviewLatency?.status === 'testing' ? 'modelLatencyTesting' : 'modelLatencyTestActive')),
                            h(LatencyPill, { entry: reviewLatency, t })),
                          (reviewLatency?.status === 'offline' || reviewLatency?.status === 'reload') && reviewLatency?.error
                            && h('small', { className: c('muted') }, reviewLatency.error));
                      })(),

                      h(ConnectionDiagnostic, { target: 'review', state, model, dirty, t }))),

                  section === 'providers' && h(AgentProvidersPane, {
                    state,
                    model,
                    t,
                    activeTextRoute: text,
                    activeReviewRoute: review,
                    onNotify,
                    onUseProviderForWriting: async (provId, modelId, displayLabel, nextEffort) => {
                      const resolvedEffort = nextEffort !== undefined ? nextEffort : (text.reasoningEffort || 'auto');
                      const nextTextPayload = {
                        provider: 'sub:' + provId,
                        model: modelId,
                        reasoningEffort: resolvedEffort,
                      };
                      change('text', nextTextPayload);
                      const result = await model.saveSettings({
                        text: nextTextPayload,
                        image: Object.fromEntries(Object.entries(image).map(([k, v]) => [k, v.trim()])),
                        settingsRevision: state.settings?.revision ?? revision,
                      });
                      if (result?.settings) {
                        const next = { ...settingsDraft(result.settings), wechat: wechatSettingsDraft(result.settings) };
                        baseline.current = next; setDraft(next); setRevision(result.settings.revision || 1);
                        setSaved(true);
                        onNotify?.(t('toastProviderSelectedModel', { name: displayLabel }));
                      } else {
                        const errCode = model.getSnapshot?.().settingsError?.code;
                        onNotify?.(t(errCode === 'host-reload-required' ? 'settingsHostReloadNeeded' : 'settingsSaveFailed'), 'error');
                      }
                    },
                    onUseProviderForReview: async (provId, modelId, displayLabel, nextEffort) => {
                      const resolvedEffort = nextEffort !== undefined ? nextEffort : (review.reasoningEffort || 'auto');
                      const nextReviewPayload = {
                        provider: 'sub:' + provId,
                        model: modelId,
                        reasoningEffort: resolvedEffort,
                      };
                      change('review', nextReviewPayload);
                      const result = await model.saveSettings({
                        review: nextReviewPayload,
                        image: Object.fromEntries(Object.entries(image).map(([k, v]) => [k, v.trim()])),
                        settingsRevision: state.settings?.revision ?? revision,
                      });
                      if (result?.settings) {
                        const next = { ...settingsDraft(result.settings), wechat: wechatSettingsDraft(result.settings) };
                        baseline.current = next; setDraft(next); setRevision(result.settings.revision || 1);
                        setSaved(true);
                        onNotify?.(t('toastProviderSelectedModel', { name: displayLabel }));
                      } else {
                        const errCode = model.getSnapshot?.().settingsError?.code;
                        onNotify?.(t(errCode === 'host-reload-required' ? 'settingsHostReloadNeeded' : 'settingsSaveFailed'), 'error');
                      }
                    },
                  }),

                  section === 'image' && h('div', { className: c('settings-pane-stack') },
                    h('div', { className: c('settings-pane-head') },
                      h('div', null,
                        h('h3', null, t('imageSettings')),
                        h('small', { className: c('muted') }, t('separateBilling'))),
                      h('span', { className: c('badge') + ' ' + c(imageReady ? 'status-completed' : 'status-running') }, t(imageReady ? 'connection_ready' : 'localFreeTag'))),
                    h('div', { className: c('settings-card') },
                      h('div', { className: c('picker-group') },
                        h('small', null, t('imageProviderSelect')),
                        h('div', { className: c('chip-row') }, ...IMAGE_ENDPOINT_PRESETS.map(preset => h('button', {
                          type: 'button', key: preset.id,
                          className: c('quick-chip') + (endpointPresetId === preset.id ? ' ' + c('chip-active') : ''),
                          onClick: () => {
                            if (preset.baseUrl) change('image', { baseUrl: preset.baseUrl, ...(preset.models[0] ? { model: preset.models[0] } : {}) });
                            else change('image', { baseUrl: '' });
                          },
                        }, preset.name)))),
                      h('div', { className: c('two-fields') },
                        field('baseUrl', 'image', 'baseUrl', 'baseUrlHint'),
                        field('imageModel', 'image', 'model', 'imageModelHint')),
                      quickImageModels.length > 0 && h('div', { className: c('chip-row') }, ...quickImageModels.slice(0, 8).map(m => h('button', {
                        type: 'button', key: m,
                        className: c('quick-chip') + (image.model === m ? ' ' + c('chip-active') : ''),
                        onClick: () => change('image', { model: m }),
                      }, m))),
                      h('div', { className: c('two-fields') },
                        ...[['size', ['', 'auto', '1024x1024', '1024x1536', '1536x1024']], ['quality', ['', 'auto', 'low', 'medium', 'high']]].map(([key, choices]) => h(ChoiceField, { key, label: t(key), value: image[key], choices, onChange: value => change('image', { [key]: value }), t, issue: issues[key] }))),
                      h('div', { className: c('credential-panel') },
                        h('div', { className: c('row') },
                          h('div', { className: c('key-state') },
                            h(Icon, { kind: sameEndpoint && settings.image?.hasKey ? 'check' : 'settings', size: 14 }),
                            h('strong', null, t(!sameEndpoint ? 'endpointKeyUnknown' : password.clearKey ? 'keyRemovalPending' : settings.image?.hasKey ? 'keySet' : 'keyUnset'))),
                          sameEndpoint && settings.image?.hasKey && h('label', { className: c('key-remove') },
                            h('input', { type: 'checkbox', checked: password.clearKey, disabled: !!password.apiKey, onChange: e => changePassword({ clearKey: e.target.checked, apiKey: '' }) }),
                            h('span', null, t('removeSavedKey')))),
                        h(Field, { label: t('newApiKey'), hint: issues.apiKey ? t(issues.apiKey) : t('keyHelp') },
                          h('input', { type: 'password', autoComplete: 'new-password', spellCheck: false, maxLength: 8192, value: password.apiKey, 'aria-invalid': !!issues.apiKey, disabled: password.clearKey, placeholder: t('keyHint'), onChange: e => changePassword({ apiKey: e.target.value, clearKey: false }) }))),
                      h(ConnectionDiagnostic, { target: 'image', state, model, dirty, t }))),

                  section === 'wechat' && h('div', { className: c('settings-pane-stack') },
                    h('div', { className: c('settings-pane-head') },
                      h('div', null,
                        h('h3', null, t('wechatSettingsTitle')),
                        h('small', { className: c('muted') }, t('wechatSettingsBody'))),
                      h('span', { className: c('badge') + ' ' + c(wechatReady ? 'status-completed' : 'status-running') }, t(wechatReady ? 'connection_ready' : 'wechatSecretUnset'))),
                    h('div', { className: c('modal-trigger-card') },
                      h('div', { className: c('modal-trigger-copy') },
                        h('strong', null, h(Icon, { kind: 'orbit', size: 13 }), ' ', t('wechatSetupGuideTitle'))),
                      h(Button, { small: true, subtle: true, onClick: () => setWcGuideOpen(true) }, t('openPromptsModalBtn'))),
                    wcGuideOpen && h(RootModalPortal, {
                      open: true,
                      onEscape: () => setWcGuideOpen(false),
                      render: () => h('div', {
                        className: c('lightbox') + ' ' + c('prose-modal-backdrop'),
                        role: 'dialog', 'aria-modal': true, 'aria-label': t('wechatSetupGuideTitle'),
                        onClick: e => { if (e.target === e.currentTarget) setWcGuideOpen(false); },
                      },
                      h('div', { className: c('prose-modal-card') + ' ' + c('compact-modal-card') },
                        h('header', { className: c('prose-modal-head') },
                          h('div', { className: c('prose-modal-title-group') },
                            h(Icon, { kind: 'orbit', size: 15 }),
                            h('strong', null, t('wechatSetupGuideTitle'))),
                          h(Button, { small: true, subtle: true, 'aria-label': t('proseModalClose'), onClick: () => setWcGuideOpen(false) }, h(Icon, { kind: 'close', size: 15 }))),
                        h('div', { className: c('detail-modal-body') },
                          h('ol', { className: c('wechat-setup-steps') },
                            h('li', null, t('wechatSetupStep1')),
                            h('li', null, t('wechatSetupStep2')),
                            h('li', null, t('wechatSetupStep3')))),
                        h('footer', { className: c('prose-modal-foot') },
                          h('span', null),
                          h(Button, { small: true, primary: true, onClick: () => setWcGuideOpen(false) }, t('proseModalClose'))))),
                    }),
                    h('div', { className: c('two-fields') },
                      h(Field, { label: t('wechatAppId'), hint: issues.wechatAppId ? t(issues.wechatAppId) : t('wechatAppIdHint') },
                        h('input', {
                          value: wechat.appId, maxLength: 120, spellCheck: false, autoComplete: 'off',
                          placeholder: 'wx1234567890abcdef', 'aria-invalid': !!issues.wechatAppId,
                          onChange: e => change('wechat', { appId: e.target.value }),
                        })),
                      h('div', { className: c('credential-panel') },
                        h('div', { className: c('row') },
                          h('div', { className: c('key-state') },
                            h(Icon, { kind: wechatReady ? 'check' : 'settings', size: 14 }),
                            h('strong', null, t(!wechat.appId?.trim() ? 'wechatSecretUnset' : !sameWechatAppId ? 'wechatSecretAppIdUnknown' : wechatSecret.clearSecret ? 'wechatSecretRemovalPending' : settings.wechat?.hasSecret ? 'wechatSecretSet' : 'wechatSecretUnset'))),
                          sameWechatAppId && settings.wechat?.hasSecret && h('label', { className: c('key-remove') },
                            h('input', { type: 'checkbox', checked: wechatSecret.clearSecret, disabled: !!wechatSecret.appSecret, onChange: e => changeWechatSecret({ clearSecret: e.target.checked, appSecret: '' }) }),
                            h('span', null, t('wechatSecretRemove')))),
                        h(Field, { label: t('wechatAppSecret'), hint: issues.wechatSecret ? t(issues.wechatSecret) : t('wechatSecretHelp') },
                          h('input', {
                            type: 'password', autoComplete: 'new-password', spellCheck: false, maxLength: 512,
                            value: wechatSecret.appSecret, 'aria-invalid': !!issues.wechatSecret, disabled: wechatSecret.clearSecret,
                            placeholder: t('wechatSecretHint'),
                            onChange: e => changeWechatSecret({ appSecret: e.target.value, clearSecret: false }),
                          })))),
                    h('div', { className: c('two-fields') },
                      h(Field, { label: t('wechatDefaultAuthor'), hint: issues.wechatDefaultAuthor ? t(issues.wechatDefaultAuthor) : t('wechatDefaultAuthorHint') },
                        h('input', { value: wechat.defaultAuthor, maxLength: 80, placeholder: t('authorHint'), onChange: e => change('wechat', { defaultAuthor: e.target.value }) })),
                      h(Field, { label: t('wechatDefaultSourceUrl'), hint: issues.wechatContentSourceUrl ? t(issues.wechatContentSourceUrl) : t('wechatDefaultSourceUrlHint') },
                        h('input', { value: wechat.contentSourceUrl, maxLength: 2048, spellCheck: false, placeholder: 'https://...', 'aria-invalid': !!issues.wechatContentSourceUrl, onChange: e => change('wechat', { contentSourceUrl: e.target.value }) }))),
                    h('div', { className: c('wechat-settings-toggles') },
                      h('label', { className: c('inline-check') },
                        h('input', { type: 'checkbox', checked: wechat.needOpenComment !== false, onChange: e => change('wechat', { needOpenComment: e.target.checked }) }),
                        h('span', null, t('wechatNeedOpenComment'))),
                      h('label', { className: c('inline-check') },
                        h('input', { type: 'checkbox', checked: wechat.onlyFansCanComment === true, disabled: wechat.needOpenComment === false, onChange: e => change('wechat', { onlyFansCanComment: e.target.checked }) }),
                        h('span', null, t('wechatOnlyFansComment')))),
                    h('details', { className: c('compact-disclosure') },
                      h('summary', null, t('wechatApiBaseLabel')),
                      h(Field, { label: t('wechatApiBaseLabel'), hint: issues.wechatApiBaseUrl ? t(issues.wechatApiBaseUrl) : t('wechatApiBaseHint') },
                        h('input', { value: wechat.apiBaseUrl, maxLength: 2000, spellCheck: false, placeholder: 'https://api.weixin.qq.com', 'aria-invalid': !!issues.wechatApiBaseUrl, onChange: e => change('wechat', { apiBaseUrl: e.target.value }) }))),
                    h(ConnectionDiagnostic, { target: 'wechat', state, model, dirty, t })),

                  section === 'general' && h('div', { className: c('settings-pane-stack') },
                    h('div', { className: c('picker-group') },
                      h('small', null, t('comboSectionTitle')),
                      h('div', { className: c('settings-combo-compact') }, ...MODEL_COMBO_PRESETS.map(combo => {
                        const active = text.provider === combo.text.provider && text.model === combo.text.model && (!combo.image || (normalizedImageEndpoint(image.baseUrl) === normalizedImageEndpoint(combo.image.baseUrl) && image.model === combo.image.model));
                        return h('button', { type: 'button', key: combo.id, className: c('combo-card') + (active ? ' ' + c('combo-active') : ''), onClick: () => applyCombo(combo) },
                          h('div', { className: c('row') },
                            h('strong', null, t('combo_' + combo.id)),
                            active && h(Icon, { kind: 'check', size: 13 })),
                          h('small', null, t('comboSub_' + combo.id)));
                      }))),
                    h('div', { className: c('portability-card') },
                      h('div', { className: c('portability-copy') },
                        h('div', { className: c('row') },
                          h('strong', null, t('dataPortabilityTitle')),
                          h('span', { className: c('badge') }, 'JSON / ZIP')),
                        h('p', { className: c('muted') }, t('dataPortabilityBody'))),
                      backupReport && h('p',{role:'status',className:c('qa-report')},backupReport),
                      backupBusy ? h('p',{role:'status'},t('busy')) : pendingBackup
                        ? h('div',{className:c('qa-box')},
                            h('strong',null,Lb('恢复预览','Restore preview')),
                            h('div',null,Lb('知识库条目 ','Source items ')+(pendingBackup.shelves||[]).reduce((n,s)=>n+s.items.length,0)+' · '+extraSummary(pendingBackup.extras)),
                            h('div',{className:c('muted')},Lb('书稿和草稿会新建副本，已有写作记忆优先保留。','Manuscripts and drafts are copied. Existing memory takes priority.')),
                            h('p',null,t('qaLoad',{notes:pendingBackup.notes.length,accounts:pendingBackup.accounts.length,books:pendingBackup.novels.length})),
                            h('div',{className:c('actions')},
                              h(Button,{small:true,onClick:()=>setPendingBackup(null)},t('cancel')),
                              h(Button,{small:true,primary:true,onClick:()=>void restoreBackup()},t('qaRestore'))))
                        : h('div',{className:c('qa-box')},
                          h('div',{className:c('backup-options')},...Object.entries(choices).map(([key,label])=>
                            h('label',{key},h('input',{type:'checkbox',checked:scope[key],onChange:()=>setScope({...scope,[key]:!scope[key]})}),label))),
                          scope.plans&&!scope.manuscripts&&h('small',null,Lb('仅备份未关联书稿的新书规划。','Only standalone plans will be included.')),
                          h('div', { className: c('actions') },
                        h('input', { ref: backupInputRef, type: 'file', accept: '.json,.zip,application/json,application/zip', style: { display: 'none' }, onChange: e => {void handleImportBackup(e.target.files?.[0]);e.target.value='';} }),
                        h(Button, { small: true, disabled: backupBusy, onClick: () => void handleExportBackup(true) }, t('qaZip')),
                        h(Button, { small: true, disabled: backupBusy, onClick: () => void handleExportBackup() }, h(Icon, { kind: 'download', size: 14 }), t('exportBackupBtn')),
                        h(Button, { small: true, disabled: backupBusy, onClick: () => backupInputRef.current?.click() }, h(Icon, { kind: 'plus', size: 14 }), t('importBackupBtn'))),
                          h('div',{className:c('backup-history')},
                            h('strong',null,Lb('本机快照','Local snapshots')),
                            history&&h(Button,{small:true,onClick:()=>void handleExportBackup(false,true)},Lb('保存快照','Save snapshot'))),
                          h('small',{className:c('muted')},history?Lb('沿用上方范围，不含图片。此设备仅保留最近 5 份，清理应用数据后会丢失。','Uses the selection above without images. Only the last 5 are kept. Clearing app data removes them.'):snapshotError),
                          ...(history||[]).map(({id,time,summary})=>h('div',{className:c('backup-history'),key:id},
                            h('div',null,new Date(time).toLocaleString(),h('small',null,summary.map((n,i)=>[Lb('作品','Posts'),Lb('小说','Novels'),choices.manuscripts,choices.plans][i]+' '+n).join(' · '))),
                            removeId===id?h(Button,{small:true,onClick:()=>setRemoveId(null)},t('cancel')):
                              h(Button,{small:true,onClick:()=>void handleImportBackup(null,id)},Lb('预览','Preview')),
                            h(Button,{small:true,onClick:()=>removeId===id?void deleteSnapshot(id):setRemoveId(id)},removeId===id?Lb('确认删除','Confirm deletion'):Lb('删除','Delete')))))))))),

        state.settings && (section !== 'providers' || dirty) && h('footer', { className: c('settings-modal-foot') },
          h('div', { className: c('settings-save-state'), role: 'status' },
            h(Icon, { kind: Object.keys(issues).length > 0 ? 'alert' : dirty ? 'create' : 'check', size: 15 }),
            h('strong', null, Object.keys(issues).length > 0 ? Object.values(issues)[0] : t(state.pending.settings ? 'saving' : dirty ? 'settingsDirty' : saved ? 'settingsSaved' : 'settingsUpToDate'))),
          h('div', { className: c('actions') },
            (dirty || remoteChanged) && h(Button, { small: true, subtle: true, disabled: state.pending.settings, onClick: reset }, t('resetSettings')),
            h(Button, { small: true, disabled: !!state.pending.settings, onClick: onClose }, t('close')),
            h(Button, {
              small: true, primary: true,
              className: dirty && !remoteChanged && Object.keys(issues).length === 0 ? c('confirm-cta') : '',
              title: Object.keys(issues).length > 0 ? String(Object.values(issues)[0]) : undefined,
              disabled: !dirty || state.pending.settings || remoteChanged || Object.keys(issues).length > 0,
              onClick: () => void save(),
            }, h(Icon, { kind: 'check', size: 14 }), t(state.pending.settings ? 'saving' : 'settingsSave')))))),
  });
}

function ProviderBrandGlyph({ kind }) {
  if (kind === 'codex') {
    return h('svg', { width: 18, height: 18, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.75, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true },
      h('circle', { cx: 12, cy: 12, r: 9 }),
      h('path', { d: 'M12 7a5 5 0 0 1 4.33 2.5M16.33 9.5a5 5 0 0 1 0 5M16.33 14.5A5 5 0 0 1 12 17M12 17a5 5 0 0 1-4.33-2.5M7.67 14.5a5 5 0 0 1 0-5M7.67 9.5A5 5 0 0 1 12 7' }));
  }
  if (kind === 'claude') {
    return h('svg', { width: 18, height: 18, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.85, strokeLinecap: 'round', 'aria-hidden': true },
      h('path', { d: 'M12 3v18M3 12h18M5.6 5.6l12.8 12.8M18.4 5.6L5.6 18.4M8.5 3.8l7 16.4M15.5 3.8l-7 16.4' }));
  }
  if (kind === 'gemini') {
    return h('svg', { width: 18, height: 18, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.85, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true },
      h('path', { d: 'M12 3L4.5 20h3.6L12 11.2 15.9 20h3.6L12 3z' }));
  }
  if (kind === 'antigravity') {
    return h('svg', { width: 18, height: 18, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.85, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true },
      h('path', { d: 'M12 3 4 20h3.8l4.2-9 4.2 9H20L12 3Z' }),
      h('circle', { cx: 12, cy: 17.5, r: 1.4, fill: 'currentColor', stroke: 'none' }));
  }
  return h('svg', { width: 18, height: 18, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true },
    h('polyline', { points: '8 6 2 12 8 18' }),
    h('polyline', { points: '16 6 22 12 16 18' }),
    h('line', { x1: 13.5, y1: 4, x2: 10.5, y2: 20 }));
}

function AgentProvidersPane({ state, model, t, activeTextRoute, activeReviewRoute, onNotify, onUseProviderForWriting, onUseProviderForReview }) {
  const rawProviders = state.settings?.agentProviders || state.settings?.providers || [];
  const providers = rawProviders.length > 0
    ? rawProviders
    : AGENT_PROVIDER_TEMPLATES.filter(tpl => tpl.kind !== 'custom-api').map((tpl, idx) => ({
        id: tpl.kind + '-default',
        ...tpl,
        enabled: idx === 0 || tpl.kind === 'antigravity',
        hasApiKey: false,
      }));
  const [selectedId, setSelectedId] = useState(() => providers[0]?.id || 'codex-default');
  const [addMenuOpen, setAddMenuOpen] = useState(false);
  const addMenuRef = useRef(null);
  const [newModelInput, setNewModelInput] = useState('');
  const [loginSession, setLoginSession] = useState(null);
  const [loginCodeInput, setLoginCodeInput] = useState('');
  const [submittingCode, setSubmittingCode] = useState(false);
  const [hostError, setHostError] = useState('');
  const loginPollRef = useRef(null);
  const selected = providers.find(p => p.id === selectedId) || providers[0];
  const statuses = state.agentProviderStatuses || {};
  const checking = !!state.pending['providers:check'];
  const saving = !!state.pending['providers:save'];
  const deleting = !!state.pending['providers:delete'];

  const stopLoginPoll = () => {
    if (loginPollRef.current) {
      clearInterval(loginPollRef.current);
      loginPollRef.current = null;
    }
  };
  useEffect(() => () => stopLoginPoll(), []);
  useEffect(() => {
    if (!addMenuOpen) return;
    const onDown = e => {
      if (addMenuRef.current && !addMenuRef.current.contains(e.target)) setAddMenuOpen(false);
    };
    const onKey = e => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setAddMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey, true);
    return () => {
      document.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey, true);
    };
  }, [addMenuOpen]);

  const makeEditDraft = prov => ({
    id: prov?.id || 'codex-default',
    kind: prov?.kind || 'codex',
    name: prov?.name || 'Codex',
    enabled: prov?.enabled !== false,
    executable: prov?.executable ?? prov?.executablePath ?? '',
    homeDir: prov?.homeDir || '',
    isolatedHomeDir: prov?.isolatedHomeDir || '',
    launchArgs: prov?.launchArgs || '',
    apiBaseUrl: prov?.apiBaseUrl || '',
    envText: prov?.envText ?? prov?.envVars ?? '',
    modelsText: Array.isArray(prov?.models) ? prov.models.join(', ') : '',
    apiKey: '',
    clearApiKey: false,
  });
  const [form, setForm] = useState(() => makeEditDraft(selected));

  useEffect(() => {
    void (async () => {
      const listRes = await model.loadAgentProviders();
      if (listRes?.error) setHostError(listRes.error.message || '');
      const checkRes = await model.checkAgentProviders();
      if (checkRes?.error) setHostError(checkRes.error.message || '');
    })();
  }, []);

  useEffect(() => {
    stopLoginPoll();
    setLoginSession(null);
    setLoginCodeInput('');
  }, [selected?.id]);

  useEffect(() => {
    if (selected) setForm(makeEditDraft(selected));
  }, [selected?.id, selected?.name, selected?.enabled, selected?.executable, selected?.homeDir, selected?.isolatedHomeDir, selected?.launchArgs, selected?.apiBaseUrl, selected?.envText, JSON.stringify(selected?.models || [])]);

  const formDirty = !!selected && (
    form.name.trim() !== (selected.name || '').trim()
    || !!form.enabled !== (selected.enabled !== false)
    || form.executable.trim() !== (selected.executable ?? selected.executablePath ?? '').trim()
    || form.homeDir.trim() !== (selected.homeDir || '').trim()
    || form.isolatedHomeDir.trim() !== (selected.isolatedHomeDir || '').trim()
    || form.launchArgs.trim() !== (selected.launchArgs || '').trim()
    || form.apiBaseUrl.trim() !== (selected.apiBaseUrl || '').trim()
    || form.envText !== (selected.envText ?? selected.envVars ?? '')
    || form.modelsText !== (Array.isArray(selected.models) ? selected.models.join(', ') : '')
    || !!form.apiKey.trim()
    || !!form.clearApiKey
  );

  const updateField = patch => setForm(prev => ({ ...prev, ...patch }));

  const handleToggleEnabled = async (prov, e) => {
    e.stopPropagation();
    const res = await model.saveAgentProvider({
      id: prov.id,
      kind: prov.kind,
      name: prov.name,
      enabled: !prov.enabled,
      executable: prov.executable || '',
      homeDir: prov.homeDir || '',
      isolatedHomeDir: prov.isolatedHomeDir || '',
      launchArgs: prov.launchArgs || '',
      apiBaseUrl: prov.apiBaseUrl || '',
      envText: prov.envText || '',
      models: Array.isArray(prov.models) ? prov.models : [],
    });
    if (res?.error) setHostError(res.error.message || '');
  };

  const handleCreateFromTemplate = async (tpl, baseNameOverride = '') => {
    setAddMenuOpen(false);
    const suffix = Date.now().toString(36).slice(-4);
    const id = `${tpl.kind}-${suffix}`;
    const isCli = tpl.kind !== 'custom-api';
    const sameKindCount = providers.filter(p => p.kind === tpl.kind).length;
    const nextProv = {
      id,
      kind: tpl.kind,
      name: baseNameOverride || `${tpl.name} #${sameKindCount + 1}`,
      enabled: true,
      executable: tpl.executable || '',
      homeDir: tpl.homeDir || '',
      isolatedHomeDir: isCli ? `~/.${tpl.kind}-studio/acct-${suffix}` : '',
      launchArgs: tpl.launchArgs || '',
      apiBaseUrl: tpl.apiBaseUrl || '',
      envText: tpl.envText || '',
      models: [...(tpl.models || [])],
    };
    const res = await model.saveAgentProvider(nextProv);
    if (res?.error) {
      setHostError(res.error.message || '');
      return;
    }
    setSelectedId(id);
    onNotify?.(t('toastProviderSaved', { name: nextProv.name }));
  };

  const handleSaveSelected = async () => {
    if (!selected) return;
    const models = form.modelsText.split(/[,，\n]+/).map(s => s.trim()).filter(Boolean);
    const payload = {
      id: form.id,
      kind: form.kind,
      name: form.name.trim() || selected.name,
      enabled: !!form.enabled,
      executable: form.executable.trim(),
      homeDir: form.homeDir.trim(),
      isolatedHomeDir: form.isolatedHomeDir.trim(),
      launchArgs: form.launchArgs.trim(),
      apiBaseUrl: form.apiBaseUrl.trim(),
      envText: form.envText,
      models,
      ...(form.apiKey.trim() ? { apiKey: form.apiKey.trim() } : {}),
      ...(form.clearApiKey ? { clearApiKey: true } : {}),
    };
    const res = await model.saveAgentProvider(payload);
    if (res?.error) {
      setHostError(res.error.message || '');
      return;
    }
    setForm(prev => ({ ...prev, apiKey: '', clearApiKey: false }));
    onNotify?.(t('toastProviderSaved', { name: payload.name }));
  };

  const handleDeleteSelected = async () => {
    if (!selected || providers.length <= 1) return;
    const nextFallback = providers.find(p => p.id !== selected.id)?.id || 'codex';
    const res = await model.deleteAgentProvider(selected.id);
    if (res?.error) {
      setHostError(res.error.message || '');
      return;
    }
    setSelectedId(nextFallback);
    onNotify?.(t('toastProviderDeleted'));
  };

  const handleLogin = async (relogin = false) => {
    if (!selected) return;
    stopLoginPoll();
    setHostError('');
    setLoginSession(null);
    setLoginCodeInput('');
    const hasUnsavedRuntime = !rawProviders.some(p => p.id === selected.id)
      || form.executable.trim() !== (selected.executable || '').trim()
      || form.homeDir.trim() !== (selected.homeDir || '').trim()
      || form.isolatedHomeDir.trim() !== (selected.isolatedHomeDir || '').trim()
      || form.envText !== (selected.envText || '');
    if (hasUnsavedRuntime) {
      const models = form.modelsText.split(/[,，\n]+/).map(s => s.trim()).filter(Boolean);
      const saved = await model.saveAgentProvider({
        id: form.id,
        kind: form.kind,
        name: form.name.trim() || selected.name,
        enabled: !!form.enabled,
        executable: form.executable.trim(),
        homeDir: form.homeDir.trim(),
        isolatedHomeDir: form.isolatedHomeDir.trim(),
        launchArgs: form.launchArgs.trim(),
        apiBaseUrl: form.apiBaseUrl.trim(),
        envText: form.envText,
        models,
      });
      if (saved?.error) {
        setHostError(saved.error.message || '');
        setLoginSession({ error: saved.error.message || '' });
        return;
      }
    }
    const res = await model.loginAgentProvider(selected.id, { relogin });
    if (res?.error) {
      setHostError(res.error.message || '');
      setLoginSession({ error: res.error.message || '' });
      return;
    }
    setLoginSession({
      message: res?.message || '',
      authUrl: res?.authUrl || '',
      needsCode: !!res?.needsCode,
      terminalOpened: !!res?.terminalOpened,
      polling: !res?.completed && !res?.needsCode,
    });
    if (res?.completed) {
      void model.checkAgentProviders(selected.id);
      return;
    }
    if (res?.needsCode) return;
    const targetId = selected.id;
    let ticks = 0;
    loginPollRef.current = setInterval(() => {
      ticks += 1;
      void (async () => {
        const chk = await model.checkAgentProviders(targetId);
        const st = chk?.statuses?.[targetId];
        if (st?.status === 'ready' || ticks >= 36) {
          stopLoginPoll();
          setLoginSession(prev => prev ? { ...prev, polling: false } : null);
        }
      })();
    }, 3500);
  };

  const handleSubmitLoginCode = async () => {
    const clean = loginCodeInput.trim();
    if (!selected || !clean || submittingCode) return;
    setSubmittingCode(true);
    setHostError('');
    try {
      const res = await model.submitAgentProviderLoginCode(selected.id, clean);
      if (res?.error) {
        setLoginSession(prev => ({ ...(prev || {}), error: res.error.message || '' }));
        return;
      }
      setLoginCodeInput('');
      setLoginSession({ message: res?.message || '', authUrl: '', needsCode: false, polling: false });
      onNotify?.(res?.message || t('providersAuthReady'));
      await model.checkAgentProviders(selected.id);
    } finally {
      setSubmittingCode(false);
    }
  };

  const selStatus = selected ? statuses[selected.id] : null;
  const isCliKind = selected && selected.kind !== 'custom-api';
  const checkedLabel = state.agentProvidersCheckedAt
    ? t('providersCheckedAt', { time: new Date(state.agentProvidersCheckedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) })
    : t('providersCheckNow');
  const loginBusy = selected ? !!state.pending['providers:login:' + selected.id] : false;
  const parsedModels = form.modelsText.split(/[,，\n]+/).map(s => s.trim()).filter(Boolean);
  const templateFallbackModels = AGENT_PROVIDER_TEMPLATES.find(tpl => tpl.kind === selected?.kind)?.models || [];
  const discoveredModels = Array.isArray(selStatus?.discoveredModels) ? selStatus.discoveredModels : [];
  const legacyModelIds = new Set(['gpt-5.4', 'gpt-5.3-codex', 'gpt-5-codex', 'gpt-5-mini', 'o4-mini', 'gpt-4.1']);
  const effectiveSaved = discoveredModels.length > 0 && selected?.kind === 'codex'
    ? parsedModels.filter(m => !legacyModelIds.has(m))
    : parsedModels;
  const selectableModels = [...new Set([...discoveredModels, ...effectiveSaved, ...(discoveredModels.length === 0 && effectiveSaved.length === 0 ? templateFallbackModels : [])])];

  const handleSelectModel = async modelId => {
    if (!selected || !modelId) return;
    const nextModels = [...new Set([modelId, ...parsedModels])];
    const needsSave = !selected.enabled || !parsedModels.includes(modelId) || !rawProviders.some(p => p.id === selected.id);
    if (needsSave) {
      updateField({ enabled: true, modelsText: nextModels.join(', ') });
      const res = await model.saveAgentProvider({
        id: form.id,
        kind: form.kind,
        name: form.name.trim() || selected.name,
        enabled: true,
        executable: form.executable.trim(),
        homeDir: form.homeDir.trim(),
        isolatedHomeDir: form.isolatedHomeDir.trim(),
        launchArgs: form.launchArgs.trim(),
        apiBaseUrl: form.apiBaseUrl.trim(),
        envText: form.envText,
        models: nextModels,
        ...(form.apiKey.trim() ? { apiKey: form.apiKey.trim() } : {}),
      });
      if (res?.error) {
        setHostError(res.error.message || '');
        return;
      }
    }
    if (onUseProviderForWriting) {
      await onUseProviderForWriting(selected.id, modelId, `${form.name.trim() || selected.name} / ${modelId}`);
    }
  };

  const handleAddCustomModel = async () => {
    const clean = newModelInput.trim();
    if (!clean || !selected) return;
    setNewModelInput('');
    await handleSelectModel(clean);
  };

  const handleRemoveModel = (modelId, e) => {
    e.stopPropagation();
    const next = parsedModels.filter(m => m !== modelId);
    updateField({ modelsText: next.join(', ') });
  };

  return h('div', { className: c('providers-hub') },
    h('div', { className: c('providers-hub-topbar') },
      h('div', { className: c('providers-hub-title-row') },
        h('h3', null, t('providersHubTitle'))),
      h('div', { className: c('actions') },
        h('div', { className: c('providers-add-pop-wrap'), ref: addMenuRef },
          h(Button, {
            small: true, subtle: true,
            onClick: () => setAddMenuOpen(v => !v),
          }, h(Icon, { kind: 'plus', size: 13 }), t('providersAddBtn')),
          addMenuOpen && h('div', { className: c('providers-add-menu') },
            ...AGENT_PROVIDER_TEMPLATES.map(tpl => h('button', {
              type: 'button', key: tpl.kind,
              onClick: () => void handleCreateFromTemplate(tpl),
            },
              h('span', { className: c('prov-glyph') + ' ' + c('prov-glyph-' + tpl.kind) }, h(ProviderBrandGlyph, { kind: tpl.kind })),
              h('span', null, t('providersKind_' + tpl.kind)))))),
        h('button', {
          type: 'button',
          className: c('providers-recheck-link'),
          disabled: checking,
          onClick: () => void model.checkAgentProviders(),
        }, h(Icon, { kind: 'refresh', size: 13 }), ' ', checking ? t('providersChecking') : checkedLabel))),

    hostError && h('div', { className: c('notice'), role: 'alert' }, h('p', null, hostError)),

    h('div', { className: c('providers-master-detail') },
      /* Left Master List */
      h('aside', { className: c('providers-master-list'), role: 'listbox', 'aria-label': t('providersHubTitle') },
        ...providers.map(prov => {
          const st = statuses[prov.id];
          const active = selected?.id === prov.id;
          const isReady = st?.status === 'ready';
          const statusLine = !prov.enabled
            ? t('providersAuthDisabled')
            : st
              ? (isReady
                  ? `${t('providersAuthReady')} · ${st.identity || st.plan || st.summary || ''}`
                  : `${t('providersAuthAction')} · ${st.summary || ''}`)
              : t('providersChecking');
          return h('div', {
            key: prov.id,
            role: 'option',
            'aria-selected': active,
            tabIndex: 0,
            className: c('provider-row-card') + (active ? ' ' + c('provider-row-active') : ''),
            onClick: () => setSelectedId(prov.id),
            onKeyDown: e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setSelectedId(prov.id); } },
          },
            h('span', { className: c('prov-glyph') + ' ' + c('prov-glyph-' + prov.kind) },
              h(ProviderBrandGlyph, { kind: prov.kind })),
            h('div', { className: c('provider-row-copy') },
              h('div', { className: c('provider-row-head') },
                h('strong', null, prov.name),
                prov.isolatedHomeDir?.trim() && h('span', { className: c('prov-iso-badge') }, t('providersShortIsoBadge'))),
              h('small', { className: c('provider-row-status') + (prov.enabled && st && !isReady ? ' ' + c('provider-status-warn') : '') },
                prov.enabled && st && !isReady && h('i', { className: c('prov-warn-dot') }),
                statusLine)),
            h('button', {
              type: 'button',
              role: 'switch',
              'aria-checked': !!prov.enabled,
              'aria-label': prov.name,
              className: c('prov-switch') + (prov.enabled ? ' ' + c('prov-switch-on') : ''),
              disabled: saving,
              onClick: e => void handleToggleEnabled(prov, e),
            }, h('i', null)));
        })),

      /* Right Detail Inspector */
      selected && h('div', { className: c('providers-detail-pane') },
        h('div', { className: c('providers-detail-head') },
          h('div', { className: c('providers-detail-title') },
            h('span', { className: c('prov-glyph') + ' ' + c('prov-glyph-' + selected.kind) },
              h(ProviderBrandGlyph, { kind: selected.kind })),
            h('h4', null, selected.name)),
          h('div', { className: c('actions') },
            selStatus?.version && h('code', { className: c('provider-ver') }, selStatus.version),
            selected.enabled && parsedModels.length > 0 && onUseProviderForWriting && h(Button, {
              small: true, subtle: true,
              onClick: () => void onUseProviderForWriting(selected.id, parsedModels[0], `${selected.name} / ${parsedModels[0]}`),
            }, h(Icon, { kind: 'spark', size: 12 }), t('providersUseForWritingBtn')),
            selected.enabled && parsedModels.length > 0 && onUseProviderForReview && h(Button, {
              small: true, subtle: true,
              onClick: () => {
                const chosenModel = (activeReviewRoute?.provider === 'sub:' + selected.id && activeReviewRoute?.model) ? activeReviewRoute.model : parsedModels[0];
                void onUseProviderForReview(selected.id, chosenModel, `${selected.name} / ${chosenModel}`);
              },
            }, h(Icon, { kind: 'review', size: 12 }), t('providersUseForReviewBtn')),
            providers.length > 1 && h(Button, {
              small: true, subtle: true, disabled: deleting,
              onClick: () => void handleDeleteSelected(),
            }, h(Icon, { kind: 'trash', size: 12 }), t('providersDeleteBtn')))),

        /* Card 1: Account Status & Subscription Login */
        h('div', { className: c('prov-card') },
          h('div', { className: c('prov-status-block') },
            h('strong', null, t('providersSectionStatus')),
            h('p', { className: c('muted') },
              selStatus?.status === 'ready'
                ? `${t('providersVerifiedIdentity')}${selStatus.identity ? selStatus.identity + (selStatus.plan ? ' · ' + selStatus.plan : '') : (selStatus.plan || selStatus.summary || t('providersAuthReady'))}${Number.isFinite(selStatus.latencyMs) ? ' · ' + formatLatencyMs(selStatus.latencyMs) : ''}`
                : (selStatus?.summary || t('providersChecking'))),
            loginSession?.error && h('div', { className: c('prov-login-error'), role: 'alert' }, loginSession.error),
            loginSession?.message && h('div', { className: c('prov-login-notice') },
              h('p', null, loginSession.message),
              loginSession.polling && h('small', { className: c('muted') }, t('providersLoginPolling')),
              safeHref(loginSession.authUrl) && h('div', { className: c('prov-login-links') },
                h('a', {
                  href: safeHref(loginSession.authUrl),
                  target: '_blank',
                  rel: 'noopener noreferrer',
                  className: c('button') + ' ' + c('small') + ' ' + c('primary'),
                }, h(Icon, { kind: 'globe', size: 12 }), t('providersLoginOpenBrowser')),
                h(Button, {
                  small: true, subtle: true,
                  onClick: () => {
                    navigator.clipboard?.writeText?.(loginSession.authUrl).catch(() => {});
                    onNotify?.(t('providersLoginUrlCopied'));
                  },
                }, h(Icon, { kind: 'copy', size: 12 }), t('providersLoginCopyUrl'))),
              safeHref(loginSession.authUrl) && h('small', { className: c('prov-login-tip') }, t('providersMultiAccountTip')),
              loginSession.needsCode && h('div', { className: c('prov-login-code-row') },
                h('input', {
                  className: c('prov-login-code-input'),
                  value: loginCodeInput,
                  maxLength: 16384,
                  spellCheck: false,
                  placeholder: t('providersLoginCodePlaceholder'),
                  onChange: e => setLoginCodeInput(e.target.value),
                  onKeyDown: e => { if (e.key === 'Enter' && loginCodeInput.trim()) { e.preventDefault(); void handleSubmitLoginCode(); } },
                }),
                h(Button, {
                  small: true,
                  primary: true,
                  disabled: !loginCodeInput.trim() || submittingCode,
                  onClick: () => void handleSubmitLoginCode(),
                }, t(submittingCode ? 'providersLoginCodeSubmitting' : 'providersLoginCodeSubmitBtn')))),
            h('div', { className: c('actions') },
              isCliKind && h(Button, {
                small: true, primary: selStatus?.status !== 'ready',
                disabled: loginBusy,
                onClick: () => void handleLogin(selStatus?.status === 'ready'),
              }, h(Icon, { kind: 'orbit', size: 13 }), t(loginBusy ? 'providersLoginLaunching' : selStatus?.status === 'ready' ? 'providersReloginBtn' : 'providersLoginBtn')),
              ['antigravity', 'gemini', 'codex', 'claude'].includes(selected.kind) && h(Button, {
                small: true, subtle: true,
                disabled: saving,
                onClick: () => {
                  const tpl = AGENT_PROVIDER_TEMPLATES.find(item => item.kind === selected.kind) || AGENT_PROVIDER_TEMPLATES[0];
                  void handleCreateFromTemplate({ ...tpl, models: parsedModels.length ? parsedModels : tpl.models });
                },
              }, h(Icon, { kind: 'plus', size: 12 }), t('providersAddAccountBtn')),
              h(Button, {
                small: true, subtle: true, disabled: checking,
                onClick: () => void model.checkAgentProviders(selected.id),
              }, h(Icon, { kind: 'refresh', size: 12 }), t('providersCheckNow'))))),

        /* Card 2: Model & Reasoning Effort Selector */
        h('div', { className: c('prov-card') + ' ' + c('prov-models-section') },
          (() => {
            const targetModel = activeTextRoute?.provider === 'sub:' + selected.id && selectableModels.includes(activeTextRoute?.model)
              ? activeTextRoute.model
              : selectableModels[0] || '';
            const provLatency = targetModel ? state.modelLatencies?.[modelLatencyKey('sub:' + selected.id, targetModel)] : null;
            return h(React.Fragment, null,
              h('div', { className: c('row') },
                h('h5', { className: c('prov-section-heading') }, t('providersSectionModels')),
                activeTextRoute?.provider === 'sub:' + selected.id && activeTextRoute?.model
                  ? h('span', { className: c('badge') + ' ' + c('status-completed') }, h(Icon, { kind: 'check', size: 11 }), t('providersActiveModelTag'), ' · ', activeTextRoute.model)
                  : h('span', { className: c('badge') }, `${selectableModels.length} ${t('providersModelsCountSuffix')}`),
                targetModel && h(Button, {
                  small: true, subtle: true,
                  disabled: !selected.enabled || provLatency?.status === 'testing',
                  onClick: () => void model.pingModel('sub:' + selected.id, targetModel).then(res => {
                    if (res?.status === 'reload') onNotify?.(res.error, 'warn');
                    else if (res?.status === 'offline' && res.error) onNotify?.(t('modelLatencyCheckedFail', { reason: res.error }), 'error');
                  }),
                }, h(Icon, { kind: 'zap', size: 12 }), t(provLatency?.status === 'testing' ? 'modelLatencyTesting' : 'modelLatencyTestActive')),
                h(LatencyPill, { entry: provLatency, t })),
              (provLatency?.status === 'offline' || provLatency?.status === 'reload') && provLatency?.error
                && h('small', { className: c('muted') }, provLatency.error));
          })(),
          h('div', { className: c('prov-model-select-row') },
            h(Field, { label: t('textModelSelect') },
              h('select', {
                value: activeTextRoute?.provider === 'sub:' + selected.id && selectableModels.includes(activeTextRoute?.model)
                  ? activeTextRoute.model
                  : '',
                'aria-label': t('providersModelsLabel'),
                onChange: e => { if (e.target.value) void handleSelectModel(e.target.value); },
              },
                !(activeTextRoute?.provider === 'sub:' + selected.id && selectableModels.includes(activeTextRoute?.model))
                  && h('option', { value: '' }, t('providersSelectModelPlaceholder')),
                renderGroupedModelOptions(selectableModels, t))),
            h(Field, { label: t('reasoningEffortLabel') },
              h('select', {
                value: REASONING_EFFORT_OPTIONS.includes(activeTextRoute?.reasoningEffort) ? activeTextRoute.reasoningEffort : 'auto',
                'aria-label': t('reasoningEffortLabel'),
                onChange: e => {
                  const nextEff = e.target.value;
                  const targetModel = activeTextRoute?.provider === 'sub:' + selected.id && activeTextRoute?.model
                    ? activeTextRoute.model
                    : selectableModels[0];
                  if (targetModel && onUseProviderForWriting) {
                    void onUseProviderForWriting(selected.id, targetModel, `${form.name.trim() || selected.name} / ${targetModel} (${t('effortShort_' + nextEff)})`, nextEff);
                  }
                },
              },
                ...REASONING_EFFORT_OPTIONS.map(opt => h('option', { key: opt, value: opt }, t('effortOption_' + opt)))))),
          h('div', { className: c('prov-model-add-row') },
            h('input', {
              value: newModelInput,
              maxLength: 200,
              spellCheck: false,
              placeholder: t('providersAddModelPlaceholder'),
              onChange: e => setNewModelInput(e.target.value),
              onKeyDown: e => { if (e.key === 'Enter' && newModelInput.trim()) { e.preventDefault(); void handleAddCustomModel(); } },
            }),
            h(Button, { small: true, disabled: !newModelInput.trim() || saving, onClick: () => void handleAddCustomModel() },
              h(Icon, { kind: 'plus', size: 12 }), t('providersAddModelBtn')))),

        /* Card 3: Display Name (+ direct API fields for custom-api) */
        h('div', { className: c('prov-card') },
          h('div', { className: c('prov-field-row') },
            h('div', { className: c('prov-field-info') },
              h('strong', null, t('providersDisplayName'))),
            h('div', { className: c('prov-field-control') + ' ' + c('prov-name-control') },
              h('input', {
                value: form.name, maxLength: 80,
                onChange: e => updateField({ name: e.target.value }),
              }))),
          selected.kind === 'custom-api' && h('div', { className: c('prov-field-row') },
            h('div', { className: c('prov-field-info') },
              h('strong', null, t('providersApiBaseUrl')),
              h('small', null, t('providersApiBaseUrlHelp'))),
            h('div', { className: c('prov-field-control') },
              h('input', {
                value: form.apiBaseUrl, maxLength: 2000, spellCheck: false,
                placeholder: 'https://api.openai.com/v1',
                onChange: e => updateField({ apiBaseUrl: e.target.value }),
              }))),
          selected.kind === 'custom-api' && h('div', { className: c('prov-field-row') },
            h('div', { className: c('prov-field-info') },
              h('strong', null, t('providersApiKeyLabel')),
              h('small', null, selected.hasApiKey ? t('keySet') : t('providersApiKeyHint'))),
            h('div', { className: c('prov-field-control') + ' ' + c('prov-key-control') },
              h('input', {
                type: 'password', autoComplete: 'new-password', spellCheck: false, maxLength: 8192,
                value: form.apiKey, disabled: form.clearApiKey,
                placeholder: t('providersApiKeyHint'),
                onChange: e => updateField({ apiKey: e.target.value, clearApiKey: false }),
              }),
              selected.hasApiKey && h('label', { className: c('key-remove') },
                h('input', { type: 'checkbox', checked: form.clearApiKey, onChange: e => updateField({ clearApiKey: e.target.checked, apiKey: '' }) }),
                h('span', null, t('removeSavedKey')))))),

        /* Collapsible Advanced Runtime & Environment Settings */
        h('details', { className: c('compact-disclosure') },
          h('summary', null, t('providersAdvancedSection')),
          h('div', { className: c('prov-advanced-body') },
            isCliKind && h('div', { className: c('prov-field-row') },
              h('div', { className: c('prov-field-info') },
                h('strong', null, t('providersExecPath')),
                h('small', null, t('providersExecPathHelp', { kind: selected.name }))),
              h('div', { className: c('prov-field-control') },
                h('input', {
                  value: form.executable, maxLength: 500, spellCheck: false,
                  placeholder: selected.kind === 'antigravity' ? 'agy' : selected.kind,
                  onChange: e => updateField({ executable: e.target.value }),
                }))),
            isCliKind && h('div', { className: c('prov-field-row') },
              h('div', { className: c('prov-field-info') },
                h('strong', null, selected.kind === 'codex' ? t('providersHomeDirCodex') : t('providersHomeDir')),
                h('small', null, t('providersHomeDirHelp'))),
              h('div', { className: c('prov-field-control') },
                h('input', {
                  value: form.homeDir, maxLength: 500, spellCheck: false,
                  placeholder: selected.kind === 'antigravity' ? '~/.gemini/antigravity-cli' : `~/.${selected.kind}`,
                  onChange: e => updateField({ homeDir: e.target.value }),
                }))),
            isCliKind && h('div', { className: c('prov-field-row') },
              h('div', { className: c('prov-field-info') },
                h('strong', null, t('providersIsolatedHome')),
                h('small', null, t('providersIsolatedHomeHelp'))),
              h('div', { className: c('prov-field-control') },
                h('input', {
                  value: form.isolatedHomeDir, maxLength: 500, spellCheck: false,
                  placeholder: `~/.${selected.kind}-studio/personal`,
                  onChange: e => updateField({ isolatedHomeDir: e.target.value }),
                }))),
            isCliKind && h('div', { className: c('prov-field-row') },
              h('div', { className: c('prov-field-info') },
                h('strong', null, t('providersLaunchArgs')),
                h('small', null, t('providersLaunchArgsHelp'))),
              h('div', { className: c('prov-field-control') },
                h('input', {
                  value: form.launchArgs, maxLength: 500, spellCheck: false,
                  onChange: e => updateField({ launchArgs: e.target.value }),
                }))),
            selected.kind !== 'antigravity' && selected.kind !== 'custom-api' && h('div', { className: c('prov-field-row') },
              h('div', { className: c('prov-field-info') },
                h('strong', null, t('providersApiBaseUrl')),
                h('small', null, t('providersApiBaseUrlHelp'))),
              h('div', { className: c('prov-field-control') },
                h('input', {
                  value: form.apiBaseUrl, maxLength: 2000, spellCheck: false,
                  placeholder: selected.kind === 'gemini' ? 'https://generativelanguage.googleapis.com/v1beta/openai' : selected.kind === 'claude' ? 'https://api.anthropic.com/v1' : 'https://api.openai.com/v1',
                  onChange: e => updateField({ apiBaseUrl: e.target.value }),
                }))),
            selected.kind !== 'antigravity' && selected.kind !== 'custom-api' && h('div', { className: c('prov-field-row') },
              h('div', { className: c('prov-field-info') },
                h('strong', null, t('providersApiKeyLabel')),
                h('small', null, selected.hasApiKey ? t('keySet') : t('providersApiKeyHint'))),
              h('div', { className: c('prov-field-control') + ' ' + c('prov-key-control') },
                h('input', {
                  type: 'password', autoComplete: 'new-password', spellCheck: false, maxLength: 8192,
                  value: form.apiKey, disabled: form.clearApiKey,
                  placeholder: t('providersApiKeyHint'),
                  onChange: e => updateField({ apiKey: e.target.value, clearApiKey: false }),
                }),
                selected.hasApiKey && h('label', { className: c('key-remove') },
                  h('input', { type: 'checkbox', checked: form.clearApiKey, onChange: e => updateField({ clearApiKey: e.target.checked, apiKey: '' }) }),
                  h('span', null, t('removeSavedKey'))))),
            h('div', { className: c('prov-field-row') },
              h('div', { className: c('prov-field-info') },
                h('strong', null, t('providersModelsLabel')),
                h('small', null, t('providersModelsHelp'))),
              h('div', { className: c('prov-field-control') },
                h('input', {
                  value: form.modelsText, maxLength: 1000, spellCheck: false,
                  placeholder: 'gpt-6.2-sol, gpt-6.2-astra',
                  onChange: e => updateField({ modelsText: e.target.value }),
                }))),
            h('div', { className: c('prov-field-row') + ' ' + c('prov-field-row-stack') },
              h('div', { className: c('prov-field-info') },
                h('strong', null, t('providersEnvVars')),
                h('small', null, t('providersEnvVarsHelp'))),
              h('div', { className: c('prov-field-control') },
                h('textarea', {
                  rows: 2, maxLength: 4000, spellCheck: false,
                  value: form.envText,
                  placeholder: 'KEY=VALUE',
                  onChange: e => updateField({ envText: e.target.value }),
                }))))),
        h('div', { className: c('prov-save-bar') },
          formDirty && h('span', { className: c('badge') }, t('unsaved')),
          h(Button, { primary: true, small: true, disabled: saving, onClick: () => void handleSaveSelected() },
            h(Icon, { kind: 'check', size: 13 }), t(saving ? 'saving' : 'providersSaveBtn'))))));
}

const BooksPanel = createBooksPanel({React,h,c,Icon,downloadTextFile});
const NovelPanel = createNovelPanel({ React, h, c, Button, Icon, Field, Empty, SectionHead, downloadTextFile, assetUrl, compressImageFileToDataUrl, renderChatMarkdown });

export const inject = ['slots', 'layout', 'locale', 'connection'];
export function apply(ctx) {
  ctx.effect(() => ctx.locale.register(PACKAGE, dictionaries));
  const requestStudio = async (payload, signal) => {
    const response = await ctx.connection.rpc.call(CHANNEL, ENDPOINT, payload, signal);
    if (!response.ok) { const error = new Error(response.error.message); error.code = response.error.code; throw error; }
    return response.value;
  };
  const model = createStudioModel(requestStudio);
  ctx.effect(() => {
    const beforeUnload = event => { if (model.hasUnsaved()) { event.preventDefault(); event.returnValue = ''; } };
    const visibility = () => { if (document.visibilityState === 'hidden') model.flush(); };
    window.addEventListener('beforeunload', beforeUnload); document.addEventListener('visibilitychange', visibility);
    return () => { window.removeEventListener('beforeunload', beforeUnload); document.removeEventListener('visibilitychange', visibility); model.dispose(); };
  });
  function Studio() {
    useSyncExternalStore(listener => ctx.locale.subscribe(listener), () => ctx.locale.getSnapshot());
    const t = ctx.locale.bind(PACKAGE);
    const state = useSyncExternalStore(model.subscribe, model.getSnapshot);
    const [creationEpoch, setCreationEpoch] = useState(0);
    const recovery = Organizer.useRecovery(creationEpoch);
    const [tab, setTab] = useState('create'), [brief, setBrief] = useState(''), [accountId, setAccountId] = useState(recovery.initial?.accountId||''), [pageCount, setPageCount] = useState(4), [targetLength, setTargetLength] = useState('auto'), [wechatVoiceStyle, setWechatVoiceStyle] = useState('auto'), [contentHookStyle, setContentHookStyle] = useState('auto'), [recipe, setRecipe] = useState('auto'), [materials, setMaterials] = useState(''), [useWinningMemory, setUseWinningMemory] = useState(false), [liveSearchEnabled, setLiveSearchEnabled] = useState(false), [previewId, setPreviewId] = useState(null), [accountRunId, setAccountRunId] = useState(null), [previewRequest, setPreviewRequest] = useState(0);
    const [xhsCreativeMode, setXhsCreativeModeState] = useState(() => {
      const saved = readLocalVault(XHS_CREATIVE_MODE_KEY, 'free');
      return saved === 'structured' ? 'structured' : 'free';
    });
    const setXhsCreativeMode = next => {
      const mode = next === 'structured' ? 'structured' : 'free';
      setXhsCreativeModeState(mode);
      writeLocalVault(XHS_CREATIVE_MODE_KEY, mode);
    };
    const [visualMode, setVisualModeState] = useState(() => {
      const saved = readLocalVault(VISUAL_MODE_KEY, 'studio');
      return saved === 'ai-svg' ? 'ai-svg' : 'studio';
    });
    const setVisualMode = next => {
      const mode = next === 'ai-svg' ? 'ai-svg' : 'studio';
      setVisualModeState(mode);
      writeLocalVault(VISUAL_MODE_KEY, mode);
    };
    const [composerMode, setComposerModeState] = useState(() => {
      const saved = readLocalVault(COMPOSER_MODE_KEY, 'ai');
      return ['byo-copy', 'deconstruct'].includes(saved) ? saved : 'ai';
    });
    const setComposerMode = next => {
      const mode = ['byo-copy', 'deconstruct'].includes(next) ? next : 'ai';
      setComposerModeState(mode);
      writeLocalVault(COMPOSER_MODE_KEY, mode);
    };
    const [deconstructFormatId, setDeconstructFormatId] = useState('');
    const [pendingDualTurns, setPendingDualTurns] = useState(() => {
      const saved = readLocalVault(UNFILED_CHAT_KEY, []);
      return Array.isArray(saved) ? saved.slice(-60) : [];
    });
    const {cache:composerCache, update:setComposerCache} = recovery;
    const [showDesk, setShowDesk] = useState(true);
    const homePlatform = useRef(null);
    const deskSession = useRef({});
    const [taskEntry, setTaskEntry] = useState(null);
    useEffect(() => { if (tab !== 'tasks') setTaskEntry(null); }, [tab]);
    const lastFill=useRef(0);
    const [focusId,setFocusId]=useState(null);
    useEffect(()=>{
      if (!focusId) return;
      if (state.selectedId!==focusId || tab!=='create') {setFocusId(null);return;}
      const escape=e=>{if(e.key==='Escape' && !e.defaultPrevented && !rootModalPortalStore.list().length) setFocusId(null);};
      window.addEventListener('keydown',escape);
      return ()=>window.removeEventListener('keydown',escape);
    },[focusId,state.selectedId,tab]);
    useEffect(() => { writeLocalVault(UNFILED_CHAT_KEY, pendingDualTurns.slice(-60)); }, [pendingDualTurns]);
    const APP_RAIL_KEY = 'cs-ddb4-app-rail-v1';
    const [railPreference, setAppRailExpanded] = useState(() => {
      try {
        const stored=typeof localStorage==='undefined'?null:localStorage.getItem(APP_RAIL_KEY);
        return stored===null?null:stored==='1';
      }
      catch { return false; }
    });
    const shellRef = useRef(null);
    const [shellWidth, setShellWidth] = useState(() => typeof window === 'undefined' ? 1200 : window.innerWidth);
    useEffect(() => {
      if (!shellRef.current || typeof ResizeObserver === 'undefined') return;
      const observer = new ResizeObserver(([entry]) => setShellWidth(entry.contentRect.width));
      observer.observe(shellRef.current);
      return () => observer.disconnect();
    }, []);
    const appRailExpanded = shellWidth > 720 && (railPreference ?? (shellWidth >= 1120));
    const toggleAppRail = () => setAppRailExpanded(() => {
      const next = !appRailExpanded;
      try { if (typeof localStorage !== 'undefined') localStorage.setItem(APP_RAIL_KEY, next ? '1' : '0'); } catch {}
      return next;
    });
    const [legacyStudio, setLegacyStudio] = useState(false);
    const [moreMenuOpen, setMoreMenuOpen] = useState(false);
    const [newMenuOpen, setNewMenuOpen] = useState(false);
    const moreMenuRef = useRef(null);
    const newMenuRef = useRef(null);
    useEffect(() => {
      if (!moreMenuOpen && !newMenuOpen) return;
      const onDown = e => {
        if (!moreMenuRef.current?.contains(e.target)) setMoreMenuOpen(false);
        if (!newMenuRef.current?.contains(e.target)) setNewMenuOpen(false);
      };
      const onKey = e => {
        if (e.key !== 'Escape') return;
        if (moreMenuOpen) moreMenuRef.current?.querySelector('button')?.focus();
        if (newMenuOpen) newMenuRef.current?.querySelector('button')?.focus();
        setMoreMenuOpen(false);
        setNewMenuOpen(false);
      };
      document.addEventListener('mousedown', onDown);
      document.addEventListener('keydown', onKey);
      return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey); };
    }, [moreMenuOpen, newMenuOpen]);
    const [finding,setFinding] = useState(false);
    const [toolRequest,requestTool]=useState(null);
    const railNav=useRef(null);
    useEffect(()=>{
      const nav=railNav.current;
      const current=nav?.querySelector('[aria-pressed=true]');
      if(!current)return;
      const box=current.getBoundingClientRect(),area=nav.getBoundingClientRect();
      if(box.left<area.left||box.right>area.right||box.top<area.top||box.bottom>area.bottom)
        current.scrollIntoView({block:'nearest',inline:'nearest'});
    },[tab,shellWidth,appRailExpanded]);
    const [settingsOpen, setSettingsOpen] = useState(false);
    const [settingsSection, setSettingsSection] = useState('text');
    const [inspireSubTab, setInspireSubTab] = useState('bank');
    const [topicRunId, setTopicRunId] = useState(null);
    const [ideaBank, setIdeaBank] = useState(() => {
      const raw = readLocalVault(IDEA_BANK_KEY, []);
      return Array.isArray(raw) ? raw.map(item => normalizeIdeaBankItem(item)) : [];
    });
    const saveIdeaBank = updater => {
      setIdeaBank(prev => {
        const next = (typeof updater === 'function' ? updater(prev) : updater).slice(0, 120);
        writeLocalVault(IDEA_BANK_KEY, next);
        return next;
      });
    };
    const addIdeaItems = rawItems => {
      const list = (Array.isArray(rawItems) ? rawItems : [rawItems]).map(it => normalizeIdeaBankItem(it));
      let added = 0;
      saveIdeaBank(prev => {
        const existingKeys = new Set(prev.map(it => `${it.platform}::${it.title.trim().toLowerCase()}`));
        const fresh = [];
        for (const it of list) {
          const k = `${it.platform}::${it.title.trim().toLowerCase()}`;
          if (existingKeys.has(k)) continue;
          existingKeys.add(k);
          fresh.push(it);
        }
        added = fresh.length;
        return [...fresh, ...prev];
      });
      if (added > 0) notify(t('ideaAddedToast', { count: added }));
      else notify(t('ideaAlreadySavedToast'), 'warn');
    };
    const updateIdeaItem = (id, patch) => {
      saveIdeaBank(prev => prev.map(it => it.id === id ? { ...it, ...patch, updatedAt: new Date().toISOString() } : it));
    };
    const removeIdeaItem = id => {
      saveIdeaBank(prev => prev.filter(it => it.id !== id));
    };
    const openInspireHub = (sub = 'bank') => {
      setInspireSubTab(sub || 'bank');
      setTab('inspire');
    };
    const openSettings = (sec = 'text') => {
      setSettingsSection(typeof sec === 'string' && ['text', 'providers', 'image', 'wechat', 'general'].includes(sec) ? sec : 'text');
      setSettingsOpen(true);
    };
    const [step, setStep] = useState('text');
    const [activeSlide, setActiveSlide] = useState(0);
    const [focusPageIndex, setFocusPageIndex] = useState(null);
    const [lightboxIndex, setLightboxIndex] = useState(null);
    const [previewCommand, setPreviewCommand] = useState(null);
    const [instruction, setInstruction] = useState('');
    const [copilotOpen, setCopilotOpen] = useState(false);
    const [copilotSide, setCopilotSide] = useState('right');
    const [copilotWidth, setCopilotWidth] = useState(332);
    const [copilotTab, setCopilotTab] = useState('chat');
    const [dualFillSeq, setDualFillSeq] = useState({ text: '', seq: 0, tab: 'chat', toggle: false });
    const useUnifiedDualChat = tab === 'create' && !legacyStudio;
    const [chatStore, setChatStore] = useState(() => {
      const saved = readLocalVault(COPILOT_CHAT_KEY, {});
      return saved && typeof saved === 'object' && !Array.isArray(saved) ? saved : {};
    });
    const [proseChatStore, setProseChatStore] = useState(() => {
      const saved = readLocalVault(PROSE_CHAT_KEY, {});
      return saved && typeof saved === 'object' && !Array.isArray(saved) ? saved : {};
    });
    const writeProseChatVault = nextStore => {
      const keys = Object.keys(nextStore);
      const bounded = keys.length > 24
        ? Object.fromEntries(keys.slice(-24).map(k => [k, nextStore[k]]))
        : nextStore;
      writeLocalVault(PROSE_CHAT_KEY, bounded);
      return bounded;
    };
    const appendProseTurn = (targetId, turn) => {
      if (!targetId || !turn) return;
      setProseChatStore(prev => {
        const cur = Array.isArray(prev[targetId]) ? prev[targetId] : [];
        return writeProseChatVault({ ...prev, [targetId]: [...cur, turn].slice(-20) });
      });
    };
    const clearProseTurns = targetId => {
      if (!targetId) return;
      setProseChatStore(prev => {
        const next = { ...prev };
        delete next[targetId];
        return writeProseChatVault(next);
      });
    };
    const [pushDraftOpen, setPushDraftOpen] = useState(false);
    const [pendingRefUrl, setPendingRefUrl] = useState(null);
    const [pendingHotspotTrigger, setPendingHotspotTrigger] = useState(null);
    const [toasts, setToasts] = useState([]);
    const [dismissStaleBackend, setDismissStaleBackend] = useState(false);
    const [activePlatform, setActivePlatform] = useState(() => {
      const saved = recovery.initial?.platform || readLocalVault(PLATFORM_KEY, 'xiaohongshu');
      return ['xiaohongshu', 'wechat'].includes(saved) ? saved : 'xiaohongshu';
    });
    const omniInputRef = useRef(null);
    const notify = (message, tone = 'ok') => {
      if (!message) return;
      const id = Date.now() + '-' + Math.random().toString(36).slice(2, 6);
      setToasts(prev => [...prev.slice(-3), { id, message, tone }]);
      setTimeout(() => setToasts(prev => prev.filter(item => item.id !== id)), 2800);
    };
    useEffect(() => model.mount(), []);
    useEffect(() => { if (state.settings && !state.connectionCatalog && !state.pending.catalog) void model.loadConnectionsCatalog(); }, [!!state.settings]);
    const entry = state.drafts[state.selectedId];
    const note = entry?.note;
    const chatScopeKey = note?.id || '__global__';
    const chatLog = Array.isArray(chatStore[chatScopeKey]) ? chatStore[chatScopeKey] : [];
    const setChatLog = updater => {
      setChatStore(prev => {
        const cur = Array.isArray(prev[chatScopeKey]) ? prev[chatScopeKey] : [];
        const nextList = (typeof updater === 'function' ? updater(cur) : updater).slice(-20);
        const nextStore = { ...prev, [chatScopeKey]: nextList };
        const keys = Object.keys(nextStore);
        if (keys.length > 24) {
          for (const k of keys.slice(0, keys.length - 24)) if (k !== chatScopeKey && k !== '__global__') delete nextStore[k];
        }
        writeLocalVault(COPILOT_CHAT_KEY, nextStore);
        return nextStore;
      });
    };
    useEffect(() => {
      const onGlobalKey = e => {
        if (e.defaultPrevented || rootModalPortalStore.list().length) return;
        if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'p') {
          if(e.isComposing)return;
          e.preventDefault(); setFinding(true); return;
        }
        if (tab === 'books') return;
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
          e.preventDefault();
          if (tab === 'create' && !legacyStudio) {
            setFocusId(null);
            setCopilotOpen(false);
            setDualFillSeq(prev => ({ text: '', seq: prev.seq + 1, tab: 'chat', toggle: true }));
          } else {
            setCopilotOpen(true);
            setCopilotTab('chat');
            setTimeout(() => omniInputRef.current?.focus(), 20);
          }
          return;
        }
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
          if (note?.id && entry?.dirty && !entry?.saving) {
            e.preventDefault();
            void model.save(note.id).then(ok => { if (ok) notify(t('toastSaved')); });
          } else if (note?.id) {
            e.preventDefault();
            notify(t('saved'));
          }
          return;
        }
      };
      window.addEventListener('keydown', onGlobalKey);
      return () => window.removeEventListener('keydown', onGlobalKey);
    }, [note?.id, entry?.dirty, entry?.saving, tab, legacyStudio]);
    useEffect(() => { setStep('text'); setActiveSlide(0); setFocusPageIndex(null); setLightboxIndex(null); }, [note?.id]);
    const autoAdoptedImageRunsRef = useRef(new Set());
    useEffect(() => {
      if (!Array.isArray(state.runs)) return;
      const seenNotes = new Set();
      for (const run of state.runs) {
        if (!['images', 'compose'].includes(run?.stage) || !run.noteId) continue;
        if (seenNotes.has(run.noteId)) continue;
        seenNotes.add(run.noteId);
        if (run.adopted || run.status !== 'completed') continue;
        if (state.pending?.['adopt:' + run.id] || autoAdoptedImageRunsRef.current.has(run.id)) continue;
        const draftEntry = state.drafts?.[run.noteId];
        if (draftEntry?.dirty || draftEntry?.saving) continue;
        autoAdoptedImageRunsRef.current.add(run.id);
        const applyFn = model.adoptAndComposeImages
          ? () => model.adoptAndComposeImages(run.id)
          : () => model.adopt?.(run.id);
        Promise.resolve(applyFn()).then(res => {
          if (res?.note || res?.adopted?.note) notify(t('toastImagesAutoApplied'));
        }).catch(() => {});
      }
    }, [state.runs, state.drafts, state.pending]);
    const relevantRuns = state.runs.filter(run => run.noteId === state.selectedId && run.stage !== 'account');
    const selectedRun = state.runDetails[previewId] || state.runs.find(run => run.id === previewId);
    const candidate = selectedRun || state.runDetails[relevantRuns[0]?.id] || relevantRuns[0];
    const accountRun = state.runDetails[accountRunId] || state.runs.find(run => run.id === accountRunId) || state.runDetails[state.runs.find(run => run.stage === 'account')?.id] || state.runs.find(run => run.stage === 'account');
    const busyCount = state.runs.filter(run => activeRun(run) || run.status === 'awaiting-confirm').length;
    const liveProseTasks = collectLiveProseTasks(state);
    const liveNovelTasks = collectLiveNovelTasks(state);
    const totalActiveCount = busyCount + liveProseTasks.length + liveNovelTasks.length;
    const [liveNow, setLiveNow] = useState(() => Date.now());
    useEffect(() => {
      if (totalActiveCount <= 0) return;
      const timer = setInterval(() => setLiveNow(Date.now()), 1000);
      return () => clearInterval(timer);
    }, [totalActiveCount > 0]);
    const globalHealth = aggregateGlobalTaskHealth({
      runs: state.runs || [],
      liveProse: liveProseTasks,
      liveNovel: liveNovelTasks,
      online: state.online !== false,
      now: liveNow,
    });
    const selectRun = id => {
      setPreviewId(id);
      setPreviewRequest(value => value + 1);
      if (!liveProseTasks.some(item => item.id === id) && !String(id || '').startsWith('novel:')) void model.readRun(id);
    };
    const start = async input => {
      const { autoConfirm = true, ...payload } = input || {};
      const run = await model.start(payload.resumeFromRunId ? payload : (['full', 'draft', 'revise', 'review', 'topics'].includes(payload.stage) ? { recipe, materials, ...payload } : payload));
      if (run) {
        if (run.stage === 'account') setAccountRunId(run.id);
        else setPreviewId(run.id);
        if (autoConfirm && run.stage === 'images' && run.status === 'awaiting-confirm') {
          void (model.confirmAndFinishImages ? model.confirmAndFinishImages(run.id) : model.confirmImages(run.id));
        }
      }
      return run;
    };
    const switchPlatform = (nextPlatform, { silent = false } = {}) => {
      const target = ['xiaohongshu', 'wechat'].includes(nextPlatform) ? nextPlatform : 'xiaohongshu';
      setActivePlatform(target);
      setDeconstructFormatId('');
      writeLocalVault(PLATFORM_KEY, target);
      if (target === 'wechat') {
        setPageCount(prev => (prev >= 3 && prev <= 9 ? prev : 3));
        setTargetLength(prev => (prev === 'auto' || prev.startsWith('wc') ? prev : 'auto'));
      } else {
        setPageCount(prev => (prev >= 3 && prev <= 9 ? prev : 4));
        setTargetLength(prev => (prev === 'auto' || !prev.startsWith('wc') ? prev : 'auto'));
      }
      if (accountId) {
        const curAcct = state.accounts.find(a => a.id === accountId);
        const curPlat = curAcct?.platform || 'xiaohongshu';
        if (curAcct && curPlat !== 'all' && curPlat !== target) setAccountId('');
      }
      if (note && (note.platform || 'xiaohongshu') !== target) {
        model.select(null);
        setPreviewId(null);
        setPreviewRequest(0);
        setPushDraftOpen(false);
      }
      const labelKey = target === 'wechat' ? 'platformWechat' : 'platformXhs';
      if (!silent) notify(t('toastSwitchedPlatform', { platform: t(labelKey) }));
    };
    const handleCopyWeChatHtml = async (targetNote = note) => {
      if (!targetNote) return false;
      const acct = state.accounts.find(a => a.id === targetNote.accountId) || null;
      const result = await copyWeChatRichHtml(targetNote, { themeId: targetNote.design?.wechatTheme, account: acct });
      notify(wechatCopyMessage(result, t), !result ? 'error' : result.kind === 'source' ? 'warn' : 'ok');
      return result;
    };
    const [adaptation, setAdaptation] = useState(null);
    const handleConvertPlatform = (source = note, target) => {
      if (!source?.body?.trim()) return false;
      const platform = target || (source.platform === 'wechat' ? 'xiaohongshu' : 'wechat');
      if (platform === source.platform) return false;
      setAdaptation({source, platform});
      return true;
    };
    const runDirectProseCreation = async ({
      platform: targetPlat = activePlatform,
      prompt = '',
      title = '',
      materials: mat = '',
      accountId: acctId = accountId,
      mode = 'write',
      targetLengthHint = '',
      voiceStyleHint = '',
      hookHint = '',
      liveSearch = liveSearchEnabled,
      sourceUrl = '',
      toastKey = null,
    } = {}) => {
      const cleanPrompt = String(prompt || '').trim();
      if (!cleanPrompt) return null;
      const isWc = targetPlat === 'wechat';
      const effectivePlat = isWc ? 'wechat' : 'xiaohongshu';
      const proseDesign = isWc
        ? { ...applyVisualStyle(null, 'apple-bento', NATIVE_TEMPLATE), aspectRatio: '2.35:1', wechatFigureRatio: '4:3', wechatTheme: 'tingfeng-vermilion' }
        : applyVisualStyle(null, 'apple-bento', NATIVE_TEMPLATE);
      const created = await model.create({
        platform: effectivePlat,
        title: String(title || '').slice(0, isWc ? 64 : 32),
        idea: cleanPrompt.slice(0, 5000),
        design: proseDesign,
        ...(acctId ? { accountId: acctId } : {}),
      });
      if (!created) return null;
      if (sourceUrl) {
        model.change(created.id, { sourceUrl });
        await model.save(created.id);
      }
      setStep('text');
      setTab('create');
      appendProseTurn(created.id, { role: 'user', mode, text: cleanPrompt });
      const res = await model.proseChat({
        noteId: created.id,
        platform: effectivePlat,
        ...(acctId ? { accountId: acctId } : {}),
        instruction: cleanPrompt,
        materials: String(mat || '').slice(0, 60000),
        targetLengthHint,
        voiceStyleHint,
        hookHint,
        liveSearch: !!liveSearch,
        mode,
      });
      if (res?.cancelled) {
        appendProseTurn(created.id, { role: 'assistant', mode: 'discuss', text: t('toastProseCancelled') });
        notify(t('toastProseCancelled'), 'warn');
        return { note: created, cancelled: true };
      }
      if (!res || res.error) {
        const msg = res?.error?.message || t('error', { message: 'failed' });
        appendProseTurn(created.id, { role: 'assistant', mode: 'discuss', text: msg });
        notify(msg, 'error');
        return { note: created, error: res?.error || { message: msg } };
      }
      if (res.mode === 'discuss') {
        appendProseTurn(created.id, { role: 'assistant', mode: 'discuss', text: res.reply || '' });
        return { note: created, reply: res.reply || '' };
      }
      model.change(created.id, {
        ...(res.title ? { title: res.title } : {}),
        body: res.body || '',
        ...(res.topics?.length ? { topics: res.topics } : {}),
        ...(isWc && res.digest ? { digest: res.digest } : {}),
        status: 'writing',
      });
      await model.save(created.id);
      appendProseTurn(created.id, {
        role: 'assistant',
        mode: 'write',
        text: t(res.truncated ? 'proseChatTruncatedSummary' : 'proseChatDoneSummary', { count: textCount(res.body || '') }),
      });
      notify(t(toastKey || 'toastProseWritten'));
      return { note: created, result: res };
    };
    const startBrief = async (stage, confirmedOutline = '', recalledBlock = '', { mode = 'write' } = {}) => {
      const isWc = activePlatform === 'wechat';
      const isXhs = !isWc;
      const hostSupportsFreeMode = !!state.settings?.capabilities?.freeCreativeMode;
      const effectivePlatform = isWc ? 'wechat' : 'xiaohongshu';
      const briefHasExplicitLength = /(\d{3,5}\s*(?:[-–—~～到至]\s*\d{3,5}\s*)?(?:多)?字|(?:\d+(?:\.\d+)?\s*)?万字|[二两三四五六七八九]\s*千\s*(?:五百)?\s*字)/i.test(brief);
      const wcTier = targetLength !== 'auto' ? WECHAT_LENGTH_TIERS.find(item => item.id === targetLength) : null;
      const wcVoice = wechatVoiceStyle !== 'auto' ? WECHAT_VOICE_STYLES.find(item => item.id === wechatVoiceStyle) : null;
      const xhsLenHint = briefHasExplicitLength || targetLength === 'auto'
        ? ''
        : (targetLength === 'deep900' ? '正文目标约900字。' : targetLength === 'long1200' ? '正文目标约1200字。' : '');
      const hookLensObj = contentHookStyle !== 'auto' ? CONTENT_HOOK_LENSES.find(item => item.id === contentHookStyle) : null;
      const hookCue = hookLensObj?.prompt || '';
      const activeAcct = state.accounts.find(a => a.id === accountId) || null;
      const memory = useWinningMemory && activeAcct ? buildAccountWinningMemory(activeAcct, state.notes) : { summaryPrompt: '' };
      const mergedMaterials = [materials.trim(), recalledBlock, memory.summaryPrompt].filter(Boolean).join('\n\n').slice(0, 60000);
      const effectivePages = Math.min(9, Math.max(3, pageCount));
      const effectiveCreativeMode = isXhs && hostSupportsFreeMode ? xhsCreativeMode : undefined;
      const hostSupportsDualVisual = !!state.settings?.capabilities?.dualVisualMode;
      const hostSupportsHybrid = !!state.settings?.capabilities?.appleBentoHybrid;
      const defaultDesign = defaultStudioAppleDesign(effectivePlatform, { useHybrid: visualMode !== 'ai-svg', hostSupportsHybrid });
      if (stage === 'topics') {
        await start({ stage, platform: effectivePlatform, brief: [brief.trim(), confirmedOutline].filter(Boolean).join('\n\n'), pageCount: effectivePages, materials: mergedMaterials, ...(hostSupportsDualVisual ? { visualMode } : {}), ...(accountId ? { accountId } : {}) });
      } else if (stage === 'full' && state.settings?.capabilities?.proseChat && !(isXhs && xhsCreativeMode === 'structured')) {
        const fullPrompt = [brief.trim(), confirmedOutline].filter(Boolean).join('\n\n');
        await runDirectProseCreation({
          platform: effectivePlatform,
          prompt: fullPrompt,
          materials: mergedMaterials,
          accountId,
          mode,
          targetLengthHint: briefHasExplicitLength ? '' : (isWc ? (wcTier?.hint || '') : xhsLenHint),
          voiceStyleHint: isWc ? (wcVoice?.prompt || '') : '',
          hookHint: hookCue,
          liveSearch: liveSearchEnabled,
        });
      } else {
        const xhsFreeFallbackPrompt = isXhs && xhsCreativeMode === 'free' && !hostSupportsFreeMode
          ? '紧扣原选题自由写作，主标题 <=20 字。'
          : '';
        const svgCue = visualMode === 'ai-svg'
          ? '【路线 B · AI 定制 SVG 视觉模式】请为每一页配图创作紧扣主题的极简高审美矢量 `<svg>` 并填入对应 page.svgArt。'
          : '';
        const finalInstruction = [xhsFreeFallbackPrompt, briefHasExplicitLength ? '' : (isWc ? (wcTier?.hint || '') : xhsLenHint), wcVoice?.prompt || '', confirmedOutline, hookCue, svgCue].filter(Boolean).join('\n\n');
        const run = await model.createAndRun({ platform: effectivePlatform, brief: brief.trim(), accountId, design: defaultDesign, pageCount: effectivePages, recipe, ...(effectiveCreativeMode ? { creativeMode: effectiveCreativeMode } : {}), ...(hostSupportsDualVisual ? { visualMode } : {}), materials: mergedMaterials, instruction: finalInstruction });
        if (run) setPreviewId(run.id);
      }
    };
    const handleGenerateFromRefs = async built => {
      if (!built?.brief) return;
      setBrief(built.brief);
      setMaterials(built.materials || '');
      const pages = Math.min(9, Math.max(3, built.pageCount || pageCount));
      setPageCount(pages);
      const wcTier = targetLength !== 'auto' ? WECHAT_LENGTH_TIERS.find(item => item.id === targetLength) : null;
      const wcVoice = wechatVoiceStyle !== 'auto' ? WECHAT_VOICE_STYLES.find(item => item.id === wechatVoiceStyle) : null;
      const activeAcct = state.accounts.find(a => a.id === accountId) || null;
      const memory = useWinningMemory && activeAcct ? buildAccountWinningMemory(activeAcct, state.notes) : { summaryPrompt: '' };
      const mergedMaterials = [built.materials || '', memory.summaryPrompt].filter(Boolean).join('\n\n').slice(0, 60000);
      if (state.settings?.capabilities?.proseChat) {
        await runDirectProseCreation({
          platform: 'wechat',
          prompt: built.brief,
          title: built.suggestedTitle || '',
          materials: mergedMaterials,
          accountId,
          targetLengthHint: wcTier?.hint || '',
          voiceStyleHint: wcVoice?.prompt || '',
          liveSearch: false,
          sourceUrl: built.sourceUrl || '',
        });
        return;
      }
      const created = await model.create({
        platform: 'wechat',
        title: built.suggestedTitle || '',
        idea: built.brief.slice(0, 5000),
        design: defaultStudioAppleDesign('wechat', { useHybrid: visualMode !== 'ai-svg', hostSupportsHybrid: !!state.settings?.capabilities?.appleBentoHybrid }),
        ...(accountId ? { accountId } : {}),
      });
      if (!created) return;
      if (built.sourceUrl) {
        model.change(created.id, { sourceUrl: built.sourceUrl });
        await model.save(created.id);
      }
      const run = await start({
        stage: 'full',
        platform: 'wechat',
        noteId: created.id,
        brief: built.brief,
        pageCount: pages,
        recipe,
        materials: mergedMaterials,
        ...(state.settings?.capabilities?.dualVisualMode ? { visualMode } : {}),
        instruction: [wcTier?.hint || '', wcVoice?.prompt || '', visualMode === 'ai-svg' ? '【路线 B · AI 定制 SVG 视觉】为封面(2.35:1)和文内配图(16:9)填写极简高审美 page.svgArt（保留完整 tingfeng-gzh 正文格式）。' : ''].filter(Boolean).join('\n\n'),
        ...(accountId ? { accountId } : {}),
      });
      if (run) { setPreviewId(run.id); setTab('create'); }
    };
    const createBlank = async () => {
      const effectivePlatform = activePlatform === 'wechat' ? 'wechat' : 'xiaohongshu';
      const {account} = deskAccounts(state.accounts, effectivePlatform, null, accountId);
      const created = await model.create({
        platform: effectivePlatform,
        design: defaultStudioAppleDesign(effectivePlatform, { useHybrid: visualMode !== 'ai-svg', hostSupportsHybrid: !!state.settings?.capabilities?.appleBentoHybrid }),
        ...(account ? { accountId: account.id } : {}),
      });
      if (created) { setPreviewId(null); setPreviewRequest(0); setTab('create'); }
    };
    const createFromUserCopy = async ({ text, aiVisualOnly = false } = {}) => {
      const raw = String(text || brief || '').trim();
      if (!raw) return;
      const hostSupportsDualVisual = !!state.settings?.capabilities?.dualVisualMode;
      const hostSupportsHybrid = !!state.settings?.capabilities?.appleBentoHybrid;
      const isWc = activePlatform === 'wechat';
      const effectivePlatform = isWc ? 'wechat' : 'xiaohongshu';
      const built = buildDraftFromUserCopy(raw, { platform: effectivePlatform, pageCount: Math.min(9, Math.max(3, pageCount)) });
      if (!built?.pages?.length) return;
      let finalBody = built.body;
      const finalPages = built.pages;
      if (isWc && built.pages.length >= 2) finalBody = autoPlaceWeChatFigures(built.body, built.pages);
      const design = defaultStudioAppleDesign(effectivePlatform, { useHybrid: visualMode !== 'ai-svg', hostSupportsHybrid });
      const created = await model.importNoteDraft({
        platform: effectivePlatform,
        title: built.title,
        ...(built.titles?.length ? { titles: built.titles } : {}),
        ...(built.digest ? { digest: built.digest } : {}),
        body: finalBody,
        topics: built.topics || [],
        pages: finalPages,
        status: 'writing',
        ...(accountId ? { accountId } : {}),
        design,
      }, { select: true });
      if (!created) return;
      setPreviewId(null);
      setPreviewRequest(0);
      setTab('create');
      setStep('images');
      if (aiVisualOnly || visualMode === 'ai-svg') {
        const wantsSvg = visualMode === 'ai-svg';
        const svgDirective = isWc
          ? '请为第 1 张头图(viewBox="0 0 1656 704"，居中 704x704 安全区)与文内配图(viewBox="0 0 1656 932")创作高定极简 SVG 写入 page.svgArt（设 template="ai-svg"），严禁破坏 tingfeng-gzh 正文结构。'
          : '请为每页创作 viewBox="0 0 1242 1656" 极简高定 SVG 写入 page.svgArt（留白 >=40%，最多3色），设 template="ai-svg"。';
        const run = await start({
          stage: 'revise',
          noteId: created.id,
          platform: effectivePlatform,
          pageCount: finalPages.length,
          ...(hostSupportsDualVisual ? { visualMode } : {}),
          ...(accountId ? { accountId } : {}),
          instruction: [
            '【严禁改写用户原文】这是用户的定稿原创文案，请 100% 保留原文标题与正文意思不改写。只做纯视觉版式与画面构图优化。',
            wantsSvg ? svgDirective : '请保持原文不动，仅为各页优化视觉 template、画面展示 copy 分行与干净无文字 imagePrompt。',
          ].join('\n\n'),
        });
        if (run) {
          setPreviewId(run.id);
          notify(t('toastBuiltFromCopyAiSvg'));
          return;
        }
      }
      if (typeof model.composeNoteLocal === 'function') {
        void model.composeNoteLocal(created.id);
        notify(t('toastBuiltFromCopyComposing', { count: finalPages.length }));
        return;
      }
      notify(t('toastBuiltFromCopy', { count: finalPages.length }));
    };
    const startArticleDeconstruct = async ({ text, formatId } = {}) => {
      const raw = String(text || brief || '').trim();
      if (!raw) return;
      const isWc = activePlatform === 'wechat';
      const isXhs = !isWc;
      const effectivePlatform = isWc ? 'wechat' : 'xiaohongshu';
      const hostSupportsFreeMode = !!state.settings?.capabilities?.freeCreativeMode;
      const hostSupportsDualVisual = !!state.settings?.capabilities?.dualVisualMode;
      const req = buildArticleDeconstructRequest(raw, {
        platform: effectivePlatform,
        formatId: formatId || deconstructFormatId,
        pageCount: Math.min(effectivePlatform === 'wechat' ? 16 : 9, Math.max(3, pageCount)),
        targetLength,
        hookLens: contentHookStyle,
        visualMode,
      });
      const activeAcct = state.accounts.find(a => a.id === accountId) || null;
      const memory = useWinningMemory && activeAcct ? buildAccountWinningMemory(activeAcct, state.notes) : { summaryPrompt: '' };
      const extraCtx = [materials.trim(), memory.summaryPrompt].filter(Boolean).join('\n\n');
      const mergedMaterials = [req.materials, extraCtx].filter(Boolean).join('\n\n').slice(0, 60000);
      if (state.settings?.capabilities?.proseChat) {
        const res = await runDirectProseCreation({
          platform: effectivePlatform,
          prompt: [req.brief, req.instruction].filter(Boolean).join('\n\n'),
          title: req.title || '',
          materials: mergedMaterials,
          accountId,
          liveSearch: false,
        });
        if (res?.note && !res?.error && !res?.cancelled) {
          notify(t('toastDeconstructStarted', { format: t(req.format.labelKey) }));
        }
        return;
      }
      const defaultDesign = defaultStudioAppleDesign(effectivePlatform, { useHybrid: visualMode !== 'ai-svg', hostSupportsHybrid: !!state.settings?.capabilities?.appleBentoHybrid });
      const run = await model.createAndRun({
        platform: effectivePlatform,
        brief: req.brief,
        title: req.title,
        accountId,
        design: defaultDesign,
        pageCount: req.pageCount,
        recipe: req.recipe,
        liveSearch: false,
        ...(isXhs && hostSupportsFreeMode ? { creativeMode: xhsCreativeMode } : {}),
        ...(hostSupportsDualVisual ? { visualMode } : {}),
        materials: mergedMaterials,
        instruction: req.instruction,
      });
      if (run) {
        setPreviewId(run.id);
        notify(t('toastDeconstructStarted', { format: t(req.format.labelKey) }));
      }
    };
    const useTopic = async (topic, run) => {
      const fullBrief = [topic.title, topic.angle, topic.audience, ...(topic.outline || [])].filter(Boolean).join('\n');
      const method = run.input?.recipe ?? recipe, sources = run.input?.materials ?? materials;
      const plat = run.input?.platform || activePlatform;
      const hostSupportsFreeMode = !!state.settings?.capabilities?.freeCreativeMode;
      setBrief(fullBrief); setRecipe(method); setMaterials(sources); setTab('create');
      if (state.settings?.capabilities?.proseChat) {
        await runDirectProseCreation({
          platform: plat,
          prompt: fullBrief,
          title: topic.title || '',
          materials: sources,
          accountId: run.accountId || '',
          liveSearch: false,
        });
        return;
      }
      const next = await model.createAndRun({
        platform: plat, brief: fullBrief, title: topic.title, accountId: run.accountId || '',
        design: defaultStudioAppleDesign(plat, { useHybrid: visualMode !== 'ai-svg', hostSupportsHybrid: !!state.settings?.capabilities?.appleBentoHybrid }),
        pageCount: run.input?.pageCount || pageCount, recipe: method,
        ...(plat === 'xiaohongshu' && hostSupportsFreeMode ? { creativeMode: xhsCreativeMode } : {}),
        ...(state.settings?.capabilities?.dualVisualMode ? { visualMode } : {}),
        materials: sources,
      });
      if (next) setPreviewId(next.id);
    };
    const fillIdeaToComposer = (item, targetAcctId = '') => {
      if (!item) return;
      const outlinePart = item.outline?.length ? `\n分镜大纲：\n${item.outline.map((o, i) => `${i + 1}. ${o}`).join('\n')}` : '';
      setBrief((item.brief || item.title) + (item.brief?.includes('分镜') ? '' : outlinePart));
      if (item.recipe) setRecipe(item.recipe);
      if (item.materials) setMaterials(item.materials);
      if (targetAcctId) setAccountId(targetAcctId);
      model.select(null);
      setPreviewId(null);
      setTab('create');
      notify(t('toastSparkFilled'));
    };
    const writeIdeaNow = async (item, targetAcctId = '', { skipMarkUsed = false } = {}) => {
      if (!item) return;
      const acctToUse = targetAcctId || accountId || '';
      const activeAcct = state.accounts.find(a => a.id === acctToUse) || null;
      const memory = useWinningMemory && activeAcct ? buildAccountWinningMemory(activeAcct, state.notes) : { summaryPrompt: '' };
      const targetPlat = item.platform || activePlatform;
      const hostSupportsFreeMode = !!state.settings?.capabilities?.freeCreativeMode;
      const mergedMaterials = [item.materials || '', memory.summaryPrompt].filter(Boolean).join('\n\n').slice(0, 60000);
      const outlinePart = item.outline?.length && !item.brief?.includes('分镜') ? `\n分镜大纲：\n${item.outline.map((o, i) => `${i + 1}. ${o}`).join('\n')}` : '';
      const fullBrief = (item.brief || item.title) + outlinePart;
      const chosenRecipe = item.recipe || recipe || 'auto';
      setBrief(fullBrief);
      setRecipe(chosenRecipe);
      if (item.materials) setMaterials(item.materials);
      if (acctToUse) setAccountId(acctToUse);
      setTab('create');
      if (state.settings?.capabilities?.proseChat) {
        const res = await runDirectProseCreation({
          platform: targetPlat,
          prompt: fullBrief,
          title: Array.from(item.title || '').slice(0, targetPlat === 'wechat' ? 32 : 20).join(''),
          materials: mergedMaterials,
          accountId: acctToUse,
          liveSearch: false,
        });
        if (res?.note?.id && !res?.error && !res?.cancelled && !skipMarkUsed) {
          updateIdeaItem(item.id, { status: 'used', noteId: res.note.id });
        }
        return;
      }
      const run = await model.createAndRun({
        platform: targetPlat,
        brief: fullBrief,
        title: Array.from(item.title || '').slice(0, targetPlat === 'wechat' ? 32 : 20).join(''),
        accountId: acctToUse,
        design: defaultStudioAppleDesign(targetPlat, { useHybrid: visualMode !== 'ai-svg', hostSupportsHybrid: !!state.settings?.capabilities?.appleBentoHybrid }),
        pageCount: Math.min(targetPlat === 'wechat' ? 16 : 9, Math.max(3, pageCount)),
        recipe: chosenRecipe,
        ...(targetPlat === 'xiaohongshu' && hostSupportsFreeMode ? { creativeMode: xhsCreativeMode } : {}),
        materials: mergedMaterials,
      });
      if (run) {
        setPreviewId(run.id);
        if (!skipMarkUsed) updateIdeaItem(item.id, { status: 'used', ...(run.noteId ? { noteId: run.noteId } : {}) });
      }
    };
    const queuedIdeaCount = ideaBank.filter(it => (it.platform || 'xiaohongshu') === activePlatform && (it.status === 'queued' || it.status === 'scheduled')).length;
    const newRun = async (run, { resume = false, overrides = null } = {}) => {
      if (resume) {
        const resumeStep = resolveResumeStep(state.runDetails[run.id] || run);
        const next = await start({
          stage: run.stage || 'full',
          resumeFromRunId: run.id,
          ...(run.noteId ? { noteId: run.noteId } : {}),
          ...(run.accountId ? { accountId: run.accountId } : {}),
        });
        if (next && resumeStep) notify(t('toastResumedRun', { step: t(writingStepKeys[resumeStep] || resumeStep) }));
        return next;
      }
      const detail = state.runDetails[run.id]?.input
        ? state.runDetails[run.id]
        : (await model.readRun(run.id))?.run;
      if (!detail || (run.stage === 'images' && !detail.input)) { notify(t('taskReadFailed')); return null; }
      return start({ ...retryRunInput(detail, overrides || {}), autoConfirm: false });
    };
    const editRunInComposer = async (run, overrides = null) => {
      if (!run) return;
      const detail = state.runDetails[run.id]?.input
        ? state.runDetails[run.id]
        : ((await model.readRun(run.id))?.run || state.runDetails[run.id] || run);
      const src = retryRunInput(detail, overrides || {});
      const targetPlat = (src.platform === 'wechat' || src.platform === 'xiaohongshu')
        ? src.platform
        : ((detail.platform === 'wechat' || detail.platform === 'xiaohongshu') ? detail.platform : null);
      if (targetPlat && targetPlat !== activePlatform) {
        switchPlatform(targetPlat, { silent: true });
      }
      const fallbackIdea = detail.noteId ? (state.notes.find(n => n.id === detail.noteId)?.idea || '') : '';
      const mergedBrief = src.brief
        ? (src.instruction && src.instruction !== src.brief ? `${src.brief}\n\n${src.instruction}` : src.brief)
        : (src.instruction || fallbackIdea || '');
      setBrief(mergedBrief);
      setMaterials(src.materials || '');
      if (detail.accountId || src.accountId) setAccountId(detail.accountId || src.accountId);
      if (src.pageCount) setPageCount(Math.min(9, Math.max(3, Number(src.pageCount) || 6)));
      if (src.recipe) setRecipe(src.recipe);
      if (src.visualMode) setVisualMode(src.visualMode);
      if (src.creativeMode) setXhsCreativeMode(src.creativeMode);
      model.select(null);
      setPreviewId(null);
      setPreviewRequest(0);
      setPushDraftOpen(false);
      setTab('create');
      notify(t('toastRunLoadedToComposer'));
    };
    const returnHome = () => {
      deskSession.current.from=null;
      setShowDesk(true);
      if (homePlatform.current) {
        setActivePlatform(homePlatform.current);
        writeLocalVault(PLATFORM_KEY, homePlatform.current);
        homePlatform.current = null;
      }
      model.select(null); setPreviewId(null); setPreviewRequest(0); setPushDraftOpen(false);
      setLegacyStudio(false); setTab('create');
    };
    const newCreation = () => {
      homePlatform.current = null;
      setComposerCache(prev => {
        const copy = {...prev};
        delete copy['new-' + creationEpoch];
        return copy;
      });
      setCreationEpoch(epoch => epoch + 1);
      setPendingDualTurns([]);
      returnHome();
    };
    const startDerivative = (nextBrief, nextAcctId = '') => {
      setBrief(nextBrief);
      if (nextAcctId) setAccountId(nextAcctId);
      newCreation();
      notify(t('toastDerivativeReady'));
    };
    const useAccountForCreation = id => {
      const targetAcct = state.accounts.find(a => a.id === id);
      if (targetAcct?.platform === 'wechat' || targetAcct?.platform === 'xiaohongshu') {
        switchPlatform(targetAcct.platform, { silent: true });
      }
      setAccountId(id); model.select(null); setPreviewId(null); setPreviewRequest(0); setTab('create');
    };
    const openCollection = (filter, scheduledAt) => {
      if(filter==='schedule'){
        deskSession.current.day=scheduledAt?.slice(0,10);
        setTab('calendar');
        return;
      }
      deskSession.current.library={filter:filter==='ready'?'ready':'all',stars:filter==='favorites',
        platformFilter:['wechat','xiaohongshu'].includes(filter)?filter:'all'};
      deskSession.current.scroll=0;
      setTab('library');
    };
    const openNoteFromAnywhere = id => {
      if(tab!=='create')deskSession.current.from=['library','calendar','analytics'].includes(tab)?{tab,id}:null;
      if (!state.selectedId && !homePlatform.current) homePlatform.current = activePlatform;
      const summaryItem = state.notes.find(n => n.id === id);
      if (summaryItem?.platform) {
        const p = ['xiaohongshu', 'wechat'].includes(summaryItem.platform) ? summaryItem.platform : 'xiaohongshu';
        setActivePlatform(p);
        writeLocalVault(PLATFORM_KEY, p);
      }
      model.select(id); setPreviewId(null); setPreviewRequest(0); setTab('create');
    };

    const pushChat = (userText, results, extra = null) => {
      setChatLog(prev => [...prev.slice(-19), { id: Date.now() + '-' + Math.random().toString(36).slice(2, 6), user: userText, results, extra }]);
      if (useUnifiedDualChat) {
        setCopilotOpen(false);
        setDualFillSeq(prev => ({ text: '', seq: prev.seq + 1, tab: 'chat', toggle: false }));
      } else {
        setCopilotOpen(true);
        setCopilotTab('chat');
      }
    };

    const fillCopilot = text => {
      if (useUnifiedDualChat) {
        setCopilotOpen(false);
        setDualFillSeq(prev => ({ text: String(text || ''), seq: prev.seq + 1, tab: 'chat', toggle: false }));
        return;
      }
      setCopilotOpen(true);
      setCopilotTab('chat');
      setInstruction(text);
      setTimeout(() => omniInputRef.current?.focus(), 30);
    };

    const runFixSuggestion = async fixPrompt => {
      const targetNoteId = note?.id || selectedRun?.noteId;
      const targetNote = note || state.drafts[targetNoteId]?.note;
      if (!targetNoteId || !fixPrompt?.trim() || state.pending.start) return;
      if (useUnifiedDualChat) {
        setCopilotOpen(false);
        setDualFillSeq(prev => ({ text: '', seq: prev.seq + 1, tab: 'chat', toggle: false }));
      } else {
        setCopilotOpen(true);
        setCopilotTab('chat');
      }
      const run = await start({ stage: 'revise', noteId: targetNoteId, instruction: fixPrompt, ...(targetNote?.accountId ? { accountId: targetNote.accountId } : {}) });
      if (run) {
        pushChat(fixPrompt.split('\n')[0].slice(0, 60), ['✓ 已按审稿意见启动 AI 精准直改（仅 1 次主调用）'], { kind: 'run-track', runId: run.id });
        if (tab === 'create') setPreviewCommand({ view: 'candidate', seq: Date.now() });
      }
    };

    const executeStudioCommand = async rawInput => {
      const raw = String(rawInput ?? instruction).trim();
      if (!raw) return;
      setInstruction('');
      const local = isEditorialDesign(note);
      const native = isNativeDesign(note);
      const actions = parseStudioCommand(raw, { note, accounts: state.accounts, catalog: state.connectionCatalog });
      const results = [];
      let extra = null;

      for (const act of actions) {
        switch (act.type) {
          case 'help':
            results.push('支持自然语言或 / 指令控制全局：换风格(/style)、本地排版(/render)、按审稿改稿(/fix)、删页(/delpage)、切模型(/model)、手机预览(/preview)、跳转页面(/goto)、删除笔记(/delete)。');
            break;
          case 'error':
            results.push('⚠ ' + act.message);
            break;
          case 'set-style': {
            if (!note) { results.push('⚠ 请先打开一篇笔记'); break; }
            const tmpl = local ? EDITORIAL_TEMPLATE : native ? NATIVE_TEMPLATE : 'editorial';
            model.change(note.id, { design: applyVisualStyle(note, act.styleId, tmpl) });
            results.push(`✓ 已切换视觉风格为「${t('style_' + act.styleId)}」`);
            break;
          }
          case 'set-mode': {
            if (!note) { results.push('⚠ 请先打开一篇笔记'); break; }
            const activeStyle = resolveVisualStyle(note);
            const tmpl = act.mode === 'editorial' ? EDITORIAL_TEMPLATE : act.mode === 'native' ? NATIVE_TEMPLATE : 'editorial';
            model.change(note.id, { design: applyVisualStyle(note, activeStyle.id, tmpl) });
            results.push(`✓ 已切换合成模式为「${act.mode === 'editorial' ? t('modeLocalBadge') : act.mode === 'native' ? t('modeNativeBadge') : t('modeClassicBadge')}」`);
            break;
          }
          case 'compose': {
            if (!note) { results.push('⚠ 请先打开一篇笔记'); break; }
            if (!note.pages.length) { results.push('⚠ 当前笔记还没有图文分镜页，可先执行 /split 或 /design'); break; }
            const targetPage = act.pageIndex !== null ? note.pages[act.pageIndex] : null;
            if (act.pageIndex !== null && !targetPage) { results.push(`⚠ 没有第 ${act.pageIndex + 1} 页`); break; }
            const run = await start({ stage: 'compose', noteId: note.id, ...(targetPage ? { pageId: targetPage.id } : {}), ...(note.accountId ? { accountId: note.accountId } : {}) });
            if (run) results.push(targetPage ? `✓ 已触发第 ${act.pageIndex + 1} 页本地排版` : '✓ 已触发整套 1242×1656 本地排版');
            break;
          }
          case 'set-layout': {
            if (!note || !note.pages.length) { results.push('⚠ 当前笔记没有图页'); break; }
            const idx = act.pageIndex !== null ? act.pageIndex : activeSlide;
            if (idx < 0 || idx >= note.pages.length) { results.push(`⚠ 页码 ${idx + 1} 超出范围`); break; }
            model.change(note.id, { pages: note.pages.map((p, i) => i === idx ? { ...p, template: act.layout } : p) });
            setTab('create');
            setStep('images');
            setActiveSlide(idx);
            results.push(`✓ 已将第 ${idx + 1} 页版式改为「${act.layout}」`);
            break;
          }
          case 'add-page': {
            if (!note) { results.push('⚠ 请先打开一篇笔记'); break; }
            const next = [...note.pages, createBlankPage(note.pages)];
            model.change(note.id, { pages: next });
            setTab('create');
            setStep('images');
            setActiveSlide(next.length - 1);
            setFocusPageIndex(next.length - 1);
            results.push(`✓ 已新增第 ${next.length} 页分镜`);
            break;
          }
          case 'delete-page': {
            if (!note || !note.pages.length) { results.push('⚠ 当前笔记没有可删除的页'); break; }
            const idx = act.pageIndex !== null ? act.pageIndex : activeSlide;
            if (idx < 0 || idx >= note.pages.length) { results.push(`⚠ 没有第 ${idx + 1} 页`); break; }
            const next = note.pages.filter((_, i) => i !== idx);
            model.change(note.id, { pages: next });
            setActiveSlide(Math.max(0, Math.min(idx, next.length - 1)));
            results.push(`✓ 已删除第 ${idx + 1} 页（剩余 ${next.length} 页）`);
            break;
          }
          case 'format-body': {
            if (!note || !note.body?.trim()) { results.push('⚠ 当前笔记正文为空'); break; }
            model.change(note.id, { body: formatBodyParagraphs(note.body) });
            setTab('create');
            setStep('text');
            results.push('✓ 已自动整理正文段落与空行节奏');
            break;
          }
          case 'split-pages': {
            if (!note || (!note.title?.trim() && !note.body?.trim())) { results.push('⚠ 请先填写标题或正文'); break; }
            const pages = splitBodyToPages(note);
            model.change(note.id, { pages });
            setTab('create');
            setStep('images');
            setActiveSlide(0);
            results.push(`✓ 已按正文自动拆分为 ${pages.length} 张分镜页`);
            break;
          }
          case 'set-title': {
            if (!note) { results.push('⚠ 请先打开一篇笔记'); break; }
            model.change(note.id, { title: act.title });
            results.push(`✓ 已将标题修改为「${act.title}」`);
            break;
          }
          case 'set-status': {
            if (!note) { results.push('⚠ 请先打开一篇笔记'); break; }
            if (act.status === 'ready' && !hasFinishedPages(note)) {
              results.push('⚠ 还有图页未生成完成，暂不能标记为「待发布」，可先执行 /render');
              break;
            }
            model.change(note.id, { status: act.status });
            results.push(`✓ 已将笔记状态切换为「${t(act.status)}」`);
            break;
          }
          case 'set-account': {
            if (!note) { results.push('⚠ 请先打开一篇笔记'); break; }
            model.change(note.id, { accountId: act.accountId || undefined });
            results.push(act.accountId ? `✓ 已绑定到账号「${act.accountName}」` : '✓ 已切换为通用模式（解绑账号）');
            break;
          }
          case 'copy-post': {
            const text = formatCopyText(note);
            if (!text) { results.push('⚠ 暂无可复制的文案'); break; }
            try { await navigator.clipboard.writeText(text); notify(t('toastCopied')); results.push('✓ 已复制完整标题、正文与话题标签'); }
            catch { results.push('⚠ 浏览器剪贴板受限，请点击顶部复制按钮'); }
            break;
          }
          case 'copy-wechat-html': {
            if (!note || !note.body?.trim()) { results.push('⚠ 请先打开一篇有正文的公众号文章'); break; }
            const result = await handleCopyWeChatHtml(note);
            results.push(wechatCopyMessage(result, t));
            break;
          }
          case 'push-wechat-draft': {
            if (!note) { results.push('⚠ 请先打开一篇公众号文章再推送草稿箱'); break; }
            if (note.platform !== 'wechat') { results.push('⚠ 当前打开的是小红书笔记，请先转换为公众号文章或切换到公众号平台'); break; }
            setTab('create');
            setPushDraftOpen(true);
            results.push('✓ 已打开公众号草稿箱推送确认面板，请核对后确认推送');
            break;
          }
          case 'fetch-reference': {
            if (!act.url) { results.push('⚠ 请提供需要解析的文章链接'); break; }
            switchPlatform('wechat', { silent: true });
            model.select(null);
            setTab('create');
            setPendingRefUrl({ url: act.url, seq: Date.now() });
            results.push(`✓ 已切换至公众号「原文拆解与二创」并开始解析链接：${act.url}`);
            break;
          }
          case 'fetch-hotspots': {
            switchPlatform('wechat', { silent: true });
            model.select(null);
            setTab('create');
            setPendingHotspotTrigger({ query: act.query || '', seq: Date.now() });
            results.push('✓ 已打开「全网热点选题雷达」并开始刷新各大平台实时热点');
            break;
          }
          case 'set-platform': {
            const dest = act.platform || (activePlatform === 'wechat' ? 'xiaohongshu' : 'wechat');
            switchPlatform(dest);
            setTab('create');
            results.push(`✓ 已切换创作平台至「${t(dest === 'wechat' ? 'platformWechat' : 'platformXhs')}」`);
            break;
          }
          case 'convert-platform': {
            if (!note) { results.push('⚠ 请先打开一篇作品再执行跨平台互转'); break; }
            const dest = act.target || (note.platform === 'wechat' ? 'xiaohongshu' : 'wechat');
            results.push(handleConvertPlatform(note,dest) ? '已打开改编预览，确认后新建草稿。' : '请检查正文和目标平台。');
            break;
          }
          case 'export-zip': {
            if (!note || !hasFinishedPages(note)) { results.push('⚠ 请先完成全部图页排版再导出 ZIP'); break; }
            const link = document.createElement('a');
            link.href = exportUrl(note.id);
            link.download = true;
            link.click();
            results.push('✓ 已触发发布 ZIP 打包下载');
            break;
          }
          case 'export-md': {
            if (!note) { results.push('⚠ 请先打开一篇笔记'); break; }
            const acctName = state.accounts.find(a => a.id === note.accountId)?.name || '';
            downloadTextFile((note.title || t('untitled')) + '.md', noteToMarkdown(note, acctName), 'text/markdown;charset=utf-8');
            notify(t('toastMarkdownExported'));
            results.push('✓ 已导出当前笔记与分镜为 Markdown (.md)');
            break;
          }
          case 'set-model': {
            const saved = await model.saveSettings({ text: { provider: act.provider, model: act.model } });
            if (saved) results.push(act.provider ? `✓ 已将文案模型切换为 ${act.provider} / ${act.model}` : '✓ 已恢复跟随 DSH 默认模型');
            else results.push('⚠ 模型切换未保存，请检查设置页配置');
            break;
          }
          case 'apply-combo': {
            const combo = MODEL_COMBO_PRESETS.find(item => item.id === act.comboId);
            if (!combo) break;
            const saved = await model.saveSettings({ text: combo.text, ...(combo.image ? { image: combo.image } : {}) });
            if (saved) results.push(`✓ 已应用搭配方案「${t('combo_' + combo.id)}」`);
            else results.push('⚠ 搭配方案未能保存，请前往设置页确认');
            break;
          }
          case 'set-preview':
            setTab('create');
            setPreviewCommand({ view: act.view, phoneMode: act.phoneMode, seq: Date.now() });
            results.push(`✓ 已切换右侧预览至「${act.phoneMode === 'feed' ? t('phoneFeedMode') : act.view === 'phone' ? t('previewPhone') : act.view === 'candidate' ? t('aiCandidate') : t('previewStoryboard')}」`);
            break;
          case 'zoom-page':
            if (note && act.pageIndex >= 0 && act.pageIndex < note.pages.length) {
              setTab('create');
              setLightboxIndex(act.pageIndex);
              results.push(`✓ 已放大查看第 ${act.pageIndex + 1} 页`);
            } else results.push(`⚠ 没有第 ${act.pageIndex + 1} 页`);
            break;
          case 'goto':
            if (act.tab === 'settings') {
              openSettings('text');
              results.push(`✓ 已打开「${t('settings')}」窗口`);
              break;
            }
            if (act.tab) setTab(act.tab);
            if (act.step) { setTab('create'); setStep(act.step); }
            results.push(`✓ 已切换至「${t(act.step || act.tab)}」`);
            break;
          case 'new-blank':
            await createBlank();
            results.push('✓ 已新建一篇空白笔记');
            break;
          case 'undo':
            if (!note) { results.push('⚠ 当前没有打开的笔记'); break; }
            results.push(model.undo(note.id) ? '✓ 已撤销上一步本地编辑' : '⚠ 当前没有可撤销的编辑记录');
            break;
          case 'redo':
            if (!note) { results.push('⚠ 当前没有打开的笔记'); break; }
            results.push(model.redo(note.id) ? '✓ 已重做上一步编辑' : '⚠ 当前没有可重做的编辑记录');
            break;
          case 'duplicate-note': {
            if (!note) { results.push('⚠ 请先打开一篇笔记'); break; }
            const copy = await model.duplicateNote(note.id);
            if (copy) { setTab('create'); results.push(`✓ 已创建副本《${copy.title}》并自动切换`); }
            else results.push('⚠ 复制笔记失败，请稍后重试');
            break;
          }
          case 'clear-runs': {
            const removed = await model.clearFinishedRuns();
            results.push(removed > 0 ? `✓ 已清理 ${removed} 条已完成/已取消的历史任务记录` : '⚠ 当前没有可清理的历史记录');
            break;
          }
          case 'add-topics': {
            if (!note) { results.push('⚠ 请先打开一篇笔记'); break; }
            const merged = [...new Set([...(note.topics || []), ...act.topics])].slice(0, 30);
            model.change(note.id, { topics: merged });
            results.push(`✓ 已添加话题：${act.topics.map(tag => '#' + tag).join(' ')}`);
            break;
          }
          case 'confirm-delete-note':
            if (!note) { results.push('⚠ 当前没有打开的笔记'); break; }
            results.push(t('copilotConfirmDeleteNote', { title: note.title || t('untitled') }));
            extra = { kind: 'confirm-delete-note', noteId: note.id, revision: note.revision, title: note.title || t('untitled') };
            break;
          case 'adopt': {
            if (!candidate || candidate.adopted) { results.push('⚠ 当前没有待采纳的 AI 候选结果'); break; }
            if (entry?.dirty) await model.save(note.id);
            const adopted = await model.adopt(candidate.id);
            results.push(adopted ? '✓ 已采纳最新 AI 候选结果' : '⚠ 无法采纳（请检查候选状态或阻塞项）');
            break;
          }
          case 'fix-all': {
            if (!note) { results.push('⚠ 请先打开一篇笔记'); break; }
            const report = candidate?.writing?.report;
            let fixPrompt = report ? buildFixInstructionFromReport(report, key => t('criterion_' + key)) : '';
            if (!fixPrompt && note.review?.issues?.length) {
              fixPrompt = '请按以下审稿问题逐项修改正文和图页：\n' + note.review.issues.map((item, i) => `${i + 1}. ${item}`).join('\n');
            }
            if (!fixPrompt) { results.push('⚠ 当前没有待修改的审稿建议，可先运行 /review'); break; }
            const run = await start({ stage: 'revise', noteId: note.id, instruction: fixPrompt, ...(note.accountId ? { accountId: note.accountId } : {}) });
            if (run) {
              setTab('create');
              setPreviewCommand({ view: 'candidate', seq: Date.now() });
              extra = { kind: 'run-track', runId: run.id };
              results.push('✓ 已汇总全部审稿建议并启动直改任务');
            }
            break;
          }
          case 'compliance-check': {
            if (!note) { results.push('⚠ 请先打开一篇笔记再执行合规与发布自查'); break; }
            const check = publishReadinessChecklist(note);
            setTab('create'); setStep('review');
            if (!check.risks.hits.length) {
              results.push(`✓ 合规雷达零风险词命中 · 发布自查已通过 ${check.passed}/${check.total} 项（已切至「审稿与发布」页查看详情）`);
            } else {
              const terms = check.risks.hits.slice(0, 5).map(h => `「${h.term}」(${h.locationLabel})`).join('、');
              results.push(`⚠ 检测到 ${check.risks.hits.length} 处风险词：${terms} · 发布自查 ${check.passed}/${check.total} 项，已在审稿页提供「AI 一键去敏感词改写」`);
            }
            break;
          }
          case 'repurpose': {
            if (!note) { results.push('⚠ 请先打开一篇笔记再进行多平台适配'); break; }
            const adapted = adaptNoteForPlatform(note, act.platform);
            const platName = t('platform_' + act.platform);
            try { await navigator.clipboard?.writeText(adapted.text); } catch {}
            notify(t('toastRepurposeCopied', { platform: platName }));
            setTab('create'); setStep('review');
            results.push(`✓ 已生成「${platName}」适配版（${adapted.charCount} 字${act.platform === 'video' ? ` · 约 ${adapted.estSeconds} 秒口播` : ''}）并复制到剪贴板；可在审稿页查看或交由 AI 深度改写`);
            break;
          }
          case 'stage': {
            if (!note) { results.push('⚠ 请先打开一篇笔记'); break; }
            const run = await start({ stage: act.stage, noteId: note.id, ...(note.accountId ? { accountId: note.accountId } : {}) });
            if (run) {
              setTab('create');
              setPreviewCommand({ view: 'candidate', seq: Date.now() });
              extra = { kind: 'run-track', runId: run.id };
              results.push(`✓ 已启动「${t(stageKey[act.stage] || act.stage)}」任务`);
            }
            break;
          }
          case 'topics':
          case 'inspire': {
            const activeAcct = state.accounts.find(a => a.id === (note?.accountId || accountId));
            const fallbackSeed = activeAcct
              ? `结合账号「${activeAcct.name}」（领域：${activeAcct.field || '效率生活'}，读者：${activeAcct.audience || '年轻职场人'}），发散 4–6 个高收藏、反常识且可落地的创意选题`
              : rollCreativeSpark().brief;
            const briefText = (act.brief && !/^(给我.*灵感|没灵感|头脑风暴|给点灵感)$/.test(act.brief.trim())) ? act.brief : (note?.idea || note?.title || brief.trim() || fallbackSeed);
            const run = await start({ stage: 'topics', brief: briefText, pageCount, ...(note?.accountId || accountId ? { accountId: note?.accountId || accountId } : {}) });
            if (run) {
              setTab('create');
              if (note) setPreviewCommand({ view: 'candidate', seq: Date.now() });
              extra = { kind: 'run-track', runId: run.id };
              notify(t('toastInspired'));
              results.push('✓ 已启动 AI 创意灵感发散，即将生成多角度高收藏切角卡片');
            }
            break;
          }
          case 'deconstruct': {
            const sample = (act.text || '').trim();
            if (sample.length >= 25) {
              const analysis = deconstructReferencePost(sample);
              results.push(`✓ 已拆解参考结构（推荐方法：${t('recipe_' + analysis.recommendedRecipe)} · ${analysis.titleFormula}）：\n` + analysis.structureSkeleton.map((s, i) => `${i + 1}. ${s}`).join('\n'));
            } else {
              newCreation();
              setComposerMode('deconstruct');
              results.push('✓ 已切换至首页「爆款拆解重构」输入框，粘贴参考正文或链接即可开始');
            }
            break;
          }
          case 'series': {
            newCreation();
            results.push('✓ 请在首页直接粘贴长文，使用「拆解重构」即可生成系列内容');
            break;
          }
          case 'open-coverlab': {
            if (!note) { results.push('⚠ 请先打开一篇笔记再在「出图」面板切换视觉风格'); break; }
            setTab('create');
            setStep('images');
            results.push('✓ 已跳转至「出图」页，可直接在「视觉风格」画廊对比精选 6 套高定样式');
            break;
          }
          case 'seo-audit': {
            if (!note) { results.push('⚠ 请先打开一篇笔记'); break; }
            const seo = analyzeXiaohongshuSeo(note);
            results.push(`✓ 搜索关键词信号自查：${seo.passed}/${seo.total} 项（核心标签 ${seo.recommendedTags.slice(0, 4).map(tag => '#' + tag).join(' ')}）`);
            break;
          }
          case 'comment-ops': {
            if (!note) { results.push('⚠ 请先打开一篇笔记'); break; }
            const acct = state.accounts.find(a => a.id === note.accountId) || null;
            const kit = buildCommentOpsKit(note, acct);
            try { await navigator.clipboard?.writeText(kit.pinned); } catch {}
            notify(t('toastCommentCopied'));
            extra = { kind: 'comment-card', pinned: kit.pinned };
            results.push('✓ 已为你生成并复制置顶引导评');
            break;
          }
          case 'brainstorm-hooks': {
            if (!note) { results.push('⚠ 请先打开一篇笔记，再为其生成标题与开头创意'); break; }
            const hookInstruction = `为当前笔记生成 5 个风格截然不同的小红书高点击备选标题（写入 titles 数组，每个 ≤20 字：涵盖反常识纠偏、数字痛点、场景代入、对比反差、懒人清单 5 种切角），并将主标题与正文开头前三行优化得更抓人、具体、零说教${act.style ? `；额外偏好：${act.style}` : ''}。保留其余正文结构与图页 ID 不变。`;
            const run = await start({ stage: 'revise', noteId: note.id, instruction: hookInstruction, ...(note.accountId ? { accountId: note.accountId } : {}) });
            if (run) {
              setTab('create');
              setPreviewCommand({ view: 'candidate', seq: Date.now() });
              extra = { kind: 'run-track', runId: run.id };
              results.push('✓ 已启动 AI 爆款标题与开头钩子创意生成（5 种不同切角）');
            }
            break;
          }
          case 'revise': {
            if (!note) { results.push('⚠ 请先打开一篇笔记'); break; }
            if (state.settings?.capabilities?.proseChat) {
              appendProseTurn(note.id, { role: 'user', mode: 'write', text: act.instruction });
              const res = await model.proseChat({
                noteId: note.id,
                platform: note.platform || 'xiaohongshu',
                ...(note.accountId ? { accountId: note.accountId } : {}),
                currentTitle: note.title || '',
                currentBody: note.body || '',
                instruction: act.instruction,
                mode: 'write',
                history: (proseChatStore[note.id] || []).slice(-12).map(it => ({ role: it.role, content: String(it.text || '').slice(0, 2000) })),
              });
              if (res?.cancelled) {
                results.push(`⚠ ${t('toastProseCancelled')}`);
              } else if (!res || res.error) {
                results.push('⚠ ' + (res?.error?.message || t('error', { message: 'failed' })));
              } else {
                model.change(note.id, {
                  ...(res.title ? { title: res.title } : {}),
                  body: res.body || note.body,
                  ...(res.topics?.length ? { topics: res.topics } : {}),
                  ...(note.platform === 'wechat' && res.digest ? { digest: res.digest } : {}),
                  status: 'writing',
                });
                await model.save(note.id);
                appendProseTurn(note.id, { role: 'assistant', mode: 'write', text: t(res.truncated ? 'proseChatTruncatedSummary' : 'proseChatDoneSummary', { count: textCount(res.body || '') }) });
                setTab('create'); setStep('text');
                results.push(`✓ 已按指令直接修改正文（${textCount(res.body || '')} 字，支持随时撤回）`);
              }
              break;
            }
            const run = await start({ stage: 'revise', noteId: note.id, instruction: act.instruction, ...(note.accountId ? { accountId: note.accountId } : {}) });
            if (run) {
              setTab('create');
              setPreviewCommand({ view: 'candidate', seq: Date.now() });
              extra = { kind: 'run-track', runId: run.id };
              results.push('✓ 已提交直改任务（仅 1 次主调用），完成后可直接点击下方按钮一键采纳');
            }
            break;
          }
          case 'create-and-run': {
            if (state.settings?.capabilities?.proseChat) {
              const res = await runDirectProseCreation({
                platform: activePlatform,
                prompt: act.brief,
                materials,
                accountId,
                liveSearch: liveSearchEnabled,
              });
              if (res?.note && !res?.error && !res?.cancelled) {
                results.push(`✓ 已直接用自由对话为你写出《${res.result?.title || res.note.title || t('untitled')}》（${textCount(res.result?.body || '')} 字）`);
              } else if (!res?.cancelled) {
                results.push('⚠ ' + (res?.error?.message || '创作未完成'));
              }
              break;
            }
            const run = await model.createAndRun({ platform: activePlatform, brief: act.brief, accountId, pageCount: Math.min(9, Math.max(3, pageCount)), recipe, materials });
            if (run) { setTab('create'); setPreviewId(run.id); extra = { kind: 'run-track', runId: run.id }; results.push(`✓ 已按你的指令新建${t(activePlatform === 'wechat' ? 'platformWechat' : 'platformXhs')}作品并启动全流程创作`); }
            break;
          }
        }
      }
      pushChat(raw, results, extra);
    };

    const isDualBleed = tab === 'create' && !legacyStudio;
    const isFullBleed = isDualBleed || tab === 'novel' || tab === 'books';
    const focused=!!focusId && focusId===note?.id && isDualBleed;
    const origin=deskSession.current.from;
    const backTab=origin && origin.id===note?.id ? origin.tab : null;
    const navigation = [
      ['create', 'create', 'deskHome'],
      ['inspire', 'inspire', 'inspire'],
      ['library', 'library', 'deskLibrary'],
      ['calendar', 'calendar', 'orgCalendar'],
      ['analytics','trend','qaDataHub'],
      ['novel', 'book', 'novelTitle'],
      ['books', 'manuscript', 'booksTitle'],
      ['accounts', 'accounts', 'accounts'],
      ['tasks', 'tasks', 'tasks'],
    ];
    const openStudioTool=tool=>{
      setNewMenuOpen(false);setMoreMenuOpen(false);
      setLegacyStudio(false);setTab('create');setFocusId(null);
      requestTool({tool});
    };
    const goTo = id => {
      setMoreMenuOpen(false);
      if(id==='create'){setNewMenuOpen(false);returnHome();return;}
      setNewMenuOpen(false);
      if (id === 'tasks') {
        void model.refresh(false);
        const firstLiveNovelId = liveNovelTasks[0] ? 'novel:' + liveNovelTasks[0].generationId : null;
        const activeRunItem = liveProseTasks[0] || (firstLiveNovelId ? { id: firstLiveNovelId } : null) || state.runs.find(r => activeRun(r) || r.status === 'awaiting-confirm');
        if (activeRunItem && (!selectedRun || !activeRun(selectedRun))) setPreviewId(activeRunItem.id);
      }
      setTab(id);
    };
    return h('main', {
      ref: shellRef,
      className: c('root') + ' ' + c('studio-silver') + ' ' + c('atmo-editorial') + ' ' + c('app-shell') + (focused?' '+c('desk-focused'):'') + (appRailExpanded ? ' ' + c('app-shell-expanded') : '') + (tab === 'create' ? ' ' + c('create-root') : '') + (isDualBleed ? ' ' + c('dual-root') : '') + (totalActiveCount > 0 ? ' ' + c('ai-active') : ''),
    }, h('style', null, CSS),
      finding && h(QuickFind,{model,state,t,onSelect:openNoteFromAnywhere,close:()=>setFinding(false),commands:[
        ...[
          ['series','qaSeries','spark','系列计划 选题 排期 planner'],
          ['shelf','qaShelf','book','智能素材库 资料 引用 收藏 sources'],
          ['style','qaStyle','studio','个人文风学习 润色 风格 style'],
          ['memory','orgMemory','bookmark','记忆 偏好 memory'],
          ['compare','qaCompare','layers','模型对比 compare'],
          ...(note?[['info','studioWorkInfo','settings','作品信息 标题 info']]:[]),
          ...(note?.body?.trim()?[['cover','coverPlanner','images','封面设计 标题 cover']]:[]),
        ].map(([tool,key,icon,alias])=>({group:'tools',name:t(key),icon,alias,run:()=>openStudioTool(tool)})),
        {group:'tools',name:t('studioStartBlank'),icon:'text',alias:'空白文档 blank',run:()=>void createBlank()},
        ...navigation.map(([id,icon,key])=>({group:'pages',name:t(key),alias:id==='analytics'?'数据复盘 指标 报表 analytics':id,icon,run:()=>goTo(id)})),
        {group:'pages',name:t('settingsTitle'),icon:'settings',run:()=>openSettings()},
        {group:'pages',name:t('dataPortabilityTitle'),alias:'备份 导入 导出 backup',icon:'download',run:()=>openSettings('general')},
      ]}),
      h('aside', { className: c('app-rail'), 'aria-label': t('studioNavigation') },
        h('div', { className: c('app-rail-top') },
          h('div', { className: c('app-rail-brand'), title: t('title') },
            h('span', { className: c('brand-icon') + ' ' + c('brand-icon-solid') }, h(Icon, { kind: 'studio', size: 16 })),
            h('span', { className: c('app-rail-label') }, t('title'),h('small',null,'QUILLAXIS 3.30.0'))),
          h('div', { className: c('studio-new-wrap'), ref: newMenuRef },
            h('button', {
              type: 'button',
              className: c('app-rail-new'),
              title: t('navNewChat'),
              'aria-label': t('navNewChat'),
              'aria-expanded': newMenuOpen,
              onClick: () => { setMoreMenuOpen(false); setNewMenuOpen(v => !v); },
            }, h(Icon, { kind: 'plus', size: 17 }), h('span', { className: c('app-rail-label') }, t(appRailExpanded?'deskNew':'navNewChat')),h('i',null,h(Icon,{kind:'down',size:14}))),
            newMenuOpen && h('div', { className: c('topbar-more-menu') + ' ' + c('app-rail-popover') },
              h('button', { type: 'button', className: c('topbar-more-item'), onClick: () => { setNewMenuOpen(false); newCreation(); } }, h(Icon, { kind: 'create', size: 14 }), t('studioNewAi')),
              h('button', { type: 'button', className: c('topbar-more-item'), onClick: () => { setNewMenuOpen(false); void createBlank(); } }, h(Icon, { kind: 'text', size: 14 }), t('studioStartBlank'))))),
        shellWidth<=720&&h('button',{type:'button',className:c('app-rail-btn')+' '+c('rail-fixed-find'),title:t('qaFind'),'aria-label':t('qaFind'),onClick:()=>setFinding(true)},h(Icon,{kind:'qaFind',size:18})),
        h('nav', { ref:railNav,className: c('app-rail-nav'), 'aria-label': t('studioNavigation') },
          shellWidth>720&&h('button',{type:'button',className:c('app-rail-btn'),title:t('qaFind')+' · Ctrl+Shift+P','aria-label':t('qaFind'),
            onClick:()=>setFinding(true)},h(Icon,{kind:'qaFind',size:18}),h('span',{className:c('app-rail-label')},t('qaFind')),h('kbd',null,'Ctrl ⇧ P')),
          ...navigation.flatMap(([id, icon, label]) => [
            (id==='create'||id==='accounts') && h('small',{key:id+'-group',className:c('desk-group')},t(id==='create'?'deskMain':'deskManage')),
            h('button', {
            key: id,
            type: 'button',
            title: t(label),
            'aria-label': t(label),
            className: c('app-rail-btn') + (tab === id ? ' ' + c('app-rail-btn-active') : ''),
            'aria-pressed': tab === id,
            onClick: () => goTo(id),
          },
            h(Icon, { kind: icon, size: 19 }),
            h('span', { className: c('app-rail-label') }, t(label)),
            id === 'tasks' && (totalActiveCount > 0 || globalHealth.light === 'red') && h('span', {
              className: c('app-rail-badge') + ' ' + c('app-rail-badge-' + globalHealth.light),
              title: `${t('trafficGlobal_' + globalHealth.reason.replace(/-/g, '_'), { count: totalActiveCount || globalHealth.awaitingConfirmCount || 1 })}${globalHealth.headlineHealth ? ' · ' + describeTaskStep(globalHealth.headlineTask, globalHealth.headlineHealth, t) : ''}`,
            }, totalActiveCount > 0 ? totalActiveCount : '!'))]),
          tab!=='create'&&note&&h('button',{type:'button',className:c('app-rail-btn')+' '+c('rail-resume'),'aria-label':t('qaContinue'),
            title:note.title||t('untitled'),onClick:()=>{setLegacyStudio(false);setTab('create');}},
            h(Icon,{kind:'back',size:16}),h('span',{className:c('app-rail-label')},t('qaContinue')))),
        h('div', { className: c('app-rail-foot') },
          h('button', {
            type: 'button',
            className: c('app-rail-btn') + (settingsOpen ? ' ' + c('app-rail-btn-active') : ''),
            'aria-expanded': settingsOpen,
            'aria-label': t('settingsTitle'),
            title: t('settingsTitle'),
            onClick: () => { setMoreMenuOpen(false); openSettings('text'); },
          }, h(Icon, { kind: 'settings', size: 18 }), h('span', { className: c('app-rail-label') }, t(appRailExpanded ? 'settingsTitle' : 'qaSettings'))),
          h('div', { className: c('app-rail-more-wrap'), ref: moreMenuRef },
            h('button', {
              type: 'button',
              className: c('app-rail-btn') + (moreMenuOpen || legacyStudio ? ' ' + c('app-rail-btn-active') : ''),
              'aria-expanded': moreMenuOpen,
              'aria-label': t('navMore'),
              title: t('navMore'),
              onClick: () => { setNewMenuOpen(false); setMoreMenuOpen(v => !v); },
            }, h(Icon, { kind: 'more', size: 18 }), h('span', { className: c('app-rail-label') }, t('navMore'))),
            moreMenuOpen && h('div', { className: c('topbar-more-menu') + ' ' + c('app-rail-popover') + ' ' + c('app-rail-popover-up') },
              h('button', { type: 'button', className: c('topbar-more-item'), onClick: () => { setMoreMenuOpen(false); setLegacyStudio(v => !v); setTab('create'); } }, h(Icon, { kind: 'studio', size: 14 }), t(legacyStudio ? 'navClassicStudioBack' : 'navLegacyStudio')),
              h('button', { type: 'button', className: c('topbar-more-item'), onClick: () => {
                setMoreMenuOpen(false);
                if (useUnifiedDualChat) {
                  setCopilotOpen(false);
                  setDualFillSeq(prev => ({ text: '', seq: prev.seq + 1, tab: 'chat', toggle: true }));
                } else setCopilotOpen(v => !v);
              } }, h(Icon, { kind: 'spark', size: 14 }), t('copilotToggleBtn')),
              h('div', { className: c('topbar-more-divider') }),
              h('button', { type: 'button', className: c('topbar-more-item'), onClick: () => { setMoreMenuOpen(false); model.flush(); ctx.layout.selectPanel(null); } }, h(Icon, { kind: 'back', size: 14 }), t('dualMoreMenuBack')))),
          shellWidth>720&&h('button', {
            type: 'button',
            className: c('app-rail-btn'),
            title: t(appRailExpanded ? 'appRailCollapse' : 'appRailExpand'),
            'aria-label': t(appRailExpanded ? 'appRailCollapse' : 'appRailExpand'),
            onClick: toggleAppRail,
          }, h(Icon, { kind: appRailExpanded ? 'left' : 'right', size: 17 }), h('span', { className: c('app-rail-label') }, t(appRailExpanded ? 'qaCollapse' : 'qaExpand'))))),
      h('div', { className: c('app-main') },
        (totalActiveCount > 0 || globalHealth.awaitingConfirmCount > 0 || globalHealth.light === 'red') && (() => {
          const hlTask = globalHealth.headlineTask;
          const hlHealth = globalHealth.headlineHealth;
          const hlCount = globalHealth.redCount || globalHealth.amberCount || globalHealth.awaitingConfirmCount || totalActiveCount || 1;
          const hlTitle = hlTask
            ? (hlTask._liveNovel
                ? ([hlTask.bookTitle, hlTask.chapterTitle || hlTask.volumeTitle].filter(Boolean).join(' · ') || t('stageNovel'))
                : hlTask._liveProse
                  ? (state.notes.find(n => n.id === hlTask.noteId)?.title || hlTask.title || t('stageProseChat'))
                  : (state.notes.find(n => n.id === hlTask.noteId)?.title || hlTask.result?.title || t(stageKey[hlTask.stage] || hlTask.stage)))
            : '';
          const hlStep = hlTask && hlHealth ? describeTaskStep(hlTask, hlHealth, t) : '';
          const hlRole = hlHealth?.isReviewStep ? t('modelRoleReview') : t('modelRoleWriting');
          const stopHeadlineTask = () => {
            if (!hlTask) return;
            if (hlTask._liveProse) void model.cancelProseTask?.(hlTask.id, hlTask.noteId);
            else if (hlTask._liveNovel) void model.cancelNovelTask?.(hlTask.bookId || hlTask.id, hlTask.generationId);
            else if (hlTask.id) void model.cancelRun?.(hlTask.id);
          };
          return h('div', { className: c('global-traffic-bar') + ' ' + c('global-traffic-' + globalHealth.light), role: 'status', 'aria-live': 'polite' },
            h('div', { className: c('global-traffic-main') },
              h(TrafficLight, { light: globalHealth.light, variant: 'tri' }),
              h(TrafficLight, { light: globalHealth.light, variant: 'pill', label: t('trafficGlobal_' + globalHealth.reason.replace(/-/g, '_'), { count: hlCount }) }),
              hlTitle && h('strong', { title: hlTitle }, hlTitle),
              hlStep && h('small', null, hlStep),
              hlHealth && hlHealth.active && h('small', null, formatDurationCompact(hlHealth.elapsedMs)),
              hlHealth && hlHealth.active && hlHealth.idleMs >= 15000 && h('small', null, `${t('taskProgressIdle')} ${formatDurationCompact(hlHealth.idleMs)}`),
              hlHealth?.activeModel && h('span', { className: c('chip') }, hlRole, ' · ', hlHealth.activeModel)),
            h('div', { className: c('global-traffic-actions') },
              globalHealth.light === 'red' && hlHealth?.active && hlTask && h(Button, { small: true, subtle: true, onClick: stopHeadlineTask }, t('taskStopStalledBtn')),
              h(Button, {
                small: true,
                subtle: true,
                onClick: () => {
                  if (hlTask?.id) selectRun(hlTask.id);
                  setTab('tasks');
                },
              }, t('taskViewProgressBtn'))));
        })(),
        state.settings?.capabilities && (!state.settings.capabilities.wechat || !state.settings.capabilities.splitReviewModel) && !dismissStaleBackend && h('div', { className: c('notice') + ' ' + c('stale-backend-banner'), role: 'status' },
          h('p', null, t('settingsHostReloadNeeded')),
          h(Button, { small: true, onClick: () => setDismissStaleBackend(true) }, t('dismiss'))),
        state.error && h('div', { className: c('global-error'), role: 'alert' }, h('p', null, state.error.code === 'writing-quality-blocked' ? t('writingBlockedHelp') : state.error.code === 'dirty-candidate' ? t('dirtyCandidate') : state.error.code === 'conflict' ? t('candidateConflict') : state.error.code === 'missing-page-draft-changed' ? t('missingImageDraftChanged') : state.error.code === 'missing-pages' ? t('noMissingImages') : !state.online ? `${t('connectionError')}${state.error?.code || state.error?.message ? `（${[state.error?.code, state.error?.message].filter(Boolean).join(': ')}）` : ''}` : t('error', { message: state.error.message })), h(Button, { small: true, onClick: () => void model.refresh(), disabled: state.loading }, t('refresh')), h(Button, { small: true, title: t('dismiss'), 'aria-label': t('dismiss'), onClick: () => model.clearError() }, h(Icon, { kind: 'close', size: 14 }))),
        h('div', { className: c('workspace-shell') + (copilotSide === 'right' ? ' ' + c('workspace-shell-right') : '') },
          copilotOpen && !useUnifiedDualChat && h(StudioCoPilotPane, {
            activePlatform, note, state, model, t, candidate,
            instruction, setInstruction, chatLog, setChatLog,
            paneTab: copilotTab, setPaneTab: setCopilotTab,
            side: copilotSide, setSide: setCopilotSide, width: copilotWidth, setWidth: setCopilotWidth,
            onClose: () => setCopilotOpen(false),
            inputRef: omniInputRef, onExecute: executeStudioCommand,
            onOpenNote: openNoteFromAnywhere, onNew: newCreation, onNotify: notify,
            onSelectRun: id => { setTab('create'); selectRun(id); setPreviewCommand({ view: 'candidate', seq: Date.now() }); },
            onAdoptRun: async id => {
              if (entry?.dirty && note) await model.save(note.id);
              await model.adopt(id);
            },
          }),
          h('div', { className: c('content') + (isFullBleed ? ' ' + c('content-bleed') : ''), 'aria-busy': state.loading },
            tab === 'create' && !legacyStudio && h(DualPaneStudio, {
              toolRequest,composerCache, setComposerCache, recoveryStatus:recovery.status, lastFill, showDesk, setShowDesk, session:deskSession,
              onHome:backTab?()=>{void model.save(note.id);setTab(backTab)}:returnHome,
              backLabel:backTab==='analytics'?'qaDataHub':backTab==='calendar'?'deskBackDay':backTab==='library'?'deskBackLibrary':'deskBack',
              focused, toggleFocus: () => setFocusId(focused ? null : note?.id),
              platform: activePlatform, onSwitchPlatform: switchPlatform, entry, state, model, t,
              accountId, setAccountId, pendingTurns: pendingDualTurns, setPendingTurns: setPendingDualTurns, creationEpoch,
              chatLog, setChatLog, dualFillSeq, onNewCreation: newCreation,
              onSelectRun: id => { setTab('create'); selectRun(id); setPreviewCommand({ view: 'candidate', seq: Date.now() }); },
              onAdoptRun: async id => {
                if (entry?.dirty && note) await model.save(note.id);
                await model.adopt(id);
              },
              onSelectNote: id => { if (id) openNoteFromAnywhere(id); else newCreation(); },
              onBlank: () => void createBlank(), onSettings: openSettings, onOpenLibrary: openCollection, onOpenTasks: (filter, id) => {
                setTaskEntry(filter ? { filter, id } : null);
                if (filter) setPreviewId(id || null);
                setTab('tasks');
              }, onNotify: notify,
              onCopyWeChatHtml: handleCopyWeChatHtml, onConvertPlatform: handleConvertPlatform, onExecuteSlash: executeStudioCommand,
              start, candidate, activeSlide, setActiveSlide, focusPageIndex, setFocusPageIndex, lightboxIndex, setLightboxIndex,
              previewRequest, previewCommand, pushDraftOpen, setPushDraftOpen, requestStudio,
              onFixSuggestion: runFixSuggestion, onFillCopilot: fillCopilot, onBrainstormHooks: () => void executeStudioCommand('/hooks'),
              onStartDerivative: startDerivative, onEditRunInComposer: editRunInComposer,
            }),
            tab === 'create' && legacyStudio && h(CreateWorkspace, {
              platform: activePlatform, onSwitchPlatform: switchPlatform, entry, state, model, t,
              composer: { brief, setBrief, accountId, setAccountId, pageCount, setPageCount, targetLength, setTargetLength, wechatVoiceStyle, setWechatVoiceStyle, contentHookStyle, setContentHookStyle, recipe, setRecipe, xhsCreativeMode, setXhsCreativeMode, visualMode, setVisualMode, liveSearchEnabled, setLiveSearchEnabled, composerMode, setComposerMode, deconstructFormatId, setDeconstructFormatId, onDeconstructArticle: opts => void startArticleDeconstruct(opts), onCreateFromCopy: opts => void createFromUserCopy(opts), materials, setMaterials, useWinningMemory, setUseWinningMemory, onStart: (stage, confirmedOutline, recalledBlock, opts) => void startBrief(stage, confirmedOutline, recalledBlock, opts) },
              candidate, start, previewRequest,
              step, setStep, activeSlide, setActiveSlide, focusPageIndex, setFocusPageIndex,
              lightboxIndex, setLightboxIndex, previewCommand,
              onFixSuggestion: runFixSuggestion, onFillCopilot: fillCopilot,
              onTopic: useTopic, onNewRun: newRun, onSettings: openSettings, onLibrary: () => setTab('library'), onNotify: notify,
              onCopyWeChatHtml: handleCopyWeChatHtml, onConvertPlatform: handleConvertPlatform,
              onGenerateFromRefs: handleGenerateFromRefs, pendingRefUrl, pendingHotspotTrigger,
              onInspire: async (seedBrief, targetRecipe) => {
                if (targetRecipe) setRecipe(targetRecipe);
                const run = await start({ stage: 'topics', platform: activePlatform, brief: seedBrief, recipe: targetRecipe || recipe, pageCount, ...(accountId ? { accountId } : {}) });
                if (run) notify(t('toastInspired'));
              },
              onBrainstormHooks: () => void executeStudioCommand('/hooks'),
              onBlank: () => void createBlank(),
              onHome: newCreation,
              onOpen: openNoteFromAnywhere,
              pushDraftOpen, setPushDraftOpen, onStartDerivative: startDerivative,
              onOpenInspireHub: openInspireHub, queuedIdeaCount, onSaveIdeas: addIdeaItems,
              proseTurns: note ? (proseChatStore[note.id] || []) : [],
              onAppendProseTurn: appendProseTurn,
              onClearProseTurns: clearProseTurns,
              onEditRunInComposer: editRunInComposer,
            }),
            tab === 'inspire' && h(InspirationHub, {
              activePlatform, onSwitchPlatform: switchPlatform, state, model, t,
              ideaBank, onAddIdeas: addIdeaItems, onUpdateIdea: updateIdeaItem, onRemoveIdea: removeIdeaItem,
              onWriteIdea: writeIdeaNow, onFillIdea: fillIdeaToComposer,
              onTopic: useTopic, onOpenNote: openNoteFromAnywhere, onNotify: notify,
              initialSubTab: inspireSubTab, accountId, setAccountId, topicRunId, setTopicRunId, start,
            }),
            tab === 'analytics' && h(AtelierPanel,{session:deskSession,standalone:true,pane:'data',state,model,t,platform:activePlatform,
              onOpenNote:openNoteFromAnywhere,close:()=>{},onPrompt:text=>{
                returnHome();setDualFillSeq(prev=>({text,seq:prev.seq+1,tab:'chat',toggle:false}));return true;
              }}),
            tab === 'calendar' && h(Organizer.Calendar,{session:deskSession,state,model,t,onOpen:openNoteFromAnywhere}),
            tab === 'library' && h(Library, { session:deskSession, activePlatform, state, model, t, onOpen: openNoteFromAnywhere, onCreate: newCreation, onBlank: () => void createBlank(), onNotify: notify }),
            tab === 'accounts' && h(Accounts, { activePlatform, state, model, t, onRun: start, candidate: accountRun, onTopic: useTopic, onNewRun: newRun, onUseAccount: useAccountForCreation, onOpenNote: openNoteFromAnywhere, onEditRunInComposer: editRunInComposer, onNotify: notify }),
            h(BooksPanel, {visible:tab === 'books', request:requestStudio, t, onSettings:openSettings}),
            h(NovelPanel, {
              visible: tab === 'novel',
              t,
              request: requestStudio,
              onSettings: openSettings,
              onNotify: notify,
              catalog: state.connectionCatalog,
              settings: state.settings,
              modelLatencies: state.modelLatencies,
              favoriteModels: state.favoriteModels,
              pending: state.pending,
              onToggleFavorite: (provId, modelId, name) => model.toggleFavoriteModel(provId, modelId, name),
              onPingProviderGroup: async (provId, modelIds, provName) => {
                const res = await model.pingProviderModels(provId, modelIds);
                if (res?.reload) notify('当前后台仍缓存着旧版插件代码，请彻底退出并重新打开 DeepSeek Harness 后再测速。', 'warn');
                else if (res?.tested > 0) notify(t('modelGroupPingDone', { name: provName || provId, online: res.online, total: (modelIds || []).length }));
                return res;
              },
              onPingModel: async (provId, modelId) => {
                const res = await model.pingModel(provId, modelId);
                if (res?.status === 'reload') notify(res.error, 'warn');
                else if (res?.status === 'offline' && res.error) notify(t('modelLatencyCheckedFail', { reason: res.error }), 'error');
                return res;
              },
              onRefreshCatalog: () => void model.loadConnectionsCatalog(),
              onSaveGlobalModel: async next => {
                const textPatch = next?.provider && next?.model
                  ? { provider: next.provider, model: next.model, ...(next.reasoningEffort ? { reasoningEffort: next.reasoningEffort } : {}) }
                  : { provider: '', model: '' };
                return await model.saveSettings({ text: textPatch });
              },
              onSaveReviewModel: async next => {
                const reviewPatch = next?.provider && next?.model
                  ? { provider: next.provider, model: next.model, ...(next.reasoningEffort ? { reasoningEffort: next.reasoningEffort } : {}) }
                  : { provider: '', model: '', ...(next?.reasoningEffort ? { reasoningEffort: next.reasoningEffort } : {}) };
                return await model.saveSettings({ review: reviewPatch });
              },
            }),
            tab === 'tasks' && h(Tasks, { state, model, t, entry: taskEntry, onSelect: selectRun, selected: previewId ? { id: previewId } : null, onTopic: useTopic, onNewRun: newRun, onFixSuggestion: runFixSuggestion, onFillCopilot: fillCopilot, onOpenNote: openNoteFromAnywhere, onOpenCreate: () => setTab('create'), onOpenNovel: () => setTab('novel'), onNotify: notify, onSaveIdeas: addIdeaItems, onEditRunInComposer: editRunInComposer }))),
        adaptation && h(AdaptPreview, { ...adaptation, accounts:state.accounts, model,t,
          close:()=>setAdaptation(null),finish:(first,count)=>{
            setAdaptation(null);
            setActivePlatform(first.platform);
            writeLocalVault(PLATFORM_KEY,first.platform);
            setAccountId(first.accountId || '');
            model.select(first.id);
            setPreviewId(null);setPreviewRequest(0);setTab('create');setStep('text');
            notify(t('platformXhs')==='小红书'?'已新建 '+count+' 篇草稿，原文已保留。':'Created '+count+' drafts. Original kept.');
          }}),
        h(SettingsModal, {
          open: settingsOpen,
          initialSection: settingsSection,
          onClose: () => setSettingsOpen(false),
          state, model, t,
          onNotify: notify,
        }),
        h(ModalPortalOutlet, { store: rootModalPortalStore }),
        h(ToastStack, { toasts, t, onDismiss: id => setToasts(prev => prev.filter(item => item.id !== id)) })));
  }
  function SafeStudio() {
    return h(StudioErrorBoundary, { t: ctx.locale.bind(PACKAGE) }, h(Studio));
  }
  ctx.slots.inject('main', () => {
    const dispose = ctx.slots.register({ name: 'main', key: PANEL }, SafeStudio);
    return () => { if (ctx.layout.panelInfo.getSnapshot().activePanelId === PANEL) ctx.layout.selectPanel(null); dispose(); };
  });
  ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({ name: 'sidebar.panellist', id: PANEL, order: 35, label: () => ctx.locale.bind(PACKAGE)('title') }, Icon));
}
