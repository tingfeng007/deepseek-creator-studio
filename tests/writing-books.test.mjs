import test from 'node:test';
import assert from 'node:assert/strict';
import * as codec from 'fflate';
import { createBooks, booksDomain } from '../src/books.js';
import { manuscriptDocx } from '../src/books-client.js';

const book = {
  id: 'test-book',
  revision: 0,
  title: 'A & B',
  author: '作者',
  sections: [{ id: 'chapter-1', title: '序', body: '一 二\n三' }],
};
test('personal books have isolated, versioned storage and safe deletion', async () => {
  const map = new Map();
  const service = createBooks(async (spec) => {
    assert.equal(spec, booksDomain);
    return {
      table: () => ({
        get: (id) => map.get(id),
        put: (id, value) => map.set(id, spec.tables.manuscripts.valueSchema.parse(value)),
        entries: () => map.entries(),
        delete: (id) => map.delete(id),
      }),
      close() {},
    };
  });
  const save = (book) => service.run({ action: 'books.save', book });
  assert.equal((await save(book)).count, 3);
  const results = await Promise.allSettled([
    save({ ...book, revision: 1, title: '新版' }),
    save({ ...book, revision: 1 }),
  ]);
  assert.equal(results[1].reason.code, 'conflict');
  assert.equal((await service.run({ action: 'books.open', id: book.id })).title, '新版');
  assert.equal((await service.run({ action: 'books.list' }))[0].sections, undefined);
  await assert.rejects(save({ ...book, revision: 2, sections: [...book.sections, ...book.sections] }));
  const del = { action: 'books.delete', id: book.id, revision: 1 };
  await assert.rejects(service.run(del));
  await service.run({ ...del, revision: 2 });
  await assert.rejects(save({ ...book, revision: 2 }));
  assert.equal(map.size, 0);
  await service.close();
});
test('Word manuscript contains headings, full chapter text and escaped titles', () => {
  const files = codec.unzipSync(manuscriptDocx(book, codec));
  const xml = codec.strFromU8(files['word/document.xml']);
  assert.match(xml, /A &amp; B.*作者.*Heading1.*序.*一 二.*三/);
  assert.ok(files['word/styles.xml']);
});

import { assistBook } from '../src/book-assist.js';

const assistInput = {
  action: 'books.assist',
  task: 'continue',
  instruction: '保持语气',
  title: '散文集',
  chapter: '序言',
  english: false,
  contents: '序言',
  excerpt: '清晨',
  selection: '',
};
test('book assistant routes six requests as plain text and returns a preview only', async () => {
  for (const task of ['outline', 'continue', 'polish', 'expand', 'review', 'ask']) {
    const signal = new AbortController().signal;
    const input = Object.freeze({ ...assistInput, task, selection: '清晨' });
    const response = await assistBook(
      input,
      async (options) => {
        assert.equal(options.signal, signal);
        assert.equal(options.tag, 'book-' + task);
        assert.equal(options.role, 'text');
        assert.match(options.userText, /散文集.*清晨/s);
        assert.match(options.userText, /保持语气/);
        return { raw: '  预览  ', selection: { model: 'demo' }, truncated: true };
      },
      signal,
    );
    assert.deepEqual(response, { text: '预览', model: 'demo', truncated: true });
  }
});
test('book assistant validates context before generation and rejects empty or cancelled results', async () => {
  let calls = 0;
  const gen = async () => {
    calls++;
    return { raw: ' ' };
  };
  for (const patch of [
    { task: 'polish' },
    { task: 'expand' },
    { task: 'ask', instruction: '' },
    { task: 'review', excerpt: '' },
    { excerpt: 'a'.repeat(16001) },
    { task: 'publish' },
    { modelOverride: {} },
  ]) {
    await assert.rejects(assistBook({ ...assistInput, ...patch }, gen));
  }
  assert.equal(calls, 0);
  await assert.rejects(assistBook(assistInput, gen), /未返回/);
  const controller = new AbortController();
  await assert.rejects(
    assistBook(
      assistInput,
      async () => {
        controller.abort();
        return { raw: 'late' };
      },
      controller.signal,
    ),
    { name: 'AbortError' },
  );
});
