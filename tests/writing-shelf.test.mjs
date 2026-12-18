import test from 'node:test';
import assert from 'node:assert/strict';
import { shelfItems, shelfView, duplicateClipping } from '../src/atelier.js';
import { parseWorkspaceBackup, buildWorkspaceBackup } from '../src/model.js';

const items = shelfItems([
  { title: '起笔', text: '如何介绍自己', prompt: true },
  { title: '春茶', text: '春日茶园的故事', category: ' 田野笔记 ' },
  { title: '文章', text: '茶园' },
  { title: '风景', text: '春茶' },
  { title: '后记', text: '春茶' },
]);
test('categories survive backup parsing without adding fields to legacy sources', () => {
  const data = buildWorkspaceBackup([], []);
  data.shelves = [{ ref: '', items }];
  const saved = parseWorkspaceBackup(JSON.stringify(data)).backup.shelves[0].items;
  assert.deepEqual(saved, items);
  assert.equal(saved[1].category, '田野笔记');
  assert.deepEqual(saved[0], { title: '起笔', text: '如何介绍自己', prompt: true });
  assert.equal(shelfView(saved, { query: '田野' })[0].item.title, '春茶');
  assert.equal(shelfView(saved, { category: '田野笔记', type: 'prompt' }).length, 0);
});
test('local suggestions rank the brief without hiding or repeating remaining sources', () => {
  const results = shelfView(items, { brief: '春茶 茶园' });
  assert.equal(results[0].item.title, '春茶');
  assert.equal(results.filter((row) => row.recommended).length, 3);
  assert.equal(new Set(results.map((row) => row.item)).size, items.length);
  assert.equal(shelfView(items, { query: '茶园', brief: '介绍' }).length, 2);
  assert.deepEqual(
    shelfView(items, { brief: '   ' }).map((row) => row.item),
    items,
  );
});
test('duplicate detection handles width, case and whitespace while excluding the edited item', () => {
  const first = { text: 'ＡI   writing' };
  assert.equal(duplicateClipping([first], ' ai  Writing '), first);
  assert.ok(!duplicateClipping([first], 'ai writing', first));
  assert.ok(!duplicateClipping([first], 'ai writer'));
});
