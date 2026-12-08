// Safe, honest article URL fetcher & structured Chinese/English content extractor
// for WeChat Official Account reference writing. Never bypasses CAPTCHAs or login walls.
import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';

const MAX_HTML_BYTES = 12 * 1024 * 1024; // 12 MiB
const MAX_OEMBED_BYTES = 1024 * 1024; // 1 MiB
const MAX_CONTENT_CHARS = 14000;

function fail(code, message) {
  throw Object.assign(new Error(message), { code });
}

function isPrivateIpAddress(ip) {
  const host = String(ip || '').trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (!host) return true;
  if (host === '::' || host === '::1' || host === '0:0:0:0:0:0:0:0' || host === '0:0:0:0:0:0:0:1') return true;
  if (host.startsWith('::ffff:')) {
    const tail = host.slice(7);
    if (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(tail)) return isPrivateIpAddress(tail);
    return true;
  }
  if (/^fe[89ab][0-9a-f]:/i.test(host) || /^f[cd][0-9a-f]{2}:/i.test(host)) return true;
  const ipv4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
  if (ipv4) {
    const [a, b] = [Number(ipv4[1]), Number(ipv4[2])];
    if (a === 127 || a === 10 || a === 0) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
  }
  return false;
}

function isPrivateOrLocalHost(hostname) {
  const host = String(hostname || '').trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (!host) return true;
  if (host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal')) return true;
  return isPrivateIpAddress(host);
}

async function assertPublicHost(parsed, { allowPrivate = false, checkDns = false } = {}) {
  if (allowPrivate) return;
  const host = String(parsed?.hostname || '').trim().replace(/^\[|\]$/g, '');
  if (isPrivateOrLocalHost(host)) {
    fail('private-reference-url', '出于安全边界限制，无法抓取本地或内网地址，请粘贴公网文章链接或直接粘贴原文。');
  }
  if (checkDns && !isIP(host)) {
    let addresses;
    try {
      addresses = await lookup(host, { all: true });
    } catch {
      return;
    }
    if (!addresses?.length || addresses.some(a => isPrivateIpAddress(a.address))) {
      fail('private-reference-url', '目标域名解析到了本地或内网 IP，已按安全策略拒绝访问。');
    }
  }
}

async function readBoundedBytes(response, maxBytes, tooLargeCode = 'reference-too-large', tooLargeMsg = '') {
  const limitMsg = tooLargeMsg || `目标页面体积超过 ${Math.max(1, Math.round(maxBytes / (1024 * 1024)))} MiB 读取上限，建议复制正文后使用「手动粘贴原文」。`;
  const cl = Number(response?.headers?.get?.('content-length'));
  if (Number.isFinite(cl) && cl > maxBytes) {
    try { await response.body?.cancel?.(); } catch {}
    fail(tooLargeCode, limitMsg);
  }
  const reader = response?.body?.getReader?.();
  if (!reader) {
    let buf;
    if (typeof response?.arrayBuffer === 'function') {
      buf = Buffer.from(await response.arrayBuffer());
    } else if (typeof response?.text === 'function') {
      buf = Buffer.from(await response.text(), 'utf8');
    } else if (typeof response?.json === 'function') {
      buf = Buffer.from(JSON.stringify(await response.json()), 'utf8');
    } else {
      fail(tooLargeCode, limitMsg);
    }
    if (buf.byteLength > maxBytes) fail(tooLargeCode, limitMsg);
    return buf;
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
        fail(tooLargeCode, limitMsg);
      }
      chunks.push(Buffer.from(value));
    }
  } finally {
    try { reader.releaseLock(); } catch {}
  }
  return Buffer.concat(chunks);
}

async function readBoundedHtmlBytes(response, maxBytes) {
  const reader = response?.body?.getReader?.();
  if (!reader) {
    let buf;
    if (typeof response?.arrayBuffer === 'function') {
      buf = Buffer.from(await response.arrayBuffer());
    } else if (typeof response?.text === 'function') {
      buf = Buffer.from(await response.text(), 'utf8');
    } else if (typeof response?.json === 'function') {
      buf = Buffer.from(JSON.stringify(await response.json()), 'utf8');
    } else {
      fail('reference-network-error', '无法读取目标网页响应内容，请检查链接或使用「手动粘贴原文」。');
    }
    if (buf.byteLength > maxBytes) {
      return { buf: buf.subarray(0, maxBytes), truncated: true };
    }
    return { buf, truncated: false };
  }
  const chunks = [];
  let size = 0;
  let truncated = false;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value || value.byteLength === 0) continue;
      const remaining = maxBytes - size;
      if (value.byteLength > remaining) {
        if (remaining > 0) {
          chunks.push(Buffer.from(value.subarray(0, remaining)));
          size += remaining;
        }
        truncated = true;
        try { await reader.cancel(); } catch {}
        break;
      }
      chunks.push(Buffer.from(value));
      size += value.byteLength;
    }
  } finally {
    try { reader.releaseLock(); } catch {}
  }
  return { buf: Buffer.concat(chunks), truncated };
}

function decodeTextBuffer(buf, contentType = '') {
  const headerCharset = /charset\s*=\s*["']?([a-z0-9_-]+)/i.exec(String(contentType || ''))?.[1]?.toLowerCase();
  let charset = headerCharset;
  if (!charset) {
    const headLatin = buf.subarray(0, 4096).toString('latin1');
    charset = /<meta[^>]+charset\s*=\s*["']?\s*([a-z0-9_-]+)/i.exec(headLatin)?.[1]?.toLowerCase()
      || /<meta[^>]+content=["'][^"']*charset\s*=\s*([a-z0-9_-]+)/i.exec(headLatin)?.[1]?.toLowerCase();
  }
  if (charset && ['gbk', 'gb2312', 'gb18030'].includes(charset)) {
    try { return new TextDecoder('gb18030').decode(buf); } catch {}
  }
  if (charset && charset !== 'utf-8' && charset !== 'utf8') {
    try { return new TextDecoder(charset).decode(buf); } catch {}
  }
  return buf.toString('utf8');
}

export function validateReferenceUrl(rawUrl, { allowPrivate = false } = {}) {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed || trimmed.length > 2048 || /[\u0000-\u001f\u007f]/.test(trimmed)) {
    fail('invalid-reference-url', '请输入有效的文章链接（以 http:// 或 https:// 开头）。');
  }
  let parsed;
  try { parsed = new URL(trimmed); } catch {
    fail('invalid-reference-url', '链接格式无效，请粘贴完整的文章网址（如 https://mp.weixin.qq.com/s/...）。');
  }
  if (!['http:', 'https:'].includes(parsed.protocol) || parsed.username || parsed.password) {
    fail('invalid-reference-url', '仅支持公开的 HTTP/HTTPS 文章链接，不支持内嵌账号密码。');
  }
  if (!allowPrivate && isPrivateOrLocalHost(parsed.hostname)) {
    fail('private-reference-url', '出于安全边界限制，无法抓取本地或内网地址，请粘贴公网文章链接或直接粘贴原文。');
  }
  return parsed;
}

export function decodeHtmlEntities(input = '') {
  const named = {
    nbsp: ' ', amp: '&', lt: '<', gt: '>', quot: '"', apos: "'",
    mdash: '—', ndash: '–', hellip: '…', lsquo: '‘', rsquo: '’',
    ldquo: '“', rdquo: '”', middot: '·', copy: '©', bull: '•',
  };
  return String(input || '').replace(/&(#x[0-9a-fA-F]+|#\d+|[a-zA-Z]+);/g, (full, body) => {
    if (body.startsWith('#x') || body.startsWith('#X')) {
      const code = parseInt(body.slice(2), 16);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff && (code < 0xd800 || code > 0xdfff)
        ? String.fromCodePoint(code) : full;
    }
    if (body.startsWith('#')) {
      const code = parseInt(body.slice(1), 10);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff && (code < 0xd800 || code > 0xdfff)
        ? String.fromCodePoint(code) : full;
    }
    return Object.hasOwn(named, body) ? named[body] : (Object.hasOwn(named, body.toLowerCase()) ? named[body.toLowerCase()] : full);
  });
}

function matchMeta(html, attrNames) {
  for (const name of attrNames) {
    const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const r1 = new RegExp(`<meta[^>]+(?:property|name)=["']${escaped}["'][^>]+content=(?:"([^"]*)"|'([^']*)')[^>]*>`, 'i');
    const m1 = r1.exec(html);
    const v1 = (m1?.[1] ?? m1?.[2] ?? '').trim();
    if (v1) return decodeHtmlEntities(v1);
    const r2 = new RegExp(`<meta[^>]+content=(?:"([^"]*)"|'([^']*)')[^>]+(?:property|name)=["']${escaped}["'][^>]*>`, 'i');
    const m2 = r2.exec(html);
    const v2 = (m2?.[1] ?? m2?.[2] ?? '').trim();
    if (v2) return decodeHtmlEntities(v2);
  }
  return '';
}

function extractElementInnerByIdOrClass(html, patterns, { allowUnclosed = false } = {}) {
  for (const pat of patterns) {
    const openMatch = pat.exec(html);
    if (!openMatch) continue;
    const tagMatch = /^<([a-z0-9]+)/i.exec(openMatch[0]);
    if (!tagMatch) continue;
    const tag = tagMatch[1].toLowerCase();
    const startIdx = openMatch.index + openMatch[0].length;
    const tagRe = new RegExp(`<(\\/)?${tag}\\b[^>]*>`, 'gi');
    tagRe.lastIndex = startIdx;
    let depth = 1;
    let m;
    while ((m = tagRe.exec(html)) !== null) {
      if (m[1]) depth--;
      else if (!m[0].endsWith('/>')) depth++;
      if (depth === 0) return html.slice(startIdx, m.index);
    }
    if (allowUnclosed && depth > 0) return html.slice(startIdx);
  }
  return '';
}

function stripTagsToStructuredText(fragment) {
  let clean = String(fragment || '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<!--[\s\S]*$/g, '')
    .replace(/<(script|style|noscript|svg|iframe|form|button|nav|footer|aside)\b[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<(script|style|noscript|svg|iframe)\b[\s\S]*$/i, ' ')
    .replace(/<h([1-3])\b[^>]*>([\s\S]*?)<\/h\1>/gi, (_, _lvl, inner) => `\n\n## ${inner.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()}\n\n`)
    .replace(/<blockquote\b[^>]*>([\s\S]*?)<\/blockquote>/gi, (_, inner) => {
      const txt = inner.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
      return txt ? `\n\n> ${txt}\n\n` : '\n\n';
    })
    .replace(/<li\b[^>]*>([\s\S]*?)<\/li>/gi, (_, inner) => {
      const txt = inner.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
      return txt ? `\n- ${txt}\n` : '\n';
    })
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(?:p|div|section|article|tr|h[4-6]|pre|ul|ol)>/gi, '\n\n')
    .replace(/<[^>]+>/g, '');

  clean = decodeHtmlEntities(clean)
    .replace(/\u00a0/g, ' ')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n[ \t]+/g, '\n')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  // Deduplicate immediate repeated empty headings or tiny UI crumbs
  const lines = clean.split('\n').map(l => l.trim()).filter((line, idx, arr) => {
    if (!line) return idx > 0 && arr[idx - 1] !== '';
    if (/^(?:##\s*)$/.test(line)) return false;
    return true;
  });
  return lines.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

function looksLikeCaptchaOrBlock(html, text) {
  const sample = (String(html || '').slice(0, 12000) + '\n' + String(text || '').slice(0, 1500)).toLowerCase();
  if (/wappoc_appmsgcaptcha|环境异常.*完成验证|请完成安全验证|verify you are human|cf-turnstile|g-recaptcha|hcaptcha|just a moment\.\.\./i.test(sample)) {
    return true;
  }
  return false;
}

export function extractArticleFromHtml(html, urlString, { truncated = false } = {}) {
  const rawHtml = String(html || '');
  const parsedUrl = new URL(urlString);
  const domain = parsedUrl.hostname.replace(/^www\./i, '');
  const headSlice = /<head\b[^>]*>[\s\S]*?<\/head>/i.exec(rawHtml.slice(0, 524288))?.[0] || rawHtml.slice(0, 262144);

  // Extract metadata (WeChat mp.weixin.qq.com specific + OpenGraph + standard HTML)
  const wechatTitle = /<h1[^>]+id=["']activity-name["'][^>]*>([\s\S]*?)<\/h1>/i.exec(rawHtml)?.[1]?.replace(/<[^>]+>/g, '').trim()
    || /var\s+msg_title\s*=\s*['"]([^'"]+)['"]/i.exec(rawHtml)?.[1]?.trim()
    || '';
  const ogTitle = matchMeta(headSlice, ['og:title', 'twitter:title']);
  const h1Title = /<h1\b[^>]*>([\s\S]*?)<\/h1>/i.exec(rawHtml)?.[1]?.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim() || '';
  const tagTitle = /<title\b[^>]*>([\s\S]*?)<\/title>/i.exec(headSlice)?.[1]?.replace(/\s+/g, ' ').trim() || '';
  const title = decodeHtmlEntities(wechatTitle || ogTitle || h1Title || tagTitle || domain).replace(/\s+/g, ' ').trim().slice(0, 160);

  const wechatAuthor = /<a[^>]+id=["']js_name["'][^>]*>([\s\S]*?)<\/a>/i.exec(rawHtml)?.[1]?.replace(/<[^>]+>/g, '').trim()
    || /var\s+nickname\s*=\s*htmlDecode\(["']([^"']+)["']\)/i.exec(rawHtml)?.[1]?.trim()
    || '';
  const author = decodeHtmlEntities(wechatAuthor || matchMeta(headSlice, ['author', 'article:author', 'og:article:author'])).replace(/\s+/g, ' ').trim().slice(0, 80);
  const siteName = decodeHtmlEntities(matchMeta(headSlice, ['og:site_name']) || (domain === 'mp.weixin.qq.com' ? '微信公众号' : domain)).slice(0, 80);
  const metaDesc = matchMeta(headSlice, ['og:description', 'description', 'twitter:description']).slice(0, 260);

  // Extract main article body container in priority order
  const primaryFragment = extractElementInnerByIdOrClass(rawHtml, [
    /<div\b[^>]*id=["']js_content["'][^>]*>/i,
    /<article\b[^>]*>/i,
    /<main\b[^>]*>/i,
    /<div\b[^>]*class=["'][^"']*(?:rich_media_content|Post-RichText|markdown-body|article-content|post-content|entry-content|content-body)[^"']*["'][^>]*>/i,
  ], { allowUnclosed: truncated });
  const bodyOpenMatch = !primaryFragment ? /<body\b[^>]*>/i.exec(rawHtml) : null;
  const bodySliceFromOpen = bodyOpenMatch
    ? (() => {
        const afterOpen = rawHtml.slice(bodyOpenMatch.index + bodyOpenMatch[0].length);
        const closeIdx = afterOpen.search(/<\/body>/i);
        return closeIdx >= 0 ? afterOpen.slice(0, closeIdx) : (truncated ? afterOpen : rawHtml);
      })()
    : rawHtml;
  const bodyFragment = primaryFragment || bodySliceFromOpen;
  const rawText = stripTagsToStructuredText(bodyFragment);

  if (looksLikeCaptchaOrBlock(rawHtml, rawText) && Array.from(rawText).length < 400) {
    fail('reference-blocked-or-captcha', '该网站触发了反爬验证或需要登录后查看，本工具遵循安全规范不会绕过验证码。请复制文章正文后点击下方「手动粘贴原文」继续创作。');
  }

  const chars = Array.from(rawText);
  const content = chars.length > MAX_CONTENT_CHARS ? chars.slice(0, MAX_CONTENT_CHARS).join('') + '\n…' : rawText;
  if (Array.from(content).length < 40) {
    if (truncated) {
      fail('reference-too-large', '目标页面体积超过 12 MiB 读取上限且前段未能提取到有效正文，建议复制正文后使用「手动粘贴原文」。');
    }
    fail('reference-empty-content', '未能从该链接提取到足够的正文内容（可能是纯客户端渲染或需登录页面）。建议复制正文后使用「手动粘贴原文」。');
  }

  const headings = [...content.matchAll(/^##\s+(.+)$/gm)]
    .map(m => m[1].trim())
    .filter(h => h.length >= 2 && h.length <= 60)
    .slice(0, 8);

  const firstPara = content
    .split(/\n{2,}/)
    .map(p => p.replace(/^##\s+|^>\s+|^-\s+/, '').trim())
    .find(p => Array.from(p).length >= 24) || content.slice(0, 140);
  const excerpt = (metaDesc || firstPara).slice(0, 180);

  return {
    url: parsedUrl.toString(),
    domain,
    title,
    author,
    siteName,
    excerpt,
    headings,
    content,
    charCount: Array.from(content).length,
    fetchedAt: new Date().toISOString(),
  };
}

function parseTwitterStatusUrl(parsed) {
  const host = parsed.hostname.toLowerCase().replace(/^(?:www\.|mobile\.)/, '');
  if (host !== 'x.com' && host !== 'twitter.com') return null;
  const m = /^\/([A-Za-z0-9_]{1,30})\/status(?:es)?\/(\d{5,30})/.exec(parsed.pathname);
  if (!m) return null;
  return { handle: m[1], id: m[2], canonicalUrl: `https://x.com/${m[1]}/status/${m[2]}` };
}

export async function fetchArticleReference(rawUrl, { fetchImpl = fetch, signal, timeoutMs = 25000, allowPrivate = false } = {}) {
  const parsed = validateReferenceUrl(rawUrl, { allowPrivate });
  const checkDns = fetchImpl === fetch;
  await assertPublicHost(parsed, { allowPrivate, checkDns });
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(new Error('文章抓取超时，请检查链接或稍后重试')), timeoutMs);
  timer.unref?.();
  const combined = signal ? AbortSignal.any([signal, controller.signal]) : controller.signal;
  try {
    // Official documented X/Twitter oEmbed endpoint for public posts (no auth, no bypass).
    const xPost = parseTwitterStatusUrl(parsed);
    if (xPost) {
      const oembedUrl = `https://publish.twitter.com/oembed?url=${encodeURIComponent(xPost.canonicalUrl)}&omit_script=true`;
      const oRes = await fetchImpl(oembedUrl, {
        method: 'GET',
        redirect: 'manual',
        headers: { accept: 'application/json' },
        signal: combined,
      });
      if (oRes.status === 401 || oRes.status === 403 || oRes.status === 404 || oRes.status === 429) {
        fail('reference-blocked-or-captcha', '该 X (Twitter) 帖子暂无法通过公开接口直接读取（可能受限、需登录或为受保护账号）。请复制帖子正文后点击下方「手动粘贴原文」继续创作。');
      }
      if (!oRes.ok) {
        fail('reference-http-error', `无法读取该 X (Twitter) 帖子（HTTP ${oRes.status}），请复制正文后改用「手动粘贴原文」。`);
      }
      const oBuf = await readBoundedBytes(oRes, MAX_OEMBED_BYTES, 'reference-too-large', 'X 帖子接口返回体积过大。');
      const data = JSON.parse(oBuf.toString('utf8'));
      const rawHtml = String(data?.html || '');
      const pMatch = /<p\b[^>]*>([\s\S]*?)<\/p>/i.exec(rawHtml);
      const bodySource = pMatch ? pMatch[1] : rawHtml;
      const bodyText = decodeHtmlEntities(
        bodySource
          .replace(/<br\s*\/?>/gi, '\n')
          .replace(/<a\b[^>]*>([\s\S]*?)<\/a>/gi, '$1')
          .replace(/<[^>]+>/g, ''),
      ).replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
      if (Array.from(bodyText).length < 10) {
        fail('reference-empty-content', '该 X (Twitter) 帖子未包含可提取的正文文本（可能是纯图/视频或站内长文 X Article）。请复制正文后使用「手动粘贴原文」。');
      }
      const author = String(data?.author_name || `@${xPost.handle}`).trim();
      const firstLine = bodyText.split('\n').find(l => l.trim()) || bodyText;
      const title = `${author}：${firstLine.slice(0, 64)}`;
      const content = `【X (Twitter) 原贴】${author} (@${xPost.handle})\n原链接：${xPost.canonicalUrl}\n\n${bodyText}`.slice(0, MAX_CONTENT_CHARS);
      return {
        url: xPost.canonicalUrl,
        domain: 'x.com',
        title,
        author: `${author} (@${xPost.handle})`,
        siteName: 'X (Twitter)',
        excerpt: bodyText.replace(/\s+/g, ' ').slice(0, 180),
        headings: [],
        content,
        charCount: Array.from(bodyText).length,
        fetchedAt: new Date().toISOString(),
      };
    }

    let currentUrl = parsed;
    let response = null;
    for (let hop = 0; hop <= 5; hop++) {
      await assertPublicHost(currentUrl, { allowPrivate, checkDns });
      response = await fetchImpl(currentUrl.toString(), {
        method: 'GET',
        redirect: 'manual',
        headers: {
          'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
          'accept': 'text/html,application/xhtml+xml,text/plain;q=0.9,*/*;q=0.8',
          'accept-language': 'zh-CN,zh;q=0.9,en;q=0.8',
        },
        signal: combined,
      });
      if ([301, 302, 303, 307, 308].includes(response.status)) {
        const loc = response.headers?.get?.('location');
        try { await response.body?.cancel?.(); } catch {}
        if (!loc || hop === 5) fail('reference-http-error', '文章链接重定向次数过多或目标地址缺失，请粘贴最终直达网址。');
        currentUrl = validateReferenceUrl(new URL(loc, currentUrl).toString(), { allowPrivate });
        continue;
      }
      break;
    }
    if (response.status === 401 || response.status === 403 || response.status === 429) {
      fail('reference-blocked-or-captcha', `目标站点拒绝直接读取（HTTP ${response.status}，可能需要登录或验证）。请复制文章内容后使用「手动粘贴原文」继续创作。`);
    }
    if (!response.ok) {
      fail('reference-http-error', `无法读取该文章链接（HTTP ${response.status}），请确认链接有效或改用「手动粘贴原文」。`);
    }
    const contentType = String(response.headers?.get?.('content-type') || '').toLowerCase();
    if (contentType && !/(text\/html|application\/xhtml|text\/plain|text\/markdown)/.test(contentType)) {
      fail('reference-unsupported-type', '该链接指向非网页文本资源（如图片或二进制文件），请粘贴文章网页链接。');
    }
    const { buf, truncated } = await readBoundedHtmlBytes(response, MAX_HTML_BYTES);
    const rawText = decodeTextBuffer(buf, contentType);
    if (contentType.includes('text/plain') || contentType.includes('text/markdown')) {
      const cleaned = rawText.trim().slice(0, MAX_CONTENT_CHARS);
      if (Array.from(cleaned).length < 40) {
        if (truncated) fail('reference-too-large', '目标页面体积超过 12 MiB 读取上限且前段未能提取到有效正文，建议复制正文后使用「手动粘贴原文」。');
        fail('reference-empty-content', '链接返回的文本内容过短，无法作为参考文章。');
      }
      const firstLine = cleaned.split('\n').find(l => l.trim())?.replace(/^#+\s*/, '').trim() || currentUrl.hostname;
      return {
        url: currentUrl.toString(),
        domain: currentUrl.hostname.replace(/^www\./i, ''),
        title: firstLine.slice(0, 140),
        author: '',
        siteName: currentUrl.hostname.replace(/^www\./i, ''),
        excerpt: cleaned.slice(0, 180),
        headings: [...cleaned.matchAll(/^#{1,3}\s+(.+)$/gm)].map(m => m[1].trim()).slice(0, 8),
        content: cleaned,
        charCount: Array.from(cleaned).length,
        fetchedAt: new Date().toISOString(),
      };
    }
    return extractArticleFromHtml(rawText, response.url || currentUrl.toString(), { truncated });
  } catch (err) {
    if (err?.code) throw err;
    if (signal?.aborted) fail('reference-aborted', '链接抓取已取消。');
    if (controller.signal.aborted) fail('reference-timeout', `抓取文章超时（${Math.round(timeoutMs / 1000)} 秒），请检查网络或改用「手动粘贴原文」。`);
    fail('reference-network-error', '无法访问该文章链接，请检查网络连接或改用「手动粘贴原文」。');
  } finally {
    clearTimeout(timer);
  }
}
