import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildWeChatFromXiaohongshuBrief as expand,
  splitWeChatToXiaohongshuSeries as split,
} from '../src/wechat-format.js';
test('balanced chapter grouping preserves the intro, short lines and long ending', () => {
  const body =
    '开头。\n' +
    [1, 2, 3, 4].map((n) => '## 第' + n + '章\n段落' + n + '。').join('\n') +
    '\n' +
    '长'.repeat(1500) +
    '结尾。';
  const rows = split({ body, title: '🌱春天', accountId: 'old', design: { brandMark: 'other' } }, { count: 3 });
  assert.equal(rows.length, 3);
  assert.equal(
    rows
      .map((r) => r.body)
      .join('')
      .replace(/\s/g, ''),
    body.replace(/[#\s]/g, ''),
  );
  assert.ok(rows.every((r) => !r.design.brandMark && !r.accountId && r.pages.length >= 2));
});
test('one post has no series boilerplate and a short note creates no blank episodes', () => {
  const note = { title: '笔记', body: '一条完整的短句。' };
  const [one] = split(note, { count: 1 });
  assert.equal(one.title, note.title);
  assert.equal(one.body, note.body);
  assert.deepEqual(one.topics, []);
  assert.equal(split(note, { count: 6 }).length, 1);
  assert.equal(split({ body: '一。二。三。' }, { count: 3 }).length, 3);
});
test('table headers stay with the data even across posts', () => {
  const rows = split({ body: '|工具|用法|\n|---|---|\n|纸|写字|\n|笔|画画|' }, { count: 2 });
  assert.equal(rows.length, 2);
  assert.match(rows[1].body, /工具：笔；用法：画画/);
});
test('WeChat adaptation avoids duplicate page text and does not transfer assets', () => {
  const note = {
    title: '题目',
    body: '第一段',
    pages: [
      { id: 'cover' },
      { copy: '第一段' },
      { heading: '想法', copy: '第二段', assetId: 'private' },
      { copy: '第二段' },
    ],
  };
  const draft = expand(note);
  assert.equal(draft.body, '第一段\n\n## 想法\n\n第二段');
  assert.ok(!JSON.stringify(draft).includes('private'));
  assert.equal(note.body, '第一段');
});
