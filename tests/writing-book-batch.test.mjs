import test from 'node:test';
import assert from 'node:assert/strict';
import { chapterPayload, chapterQueue, runChapterQueue } from '../src/book-batch.js';
import { recallBook } from '../src/book-memory.js';
import { assistBook } from '../src/book-assist.js';
import { booksDomain } from '../src/books.js';
import { plannedManuscript } from '../src/plan-client.js';
const make = () => ({
  id: 'test-book',
  revision: 1,
  author: '作者',
  title: '回家',
  drafting: { length: 1500, style: '克制' },
  interview: [{ question: '何时', answer: '十年前' }],
  sections: ['原文', '', '', ''].map((body, i) => ({ body, title: '章节' + i, id: 'chapter-' + i })),
});
test('automatic queue waits for each save, references prior drafts, skips protected text and resumes after pause', async () => {
  let book = make(),
    done = 0;
  const generate = async (current, i) => {
    assert.equal(i, done + 1);
    const { userAction, ...payload } = chapterPayload(current, i, false, false, recallBook);
    assert.equal(userAction, true);
    assert.ok(!payload.materials);
    if (i > 1) assert.ok(payload.memory.sources.some((s) => s.excerpt === '草稿' + (i - 1)));
    return assistBook(payload, async (options) => {
      assert.equal(options.tag, 'book-chapter');
      assert.match(options.userText, /克制/);
      return { raw: '草稿' + i };
    });
  };
  const call = () =>
    runChapterQueue({
      book,
      queue: [0, 1, 2, 3],
      signal: new AbortController().signal,
      paused: () => done === 1 && book.revision === 2,
      generate,
      commit: async (current) => {
        book = current;
        book.revision++;
        done++;
        booksDomain.tables.manuscripts.valueSchema.parse({ ...book, count: 2, updatedAt: Date.now() });
        return true;
      },
    });
  assert.equal(await call(), 'paused');
  assert.deepEqual(chapterQueue(book.sections, 0, 3), [2, 3]);
  book.revision++;
  assert.equal(await call(), 'done');
  assert.equal(book.sections[0].body, '原文');
  assert.equal(book.sections[3].body, '');
  assert.equal(book.sections[3].candidate.text, '草稿3');
  const plan = { title: '新', chapters: book.sections.map((s, i) => ({ source: i + 1, title: s.title })).reverse() };
  assert.equal(plannedManuscript('书', plan, book).sections[0].candidate.text, '草稿3');
});
test('interview is optional and memory off excludes earlier text', () => {
  const book = make();
  book.memory = { enabled: false, notes: '私人' };
  const data = chapterPayload(book, 1, false, true, recallBook);
  assert.match(data.materials, /十年前/);
  assert.ok(!data.memory);
  assert.ok(!JSON.stringify(data).includes('原文'));
});
test('stops on failed save or truncated output, ignores cancelled late responses', async () => {
  for (const reason of ['unsaved', 'truncated', 'cancel']) {
    const ctrl = new AbortController();
    let calls = 0,
      commits = 0;
    const job = runChapterQueue({
      book: make(),
      queue: [1, 2, 3],
      signal: ctrl.signal,
      paused: () => false,
      generate: async () => {
        calls++;
        if (reason === 'cancel') ctrl.abort();
        return { text: 'result', truncated: reason === 'truncated' };
      },
      commit: async () => {
        commits++;
        return reason !== 'unsaved';
      },
    });
    if (reason === 'cancel') await assert.rejects(job, { name: 'AbortError' });
    else assert.equal(await job, reason);
    assert.equal(calls, 1);
    assert.equal(commits, reason === 'cancel' ? 0 : 1);
  }
});
