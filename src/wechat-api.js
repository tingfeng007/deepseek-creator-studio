import { createHash } from 'node:crypto';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { renderEditorialPage } from './editorial.js';
import { isEditorialDesign, defaultWeChatDesign } from './visual.js';
import { renderWeChatArticleHtml, extractWeChatDigest } from './wechat-format.js';

const WECHAT_KEY_PREFIX = 'creator-studio-ddb4-wechat-secret';
const WECHAT_MAX_IMAGE_BYTES = Math.round(1.8 * 1024 * 1024);
export const DEFAULT_WECHAT_API_BASE = 'https://api.weixin.qq.com';

function fail(code, message) {
  throw Object.assign(new Error(message), { code });
}

function isLoopbackHost(hostname = '') {
  const host = String(hostname || '').trim().toLowerCase().replace(/^\[|\]$/g, '');
  return host === 'localhost' || host === '127.0.0.1' || host === '::1';
}

export function canonicalWeChatBase(rawUrl) {
  const input = String(rawUrl || '').trim();
  if (!input) return DEFAULT_WECHAT_API_BASE;
  let url;
  try { url = new URL(input); } catch { fail('invalid-wechat-endpoint', '请输入有效的微信公众号 API 网关地址（HTTP/HTTPS）。'); }
  if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password || url.search || url.hash) {
    fail('invalid-wechat-endpoint', '微信公众号 API 网关地址不能包含账号、密码、查询参数或片段。');
  }
  if (url.protocol === 'http:' && !isLoopbackHost(url.hostname)) {
    fail('invalid-wechat-endpoint', '微信公众号 API 网关地址仅允许 HTTPS（本地测试仅限 localhost / 127.0.0.1）。');
  }
  return url.toString().replace(/\/+$/u, '');
}

export function wechatCredentialKey(appId) {
  const clean = String(appId || '').trim();
  if (!clean) fail('wechat-appid-missing', '请先填写并保存微信公众号 AppID。');
  return WECHAT_KEY_PREFIX + '/w-' + createHash('sha256').update(clean).digest('hex');
}

function mapWeChatError(errcode, errmsg = '') {
  const codeNum = Number(errcode);
  const ipMatch = /invalid ip\s+([0-9a-fA-F.:]+)/i.exec(String(errmsg || ''));
  switch (codeNum) {
    case 40164:
      return {
        code: 'wechat-ip-whitelist',
        ip: ipMatch?.[1] || '',
        message: ipMatch?.[1]
          ? `当前出口 IP（${ipMatch[1]}）尚未加入微信公众平台 IP 白名单。请登录 mp.weixin.qq.com → 设置与开发 → 基本配置 → IP 白名单添加该 IP 后重试。`
          : '当前出口 IP 尚未加入微信公众平台 IP 白名单（errcode 40164）。请到 mp.weixin.qq.com 基本配置中添加 IP 白名单。',
      };
    case 40013:
      return { code: 'wechat-invalid-appid', message: '微信公众号 AppID 无效（errcode 40013），请核对是否完整复制了 wx 开头的 AppID。' };
    case 40125:
      return { code: 'wechat-invalid-secret', message: '微信公众号 AppSecret 不正确（errcode 40125），请在公众平台基本配置中核对或重置后重新保存。' };
    case 40001:
    case 40002:
      return { code: 'wechat-auth-failed', message: `微信公众号凭据校验失败（errcode ${codeNum}），请检查 AppID 与 AppSecret 是否匹配。` };
    case 45009:
    case 45011:
      return { code: 'wechat-rate-limited', message: `微信公众号接口调用频率或日配额已达上限（errcode ${codeNum}），请稍后重试。` };
    case 48001:
      return { code: 'wechat-api-unauthorized', message: '当前公众号账号暂无草稿箱或素材接口权限（errcode 48001）。请确认账号类型或认证状态支持草稿箱 API。' };
    case 40007:
    case 41005:
      return { code: 'wechat-media-invalid', message: `微信媒体素材校验失败（errcode ${codeNum}），请重新生成封面或正文配图后重试。` };
    default:
      return { code: 'wechat-api-error', message: `微信公众号接口返回错误（errcode ${codeNum}）：${String(errmsg || '未知错误').slice(0, 240)}` };
  }
}

function buildMultipartForm(fieldName, filename, mimeType, bytes) {
  const boundary = '----CreatorStudioWeChat' + createHash('sha256').update(String(Date.now()) + Math.random()).digest('hex').slice(0, 16);
  const head = Buffer.from(
    `--${boundary}\r\n`
    + `Content-Disposition: form-data; name="${fieldName}"; filename="${filename}"\r\n`
    + `Content-Type: ${mimeType}\r\n\r\n`,
    'utf8',
  );
  const tail = Buffer.from(`\r\n--${boundary}--\r\n`, 'utf8');
  return {
    contentType: `multipart/form-data; boundary=${boundary}`,
    body: Buffer.concat([head, Buffer.from(bytes), tail]),
  };
}

export function createWeChatService(ctx, { getAsset, fetchImpl = fetch, timeoutMs = 20000 } = {}) {
  const credentials = () => ctx?.get?.('credentials') ?? ctx?.credentials;
  const tokenCache = new Map(); // cacheKey -> { token, expiresAt }

  const requireCredentials = () => {
    const store = credentials();
    if (!store) fail('credentials-unavailable', 'DSH 凭据存储服务暂不可用。');
    return store;
  };

  async function readSecret(wechatSettings) {
    const appId = String(wechatSettings?.appId || '').trim();
    if (!appId) return undefined;
    const store = credentials();
    if (!store) return undefined;
    const record = await store.readRecord(wechatCredentialKey(appId));
    return record?.kind === 'api-key' && typeof record.key === 'string' && record.key.trim() ? record.key.trim() : undefined;
  }

  async function hasSecret(wechatSettings) {
    const appId = String(wechatSettings?.appId || '').trim();
    if (!appId || !credentials()) return false;
    try {
      const info = await credentials().describeRecord(wechatCredentialKey(appId));
      return Boolean(info?.configured && info?.kind === 'api-key');
    } catch {
      return false;
    }
  }

  async function setSecret(appSecret, wechatSettings) {
    const value = String(appSecret || '').trim();
    if (!value || value.length > 512 || /[\u0000-\u001f\u007f]/.test(value)) {
      fail('invalid-wechat-secret', '请输入有效的微信公众号 AppSecret（不含换行或控制字符）。');
    }
    const key = wechatCredentialKey(wechatSettings?.appId);
    const store = requireCredentials();
    try {
      await store.modifyRecord(key, async () => ({ kind: 'api-key', key: value }));
      tokenCache.clear();
    } catch {
      fail('wechat-secret-save-failed', 'AppSecret 保存失败，请检查 DSH 凭据存储后重试。');
    }
  }

  async function clearSecret(wechatSettings) {
    const key = wechatCredentialKey(wechatSettings?.appId);
    const store = requireCredentials();
    try {
      await store.deleteRecord(key);
      tokenCache.clear();
    } catch {
      fail('wechat-secret-clear-failed', '移除已存 AppSecret 失败，请稍后重试。');
    }
  }

  async function readBoundedText(response, maxBytes = 4 * 1024 * 1024) {
    const cl = Number(response?.headers?.get?.('content-length'));
    if (Number.isFinite(cl) && cl > maxBytes) {
      try { await response.body?.cancel?.(); } catch {}
      fail('wechat-invalid-response', '微信公众号接口响应体超过 4 MiB 上限。');
    }
    const reader = response?.body?.getReader?.();
    if (!reader) {
      const txt = typeof response?.text === 'function' ? await response.text() : '';
      if (Buffer.byteLength(txt, 'utf8') > maxBytes) fail('wechat-invalid-response', '微信公众号接口响应体超过 4 MiB 上限。');
      return txt;
    }
    const chunks = [];
    let size = 0;
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > maxBytes) {
          try { await reader.cancel(); } catch {}
          fail('wechat-invalid-response', '微信公众号接口响应体超过 4 MiB 上限。');
        }
        chunks.push(Buffer.from(value));
      }
    } finally {
      try { reader.releaseLock(); } catch {}
    }
    return Buffer.concat(chunks).toString('utf8');
  }

  async function fetchJson(url, options = {}, signal) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(new Error('微信公众平台接口请求超时，请稍后重试')), timeoutMs);
    timer.unref?.();
    const combined = signal ? AbortSignal.any([signal, controller.signal]) : controller.signal;
    try {
      const response = await fetchImpl(url, { ...options, redirect: 'error', signal: combined });
      const text = await readBoundedText(response);
      let data = null;
      try { data = JSON.parse(text); } catch {}
    return { ok: response.ok, status: response.status, data, text };
    } catch (err) {
      if (err?.code) throw err;
      if (signal?.aborted) fail('wechat-aborted', '公众号请求已取消。');
      if (controller.signal.aborted) fail('wechat-timeout', '连接微信公众平台超时，请检查网络或代理网关设置。');
      fail('wechat-network-error', '无法连接微信公众平台服务器，请检查网络与 API 网关地址。');
    } finally {
      clearTimeout(timer);
    }
  }

  function assertWeChatOk(res) {
    if (!res.data || typeof res.data !== 'object') {
      fail('wechat-invalid-response', `微信公众号网关返回非 JSON 响应（HTTP ${res.status}）。`);
    }
    if (res.data.errcode && Number(res.data.errcode) !== 0) {
      const mapped = mapWeChatError(res.data.errcode, res.data.errmsg);
      throw Object.assign(new Error(mapped.message), { code: mapped.code, errcode: res.data.errcode, ip: mapped.ip });
    }
    return res.data;
  }

  async function getAccessToken(wechatSettings, { forceRefresh = false, signal } = {}) {
    const appId = String(wechatSettings?.appId || '').trim();
    if (!appId) fail('wechat-appid-missing', '请先在设置页填写微信公众号 AppID。');
    const secret = await readSecret(wechatSettings);
    if (!secret) fail('wechat-secret-missing', '请先在设置页保存当前 AppID 对应的 AppSecret。');
    const base = canonicalWeChatBase(wechatSettings?.apiBaseUrl);
    const cacheKey = `${base}|${appId}`;
    const nowMs = Date.now();
    for (const [k, v] of tokenCache.entries()) {
      if (v.expiresAt <= nowMs) tokenCache.delete(k);
    }
    const cached = tokenCache.get(cacheKey);
    if (!forceRefresh && cached && cached.expiresAt > nowMs) return { token: cached.token, base, cacheKey };

    // Use WeChat's recommended stable_token API so active tokens from other systems are never invalidated
    let res = await fetchJson(`${base}/cgi-bin/stable_token`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ grant_type: 'client_credential', appid: appId, secret, force_refresh: Boolean(forceRefresh) }),
    }, signal);

    // Graceful fallback for older custom proxies that only implement /cgi-bin/token
    if (res.status === 404) {
      res = await fetchJson(
        `${base}/cgi-bin/token?grant_type=client_credential&appid=${encodeURIComponent(appId)}&secret=${encodeURIComponent(secret)}`,
        { method: 'GET' },
        signal,
      );
    }

    assertWeChatOk(res);
    if (!res.data.access_token) {
      fail('wechat-token-missing', '微信公众平台未返回 access_token，请核对 AppID、AppSecret 与 API 网关配置。');
    }
    const expiresIn = Math.max(300, Number(res.data.expires_in) || 7200);
    if (tokenCache.size >= 64) {
      const oldest = tokenCache.keys().next().value;
      if (oldest !== undefined) tokenCache.delete(oldest);
    }
    tokenCache.set(cacheKey, { token: res.data.access_token, expiresAt: Date.now() + (expiresIn - 120) * 1000 });
    return { token: res.data.access_token, base, cacheKey };
  }

  async function checkConnection(settings, signal) {
    const checkedAt = new Date().toISOString();
    const start = Date.now();
    const wc = settings?.wechat || {};
    const rev = settings?.revision || 1;
    const result = (status, code, message, extra = {}) => ({
      target: 'wechat', kind: 'wechat-official-account', status, code, message,
      checkedAt, latencyMs: Date.now() - start, settingsRevision: rev, ...extra,
    });
    if (!String(wc.appId || '').trim()) {
      return result('warning', 'wechat-appid-missing', '尚未填写微信公众号 AppID。请先填写并保存 AppID 与 AppSecret。');
    }
    if (!await hasSecret(wc)) {
      return result('warning', 'wechat-secret-missing', '当前 AppID 尚未保存 AppSecret。请输入并保存后再检测连接。');
    }
    try {
      await getAccessToken(wc, { forceRefresh: false, signal });
      return result('ready', 'wechat-credentials-ready', '公众号 AppID / AppSecret 与 IP 白名单校验通过，可直接一键推送到微信公众号草稿箱。');
    } catch (err) {
      const status = err?.code === 'wechat-ip-whitelist' || err?.code === 'wechat-api-unauthorized' ? 'warning' : 'error';
      return result(status, err?.code || 'wechat-api-error', err?.message || '公众号连接检测失败。', err?.ip ? { ip: err.ip } : {});
    }
  }

  async function resolvePagePngBytes(note, page, brandMark = '') {
    if (page?.assetId && getAsset) {
      const asset = await getAsset(page.assetId);
      if (asset?.data) return Buffer.from(asset.data, 'base64');
    }
    if (isEditorialDesign(note) || !note?.design?.template) {
      const mediaBytes = page?.mediaAssetId && getAsset ? (await getAsset(page.mediaAssetId))?.data : null;
      const safeNote = {
        ...note,
        platform: 'wechat',
        design: note.design || defaultWeChatDesign(),
      };
      return Buffer.from(await renderEditorialPage(safeNote, page, {
        brandMark,
        ...(mediaBytes ? { mediaBytes: Buffer.from(mediaBytes, 'base64') } : {}),
      }));
    }
    return null;
  }

  async function prepareWeChatImageBytes(pngBytes, baseName) {
    const buf = Buffer.from(pngBytes);
    if (buf.length <= WECHAT_MAX_IMAGE_BYTES) {
      return { bytes: buf, filename: `${baseName}.png`, mime: 'image/png' };
    }
    try {
      const img = await loadImage(buf);
      const canvas = createCanvas(img.width, img.height);
      canvas.getContext('2d').drawImage(img, 0, 0);
      for (const quality of [88, 76, 65]) {
        const jpg = Buffer.from(await canvas.encode('jpeg', quality));
        if (jpg.length <= WECHAT_MAX_IMAGE_BYTES || quality === 65) {
          return { bytes: jpg, filename: `${baseName}.jpg`, mime: 'image/jpeg' };
        }
      }
    } catch {}
    return { bytes: buf, filename: `${baseName}.png`, mime: 'image/png' };
  }

  const isExpiredTokenErr = errcode => [40001, 40014, 42001].includes(Number(errcode));

  async function callWithToken(activeWc, signal, requestFn) {
    let auth = await getAccessToken(activeWc, { signal });
    try {
      return await requestFn(auth.token, auth.base);
    } catch (err) {
      if (!isExpiredTokenErr(err?.errcode)) throw err;
      tokenCache.delete(auth.cacheKey);
      auth = await getAccessToken(activeWc, { forceRefresh: true, signal });
      return await requestFn(auth.token, auth.base);
    }
  }

  async function uploadPermanentCover(base, token, pngBytes, signal) {
    const prepared = await prepareWeChatImageBytes(pngBytes, 'cover-235x1');
    const form = buildMultipartForm('media', prepared.filename, prepared.mime, prepared.bytes);
    const res = await fetchJson(`${base}/cgi-bin/material/add_material?access_token=${encodeURIComponent(token)}&type=image`, {
      method: 'POST',
      headers: { 'content-type': form.contentType },
      body: form.body,
    }, signal);
    const data = assertWeChatOk(res);
    if (!data.media_id) fail('wechat-cover-upload-failed', '封面永久素材上传成功但未返回 media_id。');
    return data.media_id;
  }

  async function uploadInlineFigure(base, token, pngBytes, index, signal) {
    const prepared = await prepareWeChatImageBytes(pngBytes, `figure-${index}`);
    const form = buildMultipartForm('media', prepared.filename, prepared.mime, prepared.bytes);
    const res = await fetchJson(`${base}/cgi-bin/media/uploadimg?access_token=${encodeURIComponent(token)}`, {
      method: 'POST',
      headers: { 'content-type': form.contentType },
      body: form.body,
    }, signal);
    const data = assertWeChatOk(res);
    if (!data.url) fail('wechat-inline-upload-failed', `文内配图 ${index} 上传后未返回微信 CDN URL。`);
    return data.url;
  }

  async function buildWeChatArticlePayload({ targetNote, targetAccount, wc, contentSourceUrl, needOpenComment, onlyFansCanComment, signal }) {
    if (!String(targetNote.title || '').trim()) fail('wechat-title-empty', '请先填写公众号文章标题后再推送到草稿箱。');
    if (!String(targetNote.body || '').trim()) fail('wechat-body-empty', '请先填写公众号文章正文后再推送到草稿箱。');
    const brandMark = targetNote.design?.brandMark || targetAccount?.signature || targetAccount?.name || '';
    const pages = Array.isArray(targetNote.pages) && targetNote.pages.length
      ? targetNote.pages
      : [{ id: 'cover', heading: targetNote.title, copy: targetNote.digest || extractWeChatDigest(targetNote.body, targetNote.title), template: 'cover' }];
    const coverBytes = await resolvePagePngBytes({ ...targetNote, pages }, pages[0], brandMark);
    if (!coverBytes) fail('wechat-cover-missing', '缺少可用的公众号封面图，请先在「设计 / 出图」中生成头条封面。');
    const thumbMediaId = await callWithToken(wc, signal, (tok, baseUrl) => uploadPermanentCover(baseUrl, tok, coverBytes, signal));

    const imageUrls = {};
    let uploadedInline = 0;
    for (let i = 1; i < pages.length; i++) {
      const fig = pages[i];
      const figBytes = await resolvePagePngBytes({ ...targetNote, pages }, fig, brandMark);
      if (!figBytes) continue;
      const cdnUrl = await callWithToken(wc, signal, (tok, baseUrl) => uploadInlineFigure(baseUrl, tok, figBytes, i, signal));
      imageUrls[fig.id] = cdnUrl;
      imageUrls[i] = cdnUrl;
      uploadedInline++;
    }

    const htmlContent = renderWeChatArticleHtml({ ...targetNote, pages }, {
      themeId: targetNote.design?.wechatTheme,
      layoutId: targetNote.design?.textLayout,
      account: targetAccount,
      imageUrls,
      includeTitleHeader: false,
      includeDigestBox: false,
    });

    const cleanTitle = Array.from(String(targetNote.title || '').trim()).slice(0, 64).join('');
    const rawAuthor = String(targetNote.author || wc.defaultAuthor || targetAccount?.signature || targetAccount?.name || '').replace(/^@+/, '').trim();
    const cleanAuthor = Array.from(rawAuthor).slice(0, 16).join('');
    const cleanDigest = Array.from(String(targetNote.digest || '').trim() || extractWeChatDigest(targetNote.body, targetNote.title)).slice(0, 120).join('');
    const sourceUrl = String(contentSourceUrl ?? targetNote.sourceUrl ?? wc.contentSourceUrl ?? '').trim();
    const openComment = (needOpenComment ?? wc.needOpenComment) ? 1 : 0;
    const fansOnly = (onlyFansCanComment ?? wc.onlyFansCanComment) ? 1 : 0;

    return {
      uploadedImages: uploadedInline + 1,
      payload: {
        title: cleanTitle,
        ...(cleanAuthor ? { author: cleanAuthor } : {}),
        digest: cleanDigest,
        content: htmlContent,
        ...(sourceUrl ? { content_source_url: sourceUrl } : {}),
        thumb_media_id: thumbMediaId,
        need_open_comment: openComment,
        only_fans_can_comment: fansOnly,
      },
    };
  }

  async function pushDraft({ note, account = null, extraNotes = [], settings, updateExisting = false, contentSourceUrl, needOpenComment, onlyFansCanComment, signal }) {
    if (!note) fail('not-found', '未找到目标公众号文章。');

    // Use account-bound WeChat AppID/AppSecret strictly when configured; never silently fall back to another Official Account!
    const globalWc = settings?.wechat || {};
    let activeWc = globalWc;
    const accountAppId = String(account?.wechatAppId || '').trim();
    if (accountAppId) {
      if (!(await hasSecret({ appId: accountAppId }))) {
        fail('wechat-account-secret-missing', `当前专栏账号「${account?.name || accountAppId}」已配置独立 AppID（${accountAppId}），但尚未保存对应的 AppSecret。为防止误推到其他公众号，已阻止发送，请先在账号设置中补全 AppSecret。`);
      }
      activeWc = { ...globalWc, appId: accountAppId };
    }
    await getAccessToken(activeWc, { signal });

    const primary = await buildWeChatArticlePayload({
      targetNote: note, targetAccount: account, wc: activeWc,
      contentSourceUrl, needOpenComment, onlyFansCanComment, signal,
    });
    let totalUploaded = primary.uploadedImages;
    const articles = [primary.payload];

    const extras = Array.isArray(extraNotes) ? extraNotes.filter(e => e?.note && e.note.id !== note.id).slice(0, 3) : [];
    const canUpdate = Boolean(updateExisting && extras.length === 0 && note.wechatDraft?.mediaId && (!note.wechatDraft.appId || note.wechatDraft.appId === activeWc.appId));

    if (!canUpdate && extras.length > 0) {
      for (const item of extras) {
        const built = await buildWeChatArticlePayload({
          targetNote: item.note, targetAccount: item.account || account, wc: activeWc,
          contentSourceUrl: item.note.sourceUrl || activeWc.contentSourceUrl || '',
          needOpenComment, onlyFansCanComment, signal,
        });
        totalUploaded += built.uploadedImages;
        articles.push(built.payload);
      }
    }

    let mediaId = note.wechatDraft?.mediaId || '';
    if (canUpdate) {
      await callWithToken(activeWc, signal, async (tok, baseUrl) => {
        const res = await fetchJson(`${baseUrl}/cgi-bin/draft/update?access_token=${encodeURIComponent(tok)}`, {
          method: 'POST',
          headers: { 'content-type': 'application/json; charset=utf-8' },
          body: JSON.stringify({ media_id: mediaId, index: 0, articles: articles[0] }),
        }, signal);
        assertWeChatOk(res);
      });
    } else {
      const addData = await callWithToken(activeWc, signal, async (tok, baseUrl) => {
        const res = await fetchJson(`${baseUrl}/cgi-bin/draft/add?access_token=${encodeURIComponent(tok)}`, {
          method: 'POST',
          headers: { 'content-type': 'application/json; charset=utf-8' },
          body: JSON.stringify({ articles }),
        }, signal);
        return assertWeChatOk(res);
      });
      if (!addData.media_id) fail('wechat-draft-missing-id', '微信公众号草稿箱接口未返回 media_id。');
      mediaId = String(addData.media_id);
    }

    return {
      mediaId,
      appId: String(activeWc.appId || '').trim(),
      pushedAt: new Date().toISOString(),
      updated: canUpdate,
      updatedCount: canUpdate ? ((note.wechatDraft?.updatedCount || 1) + 1) : 1,
      uploadedImages: totalUploaded,
      articleCount: articles.length,
    };
  }

  return {
    hasSecret,
    setSecret,
    clearSecret,
    checkConnection,
    pushDraft,
  };
}
