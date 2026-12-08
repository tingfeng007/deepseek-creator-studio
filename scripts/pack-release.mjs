import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import { join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { zipSync, unzipSync, strToU8 } from 'fflate';

const ROOT = fileURLToPath(new URL('../', import.meta.url));
const ARTIFACTS_DIR = resolve(ROOT, 'artifacts');

async function collectFiles(absDir, zipPrefix, entries) {
  const items = await readdir(absDir, { withFileTypes: true });
  for (const item of items) {
    const absPath = join(absDir, item.name);
    const zipPath = `${zipPrefix}/${item.name}`;
    if (item.isDirectory()) {
      await collectFiles(absPath, zipPath, entries);
    } else if (item.isFile()) {
      entries[zipPath] = new Uint8Array(await readFile(absPath));
    } else {
      throw new Error(`Unsupported release entry: ${zipPath}`);
    }
  }
}

const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
const git = (...args) => execFileSync('git', args, { cwd: ROOT, encoding: 'utf8' }).trim();
const commit = git('rev-parse', 'HEAD');
if (git('status', '--porcelain', '--untracked-files=all')) {
  throw new Error('Commit release inputs before packaging so the archive can be traced to an exact commit.');
}

function verifyTarball(tgzBytes, expected) {
  const archive = gunzipSync(tgzBytes);
  const remaining = new Set(Object.keys(expected));
  let offset = 0;
  for (; offset + 512 <= archive.length && archive[offset];) {
    const header = archive.subarray(offset, offset + 512);
    const path = header.toString('utf8', 0, 100).split('\0')[0];
    const sizeField = header.toString('ascii', 124, 136).replace(/\0/g, '').trim();
    const size = /^[0-7]+$/.test(sizeField) ? Number.parseInt(sizeField, 8) : NaN;
    const start = offset + 512;
    if (![0, 48].includes(header[156]) || header[345] || !Number.isSafeInteger(size)
        || start + size > archive.length || !path.startsWith('package/')) {
      throw new Error(`Invalid npm tarball entry: ${path}`);
    }
    const entry = 'plugin/' + path.slice('package/'.length);
    if (!remaining.delete(entry) || !archive.subarray(start, start + size).equals(Buffer.from(expected[entry]))) {
      throw new Error(`Unexpected or changed npm tarball entry: ${path}`);
    }
    offset = start + Math.ceil(size / 512) * 512;
  }
  if (remaining.size || archive.length - offset < 1024 || archive.subarray(offset).some(byte => byte !== 0)) {
    throw new Error(`Incomplete npm tarball. Missing entries: ${[...remaining].join(', ')}`);
  }
}

const manifest = JSON.parse(await readFile(resolve(ROOT, 'package.json'), 'utf8'));
const version = manifest.version;

console.log('[1/5] Building plugin...');
execFileSync(process.execPath, [resolve(ROOT, 'scripts/build.mjs')], { cwd: ROOT, stdio: 'inherit' });

console.log('[2/5] Preparing artifacts directory...');
await mkdir(ARTIFACTS_DIR, { recursive: true });
const temporary = await mkdtemp(join(ARTIFACTS_DIR, '.pack-'));

try {
  console.log('[3/5] Packing npm tarball (.tgz)...');
  const npmCmd = process.platform === 'win32' ? 'npm.cmd' : 'npm';
  const packRes = spawnSync(npmCmd, ['pack', '--pack-destination', relative(ROOT, temporary)], { cwd: ROOT, stdio: 'inherit', shell: process.platform === 'win32' });
  if (packRes.status !== 0) throw new Error(`npm pack failed with status ${packRes.status}`);
  const tgzFiles = (await readdir(temporary)).filter(name => name.endsWith('.tgz'));
  if (tgzFiles.length !== 1) throw new Error('Expected exactly one npm tarball.');
  const [tgzName] = tgzFiles;
  const tgzBytes = await readFile(join(temporary, tgzName));
  console.log('[4/5] Verifying runtime files and npm tarball...');
  const entries = {};
  for (const dirName of ['dist', 'locale']) {
    await collectFiles(resolve(ROOT, dirName), `plugin/${dirName}`, entries);
  }
  for (const fileName of ['cordis.patch.yml', 'icon.svg', 'package.json', 'README.md', 'LICENSE']) {
    entries[`plugin/${fileName}`] = new Uint8Array(await readFile(resolve(ROOT, fileName)));
  }
  for (const fileName of ['dist/client.js', 'dist/v370/store.js', 'locale/en.json', 'locale/zh.json']) {
    if (!entries['plugin/' + fileName]) throw new Error(`Missing runtime file: ${fileName}`);
  }
  const svg = Buffer.from(entries['plugin/icon.svg']).toString('utf8');
  if (entries['plugin/icon.svg'].length > 256 * 1024 || !/<svg\b[^>]*\bviewBox="0 0 64 64"/.test(svg)
      || /<\s*(?:script|foreignObject)\b|\bon[a-z]+\s*=/i.test(svg)) throw new Error('Invalid plugin icon.');
  verifyTarball(tgzBytes, entries);
  if (git('rev-parse', 'HEAD') !== commit || git('status', '--porcelain', '--untracked-files=all')) {
    throw new Error('Release inputs changed during packaging. Rebuild, commit the generated files, then retry.');
  }

  console.log('[5/5] Creating and verifying the release ZIP...');
  for (const fileName of ['install.ps1', 'install.sh', 'install-runtime.mjs']) {
    entries[fileName] = new Uint8Array(await readFile(resolve(ROOT, 'scripts', fileName)));
  }
  entries['plugin/release.json'] = strToU8(JSON.stringify({ version, commit, npmTarball: tgzName, npmSha256: sha256(tgzBytes) }, null, 2) + '\n');

  const batContent = [
    '@echo off',
    'chcp 65001 >nul',
    'cd /d "%~dp0"',
    'powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0install.ps1"',
    'echo.',
    'pause',
    '',
  ].join('\r\n');
  entries['双击安装-Windows.bat'] = strToU8(batContent);

  const guideContent = [
    `文枢工坊 · QuillAxis v${version} — 独立安装包使用指南`,
    `Git 提交：${commit}`,
    '================================================',
    '',
    '一、安装前提',
    '1. 电脑上已安装 DeepSeek Harness 桌面端。',
    '2. 电脑上已安装 Node.js >= 20（下载地址：https://nodejs.org/ ，安装时一路点 Next 即可）。',
    '',
    '二、一键安装方法',
    '- Windows 用户：',
    '  1. 将本压缩包完整解压到一个文件夹（不要直接在压缩包预览窗口里点）。',
    '  2. 双击运行「双击安装-Windows.bat」。',
    '  3. 等待依赖安装完成后，彻底退出并重新打开 DeepSeek Harness。',
    '',
    '- macOS / Linux 用户：',
    '  1. 解压本压缩包后打开终端进入解压目录。',
    '  2. 运行命令：bash install.sh',
    '  3. 彻底退出并重新打开 DeepSeek Harness。',
    '',
    '三、自定义工作区路径（如你修改过 DeepSeek Harness 默认文档路径）',
    '- Windows PowerShell: .\\install.ps1 -WorkspaceDir "D:\\your\\deepseek-harness\\default-workspace"',
    '- macOS / Linux: bash install.sh --workspace "/your/deepseek-harness/default-workspace"',
    '',
    '四、卸载方法（保留所有创作数据）',
    '- Windows PowerShell: .\\install.ps1 -Uninstall',
    '- macOS / Linux: bash install.sh --uninstall',
    '',
    '五、回退到上一个已安装版本',
    '- Windows PowerShell: .\\install.ps1 -Rollback',
    '- macOS / Linux: bash install.sh --rollback',
    '',
  ].join('\r\n');
  entries['安装说明.txt'] = strToU8(guideContent);

  const zipBytes = zipSync(entries, { level: 6 });
  const unpacked = unzipSync(zipBytes);
  if (Object.keys(unpacked).length !== Object.keys(entries).length ||
      Object.entries(entries).some(([name, bytes]) => !unpacked[name] || !Buffer.from(unpacked[name]).equals(Buffer.from(bytes)))) {
    throw new Error('Installation ZIP does not match the verified files.');
  }
  const zipName = `creator-studio-v${version}-release.zip`;
  const checksumName = `creator-studio-v${version}-SHA256SUMS.txt`;
  await writeFile(join(temporary, zipName), zipBytes);
  await writeFile(join(temporary, checksumName), `# Git commit ${commit}\n${sha256(zipBytes)}  ${zipName}\n${sha256(tgzBytes)}  ${tgzName}\n`);
  for (const name of [tgzName, zipName, checksumName]) await rename(join(temporary, name), join(ARTIFACTS_DIR, name));

  const zipInfo = await stat(join(ARTIFACTS_DIR, zipName));
  console.log('');
  console.log(`Release ZIP ready: artifacts/${zipName} (${(zipInfo.size / 1024 / 1024).toFixed(2)} MB)`);
  console.log(`Standard npm tarball: artifacts/${tgzName}`);
  console.log(`SHA-256 checksums: artifacts/${checksumName}`);
} finally {
  await rm(temporary, { recursive: true, force: true });
}
