import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

test('installer keeps the previous runtime on dependency failure and can roll back after upgrading', async t => {
  const root = await mkdtemp(join(tmpdir(), 'creator-installer-test-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const workspace = join(root, 'test workspace');
  const pluginId = 'ddb4f4db-af94-4322-a17f-a5fa90ae9aa6';
  const installed = join(workspace, '.dsh-created-plugins', pluginId);
  const installer = join(root, 'install-runtime.mjs');
  const plugin = join(root, 'plugin');
  await cp(fileURLToPath(new URL('../scripts/install-runtime.mjs', import.meta.url)), installer);
  await mkdir(join(plugin, 'dist'), { recursive: true });
  await mkdir(join(plugin, 'locale'));
  await writeFile(join(plugin, 'package.json'), JSON.stringify({
    name: '@dsh-local/view-' + pluginId, version: '1.0.0', exports: { './client': './dist/client.js' },
    dependencies: { 'creator-studio-install-test-missing': '0.0.1' },
  }));
  for (const file of ['cordis.patch.yml', 'icon.svg', 'locale/en.json', 'locale/zh.json']) {
    await writeFile(join(plugin, file), '{}');
  }
  const sourceClient = join(plugin, 'dist/client.js');
  const installedClient = join(installed, 'dist/client.js');
  const install = (action, options = [], env = process.env) => spawnSync(
    process.execPath, [installer, workspace, action, ...options], { env, encoding: 'utf8', timeout: 25000 },
  );
  const assertSuccess = result => assert.equal(result.status, 0, result.stderr || String(result.error || ''));

  await writeFile(sourceClient, '// version one');
  assertSuccess(install('install', ['--skip-npm']));
  const draft = join(workspace, 'draft.json');
  await writeFile(draft, '{"title":"existing draft"}');
  await writeFile(sourceClient, '// version two');
  const failure = install('install', [], {
    ...process.env, npm_config_offline: 'true', npm_config_cache: join(root, 'empty-cache'),
  });
  assert.equal(failure.status, 1, failure.stderr || String(failure.error || ''));
  assert.match(failure.stderr, /安装运行时依赖失败/);
  assert.equal(await readFile(installedClient, 'utf8'), '// version one');

  assertSuccess(install('install', ['--skip-npm']));
  assert.equal(await readFile(installedClient, 'utf8'), '// version two');
  assertSuccess(install('rollback'));
  assert.equal(await readFile(installedClient, 'utf8'), '// version one');
  assert.equal(await readFile(draft, 'utf8'), '{"title":"existing draft"}');
});
