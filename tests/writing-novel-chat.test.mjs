import test from 'node:test';
import assert from 'node:assert/strict';
import { domainSpec, StudioService } from '../src/store.js';
import { novelDomainSpec } from '../src/novel.js';

function makeMemoryDomain(spec) {
  const tables = new Map(Object.keys(spec.tables).map(n => [n, new Map()]));
  return {
    table: name => {
      const m = tables.get(name);
      return {
        get: k => m.get(k),
        put: async (k, v) => { m.set(k, v); },
        delete: async k => { m.delete(k); },
        entries: () => m.entries(),
      };
    },
    close: async () => {},
  };
}

test('novel.chat: passes novel context & history read-only without mutating book revision, and rejects tool callers', async () => {
  const domain = makeMemoryDomain(domainSpec);
  const novelDomain = makeMemoryDomain(novelDomainSpec);
  const captured = [];

  const service = new StudioService(domain, {
    ai: {
      async _runPlainText(opts) {
        captured.push(opts);
        return { raw: '建议把反派的动机提前在第一章结尾点出。', truncated: false };
      },
    },
    openNovelDomain: async () => novelDomain,
  });
  await service.initialize();

  const created = await service.operate({
    action: 'novel.create',
    brief: {
      title: '雪夜归人',
      genre: '悬疑推理',
      premise: '暴雪封山客栈里多出了一双不存在的脚印',
      voice: '冷峻克制',
      pov: 'third-limited',
      language: 'zh',
      chapterCount: 4,
      target: 2000,
      canon: '客栈只有一条上下山石阶',
    },
  }, { caller: 'ui', userAction: true });

  const bookId = created.book.id;
  const revBefore = created.book.revision;

  const added = await service.operate({
    action: 'novel.update',
    id: bookId,
    revision: revBefore,
    patch: { kind: 'append', title: '第一章 雪夜客栈' },
  }, { caller: 'ui', userAction: true });
  const chapterId = added.chapter.id;
  const revAfterAppend = added.book.revision;

  const res = await service.operate({
    action: 'novel.chat',
    id: bookId,
    chapterId,
    message: '这一章的反派动机是不是太晚才揭示？',
    history: [
      { role: 'user', content: '我打算把真凶身份藏到最后' },
      { role: 'assistant', content: '可以，但前期需要埋下可追踪的动机线索。' },
    ],
  }, { caller: 'ui', userAction: true });

  assert.equal(res.reply, '建议把反派的动机提前在第一章结尾点出。');
  assert.equal(res.truncated, false);
  assert.equal(captured.length, 1);
  assert.equal(captured[0].tag, 'novel-chat');
  assert.equal(captured[0].outputFormat, 'text');
  assert.match(captured[0].userText, /雪夜归人/);
  assert.match(captured[0].userText, /第一章 雪夜客栈/);
  assert.match(captured[0].userText, /我打算把真凶身份藏到最后/);
  assert.match(captured[0].userText, /这一章的反派动机是不是太晚才揭示/);

  // Book revision remains unchanged (strictly read-only)
  const afterRead = await service.operate({ action: 'novel.read', id: bookId }, { caller: 'ui', userAction: true });
  assert.equal(afterRead.book.revision, revAfterAppend);

  // Tool callers and blank messages are rejected
  await assert.rejects(
    () => service.operate({ action: 'novel.chat', id: bookId, message: 'hi' }, { caller: 'tool', userAction: false }),
    err => err.code === 'forbidden',
  );
  await assert.rejects(
    () => service.operate({ action: 'novel.chat', id: bookId, message: '   ' }, { caller: 'ui', userAction: true }),
    err => err.code === 'invalid-input',
  );

  await service.close();
});
