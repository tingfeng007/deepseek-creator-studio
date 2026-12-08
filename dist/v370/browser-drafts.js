import { existsSync } from 'node:fs';
import { mkdir, readdir, rm, writeFile } from 'node:fs/promises';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawn } from 'node:child_process';

const DEFAULT_FANQIE_URL = 'https://fanqienovel.com/main/writer/';
const DEFAULT_XHS_URL = 'https://creator.xiaohongshu.com/publish/publish?from=tab_switch&target=image';

function draftError(code, message) {
  return Object.assign(new Error(message), { code });
}

export function sanitizeForFanqie(text) {
  let out = String(text || '').replace(/\r\n?/g, '\n');
  out = out.replace(/```[^\n]*\n?([\s\S]*?)```/g, '$1');
  out = out.replace(/^#{1,6}\s+/gm, '');
  out = out.replace(/^>\s?/gm, '');
  out = out.replace(/^[ \t]*([-*_])(?:\s*\1){2,}[ \t]*$/gm, '');
  out = out.replace(/!\[([^\]]*)\]\([^)]+\)/g, '$1');
  out = out.replace(/\[([^\]]+)\]\([^)]+\)/g, '$1');
  out = out.replace(/\*\*([^*\n]+)\*\*/g, '$1').replace(/__([^_\n]+)__/g, '$1');
  out = out.replace(/(^|[^\w*])\*([^*\n]+)\*(?=[^\w*]|$)/g, '$1$2');
  out = out.replace(/`([^`\n]+)`/g, '$1');
  out = out.split('\n').map(line => line.replace(/[ \t]+$/g, '')).join('\n');
  out = out.replace(/\n{3,}/g, '\n\n').trim();
  return out;
}

function parseChineseInt(token) {
  const s = String(token || '').trim();
  if (!s) return null;
  if (/^\d+$/.test(s)) return Number(s);
  const digits = { '零': 0, '〇': 0, '一': 1, '二': 2, '两': 2, '三': 3, '四': 4, '五': 5, '六': 6, '七': 7, '八': 8, '九': 9 };
  const units = { '十': 10, '百': 100, '千': 1000 };
  let total = 0;
  let current = 0;
  let seen = false;
  for (const ch of s) {
    if (Object.hasOwn(digits, ch)) {
      current = digits[ch];
      seen = true;
    } else if (Object.hasOwn(units, ch)) {
      const unit = units[ch];
      total += (current || 1) * unit;
      current = 0;
      seen = true;
    } else {
      return null;
    }
  }
  return seen ? total + current : null;
}

export function splitFanqieChapterTitle(rawTitle, fallbackNumber = 1) {
  const fallback = Math.max(1, Number(fallbackNumber) || 1);
  const raw = sanitizeForFanqie(rawTitle || '').replace(/\s+/g, ' ').trim();
  if (!raw) {
    return { chapterNumber: fallback, title: '', fullHeading: `第${fallback}章` };
  }
  const zhMatch = raw.match(/^第\s*([0-9零〇一二两三四五六七八九十百千]+)\s*[章回节]\s*[:：.\-—·\s]*([\s\S]*)$/);
  if (zhMatch) {
    const parsed = parseChineseInt(zhMatch[1]) || fallback;
    const clean = (zhMatch[2] || '').trim();
    return { chapterNumber: parsed, title: clean, fullHeading: clean ? `第${parsed}章 ${clean}` : `第${parsed}章` };
  }
  const numMatch = raw.match(/^(\d{1,5})\s*[.、:：\-—]\s*([\s\S]+)$/);
  if (numMatch) {
    const parsed = Math.max(1, Number(numMatch[1]) || fallback);
    const clean = numMatch[2].trim();
    return { chapterNumber: parsed, title: clean, fullHeading: `第${parsed}章 ${clean}` };
  }
  return { chapterNumber: fallback, title: raw, fullHeading: `第${fallback}章 ${raw}` };
}

export function formatFanqieBatchTxt(book, chapters, volumeId = null) {
  const volumes = volumeId ? (book.volumes || []).filter(v => v.id === volumeId) : (book.volumes || []);
  if (!volumes.length) throw draftError('not-found', 'The requested volume no longer exists.');
  const allowedVolumeIds = new Set(volumes.map(v => v.id));
  const chapterRefs = Array.isArray(book.chapters) ? book.chapters : [];
  const blocks = [];
  for (let i = 0; i < chapterRefs.length; i++) {
    const ref = chapterRefs[i];
    if (!ref?.hasBody) continue;
    if (volumeId && !allowedVolumeIds.has(ref.volumeId)) continue;
    const stored = chapters instanceof Map ? chapters.get(ref.recordId) : chapters?.[ref.recordId];
    const body = sanitizeForFanqie(stored?.body ?? ref.body ?? '');
    if (!body) continue;
    const { fullHeading } = splitFanqieChapterTitle(stored?.title ?? ref.title ?? '', i + 1);
    blocks.push(`${fullHeading}\n\n${body}`);
  }
  return {
    content: blocks.join('\n\n\n'),
    format: 'fanqie-txt',
    chapterCount: blocks.length,
  };
}

export function formatXhsDraftPayload(note) {
  const title = sanitizeForFanqie(note?.title || '').replace(/\s+/g, ' ').trim();
  const cleanBody = sanitizeForFanqie(note?.body || '');
  const topics = Array.from(new Set(
    (Array.isArray(note?.topics) ? note.topics : [])
      .map(t => String(t || '').replace(/^#+/, '').trim())
      .filter(Boolean)
  )).slice(0, 12);
  const missingTags = topics
    .filter(tag => !cleanBody.includes(`#${tag}`))
    .map(tag => `#${tag}`);
  const body = missingTags.length
    ? (cleanBody ? `${cleanBody}\n\n${missingTags.join(' ')}` : missingTags.join(' '))
    : cleanBody;
  const assetIds = [];
  const seenAssets = new Set();
  for (const page of (Array.isArray(note?.pages) ? note.pages : [])) {
    const assetId = page?.composedAssetId || page?.assetId || '';
    if (assetId && !seenAssets.has(assetId)) {
      seenAssets.add(assetId);
      assetIds.push(assetId);
      if (assetIds.length >= 18) break;
    }
  }
  const titleLength = Array.from(title).length;
  return {
    title,
    titleLength,
    titleOverLimit: titleLength > 20,
    body,
    topics,
    assetIds,
  };
}

function validateAllowedHttpsUrl(rawUrl, defaultUrl, hostCheck, label) {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) return defaultUrl;
  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw draftError('invalid-input', `${label} URL is invalid.`);
  }
  if (parsed.protocol !== 'https:' || parsed.username || parsed.password || !hostCheck(parsed.hostname.toLowerCase())) {
    throw draftError('invalid-input', `Only official HTTPS ${label} URLs are permitted.`);
  }
  return parsed.toString();
}

export function validateFanqieUrl(rawUrl) {
  return validateAllowedHttpsUrl(
    rawUrl,
    DEFAULT_FANQIE_URL,
    host => host === 'fanqienovel.com' || host.endsWith('.fanqienovel.com'),
    'Fanqie Writer'
  );
}

export function validateXhsUrl(rawUrl) {
  return validateAllowedHttpsUrl(
    rawUrl,
    DEFAULT_XHS_URL,
    host => host === 'creator.xiaohongshu.com',
    'Xiaohongshu Creator'
  );
}

function defaultBrowserCandidates(platform = process.platform, env = process.env) {
  if (platform === 'win32') {
    const localAppData = env.LOCALAPPDATA || '';
    return [
      { name: 'Microsoft Edge', path: 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe' },
      { name: 'Microsoft Edge', path: 'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe' },
      { name: 'Google Chrome', path: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe' },
      { name: 'Google Chrome', path: 'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe' },
      ...(localAppData ? [
        { name: 'Google Chrome', path: join(localAppData, 'Google', 'Chrome', 'Application', 'chrome.exe') },
        { name: 'Microsoft Edge', path: join(localAppData, 'Microsoft', 'Edge', 'Application', 'msedge.exe') },
      ] : []),
    ];
  }
  if (platform === 'darwin') {
    return [
      { name: 'Google Chrome', path: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' },
      { name: 'Microsoft Edge', path: '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge' },
    ];
  }
  return [
    { name: 'Google Chrome', path: '/usr/bin/google-chrome' },
    { name: 'Chromium', path: '/usr/bin/chromium' },
    { name: 'Chromium', path: '/usr/bin/chromium-browser' },
    { name: 'Microsoft Edge', path: '/usr/bin/microsoft-edge' },
  ];
}

function hostMatches(url, predicate) {
  try {
    return predicate(new URL(String(url || '')).hostname.toLowerCase());
  } catch {
    return false;
  }
}

function isFanqieHost(url) {
  return hostMatches(url, host => host === 'fanqienovel.com' || host.endsWith('.fanqienovel.com'));
}

function isXhsHost(url) {
  return hostMatches(url, host => host === 'creator.xiaohongshu.com');
}

function mimeToExt(mime) {
  const m = String(mime || '').toLowerCase();
  if (m.includes('jpeg') || m.includes('jpg')) return '.jpg';
  if (m.includes('webp')) return '.webp';
  return '.png';
}

const FANQIE_FILL_SCRIPT = payload => `(() => {
  const data = ${JSON.stringify(payload)};
  const textOf = el => (el?.innerText || el?.textContent || '').replace(/\\s+/g, ' ').trim();
  const isVisible = el => {
    if (!el) return false;
    const style = window.getComputedStyle(el);
    if (!style || style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  };
  const bodyText = textOf(document.body);
  const captchaSel = '.secsdk-captcha-drag-wrapper, #captcha_container, [class*="captcha_verify"], [class*="secsdk-captcha"], [id*="captcha"]';
  const hasCaptchaEl = Array.from(document.querySelectorAll(captchaSel)).some(isVisible);
  if (hasCaptchaEl || /(?:拖动滑块|安全验证|人机验证|完成拼图)/.test(bodyText)) {
    return { status: 'captcha-required', url: location.href };
  }
  const href = location.href.toLowerCase();
  if (href.includes('login') || href.includes('passport') || (!href.includes('/main/writer') && /(?:登录|扫码登录|手机号登录)/.test(bodyText) && !document.querySelector('[contenteditable="true"]'))) {
    return { status: 'login-required', url: location.href };
  }
  const inputs = Array.from(document.querySelectorAll('input:not([type="hidden"]):not([type="checkbox"]):not([type="radio"]):not([type="file"])')).filter(isVisible);
  const numInput = inputs.find(el => /(?:章节号|第几章|章序)/.test((el.placeholder || '') + ' ' + (el.getAttribute('aria-label') || '')) || (el.type === 'number' && el.getBoundingClientRect().width < 140));
  const titleInput = inputs.find(el => el !== numInput && /(?:章节名|章节标题|标题|请输入标题|请输入章节)/.test((el.placeholder || '') + ' ' + (el.getAttribute('aria-label') || '')))
    || inputs.find(el => el !== numInput && el.getBoundingClientRect().width >= 160);
  const editables = Array.from(document.querySelectorAll('[contenteditable="true"]')).filter(isVisible);
  const editor = editables.find(el => el.matches('.ProseMirror, .syl-editor, .editor-content') || el.closest('.ProseMirror, .syl-editor, .editor-content'))
    || editables.sort((a, b) => (b.getBoundingClientRect().height * b.getBoundingClientRect().width) - (a.getBoundingClientRect().height * a.getBoundingClientRect().width))[0]
    || Array.from(document.querySelectorAll('textarea')).filter(isVisible)[0];
  if (!titleInput && !editor) {
    return { status: 'navigate-editor', url: location.href };
  }
  const setNativeVal = (el, val) => {
    const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    const desc = Object.getOwnPropertyDescriptor(proto, 'value');
    if (desc?.set) desc.set.call(el, val);
    else el.value = val;
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  };
  let titleFilled = false;
  if (numInput && data.chapterNumber && !numInput.disabled && !numInput.readOnly) {
    setNativeVal(numInput, String(data.chapterNumber));
  }
  if (titleInput && data.title && !titleInput.disabled && !titleInput.readOnly) {
    titleInput.focus();
    setNativeVal(titleInput, data.title);
    titleFilled = true;
  }
  let bodyFilled = false;
  if (editor && data.body) {
    editor.focus();
    if (editor.tagName === 'TEXTAREA') {
      setNativeVal(editor, data.body);
      bodyFilled = true;
    } else {
      try { document.execCommand('selectAll', false, null); } catch {}
      let inserted = false;
      try { inserted = document.execCommand('insertText', false, data.body); } catch {}
      if (!inserted || !(editor.innerText || '').trim()) {
        editor.innerHTML = '';
        for (const para of data.body.split(/\\n\\n+/)) {
          const p = document.createElement('p');
          p.textContent = para;
          editor.appendChild(p);
        }
        editor.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: data.body }));
      }
      bodyFilled = true;
    }
  }
  let savedClicked = false;
  if (data.autoClickSave && (titleFilled || bodyFilled)) {
    const buttons = Array.from(document.querySelectorAll('button, [role="button"]')).filter(isVisible);
    const saveBtn = buttons.find(btn => {
      const txt = textOf(btn);
      return /^(?:存草稿|保存草稿)$/.test(txt) && !/(?:发布|定时|提交|publish)/i.test(txt) && !btn.disabled && btn.getAttribute('aria-disabled') !== 'true';
    });
    if (saveBtn) {
      saveBtn.click();
      savedClicked = true;
    }
  }
  return {
    status: savedClicked ? 'saved' : 'filled',
    titleFilled,
    bodyFilled,
    filledChars: data.body.length,
    savedClicked,
    url: location.href,
  };
})()`;

const XHS_PREFLIGHT_SCRIPT = () => `(() => {
  const textOf = el => (el?.innerText || el?.textContent || '').replace(/\\s+/g, ' ').trim();
  const isVisible = el => {
    if (!el) return false;
    const style = window.getComputedStyle(el);
    if (!style || style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  };
  const bodyText = textOf(document.body);
  const captchaSel = '.captcha-container, [class*="captcha"], [id*="captcha"], .reds-modal [class*="verify"]';
  if (Array.from(document.querySelectorAll(captchaSel)).some(isVisible) || /(?:安全验证|拖动滑块|人机验证|点击完成验证)/.test(bodyText)) {
    return { status: 'captcha-required', url: location.href };
  }
  const href = location.href.toLowerCase();
  const hasUploadOrEditor = !!document.querySelector('input[type="file"], #post-textarea, [contenteditable="true"], input[placeholder*="标题"]');
  if (href.includes('/login') || (!hasUploadOrEditor && /(?:短信登录|扫码登录|登录小红书)/.test(bodyText))) {
    return { status: 'login-required', url: location.href };
  }
  if (!href.includes('/publish') && !hasUploadOrEditor) {
    return { status: 'navigate-editor', url: location.href };
  }
  const tabs = Array.from(document.querySelectorAll('.creator-tab, [role="tab"], button, span, div')).filter(isVisible);
  const imageTab = tabs.find(el => /^上传图文$/.test(textOf(el)));
  if (imageTab) imageTab.click();
  return { status: 'ready', hasFileInput: !!document.querySelector('input[type="file"]'), url: location.href };
})()`;

const XHS_FILL_SCRIPT = payload => `(() => {
  const data = ${JSON.stringify(payload)};
  const textOf = el => (el?.innerText || el?.textContent || '').replace(/\\s+/g, ' ').trim();
  const isVisible = el => {
    if (!el) return false;
    const style = window.getComputedStyle(el);
    if (!style || style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  };
  const bodyText = textOf(document.body);
  if (/(?:安全验证|拖动滑块|人机验证)/.test(bodyText)) {
    return { status: 'captcha-required', url: location.href };
  }
  const inputs = Array.from(document.querySelectorAll('input:not([type="hidden"]):not([type="file"]):not([type="checkbox"]):not([type="radio"])')).filter(isVisible);
  const titleInput = inputs.find(el => /(?:填写标题|标题)/.test((el.placeholder || '') + ' ' + (el.getAttribute('aria-label') || '')))
    || inputs.find(el => el.matches('.c-input_inner, .d-text'));
  const editables = Array.from(document.querySelectorAll('#post-textarea, [contenteditable="true"]')).filter(isVisible);
  const editor = editables.find(el => el.id === 'post-textarea' || el.matches('.ql-editor, .tiptap, .ProseMirror'))
    || editables.sort((a, b) => (b.getBoundingClientRect().height * b.getBoundingClientRect().width) - (a.getBoundingClientRect().height * a.getBoundingClientRect().width))[0]
    || Array.from(document.querySelectorAll('textarea')).filter(isVisible)[0];
  if (!titleInput && !editor) {
    return { status: 'navigate-editor', url: location.href };
  }
  const setNativeVal = (el, val) => {
    const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    const desc = Object.getOwnPropertyDescriptor(proto, 'value');
    if (desc?.set) desc.set.call(el, val);
    else el.value = val;
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  };
  let titleFilled = false;
  const xhsTitle = Array.from(data.title || '').slice(0, 20).join('');
  if (titleInput && xhsTitle && !titleInput.disabled && !titleInput.readOnly) {
    titleInput.focus();
    setNativeVal(titleInput, xhsTitle);
    titleFilled = true;
  }
  let bodyFilled = false;
  if (editor && data.body) {
    editor.focus();
    if (editor.tagName === 'TEXTAREA') {
      setNativeVal(editor, data.body);
      bodyFilled = true;
    } else {
      try { document.execCommand('selectAll', false, null); } catch {}
      let inserted = false;
      try { inserted = document.execCommand('insertText', false, data.body); } catch {}
      if (!inserted || !(editor.innerText || '').trim()) {
        editor.innerHTML = '';
        for (const para of data.body.split(/\\n+/)) {
          const p = document.createElement('p');
          p.textContent = para;
          editor.appendChild(p);
        }
        editor.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: data.body }));
      }
      bodyFilled = true;
    }
  }
  let savedClicked = false;
  if (data.autoClickSave && (titleFilled || bodyFilled)) {
    const buttons = Array.from(document.querySelectorAll('button, [role="button"]')).filter(isVisible);
    const saveBtn = buttons.find(btn => {
      const txt = textOf(btn);
      return /^(?:暂存离开|存草稿|保存草稿)$/.test(txt) && !/(?:发布|定时|提交|publish)/i.test(txt) && !btn.disabled && btn.getAttribute('aria-disabled') !== 'true';
    });
    if (saveBtn) {
      saveBtn.click();
      savedClicked = true;
    }
  }
  return {
    status: savedClicked ? 'saved' : 'filled',
    titleFilled,
    bodyFilled,
    filledChars: data.body.length,
    savedClicked,
    url: location.href,
  };
})()`;

export function createBrowserDraftsService(options = {}) {
  const getAsset = typeof options.getAsset === 'function' ? options.getAsset : () => undefined;
  const spawnImpl = options.spawnImpl || spawn;
  const fetchImpl = options.fetchImpl || globalThis.fetch;
  const wsFactory = options.wsFactory || (url => new WebSocket(url));
  const existsSyncImpl = options.existsSyncImpl || existsSync;
  const platform = options.platform || process.platform;
  const port = Number(options.port || 19222);
  const profileDir = options.profileDir || join(homedir(), '.dsh-creator-studio', 'creator-browser-profile');
  const stagingRoot = options.stagingRoot || join(tmpdir(), 'dsh-creator-studio-xhs');
  const browserPathOverride = options.browserPathOverride || '';

  const detectLocalBrowser = () => {
    if (browserPathOverride) {
      return { available: true, name: 'Browser', path: browserPathOverride };
    }
    const candidates = defaultBrowserCandidates(platform);
    for (const item of candidates) {
      if (existsSyncImpl(item.path)) return { available: true, name: item.name, path: item.path };
    }
    return { available: false, name: '', path: '' };
  };

  const fetchJson = async (path, method = 'GET', timeoutMs = 2500) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetchImpl(`http://127.0.0.1:${port}${path}`, { method, signal: controller.signal });
      if (!res.ok) return null;
      return await res.json();
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  };

  const isRunning = async () => !!(await fetchJson('/json/version', 'GET', 1800));

  const listTargets = async () => {
    const list = await fetchJson('/json/list', 'GET', 2500);
    return Array.isArray(list) ? list.filter(t => t && t.type === 'page') : [];
  };

  const cdpSession = async (wsUrl, fn, timeoutMs = 20000) => {
    if (!wsUrl) throw draftError('browser-unavailable', 'Tab debugger WebSocket URL is unavailable.');
    const ws = wsFactory(wsUrl);
    let nextId = 1;
    const pending = new Map();
    const cleanups = [];
    const closeQuiet = () => { try { ws.close(); } catch {} };
    const timer = setTimeout(() => {
      for (const [, entry] of pending) entry.reject(draftError('timeout', 'Browser command timed out.'));
      pending.clear();
      closeQuiet();
    }, timeoutMs);

    try {
      await new Promise((resolve, reject) => {
        const onOpen = () => resolve();
        const onError = () => reject(draftError('browser-unavailable', 'Failed to connect to browser debugger.'));
        ws.addEventListener('open', onOpen, { once: true });
        ws.addEventListener('error', onError, { once: true });
        cleanups.push(() => {
          ws.removeEventListener('open', onOpen);
          ws.removeEventListener('error', onError);
        });
      });

      const onMessage = event => {
        let msg;
        try { msg = JSON.parse(String(event.data || '{}')); } catch { return; }
        if (msg.id && pending.has(msg.id)) {
          const entry = pending.get(msg.id);
          pending.delete(msg.id);
          if (msg.error) entry.reject(draftError('browser-cdp-error', msg.error.message || 'Browser CDP error'));
          else entry.resolve(msg.result);
        }
      };
      ws.addEventListener('message', onMessage);
      cleanups.push(() => ws.removeEventListener('message', onMessage));

      const send = (method, params = {}) => new Promise((resolve, reject) => {
        const id = nextId++;
        pending.set(id, { resolve, reject });
        try {
          ws.send(JSON.stringify({ id, method, params }));
        } catch (err) {
          pending.delete(id);
          reject(err);
        }
      });

      return await fn(send);
    } finally {
      clearTimeout(timer);
      for (const fnClean of cleanups) fnClean();
      closeQuiet();
    }
  };

  const openPlatformBrowser = async (targetUrl, matcher) => {
    const browser = detectLocalBrowser();
    if (!browser.available) {
      throw draftError('browser-unavailable', '未检测到本机 Edge 或 Chrome 浏览器。');
    }
    const running = await isRunning();
    if (running) {
      const targets = await listTargets();
      const existing = targets.find(t => matcher(t.url));
      if (existing?.webSocketDebuggerUrl) {
        await cdpSession(existing.webSocketDebuggerUrl, async send => {
          await send('Page.bringToFront');
          if (targetUrl && existing.url !== targetUrl && !existing.url?.includes('/publish')) {
            await send('Page.navigate', { url: targetUrl });
          }
        }).catch(() => {});
      } else {
        const encoded = encodeURIComponent(targetUrl);
        const created = await fetchJson(`/json/new?${encoded}`, 'PUT', 3500)
          || await fetchJson(`/json/new?${encoded}`, 'GET', 3500);
        if (created?.webSocketDebuggerUrl) {
          await cdpSession(created.webSocketDebuggerUrl, send => send('Page.bringToFront')).catch(() => {});
        }
      }
      return { browser, running: true };
    }

    await mkdir(profileDir, { recursive: true });
    const child = spawnImpl(browser.path, [
      `--remote-debugging-port=${port}`,
      `--user-data-dir=${profileDir}`,
      '--no-first-run',
      '--no-default-browser-check',
      targetUrl,
    ], { detached: true, stdio: 'ignore' });
    child?.unref?.();

    const deadline = Date.now() + 8000;
    while (Date.now() < deadline) {
      if (await isRunning()) return { browser, running: true };
      await new Promise(r => setTimeout(r, 300));
    }
    return { browser, running: await isRunning() };
  };

  const fanqieStatus = async () => {
    const browser = detectLocalBrowser();
    const running = await isRunning();
    if (!running) {
      return { browserAvailable: browser.available, browserName: browser.name, running: false, loggedIn: false, onEditorPage: false, tabUrl: '', tabTitle: '', profileDir };
    }
    const targets = await listTargets();
    const tab = targets.find(t => isFanqieHost(t.url) && /\/publish|\/chapter|\/editor/i.test(t.url))
      || targets.find(t => isFanqieHost(t.url));
    const tabUrl = tab?.url || '';
    const lower = tabUrl.toLowerCase();
    const loggedIn = !!tab && lower.includes('/main/writer') && !lower.includes('login') && !lower.includes('passport');
    const onEditorPage = !!tab && /\/publish|\/chapter|\/editor/i.test(lower);
    return {
      browserAvailable: browser.available,
      browserName: browser.name,
      running: true,
      loggedIn,
      onEditorPage,
      tabUrl,
      tabTitle: tab?.title || '',
      profileDir,
    };
  };

  const fanqieOpen = async ({ url } = {}) => {
    const targetUrl = validateFanqieUrl(url);
    await openPlatformBrowser(targetUrl, isFanqieHost);
    return { ...(await fanqieStatus()), opened: true, url: targetUrl };
  };

  const fanqiePushDraft = async ({ chapterNumber = 1, title = '', body = '', editorUrl = '', autoClickSave = true } = {}) => {
    const cleanBody = sanitizeForFanqie(body);
    if (!cleanBody) throw draftError('invalid-input', '章节正文为空，请先写作或生成正文。');
    if (editorUrl) validateFanqieUrl(editorUrl);
    const parsedTitle = splitFanqieChapterTitle(title, chapterNumber);
    const running = await isRunning();
    if (!running) {
      return { status: 'browser-not-running', titleFilled: false, bodyFilled: false, filledChars: 0, savedClicked: false };
    }
    const targets = await listTargets();
    const tab = targets.find(t => isFanqieHost(t.url) && /\/publish|\/chapter|\/editor/i.test(t.url))
      || targets.find(t => isFanqieHost(t.url));
    if (!tab?.webSocketDebuggerUrl) {
      return { status: 'navigate-editor', titleFilled: false, bodyFilled: false, filledChars: 0, savedClicked: false };
    }
    return await cdpSession(tab.webSocketDebuggerUrl, async send => {
      await send('Page.bringToFront');
      const res = await send('Runtime.evaluate', {
        expression: FANQIE_FILL_SCRIPT({
          chapterNumber: parsedTitle.chapterNumber,
          title: parsedTitle.title || parsedTitle.fullHeading,
          body: cleanBody,
          autoClickSave: autoClickSave !== false,
        }),
        returnByValue: true,
        awaitPromise: true,
      });
      return res?.result?.value || { status: 'navigate-editor', titleFilled: false, bodyFilled: false, filledChars: 0, savedClicked: false };
    });
  };

  const xhsStatus = async () => {
    const browser = detectLocalBrowser();
    const running = await isRunning();
    if (!running) {
      return { browserAvailable: browser.available, browserName: browser.name, running: false, loggedIn: false, onEditorPage: false, tabUrl: '', tabTitle: '', profileDir };
    }
    const targets = await listTargets();
    const tab = targets.find(t => isXhsHost(t.url) && t.url.toLowerCase().includes('/publish'))
      || targets.find(t => isXhsHost(t.url));
    const tabUrl = tab?.url || '';
    const lower = tabUrl.toLowerCase();
    const loggedIn = !!tab && !lower.includes('/login');
    const onEditorPage = !!tab && lower.includes('/publish');
    return {
      browserAvailable: browser.available,
      browserName: browser.name,
      running: true,
      loggedIn,
      onEditorPage,
      tabUrl,
      tabTitle: tab?.title || '',
      profileDir,
    };
  };

  const xhsOpen = async ({ url } = {}) => {
    const targetUrl = validateXhsUrl(url);
    await openPlatformBrowser(targetUrl, isXhsHost);
    return { ...(await xhsStatus()), opened: true, url: targetUrl };
  };

  const stageXhsImages = async (noteId, assetIds) => {
    const safeId = String(noteId || 'note').replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 64) || 'note';
    const noteDir = join(stagingRoot, safeId);
    await rm(noteDir, { recursive: true, force: true }).catch(() => {});
    await mkdir(noteDir, { recursive: true });
    const staged = [];
    for (let i = 0; i < assetIds.length; i++) {
      const asset = getAsset(assetIds[i]);
      if (!asset?.data) continue;
      const ext = mimeToExt(asset.mime);
      const filePath = join(noteDir, `${String(i + 1).padStart(2, '0')}${ext}`);
      await writeFile(filePath, Buffer.from(asset.data, 'base64'));
      staged.push(filePath);
    }
    return staged;
  };

  const xhsPushDraft = async ({ note, editorUrl = '', autoClickSave = true } = {}) => {
    if (editorUrl) validateXhsUrl(editorUrl);
    const payload = formatXhsDraftPayload(note);
    if (!payload.title && !payload.body) {
      throw draftError('invalid-input', '笔记标题与正文均为空，请先撰写内容。');
    }
    const running = await isRunning();
    if (!running) {
      return { status: 'browser-not-running', uploadedImages: 0, titleFilled: false, bodyFilled: false, filledChars: 0, savedClicked: false };
    }
    const targets = await listTargets();
    const tab = targets.find(t => isXhsHost(t.url) && t.url.toLowerCase().includes('/publish'))
      || targets.find(t => isXhsHost(t.url));
    if (!tab?.webSocketDebuggerUrl) {
      return { status: 'navigate-editor', uploadedImages: 0, titleFilled: false, bodyFilled: false, filledChars: 0, savedClicked: false };
    }
    const stagedFiles = payload.assetIds.length ? await stageXhsImages(note?.id, payload.assetIds) : [];
    return await cdpSession(tab.webSocketDebuggerUrl, async send => {
      await send('Page.bringToFront');
      const pre = await send('Runtime.evaluate', {
        expression: XHS_PREFLIGHT_SCRIPT(),
        returnByValue: true,
        awaitPromise: true,
      });
      const preVal = pre?.result?.value || {};
      if (preVal.status && preVal.status !== 'ready') {
        return { ...preVal, uploadedImages: 0, titleFilled: false, bodyFilled: false, filledChars: 0, savedClicked: false };
      }

      let uploadedImages = 0;
      if (stagedFiles.length > 0) {
        const doc = await send('DOM.getDocument', { depth: -1 });
        const rootId = doc?.root?.nodeId;
        if (rootId) {
          const inputNode = await send('DOM.querySelector', {
            nodeId: rootId,
            selector: 'input[type="file"][accept*="image"], input.upload-input[type="file"], input[type="file"]',
          }).catch(() => null);
          if (inputNode?.nodeId) {
            await send('DOM.setFileInputFiles', { nodeId: inputNode.nodeId, files: stagedFiles });
            uploadedImages = stagedFiles.length;
            await new Promise(r => setTimeout(r, 1500));
          }
        }
      }

      const filled = await send('Runtime.evaluate', {
        expression: XHS_FILL_SCRIPT({
          title: payload.title,
          body: payload.body,
          autoClickSave: autoClickSave !== false,
        }),
        returnByValue: true,
        awaitPromise: true,
      });
      const val = filled?.result?.value || { status: 'navigate-editor', titleFilled: false, bodyFilled: false, filledChars: 0, savedClicked: false };
      return { ...val, uploadedImages };
    }, 30000);
  };

  return {
    detectLocalBrowser,
    fanqieStatus,
    fanqieOpen,
    fanqiePushDraft,
    xhsStatus,
    xhsOpen,
    xhsPushDraft,
    stageXhsImages,
    listTargets,
    readdir,
  };
}
