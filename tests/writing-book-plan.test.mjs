import test from 'node:test';
import assert from 'node:assert/strict';
import { planBook } from '../src/book-plan.js';
import { plannedManuscript } from '../src/plan-client.js';
import { booksDomain } from '../src/books.js';
import { assistBook } from '../src/book-assist.js';

const guide = { part: '回到家中', goal: '让两人重逢', notes: '回忆第一次吃饭的情景', bridge: '从一只碗写到下一顿饭' };
const plan = {
  title: '同桌',
  audience: '照顾父母的子女',
  premise: '在饭桌上重新相识',
  approach: '第一人称纪实',
  structure: '以三顿饭为线索',
  firstStep: '列出桌上的三样东西',
  questions: ['谁先开的口？'],
  chapters: [
    { title: '初见', source: 2, guide },
    { title: '新章', source: 0, guide },
    { title: '过往', source: 1, guide },
  ],
};
const input = {
  action: 'books.plan',
  english: false,
  idea: '照顾父亲的三年',
  title: '',
  original: ['过去', '现在'],
  feedback: '用第一人称',
  previous: plan,
};
const generate = (plan) => async () => ({ raw: '\x60\x60\x60json\n' + JSON.stringify(plan) + '\n\x60\x60\x60' });

test('planning uses the idea, prior direction and feedback, preserving text by source even after a rename and reorder', async () => {
  const value = await planBook(input, async (options) => {
    const brief = JSON.parse(options.userText);
    assert.equal(brief.idea, input.idea);
    assert.deepEqual(brief.previous, plan);
    assert.equal(brief.feedback, input.feedback);
    assert.equal(options.role, 'text');
    return generate(plan)();
  });
  const old = {
    author: '作者',
    sections: [
      { title: '过去', body: '正文甲', id: 'source-1' },
      { title: '现在', body: '正文乙', id: 'source-2' },
    ],
  };
  const next = plannedManuscript(input.idea, value, old, () => 'new-chapter');
  assert.deepEqual(
    next.sections.map((s) => s.body),
    ['正文乙', '', '正文甲'],
  );
  assert.equal(next.sections[0].id, 'source-2');
  assert.equal(next.sections[1].guide.notes, guide.notes);
  assert.equal(old.sections[0].title, '过去');
  const stored = booksDomain.tables.manuscripts.valueSchema.parse({
    ...next,
    id: 'book-1234',
    revision: 1,
    count: 6,
    updatedAt: Date.now(),
  });
  assert.equal(stored.direction.idea, input.idea);
  await assistBook(
    {
      action: 'books.assist',
      task: 'continue',
      instruction: '',
      english: false,
      title: next.title,
      chapter: '初见',
      contents: '',
      excerpt: '正文乙',
      selection: '',
      plan: JSON.stringify({ direction: next.direction, current: guide }),
    },
    async (options) => {
      assert.ok(options.userText.includes(guide.goal));
      assert.ok(options.userText.includes(plan.premise));
      return { raw: '新内容' };
    },
  );
});
test('invalid plans cannot overwrite existing chapters or apply partial output', async () => {
  for (const source of [0, 1, 3]) {
    const chapters = plan.chapters.map((s, i) => (i === 0 ? { ...s, source } : s));
    await assert.rejects(planBook(input, generate({ ...plan, chapters })));
  }
  await assert.rejects(planBook(input, generate({ ...plan, structure: '' })));
  await assert.rejects(planBook(input, async () => ({ truncated: true, raw: JSON.stringify(plan) })));
  await assert.rejects(planBook({ ...input, idea: ' ' }, generate(plan)));
  await assert.rejects(planBook({ ...input, body: 'private' }, generate(plan)));
});
test('a new plan creates blank chapters without putting notes into the prose', async () => {
  const first = { ...plan, chapters: plan.chapters.map((c) => ({ ...c, source: 0 })) };
  const result = await planBook({ ...input, original: [], previous: undefined }, generate(first));
  let id = 0;
  const book = plannedManuscript(input.idea, result, null, () => String(++id));
  assert.equal(book.sections.length, 3);
  assert.ok(book.sections.every((s) => !s.body));
});

import { planMarkdown, planMatches, readPlanDraft, planShelf, clearPlanDraft } from '../src/plan-client.js';
test('manual rearrangement requires all original chapter references once', () => {
  const chapters = [{}, {}];
  assert.equal(planMatches(plan, chapters), true);
  assert.equal(planMatches({ ...plan, chapters: plan.chapters.slice(1) }, chapters), false);
  assert.equal(planMatches({ ...plan, chapters: [...plan.chapters, plan.chapters[0]] }, chapters), false);
  const md = planMarkdown(plan, input.idea, (zh) => zh);
  assert.ok(md.includes(input.idea) && md.includes(guide.goal) && md.includes(plan.firstStep));
  assert.ok(md.indexOf('初见') < md.indexOf('过往'));
});
test('local planning drafts are sorted, separate from existing manuscripts, and removable', () => {
  const saved = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const storage = {
    getItem(k) {
      return this[k] ?? null;
    },
    removeItem(k) {
      delete this[k];
    },
  };
  Object.defineProperty(globalThis, 'localStorage', { value: storage, configurable: true });
  try {
    for (const [i, key] of ['new-a', 'book-b', 'new-c'].entries())
      storage['cs-ddb4-plan-v1:' + key] = JSON.stringify({ idea: 'book', time: i, key });
    assert.deepEqual(
      planShelf().map((d) => d.key),
      ['new-c', 'new-a'],
    );
    clearPlanDraft('new-c');
    assert.equal(readPlanDraft('new-c'), null);
    assert.ok(readPlanDraft('book-b'));
  } finally {
    if (saved) Object.defineProperty(globalThis, 'localStorage', saved);
    else delete globalThis.localStorage;
  }
});

import { interviewBook } from '../src/book-plan.js';
const answer = { question: '最难忘的一刻？', answer: '第一次回家' };
const interviewInput = {
  action: 'books.interview',
  english: false,
  idea: '返乡生活',
  focus: '回忆录',
  skip: '',
  interview: [answer],
};
test('interview carries the actual answer forward without sending chapters', async () => {
  const next = await interviewBook(interviewInput, async (options) => {
    assert.equal(options.tag, 'book-interview');
    assert.deepEqual(JSON.parse(options.userText).interview, [answer]);
    return { raw: '那天的第一句话是什么？' };
  });
  assert.match(next.question, /第一句话/);
  await planBook({ ...input, interview: [answer] }, async (options) => {
    assert.deepEqual(JSON.parse(options.userText).interview, [answer]);
    return generate(plan)();
  });
});
test('interview rejects repeats, skipped questions, extra context and over-limit requests', async () => {
  const gen = async () => ({ raw: answer.question });
  await assert.rejects(interviewBook(interviewInput, gen));
  await assert.rejects(interviewBook({ ...interviewInput, interview: [], skip: answer.question }, gen));
  await assert.rejects(interviewBook({ ...interviewInput, body: 'private' }, gen));
  await assert.rejects(
    interviewBook({ ...interviewInput, interview: Array(10).fill(answer) }, async () => ({ raw: 'more' })),
  );
});
