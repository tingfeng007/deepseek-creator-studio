import test from 'node:test';
import assert from 'node:assert/strict';
import { planCovers } from '../src/cover-ideas.js';
import { coverIdeaDraft, createStudioModel } from '../src/model.js';
const input = {
  action: 'cover.ideas',
  title: '原稿',
  platform: 'wechat',
  body: '文章正文',
  direction: '写给学生',
  english: false,
};
const ideas = ['一', '二', '三'].map((title) => ({
  angle: title,
  title,
  heading: '主文案',
  copy: '副文案',
  visual: '俯拍桌面',
}));
const raw = JSON.stringify({ ideas });
test('cover planning requests three comparable directions for the selected platform', async () => {
  for (const [platform, ratio] of [
    ['wechat', '2.35:1'],
    ['xiaohongshu', '3:4'],
  ]) {
    const output = await planCovers({ ...input, platform }, async (req) => {
      assert.ok(req.sysText.includes(ratio));
      assert.equal(JSON.parse(req.userText).body, input.body);
      return { raw };
    });
    assert.deepEqual(output.ideas, ideas);
  }
});
test('invalid, duplicate, truncated and cancelled cover ideas cannot be adopted', async () => {
  for (const result of [
    { raw: '{}' },
    { raw: JSON.stringify({ ideas: [ideas[0], ideas[0], ideas[1]] }) },
    { raw, truncated: true },
  ])
    await assert.rejects(planCovers(input, async () => result));
  await assert.rejects(planCovers(input, async () => ({ raw }), AbortSignal.abort()));
});
test('new drafts retain text and alternate titles without linking images or publishing history', () => {
  const note = {
    ...input,
    scheduledAt: '2026-01-01',
    wechatDraft: { mediaId: 'old' },
    pages: [
      { id: 'cover', assetId: 'old' },
      { id: 'p2', heading: '标题', copy: '文案', mediaAssetId: 'old' },
    ],
  };
  const draft = coverIdeaDraft(note, ideas[1], ideas);
  assert.equal(draft.body, input.body);
  assert.equal(draft.title, '二');
  assert.deepEqual(draft.titles, ['原稿', '一', '三']);
  assert.equal(draft.pages[0].imagePrompt, '俯拍桌面');
  assert.equal(draft.pages[1].copy, '文案');
  assert.equal(note.pages[0].assetId, 'old');
  assert.doesNotMatch(JSON.stringify(draft), /old|scheduledAt|wechatDraft/);
  assert.equal(coverIdeaDraft(input, ideas[0], ideas).pages[0].template, 'cover');
});
test('cover planning samples long drafts and sends only the intended fields', async () => {
  const model = createStudioModel(async (payload) => payload);
  const req = await model.coverIdeas(
    { ...input, body: '开头' + '甲'.repeat(8000) + '中间' + '乙'.repeat(8000) + '结尾', chatHistory: ['private'] },
    '',
    false,
  );
  assert.ok(req.body.length <= 12000);
  assert.match(req.body, /开头.*中间.*结尾/s);
  assert.equal(req.userAction, true);
  assert.equal(req.chatHistory, undefined);
});
