import test from 'node:test';
import assert from 'node:assert/strict';
import { findStudioCommands, recentStudioPosts } from '../src/quick-find.js';
const commands = [
  { name: '个人文风学习', group: 'tools', alias: '文风诊断 style' },
  { name: '文风', group: 'pages' },
  { name: '文风诊断', group: 'tools', alias: '写作工具' },
];
test('command search ranks exact labels before prefixes and aliases', () => {
  assert.deepEqual(
    findStudioCommands(commands, '文风').map((x) => x.name),
    ['文风', '文风诊断', '个人文风学习'],
  );
  assert.equal(findStudioCommands(commands, ' ＳＴＹＬＥ ')[0].name, '个人文风学习');
  assert.equal(findStudioCommands(commands, '诊断 写作', 'tools').length, 1);
  assert.equal(findStudioCommands(commands, '', 'pages').length, 1);
  assert.equal(findStudioCommands(commands, '文风', 'posts').length, 0);
});
test('recent posts skip the open note and preserve source order', () => {
  const posts = Array.from({ length: 7 }, (_, i) => ({ id: i, updatedAt: new Date(i * 1000).toISOString() }));
  assert.deepEqual(
    recentStudioPosts(posts, 5).map((n) => n.id),
    [6, 4, 3, 2],
  );
  assert.equal(posts[0].id, 0);
});
