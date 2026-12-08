import { spawn } from 'node:child_process';
import { join } from 'node:path';

const MARKET_BODY_LIMIT = 1250000;
const MARKET_TIMEOUT_MS = 8500;
const MARKET_TTL_MS = 4 * 60 * 60 * 1000;
const MARKET_RETRY_MS = 3 * 60 * 1000;
const MARKET_STALE_MS = 7 * 24 * 60 * 60 * 1000;
const SAMPLE_LIMIT = 30;

const source = (id, platformId, url, kind, label, english, scope, scopeEnglish) => ({
  id, platformId, url, kind, label, english, scope, scopeEnglish,
});
const fanqieRank = source('fanqie-rank', 'fanqie', 'https://fanqienovel.com/rank', 'rank', '番茄公开在读榜', 'Fanqie reading chart', '官网默认分类榜', 'Default category chart');
const fanqieCatalog = source('fanqie-catalog', 'fanqie', fanqieRank.url, 'catalog', '番茄榜单分类', 'Fanqie chart categories', '男女频道公开分类', 'Public categories across channels');
const qidianRank = source('qidian-rank', 'qidian', 'https://m.qidian.com/rank/yuepiao/', 'rank', '起点公开月票榜', 'Qidian monthly ticket chart', '主站月票榜', 'Main-site monthly chart');
const jinjiangRank = source('jinjiang-rank', 'jinjiang', 'https://www.jjwxc.net/topten.php?orderstr=5&t=', 'rank', '晋江月度作品积分榜', 'JJWXC monthly score chart', '月度榜原创作品', 'Original works on the monthly chart');
const qimaoRank = source('qimao-rank', 'qimao', 'https://www.qimao.com/paihang/', 'rank', '七猫公开大热榜', 'Qimao daily popularity chart', '官网默认男生榜 · 昨日热度', 'Default male-channel chart by prior-day popularity');
const qimaoCommission = source('qimao-commission', 'qimao', 'https://m.qimao.com/welfare-police', 'catalog', '七猫公开收稿方向', 'Qimao public submission categories', '公开收稿品类', 'Public submission categories');

function textOnly(raw) {
  return (typeof raw === 'string' ? raw : '').replace(/<[^>]*>/g, '').replace(/&(?:nbsp|#160);/gi, ' ')
    .replace(/\s+/g, ' ').trim();
}

function canonicalGenre(labels) {
  const label = labels.join(' ');
  if (/悬疑|灵异|推理|刑侦|怪谈|惊悚/.test(label)) return 'mystery';
  if (/仙侠|修真|修仙|剑侠|武侠/.test(label)) return 'xianxia';
  if (/科幻|星际|机甲/.test(label)) return 'scifi';
  if (/校园|青春/.test(label)) return 'youth';
  if (/古风世情|古代生活|古风日常/.test(label)) return 'period-life';
  if (/种田|年代|经商|摆摊/.test(label)) return 'slice';
  if (/古代言情|古代情缘|古言|宅斗|宫斗|宫廷|(?:架空历史|古色古香)\s*-\s*爱情/.test(label)) return 'period';
  if (/现言|现代言情|都市情缘|豪门|情感|爱情|恋爱|总裁/.test(label)) return 'romance';
  if (/(?:原创|衍生).*-\s*(?:奇幻|玄幻)$/.test(label)) return 'fantasy';
  if (/历史|谍战|军事|两晋|隋唐|争霸/.test(label)) return 'history';
  if (/游戏|电竞|网游|竞技|体育|无限流|冒险/.test(label)) return 'adventure';
  if (/现实|社会|家庭|乡村|市井/.test(label)) return 'realism';
  if (/异能|脑洞|末世|系统|轻小说|幻想|衍生|二次元/.test(label)) return 'speculative';
  if (/玄幻|奇幻|高武|异世/.test(label)) return 'fantasy';
  if (/都市|职场|职业|商战|美食|战神/.test(label)) return 'urban';
  return '';
}

function observation(descriptor, rows, extra = {}) {
  const sample = rows.slice(0, descriptor.kind === 'rank' ? SAMPLE_LIMIT : 100);
  const categories = new Map();
  for (const row of sample) {
    const labels = [...new Set(row.map(textOnly).filter(label => label && label.length <= 48))];
    const genreId = canonicalGenre(labels);
    if (!genreId) continue;
    const entry = categories.get(genreId) || { genreId, count: 0, labels: [] };
    entry.count++;
    entry.labels = [...new Set([...entry.labels, ...labels])].slice(0, 4);
    categories.set(genreId, entry);
  }
  if (!categories.size || (descriptor.kind === 'rank' && sample.length < 3)) return null;
  return { ...descriptor, ...extra, sampleSize: sample.length, categories: [...categories.values()].sort((a, b) => b.count - a.count) };
}

function parseFanqie(html) {
  const literal = html.match(/window\.__INITIAL_STATE__\s*=\s*(\{[\s\S]*?\});\s*\}/)?.[1];
  if (!literal) return [];
  const state = JSON.parse(literal.replace(/(:|\[|,)\s*undefined(?=[,}\]])/g, '$1null'))?.rank;
  const group = state?.rankCategoryTypeList;
  const categories = [...(Array.isArray(group?.male) ? group.male : []), ...(Array.isArray(group?.female) ? group.female : [])]
    .filter(entry => typeof entry?.name === 'string');
  const names = new Map(categories.map(entry => [String(entry.id), entry.name]));
  const catalog = observation(fanqieCatalog, [...new Set(names.values())].map(name => [name]));
  const rows = Array.isArray(state?.book_list) ? state.book_list.filter(row => row?.bookId) : [];
  const list = rows.map(row => [names.get(String(row.curent_category_id ?? row.pos_category_id)), row.category, row.categoryV2]);
  const category = names.get(String(rows[0]?.curent_category_id ?? rows[0]?.pos_category_id));
  const period = html.match(/统计时间截止至(?:<[^>]+>)*\s*(\d{1,2}-\d{1,2}\s+\d{1,2}:\d{2})/)?.[1];
  return [observation(fanqieRank, list, { withinCategory: true,
    ...(category ? { scope: `默认分类 · ${category}`, scopeEnglish: `Default category · ${category}` } : {}), ...(period ? { period } : {}),
  }), catalog].filter(Boolean);
}

function parseQidian(html) {
  const literal = html.match(/<script\b[^>]*\bid=["']vite-plugin-ssr_pageContext["'][^>]*>([\s\S]*?)<\/script>/i)?.[1];
  if (!literal) return [];
  const page = JSON.parse(literal)?.pageContext?.pageProps?.pageData;
  const rows = Array.isArray(page?.records) ? page.records.filter(row => row?.bid && Number(row.rankNum) > 0) : [];
  return [observation(qidianRank, rows.map(row => [row.cat, row.subCat]))].filter(Boolean);
}

function parseJinjiang(html) {
  if (!html.includes('作品积分') || !html.includes('月度排行榜')) return [];
  const rows = Array.from(html.matchAll(/<td\b[^>]*>\s*(原创\s*[-－–][^<]{4,88}?)\s*<\/td>/gi), match => [textOnly(match[1])]);
  return [observation(jinjiangRank, rows)].filter(Boolean);
}

function parseQimao(html) {
  if (!html.includes('rank-list-wrap') || !html.includes('大热榜')) return [];
  const rows = Array.from(html.matchAll(/<span\b[^>]*class=["']s-book-info[^"']*["'][^>]*>([\s\S]*?)<\/span>/gi), match =>
    Array.from(match[1].matchAll(/<a\b[^>]*href=["'][^"']*\/shuku\/[a-z0-9-]+\/["'][^>]*>([^<]{1,60})<\/a>/gi), row => row[1]));
  return [observation(qimaoRank, rows)].filter(Boolean);
}

function parseQimaoCommission(html) {
  if (!html.includes('签约政策')) return [];
  const rows = Array.from(html.matchAll(/主收([^<。；]{4,230})/g), match => match[1].split(/[、，,]/)).flat()
    .map(label => [textOnly(label)]);
  return [observation(qimaoCommission, rows)].filter(Boolean);
}

const providers = [
  { id: 'fanqie', sources: [fanqieRank, fanqieCatalog], read: parseFanqie },
  { id: 'qidian', sources: [qidianRank], read: parseQidian },
  { id: 'jinjiang', sources: [jinjiangRank], read: parseJinjiang },
  { id: 'qimao', sources: [qimaoRank], read: parseQimao, fallback: { source: qimaoCommission, read: parseQimaoCommission } },
];

async function boundedMarketHTML(response) {
  if (!response.ok || !response.body || Number(response.headers.get('content-length')) > MARKET_BODY_LIMIT) return '';
  const reader = response.body.getReader();
  const chunks = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > MARKET_BODY_LIMIT) { void reader.cancel().catch(() => {}); return ''; }
    chunks.push(value);
  }
  const body = Buffer.concat(chunks, size);
  const type = response.headers.get('content-type') || '';
  return /gbk|gb2312|gb18030/i.test(type + ' ' + body.subarray(0, 4096).toString('ascii'))
    ? new TextDecoder('gb18030').decode(body) : body.toString('utf8');
}

function qimaoWithSystemCurl(signal) {
  // Some public responses carry header whitespace rejected by Node's parser. Use the OS HTTPS client with its TLS checks intact.
  const executable = process.platform === 'win32' ? join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'curl.exe') : '/usr/bin/curl';
  return new Promise(resolve => {
    const child = spawn(executable, ['--disable', '--silent', '--fail', '--compressed', '--proto', '=https', '--max-time', '7',
      '--max-filesize', String(MARKET_BODY_LIMIT), qimaoRank.url], { signal, windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] });
    const chunks = [];
    let size = 0;
    child.stdout.on('data', chunk => {
      size += chunk.length;
      if (size > MARKET_BODY_LIMIT) { child.kill(); return; }
      chunks.push(chunk);
    });
    child.on('error', () => resolve(''));
    child.on('close', code => resolve(code === 0 && size <= MARKET_BODY_LIMIT ? Buffer.concat(chunks, size).toString('utf8') : ''));
  });
}

export class NovelMarket {
  constructor({ fetchImpl = fetch, now = Date.now, useSystemCurl = fetchImpl === fetch } = {}) {
    this.fetchImpl = fetchImpl;
    this.now = now;
    this.useSystemCurl = useSystemCurl;
    this.cache = new Map();
    this.pending = new Map();
    this.controller = new AbortController();
  }

  close() { this.controller.abort(); }

  async fetchHTML(descriptor, signal) {
    try {
      const response = await this.fetchImpl(descriptor.url, { signal, redirect: 'error', headers: {
        accept: 'text/html,application/xhtml+xml', 'accept-language': 'zh-CN,zh;q=0.8',
      } });
      return await boundedMarketHTML(response);
    } catch (error) {
      if (descriptor.id === qimaoRank.id && this.useSystemCurl && !signal.aborted && /Unexpected whitespace after header value/.test(error.cause?.message || error.message)) {
        return qimaoWithSystemCurl(signal);
      }
      return '';
    }
  }

  async refresh(provider, previous) {
    const signal = AbortSignal.any([this.controller.signal, AbortSignal.timeout(MARKET_TIMEOUT_MS)]);
    const parse = async (descriptor, read) => {
      try { return read(await this.fetchHTML(descriptor, signal)); } catch { return []; }
    };
    const fresh = await parse(provider.sources[0], provider.read);
    if (!fresh.length && provider.fallback && !signal.aborted) fresh.push(...await parse(provider.fallback.source, provider.fallback.read));
    const checked = this.now();
    const dated = fresh.map(item => ({ ...item, observedAt: new Date(checked).toISOString() }));
    const old = previous?.readings.filter(item => checked - Date.parse(item.observedAt) <= MARKET_STALE_MS && !dated.some(value => value.id === item.id)) ?? [];
    const readings = [...dated, ...old];
    const result = { readings, freshIds: new Set(dated.map(item => item.id)), checked, next: checked + (dated.length === provider.sources.length ? MARKET_TTL_MS : MARKET_RETRY_MS) };
    this.cache.set(provider.id, result);
    return result;
  }

  async readProvider(provider, refresh) {
    const previous = this.cache.get(provider.id);
    let view = previous;
    let reused = true;
    if (!previous || refresh || this.now() >= previous.next) {
      let pending = this.pending.get(provider.id);
      if (!pending) {
        pending = this.refresh(provider, previous).finally(() => this.pending.delete(provider.id));
        this.pending.set(provider.id, pending);
      }
      view = await pending;
      reused = false;
    }
    const sources = view.readings.map(item => ({ ...item, status: view.freshIds.has(item.id) ? reused ? 'cached' : 'live' : 'stale' }));
    for (const item of provider.sources) if (!sources.some(value => value.id === item.id)) sources.push({ ...item, status: 'unavailable', sampleSize: 0, categories: [] });
    return sources;
  }

  async read({ platformId = 'auto', refresh = false } = {}) {
    const selected = providers.filter(provider => platformId === 'auto' || provider.id === platformId);
    const sources = (await Promise.all(selected.map(provider => this.readProvider(provider, refresh)))).flat();
    return { sources, checkedAt: new Date(this.now()).toISOString() };
  }
}
