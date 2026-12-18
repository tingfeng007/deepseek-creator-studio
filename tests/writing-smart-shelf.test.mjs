import test from 'node:test';
import assert from 'node:assert/strict';
import { relatedSources, sourceBundle, suggestSourceCategory, sourcePreferenceKey } from '../src/smart-shelf.js';
const article = { title: '采访实录', text: '咖啡。' + '前言'.repeat(1800) + '云南咖啡的日晒处理与发酵工艺。' };
test('local ranking finds a relevant passage deep in a long article and explains it', () => {
  const [row] = relatedSources([article], '云南咖啡 日晒 发酵工艺');
  assert.match(row.excerpt, /日晒处理/);
  assert.ok(row.excerpt.length <= 660);
  assert.ok(row.terms.includes('云南咖啡'));
  assert.equal(sourceBundle([row]), '【采访实录】\n' + row.excerpt);
});
test('prompts, duplicate text, unrelated and attached sources stay out of suggestions', () => {
  const list = [
    { ...article, prompt: true },
    article,
    { ...article, title: '重复' },
    { title: '无关', text: '茶园' },
  ];
  const rows = relatedSources(list, '云南咖啡');
  assert.equal(rows.length, 1);
  assert.equal(rows[0].item, article);
  assert.equal(relatedSources(list, '云南咖啡', sourceBundle(rows)).length, 0);
  assert.deepEqual(relatedSources(list, '一篇 文章 帮我'), []);
  assert.notEqual(sourcePreferenceKey(), sourcePreferenceKey('a'));
});
test('matches Latin words without inside-word false hits, normalizes width and caps results', () => {
  const items = Array.from({ length: 8 }, (_, i) => ({ title: 'AI reports', text: '图表' + i }));
  assert.equal(relatedSources([{ title: 'Mail', text: 'rail' }], 'AI').length, 0);
  assert.equal(relatedSources(items, 'ＡＩ').length, 4);
  assert.equal(relatedSources(items, 'ai', sourceBundle(relatedSources(items, 'ai', '', 1))).length, 4);
});
test('suggested categories use matching history or fall back to recognizable patterns', () => {
  assert.equal(
    suggestSourceCategory(
      [{ title: '云南咖啡', text: '云南咖啡与发酵工艺', category: '探店' }],
      '云南咖啡',
      '发酵工艺',
      false,
    ),
    '探店',
  );
  assert.equal(suggestSourceCategory([], '', '统计报告', false), '数据研究');
  assert.equal(suggestSourceCategory([], '', 'Interview', true), 'Interviews');
  assert.equal(suggestSourceCategory([], '', '', false), '');
});
