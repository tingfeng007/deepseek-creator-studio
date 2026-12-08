import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { unzipSync } from 'fflate';

import {
  parseEnvLines,
  normalizeProviderList,
  createAgentProvidersService,
} from '../src/agent-providers.js';
import { apply } from '../src/index.js';
import { domainSpec, StudioService } from '../src/store.js';
import { validateReferenceUrl, fetchArticleReference } from '../src/article-extract.js';
import { canonicalWeChatBase, createWeChatService } from '../src/wechat-api.js';
import { sanitizeSceneSvg, HYBRID_TEMPLATE } from '../src/visual.js';
import {
  renderWeChatArticleHtml,
  wrapWeChatMobilePreview,
  validateWeChatHtmlFragment,
} from '../src/wechat-format.js';
import { createMediaService } from '../src/media.js';
import { createAIService } from '../src/ai.js';
import { requestedBodyLength, countConcreteToolMentions } from '../src/writing-system.js';
import { createStudioModel, parseMarkdownImport, parseStudioCommand, modelLatencyKey, formatLatencyMs, isFavoriteModel, summarizeProviderLatency, findFastestOnlineModel, formatProviderModelDisplay, enhanceCreativeBrief } from '../src/model.js';
import { novelCountMatches, novelReplaceText } from '../src/novel-client.js';
import { dictionaries } from '../src/locales.js';

const ROOT = fileURLToPath(new URL('../', import.meta.url));

function makeMemoryDomain() {
  const tables = new Map(Object.keys(domainSpec.tables).map(n => [n, new Map()]));
  return {
    table(name) {
      const m = tables.get(name);
      return {
        entries: () => m.entries(),
        get: id => m.get(id),
        async put(id, val) { m.set(id, structuredClone(val)); },
        async delete(id) { return m.delete(id); },
      };
    },
    async close() {},
  };
}

test('agent-providers: blocks dangerous env vars, CLI image calls, and keeps empty provider lists', async () => {
  const env = parseEnvLines('SAFE_KEY=ok\nNODE_OPTIONS=--inspect\nLD_PRELOAD=/tmp/evil.so\nPATH=/bad\nELECTRON_RUN_AS_NODE=1');
  assert.deepEqual(env, { SAFE_KEY: 'ok' });

  assert.deepEqual(normalizeProviderList([]), []);

  const mgr = createAgentProvidersService({});
  await assert.rejects(
    () => mgr.generateText({
      provider: { id: 'c1', kind: 'claude', name: 'Claude', enabled: true, executable: 'claude' },
      model: 'claude-sonnet-4-5',
      sysText: 'hi',
      userText: 'hello',
      images: [{ data: 'AA==', mimeType: 'image/png' }],
    }),
    err => err.code === 'vision-cli-unsupported',
  );

  await assert.rejects(
    () => mgr.generateText({
      provider: { id: 'c2', kind: 'codex', name: 'Codex', enabled: true, executable: 'codex' },
      model: '--dangerously-bypass-approvals-and-sandbox',
      sysText: 'hi',
      userText: 'hello',
    }),
    err => err.code === 'invalid-provider-model',
  );

  const redacted = await mgr.publicProviders({ providers: [{ id: 'p1', kind: 'custom-api', name: 'P', enabled: true, envText: 'SECRET=1', models: ['m1'] }] }, { redactEnv: true });
  assert.equal(redacted[0].envText, '');
});

test('agent-providers: distinguishes Antigravity timeout vs user abort and preserves ready on probe timeout', async () => {
  const { mkdtemp, mkdir: mkDir, writeFile: wrFile, rm } = await import('node:fs/promises');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const { EventEmitter } = await import('node:events');

  const isoDir = await mkdtemp(join(tmpdir(), 'cs-agy-iso-'));
  try {
    const tokenDir = join(isoDir, 'antigravity-acp');
    await mkDir(tokenDir, { recursive: true });
    await wrFile(join(tokenDir, 'antigravity-oauth-token'), 'opaque-token-payload', 'utf8');

    const agyProv = {
      id: 'agy-iso-1',
      kind: 'antigravity',
      name: 'Antigravity Test',
      enabled: true,
      executable: 'agy',
      isolatedHomeDir: isoDir,
      models: ['gemini-4-neon-high'],
    };

    const mgr = createAgentProvidersService({
      credentials: {
        readRecord: async () => ({ kind: 'api-key', key: 'sk-test-custom' }),
        describeRecord: async () => ({ configured: true, kind: 'api-key' }),
        modifyRecord: async () => null,
        deleteRecord: async () => true,
      },
    }, {
      fetchImpl: async () => ({
        ok: true,
        status: 200,
        text: async () => JSON.stringify({ choices: [{ message: { content: 'ok-custom' } }] }),
      }),
      spawnImpl: (_exe, args) => {
        const child = new EventEmitter();
        child.pid = 99999;
        child.stdout = new EventEmitter();
        child.stderr = new EventEmitter();
        child.stdin = {
          write(chunk) {
            if (args.includes('--version')) return;
            try {
              const rpc = JSON.parse(String(chunk).trim());
              if (rpc.method === 'initialize') {
                queueMicrotask(() => child.stdout.emit('data', Buffer.from(JSON.stringify({ jsonrpc: '2.0', id: rpc.id, result: {} }) + '\n')));
              } else if (rpc.method === 'session/new') {
                // Simulate ACP auth rejection when probe returns -32000
                if (isoDir.endsWith('-authfail')) {
                  queueMicrotask(() => child.stdout.emit('data', Buffer.from(JSON.stringify({ jsonrpc: '2.0', id: rpc.id, error: { code: -32000, message: 'Sign in required' } }) + '\n')));
                }
              }
            } catch {}
          },
          end() {},
        };
        child.kill = () => {};
        if (args.includes('--version')) {
          queueMicrotask(() => {
            child.stdout.emit('data', Buffer.from('1.5.21\n'));
            child.emit('close', 0);
          });
        }
        return child;
      },
    });

    // 1. Pre-aborted timeout signal -> code: 'model-timeout' with Chinese message (not raw 'Antigravity request aborted.')
    const timeoutCtrl = new AbortController();
    timeoutCtrl.abort(Object.assign(new Error('The operation was aborted due to timeout'), { name: 'TimeoutError' }));
    await assert.rejects(
      () => mgr.generateText({
        provider: agyProv,
        model: 'gemini-4-neon-high',
        sysText: 'sys',
        userText: 'hello',
        timeoutMs: 360000,
        signal: timeoutCtrl.signal,
      }),
      err => err.code === 'model-timeout' && /超时/.test(err.message) && !/Antigravity request aborted/i.test(err.message),
    );

    // 2. Pre-aborted user cancel signal -> code: 'aborted' with Chinese message
    const cancelCtrl = new AbortController();
    cancelCtrl.abort(new Error('User cancelled'));
    await assert.rejects(
      () => mgr.generateText({
        provider: agyProv,
        model: 'gemini-4-neon-high',
        sysText: 'sys',
        userText: 'hello',
        signal: cancelCtrl.signal,
      }),
      err => err.code === 'aborted' && /取消/.test(err.message),
    );

    // 3. custom-api provider honors custom timeoutMs cleanly
    const customOut = await mgr.generateText({
      provider: { id: 'c-api', kind: 'custom-api', name: 'Custom', enabled: true, apiBaseUrl: 'https://api.example.com/v1', models: ['m1'] },
      model: 'm1',
      sysText: 'sys',
      userText: 'hello',
      timeoutMs: 120000,
    });
    assert.equal(customOut, 'ok-custom');

    // 4. checkProvider preserves status: 'ready' when token exists and ACP probe aborts
    const probeAbort = new AbortController();
    probeAbort.abort(new Error('Probe timed out'));
    const statusRes = await mgr.checkProvider(agyProv, { signal: probeAbort.signal });
    assert.equal(statusRes.status, 'ready');
    assert.equal(statusRes.authenticated, true);
    assert.match(statusRes.summary, /已保存凭据/);

    // 5. pingModel returns online with latencyMs on success, and offline on error
    const pingOk = await mgr.pingModel({
      provider: { id: 'c-api', kind: 'custom-api', name: 'Custom', enabled: true, apiBaseUrl: 'https://api.example.com/v1', models: ['m1'] },
      model: 'm1',
    });
    assert.equal(pingOk.status, 'online');
    assert.ok(Number.isFinite(pingOk.latencyMs) && pingOk.latencyMs >= 1);

    const mgrFail = createAgentProvidersService({}, {
      fetchImpl: async () => { throw new Error('Connection refused'); },
    });
    const pingFail = await mgrFail.pingModel({
      provider: { id: 'c-fail', kind: 'custom-api', name: 'Fail', enabled: true, apiBaseUrl: 'https://api.example.com/v1', models: ['m1'] },
      model: 'm1',
    });
    assert.equal(pingFail.status, 'offline');
    assert.ok(pingFail.error);

    assert.equal(modelLatencyKey('sub:c-api', 'm1'), 'sub:c-api::m1');
    assert.equal(formatLatencyMs(420), '420ms');
    assert.equal(formatLatencyMs(1850), '1.9s');

    const staleModel = createStudioModel(async () => {
      throw new Error('Invalid discriminator value for action: model.ping');
    });
    const reloadPing = await staleModel.pingModel('p1', 'm1');
    assert.equal(reloadPing.status, 'reload');
    assert.equal(reloadPing.needsReload, true);

    const groupReload = await staleModel.pingProviderModels('p1', ['m1', 'm2', 'm3']);
    assert.equal(groupReload.reload, true);
    assert.ok(groupReload.tested >= 1 && groupReload.tested <= 3);

    // 6. Favorite models, latency summary, friendly provider display, and novel find/replace
    const m = createStudioModel(async ({ provider, model }) => ({
      ping: { status: model === 'bad-m' ? 'offline' : 'online', latencyMs: 120, checkedAt: new Date().toISOString(), provider, model },
    }));
    m.toggleFavoriteModel('sub:p1', 'm1', 'Model One');
    assert.equal(isFavoriteModel(m.getSnapshot().favoriteModels, 'sub:p1', 'm1'), true);
    const batchRes = await m.pingProviderModels('sub:p1', ['m1', 'bad-m']);
    assert.equal(batchRes.tested, 2);
    assert.equal(batchRes.online, 1);
    assert.equal(batchRes.offline, 1);
    const sum = summarizeProviderLatency(m.getSnapshot().modelLatencies, 'sub:p1', ['m1', 'bad-m']);
    assert.equal(sum.tested, 2);
    assert.equal(sum.online, 1);
    assert.equal(sum.fastestMs, 120);
    const fastest = findFastestOnlineModel(m.getSnapshot().modelLatencies, [{ id: 'sub:p1', models: [{ id: 'm1', name: 'Model One' }, { id: 'bad-m', name: 'Bad' }] }]);
    assert.equal(fastest?.model, 'm1');
    m.toggleFavoriteModel('sub:p1', 'm1', 'Model One');
    assert.equal(isFavoriteModel(m.getSnapshot().favoriteModels, 'sub:p1', 'm1'), false);

    assert.equal(
      formatProviderModelDisplay('sub:antigravity-mte5 / gemini-4-neon-high', '', {
        providers: [{ id: 'antigravity-mte5', name: 'tingfeng' }],
      }),
      'tingfeng / gemini-4-neon-high',
    );
    assert.equal(novelCountMatches('a(b).*c a(b).*c', 'a(b).*c'), 2);
    assert.deepEqual(novelReplaceText('a(b).*c a(b).*c', 'a(b).*c', 'X', 'one'), { text: 'X a(b).*c', count: 1 });
    assert.deepEqual(novelReplaceText('a(b).*c a(b).*c', 'a(b).*c', 'X', 'all'), { text: 'X X', count: 2 });

    // 7. Review role uses settings.review even when Novel modelOverride is present
    const seenProviders = [];
    const aiSvc = createAIService({}, {
      agentProviders: {
        generateText: async ({ provider, model }) => {
          seenProviders.push(`${provider.id}/${model}`);
          return 'ok';
        },
      },
    });
    const baseProviders = [
      { id: 'antigravity-mte5', kind: 'antigravity', name: 'tingfeng', enabled: true, models: ['gemini-4-neon-high'] },
      { id: 'codex-default', kind: 'codex', name: 'Codex', enabled: true, models: ['gpt-6.2-sol'] },
    ];
    await aiSvc._runPlainText({
      tag: 'novel-review',
      role: 'review',
      sysText: 'sys',
      userText: 'body',
      settings: {
        text: { provider: 'sub:antigravity-mte5', model: 'gemini-4-neon-high' },
        review: { provider: 'sub:codex-default', model: 'gpt-6.2-sol' },
        providers: baseProviders,
      },
      modelOverride: { provider: 'sub:antigravity-mte5', model: 'gemini-4-neon-high' },
    });
    assert.equal(seenProviders[0], 'codex-default/gpt-6.2-sol');

    // Without settings.review, review role falls back to modelOverride
    await aiSvc._runPlainText({
      tag: 'novel-review',
      role: 'review',
      sysText: 'sys',
      userText: 'body',
      settings: {
        text: { provider: 'sub:codex-default', model: 'gpt-6.2-sol' },
        review: { provider: '', model: '' },
        providers: baseProviders,
      },
      modelOverride: { provider: 'sub:antigravity-mte5', model: 'gemini-4-neon-high' },
    });
    assert.equal(seenProviders[1], 'antigravity-mte5/gemini-4-neon-high');
  } finally {
    await rm(isoDir, { recursive: true, force: true });
  }
});

test('index: tool execution refuses UI-only and out-of-allowlist actions', async () => {
  const domain = makeMemoryDomain();
  const secrets = new Map();
  const cleanups = [];
  const tools = new Map();
  await apply({
    fiber: { uid: 1 },
    effect(fn) { cleanups.push(fn()); },
    credentials: {
      readRecord: async key => secrets.get(key) ?? null,
      describeRecord: async key => (secrets.has(key) ? { configured: true, kind: secrets.get(key).kind } : { configured: false }),
      modifyRecord: async (key, fn) => { const next = await fn(secrets.get(key) ?? null); if (next == null) secrets.delete(key); else secrets.set(key, next); return next; },
      deleteRecord: async key => secrets.delete(key),
    },
    storageDomain: { async open() { return domain; } },
    connection: { fetch: { register() { return async () => {}; } } },
    tools: { register(def) { tools.set(def.name, def); return () => {}; } },
  });

  const legacyTool = tools.get('creator_studio_ddb4f4db');
  const aiTool = tools.get('creator_studio_ai_ddb4f4db');
  await assert.rejects(() => aiTool.execute({ action: 'wechat.pushDraft', noteId: '11111111-1111-4111-8111-111111111111' }), err => err.code === 'forbidden');
  await assert.rejects(() => aiTool.execute({ action: 'images.confirm', id: '11111111-1111-4111-8111-111111111111' }), err => err.code === 'forbidden');
  await assert.rejects(() => aiTool.execute({ action: 'providers.save' }), err => err.code === 'forbidden');
  await assert.rejects(() => aiTool.execute({ action: 'model.ping' }), err => err.code === 'forbidden');
  await assert.rejects(() => aiTool.execute({ action: 'confirm', id: '11111111-1111-4111-8111-111111111111' }), err => err.code === 'forbidden');
  await assert.rejects(() => aiTool.execute({ action: 'settings.save', text: { provider: 'sub:codex-default', model: 'gpt-6.2-sol' } }), err => err.code === 'user-action-required');
  await assert.rejects(() => legacyTool.execute({ action: 'settings.save' }), err => err.code === 'forbidden');

  for (const c of cleanups.reverse()) await c();
});

test('article-extract: blocks IPv6/ULA SSRF, redirect SSRF, and allows fc2.com/fdic.gov + .text() responses', async () => {
  for (const bad of ['http://[::1]/a', 'http://[::ffff:127.0.0.1]/a', 'http://[fe80::1]/a', 'http://[fc00::1]/a']) {
    assert.throws(() => validateReferenceUrl(bad), err => ['private-reference-url', 'reference-ssrf-blocked'].includes(err.code));
  }
  assert.doesNotThrow(() => validateReferenceUrl('https://fc2.com/blog/entry-1'));
  assert.doesNotThrow(() => validateReferenceUrl('https://fdic.gov/news'));

  await assert.rejects(
    () => fetchArticleReference('https://example.com/post', {
      checkDns: async () => [],
      fetchImpl: async () => new Response(null, { status: 302, headers: { location: 'http://127.0.0.1/internal' } }),
    }),
    err => ['private-reference-url', 'reference-ssrf-blocked'].includes(err.code),
  );

  const textRes = await fetchArticleReference('https://example.com/plain', {
    checkDns: async () => [],
    fetchImpl: async () => ({
      ok: true,
      status: 200,
      headers: { get: k => (k.toLowerCase() === 'content-type' ? 'text/plain; charset=utf-8' : null) },
      text: async () => '标题：实操方法\n\n这是一段用于验证纯文本接口返回路径的完整测试文章正文内容，包含足够多的有效汉字以便通过最短长度校验。',
    }),
  });
  assert.ok(textRes.charCount >= 40);

  // 1) > 3 MiB WeChat Official Account HTML (~4.2 MiB with inline CSS/JS bloat) succeeds cleanly
  const stylePadding = `<style>/* ${'a'.repeat(4_200_000)} */</style>`;
  const largeWeChatHtml = `<!doctype html><html><head><meta charset="utf-8"><meta property="og:site_name" content="微信公众号">${stylePadding}</head><body><h1 id="activity-name">为什么超大公众号长文也要丝滑解析</h1><a id="js_name">效率前沿</a><div id="js_content"><p>很多公众号文章内联了海量样式与脚本，导致原始 HTML 体积突破 3 MiB。</p><p>现在抓取器提升到 12 MiB 并在超限时按前缀安全截断，依然能够完整提取真正有价值的正文结构与金句。</p></div></body></html>`;
  const largeRes = await fetchArticleReference('https://mp.weixin.qq.com/s/large-demo', {
    fetchImpl: async () => new Response(largeWeChatHtml, {
      status: 200,
      headers: {
        'content-type': 'text/html; charset=utf-8',
        'content-length': String(Buffer.byteLength(largeWeChatHtml, 'utf8')),
      },
    }),
  });
  assert.equal(largeRes.title, '为什么超大公众号长文也要丝滑解析');
  assert.equal(largeRes.author, '效率前沿');
  assert.match(largeRes.content, /真正有价值的正文结构与金句/);

  // 2) > 12 MiB streaming HTML cancels stream at cap and still extracts early article prose without leaking unclosed <svg>
  const headAndProse = Buffer.from(
    `<!doctype html><html><head><title>超限截断测试</title></head><body><h1 id="activity-name">流式截断保底提取测试</h1><a id="js_name">深度工作室</a><div id="js_content"><p>这是位于页面前部的核心文章段落，哪怕后面跟着十几兆内嵌矢量资源也应该完整保留。</p><p>第二段实操建议：先抽出重点结论，再交给模型重构分镜。</p><svg viewBox="0 0 100 100"><path d="M0 0`,
    'utf8',
  );
  const fillerChunk = Buffer.alloc(1024 * 1024, 0x41); // 'A' * 1 MiB
  let streamCancelled = false;
  let chunksSent = 0;
  const bigStream = new ReadableStream({
    pull(controller) {
      if (chunksSent === 0) {
        chunksSent++;
        controller.enqueue(headAndProse);
        return;
      }
      if (chunksSent <= 14) {
        chunksSent++;
        controller.enqueue(fillerChunk);
        return;
      }
      controller.close();
    },
    cancel() {
      streamCancelled = true;
    },
  });
  const truncRes = await fetchArticleReference('https://mp.weixin.qq.com/s/stream-trunc-demo', {
    fetchImpl: async () => new Response(bigStream, {
      status: 200,
      headers: {
        'content-type': 'text/html; charset=utf-8',
        'content-length': '15000000',
      },
    }),
  });
  assert.equal(streamCancelled, true, 'Stream must be cancelled cleanly once HTML limit is reached');
  assert.equal(truncRes.title, '流式截断保底提取测试');
  assert.match(truncRes.content, /位于页面前部的核心文章段落/);
  assert.equal(/<svg|viewBox=|M0 0|AAAAAAAA/.test(truncRes.content), false, 'Truncated unclosed SVG noise must not leak into prose');

  // 3) > 12 MiB script-only page with no extractable prose fails with reference-too-large
  let scriptChunks = 0;
  const scriptChunk = Buffer.from(`<script>var x="${'z'.repeat(1024 * 1024)}";</script>`, 'utf8');
  const scriptOnlyStream = new ReadableStream({
    pull(controller) {
      if (scriptChunks < 13) {
        scriptChunks++;
        controller.enqueue(scriptChunk);
        return;
      }
      controller.close();
    },
  });
  await assert.rejects(
    () => fetchArticleReference('https://example.com/giant-script-only', {
      fetchImpl: async () => new Response(scriptOnlyStream, {
        status: 200,
        headers: { 'content-type': 'text/html; charset=utf-8' },
      }),
    }),
    err => err.code === 'reference-too-large',
  );
});

test('wechat-api: blocks insecure remote HTTP gateway and requires per-account secret when wechatAppId is set', async () => {
  assert.throws(
    () => canonicalWeChatBase('http://api.weixin.qq.com'),
    err => err.code === 'invalid-wechat-endpoint',
  );

  const api = createWeChatService({
    credentials: {
      async readRecord() { return null; },
      async describeRecord() { return { configured: false }; },
    },
  }, {
    getAsset: async () => null,
  });

  await assert.rejects(
    () => api.pushDraft({
      note: { id: 'n1', title: 'Test Title', body: 'Hello world body content' },
      account: { id: 'a1', name: 'Acct A', wechatAppId: 'wx_acct_a' },
      settings: { wechat: { appId: 'wx_global' } },
    }),
    err => err.code === 'wechat-account-secret-missing',
  );
});

test('visual & wechat-format: sanitizes obfuscated SVG/HTML vectors and protects inline code', () => {
  const nastySvg = '<svg viewBox="0 0 100 100"><svg><script>alert(1)</script><foreignObject><div>bad</div></foreignObject></svg><rect onload="x=1" onclick/ ="y=2" fill="url(https://evil.test/x)"/><animate attributeName="href" to="javascript:alert(1)"/><circle cx="50" cy="50" r="10"/></svg>';
  const cleanSvg = sanitizeSceneSvg(nastySvg, { width: 100, height: 100 });
  assert.ok(cleanSvg);
  assert.equal(/<script|foreignObject|<animate|onload|onclick|javascript:|evil\.test/i.test(cleanSvg), false);
  assert.ok(cleanSvg.includes('<circle'));

  const inlined = renderWeChatArticleHtml({
    title: "O'Reilly Test",
    platform: 'wechat',
    body: "使用 `**not-bold**` 和 **真加粗**，以及 don't",
  });
  assert.ok(inlined.includes('&#39;'));
  assert.ok(inlined.includes('<code') && inlined.includes('**not-bold**') && !inlined.includes('<strong>not-bold</strong>'));
  assert.ok(inlined.includes('真加粗'));

  const preview = wrapWeChatMobilePreview('<p>Hello</p>');
  assert.ok(preview.includes('http-equiv="Content-Security-Policy"'));

  for (const xss of [
    '<noscript><img src=x onerror=alert(1)></noscript>',
    '<template><script>alert(1)</script></template>',
    '<a href="&#106;&#97;&#118;&#97;&#115;&#99;&#114;&#105;&#112;&#116;:alert(1)">x</a>',
    '<a href="vbscript:msgbox(1)">x</a>',
    '<p style="width:expression(alert(1))">x</p>',
    '<p style="background:url(javascript:alert(1))">x</p>',
  ]) {
    assert.equal(validateWeChatHtmlFragment(xss).passed, false, `Expected unsafe: ${xss}`);
  }
});

test('media: blocks JPEG/WebP pixel bombs and exports hybrid ZIPs', async () => {
  // Fake SOF0 JPEG header claiming 15000 x 15000 pixels
  const fakeJpeg = Buffer.from([0xff, 0xd8, 0xff, 0xc0, 0x00, 0x0b, 0x08, 0x3a, 0x98, 0x3a, 0x98, 0x01, 0x01, 0x11, 0x00]);
  const noteId = '11111111-1111-4111-8111-111111111111';
  const assetId = '22222222-2222-4222-8222-222222222222';
  const note = {
    id: noteId,
    platform: 'xiaohongshu',
    title: 'Hybrid Note',
    design: { template: HYBRID_TEMPLATE, style: 'apple-bento', palette: ['#FBFBFD', '#1D1D1F', '#0071E3'] },
    pages: [{ id: 'p1', heading: 'Title', copy: 'Copy', imagePrompt: 'Art' }],
  };
  const assets = new Map([[assetId, {
    id: assetId,
    noteId,
    pageId: 'p1',
    kind: 'raw',
    mime: 'image/jpeg',
    width: 15000,
    height: 15000,
    createdAt: new Date().toISOString(),
    data: fakeJpeg.toString('base64'),
  }]]);
  const media = createMediaService(
    { credentials: { async describeRecord() { return { configured: false }; } } },
    { getAsset: async id => assets.get(id), saveAsset: async v => { assets.set(v.id, v); return v; } },
  );
  await assert.rejects(() => media.composePage({ note, page: note.pages[0], rawAssetId: assetId }), err => err.code === 'image-too-large');

  const composed = await media.composePage({ note, page: note.pages[0] });
  note.pages[0].assetId = composed.id;
  const exported = await media.exportZip({ note });
  assert.ok(exported.length > 0);
  const unzipped = unzipSync(exported);
  assert.ok(unzipped['manifest.json']);
});

test('writing-system & model: fixes lookbehinds, tool counts, markdown roundtrip and commands', async () => {
  assert.deepEqual(requestedBodyLength({ input: { instruction: '主题1500-2000字深度拆解' } }), { mode: 'range', min: 1500, target: 1750, max: 2240 });
  assert.equal(countConcreteToolMentions('Today Step Part Good Data With Only One Word'), 0);
  assert.equal(countConcreteToolMentions('日常配合 DeepSeek、Tana 和 Cursor 整理'), 3);

  const md = '---\ntitle: 测试文档\nplatform: xiaohongshu\n---\n\n正文内容。\n\n---\n## 图文分镜\n### 第 1 页 · 封面 [cover]\n主标\n### 第 2 页 · 环形占比 [donut]\n研发：70%\n运营：30%\n';
  const parsed = parseMarkdownImport(md);
  assert.equal(parsed.pages[1].template, 'donut');
  assert.equal(parsed.pages[1].layout, 'donut');

  let deletedOrphan = false;
  let guideCalls = 0;
  const domain = makeMemoryDomain();
  const service = new StudioService(domain);
  const model = createStudioModel(async req => {
    if (req.action === 'writing.guide') {
      guideCalls++;
      if (guideCalls === 1) throw Object.assign(new Error('transient fail'), { code: 'unavailable' });
      return { guide: { version: '1', limits: { maxModelCalls: 7 }, recipes: [], rules: [] } };
    }
    if (req.action === 'delete') deletedOrphan = req.id;
    if (req.action === 'update' && req.patch?.pages?.some(p => p.heading === 'FAIL_IMPORT')) {
      throw Object.assign(new Error('Forced update fail'), { code: 'invalid-input' });
    }
    return service.operate(req);
  });

  const settle = async fn => {
    for (let i = 0; i < 30; i++) {
      if (fn()) return;
      await new Promise(r => setTimeout(r, 5));
    }
  };
  const unsub1 = model.mount();
  await settle(() => !!model.getSnapshot().guideError);
  assert.ok(model.getSnapshot().guideError);
  unsub1();
  const unsub2 = model.mount();
  await settle(() => !!model.getSnapshot().writingGuide);
  assert.ok(model.getSnapshot().writingGuide);
  unsub2();

  const importedFail = await model.importNoteDraft({ title: 'Fail', pages: [{ id: 'p1', heading: 'FAIL_IMPORT', copy: 'c', layout: 'table' }] });
  assert.equal(importedFail, null);
  assert.ok(deletedOrphan);

  const { note } = await service.operate({ action: 'create', title: 'V1' });
  await service.operate({ action: 'update', id: note.id, revision: note.revision, patch: { title: 'V2' } });
  const listed = await service.operate({ action: 'versions.list', noteId: note.id });
  const restored = await model.restoreVersion(listed.versions[0].id, note.id);
  assert.equal(restored.note.title, 'V1');
  model.dispose();
  await service.close();

  assert.deepEqual(parseStudioCommand('/style 苹果极简白'), [{ type: 'set-style', styleId: 'apple-bento' }]);
  assert.deepEqual(parseStudioCommand('/style 深空黑'), [{ type: 'set-style', styleId: 'apple-keynote' }]);
  assert.deepEqual(parseStudioCommand('/layout 2 环形图'), [{ type: 'set-layout', pageIndex: 1, layout: 'donut' }]);
  assert.deepEqual(parseStudioCommand('/platform 公众号'), [{ type: 'set-platform', platform: 'wechat' }]);
  assert.deepEqual(parseStudioCommand('/platform 小红书'), [{ type: 'set-platform', platform: 'xiaohongshu' }]);
  assert.deepEqual(parseStudioCommand('/repurpose 口播'), [{ type: 'repurpose', platform: 'video' }]);
});

test('static invariants: locales parity, zero CSS token/class drift, and zero leaked personal paths', async () => {
  const clientSrc = await readFile(resolve(ROOT, 'src/client.js'), 'utf8');
  const cssSrc = await readFile(resolve(ROOT, 'src/style.css'), 'utf8');

  // Locale keys and client references
  assert.deepEqual(Object.keys(dictionaries.zh).sort(), Object.keys(dictionaries.en).sort());
  for (const m of clientSrc.matchAll(/\bt\('([A-Za-z0-9_.-]+)'\s*[,)]/g)) {
    assert.ok(Object.hasOwn(dictionaries.zh, m[1]), `Missing zh locale key: ${m[1]}`);
    assert.ok(Object.hasOwn(dictionaries.en, m[1]), `Missing en locale key: ${m[1]}`);
  }

  // Zero hardcoded colors & invalid DSW tokens in CSS
  assert.equal(/#[\da-f]{3,8}\b|rgba?\(|hsla?\(/i.test(cssSrc), false);
  assert.equal(/--dsw-alias-(?:state-danger|bg-danger|label-danger|label-tertiary)/.test(cssSrc), false);
  const VALID_DSW_ALIAS_TOKENS = new Set([
    '--dsw-alias-bg-base',
    '--dsw-alias-bg-layer-1',
    '--dsw-alias-bg-layer-2',
    '--dsw-alias-border-l2',
    '--dsw-alias-brand-primary',
    '--dsw-alias-label-primary',
    '--dsw-alias-label-secondary',
    '--dsw-alias-state-error-primary',
    '--dsw-alias-state-success-primary',
    '--dsw-alias-state-warn-primary',
  ]);
  for (const m of cssSrc.matchAll(/--dsw-alias-[a-z0-9-]+/g)) {
    assert.ok(VALID_DSW_ALIAS_TOKENS.has(m[0]), `Undefined host theme token ${m[0]}`);
  }

  const varsDef = new Set([...cssSrc.matchAll(/(--cs-ddb4-[a-z0-9-]+)\s*:/g)].map(m => m[1]));
  for (const m of cssSrc.matchAll(/var\((--cs-ddb4-[a-z0-9-]+)/g)) {
    assert.ok(varsDef.has(m[1]), `Undefined CSS variable ${m[1]}`);
  }
  const classDefs = new Set([...cssSrc.matchAll(/\.cs-ddb4-([a-z0-9-]+)/g)].map(m => m[1]));
  for (const m of clientSrc.matchAll(/\bc\('([a-z0-9-]+)'\)/g)) {
    assert.ok(classDefs.has(m[1]), `Undefined CSS class .cs-ddb4-${m[1]}`);
  }

  // No leaked personal file paths, local tool directories, or personal emails in shipped files
  const personalLeakRe = /(?:[A-Za-z]:[\\/]+Users[\\/]+(?!<|your|example|alice|bob)[A-Za-z0-9._-]+|\/Users\/(?!<|your|example|alice|bob)[A-Za-z0-9._-]+|[A-Za-z]:[\\/]+TTS[\\/]+|[A-Za-z0-9._%+-]+@(?:gmail|qq|163|126|foxmail)\.com)/i;
  for (const rel of ['src/client.js', 'scripts/dev-preview.mjs', 'docs/contracts/BLACK-GOLD-ACCEPTANCE.md']) {
    const content = await readFile(resolve(ROOT, rel), 'utf8');
    assert.equal(personalLeakRe.test(content), false, `Personal data remained in ${rel}`);
  }

  // Static a11y invariants: every icon-only button has aria-label, interactive radar SVG uses role="group"
  const clientLines = clientSrc.split('\n');
  for (let i = 0; i < clientLines.length; i++) {
    if (/icon-btn/.test(clientLines[i]) && /h\(['"]button['"]/.test(clientLines.slice(Math.max(0, i - 2), i + 1).join(' '))) {
      const ctx = clientLines.slice(Math.max(0, i - 2), Math.min(clientLines.length, i + 8)).join(' ');
      assert.match(ctx, /aria-label/, `Missing aria-label on icon-btn button near src/client.js:${i + 1}`);
    }
  }
  assert.doesNotMatch(clientSrc, /className:\s*c\('iradar-svg'\),\s*role:\s*'img'/);

  // Every bundled scene-*.jpg artwork is referenced in client UI
  const { readdir } = await import('node:fs/promises');
  const novelClientSrc = await readFile(resolve(ROOT, 'src/novel-client.js'), 'utf8');
  const combinedUiSrc = clientSrc + '\n' + novelClientSrc;
  const previews = await readdir(resolve(ROOT, 'src/style-previews'));
  for (const file of previews.filter(f => f.startsWith('scene-'))) {
    const base = file.replace(/\.\w+$/, '');
    assert.ok(combinedUiSrc.includes(base), `Unused scene artwork ${file}`);
  }

  // enhanceCreativeBrief falls back to account.field & pillars when audience is empty
  const enriched = enhanceCreativeBrief('如何用 AI 工具做周报整理', {
    platform: 'wechat',
    account: { field: '职场效率', pillars: ['AI工作流', '知识管理'] },
    lang: 'zh',
  });
  assert.equal(enriched.enhanced, true);
  assert.match(enriched.text, /职场效率.*AI工作流/);

  // Novel rail flexbox layout invariants: prevent vertical overlap and thumbnail stretching
  assert.ok(cssSrc.includes('.cs-ddb4-novel-rail>*{flex-shrink:0}'));
  assert.ok(cssSrc.includes('.cs-ddb4-novel-rail-row>span:not(.cs-ddb4-novel-book-thumb)'));
  assert.match(cssSrc, /\.cs-ddb4-novel-book-thumb\{[^}]*flex:\s*0 0 28px;/);
});

test('client UI: headless smoke-render covers Library, NoteEditor, modals and all Studio tabs without ReferenceError', async () => {
  const code = await readFile(resolve(ROOT, 'dist/client.js'), 'utf8');
  const injected = code.replace(
    'function SafeStudio()',
    `window.__COMPONENTS__ = {
      createStudioModel, Library, Accounts, AccountEdit, Tasks, InspirationHub, CreateWorkspace,
      SettingsModal, NoteEditor, WelcomeCanvas, ArticlePreviewModal, DualPaneStudio,
      WeChatDraftPushDialog, XhsDraftPushDialog, QualityReportModal, LightboxModal, AgentProvidersPane,
      PreviewRail, ProjectSummary, StudioCoPilotPane, WeChatIntelligenceHub,
      WeChatArticleBreakdown, VisualStyleLookbook, Candidate, BillingConfirmation,
      SvgCodeModal, RootModalPortal, ToastStack, Studio
    }; function SafeStudio()`,
  );
  assert.notEqual(injected, code, 'Expected SafeStudio entrypoint in dist/client.js');

  const hookStates = new Map();
  let currentComp = null;
  let hookIdx = 0;
  const nextSlot = init => {
    const key = `${currentComp}:${hookIdx++}`;
    if (!hookStates.has(key)) hookStates.set(key, typeof init === 'function' ? init() : init);
    return key;
  };
  const React = {
    Fragment: Symbol('Fragment'),
    Component: class Component {
      constructor(props) { this.props = props; this.state = {}; }
      setState(u) { Object.assign(this.state, typeof u === 'function' ? u(this.state) : u); }
    },
    createContext: v => ({ Provider: ({ children }) => children, _v: v }),
    useContext: c => c._v,
    useState: init => {
      const k = nextSlot(init);
      return [hookStates.get(k), v => hookStates.set(k, typeof v === 'function' ? v(hookStates.get(k)) : v)];
    },
    useRef: init => {
      const k = nextSlot({ current: init });
      return hookStates.get(k);
    },
    useMemo: fn => fn(),
    useCallback: fn => fn,
    useEffect: () => {},
    useLayoutEffect: () => {},
    useSyncExternalStore: (_sub, getSnap) => getSnap(),
    createElement: (type, props, ...children) => ({ type, props: { ...(props || {}), children } }),
  };

  let loadedFactory = null;
  const noop = () => {};
  const sandbox = {
    console, Math, Date, JSON, Object, Array, String, Number, Boolean, Symbol, Map, Set, WeakMap, WeakSet,
    Promise, Error, TypeError, RangeError, RegExp, URL, URLSearchParams, Uint8Array, Uint16Array, Uint32Array,
    Int16Array, Int32Array, Float32Array, ArrayBuffer, DataView, TextEncoder, TextDecoder, Blob,
    setTimeout: () => 1, clearTimeout: noop, setInterval: () => 1, clearInterval: noop,
    requestAnimationFrame: () => 1, cancelAnimationFrame: noop,
    encodeURIComponent, decodeURIComponent, encodeURI, decodeURI, parseInt, parseFloat, isNaN, isFinite,
    structuredClone, atob: s => Buffer.from(s, 'base64').toString('binary'), btoa: s => Buffer.from(s, 'binary').toString('base64'),
    localStorage: { getItem: () => null, setItem: noop, removeItem: noop },
    sessionStorage: { getItem: () => null, setItem: noop, removeItem: noop },
    navigator: { userAgent: 'node', clipboard: {} },
    location: { href: 'http://localhost/', pathname: '/', search: '', hash: '' },
    document: {
      head: { appendChild: noop },
      body: { appendChild: noop, removeChild: noop, classList: { add: noop, remove: noop } },
      createElement: () => ({ style: {}, setAttribute: noop, appendChild: noop, getContext: () => ({}), click: noop }),
      getElementById: () => null,
      querySelector: () => null,
      addEventListener: noop,
      removeEventListener: noop,
    },
    addEventListener: noop,
    removeEventListener: noop,
    matchMedia: () => ({ matches: false, addEventListener: noop, removeEventListener: noop }),
    fetch: async () => ({ ok: true, json: async () => ({ result: { ok: true, value: {} } }), text: async () => '' }),
  };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  sandbox.__ModuleLoader__ = { load(mod) { loadedFactory = mod.factory; } };

  vm.runInNewContext(injected, sandbox, { filename: 'dist/client.js' });
  const plugin = loadedFactory(id => {
    if (id === 'react') return React;
    throw new Error(`Unexpected require: ${id}`);
  });

  let PanelComp = null;
  plugin.apply({
    locale: { bind: () => k => k, register: () => noop, subscribe: () => noop, getSnapshot: () => 'zh', current: 'zh' },
    slots: { inject: (_s, fn) => fn(), register: (def, comp) => { if (def?.name === 'main') PanelComp = comp; return noop; } },
    layout: { panelInfo: { getSnapshot: () => ({ activePanelId: null }) }, selectPanel: noop },
    connection: { rpc: { call: async () => ({ ok: true, value: {} }) } },
    effect: noop,
  });
  assert.ok(PanelComp, 'Expected SafeStudio panel component to be registered');

  const C = sandbox.__COMPONENTS__;
  const t = k => k;
  const realModel = C.createStudioModel({ invoke: async () => ({}), schedule: () => 1, cancel: noop });
  const baseState = realModel.getSnapshot();
  const sampleNote = {
    id: 'n1', platform: 'xiaohongshu', title: 'Test Note', idea: 'Idea', body: '## Section 1\n\nBody paragraph one.',
    digest: 'Digest', author: 'Author', status: 'writing', revision: 1,
    createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
    topics: ['AI'], titles: ['Title 1'], pageCount: 2, accountId: 'a1',
    design: { template: 'black-gold-editorial-v1', style: 'obsidian-gold', palette: ['#101112', '#F4EEDF', '#FFA348'], aspectRatio: '3:4' },
    pages: [
      { id: 'p1', heading: 'Cover', copy: 'Intro copy', template: 'cover', narration: 'Hello', durationSec: 4 },
      { id: 'p2', heading: 'Point 1', copy: 'Detail 1', template: 'cards', narration: 'World', durationSec: 4 },
    ],
    metrics: { views: 120, likes: 15, saves: 8 },
    review: { summary: 'Looks good', issues: ['Check intro'] },
  };
  const sampleWeChatNote = {
    ...sampleNote, id: 'w1', platform: 'wechat',
    design: { ...sampleNote.design, aspectRatio: '2.35:1', wechatTheme: 'tingfeng-vermilion' },
  };
  const sampleAccount = { id: 'a1', name: 'Acct 1', field: 'Tech', audience: 'Devs', voice: 'Direct', visualStyle: 'Clean', pillars: ['AI'], revision: 1, platform: 'all', signature: 'Sig' };
  const sampleRun = {
    id: 'r1', noteId: 'n1', stage: 'full', status: 'completed', progress: 100, message: 'Done',
    createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
    result: { title: 'T', body: 'B', pages: sampleNote.pages, topics: ['AI'], titles: ['T1'] },
    writing: {
      version: '2', state: 'finished', steps: [{ key: 'plan', label: 'Plan', status: 'completed', attempt: 1 }],
      sessions: [], repairCount: 0, calls: 2,
      report: { version: '2', decision: 'pass', contentHash: 'abc', checkedAt: new Date().toISOString(), local: { passed: 5, total: 5, issues: [] }, editorial: { checks: [], summary: 'ok' }, limitations: [], repairCount: 0 },
    },
  };
  const sampleImgConfirmRun = {
    id: 'r2', noteId: 'n1', stage: 'images', status: 'awaiting-confirm', progress: 0, message: 'Wait',
    createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
    input: { snapshot: { note: sampleNote, image: { baseUrl: 'https://api.openai.com/v1', model: 'gpt-image-1', size: '1024x1536', quality: 'auto', hasKey: true }, requests: [{ pageId: 'p1', model: 'gpt-image-1', prompt: 'art', n: 1 }] } },
  };
  const state = {
    ...baseState,
    loaded: true,
    notes: [sampleNote, sampleWeChatNote],
    accounts: [sampleAccount],
    runs: [sampleRun, sampleImgConfirmRun],
    runDetails: { r1: sampleRun, r2: sampleImgConfirmRun },
    entries: {
      n1: { note: sampleNote, dirty: false, saving: false, canUndo: false, canRedo: false, error: null },
      w1: { note: sampleWeChatNote, dirty: false, saving: false, canUndo: false, canRedo: false, error: null },
    },
    versions: { n1: [{ id: 'ver1', noteId: 'n1', label: 'v1', createdAt: new Date().toISOString() }] },
  };
  const model = new Proxy(realModel, { get: (target, prop) => (typeof target[prop] === 'function' ? async () => ({}) : target[prop]) });

  function renderTree(node, path = 'root', depth = 0) {
    if (!node || typeof node !== 'object' || depth > 50) return;
    if (Array.isArray(node)) { node.forEach((n, i) => renderTree(n, `${path}[${i}]`, depth + 1)); return; }
    const { type, props } = node;
    if (type === C.RootModalPortal) {
      if (props?.open !== false && typeof props?.render === 'function') renderTree(props.render(), `${path}>Portal`, depth + 1);
      return;
    }
    if (typeof type === 'function') {
      const name = type.name || 'Anon';
      if (type.prototype && (type.prototype.isReactComponent || type.prototype instanceof React.Component)) {
        renderTree(new type(props).render(), `${path}>${name}`, depth + 1);
      } else {
        currentComp = `${path}>${name}`;
        hookIdx = 0;
        renderTree(type(props || {}), currentComp, depth + 1);
      }
    } else if (props?.children) {
      renderTree(props.children, `${path}>${String(type)}`, depth + 1);
    }
  }

  const composerProps = {
    platform: 'xiaohongshu', brief: 'Test brief', setBrief: noop, accountId: 'a1', setAccountId: noop,
    pageCount: 4, setPageCount: noop, targetLength: 'wc2500', setTargetLength: noop,
    wechatVoiceStyle: 'narrative', setWechatVoiceStyle: noop, contentHookStyle: 'auto', setContentHookStyle: noop,
    recipe: 'auto', setRecipe: noop, xhsCreativeMode: 'free', setXhsCreativeMode: noop,
    visualMode: 'studio', setVisualMode: noop, composerMode: 'ai', setComposerMode: noop,
    deconstructFormatId: '', setDeconstructFormatId: noop, onDeconstructArticle: noop, onCreateFromCopy: noop,
    materials: '', setMaterials: noop, useWinningMemory: true, setUseWinningMemory: noop,
    state, t, onStart: noop, onBlank: noop, onRollSpark: noop, onSettings: noop,
  };

  const cases = [
    ['SafeStudio', PanelComp, {}],
    ['Library', C.Library, { activePlatform: 'xiaohongshu', state, model, t, onOpen: noop, onCreate: noop, onBlank: noop, onNotify: noop }],
    ['Accounts', C.Accounts, { activePlatform: 'xiaohongshu', state, model, t, onRun: noop, candidate: null, onTopic: noop, onNewRun: noop, onUseAccount: noop, onOpenNote: noop }],
    ['AccountEdit(identity)', C.AccountEdit, { account: sampleAccount, linkedNotes: [sampleNote], subTab: 'identity', setSubTab: noop, state, model, t, onSaved: noop, onUseAccount: noop, onOpenNote: noop, onRefineAI: noop }],
    ['AccountEdit(voice)', C.AccountEdit, { account: sampleAccount, linkedNotes: [sampleNote], subTab: 'voice', setSubTab: noop, state, model, t, onSaved: noop, onUseAccount: noop, onOpenNote: noop, onRefineAI: noop }],
    ['AccountEdit(wechat)', C.AccountEdit, { account: sampleAccount, linkedNotes: [sampleWeChatNote], subTab: 'wechat', setSubTab: noop, state, model, t, onSaved: noop, onUseAccount: noop, onOpenNote: noop, onRefineAI: noop }],
    ['Tasks', C.Tasks, { state, model, t, onSelect: noop, selected: sampleRun, onTopic: noop, onNewRun: noop, onFixSuggestion: noop, onFillCopilot: noop, onOpenNote: noop, onNotify: noop, onSaveIdeas: noop }],
    ['Tasks(awaiting-confirm)', C.Tasks, { state, model, t, onSelect: noop, selected: sampleImgConfirmRun, onTopic: noop, onNewRun: noop, onFixSuggestion: noop, onFillCopilot: noop, onOpenNote: noop, onNotify: noop, onSaveIdeas: noop }],
    ['InspirationHub', C.InspirationHub, { activePlatform: 'xiaohongshu', onSwitchPlatform: noop, state, model, t, ideaBank: [], onAddIdeas: noop, onUpdateIdea: noop, onRemoveIdea: noop, onWriteIdea: noop, onFillIdea: noop, onTopic: noop, onNewRun: noop, onNotify: noop, start: noop }],
    ['InspirationHub(wechat)', C.InspirationHub, { activePlatform: 'wechat', onSwitchPlatform: noop, state, model, t, ideaBank: [], onAddIdeas: noop, onUpdateIdea: noop, onRemoveIdea: noop, onWriteIdea: noop, onFillIdea: noop, onTopic: noop, onNewRun: noop, onNotify: noop, start: noop }],
    ['InspirationHub(wechat-hotspots)', C.InspirationHub, { activePlatform: 'wechat', initialSubTab: 'hotspots', onSwitchPlatform: noop, state, model, t, ideaBank: [], onAddIdeas: noop, onUpdateIdea: noop, onRemoveIdea: noop, onWriteIdea: noop, onFillIdea: noop, onTopic: noop, onNewRun: noop, onNotify: noop, start: noop }],
    ['ToastStack(non-empty)', C.ToastStack, { toasts: [{ id: 't1', message: 'Switched to WeChat', tone: 'ok' }, { id: 't2', message: 'Error toast', tone: 'error' }], onDismiss: noop, t }],
    ['ToastStack(fallback-t)', C.ToastStack, { toasts: [{ id: 't1', message: 'Fallback toast', tone: 'warn' }], onDismiss: noop }],
    ['SettingsModal(text)', C.SettingsModal, { open: true, initialSection: 'text', onClose: noop, state, model, t, onNotify: noop }],
    ['SettingsModal(providers)', C.SettingsModal, { open: true, initialSection: 'providers', onClose: noop, state, model, t, onNotify: noop }],
    ['SettingsModal(wechat)', C.SettingsModal, { open: true, initialSection: 'wechat', onClose: noop, state, model, t, onNotify: noop }],
    ['SettingsModal(image)', C.SettingsModal, { open: true, initialSection: 'image', onClose: noop, state, model, t, onNotify: noop }],
    ['XhsDraftPushDialog', C.XhsDraftPushDialog, { open: true, onClose: noop, note: sampleNote, state, model, t, onNotify: noop, requestStudio: async () => ({ running: false }) }],
    ['NoteEditor(xhs-content)', C.NoteEditor, { entry: state.entries.n1, model, state, t, start: noop, onSettings: noop, step: 'content', setStep: noop, activeSlide: 0, setActiveSlide: noop, onNotify: noop }],
    ['NoteEditor(xhs-design)', C.NoteEditor, { entry: state.entries.n1, model, state, t, start: noop, onSettings: noop, step: 'design', setStep: noop, activeSlide: 0, setActiveSlide: noop, onNotify: noop }],
    ['NoteEditor(xhs-images)', C.NoteEditor, { entry: state.entries.n1, model, state, t, start: noop, onSettings: noop, step: 'images', setStep: noop, activeSlide: 0, setActiveSlide: noop, onNotify: noop }],
    ['NoteEditor(xhs-publish)', C.NoteEditor, { entry: state.entries.n1, model, state, t, start: noop, onSettings: noop, step: 'publish', setStep: noop, activeSlide: 0, setActiveSlide: noop, onNotify: noop }],
    ['NoteEditor(xhs-review)', C.NoteEditor, { entry: state.entries.n1, model, state, t, start: noop, onSettings: noop, step: 'review', setStep: noop, activeSlide: 0, setActiveSlide: noop, onNotify: noop }],
    ['NoteEditor(wc-content)', C.NoteEditor, { entry: state.entries.w1, model, state, t, start: noop, onSettings: noop, step: 'content', setStep: noop, activeSlide: 0, setActiveSlide: noop, onNotify: noop }],
    ['NoteEditor(wc-design)', C.NoteEditor, { entry: state.entries.w1, model, state, t, start: noop, onSettings: noop, step: 'design', setStep: noop, activeSlide: 0, setActiveSlide: noop, onNotify: noop }],
    ['NoteEditor(wc-images)', C.NoteEditor, { entry: state.entries.w1, model, state, t, start: noop, onSettings: noop, step: 'images', setStep: noop, activeSlide: 0, setActiveSlide: noop, onNotify: noop }],
    ['NoteEditor(wc-publish)', C.NoteEditor, { entry: state.entries.w1, model, state, t, start: noop, onSettings: noop, step: 'publish', setStep: noop, activeSlide: 0, setActiveSlide: noop, onNotify: noop }],
    ['NoteEditor(wc-review)', C.NoteEditor, { entry: state.entries.w1, model, state, t, start: noop, onSettings: noop, step: 'review', setStep: noop, activeSlide: 0, setActiveSlide: noop, onNotify: noop }],
    ['WelcomeCanvas(xhs)', C.WelcomeCanvas, { platform: 'xiaohongshu', onSwitchPlatform: noop, composer: composerProps, candidate: null, state, model, t, onBlank: noop, onOpen: noop, onSettings: noop, onLibrary: noop, onNotify: noop, onTopic: noop, onNewRun: noop }],
    ['WelcomeCanvas(wc)', C.WelcomeCanvas, { platform: 'wechat', onSwitchPlatform: noop, composer: { ...composerProps, platform: 'wechat' }, candidate: null, state, model, t, onBlank: noop, onOpen: noop, onSettings: noop, onLibrary: noop, onNotify: noop, onTopic: noop, onNewRun: noop }],
    ['PreviewRail', C.PreviewRail, { note: sampleNote, run: sampleRun, state, model, t, start: noop, onTopic: noop, onNewRun: noop, onSettings: noop, onNotify: noop }],
    ['ProjectSummary', C.ProjectSummary, { entry: state.entries.n1, state, model, t, step: 'content', setStep: noop, onComposeAll: noop, onNotify: noop, onHome: noop }],
    ['StudioCoPilotPane', C.StudioCoPilotPane, { activePlatform: 'xiaohongshu', note: sampleNote, state, model, t, instruction: '', setInstruction: noop, chatLog: [], setChatLog: noop, paneTab: 'chat', setPaneTab: noop, side: 'right', setSide: noop, width: 340, setWidth: noop, onClose: noop, inputRef: { current: null }, onExecute: noop, candidate: null, onSelectRun: noop, onAdoptRun: noop, onOpenNote: noop, onNew: noop, onNotify: noop }],
    ['WeChatIntelligenceHub', C.WeChatIntelligenceHub, { state, model, t, activeAccount: sampleAccount, startExpanded: true, onFillComposer: noop, onGenerateFromRefs: noop, onFillCopilot: noop, onNotify: noop }],
    ['WeChatArticleBreakdown', C.WeChatArticleBreakdown, { state, model, t, onFillComposer: noop, onGenerateFromRefs: noop, onFillCopilot: noop, onNotify: noop }],
    ['VisualStyleLookbook', C.VisualStyleLookbook, { note: sampleNote, onSelectStyle: noop, onComposePage: noop, onComposeAll: noop, onTestAiPage: noop, onOpenImageSettings: noop, t }],
    ['Candidate', C.Candidate, { run: sampleRun, state, model, t, onTopic: noop, onNewRun: noop, onFixSuggestion: noop, onFillCopilot: noop, onSaveIdeas: noop }],
    ['BillingConfirmation', C.BillingConfirmation, { run: sampleImgConfirmRun, model, state, t }],
    ['ArticlePreviewModal', C.ArticlePreviewModal, { open: true, onClose: noop, note: sampleWeChatNote, state, model, t, onNotify: noop }],
    ['WeChatDraftPushDialog', C.WeChatDraftPushDialog, { open: true, onClose: noop, note: sampleWeChatNote, state, model, t, onSettings: noop, onNotify: noop }],
    ['QualityReportModal', C.QualityReportModal, { open: true, onClose: noop, run: sampleRun, entry: state.entries.n1, t, onFixSuggestion: noop, onFillCopilot: noop }],
    ['LightboxModal', C.LightboxModal, { pages: sampleNote.pages, index: 0, note: sampleNote, t, onClose: noop, onSelect: noop }],
    ['SvgCodeModal', C.SvgCodeModal, { open: true, onClose: noop, title: 'SVG', svgArt: '<svg></svg>', onChange: noop, onClear: noop, t }],
    ['AgentProvidersPane', C.AgentProvidersPane, { state, model, t, activeTextRoute: '', onNotify: noop, onUseProviderForWriting: noop }],
  ];

  for (const [label, Comp, props] of cases) {
    hookStates.clear();
    assert.doesNotThrow(() => renderTree(React.createElement(Comp, props), label), `Smoke render failed for ${label}`);
  }

  const clientSource = await readFile(resolve(ROOT, 'src/client.js'), 'utf8');
  assert.match(clientSource, /h\(ToastStack,\s*\{[^}]*\bt\b[^}]*\}\)/, 'Expected Studio to pass t prop to ToastStack');

  // DualPaneStudio WeChat preview includes rendered inline figure asset URLs
  hookStates.clear();
  const wcFigureNote = {
    ...sampleWeChatNote,
    body: '## 第一节\n\n这里是正文内容。\n\n![配图一](slide:2)\n\n结尾总结。',
    pages: [
      { id: 'p1', heading: 'Cover', copy: 'Intro', template: 'cover', assetId: 'asset-cover-1' },
      { id: 'p2', heading: 'Fig 1', copy: 'Figure body', template: 'cards', assetId: 'asset-fig-2' },
    ],
  };
  const dpState = { ...state, notes: [wcFigureNote], entries: { w1: { note: wcFigureNote, dirty: false, saving: false, canUndo: false, canRedo: false, error: null } } };
  const htmlOutputs = [];
  function collectDangerouslySetInnerHTML(node, depth = 0) {
    if (!node || typeof node !== 'object' || depth > 50) return;
    if (Array.isArray(node)) { node.forEach(n => collectDangerouslySetInnerHTML(n, depth + 1)); return; }
    if (node.props?.dangerouslySetInnerHTML?.__html) htmlOutputs.push(node.props.dangerouslySetInnerHTML.__html);
    if (typeof node.type === 'function') {
      currentComp = `DualPane>${node.type.name || 'Anon'}`;
      hookIdx = 0;
      collectDangerouslySetInnerHTML(node.type(node.props || {}), depth + 1);
    } else if (node.props?.children) {
      collectDangerouslySetInnerHTML(node.props.children, depth + 1);
    }
  }
  const dpProps = {
    activePlatform: 'wechat',
    entry: dpState.entries.w1,
    state: dpState,
    model,
    t,
    start: noop,
    onSelectNote: noop,
    onSwitchPlatform: noop,
    onSettings: noop,
    onNotify: noop,
  };
  let previewTabBtn = null;
  function findPreviewTab(node, depth = 0) {
    if (!node || typeof node !== 'object' || depth > 50 || previewTabBtn) return;
    if (Array.isArray(node)) { node.forEach(n => findPreviewTab(n, depth + 1)); return; }
    if (node.type === 'button' && node.props?.role === 'tab' && JSON.stringify(node.props.children || []).includes('dualPanelPreview')) {
      previewTabBtn = node;
      return;
    }
    if (typeof node.type === 'function') {
      currentComp = `DualPane>${node.type.name || 'Anon'}`;
      hookIdx = 0;
      findPreviewTab(node.type(node.props || {}), depth + 1);
    } else if (node.props?.children) {
      findPreviewTab(node.props.children, depth + 1);
    }
  }
  currentComp = 'DualPane>DualPaneStudio';
  hookIdx = 0;
  findPreviewTab(C.DualPaneStudio(dpProps));
  assert.ok(previewTabBtn?.props?.onClick, 'Expected DualPaneStudio preview tab button');
  previewTabBtn.props.onClick();

  currentComp = 'DualPane>DualPaneStudio';
  hookIdx = 0;
  collectDangerouslySetInnerHTML(C.DualPaneStudio(dpProps));
  assert.ok(htmlOutputs.some(html => html.includes('asset-fig-2')), 'Expected DualPaneStudio WeChat preview to render inline figure asset-fig-2');
});
