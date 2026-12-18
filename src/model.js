import { appendExtras, validateExtras, restoreExtras } from './backup-client.js';
import { collectImages, archiveBase64 } from './workspace-zip.js';
import { atelierKey, shelfItems } from './atelier.js';
import { EDITORIAL_TEMPLATE, NATIVE_TEMPLATE, isEditorialDesign, isHybridDesign, isFullPageDesign, isFinishedPage, hasFinishedPages, selectRenderPages, VISUAL_ROLES, VISUAL_STYLES, resolveVisualStyle, applyVisualStyle } from './visual.js';
import { noteReviewState } from './content-fingerprint.js';
import { canCleanRun, protectRunOutput } from './run-cleanup.js';
import { WECHAT_THEMES, WECHAT_LENGTH_TIERS, CONTENT_HOOK_LENSES, canonicalWeChatThemeId, resolveWeChatLayout, stripWeChatMarkup, extractWeChatViewpoints, recommendedWeChatPageCount } from './wechat-format.js';
export { CONTENT_HOOK_LENSES };
const ACTIVE_RUNS = new Set(['queued', 'running']);
const noteFields = ['title', 'digest', 'author', 'sourceUrl', 'idea', 'body', 'topics', 'pages', 'status', 'accountId', 'titles', 'design', 'scheduledAt', 'metrics'];
export function groupWritingDiagnostics(report) {
  const groups = { block: [], warn: [], info: [] };
  for (const issue of report?.local?.issues || []) if (Object.hasOwn(groups, issue.severity)) groups[issue.severity].push(issue);
  return groups;
}
export function writingDiagnosticCounts(report) {
  const groups = groupWritingDiagnostics(report);
  return { block: groups.block.length, warn: groups.warn.length, info: groups.info.length };
}
export const writingBlocked = run => run?.writing?.state === 'blocked' || run?.error?.code === 'writing-quality-blocked' || groupWritingDiagnostics(run?.writing?.report).block.length > 0;
export const writingNeedsReview = run => !!run?.writing && (!run.writing.report || run.writing.report.decision !== 'pass' || groupWritingDiagnostics(run.writing.report).warn.length > 0 || !!run.writing.report.editorial?.checks?.some(check => check.status !== 'pass'));
export function writingAdoptionReasons(run) {
  if (!run?.writing) return [];
  const report = run.writing.report, counts = writingDiagnosticCounts(report), reasons = [];
  if (counts.block) reasons.push({ key: 'writingReasonBlock', count: counts.block });
  else if (writingBlocked(run)) reasons.push({ key: 'writingReasonBlockedState' });
  if (counts.warn) reasons.push({ key: 'writingReasonWarn', count: counts.warn });
  const editorial = report?.editorial?.checks?.filter(check => check.status !== 'pass').length || 0;
  if (editorial) reasons.push({ key: 'writingReasonEditorial', count: editorial });
  if (!report) reasons.push({ key: 'writingReasonPending' });
  else if (report.decision !== 'pass') reasons.push({ key: 'writingReasonDecision' });
  return reasons;
}
// This projection intentionally excludes prompts, source material, design and image assets.
// It compares persisted text snapshots; it does not verify a cryptographic content hash.
export function writingTextSnapshot(candidate) {
  if (!candidate || typeof candidate.title !== 'string' || typeof candidate.body !== 'string'
    || !Array.isArray(candidate.titles) || !candidate.titles.every(value => typeof value === 'string')
    || !Array.isArray(candidate.topics) || !candidate.topics.every(value => typeof value === 'string')
    || !Array.isArray(candidate.pages)) return null;
  const ids = new Set(), pages = [];
  for (const page of candidate.pages) {
    if (!page || typeof page.id !== 'string' || !page.id || ids.has(page.id) || typeof page.heading !== 'string' || typeof page.copy !== 'string') return null;
    ids.add(page.id); pages.push({ id: page.id, heading: page.heading, copy: page.copy });
  }
  return { title: candidate.title, titles: [...candidate.titles], body: candidate.body, topics: [...candidate.topics], pages };
}
export function changedWritingFields(before, after) {
  const left = writingTextSnapshot(before), right = writingTextSnapshot(after);
  if (!left || !right) return [];
  const fields = [];
  const add = (field, oldValue, newValue, pageId) => {
    if (JSON.stringify(oldValue) !== JSON.stringify(newValue)) fields.push({ key: pageId ? 'pages:' + pageId + ':' + field : field, field, ...(pageId ? { pageId } : {}), before: Array.isArray(oldValue) ? oldValue.join('\n') : oldValue, after: Array.isArray(newValue) ? newValue.join('\n') : newValue });
  };
  for (const field of ['title', 'titles', 'body', 'topics']) add(field, left[field], right[field]);
  const previous = new Map(left.pages.map(page => [page.id, page])), next = new Map(right.pages.map(page => [page.id, page]));
  for (const id of new Set([...previous.keys(), ...next.keys()])) {
    for (const field of ['heading', 'copy']) add(field, previous.get(id)?.[field] ?? '', next.get(id)?.[field] ?? '', id);
  }
  return fields;
}
export function writingRevisionComparison(run) {
  const writing = run?.writing, revision = writing?.revision;
  if (!revision) return { status: writing?.repairCount > 0 || writing?.steps?.some(step => step.key === 'repair') ? 'unavailable' : 'none', fields: [] };
  const beforeCounts = writingDiagnosticCounts(revision.beforeReport);
  if (revision.applied !== true) return { status: 'not-applied', fields: [], beforeCounts };
  const before = writingTextSnapshot(revision.before), after = writingTextSnapshot(revision.after), candidate = writingTextSnapshot(run.result);
  if (!before || !after || !candidate || typeof revision.afterHash !== 'string' || !revision.afterHash) return { status: 'unavailable', fields: [], beforeCounts };
  if (JSON.stringify(after) !== JSON.stringify(candidate)) return { status: 'mismatch', fields: [], beforeCounts };
  const reportMatches = writing.report?.contentHash === revision.afterHash;
  return { status: 'available', fields: changedWritingFields(before, after), beforeCounts, afterCounts: reportMatches ? writingDiagnosticCounts(writing.report) : null };
}
export const isImageRun = run => ['images', 'compose'].includes(run?.stage);
export const imageResultPages = run => isImageRun(run) && ['completed', 'failed', 'interrupted', 'unknown', 'cancelled'].includes(run.status) ? (run.result?.pages || []).filter(page => page.assetId || page.rawAssetId) : [];
// Resolve details over summaries. Once a newer image result was adopted, do not
// promote an older unadopted result back into the workbench.
export function pendingImageRun(state, noteId) {
  const runs = (state.runs || []).map(run => state.runDetails?.[run.id] || run)
    .filter(run => run.noteId === noteId && isImageRun(run) && ['completed', 'failed', 'interrupted', 'unknown', 'cancelled'].includes(run.status))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  for (const run of runs) {
    if (run.adopted) return null;
    if (!state.runDetails?.[run.id] || imageResultPages(run).length) return run;
  }
  return null;
}
export function retryRunInput(run, overrides = {}) {
  const input = { stage: run.stage, ...(['full', 'draft', 'revise', 'review', 'topics'].includes(run.stage) ? { recipe: 'auto', materials: '' } : {}) };
  for (const key of ['noteId', 'accountId']) if (run[key]) input[key] = run[key];
  const srcInput = run.input || {};
  for (const key of ['brief', 'instruction', 'pageCount', 'recipe', 'materials', 'liveSearch', 'platform', 'creativeMode', 'visualMode']) {
    if (srcInput[key] !== undefined) input[key] = srcInput[key];
  }
  if (input.platform === undefined && (run.platform === 'xiaohongshu' || run.platform === 'wechat')) {
    input.platform = run.platform;
  }
  if (overrides && typeof overrides === 'object') {
    for (const key of ['brief', 'instruction', 'materials', 'pageCount', 'recipe', 'platform', 'creativeMode', 'visualMode']) {
      if (overrides[key] !== undefined && overrides[key] !== null) input[key] = overrides[key];
    }
  }
  if (isImageRun(run)) {
    if (srcInput.pageId) input.pageId = srcInput.pageId;
    if (srcInput.missingOnly) input.missingOnly = true;
  }
  return input;
}
export const REASONING_EFFORT_OPTIONS = ['auto', 'off', 'low', 'medium', 'high', 'xhigh'];
// Settings drafts contain public fields only. New passwords belong to the mounted component.
export function settingsDraft(settings) {
  const wc = settings?.wechat;
  const rawEffort = String(settings?.text?.reasoningEffort || '').trim();
  const reasoningEffort = REASONING_EFFORT_OPTIONS.includes(rawEffort) ? rawEffort : 'auto';
  const rawReviewEffort = String(settings?.review?.reasoningEffort || '').trim();
  const reviewReasoningEffort = REASONING_EFFORT_OPTIONS.includes(rawReviewEffort) ? rawReviewEffort : 'auto';
  return {
    text: { provider: settings?.text?.provider || '', model: settings?.text?.model || '', reasoningEffort },
    review: { provider: settings?.review?.provider || '', model: settings?.review?.model || '', reasoningEffort: reviewReasoningEffort },
    image: Object.fromEntries(['baseUrl', 'model', 'size', 'quality'].map(key => [key, settings?.image?.[key] || ''])),
    ...(wc ? {
      wechat: {
        appId: wc.appId || '',
        apiBaseUrl: wc.apiBaseUrl || '',
        defaultAuthor: wc.defaultAuthor || '',
        contentSourceUrl: wc.contentSourceUrl || '',
        needOpenComment: wc.needOpenComment !== false,
        onlyFansCanComment: wc.onlyFansCanComment === true,
      },
    } : {}),
  };
}

export function wechatSettingsDraft(settings) {
  const wc = settings?.wechat || {};
  return {
    appId: wc.appId || '',
    apiBaseUrl: wc.apiBaseUrl || '',
    defaultAuthor: wc.defaultAuthor || '',
    contentSourceUrl: wc.contentSourceUrl || '',
    needOpenComment: wc.needOpenComment !== false,
    onlyFansCanComment: wc.onlyFansCanComment === true,
  };
}
export const settingsEqual = (left, right) => JSON.stringify(settingsDraft(left)) === JSON.stringify(settingsDraft(right));
export function validateConnectionSettings({ text, review, image, wechat } = {}, { hasNewKey = false, clearKey = false, hasNewWechatSecret = false, clearWechatSecret = false } = {}) {
  const issues = {};
  const bounded = (value, max) => typeof value === 'string' && value.trim().length <= max && !/[\u0000-\u001f\u007f]/u.test(value);
  if (text) {
    if (!bounded(text.provider, 300)) issues.textProvider = 'invalidRoute';
    if (!bounded(text.model, 300)) issues.textModel = 'invalidRoute';
    if (!!(typeof text.provider === 'string' && text.provider.trim()) !== !!(typeof text.model === 'string' && text.model.trim())) issues.textModel = 'routePairRequired';
    if (text.reasoningEffort !== undefined && text.reasoningEffort !== '' && !REASONING_EFFORT_OPTIONS.includes(String(text.reasoningEffort).trim())) issues.textModel = 'invalidRoute';
  }
  if (review) {
    if (!bounded(review.provider ?? '', 300)) issues.reviewProvider = 'invalidRoute';
    if (!bounded(review.model ?? '', 300)) issues.reviewModel = 'invalidRoute';
    if (!!(typeof review.provider === 'string' && review.provider.trim()) !== !!(typeof review.model === 'string' && review.model.trim())) issues.reviewModel = 'routePairRequired';
    if (review.reasoningEffort !== undefined && review.reasoningEffort !== '' && !REASONING_EFFORT_OPTIONS.includes(String(review.reasoningEffort).trim())) issues.reviewModel = 'invalidRoute';
  }
  if (image) {
    try {
      const url = new URL(image.baseUrl);
      if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password || url.search || url.hash || !bounded(image.baseUrl, 2000)) throw new Error();
    } catch { issues.baseUrl = 'invalidEndpoint'; }
    if (!bounded(image.model, 300) || !image.model.trim()) issues.imageModel = 'imageModelRequired';
    for (const field of ['size', 'quality']) if (!bounded(image[field], 100)) issues[field] = 'invalidParameter';
  }
  if (wechat) {
    if (wechat.appId !== undefined && !bounded(wechat.appId, 120)) issues.wechatAppId = 'invalidWechatAppId';
    if (wechat.defaultAuthor !== undefined && !bounded(wechat.defaultAuthor, 80)) issues.wechatDefaultAuthor = 'invalidParameter';
    if (wechat.apiBaseUrl && wechat.apiBaseUrl.trim()) {
      try {
        const url = new URL(wechat.apiBaseUrl.trim());
        if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password || url.search || url.hash || !bounded(wechat.apiBaseUrl, 2000)) throw new Error();
      } catch { issues.wechatApiBaseUrl = 'invalidWechatEndpoint'; }
    }
    if (wechat.contentSourceUrl && wechat.contentSourceUrl.trim()) {
      try {
        const url = new URL(wechat.contentSourceUrl.trim());
        if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password || !bounded(wechat.contentSourceUrl, 2048)) throw new Error();
      } catch { issues.wechatContentSourceUrl = 'invalidWechatSourceUrl'; }
    }
    if (hasNewWechatSecret && !String(wechat.appId || '').trim()) issues.wechatAppId = 'wechatAppIdRequired';
  }
  if (hasNewKey && clearKey) issues.apiKey = 'keyIntentConflict';
  if (hasNewWechatSecret && clearWechatSecret) issues.wechatSecret = 'keyIntentConflict';
  return issues;
}
export function catalogRoute(catalog, text) {
  if (!text?.provider && !text?.model) return { mode: 'default', selection: catalog?.defaultSelection || null, models: [] };
  const provider = catalog?.providers?.find(item => item.id === text.provider);
  const models = provider?.models || [];
  return { mode: provider && models.some(item => item.id === text.model) ? 'catalog' : 'manual', selection: text, models };
}
export const connectionCheckCurrent = (check, settings, dirty = false) => !!check && !dirty && check.settingsRevision === (settings?.revision || 1);
export const validateNewSettingsPassword = value => typeof value !== 'string' || value.length > 8192 || /[\u0000-\u001f\u007f]/u.test(value) ? 'invalidApiKey' : null;
export const validateNewWechatSecret = value => typeof value !== 'string' || value.length > 512 || /[\u0000-\u001f\u007f]/u.test(value) ? 'invalidApiKey' : null;
export const resetSettingsPassword = () => ({ apiKey: '', clearKey: false });
export const resetWechatSecret = () => ({ appSecret: '', clearSecret: false });
export function wechatSecretForAppId(secretState, previousAppId, nextAppId) {
  return String(previousAppId || '').trim() === String(nextAppId || '').trim() ? secretState : resetWechatSecret();
}
export function normalizedImageEndpoint(value) {
  try { return new URL(value.trim()).toString().replace(/\/+$/u, ''); } catch { return value.trim().replace(/\/+$/u, ''); }
}
export function passwordForEndpoint(password, previous, next) {
  return normalizedImageEndpoint(previous) === normalizedImageEndpoint(next) ? password : resetSettingsPassword();
}
export function imageConfigStatus(settings) {
  const loaded = !!settings;
  const baseUrl = String(settings?.image?.baseUrl || '').trim();
  const model = String(settings?.image?.model || '').trim();
  const hasKey = !!settings?.image?.hasKey;
  const ready = loaded && hasKey && !!baseUrl && !!model;
  const missing = !loaded
    ? ['settings']
    : [
        ...(!baseUrl ? ['baseUrl'] : []),
        ...(!model ? ['model'] : []),
        ...(!hasKey ? ['apiKey'] : []),
      ];
  let host = '';
  if (baseUrl) {
    try { host = new URL(baseUrl).host; } catch { host = baseUrl.slice(0, 48); }
  }
  return { loaded, ready, baseUrl, host, model, hasKey, missing };
}
export function humanizeRpcError(error) {
  const rawMsg = String(error?.message || error || '').trim();
  const isAbort = error?.name === 'AbortError' || /signal is aborted without reason|operation was aborted|\baborted\b/i.test(rawMsg);
  if (isAbort) {
    return {
      code: 'aborted',
      message: '请求连接超时或已中断，请稍后重试（若正在执行长文/SVG 生成，后台可能仍在处理，稍等片刻再试即可）',
    };
  }
  return { message: rawMsg || '请求失败，请稍后重试', code: error?.code || 'connection' };
}
export function createStudioModel(call, delay = 650) {
  const FAV_MODELS_KEY = 'cs-ddb4-fav-models-v1';
  const MODEL_LATENCY_CACHE_KEY = 'cs-ddb4-model-latencies-v1';
  const LATENCY_CACHE_TTL_MS = 15 * 60 * 1000;
  const readFavModels = () => {
    try {
      const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(FAV_MODELS_KEY) : null;
      const parsed = raw ? JSON.parse(raw) : [];
      if (!Array.isArray(parsed)) return [];
      return parsed
        .filter(item => item && typeof item.provider === 'string' && item.provider.trim() && typeof item.model === 'string' && item.model.trim())
        .slice(0, 12)
        .map(item => ({ provider: item.provider.trim(), model: item.model.trim(), name: String(item.name || item.model).trim() }));
    } catch { return []; }
  };
  const writeFavModels = list => {
    try { if (typeof localStorage !== 'undefined') localStorage.setItem(FAV_MODELS_KEY, JSON.stringify((list || []).slice(0, 12))); } catch {}
  };
  const readCachedLatencies = () => {
    try {
      const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(MODEL_LATENCY_CACHE_KEY) : null;
      const parsed = raw ? JSON.parse(raw) : {};
      if (!parsed || typeof parsed !== 'object') return {};
      const nowMs = Date.now();
      const out = {};
      for (const [k, v] of Object.entries(parsed)) {
        if (!v || !['online', 'offline'].includes(v.status)) continue;
        const ts = Date.parse(v.checkedAt || '');
        if (!Number.isFinite(ts) || nowMs - ts >= LATENCY_CACHE_TTL_MS) continue;
        out[k] = v;
      }
      return out;
    } catch { return {}; }
  };
  const writeCachedLatencies = map => {
    try {
      if (typeof localStorage === 'undefined') return;
      const entries = Object.entries(map || {})
        .filter(([, v]) => v && ['online', 'offline'].includes(v.status) && v.checkedAt)
        .sort((a, b) => (Date.parse(b[1].checkedAt) || 0) - (Date.parse(a[1].checkedAt) || 0))
        .slice(0, 80);
      localStorage.setItem(MODEL_LATENCY_CACHE_KEY, JSON.stringify(Object.fromEntries(entries)));
    } catch {}
  };
  let state = { notes: [], accounts: [], runs: [], runDetails: {}, proseTasks: {}, serverProseTasks: [], serverNovelTasks: [], writingGuide: null, guideError: null, settings: null, connectionCatalog: null, catalogError: null, connectionChecks: {}, modelLatencies: readCachedLatencies(), favoriteModels: readFavModels(), agentProviderStatuses: {}, agentProvidersCheckedAt: null, settingsError: null, hotspots: null, selectedId: null, drafts: {}, versions: {}, loading: false, busy: false, pending: {}, error: null, online: true, singlePageImageFill: false };
  let stopped = false, viewers = 0, pollTimer = null, polling = false, refreshWork = null, guideWork = null, catalogSequence = 0;
  let selectionEpoch = 0;
  const checkSequence = { text: 0, review: 0, image: 0, wechat: 0 };
  const invalidateConnectionChecks = (target) => {
    const checks = { ...state.connectionChecks }, pending = { ...state.pending };
    for (const key of target ? [target] : ['text', 'review', 'image', 'wechat']) { checkSequence[key]++; delete checks[key]; pending['check:' + key] = false; }
    publish({ connectionChecks: checks, pending });
  };
  const acceptSettings = saved => {
    if (!saved || (state.settings?.revision || 0) > (saved.revision || 1)) return;
    if ((state.settings?.revision || 1) !== (saved.revision || 1) || !settingsEqual(state.settings, saved)) invalidateConnectionChecks();
    publish({ settings: { ...saved, revision: saved.revision || 1 } });
  };
  const ACCT_PLATFORM_KEY = 'cs-ddb4-acct-platform-v1';
  const readAcctPlatforms = () => {
    try { const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(ACCT_PLATFORM_KEY) : null; const parsed = raw ? JSON.parse(raw) : {}; return parsed && typeof parsed === 'object' ? parsed : {}; } catch { return {}; }
  };
  const writeAcctPlatform = (id, platform) => {
    if (!id || !platform) return;
    try { if (typeof localStorage !== 'undefined') { const map = readAcctPlatforms(); map[id] = platform; localStorage.setItem(ACCT_PLATFORM_KEY, JSON.stringify(map)); } } catch {}
  };
  const mergeAccountPlatform = acc => {
    if (!acc || acc.platform) return acc;
    const saved = readAcctPlatforms()[acc.id];
    return saved ? { ...acc, platform: saved } : acc;
  };
  const listeners = new Set(), timers = new Map(), saving = new Map(), controllers = new Set(), history = new Map();
  const singlePagePrepared = new Map();
  const noteHistory = id => { let bucket = history.get(id); if (!bucket) { bucket = { past: [], future: [], lastKey: '', lastAt: 0 }; history.set(id, bucket); } return bucket; };
  const snapshotEditable = note => structuredClone({ title: note.title, digest: note.digest, author: note.author, sourceUrl: note.sourceUrl, titles: note.titles, idea: note.idea, body: note.body, topics: note.topics, pages: note.pages, status: note.status, accountId: note.accountId, design: note.design, scheduledAt: note.scheduledAt, metrics: note.metrics });
  const withHistoryFlags = (id, entry) => {
    const bucket = history.get(id);
    return { ...entry, canUndo: !!(bucket?.past.length), canRedo: !!(bucket?.future.length) };
  };
  const info = error => humanizeRpcError(error);
  const publish = patch => { if (stopped) return; state = { ...state, ...patch }; listeners.forEach(fn => fn()); };
  const loadConnectionsCatalog = async () => {
    const sequence = ++catalogSequence;
    publish({ pending: { ...state.pending, catalog: true }, catalogError: null });
    try {
      const { catalog } = await request({ action: 'connections.catalog' });
      if (stopped || sequence !== catalogSequence) return null;
      publish({ connectionCatalog: catalog }); return catalog;
    } catch { if (sequence === catalogSequence) publish({ catalogError: { code: 'catalog-unavailable', message: 'catalog-unavailable' } }); return null; }
    finally { if (sequence === catalogSequence) publish({ pending: { ...state.pending, catalog: false } }); }
  };
  const setEntry = (id, entry) => publish({ drafts: { ...state.drafts, [id]: entry } });
  const activeProseRequests = new Map();
  const summary = note => ({ id: note.id, platform: note.platform, title: note.title, ...(note.digest ? { digest: note.digest } : {}), ...(note.author ? { author: note.author } : {}), ...(note.sourceUrl ? { sourceUrl: note.sourceUrl } : {}), ...(note.wechatDraft ? { wechatDraft: structuredClone(note.wechatDraft) } : {}), status: note.status, revision: note.revision, createdAt: note.createdAt, updatedAt: note.updatedAt, excerpt: (note.digest || note.idea || note.body || '').slice(0, 160), pageCount: note.pages?.length || 0, ...(note.accountId ? { accountId: note.accountId } : {}), ...(note.scheduledAt ? { scheduledAt: note.scheduledAt } : {}), ...(note.metrics?.recordedAt || note.metrics && ['views', 'likes', 'saves', 'comments', 'follows', 'ctr', 'openRate', 'readThroughRate', 'shares', 'wowCount', 'highlights'].some(k => Number(note.metrics[k]) > 0) ? { metrics: structuredClone(note.metrics) } : {}), thumbnail: note.pages?.find(p => p.assetId)?.assetId });
  const updateSummary = note => publish({ notes: [summary(note), ...state.notes.filter(n => n.id !== note.id)] });
  async function request(payload, { timeoutMs } = {}) {
    if (stopped) throw new Error('Studio disposed');
    const act = String(payload?.action || '');
    const effectiveMs = Number(timeoutMs) || (
      act === 'prose.chat'
        ? 430000
        : (act.startsWith('vision.') || act === 'prose.extractMeta' || act === 'account.extractVoiceDna' || act === 'providers.login' || act === 'providers.loginSubmit' || act === 'providers.check' || act === 'wechat.pushDraft' || act === 'novel.short.package'
            ? 90000
            : (['reference.fetch', 'hotspots.fetch', 'hotspots.context', 'connections.check', 'run.start', 'run.adopt'].includes(act) ? 35000 : (act === 'model.ping' ? 40000 : 20000)))
    );
    const controller = new AbortController(); controllers.add(controller);
    const secs = Math.round(effectiveMs / 1000);
    const timeoutMsg = `请求超时（>${secs}s），请稍后重试`;
    const timeout = setTimeout(() => controller.abort(new Error(timeoutMsg)), effectiveMs);
    try { return await call(payload, controller.signal); }
    finally { clearTimeout(timeout); controllers.delete(controller); }
  }
  function loadWritingGuide() {
    if (!guideWork) guideWork = request({ action: 'writing.guide' }).then(({ guide }) => { publish({ writingGuide: guide, guideError: null }); return guide; }).catch(error => { guideWork = null; publish({ guideError: info(error) }); return null; });
    return guideWork;
  }
  const scheduleSave = id => { clearTimeout(timers.get(id)); timers.set(id, setTimeout(() => { timers.delete(id); void save(id); }, delay)); };
  async function updateNote(id, revision, patch, savedTheme) {
    const wanted = patch.design?.wechatTheme;
    const send = async supported => {
      if (!wanted || !supported) return request({ action: 'update', id, revision, patch });
      const match = name => name && (supported.includes(name) ? name
        : supported.find(option => canonicalWeChatThemeId(option) === canonicalWeChatThemeId(name)));
      const equivalent = match(wanted);
      const theme = equivalent || match(savedTheme);
      const design = { ...patch.design };
      if (theme) design.wechatTheme = theme;
      else delete design.wechatTheme;
      const { note } = await request({ action: 'update', id, revision, patch: { ...patch, design } });
      return { note, unavailableTheme: equivalent ? undefined : wanted };
    };
    try {
      return await send();
    } catch (error) {
      if (stopped || !wanted || error?.code !== 'invalid-input') throw error;
      const optionsMessage = /(?:^|;\s*)patch\.design\.wechatTheme\s*[:：]\s*([^;]*)/u.exec(error.message || '')?.[1];
      const supported = [...(optionsMessage || '').matchAll(/["'“‘]([a-z][a-z0-9-]+)["'”’]/gu)]
        .map(match => match[1])
        .filter(id => WECHAT_THEMES.some(theme => theme.id === canonicalWeChatThemeId(id)));
      if (!supported.length || supported.includes(wanted)) throw error;
      return send(supported);
    }
  }
  async function save(id) {
    clearTimeout(timers.get(id)); timers.delete(id);
    if (saving.has(id)) { await saving.get(id); if (state.drafts[id]?.dirty && !state.drafts[id]?.error) return save(id); return !state.drafts[id]?.dirty; }
    const entry = state.drafts[id];
    if (!entry?.dirty || stopped) return !entry?.dirty;
    const patch = Object.fromEntries(noteFields.filter(key => entry.note[key] !== undefined).map(key => [key, entry.note[key]]));
    const version = entry.version;
    setEntry(id, { ...entry, saving: true, error: null });
    const work = (async () => {
      try {
        const { note, unavailableTheme } = await updateNote(id, entry.note.revision, patch, entry.savedWechatTheme);
        if (stopped) return false;
        const latest = state.drafts[id], dirty = latest.version !== version;
        const merged = dirty ? { ...latest.note, revision: note.revision, updatedAt: note.updatedAt } : note;
        setEntry(id, {
          ...latest, note: merged, dirty, saving: false, error: null,
          savedWechatTheme: note.design?.wechatTheme,
          unavailableTheme: unavailableTheme || (entry.savedWechatTheme === note.design?.wechatTheme ? latest.unavailableTheme : undefined),
        });
        updateSummary(merged);
        return true;
      } catch (error) {
        // Forward-compatible fallback when DSH Host backend is still serving an older cached ESM module
        // that predates newer optional fields (e.g. design.align / fontScale / showDecor / aspectRatio / brandMark / wechatTheme / sourceUrl / digest / author / metrics).
        if (!stopped && /Unrecognized key/i.test(error?.message || '')) {
          const stripUnknownKeys = (target, message, level) => {
            const next = structuredClone(target);
            if (next.design) {
              delete next.design.fontScale;
              delete next.design.align;
              delete next.design.showDecor;
              delete next.design.wechatTheme;
              delete next.design.wechatFigureRatio;
              delete next.design.visualStrategy;
              delete next.design.textLayout;
              delete next.design.wechatFont;
              delete next.design.wechatColorTone;
              delete next.design.wechatEmphasis;
              delete next.design.wechatParagraph;
              if (level >= 2 || /aspectRatio/i.test(message)) delete next.design.aspectRatio;
              if (level >= 2 || /brandMark/i.test(message)) delete next.design.brandMark;
            }
            delete next.sourceUrl;
            delete next.wechatDraft;
            if (level >= 2 || /digest/i.test(message)) delete next.digest;
            if (level >= 2 || /author/i.test(message)) delete next.author;
            if (level >= 2 || /metrics/i.test(message)) delete next.metrics;
            if (level >= 2 || /scheduledAt/i.test(message)) delete next.scheduledAt;
            if (Array.isArray(next.pages)) {
              next.pages = next.pages.map(p => {
                const copy = { ...p };
                delete copy.role;
                delete copy.caption;
                if (level >= 2 || /mediaAssetId/i.test(message)) delete copy.mediaAssetId;
                return copy;
              });
            }
            for (const m of String(message || '').matchAll(/Unrecognized keys?(?: in object)?:\s*([^\n;]+)/gi)) {
              for (const k of m[1].matchAll(/["'`]([a-zA-Z0-9_]+)["'`]/g)) {
                delete next[k[1]];
                if (next.design) delete next.design[k[1]];
                if (Array.isArray(next.pages)) next.pages.forEach(p => { delete p[k[1]]; });
              }
            }
            return next;
          };
          let attemptPatch = stripUnknownKeys(patch, error.message, 1);
          let lastCompatError = error;
          for (let attempt = 1; attempt <= 2; attempt++) {
            try {
              const { note } = await updateNote(id, entry.note.revision, attemptPatch, entry.savedWechatTheme);
              if (stopped) return false;
              const latest = state.drafts[id], dirty = latest.version !== version;
              const preservedDesign = latest.note.design ? { ...(note.design || {}), ...latest.note.design } : note.design;
              const merged = {
                ...(dirty ? latest.note : note),
                revision: note.revision,
                updatedAt: note.updatedAt,
                ...(preservedDesign ? { design: preservedDesign } : {}),
                ...(latest.note.digest !== undefined && note.digest === undefined ? { digest: latest.note.digest } : {}),
                ...(latest.note.author !== undefined && note.author === undefined ? { author: latest.note.author } : {}),
                ...(latest.note.sourceUrl !== undefined && note.sourceUrl === undefined ? { sourceUrl: latest.note.sourceUrl } : {}),
              };
              setEntry(id, { ...latest, note: merged, dirty, saving: false, savedWechatTheme: note.design?.wechatTheme, error: { code: 'host-reload-required', message: lastCompatError.message } });
              updateSummary(merged);
              return true;
            } catch (retryErr) {
              lastCompatError = retryErr;
              if (!/Unrecognized key/i.test(retryErr?.message || '')) break;
              attemptPatch = stripUnknownKeys(attemptPatch, retryErr.message, attempt + 1);
            }
          }
        }
        if (!stopped) setEntry(id, { ...state.drafts[id], saving: false, error: info(error) });
        return false;
      }
      finally { saving.delete(id); if (!stopped && state.drafts[id]?.dirty && !state.drafts[id]?.error) scheduleSave(id); }
    })();
    saving.set(id, work); const ok = await work;
    if (ok && state.drafts[id]?.dirty) return save(id);
    return ok;
  }
  function acceptNote(note) {
    if (!note || stopped) return;
    const entry = state.drafts[note.id];
    if (!entry?.dirty && !entry?.saving) setEntry(note.id, withHistoryFlags(note.id, { note, dirty: false, saving: false, version: (entry?.version || 0) + 1, error: null, savedWechatTheme: note.design?.wechatTheme, unavailableTheme: entry?.unavailableTheme }));
    updateSummary(entry?.dirty ? entry.note : note);
  }
  async function read(id, discard = false) {
    try {
      const version = state.drafts[id]?.version;
      const { note } = await request({ action: 'read', id });
      if (stopped) return;
      const latest = state.drafts[id];
      if (latest?.version !== version) return note;
      if (discard) { history.delete(id); setEntry(id, withHistoryFlags(id, { note, dirty: false, saving: false, version: (version || 0) + 1, error: null, savedWechatTheme: note.design?.wechatTheme })); updateSummary(note); }
      else acceptNote(note);
      return note;
    } catch (error) { publish({ error: info(error) }); return null; }
  }
  function mergeRun(run) {
    if (!run || stopped) return;
    const current = state.runDetails[run.id] || state.runs.find(r => r.id === run.id);
    if (current?.updatedAt && run.updatedAt && current.updatedAt > run.updatedAt) return;
    publish({ runs: [run, ...state.runs.filter(r => r.id !== run.id)].sort((a, b) => b.createdAt.localeCompare(a.createdAt)), runDetails: { ...state.runDetails, [run.id]: run } });
  }
  function schedulePoll() {
    clearTimeout(pollTimer); pollTimer = null;
    const hasProse = Object.keys(state.proseTasks || {}).length > 0 || (state.serverProseTasks || []).length > 0 || (state.serverNovelTasks || []).length > 0;
    if (!stopped && viewers && (state.runs.some(r => ACTIVE_RUNS.has(r.status)) || hasProse || !state.online)) pollTimer = setTimeout(() => { pollTimer = null; void poll(); }, 2000);
  }
  async function poll() {
    if (polling || stopped || !viewers) return;
    polling = true;
    try {
      const active = state.runs.filter(r => ACTIVE_RUNS.has(r.status));
      const localProse = state.proseTasks || {};
      const serverProse = Array.isArray(state.serverProseTasks) ? state.serverProseTasks : [];
      const serverNovels = Array.isArray(state.serverNovelTasks) ? state.serverNovelTasks : [];
      const proseIds = [...new Set([...Object.keys(localProse), ...serverProse.map(item => item.id).filter(Boolean)])];
      if (!state.online) await refresh(false);
      else {
        const [runResults, proseResults, novelResults] = await Promise.all([
          Promise.all(active.map(r => request({ action: 'run.read', id: r.id }))),
          Promise.all(proseIds.map(async id => {
            try {
              const res = await request({ action: 'prose.status', requestId: id });
              return { id, status: res?.status || null };
            } catch {
              return { id, status: undefined };
            }
          })),
          Promise.all(serverNovels.map(async item => {
            try {
              const res = await request({ action: 'novel.status', id: item.id, generationId: item.generationId });
              return { generationId: item.generationId, status: res || null };
            } catch (err) {
              const gone = err?.code === 'not-found' || /no longer available/i.test(String(err?.message || ''));
              return { generationId: item.generationId, status: gone ? { status: 'gone' } : undefined };
            }
          })),
        ]);
        runResults.forEach(({ run }) => mergeRun(run));
        if (proseIds.length && !stopped) {
          let nextLocal = state.proseTasks ? { ...state.proseTasks } : {};
          let localChanged = false;
          let nextServer = [...serverProse];
          let serverChanged = false;
          let serverCompleted = false;
          for (const { id, status } of proseResults) {
            if (status && typeof status === 'object') {
              if (nextLocal[id]) {
                nextLocal[id] = { ...nextLocal[id], ...status };
                localChanged = true;
              }
              const sIdx = nextServer.findIndex(item => item.id === id);
              if (sIdx >= 0) {
                nextServer[sIdx] = { ...nextServer[sIdx], ...status };
                serverChanged = true;
              }
            } else if (status === null) {
              const prevLen = nextServer.length;
              nextServer = nextServer.filter(item => item.id !== id);
              if (nextServer.length !== prevLen) {
                serverChanged = true;
                if (!nextLocal[id]) serverCompleted = true;
              }
            }
          }
          if (localChanged || serverChanged) {
            publish({
              ...(localChanged ? { proseTasks: nextLocal } : {}),
              ...(serverChanged ? { serverProseTasks: nextServer } : {}),
            });
          }
          if (serverCompleted) void refresh(false);
        }
        if (serverNovels.length && !stopped) {
          let nextNovels = [...serverNovels];
          let novelChanged = false;
          let novelFinished = false;
          for (const { generationId, status } of novelResults) {
            if (!status) continue;
            if (status.status === 'running') {
              const nIdx = nextNovels.findIndex(item => item.generationId === generationId);
              if (nIdx >= 0) {
                nextNovels[nIdx] = {
                  ...nextNovels[nIdx],
                  phase: status.phase || nextNovels[nIdx].phase,
                  ...(status.updatedAt ? { updatedAt: status.updatedAt } : {}),
                  ...(status.phaseStartedAt ? { phaseStartedAt: status.phaseStartedAt } : {}),
                  ...(status.provider ? { provider: status.provider } : {}),
                  ...(status.model ? { model: status.model } : {}),
                  ...(status.activeRole ? { activeRole: status.activeRole } : {}),
                  ...(status.progress ? { progress: status.progress } : {}),
                };
                novelChanged = true;
              }
            } else {
              const prevLen = nextNovels.length;
              nextNovels = nextNovels.filter(item => item.generationId !== generationId);
              if (nextNovels.length !== prevLen) {
                novelChanged = true;
                novelFinished = true;
              }
            }
          }
          if (novelChanged) publish({ serverNovelTasks: nextNovels });
          if (novelFinished) void refresh(false);
        }
        publish({ online: true });
      }
    } catch (error) { publish({ online: false, error: info(error) }); }
    finally { polling = false; schedulePoll(); }
  }
  async function refresh(visible = true) {
    if (refreshWork) return refreshWork;
    if (visible) publish({ loading: true, error: null });
    refreshWork = (async () => {
      try {
        const result = await request({ action: 'state' });
        const local = Object.values(state.drafts).filter(e => e.dirty || e.saving).map(e => summary(e.note));
        const ids = new Set(local.map(n => n.id));
        const incomingRuns = result.runs || [];
        const incomingIds = new Set(incomingRuns.map(run => run.id));
        const runs = [...incomingRuns.map(run => { const localRun = state.runs.find(r => r.id === run.id); return localRun?.updatedAt > run.updatedAt ? localRun : run; }), ...state.runs.filter(run => !incomingIds.has(run.id))].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
        const details = { ...state.runDetails };
        runs.forEach(run => { if (details[run.id]) details[run.id] = { ...details[run.id], ...run, ...(run.writing ? { writing: { ...details[run.id].writing, ...run.writing } } : {}) }; });
        acceptSettings(result.settings);
        publish({ notes: [...local, ...(result.notes || []).filter(n => !ids.has(n.id))], accounts: (result.accounts || []).map(mergeAccountPlatform), runs, runDetails: details, serverProseTasks: Array.isArray(result.activeProse) ? result.activeProse : [], serverNovelTasks: Array.isArray(result.activeNovels) ? result.activeNovels : [], online: true });
        if (state.selectedId && !state.drafts[state.selectedId]?.dirty && !state.drafts[state.selectedId]?.saving) await read(state.selectedId);
        await Promise.allSettled(runs.filter(r => !details[r.id] && (ACTIVE_RUNS.has(r.status) || r.status === 'awaiting-confirm' || r.status === 'completed' || r.status === 'failed' || r.status === 'cancelled' || r.status === 'interrupted' || r.status === 'unknown')).slice(0, 8).map(async r => { const { run } = await request({ action: 'run.read', id: r.id }); mergeRun(run); }));
      } catch (error) { publish({ error: info(error), online: false }); }
      finally { refreshWork = null; publish({ loading: false }); schedulePoll(); }
    })();
    return refreshWork;
  }
  async function operation(key, payload, consume) {
    if (stopped || state.pending[key]) return null;
    publish({ pending: { ...state.pending, [key]: true }, error: null });
    try { const value = await (typeof payload === 'function' ? payload() : request(payload)); if (stopped) return null; consume?.(value); return value; }
    catch (error) { publish({ error: info(error) }); return null; }
    finally { publish({ pending: { ...state.pending, [key]: false } }); }
  }
  async function startMissingPages(input) {
    if (!state.singlePageImageFill) {
      try {
        return await request({ action: 'run.start', ...input });
      } catch (error) {
        // Retry only a schema rejection that occurred before the Host could create a run.
        if (stopped || error?.code !== 'invalid-input' || !/^request:\s*Unrecognized key:\s*["']missingOnly["']\s*\.?$/i.test(error.message || '')) throw error;
        publish({ singlePageImageFill: true });
      }
    }
    const { note } = await request({ action: 'read', id: input.noteId });
    const entry = state.drafts[input.noteId];
    if (entry?.dirty || entry?.saving || (entry?.note?.revision || 0) > note.revision) {
      throw Object.assign(new Error('Save the current draft before preparing missing images.'), { code: 'missing-page-draft-changed' });
    }
    acceptNote(note);
    const [page] = selectRenderPages(note, input.stage, input);
    if (!page) throw Object.assign(new Error('No eligible missing page remains.'), { code: 'missing-pages' });
    const { missingOnly, ...singlePage } = input;
    const result = await request({ action: 'run.start', ...singlePage, pageId: page.id });
    if (input.stage === 'images' && result?.run?.status === 'awaiting-confirm') {
      singlePagePrepared.set(result.run.id, { noteId: note.id, revision: note.revision });
    }
    return result;
  }
  async function start(input) {
    if (input.noteId && !await save(input.noteId)) return null;
    if (input.resumeFromRunId) {
      if (stopped || state.pending.start) return null;
      publish({ pending: { ...state.pending, start: true }, error: null });
      try {
        const value = await request({ action: 'run.start', ...input });
        if (stopped) return null;
        if (value?.run) mergeRun(value.run);
        schedulePoll();
        return value?.run || null;
      } catch (error) {
        if (!stopped && /Unrecognized key.*resumeFromRunId/i.test(error?.message || '')) {
          let prev = state.runDetails[input.resumeFromRunId];
          if (!prev) {
            try {
              const fetched = await request({ action: 'run.read', id: input.resumeFromRunId });
              if (fetched?.run) { mergeRun(fetched.run); prev = fetched.run; }
            } catch {}
          }
          const cand = prev?.result;
          if (cand && typeof cand.body === 'string' && cand.body.trim() && Array.isArray(cand.pages) && cand.pages.length > 0) {
            try {
              const plat = prev.input?.platform || prev.platform || 'xiaohongshu';
              let targetNote = null;
              if (prev.noteId) {
                const existingRes = await request({ action: 'read', id: prev.noteId }).catch(() => null);
                if (existingRes?.note && !existingRes.note.body?.trim()) targetNote = existingRes.note;
              }
              if (!targetNote) {
                const createdRes = await request({
                  action: 'create',
                  platform: plat,
                  title: cand.title || '',
                  ...(cand.digest ? { digest: cand.digest } : {}),
                  ...(prev.accountId ? { accountId: prev.accountId } : {}),
                });
                targetNote = createdRes?.note || null;
              }
              if (targetNote) {
                const patch = {
                  title: cand.title || targetNote.title || '',
                  ...(cand.titles?.length ? { titles: cand.titles } : {}),
                  ...(cand.digest ? { digest: cand.digest } : {}),
                  body: cand.body,
                  ...(cand.topics?.length ? { topics: cand.topics } : {}),
                  pages: cand.pages.map(({ id, heading, copy, imagePrompt, template }) => ({ id, heading, copy, imagePrompt, ...(template ? { template } : {}) })),
                  ...(cand.design ? { design: cand.design } : {}),
                };
                const savedRes = await request({ action: 'update', id: targetNote.id, revision: targetNote.revision, patch });
                if (savedRes?.note) acceptNote(savedRes.note);
                const blocks = (prev.writing?.report?.local?.issues || []).filter(i => i.severity === 'block').map(i => i.message);
                const edits = (prev.writing?.report?.editorial?.checks || []).filter(c => c.status === 'revise' && c.fix).map(c => c.fix);
                const fixList = blocks.length ? blocks : edits;
                const fixInstruction = [
                  '请在保留当前文章主题、标题、章节与已有正文内容的前提下，仅针对以下待修复项做精准定向修复（不要推倒重写）：',
                  ...(fixList.length ? fixList.map((m, idx) => `${idx + 1}. ${m}`) : ['请修复未通过的本地字数或分镜格式限制，并保持全文完整通顺。']),
                  prev.input?.instruction ? `\n原始写作要求：${prev.input.instruction}` : '',
                ].filter(Boolean).join('\n');
                const revived = await request({
                  action: 'run.start',
                  stage: 'revise',
                  noteId: targetNote.id,
                  platform: plat,
                  pageCount: cand.pages.length,
                  instruction: fixInstruction.slice(0, 19000),
                  ...(prev.input?.recipe ? { recipe: prev.input.recipe } : {}),
                  ...(prev.input?.materials ? { materials: prev.input.materials } : {}),
                  ...(prev.accountId ? { accountId: prev.accountId } : {}),
                });
                if (!stopped && revived?.run) {
                  mergeRun(revived.run);
                  publish({ selectedId: targetNote.id, error: null });
                  schedulePoll();
                  return revived.run;
                }
              }
            } catch {}
          }
          if (!stopped) {
            publish({
              error: {
                code: 'host-reload-required',
                message: '当前客户端后台进程仍缓存着旧版插件后端，尚未加载「断点续跑」接口。请完全退出 DeepSeek Harness（含右下角托盘图标）后重新打开，即可直接从断点继续；或点右侧「从头重新生成」。',
              },
            });
          }
          return null;
        }
        if (!stopped) publish({ error: info(error) });
        return null;
      } finally {
        if (!stopped) publish({ pending: { ...state.pending, start: false } });
      }
    }
    const fillMissing = input.missingOnly && input.noteId && !input.pageId && isImageRun(input);
    const runWithCompat = async () => {
      try {
        return await request({ action: 'run.start', ...input });
      } catch (error) {
        const msg = String(error?.message || '');
        if (!/Unrecognized key/i.test(msg)) throw error;
        const fallback = { ...input };
        const strategyHints = {
          atmosphere: '【配图策略：纯氛围摄影/插画，画面0字上屏，仅配简短图注】',
          infographic: '【配图策略：干货图解为主，极简短标签，严禁把正文段落搬上图片】',
          mixed: '【配图策略：氛围无字呼吸图与精简图解混排，严禁复读正文】',
        };
        if (fallback.visualStrategy) {
          const hint = strategyHints[fallback.visualStrategy];
          delete fallback.visualStrategy;
          if (hint) fallback.instruction = [hint, fallback.instruction].filter(Boolean).join('\n');
        }
        for (const m of msg.matchAll(/Unrecognized keys?(?: in object)?:\s*([^\n;]+)/gi)) {
          for (const k of m[1].matchAll(/["'`]([a-zA-Z0-9_]+)["'`]/g)) {
            if (k[1] !== 'action' && k[1] !== 'stage') delete fallback[k[1]];
          }
        }
        return await request({ action: 'run.start', ...fallback });
      }
    };
    const result = await operation('start', fillMissing ? () => startMissingPages(input) : runWithCompat, ({ run }) => mergeRun(run));
    schedulePoll(); return result?.run || null;
  }
  async function create(input = {}) {
    const result = await operation('create', { action: 'create', ...input }, ({ note }) => { acceptNote(note); publish({ selectedId: note.id }); });
    return result?.note || null;
  }
  return {
    getSnapshot: () => state,
    subscribe: fn => { listeners.add(fn); return () => listeners.delete(fn); },
    mount() { viewers++; void loadWritingGuide(); void refresh(); return () => { viewers = Math.max(0, viewers - 1); if (!viewers) { clearTimeout(pollTimer); pollTimer = null; } }; },
    refresh, create, start, save,
    select(id) { selectionEpoch++; if (state.selectedId) void save(state.selectedId); publish({ selectedId: id, error: null }); if (id && !state.drafts[id]?.dirty) void read(id); },
    change(id, patch) {
      const entry = state.drafts[id]; if (!entry || stopped) return;
      const bucket = noteHistory(id);
      const patchKey = Object.keys(patch).sort().join(',');
      const nowMs = Date.now();
      if (patchKey !== bucket.lastKey || nowMs - bucket.lastAt > 800 || bucket.past.length === 0) {
        bucket.past.push(snapshotEditable(entry.note));
        if (bucket.past.length > 30) bucket.past.shift();
      }
      bucket.future = [];
      bucket.lastKey = patchKey;
      bucket.lastAt = nowMs;
      let invalidated = false;
      const visualDesignKey = d => { if (!d) return ''; const { wechatTheme: _wt, textLayout: _tl, wechatFont: _wf, wechatColorTone: _wct, wechatEmphasis: _we, wechatParagraph: _wp, ...rest } = d; return JSON.stringify(rest); };
      const designChanged = patch.design !== undefined && visualDesignKey(patch.design) !== visualDesignKey(entry.note.design);
      const native = isFullPageDesign(entry.note) || isFullPageDesign({ design: patch.design });
      const titleChanged = native && patch.title !== undefined && patch.title !== entry.note.title;
      const orderChanged = patch.pages && patch.pages.map(page => page.id).join('\0') !== entry.note.pages.map(page => page.id).join('\0');
      if (patch.pages || designChanged || titleChanged) {
        patch = { ...patch, pages: (patch.pages || entry.note.pages).map((page, index) => {
          const old = entry.note.pages.find(p => p.id === page.id);
          const sceneChanged = old && old.imagePrompt !== page.imagePrompt;
          const textChanged = old && (old.heading !== page.heading || old.copy !== page.copy || old.template !== page.template || entry.note.pages[index]?.id !== page.id);
          if (!sceneChanged && !textChanged && !designChanged && !titleChanged && !orderChanged) return page;
          const clean = { ...page }; delete clean.assetId;
          if (sceneChanged || native) delete clean.rawAssetId;
          invalidated = true; return clean;
        }) };
      }
      if (invalidated && entry.note.status === 'ready' && patch.status === undefined) patch.status = 'writing';
      const next = withHistoryFlags(id, { ...entry, note: { ...entry.note, ...patch }, dirty: true, version: entry.version + 1 });
      setEntry(id, next); updateSummary(next.note); if (!entry.error) scheduleSave(id);
    },
    undo(id) {
      const entry = state.drafts[id], bucket = history.get(id);
      if (!entry || !bucket?.past.length || stopped) return false;
      const prev = bucket.past.pop();
      bucket.future.push(snapshotEditable(entry.note));
      bucket.lastKey = ''; bucket.lastAt = 0;
      const next = withHistoryFlags(id, { ...entry, note: { ...entry.note, ...prev }, dirty: true, version: entry.version + 1 });
      setEntry(id, next); updateSummary(next.note); if (!entry.error) scheduleSave(id);
      return true;
    },
    redo(id) {
      const entry = state.drafts[id], bucket = history.get(id);
      if (!entry || !bucket?.future.length || stopped) return false;
      const restored = bucket.future.pop();
      bucket.past.push(snapshotEditable(entry.note));
      bucket.lastKey = ''; bucket.lastAt = 0;
      const next = withHistoryFlags(id, { ...entry, note: { ...entry.note, ...restored }, dirty: true, version: entry.version + 1 });
      setEntry(id, next); updateSummary(next.note); if (!entry.error) scheduleSave(id);
      return true;
    },
    async duplicateNote(id, { targetPlatform, keepMedia = false } = {}) {
      if (state.drafts[id]?.dirty) await save(id);
      const result = await operation('duplicate:' + id, {
        action: 'duplicate',
        id,
        ...(targetPlatform ? { targetPlatform } : {}),
        ...(keepMedia ? { keepMedia: true } : {}),
      }, ({ note }) => {
        acceptNote(note);
        publish({ selectedId: note.id });
      });
      return result?.note || null;
    },
    async setNoteStatus(id, status) {
      if (!id || !['idea', 'writing', 'ready', 'uploaded', 'published'].includes(status) || stopped) return false;
      const summaryItem = state.notes.find(n => n.id === id);
      if (summaryItem?.status === status) return false;
      if (state.drafts[id]?.dirty) await save(id);
      const rev = state.drafts[id]?.note?.revision ?? summaryItem?.revision;
      try {
        const { note } = await request({ action: 'update', id, ...(rev ? { revision: rev } : {}), patch: { status } });
        if (note) { acceptNote(note); return true; }
      } catch (error) {
        publish({ error: info(error) });
      }
      return false;
    },
    async setNoteSchedule(id, scheduledAt) {
      if (!id || stopped) return false;
      const cleanDate = String(scheduledAt || '').trim();
      if (state.drafts[id]?.dirty && !await save(id)) return false;
      const rev = state.drafts[id]?.note?.revision ?? state.notes.find(n => n.id === id)?.revision;
      try {
        const { note } = await request({ action: 'update', id, ...(rev ? { revision: rev } : {}), patch: { scheduledAt: cleanDate } });
        if (note) {
          const entry = state.drafts[id];
          if (entry?.dirty) {
            if (entry.note.revision !== rev) return false;
            const merged = {...entry.note, scheduledAt: cleanDate, revision:note.revision};
            setEntry(id,{...entry,note:merged});
            updateSummary(merged);
            scheduleSave(id);
          } else acceptNote(note);
          return true;
        }
      } catch (error) {
        publish({ error: info(error) });
      }
      return false;
    },
    async readCover(noteId, assetId) {
      return request({action:'asset.coverRead',noteId,assetId}, {timeoutMs:30000});
    },
    async applyCover(source, heading, copy, bytes, style, background, reuseBackground) {
      const id = source.id;
      if (stopped || !await save(id)) return null;
      const current = state.drafts[id]?.note;
      if (!current || current.body !== source.body || current.title !== source.title ||
          JSON.stringify(current.pages) !== JSON.stringify(source.pages)) return null;
      const {note} = await request({action:'asset.cover', userAction:true, noteId:id, revision:current.revision,
        ...(style ? {style} : {}), ...(background ? {background:archiveBase64(background)} : {}),
        ...(reuseBackground ? {reuseBackground:true} : {}),
        heading:heading.trim(), copy:copy.trim(), data:archiveBase64(bytes)}, {timeoutMs:60000});
      acceptNote(note);
      return note;
    },
    async uploadPageMedia(noteId, pageId, data, slot = 'primary') {
      if (!noteId || !pageId || !data || stopped) return null;
      if (state.drafts[noteId]?.dirty && !await save(noteId)) return null;
      const payload = { action: 'asset.upload', noteId, pageId, data, ...(slot === 'secondary' ? { slot: 'secondary' } : {}) };
      const result = await operation(`upload:${noteId}:${pageId}:${slot}`, payload, ({ note }) => {
        if (note) acceptNote(note);
      });
      return result?.note || null;
    },
    async removePageMedia(noteId, pageId, slot = 'primary') {
      if (!noteId || !pageId || stopped) return null;
      if (state.drafts[noteId]?.dirty && !await save(noteId)) return null;
      const payload = { action: 'asset.remove', noteId, pageId, ...(slot === 'secondary' ? { slot: 'secondary' } : {}) };
      const result = await operation(`remove-media:${noteId}:${pageId}:${slot}`, payload, ({ note }) => {
        if (note) acceptNote(note);
      });
      return result?.note || null;
    },
    async extractVoiceDna({ accountId, samples, mode = 'local', model } = {}) {
      if (stopped || !Array.isArray(samples) || !samples.length) return null;
      const key = 'voice:extract';
      if (state.pending[key]) return null;
      publish({ pending: { ...state.pending, [key]: true } });
      try {
        const value = await request({
          action: 'account.extractVoiceDna',
          ...(accountId ? { accountId } : {}),
          samples: samples.slice(0, 10),
          mode,
          ...(model?.provider && model?.model ? { model } : {}),
        });
        return value;
      } catch (error) {
        if (/Invalid discriminator value|Unrecognized key/i.test(error?.message || '')) {
          return { voiceDna: analyzeVoiceSamplesLocal(samples), mode: 'local', hostReloadRequired: true };
        }
        return { error: info(error) };
      } finally {
        if (!stopped) publish({ pending: { ...state.pending, [key]: false } });
      }
    },
    async parseMetricsVision({ platform = 'xiaohongshu', imageData, rawText, model } = {}) {
      if (stopped) return null;
      const key = 'vision:metrics';
      if (state.pending[key]) return null;
      publish({ pending: { ...state.pending, [key]: true } });
      try {
        return await request({
          action: 'vision.parseMetrics',
          platform,
          ...(imageData ? { imageData } : {}),
          ...(rawText ? { rawText } : {}),
          ...(model?.provider && model?.model ? { model } : {}),
        });
      } catch (error) {
        if (/Invalid discriminator value|Unrecognized key/i.test(error?.message || '')) {
          if (rawText?.trim()) return { metrics: parseAnalyticsText(rawText, platform), visionMode: 'local-parser', hostReloadRequired: true };
          return { error: { code: 'host-reload-required', message: '请先重启 DeepSeek Harness 以启用截图 OCR 后端，或直接复制后台数据文本粘贴识别。' } };
        }
        return { error: info(error) };
      } finally {
        if (!stopped) publish({ pending: { ...state.pending, [key]: false } });
      }
    },
    async critiqueCoverVision({ noteId, styleId, titleOverride, useAi = true, model } = {}) {
      if (stopped || !noteId) return null;
      if (state.drafts[noteId]?.dirty && !await save(noteId)) return null;
      const key = `vision:critique:${noteId}`;
      if (state.pending[key]) return null;
      publish({ pending: { ...state.pending, [key]: true } });
      try {
        return await request({
          action: 'vision.critiqueCover',
          noteId,
          ...(styleId ? { styleId } : {}),
          ...(titleOverride ? { titleOverride } : {}),
          useAi,
          ...(model?.provider && model?.model ? { model } : {}),
        });
      } catch (error) {
        if (/Invalid discriminator value|Unrecognized key/i.test(error?.message || '')) {
          return { error: { code: 'host-reload-required', message: '请重启 DeepSeek Harness 以启用新版信息流视觉审片引擎。' } };
        }
        return { error: info(error) };
      } finally {
        if (!stopped) publish({ pending: { ...state.pending, [key]: false } });
      }
    },
    async captionSlideVision({ noteId, pageId, hint = '', model } = {}) {
      if (stopped || !noteId || !pageId) return null;
      if (state.drafts[noteId]?.dirty && !await save(noteId)) return null;
      const key = `vision:caption:${pageId}`;
      if (state.pending[key]) return null;
      publish({ pending: { ...state.pending, [key]: true } });
      try {
        return await request({
          action: 'vision.captionSlide',
          noteId,
          pageId,
          ...(hint ? { hint } : {}),
          ...(model?.provider && model?.model ? { model } : {}),
        });
      } catch (error) {
        if (/Invalid discriminator value|Unrecognized key/i.test(error?.message || '')) {
          return { error: { code: 'host-reload-required', message: '请重启 DeepSeek Harness 以启用 AI 看图写配文功能。' } };
        }
        return { error: info(error) };
      } finally {
        if (!stopped) publish({ pending: { ...state.pending, [key]: false } });
      }
    },
    async proseChat({ noteId, platform, accountId, currentTitle, currentBody, instruction, materials, selection, selectionRange, baseRevision, applyToNote, sourceMeta, targetLengthHint, voiceStyleHint, hookHint, liveSearch, mode = 'write', history } = {}) {
      if (stopped) return null;
      const trimmedInst = String(instruction || '').trim();
      if (!trimmedInst) return { error: { code: 'invalid-input', message: '请输入写作需求或修改意见。' } };
      const key = 'prose-chat:' + (noteId || 'new');
      if (state.pending[key]) return null;
      const requestId = 'prose-' + Date.now() + '-' + Math.random().toString(36).slice(2, 8);
      activeProseRequests.set(key, requestId);
      const linkedNote = noteId ? (state.drafts[noteId]?.note || state.notes.find(n => n.id === noteId)) : null;
      const resolvedPlatform = platform || linkedNote?.platform || 'xiaohongshu';
      const resolvedTitle = String(currentTitle || linkedNote?.title || '').trim().slice(0, 120);
      publish({
        pending: { ...state.pending, [key]: true },
        proseTasks: {
          ...(state.proseTasks || {}),
          [requestId]: {
            id: requestId,
            key,
            noteId: noteId || null,
            platform: resolvedPlatform,
            title: resolvedTitle,
            instruction: trimmedInst.slice(0, 180),
            mode,
            liveSearch: !!liveSearch,
            startedAt: Date.now(),
            updatedAt: Date.now(),
            phase: 'context',
            stepIndex: 1,
            totalSteps: liveSearch ? 4 : 3,
            model: '',
            provider: '',
          },
        },
      });
      schedulePoll();
      try {
        const selectedAtStart = state.selectedId;
        const selectionAtStart = selectionEpoch;
        const editor = noteId && applyToNote ? state.drafts[noteId] : null;
        if (editor?.dirty || editor?.saving) {
          if (!await save(noteId)) return { error: state.drafts[noteId]?.error || { code: 'unsaved-draft', message: '当前稿件尚未保存，请保存后再发送。' } };
          if (stopped) return null;
          const saved = state.drafts[noteId]?.note;
          if (saved) {
            baseRevision = saved.revision;
            currentTitle = saved.title;
            currentBody = saved.body;
          }
        }
        const res = await request({
          action: 'prose.chat',
          requestId,
          mode: ['auto', 'discuss', 'write'].includes(mode) ? mode : 'write',
          ...(noteId ? { noteId } : {}),
          ...(platform ? { platform } : {}),
          ...(accountId ? { accountId } : {}),
          ...(currentTitle !== undefined ? { currentTitle: String(currentTitle) } : {}),
          ...(currentBody !== undefined ? { currentBody: String(currentBody) } : {}),
          instruction: trimmedInst,
          ...(materials ? { materials: String(materials) } : {}),
          ...(selection ? { selection: String(selection).slice(0, 12000) } : {}),
          ...(selectionRange ? { selectionRange } : {}),
          ...(baseRevision !== undefined ? { baseRevision } : {}),
          ...(applyToNote !== undefined ? { applyToNote: !!applyToNote } : {}),
          ...(Array.isArray(sourceMeta) && sourceMeta.length ? { sourceMeta: sourceMeta.slice(0, 10) } : {}),
          ...(targetLengthHint ? { targetLengthHint: String(targetLengthHint) } : {}),
          ...(voiceStyleHint ? { voiceStyleHint: String(voiceStyleHint) } : {}),
          ...(hookHint ? { hookHint: String(hookHint) } : {}),
          ...(liveSearch !== undefined ? { liveSearch: !!liveSearch } : {}),
          ...(Array.isArray(history) && history.length ? { history: history.slice(-20) } : {}),
        });
        if (!stopped && res?.note) {
          if (res.created) {
            const created = res.note;
            setEntry(created.id, withHistoryFlags(created.id, { note: created, dirty: false, saving: false, version: 1, error: null, savedWechatTheme: created.design?.wechatTheme }));
            updateSummary(created);
            if (state.selectedId === selectedAtStart && selectionEpoch === selectionAtStart) publish({ selectedId: created.id });
          } else {
            const updated = res.note;
            if (saving.has(updated.id)) await saving.get(updated.id);
            if (stopped) return null;
            const prev = state.drafts[updated.id];
            if (prev?.dirty && !res.conflict && updated.revision >= prev.note.revision) {
              // The host committed before local autosave. Keep the local edits and
              // use the committed revision so saving them snapshots the AI version.
              const local = { ...prev.note, revision: updated.revision, ...(updated.chatHistory ? { chatHistory: updated.chatHistory } : {}) };
              setEntry(updated.id, { ...prev, note: local, error: null });
              updateSummary(local);
              scheduleSave(updated.id);
              if (res.applied) return { ...res, conflict: true, applied: false, currentRevision: updated.revision };
            } else if ((prev?.note?.revision || 0) <= updated.revision) {
              acceptNote(updated);
            }
          }
        }
        return res;
      } catch (error) {
        if (error?.name === 'AbortError' || /abort|用户已取消|cancel/i.test(error?.code || error?.message || '')) {
          return { cancelled: true };
        }
        if (/Invalid discriminator value|Unrecognized key/i.test(error?.message || '')) {
          return { error: { code: 'host-reload-required', message: '请重启 DeepSeek Harness 以启用新版双栏对话写作后端。' } };
        }
        return { error: info(error) };
      } finally {
        if (activeProseRequests.get(key) === requestId) activeProseRequests.delete(key);
        if (!stopped) {
          const nextProse = { ...(state.proseTasks || {}) };
          delete nextProse[requestId];
          publish({
            pending: { ...state.pending, [key]: false },
            proseTasks: nextProse,
            serverProseTasks: (state.serverProseTasks || []).filter(item => item.id !== requestId),
          });
        }
      }
    },
    async cancelProseChat(noteId) {
      if (stopped) return false;
      const key = 'prose-chat:' + (noteId || 'new');
      const requestId = activeProseRequests.get(key);
      if (!requestId) return false;
      try {
        const res = await request({ action: 'prose.cancel', requestId });
        return !!res?.cancelled;
      } catch {
        return false;
      }
    },
    async cancelProseTask(requestId, noteId = null) {
      if (stopped) return false;
      const targetId = requestId && !String(requestId).startsWith('prose-chat:')
        ? requestId
        : activeProseRequests.get('prose-chat:' + (noteId || 'new'));
      if (!targetId) return false;
      try {
        const res = await request({ action: 'prose.cancel', requestId: targetId });
        if (!stopped && res?.cancelled) {
          const nextProse = { ...(state.proseTasks || {}) };
          delete nextProse[targetId];
          publish({
            proseTasks: nextProse,
            serverProseTasks: (state.serverProseTasks || []).filter(item => item.id !== targetId),
          });
        }
        return !!res?.cancelled;
      } catch {
        return false;
      }
    },
    async cancelNovelTask(id, generationId) {
      if (stopped || !id) return false;
      try {
        await request({ action: 'novel.cancel', id, ...(generationId ? { generationId } : {}) });
        if (!stopped) {
          publish({
            serverNovelTasks: (state.serverNovelTasks || []).filter(item => generationId ? item.generationId !== generationId : item.id !== id),
          });
        }
        return true;
      } catch {
        return false;
      }
    },
    async getProseStatus(noteId) {
      if (stopped) return null;
      const key = 'prose-chat:' + (noteId || 'new');
      const requestId = activeProseRequests.get(key);
      if (!requestId) return null;
      try {
        const res = await request({ action: 'prose.status', requestId });
        return res?.status || null;
      } catch {
        return null;
      }
    },
    async applyProseDraft(noteId, { title, body, digest, topics, pages, design, platform = 'xiaohongshu', accountId, idea = '', history = [] } = {}) {
      if (stopped) return null;
      if (noteId) {
        if (state.drafts[noteId]?.dirty || state.drafts[noteId]?.saving) {
          if (!await save(noteId)) return null;
        }
        const cur = state.drafts[noteId]?.note;
        if (!cur) return null;
        const version = state.drafts[noteId].version;
        const patch = {
          ...(title !== undefined && String(title).trim() ? { title: String(title).trim() } : {}),
          ...(body !== undefined ? { body: String(body) } : {}),
          ...(digest ? { digest: String(digest) } : {}),
          ...(Array.isArray(topics) && topics.length ? { topics } : {}),
          ...(Array.isArray(pages) ? { pages } : {}),
          ...(design ? { design } : {}),
          status: 'writing',
        };
        return operation('save:' + noteId, { action: 'update', id: noteId, revision: cur.revision, patch }, ({ note }) => {
          const latest = state.drafts[note.id];
          if (latest?.dirty && latest.version !== version) {
            const preserved = { ...latest.note, revision: note.revision, updatedAt: note.updatedAt };
            setEntry(note.id, { ...latest, note: preserved, saving: false, error: null });
            updateSummary(preserved);
            scheduleSave(note.id);
          } else {
            acceptNote(note);
          }
        }).then(r => r?.note || null);
      }
      return this.importNoteDraft({
        platform,
        title: String(title || '').trim(),
        idea: String(idea || body || '').slice(0, 5000),
        body: String(body || ''),
        ...(digest ? { digest: String(digest) } : {}),
        ...(Array.isArray(topics) && topics.length ? { topics } : {}),
        ...(accountId ? { accountId } : {}),
        ...(Array.isArray(history) && history.length ? { chatHistory: history.slice(-60) } : {}),
        status: 'writing',
      });
    },
    async extractProseMeta(noteId, { platform, accountId, title, body } = {}) {
      if (stopped) return null;
      const targetBody = String(body !== undefined ? body : (noteId ? state.drafts[noteId]?.note?.body || '' : '')).trim();
      if (targetBody.length < 20) return { error: { code: 'invalid-input', message: '正文至少需 20 个字才能提炼标题与摘要。' } };
      const key = 'prose-meta:' + (noteId || 'tmp');
      if (state.pending[key]) return null;
      publish({ pending: { ...state.pending, [key]: true } });
      try {
        return await request({
          action: 'prose.extractMeta',
          ...(noteId ? { noteId } : {}),
          ...(platform ? { platform } : {}),
          ...(accountId ? { accountId } : {}),
          ...(title !== undefined ? { title: String(title) } : {}),
          body: targetBody,
        });
      } catch (error) {
        if (/Invalid discriminator value|Unrecognized key/i.test(error?.message || '')) {
          return { error: { code: 'host-reload-required', message: '请重启 DeepSeek Harness 以启用一键提炼标题与摘要。' } };
        }
        return { error: info(error) };
      } finally {
        if (!stopped) publish({ pending: { ...state.pending, [key]: false } });
      }
    },
    async batchSetStatus(ids, status) {
      if (!Array.isArray(ids) || !ids.length || !['idea', 'writing', 'ready', 'uploaded', 'published'].includes(status) || stopped) return 0;
      let count = 0;
      for (const id of ids) {
        if (stopped) break;
        if (await this.setNoteStatus(id, status)) count++;
      }
      return count;
    },
    async batchDeleteNotes(ids) {
      if (!Array.isArray(ids) || !ids.length || stopped) return 0;
      let count = 0;
      for (const id of ids) {
        if (stopped) break;
        const item = state.notes.find(n => n.id === id);
        const rev = state.drafts[id]?.note?.revision ?? item?.revision;
        const res = await this.deleteNote(id, rev);
        if (res) count++;
      }
      return count;
    },
    async batchComposeNotes(ids) {
      if (!Array.isArray(ids) || !ids.length || stopped) return { started: 0, skipped: 0 };
      let started = 0, skipped = 0;
      for (const id of ids.slice(0, 20)) {
        if (stopped) break;
        if (state.drafts[id]?.dirty) await save(id);
        const full = state.drafts[id]?.note || await read(id);
        if (!full?.pages?.length) { skipped++; continue; }
        try {
          const { run } = await request({ action: 'run.start', stage: 'compose', noteId: id });
          if (run) { mergeRun(run); started++; } else skipped++;
        } catch {
          skipped++;
        }
      }
      if (started > 0) schedulePoll();
      return { started, skipped };
    },
    async exportNotesMarkdownBundle(ids) {
      const targetIds = Array.isArray(ids) && ids.length ? ids : state.notes.map(n => n.id);
      const loaded = [];
      for (const id of targetIds) {
        if (stopped) break;
        const full = state.drafts[id]?.note || await read(id);
        if (full) loaded.push(full);
      }
      const acctMap = new Map((state.accounts || []).map(a => [a.id, a.name]));
      return notesToMarkdownBundle(loaded, acctMap);
    },
    async importNoteDraft(draft, { select = true } = {}) {
      if (!draft || stopped) return null;
      const createForImport = async data => select ? create(data) : (await request({action:'create', ...data})).note;
      const created = await createForImport({ ...(draft.platform ? { platform: draft.platform } : {}), title: draft.title || '', idea: draft.idea || '', ...(draft.digest ? { digest: draft.digest } : {}), ...(draft.author ? { author: draft.author } : {}), ...(draft.accountId ? { accountId: draft.accountId } : {}) });
      if (!created) return null;
      const patch = {
        ...(draft.title ? { title: draft.title } : {}),
        ...(draft.digest !== undefined ? { digest: draft.digest } : {}),
        ...(draft.author !== undefined ? { author: draft.author } : {}),
        ...(draft.titles?.length ? { titles: draft.titles } : {}),
        ...(draft.idea ? { idea: draft.idea } : {}),
        ...(draft.body !== undefined ? { body: draft.body } : {}),
        ...(Array.isArray(draft.chatHistory) && draft.chatHistory.length ? { chatHistory: draft.chatHistory.slice(-60) } : {}),
        ...(Array.isArray(draft.topics) ? { topics: draft.topics } : {}),
        ...(draft.status ? { status: draft.status } : {}),
        ...(draft.design ? { design: draft.design } : {}),
        ...(draft.scheduledAt ? { scheduledAt: draft.scheduledAt } : {}),
        ...(draft.sourceUrl ? { sourceUrl: draft.sourceUrl } : {}),
        ...(Array.isArray(draft.metricsHistory) ? { metricsHistory: draft.metricsHistory } : {}),
        ...(draft.metrics && typeof draft.metrics === 'object' ? { metrics: draft.metrics } : {}),
        ...(Array.isArray(draft.pages) && draft.pages.length ? {
          pages: draft.pages.map(p => {
            if (!p || typeof p !== 'object') return p;
            const { layout, ...rest } = p;
            return { ...rest, ...(rest.template || layout ? { template: rest.template || layout } : {}) };
          }),
        } : {}),
      };
      try {
        const { note } = await request({ action: 'update', id: created.id, revision: created.revision, patch });
        acceptNote(note);
        if (select) publish({ selectedId: note.id });
        return note;
      } catch (error) {
        await request({ action: 'delete', id: created.id }).catch(() => {});
        publish({ error: info(error) });
        return null;
      }
    },
    async exportWorkspaceData(includeImages = false, scope) {
      const fullNotes = [];
      const { notes, accounts } = await request({ action: 'state' });
      for (const item of notes) {
        const local = state.drafts[item.id];
        const loaded = local?.dirty || local?.saving ? local.note : (await request({action:'read', id:item.id})).note;
        if (!loaded) throw new Error(item.title || item.id);
        fullNotes.push(loaded);
      }
      const data = buildWorkspaceBackup(fullNotes, accounts);
      data.shelves = ['', ...accounts.map(a => a.id)].map(ref => ({
        ref, items: shelfItems(readLocalVault(atelierKey(ref), [])),
      })).filter(shelf => shelf.items.length);
      if (includeImages) data.imageLinks = collectImages(fullNotes);
      data.novels = [];
      const { books } = await request({ action: 'novel.list' });
      for (const { id } of books) {
        const archive = await request({ action: 'novel.archive', id, offset: 0 });
        while (archive.rows.length < archive.book.chapters.length) {
          const part = await request({ action: 'novel.archive', id, offset: archive.rows.length, revision: archive.book.revision });
          if (!part.rows.length) throw new Error('Incomplete novel archive.');
          archive.rows.push(...part.rows);
        }
        if (includeImages && archive.art) data.imageLinks.push({novel:data.novels.length, slot:'artAssetId', id:archive.art});
        delete archive.art;
        data.novels.push(archive);
      }
      if (scope) await appendExtras(data, fullNotes, scope, request);
      return data;
    },
    validateBackup(data) { return validateExtras(data, request); },
    async searchLibrary(term) {
      const {ids}=await request({action:'notes.search',query:term,idsOnly:true});
      return new Set(ids);
    },
    async searchText(term) {
      const {notes} = await request({action:'notes.search',query:term});
      return notes;
    },
    async planSeries(brief) {
      return request({...brief,action:'series.plan',userAction:true},{timeoutMs:180000});
    },
    async coverIdeas(note, direction, english) {
      const body = note.body.trim();
      return request({ action:'cover.ideas', userAction:true, platform:note.platform || 'xiaohongshu',
        title:note.title || '', direction, english,
        body:body.length<=12000 ? body : body.slice(0,6000)+'\n…\n'+body.slice(Math.floor(body.length/2)-1400,Math.floor(body.length/2)+1400)+'\n…\n'+body.slice(-3000),
      }, {timeoutMs:180000});
    },
    async compareDraft(platform, instruction, route) {
      return request({ action: 'prose.sample', userAction: true, platform, instruction, model: route }, { timeoutMs: 430000 });
    },
    async recordMetrics(draft, metrics) {
      const entry = state.drafts[draft.id];
      if (entry?.dirty || entry?.saving) {
        if (!await save(draft.id)) throw new Error('Save the draft first.');
      }
      const cached = state.drafts[draft.id]?.note;
      const current = cached?.revision > draft.revision ? cached : draft;
      if (JSON.stringify(current.metrics) !== JSON.stringify(draft.metrics)) throw new Error('Metrics changed. Reopen the panel.');
      const { note } = await request({action:'update', id:draft.id, revision:current.revision, patch:{metrics}});
      acceptNote(note);
      return note;
    },
    async inspectNote(id) {
      const entry = state.drafts[id];
      return entry?.dirty || entry?.saving ? entry.note : (await request({ action: 'read', id })).note;
    },
    async importWorkspaceData(backup) {
      const result = { notes: 0, accounts: 0, books: 0, reused: 0, failures: [] };
      if (!backup || stopped) return result;
      if (backup.extras) await validateExtras(backup, request);
      const ids = new Map();
      const noteIds = new Map();
      const available = new Map(state.accounts.map(a=>[a.id,a]));
      for (const { ref, ...acct } of backup.accounts || []) {
        try {
          const matches = [...available.values()].filter(a => a.name === acct.name && (a.platform || 'xiaohongshu') === (acct.platform || 'xiaohongshu'));
          let account = matches.length === 1 ? matches[0] : null;
          if (account) { available.delete(account.id); result.reused++; }
          else {
            ({ account } = await request({ action: 'account.save', account: acct }));
            publish({ accounts: [account, ...state.accounts] });
            result.accounts++;
          }
          if (ref) ids.set(ref, account.id);
        } catch { result.failures.push(acct.name); }
      }
      for (const shelf of backup.shelves || []) {
        try {
          if (shelf.ref && !ids.has(shelf.ref)) throw new Error();
          const key = atelierKey(ids.get(shelf.ref));
          const items = shelfItems(readLocalVault(key, []));
          const merged = new Map([...items, ...shelf.items].map(x => [JSON.stringify(x),x]));
          localStorage.setItem(key, JSON.stringify([...merged.values()]));
        } catch { result.failures.push('Shelf · ' + (shelf.ref || 'default')); }
      }
      for (const [position, { accountRef, ...item }] of (backup.notes || []).entries()) {
        if (accountRef && !ids.has(accountRef)) { result.failures.push(item.title || accountRef); continue; }
        const created = await this.importNoteDraft({ ...item, accountId: ids.get(accountRef) }, { select: false }).catch(() => null);
        if (!created) { result.failures.push(item.title || '—'); continue; }
        noteIds.set(position, created.id);
        result.notes++;
        let next = created;
        for (const {page,slot,image} of item.images || []) {
          try {
            const response = await request({action:'asset.restore', userAction:true, noteId:next.id, revision:next.revision,
              pageId:page, slot, data:archiveBase64(image)}, {timeoutMs:60000});
            next = response.note;
            acceptNote(next);
          } catch { result.failures.push(item.title + ' · ' + page + ' · ' + slot); }
        }
      }
      for (const { book, rows, art } of backup.novels || []) {
        try {
          let transfer, restoredBook;
          for (let offset = 0; offset < Math.max(1, rows.length); offset += 8) {
            const response = await request({ action: 'novel.restore', offset, rows: rows.slice(offset,offset+8),
              ...(offset ? { transfer } : { book }) }, { timeoutMs: 180000 });
            transfer = response.transfer;
            restoredBook = response.book;
            if (!transfer && !response.book) throw new Error('Incomplete restore');
          }
          if (transfer) throw new Error('Incomplete restore');
          result.books++;
          if (restoredBook?.cover) {
            try {
              const {id,revision,cover} = restoredBook;
              await request({id, revision, cover, ...(art ? {action:'novel.cover.uploadArt',data:archiveBase64(art)} : {action:'novel.cover.render'})}, {timeoutMs:60000});
            } catch { result.failures.push(book.brief.title + ' · Cover'); }
          }
        } catch { result.failures.push(book.brief?.title || 'Novel'); }
      }
      if (backup.extras) await restoreExtras(backup.extras, ids, noteIds, result, request);
      return result;
    },
    async deleteRuns(ids = []) {
      const idSet = new Set(Array.isArray(ids) ? ids : []);
      const targets = state.runs.filter(r => idSet.has(r.id) && canCleanRun(state.runDetails[r.id] || r));
      if (!targets.length || stopped || state.pending['clear-runs']) return 0;
      publish({ pending: { ...state.pending, 'clear-runs': true }, error: null });
      let removed = 0;
      try {
        const deletedIds = new Set();
        for (const run of targets) {
          try { await request({ action: 'run.delete', id: run.id }); deletedIds.add(run.id); removed++; } catch {}
        }
        if (!stopped && deletedIds.size) {
          const nextDetails = { ...state.runDetails };
          for (const id of deletedIds) delete nextDetails[id];
          publish({ runs: state.runs.filter(r => !deletedIds.has(r.id)), runDetails: nextDetails });
        }
        return removed;
      } finally {
        if (!stopped) publish({ pending: { ...state.pending, 'clear-runs': false } });
      }
    },
    async clearFinishedRuns() {
      return this.deleteRuns(state.runs.map(r => r.id));
    },
    async createAndRun({ brief, accountId, pageCount, title, platform, digest, author, design, recipe = 'auto', creativeMode, visualMode, liveSearch, materials = '', instruction = '' }) { const note = await create({ idea: brief, ...(platform ? { platform } : {}), ...(title ? { title } : {}), ...(digest ? { digest } : {}), ...(author ? { author } : {}), ...(accountId ? { accountId } : {}), ...(design ? { design } : {}) }); if (!note) return null; return start({ stage: 'full', noteId: note.id, brief, pageCount, recipe, ...(creativeMode ? { creativeMode } : {}), ...(visualMode ? { visualMode } : {}), ...(liveSearch !== undefined ? { liveSearch } : {}), materials, ...(platform ? { platform } : {}), ...(instruction ? { instruction } : {}), ...(accountId ? { accountId } : {}) }); },
    resumeRun(run) {
      if (!run?.id) return Promise.resolve(null);
      return start({
        stage: run.stage || 'full',
        resumeFromRunId: run.id,
        ...(run.noteId ? { noteId: run.noteId } : {}),
        ...(run.accountId ? { accountId: run.accountId } : {}),
      });
    },
    readRun(id) { return operation('read:' + id, { action: 'run.read', id }, ({ run }) => mergeRun(run)); },
    async cancelRun(id) { const result = await operation('cancel:' + id, { action: 'run.cancel', id }, ({ run }) => { singlePagePrepared.delete(id); mergeRun(run); }); schedulePoll(); return result; },
    async deleteRun(id, { discardOutput = false } = {}) {
      const run = state.runDetails[id] || state.runs.find(item => item.id === id);
      const confirmation = discardOutput ? {
        userAction: true,
        ...(run?.hasUnadoptedOutput === true ? { discardOutput: true } : {}),
      } : {};
      return operation('delete-run:' + id, { action: 'run.delete', id, ...confirmation }, () => {
        const nextDetails = { ...state.runDetails };
        delete nextDetails[id];
        publish({ runs: state.runs.filter(r => r.id !== id), runDetails: nextDetails });
      });
    },
    async deleteNote(id, revision) {
      clearTimeout(timers.get(id)); timers.delete(id); history.delete(id);
      return operation('delete-note:' + id, { action: 'delete', id, ...(revision ? { revision } : {}) }, () => {
        const nextDrafts = { ...state.drafts }; delete nextDrafts[id];
        const nextVersions = { ...state.versions }; delete nextVersions[id];
        publish({
          notes: state.notes.filter(n => n.id !== id),
          drafts: nextDrafts,
          versions: nextVersions,
          ...(state.selectedId === id ? { selectedId: null } : {}),
        });
      });
    },
    async confirmImages(id) {
      const payload = { action: 'images.confirm', id, userAction: true };
      const prepared = singlePagePrepared.get(id);
      const result = await operation('confirm:' + id, prepared ? async () => {
        const { note } = await request({ action: 'read', id: prepared.noteId });
        const entry = state.drafts[prepared.noteId];
        if (note.revision !== prepared.revision || entry?.dirty || entry?.saving) {
          throw Object.assign(new Error('Cancel this confirmation and prepare the missing page again.'), { code: 'missing-page-draft-changed' });
        }
        return request(payload);
      } : payload, ({ run }) => { singlePagePrepared.delete(id); mergeRun(run); });
      schedulePoll();
      return result;
    },
    async adoptAndComposeImages(id) {
      const adopted = await this.adopt(id);
      const note = adopted?.note || state.drafts[(state.runDetails[id] || state.runs.find(r => r.id === id))?.noteId]?.note;
      if (!note || stopped) return { adopted, composed: null, note: note || null };
      const needsCompose = selectRenderPages(note, 'compose', { missingOnly: true }).length > 0
        || (isHybridDesign(note) && !hasFinishedPages(note));
      if (!needsCompose) return { adopted, composed: null, note };
      const composed = await this.composeNoteLocal(note.id);
      return { adopted, composed: composed?.run || null, note: composed?.note || state.drafts[note.id]?.note || note };
    },
    async confirmAndFinishImages(id, { timeoutMs = 600_000, intervalMs = 900 } = {}) {
      const confirmed = await this.confirmImages(id);
      if (!confirmed?.run || stopped) return null;
      let latest = state.runDetails[id] || confirmed.run;
      const deadline = Date.now() + timeoutMs;
      while (!stopped && ACTIVE_RUNS.has(latest?.status) && Date.now() < deadline) {
        await new Promise(resolve => setTimeout(resolve, intervalMs));
        if (stopped) break;
        const fetched = await this.readRun(id);
        if (fetched?.run) latest = fetched.run;
        else break;
      }
      if (!stopped && latest?.status === 'completed') {
        const entry = state.drafts[latest.noteId];
        if (!latest.adopted && !entry?.dirty && !entry?.saving) {
          const fin = await this.adoptAndComposeImages(latest.id);
          return { confirmed: latest, composed: fin?.composed || null, note: fin?.note || state.drafts[latest.noteId]?.note || null };
        }
      }
      return { confirmed: latest, composed: null, note: state.drafts[latest?.noteId]?.note || null };
    },
    async waitAndAdoptRun(id, { timeoutMs = 180_000, intervalMs = 700 } = {}) {
      if (!id || stopped) return null;
      let latest = state.runDetails[id] || state.runs.find(r => r.id === id) || null;
      const deadline = Date.now() + timeoutMs;
      while (!stopped && (!latest || ACTIVE_RUNS.has(latest.status)) && Date.now() < deadline) {
        await new Promise(resolve => setTimeout(resolve, intervalMs));
        if (stopped) break;
        const fetched = await this.readRun(id);
        if (fetched?.run) latest = fetched.run;
        else break;
      }
      if (!stopped && latest?.status === 'completed' && !latest.adopted) {
        const entry = latest.noteId ? state.drafts[latest.noteId] : null;
        if (!entry?.dirty && !entry?.saving) {
          await this.adopt(latest.id);
        }
      }
      return { run: latest, note: latest?.noteId ? (state.drafts[latest.noteId]?.note || null) : null };
    },
    async adopt(id) {
      const run = state.runDetails[id] || state.runs.find(r => r.id === id), entry = state.drafts[run?.noteId];
      if (writingBlocked(run) || (run?.writing && run.status !== 'completed')) { publish({ error: { code: 'writing-quality-blocked', message: 'writing-quality-blocked' } }); return null; }
      if (entry?.dirty || entry?.saving) { publish({ error: { code: 'dirty-candidate', message: 'dirty-candidate' } }); return null; }
      const result = await operation('adopt:' + id, { action: 'run.adopt', id, ...(entry ? { revision: entry.note.revision } : {}) }, value => { if (value.note) acceptNote(value.note); if (value.account) publish({ accounts: [value.account, ...state.accounts.filter(a => a.id !== value.account.id)] }); });
      const adopted = result?.note || result?.account;
      if (run && adopted) mergeRun({ ...(state.runDetails[id] || run), adopted: { revision: adopted.revision, ...(result.note ? { noteId: adopted.id } : { accountId: adopted.id }) } });
      return result;
    },
    async adoptAndPrepareImages(id, { mode = 'auto' } = {}) {
      const adopted = await this.adopt(id);
      const note = adopted?.note;
      if (!note || stopped) return null;
      const targetMode = mode === 'auto'
        ? (imageConfigStatus(state.settings).ready ? 'ai' : 'local')
        : mode;

      if (targetMode === 'local') {
        if (!isEditorialDesign(note)) {
          const nextDesign = applyVisualStyle(note, resolveVisualStyle(note).id, EDITORIAL_TEMPLATE);
          this.change(note.id, { design: nextDesign });
          const saved = await save(note.id);
          if (!saved) return { adopted: note, run: null, mode: 'local' };
        }
        const compRun = await start({ stage: 'compose', noteId: note.id });
        if (!compRun) return { adopted: state.drafts[note.id]?.note || note, run: null, mode: 'local' };
        let latest = state.runDetails[compRun.id] || compRun;
        const deadline = Date.now() + 20_000;
        while (!stopped && ACTIVE_RUNS.has(latest?.status) && Date.now() < deadline) {
          await new Promise(resolve => setTimeout(resolve, 300));
          if (stopped) break;
          const fetched = await this.readRun(compRun.id);
          if (fetched?.run) latest = fetched.run;
          else break;
        }
        if (!stopped && latest?.status === 'completed' && !latest.adopted) {
          await this.adopt(latest.id);
        }
        return { adopted: state.drafts[note.id]?.note || note, run: latest, mode: 'local' };
      }

      // Paid AI image mode (first-class when user has a cheap configured Image API).
      // Preserves the strict images.confirm gate by landing directly on awaiting-confirm.
      const pages = Array.isArray(note.pages) ? note.pages : [];
      const canNative = pages.length > 0 && pages.every(p => Array.from(p.heading || '').length <= 28 && Array.from(p.copy || '').length <= 180);
      const desiredTemplate = targetMode === 'ai-classic'
        ? 'classic'
        : targetMode === 'ai-native'
          ? (canNative ? NATIVE_TEMPLATE : 'classic')
          : (note.design?.template === 'classic' ? 'classic' : canNative ? NATIVE_TEMPLATE : 'classic');
      if (note.design?.template !== desiredTemplate) {
        const nextDesign = desiredTemplate === 'classic'
          ? { ...(note.design || {}), template: 'classic', style: note.design?.style || '高质感编辑插画与本地中文排版', palette: note.design?.palette?.length ? note.design.palette : ['#101112', '#F4EEDF', '#FFA348'] }
          : applyVisualStyle(note, resolveVisualStyle(note).id, NATIVE_TEMPLATE);
        this.change(note.id, { design: nextDesign });
        const saved = await save(note.id);
        if (!saved) return { adopted: note, run: null, mode: 'ai' };
      }
      const imgRun = await start({ stage: 'images', noteId: note.id });
      return { adopted: state.drafts[note.id]?.note || note, run: imgRun, mode: 'ai' };
    },
    async composeNoteLocal(id) {
      if (!id || stopped) return null;
      if (state.drafts[id]?.dirty) {
        const saved = await save(id);
        if (!saved || stopped) return null;
      }
      const compRun = await start({ stage: 'compose', noteId: id });
      if (!compRun) return null;
      let latest = state.runDetails[compRun.id] || compRun;
      const deadline = Date.now() + 20_000;
      while (!stopped && ACTIVE_RUNS.has(latest?.status) && Date.now() < deadline) {
        await new Promise(resolve => setTimeout(resolve, 300));
        if (stopped) break;
        const fetched = await this.readRun(compRun.id);
        if (fetched?.run) latest = fetched.run;
        else break;
      }
      if (!stopped && latest?.status === 'completed' && !latest.adopted) {
        await this.adopt(latest.id);
      }
      return { note: state.drafts[id]?.note || null, run: latest };
    },
    async saveAccount(account) {
      if (stopped || state.pending.account) return null;
      publish({ pending: { ...state.pending, account: true }, error: null });
      const hasSecretOp = !!(account && (Object.hasOwn(account, 'wechatAppSecret') || Object.hasOwn(account, 'clearWechatSecret')));
      try {
        const value = await request({ action: 'account.save', account, ...(hasSecretOp ? { userAction: true } : {}) });
        if (stopped) return null;
        const saved = mergeAccountPlatform(value.account);
        if (saved?.id && saved.platform) writeAcctPlatform(saved.id, saved.platform);
        publish({ accounts: [saved, ...state.accounts.filter(a => a.id !== saved.id)] });
        return { account: saved };
      } catch (error) {
        if (!stopped && /Unrecognized key/i.test(error?.message || '')) {
          const compat = structuredClone(account || {});
          const intendedPlatform = compat.platform;
          delete compat.platform;
          delete compat.wechatAppId;
          delete compat.wechatHeaderNote;
          delete compat.wechatFooterNote;
          delete compat.wechatAppSecret;
          delete compat.clearWechatSecret;
          delete compat.voiceDna;
          if (/signature/i.test(error.message)) delete compat.signature;
          try {
            const value = await request({ action: 'account.save', account: compat });
            if (stopped) return null;
            const saved = { ...value.account, ...(intendedPlatform ? { platform: intendedPlatform } : {}) };
            if (saved?.id && intendedPlatform) writeAcctPlatform(saved.id, intendedPlatform);
            publish({ accounts: [saved, ...state.accounts.filter(a => a.id !== saved.id)] });
            return { account: saved, hostReloadRequired: true };
          } catch {}
        }
        if (!stopped) publish({ error: info(error) });
        return null;
      } finally {
        if (!stopped) publish({ pending: { ...state.pending, account: false } });
      }
    },
    async deleteAccount(id, revision) {
      return operation('delete-account:' + id, { action: 'account.delete', id, ...(revision ? { revision } : {}) }, () => {
        const nextDrafts = { ...state.drafts };
        for (const [nid, entry] of Object.entries(nextDrafts)) {
          if (entry?.note?.accountId === id) {
            const cleaned = { ...entry.note }; delete cleaned.accountId;
            nextDrafts[nid] = { ...entry, note: cleaned };
          }
        }
        publish({
          accounts: state.accounts.filter(a => a.id !== id),
          notes: state.notes.map(n => n.accountId === id ? { ...n, accountId: undefined } : n),
          drafts: nextDrafts,
        });
      });
    },
    invalidateConnectionChecks,
    loadConnectionsCatalog,
    async checkConnection(target) {
      if (!['text', 'review', 'image', 'wechat'].includes(target) || stopped || state.pending.settings) return null;
      const sequence = ++checkSequence[target], revision = state.settings?.revision || 1, key = 'check:' + target;
      publish({ pending: { ...state.pending, [key]: true }, connectionChecks: { ...state.connectionChecks, [target]: null } });
      try {
        const { check } = await request({ action: 'connections.check', target });
        if (stopped || sequence !== checkSequence[target] || revision !== (state.settings?.revision || 1) || check.settingsRevision !== revision) return null;
        publish({ connectionChecks: { ...state.connectionChecks, [target]: check } }); return check;
      } catch {
        if (sequence === checkSequence[target] && revision === (state.settings?.revision || 1)) publish({ connectionChecks: { ...state.connectionChecks, [target]: { target, kind: ['text', 'review'].includes(target) ? 'registry' : target === 'wechat' ? 'wechat-token' : 'models-directory', status: 'error', code: 'check-unavailable', message: 'check-unavailable', settingsRevision: revision } } });
        return null;
      } finally { if (sequence === checkSequence[target]) publish({ pending: { ...state.pending, [key]: false } }); }
    },
    async saveSettings(settings) {
      if (stopped || state.pending.settings) return null;
      const { text, review, image, wechat } = settings;
      const publicDraft = settingsDraft(state.settings);
      const issues = validateConnectionSettings(
        {
          ...(text ? { text: { ...publicDraft.text, ...text } } : {}),
          ...(review ? { review: { ...publicDraft.review, ...review } } : {}),
          ...(image ? { image: { ...publicDraft.image, ...image } } : {}),
          ...(wechat ? { wechat: { ...wechatSettingsDraft(state.settings), ...wechat } } : {}),
        },
        {
          hasNewKey: !!image?.apiKey?.trim(),
          clearKey: !!image?.clearKey,
          hasNewWechatSecret: !!wechat?.appSecret?.trim(),
          clearWechatSecret: !!wechat?.clearSecret,
        },
      );
      if (image?.apiKey !== undefined && validateNewSettingsPassword(image.apiKey)) issues.apiKey = 'invalidApiKey';
      if (wechat?.appSecret !== undefined && validateNewWechatSecret(wechat.appSecret)) issues.wechatSecret = 'invalidApiKey';
      if (Object.keys(issues).length) { publish({ settingsError: { code: 'settings-validation', message: 'settings-validation' } }); return null; }
      invalidateConnectionChecks();
      publish({ pending: { ...state.pending, settings: true }, settingsError: null });
      try {
        const value = await request({ action: 'settings.save', ...settings, settingsRevision: settings.settingsRevision ?? state.settings?.revision ?? 1, userAction: true });
        if (stopped) return null;
        if ((value.settings?.revision || 1) < (state.settings?.revision || 1)) { publish({ settingsError: { code: 'settings-conflict', message: 'settings-conflict' } }); return null; }
        acceptSettings(value.settings); return value;
      } catch (error) {
        if (!stopped && settings.review !== undefined && /Unrecognized key/i.test(error?.message || '')) {
          publish({ settingsError: { code: 'host-reload-required', message: 'host-reload-required' } });
          return null;
        }
        // Forward-compatible fallback when DSH Host is still serving an older backend without `wechat` in settings.save.
        if (!stopped && settings.wechat !== undefined && /Unrecognized key/i.test(error?.message || '')) {
          const { wechat: droppedWechat, ...compatSettings } = settings;
          const hadWechatInput = !!(droppedWechat?.appId?.trim() || droppedWechat?.appSecret?.trim() || droppedWechat?.clearSecret);
          try {
            const value = await request({ action: 'settings.save', ...compatSettings, settingsRevision: settings.settingsRevision ?? state.settings?.revision ?? 1, userAction: true });
            if (stopped) return null;
            if ((value.settings?.revision || 1) < (state.settings?.revision || 1)) { publish({ settingsError: { code: 'settings-conflict', message: 'settings-conflict' } }); return null; }
            acceptSettings(value.settings);
            if (hadWechatInput) publish({ settingsError: { code: 'host-reload-required', message: 'host-reload-required' } });
            return { ...value, hostReloadRequired: true };
          } catch {}
        }
        // Never persist thrown provider text: it may contain the submitted password.
        const conflict = /conflict/.test(error?.code || '');
        publish({ settingsError: { code: conflict ? 'settings-conflict' : 'settings-save-failed', message: conflict ? 'settings-conflict' : 'settings-save-failed' } });
        return null;
      } finally { publish({ pending: { ...state.pending, settings: false } }); }
    },
    async loadAgentProviders() {
      if (stopped) return null;
      try {
        const value = await request({ action: 'providers.list' });
        if (stopped) return null;
        if (state.settings && Array.isArray(value?.providers)) {
          publish({ settings: { ...state.settings, agentProviders: value.providers } });
        }
        return value?.providers || [];
      } catch (error) {
        if (/Invalid discriminator value|Unrecognized key/i.test(error?.message || '')) {
          return { error: { code: 'host-reload-required', message: '请先彻底退出并重新打开 DeepSeek Harness 客户端，即可启用「智能体提供方」与订阅账号登录。' } };
        }
        return { error: info(error) };
      }
    },
    async checkAgentProviders(id) {
      if (stopped) return null;
      const key = 'providers:check';
      publish({ pending: { ...state.pending, [key]: true } });
      try {
        const value = await request({ action: 'providers.check', ...(id ? { id: String(id).trim() } : {}) });
        if (stopped) return null;
        publish({
          agentProviderStatuses: { ...state.agentProviderStatuses, ...(value?.statuses || {}) },
          agentProvidersCheckedAt: value?.checkedAt || new Date().toISOString(),
        });
        return value;
      } catch (error) {
        if (/Invalid discriminator value|Unrecognized key/i.test(error?.message || '')) {
          return { error: { code: 'host-reload-required', message: '当前客户端后台仍缓存着旧版插件后端。请点击左上角「应用 → 退出」彻底退出并重新打开，即可检测本地 CLI 与订阅状态。' } };
        }
        return { error: info(error) };
      } finally {
        if (!stopped) publish({ pending: { ...state.pending, [key]: false } });
      }
    },
    async pingModel(provider = '', modelId = '') {
      if (stopped) return null;
      const reqProv = String(provider || '').trim();
      const reqModel = String(modelId || '').trim();
      const key = modelLatencyKey(reqProv, reqModel);
      publish({
        modelLatencies: {
          ...state.modelLatencies,
          [key]: { ...(state.modelLatencies[key] || {}), status: 'testing', provider: reqProv, model: reqModel },
        },
      });
      try {
        const value = await request({
          action: 'model.ping',
          ...(reqProv ? { provider: reqProv } : {}),
          ...(reqModel ? { model: reqModel } : {}),
          userAction: true,
        }, { timeoutMs: 36000 });
        if (stopped) return null;
        const ping = value?.ping || { status: 'offline', latencyMs: null, error: '未收到测速响应', checkedAt: new Date().toISOString(), provider: reqProv, model: reqModel };
        const nextMap = { ...state.modelLatencies, [key]: ping };
        if (ping.provider && ping.model) {
          nextMap[modelLatencyKey(ping.provider, ping.model)] = ping;
        }
        writeCachedLatencies(nextMap);
        publish({ modelLatencies: nextMap });
        return ping;
      } catch (error) {
        if (stopped) return null;
        const staleHost = /Invalid discriminator value|Unrecognized key/i.test(String(error?.message || ''));
        const ping = staleHost
          ? {
              status: 'reload',
              needsReload: true,
              latencyMs: null,
              error: '当前后台仍缓存着旧版插件代码，请彻底退出并重新打开 DeepSeek Harness 后再测速。',
              checkedAt: new Date().toISOString(),
              provider: reqProv,
              model: reqModel,
            }
          : { status: 'offline', latencyMs: null, error: info(error).message, checkedAt: new Date().toISOString(), provider: reqProv, model: reqModel };
        const nextMap = { ...state.modelLatencies, [key]: ping };
        if (!staleHost) writeCachedLatencies(nextMap);
        publish({ modelLatencies: nextMap });
        return ping;
      }
    },
    toggleFavoriteModel(provider, modelId, name = '') {
      const p = String(provider || '').trim();
      const m = String(modelId || '').trim();
      const n = String(name || modelId || '').trim();
      if (!p || !m) return state.favoriteModels || [];
      const cur = Array.isArray(state.favoriteModels) ? state.favoriteModels : [];
      const exists = cur.some(item => item?.provider === p && item?.model === m);
      const next = exists
        ? cur.filter(item => !(item?.provider === p && item?.model === m))
        : [{ provider: p, model: m, name: n }, ...cur].slice(0, 12);
      writeFavModels(next);
      publish({ favoriteModels: next });
      return next;
    },
    async pingProviderModels(providerId, modelIds = [], { concurrency = 3 } = {}) {
      const prov = String(providerId || '').trim();
      const ids = [...new Set((modelIds || []).map(x => String(x || '').trim()).filter(Boolean))].slice(0, 24);
      if (stopped || !prov || !ids.length) return { tested: 0, online: 0, offline: 0, reload: false };
      const pendingKey = 'pingGroup:' + prov;
      if (state.pending[pendingKey]) return null;
      publish({ pending: { ...state.pending, [pendingKey]: true } });
      const counters = { tested: 0, online: 0, offline: 0, reload: false };
      let cursor = 0;
      let abortedReload = false;
      const runWorker = async () => {
        while (!stopped && !abortedReload) {
          const idx = cursor++;
          if (idx >= ids.length) return;
          const res = await this.pingModel(prov, ids[idx]);
          if (!res) continue;
          counters.tested++;
          if (res.status === 'reload') {
            abortedReload = true;
            counters.reload = true;
            return;
          }
          if (res.status === 'online') counters.online++;
          else counters.offline++;
        }
      };
      try {
        const limit = Math.max(1, Math.min(4, Number(concurrency) || 3));
        await Promise.all(Array.from({ length: Math.min(limit, ids.length) }, () => runWorker()));
        return counters;
      } finally {
        if (!stopped) publish({ pending: { ...state.pending, [pendingKey]: false } });
      }
    },
    async saveAgentProvider(provider) {
      if (!provider || stopped) return null;
      const key = 'providers:save';
      if (state.pending[key]) return null;
      publish({ pending: { ...state.pending, [key]: true } });
      try {
        const value = await request({ action: 'providers.save', provider, userAction: true });
        if (stopped) return null;
        if (value?.settings) acceptSettings(value.settings);
        if (value?.status?.id) {
          publish({
            agentProviderStatuses: { ...state.agentProviderStatuses, [value.status.id]: value.status },
            agentProvidersCheckedAt: value.status.checkedAt || new Date().toISOString(),
          });
        }
        void loadConnectionsCatalog();
        return value;
      } catch (error) {
        if (/Invalid discriminator value|Unrecognized key/i.test(error?.message || '')) {
          return { error: { code: 'host-reload-required', message: '请先彻底退出并重新打开 DeepSeek Harness 后再保存智能体提供方。' } };
        }
        return { error: info(error) };
      } finally {
        if (!stopped) publish({ pending: { ...state.pending, [key]: false } });
      }
    },
    async deleteAgentProvider(id) {
      if (!id || stopped) return null;
      const key = 'providers:delete';
      if (state.pending[key]) return null;
      publish({ pending: { ...state.pending, [key]: true } });
      try {
        const value = await request({ action: 'providers.delete', id: String(id).trim(), userAction: true });
        if (stopped) return null;
        if (value?.settings) acceptSettings(value.settings);
        const nextStatuses = { ...state.agentProviderStatuses };
        delete nextStatuses[id];
        publish({ agentProviderStatuses: nextStatuses });
        void loadConnectionsCatalog();
        return value;
      } catch (error) {
        return { error: info(error) };
      } finally {
        if (!stopped) publish({ pending: { ...state.pending, [key]: false } });
      }
    },
    async loginAgentProvider(id, { relogin = false } = {}) {
      if (!id || stopped) return null;
      const key = 'providers:login:' + id;
      if (state.pending[key]) return null;
      publish({ pending: { ...state.pending, [key]: true } });
      try {
        const payload = { action: 'providers.login', id: String(id).trim(), ...(relogin ? { relogin: true } : {}), userAction: true };
        let value;
        try {
          value = await request(payload);
        } catch (err) {
          if (relogin && /Unrecognized key/i.test(err?.message || '')) {
            value = await request({ action: 'providers.login', id: String(id).trim(), userAction: true });
          } else {
            throw err;
          }
        }
        if (stopped) return null;
        return value;
      } catch (error) {
        if (/Invalid discriminator value|Unrecognized key/i.test(error?.message || '')) {
          return { error: { code: 'host-reload-required', message: '请先彻底退出并重新打开 DeepSeek Harness 后再发起订阅登录。' } };
        }
        return { error: info(error) };
      } finally {
        if (!stopped) publish({ pending: { ...state.pending, [key]: false } });
      }
    },
    async submitAgentProviderLoginCode(id, code) {
      if (!id || !String(code || '').trim() || stopped) return null;
      const key = 'providers:loginSubmit:' + id;
      if (state.pending[key]) return null;
      publish({ pending: { ...state.pending, [key]: true } });
      try {
        const value = await request({
          action: 'providers.loginSubmit',
          id: String(id).trim(),
          code: String(code || '').trim(),
          userAction: true,
        });
        if (stopped) return null;
        return value;
      } catch (error) {
        if (/Invalid discriminator value|Unrecognized key/i.test(error?.message || '')) {
          return { error: { code: 'host-reload-required', message: '请先彻底退出并重新打开 DeepSeek Harness 后再提交登录码。' } };
        }
        return { error: info(error) };
      } finally {
        if (!stopped) publish({ pending: { ...state.pending, [key]: false } });
      }
    },
    async fetchReference(url) {
      if (!url || !String(url).trim() || stopped) return { error: { code: 'invalid-input', message: '请粘贴有效的文章链接' } };
      const key = 'reference:fetch';
      if (state.pending[key]) return null;
      publish({ pending: { ...state.pending, [key]: true } });
      try {
        const value = await request({ action: 'reference.fetch', url: String(url).trim() });
        if (stopped) return null;
        return { reference: value.reference };
      } catch (error) {
        if (/Invalid discriminator value|Unrecognized key/i.test(error?.message || '')) {
          return { error: { code: 'host-reload-required', message: '当前客户端后台仍运行着旧版插件后端（尚未加载 v3.7.0）。请点击左上角「应用 → 退出」彻底退出 DeepSeek Harness（注意右下角托盘图标），重新打开即可使用链接解析；现在也可以直接点击下方「手动粘贴原文」立即创作。' } };
        }
        return { error: info(error) };
      } finally {
        if (!stopped) publish({ pending: { ...state.pending, [key]: false } });
      }
    },
    async fetchHotspots(options = {}) {
      if (stopped) return null;
      const key = 'hotspots:fetch';
      if (state.pending[key]) return null;
      publish({ pending: { ...state.pending, [key]: true } });
      try {
        const payload = {
          action: 'hotspots.fetch',
          ...(Array.isArray(options.sources) && options.sources.length ? { sources: options.sources } : {}),
          ...(options.customFeedUrl ? { customFeedUrl: String(options.customFeedUrl).trim() } : {}),
          ...(options.force ? { force: true } : {}),
          ...(options.limitPerSource ? { limitPerSource: options.limitPerSource } : {}),
        };
        const value = await request(payload);
        if (stopped) return null;
        publish({ hotspots: value.hotspots });
        return { hotspots: value.hotspots };
      } catch (error) {
        if (/Invalid discriminator value|Unrecognized key/i.test(error?.message || '')) {
          return { error: { code: 'host-reload-required', message: '当前 DeepSeek Harness 后台进程仍缓存着旧版插件后端。请点击左上角「应用 → 退出」（确认退出系统托盘）再重新打开，即可一键抓取微博、知乎、抖音、小红书热议与 X 全网热点。' } };
        }
        return { error: info(error) };
      } finally {
        if (!stopped) publish({ pending: { ...state.pending, [key]: false } });
      }
    },
    async fetchHotspotContext(topics = []) {
      const list = (Array.isArray(topics) ? topics : [])
        .map(t => ({ title: String(t?.title || '').trim().slice(0, 200), ...(t?.url ? { url: String(t.url).trim().slice(0, 2048) } : {}) }))
        .filter(t => t.title)
        .slice(0, 3);
      if (!list.length || stopped) return { snippets: [] };
      const key = 'hotspots:context';
      publish({ pending: { ...state.pending, [key]: true } });
      try {
        const value = await request({ action: 'hotspots.context', topics: list });
        if (stopped) return { snippets: [] };
        return { snippets: Array.isArray(value?.snippets) ? value.snippets : [] };
      } catch {
        return { snippets: [] };
      } finally {
        if (!stopped) publish({ pending: { ...state.pending, [key]: false } });
      }
    },
    async pushWeChatDraft(noteId, options = {}) {
      if (!noteId || stopped) return { error: { code: 'invalid-input', message: '请先选择一篇公众号文章' } };
      const key = 'push-draft:' + noteId;
      if (state.pending[key]) return null;
      if (state.drafts[noteId]?.dirty && !await save(noteId)) return { error: { code: 'save-failed', message: '请先保存当前文章修改后再推送' } };
      publish({ pending: { ...state.pending, [key]: true } });
      try {
        const payload = {
          action: 'wechat.pushDraft',
          noteId,
          userAction: true,
          ...(Array.isArray(options.extraNoteIds) && options.extraNoteIds.length ? { extraNoteIds: options.extraNoteIds.slice(0, 3) } : {}),
          ...(options.updateExisting !== undefined ? { updateExisting: !!options.updateExisting } : {}),
          ...(options.contentSourceUrl !== undefined ? { contentSourceUrl: String(options.contentSourceUrl || '').trim() } : {}),
          ...(options.needOpenComment !== undefined ? { needOpenComment: !!options.needOpenComment } : {}),
          ...(options.onlyFansCanComment !== undefined ? { onlyFansCanComment: !!options.onlyFansCanComment } : {}),
        };
        const value = await request(payload);
        if (stopped) return null;
        if (value.note) acceptNote(value.note);
        if (Array.isArray(value.extraNotes)) for (const extra of value.extraNotes) acceptNote(extra);
        return { note: value.note, draft: value.draft };
      } catch (error) {
        if (/Invalid discriminator value|Unrecognized key/i.test(error?.message || '')) {
          return { error: { code: 'host-reload-required', message: '当前客户端后台仍运行着旧版插件后端（尚未加载 v3.7.0）。请点击左上角「应用 → 退出」彻底退出 DeepSeek Harness（注意右下角托盘图标），重新打开后即可推送至公众号草稿箱。' } };
        }
        return { error: info(error) };
      } finally {
        if (!stopped) publish({ pending: { ...state.pending, [key]: false } });
      }
    }, 
    loadVersions(noteId) { return operation('versions:' + noteId, { action: 'versions.list', noteId }, ({ versions }) => publish({ versions: { ...state.versions, [noteId]: versions } })); },
    async restoreVersion(id, noteId) {
      const loaded = state.drafts[noteId]?.note || await read(noteId);
      if (!loaded) return null;
      if (state.drafts[noteId]?.dirty && !await save(noteId)) return null;
      const rev = state.drafts[noteId]?.note?.revision ?? loaded.revision;
      return operation('restore:' + id, { action: 'versions.restore', id, revision: rev }, ({ note }) => acceptNote(note));
    },
    reload(id) { clearTimeout(timers.get(id)); timers.delete(id); return read(id, true); },
    clearError() { publish({ error: null }); },
    clearDraftError(id) { if (state.drafts[id]?.error) setEntry(id, { ...state.drafts[id], error: null }); },
    dismissThemeNotice(id) { if (state.drafts[id]?.unavailableTheme) setEntry(id, { ...state.drafts[id], unavailableTheme: undefined }); },
    clearSettingsError() { publish({ settingsError: null }); },
    hasUnsaved: () => Object.values(state.drafts).some(e => e.dirty || e.saving),
    flush() { Object.keys(state.drafts).forEach(id => void save(id)); },
    dispose() { stopped = true; clearTimeout(pollTimer); timers.forEach(clearTimeout); timers.clear(); controllers.forEach(c => c.abort(new Error('Studio disposed'))); controllers.clear(); listeners.clear(); },
  };
}
export function noteProgressMetrics(note) {
  const pages = Array.isArray(note?.pages) ? note.pages : [];
  const titleChars = Array.from(note?.title || '').length;
  const bodyChars = Array.from(note?.body || '').length;
  const finishedImages = pages.filter(page => isFinishedPage(note, page)).length;
  const rawImages = pages.filter(page => !!page.rawAssetId).length;
  const complete = pages.length > 0 && hasFinishedPages(note);
  const stages = {
    text: titleChars > 0 && bodyChars > 0,
    design: pages.length > 0 && pages.some(page => (page.heading || '').trim() || (page.copy || '').trim()),
    images: complete,
    review: noteReviewState(note) === 'current',
  };
  const completedStages = Object.values(stages).filter(Boolean).length;
  return { titleChars, bodyChars, pageCount: pages.length, finishedImages, rawImages, complete, stages, completedStages };
}
export function resolveResumeStep(run) {
  if (!run || !['full', 'draft', 'revise'].includes(run.stage)) return null;
  if (!['failed', 'interrupted', 'cancelled'].includes(run.status)) return null;
  const w = run.writing;
  if (!w) return null;
  const hasCandidate = !!(run.result && typeof run.result === 'object' && Array.isArray(run.result.pages) && run.result.pages.length > 0 && typeof run.result.body === 'string' && run.result.body.trim());
  const failedStep = Array.isArray(w.steps) ? w.steps.findLast(s => s.status === 'failed')?.key : null;
  const hasReport = !!w.report;
  const hasEditorial = !!(w.report?.editorial?.checks?.length);
  const hasBlocking = !!(w.report?.local?.issues?.some(i => i.severity === 'block'));
  if (hasCandidate && w.revision?.applied && failedStep === 'recheck') return 'recheck';
  if (hasCandidate && hasReport && (hasBlocking || hasEditorial || failedStep === 'repair')) return 'repair';
  if (hasCandidate) return 'review';
  if (w.plan && w.bodyDraft && typeof w.bodyDraft === 'object') return 'package';
  if (w.plan && typeof w.plan === 'object') return 'draft';
  return null;
}
export function libraryStats(notes = []) {
  const stats = { total: notes.length, idea: 0, writing: 0, ready: 0, published: 0 };
  for (const note of notes) if (Object.hasOwn(stats, note.status)) stats[note.status]++;
  return stats;
}
export function taskQueueView(items, { query = '', order = 'priority', filter = 'all', fields, details = {} } = {}) {
  const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const matches = terms.length ? items.filter(run => {
    const text = [run.id, run.stage, ...(fields?.(run) || [run.title])].filter(Boolean).join(' ').toLowerCase();
    return terms.every(term => text.includes(term));
  }) : items;
  const attention = run => ['failed', 'interrupted', 'unknown'].includes(run.status);
  const pending = run => !ACTIVE_RUNS.has(run.status) && run.status !== 'awaiting-confirm'
    && protectRunOutput(details[run.id] || run);
  const stats = taskStats(matches);
  const counts = {
    all: stats.total, active: stats.active, confirm: stats.awaitingConfirm,
    unadopted: matches.filter(pending).length, attention: stats.attention,
    completed: stats.completed, cancelled: matches.filter(run => run.status === 'cancelled').length,
  };
  const rows = matches.filter(run => {
    if (filter === 'active') return ACTIVE_RUNS.has(run.status);
    if (filter === 'confirm') return run.status === 'awaiting-confirm';
    if (filter === 'unadopted') return pending(run);
    if (filter === 'attention') return attention(run);
    return filter === 'all' || run.status === filter;
  });
  const rank = run => ACTIVE_RUNS.has(run.status) ? 0 : run.status === 'awaiting-confirm' ? 1 : 2;
  const time = run => Date.parse(run.createdAt) || 0;
  rows.sort((a,b) => (order === 'priority' && rank(a) - rank(b)) ||
    (order === 'oldest' ? time(a) - time(b) : time(b) - time(a)));
  const cleanable = rows.filter(run => !run._liveProse && !run._liveNovel && canCleanRun(details[run.id] || run));
  return { rows, counts, cleanable, failed: cleanable.filter(attention), pending };
}

export function taskStats(runs = []) {
  const stats = { total: runs.length, active: 0, awaitingConfirm: 0, completed: 0, attention: 0 };
  for (const run of runs) {
    if (ACTIVE_RUNS.has(run.status)) stats.active++;
    else if (run.status === 'awaiting-confirm') stats.awaitingConfirm++;
    else if (run.status === 'completed') stats.completed++;
    else if (['failed', 'interrupted', 'unknown'].includes(run.status)) stats.attention++;
  }
  return stats;
}
export function formatCopyText(note) {
  if (!note) return '';
  const parts = [];
  if (note.title?.trim()) parts.push(note.title.trim());
  if (note.body?.trim()) {
    const cleanBody = note.platform === 'wechat' ? stripWeChatMarkup(note.body) : note.body.trim();
    if (cleanBody) parts.push(cleanBody);
  }
  if (note.topics?.length) parts.push(note.topics.map(tag => '#' + String(tag).replace(/^#+/u, '')).join(' '));
  return parts.join('\n\n');
}
export function coverIdeaDraft(note, choice, ideas) {
  const {platform,accountId,body,topics,idea,author,digest,design} = note;
  const pages = (note.pages || []).map(({id, heading, copy, template, imagePrompt}) =>
    ({id, heading, copy, template, ...(imagePrompt ? {imagePrompt} : {})}));
  if (!pages.length) pages.push(createBlankPage());
  pages[0] = {id:pages[0].id,template:'cover',heading:choice.heading.trim(),copy:choice.copy.trim(),imagePrompt:choice.visual.trim()};
  const title = choice.title.trim();
  const titles = [...new Set([note.title,...ideas.map(x=>x.title.trim())].filter(x=>x && x!==title))];
  return {platform,accountId,body,topics,idea,author,digest,design,status:'writing',title,titles,pages};
}

export function createBlankPage(pages = []) {
  const existing = new Set(pages.map(page => page.id));
  let index = pages.length + 1;
  while (existing.has('page-' + index)) index++;
  return { id: 'page-' + index, heading: '', copy: '', template: pages.length === 0 ? 'cover' : 'cards' };
}
export function moveNotePage(pages = [], index, direction) {
  const target = index + direction;
  if (index < 0 || index >= pages.length || target < 0 || target >= pages.length) return pages;
  const next = [...pages];
  [next[index], next[target]] = [next[target], next[index]];
  return next;
}
export function parsePreviewLines(copy = '') {
  return String(copy || '').split(/\r?\n/u).map(line => line.trim()).filter(Boolean).slice(0, 6).map(line => {
    const clean = line.replace(/^[-*•·\d.、\s]+/u, '').trim() || line;
    const match = /^([^:：]{1,12})[:：]\s*(.+)$/u.exec(clean);
    return match ? { label: match[1].trim(), text: match[2].trim() } : { label: '', text: clean };
  });
}
export function extractPaletteSwatches(palette = []) {
  return (Array.isArray(palette) ? palette : []).map(item => {
    const raw = String(item || '').trim();
    const match = /#([0-9a-fA-F]{6}|[0-9a-fA-F]{3})\b/.exec(raw);
    return { raw, color: match ? match[0] : '' };
  }).filter(item => item.raw);
}
export function bodyRhythmMetrics(body = '') {
  const raw = String(body || '');
  const totalChars = Array.from(raw).length;
  const paragraphs = raw.split(/\r?\n\s*\r?\n|\r?\n/u).map(line => line.trim()).filter(Boolean).map((text, index) => {
    const chars = Array.from(text).length;
    const tone = chars > 240 ? 'over' : chars > 150 ? 'dense' : chars < 20 ? 'short' : 'ideal';
    return { index, chars, tone, excerpt: text.slice(0, 28) };
  });
  const readSeconds = totalChars ? Math.max(15, Math.round(totalChars / 6.5)) : 0;
  return { totalChars, paragraphCount: paragraphs.length, paragraphs, readSeconds };
}
export function pageDensityMetrics(note) {
  const pages = Array.isArray(note?.pages) ? note.pages : [];
  const native = note?.design?.template === 'black-gold-native-v1';
  return pages.map((page, index) => {
    const copyChars = Array.from(page.copy || '').length;
    const limit = index === 0 ? 60 : native ? 160 : 120;
    const ratio = limit > 0 ? Math.min(1.25, copyChars / limit) : 0;
    const tone = copyChars === 0 ? 'empty' : copyChars > limit ? 'over' : copyChars >= Math.round(limit * 0.85) ? 'warn' : 'ideal';
    return { id: page.id, index, heading: page.heading || '', copyChars, limit, ratio, tone, hasAsset: !!page.assetId };
  });
}
export function formatBodyParagraphs(body = '') {
  return String(body || '')
    .split(/\r?\n/u)
    .map(line => line.replace(/[ \t]+$/u, '').trim())
    .filter(Boolean)
    .join('\n\n');
}

export const XHS_DEFAULT_TEXT_LAYOUT = 'airy';
export const XHS_TEXT_LAYOUTS = ['airy', 'checklist', 'editorial', 'story', 'card', 'soft-emoji', 'pitfall', 'qa-thread'];

const XHS_STEP_EMOJI = ['1️⃣', '2️⃣', '3️⃣', '4️⃣', '5️⃣', '6️⃣', '7️⃣', '8️⃣', '9️⃣'];
const XHS_SOFT_EMOJI = ['🌿', '🫧', '🌸'];
const XHS_CIRCLED_NUM = ['①', '②', '③', '④', '⑤', '⑥', '⑦', '⑧', '⑨', '⑩'];
const XHS_CIRCLED_MAP = new Map(XHS_CIRCLED_NUM.map((ch, idx) => [ch, idx + 1]));

export function resolveXhsTextLayout(id) {
  const normalized = String(id || '').trim();
  return XHS_TEXT_LAYOUTS.includes(normalized) ? normalized : XHS_DEFAULT_TEXT_LAYOUT;
}

function splitChineseSentences(block, maxChars) {
  const text = String(block || '').trim();
  if (!text || Array.from(text).length <= maxChars) return [text].filter(Boolean);
  const parts = text.match(/[^。！？!?]+[。！？!?]?/gu) || [text];
  const chunks = [];
  let buf = '';
  for (const part of parts) {
    if (buf && Array.from(buf + part).length > maxChars) {
      chunks.push(buf.trim());
      buf = part;
    } else {
      buf += part;
    }
  }
  if (buf.trim()) chunks.push(buf.trim());
  return chunks.length ? chunks : [text];
}

function classifyXhsLine(rawLine) {
  const line = String(rawLine || '').trim();
  if (!line) return null;
  if (/^(?:---+|\*\*\*+|___+|———+|────────|·\s*·\s*·)$/u.test(line)) {
    return { kind: 'hr' };
  }
  if (/^(?:#[^\s#]+\s*)+$/u.test(line) && !/^#{1,4}\s+/u.test(line)) {
    return { kind: 'tags', text: line.replace(/\s+/gu, ' ') };
  }
  let m;
  if ((m = /^#{1,4}\s+(.+)$/u.exec(line))
    || (m = /^(?:📌|✦|▸|🌿|🫧|🌸|⚡|💭)\s+(.+)$/u.exec(line))
    || (m = /^【([^】\n]+)】$/u.exec(line))
    || (m = /^——\s*(.+?)\s*——$/u.exec(line))
    || (m = /^▍\s*(.+)$/u.exec(line))) {
    return { kind: 'heading', text: m[1].trim() };
  }
  if ((m = /^>\s?(.+)$/u.exec(line))
    || (m = /^(?:💡|💬|✨|🫶|📝|⚠️)\s+(.+)$/u.exec(line))
    || (m = /^「([^」\n]+)」$/u.exec(line))
    || (m = /^❝([^❞\n]+)❞$/u.exec(line))) {
    return { kind: 'quote', text: m[1].trim() };
  }
  if ((m = /^([1-9])️⃣\s*(.+)$/u.exec(line))) {
    return { kind: 'ol', num: Number(m[1]), text: m[2].trim() };
  }
  if ((m = /^([①②③④⑤⑥⑦⑧⑨⑩])\s*(.+)$/u.exec(line))) {
    return { kind: 'ol', num: XHS_CIRCLED_MAP.get(m[1]) || 1, text: m[2].trim() };
  }
  if ((m = /^0?(\d{1,2})｜\s*(.+)$/u.exec(line))
    || (m = /^Q(\d{1,2})\.\s*(.+)$/u.exec(line))
    || (m = /^(\d{1,2})[.)、）]\s*(.+)$/u.exec(line))) {
    return { kind: 'ol', num: Number(m[1]), text: m[2].trim() };
  }
  if ((m = /^(?:[-*•▪🔸✅👉▹]|☑️)\s+(.+)$/u.exec(line))) {
    return { kind: 'ul', text: m[1].trim() };
  }
  return { kind: 'p', text: line };
}

/**
 * Format Xiaohongshu body text using one of 5 mobile-native typography layouts.
 * Guarantees idempotency: repeated invocations or switching between layouts
 * cleanly normalizes structure without stacking symbols.
 */
export function formatXiaohongshuBodyByLayout(body = '', layoutId = XHS_DEFAULT_TEXT_LAYOUT) {
  const raw = String(body || '').replace(/\r\n?/g, '\n').trim();
  if (!raw) return '';
  const layout = resolveXhsTextLayout(layoutId);
  const rawLines = raw.split('\n').map(l => l.trim()).filter(Boolean);
  const maxParaChars = layout === 'story' ? 65 : layout === 'soft-emoji' ? 68 : layout === 'airy' ? 72 : layout === 'qa-thread' ? 74 : layout === 'pitfall' ? 82 : layout === 'card' ? 85 : layout === 'checklist' ? 90 : 95;

  const mainBlocks = [];
  const tagLines = [];
  let headingCount = 0;

  for (const rawLine of rawLines) {
    const node = classifyXhsLine(rawLine);
    if (!node) continue;
    if (node.kind === 'tags') {
      tagLines.push(node.text);
      continue;
    }
    if (node.kind === 'hr') {
      if (layout === 'checklist' || layout === 'editorial' || layout === 'pitfall') mainBlocks.push('———');
      else if (layout === 'story' || layout === 'soft-emoji' || layout === 'qa-thread') mainBlocks.push('· · ·');
      else if (layout === 'card') mainBlocks.push('────────');
      else mainBlocks.push('···');
      continue;
    }
    if (node.kind === 'heading') {
      if (layout === 'card' && headingCount > 0 && mainBlocks[mainBlocks.length - 1] !== '────────') {
        mainBlocks.push('────────');
      }
      headingCount++;
      if (layout === 'checklist') mainBlocks.push(`📌 ${node.text}`);
      else if (layout === 'editorial') mainBlocks.push(`【${node.text}】`);
      else if (layout === 'story') mainBlocks.push(`—— ${node.text} ——`);
      else if (layout === 'card') mainBlocks.push(`▍${node.text}`);
      else if (layout === 'soft-emoji') mainBlocks.push(`${XHS_SOFT_EMOJI[(headingCount - 1) % XHS_SOFT_EMOJI.length]} ${node.text}`);
      else if (layout === 'pitfall') mainBlocks.push(`⚡ ${node.text}`);
      else if (layout === 'qa-thread') mainBlocks.push(`💭 ${node.text}`);
      else mainBlocks.push(`✦ ${node.text}`);
      continue;
    }
    if (node.kind === 'quote') {
      if (layout === 'checklist') mainBlocks.push(`💡 ${node.text}`);
      else if (layout === 'editorial') mainBlocks.push(`「${node.text}」`);
      else if (layout === 'story') mainBlocks.push(`❝${node.text}❞`);
      else if (layout === 'card') mainBlocks.push(`✨ ${node.text}`);
      else if (layout === 'soft-emoji') mainBlocks.push(`🫶 ${node.text}`);
      else if (layout === 'pitfall') mainBlocks.push(`⚠️ ${node.text}`);
      else if (layout === 'qa-thread') mainBlocks.push(`📝 ${node.text}`);
      else mainBlocks.push(`💬 ${node.text}`);
      continue;
    }
    if (node.kind === 'ol') {
      const n = Math.max(1, node.num || 1);
      if (layout === 'checklist' || layout === 'soft-emoji') {
        const badge = n <= 9 ? XHS_STEP_EMOJI[n - 1] : `${n}.`;
        mainBlocks.push(`${badge} ${node.text}`);
      } else if (layout === 'editorial') {
        mainBlocks.push(`${String(n).padStart(2, '0')}. ${node.text}`);
      } else if (layout === 'pitfall') {
        mainBlocks.push(`${String(n).padStart(2, '0')}｜${node.text}`);
      } else if (layout === 'qa-thread') {
        mainBlocks.push(`Q${n}. ${node.text}`);
      } else if (layout === 'story') {
        mainBlocks.push(`${n}）${node.text}`);
      } else if (layout === 'card') {
        const badge = n <= 10 ? XHS_CIRCLED_NUM[n - 1] : `${n}.`;
        mainBlocks.push(`${badge} ${node.text}`);
      } else {
        mainBlocks.push(`${n}. ${node.text}`);
      }
      continue;
    }
    if (node.kind === 'ul') {
      if (layout === 'checklist') mainBlocks.push(`✅ ${node.text}`);
      else if (layout === 'editorial') mainBlocks.push(`▪ ${node.text}`);
      else if (layout === 'story') mainBlocks.push(`- ${node.text}`);
      else if (layout === 'card') mainBlocks.push(`🔸 ${node.text}`);
      else if (layout === 'soft-emoji') mainBlocks.push(`👉 ${node.text}`);
      else if (layout === 'pitfall') mainBlocks.push(`☑️ ${node.text}`);
      else if (layout === 'qa-thread') mainBlocks.push(`▹ ${node.text}`);
      else mainBlocks.push(`• ${node.text}`);
      continue;
    }
    for (const seg of splitChineseSentences(node.text, maxParaChars)) {
      mainBlocks.push(seg);
    }
  }

  const combined = [...mainBlocks, ...tagLines].filter(Boolean);
  return combined.join('\n\n');
}

const WECHAT_LAYOUT_PROMPT_HINTS = {
  magazine: '排版风格：杂志专栏。开篇设金句引子，正文按 2-4 个「## 二级标题」分节，搭配「> [!KEY]」结论卡或「:::quote」居中金句与「==高亮==」重点词，长短句交错节奏，适合公众号深度阅读。',
  minimal: '排版风格：极简留白。去除多余修饰与密密麻麻列表，每段控制在 2-4 句留足呼吸感，「## 二级标题」克制凝练（12 字以内），可用「:::center」或「:::aside」营造干净安静的排版节奏。',
  report: '排版风格：深度研报。采用「> [!KEY] 核心结论 > 逻辑拆解 > :::stats 核心数据看板 > :::compare 方案对比 > 行动建议」的严谨研究结构，关键数字可用「{accent|...}」或「==高亮==」标出。',
  letter: '排版风格：温暖书信。以与老朋友对话的细腻口吻展开，注重段落承转与真实细节，少用冷硬的序号清单与公文腔，可在转折处用「:::quote」或「:::center」留出书信余味。',
  handbook: '排版风格：实操清单。面向“拿来就用”的执行指南，每节以清晰动作标题「## 动作名」展开，善用「:::steps」编号步骤、「> [!TIP]」实操贴士、「> [!WARN]」避坑提醒与「:::compare」对照表。',
  newspaper: '排版风格：报刊头版。采用报纸特稿与导读框结构，开头凝练核心新闻眼，分节标题如新闻栏目般有力，重要证言用「:::quote」居中引语或「> [!INFO]」背景补充突出。',
  dialogue: '排版风格：人物访谈。适合对话体、问答拆解与观点交锋，可用「:::qa」组织问答，重点金句用「> 引用框」或「:::quote」呈现对话摘录。',
  'apple-note': '排版风格：苹果简报。克制现代的产品发布会与编辑部质感，段落干净利落，善用「:::stats」关键指标卡、「> [!KEY]」总结与「{tag:...}」简明标签。',
  guofeng: '排版风格：东方书卷。散文随笔与人文历史质感，文风雅正克制，段落注重起承转合与古典意境，可用「:::quote」点缀古今名句。',
  spotlight: '排版风格：爆款拆解。开篇直给「> [!KEY]」核心结论，分节标题醒目直接，善用「:::compare」误区对照、「==荧光高亮==」与克制语义色（如「{accent|...}」「{amber|...}」）抓牢手机端完读率。',
};

const XHS_LAYOUT_PROMPT_HINTS = {
  airy: '文字排版风格：清爽短句。手机竖屏阅读友好，单段不超过 2 句话（控制在 70 字内），多留空行营造呼吸感，克制使用少量 Emoji，文末附 3-5 个精准话题标签。',
  checklist: '文字排版风格：干货清单。开篇直给痛点与收获，正文使用清晰分步编号（1. 2. 3.）与逐条拆解清单，搭配克制的提示 Emoji，便于一键排版为清单打卡体。',
  editorial: '文字排版风格：杂志短评。克制有态度，采用「## 观点短标题 + 凝练短评 + > 核心金句」结构，少用感叹号与情绪口号，呈现高级编辑部质感。',
  story: '文字排版风格：碎片日记。第一人称真实生活场景推进，短句碎片化、细节真实自然，避免生硬的“123 总结”与说明书口吻。',
  card: '文字排版风格：要点卡片。划分为 3-5 个独立模块化知识点，每块一个「## 核心卡名」配 2-3 条并列要点，每块自成一体方便截图收藏。',
  'soft-emoji': '文字排版风格：轻表情种草。每段短小温和，在关键小标题或要点处点缀少量自然系 Emoji（每段最多 1 个，避免刷屏），营造轻盈亲切的种草感。',
  pitfall: '文字排版风格：避坑对比。开篇点明踩坑痛点，多用「误区 vs 正确做法」对照与醒目避坑提示（> 提示），节奏干脆利落。',
  'qa-thread': '文字排版风格：走心问答。采用「Q1/Q2 常见困惑 + 真诚解答」结构推进，像朋友聊天一样解决读者最关心的 3-4 个具体问题。',
};

export function getTextLayoutPromptHint(platform = 'xiaohongshu', layoutId = '') {
  if (platform === 'wechat') {
    return WECHAT_LAYOUT_PROMPT_HINTS[resolveWeChatLayout(layoutId)] || WECHAT_LAYOUT_PROMPT_HINTS.magazine;
  }
  return XHS_LAYOUT_PROMPT_HINTS[resolveXhsTextLayout(layoutId)] || XHS_LAYOUT_PROMPT_HINTS.airy;
}
export function splitBodyToPages(note) {
  const title = (note?.title || '').trim();
  const rawBody = String(note?.body || '').replace(/\r\n?/g, '\n').trim();
  if (note?.platform === 'wechat') {
    const viewpoints = extractWeChatViewpoints(rawBody, { max: 15 });
    const coverCopy = (note?.digest || rawBody.split('\n').find(l => l.trim() && !l.trim().startsWith('#')) || '').trim().slice(0, 32);
    if (viewpoints.length >= 2) {
      const pages = [{ id: 'cover', heading: title || viewpoints[0].cleanHeading.slice(0, 22), copy: coverCopy, template: 'cover', role: 'hook-cover', caption: title.slice(0, 24) }];
      viewpoints.forEach((vp, idx) => {
        const heading = (vp.cleanHeading || vp.heading).slice(0, 22);
        const rawSec = vp.textLines.join('\n');
        const rawLines = vp.textLines.map(l => l.trim()).filter(Boolean);
        // 1. Prefer real Markdown table inside chapter -> 'table'
        const tableLines = rawLines.filter(l => l.includes('|') && !/^\|?\s*:?-{2,}:?\s*\|/.test(l));
        if (tableLines.length >= 2) {
          pages.push({ id: 'page-' + (idx + 2), heading: heading || `对比表 ${idx + 1}`, copy: tableLines.slice(0, 5).map(l => l.replace(/^\||\|$/g, '').trim()).join('\n').slice(0, 120), template: 'table', role: 'contrast', caption: heading });
          return;
        }
        // 2. Detect explicit numeric comparison / time-series bullets -> 'bar' or 'trend'
        const numBullets = rawLines
          .map(l => l.replace(/^[-*•\d.)、\s]+/, '').trim())
          .filter(l => /^[^：:。\n]{2,18}[：:]\s*[+-]?\d+(?:\.\d+)?\s*(?:%|％|亿|万|倍|美元|元|分|天|小时|分钟)/u.test(l));
        if (numBullets.length >= 2) {
          const isTime = numBullets.filter(l => /^(?:\d{4}|Q[1-4]|\d{1,2}月|\d{1,2}\/\d{1,2})/u.test(l)).length >= Math.ceil(numBullets.length * 0.6);
          pages.push({ id: 'page-' + (idx + 2), heading: heading || `数据展示 ${idx + 1}`, copy: numBullets.slice(0, 5).join('\n').slice(0, 120), template: isTime && numBullets.length >= 3 ? 'trend' : 'bar', role: 'contrast', caption: heading });
          return;
        }
        // 3. Detect chronological date milestones inside chapter -> 'timeline'
        const dateMentions = [...rawSec.matchAll(/((?:19|20)\d{2}\s*年(?:\s*\d{1,2}\s*月(?:\s*\d{1,2}\s*日)?)?|\d{1,2}\s*月\s*\d{1,2}\s*日)[^，,。！？；;\n]{3,32}/gu)];
        if (dateMentions.length >= 3) {
          const seenDates = new Set();
          const nodes = [];
          for (const dm of dateMentions) {
            const dKey = dm[1].replace(/\s+/g, '');
            if (seenDates.has(dKey)) continue;
            seenDates.add(dKey);
            const rest = dm[0].slice(dm[1].length).replace(/^[，,：:\s的]+/, '').trim().slice(0, 26);
            if (rest.length >= 3) nodes.push(`${dKey}：${rest}`);
            if (nodes.length >= 4) break;
          }
          if (nodes.length >= 3) {
            pages.push({ id: 'page-' + (idx + 2), heading: heading || `演进时间线 ${idx + 1}`, copy: nodes.join('\n').slice(0, 120), template: 'timeline', role: 'diagram', caption: heading });
            return;
          }
        }
        // 4. Structured comparison/stat/timeline/atmosphere (avoid copying prose blocks)
        const bulletLabels = rawLines
          .filter(l => /^(?:[-*•\d.)、]+|\S+\s*vs\s*\S+)/iu.test(l) || /\d+(?:\.\d+)?\s*(?:%|％|倍|亿|万|分钟|小时|天)/u.test(l))
          .map(l => l.replace(/^[-*>#\d.)、\s]+/, '').trim().slice(0, 22))
          .filter(Boolean)
          .slice(0, 3);
        const chunk = (bulletLabels.length ? bulletLabels : rawLines.map(l => l.replace(/^[-*>#\s]+/, '').trim().slice(0, 22)).filter(l => l && !l.startsWith('![')).slice(0, 2)).join('\n');
        const hasContrast = /\bvs\b|对比|区别|反观|相比之下/i.test(heading + chunk);
        const hasStat = /\d+(?:\.\d+)?\s*(?:%|％|倍|亿美元|亿元|万元|分钟|小时|天)/u.test(heading + chunk);
        const hasSteps = /步骤|方法|清单|流程/u.test(heading);
        const template = hasContrast
          ? 'comparison'
          : hasStat
            ? 'stat'
            : hasSteps
              ? 'timeline'
              : (idx % 2 === 0 ? 'atmosphere' : 'cards');
        const role = template === 'atmosphere' ? 'atmosphere' : hasContrast || hasStat ? 'contrast' : 'diagram';
        pages.push({ id: 'page-' + (idx + 2), heading: heading || `观点 ${idx + 1}`, copy: role === 'atmosphere' ? '' : chunk.slice(0, 72), template, role, caption: heading });
      });
      return pages;
    }
  }
  if (/\n[-=]{3,}\s*\n/.test(rawBody)) {
    const built = buildDraftFromUserCopy(rawBody, {
      platform: note?.platform === 'wechat' ? 'wechat' : 'xiaohongshu',
      pageCount: Math.max(3, note?.pages?.length || 5),
      fallbackTitle: title,
    });
    if (built?.pages?.length) return built.pages;
  }
  const blocks = rawBody.split(/\r?\n\s*\r?\n|\r?\n/u).map(v => v.trim()).filter(Boolean);
  if (!title && !blocks.length) return [];
  const pages = [{ id: 'cover', heading: title || blocks[0].slice(0, 18), copy: (blocks[0] || '').slice(0, 30), template: 'cover', role: 'hook-cover' }];
  const rest = blocks.slice(1, 8);
  rest.forEach((text, i) => {
    const split = /^([^：:。\n]{2,18})[：:]\s*(.+)$/u.exec(text);
    const heading = split ? split[1].trim() : text.slice(0, 16);
    const rawDetail = split ? split[2].trim() : text;
    const copy = splitVisualBullets(rawDetail, heading, { maxLines: 3 }).map(l => l.slice(0, 24)).join('\n').slice(0, 72);
    const template = /步骤|第[一二三四]|先.*再/.test(text) ? 'steps' : /对比|区别|而非/.test(text) ? 'comparison' : 'cards';
    const role = template === 'comparison' ? 'contrast' : template === 'steps' ? 'diagram' : 'takeaway';
    pages.push({ id: 'page-' + (i + 2), heading, copy, template, role });
  });
  return pages;
}

function detectCopyTemplate(heading, rawChunk, { index = 0, total = 5 } = {}) {
  if (index === 0) return 'cover';
  const text = `${heading || ''}\n${rawChunk || ''}`.trim();
  const lines = String(rawChunk || '').split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  const nonEmptyLines = lines.map(l => l.replace(/^[-*•\d.)、\s]+/, '').trim()).filter(Boolean);

  const tableLines = lines.filter(l => l.includes('|') && !/^\|?\s*:?-{2,}:?\s*\|/.test(l));
  if (tableLines.length >= 2) return 'table';
  if (/\bvs\b|对比|对照|区别|反观|而非|相比之下/iu.test(text) && (nonEmptyLines.some(l => /\bvs\b|\|/iu.test(l) || /：.+vs/i.test(l)) || /vs/i.test(heading || ''))) {
    return 'comparison';
  }
  const statLines = lines.filter(l => /^[+\-$¥€]?\d+(?:\.\d+)?\s*(?:%|％|亿|万|倍|美元|元|秒|分钟|小时|天|步|套)?\s*\|\s*.+$/u.test(l));
  if (statLines.length >= 1 && (lines.length <= 3 || statLines.length >= 2)) return 'stat';
  const numLines = nonEmptyLines
    .map(l => l.replace(/^[^：:\n]{2,18}[：:](?=[^：:\n]+[：:]\s*[+-]?\d)/u, '').trim())
    .filter(l => /^[^：:\n]{2,18}[：:]\s*[+-]?\d+(?:\.\d+)?\s*(?:%|％|亿|万|倍|美元|元|分|天|小时|分钟)/u.test(l));
  if (numLines.length >= 2) {
    if (numLines.filter(l => /%|％|占比/u.test(l)).length >= 2 && !numLines.some(l => /[：:]\s*-/.test(l))) return 'donut';
    if (numLines.length >= 3 && numLines.filter(l => /^(?:\d{4}|Q[1-4]|\d{1,2}月|\d{1,2}\/\d{1,2})/u.test(l)).length >= 2) return 'trend';
    return 'bar';
  }
  if (nonEmptyLines.some(l => l.includes('→') || l.includes('->'))) return 'flow';
  const dateMatches = text.match(/(?:19|20)\d{2}\s*年(?:\s*\d{1,2}\s*月)?|\d{1,2}\s*月\s*\d{1,2}\s*日/gu) || [];
  if (dateMatches.length >= 3) return 'timeline';
  if (lines.some(l => l.startsWith('>')) || (/——|—\s*\S+/.test(rawChunk) && Array.from(rawChunk).length <= 90)) return 'quote';
  if (/步骤|流程|第[一二三四]|Step\s*\d/iu.test(text) && nonEmptyLines.length >= 2) return 'steps';

  const pool = ['cards', 'editorial'];
  return pool[index % pool.length];
}

function splitVisualBullets(rawChunk, heading = '', { maxLines = 4, preserveLines = false } = {}) {
  const cleaned = String(rawChunk || '')
    .split(/\r?\n/)
    .map(l => l.replace(/^#{1,6}\s+/, '').trim())
    .filter(l => l && !/^!\[[^\]]*\]\([^)]+\)$/.test(l) && !/^[-=]{3,}$/.test(l));
  if (!cleaned.length) return heading ? [heading] : [];
  if (preserveLines || cleaned.length >= 2) return cleaned.slice(0, maxLines);

  // Split single dense prose paragraph along natural clauses verbatim (zero rewriting!)
  const single = cleaned[0];
  const clauses = single
    .split(/(?<=[。！？；!?;])\s*|(?<=，)\s+(?=.{4,})/u)
    .map(s => s.trim())
    .filter(Boolean);
  if (clauses.length >= 2 && clauses.length <= maxLines) return clauses;
  if (clauses.length > maxLines) {
    const merged = [];
    const per = Math.ceil(clauses.length / maxLines);
    for (let i = 0; i < clauses.length; i += per) {
      merged.push(clauses.slice(i, i + per).join(' '));
    }
    return merged.slice(0, maxLines);
  }
  return [single];
}

/** Break a long heading at the nearest natural punctuation boundary within maxChars instead of cutting mid-word. */
export function extractCleanHeading(text, maxChars = 20) {
  const clean = String(text || '')
    .replace(/^#{1,6}\s+/, '')
    .replace(/^[-*•\s]+/, '')
    .replace(/\r?\n[\s\S]*$/, '')
    .trim();
  const chars = Array.from(clean);
  if (chars.length <= maxChars) return clean;
  const minCut = Math.max(4, Math.floor(maxChars * 0.45));
  for (let i = maxChars; i >= minCut; i--) {
    if (/[：:，,。！？；、\s·|]/.test(chars[i - 1])) {
      return chars.slice(0, i - 1).join('').trim();
    }
  }
  return chars.slice(0, maxChars).join('').trim();
}

/**
 * Convert user-provided raw copy / script verbatim into multi-platform structured visuals
 * (Xiaohongshu carousel or WeChat cover + inline figures)
 * with zero AI rewriting of user phrasing.
 */
export function buildDraftFromUserCopy(rawText, { platform = 'xiaohongshu', pageCount, fallbackTitle = '' } = {}) {
  const input = String(rawText || '').replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').trim();
  const safePlatform = platform === 'wechat' ? 'wechat' : 'xiaohongshu';
  const maxPagesCap = safePlatform === 'wechat' ? 16 : 9;
  const targetPages = (safePlatform === 'wechat' && (pageCount == null || pageCount === 'auto' || pageCount === 0))
    ? Math.min(maxPagesCap, recommendedWeChatPageCount(input, 4))
    : Math.min(maxPagesCap, Math.max(3, Number(pageCount) || 5));
  const titleCap = safePlatform === 'wechat' ? 34 : 20;
  if (!input) {
    return { title: fallbackTitle || '', titles: [], digest: '', body: '', topics: [], pages: [] };
  }

  let bodyWork = input;
  let explicitTitle = String(fallbackTitle || '').trim();
  const h1Match = /^#\s+(.+)$/m.exec(bodyWork);
  if (h1Match) {
    if (!explicitTitle) explicitTitle = h1Match[1].trim();
  }

  const lines = bodyWork.split('\n').map(l => l.trim()).filter(Boolean);
  const firstLineClean = (lines[0] || '').replace(/^#+\s*/, '').replace(/^[-*•\s]+/, '').trim();
  if (!explicitTitle) {
    if (lines.length >= 2 && Array.from(firstLineClean).length <= 34) {
      explicitTitle = firstLineClean;
    } else {
      explicitTitle = firstLineClean.split(/[，,。！？；\n]/)[0]?.trim() || firstLineClean;
    }
  }
  const title = Array.from(explicitTitle || '我的原创内容').slice(0, titleCap).join('').trim() || '我的原创内容';
  const digest = safePlatform === 'wechat'
    ? Array.from((lines.find(l => !l.startsWith('#') && !/^[-=]{3,}$/.test(l)) || firstLineClean)).slice(0, 100).join('')
    : '';

  // 1. Determine raw semantic chunks (explicit --- dividers -> ## headings / 场景 markers -> paragraph grouping)
  let rawChunks = [];
  if (/\n[-=]{3,}\s*\n/.test(bodyWork)) {
    rawChunks = bodyWork.split(/\n[-=]{3,}\s*\n/).map(s => s.trim()).filter(Boolean);
  } else {
    const markerRe = /^(?:#{1,3}\s+|【?(?:第?[0-9一二三四五六七八九十]+[镜页幕场章节]|封面|片尾)[】：:\s]*)/gm;
    const markers = [...bodyWork.matchAll(markerRe)].filter(m => m.index === 0 || bodyWork[m.index - 1] === '\n');
    if (markers.length >= 2) {
      if (markers[0].index > 0) {
        const pre = bodyWork.slice(0, markers[0].index).trim();
        if (pre) rawChunks.push(pre);
      }
      markers.forEach((m, i) => {
        const end = i + 1 < markers.length ? markers[i + 1].index : bodyWork.length;
        const slice = bodyWork.slice(m.index, end).trim();
        if (slice) rawChunks.push(slice);
      });
    } else {
      const paras = bodyWork.split(/\n\s*\n+/).map(s => s.trim()).filter(Boolean);
      rawChunks = paras.length >= 2 ? paras : bodyWork.split('\n').map(s => s.trim()).filter(Boolean);
      if (rawChunks.length <= 1 && bodyWork.length > 0) {
        const sents = bodyWork.split(/(?<=[。！？；!?;])\s*/u).map(s => s.trim()).filter(Boolean);
        if (sents.length >= 2) rawChunks = sents;
      }
    }
  }

  // Fit chunks cleanly into targetPages (minimum 2 chunks -> 1 cover + content scenes, preserving every word)
  if (!rawChunks.length) rawChunks = [bodyWork];
  const parsed = rawChunks.map((chunk, ci) => {
    const cl = chunk.split('\n').map(l => l.trim()).filter(Boolean);
    const first = cl[0] || '';
    const isHdrLine = /^#{1,3}\s+/.test(first)
      || /^【?(?:第?[0-9一二三四五六七八九十]+[镜页幕场章节]|封面|片尾)[】：:\s]/u.test(first)
      || (cl.length >= 2 && Array.from(first.replace(/^[-*•\s]+/, '')).length <= 24 && !/[：:]$/.test(first) && !/[：:]\s*[+-]?\d/.test(first) && !/\bvs\b/i.test(first) && !/^[✓✔✅✕✖❌×>|]/.test(first));
    let heading = '';
    let content = chunk;
    if (isHdrLine && cl.length >= 2) {
      heading = first.replace(/^#{1,3}\s+/, '').replace(/^【?第?[0-9一二三四五六七八九十]+[镜页幕场章节][】：:\s]*/u, '').replace(/】$/, '').trim();
      content = cl.slice(1).join('\n').trim();
    } else if (ci === 0 && lines.length >= 2 && first.replace(/^#+\s*/, '').trim() === firstLineClean && cl.length >= 2) {
      heading = title;
      content = cl.slice(1).join('\n').trim();
    } else {
      const colonSplit = /^([^：:。\n]{2,18})[：:]\s*(.+)$/u.exec(first);
      if (colonSplit && cl.length === 1 && !/^\d/.test(colonSplit[1]) && !/^(?:路人|我|你|误区|真相)$/u.test(colonSplit[1])) {
        heading = colonSplit[1].trim();
        content = colonSplit[2].trim();
      } else {
        heading = ci === 0 ? title : extractCleanHeading(first, 18);
      }
    }
    return { heading: heading || (ci === 0 ? title : `第 ${ci} 节`), content: content || heading || chunk, raw: chunk };
  });

  // Pack parsed chunks into final list up to targetPages without dropping text
  let normalizedChunks = parsed;
  if (parsed.length === 1 && parsed[0].content.length > 60) {
    const sents = splitVisualBullets(parsed[0].content, parsed[0].heading, { maxLines: Math.max(3, targetPages - 1) });
    if (sents.length >= 2) {
      normalizedChunks = [
        { heading: parsed[0].heading, content: sents[0], raw: sents[0] },
        ...sents.slice(1).map(s => ({
          heading: extractCleanHeading(s, 18),
          content: s,
          raw: s,
        })),
      ];
    }
  } else if (parsed.length >= 2) {
    // Prevent Cover subtitle from literally duplicating the standalone cover title line
    const c0 = parsed[0];
    const c0Clean = String(c0.raw || '').replace(/^#+\s*/gm, '').trim();
    const c0Lines = c0Clean.split('\n').map(l => l.trim()).filter(Boolean);
    if (c0Lines.length === 1 && Array.from(c0Lines[0]).length <= 36) {
      const c1 = parsed[1];
      const leadLine = String(c1.content || c1.raw || '').split('\n').map(l => l.replace(/^#+\s*/, '').trim()).find(Boolean) || '';
      if (leadLine && leadLine !== c0Lines[0]) {
        normalizedChunks[0] = {
          heading: c0.heading,
          content: extractCleanHeading(leadLine, 54),
          raw: c0.raw,
        };
      }
    }
  }
  if (normalizedChunks.length > targetPages) {
    const head = normalizedChunks[0];
    const tail = normalizedChunks.slice(1);
    const keepInner = targetPages - 1;
    const perGroup = Math.ceil(tail.length / keepInner);
    const merged = [head];
    for (let i = 0; i < tail.length; i += perGroup) {
      const grp = tail.slice(i, i + perGroup);
      merged.push({
        heading: grp[0].heading,
        content: grp.map(g => g.content).join('\n'),
        raw: grp.map(g => g.raw).join('\n'),
      });
    }
    normalizedChunks = merged.slice(0, targetPages);
  }

  const total = normalizedChunks.length;
  const pages = normalizedChunks.map((item, idx) => {
    const tmpl = detectCopyTemplate(item.heading, item.content, { index: idx, total });
    const headCap = idx === 0 ? (safePlatform === 'wechat' ? 34 : 24) : 28;
    const copyCap = idx === 0 ? 60 : (safePlatform === 'wechat' ? 180 : 160);
    let cleanHeading = extractCleanHeading(item.heading || (idx === 0 ? title : `要点 ${idx}`), headCap);
    const preserveMulti = ['bar', 'trend', 'donut', 'table', 'comparison', 'stat', 'timeline', 'steps'].includes(tmpl);
    let visualLines = splitVisualBullets(item.content, cleanHeading, {
      maxLines: idx === 0 ? 2 : 5,
      preserveLines: preserveMulti,
    });
    if (['bar', 'trend', 'donut'].includes(tmpl)) {
      visualLines = visualLines.map(l => l.replace(/^[^：:\n]{2,18}[：:](?=[^：:\n]+[：:]\s*[+-]?\d)/u, '').trim()).filter(Boolean);
    } else if (tmpl === 'comparison') {
      const vsOnly = visualLines.filter(l => /\bvs\b|\|/i.test(l));
      if (vsOnly.length >= 1) {
        const intro = visualLines.find(l => !/\bvs\b|\|/i.test(l));
        if (intro && cleanHeading.length < 10) cleanHeading = extractCleanHeading(intro, headCap);
        visualLines = vsOnly;
      }
    }
    if (idx > 0 && visualLines.length >= 2 && visualLines[0] === cleanHeading) {
      visualLines = visualLines.slice(1);
    }
    const visualCopy = Array.from(visualLines.join('\n')).slice(0, copyCap).join('').trim() || cleanHeading;

    return {
      id: idx === 0 ? 'cover' : `p${idx + 1}`,
      heading: cleanHeading,
      copy: visualCopy,
      template: tmpl,
      imagePrompt: `Clean minimalist editorial visual representing "${cleanHeading}", zero random gibberish text`,
    };
  });

  const cleanBody = bodyWork.replace(/\n[-=]{3,}\s*\n/g, '\n\n').trim();
  const topics = [];
  for (const m of bodyWork.matchAll(/#([^\s#\n]{2,18})/gu)) {
    const tag = m[1].trim();
    if (tag && !topics.includes(tag) && topics.length < 5) topics.push(tag);
  }
  return {
    title,
    titles: [title],
    ...(digest ? { digest } : {}),
    body: cleanBody,
    topics,
    pages,
  };
}

export const ARTICLE_DECONSTRUCT_FORMATS = {
  xiaohongshu: [
    {
      id: 'xhs-tutorial',
      platform: 'xiaohongshu',
      labelKey: 'fmt_xhs_tutorial',
      descKey: 'fmtDesc_xhs_tutorial',
      defaultPages: 5,
      recipe: 'tutorial',
      promptBlueprint: '把源文章深度提炼为「可直接照着抄作业」的小红书保姆级实操攻略：封面 title (<=20字) 锁定原文最大痛点与成果预期，正文口语化分步讲清原文操作流程与注意事项，page.template 按页面实际内容混搭 cover / steps / flow / checklist / cards，严禁编造原文没有的步骤或工具。',
    },
    {
      id: 'xhs-knowledge',
      platform: 'xiaohongshu',
      labelKey: 'fmt_xhs_knowledge',
      descKey: 'fmtDesc_xhs_knowledge',
      defaultPages: 5,
      recipe: 'explainer',
      promptBlueprint: '把源文章拆解成「一眼看懂底层逻辑」的高收藏知识图解笔记：提炼核心心智模型、关键数据（bar/donut/trend/stat）与因果链路（flow），每张卡片讲透一个独立概念，正文用轻松大白话讲透“为什么”，拒绝教科书八股文。',
    },
    {
      id: 'xhs-compare',
      platform: 'xiaohongshu',
      labelKey: 'fmt_xhs_compare',
      descKey: 'fmtDesc_xhs_compare',
      defaultPages: 4,
      recipe: 'comparison',
      promptBlueprint: '把源文章里的多方对比、取舍决策拆成直观小红书避坑选型笔记：图页重点启用 comparison / table / bar 清晰列出对比维度与原文依据，给出明确“适合谁 / 不适合谁”结论。',
    },
    {
      id: 'xhs-opinion',
      platform: 'xiaohongshu',
      labelKey: 'fmt_xhs_opinion',
      descKey: 'fmtDesc_xhs_opinion',
      defaultPages: 4,
      recipe: 'experience',
      promptBlueprint: '把源文章重构为有态度、有金句的「小红书拆书/读后锐评笔记」：保留原文锋利观点、故事切面与核心金句（quote / spotlight / cards），正文短句分段、像真诚博主跟朋友聊天分享收获。',
    },
  ],
  wechat: [
    {
      id: 'wc-deep-read',
      platform: 'wechat',
      labelKey: 'fmt_wc_deep_read',
      descKey: 'fmtDesc_wc_deep_read',
      defaultPages: 5,
      recipe: 'explainer',
      targetLength: 'standard',
      promptBlueprint: '【听风深度精读拆解】围绕用户提供的源文章进行深度结构化精读与叙述重构：严格保留源文章核心论点、真实数据与关键案例（绝不虚构或篡改），用流畅绵密的真人主笔长段落 + `## 章节标题` + 金句引述重组出一篇可直接发布的听风（tingfeng-gzh）质感公众号深度好文，并配第1张 2.35:1 封面与4张 16:9 高信息密度文内图表（bar/donut/trend/flow/timeline/comparison/stat/quote）。',
    },
    {
      id: 'wc-playbook',
      platform: 'wechat',
      labelKey: 'fmt_wc_playbook',
      descKey: 'fmtDesc_wc_playbook',
      defaultPages: 5,
      recipe: 'tutorial',
      targetLength: 'deep',
      promptBlueprint: '【系统方法论 / 实操指南拆解】将源文章中零散或长篇的经验/教程提炼成逻辑严密、分阶段推进的公众号长篇实操手册：完整保留并明晰每一步的前置条件、原文实操细节、正反对照（comparison）与流程架构图（flow / timeline），严格契合听风（tingfeng-gzh）排版规范。',
    },
    {
      id: 'wc-commentary',
      platform: 'wechat',
      labelKey: 'fmt_wc_commentary',
      descKey: 'fmtDesc_wc_commentary',
      defaultPages: 5,
      recipe: 'comparison',
      targetLength: 'deep',
      promptBlueprint: '【商业 / 现象深度评述拆解】以源文章提供的事实与立场为第一依据，从多方博弈、历史脉络与底层利益结构角度深挖拆解，写出具有《晚点》/《三联》质感的长篇深评（零免责括号、零装酷短句），配精准对比表（table/comparison）与数据走势图（trend/bar）。',
    },
    {
      id: 'wc-digest',
      platform: 'wechat',
      labelKey: 'fmt_wc_digest',
      descKey: 'fmtDesc_wc_digest',
      defaultPages: 4,
      recipe: 'checklist',
      targetLength: 'short',
      promptBlueprint: '【精华速读笔记版】帮忙碌读者用3分钟读完这篇长文：先用一句话点明全篇最大收获，再用清晰板块提炼原文 3-4 个高价值核心结论与自查要点，搭配 1 张头条封面 + 3 张极简信息总结图，完整兼容听风（tingfeng-gzh）排版。',
    },
  ],
};

/** Inspect a pasted full source article and recommend the best production format for the chosen platform. */
export function analyzeSourceArticle(rawText, platform = 'xiaohongshu') {
  const input = String(rawText || '').replace(/\r\n?/g, '\n').trim();
  const safePlatform = platform === 'wechat' ? 'wechat' : 'xiaohongshu';
  const h1 = /^#\s+(.+)$/m.exec(input);
  const lines = input.split('\n').map(l => l.trim()).filter(Boolean);
  const firstClean = (h1?.[1] || lines[0] || '我的文章').replace(/^#+\s*/, '').trim();
  const title = extractCleanHeading(firstClean, safePlatform === 'wechat' ? 32 : 20) || '我的文章';
  const charCount = Array.from(input.replace(/\s+/g, '')).length;
  const paragraphCount = input ? input.split(/\n\s*\n+/).filter(s => s.trim()).length || lines.length : 0;
  const headingCount = (input.match(/^#{1,3}\s+/gm) || []).length;
  const metricMatches = input.match(/\d+(?:\.\d+)?\s*(?:%|％|倍|亿|万|美元|元|分钟|小时|天|步)/gu) || [];
  const metricCount = metricMatches.length;

  const hasSteps = /(?:第一步|第二步|第[一二三四五]步|步骤|教程|指南|手把手|怎么用|如何设置|实操|流程|SOP|1[、.)].*2[、.)])/isu.test(input);
  const hasComparison = /(?:\bvs\b|对比|区别|评测|测评|优缺点|哪个好|还是选择|相较于)/iu.test(input);
  const hasMyths = /(?:误区|谣言|避坑|千万别|踩坑|认知偏差|反转|真相其实)/iu.test(input);
  const hasTimeline = (input.match(/(?:19|20)\d{2}\s*年/gu) || []).length >= 3 || /(?:发展史|演进|故事|复盘|那一年|后来)/u.test(input);

  let suggestedFormatId = ARTICLE_DECONSTRUCT_FORMATS[safePlatform][0].id;
  if (safePlatform === 'xiaohongshu') {
    if (hasComparison) suggestedFormatId = 'xhs-compare';
    else if (hasSteps) suggestedFormatId = 'xhs-tutorial';
    else if (hasMyths) suggestedFormatId = 'xhs-opinion';
    else suggestedFormatId = 'xhs-knowledge';
  } else {
    if (hasComparison) suggestedFormatId = 'wc-commentary';
    else if (hasSteps) suggestedFormatId = 'wc-playbook';
    else if (charCount > 0 && charCount < 350) suggestedFormatId = 'wc-digest';
    else suggestedFormatId = 'wc-deep-read';
  }

  return {
    title,
    charCount,
    paragraphCount,
    headingCount,
    metricCount,
    hasSteps,
    hasComparison,
    hasMyths,
    hasTimeline,
    suggestedFormatId,
  };
}

/** Build a complete grounded task payload to deeply deconstruct a user's source article into a chosen platform format. */
export function buildArticleDeconstructRequest(rawText, { platform = 'xiaohongshu', formatId = '', pageCount, targetLength = '', hookLens = 'auto', visualMode = 'studio' } = {}) {
  const safePlatform = platform === 'wechat' ? 'wechat' : 'xiaohongshu';
  const formats = ARTICLE_DECONSTRUCT_FORMATS[safePlatform] || ARTICLE_DECONSTRUCT_FORMATS.xiaohongshu;
  const analysis = analyzeSourceArticle(rawText, safePlatform);
  const format = formats.find(f => f.id === formatId)
    || formats.find(f => f.id === analysis.suggestedFormatId)
    || formats[0];
  const wcTier = safePlatform === 'wechat'
    ? (WECHAT_LENGTH_TIERS.find(t => t.id === targetLength) || null)
    : null;
  const maxPages = 9;
  const defaultPg = wcTier?.recommendedPages || format.defaultPages || 5;
  const effectivePages = Math.min(maxPages, Math.max(3, Number(pageCount) || defaultPg));
  const cleanSource = String(rawText || '').replace(/^\uFEFF/, '').trim().slice(0, 19400);
  const materials = cleanSource
    ? `【用户提供的完整源文章（深度拆解唯一主信源：所有观点、步骤、方法、工具名称、数据与案例必须严格提炼自本文，严禁编造源文章没有的数字或事例）】\n\n${cleanSource}`
    : '';
  const brief = `深度拆解原文《${analysis.title}》为${safePlatform === 'wechat' ? '公众号文章' : '小红书图文'}（拆解模式：${format.id}）`;

  const svgHint = visualMode === 'ai-svg'
    ? '【视觉路线 B · AI 定制 SVG】请同步为每页构思紧扣拆解内容的极简高定 `<svg>` 写入 page.svgArt（克制 2-3 色、留白 >= 40%、无 script/foreignObject）。'
    : '';
  const lengthHint = safePlatform === 'wechat'
    ? (wcTier?.hint || '')
    : targetLength === 'deep900'
      ? '正文目标约900字，请用紧扣原文的具体细节、步骤与案例充分展开。'
      : targetLength === 'long1200'
        ? '正文目标约1200字，请紧扣原文深入展开实操要点与完整视角。'
        : '';
  const lensDef = CONTENT_HOOK_LENSES.find(item => item.id === hookLens);
  const lensHint = lensDef?.prompt || '';
  const storytellingHint = '【反干瘪缩写 · 高吸引力叙事重构】严禁把源文章压缩成枯燥的读书笔记或流水账提纲！请先揪出源文章中最反常识、最有冲击力或最戳中痛点的核心洞见、真实数字和具体案例作为开篇钩子，按目标平台高留存情绪曲线重组全篇，同时 100% 忠实于源文事实。';
  const platformDirective = safePlatform === 'wechat'
    ? `请严格保持并适配内置听风公众号（tingfeng-gzh）排版标准：使用清晰「## 章节标题」、自然绵密人类笔法长文、<=100字转发摘要 digest，并配置第 1 页 2.35:1 头图封面与其余 ${effectivePages - 1} 页 16:9 内容驱动高精度数据/结构图（严禁凭空捏造数据）。`
    : `请提炼成恰好 ${effectivePages} 页小红书爆款图文分镜：标题 <=20字直击核心价值，各页用精炼有网感的口吻拆透原文核心，封面与内页卡片视觉结构错落有致，严禁写成死板公文模板。`;

  const instruction = [
    '【文章深度拆解模式】',
    storytellingHint,
    format.promptBlueprint,
    lensHint,
    lengthHint,
    platformDirective,
    svgHint,
  ].filter(Boolean).join('\n\n');

  return {
    format,
    analysis,
    title: analysis.title,
    brief,
    materials,
    instruction,
    pageCount: effectivePages,
    recipe: format.recipe || 'auto',
    targetLength: wcTier?.id || targetLength || format.targetLength,
  };
}
export function reorderNotePages(pages = [], fromIndex, toIndex) {
  if (fromIndex === toIndex || fromIndex < 0 || toIndex < 0 || fromIndex >= pages.length || toIndex >= pages.length) return pages;
  const next = [...pages];
  const [moved] = next.splice(fromIndex, 1);
  next.splice(toIndex, 0, moved);
  return next;
}
export function editorialRadarGeometry(checks = [], size = 210) {
  const axes = ['audience', 'usefulness', 'structure', 'voice', 'claims', 'promise'];
  const byCriterion = new Map((Array.isArray(checks) ? checks : []).map(item => [item.criterion, item]));
  const cx = size / 2, cy = size / 2, r = size * 0.34;
  const statusScale = { pass: 1, human: 0.62, revise: 0.36 };
  const points = axes.map((criterion, index) => {
    const angle = (-Math.PI / 2) + (index * Math.PI * 2) / axes.length;
    const check = byCriterion.get(criterion);
    const status = check?.status || 'human';
    const scale = statusScale[status] ?? 0.62;
    return {
      criterion,
      status,
      x: +(cx + Math.cos(angle) * r * scale).toFixed(1),
      y: +(cy + Math.sin(angle) * r * scale).toFixed(1),
      ax: +(cx + Math.cos(angle) * r).toFixed(1),
      ay: +(cy + Math.sin(angle) * r).toFixed(1),
      lx: +(cx + Math.cos(angle) * (r + 24)).toFixed(1),
      ly: +(cy + Math.sin(angle) * (r + 18)).toFixed(1),
    };
  });
  const rings = [1, 0.66, 0.36].map(scale => axes.map((_, i) => {
    const angle = (-Math.PI / 2) + (i * Math.PI * 2) / axes.length;
    return `${(cx + Math.cos(angle) * r * scale).toFixed(1)},${(cy + Math.sin(angle) * r * scale).toFixed(1)}`;
  }).join(' '));
  return { size, cx, cy, points, rings, polygon: points.map(p => `${p.x},${p.y}`).join(' ') };
}

export const TEXT_MODEL_PRESETS = [
  { id: 'deepseek', name: 'DeepSeek', models: ['deepseek-flash', 'deepseek-v4-pro', 'deepseek-chat', 'deepseek-reasoner'] },
  { id: 'openai', name: 'OpenAI', models: ['gpt-6.2-sol', 'gpt-6.2-astra', 'gpt-6.1-terra', 'gpt-6.1-sol', 'gpt-6-luna'] },
  { id: 'anthropic', name: 'Claude', models: ['claude-opus-5-5', 'claude-sonnet-5-5', 'claude-fable-5-2', 'claude-haiku-5-5'] },
  { id: 'google', name: 'Gemini', models: ['gemini-4-carbon', 'gemini-4-hydrogen', 'gemini-4-argon', 'gemini-3.5-flash-lite'] },
  { id: 'qwen', name: '通义 Qwen', models: ['qwen3-max', 'qwen3-235b-a22b', 'qwen-plus'] },
  { id: 'openrouter', name: 'OpenRouter', models: ['openai/gpt-6.2-sol', 'anthropic/claude-opus-5-5', 'google/gemini-4-carbon', 'deepseek/deepseek-v4-pro'] },
];

export const IMAGE_ENDPOINT_PRESETS = [
  { id: 'google', name: 'Google AI (Gemini Image)', baseUrl: 'https://generativelanguage.googleapis.com/v1beta', models: ['gemini-3-pro-image', 'gemini-3.1-flash-image', 'gemini-nano-banana-2.1'], size: '1024x1536', quality: 'auto' },
  { id: 'openai', name: 'OpenAI (GPT Image)', baseUrl: 'https://api.openai.com/v1', models: ['gpt-image-2.6-sunburst', 'gpt-image-2.6-flare', 'gpt-image-2.5-sunburst', 'gpt-image-1.5'], size: '1024x1536', quality: 'auto' },
  { id: 'siliconflow', name: '硅基流动', baseUrl: 'https://api.siliconflow.cn/v1', models: ['black-forest-labs/FLUX.1-pro', 'black-forest-labs/FLUX.1-schnell', 'Kwai-Kolors/Kolors', 'Qwen/Qwen-Image'], size: '1024x1536', quality: 'auto' },
  { id: 'bigmodel', name: '智谱 BigModel', baseUrl: 'https://open.bigmodel.cn/api/paas/v4', models: ['cogview-4-250304', 'cogview-3-plus'], size: '1024x1536', quality: 'auto' },
  { id: 'ark', name: '火山豆包 Ark', baseUrl: 'https://ark.cn-beijing.volces.com/api/v3', models: ['doubao-seedream-3-0-t2i-250415'], size: '1024x1536', quality: 'auto' },
  { id: 'dashscope', name: '阿里百炼', baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1', models: ['wanx2.1-t2i-turbo', 'qwen-image'], size: '1024x1536', quality: 'auto' },
  { id: 'custom', name: '自定义', baseUrl: '', models: [], size: '1024x1536', quality: 'auto' },
];

export const AGENT_PROVIDER_TEMPLATES = [
  {
    kind: 'codex',
    name: 'Codex',
    executable: 'codex',
    homeDir: '~/.codex',
    isolatedHomeDir: '',
    launchArgs: '',
    apiBaseUrl: '',
    envText: '',
    models: ['gpt-6.2-sol', 'gpt-6.2-astra', 'gpt-6.1-terra', 'gpt-6.1-sol', 'gpt-6-luna'],
  },
  {
    kind: 'claude',
    name: 'Claude',
    executable: 'claude',
    homeDir: '~/.claude',
    isolatedHomeDir: '',
    launchArgs: '',
    apiBaseUrl: '',
    envText: '',
    models: ['claude-opus-5-5', 'claude-sonnet-5-5', 'claude-fable-5-2', 'claude-haiku-5-5'],
  },
  {
    kind: 'gemini',
    name: 'Google AI · Gemini',
    executable: 'gemini',
    homeDir: '~/.gemini',
    isolatedHomeDir: '',
    launchArgs: '',
    apiBaseUrl: 'https://generativelanguage.googleapis.com/v1beta',
    envText: '',
    models: ['gemini-4-carbon', 'gemini-4-hydrogen', 'gemini-4-argon', 'gemini-3.5-flash-lite'],
  },
  {
    kind: 'antigravity',
    name: 'Google Antigravity (AI Pro)',
    executable: 'agy',
    homeDir: '~/.gemini/antigravity-cli',
    isolatedHomeDir: '',
    launchArgs: '',
    apiBaseUrl: '',
    envText: '',
    models: ['gemini-4-neon-high', 'gemini-4-carbon-high', 'gemini-4-hydrogen-high', 'claude-sonnet-5-5-high'],
  },
  {
    kind: 'custom-api',
    name: '自定义 API 端点',
    executable: '',
    homeDir: '',
    isolatedHomeDir: '',
    launchArgs: '',
    apiBaseUrl: 'https://api.openai.com/v1',
    envText: '',
    models: ['gpt-6.2-sol', 'deepseek-flash'],
  },
];

export const LAYOUT_GROUPS = {
  hero: ['cover', 'editorial', 'quote', 'cards'],
  logic: ['steps', 'flow', 'timeline', 'comparison'],
  data: ['bar', 'trend', 'donut', 'stat', 'table'],
};

export const AI_ART_BOOSTERS = [
  { id: 'editorial', labelKey: 'aiBooster_editorial', snippet: '大师级杂志棚拍柔光，自然漫射高光与温润阴影层次' },
  { id: 'film', labelKey: 'aiBooster_film', snippet: '35mm 胶片光学景深，细腻银盐颗粒与克制高级色调' },
  { id: 'minimal', labelKey: 'aiBooster_minimal', snippet: '三分之一呼吸感留白，极简几何台面静物构图，严禁杂乱背景' },
  { id: 'arch', labelKey: 'aiBooster_arch', snippet: '微距真实材质肌理（特种棉纸、拉丝金属、温润陶瓷）' },
  { id: 'iso', labelKey: 'aiBooster_iso', snippet: '高定编辑部等距几何图解，结构清晰利落' },
];

export const MODEL_COMBO_PRESETS = [
  { id: 'freeLocal', text: { provider: '', model: '' }, image: null },
  { id: 'deepseekSilicon', text: { provider: 'deepseek', model: 'deepseek-flash' }, image: { baseUrl: 'https://api.siliconflow.cn/v1', model: 'black-forest-labs/FLUX.1-pro', size: '1024x1536', quality: 'auto' } },
  { id: 'reasonerOpenai', text: { provider: 'deepseek', model: 'deepseek-v4-pro' }, image: { baseUrl: 'https://api.openai.com/v1', model: 'gpt-image-2.6-sunburst', size: '1024x1536', quality: 'auto' } },
  { id: 'flagshipMix', text: { provider: 'anthropic', model: 'claude-sonnet-5-5' }, image: { baseUrl: 'https://generativelanguage.googleapis.com/v1beta', model: 'gemini-3-pro-image', size: '1024x1536', quality: 'auto' } },
];

export function matchImageEndpointPreset(baseUrl) {
  const norm = normalizedImageEndpoint(baseUrl || '');
  if (/generativelanguage\.googleapis\.com/i.test(norm)) return 'google';
  return IMAGE_ENDPOINT_PRESETS.find(item => item.baseUrl && normalizedImageEndpoint(item.baseUrl) === norm)?.id || 'custom';
}

export function mergeTextProviders(catalog) {
  const map = new Map();
  for (const preset of TEXT_MODEL_PRESETS) map.set(preset.id, { id: preset.id, name: preset.name, models: [...preset.models], registered: false, subscription: false });
  for (const prov of catalog?.providers || []) {
    const existing = map.get(prov.id);
    const ids = (prov.models || []).map(m => m.id).filter(Boolean);
    if (existing) {
      existing.registered = true;
      existing.subscription = !!prov.subscription;
      if (prov.kind) existing.kind = prov.kind;
      if (prov.name) existing.name = prov.name;
      existing.models = [...new Set([...ids, ...existing.models])];
    } else {
      map.set(prov.id, { id: prov.id, name: prov.name || prov.id, models: ids, registered: true, subscription: !!prov.subscription, ...(prov.kind ? { kind: prov.kind } : {}) });
    }
  }
  return Array.from(map.values());
}

export const ACCOUNT_STARTER_PRESETS = [
  { id: 'efficiency', platform: 'xiaohongshu', styleId: 'obsidian-gold', pillars: ['AI 工作流', '职场效率清单', '工具避坑对比', '周复盘模板'] },
  { id: 'lifestyle', platform: 'xiaohongshu', styleId: 'kinfolk-linen', pillars: ['25分钟快手晚餐', '独居省钱采购', '居家质感小物', '周末慢生活'] },
  { id: 'minimal', platform: 'xiaohongshu', styleId: 'swiss-grid', pillars: ['数字极简整理', '桌面改造清单', '效率App评测', '空间动线优化'] },
  { id: 'aesthetics', platform: 'xiaohongshu', styleId: 'celadon-ink', pillars: ['东方书房布置', '器物与茶席', '阅读笔记拆解', '静气日常'] },
];

export const WECHAT_ACCOUNT_STARTER_PRESETS = [
  { id: 'wc_tech', platform: 'wechat', styleId: 'cobalt-neon', pillars: ['AI 行业深度拆解', '商业产品复盘', '生产力工具横评', '组织与协作前沿'] },
  { id: 'wc_career', platform: 'wechat', styleId: 'obsidian-gold', pillars: ['方法论长文复盘', '团队管理与沟通', '职场跃迁决策树', '复盘框架手册'] },
  { id: 'wc_essay', platform: 'wechat', styleId: 'celadon-ink', pillars: ['深度书评与导读', '好文批判性对话', '人文观察随笔', '长期主义思考'] },
  { id: 'wc_research', platform: 'wechat', styleId: 'swiss-grid', pillars: ['万字专题研究', '产业链拆解报告', '经典案例对照', '信息源综述月报'] },
];

export function buildFixInstructionFromCheck(check, label) {
  if (!check) return '';
  const parts = [`请重点修改「${label || check.criterion}」这一项审稿意见：`];
  if (check.evidence) parts.push(`问题原文摘录：${check.evidence}`);
  if (check.fix) parts.push(`修改要求：${check.fix}`);
  parts.push('请保持其余已通过段落的优点不变，同步更新正文和对应图文页。');
  return parts.join('\n');
}

export function buildFixInstructionFromReport(report, labelOf = k => k) {
  const checks = (report?.editorial?.checks || []).filter(c => c.status !== 'pass' && (c.fix || c.evidence));
  const localIssues = (report?.local?.issues || []).filter(i => i.severity === 'block' || i.severity === 'warn');
  const lines = [];
  checks.forEach((check, idx) => {
    const title = labelOf(check.criterion);
    lines.push(`${idx + 1}. 【${title}】${check.fix || '请针对此维度优化表述'}${check.evidence ? `（原文参考：${check.evidence.slice(0, 120)}）` : ''}`);
  });
  localIssues.forEach(issue => {
    lines.push(`${lines.length + 1}. 【规则检查 · ${issue.field}】${issue.message}`);
  });
  if (!lines.length) return '';
  return `请严格按以下审稿修改建议逐项修订正文与图文页，保留其他已通过部分：\n${lines.join('\n')}`;
}

export function candidateDeltaMetrics(note, result) {
  if (!note || !result) return null;
  const bodyBefore = Array.from(String(note.body || '')).length;
  const bodyAfter = result.body !== undefined ? Array.from(String(result.body || '')).length : bodyBefore;
  const titleChanged = result.title !== undefined && result.title !== note.title;
  const beforePages = new Map((note.pages || []).map(p => [p.id, p]));
  const pages = Array.isArray(result.pages) ? result.pages : [];
  let pagesChanged = 0;
  for (const page of pages) {
    const old = beforePages.get(page.id);
    if (!old || old.heading !== page.heading || old.copy !== page.copy) pagesChanged++;
  }
  return {
    bodyBefore, bodyAfter, bodyDelta: bodyAfter - bodyBefore,
    titleChanged, pagesChanged, totalPages: pages.length,
    topicsChanged: Array.isArray(result.topics) && JSON.stringify(result.topics) !== JSON.stringify(note.topics || []),
  };
}

const TOPIC_KEYWORDS = [
  [/deepseek/i, 'DeepSeek'], [/claude/i, 'Claude'], [/chatgpt|gpt-?4|gpt-?5/i, 'ChatGPT'],
  [/kimi/i, 'Kimi'], [/perplexity/i, 'Perplexity'], [/notebooklm/i, 'NotebookLM'],
  [/notion/i, 'Notion'], [/obsidian/i, 'Obsidian'], [/flomo/i, 'Flomo'],
  [/秘塔/u, '秘塔AI搜索'], [/剪映/u, '剪映'], [/飞书/u, '飞书效率'], [/gamma/i, 'Gamma'],
  [/ai工具|人工智能|大模型/i, 'AI工具推荐'], [/工作流|自动化/u, 'AI工作流'],
  [/周报|复盘|汇报/u, '职场周报'], [/效率|省时|生产力/u, '效率提升'],
  [/清单|核对|步骤|教程/u, '实操干货'], [/对比|避坑|测评|选型/u, '工具避坑'],
  [/独居|晚餐|做饭|省钱/u, '独居生活'], [/书房|阅读|读书|笔记/u, '读书笔记'],
  [/极简|整理|收纳|桌面/u, '数字极简'], [/小红书|自媒体|起号/u, '自媒体运营'],
];

export function extractSuggestedTopics(note) {
  const text = [note?.title, note?.idea, note?.body].filter(Boolean).join('\n');
  if (!text.trim()) return [];
  const existing = new Set((note?.topics || []).map(t => String(t).trim().toLowerCase()));
  const out = [];
  for (const [re, tag] of TOPIC_KEYWORDS) {
    if (re.test(text) && !existing.has(tag.toLowerCase()) && !out.includes(tag)) out.push(tag);
    if (out.length >= 8) break;
  }
  return out;
}

export const STUDIO_SLASH_COMMANDS = [
  { cmd: '/style', args: '克莱因画廊', group: 'visual', descKey: 'cmdDesc_style' },
  { cmd: '/render', args: '', group: 'visual', descKey: 'cmdDesc_render' },
  { cmd: '/mode', args: '本地', group: 'visual', descKey: 'cmdDesc_mode' },
  { cmd: '/layout', args: '2 步骤', group: 'visual', descKey: 'cmdDesc_layout' },
  { cmd: '/fix', args: '', group: 'ai', descKey: 'cmdDesc_fix' },
  { cmd: '/review', args: '', group: 'ai', descKey: 'cmdDesc_review' },
  { cmd: '/check', args: '', group: 'note', descKey: 'cmdDesc_check' },
  { cmd: '/repurpose', args: '公众号', group: 'note', descKey: 'cmdDesc_repurpose' },
  { cmd: '/design', args: '', group: 'ai', descKey: 'cmdDesc_design' },
  { cmd: '/draft', args: '', group: 'ai', descKey: 'cmdDesc_draft' },
  { cmd: '/adopt', args: '', group: 'ai', descKey: 'cmdDesc_adopt' },
  { cmd: '/topics', args: '', group: 'ai', descKey: 'cmdDesc_topics' },
  { cmd: '/inspire', args: 'AI效率', group: 'ai', descKey: 'cmdDesc_inspire' },
  { cmd: '/hooks', args: '', group: 'ai', descKey: 'cmdDesc_hooks' },
  { cmd: '/deconstruct', args: '', group: 'ai', descKey: 'cmdDesc_deconstruct' },
  { cmd: '/series', args: '3', group: 'ai', descKey: 'cmdDesc_series' },
  { cmd: '/coverlab', args: '', group: 'visual', descKey: 'cmdDesc_coverlab' },
  { cmd: '/seo', args: '', group: 'note', descKey: 'cmdDesc_seo' },
  { cmd: '/comments', args: '', group: 'note', descKey: 'cmdDesc_comments' },
  { cmd: '/format', args: '', group: 'note', descKey: 'cmdDesc_format' },
  { cmd: '/split', args: '', group: 'note', descKey: 'cmdDesc_split' },
  { cmd: '/addpage', args: '', group: 'note', descKey: 'cmdDesc_addpage' },
  { cmd: '/delpage', args: '3', group: 'note', descKey: 'cmdDesc_delpage' },
  { cmd: '/tag', args: '#AI工具 #效率提升', group: 'note', descKey: 'cmdDesc_tag' },
  { cmd: '/undo', args: '', group: 'note', descKey: 'cmdDesc_undo' },
  { cmd: '/redo', args: '', group: 'note', descKey: 'cmdDesc_redo' },
  { cmd: '/duplicate', args: '', group: 'note', descKey: 'cmdDesc_duplicate' },
  { cmd: '/status', args: '待发布', group: 'note', descKey: 'cmdDesc_status' },
  { cmd: '/title', args: '', group: 'note', descKey: 'cmdDesc_title' },
  { cmd: '/account', args: '', group: 'note', descKey: 'cmdDesc_account' },
  { cmd: '/model', args: 'deepseek-reasoner', group: 'system', descKey: 'cmdDesc_model' },
  { cmd: '/preview', args: '手机', group: 'nav', descKey: 'cmdDesc_preview' },
  { cmd: '/goto', args: '设置', group: 'nav', descKey: 'cmdDesc_goto' },
  { cmd: '/copy', args: '', group: 'note', descKey: 'cmdDesc_copy' },
  { cmd: '/copyhtml', args: '', group: 'note', descKey: 'cmdDesc_copyhtml' },
  { cmd: '/pushdraft', args: '', group: 'note', descKey: 'cmdDesc_pushdraft' },
  { cmd: '/hot', args: '知乎', group: 'ai', descKey: 'cmdDesc_hot' },
  { cmd: '/human', args: '', group: 'ai', descKey: 'cmdDesc_human' },
  { cmd: '/convert', args: '', group: 'ai', descKey: 'cmdDesc_convert' },
  { cmd: '/platform', args: '公众号', group: 'system', descKey: 'cmdDesc_platform' },
  { cmd: '/export', args: '', group: 'note', descKey: 'cmdDesc_export' },
  { cmd: '/exportmd', args: '', group: 'note', descKey: 'cmdDesc_exportmd' },
  { cmd: '/clearruns', args: '', group: 'system', descKey: 'cmdDesc_clearruns' },
  { cmd: '/new', args: '', group: 'note', descKey: 'cmdDesc_new' },
  { cmd: '/delete', args: '', group: 'note', descKey: 'cmdDesc_delete' },
];

const STYLE_ALIASES = [
  ['apple-bento', /苹果白|极简白|bento|apple.?bento/i],
  ['apple-keynote', /深空黑|发布会|keynote|apple.?keynote/i],
  ['obsidian-gold', /曜石|黑金|obsidian/i],
  ['kinfolk-linen', /暖宣|亚麻|杂志风|纸质|kinfolk|linen/i],
  ['swiss-grid', /瑞士|极简|网格|swiss/i],
  ['celadon-ink', /宋韵|青瓷|东方|天青|celadon/i],
  ['cobalt-neon', /深海|电光|科技|赛博|cobalt|neon/i],
  ['bordeaux-velvet', /勃艮第|酒红|丝绒|夜曲|玫瑰|bordeaux|velvet/i],
  ['matcha-studio', /抹茶|森系|植萃|matcha/i],
  ['klein-gallery', /克莱因|画廊|蓝白|klein/i],
  ['monocle-olive', /松绿|摩登松绿|英伦|橄榄|monocle|olive/i],
  ['kyoto-washi', /京都|和纸|靛蓝|kyoto|washi/i],
  ['ft-salmon', /财经|粉纸|金融时报|鲑鱼|salmon|ft/i],
  ['ivory-champagne', /香槟白|高定香槟|象牙|静奢|ivory|champagne/i],
  ['slate-bauhaus', /包豪斯|石板|工业|bauhaus|slate/i],
  ['plum-noir', /紫檀|暗夜紫檀|午夜|plum|noir/i],
];

const LAYOUT_ALIASES = [
  ['cover', /封面|cover/i],
  ['bar', /柱状图|柱图|条形图|bar/i],
  ['trend', /折线|曲线|趋势|trend/i],
  ['donut', /环形|饼图|占比|份额|donut/i],
  ['flow', /因果|架构|链路|闭环|流向|flow/i],
  ['timeline', /时间线|演进|timeline/i],
  ['table', /对比表|表格|table/i],
  ['stat', /大数字|数字卡|结论卡|数字|stat/i],
  ['steps', /步骤|流程|时间轴|steps/i],
  ['comparison', /对比|比较|comparison/i],
  ['quote', /金句|引语|证言|quote/i],
  ['cards', /卡片|清单|cards|checklist/i],
  ['editorial', /杂志|正文|editorial/i],
  ['ai-svg', /手绘|svg|ai-svg/i],
];

const STATUS_ALIASES = [
  ['idea', /灵感|idea/i],
  ['writing', /创作中|草稿|writing/i],
  ['ready', /待发布|就绪|ready/i],
  ['uploaded', /已上传|草稿箱|uploaded/i],
  ['published', /已发布|published/i],
];

function matchStyleId(text) {
  for (const [id, re] of STYLE_ALIASES) if (re.test(text)) return id;
  return null;
}

function matchModelSelection(text, catalog) {
  if (/默认模型|系统默认|follow\s*default|default/i.test(text)) return { type: 'set-model', provider: '', model: '' };
  if (/零成本|免费极速/.test(text)) return { type: 'apply-combo', comboId: 'freeLocal' };
  if (/高性价比|国产流|硅基/.test(text)) return { type: 'apply-combo', comboId: 'deepseekSilicon' };
  if (/深度写稿|旗舰图/.test(text)) return { type: 'apply-combo', comboId: 'reasonerOpenai' };
  if (/跨厂|旗舰混搭/.test(text)) return { type: 'apply-combo', comboId: 'flagshipMix' };
  const slashPair = /([a-z0-9_-]+)\s*\/\s*([a-z0-9_.:/-]+)/i.exec(text);
  if (slashPair) return { type: 'set-model', provider: slashPair[1].toLowerCase(), model: slashPair[2] };
  const providers = mergeTextProviders(catalog);
  const low = text.toLowerCase();
  for (const prov of providers) {
    for (const m of prov.models) {
      if (low.includes(m.toLowerCase())) return { type: 'set-model', provider: prov.id, model: m };
    }
  }
  for (const prov of providers) {
    if (low.includes(prov.id.toLowerCase()) || low.includes(prov.name.toLowerCase())) {
      return { type: 'set-model', provider: prov.id, model: prov.models[0] || '' };
    }
  }
  return null;
}

export function parseStudioCommand(rawText, { note = null, accounts = [], catalog = null } = {}) {
  const text = String(rawText || '').trim();
  if (!text) return [];
  const actions = [];

  // 1. Explicit Slash Commands
  if (text.startsWith('/')) {
    const [rawCmd, ...restParts] = text.split(/\s+/);
    const cmd = rawCmd.toLowerCase();
    const arg = restParts.join(' ').trim();
    if (cmd === '/help') return [{ type: 'help' }];
    if (cmd === '/style') {
      const styleId = matchStyleId(arg);
      if (styleId) return [{ type: 'set-style', styleId }];
      return [{ type: 'error', message: '未识别的风格名，可选：苹果极简白、深空黑发布会、曜石黑金、杂志暖宣、瑞士极简、宋韵青瓷、深海电光、勃艮第夜曲、森系抹茶、克莱因画廊、摩登松绿、京都和纸、财经粉纸、香槟白、包豪斯、暗夜紫檀' }];
    }
    if (cmd === '/render' || cmd === '/compose') {
      const pageNum = parseInt(arg, 10);
      return [{ type: 'compose', pageIndex: Number.isFinite(pageNum) && pageNum >= 1 ? pageNum - 1 : null }];
    }
    if (cmd === '/mode') {
      const mode = /原生|native|ai整页/i.test(arg) ? 'native' : /插画|classic/i.test(arg) ? 'classic' : 'editorial';
      return [{ type: 'set-mode', mode }];
    }
    if (cmd === '/layout') {
      const pageNum = parseInt(restParts[0], 10);
      const layout = LAYOUT_ALIASES.find(([, re]) => re.test(arg))?.[0];
      if (!layout) return [{ type: 'error', message: '请指定版式：封面 / 柱状图 / 折线图 / 环形图 / 因果链 / 时间线 / 表格 / 大数字 / 步骤 / 对比 / 金句 / 卡片 / 杂志 / SVG' }];
      return [{ type: 'set-layout', pageIndex: Number.isFinite(pageNum) && pageNum >= 1 ? pageNum - 1 : null, layout }];
    }
    if (cmd === '/draft') return [{ type: 'stage', stage: 'draft' }];
    if (cmd === '/design') return [{ type: 'stage', stage: 'design' }];
    if (cmd === '/review') return [{ type: 'stage', stage: 'review' }];
    if (cmd === '/check' || cmd === '/compliance' || cmd === '/radar') return [{ type: 'compliance-check' }];
    if (cmd === '/script' || cmd === '/repurpose' || cmd === '/adapt') {
      const target = cmd === '/script' || /口播|视频|抖音|短视频|video/i.test(arg) ? 'video'
        : /即刻|微博|短动态|jike/i.test(arg) ? 'jike'
        : /知乎|问答|zhihu/i.test(arg) ? 'zhihu'
        : 'wechat';
      return [{ type: 'repurpose', platform: target }];
    }
    if (cmd === '/fix') return [{ type: 'fix-all' }];
    if (cmd === '/adopt') return [{ type: 'adopt' }];
    if (cmd === '/topics') return [{ type: 'topics', brief: arg }];
    if (cmd === '/inspire' || cmd === '/idea' || cmd === '/brainstorm') return [{ type: 'inspire', brief: arg }];
    if (cmd === '/hooks' || cmd === '/hook') return [{ type: 'brainstorm-hooks', style: arg }];
    if (cmd === '/deconstruct' || cmd === '/ref') {
      const urlMatch = arg.match(/https?:\/\/[^\s"'<>]+/i);
      if (cmd === '/ref' && urlMatch) return [{ type: 'fetch-reference', url: urlMatch[0] }];
      return [{ type: 'deconstruct', text: arg }];
    }
    if (cmd === '/series') {
      const n = parseInt(restParts[0], 10);
      const count = Number.isFinite(n) && n >= 2 && n <= 6 ? n : 3;
      const textBody = Number.isFinite(n) ? restParts.slice(1).join(' ').trim() : arg;
      return [{ type: 'series', count, text: textBody }];
    }
    if (cmd === '/coverlab' || cmd === '/cover') return [{ type: 'open-coverlab' }];
    if (cmd === '/seo') return [{ type: 'seo-audit' }];
    if (cmd === '/comments' || cmd === '/comment') return [{ type: 'comment-ops' }];
    if (cmd === '/format') return [{ type: 'format-body' }];
    if (cmd === '/split') return [{ type: 'split-pages' }];
    if (cmd === '/addpage') return [{ type: 'add-page' }];
    if (cmd === '/delpage') {
      const pageNum = parseInt(arg, 10);
      return [{ type: 'delete-page', pageIndex: Number.isFinite(pageNum) && pageNum >= 1 ? pageNum - 1 : null }];
    }
    if (cmd === '/status') {
      const status = STATUS_ALIASES.find(([, re]) => re.test(arg))?.[0];
      if (status) return [{ type: 'set-status', status }];
      return [{ type: 'error', message: '请指定状态：灵感 / 创作中 / 待发布 / 已发布' }];
    }
    if (cmd === '/title' && arg) return [{ type: 'set-title', title: arg }];
    if (cmd === '/account') {
      if (!arg || /通用|无账号|取消|清除/i.test(arg)) return [{ type: 'set-account', accountId: '' }];
      const found = accounts.find(a => a.name.toLowerCase().includes(arg.toLowerCase()));
      if (found) return [{ type: 'set-account', accountId: found.id, accountName: found.name }];
      return [{ type: 'error', message: `未找到包含「${arg}」的账号` }];
    }
    if (cmd === '/model') {
      const matched = matchModelSelection(arg, catalog);
      if (matched) return [matched];
      return [{ type: 'goto', tab: 'settings' }];
    }
    if (cmd === '/preview') {
      if (/发现|信息流|feed/i.test(arg)) return [{ type: 'set-preview', view: 'phone', phoneMode: 'feed' }];
      if (/手机|详情|phone/i.test(arg)) return [{ type: 'set-preview', view: 'phone', phoneMode: 'detail' }];
      if (/候选|ai|candidate/i.test(arg)) return [{ type: 'set-preview', view: 'candidate' }];
      return [{ type: 'set-preview', view: 'storyboard' }];
    }
    if (cmd === '/goto') {
      if (/灵感|选题|inspire|hub/i.test(arg)) return [{ type: 'goto', tab: 'inspire' }];
      if (/作品库|库|library/i.test(arg)) return [{ type: 'goto', tab: 'library' }];
      if (/账号|人设|account/i.test(arg)) return [{ type: 'goto', tab: 'accounts' }];
      if (/任务|task/i.test(arg)) return [{ type: 'goto', tab: 'tasks' }];
      if (/设置|模型|setting/i.test(arg)) return [{ type: 'goto', tab: 'settings' }];
      if (/正文|文案|text/i.test(arg)) return [{ type: 'goto', tab: 'create', step: 'text' }];
      if (/分镜|版式|design/i.test(arg)) return [{ type: 'goto', tab: 'create', step: 'design' }];
      if (/图片|生图|image/i.test(arg)) return [{ type: 'goto', tab: 'create', step: 'images' }];
      if (/审稿|发布|review/i.test(arg)) return [{ type: 'goto', tab: 'create', step: 'review' }];
      return [{ type: 'goto', tab: 'create' }];
    }
    if (cmd === '/copy') return [{ type: 'copy-post' }];
    if (cmd === '/copyhtml' || cmd === '/wxhtml' || cmd === '/html') return [{ type: 'copy-wechat-html' }];
    if (cmd === '/pushdraft' || cmd === '/push' || cmd === '/draftbox') return [{ type: 'push-wechat-draft' }];
    if (cmd === '/hot' || cmd === '/hotspot' || cmd === '/trends') return [{ type: 'fetch-hotspots', query: arg }];
    if (cmd === '/human' || cmd === '/deai') {
      return [{
        type: 'revise',
        instruction: `请按【爆款公众号写作标准 v2.0】彻底重写润色这篇稿件：1）清除所有初级 AI 官话（在当今时代/综上所述/双刃剑/赋能闭环）以及高阶装酷格言体（如「A是X产品，不是Y产品」「头衔可以给，签字权很难给」「前者靠…后者靠…」和满屏 10 字装深沉警句）；2）删掉正文中间打断阅读的法务免责括号（如「具体以公司公告为准」「此为假设情境」）和生硬的「画三栏/填空格/七步清单」作业感；3）换成懂行老友聊天般的自然大白话段落（每段 3–5 句把故事、场景和利益算盘讲透），紧扣主题本身不跑题，> 金句只留 1–2 句自然长出的；4）不编造未核实数字或假经历。${arg ? ` 额外要求：${arg}` : ''}`,
      }];
    }
    if (cmd === '/platform' || cmd === '/channel') {
      const target = /公众号|微信|wechat|mp/i.test(arg) ? 'wechat' : /小红书|xhs|red/i.test(arg) ? 'xiaohongshu' : '';
      return [{ type: 'set-platform', platform: target }];
    }
    if (cmd === '/convert' || cmd === '/towechat' || cmd === '/toxhs') {
      const target = cmd === '/towechat' || /公众号|微信|wechat/i.test(arg)
        ? 'wechat'
        : cmd === '/toxhs' || /小红书|连载|xhs/i.test(arg)
          ? 'xiaohongshu'
          : (note?.platform === 'wechat' ? 'xiaohongshu' : 'wechat');
      return [{ type: 'convert-platform', target }];
    }
    if (cmd === '/export') return [{ type: 'export-zip' }];
    if (cmd === '/exportmd' || cmd === '/md') return [{ type: 'export-md' }];
    if (cmd === '/undo') return [{ type: 'undo' }];
    if (cmd === '/redo') return [{ type: 'redo' }];
    if (cmd === '/duplicate' || cmd === '/clone') return [{ type: 'duplicate-note' }];
    if (cmd === '/clearruns') return [{ type: 'clear-runs' }];
    if (cmd === '/tag' || cmd === '/tags') {
      const tags = arg.split(/[\s,，#]+/).map(v => v.trim()).filter(Boolean);
      return tags.length ? [{ type: 'add-topics', topics: tags }] : [{ type: 'error', message: '请在 /tag 后输入话题，如 /tag #AI工具 #效率提升' }];
    }
    if (cmd === '/new') return [{ type: 'new-blank' }];
    if (cmd === '/delete') return [{ type: 'confirm-delete-note' }];
    return [{ type: 'revise', instruction: text }];
  }

  // 2. Natural-Language Omni-Control Detection (supports composite requests!)
  const negateImage = /(先)?(别|不要|不用|暂不|暂时不|先不)(出图|生图|配图|排版|渲染)/.test(text);
  const styleId = matchStyleId(text);
  if (styleId && /(换|改|切|用|套|变|风格|配色|模板|style)/i.test(text)) {
    actions.push({ type: 'set-style', styleId });
  }
  if (!negateImage && /(本地排版|重新排版|渲染全部|全部渲染|生成整套|出图|重新出图)/i.test(text) && !/原生|ai生图|付费/.test(text)) {
    const pageMatch = /第\s*(\d+)\s*页/.exec(text);
    actions.push({ type: 'compose', pageIndex: pageMatch ? parseInt(pageMatch[1], 10) - 1 : null });
  }
  if (/(切|换|改).*(本地排版|黑金信息图|免费排版)/.test(text)) actions.push({ type: 'set-mode', mode: 'editorial' });
  else if (/(切|换|改).*(原生整页|AI整页|ai原生)/i.test(text)) actions.push({ type: 'set-mode', mode: 'native' });
  else if (/(切|换|改).*(插画配字|插画模式)/.test(text)) actions.push({ type: 'set-mode', mode: 'classic' });

  const layoutMatch = /(?:第\s*(\d+)\s*页).*(封面|柱状图|柱图|条形图|折线|曲线|趋势|环形|饼图|占比|份额|因果|架构|链路|闭环|时间线|演进|对比表|表格|大数字|数字卡|结论卡|步骤|流程|时间轴|对比|比较|金句|引语|证言|卡片|清单|杂志|正文|手绘|svg)|(封面|柱状图|柱图|条形图|折线|曲线|趋势|环形|饼图|占比|份额|因果|架构|链路|闭环|时间线|演进|对比表|表格|大数字|数字卡|结论卡|步骤|流程|时间轴|对比|比较|金句|引语|证言|卡片|清单|杂志|正文|手绘|svg)版式/i.exec(text);
  if (layoutMatch && /(改|切|换|用|设)/.test(text)) {
    const layout = LAYOUT_ALIASES.find(([, re]) => re.test(layoutMatch[2] || layoutMatch[3]))?.[0];
    if (layout) actions.push({ type: 'set-layout', pageIndex: layoutMatch[1] ? parseInt(layoutMatch[1], 10) - 1 : null, layout });
  }

  const delPageMatch = /(删除|去掉|移除)第\s*(\d+)\s*页/.exec(text);
  if (delPageMatch) actions.push({ type: 'delete-page', pageIndex: parseInt(delPageMatch[2], 10) - 1 });
  if (/(新增|添加|加)一页|(加个|新建)(图页|分镜页)/.test(text)) actions.push({ type: 'add-page' });
  if (/(整理段落|优化分段|排一下段)/.test(text)) actions.push({ type: 'format-body' });
  if (/(按正文拆页|正文拆页|拆成分镜|拆成图页)/.test(text)) actions.push({ type: 'split-pages' });
  if (/(推送|同步|上传|发).{0,6}(公众号)?草稿箱/.test(text)) actions.push({ type: 'push-wechat-draft' });
  if (/(抓|看|刷|查|搜).{0,12}(热点|热搜|热榜|话题榜)/.test(text)) actions.push({ type: 'fetch-hotspots', query: '' });
  const nlUrlMatch = text.match(/https?:\/\/[^\s"'<>]+/i);
  if (nlUrlMatch && /(引用|参考|解析|抓取|根据.*链接|这篇文章|写公众号|写一篇)/i.test(text)) {
    actions.push({ type: 'fetch-reference', url: nlUrlMatch[0] });
  }

  if (/(删除|删掉)(这篇|当前)?笔记/.test(text)) actions.push({ type: 'confirm-delete-note' });
  if (/(复制|克隆)(这篇|当前)?笔记|创建副本/.test(text)) actions.push({ type: 'duplicate-note' });
  if (/^(撤销|撤回|撤回上一步|undo)$/i.test(text)) actions.push({ type: 'undo' });
  if (/^(重做|恢复上一步|redo)$/i.test(text)) actions.push({ type: 'redo' });
  if (/(清理|清空)(已完成|历史)?(任务|记录)/.test(text)) actions.push({ type: 'clear-runs' });
  const addTagMatch = /(?:添加|加上|新增)(?:话题|标签)[：:\s]*(.+)$/.exec(text);
  if (addTagMatch) {
    const tags = addTagMatch[1].split(/[\s,，、#]+/).map(v => v.trim()).filter(Boolean);
    if (tags.length) actions.push({ type: 'add-topics', topics: tags });
  }
  if (/(新建空白笔记|新建一篇笔记|空白笔记)/.test(text)) actions.push({ type: 'new-blank' });
  if (/(切到|切换到|换到|进入|打开)\s*(微信公众号|公众号|wechat)/i.test(text) && !/(转成|改成|改写|适配)/.test(text)) {
    actions.push({ type: 'set-platform', platform: 'wechat' });
  } else if (/(切到|切换到|换到|进入|打开)\s*(小红书|xhs)/i.test(text) && !/(转成|改成|改写|适配|拆成)/.test(text)) {
    actions.push({ type: 'set-platform', platform: 'xiaohongshu' });
  }
  if (/(复制|拷贝).*(微信富文本|公众号排版|公众号富文本|微信排版|富文本)/i.test(text)) actions.push({ type: 'copy-wechat-html' });
  else if (/(复制全文|一键复制|复制笔记|复制文案)/.test(text)) actions.push({ type: 'copy-post' });
  if (/(一键)?(转为|扩写为|升级为).*(公众号深度长文|公众号长文)/.test(text) && note && note.platform !== 'wechat') {
    actions.push({ type: 'convert-platform', target: 'wechat' });
  } else if (/(一键)?(拆成|拆为|转为|转成).*(小红书连载|小红书系列|小红书图文)/.test(text) && note && note.platform === 'wechat') {
    actions.push({ type: 'convert-platform', target: 'xiaohongshu' });
  }
  if (/(导出|下载)\s*(zip|发布包|压缩包)/i.test(text)) actions.push({ type: 'export-zip' });
  if (/(导出|下载)\s*(markdown|md|文稿)/i.test(text)) actions.push({ type: 'export-md' });
  if (/(采纳|应用)(这个|最新|当前)?(版本|候选|结果)/.test(text)) actions.push({ type: 'adopt' });

  const titleMatch = /(?:把)?标题(?:改|换|设)(?:成|为)[「“"'：:\s]*([^」”"'\n]{2,60})/.exec(text);
  if (titleMatch) actions.push({ type: 'set-title', title: titleMatch[1].trim() });

  const statusMatch = /(?:状态)?(?:改|切|设)(?:成|为).*(灵感|创作中|待发布|已发布)/.exec(text);
  if (statusMatch) {
    const st = STATUS_ALIASES.find(([, re]) => re.test(statusMatch[1]))?.[0];
    if (st) actions.push({ type: 'set-status', status: st });
  }

  if (/(绑定|切换|换到|改用).*账号/.test(text)) {
    if (/通用|无账号|取消|解绑/.test(text)) actions.push({ type: 'set-account', accountId: '' });
    else {
      const found = accounts.find(a => text.includes(a.name) || a.name.split(/[·\s]+/).some(part => part.length >= 2 && text.includes(part)));
      if (found) actions.push({ type: 'set-account', accountId: found.id, accountName: found.name });
    }
  }

  if (/(模型|搭配|切换.*deepseek|切换.*claude|切换.*gpt|切换.*gemini|切换.*qwen)/i.test(text) && /(换|切|改|用|设)/.test(text)) {
    const m = matchModelSelection(text, catalog);
    if (m) actions.push(m);
  }

  if (/(发现页|信息流预览)/.test(text)) actions.push({ type: 'set-preview', view: 'phone', phoneMode: 'feed' });
  else if (/(手机预览|详情预览)/.test(text)) actions.push({ type: 'set-preview', view: 'phone', phoneMode: 'detail' });
  else if (/(分镜总览|分镜预览)/.test(text)) actions.push({ type: 'set-preview', view: 'storyboard' });
  else if (/(看|打开|切到).*(AI\s*候选|审稿报告|候选结果)/i.test(text)) actions.push({ type: 'set-preview', view: 'candidate' });

  const zoomMatch = /(放大|大图|查看)第\s*(\d+)\s*页/.exec(text);
  if (zoomMatch) actions.push({ type: 'zoom-page', pageIndex: parseInt(zoomMatch[2], 10) - 1 });

  if (/(打开|切到|前往|进入|去看).*(设置|模型配置)/.test(text)) actions.push({ type: 'goto', tab: 'settings' });
  else if (/(打开|切到|前往|进入|去看).*(灵感中心|选题池|选题库)/.test(text)) actions.push({ type: 'goto', tab: 'inspire' });
  else if (/(打开|切到|前往|进入|去看).*(账号|人设)/.test(text)) actions.push({ type: 'goto', tab: 'accounts' });
  else if (/(打开|切到|前往|进入|去看).*(作品库|所有笔记)/.test(text)) actions.push({ type: 'goto', tab: 'library' });
  else if (/(打开|切到|前往|进入|去看).*(任务|进度)/.test(text)) actions.push({ type: 'goto', tab: 'tasks' });
  else if (/(切到|打开).*(分镜|版式)(步骤|页|编辑)/.test(text)) actions.push({ type: 'goto', tab: 'create', step: 'design' });
  else if (/(切到|打开).*(图片|导出)(步骤|页)/.test(text)) actions.push({ type: 'goto', tab: 'create', step: 'images' });
  else if (/(切到|打开).*(审稿|发布)(步骤|页)/.test(text)) actions.push({ type: 'goto', tab: 'create', step: 'review' });

  if (/(按.*审稿建议|按.*修改建议|修复.*审稿|一键.*审稿|按建议改)/.test(text)) actions.push({ type: 'fix-all' });
  else if (/(敏感词|违禁词|合规检查|发前自查|限流检查|合规扫描)/.test(text)) actions.push({ type: 'compliance-check' });
  else if (!actions.some(a => a.type === 'convert-platform') && /(转成|改成|适配|改写为|生成).*(公众号|长文|即刻|微博|知乎|口播|视频号|抖音)/.test(text) && note) {
    const platform = /口播|视频|抖音/i.test(text) ? 'video' : /即刻|微博/i.test(text) ? 'jike' : /知乎/i.test(text) ? 'zhihu' : 'wechat';
    actions.push({ type: 'repurpose', platform });
  }
  else if (/^(帮我)?(AI\s*)?(审稿|检查一下|审核|审一下)$/i.test(text) || /(做一次|运行|开始)审稿/.test(text)) actions.push({ type: 'stage', stage: 'review' });
  else if (/^(帮我)?(AI\s*)?(重新设计分镜|设计整组图片|设计分镜)$/i.test(text)) actions.push({ type: 'stage', stage: 'design' });
  else if (/^(帮我)?(AI\s*)?(重写正文|重写这篇|重新写稿)$/i.test(text)) actions.push({ type: 'stage', stage: 'draft' });
  else if (/^(帮我)?(想几个|生成|找)(选题|灵感)/.test(text) || /(给我.*灵感|没灵感|头脑风暴|发散.*创意|想点创意|给点灵感)/.test(text)) actions.push({ type: 'inspire', brief: text });
  else if (/(拆解对标|对标拆解|拆解结构|结构拆解)/.test(text)) actions.push({ type: 'deconstruct', text });
  else if (/(长文拆连载|拆成连载|拆成\s*[2-6]\s*篇|生成连载系列)/.test(text)) {
    const m = /([2-6])\s*篇/.exec(text);
    actions.push({ type: 'series', count: m ? parseInt(m[1], 10) : 3, text });
  }
  else if (/(封面测图|3风格测图|三风格测图|封面对比|封面实验室)/.test(text)) actions.push({ type: 'open-coverlab' });
  else if (/(SEO体检|搜索词优化|搜索优化|标签金字塔|SEO检查)/i.test(text)) actions.push({ type: 'seo-audit' });
  else if (/(评论区运营|置顶评论|首评|互动问题|评论运营包)/.test(text)) actions.push({ type: 'comment-ops' });
  else if (/(爆款标题|标题创意|开头钩子|生成.*标题|多几个标题|换几个开头)/.test(text) && note) actions.push({ type: 'brainstorm-hooks', style: text });

  // If the user ALSO asked for prose/content editing alongside a control action, or didn't match any pure command, run AI revise!
  const hasProseRequest = /(开头|结尾|语气|口语|字数|精简|扩写|扩到|写到|重写|改写|改成|加个|加点|补充|润色|案例|干货|推荐|工具|具体|详细|丰富|标题更|更抓人|更自然|少说教|更实操|优化内容|修改正文|第\s*\d+\s*页.*(?:写|改|加|换|扩))/.test(text);
  if (!actions.length || (hasProseRequest && !actions.some(a => ['revise', 'stage', 'fix-all', 'topics'].includes(a.type)))) {
    if (note) actions.push({ type: 'revise', instruction: text });
    else if (!actions.length) actions.push({ type: 'create-and-run', brief: text });
  }
  return actions;
}

/* Open-Source Data Portability: Markdown Export/Import & Zero-Secret Workspace Backup */
export function noteToMarkdown(note, accountName = '') {
  if (!note) return '';
  const esc = v => String(v || '').replace(/"/g, '\\"').replace(/\r?\n/g, ' ').trim();
  const frontmatter = [
    '---',
    `title: "${esc(note.title || '未命名笔记')}"`,
    `status: "${esc(note.status || 'writing')}"`,
    `platform: "${esc(note.platform || 'xiaohongshu')}"`,
    ...(note.digest ? [`digest: "${esc(note.digest)}"`] : []),
    ...(note.author ? [`author: "${esc(note.author)}"`] : []),
    ...(accountName ? [`account: "${esc(accountName)}"`] : []),
    ...(note.design?.style ? [`style: "${esc(note.design.style)}"`] : []),
    ...(note.design?.wechatTheme ? [`wechatTheme: "${esc(note.design.wechatTheme)}"`] : []),
    ...(note.design?.textLayout ? [`textLayout: "${esc(note.design.textLayout)}"`] : []),
    ...(note.design?.wechatFont ? [`wechatFont: "${esc(note.design.wechatFont)}"`] : []),
    ...(note.design?.wechatColorTone ? [`wechatColorTone: "${esc(note.design.wechatColorTone)}"`] : []),
    ...(note.design?.wechatEmphasis ? [`wechatEmphasis: "${esc(note.design.wechatEmphasis)}"`] : []),
    ...(note.design?.wechatParagraph ? [`wechatParagraph: "${esc(note.design.wechatParagraph)}"`] : []),
    ...(note.topics?.length ? [`topics: [${note.topics.map(t => `"${esc(t)}"`).join(', ')}]`] : []),
    `updatedAt: "${esc(note.updatedAt || new Date().toISOString())}"`,
    '---',
  ].join('\n');
  const sections = [frontmatter, '', `# ${note.title || '未命名笔记'}`];
  if (note.idea?.trim()) sections.push('', `> ${note.idea.trim().replace(/\r?\n/g, '\n> ')}`);
  if (note.body?.trim()) sections.push('', note.body.trim());
  if (note.topics?.length) sections.push('', note.topics.map(t => '#' + String(t).replace(/^#+/, '')).join(' '));
  if (note.pages?.length) {
    sections.push('', '---', '', '## 图文分镜');
    note.pages.forEach((page, i) => {
      const tag = page.layout ? ` [${page.layout}]` : '';
      sections.push('', `### 第 ${i + 1} 页 · ${page.heading || `第 ${i + 1} 页`}${tag}`);
      if (page.copy?.trim()) sections.push('', page.copy.trim());
    });
  }
  return sections.join('\n') + '\n';
}

export function parseMarkdownImport(rawText, fallbackTitle = '导入笔记') {
  const input = String(rawText || '').replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').trim();
  if (!input) return null;
  let rest = input;
  const meta = {};
  const fm = /^---\n([\s\S]*?)\n---\n?/.exec(rest);
  if (fm) {
    rest = rest.slice(fm[0].length).trim();
    for (const line of fm[1].split('\n')) {
      const m = /^([a-zA-Z0-9_-]+)\s*:\s*(.*)$/.exec(line.trim());
      if (!m) continue;
      const [, key, rawVal] = m;
      const val = rawVal.trim();
      if (val.startsWith('[') && val.endsWith(']')) {
        meta[key] = val.slice(1, -1).split(',').map(s => s.trim().replace(/^["']|["']$/g, '')).filter(Boolean);
      } else {
        meta[key] = val.replace(/^["']|["']$/g, '');
      }
    }
  }
  let title = typeof meta.title === 'string' && meta.title.trim() ? meta.title.trim() : '';
  {
    const lines = rest.split('\n');
    let inFence = false;
    const h1Idx = lines.findIndex(line => {
      const t = line.trim();
      if (/^```/.test(t)) { inFence = !inFence; return false; }
      return !inFence && /^#\s+(.+)$/.test(line);
    });
    if (h1Idx >= 0) {
      const m = /^#\s+(.+)$/.exec(lines[h1Idx]);
      if (!title && m) title = m[1].trim();
      lines.splice(h1Idx, 1);
      rest = lines.join('\n').trim();
    }
  }

  let slidesSection = '';
  const slideDivider = /\n+---\n+##\s*(?:图文分镜|分镜|Slides?)(?:\s*$|\n)[\s\S]*$/im.exec(rest);
  if (slideDivider) {
    slidesSection = slideDivider[0];
    rest = rest.slice(0, slideDivider.index).trim();
  }

  let idea = '';
  const quoteMatch = /^>\s*(.+)(?:\n>\s*.+)*/.exec(rest);
  if (quoteMatch) {
    idea = quoteMatch[0].replace(/^>\s*/gm, '').trim();
    rest = rest.slice(quoteMatch[0].length).trim();
  }

  const foundTopics = Array.isArray(meta.topics) ? [...meta.topics] : [];
  const bodyLines = [];
  let inCodeFence = false;
  for (const line of rest.split('\n')) {
    const trimmed = line.trim();
    if (/^```/.test(trimmed)) {
      inCodeFence = !inCodeFence;
      bodyLines.push(line);
      continue;
    }
    if (!inCodeFence && trimmed && /^(?:#[\p{L}\p{N}_-]+(?:\s+|$))+$/u.test(trimmed)) {
      for (const m of trimmed.matchAll(/#([\p{L}\p{N}_-]+)/gu)) foundTopics.push(m[1]);
    } else {
      bodyLines.push(line);
    }
  }
  const body = bodyLines.join('\n').replace(/\n{3,}/g, '\n\n').trim().slice(0, 20000);
  const topics = [...new Set(foundTopics.map(t => String(t).replace(/^#+/, '').trim()).filter(Boolean))].slice(0, 30);

  if (!title) {
    const firstLine = body.split('\n').find(l => l.trim()) || fallbackTitle;
    title = firstLine.replace(/^[#>*\-\d.\s]+/, '').trim().slice(0, 48) || fallbackTitle;
  }

  const parsedPages = [];
  if (slidesSection) {
    const matches = [...slidesSection.matchAll(/^###\s+(.+)$/gm)];
    matches.forEach((m, idx) => {
      const start = m.index + m[0].length;
      const end = idx + 1 < matches.length ? matches[idx + 1].index : slidesSection.length;
      const rawHead = m[1].trim();
      const layoutTag = /\s*\[(cover|bar|trend|donut|flow|timeline|steps|comparison|cards|editorial|table|stat|quote|ai-svg)\]\s*$/i.exec(rawHead);
      const heading = rawHead.replace(/^第\s*\d+\s*页\s*[·:：-]?\s*/, '').replace(/\s*\[(cover|bar|trend|donut|flow|timeline|steps|comparison|cards|editorial|table|stat|quote|ai-svg)\]\s*$/i, '').trim() || `第 ${idx + 1} 页`;
      const copy = slidesSection.slice(start, end).trim().slice(0, 2000);
      const tag = layoutTag ? layoutTag[1].toLowerCase() : undefined;
      parsedPages.push({
        id: 'p' + (idx + 1),
        heading: heading.slice(0, 120),
        copy,
        ...(tag ? { layout: tag, template: tag } : {}),
      });
    });
  }
  const platform = meta.platform === 'wechat' ? 'wechat' : 'xiaohongshu';
  const digest = typeof meta.digest === 'string' && meta.digest.trim() ? meta.digest.trim().slice(0, 300) : undefined;
  const author = typeof meta.author === 'string' && meta.author.trim() ? meta.author.trim().slice(0, 80) : undefined;
  const pages = parsedPages.length >= 2 ? parsedPages.slice(0, 9) : splitBodyToPages({ platform, title, digest, body, pages: [] });
  const validStatus = ['idea', 'writing', 'ready', 'uploaded', 'published'].includes(meta.status) ? meta.status : 'writing';
  return {
    platform,
    title: title.slice(0, 120),
    ...(digest ? { digest } : {}),
    ...(author ? { author } : {}),
    idea: (idea || title).slice(0, 2000),
    body,
    topics,
    status: validStatus,
    pages,
  };
}

function portableFields(value, keys) {
  const output = {};
  for (const key of keys) {
    const v = value?.[key];
    if (['number', 'string', 'boolean'].includes(typeof v)) output[key] = v;
    else if (Array.isArray(v)) output[key] = v.filter(item => typeof item === 'string');
  }
  return output;
}
function portableMetrics(value) {
  return portableFields(value, ['views', 'ctr', 'likes', 'saves', 'comments', 'follows', 'openRate',
    'readThroughRate', 'shares', 'wowCount', 'highlights', 'memo', 'recordedAt']);
}

export function buildWorkspaceBackup(notes = [], accounts = []) {
  // Intentionally excludes settings, API endpoints, credentials, and binary assets.
  return {
    format: 'creator-studio-backup',
    version: '2.0',
    exportedAt: new Date().toISOString(),
    accounts: (accounts || []).map(a => ({
      ...(a.id || a.ref ? { ref: String(a.id || a.ref).slice(0, 120) } : {}),
      ...portableFields(a, ['wechatHeaderNote', 'wechatFooterNote']),
      ...(a.voiceDna ? { voiceDna: portableFields(a.voiceDna, ['summary','cadence','openingHabits','signaturePhrases','tabooTones','argumentStyle','sampleCount','avgSentenceLen','shortPunchRatio','promptRule','updatedAt']) } : {}),
      name: String(a.name || '').slice(0, 300),
      field: String(a.field || '').slice(0, 2000),
      audience: String(a.audience || '').slice(0, 4000),
      voice: String(a.voice || '').slice(0, 4000),
      visualStyle: String(a.visualStyle || '').slice(0, 4000),
      ...(a.signature ? { signature: String(a.signature).slice(0, 120) } : {}),
      ...(a.platform ? { platform: ['xiaohongshu', 'wechat', 'all'].includes(a.platform) ? a.platform : 'all' } : {}),
      pillars: Array.isArray(a.pillars) ? a.pillars.map(p => String(p).slice(0, 1000)).slice(0, 30) : [],
    })).filter(a => a.name),
    notes: (notes || []).map(n => ({
      ...(n.accountId || n.accountRef ? { accountRef: String(n.accountId || n.accountRef).slice(0, 120) } : {}),
      ...(n.sourceUrl ? { sourceUrl: String(n.sourceUrl).slice(0, 2048) } : {}),
      platform: n.platform === 'wechat' ? 'wechat' : 'xiaohongshu',
      title: String(n.title || '').slice(0, 500),
      ...(n.digest ? { digest: String(n.digest).slice(0, 600) } : {}),
      ...(n.author ? { author: String(n.author).slice(0, 120) } : {}),
      titles: Array.isArray(n.titles) ? n.titles.map(t => String(t).slice(0, 500)).slice(0, 20) : [],
      idea: String(n.idea || '').slice(0, 50000),
      body: String(n.body || '').slice(0, 200000),
      topics: Array.isArray(n.topics) ? n.topics.map(t => String(t).slice(0, 500)).slice(0, 200) : [],
      status: ['idea', 'writing', 'ready', 'uploaded', 'published'].includes(n.status) ? n.status : 'writing',
      ...(n.scheduledAt ? { scheduledAt: String(n.scheduledAt).slice(0, 40) } : {}),
      ...(n.metrics ? { metrics: portableMetrics(n.metrics) } : {}),
      ...(Array.isArray(n.metricsHistory) ? { metricsHistory: n.metricsHistory.slice(-90).map(portableMetrics) } : {}),
      design: n.design && typeof n.design === 'object' ? {
        ...portableFields(n.design, ['fontScale', 'align', 'showDecor']),
        style: String(n.design.style || '').slice(0, 2000),
        palette: (Array.isArray(n.design.palette) ? n.design.palette : String(n.design.palette || '').split(','))
          .map(color => String(color).trim().slice(0, 100)).filter(Boolean).slice(0, 12),
        template: String(n.design.template || '').slice(0, 120),
        ...(n.design.aspectRatio ? { aspectRatio: String(n.design.aspectRatio).slice(0, 20) } : {}),
        ...(n.design.wechatFigureRatio ? { wechatFigureRatio: String(n.design.wechatFigureRatio).slice(0, 16) } : {}),
        ...(n.design.brandMark ? { brandMark: String(n.design.brandMark).slice(0, 120) } : {}),
        ...(n.design.wechatTheme ? { wechatTheme: String(n.design.wechatTheme).slice(0, 60) } : {}),
        ...(n.design.textLayout ? { textLayout: String(n.design.textLayout).slice(0, 40) } : {}),
        ...(n.design.wechatFont ? { wechatFont: String(n.design.wechatFont).slice(0, 20) } : {}),
        ...(n.design.wechatColorTone ? { wechatColorTone: String(n.design.wechatColorTone).slice(0, 20) } : {}),
        ...(n.design.wechatEmphasis ? { wechatEmphasis: String(n.design.wechatEmphasis).slice(0, 20) } : {}),
        ...(n.design.wechatParagraph ? { wechatParagraph: String(n.design.wechatParagraph).slice(0, 20) } : {}),
        ...(['mixed', 'atmosphere', 'infographic'].includes(n.design.visualStrategy) ? { visualStrategy: n.design.visualStrategy } : {}),
      } : undefined,
      pages: Array.isArray(n.pages) ? n.pages.slice(0, 100).filter(p => p && typeof p === 'object').map((p, idx) => ({
        ...(p.photoCallout ? {photoCallout:portableFields(p.photoCallout,['x','y','w','h','label'])} : {}),
        ...portableFields(p, ['photoStyle', 'photoLabels', 'durationSec', 'cameraMove', 'narration', 'svgArt']),
        id: String(p.id || 'p' + (idx + 1)).slice(0, 100),
        heading: String(p.heading || '').slice(0, 500),
        copy: String(p.copy || '').slice(0, 20000),
        ...(p.template || p.layout ? { template: String(p.template || p.layout).slice(0, 100) } : {}),
        ...(p.imagePrompt ? { imagePrompt: String(p.imagePrompt).slice(0, 10000) } : {}),
        ...(VISUAL_ROLES.includes(p.role) ? { role: p.role } : {}),
        ...(p.caption ? { caption: String(p.caption).slice(0, 200) } : {}),
      })) : [],
      ...(Array.isArray(n.chatHistory) ? {
        chatHistory: n.chatHistory.filter(turn => typeof turn?.id === 'string' && turn.id
          && ['user', 'assistant'].includes(turn.role) && Number.isFinite(Date.parse(turn.createdAt))).slice(-60).map(turn => ({
          id: turn.id.slice(0, 120), role: turn.role, text: String(turn.text ?? '').slice(0, 20000),
          createdAt: new Date(turn.createdAt).toISOString(),
          ...(['discuss', 'draft', 'patch', 'patch-conflict', 'pages', 'status'].includes(turn.kind) ? { kind: turn.kind } : {}),
          ...(turn.truncated === true ? { truncated: true } : {}),
          ...(Array.isArray(turn.sources) ? { sources: turn.sources.filter(src => typeof src?.ok === 'boolean').slice(0, 10).map(src => ({
            ok: src.ok,
            ...(src.url ? { url: String(src.url).slice(0, 2048) } : {}),
            ...(src.title ? { title: String(src.title).slice(0, 300) } : {}),
            ...(src.error ? { error: String(src.error).slice(0, 500) } : {}),
          })) } : {}),
        })),
      } : {}),
    })),
  };
}

export function parseWorkspaceBackup(rawJson) {
  let parsed;
  try { parsed = typeof rawJson === 'string' ? JSON.parse(rawJson) : rawJson; }
  catch { return { ok: false, error: 'invalid-json' }; }
  if (!parsed || typeof parsed !== 'object' || parsed.format !== 'creator-studio-backup'
      || !['1.0','2.0'].includes(parsed.version) || ![parsed.notes, parsed.accounts].every(items =>
        Array.isArray(items) && items.every(item => item && typeof item === 'object' && !Array.isArray(item)))) {
    return { ok: false, error: 'invalid-format' };
  }
  const clean = buildWorkspaceBackup(Array.isArray(parsed.notes) ? parsed.notes : [], Array.isArray(parsed.accounts) ? parsed.accounts : []);
  clean.novels = Array.isArray(parsed.novels) ? parsed.novels.map(n=>({book:n?.book, rows:n?.rows})) : (parsed.novels ?? []);
  if (!Array.isArray(clean.novels) || clean.novels.some(n => !Array.isArray(n?.book?.chapters)
    || !Array.isArray(n.rows) || n.book.chapters.length !== n.rows.length)) return {ok:false,error:'invalid-novel'};
  if (parsed.extras !== undefined) {
    if (parsed.extras?.version !== 1) return {ok:false,error:'invalid-extras'};
    clean.extras = parsed.extras;
  }
  if (Array.isArray(parsed.shelves)) clean.shelves = parsed.shelves.filter(x => typeof x?.ref === 'string')
    .map(x => ({ref:x.ref, items:shelfItems(x.items)}));
  return { ok: true, backup: clean };
}

/* AI Inspiration & Creative Spark Engine */
export const INSPIRATION_TRACKS = ['all', 'ai', 'career', 'lifestyle', 'minimal', 'growth', 'consumer'];

export const INSPIRATION_MATRIX = {
  audiences: [
    '每天和方案/周报死磕的上班族',
    '刚开启独居生活的年轻租房党',
    '下班想搞副业但每天只有1小时的人',
    '信息过载、收藏夹吃灰的内容创作者',
    '预算有限但想提升质感的审美控',
    '刚入职 1–3 年想快速破局的职场新人',
    '经常需要跨部门汇报的运营与产品人',
    '想戒掉低效熬夜的自律探索者',
  ],
  angles: [
    { label: '反常识纠偏', recipe: 'explainer', hint: '先拆穿一个大家习以为常但其实低效的误区，再给清晰机制与替代做法' },
    { label: '3 步懒人 SOP', recipe: 'tutorial', hint: '压缩成 3 个可直接照做的步骤，写清每步输入、输出与核对标准' },
    { label: '真实取舍对比', recipe: 'comparison', hint: '按相同 4 个核心维度对比两种主流方案，明确各自适合谁与隐性代价' },
    { label: '发前自查清单', recipe: 'checklist', hint: '按场景分成 3 组可打勾的检查项，每项给出通过条件与停止边界' },
    { label: '私藏工具组合', recipe: 'tutorial', hint: '只保留 3–4 款真实可落地的公开工具，讲清各自职责分工与避坑边界' },
    { label: '极简低成本改造', recipe: 'checklist', hint: '不靠堆预算，用小改动撬动最大体验提升，给清顺序与验收标准' },
  ],
  domains: [
    { label: 'AI 提效工作流', styleId: 'obsidian-gold' },
    { label: '职场表达与汇报', styleId: 'klein-gallery' },
    { label: '居家与书房美学', styleId: 'celadon-ink' },
    { label: '独居饮食与日常', styleId: 'kinfolk-linen' },
    { label: '数字极简与整理', styleId: 'swiss-grid' },
    { label: '个人复盘与成长', styleId: 'matcha-studio' },
    { label: '副业与内容创作', styleId: 'cobalt-neon' },
    { label: '消费决策与避坑', styleId: 'bordeaux-velvet' },
  ],
};

export function buildRemixBrief({ audience, angle, domain }) {
  const angleObj = typeof angle === 'string'
    ? (INSPIRATION_MATRIX.angles.find(a => a.label === angle) || INSPIRATION_MATRIX.angles[0])
    : (angle || INSPIRATION_MATRIX.angles[0]);
  const domainObj = typeof domain === 'string'
    ? (INSPIRATION_MATRIX.domains.find(d => d.label === domain) || INSPIRATION_MATRIX.domains[0])
    : (domain || INSPIRATION_MATRIX.domains[0]);
  const aud = audience || INSPIRATION_MATRIX.audiences[0];
  return {
    audience: aud,
    angle: angleObj.label,
    domain: domainObj.label,
    recipe: angleObj.recipe,
    styleId: domainObj.styleId,
    brief: `面向「${aud}」，围绕「${domainObj.label}」用「${angleObj.label}」切角写一篇高收藏小红书图文：${angleObj.hint}。补充具体场景与实用工具/动作，不写空泛套话。`,
  };
}

export function rollCreativeSpark(prev = null) {
  const pick = (arr, exclude) => {
    const pool = exclude && arr.length > 1 ? arr.filter(item => (item.label || item) !== exclude) : arr;
    return pool[Math.floor(Math.random() * pool.length)];
  };
  return buildRemixBrief({
    audience: pick(INSPIRATION_MATRIX.audiences, prev?.audience),
    angle: pick(INSPIRATION_MATRIX.angles, prev?.angle),
    domain: pick(INSPIRATION_MATRIX.domains, prev?.domain),
  });
}

export const INSPIRATION_DECK = [
  { id: 'sp-1', track: 'ai', angle: '私藏工具组合', recipe: 'tutorial', styleId: 'obsidian-gold', title: '普通人删掉 90% AI 收藏，只留这 4 款够用一整年', brief: '面向普通上班族，按“写方案/查一手来源/读长文档/记会议”四个高频场景，拆解 DeepSeek、秘塔AI搜索、Kimi、飞书妙记的分工搭配、具体用法与隐私核对边界。' },
  { id: 'sp-2', track: 'ai', angle: '反常识纠偏', recipe: 'explainer', styleId: 'cobalt-neon', title: '为什么你给 AI 写很长提示词，结果还是像套话？', brief: '解释大模型输出“假大空”的 3 个结构原因（缺读者约束、缺反例边界、一次塞太多任务），并给出“背景+约束+反例+输出格式”4 行精简改写模板。' },
  { id: 'sp-3', track: 'ai', angle: '发前自查清单', recipe: 'checklist', styleId: 'klein-gallery', title: '把 AI 写的方案发群前，3 分钟防翻车核对清单', brief: '整理一份 3 步发前核对清单：拆硬数字与政策条款、溯源一手官方原文、给未核实内容标边界，附可直接照做的自查通过条件。' },
  { id: 'sp-4', track: 'career', angle: '3 步懒人 SOP', recipe: 'tutorial', styleId: 'klein-gallery', title: '周五下班前 15 分钟写完高分周报：别再记流水账', brief: '教职场新人把“做了哪些动作”改写成“推进了哪一步结果 + 阻塞卡点 + 下周需协调事项”，给清三栏结构与改写前后示例。' },
  { id: 'sp-5', track: 'career', angle: '真实取舍对比', recipe: 'comparison', styleId: 'swiss-grid', title: '跳槽选大厂螺丝钉还是小厂核心位？4 维取舍表', brief: '按“履历背书、业务闭环视野、隐性加班与试错容错、3 年后议价筹码”4 个一致维度对比大厂与小厂，帮工作 2–5 年的人按阶段做选择。' },
  { id: 'sp-6', track: 'career', angle: '反常识纠偏', recipe: 'explainer', styleId: 'obsidian-gold', title: '为什么汇报讲得越细，老板反而越不想听？', brief: '拆解向上汇报时“执行者视角”和“决策者视角”的信息错位，示范如何用“结论前置 → 风险边界 → 需要拍板项”重排 3 分钟口头汇报。' },
  { id: 'sp-7', track: 'lifestyle', angle: '3 步懒人 SOP', recipe: 'tutorial', styleId: 'kinfolk-linen', title: '下班只有 25 分钟：5 天不重样低预算一锅出晚餐', brief: '面向独居上班族，设计 5 顿洗锅最少、备菜 5 分钟的高蛋白省钱晚餐思路，并给出周末一次采购清单与保鲜收纳顺序。' },
  { id: 'sp-8', track: 'lifestyle', angle: '极简低成本改造', recipe: 'checklist', styleId: 'celadon-ink', title: '不砸墙不刷漆：出租屋书桌 3 处低成本静气改造', brief: '围绕“桌面留白比例、漫射主辅光源、垂直理线藏杂物”3 组动作改造出租屋书房角落，每组给出视觉验收标准与防踩坑边界。' },
  { id: 'sp-9', track: 'lifestyle', angle: '真实取舍对比', recipe: 'comparison', styleId: 'bordeaux-velvet', title: '租房选市中心老破小还是远郊新小区？通勤账本对比', brief: '按通勤时间折算、采光隔音、水电物业隐性费用、外卖与社交半径 4 个维度拆解两种租房方案的真实取舍，帮上班族按需求决策。' },
  { id: 'sp-10', track: 'minimal', angle: '发前自查清单', recipe: 'checklist', styleId: 'swiss-grid', title: '周末 2 小时桌面与云盘大扫除：重建数字文件秩序', brief: '把电脑桌面、下载目录、云盘和微信收藏分成 3 组清理，建立“收件箱 → 进行中 → 年度归档”四级目录命名规则与每周 10 分钟维护律。' },
  { id: 'sp-11', track: 'minimal', angle: '反常识纠偏', recipe: 'explainer', styleId: 'matcha-studio', title: '收藏了 800 篇干货还是没成长？你缺的不是资料', brief: '剖析“收藏等于学会”的认知错觉，给出一套“只留 3 个当前问题 → 24 小时内提炼 1 条行动 → 定期清零吃灰夹”的知识消化闭环。' },
  { id: 'sp-12', track: 'minimal', angle: '私藏工具组合', recipe: 'tutorial', styleId: 'matcha-studio', title: '不买昂贵会员：Obsidian + Flomo 搭个人轻量第二大脑', brief: '面向不想折腾复杂插件的普通人，示范如何用 Flomo 随手捕获碎片、每周日在 Obsidian 按主题整理成卡片，并写清两种工具的分工边界。' },
  { id: 'sp-13', track: 'growth', angle: '3 步懒人 SOP', recipe: 'tutorial', styleId: 'cobalt-neon', title: '每天只有下班 1 小时，如何稳定跑通小红书图文副业？', brief: '拆解周一至周日轻量内容流水线：碎片日攒选题、周中用结构化方法写稿、周末集中排版排期，避免三分钟热度断更。' },
  { id: 'sp-14', track: 'growth', angle: '发前自查清单', recipe: 'checklist', styleId: 'klein-gallery', title: '小红书笔记发出去没人看？发前必查的 6 项结构体检', brief: '按封面 2 行标题截断、前三行痛点锚点、段落手机阅读节奏、图页信息密度、可执行动作与边界诚实度 6 项做发布前逐项体检。' },
  { id: 'sp-15', track: 'growth', angle: '反常识纠偏', recipe: 'explainer', styleId: 'bordeaux-velvet', title: '为什么模仿爆款模板，发出来数据却很差？', brief: '解释盲目照搬标题外壳却丢失“具体读者情境”的根本问题，示范如何拆解对标笔记的底层结构骨架而不是抄表面句式。' },
  { id: 'sp-16', track: 'consumer', angle: '真实取舍对比', recipe: 'comparison', styleId: 'obsidian-gold', title: '居家办公买人体工学椅：千元档 vs 三千元档差在哪？', brief: '按腰托贴合调节、网布支撑耐久性、扶手联动、质保与试坐退换 4 个一致维度客观对比不同价位档，不虚构实测跑分，给出选椅核对清单。' },
  { id: 'sp-17', track: 'consumer', angle: '发前自查清单', recipe: 'checklist', styleId: 'kinfolk-linen', title: '大促下单前 5 问：帮自己省下 60% 冲动消费', brief: '设计一张下单前 60 秒自查清单（使用频率、收纳位置、替代品、单次成本、冷静 48 小时规则），有效过滤伪需求凑单。' },
  { id: 'sp-18', track: 'consumer', angle: '真实取舍对比', recipe: 'comparison', styleId: 'matcha-studio', title: '胶囊咖啡机 vs 半自动意式机 vs 挂耳：打工人晨间选哪款？', brief: '从早晨准备耗时、清洁维护精力、单杯耗材成本、风味自由度 4 个维度对比三种居家咖啡方案，帮不同作息的上班族对号入座。' },
];

/* Infinite Xiaohongshu Viral Content & Inspiration Center Engine */
export const XHS_CONTENT_FUNNELS = [
  { id: 'traffic', labelKey: 'funnel_traffic', descKey: 'funnelDesc_traffic', recipes: ['explainer', 'checklist'] },
  { id: 'save', labelKey: 'funnel_save', descKey: 'funnelDesc_save', recipes: ['tutorial', 'checklist'] },
  { id: 'search', labelKey: 'funnel_search', descKey: 'funnelDesc_search', recipes: ['comparison', 'tutorial'] },
  { id: 'trust', labelKey: 'funnel_trust', descKey: 'funnelDesc_trust', recipes: ['explainer', 'checklist'] },
];

export const XHS_HOTSPOT_ANGLES = [
  { id: 'xhs-guide', labelKey: 'xhsHotAngle_guide', recipe: 'tutorial', funnel: 'save', hint: '把热议事件背后普通人最需要的方法论，拆成 4–6 页一图看懂、可直接照做收藏的实操卡片' },
  { id: 'xhs-myth', labelKey: 'xhsHotAngle_myth', recipe: 'explainer', funnel: 'traffic', hint: '先拆穿围绕该热点最容易被带偏的 3 个误区，用大白话讲清底层逻辑与真实边界' },
  { id: 'xhs-compare', labelKey: 'xhsHotAngle_compare', recipe: 'comparison', funnel: 'search', hint: '围绕热议涉及的主流选项/方案，按 4 个一致维度做客观取舍对比表，绝不捏造实测数据' },
  { id: 'xhs-action', labelKey: 'xhsHotAngle_action', recipe: 'checklist', funnel: 'save', hint: '把热点趋势落到普通人今天下班就能照做的 3 步行动与自查清单，写清停止边界' },
];

function ideaBigrams(raw) {
  const cleaned = String(raw || '').toLowerCase().replace(/[^\u4e00-\u9fa5a-z0-9]+/g, ' ').trim();
  const out = new Set();
  for (const tok of cleaned.split(/\s+/)) {
    if (!tok) continue;
    if (/^[a-z0-9]+$/.test(tok)) {
      if (tok.length >= 2) out.add(tok);
    } else {
      const chars = Array.from(tok);
      for (let i = 0; i < chars.length - 1; i++) out.add(chars[i] + chars[i + 1]);
    }
  }
  return out;
}

export function findSimilarPublishedNote(title, notes = []) {
  const target = String(title || '').trim();
  if (!target || !Array.isArray(notes) || !notes.length) return null;
  const targetGrams = ideaBigrams(target);
  if (targetGrams.size < 2) return null;
  let best = null;
  for (const note of notes) {
    const nTitle = String(note?.title || '').trim();
    if (!nTitle) continue;
    if (nTitle === target) return { noteId: note.id, title: nTitle, score: 1 };
    const nGrams = ideaBigrams(nTitle);
    if (!nGrams.size) continue;
    let inter = 0;
    for (const g of targetGrams) if (nGrams.has(g)) inter++;
    const union = targetGrams.size + nGrams.size - inter;
    const jaccard = union > 0 ? inter / union : 0;
    const containment = inter / Math.min(targetGrams.size, nGrams.size);
    const score = Math.max(jaccard, containment * 0.72);
    if (score >= 0.36 && (!best || score > best.score)) {
      best = { noteId: note.id, title: nTitle, score: Number(score.toFixed(2)) };
    }
  }
  return best;
}

export function normalizeIdeaBankItem(raw = {}) {
  const nowIso = new Date().toISOString();
  const title = String(raw.title || '').trim().slice(0, 80);
  const brief = String(raw.brief || title).trim().slice(0, 2000);
  const funnel = ['traffic', 'save', 'search', 'trust'].includes(raw.funnel) ? raw.funnel : 'save';
  const source = ['ai', 'hotspot', 'matrix', 'deconstruct', 'repurpose', 'manual'].includes(raw.source) ? raw.source : 'manual';
  const status = ['queued', 'scheduled', 'used'].includes(raw.status) ? raw.status : 'queued';
  return {
    id: String(raw.id || `idea-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`),
    platform: raw.platform === 'wechat' ? 'wechat' : 'xiaohongshu',
    title: title || brief.slice(0, 24) || '未命名选题',
    brief,
    angle: String(raw.angle || '').trim().slice(0, 80),
    audience: String(raw.audience || '').trim().slice(0, 120),
    pillar: String(raw.pillar || '').trim().slice(0, 48),
    recipe: ['auto', 'tutorial', 'comparison', 'checklist', 'explainer'].includes(raw.recipe) ? raw.recipe : 'auto',
    styleId: String(raw.styleId || 'obsidian-gold').trim(),
    funnel,
    outline: Array.isArray(raw.outline) ? raw.outline.map(s => String(s || '').trim()).filter(Boolean).slice(0, 8) : [],
    source,
    sourceLabel: String(raw.sourceLabel || '').trim().slice(0, 40),
    materials: String(raw.materials || '').trim().slice(0, 4000),
    status,
    noteId: raw.noteId ? String(raw.noteId) : null,
    scheduledAt: String(raw.scheduledAt || '').trim().slice(0, 20),
    createdAt: raw.createdAt || nowIso,
    updatedAt: raw.updatedAt || nowIso,
  };
}

export function topicCardToIdeaItem(topic, extras = {}) {
  const outline = Array.isArray(topic?.outline) ? topic.outline.filter(Boolean) : [];
  const briefParts = [
    topic?.title ? `选题：${topic.title}` : '',
    topic?.audience ? `目标读者：${topic.audience}` : '',
    topic?.angle ? `切入视角：${topic.angle}` : '',
    topic?.reason ? `收藏价值：${topic.reason}` : '',
    outline.length ? `分镜脉络：${outline.join(' → ')}` : '',
  ].filter(Boolean);
  const angleText = String(topic?.angle || '');
  const inferredFunnel = /对比|横评|选型|工具|搜索|测评/.test(angleText + topic?.title) ? 'search'
    : /反常识|误区|为什么|打脸|真相|坑/.test(angleText + topic?.title) ? 'traffic'
      : /复盘|故事|经历|低成本|真实/.test(angleText + topic?.title) ? 'trust'
        : 'save';
  const inferredRecipe = /对比|vs|取舍/.test(angleText + topic?.title) ? 'comparison'
    : /清单|自查|核对|避坑/.test(angleText + topic?.title) ? 'checklist'
      : /为什么|误区|拆解|原理|逻辑/.test(angleText + topic?.title) ? 'explainer'
        : 'tutorial';
  return normalizeIdeaBankItem({
    platform: extras.platform || 'xiaohongshu',
    title: topic?.title || '',
    brief: extras.brief || briefParts.join('\n'),
    angle: topic?.angle || extras.angle || '',
    audience: topic?.audience || extras.audience || '',
    pillar: extras.pillar || '',
    recipe: extras.recipe && extras.recipe !== 'auto' ? extras.recipe : inferredRecipe,
    styleId: extras.styleId || 'obsidian-gold',
    funnel: extras.funnel || inferredFunnel,
    outline,
    source: extras.source || 'ai',
    sourceLabel: extras.sourceLabel || 'AI 爆款引擎',
    materials: extras.materials || '',
  });
}

export function computeIdeaBankMetrics(items = [], notes = [], account = null, { weeklyCadence = 3 } = {}) {
  const list = Array.isArray(items) ? items : [];
  const queued = list.filter(it => it.status === 'queued');
  const scheduled = list.filter(it => it.status === 'scheduled');
  const used = list.filter(it => it.status === 'used');
  const safeCadence = Math.max(1, Number(weeklyCadence) || 1);
  const runwayWeeks = Number(((queued.length + scheduled.length) / safeCadence).toFixed(1));
  const funnelBalance = { traffic: 0, save: 0, search: 0, trust: 0 };
  for (const it of [...queued, ...scheduled]) {
    if (Object.hasOwn(funnelBalance, it.funnel)) funnelBalance[it.funnel]++;
  }
  const rawPillars = Array.isArray(account?.pillars) ? account.pillars.map(p => String(p || '').trim()).filter(Boolean) : [];
  const pillarBalance = rawPillars.map(pillar => {
    const pLow = pillar.toLowerCase();
    const matchText = text => {
      const s = String(text || '').toLowerCase();
      if (s.includes(pLow)) return true;
      const tokens = pLow.split(/[\s/·、,，]+/).filter(t => t.length >= 2);
      return tokens.some(tok => s.includes(tok));
    };
    const queuedCount = [...queued, ...scheduled].filter(it => it.pillar === pillar || matchText(`${it.title} ${it.brief} ${it.angle}`)).length;
    const notesCount = (Array.isArray(notes) ? notes : []).filter(n => matchText(`${n.title} ${n.excerpt || ''}`)).length;
    return { pillar, queuedCount, notesCount, needMore: queuedCount === 0 };
  });
  return {
    total: list.length,
    queuedCount: queued.length,
    scheduledCount: scheduled.length,
    usedCount: used.length,
    runwayWeeks,
    funnelBalance,
    pillarBalance,
    starvingPillars: pillarBalance.filter(p => p.needMore).map(p => p.pillar),
  };
}

/**
 * Computes 5-axis SVG geometry for the Inspiration Center Strategy Radar:
 * 4 content funnels (traffic, save, search, trust) + 1 live hotspots signal axis.
 */
export function inspirationRadarGeometry(metrics = {}, hotspotInfo = {}, size = 236) {
  const safeSize = Math.max(120, Number(size) || 236);
  const funnelBalance = metrics?.funnelBalance || {};
  const funnelAxes = ['traffic', 'save', 'search', 'trust'];
  const funnelCounts = funnelAxes.map(id => Math.max(0, Number(funnelBalance[id]) || 0));
  const maxFunnel = Math.max(3, ...funnelCounts);
  const totalHot = Math.max(0, Number(hotspotInfo?.total) || 0);
  const relevantHot = Math.max(0, Number(hotspotInfo?.relevantCount) || 0);
  const axisIds = [...funnelAxes, 'hotspots'];
  const cx = safeSize / 2;
  const cy = safeSize / 2;
  const r = safeSize * 0.31;

  const axes = axisIds.map((id, index) => {
    const angle = (-Math.PI / 2) + (index * Math.PI * 2) / axisIds.length;
    const isHot = id === 'hotspots';
    const count = isHot ? totalHot : funnelCounts[index];
    const effective = isHot ? (relevantHot > 0 ? Math.max(totalHot, relevantHot * 2) : totalHot) : count;
    const target = isHot ? 12 : maxFunnel;
    const ratio = effective > 0 ? +(Math.min(1, effective / target)).toFixed(3) : 0;
    const plotScale = count > 0 ? Math.max(0.2, ratio) : 0.08;
    return {
      id,
      count,
      relevantCount: isHot ? relevantHot : 0,
      ratio,
      pct: Math.round(ratio * 100),
      x: +(cx + Math.cos(angle) * r * plotScale).toFixed(1),
      y: +(cy + Math.sin(angle) * r * plotScale).toFixed(1),
      ax: +(cx + Math.cos(angle) * r).toFixed(1),
      ay: +(cy + Math.sin(angle) * r).toFixed(1),
      lx: +(cx + Math.cos(angle) * (r + 22)).toFixed(1),
      ly: +(cy + Math.sin(angle) * (r + 17)).toFixed(1),
    };
  });

  const makePentagon = scale => axisIds.map((_, i) => {
    const angle = (-Math.PI / 2) + (i * Math.PI * 2) / axisIds.length;
    return `${(cx + Math.cos(angle) * r * scale).toFixed(1)},${(cy + Math.sin(angle) * r * scale).toFixed(1)}`;
  }).join(' ');

  const rings = [1, 0.75, 0.5, 0.25].map(makePentagon);
  const idealPolygon = makePentagon(0.78);
  const polygon = axes.map(a => `${a.x},${a.y}`).join(' ');

  let weakestFunnel = funnelAxes[0];
  let minCount = Infinity;
  for (let i = 0; i < funnelAxes.length; i++) {
    if (funnelCounts[i] < minCount) {
      minCount = funnelCounts[i];
      weakestFunnel = funnelAxes[i];
    }
  }
  const balancePct = Math.round((axes.slice(0, 4).reduce((sum, a) => sum + a.ratio, 0) / 4) * 100);

  return {
    size: safeSize,
    cx,
    cy,
    r,
    axes,
    rings,
    idealPolygon,
    polygon,
    weakestFunnel,
    balancePct,
  };
}

/**
 * Assesses a brief across 6 dimensions (platform, audience, structure, voice, visual, guardrails)
 * and appends only missing specifications idempotently.
 */
export function enhanceCreativeBrief(rawBrief, { platform = 'xiaohongshu', account = null, lang = 'zh' } = {}) {
  const base = String(rawBrief || '').trim();
  if (!base) return { text: '', enhanced: false, added: [] };
  if (/【创作规格】|Creative Spec:/i.test(base)) {
    return { text: base, enhanced: false, added: [] };
  }

  const isEn = lang === 'en';
  const isWeChat = platform === 'wechat';
  const checks = [
    { id: 'platform', re: /小红书|公众号|微信|图文|长文|xiaohongshu|wechat|carousel|essay|article/i },
    { id: 'audience', re: /面向|针对|受众|读者|人群|新手|上班族|audience|readers?|for\s+\w+/i },
    { id: 'structure', re: /结构|大纲|分镜|步骤|开头|结尾|对比|案例|structure|outline|sections?|steps?|hook/i },
    { id: 'voice', re: /语气|口吻|风格|人味|说人话|犀利|克制|专业|tone|voice|style/i },
    { id: 'visual', re: /配图|视觉|封面|留白|插画|摄影|色板|visual|cover|photo|illustration|palette/i },
    { id: 'guardrails', re: /避免|不要|禁止|具体|案例|真实|avoid|concrete|examples?|no\s+clich/i },
  ];
  const missing = checks.filter(c => !c.re.test(base)).map(c => c.id);
  if (missing.length <= 2 && base.length >= 160) {
    return { text: base, enhanced: false, added: [] };
  }

  const acctAud = String(account?.audience || '').trim();
  const acctField = String(account?.field || '').trim();
  const acctPillars = Array.isArray(account?.pillars) ? account.pillars.map(p => String(p || '').trim()).filter(Boolean).slice(0, 2) : [];
  const derivedAud = acctAud || (acctField ? (acctPillars.length ? `${acctField} (${acctPillars.join(' / ')})` : acctField) : '');
  const acctVoice = String(account?.voice || '').trim();
  const acctVis = String(account?.visualStyle || '').trim();

  const lines = [];
  if (isEn) {
    if (missing.includes('platform')) {
      lines.push(isWeChat
        ? '- Platform & Length: WeChat Official Account long-form essay (2,200–3,200 chars + cover & viewpoint figures)'
        : '- Platform & Length: Xiaohongshu 4–5 page high-save carousel (scroll-stopping cover + complementary visual cards)');
    }
    if (missing.includes('audience')) {
      lines.push(`- Target Audience: ${derivedAud || 'Busy practitioners looking for concrete, immediately usable takeaways'}`);
    }
    if (missing.includes('structure')) {
      lines.push(isWeChat
        ? '- Structure: Story/conflict hook in first 150 chars -> 3–4 progressive sections with real stakes -> memorable closing reflection'
        : '- Structure: 2-sentence pain/contrast hook -> real pitfall vs. better method -> scannable saveable takeaway -> natural discussion prompt');
    }
    if (missing.includes('voice')) {
      lines.push(`- Tone & Voice: ${acctVoice || 'Conversational, grounded human editor — zero textbook jargon or AI clichés'}`);
    }
    if (missing.includes('visual')) {
      lines.push(`- Visual Direction: ${acctVis || 'Tactile editorial photography or flat ink/risograph print art, 45–60% focal subject, >=12% clean margins'}`);
    }
    if (missing.includes('guardrails')) {
      lines.push('- Guardrails: Ground every point in concrete scenarios or real examples; stay 100% faithful to the core topic.');
    }
    return {
      text: `${base}\n\nCreative Spec:\n${lines.join('\n')}`.trimEnd(),
      enhanced: true,
      added: missing,
    };
  }

  if (missing.includes('platform')) {
    lines.push(isWeChat
      ? '- 载体篇幅：微信公众号深度长文（2200–3200 字，配头条封面与核心观点文内图）'
      : '- 载体篇幅：小红书 4–5 页高收藏图文（封面强钩子 + 错位互补信息卡）');
  }
  if (missing.includes('audience')) {
    lines.push(`- 目标读者：${derivedAud || '想少走弯路、看重真实细节与可落地判断标准的读者'}`);
  }
  if (missing.includes('structure')) {
    lines.push(isWeChat
      ? '- 内容结构：前 150 字故事/冲突切入 → 3–4 个递进章节（算清代价/因果/转折）→ 有余味的收尾'
      : '- 内容结构：前 2 句反差痛点钩子 → 真实踩坑 vs 正确替代做法 → 值得长按保存的浓缩卡 → 轻松互动收口');
  }
  if (missing.includes('voice')) {
    lines.push(`- 表达口吻：${acctVoice || '像懂行朋友聊天的真人白话，拒绝端架子黑话与 AI 套话'}`);
  }
  if (missing.includes('visual')) {
    lines.push(`- 视觉定调：${acctVis || '杂志级自然光实拍或纸面钢笔淡彩插画，45–60% 主视觉焦点 + >=12% 留白装裱边'}`);
  }
  if (missing.includes('guardrails')) {
    lines.push('- 质量底线：用具体生活/工作细节替代空泛形容词，100% 紧扣原核心主题不跑偏。');
  }
  return {
    text: `${base}\n\n【创作规格】\n${lines.join('\n')}`,
    enhanced: true,
    added: missing,
  };
}

/**
 * 1 Topic -> 8 Distinct Viral Xiaohongshu Angles spanning all 4 traffic funnels.
 */
export function explodeTopicToMatrix(seedTopic, { account = null, platform = 'xiaohongshu' } = {}) {
  const seed = String(seedTopic || '').trim();
  if (!seed) return [];
  const aud = String(account?.audience || '').trim() || '想少走弯路、立刻用起来的普通人';
  const shortSeed = Array.from(seed).slice(0, 10).join('');
  const templates = [
    {
      funnel: 'traffic', recipe: 'explainer', styleId: 'obsidian-gold', angle: '反常识纠偏',
      title: `关于「${shortSeed}」90%的人第一步就做反了`,
      brief: `面向「${aud}」，围绕「${seed}」写一篇反常识纠偏${platform === 'wechat' ? '公众号深度长文' : '小红书图文'}：先拆穿最常见但低效的 3 个习惯做法，用大白话讲清底层原因，再给出立刻能替换的正确动作与适用边界。`,
      outline: ['首屏反差痛点：为什么越努力越没效果', '误区 01：最常犯的底层错位', '误区 02：被忽略的隐性成本', '正确替代做法 + 1 分钟自检'],
    },
    {
      funnel: 'traffic', recipe: 'checklist', styleId: 'bordeaux-velvet', angle: '新手避坑指南',
      title: `${shortSeed}别交智商税！先避开这 4 个坑`,
      brief: `面向「${aud}」，总结新手接触「${seed}」时最容易踩的 4 个高频坑：逐条写清翻车场景、真实代价与绕坑判断标准，不虚构个案数据。`,
      outline: ['开篇：哪些投入最容易白花钱/白费时间', '坑 01–02：决策前的伪需求陷阱', '坑 03–04：执行中的半途而废节点', '防踩坑 4 条底线核对表'],
    },
    {
      funnel: 'save', recipe: 'tutorial', styleId: 'klein-gallery', angle: '3 步懒人 SOP',
      title: `${shortSeed}极简 3 步法：新手直接抄作业`,
      brief: `面向「${aud}」，把「${seed}」压缩成 3 个零废话的可执行步骤：每步写清输入准备、具体动作、完成验收标准与最省力小技巧，适合截图收藏反复照做。`,
      outline: ['总览：3 步把复杂流程压缩到 15 分钟', 'Step 1：启动前只准备这 2 件事', 'Step 2：核心执行动作与模板示例', 'Step 3：验收标准与每周维护节奏'],
    },
    {
      funnel: 'save', recipe: 'checklist', styleId: 'swiss-grid', angle: '一页通自查清单',
      title: `${shortSeed}发前/做前自查表，存下来直接对`,
      brief: `面向「${aud}」，围绕「${seed}」设计一张按阶段分组的高密度核对清单（准备项 / 执行项 / 翻车止损项），每项给明确通过条件，做成长尾高收藏工具卡。`,
      outline: ['为什么靠记忆总会漏关键步骤', '第一组：开始前必核对的 3 个前提', '第二组：执行中防跑偏的 3 个检查点', '第三组：收尾验收与停止边界'],
    },
    {
      funnel: 'search', recipe: 'comparison', styleId: 'cobalt-neon', angle: '真实取舍对比',
      title: `${shortSeed}主流方案怎么选？4 维客观对比`,
      brief: `面向正在搜索对比「${seed}」方案的「${aud}」，按“上手门槛、长期成本、适用场景、隐性短板”4 个一致维度客观横评主流路线，帮不同预算/阶段的人对号入座，绝不编造虚假跑分。`,
      outline: ['先给结论：不同人群直接对号入座', '4 维核心指标对照表（统一口径）', '方案 A 与方案 B 各自的真实短板', '选型决策树：30 秒定下来不纠结'],
    },
    {
      funnel: 'search', recipe: 'tutorial', styleId: 'obsidian-gold', angle: '私藏工具组合',
      title: `做${shortSeed}删繁就简，只留这 3 个工具够用`,
      brief: `面向「${aud}」，针对「${seed}」拆解 3–4 个真实公开工具/材料的极简分工组合：写清每个负责哪一环、如何衔接以及不适合谁，帮读者摆脱收藏焦虑。`,
      outline: ['为什么工具囤得越多反而越难开始', '工具组合分工图：各自只干一件事', '串联工作流示范（真实公开工具）', '免费替代方案与隐私/成本边界'],
    },
    {
      funnel: 'trust', recipe: 'checklist', styleId: 'celadon-ink', angle: '低成本轻改造',
      title: `不花大预算！${shortSeed} 3 处高性价比优化`,
      brief: `面向「${aud}」，讲清在「${seed}」里如何不堆预算、用 3 处小而准的微调撬动最大体感提升，给清改动顺序、预期效果边界与不建议盲目跟风的部分。`,
      outline: ['核心思路：80% 体验提升来自这 3 处', '微调 01：最先该动的高杠杆环节', '微调 02–03：低成本质感升级细节', '避雷清单：哪些溢价完全没必要买'],
    },
    {
      funnel: 'trust', recipe: 'explainer', styleId: 'kinfolk-linen', angle: '底层框架拆解',
      title: `彻底想通${shortSeed}：一套能用一整年的框架`,
      brief: `面向「${aud}」，把「${seed}」背后反复起作用的底层结构拆解成 3 层清晰心智模型，配具体生活/工作情境类比与边界说明，建立专业可信赖的账号人设。`,
      outline: ['现象切入：为什么零散技巧很快失效', '底层框架三要素拆解', '把框架套进日常场景的示范', '长期跑通的克制原则与边界'],
    },
  ];
  return templates.map((tpl, idx) => normalizeIdeaBankItem({
    id: `mx-${Date.now().toString(36)}-${idx}`,
    platform,
    title: tpl.title.slice(0, 26),
    brief: tpl.brief,
    angle: tpl.angle,
    audience: aud,
    pillar: seed.slice(0, 24),
    recipe: tpl.recipe,
    styleId: tpl.styleId,
    funnel: tpl.funnel,
    outline: tpl.outline,
    source: 'matrix',
    sourceLabel: `1→8 裂变 · ${shortSeed}`,
  }));
}

/**
 * Build an account-aware, anti-repeat infinite topic brainstorm prompt for `stage: 'topics'`.
 */
export function buildInfiniteXhsTopicPrompt({
  account = null,
  notes = [],
  ideaBank = [],
  focusPillar = '',
  focusFunnel = 'all',
  customSeed = '',
  batchIndex = 1,
  platform = 'xiaohongshu',
} = {}) {
  const isWc = platform === 'wechat';
  const avoidSet = new Set();
  const addAvoid = t => {
    const clean = String(t || '').trim();
    if (clean.length >= 4 && !/^(?:未命名|新笔记|空白)/.test(clean)) avoidSet.add(clean);
  };
  for (const n of (Array.isArray(notes) ? notes : []).slice(0, 24)) addAvoid(n?.title);
  for (const it of (Array.isArray(ideaBank) ? ideaBank : []).slice(0, 24)) addAvoid(it?.title);
  const avoidList = [...avoidSet].slice(0, 30);

  const funnelMap = {
    traffic: '泛流量拉新（反常识纠偏 / 强痛点避坑，最大化点击率）',
    save: '高收藏干货（3步懒人SOP / 一页通自查清单，最大化收藏率）',
    search: '精准搜索长尾（真实取舍对比 / 私藏工具组合，吃满搜索流量）',
    trust: '人设信任转化（低成本轻改造 / 底层框架拆解，提升关注转化）',
  };
  const funnelDirective = focusFunnel && focusFunnel !== 'all' && funnelMap[focusFunnel]
    ? `本次聚焦流量目标：${funnelMap[focusFunnel]}。`
    : '本次 6 条选题必须均衡覆盖 4 类流量结构：2 条泛流量拉新（反常识/避坑）+ 2 条高收藏干货（SOP/清单）+ 1 条精准搜索对比（取舍/工具组合）+ 1 条人设深拆解，严禁角度撞车！';

  const pillars = Array.isArray(account?.pillars) ? account.pillars.filter(Boolean) : [];
  const topicAnchor = customSeed.trim()
    || focusPillar.trim()
    || (pillars.length ? pillars[(Math.max(1, batchIndex) - 1) % pillars.length] : '')
    || account?.field
    || (isWc ? '深度商业观察与效率思考' : '高实用生活与效率干货');

  const brief = [
    `请为我的${isWc ? '微信公众号' : '小红书'}账号生成第 ${batchIndex} 批【6 条全新、绝不重复、高爆款潜力】的原创选题。`,
    `核心主题方向：${topicAnchor}`,
    account?.name ? `账号定位：${account.name}｜领域：${account.field || '综合'}｜受众：${account.audience || '普通人'}｜口吻：${account.voice || '真诚实用'}` : '',
    pillars.length ? `账号全部内容支柱：${pillars.join(' / ')}` : '',
    funnelDirective,
    isWc
      ? '每条标题控制在 14–32 字，有真实信息张力和点击欲，附清晰章节推进大纲。'
      : '每条标题严格控制在 20 字以内，有明确场景/数字/反差锚点，拒绝标题党空话和极限违禁词；每条附 4–5 页可直接开写的分镜大纲与诚实的收藏理由。',
  ].filter(Boolean).join('\n');

  const winning = account ? buildAccountWinningMemory(account, notes) : { summaryPrompt: '' };
  const materials = [
    winning.summaryPrompt,
    avoidList.length
      ? `【已写过 / 已在选题池中的旧选题（严格防重黑名单，严禁生成同题或换壳重复选题）】\n${avoidList.map((t, i) => `${i + 1}. ${t}`).join('\n')}`
      : '',
  ].filter(Boolean).join('\n\n').slice(0, 12000);

  const recipe = focusFunnel === 'search' ? 'comparison' : focusFunnel === 'save' ? 'tutorial' : focusFunnel === 'traffic' ? 'explainer' : 'auto';
  return { brief, materials, recipe };
}

/**
 * Turn 1-3 real-time multi-platform hotspots into a grounded Xiaohongshu creation brief.
 */
export function buildXhsFromHotspotsBrief(topics = [], { angle = 'xhs-guide', customNote = '', account = null, contextSnippets = [] } = {}) {
  const list = (Array.isArray(topics) ? topics : []).filter(t => t?.title).slice(0, 3);
  if (!list.length) return null;
  const angleObj = XHS_HOTSPOT_ANGLES.find(a => a.id === angle) || XHS_HOTSPOT_ANGLES[0];
  const titlesLine = list.map(t => `「${t.title}」`).join(' + ');
  const brief = [
    `借势全网实时热议话题 ${titlesLine}，写一篇高收藏、讲人话的小红书干货图文笔记。`,
    `爆款切入角度：【${angleObj.hint}】。`,
    account?.name ? `结合账号「${account.name}」（受众：${account.audience || '大众读者'}）的视角自然切入，不要像新闻通稿。` : '',
    customNote?.trim() ? `补充要求：${customNote.trim()}` : '',
    '要求：标题 <=20 字带明确痛点或反差锚点，首屏 3 行直入主题，4–6 页卡片每页只讲透一个可执行动作或对比点，严格以实时报道为准绝不编造数据。',
  ].filter(Boolean).join('\n');

  const snippetBlock = (Array.isArray(contextSnippets) ? contextSnippets : []).slice(0, 6).map((s, idx) =>
    `${idx + 1}. [${s.publishedAt || ''} ${s.source || '公开报道'}] ${s.title}${s.snippet ? `\n   摘要：${s.snippet}` : ''}`,
  ).join('\n');
  const materials = [
    '【选中的全网实时热榜话题】',
    ...list.map((t, i) => `${i + 1}. [${t.sourceLabel || t.source}] ${t.title}${t.heat ? `（热度 ${t.heat}）` : ''}${t.summary ? `\n   背景：${t.summary}` : ''}`),
    snippetBlock ? `\n【实时联网新闻报道素材】\n${snippetBlock}` : '',
  ].filter(Boolean).join('\n').slice(0, 12000);

  return {
    title: Array.from(list[0].title).slice(0, 20).join(''),
    brief,
    materials,
    recipe: angleObj.recipe,
    funnel: angleObj.funnel,
    angle: angleObj.id,
    pageCount: 5,
  };
}

/**
 * Generate concrete derivative / sequel / remake / anti-pitfall ideas from the user's existing notes.
 */
export function buildNoteMultiplicationIdeas(notes = [], { platform = 'xiaohongshu', limit = 8 } = {}) {
  const list = (Array.isArray(notes) ? notes : [])
    .filter(n => (n.platform || 'xiaohongshu') === platform && String(n.title || '').trim().length >= 3);
  if (!list.length) return [];

  const scored = list.map(n => {
    const m = n.metrics || {};
    const views = Number(m.views) || 0;
    const ctr = Number(m.ctr) || 0;
    const saves = Number(m.saves) || 0;
    const likes = Number(m.likes) || 0;
    const hasMetrics = views > 0 || ctr > 0 || saves > 0 || likes > 0;
    const isLowCtr = hasMetrics && ctr > 0 && ctr < 5;
    const isWinner = hasMetrics && (saves >= 30 || ctr >= 8 || (likes > 0 && saves / likes >= 1.2));
    const priority = (isWinner ? 500 : 0) + (isLowCtr ? 300 : 0) + saves * 2 + likes + (n.status === 'published' ? 80 : 0);
    return { note: n, hasMetrics, isLowCtr, isWinner, views, ctr, saves, likes, priority };
  }).sort((a, b) => b.priority - a.priority || String(b.note.updatedAt || '').localeCompare(String(a.note.updatedAt || '')));

  return scored.slice(0, limit).map(entry => {
    const n = entry.note;
    const shortTitle = Array.from(n.title.trim()).slice(0, 12).join('');
    const derivatives = [
      normalizeIdeaBankItem({
        id: `drv-seq-${n.id.slice(0, 8)}`,
        platform,
        title: `${shortTitle}进阶篇 Vol.2`,
        brief: buildDerivativeBrief(n, 'sequel'),
        angle: '爆款续篇 Vol.2',
        recipe: 'tutorial',
        funnel: 'save',
        source: 'repurpose',
        sourceLabel: `续篇 · 《${shortTitle}》`,
      }),
      normalizeIdeaBankItem({
        id: `drv-rmk-${n.id.slice(0, 8)}`,
        platform,
        title: `换个角度重讲：${shortTitle}`,
        brief: buildDerivativeBrief(n, 'remake'),
        angle: '高点击换角重做',
        recipe: 'explainer',
        funnel: 'traffic',
        source: 'repurpose',
        sourceLabel: `翻红重做 · 《${shortTitle}》`,
      }),
      normalizeIdeaBankItem({
        id: `drv-pit-${n.id.slice(0, 8)}`,
        platform,
        title: `别盲目照搬${shortTitle}！3 类人不适用`,
        brief: `承接《${n.title}》，专门写一篇“反向避坑与边界篇”：诚实讲清这套方法在哪些前提下会失效、新手最常翻车的 3 个细节，以及替代折中方案，拉升专业信任感。`,
        angle: '反向避坑边界',
        recipe: 'checklist',
        funnel: 'trust',
        source: 'repurpose',
        sourceLabel: `反角延伸 · 《${shortTitle}》`,
      }),
    ];
    return { ...entry, derivatives };
  });
}

/**
 * Assign conflict-free upcoming YYYY-MM-DD calendar slots for batch scheduling queued ideas.
 */
export function planWeeklySlots(items = [], { cadenceDays = 2, startDate = new Date(), existingDates = [] } = {}) {
  const occupied = new Set((Array.isArray(existingDates) ? existingDates : []).map(d => String(d || '').trim().slice(0, 10)).filter(Boolean));
  const step = Math.max(1, Math.min(7, Number(cadenceDays) || 2));
  const baseDate = startDate instanceof Date && !Number.isNaN(startDate.getTime()) ? startDate : new Date();
  const cursor = new Date(baseDate.getFullYear(), baseDate.getMonth(), baseDate.getDate() + 1);
  const fmt = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  return (Array.isArray(items) ? items : []).map(item => {
    let guard = 0;
    while (occupied.has(fmt(cursor)) && guard < 90) {
      cursor.setDate(cursor.getDate() + 1);
      guard++;
    }
    const scheduledAt = fmt(cursor);
    occupied.add(scheduledAt);
    cursor.setDate(cursor.getDate() + step);
    return { item, scheduledAt };
  });
}

/* Pre-Publish Compliance Radar & Readiness Checklist (Deterministic, Zero Fake Scores) */
const PLATFORM_RISK_RULES = [
  {
    category: 'extreme',
    pattern: /全网最|史上最|(?:全网|行业|销量|排名|全国|世界)?第一名|(?:全网|行业|销量|排名|全国|世界)第一|绝对有效|绝对不会|100%|百分百|顶级|天花板级|必买|闭眼冲|闭眼入|秒杀|吊打|碾压|唯一(?:选择|一款|推荐)/gu,
    tip: '建议改为客观克制表述（如“在我常用场景里”“更适合特定需求”），避免触发广告法极限词限流',
  },
  {
    category: 'traffic',
    pattern: /加微信|加\s*V\b|VX|V信|微信号|私信领|扫码进群|公众号回复|加群领|二维码|淘宝搜|拼多多搜|某宝搜|点击外链/giu,
    tip: '小红书对站外导流极其敏感，建议改为“在评论区留言关键词”或直接给出站内可读步骤',
  },
  {
    category: 'medical',
    pattern: /根治|包治|立竿见影|三天瘦|一周白|稳赚不赔|月入过万|轻松躺赚|零风险|包过|药到病除/gu,
    tip: '建议删去绝对化效果承诺，明确说明适用前提、个体差异或风险边界',
  },
];

export function scanPlatformRisks(note, customTerms = []) {
  if (!note) return { hits: [], counts: { extreme: 0, traffic: 0, medical: 0, custom: 0 } };
  const sources = [
    { location: 'title', label: '标题', text: String(note.title || '') },
    { location: 'body', label: '正文', text: String(note.body || '') },
    ...((note.pages || []).flatMap((p, idx) => [
      { location: `page-${idx + 1}`, label: `第 ${idx + 1} 页标题`, text: String(p.heading || '') },
      { location: `page-${idx + 1}`, label: `第 ${idx + 1} 页文案`, text: String(p.copy || '') },
    ])),
  ];
  const hits = [];
  const seen = new Set();
  const counts = { extreme: 0, traffic: 0, medical: 0, custom: 0 };
  const cleanCustom = [...new Set((Array.isArray(customTerms) ? customTerms : []).map(v => String(v || '').trim()).filter(v => v.length >= 2))].slice(0, 60);
  for (const src of sources) {
    if (!src.text.trim()) continue;
    for (const rule of PLATFORM_RISK_RULES) {
      for (const m of src.text.matchAll(rule.pattern)) {
        const term = m[0];
        const key = `${rule.category}:${src.location}:${term.toLowerCase()}`;
        if (seen.has(key)) continue;
        seen.add(key);
        counts[rule.category]++;
        hits.push({ category: rule.category, term, location: src.location, locationLabel: src.label, tip: rule.tip });
        if (hits.length >= 24) return { hits, counts };
      }
    }
    const low = src.text.toLocaleLowerCase();
    for (const term of cleanCustom) {
      if (low.includes(term.toLocaleLowerCase())) {
        const key = `custom:${src.location}:${term.toLocaleLowerCase()}`;
        if (seen.has(key)) continue;
        seen.add(key);
        counts.custom++;
        hits.push({ category: 'custom', term, location: src.location, locationLabel: src.label, tip: '命中个人自定义行业禁用词，请按你的垂类合规规范替换或删去' });
        if (hits.length >= 24) return { hits, counts };
      }
    }
  }
  return { hits, counts };
}

export function buildRiskFixInstruction(hits = []) {
  if (!Array.isArray(hits) || !hits.length) return '';
  const list = hits.slice(0, 10).map((h, i) => `${i + 1}. 【${h.locationLabel}】命中「${h.term}」→ ${h.tip}`).join('\n');
  return `请针对以下小红书发布合规风险词进行温和、克制的同义替换，保留原有干货结构与真实信息不变：\n${list}`;
}

export function publishReadinessChecklist(note, customTerms = []) {
  const titleLen = Array.from(String(note?.title || '').trim()).length;
  const bodyLen = Array.from(String(note?.body || '').trim()).length;
  const topicsCount = Array.isArray(note?.topics) ? note.topics.length : 0;
  const pages = Array.isArray(note?.pages) ? note.pages : [];
  const finished = pages.filter(p => !!p.assetId).length;
  const imagesComplete = pages.length > 0 && hasFinishedPages(note);
  const risks = scanPlatformRisks(note, customTerms);
  const items = [
    { id: 'title', ok: titleLen >= 2 && titleLen <= 20, step: 'text', meta: `${titleLen}/20` },
    { id: 'body', ok: bodyLen >= 120 && bodyLen <= 1200, step: 'text', meta: `${bodyLen}` },
    { id: 'topics', ok: topicsCount >= 3 && topicsCount <= 8, step: 'text', meta: `${topicsCount}` },
    { id: 'images', ok: imagesComplete, step: 'images', meta: `${finished}/${pages.length}` },
    { id: 'risks', ok: risks.hits.length === 0, step: 'review', meta: `${risks.hits.length}` },
    { id: 'reviewed', ok: noteReviewState(note) === 'current', step: 'review', meta: '' },
  ];
  return { items, passed: items.filter(i => i.ok).length, total: items.length, risks };
}

/* Creator Copywriting Toolkit: Hooks, Closing CTAs, First-Screen Preview & XHS Rhythm Formatter */
export const OPENING_HOOK_PATTERNS = [
  { id: 'counter', labelKey: 'hookLabel_counter', snippet: '很多人以为「越复杂越高级」，其实真正卡住效率的往往只有这 1 步——\n\n', aiPrompt: '请把当前正文的开头两行改写为「反常识纠偏」钩子：先指出一个常见但低效的误区，再引出本文核心方法，保留后文干货不变。' },
  { id: 'pain', labelKey: 'hookLabel_pain', snippet: '是不是每次做到一半都忍不住想放弃？先别怪自己没毅力，换个顺序试一次：\n\n', aiPrompt: '请把当前正文的开头两行改写为「痛点场景共鸣」钩子：用一句具体可感知的日常困窘切入，让目标读者立刻觉得在说自己。' },
  { id: 'result', labelKey: 'hookLabel_result', snippet: '把原本 2 小时的重复工作压进 15 分钟，我只保留了这 3 个核心动作：\n\n', aiPrompt: '请把当前正文的开头两行改写为「具体结论前置」钩子：第一句直给清晰收获与步骤数量（不夸大承诺），吸引读者往下看。' },
  { id: 'warning', labelKey: 'hookLabel_warning', snippet: '准备照着做之前，先花 30 秒看完这 3 个最容易返工的坑：\n\n', aiPrompt: '请把当前正文的开头两行改写为「避坑红线提醒」钩子：温和提醒发前或实操前最容易忽略的代价，再引出解决方案。' },
];

export const CLOSING_CTA_SNIPPETS = [
  { id: 'save', labelKey: 'ctaLabel_save', text: '建议先点个「收藏」，下次遇到类似场景直接按清单逐项对照，比临时翻记录省心很多。' },
  { id: 'vote', labelKey: 'ctaLabel_vote', text: '你平时最常卡在哪一步？欢迎在评论区打个数字（1 / 2 / 3），我挑大家最关心的继续拆细。' },
  { id: 'share', labelKey: 'ctaLabel_share', text: '如果身边也有正在折腾这件事的朋友，顺手转给 TA 一起少走一点弯路。' },
  { id: 'boundary', labelKey: 'ctaLabel_boundary', text: '补充说明：以上方法更适合日常高频轻量场景，具体执行请结合自身预算与实际条件微调。' },
];

export function firstScreenPreview(body = '', maxChars = 68) {
  const clean = String(body || '').replace(/\r\n?/g, '\n').trim();
  if (!clean) return { text: '', truncated: false, chars: 0 };
  const lines = clean.split('\n').map(l => l.trim()).filter(Boolean);
  const joined = lines.slice(0, 3).join(' ');
  const arr = Array.from(joined);
  const truncated = arr.length > maxChars || lines.length > 3;
  return { text: arr.slice(0, maxChars).join(''), truncated, chars: Math.min(arr.length, maxChars) };
}

const STEP_EMOJI_MAP = ['1️⃣', '2️⃣', '3️⃣', '4️⃣', '5️⃣', '6️⃣', '7️⃣', '8️⃣', '9️⃣'];

export function enhanceXiaohongshuBody(body = '', { addEmojiMarkers = true } = {}) {
  const raw = String(body || '').replace(/\r\n?/g, '\n').trim();
  if (!raw) return '';
  const blocks = raw.split(/\n+/).map(l => l.trim()).filter(Boolean);
  const out = [];
  for (let block of blocks) {
    if (addEmojiMarkers) {
      const cnStep = /^第([一二三四五六七八九1-9])步[：:\s]*/u.exec(block);
      const numStep = /^([1-9])[.、)\s]+/u.exec(block);
      if (cnStep) {
        const cnMap = { 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 };
        const n = cnMap[cnStep[1]] || Number(cnStep[1]);
        if (n >= 1 && n <= 9) block = `${STEP_EMOJI_MAP[n - 1]} ${block}`;
      } else if (numStep && !/^[1-9]️⃣/u.test(block)) {
        const n = Number(numStep[1]);
        block = `${STEP_EMOJI_MAP[n - 1]} ${block.slice(numStep[0].length)}`;
      }
    }
    const chars = Array.from(block).length;
    if (chars > 125) {
      // Split dense Chinese paragraphs cleanly on sentence boundaries (~60-90 chars each)
      const sentences = block.match(/[^。！？!?]+[。！？!?]?/gu) || [block];
      let buf = '';
      for (const s of sentences) {
        if (buf && Array.from(buf + s).length > 92) {
          out.push(buf.trim());
          buf = s;
        } else {
          buf += s;
        }
      }
      if (buf.trim()) out.push(buf.trim());
    } else {
      out.push(block);
    }
  }
  return out.join('\n\n');
}

/* Cross-Platform Repurposing & Batch Markdown Bundle */
export const REPURPOSE_PLATFORMS = ['wechat', 'jike', 'zhihu', 'video'];

export function adaptNoteForPlatform(note, platform = 'wechat') {
  if (!note) return { platform, text: '', charCount: 0, estSeconds: 0 };
  const title = (note.title || '未命名笔记').trim();
  const body = String(note.body || '').trim();
  const paragraphs = body.split(/\n\s*\n|\n/).map(p => p.trim()).filter(Boolean);
  const pages = Array.isArray(note.pages) ? note.pages : [];
  const tags = (note.topics || []).map(t => '#' + String(t).replace(/^#+/, '')).filter(Boolean);
  let text = '';

  if (platform === 'wechat') {
    const sections = [`# ${title}`, ''];
    if (note.idea?.trim()) sections.push(`> 导语：${note.idea.trim()}`, '');
    if (paragraphs.length) sections.push(paragraphs[0], '');
    if (pages.length > 1) {
      pages.slice(1).forEach((p, idx) => {
        sections.push(`## ${String(idx + 1).padStart(2, '0')} · ${p.heading || `要点 ${idx + 1}`}`, '');
        if (p.copy?.trim()) sections.push(p.copy.trim(), '');
      });
    }
    if (paragraphs.length > 1) {
      sections.push('## 完整实操与细节', '', ...paragraphs.slice(1).flatMap(p => [p, '']));
    }
    sections.push('---', '如果这篇拆解对你有启发，欢迎点个「在看」或转发给需要的朋友。');
    text = sections.join('\n').replace(/\n{3,}/g, '\n\n').trim();
  } else if (platform === 'jike') {
    const lead = paragraphs[0] || note.idea || title;
    const bullets = pages.slice(1, 4).map((p, i) => `${i + 1}. ${p.heading}${p.copy ? '：' + p.copy.split('\n')[0].slice(0, 42) : ''}`);
    const parts = [`【${title}】`, lead.slice(0, 140), ...(bullets.length ? [bullets.join('\n')] : []), ...(tags.length ? [tags.slice(0, 3).join(' ')] : [])];
    text = parts.filter(Boolean).join('\n\n').trim();
  } else if (platform === 'zhihu') {
    const parts = [
      `先给结论：${note.idea?.trim() || title}`,
      '',
      ...(paragraphs.length ? paragraphs : []),
      ...(pages.length > 1 ? ['', '### 核心要点速查', ...pages.slice(1).map((p, i) => `- **${i + 1}. ${p.heading}**：${(p.copy || '').replace(/\n+/g, '；')}`)] : []),
      '',
      '以上为个人整理的方法框架与常见边界，欢迎在评论区补充你遇到的具体情况。',
    ];
    text = parts.join('\n').replace(/\n{3,}/g, '\n\n').trim();
  } else {
    // 60-second short video voiceover script (video)
    const hook = paragraphs[0]?.slice(0, 58) || `今天聊一个很多人容易忽略的问题：${title}`;
    const beats = pages.length > 1
      ? pages.slice(1).map((p, i) => `[分镜 ${i + 2} · 画面切字幕「${p.heading}」]\n口播：${(p.copy || '').replace(/\n+/g, '，')}`)
      : paragraphs.slice(1, 4).map((p, i) => `[分镜 ${i + 2}]\n口播：${p}`);
    const closing = paragraphs.length > 2 ? paragraphs[paragraphs.length - 1].slice(0, 65) : '如果觉得实用，记得点个收藏慢慢照着做。';
    text = [
      `【口播标题】${title}`,
      '',
      `[0-5s 黄金开场 · 镜头近景]\n口播：${hook}`,
      '',
      ...beats.flatMap(b => [b, '']),
      `[结尾 5-8s · 引导互动]\n口播：${closing}`,
    ].join('\n').replace(/\n{3,}/g, '\n\n').trim();
  }

  const charCount = Array.from(text).length;
  const estSeconds = Math.max(10, Math.round(charCount / 4.2));
  return { platform, text, charCount, estSeconds };
}

export function buildRepurposePrompt(note, platform = 'wechat') {
  const names = {
    wechat: '微信公众号深度长图文（保留所有真实要点与案例，扩展过渡段与清晰小标题，语气沉稳专业）',
    jike: '即刻 / 微博精炼短帖（260 字以内，观点犀利克制，去掉冗余铺垫，保留 3 个核心要点）',
    zhihu: '知乎高赞干货回答（结论前置 + 结构化论证 + 清晰适用边界与反例，避免营销感）',
    video: '60 秒短视频口播分镜脚本（约 240–280 字口语化短句，标注画面提示与停顿节奏，开头 3 秒直接抛冲突）',
  };
  return `请在不改变核心事实与真实工具的前提下，将当前笔记《${note?.title || '当前笔记'}》改写为「${names[platform] || names.wechat}」。`;
}

export function notesToMarkdownBundle(notes = [], accountMap = new Map()) {
  if (!Array.isArray(notes) || !notes.length) return '';
  const header = [
    `# 自媒体创作台 · 笔记导出合集 (${notes.length} 篇)`,
    '',
    `> 导出时间：${new Date().toLocaleString()}`,
    '',
    '---',
    '',
  ].join('\n');
  const body = notes.map(n => noteToMarkdown(n, accountMap.get(n.accountId) || '')).join('\n\n---\n\n');
  return header + body;
}

/* Pillar 2: Personal Materials Vault, Note Templates, Publishing Calendar (.ics) & Custom Wordlist */
export const MATERIAL_CATEGORIES = ['case', 'tool', 'quote', 'boundary'];

export const DEFAULT_MATERIALS = [
  { id: 'mat-1', category: 'tool', title: '常用 AI 效率工具分工表', content: '日常高频组合：DeepSeek 写初稿与逻辑拆解、秘塔AI搜索核查一手公开来源、Kimi 速读长 PDF 文档、飞书妙记整理会议纪要。' },
  { id: 'mat-2', category: 'boundary', title: '理性适用边界声明（标准版）', content: '补充说明：以上方法更适合日常办公与个人效率场景，涉及法务条款、医疗健康或重要财务决策请以官方原文及专业意见为准。' },
  { id: 'mat-3', category: 'quote', title: '反收藏吃灰金句', content: '收藏 100 篇干货不等于掌握，真正拉开差距的，是 24 小时内从 1 篇里挑出 1 个动作做完。' },
];

export function readLocalVault(key, fallback) {
  try {
    if (typeof localStorage === 'undefined') return fallback;
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch { return fallback; }
}

export function writeLocalVault(key, value) {
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(key, JSON.stringify(value));
  } catch {}
}

export function extractNoteTemplate(note, customName = '') {
  if (!note) return null;
  const maxCap = 9;
  return {
    id: 'tpl-' + Date.now().toString(36),
    name: String(customName || note.title || '自定义母版').trim().slice(0, 60),
    createdAt: new Date().toISOString(),
    design: note.design ? structuredClone(note.design) : undefined,
    topics: [...(note.topics || [])].slice(0, 12),
    pageCount: Math.max(3, Math.min(maxCap, note.pages?.length || 4)),
    pages: (note.pages || []).slice(0, maxCap).map((p, idx) => ({
      id: p.id || `p${idx + 1}`,
      heading: String(p.heading || '').slice(0, 60),
      copy: String(p.copy || '').slice(0, 260),
      ...(p.template ? { template: p.template } : {}),
    })),
    ideaHint: String(note.idea || '').slice(0, 300),
  };
}

export function buildMonthCalendar(year, monthIndex, notes = []) {
  const firstDay = new Date(year, monthIndex, 1);
  const startDow = firstDay.getDay(); // 0=Sun..6=Sat
  const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();
  const byDate = new Map();
  const unscheduled = [];
  for (const n of notes) {
    const raw = String(n.scheduledAt || '').slice(0, 10);
    if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
      if (!byDate.has(raw)) byDate.set(raw, []);
      byDate.get(raw).push(n);
    } else {
      unscheduled.push(n);
    }
  }
  const cells = [];
  for (let i = 0; i < startDow; i++) cells.push({ empty: true, key: 'pad-' + i });
  const pad2 = v => String(v).padStart(2, '0');
  const todayStr = new Date().toISOString().slice(0, 10);
  for (let day = 1; day <= daysInMonth; day++) {
    const dateKey = `${year}-${pad2(monthIndex + 1)}-${pad2(day)}`;
    cells.push({ empty: false, key: dateKey, day, dateKey, isToday: dateKey === todayStr, notes: byDate.get(dateKey) || [] });
  }
  return { year, monthIndex, cells, unscheduled };
}

export function buildCalendarIcs(notes = []) {
  const scheduled = (notes || []).filter(n => /^\d{4}-\d{2}-\d{2}$/.test(String(n.scheduledAt || '').slice(0, 10)));
  const esc = v => String(v || '').replace(/[\\,;]/g, m => '\\' + m).replace(/\r?\n/g, '\\n');
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
  const events = scheduled.map(n => {
    const rawSched = String(n.scheduledAt || '').trim();
    const timed = /^(\d{4})-(\d{2})-(\d{2})[T\s]+(\d{2}):(\d{2})(?::\d{2})?$/.exec(rawSched);
    const d = rawSched.slice(0, 10).replace(/-/g, '');
    let dtLines;
    if (timed && Number(timed[4]) < 24 && Number(timed[5]) < 60) {
      const startMins = Number(timed[4]) * 60 + Number(timed[5]);
      const endMins = Math.min(23 * 60 + 59, startMins + 30);
      const endHh = String(Math.floor(endMins / 60)).padStart(2, '0');
      const endMm = String(endMins % 60).padStart(2, '0');
      dtLines = [
        `DTSTART:${timed[1]}${timed[2]}${timed[3]}T${timed[4]}${timed[5]}00`,
        `DTEND:${timed[1]}${timed[2]}${timed[3]}T${endHh}${endMm}00`,
      ];
    } else {
      dtLines = [`DTSTART;VALUE=DATE:${d}`];
    }
    return [
      'BEGIN:VEVENT',
      `UID:${n.id}@creator-studio`,
      `DTSTAMP:${stamp}`,
      ...dtLines,
      `SUMMARY:[${n.platform === 'wechat' ? '公众号发布' : '小红书发布'}] ${esc(n.title || '未命名笔记')}`,
      `DESCRIPTION:${esc((n.excerpt || n.idea || '').slice(0, 200))}`,
      'END:VEVENT',
    ].join('\r\n');
  });
  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Creator Studio//Publishing Calendar//ZH',
    ...events,
    'END:VCALENDAR',
    '',
  ].join('\r\n');
}

/* Pillar 3: Inline Selection AI Micro-Edit, Reference Structure Deconstructor & Account Content Matrix */
export const INLINE_EDIT_MODES = ['tighten', 'examples', 'natural', 'antiPreach'];

export function buildInlineEditInstruction(selectedText, mode = 'tighten') {
  const excerpt = String(selectedText || '').trim().slice(0, 800);
  if (!excerpt) return '';
  const directives = {
    tighten: '将其精简压缩 30%–40%，保留核心信息与真实细节，去掉废话和重复铺垫',
    examples: '为其补充 1–2 个具体可落地的操作动作或常见真实工具示例（不编造个人经历）',
    natural: '将其改写得更口语自然、像真人朋友在聊天分享，避免僵硬书面腔与翻译腔',
    antiPreach: '去掉居高临下的说教口吻与空洞鸡汤，改为平视读者的实操拆解与坦诚边界说明',
  };
  return `请只修改正文中下面这一段文字，其余段落、标题、话题和图页尽量保持原样不变。\n【目标原段】\n${excerpt}\n\n【修改要求】\n${directives[mode] || directives.tighten}。`;
}

export function deconstructReferencePost(rawText) {
  const text = String(rawText || '').replace(/\r\n?/g, '\n').trim();
  if (!text) return null;
  const lines = text.split('\n').map(l => l.trim()).filter(Boolean);
  const titleLine = lines[0] || '';
  const tags = [...new Set([...text.matchAll(/#([\p{L}\p{N}_-]{1,24})/gu)].map(m => m[1]))];
  const contentLines = lines.slice(1).filter(l => !/^(?:#[\p{L}\p{N}_-]+(?:\s+|$))+$/u.test(l));
  const bodyChars = Array.from(contentLines.join('\n')).length;
  const numberedSteps = contentLines.filter(l => /^(?:[1-9][.、)️⃣]|第[一二三四五六七八九\d][步条点个]|Step\s*\d|[①②③④⑤⑥])/iu.test(l)).length;
  const hasComparison = /(?:对比|区别|vs|而非|以前.*现在|误区.*正确)/iu.test(text);
  const hasChecklist = /(?:清单|自查|核对|避坑|检查|✅|☑️)/iu.test(text);
  const hasQuestionHook = /[？?]$/.test(titleLine) || /[？?]/.test(contentLines[0] || '');
  const hasNumberTitle = /\d+/.test(titleLine);
  const lastLine = contentLines[contentLines.length - 1] || '';
  const hasCta = /(?:收藏|评论|留言|点赞|关注|分享|转发|试试)/u.test(lastLine);

  const recommendedRecipe = numberedSteps >= 2 ? 'tutorial'
    : hasComparison ? 'comparison'
    : hasChecklist ? 'checklist'
    : hasQuestionHook ? 'explainer'
    : 'tutorial';

  const titleFormula = [
    hasNumberTitle ? '数字锚点' : null,
    hasQuestionHook ? '疑问/反常识张力' : null,
    Array.from(titleLine).length <= 20 ? '20 字内紧凑展示' : '偏长（建议压缩至 20 字内）',
  ].filter(Boolean).join(' + ');

  const structureSkeleton = [
    `标题策略：${titleFormula || '直给核心主题'}（参考长度 ${Array.from(titleLine).length} 字）`,
    `开头钩子：${contentLines[0] ? `约 ${Array.from(contentLines[0]).length} 字，${hasQuestionHook ? '用提问/痛点切入' : '直接抛出结论或情境'}` : '短句直入'}`,
    `中段展开：共 ${contentLines.length} 段（约 ${bodyChars} 字），${numberedSteps >= 2 ? `采用 ${numberedSteps} 步递进拆解` : hasComparison ? '采用双视角对比结构' : hasChecklist ? '采用要点清单结构' : '线性观点展开'}`,
    `结尾收口：${hasCta ? '包含明确互动/收藏引导 CTA' : '自然收尾（可补充收藏或提问互动）'}`,
    `话题配置：${tags.length ? `共 ${tags.length} 个标签` : '未检测到 #标签（建议配 3–6 个精准标签）'}`,
  ];

  return {
    titleChars: Array.from(titleLine).length,
    bodyChars,
    paragraphCount: contentLines.length,
    numberedSteps,
    tagCount: tags.length,
    recommendedRecipe,
    titleFormula,
    hasCta,
    structureSkeleton,
  };
}

export function buildDeconstructPrompt(analysis, myTopic = '') {
  if (!analysis) return '';
  const topic = String(myTopic || '').trim() || '我的核心赛道主题';
  return [
    `请严格只借鉴以下抽象内容结构骨架（严禁照抄任何原句或原文案例），围绕我的新主题「${topic}」创作一篇全新原创小红书图文：`,
    ...analysis.structureSkeleton.map((line, i) => `${i + 1}. ${line}`),
    '要求：使用具体真实场景与公开工具/动作填充，语言自然克制，符合事实边界。',
  ].join('\n');
}

export function accountContentAnalytics(account, notes = []) {
  const linked = (notes || []).filter(n => n.accountId === account?.id);
  const stats = libraryStats(linked);
  const totalPages = linked.reduce((sum, n) => sum + (n.pageCount || 0), 0);
  const scheduledCount = linked.filter(n => /^\d{4}-\d{2}-\d{2}$/.test(String(n.scheduledAt || '').slice(0, 10))).length;
  const uploadedCount = linked.filter(n => n.status === 'uploaded' || (n.status !== 'published' && n.wechatDraft?.mediaId)).length;
  const readyRate = linked.length ? Math.round(((stats.ready + uploadedCount + stats.published) / linked.length) * 100) : 0;
  let totalViews = 0, totalSaves = 0, totalFollows = 0, trackedCount = 0;
  for (const n of linked) {
    const m = n.metrics;
    if (m && (Number(m.views) > 0 || Number(m.saves) > 0 || Number(m.likes) > 0)) {
      trackedCount++;
      totalViews += Number(m.views) || 0;
      totalSaves += Number(m.saves) || 0;
      totalFollows += Number(m.follows) || 0;
    }
  }
  return { total: linked.length, stats, totalPages, scheduledCount, readyRate, totalViews, totalSaves, totalFollows, trackedCount };
}

/* Phase 2: Complete Xiaohongshu End-to-End Creator Engines
   1) Long-Form Series Splitter
   2) 3-Style Discovery Feed Cover Lab
   3) XHS Search SEO & Hashtag Pyramid Audit + Comment Ops Pack
   4) Post-Publish Real Metrics Retrospective & Derivative Creation */

export const RECOMMENDED_PUBLISH_SLOTS = ['08:30', '12:00', '18:30', '20:00', '21:30'];

function addDaysIso(baseIso, offsetDays, publishTime = '') {
  const datePart = String(baseIso || '').slice(0, 10);
  const base = /^\d{4}-\d{2}-\d{2}$/.test(datePart) ? new Date(datePart + 'T12:00:00Z') : new Date(Date.now() + 86400000);
  const next = new Date(base.getTime() + offsetDays * 86400000);
  const isoDate = next.toISOString().slice(0, 10);
  const cleanTime = /^\d{2}:\d{2}$/.test(String(publishTime || '').trim()) ? String(publishTime).trim() : '';
  return cleanTime ? `${isoDate} ${cleanTime}` : isoDate;
}

export function splitLongContentToSeries(rawText, { count = 3, seriesName = '', styleId = 'obsidian-gold', accountId = '', autoSchedule = false, startDate = '', publishTime = '' } = {}) {
  const input = String(rawText || '').replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').trim();
  if (!input) return [];
  const episodeCount = Math.max(2, Math.min(6, Math.round(Number(count) || 3)));
  const lines = input.split('\n');
  let extractedTitle = String(seriesName || '').trim();
  const contentLines = [];
  for (let i = 0; i < lines.length; i++) {
    const t = lines[i].trim();
    if (!extractedTitle && /^#\s+(.+)$/.test(t)) {
      extractedTitle = t.replace(/^#\s+/, '').trim();
      continue;
    }
    contentLines.push(lines[i]);
  }
  const cleanText = contentLines.join('\n').trim() || input;
  if (!extractedTitle) {
    const firstNonEmpty = cleanText.split('\n').map(l => l.trim()).find(Boolean) || '干货连载';
    extractedTitle = firstNonEmpty.replace(/^[#>*\-\d.、（）()\s]+/, '').replace(/[。！？?!：:]+.*$/, '').trim();
  }
  const seriesLabel = Array.from(extractedTitle || '干货连载').slice(0, 12).join('').trim() || '干货连载';

  // Prefer natural heading/chapter sections if present; otherwise split balanced paragraphs.
  const headingRegex = /^(?:#{2,3}\s+|第[一二三四五六七八九十\d]+[章节部分步篇]|[一二三四五六七八九十]+[、.．]|Part\s*\d+|Step\s*\d+)/iu;
  const sections = [];
  let currentSec = { heading: '', lines: [] };
  for (const line of cleanText.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed) {
      if (currentSec.lines.length) currentSec.lines.push('');
      continue;
    }
    if (headingRegex.test(trimmed) && (currentSec.lines.some(Boolean) || currentSec.heading)) {
      sections.push(currentSec);
      currentSec = { heading: trimmed.replace(/^#{2,3}\s+/, '').trim(), lines: [] };
    } else if (!currentSec.heading && headingRegex.test(trimmed)) {
      currentSec.heading = trimmed.replace(/^#{2,3}\s+/, '').trim();
    } else {
      currentSec.lines.push(trimmed);
    }
  }
  if (currentSec.heading || currentSec.lines.some(Boolean)) sections.push(currentSec);

  let buckets = [];
  if (sections.length >= episodeCount) {
    // Group sections evenly into episodeCount buckets
    buckets = Array.from({ length: episodeCount }, () => []);
    sections.forEach((sec, idx) => {
      const target = Math.min(episodeCount - 1, Math.floor((idx * episodeCount) / sections.length));
      buckets[target].push(sec);
    });
  } else {
    // Paragraph-level balanced split
    const rawParas = cleanText.split(/\n{2,}/).map(p => p.trim()).filter(Boolean);
    const units = rawParas.length >= episodeCount
      ? rawParas
      : cleanText.split(/(?<=[。！？?!\n])/).map(s => s.trim()).filter(Boolean);
    const safeUnits = units.length ? units : [cleanText];
    const totalChars = safeUnits.reduce((s, u) => s + Array.from(u).length, 0);
    const targetChars = Math.max(40, totalChars / episodeCount);
    buckets = [];
    let cur = [], curLen = 0;
    for (let i = 0; i < safeUnits.length; i++) {
      const u = safeUnits[i];
      cur.push({ heading: '', lines: [u] });
      curLen += Array.from(u).length;
      const remainingUnits = safeUnits.length - 1 - i;
      const remainingBuckets = episodeCount - 1 - buckets.length;
      if (remainingBuckets > 0 && (curLen >= targetChars || remainingUnits === remainingBuckets)) {
        buckets.push(cur);
        cur = [];
        curLen = 0;
      }
    }
    if (cur.length) buckets.push(cur);
    while (buckets.length < episodeCount) {
      const fallbackIdx = buckets.length;
      buckets.push([{ heading: `${seriesLabel}·进阶实操与避坑`, lines: [`围绕「${seriesLabel}」第 ${fallbackIdx + 1} 篇展开延伸实操与核对清单。`] }]);
    }
    if (buckets.length > episodeCount) {
      const tail = buckets.splice(episodeCount - 1).flat();
      buckets.push(tail);
    }
  }

  const seriesTag = seriesLabel.replace(/[^\p{L}\p{N}_]/gu, '').slice(0, 12);
  const baseTopics = extractSuggestedTopics({ title: seriesLabel, body: cleanText });

  return buckets.map((bucket, idx) => {
    const epNum = idx + 1;
    const epLabel = `Vol.${String(epNum).padStart(2, '0')}`;
    const firstHeading = bucket.find(b => b.heading)?.heading || '';
    const firstLine = bucket[0]?.lines?.find(Boolean) || '';
    const rawFocus = (firstHeading || firstLine)
      .replace(/^[#>*\-\d.、（）()\s]+/, '')
      .replace(/[。！？?!；;]+.*$/, '')
      .trim();
    const shortFocus = Array.from(rawFocus || `${seriesLabel}要点`).slice(0, 13).join('');
    const title = `${shortFocus}（${epNum}/${episodeCount}）`.slice(0, 20);

    const chunkBody = bucket.map(b => [b.heading ? `【${b.heading}】` : '', b.lines.join('\n').trim()].filter(Boolean).join('\n')).filter(Boolean).join('\n\n');
    const nextBucket = buckets[idx + 1];
    const nextHintRaw = nextBucket ? (nextBucket.find(b => b.heading)?.heading || nextBucket[0]?.lines?.find(Boolean) || '').replace(/^[#>*\-\d.、\s]+/, '').slice(0, 24) : '';
    const lead = `📌「${seriesLabel}」系列连载 · 第 ${epNum}/${episodeCount} 篇`;
    const outro = epNum < episodeCount
      ? `👉 下篇预告（${epNum + 1}/${episodeCount}）：${nextHintRaw ? nextHintRaw + '…' : '继续拆解下一步实操细节'}，怕找不到可以先收藏，持续更新。`
      : `✅「${seriesLabel}」${episodeCount} 篇连载完结！建议配合前几篇一起收藏回看，有具体场景问题欢迎评论区留言。`;
    const body = enhanceXiaohongshuBody([lead, chunkBody, outro].filter(Boolean).join('\n\n'));

    const draftNote = { title, body, pages: [] };
    const pages = splitBodyToPages(draftNote);
    const design = {
      ...applyVisualStyle(null, styleId || 'obsidian-gold'),
      brandMark: `${seriesLabel} · ${epLabel}`.slice(0, 60),
    };
    const epTopics = [...new Set([seriesTag, ...extractSuggestedTopics({ title, body }), ...baseTopics].filter(Boolean))].slice(0, 6);
    const scheduledAt = autoSchedule ? addDaysIso(startDate, idx * 2, publishTime) : undefined;

    return {
      index: epNum,
      total: episodeCount,
      episodeLabel: epLabel,
      title,
      idea: `「${seriesLabel}」连载第 ${epNum}/${episodeCount} 篇：${shortFocus}`,
      body,
      topics: epTopics,
      pages,
      design,
      status: 'writing',
      ...(accountId ? { accountId } : {}),
      ...(scheduledAt ? { scheduledAt } : {}),
    };
  });
}

export function buildSeriesPrompt(rawText, count = 3, seriesName = '') {
  const safeCount = Math.max(2, Math.min(6, Number(count) || 3));
  const snippet = String(rawText || '').trim().slice(0, 2400);
  const label = String(seriesName || '').trim() || '专题干货';
  return `请基于以下素材，先为「${label}」规划 ${safeCount} 篇小红书连载系列的第 1 篇完整爆款图文（开篇立住痛点与框架，结尾自然引出第 2 篇预告，正文 600–900 字，配 4–5 页高密度信息图分镜）：\n\n${snippet}`;
}

export function pickCoverLabStyles(currentStyleId = 'obsidian-gold') {
  const current = VISUAL_STYLES.find(s => s.id === currentStyleId) || VISUAL_STYLES[0];
  const opposite = VISUAL_STYLES.find(s => s.id !== current.id && s.dark !== current.dark) || VISUAL_STYLES[1];
  const third = VISUAL_STYLES.find(s => s.id !== current.id && s.id !== opposite.id && s.mood !== current.mood && s.mood !== opposite.mood)
    || VISUAL_STYLES.find(s => s.id !== current.id && s.id !== opposite.id)
    || VISUAL_STYLES[2];
  return [current.id, opposite.id, third.id];
}

export function scoreCoverStyleHeuristic(stylePreset, note = {}) {
  if (!stylePreset) return 75;
  const title = String(note?.title || '').trim();
  const body = String(note?.body || '').trim();
  const titleLen = Array.from(title).length;
  let score = 78;

  // 1) Title length & layout breathing room balance
  if (titleLen >= 6 && titleLen <= 14) {
    score += stylePreset.dark ? 8 : 5;
  } else if (titleLen > 14 && titleLen <= 22) {
    score += !stylePreset.dark ? 8 : 3;
  } else if (titleLen > 22) {
    score += (!stylePreset.dark && stylePreset.fontKind === 'sans') ? 6 : 1;
  } else {
    score += 4;
  }

  // 2) Topic mood alignment (tech/guide vs editorial/lifestyle)
  const textSample = `${title} ${body.slice(0, 260)}`;
  const isTechOrList = /AI|工具|效率|教程|清单|步骤|对比|数据|插件|代码|工作流|复盘|方法|\d+/i.test(textSample);
  const isEditorialOrLife = /书单|摄影|街拍|旅行|咖啡|生活|美学|随笔|文化|设计|故事|成长/i.test(textSample);
  if (isTechOrList && ['apple-studio', 'dark-avant'].includes(stylePreset.moodGroup)) score += 7;
  if (isEditorialOrLife && ['editorial-paper', 'oriental-luxury'].includes(stylePreset.moodGroup)) score += 7;

  // 3) Readability & visual contrast bonus
  if (stylePreset.fontKind === 'sans' && /\d+/.test(title)) score += 4;
  if (Array.isArray(stylePreset.palette) && stylePreset.palette.length >= 3) score += 2;
  return Math.max(68, Math.min(98, Math.round(score)));
}

export function recommendCoverStyle(styleList = VISUAL_STYLES, note = {}) {
  const list = Array.isArray(styleList) && styleList.length ? styleList : VISUAL_STYLES;
  const scores = {};
  let bestStyleId = list[0]?.id || 'apple-bento';
  let bestScore = -1;
  for (const preset of list) {
    const s = scoreCoverStyleHeuristic(preset, note);
    scores[preset.id] = s;
    if (s > bestScore) {
      bestScore = s;
      bestStyleId = preset.id;
    }
  }
  return { bestStyleId, bestScore, scores };
}

const SEO_STOPWORDS = new Set(['一个', '这个', '那个', '如何', '怎么', '为什么', '其实', '真的', '可以', '就是', '我们', '你们', '他们', '分享', '一下', '今天', '大家', '如果', '因为', '所以', '但是', '然后', '或者', '已经', '自己', '还是', '不是', '没有', '不要', '一定', '非常', '超级', '特别', '时候', '东西', '事情']);

export function analyzeXiaohongshuSeo(note) {
  const title = String(note?.title || '').trim();
  const body = String(note?.body || '').trim();
  const topics = Array.isArray(note?.topics) ? note.topics.map(t => String(t).replace(/^#+/, '').trim()).filter(Boolean) : [];
  const brandHint = String(note?.design?.brandMark || '').trim();

  // Extract natural searchable terms from title (English terms + Chinese phrases split on natural particles/delimiters)
  const enTerms = [...title.matchAll(/[A-Za-z][A-Za-z0-9.+-]{1,16}/g)].map(m => m[0]);
  const zhSegments = title
    .replace(/[A-Za-z0-9.+-]+/g, ' ')
    .split(/[\s，,。！？?!：:、；;（）()「」【】\[\]|｜/—\-·]+|(?=[与和及的之把让给被对从在用])|(?<=[与和及的之把让给被对从在用])/u)
    .map(seg => seg.replace(/^[与和及的之把让给被对从在用]+|[与和及的之把让给被对从在用]+$/gu, '').trim())
    .filter(seg => Array.from(seg).length >= 2);
  const zhTerms = [];
  for (const seg of zhSegments) {
    const chars = Array.from(seg);
    if (chars.length <= 6) {
      zhTerms.push(seg);
    } else {
      // Trim trailing generic format suffix ("指南/攻略/教程/清单") cleanly instead of arbitrary mid-word cuts
      const trimmed = seg.replace(/(?:实用|完整|保姆级)?(?:指南|攻略|教程|清单|方法|合集|技巧|思路|分享)$/u, '').trim();
      const tChars = Array.from(trimmed);
      if (tChars.length >= 2 && tChars.length <= 6) zhTerms.push(trimmed);
      else if (tChars.length > 6) zhTerms.push(tChars.slice(0, 4).join(''));
    }
  }
  const keywords = [];
  for (const term of [...enTerms, ...zhTerms]) {
    if (SEO_STOPWORDS.has(term) || Array.from(term).length < 2) continue;
    if (!keywords.includes(term)) keywords.push(term);
    if (keywords.length >= 6) break;
  }

  const hasConcreteAnchor = /\d+|教程|清单|指南|避坑|对比|复盘|方法|步骤|合集|模板|工具|攻略|实测|笔记|整理|安排|思路|核对|效率/u.test(title) || keywords.length >= 2;
  const titleSearchable = Array.from(title).length >= 6 && Array.from(title).length <= 20 && hasConcreteAnchor;

  const first180 = Array.from(body).slice(0, 180).join('').toLowerCase();
  const bodyLower = body.toLowerCase();
  const echoedInOpening = keywords.filter(k => first180.includes(k.toLowerCase()));
  const echoedInBody = keywords.filter(k => bodyLower.includes(k.toLowerCase()));
  const bodyReinforcement = keywords.length > 0 && (echoedInOpening.length >= 1 || echoedInBody.length >= Math.min(2, keywords.length));

  const broad = [];
  const niche = [];
  const series = [];
  for (const tag of topics) {
    const len = Array.from(tag).length;
    const isSeries = (brandHint && brandHint.toLowerCase().includes(tag.toLowerCase())) || /系列|合集|实验室|笔记|日记|vol/iu.test(tag);
    if (isSeries) series.push(tag);
    else if (len >= 5) niche.push(tag);
    else broad.push(tag);
  }
  const tagPyramidOk = broad.length >= 1 && (niche.length >= 1 || series.length >= 1);
  const tagCountOptimal = topics.length >= 4 && topics.length <= 8;

  const existingLow = new Set(topics.map(t => t.toLowerCase()));
  const suggested = [...extractSuggestedTopics(note)];
  for (const kw of keywords.slice(0, 3)) {
    const len = Array.from(kw).length;
    if (len >= 2 && len <= 6 && !existingLow.has(kw.toLowerCase()) && !suggested.includes(kw)) suggested.push(kw);
    if (len >= 2 && len <= 4) {
      const longTail = kw + (/(清单|教程|攻略|指南)$/.test(kw) ? '' : '干货攻略');
      if (longTail !== kw && !existingLow.has(longTail.toLowerCase()) && !suggested.includes(longTail)) suggested.push(longTail);
    }
  }
  const recommendedTags = suggested.filter(tag => !existingLow.has(tag.toLowerCase())).slice(0, 6);

  const checks = [
    { id: 'titleSearch', ok: titleSearchable, meta: keywords.length ? `${keywords.length} 词` : `${Array.from(title).length} 字` },
    { id: 'bodyEcho', ok: bodyReinforcement, meta: `${echoedInBody.length}/${Math.max(1, keywords.length)}` },
    { id: 'tagPyramid', ok: tagPyramidOk, meta: `${broad.length}/${niche.length}/${series.length}` },
    { id: 'tagCount', ok: tagCountOptimal, meta: `${topics.length} 个` },
  ];
  return {
    keywords,
    checks,
    passed: checks.filter(ch => ch.ok).length,
    total: checks.length,
    pyramid: { broad, niche, series },
    recommendedTags,
  };
}

export function buildCommentOpsKit(note, account = null) {
  const title = String(note?.title || '这篇笔记').trim();
  const body = String(note?.body || '').trim();
  const topics = Array.isArray(note?.topics) ? note.topics.filter(Boolean) : [];
  const mainTopic = topics[0] || Array.from(title.replace(/[？！?!：:，,。]/g, '')).slice(0, 8).join('') || '这个主题';
  const brand = account?.name || note?.design?.brandMark || '';
  const bodyLines = body.split('\n').map(l => l.trim()).filter(Boolean);
  const boundaryLine = bodyLines.find(l => /提醒|注意|边界|适合|不适合|前提/.test(l));
  const slideCount = note?.pages?.length || 0;

  const pinned = [
    `📌 课代表补充置顶：${slideCount >= 3 ? `整套 ${slideCount} 张图按顺序看会更清楚，` : ''}建议先照着第一步跑一遍再调整细节。`,
    boundaryLine ? `补充一条适用边界：${boundaryLine.slice(0, 80)}` : `如果你正在做「${mainTopic}」，可以把自己卡住的环节打在评论区，看到都会尽量回复。`,
    brand ? `同系列干货会持续归档在「${brand}」主页合集里，方便随时回看。` : '后续相关实操会继续归档到主页合集里，需要回看可以先收藏。',
  ].join('\n');

  const prompts = [
    {
      id: 'vote',
      labelKey: 'commentPrompt_vote',
      text: `好奇做个小调查：关于「${mainTopic}」，你目前最头疼的是哪一步？\n扣 1：不知道从哪开始下手\n扣 2：试过但总坚持不下来 / 容易翻车\n扣 3：想看更进阶的真实案例拆解`,
    },
    {
      id: 'pain',
      labelKey: 'commentPrompt_pain',
      text: `你们平时处理「${mainTopic}」时，踩过最费时间的一个坑是什么？评论区互相排个雷，我挑高频问题下期专门出一篇图解！`,
    },
    {
      id: 'next',
      labelKey: 'commentPrompt_next',
      text: `这篇先讲了最核心的框架，下一篇大家更想看「具体工具实操对比」还是「避坑核对清单」？直接留言告诉我～`,
    },
  ];

  const faqs = [
    {
      id: 'template',
      labelKey: 'commentFaq_template',
      text: '清单文字版都在正文和图文卡片里完整写出来了，直接截图保存就能对照用～如果有哪一步没看明白，直接在这里问我，我按你的具体情况补说明。',
    },
    {
      id: 'beginner',
      labelKey: 'commentFaq_beginner',
      text: '新手完全可以从第一步开始小步试跑，不需要一次全套照搬；先挑自己本周最频繁遇到的一件事用起来，顺手了再慢慢叠加。',
    },
  ];

  return { pinned, prompts, faqs };
}

export function buildCommentOpsPrompt(note) {
  return `请结合当前笔记《${note?.title || '未命名'}》的正文与读者受众，为我定制一套高互动且零违规引流风险的小红书评论区运营包：\n1. 1 条作者置顶补充自评（补充 1 个正文没展开的细节 + 合集引导）；\n2. 3 条不同切角的冷启动互动提问（低门槛投票 / 痛点共鸣 / 下期选题征集）；\n3. 2 条常见读者追问的真诚克制回复模板。\n不要修改原笔记正文，直接以对话形式输出给我复制。`;
}

export function analyzePostMetrics(raw) {
  const m = raw && typeof raw === 'object' ? raw : {};
  const num = v => { const n = Number(v); return Number.isFinite(n) && n >= 0 ? n : 0; };
  const views = num(m.views);
  const ctr = Math.min(100, num(m.ctr));
  const likes = num(m.likes);
  const saves = num(m.saves);
  const comments = num(m.comments);
  const follows = num(m.follows);
  const hasData = views > 0 || ctr > 0 || likes > 0 || saves > 0 || comments > 0 || follows > 0;
  const totalInteractions = likes + saves + comments;
  const engagementRate = views > 0 ? Number(((totalInteractions / views) * 100).toFixed(1)) : null;
  const saveToLikeRatio = likes > 0 ? Number((saves / likes).toFixed(2)) : null;
  const followRate = views > 0 && follows > 0 ? Number(((follows / views) * 100).toFixed(2)) : null;

  const insights = [];
  let nextMove = 'iterate';
  if (hasData) {
    if (ctr > 0 && ctr < 5) {
      insights.push({ id: 'lowCtr', tone: 'warn', titleKey: 'metricInsight_lowCtr', detailKey: 'metricInsightSub_lowCtr' });
      nextMove = 'remake';
    } else if (ctr >= 8) {
      insights.push({ id: 'strongCtr', tone: 'ok', titleKey: 'metricInsight_strongCtr', detailKey: 'metricInsightSub_strongCtr' });
    }
    if (saveToLikeRatio !== null && saveToLikeRatio >= 1.2) {
      insights.push({ id: 'highSave', tone: 'ok', titleKey: 'metricInsight_highSave', detailKey: 'metricInsightSub_highSave' });
      if (nextMove === 'iterate') nextMove = 'sequel';
    }
    if (engagementRate !== null && engagementRate >= 8) {
      insights.push({ id: 'highEngage', tone: 'ok', titleKey: 'metricInsight_highEngage', detailKey: 'metricInsightSub_highEngage' });
      if (nextMove === 'iterate') nextMove = 'sequel';
    } else if (views >= 500 && engagementRate !== null && engagementRate < 3) {
      insights.push({ id: 'lowEngage', tone: 'warn', titleKey: 'metricInsight_lowEngage', detailKey: 'metricInsightSub_lowEngage' });
    }
    if (views >= 500 && comments < 5) {
      insights.push({ id: 'lowComments', tone: 'warn', titleKey: 'metricInsight_lowComments', detailKey: 'metricInsightSub_lowComments' });
    }
  }
  return { hasData, views, ctr, likes, saves, comments, follows, totalInteractions, engagementRate, saveToLikeRatio, followRate, insights, nextMove };
}

export function buildDerivativeBrief(note, mode = 'sequel') {
  const title = String(note?.title || '上一篇笔记').trim();
  const memo = String(note?.metrics?.memo || '').trim();
  const memoPart = memo ? `\n上篇复盘要点：${memo}` : '';
  if (mode === 'remake') {
    return `基于《${title}》的核心干货价值，重新换一个更具反差感与点击力的标题切角、开头前三行和封面信息架构做二创（保留硬核方法论，彻底重构表达方式与视觉风格）。${memoPart}`;
  }
  return `作为《${title}》的爆款续篇（Vol.2）：承接读者最关心的进阶实操细节、常见踩坑边界与配套核对清单，避免重复上篇基础内容。${memoPart}`;
}

export function buildAccountWinningMemory(account, notes = []) {
  if (!account?.id || !Array.isArray(notes) || !notes.length) return { count: 0, topNotes: [], summaryPrompt: '' };
  const ranked = notes
    .filter(n => n.accountId === account.id && n.metrics && (Number(n.metrics.saves) > 0 || Number(n.metrics.likes) > 0 || Number(n.metrics.ctr) > 0 || Number(n.metrics.views) > 0 || Number(n.metrics.openRate) > 0 || Number(n.metrics.readThroughRate) > 0 || Number(n.metrics.shares) > 0 || Number(n.metrics.wowCount) > 0))
    .map(n => {
      const m = n.metrics;
      const isWc = n.platform === 'wechat';
      const views = Number(m.views) || 0;
      const ctr = Number(m.ctr) || 0;
      const openRate = Number(m.openRate ?? m.ctr) || 0;
      const readThroughRate = Number(m.readThroughRate) || 0;
      const likes = Number(m.likes) || 0;
      const saves = Number(m.saves) || 0;
      const shares = Number(m.shares) || 0;
      const wowCount = Number(m.wowCount) || 0;
      const saveRatio = likes > 0 ? Number((saves / likes).toFixed(2)) : null;
      const weight = isWc
        ? (shares * 4 + wowCount * 2 + openRate * 35 + readThroughRate * 15 + Math.min(views, 50000) * 0.04)
        : (saves * 2 + likes + ctr * 30 + Math.min(views, 20000) * 0.05);
      return { id: n.id, platform: n.platform, title: n.title || '未命名笔记', views, ctr, openRate, readThroughRate, likes, saves, shares, wowCount, saveRatio, memo: String(m.memo || '').trim(), weight };
    })
    .sort((a, b) => b.weight - a.weight)
    .slice(0, 3);
  if (!ranked.length) return { count: 0, topNotes: [], summaryPrompt: '' };
  const lines = [
    `【账号「${account.name || '当前账号'}」实盘高表现作品记忆（仅基于用户真实录入数据）】`,
    ...ranked.map((item, idx) => {
      const stats = item.platform === 'wechat'
        ? [
            item.views ? `阅读 ${item.views}` : '',
            item.openRate ? `打开率 ${item.openRate}%` : '',
            item.readThroughRate ? `完读率 ${item.readThroughRate}%` : '',
            item.shares ? `转发 ${item.shares}` : '',
            item.wowCount ? `在看 ${item.wowCount}` : '',
          ].filter(Boolean).join(' · ')
        : [
            item.views ? `浏览 ${item.views}` : '',
            item.ctr ? `点击率 ${item.ctr}%` : '',
            item.saves ? `收藏 ${item.saves}${item.saveRatio ? `（收赞比 ${item.saveRatio}x）` : ''}` : '',
          ].filter(Boolean).join(' · ');
      return `${idx + 1}. 《${item.title}》${stats ? `｜${stats}` : ''}${item.memo ? `｜复盘：${item.memo.slice(0, 90)}` : ''}`;
    }),
    '参考原则：【仅参考口吻、节奏与切角手感】绝对严禁照搬旧笔记主题或把当前新选题跑偏到上述旧作品的话题上；也严禁虚构任何数据。',
  ];
  return { count: ranked.length, topNotes: ranked, summaryPrompt: lines.join('\n') };
}

/* ==========================================================================
   v4.3 Pillar ②: Personal Voice DNA (Client Local) + Materials Auto-Recall RAG
   ========================================================================== */

const LOCAL_VOICE_CONNECTORS = [
  '说白了', '讲真', '换句话说', '坦白讲', '实话实说', '说到底', '关键在于', '反过来看',
  '先说结论', '别急着', '你有没有发现', '很多时候', '表面上看', '拆开来看', '往深了想',
  '大概率', '本质上', '核心问题是', '举个例子', '顺着这个逻辑', '有意思的是', '扎心的是',
  '其实', '但是', '不过', '所以', '重点是', '注意看', '千万别',
];

export function analyzeVoiceSamplesLocal(rawSamples = []) {
  const samples = (Array.isArray(rawSamples) ? rawSamples : [rawSamples])
    .map(s => String(s || '').trim())
    .filter(s => s.length >= 40)
    .slice(0, 10);
  if (!samples.length) {
    return {
      summary: '请粘贴 1–8 篇过往作品（每篇 ≥40 字）或一键导入本账号已写笔记。',
      cadence: '自然中短句交替，每段 3–4 句',
      openingHabits: ['直接抛出具体痛点或反差场景'],
      signaturePhrases: [],
      tabooTones: ['空洞官话', '爹味说教', '端架子格言体'],
      argumentStyle: '先给判断，再补具体场景与边界',
      sampleCount: 0, avgSentenceLen: 22, shortPunchRatio: 32, promptRule: '',
      updatedAt: new Date().toISOString(),
    };
  }
  const allText = samples.join('\n\n');
  const sentences = allText.replace(/#+\s*/g, '').split(/[。！？!?\n]+/u).map(s => s.trim()).filter(s => s.length >= 4);
  const totalSent = Math.max(1, sentences.length);
  const avgSentenceLen = Math.round(sentences.reduce((sum, s) => sum + Array.from(s).length, 0) / totalSent);
  const shortPunchRatio = Math.round((sentences.filter(s => Array.from(s).length <= 15).length / totalSent) * 100);
  const paragraphs = allText.split(/\n\s*\n/).map(p => p.trim()).filter(p => p.length >= 16);
  const avgParaLen = paragraphs.length ? Math.round(paragraphs.reduce((s, p) => s + Array.from(p).length, 0) / paragraphs.length) : 85;
  const dialogueWarmth = (allText.match(/你(?:会|可以|试|别|先|看|有没有)/gu) || []).length;
  const firstPersonCount = (allText.match(/我(?:们|自己|发现|一直|之前|平时|觉得|建议)/gu) || []).length;
  const dataDensity = (allText.match(/\d+(?:\.\d+)?(?:%|％|倍|万|亿|天|小时|分钟|元|块)/gu) || []).length;
  const questionRatio = sentences.filter(s => /[？?]/.test(s) || /为什么|怎么|是不是|有没有|难道/.test(s)).length / totalSent;

  const phraseHits = LOCAL_VOICE_CONNECTORS
    .map(p => ({ p, count: (allText.match(new RegExp(p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g')) || []).length }))
    .filter(x => x.count > 0)
    .sort((a, b) => b.count - a.count)
    .slice(0, 8)
    .map(x => x.p);

  const openings = samples.map(s => s.split(/\n+/)[0]?.trim() || '').filter(Boolean);
  const openingHabits = [];
  if (openings.some(o => /[？?]|为什么|怎么|有没有/.test(o))) openingHabits.push('擅长以直击痛点的设问或反问破题');
  if (openings.some(o => /\d/.test(o))) openingHabits.push('常用具体数字/时间锚点快速建立可信度');
  if (openings.some(o => /上周|昨天|前几天|有一次|朋友|同事|那年|那天/.test(o))) openingHabits.push('习惯从具体场景、切身小故事切入再展开观点');
  if (openings.some(o => /别再|千万别|其实|很多人|错|误区/.test(o))) openingHabits.push('偏爱反常识纠偏开局，第一时间制造信息反差');
  if (!openingHabits.length) openingHabits.push('开门见山直奔核心判断，不绕弯铺垫背景');

  const cadence = avgSentenceLen <= 18
    ? `明快短句流（均句 ${avgSentenceLen} 字，短句占比 ${shortPunchRatio}%），节奏利落、适合手机端快速扫读`
    : avgSentenceLen <= 28
      ? `长短句错落（均句 ${avgSentenceLen} 字，短句占比 ${shortPunchRatio}%，均段约 ${avgParaLen} 字），有口语呼吸感又有论证纵深`
      : `沉稳叙事长句流（均句 ${avgSentenceLen} 字，均段约 ${avgParaLen} 字），信息密度高、适合深度专栏娓娓道来`;

  const styleTraits = [];
  if (dialogueWarmth >= 3) styleTraits.push('高频使用第二人称「你」与读者面对面交流');
  if (firstPersonCount >= 2) styleTraits.push('带有克制真实的个人视角与经验复盘感');
  if (dataDensity >= 3) styleTraits.push('善用具体数字、时间成本与量化对比支撑论点');
  if (questionRatio >= 0.14) styleTraits.push('善用追问与设问推进思考节奏');
  if (!styleTraits.length) styleTraits.push('重逻辑拆解与实际取舍，观点明确但不极端');
  const argumentStyle = styleTraits.join('；');

  const tabooTones = ['拒绝「在当今社会/总而言之/综上所述」等 AI 官话', '避免端着架子的说教口吻与空洞排比'];
  if (avgSentenceLen >= 22) tabooTones.push('不要把连贯段落硬切碎成满屏 10 字装酷格言');
  if (!/[!！]{2,}/.test(allText)) tabooTones.push('保持克制标点，不使用廉价感叹号轰炸或情绪焦虑营销');

  const summary = `基于 ${samples.length} 篇样本文本提取：${cadence}；${argumentStyle}。`;
  const promptRule = [
    '【账号个人文风指纹 Voice DNA（强约束，写得像作者本人而非通用 AI）】',
    `- 句式节奏：${cadence}`,
    `- 开篇习惯：${openingHabits.join('；')}`,
    `- 论证与视角：${argumentStyle}`,
    ...(phraseHits.length ? [`- 可自然穿插的个人常用过渡语（适量使用勿机械堆砌）：${phraseHits.join(' / ')}`] : []),
    `- 严禁腔调：${tabooTones.join('；')}`,
  ].join('\n');

  return {
    summary, cadence, openingHabits: openingHabits.slice(0, 6), signaturePhrases: phraseHits.slice(0, 12),
    tabooTones: tabooTones.slice(0, 8), argumentStyle, sampleCount: samples.length, avgSentenceLen,
    shortPunchRatio, promptRule, updatedAt: new Date().toISOString(),
  };
}

const RAG_STOPWORDS = new Set([
  '的', '了', '和', '是', '在', '我', '你', '他', '她', '它', '们', '这', '那', '一个', '一种',
  '如何', '怎么', '什么', '为什么', '关于', '以及', '或者', '但是', '因为', '所以', '如果', '可以',
  '需要', '使用', '通过', '进行', '这个', '那个', '一些', '很多', '非常', '比较', '其实', '就是',
  '写一篇', '小红书', '公众号', '文章', '笔记', '内容', '分享', '干货', '攻略', '指南',
]);

function extractRagTokens(text) {
  const raw = String(text || '').toLowerCase();
  const tokens = new Set();
  // Latin / alphanumeric keywords (e.g. deepseek, kimi, notion, 2026, ai, sop)
  for (const m of raw.matchAll(/[a-z][a-z0-9.+-]{1,24}|\d{2,4}(?:%|％|元|块|天|小时|分钟|万|亿)?/gi)) {
    const w = m[0].toLowerCase();
    if (w.length >= 2) tokens.add(w);
  }
  // Chinese 2-char and 3-char meaningful n-grams
  for (const seg of raw.matchAll(/[\u4e00-\u9fff]{2,}/g)) {
    const s = seg[0];
    if (s.length <= 4 && !RAG_STOPWORDS.has(s)) tokens.add(s);
    for (let i = 0; i <= s.length - 2; i++) {
      const bi = s.slice(i, i + 2);
      if (!RAG_STOPWORDS.has(bi)) tokens.add(bi);
    }
    for (let i = 0; i <= s.length - 3; i++) {
      const tri = s.slice(i, i + 3);
      if (!RAG_STOPWORDS.has(tri)) tokens.add(tri);
    }
  }
  return tokens;
}

/**
 * Local Semantic Auto-Recall (lightweight bilingual RAG) for the user's Personal Materials Vault.
 * Automatically scores and surfaces the most relevant verified cases, tool stacks, quotes & boundaries.
 */
export function recallRelevantMaterials(queryText, vault = [], { limit = 4, minScore = 0.06 } = {}) {
  const query = String(queryText || '').trim();
  if (!query || !Array.isArray(vault) || !vault.length) return [];
  const qTokens = extractRagTokens(query);
  if (!qTokens.size) return [];

  const scored = vault
    .filter(item => item && (item.title || item.content))
    .map(item => {
      const titleTokens = extractRagTokens(item.title || '');
      const bodyTokens = extractRagTokens(item.content || '');
      const matched = [];
      let score = 0;
      for (const tok of qTokens) {
        const lenBonus = tok.length >= 3 ? 1.4 : 1.0;
        if (titleTokens.has(tok)) {
          score += 2.4 * lenBonus;
          matched.push(tok);
        } else if (bodyTokens.has(tok)) {
          score += 1.0 * lenBonus;
          matched.push(tok);
        }
      }
      // Normalize by sqrt(query size) so short and long prompts stay comparable
      const norm = score / Math.max(2.5, Math.sqrt(qTokens.size) * 2.2);
      const uniqueMatches = [...new Set(matched)].sort((a, b) => b.length - a.length).slice(0, 4);
      return { item, score: Number(norm.toFixed(3)), matchedKeywords: uniqueMatches };
    })
    .filter(entry => entry.score >= minScore && entry.matchedKeywords.length > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
  return scored;
}

export function formatRecalledMaterialsBlock(recalledItems = []) {
  const list = (Array.isArray(recalledItems) ? recalledItems : [])
    .map(x => x?.item || x)
    .filter(x => x && (x.title || x.content));
  if (!list.length) return '';
  const catNames = { case: '真实案例', tool: '实测工具', quote: '个人金句', boundary: '适用边界' };
  return [
    '【账号个人素材库自动召回（可选参考，仅当与当前选题直接相关时才自然顺带提及；严禁为了硬塞这些素材而篡改或跑偏用户原选题！）】',
    ...list.map((m, i) => `${i + 1}. [${catNames[m.category] || '素材'}] ${m.title || '个人素材'}：${String(m.content || '').trim()}`),
  ].join('\n');
}

/* ==========================================================================
   v4.3 Pillar ③: Omni-Channel Repurpose Factory (一鱼多吃全渠道内容杠杆工厂)
   ========================================================================== */

const SAFE_SCRUB_RULES = [
  [/加我?微信|加\s*v\s*x|加\s*V\b|私信领资料|扫码加群|微信号/gi, '看主页置顶合集'],
  [/私聊发你|私信我发/gi, '评论区留言关键词'],
  [/全网最全|绝对有效|100%成功|稳赚/gi, '实操可复用'],
];

function scrubThrottlePhrases(text) {
  let out = String(text || '');
  for (const [re, repl] of SAFE_SCRUB_RULES) out = out.replace(re, repl);
  return out;
}

function clampXhsTitle(raw, maxLen = 20) {
  const clean = String(raw || '').replace(/==|\*\*|#/g, '').replace(/\s+/g, ' ').trim();
  const chars = Array.from(clean);
  return chars.length <= maxLen ? clean : chars.slice(0, maxLen).join('');
}

function extractNoteKeyPoints(note) {
  const body = String(note?.body || '').trim();
  const headings = [];
  const paragraphs = [];
  for (const line of body.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const hm = /^#{1,3}\s+(.+)/.exec(trimmed);
    if (hm) {
      headings.push(hm[1].replace(/^\d+[.、\s]+/, '').trim());
    } else if (!trimmed.startsWith('![') && trimmed.length >= 16) {
      paragraphs.push(trimmed.replace(/^[-*•>\s]+/, '').replace(/==|\*\*/g, '').trim());
    }
  }
  const pagePoints = (note?.pages || [])
    .slice(1)
    .map(p => ({ heading: String(p.heading || '').trim(), copy: String(p.copy || '').trim() }))
    .filter(p => p.heading || p.copy);
  return { headings, paragraphs, pagePoints };
}

/**
 * Turns ANY single WeChat long-form essay OR Xiaohongshu note into a full Omni-Channel Leverage Package:
 * 1) 3 distinct Xiaohongshu carousel note drafts (Checklist / Contrarian / Pitfall Story) with pages & styles
 * 2) 1 timed 60-second short-video / spoken-word script (4 beats + B-roll + pacing)
 * 3) 3 WeChat Moments share copy variants
 * 4) Cold-start pinned comment + 3 discussion starters + 3 anti-throttle DM/lead-magnet scripts
 */
export function buildOmniChannelPackage(note, account = null) {
  const rawTitle = String(note?.title || '未命名主题').replace(/==|\*\*/g, '').trim();
  const coreTopic = rawTitle.replace(/[？?！!。，,：:｜|].*$/, '').trim() || rawTitle.slice(0, 14);
  const shortCore = Array.from(coreTopic).slice(0, 11).join('');
  const { headings, paragraphs, pagePoints } = extractNoteKeyPoints(note);
  const baseTags = (note?.topics || []).map(t => String(t || '').replace(/^#+/, '').trim()).filter(Boolean);
  const sig = account?.signature || account?.name || note?.author || '';

  const p1 = headings[0] || pagePoints[0]?.heading || '第一步：先看清核心卡点';
  const p2 = headings[1] || pagePoints[1]?.heading || '第二步：锁定高杠杆动作';
  const p3 = headings[2] || pagePoints[2]?.heading || '第三步：建立可复用核对单';
  const d1 = (pagePoints[0]?.copy || paragraphs[0] || '先把问题拆小，只聚焦 1 个最影响结果的变量。').slice(0, 110);
  const d2 = (pagePoints[1]?.copy || paragraphs[1] || '固定工具与执行节奏，避免每次从零摸索浪费精力。').slice(0, 110);
  const d3 = (pagePoints[2]?.copy || paragraphs[2] || '保留检查点与适用边界，24 小时内先跑通最小闭环。').slice(0, 110);
  const leadSentence = (note?.digest || paragraphs[0] || `关于「${rawTitle}」，最容易踩坑的地方其实不在努力程度，而在执行顺序。`).slice(0, 95);

  const mkTags = extra => [...new Set([...baseTags, ...extra])].slice(0, 6);

  // 1. Three contrasting Xiaohongshu carousel note variants
  const xhsVariants = [
    {
      id: 'xhs-checklist',
      badge: '干货收藏清单版',
      funnel: 'save',
      styleId: 'kinfolk-linen',
      title: clampXhsTitle(`${shortCore}：直接抄的3步清单`),
      body: [
        `很多人研究「${rawTitle}」越看越乱，其实把动作拆成 3 步就能直接落地👇`,
        '',
        `01｜${p1}\n${d1}`,
        '',
        `02｜${p2}\n${d2}`,
        '',
        `03｜${p3}\n${d3}`,
        '',
        '📌 建议先收藏，下次实操前对照这 3 条逐项打勾，省掉一半试错时间。你卡在哪一步？评论区说说👇',
      ].join('\n'),
      topics: mkTags(['实操清单', '效率工作流', '干货收藏']),
      pages: [
        { id: 'omni-c1', heading: clampXhsTitle(`${shortCore}3步实操清单`, 20), copy: `不讲虚的，直接照着打勾：\n01 ${p1.slice(0, 16)}\n02 ${p2.slice(0, 16)}\n03 ${p3.slice(0, 16)}`, template: 'cover' },
        { id: 'omni-c2', heading: clampXhsTitle(`01 ${p1}`, 24), copy: d1, template: 'steps' },
        { id: 'omni-c3', heading: clampXhsTitle(`02 ${p2}`, 24), copy: d2, template: 'cards' },
        { id: 'omni-c4', heading: clampXhsTitle(`03 ${p3}`, 24), copy: `${d3}\n\n✅ 发前/做前自查：先跑通 1 次最小闭环`, template: 'cards' },
      ],
    },
    {
      id: 'xhs-contrarian',
      badge: '反常识争议观点版',
      funnel: 'traffic',
      styleId: 'ft-salmon',
      title: clampXhsTitle(`别再盲目做${shortCore}了！真相对比`),
      body: [
        `说句扎心的大实话：90% 的人在「${rawTitle}」上使错了劲。`,
        '',
        `❌ 常见低效做法：只顾着堆信息、抄表面模板，却忽略底层前提。`,
        `✅ 真正拉开差距的解法：`,
        `· ${p1} — ${d1.slice(0, 68)}`,
        `· ${p2} — ${d2.slice(0, 68)}`,
        '',
        `别被焦虑牵着走，看懂取舍边界比拼命更重要。你认同这个判断吗？评论区聊聊不同看法👇`,
      ].join('\n'),
      topics: mkTags(['反常识', '深度拆解', '认知差']),
      pages: [
        { id: 'omni-v1', heading: clampXhsTitle(`别再盲目${shortCore}`, 20), copy: `为什么越努力越没效果？\n1 张图看清「低效盲干 vs 精准解法」的真实差距`, template: 'cover' },
        { id: 'omni-v2', heading: '低效做法 vs 高效解法对比', copy: `切入方式：凭感觉堆砌 vs ${p1.slice(0, 22)}\n核心动作：贪多求全 vs ${p2.slice(0, 22)}\n结果复盘：做完即忘 vs ${p3.slice(0, 22)}`, template: 'comparison' },
        { id: 'omni-v3', heading: clampXhsTitle(p2, 24), copy: d2, template: 'editorial' },
        { id: 'omni-v4', heading: '一条真实取舍结论', copy: `${leadSentence}\n—— ${sig || '实战复盘笔记'}`, template: 'quote' },
      ],
    },
    {
      id: 'xhs-story',
      badge: '避坑复盘故事版',
      funnel: 'trust',
      styleId: 'monocle-olive',
      title: clampXhsTitle(`踩完坑才懂：${shortCore}这样才稳`),
      body: [
        `复盘完「${rawTitle}」的全过程，最想提醒新手避开这 3 个隐形坑：`,
        '',
        `1️⃣ 一开始最容易犯的错：${p1}\n👉 破局点：${d1}`,
        '',
        `2️⃣ 中段最容易卡死的地方：${p2}\n👉 破局点：${d2}`,
        '',
        `3️⃣ 决定能不能长期跑下去的关键：${p3}\n👉 破局点：${d3}`,
        '',
        '把走过的弯路整理成这一篇，希望能帮你少走一半冤枉路。想看下一期细分案例可以点个关注✨',
      ].join('\n'),
      topics: mkTags(['避坑指南', '真实复盘', '新手必看']),
      pages: [
        { id: 'omni-s1', heading: clampXhsTitle(`${shortCore}避坑复盘`, 20), copy: `少走一半弯路的 3 个关键转折：\n起手别踩坑 · 中段守节奏 · 收口留复盘`, template: 'cover' },
        { id: 'omni-s2', heading: '从踩坑到跑通的 3 个阶段', copy: `阶段 1：${p1.slice(0, 24)}，${d1.slice(0, 32)}\n阶段 2：${p2.slice(0, 24)}，${d2.slice(0, 32)}\n阶段 3：${p3.slice(0, 24)}，${d3.slice(0, 32)}`, template: 'timeline' },
        { id: 'omni-s3', heading: clampXhsTitle(`避坑核心：${p3}`, 24), copy: d3, template: 'cards' },
        { id: 'omni-s4', heading: '给同类人的 3 条底线提醒', copy: `边界一：不盲目照搬不适合自己体量的做法\n边界二：先跑通单点，再谈规模放大\n边界三：每次复盘只留 1 条下周可改动作`, template: 'steps' },
      ],
    },
  ];

  // 2. 60-second timed spoken-word / short-video script
  const videoBeats = [
    {
      id: 'hook', time: '00:00–00:04', label: '前 3 秒强钩子',
      visual: '[近景直视镜头 · 字幕放大高亮关键词]',
      spoken: `刷到这条先别划走！关于「${shortCore}」，绝大多数人从第一步就做反了。`,
    },
    {
      id: 'pain', time: '00:04–00:15', label: '痛点代入共鸣',
      visual: '[切 B-roll 真实操作/场景画面 · 节奏轻快]',
      spoken: `${leadSentence}（停顿半秒）看着好像很努力，其实精力全耗在了最不产出的环节上。`,
    },
    {
      id: 'core', time: '00:15–00:48', label: '核心三步拆解',
      visual: '[屏幕右侧依次弹出 1/2/3 步骤标签卡片]',
      spoken: `真正管用的方法就三步：第一，${p1}——${d1.slice(0, 56)}；第二，${p2}——${d2.slice(0, 56)}；第三，也是最容易被忽略的，${p3}——${d3.slice(0, 56)}。`,
    },
    {
      id: 'cta', time: '00:48–01:00', label: '收口反转与留存',
      visual: '[切回本人画面 · 底部弹出收藏提示条]',
      spoken: `说白了，不是你不够拼，是顺序没对。这条建议先点个赞存下来，下次直接照着做；你现在卡在哪一步？打在评论区，我挑高频问题下期专门拆！`,
    },
  ];
  const fullVideoText = videoBeats.map(b => `【${b.time} ${b.label}】\n${b.visual}\n口播：${b.spoken}`).join('\n\n');
  const spokenChars = Array.from(videoBeats.map(b => b.spoken).join('')).length;
  const videoScript = {
    beats: videoBeats,
    fullText: fullVideoText,
    charCount: spokenChars,
    estSeconds: Math.max(25, Math.round(spokenChars / 4.2)),
  };

  // 3. Three WeChat Moments share copy variants
  const momentsPosts = [
    {
      id: 'pro', label: '专业干货推荐版',
      text: `花了几天把「${rawTitle}」彻底拆透了。\n\n不讲大词，重点讲清 3 件事：\n1. ${p1}\n2. ${p2}\n3. ${p3}\n\n如果你最近也在这个问题上反复内耗，建议花 3 分钟读完，评论区放直达入口👇`,
    },
    {
      id: 'chat', label: '老友聊天感悟版',
      text: `最近跟几个朋友聊起「${shortCore}」，发现大家卡住的地方惊人地相似——${leadSentence}\n\n索性把前前后后的实操思路整理成了这篇，少点套话，全是能直接拿来用的细节。`,
    },
    {
      id: 'hook', label: '反差悬念钓点击版',
      text: `以前我也以为「${shortCore}」靠多看资料就能解决，直到亲自复盘才发现——方向错了，越勤快越偏。\n\n这篇把最容易踩的坑和真正省力的 3 步解法写明白了，点开看第 2 部分就值回时间。`,
    },
  ];

  // 4. Cold-start comment & anti-throttle lead-magnet funnel
  const commentFunnel = {
    pinned: scrubThrottlePhrases(`📌 补充一条课代表速查：这篇里最建议立刻照做的是第 2 步「${p2}」。大家如果结合自己场景有具体卡点，直接在评论区留言，我看到都会逐条回复～`),
    prompts: [
      { id: 'q1', label: '低门槛投票提问', text: `做个小调研：关于「${shortCore}」，你目前最头疼的是 A.${p1.slice(0, 14)} 还是 B.${p2.slice(0, 14)}？评论区扣个字母我来对症出续篇👇` },
      { id: 'q2', label: '场景征集互动', text: `如果你正在实操中遇到特殊情况，可以把你的使用场景打在评论区，点赞最高的 3 个问题我下周专门做拆解！` },
      { id: 'q3', label: '反差讨论钩子', text: `有人觉得第 2 步太保守，也有人觉得刚好够用——你的真实体验是哪一种？欢迎来杠（理性讨论）` },
    ],
    safeDmGuides: [
      { id: 'dm1', label: '合规合集引流（零限流词）', text: scrubThrottlePhrases(`这套「${shortCore}」配套检查清单我已经整理进主页置顶合集里啦，点头像进主页第一条就能直接自取，不用到处翻～`) },
      { id: 'dm2', label: '评论互动触发留存', text: scrubThrottlePhrases(`需要完整版步骤模板的宝子，评论区留一句「清单」，方便我统计人数把进阶版一起更新进系列专栏！`) },
      { id: 'dm3', label: '公众号深度长文承接', text: scrubThrottlePhrases(`小红书图文篇幅有限，完整数据拆解和长文版已经同步收进同名专栏合集，想看深度复盘的朋友搜主页简介里的专栏名就能找到。`) },
    ],
  };

  return { xhsVariants, videoScript, momentsPosts, commentFunnel };
}

export function buildOmniAiRefinementPrompt(note, section = 'video') {
  const title = note?.title || '当前作品';
  if (section === 'video') {
    return `请基于当前文章《${title}》，帮我润色成一份更具镜头感与网感的 60 秒口播短视频逐字稿（约 240–280 字）：前 3 秒必须用反差钩子留人，口语自然像真人聊天、多用短句气口，标出关键画面提示与结尾互动引导，不写空洞套话。`;
  }
  if (section === 'moments') {
    return `请基于《${title}》，写 3 条不同风格的朋友圈转发推荐语（专业干货版 / 真诚聊天版 / 反差悬念版），每条 80–140 字，自然不广告感，让人愿意点开阅读。`;
  }
  return `请基于《${title}》，提炼 3 个不同切入点的小红书图文衍生角度（收藏清单 / 反常识观点 / 避坑故事），每个给出 ≤20 字高点击标题和 4 页分镜结构。`;
}

/**
 * Lightweight Option-2 export: turns the current note into a copy/download-ready
 * 60-second spoken storyboard & teleprompter Markdown script (for 剪映 / 即梦 / 提词器).
 */
export function buildSpokenStoryboardMarkdown(note, account = null) {
  const title = String(note?.title || '未命名作品').replace(/==|\*\*/g, '').trim() || '未命名作品';
  const omni = buildOmniChannelPackage(note, account);
  const { headings, paragraphs } = extractNoteKeyPoints(note);
  const contentPages = (Array.isArray(note?.pages) ? note.pages : []).slice(1).filter(p => String(p?.heading || p?.copy || '').trim());
  const firstLine = (paragraphs[0] || note?.digest || note?.idea || title).replace(/\s+/g, ' ').trim();
  const lastLine = (paragraphs.length > 1 ? paragraphs[paragraphs.length - 1] : '').replace(/\s+/g, ' ').trim();

  let beats;
  if (contentPages.length >= 2) {
    const picked = contentPages.slice(0, 3);
    const stepSlots = picked.length === 2
      ? ['00:15–00:32', '00:32–00:48']
      : ['00:14–00:26', '00:26–00:38', '00:38–00:50'];
    const hookSpoken = `刷到这条先别划走！关于「${Array.from(title).slice(0, 14).join('')}」，很多人其实第一步就想反了：${Array.from(firstLine).slice(0, 48).join('')}`;
    const coreBeats = picked.map((p, idx) => {
      const hd = String(p.heading || headings[idx] || `核心要点 ${idx + 1}`).trim();
      const rawCopy = String(p.copy || '').replace(/\r?\n+/g, '；').replace(/\s+/g, ' ').trim();
      const spokenDetail = Array.from(rawCopy).slice(0, 68).join('') || hd;
      return {
        id: `core-${idx + 1}`,
        time: stepSlots[idx],
        label: `第 ${idx + 1} 拍 · ${Array.from(hd).slice(0, 14).join('')}`,
        visual: `[画面切入第 ${idx + 2} 张图卡 · 大字高亮「${Array.from(hd).slice(0, 16).join('')}」]`,
        spoken: `${idx === 0 ? '先看第一点，' : idx === 1 ? '紧接着第二点，' : '最后也是最关键的一点，'}${hd}——${spokenDetail}`,
      };
    });
    const ctaText = lastLine && Array.from(lastLine).length >= 12
      ? `${Array.from(lastLine).slice(0, 52).join('')}。觉得有用记得先收藏，你在实操中卡在哪一步？评论区聊聊。`
      : `说白了，选对顺序比硬拼更省力。这条建议先点个赞存下来，对照着做一遍；评论区告诉我你最关心哪一环？`;
    beats = [
      {
        id: 'hook',
        time: '00:00–00:04',
        label: '黄金开场 · 3 秒钩子',
        visual: '[出镜近景 / 封面大字直击 · 高亮核心反差词]',
        spoken: hookSpoken,
      },
      {
        id: 'context',
        time: '00:04–00:14',
        label: '痛点与背景切入',
        visual: '[切 B-roll 实拍或操作录屏 · 字幕逐句弹出]',
        spoken: Array.from(firstLine).length > 48
          ? Array.from(firstLine).slice(0, 72).join('')
          : `很多人花了不少精力却迟迟看不到回报，问题往往卡在关键细节没对齐。`,
      },
      ...coreBeats,
      {
        id: 'cta',
        time: '00:50–01:00',
        label: '收口与评论互动',
        visual: '[切回主画面 · 底部弹出收藏/关注引导条]',
        spoken: ctaText,
      },
    ];
  } else {
    beats = omni.videoScript.beats;
  }

  const spokenText = beats.map(b => b.spoken).join('\n\n');
  const charCount = Array.from(beats.map(b => b.spoken).join('')).length;
  const estSeconds = Math.max(25, Math.round(charCount / 4.2));
  const cleanCell = str => String(str || '').replace(/\|/g, '\\|').replace(/\r?\n+/g, ' ');
  const tableRows = beats.map((b, i) => `| 0${i + 1} | ${cleanCell(b.time)} | ${cleanCell(b.label)} | ${cleanCell(b.visual)} | ${cleanCell(b.spoken)} |`);
  const markdown = [
    `# 《${title}》60 秒口播分镜稿`,
    '',
    `> 适用工具：剪映 / 即梦 / 提词器 · 预计时长约 ${estSeconds} 秒（纯口播约 ${charCount} 字）`,
    '',
    '## 分镜节奏表',
    '',
    '| 镜号 | 时间轴 | 阶段 | 画面与字幕提示 | 口播词 |',
    '| --- | --- | --- | --- | --- |',
    ...tableRows,
    '',
    '## 纯口播提词稿（直接复制进剪映 / 提词器）',
    '',
    spokenText,
    '',
  ].join('\n');

  return { title, beats, markdown, spokenText, charCount, estSeconds };
}

/* ==========================================================================
   v4.3 Pillar ④: Analytics Text Parser + Post-Publish Attribution & Rescue
   ========================================================================== */

function parseCompactNum(raw) {
  const clean = String(raw || '').replace(/[,，\s]/g, '').trim();
  const m = /^(\d+(?:\.\d+)?)(万|w|W|千|k|K)?$/.exec(clean);
  if (!m) return null;
  let val = Number(m[1]);
  if (!Number.isFinite(val)) return null;
  if (m[2] === '万' || m[2] === 'w' || m[2] === 'W') val *= 10000;
  else if (m[2] === '千' || m[2] === 'k' || m[2] === 'K') val *= 1000;
  return Math.round(val);
}

/** Deterministic parser for copied Xiaohongshu / WeChat creator backend metrics text. */
export function parseAnalyticsText(rawText, platform = 'xiaohongshu') {
  const text = String(rawText || '').replace(/\r\n?/g, '\n');
  if (!text.trim()) return {};
  const out = {};
  const grabCount = regex => {
    const m = regex.exec(text);
    if (!m) return undefined;
    const n = parseCompactNum(m[1]);
    return n !== null && n >= 0 ? n : undefined;
  };
  const grabPct = regex => {
    const m = regex.exec(text);
    if (!m) return undefined;
    const n = Number(m[1]);
    return Number.isFinite(n) && n >= 0 && n <= 100 ? Number(n.toFixed(2)) : undefined;
  };

  const views = grabCount(/(?:曝光|观看|浏览|小眼睛|阅读(?:人数|量|数)?|views?)\s*[:：]?\s*(\d[\d,.]*(?:万|w|千|k)?)/i);
  if (views !== undefined) out.views = views;
  const ctr = grabPct(/(?:封面点击率|点击率|CTR)\s*[:：]?\s*(\d+(?:\.\d+)?)\s*%?/i);
  if (ctr !== undefined) out.ctr = ctr;
  const likes = grabCount(/(?:点赞|赞|likes?)\s*[:：]?\s*(\d[\d,.]*(?:万|w|千|k)?)/i);
  if (likes !== undefined) out.likes = likes;
  const saves = grabCount(/(?:收藏|saves?|collects?)\s*[:：]?\s*(\d[\d,.]*(?:万|w|千|k)?)/i);
  if (saves !== undefined) out.saves = saves;
  const comments = grabCount(/(?:评论|留言|comments?)\s*[:：]?\s*(\d[\d,.]*(?:万|w|千|k)?)/i);
  if (comments !== undefined) out.comments = comments;
  const follows = grabCount(/(?:涨粉|新增关注|净增关注|关注|follows?)\s*[:：]?\s*(\d[\d,.]*(?:万|w|千|k)?)/i);
  if (follows !== undefined) out.follows = follows;

  if (platform === 'wechat' || /打开率|完读率|转发|在看|划线/.test(text)) {
    const openRate = grabPct(/(?:打开率|送达阅读率|open\s*rate)\s*[:：]?\s*(\d+(?:\.\d+)?)\s*%?/i);
    if (openRate !== undefined) out.openRate = openRate;
    const readThroughRate = grabPct(/(?:完读率|读完率|read\s*through)\s*[:：]?\s*(\d+(?:\.\d+)?)\s*%?/i);
    if (readThroughRate !== undefined) out.readThroughRate = readThroughRate;
    const shares = grabCount(/(?:分享|转发|shares?)\s*[:：]?\s*(\d[\d,.]*(?:万|w|千|k)?)/i);
    if (shares !== undefined) out.shares = shares;
    const wowCount = grabCount(/(?:在看|推荐|wow)\s*[:：]?\s*(\d[\d,.]*(?:万|w|千|k)?)/i);
    if (wowCount !== undefined) out.wowCount = wowCount;
    const highlights = grabCount(/(?:划线|金句划线|highlights?)\s*[:：]?\s*(\d[\d,.]*(?:万|w|千|k)?)/i);
    if (highlights !== undefined) out.highlights = highlights;
  }
  return out;
}

/**
 * Classifies a tracked note into a concrete post-publish operational archetype with a 1-click rescue play.
 */
export function diagnoseNotePerformance(note) {
  const m = note?.metrics;
  if (!m) return null;
  const isWc = note?.platform === 'wechat';
  const views = Number(m.views) || 0;
  const ctr = Number(m.ctr) || 0;
  const likes = Number(m.likes) || 0;
  const saves = Number(m.saves) || 0;
  const comments = Number(m.comments) || 0;
  const follows = Number(m.follows) || 0;
  const openRate = Number(m.openRate ?? m.ctr) || 0;
  const readThrough = Number(m.readThroughRate) || 0;
  const shares = Number(m.shares) || 0;
  const hasAny = views > 0 || ctr > 0 || likes > 0 || saves > 0 || openRate > 0 || readThrough > 0 || shares > 0;
  if (!hasAny) return null;

  const saveToLike = likes > 0 ? Number((saves / likes).toFixed(2)) : (saves > 0 ? 1.5 : 0);
  const engageRate = views > 0 ? Number((((likes + saves + comments + shares) / views) * 100).toFixed(2)) : 0;
  const followRate = views > 0 ? Number(((follows / views) * 100).toFixed(2)) : 0;

  if (isWc) {
    if (openRate > 0 && openRate < 4.5 && (readThrough >= 42 || (views > 0 && shares / views >= 0.03))) {
      return {
        archetype: 'hidden-gem', tone: 'warn',
        badge: '好文被标题埋没',
        diagnosis: `打开率 ${openRate}% 偏低，但完读/转发表现强劲（完读 ${readThrough || '—'}% · 转发 ${shares}）——内容本身过硬，只需重做 3 套更有悬念张力的标题与 2.35:1 封面二次分发。`,
        actionType: 'remake-cover', actionLabel: '抢救：只重做封面与标题',
        rescueInstruction: `保留《${note.title}》核心正文与论据，仅重写 5 个更具信息反差与点击欲的新主标题、转发摘要与 2.35:1 封面大字，解决打开率偏低（${openRate}%）的问题。`,
      };
    }
    if (openRate >= 6 && readThrough > 0 && readThrough < 30) {
      return {
        archetype: 'clickbait-drop', tone: 'danger',
        badge: '标题强但开头掉人',
        diagnosis: `打开率 ${openRate}% 很好，但完读率仅 ${readThrough}%——说明前 150 字入题太慢或中段节奏拖沓，建议砍掉铺垫直接抛冲突。`,
        actionType: 'revise-hook', actionLabel: '抢救：重写开头与节奏',
        rescueInstruction: `针对《${note.title}》完读率仅 ${readThrough}% 的问题，重写前 150 字黄金开篇（零铺垫直接抛冲突/现场细节），压缩中段冗长过渡段并强化章节推进感。`,
      };
    }
    if (openRate >= 6.5 || readThrough >= 48 || (views >= 1000 && shares / views >= 0.04)) {
      return {
        archetype: 'breakout-winner', tone: 'ok',
        badge: '爆款母体基因',
        diagnosis: `打开率/完读/传播力均达一线水准，建议立刻用「一鱼多吃」裂变 3 篇小红书图文，并沿着这个切角开第 2 篇深度续作！`,
        actionType: 'sequel-multiply', actionLabel: '裂变续篇 & 一鱼多吃',
        rescueInstruction: buildDerivativeBrief(note, 'sequel'),
      };
    }
  } else {
    if (ctr > 0 && ctr < 5.5 && (saveToLike >= 0.85 || engageRate >= 5 || saves >= 30)) {
      return {
        archetype: 'hidden-gem', tone: 'warn',
        badge: '低点击 · 高收藏遗珠',
        diagnosis: `封面点击率仅 ${ctr}% 拖了后腿，但点进来的人收藏意愿极高（收赞比 ${saveToLike}x · 收藏 ${saves}）！正文非常能打，强烈建议保留正文、只换 3 套高反差封面与标题二次重发。`,
        actionType: 'remake-cover', actionLabel: '抢救：重做高点击封面+标题',
        rescueInstruction: `《${note.title}》正文收藏表现极佳但封面点击率仅 ${ctr}%。请保留核心正文干货不变，重点重写 5 个带数字/强反差钩子的 ≤20 字新标题和全新高对比封面文案（第 1 页），让它在双列发现页一眼抓人。`,
      };
    }
    if ((ctr >= 7 || views >= 1500) && engageRate < 2.2 && saves < 20) {
      return {
        archetype: 'clickbait-drop', tone: 'danger',
        badge: '吸睛但互动偏弱',
        diagnosis: `点击/曝光已过关（CTR ${ctr || '—'}% · 浏览 ${views}），但互动率仅 ${engageRate}%——说明首屏兑现不够具体或缺少可收藏清单/行动点。`,
        actionType: 'revise-hook', actionLabel: '抢救：补实操密度与互动钩子',
        rescueInstruction: `《${note.title}》点击表现好但互动率仅 ${engageRate}%。请重写正文前 3 行直接给结论，并在中段补齐具体工具/数字/可打勾步骤清单，结尾加一个低门槛提问引导评论。`,
      };
    }
    if ((likes + saves) >= 80 && views >= 1000 && followRate < 0.45) {
      return {
        archetype: 'viral-no-follow', tone: 'info',
        badge: '高互动 · 低转粉',
        diagnosis: `赞藏表现亮眼（赞 ${likes} / 藏 ${saves}），但转粉率仅 ${followRate}%——读者认可单篇干货但还没建立「关注你还能持续看到什么」的预期，建议包装成固定系列 Vol.01/02 并强化账号人设钩子。`,
        actionType: 'series-hook', actionLabel: '注入系列 IP 续篇钩子',
        rescueInstruction: `承接高互动笔记《${note.title}》，升级成固定连载系列（标明 Vol.02 与合集预告），强化个人实测视角并在结尾埋下「下期继续拆解什么」的强关注钩子。`,
      };
    }
    if ((ctr >= 7.5 && (saveToLike >= 0.8 || saves >= 50)) || saves >= 120 || engageRate >= 8) {
      return {
        archetype: 'breakout-winner', tone: 'ok',
        badge: '已验证爆款基因',
        diagnosis: `点击与收藏双高（CTR ${ctr || '—'}% · 收藏 ${saves} · 收赞比 ${saveToLike}x），这是你账号的核心流量密码！立刻固化为账号爆款公式并裂变续篇/对比篇/避坑篇。`,
        actionType: 'sequel-multiply', actionLabel: '一键裂变爆款续作',
        rescueInstruction: buildDerivativeBrief(note, 'sequel'),
      };
    }
  }

  return {
    archetype: 'baseline', tone: 'neutral',
    badge: '稳健积累样本',
    diagnosis: `数据表现平稳，建议持续补充更多发布样本并对比不同视觉风格与标题句式，找出账号的爆款杠杆点。`,
    actionType: 'sequel-multiply', actionLabel: '衍生进阶续篇',
    rescueInstruction: buildDerivativeBrief(note, 'sequel'),
  };
}

/** Account-level attribution report distilling winning styles, title lengths, rescue queue & breakout winners. */
export function buildAccountAttributionReport(account, notes = []) {
  const scoped = (Array.isArray(notes) ? notes : []).filter(n => !account?.id || n.accountId === account.id);
  const diagnosed = scoped
    .map(n => ({ note: n, diag: diagnoseNotePerformance(n) }))
    .filter(x => x.diag);
  if (!diagnosed.length) {
    return { trackedCount: 0, breakouts: [], rescues: [], bestTitleBand: '', rules: [] };
  }
  const breakouts = diagnosed.filter(x => x.diag.archetype === 'breakout-winner');
  const rescues = diagnosed.filter(x => ['hidden-gem', 'clickbait-drop', 'viral-no-follow'].includes(x.diag.archetype));

  const topPool = breakouts.length ? breakouts : diagnosed.slice(0, 3);
  const avgTitleLen = Math.round(topPool.reduce((s, x) => s + Array.from(String(x.note.title || '')).length, 0) / topPool.length);
  const bestTitleBand = avgTitleLen > 0 ? `${Math.max(8, avgTitleLen - 3)}–${avgTitleLen + 3} 字` : '';

  const rules = [];
  if (breakouts.length) rules.push(`已验证 ${breakouts.length} 篇高转化爆款，优先围绕《${breakouts[0].note.title}》的切角继续深挖系列连载`);
  if (rescues.some(r => r.diag.archetype === 'hidden-gem')) rules.push(`有 ${rescues.filter(r => r.diag.archetype === 'hidden-gem').length} 篇「低点击高收藏」遗珠，换套高反差封面与标题重发 ROI 最高`);
  if (bestTitleBand) rules.push(`本账号高表现标题长度集中在 ${bestTitleBand}，建议新稿保持此节奏`);
  if (account?.voiceDna?.cadence) rules.push(`已绑定个人文风指纹：${account.voiceDna.cadence.slice(0, 48)}`);

  return {
    trackedCount: diagnosed.length,
    breakouts,
    rescues,
    bestTitleBand,
    rules,
  };
}

const VENDOR_PREFIX_LABELS = {
  openai: 'OpenAI',
  anthropic: 'Anthropic (Claude)',
  google: 'Google (Gemini)',
  deepseek: 'DeepSeek',
  qwen: 'Qwen / 通义',
  alibaba: 'Qwen / 通义',
  zhipu: 'Zhipu / GLM',
  'z-ai': 'Zhipu / GLM',
  moonshot: 'Moonshot / Kimi',
  moonshotai: 'Moonshot / Kimi',
  minimax: 'MiniMax',
  xai: 'xAI / Grok',
  'x-ai': 'xAI / Grok',
  'meta-llama': 'Meta / Llama',
  meta: 'Meta / Llama',
  mistralai: 'Mistral',
  mistral: 'Mistral',
  bytedance: 'ByteDance / 豆包',
  volcengine: 'ByteDance / 豆包',
  baidu: 'Baidu / 文心',
  tencent: 'Tencent / 混元',
};

function inferModelVendor(modelId) {
  const raw = String(modelId || '').trim();
  if (!raw) return 'Other';
  const slashIdx = raw.indexOf('/');
  if (slashIdx > 0) {
    const prefix = raw.slice(0, slashIdx).toLowerCase();
    if (VENDOR_PREFIX_LABELS[prefix]) return VENDOR_PREFIX_LABELS[prefix];
    const clean = raw.slice(0, slashIdx).trim();
    return clean ? clean.charAt(0).toUpperCase() + clean.slice(1) : 'Other';
  }
  const lower = raw.toLowerCase();
  if (/^(gpt|o1|o3|o4|chatgpt|codex)/.test(lower)) return 'OpenAI';
  if (/^claude/.test(lower)) return 'Anthropic (Claude)';
  if (/^(gemini|gemma|imagen)/.test(lower)) return 'Google (Gemini)';
  if (/^deepseek/.test(lower)) return 'DeepSeek';
  if (/^(qwen|qwq)/.test(lower)) return 'Qwen / 通义';
  if (/^(glm|chatglm)/.test(lower)) return 'Zhipu / GLM';
  if (/^(kimi|moonshot)/.test(lower)) return 'Moonshot / Kimi';
  if (/^(minimax|abab)/.test(lower)) return 'MiniMax';
  if (/^grok/.test(lower)) return 'xAI / Grok';
  if (/^(doubao|ep-|seed)/.test(lower)) return 'ByteDance / 豆包';
  if (/^(llama|meta-)/.test(lower)) return 'Meta / Llama';
  if (/^(mistral|mixtral|codestral|pixtral)/.test(lower)) return 'Mistral';
  if (/^(ernie|wenxin)/.test(lower)) return 'Baidu / 文心';
  if (/^hunyuan/.test(lower)) return 'Tencent / 混元';
  return 'Other';
}

/** Group model entries (strings or `{ id, name }`) by vendor while preserving encounter order. */
export function groupModelsByVendor(models = []) {
  const buckets = new Map();
  for (const item of Array.isArray(models) ? models : []) {
    const id = typeof item === 'string' ? item : item?.id;
    if (!id) continue;
    const vendor = inferModelVendor(id);
    if (!buckets.has(vendor)) buckets.set(vendor, []);
    buckets.get(vendor).push(item);
  }
  return Array.from(buckets.entries(), ([vendor, items]) => ({ vendor, models: items }));
}

export const TASK_HEALTH_THRESHOLDS = {
  slowMs: 45_000,
  stalledMs: 120_000,
  heavySlowMs: 60_000,
  heavyStalledMs: 180_000,
  queuedSlowMs: 15_000,
  recentFailureWindowMs: 15 * 60_000,
};

export function formatDurationCompact(ms) {
  const totalSec = Math.max(0, Math.floor((Number(ms) || 0) / 1000));
  if (totalSec < 60) return `${totalSec}s`;
  const totalMin = Math.floor(totalSec / 60);
  const sec = totalSec % 60;
  if (totalMin < 60) return `${totalMin}m ${String(sec).padStart(2, '0')}s`;
  const hrs = Math.floor(totalMin / 60);
  const min = totalMin % 60;
  return `${hrs}h ${String(min).padStart(2, '0')}m`;
}

export function modelLatencyKey(provider, model) {
  return `${String(provider || '').trim()}::${String(model || '').trim()}`;
}

export function formatLatencyMs(ms) {
  if (!Number.isFinite(ms) || ms < 0) return '';
  return ms < 1000 ? `${Math.round(ms)}ms` : `${(ms / 1000).toFixed(1)}s`;
}

export function isFavoriteModel(favorites, provider, model) {
  const p = String(provider || '').trim();
  const m = String(model || '').trim();
  if (!p || !m || !Array.isArray(favorites)) return false;
  return favorites.some(item => item?.provider === p && item?.model === m);
}

export function summarizeProviderLatency(latencies, providerId, models = []) {
  const prov = String(providerId || '').trim();
  let tested = 0, online = 0, offline = 0, fastestMs = null;
  for (const item of models || []) {
    const mid = typeof item === 'string' ? item : item?.id;
    if (!mid) continue;
    const entry = latencies?.[modelLatencyKey(prov, mid)];
    if (!entry || !['online', 'offline'].includes(entry.status)) continue;
    tested++;
    if (entry.status === 'online') {
      online++;
      if (Number.isFinite(entry.latencyMs) && (fastestMs === null || entry.latencyMs < fastestMs)) fastestMs = entry.latencyMs;
    } else {
      offline++;
    }
  }
  return { tested, online, offline, fastestMs };
}

export function findFastestOnlineModel(latencies, providers = []) {
  let best = null;
  for (const prov of providers || []) {
    const provId = String(prov?.id || '').trim();
    if (!provId) continue;
    for (const item of prov.models || []) {
      const mid = typeof item === 'string' ? item : item?.id;
      const mname = typeof item === 'string' ? item : (item?.name || item?.id);
      if (!mid) continue;
      const entry = latencies?.[modelLatencyKey(provId, mid)];
      if (!entry || entry.status !== 'online' || !Number.isFinite(entry.latencyMs)) continue;
      if (!best || entry.latencyMs < best.latencyMs) {
        best = { provider: provId, model: mid, name: mname || mid, latencyMs: entry.latencyMs };
      }
    }
  }
  return best;
}

export function formatProviderModelDisplay(rawProviderOrCombined, rawModel = '', settings = null, catalog = null) {
  let prov = String(rawProviderOrCombined || '').trim();
  let model = String(rawModel || '').trim();
  if (!model && prov.includes(' / ')) {
    const idx = prov.indexOf(' / ');
    model = prov.slice(idx + 3).trim();
    prov = prov.slice(0, idx).trim();
  }
  if (!prov) return model;
  let provName = prov;
  if (prov.startsWith('sub:')) {
    const subId = prov.slice(4);
    const list = settings?.agentProviders || settings?.providers || [];
    const found = list.find(p => p?.id === subId);
    if (found?.name) provName = found.name;
    else {
      const catFound = (catalog?.providers || []).find(p => p?.id === prov);
      if (catFound?.name) provName = String(catFound.name).replace(/\s*·\s*(?:订阅|API|Subscription)\s*$/i, '');
    }
  } else {
    const catFound = (catalog?.providers || []).find(p => p?.id === prov);
    if (catFound?.name) provName = catFound.name;
  }
  return model ? `${provName} / ${model}` : provName;
}

function parseTsMs(value) {
  if (typeof value === 'number' && Number.isFinite(value) && value > 0) return value;
  if (typeof value === 'string' && value.trim()) {
    const parsed = Date.parse(value);
    if (Number.isFinite(parsed) && parsed > 0) return parsed;
  }
  return 0;
}

/** Classify any live prose/novel task or run into a deterministic traffic-light health verdict. */
export function classifyTaskHealth(task, now = Date.now()) {
  if (!task || typeof task !== 'object') {
    return {
      light: 'idle',
      reason: 'cancelled',
      elapsedMs: 0,
      idleMs: 0,
      stepKey: '',
      stepIndex: null,
      totalSteps: null,
      attempt: 1,
      progress: null,
      activeModel: '',
      isReviewStep: false,
      active: false,
    };
  }
  const startedMs = parseTsMs(task.startedAt) || parseTsMs(task.createdAt) || now;
  const writingSteps = Array.isArray(task.writing?.steps) ? task.writing.steps : [];
  const runningStep = writingSteps.findLast?.(s => s.status === 'running') || [...writingSteps].reverse().find(s => s.status === 'running') || null;
  const latestStep = writingSteps.length ? writingSteps[writingSteps.length - 1] : null;
  const stepTimestamps = writingSteps.flatMap(s => [parseTsMs(s.startedAt), parseTsMs(s.endedAt)]).filter(Boolean);
  const lastActivityMs = Math.max(
    startedMs,
    parseTsMs(task.phaseStartedAt),
    parseTsMs(task.updatedAt),
    ...stepTimestamps,
  );
  const elapsedMs = Math.max(0, now - startedMs);
  const idleMs = Math.max(0, now - lastActivityMs);

  let stepKey = '';
  let stepIndex = null;
  let totalSteps = null;
  let attempt = 1;
  let progress = typeof task.progress === 'number' && Number.isFinite(task.progress) ? Math.min(100, Math.max(0, Math.round(task.progress))) : null;
  let activeModel = '';
  let isReviewStep = false;

  if (task._liveProse) {
    stepKey = task.phase || 'context';
    stepIndex = Number.isFinite(Number(task.stepIndex)) ? Number(task.stepIndex) : 1;
    totalSteps = Number.isFinite(Number(task.totalSteps)) ? Number(task.totalSteps) : (task.liveSearch ? 4 : 3);
    progress = null;
    activeModel = [task.provider, task.model].filter(Boolean).join(' / ');
  } else if (task._liveNovel) {
    stepKey = task.phase || task.step || 'draft';
    stepIndex = Number.isFinite(task.rawProgress?.done) ? task.rawProgress.done : null;
    totalSteps = Number.isFinite(task.rawProgress?.total) ? task.rawProgress.total : null;
    activeModel = [task.provider, task.model].filter(Boolean).join(' / ');
    isReviewStep = ['review', 'recheck'].includes(stepKey) || task.activeRole === 'review';
  } else {
    const activeStep = runningStep || latestStep;
    stepKey = activeStep?.key || task.stage || '';
    attempt = Number(activeStep?.attempt) || 1;
    if (writingSteps.length > 0) {
      stepIndex = writingSteps.length;
      totalSteps = task.stage === 'review' ? 1 : null;
    }
    const sessions = Array.isArray(task.writing?.sessions) ? task.writing.sessions : [];
    const lastSession = sessions.length ? sessions[sessions.length - 1] : null;
    if (lastSession?.provider || lastSession?.model) {
      activeModel = [lastSession.provider, lastSession.model].filter(Boolean).join(' / ');
    } else if (task.modelSelection?.provider || task.modelSelection?.model) {
      activeModel = [task.modelSelection.provider, task.modelSelection.model].filter(Boolean).join(' / ');
    }
    isReviewStep = ['review', 'recheck'].includes(stepKey) || task.stage === 'review';
  }

  const status = task.status || (task._liveProse || task._liveNovel ? 'running' : 'completed');
  if (status === 'failed' || task.writing?.state === 'blocked') {
    return {
      light: 'red',
      reason: task.writing?.state === 'blocked' ? 'blocked' : 'failed',
      elapsedMs,
      idleMs,
      stepKey,
      stepIndex,
      totalSteps,
      attempt,
      progress,
      activeModel,
      isReviewStep,
      active: false,
    };
  }
  if (status === 'awaiting-confirm') {
    return {
      light: 'amber',
      reason: 'awaiting-confirm',
      elapsedMs,
      idleMs,
      stepKey,
      stepIndex,
      totalSteps,
      attempt,
      progress,
      activeModel,
      isReviewStep,
      active: false,
    };
  }
  if (status === 'completed') {
    return {
      light: 'green',
      reason: 'completed',
      elapsedMs,
      idleMs,
      stepKey,
      stepIndex,
      totalSteps,
      attempt,
      progress: progress ?? 100,
      activeModel,
      isReviewStep,
      active: false,
    };
  }
  if (status === 'cancelled') {
    return {
      light: 'idle',
      reason: 'cancelled',
      elapsedMs,
      idleMs,
      stepKey,
      stepIndex,
      totalSteps,
      attempt,
      progress,
      activeModel,
      isReviewStep,
      active: false,
    };
  }

  const isHeavy = !!(task._liveNovel || task.platform === 'novel' || task.platform === 'wechat' || task.snapshot?.note?.platform === 'wechat' || task.input?.platform === 'wechat' || (task._liveProse && task.mode === 'write'));
  const slowMs = isHeavy ? TASK_HEALTH_THRESHOLDS.heavySlowMs : TASK_HEALTH_THRESHOLDS.slowMs;
  const stalledMs = isHeavy ? TASK_HEALTH_THRESHOLDS.heavyStalledMs : TASK_HEALTH_THRESHOLDS.stalledMs;

  let light = 'green';
  let reason = status === 'queued' ? 'queued' : 'running-healthy';
  if (idleMs >= stalledMs) {
    light = 'red';
    reason = 'running-stalled';
  } else if (status === 'queued' && idleMs >= TASK_HEALTH_THRESHOLDS.queuedSlowMs) {
    light = 'amber';
    reason = 'queued-slow';
  } else if (idleMs >= slowMs) {
    light = 'amber';
    reason = 'running-slow';
  }

  return {
    light,
    reason,
    elapsedMs,
    idleMs,
    stepKey,
    stepIndex,
    totalSteps,
    attempt,
    progress,
    activeModel,
    isReviewStep,
    active: true,
  };
}

/** Aggregate all active tasks, awaiting confirmations, and recent failures into a global traffic-light verdict. */
export function aggregateGlobalTaskHealth({ runs = [], liveProse = [], liveNovel = [], online = true, now = Date.now() } = {}) {
  const normalizedProse = (Array.isArray(liveProse) ? liveProse : []).map(item => ({
    ...item,
    _liveProse: true,
    stage: 'prose',
    status: 'running',
  }));
  const normalizedNovel = (Array.isArray(liveNovel) ? liveNovel : []).map(item => ({
    ...item,
    id: item.id && String(item.id).startsWith('novel:') ? item.id : ('novel:' + item.generationId),
    bookId: item.bookId || item.id,
    _liveNovel: true,
    stage: 'novel',
    status: 'running',
  }));
  const runList = Array.isArray(runs) ? runs : [];
  const activeRuns = runList.filter(r => ['queued', 'running'].includes(r?.status));
  const awaitingRuns = runList.filter(r => r?.status === 'awaiting-confirm');
  const allActive = [...normalizedProse, ...normalizedNovel, ...activeRuns];

  let greenCount = 0;
  let amberCount = 0;
  let redCount = 0;
  const evaluatedActive = allActive.map(task => {
    const health = classifyTaskHealth(task, now);
    if (health.light === 'red') redCount++;
    else if (health.light === 'amber') amberCount++;
    else if (health.light === 'green') greenCount++;
    return { task, health };
  });

  const latestRun = runList[0] || null;
  const latestRunFailed = !!(latestRun && (latestRun.status === 'failed' || latestRun.writing?.state === 'blocked'));
  const latestRunAge = latestRun ? Math.max(0, now - (parseTsMs(latestRun.updatedAt) || parseTsMs(latestRun.createdAt) || now)) : Infinity;
  const recentFailed = latestRunFailed && latestRunAge <= TASK_HEALTH_THRESHOLDS.recentFailureWindowMs;

  let light = 'idle';
  let reason = 'idle';
  let headlineEntry = null;

  if (!online) {
    light = 'red';
    reason = 'offline';
    headlineEntry = evaluatedActive.find(e => e.health.light === 'red') || evaluatedActive[0] || null;
  } else if (redCount > 0) {
    light = 'red';
    reason = 'stalled';
    headlineEntry = evaluatedActive.find(e => e.health.light === 'red');
  } else if (amberCount > 0) {
    light = 'amber';
    reason = 'slow';
    headlineEntry = evaluatedActive.find(e => e.health.light === 'amber');
  } else if (awaitingRuns.length > 0 && allActive.length === 0) {
    light = 'amber';
    reason = 'awaiting-confirm';
    headlineEntry = { task: awaitingRuns[0], health: classifyTaskHealth(awaitingRuns[0], now) };
  } else if (allActive.length > 0) {
    light = 'green';
    reason = 'healthy';
    headlineEntry = evaluatedActive[0];
  } else if (recentFailed) {
    light = 'red';
    reason = 'recent-failed';
    headlineEntry = { task: latestRun, health: classifyTaskHealth(latestRun, now) };
  }

  return {
    light,
    reason,
    activeCount: allActive.length,
    greenCount,
    amberCount,
    redCount,
    awaitingConfirmCount: awaitingRuns.length,
    recentFailed,
    headlineTask: headlineEntry?.task || null,
    headlineHealth: headlineEntry?.health || null,
  };
}
