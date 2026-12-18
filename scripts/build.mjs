import { readFile, writeFile, mkdir, copyFile, readdir, rm } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { dictionaries } from '../src/locales.js';

function stripEsmSyntax(source) {
  const src = String(source || '');
  const len = src.length;
  let out = '';
  let i = 0;
  let brace = 0, paren = 0, bracket = 0;
  let atLineStart = true;
  let atStmtStart = true;
  let canStartRegex = true;

  const REGEX_PRE_KEYWORDS = new Set([
    'return', 'throw', 'case', 'in', 'of', 'else', 'typeof', 'void', 'delete', 'await', 'yield', 'new', 'do',
  ]);
  const isIdentStart = ch => /[A-Za-z_$]/.test(ch);
  const isIdentPart = ch => /[A-Za-z0-9_$]/.test(ch);

  const skipWsAndComments = pos => {
    while (pos < len) {
      const ch = src[pos];
      if (ch === ' ' || ch === '\t' || ch === '\r' || ch === '\n') { pos++; continue; }
      if (ch === '/' && src[pos + 1] === '/') {
        pos += 2;
        while (pos < len && src[pos] !== '\n') pos++;
        continue;
      }
      if (ch === '/' && src[pos + 1] === '*') {
        pos += 2;
        while (pos < len && !(src[pos] === '*' && src[pos + 1] === '/')) pos++;
        pos = Math.min(len, pos + 2);
        continue;
      }
      break;
    }
    return pos;
  };

  const skipRegexLiteral = pos => {
    pos++; // skip opening '/'
    let inClass = false;
    while (pos < len) {
      const ch = src[pos++];
      if (ch === '\\') { if (pos < len) pos++; continue; }
      if (ch === '[') { inClass = true; continue; }
      if (ch === ']') { inClass = false; continue; }
      if (ch === '/' && !inClass) break;
      if (ch === '\n') break;
    }
    while (pos < len && /[a-z]/i.test(src[pos])) pos++;
    return pos;
  };

  const skipStringOrTemplate = pos => {
    const q = src[pos++];
    while (pos < len) {
      const ch = src[pos];
      if (ch === '\\') { pos += 2; continue; }
      if (q === '`' && ch === '$' && src[pos + 1] === '{') {
        pos += 2;
        let depth = 1;
        let innerRegex = true;
        while (pos < len && depth > 0) {
          const c = src[pos];
          if (c === "'" || c === '"' || c === '`') { pos = skipStringOrTemplate(pos); innerRegex = false; }
          else if (c === '/' && src[pos + 1] === '/') { pos += 2; while (pos < len && src[pos] !== '\n') pos++; }
          else if (c === '/' && src[pos + 1] === '*') { pos += 2; while (pos < len && !(src[pos] === '*' && src[pos + 1] === '/')) pos++; pos = Math.min(len, pos + 2); }
          else if (c === '/' && innerRegex) { pos = skipRegexLiteral(pos); innerRegex = false; }
          else if (c === '{') { depth++; pos++; innerRegex = true; }
          else if (c === '}') { depth--; pos++; innerRegex = false; }
          else if (/[([,;:=?!~&|+\-*%<>]/.test(c)) { pos++; innerRegex = true; }
          else if (/\s/.test(c)) { pos++; }
          else { pos++; innerRegex = false; }
        }
        continue;
      }
      pos++;
      if (ch === q) break;
    }
    return pos;
  };

  const scanStatementEnd = pos => {
    let b = 0, p = 0, k = 0;
    let rOk = true;
    while (pos < len) {
      const ch = src[pos];
      if (ch === "'" || ch === '"' || ch === '`') { pos = skipStringOrTemplate(pos); rOk = false; continue; }
      if (ch === '/' && src[pos + 1] === '/') { pos += 2; while (pos < len && src[pos] !== '\n') pos++; continue; }
      if (ch === '/' && src[pos + 1] === '*') { pos += 2; while (pos < len && !(src[pos] === '*' && src[pos + 1] === '/')) pos++; pos = Math.min(len, pos + 2); continue; }
      if (ch === '/' && rOk) { pos = skipRegexLiteral(pos); rOk = false; continue; }
      if (ch === '{') { b++; rOk = true; }
      else if (ch === '}') { if (b > 0) b--; rOk = false; }
      else if (ch === '(') { p++; rOk = true; }
      else if (ch === ')') { if (p > 0) p--; rOk = false; }
      else if (ch === '[') { k++; rOk = true; }
      else if (ch === ']') { if (k > 0) k--; rOk = false; }
      else if (ch === ';' && b === 0 && p === 0 && k === 0) return pos + 1;
      else if (ch === '\n' && b === 0 && p === 0 && k === 0) {
        const before = src.slice(Math.max(0, pos - 40), pos).trimEnd();
        if (/['"]$/.test(before)) return pos + 1;
      } else if (/[=,?:!~&|+\-*%<>]/.test(ch)) {
        rOk = true;
      } else if (!/\s/.test(ch)) {
        rOk = false;
      }
      pos++;
    }
    return pos;
  };

  while (i < len) {
    const ch = src[i];
    if (ch === "'" || ch === '"' || ch === '`') {
      const end = skipStringOrTemplate(i);
      out += src.slice(i, end);
      i = end;
      atLineStart = false;
      atStmtStart = false;
      canStartRegex = false;
      continue;
    }
    if (ch === '/' && src[i + 1] === '/') {
      const end = src.indexOf('\n', i);
      const stop = end < 0 ? len : end + 1;
      out += src.slice(i, stop);
      if (end >= 0) atLineStart = true;
      i = stop;
      continue;
    }
    if (ch === '/' && src[i + 1] === '*') {
      const end = src.indexOf('*/', i + 2);
      const stop = end < 0 ? len : end + 2;
      out += src.slice(i, stop);
      if (src.slice(i, stop).includes('\n')) atLineStart = true;
      i = stop;
      continue;
    }
    if (ch === '/' && canStartRegex) {
      const end = skipRegexLiteral(i);
      out += src.slice(i, end);
      i = end;
      atLineStart = false;
      atStmtStart = false;
      canStartRegex = false;
      continue;
    }
    if (ch === ' ' || ch === '\t' || ch === '\r' || ch === '\n') {
      out += ch;
      if (ch === '\n') atLineStart = true;
      i++;
      continue;
    }
    if (brace === 0 && paren === 0 && bracket === 0 && (atStmtStart || atLineStart)) {
      if (src.startsWith('import', i) && (i + 6 >= len || !isIdentPart(src[i + 6]))) {
        const nextPos = skipWsAndComments(i + 6);
        if (src[nextPos] !== '(' && src[nextPos] !== '.') {
          const end = scanStatementEnd(i);
          out += src.slice(i, end).replace(/[^\n]/g, '');
          i = end;
          atLineStart = true;
          atStmtStart = true;
          canStartRegex = true;
          continue;
        }
      }
      if (src.startsWith('export', i) && (i + 6 >= len || !isIdentPart(src[i + 6]))) {
        const afterExport = skipWsAndComments(i + 6);
        if (src[afterExport] === '{' || src[afterExport] === '*') {
          const end = scanStatementEnd(i);
          out += src.slice(i, end).replace(/[^\n]/g, '');
          i = end;
          atLineStart = true;
          atStmtStart = true;
          canStartRegex = true;
          continue;
        }
        out += src.slice(i + 6, afterExport).replace(/[^\n]/g, '');
        i = afterExport;
        atStmtStart = true;
        atLineStart = false;
        canStartRegex = true;
        continue;
      }
    }
    if (isIdentStart(ch)) {
      let end = i + 1;
      while (end < len && isIdentPart(src[end])) end++;
      const word = src.slice(i, end);
      out += word;
      i = end;
      atLineStart = false;
      atStmtStart = false;
      canStartRegex = REGEX_PRE_KEYWORDS.has(word);
      continue;
    }
    if (ch === '{') { brace++; atStmtStart = true; canStartRegex = true; }
    else if (ch === '}') { if (brace > 0) brace--; atStmtStart = true; canStartRegex = brace === 0; }
    else if (ch === '(') { paren++; atStmtStart = false; canStartRegex = true; }
    else if (ch === ')') { if (paren > 0) paren--; atStmtStart = false; canStartRegex = false; }
    else if (ch === '[') { bracket++; atStmtStart = false; canStartRegex = true; }
    else if (ch === ']') { if (bracket > 0) bracket--; atStmtStart = false; canStartRegex = false; }
    else if (ch === ';') { atStmtStart = true; canStartRegex = true; }
    else if (/[=,?:!~&|+\-*%<>]/.test(ch)) { atStmtStart = false; canStartRegex = true; }
    else if (ch === '/') { atStmtStart = false; canStartRegex = true; }
    else { atStmtStart = false; canStartRegex = false; }
    atLineStart = false;
    out += ch;
    i++;
  }
  return out;
}

const root = fileURLToPath(new URL('../', import.meta.url));
const read = path => readFile(resolve(root, path), 'utf8');
const manifest = JSON.parse(await read('package.json'));
const patch = JSON.parse(await read('cordis.patch.yml'));
if (manifest.name !== '@dsh-local/view-ddb4f4db-af94-4322-a17f-a5fa90ae9aa6' || manifest.version !== '3.30.0' || manifest.dsh.bundle.patch !== './cordis.patch.yml') throw new Error('Invalid manifest');
if (!Array.isArray(patch) || patch.some(op => Object.keys(op).join() !== 'insert' || !Array.isArray(op.insert))) throw new Error('Only plain insert arrays are permitted');
for (const entry of patch.flatMap(op => op.insert)) {
  if (!entry.id.startsWith(manifest.name + ':') || entry.name !== manifest.name) throw new Error('Invalid plugin entry identity');
}
const css = await read('src/style.css');
if (/#[\da-f]{3,8}\b|rgba?\(|hsla?\(/i.test(css)) throw new Error('UI colors must come from theme tokens');

// Verify bilingual dictionary key parity, placeholder parity, and client.js literal key coverage
const zhKeys = Object.keys(dictionaries.zh).sort();
const enKeys = Object.keys(dictionaries.en).sort();
if (JSON.stringify(zhKeys) !== JSON.stringify(enKeys)) {
  const missingInEn = zhKeys.filter(k => !Object.hasOwn(dictionaries.en, k));
  const missingInZh = enKeys.filter(k => !Object.hasOwn(dictionaries.zh, k));
  throw new Error(`Locale key mismatch! Missing in en: [${missingInEn.join(', ')}]; missing in zh: [${missingInZh.join(', ')}]`);
}
for (const key of zhKeys) {
  const phZh = [...String(dictionaries.zh[key]).matchAll(/\{(\w+)\}/g)].map(m => m[1]).sort().join(',');
  const phEn = [...String(dictionaries.en[key]).matchAll(/\{(\w+)\}/g)].map(m => m[1]).sort().join(',');
  if (phZh !== phEn) throw new Error(`Locale placeholder mismatch for "${key}": zh={${phZh}} vs en={${phEn}}`);
}
const desk = await read('src/cover-layout.js') + '\n' + await read('src/backup-client.js') + '\n' + await read('src/book-batch.js') + '\n' + await read('src/book-memory.js') + '\n' + await read('src/plan-client.js') + '\n' + await read('src/books-client.js') + '\n' + await read('src/studio-desk.js') + '\n' + await read('src/organizer.js');
const rawClientSrc = await read('src/client.js');
const novelClient = await read('src/novel-client.js');
const novelLaunchClient = await read('src/novel-launch-client.js');
for (const m of [rawClientSrc, desk, novelClient, novelLaunchClient].join('\n').matchAll(/\bt\('([A-Za-z0-9_.-]+)'\s*[,)]/g)) {
  const key = m[1];
  if (!Object.hasOwn(dictionaries.zh, key) || !Object.hasOwn(dictionaries.en, key)) {
    throw new Error(`Missing locale key referenced in src/client.js: "${key}"`);
  }
}

function minifyCssForBundle(rawCss) {
  return String(rawCss || '')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .replace(/\s*([{};])\s*/g, '$1')
    .replace(/;\}/g, '}')
    .trim();
}

const visual = stripEsmSyntax(await read('src/visual.js'));
const fingerprints = stripEsmSyntax(await read('src/content-fingerprint.js'));
const runCleanup = stripEsmSyntax(await read('src/run-cleanup.js'));
const wechatFormat = stripEsmSyntax(await read('src/wechat-format.js'));
// Isolate the browser codec from both the host module loader and window globals.
const codecRoot = new URL('../', import.meta.resolve('fflate/browser'));
const codecLicense = await readFile(new URL('LICENSE', codecRoot), 'utf8');
const codecCode = await readFile(new URL('umd/index.js', codecRoot), 'utf8');
const zipTools = '/*! ' + codecLicense + ' */\nconst workspaceCodec = (() => {const module={exports:{}}, exports=module.exports;\n'
  + codecCode + '\nreturn module.exports;})();\n' + stripEsmSyntax(await read('src/workspace-zip.js'));
const atelier = stripEsmSyntax(await read('src/quick-find.js')) + '\n' + stripEsmSyntax(await read('src/data-center.js')) + '\n' + stripEsmSyntax(await read('src/smart-shelf.js')) + '\n' + stripEsmSyntax(await read('src/voice-client.js')) + '\n' + stripEsmSyntax(await read('src/series-client.js')) + '\n' + stripEsmSyntax(desk) + '\n' + zipTools + '\n' + stripEsmSyntax(await read('src/atelier.js')) + '\n' + stripEsmSyntax(await read('src/atelier-client.js'));
const model = stripEsmSyntax(await read('src/model.js'));
const locales = stripEsmSyntax(await read('src/locales.js'));
const novelPresets = stripEsmSyntax(await read('src/novel-presets.js'));
const novelDiff = stripEsmSyntax(await read('src/novel-diff.js'));
const novelCover = stripEsmSyntax(await read('src/novel-cover.js'));
const client = stripEsmSyntax(rawClientSrc).replace("'__STUDIO_CSS__'", JSON.stringify(minifyCssForBundle(css)));
if (/require\(['"]@deepseek-ai\//.test(client)) throw new Error('Do not import internal Client packages');
const artifact = `window.__ModuleLoader__.load({\n id: ${JSON.stringify(manifest.name)},\n factory(require) {\n const React = require('react');\n ${visual}\n ${fingerprints}\n ${runCleanup}\n ${wechatFormat}\n${atelier}\n${model}\n ${locales}\n ${novelPresets}\n${novelDiff}\n${novelCover}\n${stripEsmSyntax(novelLaunchClient)}\n${stripEsmSyntax(novelClient)}\n ${client}\n return { inject, apply };\n }\n});\n`;
await rm(resolve(root, 'dist/v370'), { recursive: true, force: true });
await mkdir(resolve(root, 'dist/v370/style-previews'), { recursive: true });
await writeFile(resolve(root, 'dist/client.js'), artifact);
const hostNames = (await readdir(resolve(root, 'src'))).filter(name => name.endsWith('.js') && !['client.js', 'books-client.js', 'backup-client.js', 'cover-layout.js', 'book-batch.js', 'book-memory.js', 'plan-client.js', 'novel-client.js', 'novel-launch-client.js', 'quick-find.js', 'data-center.js', 'smart-shelf.js', 'voice-client.js', 'series-client.js', 'atelier-client.js', 'atelier.js', 'studio-desk.js', 'organizer.js', 'workspace-zip.js', 'model.js', 'locales.js'].includes(name));
const previewNames = (await readdir(resolve(root, 'src/style-previews'))).filter(name => /\.(?:jpe?g|png|webp)$/i.test(name));
if (previewNames.length < 14) throw new Error('Expected at least 14 style preview images in src/style-previews');
for (const legacyDir of ['dist/v360', 'dist/v350', 'dist/v340']) {
  await rm(resolve(root, legacyDir), { recursive: true, force: true });
}
for (const name of hostNames) await copyFile(resolve(root, 'src', name), resolve(root, 'dist/v370', name));
for (const img of previewNames) await copyFile(resolve(root, 'src/style-previews', img), resolve(root, 'dist/v370/style-previews', img));
const hostSet = new Set(hostNames);
for (const name of hostNames) {
  const code = await read('dist/v370/' + name);
  for (const m of code.matchAll(/(?:import|export)[^;\n]*\s+from\s+['"](\.\/[^'"]+)['"]/g)) {
    const dep = m[1].slice(2);
    if (!hostSet.has(dep)) throw new Error(`Missing Host module dependency "${m[1]}" imported from dist/v370/${name}`);
  }
}
for (const path of [...hostNames.map(name => 'dist/v370/' + name), 'dist/client.js']) {
  const result = spawnSync(process.execPath, ['--check', resolve(root, path)], { stdio: 'inherit' });
  if (result.status !== 0) throw new Error('Syntax check failed: ' + path);
}
for (const path of Object.values(manifest.exports)) {
  if (!path.includes('*')) await readFile(resolve(root, path));
}
for (const path of ['locale/zh.json', 'locale/en.json']) {
  const locale = JSON.parse(await read(path));
  if (!locale.meta?.title || !locale.meta?.description) throw new Error('Missing display metadata');
}
const icon = await read('icon.svg');
if (!icon.startsWith('<svg xmlns="http://www.w3.org/2000/svg"') || Buffer.byteLength(icon) > 262144) throw new Error('Invalid icon');
console.log(`Built creator studio ${manifest.version}: ${hostNames.length} Host modules, browser factory, exports and metadata verified.`);
