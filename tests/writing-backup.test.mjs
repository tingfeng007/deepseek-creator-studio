import test from 'node:test';
import assert from 'node:assert/strict';
import { appendExtras, restoreExtras, validateExtras } from '../src/backup-client.js';
import { buildWorkspaceBackup, parseWorkspaceBackup } from '../src/model.js';
import { createBooks } from '../src/books.js';
import { packWorkspace, unpackWorkspace } from '../src/workspace-zip.js';


const org = 'cs-ddb4-organizer-v1:',
  plan = 'cs-ddb4-plan-v1:';
const storage = () => ({
  getItem(key) {
    return this[key] ?? null;
  },
  setItem(key, value) {
    this[key] = value;
  },
});
async function fixture(scope = { manuscripts: true, plans: true, filing: true, memories: true }) {
  const map = new Map();
  const books = createBooks(async () => ({
    table: () => ({ entries: () => map.entries(), get: (id) => map.get(id), put: (id, value) => map.set(id, value) }),
  }));
  const request = (r) => books.run(r);
  const book = {
    id: 'old-book',
    revision: 0,
    title: 'Title',
    author: 'A',
    sections: [{ id: 'section-1', title: 'First', body: 'Content' }],
  };
  await request({ action: 'books.save', book });
  const store = storage();
  store[org + 'index'] = JSON.stringify({ note: { star: true, folder: 'long', tags: ['one'] } });
  store[org + 'memory'] = JSON.stringify({
    'wechat:old': { text: 'private', enabled: true },
    'wechat:_': { text: 'global', enabled: false },
  });
  for (const key of ['new-first', 'book-old-book'])
    store[plan + key] = JSON.stringify({
      key,
      time: 1,
      idea: 'Idea',
      signature: '[]',
      feedback: '',
      preview: null,
      fresh: false,
      turns: [{ question: 'Why?', answer: '' }],
    });
  store.secret = 'do not export';
  const notes = [{ id: 'note', title: 'N' }],
    data = buildWorkspaceBackup(notes, [{ id: 'old', name: 'A', platform: 'wechat' }]);
  data.novels = [];
  await appendExtras(data, notes, scope, request, store);
  return { data, request, map };
}
test('ZIP backup relinks plans, filing and memory while preserving existing data', async () => {

  const { data, map, request } = await fixture();
  const zip = await packWorkspace(data, () => {
    throw Error();
  });
  const { backup } = await unpackWorkspace(zip, parseWorkspaceBackup);
  await validateExtras(backup, request);
  const store = storage(),
    result = { failures: [] };
  store[org + 'memory'] = JSON.stringify({ 'wechat:_': { text: 'keep' } });
  await restoreExtras(backup.extras, new Map([['old', 'next']]), new Map([[0, 'copy']]), result, request, store);
  assert.deepEqual(result, { failures: [], kept: 1, manuscripts: 1, plans: 2, filing: 1, memories: 1 });
  const id = [...map.keys()].find((k) => k !== 'old-book');
  assert.equal(map.get(id).sections[0].body, 'Content');
  assert.equal(JSON.parse(store[plan + 'book-' + id]).key, 'book-' + id);
  assert.equal(JSON.parse(store[org + 'memory'])['wechat:_'].text, 'keep');
  assert.equal(JSON.parse(store[org + 'memory'])['wechat:next'].text, 'private');
  assert.deepEqual(JSON.parse(store[org + 'index']).copy, { star: true, folder: 'long', tags: ['one'] });
});
test('scoped JSON excludes unselected data and linked drafts without a manuscript', async () => {
  const { data } = await fixture({ plans: true });
  assert.equal(data.extras.plans.length, 1);
  assert.doesNotMatch(JSON.stringify(data), /do not export|private|old-book|Content/);
  assert.equal(parseWorkspaceBackup(JSON.stringify(data)).backup.extras.plans[0].draft.idea, 'Idea');
});
test('reject broken references, duplicate chapters and malformed planning drafts before writing', async () => {
  const { data, map, request } = await fixture();
  for (const corrupt of [
    (x) => (x.filing[0].post = -1),
    (x) => (x.memories[0].ref = 'missing'),
    (x) => x.manuscripts[0].sections.push(x.manuscripts[0].sections[0]),
    (x) => (x.plans[0].draft.turns = [null]),
    (x) => (x.plans[0].ref = 'missing'),
  ]) {
    const copy = structuredClone(data);
    corrupt(copy.extras);
    await assert.rejects(validateExtras(copy, request));
  }
  assert.equal(map.size, 1);
});
