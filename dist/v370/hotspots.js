// Multi-platform public trending topics fetcher for WeChat Official Account topic discovery.
// Uses only public, unauthenticated JSON/RSS endpoints (never bypasses logins or CAPTCHAs, never fabricates items).
import { decodeHtmlEntities, validateReferenceUrl, extractArticleFromHtml } from './article-extract.js';

export const HOTSPOT_SOURCES = [
  { id: 'weibo', label: '微博热搜', group: 'cn', kind: 'json' },
  { id: 'zhihu', label: '知乎热榜', group: 'cn', kind: 'json' },
  { id: 'douyin', label: '抖音热点', group: 'cn', kind: 'json' },
  { id: 'xiaohongshu', label: '小红书热议', group: 'cn', kind: 'rss' },
  { id: 'x', label: 'X / 海外科技', group: 'global', kind: 'rss' },
  { id: 'toutiao', label: '今日头条', group: 'cn', kind: 'json' },
  { id: 'bilibili', label: 'B站热门', group: 'cn', kind: 'json' },
];

export const HOTSPOT_SOURCE_IDS = HOTSPOT_SOURCES.map(s => s.id);
const CACHE_TTL_MS = 5 * 60 * 1000;
const cache = new Map();

const COMMON_HEADERS = {
  'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
  'accept': 'application/json, application/xml, text/xml, */*;q=0.8',
  'accept-language': 'zh-CN,zh;q=0.9,en;q=0.8',
};

function formatHeat(value) {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return '';
  if (n >= 100000000) return (n / 100000000).toFixed(1) + '亿';
  if (n >= 10000) return Math.round(n / 10000) + '万';
  return String(Math.round(n));
}

function cleanText(raw, max = 160) {
  const unwrapped = String(raw || '').replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1');
  const decoded = decodeHtmlEntities(unwrapped.replace(/<[^>]+>/g, ' '));
  return decodeHtmlEntities(decoded.replace(/<[^>]+>/g, ' '))
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);
}

function extractRssLink(block) {
  const linkHref = /<link\b[^>]*rel=["']alternate["'][^>]*href=["']([^"']+)["'][^>]*\/?>/i.exec(block)?.[1]
    || /<link\b[^>]*href=["']([^"']+)["'][^>]*rel=["']alternate["'][^>]*\/?>/i.exec(block)?.[1]
    || /<link\b(?![^>]*rel=["'](?:self|enclosure)["'])[^>]*href=["']([^"']+)["'][^>]*\/?>/i.exec(block)?.[1]
    || /<link\b[^>]*href=["']([^"']+)["'][^>]*\/?>/i.exec(block)?.[1]
    || /<link\b[^>]*>([\s\S]*?)<\/link>/i.exec(block)?.[1]
    || '';
  const url = cleanText(linkHref, 2040);
  return /^https?:\/\//i.test(url) ? url : '';
}

export function parseRssItems(xml, sourceId, sourceLabel, limit = 15) {
  const items = [];
  const itemMatches = String(xml || '').matchAll(/<(?:item|entry)\b[^>]*>([\s\S]*?)<\/(?:item|entry)>/gi);
  let rank = 0;
  for (const m of itemMatches) {
    if (items.length >= limit) break;
    const block = m[1];
    const titleRaw = /<title\b[^>]*>([\s\S]*?)<\/title>/i.exec(block)?.[1] || '';
    const title = cleanText(titleRaw, 120).replace(/\s*[-–|]\s*(?:Google News|X|Twitter|小红书)$/i, '').trim();
    if (!title || title.length < 3) continue;
    const url = extractRssLink(block);
    const descRaw = /<(?:description|summary)\b[^>]*>([\s\S]*?)<\/(?:description|summary)>/i.exec(block)?.[1] || '';
    const summary = cleanText(descRaw, 180);
    const pubDate = cleanText(/<(?:pubDate|published|updated)\b[^>]*>([\s\S]*?)<\/(?:pubDate|published|updated)>/i.exec(block)?.[1] || '', 60);
    rank++;
    items.push({
      id: `${sourceId}-${rank}`,
      source: sourceId,
      sourceLabel,
      rank,
      title,
      summary: summary && summary !== title ? summary : '',
      heat: '',
      tag: '',
      url,
      publishedAt: pubDate || undefined,
    });
  }
  return items;
}

export function parseWeiboPayload(data, limit = 15) {
  const list = Array.isArray(data?.data?.realtime) ? data.data.realtime : [];
  const items = [];
  for (const entry of list) {
    if (items.length >= limit) break;
    if (entry?.is_ad || entry?.ad_channel) continue;
    const word = cleanText(entry?.word || entry?.note || '', 120);
    if (!word) continue;
    const rank = items.length + 1;
    items.push({
      id: `weibo-${rank}`,
      source: 'weibo',
      sourceLabel: '微博热搜',
      rank,
      title: word,
      summary: cleanText(entry?.category || entry?.word_scheme || '', 120),
      heat: formatHeat(entry?.num),
      tag: cleanText(entry?.label_name || entry?.icon_desc || '', 12),
      url: `https://s.weibo.com/weibo?q=${encodeURIComponent(entry?.word_scheme || `#${word}#`)}`,
    });
  }
  return items;
}

export function parseZhihuPayload(data, limit = 15) {
  const list = Array.isArray(data?.data) ? data.data : [];
  const items = [];
  for (const entry of list) {
    if (items.length >= limit) break;
    const target = entry?.target || {};
    const title = cleanText(target.title_area?.text || target.title || '', 140);
    if (!title) continue;
    const rawUrl = String(target.link?.url || target.url || '');
    const qId = /questions\/(\d+)/.exec(rawUrl)?.[1] || target.id;
    const webUrl = qId ? `https://www.zhihu.com/question/${qId}` : (rawUrl.startsWith('http') ? rawUrl : '');
    const rank = items.length + 1;
    items.push({
      id: `zhihu-${rank}`,
      source: 'zhihu',
      sourceLabel: '知乎热榜',
      rank,
      title,
      summary: cleanText(target.excerpt_area?.text || target.excerpt || '', 180),
      heat: cleanText(entry?.detail_text || target.metrics_area?.text || '', 24).replace(/\s*热度$/, ''),
      tag: entry?.card_label?.type === 'new' ? '新' : '',
      url: webUrl,
    });
  }
  return items;
}

export function parseDouyinPayload(data, limit = 15) {
  const list = Array.isArray(data?.word_list) ? data.word_list : Array.isArray(data?.data?.word_list) ? data.data.word_list : [];
  const labelMap = { 1: '新', 2: '荐', 3: '热', 4: '爆' };
  const items = [];
  for (const entry of list) {
    if (items.length >= limit) break;
    const word = cleanText(entry?.word || '', 120);
    if (!word) continue;
    const rank = items.length + 1;
    items.push({
      id: `douyin-${rank}`,
      source: 'douyin',
      sourceLabel: '抖音热点',
      rank,
      title: word,
      summary: '',
      heat: formatHeat(entry?.hot_value),
      tag: labelMap[Number(entry?.label)] || '',
      url: `https://www.douyin.com/search/${encodeURIComponent(word)}`,
    });
  }
  return items;
}

export function parseToutiaoPayload(data, limit = 15) {
  const list = Array.isArray(data?.data) ? data.data : [];
  const items = [];
  for (const entry of list) {
    if (items.length >= limit) break;
    const title = cleanText(entry?.Title || '', 140);
    if (!title) continue;
    const rank = items.length + 1;
    items.push({
      id: `toutiao-${rank}`,
      source: 'toutiao',
      sourceLabel: '今日头条',
      rank,
      title,
      summary: cleanText(entry?.LabelDesc || '', 80),
      heat: formatHeat(entry?.HotValue),
      tag: cleanText(entry?.Label === 'new' ? '新' : entry?.Label === 'hot' ? '热' : '', 10),
      url: String(entry?.Url || '').startsWith('http') ? String(entry.Url).split('?')[0] : '',
    });
  }
  return items;
}

export function parseBilibiliPayload(data, limit = 15) {
  const list = Array.isArray(data?.data?.list) ? data.data.list : [];
  const items = [];
  for (const entry of list) {
    if (items.length >= limit) break;
    const title = cleanText(entry?.title || '', 140);
    if (!title) continue;
    const rank = items.length + 1;
    items.push({
      id: `bilibili-${rank}`,
      source: 'bilibili',
      sourceLabel: 'B站热门',
      rank,
      title,
      summary: cleanText(entry?.desc || entry?.tname || '', 160),
      heat: formatHeat(entry?.stat?.view),
      tag: cleanText(entry?.tname || '', 16),
      url: entry?.bvid ? `https://www.bilibili.com/video/${entry.bvid}` : String(entry?.short_link_v2 || ''),
    });
  }
  return items;
}

export function parseHackerNewsPayload(data, sourceId = 'x', sourceLabel = 'X / 海外科技', limit = 15) {
  const hits = Array.isArray(data?.hits) ? data.hits : [];
  const items = [];
  for (const entry of hits) {
    if (items.length >= limit) break;
    const title = cleanText(entry?.title || '', 140);
    if (!title) continue;
    const rank = items.length + 1;
    items.push({
      id: `${sourceId}-hn-${rank}`,
      source: sourceId,
      sourceLabel,
      rank,
      title,
      summary: entry?.author ? `Hacker News · by ${entry.author} · ${entry.num_comments || 0} comments` : '',
      heat: entry?.points ? `${entry.points} pts` : '',
      tag: '海外',
      url: String(entry?.url || (entry?.objectID ? `https://news.ycombinator.com/item?id=${entry.objectID}` : '')),
    });
  }
  return items;
}

async function readBoundedTextResponse(res, maxBytes = 2 * 1024 * 1024) {
  const cl = Number(res?.headers?.get?.('content-length'));
  if (Number.isFinite(cl) && cl > maxBytes) {
    try { await res.body?.cancel?.(); } catch {}
    throw Object.assign(new Error('响应体积超出限制'), { code: 'response-too-large' });
  }
  const reader = res?.body?.getReader?.();
  if (!reader) {
    const text = typeof res?.text === 'function' ? await res.text() : '';
    if (Buffer.byteLength(text, 'utf8') > maxBytes) throw Object.assign(new Error('响应体积超出限制'), { code: 'response-too-large' });
    return text;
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
        throw Object.assign(new Error('响应体积超出限制'), { code: 'response-too-large' });
      }
      chunks.push(Buffer.from(value));
    }
  } finally {
    try { reader.releaseLock(); } catch {}
  }
  return Buffer.concat(chunks).toString('utf8');
}

async function fetchTextWithTimeout(fetchImpl, url, { headers = {}, signal, timeoutMs = 8000, validateRedirect = false, allowPrivate = false, maxBytes = 2 * 1024 * 1024 } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(new Error('热点源抓取超时')), timeoutMs);
  timer.unref?.();
  const combined = signal ? AbortSignal.any([signal, controller.signal]) : controller.signal;
  try {
    let current = String(url);
    for (let hop = 0; hop <= 5; hop++) {
      const res = await fetchImpl(current, { method: 'GET', redirect: 'manual', headers: { ...COMMON_HEADERS, ...headers }, signal: combined });
      if ([301, 302, 303, 307, 308].includes(res.status)) {
        const loc = res.headers?.get?.('location');
        try { await res.body?.cancel?.(); } catch {}
        if (!loc || hop === 5) return { ok: false, status: res.status, text: '' };
        const nextUrl = new URL(loc, current).toString();
        if (validateRedirect) validateReferenceUrl(nextUrl, { allowPrivate });
        current = nextUrl;
        continue;
      }
      const text = await readBoundedTextResponse(res, maxBytes);
      return { ok: res.ok, status: res.status, text };
    }
    return { ok: false, status: 310, text: '' };
  } finally {
    clearTimeout(timer);
  }
}

async function fetchSingleSource(sourceId, { fetchImpl, signal, timeoutMs, limit }) {
  const meta = HOTSPOT_SOURCES.find(s => s.id === sourceId) || { id: sourceId, label: sourceId };
  try {
    if (sourceId === 'weibo') {
      try {
        const res = await fetchTextWithTimeout(fetchImpl, 'https://weibo.com/ajax/side/hotSearch', { headers: { referer: 'https://weibo.com/' }, signal, timeoutMs });
        if (res.ok && res.text.trim().startsWith('{')) {
          const items = parseWeiboPayload(JSON.parse(res.text), limit);
          if (items.length) return { id: sourceId, label: meta.label, status: 'ok', items };
        }
      } catch {}
      const mob = await fetchTextWithTimeout(fetchImpl, 'https://m.weibo.cn/api/container/getIndex?containerid=106003type%3D25%26t%3D3%26disable_hot%3D1%26filter_type%3Drealtimehot', { headers: { referer: 'https://m.weibo.cn/' }, signal, timeoutMs });
      if (!mob.ok) return { id: sourceId, label: meta.label, status: 'error', message: `HTTP ${mob.status}`, items: [] };
      const mobJson = JSON.parse(mob.text);
      const group = mobJson?.data?.cards?.find(c => Array.isArray(c?.card_group))?.card_group || [];
      const fallbackItems = [];
      for (const entry of group) {
        if (fallbackItems.length >= limit) break;
        if (entry?.promotion) continue;
        const word = cleanText(entry?.desc || '', 120);
        if (!word) continue;
        const rank = fallbackItems.length + 1;
        fallbackItems.push({
          id: `weibo-${rank}`,
          source: 'weibo',
          sourceLabel: '微博热搜',
          rank,
          title: word,
          summary: cleanText(entry?.desc_extr || '', 80),
          heat: formatHeat(String(entry?.desc_extr || '').replace(/[^\d]/g, '')),
          tag: '',
          url: `https://s.weibo.com/weibo?q=${encodeURIComponent(`#${word}#`)}`,
        });
      }
      return { id: sourceId, label: meta.label, status: fallbackItems.length ? 'ok' : 'empty', items: fallbackItems };
    }
    if (sourceId === 'zhihu') {
      const res = await fetchTextWithTimeout(fetchImpl, 'https://api.zhihu.com/topstory/hot-list', { signal, timeoutMs });
      if (!res.ok) return { id: sourceId, label: meta.label, status: 'error', message: `HTTP ${res.status}`, items: [] };
      const items = parseZhihuPayload(JSON.parse(res.text), limit);
      return { id: sourceId, label: meta.label, status: items.length ? 'ok' : 'empty', items };
    }
    if (sourceId === 'douyin') {
      const res = await fetchTextWithTimeout(fetchImpl, 'https://www.iesdouyin.com/web/api/v2/hotsearch/billboard/word/', { signal, timeoutMs });
      if (!res.ok) return { id: sourceId, label: meta.label, status: 'error', message: `HTTP ${res.status}`, items: [] };
      const items = parseDouyinPayload(JSON.parse(res.text), limit);
      return { id: sourceId, label: meta.label, status: items.length ? 'ok' : 'empty', items };
    }
    if (sourceId === 'toutiao') {
      const res = await fetchTextWithTimeout(fetchImpl, 'https://www.toutiao.com/hot-event/hot-board/?origin=toutiao_pc', { signal, timeoutMs });
      if (!res.ok) return { id: sourceId, label: meta.label, status: 'error', message: `HTTP ${res.status}`, items: [] };
      const items = parseToutiaoPayload(JSON.parse(res.text), limit);
      return { id: sourceId, label: meta.label, status: items.length ? 'ok' : 'empty', items };
    }
    if (sourceId === 'bilibili') {
      const res = await fetchTextWithTimeout(fetchImpl, 'https://api.bilibili.com/x/web-interface/ranking/v2?rid=0&type=all', { signal, timeoutMs });
      if (!res.ok) return { id: sourceId, label: meta.label, status: 'error', message: `HTTP ${res.status}`, items: [] };
      const items = parseBilibiliPayload(JSON.parse(res.text), limit);
      return { id: sourceId, label: meta.label, status: items.length ? 'ok' : 'empty', items };
    }
    if (sourceId === 'x') {
      // Primary: public Google News RSS indexing recent x.com discussions; Fallback: Hacker News front page.
      try {
        const rss = await fetchTextWithTimeout(fetchImpl, 'https://news.google.com/rss/search?q=site:x.com+when:2d&hl=en-US&gl=US&ceid=US:en', { signal, timeoutMs: Math.min(timeoutMs, 4500) });
        if (rss.ok && rss.text.includes('<item')) {
          const items = parseRssItems(rss.text, 'x', meta.label, limit);
          if (items.length) return { id: sourceId, label: meta.label, status: 'ok', note: 'via X public index', items };
        }
      } catch {}
      const hn = await fetchTextWithTimeout(fetchImpl, `https://hn.algolia.com/api/v1/search?tags=front_page&hitsPerPage=${limit}`, { signal, timeoutMs });
      if (hn.ok) {
        const items = parseHackerNewsPayload(JSON.parse(hn.text), 'x', '海外科技 (HN)', limit);
        if (items.length) return { id: sourceId, label: meta.label, status: 'ok', note: 'via Hacker News', items };
      }
      return { id: sourceId, label: meta.label, status: 'error', message: '海外热点源暂不可达（可配置自定义 RSS）', items: [] };
    }
    if (sourceId === 'xiaohongshu') {
      // Xiaohongshu does not expose an unauthenticated official hot-list JSON API.
      // Query public news RSS indexing trending Xiaohongshu discussions honestly (Google News RSS + Bing CN News RSS fallback).
      const rssCandidates = [
        'https://news.google.com/rss/search?q=%E5%B0%8F%E7%BA%A2%E4%B9%A6+%E7%83%AD%E8%AE%AE+OR+%E7%88%86%E7%81%AB+when:5d&hl=zh-CN&gl=CN&ceid=CN:zh-Hans',
        'https://cn.bing.com/news/search?q=%E5%B0%8F%E7%BA%A2%E4%B9%A6+%E7%83%AD%E8%AE%AE&format=rss',
      ];
      for (const rssUrl of rssCandidates) {
        try {
          const rss = await fetchTextWithTimeout(fetchImpl, rssUrl, { signal, timeoutMs: Math.min(timeoutMs, 4500) });
          if (rss.ok && rss.text.includes('<item')) {
            const items = parseRssItems(rss.text, 'xiaohongshu', meta.label, limit);
            if (items.length) return { id: sourceId, label: meta.label, status: 'ok', note: '公开资讯索引', items };
          }
        } catch {}
      }
      return { id: sourceId, label: meta.label, status: 'unavailable', message: '小红书官方无公开热榜接口（当前资讯索引限流，可点击自定义源接入 RSSHub / DailyHotApi）', items: [] };
    }
    return { id: sourceId, label: meta.label, status: 'error', message: '未知平台源', items: [] };
  } catch (err) {
    const message = err?.name === 'AbortError'
      ? '请求超时'
      : err?.code === 'response-too-large'
        ? '响应体积过大'
        : err?.name === 'SyntaxError'
          ? '响应格式异常（非有效 JSON）'
          : '网络不可达';
    return { id: sourceId, label: meta.label, status: 'error', message, items: [] };
  }
}

async function fetchCustomFeed(customUrl, { fetchImpl, signal, timeoutMs, limit, allowPrivate = false }) {
  const parsed = validateReferenceUrl(customUrl, { allowPrivate });
  const res = await fetchTextWithTimeout(fetchImpl, parsed.toString(), { signal, timeoutMs, validateRedirect: true, allowPrivate });
  if (!res.ok) return { id: 'custom', label: parsed.hostname, status: 'error', message: `HTTP ${res.status}`, items: [] };
  const trimmed = res.text.trim();
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    let json;
    try { json = JSON.parse(trimmed); } catch {
      return { id: 'custom', label: parsed.hostname, status: 'error', message: '自定义源 JSON 格式无效', items: [] };
    }
    const list = Array.isArray(json) ? json : Array.isArray(json.data) ? json.data : Array.isArray(json.items) ? json.items : Array.isArray(json.hits) ? json.hits : [];
    const items = list.slice(0, limit).map((entry, idx) => ({
      id: `custom-${idx + 1}`,
      source: 'custom',
      sourceLabel: parsed.hostname,
      rank: idx + 1,
      title: cleanText(entry?.title || entry?.word || entry?.name || '', 140),
      summary: cleanText(entry?.desc || entry?.summary || entry?.excerpt || '', 180),
      heat: formatHeat(entry?.hot || entry?.hot_value || entry?.num || ''),
      tag: cleanText(entry?.tag || entry?.label || '', 16),
      url: String(entry?.url || entry?.link || '').startsWith('http') ? String(entry.url || entry.link) : '',
    })).filter(it => it.title);
    return { id: 'custom', label: parsed.hostname, status: items.length ? 'ok' : 'empty', items };
  }
  const items = parseRssItems(trimmed, 'custom', parsed.hostname, limit);
  return { id: 'custom', label: parsed.hostname, status: items.length ? 'ok' : 'empty', items };
}

export async function fetchHotspots({ sources = HOTSPOT_SOURCE_IDS, customFeedUrl = '', force = false, limitPerSource = 12, fetchImpl = fetch, signal, timeoutMs = 8000, allowPrivate = false } = {}) {
  const cleanSources = [...new Set((Array.isArray(sources) && sources.length ? sources : HOTSPOT_SOURCE_IDS).filter(id => HOTSPOT_SOURCE_IDS.includes(id)))];
  const limit = Math.min(20, Math.max(3, Number(limitPerSource) || 12));
  const custom = String(customFeedUrl || '').trim();
  const cacheKey = `${[...cleanSources].sort().join(',')}::${custom}::${limit}`;
  const nowTs = Date.now();
  for (const [k, v] of cache.entries()) {
    if (nowTs - v.ts >= CACHE_TTL_MS) cache.delete(k);
  }
  const cached = !force && cache.get(cacheKey);
  if (cached && nowTs - cached.ts < CACHE_TTL_MS) {
    return { ...structuredClone(cached.payload), cached: true };
  }

  const jobs = cleanSources.map(id => fetchSingleSource(id, { fetchImpl, signal, timeoutMs, limit }));
  if (custom) {
    jobs.push(fetchCustomFeed(custom, { fetchImpl, signal, timeoutMs, limit, allowPrivate }).catch(err => ({
      id: 'custom', label: '自定义源', status: 'error', message: err?.message || '自定义源解析失败', items: [],
    })));
  }

  const results = await Promise.all(jobs);
  const sourcesStatus = results.map(({ items: _items, ...meta }) => ({ ...meta, count: _items.length }));
  const items = results.flatMap(r => r.items);
  const payload = {
    fetchedAt: new Date().toISOString(),
    cached: false,
    sources: sourcesStatus,
    items,
  };
  if (items.length > 0 && !custom) {
    if (cache.size >= 64) {
      const oldestKey = cache.keys().next().value;
      if (oldestKey !== undefined) cache.delete(oldestKey);
    }
    cache.set(cacheKey, { ts: Date.now(), payload: structuredClone(payload) });
  }
  return payload;
}

export function clearHotspotsCache() {
  cache.clear();
}

function formatDateIso(raw) {
  if (!raw) return '';
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    const ms = raw > 1e12 ? raw : raw * 1000;
    const d = new Date(ms);
    return Number.isNaN(d.getTime()) ? '' : d.toISOString().slice(0, 10);
  }
  const s = String(raw).trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  const parsed = Date.parse(s);
  if (!Number.isNaN(parsed)) return new Date(parsed).toISOString().slice(0, 10);
  return s.slice(0, 24);
}

function parseTimestamp(raw) {
  if (!raw) return 0;
  if (typeof raw === 'number' && Number.isFinite(raw)) return raw > 1e12 ? raw : raw * 1000;
  const s = String(raw).trim();
  const ms = Date.parse(s);
  if (!Number.isNaN(ms)) return ms;
  const mins = /^(\d+)\s*分钟前/.exec(s);
  if (mins) return Date.now() - Number(mins[1]) * 60_000;
  const hrs = /^(\d+)\s*小时前/.exec(s);
  if (hrs) return Date.now() - Number(hrs[1]) * 3_600_000;
  const days = /^(\d+)\s*天前/.exec(s);
  if (days) return Date.now() - Number(days[1]) * 86_400_000;
  return 0;
}

export function extractSearchQueries(rawInput = '') {
  const raw = String(rawInput || '').replace(/\r\n?/g, '\n').trim();
  if (!raw) return [];
  const out = [];
  const push = q => {
    const cleaned = cleanText(q, 42).replace(/^[「《“"【:：,，、\s]+|[」》”"】\s。！？!?,，:：]+$/gu, '').trim();
    if (cleaned.length >= 2 && !out.includes(cleaned)) out.push(cleaned);
  };
  // 1. Prefer explicitly quoted topic phrases like 「黄仁勋重新执掌英伟达」
  for (const m of raw.matchAll(/[「《“"]([^」》”"\n]{3,36})[」》”"]/gu)) {
    push(m[1]);
    if (out.length >= 2) break;
  }
  // 2. Clean first line of the brief by stripping leading & trailing writing-instruction boilerplate
  const firstLine = raw.split('\n').map(l => l.trim()).find(Boolean) || '';
  let stripped = firstLine
    .replace(/（来自[^）]{1,20}）/gu, '')
    .replace(/[，,。！？!?]\s*(?:要求|切入角度|篇幅|目标|字数|写成|用|注意|风格|面向|不要|严禁|写一篇|生成)[\s\S]*$/u, '');
  let prev = '';
  while (stripped !== prev) {
    prev = stripped;
    stripped = stripped
      .replace(/^(?:请(?:帮我|为我)?|帮我|我想|我要|写一篇|生成一篇|创作一篇|写个|写一下|聊聊|谈谈|说说|围绕|关于|针对|基于|结合|当前热议话题|热点话题|近期热点|最新热点|一篇)[:：,，、\s]*/gu, '')
      .replace(/(?:的)?(?:深度|爆款|实用|专业)?(?:微信公众号|公众号|小红书)?(?:深度)?(?:文章|长文|图文|笔记|稿件|推文|解析|分析|解读|拆解|复盘|报道|评论|指南|教程|攻略)\s*$/gu, '')
      .trim();
  }
  if (stripped.length >= 2) push(stripped.slice(0, 36));
  // 3. Add compact entity-keyword variant (e.g. "黄仁勋重新执掌英伟达" -> "黄仁勋 英伟达") for WSCN/ThePaper
  if (out.length === 1 && out[0].length >= 6) {
    const entitySplit = out[0]
      .replace(/(?:为什么|为何|怎么|如何|重新执掌|重新担任|重掌|闪电复职|正式复职|复职原因|离职原因|回归|复职|复出|辞职|离职|暴涨|暴跌|大涨|大跌|背后|原因|事件|风波|传闻|热搜|最新进展|到底发生了什么|是怎么回事)/gu, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (entitySplit.length >= 2 && entitySplit !== out[0]) push(entitySplit);
  }
  if (!out.length && firstLine) push(firstLine.slice(0, 32));
  return out.slice(0, 2);
}

function stripDecodedHtml(raw, maxLen = 320) {
  const decoded = decodeHtmlEntities(String(raw || '').replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1'));
  return cleanText(decoded.replace(/<[^>]+>/g, ' '), maxLen);
}

function parseNewsRssSnippets(xml, fallbackSource, limit = 6) {
  const out = [];
  const itemMatches = String(xml || '').matchAll(/<(?:item|entry)\b[^>]*>([\s\S]*?)<\/(?:item|entry)>/gi);
  for (const m of itemMatches) {
    if (out.length >= limit) break;
    const block = m[1];
    const title = stripDecodedHtml(/<title\b[^>]*>([\s\S]*?)<\/title>/i.exec(block)?.[1] || '', 140);
    if (!title || title.length < 4) continue;
    const rawDesc = /<(?:description|summary)\b[^>]*>([\s\S]*?)<\/(?:description|summary)>/i.exec(block)?.[1] || '';
    const snippet = stripDecodedHtml(rawDesc, 320);
    const source = stripDecodedHtml(/<(?:News:Source|source)\b[^>]*>([\s\S]*?)<\/(?:News:Source|source)>/i.exec(block)?.[1] || fallbackSource, 48);
    const url = extractRssLink(block);
    const pubRaw = cleanText(/<(?:pubDate|published|updated)\b[^>]*>([\s\S]*?)<\/(?:pubDate|published|updated)>/i.exec(block)?.[1] || '', 60);
    const cleanTitle = title.replace(/\s+-\s+[^-]{2,24}$/u, '').trim() || title;
    const normTitle = cleanTitle.replace(/[\s\p{P}]+/gu, '');
    const normSnip = snippet.replace(/[\s\p{P}]+/gu, '');
    const redundant = !snippet || normSnip.startsWith(normTitle.slice(0, 14)) || normTitle.startsWith(normSnip.slice(0, 14));
    out.push({
      title: cleanTitle,
      snippet: redundant ? '' : snippet,
      source,
      url,
      publishedAt: formatDateIso(pubRaw),
      ts: parseTimestamp(pubRaw),
    });
  }
  return out;
}

async function fetchWscnNews(query, { fetchImpl, signal, timeoutMs }) {
  const out = [];
  let available = false;
  const q = encodeURIComponent(query);
  const [artRes, liveRes] = await Promise.all([
    fetchTextWithTimeout(fetchImpl, `https://api-one-wscn.awtmt.com/apiv1/search/article?query=${q}&limit=4&cursor=0`, { signal, timeoutMs }).catch(() => ({ ok: false, text: '' })),
    fetchTextWithTimeout(fetchImpl, `https://api-one-wscn.awtmt.com/apiv1/search/live?query=${q}&limit=3`, { signal, timeoutMs }).catch(() => ({ ok: false, text: '' })),
  ]);

  const detailTargets = [];
  if (artRes.ok && artRes.text) {
    try {
      const json = JSON.parse(artRes.text);
      available = Array.isArray(json?.data?.items);
      for (const it of (json?.data?.items || []).slice(0, 4)) {
        const title = cleanText(String(it?.title || '').replace(/<\/?(?:em|strong|b|font)[^>]*>/gi, ''), 140);
        if (!title) continue;
        const ts = parseTimestamp(it?.display_time);
        const rec = {
          id: it?.id,
          title,
          snippet: cleanText(String(it?.content_short || '').replace(/<\/?(?:em|strong|b|font)[^>]*>/gi, ''), 360),
          source: '华尔街见闻',
          url: String(it?.uri || '').split('?')[0],
          publishedAt: formatDateIso(it?.display_time),
          ts,
        };
        out.push(rec);
        if (it?.id && detailTargets.length < 2) detailTargets.push(rec);
      }
    } catch {}
  }

  // Pull clean full lead excerpts for the top 2 newest WSCN articles so the writer gets rich facts
  if (detailTargets.length > 0) {
    await Promise.all(detailTargets.map(async rec => {
      try {
        const dRes = await fetchTextWithTimeout(fetchImpl, `https://api-one-wscn.awtmt.com/apiv1/content/articles/${encodeURIComponent(rec.id)}?extract=0`, { signal, timeoutMs: Math.min(timeoutMs, 3500) });
        if (!dRes.ok || !dRes.text) return;
        const dj = JSON.parse(dRes.text)?.data || {};
        const bodyLead = cleanText(dj.content || dj.content_short || '', 680);
        if (bodyLead && bodyLead.length > (rec.snippet?.length || 0)) rec.snippet = bodyLead;
      } catch {}
    }));
  }

  if (liveRes.ok && liveRes.text) {
    try {
      const json = JSON.parse(liveRes.text);
      available ||= Array.isArray(json?.data?.items);
      for (const it of (json?.data?.items || []).slice(0, 2)) {
        const text = cleanText(it?.content_text || it?.content || '', 320);
        if (text.length < 16) continue;
        out.push({
          title: text.slice(0, 46) + (text.length > 46 ? '…' : ''),
          snippet: text,
          source: '华尔街见闻快讯',
          url: '',
          publishedAt: formatDateIso(it?.display_time),
          ts: parseTimestamp(it?.display_time),
        });
      }
    } catch {}
  }
  return { items: out.map(({ id: _id, ...rest }) => rest), available };
}

async function fetchThePaperNews(query, { fetchImpl, signal, timeoutMs }) {
  const items = [];
  let available = false;
  const controller = new AbortController();
  const onAbort = () => controller.abort(signal?.reason);
  if (signal) {
    if (signal.aborted) return { items, available };
    signal.addEventListener('abort', onAbort, { once: true });
  }
  const timer = setTimeout(() => controller.abort(new Error('timeout')), timeoutMs);
  timer.unref?.();
  try {
    const res = await fetchImpl('https://api.thepaper.cn/search/web/news', {
      method: 'POST',
      signal: controller.signal,
      headers: {
        'user-agent': COMMON_HEADERS['user-agent'],
        'content-type': 'application/json',
        accept: 'application/json',
      },
      body: JSON.stringify({ word: query, orderType: 1, pageNum: 1, pageSize: 4, searchType: 1 }),
    });
    if (!res.ok) return { items, available };
    const text = await readBoundedTextResponse(res, 2 * 1024 * 1024);
    const json = JSON.parse(text);
    available = Array.isArray(json?.data?.list);
    for (const it of (json?.data?.list || []).slice(0, 4)) {
      const title = cleanText(String(it?.name || '').replace(/<\/?(?:em|strong|b|font|span)[^>]*>/gi, ''), 140);
      if (!title) continue;
      const summary = cleanText(String(it?.summary || it?.contentSummary || '').replace(/<\/?(?:em|strong|b|font|span)[^>]*>/gi, ''), 320);
      const pub = String(it?.pubTimeNew || it?.pubTime || '').trim();
      const cid = String(it?.contId || '').trim();
      items.push({
        title,
        snippet: summary,
        source: '澎湃新闻',
        url: cid ? `https://www.thepaper.cn/newsDetail_forward_${cid}` : '',
        publishedAt: formatDateIso(pub) || pub,
        ts: parseTimestamp(pub),
      });
    }
  } catch {
    // Public news source optional; degrade gracefully
  } finally {
    clearTimeout(timer);
    if (signal) signal.removeEventListener('abort', onAbort);
  }
  return { items, available };
}

/**
 * Real-time public news retriever for any topic brief or trending headline.
 * Queries WallstreetCN (articles + 7x24 flashes + top leads), ThePaper, and Google News RSS
 * in parallel (with Bing RSS fallback), returning newest-first dated facts so LLMs never rely
 * on stale pre-cutoff memory for current events. Public unauthenticated endpoints only.
 */
function isEnrichableArticleUrl(rawUrl) {
  const url = String(rawUrl || '').trim();
  if (!url) return false;
  try {
    const parsed = validateReferenceUrl(url);
    const host = parsed.hostname.toLowerCase();
    // Skip opaque news aggregator redirects & search engines; only enrich direct publisher pages
    if (host === 'news.google.com' || host.endsWith('.bing.com') || host === 'bing.com') return false;
    return true;
  } catch {
    return false;
  }
}

async function enrichNewsSnippets(items, { fetchImpl, signal, timeoutMs }) {
  const candidates = [];
  for (const item of items.slice(0, 6)) {
    if (candidates.length >= 2) break;
    if (item.source === '华尔街见闻' && (item.snippet?.length || 0) >= 150) continue;
    if (item.source === '华尔街见闻快讯') continue;
    if ((item.snippet?.length || 0) >= 150) continue;
    if (!isEnrichableArticleUrl(item.url)) continue;
    candidates.push(item);
  }
  if (!candidates.length) return;
  await Promise.all(candidates.map(async item => {
    try {
      const res = await fetchTextWithTimeout(fetchImpl, item.url, { signal, timeoutMs: Math.min(timeoutMs, 3500), validateRedirect: true });
      if (!res.ok || !res.text || res.text.length < 200) return;
      const extracted = extractArticleFromHtml(res.text, item.url);
      const paras = String(extracted.content || '')
        .split(/\n{2,}/)
        .map(p => p.replace(/^##\s+|^>\s+|^-\s+/, '').replace(/\s+/g, ' ').trim())
        .filter(p => Array.from(p).length >= 24 && !/^(?:记者|编辑|责编|来源|版权|免责声明|点击|扫码)/u.test(p))
        .slice(0, 3);
      const lead = cleanText(paras.join(' '), 540);
      if (lead && lead.length > Math.max(80, (item.snippet?.length || 0) + 30)) {
        item.snippet = lead;
      }
    } catch {
      // Never block or delay generation on slow, paywalled, or CAPTCHA-gated publisher pages.
    }
  }));
}

export async function fetchTopicLiveNews(input, { fetchImpl = fetch, signal, timeoutMs = 5500, now = new Date(), enrichTopArticles = true } = {}) {
  const currentDate = now.toISOString().slice(0, 10);
  const queries = Array.isArray(input)
    ? input.map(t => cleanText(typeof t === 'string' ? t : t?.title || '', 60)).filter(s => s.length >= 2).slice(0, 2)
    : extractSearchQueries(input);

  if (!queries.length) {
    return { fetchedAt: now.toISOString(), currentDate, queries: [], snippets: [], sources: [], digest: '', status: 'skipped' };
  }

  const all = [];
  let available = false;
  const seen = new Set();
  const pushItem = item => {
    const key = String(item?.title || '').replace(/[\s\p{P}]+/gu, '').toLowerCase().slice(0, 28);
    if (!key || seen.has(key)) return;
    seen.add(key);
    all.push(item);
  };

  await Promise.all(queries.map(async query => {
    const q = encodeURIComponent(query);
    const [wscn, paper, gnews] = await Promise.all([
      fetchWscnNews(query, { fetchImpl, signal, timeoutMs }),
      fetchThePaperNews(query, { fetchImpl, signal, timeoutMs }),
      fetchTextWithTimeout(fetchImpl, `https://news.google.com/rss/search?q=${q}&hl=zh-CN&gl=CN&ceid=CN:zh-Hans`, { signal, timeoutMs })
        .catch(() => null),
    ]);
    const googleFeed = gnews?.ok && /<rss\b/i.test(gnews.text);
    available ||= !!(wscn.available || paper.available || googleFeed);
    const googleItems = googleFeed ? parseNewsRssSnippets(gnews.text, 'Google 新闻', 6) : [];
    for (const it of [...wscn.items, ...paper.items, ...googleItems]) pushItem(it);

    // Fallback to Bing News RSS only when primary sources yielded fewer than 2 items
    if (all.length < 2) {
      try {
        const bing = await fetchTextWithTimeout(fetchImpl, `https://www.bing.com/news/search?q=${q}&format=rss&setlang=zh-cn`, { signal, timeoutMs });
        if (bing.ok && /<rss\b/i.test(bing.text)) {
          available = true;
          for (const it of parseNewsRssSnippets(bing.text, 'Bing 资讯', 4)) pushItem(it);
        }
      } catch {}
    }
  }));
  signal?.throwIfAborted();

  // Rank: deep articles with substantive snippets + newest timestamps first (flashes slightly below deep articles)
  all.sort((a, b) => {
    const deepA = a.source !== '华尔街见闻快讯' && a.snippet && a.snippet.length >= 120 ? 86_400_000 * 6 : (a.snippet && a.snippet.length >= 40 ? 86_400_000 * 2 : 0);
    const deepB = b.source !== '华尔街见闻快讯' && b.snippet && b.snippet.length >= 120 ? 86_400_000 * 6 : (b.snippet && b.snippet.length >= 40 ? 86_400_000 * 2 : 0);
    return ((b.ts || 0) + deepB) - ((a.ts || 0) + deepA);
  });

  if (enrichTopArticles && all.length > 0) {
    await enrichNewsSnippets(all, { fetchImpl, signal, timeoutMs });
  }

  const snippets = all.slice(0, 8).map(({ ts: _ts, ...rest }) => rest);
  const sources = snippets.map(({ title, source, publishedAt, url }) => {
    const cleanUrl = url && url.length <= 2040 ? url : '';
    return {
      title: String(title || '').slice(0, 180),
      source: String(source || '公开报道').slice(0, 72),
      ...(publishedAt ? { publishedAt: String(publishedAt).slice(0, 36) } : {}),
      ...(cleanUrl ? { url: cleanUrl } : {}),
    };
  });

  const digestLines = snippets.map((it, idx) => {
    const meta = [it.publishedAt || currentDate, it.source].filter(Boolean).join(' · ');
    return `${idx + 1}. [${meta}] ${it.title}${it.snippet ? `\n   摘要：${it.snippet}` : ''}`;
  });
  const digest = digestLines.length
    ? `【实时联网检索结果（检索日期：${currentDate}，关键词：${queries.join(' / ')}）】\n以下为刚刚从主流公开媒体检索到的最新真实新闻报道。你的预训练记忆可能已过时，凡涉及最新事件、人事变动、时间线与市场数字，必须严格以以下最新报道为准，严禁再用旧记忆否认最新事实：\n\n${digestLines.join('\n\n')}`.slice(0, 4800)
    : '';

  return { fetchedAt: now.toISOString(), currentDate, queries, snippets, sources, digest, status: sources.length ? 'found' : available ? 'empty' : 'failed' };
}

export async function fetchHotspotContext(topics = [], { fetchImpl = fetch, signal, timeoutMs = 5500 } = {}) {
  const cleanTopics = (Array.isArray(topics) ? topics : [])
    .map(t => ({ title: cleanText(t?.title || '', 120), url: String(t?.url || '').trim() }))
    .filter(t => t.title.length >= 2)
    .slice(0, 2);
  if (!cleanTopics.length) return { snippets: [] };
  const res = await fetchTopicLiveNews(cleanTopics, { fetchImpl, signal, timeoutMs });
  return { snippets: res.snippets.slice(0, 6) };
}
