import { createNovelLaunchPanel } from './novel-launch-client.js';
import { NOVEL_GENRES, NOVEL_PLATFORMS, NOVEL_SHORT_PLATFORMS, NOVEL_SHORT_SCALES, NOVEL_SHORT_TOTAL_PRESETS, NOVEL_SHORT_VARIANT_MODES, analyzeShortStoryHook, buildShortVariantBrief, novelHasShortCanonMarker, novelInjectShortCanonMarker, novelPlanShortLength, novelPresetDefaults, novelPresetLabel, novelStripShortCanonMarker } from './novel-presets.js';
import { novelParagraphDiff } from './novel-diff.js';
import { classifyTaskHealth, formatDurationCompact } from './model.js';
import { NOVEL_COVER_STYLES, NOVEL_COVER_STYLE_IDS, NOVEL_COVER_LAYOUT_IDS, NOVEL_COVER_RATIO_IDS, resolveNovelCoverRatio, normalizeNovelCoverDraft, renderNovelCoverPreviewSvg } from './novel-cover.js';

const defaultNovelBrief = (language = 'zh', format = 'serial') => (
  format === 'short'
    ? { format: 'short', title: '', genre: '', premise: '', voice: '', language, pov: 'first', chapterCount: 4, target: language === 'en' ? 1200 : 2000, canon: '', voiceSample: '' }
    : { title: '', genre: '', premise: '', voice: '', language, pov: 'third-limited', chapterCount: 8, target: 1800, canon: '', voiceSample: '' }
);
const defaultNovelLaunch = (language, format = 'serial') => ({
  format,
  shortScale: 'standard',
  customTotal: language === 'en' ? 4800 : 8000,
  customChapterCount: 4,
  customTarget: format === 'short' ? (language === 'en' ? 1200 : 2000) : '',
  idea: '',
  platformId: format === 'short' ? 'fanqie' : 'auto',
  genreId: 'auto',
  language,
  useMarket: true,
  creativeNote: '',
});

function novelLaunchIsStaleActionError(err) {
  return /Invalid discriminator value/i.test(String(err?.message || ''));
}

const NOVEL_FORMAT_MAP_KEY = 'cs-ddb4-novel-formats-v1';

function novelReadFormatMap() {
  try {
    const raw = localStorage.getItem(NOVEL_FORMAT_MAP_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch { return {}; }
}

function novelRememberBookFormat(id, format) {
  if (!id) return;
  try {
    const map = novelReadFormatMap();
    if (format === 'short') map[id] = 'short';
    else delete map[id];
    localStorage.setItem(NOVEL_FORMAT_MAP_KEY, JSON.stringify(map));
  } catch {}
}

function novelInferBookFormat(brief, id) {
  if (brief?.format === 'short' || novelHasShortCanonMarker(brief?.canon)) return 'short';
  if (id && novelReadFormatMap()[id] === 'short') return 'short';
  return 'serial';
}

function novelHydrateBook(book) {
  if (!book?.brief) return book;
  if (novelInferBookFormat(book.brief, book.id) === 'short' && book.brief.format !== 'short') {
    return { ...book, brief: { ...book.brief, format: 'short' } };
  }
  return book;
}

function novelHydrateSummary(summary) {
  if (!summary) return summary;
  if (summary.format === 'short' || novelReadFormatMap()[summary.id] === 'short') {
    return summary.format === 'short' ? summary : { ...summary, format: 'short' };
  }
  return summary;
}

function novelLaunchIsStaleBriefError(err) {
  const msg = String(err?.message || '');
  return /Unrecognized key.*(?:launch|preset|format)|(?:launch|preset|format).*Unrecognized|brief\.target.*(?:6000|600|Too big|Too small)/i.test(msg);
}

function novelLaunchStripLegacyBrief(rawBrief) {
  if (!rawBrief || typeof rawBrief !== 'object') return rawBrief;
  const cleaned = { ...rawBrief };
  const launch = cleaned.launch;
  const wasShort = cleaned.format === 'short';
  if (wasShort) {
    cleaned.canon = novelInjectShortCanonMarker(cleaned.canon, rawBrief);
  }
  delete cleaned.launch;
  delete cleaned.preset;
  delete cleaned.format;
  if (Number(cleaned.target) > 6000) cleaned.target = 6000;
  if (Number(cleaned.target) < 600) cleaned.target = 600;
  if (launch && typeof launch === 'object') {
    const summaryLine = `【立项方向】${launch.direction || ''}｜开篇：${launch.opening || ''}｜引擎：${launch.engine || ''}`.trim();
    const existingCanon = String(cleaned.canon || '').trim();
    if (launch.engine && !existingCanon.includes(String(launch.engine).slice(0, 24))) {
      cleaned.canon = [summaryLine, existingCanon].filter(Boolean).join('\n\n').slice(0, 12000);
    }
  }
  return cleaned;
}

function novelLaunchBuildFallbackPrompt(draft, previous = []) {
  const genreKeys = Object.keys(NOVEL_GENRES);
  const platformKeys = Object.keys(NOVEL_PLATFORMS);
  const langLabel = draft.language === 'en' ? 'English' : 'Simplified Chinese';
  const lockedPlat = draft.platformId !== 'auto'
    ? `锁定 platformId="${draft.platformId}"（全部三个方向必须使用该值）`
    : `platformId 从 [${platformKeys.join(', ')}] 中按题材匹配挑选`;
  const lockedGenre = draft.genreId !== 'auto'
    ? `锁定 genreId="${draft.genreId}"（全部三个方向必须使用该值）`
    : `genreId 从 [${genreKeys.join(', ')}] 中挑选最贴合的枚举值`;
  const prevHint = Array.isArray(previous) && previous.length
    ? `\n避免重复以下已看过的方向/书名：${previous.map(p => `${p.title}（${p.engine}）`).join('；')}`
    : '';
  const prefHint = String(draft.creativeNote || '').trim()
    ? `\n作者补充偏好/禁忌：${String(draft.creativeNote).trim()}`
    : '';
  const isShort = draft.format === 'short';
  const instruction = [
    isShort
      ? `请根据以下短故事创意构思 3 个差异明显的完整短故事方向（适配番茄短故事/七猫短故事，单篇完整闭环），并仅返回一个严格合法的 JSON 对象（格式 {"options":[...]}，不要使用 markdown 代码块或额外解释文字）。`
      : `请根据以下小说创意构思 3 个差异明显的长篇写作方向，并仅返回一个严格合法的 JSON 对象（格式 {"options":[...]}，不要使用 markdown 代码块或额外解释文字）。`,
    `所有面向读者的文本字段使用 ${langLabel} 撰写。`,
    isShort
      ? `三个方向依次对应 direction: "idea-first"（贴近原创意的高能短篇）、"serial"（高完读率爆款结构：300字开篇钩子+密集冲突+中段反转+爽感闭环）、"reframe"（换一个更犀利的视角/隐藏身份/结构反转）。`
      : `三个方向依次对应 direction: "idea-first"（贴近原想法）、"serial"（适合连载追更的持续冲突引擎）、"reframe"（换一个更犀利的视角/结构切入点）。`,
    `每项必须包含且仅包含字段：`,
    `- direction: "idea-first" | "serial" | "reframe"`,
    `- genreId: ${lockedGenre}`,
    `- platformId: ${lockedPlat}`,
    `- title: 书名（不带书名号，<=60字）`,
    `- premise: 一段话讲清核心设定、主角困境与核心冲突（120-500字）`,
    `- voice: 叙事口吻与行文风格（<=200字）`,
    `- pov: "first" | "third-limited" | "third-omniscient"`,
    `- audience: 适合哪类阅读期待的读者（<=120字）`,
    isShort
      ? `- opening: 前300字黄金开篇钩子具体怎么写（<=220字）`
      : `- opening: 第一章开篇具体从什么动作/异常切入（<=220字）`,
    isShort
      ? `- engine: 全篇如何从开篇钩子推到中段反转与结局闭环（<=260字）`
      : `- engine: 故事如何写长、后续靠什么不断生出新代价与新选择（<=260字）`,
    `- tradeoff: 这种写法的取舍与注意事项（<=160字）`,
  ].join('\n');
  const materials = [
    `作者创意：${String(draft.idea || '').trim()}`,
    prefHint,
    prevHint,
    `\n可用题材参考：${genreKeys.map(k => `${k}=${NOVEL_GENRES[k].label}`).join('、')}`,
    `可用平台参考：${platformKeys.map(k => `${k}=${NOVEL_PLATFORMS[k].label}`).join('、')}`,
  ].filter(Boolean).join('\n');
  return { instruction, materials };
}

function novelLaunchParseFallback(rawText, draft) {
  const cleaned = String(rawText || '').trim().replace(/^```(?:json)?\s*\n?/i, '').replace(/(?:\r?\n)?```$/, '').trim();
  let parsed = null;
  try { parsed = JSON.parse(cleaned); } catch {}
  if (!parsed) {
    const first = cleaned.indexOf('{');
    const last = cleaned.lastIndexOf('}');
    if (first >= 0 && last > first) {
      try { parsed = JSON.parse(cleaned.slice(first, last + 1)); } catch {}
    }
  }
  if (!parsed) {
    const firstArr = cleaned.indexOf('[');
    const lastArr = cleaned.lastIndexOf(']');
    if (firstArr >= 0 && lastArr > firstArr) {
      try { parsed = JSON.parse(cleaned.slice(firstArr, lastArr + 1)); } catch {}
    }
  }
  const rawList = Array.isArray(parsed) ? parsed : Array.isArray(parsed?.options) ? parsed.options : Array.isArray(parsed?.proposals) ? parsed.proposals : [];
  const validGenres = new Set(Object.keys(NOVEL_GENRES));
  const validPlatforms = new Set(Object.keys(NOVEL_PLATFORMS));
  const validDirections = ['idea-first', 'serial', 'reframe'];
  const clamp = (val, max, fallback = '') => {
    const s = String(val ?? '').trim();
    return (s || fallback).slice(0, max);
  };
  const usedDirections = new Set();
  const proposals = rawList.slice(0, 3).map((item, idx) => {
    const src = item?.brief ? { ...item, ...item.brief, ...(item.brief.launch || {}) } : (item || {});
    let direction = validDirections.includes(src.direction) && !usedDirections.has(src.direction)
      ? src.direction
      : validDirections.find(d => !usedDirections.has(d)) || validDirections[idx % 3];
    usedDirections.add(direction);
    const platformId = draft.platformId !== 'auto'
      ? draft.platformId
      : (validPlatforms.has(src.platformId) ? src.platformId : 'fanqie');
    const genreId = draft.genreId !== 'auto'
      ? draft.genreId
      : (validGenres.has(src.genreId) ? src.genreId : 'speculative');
    const defaults = novelPresetDefaults({
      platformId,
      genreId,
      language: draft.language,
      format: draft.format || 'serial',
      shortScale: draft.shortScale || 'standard',
      customChapterCount: draft.customChapterCount,
      customTarget: draft.customTarget,
    });
    const title = clamp(src.title, 90, `方向 ${idx + 1}`).replace(/^《([^》]+)》$/, '$1');
    const premise = clamp(src.premise, 1100, clamp(draft.idea, 600));
    const voice = clamp(src.voice, 600, defaults.voice || '克制流畅的连载叙事风格');
    const pov = ['first', 'third-limited', 'third-omniscient'].includes(src.pov) ? src.pov : (defaults.pov || 'third-limited');
    return {
      brief: {
        ...defaults,
        title,
        premise,
        voice,
        canon: '',
        language: draft.language === 'en' ? 'en' : 'zh',
        pov,
        launch: {
          idea: clamp(draft.idea, 4200),
          direction,
          genreId,
          platformId,
          audience: clamp(src.audience, 240, '喜欢强设定与清晰推进感的读者'),
          opening: clamp(src.opening, 420, premise.slice(0, 140)),
          engine: clamp(src.engine, 500, '围绕核心设定代价与人物冲突层层推进'),
          tradeoff: clamp(src.tradeoff, 300, '需在前三章站稳主角处境与规则边界'),
        },
      },
      sourceLinks: [],
    };
  }).filter(p => p.brief.title && p.brief.premise);
  if (!proposals.length) throw Object.assign(new Error(), { code: 'novel-launch-fallback-failed' });
  return { proposals, sources: [], checkedAt: new Date().toISOString(), fallbackMode: 'prose-chat' };
}
function novelLaunchId() {
  const crypto = globalThis.crypto;
  if (crypto.randomUUID) return crypto.randomUUID();
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 15) | 64;
  bytes[8] = (bytes[8] & 63) | 128;
  const hex = Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join('-');
}
const novelBeatFields = ['title', 'viewpoint', 'goal', 'conflict', 'turn', 'ending'];
const novelSceneFields = ['locationTime', 'intent', 'friction', 'change'];
const novelBriefFields = ['title', 'genre', 'premise', 'voice', 'canon', 'voiceSample'];
const novelCastFields = ['name', 'desire', 'contradiction', 'arc', 'privateNeed', 'underPressure', 'speech'];
const novelChapterPageSize = 64;
const novelBibleDraft = bible => {
  if (!bible) return null;
  const { rules, ...fields } = bible;
  return { ...fields, rulesText: rules.join('\n') };
};
const novelChapterDraft = chapter => chapter ? Object.fromEntries(
  [...novelBeatFields, 'body', 'scenes'].map(field => [field, chapter[field]]),
) : null;
function novelQuoteTarget(chapterId, body, quote) {
  const start = body.indexOf(quote);
  const status = start < 0 ? 'missing' : body.indexOf(quote, start + 1) !== -1 ? 'ambiguous' : 'found';
  return { chapterId, quote, start, status };
}
const novelResumeKey = id => `cs-ddb4-novel-resume-v1:${id}`;
const novelCoverCacheKey = id => `cs-ddb4-novel-cover-v1:${id}`;
const novelChatCacheKey = id => `cs-ddb4-novel-chat-v1:${id || 'general'}`;
const novelRecoveryPrefix = (id, chapterId) => `cs-ddb4-novel-body-v1:${id}:` + (chapterId ? `${chapterId}:` : '');
const novelAutosaveDelay = 850;

function readNovelChatLocal(id) {
  try {
    const raw = readNovelLocal(novelChatCacheKey(id));
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.slice(-40) : [];
  } catch {
    return [];
  }
}

function writeNovelChatLocal(id, list) {
  const compact = Array.isArray(list) ? list.slice(-40) : [];
  return writeNovelLocal(novelChatCacheKey(id), JSON.stringify(compact));
}

function readNovelCoverLocal(id) {
  if (!id) return null;
  try {
    const raw = readNovelLocal(novelCoverCacheKey(id));
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function writeNovelCoverLocal(id, cover) {
  if (!id || !cover) return false;
  const compact = {
    title: cover.title,
    subtitle: cover.subtitle,
    author: cover.author,
    badge: cover.badge,
    styleId: cover.styleId,
    layout: cover.layout,
    ratio: cover.ratio,
    overlayOpacity: cover.overlayOpacity,
    titleScale: cover.titleScale,
    showFrame: cover.showFrame,
    artPrompt: cover.artPrompt,
    conceptNote: cover.conceptNote,
  };
  return writeNovelLocal(novelCoverCacheKey(id), JSON.stringify(compact));
}

async function renderCoverPngInBrowser(cover, artUrl = '') {
  if (typeof document === 'undefined' || typeof Image === 'undefined') {
    throw new Error('Browser canvas unavailable');
  }
  const ratioSpec = resolveNovelCoverRatio(cover?.ratio);
  const svgMarkup = renderNovelCoverPreviewSvg(cover, { artUrl });
  const svgDataUrl = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svgMarkup);
  return await new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = ratioSpec.width;
        canvas.height = ratioSpec.height;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, ratioSpec.width, ratioSpec.height);
        resolve(canvas.toDataURL('image/png'));
      } catch (err) {
        reject(err);
      }
    };
    img.onerror = () => reject(new Error('Failed to render cover SVG in browser'));
    img.src = svgDataUrl;
  });
}

function readNovelLocal(key) {
  try { return localStorage.getItem(key); } catch { return null; }
}

function writeNovelLocal(key, value) {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
    return true;
  } catch { return false; }
}

function rememberNovelBody(entry) {
  return writeNovelLocal(entry.key, JSON.stringify(entry));
}

function forgetNovelBody(entry) {
  if (entry && readNovelLocal(entry.key) === JSON.stringify(entry)) writeNovelLocal(entry.key, null);
}

function readNovelBodyDrafts(id, chapter) {
  const drafts = [];
  const prefix = novelRecoveryPrefix(id, chapter.id);
  try {
    for (let index = 0; index < localStorage.length; index++) {
      const key = localStorage.key(index);
      if (!key?.startsWith(prefix)) continue;
      let value;
      try { value = JSON.parse(localStorage.getItem(key)); } catch { continue; }
      if (value?.key !== key || typeof value.body !== 'string' || value.body.length > 24000 ||
          !Number.isSafeInteger(value.revision) || !Number.isFinite(value.updatedAt)) continue;
      if (value.body.trim() !== chapter.body) drafts.push(value);
    }
  } catch {}
  return drafts.sort((a, b) => b.updatedAt - a.updatedAt);
}

function clearNovelBodyDrafts(id) {
  const prefix = novelRecoveryPrefix(id);
  try {
    for (let index = localStorage.length - 1; index >= 0; index--) {
      const key = localStorage.key(index);
      if (key?.startsWith(prefix)) writeNovelLocal(key, null);
    }
  } catch {}
}

async function readNovelFile(file) {
  if (file.size > 14000000) throw Object.assign(new Error(), { code: 'novel-import-limit' });
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (bytes[0] === 255 && bytes[1] === 254) return new TextDecoder('utf-16le').decode(bytes);
  if (bytes[0] === 254 && bytes[1] === 255) return new TextDecoder('utf-16be').decode(bytes);
  try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes); }
  catch { return new TextDecoder('gb18030').decode(bytes); }
}

export function novelIsBusyError(err) {
  return err?.code === 'novel-busy' || /already has a generation in progress/i.test(String(err?.message || ''));
}

export function novelComputeProgress(progress) {
  return Number.isFinite(progress?.done) && Number.isFinite(progress.total) && progress.total > 0
    ? Math.min(100, Math.max(0, Math.round(progress.done / progress.total * 100))) : null;
}

export function novelFormatElapsed(ms) {
  const sec = Math.max(0, Math.floor((Number(ms) || 0) / 1000));
  const m = String(Math.floor(sec / 60)).padStart(2, '0');
  const s = String(sec % 60).padStart(2, '0');
  return `${m}:${s}`;
}

const NOVEL_MODEL_KEY = 'cs-ddb4-novel-model-v1';
const NOVEL_FOCUS_KEY = 'cs-ddb4-novel-focus-v1';

export function novelCountUnits(text, language = 'zh') {
  const s = String(text || '');
  if (!s) return 0;
  if (language === 'zh') return [...s].filter(char => /[\p{L}\p{N}]/u.test(char)).length;
  return s.match(/[\p{L}\p{N}]+(?:['’\-][\p{L}\p{N}]+)*/gu)?.length || 0;
}

export function novelReadingMinutes(units, language = 'zh') {
  const count = Number(units) || 0;
  if (count <= 0) return 0;
  return Math.max(1, Math.round(count / (language === 'zh' ? 450 : 220)));
}

export function novelLengthBudgetClient(target) {
  const safeTarget = Math.max(500, Math.round(Number(target) || 2000));
  return {
    target: safeTarget,
    min: Math.round(safeTarget * 0.75),
    max: Math.round(safeTarget * 1.25),
  };
}

export function novelLengthStatus(units, target) {
  const count = Number(units) || 0;
  const budget = novelLengthBudgetClient(target);
  if (count <= 0) return { status: 'empty', ...budget, count };
  if (count < budget.min) return { status: 'short', ...budget, count, deficit: budget.target - count };
  if (count > budget.max) return { status: 'over', ...budget, count, excess: count - budget.target };
  return { status: 'ok', ...budget, count };
}

export function novelReadSavedModel() {
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(NOVEL_MODEL_KEY) : null;
    if (!raw) return { mode: 'default', provider: '', model: '', reasoningEffort: 'auto' };
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return { mode: 'default', provider: '', model: '', reasoningEffort: 'auto' };
    const mode = parsed.mode === 'custom' && parsed.provider && parsed.model ? 'custom' : 'default';
    return {
      mode,
      provider: String(parsed.provider || ''),
      model: String(parsed.model || ''),
      reasoningEffort: String(parsed.reasoningEffort || 'auto'),
    };
  } catch {
    return { mode: 'default', provider: '', model: '', reasoningEffort: 'auto' };
  }
}

export function novelWriteSavedModel(pref) {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(NOVEL_MODEL_KEY, JSON.stringify({
      mode: pref?.mode === 'custom' && pref?.provider && pref?.model ? 'custom' : 'default',
      provider: String(pref?.provider || ''),
      model: String(pref?.model || ''),
      reasoningEffort: String(pref?.reasoningEffort || 'auto'),
    }));
  } catch {}
}

export function novelModelPayload(pref) {
  if (!pref || pref.mode !== 'custom' || !pref.provider || !pref.model) return undefined;
  return {
    provider: String(pref.provider),
    model: String(pref.model),
    ...(pref.reasoningEffort ? { reasoningEffort: String(pref.reasoningEffort) } : {}),
  };
}

export function novelBuildModelCatalog(catalog, settings, subLabel = 'Subscription') {
  const baseProviders = Array.isArray(catalog?.providers) ? catalog.providers : [];
  const rawAgents = settings?.agentProviders || settings?.providers || [];
  const fallbackSubProviders = (Array.isArray(rawAgents) ? rawAgents : [])
    .filter(p => p && p.enabled && Array.isArray(p.models) && p.models.length > 0)
    .map(p => ({
      id: 'sub:' + p.id,
      name: `${p.name} · ${p.kind === 'custom-api' ? 'API' : subLabel}`,
      subscription: true,
      models: p.models.map(m => ({ id: m, name: m })),
    }));
  const merged = [
    ...baseProviders,
    ...fallbackSubProviders.filter(sp => !baseProviders.some(cp => cp.id === sp.id)),
  ];
  return merged
    .filter(p => p && Array.isArray(p.models) && p.models.length > 0)
    .map(p => ({
      id: p.id,
      name: p.name || p.id,
      subscription: !!p.subscription,
      models: p.models.map(m => typeof m === 'string' ? { id: m, name: m } : { id: m.id, name: m.name || m.id }),
    }));
}

export function novelIsStaleModelError(err) {
  return /Unrecognized key.*model/i.test(String(err?.message || ''));
}

export function novelCountMatches(body, query) {
  const hay = String(body || '');
  const needle = String(query || '');
  if (!needle) return 0;
  let count = 0;
  let idx = 0;
  while ((idx = hay.indexOf(needle, idx)) !== -1) {
    count++;
    idx += needle.length;
  }
  return count;
}

export function novelReplaceText(body, query, replacement, mode = 'all') {
  const hay = String(body || '');
  const needle = String(query || '');
  const rep = String(replacement ?? '');
  if (!needle) return { text: hay, count: 0 };
  if (mode === 'one') {
    const idx = hay.indexOf(needle);
    if (idx === -1) return { text: hay, count: 0 };
    return { text: hay.slice(0, idx) + rep + hay.slice(idx + needle.length), count: 1 };
  }
  const parts = hay.split(needle);
  const count = Math.max(0, parts.length - 1);
  return { text: count > 0 ? parts.join(rep) : hay, count };
}

const NOVEL_FANQIE_URLS_KEY = 'cs-ddb4-fanqie-urls-v1';

export function novelSanitizeForFanqie(text) {
  let out = String(text || '').replace(/\r\n?/g, '\n');
  out = out.replace(/```[^\n]*\n?([\s\S]*?)```/g, '$1');
  out = out.replace(/^#{1,6}\s+/gm, '');
  out = out.replace(/^>\s?/gm, '');
  out = out.replace(/^[ \t]*([-*_])(?:\s*\1){2,}[ \t]*$/gm, '');
  out = out.replace(/!\[([^\]]*)\]\([^)]+\)/g, '$1');
  out = out.replace(/\[([^\]]+)\]\([^)]+\)/g, '$1');
  out = out.replace(/\*\*([^*\n]+)\*\*/g, '$1').replace(/__([^_\n]+)__/g, '$1');
  out = out.replace(/(^|[^\w*])\*([^*\n]+)\*(?=[^\w*]|$)/g, '$1$2');
  out = out.replace(/`([^`\n]+)`/g, '$1');
  out = out.split('\n').map(line => line.replace(/[ \t]+$/g, '')).join('\n');
  return out.replace(/\n{3,}/g, '\n\n').trim();
}

export function novelSplitFanqieTitle(rawTitle, fallbackNumber = 1) {
  const fallback = Math.max(1, Number(fallbackNumber) || 1);
  const raw = novelSanitizeForFanqie(rawTitle || '').replace(/\s+/g, ' ').trim();
  if (!raw) return { chapterNumber: fallback, title: '', fullHeading: `第${fallback}章` };
  const zhMatch = raw.match(/^第\s*([0-9零〇一二两三四五六七八九十百千]+)\s*[章回节]\s*[:：.\-—·\s]*([\s\S]*)$/);
  if (zhMatch) {
    const clean = (zhMatch[2] || '').trim();
    const num = /^\d+$/.test(zhMatch[1]) ? Number(zhMatch[1]) : fallback;
    return { chapterNumber: num, title: clean, fullHeading: clean ? `第${num}章 ${clean}` : `第${num}章` };
  }
  const numMatch = raw.match(/^(\d{1,5})\s*[.、:：\-—]\s*([\s\S]+)$/);
  if (numMatch) {
    const num = Math.max(1, Number(numMatch[1]) || fallback);
    const clean = numMatch[2].trim();
    return { chapterNumber: num, title: clean, fullHeading: `第${num}章 ${clean}` };
  }
  return { chapterNumber: fallback, title: raw, fullHeading: `第${fallback}章 ${raw}` };
}

export function novelReadFanqieUrl(bookId) {
  if (!bookId) return '';
  try {
    if (typeof localStorage === 'undefined') return '';
    const map = JSON.parse(localStorage.getItem(NOVEL_FANQIE_URLS_KEY) || '{}');
    return typeof map[bookId] === 'string' ? map[bookId] : '';
  } catch {
    return '';
  }
}

export function novelWriteFanqieUrl(bookId, url) {
  if (!bookId) return;
  try {
    if (typeof localStorage === 'undefined') return;
    const map = JSON.parse(localStorage.getItem(NOVEL_FANQIE_URLS_KEY) || '{}');
    if (url && String(url).trim()) map[bookId] = String(url).trim();
    else delete map[bookId];
    localStorage.setItem(NOVEL_FANQIE_URLS_KEY, JSON.stringify(map));
  } catch {}
}

function novelLatencyKey(provider, model) {
  return `${String(provider || '').trim()}::${String(model || '').trim()}`;
}

function novelFormatLatencyMs(ms) {
  if (!Number.isFinite(ms) || ms < 0) return '';
  return ms < 1000 ? `${Math.round(ms)}ms` : `${(ms / 1000).toFixed(1)}s`;
}

export function createNovelPanel({ React, h, c, Button, Icon, Field, Empty, SectionHead, downloadTextFile, assetUrl = null, compressImageFileToDataUrl = null, renderChatMarkdown = null }) {
  const { useEffect, useMemo, useRef, useState } = React;
  const NovelLaunchPanel = createNovelLaunchPanel({ React, h, c, Button, Icon, Field });
  const renderLatencyPill = (entry, t, compact = false) => {
    if (!entry || !entry.status) return null;
    if (entry.status === 'testing') {
      return h('span', { className: c('latency-pill') + ' ' + c('latency-testing') },
        h('i', { className: c('latency-dot') }),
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
    const msText = novelFormatLatencyMs(entry.latencyMs);
    const speedCls = (Number(entry.latencyMs) || 0) < 1500 ? 'latency-fast' : 'latency-slow';
    return h('span', {
      className: c('latency-pill') + ' ' + c(speedCls),
      title: t('modelLatencyCheckedOk', { latency: msText || '—' }),
    },
      h('i', { className: c('latency-dot') }),
      h('span', null, compact ? (msText || t('modelLatencyOnline')) : `${t('modelLatencyOnline')} · ${msText || '—'}`));
  };
  return function NovelPanel({ t, request, visible, onSettings, onNotify, catalog = null, settings = null, modelLatencies = {}, favoriteModels = [], pending = {}, onPingModel = null, onPingProviderGroup = null, onToggleFavorite = null, onRefreshCatalog = null, onSaveGlobalModel = null, onSaveReviewModel = null }) {
    const [books, setBooks] = useState([]);
    const [book, setBook] = useState(null);
    const [brief, setBrief] = useState(() => defaultNovelBrief(t('novelLanguageDefault')));
    const [bible, setBible] = useState(null);
    const [editingBible, setEditingBible] = useState(false);
    const [chapterId, setChapterId] = useState(null);
    const [chapter, setChapter] = useState(null);
    const [chapterDraft, setChapterDraft] = useState(null);
    const [volumeId, setVolumeId] = useState(null);
    const [volumeForm, setVolumeForm] = useState(null);
    const [chapterQuery, setChapterQuery] = useState('');
    const [chapterPage, setChapterPage] = useState(0);
    const [memoryKind, setMemoryKind] = useState('facts');
    const [memoryQuery, setMemoryQuery] = useState('');
    const [memoryOffset, setMemoryOffset] = useState(0);
    const [memoryPage, setMemoryPage] = useState(null);
    const [referenceJump, setReferenceJump] = useState(null);
    const [pinForm, setPinForm] = useState(null);
    const [tab, setTab] = useState('brief');
    const [creating, setCreating] = useState(false);
    const [launch, setLaunch] = useState(() => defaultNovelLaunch(t('novelLanguageDefault')));
    const [launchResult, setLaunchResult] = useState(null);
    const [launchHistory, setLaunchHistory] = useState([]);
    const [trialRound, setTrialRound] = useState(0);
    const [libraryFilter, setLibraryFilter] = useState('all');
    const [briefTotalInput, setBriefTotalInput] = useState(null);
    const [variantMenuOpen, setVariantMenuOpen] = useState(false);
    const [shortPreviewBody, setShortPreviewBody] = useState('');
    const [shortPreviewLoading, setShortPreviewLoading] = useState(false);
    const [shortPackage, setShortPackage] = useState(null);
    const [shortPackageBusy, setShortPackageBusy] = useState(false);
    const [autoWriteState, setAutoWriteState] = useState(null);
    const autoWriteStopRef = useRef(false);
    const [importDraft, setImportDraft] = useState(null);
    const [importOpen, setImportOpen] = useState(false);
    const [candidate, setCandidate] = useState(null);
    const [checkpoint, setCheckpoint] = useState(null);
    const [candidateRefresh, refreshCandidate] = useState(0);
    const [bodyRecoveries, setBodyRecoveries] = useState([]);
    const [bodyBackupFailed, setBodyBackupFailed] = useState(false);
    const [bodySaveFailed, setBodySaveFailed] = useState(false);
    const [bodyComposing, setBodyComposing] = useState(false);
    const [busy, setBusy] = useState(null);
    const [error, setError] = useState(null);
    const [loadCount, setLoadCount] = useState(0);
    const [loaded, setLoaded] = useState(false);
    const [phase, setPhase] = useState(null);
    const [progress, setProgress] = useState(null);
    const [work, setWork] = useState(null);
    const [workMeta, setWorkMeta] = useState(null);
    const [pendingAttach, setPendingAttach] = useState(null);
    const [, setPhaseTick] = useState(0);
    const [novelModel, setNovelModel] = useState(() => novelReadSavedModel());
    const [modelMenuOpen, setModelMenuOpen] = useState(false);
    const [modelMenuRole, setModelMenuRole] = useState('text');
    const [modelSearch, setModelSearch] = useState('');
    const [onlineOnlyFilter, setOnlineOnlyFilter] = useState(false);
    const [expandedModelProviders, setExpandedModelProviders] = useState(() => ({}));
    const [findOpen, setFindOpen] = useState(false);
    const [findQuery, setFindQuery] = useState('');
    const [replaceQuery, setReplaceQuery] = useState('');
    const [fanqieOpen, setFanqieOpen] = useState(false);
    const [fanqieUrl, setFanqieUrl] = useState('');
    const [fanqieStatus, setFanqieStatus] = useState(null);
    const [fanqieAutoSave, setFanqieAutoSave] = useState(true);
    const [fanqieFeedback, setFanqieFeedback] = useState(null);
    const [fanqieBusy, setFanqieBusy] = useState('');
    const [fanqiePreview, setFanqiePreview] = useState(false);
    const [focusMode, setFocusMode] = useState(() => {
      try { return typeof localStorage !== 'undefined' && localStorage.getItem(NOVEL_FOCUS_KEY) === '1'; }
      catch { return false; }
    });
    const [compareCandidate, setCompareCandidate] = useState(false);
    const [selectedChanges, setSelectedChanges] = useState(() => new Set());
    const [candidateQuote, setCandidateQuote] = useState('');
    const [confirmDeleteBook, setConfirmDeleteBook] = useState(false);
    const [mobileDetail, setMobileDetail] = useState(false);
    const [coverDraft, setCoverDraft] = useState(() => normalizeNovelCoverDraft(null, {}, t('novelLanguageDefault')));
    const [coverView, setCoverView] = useState('live');
    const [coverBusy, setCoverBusy] = useState('');
    const [coverConfirmArt, setCoverConfirmArt] = useState(false);
    const [localCoverPng, setLocalCoverPng] = useState(null);
    const [localCoverArt, setLocalCoverArt] = useState(null);
    const coverFileInputRef = useRef(null);
    const [chatOpen, setChatOpen] = useState(false);
    const [chatMessages, setChatMessages] = useState(() => readNovelChatLocal(null));
    const [chatInput, setChatInput] = useState('');
    const [chatSending, setChatSending] = useState(false);
    const [chatError, setChatError] = useState(null);
    const chatAbortRef = useRef(null);
    const chatListRef = useRef(null);
    const chatInputRef = useRef(null);
    const runningAction = useRef(false);
    const activeField = useRef(null);
    const launchField = useRef(null);
    const modelMenuRef = useRef(null);
    const pollLifetime = useRef(null);
    const parkedNewBook = useRef(null);
    const candidateRead = useRef(null);
    const candidatePanel = useRef(null);
    const checkpointPreview = useRef(null);
    const candidateMark = useRef(null);
    const bodyEdit = useRef(null);
    const recoveredBody = useRef(null);
    const manuscriptField = useRef(null);
    const chapterPlan = useRef(null);
    const canonDetails = useRef(null);
    const chapters = book?.chapters || [];
    const volume = book?.volumes.find(item => item.id === volumeId) || book?.volumes[0];
    const chapterRows = chapters.flatMap((item, index) => item.volumeId === volume?.id &&
      (String(index + 1) + ' ' + item.title).toLowerCase().includes(chapterQuery.trim().toLowerCase()) ? [{ item, number: index + 1 }] : []);
    const visibleChapters = chapterRows.slice(chapterPage * novelChapterPageSize, (chapterPage + 1) * novelChapterPageSize);
    const chapterMeta = chapters.find(item => item.id === chapterId);
    const chapterPosition = chapters.findIndex(item => item.id === chapterId);
    const prevChapter = chapterPosition > 0 ? chapters[chapterPosition - 1] : null;
    const nextChapter = chapterPosition >= 0 && chapterPosition < chapters.length - 1 ? chapters[chapterPosition + 1] : null;
    const chapterUnits = novelCountUnits(chapterDraft?.body || '', brief.language);
    const chapterParagraphs = chapterDraft?.body?.trim() ? chapterDraft.body.trim().split(/\n+/).filter(line => line.trim()).length : 0;
    const priorGaps = chapterPosition > 0 ? chapters.slice(0, chapterPosition).filter(item => item.hasBody && !item.indexed).length : 0;
    const manuscriptUnits = chapters.reduce((total, item) => total + item.units, 0);
    const briefDirty = !!book && JSON.stringify(book.brief) !== JSON.stringify(brief);
    const bibleDirty = !!book && JSON.stringify(novelBibleDraft(book.bible)) !== JSON.stringify(bible);
    const chapterBodyDirty = !!chapter && chapterDraft.body.trim() !== chapter.body;
    const chapterPlanDirty = !!chapter && (
      novelBeatFields.some(field => chapter[field] !== chapterDraft[field]) ||
      JSON.stringify(chapter.scenes) !== JSON.stringify(chapterDraft.scenes)
    );
    const chapterDirty = chapterBodyDirty || chapterPlanDirty;
    const launching = creating && tab === 'launch';
    const isShortBook = (book?.brief?.format || brief.format) === 'short';
    const visibleBooks = libraryFilter === 'all'
      ? books
      : books.filter(item => (item.format || 'serial') === libraryFilter);
    const coverComparable = value => {
      if (!value) return '';
      const norm = normalizeNovelCoverDraft(value, book || { brief }, t('novelLanguageDefault'));
      return JSON.stringify({
        title: norm.title,
        subtitle: norm.subtitle,
        author: norm.author,
        badge: norm.badge,
        styleId: norm.styleId,
        layout: norm.layout,
        ratio: norm.ratio,
        overlayOpacity: norm.overlayOpacity,
        titleScale: norm.titleScale,
        showFrame: norm.showFrame,
        artPrompt: norm.artPrompt,
        conceptNote: norm.conceptNote,
        artSource: norm.artSource,
        artAssetId: norm.artAssetId || '',
      });
    };
    const coverDirty = !!book && !!book.cover && coverComparable(coverDraft) !== coverComparable(book.cover);
    const dirty = briefDirty || bibleDirty || chapterDirty || coverDirty || (creating && (!!importDraft || !!launch.idea.trim() || novelBriefFields.some(name => brief[name]?.trim())));
    const parked = parkedNewBook.current;
    const parkedDirty = !!parked && (!!parked.importDraft || !!launch.idea.trim() || novelBriefFields.some(name => parked.brief[name]?.trim()));

    useEffect(() => {
      if (visible && launching) launchField.current?.focus();
    }, [visible, launching]);

    useEffect(() => {
      if (!visible || loaded) return;
      let disposed = false;
      setError(null);
      request({ action: 'novel.list' }).then(value => {
        if (disposed) return;
        setBooks(value.books.map(novelHydrateSummary));
        setLoaded(true);
      }).catch(failure => {
        if (!disposed) setError(failure);
      });
      return () => { disposed = true; };
    }, [visible, loaded, loadCount, request]);

    useEffect(() => {
      if (!visible || !loaded || busy || runningAction.current) return;
      let disposed = false;
      request({ action: 'novel.list' }).then(value => {
        if (!disposed && value?.books) setBooks(value.books.map(novelHydrateSummary));
      }).catch(() => {});
      if (book && !work) {
        request({ action: 'novel.read', id: book.id, ...(chapterId ? { chapterId } : {}) }).then(res => {
          if (disposed || !res?.activeGeneration?.generationId) return;
          setPendingAttach({ book: res.book || book, activeGeneration: res.activeGeneration });
        }).catch(() => {});
      }
      return () => { disposed = true; };
    }, [visible, loaded]);

    useEffect(() => {
      if (!phase) return;
      const timer = setInterval(() => setPhaseTick(n => n + 1), 1000);
      return () => clearInterval(timer);
    }, [phase]);

    useEffect(() => {
      if (!modelMenuOpen) {
        setModelSearch('');
        setOnlineOnlyFilter(false);
        return;
      }
      const onDown = event => {
        if (modelMenuRef.current && !modelMenuRef.current.contains(event.target)) setModelMenuOpen(false);
      };
      const onKey = event => {
        if (event.key === 'Escape') setModelMenuOpen(false);
      };
      window.addEventListener('pointerdown', onDown);
      window.addEventListener('keydown', onKey);
      return () => {
        window.removeEventListener('pointerdown', onDown);
        window.removeEventListener('keydown', onKey);
      };
    }, [modelMenuOpen]);

    useEffect(() => () => pollLifetime.current?.abort(), []);
    const candidateGeneration = candidate?.generationId;
    useEffect(() => {
      setCompareCandidate(false);
      setSelectedChanges(new Set());
      setCandidateQuote('');
    }, [candidateGeneration, candidate?.result?.body]);
    useEffect(() => {
      if (visible && candidateQuote && !compareCandidate) candidateMark.current?.scrollIntoView({ block: 'nearest' });
    }, [visible, candidateQuote, compareCandidate]);
    useEffect(() => {
      setConfirmDeleteBook(false);
      setVariantMenuOpen(false);
      setShortPackage(null);
      setShortPreviewBody('');
      setFanqieOpen(false);
      setFanqieFeedback(null);
      setFanqiePreview(false);
      setCoverView('live');
      setCoverConfirmArt(false);
      setLocalCoverPng(prev => (prev?.bookId === book?.id ? prev : null));
      setLocalCoverArt(prev => (prev?.bookId === book?.id ? prev : null));
      chatAbortRef.current?.abort();
      setChatSending(false);
      setChatError(null);
      setChatMessages(readNovelChatLocal(book?.id || null));
    }, [book?.id]);
    useEffect(() => () => chatAbortRef.current?.abort(), []);
    useEffect(() => {
      if (chatOpen && chatListRef.current) {
        chatListRef.current.scrollTop = chatListRef.current.scrollHeight;
      }
    }, [chatOpen, chatMessages.length, chatSending]);
    useEffect(() => {
      setFindOpen(false);
      setFanqieFeedback(null);
    }, [chapterId]);
    const openedId = book?.id;
    const openedRevision = book?.revision;
    useEffect(() => {
      if (!visible || tab !== 'short-preview' || !openedId) return;
      let cancelled = false;
      setShortPreviewLoading(true);
      request({ action: 'novel.export', id: openedId, format: 'short-txt' })
        .catch(err => novelLaunchIsStaleActionError(err) ? request({ action: 'novel.export', id: openedId, format: 'txt' }) : Promise.reject(err))
        .then(res => {
          if (cancelled) return;
          const raw = String(res?.content || '').trim();
          const titlePrefix = String(book?.brief?.title || '').trim();
          const stripped = titlePrefix && raw.startsWith(titlePrefix)
            ? raw.slice(titlePrefix.length).replace(/^\n+/, '')
            : raw;
          setShortPreviewBody(stripped);
        })
        .catch(() => { if (!cancelled) setShortPreviewBody(''); })
        .finally(() => { if (!cancelled) setShortPreviewLoading(false); });
      return () => { cancelled = true; };
    }, [visible, tab, openedId, openedRevision, request]);
    const candidateTab = ['brief', 'volume', 'chapter'].includes(tab) ? tab : null;
    const candidateChapterId = candidateTab === 'chapter' ? chapterId : null;
    const candidateVolumeId = candidateTab === 'volume' ? volume?.id : null;
    useEffect(() => {
      if (!visible || !openedId || !candidateTab || (candidateTab === 'chapter' && !candidateChapterId)) return;
      const controller = new AbortController();
      candidateRead.current = controller;
      const target = candidateChapterId ? { chapterId: candidateChapterId } : candidateVolumeId ? { volumeId: candidateVolumeId } : {};
      request({ action: 'novel.candidate.read', id: openedId, ...target }, controller.signal).then(value => {
        if (controller.signal.aborted) return;
        setCandidate(value.candidate);
        setCheckpoint(value.checkpoint ?? null);
      }).catch(failure => {
        if (!controller.signal.aborted && !novelLaunchIsStaleActionError(failure)) setError(failure);
      });
      return () => controller.abort();
    }, [visible, openedId, candidateTab, candidateChapterId, candidateVolumeId, candidateRefresh, request]);
    useEffect(() => {
      if (!visible || tab !== 'memory' || !openedId) return;
      const controller = new AbortController();
      setMemoryPage(null);
      const timer = setTimeout(() => {
        request({ action: 'novel.memory', id: openedId, kind: memoryKind, query: memoryQuery, offset: memoryOffset }, controller.signal)
          .then(result => { if (!controller.signal.aborted) setMemoryPage({ ...result, kind: memoryKind }); })
          .catch(failure => {
            if (controller.signal.aborted) return;
            setMemoryPage({ kind: memoryKind, failed: true });
            setError(failure);
          });
      }, 180);
      return () => { clearTimeout(timer); controller.abort(); };
    }, [visible, tab, openedId, openedRevision, memoryKind, memoryQuery, memoryOffset, request]);

    useEffect(() => {
      if (!visible || busy || tab !== 'chapter' || !referenceJump || referenceJump.chapterId !== chapterId) return;
      if (referenceJump.plan && chapterPlan.current) {
        chapterPlan.current.open = true;
        chapterPlan.current.querySelector('summary')?.focus();
      } else if (referenceJump.status === 'found' && manuscriptField.current) {
        const field = manuscriptField.current;
        field.focus();
        field.setSelectionRange(referenceJump.start, referenceJump.start + referenceJump.quote.length);
        field.scrollTop = field.scrollHeight * referenceJump.start / Math.max(1, field.value.length) - field.clientHeight / 3;
      }
    }, [visible, busy, tab, chapterId, referenceJump]);

    useEffect(() => {
      if (!dirty && !parkedDirty) return;
      const keepEdits = event => { event.preventDefault(); event.returnValue = ''; };
      window.addEventListener('beforeunload', keepEdits);
      return () => window.removeEventListener('beforeunload', keepEdits);
    }, [dirty, parkedDirty]);

    const execute = async (status, operation) => {
      if (runningAction.current) return;
      runningAction.current = true;
      setBusy(status);
      setError(null);
      try { await operation(); }
      catch (failure) {
        if (failure.code === 'novel-cancelled') onNotify?.(t('novelStopped'));
        else setError(failure);
      } finally {
        runningAction.current = false;
        setBusy(null);
      }
    };
    const remember = next => {
      const hydrated = novelHydrateBook(next);
      const summary = {
        id: hydrated.id, title: hydrated.brief.title, genre: hydrated.brief.genre, updatedAt: hydrated.updatedAt,
        format: novelInferBookFormat(hydrated.brief, hydrated.id),
        drafted: hydrated.chapters.filter(item => item.hasBody).length, chapterCount: hydrated.chapters.length,
        volumes: hydrated.volumes.length, units: hydrated.chapters.reduce((total, item) => total + item.units, 0),
        ...(hydrated.cover?.assetId ? { coverAssetId: hydrated.cover.assetId } : {}),
      };
      setBooks(list => {
        const prev = list.find(item => item.id === hydrated.id);
        return [{ ...summary, ...(prev?.activeGeneration ? { activeGeneration: prev.activeGeneration } : {}) }, ...list.filter(item => item.id !== hydrated.id)];
      });
    };
    const useBook = (rawNext, active = null) => {
      const next = novelHydrateBook(rawNext);
      setBook(next);
      setBrief(next.brief);
      setBible(novelBibleDraft(next.bible));
      setCoverDraft(normalizeNovelCoverDraft(next.cover || readNovelCoverLocal(next.id), next, t('novelLanguageDefault')));
      setChapterId(active?.id || null);
      setChapter(active);
      setChapterDraft(novelChapterDraft(active));
      setReferenceJump(null);
      bodyEdit.current = null;
      recoveredBody.current = null;
      setBodySaveFailed(false);
      setBodyBackupFailed(false);
      setBodyComposing(false);
      setBodyRecoveries(active ? readNovelBodyDrafts(next.id, active) : []);
      if (active) writeNovelLocal(novelResumeKey(next.id), active.id);
      const nextVolume = next.chapters.find(item => item.id === active?.id)?.volumeId;
      const selectedVolume = nextVolume || (book?.id === next.id && next.volumes.some(item => item.id === volumeId) ? volumeId : next.volumes[0]?.id);
      if (selectedVolume !== volumeId) {
        setVolumeId(selectedVolume);
        setChapterQuery('');
      }
      if (active) {
        const volChapters = next.chapters.filter(item => item.volumeId === selectedVolume);
        const posInVolume = volChapters.findIndex(item => item.id === active.id);
        if (posInVolume >= 0) setChapterPage(Math.floor(posInVolume / novelChapterPageSize));
      } else if (selectedVolume !== volumeId) {
        setChapterPage(0);
      }
      remember(next);
    };
    const requestBriefSafe = async (payload, signal) => {
      const cleanSerialBrief = raw => {
        if (!raw || raw.format === 'short' || !novelHasShortCanonMarker(raw.canon)) return raw;
        return { ...raw, canon: novelStripShortCanonMarker(raw.canon) };
      };
      let normalizedPayload = payload;
      if (payload?.brief) normalizedPayload = { ...payload, brief: cleanSerialBrief(payload.brief) };
      else if (payload?.patch?.kind === 'brief' && payload.patch.brief) {
        normalizedPayload = { ...payload, patch: { ...payload.patch, brief: cleanSerialBrief(payload.patch.brief) } };
      }
      const wantedBrief = normalizedPayload?.brief || (normalizedPayload?.patch?.kind === 'brief' ? normalizedPayload.patch.brief : null);
      const wantedFormat = wantedBrief?.format;
      const finalizeBriefResponse = res => {
        if (!res?.book?.id) return res;
        if (wantedFormat === 'short') {
          novelRememberBookFormat(res.book.id, 'short');
          return { ...res, book: { ...res.book, brief: { ...res.book.brief, format: 'short' } } };
        }
        if (wantedFormat === 'serial') {
          novelRememberBookFormat(res.book.id, 'serial');
          return res;
        }
        return { ...res, book: novelHydrateBook(res.book) };
      };
      try {
        return finalizeBriefResponse(await request(normalizedPayload, signal));
      } catch (err) {
        if (!novelLaunchIsStaleBriefError(err)) throw err;
        if (normalizedPayload?.brief) {
          return finalizeBriefResponse(await request({ ...normalizedPayload, brief: novelLaunchStripLegacyBrief(normalizedPayload.brief) }, signal));
        }
        if (normalizedPayload?.patch?.kind === 'brief' && normalizedPayload.patch.brief) {
          return finalizeBriefResponse(await request({
            ...normalizedPayload,
            patch: { ...normalizedPayload.patch, brief: novelLaunchStripLegacyBrief(normalizedPayload.patch.brief) },
          }, signal));
        }
        throw err;
      }
    };
    const persist = (source, patch) => requestBriefSafe({ action: 'novel.update', id: source.id, revision: source.revision, patch });
    const finishBodySave = (saved, adopted) => {
      forgetNovelBody(recoveredBody.current);
      recoveredBody.current = null;
      const entry = bodyEdit.current;
      if (!entry || entry.body.trim() === adopted.body) {
        forgetNovelBody(entry);
        bodyEdit.current = null;
        setBodyBackupFailed(false);
      } else {
        bodyEdit.current = { ...entry, revision: saved.revision };
        setBodyBackupFailed(!rememberNovelBody(bodyEdit.current));
      }
      setBodySaveFailed(false);
      setBodyRecoveries(readNovelBodyDrafts(saved.id, adopted).filter(item => item.key !== bodyEdit.current?.key));
    };
    const autoSaveBody = () => void execute('autosave', async () => {
      try {
        const { book: saved, chapter: adopted } = await persist(book, {
          kind: 'chapter', chapterId, patch: { body: chapterDraft.body },
        });
        finishBodySave(saved, adopted);
        setBook(saved);
        setChapter(adopted);
        remember(saved);
      } catch (failure) {
        setBodySaveFailed(true);
        throw failure;
      }
    });
    useEffect(() => {
      if (!chapterBodyDirty || busy || bodySaveFailed || bodyComposing) return;
      const timer = setTimeout(autoSaveBody, novelAutosaveDelay);
      return () => clearTimeout(timer);
    }, [chapterBodyDirty, chapterDraft?.body, chapterId, openedId, openedRevision, busy, bodySaveFailed, bodyComposing]);

    const saveEdits = async () => {
      if (!book) {
        if (!brief.title.trim()) throw Object.assign(new Error(), { code: 'novel-title-required' });
        const { book: created, chapter: imported } = await requestBriefSafe(importDraft
          ? { action: 'novel.import', brief, manuscript: importDraft.manuscript }
          : { action: 'novel.create', brief });
        useBook(created, imported);
        if (imported) setTab('chapter');
        parkedNewBook.current = null;
        setCreating(false);
        setImportDraft(null);
        setImportOpen(false);
        setLaunch(defaultNovelLaunch(t('novelLanguageDefault')));
        setLaunchResult(null);
        return created;
      }
      let current = book;
      if (briefDirty) {
        if (!brief.title.trim()) throw Object.assign(new Error(), { code: 'novel-title-required' });
        const { book: saved } = await persist(current, { kind: 'brief', brief });
        const hydrated = novelHydrateBook(saved);
        current = hydrated;
        setBook(hydrated);
        setBrief(hydrated.brief);
        remember(hydrated);
      }
      if (bibleDirty && bible) {
        const { rulesText, ...fields } = bible;
        const rules = rulesText.split(/\r?\n/).map(value => value.trim()).filter(Boolean);
        const { book: saved } = await persist(current, { kind: 'bible', bible: { ...fields, rules } });
        current = saved;
        setBook(saved);
        setBible(novelBibleDraft(saved.bible));
        remember(saved);
      }
      if (chapterDirty) {
        const { book: saved, chapter: adopted } = await persist(current, { kind: 'chapter', chapterId, patch: chapterDraft });
        current = saved;
        finishBodySave(saved, adopted);
        useBook(saved, adopted);
      }
      if (coverDirty && current) {
        const cleanCover = normalizeNovelCoverDraft(coverDraft, current, t('novelLanguageDefault'));
        writeNovelCoverLocal(current.id, cleanCover);
        try {
          const { book: saved } = await persist(current, { kind: 'cover', cover: cleanCover });
          current = saved;
          setBook(saved);
          setCoverDraft(normalizeNovelCoverDraft(saved.cover, saved, t('novelLanguageDefault')));
          remember(saved);
        } catch (err) {
          if (!novelLaunchIsStaleActionError(err)) throw err;
        }
      }
      return current;
    };
    const loadBook = id => void execute('load', async () => {
      if (creating) parkedNewBook.current = { brief, tab, importDraft, importOpen };
      else if (dirty) await saveEdits();
      const remembered = readNovelLocal(novelResumeKey(id));
      const result = await request({ action: 'novel.read', id, ...(remembered ? { chapterId: remembered } : {}) }).catch(failure => {
        if (!remembered || failure.code !== 'not-found') throw failure;
        writeNovelLocal(novelResumeKey(id), null);
        return request({ action: 'novel.read', id });
      });
      const resumeId = result.book.chapters.find(item => !item.hasBody)?.id || result.book.chapters.at(-1)?.id;
      const { book: next, chapter: resume, activeGeneration } = !result.chapter && resumeId
        ? await request({ action: 'novel.read', id, chapterId: resumeId }) : result;
      useBook(next, resume);
      setCreating(false);
      setImportDraft(null);
      setImportOpen(false);
      setEditingBible(false);
      setCandidate(null);
      refreshCandidate(value => value + 1);
      setVolumeForm(null);
      setPinForm(null);
      setMemoryOffset(0);
      setMemoryQuery('');
      setMobileDetail(true);
      setTab(resume ? 'chapter' : 'brief');
      if (activeGeneration?.generationId) setPendingAttach({ book: next, activeGeneration });
    });
    const startNew = (initialFormat) => void execute('load', async () => {
      if (book && dirty) await saveEdits();
      const explicitFormat = initialFormat === 'short' || initialFormat === 'serial' ? initialFormat : null;
      if (creating && !explicitFormat) { setMobileDetail(true); return; }
      setBook(null);
      setBible(null);
      setEditingBible(false);
      setChapterId(null);
      setChapter(null);
      setChapterDraft(null);
      setCandidate(null);
      const pending = explicitFormat ? null : parkedNewBook.current;
      parkedNewBook.current = null;
      const fmt = explicitFormat || 'serial';
      setBrief(pending?.brief || defaultNovelBrief(t('novelLanguageDefault'), fmt));
      if (explicitFormat) {
        setLaunch(defaultNovelLaunch(t('novelLanguageDefault'), fmt));
        setLaunchResult(null);
        setLaunchHistory([]);
        setTrialRound(0);
      }
      setImportDraft(pending?.importDraft || null);
      setImportOpen(pending?.importOpen || false);
      setCreating(true);
      setTab(pending?.tab || 'launch');
      setMobileDetail(true);
    });
    const cancelNew = () => {
      parkedNewBook.current = null;
      setCreating(false);
      setImportDraft(null);
      setImportOpen(false);
      setLaunch(defaultNovelLaunch(t('novelLanguageDefault')));
      setLaunchResult(null);
      setBrief(defaultNovelBrief(t('novelLanguageDefault')));
      setMobileDetail(false);
      setError(null);
    };
    const openShortPreview = () => void execute('save', async () => {
      if (dirty) await saveEdits();
      setTab('short-preview');
      setMobileDetail(true);
    });
    const openChapter = (id, { quote, plan } = {}) => void execute('save', async () => {
      const saved = await saveEdits();
      const { book: next, chapter: target, activeGeneration } = await request({ action: 'novel.read', id: saved.id, chapterId: id });
      if (id !== chapterId) setCandidate(null);
      useBook(next, target);
      setTab('chapter');
      setMobileDetail(true);
      if (quote) setReferenceJump(novelQuoteTarget(id, target.body, quote));
      else if (plan) setReferenceJump({ chapterId: id, plan: true });
      if (activeGeneration?.generationId) setPendingAttach({ book: next, activeGeneration });
    });
    const appendChapter = () => void execute('save', async () => {
      const saved = await saveEdits();
      const target = volume?.id || saved.volumes[0].id;
      const boundary = saved.volumes.findIndex(item => item.id === target);
      const earlier = new Set(saved.volumes.slice(0, boundary + 1).map(item => item.id));
      const number = saved.chapters.filter(item => earlier.has(item.volumeId)).length + 1;
      const { book: next, chapter: added } = await persist(saved, { kind: 'append', volumeId: target, title: t('novelChapterNumber', { number }) });
      useBook(next, added);
      setTab('chapter');
      setCandidate(null);
    });
    const pickImport = file => void execute('load', async () => {
      if (!file) { setImportDraft(null); return; }
      const manuscript = await readNovelFile(file);
      if (!manuscript.trim()) throw Object.assign(new Error(), { code: 'novel-import-empty' });
      if (manuscript.length > 3500000) throw Object.assign(new Error(), { code: 'novel-import-limit' });
      const title = file.name.replace(/\.(?:txt|md|markdown)$/i, '').trim().slice(0, 160);
      setBrief(current => current.title.trim() ? current : { ...current, title });
      setImportDraft({ name: file.name, manuscript });
    });
    const watchGeneration = async (activeWork, meta, after, existingController) => {
      const step = meta?.step || meta?.phase || 'draft';
      const startedAt = Number(meta?.startedAt) || Date.now();
      const initialPhase = meta?.phase || step;
      const controller = existingController || new AbortController();
      pollLifetime.current = controller;
      setPhase(initialPhase);
      setProgress(meta?.progress || null);
      setWork(activeWork);
      setWorkMeta({ ...meta, step, startedAt });
      setBooks(list => list.map(item => item.id === activeWork.id
        ? { ...item, activeGeneration: { id: activeWork.id, generationId: activeWork.generationId, step, phase: initialPhase, startedAt, ...(meta?.progress ? { progress: meta.progress } : {}) } }
        : item));
      try {
        while (!controller.signal.aborted) {
          const status = await request({ action: 'novel.status', ...activeWork }, controller.signal);
          if (status.status === 'failed') throw Object.assign(new Error(status.error.message), { code: status.error.code });
          if (status.status === 'completed') return status;
          if (status.status !== 'running') throw new Error(t('novelRequestFailed'));
          setPhase(status.phase);
          setProgress(status.progress || null);
          setWorkMeta(prev => prev ? {
            ...prev,
            phase: status.phase,
            ...(status.updatedAt ? { updatedAt: status.updatedAt } : {}),
            ...(status.phaseStartedAt ? { phaseStartedAt: status.phaseStartedAt } : {}),
            ...(status.provider ? { provider: status.provider } : {}),
            ...(status.model ? { model: status.model } : {}),
            ...(status.activeRole ? { activeRole: status.activeRole } : {}),
            ...(status.progress ? { progress: status.progress } : {}),
          } : prev);
          if (status.checkpoint) setCheckpoint(current => current?.generationId === status.checkpoint.generationId &&
            current.next === status.checkpoint.next && current.body === status.checkpoint.body ? current : status.checkpoint);
          setBooks(list => list.map(item => item.id === activeWork.id && item.activeGeneration
            ? {
                ...item,
                activeGeneration: {
                  ...item.activeGeneration,
                  phase: status.phase,
                  ...(status.updatedAt ? { updatedAt: status.updatedAt } : {}),
                  ...(status.phaseStartedAt ? { phaseStartedAt: status.phaseStartedAt } : {}),
                  ...(status.provider ? { provider: status.provider } : {}),
                  ...(status.model ? { model: status.model } : {}),
                  ...(status.activeRole ? { activeRole: status.activeRole } : {}),
                  ...(status.progress ? { progress: status.progress } : {}),
                },
              }
            : item));
          await new Promise(resolve => setTimeout(resolve, 900));
        }
      } finally {
        if (after && !controller.signal.aborted) await after(controller.signal).catch(() => {});
        if (pollLifetime.current === controller) pollLifetime.current = null;
        setWork(null);
        setWorkMeta(null);
        setPhase(null);
        setProgress(null);
        if (meta?.chapterId && !controller.signal.aborted) refreshCandidate(value => value + 1);
        setBooks(list => list.map(item => {
          if (item.id !== activeWork.id || !item.activeGeneration) return item;
          const { activeGeneration: _drop, ...rest } = item;
          return rest;
        }));
      }
    };
    const pollGeneration = async (payload, initialPhase, after, meta = {}) => {
      const controller = new AbortController();
      pollLifetime.current = controller;
      const step = meta.step || payload.step || initialPhase;
      const startedAt = Date.now();
      setPhase(initialPhase);
      setWorkMeta({ ...meta, step, startedAt });
      try {
        const { generationId } = await request(payload, controller.signal);
        if (controller.signal.aborted) return null;
        return await watchGeneration({ id: payload.id, generationId }, { ...meta, step, phase: initialPhase, startedAt }, after, controller);
      } finally {
        if (pollLifetime.current === controller) {
          pollLifetime.current = null;
          setWork(null);
          setWorkMeta(null);
          setPhase(null);
          setProgress(null);
        }
      }
    };
    const applyGenerationResult = async (step, status, targetBookId, targetChapterId, targetVolumeId) => {
      if (!status) return;
      if (step === 'index-volume') {
        const { indexed, blocked } = status.result;
        onNotify?.(blocked ? t('novelIndexBlocked', { indexed, blocked }) : t('novelIndexed', { count: indexed }));
        return;
      }
      if (step === 'outline' || step === 'volume-outline') {
        candidateRead.current?.abort();
        setCandidate({ step, result: status.result, revision: status.revision, generationId: status.generationId, volumeId: targetVolumeId || volume?.id, id: targetBookId });
        setTab(step === 'outline' ? 'brief' : 'volume');
        return;
      }
      if (targetChapterId && targetChapterId !== chapterId) {
        if (dirty && status.generationId) return;
        try {
          const { book: latest, chapter: target } = await request({ action: 'novel.read', id: targetBookId, chapterId: targetChapterId });
          useBook(latest, target);
        } catch {}
      }
      if (targetChapterId) setTab('chapter');
      candidateRead.current?.abort();
      setCandidate({ step, result: status.result, revision: status.revision, generationId: status.generationId, chapterId: targetChapterId, id: targetBookId });
    };
    const reattachGeneration = (targetBook, activeGen) => {
      if (!targetBook?.id || !activeGen?.generationId || runningAction.current) return;
      const activeStep = activeGen.step || activeGen.phase || 'draft';
      void execute('generate', async () => {
        const status = await watchGeneration(
          { id: targetBook.id, generationId: activeGen.generationId },
          activeGen,
          activeStep === 'index-volume' ? async signal => {
            if (dirty) return;
            const { book: latest, chapter: current } = await request({
              action: 'novel.read', id: targetBook.id, ...(chapterId ? { chapterId } : {}),
            }, signal);
            useBook(latest, current);
          } : undefined,
        );
        await applyGenerationResult(activeStep, status, targetBook.id, activeGen.chapterId || null, activeGen.volumeId || volume?.id);
      });
    };
    useEffect(() => {
      if (!pendingAttach || busy) return;
      const target = pendingAttach;
      setPendingAttach(null);
      reattachGeneration(target.book, target.activeGeneration);
    }, [pendingAttach, busy]);
    const modelProviders = novelBuildModelCatalog(catalog, settings, t('subscriptionBadge'));
    const totalModelCount = modelProviders.reduce((sum, p) => sum + (p.models?.length || 0), 0);
    const qModel = modelSearch.trim().toLowerCase();
    const filteredModelProviders = !qModel
      ? modelProviders
      : modelProviders.map(p => ({
          ...p,
          models: p.models.filter(m => `${p.name} ${m.id} ${m.name}`.toLowerCase().includes(qModel)),
        })).filter(p => p.models.length > 0);
    const isCustomModel = novelModel.mode === 'custom' && !!novelModel.provider && !!novelModel.model;
    const globalDefaultModelName = settings?.text?.model || catalog?.defaultSelection?.model || t('defaultModel');
    const selectedModelDisplay = isCustomModel
      ? (modelProviders.find(p => p.id === novelModel.provider)?.models.find(m => m.id === novelModel.model)?.name || novelModel.model)
      : globalDefaultModelName;
    const activeModelPayload = novelModelPayload(novelModel);

    const applyNovelModel = (next, toastMsg = '', keepOpen = false) => {
      setNovelModel(next);
      novelWriteSavedModel(next);
      if (!keepOpen) setModelMenuOpen(false);
      if (toastMsg) onNotify?.(toastMsg);
    };

    const requestWithModelFallback = async (payload, initialPhase, after, meta = {}) => {
      try {
        return await pollGeneration(payload, initialPhase, after, meta);
      } catch (err) {
        if (payload?.model && novelIsStaleModelError(err)) {
          const { model: _drop, ...fallbackPayload } = payload;
          onNotify?.(t('novelModelHostReload'));
          return await pollGeneration(fallbackPayload, initialPhase, after, { ...meta, model: undefined, provider: undefined });
        }
        throw err;
      }
    };

    const generate = (step, requestedVolumeId, options = {}) => void execute('generate', async () => {
      const indexing = step === 'index-volume';
      if (!brief.premise.trim() && !['index-volume', 'review', 'revise'].includes(step)) throw Object.assign(new Error(), { code: 'novel-premise-required' });
      if (options.resumeGenerationId && dirty) throw Object.assign(new Error(), { code: 'novel-conflict' });
      const saved = await saveEdits();
      const targetVolumeId = requestedVolumeId || volume?.id;
      const targetChapterId = (step !== 'volume-outline' && !indexing && step !== 'outline') ? chapterId : null;
      const targetVolumeTitle = targetVolumeId ? saved.volumes.find(v => v.id === targetVolumeId)?.title : undefined;
      const targetChapterTitle = targetChapterId ? saved.chapters.find(item => item.id === targetChapterId)?.title : undefined;
      const selectedRoute = options.resumeGenerationId ? checkpoint?.model : activeModelPayload;
      const initialPhase = options.resumeGenerationId ? checkpoint?.next || 'prepare' : ['draft', 'revise'].includes(step) ? 'prepare' : step;
      const afterFn = indexing ? async signal => {
        const { book: latest, chapter: current } = await request({
          action: 'novel.read', id: saved.id, ...(chapterId ? { chapterId } : {}),
        }, signal);
        useBook(latest, current);
      } : undefined;
      try {
        if (targetChapterId) candidateRead.current?.abort();
        const status = await requestWithModelFallback({
          action: 'novel.generate', id: saved.id, revision: saved.revision, step,
          ...((step === 'volume-outline' || indexing) ? { volumeId: targetVolumeId } : step !== 'outline' ? { chapterId } : {}),
          ...(!options.resumeGenerationId && activeModelPayload ? { model: activeModelPayload } : {}),
          ...options,
        }, initialPhase, afterFn, {
          step,
          bookTitle: saved.brief.title,
          ...(selectedRoute ? { provider: selectedRoute.provider, model: selectedRoute.model } : {}),
          ...(targetChapterId ? { chapterId: targetChapterId } : {}),
          ...(targetChapterTitle ? { chapterTitle: targetChapterTitle } : {}),
          ...(targetVolumeId ? { volumeId: targetVolumeId } : {}),
          ...(targetVolumeTitle ? { volumeTitle: targetVolumeTitle } : {}),
        });
        await applyGenerationResult(step, status, saved.id, targetChapterId, targetVolumeId);
      } catch (err) {
        if (!novelIsBusyError(err)) throw err;
        const res = await request({ action: 'novel.read', id: saved.id, ...(chapterId ? { chapterId } : {}) });
        if (!res?.activeGeneration?.generationId) throw err;
        const active = res.activeGeneration;
        const activeStep = active.step || step;
        const status = await watchGeneration(
          { id: saved.id, generationId: active.generationId },
          active,
          activeStep === 'index-volume' ? async signal => {
            const { book: latest } = await request({ action: 'novel.read', id: saved.id }, signal);
            useBook(latest);
          } : undefined,
        );
        await applyGenerationResult(activeStep, status, saved.id, active.chapterId ?? targetChapterId, active.volumeId ?? targetVolumeId);
      }
    });
    const changeLaunch = (key, value) => {
      setLaunch(current => {
        if (key === 'shortLength' && value && typeof value === 'object') {
          return {
            ...current,
            customTotal: value.total,
            customChapterCount: value.chapterCount,
            customTarget: value.target,
          };
        }
        if (key === 'format') {
          const nextFormat = value === 'short' ? 'short' : 'serial';
          const nextPlatform = nextFormat === 'short' && ['qidian', 'jinjiang', 'auto'].includes(current.platformId)
            ? 'fanqie'
            : current.platformId;
          const isEn = current.language === 'en';
          return {
            ...current,
            format: nextFormat,
            platformId: nextPlatform,
            ...(nextFormat === 'short'
              ? { customTotal: isEn ? 4800 : 8000, customChapterCount: 4, customTarget: isEn ? 1200 : 2000 }
              : { customTarget: '' }),
          };
        }
        return { ...current, [key]: value };
      });
      if (key === 'format' || key === 'idea') {
        setLaunchHistory([]);
        setTrialRound(0);
      }
      setLaunchResult(null);
    };
    const generateLaunch = () => void execute('generate', async () => {
      if (launch.idea.trim().length < 2) return;
      const id = novelLaunchId();
      const batchPrevious = launchResult?.proposals?.map(({ brief }) => ({ title: brief.title, engine: brief.launch.engine })) || [];
      const seen = new Map();
      for (const item of [...launchHistory, ...batchPrevious]) {
        if (item?.title) seen.set(item.title, item);
      }
      const previous = [...seen.values()].slice(-12);
      setLaunchHistory(previous);
      const isShortLaunch = launch.format === 'short';
      const trimmedNote = String(launch.creativeNote || '').trim();
      const parsedTarget = Number.isFinite(Number(launch.customTarget)) && Number(launch.customTarget) >= 500
        ? Math.max(500, Math.min(10000, Math.round(Number(launch.customTarget))))
        : undefined;
      const parsedSections = isShortLaunch && Number.isFinite(Number(launch.customChapterCount)) && Number(launch.customChapterCount) >= 1
        ? Math.max(1, Math.min(24, Math.round(Number(launch.customChapterCount))))
        : undefined;
      const applyCustomCounts = result => {
        if (!result?.proposals?.length || (!parsedTarget && !parsedSections)) return result;
        return {
          ...result,
          proposals: result.proposals.map(p => ({
            ...p,
            brief: {
              ...p.brief,
              ...(parsedSections ? { chapterCount: parsedSections } : {}),
              ...(parsedTarget ? { target: parsedTarget } : {}),
            },
          })),
        };
      };
      const baseLaunchPayload = {
        action: 'novel.launch.generate',
        id,
        idea: launch.idea,
        platformId: launch.platformId,
        genreId: launch.genreId,
        language: launch.language,
        useMarket: launch.useMarket,
        ...(previous.length ? { previous } : {}),
        ...(activeModelPayload ? { model: activeModelPayload } : {}),
      };
      const extendedPayload = {
        ...baseLaunchPayload,
        ...(isShortLaunch ? { format: 'short', shortScale: launch.shortScale || 'standard' } : {}),
        ...(parsedTarget ? { customTarget: parsedTarget } : {}),
        ...(parsedSections ? { customChapterCount: parsedSections } : {}),
        ...(trimmedNote ? { creativeNote: trimmedNote } : {}),
      };
      const launchMeta = activeModelPayload ? { step: 'launch', provider: activeModelPayload.provider, model: activeModelPayload.model } : { step: 'launch' };
      const initialPhase = launch.useMarket && launch.platformId !== 'independent' ? 'launch-market' : 'launch-options';
      try {
        const status = await requestWithModelFallback(extendedPayload, initialPhase, undefined, launchMeta);
        if (status) {
          setLaunchResult(applyCustomCounts(status.result));
          setTrialRound(r => r + 1);
        }
      } catch (err) {
        const msg = String(err?.message || '');
        if (/Unrecognized key.*(?:creativeNote|format|shortScale|customTarget|customChapterCount)/i.test(msg)) {
          try {
            const noteBits = [
              isShortLaunch ? `体裁要求：番茄/七猫完整短故事（单篇闭环，共${parsedSections || 4}节，每节约${parsedTarget || 2000}字）` : (parsedTarget ? `每章目标约${parsedTarget}字` : ''),
              trimmedNote ? `风格与节奏偏好：${trimmedNote}` : '',
            ].filter(Boolean).join('；');
            const status = await requestWithModelFallback({
              ...baseLaunchPayload,
              ...(previous.length > 3 ? { previous: previous.slice(-3) } : {}),
              ...(noteBits ? { idea: `${launch.idea.trim()}\n[${noteBits}]`.slice(0, 4200) } : {}),
            }, initialPhase, undefined, launchMeta);
            if (status) {
              setLaunchResult(applyCustomCounts(status.result));
              setTrialRound(r => r + 1);
            }
            return;
          } catch (retryErr) {
            if (!novelLaunchIsStaleActionError(retryErr)) throw retryErr;
          }
        } else if (!novelLaunchIsStaleActionError(err)) {
          throw err;
        }
        const controller = new AbortController();
        pollLifetime.current = controller;
        setPhase('launch-options');
        try {
          const promptPack = novelLaunchBuildFallbackPrompt(launch, previous);
          const chatRes = await request({
            action: 'prose.chat',
            mode: 'discuss',
            applyToNote: false,
            ...promptPack,
          }, controller.signal);
          if (controller.signal.aborted) return;
          const parsed = applyCustomCounts(novelLaunchParseFallback(chatRes?.reply || chatRes?.body || '', launch));
          setLaunchResult(parsed);
          setTrialRound(r => r + 1);
          onNotify?.(t('novelLaunchFallbackReady'));
        } finally {
          pollLifetime.current = null;
          setPhase(null);
        }
      }
    });
    const createAndPlanProposal = proposedBrief => void execute('generate', async () => {
      const nextBrief = { ...defaultNovelBrief(proposedBrief.language), ...proposedBrief };
      const { book: created } = await requestBriefSafe({ action: 'novel.create', brief: nextBrief });
      useBook(created);
      parkedNewBook.current = null;
      setCreating(false);
      setImportDraft(null);
      setImportOpen(false);
      setLaunch(defaultNovelLaunch(t('novelLanguageDefault')));
      setLaunchResult(null);
      setTab('brief');
      setMobileDetail(true);
      const status = await requestWithModelFallback({
        action: 'novel.generate', id: created.id, revision: created.revision, step: 'outline',
        ...(activeModelPayload ? { model: activeModelPayload } : {}),
      }, 'outline', undefined, {
        step: 'outline',
        bookTitle: created.brief.title,
        ...(activeModelPayload ? { provider: activeModelPayload.provider, model: activeModelPayload.model } : {}),
      });
      if (status) {
        await applyGenerationResult('outline', status, created.id);
      }
    });
    const manualLaunch = openImport => {
      setImportOpen(openImport);
      setBrief(current => {
        const fmt = launch.format === 'short' ? 'short' : 'serial';
        if (openImport) return { ...current, language: launch.language, ...(fmt === 'short' ? { format: 'short' } : {}) };
        const manual = { ...current };
        delete manual.launch;
        delete manual.preset;
        const { platformId, genreId, language } = launch;
        const preset = { ...(platformId !== 'auto' ? { platformId } : {}), ...(genreId !== 'auto' ? { genreId } : {}) };
        const selected = Object.keys(preset).length > 0 || fmt === 'short' || Number(launch.customTarget) >= 500;
        const defaults = selected ? novelPresetDefaults({
          ...launch,
          format: fmt,
          shortScale: launch.shortScale || 'standard',
          ...(fmt === 'short' ? { customChapterCount: launch.customChapterCount } : {}),
          customTarget: launch.customTarget,
        }) : {};
        return { ...manual, ...defaults, voice: manual.voice || defaults.voice || '', language,
          premise: manual.premise || launch.idea.trim(), ...(Object.keys(preset).length > 0 ? { preset } : {}),
        };
      });
      setTab('brief');
      setError(null);
      if (!openImport) requestAnimationFrame(() => activeField.current?.focus());
    };
    const useProposal = proposedBrief => {
      setBrief({ ...defaultNovelBrief(proposedBrief.language), ...proposedBrief });
      setImportOpen(false);
      setTab('brief');
      setError(null);
      requestAnimationFrame(() => activeField.current?.focus());
    };
    const candidateTarget = value => value.chapterId ? { chapterId: value.chapterId }
      : value.step === 'volume-outline' ? { volumeId: value.volumeId } : {};
    const adopt = (value = candidate, changes) => void execute('save', async () => {
      if (!value || !book || value.id !== book.id || value.revision !== book.revision || dirty) {
        throw Object.assign(new Error(), { code: 'novel-conflict' });
      }
      const { step, result } = value;
      let patch;
      if (value.generationId) patch = {
        kind: 'candidate.adopt', generationId: value.generationId, ...candidateTarget(value),
        ...(changes ? { selectedChanges: [...changes] } : {}),
      };
      else if (step === 'outline') patch = { kind: 'outline', outline: result.outline };
      else if (step === 'volume-outline') patch = { kind: 'volume.outline', volumeId: value.volumeId, outline: result.outline };
      else if (step === 'scenes') patch = { kind: 'scenes', chapterId, scenes: result.scenes };
      else if (step === 'review') patch = { kind: 'review', chapterId, report: result.report };
      else patch = { kind: 'draft', chapterId, body: result.body, scenes: result.scenes, report: result.report, revised: result.revised };
      const { book: next, chapter: adopted } = await persist(book, patch);
      useBook(next, adopted);
      if (step === 'outline' || step === 'volume-outline') setTab('chapter');
      candidateRead.current?.abort();
      setCandidate(current => current?.generationId === value.generationId ? null : current);
      setCheckpoint(current => current?.generationId === value.generationId ? null : current);
      onNotify?.(t(changes || (['draft', 'revise'].includes(step) && !result?.report) ? 'novelNeedsNewReview' : 'novelSaved'));
    });
    const discardCandidate = value => void execute('save', async () => {
      if (value.generationId) {
        await request({
          action: 'novel.candidate.discard', id: value.id, generationId: value.generationId, ...candidateTarget(value),
        });
      }
      candidateRead.current?.abort();
      setCandidate(current => current?.generationId === value.generationId ? null : current);
      setCheckpoint(current => current?.generationId === value.generationId ? null : current);
    });
    const restorePreviousDraft = () => void execute('save', async () => {
      if (dirty || !chapter?.hasPreviousDraft) return;
      const { book: saved, chapter: restored } = await persist(book, { kind: 'draft.restore', chapterId });
      useBook(saved, restored);
      onNotify?.(t('novelPreviousDraftRestored'));
    });
    const ship = (format = 'md', volumeId) => void execute('save', async () => {
      const saved = await saveEdits();
      let res;
      try {
        res = await request({ action: 'novel.export', id: saved.id, format, ...(volumeId ? { volumeId } : {}) });
      } catch (err) {
        if (format === 'short-txt' && novelLaunchIsStaleActionError(err)) {
          res = await request({ action: 'novel.export', id: saved.id, format: 'txt', ...(volumeId ? { volumeId } : {}) });
        } else throw err;
      }
      const { content } = res;
      const title = volumeId ? `${saved.brief.title} ${saved.volumes.find(item => item.id === volumeId)?.title || ''}` : saved.brief.title;
      const ext = format === 'fanqie-txt' ? 'fanqie.txt' : format === 'short-txt' ? 'short.txt' : format;
      downloadTextFile(title.slice(0, 80).replace(/[\\/:*?"<>|]/g, '_') + '.' + ext, content);
    });

    const cloneAsVariant = (mode = 'same') => void execute('save', async () => {
      if (!book) return;
      const saved = await saveEdits();
      const baseTitle = saved.brief.title
        .replace(/\s*[（(](?:试错版|第一人称|第三人称|反转加倍|跨平台对照|精炼提速)(?:\s*\d+)?[）)]$/u, '')
        .replace(/\s*\((?:Variant|First-POV|Third-POV|Darker-Twist|Cross-Platform|Fast-Pace)(?:\s*\d+)?\)$/i, '')
        .trim() || saved.brief.title;
      const modeLabel = t('novelShortVariantTag_' + mode);
      const existingTitles = new Set(books.map(item => item.title));
      let n = 1;
      let variantTitle = saved.brief.language === 'en' ? `${baseTitle} (${modeLabel})` : `${baseTitle}（${modeLabel}）`;
      while (existingTitles.has(variantTitle) && n < 99) {
        n++;
        variantTitle = saved.brief.language === 'en' ? `${baseTitle} (${modeLabel} ${n})` : `${baseTitle}（${modeLabel} ${n}）`;
      }
      const nextBrief = buildShortVariantBrief(saved.brief, mode, variantTitle);
      const { book: created } = await requestBriefSafe({
        action: 'novel.create',
        brief: nextBrief,
      });
      setVariantMenuOpen(false);
      useBook(created);
      setTab('brief');
      setMobileDetail(true);
      onNotify?.(t('novelShortClonedToast', { title: created.brief.title }));
    });

    const applyShortTitle = newTitle => void execute('save', async () => {
      if (!book || !String(newTitle || '').trim()) return;
      const cleanTitle = String(newTitle).trim().slice(0, 160);
      const saved = await saveEdits();
      const { book: next } = await persist(saved, { kind: 'brief', brief: { ...saved.brief, title: cleanTitle } });
      useBook(next, chapter);
      onNotify?.(t('novelShortTitleApplied', { title: cleanTitle }));
    });

    const generateShortPackage = async () => {
      if (!book || shortPackageBusy || busy) return;
      setShortPackageBusy(true);
      setError(null);
      try {
        const saved = dirty ? await saveEdits() : book;
        let pkg;
        try {
          pkg = await request({
            action: 'novel.short.package',
            id: saved.id,
            ...(activeModelPayload ? { model: activeModelPayload } : {}),
          });
        } catch (err) {
          if (!novelLaunchIsStaleActionError(err)) throw err;
          const chatRes = await request({
            action: 'prose.chat',
            mode: 'discuss',
            applyToNote: false,
            instruction: '请根据以下短故事设定与正文片段，返回严格合法的 JSON 对象 {"titles":[{"title":"...","angle":"..."}],"blurbs":["..."],"tags":["..."]}（5个爆款标题及切口、2条高点击率导语、5个平台标签，不要书名号与#号）。',
            materials: `书名：${saved.brief.title}\n梗概：${saved.brief.premise}\n正文节选：${shortPreviewBody.slice(0, 1000)}`,
          });
          const raw = String(chatRes?.reply || chatRes?.body || '').trim().replace(/^```(?:json)?\s*\n?/i, '').replace(/(?:\r?\n)?```$/, '').trim();
          const f = raw.indexOf('{');
          const l = raw.lastIndexOf('}');
          pkg = JSON.parse(f >= 0 && l > f ? raw.slice(f, l + 1) : raw);
        }
        if (pkg?.titles?.length) {
          setShortPackage(pkg);
          onNotify?.(t('novelShortPkgReady'));
        }
      } catch (err) {
        setError(err);
      } finally {
        setShortPackageBusy(false);
      }
    };

    const copyFullShortStory = () => void execute('save', async () => {
      if (!book) return;
      const saved = await saveEdits();
      let res;
      try {
        res = await request({ action: 'novel.export', id: saved.id, format: 'short-txt' });
      } catch (err) {
        if (novelLaunchIsStaleActionError(err)) res = await request({ action: 'novel.export', id: saved.id, format: 'txt' });
        else throw err;
      }
      const content = String(res?.content || '').trim();
      if (!content) return;
      await copyToClipboard(content, t('novelShortFullCopied', { count: novelCountUnits(content, saved.brief.language).toLocaleString() }));
    });

    const stopAutoWrite = () => {
      autoWriteStopRef.current = true;
      if (work) void request({ action: 'novel.cancel', ...work }).catch(() => {});
    };

    const writeAllShortSections = (fastMode = false) => void execute('generate', async () => {
      if (!book) return;
      let currentBook = await saveEdits();
      const pending = currentBook.chapters.filter(item => !item.hasBody);
      if (!pending.length) {
        onNotify?.(t('novelShortAllWritten'));
        return;
      }
      autoWriteStopRef.current = false;
      let doneCount = 0;
      try {
        for (let i = 0; i < pending.length; i++) {
          if (autoWriteStopRef.current) break;
          const targetCh = pending[i];
          setAutoWriteState({ current: i + 1, total: pending.length, chapterTitle: targetCh.title });
          const status = await requestWithModelFallback({
            action: 'novel.generate',
            id: currentBook.id,
            revision: currentBook.revision,
            step: 'draft',
            chapterId: targetCh.id,
            ...(fastMode ? { stopAfter: 'draft' } : {}),
            ...(activeModelPayload ? { model: activeModelPayload } : {}),
          }, 'prepare', undefined, {
            step: 'draft',
            bookTitle: currentBook.brief.title,
            chapterId: targetCh.id,
            chapterTitle: targetCh.title,
            ...(activeModelPayload ? { provider: activeModelPayload.provider, model: activeModelPayload.model } : {}),
          });
          if (!status?.generationId || autoWriteStopRef.current) break;
          const { book: nextBook, chapter: adopted } = await persist(currentBook, {
            kind: 'candidate.adopt',
            generationId: status.generationId,
            chapterId: targetCh.id,
          });
          currentBook = nextBook;
          useBook(nextBook, adopted);
          setCandidate(null);
          setCheckpoint(null);
          setTab('chapter');
          doneCount++;
        }
        if (doneCount > 0) {
          onNotify?.(t(autoWriteStopRef.current ? 'novelShortAutoWriteStopped' : 'novelShortAutoWriteDone', { count: doneCount }));
        }
      } finally {
        autoWriteStopRef.current = false;
        setAutoWriteState(null);
      }
    });

    const isStaleHost = err => /invalid discriminator|unknown action/i.test(String(err?.message || ''));
    const refreshFanqieStatus = async () => {
      setFanqieBusy('status');
      try {
        const res = await request({ action: 'novel.fanqie.status' });
        setFanqieStatus(res || null);
      } catch (err) {
        if (isStaleHost(err)) setFanqieFeedback({ tone: 'warn', text: t('novelFanqieStaleHost') });
        else setFanqieFeedback({ tone: 'warn', text: err?.message || String(err) });
      } finally {
        setFanqieBusy('');
      }
    };
    const openFanqieBrowser = async () => {
      setFanqieBusy('open');
      setFanqieFeedback(null);
      try {
        const res = await request({ action: 'novel.fanqie.open', userAction: true, ...(fanqieUrl.trim() ? { url: fanqieUrl.trim() } : {}) });
        setFanqieStatus(res || null);
      } catch (err) {
        if (isStaleHost(err)) setFanqieFeedback({ tone: 'warn', text: t('novelFanqieStaleHost') });
        else setFanqieFeedback({ tone: 'warn', text: err?.message || String(err) });
      } finally {
        setFanqieBusy('');
      }
    };
    const pushFanqieDraft = async (fullShort = false) => {
      let pushTitle = chapterDraft?.title || '';
      let pushBody = chapterDraft?.body || '';
      let chapterNum = Math.max(1, chapters.findIndex(item => item.id === chapterId) + 1);
      if (fullShort && book) {
        try {
          const saved = dirty ? await saveEdits() : book;
          const exported = await request({ action: 'novel.export', id: saved.id, format: 'short-txt' })
            .catch(err => novelLaunchIsStaleActionError(err) ? request({ action: 'novel.export', id: saved.id, format: 'txt' }) : Promise.reject(err));
          const raw = String(exported?.content || '').trim();
          const titlePrefix = String(saved.brief.title || '').trim();
          pushTitle = titlePrefix;
          pushBody = titlePrefix && raw.startsWith(titlePrefix) ? raw.slice(titlePrefix.length).replace(/^\n+/, '') : raw;
          chapterNum = 1;
        } catch (err) {
          setFanqieFeedback({ tone: 'warn', text: err?.message || String(err) });
          return;
        }
      }
      if (!pushBody.trim()) return;
      setFanqieBusy('push');
      setFanqieFeedback(null);
      try {
        const res = await request({
          action: 'novel.fanqie.pushDraft',
          userAction: true,
          chapterNumber: chapterNum,
          title: pushTitle,
          body: pushBody,
          ...(fanqieUrl.trim() ? { editorUrl: fanqieUrl.trim() } : {}),
          autoClickSave: fanqieAutoSave,
        });
        if (res?.status === 'saved') {
          setFanqieFeedback({ tone: 'ok', text: t('novelFanqieResSaved', { chars: res.filledChars || 0 }) });
          onNotify?.(t('novelFanqieResSaved', { chars: res.filledChars || 0 }));
        } else if (res?.status === 'filled') {
          setFanqieFeedback({ tone: 'ok', text: t('novelFanqieResFilled', { chars: res.filledChars || 0 }) });
        } else if (res?.status === 'login-required') {
          setFanqieFeedback({ tone: 'warn', text: t('novelFanqieResLogin') });
        } else if (res?.status === 'captcha-required') {
          setFanqieFeedback({ tone: 'warn', text: t('novelFanqieResCaptcha') });
        } else if (res?.status === 'navigate-editor') {
          setFanqieFeedback({ tone: 'warn', text: t('novelFanqieResNavigate') });
        } else {
          setFanqieFeedback({ tone: 'warn', text: t('novelFanqieResNotRunning') });
        }
        await refreshFanqieStatus();
      } catch (err) {
        if (isStaleHost(err)) setFanqieFeedback({ tone: 'warn', text: t('novelFanqieStaleHost') });
        else setFanqieFeedback({ tone: 'warn', text: err?.message || String(err) });
      } finally {
        setFanqieBusy('');
      }
    };

    const save = () => void execute('save', async () => { await saveEdits(); onNotify?.(t('novelSaved')); });
    const toggleFocusMode = () => setFocusMode(current => {
      const next = !current;
      try { if (typeof localStorage !== 'undefined') localStorage.setItem(NOVEL_FOCUS_KEY, next ? '1' : '0'); } catch {}
      return next;
    });
    const copyToClipboard = async (text, toastMsg) => {
      if (!text || !navigator.clipboard?.writeText) return false;
      try {
        await navigator.clipboard.writeText(text);
        if (toastMsg) onNotify?.(toastMsg);
        return true;
      } catch {
        return false;
      }
    };
    const copyChapterText = async () => {
      if (!chapterDraft?.body?.trim()) return;
      const text = [chapterDraft.title, chapterDraft.body].filter(Boolean).join('\n\n');
      await copyToClipboard(text, t('novelChapterCopied'));
    };
    const deleteCurrentBook = () => void execute('save', async () => {
      if (!book?.id) return;
      try {
        await request({ action: 'novel.delete', id: book.id });
      } catch (err) {
        if (novelLaunchIsStaleActionError(err)) {
          onNotify?.(t('novelDeleteHostReload'));
          setConfirmDeleteBook(false);
          return;
        }
        throw err;
      }
      const deletedId = book.id;
      novelRememberBookFormat(deletedId, 'serial');
      writeNovelLocal(novelResumeKey(deletedId), null);
      clearNovelBodyDrafts(deletedId);
      setBooks(list => list.filter(item => item.id !== deletedId));
      setBook(null);
      setBible(null);
      setEditingBible(false);
      setChapterId(null);
      setChapter(null);
      setChapterDraft(null);
      setVolumeId(null);
      setVolumeForm(null);
      setPinForm(null);
      setCandidate(null);
      setConfirmDeleteBook(false);
      setBrief(defaultNovelBrief(t('novelLanguageDefault')));
      setTab('brief');
      setMobileDetail(false);
      onNotify?.(t('novelDeleted'));
    });
    const reloadNovel = () => void execute('load', async () => {
      const { book: latest, chapter: restored, activeGeneration } = await request({ action: 'novel.read', id: book.id, ...(chapterId ? { chapterId } : {}) });
      useBook(latest, restored);
      setCandidate(null);
      refreshCandidate(value => value + 1);
      setEditingBible(false);
      if (activeGeneration?.generationId) setPendingAttach({ book: latest, activeGeneration });
    });
    const exportLocalEdits = () => {
      const snapshot = { title: brief.title, revision: book.revision, brief, bible, chapterId, chapter: chapterDraft };
      const name = brief.title.slice(0, 65).replace(/[\\/:*?"<>|]/g, '_');
      downloadTextFile(`${name}-local-edits.json`, JSON.stringify(snapshot, null, 2), 'application/json;charset=utf-8');
    };
    const openVolume = id => void execute('load', async () => {
      if (dirty) await saveEdits();
      setVolumeId(id);
      setChapterPage(0);
      setChapterQuery('');
      setVolumeForm(null);
      setCandidate(null);
      setTab('volume');
      setMobileDetail(true);
    });
    const startVolume = () => {
      setVolumeForm({ title: t('novelVolumeDefault', { number: book.volumes.length + 1 }), arc: '', chapterCount: brief.chapterCount });
      setTab('volume');
      setMobileDetail(true);
    };
    const saveVolume = () => void execute('save', async () => {
      const saved = await saveEdits();
      const { book: next } = await persist(saved, { kind: volumeForm.id ? 'volume.edit' : 'volume.add', volume: volumeForm });
      useBook(next);
      setVolumeId(volumeForm.id || next.volumes.at(-1).id);
      setChapterPage(0);
      setChapterQuery('');
      setVolumeForm(null);
      setCandidate(null);
      onNotify?.(t('novelSaved'));
    });
    const savePin = (pinId) => void execute('save', async () => {
      const saved = await saveEdits();
      const { book: next } = await persist(saved, pinId ? { kind: 'pin.remove', pinId } : { kind: 'pin.add', pin: pinForm });
      useBook(next);
      setPinForm(null);
      setCandidate(null);
      onNotify?.(t('novelSaved'));
    });
    const changeBrief = (field, value) => setBrief(current => ({ ...current, [field]: value }));
    const changeChapter = (field, value) => setChapterDraft(current => ({ ...current, [field]: value }));
    const changeChapterBody = body => {
      if (referenceJump) setReferenceJump(null);
      const current = bodyEdit.current;
      if (body.trim() === chapter.body && busy !== 'autosave') {
        forgetNovelBody(current);
        bodyEdit.current = null;
        if (recoveredBody.current) {
          recoveredBody.current = null;
          setBodyRecoveries(readNovelBodyDrafts(book.id, chapter));
        }
        setBodyBackupFailed(false);
        setBodySaveFailed(false);
      } else {
        const entry = {
          key: current?.key || novelRecoveryPrefix(book.id, chapterId) + novelLaunchId(),
          revision: book.revision, body, updatedAt: Date.now(),
        };
        bodyEdit.current = entry;
        setBodyBackupFailed(!rememberNovelBody(entry));
      }
      changeChapter('body', body);
    };
    const recoverChapterBody = entry => {
      if (chapterDirty || entry.revision !== book.revision) return;
      recoveredBody.current = entry;
      setBodyRecoveries(items => items.filter(item => item.key !== entry.key));
      changeChapterBody(entry.body);
    };
    const discardBodyRecovery = entry => {
      forgetNovelBody(entry);
      setBodyRecoveries(items => items.filter(item => item.key !== entry.key));
    };
    const exportChapterBody = (body, suffix) => {
      const title = chapterDraft.title.slice(0, 65).replace(/[\\/:*?"<>|]/g, '_');
      downloadTextFile(`${title}-${suffix}.txt`, body);
    };
    const changeBible = (field, value) => setBible(current => ({ ...current, [field]: value }));
    const changeCast = (index, field, value) => setBible(current => ({
      ...current, cast: current.cast.map((person, row) => row === index ? { ...person, [field]: value } : person),
    }));
    const saveKey = event => {
      if (event.isComposing) return;
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's' && (book || (creating && !launching))) {
        event.preventDefault();
        if (busy) return;
        if (tab === 'volume' && volumeForm) {
          if (volumeForm.title.trim()) saveVolume();
        } else if (tab === 'memory' && pinForm) {
          if (pinForm.subject.trim() && pinForm.statement.trim()) savePin();
        } else if ((!book || dirty) && brief.title.trim()) {
          save();
        }
      } else if ((event.ctrlKey || event.metaKey) && event.key === '/') {
        event.preventDefault();
        setChatOpen(v => {
          const next = !v;
          if (next) setTimeout(() => chatInputRef.current?.focus(), 20);
          return next;
        });
      } else if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'h' && tab === 'chapter' && chapterDraft) {
        event.preventDefault();
        setFindOpen(v => !v);
      } else if (event.key === 'Escape' && !event.ctrlKey && !event.metaKey && !event.altKey) {
        if (modelMenuOpen) return;
        if (findOpen) setFindOpen(false);
        else if (fanqieOpen) setFanqieOpen(false);
        else if (variantMenuOpen) setVariantMenuOpen(false);
        else if (confirmDeleteBook) setConfirmDeleteBook(false);
        else if (chatOpen) setChatOpen(false);
        else if (focusMode && book) toggleFocusMode();
      }
    };
    const field = (name, label, attrs) => h(Field, { key: name, label }, h('input', { ...attrs, disabled: !!busy }));
    const textarea = (name, label, attrs) => h(Field, { key: name, label },
      h('textarea', { ...attrs, disabled: !!busy && !(name === 'body' && busy === 'autosave') }));
    const groupedSelect = (name, label, values, change) => h(Field, { key: name, label },
      h('select', { value: brief[name], disabled: !!busy, onChange: event => change(name, event.target.value) },
        ...values.map(([value, text]) => h('option', { key: value, value }, t(text)))));

    const reportPanel = (report, locate, unitsOverride = null) => {
      const issues = report.checks.filter(check => check.verdict === 'revise' && check.fix);
      const state = report.local.length || issues.length ? 'novelNeedsRevision'
        : report.unverified.length ? 'novelNeedsHuman' : 'novelReviewReady';
      const activeUnits = typeof unitsOverride === 'number' ? unitsOverride : chapterUnits;
      const lenInfo = novelLengthStatus(activeUnits, brief.target);
      const localIssueText = id => {
        if (id === 'too-long' && activeUnits > 0) {
          return t('novelIssueDetail_too-long', {
            count: activeUnits.toLocaleString(),
            max: lenInfo.max.toLocaleString(),
            target: lenInfo.target.toLocaleString(),
            excess: Math.max(100, activeUnits - lenInfo.target).toLocaleString(),
          });
        }
        if (id === 'too-short' && activeUnits > 0) {
          return t('novelIssueDetail_too-short', {
            count: activeUnits.toLocaleString(),
            min: lenInfo.min.toLocaleString(),
            target: lenInfo.target.toLocaleString(),
            deficit: Math.max(100, lenInfo.target - activeUnits).toLocaleString(),
          });
        }
        return t('novelIssue_' + id);
      };
      return h('section', { className: c('novel-report') },
        h('div', { className: c('row') },
          h('h4', null, t('novelReviewTitle')),
          h('span', { className: c('badge') + ' ' + c(state === 'novelReviewReady' ? 'status-completed' : 'status-awaiting-confirm') }, t(state))),
        h('p', null, report.summary),
        h('div', { className: c('novel-dim-grid'), 'aria-label': t('novelDimensionSummaryLabel') },
          ...report.checks.map(check => {
            const isRevise = check.verdict === 'revise' && check.fix;
            return h('span', {
              key: check.dimension,
              className: c('novel-dim-chip') + ' ' + c(isRevise ? 'novel-dim-revise' : 'novel-dim-pass'),
            },
              h('strong', null, t('novelDimension_' + check.dimension)),
              h('span', null, t(isRevise ? 'novelDimensionRevise' : 'novelDimensionPass')));
          })),
        report.local.length > 0 && h('ul', null, ...report.local.map(id => h('li', { key: id }, localIssueText(id)))),
        report.unverified.length > 0 && h('p', { className: c('muted') }, t('novelUnverified', { dimensions: report.unverified.map(key => t('novelDimension_' + key)).join(', ') })),
        issues.length > 0 && h('ul', { className: c('novel-review-list') },
          ...issues.map(issue => h('li', { key: issue.dimension },
            h('strong', null, t('novelDimension_' + issue.dimension)),
             h('q', null, issue.evidence),
             h('span', null, issue.fix),
             locate && issue.evidence && h(Button, { small: true, subtle: true, onClick: () => locate(issue.evidence) }, t('novelLocateReviewQuote'))))),
        h('details', null, h('summary', null, t('novelHandoff')),
          h('p', null, report.handoff.summary),
          ...['characterState', 'newThreads', 'resolvedThreads', 'canonChanges'].filter(key => report.handoff[key].length).map(key =>
            h('div', { key, className: c('novel-handoff-group') },
              h('strong', null, t('novelHandoff_' + key)),
              h('ul', null, ...report.handoff[key].map((value, index) => h('li', { key: index }, value)))))));
    };
    const planList = outline => h('div', { className: c('novel-plan-list') },
      h('strong', null, outline.logline),
      h('p', null, outline.arc),
      outline.cast && h('div', { className: c('novel-cast') },
        ...outline.cast.map((person, index) => h('article', { key: index },
          h('h4', null, person.name),
          h('p', null, person.desire), h('small', null, person.contradiction),
          h('p', null, person.arc),
          ...novelCastFields.slice(4).filter(name => person[name]).map(name => h('p', { key: name }, h('strong', null, t('novelCast_' + name)), h('br'), person[name]))))),
      outline.rules?.length > 0 && h('ul', null, ...outline.rules.map((rule, index) => h('li', { key: index }, rule))),
      outline.chapters && h('ol', { className: c('novel-outline') },
        ...outline.chapters.map((item, index) => h('li', { key: index },
          h('strong', null, item.title),
          h('p', null, item.goal + ' → ' + item.conflict + ' → ' + item.turn),
          h('small', null, item.ending)))));
    const bibleEditor = () => h('div', { className: c('novel-plan-list') },
      textarea('logline', t('novelLogline'), { rows: 2, maxLength: 400, value: bible.logline, onChange: event => changeBible('logline', event.target.value) }),
      textarea('arc', t('novelArc'), { rows: 4, maxLength: 2800, value: bible.arc, onChange: event => changeBible('arc', event.target.value) }),
      h('div', { className: c('novel-cast') }, ...bible.cast.map((person, index) => h('article', { key: index },
        ...novelCastFields.map((name, fieldIndex) => field(name, t('novelCast_' + name), {
          value: person[name] ?? '', maxLength: [80, 240, 240, 400][fieldIndex] ?? 240, onChange: event => changeCast(index, name, event.target.value),
        })),
        h(Button, { small: true, subtle: true, disabled: !!busy || bible.cast.length === 1,
          onClick: () => changeBible('cast', bible.cast.filter((_, row) => row !== index)) }, t('novelRemoveCharacter'))))),
      h('div', { className: c('actions') }, h(Button, { small: true, disabled: !!busy || bible.cast.length === 24,
        onClick: () => changeBible('cast', [...bible.cast, { name: '', desire: '', contradiction: '', arc: '' }]) }, t('novelAddCharacter'))),
      textarea('rulesText', t('novelWorldRules'), { rows: 4, maxLength: 4332, value: bible.rulesText, onChange: event => changeBible('rulesText', event.target.value) }));
    const sceneList = (scenes, edit) => h('ol', { className: c('novel-scenes') },
      ...scenes.map((scene, index) => h('li', { key: index },
        edit
          ? h('div', { className: c('novel-form-grid') }, ...novelSceneFields.map(name => field(name, t('novelScene_' + name), {
              value: scene[name], maxLength: name === 'locationTime' ? 150 : 360,
              onChange: event => changeChapter('scenes', scenes.map((item, i) => i === index ? { ...item, [name]: event.target.value } : item)),
            })))
          : h(React.Fragment, null, h('strong', null, scene.locationTime),
              h('p', null, scene.intent + ' → ' + scene.friction + ' → ' + scene.change)))));

    const selectedCandidate = candidate?.id === book?.id && candidate && (candidate.step === 'outline' ? tab === 'brief'
      : candidate.step === 'volume-outline' ? tab === 'volume' && candidate.volumeId === volume?.id
        : tab === 'chapter' && candidate.chapterId === chapterId);
    const candidateBody = selectedCandidate ? candidate.result?.body : '';
    const candidateUnits = candidateBody ? novelCountUnits(candidateBody, brief.language) : 0;
    const candidateDelta = candidateBody ? candidateUnits - chapterUnits : 0;
    const canCompareCandidate = !!candidateBody;
    const mayAdopt = !busy && !dirty && candidate?.revision === book?.revision;
    const diffBlocks = useMemo(() => compareCandidate && candidateBody
      ? novelParagraphDiff(chapter?.body || '', candidateBody).filter(block => block.id !== undefined) : [],
    [compareCandidate, candidateBody, chapter?.body]);
    const locateSavedQuote = quote => setReferenceJump(novelQuoteTarget(chapterId, chapterDraft.body, quote));
    const locateCandidateQuote = quote => {
      setCompareCandidate(false);
      if (quote === candidateQuote) candidateMark.current?.scrollIntoView({ block: 'nearest' });
      else setCandidateQuote(quote);
    };
    const markedQuote = candidateQuote && candidateBody ? novelQuoteTarget(chapterId, candidateBody, candidateQuote) : null;
    const showCheckpoint = () => {
      const preview = checkpointPreview.current;
      const disclosure = preview?.querySelector('details');
      if (disclosure) disclosure.open = true;
      preview?.focus({ preventScroll: true });
      preview?.scrollIntoView({ block: 'nearest' });
    };
    const chapterCheckpoint = tab === 'chapter' && checkpoint?.id === book?.id && checkpoint?.chapterId === chapterId ? checkpoint : null;
    const checkpointSharesCandidate = chapterCheckpoint && selectedCandidate && chapterCheckpoint.generationId === candidate.generationId;
    const checkpointInCandidate = checkpointSharesCandidate && chapterCheckpoint.body === candidateBody;
    const canContinueCheckpoint = chapterCheckpoint && !busy && !dirty && chapterCheckpoint.revision === book.revision;
    const checkpointPanel = chapterCheckpoint && h('section', {
      className: c('novel-checkpoint'), ref: checkpointPreview, tabIndex: -1, 'aria-label': t('novelCheckpointTitle'),
    },
      h('div', { className: c('novel-stage-top') },
        h('div', null,
          h('h4', null, t('novelCheckpointTitle')),
          h('small', { className: c('muted') }, t('novelCheckpointNext', { phase: t('novelStageStep_' + chapterCheckpoint.next) }))),
        !busy && h('div', { className: c('actions') },
          !checkpointSharesCandidate && h(Button, { small: true, subtle: true, onClick: () => discardCandidate(chapterCheckpoint) }, t('dismiss')),
          !checkpointSharesCandidate && chapterCheckpoint.body && h(Button, {
            small: true, disabled: !canContinueCheckpoint, onClick: () => adopt(chapterCheckpoint),
          }, t('novelAdoptPreview')),
          h(Button, {
            small: true, primary: true, disabled: !canContinueCheckpoint,
            onClick: () => generate(chapterCheckpoint.step, undefined, {
              resumeGenerationId: chapterCheckpoint.generationId,
              ...(chapterCheckpoint.step === 'draft' && chapterCheckpoint.next === 'review' ? { stopAfter: 'review' } : {}),
            }),
          }, t(chapterCheckpoint.next === 'review' ? 'novelContinueReview' : ['polish', 'revise'].includes(chapterCheckpoint.next) ? 'novelContinueRevision' : 'novelContinueGeneration')))),
      (dirty || chapterCheckpoint.revision !== book.revision) && h('small', { className: c('muted') }, t('novelCandidateStale')),
      chapterCheckpoint.body && !checkpointInCandidate && h('details', null,
        h('summary', null, t(chapterCheckpoint.previewKind === 'revision' ? 'novelRevisionPreview' : 'novelFirstDraftPreview')),
        h(Button, { small: true, subtle: true, onClick: () => exportChapterBody(chapterCheckpoint.body, 'preview') }, t('novelExportCandidate')),
        h('div', { className: c('novel-reading'), tabIndex: 0 }, chapterCheckpoint.body)));
    const panel = selectedCandidate ? h('section', { className: c('novel-candidate'), ref: candidatePanel, tabIndex: -1, 'aria-label': t('novelCandidate_' + candidate.step) },
      h('div', { className: c('novel-stage-top') },
        h('div', { className: c('actions') },
          h('h3', null, t('novelCandidate_' + candidate.step)),
          candidateBody && (() => {
            const candLen = novelLengthStatus(candidateUnits, brief.target);
            return h('span', {
              className: c('novel-candidate-meta') + (candLen.status === 'over' ? ' ' + c('novel-target-over') : ''),
              title: t('novelTargetRangeHint', { min: candLen.min.toLocaleString(), max: candLen.max.toLocaleString(), target: candLen.target.toLocaleString() }),
            },
              t(brief.language === 'zh' ? 'novelCandidateUnitsZh' : 'novelCandidateUnitsEn', { count: candidateUnits.toLocaleString() }),
              candLen.status === 'over' ? ` · ${t('novelTargetOverTag')}` : candLen.status === 'short' ? ` · ${t('novelTargetShortTag')}` : '',
              chapterUnits > 0 && candidateDelta !== 0 ? ` (${candidateDelta > 0 ? '+' : ''}${candidateDelta})` : '');
          })()),
        h('div', { className: c('actions') },
          canCompareCandidate && h(Button, { small: true, subtle: true, onClick: () => setCompareCandidate(v => !v) },
            t(compareCandidate ? 'novelCandidateSingle' : 'novelCandidateCompare')),
          candidateBody && h(Button, { small: true, subtle: true, onClick: () => exportChapterBody(candidateBody, 'candidate') },
            t('novelExportCandidate')),
           h(Button, { small: true, subtle: true, disabled: !!busy, onClick: () => discardCandidate(candidate) }, t('dismiss')),
           h(Button, { small: true, primary: true, disabled: !mayAdopt, onClick: () => adopt() },
            h(Icon, { kind: 'check', size: 14 }), t('novelAdopt')))),
      (dirty || candidate.revision !== book?.revision) && h('small', null, t('novelCandidateStale')),
      candidate.result.outline && planList(candidate.result.outline),
      !candidate.result.body && candidate.result.scenes && sceneList(candidate.result.scenes, false),
       candidate.result.revised && h('small', null, t('novelAutoRevised')),
       candidateBody && !candidate.result.report && h('small', { className: c('muted') }, t('novelDraftWithoutReview')),
      candidate.result.repairFailed && h('small', null, t('novelRepairFailed')),
      candidate.result.repairRejected && h('small', null, t('novelRepairRejected')),
      candidate.result.payoffChanged && h('small', null, t('novelPayoffChanged')),
       candidate.result.report && reportPanel(candidate.result.report, candidateBody ? locateCandidateQuote : locateSavedQuote, candidateBody ? candidateUnits : chapterUnits),
       candidateBody && (compareCandidate && canCompareCandidate
         ? h('div', { className: c('novel-paragraph-diff') },
             !diffBlocks.length ? h('p', { className: c('muted') }, t('novelDiffNoChanges')) : h(React.Fragment, null,
               h('p', { className: c('muted') }, t('novelDiffHelp')),
               ...diffBlocks.map((block, index) => h('article', { key: block.id },
                 h('label', null, h('input', {
                   type: 'checkbox', checked: selectedChanges.has(block.id), disabled: !mayAdopt || !candidate.generationId,
                   onChange: event => {
                     const checked = event.target.checked;
                     setSelectedChanges(current => {
                       const next = new Set(current);
                       if (checked) next.add(block.id);
                       else next.delete(block.id);
                       return next;
                     });
                   },
                 }), t('novelDiffChange', { number: index + 1 })),
                 h('div', { className: c('novel-compare') },
                   h('div', { className: c('novel-compare-col') },
                     h('small', null, t('novelCompareOriginal')),
                     h('pre', { 'data-side': 'before' }, block.before || t('novelDiffEmpty'))),
                   h('div', { className: c('novel-compare-col') },
                     h('small', null, t('novelCompareCandidate')),
                     h('pre', { 'data-side': 'after' }, block.after || t('novelDiffEmpty')))))),
               candidate.generationId && h(Button, { small: true, primary: true, disabled: !mayAdopt || !selectedChanges.size,
                 onClick: () => adopt(candidate, selectedChanges) }, t('novelDiffAdopt', { count: selectedChanges.size }))))
         : h(React.Fragment, null,
             markedQuote && markedQuote.status !== 'found' && h('small', { role: 'status' }, t('novelReference_' + markedQuote.status), ' ', candidateQuote),
             h('div', { className: c('novel-reading'), tabIndex: 0, 'aria-label': t('novelManuscript') },
               markedQuote?.status === 'found' ? [
                 candidateBody.slice(0, markedQuote.start),
                 h('mark', { key: 'quote', ref: candidateMark }, candidateQuote),
                 candidateBody.slice(markedQuote.start + candidateQuote.length),
               ] : candidateBody)))) : null;

    const recoveryPanel = book && chapter && bodyRecoveries.length > 0 && h('section', { className: c('novel-recovery'), 'aria-label': t('novelRecoveryTitle') },
      h('h4', null, t('novelRecoveryTitle')),
      ...bodyRecoveries.map(entry => {
        const stale = entry.revision !== book.revision;
        return h('details', { key: entry.key },
          h('summary', null, new Date(entry.updatedAt).toLocaleString(), ' · ', t(stale ? 'novelRecoveryConflict' : 'novelRecoveryPending')),
          h('div', { className: c('actions') },
            !stale && h(Button, { small: true, primary: true, disabled: !!busy || chapterDirty, onClick: () => recoverChapterBody(entry) },
              t('novelRecoveryApply')),
            h(Button, { small: true, subtle: true, onClick: () => exportChapterBody(entry.body, 'recovered') }, t('novelExportEdits')),
            h(Button, { small: true, subtle: true, disabled: !!busy, onClick: () => discardBodyRecovery(entry) }, t('dismiss'))),
          h('div', { className: c('novel-compare') },
            h('div', { className: c('novel-compare-col') },
              h('small', null, t('novelCompareSaved')),
              h('div', { className: c('novel-reading'), tabIndex: 0, 'aria-label': t('novelCompareSaved') }, chapter.body)),
            h('div', { className: c('novel-compare-col') },
              h('small', null, t('novelRecoveryTitle')),
              h('div', { className: c('novel-reading'), tabIndex: 0, 'aria-label': t('novelRecoveryTitle') }, entry.body))));
      }));

    const volumeDesk = () => h('div', { className: c('novel-desk-body') }, volumeForm
      ? h(React.Fragment, null,
          h('div', { className: c('novel-form-grid') },
            field('volumeTitle', t('novelVolumeTitle'), { value: volumeForm.title, maxLength: 160, onChange: event => setVolumeForm({ ...volumeForm, title: event.target.value }) }),
            field('volumeCount', t('novelVolumeCount'), { type: 'number', min: 1, max: 24, value: volumeForm.chapterCount, onChange: event => setVolumeForm({ ...volumeForm, chapterCount: Number(event.target.value) }) })),
          textarea('volumeArc', t('novelVolumeArc'), { rows: 6, maxLength: 6000, value: volumeForm.arc, onChange: event => setVolumeForm({ ...volumeForm, arc: event.target.value }) }),
          h('div', { className: c('actions') }, h(Button, { primary: true, disabled: !!busy || !volumeForm.title.trim(), onClick: saveVolume }, t('novelSave')),
            h(Button, { subtle: true, disabled: !!busy, onClick: () => setVolumeForm(null) }, t('cancel'))))
      : h(React.Fragment, null,
          volume?.arc && h('p', { className: c('novel-volume-arc') }, volume.arc),
          chapters.some(item => item.volumeId === volume?.id && item.hasBody) && h('p', { className: c('muted') }, t('novelArchiveCoverage', {
            indexed: chapters.filter(item => item.volumeId === volume.id && item.hasBody && item.indexed).length,
            total: chapters.filter(item => item.volumeId === volume.id && item.hasBody).length,
          })),
          h('div', { className: c('actions') },
            !chapters.some(item => item.volumeId === volume?.id) && h(Button, { primary: true, disabled: !!busy || !volume?.arc.trim(), onClick: () => generate('volume-outline') }, t('novelPlanVolume')),
            h(Button, { disabled: !!busy || chapters.length >= 2000, onClick: appendChapter }, t('novelAppend')),
            h(Button, { disabled: !!busy, onClick: () => setVolumeForm({ ...volume }) }, t('novelEditVolume')),
            chapters.some(item => item.volumeId === volume?.id && item.hasBody && !item.indexed) && h(Button, { disabled: !!busy, onClick: () => generate('index-volume') }, t('novelIndexVolume')),
            chapters.some(item => item.volumeId === volume?.id && item.hasBody) && h(Button, { disabled: !!busy, onClick: () => ship('txt', volume.id) }, t('novelExportVolume')),
            chapters.some(item => item.volumeId === volume?.id && item.hasBody) && h(Button, { small: true, subtle: true, disabled: !!busy, onClick: () => ship('fanqie-txt', volume.id) }, t('novelExportVolumeFanqie'))), panel));

    const sourceLink = (source, { quote, plan } = {}) => h(Button, {
      small: true, subtle: true, disabled: !!busy,
      onClick: () => source.chapterId ? openChapter(source.chapterId, { quote, plan }) : openVolume(source.volumeId),
    }, source.chapterId ? t('novelSourceChapter', { number: source.number, title: source.chapter }) : t('novelOpenVolumePlan'));
    const showMemory = kind => {
      setMemoryKind(kind);
      setMemoryQuery('');
      setMemoryOffset(0);
      setTab('memory');
      setMobileDetail(true);
    };
    const memoryEntry = (item, index) => {
      const isPlan = memoryKind === 'plans';
      const rebuildSource = item.reason === 'seed-pending' ? item.related : item.source;
      const mayReindex = item.reason && chapters.some(ref => ref.id === rebuildSource?.chapterId && ref.hasBody);
      const label = isPlan ? 'novelMemoryPlanLabel' : item.reason ? 'novelMemoryReason_' + item.reason
        : item.kind ? 'novelFactKind_' + item.kind : 'novelMemorySourceBody';
      return h('article', { className: c('novel-report') + ' ' + c('novel-memory-entry'), key: item.id || `${item.source.chapterId ?? item.source.volumeId}:${index}` },
        h('small', { className: c('novel-memory-label'), 'data-review': !!item.reason }, t(label)),
        h('strong', null, item.title || item.statement || t('novelThreadResolved')),
        isPlan && h('p', null, item.statement),
        isPlan && item.conflict && h('ul', null, ...[['conflict', item.conflict], ['turn', item.turn], ['ending', item.ending]].map(([key, value]) =>
          h('li', { key }, `${t('novelBeat_' + key)}：${value}`))),
        h('small', { className: c('muted') }, [item.storyTime, ...item.subjects].filter(Boolean).join(' · ')),
        item.evidence && h('q', null, item.evidence),
        sourceLink(item.source, { quote: item.evidence, plan: isPlan }),
        item.resolution && h('div', { className: c('novel-handoff-group') },
          h('strong', null, t('novelThreadResolved')), h('q', null, item.resolution.evidence), sourceLink(item.resolution.source, { quote: item.resolution.evidence })),
        item.related && h('div', { className: c('novel-handoff-group') },
          h('strong', null, t('novelRelatedSeed')), item.relatedEvidence && h('q', null, item.relatedEvidence),
          sourceLink(item.related, { quote: item.relatedEvidence })),
        mayReindex && h(Button, {
          small: true, disabled: !!busy, onClick: () => generate('index-volume', rebuildSource.volumeId),
        }, t(item.reason === 'seed-pending' ? 'novelReindexSourceVolume' : 'novelReindexAffectedVolume')));
    };
    const archivePage = memoryPage?.kind === memoryKind ? memoryPage : null;
    const shortPreviewDesk = () => {
      const hookStats = analyzeShortStoryHook(shortPreviewBody, brief.language);
      const totalPlanned = (Number(brief.chapterCount) || 1) * (Number(brief.target) || 2000);
      const hasAnyBody = chapters.some(item => item.hasBody);
      const hasPending = chapters.some(item => !item.hasBody);
      return h('div', { className: c('novel-desk-body') },
        h('section', { className: c('novel-short-card') },
          h('div', { className: c('novel-short-card-head') },
            h('div', null,
              h('h4', null, t('novelShortPreviewTitle')),
              h('small', { className: c('muted') }, t('novelShortPreviewSummary', {
                written: hookStats.totalUnits.toLocaleString(),
                target: totalPlanned.toLocaleString(),
                minutes: hookStats.readingMinutes,
              }))),
            h('div', { className: c('actions') },
              hasPending && h(Button, { small: true, primary: true, disabled: !!busy, onClick: () => writeAllShortSections(false) },
                h(Icon, { kind: 'spark', size: 13 }), t('novelShortWriteAllBtn')),
              hasAnyBody && h(Button, { small: true, subtle: true, disabled: !!busy, onClick: copyFullShortStory },
                h(Icon, { kind: 'copy', size: 13 }), t('novelShortCopyFullBtn')),
              hasAnyBody && h(Button, { small: true, subtle: true, disabled: !!busy, onClick: () => ship('short-txt') },
                h(Icon, { kind: 'download', size: 13 }), t('novelShortExportTxt')))),
          chapters.length > 0 && h('div', { className: c('novel-beat-strip') },
            ...chapters.map((ch, idx) => h('button', {
              type: 'button',
              key: ch.id,
              disabled: !!busy,
              className: c('novel-beat-pill') + (ch.hasBody ? ' ' + c('novel-beat-pill-done') : ''),
              onClick: () => openChapter(ch.id),
            }, `${idx + 1}. ${ch.title}`, ch.hasBody ? ` (${ch.units.toLocaleString()})` : ` · ${t('novelShortBeatPending')}`)))),
        h('section', { className: c('novel-short-card') },
          h('div', { className: c('novel-short-card-head') },
            h('div', null,
              h('h4', null, t('novelShortHookCheckTitle')),
              h('small', { className: c('muted') }, t('novelShortHookCheckSub'))),
            h('span', {
              className: c('novel-hook-pill') + ' ' + c(hookStats.hookScore === 'strong' ? 'novel-hook-pill-ok' : 'novel-hook-pill-warn'),
            }, t('novelShortHookScore_' + hookStats.hookScore))),
          h('div', { className: c('novel-hook-pills') },
            h('span', { className: c('novel-hook-pill') + ' ' + c(hookStats.openingReady ? 'novel-hook-pill-ok' : 'novel-hook-pill-warn') },
              t(hookStats.openingReady ? 'novelShortHookUnitsOk' : 'novelShortHookUnitsShort', { count: hookStats.openingUnits })),
            h('span', { className: c('novel-hook-pill') + ' ' + c((hookStats.hasDialogueInHook || hookStats.hasTensionPunctuation) ? 'novel-hook-pill-ok' : 'novel-hook-pill-warn') },
              t((hookStats.hasDialogueInHook || hookStats.hasTensionPunctuation) ? 'novelShortHookTensionOk' : 'novelShortHookTensionWeak')),
            h('span', { className: c('novel-hook-pill') + ' ' + c(hookStats.pacingGrade === 'crisp' ? 'novel-hook-pill-ok' : 'novel-hook-pill-warn') },
              t('novelShortPacing_' + hookStats.pacingGrade, { avg: hookStats.avgParagraphUnits }))),
          shortPreviewLoading
            ? h('p', { className: c('muted') }, t('novelLoading'))
            : hookStats.openingExcerpt
              ? h('pre', { className: c('novel-hook-preview') }, hookStats.openingExcerpt)
              : h('p', { className: c('muted') }, t('novelShortPreviewEmpty'))),
        h('section', { className: c('novel-short-card') },
          h('div', { className: c('novel-short-card-head') },
            h('div', null,
              h('h4', null, t('novelShortPkgTitle')),
              h('small', { className: c('muted') }, t('novelShortPkgSub'))),
            h(Button, { small: true, primary: !shortPackage, disabled: shortPackageBusy || !!busy || !brief.premise.trim(), onClick: () => void generateShortPackage() },
              h(Icon, { kind: 'spark', size: 13 }),
              t(shortPackageBusy ? 'novelShortPkgGenerating' : shortPackage ? 'novelShortPkgRegenerate' : 'novelShortPkgGenerate'))),
          shortPackage && h('div', { className: c('novel-pkg-list') },
            ...shortPackage.titles.map((item, idx) => h('div', { key: idx, className: c('novel-pkg-row') },
              h('span', { className: c('novel-pkg-angle') }, item.angle),
              h('strong', null, item.title),
              h('div', { className: c('actions') },
                h(Button, { small: true, subtle: true, disabled: !!busy || item.title === brief.title, onClick: () => applyShortTitle(item.title) }, t('novelShortPkgUseTitle')),
                h(Button, { small: true, subtle: true, onClick: () => void copyToClipboard(item.title, t('novelShortPkgCopied')) },
                  h(Icon, { kind: 'copy', size: 12 }))))),
            ...(shortPackage.blurbs || []).map((blurb, idx) => h('div', { key: 'blurb-' + idx, className: c('novel-pkg-blurb') },
              h('p', null, blurb),
              h(Button, { small: true, subtle: true, onClick: () => void copyToClipboard(blurb, t('novelShortPkgCopied')) },
                h(Icon, { kind: 'copy', size: 12 }), t('novelShortPkgCopyBlurb')))),
            shortPackage.tags?.length > 0 && h('div', { className: c('novel-pkg-tags') },
              ...shortPackage.tags.map(tag => h('span', { key: tag, className: c('novel-scale-chip') }, `#${tag}`)),
              h(Button, { small: true, subtle: true, onClick: () => void copyToClipboard(shortPackage.tags.map(x => `#${x}`).join(' '), t('novelShortPkgCopied')) },
                h(Icon, { kind: 'copy', size: 12 }), t('novelShortPkgCopyTags'))))),
        h('section', { className: c('novel-short-card') },
          h('div', { className: c('novel-short-card-head') },
            h('h4', null, t('novelShortFullReadTitle')),
            hasAnyBody && h(Button, { small: true, subtle: true, disabled: !!busy, onClick: copyFullShortStory },
              h(Icon, { kind: 'copy', size: 13 }), t('novelShortCopyFullBtn'))),
          shortPreviewLoading
            ? h('p', { className: c('muted') }, t('novelLoading'))
            : shortPreviewBody
              ? h('article', { className: c('novel-fullread') },
                  h('h3', null, brief.title),
                  ...shortPreviewBody.split(/\n+/).map((para, i) => para.trim() && h('p', { key: i }, para)))
              : h('p', { className: c('muted') }, t('novelShortPreviewEmpty'))));
    };
    const updateCoverField = (field, value) => setCoverDraft(cur => ({ ...cur, [field]: value }));
    const activeCoverArtUrl = (book?.id && localCoverArt?.bookId === book.id ? localCoverArt.dataUrl : '')
      || (coverDraft.artAssetId && assetUrl ? assetUrl(coverDraft.artAssetId) : '');
    const runCoverPlan = async () => {
      if (!book || coverBusy || busy) return;
      setCoverBusy('plan');
      setError(null);
      try {
        let plan;
        try {
          plan = await request({ action: 'novel.cover.plan', id: book.id, ...(activeModelPayload ? { model: activeModelPayload } : {}) });
        } catch (err) {
          if (!novelLaunchIsStaleActionError(err)) throw err;
          const chatRes = await request({
            action: 'prose.chat',
            mode: 'discuss',
            applyToNote: false,
            instruction: `你是小说封面艺术总监。请根据书名、题材与梗概，返回一个严格合法 JSON 对象：{"styleId":"风格ID","layout":"版式ID","subtitle":"10-28字副标卖点","badge":"2-6字题材角标","artPrompt":"100%无文字的英文封面插画提示词","conceptNote":"中文策划思路"}。styleId 仅限 ${NOVEL_COVER_STYLE_IDS.join('/')}，layout 仅限 ${NOVEL_COVER_LAYOUT_IDS.join('/')}。`,
            materials: `书名：${book.brief.title}\n题材：${book.brief.genre}\n梗概：${book.brief.premise}`,
          });
          const raw = String(chatRes?.reply || chatRes?.body || '').trim().replace(/^```(?:json)?\s*\n?/i, '').replace(/(?:\r?\n)?```$/, '').trim();
          const f = raw.indexOf('{');
          const l = raw.lastIndexOf('}');
          const parsed = JSON.parse(f >= 0 && l > f ? raw.slice(f, l + 1) : raw);
          plan = {
            styleId: NOVEL_COVER_STYLE_IDS.includes(parsed.styleId) ? parsed.styleId : coverDraft.styleId,
            layout: NOVEL_COVER_LAYOUT_IDS.includes(parsed.layout) ? parsed.layout : coverDraft.layout,
            subtitle: String(parsed.subtitle || coverDraft.subtitle).trim().slice(0, 200),
            badge: String(parsed.badge ?? coverDraft.badge).trim().slice(0, 40),
            artPrompt: String(parsed.artPrompt || coverDraft.artPrompt).trim().slice(0, 1000),
            conceptNote: String(parsed.conceptNote || '').trim().slice(0, 600),
          };
        }
        if (plan) {
          setCoverDraft(cur => {
            const next = {
              ...cur,
              styleId: plan.styleId || cur.styleId,
              layout: plan.layout || cur.layout,
              subtitle: plan.subtitle || cur.subtitle,
              badge: plan.badge ?? cur.badge,
              artPrompt: plan.artPrompt || cur.artPrompt,
              conceptNote: plan.conceptNote || '',
            };
            writeNovelCoverLocal(book.id, next);
            return next;
          });
          setCoverView('live');
          onNotify?.(t('novelCoverPlannedToast'));
        }
      } catch (failure) {
        setError(failure);
      } finally {
        setCoverBusy('');
      }
    };
    const renderNovelCoverHd = async () => {
      if (!book || coverBusy || busy) return;
      setCoverBusy('render');
      setError(null);
      try {
        const cleanCover = normalizeNovelCoverDraft(coverDraft, book, t('novelLanguageDefault'));
        writeNovelCoverLocal(book.id, cleanCover);
        try {
          const res = await request({ action: 'novel.cover.render', id: book.id, revision: book.revision, cover: cleanCover });
          if (res?.book) {
            setBook(res.book);
            setCoverDraft(normalizeNovelCoverDraft(res.book.cover, res.book, t('novelLanguageDefault')));
            setLocalCoverPng(null);
            remember(res.book);
            setCoverView('hd');
            onNotify?.(t('novelCoverRenderedToast'));
            return;
          }
        } catch (err) {
          if (!novelLaunchIsStaleActionError(err)) throw err;
        }
        const pngDataUrl = await renderCoverPngInBrowser(cleanCover, activeCoverArtUrl);
        setLocalCoverPng({ bookId: book.id, dataUrl: pngDataUrl });
        setCoverView('hd');
        onNotify?.(t('novelCoverRenderedLocalToast'));
      } catch (failure) {
        setError(failure);
      } finally {
        setCoverBusy('');
      }
    };
    const uploadCoverArtFile = async file => {
      if (!file || !book || coverBusy || busy) return;
      setCoverBusy('upload');
      setError(null);
      try {
        const dataUrl = compressImageFileToDataUrl
          ? await compressImageFileToDataUrl(file, 1800)
          : await new Promise((resolve, reject) => {
              const reader = new FileReader();
              reader.onload = () => resolve(String(reader.result || ''));
              reader.onerror = reject;
              reader.readAsDataURL(file);
            });
        const cleanCover = normalizeNovelCoverDraft(coverDraft, book, t('novelLanguageDefault'));
        writeNovelCoverLocal(book.id, cleanCover);
        try {
          const res = await request({ action: 'novel.cover.uploadArt', id: book.id, revision: book.revision, data: dataUrl, cover: cleanCover });
          if (res?.book) {
            setBook(res.book);
            setCoverDraft(normalizeNovelCoverDraft(res.book.cover, res.book, t('novelLanguageDefault')));
            setLocalCoverArt(null);
            setLocalCoverPng(null);
            remember(res.book);
            setCoverView('hd');
            onNotify?.(t('novelCoverUploadedToast'));
            return;
          }
        } catch (err) {
          if (!novelLaunchIsStaleActionError(err)) throw err;
        }
        setLocalCoverArt({ bookId: book.id, dataUrl });
        const nextDraft = { ...cleanCover, artSource: 'upload' };
        setCoverDraft(nextDraft);
        const pngDataUrl = await renderCoverPngInBrowser(nextDraft, dataUrl);
        setLocalCoverPng({ bookId: book.id, dataUrl: pngDataUrl });
        setCoverView('hd');
        onNotify?.(t('novelCoverUploadedLocalToast'));
      } catch (failure) {
        setError(failure);
      } finally {
        setCoverBusy('');
      }
    };
    const generateNovelCoverArt = async () => {
      if (!book || coverBusy || busy) return;
      setCoverConfirmArt(false);
      setCoverBusy('ai-art');
      setError(null);
      try {
        const cleanCover = normalizeNovelCoverDraft(coverDraft, book, t('novelLanguageDefault'));
        const res = await request({
          action: 'novel.cover.generateArt',
          userAction: true,
          id: book.id,
          revision: book.revision,
          cover: cleanCover,
          prompt: cleanCover.artPrompt,
        });
        if (res?.book) {
          setBook(res.book);
          setCoverDraft(normalizeNovelCoverDraft(res.book.cover, res.book, t('novelLanguageDefault')));
          setLocalCoverArt(null);
          setLocalCoverPng(null);
          remember(res.book);
          setCoverView('hd');
          onNotify?.(t('novelCoverArtGeneratedToast'));
        }
      } catch (failure) {
        if (novelLaunchIsStaleActionError(failure)) onNotify?.(t('novelCoverAiArtStaleHost'), 'warn');
        else setError(failure);
      } finally {
        setCoverBusy('');
      }
    };
    const clearCoverArt = () => {
      setCoverConfirmArt(false);
      setLocalCoverArt(prev => (prev?.bookId === book?.id ? null : prev));
      setLocalCoverPng(prev => (prev?.bookId === book?.id ? null : prev));
      setCoverDraft(cur => {
        const next = { ...cur, artSource: 'none' };
        delete next.artAssetId;
        return next;
      });
      setCoverView('live');
    };
    const coverDesk = () => {
      const ratioSpec = resolveNovelCoverRatio(coverDraft.ratio);
      const artUrl = activeCoverArtUrl;
      const hdAssetId = book?.cover?.assetId || '';
      const hdUrl = (book?.id && localCoverPng?.bookId === book.id ? localCoverPng.dataUrl : '')
        || (hdAssetId && assetUrl ? assetUrl(hdAssetId) : '');
      const liveSvg = renderNovelCoverPreviewSvg(coverDraft, { artUrl });
      const imageConfigured = !!(settings?.image?.hasKey && settings?.image?.baseUrl && settings?.image?.model);
      const isSynced = (!!hdAssetId || (!!book?.id && localCoverPng?.bookId === book.id))
        && !coverDirty
        && ((!!book?.id && localCoverPng?.bookId === book.id) || (!!book?.cover && JSON.stringify({ ...coverDraft, updatedAt: '' }) === JSON.stringify({ ...normalizeNovelCoverDraft(book.cover, book, t('novelLanguageDefault')), updatedAt: '' })));
      const safeFileTitle = String(coverDraft.title || book?.brief?.title || 'novel-cover').replace(/[\\/:*?"<>|\r\n]+/g, ' ').trim().slice(0, 40) || 'novel-cover';

      return h('div', { className: c('novel-cover-wrap') },
        h('aside', { className: c('novel-cover-stage') },
          h('div', { className: c('novel-cover-stage-head') },
            h('div', { className: c('segmented-mini'), role: 'tablist', 'aria-label': t('novelCoverNav') },
              h('button', { type: 'button', role: 'tab', 'aria-selected': coverView === 'live', 'aria-pressed': coverView === 'live', onClick: () => setCoverView('live') }, t('novelCoverPreviewLive')),
              hdUrl && h('button', { type: 'button', role: 'tab', 'aria-selected': coverView === 'hd', 'aria-pressed': coverView === 'hd', onClick: () => setCoverView('hd') }, t('novelCoverPreviewHd'))),
            h('span', { className: c('badge') + (isSynced ? ' ' + c('status-completed') : '') }, t(isSynced ? 'novelCoverSynced' : 'novelCoverNeedsRender'))),
          h('div', { className: c('novel-cover-frame') },
            coverView === 'hd' && hdUrl
              ? h('img', { src: hdUrl, alt: coverDraft.title, className: c('novel-cover-hd-img') })
              : h('div', { className: c('novel-cover-svg'), dangerouslySetInnerHTML: { __html: liveSvg } })),
          h('small', { className: c('muted') }, `${ratioSpec.width} × ${ratioSpec.height} px · ${ratioSpec.id}`),
          h('div', { className: c('novel-cover-stage-actions') },
            h(Button, { primary: true, disabled: !!coverBusy || !!busy || !coverDraft.title.trim(), onClick: () => void renderNovelCoverHd() },
              h(Icon, { kind: 'images', size: 14 }),
              t(coverBusy === 'render' ? 'novelCoverRenderingBtn' : 'novelCoverRenderBtn')),
            hdUrl && h('a', {
              className: c('button'),
              href: hdUrl,
              download: `${safeFileTitle}-cover.png`,
            }, h(Icon, { kind: 'download', size: 14 }), t('novelCoverDownloadBtn')))),

        h('div', { className: c('novel-cover-controls') },
          h('section', { className: c('novel-cover-card') },
            h('div', { className: c('novel-cover-card-head') },
              h('div', null,
                h('h4', null, t('novelCoverTitle')),
                h('small', { className: c('muted') }, t('novelCoverSub'))),
              h(Button, { small: true, primary: !coverDraft.conceptNote, disabled: !!coverBusy || !!busy, onClick: () => void runCoverPlan() },
                h(Icon, { kind: 'spark', size: 13 }),
                t(coverBusy === 'plan' ? 'novelCoverAiPlanningBtn' : 'novelCoverAiPlanBtn'))),
            coverDraft.conceptNote && h('p', { className: c('novel-cover-concept') },
              h('strong', null, t('novelCoverConceptLabel'), '：'), coverDraft.conceptNote),
            h('div', { className: c('novel-form-grid') },
              h(Field, { label: t('novelCoverFieldTitle') },
                h('input', { value: coverDraft.title, maxLength: 160, placeholder: t('novelCoverFieldTitleHint'), onChange: e => updateCoverField('title', e.target.value) })),
              h(Field, { label: t('novelCoverFieldBadge') },
                h('input', { value: coverDraft.badge, maxLength: 40, placeholder: t('novelCoverFieldBadgeHint'), onChange: e => updateCoverField('badge', e.target.value) }))),
            h('div', { className: c('novel-form-grid') },
              h(Field, { label: t('novelCoverFieldSubtitle') },
                h('input', { value: coverDraft.subtitle, maxLength: 200, placeholder: t('novelCoverFieldSubtitleHint'), onChange: e => updateCoverField('subtitle', e.target.value) })),
              h(Field, { label: t('novelCoverFieldAuthor') },
                h('input', { value: coverDraft.author, maxLength: 80, placeholder: t('novelCoverFieldAuthorHint'), onChange: e => updateCoverField('author', e.target.value) })))),

          h('section', { className: c('novel-cover-card') },
            h('div', { className: c('novel-cover-card-head') },
              h('h4', null, t('novelCoverStyleLabel'))),
            h('div', { className: c('novel-cover-styles'), role: 'radiogroup', 'aria-label': t('novelCoverStyleLabel') },
              ...NOVEL_COVER_STYLES.map(st => h('button', {
                type: 'button',
                key: st.id,
                role: 'radio',
                'aria-checked': coverDraft.styleId === st.id,
                className: c('novel-cover-swatch') + (coverDraft.styleId === st.id ? ' ' + c('novel-cover-swatch-active') : ''),
                onClick: () => updateCoverField('styleId', st.id),
              },
                h('span', { className: c('novel-cover-dot'), style: { background: `linear-gradient(155deg, ${st.bgTop}, ${st.bgBottom})` } },
                  h('i', { className: c('novel-cover-dot-accent'), style: { background: st.accent } })),
                h('span', null, t('novelCoverStyle_' + st.id))))),
            h('div', { className: c('novel-form-grid-3') },
              h(Field, { label: t('novelCoverLayoutLabel') },
                h('select', { value: coverDraft.layout, onChange: e => updateCoverField('layout', e.target.value) },
                  ...NOVEL_COVER_LAYOUT_IDS.map(id => h('option', { key: id, value: id }, t('novelCoverLayout_' + id))))),
              h(Field, { label: t('novelCoverRatioLabel') },
                h('select', { value: coverDraft.ratio, onChange: e => updateCoverField('ratio', e.target.value) },
                  ...NOVEL_COVER_RATIO_IDS.map(id => h('option', { key: id, value: id }, t('novelCoverRatio_' + id.replace(':', '_')))))),
              h(Field, { label: t('novelCoverTitleScaleLabel') },
                h('select', { value: coverDraft.titleScale, onChange: e => updateCoverField('titleScale', e.target.value) },
                  ...['compact', 'normal', 'large'].map(sc => h('option', { key: sc, value: sc }, t('novelCoverScale_' + sc)))))),
            h('label', { className: c('novel-cover-check-row') },
              h('input', { type: 'checkbox', checked: coverDraft.showFrame !== false, onChange: e => updateCoverField('showFrame', e.target.checked) }),
              h('span', null, t('novelCoverShowFrame')))),

          h('section', { className: c('novel-cover-card') },
            h('div', { className: c('novel-cover-card-head') },
              h('h4', null, t('novelCoverArtSectionTitle')),
              (coverDraft.artAssetId || activeCoverArtUrl) && h(Button, { small: true, subtle: true, disabled: !!coverBusy || !!busy, onClick: clearCoverArt },
                h(Icon, { kind: 'trash', size: 12 }), t('novelCoverClearArtBtn'))),
            h(Field, { label: t('novelCoverArtPromptLabel') },
              h('textarea', {
                rows: 3,
                maxLength: 1000,
                value: coverDraft.artPrompt,
                placeholder: t('novelCoverArtPromptHint'),
                onChange: e => updateCoverField('artPrompt', e.target.value),
              })),
            (coverDraft.artAssetId || activeCoverArtUrl) && h(Field, { label: t('novelCoverOverlayLabel', { pct: coverDraft.overlayOpacity }) },
              h('input', {
                type: 'range',
                min: 0,
                max: 85,
                step: 1,
                value: coverDraft.overlayOpacity,
                onChange: e => updateCoverField('overlayOpacity', Number(e.target.value)),
              })),
            h('input', {
              ref: coverFileInputRef,
              type: 'file',
              accept: 'image/png,image/jpeg,image/webp',
              style: { display: 'none' },
              onChange: e => {
                const f = e.target.files?.[0];
                e.target.value = '';
                if (f) void uploadCoverArtFile(f);
              },
            }),
            h('div', { className: c('actions') },
              h(Button, { small: true, subtle: true, disabled: !!coverBusy || !!busy, onClick: () => coverFileInputRef.current?.click() },
                h(Icon, { kind: 'images', size: 13 }),
                t('novelCoverUploadArtBtn')),
              imageConfigured
                ? h(Button, { small: true, disabled: !!coverBusy || !!busy, onClick: () => setCoverConfirmArt(v => !v) },
                    h(Icon, { kind: 'spark', size: 13 }),
                    t(coverBusy === 'ai-art' ? 'novelCoverAiArtBusy' : 'novelCoverAiArtBtn'))
                : onSettings && h(Button, { small: true, subtle: true, onClick: () => onSettings('image') },
                    h(Icon, { kind: 'settings', size: 13 }),
                    t('novelCoverOpenSettings'))),
            !imageConfigured && h('small', { className: c('muted') }, t('novelCoverImageNotConfigured')),
            coverConfirmArt && h('div', { className: c('novel-cover-confirm'), role: 'region', 'aria-label': t('novelCoverAiArtBtn') },
              h('p', null, t('novelCoverAiArtConfirmHint')),
              h('div', { className: c('actions') },
                h(Button, { small: true, primary: true, disabled: !!coverBusy || !!busy, onClick: () => void generateNovelCoverArt() }, t('novelCoverConfirmArtBtn')),
                h(Button, { small: true, subtle: true, onClick: () => setCoverConfirmArt(false) }, t('cancel')))))));
    };
    const memoryDesk = () => h('div', { className: c('novel-desk-body') },
      h('details', { className: c('novel-bible'), open: pinForm ? true : undefined }, h('summary', null, t('novelAuthorCanon')),
        h('p', { className: c('muted') }, t('novelAuthorCanonHelp')),
        book.brief.canon && h('p', { className: c('novel-volume-arc') }, book.brief.canon),
        !!book.bible?.rules.length && h('ul', null, ...book.bible.rules.map((rule, index) => h('li', { key: index }, rule))),
        h(Button, { small: true, subtle: true, disabled: !!busy, onClick: () => {
          setTab('brief');
          requestAnimationFrame(() => {
            if (canonDetails.current) canonDetails.current.open = true;
            canonDetails.current?.querySelector('summary')?.focus();
          });
        } }, t('novelViewCanonSource')),
        h('strong', null, t('novelPinnedFacts')),
        ...(book.pins ?? []).map(pin => h('div', { className: c('row'), key: pin.id }, h('strong', null, pin.subject), h('p', null, pin.statement),
          h(Button, { small: true, subtle: true, disabled: !!busy, onClick: () => savePin(pin.id) }, t('novelUnpin')))),
        pinForm ? h(React.Fragment, null,
          field('pinSubject', t('novelPinSubject'), { maxLength: 120, value: pinForm.subject, onChange: event => setPinForm({ ...pinForm, subject: event.target.value }) }),
          textarea('pinStatement', t('novelPinStatement'), { rows: 3, maxLength: 420, value: pinForm.statement, onChange: event => setPinForm({ ...pinForm, statement: event.target.value }) }),
          h('div', { className: c('actions') }, h(Button, { small: true, primary: true, disabled: !!busy || !pinForm.subject.trim() || !pinForm.statement.trim(), onClick: () => savePin() }, t('novelSave')),
            h(Button, { small: true, subtle: true, disabled: !!busy, onClick: () => setPinForm(null) }, t('cancel'))))
          : h(Button, { small: true, disabled: !!busy || book.pins?.length >= 32, onClick: () => setPinForm({ subject: '', statement: '' }) }, t('novelPinAdd'))),
      h('div', { className: c('novel-form-grid') },
        h(Field, { label: t('novelMemoryType') }, h('select', { value: memoryKind, onChange: event => { setMemoryKind(event.target.value); setMemoryOffset(0); } },
          ...['facts', 'knowledge', 'object', 'open', 'threads', 'plans', 'review'].map(kind => h('option', { value: kind, key: kind }, t('novelMemory_' + kind))))),
        field('memorySearch', t('novelMemorySearch'), { type: 'search', value: memoryQuery, maxLength: 120, onChange: event => { setMemoryQuery(event.target.value); setMemoryOffset(0); } })),
      memoryKind === 'plans' && h('p', { className: c('muted') }, t('novelMemoryPlanHelp')),
      memoryKind === 'review' && h('p', { className: c('muted') }, t('novelMemoryReviewHelp')),
      !archivePage ? h('p', { role: 'status' }, t('novelLoading')) : archivePage.failed
        ? h('p', { className: c('muted') }, t('novelMemoryLoadFailed')) : !archivePage.total
        ? h('p', { className: c('muted') }, t(memoryKind === 'review' ? 'novelMemoryReviewEmpty' : memoryKind === 'plans' ? 'novelMemoryPlanEmpty' : 'novelMemoryEmpty'))
        : h(React.Fragment, null,
            ...archivePage.items.map(memoryEntry),
            (memoryOffset > 0 || archivePage.total > 24) && h('div', { className: c('actions') },
              h(Button, { small: true, disabled: !memoryOffset, onClick: () => setMemoryOffset(memoryOffset - 24) }, t('novelPreviousPage')),
              h(Button, { small: true, disabled: memoryOffset + 24 >= archivePage.total, onClick: () => setMemoryOffset(memoryOffset + 24) }, t('novelNextPage')))));

    const isReviewRole = modelMenuRole === 'review';
    const reviewCfg = settings?.review || { provider: '', model: '', reasoningEffort: 'auto' };
    const isIndependentReview = !!(reviewCfg.provider && reviewCfg.model);
    const activeRoleProv = isReviewRole
      ? (isIndependentReview ? reviewCfg.provider : (isCustomModel ? novelModel.provider : (settings?.text?.provider || catalog?.defaultSelection?.provider || '')))
      : (isCustomModel ? novelModel.provider : (settings?.text?.provider || catalog?.defaultSelection?.provider || ''));
    const activeRoleModel = isReviewRole
      ? (isIndependentReview ? reviewCfg.model : (isCustomModel ? novelModel.model : (settings?.text?.model || catalog?.defaultSelection?.model || '')))
      : (isCustomModel ? novelModel.model : (settings?.text?.model || catalog?.defaultSelection?.model || ''));
    const activeNovelLatency = modelLatencies?.[novelLatencyKey(activeRoleProv, activeRoleModel)]
      || (!isCustomModel && !isReviewRole ? modelLatencies?.[novelLatencyKey('', '')] : null);
    const hasAnyLatency = Object.values(modelLatencies || {}).some(v => v?.status === 'online' || v?.status === 'offline');
    const matchesOnline = (provId, modelId) => !onlineOnlyFilter || modelLatencies?.[novelLatencyKey(provId, modelId)]?.status === 'online';
    const visibleNovelProviders = (!qModel && !onlineOnlyFilter)
      ? filteredModelProviders
      : filteredModelProviders.map(prov => ({
          ...prov,
          models: (prov.models || []).filter(m => matchesOnline(prov.id, m.id)),
        })).filter(prov => prov.models.length > 0);
    const pinnedNovelModels = (favoriteModels || []).filter(fav => {
      const exists = modelProviders.some(p => p.id === fav.provider && (p.models || []).some(m => m.id === fav.model));
      if (!exists) return false;
      if (qModel && !`${fav.provider} ${fav.model} ${fav.name || ''}`.toLowerCase().includes(qModel)) return false;
      return matchesOnline(fav.provider, fav.model);
    });
    const activeSelectionProv = isReviewRole ? (isIndependentReview ? reviewCfg.provider : '') : (isCustomModel ? novelModel.provider : '');
    const activeSelectionModel = isReviewRole ? (isIndependentReview ? reviewCfg.model : '') : (isCustomModel ? novelModel.model : '');
    const activeEffortVal = isReviewRole ? (reviewCfg.reasoningEffort || 'auto') : (novelModel.reasoningEffort || 'auto');
    let fastestNovelOnline = null;
    for (const prov of modelProviders) {
      for (const m of prov.models || []) {
        const entry = modelLatencies?.[novelLatencyKey(prov.id, m.id)];
        if (!entry || entry.status !== 'online' || !Number.isFinite(entry.latencyMs)) continue;
        if (!fastestNovelOnline || entry.latencyMs < fastestNovelOnline.latencyMs) {
          fastestNovelOnline = { provider: prov.id, model: m.id, name: m.name || m.id, latencyMs: entry.latencyMs };
        }
      }
    }
    const selectPopoverModel = (provId, modelId, modelName) => {
      if (isReviewRole) {
        if (!onSaveReviewModel) return;
        const payload = provId && modelId
          ? { provider: provId, model: modelId, reasoningEffort: activeEffortVal }
          : { provider: '', model: '', reasoningEffort: activeEffortVal };
        void Promise.resolve(onSaveReviewModel(payload)).then(() => {
          setModelMenuOpen(false);
          onNotify?.(provId && modelId ? t('novelModelSelected', { model: modelName || modelId }) : t('dualReviewFollowWriting'));
        }).catch(setError);
        return;
      }
      if (!provId || !modelId) {
        applyNovelModel({ mode: 'default', provider: '', model: '', reasoningEffort: 'auto' }, t('novelModelResetDefault'));
        return;
      }
      applyNovelModel({
        mode: 'custom',
        provider: provId,
        model: modelId,
        reasoningEffort: novelModel.reasoningEffort || 'auto',
      }, t('novelModelSelected', { model: modelName || modelId }));
    };
    const renderNovelModelRow = (provId, m, keyPrefix = '') => {
      const selected = activeSelectionProv === provId && activeSelectionModel === m.id;
      const rowLatency = modelLatencies?.[novelLatencyKey(provId, m.id)];
      const pinned = Array.isArray(favoriteModels) && favoriteModels.some(item => item?.provider === provId && item?.model === m.id);
      return h('div', { key: keyPrefix + provId + '::' + m.id, className: c('model-row-wrap') },
        h('button', {
          type: 'button',
          className: c('novel-model-item') + (selected ? ' ' + c('novel-model-item-active') : ''),
          onClick: () => selectPopoverModel(provId, m.id, m.name || m.id),
        },
          h('span', null, m.name || m.id),
          rowLatency && renderLatencyPill(rowLatency, t, true),
          selected && h(Icon, { kind: 'check', size: 13 })),
        onPingModel && h('button', {
          type: 'button',
          className: c('model-ping-btn'),
          title: t('modelLatencyTooltip'),
          'aria-label': `${t('modelLatencyTestBtn')} ${m.name || m.id}`,
          disabled: rowLatency?.status === 'testing',
          onClick: e => { e.stopPropagation(); void onPingModel(provId, m.id); },
        }, h(Icon, { kind: 'zap', size: 11 })),
        onToggleFavorite && h('button', {
          type: 'button',
          className: c('model-star-btn') + (pinned ? ' ' + c('model-star-active') : ''),
          title: t(pinned ? 'modelUnpinTooltip' : 'modelPinTooltip'),
          'aria-label': t(pinned ? 'modelUnpinTooltip' : 'modelPinTooltip'),
          'aria-pressed': pinned,
          onClick: e => { e.stopPropagation(); onToggleFavorite(provId, m.id, m.name || m.id); },
        }, h(Icon, { kind: 'star', size: 11 })));
    };

    const modelControl = () => h('div', { className: c('novel-model-wrap'), ref: modelMenuRef },
      h('button', {
        type: 'button',
        className: c('novel-model-pill') + (isCustomModel ? ' ' + c('novel-model-pill-custom') : ''),
        'aria-expanded': modelMenuOpen,
        disabled: busy === 'generate',
        title: isIndependentReview
          ? `${selectedModelDisplay} / ${t('modelRoleReview')}: ${reviewCfg.model}`
          : `${t('novelModelTitle')}: ${selectedModelDisplay}`,
        onClick: () => setModelMenuOpen(open => !open),
      },
        h(Icon, { kind: 'cube', size: 14 }),
        h('span', null, selectedModelDisplay),
        activeNovelLatency && renderLatencyPill(activeNovelLatency, t, true),
        isCustomModel && h('span', { className: c('novel-model-tag') },
          novelModel.reasoningEffort && novelModel.reasoningEffort !== 'auto'
            ? t('effortShort_' + novelModel.reasoningEffort)
            : t('novelModelCustomBadge')),
        isIndependentReview && h('span', { className: c('novel-model-tag') }, `${t('modelRoleReview')} · ${reviewCfg.model}`),
        h(Icon, { kind: 'down', size: 12 })),
      modelMenuOpen && h('div', { className: c('novel-model-popover'), role: 'menu' },
        h('div', { className: c('novel-model-head') },
          h('strong', null, t('novelModelTitle')),
          h('div', { className: c('model-popover-head-actions') },
            onPingModel && h('button', {
              type: 'button',
              className: c('model-ping-btn'),
              title: t('modelLatencyTooltip'),
              disabled: activeNovelLatency?.status === 'testing',
              onClick: () => void onPingModel(activeRoleProv, activeRoleModel),
            }, h(Icon, { kind: 'zap', size: 12 }), h('span', null, t('modelLatencyTestBtn'))),
            onRefreshCatalog && h('button', {
              type: 'button',
              className: c('icon-btn'),
              title: t('novelModelRefresh'),
              'aria-label': t('novelModelRefresh'),
              onClick: () => void onRefreshCatalog(),
            }, h(Icon, { kind: 'refresh', size: 13 })))),
        h('div', { className: c('model-role-tabs') },
          h('button', {
            type: 'button',
            className: c('model-role-tab') + (!isReviewRole ? ' ' + c('model-role-tab-active') : ''),
            onClick: () => setModelMenuRole('text'),
          }, t('dualModelTabWriting')),
          h('button', {
            type: 'button',
            className: c('model-role-tab') + (isReviewRole ? ' ' + c('model-role-tab-active') : ''),
            onClick: () => setModelMenuRole('review'),
          }, t('dualModelTabReview'))),
        h('p', { className: c('novel-model-hint') }, t(isReviewRole ? 'novelReviewSyncHint' : 'novelModelScopeHint')),
        (totalModelCount > 8 || hasAnyLatency) && h('div', { className: c('model-search-row') },
          h('input', {
            type: 'search',
            autoFocus: true,
            className: c('novel-model-search'),
            value: modelSearch,
            placeholder: t('novelModelSearch'),
            'aria-label': t('novelModelSearch'),
            onChange: event => setModelSearch(event.target.value),
          }),
          hasAnyLatency && h('button', {
            type: 'button',
            className: c('model-filter-pill') + (onlineOnlyFilter ? ' ' + c('model-filter-pill-active') : ''),
            'aria-pressed': onlineOnlyFilter,
            onClick: () => setOnlineOnlyFilter(v => !v),
          }, t('modelFilterOnlineOnly'))),
        fastestNovelOnline && !(activeSelectionProv === fastestNovelOnline.provider && activeSelectionModel === fastestNovelOnline.model) && h('button', {
          type: 'button',
          className: c('model-fastest-btn'),
          onClick: () => selectPopoverModel(fastestNovelOnline.provider, fastestNovelOnline.model, fastestNovelOnline.name),
        }, h(Icon, { kind: 'zap', size: 12 }), h('span', null, t('modelPickFastest', { model: fastestNovelOnline.name, latency: novelFormatLatencyMs(fastestNovelOnline.latencyMs) }))),
        h('button', {
          type: 'button',
          className: c('novel-model-item') + (!activeSelectionProv && !activeSelectionModel ? ' ' + c('novel-model-item-active') : ''),
          onClick: () => selectPopoverModel('', '', ''),
        },
          h(Icon, { kind: 'spark', size: 13 }),
          h('span', null, isReviewRole ? t('dualReviewFollowWriting') : t('novelModelFollowDefault', { model: globalDefaultModelName })),
          !activeSelectionProv && !activeSelectionModel && h(Icon, { kind: 'check', size: 13 })),
        pinnedNovelModels.length > 0 && h('div', { className: c('model-pinned-section') },
          h('small', { className: c('model-pinned-head') }, h(Icon, { kind: 'star', size: 11 }), ' ', t('modelPinnedHeading')),
          ...pinnedNovelModels.map(fav => renderNovelModelRow(fav.provider, { id: fav.model, name: fav.name || fav.model }, 'fav::'))),
        h('div', { className: c('novel-model-list') },
          visibleNovelProviders.length === 0
            ? h('p', { className: c('muted') }, t('novelModelEmpty'))
            : visibleNovelProviders.map((prov, pIdx) => {
                const isActiveProv = activeSelectionProv === prov.id;
                const defaultOpen = isActiveProv || (!activeSelectionProv && pIdx === 0);
                const isOpen = !!qModel || onlineOnlyFilter || (Object.hasOwn(expandedModelProviders, prov.id) ? !!expandedModelProviders[prov.id] : defaultOpen);
                let testedCount = 0, onlineCount = 0;
                for (const m of prov.models || []) {
                  const st = modelLatencies?.[novelLatencyKey(prov.id, m.id)];
                  if (st && ['online', 'offline'].includes(st.status)) {
                    testedCount++;
                    if (st.status === 'online') onlineCount++;
                  }
                }
                const groupBusy = !!pending['pingGroup:' + prov.id];
                return h('div', { key: prov.id, className: c('novel-model-group') },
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
                      testedCount > 0 && h('span', { className: c('model-group-health') }, t('modelGroupOnlineSummary', { online: onlineCount, total: prov.models.length })),
                      h('span', { className: c('model-accordion-count') }, t('modelGroupCount', { count: prov.models.length })),
                      h(Icon, { kind: isOpen ? 'down' : 'right', size: 11 })),
                    onPingProviderGroup && h('button', {
                      type: 'button',
                      className: c('model-group-ping-btn'),
                      title: t('modelGroupPingTooltip'),
                      disabled: groupBusy,
                      onClick: e => { e.stopPropagation(); void onPingProviderGroup(prov.id, prov.models.map(m => m.id), prov.name); },
                    }, h(Icon, { kind: 'zap', size: 11 }), h('span', null, t('modelGroupPingBtn')))),
                  isOpen && prov.models.map(m => renderNovelModelRow(prov.id, m)));
              })),
        (isCustomModel || isReviewRole) && h('div', { className: c('novel-model-effort') },
          h('small', null, t('novelModelEffortLabel')),
          h('div', { className: c('dual-model-effort-row') },
            ...['auto', 'low', 'medium', 'high'].map(opt => h('button', {
              type: 'button',
              key: opt,
              className: c('dual-effort-pill') + (activeEffortVal === opt ? ' ' + c('dual-effort-active') : ''),
              onClick: () => {
                if (isReviewRole) {
                  if (!onSaveReviewModel) return;
                  void Promise.resolve(onSaveReviewModel({
                    provider: isIndependentReview ? reviewCfg.provider : '',
                    model: isIndependentReview ? reviewCfg.model : '',
                    reasoningEffort: opt,
                  })).catch(setError);
                } else {
                  applyNovelModel({ ...novelModel, reasoningEffort: opt }, '', true);
                }
              },
            }, t('effortShort_' + opt))))),
        h('div', { className: c('novel-model-foot') },
          !isReviewRole && isCustomModel && onSaveGlobalModel && h(Button, {
            small: true,
            subtle: true,
            onClick: () => void Promise.resolve(onSaveGlobalModel(novelModel)).then(() => {
              onNotify?.(t('novelModelSyncedGlobal'));
            }).catch(setError),
          }, t('novelModelSyncGlobal')),
          onSettings && h(Button, {
            small: true,
            subtle: true,
            onClick: () => { setModelMenuOpen(false); onSettings('text'); },
          }, h(Icon, { kind: 'settings', size: 13 }), t('dualManageModelsBtn')))));

    const buildClientNovelChatContext = () => {
      if (!book) return '';
      const lines = [
        `书名：${book.brief.title || ''}`,
        book.brief.genre ? `题材：${book.brief.genre}` : '',
        book.brief.premise ? `核心梗概：${book.brief.premise}` : '',
        book.brief.canon ? `作者设定：${book.brief.canon.slice(0, 1200)}` : '',
        book.bible?.logline ? `一句话主线：${book.bible.logline}` : '',
        book.bible?.arc ? `全书主线：${book.bible.arc.slice(0, 1200)}` : '',
        chapterDraft?.title ? `当前章节：${chapterDraft.title}` : '',
        chapterDraft?.body ? `当前章节正文节选：\n${chapterDraft.body.slice(0, 2800)}` : '',
      ].filter(Boolean);
      return lines.join('\n\n');
    };
    const sendNovelChat = async overrideText => {
      const text = String(overrideText ?? chatInput).trim();
      if (!text || chatSending) return;
      if (!overrideText) setChatInput('');
      setChatError(null);
      const bookScopeId = book?.id || null;
      const userMsg = { id: novelLaunchId(), role: 'user', content: text, createdAt: Date.now() };
      const historyForApi = chatMessages.slice(-12).map(m => ({ role: m.role, content: String(m.content || '').slice(0, 4000) }));
      const withUser = [...chatMessages, userMsg].slice(-40);
      setChatMessages(withUser);
      writeNovelChatLocal(bookScopeId, withUser);

      const controller = new AbortController();
      chatAbortRef.current = controller;
      setChatSending(true);
      try {
        let replyText = '';
        if (bookScopeId) {
          try {
            const res = await request({
              action: 'novel.chat',
              id: bookScopeId,
              message: text,
              ...(chapterId ? { chapterId } : {}),
              ...(volume?.id ? { volumeId: volume.id } : {}),
              ...(historyForApi.length ? { history: historyForApi } : {}),
              ...(activeModelPayload ? { model: activeModelPayload } : {}),
            }, controller.signal);
            replyText = String(res?.reply || '').trim();
          } catch (err) {
            if (controller.signal.aborted) throw err;
            if (!novelLaunchIsStaleActionError(err)) throw err;
            const chatRes = await request({
              action: 'prose.chat',
              mode: 'discuss',
              applyToNote: false,
              instruction: text,
              materials: buildClientNovelChatContext(),
              history: historyForApi,
            }, controller.signal);
            replyText = String(chatRes?.reply || chatRes?.body || '').trim();
          }
        } else {
          const chatRes = await request({
            action: 'prose.chat',
            mode: 'discuss',
            applyToNote: false,
            instruction: text,
            materials: '',
            history: historyForApi,
          }, controller.signal);
          replyText = String(chatRes?.reply || chatRes?.body || '').trim();
        }
        if (controller.signal.aborted) return;
        const assistantMsg = {
          id: novelLaunchId(),
          role: 'assistant',
          content: replyText || t('novelChatFallbackError'),
          createdAt: Date.now(),
        };
        const nextList = [...withUser, assistantMsg].slice(-40);
        setChatMessages(nextList);
        writeNovelChatLocal(bookScopeId, nextList);
      } catch (err) {
        if (!controller.signal.aborted) {
          setChatError(err?.message || t('novelChatFallbackError'));
        }
      } finally {
        if (chatAbortRef.current === controller) chatAbortRef.current = null;
        setChatSending(false);
      }
    };
    const clearNovelChat = () => {
      chatAbortRef.current?.abort();
      setChatSending(false);
      setChatError(null);
      setChatMessages([]);
      writeNovelChatLocal(book?.id || null, []);
    };
    const novelChatPane = () => {
      const ctxLabel = book
        ? (chapterDraft?.title
            ? t('novelChatContextChapter', { title: book.brief.title, chapter: chapterDraft.title })
            : t('novelChatContextBook', { title: book.brief.title }))
        : t('novelChatContextEmpty');
      const starterPrompts = [
        t('novelChatPrompt1'),
        t('novelChatPrompt2'),
        t('novelChatPrompt3'),
        t('novelChatPrompt4'),
      ];
      return h('aside', { className: c('novel-chat-pane'), 'aria-label': t('novelChatTitle') },
        h('div', { className: c('novel-chat-head') },
          h('div', null,
            h('h4', null, h(Icon, { kind: 'comment', size: 14 }), t('novelChatTitle')),
            h('small', { className: c('novel-chat-ctx'), title: ctxLabel }, ctxLabel)),
          h('div', { className: c('actions') },
            chatMessages.length > 0 && h(Button, { small: true, subtle: true, onClick: clearNovelChat }, t('novelChatClearBtn')),
            h('button', {
              type: 'button',
              className: c('icon-btn'),
              'aria-label': t('close'),
              title: t('close'),
              onClick: () => setChatOpen(false),
            }, h(Icon, { kind: 'close', size: 14 })))),
        h('div', { className: c('novel-chat-body'), ref: chatListRef },
          chatMessages.length === 0
            ? h('div', { className: c('novel-chat-empty') },
                h('strong', null, t('novelChatEmptyTitle')),
                h('p', { className: c('muted') }, t('novelChatEmptyHint')),
                h('div', { className: c('novel-chat-chips') },
                  ...starterPrompts.map((promptText, idx) => h('button', {
                    type: 'button',
                    key: idx,
                    className: c('novel-chat-chip'),
                    disabled: chatSending,
                    onClick: () => void sendNovelChat(promptText),
                  }, promptText))))
            : chatMessages.map(msg => h('article', {
                key: msg.id,
                className: c('novel-chat-msg') + ' ' + c(msg.role === 'user' ? 'novel-chat-msg-user' : 'novel-chat-msg-assistant'),
              },
                msg.role === 'assistant' && renderChatMarkdown
                  ? renderChatMarkdown(msg.content)
                  : h('p', { className: c('novel-chat-plain') }, msg.content),
                msg.role === 'assistant' && h('div', { className: c('novel-chat-msg-foot') },
                  h(Button, {
                    small: true,
                    subtle: true,
                    onClick: () => void copyToClipboard(msg.content, t('novelChatCopiedToast')),
                  }, h(Icon, { kind: 'copy', size: 12 }), t('novelChatCopyBtn'))))),
          chatSending && h('div', { className: c('novel-chat-thinking'), role: 'status' },
            h('i', { className: c('pulse-dot') }),
            h('span', null, t('novelChatSending')))),
        chatError && h('div', { className: c('novel-chat-err'), role: 'alert' },
          h('span', null, chatError),
          h('button', { type: 'button', className: c('icon-btn'), 'aria-label': t('dismiss'), onClick: () => setChatError(null) }, h(Icon, { kind: 'close', size: 12 }))),
        h('form', {
          className: c('novel-chat-foot'),
          onSubmit: e => { e.preventDefault(); void sendNovelChat(); },
        },
          h('textarea', {
            ref: chatInputRef,
            rows: 3,
            maxLength: 4000,
            className: c('novel-chat-input'),
            value: chatInput,
            placeholder: t('novelChatPlaceholder'),
            onChange: e => setChatInput(e.target.value),
            onKeyDown: e => {
              if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
                e.preventDefault();
                void sendNovelChat();
              }
            },
          }),
          h('div', { className: c('novel-chat-foot-bar') },
            h('small', { className: c('muted') }, t('novelChatSub')),
            chatSending
              ? h(Button, { small: true, subtle: true, onClick: () => chatAbortRef.current?.abort() }, t('novelChatStopBtn'))
              : h(Button, { type: 'submit', small: true, primary: true, disabled: !chatInput.trim() },
                  h(Icon, { kind: 'send', size: 13 }),
                  t('novelChatSendBtn')))));
    };

    return h('section', { className: c('page') + ' ' + c('novel-page'), onKeyDown: saveKey, hidden: !visible },
      error && h('div', { className: c('notice') + ' ' + c('novel-error'), role: 'alert' },
        h('p', null, error.code === 'novel-conflict' ? t('novelConflict')
          : error.code === 'novel-candidate-changed' ? t('novelCandidateChanged')
          : novelIsBusyError(error) ? t('novelBusyStale')
          : ['not-configured', 'forbidden', 'invalid-input'].includes(error.code) && !loaded ? t('novelHostUnavailable')
          : ['not-configured', 'model-unavailable'].includes(error.code) ? t('novelErrorNotConfigured')
          : error.code === 'model-truncated' ? t('novelErrorTruncated')
          : error.code === 'invalid-model-output' ? (error.message ? `${t('novelErrorInvalidOutput')} — ${error.message}` : t('novelErrorInvalidOutput'))
          : error.code === 'novel-body-required' ? t('novelErrorBodyRequired')
          : error.code === 'novel-outline-exists' ? t('novelErrorOutlineExists')
          : error.code === 'novel-title-required' ? t('novelTitleRequired')
          : error.code === 'novel-premise-required' ? t('novelPremiseRequired')
          : error.code === 'novel-revision-not-needed' ? t('novelNoIssues')
          : error.code === 'novel-import-limit' ? t('novelImportLimit')
          : error.code === 'novel-import-empty' ? t('novelImportEmpty')
          : error.code === 'novel-launch-invalid' ? t('novelLaunchInvalid')
          : error.code === 'novel-launch-fallback-failed' ? t('novelLaunchFallbackError')
          : (error.message || t('novelRequestFailed'))),
        h('div', { className: c('actions') },
          !loaded && h(Button, { small: true, onClick: () => setLoadCount(count => count + 1) }, t('refresh')),
           (error.code === 'novel-conflict' || novelIsBusyError(error)) && book && h(React.Fragment, null,
             error.code === 'novel-conflict' && dirty && h(Button, { small: true, onClick: exportLocalEdits }, t('novelExportEdits')),
             h(Button, { small: true, onClick: reloadNovel }, t(error.code !== 'novel-conflict' || !dirty ? 'reload'
               : chapterBodyDirty && !chapterPlanDirty && !briefDirty && !bibleDirty && !bodyBackupFailed ? 'novelReloadSaved' : 'discard'))),
          error.code === 'novel-candidate-changed' && h(Button, { small: true, onClick: () => { setError(null); refreshCandidate(value => value + 1); } }, t('refresh')),
          loaded && h(Button, { small: true, subtle: true, onClick: () => setError(null) }, t('dismiss')))),
      !loaded ? (!error && h(Empty, { icon: 'text', title: t('novelLoading') }))
        : h('div', { className: c('novel-layout') + (focusMode && book ? ' ' + c('novel-layout-focus') : '') + (chatOpen ? ' ' + c('novel-layout-chat') : ''), 'data-view': mobileDetail ? 'detail' : 'list' },
          h('aside', { className: c('novel-rail'), 'aria-label': t('novelLibrary') },
            h('div', { className: c('novel-rail-head') },
              h('h3', null, t('novelLibrary')),
              h('div', { className: c('novel-rail-actions') },
                h(Button, { small: true, subtle: true, disabled: !loaded || !!busy, onClick: () => startNew('short') }, h(Icon, { kind: 'spark', size: 13 }), t('novelShortNew')),
                h(Button, { small: true, subtle: true, disabled: !loaded || !!busy, onClick: () => startNew('serial') }, h(Icon, { kind: 'plus', size: 13 }), t('novelNew')))),
            books.length > 0 && h('div', { className: c('novel-rail-filters'), role: 'tablist', 'aria-label': t('novelFormatLabel') },
              ...['all', 'serial', 'short'].map(fk => h('button', {
                type: 'button', key: fk, role: 'tab', 'aria-selected': libraryFilter === fk,
                className: c('novel-rail-filter') + (libraryFilter === fk ? ' ' + c('novel-rail-filter-active') : ''),
                onClick: () => setLibraryFilter(fk),
              }, t('novelRailFilter_' + fk)))),
            visibleBooks.length === 0
              ? h('p', { className: c('muted') }, t(books.length === 0 ? 'novelLibraryEmpty' : 'novelRailFilterEmpty'))
              : visibleBooks.map(item => {
                  const activeItem = work?.id === item.id ? { phase, ...(workMeta || {}) } : item.activeGeneration;
                  const itemHealth = activeItem ? classifyTaskHealth({ _liveNovel: true, status: 'running', ...activeItem }) : null;
                  const itemShort = item.format === 'short';
                  const pct = Math.min(100, Math.round(((item.drafted || 0) / Math.max(1, item.chapterCount || 1)) * 100));
                  const shelfCoverSrc = (localCoverPng?.bookId === item.id ? localCoverPng.dataUrl : '')
                    || (item.coverAssetId && assetUrl ? assetUrl(item.coverAssetId) : '');
                  return h('button', { type: 'button', key: item.id, className: c('novel-rail-row'), 'aria-pressed': item.id === book?.id, disabled: !!busy, onClick: () => loadBook(item.id) },
                    h('span', { className: c('novel-book-thumb') + ' ' + c(itemShort ? 'novel-book-thumb-short' : 'novel-book-thumb-serial'), 'aria-hidden': true },
                      shelfCoverSrc
                        ? h('img', { src: shelfCoverSrc, alt: '', className: c('novel-book-thumb-img'), loading: 'lazy' })
                        : h(React.Fragment, null,
                            h('i', { className: c('novel-book-spine') }),
                            h('svg', { viewBox: '0 0 24 24', className: c('novel-book-emblem'), 'aria-hidden': true },
                              itemShort
                                ? h('path', { d: 'M12 4l1.8 4.4L18 10.2l-4.2 1.8L12 16.5l-1.8-4.5L6 10.2l4.2-1.8z', fill: 'currentColor', opacity: 0.78 })
                                : h(React.Fragment, null,
                                    h('circle', { cx: 12, cy: 9, r: 3.5, fill: 'none', stroke: 'currentColor', strokeWidth: 1.5, opacity: 0.75 }),
                                    h('line', { x1: 7, y1: 16, x2: 17, y2: 16, stroke: 'currentColor', strokeWidth: 1.5, strokeLinecap: 'round', opacity: 0.6 })))),
                      h('span', { className: c('novel-book-prog') },
                        h('i', { className: c('novel-book-prog-fill'), style: { width: pct + '%' } }))),
                    h('span', null,
                      h('span', { className: c('novel-rail-title-line') },
                        h('strong', null, item.title),
                        itemShort && h('span', { className: c('novel-format-badge') }, t('novelFormatShortBadge'))),
                      activeItem
                        ? h('small', { className: c('novel-rail-live') }, h('i', { className: c('traffic-dot') + ' ' + c('traffic-dot-' + (itemHealth?.light || 'green')) }), ' ', t('novelRailGenerating', { phase: t('novelPhase_' + (activeItem.phase || 'draft')) }))
                        : itemShort
                          ? h('small', null, t('novelShortRailMeta', { drafted: item.drafted, total: item.chapterCount, units: (item.units || 0).toLocaleString() }))
                          : h('small', null, item.chapterCount > 0
                            ? t('novelResumeBook', { drafted: item.drafted, total: item.chapterCount })
                            : t('novelDrafted', { drafted: item.drafted, total: item.chapterCount }))));
                }),
            book && h(React.Fragment, null,
              h('h3', null, t('novelProject')),
              h('button', { type: 'button', className: c('novel-rail-row'), 'aria-pressed': tab === 'brief', onClick: () => { setTab('brief'); setMobileDetail(true); } },
                h(Icon, { kind: 'design', size: 14 }), h('span', null, t('novelBrief'))),
              h('button', { type: 'button', className: c('novel-rail-row'), 'aria-pressed': tab === 'cover', onClick: () => { setTab('cover'); setMobileDetail(true); } },
                h(Icon, { kind: 'images', size: 14 }), h('span', null, t('novelCoverNav'))),
              isShortBook && h('button', { type: 'button', className: c('novel-rail-row'), 'aria-pressed': tab === 'short-preview', disabled: !!busy, onClick: openShortPreview },
                h(Icon, { kind: 'book', size: 14 }), h('span', null, t('novelShortPreviewNav'))),
              h('button', { type: 'button', className: c('novel-rail-row'), 'aria-pressed': tab === 'memory', onClick: () => { setTab('memory'); setMobileDetail(true); } },
                h(Icon, { kind: 'check', size: 14 }), h('span', null, t('novelContinuity'))),
              !isShortBook && h(React.Fragment, null,
                h('h3', null, t('novelVolumes')),
                ...book.volumes.map(item => h('button', { type: 'button', key: item.id, className: c('novel-rail-row'), 'aria-pressed': item.id === volume?.id && tab === 'volume', disabled: !!busy, onClick: () => openVolume(item.id) },
                  h(Icon, { kind: 'book', size: 14 }), h('span', null, h('strong', null, item.title)))),
                h(Button, { small: true, subtle: true, disabled: !!busy || book.volumes.length >= 100, onClick: startVolume }, h(Icon, { kind: 'plus', size: 13 }), t('novelAddVolume'))),
              chapters.length > 0 && h('div', { className: c('vis-novel-pace') },
                (() => {
                  const totalCh = Math.max(1, chapters.length);
                  const doneCh = chapters.filter(ch => ch.hasBody).length;
                  const paceStart = chapterPosition >= 0 && chapters.length > 20
                    ? Math.max(0, Math.min(chapters.length - 20, chapterPosition - 10))
                    : 0;
                  const sampleCh = chapters.slice(paceStart, paceStart + 20);
                  const targetUnits = Number(book?.brief?.target) || 0;
                  const maxW = Math.max(1, targetUnits || 1, ...sampleCh.map(ch => Number(ch.units || 0)));
                  return h(React.Fragment, null,
                    h('div', { className: c('vis-novel-pace-head') },
                      h('small', null, t('visNovelPaceTitle', { done: doneCh, total: chapters.length })),
                      h('button', { type: 'button', className: c('vis-novel-node-btn'), onClick: () => { setTab('memory'); setMobileDetail(true); } }, t('visNovelContinuityNodes'))),
                    h('div', { className: c('vis-novel-bars') },
                      ...sampleCh.map(ch => {
                        const units = Number(ch.units || 0);
                        const pct = ch.hasBody ? Math.max(22, Math.min(100, Math.round((units / maxW) * 100))) : 14;
                        const unitLabel = targetUnits > 0 ? `${units.toLocaleString()} / ${targetUnits.toLocaleString()}` : units.toLocaleString();
                        return h('button', {
                          type: 'button',
                          key: ch.id,
                          className: c('vis-novel-bar') + (ch.hasBody ? ' ' + c('vis-novel-bar-done') : '') + (ch.id === chapterId ? ' ' + c('vis-novel-bar-cur') : ''),
                          style: { height: pct + '%' },
                          disabled: !!busy,
                          title: `${ch.title} (${unitLabel})`,
                          'aria-label': ch.title,
                          onClick: () => openChapter(ch.id),
                        });
                      })),
                    h('div', { className: c('vis-novel-nodes'), 'aria-hidden': true },
                      h('i', { className: c('vis-novel-node-line'), style: { width: Math.round((doneCh / totalCh) * 100) + '%' } })));
                })()),
              h('h3', null, t(isShortBook ? 'novelShortBeats' : 'novelOutline')),
              chapters.length > 12 && h('input', { type: 'search', className: c('novel-chapter-filter'), value: chapterQuery, 'aria-label': t('novelChapterSearch'), placeholder: t('novelChapterSearch'),
                onChange: event => { setChapterQuery(event.target.value); setChapterPage(0); } }),
              chapterQuery.trim() && visibleChapters.length === 0 && h('p', { className: c('muted') }, t('novelFindNoMatch')),
              ...visibleChapters.map(({ item, number }) => h('button', {
                type: 'button', key: item.id, className: c('novel-rail-row'), 'aria-pressed': tab === 'chapter' && chapterId === item.id,
                disabled: !!busy, onClick: () => openChapter(item.id),
              }, h('small', null, number), h('span', null, h('strong', null, item.title)),
                workMeta?.chapterId === item.id ? h('i', { className: c('pulse-dot') }) : item.hasBody && h(Icon, { kind: 'check', size: 12 }))),
              chapterRows.length > novelChapterPageSize && h('div', { className: c('actions') },
                h(Button, { small: true, disabled: !chapterPage, onClick: () => setChapterPage(chapterPage - 1) }, t('novelPreviousPage')),
                h(Button, { small: true, disabled: (chapterPage + 1) * novelChapterPageSize >= chapterRows.length, onClick: () => setChapterPage(chapterPage + 1) }, t('novelNextPage')))),
          ),
          h('div', { className: c('novel-desk') },
            h('button', { type: 'button', className: c('novel-mobile-back'), onClick: () => setMobileDetail(false) },
              h(Icon, { kind: 'back', size: 14 }), t('novelLibrary')),
            !book && !creating ? h(React.Fragment, null,
                h('header', { className: c('novel-desk-head') },
                  h('div', null, h('h3', null, t('novelTitle'))),
                  h('div', { className: c('actions') },
                    modelControl(),
                    h(Button, { small: true, primary: chatOpen, subtle: !chatOpen, 'aria-pressed': chatOpen, onClick: () => setChatOpen(v => !v) },
                      h(Icon, { kind: 'comment', size: 13 }), t('novelChatToggleBtn')))),
                h('div', { className: c('novel-desk-scroll') },
                  h('div', { className: c('novel-empty-wrap') },
                    h(Empty, { icon: 'text', artwork: 'scene-novel-world', title: t('novelStartTitle'), detail: t('novelStartHelp') }),
                    h('div', { className: c('actions') },
                      h(Button, { primary: true, disabled: !loaded || !!busy, onClick: () => startNew('serial') }, h(Icon, { kind: 'spark', size: 15 }), t('novelLaunchStartCta')),
                      h(Button, { disabled: !loaded || !!busy, onClick: () => startNew('short') }, h(Icon, { kind: 'spark', size: 15 }), t('novelShortStartCta'))))))
              : h(React.Fragment, null,
                h('header', { className: c('novel-desk-head') },
                  h('div', null,
                    book && tab !== 'brief' && h('small', null, tab === 'chapter' ? [book.brief.title, !isShortBook && volume?.title].filter(Boolean).join(' · ') : book.brief.title),
                    h('h3', null, launching ? t('novelLaunchTitle') : tab === 'cover' ? t('novelCoverTitle') : tab === 'short-preview' ? t('novelShortPreviewNav') : tab === 'chapter' && chapterDraft ? chapterDraft.title : tab === 'memory' ? t('novelContinuity')
                      : tab === 'volume' ? volumeForm?.title || volume?.title : brief.title || t('novelNew'),
                      book && isShortBook && h('span', { className: c('novel-format-badge') }, t('novelFormatShortBadge'))),
                    tab === 'brief' && !!book && h('small', { className: c('muted') }, isShortBook
                      ? t('novelShortManuscriptStats', {
                          sections: chapters.length,
                          units: manuscriptUnits.toLocaleString(),
                          target: ((Number(brief.chapterCount) || 1) * (Number(brief.target) || 2000)).toLocaleString(),
                        })
                      : t(brief.language === 'zh' ? 'novelManuscriptStatsZh' : 'novelManuscriptStatsEn', {
                          volumes: book.volumes.length, chapters: chapters.length, units: manuscriptUnits.toLocaleString(),
                        }))),
                  h('div', { className: c('actions') },
                    modelControl(),
                    book && !creating && isShortBook && h(Button, { small: true, subtle: !variantMenuOpen, 'aria-pressed': variantMenuOpen, disabled: !!busy, onClick: () => setVariantMenuOpen(v => !v) },
                      h(Icon, { kind: 'copy', size: 13 }), t('novelShortCloneVariantBtn')),
                    book && !creating && isShortBook && book.chapters.some(item => item.hasBody) && h(Button, { small: true, subtle: true, disabled: !!busy, onClick: copyFullShortStory },
                      h(Icon, { kind: 'copy', size: 13 }), t('novelShortCopyFullBtn')),
                    book && !creating && h(Button, { small: true, subtle: true, onClick: toggleFocusMode },
                      t(focusMode ? 'novelFocusExit' : 'novelFocusEnter')),
                    h(Button, { small: true, primary: chatOpen, subtle: !chatOpen, 'aria-pressed': chatOpen, onClick: () => setChatOpen(v => !v) },
                      h(Icon, { kind: 'comment', size: 13 }), t('novelChatToggleBtn')),
                    creating && !launching && !importDraft && h(Button, { small: true, subtle: true, disabled: !!busy,
                      onClick: () => { setError(null); setTab('launch'); } }, t('novelLaunchBack')),
                    creating && h(Button, { small: true, subtle: true, disabled: !!busy, onClick: cancelNew }, t('cancel')),
                    book?.chapters.some(item => item.hasBody) && h('details', { className: c('novel-export') },
                      h('summary', null, h(Icon, { kind: 'download', size: 14 }), t('novelExport')),
                      h('div', { className: c('actions') },
                        isShortBook && h(Button, { small: true, primary: true, disabled: !!busy, onClick: () => ship('short-txt') }, t('novelShortExportTxt')),
                        h(Button, { small: true, disabled: !!busy, onClick: () => ship('md') }, t('novelExportMarkdown')),
                        h(Button, { small: true, disabled: !!busy, onClick: () => ship('txt') }, t('novelExportPlain')),
                        !isShortBook && h(Button, { small: true, disabled: !!busy, onClick: () => ship('fanqie-txt') }, t('novelExportFanqie')))),
                     dirty && !launching && (tab !== 'chapter' || briefDirty || bibleDirty || chapterPlanDirty) &&
                       h('span', { className: c('muted') }, t('novelUnsaved')),
                    (!launching && !(tab === 'volume' && volumeForm) && !(tab === 'memory' && pinForm)) && h(Button, { small: true, primary: true, disabled: !!busy || (!!book && !dirty) || !brief.title.trim(), onClick: save },
                      t(busy === 'save' ? 'saving' : importDraft ? 'novelImport' : creating ? 'novelLaunchCreate' : 'novelSave')))),
                 phase && (() => {
                   const pct = novelComputeProgress(progress);
                   const health = classifyTaskHealth({
                     _liveNovel: true,
                     status: 'running',
                     phase,
                     step: workMeta?.step || phase,
                     startedAt: workMeta?.startedAt,
                     updatedAt: workMeta?.updatedAt,
                     phaseStartedAt: workMeta?.phaseStartedAt,
                     activeRole: workMeta?.activeRole,
                     progress: pct,
                   });
                   const targetLabel = workMeta?.chapterTitle || (!isShortBook ? workMeta?.volumeTitle : '') || '';
                   const runningModelLabel = workMeta?.model || '';
                   const roleLabel = health.isReviewStep ? t('modelRoleReview') : t('modelRoleWriting');
                   const phaseLabel = isShortBook && phase === 'outline' ? t('novelShortPhaseOutline') : t('novelPhase_' + phase);
                   return h('div', { className: c('novel-phase'), role: 'status' },
                     h('div', { className: c('novel-phase-head') },
                       h('div', { className: c('novel-phase-title') },
                         h('i', { className: c('traffic-dot') + ' ' + c('traffic-dot-' + health.light), 'aria-hidden': true }),
                         h('strong', null, pct !== null ? t('novelIndexProgress', progress) : phaseLabel),
                         h('span', { className: c('traffic-pill') + ' ' + c('traffic-pill-' + health.light) }, t('trafficLight_' + health.light)),
                         targetLabel && h('span', { className: c('novel-phase-target') }, targetLabel),
                         runningModelLabel && h('span', { className: c('novel-phase-target') }, `${roleLabel} · ${runningModelLabel}`)),
                       h('div', { className: c('novel-phase-meta') },
                         h('span', null, formatDurationCompact(health.elapsedMs), health.idleMs >= 15000 ? ` · ${t('taskProgressIdle')} ${formatDurationCompact(health.idleMs)}` : ''),
                         chapterCheckpoint?.body && !checkpointInCandidate && h(Button, { small: true, onClick: showCheckpoint }, t('novelViewDraftPreview')),
                         h(Button, { small: true, subtle: true, disabled: !work, onClick: () => void request({ action: 'novel.cancel', ...work }).catch(setError) }, t('novelStop')))),
                     pct !== null && h('div', { className: c('novel-phase-track') },
                       h('span', { className: c('novel-phase-bar'), style: { width: pct + '%' } })),
                     health.light === 'red' && h('p', { className: c('novel-phase-stall') }, t('taskStallHint')));
                 })(),
                autoWriteState && h('div', { className: c('novel-batch-bar'), role: 'status' },
                  h('span', null, t('novelShortAutoWriteProgress', autoWriteState)),
                  h(Button, { small: true, subtle: true, onClick: stopAutoWrite }, t('novelShortAutoWriteStop'))),
                variantMenuOpen && book && isShortBook && h('div', { className: c('novel-variant-bar') },
                  h('div', { className: c('novel-variant-head') },
                    h('strong', null, t('novelShortVariantBarTitle')),
                    h('button', { type: 'button', className: c('icon-btn'), 'aria-label': t('close'), onClick: () => setVariantMenuOpen(false) },
                      h(Icon, { kind: 'close', size: 13 }))),
                  h('div', { className: c('novel-variant-grid') },
                    ...NOVEL_SHORT_VARIANT_MODES.map(mode => h('button', {
                      type: 'button', key: mode, disabled: !!busy,
                      className: c('novel-variant-btn'),
                      onClick: () => cloneAsVariant(mode),
                    },
                      h('strong', null, t('novelShortVariantTag_' + mode)),
                      h('small', null, t('novelShortVariantDesc_' + mode)))))),
                h('div', { className: c('novel-desk-scroll') },
                  launching ? h(NovelLaunchPanel, { t, request, draft: launch, result: launchResult, trialRound, busy: !!busy, inputRef: launchField,
                      onChange: changeLaunch, onGenerate: generateLaunch, onUse: useProposal, onCreateAndPlan: createAndPlanProposal, onManual: manualLaunch })
                    : tab === 'cover' && book ? coverDesk()
                    : tab === 'short-preview' && book ? shortPreviewDesk()
                    : tab === 'volume' && book ? volumeDesk()
                    : tab === 'memory' && book ? memoryDesk()
                      : tab === 'brief' || !chapterDraft
                    ? h('div', { className: c('novel-desk-body') },
                      h('div', { className: c('novel-form-grid') }, ...novelBriefFields.slice(0, 2).map(name => field(name, t('novelField_' + name), {
                        ...(name === 'title' ? { ref: activeField, maxLength: 160 } : { maxLength: 120 }),
                        value: brief[name], onChange: event => changeBrief(name, event.target.value),
                      }))),
                      creating && h('details', { className: c('novel-bible'), open: importDraft || importOpen ? true : undefined },
                        h('summary', null, t('novelImportTitle')),
                        h('p', { className: c('muted') }, t('novelImportHelp')),
                        field('manuscript', t('novelImportFile'), { type: 'file', accept: '.txt,.md,.markdown,text/plain,text/markdown', onChange: event => pickImport(event.target.files?.[0]) }),
                        importDraft && h('div', { className: c('row') }, h('strong', null, importDraft.name),
                          h(Button, { small: true, subtle: true, disabled: !!busy, onClick: () => setImportDraft(null) }, t('cancel')))),
                      textarea('premise', t('novelField_premise'), { rows: 4, maxLength: 6000, value: brief.premise, placeholder: t('novelPremiseHint'), onChange: event => changeBrief('premise', event.target.value) }),
                      brief.launch && (() => {
                        const launchPlatform = (brief.format === 'short' && NOVEL_SHORT_PLATFORMS[brief.launch.platformId]) || NOVEL_PLATFORMS[brief.launch.platformId];
                        const launchPlatformLabel = novelPresetLabel(launchPlatform, t('novelLanguageDefault'));
                        const launchGenreLabel = novelPresetLabel(NOVEL_GENRES[brief.launch.genreId], t('novelLanguageDefault'));
                        return h('details', { className: c('novel-bible') },
                          h('summary', null, [t('novelLaunchChosen'), launchPlatformLabel].filter(Boolean).join(' · ')),
                          h('p', null, [t('novelLaunchDirection_' + brief.launch.direction), launchGenreLabel].filter(Boolean).join(' · ')),
                          h('p', null, brief.launch.engine));
                      })(),
                      !brief.launch && brief.preset && h('p', { className: c('muted') }, t('novelLaunchAppliedPresets', { names: [
                        (brief.format === 'short' && NOVEL_SHORT_PLATFORMS[brief.preset.platformId]) || NOVEL_PLATFORMS[brief.preset.platformId],
                        NOVEL_GENRES[brief.preset.genreId],
                      ].filter(Boolean).map(item => novelPresetLabel(item, t('novelLanguageDefault'))).filter(Boolean).join(' · ') })),
                      h('div', { className: c(brief.format === 'short' ? 'novel-form-grid-3' : 'novel-form-grid') },
                        h(Field, { label: t('novelFormatLabel'), key: 'format' }, h('select', {
                          disabled: !!busy, value: brief.format || 'serial',
                          onChange: event => {
                            const nextFormat = event.target.value === 'short' ? 'short' : 'serial';
                            setBriefTotalInput(null);
                            setBrief(cur => {
                              const base = {
                                ...cur,
                                format: nextFormat,
                                ...(nextFormat === 'serial' && novelHasShortCanonMarker(cur.canon)
                                  ? { canon: novelStripShortCanonMarker(cur.canon) }
                                  : {}),
                              };
                              if (chapters.length > 0) return base;
                              const defaults = defaultNovelBrief(cur.language || t('novelLanguageDefault'), nextFormat);
                              return { ...base, pov: defaults.pov, chapterCount: defaults.chapterCount, target: defaults.target };
                            });
                          },
                        },
                          h('option', { value: 'serial' }, t('novelFormatSerialOption')),
                          h('option', { value: 'short' }, t('novelFormatShortOption')))),
                        groupedSelect('language', t('novelField_language'), [['zh', 'novelLanguageZh'], ['en', 'novelLanguageEn']], changeBrief),
                        groupedSelect('pov', t('novelField_pov'), [['first', 'novelPovFirst'], ['third-limited', 'novelPovLimited'], ['third-omniscient', 'novelPovOmniscient']], changeBrief),
                        brief.format !== 'short' && field('chapterCount', t('novelField_chapterCount'), { type: 'number', min: 1, max: 24, value: brief.chapterCount, onChange: event => changeBrief('chapterCount', Number(event.target.value)) }),
                        brief.format !== 'short' && field('target', t(brief.language === 'zh' ? 'novelField_targetZh' : 'novelField_targetEn'), { type: 'number', min: 500, max: 10000, step: 100, value: brief.target, onChange: event => changeBrief('target', Number(event.target.value)) })),
                      brief.format === 'short' && (() => {
                        const sec = Math.max(1, Math.min(24, Math.round(Number(brief.chapterCount) || 1)));
                        const per = Math.max(500, Math.min(10000, Math.round(Number(brief.target) || 2000)));
                        const computedTotal = sec * per;
                        const shortPresets = NOVEL_SHORT_TOTAL_PRESETS[brief.language] || NOVEL_SHORT_TOTAL_PRESETS.zh;
                        const singleTarget = brief.language === 'en' ? 3500 : 6000;
                        return h('div', { className: c('novel-length-box') },
                          h('div', { className: c('novel-length-head') },
                            h('strong', null, t('novelCustomLengthTitle')),
                            h('small', { className: c('muted') }, t('novelCustomLengthLive', {
                              sections: sec, target: per.toLocaleString(), total: computedTotal.toLocaleString(),
                            }))),
                          h('div', { className: c('novel-length-grid') },
                            h(Field, { label: t('novelCustomTotalLabel'), key: 'briefTotal' }, h('input', {
                              type: 'number', min: 500, max: 240000, step: 100, disabled: !!busy,
                              value: briefTotalInput ?? computedTotal,
                              onChange: event => {
                                const raw = event.target.value;
                                setBriefTotalInput(raw);
                                const n = Number(raw);
                                if (!raw || !Number.isFinite(n) || n < 500) return;
                                const plan = novelPlanShortLength(n, brief.language);
                                setBrief(cur => ({ ...cur, chapterCount: plan.chapterCount, target: plan.target }));
                              },
                              onBlur: () => setBriefTotalInput(null),
                            })),
                            h(Field, { label: t('novelCustomSectionsLabel'), key: 'briefSections' }, h('input', {
                              type: 'number', min: 1, max: 24, step: 1, disabled: !!busy,
                              value: brief.chapterCount,
                              onChange: event => {
                                const raw = Number(event.target.value);
                                if (!Number.isFinite(raw) || raw < 1) return;
                                const nextSec = Math.max(1, Math.min(24, Math.round(raw)));
                                const nextTarget = Math.max(500, Math.min(10000, Math.round(computedTotal / nextSec)));
                                setBriefTotalInput(null);
                                setBrief(cur => ({ ...cur, chapterCount: nextSec, target: nextTarget }));
                              },
                            })),
                            h(Field, { label: t('novelCustomPerSectionLabel'), key: 'briefTarget' }, h('input', {
                              type: 'number', min: 500, max: 10000, step: 100, disabled: !!busy,
                              value: brief.target,
                              onChange: event => {
                                const raw = Number(event.target.value);
                                setBriefTotalInput(null);
                                changeBrief('target', Number.isFinite(raw) ? raw : 2000);
                              },
                            }))),
                          h('div', { className: c('novel-length-presets') },
                            h('small', { className: c('muted') }, t('novelCustomQuickLabel')),
                            ...shortPresets.map(total => {
                              const plan = novelPlanShortLength(total, brief.language);
                              const active = sec === plan.chapterCount && per === plan.target;
                              return h('button', {
                                type: 'button', key: total, disabled: !!busy,
                                className: c('novel-scale-chip') + (active ? ' ' + c('novel-scale-chip-active') : ''),
                                onClick: () => {
                                  setBriefTotalInput(null);
                                  setBrief(cur => ({ ...cur, chapterCount: plan.chapterCount, target: plan.target }));
                                },
                              }, t('novelCustomTotalChip', { total: total.toLocaleString() }));
                            }),
                            h('button', {
                              type: 'button', key: 'single-brief', disabled: !!busy,
                              className: c('novel-scale-chip') + (sec === 1 && per === singleTarget ? ' ' + c('novel-scale-chip-active') : ''),
                              onClick: () => {
                                setBriefTotalInput(null);
                                setBrief(cur => ({ ...cur, chapterCount: 1, target: singleTarget }));
                              },
                            }, t('novelCustomSingleChip', { total: singleTarget.toLocaleString() }))));
                      })(),
                      h('details', { ref: canonDetails }, h('summary', null, t('novelStyleAndCanon')),
                        textarea('voice', t('novelField_voice'), { rows: 3, maxLength: 2400, value: brief.voice, onChange: event => changeBrief('voice', event.target.value) }),
                        textarea('canon', t('novelField_canon'), { rows: 4, maxLength: 12000, value: brief.canon, onChange: event => changeBrief('canon', event.target.value) }),
                        textarea('voiceSample', t('novelVoiceSample'), { rows: 3, maxLength: 3600, value: brief.voiceSample ?? '', onChange: event => changeBrief('voiceSample', event.target.value) })),
                      h('div', { className: c('actions') },
                        chapters.length === 0 && !importDraft && h(Button, { primary: true, disabled: !!busy || !brief.title.trim() || !brief.premise.trim(), onClick: () => generate('outline') },
                          h(Icon, { kind: 'spark', size: 15 }), t(creating ? 'novelLaunchCreateOutline' : brief.format === 'short' ? 'novelShortGenerateBeats' : 'novelGenerateOutline')),
                        book && isShortBook && chapters.some(item => !item.hasBody) && h(Button, { primary: true, disabled: !!busy, onClick: () => writeAllShortSections(false) },
                          h(Icon, { kind: 'spark', size: 15 }), t('novelShortWriteAllBtn')),
                        book && h(Button, { disabled: !!busy || chapters.length >= 2000, onClick: appendChapter }, h(Icon, { kind: 'plus', size: 15 }), t(isShortBook ? 'novelShortAppendSection' : 'novelAppend')),
                        book && !creating && (!confirmDeleteBook
                          ? h(Button, { small: true, subtle: true, disabled: !!busy, onClick: () => setConfirmDeleteBook(true) },
                              h(Icon, { kind: 'trash', size: 14 }), t('novelDeleteBook'))
                          : h('div', { className: c('novel-delete-confirm') },
                              h(Button, { small: true, disabled: !!busy, onClick: deleteCurrentBook }, t('novelDeleteConfirm')),
                              h(Button, { small: true, subtle: true, disabled: !!busy, onClick: () => setConfirmDeleteBook(false) }, t('cancel'))))),
                      panel,
                      bible && h('details', { className: c('novel-bible') }, h('summary', null, t('novelBible')),
                        h('div', { className: c('actions') }, h(Button, { small: true, disabled: !!busy || bibleDirty,
                          onClick: () => setEditingBible(value => !value) }, t(editingBible ? 'novelViewBible' : 'novelEditBible')),
                          bibleDirty && h(Button, { small: true, subtle: true, disabled: !!busy,
                            onClick: () => { setBible(novelBibleDraft(book.bible)); setEditingBible(false); } }, t('novelDiscardBible'))),
                        editingBible ? bibleEditor() : planList(book.bible)))
                  : h('div', { className: c('novel-desk-body') },
                      h('div', { className: c('actions') },
                         h(Button, { small: true, disabled: !!busy, onClick: () => generate('scenes') }, h(Icon, { kind: 'layers', size: 14 }), t('novelPlanScenes')),
                         h(Button, { small: true, primary: true, disabled: !!busy, onClick: () => generate('draft') }, h(Icon, { kind: 'spark', size: 14 }), t('novelGenerateDraft')),
                         h(Button, { small: true, disabled: !!busy, onClick: () => generate('draft', undefined, { stopAfter: 'draft' }) }, t('novelDraftOnly')),
                        h(Button, { small: true, disabled: !!busy || !chapterDraft.body.trim(), onClick: () => generate('review') }, t('novelReview')),
                        h(Button, { small: true, disabled: !!busy || !chapterDraft.body.trim(), onClick: () => generate('revise') }, t('novelRevise')),
                        isShortBook && chapters.some(item => !item.hasBody) && h(Button, { small: true, subtle: true, disabled: !!busy, onClick: () => writeAllShortSections(false) },
                          h(Icon, { kind: 'spark', size: 13 }), t('novelShortWriteAllBtn')),
                        isShortBook && chapters.some(item => !item.hasBody) && h(Button, { small: true, subtle: true, disabled: !!busy, onClick: () => writeAllShortSections(true) },
                          t('novelShortWriteAllFastBtn'))),
                      priorGaps > 0 && h('p', { className: c('muted') }, t('novelArchiveGaps', { count: priorGaps })),
                      chapterMeta?.archiveStale && h('div', { className: c('row') },
                        h('span', null, t('novelChapterArchiveStale')),
                        h(Button, { small: true, disabled: !!busy, onClick: () => showMemory('review') }, t('novelMemory_review')),
                        h(Button, { small: true, disabled: !!busy, onClick: () => generate('index-volume', chapterMeta.volumeId) }, t('novelReindexAffectedVolume'))),
                      h('details', { className: c('novel-bible'), ref: chapterPlan }, h('summary', null, t(isShortBook ? 'novelShortSectionPlan' : 'novelChapterPlan')),
                        h('div', { className: c('novel-form-grid') }, ...novelBeatFields.map(name => field(name, t('novelBeat_' + name), {
                          value: chapterDraft[name], maxLength: ['title', 'viewpoint'].includes(name) ? 120 : 500,
                          onChange: event => changeChapter(name, event.target.value),
                        }))),
                        chapterDraft.scenes?.length > 0 && sceneList(chapterDraft.scenes, true)),
                      recoveryPanel,
                      h('div', { className: c('novel-chapter-bar') },
                        h('div', { className: c('novel-chapter-metrics') },
                          (() => {
                            const lenState = novelLengthStatus(chapterUnits, brief.target);
                            const pillCls = c('novel-target-pill')
                              + (lenState.status === 'ok' ? ' ' + c('novel-target-met') : lenState.status === 'over' ? ' ' + c('novel-target-over') : '');
                            const statusSuffix = lenState.status === 'over'
                              ? ` · ${t('novelTargetOverTag')}`
                              : lenState.status === 'short'
                                ? ` · ${t('novelTargetShortTag')}`
                                : '';
                            return h('span', {
                              className: pillCls,
                              title: t('novelTargetRangeHint', { min: lenState.min.toLocaleString(), max: lenState.max.toLocaleString(), target: lenState.target.toLocaleString() }),
                            },
                              t(brief.language === 'zh' ? 'novelChapterUnitsZh' : 'novelChapterUnitsEn', {
                                count: chapterUnits.toLocaleString(),
                                target: brief.target.toLocaleString(),
                              }) + statusSuffix);
                          })(),
                          chapterUnits > 0 && h('small', { className: c('muted') },
                            t('novelChapterReadMeta', { paragraphs: chapterParagraphs, minutes: novelReadingMinutes(chapterUnits, brief.language) })),
                          (() => {
                            const lenState = novelLengthStatus(chapterUnits, brief.target);
                            if (busy || dirty || !chapterDraft.body.trim()) return null;
                            if (lenState.status === 'over') {
                              return h(Button, { small: true, subtle: true, onClick: () => generate('revise') }, t('novelTrimToTargetBtn'));
                            }
                            if (lenState.status === 'short') {
                              return h(Button, { small: true, subtle: true, onClick: () => generate('revise') }, t('novelExpandToTargetBtn'));
                            }
                            return null;
                          })(),
                          h('small', { role: 'status', className: c('novel-save-state'),
                            'data-state': bodySaveFailed ? 'failed' : chapterBodyDirty ? 'pending' : 'saved',
                          }, t(busy === 'autosave' || busy === 'save' && chapterBodyDirty ? 'novelBodySaving'
                            : bodySaveFailed ? 'novelBodySaveFailed' : chapterBodyDirty ? 'novelBodyPending' : 'novelBodySaved'))),
                        h('div', { className: c('actions') },
                          bodySaveFailed && chapterBodyDirty && h(Button, { small: true, disabled: !!busy, onClick: save }, t('novelRetrySave')),
                          selectedCandidate && h(Button, { small: true, subtle: true, onClick: () => {
                            candidatePanel.current?.focus({ preventScroll: true });
                            candidatePanel.current?.scrollIntoView({ block: 'nearest' });
                          } }, t('novelShowCandidate')),
                          chapter.hasPreviousDraft && h(Button, { small: true, subtle: true, disabled: !!busy || dirty, onClick: restorePreviousDraft },
                            t('novelRestorePreviousDraft')),
                          h(Button, { small: true, subtle: true, disabled: !chapterDraft.body.trim(), onClick: () => void copyChapterText() },
                            h(Icon, { kind: 'copy', size: 13 }), t(isShortBook ? 'novelShortCopySection' : 'novelCopyChapter')),
                          isShortBook && h(Button, { small: true, subtle: true, disabled: !!busy, onClick: openShortPreview },
                            h(Icon, { kind: 'book', size: 13 }), t('novelShortPreviewQuickBtn')),
                          h(Button, {
                            small: true,
                            subtle: !fanqieOpen,
                            'aria-pressed': fanqieOpen,
                            onClick: () => {
                              const next = !fanqieOpen;
                              setFanqieOpen(next);
                              if (next) {
                                setFanqieUrl(novelReadFanqieUrl(book?.id));
                                void refreshFanqieStatus();
                              }
                            },
                          }, h(Icon, { kind: 'send', size: 13 }), t('novelFanqieBtn')),
                          h(Button, { small: true, subtle: true, 'aria-pressed': findOpen, onClick: () => setFindOpen(v => !v) },
                            h(Icon, { kind: 'zoom', size: 13 }), t('novelFindReplaceBtn')),
                          h(Button, { small: true, subtle: true, onClick: toggleFocusMode },
                            t(focusMode ? 'novelFocusExit' : 'novelFocusEnter')))),
                      fanqieOpen && (() => {
                        const chapterNum = Math.max(1, chapters.findIndex(item => item.id === chapterId) + 1);
                        const parsedTitle = novelSplitFanqieTitle(chapterDraft.title, chapterNum);
                        const cleanBody = novelSanitizeForFanqie(chapterDraft.body);
                        const cleanCount = novelCountUnits(cleanBody, brief.language);
                        const statusKey = !fanqieStatus?.running ? 'novelFanqieStatusOff'
                          : fanqieStatus.onEditorPage ? 'novelFanqieStatusReady'
                            : fanqieStatus.loggedIn ? 'novelFanqieStatusNav'
                              : 'novelFanqieStatusLogin';
                        return h('div', { className: c('fanqie-panel') },
                          h('div', { className: c('fanqie-head') },
                            h('div', { className: c('fanqie-meta') },
                              h('strong', null, t('novelFanqieTitle')),
                              h('span', { className: c('badge') + ' ' + c(fanqieStatus?.onEditorPage ? 'status-completed' : fanqieStatus?.running ? 'status-awaiting-confirm' : 'status-unknown') },
                                t(statusKey))),
                            h('div', { className: c('actions') },
                              h(Button, { small: true, subtle: true, disabled: !!fanqieBusy, onClick: () => void refreshFanqieStatus() },
                                h(Icon, { kind: 'refresh', size: 12 }), t('novelFanqieCheckBtn')),
                              h('button', { type: 'button', className: c('icon-btn'), 'aria-label': t('close'), onClick: () => setFanqieOpen(false) },
                                h(Icon, { kind: 'close', size: 13 })))),
                          h('div', { className: c('fanqie-row') },
                            h('small', { className: c('muted') }, t('novelFanqieCleanMeta', { heading: parsedTitle.fullHeading, count: cleanCount.toLocaleString() })),
                            h('div', { className: c('fanqie-actions') },
                              h(Button, {
                                small: true, subtle: true,
                                disabled: !(parsedTitle.title || parsedTitle.fullHeading),
                                onClick: () => void copyToClipboard(parsedTitle.title || parsedTitle.fullHeading, t('novelFanqieTitleCopied')),
                              }, h(Icon, { kind: 'copy', size: 12 }), t('novelFanqieCopyTitleBtn')),
                              h(Button, {
                                small: true, subtle: true,
                                disabled: !cleanBody,
                                onClick: () => void copyToClipboard(cleanBody, t('novelFanqieBodyCopied')),
                              }, h(Icon, { kind: 'copy', size: 12 }), t('novelFanqieCopyBodyBtn')),
                              h(Button, {
                                small: true, subtle: true,
                                disabled: !!busy || !chapters.some(item => item.hasBody),
                                onClick: () => ship('fanqie-txt'),
                              }, h(Icon, { kind: 'download', size: 12 }), t('novelExportFanqie')))),
                          cleanBody && h('div', { className: c('fanqie-row') },
                            h('button', {
                              type: 'button',
                              className: c('dual-inline-link'),
                              onClick: () => setFanqiePreview(v => !v),
                            }, t('novelFanqiePreviewToggle'))),
                          fanqiePreview && cleanBody && h('pre', { className: c('fanqie-preview') }, cleanBody),
                          h('div', { className: c('fanqie-url-row') },
                            h('input', {
                              type: 'url',
                              value: fanqieUrl,
                              placeholder: t('novelFanqieUrlPlaceholder'),
                              'aria-label': t('novelFanqieUrlLabel'),
                              onChange: event => {
                                setFanqieUrl(event.target.value);
                                novelWriteFanqieUrl(book?.id, event.target.value);
                              },
                            })),
                          h('div', { className: c('fanqie-row') },
                            h('div', { className: c('fanqie-actions') },
                              h(Button, {
                                small: true,
                                disabled: !!fanqieBusy,
                                onClick: () => void openFanqieBrowser(),
                              }, h(Icon, { kind: 'globe', size: 13 }), t(fanqieBusy === 'open' ? 'novelFanqieOpening' : 'novelFanqieOpenBtn')),
                              h(Button, {
                                small: true,
                                primary: !isShortBook,
                                disabled: !!fanqieBusy || !cleanBody,
                                onClick: () => void pushFanqieDraft(false),
                              }, h(Icon, { kind: 'send', size: 13 }), t(fanqieBusy === 'push' ? 'novelFanqiePushing' : 'novelFanqiePushBtn')),
                              isShortBook && h(Button, {
                                small: true,
                                primary: true,
                                disabled: !!fanqieBusy || !chapters.some(item => item.hasBody),
                                onClick: () => void pushFanqieDraft(true),
                              }, h(Icon, { kind: 'send', size: 13 }), t('novelFanqiePushShortFullBtn'))),
                            h('label', { className: c('fanqie-check') },
                              h('input', {
                                type: 'checkbox',
                                checked: fanqieAutoSave,
                                onChange: event => setFanqieAutoSave(event.target.checked),
                              }),
                              h('span', null, t('novelFanqieAutoSaveLabel')))),
                          fanqieFeedback && h('div', {
                            role: 'status',
                            className: c('fanqie-feedback') + ' ' + c(fanqieFeedback.tone === 'ok' ? 'fanqie-feedback-ok' : 'fanqie-feedback-warn'),
                          }, fanqieFeedback.text),
                          h('small', { className: c('muted') }, t('novelFanqieSafetyNote')));
                      })(),
                      findOpen && (() => {
                        const matchCount = novelCountMatches(chapterDraft.body, findQuery);
                        const replaceDisabled = !findQuery || matchCount === 0 || findQuery === replaceQuery || (!!busy && busy !== 'autosave');
                        const runReplace = mode => {
                          if (replaceDisabled) return;
                          const res = novelReplaceText(chapterDraft.body, findQuery, replaceQuery, mode);
                          if (res.count > 0 && res.text !== chapterDraft.body) {
                            changeChapterBody(res.text);
                            onNotify?.(t('novelReplacedToast', { count: res.count }));
                          }
                        };
                        return h('div', { className: c('novel-find-bar') },
                          h('input', {
                            type: 'search',
                            autoFocus: true,
                            value: findQuery,
                            placeholder: t('novelFindPlaceholder'),
                            'aria-label': t('novelFindPlaceholder'),
                            onChange: event => setFindQuery(event.target.value),
                            onKeyDown: event => { if (event.key === 'Escape') setFindOpen(false); },
                          }),
                          h('span', { className: c('novel-find-count') },
                            findQuery
                              ? (matchCount > 0 ? t('novelFindCount', { count: matchCount }) : t('novelFindNoMatch'))
                              : '0'),
                          h('input', {
                            value: replaceQuery,
                            placeholder: t('novelReplacePlaceholder'),
                            'aria-label': t('novelReplacePlaceholder'),
                            onChange: event => setReplaceQuery(event.target.value),
                            onKeyDown: event => {
                              if (event.key === 'Escape') setFindOpen(false);
                              else if (event.key === 'Enter' && !event.isComposing) {
                                event.preventDefault();
                                runReplace('one');
                              }
                            },
                          }),
                          h(Button, {
                            small: true, subtle: true,
                            disabled: replaceDisabled,
                            onClick: () => runReplace('one'),
                          }, t('novelReplaceOne')),
                          h(Button, {
                            small: true, primary: true,
                            disabled: replaceDisabled,
                            onClick: () => runReplace('all'),
                          }, t('novelReplaceAll')),
                          h('button', {
                            type: 'button',
                            className: c('icon-btn'),
                            'aria-label': t('close'),
                            onClick: () => setFindOpen(false),
                          }, h(Icon, { kind: 'close', size: 13 })));
                      })(),
                      bodyBackupFailed && h('small', { role: 'alert', className: c('novel-save-state'), 'data-state': 'failed' }, t('novelBodyBackupFailed')),
                      referenceJump?.quote && h('p', { role: 'status', className: c('novel-memory-reference') },
                        t('novelReference_' + referenceJump.status), ' ', h('q', null, referenceJump.quote)),
                      textarea('body', t('novelManuscript'), {
                        ref: manuscriptField, rows: 18, className: c('novel-manuscript'), value: chapterDraft.body, maxLength: 24000, placeholder: t('novelBodyHint'),
                        onChange: event => changeChapterBody(event.target.value),
                        onCompositionStart: () => setBodyComposing(true),
                        onCompositionEnd: () => setBodyComposing(false),
                       }),
                       checkpointPanel,
                       panel,
                      chapters.length > 1 && h('div', { className: c('novel-chapter-nav') },
                        prevChapter
                          ? h(Button, { small: true, subtle: true, disabled: !!busy, onClick: () => openChapter(prevChapter.id) },
                              h(Icon, { kind: 'back', size: 13 }), t('novelPrevChapter', { title: prevChapter.title }))
                          : h('span', null),
                        nextChapter
                          ? h(Button, { small: true, subtle: true, disabled: !!busy, onClick: () => openChapter(nextChapter.id) },
                              t('novelNextChapter', { title: nextChapter.title }), h(Icon, { kind: 'arrow', size: 13 }))
                          : h('span', null)),
                       chapter?.report && !chapterMeta?.reviewStale && !chapterDirty && !briefDirty && !bibleDirty && !selectedCandidate && reportPanel(chapter.report, locateSavedQuote)))),
            loaded && ['not-configured', 'model-unavailable'].includes(error?.code) && h('div', { className: c('novel-setup') },
              h(Button, { onClick: () => onSettings('text') }, h(Icon, { kind: 'settings', size: 14 }), t('settingsTitle')))),
          chatOpen && novelChatPane()));
  };
}

