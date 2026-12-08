import { spawnSync } from 'node:child_process';
import { constants } from 'node:fs';
import { access, cp, lstat, mkdir, mkdtemp, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const pluginId = 'ddb4f4db-af94-4322-a17f-a5fa90ae9aa6';
const scriptDir = dirname(fileURLToPath(import.meta.url));
const runtimeItems = ['dist', 'locale', 'cordis.patch.yml', 'icon.svg', 'package.json', 'README.md', 'LICENSE', 'release.json'];
const managedItems = [...runtimeItems, 'node_modules'];
if (Number(process.versions.node.split('.')[0]) < 20) throw new Error('Node.js 20 or newer is required.');
const [workspace, action, ...options] = process.argv.slice(2);
if (!workspace || !['install', 'uninstall', 'rollback'].includes(action)
    || options.some(option => option !== '--skip-npm') || (action !== 'install' && options.length)) {
  throw new Error('Usage: install-runtime.mjs <workspace> <install|uninstall|rollback> [--skip-npm]');
}
const skipNpm = options.includes('--skip-npm');
const parent = resolve(workspace, '.dsh-created-plugins');
const target = join(parent, pluginId);
const maintenance = join(parent, '.' + pluginId + '.installer');
const previous = join(maintenance, 'previous');
const lock = join(maintenance, 'lock');

async function entryExists(path) {
  try {
    await lstat(path);
    return true;
  } catch (error) {
    if (error.code === 'ENOENT') return false;
    throw error;
  }
}

async function findSource() {
  for (const root of [join(scriptDir, 'plugin'), scriptDir, dirname(scriptDir)]) {
    if (await entryExists(join(root, 'dist/client.js')) && await entryExists(join(root, 'package.json'))) return root;
  }
  throw new Error('未找到构建产物。请完整解压安装包，或先运行 npm run build。');
}

function installDependencies(directory) {
  const windows = process.platform === 'win32';
  const npm = spawnSync(windows ? 'npm.cmd' : 'npm', ['--version'], { shell: windows });
  const manager = npm.status === 0 ? 'npm' : 'pnpm';
  const args = manager === 'npm'
    ? ['install', '--omit=dev', '--no-audit', '--no-fund']
    : ['install', '--prod', '--config.node-linker=hoisted'];
  const result = spawnSync(windows ? manager + '.cmd' : manager, args, { cwd: directory, stdio: 'inherit', shell: windows });
  if (result.status !== 0) throw new Error('安装运行时依赖失败，未替换现有插件。', { cause: result.error });
  const check = spawnSync(process.execPath, ['-e', "require('@napi-rs/canvas').createCanvas(1, 1); require('fflate'); require('zod')"], { cwd: directory, stdio: 'inherit' });
  if (check.status !== 0) throw new Error('运行时依赖校验失败，未替换现有插件。');
}

async function activate(staged, temporary, names) {
  const saved = join(temporary, 'saved');
  const older = join(temporary, 'older');
  await mkdir(saved);
  await mkdir(target, { recursive: true });
  const movedOld = [];
  const movedNew = [];
  let movedPrevious = false;
  try {
    for (const name of names) {
      if (await entryExists(join(target, name))) {
        await rename(join(target, name), join(saved, name));
        movedOld.push(name);
      }
      if (await entryExists(join(staged, name))) {
        await rename(join(staged, name), join(target, name));
        movedNew.push(name);
      }
    }
    if (movedOld.length) {
      await writeFile(join(saved, 'runtime-items.json'), JSON.stringify(names));
      if (await entryExists(previous)) {
        await rename(previous, older);
        movedPrevious = true;
      }
      await rename(saved, previous);
    }
  } catch (error) {
    try {
      if (movedPrevious) await rename(older, previous);
      for (const name of movedNew.reverse()) await rename(join(target, name), join(staged, name));
      for (const name of movedOld.reverse()) await rename(join(saved, name), join(target, name));
    } catch (restoreError) {
      throw Object.assign(new AggregateError([error, restoreError], `自动恢复失败，恢复文件保留在 ${temporary}`), { recoveryDirectory: temporary });
    }
    throw new Error('无法替换插件文件，已恢复原有文件。请退出 DeepSeek Harness 后重试。', { cause: error });
  }
}

async function run() {
  await mkdir(maintenance, { recursive: true });
  await mkdir(lock).catch(error => {
    if (error.code === 'EEXIST') throw new Error(`另一个安装操作仍在进行。若上次进程异常结束，检查后清理安装锁 ${lock}。`);
    throw error;
  });
  let temporary;
  try {
    const existing = await lstat(target).catch(error => { if (error.code !== 'ENOENT') throw error; });
    if (existing && (!existing.isDirectory() || existing.isSymbolicLink())) throw new Error(`插件目录不是实际目录：${target}`);
    if (action === 'uninstall') {
      if (await entryExists(join(target, '.git'))) throw new Error('插件目录也是 Git 工作区。请保留工作区并在 Harness 中停用插件。');
      await rm(target, { recursive: true, force: true });
      await rm(previous, { recursive: true, force: true });
      console.log('插件文件已移除。Harness 本地存储中的作品和账号保留。');
      return;
    }

    temporary = await mkdtemp(join(maintenance, 'stage-'));
    const staged = join(temporary, 'new');
    await mkdir(staged);
    let names;
    if (action === 'rollback') {
      if (!(await entryExists(previous))) throw new Error('没有可回退的上一个版本。');
      names = JSON.parse(await readFile(join(previous, 'runtime-items.json'), 'utf8'));
      if (!Array.isArray(names) || names.some(name => !managedItems.includes(name))) throw new Error('回退清单无效。');
      for (const name of names) {
        if (await entryExists(join(previous, name))) await cp(join(previous, name), join(staged, name), { recursive: true, verbatimSymlinks: true });
      }
    } else {
      const source = await findSource();
      for (const name of runtimeItems) {
        if (await entryExists(join(source, name))) await cp(join(source, name), join(staged, name), { recursive: true });
      }
      names = skipNpm ? runtimeItems : managedItems;
    }
    const manifest = JSON.parse(await readFile(join(staged, 'package.json'), 'utf8'));
    if (manifest.name !== '@dsh-local/view-' + pluginId) throw new Error('插件包标识不正确。');
    const required = ['dist/client.js', 'cordis.patch.yml', 'icon.svg', 'locale/en.json', 'locale/zh.json',
      ...Object.values(manifest.exports).filter(path => !path.includes('*'))];
    for (const path of required) await access(join(staged, path), constants.R_OK);
    const syntax = spawnSync(process.execPath, ['--check', join(staged, 'dist/client.js')], { stdio: 'inherit' });
    if (syntax.status !== 0) throw new Error('插件入口文件校验失败。');
    if (action === 'install' && !skipNpm) installDependencies(staged);
    await activate(staged, temporary, names);
    console.log(`${action === 'rollback' ? '回退' : '安装'}成功。请重新启动 DeepSeek Harness。`);
  } catch (error) {
    if (error.recoveryDirectory) temporary = undefined;
    throw error;
  } finally {
    try {
      if (temporary) await rm(temporary, { recursive: true, force: true });
    } finally {
      await rm(lock, { recursive: true, force: true });
    }
  }
}

await run();
