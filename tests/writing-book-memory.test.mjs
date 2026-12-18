import test from 'node:test';
import assert from 'node:assert/strict';
import { recallBook } from '../src/book-memory.js';
import { assistBook } from '../src/book-assist.js';
import { createBooks, booksDomain } from '../src/books.js';
import { plannedManuscript } from '../src/plan-client.js';

function example() {
  const sections = Array.from({ length: 12 }, (_, i) => ({
    id: 'section-' + i,
    title: '篇目' + i,
    body: '去看另一座小城',
  }));
  sections[0].body = '旅途'.repeat(600) + '祖父给我一把铜钥匙。';
  sections[8].body = '往事'.repeat(600) + '敲门声';
  sections[9].body = '这把铜钥匙来自哪里？';
  return { id: 'book-001', author: '甲', revision: 0, title: '故乡', sections };
}
test('chapter ten retrieves relevant chapter one passage plus previous ending, never future text during writing', () => {
  const book = example();
  for (const task of ['continue', 'expand', 'polish']) {
    const refs = recallBook(book, 9, task, '铜钥匙', '', 'section-10');
    assert.equal(refs.length, 6);
    assert.ok(refs.every((r) => r.chapter < 10 && r.excerpt.length <= 640));
    assert.match(refs.find((r) => r.chapter === 1).excerpt, /祖父/);
    assert.match(refs.find((r) => r.chapter === 9).excerpt, /敲门声/);
  }
  assert.equal(recallBook(book, 9, 'ask', '第 12 章')[0].chapter, 12);
  assert.equal(recallBook(book, 9, 'check', '', '', 'section-10')[0].chapter, 11);
});
test('memory follows edits, deletion, reordering and per-book disable', () => {
  const book = example();
  const refs = () => recallBook(book, 9, 'ask', '铜钥匙');
  assert.ok(refs().some((s) => s.excerpt.includes('祖父')));
  book.sections[0] = { ...book.sections[0], body: '铜钥匙来自外婆' };
  assert.ok(refs().some((s) => s.excerpt.includes('外婆')));
  book.sections.splice(3, 0, book.sections.shift());
  assert.equal(refs().find((r) => r.excerpt.includes('外婆')).chapter, 4);
  book.sections.splice(3, 1);
  assert.ok(!refs().some((s) => s.excerpt.includes('外婆')));
  book.memory = { enabled: false, notes: '秘密' };
  assert.deepEqual(refs(), []);
});
test('notes survive storage and replanning, do not leak to shelf or unrelated books', async () => {
  const book = example();
  book.memory = { enabled: true, notes: '家谱' };
  book.sections[0].memo = '铜钥匙';
  const map = new Map();
  const db = createBooks(async () => ({
    table: () => ({
      get: (k) => map.get(k),
      put: (k, v) => map.set(k, booksDomain.tables.manuscripts.valueSchema.parse(v)),
      entries: () => map.entries(),
    }),
  }));
  const summary = await db.run({ action: 'books.save', book });
  assert.equal(summary.memory, undefined);
  const saved = await db.run({ action: 'books.open', id: book.id });
  assert.deepEqual(saved.memory, book.memory);
  const plan = { title: '新', chapters: book.sections.map((s, i) => ({ source: i + 1, title: s.title })).reverse() };
  assert.equal(plannedManuscript('新', plan, saved).sections.at(-1).memo, '铜钥匙');
  assert.ok(!recallBook(example(), 9, 'ask', '').some((r) => r.memo));
});
test('cross-chapter check is grounded and rejects missing or excessive sources', async () => {
  const payload = {
    action: 'books.assist',
    task: 'check',
    instruction: '',
    english: false,
    title: '故乡',
    chapter: '旧屋',
    contents: '',
    excerpt: '父亲送的钥匙',
    selection: '',
  };
  const generate = async (options) => {
    assert.match(options.userText, /祖父/);
    return { raw: '请核实来源' };
  };
  await assert.rejects(assistBook(payload, generate));
  const sources = recallBook(example(), 9, 'check', '铜钥匙');
  const memory = { notes: '', current: 10, currentMemo: '', sources };
  assert.equal((await assistBook({ ...payload, memory }, generate)).text, '请核实来源');
  await assert.rejects(
    assistBook({ ...payload, memory: { ...memory, sources: [...sources, ...sources] } }, generate),
  );
});
