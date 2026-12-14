import { randomUUID, createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { canonicalImageBase, checkImageDirectory } from './connections.js';
import { EDITORIAL_TEMPLATE, NATIVE_TEMPLATE, HYBRID_TEMPLATE, aspectDimensions, isEditorialDesign, isNativeDesign, isHybridDesign, resolveVisualStyle, resolveWeChatFigurePalette, resolveWeChatPageRatio, nativeImagePrompt, hybridArtPrompt, classicArtDirection, nativeIdentity, editorialIdentity, portraitImageSize, landscapeImageSize } from './visual.js';
import { renderEditorialPage } from './editorial.js';
import { renderWeChatArticleHtml, renderWeChatStandaloneDoc, buildWeChatOpsKit } from './wechat-format.js';
import { renderNovelCoverPng } from './novel-cover-render.js';
import { resolveNovelCoverRatio } from './novel-cover.js';
const editorialHash = (note, page) => createHash('sha256').update(editorialIdentity(note, page)).digest('hex');
const nativeHash = (note, page) => createHash('sha256').update(nativeIdentity(note, page)).digest('hex');
import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import { createCanvas, loadImage, GlobalFonts } from '@napi-rs/canvas';
import { zipSync, strToU8 } from 'fflate';

const LEGACY_KEY = '@dsh-local/view-ddb4f4db-af94-4322-a17f-a5fa90ae9aa6/image-api';
const IMAGE_KEY_SCOPE = 'creator-studio-ddb4-image-api';
const isInvalidKeyFormatError = err => err instanceof TypeError || /must be "<scope>\/<id>"/i.test(String(err?.message || ''));
const MAX_BYTES = 40 * 1024 * 1024;
const WIDTH = 1242, HEIGHT = 1656;
function fail(code, message) { const error = new Error(message); error.code = code; throw error; }
function publicAsset(asset) { const { data, ...metadata } = asset; return metadata; }
function cleanMessage(value, key) {
  return String(value ?? '').replaceAll(key || '\0', '[redacted]').replace(/Bearer\s+[^\s"']+/gi, 'Bearer [redacted]').slice(0, 400);
}
function providerUrl(value) {
  let url;
  try { url = new URL(value); } catch { fail('image-not-configured', '请在设置中填写有效的图片 API 地址。'); }
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash) fail('invalid-image-url', '图片 API 地址须为不含密钥、查询参数或账号密码的 HTTP(S) 地址。');
  return url;
}
function privateAddress(address) {
  const value = address.toLowerCase();
  return value === '::1' || value === '::' || value.startsWith('fc') || value.startsWith('fd') || value.startsWith('fe80:') || value.startsWith('::ffff:') || /^(0|10|127|169\.254|192\.168)\./.test(value) || /^172\.(1[6-9]|2\d|3[01])\./.test(value) || /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./.test(value);
}
async function imageDownloadUrl(value, provider) {
  let url;
  try { url = new URL(value); } catch { fail('invalid-image-result', '图片服务返回了无效的下载地址。'); }
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) fail('invalid-image-result', '图片服务返回了不受支持的下载地址。');
  // A user-configured local provider can return local assets on that same origin.
  if (url.origin !== provider.origin) {
    const host = url.hostname.replace(/^\[|\]$/g, '');
    const addresses = isIP(host) ? [{ address: host }] : await lookup(host, { all: true });
    if (!addresses.length || addresses.some(item => privateAddress(item.address))) fail('invalid-image-result', '图片服务返回的跨站下载地址不可访问。');
  }
  return url;
}
async function boundedBody(response, maximum) {
  if (Number(response?.headers?.get?.('content-length')) > maximum) fail('image-too-large', '图片服务返回内容过大。');
  const reader = response?.body?.getReader?.();
  if (!reader) {
    let buf;
    if (typeof response?.arrayBuffer === 'function') {
      buf = Buffer.from(await response.arrayBuffer());
    } else if (typeof response?.text === 'function') {
      buf = Buffer.from(await response.text(), 'utf8');
    } else {
      return Buffer.alloc(0);
    }
    if (buf.byteLength > maximum) fail('image-too-large', '图片服务返回内容超过允许大小。');
    return buf;
  }
  const chunks = []; let size = 0;
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maximum) { await reader.cancel(); fail('image-too-large', '图片服务返回内容超过允许大小。'); }
      chunks.push(Buffer.from(value));
    }
  } finally { reader.releaseLock(); }
  return Buffer.concat(chunks);
}
function detectMime(bytes) {
  if (bytes.length >= 24 && bytes.subarray(0, 8).equals(Buffer.from([137,80,78,71,13,10,26,10]))) return 'image/png';
  if (bytes.length >= 4 && bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255) return 'image/jpeg';
  if (bytes.length >= 16 && bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP') return 'image/webp';
  fail('invalid-image-result', '接口没有返回可用的 PNG、JPEG 或 WebP 图片。');
}
function parseImageDimensions(bytes) {
  if (bytes[0] === 137 && bytes.length >= 24) {
    return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
  }
  if (bytes[0] === 0xff && bytes[1] === 0xd8) {
    let pos = 2;
    while (pos + 4 <= bytes.length) {
      if (bytes[pos] !== 0xff) break;
      while (pos < bytes.length && bytes[pos] === 0xff) pos += 1;
      if (pos >= bytes.length) break;
      const marker = bytes[pos++];
      if (marker === 0x00 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd9)) continue;
      if (pos + 2 > bytes.length) break;
      const segLen = bytes.readUInt16BE(pos);
      if (segLen < 2 || pos + segLen > bytes.length) break;
      const isSof = (marker >= 0xc0 && marker <= 0xc3)
        || (marker >= 0xc5 && marker <= 0xc7)
        || (marker >= 0xc9 && marker <= 0xcb)
        || (marker >= 0xcd && marker <= 0xcf);
      if (isSof && segLen >= 7 && pos + 7 <= bytes.length) {
        return { width: bytes.readUInt16BE(pos + 5), height: bytes.readUInt16BE(pos + 3) };
      }
      pos += segLen;
    }
    return null;
  }
  if (bytes.length >= 30 && bytes.subarray(0, 4).toString('ascii') === 'RIFF' && bytes.subarray(8, 12).toString('ascii') === 'WEBP') {
    const chunk = bytes.subarray(12, 16).toString('ascii');
    if (chunk === 'VP8 ' && bytes[23] === 0x9d && bytes[24] === 0x01 && bytes[25] === 0x2a) {
      return { width: bytes.readUInt16LE(26) & 0x3fff, height: bytes.readUInt16LE(28) & 0x3fff };
    }
    if (chunk === 'VP8L' && bytes[20] === 0x2f) {
      const bits = bytes.readUInt32LE(21);
      return { width: (bits & 0x3fff) + 1, height: ((bits >> 14) & 0x3fff) + 1 };
    }
    if (chunk === 'VP8X') {
      return {
        width: 1 + (bytes[24] | (bytes[25] << 8) | (bytes[26] << 16)),
        height: 1 + (bytes[27] | (bytes[28] << 8) | (bytes[29] << 16)),
      };
    }
  }
  return null;
}

async function decodeImage(bytes) {
  detectMime(bytes);
  if (bytes.length > MAX_BYTES) fail('image-too-large', '图片超过 40 MiB。');
  const dims = parseImageDimensions(bytes);
  if (dims && (dims.width > 12000 || dims.height > 12000 || dims.width * dims.height > 40_000_000)) {
    fail('image-too-large', '图片像素过大。');
  }
  let image;
  try { image = await loadImage(bytes); } catch { fail('invalid-image-result', '无法解码接口返回的图片。'); }
  if (!image.width || !image.height || image.width > 12000 || image.height > 12000 || image.width * image.height > 40_000_000) {
    fail('image-too-large', '图片像素无效或过大。');
  }
  return image;
}
function renderPalette(palette = []) {
  // Models often return '#F7F4EC 暖白纸面' and put the background first.
  // Derive readable roles instead of treating array position as an ink role.
  const colors = palette.map(value => String(value).match(/#[\da-fA-F]{6}\b/)?.[0].toUpperCase()).filter(Boolean);
  const luminance = hex => {
    const channels = [1, 3, 5].map(offset => parseInt(hex.slice(offset, offset + 2), 16) / 255).map(v => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
    return channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722;
  };
  const contrast = (a, b) => (Math.max(luminance(a), luminance(b)) + 0.05) / (Math.min(luminance(a), luminance(b)) + 0.05);
  const paper = colors.find(value => luminance(value) > 0.75) || '#F5F1E8';
  const dark = [...colors].sort((a, b) => luminance(a) - luminance(b))[0];
  const ink = dark && contrast(dark, paper) >= 4.5 ? dark : '#173C42';
  const accent = colors.find(value => value !== ink && value !== paper && contrast(value, paper) >= 1.35 && contrast(value, paper) < 4.5) || '#E1B66B';
  return { ink, paper, accent };
}
function chineseFont() {
  let families = GlobalFonts.families;
  if (typeof families === 'string') families = JSON.parse(families);
  const names = (families ?? []).map(item => item.family);
  const family = ['Microsoft YaHei', 'Microsoft YaHei UI', 'Noto Sans CJK SC', 'Noto Sans SC', 'PingFang SC', 'SimHei', 'SimSun'].find(name => names.includes(name));
  if (!family) fail('font-missing', '系统缺少可用的中文字体。请配置微软雅黑、思源黑体或 Noto Sans SC 后再排版。');
  return '"' + family + '"';
}
function linesFor(context, text, width) {
  const lines = [];
  for (const paragraph of String(text ?? '').replace(/\r\n/g, '\n').split('\n')) {
    if (!paragraph) { lines.push(''); continue; }
    let line = '';
    for (const letter of Array.from(paragraph)) {
      if (context.measureText(line + letter).width > width && line) { lines.push(line.trimEnd()); line = letter.trimStart(); }
      else line += letter;
    }
    if (line) lines.push(line);
  }
  return lines;
}
function fitText(context, text, { x, y, width, maxLines, maxSize, minSize, font, weight = '400', fill, gap = 1.42, maxHeight = Infinity }) {
  let lines, size;
  for (size = maxSize; size >= minSize; size -= 2) {
    context.font = `${weight} ${size}px ${font}`;
    lines = linesFor(context, text, width);
    if (lines.length <= maxLines && lines.length * size * gap <= maxHeight) break;
  }
  if (size < minSize) fail('text-overflow', '这一页的文字超出版面，请精简文字或增加一页；未截断或丢弃内容。');
  context.fillStyle = fill; context.textBaseline = 'top';
  lines.forEach((line, index) => context.fillText(line, x, y + index * size * gap));
  return { bottom: y + lines.length * size * gap, lines: lines.length };
}
function crop(context, image, x, y, width, height) {
  const scale = Math.max(width / image.width, height / image.height);
  const sw = width / scale, sh = height / scale;
  context.drawImage(image, (image.width - sw) / 2, (image.height - sh) / 2, sw, sh, x, y, width, height);
}
function sampleEdgeColor(image, fallbackHex = '#F5F5F7') {
  try {
    const sw = Math.min(96, Math.max(8, image.width));
    const sh = Math.min(96, Math.max(8, image.height));
    const probe = createCanvas(sw, sh);
    const pctx = probe.getContext('2d');
    pctx.drawImage(image, 0, 0, sw, sh);
    const { data } = pctx.getImageData(0, 0, sw, sh);
    const coords = [
      [1, 1], [sw - 2, 1], [1, sh - 2], [sw - 2, sh - 2],
      [Math.floor(sw / 2), 1], [Math.floor(sw / 2), sh - 2],
      [1, Math.floor(sh / 2)], [sw - 2, Math.floor(sh / 2)],
    ];
    let r = 0, g = 0, b = 0, count = 0;
    for (const [cx, cy] of coords) {
      const idx = (cy * sw + cx) * 4;
      if (data[idx + 3] > 20) {
        r += data[idx]; g += data[idx + 1]; b += data[idx + 2]; count++;
      }
    }
    if (count > 0) return `rgb(${Math.round(r / count)}, ${Math.round(g / count)}, ${Math.round(b / count)})`;
  } catch {}
  return fallbackHex;
}
function containNativeCanvas(image, outW, outH, fallbackHex = '#F5F5F7') {
  const canvas = createCanvas(outW, outH);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = sampleEdgeColor(image, fallbackHex);
  ctx.fillRect(0, 0, outW, outH);
  const scale = Math.min(outW / image.width, outH / image.height);
  const dw = Math.max(1, Math.round(image.width * scale));
  const dh = Math.max(1, Math.round(image.height * scale));
  const dx = Math.round((outW - dw) / 2);
  const dy = Math.round((outH - dh) / 2);
  ctx.drawImage(image, 0, 0, image.width, image.height, dx, dy, dw, dh);
  return canvas;
}

export function imageRequest(note, page, settings) {
  if (isEditorialDesign(note)) fail('local-layout-only', '黑金信息图请使用本地排版。');
  const isWeChat = note?.platform === 'wechat';
  const index = Math.max(0, note?.pages?.findIndex(item => item.id === page.id) ?? 0);
  const isCover = index === 0;
  const preset = resolveVisualStyle(note);
  const wcPal = isWeChat ? resolveWeChatFigurePalette(note, index) : null;
  const paletteList = wcPal?.syncedTheme ? [wcPal.bg, wcPal.ink, wcPal.accent] : (note.design?.palette ?? preset.palette);
  if (isNativeDesign(note)) {
    if (isWeChat) {
      const size = landscapeImageSize(settings.size), dimensions = /^(\d+)x(\d+)$/.exec(size);
      if (dimensions && (Number(dimensions[1]) < 1024 || Number(dimensions[2]) < 400)) fail('native-image-size', '公众号横版整页模式需要至少 1024×400 的横版尺寸。请先在接口设置保存更大的尺寸；尚未提交付费请求。');
      return { model: settings.model, prompt: nativeImagePrompt(note, page), n: 1, size, ...(settings.quality ? { quality: settings.quality } : {}) };
    }
    const size = portraitImageSize(settings.size), dimensions = /^(\d+)x(\d+)$/.exec(size);
    if (dimensions && (Number(dimensions[1]) < 768 || Number(dimensions[2]) < 1024)) fail('native-image-size', '整页模式需要至少768×1024的竖版尺寸。请先在接口设置保存更大的尺寸；尚未提交付费请求。');
    return { model: settings.model, prompt: nativeImagePrompt(note, page), n: 1, size, ...(settings.quality ? { quality: settings.quality } : {}) };
  }
  if (isHybridDesign(note)) {
    const size = landscapeImageSize(settings.size);
    return { model: settings.model, prompt: hybridArtPrompt(note, page), n: 1, size, ...(settings.quality ? { quality: settings.quality } : {}) };
  }
  const classicDirection = classicArtDirection(preset, wcPal);
  const isAtmo = page.role === 'atmosphere' || String(page.template || '').toLowerCase() === 'atmosphere';
  if (isWeChat) {
    const size = landscapeImageSize(settings.size);
    const wcRatio = resolveWeChatPageRatio(note, index);
    const prompt = [
      isAtmo
        ? `Create ONE 100% TEXT-FREE HORIZONTAL ${isCover ? (wcRatio === '16:9' ? '16:9' : '2.35:1') : (wcRatio === '4:3' ? '4:3' : '16:9')} authentic editorial photograph or hand-drawn magazine spot illustration. Render ZERO text anywhere.`
        : isCover
          ? `Create ONE authentic WIDE HORIZONTAL editorial photograph or flat paper spot illustration for a WeChat Official Account cover (${wcRatio === '16:9' ? '16:9' : '2.35:1'} widescreen). Keep the right half visually grounded and leave calm, uncluttered breathing space on the left for local Chinese typography.`
          : `Create ONE authentic HORIZONTAL ${wcRatio === '4:3' ? '4:3' : '16:9'} documentary still life or flat magazine editorial spot illustration for a WeChat Official Account inline figure. Balanced composition with generous calm margins.`,
      classicDirection,
      `Shared tone (${preset.id}): ${wcPal?.syncedTheme ? `warm uncoated archival paper (${wcPal.bg}) with signature editorial tone` : preset.promptDesc}. Palette: ${paletteList.join(', ')}.`,
      `Visual subject: ${page.imagePrompt || page.caption || page.heading || note.title}.${isAtmo ? '' : ` Context mood only (do not render as text): ${String(page.copy ?? '').slice(0, 1400)}.`}`,
    ].join('\n');
    return { model: settings.model, prompt, n: 1, size, ...(settings.quality ? { quality: settings.quality } : {}) };
  }
  const prompt = [
    isAtmo
      ? 'Create ONE 100% TEXT-FREE portrait 3:4 authentic editorial lifestyle photograph or tactile print illustration. Render ZERO text, letters, or numbers anywhere.'
      : 'Create ONE authentic portrait editorial photograph or hand-crafted flat spot illustration for an ordered Xiaohongshu carousel. Reserve calm, uncluttered negative space in the lower third for crisp Chinese typography added locally.',
    classicDirection,
    `Shared tone (${preset.id}): ${preset.promptDesc}. Palette: ${paletteList.join(', ')}.`,
    `Visual subject: ${page.imagePrompt || page.caption || page.heading || note.title}.${isAtmo ? '' : ` Context mood only (do not render as text): ${String(page.copy ?? '').slice(0, 1400)}.`}`,
  ].join('\n');
  return { model: settings.model, prompt, n: 1, ...(settings.size ? { size: settings.size } : {}), ...(settings.quality ? { quality: settings.quality } : {}) };
}

export function imageCredentialKey(settings) {
  if (!settings?.baseUrl) fail('image-not-configured', 'Save an image API base URL before managing its key.');
  let base;
  try { base = canonicalImageBase(settings.baseUrl); } catch { fail('invalid-image-url', 'Use a valid image API base URL without credentials or query parameters.'); }
  return IMAGE_KEY_SCOPE + '/k-' + createHash('sha256').update(base).digest('hex');
}
export function createMediaService(ctx, { saveAsset, getAsset, fetchImpl = fetch, checkTimeoutMs = 12000 }) {
  const credentials = () => ctx.get?.('credentials') ?? ctx.credentials;
  let migrationTail = Promise.resolve();
  const requireCredentials = () => {
    const store = credentials();
    if (!store) fail('credentials-unavailable', 'DSH credential storage is unavailable.');
    return store;
  };
  async function keyValue(settings) {
    const record = await requireCredentials().readRecord(imageCredentialKey(settings));
    return record?.kind === 'api-key' && typeof record.key === 'string' && record.key.trim() ? record.key : undefined;
  }
  // Serialized and restart-safe: copy only to the saved endpoint, delete the
  // legacy record before any settings edit or clear can proceed. No fallback.
  // When running on DSH >= 0.2.2 where credentials enforce strict "<scope>/<id>"
  // keys, reading the old multi-slash LEGACY_KEY throws TypeError; skip cleanly
  // because no multi-slash key can exist in a strict store.
  function ensureMigration(settings) {
    const operation = migrationTail.then(async () => {
      try {
        const store = requireCredentials();
        const legacyCandidates = [LEGACY_KEY];
        if (settings?.baseUrl) {
          try { legacyCandidates.push(LEGACY_KEY + '/' + createHash('sha256').update(canonicalImageBase(settings.baseUrl)).digest('hex')); } catch {}
        }
        for (const oldKey of legacyCandidates) {
          let legacy;
          try { legacy = await store.readRecord(oldKey); }
          catch (err) {
            if (isInvalidKeyFormatError(err)) continue;
            throw err;
          }
          if (!legacy) continue;
          if (legacy.kind !== 'api-key' || typeof legacy.key !== 'string' || !legacy.key.trim() || /[\u0000-\u001f\u007f]/.test(legacy.key)) throw new Error('Invalid legacy credential');
          const scoped = imageCredentialKey(settings);
          const copied = await store.modifyRecord(scoped, async current => {
            if (current && (current.kind !== 'api-key' || typeof current.key !== 'string' || !current.key.trim())) throw new Error('Invalid scoped credential');
            return current ?? { kind: 'api-key', key: legacy.key };
          });
          if (copied?.kind !== 'api-key' || !copied.key) throw new Error('Credential copy failed');
          await store.deleteRecord(oldKey);
          if (await store.readRecord(oldKey)) throw new Error('Legacy deletion failed');
        }
      } catch { fail('image-key-migration-failed', 'The legacy image key could not be safely bound to the saved endpoint. Settings and key changes are blocked; restore credential storage access and retry.'); }
    });
    migrationTail = operation.catch(() => {});
    return operation;
  }
  async function save(bytes, { note, page, kind, width, height, mime, generation }) {
    const asset = { id: randomUUID(), noteId: note.id, pageId: page.id, kind, mime, width, height, createdAt: new Date().toISOString(), data: bytes.toString('base64'), ...(generation ? { generation } : {}) };
    await saveAsset(asset);
    return publicAsset(asset);
  }
  async function requestProviderImage({ body, aspectHint, settings, signal, requestId, generation }) {
    signal?.throwIfAborted();
    const apiKey = await keyValue(settings);
    if (!apiKey || !settings?.baseUrl || !settings.model) fail('image-not-configured', '请先在设置中配置图片 API 地址、模型和密钥；Codex 账号登录不包含图片 API。');
    const base = providerUrl(settings.baseUrl);
    const combined = signal ? AbortSignal.any([signal, AbortSignal.timeout(300000)]) : AbortSignal.timeout(300000);
    const isGoogleHost = base.hostname === 'generativelanguage.googleapis.com';
    const isGeminiNativeImg = isGoogleHost && /^gemini-/i.test(settings.model || '');
    const isGoogleNativeImagen = isGoogleHost && !isGeminiNativeImg && !base.pathname.replace(/\/+$/, '').endsWith('/openai');
    if (isGeminiNativeImg || isGoogleNativeImagen) {
      const v1betaRoot = 'https://generativelanguage.googleapis.com/v1beta';
      const googleEndpoint = isGeminiNativeImg
        ? `${v1betaRoot}/models/${encodeURIComponent(settings.model)}:generateContent`
        : `${v1betaRoot}/models/${encodeURIComponent(settings.model)}:predict`;
      const googlePayload = isGeminiNativeImg
        ? {
            contents: [{ role: 'user', parts: [{ text: `${body.prompt}\nTarget aspect ratio: ${aspectHint}.` }] }],
            generationConfig: {
              responseModalities: ['TEXT', 'IMAGE'],
              imageConfig: { aspectRatio: aspectHint },
            },
          }
        : {
            instances: [{ prompt: body.prompt }],
            parameters: { sampleCount: 1, aspectRatio: aspectHint },
          };
      let gRes, gRaw;
      try {
        gRes = await fetchImpl(googleEndpoint, {
          method: 'POST',
          redirect: 'manual',
          headers: { 'x-goog-api-key': apiKey, 'content-type': 'application/json' },
          body: JSON.stringify(googlePayload),
          signal: combined,
        });
        gRaw = await boundedBody(gRes, 64 * 1024 * 1024);
      } catch (error) {
        if (error.code === 'image-too-large') throw error;
        fail('image-outcome-unknown', 'Google AI 生图请求已提交，但未能确认结果。为避免重复计费，没有自动重试。');
      }
      let gJson;
      try { gJson = JSON.parse(gRaw.toString('utf8')); } catch {
        if (!gRes.ok && gRes.status < 500) fail('image-provider-error', `Google AI 接口返回 HTTP ${gRes.status}，请检查模型与密钥。`);
        fail('image-outcome-unknown', 'Google AI 返回了无法核实的结果；没有自动重新提交。');
      }
      if (!gRes.ok) {
        const detail = cleanMessage(gJson?.error?.message ?? gJson?.message, apiKey);
        if (gRes.status >= 500 || gRes.status === 408) fail('image-outcome-unknown', `Google AI 返回 HTTP ${gRes.status}；没有自动重试。`);
        fail('image-provider-error', `Google AI 生图失败（HTTP ${gRes.status}）。${detail}`);
      }
      const inlinePart = (gJson?.candidates?.[0]?.content?.parts || []).find(p => p?.inlineData?.data);
      const predB64 = gJson?.predictions?.[0]?.bytesBase64Encoded;
      const b64Str = inlinePart?.inlineData?.data || predB64;
      if (typeof b64Str !== 'string' || !b64Str.length) fail('invalid-image-result', 'Google AI 未返回可用图片数据；本次没有自动重试。');
      const gBytes = Buffer.from(b64Str, 'base64');
      const gMime = detectMime(gBytes), gImg = await decodeImage(gBytes);
      return { bytes: gBytes, mime: gMime, width: gImg.width, height: gImg.height, generation };
    }
    const endpoint = new URL(base.href.replace(/\/$/, '') + '/images/generations');
    let response, raw;
    try {
      response = await fetchImpl(endpoint, { method: 'POST', redirect: 'manual', headers: { authorization: 'Bearer ' + apiKey, 'content-type': 'application/json', 'Idempotency-Key': String(requestId || randomUUID()) }, body: JSON.stringify(body), signal: combined });
      raw = await boundedBody(response, 64 * 1024 * 1024);
    } catch (error) {
      if (error.code === 'image-too-large') throw error;
      fail('image-outcome-unknown', '图片请求已提交，但未能确认结果。为避免重复计费，没有自动重试。请先在服务商查看本次任务。');
    }
    let result;
    try { result = JSON.parse(raw.toString('utf8')); } catch {
      if (!response.ok && response.status < 500) fail('image-provider-error', `图片接口返回 HTTP ${response.status}，请检查接口与模型。`);
      fail('image-outcome-unknown', '图片服务返回了无法核实的结果；没有自动重新提交。');
    }
    if (!response.ok) {
      const detail = cleanMessage(result?.error?.message ?? result?.message, apiKey);
      if (response.status >= 500 || response.status === 408) fail('image-outcome-unknown', `图片服务返回 HTTP ${response.status}，本次是否生成和计费无法确认；没有自动重试。`);
      const reason = [401, 403].includes(response.status) ? '密钥无效或没有该图片模型权限' : response.status === 429 ? '图片服务限流或额度不足' : '图片 API 配置或参数被服务商拒绝';
      fail('image-provider-error', `${reason}（HTTP ${response.status}）。${detail}`);
    }
    const entry = result?.data?.[0] ?? result?.images?.[0];
    let bytes;
    if (typeof entry?.b64_json === 'string') {
      if (entry.b64_json.length > Math.ceil(MAX_BYTES * 4 / 3) + 10) fail('image-too-large', '图片服务返回内容过大。');
      bytes = Buffer.from(entry.b64_json, 'base64');
    } else if (typeof entry?.url === 'string') {
      let target = await imageDownloadUrl(entry.url, base);
      try {
        for (let redirects = 0; redirects <= 4; redirects++) {
          const download = await fetchImpl(target, { redirect: 'manual', signal: combined });
          if ([301, 302, 303, 307, 308].includes(download.status) && download.headers.get('location')) {
            await download.body?.cancel?.().catch(() => {});
            target = await imageDownloadUrl(new URL(download.headers.get('location'), target).href, base); continue;
          }
          if (!download.ok) {
            await download.body?.cancel?.().catch(() => {});
            fail('image-download-failed', '图片已生成，但下载失败；不要重复生成，请先从服务商恢复本次图片。');
          }
          bytes = await boundedBody(download, MAX_BYTES); break;
        }
        if (!bytes) fail('image-download-failed', '图片已生成，但下载重定向次数过多；不要重复生成，请先从服务商恢复本次图片。');
      } catch (error) {
        if (error.code) throw error;
        fail('image-download-failed', '图片已生成，但下载中断；请先从服务商恢复图片，避免重复付费。');
      }
    }
    if (!bytes?.length) fail('invalid-image-result', '服务商没有返回可用图片；本次没有自动重试。');
    const mime = detectMime(bytes), image = await decodeImage(bytes);
    return { bytes, mime, width: image.width, height: image.height, generation };
  }
  return {
    describePage({ note, page, settings }) { return imageRequest(note, page, settings); },
    ensureMigration,
    async hasKey(settings) {
      if (!settings?.baseUrl || !credentials()) return false;
      try {
        const info = await credentials().describeRecord(imageCredentialKey(settings));
        return Boolean(info.configured && info.kind === 'api-key');
      } catch {
        return false;
      }
    },
    async setKey(apiKey, settings) {
      if (typeof apiKey !== 'string' || !apiKey.trim() || apiKey.length > 8192 || /[\u0000-\u001f\u007f]/.test(apiKey)) fail('invalid-image-key', 'Enter a valid image API key without control characters.');
      const store = requireCredentials(), scoped = imageCredentialKey(settings);
      try { await store.modifyRecord(scoped, async () => ({ kind: 'api-key', key: apiKey.trim() })); }
      catch { fail('image-key-save-failed', 'The image key could not be saved. Check DSH credential storage and retry.'); }
    },
    async clearKey(settings) {
      const store = requireCredentials(), scoped = imageCredentialKey(settings);
      try { await store.deleteRecord(scoped); }
      catch { fail('image-key-clear-failed', 'The image key could not be removed. Check DSH credential storage and retry.'); }
    },
    async checkConnection(settings, signal) {
      let apiKey;
      try { apiKey = settings.image.baseUrl ? await keyValue(settings.image) : undefined; }
      catch { return { target: 'image', kind: 'models-directory', status: 'error', code: 'credentials-unavailable', message: 'The saved endpoint key is unavailable. Check DSH credential storage before retrying.', checkedAt: new Date().toISOString(), latencyMs: 0, settingsRevision: settings.revision, baseUrl: settings.image.baseUrl, model: settings.image.model }; }
      return checkImageDirectory({ settings, apiKey, fetchImpl, signal, timeoutMs: checkTimeoutMs });
    },
    async generatePage({ note, page, settings, signal, requestId }) {
      const body = imageRequest(note, page, settings);
      const sizeMatch = /^(\d+)x(\d+)$/.exec(body.size || '');
      const wNum = sizeMatch ? Number(sizeMatch[1]) : 1024;
      const hNum = sizeMatch ? Number(sizeMatch[2]) : 1536;
      const pageIdx = Math.max(0, note?.pages?.findIndex(item => item.id === page.id) ?? 0);
      const aspectHint = note?.platform === 'wechat'
        ? (resolveWeChatPageRatio(note, pageIdx) === '4:3' ? '4:3' : '16:9')
        : isHybridDesign(note)
          ? '4:3'
          : ['3:4', '4:3', '16:9', '9:16', '1:1'].includes(note?.design?.aspectRatio)
            ? note.design.aspectRatio
            : (wNum > hNum ? '16:9' : wNum === hNum ? '1:1' : '3:4');
      const generation = isNativeDesign(note)
        ? { mode: NATIVE_TEMPLATE, contentHash: nativeHash(note, page) }
        : isHybridDesign(note)
          ? { mode: HYBRID_TEMPLATE, contentHash: editorialHash(note, page) }
          : undefined;
      const out = await requestProviderImage({ body, aspectHint, settings, signal, requestId, generation });
      return save(out.bytes, { note, page, kind: 'raw', mime: out.mime, width: out.width, height: out.height, ...(out.generation ? { generation: out.generation } : {}) });
    },
    async renderNovelCover({ bookId, cover, artAssetId, signal }) {
      signal?.throwIfAborted();
      let artBytes = null;
      if (artAssetId) {
        const art = await getAsset(artAssetId);
        if (art && art.noteId === bookId) {
          artBytes = Buffer.from(art.data, 'base64');
          await decodeImage(artBytes);
        }
      }
      const rendered = await renderNovelCoverPng(cover, { artBytes });
      signal?.throwIfAborted();
      return save(rendered.bytes, { note: { id: bookId }, page: { id: 'novel-cover' }, kind: 'composed', mime: rendered.mime, width: rendered.width, height: rendered.height });
    },
    async uploadNovelCoverArt({ bookId, bytes }) {
      if (!Buffer.isBuffer(bytes) || !bytes.length) fail('invalid-input', '请选择有效的图片文件。');
      if (bytes.length > 12 * 1024 * 1024) fail('image-too-large', '上传的封面底图不能超过 12 MB。');
      const mime = detectMime(bytes);
      const image = await decodeImage(bytes);
      return save(bytes, { note: { id: bookId }, page: { id: 'novel-cover-art' }, kind: 'upload', mime, width: image.width, height: image.height });
    },
    async generateNovelCoverArt({ bookId, prompt, ratio = '3:4', settings, signal, requestId }) {
      const ratioSpec = resolveNovelCoverRatio(ratio);
      const body = {
        model: settings?.model,
        prompt: String(prompt || '').trim(),
        n: 1,
        size: ratioSpec.imageSize,
        ...(settings?.quality ? { quality: settings.quality } : {}),
      };
      const out = await requestProviderImage({ body, aspectHint: ratioSpec.aspectHint, settings, signal, requestId });
      return save(out.bytes, { note: { id: bookId }, page: { id: 'novel-cover-art' }, kind: 'raw', mime: out.mime, width: out.width, height: out.height });
    },
    async importImage({ note, page, bytes, kind }) {
      const mime = detectMime(bytes);
      const image = await decodeImage(bytes);
      return save(bytes,{ note, page, kind, mime, width:image.width, height:image.height });
    },
    async uploadPageMedia({ note, page, bytes }) {
      if (!Buffer.isBuffer(bytes) || !bytes.length) fail('invalid-input', '请选择有效的图片文件。');
      if (bytes.length > 12 * 1024 * 1024) fail('image-too-large', '上传的本地图片不能超过 12 MB。');
      const mime = detectMime(bytes);
      const image = await decodeImage(bytes);
      return save(bytes, { note, page, kind: 'upload', mime, width: image.width, height: image.height });
    },
    async composePage({ note, page, rawAssetId, account, signal }) {
      signal?.throwIfAborted();
      if (isEditorialDesign(note) || isHybridDesign(note)) {
        const hybrid = isHybridDesign(note);
        let aiArtBytes = null;
        if (hybrid && (rawAssetId || page.rawAssetId)) {
          const raw = await getAsset(rawAssetId || page.rawAssetId);
          if (raw && raw.kind === 'raw' && raw.noteId === note.id && raw.pageId === page.id) {
            if (raw.generation?.mode === NATIVE_TEMPLATE) fail('image-mode-mismatch', '这张原图已包含整页文字，不能用于双层合成。请清掉旧图后重新生成无字主视觉。');
            aiArtBytes = Buffer.from(raw.data, 'base64');
            await decodeImage(aiArtBytes);
          }
        }
        let mediaBytes = null;
        let mediaBytesB = null;
        if (page.mediaAssetId) {
          const uploaded = await getAsset(page.mediaAssetId);
          if (uploaded && uploaded.kind === 'upload' && uploaded.noteId === note.id && uploaded.pageId === page.id) {
            mediaBytes = Buffer.from(uploaded.data, 'base64');
            await decodeImage(mediaBytes);
          }
        }
        if (page.mediaAssetIdB) {
          const uploadedB = await getAsset(page.mediaAssetIdB);
          if (uploadedB && uploadedB.kind === 'upload' && uploadedB.noteId === note.id && uploadedB.pageId === page.id) {
            mediaBytesB = Buffer.from(uploadedB.data, 'base64');
            await decodeImage(mediaBytesB);
          }
        }
        const brandMark = note.design?.brandMark || account?.signature || '';
        const output = await renderEditorialPage(note, page, { aiArtBytes, mediaBytes, mediaBytesB, brandMark });
        signal?.throwIfAborted();
        const fallbackDim = aspectDimensions(note.design?.aspectRatio);
        const outW = output.length >= 24 ? output.readUInt32BE(16) : fallbackDim.width;
        const outH = output.length >= 24 ? output.readUInt32BE(20) : fallbackDim.height;
        return save(output, { note, page, kind: 'composed', mime: 'image/png', width: outW, height: outH, generation: { mode: hybrid ? HYBRID_TEMPLATE : EDITORIAL_TEMPLATE, contentHash: editorialHash(note, page) } });
      }
      const raw = await getAsset(rawAssetId || page.rawAssetId);
      if (!raw || raw.kind !== 'raw' || raw.noteId !== note.id || raw.pageId !== page.id) fail('missing-assets', '这页还没有可用原始配图，请先生成图片再排版。');
      const bytes = Buffer.from(raw.data, 'base64');
      const image = await decodeImage(bytes);
      if (isNativeDesign(note)) {
        if (raw.generation?.mode !== NATIVE_TEMPLATE) fail('native-image-required', '这张旧配图没有整页设计。请先准备本页整页直出并在界面确认；不会自动重新生图。');
        if (raw.generation.contentHash !== nativeHash(note, page)) fail('image-text-stale', '文字、页序或设计已经变化，原图中的内容不再对应。请检查原图，再明确准备新的一次生成。');
        const isWeChat = note.platform === 'wechat';
        if (isWeChat) {
          if (image.width <= image.height || image.width < 1024 || image.height < 400) {
            fail('image-layout-review', '服务商返回的公众号配图不符合横版高清要求（需宽大于高且宽度 ≥ 1024）。原图已保留，未自动重新付费生成；请先检查任务原图。');
          }
          if (isWeChat) {
            const pageIdx = Math.max(0, note.pages?.findIndex(p => p.id === page.id) ?? 0);
            const isCover = pageIdx === 0;
            const wcRatio = resolveWeChatPageRatio(note, pageIdx);
            const ratio = image.width / image.height;
            const edgeFallback = resolveWeChatFigurePalette(note, pageIdx)?.bg || note.design?.palette?.[0] || '#F5F5F7';
            if (!isCover && wcRatio === '4:3') {
              const targetRatio = 4 / 3;
              if (ratio > 1.38) {
                const outH = image.height;
                const outW = Math.max(800, Math.round(outH * targetRatio));
                const canvas = containNativeCanvas(image, outW, outH, edgeFallback);
                signal?.throwIfAborted();
                return save(Buffer.from(await canvas.encode('png')), { note, page, kind: 'composed', mime: 'image/png', width: outW, height: outH, generation: raw.generation });
              }
              if (ratio < 1.28) {
                const outW = image.width;
                const outH = Math.max(400, Math.round(outW / targetRatio));
                const canvas = containNativeCanvas(image, outW, outH, edgeFallback);
                signal?.throwIfAborted();
                return save(Buffer.from(await canvas.encode('png')), { note, page, kind: 'composed', mime: 'image/png', width: outW, height: outH, generation: raw.generation });
              }
            } else {
              const targetRatio = isCover ? (wcRatio === '16:9' ? (16 / 9) : (900 / 383)) : (16 / 9);
              const minRatio = isCover ? (wcRatio === '16:9' ? 1.65 : 2.15) : 1.65;
              if (ratio < minRatio) {
                // Proportionally fit native full-page artwork with edge-matched padding so text/cards near borders are NEVER sliced off.
                const outW = image.width;
                const outH = Math.max(380, Math.round(outW / targetRatio));
                const canvas = containNativeCanvas(image, outW, outH, edgeFallback);
                signal?.throwIfAborted();
                return save(Buffer.from(await canvas.encode('png')), { note, page, kind: 'composed', mime: 'image/png', width: outW, height: outH, generation: raw.generation });
              }
            }
          }
          const canvas = createCanvas(image.width, image.height);
          canvas.getContext('2d').drawImage(image, 0, 0);
          signal?.throwIfAborted();
          return save(raw.mime === 'image/png' ? bytes : Buffer.from(await canvas.encode('png')), { note, page, kind: 'composed', mime: 'image/png', width: image.width, height: image.height, generation: raw.generation });
        }
        if (image.width >= image.height || image.width < 768 || image.height < 1024) fail('image-layout-review', '服务商返回的整页尺寸不符合竖版高清要求。原图已保留，未裁切、放大或重新付费生成；请先检查任务原图。');
        // PNG conversion only: source dimensions and every pixel are preserved.
        const canvas = createCanvas(image.width, image.height);
        canvas.getContext('2d').drawImage(image, 0, 0);
        signal?.throwIfAborted();
        return save(raw.mime === 'image/png' ? bytes : Buffer.from(await canvas.encode('png')), { note, page, kind: 'composed', mime: 'image/png', width: image.width, height: image.height, generation: raw.generation });
      }
      if (raw.generation?.mode === NATIVE_TEMPLATE) fail('image-mode-mismatch', '这张原图已包含整页文字，不能再叠加经典排版。请切回整页模式，或明确准备新的无字配图。');
      const font = chineseFont();
      const palette = note.design?.palette ?? [];
      const { ink, paper, accent } = renderPalette(palette);
      const cover = note.pages?.[0]?.id === page.id;
      if (note.platform === 'wechat') {
        const pageIdx = Math.max(0, note.pages?.findIndex(p => p.id === page.id) ?? 0);
        const wcRatio = resolveWeChatPageRatio(note, pageIdx);
        const w = cover ? (wcRatio === '16:9' ? 1600 : 1800) : (wcRatio === '4:3' ? 1440 : 1600);
        const h = cover ? (wcRatio === '16:9' ? 900 : 766) : (wcRatio === '4:3' ? 1080 : 900);
        const canvas = createCanvas(w, h), context = canvas.getContext('2d');
        context.fillStyle = paper; context.fillRect(0, 0, w, h);
        if (cover) {
          // 2.35:1 wide WeChat headline cover: full-bleed illustration with smooth left-to-right editorial gradient
          crop(context, image, Math.round(w * 0.36), 0, Math.round(w * 0.64), h);
          const grad = context.createLinearGradient(Math.round(w * 0.28), 0, Math.round(w * 0.64), 0);
          grad.addColorStop(0, paper); grad.addColorStop(0.55, paper + 'D8'); grad.addColorStop(1, paper + '00');
          context.fillStyle = grad; context.fillRect(0, 0, Math.round(w * 0.7), h);
          context.fillStyle = accent; context.fillRect(88, 124, 96, 9);
          const head = fitText(context, page.heading || note.title, { x: 88, y: 162, width: Math.round(w * 0.54), maxLines: 3, maxSize: 82, minSize: 48, weight: '700', font, fill: ink, gap: 1.2 });
          if (page.copy) fitText(context, page.copy, { x: 88, y: head.bottom + 30, width: Math.round(w * 0.52), maxLines: 4, maxSize: 34, minSize: 24, font, fill: ink, gap: 1.48, maxHeight: h - head.bottom - 120 });
          const mark = note.design?.brandMark || account?.signature || note.author || '微信公众号 · 深度专栏';
          context.fillStyle = ink; context.globalAlpha = 0.65; context.font = `500 24px ${font}`; context.fillText(mark, 88, h - 76); context.globalAlpha = 1;
        } else {
          // 16:9 wide WeChat inline figure: left framed illustration + right structured copy
          const picW = Math.round(w * 0.42);
          context.save(); context.beginPath(); context.roundRect(56, 56, picW, h - 112, 28); context.clip();
          crop(context, image, 56, 56, picW, h - 112); context.restore();
          const tx = picW + 108, tw = w - tx - 72;
          context.fillStyle = accent; context.fillRect(tx, 96, 76, 8);
          const head = fitText(context, page.heading || note.title, { x: tx, y: 128, width: tw, maxLines: 3, maxSize: 60, minSize: 36, weight: '700', font, fill: ink, gap: 1.22 });
          fitText(context, page.copy || '', { x: tx, y: head.bottom + 28, width: tw, maxLines: 14, maxSize: 32, minSize: 22, font, fill: ink, gap: 1.48, maxHeight: h - head.bottom - 130 });
          const idx = Math.max(0, note.pages?.findIndex(item => item.id === page.id) ?? 0);
          context.fillStyle = ink; context.globalAlpha = 0.5; context.font = `400 22px ${font}`;
          context.fillText(`FIG ${String(idx).padStart(2, '0')} / ${String(Math.max(1, (note.pages?.length || 1) - 1)).padStart(2, '0')}`, tx, h - 74); context.globalAlpha = 1;
        }
        signal?.throwIfAborted();
        return save(Buffer.from(await canvas.encode('png')), { note, page, kind: 'composed', mime: 'image/png', width: w, height: h });
      }
      const canvas = createCanvas(WIDTH, HEIGHT), context = canvas.getContext('2d');
      const requested = String(page.template || note.design?.template || '').toLowerCase();
      const template = requested.includes('compar') ? 'comparison' : requested.includes('step') ? 'steps' : requested.includes('card') ? 'cards' : cover || requested === 'cover' ? 'cover' : 'editorial';
      context.fillStyle = paper; context.fillRect(0, 0, WIDTH, HEIGHT);
      const pictureHeight = template === 'cover' ? 900 : ['steps', 'comparison'].includes(template) ? 500 : 720;
      if (template === 'cards') {
        context.save(); context.beginPath(); context.roundRect(64, 60, WIDTH - 128, pictureHeight - 64, 36); context.clip(); crop(context, image, 64, 60, WIDTH - 128, pictureHeight - 64); context.restore();
      } else {
        crop(context, image, 0, 0, WIDTH, pictureHeight);
        const gradient = context.createLinearGradient(0, pictureHeight - 160, 0, pictureHeight + 30);
        gradient.addColorStop(0, paper + '00'); gradient.addColorStop(1, paper);
        context.fillStyle = gradient; context.fillRect(0, pictureHeight - 160, WIDTH, 210);
      }
      context.fillStyle = ink; context.fillRect(72, 70, 8, 42);
      context.font = `600 25px ${font}`; context.textBaseline = 'top'; context.fillText(cover ? '灵感 · 观点 · 分享' : '一页一个重点', 100, 78);
      const top = template === 'cover' ? 880 : pictureHeight + 25;
      context.fillStyle = accent; context.fillRect(74, top, 82, 8);
      const title = fitText(context, page.heading || note.title, { x: 72, y: top + 34, width: WIDTH - 144, maxLines: template === 'cover' ? 4 : 3, maxSize: template === 'cover' ? 96 : 76, minSize: template === 'cover' ? 58 : 48, weight: '700', font, fill: ink, gap: 1.18 });
      const y = title.bottom + 34, maxHeight = HEIGHT - 150 - y;
      const bodyStyle = { x: 76, y, width: WIDTH - 152, maxLines: 100, maxHeight, maxSize: 40, minSize: 34, font, fill: ink, gap: 1.48 };
      if (template === 'comparison' && String(page.copy).includes('\n')) {
        const paragraphs = String(page.copy).split('\n'), middle = Math.ceil(paragraphs.length / 2);
        context.fillStyle = ink + '0D'; context.fillRect(64, y - 12, (WIDTH - 160) / 2, maxHeight + 24); context.fillRect(WIDTH / 2 + 16, y - 12, (WIDTH - 160) / 2, maxHeight + 24);
        fitText(context, paragraphs.slice(0, middle).join('\n'), { ...bodyStyle, x: 84, width: (WIDTH - 240) / 2, maxSize: 38 });
        fitText(context, paragraphs.slice(middle).join('\n'), { ...bodyStyle, x: WIDTH / 2 + 36, width: (WIDTH - 240) / 2, maxSize: 38 });
      } else if (template === 'steps') {
        const paragraphs = String(page.copy).split('\n').filter(Boolean);
        let offset = y;
        for (const paragraph of paragraphs) {
          context.fillStyle = accent; context.fillRect(76, offset + 10, 8, 28);
          const block = fitText(context, paragraph, { ...bodyStyle, x: 108, y: offset, width: WIDTH - 188, maxSize: 36, maxHeight: HEIGHT - 150 - offset });
          offset = block.bottom + 22;
        }
      } else fitText(context, page.copy, bodyStyle);
      context.fillStyle = ink; context.globalAlpha = 0.3; context.fillRect(76, HEIGHT - 102, WIDTH - 152, 1); context.globalAlpha = 1;
      context.font = `400 22px ${font}`;
      const index = Math.max(0, note.pages?.findIndex(item => item.id === page.id) ?? 0);
      context.fillText(String(index + 1).padStart(2, '0') + ' / ' + String(note.pages?.length || 1).padStart(2, '0'), 76, HEIGHT - 78);
      signal?.throwIfAborted();
      const output = await canvas.encode('png');
      return save(Buffer.from(output), { note, page, kind: 'composed', mime: 'image/png', width: WIDTH, height: HEIGHT });
    },
    async exportZip({ note }) {
      const isWeChat = note.platform === 'wechat';
      if (!note.pages?.length && !isWeChat) fail('missing-assets', '请先生成并排版图文。');
      const files = {}, manifest = { title: note.title, platform: note.platform, ...(note.digest ? { digest: note.digest } : {}), ...(note.author ? { author: note.author } : {}), exportedAt: new Date().toISOString(), pages: [] };
      const imageUrls = {};
      for (let index = 0; index < (note.pages || []).length; index++) {
        const page = note.pages[index], asset = await getAsset(page.assetId);
        if (!asset || asset.kind !== 'composed' || asset.noteId !== note.id || asset.pageId !== page.id) fail('missing-assets', `第 ${index + 1} 页尚未完成排版，无法导出整套成品。`);
        const filename = isWeChat
          ? (index === 0 ? '01-cover-235x1.png' : `${String(index + 1).padStart(2, '0')}-figure.png`)
          : `${String(index + 1).padStart(2, '0')}-${index === 0 ? 'cover' : 'page'}.png`;
        files[filename] = [Buffer.from(asset.data, 'base64'), { level: 0 }];
        imageUrls[page.id] = filename;
        const mode = isEditorialDesign(note) ? EDITORIAL_TEMPLATE : isHybridDesign(note) ? HYBRID_TEMPLATE : isNativeDesign(note) ? NATIVE_TEMPLATE : undefined;
        const hash = (mode === EDITORIAL_TEMPLATE || mode === HYBRID_TEMPLATE) ? editorialHash(note, page) : mode === NATIVE_TEMPLATE ? nativeHash(note, page) : undefined;
        if (asset.generation?.mode !== mode || asset.generation?.contentHash !== hash) fail('image-text-stale', '有整页成图与当前文字或设计不匹配，已停止导出。');
        manifest.pages.push({ file: filename, heading: page.heading, copy: page.copy, width: asset.width, height: asset.height, mode: asset.generation?.mode || 'classic' });
      }
      if (manifest.pages.length && manifest.pages.every(page => page.width === manifest.pages[0].width && page.height === manifest.pages[0].height)) { manifest.width = manifest.pages[0].width; manifest.height = manifest.pages[0].height; }
      if (isWeChat) {
        const ops = buildWeChatOpsKit(note);
        files['公众号排版.html'] = strToU8(renderWeChatStandaloneDoc(note, { imageUrls }));
        files['公众号片段-可直接粘贴.html'] = strToU8(renderWeChatArticleHtml(note, { imageUrls, includeTitleHeader: false, includeDigestBox: false }));
        files['article.md'] = strToU8(`---\ntitle: ${JSON.stringify(note.title || '')}\nplatform: "wechat"\n${note.author ? `author: ${JSON.stringify(note.author)}\n` : ''}${note.digest ? `digest: ${JSON.stringify(note.digest)}\n` : ''}---\n\n# ${note.title || '未命名文章'}\n\n${note.body || ''}\n`);
        files['标题与摘要.txt'] = strToU8([`标题：${note.title || ''}`, note.author ? `作者：${note.author}` : '', `摘要：${note.digest || ''}`, (note.topics ?? []).length ? `合集标签：${note.topics.map(t => '#' + t.replace(/^#+/, '')).join(' ')}` : ''].filter(Boolean).join('\n\n'));
        files['朋友圈转发文案.txt'] = strToU8(ops.moments.map((m, idx) => `【方案 ${idx + 1}】\n${m.text}`).join('\n\n---\n\n'));
      } else {
        files['标题.txt'] = strToU8(note.title || '');
        files['正文.txt'] = strToU8(note.body || '');
        files['话题.txt'] = strToU8((note.topics ?? []).map(item => '#' + item.replace(/^#+/, '')).join(' '));
        files['发布文案.txt'] = strToU8([note.title, note.body, (note.topics ?? []).map(item => '#' + item.replace(/^#+/, '')).join(' ')].filter(Boolean).join('\n\n'));
      }
      files['manifest.json'] = strToU8(JSON.stringify(manifest, null, 2));
      return zipSync(files, { level: 6 });
    },
    async exportBatchZip({ notes }) {
      if (!Array.isArray(notes) || !notes.length) fail('invalid-input', '请至少选择 1 篇作品导出合集包。');
      const files = {};
      const seriesManifest = { exportedAt: new Date().toISOString(), count: notes.length, notes: [] };
      const readmeLines = [`自媒体创作合集包（共 ${notes.length} 篇）`, `导出时间：${seriesManifest.exportedAt}`, ''];
      for (let i = 0; i < notes.length; i++) {
        const note = notes[i];
        const isWeChat = note.platform === 'wechat';
        const safeName = String(note.title || 'untitled').replace(/[\\/:*?"<>|\r\n]+/g, ' ').trim().slice(0, 28) || 'untitled';
        const folder = `${String(i + 1).padStart(2, '0')}-${safeName}`;
        const noteManifest = { id: note.id, platform: note.platform, title: note.title, status: note.status, scheduledAt: note.scheduledAt || '', folder, pages: [] };
        const imageUrls = {};
        for (let pIdx = 0; pIdx < (note.pages || []).length; pIdx++) {
          const page = note.pages[pIdx];
          const asset = page.assetId ? await getAsset(page.assetId) : null;
          const filename = isWeChat
            ? (pIdx === 0 ? '01-cover-235x1.png' : `${String(pIdx + 1).padStart(2, '0')}-figure.png`)
            : `${String(pIdx + 1).padStart(2, '0')}-${pIdx === 0 ? 'cover' : 'page'}.png`;
          if (asset && asset.kind === 'composed' && asset.noteId === note.id && asset.pageId === page.id) {
            files[`${folder}/${filename}`] = [Buffer.from(asset.data, 'base64'), { level: 0 }];
            imageUrls[page.id] = filename;
            noteManifest.pages.push({ file: filename, heading: page.heading, copy: page.copy, width: asset.width, height: asset.height, ready: true });
          } else {
            noteManifest.pages.push({ file: null, heading: page.heading, copy: page.copy, ready: false });
          }
        }
        const tagsStr = (note.topics ?? []).map(item => '#' + String(item).replace(/^#+/, '')).join(' ');
        files[`${folder}/标题.txt`] = strToU8(note.title || '');
        files[`${folder}/正文.txt`] = strToU8(note.body || '');
        files[`${folder}/话题.txt`] = strToU8(tagsStr);
        files[`${folder}/发布文案.txt`] = strToU8([note.title, note.digest ? `摘要：${note.digest}` : '', note.body, tagsStr].filter(Boolean).join('\n\n'));
        if (isWeChat) {
          files[`${folder}/公众号排版.html`] = strToU8(renderWeChatStandaloneDoc(note, { imageUrls }));
        }
        files[`${folder}/manifest.json`] = strToU8(JSON.stringify(noteManifest, null, 2));
        const readyImgs = noteManifest.pages.filter(p => p.ready).length;
        seriesManifest.notes.push({ folder, id: note.id, platform: note.platform, title: note.title, status: note.status, scheduledAt: note.scheduledAt || '', pageCount: noteManifest.pages.length, readyImages: readyImgs });
        readmeLines.push(`${String(i + 1).padStart(2, '0')}. [${isWeChat ? '公众号' : '小红书'}] ${note.title || '未命名'} [${note.status}${note.scheduledAt ? ' · ' + note.scheduledAt : ''}] — 配图 ${readyImgs}/${noteManifest.pages.length} 张`);
      }
      files['README.txt'] = strToU8(readmeLines.join('\n'));
      files['series-manifest.json'] = strToU8(JSON.stringify(seriesManifest, null, 2));
      return zipSync(files, { level: 6 });
    },
    async assetResponse(id) {
      if (typeof id !== 'string' || !/^[\w-]{1,100}$/.test(id)) return new Response('Invalid asset id', { status: 400 });
      const asset = await getAsset(id);
      if (!asset) return new Response('Asset not found', { status: 404 });
      return new Response(Buffer.from(asset.data, 'base64'), { headers: { 'Content-Type': asset.mime, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' } });
    },
    async stylePreviewResponse(id) {
      if (typeof id !== 'string' || !/^[a-z0-9-]{2,40}$/.test(id)) return new Response('Invalid style id', { status: 400 });
      try {
        const bytes = await readFile(new URL(`./style-previews/${id}.jpg`, import.meta.url));
        return new Response(bytes, { headers: { 'Content-Type': 'image/jpeg', 'Cache-Control': 'public, max-age=86400', 'X-Content-Type-Options': 'nosniff' } });
      } catch {
        return new Response('Style preview not found', { status: 404 });
      }
    },
  };
}
