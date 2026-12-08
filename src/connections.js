const MAX_PROVIDERS = 100, MAX_MODELS = 300, MAX_DIRECTORY_MODELS = 200;
const label = value => typeof value === 'string' ? value.replace(/[\u0000-\u001f\u007f]/g, '').slice(0, 300) : '';
const timestamp = () => new Date().toISOString();

const withTimeout = (promise, ms, message = '操作超时') => {
  let timer;
  return Promise.race([
    promise,
    new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error(message)), ms);
      timer.unref?.();
    }),
  ]).finally(() => clearTimeout(timer));
};

/** Registered metadata only: no configurable-provider configs or credential discovery. */
export function createConnectionsService(ctx) {
  const llm = () => ctx.get?.('llm') ?? ctx.llm;
  const defaultModel = () => ctx.get?.('agentDefaultModel') ?? ctx.agentDefaultModel;
  const selection = () => {
    const value = defaultModel()?.currentSelection();
    return value?.provider && value?.model ? { provider: label(value.provider), model: label(value.model) } : null;
  };
  return {
    async catalog(settings, signal) {
      const registry = llm(), providers = [], defaultSelection = selection(); let truncated = false, total = 0;
      const routes = [settings?.text, settings?.review, defaultSelection].filter(route => route?.provider && route?.model);
      const priority = id => { const index = routes.findIndex(route => route.provider === id); return index < 0 ? routes.length : index; };
      const registered = registry ? [...registry.listProviders()].sort((a, b) => priority(a.id) - priority(b.id)) : [];
      const visited = new Set();
      for (const provider of registered) {
        signal?.throwIfAborted?.();
        visited.add(provider.id);
        const reserved = new Set(routes.filter(route => !visited.has(route.provider)).map(route => route.provider + '\0' + route.model)).size;
        if (providers.length >= MAX_PROVIDERS) { truncated = true; break; }
        const id = label(provider.id); if (!id) continue;
        const models = [], seen = new Set();
        let advertised;
        try {
          advertised = await withTimeout(registry.listModels(provider.id), 5000, '模型目录读取超时');
        } catch {
          if (signal?.aborted) throw signal.reason || new Error('连接目录读取已取消');
          advertised = [];
          truncated = true;
        }
        const preferred = new Set(routes.filter(route => route.provider === provider.id).map(route => route.model));
        advertised = [...advertised].sort((a, b) => Number(preferred.has(b.id)) - Number(preferred.has(a.id)));
        for (const model of advertised) {
          if (total >= MAX_MODELS - reserved) { truncated = true; break; }
          const modelId = label(model.id); if (!modelId || seen.has(modelId)) continue;
          seen.add(modelId); models.push({ id: modelId, name: label(model.name) || modelId }); total++;
        }
        providers.push({ id, name: label(provider.name) || id, models });
      }
      return { capturedAt: timestamp(), defaultSelection, providers, truncated };
    },
    async checkText(settings, signal, target = 'text') {
      const started = Date.now();
      const result = (status, code, message, route) => ({ target, kind: 'registry', status, code, message, checkedAt: timestamp(), latencyMs: Math.max(0, Date.now() - started), settingsRevision: settings.revision, ...route });
      try {
        signal?.throwIfAborted();
        const configured = target === 'review' && settings.review?.provider && settings.review?.model
          ? settings.review
          : settings.text;
        const route = configured?.provider && configured?.model ? { ...configured } : selection();
        if (!route) return result('warning', 'text-selection-missing', 'Select a DSH default model or save a text provider and model. This check only inspects the local registry.');
        const registry = llm();
        if (!registry || !registry.listProviders().some(provider => provider.id === route.provider)) return result('error', 'text-provider-unregistered', 'The selected provider is not registered in DSH. Configure it in DSH provider settings.', route);
        const models = await withTimeout(registry.listModels(route.provider), 10000, '文本模型目录校验超时');
        signal?.throwIfAborted();
        if (!models.some(model => model.id === route.model)) return result('warning', models.length ? 'text-model-unlisted' : 'text-catalog-empty', 'The selected model is not advertised in the local registry. Manual model IDs may still work; verify the provider settings in DSH.', route);
        await withTimeout(registry.resolveModelInfo(route.provider, route.model, signal), 10000, '文本模型元数据校验超时');
        signal?.throwIfAborted();
        return result('ready', 'text-registry-ready', 'The provider and model resolve in the local DSH registry. No generation request was made; authentication, balance and remote availability are unverified.', route);
      } catch {
        return result('error', signal?.aborted ? 'check-aborted' : 'text-registry-error', signal?.aborted ? 'Connection check cancelled. Run it again when ready.' : 'DSH could not resolve local model metadata. Check the registered provider and model settings.');
      }
    },
  };
}

export function canonicalImageBase(value) {
  const url = new URL(value);
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash) throw new Error('Invalid image API base URL');
  return url.href.replace(/\/+$/, '');
}

export async function checkImageDirectory({ settings, apiKey, fetchImpl, signal, timeoutMs = 12000 }) {
  const started = Date.now(), controller = new AbortController();
  let timedOut = false, reader, abortListener;
  const result = (status, code, message, extra = {}) => ({ target: 'image', kind: 'models-directory', status, code, message, checkedAt: timestamp(), latencyMs: Math.max(0, Date.now() - started), settingsRevision: settings.revision, model: settings.image.model, baseUrl: settings.image.baseUrl, ...extra });
  const discard = stream => { try { stream?.cancel()?.catch(() => {}); } catch {} };
  const cancel = () => controller.abort(new Error('连接检测已取消或超时'));
  signal?.addEventListener('abort', cancel, { once: true });
  if (signal?.aborted) cancel();
  const timer = setTimeout(() => { timedOut = true; cancel(); }, timeoutMs);
  timer.unref?.();
  const aborted = new Promise((_, reject) => {
    abortListener = () => { discard(reader); reject(new Error('aborted')); };
    controller.signal.addEventListener('abort', abortListener, { once: true });
  });
  try {
    if (controller.signal.aborted) return result('error', 'check-aborted', 'Connection check cancelled. Run it again when ready.');
    if (!settings.image.baseUrl) return result('warning', 'image-endpoint-missing', 'Save an image API base URL before checking its model directory.');
    if (!apiKey) return result('error', 'image-not-configured', 'Save a key for this exact image API endpoint before checking its model directory.');
    const response = await Promise.race([fetchImpl(canonicalImageBase(settings.image.baseUrl) + '/models', { method: 'GET', redirect: 'manual', headers: { authorization: 'Bearer ' + apiKey, accept: 'application/json' }, signal: controller.signal }), aborted]);
    const httpStatus = response.status;
    if (!response.ok) {
      discard(response.body);
      const [status, code, message] = httpStatus >= 300 && httpStatus < 400 ? ['error', 'image-redirect-refused', 'The endpoint redirected the model directory request. Save the final API base URL; redirects are never followed.']
        : httpStatus === 401 ? ['error', 'image-auth-required', 'The endpoint rejected this key (HTTP 401). Replace the saved key for this endpoint.']
        : httpStatus === 403 ? ['error', 'image-directory-forbidden', 'The endpoint denied model directory access (HTTP 403). Check key permissions with the provider.']
        : httpStatus === 429 ? ['error', 'image-rate-limited', 'The endpoint is rate limited or out of quota (HTTP 429). Check provider limits and retry manually later.']
        : [404, 405, 501].includes(httpStatus) ? ['warning', 'image-directory-unsupported', 'This endpoint does not offer a compatible model directory. You can still save a model ID manually.']
        : httpStatus >= 500 ? ['error', 'image-provider-unavailable', 'The endpoint is unavailable (HTTP 5xx). Check provider status and retry manually later.']
        : ['error', 'image-directory-rejected', 'The endpoint rejected model directory access. Check its API base URL and key permissions.'];
      return result(status, code, message, { httpStatus });
    }
    const limit = 1024 * 1024;
    if (Number(response.headers.get('content-length')) > limit) { discard(response.body); return result('error', 'image-directory-too-large', 'The model directory exceeds the 1 MiB limit.', { httpStatus }); }
    reader = response.body?.getReader?.();
    const chunks = []; let size = 0;
    if (reader) {
      for (;;) {
        const { done, value } = await Promise.race([reader.read(), aborted]);
        if (done) break;
        size += value.byteLength;
        if (size > limit) { discard(reader); return result('error', 'image-directory-too-large', 'The model directory exceeds the 1 MiB limit.', { httpStatus }); }
        chunks.push(Buffer.from(value));
      }
    } else if (typeof response.text === 'function') {
      const text = await Promise.race([response.text(), aborted]);
      const buf = Buffer.from(String(text || ''), 'utf8');
      if (buf.byteLength > limit) return result('error', 'image-directory-too-large', 'The model directory exceeds the 1 MiB limit.', { httpStatus });
      chunks.push(buf);
    }
    let data;
    try { data = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { return result('warning', 'image-directory-unsupported', 'The endpoint did not return a compatible JSON model directory. You can enter a model ID manually.', { httpStatus }); }
    if (!Array.isArray(data?.data)) return result('warning', 'image-directory-unsupported', 'The endpoint did not return a compatible model directory. You can enter a model ID manually.', { httpStatus });
    const models = [], seen = new Set(); let truncated = false;
    const safeLabel = value => label(typeof value === 'string' ? value.replaceAll(apiKey, '[redacted]').replace(/Bearer\s+[^\s"']+/gi, 'Bearer [redacted]') : '');
    const entries = [...data.data].sort((a, b) => Number(b?.id === settings.image.model) - Number(a?.id === settings.image.model));
    for (const entry of entries) {
      if (models.length >= MAX_DIRECTORY_MODELS) { truncated = true; break; }
      const id = safeLabel(entry?.id); if (!id || seen.has(id)) continue;
      seen.add(id); models.push({ id, name: safeLabel(entry?.name) || id });
    }
    const advertised = models.some(model => model.id === settings.image.model);
    return result(advertised ? 'ready' : 'warning', advertised ? 'image-directory-ready' : models.length ? 'image-model-unlisted' : 'image-directory-empty', advertised ? 'The saved model is listed by this endpoint. Directory access does not verify image generation permission, output quality or balance.' : 'The saved model was not found in this directory. Manual model entry remains available; directory access does not verify image generation permission, quality or balance.', { httpStatus, models, truncated });
  } catch {
    return result('error', timedOut ? 'image-check-timeout' : controller.signal.aborted ? 'check-aborted' : 'image-network-error', timedOut ? 'The model directory check timed out after 12 seconds. Check the API base URL and network, then retry manually.' : controller.signal.aborted ? 'Connection check cancelled. Run it again when ready.' : 'The model directory could not be reached. Check the API base URL, network and provider status.');
  } finally {
    clearTimeout(timer); signal?.removeEventListener('abort', cancel);
    controller.signal.removeEventListener('abort', abortListener);
    try { reader?.releaseLock(); } catch {}
    controller.abort(new Error('连接检测已结束'));
  }
}
