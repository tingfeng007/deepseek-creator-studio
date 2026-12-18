import { StudioService, domainSpec, ENDPOINT, toolParameters, legacyToolParameters } from './store.js';
import { createAIService } from './ai.js';
import { planBook, interviewBook } from './book-plan.js';
import { planSeries } from './series.js';
import { planCovers } from './cover-ideas.js';
import { assistBook } from './book-assist.js';
import { createBooks } from './books.js';
import { novelDomainSpec } from './novel.js';
import { createMediaService } from './media.js';
import { createConnectionsService } from './connections.js';
import { createWeChatService } from './wechat-api.js';
import { createAgentProvidersService } from './agent-providers.js';
import { fetchArticleReference } from './article-extract.js';
import { fetchHotspots, fetchTopicLiveNews } from './hotspots.js';
import { createBrowserDraftsService } from './browser-drafts.js';
const CHANNEL = '/api';
const BASE = CHANNEL + '/' + ENDPOINT.slice(0, ENDPOINT.lastIndexOf('/'));
export const inject = ['storageDomain', 'connection', 'tools', 'agents', 'agentDefaultModel', 'llm', 'credentials', 'systemPrompt', 'sessionPersistence'];

export async function apply(ctx) {
  const domain = await ctx.storageDomain.open(domainSpec);
  if (ctx.fiber.uid === null) { await domain.close(); return; }
  const books = createBooks(spec => ctx.storageDomain.open(spec));
  ctx.effect(() => () => books.close());
  let service;
  const media = createMediaService(ctx, {
    saveAsset: asset => service.saveAsset(asset),
    getAsset: id => id ? service.getAsset(id) : undefined,
  });
  const wechat = createWeChatService(ctx, {
    getAsset: id => id ? service.getAsset(id) : undefined,
  });
  const agentProviders = createAgentProvidersService(ctx);
  const browserDrafts = createBrowserDraftsService({
    getAsset: id => id ? service.getAsset(id) : undefined,
  });
  service = new StudioService(domain, { ai: createAIService(ctx, { searchNews: fetchTopicLiveNews, agentProviders }), media, connections: createConnectionsService(ctx), wechat, agentProviders, browserDrafts, fetchReference: fetchArticleReference, fetchHotspots, openNovelDomain: () => ctx.storageDomain.open(novelDomainSpec) });
  ctx.effect(() => () => service.close());
  await service.initialize();
  // Exact routes coexist with DSH's occupied generated RPC dispatcher. Connection
  // owns authentication, owner access and mounting. Do not inject webServer.
  const registerDownload = (path, fetch) => ctx.effect(() => ctx.connection.fetch.register({
    path, methods: ['GET'], requestBody: 'buffered',
    async fetch(request) {
      try {
        request.signal.throwIfAborted();
        const params = new URL(request.url).searchParams;
        return await fetch(params.get('id'), params);
      }
      catch (error) { return Response.json({ error: { code: error.code ?? 'media-error', message: error.message ?? String(error) } }, { status: error.code === 'not-found' ? 404 : 400, headers: { 'Cache-Control': 'no-store' } }); }
    },
  }));
  registerDownload(BASE + '/asset', id => service.assetResponse(id));
  registerDownload(BASE + '/export', async (id, params) => {
    const idsParam = params?.get('ids');
    if (idsParam) {
      const ids = idsParam.split(',').map(s => s.trim()).filter(Boolean);
      const bytes = await service.exportBatchZip(ids);
      return new Response(bytes, { headers: { 'Content-Type': 'application/zip', 'Content-Disposition': `attachment; filename="creator-series-${ids.length}.zip"`, 'Cache-Control': 'no-store' } });
    }
    const bytes = await service.exportZip(id);
    return new Response(bytes, { headers: { 'Content-Type': 'application/zip', 'Content-Disposition': `attachment; filename="creator-${id}.zip"`, 'Cache-Control': 'no-store' } });
  });
  ctx.effect(() => ctx.connection.fetch.register({
    path: CHANNEL + '/' + ENDPOINT,
    methods: ['POST'], requestBody: 'buffered',
    async fetch(request) {
      if (request.headers.get('content-type')?.split(';', 1)[0].trim().toLowerCase() !== 'application/json') return new Response('JSON required', { status: 415 });
      let message;
      try {
        const cl = Number(request.headers.get('content-length'));
        if (Number.isFinite(cl) && cl > 18000000) return new Response('Studio request is too large', { status: 413 });
        const raw = await request.text();
        if (Buffer.byteLength(raw, 'utf8') > 18000000) return new Response('Studio request is too large', { status: 413 });
        message = JSON.parse(raw);
      } catch { return new Response('Invalid JSON', { status: 400 }); }
      if (!message || message.type !== 'client-request' || typeof message.rpcId !== 'string' || message.rpcId.length > 2000 || message.method !== ENDPOINT) return new Response('Invalid studio request envelope', { status: 400 });
      let result;
      try {
        request.signal.throwIfAborted();
        const incoming = message.payload;
        // This user intent marker is admitted only on the authenticated UI path.
        // Tools cannot pass it into the service's authority argument.
        const { userAction, ...payload } = incoming && typeof incoming === 'object' && !Array.isArray(incoming) ? incoming : {};
        let value;
        if (payload.action === 'cover.ideas' || payload.action === 'series.plan') {
          if (userAction !== true) throw new Error('请在编辑器手动发起策划');
          const signal = AbortSignal.any([request.signal, service.connectionAbort.signal]);
          const settings = service.settings();
          const planner = payload.action === 'series.plan' ? planSeries : planCovers;
          value = await planner(payload, options => service.ai._runPlainText({ ...options, settings }), signal);
        } else if (payload.action === 'books.assist' || payload.action === 'books.interview' || payload.action === 'books.plan') {
          if (userAction !== true) throw new Error('请在写书界面手动发起 AI 请求');
          const signal = AbortSignal.any([request.signal, service.connectionAbort.signal]);
          const settings = service.settings();
          const assist = payload.action === 'books.interview' ? interviewBook : payload.action === 'books.plan' ? planBook : assistBook;
          value = await assist(payload, options => service.ai._runPlainText({ ...options, settings }), signal);
        } else if (typeof payload.action === 'string' && payload.action.startsWith('books.')) {
          value = await books.run(payload);
        } else {
          value = await service.operate(payload, { caller: 'ui', userAction: userAction === true, signal: request.signal });
        }
        result = { ok: true, value };
      } catch (error) {
        result = { ok: false, error: { code: error.code ?? 'storage-error', message: error.message ?? String(error), details: {} } };
      }
      return Response.json({ type: 'server-response', rpcId: message.rpcId, result }, { headers: { 'Cache-Control': 'no-store' } });
    },
  }));
  const legacyAllowedActions = new Set(legacyToolParameters.properties.action.enum);
  const aiAllowedActions = new Set(toolParameters.properties.action.enum);
  const guardToolAction = (allowed, args) => {
    if (!args || typeof args !== 'object' || !allowed.has(args.action)) {
      throw Object.assign(new Error(`Action "${String(args?.action || '')}" is not permitted for AI tools.`), { code: 'forbidden' });
    }
    return args;
  };
  ctx.effect(() => ctx.tools.register({
    name: 'creator_studio_ddb4f4db',
    description: 'Collect and edit local Xiaohongshu and WeChat Official Account ideas, titles, copy and workflow status. List returns summaries; read retrieves one full note. Writes save locally; published is a manual status only.',
    parameters: legacyToolParameters,
    output: { schema: { type: 'object', additionalProperties: true }, render: (_args, value) => [{ type: 'text', text: JSON.stringify(value) }] },
    execute: async args => service.operate(guardToolAction(legacyAllowedActions, args), { caller: 'tool', userAction: false }),
  }));
  ctx.effect(() => ctx.tools.register({
    name: 'creator_studio_ai_ddb4f4db',
    description: 'Manage local Xiaohongshu and WeChat Official Account notes, accounts, versions and AI candidates. state/list summarize; read/run.read retrieve details. writing.guide explains methods/checks; connections.catalog lists registered models; connections.check checks saved settings without generation. Text uses restricted DSH Agents; adoption checks revisions. Images prepares UI confirmation; tools cannot confirm paid requests, manage keys/secrets/providers, or push WeChat drafts. published is manual; no external publishing.',
    parameters: toolParameters,
    output: { schema: { type: 'object', additionalProperties: true }, render: (_args, value) => [{ type: 'text', text: JSON.stringify(value) }] },
    execute: async args => service.operate(guardToolAction(aiAllowedActions, args), { caller: 'tool', userAction: false }),
  }));
}
