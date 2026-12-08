// Subscription CLI & Direct API Agent Provider Hub (Codex / Claude / Gemini / Custom OpenAI-Anthropic-Google Endpoints).
// Secrets live strictly in DSH ctx.credentials under single-slash "<scope>/<id>" keys; public records never expose tokens.
import { spawn } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { access, copyFile, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

export const PROVIDER_KEY_SCOPE = 'creator-studio-ddb4-provider-api';
export const SUB_PROVIDER_PREFIX = 'sub:';

export const DEFAULT_AGENT_PROVIDERS = [
  {
    id: 'codex-default',
    kind: 'codex',
    name: 'Codex',
    enabled: true,
    executable: 'codex',
    homeDir: '~/.codex',
    isolatedHomeDir: '',
    launchArgs: '',
    apiBaseUrl: '',
    envText: '',
    models: ['gpt-6.2-sol', 'gpt-6.2-astra', 'gpt-6.1-terra', 'gpt-6.1-sol', 'gpt-6-luna'],
  },
  {
    id: 'claude-default',
    kind: 'claude',
    name: 'Claude',
    enabled: true,
    executable: 'claude',
    homeDir: '~/.claude',
    isolatedHomeDir: '',
    launchArgs: '',
    apiBaseUrl: '',
    envText: '',
    models: ['claude-opus-5-5', 'claude-sonnet-5-5', 'claude-fable-5-2', 'claude-haiku-5-5'],
  },
  {
    id: 'gemini-default',
    kind: 'gemini',
    name: 'Google AI · Gemini',
    enabled: true,
    executable: 'gemini',
    homeDir: '~/.gemini',
    isolatedHomeDir: '',
    launchArgs: '',
    apiBaseUrl: 'https://generativelanguage.googleapis.com/v1beta',
    envText: '',
    models: ['gemini-4-carbon', 'gemini-4-hydrogen', 'gemini-4-argon', 'gemini-3.5-flash-lite'],
  },
  {
    id: 'antigravity-default',
    kind: 'antigravity',
    name: 'Google Antigravity (AI Pro)',
    enabled: true,
    executable: 'agy',
    homeDir: '~/.gemini/antigravity-cli',
    isolatedHomeDir: '',
    launchArgs: '',
    apiBaseUrl: '',
    envText: '',
    models: ['gemini-4-neon-high', 'gemini-4-carbon-high', 'gemini-4-hydrogen-high', 'claude-sonnet-5-5-high'],
  },
];

function fail(code, message) {
  const err = new Error(message);
  err.code = code;
  throw err;
}

export function providerCredentialKey(providerId) {
  const clean = String(providerId || '').trim();
  if (!clean || clean.length > 120 || /[\u0000-\u001f\u007f]/.test(clean)) {
    fail('invalid-input', 'Invalid agent provider identifier.');
  }
  return PROVIDER_KEY_SCOPE + '/p-' + createHash('sha256').update(clean).digest('hex');
}

export function expandUserPath(rawPath) {
  const trimmed = String(rawPath || '').trim();
  if (!trimmed) return '';
  if (/[\u0000-\u001f\u007f]/.test(trimmed)) fail('invalid-input', 'Path cannot contain control characters.');
  const home = os.homedir();
  if (trimmed === '~') return home;
  if (trimmed.startsWith('~/') || trimmed.startsWith('~\\')) {
    return path.resolve(home, trimmed.slice(2));
  }
  return path.resolve(trimmed);
}

const BLOCKED_ENV_KEYS = new Set([
  'NODE_OPTIONS', 'NODE_EXTRA_CA_CERTS', 'UV_USE_IO_URING', 'ELECTRON_RUN_AS_NODE',
  'LD_PRELOAD', 'LD_LIBRARY_PATH', 'DYLD_INSERT_LIBRARIES', 'DYLD_LIBRARY_PATH',
  'PYTHONSTARTUP', 'PYTHONPATH', 'COMSPEC', 'PATHEXT', 'PATH', 'HOME', 'USERPROFILE',
  'BASH_ENV', 'ENV', 'IFS',
]);

export function parseEnvLines(envText = '') {
  const out = {};
  for (const rawLine of String(envText || '').split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq <= 0) continue;
    const k = line.slice(0, eq).trim();
    const v = line.slice(eq + 1).trim().replace(/^["']|["']$/g, '');
    if (/^[A-Za-z_][A-Za-z0-9_]{0,80}$/.test(k) && !BLOCKED_ENV_KEYS.has(k.toUpperCase()) && !/[\u0000-\u001f\u007f]/.test(v)) {
      out[k] = v;
    }
  }
  return out;
}

const SAFE_CLI_MODEL_RE = /^[A-Za-z0-9][A-Za-z0-9._:@/+-]{0,199}$/;
const UNSAFE_SHELL_ARG_RE = /[;&|`$<>^%()"\r\n]/;
const UNSAFE_CMD_ARG_RE = /[\r\n&|<>^%!`$]/;

function isLoopbackHost(hostname = '') {
  const host = String(hostname || '').trim().toLowerCase().replace(/^\[|\]$/g, '');
  return host === 'localhost' || host === '127.0.0.1' || host === '::1';
}

function validateSafeProviderBaseUrl(rawUrl, fallback = '') {
  const input = String(rawUrl || '').trim() || fallback;
  if (!input) return '';
  let url;
  try { url = new URL(input); } catch {
    fail('invalid-input', 'API 端点地址格式无效。');
  }
  if (url.username || url.password || url.search || url.hash) {
    fail('invalid-input', 'API 端点地址不能包含账号、密码、查询参数或片段。');
  }
  if (url.protocol === 'https:' || (url.protocol === 'http:' && isLoopbackHost(url.hostname))) {
    return url.href.replace(/\/+$/, '');
  }
  fail('invalid-input', 'API 端点仅支持 HTTPS 地址（或本地回环 HTTP 地址）。');
}

async function readBoundedJson(res, maxBytes = 8 * 1024 * 1024) {
  const cl = Number(res?.headers?.get?.('content-length'));
  if (Number.isFinite(cl) && cl > maxBytes) {
    try { await res.body?.cancel?.(); } catch {}
    fail('model-failed', 'Provider response exceeded maximum allowed size.');
  }
  if (res?.body?.getReader) {
    const reader = res.body.getReader();
    const chunks = [];
    let size = 0;
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > maxBytes) {
          try { await reader.cancel(); } catch {}
          fail('model-failed', 'Provider response exceeded maximum allowed size.');
        }
        chunks.push(Buffer.from(value));
      }
    } finally {
      try { reader.releaseLock(); } catch {}
    }
    try { return JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { return {}; }
  }
  if (typeof res?.text === 'function') {
    const txt = await res.text();
    if (Buffer.byteLength(txt, 'utf8') > maxBytes) fail('model-failed', 'Provider response exceeded maximum allowed size.');
    try { return JSON.parse(txt); } catch { return {}; }
  }
  if (typeof res?.json === 'function') {
    return await res.json().catch(() => ({}));
  }
  return {};
}

export function maskEmail(raw) {
  const s = String(raw || '').trim();
  const m = /^([^@\s]+)@([^@\s]+)$/.exec(s);
  if (!m) return s.slice(0, 48);
  const [, local, domain] = m;
  const head = local.slice(0, Math.min(2, local.length));
  return `${head}${'*'.repeat(Math.max(3, Math.min(6, local.length - head.length)))}@${domain}`;
}

function splitLaunchArgs(raw = '') {
  const tokens = [];
  const re = /"([^"]*)"|'([^']*)'|(\S+)/g;
  let m;
  while ((m = re.exec(String(raw || ''))) !== null) {
    tokens.push(m[1] ?? m[2] ?? m[3]);
  }
  return tokens.slice(0, 24);
}

function enrichProcessPath(env) {
  const pathKey = Object.keys(env).find(k => k.toLowerCase() === 'path') || (process.platform === 'win32' ? 'Path' : 'PATH');
  const sep = process.platform === 'win32' ? ';' : ':';
  const existing = String(env[pathKey] || '').split(sep).filter(Boolean);
  const existingLower = new Set(existing.map(p => process.platform === 'win32' ? p.toLowerCase() : p));
  const home = os.homedir();
  const extras = process.platform === 'win32'
    ? [
        path.join(env.APPDATA || path.join(home, 'AppData', 'Roaming'), 'npm'),
        path.join(home, '.local', 'bin'),
      ]
    : [
        path.join(home, '.local', 'bin'),
        '/opt/homebrew/bin',
        '/usr/local/bin',
      ];
  for (const dir of extras) {
    const key = process.platform === 'win32' ? dir.toLowerCase() : dir;
    if (dir && !existingLower.has(key)) {
      existing.push(dir);
      existingLower.add(key);
    }
  }
  env[pathKey] = existing.join(sep);
  return env;
}

export function resolveGeminiPaths(provider = {}) {
  const defaultGeminiDir = path.join(os.homedir(), '.gemini');
  const isolated = expandUserPath(provider.isolatedHomeDir || '');
  if (isolated) {
    return { geminiCliHome: isolated, configDir: path.join(isolated, '.gemini') };
  }
  const home = expandUserPath(provider.homeDir || '');
  if (!home || home.toLowerCase() === defaultGeminiDir.toLowerCase()) {
    return { geminiCliHome: '', configDir: defaultGeminiDir };
  }
  if (path.basename(home).toLowerCase() === '.gemini') {
    return { geminiCliHome: path.dirname(home), configDir: home };
  }
  return { geminiCliHome: home, configDir: path.join(home, '.gemini') };
}

function buildProviderEnv(provider, apiKey = '') {
  const baseEnv = enrichProcessPath({ ...process.env, ...parseEnvLines(provider.envText) });
  let effectiveHome = expandUserPath(provider.isolatedHomeDir || provider.homeDir || '');
  if (provider.kind === 'codex') {
    if (effectiveHome) baseEnv.CODEX_HOME = effectiveHome;
    if (apiKey) baseEnv.OPENAI_API_KEY = apiKey;
    if (provider.apiBaseUrl?.trim()) baseEnv.OPENAI_BASE_URL = provider.apiBaseUrl.trim();
  } else if (provider.kind === 'claude') {
    if (effectiveHome) baseEnv.CLAUDE_CONFIG_DIR = effectiveHome;
    if (apiKey) baseEnv.ANTHROPIC_API_KEY = apiKey;
    if (provider.apiBaseUrl?.trim()) baseEnv.ANTHROPIC_BASE_URL = provider.apiBaseUrl.trim();
  } else if (provider.kind === 'gemini') {
    const { geminiCliHome, configDir } = resolveGeminiPaths(provider);
    if (geminiCliHome) baseEnv.GEMINI_CLI_HOME = geminiCliHome;
    else delete baseEnv.GEMINI_CLI_HOME;
    effectiveHome = geminiCliHome || configDir;
    if (apiKey) baseEnv.GEMINI_API_KEY = apiKey;
  }
  return { env: baseEnv, effectiveHome };
}

async function fileExists(filePath) {
  if (!filePath) return false;
  try { await access(filePath); return true; } catch { return false; }
}

export function resolveAntigravityPaths(provider = {}) {
  const isolated = expandUserPath(provider.isolatedHomeDir || '');
  const safeId = String(provider.id || 'antigravity-default').replace(/[^A-Za-z0-9._-]/g, '_');
  const profileDir = isolated || path.join(os.homedir(), '.antigravity-studio', safeId);
  const acpDir = path.join(profileDir, 'antigravity-acp');
  const tokenPaths = [
    path.join(acpDir, 'antigravity-oauth-token'),
    path.join(acpDir, 'acp_token.json'),
  ];
  return {
    isIsolated: !!isolated,
    profileDir,
    acpDir,
    tokenPath: tokenPaths[0],
    tokenPaths,
    authStatePath: path.join(acpDir, 'cache', 'acp-auth-state.json'),
  };
}

const AGY_REMOVED_ENV_KEYS = new Set([
  'GEMINI_API_KEY', 'GOOGLE_API_KEY', 'GOOGLE_APPLICATION_CREDENTIALS',
  'GOOGLE_CLOUD_PROJECT', 'GOOGLE_CLOUD_LOCATION', 'GOOGLE_CLOUD_QUOTA_PROJECT',
  'GOOGLE_GENAI_USE_VERTEXAI', 'GCLOUD_PROJECT', 'CLOUDSDK_CORE_PROJECT',
  'AGY_ACP_CCPA_PROJECT', 'AGY_ACP_ENABLE_OAUTH', 'GEMINI_HOME',
  'AGY_ACP_FORCE_FILE_STORAGE', 'AGY_CLI_DISABLE_AUTO_UPDATE',
  'BROWSER', 'PYTHONUNBUFFERED', 'ELECTRON_RUN_AS_NODE', 'CHROME_CRASHPAD_PIPE_NAME',
]);

export function buildAntigravityIsolatedEnv(baseEnv = {}, profileDir = '') {
  const environment = {};
  for (const [key, value] of Object.entries(baseEnv)) {
    if (!AGY_REMOVED_ENV_KEYS.has(key.toUpperCase())) environment[key] = value;
  }
  return {
    ...environment,
    SSH_CONNECTION: baseEnv.SSH_CONNECTION || '127.0.0.1 0 127.0.0.1 0',
    GEMINI_HOME: profileDir,
    AGY_ACP_FORCE_FILE_STORAGE: '1',
    AGY_CLI_DISABLE_AUTO_UPDATE: 'true',
    PYTHONUNBUFFERED: '1',
  };
}

export function validateAntigravityLoginResponse(pending, rawResponse) {
  const value = String(rawResponse || '').trim();
  if (!value) return '';
  if (/^[\w./~-]{1,2048}$/.test(value)) return value;
  if (value.length > 16384 || /\s/.test(value)) return '';
  try {
    const url = new URL(value);
    const expectedRedirect = pending?.redirectUri || 'https://antigravity.google/oauth-callback';
    if (`${url.origin}${url.pathname}` !== expectedRedirect || url.username || url.password) return '';
    if (pending?.state) {
      const states = url.searchParams.getAll('state');
      if (states.length !== 1 || states[0] !== pending.state) return '';
    }
    const codes = url.searchParams.getAll('code');
    if (codes.length !== 1 || !codes[0]) return '';
    return value;
  } catch {
    return '';
  }
}

async function inspectAntigravityTokenFile(pathsOrPath) {
  const tokenPaths = typeof pathsOrPath === 'string'
    ? [pathsOrPath]
    : (Array.isArray(pathsOrPath?.tokenPaths) ? pathsOrPath.tokenPaths : []);
  const authStatePath = typeof pathsOrPath === 'string' ? '' : (pathsOrPath?.authStatePath || '');
  let found = false;
  let identity = '';
  for (const candidate of tokenPaths) {
    try {
      const content = await readFile(candidate, 'utf8');
      if (!content || !content.trim()) continue;
      found = true;
      try {
        const raw = JSON.parse(content);
        if (raw && typeof raw === 'object') {
          if (typeof raw.email === 'string' && raw.email.trim()) identity = maskEmail(raw.email.trim());
          else if (typeof raw.id_token === 'string') identity = parseJwtPublicIdentity(raw.id_token)?.email || '';
        }
      } catch {}
      break;
    } catch {}
  }
  if (!found) return null;
  if (!identity && authStatePath) {
    try {
      const stateRaw = JSON.parse(await readFile(authStatePath, 'utf8'));
      const acct = stateRaw?.email || stateRaw?.account || '';
      if (typeof acct === 'string' && acct.includes('@')) identity = maskEmail(acct.trim());
    } catch {}
  }
  return { exists: true, identity };
}

export async function prepareIsolatedHome(provider) {
  if (provider.kind === 'antigravity') {
    const { profileDir, acpDir } = resolveAntigravityPaths(provider);
    await mkdir(acpDir, { recursive: true });
    await writeFile(path.join(acpDir, 'settings.json'), '{"auth":{"type":"oauth-personal"}}\n', 'utf8');
    return profileDir;
  }
  if (provider.kind === 'gemini') {
    const { geminiCliHome, configDir } = resolveGeminiPaths(provider);
    await mkdir(configDir, { recursive: true });
    const settingsPath = path.join(configDir, 'settings.json');
    if (!(await fileExists(settingsPath))) {
      try { await writeFile(settingsPath, '{}', 'utf8'); } catch {}
    }
    return geminiCliHome || configDir;
  }
  const isolated = expandUserPath(provider.isolatedHomeDir || '');
  const shared = expandUserPath(provider.homeDir || '');
  const target = isolated || shared;
  if (!target) return '';
  await mkdir(target, { recursive: true });
  if (isolated && provider.kind === 'codex' && shared && shared !== isolated) {
    const srcCfg = path.join(shared, 'config.toml');
    const dstCfg = path.join(isolated, 'config.toml');
    if ((await fileExists(srcCfg)) && !(await fileExists(dstCfg))) {
      try { await copyFile(srcCfg, dstCfg); } catch {}
    }
  }
  return target;
}

export function parseAgyModelsOutput(rawText = '') {
  const models = [];
  const seen = new Set();
  for (const line of String(rawText || '').split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const match = /^([A-Za-z0-9][A-Za-z0-9._:@/+-]{1,120})\t(.+)$/.exec(trimmed);
    if (!match) continue;
    const id = match[1].trim();
    if (!seen.has(id)) {
      seen.add(id);
      models.push(id);
      if (models.length >= 40) break;
    }
  }
  return models;
}

function resolveAgyExecutable(rawExe = 'agy') {
  const clean = String(rawExe || '').trim() || 'agy';
  return (process.platform === 'win32' && clean.toLowerCase() === 'agy') ? 'agy.exe' : clean;
}

export function extractAuthUrl(rawText = '') {
  const clean = String(rawText || '').replace(/\x1b\[[0-9;?]*[ -/]*[@-~]/g, '');
  const matches = clean.match(/https:\/\/[^\s"'<>`]+/gi) || [];
  const candidates = matches
    .map(u => u.replace(/[.,;)\]}>]+$/, ''))
    .filter(u => !/^https:\/\/(localhost|127\.0\.0\.1)(:|\/|$)/i.test(u));
  if (!candidates.length) return '';
  return candidates.find(u => /oauth|authorize|login|auth\.openai\.com|claude\.ai|anthropic\.com|accounts\.google\.com/i.test(u))
    || candidates[0];
}

function psSingleQuote(value) {
  return `'${String(value || '').replace(/'/g, "''")}'`;
}

function psEncodedCommand(script) {
  return Buffer.from(String(script || ''), 'utf16le').toString('base64');
}

function openExternalUrl(url, spawnImpl = spawn) {
  const clean = String(url || '').trim();
  if (!/^https?:\/\/[^\s"'<>]+$/i.test(clean)) return false;
  try {
    if (process.platform === 'win32') {
      const encoded = psEncodedCommand(`Start-Process -FilePath ${psSingleQuote(clean)}`);
      const child = spawnImpl('powershell.exe', ['-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-EncodedCommand', encoded], {
        windowsHide: true,
        stdio: 'ignore',
      });
      child.unref?.();
      return true;
    }
    const opener = process.platform === 'darwin' ? 'open' : 'xdg-open';
    const child = spawnImpl(opener, [clean], { detached: true, stdio: 'ignore' });
    child.unref?.();
    return true;
  } catch {
    return false;
  }
}

function runCliCommand(executable, args, { env, stdinText = '', timeoutMs = 8000, signal, spawnImpl = spawn } = {}) {
  if (signal?.aborted) {
    return Promise.resolve({ ok: false, code: -1, stdout: '', stderr: 'Aborted', aborted: true });
  }
  return new Promise((resolve) => {
    const exe = String(executable || '').trim();
    if (!exe || UNSAFE_SHELL_ARG_RE.test(exe)) {
      resolve({ ok: false, code: -1, stdout: '', stderr: 'Invalid executable path', notFound: true });
      return;
    }
    const isWin = process.platform === 'win32';
    // On Windows, npm global CLIs (codex, claude, gemini) are .cmd shims; run via cmd.exe /d /s /c safely when bare name.
    const useCmdShim = isWin && !exe.toLowerCase().endsWith('.exe') && !exe.includes('/') && !exe.includes('\\');
    const cleanArgs = (Array.isArray(args) ? args : []).map(a => String(a ?? ''));
    if (useCmdShim && cleanArgs.some(a => UNSAFE_CMD_ARG_RE.test(a))) {
      resolve({ ok: false, code: -1, stdout: '', stderr: 'Invalid command arguments' });
      return;
    }
    const child = useCmdShim
      ? spawnImpl(process.env.ComSpec || 'cmd.exe', ['/d', '/s', '/c', exe, ...cleanArgs], { env, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] })
      : spawnImpl(exe, cleanArgs, { env, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });

    let stdout = '', stderr = '', settled = false, timedOut = false;
    const killTree = () => {
      try {
        if (isWin && child?.pid) {
          const killer = spawnImpl('taskkill', ['/F', '/T', '/PID', String(child.pid)], { windowsHide: true, stdio: 'ignore' });
          killer.unref?.();
        } else {
          child?.kill?.();
        }
      } catch {}
    };
    const finish = result => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      signal?.removeEventListener?.('abort', onAbort);
      resolve(result);
    };
    const onAbort = () => {
      killTree();
      finish({ ok: false, code: -1, stdout, stderr: 'Aborted', aborted: true });
    };
    signal?.addEventListener?.('abort', onAbort, { once: true });
    const timer = setTimeout(() => {
      timedOut = true;
      killTree();
      finish({ ok: false, code: -1, stdout, stderr: stderr || 'Timed out', timedOut: true });
    }, timeoutMs);
    timer.unref?.();

    child.stdout?.on('data', chunk => { if (stdout.length < 2_000_000) stdout += chunk.toString('utf8'); });
    child.stderr?.on('data', chunk => { if (stderr.length < 200_000) stderr += chunk.toString('utf8'); });
    child.on('error', err => {
      finish({ ok: false, code: -1, stdout, stderr: err?.message || String(err), notFound: err?.code === 'ENOENT' });
    });
    child.on('close', exitCode => {
      if (timedOut) return;
      const combined = (stdout + '\n' + stderr).trim();
      const winNotFound = isWin && exitCode !== 0 && /不是内部或外部命令|is not recognized as an internal or external command/i.test(combined);
      finish({ ok: exitCode === 0, code: exitCode ?? -1, stdout, stderr, notFound: winNotFound });
    });
    if (stdinText) {
      try { child.stdin?.write?.(stdinText, 'utf8'); } catch {}
    }
    try { child.stdin?.end?.(); } catch {}
  });
}

function parseVersionNumber(raw) {
  const s = String(raw || '').trim();
  const m = /v?(\d+\.\d+\.\d+(?:-[a-zA-Z0-9.]+)?)/.exec(s);
  return m ? `v${m[1]}` : '';
}

/** Extract ONLY non-secret public display metadata (masked email + plan tier) if an auth file has JWT claims. */
function parseJwtPublicIdentity(jwtString) {
  if (typeof jwtString !== 'string' || !jwtString.includes('.')) return null;
  try {
    const parts = jwtString.split('.');
    if (parts.length < 2) return null;
    const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
    const email = payload.email || payload['https://api.openai.com/profile']?.email || '';
    const authClaim = payload['https://api.openai.com/auth'] || {};
    const planType = authClaim.chatgpt_plan_type || payload.plan_type || '';
    const planLabel = planType
      ? (`ChatGPT ${String(planType).charAt(0).toUpperCase() + String(planType).slice(1)} Subscription`)
      : '';
    return {
      email: email ? maskEmail(email) : '',
      plan: planLabel,
    };
  } catch {
    return null;
  }
}

async function inspectCodexAuthFile(homeDir) {
  if (!homeDir) return null;
  const authPath = path.join(homeDir, 'auth.json');
  if (!(await fileExists(authPath))) return null;
  try {
    const raw = JSON.parse(await readFile(authPath, 'utf8'));
    const idToken = raw?.tokens?.id_token || raw?.id_token || '';
    const pub = parseJwtPublicIdentity(idToken);
    const hasToken = !!(raw?.tokens?.access_token || raw?.OPENAI_API_KEY || idToken);
    if (!hasToken) return null;
    return {
      authenticated: true,
      identity: pub?.email || '',
      plan: pub?.plan || (raw?.OPENAI_API_KEY ? 'API Key (auth.json)' : 'ChatGPT Subscription'),
    };
  } catch {
    return null;
  }
}

export async function readCodexCachedModels(homeDir) {
  const candidates = [];
  if (homeDir) candidates.push(path.join(homeDir, 'models_cache.json'));
  const fallback = path.join(os.homedir(), '.codex', 'models_cache.json');
  if (!candidates.includes(fallback)) candidates.push(fallback);
  for (const filePath of candidates) {
    if (!(await fileExists(filePath))) continue;
    try {
      const parsed = JSON.parse(await readFile(filePath, 'utf8'));
      const rawList = Array.isArray(parsed) ? parsed : (Array.isArray(parsed?.models) ? parsed.models : Array.isArray(parsed?.data) ? parsed.data : []);
      const slugs = rawList
        .filter(m => m && m.visibility !== 'hide')
        .map(m => String(m.slug || m.id || '').trim())
        .filter(Boolean);
      if (slugs.length > 0) return [...new Set(slugs)].slice(0, 40);
    } catch {}
  }
  return [];
}

async function discoverRemoteModels(provider, apiKey, fetchImpl, signal) {
  if (!apiKey) return [];
  const timeout = signal ? AbortSignal.any([signal, AbortSignal.timeout(7000)]) : AbortSignal.timeout(7000);
  try {
    if (provider.kind === 'gemini') {
      const base = validateSafeProviderBaseUrl(provider.apiBaseUrl, 'https://generativelanguage.googleapis.com/v1beta');
      const isOpenAiCompat = /\/openai$/i.test(base);
      const url = isOpenAiCompat ? `${base}/models` : `${base}/models`;
      const headers = isOpenAiCompat
        ? { authorization: `Bearer ${apiKey}`, accept: 'application/json' }
        : { 'x-goog-api-key': apiKey, accept: 'application/json' };
      const res = await fetchImpl(url, { method: 'GET', redirect: 'manual', headers, signal: timeout });
      if (!res.ok) return [];
      const json = await readBoundedJson(res);
      if (Array.isArray(json?.models)) {
        return json.models
          .filter(m => !Array.isArray(m.supportedGenerationMethods) || m.supportedGenerationMethods.includes('generateContent'))
          .map(m => String(m.name || '').replace(/^models\//, '').trim())
          .filter(id => id && !/embedding|aqa|tuning/i.test(id))
          .slice(0, 40);
      }
      if (Array.isArray(json?.data)) return json.data.map(m => String(m?.id || '').trim()).filter(Boolean).slice(0, 40);
      return [];
    }
    const base = validateSafeProviderBaseUrl(provider.apiBaseUrl, provider.kind === 'claude' ? 'https://api.anthropic.com/v1' : 'https://api.openai.com/v1');
    const headers = provider.kind === 'claude'
      ? { 'x-api-key': apiKey, 'anthropic-version': '2023-06-01', accept: 'application/json' }
      : { authorization: `Bearer ${apiKey}`, accept: 'application/json' };
    const res = await fetchImpl(`${base}/models`, { method: 'GET', redirect: 'manual', headers, signal: timeout });
    if (!res.ok) return [];
    const json = await readBoundedJson(res);
    if (Array.isArray(json?.data)) return json.data.map(m => String(m?.id || '').trim()).filter(Boolean).slice(0, 40);
  } catch {}
  return [];
}

async function inspectGeminiAuthFiles(configDir) {
  if (!configDir) return null;
  const candidates = [...new Set([configDir, path.join(configDir, '.gemini')])];
  for (const dir of candidates) {
    const acctPath = path.join(dir, 'google_accounts.json');
    const oauthPath = path.join(dir, 'oauth_creds.json');
    try {
      let identity = '';
      if (await fileExists(acctPath)) {
        const parsed = JSON.parse(await readFile(acctPath, 'utf8'));
        const active = typeof parsed?.active === 'string' ? parsed.active : (Array.isArray(parsed) ? parsed[0] : '');
        if (active) identity = maskEmail(active);
      }
      let hasValidOauth = false;
      if (await fileExists(oauthPath)) {
        const creds = JSON.parse(await readFile(oauthPath, 'utf8'));
        if (creds && typeof creds === 'object' && (creds.access_token || creds.refresh_token || Object.keys(creds).length > 0)) {
          hasValidOauth = true;
        }
      }
      if (hasValidOauth || identity) {
        return { authenticated: true, identity, plan: 'Google Account (OAuth)' };
      }
    } catch {}
  }
  return null;
}

export function normalizeProviderList(stored) {
  if (Array.isArray(stored)) return structuredClone(stored);
  return structuredClone(DEFAULT_AGENT_PROVIDERS);
}

export function createAgentProvidersService(ctx, { fetchImpl = fetch, spawnImpl = spawn, openUrlImpl = null } = {}) {
  const credentials = () => ctx.get?.('credentials') ?? ctx.credentials;
  const openUrl = openUrlImpl || (url => openExternalUrl(url, spawnImpl));
  const activeLogins = new Map();

  function stopActiveLogin(providerId) {
    const existing = activeLogins.get(providerId);
    if (!existing) return;
    activeLogins.delete(providerId);
    clearTimeout(existing.ttlTimer);
    try {
      if (process.platform === 'win32' && existing.child?.pid) {
        const killer = spawnImpl('taskkill', ['/F', '/T', '/PID', String(existing.child.pid)], { windowsHide: true, stdio: 'ignore' });
        killer.unref?.();
      } else {
        existing.child?.kill?.();
      }
    } catch {}
  }

  function close() {
    for (const id of [...activeLogins.keys()]) stopActiveLogin(id);
  }

  async function readApiKey(providerId) {
    const store = credentials();
    if (!store) return '';
    try {
      const rec = await store.readRecord(providerCredentialKey(providerId));
      return rec?.kind === 'api-key' && typeof rec.key === 'string' ? rec.key.trim() : '';
    } catch {
      return '';
    }
  }

  async function hasApiKey(providerId) {
    const store = credentials();
    if (!store) return false;
    try {
      const info = await store.describeRecord(providerCredentialKey(providerId));
      return Boolean(info?.configured && info.kind === 'api-key');
    } catch {
      return false;
    }
  }

  async function setApiKey(providerId, apiKey) {
    const store = credentials();
    if (!store) fail('credentials-unavailable', 'DSH credential storage is unavailable.');
    const clean = String(apiKey || '').trim();
    if (!clean || clean.length > 8192 || /[\u0000-\u001f\u007f]/.test(clean)) {
      fail('invalid-input', 'Enter a valid API key without control characters.');
    }
    await store.modifyRecord(providerCredentialKey(providerId), async () => ({ kind: 'api-key', key: clean }));
  }

  async function clearApiKey(providerId) {
    const store = credentials();
    if (!store) return;
    try { await store.deleteRecord(providerCredentialKey(providerId)); } catch {}
  }

  async function runAgyAcpRequest(agyExe, profileDir, baseEnv, { probeOnly = false, model = '', prompt = '', timeoutMs = 180000, signal, spawnImpl: customSpawn = spawnImpl } = {}) {
    const isTimeoutAbort = sig => sig?.reason?.name === 'TimeoutError'
      || /timed?\s*out|超时/i.test(String(sig?.reason?.message || ''));
    if (signal?.aborted) {
      if (isTimeoutAbort(signal)) fail('model-timeout', 'Antigravity 模型响应超时，请稍后重试或切换更快的模型。');
      fail('aborted', 'Antigravity 请求已取消。');
    }
    const tmpCwd = path.join(os.tmpdir(), `cs-agy-acp-${randomUUID()}`);
    await mkdir(tmpCwd, { recursive: true });
    const acpEnv = buildAntigravityIsolatedEnv(baseEnv, profileDir);
    const args = ['acp', '--gemini-dir', profileDir, '--app-data-dir', 'antigravity-acp'];
    try {
      return await new Promise((resolve, reject) => {
        const child = customSpawn(agyExe, args, { cwd: tmpCwd, env: acpEnv, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
        let stdoutBuf = '';
        let stderrText = '';
        let outputText = '';
        let models = [];
        let sessionId = '';
        let settled = false;

        const killChild = () => {
          try {
            if (process.platform === 'win32' && child?.pid) {
              const killer = customSpawn('taskkill', ['/F', '/T', '/PID', String(child.pid)], { windowsHide: true, stdio: 'ignore' });
              killer.unref?.();
            } else {
              child?.kill?.();
            }
          } catch {}
        };
        const finish = (fn, val) => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          signal?.removeEventListener?.('abort', onAbort);
          killChild();
          fn(val);
        };
        const sendRpc = payload => {
          try { child.stdin?.write?.(JSON.stringify(payload) + '\n', 'utf8'); } catch {}
        };
        const onAbort = () => {
          if (isTimeoutAbort(signal)) {
            finish(reject, Object.assign(new Error('Antigravity 模型响应超时，请稍后重试或切换更快的模型。'), { code: 'model-timeout' }));
            return;
          }
          finish(reject, Object.assign(new Error('Antigravity 请求已取消。'), { code: 'aborted' }));
        };
        signal?.addEventListener?.('abort', onAbort, { once: true });
        const timer = setTimeout(() => finish(reject, Object.assign(new Error('Antigravity ACP 响应超时，请稍后重试或切换更快的模型。'), { code: 'model-timeout' })), timeoutMs);
        timer.unref?.();

        child.stdout?.on('data', chunk => {
          stdoutBuf += chunk.toString('utf8');
          const lines = stdoutBuf.split(/\r?\n/);
          stdoutBuf = lines.pop() || '';
          for (const rawLine of lines) {
            const line = rawLine.trim();
            if (!line.startsWith('{')) continue;
            let msg;
            try { msg = JSON.parse(line); } catch { continue; }
            if (msg.id !== undefined && msg.method) {
              sendRpc({ jsonrpc: '2.0', id: msg.id, error: { code: -32601, message: 'Tool requests are disabled.' } });
              continue;
            }
            if (msg.method === 'session/update') {
              const upd = msg.params?.update;
              if (upd?.sessionUpdate === 'agent_message_chunk' && upd.content?.type === 'text' && typeof upd.content.text === 'string') {
                outputText += upd.content.text;
              }
              continue;
            }
            if (msg.id === 1) {
              if (msg.error) {
                finish(reject, Object.assign(new Error(msg.error.message || 'Antigravity initialize failed.'), { code: 'model-failed' }));
                return;
              }
              sendRpc({ jsonrpc: '2.0', id: 2, method: 'session/new', params: { cwd: tmpCwd, mcpServers: [] } });
            } else if (msg.id === 2) {
              if (msg.error) {
                const authNeeded = msg.error.code === -32000 || msg.error.code === -32603 || /sign in|auth|login|browser/i.test(msg.error.message || '');
                finish(reject, Object.assign(new Error(msg.error.message || 'Antigravity session/new failed.'), { code: authNeeded ? 'not-configured' : 'model-failed' }));
                return;
              }
              sessionId = msg.result?.sessionId || '';
              models = (msg.result?.models?.availableModels || []).map(m => m?.modelId).filter(Boolean).slice(0, 40);
              if (probeOnly) {
                finish(resolve, { ok: true, models });
                return;
              }
              if (model && sessionId) {
                sendRpc({ jsonrpc: '2.0', id: 3, method: 'session/set_model', params: { sessionId, modelId: model } });
              } else {
                sendRpc({ jsonrpc: '2.0', id: 4, method: 'session/prompt', params: { sessionId, prompt: [{ type: 'text', text: prompt }] } });
              }
            } else if (msg.id === 3) {
              sendRpc({ jsonrpc: '2.0', id: 4, method: 'session/prompt', params: { sessionId, prompt: [{ type: 'text', text: prompt }] } });
            } else if (msg.id === 4) {
              if (msg.error) {
                finish(reject, Object.assign(new Error(msg.error.message || 'Antigravity prompt failed.'), { code: 'model-failed' }));
                return;
              }
              finish(resolve, { ok: true, text: outputText, models });
            }
          }
        });
        child.stderr?.on('data', chunk => {
          if (stderrText.length < 10_000) stderrText += chunk.toString('utf8');
        });
        child.on('error', err => finish(reject, Object.assign(new Error(err?.message || String(err)), { code: 'model-failed' })));
        child.on('close', exitCode => {
          if (settled) return;
          finish(reject, Object.assign(new Error(stderrText.trim() || `Antigravity ACP exited with code ${exitCode}`), { code: 'model-failed' }));
        });
        sendRpc({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: 1 } });
      });
    } finally {
      try { await rm(tmpCwd, { recursive: true, force: true }); } catch {}
    }
  }

  async function checkProvider(provider, opts = {}) {
    const startedAt = Date.now();
    const res = await checkProviderImpl(provider, opts);
    return { ...res, latencyMs: Math.max(1, Date.now() - startedAt) };
  }

  async function checkProviderImpl(provider, { signal } = {}) {
    const checkedAt = new Date().toISOString();
    const savedKey = await readApiKey(provider.id);
    const { env, effectiveHome } = buildProviderEnv(provider, savedKey);

    if (provider.kind === 'custom-api') {
      if (!provider.apiBaseUrl?.trim()) {
        return { id: provider.id, status: 'needs-attention', version: '', authenticated: false, identity: '', plan: '', summary: '需要处理 · 请填写 API 端点地址', checkedAt };
      }
      if (!savedKey) {
        return { id: provider.id, status: 'needs-attention', version: '', authenticated: false, identity: '', plan: '', summary: '需要处理 · 尚未保存 API 密钥', checkedAt };
      }
      try {
        const base = validateSafeProviderBaseUrl(provider.apiBaseUrl);
        const res = await fetchImpl(`${base}/models`, {
          method: 'GET',
          redirect: 'manual',
          headers: { authorization: `Bearer ${savedKey}`, accept: 'application/json' },
          signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(8000)]) : AbortSignal.timeout(8000),
        });
        if (res.status === 401 || res.status === 403) {
          return { id: provider.id, status: 'needs-attention', version: '', authenticated: false, identity: '', plan: '自定义 API 端点', summary: `需要处理 · API 密钥被拒绝 (HTTP ${res.status})`, checkedAt };
        }
        if (res.status >= 300 && res.status < 400) {
          return { id: provider.id, status: 'needs-attention', version: '', authenticated: false, identity: '', plan: '自定义 API 端点', summary: `需要处理 · API 端点返回重定向 (HTTP ${res.status})，请填写最终地址`, checkedAt };
        }
        if (!res.ok) {
          return { id: provider.id, status: 'needs-attention', version: '', authenticated: false, identity: '', plan: '自定义 API 端点', summary: `需要处理 · API 端点响应异常 (HTTP ${res.status})`, checkedAt };
        }
        let discoveredModels = [];
        try {
          const json = await readBoundedJson(res);
          if (Array.isArray(json?.data)) discoveredModels = json.data.map(m => String(m?.id || '').trim()).filter(Boolean).slice(0, 40);
        } catch {}
        return {
          id: provider.id, status: 'ready', version: 'API', authenticated: true,
          identity: new URL(base).host, plan: '自定义 API 端点',
          summary: `已认证 · 自定义 API 端点 (${new URL(base).host})`,
          ...(discoveredModels.length ? { discoveredModels } : {}),
          checkedAt,
        };
      } catch (err) {
        return { id: provider.id, status: 'needs-attention', version: '', authenticated: false, identity: '', plan: '自定义 API 端点', summary: `需要处理 · ${err?.code === 'invalid-input' ? err.message : '无法连接 API 端点或校验超时'}`, checkedAt };
      }
    }

    // Check CLI version first
    const exe = provider.kind === 'antigravity'
      ? resolveAgyExecutable(provider.executable || 'agy')
      : (provider.executable?.trim() || provider.kind);
    const verRes = await runCliCommand(exe, ['--version'], { env, timeoutMs: 5500, signal, spawnImpl });
    const version = verRes.ok ? parseVersionNumber(verRes.stdout || verRes.stderr) : '';

    if (provider.kind === 'codex') {
      const codexHome = effectiveHome || path.join(os.homedir(), '.codex');
      const cachedModels = await readCodexCachedModels(codexHome);
      const remoteModels = savedKey ? await discoverRemoteModels(provider, savedKey, fetchImpl, signal) : [];
      const discoveredModels = [...new Set([...cachedModels, ...remoteModels])].slice(0, 40);
      const fileAuth = await inspectCodexAuthFile(codexHome);
      if (fileAuth?.authenticated) {
        const summary = ['已认证', fileAuth.plan].filter(Boolean).join(' · ');
        return { id: provider.id, status: 'ready', version, authenticated: true, identity: fileAuth.identity, plan: fileAuth.plan, summary, ...(discoveredModels.length ? { discoveredModels } : {}), checkedAt };
      }
      if (savedKey) {
        const plan = provider.apiBaseUrl?.trim() ? '自定义 API 端点' : 'OpenAI API Key';
        return { id: provider.id, status: 'ready', version: version || 'API', authenticated: true, identity: '', plan, summary: `已认证 · ${plan}`, ...(discoveredModels.length ? { discoveredModels } : {}), checkedAt };
      }
      if (!verRes.ok && verRes.notFound) {
        return { id: provider.id, status: 'needs-attention', version: '', authenticated: false, identity: '', plan: '', summary: '未安装 codex CLI（可 npm i -g @openai/codex 后登录 ChatGPT 会员，或直接填 API 密钥）', ...(discoveredModels.length ? { discoveredModels } : {}), checkedAt };
      }
      const statusRes = await runCliCommand(exe, ['login', 'status'], { env, timeoutMs: 5500, signal, spawnImpl });
      const out = (statusRes.stdout + ' ' + statusRes.stderr).trim();
      if (statusRes.ok && /logged in|authenticated|chatgpt|plus|pro|team/i.test(out) && !/not logged in/i.test(out)) {
        const emailMatch = /([^\s@]+@[^\s@]+\.[^\s@]+)/.exec(out);
        const ident = emailMatch ? maskEmail(emailMatch[1]) : '';
        return { id: provider.id, status: 'ready', version, authenticated: true, identity: ident, plan: 'ChatGPT Subscription', summary: '已认证 · ChatGPT Subscription', ...(discoveredModels.length ? { discoveredModels } : {}), checkedAt };
      }
      return { id: provider.id, status: 'needs-attention', version, authenticated: false, identity: '', plan: '', summary: '未登录 · 点击右侧「登录订阅账号」授权 ChatGPT Plus/Pro', ...(discoveredModels.length ? { discoveredModels } : {}), checkedAt };
    }

    if (provider.kind === 'claude') {
      const discoveredModels = savedKey ? await discoverRemoteModels(provider, savedKey, fetchImpl, signal) : [];
      if (savedKey) {
        const hostLabel = provider.apiBaseUrl?.trim() ? '自定义 API 端点' : 'Anthropic API';
        return { id: provider.id, status: 'ready', version: version || 'API', authenticated: true, identity: '', plan: hostLabel, summary: `已认证 · ${hostLabel}`, ...(discoveredModels.length ? { discoveredModels } : {}), checkedAt };
      }
      if (!verRes.ok && verRes.notFound) {
        return { id: provider.id, status: 'needs-attention', version: '', authenticated: false, identity: '', plan: '', summary: '未安装 claude CLI（可 npm i -g @anthropic-ai/claude-code 登录订阅，或配置自定义 API 端点）', checkedAt };
      }
      const authRes = await runCliCommand(exe, ['auth', 'status'], { env, timeoutMs: 6000, signal, spawnImpl });
      const raw = (authRes.stdout || authRes.stderr || '').trim();
      try {
        const parsed = JSON.parse(raw);
        if (parsed?.loggedIn) {
          const ident = parsed.email ? maskEmail(parsed.email) : '';
          const plan = parsed.subscriptionType ? `Claude ${parsed.subscriptionType}` : (parsed.authMethod === 'api_key' ? '自定义 API 端点' : 'Claude Subscription');
          return { id: provider.id, status: 'ready', version, authenticated: true, identity: ident, plan, summary: `已认证 · ${plan}`, checkedAt };
        }
      } catch {
        if (authRes.ok && /logged in|claude\.ai|max|pro/i.test(raw) && !/not logged in|false/i.test(raw)) {
          return { id: provider.id, status: 'ready', version, authenticated: true, identity: '', plan: 'Claude Subscription', summary: '已认证 · Claude Subscription', checkedAt };
        }
      }
      return { id: provider.id, status: 'needs-attention', version, authenticated: false, identity: '', plan: '', summary: '未登录 · 点击「登录订阅账号」授权 Claude Pro/Max 或填写 API 端点', checkedAt };
    }

    if (provider.kind === 'gemini') {
      const discoveredModels = savedKey ? await discoverRemoteModels(provider, savedKey, fetchImpl, signal) : [];
      if (savedKey) {
        return { id: provider.id, status: 'ready', version: version || 'API', authenticated: true, identity: '', plan: 'Google AI API', summary: '已认证 · Google AI API (支持 Gemini 文本与生图)', ...(discoveredModels.length ? { discoveredModels } : {}), checkedAt };
      }
      const gemAuth = await inspectGeminiAuthFiles(resolveGeminiPaths(provider).configDir);
      if (gemAuth?.authenticated) {
        return {
          id: provider.id,
          status: 'ready',
          version,
          authenticated: true,
          identity: gemAuth.identity,
          plan: gemAuth.plan,
          summary: gemAuth.identity ? `已认证 · ${gemAuth.identity}` : '已认证 · Google Account (OAuth)',
          checkedAt,
        };
      }
      if (!verRes.ok && verRes.notFound) {
        return { id: provider.id, status: 'needs-attention', version: '', authenticated: false, identity: '', plan: '', summary: '未安装 gemini CLI（可安装 @google/gemini-cli 登录 Google 会员，或直接填 Gemini API Key）', checkedAt };
      }
      return { id: provider.id, status: 'needs-attention', version, authenticated: false, identity: '', plan: '', summary: '未登录 · 点击「登录订阅账号」直接网页授权，或填写 Gemini API Key', checkedAt };
    }

    if (provider.kind === 'antigravity') {
      if (!verRes.ok && verRes.notFound) {
        return { id: provider.id, status: 'needs-attention', version: '', authenticated: false, identity: '', plan: '', summary: '未安装 Antigravity CLI (agy)，请先安装官方 Antigravity CLI 后点击「登录订阅账号」', checkedAt };
      }
      const agyPaths = resolveAntigravityPaths(provider);
      const tokenInfo = await inspectAntigravityTokenFile(agyPaths);
      if (tokenInfo?.exists) {
        try {
          const probe = await runAgyAcpRequest(exe, agyPaths.profileDir, env, { probeOnly: true, timeoutMs: 25000, signal });
          if (probe?.ok && probe.models?.length > 0) {
            return {
              id: provider.id,
              status: 'ready',
              version,
              authenticated: true,
              identity: tokenInfo.identity,
              plan: 'Google Antigravity',
              summary: tokenInfo.identity
                ? `已认证 · ${tokenInfo.identity} (${probe.models.length} 个可用模型)`
                : `已认证 · Antigravity 独立账号 (${probe.models.length} 个可用模型)`,
              discoveredModels: probe.models,
              checkedAt,
            };
          }
        } catch (err) {
          if (err?.code === 'not-configured') {
            return { id: provider.id, status: 'needs-attention', version, authenticated: false, identity: '', plan: '', summary: '登录已失效 · 请点击「登录订阅账号」重新网页授权并填入登录码', checkedAt };
          }
          if (err?.code === 'aborted' || err?.code === 'model-timeout' || signal?.aborted) {
            return {
              id: provider.id,
              status: 'ready',
              version,
              authenticated: true,
              identity: tokenInfo.identity,
              plan: 'Google Antigravity',
              summary: tokenInfo.identity
                ? `已保存凭据 · ${tokenInfo.identity}（模型列表探测超时，可直接尝试生成或稍后重新检测）`
                : '已保存凭据 · 模型列表探测超时，可直接尝试生成或稍后重新检测',
              checkedAt,
            };
          }
        }
        return { id: provider.id, status: 'needs-attention', version, authenticated: false, identity: '', plan: '', summary: '登录已失效 · 请点击「登录订阅账号」重新网页授权并填入登录码', checkedAt };
      }
      if (agyPaths.isIsolated) {
        return { id: provider.id, status: 'needs-attention', version, authenticated: false, identity: '', plan: '', summary: '未登录 · 点击「登录订阅账号」直接拉起网页并填入登录码完成此独立账号授权', checkedAt };
      }
      const modelsRes = await runCliCommand(exe, ['models'], { env, timeoutMs: 12000, signal, spawnImpl });
      const discoveredModels = parseAgyModelsOutput(modelsRes.stdout);
      if (modelsRes.ok && discoveredModels.length > 0) {
        return { id: provider.id, status: 'ready', version, authenticated: true, identity: '', plan: 'Google Antigravity', summary: `已认证 · Antigravity CLI (${discoveredModels.length} 个可用模型)`, discoveredModels, checkedAt };
      }
      return { id: provider.id, status: 'needs-attention', version, authenticated: false, identity: '', plan: '', summary: '未登录 · 点击「登录订阅账号」直接拉起网页并填入登录码完成 Google 授权', checkedAt };
    }

    return { id: provider.id, status: 'needs-attention', version, authenticated: false, identity: '', plan: '', summary: '待配置', checkedAt };
  }

  async function startAcpOauthLogin(provider, exe, { env, effectiveHome, relogin = false }) {
    const isWin = process.platform === 'win32';
    const targetExe = provider.kind === 'antigravity' ? resolveAgyExecutable(exe) : exe;
    const verRes = await runCliCommand(targetExe, ['--version'], { env, timeoutMs: 5500, spawnImpl });
    if (!verRes.ok && verRes.notFound) {
      fail('cli-not-found', provider.kind === 'gemini'
        ? `未找到 ${exe} 命令。请先安装 @google/gemini-cli（npm i -g @google/gemini-cli），或直接在下方粘贴 Gemini API Key。`
        : `未找到 ${exe} 命令。请先安装官方 Antigravity CLI 后再点击登录。`);
    }
    stopActiveLogin(provider.id);

    if (provider.kind === 'gemini' && relogin) {
      const { configDir } = resolveGeminiPaths(provider);
      await rm(path.join(configDir, 'oauth_creds.json'), { force: true }).catch(() => {});
      await rm(path.join(configDir, 'google_accounts.json'), { force: true }).catch(() => {});
    }

    const acpArgs = provider.kind === 'antigravity' ? ['acp'] : ['--acp'];
    const useCmdShim = isWin && !targetExe.toLowerCase().endsWith('.exe') && !targetExe.includes('/') && !targetExe.includes('\\');
    const child = useCmdShim
      ? spawnImpl(process.env.ComSpec || 'cmd.exe', ['/d', '/s', '/c', targetExe, ...acpArgs], { env, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] })
      : spawnImpl(targetExe, acpArgs, { env, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });

    const ttlTimer = setTimeout(() => stopActiveLogin(provider.id), 5 * 60 * 1000);
    ttlTimer.unref?.();
    activeLogins.set(provider.id, { child, ttlTimer });

    const sendRpc = payload => {
      try { child.stdin?.write?.(JSON.stringify(payload) + '\n', 'utf8'); } catch {}
    };

    const readyMsg = provider.kind === 'gemini'
      ? '已为您直接拉起浏览器进行 Google 账号授权（无需黑框终端）；若要登录第二个 Google 账号，可点击下方「复制授权链接」并在浏览器无痕窗口中打开。'
      : '已为您直接拉起浏览器进行 Google Antigravity 授权（无需黑框终端），完成登录后此处将自动刷新。';

    return await new Promise((resolve, reject) => {
      let combined = '';
      let stdoutBuf = '';
      let settled = false;
      const done = (fn, val) => {
        if (settled) return;
        settled = true;
        clearTimeout(waitTimer);
        fn(val);
      };

      const checkAuthUrl = () => {
        if (settled) return;
        const foundUrl = extractAuthUrl(combined);
        if (!foundUrl) return;
        const cliAlreadyOpened = /Attempting to open|Opening browser/i.test(combined);
        if (!cliAlreadyOpened) openUrl(foundUrl);
        done(resolve, {
          started: true,
          authUrl: foundUrl,
          browserOpened: true,
          effectiveHome,
          message: readyMsg,
        });
      };

      child.stdout?.on('data', chunk => {
        const text = chunk.toString('utf8');
        if (combined.length < 200_000) combined += text;
        stdoutBuf += text;
        const lines = stdoutBuf.split(/\r?\n/);
        stdoutBuf = lines.pop() || '';
        for (const rawLine of lines) {
          const line = rawLine.trim();
          if (!line.startsWith('{')) continue;
          let msg;
          try { msg = JSON.parse(line); } catch { continue; }
          if (msg.id === 1) {
            if (provider.kind === 'antigravity' && relogin) {
              sendRpc({ jsonrpc: '2.0', id: 99, method: 'logout', params: {} });
            } else {
              sendRpc({ jsonrpc: '2.0', id: 2, method: 'authenticate', params: { methodId: 'oauth-personal' } });
            }
          } else if (msg.id === 99) {
            sendRpc({ jsonrpc: '2.0', id: 2, method: 'authenticate', params: { methodId: 'oauth-personal' } });
          } else if (msg.id === 2) {
            stopActiveLogin(provider.id);
            if (msg.error) {
              done(reject, Object.assign(new Error(msg.error.message || 'Google 授权失败'), { code: 'login-failed' }));
            } else {
              done(resolve, {
                started: true,
                completed: true,
                effectiveHome,
                message: '已完成 Google 账号授权，正在刷新认证状态…',
              });
            }
          }
        }
        checkAuthUrl();
      });

      child.stderr?.on('data', chunk => {
        const text = chunk.toString('utf8');
        if (combined.length < 200_000) combined += text;
        checkAuthUrl();
      });

      child.on('error', err => {
        stopActiveLogin(provider.id);
        const notFound = err?.code === 'ENOENT';
        const msg = notFound
          ? `未找到 ${exe} 命令。请先安装对应 CLI，或直接填写下方 API 密钥。`
          : `拉起 ${exe} 登录失败：${err?.message || String(err)}`;
        done(reject, Object.assign(new Error(msg), { code: notFound ? 'cli-not-found' : 'login-failed' }));
      });

      child.on('close', exitCode => {
        if (activeLogins.get(provider.id)?.child === child) {
          clearTimeout(ttlTimer);
          activeLogins.delete(provider.id);
        }
        if (settled) return;
        const cleanOut = combined.replace(/\x1b\[[0-9;?]*[ -/]*[@-~]/g, '').trim();
        if (exitCode === 0) {
          done(resolve, {
            started: true,
            completed: true,
            effectiveHome,
            message: '已完成 Google 账号授权，正在刷新认证状态…',
          });
          return;
        }
        const excerpt = cleanOut.slice(0, 260) || `退出码 ${exitCode}`;
        done(reject, Object.assign(new Error(`Google 登录进程异常退出：${excerpt}`), { code: 'login-failed' }));
      });

      const waitTimer = setTimeout(() => {
        const foundUrl = extractAuthUrl(combined);
        if (foundUrl && !/Attempting to open|Opening browser/i.test(combined)) {
          openUrl(foundUrl);
        }
        done(resolve, {
          started: true,
          ...(foundUrl ? { authUrl: foundUrl } : {}),
          browserOpened: true,
          effectiveHome,
          message: readyMsg,
        });
      }, 6500);
      waitTimer.unref?.();

      sendRpc({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: 1 } });
    });
  }

  async function startAntigravityCodeLogin(provider, exe, { env, relogin = false }) {
    const targetExe = resolveAgyExecutable(exe);
    const verRes = await runCliCommand(targetExe, ['--version'], { env, timeoutMs: 5500, spawnImpl });
    if (!verRes.ok && verRes.notFound) {
      fail('cli-not-found', `未找到 ${exe} 命令。请先安装官方 Antigravity CLI 后再点击登录。`);
    }
    stopActiveLogin(provider.id);

    const agyPaths = resolveAntigravityPaths(provider);
    const { profileDir, acpDir, tokenPaths, authStatePath } = agyPaths;
    await mkdir(acpDir, { recursive: true });
    await writeFile(path.join(acpDir, 'settings.json'), '{"auth":{"type":"oauth-personal"}}\n', 'utf8');
    if (relogin) {
      for (const tp of tokenPaths) await rm(tp, { force: true }).catch(() => {});
      await rm(authStatePath, { force: true }).catch(() => {});
    }

    const loginEnv = buildAntigravityIsolatedEnv(env, profileDir);
    const args = ['acp', '--gemini-dir', profileDir, '--app-data-dir', 'antigravity-acp', '--login'];
    const child = spawnImpl(targetExe, args, { env: loginEnv, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });

    const ttlTimer = setTimeout(() => stopActiveLogin(provider.id), 5 * 60 * 1000);
    ttlTimer.unref?.();

    let combined = '';
    let resolveCompletion, rejectCompletion;
    const completionPromise = new Promise((res, rej) => {
      resolveCompletion = res;
      rejectCompletion = rej;
    });
    completionPromise.catch(() => {});

    const sessionEntry = { child, ttlTimer, mode: 'agy-code', pendingAuth: null, completionPromise };
    activeLogins.set(provider.id, sessionEntry);

    child.on('close', exitCode => {
      if (activeLogins.get(provider.id)?.child === child) {
        clearTimeout(ttlTimer);
        activeLogins.delete(provider.id);
      }
      const cleanOut = combined.replace(/\x1b\[[0-9;?]*[ -/]*[@-~]/g, '').trim();
      if (exitCode === 0) {
        resolveCompletion({ completed: true });
      } else {
        const excerpt = cleanOut.slice(-260) || `退出码 ${exitCode}`;
        rejectCompletion(Object.assign(new Error(`登录码验证失败：${excerpt}`), { code: 'login-failed' }));
      }
    });

    return await new Promise((resolve, reject) => {
      let settled = false;
      const done = (fn, val) => {
        if (settled) return;
        settled = true;
        clearTimeout(waitTimer);
        fn(val);
      };

      const onData = chunk => {
        const text = chunk.toString('utf8');
        if (combined.length < 200_000) combined += text;
        if (settled) return;
        const foundUrl = extractAuthUrl(combined);
        if (foundUrl) {
          try {
            const parsed = new URL(foundUrl);
            sessionEntry.pendingAuth = {
              redirectUri: parsed.searchParams.get('redirect_uri') || 'https://antigravity.google/oauth-callback',
              state: parsed.searchParams.get('state') || '',
            };
          } catch {}
          const browserOpened = openUrl(foundUrl);
          done(resolve, {
            started: true,
            needsCode: true,
            authUrl: foundUrl,
            browserOpened: !!browserOpened,
            effectiveHome: profileDir,
            message: '已直接拉起 Google 授权网页（无需黑框终端）。请在网页完成登录后，将页面显示的登录码（或完整回调链接）粘贴到下方提交。',
          });
        }
      };

      child.stdout?.on('data', onData);
      child.stderr?.on('data', onData);
      child.on('error', err => {
        stopActiveLogin(provider.id);
        const notFound = err?.code === 'ENOENT';
        const msg = notFound
          ? `未找到 ${exe} 命令。请先安装官方 Antigravity CLI 后再点击登录。`
          : `拉起 ${exe} 登录失败：${err?.message || String(err)}`;
        done(reject, Object.assign(new Error(msg), { code: notFound ? 'cli-not-found' : 'login-failed' }));
      });
      child.on('close', exitCode => {
        if (settled) return;
        const cleanOut = combined.replace(/\x1b\[[0-9;?]*[ -/]*[@-~]/g, '').trim();
        done(reject, Object.assign(new Error(`Antigravity 登录进程提前退出（${exitCode}）：${cleanOut.slice(0, 260)}`), { code: 'login-failed' }));
      });

      const waitTimer = setTimeout(() => {
        const foundUrl = extractAuthUrl(combined);
        if (foundUrl) {
          try {
            const parsed = new URL(foundUrl);
            sessionEntry.pendingAuth = {
              redirectUri: parsed.searchParams.get('redirect_uri') || 'https://antigravity.google/oauth-callback',
              state: parsed.searchParams.get('state') || '',
            };
          } catch {}
          const browserOpened = openUrl(foundUrl);
          done(resolve, {
            started: true,
            needsCode: true,
            authUrl: foundUrl,
            browserOpened: !!browserOpened,
            effectiveHome: profileDir,
            message: '已直接拉起 Google 授权网页（无需黑框终端）。请在网页完成登录后，将页面显示的登录码（或完整回调链接）粘贴到下方提交。',
          });
          return;
        }
        stopActiveLogin(provider.id);
        done(reject, Object.assign(new Error('未能获取到 Google 授权链接，请检查本机 agy CLI 版本或网络连通性。'), { code: 'login-failed' }));
      }, 10000);
      waitTimer.unref?.();
    });
  }

  async function submitSubscriptionLoginCode(providerId, rawCode) {
    const active = activeLogins.get(providerId);
    if (!active || active.mode !== 'agy-code') {
      fail('login-expired', '当前登录会话未启动或已超时，请重新点击「登录订阅账号」。');
    }
    const clean = validateAntigravityLoginResponse(active.pendingAuth, rawCode);
    if (!clean) {
      fail('invalid-input', '登录码或回调链接格式无效，请粘贴 Google 授权完成页显示的完整登录码（或回调 URL）。');
    }
    try {
      active.child.stdin?.write?.(`${clean}\n`, 'utf8');
      active.child.stdin?.end?.();
    } catch (err) {
      stopActiveLogin(providerId);
      fail('login-failed', `写入登录码失败：${err?.message || err}`);
    }
    let timeoutId;
    try {
      await Promise.race([
        active.completionPromise,
        new Promise((_, reject) => {
          timeoutId = setTimeout(() => {
            stopActiveLogin(providerId);
            reject(Object.assign(new Error('验证登录码超时，请重新发起登录。'), { code: 'login-failed' }));
          }, 30000);
          timeoutId.unref?.();
        }),
      ]);
      return {
        completed: true,
        message: '登录码验证成功！已保存该独立账号凭据，正在刷新模型列表…',
      };
    } finally {
      clearTimeout(timeoutId);
    }
  }

  /** Launch interactive official CLI browser OAuth sign-in, capturing authUrl and opening the default browser directly. */
  async function startSubscriptionLogin(provider, { relogin = false } = {}) {
    if (provider.kind === 'custom-api') {
      fail('invalid-input', '自定义 API 提供方请直接填写下方 API 端点与密钥保存即可。');
    }
    const effectiveHome = await prepareIsolatedHome(provider);
    const { env } = buildProviderEnv(provider, '');
    const exe = provider.executable?.trim() || provider.kind;
    if (UNSAFE_SHELL_ARG_RE.test(exe)) fail('invalid-input', '可执行文件路径包含非法字符。');

    if (provider.kind === 'antigravity') {
      return await startAntigravityCodeLogin(provider, exe, { env, relogin });
    }
    if (provider.kind === 'gemini') {
      return await startAcpOauthLogin(provider, exe, { env, effectiveHome, relogin });
    }

    stopActiveLogin(provider.id);
    const loginArgs = provider.kind === 'codex' ? ['login'] : ['auth', 'login'];
    const isWin = process.platform === 'win32';
    const useCmdShim = isWin && !exe.toLowerCase().endsWith('.exe') && !exe.includes('/') && !exe.includes('\\');
    const loginEnv = provider.kind === 'claude' ? { ...env, BROWSER: 'echo' } : { ...env };
    const child = useCmdShim
      ? spawnImpl(process.env.ComSpec || 'cmd.exe', ['/d', '/s', '/c', exe, ...loginArgs], { env: loginEnv, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] })
      : spawnImpl(exe, loginArgs, { env: loginEnv, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });

    const ttlTimer = setTimeout(() => stopActiveLogin(provider.id), 5 * 60 * 1000);
    ttlTimer.unref?.();
    activeLogins.set(provider.id, { child, ttlTimer });

    const result = await new Promise((resolve, reject) => {
      let combined = '';
      let settled = false;
      const done = (fn, val) => {
        if (settled) return;
        settled = true;
        clearTimeout(waitTimer);
        fn(val);
      };

      const checkOutput = chunk => {
        const text = chunk.toString('utf8');
        if (combined.length < 200_000) combined += text;
        const foundUrl = extractAuthUrl(combined);
        if (foundUrl) {
          const browserOpened = openUrl(foundUrl);
          done(resolve, {
            started: true,
            authUrl: foundUrl,
            browserOpened: !!browserOpened,
            effectiveHome,
            message: provider.kind === 'codex'
              ? '已为您拉起浏览器进行 ChatGPT Plus/Pro 官方授权，完成登录后此处将自动刷新为已认证状态。'
              : '已为您拉起浏览器进行 Claude Pro/Max 官方授权，完成登录后此处将自动刷新为已认证状态。',
          });
        }
      };

      child.stdout?.on('data', checkOutput);
      child.stderr?.on('data', checkOutput);
      child.on('error', err => {
        stopActiveLogin(provider.id);
        const notFound = err?.code === 'ENOENT';
        const msg = notFound
          ? `未找到 ${exe} 命令。请先安装对应 CLI，或直接填写下方 API 密钥。`
          : `拉起 ${exe} 登录失败：${err?.message || String(err)}`;
        done(reject, Object.assign(new Error(msg), { code: notFound ? 'cli-not-found' : 'login-failed' }));
      });
      child.on('close', exitCode => {
        if (activeLogins.get(provider.id)?.child === child) {
          clearTimeout(ttlTimer);
          activeLogins.delete(provider.id);
        }
        const cleanOut = combined.replace(/\x1b\[[0-9;?]*[ -/]*[@-~]/g, '').trim();
        const winNotFound = isWin && exitCode !== 0 && /不是内部或外部命令|is not recognized as an internal or external command/i.test(cleanOut);
        if (winNotFound) {
          done(reject, Object.assign(new Error(`未找到 ${exe} 命令。请先安装对应 CLI，或直接填写下方 API 密钥。`), { code: 'cli-not-found' }));
          return;
        }
        if (exitCode === 0) {
          done(resolve, {
            started: true,
            completed: true,
            effectiveHome,
            message: '已完成订阅登录授权，正在刷新认证状态…',
          });
          return;
        }
        const excerpt = cleanOut.slice(0, 260) || `退出码 ${exitCode}`;
        done(reject, Object.assign(new Error(`登录进程异常退出：${excerpt}`), { code: 'login-failed' }));
      });

      const waitTimer = setTimeout(() => {
        const foundUrl = extractAuthUrl(combined);
        if (foundUrl) {
          const browserOpened = openUrl(foundUrl);
          done(resolve, {
            started: true,
            authUrl: foundUrl,
            browserOpened: !!browserOpened,
            effectiveHome,
            message: provider.kind === 'codex'
              ? '已为您拉起浏览器进行 ChatGPT Plus/Pro 官方授权，完成登录后此处将自动刷新为已认证状态。'
              : '已为您拉起浏览器进行 Claude Pro/Max 官方授权，完成登录后此处将自动刷新为已认证状态。',
          });
          return;
        }
        done(resolve, {
          started: true,
          effectiveHome,
          message: provider.kind === 'codex'
            ? '已启动 Codex 登录服务（端口 1455），请在浏览器完成 ChatGPT 授权后稍候自动刷新。'
            : '已启动 Claude 登录服务，请在浏览器完成授权后稍候自动刷新。',
        });
      }, 4500);
      waitTimer.unref?.();
    });

    return result;
  }

  function assertNotVerificationBanner(rawText) {
    const trimmed = String(rawText || '').trim();
    if (trimmed.length > 0 && trimmed.length <= 240 && /^(?:[\u26a0\ufe0f]+\s*)?verification required\b/i.test(trimmed)) {
      fail('model-failed', `当前写作模型所属账号触发了上游身份验证（${trimmed}），请先完成官方账号验证，或点击右上角切换其他写作模型。`);
    }
  }

  /** Execute a single-turn text or structured generation via an enabled provider. */
  async function generateText({ provider, model, sysText, userText, images = [], maxTokens = 8192, reasoningEffort = '', outputFormat = 'json', timeoutMs = 300000, signal }) {
    const savedKey = await readApiKey(provider.id);
    const { env } = buildProviderEnv(provider, savedKey);
    const effort = ['off', 'low', 'medium', 'high', 'xhigh'].includes(String(reasoningEffort || '').trim())
      ? String(reasoningEffort).trim()
      : '';
    const effectiveTimeoutMs = Math.max(15000, Number(timeoutMs) || 300000);
    const reqSignal = signal ? AbortSignal.any([signal, AbortSignal.timeout(effectiveTimeoutMs)]) : AbortSignal.timeout(effectiveTimeoutMs);

    // 1. Direct HTTPS API execution when API Key is configured (fast, zero CLI overhead, multimodal support)
    if (savedKey && provider.kind !== 'antigravity') {
      if (provider.kind === 'gemini') {
        const base = validateSafeProviderBaseUrl(provider.apiBaseUrl, 'https://generativelanguage.googleapis.com/v1beta');
        const url = `${base}/models/${encodeURIComponent(model)}:generateContent`;
        const parts = [
          ...images.map(img => ({ inlineData: { mimeType: img.mediaType || 'image/png', data: img.data } })),
          { text: userText },
        ];
        const thinkingBudgetMap = { off: 0, low: 2048, medium: 8192, high: 16384, xhigh: 24576 };
        const thinkingBudget = effort ? (thinkingBudgetMap[effort] || 0) : 0;
        const generationConfig = {
          maxOutputTokens: thinkingBudget ? Math.max(maxTokens, thinkingBudget + 8192) : maxTokens,
          responseMimeType: outputFormat === 'text' ? 'text/plain' : 'application/json',
          ...(effort ? { thinkingConfig: { thinkingBudget } } : {}),
        };
        const res = await fetchImpl(url, {
          method: 'POST',
          redirect: 'manual',
          headers: { 'content-type': 'application/json', 'x-goog-api-key': savedKey },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: sysText }] },
            contents: [{ role: 'user', parts }],
            generationConfig,
          }),
          signal: reqSignal,
        });
        if (res.status >= 300 && res.status < 400) fail('model-failed', `Gemini API returned redirect HTTP ${res.status}; redirects are not followed.`);
        const data = await readBoundedJson(res);
        if (!res.ok) fail('model-failed', `Gemini API HTTP ${res.status}: ${String(data?.error?.message || '').slice(0, 260)}`);
        const allParts = data?.candidates?.[0]?.content?.parts || [];
        const nonThought = allParts.filter(p => !p.thought).map(p => p.text || '').join('');
        const textOut = nonThought.trim() ? nonThought : allParts.map(p => p.text || '').join('');
        if (!textOut.trim()) fail('invalid-model-output', 'Gemini returned empty content.');
        return textOut;
      }

      if (provider.kind === 'claude') {
        const base = validateSafeProviderBaseUrl(provider.apiBaseUrl, 'https://api.anthropic.com');
        const msgUrl = base.endsWith('/v1') ? `${base}/messages` : `${base}/v1/messages`;
        const content = [
          ...images.map(img => ({ type: 'image', source: { type: 'base64', media_type: img.mediaType || 'image/png', data: img.data } })),
          { type: 'text', text: userText },
        ];
        const claudeBudgetMap = { low: 2048, medium: 6144, high: 12288, xhigh: 20480 };
        const budget = claudeBudgetMap[effort] || 0;
        const effectiveMaxTokens = budget ? Math.max(maxTokens, budget + 4096) : maxTokens;
        const res = await fetchImpl(msgUrl, {
          method: 'POST',
          redirect: 'manual',
          headers: {
            'content-type': 'application/json',
            'x-api-key': savedKey,
            'anthropic-version': '2023-06-01',
          },
          body: JSON.stringify({
            model,
            max_tokens: effectiveMaxTokens,
            system: sysText,
            messages: [{ role: 'user', content }],
            ...(budget ? { thinking: { type: 'enabled', budget_tokens: budget } } : {}),
          }),
          signal: reqSignal,
        });
        if (res.status >= 300 && res.status < 400) fail('model-failed', `Claude API returned redirect HTTP ${res.status}; redirects are not followed.`);
        const data = await readBoundedJson(res);
        if (!res.ok) fail('model-failed', `Claude API HTTP ${res.status}: ${String(data?.error?.message || '').slice(0, 260)}`);
        const textOut = (data?.content || []).filter(b => b.type === 'text').map(b => b.text).join('');
        if (!textOut.trim()) fail('invalid-model-output', 'Claude returned empty content.');
        return textOut;
      }

      // Codex API / Custom OpenAI-compatible API
      const base = validateSafeProviderBaseUrl(provider.apiBaseUrl, 'https://api.openai.com/v1');
      const userContent = images.length
        ? [
            ...images.map(img => ({ type: 'image_url', image_url: { url: `data:${img.mediaType || 'image/png'};base64,${img.data}` } })),
            { type: 'text', text: userText },
          ]
        : userText;
      const openAiEffort = effort === 'off' ? 'none' : effort === 'xhigh' ? 'high' : effort;
      const res = await fetchImpl(`${base}/chat/completions`, {
        method: 'POST',
        redirect: 'manual',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${savedKey}` },
        body: JSON.stringify({
          model,
          max_tokens: maxTokens,
          ...(openAiEffort ? { reasoning_effort: openAiEffort } : {}),
          messages: [
            { role: 'system', content: sysText },
            { role: 'user', content: userContent },
          ],
        }),
        signal: reqSignal,
      });
      if (res.status >= 300 && res.status < 400) fail('model-failed', `API returned redirect HTTP ${res.status}; redirects are not followed.`);
      const data = await readBoundedJson(res);
      if (!res.ok) fail('model-failed', `API HTTP ${res.status}: ${String(data?.error?.message || '').slice(0, 260)}`);
      const textOut = String(data?.choices?.[0]?.message?.content || '');
      if (!textOut.trim()) fail('invalid-model-output', 'Provider returned empty content.');
      return textOut;
    }

    // 2. Subscription CLI execution (uses authenticated ChatGPT Plus / Claude Pro / Google AI session)
    const cleanModel = String(model || '').trim();
    if (!SAFE_CLI_MODEL_RE.test(cleanModel)) {
      fail('invalid-provider-model', 'Model identifier contains disallowed characters for CLI execution.');
    }
    const exe = provider.executable?.trim() || provider.kind;
    if (UNSAFE_SHELL_ARG_RE.test(exe)) fail('invalid-input', '可执行文件路径包含非法字符。');
    const extraArgs = splitLaunchArgs(provider.launchArgs);
    if (extraArgs.some(a => UNSAFE_CMD_ARG_RE.test(a) || UNSAFE_SHELL_ARG_RE.test(a))) {
      fail('invalid-input', 'Launch arguments contain disallowed shell characters.');
    }
    if (provider.kind !== 'codex' && images.length > 0) {
      fail('vision-cli-unsupported', `${provider.name || provider.kind} 订阅 CLI 暂不支持图片输入，请在设置中填写对应 API 密钥或切换为 Codex / 支持多模态的模型路由。`);
    }
    const formatInstruction = outputFormat === 'text' ? 'Return only the requested text.' : 'Return only the single raw JSON object matching outputSchema.';
    const fullPrompt = `${sysText}\n\nIMPORTANT: Do NOT execute any shell commands or file tools. ${formatInstruction}\n\nINPUT PAYLOAD:\n${userText}`;

    if (provider.kind === 'codex') {
      const tmpDir = path.join(os.tmpdir(), `cs-codex-${randomUUID()}`);
      await mkdir(tmpDir, { recursive: true });
      const outFile = path.join(tmpDir, 'out.txt');
      const imgFiles = [];
      try {
        for (let i = 0; i < images.length; i++) {
          const ext = (images[i].mediaType || '').includes('jpeg') ? 'jpg' : 'png';
          const p = path.join(tmpDir, `img-${i}.${ext}`);
          await writeFile(p, Buffer.from(images[i].data, 'base64'));
          imgFiles.push(p);
        }
        const codexEffort = effort === 'off' ? 'none' : effort;
        const args = [
          'exec', '--skip-git-repo-check',
          '-m', cleanModel,
          ...(codexEffort ? ['-c', `model_reasoning_effort="${codexEffort}"`] : []),
          '-o', outFile,
          ...imgFiles.flatMap(f => ['-i', f]),
          ...extraArgs,
          '-',
        ];
        const res = await runCliCommand(exe, args, { env, stdinText: fullPrompt, timeoutMs: effectiveTimeoutMs, signal, spawnImpl });
        if (await fileExists(outFile)) {
          const outText = await readFile(outFile, 'utf8');
          if (outText.trim()) return outText;
        }
        if (!res.ok) fail('model-failed', `Codex CLI 调用失败：${(res.stderr || res.stdout || '请确认已在设置中登录 ChatGPT 订阅账号').slice(0, 280)}`);
        if (!res.stdout.trim()) fail('invalid-model-output', 'Codex CLI returned empty output.');
        return res.stdout;
      } finally {
        try { await rm(tmpDir, { recursive: true, force: true }); } catch {}
      }
    }

    if (provider.kind === 'claude') {
      const claudeEffort = effort && effort !== 'off' ? effort : '';
      const args = ['-p', '--model', cleanModel, ...(claudeEffort ? ['--effort', claudeEffort] : []), '--output-format', 'text', ...extraArgs];
      const res = await runCliCommand(exe, args, { env, stdinText: fullPrompt, timeoutMs: effectiveTimeoutMs, signal, spawnImpl });
      if (!res.ok) fail('model-failed', `Claude CLI 调用失败：${(res.stderr || res.stdout || '请确认已登录 Claude 订阅账号').slice(0, 280)}`);
      if (!res.stdout.trim()) fail('invalid-model-output', 'Claude CLI returned empty output.');
      return res.stdout;
    }

    if (provider.kind === 'gemini') {
      const geminiPromptFlag = outputFormat === 'text'
        ? 'Strictly follow the stdin system instructions and return ONLY the requested prose text.'
        : 'Strictly follow the stdin system instructions and output ONLY the valid JSON object.';
      const args = ['-m', cleanModel, '-p', geminiPromptFlag, ...extraArgs];
      const res = await runCliCommand(exe, args, { env, stdinText: fullPrompt, timeoutMs: effectiveTimeoutMs, signal, spawnImpl });
      if (!res.ok) fail('model-failed', `Gemini CLI 调用失败：${(res.stderr || res.stdout || '请确认已登录 Google 账号或配置 Gemini API Key').slice(0, 280)}`);
      if (!res.stdout.trim()) fail('invalid-model-output', 'Gemini CLI returned empty output.');
      return res.stdout;
    }

    if (provider.kind === 'antigravity') {
      const agyExe = resolveAgyExecutable(exe);
      const agyPaths = resolveAntigravityPaths(provider);
      const tokenInfo = await inspectAntigravityTokenFile(agyPaths);
      if (tokenInfo?.exists) {
        const res = await runAgyAcpRequest(agyExe, agyPaths.profileDir, env, {
          probeOnly: false,
          model: cleanModel,
          prompt: fullPrompt,
          timeoutMs: effectiveTimeoutMs,
          signal,
        });
        if (!res.text?.trim()) fail('invalid-model-output', 'Antigravity ACP returned empty output.');
        assertNotVerificationBanner(res.text);
        return res.text;
      }
      if (agyPaths.isIsolated) {
        fail('not-configured', '该独立 Antigravity 账号尚未登录，请先在「设置 → 订阅与 CLI 账号」点击登录并提交网页登录码。');
      }
      const agyEffort = ['low', 'medium', 'high', 'xhigh'].includes(effort) ? effort : '';
      const baseFlags = [
        '--disable-slash-commands',
        '--output-format', 'text',
        '--model', cleanModel,
        ...(agyEffort ? ['--effort', agyEffort] : []),
        ...extraArgs,
      ];
      let res;
      if (fullPrompt.length <= 22000) {
        res = await runCliCommand(agyExe, [...baseFlags, '-p', fullPrompt], { env, timeoutMs: effectiveTimeoutMs, signal, spawnImpl });
      } else {
        const tmpDir = path.join(os.tmpdir(), `cs-agy-${randomUUID()}`);
        await mkdir(tmpDir, { recursive: true });
        const promptFile = path.join(tmpDir, 'prompt.txt');
        try {
          await writeFile(promptFile, fullPrompt, 'utf8');
          res = await runCliCommand(
            agyExe,
            ['--add-dir', tmpDir, ...baseFlags, '-p', `Read the full instructions and input payload from ${promptFile} and return ONLY the requested output without extra commentary.`],
            { env, timeoutMs: effectiveTimeoutMs, signal, spawnImpl },
          );
        } finally {
          try { await rm(tmpDir, { recursive: true, force: true }); } catch {}
        }
      }
      if (!res.ok) fail('model-failed', `Antigravity CLI 调用失败：${(res.stderr || res.stdout || '请确认已在设置中登录 Antigravity Google 账号').slice(0, 280)}`);
      if (!res.stdout.trim()) fail('invalid-model-output', 'Antigravity CLI returned empty output.');
      assertNotVerificationBanner(res.stdout);
      return res.stdout;
    }

    fail('not-configured', `Provider "${provider.name}" has no saved API key or supported CLI.`);
  }

  async function pingModel({ provider, model, signal } = {}) {
    const startedAt = Date.now();
    const cleanModel = String(model || '').trim();
    const provId = 'sub:' + (provider?.id || '');
    if (!cleanModel) {
      return { status: 'offline', latencyMs: 0, code: 'invalid-input', error: '未指定模型 ID', checkedAt: new Date().toISOString(), provider: provId, model: '' };
    }
    const baseOpts = {
      provider,
      model: cleanModel,
      sysText: 'Reply with OK only.',
      userText: 'ping',
      maxTokens: 512,
      outputFormat: 'text',
      timeoutMs: 30000,
      signal,
    };
    try {
      await generateText({ ...baseOpts, reasoningEffort: '' });
      return {
        status: 'online',
        latencyMs: Math.max(1, Date.now() - startedAt),
        checkedAt: new Date().toISOString(),
        provider: provId,
        model: cleanModel,
      };
    } catch (err) {
      return {
        status: 'offline',
        latencyMs: Math.max(1, Date.now() - startedAt),
        code: String(err?.code || 'model-failed'),
        error: String(err?.message || err || '模型无响应').slice(0, 220),
        checkedAt: new Date().toISOString(),
        provider: provId,
        model: cleanModel,
      };
    }
  }

  return {
    hasApiKey,
    readApiKey,
    setApiKey,
    clearApiKey,
    prepareIsolatedHome,
    checkProvider,
    startSubscriptionLogin,
    submitSubscriptionLoginCode,
    stopActiveLogin,
    generateText,
    pingModel,
    close,
    async publicProviders(settings, { redactEnv = false } = {}) {
      const list = normalizeProviderList(settings?.providers);
      const out = [];
      for (const item of list) {
        let models = Array.isArray(item.models) ? [...item.models] : [];
        if (item.kind === 'codex') {
          const codexHome = expandUserPath(item.isolatedHomeDir || item.homeDir || '') || path.join(os.homedir(), '.codex');
          const cached = await readCodexCachedModels(codexHome);
          if (cached.length > 0) {
            const legacySet = new Set(['gpt-5.4', 'gpt-5.3-codex', 'gpt-5-codex', 'gpt-5-mini', 'o4-mini', 'gpt-4.1']);
            const userCustom = models.filter(m => !legacySet.has(m));
            models = [...new Set([...cached, ...userCustom])].slice(0, 40);
          }
        }
        out.push({
          ...item,
          ...(redactEnv ? { envText: '' } : {}),
          models,
          hasApiKey: await hasApiKey(item.id),
        });
      }
      return out;
    },
  };
}
