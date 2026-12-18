import { interviewSchema, directionSchema, guideSchema } from './book-plan.js';
import { z } from 'zod';

const id = z.string().regex(/^[a-z0-9-]{8,64}$/i);
const revision = z.number().int().nonnegative();
const manuscript = z
  .object({
    id,
    revision,
    memory: z
      .object({ enabled: z.boolean(), notes: z.string().max(2000) })
      .strict()
      .optional(),
    drafting: z
      .object({ style: z.string().max(1200), length: z.number().int().min(300).max(4000) })
      .strict()
      .optional(),
    direction: directionSchema.optional(),
    interview: interviewSchema.optional(),
    title: z.string().max(160),
    author: z.string().max(100),
    sections: z
      .array(
        z
          .object({
            id,
            title: z.string().max(200),
            candidate: z
              .object({ text: z.string().max(60000), model: z.string().max(500), truncated: z.boolean() })
              .strict()
              .optional(),
            memo: z.string().max(500).optional(),
            guide: guideSchema.optional(),
            body: z.string().max(3000000),
          })
          .strict(),
      )
      .min(1)
      .max(3000),
  })
  .strict();
// A draft can be halfway through an edit, with incomplete guide fields.
const preview = z.object({
  title: z.string().max(160),
  audience: z.string().max(600),
  premise: z.string().max(600),
  approach: z.string().max(600),
  structure: z.string().max(1200),
  firstStep: z.string().max(600),
  questions: z.array(z.string().max(300)).max(3),
  chapters: z.array(z.object({
    title: z.string().max(200),
    source: revision.max(3000),
    guide: z.object({
      part: z.string().max(120), goal: z.string().max(600),
      notes: z.string().max(800), bridge: z.string().max(400),
    }).partial().strict().optional(),
  }).strict()).max(3000),
}).strict();
const turns = z.array(z.object({ question: z.string().max(500), answer: z.string().max(2000) }).strict()).max(10);
const idea = z.string().max(6000);
const draftSchema = z.object({
  time: revision, signature: z.string(), idea, feedback: z.string(), preview: preview.nullish(),
  previous: z.object({ plan: preview, idea, fresh: z.boolean(), used: turns.optional() }).strict().nullish(),
  fresh: z.boolean(), approved: idea.optional(), turns: turns.optional(), used: turns.optional(),
}).strict();
const actions = z.discriminatedUnion('action', [
  z.object({ action: z.literal('books.validate'), book: manuscript.optional(), draft: draftSchema.optional() }).strict(),
  z.object({ action: z.literal('books.list') }).strict(),
  z.object({ action: z.literal('books.open'), id }).strict(),
  z.object({ action: z.literal('books.save'), book: manuscript }).strict(),
  z.object({ action: z.literal('books.delete'), id, revision }).strict(),
]);
export const booksDomain = {
  name: 'creator_ddb4f4db_af94_4322_a17f_a5fa90ae9aa6_books',
  version: 1,
  layout: 'per-record',
  tables: { manuscripts: { valueSchema: manuscript.extend({ updatedAt: z.number(), count: z.number() }) } },
};

export function createBooks(open) {
  let domain,
    queue = Promise.resolve();
  const summary = ({ sections, direction, interview, memory, drafting, ...meta }) => ({
    ...meta,
    chapters: sections.length,
  });
  async function execute(input) {
    const r = actions.parse(input);
    if (r.action === 'books.validate') {
      if (r.book && new Set(r.book.sections.map(s => s.id)).size !== r.book.sections.length) throw new Error('Duplicate sections');
      return true;
    }
    domain ??= await open(booksDomain);
    const table = domain.table('manuscripts');
    if (r.action === 'books.list')
      return Array.from(table.entries(), ([, b]) => summary(b)).sort((a, b) => b.updatedAt - a.updatedAt);
    const key = r.book?.id ?? r.id;
    const current = table.get(key);
    if (r.action === 'books.open') {
      if (!current) throw new Error('书稿不存在，请刷新书架');
      return current;
    }
    if ((current?.revision ?? 0) !== (r.book?.revision ?? r.revision) || (!current && !r.book))
      throw Object.assign(new Error('书稿已在其他窗口变更，请先导出备份再重新打开'), { code: 'conflict' });
    if (r.action === 'books.delete') {
      await (table.delete ?? table.remove ?? table.del).call(table, key);
      return { id: key };
    }
    const { sections } = r.book;
    if (new Set(sections.map((s) => s.id)).size !== sections.length) throw new Error('章节编号重复');
    const count = sections.reduce((n, s) => n + s.body.replace(/\s/gu, '').length, 0);
    const saved = { ...r.book, count, updatedAt: Date.now(), revision: r.book.revision + 1 };
    await table.put(key, saved);
    return summary(saved);
  }
  return {
    run(input) {
      const result = queue.then(() => execute(input));
      queue = result.catch(() => {});
      return result;
    },
    async close() {
      await queue;
      await domain?.close();
    },
  };
}
