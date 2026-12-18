import { z } from 'zod';
import { randomUUID, createHash } from 'node:crypto';
import { StudioRunner } from './runner.js';
import { getWritingGuide, evaluateDraft, analyzeVoiceSamples } from './writing-system.js';
import { canonicalImageBase } from './connections.js';
import { canonicalWeChatBase } from './wechat-api.js';
import { fetchArticleReference } from './article-extract.js';
import { fetchHotspots, fetchHotspotContext, HOTSPOT_SOURCE_IDS } from './hotspots.js';
import { EDITORIAL_TEMPLATE, NATIVE_TEMPLATE, HYBRID_TEMPLATE, PHOTO_STYLES, VISUAL_STYLES, VISUAL_ROLES, VISUAL_STRATEGIES, isEditorialDesign, isHybridDesign, isFullPageDesign, hasFinishedPages, selectRenderPages, defaultEditorialDesign, defaultWeChatDesign, applyVisualStyle } from './visual.js';
import { renderEditorialPage, auditCoverVisualTelemetry, renderFeedSimulationPng } from './editorial.js';
import { LEGACY_WECHAT_THEME, WECHAT_THEMES, WECHAT_FONT_PRESETS, WECHAT_COLOR_TONES, WECHAT_EMPHASIS_STYLES, WECHAT_PARAGRAPH_STYLES, wechatDraftContentHash, recommendedWeChatPageCount, autoPlaceWeChatFigures } from './wechat-format.js';
import { noteReviewState, reviewContentHash } from './content-fingerprint.js';
import { hasUnadoptedRunOutput } from './run-cleanup.js';
import { SUB_PROVIDER_PREFIX, normalizeProviderList } from './agent-providers.js';
import { NovelWorkspace } from './novel.js';

export const PACKAGE = '@dsh-local/view-ddb4f4db-af94-4322-a17f-a5fa90ae9aa6';
export const CHANNEL = '/api';
export const ENDPOINT = 'creator-ddb4f4db-af94-4322-a17f-a5fa90ae9aa6/operate';
export const DOMAIN = 'creator_ddb4f4db_af94_4322_a17f_a5fa90ae9aa6';
export const PLATFORMS = ['xiaohongshu', 'wechat'];
export const STATUSES = ['idea', 'writing', 'ready', 'uploaded', 'published'];
export const STAGES = ['account', 'topics', 'draft', 'design', 'review', 'revise', 'full', 'images', 'compose'];
export const RUN_STATUSES = ['queued', 'running', 'awaiting-confirm', 'completed', 'failed', 'cancelled', 'interrupted', 'unknown'];
const text = max => z.string().max(max);
const idSchema = z.string().uuid();
const revisionSchema = z.number().int().min(1);
const strings = (max, count) => z.array(text(max)).max(count);
export const photoCalloutSchema = z.object({
  x: z.number().min(0).max(1),
  y: z.number().min(0).max(1),
  w: z.number().min(0.05).max(1),
  h: z.number().min(0.05).max(1),
  label: text(80).optional(),
}).strict();
export const pageSchema = z.object({
  id: text(100).min(1), heading: text(500), copy: text(20000),
  role: z.enum(VISUAL_ROLES).optional(),
  caption: text(200).optional(),
  imagePrompt: text(10000).optional(), rawAssetId: idSchema.optional(), assetId: idSchema.optional(),
  mediaAssetId: idSchema.optional(), mediaAssetIdB: idSchema.optional(),
  photoStyle: z.enum(PHOTO_STYLES).optional(),
  photoCallout: photoCalloutSchema.optional(),
  photoLabels: z.array(text(40)).max(2).optional(),
  template: text(100).optional(),
  durationSec: z.number().int().min(3).max(15).optional(),
  cameraMove: text(60).optional(),
  narration: text(2000).optional(),
  svgArt: text(40000).optional(),
}).strict();
export const designSchema = z.object({
  style: text(2000), palette: strings(100, 12), template: text(100),
  aspectRatio: z.enum(['3:4', '4:5', '1:1', '4:3', '16:9', '9:16', '2.35:1']).optional(),
  wechatFigureRatio: z.enum(['4:3', '16:9']).optional(),
  brandMark: text(120).optional(),
  fontScale: z.enum(['compact', 'normal', 'large']).optional(),
  align: z.enum(['left', 'center']).optional(),
  showDecor: z.boolean().optional(),
  wechatTheme: z.enum([...WECHAT_THEMES.map(theme => theme.id), LEGACY_WECHAT_THEME]).optional(),
  visualStrategy: z.enum(VISUAL_STRATEGIES).optional(),
  textLayout: text(40).optional(),
  wechatFont: z.enum(WECHAT_FONT_PRESETS).optional(),
  wechatColorTone: z.enum(WECHAT_COLOR_TONES).optional(),
  wechatEmphasis: z.enum(WECHAT_EMPHASIS_STYLES).optional(),
  wechatParagraph: z.enum(WECHAT_PARAGRAPH_STYLES).optional(),
}).strict();
export const reviewSchema = z.object({ summary: text(10000), issues: strings(4000, 100), contentHash: text(100).optional() }).strict();
export const metricsSchema = z.object({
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
  memo: text(2000).optional(),
  recordedAt: text(60).optional(),
}).strict();
export const wechatDraftSchema = z.object({
  mediaId: text(300).min(1),
  appId: text(120).optional(),
  pushedAt: text(60),
  updatedCount: z.number().int().min(1).optional(),
  uploadedImages: z.number().int().min(0).optional(),
  contentHash: text(100).optional(),
}).strict();
const chatSourceSchema = z.object({ url: text(2048).optional(), title: text(300).optional(), ok: z.boolean(), error: text(500).optional() }).strict();
export const chatTurnSchema = z.object({
  id: text(120).min(1),
  role: z.enum(['user', 'assistant']),
  kind: z.enum(['discuss', 'draft', 'patch', 'patch-conflict', 'pages', 'status']).optional(),
  text: text(20000),
  createdAt: z.string().datetime(),
  truncated: z.boolean().optional(),
  sources: z.array(chatSourceSchema).max(10).optional(),
}).strict();
export const fieldsSchema = z.object({
  title: text(500), idea: text(50000), body: text(200000), topics: strings(500, 200),
  // V1 allowed 0..100 pages. Preserve its documents; newly generated candidates use 3..9.
  pages: z.array(pageSchema).max(100), status: z.enum(STATUSES), accountId: idSchema.optional(),
  titles: strings(500, 20).optional(), design: designSchema.optional(), review: reviewSchema.optional(),
  digest: text(600).optional(),
  author: text(120).optional(),
  sourceUrl: text(2048).optional(),
  wechatDraft: wechatDraftSchema.optional(),
  scheduledAt: text(40).optional(),
  metrics: metricsSchema.optional(),
  metricsHistory: z.array(metricsSchema).max(90).optional(),
  chatHistory: z.array(chatTurnSchema).max(60).optional(),
}).strict();
export const noteSchema = fieldsSchema.extend({
  id: idSchema, platform: z.enum(PLATFORMS), revision: revisionSchema,
  createdAt: z.string().datetime(), updatedAt: z.string().datetime(),
}).strict();
export const voiceDnaSchema = z.object({
  summary: text(800),
  cadence: text(400),
  openingHabits: strings(200, 8),
  signaturePhrases: strings(120, 16),
  tabooTones: strings(120, 12),
  argumentStyle: text(400),
  sampleCount: z.number().int().min(0).max(50).optional(),
  avgSentenceLen: z.number().min(0).max(500).optional(),
  shortPunchRatio: z.number().min(0).max(100).optional(),
  promptRule: text(2400),
  updatedAt: text(60).optional(),
}).strict();
export const accountFieldsSchema = z.object({
  name: text(300), field: text(2000), audience: text(4000), voice: text(4000), visualStyle: text(4000),
  pillars: strings(1000, 30), signature: text(120).optional(), platform: z.enum(['xiaohongshu', 'wechat', 'all']).optional(),
  wechatAppId: text(120).optional(),
  wechatHeaderNote: text(300).optional(),
  wechatFooterNote: text(500).optional(),
  voiceDna: voiceDnaSchema.optional(),
}).strict();
export const accountSchema = accountFieldsSchema.extend({ id: idSchema, revision: revisionSchema }).strict();
export const imageSettingsSchema = z.object({
  baseUrl: text(2000).refine(value => { if (!value) return true; try { const url = new URL(value); return ['https:', 'http:'].includes(url.protocol) && !url.username && !url.password && !url.search && !url.hash; } catch { return false; } }, 'Use an http or https image API URL without credentials, query parameters or a fragment.'),
  model: text(300), size: text(100), quality: text(100),
}).strict();
export const wechatSettingsSchema = z.object({
  appId: text(120).optional(),
  apiBaseUrl: text(2000).refine(value => { if (!value) return true; try { const url = new URL(value); return ['https:', 'http:'].includes(url.protocol) && !url.username && !url.password && !url.search && !url.hash; } catch { return false; } }, 'Use an http or https WeChat API gateway URL without credentials, query parameters or a fragment.').optional(),
  defaultAuthor: text(80).optional(),
  contentSourceUrl: text(2048).refine(value => { if (!value) return true; try { const url = new URL(value); return ['https:', 'http:'].includes(url.protocol) && !url.username && !url.password; } catch { return false; } }, 'Use a valid http or https content source URL.').optional(),
  needOpenComment: z.boolean().optional(),
  onlyFansCanComment: z.boolean().optional(),
}).strict();
export const agentProviderSchema = z.object({
  id: text(120).min(1),
  kind: z.enum(['codex', 'claude', 'gemini', 'antigravity', 'custom-api']),
  name: text(120).min(1),
  enabled: z.boolean(),
  executable: text(500).optional(),
  homeDir: text(1000).optional(),
  isolatedHomeDir: text(1000).optional(),
  launchArgs: text(1000).optional(),
  apiBaseUrl: text(2000).refine(value => { if (!value) return true; try { const url = new URL(value); return ['https:', 'http:'].includes(url.protocol) && !url.username && !url.password && !url.search && !url.hash; } catch { return false; } }, 'Use an http or https API base URL without credentials, query parameters or a fragment.').optional(),
  envText: text(4000).optional(),
  models: strings(200, 40),
}).strict();
export const REASONING_EFFORTS = ['auto', 'off', 'low', 'medium', 'high', 'xhigh'];
const modelRouteSchema = z.object({ provider: text(300), model: text(300), reasoningEffort: z.enum(REASONING_EFFORTS).optional() }).strict();
// Optional in stored historical snapshots to preserve their frozen hashes.
export const settingsSchema = z.object({ revision: revisionSchema.optional(), image: imageSettingsSchema, text: modelRouteSchema, review: modelRouteSchema.optional(), wechat: wechatSettingsSchema.optional(), providers: z.array(agentProviderSchema).max(30).optional() }).strict();
const storedSettingsSchema = settingsSchema.extend({ tts: z.record(z.string(), z.unknown()).optional() }).strict();
export const DEFAULT_SETTINGS = { revision: 1, image: { baseUrl: 'https://api.openai.com/v1', model: 'gpt-image-1', size: '1024x1536', quality: 'auto' }, text: { provider: '', model: '' } };
const coverColor = z.string().regex(/^#[0-9a-f]{6}$/i).optional();
const coverPercent = z.number().int().min(0).max(100).optional();
const coverStyle = z.object({
  layout: z.number().int().min(0).max(2),
  font: z.enum(['', 'sans', 'serif', 'kai']).optional(),
  align: z.enum(['left', 'center', 'right']).optional(),
  paper: coverColor, ink: coverColor, accent: coverColor,
  y: coverPercent, tint: coverPercent,
}).strict();
export const assetSchema = z.object({ coverStyle: coverStyle.optional(), backgroundId: idSchema.optional(), id: idSchema, noteId: idSchema, pageId: text(100).min(1), kind: z.enum(['raw', 'composed', 'upload']), mime: text(100).min(1), width: z.number().int().positive(), height: z.number().int().positive(), createdAt: z.string().datetime(), data: z.string().min(1).max(100000000), generation: z.object({ mode: z.enum([NATIVE_TEMPLATE, EDITORIAL_TEMPLATE, HYBRID_TEMPLATE]), contentHash: z.string().regex(/^[a-f0-9]{64}$/) }).strict().optional() }).strict();
const confirmationSchema = z.object({ note: noteSchema, image: imageSettingsSchema.extend({ hasKey: z.boolean() }).strict(), requests: z.array(z.object({ pageId: text(100), model: text(300), prompt: text(30000), n: z.literal(1), size: text(100).optional(), quality: text(100).optional() }).strict()).max(100) }).strict();
export const recipeSchema = z.enum(['auto', 'tutorial', 'explainer', 'comparison', 'checklist', 'experience']);
const runInputSchema = z.object({ platform: z.enum(PLATFORMS).optional(), brief: text(50000).optional(), instruction: text(20000).optional(), recipe: recipeSchema.optional(), creativeMode: z.enum(['free', 'structured']).optional(), visualMode: z.enum(['studio', 'ai-svg']).optional(), visualStrategy: z.enum(VISUAL_STRATEGIES).optional(), materials: text(20000).optional(), pageCount: z.number().int().min(3).max(20).optional(), pageId: text(100).min(1).optional(), missingOnly: z.boolean().optional(), liveSearch: z.boolean().optional(), resumeFromRunId: idSchema.optional(), snapshot: confirmationSchema.optional() }).strict();
const writingStepSchema = z.object({ key: z.enum(['plan', 'draft', 'package', 'review', 'repair', 'recheck']), label: text(300), status: z.enum(['running', 'completed', 'failed']), reason: z.enum(['max-tokens', 'timeout', 'cancelled', 'error']).optional(), attempt: z.number().int().min(1).max(2), sessionId: text(200).optional(), startedAt: z.string().datetime().optional(), endedAt: z.string().datetime().optional() }).strict();
const writingIssueSchema = z.object({ id: text(300), severity: z.enum(['block', 'warn', 'info']), field: text(300), message: text(4000), excerpt: text(4000).optional() }).strict();
const editorialCheckSchema = z.object({ criterion: text(300), status: z.enum(['pass', 'revise', 'human']), evidence: text(4000), fix: text(4000) }).strict();
export const writingReportSchema = z.object({ version: text(100), decision: z.enum(['pass', 'revise', 'human-review']), contentHash: text(100), checkedAt: z.string().datetime(), local: z.object({ passed: z.number().int().min(0), total: z.number().int().min(0), issues: z.array(writingIssueSchema).max(200) }).strict(), editorial: z.object({ checks: z.array(editorialCheckSchema).max(6), summary: text(10000) }).strict(), limitations: strings(4000, 30), repairCount: z.number().int().min(0).max(1) }).strict();
const writingTextSchema = z.object({ title: text(500), titles: strings(500, 20), body: text(200000), topics: strings(500, 200), pages: z.array(pageSchema.pick({ id: true, heading: true, copy: true })).max(100) }).strict();
const writingRevisionSchema = z.object({
  before: writingTextSchema, beforeReport: writingReportSchema, applied: z.boolean(),
  after: writingTextSchema.optional(), afterHash: text(100).optional(),
}).strict();
const liveSourceSchema = z.object({ title: text(200), source: text(80), publishedAt: text(40).optional(), url: text(2048).optional() }).strict();
const newsSearchSchema = z.object({ status: z.enum(['found', 'empty', 'failed', 'skipped']), count: z.number().int().min(0).max(12) }).strict();
const resumeCheckpointSchema = z.object({
  fromRunId: idSchema,
  resumeStep: z.enum(['draft', 'package', 'review', 'repair', 'recheck']),
  recipeId: recipeSchema.exclude(['auto']).optional(),
  plan: z.record(z.string(), z.json()).optional(),
  liveSources: z.array(liveSourceSchema).max(12).optional(),
  newsSearch: newsSearchSchema.optional(),
  bodySegment1: z.record(z.string(), z.json()).optional(),
  bodyDraft: z.record(z.string(), z.json()).optional(),
  candidate: z.record(z.string(), z.json()).optional(),
  report: writingReportSchema.optional(),
  revision: writingRevisionSchema.optional(),
}).strict();
export const writingSchema = z.object({ version: text(100), recipeId: recipeSchema.exclude(['auto']).optional(), state: z.enum(['planning', 'drafting', 'packaging', 'checking', 'repairing', 'finished', 'blocked']), steps: z.array(writingStepSchema).max(10), sessions: z.array(z.object({ step: writingStepSchema.shape.key, id: text(200), provider: text(300), model: text(300), reasoningEffort: text(300).optional() }).strict()).max(10), plan: z.record(z.string(), z.json()).optional(), bodySegment1: z.record(z.string(), z.json()).optional(), bodyDraft: z.record(z.string(), z.json()).optional(), report: writingReportSchema.optional(), revision: writingRevisionSchema.optional(), liveSources: z.array(liveSourceSchema).max(12).optional(), repairCount: z.number().int().min(0).max(1), calls: z.number().int().min(0).max(10), warnings: strings(4000, 30).optional() }).strict();
const snapshotSchema = z.object({ note: noteSchema.optional(), account: accountSchema.optional(), settings: settingsSchema, resume: resumeCheckpointSchema.optional() }).strict();
export const runSchema = z.object({
  id: idSchema, noteId: idSchema.optional(), accountId: idSchema.optional(), stage: z.enum(STAGES), status: z.enum(RUN_STATUSES),
  progress: z.number().min(0).max(100), message: text(10000), baseRevision: revisionSchema.optional(), input: runInputSchema,
  result: z.record(z.string(), z.json()).optional(), error: z.object({ code: text(300), message: text(10000) }).strict().optional(),
  currentPageId: text(100).min(1).optional(),
  newsSearch: newsSearchSchema.optional(),
  createdAt: z.string().datetime(), updatedAt: z.string().datetime(), snapshot: snapshotSchema,
  inputHash: text(100), confirmedAt: z.string().datetime().optional(), sessionId: text(200).optional(),
  modelSelection: z.object({ provider: text(300).min(1), model: text(300).min(1) }).strict().optional(),
  writing: writingSchema.optional(),
  adopted: z.object({ noteId: idSchema.optional(), accountId: idSchema.optional(), revision: revisionSchema }).strict().optional(),
}).strict();
const versionSchema = z.object({ id: idSchema, noteId: idSchema, note: noteSchema, createdAt: z.string().datetime(), label: text(500) }).strict();
const STORED_PLATFORMS = ['xiaohongshu', 'wechat', 'video'];
const storedNoteSchema = fieldsSchema.extend({
  id: idSchema, platform: z.enum(STORED_PLATFORMS), revision: revisionSchema,
  createdAt: z.string().datetime(), updatedAt: z.string().datetime(),
}).strict();
const storedAccountSchema = accountFieldsSchema.extend({
  id: idSchema, revision: revisionSchema, platform: z.enum([...STORED_PLATFORMS, 'all']).optional(),
}).strict();
const storedConfirmationSchema = z.object({ note: storedNoteSchema, image: confirmationSchema.shape.image, requests: confirmationSchema.shape.requests }).strict();
const storedRunInputSchema = runInputSchema.extend({
  platform: z.enum(STORED_PLATFORMS).optional(),
  snapshot: storedConfirmationSchema.optional(),
}).strict();
const storedSnapshotSchema = z.object({ note: storedNoteSchema.optional(), account: storedAccountSchema.optional(), settings: storedSettingsSchema, resume: resumeCheckpointSchema.optional() }).strict();
const storedRunSchema = runSchema.extend({ input: storedRunInputSchema, snapshot: storedSnapshotSchema }).strict();
const storedVersionSchema = z.object({ id: idSchema, noteId: idSchema, note: storedNoteSchema, createdAt: z.string().datetime(), label: text(500) }).strict();
export const domainSpec = {
  name: DOMAIN, version: 6, compatibleVersions: [1, 2, 3, 4, 5], layout: 'per-record',
  tables: { notes: { valueSchema: storedNoteSchema }, accounts: { valueSchema: storedAccountSchema }, settings: { valueSchema: storedSettingsSchema }, runs: { valueSchema: storedRunSchema }, versions: { valueSchema: storedVersionSchema }, assets: { valueSchema: assetSchema } },
};
const request = (action, shape = {}) => z.object({ action: z.literal(action), ...shape }).strict();
const pagination = { offset: z.number().int().min(0).default(0), limit: z.number().int().min(1).max(200).default(100) };
export const requestSchema = z.discriminatedUnion('action', [
  request('notes.search',{query:text(160).min(1),idsOnly:z.boolean().optional()}),
  request('list', pagination), request('read', { id: idSchema }),
  request('create', { platform: z.enum(PLATFORMS).optional(), title: text(500).optional(), idea: text(50000).optional(), digest: text(600).optional(), author: text(120).optional(), accountId: idSchema.optional(), design: designSchema.optional() }),
  request('duplicate', { id: idSchema, targetPlatform: z.enum(PLATFORMS).optional(), keepMedia: z.boolean().optional() }),
  request('update', { id: idSchema, revision: revisionSchema, patch: fieldsSchema.partial() }),
  request('delete', { id: idSchema, revision: revisionSchema.optional() }),
  request('state'), request('writing.guide'), request('account.save', { account: accountFieldsSchema.partial().extend({ id: idSchema.optional(), revision: revisionSchema.optional(), wechatAppSecret: text(512).optional(), clearWechatSecret: z.boolean().optional() }).strict() }),
  request('account.delete', { id: idSchema, revision: revisionSchema.optional() }),
  request('settings.read'), request('settings.save', { settingsRevision: revisionSchema.optional(), image: imageSettingsSchema.partial().extend({ apiKey: text(8192).optional(), clearKey: z.boolean().optional() }).strict().optional(), text: modelRouteSchema.partial().optional(), review: modelRouteSchema.partial().optional(), wechat: wechatSettingsSchema.extend({ appSecret: text(512).optional(), clearSecret: z.boolean().optional() }).strict().optional() }),
  request('connections.catalog'), request('connections.check', { target: z.enum(['text', 'review', 'image', 'wechat']) }),
  request('model.ping', { provider: text(200).optional(), model: text(200).optional() }),
  request('providers.list'),
  request('providers.save', { provider: agentProviderSchema.extend({ apiKey: text(8192).optional(), clearApiKey: z.boolean().optional() }).strict() }),
  request('providers.delete', { id: text(120).min(1) }),
  request('providers.check', { id: text(120).min(1).optional() }),
  request('providers.login', { id: text(120).min(1), relogin: z.boolean().optional() }),
  request('providers.loginSubmit', { id: text(120).min(1), code: text(16384).min(1) }),
  request('wechat.pushDraft', { noteId: idSchema, extraNoteIds: z.array(idSchema).max(3).optional(), updateExisting: z.boolean().optional(), contentSourceUrl: text(2048).optional(), needOpenComment: z.boolean().optional(), onlyFansCanComment: z.boolean().optional() }),
  request('xhs.status'),
  request('xhs.open', { url: text(2048).optional() }),
  request('xhs.pushDraft', { noteId: idSchema, editorUrl: text(2048).optional(), autoClickSave: z.boolean().optional() }),
  request('reference.fetch', { url: text(2048).min(1) }),
  request('hotspots.fetch', { sources: z.array(z.enum(HOTSPOT_SOURCE_IDS)).max(12).optional(), customFeedUrl: text(2048).optional(), force: z.boolean().optional(), limitPerSource: z.number().int().min(3).max(20).optional() }),
  request('hotspots.context', { topics: z.array(z.object({ title: text(200).min(1), url: text(2048).optional() }).strict()).min(1).max(3) }),
  request('run.start', { stage: z.enum(STAGES), noteId: idSchema.optional(), accountId: idSchema.optional(), ...runInputSchema.omit({ snapshot: true }).shape }),
  request('run.read', { id: idSchema }), request('run.cancel', { id: idSchema }), request('run.delete', { id: idSchema, discardOutput: z.boolean().optional() }), request('run.adopt', { id: idSchema, revision: revisionSchema.optional() }),
  request('images.confirm', { id: idSchema }), request('versions.list', { noteId: idSchema, ...pagination }), request('versions.restore', { id: idSchema, revision: revisionSchema }),
  request('asset.coverRead', { noteId:idSchema, assetId:idSchema }),
  request('asset.cover', { style:coverStyle.optional(), background:z.string().min(1).max(16777216).optional(),
    reuseBackground:z.boolean().optional(), noteId:idSchema, revision:revisionSchema, heading:text(60).min(1), copy:text(140),
    data:z.string().min(1).max(16777216) }),
  request('asset.restore', { noteId: idSchema, revision: revisionSchema, pageId: text(100).min(1),
    slot: z.enum(['assetId','rawAssetId','mediaAssetId','mediaAssetIdB']), data: z.string().min(1).max(16777216) }),
  request('asset.upload', { noteId: idSchema, pageId: text(100).min(1), data: z.string().min(1).max(18000000), slot: z.enum(['primary', 'secondary']).optional() }),
  request('asset.remove', { noteId: idSchema, pageId: text(100).min(1), slot: z.enum(['primary', 'secondary']).optional() }),
  request('account.extractVoiceDna', { accountId: idSchema.optional(), samples: z.array(text(15000)).min(1).max(10), mode: z.enum(['local', 'ai']).optional(), model: z.object({ provider: text(300).min(1), model: text(300).min(1) }).strict().optional() }),
  request('vision.parseMetrics', { platform: z.enum(PLATFORMS).optional(), imageData: z.string().max(18000000).optional(), rawText: text(20000).optional(), model: z.object({ provider: text(300).min(1), model: text(300).min(1) }).strict().optional() }),
  request('vision.critiqueCover', { noteId: idSchema, styleId: text(80).optional(), titleOverride: text(120).optional(), useAi: z.boolean().optional(), model: z.object({ provider: text(300).min(1), model: text(300).min(1) }).strict().optional() }),
  request('vision.captionSlide', { noteId: idSchema, pageId: text(100).min(1), hint: text(1000).optional(), model: z.object({ provider: text(300).min(1), model: text(300).min(1) }).strict().optional() }),
  request('prose.sample', {
    platform: z.enum(PLATFORMS), instruction: text(10000).min(1),
    model: z.object({ provider: text(300).min(1), model: text(300).min(1) }).strict(),
  }),
  request('prose.chat', {
    noteId: idSchema.optional(),
    platform: z.enum(PLATFORMS).optional(),
    accountId: idSchema.optional(),
    currentTitle: text(500).optional(),
    currentBody: text(200000).optional(),
    instruction: text(50000).min(1),
    materials: text(60000).optional(),
    selection: text(12000).optional(),
    selectionRange: z.object({ start: z.number().int().min(0).max(200000), end: z.number().int().min(0).max(200000) }).strict().optional(),
    baseRevision: revisionSchema.optional(),
    applyToNote: z.boolean().optional(),
    sourceMeta: z.array(chatSourceSchema).max(10).optional(),
    targetLengthHint: text(400).optional(),
    voiceStyleHint: text(600).optional(),
    hookHint: text(600).optional(),
    liveSearch: z.boolean().optional(),
    mode: z.enum(['auto', 'write', 'discuss']).optional(),
    requestId: text(120).optional(),
    history: z.array(z.object({ role: z.enum(['user', 'assistant']), content: text(12000), sources: z.array(chatSourceSchema).max(10).optional() }).strict()).max(20).optional(),
  }),
  request('prose.cancel', {
    requestId: text(120).min(1),
  }),
  request('prose.status', {
    requestId: text(120).min(1),
  }),
  request('prose.extractMeta', {
    noteId: idSchema.optional(),
    platform: z.enum(PLATFORMS).optional(),
    accountId: idSchema.optional(),
    title: text(500).optional(),
    body: text(200000).min(20),
  }),
]);
export function fail(code, message) { const error = new Error(message); error.code = code; throw error; }
export function validate(schema, value, code = 'invalid-input') {
  const parsed = schema.safeParse(value);
  if (!parsed.success) fail(code, parsed.error.issues.map(i => `${i.path.join('.') || 'request'}: ${i.message}`).join('; ').slice(0, 4000));
  return parsed.data;
}
export const clone = value => structuredClone(value);
function canonical(value) { if (Array.isArray(value)) return value.map(canonical); if (value && typeof value === 'object') return Object.fromEntries(Object.keys(value).sort().map(key => [key, canonical(value[key])])); return value; }
export const inputHash = snapshot => createHash('sha256').update(JSON.stringify(canonical(snapshot))).digest('hex');
const now = () => new Date().toISOString();
const interruptedWriting = writing => writing ? { writing: { ...writing, state: 'blocked', steps: writing.steps.map(step => step.status === 'running' ? { ...step, status: 'failed', endedAt: now() } : step), warnings: [...(writing.warnings ?? []), 'Host interrupted this task. Completed stages are saved; start a new task explicitly.'].slice(-30) } } : {};
export function summarize(note) {
  const thumbnail = note.pages.find(page => page.assetId)?.assetId;
  const hasMetrics = !!(note.metrics && ['views', 'likes', 'saves', 'comments', 'follows', 'ctr', 'openRate', 'readThroughRate', 'shares', 'wowCount', 'highlights'].some(k => Number(note.metrics[k]) > 0));
  return { id: note.id, platform: note.platform, title: note.title, status: note.status, revision: note.revision, createdAt: note.createdAt, updatedAt: note.updatedAt, excerpt: (note.digest || note.idea).slice(0, 160), ...(note.digest ? { digest: note.digest.slice(0, 160) } : {}), ...(note.author ? { author: note.author } : {}), ...(note.sourceUrl ? { sourceUrl: note.sourceUrl } : {}), ...(note.wechatDraft ? { wechatDraft: clone(note.wechatDraft) } : {}), pageCount: note.pages.length, ...(note.accountId ? { accountId: note.accountId } : {}), ...(note.scheduledAt ? { scheduledAt: note.scheduledAt } : {}), ...(hasMetrics || note.metrics?.recordedAt ? { metrics: clone(note.metrics) } : {}), ...(thumbnail ? { thumbnail, thumbnailAssetId: thumbnail } : {}) };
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
export function publicRun(run, summary = false) {
  const { snapshot, ...value } = clone(run);
  value.hasUnadoptedOutput = hasUnadoptedRunOutput(run);
  const rawPlatform = run.input?.platform
    || run.snapshot?.note?.platform
    || (run.snapshot?.account?.platform && run.snapshot.account.platform !== 'all' ? run.snapshot.account.platform : undefined);
  const resolvedPlatform = rawPlatform === 'video' ? 'xiaohongshu' : rawPlatform;
  if (resolvedPlatform) value.platform = resolvedPlatform;
  if (summary) {
    delete value.result; delete value.input;
    if (value.writing) { const { version, recipeId, state, repairCount, calls } = value.writing; value.writing = { version, ...(recipeId ? { recipeId } : {}), state, repairCount, calls }; }
    return value;
  }
  if (['images', 'compose'].includes(run.stage)) {
    value.snapshot = snapshot;
    if (value.snapshot?.settings?.providers) {
      value.snapshot.settings = {
        ...value.snapshot.settings,
        providers: value.snapshot.settings.providers.map(p => ({ ...p, envText: '' })),
      };
    }
  }
  return value;
}
const sorted = values => values.sort((a, b) => (b.updatedAt ?? b.createdAt ?? '').localeCompare(a.updatedAt ?? a.createdAt ?? '') || a.id.localeCompare(b.id));

function normalizeLegacyNote(rawNote) {
  if (!rawNote || typeof rawNote !== 'object') return rawNote;
  const isLegacyVideo = rawNote.platform === 'video' || rawNote.design?.template === 'motion-video-v1';
  if (!isLegacyVideo) return clone(rawNote);
  const next = clone(rawNote);
  const nextDesign = next.design ? clone(next.design) : defaultEditorialDesign();
  if (nextDesign.template === 'motion-video-v1') {
    nextDesign.template = NATIVE_TEMPLATE;
    if (nextDesign.aspectRatio === '16:9' || nextDesign.aspectRatio === '9:16') {
      nextDesign.aspectRatio = '3:4';
    }
  }
  return {
    ...next,
    platform: next.platform === 'video' ? 'xiaohongshu' : (next.platform || 'xiaohongshu'),
    design: nextDesign,
  };
}

/** One serialized durable write boundary serves HTTP, tools, and background runners. */
export class StudioService {
  constructor(domain, { ai, media, connections, wechat, agentProviders, browserDrafts, fetchReference, fetchHotspots: fetchHotspotsFn, fetchHotspotContext: fetchHotspotContextFn, openNovelDomain } = {}) {
    this.domain = domain; this.tail = Promise.resolve(); this.closed = false; this.ai = ai; this.media = media; this.connections = connections;
    this.wechat = wechat; this.agentProviders = agentProviders; this.browserDrafts = browserDrafts; this.fetchReference = fetchReference; this.fetchHotspots = fetchHotspotsFn; this.fetchHotspotContext = fetchHotspotContextFn;
    this.connectionAbort = new AbortController(); this.connectionJobs = new Set();
    this.proseControllers = new Map(); this.proseStatus = new Map();
    this.novels = openNovelDomain ? new NovelWorkspace(openNovelDomain) : null;
    this.runner = new StudioRunner(this, { ai, media });
  }
  serial(fn) { const operation = this.tail.then(fn); this.tail = operation.catch(() => {}); return operation; }
  table(name) { return this.domain.table(name); }
  async removeRecord(tableName, id) {
    const tbl = this.table(tableName);
    if (typeof tbl.delete === 'function') return tbl.delete(id);
    if (typeof tbl.remove === 'function') return tbl.remove(id);
    if (typeof tbl.del === 'function') return tbl.del(id);
    fail('unsupported', 'Storage deletion is unavailable in this host runtime.');
  }
  async initialize() {
    if (!this.initializing) this.initializing = this.serial(async () => {
      await this.media?.ensureMigration?.(this.settings().image);
      for (const [, run] of Array.from(this.table('runs').entries())) if (['queued', 'running'].includes(run.status)) {
        await this.putRun({ ...run, ...interruptedWriting(run.writing), status: 'interrupted', message: 'Host stopped. Saved results are retained; start a new task explicitly. Image requests are never replayed.', error: { code: 'host-interrupted', message: 'The Host stopped before this task settled. Check saved pages before requesting another image.' } });
      }
      for (const [noteId, rawNote] of Array.from(this.table('notes').entries())) {
        if (!rawNote || typeof rawNote !== 'object') continue;
        if (rawNote.platform !== 'video' && rawNote.design?.template !== 'motion-video-v1') continue;
        try {
          await this.table('notes').put(noteId, normalizeLegacyNote(rawNote));
        } catch {}
      }
      for (const [acctId, rawAcct] of Array.from(this.table('accounts').entries())) {
        if (rawAcct && rawAcct.platform === 'video') {
          try {
            await this.table('accounts').put(acctId, { ...clone(rawAcct), platform: 'all' });
          } catch {}
        }
      }
    }).catch(err => {
      this.initializing = null;
      throw err;
    });
    return this.initializing;
  }
  require(table, id) { const value = this.table(table).get(id); if (!value) fail('not-found', `The requested ${table === 'notes' ? 'note' : table === 'runs' ? 'task' : table === 'accounts' ? 'account' : 'version'} no longer exists.`); return clone(value); }
  settings() {
    const stored = this.table('settings').get('config');
    const raw = { revision: 1, ...clone(stored ?? DEFAULT_SETTINGS) };
    delete raw.tts;
    return validate(settingsSchema, raw);
  }
  async publicAccount(account) {
    const out = clone(account);
    if (out?.wechatAppId?.trim()) {
      out.hasWechatSecret = !!(await this.wechat?.hasSecret({ appId: out.wechatAppId.trim() }));
    }
    return out;
  }
  async publicSettings({ redactEnv = false } = {}) {
    const settings = this.settings();
    const wc = settings.wechat ?? {};
    const safeSettings = redactEnv && Array.isArray(settings.providers)
      ? { ...settings, providers: settings.providers.map(p => ({ ...p, envText: '' })) }
      : settings;
    return {
      ...safeSettings,
      image: { ...settings.image, hasKey: !!(await this.media?.hasKey(settings.image)) },
      wechat: {
        appId: wc.appId ?? '',
        apiBaseUrl: wc.apiBaseUrl ?? '',
        defaultAuthor: wc.defaultAuthor ?? '',
        contentSourceUrl: wc.contentSourceUrl ?? '',
        needOpenComment: wc.needOpenComment !== false,
        onlyFansCanComment: wc.onlyFansCanComment === true,
        hasSecret: !!(await this.wechat?.hasSecret(wc)),
      },
      ...(this.agentProviders ? { agentProviders: await this.agentProviders.publicProviders(settings, { redactEnv }) } : {}),
      capabilities: { text: !!this.runner.ai, proseChat: !!this.ai?.proseChat, proseDiscuss: !!this.ai?.proseChat, proseCancel: true, proseAutoWorkspace: !!this.ai?.proseChat, images: !!this.media, export: !!this.media, wechat: !!this.wechat, splitReviewModel: true, agentProviders: !!this.agentProviders, freeCreativeMode: true, dualVisualMode: true, appleBentoHybrid: true, resume: true, uploadedStatus: true, chartsV2: true, photoEditorial: true, voiceDna: true, omniRepurpose: true, visionLab: true },
    };
  }
  async saveAsset(value) { const asset = validate(assetSchema, value); await this.serial(() => this.table('assets').put(asset.id, asset)); const { data, ...descriptor } = asset; return descriptor; }
  getAsset(id) { return clone(this.table('assets').get(id)); }
  async putRun(value) { const run = validate(storedRunSchema, { ...value, updatedAt: now() }); await this.table('runs').put(run.id, run); return run; }
  async patchRun(id, patch) { return this.serial(async () => this.putRun({ ...this.require('runs', id), ...patch })); }
  async version(note, label) {
    const version = { id: randomUUID(), noteId: note.id, note: clone(note), createdAt: now(), label };
    await this.table('versions').put(version.id, version);
    const noteVersions = sorted(Array.from(this.table('versions').entries(), ([, v]) => v).filter(v => v.noteId === note.id));
    for (const stale of noteVersions.slice(50)) {
      await this.removeRecord('versions', stale.id).catch(() => {});
    }
  }
  checkRevision(current, revision) { if (current.revision !== revision) fail('conflict', 'This item changed after the task or editor loaded. Reload the saved version; your edits have been preserved.'); }
  checkNote(value) {
    const note = validate(noteSchema, value);
    if (new Set(note.pages.map(page => page.id)).size !== note.pages.length) fail('invalid-input', 'Page identifiers must be unique.');
    if (note.accountId) this.require('accounts', note.accountId);
    return note;
  }
  async writeNote(current, patch, label) {
    const note = this.checkNote({ ...current, ...patch, revision: current.revision + 1, updatedAt: now() });
    if (patch.metrics && current.metrics && !patch.metricsHistory && label !== 'Before restore'
        && inputHash(patch.metrics) !== inputHash(current.metrics)) {
      note.metricsHistory = [...(current.metricsHistory || []), current.metrics].slice(-90);
    }
    if (patch.review) {
      // Older clients may send the saved review unchanged alongside ordinary edits.
      const sameReview = current.review && patch.review.summary === current.review.summary
        && JSON.stringify(patch.review.issues) === JSON.stringify(current.review.issues);
      const fresh = label.startsWith('Before adopting ') || !sameReview;
      if (fresh) note.review.contentHash = reviewContentHash(note);
      else note.review = clone(current.review);
    }
    if (label !== 'Before restore') {
      const orderChanged = current.pages.map(page => page.id).join('\0') !== note.pages.map(page => page.id).join('\0');
      const visualDesignKey = d => { if (!d) return ''; const { wechatTheme: _wt, textLayout: _tl, wechatFont: _wf, wechatColorTone: _wct, wechatEmphasis: _we, wechatParagraph: _wp, ...rest } = d; return JSON.stringify(rest); };
      const designChanged = visualDesignKey(current.design) !== visualDesignKey(note.design);
      const previous = new Map(current.pages.map(page => [page.id, page]));
      const fullPage = isFullPageDesign(current) || isFullPageDesign(note);
      let invalidatedFullPage = false;
      for (const page of note.pages) {
        const old = previous.get(page.id);
        if (!old) continue;
        const photoChanged = page.photoStyle !== old.photoStyle
          || JSON.stringify(page.photoCallout ?? null) !== JSON.stringify(old.photoCallout ?? null)
          || JSON.stringify(page.photoLabels ?? null) !== JSON.stringify(old.photoLabels ?? null);
        const changed = orderChanged || designChanged || photoChanged || page.heading !== old.heading || page.copy !== old.copy || page.template !== old.template || (page.svgArt || '') !== (old.svgArt || '') || (fullPage && current.title !== note.title);
        if (page.imagePrompt !== old.imagePrompt || (changed && fullPage)) {
          invalidatedFullPage ||= fullPage && !!(old.rawAssetId || old.assetId);
          delete page.rawAssetId;
          delete page.assetId;
        } else if (changed) delete page.assetId;
      }
      if (invalidatedFullPage && note.status === 'ready') note.status = 'writing';
    }
    await this.version(current, label); await this.table('notes').put(note.id, note); return note;
  }
  async createNote(request, id = randomUUID(), initial = {}) {
    const time = now();
    const platform = request.platform || 'xiaohongshu';
    const note = this.checkNote({
      id, platform, revision: 1, title: request.title ?? '', idea: request.idea ?? '', body: '', topics: [], pages: [],
      design: request.design ? clone(request.design) : (platform === 'wechat' ? defaultWeChatDesign() : defaultEditorialDesign()),
      status: 'idea', createdAt: time, updatedAt: time,
      ...(request.digest ? { digest: request.digest } : {}),
      ...(request.author ? { author: request.author } : {}),
      ...(request.accountId ? { accountId: request.accountId } : {}),
      ...initial,
    });
    await this.table('notes').put(note.id, note); return note;
  }
  async operate(input, { userAction = false, caller = 'tool', signal } = {}) {
    if (this.closed) fail('closed', 'The creation studio is closed.');
    if (typeof input?.action === 'string' && input.action.startsWith('novel.')) {
      if (caller !== 'ui') fail('forbidden', 'Novel actions are available in the studio UI.');
      if (input.action === 'novel.fanqie.status') {
        if (!this.browserDrafts) fail('not-configured', 'Browser draft service is unavailable.');
        return await this.browserDrafts.fanqieStatus();
      }
      if (input.action === 'novel.fanqie.open') {
        if (!userAction) fail('user-action-required', 'Opening Fanqie Writer browser requires explicit user confirmation in the UI.');
        if (!this.browserDrafts) fail('not-configured', 'Browser draft service is unavailable.');
        return await this.browserDrafts.fanqieOpen({ url: typeof input.url === 'string' ? input.url : '' });
      }
      if (input.action === 'novel.fanqie.pushDraft') {
        if (!userAction) fail('user-action-required', 'Sending a chapter to Fanqie draft box requires explicit user confirmation in the UI.');
        if (!this.browserDrafts) fail('not-configured', 'Browser draft service is unavailable.');
        return await this.browserDrafts.fanqiePushDraft({
          chapterNumber: Number(input.chapterNumber) || 1,
          title: typeof input.title === 'string' ? input.title : '',
          body: typeof input.body === 'string' ? input.body : '',
          editorUrl: typeof input.editorUrl === 'string' ? input.editorUrl : '',
          autoClickSave: input.autoClickSave !== false,
        });
      }
      if (input.action === 'novel.cover.generateArt' && !userAction) fail('user-action-required', 'Generating AI novel cover art requires explicit user confirmation in the studio UI.');
      if (!this.novels) fail('forbidden', 'Novel actions are available in the studio UI.');
      const settings = this.settings();
      return this.novels.operate(input, {
        ...(this.ai?._runPlainText ? { generate: options => this.ai._runPlainText({ ...options, settings }) } : {}),
        media: this.media,
        imageSettings: settings.image,
        signal: this.connectionAbort.signal,
      });
    }
    const request = validate(requestSchema, input);
    // Authority is a host argument, never part of a model-callable payload.
    if (request.action === 'images.confirm' && (!userAction || caller !== 'ui')) fail('user-action-required', 'Confirm image generation in the studio UI after reviewing its frozen prompts and image API settings.');
    if (request.action === 'settings.save' && request.image && (Object.hasOwn(request.image, 'apiKey') || Object.hasOwn(request.image, 'clearKey')) && (!userAction || caller !== 'ui')) fail('user-action-required', 'Image API keys can only be saved or removed from the studio Settings UI.');
    if (request.action === 'settings.save' && request.wechat && (Object.hasOwn(request.wechat, 'appSecret') || Object.hasOwn(request.wechat, 'clearSecret') || Object.hasOwn(request.wechat, 'apiBaseUrl') || Object.hasOwn(request.wechat, 'appId')) && (!userAction || caller !== 'ui')) fail('user-action-required', 'WeChat endpoint, AppID and AppSecret can only be configured from the studio Settings UI.');
    if (request.action === 'settings.save' && request.text?.provider?.startsWith(SUB_PROVIDER_PREFIX) && (!userAction || caller !== 'ui')) fail('user-action-required', 'Subscription and CLI text routes can only be selected from the studio UI.');
    if (request.action === 'settings.save' && request.text?.provider?.startsWith(SUB_PROVIDER_PREFIX) && request.text?.model && !/^[A-Za-z0-9][A-Za-z0-9._:@/+-]{0,199}$/.test(request.text.model.trim())) fail('invalid-input', 'Subscription model identifier contains invalid characters.');
    if (request.action === 'settings.save' && request.review?.provider?.startsWith(SUB_PROVIDER_PREFIX) && (!userAction || caller !== 'ui')) fail('user-action-required', 'Subscription and CLI review routes can only be selected from the studio UI.');
    if (request.action === 'settings.save' && request.review?.provider?.startsWith(SUB_PROVIDER_PREFIX) && request.review?.model && !/^[A-Za-z0-9][A-Za-z0-9._:@/+-]{0,199}$/.test(request.review.model.trim())) fail('invalid-input', 'Subscription review model identifier contains invalid characters.');
    if (request.action === 'account.save' && request.account && (Object.hasOwn(request.account, 'wechatAppSecret') || Object.hasOwn(request.account, 'clearWechatSecret')) && (!userAction || caller !== 'ui')) fail('user-action-required', 'Account WeChat AppSecret can only be saved or removed from the studio Accounts UI.');
    if (request.action === 'wechat.pushDraft' && (!userAction || caller !== 'ui')) fail('user-action-required', 'Pushing to the WeChat Official Account Draft Box requires explicit confirmation in the studio UI.');
    if (['xhs.status', 'xhs.open', 'xhs.pushDraft'].includes(request.action) && caller !== 'ui') fail('forbidden', 'Xiaohongshu draft actions are available in the studio UI.');
    if (['xhs.open', 'xhs.pushDraft'].includes(request.action) && !userAction) fail('user-action-required', 'Xiaohongshu draft browser actions require explicit confirmation in the studio UI.');
    if (request.action === 'xhs.status') {
      if (!this.browserDrafts) fail('not-configured', 'Browser draft service is unavailable.');
      return await this.browserDrafts.xhsStatus();
    }
    if (request.action === 'xhs.open') {
      if (!this.browserDrafts) fail('not-configured', 'Browser draft service is unavailable.');
      return await this.browserDrafts.xhsOpen({ url: request.url || '' });
    }
    if (request.action === 'xhs.pushDraft') {
      if (!this.browserDrafts) fail('not-configured', 'Browser draft service is unavailable.');
      const note = await this.serial(() => this.require('notes', request.noteId));
      return await this.browserDrafts.xhsPushDraft({
        note,
        editorUrl: request.editorUrl || '',
        autoClickSave: request.autoClickSave !== false,
      });
    }
    if (['providers.save', 'providers.delete', 'providers.login', 'providers.loginSubmit'].includes(request.action) && (!userAction || caller !== 'ui')) fail('user-action-required', 'Agent provider configuration, subscription login and API keys can only be managed from the studio Settings UI.');
    if (request.action === 'model.ping' && (!userAction || caller !== 'ui')) fail('user-action-required', 'Model latency tests can only be run from the studio UI.');
    if (!['list', 'read', 'create', 'update'].includes(request.action)) await this.initialize();
    if (request.action === 'providers.list') {
      if (!this.agentProviders) fail('not-configured', 'Agent providers service is unavailable.');
      const settings = await this.serial(() => this.settings());
      return { providers: await this.agentProviders.publicProviders(settings, { redactEnv: caller === 'tool' }) };
    }
    if (request.action === 'providers.check') {
      if (!this.agentProviders) fail('not-configured', 'Agent providers service is unavailable.');
      const settings = await this.serial(() => this.settings());
      if (this.closed) fail('closed', 'The creation studio is closed.');
      const combined = signal ? AbortSignal.any([signal, this.connectionAbort.signal]) : this.connectionAbort.signal;
      const list = normalizeProviderList(settings.providers);
      const targets = request.id ? list.filter(p => p.id === request.id) : list;
      const operation = (async () => {
        const items = await Promise.all(targets.map(p => this.agentProviders.checkProvider(p, { signal: combined })));
        return { statuses: Object.fromEntries(items.map(s => [s.id, s])), checkedAt: now() };
      })();
      this.connectionJobs.add(operation);
      try { return await operation; } finally { this.connectionJobs.delete(operation); }
    }
    if (request.action === 'providers.login') {
      if (!this.agentProviders) fail('not-configured', 'Agent providers service is unavailable.');
      const settings = await this.serial(() => this.settings());
      const list = normalizeProviderList(settings.providers);
      const found = list.find(p => p.id === request.id);
      if (!found) fail('not-found', 'The requested agent provider was not found.');
      return await this.agentProviders.startSubscriptionLogin(found, { relogin: !!request.relogin });
    }
    if (request.action === 'providers.loginSubmit') {
      if (!this.agentProviders) fail('not-configured', 'Agent providers service is unavailable.');
      return await this.agentProviders.submitSubscriptionLoginCode(request.id, request.code);
    }
    if (request.action === 'providers.save') {
      if (!this.agentProviders) fail('not-configured', 'Agent providers service is unavailable.');
      const { apiKey, clearApiKey, ...rawProvider } = request.provider;
      if (clearApiKey && apiKey?.trim()) fail('invalid-input', 'Remove the saved API key or enter a new key, not both.');
      const cleanProvider = validate(agentProviderSchema, {
        ...rawProvider,
        id: rawProvider.id.trim(),
        name: rawProvider.name.trim(),
        models: (rawProvider.models || []).map(m => m.trim()).filter(Boolean),
      });
      const savedSettings = await this.serial(async () => {
        const current = this.settings();
        const list = normalizeProviderList(current.providers);
        const idx = list.findIndex(p => p.id === cleanProvider.id);
        if (idx >= 0) list[idx] = cleanProvider;
        else {
          if (list.length >= 30) fail('invalid-input', 'Maximum of 30 agent providers reached.');
          list.push(cleanProvider);
        }
        if (clearApiKey) await this.agentProviders.clearApiKey(cleanProvider.id);
        else if (apiKey?.trim()) await this.agentProviders.setApiKey(cleanProvider.id, apiKey.trim());
        const nextText = (!cleanProvider.enabled && current.text.provider === SUB_PROVIDER_PREFIX + cleanProvider.id)
          ? { provider: '', model: '' }
          : current.text;
        const nextReview = (!cleanProvider.enabled && current.review?.provider === SUB_PROVIDER_PREFIX + cleanProvider.id)
          ? undefined
          : current.review;
        const nextBase = { ...current, revision: current.revision + 1, text: nextText, providers: list };
        if (nextReview) nextBase.review = nextReview; else delete nextBase.review;
        const next = validate(settingsSchema, nextBase);
        await this.table('settings').put('config', next);
        return next;
      });
      const combined = signal ? AbortSignal.any([signal, this.connectionAbort.signal]) : this.connectionAbort.signal;
      const checkOp = this.agentProviders.checkProvider(cleanProvider, { signal: combined });
      this.connectionJobs.add(checkOp);
      let status;
      try { status = await checkOp; } finally { this.connectionJobs.delete(checkOp); }
      if (this.closed) fail('closed', 'The creation studio is closed.');
      return { providers: await this.agentProviders.publicProviders(savedSettings), status, settings: await this.serial(() => this.publicSettings()) };
    }
    if (request.action === 'providers.delete') {
      if (!this.agentProviders) fail('not-configured', 'Agent providers service is unavailable.');
      this.agentProviders.stopActiveLogin?.(request.id);
      return this.serial(async () => {
        const current = this.settings();
        const list = normalizeProviderList(current.providers).filter(p => p.id !== request.id);
        await this.agentProviders.clearApiKey(request.id);
        const nextText = current.text.provider === SUB_PROVIDER_PREFIX + request.id ? { provider: '', model: '' } : current.text;
        const nextReview = current.review?.provider === SUB_PROVIDER_PREFIX + request.id ? undefined : current.review;
        const nextBase = { ...current, revision: current.revision + 1, text: nextText, providers: list };
        if (nextReview) nextBase.review = nextReview; else delete nextBase.review;
        const next = validate(settingsSchema, nextBase);
        await this.table('settings').put('config', next);
        return { deleted: true, id: request.id, providers: await this.agentProviders.publicProviders(next), settings: await this.publicSettings() };
      });
    }
    if (request.action === 'connections.catalog' || request.action === 'connections.check') {
      // Capture only saved settings under the write boundary. Registry/network
      // work is deliberately outside it so note edits and cancellation stay live.
      const settings = await this.serial(() => this.settings());
      if (this.closed) fail('closed', 'The creation studio is closed.');
      const combined = signal ? AbortSignal.any([signal, this.connectionAbort.signal]) : this.connectionAbort.signal;
      const operation = (async () => {
        if (request.action === 'connections.catalog') {
          let baseCatalog;
          try { baseCatalog = this.connections ? await this.connections.catalog(settings, combined) : { capturedAt: now(), defaultSelection: null, providers: [], truncated: false }; }
          catch {
            if (!this.agentProviders) fail('connections-catalog-error', 'The registered DSH model catalog is unavailable. Check DSH provider settings and retry.');
            baseCatalog = { capturedAt: now(), defaultSelection: null, providers: [], truncated: false };
          }
          if (this.agentProviders) {
            const resolvedProviders = await this.agentProviders.publicProviders(settings);
            const subEntries = resolvedProviders
              .filter(p => p.enabled && Array.isArray(p.models) && p.models.length > 0)
              .map(p => ({
                id: SUB_PROVIDER_PREFIX + p.id,
                name: `${p.name} · ${p.kind === 'custom-api' ? 'API' : '订阅'}`,
                subscription: true,
                kind: p.kind,
                models: p.models.map(m => ({ id: m, name: m })),
              }));
            baseCatalog = { ...baseCatalog, providers: [...baseCatalog.providers, ...subEntries] };
          }
          return { catalog: baseCatalog };
        }
        if ((request.target === 'text' || request.target === 'review') && this.agentProviders) {
          const route = request.target === 'review' && settings.review?.provider && settings.review?.model
            ? settings.review
            : settings.text;
          if (route?.provider?.startsWith(SUB_PROVIDER_PREFIX)) {
            const subId = route.provider.slice(SUB_PROVIDER_PREFIX.length);
            const found = normalizeProviderList(settings.providers).find(p => p.id === subId);
            if (!found) {
              return { check: { target: request.target, kind: 'agent-provider', status: 'error', code: 'provider-missing', message: 'Selected subscription/API provider was removed.', checkedAt: now(), latencyMs: 0, settingsRevision: settings.revision, ...route } };
            }
            const st = await this.agentProviders.checkProvider(found, { signal: combined });
            return { check: { target: request.target, kind: 'agent-provider', status: st.status === 'ready' ? 'ready' : 'warning', code: st.status === 'ready' ? 'provider-ready' : 'provider-needs-attention', message: st.summary, checkedAt: st.checkedAt, latencyMs: Number.isFinite(st.latencyMs) ? st.latencyMs : 0, settingsRevision: settings.revision, ...route } };
          }
        }
        const check = request.target === 'text' || request.target === 'review'
          ? await this.connections?.checkText(settings, combined, request.target)
          : request.target === 'wechat'
            ? await this.wechat?.checkConnection?.(settings, combined)
            : await this.media?.checkConnection?.(settings, combined);
        return { check: check ?? { target: request.target, kind: request.target === 'text' || request.target === 'review' ? 'registry' : request.target === 'wechat' ? 'wechat-token' : 'models-directory', status: 'error', code: 'not-configured', message: 'This connection service is unavailable.', checkedAt: now(), latencyMs: 0, settingsRevision: settings.revision } };
      })();
      this.connectionJobs.add(operation);
      try { return await operation; } finally { this.connectionJobs.delete(operation); }
    }
    if (request.action === 'model.ping') {
      const settings = await this.serial(() => this.settings());
      if (this.closed) fail('closed', 'The creation studio is closed.');
      const combined = signal ? AbortSignal.any([signal, this.connectionAbort.signal]) : this.connectionAbort.signal;
      const reqProv = String(request.provider || '').trim();
      const reqModel = String(request.model || '').trim();
      const targetProv = reqProv && reqModel ? reqProv : String(settings.text?.provider || '').trim();
      const targetModel = reqProv && reqModel ? reqModel : String(settings.text?.model || '').trim();
      const operation = (async () => {
        if (targetProv.startsWith(SUB_PROVIDER_PREFIX)) {
          if (!this.agentProviders) {
            return { ping: { status: 'offline', latencyMs: 0, code: 'not-configured', error: 'Agent providers service is unavailable.', checkedAt: now(), provider: targetProv, model: targetModel } };
          }
          const subId = targetProv.slice(SUB_PROVIDER_PREFIX.length);
          const found = normalizeProviderList(settings.providers).find(p => p.id === subId);
          if (!found || !found.enabled) {
            return { ping: { status: 'offline', latencyMs: 0, code: 'provider-missing', error: '该订阅/API 提供方不存在或未启用', checkedAt: now(), provider: targetProv, model: targetModel } };
          }
          return { ping: await this.agentProviders.pingModel({ provider: found, model: targetModel, signal: combined }) };
        }
        if (!this.ai?._runPlainText) {
          return { ping: { status: 'offline', latencyMs: 0, code: 'not-configured', error: 'AI 模型服务不可用', checkedAt: now(), provider: targetProv, model: targetModel } };
        }
        const startedAt = Date.now();
        try {
          const res = await this.ai._runPlainText({
            tag: 'ping',
            sysText: 'Reply with OK only.',
            userText: 'ping',
            settings,
            ...(targetProv && targetModel ? { modelOverride: { provider: targetProv, model: targetModel } } : {}),
            maxTokens: 512,
            callTimeoutMs: 30000,
            outputFormat: 'text',
            signal: combined,
          });
          return {
            ping: {
              status: 'online',
              latencyMs: Math.max(1, Date.now() - startedAt),
              checkedAt: now(),
              provider: res?.selection?.provider || targetProv,
              model: res?.selection?.model || targetModel,
            },
          };
        } catch (err) {
          return {
            ping: {
              status: 'offline',
              latencyMs: Math.max(1, Date.now() - startedAt),
              code: String(err?.code || 'model-failed'),
              error: String(err?.message || err || '模型无响应').slice(0, 220),
              checkedAt: now(),
              provider: targetProv,
              model: targetModel,
            },
          };
        }
      })();
      this.connectionJobs.add(operation);
      try { return await operation; } finally { this.connectionJobs.delete(operation); }
    }
    if (request.action === 'reference.fetch') {
      if (this.closed) fail('closed', 'The creation studio is closed.');
      const combined = signal ? AbortSignal.any([signal, this.connectionAbort.signal]) : this.connectionAbort.signal;
      const fetcher = this.fetchReference ?? fetchArticleReference;
      const operation = (async () => ({ reference: await fetcher(request.url, { signal: combined }) }))();
      this.connectionJobs.add(operation);
      try { return await operation; } finally { this.connectionJobs.delete(operation); }
    }
    if (request.action === 'hotspots.fetch') {
      if (this.closed) fail('closed', 'The creation studio is closed.');
      const combined = signal ? AbortSignal.any([signal, this.connectionAbort.signal]) : this.connectionAbort.signal;
      const fetcher = this.fetchHotspots ?? fetchHotspots;
      const operation = (async () => ({
        hotspots: await fetcher({
          sources: request.sources,
          customFeedUrl: request.customFeedUrl,
          force: request.force,
          limitPerSource: request.limitPerSource,
          signal: combined,
        }),
      }))();
      this.connectionJobs.add(operation);
      try { return await operation; } finally { this.connectionJobs.delete(operation); }
    }
    if (request.action === 'hotspots.context') {
      if (this.closed) fail('closed', 'The creation studio is closed.');
      const combined = signal ? AbortSignal.any([signal, this.connectionAbort.signal]) : this.connectionAbort.signal;
      const fetcher = this.fetchHotspotContext ?? fetchHotspotContext;
      const operation = (async () => await fetcher(request.topics, { signal: combined }))();
      this.connectionJobs.add(operation);
      try { return await operation; } finally { this.connectionJobs.delete(operation); }
    }
    if (request.action === 'wechat.pushDraft') {
      if (!this.wechat?.pushDraft) fail('not-configured', 'WeChat draft publishing service is unavailable.');
      const { current, account, extraNotes, settings } = await this.serial(() => {
        const note = this.require('notes', request.noteId);
        const acc = note.accountId ? this.table('accounts').get(note.accountId) : undefined;
        const extras = (request.extraNoteIds || [])
          .filter(id => id !== note.id)
          .slice(0, 3)
          .map(id => {
            const extra = this.require('notes', id);
            const extraAcc = extra.accountId ? this.table('accounts').get(extra.accountId) : acc;
            return { note: extra, account: extraAcc ? clone(extraAcc) : undefined };
          });
        return { current: note, account: acc ? clone(acc) : undefined, extraNotes: extras, settings: this.settings() };
      });
      if (this.closed) fail('closed', 'The creation studio is closed.');
      const combined = signal ? AbortSignal.any([signal, this.connectionAbort.signal]) : this.connectionAbort.signal;
      const pushOp = this.wechat.pushDraft({
        note: current,
        account,
        extraNotes,
        settings,
        updateExisting: request.updateExisting,
        contentSourceUrl: request.contentSourceUrl,
        needOpenComment: request.needOpenComment,
        onlyFansCanComment: request.onlyFansCanComment,
        signal: combined,
      });
      this.connectionJobs.add(pushOp);
      let draft;
      try { draft = await pushOp; } finally { this.connectionJobs.delete(pushOp); }
      return this.serial(async () => {
        if (this.closed) fail('closed', 'The creation studio is closed.');
        const latest = this.require('notes', request.noteId);
        const baseReceipt = {
          mediaId: draft.mediaId,
          ...(draft.appId ? { appId: draft.appId } : {}),
          pushedAt: draft.pushedAt,
          updatedCount: draft.updatedCount || 1,
          uploadedImages: draft.uploadedImages || 0,
        };
        const stampedAt = now();
        const nextPrimarySourceUrl = request.contentSourceUrl !== undefined && request.contentSourceUrl.trim() ? request.contentSourceUrl.trim() : current.sourceUrl;
        const primaryForHash = { ...current, ...(nextPrimarySourceUrl ? { sourceUrl: nextPrimarySourceUrl } : {}) };
        const receipt = { ...baseReceipt, contentHash: wechatDraftContentHash(primaryForHash) };
        const updated = this.checkNote({
          ...latest,
          status: latest.status === 'published' ? 'published' : 'uploaded',
          wechatDraft: receipt,
          ...(request.contentSourceUrl !== undefined && request.contentSourceUrl.trim() ? { sourceUrl: request.contentSourceUrl.trim() } : {}),
          revision: latest.revision + 1,
          updatedAt: stampedAt,
        });
        await this.table('notes').put(updated.id, updated);
        const updatedExtras = [];
        for (const item of extraNotes) {
          const extraLatest = this.table('notes').get(item.note.id);
          if (!extraLatest) continue;
          const extraUpdated = this.checkNote({
            ...extraLatest,
            status: extraLatest.status === 'published' ? 'published' : 'uploaded',
            wechatDraft: { ...baseReceipt, contentHash: wechatDraftContentHash(item.note) },
            revision: extraLatest.revision + 1,
            updatedAt: stampedAt,
          });
          await this.table('notes').put(extraUpdated.id, extraUpdated);
          updatedExtras.push(clone(extraUpdated));
        }
        return { note: clone(updated), ...(updatedExtras.length ? { extraNotes: updatedExtras } : {}), draft };
      });
    }
    if (request.action === 'asset.upload') {
      if (!this.media?.uploadPageMedia) fail('not-configured', 'Image service is unavailable.');
      const slot = request.slot === 'secondary' ? 'secondary' : 'primary';
      const { current, page } = await this.serial(() => {
        const note = this.require('notes', request.noteId);
        const found = note.pages.find(p => p.id === request.pageId);
        if (!found) fail('invalid-input', 'The selected page is not in this note.');
        return { current: note, page: found };
      });
      if (this.closed) fail('closed', 'The creation studio is closed.');
      const cleaned = request.data.replace(/^data:image\/[a-z0-9.+-]+;base64,/i, '');
      const bytes = Buffer.from(cleaned, 'base64');
      const asset = await this.media.uploadPageMedia({ note: current, page, bytes });
      try {
        return await this.serial(async () => {
          if (this.closed) fail('closed', 'The creation studio is closed.');
          const latest = this.require('notes', request.noteId);
          if (!latest.pages.some(p => p.id === request.pageId)) fail('invalid-input', 'The selected page is not in this note.');
          const pages = latest.pages.map(p => {
            if (p.id !== request.pageId) return p;
            const next = slot === 'secondary'
              ? { ...p, mediaAssetIdB: asset.id, photoStyle: p.photoStyle || 'compare' }
              : { ...p, mediaAssetId: asset.id };
            delete next.assetId;
            return next;
          });
          const patch = { pages, ...(latest.status === 'ready' ? { status: 'writing' } : {}) };
          const note = await this.writeNote(latest, patch, 'Before uploading page media');
          return { note, asset };
        });
      } catch (err) {
        await this.removeRecord('assets', asset.id).catch(() => {});
        throw err;
      }
    }
    if (request.action === 'account.extractVoiceDna') {
      if (this.closed) fail('closed', 'The creation studio is closed.');
      const { account, settings } = await this.serial(() => ({
        account: request.accountId ? this.require('accounts', request.accountId) : null,
        settings: this.settings(),
      }));
      const mode = request.mode || 'local';
      if (mode === 'local' || !this.ai?.extractVoiceDna) {
        return { voiceDna: analyzeVoiceSamples(request.samples), mode: 'local' };
      }
      const combined = signal ? AbortSignal.any([signal, this.connectionAbort.signal]) : this.connectionAbort.signal;
      const operation = this.ai.extractVoiceDna({ samples: request.samples, account, settings, modelOverride: request.model, signal: combined });
      this.connectionJobs.add(operation);
      try {
        const out = await operation;
        return { ...out, mode: 'ai' };
      } finally { this.connectionJobs.delete(operation); }
    }
    if (request.action === 'vision.parseMetrics') {
      if (this.closed) fail('closed', 'The creation studio is closed.');
      if (!request.imageData && !request.rawText?.trim()) fail('invalid-input', '请粘贴数据截图或数据文本后再识别。');
      const settings = await this.serial(() => this.settings());
      if (!this.ai?.parseMetricsVision) fail('not-configured', 'AI service is unavailable.');
      let imageBase64 = '', imageMime = 'image/png';
      if (request.imageData) {
        const m = /^data:(image\/[a-z0-9.+-]+);base64,(.+)$/i.exec(request.imageData.trim());
        imageMime = m ? m[1].toLowerCase() : 'image/png';
        imageBase64 = m ? m[2] : request.imageData.trim();
      }
      const combined = signal ? AbortSignal.any([signal, this.connectionAbort.signal]) : this.connectionAbort.signal;
      const operation = this.ai.parseMetricsVision({
        platform: request.platform || 'xiaohongshu',
        imageBase64,
        imageMime,
        rawText: request.rawText || '',
        settings,
        modelOverride: request.model,
        signal: combined,
      });
      this.connectionJobs.add(operation);
      try { return await operation; } finally { this.connectionJobs.delete(operation); }
    }
    if (request.action === 'vision.critiqueCover') {
      if (this.closed) fail('closed', 'The creation studio is closed.');
      const { note, account, settings, mediaBytes, mediaBytesB, existingAsset } = await this.serial(() => {
        const current = this.require('notes', request.noteId);
        const acct = current.accountId ? this.table('accounts').get(current.accountId) : null;
        const p0 = current.pages?.[0] || { id: 'cover', heading: current.title || '封面', copy: (current.body || '').slice(0, 60), template: 'cover' };
        const upA = p0.mediaAssetId ? this.table('assets').get(p0.mediaAssetId) : null;
        const upB = p0.mediaAssetIdB ? this.table('assets').get(p0.mediaAssetIdB) : null;
        const composed = !request.styleId && !request.titleOverride && p0.assetId ? this.table('assets').get(p0.assetId) : null;
        return {
          note: current,
          account: acct ? clone(acct) : null,
          settings: this.settings(),
          mediaBytes: upA?.data ? Buffer.from(upA.data, 'base64') : null,
          mediaBytesB: upB?.data ? Buffer.from(upB.data, 'base64') : null,
          existingAsset: composed?.data ? Buffer.from(composed.data, 'base64') : null,
        };
      });
      const previewNote = clone(note);
      if (request.styleId) previewNote.design = applyVisualStyle(previewNote, request.styleId, EDITORIAL_TEMPLATE);
      if (!previewNote.pages?.length) {
        previewNote.pages = [{ id: 'cover', heading: request.titleOverride || previewNote.title || '封面标题', copy: (previewNote.body || previewNote.idea || '').slice(0, 60), template: 'cover' }];
      } else if (request.titleOverride) {
        previewNote.title = request.titleOverride;
        previewNote.pages[0] = { ...previewNote.pages[0], heading: request.titleOverride };
      }
      const coverPng = existingAsset || await renderEditorialPage(previewNote, previewNote.pages[0], {
        mediaBytes,
        mediaBytesB,
        brandMark: previewNote.design?.brandMark || account?.signature || '',
      });
      const telemetry = await auditCoverVisualTelemetry(coverPng, {
        title: previewNote.title,
        heading: previewNote.pages[0]?.heading,
        copy: previewNote.pages[0]?.copy,
        platform: previewNote.platform,
      });
      const feedPng = await renderFeedSimulationPng(coverPng, {
        title: previewNote.title || previewNote.pages[0]?.heading || '封面预览',
        author: account?.name || previewNote.author || '我',
        likes: Math.max(128, Number(previewNote.metrics?.likes) || 328),
        pageCount: Math.max(1, previewNote.pages?.length || 1),
      });
      let aiResult = null;
      if (request.useAi !== false && this.ai?.critiqueCoverVision) {
        const combined = signal ? AbortSignal.any([signal, this.connectionAbort.signal]) : this.connectionAbort.signal;
        const operation = this.ai.critiqueCoverVision({
          note: previewNote,
          coverBase64: coverPng.toString('base64'),
          feedBase64: feedPng.toString('base64'),
          telemetry,
          settings,
          modelOverride: request.model,
          signal: combined,
        });
        this.connectionJobs.add(operation);
        try { aiResult = await operation; } finally { this.connectionJobs.delete(operation); }
      }
      return {
        telemetry,
        feedPreviewDataUrl: `data:image/png;base64,${feedPng.toString('base64')}`,
        coverPreviewDataUrl: `data:image/png;base64,${coverPng.toString('base64')}`,
        ...(aiResult ? { critique: aiResult.critique, visionMode: aiResult.visionMode, modelSelection: aiResult.modelSelection } : { visionMode: 'local-telemetry' }),
      };
    }
    if (request.action === 'vision.captionSlide') {
      if (this.closed) fail('closed', 'The creation studio is closed.');
      const { note, page, settings, asset } = await this.serial(() => {
        const current = this.require('notes', request.noteId);
        const found = current.pages.find(p => p.id === request.pageId);
        if (!found) fail('invalid-input', 'The selected page is not in this note.');
        const up = found.mediaAssetId ? this.table('assets').get(found.mediaAssetId) : null;
        return { note: current, page: found, settings: this.settings(), asset: up ? clone(up) : null };
      });
      if (!asset?.data) fail('missing-assets', '请先在这页粘贴或上传真实截图/照片，再使用 AI 看图写配文。');
      if (!this.ai?.captionSlideVision) fail('not-configured', 'AI service is unavailable.');
      const combined = signal ? AbortSignal.any([signal, this.connectionAbort.signal]) : this.connectionAbort.signal;
      const operation = this.ai.captionSlideVision({
        note,
        page,
        imageBase64: asset.data,
        imageMime: asset.mime || 'image/png',
        hint: request.hint || '',
        settings,
        modelOverride: request.model,
        signal: combined,
      });
      this.connectionJobs.add(operation);
      try { return await operation; } finally { this.connectionJobs.delete(operation); }
    }
    if (request.action === 'prose.cancel') {
      const ctrl = this.proseControllers.get(request.requestId);
      this.proseStatus.delete(request.requestId);
      if (ctrl) {
        this.proseControllers.delete(request.requestId);
        ctrl.abort(new Error('用户已取消本次正文对话'));
        return { cancelled: true };
      }
      return { cancelled: false };
    }
    if (request.action === 'prose.status') {
      return { status: this.proseStatus.get(request.requestId) || null };
    }
    if (request.action === 'asset.coverRead') {
      if (caller !== 'ui') fail('user-action-required', 'Open covers in the studio.');
      const current = this.require('notes', request.noteId);
      if (current.pages[0]?.assetId !== request.assetId) fail('conflict', 'Cover changed.');
      const asset = this.getAsset(request.assetId);
      if (!asset?.coverStyle || asset.noteId !== current.id) return { style:null };
      const photo = asset.backgroundId && this.getAsset(asset.backgroundId);
      if (asset.backgroundId && (!photo || photo.noteId !== current.id)) fail('not-found', 'Background missing.');
      return { style:asset.coverStyle, ...(photo ? {background:photo.data} : {}) };
    }
    if (request.action === 'asset.cover') {
      if (caller !== 'ui' || !userAction) fail('user-action-required', 'Apply a cover in the studio.');
      if (!this.media?.importImage) fail('not-configured', 'Image service unavailable.');
      const current = this.require('notes', request.noteId);
      this.checkRevision(current, request.revision);
      const page = { ...(current.pages[0] || {id:'cover'}), template:'cover', heading:request.heading, copy:request.copy };
      delete page.rawAssetId;
      if ((request.background || request.reuseBackground) && !request.style) fail('invalid-input','Missing style.');
      let backgroundId, uploaded;
      if (request.reuseBackground) {
        const old = page.assetId && this.getAsset(page.assetId);
        if (!old?.backgroundId || old.noteId !== current.id || request.background ||
            this.getAsset(old.backgroundId)?.noteId !== current.id) fail('conflict','Background changed.');
        backgroundId = old.backgroundId;
      }
      const asset = await this.media.importImage({note:current, page, kind:'composed', bytes:Buffer.from(request.data,'base64')});
      try {
        if (request.background) {
          uploaded = await this.media.importImage({note:current, page, kind:'upload', bytes:Buffer.from(request.background,'base64')});
          backgroundId = uploaded.id;
        }
        return await this.serial(async () => {
          const latest = this.require('notes', request.noteId);
          this.checkRevision(latest, request.revision);
          if (request.style) {
            const stored = this.require('assets',asset.id);
            await this.table('assets').put(asset.id, validate(assetSchema,{
              ...stored, coverStyle:request.style, ...(backgroundId ? {backgroundId} : {}),
            }));
          }
          page.assetId = asset.id;
          if (!isEditorialDesign(latest) && !isHybridDesign(latest)) page.rawAssetId = asset.id;
          const note = this.checkNote({...latest, pages:[page,...latest.pages.slice(1)],
            revision:latest.revision+1, updatedAt:now()});
          await this.version(latest,'Before cover replacement');
          await this.table('notes').put(note.id,note);
          return {note};
        });
      } catch(error) {
        if (uploaded) await this.removeRecord('assets',uploaded.id);
        await this.removeRecord('assets',asset.id);
        throw error;
      }
    }
    if (request.action === 'asset.restore') {
      if (caller !== 'ui' || !userAction) fail('user-action-required', 'Restore images in the studio.');
      if (!this.media?.importImage) fail('not-configured', 'Image service unavailable.');
      const current = this.require('notes',request.noteId);
      this.checkRevision(current,request.revision);
      const page = current.pages.find(p => p.id === request.pageId);
      if (!page || page[request.slot]) fail('conflict','Invalid or occupied image slot.');
      const kind = request.slot === 'assetId' ? 'composed' : request.slot === 'rawAssetId' ? 'raw' : 'upload';
      const asset = await this.media.importImage({note:current,page,kind,bytes:Buffer.from(request.data,'base64')});
      try {
        return await this.serial(async () => {
          const latest = this.require('notes',request.noteId);
          this.checkRevision(latest,request.revision);
          const pages = latest.pages.map(p=>p.id===page.id ? {...p,[request.slot]:asset.id} : p);
          const note = this.checkNote({...latest,pages,revision:latest.revision+1,updatedAt:now()});
          await this.table('notes').put(note.id,note);
          return {note};
        });
      } catch (error) {
        await this.removeRecord('assets',asset.id);
        throw error;
      }
    }
    if (request.action === 'prose.sample') {
      if (caller !== 'ui' || !userAction) fail('user-action-required', 'Start comparisons in the studio.');
      if (this.closed || !this.ai?.proseChat) fail('not-configured', 'AI prose service is unavailable.');
      if (request.model.provider.startsWith(SUB_PROVIDER_PREFIX) && !/^[A-Za-z0-9][A-Za-z0-9._:@/+-]{0,199}$/.test(request.model.model)) fail('invalid-input', 'Invalid model.');
      const operation = this.ai.proseChat({
        platform: request.platform, instruction: request.instruction, mode: 'write',
        settings: this.settings(), modelOverride: request.model,
        signal: AbortSignal.any([signal, this.connectionAbort.signal].filter(Boolean)),
      });
      this.connectionJobs.add(operation);
      try {
        const { title, body, truncated } = await operation;
        if (!body?.trim()) fail('invalid-output', 'No text returned.');
        return { title, body, truncated };
      } finally { this.connectionJobs.delete(operation); }
    }
    if (request.action === 'prose.chat') {
      if (this.closed) fail('closed', 'The creation studio is closed.');
      if (!this.ai?.proseChat) fail('not-configured', 'AI prose service is unavailable.');
      const { note, account, settings } = await this.serial(() => {
        const currentNote = request.noteId ? this.require('notes', request.noteId) : null;
        const resolvedAccountId = request.accountId ?? currentNote?.accountId;
        const acct = resolvedAccountId ? this.table('accounts').get(resolvedAccountId) : null;
        return { note: currentNote, account: acct ? clone(acct) : null, settings: this.settings() };
      });
      const reqCtrl = request.requestId ? new AbortController() : null;
      if (reqCtrl && request.requestId) {
        const prevCtrl = this.proseControllers.get(request.requestId);
        if (prevCtrl) prevCtrl.abort(new Error('Superseded by a newer request'));
        this.proseControllers.set(request.requestId, reqCtrl);
        this.proseStatus.set(request.requestId, {
          phase: 'context',
          stepIndex: 1,
          totalSteps: request.liveSearch === true ? 4 : 3,
          liveSearch: request.liveSearch === true,
          startedAt: now(),
          updatedAt: now(),
          noteId: request.noteId || null,
          platform: request.platform ?? note?.platform ?? 'xiaohongshu',
          title: String(request.currentTitle || note?.title || '').trim().slice(0, 120),
          model: '',
          provider: '',
          instructionPreview: String(request.instruction || '').trim().slice(0, 60),
        });
      }
      const updateProseStatus = patch => {
        if (!request.requestId || this.proseControllers.get(request.requestId) !== reqCtrl) return;
        const prev = this.proseStatus.get(request.requestId) || {};
        this.proseStatus.set(request.requestId, { ...prev, ...patch, updatedAt: now() });
      };
      const signals = [signal, this.connectionAbort.signal, reqCtrl?.signal].filter(Boolean);
      const combined = signals.length > 1 ? AbortSignal.any(signals) : signals[0];
      const operation = this.ai.proseChat({
        platform: request.platform ?? note?.platform ?? 'xiaohongshu',
        account,
        currentTitle: request.currentTitle !== undefined ? request.currentTitle : (note?.title ?? ''),
        currentBody: request.currentBody !== undefined ? request.currentBody : (note?.body ?? ''),
        currentPages: note?.pages ?? [],
        instruction: request.instruction,
        materials: request.materials ?? '',
        selection: request.selection ?? '',
        selectionRange: request.selectionRange,
        targetLengthHint: request.targetLengthHint ?? '',
        voiceStyleHint: request.voiceStyleHint ?? '',
        hookHint: request.hookHint ?? '',
        liveSearch: request.liveSearch === true,
        mode: request.mode || 'write',
        history: request.history ?? [],
        settings,
        signal: combined,
        onPhase: updateProseStatus,
      });
      this.connectionJobs.add(operation);
      try {
        const res = await operation;
        if (!request.applyToNote) return res;
        combined?.throwIfAborted?.();
        const prevStatus = request.requestId ? (this.proseStatus.get(request.requestId) || {}) : {};
        updateProseStatus({ phase: 'applying', stepIndex: prevStatus.totalSteps || (request.liveSearch === true ? 4 : 3), totalSteps: prevStatus.totalSteps || (request.liveSearch === true ? 4 : 3) });
        const userTurn = {
          id: randomUUID(), role: 'user', kind: 'discuss', text: request.instruction.slice(0, 20000), createdAt: now(),
          ...(request.sourceMeta?.length ? { sources: request.sourceMeta } : {}),
        };
        const actionKind = res.action || (res.mode === 'discuss' ? 'discuss' : 'draft');
        const assistantText = (actionKind === 'discuss' || actionKind === 'patch-conflict')
          ? (res.reply || '')
          : actionKind === 'pages'
            ? (res.truncated ? '配图编排未完整返回。' : res.changedPageIds?.length === 0 ? '这次的编排与当前图页相同。' : '已更新图页编排。成图后可单独下载。')
            : (res.reply || (actionKind === 'patch' ? '已按要求完成局部修改。' : `已生成${res.truncated ? '部分' : ''}正文（${Array.from(res.body || '').length} 字）。`));
        const assistantTurn = {
          id: randomUUID(),
          role: 'assistant',
          kind: actionKind,
          text: String(assistantText).slice(0, 20000),
          createdAt: now(),
          ...(res.truncated ? { truncated: true } : {}),
        };
        return await this.serial(async () => {
          combined?.throwIfAborted?.();
          if (request.noteId) {
            const current = this.require('notes', request.noteId);
            const nextChat = [...(current.chatHistory || []), userTurn, assistantTurn].slice(-60);
            if (actionKind === 'draft' || actionKind === 'patch') {
              if (current.revision !== (request.baseRevision ?? note?.revision) || res.truncated) {
                return {
                  ...res,
                  conflict: true,
                  applied: false,
                  currentRevision: current.revision,
                  serverTitle: current.title,
                  serverBody: current.body,
                  note: clone(current),
                  turns: [userTurn, assistantTurn],
                };
              }
              const plat = request.platform ?? current.platform ?? 'xiaohongshu';
              const patch = {
                ...(res.title ? { title: res.title } : {}),
                ...(res.body !== undefined && (res.body !== '' || actionKind === 'patch') ? { body: res.body } : {}),
                ...(plat === 'wechat' && res.digest ? { digest: res.digest } : {}),
                ...(Array.isArray(res.topics) && res.topics.length ? { topics: res.topics } : {}),
                status: 'writing',
                chatHistory: nextChat,
              };
              const updated = await this.writeNote(current, patch, actionKind === 'patch' ? 'AI 局部修改前' : 'AI 写稿前');
              return { ...res, applied: true, note: clone(updated) };
            }
            if (actionKind === 'pages' && !res.truncated && Array.isArray(res.pages) && res.pages.length
              && (!Array.isArray(res.changedPageIds) || res.changedPageIds.length || res.pagesMode === 'replace')) {
              if (current.revision !== (request.baseRevision ?? note?.revision)) {
                return {
                  ...res,
                  conflict: true,
                  applied: false,
                  currentRevision: current.revision,
                  serverTitle: current.title,
                  serverBody: current.body,
                  note: clone(current),
                  turns: [userTurn, assistantTurn],
                };
              }
              const savedById = new Map((current.pages || []).map(p => [p.id, p]));
              const mergedPages = res.pages.map(pg => {
                const old = savedById.get(pg.id);
                return {
                  ...pg,
                  ...(pg.role ? { role: pg.role } : old?.role ? { role: old.role } : {}),
                  ...(pg.caption !== undefined ? { caption: pg.caption } : old?.caption ? { caption: old.caption } : {}),
                  ...(old?.rawAssetId ? { rawAssetId: old.rawAssetId } : {}),
                  ...(old?.assetId ? { assetId: old.assetId } : {}),
                  ...(old?.mediaAssetId ? { mediaAssetId: old.mediaAssetId } : {}),
                  ...(old?.mediaAssetIdB ? { mediaAssetIdB: old.mediaAssetIdB } : {}),
                  ...(old?.photoStyle ? { photoStyle: old.photoStyle } : {}),
                  ...(old?.photoCallout ? { photoCallout: clone(old.photoCallout) } : {}),
                  ...(old?.photoLabels?.length ? { photoLabels: [...old.photoLabels] } : {}),
                };
              });
              const styleEntry = res.styleId && (res.pagesMode !== 'merge' || !current.pages.length)
                ? VISUAL_STYLES.find(s => s.id === res.styleId || s.name === res.styleId)
                : null;
              const nextDesign = styleEntry
                ? applyVisualStyle(current, styleEntry.id, current.design?.template || NATIVE_TEMPLATE)
                : (current.design ? null : (current.platform === 'wechat' ? defaultWeChatDesign() : defaultEditorialDesign()));
              const placedBody = (current.platform === 'wechat' && mergedPages.length > 1 && String(current.body || '').trim())
                ? autoPlaceWeChatFigures(current.body, mergedPages, { replaceExisting: res.pagesMode === 'replace' })
                : current.body;
              const updated = await this.writeNote(current, {
                pages: mergedPages,
                ...(placedBody !== current.body ? { body: placedBody } : {}),
                ...(nextDesign ? { design: nextDesign } : {}),
                chatHistory: nextChat,
              }, 'AI 图页更新前');
              const composeTarget = Array.isArray(res.changedPageIds) && res.changedPageIds.length === 1
                ? res.changedPageIds[0]
                : 'all';
              return { ...res, applied: true, composeTarget, note: clone(updated) };
            }
            const updated = this.checkNote({ ...current, chatHistory: nextChat, revision: current.revision + 1, updatedAt: now() });
            await this.table('notes').put(updated.id, updated);
            return { ...res, applied: false, note: clone(updated) };
          }
          // Lazy creation: pure discussion / unmatched patch never creates an empty draft
          if (actionKind === 'draft' && String(res.body || '').trim()) {
            const plat = request.platform || 'xiaohongshu';
            const validAcct = request.accountId && this.table('accounts').get(request.accountId) ? request.accountId : undefined;
            const priorTurns = Array.isArray(request.history)
              ? request.history.map(item => ({
                id: randomUUID(), role: item.role, kind: 'discuss', text: item.content, createdAt: now(),
                ...(item.sources?.length ? { sources: item.sources } : {}),
              }))
              : [];
            const created = await this.createNote({
              platform: plat,
              title: res.title || '',
              idea: request.instruction.slice(0, 5000),
              ...(plat === 'wechat' && res.digest ? { digest: res.digest } : {}),
              ...(validAcct ? { accountId: validAcct } : {}),
              design: plat === 'wechat' ? defaultWeChatDesign() : defaultEditorialDesign(),
            }, undefined, {
              body: res.body || '',
              ...(Array.isArray(res.topics) && res.topics.length ? { topics: res.topics } : {}),
              ...(plat === 'wechat' && res.digest ? { digest: res.digest } : {}),
              status: 'writing',
              chatHistory: [...priorTurns, userTurn, assistantTurn].slice(-60),
            });
            return { ...res, applied: true, created: true, note: clone(created) };
          }
          return { ...res, applied: false, created: false, turns: [userTurn, assistantTurn] };
        });
      }
      finally {
        this.connectionJobs.delete(operation);
        if (request.requestId && this.proseControllers.get(request.requestId) === reqCtrl) {
          this.proseStatus.delete(request.requestId);
          this.proseControllers.delete(request.requestId);
        }
      }
    }
    if (request.action === 'prose.extractMeta') {
      if (this.closed) fail('closed', 'The creation studio is closed.');
      if (!this.ai?.extractProseMeta) fail('not-configured', 'AI metadata extractor is unavailable.');
      const { note, account, settings } = await this.serial(() => {
        const currentNote = request.noteId ? this.require('notes', request.noteId) : null;
        const resolvedAccountId = request.accountId ?? currentNote?.accountId;
        const acct = resolvedAccountId ? this.table('accounts').get(resolvedAccountId) : null;
        return { note: currentNote, account: acct ? clone(acct) : null, settings: this.settings() };
      });
      const combined = signal ? AbortSignal.any([signal, this.connectionAbort.signal]) : this.connectionAbort.signal;
      const operation = this.ai.extractProseMeta({
        platform: request.platform ?? note?.platform ?? 'xiaohongshu',
        account,
        title: request.title !== undefined ? request.title : (note?.title ?? ''),
        body: request.body,
        settings,
        signal: combined,
      });
      this.connectionJobs.add(operation);
      try { return await operation; } finally { this.connectionJobs.delete(operation); }
    }
    return this.serial(() => this.perform(request, { caller, userAction }));
  }
  async perform(request, { caller = 'tool', userAction = false } = {}) {
    switch (request.action) {
      case 'notes.search': {
        if (caller !== 'ui') fail('forbidden','Search from the studio.');
        const q = request.query.trim().toLowerCase();
        const notes = [];
        for (const [,note] of this.table('notes').entries()) {
          const value = [note.title,note.body,note.idea,...note.topics].find(s=>s?.toLowerCase().includes(q));
          if (!value) continue;
          if(request.idsOnly){notes.push(note.id);continue;}
          const offset = Math.max(0,value.toLowerCase().indexOf(q)-25);
          notes.push({id:note.id,platform:note.platform,title:note.title,updatedAt:note.updatedAt,
            excerpt:value===note.title ? note.body.slice(0,90) : value.slice(offset,offset+90)});
        }
        if(request.idsOnly)return {ids:notes};
        return {notes:notes.sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt)).slice(0,60)};
      }
      case 'list': {
        const notes = sorted(Array.from(this.table('notes').entries(), ([, note]) => summarize(note)));
        const end = request.offset + request.limit;
        return { notes: notes.slice(request.offset, end), total: notes.length, nextOffset: end < notes.length ? end : null };
      }
      case 'read': return { note: this.require('notes', request.id) };
      case 'create': return { note: await this.createNote(request) };
      case 'duplicate': {
        const source = this.require('notes', request.id);
        const time = now();
        const newNoteId = randomUUID();
        const targetPlatform = request.targetPlatform || source.platform || 'xiaohongshu';
        const baseTitle = (source.title || '').trim();
        const copyTitle = baseTitle ? `${baseTitle.slice(0, 480)}（副本）` : '未命名副本';
        const pages = [];
        for (let index = 0; index < (source.pages || []).length; index++) {
          const page = source.pages[index];
          const newPageId = `p${index + 1}-${randomUUID().slice(0, 6)}`;
          const clean = { id: newPageId, heading: page.heading, copy: page.copy };
          if (page.imagePrompt) clean.imagePrompt = page.imagePrompt;
          if (page.template) clean.template = page.template;
          if (page.photoStyle) clean.photoStyle = page.photoStyle;
          if (page.photoCallout) clean.photoCallout = clone(page.photoCallout);
          if (page.photoLabels?.length) clean.photoLabels = [...page.photoLabels];
          if (page.durationSec) clean.durationSec = page.durationSec;
          if (page.cameraMove) clean.cameraMove = page.cameraMove;
          if (page.narration) clean.narration = page.narration;
          if (page.svgArt) clean.svgArt = page.svgArt;
          if (request.keepMedia) {
            const cloneAsset = async srcId => {
              if (!srcId) return undefined;
              const srcAsset = this.table('assets').get(srcId);
              if (!srcAsset) return undefined;
              const cloned = { ...clone(srcAsset), id: randomUUID(), noteId: newNoteId, pageId: newPageId, createdAt: time };
              await this.table('assets').put(cloned.id, validate(assetSchema, cloned));
              return cloned.id;
            };
            const clonedMedia = await cloneAsset(page.mediaAssetId);
            const clonedRaw = await cloneAsset(page.rawAssetId);
            if (clonedMedia) clean.mediaAssetId = clonedMedia;
            if (clonedRaw) clean.rawAssetId = clonedRaw;
          }
          pages.push(clean);
        }
        const baseDesign = source.design ? clone(source.design) : (targetPlatform === 'wechat' ? defaultWeChatDesign() : defaultEditorialDesign());
        const note = this.checkNote({
          id: newNoteId, platform: targetPlatform, revision: 1,
          title: copyTitle, idea: source.idea || '', body: source.body || '',
          ...(source.digest ? { digest: source.digest } : {}),
          ...(source.author ? { author: source.author } : {}),
          ...(source.sourceUrl ? { sourceUrl: source.sourceUrl } : {}),
          topics: [...(source.topics || [])],
          pages, status: 'writing', createdAt: time, updatedAt: time,
          ...(source.titles?.length ? { titles: [...source.titles] } : {}),
          ...(source.accountId && this.table('accounts').get(source.accountId) ? { accountId: source.accountId } : {}),
          design: baseDesign,
        });
        await this.table('notes').put(note.id, note);
        return { note: clone(note) };
      }
      case 'update': {
        const current = this.require('notes', request.id); this.checkRevision(current, request.revision);
        const patch = clone(request.patch);
        // Server-owned draft receipt cannot be forged through ordinary edits.
        delete patch.wechatDraft;
        if (patch.pages) {
          const saved = new Map(current.pages.map(page => [page.id, page]));
          patch.pages = patch.pages.map(page => {
            const old = saved.get(page.id), next = { ...page };
            delete next.rawAssetId; delete next.assetId; delete next.mediaAssetId; delete next.mediaAssetIdB;
            // Editable data cannot resurrect an obsolete artifact or attach arbitrary assets.
            if (old?.rawAssetId) next.rawAssetId = old.rawAssetId;
            if (old?.assetId) next.assetId = old.assetId;
            if (old?.mediaAssetId) next.mediaAssetId = old.mediaAssetId;
            if (old?.mediaAssetIdB) next.mediaAssetIdB = old.mediaAssetIdB;
            return next;
          });
        }
        return { note: await this.writeNote(current, patch, 'Before edit') };
      }
      case 'delete': {
        const current = this.require('notes', request.id);
        if (request.revision !== undefined) this.checkRevision(current, request.revision);
        const noteRuns = Array.from(this.table('runs').entries(), ([, run]) => run).filter(run => run.noteId === current.id);
        if (noteRuns.some(run => ['queued', 'running'].includes(run.status) || this.runner.jobs.has(run.id))) {
          fail('busy', 'This note has an active task. Wait for it or cancel it before deleting.');
        }
        for (const run of noteRuns) {
          if (run.status === 'awaiting-confirm') {
            await this.putRun({ ...run, status: 'cancelled', message: 'Note deleted. Pending confirmation cancelled.' });
          }
          if (!['queued', 'running'].includes(run.status)) {
            await this.removeRecord('runs', run.id).catch(() => {});
          }
        }
        for (const [vid, ver] of Array.from(this.table('versions').entries())) {
          if (ver.noteId === current.id) await this.removeRecord('versions', vid);
        }
        for (const [aid, asset] of Array.from(this.table('assets').entries())) {
          if (asset.noteId === current.id) await this.removeRecord('assets', aid);
        }
        await this.removeRecord('notes', current.id);
        return { deleted: true, id: current.id };
      }
      case 'state': {
        const rawAccounts = Array.from(this.table('accounts').entries(), ([, account]) => account);
        const accounts = await Promise.all(rawAccounts.map(a => this.publicAccount(a)));
        return {
          notes: sorted(Array.from(this.table('notes').entries(), ([, note]) => summarize(note))),
          accounts,
          runs: sorted(Array.from(this.table('runs').entries(), ([, run]) => publicRun(run, true))).slice(0, 100),
          activeProse: Array.from(this.proseStatus.entries(), ([id, st]) => ({ id, ...st })),
          activeNovels: this.novels ? this.novels.activeJobs() : [],
          settings: await this.publicSettings({ redactEnv: caller === 'tool' }),
        };
      }
      case 'writing.guide': return { guide: getWritingGuide() };
      case 'settings.read': return { settings: await this.publicSettings({ redactEnv: caller === 'tool' }) };
      case 'settings.save': {
        const { apiKey, clearKey, ...image } = request.image ?? {};
        const { appSecret, clearSecret, ...wechatPatch } = request.wechat ?? {};
        const current = this.settings();
        if (request.settingsRevision !== undefined) this.checkRevision(current, request.settingsRevision);
        const nextWechatRaw = request.wechat ? {
          ...(current.wechat ?? {}),
          ...wechatPatch,
          ...(wechatPatch.appId !== undefined ? { appId: wechatPatch.appId.trim() } : {}),
          ...(wechatPatch.apiBaseUrl !== undefined ? { apiBaseUrl: wechatPatch.apiBaseUrl.trim() } : {}),
          ...(wechatPatch.defaultAuthor !== undefined ? { defaultAuthor: wechatPatch.defaultAuthor.trim() } : {}),
          ...(wechatPatch.contentSourceUrl !== undefined ? { contentSourceUrl: wechatPatch.contentSourceUrl.trim() } : {}),
        } : current.wechat;
        const nextTextRaw = { ...current.text, ...request.text };
        if (!nextTextRaw.reasoningEffort || nextTextRaw.reasoningEffort === 'auto') delete nextTextRaw.reasoningEffort;
        let nextReviewRaw = request.review ? { ...(current.review ?? { provider: '', model: '' }), ...request.review } : (current.review ? { ...current.review } : undefined);
        if (nextReviewRaw) {
          nextReviewRaw.provider = String(nextReviewRaw.provider || '').trim();
          nextReviewRaw.model = String(nextReviewRaw.model || '').trim();
          if (!nextReviewRaw.reasoningEffort || nextReviewRaw.reasoningEffort === 'auto') delete nextReviewRaw.reasoningEffort;
          if (!!nextReviewRaw.provider !== !!nextReviewRaw.model) fail('invalid-input', 'Review provider and model must be set together, or both empty to follow the writing model.');
          if (!nextReviewRaw.provider && !nextReviewRaw.model && !nextReviewRaw.reasoningEffort) nextReviewRaw = undefined;
        }
        const settings = validate(settingsSchema, {
          revision: current.revision + 1,
          image: { ...current.image, ...image },
          text: nextTextRaw,
          ...(nextReviewRaw ? { review: nextReviewRaw } : {}),
          ...(nextWechatRaw ? { wechat: nextWechatRaw } : {}),
          ...(current.providers ? { providers: clone(current.providers) } : {}),
        });
        if (clearKey && apiKey?.trim()) fail('invalid-input', 'Remove the saved key or enter a new key, not both.');
        if (clearKey && (!current.image.baseUrl || !settings.image.baseUrl || canonicalImageBase(current.image.baseUrl) !== canonicalImageBase(settings.image.baseUrl))) fail('invalid-input', 'Remove a key only from the currently saved endpoint. Save endpoint changes separately.');
        if (apiKey !== undefined && /[\u0000-\u001f\u007f]/.test(apiKey)) fail('invalid-image-key', 'Enter an image API key without control characters.');
        if (clearSecret && appSecret?.trim()) fail('invalid-input', 'Remove the saved AppSecret or enter a new AppSecret, not both.');
        if (appSecret !== undefined && /[\u0000-\u001f\u007f]/.test(appSecret)) fail('invalid-wechat-secret', 'Enter a WeChat AppSecret without control characters.');
        if (clearSecret && (!current.wechat?.appId || !settings.wechat?.appId || current.wechat.appId.trim() !== settings.wechat.appId.trim())) fail('invalid-input', 'Remove the AppSecret only for the currently saved AppID.');
        if (appSecret?.trim() && !settings.wechat?.appId?.trim()) fail('invalid-input', 'Enter a WeChat AppID before saving an AppSecret.');
        if (settings.wechat?.apiBaseUrl) canonicalWeChatBase(settings.wechat.apiBaseUrl);
        // Always finish legacy binding against CURRENT saved settings before
        // allowing a destination edit, rotation or removal.
        await this.media?.ensureMigration?.(current.image);
        if (!!settings.text.provider !== !!settings.text.model) fail('invalid-input', 'Text provider and model must be set together, or both empty to follow the DSH default.');
        const imageChanged = inputHash(settings.image) !== inputHash(current.image) || !!apiKey?.trim() || clearKey === true;
        if (imageChanged) {
          const imageRuns = Array.from(this.table('runs').entries(), ([, run]) => run).filter(run => run.stage === 'images');
          if (imageRuns.some(run => ['queued', 'running'].includes(run.status) || this.runner.jobs.has(run.id))) fail('busy', 'An image task is active. Wait for it to settle before changing image API configuration or credentials.');
          // Invalidate saved authority BEFORE rotating credentials or changing its destination.
          for (const run of imageRuns) if (run.status === 'awaiting-confirm') await this.putRun({ ...run, status: 'cancelled', message: 'Image API configuration or credentials changed. Prepare and review a new image task.', error: { code: 'snapshot-stale', message: 'Prepare a new image confirmation with the current image API settings.' } });
        }
        if (apiKey?.trim() || clearKey) {
          if (!this.media) fail('not-configured', 'Image service is unavailable.');
          if (clearKey) await this.media.clearKey(settings.image);
          else await this.media.setKey(apiKey.trim(), settings.image);
        }
        if (appSecret?.trim() || clearSecret) {
          if (!this.wechat) fail('not-configured', 'WeChat service is unavailable.');
          if (clearSecret) await this.wechat.clearSecret(settings.wechat);
          else await this.wechat.setSecret(appSecret.trim(), settings.wechat);
        }
        await this.table('settings').put('config', settings);
        return { settings: await this.publicSettings() };
      }
      case 'account.save': {
        const { wechatAppSecret, clearWechatSecret, ...incomingAccount } = request.account ?? {};
        const current = incomingAccount.id ? this.require('accounts', incomingAccount.id) : undefined;
        if (current) this.checkRevision(current, incomingAccount.revision);
        const normalizedAppId = incomingAccount.wechatAppId !== undefined ? incomingAccount.wechatAppId.trim() : current?.wechatAppId;
        const account = validate(accountSchema, {
          name: '', field: '', audience: '', voice: '', visualStyle: '', pillars: [],
          ...current, ...incomingAccount,
          ...(normalizedAppId !== undefined ? { wechatAppId: normalizedAppId } : {}),
          id: current?.id ?? randomUUID(), revision: (current?.revision ?? 0) + 1,
        });
        if (clearWechatSecret && wechatAppSecret?.trim()) fail('invalid-input', 'Remove the saved AppSecret or enter a new AppSecret, not both.');
        if (wechatAppSecret !== undefined && /[\u0000-\u001f\u007f]/.test(wechatAppSecret)) fail('invalid-wechat-secret', 'Enter a WeChat AppSecret without control characters.');
        if (wechatAppSecret?.trim() && !account.wechatAppId?.trim()) fail('invalid-input', 'Enter a WeChat AppID before saving an account AppSecret.');
        if (clearWechatSecret && !account.wechatAppId?.trim()) fail('invalid-input', 'Account has no saved AppID to clear AppSecret for.');
        if (wechatAppSecret?.trim() || clearWechatSecret) {
          if (!this.wechat) fail('not-configured', 'WeChat service is unavailable.');
          if (clearWechatSecret) await this.wechat.clearSecret({ appId: account.wechatAppId });
          else await this.wechat.setSecret(wechatAppSecret.trim(), { appId: account.wechatAppId });
        }
        await this.table('accounts').put(account.id, account);
        return { account: await this.publicAccount(account) };
      }
      case 'account.delete': {
        const current = this.require('accounts', request.id);
        if (request.revision !== undefined) this.checkRevision(current, request.revision);
        const activeAccountRuns = Array.from(this.table('runs').entries(), ([, run]) => run).filter(run => run.stage === 'account' && run.accountId === current.id);
        if (activeAccountRuns.some(run => ['queued', 'running'].includes(run.status) || this.runner.jobs.has(run.id))) {
          fail('busy', 'This account has an active positioning task. Cancel it before deleting.');
        }
        for (const [, note] of Array.from(this.table('notes').entries())) {
          if (note.accountId === current.id) {
            const unlinked = clone(note);
            delete unlinked.accountId;
            unlinked.revision += 1;
            unlinked.updatedAt = now();
            await this.table('notes').put(unlinked.id, this.checkNote(unlinked));
          }
        }
        await this.removeRecord('accounts', current.id);
        return { deleted: true, id: current.id };
      }
      case 'run.start': return this.startRun(request);
      case 'run.read': return { run: publicRun(this.require('runs', request.id)) };
      case 'run.cancel': {
        const current = this.require('runs', request.id);
        if (!['queued', 'running', 'awaiting-confirm'].includes(current.status)) return { run: publicRun(current) };
        this.runner.cancel(current.id);
        const run = await this.putRun({ ...current, status: 'cancelled', message: 'Cancelled. Saved page results are retained.' });
        return { run: publicRun(run) };
      }
      case 'run.delete': {
        const current = this.require('runs', request.id);
        if (['queued', 'running'].includes(current.status) || this.runner.jobs.has(current.id)) {
          fail('busy', 'Cancel this active task before deleting it.');
        }
        if (current.status === 'awaiting-confirm') fail('busy', 'Cancel the pending confirmation before deleting this task.');
        if (hasUnadoptedRunOutput(current) && !(request.discardOutput && userAction && caller === 'ui')) {
          fail('unadopted-run-output', 'This task has unadopted output. Confirm deletion of the output in the studio UI.');
        }
        await this.removeRecord('runs', current.id);
        return { deleted: true, id: current.id };
      }
      case 'images.confirm': {
        let run = this.require('runs', request.id);
        if (run.stage !== 'images') fail('invalid-input', 'This task is not an image generation task.');
        // Repeated clicks return the same job, including its terminal state.
        if (run.confirmedAt || run.status !== 'awaiting-confirm') return { run: publicRun(run) };
        if (inputHash({ snapshot: run.snapshot, input: run.input }) !== run.inputHash) fail('snapshot-mismatch', 'Stored image prompts or settings failed verification. Prepare a new task.');
        if (inputHash(run.snapshot.settings.image) !== inputHash(this.settings().image)) fail('snapshot-stale', 'Image API settings changed after preparation. Prepare and review a new image task.');
        if (run.input.missingOnly && this.require('notes', run.noteId).revision !== run.baseRevision) {
          fail('snapshot-stale', 'The draft changed after the missing images were prepared. Cancel this confirmation and prepare a new one.');
        }
        if (!this.media || !(await this.media.hasKey(this.settings().image))) fail('not-configured', 'Add an image API key in Settings. Codex login does not include image API access.');
        if (!run.snapshot.settings.image.baseUrl || !run.snapshot.settings.image.model) fail('not-configured', 'Set the image API base URL and model before preparing image generation.');
        run = await this.putRun({ ...run, status: 'queued', confirmedAt: now(), message: 'Confirmed. Starting the stored image request.' });
        this.runner.start(run.id); return { run: publicRun(run) };
      }
      case 'run.adopt': return this.adoptRun(request);
      case 'versions.list': {
        this.require('notes', request.noteId);
        const all = sorted(Array.from(this.table('versions').entries(), ([, version]) => version).filter(version => version.noteId === request.noteId));
        const end = request.offset + request.limit;
        return { versions: all.slice(request.offset, end).map(({ note, ...version }) => version), total: all.length, nextOffset: end < all.length ? end : null };
      }
      case 'versions.restore': {
        const version = this.require('versions', request.id), current = this.require('notes', version.noteId); this.checkRevision(current, request.revision);
        const restoredBase = normalizeLegacyNote(version.note);
        const note = this.checkNote({
          ...restoredBase, id: current.id, createdAt: current.createdAt, revision: current.revision + 1, updatedAt: now(),
          ...(current.chatHistory ? { chatHistory: current.chatHistory } : {}),
        });
        await this.version(current, 'Before restore'); await this.table('notes').put(note.id, note);
        return { note };
      }
      case 'asset.remove': {
        const current = this.require('notes', request.noteId);
        const page = current.pages.find(p => p.id === request.pageId);
        if (!page) fail('invalid-input', 'The selected page is not in this note.');
        const slot = request.slot === 'secondary' ? 'secondary' : 'primary';
        const pages = current.pages.map(p => {
          if (p.id !== page.id) return p;
          const next = { ...p };
          if (slot === 'secondary') delete next.mediaAssetIdB;
          else delete next.mediaAssetId;
          delete next.assetId;
          return next;
        });
        const patch = { pages, ...(current.status === 'ready' ? { status: 'writing' } : {}) };
        const note = await this.writeNote(current, patch, 'Before removing page media');
        return { note };
      }
    }
  }
  async startRun(request) {
    let resume;
    let prevRun;
    if (request.resumeFromRunId) {
      prevRun = this.require('runs', request.resumeFromRunId);
      const resumeStep = resolveResumeStep(prevRun);
      if (!resumeStep) fail('invalid-input', 'This task has no completed checkpoint to resume from. Start a fresh task instead.');
      resume = {
        fromRunId: prevRun.id,
        resumeStep,
        ...(prevRun.writing?.recipeId ? { recipeId: prevRun.writing.recipeId } : {}),
        ...(prevRun.writing?.plan ? { plan: clone(prevRun.writing.plan) } : {}),
        ...(prevRun.writing?.liveSources?.length ? { liveSources: clone(prevRun.writing.liveSources) } : {}),
        ...(prevRun.newsSearch ? { newsSearch: clone(prevRun.newsSearch) } : {}),
        ...(prevRun.writing?.bodySegment1 ? { bodySegment1: clone(prevRun.writing.bodySegment1) } : {}),
        ...(prevRun.writing?.bodyDraft ? { bodyDraft: clone(prevRun.writing.bodyDraft) } : {}),
        ...(prevRun.result ? { candidate: clone(prevRun.result) } : {}),
        ...(prevRun.writing?.report ? { report: clone(prevRun.writing.report) } : {}),
        ...(prevRun.writing?.revision ? { revision: clone(prevRun.writing.revision) } : {}),
      };
    }
    const stage = prevRun ? prevRun.stage : request.stage;
    const resolvedNoteId = request.noteId ?? (prevRun?.noteId && this.table('notes').get(prevRun.noteId) ? prevRun.noteId : undefined);
    const note = resolvedNoteId ? this.require('notes', resolvedNoteId) : undefined;
    const resolvedAccountId = request.accountId ?? note?.accountId ?? (prevRun?.accountId && this.table('accounts').get(prevRun.accountId) ? prevRun.accountId : undefined);
    const accountId = resolvedAccountId;
    const account = accountId ? this.require('accounts', accountId) : undefined;
    if (['images', 'compose', 'design', 'review', 'revise'].includes(stage) && !note) fail('invalid-input', 'Select and save a note before this stage.');
    const brief = request.brief !== undefined ? request.brief : prevRun?.input?.brief;
    const instruction = request.instruction !== undefined ? request.instruction : prevRun?.input?.instruction;
    if (!note && !account && !brief?.trim()) fail('invalid-input', 'Enter a brief or select a note or account.');
    if (['images', 'compose'].includes(stage) && !note.pages.length) fail('invalid-input', 'Save page copy before designing or generating images.');
    if (stage === 'design' && !note.pages.length && !String(note.body || '').trim() && !String(note.title || '').trim()) fail('invalid-input', 'Save page copy or article body before designing visuals.');
    if (request.pageId && !['images', 'compose'].includes(stage)) fail('invalid-input', 'pageId applies only to image and compose tasks.');
    if (request.pageId && !note?.pages.some(page => page.id === request.pageId)) fail('invalid-input', 'The selected page is not in this note.');
    if (request.missingOnly && (request.pageId || !['images', 'compose'].includes(stage))) fail('invalid-input', 'A missing-pages task applies to image or compose stages without a single page selection.');
    const platform = request.platform ?? prevRun?.input?.platform ?? (note?.platform && note.platform !== 'xiaohongshu' ? note.platform : undefined);
    const wcAutoPages = (platform === 'wechat' && stage === 'design' && request.pageCount == null && note?.body?.trim())
      ? recommendedWeChatPageCount(note.body, 0)
      : 0;
    const pageCount = request.pageCount ?? prevRun?.input?.pageCount ?? (wcAutoPages >= 3
      ? wcAutoPages
      : (note?.pages.length >= 3 && note.pages.length <= 20 ? note.pages.length : (platform === 'wechat' ? 3 : 4)));
    const recipe = request.recipe ?? prevRun?.input?.recipe ?? 'auto';
    const materials = request.materials !== undefined ? request.materials : (prevRun?.input?.materials ?? '');
    const creativeMode = request.creativeMode ?? prevRun?.input?.creativeMode;
    const visualMode = request.visualMode ?? prevRun?.input?.visualMode;
    const visualStrategy = request.visualStrategy ?? prevRun?.input?.visualStrategy;
    const input = { ...(platform ? { platform } : {}), ...(brief !== undefined ? { brief } : {}), ...(instruction !== undefined ? { instruction } : {}), recipe, ...(creativeMode ? { creativeMode } : {}), ...(visualMode ? { visualMode } : {}), ...(visualStrategy ? { visualStrategy } : {}), materials, pageCount, ...(request.pageId ? { pageId: request.pageId } : {}), ...(request.missingOnly ? { missingOnly: true } : {}), ...(request.liveSearch !== undefined ? { liveSearch: request.liveSearch } : prevRun?.input?.liveSearch !== undefined ? { liveSearch: prevRun.input.liveSearch } : {}), ...(request.resumeFromRunId ? { resumeFromRunId: request.resumeFromRunId } : {}) };
    const snapshot = { settings: this.settings(), ...(note ? { note } : {}), ...(account ? { account } : {}), ...(resume ? { resume } : {}) };
    const pages = ['images', 'compose'].includes(stage) ? selectRenderPages(note, stage, input) : [];
    if (input.missingOnly && !pages.length) fail('missing-pages', 'There are no missing pages for this image action.');
    if (stage === 'images') {
      if (isEditorialDesign(note)) fail('local-layout-only', '本地高定信息图请直接使用本地排版。');
      if (isHybridDesign(note) && !pages.length) fail('no-ai-art-pages', '当前待处理页均为数据图表或流程图，可直接本地高清直出；如需单页 AI 插图，请点击该页的「补画 AI 主视觉」。');
      if (!this.media?.describePage) fail('not-configured', 'The image service cannot prepare exact requests.');
      input.snapshot = { note: clone(note), image: { ...snapshot.settings.image, hasKey: !!(await this.media.hasKey(this.settings().image)) }, requests: pages.map(page => ({ pageId: page.id, ...this.media.describePage({ note: clone(note), page: clone(page), settings: clone(snapshot.settings.image) }) })) };
    }
    const hash = inputHash({ snapshot, input });
    for (const [, existing] of this.table('runs').entries()) {
      if (existing.stage !== stage || !['queued', 'running', 'awaiting-confirm'].includes(existing.status)) continue;
      if (existing.inputHash === hash) return { run: publicRun(existing) };
      if (note && existing.noteId === note.id) fail('busy', 'This note already has an active task for this stage. Wait for it or cancel it before changing the request.');
      if (stage === 'account' && accountId && existing.accountId === accountId) fail('busy', 'This account already has an active positioning task. Wait for it or cancel it first.');
    }
    const time = now();
    const run = validate(runSchema, { id: randomUUID(), ...(note ? { noteId: note.id, baseRevision: note.revision } : {}), ...(accountId ? { accountId } : {}), stage, status: stage === 'images' ? 'awaiting-confirm' : 'queued', progress: 0, message: stage === 'images' ? 'Review the saved prompts, page count and image API settings, then confirm generation. Price is unknown and the provider may charge.' : 'Queued', input, snapshot, inputHash: inputHash({ snapshot, input }), createdAt: time, updatedAt: time });
    await this.table('runs').put(run.id, run);
    if (run.stage !== 'images') this.runner.start(run.id);
    return { run: publicRun(run) };
  }
  async adoptRun(request) {
    const run = this.require('runs', request.id);
    // Persisted status is not authority to bypass deterministic writing blocks.
    if (run.writing?.report?.local.issues.some(issue => issue.severity === 'block')) fail('writing-quality-blocked', 'Local writing checks block adoption. Inspect the saved candidate and diagnostics, then start a new task.');
    if (run.adopted) return run.adopted.noteId ? { note: this.require('notes', run.adopted.noteId) } : { account: this.require('accounts', run.adopted.accountId) };
    const partialImages = ['images', 'compose'].includes(run.stage) && ['failed', 'interrupted', 'unknown', 'cancelled'].includes(run.status) && run.result?.pages?.some(page => page.rawAssetId || page.assetId);
    if (run.status !== 'completed' && !partialImages) fail('not-ready', 'This task has no completed candidate to adopt.');
    if (!run.result) fail('not-ready', 'This task has no candidate.');
    if (run.writing && ['full', 'draft', 'revise'].includes(run.stage)) {
      const checked = evaluateDraft(run.result, { run, plan: run.writing.plan, repairCount: run.writing.repairCount });
      if (checked.local.issues.some(issue => issue.severity === 'block')) fail('writing-quality-blocked', 'Local writing checks block this candidate. Inspect diagnostics and start a new task.');
    }
    if (run.stage === 'topics') fail('choose-topic', 'Choose a topic card and create a note from its title and angle.');
    if (run.stage === 'account') {
      const current = run.accountId ? this.require('accounts', run.accountId) : undefined;
      if (current) { this.checkRevision(current, run.snapshot.account.revision); if (request.revision !== undefined) this.checkRevision(current, request.revision); }
      const account = validate(accountSchema, { ...(current ?? {}), ...run.result.account, id: current?.id ?? run.id, revision: (current?.revision ?? 0) + 1 });
      await this.table('accounts').put(account.id, account);
      await this.putRun({ ...run, adopted: { accountId: account.id, revision: account.revision } }); return { account };
    }
    let current = run.noteId ? this.require('notes', run.noteId) : undefined;
    if (current) {
      if (!['images', 'compose'].includes(run.stage)) this.checkRevision(current, run.baseRevision);
      if (request.revision !== undefined) this.checkRevision(current, request.revision);
    }
    let patch = clone(run.result);
    if (current && ['revise', 'design'].includes(run.stage) && patch.pages) {
      const previous = new Map(current.pages.map(page => [page.id, page]));
      patch.pages = patch.pages.map(page => {
        const old = previous.get(page.id);
        const unchanged = old && old.heading === page.heading && old.copy === page.copy && old.imagePrompt === page.imagePrompt;
        return { ...(unchanged ? old : {}), ...page };
      });
      if (run.stage === 'design' && current.platform === 'wechat' && patch.pages.length > 1 && String(current.body || '').trim()) {
        const placed = autoPlaceWeChatFigures(current.body, patch.pages, { replaceExisting: true });
        if (placed !== current.body) patch.body = placed;
      }
    }
    if (['images', 'compose'].includes(run.stage)) {
      const replacements = new Map(patch.pages.map(page => [page.id, page]));
      const exactMatch = current.revision === run.baseRevision;
      patch = {
        pages: current.pages.map(page => {
          const rep = replacements.get(page.id);
          if (!rep) return page;
          return exactMatch
            ? rep
            : { ...page, ...(rep.rawAssetId ? { rawAssetId: rep.rawAssetId } : {}), ...(rep.assetId ? { assetId: rep.assetId } : {}) };
        }),
      };
    }
    // Generated text is a candidate and cannot silently declare publication readiness.
    if (['full', 'draft', 'revise'].includes(run.stage) || run.stage === 'review' && run.writing?.report?.decision !== undefined && run.writing.report.decision !== 'pass') patch.status = 'writing';
    else if (current && ['idea', 'writing'].includes(current.status)) {
      const nextPages = patch.pages ?? current.pages;
      const imagesComplete = hasFinishedPages({ ...current, pages: nextPages });
      const cleanReviewPassed = run.stage === 'review'
        ? (run.writing?.report ? run.writing.report.decision === 'pass' : !(patch.review?.issues?.length))
        : (['images', 'compose'].includes(run.stage) && noteReviewState(current) === 'current' && !(current.review.issues?.length));
      if (imagesComplete && cleanReviewPassed) patch.status = 'ready';
    }
    const validated = validate(fieldsSchema.partial(), patch, 'invalid-model-output');
    let note;
    if (current) note = await this.writeNote(current, validated, `Before adopting ${run.stage}`);
    else {
      const time = now();
      const platform = run.input?.platform === 'wechat' ? 'wechat' : 'xiaohongshu';
      note = this.checkNote({
        id: run.id, platform, revision: 1, title: '', idea: run.input.brief ?? '', body: '', topics: [], pages: [],
        ...(platform === 'wechat' ? { design: defaultWeChatDesign() } : {}),
        status: 'writing', createdAt: time, updatedAt: time,
        ...(run.accountId ? { accountId: run.accountId } : {}), ...validated,
      });
      if (note.review) note.review.contentHash = reviewContentHash(note);
      // Deterministic note id makes adoption safe if writing the task marker previously failed.
      const existing = this.table('notes').get(note.id); if (existing) fail('conflict', 'An adopted note already exists. Reload the library before adopting again.');
      await this.table('notes').put(note.id, note);
    }
    await this.putRun({ ...run, adopted: { noteId: note.id, revision: note.revision } }); return { note };
  }
  async assetResponse(id) {
    if (this.closed) fail('closed', 'The creation studio is closed.');
    if (typeof id === 'string' && id.startsWith('style-preview:')) return this.stylePreviewResponse(id.slice('style-preview:'.length));
    if (!idSchema.safeParse(id).success) fail('invalid-input', 'Invalid asset id.');
    if (!this.media) fail('not-configured', 'Image service is unavailable.');
    return this.media.assetResponse(id);
  }
  async stylePreviewResponse(id) { if (this.closed) fail('closed', 'The creation studio is closed.'); if (!this.media?.stylePreviewResponse) fail('not-configured', 'Style preview service is unavailable.'); return this.media.stylePreviewResponse(id); }
  async exportZip(id) { if (this.closed) fail('closed', 'The creation studio is closed.'); if (!idSchema.safeParse(id).success) fail('invalid-input', 'Invalid note id.'); if (!this.media) fail('not-configured', 'Image service is unavailable.'); return this.media.exportZip({ note: this.require('notes', id) }); }
  async exportBatchZip(ids) {
    if (this.closed) fail('closed', 'The creation studio is closed.');
    if (!Array.isArray(ids) || !ids.length || ids.length > 20 || !ids.every(id => idSchema.safeParse(id).success)) fail('invalid-input', 'Invalid note ids for batch export.');
    if (!this.media) fail('not-configured', 'Image service is unavailable.');
    return this.media.exportBatchZip({ notes: ids.map(id => this.require('notes', id)) });
  }
  async close() {
    if (this.closing) return this.closing;
    this.closed = true;
    for (const ctrl of this.proseControllers.values()) ctrl.abort(new Error('创作工作台已关闭'));
    this.proseControllers.clear();
    this.connectionAbort.abort(new Error('创作工作台已关闭'));
    this.agentProviders?.close?.();
    this.closing = (async () => {
      try {
        const settled = await Promise.allSettled([this.runner.close(), this.novels?.close(), ...this.connectionJobs]);
        await this.tail;
        const runnerFail = settled[0];
        if (runnerFail?.status === 'rejected') throw runnerFail.reason;
      } finally {
        await this.domain.close();
      }
    })();
    return this.closing;
  }
}

// Keep the model-facing schema compact: state returns summaries, run.read retrieves one candidate.
const schemaObject = properties => ({ type: 'object', additionalProperties: false, properties });
const stringProperty = { type: 'string' };
const pageProperties = Object.fromEntries(['id', 'heading', 'copy', 'imagePrompt', 'rawAssetId', 'assetId', 'template'].map(key => [key, stringProperty]));
const pageParameter = { ...schemaObject(pageProperties), required: ['id', 'heading', 'copy'] };
const designParameter = { ...schemaObject({ style: stringProperty, palette: { type: 'array', items: stringProperty }, template: stringProperty }), required: ['style', 'palette', 'template'] };
const reviewParameter = { ...schemaObject({ summary: stringProperty, issues: { type: 'array', items: stringProperty } }), required: ['summary', 'issues'] };
export const toolParameters = {
  ...schemaObject({
    action: { type: 'string', enum: ['list', 'read', 'create', 'duplicate', 'update', 'delete', 'state', 'writing.guide', 'account.save', 'account.delete', 'settings.read', 'settings.save', 'connections.catalog', 'connections.check', 'run.start', 'run.read', 'run.cancel', 'run.delete', 'run.adopt', 'versions.list', 'versions.restore'] },
    id: { type: 'string', description: 'Note, run or version id for the selected action.' },
    offset: { type: 'integer', description: 'List/version offset; default 0.' }, limit: { type: 'integer', description: 'List/version page size 1..200; default 100.' },
    noteId: { type: 'string', description: 'Source note for tasks or version listing.' }, accountId: stringProperty,
    revision: { type: 'integer', description: 'Required saved revision for update/restore; optional additional check for adopt.' },
    settingsRevision: { type: 'integer', minimum: 1, description: 'Saved settings revision for settings.save conflict protection.' },
    target: { type: 'string', enum: ['text', 'review', 'image'], description: 'Connection to check using saved settings.' },
    title: stringProperty, idea: stringProperty,
    platform: { type: 'string', enum: PLATFORMS },
    digest: stringProperty, author: stringProperty,
    stage: { type: 'string', enum: STAGES, description: 'Text stages return validated candidates for explicit adoption. Images prepares user confirmation only; full stops before images. Compose uses existing raw images.' },
    brief: stringProperty, instruction: stringProperty,
    recipe: { type: 'string', enum: ['auto', 'tutorial', 'explainer', 'comparison', 'checklist', 'experience'], description: 'Optional writing method for run.start; default auto. writing.guide explains methods and checks.' },
    materials: { type: 'string', maxLength: 20000, description: 'Optional user reference facts or source text for run.start; quotations are not external fact verification.' },
    pageCount: { type: 'integer', description: '3..9 pages; default 4.' }, pageId: { type: 'string', description: 'Optional single page for images/compose.' },
    missingOnly: { type: 'boolean', description: 'For images or compose, select only missing pages eligible for the stage.' },
    patch: schemaObject({ title: stringProperty, idea: stringProperty, body: stringProperty, digest: stringProperty, author: stringProperty, status: { type: 'string', enum: STATUSES }, accountId: stringProperty, titles: { type: 'array', items: stringProperty }, topics: { type: 'array', items: stringProperty }, pages: { type: 'array', items: pageParameter }, design: designParameter, review: reviewParameter }),
    account: schemaObject({ id: stringProperty, revision: { type: 'integer' }, ...Object.fromEntries(['name', 'field', 'audience', 'voice', 'visualStyle'].map(key => [key, stringProperty])), pillars: { type: 'array', items: stringProperty } }),
    image: schemaObject(Object.fromEntries(['baseUrl', 'model', 'size', 'quality'].map(key => [key, stringProperty]))),
    text: schemaObject({ provider: stringProperty, model: stringProperty, reasoningEffort: { type: 'string', enum: REASONING_EFFORTS } }),
    review: schemaObject({ provider: stringProperty, model: stringProperty, reasoningEffort: { type: 'string', enum: REASONING_EFFORTS } }),
  }), required: ['action'],
};

export const legacyToolParameters = {
  ...schemaObject(Object.fromEntries(['action', 'offset', 'limit', 'id', 'title', 'revision', 'patch'].map(key => [key, toolParameters.properties[key]]))),
  required: ['action'],
};
legacyToolParameters.properties.action = { type: 'string', enum: ['list', 'read', 'create', 'update'] };
